const test = require('node:test');
const assert = require('node:assert');
const NT = Object.assign({}, require('../lib/ai.js'), require('../lib/text.js'));

const A = { aiProvider: 'anthropic', aiKey: 'k', aiModel: 'claude-x', aiEndpoint: '' };
const O = { aiProvider: 'openai', aiKey: 'k', aiModel: 'gpt-x', aiEndpoint: 'https://api.openai.com/v1/' };

test('Anthropic usa os cabeçalhos exigidos', () => {
  const { url, init } = NT.buildAiRequest(A, 'oi');
  assert.strictEqual(url, 'https://api.anthropic.com/v1/messages');
  assert.strictEqual(init.headers['x-api-key'], 'k');
  assert.strictEqual(init.headers['anthropic-version'], '2023-06-01');
  assert.strictEqual(init.headers['anthropic-dangerous-direct-browser-access'], 'true');
});
test('compatível com OpenAI termina em /chat/completions sem barra dupla', () => {
  const { url, init } = NT.buildAiRequest(O, 'oi');
  assert.strictEqual(url, 'https://api.openai.com/v1/chat/completions');
  assert.strictEqual(init.headers.Authorization, 'Bearer k');
});
test('o prompt manda devolver só o texto corrigido', () => {
  const body = JSON.parse(NT.buildAiRequest(O, 'oi').init.body);
  assert.match(JSON.stringify(body), /apenas o texto corrigido/i);
});
test('parseAiResponse (anthropic) limpa cerca de código e aspas', () => {
  const r = (t) => NT.parseAiResponse('anthropic', { content: [{ type: 'text', text: t }] });
  assert.strictEqual(r('```\nOlá, mundo.\n```'), 'Olá, mundo.');
  assert.strictEqual(r('"Olá, mundo."'), 'Olá, mundo.');
  assert.strictEqual(r('  Olá  '), 'Olá');
});
test('parseAiResponse (openai) lê choices[0].message.content', () => {
  assert.strictEqual(NT.parseAiResponse('openai', { choices: [{ message: { content: ' Oi ' } }] }), 'Oi');
});
test('parseAiResponse devolve vazio se faltar o campo', () => {
  assert.strictEqual(NT.parseAiResponse('openai', {}), '');
  assert.strictEqual(NT.parseAiResponse('anthropic', { content: [] }), '');
});
test('aiHosts devolve a origem do endereço compatível e nada para Anthropic', () => {
  assert.deepStrictEqual(NT.aiHosts(O), ['https://api.openai.com/*']);
  assert.deepStrictEqual(NT.aiHosts(A), ['https://api.anthropic.com/*']);
});

test('aiTruncated detecta corte por limite de tokens nos dois provedores', () => {
  assert.strictEqual(NT.aiTruncated('anthropic', { stop_reason: 'max_tokens', content: [] }), true);
  assert.strictEqual(NT.aiTruncated('anthropic', { stop_reason: 'end_turn' }), false);
  assert.strictEqual(NT.aiTruncated('openai', { choices: [{ finish_reason: 'length' }] }), true);
  assert.strictEqual(NT.aiTruncated('openai', { choices: [{ finish_reason: 'stop' }] }), false);
});

test('diffMatches separa cada correção da IA em sugestões individuais', () => {
  const a = 'cassa da arvore de madera';
  const b = 'casa da árvore de madeira';
  const ms = NT.diffMatches(a, b);
  assert.deepStrictEqual(ms.map((m) => [m.original, m.replacements[0]]), [['cassa', 'casa'], ['arvore', 'árvore'], ['madera', 'madeira']]);
  assert.ok(ms.every((m) => a.slice(m.offset, m.offset + m.length) === m.original));
  assert.strictEqual(ms[0].ruleId, 'NT_IA');
});
test('diffMatches: vírgula inserida vira troca da palavra anterior, nunca sugestão vazia', () => {
  const a = 'Oi tudo bem mas nao';
  const b = 'Oi, tudo bem, mas não';
  const ms = NT.diffMatches(a, b);
  assert.ok(ms.every((m) => m.length > 0));
  assert.strictEqual(NT.applyAllText(a, ms), b);
});
test('diffMatches: aplicar todas reproduz o texto da IA (inserção, remoção, ponto final)', () => {
  for (const [a, b] of [
    ['Eu eu vou ao mercado', 'Eu vou ao mercado.'],
    ['vou muito', 'vou, muito bem'],
    ['Olá\nvocê pode ajudar', 'Olá!\nVocê pode ajudar?'],
    ['igual', 'igual']
  ]) {
    assert.strictEqual(NT.applyAllText(a, NT.diffMatches(a, b)), b, a + ' → ' + b);
  }
});
test('diffMatches: textos iguais não geram sugestões; textos enormes devolvem null', () => {
  assert.deepStrictEqual(NT.diffMatches('tudo certo', 'tudo certo'), []);
  assert.strictEqual(NT.diffMatches('a '.repeat(3000), 'b '.repeat(3000)), null);
});
test('prompt da IA pede correção completa e proíbe reescrever', () => {
  const { init } = NT.buildAiRequest({ aiProvider: 'openai', aiEndpoint: 'https://x/v1', aiKey: 'k', aiModel: 'm' }, 'oi');
  const sys = JSON.parse(init.body).messages[0].content;
  for (const w of [/v[ií]rgula/i, /ponto final/i, /interrogação/i, /exclamação/i, /não reescreva/i]) assert.match(sys, w);
});
