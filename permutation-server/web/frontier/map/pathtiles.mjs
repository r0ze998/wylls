// The win paths' tile art (WYL-16 path-tiles; docs/frontier/WYL16-PATHS.md): what stands on a tile because of science,
// the great work, exploration or diplomacy, drawn by the map's own sprite painter (map/sprites.mjs) from Blender renders
// in the tiles' pipeline (docs/frontier/art/paths/_src/paths3d.py → art/paths/@{0.5x,1x,2x}/<name>.webp).
//
// VISUAL ONLY. Nothing here reads or writes a rule, a number or the world: the art follows the goal record the page
// already has (the demo's `g`: economy sites/shares/caravans, the unexplored marker and its holder, the exploration legs,
// the council's sessions, aid caravans and truces, the science counts).
//
//   setPathLayer(name, list)   a path worker's own layer: [{p, q, tile, id, n?}] (id from PATH_ART; n a nation 0..5: the
//                              colour its banners wear). Replaces that layer.
//   pathTileState(p, q, tile)  → the art ids on that tile now (every layer), [] when none.
//   pathTilesFromGoal(g, mem)  → the default list for every path from the goal record (pure but for `mem`, the trail
//                                memory: where the caravans walked, kept between calls so their road stays marked).
//   pathTileChanges(a, b)      → [{p, q, tile, from, to}] the tiles whose art changed between two lists: the moment
//                                for an effect (a work rising a stage, a marker changing hands, a council choosing).
//                                (these two, and pathMemory, are in map/pathtiles-goal.mjs: lazy-pathfx)
//   pathTilesNow()             → {version, byTile, tintByTile} for the painter (version grows at every change: the model re-reads).
//   onPathTiles(fn)            → be told when the art changes (the page asks the map for a frame). Returns unsubscribe.
//
// Big art (a great work, the marker, a library, a council site) stands instead of the tile's own props, as a Relic Site
// does; small marks (a route mark, an aid cart, a survey stake, a peace banner) stand beside them. Art is never put on
// a village's tile (the village painter owns it). Where the map shows only chart (not surveyed) it stands too — the art
// is public (WYL-16 Q-PT-6; map/sprites.mjs) — and tile-paths' variation buildings there are drawn in the chart's sepia
// ink (map/pathink.mjs, Q-LPT-1 (b)). No animation, so the Effects / reduced-motion settings have nothing to stop here.
const NATIONS = 6;

/** Every art id: `{path, big}` — `big` art replaces the tile's props. Names are the sprite files' (art/paths/<size>/<id>.webp). */
export const PATH_ART = Object.freeze((() => {
  const out = {};
  for (let f = 0; f < NATIONS; f++) {
    out[`library_${f}`] = { path: 'science', big: true };
    for (let s = 0; s < 5; s++) out[`work_${s}_${f}`] = { path: 'economy', big: true };
    out[`route_${f}`] = { path: 'economy', big: false };
    out[`marker_${f}`] = { path: 'exploration', big: true };
    out[`survey_${f}`] = { path: 'exploration', big: false };
    out[`council_${f}`] = { path: 'diplomacy', big: true };
    out[`aid_${f}`] = { path: 'diplomacy', big: false };
  }
  out.marker_open = { path: 'exploration', big: true };
  out.council_open = { path: 'diplomacy', big: true };
  out.peace = { path: 'diplomacy', big: false };
  // (tile-paths: the paths' variations, map/pathtiles-variety.mjs — big props round a castle / work site / the marker)
  const V = { sci: 'science', eco: 'economy', exp: 'exploration', dip: 'diplomacy', war: 'conquest' };
  for (const id of 'sci_observatory sci_lab sci_crystal eco_farm eco_market eco_mine eco_caravanserai exp_outpost exp_ruins exp_lighthouse exp_landmark dip_embassy dip_council dip_monument dip_gate war_tower war_siege war_fort war_scorch sci_academy sci_telescope sci_orrery eco_harbour eco_bank eco_guild exp_camp exp_mapstone exp_beacon dip_treaty dip_festival dip_flags_0 dip_flags_1 dip_flags_2 dip_flags_3 dip_flags_4 dip_flags_5 war_banners war_ruined war_victory'.split(' ')) out[`v_${id}`] = { path: V[id.slice(0, 3)], big: true };
  for (const k of Object.keys(out)) Object.freeze(out[k]);
  return out;
})());

/** The great work's stage for a share 0..1 (and `done`): 0 staked out, 1–3 rising under scaffolding, 4 complete. */
export function workStage(share, done = false) {
  if (done) return 4;
  const s = Number(share) || 0;
  return s >= 0.66 ? 3 : s >= 0.33 ? 2 : s > 0 ? 1 : 0;
}

const keyOf = (p, q, tile) => `${p},${q},${tile}`;
const layers = new Map();
let byTile = new Map(), tintByTile = new Map(), version = 0;
const listeners = new Set();

function rebuild() {
  const next = new Map(), tint = new Map();
  for (const list of layers.values()) for (const e of list) {
    const k = keyOf(e.p, e.q, e.tile), ids = next.get(k);
    if (ids) { if (!ids.includes(e.id)) ids.push(e.id); } else next.set(k, [e.id]);
    if (e.n !== undefined) tint.set(k, e.n);
  }
  // big art first: the painter draws the first big id instead of the props, then the small marks
  for (const ids of next.values()) ids.sort((a, b) => (PATH_ART[b].big ? 1 : 0) - (PATH_ART[a].big ? 1 : 0));
  byTile = next; tintByTile = tint;
  version++;
  for (const fn of [...listeners]) { try { fn(version); } catch { /* a listener's own fault */ } }
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x.p === b[i].p && x.q === b[i].q && x.tile === b[i].tile && x.id === b[i].id && x.n === b[i].n);

/**
 * A path worker's own layer (`name`: 'science', 'economy', 'exploration', 'diplomacy', 'goal' …): `list` of
 * `{p, q, tile, id}`; entries with an unknown id or no tile are dropped. The same list again changes nothing (no
 * new version, no redraw). An empty list clears the layer.
 */
export function setPathLayer(name, list) {
  const clean = (Array.isArray(list) ? list : []).filter(e => e && PATH_ART[e.id] && Number.isInteger(e.p) && Number.isInteger(e.q) && Number.isInteger(e.tile))
    .map(e => (Number.isInteger(e.n) && e.n >= 0 && e.n < NATIONS ? { p: e.p, q: e.q, tile: e.tile, id: e.id, n: e.n } : { p: e.p, q: e.q, tile: e.tile, id: e.id }));
  const had = layers.get(name) ?? [];
  if (sameList(had, clean)) return false;
  if (clean.length) layers.set(name, clean); else layers.delete(name);
  rebuild();
  return true;
}

/** The art ids on tile (p, q, tile) now, big first. */
export function pathTileState(p, q, tile) { return byTile.get(keyOf(p, q, tile)) ?? []; }

/** For the painter: the version (grows at every change), the ids by "p,q,tile" and, where an entry named one (`n`), the
 *  nation whose colour that tile's banners wear (a conquest look: the castle's holder). */
export function pathTilesNow() { return { version, byTile, tintByTile }; }

/** Be told when the art changes: `fn(version)`. */
export function onPathTiles(fn) { if (typeof fn !== 'function') return () => {}; listeners.add(fn); return () => listeners.delete(fn); }

/** Tests: every layer goes. */
export function clearPathTiles() { if (!layers.size) return; layers.clear(); rebuild(); }

// (lazy-pathfx, Q-MQ66-6 (b): pathTileChanges, pathMemory and pathTilesFromGoal — the goal record's reader — are in
//  map/pathtiles-goal.mjs, so the walletless demo loads them with the path effects' chunk; the painter needs only this file)
