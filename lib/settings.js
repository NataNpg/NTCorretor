(function (root) {
  const NT = root.NT || (root.NT = {});
  const LOCAL_KEYS = ['aiProvider', 'aiEndpoint', 'aiModel', 'aiKey'];

  NT.DEFAULTS = {
    enabled: true,
    language: 'pt-BR',
    serverUrl: 'https://api.languagetool.org',
    autoCheck: true,
    picky: true,
    aiProvider: 'anthropic',
    aiEndpoint: '',
    aiModel: '',
    aiKey: ''
  };

  NT.hasAi = function (s) {
    return Boolean(s && s.aiKey && s.aiModel);
  };

  // Só roda dentro da extensão (usa chrome.storage).
  NT.loadSettings = async function () {
    const syncDefaults = {};
    const localDefaults = {};
    for (const k of Object.keys(NT.DEFAULTS)) {
      (LOCAL_KEYS.includes(k) ? localDefaults : syncDefaults)[k] = NT.DEFAULTS[k];
    }
    const [sync, local] = await Promise.all([
      chrome.storage.sync.get(syncDefaults),
      chrome.storage.local.get(localDefaults)
    ]);
    return Object.assign({}, sync, local);
  };

  if (typeof module !== 'undefined') module.exports = NT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
