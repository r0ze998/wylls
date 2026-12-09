// The living map under the fog of war (permutation-server/web/frontier/map/fog.mjs: a local test world, a devnet play
// page). Two things are held here, and they are two different things:
//
//   THE STOP   on a page under the fog the living map is NOT put on the map, whatever the address says (living/
//              facts.mjs LIVING_UNDER_FOG is off; living/index.mjs holdOff, heldWhy): the map is untouched and the
//              page is asked again once a second. A page learns what it is only with its first read of the season,
//              so the living map is held off EVERY page until that page knows its world, and off a page whose
//              address asks for local play from the start. A living map that is on when its page turns out to be
//              such a page takes itself off — and from the very picture in which the page says so (the first
//              picture, whichever it is, with no reader asked before it) it draws nothing of its cast, its readers
//              say nothing, its pieces are off the effects engine and its timers tell nothing — and from the moment
//              the page says so, before any picture, the recruits of an order of this browser's own to train are
//              the page's stage's again (fx/stage.mjs recruitsElsewhere, unit 6).
//   THE RULES  what the living map's facts and pictures would tell under the fog if it were put on (`fogTrial`, which
//              only this file says): of every kind of actor the cast has, nothing the viewer does not see is in the
//              cast, in what the page's readers say (`cast`, `evidence`, `drawn`, `moments`), in what the engine is
//              asked to say and add, or in the calls made on the canvases — read by comparing a world that HAS the
//              things out of sight with the same world WITHOUT them: under the fog the two give the same, call for
//              call. That this says something is held beside it: what IS in sight and the viewer's own are there
//              under the fog, and without the fog the very same records give more.
//
// The survey and the fog are the page's own: map/survey.mjs buildSurvey with the anchors of a village and a host,
// map/fog.mjs createFogger with the page's raw records — as app.mjs surveyNow and fogUpdate make them. What the map's
// model carries is made as app.mjs makes it (`look`, below, says which lines it stands in for).
//
// Beside them, one page with neither the fog nor a viewer: the watch page (spectate.html). The living map is put on
// there, and sees what the page's survey there says — the open one, every open tile —: every record of the world,
// and still no road of another's march.
//
// The world of these tests (the turn is 40; `TILES` says which tiles are in sight):
//   S (1, 0)    the viewer's village (nation 0) on tile 30, a village of nation 2 on tile 3: all of it in sight
//   E (2, −1)   in sight only round a host of the viewer's own ("the scout", tile 30) while it stands there; a
//               village of nation 4 on tile 50, never in sight
//   N (2, 0)    eleven tiles in sight (0–10), its keep among them
//   W (1, 1)    eleven tiles in sight, its keep (tile 50) not
//   U (3, −1)   never seen: a village of nation 3, hosts, a keep
//   Q (0, 0)    eleven tiles in sight; the page holds no record of this Province
//
// NOT held here:
//   - anything of a real page under the fog: no page was opened (the living map has never been LOOKED AT under the
//     fog — which is why the stop is on). The map's own painters, its tiles' levels, its keeps' book, the wide land,
//     the tiles players own (territory) are not run here; the living map reads none of the last two.
//   - the viewer's own workshop: it is read from the viewer's own Holding by code that has no branch for the fog
//     (web-frontier-living-workshop.test.mjs holds it). Of the viewer's own building one case is here (the stop:
//     its "done" is not told after the living map is shut); the pictures of the two-worlds comparison have neither.
//   - what the engine's pieces draw over the board (the top layer): which pieces are added, and what is said, is read.
//   - a fog whose own survey and the map's survey differ for longer than a frame (one test sets them apart by hand).
//   - the fog's coarser copies of a Province whose terrain the page has not loaded (map/fog.mjs fogProvince without
//     `sites`): every Province of this world has its terrain.
//   - which arrives first when a real page opens — the living map's modules or the season —, and what is seen
//     meanwhile: the hold is tried on a page state made by hand.
// (This file runs the page's own modules. Run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-fog.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BELL_SECS } from '../../permutation-server/web/frontier/clock.mjs';
import { hostId, hostParts } from '../../permutation-server/web/frontier/faddr.mjs';
import { fastestPath, pack, stepSecsOf } from '../../permutation-server/web/frontier/fcaravan.mjs';
import { locate, ringOf, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { emit as busEmit, on as busOn } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { TOLL_CLEAR, recruitsElsewhere } from '../../permutation-server/web/frontier/fx/stage.mjs';
import { chartIsBlank, setBlankChart } from '../../permutation-server/web/frontier/map/chart.mjs';
import { DEVNET_FOG, LOCAL_FOG, createFogger, fogActive } from '../../permutation-server/web/frontier/map/fog.mjs';
import { createLabelPass } from '../../permutation-server/web/frontier/map/labelpass.mjs';
import { placePoint } from '../../permutation-server/web/frontier/map/opening.mjs';
import { anchorsOf, buildSurvey, createSurveyor } from '../../permutation-server/web/frontier/map/survey.mjs';
import { TILT, tiltGeo } from '../../permutation-server/web/frontier/map/tilt.mjs';
import { surveyInput } from '../../permutation-server/web/frontier/map/viewer.mjs';
import { departuresAt } from '../../permutation-server/web/frontier/people/scene.mjs';
import { castOf, newOpenings } from '../../permutation-server/web/frontier/living/actors.mjs';
import { turnsOnRoad } from '../../permutation-server/web/frontier/living/carts.mjs';
import { LIVING_UNDER_FOG, asksLocalPlay, fogBars, fogOf, loopbackHost, readFacts, worldKnown } from '../../permutation-server/web/frontier/living/facts.mjs';
import { HELD_EVERY_MS, HELD_WORLD_MS, LATE_S, LEAD_S, PIECES_MAX, heldWhy, startLiving } from '../../permutation-server/web/frontier/living/index.mjs';
import { OPENING } from '../../permutation-server/web/frontier/living/moments.mjs';
import { createTraces } from '../../permutation-server/web/frontier/living/traces.mjs';

const TURN = 40, NOW = TURN * BELL_SECS + 100;
const S = Object.freeze({ p: 1, q: 0 }), E = Object.freeze({ p: 2, q: -1 }), N = Object.freeze({ p: 2, q: 0 }), W = Object.freeze({ p: 1, q: 1 }), U = Object.freeze({ p: 3, q: -1 }), Q = Object.freeze({ p: 0, q: 0 });
const at = (prov, tile) => ({ p: prov.p, q: prov.q, tile });
const keyOf = prov => `${prov.p},${prov.q}`;
/** The tile of each of a Province's twelve sites — the same in every Province of this world: site 0 on tile 3, site 1 on 50, site 2 on 30, site 4 on 45. */
const LAYOUT = Object.freeze([3, 50, 30, 12, 45, 20, 8, 55, 36, 26, 58, 41]);
/** The viewer's village, and where a host of the viewer's own stands while it scouts. */
const MINE = Object.freeze({ ...S, site: 2, tile: 30, tier: 3 }), SCOUT = Object.freeze({ ...E, tile: 30 }), SCOUT_ID = '909';
/** Nation 2's village in sight (S, site 0), nation 3's never seen (U, site 0), nation 4's on a tile never in sight (E, site 1). */
const THEIRS = Object.freeze({ ...S, site: 0 }), STRANGE = Object.freeze({ ...U, site: 0 }), BEYOND = Object.freeze({ ...E, site: 1 });
const idOf = (home, seq) => hostId({ p: home.p, q: home.q, site: home.site, gen: 0, seq }).toString();
/** The marches of the public log these tests read (each a host of a village): see `fill`. */
const A1 = idOf(THEIRS, 7), A2 = idOf(THEIRS, 8), A3 = idOf(THEIRS, 9), A4 = idOf(THEIRS, 10), A5 = idOf(THEIRS, 12), B1 = idOf(STRANGE, 7), B2 = idOf(STRANGE, 8), B3 = idOf(STRANGE, 11);
const ALL = ((1n << 61n) - 1n).toString();
/** S's public relations (map/relation.mjs: bit a·8+b set, nations a and b at peace there): the viewer's nation (0) and nation 2 — so that from afar host 31 carries an ally's mark, and host 51, in E, a foe's. */
const S_PEACE = (1n << 2n) | (1n << 16n);

const depart = (host, from, departBell, arriveBell, mass = 900000) => ({ record: { name: 'DEPART', host_id: host, origin_p: from.p, origin_q: from.q, origin_tile: from.tile, dep_mass: mass, depart_bell: departBell, arrive_bell: arriveBell } });
const reveal = (host, to, arrive) => ({ record: { name: 'REVEAL', host_id: host, arrive, p: to.p, q: to.q, tile: to.tile } });
const train = (seq, village, n = 100) => ({ seq, record: { name: 'TRAIN', p: village.p, q: village.q, site: village.site, unit: 0, n, done_at: NOW - 10 } });
const entry = (id, tile, faction) => ({ id, state: 1, tile, faction, unit: 0, troops: 400000, staminaValue: 90, fromBell: 0 });
/** A ring's record of a Province, as the page reads it: who holds its keep (`control`: left out where nobody is said to), the keep's tile, and its villages (`{site: nation}`). */
const rec = (prov, { control, keepTile = null, villages = {} } = {}) => ({ p: prov.p, q: prov.q, sites: Array.from({ length: 12 }, (_, j) => (j in villages ? 1 : 0)), owners: Array.from({ length: 12 }, (_, j) => villages[j] ?? 255),
  occupiers: Array(12).fill(255), siteKinds: Array(12).fill(1), siegeStates: Array(12).fill(0), immune: Array(12).fill(false), hosts: Array(7).fill(0), clash: false, keepTile, keepTroops: keepTile === null ? 0 : 300,
  ...(control === undefined ? {} : { control }) });

/**
 * A page's records and the model its map draws from. `fog`: 'view' — a local test world whose viewer has a village
 * (the fog has a view) —, 'blind' — such a world before the viewer's first village (no vision, no view) —, 'devnet' —
 * a play page pinned to a devnet season, with a village —, or null: a page without the fog (the survey is the same).
 * `look()` makes the survey and the fog's view anew from the records as they stand, and the model's S1 marks and
 * departures as the page makes them: app.mjs surveyNow / fogUpdate (the fogger is fed the raw rings, active only with
 * a village), s1MarksNow (under a view: another's caravan only with both ends in sight, another's vault or structure
 * only on a tile in sight) and peopleSource (the departures folded from the log and the rings the fog shows).
 * `look({scout})`: whether the viewer's host stands in E; what was in sight while it did is remembered when it leaves.
 */
function page({ fog = 'view' } = {}) {
  const clock = { now: NOW }, kept = new Map(), clashes = new Map(), blind = fog === 'blind';
  const stances = Array.from({ length: 6 }, () => Array(6).fill(0));
  const fs = {
    mode: 'play', chain: { now: () => clock.now, rate: 1 }, clock: { genesisTs: 0, window: () => BELL_SECS, margin: 60 },
    chronicle: [], overviews: new Map(), provinces: new Map(), marches: [], life: new Map(), citizen: { faction: 0 },
    holdings: blind ? [] : [{ p: MINE.p, q: MINE.q, site: MINE.site, tile: MINE.tile, tier: MINE.tier, reserve: [200, 0, 0, 0, 0, 0, 0, 0] }],
    s1: { nations: { stances }, caravans: { moving: [] } }, terrainOf: () => ({ sites: [...LAYOUT] }),
  };
  // (controller.mjs: a record is the viewer's own by its host's village, or by its own village)
  fs.isMine = r => { const own = fs.holdings; if (r.host_id !== undefined) { const h = hostParts(r.host_id); return !!h && own.some(o => o.p === h.p && o.q === h.q && o.site === h.site); } return r.p !== undefined && own.some(o => o.p === r.p && o.q === r.q && (r.site === undefined || r.site === o.site)); };
  if (fog === 'devnet') fs.pin = { cluster: 'devnet' }; else if (fog) fs.localPlay = { on: true };
  const board = { hosts: [], marches: [], arrivals: [], lead: null, work: null, nowBell: TURN };
  const raw = { vaults: [], structures: [], caravans: [] };
  const model = { survey: null, viewerFaction: 0, lens: 'realm', s1: raw, clashOf: (p, q) => clashes.get(`${p},${q}`) ?? null, people: null };
  const fogger = createFogger({ storage: { get: k => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); return true; } } });
  let scout = false, memory = null, rev = 0;
  // (`tiles`, `tokens`: what the map's tile painter has made of this frame — the villages it draws, the hosts it shows —, for a test that takes pictures)
  const x = { fs, model, board, clock, raw, clashes, tiles: [], tokens: [] };
  x.look = ({ scout: now = scout } = {}) => {
    if (scout && !now && model.survey) memory = new Set([...(memory ?? []), ...[...model.survey.tiles].filter(([, lv]) => lv === 3).map(([k]) => k)]);
    scout = now;
    board.hosts = board.hosts.filter(h => h.id !== SCOUT_ID);
    if (scout && !blind) board.hosts.push({ id: SCOUT_ID, holding: 0, village: at(S, MINE.tile), p: SCOUT.p, q: SCOUT.q, tile: SCOUT.tile, unit: 0, troops: 500, state: 1, standing: true, forming: false, sealed: false, stamina: 120, readyBell: 0, fromBell: 0, home: false });
    const sv = buildSurvey({ ringsOpen: 8, anchors: anchorsOf({ villages: blind ? [] : [MINE], hosts: scout && !blind ? [{ ...SCOUT, unit: 0 }] : [] }), memory });
    model.survey = Object.assign(sv, { rev: ++rev, board, ownHosts: new Set(board.hosts.map(h => String(h.id))) });
    if (fog) fs.fog = fogger({ active: fogActive(fs) && fs.holdings.length > 0, survey: sv, overviews: fs.overviews, wide: null, viewer: 0, terrainOf: fs.terrainOf, terrainRev: String(rev), memKey: 'world|viewer' });
    const view = fs.fog?.on ? fs.fog : null, seen = o => !!o && view.seen({ p: o.p, q: o.q, tile: o.tile });
    model.s1 = view ? { vaults: raw.vaults.filter(v => v.own || seen(v)), structures: raw.structures.filter(v => v.own || seen(v)), caravans: raw.caravans.filter(c => c.own || (seen(c.from) && seen(c.to))) } : raw;
    model.people = () => {
      const v = fs.fog?.on ? fs.fog : null, log = v ? fs.chronicle.filter(r => v.seen(r.record ?? r, fs.isMine)) : fs.chronicle;
      return { departures: departuresAt(log, v ? v.overviews : fs.overviews, Math.floor(clock.now / BELL_SECS)) };
    };
    return x;
  };
  x.overview = (prov, o) => { const ring = ringOf(prov.p, prov.q), ov = fs.overviews.get(ring) ?? { ring, bell: TURN, provinces: [] }; fs.overviews.set(ring, { ...ov, provinces: [...ov.provinces.filter(r => !(r.p === prov.p && r.q === prov.q)), rec(prov, o)] }); };
  /** The page holds Province `prov`: its roster, and — `fight` — the turn it was last resolved through with an engagement; `relations`: its public relations (map/relation.mjs), or none. */
  x.province = (prov, { entries = [], fight = null, relations } = {}) => fs.provinces.set(keyOf(prov), { world: 'w', bell: TURN, province: { p: prov.p, q: prov.q, entries, sites: [...LAYOUT], passableMask: ALL, roughMask: '0', roadMask: '0', ...(fight === null ? {} : { resolveSummary: { bell: fight, engagements: 1 } }), ...(relations === undefined ? {} : { relations }) } });
  /** The public record of Province `prov`'s clash of turn `bell`, decided two turns later: the arrivals that fought, `[[host, tile], …]`. */
  x.clash = (prov, bell, rows) => clashes.set(keyOf(prov), { p: prov.p, q: prov.q, bell, resolvedTs: (bell + 2) * BELL_SECS + 30, arrivals: rows.map(([host, tile]) => ({ hostId: host, tile, troops: 500000, troopsAfter: 200000, fate: 1, present: 1 })) });
  x.log = (...records) => { fs.chronicle = [...fs.chronicle, ...records]; };
  x.build = (village, more = 900) => fs.life.set(`${village.p},${village.q},${village.site}`, { build: { item: 1, doneAt: NOW + more, bell: TURN - 1 } });
  /**
   * A caravan on the road from `from` to `to` (`{p, q, tile}`), as the public feed lists one — its packed road, the
   * Provinces it crosses, the turns it is on the road —, `out` chain seconds out (a step takes 180); `mark`: what the
   * map's own model says of it (`{own}`), or none.
   */
  x.caravan = (tag, seq, from, to, mark = null, out = 200) => {
    const provs = [...new Map([from, to].map(o => [`${o.p},${o.q}`, { p: o.p, q: o.q, passable: ALL, rough: '0', road: '0' }])).values()];
    const road = fastestPath(from, to, provs), secs = stepSecsOf(from, road.dirs, provs), total = secs[secs.length - 1], leave = NOW - out;
    fs.s1.caravans.moving.push({ ownerTag: tag, seq, faction: 2, cargo: [0, 5, 0, 0, 0, 0, 0, 0], path: [...pack(road.dirs)], steps: road.dirs.length, provinces: road.provinces, src: { ...from }, dst: { ...to, kind: 2, at: 0 },
      runs: [{ firstBell: Math.floor(leave / BELL_SECS) + 1, n: turnsOnRoad(leave, total, 0) }], arriveTs: leave + total, raided: false });
    if (mark) raw.caravans.push({ ownerTag: tag, seq, own: !!mark.own, from: { ...from }, to: { ...to }, held: false, raided: false });
  };
  /** The facts and the cast of this page now — with the page's memory of fights (`memory`: one a page, as living/index.mjs keeps one), unless another is handed in. */
  x.memory = createTraces();
  x.facts = (o = {}) => readFacts(fs, model, { fought: x.memory, ...o });
  x.cast = (o = {}) => { const f = x.facts(o); return f ? castOf(f) : []; };
  return x;
}
const ids = cast => cast.map(a => a.id).sort();
/** The survey level of each tile these tests stand on, with and without the scout: held, so that a change of the survey's own reach is seen here and not as a puzzle further down. */
const TILES = Object.freeze({ inSight: [at(S, 3), at(S, 4), at(S, 5), at(S, 6), at(S, 12), at(S, 14), at(S, 16), at(S, 20), at(S, 30), at(S, 40), at(S, 44), at(N, 5), at(N, 8), at(Q, 55), at(W, 5)],
  scoutOnly: [at(E, 21), at(E, 22), at(E, 23), at(E, 30)], never: [at(E, 50), at(N, 30), at(N, 40), at(N, 45), at(W, 50), at(U, 3), at(U, 4), at(U, 5), at(U, 9), at(U, 20), at(U, 30), at(U, 40), at(Q, 20)] });

/**
 * The records of these tests. Always: what the viewer sees, and its own. `hidden`: also what it does not see —
 *   builds    in U; in Q (the page holds no record of Q: the tile of that village is not known); in E on tile 50
 *   hosts     in U; in E on tile 50
 *   marches   B1 (on the road) and B2 (due) from U; the REVEAL of A4 (it arrived in U); B3 — a host of U's village,
 *             which the viewer has never seen — from U to S tile 14, opened
 *   trainings in U's village
 *   land      who holds U, and who holds W (W's keep is on a tile out of sight) — no far view draws land since
 *             2026-12-07 (FARVIEW-2.ja.md): kept, so that nothing of it can show
 *   fights    in W on tile 5 (in sight; W's keep is not: the fog does not offer that clash), in U
 *   caravans  y4 inside S (the map's model has no mark of it), z5 inside U, x3 from S to N's middle (out of sight)
 *   marks     a vault of another's in U
 *   relations U's (a Province's public relations, which the far flags' marks are read by)
 * and always, of others, in sight: a build, a training and the marches A1 (on the road), A2 (due), A3 (opened: it
 * arrived on S tile 12), A4 (due; left S tile 6), A5 (left N tile 40, out of sight; opened: it arrived on S tile 16)
 * of nation 2's village in S; a training in nation 4's village in E (the log tells it: E has tiles in sight; its own
 * tile is not); hosts in S and — round the scout — in E; fights in S (tile 12) and in E (tile 22 another's, tile 23
 * the scout's own); the caravan x2 inside S; a structure of another's in S; S's relations (S_PEACE). The viewer's own: its reserve, a host
 * that forms, a march on the road, the scout, the caravan me1 from S into N, a vault.
 */
function fill(x, { hidden = true } = {}) {
  const blind = x.fs.holdings.length === 0;
  x.overview(Q, { control: 1, keepTile: 55 });
  x.overview(S, { control: 0, keepTile: 44, villages: { 0: 2, ...(blind ? {} : { 2: 0 }) } });
  x.overview(E, { control: 4, keepTile: 21, villages: { 1: 4 } });
  x.overview(N, { control: 2, keepTile: 5, villages: { 4: 2 } });
  x.overview(W, hidden ? { control: 5, keepTile: 50 } : { keepTile: 50 });
  if (hidden) x.overview(U, { control: 3, keepTile: 30, villages: { 0: 3 } });
  x.province(S, { entries: [entry('31', 20, 2)], fight: TURN - 2, relations: S_PEACE });
  x.clash(S, TURN - 2, [['601', 12]]);
  x.province(E, { entries: [entry('51', 21, 4), ...(hidden ? [entry('52', 50, 4)] : [])], fight: TURN - 2 });
  x.clash(E, TURN - 2, [['602', 22], [SCOUT_ID, 23]]);
  x.province(N, { entries: [] });
  x.province(W, { entries: [], fight: hidden ? TURN - 2 : null });
  if (hidden) { x.clash(W, TURN - 2, [['603', 5]]); x.province(U, { entries: [entry('41', 20, 3)], fight: TURN - 2, relations: 7n }); x.clash(U, TURN - 2, [['604', 9]]); }
  x.build(THEIRS);
  if (hidden) { x.build(STRANGE); x.build({ ...Q, site: 4 }); x.build(BEYOND); }
  x.log(depart(A1, at(S, 3), TURN - 1, TURN + 1), depart(A2, at(S, 4), TURN - 2, TURN), depart(A3, at(S, 5), TURN - 2, TURN), depart(A4, at(S, 6), TURN - 2, TURN), depart(A5, at(N, 40), TURN - 2, TURN),
    reveal(A3, at(S, 12), TURN), reveal(A5, at(S, 16), TURN), train('t1', THEIRS), train('t3', BEYOND), ...(blind ? [] : [train('t0', MINE)]));
  if (hidden) x.log(depart(B1, at(U, 3), TURN - 1, TURN + 1), depart(B2, at(U, 4), TURN - 2, TURN), depart(B3, at(U, 5), TURN - 2, TURN), reveal(B3, at(S, 14), TURN), reveal(A4, at(U, 9), TURN), train('t2', STRANGE));
  x.caravan('x', 2, at(S, 20), at(S, 40), { own: false });
  if (!blind) x.caravan('me', 1, at(S, 30), at(N, 30), { own: true });
  if (hidden) { x.caravan('x', 3, at(S, 30), at(N, 30), { own: false }); x.caravan('y', 4, at(S, 12), at(S, 42), null); x.caravan('z', 5, at(U, 20), at(U, 40), null); }
  x.raw.structures.push({ ...at(S, 33), own: false, kind: 'tower', faction: 2 });
  if (!blind) x.raw.vaults.push({ ...at(S, 31), own: true, kind: 'vault', faction: 0 });
  if (hidden) { x.raw.vaults.push({ ...at(U, 31), own: false, kind: 'vault', faction: 3 }); x.raw.structures.push({ ...at(U, 33), own: false, kind: 'tower', faction: 3 }); }
  if (!blind) {
    x.board.hosts.push({ id: '910', holding: 0, village: at(S, MINE.tile), ...at(S, MINE.tile), unit: 0, troops: 300, state: 2, standing: false, forming: true, sealed: false, stamina: 120, readyBell: 0, fromBell: TURN + 1, home: true });
    const road = (...tiles) => tiles.map(t => tileHex(S.p, S.q, t));
    x.board.marches.push({ host: '911', known: true, hexes: road(30, 31, 32), departBell: TURN, arriveBell: TURN + 2, arrived: false });
    // (two marches of the viewer's own that have arrived: one still sealed on its destination; one opened, its turn not decided — the page's list says that turn's stage)
    x.board.marches.push({ host: '912', known: true, hexes: road(30, 29, 28), departBell: TURN - 2, arriveBell: TURN, arrived: true, open: false, dest: at(S, 28) });
    x.board.marches.push({ host: '913', known: true, hexes: road(30, 38, 46), departBell: TURN - 2, arriveBell: TURN, arrived: true, open: true, dest: at(S, 46) });
    x.fs.marches = [...x.fs.marches, { entry: { host: '913' }, facts: { pipeline: 'awaitingSeed' } }];
  }
  return x;
}
/** The viewer's own, and what is in sight of others — under the fog with the scout in E, far facts: the whole cast. */
const OWN = Object.freeze(['await:912', 'cart:me:1', 'forming:910', `host:${SCOUT_ID}`, 'march:911', 'pending:913', 'reserve:1,0,2', 'trace:2,-1,23']);
const SEEN = Object.freeze(['build:1,0,0:0', 'cart:x:2', 'host:31', 'host:51', `landed:${A3}`, `landed:${A5}`, `seal:${A1}`, `seal:${A2}`, `seal:${A4}`, 'trace:1,0,12', 'trace:2,-1,22']);
/** What the same records give besides WITHOUT the fog — none of it in sight —, and the one actor they do not give then (A4's seal: without the fog the page reads that it was opened). */
const UNFOGGED = Object.freeze(['cart:x:3', 'cart:y:4', 'cart:z:5', `landed:${B3}`, 'trace:1,1,5']);

test('the ground these tests stand on: which tiles are in sight, and which pages are under the fog', () => {
  const x = fill(page()).look({ scout: true }), lv = o => x.model.survey.levelOf(o.p, o.q, o.tile);
  for (const o of [...TILES.inSight, ...TILES.scoutOnly]) assert.equal(lv(o), 3, `in sight with the scout: ${JSON.stringify(o)}`);
  for (const o of TILES.never) assert.ok(lv(o) < 3, `not in sight: ${JSON.stringify(o)}`);
  x.look({ scout: false });
  for (const o of TILES.inSight) assert.equal(lv(o), 3, `in sight without the scout: ${JSON.stringify(o)}`);
  for (const o of TILES.scoutOnly) assert.equal(lv(o), 2, `seen before, once the scout has left: ${JSON.stringify(o)}`);
  // which pages: the play page of a local test world, or of a devnet season — with their switches on —, and no other
  assert.equal(LOCAL_FOG, true); assert.equal(DEVNET_FOG, true);
  assert.equal(fogOf(page({ fog: null }).look().fs), null, 'a page without the fog');
  assert.equal(fogOf({}), null); assert.equal(fogOf(null), null); assert.equal(fogOf(undefined), null);
  assert.equal(fogOf({ mode: 'practice', localPlay: {} }), null, 'the play page only');
  assert.equal(fogOf({ pin: { cluster: 'localnet' } }), null);
  assert.deepEqual(fogOf({ localPlay: {} }), { on: false, view: null }, 'a local test world whose fog has no view yet');
  assert.deepEqual(fogOf({ pin: { cluster: 'devnet' } }), { on: false, view: null });
  assert.deepEqual(fogOf({ record: { cluster: 'devnet' } }), { on: false, view: null });
  assert.deepEqual(fogOf({ localPlay: {}, fog: { on: false } }), { on: false, view: null });
  assert.deepEqual(fogOf({ localPlay: {}, fog: { on: true } }), { on: false, view: null }, 'a view without a survey is none');
  const local = page().look(), dev = page({ fog: 'devnet' }).look(), none = page({ fog: 'blind' }).look();
  assert.equal(fogOf(local.fs).on, true); assert.equal(fogOf(local.fs).view, local.fs.fog);
  assert.equal(fogOf(dev.fs).on, true);
  assert.deepEqual(fogOf(none.fs), { on: false, view: null }, 'no village: the page makes no view');
  // THE STOP: off. (Turned on, this line fails: it is to be turned on only once the living map has been looked at on a page under the fog.)
  assert.equal(LIVING_UNDER_FOG, false);
  for (const f of [local.fs, dev.fs, none.fs, { localPlay: {} }]) assert.equal(fogBars(f), true);
  for (const f of [page({ fog: null }).look().fs, {}, null, { mode: 'practice', localPlay: {} }]) assert.equal(fogBars(f), false);
  // (a page whose world cannot be asked is taken as one under the fog)
  assert.equal(fogBars({ get mode() { throw new Error('no state'); } }), true);
  // a page that does not know its world yet (no pinned season, no record, no clock) cannot say what it is
  for (const f of [{}, null, undefined, { holdings: [], overviews: new Map() }]) assert.equal(worldKnown(f), false);
  for (const f of [{ pin: { cluster: 'localnet' } }, { record: {} }, { clock: { genesisTs: 0 } }]) assert.equal(worldKnown(f), true);
  // a page that was opened for local play says so from the start — as the page's own test does (flocalplay.mjs
  // localPlayRequested), in all but what cannot be seen from here: the play page, on this machine, `localPlay=1`
  const here = (search, hostname = 'p3.localhost') => ({ search, hostname });
  for (const s of ['?localPlay=1', '?living=1&localPlay=1', 'localPlay=1']) for (const f of [{}, null, undefined, { mode: 'play' }]) assert.equal(asksLocalPlay(f, here(s)), true, s);
  for (const s of ['', '?living=1', '?localPlay=0', '?localPlay=true', '?localplay=1', undefined, null]) assert.equal(asksLocalPlay({}, here(s)), false, String(s));
  for (const mode of ['spectate', 'practice', '']) assert.equal(asksLocalPlay({ mode }, here('?localPlay=1')), false, `no play page: ${mode}`);
  for (const host of ['localhost', 'LOCALHOST', 'p7.localhost', '127.0.0.1', '127.9.8.255', '::1', '[::1]']) { assert.equal(loopbackHost(host), true, host); assert.equal(asksLocalPlay({}, here('?localPlay=1', host)), true, host); }
  for (const host of ['wylls.example', 'localhost.example', 'notlocalhost', 'evil-localhost', '127.0.0.256', '128.0.0.1', '127.0.0', '', undefined, null, 127]) { assert.equal(loopbackHost(host), false, String(host)); assert.equal(asksLocalPlay({}, { search: '?localPlay=1', hostname: host }), false, String(host)); }
  assert.equal(asksLocalPlay({}, null), false); assert.equal(asksLocalPlay({}, { get hostname() { throw new Error('no location'); } }), false);
  // (this folder's test of "this machine" is the wallet module's own, text for text: that module is not loaded from the living map)
  const body = (file, name) => { const src = readFileSync(new URL(`../../permutation-server/web/frontier/${file}`, import.meta.url), 'utf8'), from = src.indexOf(`export function ${name}(hostname) {`); assert.ok(from >= 0, `${file}: ${name}`); return src.slice(from, src.indexOf('\n}\n', from)).replace(name, 'f'); };
  assert.equal(body('living/facts.mjs', 'loopbackHost'), body('fephemeral-wallet.mjs', 'isLoopbackHost'));
  // why the living map is held off a page (living/index.mjs heldWhy): its world is not known; or it is under the fog — which goes first where both are so
  assert.equal(heldWhy({}), 'world'); assert.equal(heldWhy(null), 'world');
  // …or the page has laid the fog's plain paper (app.mjs does at boot for a local test world, before its map is made — and before it says `localPlay` of itself)
  assert.equal(chartIsBlank(), false);
  try { setBlankChart(true); assert.equal(heldWhy({ clock: { genesisTs: 0 } }), 'fog'); assert.equal(heldWhy({}), 'fog'); } finally { setBlankChart(false); }
  assert.equal(heldWhy({ clock: { genesisTs: 0 } }), null);
  assert.equal(heldWhy({ clock: { genesisTs: 0 } }), null); assert.equal(heldWhy(page({ fog: null }).look().fs), null);
  assert.equal(heldWhy({ localPlay: {} }), 'fog'); assert.equal(heldWhy({ pin: { cluster: 'devnet' } }), 'fog'); assert.equal(heldWhy(local.fs), 'fog');
  assert.equal(heldWhy({ get mode() { throw new Error('no state'); } }), 'fog');
  // (…and so is a page that is not under the fog as far as it can be asked, and cannot say whether it knows its world: the stop fails shut)
  const unreadable = { get clock() { throw new Error('no state'); } };
  assert.equal(fogBars(unreadable), false); assert.equal(heldWhy(unreadable), 'fog');
  // the two periods of the asking: once a second on a page under the fog; ten times a second while a page does not know its world
  assert.equal(HELD_EVERY_MS, 1000); assert.equal(HELD_WORLD_MS, 100);
  // how far ahead of its moment a thing asked for later is handed to the effects engine, and how far past its moment a sound is still played (effect seconds: the tests of THE STOP count with them)
  assert.equal(LEAD_S, 0.25); assert.equal(LATE_S, 0.25);
});

test('under the fog, with a view: the cast is the viewer\'s own and what is in sight — and the things out of sight change nothing of it; without the fog the same records give more', () => {
  const A = fill(page()).look({ scout: true }), B = fill(page(), { hidden: false }).look({ scout: true });
  const castA = A.cast(), castB = B.cast();
  assert.deepEqual(ids(castA), [...OWN, ...SEEN].sort());
  assert.deepEqual(castA, castB, 'what is out of sight is in no field of any actor');
  assert.equal(A.facts().fog, 'view');
  // the tile view's cast (no traces: a mark of the far views) is cut the same
  assert.deepEqual(ids(A.cast({ far: false })), [...OWN, ...SEEN].filter(id => !/^trace:/.test(id)).sort());
  assert.deepEqual(A.cast({ far: false }), B.cast({ far: false }));
  // the relations the far flags' marks are read by: of the Provinces where another nation's host is listed — S's, and
  // E's round the scout —, the same in both worlds (U's host, and E's on a tile never in sight, are not listed)
  assert.deepEqual([A.facts().relations.viewer, [...A.facts().relations.of].sort()], [0, [['1,0', S_PEACE], ['2,-1', 0]]]);
  assert.deepEqual(A.facts().relations, B.facts().relations);
  // an actor names no place out of sight, in any field
  const never = new Set(TILES.never.map(o => `${o.p},${o.q},${o.tile}`));
  for (const a of castA) if (!a.own && a.place) assert.ok(!never.has(`${a.place.p},${a.place.q},${a.place.tile}`), a.id);
  // another's landed host says where it arrived and nothing of where it left (A5 left a tile out of sight)
  const a5 = castA.find(a => a.id === `landed:${A5}`);
  assert.deepEqual(a5.place, at(S, 16)); assert.equal(JSON.stringify(a5).includes('"tile":40'), false);
  // the openings that are news: A3's alone — A5 left a place out of sight, A4's REVEAL is not read, B3's village is not known
  const openA = newOpenings(A.facts()), openB = newOpenings(B.facts());
  assert.deepEqual(openA.map(o => [o.host, o.to]), [[A3, at(S, 12)]]);
  assert.deepEqual(openA, openB);
  // the trainings the facts carry: those the fog's log tells (the viewer's own, and a Province with a tile in sight)
  assert.deepEqual(A.facts().trains.map(t => t.seq).sort(), ['t0', 't1', 't3']);
  assert.deepEqual(A.facts().trains, B.facts().trains);
  // ---- without the fog: the same records, the same survey
  const C = fill(page({ fog: null })).look({ scout: true }), castC = C.cast();
  assert.equal(C.facts().fog, null);
  assert.deepEqual(ids(castC), [...OWN, ...SEEN.filter(id => id !== `seal:${A4}`), ...UNFOGGED].sort());
  assert.deepEqual(newOpenings(C.facts()).map(o => [o.host, o.to]).sort(), [[A3, at(S, 12)], [A4, null]].sort(), 'without the fog an opening out of sight is told, without its place');
  assert.deepEqual(C.facts().trains.map(t => t.seq).sort(), ['t0', 't1', 't2', 't3']);
  // (and without the things out of sight the page without the fog gives what the fog gives, but A4's seal: nothing else differs)
  const D = fill(page({ fog: null }), { hidden: false }).look({ scout: true });
  assert.deepEqual(ids(D.cast()), [...OWN, ...SEEN].sort());
});

test('under the fog: a devnet play page is cut as a local test world is', () => {
  const A = fill(page({ fog: 'devnet' })).look({ scout: true }), B = fill(page({ fog: 'devnet' }), { hidden: false }).look({ scout: true });
  assert.deepEqual(ids(A.cast()), [...OWN, ...SEEN].sort());
  assert.deepEqual(A.cast(), B.cast());
});

test('under the fog, before the fog has a view (no village yet: no vision): nothing of anyone is told — caravans neither, which the survey alone does not cut', () => {
  const A = fill(page({ fog: 'blind' })).look(), B = fill(page({ fog: 'blind' }), { hidden: false }).look();
  assert.equal(A.fs.fog.on, false); assert.equal(A.facts().fog, 'blind');
  assert.deepEqual(A.cast(), []);
  assert.deepEqual(A.cast({ far: false }), []);
  assert.deepEqual(B.cast(), []);
  assert.deepEqual(newOpenings(A.facts()), []); assert.deepEqual(A.facts().trains, []); assert.deepEqual(A.facts().due, []); assert.deepEqual(A.facts().carts, []);
  assert.deepEqual([...A.facts().relations.of], [], 'and no Province\'s relations are read');
  // the same page without the fog: the survey has nothing in sight either, and still the caravans are told
  const C = fill(page({ fog: null })).look();
  C.fs.holdings = []; C.look();
  assert.deepEqual(ids(C.cast()).filter(id => /^cart:/.test(id)), ['cart:me:1', 'cart:x:2', 'cart:x:3', 'cart:y:4', 'cart:z:5']);
  // a view that is not one (the page's fog says on, and has no survey): as none — and the facts say so
  A.fs.fog = { on: true }; assert.deepEqual(A.cast(), []); assert.equal(A.facts().fog, 'blind');
  A.fs.fog = undefined; assert.deepEqual(A.cast(), []); assert.equal(A.facts().fog, 'blind');
  // ---- the viewer has a village, and the fog's view is not made yet (the page makes it with its first survey):
  // nothing of anyone else — and the viewer's own as ever, its caravan among it (its fights are not judged yet: the test of the traces)
  const early = fill(page()).look({ scout: true });
  early.fs.fog = undefined;
  assert.equal(early.facts().fog, 'blind');
  assert.deepEqual(ids(early.cast()), OWN.filter(id => !id.startsWith('trace:')));
  assert.deepEqual(early.facts().carts.map(c => c.key), ['me:1'], 'the viewer\'s own caravan is walked; another\'s is not, though the map\'s model still carries its mark');
  assert.ok(early.model.s1.caravans.some(c => c.ownerTag === 'x'));
  const lean = fill(page(), { hidden: false }).look({ scout: true });
  lean.fs.fog = undefined;
  assert.deepEqual(early.cast(), lean.cast());
});

test('the watch page (spectate.html): its survey is the open one — every open tile in sight, as the page\'s own map has it there —, and the living map sees what that survey says: every record of the world, none of it the viewer\'s, and another\'s march still without its road', () => {
  // (unit 3d's paper, 7-2 の 10, took the watch page for a page with no survey, on which the living map sees nothing.
  // The page gives it one: app.mjs surveyNow asks map/survey.mjs createSurveyor, which gives a page that is not of
  // play the open survey — openSurvey —; the map's own picture there is that survey's. Made here as the page makes
  // it: map/viewer.mjs surveyInput of the page's state. The living map is put on that page: THE STOP's tests)
  const w = page({ fog: null });
  Object.assign(w.fs, { mode: 'spectate', holdings: [], citizen: null, world: { ringsOpen: 8 } });
  fill(w).look();
  const surveyor = createSurveyor({ storage: { get: () => null, set: () => true } });
  w.model.survey = surveyor(surveyInput(w.fs, { terrainOf: w.fs.terrainOf, ready: true }));
  w.model.viewerFaction = null;
  const sv = w.model.survey;
  assert.equal(sv.showAll, true, 'the open survey');
  for (const o of [...TILES.inSight, ...TILES.scoutOnly, ...TILES.never]) assert.equal(sv.levelOf(o.p, o.q, o.tile), 3, `in sight: ${JSON.stringify(o)}`);
  const f = w.facts(), cast = castOf(f);
  assert.equal(f.fog, null);
  assert.deepEqual(ids(cast), ['build:1,0,0:0', 'build:2,-1,1:0', 'build:3,-1,0:0', 'cart:x:2', 'cart:x:3', 'cart:y:4', 'cart:z:5', 'host:31', 'host:41', 'host:51', 'host:52',
    `landed:${A3}`, `landed:${A4}`, `landed:${A5}`, `landed:${B3}`, `seal:${A1}`, `seal:${A2}`, `seal:${B1}`, `seal:${B2}`, 'trace:1,0,12', 'trace:1,1,5', 'trace:2,-1,22', 'trace:2,-1,23', 'trace:3,-1,9'].sort());
  // none of it is the viewer's: the watch page has none
  for (const a of cast) assert.equal(a.own, false, a.id);
  // another's march: where it set out, how many, the turn it arrives — or, opened, where it arrived —; no road, no way, no end
  for (const a of cast.filter(a => a.kind === 'seal' || a.kind === 'landed')) assert.equal(['hexes', 'to', 'dest', 'dir', 'path'].some(k => k in a), false, a.id);
  assert.deepEqual(cast.find(a => a.id === `seal:${B1}`).place, at(U, 3));
  // what the log tells, every village's: the trainings, the openings with their places
  assert.deepEqual(f.trains.map(t => t.seq).sort(), ['t1', 't2', 't3']);
  assert.deepEqual(newOpenings(f).map(o => [o.host, o.to]).sort(), [[A3, at(S, 12)], [A4, at(U, 9)], [A5, at(S, 16)], [B3, at(S, 14)]].sort());
  // and no viewer for the far flags' marks: the open survey names none
  assert.equal(f.relations.viewer, null);
});

test('under the fog with a view, before the page has read its public log (none yet): the facts are read — the viewer\'s own and what is in sight, nothing of a log —, and the log, once read, is told as the fog tells it', () => {
  // (living/facts.mjs fogLog reads no log before there is one, nor before the fog has a view. Unit 3d's paper, 7-2
  // の 2: joining its two conditions with "and" passed every test — with a log and no view nothing differs (the
  // mutants' N01 says why); with a view and no log the facts were not read at all)
  const A = fill(page()).look({ scout: true }), log = A.fs.chronicle;
  A.fs.chronicle = null;
  let f = null;
  assert.doesNotThrow(() => { f = A.facts(); }, 'the facts are read');
  assert.equal(f.fog, 'view');
  assert.deepEqual([f.trains, f.due, newOpenings(f)], [[], [], []], 'nothing of a log');
  assert.deepEqual(ids(A.cast()), [...OWN, ...SEEN].filter(id => !/^(seal|landed):/.test(id)).sort(), 'the viewer\'s own and what is in sight: all but what the log tells');
  A.fs.chronicle = log;
  assert.deepEqual(ids(A.cast()), [...OWN, ...SEEN].sort());
});

test('under the fog a tile is in sight only where BOTH surveys say so — the map\'s and the fog\'s own —, and a place that is no tile is not asked of its Province', () => {
  const A = fill(page()).look({ scout: true }), others = c => ids(c).filter(id => /^(host|seal|landed|build):/.test(id) && !id.includes(SCOUT_ID));
  const all = { ...A.model.survey, levelOf: () => 3, province: () => ({ kind: 'sight', max: 3, min: 3 }) }, none = { ...A.model.survey, levelOf: () => 1, province: () => ({ kind: 'chart', max: 1, min: 1 }) };
  const mapSurvey = A.model.survey;
  // the map's survey says everything is in sight: the fog's own still cuts
  A.model.survey = all;
  assert.deepEqual(others(A.cast()), others([...SEEN].map(id => ({ id }))));
  // the map's survey says nothing is: nothing of others, whatever the fog's says
  A.model.survey = none;
  assert.deepEqual(others(A.cast()), []);
  // the fog's survey says nothing is, the map's as it was: nothing of others
  A.model.survey = mapSurvey;
  const view = A.fs.fog;
  A.fs.fog = { ...view, survey: { ...view.survey, levelOf: () => 1 } };
  assert.deepEqual(others(A.cast()), []);
  // the fog's survey cannot be asked: nothing
  A.fs.fog = { ...view, survey: { ...view.survey, levelOf: () => { throw new Error('no survey'); } } };
  assert.deepEqual(others(A.cast()), []);
  // (…and the facts' own reader says so: the cloud sea — 0, not "no level at all" —, and it lists no other nation's
  // host as standing. The cast drops what the survey gives no number of on its own — living/actors.mjs, since
  // 2026-12-02 —, so the cast alone would not show a reader that said nothing: unseal-mutants.mjs T11)
  assert.equal(A.facts().sight(S.p, S.q, 3), 0);
  assert.deepEqual(A.facts().standing.filter(h => !h.own), []);
  // the fog's survey says "seen before" (2) of every tile, the map's "in sight": seen before is not in sight
  A.fs.fog = { ...view, survey: { ...view.survey, levelOf: () => 2 } };
  A.model.survey = all;
  assert.deepEqual(others(A.cast()), []);
  assert.equal(A.facts().sight(S.p, S.q, 3), 2);
  // …and the other way round
  A.fs.fog = { ...view, survey: { ...view.survey, levelOf: () => 3 } };
  A.model.survey = { ...all, levelOf: () => 2 };
  assert.deepEqual(others(A.cast()), []);
  assert.equal(A.facts().sight(S.p, S.q, 3), 2);
  // a survey that gives no level of a tile (nothing, no number, 0) does not see it — either of the two
  for (const no of [undefined, null, NaN, 0, 'x']) {
    A.fs.fog = { ...view, survey: { ...view.survey, levelOf: () => no } }; A.model.survey = all;
    assert.equal(A.facts().sight(S.p, S.q, 3), 0, `the fog's survey says ${String(no)}`);
    A.fs.fog = { ...view, survey: { ...view.survey, levelOf: () => 3 } }; A.model.survey = { ...all, levelOf: () => no };
    assert.equal(A.facts().sight(S.p, S.q, 3), 0, `the map's survey says ${String(no)}`);
  }
  A.model.survey = mapSurvey;
  A.fs.fog = view;
  // no survey on the map's side: nothing of others (without the fog, a page with no survey shows all)
  A.model.survey = { board: mapSurvey.board, ownHosts: mapSurvey.ownHosts };
  assert.deepEqual(others(A.cast()), []);
  A.model.survey = mapSurvey;
  // the facts' own reader, asked directly
  const f = A.facts();
  assert.equal(f.sight(S.p, S.q, 3), 3); assert.equal(f.sight(U.p, U.q, 3), 1);
  for (const tile of [undefined, null, -1, 61, 3.5, '3']) assert.equal(f.sight(S.p, S.q, tile), 0, `no tile: ${String(tile)}`);
  assert.equal(f.sight(undefined, 0, 3), 0); assert.equal(f.sight('1', 0, 3), 0);
  // (without the fog the facts' reader, asked of a place that is no tile, answers for the Province. The cast does not
  // ask it so: another village's work whose tile the page does not know — 'build:0,0,4:0' here — is no actor, with
  // the fog or without it. Until 2026-12-02 it was one without the fog, wherever its Province had any tile in sight
  // — and from afar it was drawn in the Province's middle: living/actors.mjs)
  const C = fill(page({ fog: null })).look({ scout: true });
  assert.equal(C.facts().sight(Q.p, Q.q, undefined), 3);
  // a host of another nation is LISTED as standing only on a tile in sight now — not on one that was seen before (what
  // is made of the listed, a village's garrison and who stands at the gates, is made of nothing else)
  const standing = x => x.facts().standing.filter(h => !h.own).map(h => h.id).sort();
  const L = fill(page(), { hidden: false }).look({ scout: true });
  assert.deepEqual(standing(L), ['31', '51']);
  L.look({ scout: false });
  assert.equal(L.model.survey.levelOf(E.p, E.q, 21), 2, 'the tile host 51 stands on was seen before');
  assert.deepEqual(standing(L), ['31']);
});

test('under the fog the relations a far flag\'s mark is read by are those of a Province where another nation\'s host is listed now — on a tile in sight —: not of one never seen, nor of one only seen before; none before the fog has a view (no land is drawn from afar since 2026-12-07: FARVIEW-2.ja.md)', () => {
  const rel = x => { const r = x.facts().relations; return [r.viewer, [...r.of].sort()]; };
  // (each Province's own relations — map/relation.mjs: bit a·8+b set, nations a and b at peace there —: of S, of E — a
  // host of nation 4 round the scout, another on a tile never in sight —, and of U, never seen)
  const withRelations = x => {
    x.province(S, { entries: [entry('31', 20, 2)], fight: TURN - 2, relations: 5n });
    x.province(E, { entries: [entry('51', 21, 4), entry('52', 50, 4)], fight: TURN - 2, relations: 9n });
    x.province(U, { entries: [entry('41', 20, 3)], fight: TURN - 2, relations: 7n });
    return x;
  };
  const A = withRelations(fill(page())).look({ scout: true });
  assert.deepEqual(rel(A), [0, [['1,0', 5n], ['2,-1', 9n]]]);
  // the scout leaves E: host 51 stands on a tile seen before, and is not listed — E's relations are not read
  A.look({ scout: false });
  assert.deepEqual(rel(A), [0, [['1,0', 5n]]]);
  // …and are read again when it is back
  A.look({ scout: true });
  assert.deepEqual(rel(A), [0, [['1,0', 5n], ['2,-1', 9n]]]);
  // a fog whose survey cannot be asked lists nobody: no relations
  const view = A.fs.fog;
  A.fs.fog = { ...view, survey: { ...view.survey, levelOf: () => { throw new Error('no survey'); } } };
  assert.deepEqual(rel(A)[1], []);
  A.fs.fog = view;
  // before the fog has a view: none
  const blind = withRelations(fill(page({ fog: 'blind' }))).look();
  assert.deepEqual(rel(blind)[1], []);
  // a page that names no nation of the viewer's, and whose survey names none: no viewer to mark for (who the viewer is,
  // in every case: the far painter's test)
  A.model.viewerFaction = null;
  assert.equal(A.facts().relations.viewer, null);
  // (without the fog the survey cuts the hosts as it does under it: the same Provinces)
  const C = withRelations(fill(page({ fog: null }))).look({ scout: true });
  assert.deepEqual(rel(C), [0, [['1,0', 5n], ['2,-1', 9n]]]);
});

test('under the fog no ghost of a fight is kept: another\'s trace is told only while its tile is in sight now and the fog offers that clash now; the viewer\'s own stays', () => {
  const traces = (x, fought) => x.cast({ fought }).filter(a => a.kind === 'trace').map(a => [a.id, a.own]);
  const fogged = fill(page()).look({ scout: true }), plain = fill(page({ fog: null })).look({ scout: true });
  const mf = createTraces(), mp = createTraces();
  assert.deepEqual(traces(fogged, mf), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:2,-1,22', false]]);
  // (without the fog W's fight is told too: its tile is in sight now, and was when the page first held the record. Under the fog W's keep is out of sight, and the fog does not offer that clash)
  assert.deepEqual(traces(plain, mp), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:1,1,5', false], ['trace:2,-1,22', false]]);
  // the scout leaves E: its tiles are seen before, not in sight
  fogged.look({ scout: false }); plain.look({ scout: false });
  assert.deepEqual(traces(fogged, mf), [['trace:2,-1,23', true], ['trace:1,0,12', false]], 'the fight on E tile 22 is no longer told; the scout\'s own on tile 23 is');
  // (…and without the fog the same: another's trace is told only while its tile is in sight now — since 2026-12-07,
  // FARVIEW-2.ja.md. Until then a trace that was seen stayed without the fog)
  assert.deepEqual(traces(plain, mp), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:1,1,5', false]], 'without the fog: E tile 22 is out of sight now');
  plain.look({ scout: true });
  assert.deepEqual(traces(plain, mp), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:1,1,5', false], ['trace:2,-1,22', false]], 'and told again once it is in sight');
  // (the tile's own sight is asked besides the fog's rule of a clash: a fog that offers every clash still tells nothing of a tile out of sight)
  const gone = fogged.fs.fog;
  fogged.fs.fog = { ...gone, clashSeen: () => true };
  assert.deepEqual(traces(fogged, mf), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:1,1,5', false]], 'W\'s is offered now, its tile in sight; E tile 22 is out of sight');
  fogged.fs.fog = gone;
  // …and it is told again when the tile is in sight again (within its turns): the memory judged it once, the fog asks the sight of now
  fogged.look({ scout: true });
  assert.deepEqual(traces(fogged, mf), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:2,-1,22', false]]);
  // the fog's own rule of a clash is asked with the keep's tile the page's rings carry: S's keep (tile 44) out of sight → S's fight is not offered
  const view = fogged.fs.fog;
  fogged.fs.fog = { ...view, clashSeen: o => !(o.p === S.p && o.q === S.q) && view.clashSeen(o) };
  assert.deepEqual(traces(fogged, mf), [['trace:2,-1,23', true], ['trace:2,-1,22', false]]);
  const asked = [];
  fogged.fs.fog = { ...view, clashSeen: o => { asked.push(o); return view.clashSeen(o); } };
  traces(fogged, mf);
  assert.deepEqual(asked.map(o => [o.p, o.q, o.keepTile]).sort(), [[1, 0, 44], [1, 1, 50], [2, -1, 21]], 'asked of the three fights on tiles in sight, each with its Province\'s keep tile (W\'s is out of sight: not offered); never of the viewer\'s own');
  // a view that cannot say: not offered
  fogged.fs.fog = { ...view, clashSeen: () => { throw new Error('no rule'); } };
  assert.deepEqual(traces(fogged, mf), [['trace:2,-1,23', true]]);
  fogged.fs.fog = { ...view, clashSeen: () => 1 };
  assert.deepEqual(traces(fogged, mf), [['trace:2,-1,23', true]], 'only a plain yes offers a clash');
  // a tile that came into sight after the page first held the record gets no trace, under the fog as without it —
  // and a fight of a host the page learns only later to be the viewer's own becomes the viewer's then (living/traces.mjs)
  const late = fill(page()).look({ scout: false }), ml = createTraces();
  assert.deepEqual(traces(late, ml), [['trace:1,0,12', false]]);
  late.look({ scout: true });
  assert.deepEqual(traces(late, ml), [['trace:2,-1,23', true], ['trace:1,0,12', false]], 'E\'s fight was judged while tile 22 was out of sight: no trace comes to it; the scout\'s own fight on tile 23 is the viewer\'s once the page lists the scout');
  // ---- which clashes the map's reader is asked for at all (asking may start a read of the clash's public record):
  // those of a Province the viewer reads — one with a tile in sight now — and of its own land. Never U's, which it
  // has never seen and whose record the page holds; and not one of a Province that was only seen before
  const which = fill(page()).look({ scout: true }), reader = which.model.clashOf, of = [];
  which.model.clashOf = (p, q) => { of.push(`${p},${q}`); return reader(p, q); };
  which.cast({ fought: createTraces() });
  assert.deepEqual([...new Set(of)].sort(), ['1,0', '1,1', '2,-1'], 'S, W and E: each has a tile in sight and a turn with an engagement');
  const sv = which.model.survey, provinceWas = sv.province.bind(sv);
  assert.equal(provinceWas(W.p, W.q).max, 3);
  which.model.survey = { ...sv, province: (p, q) => (p === W.p && q === W.q ? { ...provinceWas(p, q), max: 2 } : provinceWas(p, q)) };
  of.length = 0; which.cast({ fought: createTraces() });
  assert.deepEqual([...new Set(of)].sort(), ['1,0', '2,-1'], 'W was only seen before: its clash is not asked for');
});

test('under the fog, before the fog has a view, no clash is judged and the map\'s reader is not asked — the traces are told once the view is there; and a fight of others that may not be told now does not hide the viewer\'s own on that tile', () => {
  const traces = (x, fought) => x.cast({ fought }).filter(a => a.kind === 'trace').map(a => [a.id, a.own]);
  // the page's survey already sees — the viewer's village stands — and the fog's view is not made yet
  const early = fill(page()).look({ scout: true }), memory = createTraces(), view = early.fs.fog, reader = early.model.clashOf;
  let asked = 0;
  early.model.clashOf = (p, q) => { asked++; return reader(p, q); };
  early.fs.fog = undefined;
  assert.equal(early.facts({ fought: memory }).fog, 'blind');
  assert.deepEqual(traces(early, memory), []);
  assert.equal(memory.waiting(), 0, 'and nothing is marked as waited for: a look that judges nothing does not go through the Provinces');
  assert.equal(asked, 0, 'the map\'s reader of a clash is not asked: it would read, and the clash would be judged by a sight that sees nothing');
  early.fs.fog = view;
  assert.deepEqual(traces(early, memory), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:2,-1,22', false]], 'judged by the first look that has a view');
  assert.ok(asked >= 3);
  // (the memory is asked to look at both, and told at the first that this look judges nothing)
  const calls = [], spy = { keep: () => calls.push(['keep']), look: o => { calls.push(['look', o.judging, typeof o.offered]); return []; } };
  early.fs.fog = undefined; early.facts({ fought: spy });
  early.fs.fog = view; early.facts({ fought: spy });
  assert.deepEqual(calls, [['look', false, 'function'], ['look', true, 'function']]);
  // ---- a viewer whose last village has fallen has no view either: the trace of its own fight, judged while it had
  // one, is still told — nothing of others —, and all of them again once it has a view
  const fallen = fill(page()).look({ scout: true }), mf = createTraces(), village = fallen.fs.holdings, askedOf = fallen.model.clashOf;
  // (N was resolved through a turn with an engagement, and the record of that clash has not come: it is waited for)
  fallen.province(N, { fight: TURN - 1 });
  let since = 0;
  fallen.model.clashOf = (p, q) => { since++; return askedOf(p, q); };
  assert.deepEqual(traces(fallen, mf), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:2,-1,22', false]]);
  assert.equal(mf.waiting(), 1, 'N\'s clash is waited for'); assert.ok(since >= 4);
  since = 0;
  fallen.fs.holdings = []; fallen.look();
  assert.equal(fallen.fs.fog.on, false); assert.equal(fallen.facts({ fought: mf }).fog, 'blind');
  assert.deepEqual(traces(fallen, mf), [['trace:2,-1,23', true]], 'its own, as it was judged; no other');
  assert.equal(since, 0, 'and the map\'s reader is not asked meanwhile — not for the clash that is waited for either');
  assert.equal(mf.waiting(), 1);
  fallen.fs.holdings = village; fallen.look();
  assert.deepEqual(traces(fallen, mf), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:2,-1,22', false]]);
  assert.ok(since >= 1, 'asked again with the view');
  // ---- a record of the viewer's own march that comes and goes while the fog has no view is put away, and judged
  // by the first look that has one: a host of the viewer's fought in N on tile 30 (out of sight), two turns ago
  const gone = page(); fill(gone, { hidden: false }); gone.look({ scout: true });
  const mg = createTraces(), viewWas = gone.fs.fog;
  const fought = { p: N.p, q: N.q, bell: TURN - 2, resolvedTs: TURN * BELL_SECS + 30, arrivals: [{ hostId: '920', tile: 30, troops: 500000, troopsAfter: 200000, fate: 1, present: 1 }] };
  gone.fs.marchesRead = { world: 'w', viewer: null };
  gone.fs.fog = undefined;
  gone.fs.marches = [...gone.fs.marches, { entry: { host: '920' }, env: { inputs: fought } }];
  assert.deepEqual(traces(gone, mg), [], 'no view: nothing is judged');
  gone.fs.marches = gone.fs.marches.filter(m => m.entry.host !== '920');
  gone.fs.fog = viewWas;
  assert.deepEqual(traces(gone, mg).filter(([id]) => id === 'trace:2,0,30'), [['trace:2,0,30', true]], 'the record was put away, and is judged now: the viewer\'s own fight, on a tile it does not see');
  // (the same march, never listed while the fog had no view: no trace of it)
  const never = page(); fill(never, { hidden: false }); never.look({ scout: true });
  assert.deepEqual(traces(never, createTraces()).filter(([id]) => id === 'trace:2,0,30'), []);
  // ---- two fights on one tile: the scout's own (turn 37), then one of others (turn 38), seen as it was decided; then the scout leaves
  const story = fog => {
    const x = page({ fog }), m = createTraces();
    x.overview(S, { control: 0, keepTile: 44, villages: { 2: 0 } }); x.overview(E, { control: 4, keepTile: 21 });
    x.province(S, {});
    x.clock.now = 39 * BELL_SECS + 100;
    x.province(E, { fight: 37 }); x.clash(E, 37, [[SCOUT_ID, 23]]); x.look({ scout: true });
    const own = traces(x, m);
    x.clock.now = 40 * BELL_SECS + 100;
    x.province(E, { fight: 38 }); x.clash(E, 38, [['777', 23]]); x.look();
    const both = traces(x, m);
    x.look({ scout: false });
    return [own, both, traces(x, m)];
  };
  // (of two fights on one tile the newer is told. The newer one — others' — is not told once its tile is out of sight,
  // under the fog and — since 2026-12-07 — without it: the viewer's own is told again, not nothing)
  for (const fog of ['view', null]) assert.deepEqual(story(fog), [[['trace:2,-1,23', true]], [['trace:2,-1,23', false]], [['trace:2,-1,23', true]]], String(fog));
});

test('under the fog a caravan is walked only where it is the viewer\'s own, or the map itself is shown it and every tile of its road is in sight now', () => {
  const carts = x => ids(x.cast()).filter(id => id.startsWith('cart:'));
  const A = fill(page()).look({ scout: true });
  // as the page's model has them under a view: x3's far end is out of sight — the map is not shown that caravan
  assert.deepEqual(A.model.s1.caravans.map(c => `${c.ownerTag}:${c.seq}`).sort(), ['me:1', 'x:2']);
  assert.deepEqual(carts(A), ['cart:me:1', 'cart:x:2']);
  // the map's model hands every mark over all the same (a caller that did not cut them): the road is still asked
  A.model.s1 = { ...A.model.s1, caravans: [...A.raw.caravans, { ownerTag: 'y', seq: 4, own: false, from: at(S, 12), to: at(S, 42), held: false, raided: false }, { ownerTag: 'z', seq: 5, own: false, from: at(U, 20), to: at(U, 40), held: false, raided: false }] };
  assert.deepEqual(carts(A), ['cart:me:1', 'cart:x:2', 'cart:y:4'], 'y4 walks inside S, in sight; x3 leaves sight on its way into N; z5 is in U');
  // whose a caravan is, is the mark's to say — and only a plain yes makes it the viewer's own
  A.model.s1 = { ...A.model.s1, caravans: A.model.s1.caravans.map(c => (c.ownerTag === 'x' && c.seq === 3 ? { ...c, own: 1 } : c)) };
  assert.deepEqual(carts(A), ['cart:me:1', 'cart:x:2', 'cart:y:4']);
  A.model.s1 = { ...A.model.s1, caravans: A.model.s1.caravans.map(c => (c.ownerTag === 'x' && c.seq === 3 ? { ...c, own: true } : c)) };
  assert.deepEqual(carts(A), ['cart:me:1', 'cart:x:2', 'cart:x:3', 'cart:y:4'], 'the viewer\'s own is walked wherever its road goes');
  // no marks at all: no caravan is known to be the viewer's own, and none is walked
  A.model.s1 = { ...A.model.s1, caravans: [] };
  assert.deepEqual(carts(A), []);
  A.model.s1 = null;
  assert.deepEqual(carts(A), []);
  // a road whose two ends are in sight and whose middle is not: inside E, from tile 3 (the village sees it) to tile 14
  // (the scout does) over one tile neither sees. The map is shown that caravan — both its ends are in sight —, and
  // the cart is not walked: it would be drawn on that tile when it is there
  const R = page(); fill(R, { hidden: false });
  R.caravan('w', 9, at(E, 3), at(E, 14), { own: false });
  R.look({ scout: true });
  assert.deepEqual(R.model.s1.caravans.map(c => `${c.ownerTag}:${c.seq}`).sort(), ['me:1', 'w:9', 'x:2'], 'the map\'s model keeps its mark');
  assert.deepEqual(carts(R), ['cart:me:1', 'cart:x:2']);
  const C = fill(page({ fog: null }), { hidden: false }); C.caravan('w', 9, at(E, 3), at(E, 14), { own: false }); C.look({ scout: true });
  const road = C.facts().carts.find(c => c.key === 'w:9');
  assert.deepEqual(road.hexes.map(h => { const o = locate(h.q, h.r); return C.model.survey.levelOf(o.p, o.q, o.idx); }), [3, 1, 3], 'the road, tile by tile: in sight, not, in sight');
  assert.deepEqual(carts(C), ['cart:me:1', 'cart:w:9', 'cart:x:2'], 'without the fog it is walked');
  // …and walked under the fog once that tile is in sight too (the fog's survey and the map's both say so)
  const view = R.fs.fog, levelWas = view.survey.levelOf, seeAll = { ...R.model.survey, levelOf: (p, q, tile) => (p === E.p && q === E.q ? 3 : levelWas(p, q, tile)) };
  R.model.survey = seeAll;
  assert.deepEqual(carts(R), ['cart:me:1', 'cart:x:2'], 'the map\'s survey alone says so: not walked');
  R.fs.fog = { ...view, survey: seeAll };
  assert.deepEqual(carts(R), ['cart:me:1', 'cart:w:9', 'cart:x:2']);
  // …every tile: with all of E in sight but the tile it left (3), or but the tile it goes to (14), it is not walked
  for (const dark of [3, 14]) {
    const but = { ...seeAll, levelOf: (p, q, tile) => (p === E.p && q === E.q && tile === dark ? 1 : seeAll.levelOf(p, q, tile)) };
    R.model.survey = but; R.fs.fog = { ...view, survey: but };
    assert.deepEqual(carts(R), ['cart:me:1', 'cart:x:2'], `E tile ${dark} out of sight`);
  }
  R.model.survey = seeAll; R.fs.fog = { ...view, survey: seeAll };
  assert.deepEqual(carts(R), ['cart:me:1', 'cart:w:9', 'cart:x:2']);
  // a road over tiles that were seen BEFORE is not in sight: inside E from tile 14 to tile 15, both round the scout —
  // walked while it stands there, and not once it has left (the mark is handed over all the same)
  const V = page(); fill(V, { hidden: false });
  V.caravan('v', 8, at(E, 14), at(E, 15), { own: false }, 60);
  V.look({ scout: true });
  assert.deepEqual(carts(V), ['cart:me:1', 'cart:v:8', 'cart:x:2']);
  V.look({ scout: false });
  assert.deepEqual([V.model.survey.levelOf(E.p, E.q, 14), V.model.survey.levelOf(E.p, E.q, 15)], [2, 2]);
  assert.deepEqual(V.model.s1.caravans.map(c => `${c.ownerTag}:${c.seq}`).sort(), ['me:1', 'x:2'], 'the map is no longer shown it');
  V.model.s1 = { ...V.model.s1, caravans: [...V.raw.caravans] };
  assert.deepEqual(carts(V), ['cart:me:1', 'cart:x:2']);
});

test('under the fog what the log tells is what the fog tells: a REVEAL out of sight is not read (its seal lies until its grace ends, unsaid), and a host of a village the viewer has never seen has no nation to be told by', () => {
  const A = fill(page()).look({ scout: true }), due = x => x.facts().due.map(d => [d.host, !!d.opened]).sort();
  // the DEPART records all carry on (the cast cuts their seals by the tile each left); a REVEAL only where the fog tells it
  assert.deepEqual(due(A), [[A2, false], [A3, true], [A4, false], [A5, true]].sort(), 'B2 and B3: nobody is known to hold U\'s village; A4: its REVEAL names a tile out of sight');
  const C = fill(page({ fog: null })).look({ scout: true });
  assert.deepEqual(due(C), [[A2, false], [A3, true], [A4, true], [A5, true], [B2, false], [B3, true]].sort());
  // the same seal a quarter of the next turn on: gone from the cast, and no opening was ever told of it
  const seen = new Set(), told = [];
  told.push(...newOpenings(A.facts(), { seen }));
  A.clock.now = (TURN + 1) * BELL_SECS + BELL_SECS * 0.2; A.look();
  assert.ok(ids(A.cast()).includes(`seal:${A4}`), 'within its grace it lies where it left');
  told.push(...newOpenings(A.facts(), { seen }));
  A.clock.now = (TURN + 1) * BELL_SECS + BELL_SECS * 0.3; A.look();
  assert.ok(!ids(A.cast()).includes(`seal:${A4}`));
  told.push(...newOpenings(A.facts(), { seen }));
  assert.deepEqual(told.map(o => o.host), [A3]);
  // the fog's own `seen` is what is asked — with the page's own word for what is the viewer's own
  const B = fill(page()).look({ scout: true }), view = B.fs.fog, asked = [];
  // (the test's stand-in for the page's own list of departures asks the fog too: left out, so that only the facts ask)
  B.model.people = () => ({ departures: [] });
  B.fs.fog = { ...view, seen: (r, mine) => { asked.push([r.name, typeof mine]); return view.seen(r, mine); } };
  B.facts();
  assert.deepEqual([...new Set(asked.map(([name]) => name))].sort(), ['REVEAL', 'TRAIN'], 'every record but a DEPART is asked of the fog');
  assert.ok(asked.every(([, m]) => m === 'function'), 'with the page\'s own word for what is the viewer\'s own');
  assert.equal(asked.length, 4 + 4, 'each once: the four REVEAL records and the four trainings of this log');
  B.facts();
  assert.equal(asked.length, 8, 'kept: the same log under the same view is not asked again');
  // a fog that cannot say tells nothing: no opened seal, no training; only a plain yes tells
  const mute = fill(page()).look({ scout: true }), muteView = mute.fs.fog;
  mute.fs.fog = { ...muteView, seen: () => { throw new Error('no rule'); } };
  assert.deepEqual(due(mute), [[A2, false], [A3, false], [A4, false], [A5, false]].sort()); assert.deepEqual(mute.facts().trains, []);
  mute.fs.fog = { ...muteView, seen: () => 1 };
  assert.deepEqual(due(mute), [[A2, false], [A3, false], [A4, false], [A5, false]].sort()); assert.deepEqual(mute.facts().trains, []);
  // (on the page that was told A3's and A5's openings before, they stay read — what was seen is not unseen: the next test —; a training does not)
  B.fs.fog = { ...view, seen: () => { throw new Error('no rule'); } };
  assert.deepEqual(due(B), [[A2, false], [A3, true], [A4, false], [A5, true]].sort()); assert.deepEqual(B.facts().trains, []);
  // the log is read anew when the page has a new log or the fog a new view (kept per log and view between)
  B.fs.fog = view;
  assert.deepEqual(B.facts().trains.map(t => t.seq).sort(), ['t0', 't1', 't3']);
  B.log(train('t9', THEIRS));
  assert.deepEqual(B.facts().trains.map(t => t.seq).sort(), ['t0', 't1', 't3', 't9']);
  // whose a village is: by the fog's rings — the garrison of a host that stands in its own nation's village, in sight
  const G = page(); fill(G, { hidden: false });
  G.province(S, { entries: [entry('31', 3, 2), entry('32', 20, 2)] }); G.look({ scout: true });
  const garrisons = x => x.facts().standing.filter(h => !h.own).map(h => [h.id, h.garrison]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  assert.deepEqual(garrisons(G), [['31', true], ['32', false], ['51', false]]);
  // (…and not by the page's raw rings: with a fog whose rings say nothing of S, the host on tile 3 is in nobody's village)
  const rings = G.fs.fog;
  G.fs.fog = { ...rings, overviews: new Map() };
  assert.deepEqual(garrisons(G), [['31', false], ['32', false], ['51', false]]);
  // (a view that carries no rings at all is one that shows nobody's land: no garrison, no seal — nobody is known to hold a village)
  const whose = x => ids(x.cast()).filter(id => /^(seal|landed):/.test(id));
  assert.deepEqual(whose(fill(page(), { hidden: false }).look({ scout: true })), [`landed:${A3}`, `landed:${A5}`, `seal:${A1}`, `seal:${A2}`, `seal:${A4}`].sort());
  for (const none of [null, undefined]) {
    G.fs.fog = { ...rings, overviews: none };
    assert.deepEqual(garrisons(G), [['31', false], ['32', false], ['51', false]]);
    assert.deepEqual(whose(G), [], `the view's rings: ${String(none)}`);
  }
  // a page whose word for "the viewer's own" cannot be asked has nothing that is its own to the fog: what is out of sight stays unread
  const thrown = fill(page()).look({ scout: true });
  thrown.model.people = () => ({ departures: [] });
  assert.deepEqual(due(thrown), [[A2, false], [A3, true], [A4, false], [A5, true]].sort());
  thrown.fs.isMine = () => { throw new Error('no word'); };
  thrown.look({ scout: true }); thrown.model.people = () => ({ departures: [] });
  assert.deepEqual(due(thrown), [[A2, false], [A3, true], [A4, false], [A5, true]].sort(), 'A4\'s REVEAL (out of sight) is not read; B2 and B3 have no nation');
  assert.deepEqual(thrown.facts().trains.map(t => t.seq).sort(), ['t0', 't1', 't3'], 'nor U\'s training');
  // (the Province's own record of that site comes first, as without the fog — of a tile in sight: a village's mirror says whose it is whatever the rings say)
  const mirror = held => Array.from({ length: 12 }, (_, j) => (j === 0 ? held : { state: 0 }));
  const withMirror = held => G.fs.provinces.set(keyOf(S), { world: 'w', bell: TURN, province: { p: S.p, q: S.q, entries: [entry('31', 3, 2), entry('32', 20, 2)], sites: [...LAYOUT], siteMirror: mirror(held), passableMask: ALL, roughMask: '0', roadMask: '0' } });
  withMirror({ state: 1, faction: 2 });
  assert.deepEqual(garrisons(G), [['31', true], ['32', false], ['51', false]]);
  G.fs.fog = rings; withMirror({ state: 1, faction: 4 });
  assert.deepEqual(garrisons(G), [['31', false], ['32', false], ['51', false]], 'the mirror says nation 4 holds it: the host of nation 2 is no garrison there, whatever the rings say');
});

test('under the fog what was seen is not unseen: a seal the viewer saw opened is not sealed again when the tile its host arrived on goes out of sight; a REVEAL first read on a tile that was only seen before is not read; the viewer\'s own is read wherever it is', () => {
  const H = idOf(THEIRS, 20), mark = x => x.cast().filter(a => a.id.endsWith(`:${H}`)).map(a => [a.kind, a.due ?? null, a.place]);
  const x = page(); fill(x, { hidden: false });
  x.log(depart(H, at(S, 7), TURN - 2, TURN), reveal(H, at(E, 22), TURN));
  x.look({ scout: true });
  const seen = new Set(), news = () => newOpenings(x.facts(), { seen }).filter(o => o.host === H).map(o => o.to);
  assert.deepEqual(mark(x), [['landed', null, at(E, 22)]]);
  assert.deepEqual(news(), [at(E, 22)], 'the opening is news once');
  // the scout leaves: the tile the host arrived on is seen before, not in sight
  x.look({ scout: false });
  assert.equal(x.model.survey.levelOf(E.p, E.q, 22), 2);
  assert.deepEqual(mark(x), [], 'neither sealed again over the place it left, nor shown on a tile out of sight');
  assert.deepEqual(news(), []);
  // the scout comes back: the host is on its tile again — and its opening is no news a second time
  x.look({ scout: true });
  assert.deepEqual(mark(x), [['landed', null, at(E, 22)]]);
  assert.deepEqual(news(), []);
  // (without the fog the same page says the same of it at every look but the middle one: there the opened seal lies on, on a tile the survey no longer sees — which the cast cuts)
  const p = page({ fog: null }); fill(p, { hidden: false });
  p.log(depart(H, at(S, 7), TURN - 2, TURN), reveal(H, at(E, 22), TURN)); p.look({ scout: true });
  assert.deepEqual(mark(p), [['landed', null, at(E, 22)]]);
  p.look({ scout: false });
  assert.deepEqual(mark(p), []);
  // a REVEAL first read while the tile it names is only seen before: not read — the seal lies over the place it left, its turn come
  const y = page(); fill(y, { hidden: false });
  y.look({ scout: true }); y.look({ scout: false });
  y.log(depart(H, at(S, 7), TURN - 2, TURN), reveal(H, at(E, 22), TURN)); y.look();
  assert.equal(y.model.survey.levelOf(E.p, E.q, 22), 2);
  assert.deepEqual(mark(y), [['seal', true, at(S, 7)]]);
  assert.deepEqual(newOpenings(y.facts()).filter(o => o.host === H), []);
  // …and read once that tile is in sight
  y.look({ scout: true });
  assert.deepEqual(mark(y), [['landed', null, at(E, 22)]]);
  // the memory is of ONE march: the same host's next march, opened on that same tile while it is out of sight, was not seen opened
  const w = page(); fill(w, { hidden: false });
  w.log(depart(H, at(S, 7), TURN - 2, TURN), reveal(H, at(E, 22), TURN)); w.look({ scout: true });
  assert.deepEqual(mark(w), [['landed', null, at(E, 22)]]);
  w.look({ scout: false });
  w.clock.now = (TURN + 4) * BELL_SECS + 100;
  w.log(depart(H, at(S, 7), TURN + 2, TURN + 4), reveal(H, at(E, 22), TURN + 4)); w.look();
  assert.deepEqual(w.facts().due.filter(d => d.host === H).map(d => [d.arriveBell, !!d.opened]), [[TURN + 4, false]], 'its second march: sealed, its turn come');
  assert.deepEqual(mark(w), [['seal', true, at(S, 7)]]);
  // the memory is one viewer's: another viewer of this page (its wallet changed) has not seen that seal opened —
  // from the very look after the change, the page's log and the fog's view being what they were
  x.look({ scout: false });
  assert.deepEqual(mark(x), []);
  x.fs.wallet = { address: 'another wallet' };
  assert.deepEqual(mark(x), [['seal', true, at(S, 7)]], 'sealed, to the one who did not see it opened');
  x.look();
  assert.deepEqual(mark(x), [['seal', true, at(S, 7)]]);
  x.fs.wallet = undefined; x.look();
  assert.deepEqual(mark(x), [['seal', true, at(S, 7)]], 'and the first viewer\'s memory is not kept across another\'s');
  // …and one world's: the page pins another world (the same host's number, the same turn — another march)
  const z = page(); fill(z, { hidden: false });
  z.fs.pin = { gen: 1, cluster: 'localnet', programId: 'P', seasonId: 7 };
  z.log(depart(H, at(S, 7), TURN - 2, TURN), reveal(H, at(E, 22), TURN)); z.look({ scout: true });
  assert.deepEqual(mark(z), [['landed', null, at(E, 22)]]);
  z.look({ scout: false });
  assert.deepEqual(mark(z), []);
  z.fs.pin = { gen: 2, cluster: 'localnet', programId: 'P', seasonId: 8 }; z.look();
  assert.deepEqual(mark(z), [['seal', true, at(S, 7)]]);
  // ---- the viewer's own: a march of a host of the viewer's own village that another browser sealed (the board does not list it), opened out of sight
  const own = page(); fill(own, { hidden: false });
  const MY = idOf(MINE, 5);
  own.log(depart(MY, at(S, 30), TURN - 2, TURN), reveal(MY, at(U, 9), TURN)); own.look({ scout: true });
  assert.deepEqual(own.facts().due.filter(d => d.host === MY).map(d => [!!d.opened, d.faction]), [[true, 0]], 'the fog tells the viewer its own records wherever they are: the REVEAL is read');
  assert.deepEqual(own.cast().filter(a => a.id.endsWith(`:${MY}`)), [], 'no seal lies on the viewer\'s own village as one that waits to be opened');
  // (a page that cannot say what is the viewer's own does not have that REVEAL read: the seal lies there)
  const blunt = page(); fill(blunt, { hidden: false });
  blunt.fs.isMine = undefined;
  blunt.log(depart(MY, at(S, 30), TURN - 2, TURN), reveal(MY, at(U, 9), TURN)); blunt.look({ scout: true });
  assert.deepEqual(blunt.cast().filter(a => a.id.endsWith(`:${MY}`)).map(a => [a.kind, a.due]), [['seal', true]]);
});

/** A context that keeps every call by name and what it was made with, and everything that is set of it; it hands out gradients and measures words as a canvas would. */
function recorder() {
  const calls = [], gradient = () => ({ addColorStop() {} });
  const own = { calls, createRadialGradient: gradient, createLinearGradient: gradient, createPattern: () => ({}), measureText: text => ({ width: String(text).length * 7 }), getLineDash: () => [] };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : typeof k === 'string' ? (...a) => { calls.push([k, ...a.map(plain)]); } : undefined),
    set: (_, k, v) => { calls.push([`=${String(k)}`, plain(v)]); return true; },
  });
}
const plain = v => (typeof v === 'number' ? +v.toFixed(3) : typeof v === 'string' || typeof v === 'boolean' || v === null || v === undefined ? v ?? null : Array.isArray(v) ? v.map(plain) : typeof v);

/**
 * The living map on a page `x` (`page`, above), with nothing of a browser: a map that hands out the page's model, the
 * real effects engine on the test's clock, the real `startLiving`. While it lives the page's clock, timers, address
 * and document are the test's; `end()` gives them back. `fogTrial`: put on under the fog (the tests of THE RULES).
 * `trial`: the very word handed over as `fogTrial`, where a test asks what counts as one.
 * `intervals`: the page's repeating timers run (the look of a second among them).
 * `search`, `host`: the page's address (its query, and the name of the machine it is served from).
 * Besides what the living map asks of the engine (`said`, `added`), the stage keeps what the ENGINE then does to the
 * page: the tiles whose own labels it puts away and brings back (`hushes`: `[wall ms, "p,q,tile", away]`) and the
 * sounds it hands the page's audio (`sounds`: `[wall ms, name]`).
 */
function stage(x, { fogTrial = false, trial = undefined, intervals = false, motion = 'full', search = '', host = 'p3.localhost', rate = 1 } = {}) {
  const kept = new Map();
  const put = (k, v) => { kept.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
  const back = () => { for (const [k, d] of kept) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } kept.clear(); };
  let wall = 1_000_000, fxNow = 100, hooks = 0, hidden = false;
  const timers = [], ticks = [], said = [], added = [], bus = [], hushes = [], sounds = [];
  // (what is told on the page's own bus while the stage stands: a building done, a march that set out — the page's stage plays these)
  const offBus = ['moment', 'march:sealed'].map(type => busOn(type, e => bus.push([type, e?.kind ?? e?.name ?? null, String(e?.id ?? '')])));
  try {
    put('performance', { now: () => wall });
    put('setTimeout', (fn, ms = 0) => timers.push({ fn, at: wall + (Number.isFinite(ms) ? ms : 0), dead: false }));
    put('clearTimeout', id => { if (timers[id - 1]) timers[id - 1].dead = true; });
    put('setInterval', (fn, ms = 0) => (intervals ? timers.push({ fn, at: wall + ms, every: ms, dead: false }) : null));
    put('clearInterval', id => { if (id && timers[id - 1]) timers[id - 1].dead = true; });
    put('location', { search, hostname: host });
    put('document', { get hidden() { return hidden; } });
    // (the effects clock runs `rate` times as fast as the wall — 1 on a page; the effects' demo slows and speeds it. A sound is handed to the page's audio with a delay in WALL seconds: kept with it)
    const engine = createEngine({ clock: { now: () => fxNow, wall: () => wall, frozen: false, rate }, motion: () => motion, audio: () => ({ play: (name, o = {}) => { sounds.push([wall, name, Number(o.delay) || 0]); return true; } }) });
    installEffects(engine);
    const heard = new Proxy(engine, { get(t, k) {
      const v = t[k];
      if (k === 'onPaint') return (...a) => { hooks++; return v.apply(t, a); };
      if (k === 'play') return (name, a = {}) => { said.push([name, plainOf(a)]); return v.call(t, name, a); };
      if (k === 'add') return spec => { added.push(spec?.name ?? null); return v.call(t, spec); };
      return typeof v === 'function' ? v.bind(t) : v;
    } });
    const view = { ...placePoint(at(S, 30)), zoom: 1.15 }, size = { width: 1440, height: 900 };
    // (the engine's own map: it is told which tiles' labels to put away while a piece plays there — fx/engine.mjs syncPieces, at a frame)
    engine.mount({ map: { hideLabelsAt: (key, away) => hushes.push([wall, key, !!away]), setPiece() {} }, camera: () => view, size: () => size, groundInPainter: () => true, invalidate: () => {} });
    const label = recorder(), geo = () => tiltGeo(size, TILT.deg, TILT.perspective);
    const map = { source: () => x.model, art: { tiles: x.tiles, tokens: x.tokens }, stage: {}, openHold: null, piece: false, canvas: { getContext: () => label, dataset: {} }, dpr: () => 1, geo, hiddenLabels: new Map(), pileRise: () => null,
      standAt: () => null, tick() { ticks.push(wall); }, invalidate() { ticks.push(wall); },
      labelPass(z, screen = true) { const T = geo(); return createLabelPass({ nogo: [], zoom: z, bounds: screen ? { w: size.width, h: size.height } : null, screen: screen ? (px, py) => T.toBox((px - view.x) * z + size.width / 2, (py - view.y) * z + size.height / 2) : null }); } };
    const was = { source: map.source, labelPass: map.labelPass, onDraw: map.onDraw, afar: map.afar, art: Object.keys(map.art).sort(), keys: Object.keys(map).sort() };
    const living = startLiving({ map, engine: heard, fs: x.fs, ...(trial !== undefined ? { fogTrial: trial } : fogTrial ? { fogTrial: true } : {}) });
    const told = () => { const l = map.living; return l ? { cast: l.cast(), evidence: l.evidence(), drawn: l.drawn(), moments: l.moments() } : { cast: null, evidence: null, drawn: null, moments: null }; };
    return {
      map, living, was, said, added, ticks, timers, bus, hushes, sounds, engine: heard,
      get wall() { return wall; },
      /** The engine's particles: how many are alive at this moment of the effects clock, and how many it holds at all (alive or still to be launched). */
      particles: () => ({ alive: engine.particles.liveAt(fxNow), held: engine.particles.count }),
      /** `ms` go by and NO timer fires meanwhile — a tab in the background, whose timers the browser holds back: those that fell due fire late, at the next `pass`. */
      skip(ms) { wall += ms; fxNow += rate * ms / 1000; },
      /** Let `ms` go by in steps of a tenth of a second, a frame of the engine after each (it puts labels away and brings them back at a frame); the most particles alive at any of them. */
      frames(ms) { let most = 0; for (let i = 0; i < Math.round(ms / 100); i++) { this.pass(100); engine.frame(); most = Math.max(most, engine.particles.liveAt(fxNow)); } return most; },
      get hooks() { return hooks; },
      get repeating() { return timers.filter(t => !t.dead && t.every > 0).length; },
      /** The periods of the repeating timers that run, ms. */
      get periods() { return timers.filter(t => !t.dead && t.every > 0).map(t => t.every).sort((a, b) => a - b); },
      /** How many timers that fire once are still to fire. */
      get waiting() { return timers.filter(t => !t.dead && !(t.every > 0)).length; },
      /** The names of the pieces the effects engine is playing, or is about to. */
      playing: () => engine.playing(),
      /** What the living map's four readers say now (asked in this order: the first one asked may be what empties the others). */
      told,
      setHidden(h) { hidden = !!h; },
      /** Let `ms` go by, running the timers that fall due, each at its own moment. */
      pass(ms) {
        const to = wall + ms;
        for (;;) {
          const due = timers.filter(t => !t.dead && t.at <= to).sort((a, b) => a.at - b.at)[0];
          if (!due) break;
          const t = Math.max(wall, due.at);
          fxNow += rate * (t - wall) / 1000; wall = t;
          if (due.every > 0) due.at += due.every; else due.dead = true;
          due.fn();
        }
        fxNow += rate * (to - wall) / 1000; wall = to;
      },
      /**
       * One picture of the tile view, as the map makes it: its source, the engine's two passes inside the tile painter,
       * then its words (`onDraw`). Every call made on the three canvases, and — asked AFTER the picture is made — what
       * the living map's readers say (`unasked`: the readers are not asked at all).
       */
      near({ unasked = false } = {}) {
        const ground = recorder(), over = recorder(), from = label.calls.length;
        map.source();
        engine.paintGround(ground, { zoom: view.zoom, tiles: map.art.tiles });
        engine.paintOver(over, { zoom: view.zoom, tiles: map.art.tiles });
        map.onDraw?.(view, size, 'tile');
        return { ground: ground.calls, over: over.calls, words: label.calls.slice(from), ...(unasked ? {} : told()) };
      },
      /** One picture from afar — the middle distance (`'province'`) or the world chart —: its source, `afar` after the map's own far marks, then its words. (`still`: the map says its picture stands still — no frame is asked for after it.) */
      far(lod = 'province', zoom = 0.42, { unasked = false, still = true } = {}) {
        const ground = recorder(), from = label.calls.length;
        map.source();
        map.afar?.(ground, { zoom, lod, still });
        map.onDraw?.({ ...view, zoom }, size, lod);
        return { ground: ground.calls, words: label.calls.slice(from), ...(unasked ? {} : told()) };
      },
      end() { try { map.living?.stop?.(); living?.stop?.(); map.livingHeld?.stop?.(); } finally { offBus.forEach(f => { try { f?.(); } catch { /* the bus's own */ } }); back(); } },
    };
  } catch (e) { offBus.forEach(f => { try { f?.(); } catch { /* the bus's own */ } }); back(); throw e; }
}
const plainOf = o => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : typeof v === 'function' ? 'fn' : v)));
const staged = (x, o, run) => { const st = stage(x, o); try { return run(st); } finally { st.end(); } };
/** The living map of a stage that is meant to have one — said as an assertion where it has none (a page that was held off instead), not found out by a throw further down. */
const livingOf = st => { some(st.map.living, 'the living map is on this page'); return st.map.living; };
/** The art tile of a village, as the map's tile model has one (`lv`: what the map says of its level). */
const villageArt = (village, tile, owner, lv) => ({ ...placePoint(at(village, tile)), p: village.p, pq: village.q, idx: tile, site: village.site, state: 1, owner, lv, tier: 1, hero: false });

/**
 * Whether two things are the very same, and whether a thing is there at all — each said as a yes or a no: the
 * runner tells a failed comparison of two OBJECTS (a function, the living map's handle) as something other than a
 * failed assertion, and the tool that puts rewrites to this file (fog-mutants.mjs) then has no verdict.
 */
const same = (a, b, msg) => assert.equal(a === b, true, msg), none = (v, msg) => assert.equal(v === undefined || v === null, true, msg), some = (v, msg) => assert.equal(v !== undefined && v !== null, true, msg);

test('THE STOP: on a page under the fog the living map is not put on — the map is untouched, nothing is drawn, the page is asked again once a second; and it is put on when the page is no such page', () => {
  for (const fog of ['view', 'devnet', 'blind']) {
    const x = fill(page({ fog })).look({ scout: true });
    staged(x, { intervals: true }, st => {
      none(st.living, `${fog}: nothing is handed back`);
      none(st.map.living, 'no living map on the map'); none(globalThis.__wyllsLiving);
      assert.equal(st.map.livingHeld?.why, 'fog'); assert.equal(st.map.canvas.dataset.living, 'fog');
      assert.equal(st.hooks, 0, 'no painter of the living map hangs on the engine');
      same(st.map.source, st.was.source, 'the map\'s source'); same(st.map.labelPass, st.was.labelPass, 'its label pass'); none(st.map.onDraw); none(st.map.afar);
      assert.deepEqual(Object.keys(st.map.art).sort(), st.was.art); assert.deepEqual(Object.keys(st.map).sort(), [...st.was.keys, 'livingHeld'].sort());
      assert.deepEqual(st.periods, [HELD_EVERY_MS], 'one timer: the page is asked again, once a second');
      assert.deepEqual(st.ticks, [], 'the map is asked for no picture');
      for (const shot of [st.near(), st.far('province', 0.42), st.far('world', 0.2)]) { assert.deepEqual(shot.ground, []); assert.deepEqual(shot.over ?? [], []); assert.deepEqual(shot.words, []); }
      // asked again, and again: still such a page
      st.pass(HELD_EVERY_MS * 3 + 5);
      none(st.map.living); assert.equal(st.map.livingHeld?.why, 'fog'); assert.equal(st.hooks, 0);
      assert.deepEqual(st.playing(), []); assert.deepEqual(st.bus, []); assert.equal(st.waiting, 0);
      // a second call does not hold twice — and only a plain `true` is a trial: anything else that is not nothing is held off too
      none(startLiving({ map: st.map, engine: st.engine, fs: x.fs })); assert.equal(st.repeating, 1);
      for (const trial of [1, 'yes', {}, false, null]) { none(startLiving({ map: st.map, engine: st.engine, fs: x.fs, fogTrial: trial }), `fogTrial: ${JSON.stringify(trial)}`); none(st.map.living); }
      assert.equal(st.repeating, 1); assert.equal(st.hooks, 0);
      // the page turns out to be no such page (it never does on a real one; the stop must not outlive its reason) —
      // asked on a hidden page too
      const was = { localPlay: x.fs.localPlay, pin: x.fs.pin };
      delete x.fs.localPlay; delete x.fs.pin;
      st.setHidden(true);
      st.pass(HELD_EVERY_MS + 5);
      some(st.map.living, 'put on'); none(st.map.livingHeld); assert.equal(st.hooks, 2); assert.notEqual(st.map.canvas.dataset.living, 'fog');
      // …and a living map that was put on when a hold ended is no trial: its page turns out to be under the fog again, and it takes itself off again
      if (was.localPlay) x.fs.localPlay = was.localPlay; else x.fs.pin = was.pin;
      st.pass(1005);
      none(st.map.living, 'taken off again'); assert.equal(st.map.livingHeld?.why, 'fog'); same(st.map.source, st.was.source, 'the map\'s source');
      st.map.livingHeld?.stop();
      assert.equal(st.repeating, 0, 'the hold is stopped: no timer is left');
    });
  }
  // taken off while it is held: the page is not asked again
  const x = fill(page()).look();
  staged(x, { intervals: true }, st => {
    st.map.livingHeld?.stop();
    none(st.map.livingHeld); none(st.map.canvas.dataset.living); assert.equal(st.repeating, 0);
    delete x.fs.localPlay; st.pass(HELD_EVERY_MS * 2);
    none(st.map.living);
  });
  // a trial put on a map that is held ends the hold: one of the two is on the map, never both
  const t = fill(page()).look({ scout: true });
  staged(t, { intervals: true }, st => {
    assert.equal(st.map.livingHeld?.why, 'fog');
    const on = startLiving({ map: st.map, engine: st.engine, fs: t.fs, fogTrial: true });
    some(on, 'put on as a trial'); same(st.map.living, on, 'on the map');
    none(st.map.livingHeld, 'the hold is ended');
    st.pass(HELD_EVERY_MS * 2 + 5);
    same(st.map.living, on, 'a trial is not taken off'); none(st.map.livingHeld);
  });
});

test('THE STOP: the living map is held off a page that does not know its world yet — every page, as it opens — and put on when that page has read its season and is not under the fog; it is held off a page whose address asks for local play from the start', () => {
  // the page has not read its season: no pinned season, no record, no clock
  const x = fill(page({ fog: null })).look({ scout: true }), clock = x.fs.clock;
  x.fs.clock = undefined;
  staged(x, { intervals: true }, st => {
    none(st.living, 'nothing is handed back'); none(st.map.living);
    assert.equal(st.map.livingHeld?.why, 'world'); assert.equal(st.map.canvas.dataset.living, 'wait');
    assert.equal(st.hooks, 0); same(st.map.source, st.was.source, 'the map\'s source'); assert.deepEqual(Object.keys(st.map.art).sort(), st.was.art);
    assert.deepEqual(st.periods, [HELD_WORLD_MS], 'asked ten times a second');
    for (const shot of [st.near(), st.far()]) { assert.deepEqual(shot.ground, []); assert.deepEqual(shot.words, []); }
    st.pass(HELD_WORLD_MS * 5 + 1);
    none(st.map.living);
    // the season is read — and this page is not under the fog: put on with the next asking, on a hidden page too
    x.fs.clock = clock;
    st.setHidden(true);
    st.pass(HELD_WORLD_MS + 1);
    some(st.map.living, 'put on'); none(st.map.livingHeld); assert.equal(st.hooks, 2); assert.notEqual(st.map.canvas.dataset.living, 'wait');
  });
  // the season it reads says devnet (app.mjs loadSeason sets the pin and the season in one go): never put on, and asked more slowly from there
  const d = fill(page({ fog: null })).look({ scout: true }), dclock = d.fs.clock;
  d.fs.clock = undefined;
  staged(d, { intervals: true }, st => {
    assert.equal(st.map.livingHeld?.why, 'world');
    d.fs.pin = { cluster: 'devnet' }; d.fs.clock = dclock;
    st.pass(HELD_WORLD_MS + 1);
    none(st.map.living); assert.equal(st.map.livingHeld?.why, 'fog'); assert.equal(st.map.canvas.dataset.living, 'fog'); assert.equal(st.hooks, 0);
    assert.deepEqual(st.periods, [HELD_EVERY_MS]);
    st.pass(HELD_EVERY_MS * 2 + 5);
    none(st.map.living); assert.equal(st.hooks, 0); assert.deepEqual(Object.keys(st.map.art).sort(), st.was.art);
  });
  // an address that asks for local play: held as a page under the fog before the page says anything of itself (it says `localPlay` only when play starts)
  const l = fill(page({ fog: null })).look({ scout: true });
  staged(l, { intervals: true, search: '?living=1&localPlay=1' }, st => {
    none(st.living); assert.equal(st.map.livingHeld?.why, 'fog'); assert.equal(st.map.canvas.dataset.living, 'fog'); assert.equal(st.hooks, 0);
    st.pass(HELD_EVERY_MS * 3 + 5);
    none(st.map.living); assert.equal(st.hooks, 0);
  });
  // …and such an address with a world that is not known yet: under the fog goes first
  const u = fill(page({ fog: null })).look();
  u.fs.clock = undefined;
  staged(u, { intervals: true, search: '?localPlay=1' }, st => { assert.equal(st.map.livingHeld?.why, 'fog'); assert.deepEqual(st.periods, [HELD_EVERY_MS]); });
  // a page that carries that word and was NOT opened for local play — the page's own test asks more than the word —
  // is no page under the fog: it is put on once it knows its world. One served from another machine; and one that is
  // no play page, from the moment it says so (until then it is taken for one: the page says its mode as it boots)
  const away = fill(page({ fog: null })).look({ scout: true });
  staged(away, { intervals: true, search: '?living=1&localPlay=1', host: 'wylls.example' }, st => { some(st.map.living, 'put on: not this machine'); none(st.map.livingHeld); });
  const watch = fill(page({ fog: null })).look({ scout: true });
  staged(watch, { intervals: true, search: '?living=1&localPlay=1' }, st => {
    assert.equal(st.map.livingHeld?.why, 'fog');
    watch.fs.mode = 'spectate';
    st.pass(HELD_EVERY_MS + 5);
    some(st.map.living, 'put on: no play page'); none(st.map.livingHeld);
  });
  // the page has laid the fog's plain paper — a local test world's page does at boot, before it says `localPlay` of
  // itself, whatever its address — : held as a page under the fog, from the start
  const paper = fill(page({ fog: null })).look({ scout: true });
  try {
    setBlankChart(true);
    staged(paper, { intervals: true }, st => {
      none(st.living); assert.equal(st.map.livingHeld?.why, 'fog'); assert.equal(st.hooks, 0);
      st.pass(HELD_EVERY_MS * 2 + 5);
      none(st.map.living);
    });
  } finally { setBlankChart(false); }
  // a page that never reads its season (its herald does not answer) is never put on
  const mute = fill(page({ fog: null })).look();
  mute.fs.clock = undefined;
  staged(mute, { intervals: true }, st => { st.pass(60_000); none(st.map.living); assert.equal(st.map.livingHeld?.why, 'world'); assert.equal(st.hooks, 0); });
});

/**
 * A page without the fog with the living map on it and much in flight: seals lie; then their openings are read and
 * played, and a building of the viewer's own is done (the living map waits a moment to tell it on the page's bus).
 * `learns`: the page then learns that it is a devnet play page — its world changed under the living map. Returns
 * the stage as it is at that moment, with what was so just before (`before`). `trial`: the word the living map was
 * put on with (`stage`). `fresh` 'near' | 'far': a picture of the tile view, or one from afar that does not stand
 * still, is made just before that moment — the frame its moving figures ask for is still to come. `soon`: the
 * openings are read just after a turn has begun — the band of the turn's change is up, and they wait for it to clear
 * (fx/stage.mjs TOLL_CLEAR, some two seconds) —, and the page says so at once: their seals have not begun to break.
 */
function inFlight(run, { learns = true, trial = undefined, fresh = false, soon = false, rate = 1 } = {}) {
  const x = page({ fog: null }); fill(x);
  const later = x.fs.chronicle.filter(r => r.record.name === 'REVEAL');
  x.fs.chronicle = x.fs.chronicle.filter(r => r.record.name !== 'REVEAL');
  x.tiles.push(villageArt(THEIRS, 3, 2, 3), { ...villageArt(MINE, 30, 0, 3), hero: true });
  // (a building of the viewer's own village that is done thirty chain seconds from now)
  x.board.work = { p: MINE.p, q: MINE.q, site: MINE.site, tile: MINE.tile, tier: 1, production: Array(8).fill(0), queue: [{ kind: 1, item: 0, doneAt: NOW + 30 }] };
  x.look({ scout: true });
  return staged(x, { intervals: true, trial, rate }, st => {
    some(st.map.living, 'the living map is on this page: it knows its world, and is not under the fog');
    st.near();
    st.pass(400);
    if (soon) busEmit('bell', {});
    x.clock.now = NOW + 60; x.log(...later); x.look();
    const shot = st.near(), far = st.far();
    // (two and a half seconds on: what the openings let fly — sparks, shards, mist: the engine's own, which nothing
    // can take back — has fallen out; their rings and lines still play, and the building's telling still waits)
    if (!soon) st.pass(2500);
    if (fresh === 'near') st.near({ unasked: true });
    if (fresh === 'far') st.far('province', 0.42, { unasked: true, still: false });
    const before = { cast: shot.cast.length, drawn: far.drawn.length, moments: shot.moments.map(m => m.kind), playing: st.playing(), waiting: st.waiting, bus: st.bus.length, marks: st.map.source().s1.caravans.length,
      at: st.wall, particles: st.particles() };
    if (learns) x.fs.pin = { cluster: 'devnet' };
    return run(st, x, before);
  });
}

test('THE STOP: a living map that is on when its page turns out to be under the fog — the first picture after that, whichever it is and with no reader asked before it, draws nothing of the cast; the readers say nothing; its pieces are off the effects engine; its timers tell nothing; the recruits of an order of this browser\'s own are the stage\'s again from the moment the page says so; and the look of a second takes it off the map', () => {
  const quiet = calls => calls.every(c => c[0] === 'save' || c[0] === 'restore');
  /** What must be so from the moment the page says it — after `first(st)`, which is the first thing done then. */
  const after = first => inFlight((st, x, before) => {
    // (the scene is live: a cast, pictures, openings played and still playing, a timer waiting to tell the building done, a caravan the living map walks — whose mark the map is not given)
    assert.ok(before.cast > 15 && before.drawn > 10, `a cast (${before.cast}) and a far picture (${before.drawn} parts)`);
    assert.ok(before.moments.includes('opening') && before.moments.includes('train'));
    assert.ok(before.playing.some(n => n.startsWith('living:')), `pieces of the living map are playing: ${before.playing}`);
    assert.ok(before.waiting >= 1, 'a timer waits');
    assert.ok(before.marks < x.model.s1.caravans.length, 'the map is not given the marks of the caravans the cast walks');
    first(st);
    assert.deepEqual(st.told(), { cast: [], evidence: [], drawn: [], moments: [] }, 'the four readers');
    assert.deepEqual(st.playing(), [], 'nothing of the living map plays on');
    assert.equal(st.waiting, 0, 'no timer is left to fire');
    assert.equal(st.map.source().s1.caravans.length, x.model.s1.caravans.length, 'the map is given every caravan\'s mark again: the cast walks none');
    assert.equal(st.map.canvas.dataset.living, 'fog');
    // the look of a second — on a hidden page too —: taken off, the map is what it was, and held off
    st.setHidden(true);
    st.pass(1005);
    none(st.map.living, 'taken off'); none(globalThis.__wyllsLiving);
    same(st.map.source, st.was.source, 'the map\'s source'); same(st.map.onDraw, st.was.onDraw, 'its words'); same(st.map.afar, st.was.afar, 'its far marks'); same(st.map.labelPass, st.was.labelPass, 'its label pass');
    assert.deepEqual(Object.keys(st.map.art).sort(), st.was.art);
    assert.equal(st.map.livingHeld?.why, 'fog'); assert.equal(st.map.canvas.dataset.living, 'fog'); assert.deepEqual(st.periods, [HELD_EVERY_MS]);
    st.setHidden(false);
    for (const shot of [st.near(), st.far()]) { assert.deepEqual(shot.ground, []); assert.deepEqual(shot.words, []); }
    // nothing is told on the page's bus afterwards — the building that was done is not told by the living map
    st.pass(10_000);
    assert.equal(st.bus.length, before.bus, `told after the page said so: ${JSON.stringify(st.bus.slice(before.bus))}`);
    assert.deepEqual(st.playing(), []);
    // the handle the page had of it stops the hold too
    st.living.stop();
    none(st.map.livingHeld); assert.equal(st.repeating, 0);
  });
  // the first thing after the page says so: a far picture
  after(st => { const far = st.far('province', 0.42, { unasked: true }); assert.deepEqual(far.ground, [], 'nothing is laid from afar: not the map\'s own S1 marks either'); assert.deepEqual(far.words, []); });
  // …the world chart
  after(st => { const far = st.far('world', 0.2, { unasked: true }); assert.deepEqual(far.ground, []); assert.deepEqual(far.words, []); });
  // …a picture of the tile view (the two painters keep and give back the canvas, and draw nothing)
  after(st => { const near = st.near({ unasked: true }); assert.ok(quiet(near.ground) && quiet(near.over), JSON.stringify([near.ground, near.over])); assert.deepEqual(near.words, []); });
  // …a reader — each of the four, alone
  for (const reader of ['cast', 'evidence', 'drawn', 'moments']) after(st => assert.deepEqual(st.map.living[reader](), [], reader));
  // …the look of a second itself (no picture, no reader: the living map is off before either)
  inFlight((st, x, before) => { st.pass(1005); none(st.map.living); assert.deepEqual(st.playing(), []); assert.equal(st.waiting, 0); st.pass(10_000); assert.equal(st.bus.length, before.bus); });
  // (that the scene would have told the building done, had the page not said so: the same scene on a page that stays what it was)
  inFlight((st, x, before) => { st.pass(10_000); assert.deepEqual(st.bus.slice(before.bus).map(e => e.slice(0, 2)), [['moment', 'built']]); some(st.map.living); }, { learns: false });
  // the recruits of an order of this browser's own to train (fx/stage.mjs recruitsElsewhere — what the stage asks as
  // such an order lands): the living map's while it is on, on a page that stays what it was; the stage's again from
  // the moment the page says it is under the fog — before any picture, reader or look —, and still once the look of
  // a second has taken the living map off; the stage's again too where the living map is taken off by hand
  const TRAIN = { id: 'Train#1', name: 'Train', faction: 0, tile: { p: MINE.p, q: MINE.q, tile: MINE.tile } };
  inFlight(st => { assert.equal(recruitsElsewhere(TRAIN), false, 'the page says it: the stage\'s'); st.pass(1005); none(st.map.living); assert.equal(recruitsElsewhere(TRAIN), false, 'taken off by the look of a second: the stage\'s'); });
  inFlight(st => { assert.equal(recruitsElsewhere(TRAIN), true, 'a page that stays what it was: the living map\'s'); st.pass(1005); some(st.map.living); assert.equal(recruitsElsewhere(TRAIN), true, 'still on'); st.map.living.stop(); assert.equal(recruitsElsewhere(TRAIN), false, 'taken off by hand: the stage\'s'); }, { learns: false });
  // taken off by hand, a living map takes its pieces and its timers with it too
  inFlight((st, x, before) => { st.map.living.stop(); assert.deepEqual(st.playing(), []); assert.equal(st.waiting, 0); st.pass(10_000); assert.equal(st.bus.length, before.bus); none(st.map.livingHeld); }, { learns: false });
  // with pictures made just before the page says so, the frames their moving figures asked for are still to come:
  // they are asked no more — by the first picture, by a reader, and when the living map is taken off by hand
  for (const fresh of ['near', 'far']) {
    const frameWaits = before => assert.equal(before.waiting, 2, `${fresh}: the building's telling and one frame wait`);
    inFlight((st, x, before) => { frameWaits(before); st.far('province', 0.42, { unasked: true }); assert.equal(st.waiting, 0, `${fresh}: after a picture`); }, { fresh });
    inFlight((st, x, before) => { frameWaits(before); st.map.living.cast(); assert.equal(st.waiting, 0, `${fresh}: after a reader`); }, { fresh });
    inFlight((st, x, before) => { frameWaits(before); st.map.living.stop(); assert.equal(st.waiting, 0, `${fresh}: taken off by hand`); }, { fresh, learns: false });
  }
  // only a plain `true` is a trial: a living map put on with any other word is emptied and taken off as every other —
  // by its first picture, by its readers, by the look of a second
  for (const trial of [1, 'yes', {}]) {
    inFlight(st => { const far = st.far('province', 0.42, { unasked: true }); assert.deepEqual(far.ground, [], `fogTrial: ${JSON.stringify(trial)}`); assert.deepEqual(st.told(), { cast: [], evidence: [], drawn: [], moments: [] }); }, { trial });
    inFlight(st => { st.pass(1005); none(st.map.living, `taken off: fogTrial ${JSON.stringify(trial)}`); assert.equal(st.map.livingHeld?.why, 'fog'); }, { trial });
  }
  // (…and a plain `true` is one: it stays on such a page, and goes on drawing — the tests of THE RULES stand on that)
  inFlight(st => { const far = st.far('province', 0.42, { unasked: true }); assert.ok(far.ground.length > 0); st.pass(1005); some(st.map.living, 'a trial is not taken off'); }, { trial: true });
});

test('THE STOP: what the living map has asked of the effects engine for LATER does not come once its page says it is under the fog — no tile\'s labels are put away, no particle is launched, no sound is played, no timer is left', () => {
  /** What the engine did to the page after the moment `t0`: the tiles whose labels it put away or brought back, the sounds it played. */
  const since = (st, t0) => ({ hushes: st.hushes.filter(h => h[0] > t0).map(h => h.slice(1)), sounds: st.sounds.filter(s => s[0] > t0).map(s => s[1]) });
  /** The shimmers handed to the page's audio after `t0`: when each is to BEGIN (ms after `t0`: when it was handed over, and the delay it was handed over with) and how far ahead of that it was handed over (s). */
  const shimmers = (st, t0) => st.sounds.filter(s => s[0] > t0 && s[1] === 'shimmer').map(s => ({ begins: Math.round(s[0] + s[2] * 1000 - t0), ahead: +s[2].toFixed(3) }));
  // (the moments of the scene, in effect seconds from when the openings are read: the first seal's mist as the
  // turn's band clears; its shards, sparks and shimmer with its break; the second seal's a gap later)
  const MIST = TOLL_CLEAR, BREAK = TOLL_CLEAR + OPENING.break;
  assert.ok(MIST > LEAD_S * 4 && OPENING.break > LEAD_S && OPENING.gap < LEAD_S, 'the scene\'s moments lie where the cases below take them to lie');
  // the scene (`soon`): openings read while the turn's band is up — their seals break some two seconds on. What
  // comes of it on a page that stays what it was: labels put away where a seal breaks, shards and sparks, a shimmer —
  // each at the moment it was asked for: the shimmer is handed to the page's audio LEAD_S ahead, to begin then
  inFlight((st, x, before) => {
    assert.ok(before.playing.length > 6, `more than a handful of pieces are waiting to play: ${before.playing}`);
    assert.ok(PIECES_MAX >= before.playing.length * 8, 'and the handles kept have room for many times that');
    assert.deepEqual(before.particles, { alive: 0, held: 0 }, 'nothing is in the air yet, and nothing is handed to the engine\'s particles long before its moment');
    assert.ok(before.waiting >= 5, `the moments wait on timers of the living map's own (${before.waiting})`);
    st.pass((MIST - LEAD_S) * 1000 - 20);
    assert.deepEqual(st.particles(), { alive: 0, held: 0 }, 'not yet handed over');
    st.pass(40);
    assert.deepEqual([st.particles().alive, st.particles().held > 0], [0, true], 'handed over LEAD_S before its moment: held, not yet in the air');
    st.pass(LEAD_S * 1000);
    assert.ok(st.particles().alive > 0, 'in the air at its moment');
    const most = st.frames(6000), came = since(st, before.at);
    assert.ok(most >= 20, `particles fly (${most} at once)`);
    assert.ok(came.hushes.some(h => h[1] === true) && came.hushes.some(h => h[1] === false), `labels are put away and brought back: ${JSON.stringify(came.hushes)}`);
    assert.deepEqual(shimmers(st, before.at), [{ begins: Math.round(BREAK * 1000), ahead: LEAD_S }, { begins: Math.round((BREAK + OPENING.gap) * 1000), ahead: LEAD_S }], 'each seal\'s shimmer, to begin at its break');
  }, { soon: true, learns: false });
  // the page says so before any of it has begun — and the first thing after is a picture, a reader, or the look of a second
  const firsts = { 'a far picture': st => st.far('province', 0.42, { unasked: true }), 'a picture of the tile view': st => st.near({ unasked: true }), 'a reader': st => st.map.living.moments(), 'the look of a second': st => st.pass(1005) };
  for (const [what, first] of Object.entries(firsts)) {
    inFlight((st, x, before) => {
      first(st);
      assert.deepEqual(st.playing(), [], what); assert.equal(st.waiting, 0, `${what}: no timer is left`);
      const most = st.frames(6000), came = since(st, before.at);
      assert.equal(most, 0, `${what}: no particle is launched`); assert.deepEqual(st.particles(), { alive: 0, held: 0 });
      assert.deepEqual(came, { hushes: [], sounds: [] }, what);
      none(st.map.living); assert.equal(st.bus.length, before.bus);
    }, { soon: true });
  }
  // taken off by hand: the same
  inFlight((st, x, before) => { st.map.living.stop(); assert.equal(st.waiting, 0); const most = st.frames(6000); assert.equal(most, 0); assert.deepEqual(since(st, before.at), { hushes: [], sounds: [] }); }, { soon: true, learns: false });
  // ---- the price of handing over LEAD_S ahead: the page says so when the first seal's mist has just been handed
  // over — that mist still comes (the engine has it, and gives no handle), and nothing else does
  inFlight((st, x, before) => {
    st.pass((MIST - LEAD_S) * 1000 + 40);
    x.fs.pin = { cluster: 'devnet' };
    st.map.living.cast();
    assert.equal(st.waiting, 0, 'no timer is left');
    const most = st.frames(6000), came = since(st, before.at);
    assert.ok(most > 0 && most <= 9, `the nine puffs of mist that had been handed over, and no more (${most})`);
    assert.deepEqual(came, { hushes: [], sounds: [] });
    none(st.map.living);
  }, { soon: true, learns: false });
  // ---- a timer that fires LATE. A busy frame: up to LEAD_S late changes nothing — the moment is the engine's to
  // keep (the shimmers begin when they were to, handed over as far ahead as is left)
  inFlight((st, x, before) => {
    st.skip((BREAK - LEAD_S) * 1000 + 150);
    st.frames(3000);
    assert.deepEqual(shimmers(st, before.at).map(s => s.begins), [Math.round(BREAK * 1000), Math.round((BREAK + OPENING.gap) * 1000)]);
    assert.deepEqual(shimmers(st, before.at).map(s => s.ahead <= LEAD_S && s.ahead > 0), [true, true]);
  }, { soon: true, learns: false });
  // …later than its moment: particles are handed over with the moment they were asked for — in the air as old as
  // they are —; a sound begins when the timer fires, and is not played once its moment is more than LATE_S past
  inFlight(st => {
    st.skip(MIST * 1000 + 100);
    st.pass(1);
    assert.ok(st.particles().alive > 0, 'the first seal\'s mist, a tenth of a second old');
  }, { soon: true, learns: false });
  const heardWhen = late => inFlight((st, x, before) => { st.skip(BREAK * 1000 + late); st.pass(1); return shimmers(st, before.at).map(s => s.begins - Math.round(BREAK * 1000)); }, { soon: true, learns: false });
  assert.deepEqual(heardWhen(200), [200, 200], 'both seals\' shimmers, at once: the first a fifth of a second late, the second (due a gap later) less');
  assert.deepEqual(heardWhen(300), [300], 'the first is more than LATE_S past its moment: only the second');
  assert.deepEqual(heardWhen(450), [], 'both are');
  // …and long past (a tab that was in the background: the browser holds its timers back): no shards fly up and no
  // shimmer sounds where a seal broke a while ago
  inFlight((st, x, before) => {
    st.skip(5000);
    const most = st.frames(3000), came = since(st, before.at);
    assert.equal(most, 0, `five seconds with no timer fired: no particle flies (${most})`);
    assert.equal(came.sounds.includes('shimmer'), false, 'and no shimmer sounds');
    some(st.map.living, 'on a page that stays what it was the living map is on');
  }, { soon: true, learns: false });
  // ---- the timers follow the effects clock's pace: at twice the wall's pace (the effects' demo can set one) the
  // moments come in half the wall time, and are met
  inFlight((st, x, before) => {
    st.pass(MIST * 1000 / 2 + 30);
    assert.ok(st.particles().alive > 0, 'the first seal\'s mist is in the air at its moment');
    st.frames(3000);
    assert.deepEqual(shimmers(st, before.at), [{ begins: Math.round(BREAK * 1000 / 2), ahead: LEAD_S / 2 }, { begins: Math.round((BREAK + OPENING.gap) * 1000 / 2), ahead: LEAD_S / 2 }]);
  }, { soon: true, learns: false, rate: 2 });
  // ---- a living map with nothing to show and one thing waiting: a lone village whose building is just done (its
  // telling waits for the page's own). The page says so; the first reader lets that timer go at once
  const lone = page({ fog: null });
  lone.overview(S, { control: 0, keepTile: 44, villages: { 2: 0 } }); lone.province(S, {});
  lone.fs.holdings[0].reserve = [0, 0, 0, 0, 0, 0, 0, 0];
  lone.board.work = { p: MINE.p, q: MINE.q, site: MINE.site, tile: MINE.tile, tier: 1, production: Array(8).fill(0), queue: [{ kind: 1, item: 0, doneAt: NOW + 30 }] };
  lone.tiles.push({ ...villageArt(MINE, 30, 0, 3), hero: true });
  lone.look();
  staged(lone, { intervals: true }, st => {
    const living = livingOf(st);
    assert.deepEqual(st.near().cast.map(a => a.kind), ['build'], 'one building, and nothing else');
    st.pass(400);
    lone.clock.now = NOW + 60; lone.look();
    st.near({ unasked: true });
    assert.deepEqual(st.told(), { cast: [], evidence: [], drawn: [], moments: [] }, 'the building is done: nothing is shown, nothing was told yet');
    assert.equal(st.waiting, 1, 'its telling waits');
    lone.fs.pin = { cluster: 'devnet' };
    living.cast();
    assert.equal(st.waiting, 0, 'let go by the first reader, with nothing of a cast to empty');
    st.pass(10_000);
    assert.deepEqual(st.bus, []); none(st.map.living);
  });
});

test('THE RULES in the pictures: under the fog the things out of sight change no call on any canvas, nothing the page\'s readers say, nothing the engine is asked — near, from the middle distance, on the world chart, before and after the turn\'s seals are opened', () => {
  /** The pictures of one page over the moments of a turn: the seals lie; then their REVEAL records are read. `tower: false`: without the tower of another's that stands in S, in sight. */
  const run = (fog, hidden, { tower = true } = {}) => {
    const x = page({ fog }); fill(x, { hidden });
    if (!tower) x.raw.structures = x.raw.structures.filter(s => !(s.p === S.p && s.q === S.q));
    // (the REVEAL records come later: first the seals lie)
    const later = x.fs.chronicle.filter(r => r.record.name === 'REVEAL');
    x.fs.chronicle = x.fs.chronicle.filter(r => r.record.name !== 'REVEAL');
    // (the villages the tile view draws: the viewer's own; nation 2's in S, in sight; nation 4's in E, whose tile is out of sight —
    // and a host of nation 2 the map shows beside the viewer's village: at war, at the gates)
    x.tiles.push({ ...villageArt(MINE, 30, 0, 3), hero: true }, villageArt(THEIRS, 3, 2, 3), villageArt(BEYOND, 50, 4, 1));
    x.tokens.push({ ...placePoint(at(S, 31)), faction: 2, troops: 300, hosts: ['31'] }, { ...placePoint(at(S, 30)), faction: 0, troops: 300, hosts: ['910'] });
    x.look({ scout: true });
    return staged(x, { fogTrial: !!fog }, st => {
      livingOf(st);
      const shots = [st.near(), st.far('province', 0.42), st.far('world', 0.2)];
      st.pass(400);
      x.clock.now = NOW + 60; x.log(...later); x.look();
      shots.push(st.near(), st.far('province', 0.42), st.far('world', 0.2));
      st.pass(3000);
      shots.push(st.near());
      return { shots, said: [...st.said], added: [...st.added], on: !!st.map.living };
    });
  };
  const A = run('view', true), B = run('view', false);
  assert.equal(A.on, true, 'put on for the trial');
  A.shots.forEach((shot, i) => {
    for (const k of ['cast', 'evidence', 'drawn', 'moments', 'ground', 'over', 'words']) assert.deepEqual(shot[k], B.shots[i][k], `picture ${i}: ${k}`);
  });
  assert.deepEqual(A.said, B.said); assert.deepEqual(A.added, B.added);
  // that this says something: the pictures draw the cast, the opening is played, and the kinds are there — every
  // part a picture can draw of the cast but four: the figures of the reserve and of a worker at a scaffold (they
  // are the soldiers' pictures, and no picture loads here: their actors are in the cast, their lines are written),
  // and the forge, near and far (the viewer's own workshop: the head of this file)
  const parts = [...new Set(A.shots.flatMap(s => s.drawn.map(d => d.part)))].sort();
  assert.deepEqual(parts, ['await', 'cart', 'far:build', 'far:cart', 'far:host', 'far:landed', 'far:march', 'far:seal', 'far:tag', 'far:trace', 'landed', 'ring', 'road', 'seal', 'tag', 'threat', 'wait']);
  const kinds = [...new Set(A.shots.flatMap(s => s.cast.map(a => a.kind)))].sort();
  assert.deepEqual(kinds, ['await', 'build', 'cart', 'forming', 'host', 'landed', 'march', 'pending', 'reserve', 'seal', 'threat', 'trace']);
  // (the flags from the middle distance carry the marks of how their nations stand to the viewer's: an ally's — S's
  // relations —, a foe's; U's relations are of the things out of sight)
  assert.deepEqual([...new Set(A.shots.flatMap(s => s.drawn.filter(d => d.part === 'far:host' && d.rel).map(d => `${d.hosts.join()} ${d.rel}`)))].sort(), ['host:31 ally', 'host:51 hostile']);
  assert.ok(A.shots.every(s => s.ground.length > 0), 'every picture lays something');
  assert.deepEqual(A.shots[6].moments.filter(m => m.kind === 'opening').map(m => [m.host, m.played, m.to ?? null]), [[A3, true, at(S, 12)]], 'one opening is played: A3\'s, in sight');
  assert.deepEqual(A.shots[6].moments.filter(m => m.kind === 'train').map(m => [m.seq, m.played]).sort(), [['t0', true], ['t1', true]], 'the trainings played: in the viewer\'s own village and in the village in sight');
  // …and without the fog the same two worlds do NOT give the same: the things out of sight are told there
  const C = run(null, true), D = run(null, false);
  assert.notDeepEqual(C.shots[1].cast, D.shots[1].cast); assert.notDeepEqual(C.shots[1].ground, D.shots[1].ground);
  assert.notDeepEqual(C.shots[6].moments, D.shots[6].moments);
  // ---- the map's own S1 marks from afar (the map draws them near and not from afar; the living map lays them at the
  // middle distance): another's tower in sight IS laid — under the fog with a view, where the page's model has it,
  // and on a page without the fog
  assert.notDeepEqual(run('view', false, { tower: false }).shots[1].ground, B.shots[1].ground, 'under a view: the tower in sight is laid from afar');
  assert.notDeepEqual(run(null, false, { tower: false }).shots[1].ground, D.shots[1].ground, 'without the fog: the same');
});

test('THE RULES in the pictures, of what the page holds beyond the fog\'s copies — its Province records\' mirrors of their sites, its life of the villages —: a village out of sight whose mirror names its nation and whose life says it builds changes no picture, reader or ask; in sight a village\'s building is told with the nation its mirror names, as the map\'s own tile names it', () => {
  // (Unit 3d's paper, 7-2 の 11: two things the facts read under the fog do not come through the fog's copies — the
  // page's `fs.life` (people/life.mjs: the last BUILD of every village, read from the whole log) for others'
  // buildings, and a Province's own mirror of its sites, read before the fog's copy of its ring for whose a village
  // is. Both feed only what the cast cuts by the sight of its own tile, and in sight the fog's copies say what the
  // page's own say. The Province records of the other tests carry no mirror: there whose a village is was read from
  // the rings alone)
  const mirror = villages => Array.from({ length: 12 }, (_, j) => (j in villages ? { state: 1, faction: villages[j], tier: 1 } : { state: 0 }));
  /** The pictures of one page over a turn, as the test of THE RULES in the pictures takes them; `sites`: the mirrors of its Province records, `{"p,q": {site: nation}}`. */
  const run = (hidden, sites) => {
    const x = page({ fog: 'view' }); fill(x, { hidden });
    for (const [key, villages] of Object.entries(sites)) { const env = x.fs.provinces.get(key); if (env) env.province = { ...env.province, siteMirror: mirror(villages) }; }
    const later = x.fs.chronicle.filter(r => r.record.name === 'REVEAL');
    x.fs.chronicle = x.fs.chronicle.filter(r => r.record.name !== 'REVEAL');
    x.tiles.push({ ...villageArt(MINE, 30, 0, 3), hero: true }, villageArt(THEIRS, 3, 2, 3), villageArt(BEYOND, 50, 4, 1));
    x.look({ scout: true });
    const builds = x.cast().filter(a => a.kind === 'build').map(a => [a.id, a.faction]);
    return staged(x, { fogTrial: true }, st => {
      livingOf(st);
      const shots = [st.near(), st.far('province', 0.42), st.far('world', 0.2)];
      st.pass(400);
      x.clock.now = NOW + 60; x.log(...later); x.look();
      shots.push(st.near(), st.far('province', 0.42));
      return { shots, said: [...st.said], added: [...st.added], builds };
    });
  };
  // (S's two villages are in sight; E's village is on a tile never in sight, U's in a Province never seen)
  const seen = { [keyOf(S)]: { 0: 2, 2: 0 } }, out = { [keyOf(E)]: { 1: 4 }, [keyOf(U)]: { 0: 3 } };
  const A = run(true, { ...seen, ...out }), B = run(false, seen);
  A.shots.forEach((shot, i) => {
    for (const k of ['cast', 'evidence', 'drawn', 'moments', 'ground', 'over', 'words']) assert.deepEqual(shot[k], B.shots[i][k], `picture ${i}: ${k}`);
  });
  assert.deepEqual([A.said, A.added], [B.said, B.added]);
  // …whatever the mirrors out of sight say
  const C = run(true, { ...seen, [keyOf(E)]: { 1: 5 }, [keyOf(U)]: { 0: 5 } });
  C.shots.forEach((shot, i) => assert.deepEqual(shot, A.shots[i], `picture ${i}, the mirrors out of sight saying another nation`));
  // that this says something: the building in sight is told, with the nation its mirror names — and a mirror in
  // sight that names another names that one, as the map's own tile would
  assert.deepEqual(A.builds, [['build:1,0,0:0', 2]]);
  assert.deepEqual(run(true, { ...out, [keyOf(S)]: { 0: 5, 2: 0 } }).builds, [['build:1,0,0:0', 5]]);
  assert.ok(A.shots.some(s => s.drawn.some(d => d.part === 'far:build')), 'the building in sight is drawn from afar');
});

test('THE RULES in the pictures, before the fog has a view: nothing of the cast, and of the map\'s own S1 marks from afar only the viewer\'s own — no vault, no tower, no caravan of another\'s, wherever it stands', () => {
  /** `hidden`: with the things in U and the rest out of sight; `own`: with a vault of the viewer's own; `others`: with what stands of others in S — a tower, a caravan's mark. */
  const run = (hidden, own, { others = true } = {}) => {
    const x = page({ fog: 'blind' }); fill(x, { hidden });
    if (own) x.raw.vaults.push({ ...at(S, 31), own: true, kind: 'vault', faction: 0 });
    if (!others) { x.raw.structures = x.raw.structures.filter(s => !(s.p === S.p && s.q === S.q)); x.raw.caravans = x.raw.caravans.filter(c => !(c.ownerTag === 'x' && c.seq === 2)); }
    x.tiles.push(villageArt(THEIRS, 3, 2, 3));
    x.look();
    return staged(x, { fogTrial: true }, st => ({ shots: [st.near(), st.far('province', 0.42), st.far('world', 0.2)], said: [...st.said], added: [...st.added], model: { vaults: x.model.s1.vaults.length, structures: x.model.s1.structures.length, caravans: x.model.s1.caravans.length } }));
  };
  const A = run(true, false), B = run(false, false);
  A.shots.forEach((shot, i) => { for (const k of ['cast', 'evidence', 'drawn', 'moments', 'ground', 'over', 'words']) assert.deepEqual(shot[k], B.shots[i][k], `picture ${i}: ${k}`); });
  for (const shot of A.shots) { assert.deepEqual(shot.cast, []); assert.deepEqual(shot.drawn, []); assert.deepEqual(shot.moments, []); }
  assert.deepEqual(A.said, []); assert.deepEqual(A.added, []);
  // the map's model is not cut before the fog has a view (app.mjs s1MarksNow) — another's vault in U, towers in S and U and the marks of three caravans are in it —, and none of them is laid: with or without them the far pictures are the same
  assert.deepEqual(A.model, { vaults: 1, structures: 2, caravans: 2 }); assert.deepEqual(B.model, { vaults: 0, structures: 1, caravans: 1 });
  const bare = run(false, false, { others: false });
  assert.deepEqual(bare.model, { vaults: 0, structures: 0, caravans: 0 });
  for (const i of [1, 2]) assert.deepEqual(A.shots[i].ground, bare.shots[i].ground, `picture ${i}: nothing of another's is laid`);
  // …and the viewer's own vault is
  const mine = run(true, true);
  assert.notDeepEqual(mine.shots[1].ground, A.shots[1].ground, 'the viewer\'s own vault is laid at the middle distance');
  assert.deepEqual(run(false, true, { others: false }).shots[1].ground, mine.shots[1].ground, '…and nothing else is');
});

test('THE RULES at a village: a training is played only where the village\'s own tile is in sight by the facts — whatever the map\'s tile says of its level', () => {
  const run = (fog, lv) => {
    const x = page({ fog }); fill(x, { hidden: false });
    // (the map's tile of nation 4's village in E says `lv` — its tile, 50, is out of sight by the survey)
    x.tiles.push(villageArt(THEIRS, 3, 2, 3), { ...villageArt(BEYOND, 50, 4, lv), ...(lv === undefined ? { lv: undefined } : {}) });
    x.look({ scout: true });
    return staged(x, { fogTrial: !!fog }, st => { const living = livingOf(st); st.near(); return living.moments().filter(m => m.kind === 'train').map(m => m.seq).sort(); });
  };
  assert.deepEqual(run('view', 1), ['t1']);
  assert.deepEqual(run('view', 3), ['t1'], 'the map\'s tile says in sight; the facts do not');
  assert.deepEqual(run('view', undefined), ['t1'], 'the map\'s tile says nothing');
  // without the fog the map's tile is what is asked (as before the fog was read)
  assert.deepEqual(run(null, 1), ['t1']);
  assert.deepEqual(run(null, 3), ['t1', 't3']);
  assert.deepEqual(run(null, undefined), ['t1', 't3']);
  // a village whose tile was SEEN BEFORE is not in sight: nation 4's on E tile 20, beside the scout while it stands there
  const NEAR = { ...E, site: 5 };
  const seenBefore = (fog, scout) => {
    const x = page({ fog }); fill(x, { hidden: false });
    x.overview(E, { control: 4, keepTile: 21, villages: { 1: 4, 5: 4 } });
    x.log(train('t5', NEAR));
    // (the map's tile says "in sight" in both: a tile model made a moment before the scout left)
    x.tiles.push(villageArt(THEIRS, 3, 2, 3), villageArt(NEAR, 20, 4, 3));
    x.look({ scout: true });
    if (!scout) x.look({ scout: false });
    return staged(x, { fogTrial: !!fog }, st => { const living = livingOf(st); st.near(); return { level: x.fs.fog?.survey.levelOf(E.p, E.q, 20) ?? x.model.survey.levelOf(E.p, E.q, 20), played: living.moments().filter(m => m.kind === 'train').map(m => m.seq).sort() }; });
  };
  assert.deepEqual(seenBefore('view', true), { level: 3, played: ['t1', 't5'] });
  assert.deepEqual(seenBefore('view', false), { level: 2, played: ['t1'] }, 'seen before, not in sight: not played');
  assert.deepEqual(seenBefore(null, false), { level: 2, played: ['t1', 't5'] }, 'without the fog the map\'s tile is what is asked');
});
