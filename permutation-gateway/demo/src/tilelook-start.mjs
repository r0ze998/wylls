// tile-art (2026-12-08): the walletless demo hands the map's painter the looks of the ground (six pictures of a kind
// of land instead of three; the sand, snow, ash and mist biomes) — map/tilelook.mjs. VISUAL ONLY: no rule reads it.
// Part of the lazy chunk (pathfx-lazy.mjs): not in the first-load script; the looks' sprites (art/looks) are asked for
// tile by tile as the map draws them, like every sprite. `?tileart=off`: the map as before (the first art alone).
import { createTileLook } from '../../../permutation-server/web/frontier/map/tilelook.mjs';
import { createTileFields } from '../../../permutation-server/web/frontier/map/tilefields.mjs';
import { tileSwitchOff } from '../../../permutation-server/web/frontier/map/tileswitch.mjs';

// (tiles-all: the switch is read through the tile work's one list, map/tileswitch.mjs — ?tiles=off turns it off too)
export const tileArtOff = (search = globalThis.location?.search ?? '') => tileSwitchOff('tileart', search);

/** Start the looks (once): `set` is the painter's setter (map/sprites.mjs setTileLook, handed in by the page). Returns the look, or null when switched off. */
export function startTileLook({ search, set } = {}) {
  if (tileArtOff(search) || typeof set !== 'function') return null;
  const look = createTileLook();
  // (tile-fields-biome, owner Q-VPR608-3 (b): village fields and yards on a biome's land wear the biome — the same
  //  chunk, its sprites (art/fields) asked for as the map draws them; `?tilefields=off`: the temperate pictures everywhere)
  if (!tileSwitchOff('tilefields', search)) look.landuse = createTileFields();
  set(look);
  return look;
}
