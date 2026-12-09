(() => {
  if (window.__ntcorretor) return;
  window.__ntcorretor = true;

  const NT = globalThis.NT;
  const DEBOUNCE_MS = 1200;
  const BADGE = 24;
  const MARGIN = 8;
  const BLOCK = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'TR']);

  let settings = Object.assign({}, NT.DEFAULTS);
  let dict = [];
  const ignored = new Set();

  let activeEl = null;
  let matches = [];
  let state = 'idle'; // idle | loading | ok | errors | error
  let errorMsg = '';
  let panelOpen = false;
  let aiState = null; // null | {loading} | {text, source} | {error}
  let timer = null;
  let reqId = 0;
  let lastText = null;
  let aiMode = false; // as sugestões atuais vieram da IA: não refazer a checagem a cada correção aplicada
  let placeQueued = false;

  NT.loadSettings().then((s) => { settings = s; });
  chrome.storage.local.get({ dict: [] }).then((r) => { dict = r.dict || []; });
  chrome.storage.onChanged.addListener(() => {
    NT.loadSettings().then((s) => {
      settings = s;
      if (!settings.enabled) detach();
    });
    chrome.storage.local.get({ dict: [] }).then((r) => { dict = r.dict || []; });
  });

  // ---------- campo editável ----------
  function editableRoot(el) {
    const r = editableRootRaw(el);
    if (!r) return null;
    const sensitive = NT.isSensitiveField({
      autocomplete: r.getAttribute('autocomplete'), name: r.getAttribute('name'), id: r.id, ariaLabel: r.getAttribute('aria-label')
    });
    return sensitive ? null : r;
  }

  function editableRootRaw(el) {
    if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) return null;
    if (el.closest && el.closest('.CodeMirror, .monaco-editor, .ace_editor')) return null;
    if (el.tagName === 'TEXTAREA') return el.disabled || el.readOnly ? null : el;
    if (el.tagName === 'INPUT') {
      const t = (el.type || 'text').toLowerCase();
      return (t === 'text' || t === 'search') && !el.disabled && !el.readOnly ? el : null;
    }
    if (el.isContentEditable) {
      let n = el;
      while (n.parentElement && n.parentElement.isContentEditable) n = n.parentElement;
      return n === document.body ? null : n;
    }
    return null;
  }

  function collect(rootEl) {
    const map = [];
    let text = '';
    (function walk(node) {
      if (node.nodeType === 3) {
        map.push({ node, start: text.length, end: text.length + node.data.length });
        text += node.data;
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.tagName === 'BR') { text += '\n'; return; }
      const block = BLOCK.has(node.tagName) && node !== rootEl;
      if (block && text && !text.endsWith('\n')) text += '\n';
      for (const c of node.childNodes) walk(c);
      if (block && !text.endsWith('\n')) text += '\n';
    })(rootEl);
    return { text, map };
  }

  const isForm = (el) => el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';
  const getText = (el) => (isForm(el) ? el.value : collect(el).text);

  const tick = () => new Promise((r) => setTimeout(r, 0));

  // Editores como o do WhatsApp (Lexical) só enxergam a nova seleção depois do evento
  // selectionchange; aplicar antes disso joga o texto na posição antiga do cursor.
  function selectionSettled() {
    return new Promise((resolve) => {
      const done = () => { document.removeEventListener('selectionchange', done); clearTimeout(t); tick().then(resolve); };
      const t = setTimeout(done, 80);
      document.addEventListener('selectionchange', done, { once: true });
    });
  }

  async function replaceRange(el, offset, length, replacement) {
    el.focus();
    if (isForm(el)) {
      el.setSelectionRange(offset, offset + length);
      let ok = false;
      try { ok = document.execCommand('insertText', false, replacement); } catch (e) { ok = false; }
      if (!ok) {
        el.setRangeText(replacement, offset, offset + length, 'end');
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: replacement }));
      }
      return true;
    }
    const { map } = collect(el);
    if (!map.length) return false;
    const lastEnd = map[map.length - 1].end;
    const find = (pos, isEnd) => {
      const p = Math.min(pos, lastEnd);
      for (const e of map) {
        if (isEnd ? p > e.start && p <= e.end : p >= e.start && p < e.end) return { node: e.node, off: p - e.start };
      }
      const e = map[map.length - 1];
      return { node: e.node, off: e.node.data.length };
    };
    const s = find(offset, false);
    const e = find(offset + length, true);
    const range = document.createRange();
    range.setStart(s.node, s.off);
    range.setEnd(e.node, e.off);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    await selectionSettled();
    let ok = false;
    try { ok = document.execCommand('insertText', false, replacement); } catch (err) { ok = false; }
    if (!ok) {
      range.deleteContents();
      range.insertNode(document.createTextNode(replacement));
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: replacement }));
    }
    await tick();
    return true;
  }

  // ---------- interface (Shadow DOM) ----------
  const host = document.createElement('div');
  host.id = 'ntcorretor-host';
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    *{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
    .badge{position:fixed;width:${BADGE}px;height:${BADGE}px;border-radius:50%;background:#22b14c;cursor:pointer;
      display:none;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.35);user-select:none}
    .badge svg{width:16px;height:16px;display:block}
    .dot{position:absolute;top:-3px;right:-3px;min-width:11px;height:11px;border-radius:6px;border:1.5px solid #fff;
      color:#fff;font-size:8px;line-height:8px;text-align:center;padding:0 2px;font-weight:700}
    .dot.loading{background:#f5a623}.dot.ok,.dot.idle{background:#22b14c}.dot.errors{background:#e53935}.dot.error{background:#9e9e9e}
    .panel{position:fixed;width:340px;max-height:380px;overflow:auto;background:#fff;color:#222;border-radius:10px;
      box-shadow:0 6px 24px rgba(0,0,0,.3);font-size:13px;display:none}
    .head{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #eee;position:sticky;top:0;background:#fff}
    .head b{flex:1}
    button{font:inherit;cursor:pointer;border:0;border-radius:6px;padding:4px 8px;background:#eef1f4;color:#222}
    button.primary{background:#22b14c;color:#fff}
    button:disabled{opacity:.5;cursor:not-allowed}
    .item{padding:10px 12px;border-bottom:1px solid #f1f1f1}
    .ctx{color:#555;margin-bottom:4px}.ctx mark{background:#ffd6d6;color:#900;border-radius:3px;padding:0 2px}
    .msg{color:#777;font-size:12px;margin-bottom:6px}
    .row{display:flex;flex-wrap:wrap;gap:6px}
    .empty{padding:14px 12px;color:#555}
    .ai{padding:10px 12px}
    .aibox{margin-top:8px;padding:8px;background:#f6fbf7;border:1px solid #cfe9d6;border-radius:6px;white-space:pre-wrap}
  `;
  const badge = document.createElement('div');
  badge.className = 'badge';
  badge.title = 'NTCorretor';
  badge.innerHTML =
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="3.6" r="1.6" fill="#fff"/><rect x="11.4" y="4" width="1.2" height="3" fill="#fff"/>' +
    '<rect x="4" y="7" width="16" height="13" rx="3.5" fill="#fff"/><circle cx="9" cy="12.5" r="1.8" fill="#22b14c"/>' +
    '<circle cx="15" cy="12.5" r="1.8" fill="#22b14c"/><rect x="8.5" y="16" width="7" height="1.4" rx=".7" fill="#22b14c"/></svg>';
  const dot = document.createElement('span');
  dot.className = 'dot idle';
  badge.appendChild(dot);
  const panel = document.createElement('div');
  panel.className = 'panel';
  shadow.append(style, badge, panel);

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (k === 'class') el.className = v;
        else if (k === 'onclick') el.addEventListener('click', (e) => { if (e.isTrusted) v(e); });
        else if (k === 'disabled') el.disabled = v;
        else if (k === 'title') el.title = v;
      }
    }
    for (const kid of kids) el.append(kid);
    return el;
  }

  // mantém o foco no campo quando se clica no selo ou no painel
  for (const el of [badge, panel]) el.addEventListener('mousedown', (e) => e.preventDefault());

  function setState(next, msg) {
    state = next;
    errorMsg = msg || '';
    dot.className = 'dot ' + state;
    dot.textContent = state === 'errors' ? String(Math.min(matches.length, 99)) : '';
    badge.title = state === 'error' ? 'NTCorretor: ' + errorMsg : 'NTCorretor';
    place();
    if (panelOpen) renderPanel();
  }

  function place() {
    if (placeQueued) return;
    placeQueued = true;
    requestAnimationFrame(() => {
      placeQueued = false;
      doPlace();
    });
  }

  function doPlace() {
    if (!activeEl || !settings.enabled || !activeEl.isConnected) {
      badge.style.display = 'none';
      panel.style.display = 'none';
      return;
    }
    const r = activeEl.getBoundingClientRect();
    if (r.width < 60 || r.height < 14 || r.bottom < 0 || r.top > innerHeight) {
      badge.style.display = 'none';
      panel.style.display = 'none';
      return;
    }
    const tall = r.height >= 60;
    const top = tall ? r.bottom - BADGE - MARGIN : r.top + (r.height - BADGE) / 2;
    let left = r.right - BADGE - MARGIN;
    badge.style.display = 'none';
    for (let i = 0; i < 4; i++) {
      const hit = document.elementFromPoint(left + BADGE / 2, top + BADGE / 2);
      if (!hit || hit === activeEl || activeEl.contains(hit) || hit.contains(activeEl)) break;
      left -= 30;
    }
    left = Math.max(r.left + 4, left);
    badge.style.display = 'flex';
    badge.style.left = left + 'px';
    badge.style.top = Math.max(0, top) + 'px';
    if (panelOpen) {
      panel.style.display = 'block';
      const pw = 340;
      panel.style.left = Math.max(8, Math.min(innerWidth - pw - 8, left + BADGE - pw)) + 'px';
      if (top > 380) {
        panel.style.top = 'auto';
        panel.style.bottom = innerHeight - top + 8 + 'px';
      } else {
        panel.style.bottom = 'auto';
        panel.style.top = top + BADGE + 8 + 'px';
      }
    } else {
      panel.style.display = 'none';
    }
  }

  function renderPanel() {
    const cur = activeEl ? getText(activeEl) : '';
    panel.replaceChildren();
    const head = h('div', { class: 'head' }, h('b', null, 'NTCorretor'));
    head.append(h('span', { class: 'msg' }, matches.length ? matches.length + ' sugestão(ões)' : ''));
    if (matches.some((m) => m.replacements.length)) {
      head.append(h('button', { class: 'primary', onclick: applyAll }, 'Corrigir tudo'));
    }
    head.append(h('button', { onclick: closePanel, title: 'Fechar' }, '×'));
    panel.append(head);

    if (state === 'error') panel.append(h('div', { class: 'empty' }, errorMsg));
    else if (state === 'loading') panel.append(h('div', { class: 'empty' }, 'Verificando…'));
    else if (!matches.length) panel.append(h('div', { class: 'empty' }, 'Nenhum erro encontrado. ✓'));

    for (const m of matches) {
      const ctx = h('div', { class: 'ctx' }, (m.offset > 20 ? '…' : '') + cur.slice(Math.max(0, m.offset - 20), m.offset));
      ctx.append(h('mark', null, m.original), cur.slice(m.offset + m.length, m.offset + m.length + 20));
      const row = h('div', { class: 'row' });
      m.replacements.slice(0, 3).forEach((rep, i) => row.append(h('button', { class: 'primary', onclick: () => applyOne(m, i) }, rep || '(remover)')));
      row.append(h('button', { onclick: () => ignore(m) }, 'Ignorar'));
      if (m.issueType === 'misspelling') row.append(h('button', { onclick: () => addToDict(m) }, 'Dicionário'));
      panel.append(h('div', { class: 'item' }, ctx, h('div', { class: 'msg' }, m.message), row));
    }

    const ai = h('div', { class: 'ai' });
    const hasAi = NT.hasAi(settings);
    ai.append(h('button', {
      class: 'primary',
      disabled: !hasAi || Boolean(aiState && aiState.loading),
      title: hasAi ? 'Envia o texto do campo para a sua IA e mostra cada correção como sugestão' : 'Configure a chave de IA nas opções',
      onclick: improveWithAi
    }, '✨ Corrigir tudo com IA'));
    if (!hasAi) ai.append(h('div', { class: 'msg' }, 'Configure a chave de IA nas opções do NTCorretor.'));
    if (aiState && aiState.loading) ai.append(h('div', { class: 'msg' }, 'A IA está revisando…'));
    if (aiState && aiState.info) ai.append(h('div', { class: 'msg' }, aiState.info));
    if (aiState && aiState.error) ai.append(h('div', { class: 'msg' }, aiState.error));
    if (aiState && aiState.text) {
      ai.append(h('div', { class: 'aibox' }, aiState.text));
      ai.append(h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: useAiText }, 'Usar este texto'),
        h('button', { onclick: () => { aiState = null; renderPanel(); } }, 'Descartar')));
    }
    panel.append(ai);
  }

  function openPanel() { panelOpen = true; renderPanel(); place(); }
  function closePanel() { panelOpen = false; aiState = null; place(); }

  badge.addEventListener('click', (e) => {
    if (!e.isTrusted) return; // só cliques reais do usuário
    if (panelOpen) { closePanel(); return; }
    openPanel();
    if (!settings.autoCheck && activeEl) runCheck(true);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panelOpen) closePanel();
  }, true);

  document.addEventListener('mousedown', (e) => {
    if (panelOpen && !e.composedPath().includes(host)) closePanel();
  }, true);

  // ---------- verificação ----------
  function schedule() {
    clearTimeout(timer);
    if (!settings.enabled || !settings.autoCheck) return;
    timer = setTimeout(() => runCheck(false), DEBOUNCE_MS);
  }

  async function runCheck(force) {
    if (!activeEl || !settings.enabled) return;
    const el = activeEl;
    const text = getText(el);
    if (text.trim().length < 3) {
      matches = [];
      lastText = text;
      setState('ok');
      return;
    }
    if (!force && text === lastText) return;
    lastText = text;
    aiMode = false;
    const id = ++reqId;
    setState('loading');
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: 'check', text });
    } catch (e) {
      res = { error: 'A extensão foi atualizada. Recarregue a página.' };
    }
    if (id !== reqId || el !== activeEl) return;
    if (!res || res.error) {
      matches = [];
      lastText = null;
      setState('error', (res && res.error) || 'Sem resposta do servidor.');
      return;
    }
    matches = NT.filterMatches(res.matches, dict, ignored);
    setState(matches.length ? 'errors' : 'ok');
  }

  // ---------- ações ----------
  const SITE_REFUSED = 'Este site não aceitou a correção automática. Use Ctrl+Z para desfazer e corrija à mão.';

  async function applyOne(m, index) {
    if (!activeEl) return;
    const el = activeEl;
    const rep = m.replacements[index];
    const before = getText(el);
    if (!NT.canApply(before, m)) {
      lastText = null;
      runCheck(true);
      return;
    }
    await replaceRange(el, m.offset, m.length, rep);
    const expected = before.slice(0, m.offset) + rep + before.slice(m.offset + m.length);
    if (getText(el) !== expected) {
      matches = [];
      lastText = null;
      setState('error', SITE_REFUSED);
      return;
    }
    matches = NT.shiftMatches(matches, m, rep);
    setState(matches.length ? 'errors' : 'ok');
    if (aiMode) lastText = getText(el); else schedule();
  }

  async function applyAll() {
    if (!activeEl) return;
    const el = activeEl;
    const sorted = matches.filter((m) => m.replacements.length).sort((a, b) => b.offset - a.offset);
    let failed = false;
    for (const m of sorted) {
      const before = getText(el);
      if (!NT.canApply(before, m)) continue;
      await replaceRange(el, m.offset, m.length, m.replacements[0]);
      const expected = before.slice(0, m.offset) + m.replacements[0] + before.slice(m.offset + m.length);
      if (getText(el) !== expected) { failed = true; break; }
    }
    matches = [];
    lastText = null;
    if (failed) { setState('error', SITE_REFUSED); return; }
    setState('loading');
    schedule();
    runCheck(true);
  }

  function ignore(m) {
    ignored.add(NT.ignoreKey(m));
    matches = NT.filterMatches(matches, dict, ignored);
    setState(matches.length ? 'errors' : 'ok');
  }

  function addToDict(m) {
    dict = dict.concat(m.original);
    chrome.storage.local.set({ dict });
    matches = NT.filterMatches(matches, dict, ignored);
    setState(matches.length ? 'errors' : 'ok');
  }

  async function improveWithAi() {
    if (!activeEl) return;
    const el = activeEl;
    const text = getText(el);
    if (!text.trim()) return;
    aiState = { loading: true };
    renderPanel();
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: 'ai', text });
    } catch (e) {
      res = { error: 'A extensão foi atualizada. Recarregue a página.' };
    }
    if (el !== activeEl) return;
    if (!res || !res.text) {
      aiState = { error: (res && res.error) || 'Sem resposta da IA.' };
      renderPanel();
      return;
    }
    if (getText(el) !== text) {
      aiState = { error: 'O texto mudou durante o pedido. Clique em "Corrigir tudo com IA" de novo.' };
      renderPanel();
      return;
    }
    const diff = NT.diffMatches(text, res.text);
    if (diff === null) { // texto grande demais para comparar: mostra o texto inteiro
      aiState = { text: res.text, source: text };
      renderPanel();
      return;
    }
    aiMode = true;
    lastText = text;
    matches = NT.filterMatches(diff, dict, ignored);
    aiState = matches.length ? null : { info: 'A IA não encontrou nada para corrigir. ✓' };
    setState(matches.length ? 'errors' : 'ok');
  }

  async function useAiText() {
    if (!activeEl || !aiState || !aiState.text) return;
    const cur = getText(activeEl);
    if (cur !== aiState.source) {
      aiState = { error: 'O texto mudou desde o pedido. Clique em "Corrigir tudo com IA" de novo.' };
      renderPanel();
      return;
    }
    const el = activeEl;
    const wanted = aiState.text;
    await replaceRange(el, 0, cur.length, wanted);
    closePanel();
    matches = [];
    lastText = null;
    setState('loading');
    schedule();
  }

  // ---------- ligação com a página ----------
  function attach(el) {
    if (el === activeEl) return;
    activeEl = el;
    matches = [];
    lastText = null;
    aiMode = false;
    aiState = null;
    reqId++;
    if (!host.isConnected) document.documentElement.appendChild(host);
    if (resizeObserver) { resizeObserver.disconnect(); resizeObserver.observe(el); }
    setState('idle');
    if (settings.enabled && settings.autoCheck && getText(el).trim().length >= 3) schedule();
  }

  function detach() {
    clearTimeout(timer);
    activeEl = null;
    matches = [];
    panelOpen = false;
    aiState = null;
    reqId++;
    badge.style.display = 'none';
    panel.style.display = 'none';
  }

  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => place()) : null;
  const realTarget = (e) => (e.composedPath ? e.composedPath()[0] : e.target);

  document.addEventListener('focusin', (e) => {
    if (!settings.enabled) return;
    const el = editableRoot(realTarget(e));
    if (el) attach(el);
  }, true);

  document.addEventListener('input', (e) => {
    const el = editableRoot(realTarget(e));
    if (!el) return;
    if (el !== activeEl) attach(el);
    if (settings.enabled && settings.autoCheck) schedule();
  }, true);

  document.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!editableRoot(document.activeElement)) detach();
    }, 250);
  }, true);

  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
})();
