const test = require('node:test');
const assert = require('node:assert');
const NT = require('../lib/text.js');

const m = (offset, original, replacements, extra = {}) =>
  ({ offset, length: original.length, original, message: '', replacements, ruleId: 'R', issueType: 'grammar', ...extra });

test('canApply é false se o texto mudou', () => {
  assert.strictEqual(NT.canApply('Eu fui na casa', m(7, 'na', ['à'])), true);
  assert.strictEqual(NT.canApply('Eu fui no casa', m(7, 'na', ['à'])), false);
});
test('shiftMatches desloca por delta positivo', () => {
  const a = m(0, 'a', ['abc']), b = m(5, 'x', ['y']);
  assert.strictEqual(NT.shiftMatches([a, b], a, 'abc')[0].offset, 7);
});
test('shiftMatches desloca por delta negativo', () => {
  const a = m(0, 'abc', ['a']), b = m(5, 'x', ['y']);
  assert.strictEqual(NT.shiftMatches([a, b], a, 'a')[0].offset, 3);
});
test('shiftMatches remove o aplicado e os sobrepostos', () => {
  const a = m(2, 'abcd', ['z']), o = m(4, 'cd', ['w']), b = m(10, 'x', ['y']);
  const r = NT.shiftMatches([a, o, b], a, 'z');
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].original, 'x');
});
test('applyAllText aplica a primeira sugestão de cada um', () => {
  const t = 'conserteza a nivel';
  const r = NT.applyAllText(t, [m(0, 'conserteza', ['com certeza']), m(11, 'a nivel', ['em nível'])]);
  assert.strictEqual(r, 'com certeza em nível');
});
test('applyAllText ignora match sem sugestão', () => {
  assert.strictEqual(NT.applyAllText('abc', [m(0, 'abc', [])]), 'abc');
});
test('applyAllText respeita emoji antes do erro', () => {
  assert.strictEqual(NT.applyAllText('😀 xis', [m(3, 'xis', ['dez'])]), '😀 dez');
});
test('filterMatches respeita dicionário e ignorados', () => {
  const a = m(0, 'Natanael', ['x'], { issueType: 'misspelling' });
  const b = m(9, 'foo', ['bar'], { issueType: 'misspelling' });
  const c = m(13, 'zzz', ['q'], { issueType: 'grammar', ruleId: 'IGN' });
  const r = NT.filterMatches([a, b, c], ['natanael'], new Set(['IGN|zzz']));
  assert.deepStrictEqual(r.map((x) => x.original), ['foo']);
});

test('applyAllText não aplica match cujo trecho mudou', () => {
  assert.strictEqual(NT.applyAllText('xyz abc', [m(0, 'abc', ['Z'])]), 'xyz abc');
});
test('applyAllText descarta match sobreposto', () => {
  const r = NT.applyAllText('abcdef', [m(0, 'abcd', ['X']), m(2, 'cdef', ['Y'])]);
  assert.strictEqual(r, 'Xef');
});
test('isSensitiveField bloqueia senha, cartão, código e nomes suspeitos', () => {
  assert.strictEqual(NT.isSensitiveField({ autocomplete: 'current-password' }), true);
  assert.strictEqual(NT.isSensitiveField({ autocomplete: 'cc-number' }), true);
  assert.strictEqual(NT.isSensitiveField({ autocomplete: 'one-time-code' }), true);
  assert.strictEqual(NT.isSensitiveField({ name: 'user_password' }), true);
  assert.strictEqual(NT.isSensitiveField({ id: 'cpf' }), true);
  assert.strictEqual(NT.isSensitiveField({ ariaLabel: 'Senha' }), true);
  assert.strictEqual(NT.isSensitiveField({ name: 'mensagem', id: 'msg', autocomplete: 'off' }), false);
});
