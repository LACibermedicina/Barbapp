// Pagamento das reservas, no mesmo modelo do APPET: Stripe Checkout (formulário embutido) ou Mercado Pago.
// Mesmos nomes de variáveis, então as chaves podem vir de /etc/m3d/comum.env.
'use strict';
const crypto = require('node:crypto');
const E = process.env, VERSAO = '2026-03-25.dahlia', STRIPE = E.STRIPE_API || 'https://api.stripe.com', MP = E.MERCADOPAGO_API || 'https://api.mercadopago.com';
const PROV = E.PAYMENT_PROVIDER || 'stripe', TESTE = /^(sk|rk)_test_/.test(E.STRIPE_SECRET_KEY || ''), URL_PUB = (E.PUBLIC_URL || `http://localhost:${E.PORT || 3000}`).replace(/\/$/, '');
let PMC = (TESTE ? E.STRIPE_PMC_TEST : E.STRIPE_PMC_LIVE || E.STRIPE_PAYMENT_METHOD_CONFIGURATION) || null;
const ativo = PROV === 'stripe' ? !!(E.STRIPE_SECRET_KEY && E.STRIPE_PUBLISHABLE_KEY) : PROV === 'mercadopago' && !!E.MERCADOPAGO_ACCESS_TOKEN;

const online = ativo && E.PAGAMENTO_ONLINE !== 'nao'; // desligado, não abre cobrança nova, mas ainda confere e reembolsa as antigas

const plano = (o, p = '', q = new URLSearchParams()) => { for (const [k, v] of Object.entries(o)) { const n = p ? `${p}[${k}]` : k; if (v && typeof v === 'object') plano(v, n, q); else if (v !== undefined && v !== null) q.append(n, String(v)); } return q; };
async function stripe(m, rota, corpo, chave) {
  const r = await fetch(STRIPE + '/v1/' + rota, { method: m, signal: AbortSignal.timeout(20000), headers: { authorization: 'Bearer ' + E.STRIPE_SECRET_KEY, 'stripe-version': VERSAO, ...(corpo ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(chave ? { 'idempotency-key': chave } : {}) }, body: corpo && plano(corpo) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error('Stripe: ' + (j.error?.message || r.status)), { param: j.error?.param }); return j;
}
async function mp(m, rota, corpo, chave) {
  const r = await fetch(MP + rota, { method: m, signal: AbortSignal.timeout(20000), headers: { authorization: 'Bearer ' + E.MERCADOPAGO_ACCESS_TOKEN, 'content-type': 'application/json', ...(chave ? { 'x-idempotency-key': chave } : {}) }, body: corpo && JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error('Mercado Pago: ' + r.status); return j;
}
const semPmc = e => e.param === 'payment_method_configuration' || /No such payment_method_configuration/i.test(e.message);

const sessao = ({ id, valor, nome, meta }) => ({ ui_mode: 'form', mode: 'payment', line_items: { 0: { quantity: 1, price_data: { currency: 'brl', unit_amount: valor, product_data: { name: nome } } } }, billing_address_collection: 'auto', phone_number_collection: { enabled: false }, automatic_tax: { enabled: false }, submit_type: 'auto', integration_identifier: 'custom_embedded_web_0001', return_url: `${URL_PUB}/?pagamento=${id}#conta`, client_reference_id: id, metadata: meta, expires_at: Math.floor(Date.now() / 1000) + 23 * 3600 });

module.exports = ({ db, ler, avisa, erro }) => {
  db.exec(`CREATE TABLE IF NOT EXISTS pagamentos(id TEXT PRIMARY KEY, slot TEXT NOT NULL, uid TEXT NOT NULL, valor INTEGER NOT NULL, provedor TEXT NOT NULL, sessao TEXT, segredo TEXT, url TEXT, status TEXT NOT NULL DEFAULT 'pendente', ref TEXT, em INTEGER, pago_em INTEGER);
CREATE INDEX IF NOT EXISTS pag_slot ON pagamentos(slot);
CREATE TABLE IF NOT EXISTS estado(k TEXT PRIMARY KEY, v TEXT);`);
  // métodos que o Stripe ofereceu na última sessão; a tela só promete o que existe na conta
  let mets = []; try { mets = JSON.parse(db.prepare("SELECT v FROM estado WHERE k='metodos'").get()?.v || '[]'); } catch { }
  const aprende = l => { if (Array.isArray(l) && l.length && l.join() !== mets.join()) { mets = l; db.prepare("INSERT INTO estado VALUES('metodos',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(l)); } };
  const um = id => db.prepare('SELECT * FROM pagamentos WHERE id=?').get(id), marca = (id, s) => db.prepare("UPDATE pagamentos SET status=? WHERE id=? AND status='pendente'").run(s, id), fila = new Map();
  const quita = (id, ref) => { const r = db.prepare("UPDATE pagamentos SET status='pago', ref=?, pago_em=? WHERE id=? AND status IN('pendente','expirado')").run(ref || null, Date.now(), id); if (r.changes) avisa('pagos', id); };
  const mpOk = (p, d) => p.status === 'approved' && p.external_reference === d.id && Math.round(p.transaction_amount * 100) >= d.valor;
  const pagaS = (s, d) => s.id === d.sessao && s.payment_status === 'paid' && s.amount_total === d.valor && s.currency === 'brl';
  async function confere(d) { // consulta o provedor, para valer mesmo sem webhook
    if (d.status !== 'pendente' || !d.sessao) return d;
    if (d.provedor === 'stripe') { const s = await stripe('GET', 'checkout/sessions/' + encodeURIComponent(d.sessao)); if (pagaS(s, d)) quita(d.id, s.payment_intent); else if (s.status === 'expired') marca(d.id, 'expirado'); }
    else { const r = await mp('GET', '/v1/payments/search?external_reference=' + encodeURIComponent(d.id)), p = (r.results || []).find(x => mpOk(x, d)); if (p) quita(d.id, String(p.id)); else if (Date.now() - d.em > 864e5) marca(d.id, 'expirado'); }
    return um(d.id);
  }
  const encerra = async d => { if (d.provedor === 'stripe' && d.sessao) await stripe('POST', `checkout/sessions/${encodeURIComponent(d.sessao)}/expire`, {}).catch(() => { }); marca(d.id, 'expirado'); };
  const saida = d => ({ id: d.id, provedor: d.provedor, segredo: d.segredo, url: d.url, chave: d.provedor === 'stripe' ? E.STRIPE_PUBLISHABLE_KEY : null, teste: TESTE, valor: d.valor });
  async function abre(u, slot) {
    if (!online) throw erro(503, 'unavailable', 'Pagamento online indisponível. Pague na barbearia.');
    const s = ler('slots', slot); if (!s || !(u.admin || ler('pedidos', u.id)?.items?.[slot])) throw erro(404, 'invalid_argument', 'Reserva não encontrada'); if (['cancelado', 'faltou'].includes(s.status)) throw erro(409, 'invalid_argument', 'Esta reserva foi cancelada');
    const valor = Math.round(s.total * 100); if (!(valor >= 50)) throw erro(400, 'invalid_argument', 'Esta reserva não tem valor a pagar online');
    const jaPago = () => { if (db.prepare("SELECT 1 FROM pagamentos WHERE slot=? AND status='pago'").get(slot)) throw erro(409, 'invalid_argument', 'Esta reserva já está paga'); }; jaPago();
    for (const d of db.prepare("SELECT * FROM pagamentos WHERE slot=? AND status='pendente'").all(slot)) { const n = await confere(d).catch(() => d); jaPago(); if (n.status !== 'pendente') continue; if (n.sessao && n.valor === valor && n.provedor === PROV && n.uid === u.id && Date.now() - n.em < 22 * 36e5) return saida(n); await encerra(n); }
    const id = 'brb_' + crypto.randomBytes(12).toString('base64url'), nome = `Reserva ${slot}`; db.prepare('INSERT INTO pagamentos(id,slot,uid,valor,provedor,em) VALUES(?,?,?,?,?,?)').run(id, slot, u.id, valor, PROV, Date.now());
    const meta = { app: 'barbapp', orderId: id, slot };
    try {
      if (PROV === 'stripe') {
        const p = sessao({ id, valor, nome, meta });
        let r; try { r = await stripe('POST', 'checkout/sessions', PMC ? { ...p, payment_method_configuration: PMC } : p, id); } catch (e) { if (!PMC || !semPmc(e)) throw e; console.warn(`[pagamento] ${PMC} não existe nesta conta Stripe; usando os métodos padrão.`); PMC = null; r = await stripe('POST', 'checkout/sessions', p, id + '-2'); }
        aprende(r.payment_method_types); db.prepare('UPDATE pagamentos SET sessao=?, segredo=? WHERE id=?').run(r.id, r.client_secret, id);
      } else {
        const v = `${URL_PUB}/?pagamento=${id}#conta`, r = await mp('POST', '/checkout/preferences', { items: [{ title: nome, quantity: 1, unit_price: valor / 100, currency_id: 'BRL' }], external_reference: id, metadata: meta, back_urls: { success: v, failure: v, pending: v }, auto_return: 'approved', notification_url: `${URL_PUB}/api/pay/webhook/mercadopago` }, id);
        db.prepare('UPDATE pagamentos SET sessao=?, url=? WHERE id=?').run(r.id, r.init_point, id);
      }
    } catch (e) { console.error('[pagamento]', e.message); marca(id, 'falhou'); throw erro(502, 'upstream_error', 'Não foi possível abrir o pagamento agora. Tente de novo ou pague na barbearia.'); }
    return saida(um(id));
  }
  function assinatura(bruto, cab) {
    const k = [E.STRIPE_WEBHOOK_SECRET, E.STRIPE_WEBHOOK_SECRET_BARBAPP].filter(Boolean), p = String(cab || '').split(',').map(x => x.split('=')), t = p.find(x => x[0] === 't')?.[1]; if (!k.length || !t || Math.abs(Date.now() / 1000 - t) > 300) return false;
    return k.some(s => { const h = crypto.createHmac('sha256', s).update(t + '.').update(bruto).digest('hex'); return p.some(([n, v]) => n === 'v1' && v?.length === h.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(h))); });
  }
  setInterval(async () => { if (!ativo) return; for (const d of db.prepare("SELECT * FROM pagamentos WHERE status='pendente' AND em>? AND provedor=? ORDER BY em DESC LIMIT 50").all(Date.now() - 2 * 864e5, PROV)) await confere(d).catch(() => { }); }, 6e5).unref();
  return {
    ativo, online, metodos: () => PROV === 'mercadopago' ? ['card', 'pix'] : mets, provedor: PROV, teste: TESTE,
    abrir: (u, slot) => { const a = (fila.get(slot) || Promise.resolve()).catch(() => { }).then(() => abre(u, slot)); fila.set(slot, a); a.finally(() => fila.get(slot) === a && fila.delete(slot)).catch(() => { }); return a; },
    situacao: async (u, id) => { let d = um(id); if (!d || !(u.admin || d.uid === u.id)) throw erro(404, 'invalid_argument', 'Pagamento não encontrado'); d = await confere(d).catch(e => (console.warn('[pagamento]', e.message), d)); return { id: d.id, slot: d.slot, status: d.status, valor: d.valor }; },
    lista: u => db.prepare(`SELECT id,slot,valor,status,pago_em em FROM pagamentos WHERE status IN('pago','reembolsado') ${u.admin ? '' : 'AND uid=?'} ORDER BY em DESC LIMIT 5000`).all(...(u.admin ? [] : [u.id])).map(({ id, ...data }) => ({ id, data })),
    dono: id => um(id)?.uid,
    cancelou: slot => { for (const d of db.prepare("SELECT * FROM pagamentos WHERE slot=? AND status='pendente'").all(slot)) encerra(d).catch(() => { }); },
    reembolsar: async id => {
      const d = um(id); if (d?.status !== 'pago') throw erro(409, 'invalid_argument', 'Este pagamento não pode ser reembolsado'); if (d.provedor !== PROV || !ativo) throw erro(503, 'unavailable', 'As chaves deste pagamento não estão configuradas');
      try { if (d.provedor === 'stripe') await stripe('POST', 'refunds', { payment_intent: d.ref, metadata: { app: 'barbapp', orderId: id } }, 'reemb-' + id); else await mp('POST', `/v1/payments/${encodeURIComponent(d.ref)}/refunds`, {}, 'reemb-' + id); } catch (e) { console.error('[reembolso]', e.message); throw erro(502, 'upstream_error', 'O reembolso não foi aceito. Confira no painel do ' + (d.provedor === 'stripe' ? 'Stripe' : 'Mercado Pago') + '.'); }
      db.prepare("UPDATE pagamentos SET status='reembolsado' WHERE id=?").run(id); avisa('pagos', id); return { ok: true };
    },
    webhook: async (prov, req, bruto, q) => {
      if (prov === 'stripe') {
        if (!assinatura(bruto, req.headers['stripe-signature'])) throw erro(400, 'invalid_argument', 'Assinatura inválida'); const ev = JSON.parse(bruto), s = ev.data?.object;
        if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(ev.type)) { const d = um(String(s?.client_reference_id || '')); if (d && pagaS(s, d)) quita(d.id, s.payment_intent); } // pedidos de outros apps da mesma conta são ignorados
      } else if (prov === 'mercadopago' && E.MERCADOPAGO_ACCESS_TOKEN) {
        let id = q.get('data.id') || q.get('id'); try { id = JSON.parse(bruto)?.data?.id || id; } catch { } if (/^\d{1,20}$/.test(String(id || ''))) { const p = await mp('GET', '/v1/payments/' + id), d = um(String(p.external_reference || '')); if (d && mpOk(p, d)) quita(d.id, String(p.id)); }
      } return { ok: true };
    }
  };
};

// Cria o aviso (webhook) deste app na conta Stripe e grava o segredo em um arquivo. Não repete se já existir.
module.exports.criarWebhook = async arquivo => {
  if (PROV !== 'stripe' || !E.STRIPE_SECRET_KEY) return 'sem chave do Stripe; nada foi criado'; if (E.STRIPE_WEBHOOK_SECRET_BARBAPP) return 'já configurado';
  const url = URL_PUB + '/api/pay/webhook/stripe'; if (!url.startsWith('https://')) return 'precisa de HTTPS; nada foi criado';
  const l = await stripe('GET', 'webhook_endpoints?limit=100'); if ((l.data || []).some(w => w.url === url)) return 'já existe no Stripe, mas o segredo não está neste servidor. Apague esse webhook no Stripe e rode de novo';
  const w = await stripe('POST', 'webhook_endpoints', { url, enabled_events: { 0: 'checkout.session.completed', 1: 'checkout.session.async_payment_succeeded' }, api_version: VERSAO, description: 'Barbapp', metadata: { app: 'barbapp' } });
  require('node:fs').writeFileSync(arquivo, 'STRIPE_WEBHOOK_SECRET_BARBAPP=' + w.secret + '\n', { mode: 0o600 }); return 'criado';
};

// Abre uma sessão real com os parâmetros do app e a encerra em seguida: ninguém é cobrado.
module.exports.testar = async () => {
  if (PROV !== 'stripe' || !ativo) return ativo ? 'Mercado Pago configurado' : 'sem chaves'; const id = 'brb_teste_' + Date.now(), p = sessao({ id, valor: 100, nome: 'Teste do Barbapp', meta: { app: 'barbapp', teste: 'sim' } });
  let r, x = ''; try { r = await stripe('POST', 'checkout/sessions', PMC ? { ...p, payment_method_configuration: PMC } : p, id); } catch (e) { if (!PMC || !semPmc(e)) throw e; x = '; configuração de métodos não existe na conta, usando a padrão'; r = await stripe('POST', 'checkout/sessions', p, id + '-2'); }
  await stripe('POST', `checkout/sessions/${encodeURIComponent(r.id)}/expire`, {}); return `Stripe aceitou a sessão${TESTE ? ' (modo de teste)' : ' (modo real)'}, métodos: ${(r.payment_method_types || []).join(', ') || 'definidos pela conta'}${x}`;
};
