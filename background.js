importScripts('lib/settings.js', 'lib/text.js', 'lib/lt.js', 'lib/rules.js', 'lib/ai.js');

const MIN_GAP_MS = 3000;
const CACHE_MAX = 50;
const cache = new Map();
let queue = Promise.resolve();
let lastCall = 0;

const hostOf = (url) => new URL(url).host;

async function safeFetch(url, init) {
  const origin = new URL(url).origin + '/*';
  if (!(await chrome.permissions.contains({ origins: [origin] }))) {
    throw new Error('Sem permissão para ' + hostOf(url) + '. Abra as Opções do NTCorretor e salve de novo.');
  }
  try {
    return await fetch(url, Object.assign({ signal: AbortSignal.timeout(15000) }, init));
  } catch (e) {
    throw new Error('Não consegui conectar a ' + hostOf(url) + '. Confira a internet e o endereço nas Opções.');
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function enqueue(job) {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

async function check(text) {
  const s = await NT.loadSettings();
  const key = s.language + '|' + s.serverUrl + '|' + s.picky + '|' + text.slice(0, 20000);
  if (cache.has(key)) return { matches: cache.get(key) };
  return enqueue(async () => {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const { url, init } = NT.buildLtRequest(s, text);
    const res = await safeFetch(url, init);
    if (!res.ok) throw new Error(NT.ltErrorMessage(res.status));
    const checked = text.slice(0, 20000);
    const matches = NT.mergeMatches(NT.parseLtResponse(await res.json(), checked), NT.localRules(checked, { punct: s.picky }));
    cache.set(key, matches);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    return { matches };
  });
}

async function improveWithAi(text) {
  const s = await NT.loadSettings();
  if (!NT.hasAi(s)) return { error: 'Configure a chave de IA nas opções.' };
  const { url, init } = NT.buildAiRequest(s, text);
  const res = await safeFetch(url, init);
  if (!res.ok) {
    let detail = '';
    try { detail = NT.aiErrorDetail(await res.text()); } catch (e) { /* corpo ilegível */ }
    return { error: 'A IA respondeu com erro ' + res.status + (detail ? ': ' + detail : '') + '. Confira chave, modelo e endereço nas opções.' };
  }
  const json = await res.json();
  if (NT.aiTruncated(s.aiProvider, json)) return { error: 'O texto é longo demais para a IA devolver inteiro. Tente com um trecho menor.' };
  const out = NT.parseAiResponse(s.aiProvider, json);
  if (!out) return { error: 'A IA não devolveu texto.' };
  return { text: out };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const job = msg && msg.type === 'check' ? check(msg.text) : msg && msg.type === 'ai' ? improveWithAi(msg.text) : null;
  if (!job) return false;
  job.then(sendResponse).catch((e) => sendResponse({ error: e.message || String(e) }));
  return true;
});
