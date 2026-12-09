const test = require('node:test');
const assert = require('node:assert');

let listener; let calls = 0; let nextResponse; let permOk = true; let localExtra = {};
global.importScripts = (...f) => f.forEach((x) => require('../' + x));
global.chrome = {
  storage: {
    sync: { get: async (d) => d },
    local: { get: async (d) => Object.assign({}, d, localExtra) }
  },
  permissions: { contains: async () => permOk },
  runtime: { onMessage: { addListener: (fn) => { listener = fn; } } }
};
global.fetch = async () => { calls++; return nextResponse(); };
require('../background.js');

const send = (msg) => new Promise((resolve) => listener(msg, {}, resolve));
const ok = (json) => () => ({ ok: true, status: 200, json: async () => json });

test('check devolve matches e usa cache na segunda vez', async () => {
  nextResponse = ok({ matches: [{ offset: 0, length: 3, message: 'm', replacements: [{ value: 'Foi' }], rule: { id: 'R', issueType: 'grammar' } }] });
  const a = await send({ type: 'check', text: 'foi ali' });
  const before = calls;
  const b = await send({ type: 'check', text: 'foi ali' });
  assert.strictEqual(a.matches[0].original, 'foi');
  assert.strictEqual(calls, before);
  assert.deepStrictEqual(b, a);
});
test('429 vira mensagem de limite e não quebra a fila', async () => {
  nextResponse = () => ({ ok: false, status: 429 });
  const r = await send({ type: 'check', text: 'texto novo 1' });
  assert.match(r.error, /Limite/);
  nextResponse = ok({ matches: [] });
  const r2 = await send({ type: 'check', text: 'texto novo 2' });
  assert.deepStrictEqual(r2, { matches: [] });
});
test('duas consultas ao servidor ficam a pelo menos 3 s uma da outra', async () => {
  nextResponse = ok({ matches: [] });
  const t0 = Date.now();
  await send({ type: 'check', text: 'espaco 1' });
  await send({ type: 'check', text: 'espaco 2' });
  assert.ok(Date.now() - t0 >= 2900);
});
test('IA sem chave não chama a rede', async () => {
  const before = calls;
  const r = await send({ type: 'ai', text: 'oi' });
  assert.match(r.error, /chave/i);
  assert.strictEqual(calls, before);
});

test('sem permissão para o servidor, avisa em português e não chama a rede', async () => {
  permOk = false;
  const before = calls;
  const r = await send({ type: 'check', text: 'sem permissao 1' });
  permOk = true;
  assert.match(r.error, /permiss/i);
  assert.strictEqual(calls, before);
});
test('falha de rede vira mensagem em português', async () => {
  nextResponse = () => { throw new TypeError('Failed to fetch'); };
  const r = await send({ type: 'check', text: 'rede caiu 1' });
  assert.match(r.error, /conectar/i);
  assert.doesNotMatch(r.error, /Failed to fetch/);
});
test('IA cortada por limite de tokens devolve erro e não texto', async () => {
  localExtra = { aiKey: 'k', aiModel: 'm', aiProvider: 'anthropic' };
  nextResponse = ok({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'pedaço' }] });
  const r = await send({ type: 'ai', text: 'texto longo' });
  localExtra = {};
  assert.match(r.error, /longo/i);
  assert.strictEqual(r.text, undefined);
});

test('check junta as regras locais: pergunta sem ? aparece mesmo se o LanguageTool não achar nada', async () => {
  nextResponse = ok({ matches: [] });
  const r = await send({ type: 'check', text: 'Posso ajudar em algo mais' });
  assert.strictEqual(r.matches.length, 1);
  assert.strictEqual(r.matches[0].ruleId, 'NT_PERGUNTA');
});

test('erro 404 da IA mostra a mensagem real do provedor (formato Gemini em lista)', async () => {
  localExtra = { aiKey: 'k', aiModel: 'modelo-inexistente', aiProvider: 'openai', aiEndpoint: 'https://x.test/v1' };
  nextResponse = () => ({ ok: false, status: 404, text: async () => JSON.stringify([{ error: { code: 404, message: 'models/modelo-inexistente is not found' } }]) });
  const r = await send({ type: 'ai', text: 'oi' });
  localExtra = {};
  assert.match(r.error, /404/);
  assert.match(r.error, /modelo-inexistente is not found/);
});
test('erro da IA com corpo ilegível ainda devolve o número do erro', async () => {
  localExtra = { aiKey: 'k', aiModel: 'm', aiProvider: 'anthropic' };
  nextResponse = () => ({ ok: false, status: 401, text: async () => '<html>nao json</html>' });
  const r = await send({ type: 'ai', text: 'oi' });
  localExtra = {};
  assert.match(r.error, /401/);
});
