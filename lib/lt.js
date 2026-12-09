(function (root) {
  const NT = root.NT || (root.NT = {});
  const MAX_CHARS = 20000;

  NT.buildLtRequest = function (s, text) {
    const body = new URLSearchParams();
    body.set('text', text.slice(0, MAX_CHARS));
    body.set('language', s.language || 'pt-BR');
    body.set('enabledOnly', 'false');
    if (s.picky) body.set('level', 'picky');
    if (s.language === 'auto') body.set('preferredVariants', 'pt-BR,pt-PT');
    return {
      url: String(s.serverUrl).replace(/\/+$/, '') + '/v2/check',
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString()
      }
    };
  };

  NT.parseLtResponse = function (json, text) {
    return ((json && json.matches) || []).map((m) => ({
      offset: m.offset,
      length: m.length,
      original: text.substr(m.offset, m.length),
      message: m.message || '',
      replacements: (m.replacements || []).slice(0, 5).map((r) => r.value),
      ruleId: (m.rule && m.rule.id) || '',
      issueType: (m.rule && m.rule.issueType) || ''
    }));
  };

  NT.ltErrorMessage = function (status) {
    if (status === 429) return 'Limite do servidor gratuito atingido. Tente em um minuto.';
    return 'O servidor de correção respondeu com erro ' + status + '.';
  };

  if (typeof module !== 'undefined') module.exports = NT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
