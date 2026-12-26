// (lazy-budget) The battle aftermath (fx/aftermath.mjs: its book and its scorch / remains painters) as a chunk of its
// own, so the demo's first-load script does not carry it. fx/stage.mjs puts this on the engine in its place:
//
//   - from the start it hears the bus events fx/aftermath.mjs reads (`aftermath`, `battle`, `bell`, `turn:known`) and
//     keeps each with the effects-clock second it was heard at;
//   - the first `aftermath` or `battle` (or an idle moment after the page started) loads the chunk; installAftermath
//     then replays what was kept, in order and at those seconds, and takes over the bus — the marks are those an
//     eager install would have laid, from the same seconds (a battle's marks wait for its scene's end either way);
//   - a load that fails is tried again (lazy-budget-2, the #612 / fix-lp76 pattern): at the next such event, when the
//     browser says `online`, or AFTERMATH_RETRY_MS later — whichever comes first — and at most AFTERMATH_RETRIES times.
//     A retry asks for a URL of its own (`?retry=N`): Chromium and WebKit keep a failed module fetch in the page's module
//     map, so importing the same URL again fails at once without a request (evidence/fix-lp76/logs/reimport.txt). The
//     bus keeps being heard meanwhile; with no chunk at all the tiles only miss their scorch marks (visual only).
//     In the walletless demo bundle esbuild names the chunk: demo/build.mjs writes `../chunk-….mjs` into CHUNK_SLOT
//     (this module's import.meta.url is rebased to frontier/fx/ there); on the unbundled pages the slot stays as it is
//     and the retry asks for ./aftermath.mjs?retry=N beside this module.
//
// `fx.aftermath` keeps its shape: `{book, off()}` — `book` is null until the chunk is in; `load()` gives a promise of
// the same object once it is (the demo's `aftermath` sample waits on it).
const KINDS = ['aftermath', 'battle', 'bell', 'turn:known'];
const LOADS_ON = new Set(['aftermath', 'battle']);
/** At most this many bus events kept before the chunk is in (bell / turn:known are kept only as the latest). */
export const EARLY_MAX = 64;

/** A failed chunk is asked for again after this long (or at the next battle / `online`, if sooner). */
export const AFTERMATH_RETRY_MS = 15_000;
/** At most this many retries after the first import (each under its own `?retry=N` URL). */
export const AFTERMATH_RETRIES = 3;
const CHUNK_SLOT = 'aftermath-chunk-file-to-be-filled';

/** The URL of retry `n`: the chunk's file (the demo build's `../chunk-….mjs`, or ./aftermath.mjs) with `?retry=n`, beside this module. */
export function aftermathRetryUrl(n, slot = CHUNK_SLOT, base = import.meta.url) {
  return new URL(`${/^\.\.\/chunk-[A-Z0-9]+\.mjs$/.test(slot) ? slot : './aftermath.mjs'}?retry=${n}`, base).href;
}

export function installAftermathLazy(fx, { bus, load: importer = () => import('./aftermath.mjs'), reload = n => import(aftermathRetryUrl(n)), idle = true,
  target = globalThis, wait = AFTERMATH_RETRY_MS, timer = (f, ms) => globalThis.setTimeout?.(f, ms), clear = t => globalThis.clearTimeout?.(t) } = {}) {
  const now = () => { try { return fx.clock.now(); } catch { return 0; } };
  let early = [], offs = [], real = null, loading = null, stopped = false, failed = 0, retryT = null;
  const h = { book: null, load: () => start(), off() { stopped = true; offs.forEach(f => f?.()); offs = []; unarm(); real?.off?.(); } };
  const onOnline = () => { start(); };
  function unarm() {
    if (retryT !== null) { clear(retryT); retryT = null; }
    try { target?.removeEventListener?.('online', onOnline); } catch { /* no events here */ }
  }
  // (after a failure: the next try comes at the next battle, at `online`, or after `wait` — whichever is first)
  function arm() {
    unarm();
    if (stopped || failed > AFTERMATH_RETRIES) return;
    try { target?.addEventListener?.('online', onOnline); } catch { /* no events here: the timer and the next battle */ }
    try { retryT = timer(() => { retryT = null; start(); }, wait) ?? null; } catch { retryT = null; }
  }
  function start() {
    if (real || stopped || failed > AFTERMATH_RETRIES) return Promise.resolve(h);
    if (loading) return loading;
    unarm();
    const n = failed;
    return (loading = Promise.resolve().then(() => (n === 0 ? importer() : reload(n))).then(m => {
      if (stopped || real) return h;
      // (one synchronous step: the kept events are handed over and the live listeners swapped, nothing heard in between)
      offs.forEach(f => f?.()); offs = [];
      real = m.installAftermath(fx, { bus, early });
      early = [];
      h.book = real.book;
      return h;
    }, e => {
      loading = null; failed = n + 1;
      globalThis.console?.warn?.(failed > AFTERMATH_RETRIES ? 'fx aftermath: chunk not loaded, no more retries:' : 'fx aftermath: chunk not loaded, tried again later:', e?.message ?? e);
      arm();
      return h;
    }));
  }
  for (const type of KINDS) {
    if (!bus?.on) break;
    offs.push(bus.on(type, p => {
      if (real) return;
      if (type === 'bell' || type === 'turn:known') early = early.filter(e => e.type !== type);
      early.push({ type, p: p ?? {}, at: now() });
      if (early.length > EARLY_MAX) early.splice(0, early.length - EARLY_MAX);
      if (LOADS_ON.has(type)) start();
    }));
  }
  if (idle) {
    const later = globalThis.requestIdleCallback ? f => globalThis.requestIdleCallback(f, { timeout: 4000 }) : f => globalThis.setTimeout?.(f, 1500);
    try { later(() => { start(); }); } catch { /* no timers: loads at the first battle */ }
  }
  fx.aftermath = h;
  return h;
}
