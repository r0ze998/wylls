// multitile-bld (owner r0ze 2026-12-09 10:06–10:08 「マス目を何個か使う建物も欲しいかも」 → 見た目だけ): a few headline
// buildings of the win paths drawn as ONE large sprite over 2–3 hexes. VISUAL ONLY: the world, the rules, every number
// and the goal record still put the building on its one tile (map/pathtiles.mjs); only the picture spreads onto free
// neighbours. Walletless demo only, ON by default there (owner 2026-12-09 11:01; ?bigbld=off or ?tiles=off: the one-hex
// art): demo/src/bigbld-hud.mjs hands this to the painter
// (map/sprites.mjs setBigBuildings). Art: docs/frontier/art/bigbld/_src/bigbld3d.py → art/bigbld/<size>/<sprite>.webp.
//
// How it is drawn (OSS comparison in the PR / reports/multitile-bld.md — Freeciv/Unciv units-over-buildings layering,
// OpenTTD's transparency, OpenRA's one sprite per footprint):
//   - the sprite stands at its footprint's centroid and is drawn after every other standing prop, the props of the tiles
//     in front of it cut out of it (as a host's figure is: the painter's own scratch), so the depth reads right;
//   - the covered hexes draw nothing of their own (their props, a path mark) — only free land is ever covered;
//   - units, hosts, the selection ring, plates and the page's pins are drawn after it: never under it. While a host or
//     the selection is on a footprint hex the sprite is drawn faded (BIG_FADE), so the ground there stays readable;
//   - no free footprint (water, a village, a camp, another building, the hero's ring, out of sight, not surveyed):
//     the one-hex art as before (the fallback — the building never moves or disappears).
// Deterministic: the plan depends on the tiles and their state only (fixed placement order, fixed tile order).

const NATIONS = 6;
/** Path art id → its multi-hex sprite and shape. */
export const BIG_ART = Object.freeze((() => {
  const out = {};
  for (let f = 0; f < NATIONS; f++) {
    out[`work_4_${f}`] = Object.freeze({ sprite: `big_work_${f}`, shape: 'tri' });      // the great work, complete
    out[`council_${f}`] = Object.freeze({ sprite: `big_council_${f}`, shape: 'pair' });  // the council's hall
    out[`library_${f}`] = Object.freeze({ sprite: `big_library_${f}`, shape: 'pair' });  // the observatory academy
  }
  return out;
})());
/** The cells at @1x (world px; @2x / @0.5x scale with them): width, height, anchor = the footprint's centroid on the ground. Keep in step with bigbld3d.py CELLS. */
export const BIG_CELLS = Object.freeze({
  tri: Object.freeze({ w: 160, h: 196, ax: 80, ay: 136 }),
  pair: Object.freeze({ w: 168, h: 168, ax: 84, ay: 116 }),
});
/** The placements of each shape as axial offsets from the art's own tile, tried in this order (the sprite is the same). */
export const BIG_SHAPES = Object.freeze({
  // tri: the art's tile in front with the two behind it; or the art's tile is the back-left / back-right one
  tri: Object.freeze([[[0, 0], [0, -1], [1, -1]], [[0, 1], [0, 0], [1, 0]], [[-1, 1], [-1, 0], [0, 0]]]),
  // pair: the art's tile and its right neighbour; or its left neighbour and it
  pair: Object.freeze([[[0, 0], [1, 0]], [[-1, 0], [0, 0]]]),
});
/** How the sprite is drawn while a host or the selection is on one of its hexes. */
export const BIG_FADE = 0.5;
// the tiles that can stand in front of a footprint hex: its two below and its two beside
const FRONT = [[-1, 1], [0, 1], [-1, 0], [1, 0]];
const key = (q, r) => `${q},${r}`;

/**
 * The plan for one frame: `tiles` the painter's model tiles ({q, r, x, y, path, …}), `at(q, r)` → the tile there or
 * undefined, `free(t)` → may this hex be covered (the painter's test: surveyed land, nothing standing, not the hero's),
 * `busy(t)` → a host or the selection is on it (fade), `ready(sprite)` → the sprite is loaded, `shown(t)` → the art's own tile
 * is drawn big at all (surveyed, the tile view): else the one-hex art.
 * Returns a Map tile → entry: the art's tile carries {role: 'anchor', id, sprite, shape, cell, foot, x, y, fy, front, fade},
 * each covered hex {role: 'cover', of}. Pure.
 */
export function planBig(tiles, { at, free = () => true, busy = () => false, ready = () => true, shown = () => true } = {}) {
  const out = new Map();
  if (!Array.isArray(tiles) || typeof at !== 'function') return out;
  const cand = [];
  for (const t of tiles) {
    const id = (t?.path ?? []).find(x => BIG_ART[x]), b = id ? BIG_ART[id] : null;   // (big path art first: map/pathtiles.mjs)
    if (b && shown(t)) cand.push({ t, id, b });
  }
  // (the same order whatever the model's: back rows first, then left to right)
  cand.sort((u, v) => u.t.r - v.t.r || u.t.q - v.t.q);
  const taken = new Set();
  for (const { t, id, b } of cand) {
    if (!ready(b.sprite)) continue;
    for (const place of BIG_SHAPES[b.shape]) {
      const foot = place.map(([dq, dr]) => (dq || dr ? at(t.q + dq, t.r + dr) : t));
      if (foot.some(u => !u || taken.has(key(u.q, u.r)) || (u !== t && (out.has(u) || !free(u))))) continue;
      const inFoot = new Set(foot.map(u => key(u.q, u.r)));
      const x = foot.reduce((a, u) => a + u.x, 0) / foot.length, y = foot.reduce((a, u) => a + u.y, 0) / foot.length;
      const fy = Math.max(...foot.map(u => u.y));
      const front = [];
      for (const u of foot) for (const [dq, dr] of FRONT) {
        const k = key(u.q + dq, u.r + dr), n = inFoot.has(k) ? null : at(u.q + dq, u.r + dr);
        if (n && !front.includes(n)) front.push(n);
      }
      const e = { role: 'anchor', id, sprite: b.sprite, shape: b.shape, cell: BIG_CELLS[b.shape], foot, x, y, fy, front, fade: foot.some(u => busy(u)) };
      for (const u of foot) { taken.add(key(u.q, u.r)); out.set(u, u === t ? e : { role: 'cover', of: e }); }
      break;
    }
  }
  return out;
}

// ---------------------------------------------------------------- the kept cut-out (fix-649b, verify-pr649 F-1)
// The sprite with the props of the tiles in front of it cut out was composed on a scratch canvas on every frame (some
// 20 % of a phone's frame rate with three on screen). It is now composed once in the sprite's own upright frame and kept;
// the painter shears the kept picture as it would the sprite. `recordFront` runs the painter's own prop drawing into a
// context that keeps no pixels and returns what it would have drawn: `sig`, each call with its arguments (pictures by
// identity), and `rel`, the transform of each call relative to the sprite's frame in device px. Under the tilt a prop is
// sheared about its own foot and the building about its own, so a pan moves the props against the building by a
// fraction of a pixel a frame: the kept picture is used while the same calls drift less than BIG_DRIFT px
// (`keptStill`), and composed again exactly once the view stands still (map/sprites.mjs bigOf).
/** How far (device px) the cut-out may lag what stands in front while the view moves. */
export const BIG_DRIFT = 1;
/** Is a kept cut-out (record `was`) still right for `now`: the same calls, each within `tol` px (0: exactly)? */
export function keptStill(was, now, tol = BIG_DRIFT) {
  if (!was || !now || was.sig !== now.sig || was.rel.length !== now.rel.length) return false;
  for (let i = 0; i < now.rel.length; i++) if (Math.abs(now.rel[i] - was.rel[i]) > tol) return false;
  return true;
}

/** Affine 2-D matrices `{a, b, c, d, e, f}` as a canvas keeps them: the product A·B (B applied first) and the inverse. */
export const matMul = (A, B) => ({ a: A.a * B.a + A.c * B.b, b: A.b * B.a + A.d * B.b, c: A.a * B.c + A.c * B.d, d: A.b * B.c + A.d * B.d, e: A.a * B.e + A.c * B.f + A.e, f: A.b * B.e + A.d * B.f + A.f });
export function matInv(M) {
  const det = M.a * M.d - M.b * M.c;
  return { a: M.d / det, b: -M.b / det, c: -M.c / det, d: M.a / det, e: (M.c * M.f - M.d * M.e) / det, f: (M.b * M.e - M.a * M.f) / det };
}
const ID = Object.freeze({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
const STATE0 = Object.freeze({ globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt',
  lineJoin: 'miter', miterLimit: 10, imageSmoothingEnabled: true, imageSmoothingQuality: 'low', filter: 'none', font: '10px sans-serif', textAlign: 'start',
  textBaseline: 'alphabetic', shadowBlur: 0, shadowColor: 'rgba(0, 0, 0, 0)', shadowOffsetX: 0, shadowOffsetY: 0, lineDashOffset: 0 });
const MATRIX_OPS = new Set(['transform', 'translate', 'scale', 'rotate', 'setTransform', 'resetTransform']);
let nextId = 1;
const ids = new WeakMap();
const idOf = (o) => { let v = ids.get(o); if (v === undefined) ids.set(o, (v = nextId++)); return v; };

/**
 * What `run(g)` draws on `g`: `{sig, rel}` — `sig` the calls with their arguments and state, `rel` per drawing call the
 * transform relative to `frame` (the device matrix the sprite is drawn with) about world point (x, y), in device px over
 * a sprite `h` world px tall: equal `sig` and `rel` draw the same picture relative to the sprite. `base`: the device
 * matrix `g` starts with (the canvas's own). `z`: device px per world px. The recording context keeps no pixels: drawing
 * calls are written down, state is kept (save/restore, the matrix, the style), gradients and patterns are written down
 * by what makes them, pictures by identity. Pure apart from `run`.
 */
export function recordFront(run, { base = ID, frame = ID, x = 0, y = 0, z = 1, h = 200 } = {}) {
  const log = [], rels = [], stack = [], F = matInv(frame), kL = z * h, kT = z;
  let M = { ...base }, st = { ...STATE0 }, rel = null;
  const relNow = () => {
    if (rel === null) { const R = matMul(F, M); rel = [R.a * kL, R.b * kL, R.c * kL, R.d * kL, (R.a * x + R.c * y + R.e - x) * kT, (R.b * x + R.d * y + R.f - y) * kT]; }
    rels.push(...rel);
    return 'r';
  };
  const arg = (v) => (v !== null && typeof v === 'object' ? v.__rec ?? `#${idOf(v)}` : typeof v === 'function' ? 'fn' : String(v));
  const paint = (kind, a) => {
    const g = { stops: [], addColorStop(o, c) { g.stops.push(o, c); } };
    Object.defineProperty(g, '__rec', { get: () => `${kind}(${a.map(arg).join(',')})[${g.stops.join(',')}]` });
    return g;
  };
  const set = (N) => { M = N; rel = null; };
  const own = {
    save() { stack.push([M, st]); st = { ...st }; },
    restore() { const top = stack.pop(); if (top) { set(top[0]); st = top[1]; } },
    transform(a, b, c, d, e, f) { set(matMul(M, { a, b, c, d, e, f })); },
    translate(tx, ty) { set(matMul(M, { a: 1, b: 0, c: 0, d: 1, e: tx, f: ty })); },
    scale(sx, sy) { set(matMul(M, { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 })); },
    rotate(r) { const c = Math.cos(r), s = Math.sin(r); set(matMul(M, { a: c, b: s, c: -s, d: c, e: 0, f: 0 })); },
    setTransform(a, b, c, d, e, f) { set(a !== null && typeof a === 'object' ? { a: a.a, b: a.b, c: a.c, d: a.d, e: a.e, f: a.f } : { a, b, c, d, e, f }); },
    resetTransform() { set({ ...ID }); },
    getTransform() { const D = globalThis.DOMMatrix; return D ? new D([M.a, M.b, M.c, M.d, M.e, M.f]) : { ...M }; },
    createLinearGradient: (...a) => paint('L', a), createRadialGradient: (...a) => paint('R', a), createConicGradient: (...a) => paint('C', a),
    createPattern: (img, rep) => ({ __rec: `P(${arg(img)},${rep})` }),
    measureText: (t) => ({ width: String(t).length * 6 }),
    getLineDash: () => [],
  };
  const g = new Proxy({}, {
    get(_, k) {
      if (typeof k !== 'string') return undefined;
      if (k === 'canvas') return null;
      if (Object.hasOwn(own, k)) {
        if (k === 'save' || k === 'restore') return (...a) => { log.push(k); return own[k](...a); };
        return MATRIX_OPS.has(k) || k === 'getTransform' ? own[k] : (...a) => { log.push(k, a.map(arg).join(','), relNow()); return own[k](...a); };
      }
      if (Object.hasOwn(st, k)) return st[k];
      // (any other name is a drawing or path call: written down with the transform it is made under)
      return (...a) => { log.push(k, a.map(arg).join(','), relNow()); };
    },
    set(_, k, v) { st[k] = v; log.push(`${String(k)}=`, arg(v)); return true; },
    has: () => true,
  });
  run(g);
  return { sig: log.join('|'), rel: rels };
}

/** The painter's hook (map/sprites.mjs setBigBuildings): `{version, art, plan, cells, fade, record, kept, mul, inv}`. */
export function createBigBuildings() {
  return Object.freeze({ version: 2, art: BIG_ART, plan: planBig, cells: BIG_CELLS, fade: BIG_FADE, record: recordFront, kept: keptStill, mul: matMul, inv: matInv });
}
