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

const pun = (text) => NT.localRules(text, { punct: true });
const ids = (ms) => ms.map((m) => m.ruleId);

test('pontuação desligada por padrão: sem ponto final nem vírgula', () => {
  assert.deepStrictEqual(NT.localRules('Eu fui ao mercado mas não achei nada'), []);
});
test('vírgula antes de "mas"', () => {
  const ms = pun('Eu fui ao mercado mas não achei nada.').filter((m) => m.ruleId === 'NT_VIRGULA');
  assert.strictEqual(ms.length, 1);
  assert.strictEqual(ms[0].original, ' mas');
  assert.deepStrictEqual(ms[0].replacements, [', mas']);
  assert.strictEqual(NT.applyAllText('Eu fui ao mercado mas não achei nada.', ms), 'Eu fui ao mercado, mas não achei nada.');
});
test('não repete vírgula que já existe antes de "mas"', () => {
  assert.deepStrictEqual(ids(pun('Eu fui ao mercado, mas não achei nada.')), []);
});
test('vírgula depois de "No entanto" no começo da frase', () => {
  const t = 'Gostei do produto. No entanto ele chegou quebrado.';
  const ms = pun(t).filter((m) => m.ruleId === 'NT_VIRGULA');
  assert.strictEqual(NT.applyAllText(t, ms), 'Gostei do produto. No entanto, ele chegou quebrado.');
});
test('sem ponto final em frase com 4 palavras ou mais', () => {
  const t = 'Vou chegar mais tarde hoje';
  const ms = pun(t).filter((m) => m.ruleId === 'NT_PONTO_FINAL');
  assert.strictEqual(ms.length, 1);
  assert.strictEqual(NT.applyAllText(t, ms), 'Vou chegar mais tarde hoje.');
});
test('ponto final não aparece em frase curta, link, lista ou pergunta', () => {
  for (const t of ['ok vou lá', 'Veja https://exemplo.com/a/b', '- item da lista aqui agora', 'Posso ajudar em algo mais']) {
    assert.ok(!ids(pun(t)).includes('NT_PONTO_FINAL'), t);
  }
});
test('ponto final em cada linha de um texto com várias linhas', () => {
  const t = 'Chegamos bem no hotel\nA viagem foi muito boa.';
  const ms = pun(t).filter((m) => m.ruleId === 'NT_PONTO_FINAL');
  assert.strictEqual(NT.applyAllText(t, ms), 'Chegamos bem no hotel.\nA viagem foi muito boa.');
});
test('saudação sozinha ganha exclamação', () => {
  const ms = pun('Bom dia').filter((m) => m.ruleId === 'NT_EXCLAMACAO');
  assert.strictEqual(NT.applyAllText('Bom dia', ms), 'Bom dia!');
  assert.ok(!ids(pun('Bom dia, tudo bem?')).includes('NT_EXCLAMACAO'));
});
