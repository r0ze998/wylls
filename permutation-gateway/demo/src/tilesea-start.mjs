// demo-sea (owner r0ze 2026-12-09, Q-TW-2 (b)): the walletless demo's map gets a SEA past the edge of its land and one
// RIVER that runs into it — map/tilesea.mjs. Tile-water (tilewater-start.mjs) dresses that water: deep sea away from
// the shore, reefs and shoals along it, a delta where the river comes out. VISUAL ONLY: the sea lies in the first
// ring that is not open (no province, no record, no rule there) and the river is the painter's river art on land
// tiles; nothing the world, the kernel or the rules read changes. Part of the lazy chunk (pathfx-lazy.mjs).
// `?tilesea=off` (or `?tiles=off`): the endless uncharted sea (map/surround.mjs) right past the land, no river.
import { createTileSea } from '../../../permutation-server/web/frontier/map/tilesea.mjs';
import { tileSwitchOff } from '../../../permutation-server/web/frontier/map/tileswitch.mjs';

/**
 * The river: 8 tiles of province (0, 2) (Borealis's side of the map, ring 2), from a source between two hills to the
 * coast. Chosen by evidence/demo-sea/scripts/river.mjs over the page's own world: land only, no settlement site,
 * bandit camp, flag castle or province centre on it, never beside itself, its mouth on a temperate sea tile (so the
 * delta is drawn). The demo's map is the same every time (the world's fixed seeds), so the tiles are fixed too;
 * web-frontier-demo-sea.test.mjs checks them against the kernel's terrain and the world's camps and castles.
 */
export const DEMO_RIVER = Object.freeze([59, 53, 52, 45, 37, 36, 27, 18].map(tile => Object.freeze({ p: 0, q: 2, tile })));

export const tileSeaOff = (search = globalThis.location?.search ?? '') => tileSwitchOff('tilesea', search);

/** Start the sea and the river (once): `set` is the painter's setter (map/sprites.mjs setTileSea, handed in by the page). Returns the object, or null when switched off. */
export function startTileSea({ search, set } = {}) {
  if (tileSeaOff(search) || typeof set !== 'function') return null;
  const sea = createTileSea({ rivers: DEMO_RIVER });
  set(sea);
  return sea;
}
