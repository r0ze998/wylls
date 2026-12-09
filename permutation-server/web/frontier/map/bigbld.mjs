// multitile-bld (owner r0ze 2026-12-09 10:06–10:08 「マス目を何個か使う建物も欲しいかも」 → 見た目だけ): a few headline
// buildings of the win paths drawn as ONE large sprite over 2–3 hexes. VISUAL ONLY: the world, the rules, every number
// and the goal record still put the building on its one tile (map/pathtiles.mjs); only the picture spreads onto free
// neighbours. Walletless demo only, behind ?bigbld=on (default OFF): demo/src/bigbld-hud.mjs hands this to the painter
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

/** The painter's hook (map/sprites.mjs setBigBuildings): `{version, plan, cells, fade}`. */
export function createBigBuildings() {
  return Object.freeze({ version: 1, plan: planBig, cells: BIG_CELLS, fade: BIG_FADE });
}
