// LOCAL PLAY, TEST-ONLY — the UNEXPLORED MARKER in a local (chain) world, judged OFF CHAIN by the launcher's world-goals
// judge (local-play-world-goals.mjs) with `--unexplored-marker local-v1` (play-local.sh `--unexplored-marker`). DEFAULT OFF:
// without the flag nothing here runs and the judge's answer and state file are exactly main's.
//
// Owner decision: Q-RECS-1 (1) and (3) as recommended (r0ze 2026-12-04 09:02 "all remaining = recommended"; question
// inbox/2026-12-02-1300-recs-res2-mcp2-questions.md): "the flag keeps' own scale (hold 144 turns, 100 troops, a rim
// province with no village and no flag keep), TEST flags to shorten, as `--flag-keeps-hold`"; ⑬ external residents
// only watch and warn. Part (2) (the great work's site and cost) waits until this marker is live.
//
// The SAME rules as the walletless demo (permutation-gateway/screens/demoexplore.mjs, #386, unchanged): ONE marker is
// posted; a host of at least `minTroops` of one nation standing on the marker tile with no host of another nation there
// plants the nation's claim; held `holdBells` turns in a row it is FOUNDED (the nation achieves the exploration goal);
// leaving it or losing it resets the count; nations at the same bell tie. The hold itself is demoexplore.mjs `judge`,
// imported, not copied. What differs is only the world it reads:
//
//   the numbers   holdBells = the flag keeps' hold (144 turns = 24 hours of the chain clock; the launcher's TEST flag
//                 `--flag-keeps-hold <bells>` shortens both), minTroops 100 (the demo's and the flag keeps' capture
//                 scale). (The demo: 65 turns on its two-ring map.)
//   the place     the RIM: the outermost ring the world has opened (the Frontier's ring count − 1). A province there
//                 with no site in use (no village, no Free City, no outpost) whose keep is not a flag keep of the
//                 posted round. Among those, the demo's own order (rankMarkers): first the one whose distance from the
//                 nearest village is nearest ONE LONG MARCH (the demo's walkSteps, 24 tiles: a march is at most 32 —
//                 a marker farther than that would need legs; live run 12-04 with "farthest first" posted it 49 tiles
//                 away), then the design's rule for a map with no centre (design 01 §4.4): the nations' distances
//                 (each from its nearest village) differ the least; then the farther from every village; then
//                 sha256(seed ‖ "wylls-unexplored-marker" ‖ p ‖ q) (the Season's drand-derived genesis seed, as the
//                 flag keeps' draw). Distances are hex distances (the demo uses the passable walk from the player's
//                 village; a local world has many players, so the straight distance stands in for it). The tile: a passable tile of the province that
//                 is neither its keep tile nor a site tile, nearest the province's centre, then the lower index.
//                 Posted at the first reading that shows a village (the demo posts with the player's first village).
//                 Its place is public (the demo shows it through the fog).
//   the hosts     read from the marker's Province account: entries in the roster state (1) on the marker tile, troops
//                 in milli-troops → whole troops, settlers (unit 7, civilians) left out.
//   the clock     a hold counts RESOLVED bells only: the marker province's resolved_next − 1 (the chain's own cursor,
//                 as the devnet judge's Q-PTWG-7 (a)); the judge samples every 3 s, so a hold that broke and came back
//                 between two samples is not seen (written down, not hidden).
//   after         founded once: the achievement is recorded (no money, no chain effect, no new marker — a second
//                 marker after a founding is not decided: OPEN QUESTION Q-RECS1M-2).
//
// PURE except nothing: no clock, no network, no key. KEY-FREE.
import { createHash } from 'node:crypto';
import { createExploration, judge as demoJudge, heldOf, DEMO_EXPLORATION } from '../../screens/demoexplore.mjs';
import { hexDistance, tileHex, TILE_OFFSETS, PROVINCE_TILES } from '../../../permutation-server/web/frontier/fgeo.mjs';

export const MARKER_RULESET = 'unexplored-marker-local-v1';
/** The launcher's option word: `--unexplored-marker local-v1`. */
export const MARKER_MODE = 'local-v1';
export const MARKER_NATIONS = 6;
/** 144 bells of 10 minutes = 24 hours (the flag keeps' hold). */
export const MARKER_BELLS_PER_DAY = 144;
/** The local numbers (Q-RECS-1 (1) as recommended). `holdBells` follows the launcher's `--flag-keeps-hold` (TEST). */
export const LOCAL_MARKER_DEFAULTS = Object.freeze({ holdBells: MARKER_BELLS_PER_DAY, minTroops: 100 });
/** Province entry states (frontier-abi entry.rs): 1 = roster (standing in the province). */
export const ENTRY_ROSTER = 1;
/** Unit 7 = Settler (frontier-abi entry.rs UNITS): a civilian, never a host that holds ground. */
export const UNIT_SETTLER = 7;
export const MILLI = 1000;
/** One long march from the nearest village, in tiles: the demo's own walkSteps (a march is at most 32 steps). */
export const MARKER_WALK_STEPS = DEMO_EXPLORATION.walkSteps;

const isNation = n => Number.isInteger(n) && n >= 0 && n < MARKER_NATIONS;
const u32le = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const i32le = n => { const b = Buffer.alloc(4); b.writeInt32LE(n | 0); return b; };
const ringOf = (p, q) => (Math.abs(p) + Math.abs(q) + Math.abs(p + q)) / 2;
const centreDist = t => { const o = TILE_OFFSETS[t]; return o ? hexDistance(0, 0, o.q, o.r) : Infinity; };

/** The marker rules of a world: the defaults with the flag keeps' (TEST) hold. */
export const markerRulesOf = (flagRules = null) => Object.freeze({ ...LOCAL_MARKER_DEFAULTS, ...(Number.isInteger(flagRules?.holdBells) && flagRules.holdBells > 0 ? { holdBells: flagRules.holdBells } : {}) });

/** The draw order of a rim province: sha256(seed ‖ domain ‖ p ‖ q), hex. */
export const markerRank = (seedHex, p, q) => createHash('sha256').update(Buffer.concat([Buffer.from(seedHex, 'hex'), Buffer.from('wylls-unexplored-marker'), i32le(p), i32le(q)])).digest('hex');

/**
 * The facts of one decoded Province account the marker needs → `{p, q, ring, resolvedNext, keepTile, sites: [{tile,
 * state, faction}], passable: [tile…], entries: [{tile, state, faction, unit, troops (milli)}]}`.
 */
export function provinceFacts(province) {
  const mask = BigInt(province.PASSABLE_MASK ?? 0);
  const passable = [];
  for (let t = 0; t < PROVINCE_TILES; t++) if ((mask >> BigInt(t)) & 1n) passable.push(t);
  const count = Math.min(Number(province.SITE_COUNT ?? 0), 12);
  const siteTiles = Array.from(province.SITES ?? []).map(Number);
  const sites = [];
  for (let i = 0; i < count; i++) { const m = province.SITE_MIRROR?.[i] ?? {}; sites.push({ tile: siteTiles[i], state: Number(m.STATE ?? 0), faction: Number(m.FACTION ?? 255) }); }
  const k = province.KEEP?.[0];
  return {
    p: Number(province.P), q: Number(province.Q), ring: Number(province.RING), resolvedNext: Number(province.RESOLVED_NEXT),
    keepTile: k && Number(k.TILE) !== 0xff ? Number(k.TILE) : null, sites, passable,
    entries: (province.ENTRIES ?? []).filter(e => Number(e.STATE) !== 0).map(e => ({ tile: Number(e.TILE), state: Number(e.STATE), faction: Number(e.FACTION), unit: Number(e.UNIT), troops: Number(e.TROOPS) })),
  };
}

/** Every village of the world (a site in the Holding state, 1, of a nation): `[{nation, p, q, hex}]`. */
export function villagesOf(facts) {
  const out = [];
  for (const f of facts) for (const s of f.sites) if (s.state === 1 && isNation(s.faction)) { const hex = tileHex(f.p, f.q, s.tile); if (hex) out.push({ nation: s.faction, p: f.p, q: f.q, hex }); }
  return out;
}

/** The marker tile of a province: passable, not the keep tile, not a site tile; nearest the centre, then the lower index. Null if none. */
export function markerTileOf(f) {
  const taken = new Set([f.keepTile, ...f.sites.map(s => s.tile)].filter(t => Number.isInteger(t)));
  const free = f.passable.filter(t => !taken.has(t)).sort((a, b) => centreDist(a) - centreDist(b) || a - b);
  return free.length ? free[0] : null;
}

/**
 * Choose the marker (pure): `facts` = provinceFacts of every open Province, `rings` = the world's opened ring count,
 * `flags` = the posted flag keeps `[{p, q}]`, `seed` = hex. → `{p, q, tile, hex, ring, spread, distances, rank}` or null
 * (no village yet, or no rim province qualifies).
 */
export function chooseLocalMarker({ facts, rings, flags = [], seed }) {
  const rim = rings - 1;
  const villages = villagesOf(facts);
  if (!villages.length || rim < 0) return null;
  const flagKeys = new Set(flags.map(f => `${f.p},${f.q}`));
  const nations = [...new Set(villages.map(v => v.nation))].sort((a, b) => a - b);
  const out = [];
  for (const f of facts) {
    if (ringOf(f.p, f.q) !== rim || flagKeys.has(`${f.p},${f.q}`) || f.sites.some(s => s.state !== 0)) continue;
    const tile = markerTileOf(f);
    if (tile === null) continue;
    const hex = tileHex(f.p, f.q, tile);
    const d = nations.map(n => Math.min(...villages.filter(v => v.nation === n).map(v => hexDistance(v.hex.q, v.hex.r, hex.q, hex.r))));
    out.push({ p: f.p, q: f.q, tile, hex, ring: rim, spread: Math.max(...d) - Math.min(...d), near: Math.min(...d), distances: Object.fromEntries(nations.map((n, i) => [n, d[i]])), rank: markerRank(seed, f.p, f.q) });
  }
  const walk = x => Math.abs(x.near - MARKER_WALK_STEPS);
  out.sort((a, b) => walk(a) - walk(b) || a.spread - b.spread || b.near - a.near || (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0));
  if (!out.length) return null;
  const { near, ...m } = out[0];
  return m;
}

/** The hosts standing on the marker tile: `[{nation, troops}]` (whole troops; roster entries only; settlers left out). */
export function standingOn(f, tile) {
  return f.entries.filter(e => e.state === ENTRY_ROSTER && e.tile === tile && e.unit !== UNIT_SETTLER && isNation(e.faction) && e.troops > 0)
    .map(e => ({ nation: e.faction, troops: Math.floor(e.troops / MILLI) }));
}

/** The state of a marker that stands at `posted` (its place, and the turn and the numbers of its posting) and that nobody was judged at yet. */
export function markerAt(posted) {
  const { p, q, tile, hex, postedBell, holdBells, minTroops } = posted;
  return { posted, ex: { ...createExploration({ holdBells, minTroops }, { p, q, tile, hex }), start: postedBell }, history: [], judgedBell: null };
}

/**
 * One step of the marker judge over its kept state `st` (null at first) and a reading `r` = `{facts, rings, flags, seed,
 * postedBell}`: posts the marker at the first reading with a village, then judges each RESOLVED bell of the marker
 * province with demoexplore.mjs `judge`. → `{state, founded: null | {bell, nations, marker}}` (`founded` only on the
 * step that founds it). `state` is plain JSON (kept in world-goals.json).
 */
export function markerStep(st, r, rules = LOCAL_MARKER_DEFAULTS) {
  let state = st ?? { posted: null, ex: null, history: [] };
  if (!state.posted) {
    const m = chooseLocalMarker(r);
    if (!m) return { state, founded: null };
    state = markerAt({ ruleset: MARKER_RULESET, postedBell: r.postedBell, holdBells: rules.holdBells, minTroops: rules.minTroops, ...m });
  }
  if (state.ex.reach) return { state, founded: null };
  const f = r.facts.find(x => x.p === state.posted.p && x.q === state.posted.q);
  const bell = f ? f.resolvedNext - 1 : null;
  if (!f || !Number.isInteger(bell) || bell < state.posted.postedBell || (state.judgedBell !== null && bell <= state.judgedBell)) return { state, founded: null };
  // (a posted marker is judged by ITS posting's numbers, as a posted flag-keeps round — a restart with other TEST flags changes nothing posted)
  const ex = { ...state.ex, rules: { ...state.ex.rules, holdBells: state.posted.holdBells, minTroops: state.posted.minTroops }, nations: state.ex.nations.map(n => ({ ...n })), log: [...state.ex.log] };
  demoJudge(ex, bell, standingOn(f, state.posted.tile));
  const founded = ex.reach ? { bell: ex.reach.bell, nations: [...ex.reach.nations], marker: { p: state.posted.p, q: state.posted.q, tile: state.posted.tile } } : null;
  return { state: { ...state, ex, judgedBell: bell, history: founded ? [...state.history, founded] : state.history }, founded };
}

/** What the judge's answer says of the marker (public: the posting, who holds it, for how long, the founding). */
export function markerAnswerOf(st) {
  if (!st?.posted) return { posted: null, why: 'no village yet, or no rim province with no village and no flag keep' };
  const ex = st.ex, b = st.judgedBell ?? st.posted.postedBell;
  return {
    ruleset: MARKER_RULESET, posted: { ...st.posted, hex: { ...st.posted.hex }, distances: { ...st.posted.distances } },
    judgedBell: st.judgedBell, holder: ex.holder, since: ex.since, held: heldOf(ex, b),
    left: ex.holder === null || ex.reach ? null : Math.max(0, st.posted.holdBells - heldOf(ex, b)),
    founded: ex.reach ? { bell: ex.reach.bell, nations: [...ex.reach.nations] } : null,
    nations: ex.nations.map((n, i) => ({ nation: i, ...n })), recent: ex.log.slice(-6).map(x => ({ ...x })),
  };
}
