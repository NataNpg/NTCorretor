(() => {
  const NT = globalThis.NT;
  const $ = (id) => document.getElementById(id);
  const TEXT = ['language', 'serverUrl', 'aiProvider', 'aiEndpoint', 'aiModel', 'aiKey'];
  const BOOL = ['enabled', 'autoCheck', 'picky'];

  async function load() {
    const s = await NT.loadSettings();
    for (const k of TEXT) $(k).value = s[k] || '';
    for (const k of BOOL) $(k).checked = Boolean(s[k]);
    $('dict').value = ((await chrome.storage.local.get({ dict: [] })).dict || []).join('\n');
  }

  function read() {
    const s = {};
    for (const k of TEXT) s[k] = $(k).value.trim();
    for (const k of BOOL) s[k] = $(k).checked;
    return s;
  }

  function validUrl(u) {
    try { const x = new URL(u); return x.protocol === 'https:' || x.hostname === 'localhost' || x.hostname === '127.0.0.1'; }
    catch (e) { return false; }
  }

  $('save').addEventListener('click', () => {
    const s = read();
    const say = (t) => { $('status').textContent = t; };
    if (!validUrl(s.serverUrl)) { say('Endereço do servidor inválido. Use https:// (ou localhost).'); return; }
    if (s.aiKey && s.aiProvider === 'openai' && !validUrl(s.aiEndpoint)) { say('Informe o endereço da IA (https://…).'); return; }

    const origins = new Set([new URL(s.serverUrl).origin + '/*']);
    if (s.aiKey) NT.aiHosts(s).forEach((o) => origins.add(o));
    // chrome.permissions.request precisa ser chamado direto no clique
    chrome.permissions.request({ origins: [...origins] }).then(async (granted) => {
      if (!granted) { say('O navegador negou a permissão para esses endereços. Nada foi salvo.'); return; }
      const syncKeys = ['language', 'serverUrl', 'enabled', 'autoCheck', 'picky'];
      const sync = {}; const local = {};
      for (const k of Object.keys(s)) (syncKeys.includes(k) ? sync : local)[k] = s[k];
      local.dict = [...new Set($('dict').value.split('\n').map((w) => w.trim()).filter(Boolean))];
      await chrome.storage.sync.set(sync);
      await chrome.storage.local.set(local);
      say('Salvo. ✓');
    }).catch((e) => say('Erro ao salvar: ' + e.message));
  });

  load();
})();
