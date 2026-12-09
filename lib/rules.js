(function (root) {
  const NT = root.NT || (root.NT = {});

  const mk = (offset, original, replacement, message, ruleId) => ({
    offset, length: original.length, original, message, replacements: [replacement], ruleId, issueType: 'typographical'
  });

  const QUESTION_START = new RegExp(
    '^(?:quem|qual|quais|quando|onde|aonde|como|quanto|quanta|quantos|quantas|' +
    'por\\s+qu[eê]|o\\s+que|que\\s+horas|a\\s+que\\s+horas|tem\\s+como|d[aá]\\s+(?:para|pra)|' +
    'ser[aá]\\s+que|alguém|' +
    'posso|podemos|poderia|poderiam|devo|devemos|' +
    'voc[eê]s?\\s+(?:pode|podem|poderia|quer|querem|sabe|sabem|tem|têm|consegue|conseguem|vai|vão))\\b', 'i');
  const REPEAT_OK = new Set(['sim', 'não', 'nao', 'bem', 'muito', 'vem', 'tá', 'ta', 'ah', 'oi', 'né', 'ne', 'haha', 'kkk', 'tchau']);

  function questionRule(text, out) {
    const re = /[^.!?\n]+[.!?]*/g;
    let s;
    while ((s = re.exec(text))) {
      const raw = s[0];
      const lead = raw.length - raw.trimStart().length;
      const body = raw.trim();
      if (!body) continue;
      const end = body.match(/[.!?]+$/);
      const term = end ? end[0] : '';
      if (term.includes('?') || term.includes('!')) continue;
      if (body.replace(/[.!?]+$/, '').includes(',')) continue;
      const words = body.replace(/[.!?]+$/, '').split(/\s+/);
      if (words.length > 15) continue;
      if (!QUESTION_START.test(body)) continue;
      const start = s.index + lead;
      if (term === '.') {
        out.push(mk(start + body.length - 1, '.', '?', 'Parece uma pergunta. Falta o ponto de interrogação.', 'NT_PERGUNTA'));
      } else if (!term) {
        const last = body.match(/\S+$/)[0];
        out.push(mk(start + body.length - last.length, last, last + '?', 'Parece uma pergunta. Falta o ponto de interrogação.', 'NT_PERGUNTA'));
      }
    }
  }

  function tokenAt(text, i) {
    let a = i; let b = i;
    while (a > 0 && !/\s/.test(text[a - 1])) a--;
    while (b < text.length && !/\s/.test(text[b])) b++;
    return text.slice(a, b);
  }
  const codeLike = (tok) => /[\/=@]|www\.|https?:|\d/.test(tok);

  const GREETING = /^(?:oi|olá|ola|bom dia|boa tarde|boa noite|obrigado|obrigada|parabéns|valeu|tchau|até logo|feliz aniversário)$/i;

  function punctRules(text, out) {
    const lineRe = /[^\n]+/g;
    let l;
    while ((l = lineRe.exec(text))) {
      const line = l[0];
      const trimmed = line.trimEnd();
      if (/^\s*(?:[-*•]|\d+[.)])\s/.test(line)) continue;
      const sent = trimmed.match(/[^.!?]*$/)[0];
      const lead = sent.length - sent.trimStart().length;
      const body = sent.trim();
      if (!body || /[.!?:;…)\]"”]$/.test(trimmed) || !/[\p{L}\p{N}]$/u.test(trimmed)) continue;
      const start = l.index + trimmed.length - sent.length + lead;
      const last = body.match(/\S+$/)[0];
      if (GREETING.test(body)) {
        out.push(mk(start + body.length - last.length, last, last + '!', 'Saudação: falta o ponto de exclamação.', 'NT_EXCLAMACAO'));
        continue;
      }
      const words = body.split(/\s+/);
      if (words.length < 4 || QUESTION_START.test(body) || codeLike(last) || /^\S*(?:@|www\.|https?:)/.test(words[0])) continue;
      out.push(mk(start + body.length - last.length, last, last + '.', 'Falta o ponto final.', 'NT_PONTO_FINAL'));
    }
    for (const m of text.matchAll(/(?<=\p{L}) (mas|porém|contudo|todavia|entretanto)(?=\s)/giu)) {
      const prev = text.slice(0, m.index).match(/(\p{L}+)$/u);
      if (!prev || /^(?:e|ou|que|se|nem|não|nao)$/i.test(prev[1])) continue;
      out.push(mk(m.index, ' ' + m[1], ', ' + m[1], 'Costuma haver vírgula antes de "' + m[1] + '".', 'NT_VIRGULA'));
    }
    const openers = /(^|[.!?]\s+)(no entanto|porém|contudo|todavia|entretanto|além disso|portanto|ou seja|por exemplo|aliás|infelizmente|felizmente|obviamente)(?=\s+\p{L})/giu;
    for (const m of text.matchAll(openers)) {
      const at = m.index + m[1].length;
      out.push(mk(at, m[2], m[2] + ',', 'Costuma haver vírgula depois de "' + m[2] + '" no começo da frase.', 'NT_VIRGULA'));
    }
  }

  NT.localRules = function (text, opts) {
    const out = [];
    questionRule(text, out);
    if (opts && opts.punct) punctRules(text, out);

    for (const m of text.matchAll(/ +(?=[,.;:!?])/g)) {
      const next = text[m.index + m[0].length];
      if (next === '.' && text.slice(m.index + m[0].length, m.index + m[0].length + 3) === '...') continue;
      out.push(mk(m.index, m[0] + next, next, 'Não deve haver espaço antes da pontuação.', 'NT_ESPACO_ANTES'));
    }
    for (const m of text.matchAll(/(?<=\p{L})[,;!?](?=\p{L})/gu)) {
      if (codeLike(tokenAt(text, m.index))) continue;
      out.push(mk(m.index, m[0], m[0] + ' ', 'Falta um espaço depois da pontuação.', 'NT_ESPACO_DEPOIS'));
    }
    for (const m of text.matchAll(/(?<=\p{Ll}{2})\.(?=\p{Lu}\p{Ll})/gu)) {
      if (codeLike(tokenAt(text, m.index))) continue;
      out.push(mk(m.index, '.', '. ', 'Falta um espaço depois do ponto.', 'NT_ESPACO_DEPOIS'));
    }
    for (const m of text.matchAll(/ {2,}/g)) {
      if (m.index === 0 || text[m.index - 1] === '\n') continue;
      out.push(mk(m.index, m[0], ' ', 'Espaços repetidos.', 'NT_ESPACO_DUPLO'));
    }
    for (const m of text.matchAll(/(?<![\p{L}\p{N}])(\p{L}{2,})([ ]+)\1(?![\p{L}\p{N}])/giu)) {
      if (REPEAT_OK.has(m[1].toLowerCase())) continue;
      out.push(mk(m.index, m[0], m[1], 'Palavra repetida.', 'NT_REPETIDA'));
    }
    return out.sort((a, b) => a.offset - b.offset);
  };

  NT.mergeMatches = function (lt, local) {
    const overlaps = (a, b) => a.offset < b.offset + b.length && b.offset < a.offset + a.length;
    const keep = local.filter((l) => !lt.some((x) => overlaps(l, x)));
    return lt.concat(keep).sort((a, b) => a.offset - b.offset);
  };

  if (typeof module !== 'undefined') module.exports = NT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
