(function (root) {
  const NT = root.NT || (root.NT = {});
  const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
  const SYSTEM =
    'Você é um revisor de português. Corrija ortografia, gramática, pontuação e melhore a clareza do texto do usuário, ' +
    'mantendo o sentido, o tom e o idioma. Responda apenas o texto revisado, sem explicações, sem aspas e sem blocos de código.';

  NT.buildAiRequest = function (s, text) {
    if (s.aiProvider === 'anthropic') {
      return {
        url: ANTHROPIC_URL,
        init: {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': s.aiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
          },
          body: JSON.stringify({
            model: s.aiModel,
            max_tokens: 4096,
            system: SYSTEM,
            messages: [{ role: 'user', content: text }]
          })
        }
      };
    }
    return {
      url: String(s.aiEndpoint).replace(/\/+$/, '') + '/chat/completions',
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + s.aiKey },
        body: JSON.stringify({
          model: s.aiModel,
          messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: text }]
        })
      }
    };
  };

  function clean(t) {
    t = String(t || '').trim();
    const fence = t.match(/^```[a-z]*\n?([\s\S]*?)\n?```$/i);
    if (fence) t = fence[1].trim();
    const quoted = t.match(/^["“]([\s\S]*)["”]$/);
    if (quoted) t = quoted[1].trim();
    return t;
  }

  NT.parseAiResponse = function (provider, json) {
    let raw = '';
    if (provider === 'anthropic') {
      const block = json && json.content && json.content.find((b) => b.type === 'text');
      raw = block ? block.text : '';
    } else {
      raw = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
    }
    return clean(raw);
  };

  NT.aiTruncated = function (provider, json) {
    if (provider === 'anthropic') return Boolean(json && json.stop_reason === 'max_tokens');
    const c = json && json.choices && json.choices[0];
    return Boolean(c && c.finish_reason === 'length');
  };

  NT.aiHosts = function (s) {
    try {
      const u = s.aiProvider === 'anthropic' ? ANTHROPIC_URL : s.aiEndpoint;
      return [new URL(u).origin + '/*'];
    } catch (e) {
      return [];
    }
  };

  if (typeof module !== 'undefined') module.exports = NT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
