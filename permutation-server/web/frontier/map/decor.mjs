// Decor: small things that lie on a tile — stones, flowers, a felled stump, a ring of standing stones, a dead tree,
// an old ruin — so two tiles of the same land do not look alike (tile-variety, reports/tile-variety.md V-1).
//
// DECORATION ONLY. Nothing here is read by the rules, the planner or any card: a tile's kind, numbers and resource are
// what they were. A decor never stands for anything the game knows (no camp, no ore, no relic), and it is never the
// only sign of anything.
//
// Deterministic, with no state: which decor a tile carries and where it lies follow from the tile's hex alone (a
// salted integer hash, as Battle for Wesnoth's terrain builder does it: src/terrain/builder.cpp get_noise), so every
// player sees the same land on every load.
//
// Where: on the tile view's still ground, after the country's passes (blend, coasts, fields) and before the territory
// wash (map/sprites.mjs), so it is in the province's ground bitmap and costs nothing while the camera moves. Only on
// land in sight (survey level 2 or more), never on a settlement site, a camp, a road, a river, a relic, a waystone, a
// win path's tile or the province's centre; at most two to a tile, on six spots round the tile's middle (the middle is
// where villages and hosts stand). The pictures are art/decor/@{0.5x,1x,2x}/<name>.webp, one tile cell each
// (88 x 104 at @1x, anchor (44, 62)), rendered by docs/frontier/art/tile-variety/_src/props3d.py in the tiles' own
// pipeline; they are fetched the first time a tile asks for one (map/sprites.mjs SpriteArt.image), never at load.
//
// `?decor=0` in the address shows the land without decor (for side-by-side pictures).
import { RADIUS, FLATTEN } from '../../map.mjs';

/** Whether decor is drawn (`?decor=0` turns it off). */
export const DECOR_ON = !/[?&]decor=0(?:&|$)/.test(globalThis.location?.search ?? '');

/**
 * Per land kind: [picture, chance per mille], tried in order with one roll; a tile rolls twice (two decors at most).
 * Kept sparse: about 0.3 decor a tile (a quarter of tiles carry one; the near-village land is mostly worked fields, which
 * carry none). Readability: Rosenholtz et al. 2007, "Measuring visual clutter"; the default is an owner question (Q-TV-5).
 * Mountains and water carry none (a mountain's massif covers its tile; water has its own idle glints).
 */
export const DECOR = Object.freeze({
  grassland: Object.freeze([['flowers_1', 140], ['flowers_2', 100], ['rocks_1', 70], ['stones_1', 15], ['ruins_1', 8]]),
  plains: Object.freeze([['flowers_3', 110], ['rocks_2', 110], ['ruins_1', 10]]),
  hills: Object.freeze([['rocks_3', 200], ['rocks_1', 90], ['ruins_2', 12]]),
  forest: Object.freeze([['stump_1', 120], ['deadtree_1', 35]]),
});
/** Every picture of the table (the files art/decor/<size>/<name>.webp). */
export const DECOR_NAMES = Object.freeze([...new Set(Object.values(DECOR).flat().map(([n]) => n))].sort());
/** How far from the tile's middle a decor lies (units of the hex radius): out of the villages' and hosts' place. */
export const DECOR_RING = Object.freeze({ near: 0.42, far: 0.54 });

/** A number in [0, 1) from a hex and a salt: the same for the same three on every machine. */
export function decorHash(q, r, salt) {
  let h = (Math.imul(q | 0, 374761393) + Math.imul(r | 0, 668265263) + Math.imul(salt | 0, 0x85ebca77)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * The decors of the tile at hex (q, r) of land kind `name`: `[{name, dx, dy}]` (dx, dy: world px from the tile's
 * middle, on the ground), at most two, never on the same spot. Pure.
 */
export function decorFor(q, r, name) {
  const list = DECOR[name];
  if (!list) return [];
  const out = [], used = new Set();
  for (let n = 0; n < 2; n++) {
    const u = decorHash(q, r, 11 + n) * 1000;
    let acc = 0, chosen = null;
    for (const [pic, per] of list) { acc += per; if (u < acc) { chosen = pic; break; } }
    if (!chosen) break;
    let spot = Math.floor(decorHash(q, r, 31 + n) * 6);
    while (used.has(spot)) spot = (spot + 1) % 6;
    used.add(spot);
    const d = DECOR_RING.near + (DECOR_RING.far - DECOR_RING.near) * decorHash(q, r, 41 + n);
    const a = Math.PI / 6 + spot * Math.PI / 3 + 0.3 * (decorHash(q, r, 51 + n) - 0.5);
    out.push({ name: chosen, dx: Math.cos(a) * d * RADIUS, dy: Math.sin(a) * d * RADIUS * FLATTEN });
  }
  return out;
}

/** Whether a tile of the tile view's model (map/sprites.mjs) may carry decor. */
export function decorTile(t) {
  return !!t && !t.cloud && t.lv >= 2 && t.site === undefined && !t.camp && !t.road && !t.river && !t.relic && !t.waystone
    && !t.path && !t.centre && !!DECOR[t.name];
}
