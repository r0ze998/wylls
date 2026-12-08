// tile-props: on-tile props on the demo's map (web/frontier/map/tileprops-scatter.mjs; docs/frontier/TILE-PROPS.md).
// DECORATION ONLY: trees of several species, crystals, ruins, a fountain, camp fires, meadows … by the tile's hex and
// terrain alone — the same for every player, no reward, nothing to click, nothing of the world read or written but
// where the page's own pins stand (the flag castles, camps and travelers), so no prop stands under one.
// Loaded with the lazy chunk (pathfx-lazy.mjs): not part of the first-load script. No animation: the Effects and
// reduced-motion settings have nothing to stop here. `?tileprops=off` shows the map without them.
// The props follow tile-art's look of the land (its biomeAt(q, r), given to setTilePropsBiome when that work is in);
// until then every tile is 'temperate'. `?propsbiome=sand|snow|ash|mist` shows one biome's set everywhere (a preview
// for pictures and review: the ground is not recoloured by it).
import { setTileProps, setTilePropsBiome, setTilePropsBlocked } from '../../../permutation-server/web/frontier/map/tileprops.mjs';
import { TILE_BIOMES, TILE_PROPS, tilePropsFor } from '../../../permutation-server/web/frontier/map/tileprops-scatter.mjs';
import { WATER_PROPS, withWaterProps } from '../../../permutation-server/web/frontier/map/tilewater.mjs';
import { tileSwitchOff } from '../../../permutation-server/web/frontier/map/tileswitch.mjs';

const PICK_WITH_WATER = withWaterProps(tilePropsFor), ROSTER_WITH_WATER = Object.freeze({ ...TILE_PROPS, ...WATER_PROPS });

/** Every {p, q, tile} in a record (to a small depth): where the page's pins stand. */
export function pinTiles(rec, out = new Set(), depth = 0) {
  if (!rec || typeof rec !== 'object' || depth > 4) return out;
  if (Number.isInteger(rec.p) && Number.isInteger(rec.q) && Number.isInteger(rec.tile)) out.add(`${rec.p},${rec.q},${rec.tile}`);
  for (const v of Array.isArray(rec) ? rec : Object.values(rec)) if (v && typeof v === 'object') pinTiles(v, out, depth + 1);
  return out;
}

/** Start the props (not with ?tileprops=off). `invalidate` is the page's (fstate.mjs). Returns stop. */
export function startTileProps({ FS = null, invalidate = null, every = 2000 } = {}) {
  if (tileSwitchOff('tileprops')) return () => {};   // (tiles-all: map/tileswitch.mjs, also ?props=off / ?tiles=off)
  // (tile-water: its on-water props are props — the same picker, roster and rules; ?tilewater=off: tile-props' own alone)
  const water = !tileSwitchOff('tilewater');
  setTileProps(water ? PICK_WITH_WATER : tilePropsFor, { props: water ? ROSTER_WITH_WATER : TILE_PROPS, selected: () => (Number.isInteger(FS?.selected?.idx) && FS.selected.kind !== 'province' ? FS.selected : null) });   // (verify-pr609: a tap stores no kind)
  try { const b = new URLSearchParams(globalThis.location?.search ?? '').get('propsbiome'); if (b && TILE_BIOMES.includes(b)) setTilePropsBiome(() => b); } catch { /* no address */ }
  invalidate?.('map');
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      const pins = new Set();
      const g = live?.goal ? live.goal() : null;
      pinTiles(g?.goal?.castles ?? g?.castles, pins);
      pinTiles(g?.economy?.sites, pins); pinTiles(g?.exploration?.marker, pins);
      pinTiles(live?.camps ? live.camps() : null, pins);
      pinTiles(live?.travelers ? live.travelers() : null, pins);
      if (setTilePropsBlocked(pins)) invalidate?.('map');
    } catch { /* the world is not made yet: the next tick */ } finally { busy = false; }
  };
  const id = setInterval(tick, every);
  tick();
  return () => { clearInterval(id); setTileProps(null); setTilePropsBiome(null); setTilePropsBlocked([]); invalidate?.('map'); };
}
