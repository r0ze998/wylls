// tile-water (2026-12-08): the walletless demo hands the map's painter the looks of the WATER (deep, reef, shoal, lake,
// pond, delta; ice floes, ash water, swamp pools, mist lakes, lagoons) and the tile effects their fish, glints and buoy
// lamps — map/tilewater.mjs. VISUAL ONLY: no rule reads it. Part of the lazy chunk (pathfx-lazy.mjs): not in the
// first-load script; the sprites (art/water) are asked for tile by tile as the map draws them.
// `?tilewater=off` (or `?tiles=off`): the water as before.
import { createTileWater, waterFxFor } from '../../../permutation-server/web/frontier/map/tilewater.mjs';
import { setTileFxWater } from '../../../permutation-server/web/frontier/map/tilefx.mjs';
import { tileSwitchOff } from '../../../permutation-server/web/frontier/map/tileswitch.mjs';

export const tileWaterOff = (search = globalThis.location?.search ?? '') => tileSwitchOff('tilewater', search);

/** Start the water's looks (once): `set` is the painter's setter (map/sprites.mjs setTileWater, handed in by the page). Returns the object, or null when switched off. */
export function startTileWater({ search, set } = {}) {
  if (tileWaterOff(search) || typeof set !== 'function') return null;
  const water = createTileWater();
  set(water);
  setTileFxWater(waterFxFor);
  return water;
}
