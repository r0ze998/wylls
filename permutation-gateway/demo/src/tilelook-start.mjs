// tile-art (2026-12-08): the walletless demo hands the map's painter the looks of the ground (six pictures of a kind
// of land instead of three; the sand, snow, ash and mist biomes) — map/tilelook.mjs. VISUAL ONLY: no rule reads it.
// Part of the lazy chunk (pathfx-lazy.mjs): not in the first-load script; the looks' sprites (art/looks) are asked for
// tile by tile as the map draws them, like every sprite. `?tileart=off`: the map as before (the first art alone).
import { createTileLook } from '../../../permutation-server/web/frontier/map/tilelook.mjs';

export const tileArtOff = (search = globalThis.location?.search ?? '') => { try { return new URLSearchParams(search).get('tileart') === 'off'; } catch { return false; } };

/** Start the looks (once): `set` is the painter's setter (map/sprites.mjs setTileLook, handed in by the page). Returns the look, or null when switched off. */
export function startTileLook({ search, set } = {}) {
  if (tileArtOff(search) || typeof set !== 'function') return null;
  const look = createTileLook();
  set(look);
  return look;
}
