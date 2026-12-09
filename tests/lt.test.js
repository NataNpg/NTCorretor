const test = require('node:test');
const assert = require('node:assert');
const NT = Object.assign({}, require('../lib/settings.js'), require('../lib/lt.js'));

const S = { language: 'pt-BR', serverUrl: 'https://api.languagetool.org/' };

test('buildLtRequest corta o texto em 20000 caracteres', () => {
  const { init } = NT.buildLtRequest(S, 'a'.repeat(25000));
  assert.strictEqual(new URLSearchParams(init.body).get('text').length, 20000);
});
test('buildLtRequest monta a URL sem barra duplicada', () => {
  assert.strictEqual(NT.buildLtRequest(S, 'oi').url, 'https://api.languagetool.org/v2/check');
});
test('buildLtRequest com auto envia preferredVariants', () => {
  const { init } = NT.buildLtRequest({ ...S, language: 'auto' }, 'oi');
  const p = new URLSearchParams(init.body);
  assert.strictEqual(p.get('language'), 'auto');
  assert.strictEqual(p.get('preferredVariants'), 'pt-BR,pt-PT');
});
test('parseLtResponse guarda o trecho original', () => {
  const text = 'Eu fui na casa';
  const json = { matches: [{ offset: 7, length: 2, message: 'm', replacements: [{ value: 'à' }, { value: 'a' }], rule: { id: 'R', issueType: 'grammar' } }] };
  const [m] = NT.parseLtResponse(json, text);
  assert.strictEqual(m.original, 'na');
  assert.deepStrictEqual(m.replacements, ['à', 'a']);
  assert.strictEqual(m.ruleId, 'R');
});
test('parseLtResponse mantém offsets com emoji antes do erro', () => {
  const text = '😀 conserteza';
  const json = { matches: [{ offset: 3, length: 10, message: 'm', replacements: [{ value: 'com certeza' }], rule: { id: 'R', issueType: 'misspelling' } }] };
  assert.strictEqual(NT.parseLtResponse(json, text)[0].original, 'conserteza');
});
test('parseLtResponse limita a 5 sugestões', () => {
  const reps = Array.from({ length: 9 }, (_, i) => ({ value: 'x' + i }));
  const json = { matches: [{ offset: 0, length: 1, message: 'm', replacements: reps, rule: { id: 'R', issueType: 'x' } }] };
  assert.strictEqual(NT.parseLtResponse(json, 'abc')[0].replacements.length, 5);
});
test('ltErrorMessage(429) avisa do limite', () => {
  assert.match(NT.ltErrorMessage(429), /Limite/);
});

test('buildLtRequest com picky pede revisão rigorosa', () => {
  const p = new URLSearchParams(NT.buildLtRequest({ ...S, picky: true }, 'oi').init.body);
  assert.strictEqual(p.get('level'), 'picky');
});
test('buildLtRequest sem picky não envia level', () => {
  const p = new URLSearchParams(NT.buildLtRequest({ ...S, picky: false }, 'oi').init.body);
  assert.strictEqual(p.get('level'), null);
});
