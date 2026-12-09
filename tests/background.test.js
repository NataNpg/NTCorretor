const test = require('node:test');
const assert = require('node:assert');

let listener; let calls = 0; let nextResponse;
global.importScripts = (...f) => f.forEach((x) => require('../' + x));
global.chrome = {
  storage: {
    sync: { get: async (d) => d },
    local: { get: async (d) => d }
  },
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
