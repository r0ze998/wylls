// tiles-all (2026-12-08): ONE list of the tile work's switches, read in one way. VISUAL ONLY: every switch only
// removes decoration (the world record, the rules and every number are the same with any of them on or off).
//   ?tileart=off      tile-art: the ground's looks (six pictures a kind, the biomes)  — demo/src/tilelook-start.mjs
//   ?tileprops=off    tile-props: on-tile props (also ?props=off)                      — demo/src/tileprops-hud.mjs
//   ?edges=off        tile-edges: where kinds of land meet (also ?country=0)          — map/sprites.mjs EDGES_OFF
//   ?pathvariety=off  tile-paths: the win paths' variations                          — demo/src/pathtiles-hud.mjs
//   ?tilefx=off       tile-fx: ambient effects on tiles (also off with Effects off / reduced motion)
//   ?tilefields=off   tile-fields-biome: village fields and yards in their biome's look  — demo/src/tilelook-start.mjs
//   ?tilewater=off    tile-water: the water's looks, on-water props and effects (map/tilewater.mjs) — demo/src/tilewater-start.mjs
//   ?tilesea=off      demo-sea: the sea past the land's edge and the demo's river (map/tilesea.mjs) — demo/src/tilesea-start.mjs
//   ?tileweather=off  tile-weather: weather over the land — rain, snow, ash, sand, mist (map/tileweather.mjs; also off with Effects off)
//   ?bigbld=off       multitile-bld: the headline buildings over 2–3 hexes (map/bigbld.mjs; the one-hex art instead) — demo/src/bigbld-hud.mjs
//   ?tiles=off        all of the above at once (the map as on main before the tile work)
//   (?bldwork=off — the own buildings at work, map/bldwork.mjs — is read through tileSwitchOff('bldwork') too, so
//    ?tiles=off turns it off as well; it is not in TILE_SWITCHES: the walletless demo and the live page each start it)
// …and ONE switch the other way round, OFF unless asked for (new work behind a switch until the owner has looked, Q-VLF-1):
//   ?villagelife=on   village-life-fx: villagers, carts between own villages, hearth lights, market bustle (map/villagelife.mjs;
//                     also off with Effects off; ?tiles=off wins over it)
// A value of `off` or `0` switches off. No import: this file is in the first-load script (a few hundred bytes).
export const TILE_SWITCHES = Object.freeze(['tileart', 'tileprops', 'edges', 'pathvariety', 'tilefx', 'tilefields', 'tilewater', 'tilesea', 'tileweather', 'bigbld']);
const ALIASES = Object.freeze({ tileprops: ['props'] });

/** Is the tile switch `name` off in the address `search` (default: the page's)? `?tiles=off` turns every one off. */
export function tileSwitchOff(name, search = globalThis.location?.search ?? '') {
  let p;
  try { p = new URLSearchParams(search); } catch { return false; }
  const off = (k) => { const v = p.get(k); return v === 'off' || v === '0'; };
  return off('tiles') || off(name) || (ALIASES[name] ?? []).some(off);
}

/** Opt-in switches (OFF unless the address asks for them with `on` or `1`): village-life-fx only, for now. */
export const TILE_OPT_IN = Object.freeze(['villagelife']);
/** Is the opt-in switch `name` on in the address `search`? `?tiles=off` keeps it off. */
export function tileSwitchOn(name, search = globalThis.location?.search ?? '') {
  let p;
  try { p = new URLSearchParams(search); } catch { return false; }
  const v = p.get(name);
  return TILE_OPT_IN.includes(name) && (v === 'on' || v === '1') && !tileSwitchOff(name, search);
}
