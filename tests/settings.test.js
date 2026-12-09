const test = require('node:test');
const assert = require('node:assert');
const NT = require('../lib/settings.js');

test('DEFAULTS usa pt-BR e servidor público', () => {
  assert.strictEqual(NT.DEFAULTS.language, 'pt-BR');
  assert.strictEqual(NT.DEFAULTS.serverUrl, 'https://api.languagetool.org');
});
test('hasAi é false com chave vazia', () => {
  assert.strictEqual(NT.hasAi({ aiKey: '', aiModel: 'm' }), false);
});
test('hasAi é false com modelo vazio', () => {
  assert.strictEqual(NT.hasAi({ aiKey: 'k', aiModel: '' }), false);
});
test('hasAi é true com chave e modelo', () => {
  assert.strictEqual(NT.hasAi({ aiKey: 'k', aiModel: 'm' }), true);
});
