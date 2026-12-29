const { test, after } = require('node:test'), as = require('node:assert'), http = require('node:http');
const ped = []; let claude = 500; const f = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { ped.push([q.url, JSON.parse(b), q.headers]); const o = (s, x) => { r.writeHead(s); r.end(JSON.stringify(x)); }; if (q.url === '/v1/messages') return o(claude, { content: [{ text: 'Claro! {"de":"claude"}' }] }); if (q.url.includes('ruim')) return o(200, { candidates: [] }); if (q.url.includes('generateContent')) return o(200, { candidates: [{ content: { parts: [{ text: '```json\n{"de":"gemini"}\n```' }] } }] }); o(200, { choices: [{ message: { content: 'sem json' } }] }); }); });
after(() => f.close());
test('IA segue a ordem, passa para o próximo quando falha e envia a imagem', async () => {
  await new Promise(r => f.listen(0, '127.0.0.1', r)); const u = `http://127.0.0.1:${f.address().port}`; for (const k of Object.keys(process.env)) if (/^(ANTHROPIC|CLAUDE|GEMINI|GOOGLE_API|OPENAI|AI_)/.test(k)) delete process.env[k];
  const IA = require('../servidor/ia.js'); as.deepEqual(IA.provedores(), []); await as.rejects(IA.perguntar('x'));
  Object.assign(process.env, { ANTHROPIC_API_KEY: 'a', ANTHROPIC_BASE: u, GEMINI_API_KEY: 'g', GEMINI_BASE: u, GEMINI_MODEL: 'ruim', GEMINI_FALLBACK_MODELS: 'bom', OPENAI_API_KEY: 'o', OPENAI_BASE_URL: u, AI_ORDER: 'openai,pollinations_free,claude' });
  as.deepEqual(IA.provedores(), ['openai', 'claude', 'gemini', 'openai_alt'].slice(0, 3)); as.deepEqual(await IA.perguntar('oi', ['QUJD']), { de: 'gemini' });
  as.deepEqual(ped.map(p => p[0].split('/').pop()), ['completions', 'messages', 'ruim:generateContent', 'bom:generateContent']); as.equal(ped[1][1].messages[0].content[0].source.data, 'QUJD'); as.equal(ped[3][1].contents[0].parts[0].inline_data.data, 'QUJD');
  claude = 200; as.deepEqual(await IA.perguntar('oi'), { de: 'claude' });
});
