// IA com failsafe, no modelo e com as chaves do APPET: tenta cada provedor na ordem de AI_ORDER até um responder.
// Só entram provedores com chave própria, porque as imagens podem ser fotos de clientes.
'use strict';
const E = process.env, TEMPO = 60000, modelos = (a, b) => [a, ...String(b || '').split(',').map(x => x.trim()).filter(Boolean)];
const limpo = m => String(m || '').replace(/\b(sk|org|proj|key|req|AIza)[-_]?[\w-]{6,}/gi, '***').replace(/\s+/g, ' ').slice(0, 170); // motivo do erro, sem chaves
async function post(url, cab, corpo) {
  const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(TEMPO), headers: { 'content-type': 'application/json', ...cab }, body: JSON.stringify(corpo) });
  if (!r.ok) { const m = await r.json().then(j => (Array.isArray(j) ? j[0] : j)?.error?.message).catch(() => ''); throw new Error(`HTTP ${r.status} ${limpo(m)}`.trim()); } return r.json();
}
const openai = (base, chave, modelo, t, im) => post(base.replace(/\/$/, '') + '/chat/completions', { authorization: 'Bearer ' + chave }, { model: modelo, messages: [{ role: 'user', content: [{ type: 'text', text: t }, ...im.map(d => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + d } }))] }] }).then(d => d.choices?.[0]?.message?.content || '');
const gkey = () => E.GEMINI_API_KEY || E.GOOGLE_API_KEY, P = {
  claude: { ok: () => E.ANTHROPIC_API_KEY, run: (t, im) => post((E.ANTHROPIC_BASE || 'https://api.anthropic.com') + '/v1/messages', { 'x-api-key': E.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, { model: E.CLAUDE_MODEL || E.ANTHROPIC_MODEL || 'claude-haiku-5-5', max_tokens: 4000, messages: [{ role: 'user', content: [...im.map(d => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: d } })), { type: 'text', text: t }] }] }).then(d => (d.content || []).map(c => c.text || '').join('')) },
  gemini: { ok: gkey, run: async (t, im) => { const er = []; for (const m of new Set([...modelos(E.GEMINI_MODEL || 'gemini-flash-latest', E.GEMINI_FALLBACK_MODELS), 'gemini-3.5-flash-lite', 'gemini-flash-latest'])) try { const d = await post(`${E.GEMINI_BASE || 'https://generativelanguage.googleapis.com'}/v1beta/models/${m}:generateContent`, { 'x-goog-api-key': gkey() }, { contents: [{ role: 'user', parts: [...im.map(x => ({ inline_data: { mime_type: 'image/jpeg', data: x } })), { text: t }] }] }), s = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''); if (s.trim()) return s; er.push(m + ': resposta vazia'); } catch (x) { er.push(m + ': ' + x.message); } throw new Error(er.join(' | ')); } },
  openai: { ok: () => E.OPENAI_API_KEY, run: (t, im) => openai(E.OPENAI_BASE_URL || 'https://api.openai.com/v1', E.OPENAI_API_KEY, E.OPENAI_MODEL || 'gpt-4o-mini', t, im) },
  openai_alt: { ok: () => E.OPENAI_ALT_API_KEY && E.OPENAI_ALT_BASE_URL, run: (t, im) => openai(E.OPENAI_ALT_BASE_URL, E.OPENAI_ALT_API_KEY, E.OPENAI_ALT_MODEL || 'gpt-4o-mini', t, im) }
};
const ordem = () => [...new Set([...(E.AI_ORDER || '').split(',').map(s => s.trim()).map(s => s === 'anthropic' ? 'claude' : s), 'claude', 'gemini', 'openai', 'openai_alt'])].filter(n => P[n]?.ok());
const json = s => JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
module.exports = {
  provedores: ordem,
  perguntar: async (texto, imagens = []) => { for (const n of ordem()) try { return json(await P[n].run(texto, imagens)); } catch (e) { console.warn(`[ia] ${n}: ${e.name === 'SyntaxError' ? 'resposta fora do formato' : e.message}`); } throw new Error('Nenhum provedor de IA respondeu'); },
  testar: async () => { const o = {}; for (const n of ordem()) try { json(await P[n].run('Responda só com este JSON: {"ok":true}', [])); o[n] = 'responde'; } catch (e) { o[n] = 'falhou: ' + (e.name === 'SyntaxError' ? 'formato' : e.message); } return o; }
};
