// Privacy-friendly play counts for the static demo. A build with PLAY_COUNT_URL set
// (pages-demo.yml) sends two events to that endpoint: `start` when a war starts,
// `finish` when the result / Mask-Off screen is reached. No URL means no request
// and no localStorage write. Failures are ignored.
//
// The world's fetch shim refuses every other origin (boot.mjs). This file does not
// use fetch. It uses sendBeacon, then XMLHttpRequest, so a failure cannot throw
// into the game and is not recorded as a blocked world request.
//
// Stored in localStorage only: a random id (`wylls-play-id`) and the first `?ref=`
// value (`wylls-play-ref`). No cookies. No name, email, or account.

const ID_KEY = 'wylls-play-id';
const REF_KEY = 'wylls-play-ref';

/** The URL esbuild writes in, or '' when this file is loaded as source (tests, Node). */
export function bakedUrl() {
  return typeof __WYLLS_PLAY_COUNT_URL__ === 'string' ? __WYLLS_PLAY_COUNT_URL__ : '';
}

/** 16 hex chars, created once per browser. `rand` returns a uint32 (tests). */
export function browserId(storage, rand) {
  let id = '';
  try { id = storage?.getItem(ID_KEY) ?? ''; } catch { id = ''; }
  if (!/^[0-9a-f]{16}$/.test(id)) {
    const r = rand ?? (() => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]);
    id = [r(), r()].map(x => (Number(x) >>> 0).toString(16).padStart(8, '0')).join('');
    try { storage?.setItem(ID_KEY, id); } catch { /* the id lives for this call only */ }
  }
  return id;
}

/** The first non-empty `?ref=` for this browser. Later visits keep it. */
export function landingRef(storage, search) {
  const raw = String(search ?? '');
  const q = new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw);
  const fromUrl = (q.get('ref') ?? '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64);
  let kept = '';
  try { kept = storage?.getItem(REF_KEY) ?? ''; } catch { kept = ''; }
  kept = String(kept).replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64);
  if (kept) return kept;
  if (!fromUrl) return '';
  try { storage?.setItem(REF_KEY, fromUrl); } catch { /* sent, not kept */ }
  return fromUrl;
}

function defaultPost(url, body) {
  try {
    const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
    if (globalThis.navigator?.sendBeacon?.(url, blob)) return;
  } catch { /* beacon refused: try XHR */ }
  try {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.send(body);
  } catch { /* the game continues */ }
}

/**
 * `env`: `{url, storage, search, lang, post, now, rand}`. `search` and `lang` may be
 * functions. Returns `send(event)` which posts at most once per event per page.
 */
export function createPlayCount(env = {}) {
  const url = typeof env.url === 'string' ? env.url : bakedUrl();
  const storage = env.storage ?? null;
  const search = env.search ?? (() => '');
  const langOf = env.lang ?? (() => '');
  const post = env.post ?? defaultPost;
  const now = env.now ?? (() => Date.now());
  const readSearch = () => (typeof search === 'function' ? search() : String(search ?? ''));
  const sent = new Set();
  if (url) landingRef(storage, readSearch());
  return function send(event) {
    if ((event !== 'start' && event !== 'finish') || !url || sent.has(event)) return;
    sent.add(event);
    try {
      const lang = String(typeof langOf === 'function' ? langOf() : langOf ?? '');
      const body = JSON.stringify({
        event, id: browserId(storage, env.rand), ref: landingRef(storage, readSearch()),
        ts: Number(now()) || Date.now(), lang,
      });
      post(url, body);
    } catch { sent.delete(event); }
  };
}

function memoryStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

/** Install on the page. No-op for storage and network when the build has no URL. */
export function installPlayCount() {
  let storage = null;
  try {
    storage = globalThis.localStorage;
    storage.getItem(ID_KEY);
  } catch { storage = memoryStorage(); }
  const send = createPlayCount({
    storage,
    search: () => globalThis.location?.search ?? '',
    lang: () => globalThis.document?.documentElement?.lang ?? '',
  });
  try { globalThis.__wyllsPlayCount = send; } catch { /* a locked global: the wrapper no-ops */ }
  return send;
}
