// fix-lp76 (Q-LP76-2 (a), owner 2026-12-08 19:59): the ONE loader of the path effects' chunk (pathfx-lazy.mjs), shared
// by the page (page-app.mjs starts the effects) and the goal card (goalhud.mjs: the economy presentation, the marker
// standard). A failed fetch of the chunk used to mean no path effects until a reload (loop-play76 LP76-2); now it is
// asked for ONCE more: when the browser says `online`, or ~15 s later (when the browser then says it is offline, the
// one retry waits for `online`). The card does not wait for the retry — only the effects start late.
//
// The retry needs a URL of its own: Chromium 145 and WebKit 26 both keep a failed module fetch (an HTTP error, an
// offline fetch) in the page's module map, so a second dynamic import of the same URL fails at once without a request
// (measured, evidence/fix-lp76/logs/reimport.txt). `?retry=1` on the same file is another module-map key; the chunk's
// own static imports are relative and name the files the page already holds, so nothing is loaded twice.
// In the built demo esbuild rewrites the chunk's dynamic import to its hashed file name, which this module
// cannot read back: demo/build.mjs writes that name into CHUNK_SLOT (demo/check.mjs holds it).
export const PATHFX_RETRY_MS = 15_000;
const CHUNK_SLOT = 'pathfx-chunk-file-to-be-filled';

/** The retry's URL: the chunk's file (the build's hashed name, or the source module) with `?retry=1`, beside this module. */
export function pathFxRetryUrl(slot = CHUNK_SLOT, base = import.meta.url) {
  return new URL(`${/^chunk-[A-Z0-9]+\.mjs$/.test(slot) ? slot : 'pathfx-lazy.mjs'}?retry=1`, base).href;
}

/**
 * A loader: `first()` → the chunk or null once the first import settled (never rejects); `chunk()` → the chunk, from
 * the first import or from the one retry (rejects when both failed). `load`/`reload` import the chunk and the retry's
 * URL; `target` hears `online`; `timer`/`clear`/`onLine` are seams for tests. Both imports are made at most once.
 */
export function createPathFxLoader({ load, reload, target = globalThis, wait = PATHFX_RETRY_MS, timer = setTimeout, clear = clearTimeout,
  onLine = () => globalThis.navigator?.onLine !== false } = {}) {
  let firstP = null, chunkP = null;
  const first = () => (firstP ??= Promise.resolve().then(load).then(x => x ?? null, () => null));
  const again = () => new Promise((ok, no) => {
    let t = null, done = false;
    const go = () => {
      if (done) return; done = true;
      if (t !== null) clear(t);
      try { target?.removeEventListener?.('online', go); } catch { /* no events here */ }
      Promise.resolve().then(reload).then(ok, no);
    };
    try { target?.addEventListener?.('online', go); } catch { /* no events here: the timer alone */ }
    // (offline at the timer: the one retry is kept for `online` — a retry now would fail and be the last)
    t = timer(() => { t = null; if (onLine()) go(); }, wait);
  });
  const chunk = () => (chunkP ??= first().then(x => x ?? again()));
  return { first, chunk };
}

const loader = createPathFxLoader({ load: () => import('./pathfx-lazy.mjs'), reload: () => import(pathFxRetryUrl()) });
/** The path effects' chunk (the first import, or the one retry after a failure); rejects when both failed. */
export const pathFxChunk = loader.chunk;
/** The chunk after the first import alone: null when it failed (the goal card goes on without it; see pathFxChunk). */
export const pathFxFirst = loader.first;
