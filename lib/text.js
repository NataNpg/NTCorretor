(function (root) {
  const NT = root.NT || (root.NT = {});

  NT.ignoreKey = (m) => m.ruleId + '|' + m.original;

  NT.canApply = (current, m) => current.substr(m.offset, m.length) === m.original;

  NT.shiftMatches = function (matches, applied, replacement) {
    const delta = replacement.length - applied.length;
    const end = applied.offset + applied.length;
    return matches
      .filter((x) => x !== applied && (x.offset >= end || x.offset + x.length <= applied.offset))
      .map((x) => (x.offset >= end ? Object.assign({}, x, { offset: x.offset + delta }) : x));
  };

  NT.applyAllText = function (text, matches) {
    const usable = [];
    let lastEnd = -1;
    const ordered = matches.filter((x) => x.replacements.length && NT.canApply(text, x)).sort((a, b) => a.offset - b.offset);
    for (const x of ordered) {
      if (x.offset < lastEnd) continue; // sobreposto a um anterior
      usable.push(x);
      lastEnd = x.offset + x.length;
    }
    let out = text;
    for (const x of usable.reverse()) {
      out = out.slice(0, x.offset) + x.replacements[0] + out.slice(x.offset + x.length);
    }
    return out;
  };

  NT.isSensitiveField = function (f) {
    if (/password|cc-|one-time-code/i.test(f.autocomplete || '')) return true;
    return /pass|senha|pwd|token|cvv|cvc|cpf|cnpj|cart[aã]o|card[-_ ]?num|otp/i.test([f.name, f.id, f.ariaLabel].filter(Boolean).join(' '));
  };

  NT.filterMatches = function (matches, dictionary, ignored) {
    const dict = new Set(dictionary.map((w) => w.toLowerCase()));
    return matches.filter((x) => {
      if (ignored.has(NT.ignoreKey(x))) return false;
      if (x.issueType === 'misspelling' && dict.has(x.original.toLowerCase())) return false;
      return true;
    });
  };

  if (typeof module !== 'undefined') module.exports = NT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
