// tile-water (2026-12-08, owner inbox 2332 「水のタイルのバリエーションがもうちょい欲しい」): more LOOKS of the water. VISUAL ONLY.
//
// The rules know one kind of water and nothing here changes what a water tile is, costs, yields or lets pass: this
// module only chooses which PICTURE a water tile wears and what decoration floats on it, from the tile's world
// coordinates and the kinds of land round it (no state, no clock, nothing random: the same world looks the same on
// every screen and after every reload).
//
//   where        land beside it, how far the nearest land is (1 = a shore, 2, 3 = open water), how many tiles its body
//                of water has (1 = a pond, 2..3 = a lake, 4 and more = a sea), whether a river runs into it
//   kind         temperate: deep (far from land) · reef / shoal (a sea's shore) · lake · pond · delta (a river's mouth;
//                or, for a share of the lakes under hills, a brook's fan)
//                biomes (tile-art's look of the land): snow_ice (floes, a berg, a sheet) · ash_water (ash rafts, fire
//                under dark water) · swamp_pool (duckweed, drowned trunks) · mist_lake (grey-teal, the owner's mist
//                palette) · sand_lagoon
//                A share of the water keeps the pictures it had (tiles-all's water_4..6, coast_water, <biome>_water).
//   props        a boat, a buoy, cattails, rocks, driftwood, lotus, swans: through tile-props' own rules (never under a
//                host, a pin of the page or the selection; map/sprites.mjs tpFree)
//   effects      fish under the surface, glints on open water, a buoy's lamp: map/tilefx.mjs draws them (Effects on,
//                full motion, tiles in sight only)
//
// A lazy chunk (demo/src/pathfx-lazy.mjs): nothing the page loads first imports this file. `?tilewater=off` (or
// `?tiles=off`): the water as before. Imports nothing. Salts 600..699 of the shared tileHash contract.

/** The shared per-tile hash (inbox 2026-12-08-1850-tile-art-shared-seed; own copy, the formula is the contract). */
export function tileHash(q, r, salt = 0) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
const unit = (q, r, salt) => tileHash(q, r, salt) / 4294967296;
/** This file's salts (tile-art 1..7, props 100..199, edges 200..219, paths 300..399, fx 400..499). */
export const TILEWATER_SALT = Object.freeze({ kind: 600, variant: 601, keep: 602, prop: 610, propWhich: 611, propX: 612, propY: 613, fish: 620, shimmer: 621 });

const DIRS = Object.freeze([[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]);
/** How many pictures each kind has (art/water/<kind>_<1..n>; docs/frontier/art/tilewater). */
export const WATER_PICTURES = Object.freeze({ deep: 2, reef: 2, shoal: 2, lake: 3, pond: 2, delta: 2, snow_ice: 3, ash_water: 2, swamp_pool: 2, mist_lake: 2, sand_lagoon: 2 });
/** A biome's own water (tile-art's biomeAt; '' / 'temperate' has the kinds by place). */
export const WATER_BIOME = Object.freeze({ snow: 'snow_ice', ash: 'ash_water', swamp: 'swamp_pool', mist: 'mist_lake', sand: 'sand_lagoon' });
/**
 * Each kind's water colour `[r, g, b]` (the art's body, as rendered): what the coast's painter (map/groundblend.mjs)
 * takes for the tile — the water, not the floe or the sand bar that lies on the tile's middle.
 */
export const WATER_COLOUR = Object.freeze({
  deep: [34, 78, 114], reef: [62, 186, 184], shoal: [72, 148, 190], lake: [72, 148, 190], pond: [74, 152, 140], delta: [116, 160, 148],
  snow_ice: [128, 186, 214], ash_water: [36, 52, 62], swamp_pool: [60, 88, 64], mist_lake: [150, 184, 180], sand_lagoon: [56, 190, 188],
});
/** The alpha of the one sheet of its own colour a body of water is laid under (tiles-all's is 0.5 of one colour a picture). */
export const WATER_SHEET = 0.16;
/** A body of water of this many tiles or more is a sea (its shore: reefs and shoals); smaller is a lake, one tile a pond. */
export const SEA_MIN = 4;
/** The share of water tiles that take one of the new pictures, by place (the rest keep tiles-all's). */
export const WATER_SHARE = Object.freeze({ biome: 0.75, sea: 0.8, lake: 0.8, pond: 0.75, brook: 0.35 });
/**
 * The mist lake's body (the art's palette: docs/frontier/art/tilewater/_src/tilewater.py BODY.mist) — the owner's
 * grey-teal (2026-12-08 22:11): body ramp, glancing colour, fleck. All inside the band #7ba39e .. #9fbcb8, which keeps
 * dE76 >= 18.4 from every nation colour for normal vision, protanopia and deuteranopia (the module's test recomputes
 * it): lighter runs into Ember's near-white fill (#c8d4d4 is 10.3 away), darker into Ember's dark and land colours.
 */
export const MIST_LAKE = Object.freeze(['#7ba39e', '#8db0ab', '#9fbcb8', '#9fbcb8', '#9fbcb8']);

/**
 * Where a water tile lies: `nameAt(q, r)` → a kind of land, 'water', or null (not charted: counted as neither).
 * → `{ land (0..6 neighbours of land), depth (1 beside land, 2, 3 = further), size (tiles of its body, counted to
 * SEA_MIN), hills (neighbours of hills or mountain), anchor (`[q, r]`: the one tile a lake or a pond is known by — its
 * least by q, then r —, null for a sea) }`. Pure.
 */
export function waterInfo(q, r, nameAt) {
  let land = 0, hills = 0;
  for (const [dq, dr] of DIRS) { const n = nameAt(q + dq, r + dr); if (n && n !== 'water') { land++; if (n === 'hills' || n === 'mountain') hills++; } }
  let depth = 1;
  if (!land) {
    depth = 3;
    scan: for (let dq = -2; dq <= 2; dq++) for (let dr = Math.max(-2, -dq - 2); dr <= Math.min(2, -dq + 2); dr++) {
      if (Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) !== 2) continue;
      const n = nameAt(q + dq, r + dr);
      if (n && n !== 'water') { depth = 2; break scan; }
    }
  }
  // the body: its tiles counted outward from this one, no further than a sea needs
  const seen = new Set([`${q},${r}`]), todo = [[q, r]];
  while (todo.length && seen.size < SEA_MIN) {
    const [a, b] = todo.pop();
    for (const [dq, dr] of DIRS) {
      const k = `${a + dq},${b + dr}`;
      if (seen.has(k) || nameAt(a + dq, b + dr) !== 'water') continue;
      seen.add(k); todo.push([a + dq, b + dr]);
      if (seen.size >= SEA_MIN) break;
    }
  }
  let anchor = null;
  if (seen.size < SEA_MIN) for (const k of seen) { const i = k.indexOf(','), a = Number(k.slice(0, i)), b = Number(k.slice(i + 1)); if (!anchor || a < anchor[0] || (a === anchor[0] && b < anchor[1])) anchor = [a, b]; }
  return { land, depth, size: seen.size, hills, anchor };
}

/**
 * The kind of picture for a water tile: `info` (waterInfo, + `mouth`: a river runs into it), `biome` (tile-art's, '' =
 * temperate), `u` and `keep` two numbers in [0, 1) of the tile's own, `busy` (a prop stands on it: a quiet picture).
 * → a key of WATER_PICTURES, or null (the tile keeps the picture it had). Pure.
 */
export function waterKindOf(info, biome = '', u = 0, keep = 0, busy = false) {
  const own = WATER_BIOME[biome];
  if (own) return busy || keep >= WATER_SHARE.biome ? null : own;
  if (busy) return info.depth >= 2 ? 'deep' : 'lake';
  if (info.mouth) return 'delta';
  if (info.depth >= 2) return 'deep';
  if (info.size >= SEA_MIN) return keep >= WATER_SHARE.sea ? null : u < 0.5 ? 'reef' : 'shoal';
  if (info.hills >= 2 && u < WATER_SHARE.brook) return 'delta';
  if (info.size === 1) return keep >= WATER_SHARE.pond ? null : 'pond';
  return keep >= WATER_SHARE.lake ? null : u < 0.75 ? 'lake' : 'shoal';
}

// ------------------------------------------------------------------ on-water props (tile-props' rules draw them)
/** The roster: each sprite's opaque box in its cell (docs/frontier/art/tilewater/_src/waterprops.py), in art/water. */
export const WATER_PROPS = Object.freeze({
  p_boat: { set: 'water', box: [8, 30, 76, 68] }, p_buoy: { set: 'water', box: [29, 28, 73, 68] }, p_cattails: { set: 'water', box: [23, 25, 76, 72] },
  p_driftwood: { set: 'water', box: [7, 40, 73, 66] }, p_lotus: { set: 'water', box: [23, 33, 83, 71] }, p_rocks: { set: 'water', box: [17, 41, 66, 69] },
  p_swans: { set: 'water', box: [6, 38, 81, 67] },
});
/** The share of water tiles (with no prop of tile-props' own) that carry one, and what, by the land round the tile and the biome. */
export const WATER_PROP_SHARE = 0.34;
export const WATER_PROP_SIZE = 0.95;
export const WATER_PROP_MIX = Object.freeze({
  pond: { p_lotus: 3, p_cattails: 3, p_swans: 2 },                                    // land on 5..6 sides
  lake: { p_cattails: 2, p_swans: 2, p_boat: 2, p_driftwood: 2, p_rocks: 2 },         // 3..4
  shore: { p_boat: 3, p_rocks: 2, p_buoy: 2, p_driftwood: 1 },                        // 1..2
  open: { p_buoy: 3, p_boat: 2 },                                                     // none
  snow: null, ash: { p_rocks: 1 }, swamp: { p_cattails: 3, p_lotus: 2, p_driftwood: 2 }, mist: { p_swans: 1, p_rocks: 1 }, sand: { p_boat: 2, p_cattails: 1, p_rocks: 1 },
});
function weighted(table, u) {
  const keys = Object.keys(table);
  let sum = 0;
  for (const k of keys) sum += table[k];
  let x = u * sum;
  for (const k of keys) { x -= table[k]; if (x < 0) return k; }
  return keys[keys.length - 1];
}
/**
 * The decoration of water hex (q, r): `nb(dq, dr)` → a neighbour's terrain name or null; `biome` tile-art's.
 * → null or tile-props' own shape `{flat: [], tall: [{id, x, y, s}], wood: null, clear: 0}`. Pure.
 */
export function waterPropsFor(q, r, nb = () => null, biome = 'temperate') {
  if (unit(q, r, TILEWATER_SALT.prop) >= WATER_PROP_SHARE) return null;
  let land = 0;
  for (const [dq, dr] of DIRS) { const n = nb(dq, dr); if (n && n !== 'water') land++; }
  const table = biome in WATER_BIOME ? WATER_PROP_MIX[biome] : WATER_PROP_MIX[land >= 5 ? 'pond' : land >= 3 ? 'lake' : land >= 1 ? 'shore' : 'open'];
  if (!table) return null;
  const id = weighted(table, unit(q, r, TILEWATER_SALT.propWhich));
  const x = (unit(q, r, TILEWATER_SALT.propX) - 0.5) * 0.2, y = 0.04 + (unit(q, r, TILEWATER_SALT.propY) - 0.5) * 0.12;
  return { flat: [], tall: [{ id, x, y, s: WATER_PROP_SIZE }], wood: null, clear: 0 };
}
/** tile-props' picker with the water's decoration added: a water tile that has no prop of tile-props' own may carry one of these. */
export function withWaterProps(base = null) {
  return (q, r, name, nb, biome) => {
    const b = base ? base(q, r, name, nb, biome) : null;
    if (name !== 'water' || (b && (b.flat.length || b.tall.length))) return b;
    return waterPropsFor(q, r, nb, biome) ?? b;
  };
}

// ------------------------------------------------------------------ effects (map/tilefx.mjs draws them)
/** The share of water tiles with fish under the surface, and of open / lake water with glints. */
export const WATER_FX_SHARE = Object.freeze({ fish: 0.3, shimmer: 0.5 });
const SHIMMER_KINDS = new Set(['deep', 'lake', 'reef', 'sand_lagoon']);
const FISH_KINDS = new Set(['', 'deep', 'lake', 'pond', 'reef', 'shoal', 'delta', 'sand_lagoon']);
/**
 * The water's effect anchors of a model tile (`t.wk` its picture, kept by the painter; `t.tp` its props): `[{k, x, y}]`
 * with k 'fish' | 'shimmer' | 'blink' (x, y in hex radii from the tile's centre). Pure.
 */
export function waterFxFor(t) {
  const out = [];
  if (!t || t.name !== 'water' || t.cloud) return out;
  const kind = t.wk?.kind ?? '', prop = t.tp?.tall?.[0] ?? null;
  if (prop?.id === 'p_buoy') out.push({ k: 'blink', x: (prop.x ?? 0) + 0.04, y: (prop.y ?? 0) - 0.52 });
  if (!prop && FISH_KINDS.has(kind) && unit(t.q, t.r, TILEWATER_SALT.fish) < WATER_FX_SHARE.fish) out.push({ k: 'fish', x: 0, y: 0 });
  if (SHIMMER_KINDS.has(kind) && unit(t.q, t.r, TILEWATER_SALT.shimmer) < WATER_FX_SHARE.shimmer) out.push({ k: 'shimmer', x: 0, y: 0 });
  return out;
}

/**
 * The object the map's painter asks (map/sprites.mjs setTileWater):
 *   of(q, r, { nameAt, mouth, biomeAt | biome, busy })  → `{ kind, v, sprite, rgb, info }` (sprite null: the tile keeps its picture)
 *   sheet                                     the alpha of a body's one sheet of its own colour (map/groundblend.mjs)
 *   ground(art, size, wk)                     → the sprite to draw (art/water), or null while it is on its way
 */
export function createTileWater() {
  return {
    of(q, r, { nameAt = () => null, mouth = false, biome = '', biomeAt = null, busy = false } = {}) {
      const info = waterInfo(q, r, nameAt);
      info.mouth = mouth === true;
      // (a lake is ONE water: its biome and whether it keeps its old pictures are its anchor tile's, so no seam runs
      //  through it where two climates meet; a sea's tiles each have their own)
      const [aq, ar] = info.anchor ?? [q, r];
      const b = biomeAt ? biomeAt(aq, ar) ?? '' : biome;
      const kind = waterKindOf(info, b === 'temperate' ? '' : b, unit(q, r, TILEWATER_SALT.kind), unit(aq, ar, TILEWATER_SALT.keep), busy);
      if (!kind) return { kind: '', v: 0, sprite: null, info };
      const v = busy ? 1 : 1 + (tileHash(q, r, TILEWATER_SALT.variant) % WATER_PICTURES[kind]);
      return { kind, v, sprite: `${kind}_${v}`, rgb: WATER_COLOUR[kind], info };
    },
    ground(art, size, wk) { return wk?.sprite ? art.image('water', size, wk.sprite) : null; },
    sheet: WATER_SHEET,
  };
}
