// tiles-all (2026-12-08): ONE list of the tile work's switches, read in one way. VISUAL ONLY: every switch only
// removes decoration (the world record, the rules and every number are the same with any of them on or off).
//   ?tileart=off      tile-art: the ground's looks (six pictures a kind, the biomes)  — demo/src/tilelook-start.mjs
//   ?tileprops=off    tile-props: on-tile props (also ?props=off)                      — demo/src/tileprops-hud.mjs
//   ?edges=off        tile-edges: where kinds of land meet (also ?country=0)          — map/sprites.mjs EDGES_OFF
//   ?pathvariety=off  tile-paths: the win paths' variations                          — demo/src/pathtiles-hud.mjs
//   ?tilefx=off       tile-fx: ambient effects on tiles (also off with Effects off / reduced motion)
//   ?tilewater=off    tile-water: the water's looks, on-water props and effects (map/tilewater.mjs) — demo/src/tilewater-start.mjs
//   ?tilesea=off      demo-sea: the sea past the land's edge and the demo's river (map/tilesea.mjs) — demo/src/tilesea-start.mjs
//   ?bigbld=off       multitile-bld: the headline buildings over 2–3 hexes (map/bigbld.mjs; the one-hex art instead) — demo/src/bigbld-hud.mjs
//   ?tiles=off        all of the above at once (the map as on main before the tile work)
// A value of `off` or `0` switches off. No import: this file is in the first-load script (a few hundred bytes).
export const TILE_SWITCHES = Object.freeze(['tileart', 'tileprops', 'edges', 'pathvariety', 'tilefx', 'tilewater', 'tilesea', 'bigbld']);
const ALIASES = Object.freeze({ tileprops: ['props'] });

/** Is the tile switch `name` off in the address `search` (default: the page's)? `?tiles=off` turns every one off. */
export function tileSwitchOff(name, search = globalThis.location?.search ?? '') {
  let p;
  try { p = new URLSearchParams(search); } catch { return false; }
  const off = (k) => { const v = p.get(k); return v === 'off' || v === '0'; };
  return off('tiles') || off(name) || (ALIASES[name] ?? []).some(off);
}
