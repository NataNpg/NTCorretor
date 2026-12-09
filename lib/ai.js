(function (root) {
  const NT = root.NT || (root.NT = {});
  const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
  const SYSTEM =
    'Você é um revisor de português do Brasil. Faça a correção completa do texto do usuário: ortografia, acentuação, ' +
    'concordância, crase, letras maiúsculas, vírgulas, ponto final, ponto de interrogação e ponto de exclamação. ' +
    'Troque também palavras escritas certas mas erradas no contexto (por exemplo "cassa" por "casa"). ' +
    'Não reescreva o texto: não troque palavras corretas, não mude o estilo, o tom nem as gírias, e não acrescente ideias. ' +
    'Preserve quebras de linha, emojis, links, números e nomes próprios. ' +
    'Responda apenas o texto corrigido, sem explicações, sem aspas e sem blocos de código.';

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

  NT.aiErrorDetail = function (bodyText) {
    try {
      let j = JSON.parse(bodyText);
      if (Array.isArray(j)) j = j[0];
      const e = j && j.error;
      const m = typeof e === 'string' ? e : e && e.message;
      return m ? String(m).replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    } catch (err) {
      return '';
    }
  };

  const TOKEN = /\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu;
  const isSpace = (t) => /^\s+$/.test(t);

  // Compara o texto original com o revisado pela IA e devolve uma sugestão por trecho alterado.
  // Devolve null se o texto for grande demais para comparar (o chamador usa o texto inteiro).
  NT.diffMatches = function (a, b) {
    if (a === b) return [];
    const A = a.match(TOKEN) || [];
    const B = b.match(TOKEN) || [];
    let pre = 0;
    while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
    let suf = 0;
    while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
    const n = A.length - pre - suf;
    const m = B.length - pre - suf;
    if (n * m > 4000000) return null;
    const w = m + 1;
    const L = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        L[i * w + j] = A[pre + i] === B[pre + j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
      }
    }
    // hunks em índices de token: [aIni, aFim, bIni, bFim]
    const hunks = [];
    let i = 0; let j = 0; let cur = null;
    const close = () => { if (cur) { hunks.push(cur); cur = null; } };
    while (i < n || j < m) {
      if (i < n && j < m && A[pre + i] === B[pre + j]) { close(); i++; j++; continue; }
      if (!cur) cur = [pre + i, pre + i, pre + j, pre + j];
      if (j < m && (i >= n || L[i * w + j + 1] >= L[(i + 1) * w + j])) { j++; cur[3] = pre + j; } else { i++; cur[1] = pre + i; }
    }
    close();
    // junta trechos separados só por espaço
    const merged = [];
    for (const h of hunks) {
      const last = merged[merged.length - 1];
      if (last && A.slice(last[1], h[0]).every(isSpace)) { last[1] = h[1]; last[3] = h[3]; } else merged.push(h.slice());
    }
    const out = [];
    for (const h of merged) {
      let [ai, aj, bi, bj] = h;
      if (ai === aj) { // inserção pura: ancora na palavra vizinha para a sugestão nunca ficar vazia
        let k = ai;
        while (k > 0 && isSpace(A[k - 1])) k--;
        if (k > 0) { k--; ai = k; bi -= ai < h[0] ? h[0] - ai : 0; } else {
          let r = aj;
          while (r < A.length && isSpace(A[r])) r++;
          if (r < A.length) { r++; aj = r; bj += r - h[1]; }
        }
      }
      const original = A.slice(ai, aj).join('');
      const repl = B.slice(bi, bj).join('');
      if (!original) continue;
      const offset = A.slice(0, ai).join('').length;
      out.push({ offset, length: original.length, original, message: 'Sugestão da IA.', replacements: [repl], ruleId: 'NT_IA', issueType: 'style' });
    }
    return out;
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
