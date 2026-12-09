(() => {
  const NT = globalThis.NT;
  const $ = (id) => document.getElementById(id);
  let matches = [];
  let settings = NT.DEFAULTS;
  let dict = [];
  let aiText = '';

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const say = (t) => { $('status').textContent = t; };

  async function init() {
    settings = await NT.loadSettings();
    dict = (await chrome.storage.local.get({ dict: [] })).dict;
    $('lang').value = settings.language;
    $('enabled').checked = settings.enabled;
    $('ai').title = NT.hasAi(settings) ? 'Envia o texto para a sua IA' : 'Configure a chave de IA nas opções';
    if (!NT.hasAi(settings)) $('ai').disabled = true;
  }

  function render() {
    const list = $('list');
    list.replaceChildren();
    const text = $('text').value;
    $('applyAll').disabled = !matches.some((m) => m.replacements.length);
    for (const m of matches) {
      const item = el('div', 'item');
      const ctx = el('div', 'ctx', (m.offset > 25 ? '…' : '') + text.slice(Math.max(0, m.offset - 25), m.offset));
      ctx.append(el('mark', '', m.original), text.slice(m.offset + m.length, m.offset + m.length + 25));
      item.append(ctx, el('div', 'msg', m.message));
      const row = el('div', 'row');
      m.replacements.slice(0, 3).forEach((rep) => {
        const b = el('button', 'primary', rep || '(remover)');
        b.addEventListener('click', () => applyOne(m, rep));
        row.append(b);
      });
      item.append(row);
      list.append(item);
    }
  }

  function applyOne(m, rep) {
    const t = $('text').value;
    if (!NT.canApply(t, m)) { say('O texto mudou. Clique em Corrigir de novo.'); return; }
    $('text').value = t.slice(0, m.offset) + rep + t.slice(m.offset + m.length);
    matches = NT.shiftMatches(matches, m, rep);
    render();
    say(matches.length ? matches.length + ' sugestão(ões) restante(s).' : 'Nenhum erro restante. ✓');
  }

  $('check').addEventListener('click', async () => {
    const text = $('text').value;
    if (text.trim().length < 3) { say('Escreva ou cole um texto.'); return; }
    say('Verificando…');
    $('check').disabled = true;
    let res;
    try { res = await chrome.runtime.sendMessage({ type: 'check', text }); }
    catch (e) { res = { error: 'Não consegui falar com a extensão.' }; }
    $('check').disabled = false;
    if (!res || res.error) { matches = []; render(); say((res && res.error) || 'Sem resposta.'); return; }
    matches = NT.filterMatches(res.matches, dict, new Set());
    render();
    say(matches.length ? matches.length + ' sugestão(ões).' : 'Nenhum erro encontrado. ✓');
  });

  $('applyAll').addEventListener('click', () => {
    $('text').value = NT.applyAllText($('text').value, matches);
    matches = [];
    render();
    say('Sugestões aplicadas. Clique em Corrigir para verificar de novo.');
  });

  $('ai').addEventListener('click', async () => {
    const text = $('text').value;
    if (!text.trim()) { say('Escreva ou cole um texto.'); return; }
    say('Melhorando com IA…');
    $('ai').disabled = true;
    let res;
    try { res = await chrome.runtime.sendMessage({ type: 'ai', text }); }
    catch (e) { res = { error: 'Não consegui falar com a extensão.' }; }
    $('ai').disabled = false;
    const out = $('aiOut');
    out.replaceChildren();
    if (!res || res.error) { say((res && res.error) || 'Sem resposta da IA.'); return; }
    say('');
    aiText = res.text;
    out.append(el('div', 'aibox', aiText));
    const row = el('div', 'row');
    const use = el('button', 'primary', 'Usar este texto');
    use.addEventListener('click', () => { $('text').value = aiText; matches = []; render(); out.replaceChildren(); });
    const drop = el('button', '', 'Descartar');
    drop.addEventListener('click', () => out.replaceChildren());
    row.append(use, drop);
    out.append(row);
  });

  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('text').value); say('Copiado.'); }
    catch (e) { $('text').select(); document.execCommand('copy'); say('Copiado.'); }
  });

  $('lang').addEventListener('change', () => chrome.storage.sync.set({ language: $('lang').value }));
  $('enabled').addEventListener('change', () => chrome.storage.sync.set({ enabled: $('enabled').checked }));
  $('opts').addEventListener('click', () => chrome.runtime.openOptionsPage());

  init();
})();
