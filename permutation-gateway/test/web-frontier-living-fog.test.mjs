// The living map under the fog of war (permutation-server/web/frontier/map/fog.mjs: a local test world, a devnet play
// page). Two things are held here, and they are two different things:
//
//   THE STOP   on a page under the fog the living map is NOT put on the map, whatever the address says (living/
//              facts.mjs LIVING_UNDER_FOG is off; living/index.mjs holdOff): the map is untouched, the page is asked
//              again once a second, a living map that is on takes itself off when its page turns out to be such a
//              page — and from the very picture in which the page says so it draws nothing of its cast.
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
//   - the viewer's own building and its own workshop: they are read from the viewer's own Holding by code that has no
//     branch for the fog (web-frontier-living-actors.test.mjs, -workshop.test.mjs hold them).
//   - what the engine's pieces draw over the board (the top layer): which pieces are added, and what is said, is read.
//   - a fog whose own survey and the map's survey differ for longer than a frame (one test sets them apart by hand).
// (This file runs the page's own modules. Run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-fog.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BELL_SECS } from '../../permutation-server/web/frontier/clock.mjs';
import { hostId, hostParts } from '../../permutation-server/web/frontier/faddr.mjs';
import { fastestPath, pack, stepSecsOf } from '../../permutation-server/web/frontier/fcaravan.mjs';
import { locate, ringOf, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { DEVNET_FOG, LOCAL_FOG, createFogger, fogActive } from '../../permutation-server/web/frontier/map/fog.mjs';
import { createLabelPass } from '../../permutation-server/web/frontier/map/labelpass.mjs';
import { placePoint } from '../../permutation-server/web/frontier/map/opening.mjs';
import { anchorsOf, buildSurvey } from '../../permutation-server/web/frontier/map/survey.mjs';
import { TILT, tiltGeo } from '../../permutation-server/web/frontier/map/tilt.mjs';
import { departuresAt } from '../../permutation-server/web/frontier/people/scene.mjs';
import { castOf, newOpenings } from '../../permutation-server/web/frontier/living/actors.mjs';
import { turnsOnRoad } from '../../permutation-server/web/frontier/living/carts.mjs';
import { LIVING_UNDER_FOG, fogBars, fogOf, readFacts } from '../../permutation-server/web/frontier/living/facts.mjs';
import { HELD_EVERY_MS, startLiving } from '../../permutation-server/web/frontier/living/index.mjs';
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
  const x = { fs, model, board, clock, raw, clashes, tiles: [] };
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
  /** The page holds Province `prov`: its roster, and — `fight` — the turn it was last resolved through with an engagement. */
  x.province = (prov, { entries = [], fight = null } = {}) => fs.provinces.set(keyOf(prov), { world: 'w', bell: TURN, province: { p: prov.p, q: prov.q, entries, sites: [...LAYOUT], passableMask: ALL, roughMask: '0', roadMask: '0', ...(fight === null ? {} : { resolveSummary: { bell: fight, engagements: 1 } }) } });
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
 *   land      who holds U, and who holds W (W's keep is on a tile out of sight)
 *   fights    in W on tile 5 (in sight; W's keep is not: the fog does not offer that clash), in U
 *   caravans  y4 inside S (the map's model has no mark of it), z5 inside U, x3 from S to N's middle (out of sight)
 *   marks     a vault of another's in U
 * and always, of others, in sight: a build, a training and the marches A1 (on the road), A2 (due), A3 (opened: it
 * arrived on S tile 12), A4 (due; left S tile 6), A5 (left N tile 40, out of sight; opened: it arrived on S tile 16)
 * of nation 2's village in S; a training in nation 4's village in E (the log tells it: E has tiles in sight; its own
 * tile is not); hosts in S and — round the scout — in E; fights in S (tile 12) and in E (tile 22 another's, tile 23
 * the scout's own); the caravan x2 inside S; a structure of another's in S. The viewer's own: its reserve, a host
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
  x.province(S, { entries: [entry('31', 20, 2)], fight: TURN - 2 });
  x.clash(S, TURN - 2, [['601', 12]]);
  x.province(E, { entries: [entry('51', 21, 4), ...(hidden ? [entry('52', 50, 4)] : [])], fight: TURN - 2 });
  x.clash(E, TURN - 2, [['602', 22], [SCOUT_ID, 23]]);
  x.province(N, { entries: [] });
  x.province(W, { entries: [], fight: hidden ? TURN - 2 : null });
  if (hidden) { x.clash(W, TURN - 2, [['603', 5]]); x.province(U, { entries: [entry('41', 20, 3)], fight: TURN - 2 }); x.clash(U, TURN - 2, [['604', 9]]); }
  x.build(THEIRS);
  if (hidden) { x.build(STRANGE); x.build({ ...Q, site: 4 }); x.build(BEYOND); }
  x.log(depart(A1, at(S, 3), TURN - 1, TURN + 1), depart(A2, at(S, 4), TURN - 2, TURN), depart(A3, at(S, 5), TURN - 2, TURN), depart(A4, at(S, 6), TURN - 2, TURN), depart(A5, at(N, 40), TURN - 2, TURN),
    reveal(A3, at(S, 12), TURN), reveal(A5, at(S, 16), TURN), train('t1', THEIRS), train('t3', BEYOND), ...(blind ? [] : [train('t0', MINE)]));
  if (hidden) x.log(depart(B1, at(U, 3), TURN - 1, TURN + 1), depart(B2, at(U, 4), TURN - 2, TURN), depart(B3, at(U, 5), TURN - 2, TURN), reveal(B3, at(S, 14), TURN), reveal(A4, at(U, 9), TURN), train('t2', STRANGE));
  x.caravan('x', 2, at(S, 20), at(S, 40), { own: false });
  if (!blind) x.caravan('me', 1, at(S, 30), at(N, 30), { own: true });
  if (hidden) { x.caravan('x', 3, at(S, 30), at(N, 30), { own: false }); x.caravan('y', 4, at(S, 12), at(S, 42), null); x.caravan('z', 5, at(U, 20), at(U, 40), null); }
  x.raw.structures.push({ ...at(S, 33), own: false, kind: 'tower' });
  if (!blind) x.raw.vaults.push({ ...at(S, 31), own: true });
  if (hidden) x.raw.vaults.push({ ...at(U, 31), own: false });
  if (!blind) {
    x.board.hosts.push({ id: '910', holding: 0, village: at(S, MINE.tile), ...at(S, MINE.tile), unit: 0, troops: 300, state: 2, standing: false, forming: true, sealed: false, stamina: 120, readyBell: 0, fromBell: TURN + 1, home: true });
    x.board.marches.push({ host: '911', known: true, hexes: [tileHex(S.p, S.q, 30), tileHex(S.p, S.q, 31), tileHex(S.p, S.q, 32)], departBell: TURN, arriveBell: TURN + 2, arrived: false });
  }
  return x;
}
/** The viewer's own, and what is in sight of others — under the fog with the scout in E, far facts: the whole cast. */
const OWN = Object.freeze(['cart:me:1', 'forming:910', `host:${SCOUT_ID}`, 'march:911', 'reserve:1,0,2', 'trace:2,-1,23']);
const SEEN = Object.freeze(['border:1', 'border:2', 'border:4', 'build:1,0,0:0', 'cart:x:2', 'host:31', 'host:51', `landed:${A3}`, `landed:${A5}`, `seal:${A1}`, `seal:${A2}`, `seal:${A4}`, 'trace:1,0,12', 'trace:2,-1,22']);
/** What the same records give besides WITHOUT the fog — none of it in sight —, and the one actor they do not give then (A4's seal: without the fog the page reads that it was opened). */
const UNFOGGED = Object.freeze(['border:3', 'border:5', 'build:0,0,4:0', 'cart:x:3', 'cart:y:4', 'cart:z:5', `landed:${B3}`, 'trace:1,1,5']);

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
});

test('under the fog, with a view: the cast is the viewer\'s own and what is in sight — and the things out of sight change nothing of it; without the fog the same records give more', () => {
  const A = fill(page()).look({ scout: true }), B = fill(page(), { hidden: false }).look({ scout: true });
  const castA = A.cast(), castB = B.cast();
  assert.deepEqual(ids(castA), [...OWN, ...SEEN].sort());
  assert.deepEqual(castA, castB, 'what is out of sight is in no field of any actor');
  assert.equal(A.facts().fog, 'view');
  // the tile view's cast (no borders, no traces: marks of the far views) is cut the same
  assert.deepEqual(ids(A.cast({ far: false })), [...OWN, ...SEEN].filter(id => !/^(border|trace):/.test(id)).sort());
  assert.deepEqual(A.cast({ far: false }), B.cast({ far: false }));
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

test('under the fog, before the fog has a view (no village yet: no vision): nothing of anyone is told — borders and caravans neither, which the survey alone does not cut', () => {
  const A = fill(page({ fog: 'blind' })).look(), B = fill(page({ fog: 'blind' }), { hidden: false }).look();
  assert.equal(A.fs.fog.on, false); assert.equal(A.facts().fog, 'blind');
  assert.deepEqual(A.cast(), []);
  assert.deepEqual(A.cast({ far: false }), []);
  assert.deepEqual(B.cast(), []);
  assert.deepEqual(newOpenings(A.facts()), []); assert.deepEqual(A.facts().trains, []); assert.deepEqual(A.facts().due, []); assert.deepEqual(A.facts().borders, []); assert.deepEqual(A.facts().carts, []);
  // the same page without the fog: the survey has nothing in sight either, and still the borders and the caravans are told
  const C = fill(page({ fog: null })).look();
  C.fs.holdings = []; C.look();
  assert.deepEqual(ids(C.cast()).filter(id => /^(border|cart):/.test(id)), ['border:1', 'border:2', 'border:3', 'border:4', 'border:5', 'cart:me:1', 'cart:x:2', 'cart:x:3', 'cart:y:4', 'cart:z:5']);
  // a view that is not one (the page's fog says on, and has no survey): as none
  A.fs.fog = { on: true }; assert.deepEqual(A.cast(), []);
  A.fs.fog = undefined; assert.deepEqual(A.cast(), []);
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
  // (without the fog a place that is no tile is asked of its Province: a village whose tile the page does not know shows where the Province has a tile in sight — `UNFOGGED` has it, 'build:0,0,4:0')
  const C = fill(page({ fog: null })).look({ scout: true });
  assert.equal(C.facts().sight(Q.p, Q.q, undefined), 3);
});

test('under the fog a border rings the land as the fog shows it: a Province in sight by its holder now, one seen before by its holder then, one never seen by none', () => {
  const lands = c => c.filter(a => a.kind === 'border').map(a => [a.faction, a.land]);
  const A = fill(page()).look({ scout: true });
  assert.deepEqual(lands(A.cast()), [[1, ['0,0']], [2, ['2,0']], [4, ['2,-1']]]);
  // the scout leaves E; then E's keep falls to nation 3, out of sight
  A.look({ scout: false });
  A.overview(E, { control: 3, keepTile: 21, villages: { 1: 4 } });
  A.look();
  assert.deepEqual(lands(A.cast()), [[1, ['0,0']], [2, ['2,0']], [4, ['2,-1']]], 'E as it was last seen: nation 4\'s');
  // the scout comes back: E is nation 3's
  A.look({ scout: true });
  assert.deepEqual(lands(A.cast()), [[1, ['0,0']], [2, ['2,0']], [3, ['2,-1']]]);
  // without the fog the same page says who holds every Province the rings list, seen or not
  const C = fill(page({ fog: null })).look({ scout: true });
  C.look({ scout: false }); C.overview(E, { control: 3, keepTile: 21, villages: { 1: 4 } }); C.look();
  assert.deepEqual(lands(C.cast()), [[1, ['0,0']], [2, ['2,0']], [3, ['2,-1', '3,-1']], [5, ['1,1']]]);
  // …and when it leaves again, E stays as it was seen THEN: nation 3's
  A.look({ scout: false });
  assert.deepEqual(lands(A.cast()), [[1, ['0,0']], [2, ['2,0']], [3, ['2,-1']]]);
  // the map's own holder of a Province (its keeps' book) is taken where it has one, under the fog too
  assert.deepEqual(lands(castOf(A.facts({ holderOf: (p, q) => (p === N.p && q === N.q ? 5 : null) }))), [[1, ['0,0']], [3, ['2,-1']], [5, ['2,0']]]);
  // no border in a cast made for the tile view, and none where the nations' table was not read
  assert.deepEqual(lands(A.cast({ far: false })), []);
  A.fs.s1.nations.stances = null; assert.deepEqual(lands(A.cast()), []);
});

test('under the fog no ghost of a fight is kept: another\'s trace is told only while its tile is in sight now and the fog offers that clash now; the viewer\'s own stays', () => {
  const traces = (x, fought) => x.cast({ fought }).filter(a => a.kind === 'trace').map(a => [a.id, a.own]);
  const fogged = fill(page()).look({ scout: true }), plain = fill(page({ fog: null })).look({ scout: true });
  const mf = createTraces(), mp = createTraces();
  assert.deepEqual(traces(fogged, mf), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:2,-1,22', false]]);
  // (without the fog W's fight is told too: its tile was in sight when the page first held the record. Under the fog W's keep is out of sight, and the fog does not offer that clash)
  assert.deepEqual(traces(plain, mp), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:1,1,5', false], ['trace:2,-1,22', false]]);
  // the scout leaves E: its tiles are seen before, not in sight
  fogged.look({ scout: false }); plain.look({ scout: false });
  assert.deepEqual(traces(fogged, mf), [['trace:2,-1,23', true], ['trace:1,0,12', false]], 'the fight on E tile 22 is no longer told; the scout\'s own on tile 23 is');
  assert.deepEqual(traces(plain, mp), [['trace:2,-1,23', true], ['trace:1,0,12', false], ['trace:1,1,5', false], ['trace:2,-1,22', false]], 'without the fog a trace that was seen stays');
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
  B.fs.fog = { ...view, seen: () => { throw new Error('no rule'); } };
  assert.deepEqual(due(B), [[A2, false], [A3, false], [A4, false], [A5, false]].sort()); assert.deepEqual(B.facts().trains, []);
  B.fs.fog = { ...view, seen: () => 1 };
  assert.deepEqual(B.facts().trains, []);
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
  G.fs.fog = { ...G.fs.fog, overviews: new Map() };
  assert.deepEqual(garrisons(G), [['31', false], ['32', false], ['51', false]]);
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
 * `intervals`: the page's repeating timers run (the look of a second among them).
 */
function stage(x, { fogTrial = false, intervals = false, motion = 'full', search = '' } = {}) {
  const kept = new Map();
  const put = (k, v) => { kept.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
  const back = () => { for (const [k, d] of kept) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } kept.clear(); };
  let wall = 1_000_000, fxNow = 100, hooks = 0;
  const timers = [], ticks = [], said = [], added = [];
  try {
    put('performance', { now: () => wall });
    put('setTimeout', (fn, ms = 0) => timers.push({ fn, at: wall + (Number.isFinite(ms) ? ms : 0), dead: false }));
    put('clearTimeout', id => { if (timers[id - 1]) timers[id - 1].dead = true; });
    put('setInterval', (fn, ms = 0) => (intervals ? timers.push({ fn, at: wall + ms, every: ms, dead: false }) : null));
    put('clearInterval', id => { if (id && timers[id - 1]) timers[id - 1].dead = true; });
    put('location', { search });
    put('document', { hidden: false });
    const engine = createEngine({ clock: { now: () => fxNow, wall: () => wall, frozen: false, rate: 1 }, motion: () => motion, audio: () => ({ play: () => true }) });
    installEffects(engine);
    const heard = new Proxy(engine, { get(t, k) {
      const v = t[k];
      if (k === 'onPaint') return (...a) => { hooks++; return v.apply(t, a); };
      if (k === 'play') return (name, a = {}) => { said.push([name, plainOf(a)]); return v.call(t, name, a); };
      if (k === 'add') return spec => { added.push(spec?.name ?? null); return v.call(t, spec); };
      return typeof v === 'function' ? v.bind(t) : v;
    } });
    const view = { ...placePoint(at(S, 30)), zoom: 1.15 }, size = { width: 1440, height: 900 };
    engine.mount({ map: null, camera: () => view, size: () => size, groundInPainter: () => true, invalidate: () => {} });
    const label = recorder(), geo = () => tiltGeo(size, TILT.deg, TILT.perspective);
    const map = { source: () => x.model, art: { tiles: x.tiles, tokens: [] }, stage: {}, openHold: null, piece: false, canvas: { getContext: () => label, dataset: {} }, dpr: () => 1, geo, hiddenLabels: new Map(), pileRise: () => null,
      standAt: () => null, tick() { ticks.push(wall); }, invalidate() { ticks.push(wall); },
      labelPass(z, screen = true) { const T = geo(); return createLabelPass({ nogo: [], zoom: z, bounds: screen ? { w: size.width, h: size.height } : null, screen: screen ? (px, py) => T.toBox((px - view.x) * z + size.width / 2, (py - view.y) * z + size.height / 2) : null }); } };
    const was = { source: map.source, labelPass: map.labelPass, onDraw: map.onDraw, afar: map.afar, art: Object.keys(map.art).sort(), keys: Object.keys(map).sort() };
    const living = startLiving({ map, engine: heard, fs: x.fs, ...(fogTrial ? { fogTrial: true } : {}) });
    const told = () => { const l = map.living; return l ? { cast: l.cast(), evidence: l.evidence(), drawn: l.drawn(), moments: l.moments() } : { cast: null, evidence: null, drawn: null, moments: null }; };
    return {
      map, living, was, said, added, ticks, timers, engine: heard,
      get hooks() { return hooks; },
      get repeating() { return timers.filter(t => !t.dead && t.every > 0).length; },
      /** Let `ms` go by, running the timers that fall due, each at its own moment. */
      pass(ms) {
        const to = wall + ms;
        for (;;) {
          const due = timers.filter(t => !t.dead && t.at <= to).sort((a, b) => a.at - b.at)[0];
          if (!due) break;
          const t = Math.max(wall, due.at);
          fxNow += (t - wall) / 1000; wall = t;
          if (due.every > 0) due.at += due.every; else due.dead = true;
          due.fn();
        }
        fxNow += (to - wall) / 1000; wall = to;
      },
      /** One picture of the tile view, as the map makes it: its source, the engine's two passes inside the tile painter, then its words (`onDraw`). Every call made on the three canvases, and what the living map says of the picture. */
      near() {
        const ground = recorder(), over = recorder(), from = label.calls.length;
        map.source();
        engine.paintGround(ground, { zoom: view.zoom, tiles: map.art.tiles });
        engine.paintOver(over, { zoom: view.zoom, tiles: map.art.tiles });
        map.onDraw?.(view, size, 'tile');
        return { ground: ground.calls, over: over.calls, words: label.calls.slice(from), ...told() };
      },
      /** One picture from afar — the middle distance (`'province'`) or the world chart —: its source, `afar` after the map's own far marks, then its words. */
      far(lod = 'province', zoom = 0.42) {
        const ground = recorder(), from = label.calls.length;
        map.source();
        map.afar?.(ground, { zoom, lod, still: true });
        map.onDraw?.({ ...view, zoom }, size, lod);
        return { ground: ground.calls, words: label.calls.slice(from), ...told() };
      },
      end() { try { map.living?.stop?.(); living?.stop?.(); map.livingHeld?.stop?.(); } finally { back(); } },
    };
  } catch (e) { back(); throw e; }
}
const plainOf = o => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : typeof v === 'function' ? 'fn' : v)));
const staged = (x, o, run) => { const st = stage(x, o); try { return run(st); } finally { st.end(); } };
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
      assert.equal(st.repeating, 1, 'one timer: the page is asked again');
      assert.deepEqual(st.ticks, [], 'the map is asked for no picture');
      for (const shot of [st.near(), st.far('province', 0.42), st.far('world', 0.2)]) { assert.deepEqual(shot.ground, []); assert.deepEqual(shot.over ?? [], []); assert.deepEqual(shot.words, []); }
      // asked again, and again: still such a page
      st.pass(HELD_EVERY_MS * 3 + 5);
      none(st.map.living); assert.equal(st.map.livingHeld?.why, 'fog'); assert.equal(st.hooks, 0);
      // a second call does not hold twice — and only a plain `true` is a trial: anything else that is not nothing is held off too
      none(startLiving({ map: st.map, engine: st.engine, fs: x.fs })); assert.equal(st.repeating, 1);
      for (const trial of [1, 'yes', {}, false, null]) { none(startLiving({ map: st.map, engine: st.engine, fs: x.fs, fogTrial: trial }), `fogTrial: ${JSON.stringify(trial)}`); none(st.map.living); }
      assert.equal(st.repeating, 1); assert.equal(st.hooks, 0);
      // the page turns out to be no such page (it never does on a real one; the stop must not outlive its reason)
      delete x.fs.localPlay; delete x.fs.pin;
      st.pass(HELD_EVERY_MS + 5);
      some(st.map.living, 'put on'); none(st.map.livingHeld); assert.equal(st.hooks, 2); assert.notEqual(st.map.canvas.dataset.living, 'fog');
      st.map.living?.stop();
      assert.equal(st.repeating, 0, 'taken off: no timer is left');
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
});

test('THE STOP: a living map that is on when its page turns out to be under the fog draws nothing of its cast from that very picture, and the look of a second takes it off the map', () => {
  const x = fill(page({ fog: null })).look({ scout: true });
  staged(x, { intervals: true }, st => {
    some(st.living); none(st.map.livingHeld);
    const before = st.near(), beforeFar = st.far();
    assert.ok(before.cast.length > 10 && before.drawn.length > 0 && beforeFar.drawn.length > 0, 'the living map is on, and draws');
    assert.ok(Object.keys(st.map.art).length > st.was.art.length, 'the land\'s detail hangs on the map');
    // the page learns that it is a devnet play page (its pinned season says so, after the page has opened)
    x.fs.pin = { cluster: 'devnet' };
    // (what the page's readers say is empty at once, before any picture is made)
    assert.deepEqual(st.map.living.cast(), []); assert.deepEqual(st.map.living.evidence(), []);
    const far = st.far();
    assert.deepEqual(far.cast, []); assert.deepEqual(far.drawn, []); assert.deepEqual(far.evidence, []); assert.deepEqual(far.ground, [], 'nothing is laid from afar: not the map\'s own S1 marks either');
    assert.deepEqual(far.words, []);
    const near = st.near();
    assert.deepEqual(near.cast, []); assert.deepEqual(near.drawn, []); assert.deepEqual(near.words, []);
    assert.equal(st.map.canvas.dataset.living, 'fog');
    // …whatever was held of the cast is let go, and what the page's readers say is empty at once
    assert.deepEqual(st.map.living.cast(), []); assert.deepEqual(st.map.living.evidence(), []);
    // the look of a second: taken off — the map is what it was —, and held off
    st.pass(1005);
    none(st.map.living, 'taken off'); none(globalThis.__wyllsLiving);
    same(st.map.source, st.was.source, 'the map\'s source'); same(st.map.onDraw, st.was.onDraw, 'its words'); same(st.map.afar, st.was.afar, 'its far marks'); assert.deepEqual(Object.keys(st.map.art).sort(), st.was.art);
    assert.equal(st.map.livingHeld?.why, 'fog'); assert.equal(st.map.canvas.dataset.living, 'fog'); assert.equal(st.repeating, 1);
    for (const shot of [st.near(), st.far()]) { assert.deepEqual(shot.ground, []); assert.deepEqual(shot.words, []); }
    // the handle the page had of it stops the hold too
    st.living.stop();
    none(st.map.livingHeld); assert.equal(st.repeating, 0);
  });
});

test('THE RULES in the pictures: under the fog the things out of sight change no call on any canvas, nothing the page\'s readers say, nothing the engine is asked — near, from the middle distance, on the world chart, before and after the turn\'s seals are opened', () => {
  /** The pictures of one page over the moments of a turn: the seals lie; then their REVEAL records are read. */
  const run = (fog, hidden) => {
    const x = page({ fog }); fill(x, { hidden });
    // (the REVEAL records come later: first the seals lie)
    const later = x.fs.chronicle.filter(r => r.record.name === 'REVEAL');
    x.fs.chronicle = x.fs.chronicle.filter(r => r.record.name !== 'REVEAL');
    // (the villages the tile view draws: nation 2's in S, in sight; nation 4's in E, whose tile is out of sight)
    x.tiles.push(villageArt(THEIRS, 3, 2, 3), villageArt(BEYOND, 50, 4, 1));
    x.look({ scout: true });
    return staged(x, { fogTrial: !!fog }, st => {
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
  // that this says something: the pictures draw the cast, the opening is played, and the kinds are all there
  const parts = new Set(A.shots.flatMap(s => s.drawn.map(d => d.part)));
  for (const part of ['seal', 'landed', 'tag', 'cart', 'far:cart', 'far:seal', 'far:host', 'far:border', 'far:trace', 'far:march', 'far:landed']) assert.ok(parts.has(part), `drawn somewhere: ${part}`);
  assert.ok(A.shots.every(s => s.ground.length > 0), 'every picture lays something');
  assert.deepEqual(A.shots[6].moments.filter(m => m.kind === 'opening').map(m => [m.host, m.played, m.to ?? null]), [[A3, true, at(S, 12)]], 'one opening is played: A3\'s, in sight');
  assert.deepEqual(A.shots[6].moments.filter(m => m.kind === 'train').map(m => [m.seq, m.played]), [['t1', true]], 'one training is played: in the village in sight');
  // …and without the fog the same two worlds do NOT give the same: the things out of sight are told there
  const C = run(null, true), D = run(null, false);
  assert.notDeepEqual(C.shots[1].cast, D.shots[1].cast); assert.notDeepEqual(C.shots[1].ground, D.shots[1].ground);
  assert.notDeepEqual(C.shots[6].moments, D.shots[6].moments);
});

test('THE RULES in the pictures, before the fog has a view: nothing of the cast, and of the map\'s own S1 marks from afar only the viewer\'s own', () => {
  const run = (hidden, own) => {
    const x = page({ fog: 'blind' }); fill(x, { hidden });
    if (own) x.raw.vaults.push({ ...at(S, 31), own: true });
    x.tiles.push(villageArt(THEIRS, 3, 2, 3));
    x.look();
    return staged(x, { fogTrial: true }, st => ({ shots: [st.near(), st.far('province', 0.42), st.far('world', 0.2)], said: [...st.said], added: [...st.added] }));
  };
  const A = run(true, false), B = run(false, false);
  A.shots.forEach((shot, i) => { for (const k of ['cast', 'evidence', 'drawn', 'moments', 'ground', 'over', 'words']) assert.deepEqual(shot[k], B.shots[i][k], `picture ${i}: ${k}`); });
  for (const shot of A.shots) { assert.deepEqual(shot.cast, []); assert.deepEqual(shot.drawn, []); assert.deepEqual(shot.moments, []); }
  assert.deepEqual(A.said, []); assert.deepEqual(A.added, []);
  // the map's model is not cut before the fog has a view (app.mjs s1MarksNow): another's structure in S and vault in U are in it — and are not laid
  const mine = run(true, true);
  assert.notDeepEqual(mine.shots[1].ground, A.shots[1].ground, 'the viewer\'s own vault is laid at the middle distance');
  assert.deepEqual(run(false, true).shots[1].ground, mine.shots[1].ground, '…and nothing else is');
});

test('THE RULES at a village: a training is played only where the village\'s own tile is in sight by the facts — whatever the map\'s tile says of its level', () => {
  const run = (fog, lv) => {
    const x = page({ fog }); fill(x, { hidden: false });
    // (the map's tile of nation 4's village in E says `lv` — its tile, 50, is out of sight by the survey)
    x.tiles.push(villageArt(THEIRS, 3, 2, 3), { ...villageArt(BEYOND, 50, 4, lv), ...(lv === undefined ? { lv: undefined } : {}) });
    x.look({ scout: true });
    return staged(x, { fogTrial: !!fog }, st => { st.near(); return st.map.living.moments().filter(m => m.kind === 'train').map(m => m.seq).sort(); });
  };
  assert.deepEqual(run('view', 1), ['t1']);
  assert.deepEqual(run('view', 3), ['t1'], 'the map\'s tile says in sight; the facts do not');
  assert.deepEqual(run('view', undefined), ['t1'], 'the map\'s tile says nothing');
  // without the fog the map's tile is what is asked (as before the fog was read)
  assert.deepEqual(run(null, 1), ['t1']);
  assert.deepEqual(run(null, 3), ['t1', 't3']);
  assert.deepEqual(run(null, undefined), ['t1', 't3']);
});
