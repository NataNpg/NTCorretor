const test = require('node:test');
const assert = require('node:assert');
const NT = Object.assign({}, require('../lib/text.js'), require('../lib/rules.js'));

const one = (text) => NT.localRules(text);

test('pergunta sem ponto: sugere ? na última palavra', () => {
  const [m] = one('Posso ajudar em algo mais');
  assert.strictEqual(m.ruleId, 'NT_PERGUNTA');
  assert.strictEqual(m.original, 'mais');
  assert.deepStrictEqual(m.replacements, ['mais?']);
  assert.strictEqual(m.offset, 21);
});
test('pergunta terminada em ponto: troca . por ?', () => {
  const [m] = one('Posso ajudar em algo mais.');
  assert.strictEqual(m.original, '.');
  assert.deepStrictEqual(m.replacements, ['?']);
});
test('palavras interrogativas iniciais', () => {
  assert.strictEqual(one('Quem é você').length, 1);
  assert.strictEqual(one('Por que você saiu').length, 1);
  assert.strictEqual(one('O que aconteceu').length, 1);
  assert.strictEqual(one('Qual é o seu nome.').length, 1);
});
test('não marca o que já tem ? nem afirmações', () => {
  assert.strictEqual(one('Posso ajudar em algo mais?').length, 0);
  assert.strictEqual(one('Eu posso ajudar').length, 0);
  assert.strictEqual(one('Pode deixar').length, 0);
  assert.strictEqual(one('Como sempre, estou bem').length, 0);
});
test('pergunta na segunda linha usa o offset certo', () => {
  const t = 'Oi\nQuando você chega';
  const [m] = one(t);
  assert.strictEqual(t.substr(m.offset, m.length), 'chega');
});
test('espaço antes de pontuação', () => {
  const [m] = one('Oi , tudo bem');
  assert.strictEqual(m.original, ' ,');
  assert.deepStrictEqual(m.replacements, [',']);
});
test('falta espaço depois da vírgula, sem falso alarme em números e links', () => {
  const [m] = one('Oi,tudo bem');
  assert.strictEqual(m.original, ',');
  assert.deepStrictEqual(m.replacements, [', ']);
  assert.strictEqual(one('custa 1,5 reais').length, 0);
  assert.strictEqual(one('veja http://a.com/x?y=1').length, 0);
});
test('espaços duplos', () => {
  const [m] = one('a  b');
  assert.strictEqual(m.original, '  ');
  assert.deepStrictEqual(m.replacements, [' ']);
});
test('palavra repetida', () => {
  const [m] = one('a casa casa grande');
  assert.strictEqual(m.original, 'casa casa');
  assert.deepStrictEqual(m.replacements, ['casa']);
  assert.strictEqual(one('não não').length, 0);
});
test('todos os matches seguem o formato do LanguageTool', () => {
  const [m] = one('Posso ajudar em algo mais');
  for (const k of ['offset', 'length', 'original', 'message', 'replacements', 'ruleId', 'issueType']) assert.ok(k in m, k);
});
test('mergeMatches descarta locais sobrepostos a um do LanguageTool e ordena', () => {
  const lt = [{ offset: 10, length: 4, original: 'abcd', message: '', replacements: [], ruleId: 'LT', issueType: 'x' }];
  const local = [
    { offset: 12, length: 2, original: 'cd', message: '', replacements: [], ruleId: 'L1', issueType: 'x' },
    { offset: 0, length: 1, original: 'a', message: '', replacements: [], ruleId: 'L2', issueType: 'x' }
  ];
  assert.deepStrictEqual(NT.mergeMatches(lt, local).map((m) => m.ruleId), ['L2', 'LT']);
});
