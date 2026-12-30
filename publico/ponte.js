// Liga a interface ao servidor próprio: mesma API de dados, agora por HTTP com login.
{
  const api = async (m, u, b) => { const r = await fetch('/api/' + u, { method: m, headers: { 'X-Barbapp': '1', ...(b ? { 'Content-Type': 'application/json' } : {}) }, body: b && JSON.stringify(b), credentials: 'same-origin' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw { code: j.code || 'unavailable', message: j.message }; return j; };
  const eu = api('GET', 'eu').catch(() => ({})), meta = { fromCache: false, hasPendingWrites: false };
  const snap = (id, d) => ({ id, exists: !!d, data: () => d || undefined, metadata: meta }), ouv = new Set();
  const avisa = c => ouv.forEach(o => (!c || o.c === c) && o.f());
  let es; const liga = () => { if (es) return; es = new EventSource('/api/eventos'); let caiu = false; es.onmessage = e => avisa(e.data); es.onerror = () => caiu = true; es.onopen = () => { if (caiu) { caiu = false; avisa(); } }; };
  const ouvir = (c, le, ok, erro) => { let vivo = true, ped = false, de = false; const o = { c, f: async () => { if (ped) { de = true; return; } ped = true; try { const s = await le(); vivo && ok(s); } catch (e) { vivo && erro?.(e); } ped = false; if (de) { de = false; o.f(); } } }; ouv.add(o); liga(); o.f(); return () => { vivo = false; ouv.delete(o); }; };
  const doc = p => { const id = p.split('/').pop(), c = p.split('/')[0], get = async () => snap(id, (await api('GET', 'doc/' + p)).data), poe = op => async d => { await api('POST', 'doc/' + p, { op, data: d }); avisa(c); }; return { id, path: p, get, set: poe('set'), update: poe('update'), delete: poe('delete'), acquire: async o => ({ acquired: true, holder: o.holder }), onSnapshot: (a, b) => ouvir(c, get, a, b) }; };
  const col = c => { const q = fs => { const get = async () => { const l = (await api('GET', 'col/' + c)).docs.filter(d => fs.every(([k, v]) => d.data[k] === v)).map(d => snap(d.id, d.data)); return { docs: l, size: l.length, empty: !l.length, metadata: meta }; }; return { get, where: (k, _, v) => q([...fs, [k, v]]), onSnapshot: (a, b) => ouvir(c, get, a, b) }; }; return { ...q([]), doc: id => doc(c + '/' + id) }; };
  const b64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(f); });
  const ns = {
    db: async () => ({ doc, collection: col }),
    user: async () => { const u = await eu; return { id: async () => u.id || null, isOwner: async () => u.nivel === 'admin', canEdit: async () => u.nivel === 'admin', can: async () => !!u.id && !u.bloqueado }; },
    downloads: async () => ({ save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } }),
    sample: async () => { const u = await eu; return u.ia ? { json: async (texto, o = {}) => (await api('POST', 'ia', { texto, imagens: await Promise.all([].concat(o.images || []).map(b64)) })).valor } : null; }
  };
  eu.then(u => { window.BARBAPP.online = !!u.online; window.BARBAPP.metodos = u.metodos || []; });
  window.claude = { use: n => ns[n]?.() ?? Promise.resolve(null) };
  window.BARBAPP = {
    online: false, abrirPagamento: slot => api('POST', 'pagar', { slot }), situacao: id => api('GET', 'pagamento/' + id), reembolsar: id => api('POST', 'reembolso', { id }),
    entrar: (email, senha) => api('POST', 'entrar', { email, senha }), cadastrar: (nome, email, senha) => api('POST', 'cadastrar', { nome, email, senha }), sair: () => api('POST', 'sair', {}), trocar: (atual, nova) => api('POST', 'senha', { atual, nova }), excluir: () => api('POST', 'excluir', {}),
    usuarios: async () => (await api('GET', 'usuarios')).usuarios, papel: (id, papel, barb) => api('POST', 'usuarios/' + id, { papel, barb }), novaSenha: async id => (await api('POST', 'usuarios/' + id, { senha: true })).senha
  };
}
