// Barbapp: servidor sem dependências (Node 24+, SQLite embutido).
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const PORTA = +process.env.PORT || 3000, HOST = process.env.HOST || '127.0.0.1', DADOS = process.env.DADOS || path.join(__dirname, '..', 'dados');
const PROXY = process.env.PROXY !== '0', IA_DIA = +process.env.IA_POR_DIA || 15, FUSO = process.env.FUSO || 'America/Sao_Paulo';
const IA = require('./ia.js'), temIA = IA.provedores().length > 0;
const PUB = path.join(__dirname, '..', 'publico'), PADRAO = vm.runInNewContext(fs.readFileSync(path.join(PUB, 'padrao.js'), 'utf8') + ';PADRAO');
fs.mkdirSync(DADOS, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(DADOS, 'barbapp.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000;
CREATE TABLE IF NOT EXISTS docs(col TEXT, id TEXT, data TEXT NOT NULL, em INTEGER, PRIMARY KEY(col,id));
CREATE TABLE IF NOT EXISTS usuarios(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, nome TEXT, hash TEXT NOT NULL, nivel TEXT NOT NULL DEFAULT 'usuario', em INTEGER);
CREATE TABLE IF NOT EXISTS sessoes(token TEXT PRIMARY KEY, uid TEXT NOT NULL, fim INTEGER NOT NULL);`);
const q = s => db.prepare(s), Q = { ler: q('SELECT data FROM docs WHERE col=? AND id=?'), col: q('SELECT id,data FROM docs WHERE col=? ORDER BY em DESC LIMIT 5000'), por: q('INSERT INTO docs VALUES(?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET data=excluded.data'), tira: q('DELETE FROM docs WHERE col=? AND id=?'), email: q('SELECT * FROM usuarios WHERE email=?'), uid: q('SELECT * FROM usuarios WHERE id=?') };
const ler = (c, i) => { const r = Q.ler.get(c, i); return r ? JSON.parse(r.data) : null; }, erro = (status, code, message) => Object.assign(new Error(message || code), { status, code });

// ---------- senhas e sessões ----------
const scrypt = (s, sal) => new Promise((ok, no) => crypto.scrypt(s, sal, 32, { N: 32768, r: 8, p: 1, maxmem: 64 << 20 }, (e, k) => e ? no(e) : ok(k)));
const cifra = async s => { const sal = crypto.randomBytes(16); return sal.toString('hex') + ':' + (await scrypt(s, sal)).toString('hex'); };
const confere = async (s, h) => { const [a, b] = h.split(':'); return crypto.timingSafeEqual(await scrypt(s, Buffer.from(a, 'hex')), Buffer.from(b, 'hex')); };
const FALSO = cifra(crypto.randomBytes(12).toString('hex')), sha = t => crypto.createHash('sha256').update(t).digest('hex'), SEMANAS = 30 * 864e5;
const senhaOk = s => { if (typeof s !== 'string' || s.length < 10 || s.length > 200) throw erro(400, 'invalid_argument', 'A senha precisa ter de 10 a 200 caracteres'); return s; };
const emailOk = e => { e = String(e || '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 160) throw erro(400, 'invalid_argument', 'Confira o e-mail'); return e; };
const provisoria = () => crypto.randomBytes(12).toString('base64url');
function sessao(req) { const t = /(?:^|;\s*)barbapp=([\w-]+)/.exec(req.headers.cookie || '')?.[1]; if (!t) return null; const s = q('SELECT uid,fim FROM sessoes WHERE token=?').get(sha(t)); if (!s || s.fim < Date.now()) return null; const u = Q.uid.get(s.uid); if (!u) return null; const p = ler('papeis', u.id) || {}; return { id: u.id, nome: u.nome, email: u.email, hash: u.hash, admin: u.nivel === 'admin', papel: p.papel, barb: p.barb, bloqueado: u.nivel !== 'admin' && p.papel === 'bloqueado', token: sha(t) }; }
const seguro = req => PROXY && req.headers['x-forwarded-proto'] === 'https';
function abre(req, res, uid) { const t = crypto.randomBytes(32).toString('base64url'); q('DELETE FROM sessoes WHERE fim<?').run(Date.now()); q('INSERT INTO sessoes VALUES(?,?,?)').run(sha(t), uid, Date.now() + SEMANAS); res.setHeader('Set-Cookie', `barbapp=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SEMANAS / 1000}${seguro(req) ? '; Secure' : ''}`); }
const ip = req => (PROXY && req.headers['x-real-ip']) || req.socket.remoteAddress, conta = new Map();
function limite(k, n, ms) { const a = Date.now(), r = conta.get(k); if (!r || r.fim < a) { conta.set(k, { n: 1, fim: a + ms }); return; } if (++r.n > n) throw erro(429, 'resource_exhausted', 'Muitas tentativas. Espere alguns minutos.'); }
setInterval(() => { const a = Date.now(); for (const [k, r] of conta) if (r.fim < a) conta.delete(k); }, 6e5).unref();

// ---------- regras de acesso ----------
const PUBLICAS = ['config', 'slots', 'tickets', 'papeis', 'materiais', 'votos'], RESTRITAS = ['interno', 'pedidos', 'contatos', 'equipe', 'campanhas'], ID = /^[\w-]{1,64}$/;
const podeLer = (u, c, id) => PUBLICAS.includes(c) || (RESTRITAS.includes(c) && (u?.admin || (c === 'pedidos' && u && id === u.id)));
const nega = (m = 'Sem permissão') => { throw erro(403, 'invalid_argument', m); };
const min = h => { const [a, b] = String(h).split(':').map(Number); return a * 60 + b; }, ativo = s => !['cancelado', 'faltou'].includes(s.status), STATUS = ['pendente', 'confirmado', 'concluido', 'faltou', 'cancelado'];
const agora = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])); return { d: `${p.year}-${p.month}-${p.day}`, m: p.hour * 60 + +p.minute }; };
function slot(u, id, novo) { // valida o horário no servidor: preço, duração, funcionamento e conflito
  const velho = ler('slots', id), cfg = { ...PADRAO, ...ler('config', 'loja') };
  if (velho && !u.admin) {
    const dono = !!ler('pedidos', u.id)?.items?.[id], daCadeira = u.papel === 'barbeiro' && velho.barb === u.barb; if (!STATUS.includes(novo.status)) nega();
    if (daCadeira || (dono && novo.status === 'cancelado' && ['pendente', 'confirmado'].includes(velho.status))) novo = { ...velho, status: novo.status }; else nega();
    if (!ativo(velho) && ativo(novo)) conflito(novo, id); return novo;
  }
  if (!velho && !u.admin && !ler('pedidos', u.id)?.items?.[id]) nega();
  const b = cfg.barbeiros.find(x => x.id === novo.barb), sv = (Array.isArray(novo.serv) ? [...new Set(novo.serv)] : []).map(i => cfg.servicos.find(x => x.id === i));
  if (!/^\d{4}-\d\d-\d\d$/.test(novo.data) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(novo.hora) || !STATUS.includes(novo.status)) throw erro(400, 'invalid_argument', 'Horário inválido');
  const muda = !velho || ['barb', 'data', 'hora'].some(k => velho[k] !== novo[k]);
  if (muda) {
    if (!b || !sv.length || sv.some(x => !x)) throw erro(400, 'invalid_argument', 'Barbeiro ou serviço inválido');
    novo = { ...novo, serv: sv.map(x => x.id), dur: sv.reduce((s, x) => s + +x.min, 0), total: sv.reduce((s, x) => s + +x.preco, 0) };
    const w = new Date(novo.data + 'T12:00:00Z').getUTCDay(), h = cfg.horas[w], a = agora(), t = min(novo.hora); if (!h || (b.folga !== '' && +b.folga === w) || t < min(h[0]) || t + novo.dur > min(h[1]) || novo.data < a.d || (novo.data === a.d && t < a.m)) throw erro(409, 'ocupado', 'Horário fora da agenda');
    if (!u.admin) { const lim = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10), meus = Object.keys(ler('pedidos', u.id)?.items || {}).map(i => ler('slots', i)).filter(s => s && s.data >= a.d && ['pendente', 'confirmado'].includes(s.status)); if (novo.data > lim) nega('Data muito distante'); if (meus.length >= 5) nega('Limite de 5 reservas em aberto'); }
  }
  const l = { barb: novo.barb, data: novo.data, hora: novo.hora, dur: +novo.dur || 0, serv: novo.serv, total: +novo.total || 0, status: u.admin ? novo.status : 'pendente', em: velho?.em || Date.now() };
  if (ativo(l) && (muda || !ativo(velho))) conflito(l, id); return l;
}
function conflito(n, id) { if (Q.col.all('slots').some(r => { if (r.id === id) return false; const s = JSON.parse(r.data); return s.barb === n.barb && s.data === n.data && ativo(s) && min(n.hora) < min(s.hora) + s.dur && min(s.hora) < min(n.hora) + n.dur; })) throw erro(409, 'ocupado', 'Horário já ocupado'); }
const obj = v => v && typeof v === 'object' && !Array.isArray(v), PROIB = ['__proto__', 'constructor', 'prototype'];
const junta = (a, b) => { const o = { ...a }; for (const k of Object.keys(b)) if (!PROIB.includes(k)) o[k] = obj(b[k]) && obj(o[k]) ? junta(o[k], b[k]) : b[k]; return o; };
function escreve(u, c, id, op, data) {
  if (!u || u.bloqueado) nega('Entre na sua conta'); if (![...PUBLICAS, ...RESTRITAS].includes(c) || !ID.test(id) || c === 'papeis') nega();
  if (!u.admin && !(['pedidos', 'votos'].includes(c) && id === u.id) && !(c === 'slots' && op === 'set')) nega();
  if (op === 'delete') { Q.tira.run(c, id); return avisa(c, id); } if (!['set', 'update'].includes(op) || !obj(data)) throw erro(400, 'invalid_argument');
  const velho = ler(c, id); if (op === 'update' && !velho) throw erro(400, 'invalid_argument'); let n = op === 'update' ? junta(velho, data) : junta({}, data);
  if (c === 'slots') n = slot(u, id, n);
  if (c === 'votos') { const m = {}; for (const [k, v] of Object.entries(n.m || {})) { const e = ID.test(k) && ler('materiais', k); if (e && Number.isInteger(v) && v >= 0 && v < (e.op || []).length) m[k] = v; } n = { m }; }
  const s = JSON.stringify(n); if (s.length > 262144) throw erro(413, 'invalid_argument', 'Registro grande demais'); Q.por.run(c, id, s, Date.now()); avisa(c, id); if (c === 'slots' && !ativo(n)) PAG.cancelou(id);
}

// ---------- tempo real ----------
const ouvintes = new Set();
function avisa(c, id) { for (const o of ouvintes) if (c === 'pagos' ? o.u && (o.u.admin || PAG.dono(id) === o.u.id) : podeLer(o.u, c, id)) o.res.write(`data: ${c}\n\n`); }
setInterval(() => ouvintes.forEach(o => o.res.write(': vivo\n\n')), 25000).unref();
const derruba = uid => { for (const o of [...ouvintes]) if (o.u?.id === uid) { ouvintes.delete(o); o.res.end(); } };

const PAG = require('./pagamentos.js')({ db, ler, avisa, erro });

// ---------- API ----------
const bruto = (req, max) => new Promise((ok, no) => { let n = 0; const p = []; req.on('data', d => { n += d.length; if (n > max) { no(erro(413, 'invalid_argument')); req.destroy(); } else p.push(d); }); req.on('end', () => ok(Buffer.concat(p))); req.on('error', no); });
const corpo = (req, max) => new Promise((ok, no) => { let n = 0; const p = []; req.on('data', d => { n += d.length; if (n > max) { no(erro(413, 'invalid_argument', 'Envio grande demais')); req.destroy(); } else p.push(d); }); req.on('end', () => { try { const j = JSON.parse(Buffer.concat(p).toString() || '{}'); obj(j) ? ok(j) : no(erro(400, 'invalid_argument')); } catch { no(erro(400, 'invalid_argument')); } }); req.on('error', no); });
const admins = () => q("SELECT count(*) n FROM usuarios WHERE nivel='admin'").get().n;
async function ia(b) {
  const im = (Array.isArray(b.imagens) ? b.imagens : []).slice(0, 2).filter(x => typeof x === 'string' && /^[A-Za-z0-9+/=]+$/.test(x));
  try { return await IA.perguntar(String(b.texto || '').slice(0, 6000), im); } catch { throw erro(502, 'upstream_error'); }
}
async function api(req, res, rota) {
  const G = req.method === 'GET', [r, a, b, x] = rota.split('/');
  if (r === 'pay' && a === 'webhook' && !x && !G) { limite('wh' + ip(req), 300, 6e4); return PAG.webhook(b, req, await bruto(req, 5e5), new URL(req.url, 'http://x').searchParams); }
  const u = sessao(req);
  if (!G && (req.method !== 'POST' || req.headers['x-barbapp'] !== '1')) nega();
  if (G) {
    if (rota === 'saude') return { ok: true, pagamento: PAG.online ? PAG.provedor + (PAG.teste ? ' (teste)' : '') : null, ia: IA.provedores() }; if (rota === 'eu') return u ? { id: u.id, nome: u.nome, nivel: u.admin ? 'admin' : 'usuario', bloqueado: u.bloqueado, ia: temIA && !u.bloqueado, online: PAG.online, metodos: PAG.metodos() } : { online: PAG.online, metodos: PAG.metodos() };
    if (rota === 'eventos') { if (ouvintes.size > 2000) throw erro(503, 'unavailable'); res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }); res.write(': ok\n\n'); const o = { u, res }; ouvintes.add(o); res.on('close', () => ouvintes.delete(o)); res.on('error', () => ouvintes.delete(o)); return null; }
    if (rota === 'col/pagos') return { docs: u ? PAG.lista(u) : [] }; if (r === 'pagamento' && a && !b) { if (!u) nega(); limite('pgs' + u.id, 60, 6e4); return PAG.situacao(u, a); }
    if (r === 'col' && a && !b) { if (!podeLer(u, a)) return { docs: [] }; return { docs: Q.col.all(a).map(d => { const data = JSON.parse(d.data); if (a === 'papeis' && !u?.admin) delete data.nome; return { id: d.id, data }; }) }; }
    if (r === 'doc' && a && b && !x) { const d = podeLer(u, a, b) ? ler(a, b) : null; if (d && a === 'papeis' && !u?.admin) delete d.nome; return { data: d }; }
    if (rota === 'usuarios') { if (!u?.admin) nega(); return { usuarios: q('SELECT id,email,nome,nivel FROM usuarios ORDER BY em DESC').all() }; } throw erro(404, 'invalid_argument', 'Não encontrado');
  }
  const d = await corpo(req, r === 'ia' ? 8e6 : 3e5);
  if (rota === 'cadastrar') { limite('cad' + ip(req), 5, 36e5); const nome = String(d.nome || '').trim().slice(0, 80), email = emailOk(d.email); senhaOk(d.senha); if (!nome) throw erro(400, 'invalid_argument', 'Informe seu nome'); if (Q.email.get(email)) throw erro(409, 'invalid_argument', 'Não foi possível criar a conta com esse e-mail'); const id = crypto.randomBytes(9).toString('base64url'); try { q('INSERT INTO usuarios VALUES(?,?,?,?,?,?)').run(id, email, nome, await cifra(d.senha), 'usuario', Date.now()); } catch { throw erro(409, 'invalid_argument', 'Não foi possível criar a conta com esse e-mail'); } abre(req, res, id); return { ok: true }; }
  if (rota === 'entrar') { const e = String(d.email || '').trim().toLowerCase().slice(0, 160); limite('ip' + ip(req), 30, 9e5); limite('em' + e + ip(req), 8, 9e5); const k = Q.email.get(e), ok = await confere(String(d.senha || '').slice(0, 200), k?.hash || await FALSO); if (!k || !ok) throw erro(401, 'invalid_argument', 'E-mail ou senha incorretos'); abre(req, res, k.id); return { ok: true }; }
  if (!u) throw erro(401, 'invalid_argument', 'Entre na sua conta');
  if (rota === 'sair') { q('DELETE FROM sessoes WHERE token=?').run(u.token); res.setHeader('Set-Cookie', 'barbapp=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'); return { ok: true }; }
  if (rota === 'senha') { limite('sen' + u.id, 8, 9e5); if (!await confere(String(d.atual || '').slice(0, 200), u.hash)) throw erro(403, 'invalid_argument', 'Senha atual incorreta'); q('UPDATE usuarios SET hash=? WHERE id=?').run(await cifra(senhaOk(d.nova)), u.id); q('DELETE FROM sessoes WHERE uid=? AND token<>?').run(u.id, u.token); return { ok: true }; }
  if (rota === 'excluir') { if (u.admin && admins() < 2) nega('Crie outro administrador antes'); const hj = agora().d; for (const i of Object.keys(ler('pedidos', u.id)?.items || {})) { const s = ler('slots', i); if (s && s.data >= hj && ['pendente', 'confirmado'].includes(s.status)) Q.por.run('slots', i, JSON.stringify({ ...s, status: 'cancelado' }), Date.now()); } for (const c of ['pedidos', 'votos', 'papeis']) Q.tira.run(c, u.id); q('DELETE FROM sessoes WHERE uid=?').run(u.id); q('DELETE FROM usuarios WHERE id=?').run(u.id); ['slots', 'pedidos', 'votos'].forEach(c => avisa(c)); derruba(u.id); return { ok: true }; }
  if (r === 'doc' && a && b && !x) { limite('esc' + u.id, 240, 6e4); escreve(u, a, b, d.op, d.data); return { ok: true }; }
  if (rota === 'pagar') { if (u.bloqueado) nega(); limite('pag' + u.id, 12, 6e5); return PAG.abrir(u, String(d.slot || '').slice(0, 64)); }
  if (rota === 'reembolso') { if (!u.admin) nega(); return PAG.reembolsar(String(d.id || '').slice(0, 64)); }
  if (rota === 'ia') { if (!temIA || u.bloqueado) nega(); limite('ia' + u.id, IA_DIA, 864e5); return { valor: await ia(d) }; }
  if (r === 'usuarios' && a && !b) {
    if (!u.admin) nega(); const k = Q.uid.get(a); if (!k) throw erro(404, 'invalid_argument', 'Conta não encontrada');
    if (d.senha) { const s = provisoria(); q('UPDATE usuarios SET hash=? WHERE id=?').run(await cifra(s), a); q('DELETE FROM sessoes WHERE uid=?').run(a); derruba(a); return { senha: s }; }
    if (!['cliente', 'barbeiro', 'bloqueado', 'admin'].includes(d.papel)) throw erro(400, 'invalid_argument'); if (a === u.id && d.papel !== 'admin') nega('Você não pode tirar o próprio acesso');
    q('UPDATE usuarios SET nivel=? WHERE id=?').run(d.papel === 'admin' ? 'admin' : 'usuario', a); if (['admin', 'cliente'].includes(d.papel)) Q.tira.run('papeis', a); else Q.por.run('papeis', a, JSON.stringify({ nome: k.nome, papel: d.papel, barb: String(d.barb || '').slice(0, 64) }), Date.now()); derruba(a); avisa('papeis', a); return { ok: true };
  } throw erro(404, 'invalid_argument', 'Não encontrado');
}

// ---------- arquivos ----------
const TIPO = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.LICENSE': 'text/plain' }, ARQ = new Map();
for (const f of fs.readdirSync(PUB, { recursive: true })) { const p = path.join(PUB, f); if (fs.statSync(p).isFile()) { const d = fs.readFileSync(p); ARQ.set('/' + f.split(path.sep).join('/'), { d, z: require('node:zlib').gzipSync(d), t: TIPO[path.extname(f)] || 'application/octet-stream', e: '"' + sha(d).slice(0, 20) + '"' }); } }
const STR = PAG.ativo && PAG.provedor === 'stripe', SJ = STR ? ' https://js.stripe.com https://*.js.stripe.com https://checkout.stripe.com' : '', CSP = `default-src 'none'; script-src 'self'${SJ}; frame-src ${STR ? "https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://checkout.stripe.com" : "'none'"}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:${STR ? ' https://*.stripe.com' : ''}; media-src blob:; connect-src 'self'${STR ? ' https://api.stripe.com https://checkout.stripe.com' : ''}; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
const srv = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin'); if (seguro(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  const p = String(req.url).split('?')[0];
  if (p.startsWith('/api/')) { try { const j = await api(req, res, p.slice(5)); if (j) { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(j)); } } catch (e) { if (!e.status) console.error(e); if (!res.headersSent) { res.writeHead(e.status || 500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify({ code: e.code && e.status ? e.code : 'unavailable', message: e.status ? e.message : 'Erro no servidor' })); } } return; }
  const f = ARQ.get(p === '/' ? '/index.html' : p); if (!f || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Página não encontrada'); }
  res.setHeader('Content-Security-Policy', CSP); res.setHeader('ETag', f.e); res.setHeader('Cache-Control', 'no-cache'); res.setHeader('Vary', 'Accept-Encoding'); if (req.headers['if-none-match'] === f.e) { res.writeHead(304); return res.end(); }
  const z = /\bgzip\b/.test(req.headers['accept-encoding'] || ''); res.writeHead(200, { 'Content-Type': f.t, ...(z ? { 'Content-Encoding': 'gzip' } : {}) }); res.end(req.method === 'HEAD' ? undefined : z ? f.z : f.d);
});

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'criar-admin') (async () => { const e = emailOk(arg), s = provisoria(), k = Q.email.get(e); k ? q("UPDATE usuarios SET nivel='admin', hash=? WHERE id=?").run(await cifra(s), k.id) : q('INSERT INTO usuarios VALUES(?,?,?,?,?,?)').run(crypto.randomBytes(9).toString('base64url'), e, 'Administrador', await cifra(s), 'admin', Date.now()); if (k) { q('DELETE FROM sessoes WHERE uid=?').run(k.id); Q.tira.run('papeis', k.id); } console.log(`Administrador: ${e}\nSenha provisória: ${s}\nTroque em Conta depois de entrar.`); })().catch(e => { console.error(e.message); process.exit(1); });
else if (cmd === 'primeiro-admin') (async () => { // lê e-mail e senha da entrada; não faz nada se já houver administrador
  if (admins()) return console.log('Administrador já existe; nada mudou.'); const [e, p] = fs.readFileSync(0, 'utf8').split(/\r?\n/), email = emailOk(e), h = await cifra(senhaOk(p)), k = Q.email.get(email);
  k ? q("UPDATE usuarios SET nivel='admin', hash=? WHERE id=?").run(h, k.id) : q('INSERT INTO usuarios VALUES(?,?,?,?,?,?)').run(crypto.randomBytes(9).toString('base64url'), email, 'Administrador', h, 'admin', Date.now()); if (k) q('DELETE FROM sessoes WHERE uid=?').run(k.id); console.log('Administrador criado.');
})().catch(e => { console.error('Administrador não criado: ' + e.message); process.exit(1); });
else if (cmd === 'criar-webhook') require('./pagamentos.js').criarWebhook(arg).then(m => console.log('Webhook do Stripe: ' + m + '.')).catch(e => { console.log('Webhook do Stripe: não criado (' + e.message.replace(/\b(sk|rk|whsec)_\w+/g, '***').slice(0, 160) + ').'); });
else if (cmd === 'testar-pagamento') require('./pagamentos.js').testar().then(m => console.log('Pagamento: ' + m)).catch(e => console.log('Pagamento: falhou (' + e.message.replace(/\b(sk|rk|pk|whsec)_\w+/g, '***').slice(0, 200) + ')'));
else if (cmd === 'testar-ia') IA.testar().then(o => { console.log('IA:', Object.keys(o).length ? Object.entries(o).map(x => x.join(' ')).join('; ') : 'nenhuma chave configurada'); });
else if (cmd === 'backup') { const f = path.join(DADOS, 'backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.db'); q('VACUUM INTO ?').run(f); console.log(f); }
else { srv.listen(PORTA, HOST, () => console.log(`Barbapp em http://${HOST}:${PORTA}`)); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { ouvintes.forEach(o => o.res.end()); srv.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); }); }
