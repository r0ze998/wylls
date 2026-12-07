// The win paths' tile art (WYL-16 path-tiles; docs/frontier/WYL16-PATHS.md): what stands on a tile because of science,
// the great work, exploration or diplomacy, drawn by the map's own sprite painter (map/sprites.mjs) from Blender renders
// in the tiles' pipeline (docs/frontier/art/paths/_src/paths3d.py → art/paths/@{0.5x,1x,2x}/<name>.webp).
//
// VISUAL ONLY. Nothing here reads or writes a rule, a number or the world: the art follows the goal record the page
// already has (the demo's `g`: economy sites/shares/caravans, the unexplored marker and its holder, the exploration legs,
// the council's sessions, aid caravans and truces, the science counts).
//
//   setPathLayer(name, list)   a path worker's own layer: [{p, q, tile, id}] (id from PATH_ART). Replaces that layer.
//   pathTileState(p, q, tile)  → the art ids on that tile now (every layer), [] when none.
//   pathTilesFromGoal(g, mem)  → the default list for every path from the goal record (pure but for `mem`, the trail
//                                memory: where the caravans walked, kept between calls so their road stays marked).
//   pathTileChanges(a, b)      → [{p, q, tile, from, to}] the tiles whose art changed between two lists: the moment
//                                for an effect (a work rising a stage, a marker changing hands, a council choosing).
//   pathTilesNow()             → {version, byTile} for the painter (version grows at every change: the model re-reads).
//   onPathTiles(fn)            → be told when the art changes (the page asks the map for a frame). Returns unsubscribe.
//
// Big art (a great work, the marker, a library, a council site) stands instead of the tile's own props, as a Relic Site
// does; small marks (a route mark, an aid cart, a survey stake, a peace banner) stand beside them. Art is never put on
// a village's tile (the village painter owns it) and is not drawn where the map shows only chart (not surveyed): the
// survey hides it as it hides a camp. No animation, so the Effects / reduced-motion settings have nothing to stop here.
import { DIRECTIONS, locate, tileHex } from '../fgeo.mjs';

const NATIONS = 6;
const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;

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
let byTile = new Map(), version = 0;
const listeners = new Set();

function rebuild() {
  const next = new Map();
  for (const list of layers.values()) for (const e of list) {
    const k = keyOf(e.p, e.q, e.tile), ids = next.get(k);
    if (ids) { if (!ids.includes(e.id)) ids.push(e.id); } else next.set(k, [e.id]);
  }
  // big art first: the painter draws the first big id instead of the props, then the small marks
  for (const ids of next.values()) ids.sort((a, b) => (PATH_ART[b].big ? 1 : 0) - (PATH_ART[a].big ? 1 : 0));
  byTile = next;
  version++;
  for (const fn of [...listeners]) { try { fn(version); } catch { /* a listener's own fault */ } }
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x.p === b[i].p && x.q === b[i].q && x.tile === b[i].tile && x.id === b[i].id);

/**
 * A path worker's own layer (`name`: 'science', 'economy', 'exploration', 'diplomacy', 'goal' …): `list` of
 * `{p, q, tile, id}`; entries with an unknown id or no tile are dropped. The same list again changes nothing (no
 * new version, no redraw). An empty list clears the layer.
 */
export function setPathLayer(name, list) {
  const clean = (Array.isArray(list) ? list : []).filter(e => e && PATH_ART[e.id] && Number.isInteger(e.p) && Number.isInteger(e.q) && Number.isInteger(e.tile))
    .map(e => ({ p: e.p, q: e.q, tile: e.tile, id: e.id }));
  const had = layers.get(name) ?? [];
  if (sameList(had, clean)) return false;
  if (clean.length) layers.set(name, clean); else layers.delete(name);
  rebuild();
  return true;
}

/** The art ids on tile (p, q, tile) now, big first. */
export function pathTileState(p, q, tile) { return byTile.get(keyOf(p, q, tile)) ?? []; }

/** For the painter: the version (grows at every change) and the ids by "p,q,tile". */
export function pathTilesNow() { return { version, byTile }; }

/** Be told when the art changes: `fn(version)`. */
export function onPathTiles(fn) { if (typeof fn !== 'function') return () => {}; listeners.add(fn); return () => listeners.delete(fn); }

/** Tests: every layer goes. */
export function clearPathTiles() { if (!layers.size) return; layers.clear(); rebuild(); }

/**
 * The tiles whose art differs between two lists `a` → `b` (each `[{p, q, tile, id}]`): `[{p, q, tile, from, to}]`,
 * `from` / `to` the sorted id lists ([] when none). Pure. The path workers' effects play on these (a stage up, a new holder).
 */
export function pathTileChanges(a, b) {
  const group = list => { const m = new Map(); for (const e of list ?? []) { const k = keyOf(e.p, e.q, e.tile); if (!m.has(k)) m.set(k, { p: e.p, q: e.q, tile: e.tile, ids: [] }); m.get(k).ids.push(e.id); } return m; };
  const A = group(a), B = group(b), out = [];
  for (const k of new Set([...A.keys(), ...B.keys()])) {
    const x = A.get(k), y = B.get(k), from = (x?.ids ?? []).slice().sort(), to = (y?.ids ?? []).slice().sort();
    if (from.length === to.length && from.every((id, i) => id === to[i])) continue;
    const at = x ?? y;
    out.push({ p: at.p, q: at.q, tile: at.tile, from, to });
  }
  return out;
}

// ------------------------------------------------------------------ the default art from the goal record

/** A fresh trail memory for pathTilesFromGoal (where each caravan has walked, by caravan id). */
export function pathMemory() { return { eco: new Map(), aid: new Map() }; }

const TRAIL_MAX = 24;
function remember(trails, id, at, live) {
  if (!at) return;
  const k = keyOf(at.p, at.q, at.tile), t = trails.get(id) ?? [];
  if (t.at(-1) !== k) { t.push(k); if (t.length > TRAIL_MAX) t.shift(); }
  trails.set(id, t);
  live.add(id);
}

const hexTile = h => { if (!h || !Number.isFinite(h.q) || !Number.isFinite(h.r)) return null; const l = locate(h.q, h.r); return { p: l.p, q: l.q, tile: l.idx }; };
const tileOf = x => (x && Number.isInteger(x.p) && Number.isInteger(x.q) && Number.isInteger(x.tile) ? { p: x.p, q: x.q, tile: x.tile } : null);
const parse = k => { const [p, q, tile] = k.split(',').map(Number); return { p, q, tile }; };

/**
 * The art every path puts on the map now, from goal record `g` (the demo's `/h/goal` record): `[{p, q, tile, id}]`.
 *   science      a library beside each nation's flag castle once it has learned a tech
 *   economy      each nation's great-work site at its stage (workStage), a route mark on the tiles its caravans walked
 *   exploration  the unexplored marker (open, or its holder's banner and camp), survey stakes on the player's legs to it
 *   diplomacy    the council site beside the last chosen nation's castle, aid carts on the aid caravans' road, a peace
 *                banner midway between the two castles of every truce
 * `mem` (pathMemory()) keeps the caravans' trails between calls; without it only the caravans' tiles now are marked.
 * Tiles in `avoid` ("p,q,tile" strings: the villages, the castles) get no art; neither does a tile already holding big art.
 * `buildable(t)` (optional, `{p, q, tile}` → boolean: the page's terrain, not water or mountain) is asked for the art the
 * feed places itself (a library, the council site, a peace banner); the world's own places (sites, marker) are kept.
 */
export function pathTilesFromGoal(g, mem = null, { avoid = null, buildable = null } = {}) {
  if (!g || typeof g !== 'object') return [];
  const out = [], big = new Set(), small = new Set();
  const blocked = new Set(avoid ?? []);
  const castles = Array.isArray(g.goal?.castles) ? g.goal.castles : Array.isArray(g.castles) ? g.castles : [];
  for (const c of castles) { const t = tileOf(c); if (t) blocked.add(keyOf(t.p, t.q, t.tile)); }
  const put = (t, id) => {
    if (!t || !PATH_ART[id]) return false;
    const k = keyOf(t.p, t.q, t.tile);
    if (blocked.has(k)) return false;
    if (PATH_ART[id].big) { if (big.has(k)) return false; big.add(k); } else { if (small.has(`${k}|${id}`)) return false; small.add(`${k}|${id}`); }
    out.push({ p: t.p, q: t.q, tile: t.tile, id });
    return true;
  };
  // the economy's sites are placed by the world: they go first so that nothing is put beside a castle on top of one
  const e = g.economy;
  if (e && Array.isArray(e.sites)) for (const s of e.sites) if (isNation(s.nation)) put(tileOf(s), `work_${workStage(s.share, s.done !== null && s.done !== undefined)}_${s.nation}`);
  const x = g.exploration;
  const marker = tileOf(x?.marker);
  if (marker) put(marker, isNation(x.holder) ? `marker_${x.holder}` : 'marker_open');
  const okLand = t => { try { return typeof buildable !== 'function' || buildable(t) !== false; } catch { return true; } };
  // a free tile beside a nation's castle (the six neighbours in a fixed order, skipping what is taken)
  const castleOf = n => castles.find(c => c.nation === n) ?? null;
  const beside = (n, start) => {
    const c = castleOf(n), h = c ? tileHex(c.p, c.q, c.tile) : null;
    if (!h) return null;
    for (let i = 0; i < 6; i++) {
      const [dq, dr] = DIRECTIONS[(start + i) % 6], t = hexTile({ q: h.q + dq, r: h.r + dr }), k = keyOf(t.p, t.q, t.tile);
      if (!blocked.has(k) && !big.has(k) && okLand(t)) return t;
    }
    return null;
  };
  const s = g.science;
  if (s && Array.isArray(s.known)) for (let n = 0; n < NATIONS; n++) if ((s.known[n] ?? 0) > 0) put(beside(n, 0), `library_${n}`);
  const d = g.diplomacy;
  if (d) {
    const last = Array.isArray(d.sessions) ? d.sessions.at(-1) : null;
    if (last && isNation(last.chosen)) put(beside(last.chosen, 3), `council_${last.chosen}`);
  }
  // the small marks: survey stakes, caravan trails, peace banners
  // (a stake only where no big art stands: the last leg is the marker's own tile)
  if (x && isNation(g.player) && Array.isArray(x.legs)) for (const l of x.legs) { const t = tileOf(l); if (t && !big.has(keyOf(t.p, t.q, t.tile))) put(t, `survey_${g.player}`); }
  const trailMarks = (trails, list, idOf, atOf, kind) => {
    const live = new Set();
    for (const c of list) remember(trails, c.id, atOf(c), live);
    for (const id of [...trails.keys()]) if (!live.has(id)) trails.delete(id);
    for (const c of list) for (const k of trails.get(c.id) ?? []) put(parse(k), `${kind}_${idOf(c)}`);
  };
  const ecoCars = (e?.caravans ?? []).filter(c => isNation(c.nation));
  const aidCars = (d?.caravans ?? []).filter(c => isNation(c.from));
  if (mem) {
    trailMarks(mem.eco, ecoCars, c => c.nation, c => hexTile(c.hex), 'route');
    trailMarks(mem.aid, aidCars, c => c.from, c => tileOf(c.at), 'aid');
  } else {
    for (const c of ecoCars) put(hexTile(c.hex), `route_${c.nation}`);
    for (const c of aidCars) put(tileOf(c.at), `aid_${c.from}`);
  }
  for (const t of d?.truces ?? []) {
    const a = castleOf(t.a), b = castleOf(t.b);
    if (!a || !b) continue;
    const ha = tileHex(a.p, a.q, a.tile), hb = tileHex(b.p, b.q, b.tile);
    const mid = { q: Math.round((ha.q + hb.q) / 2), r: Math.round((ha.r + hb.r) / 2) };
    // (the midpoint, else the first land tile round it)
    const spots = [mid, ...DIRECTIONS.map(([dq, dr]) => ({ q: mid.q + dq, r: mid.r + dr }))].map(hexTile);
    put(spots.find(okLand) ?? spots[0], 'peace');
  }
  return out;
}
