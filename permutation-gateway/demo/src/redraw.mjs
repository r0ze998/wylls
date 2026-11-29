// When the walletless demo's overlays (camphud.mjs, goalhud.mjs, travelhud.mjs) place themselves again over the page's
// map: only when something they read may have moved — never on every frame (demo-overlay-perf, verify-pr336 Q-V336-1:
// three always-on requestAnimationFrame loops read the page's boxes and hit-tested it 60 times a second, ≈115 forced
// layouts/s on a resting page, 92 % of a slow phone's main thread).
//
// What wakes them:
//   - the map's picture moved: the camera (where it looks, its zoom and tilt) after one of the map's draws — placed in
//     that same frame, right after the draw, so the markers stay glued to the map while it pans;
//   - the page changed: a node added or removed, a text or an attribute changed to a new value (a MutationObserver over
//     the document; a write of the same value is not a change). A `style` change alone (the page's effects animate
//     their styles every frame: the turn banner, the chips) wakes them at most every STYLE_MS;
//   - a finger, a key, a scroll, the window's or the visual viewport's size, a loaded image or font, the tab shown again;
//   - a CSS transition or a finite CSS animation: every frame while it runs (the drawer sliding);
//   - an overlay's own ask: `wake()` (its record changed) or `wakeIn(ms)` (a traveler that walks reaches its next pixel).
// After a wake they run in frames until a frame writes nothing new (at least two), at most MAX_RUN frames in a row.
// Hidden tab: nothing runs; showing it again wakes them.
//
// A document without MutationObserver (the unit tests' stand-in document): every frame, as before.
import { FrontierMap } from '../../../permutation-server/web/frontier/map/fmap.mjs';

export const STYLE_MS = 200;
export const MAX_RUN = 120;
/** The map markers' own layers: nothing in them is read by another overlay's placement (the hit tests count them as map). */
export const MARKS = '#demo-camps,#demo-castles,#demo-travelers';
/** A transition of colour only moves no box (the turn dial's arc runs one every half second): no frames for it. */
export const PAINT = /^(stroke|fill|color|background-color|border(-[a-z]+)?-color|outline-color|box-shadow|text-shadow|caret-color|stop-)/;
const LOOPS = new WeakMap();
const now = () => globalThis.performance?.now?.() ?? Date.now();

/** Whether these mutation records change anything (an attribute or a text back to its first value is no change). */
export function changed(records, ignore = () => false) {
  const first = new Map();
  for (const r of records) {
    if (ignore(r.target)) continue;
    if (r.type === 'childList') { if (r.addedNodes.length || r.removedNodes.length) return 'node'; continue; }
    const key = r.type === 'attributes' ? r.attributeName : '#text';
    let m = first.get(r.target);
    if (!m) first.set(r.target, (m = new Map()));
    if (!m.has(key)) m.set(key, r.oldValue);
  }
  let style = false;
  for (const [t, m] of first) for (const [k, old] of m) {
    const cur = k === '#text' ? t.data : t.getAttribute?.(k) ?? null;
    if (cur !== old) { if (k !== 'style') return 'node'; style = true; }
  }
  return style ? 'style' : null;
}

/** The camera of a map's picture on screen, as a string (no layout read): it changes when the overlays must move. */
export const cameraKey = m => { const d = m?.cam?.drawn; return d ? `${d.x}|${d.y}|${d.zoom}|${m.dive?.p ?? ''}|${m.tiltMax ?? ''}|${globalThis.innerWidth}x${globalThis.innerHeight}` : ''; };

/** The one redraw loop of the page's document: `add(fn)` an overlay's placement; `wake()`; `wakeIn(ms)`. */
export function redrawLoop(doc = globalThis.document) {
  let L = LOOPS.get(doc);
  if (L) return L;
  const subs = [], raf = globalThis.requestAnimationFrame?.bind(globalThis) ?? (f => setTimeout(f, 16));
  const run = () => { for (const f of subs) { try { f(); } catch { /* the map is being rebuilt */ } } };
  const MO = globalThis.MutationObserver;
  if (!MO) {
    // (no observer to tell a change: every frame, as the overlays did before)
    const frame = () => { run(); raf(frame); };
    raf(frame);
    L = { add: f => { subs.push(f); }, wake() {}, wakeIn() {}, stats: { frames: 0, wakes: 0, mode: 'every-frame' } };
    LOOPS.set(doc, L);
    return L;
  }
  const stats = { frames: 0, wakes: 0, mode: 'on-change', why: {} };
  const why = k => { stats.why[k] = (stats.why[k] ?? 0) + 1; };
  const hidden = () => doc.visibilityState === 'hidden';
  let pending = null, left = 0, streak = 0, timer = null, timerAt = Infinity;
  const moving = new Map();                       // an element with a running transition or finite animation → its end at the latest
  const marks = n => { const e = n?.nodeType === 1 ? n : n?.parentElement; return !!e?.closest?.(MARKS); };
  const mo = new MO(rs => { const c = changed(rs, marks); if (c === 'node') { why('page'); wake(); } else if (c === 'style') { why('style'); wakeIn(STYLE_MS, true); } });
  function frame() {
    pending = null;
    if (hidden()) return;
    stats.frames++;
    run();
    // (what this frame wrote itself is not a wake; but while it still writes something new, the next frame looks again)
    const own = changed(mo.takeRecords(), marks);
    streak = own ? streak + 1 : 0;
    if (own) why(`own-${own}`);
    if (moving.size) why('moving');
    left = Math.max(0, left - 1);
    const t = now();
    for (const [k, end] of moving) if (end < t || !k.isConnected || (k.getAnimations && !k.getAnimations().some(a => a.playState === 'running'))) moving.delete(k);
    if ((own && streak < MAX_RUN) || left > 0 || moving.size) schedule();
  }
  function schedule() { if (pending === null && !hidden()) pending = raf(frame); }
  function wake(frames = 2) { stats.wakes++; left = Math.max(left, frames); schedule(); }
  // (one timer at a time, the earliest; one frame: an overlay asked for it, or a style changed — `soft`, counted apart)
  function wakeIn(ms, soft = false) {
    const at = now() + Math.max(0, ms);
    if (timer !== null && timerAt <= at) return;
    if (timer !== null) clearTimeout(timer);
    timerAt = at;
    timer = setTimeout(() => { timer = null; timerAt = Infinity; why(soft ? 'style' : 'timer'); wake(1); }, Math.max(0, ms));
  }
  mo.observe(doc.documentElement ?? doc, { subtree: true, childList: true, attributes: true, characterData: true, attributeOldValue: true, characterDataOldValue: true });
  const on = (t, evs, f = e => { why(e.type); wake(); }, opt = { capture: true, passive: true }) => { for (const ev of evs) t?.addEventListener?.(ev, f, opt); };
  on(globalThis, ['resize', 'orientationchange']);
  on(globalThis.visualViewport, ['resize', 'scroll']);
  on(doc, ['pointerdown', 'pointerup', 'pointercancel', 'touchend', 'keydown', 'keyup', 'scroll']);
  // (an image's size comes with it; an SVG <use> fires `load` too — the page's icons, ~10 a second, nothing that moves)
  on(doc, ['load', 'error'], e => { if (e.target?.tagName === 'IMG') { why(e.type); wake(); } });
  on(doc, ['pointermove', 'touchmove'], e => { if (e.type === 'touchmove' || e.buttons) { why(e.type); wake(); } });
  on(doc.fonts, ['loadingdone']);
  on(doc, ['visibilitychange'], () => { if (!hidden()) { why('shown'); wake(); } });
  // (a transition or a finite animation: every frame until it ends — or is cancelled — or its time is up)
  const until = e => {
    const s = globalThis.getComputedStyle?.(e.target), sec = v => Math.max(0, ...String(v ?? '0s').split(',').map(x => (x.trim().endsWith('ms') ? parseFloat(x) / 1000 : parseFloat(x)) || 0));
    const iter = String(s?.animationIterationCount ?? '1');
    if (e.type === 'animationstart' && /infinite/.test(iter)) return null;
    const total = e.type === 'transitionrun' ? sec(s?.transitionDuration) + sec(s?.transitionDelay) : (sec(s?.animationDuration) * Math.max(1, ...iter.split(',').map(Number).filter(Number.isFinite))) + sec(s?.animationDelay);
    return now() + Math.min(5000, 1000 * total + 100);
  };
  on(doc, ['transitionrun', 'animationstart'], e => {
    if (marks(e.target) || PAINT.test(e.propertyName ?? '')) return;
    const end = until(e);
    if (end !== null) moving.set(e.target, Math.max(moving.get(e.target) ?? 0, end));
    why(e.type); wake();
  });
  // (its end is one more look; the frames stop when the last one's time is up)
  on(doc, ['transitionend', 'transitioncancel', 'animationend', 'animationcancel'], e => { if (!marks(e.target) && !PAINT.test(e.propertyName ?? '')) { why(e.type); wake(); } });
  // the map's picture: after each draw whose camera moved, the overlays are placed at once (the same frame as the map)
  let drawnKey = '', drawnMap = null;
  const P = FrontierMap.prototype, draw = P.draw;
  P.draw = function (...a) {
    const out = draw.apply(this, a);
    const k = cameraKey(this);
    if ((k !== drawnKey || this !== drawnMap) && !hidden()) { drawnKey = k; drawnMap = this; stats.wakes++; why('camera'); run(); mo.takeRecords(); left = Math.max(left, 1); schedule(); }
    return out;
  };
  L = { add: f => { subs.push(f); wake(); }, wake: () => { why('record'); wake(); }, wakeIn: ms => wakeIn(ms), stats };
  LOOPS.set(doc, L);
  // (read by the perf smoke, smoke-idle.mjs: frames run and wakes, nothing else)
  if (doc === globalThis.document) globalThis.__wyllsDemoRedraw = stats;
  return L;
}
