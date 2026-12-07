// The living map's facts (permutation-server/web/frontier/living/facts.mjs) read on their own, field by field, from
// records written out here: the caravans on the road, a threat at the gates, the buildings going up, the troops
// trained, the viewer's own hosts, marches and arrivals, another nation's hosts, departures and opened seals, the
// viewer's own village — and what the connection asks of the module before it reads anything.
//
// What these tests hold:
//   - a caravan is walked only where its walk can be worked out from its own records and gives the turns its
//     schedule gives, and never while a raid holds it; whose it is, is the map's mark of that very caravan's to say;
//     where it goes, the feed's;
//   - a threat at the gates is a host of a nation at war with the viewer's — the nations' public stances, 0 war,
//     1 pass, 2 ally (herald.mjs), either way; a season without them has no peace —, with troops, within
//     THREAT_REACH hex radii of the village's middle on the unflattened board; no other host is one;
//   - the buildings going up: the viewer's own in the order of their times, the first being built and the others
//     waiting their turn; another village's from its public BUILD records while one is not done — the first of them
//     not done, as the rules build a village's line, how far along it is counted from the latest it can have begun,
//     and 0 where the page's chronicle cannot say —, of the nation that holds that village as the map's own tile
//     names it (the Province's own mirror of the site, else the rings' overviews; under the fog, the fog's copies of
//     those); the viewer's own village never twice;
//   - what is in sight: the survey's level of a tile, and nothing of a page with no survey or one that cannot say;
//   - the TRAIN records of the last two turns, and whose they are;
//   - the viewer's own hosts and marches with the board's own numbers — a marching host's kind and number from the
//     roster —, and of a march that has arrived: whether its seal is open, the stage of its turn, the earliest turn
//     its clashes can be decided and how much of that wait is over;
//   - the viewer's own village: its troops in no host, how its workshops run — a promotion done since its record
//     was settled read with the season's table of base productions — and when an input runs dry;
//   - the hosts that stand: the viewer's own and those of its own that have arrived, one entry a host, in their
//     order; another nation's only on a tile in sight — none where the sight cannot be read — and with a whole
//     troop, with its nation, kind and stamina, whether it stands in a village of its own nation (a garrison) and
//     whether it is still forming, and its Province's public relations — a slip in reading them leaves that list
//     empty; under the fog of war the first tile of a Province is a tile like any other, and before the fog has a
//     view nothing of another's stands;
//   - another nation's departures as the page hands them over, and its marches whose arrival turn has come: once a
//     seal is open, the earliest turn its clashes can be decided, whether the map shows its host, and whether that
//     moment is LANDED_GRACE seconds past;
//   - what the connection asks before it reads: the turn now, whether the page knows its world, whether it is under
//     the fog of war — and so whether the living map may be on it —, and whether it was opened for local play here.
// What they do not hold: the fog's rules for the public log, the rings and the carts — which records it tells, which
// opened seals stay read, a tile's sight by the lower of two surveys, a cart's road in sight — (web-frontier-living-
// fog.test.mjs, a later unit's, with the page), the memory of fights and what the page hands it (web-frontier-living-
// traces.test.mjs, web-frontier-living-afar.test.mjs), which hosts the far views tell and how they are painted
// (web-frontier-living-afar.test.mjs), the cast made of these facts (web-frontier-living-actors.test.mjs), and how any
// of it looks to a person.
// (This file runs the page's own modules, among them some whose files name a key API — map/tilt.mjs, which the
// map's chart imports, and the seal's vendored curves, which seal.mjs, imported through fmarch.mjs, can load —. The
// key-free CI job, scripts/ci/node-keyfree.sh, runs it with its guard where scripts/ci/node-key-reviewed.txt has a
// row for it, and leaves it out where scripts/ci/node-key-tests.txt lists it instead; alone, run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-facts.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLATTEN, RADIUS, project } from '../../permutation-server/web/map.mjs';
import { BELL_SECS } from '../../permutation-server/web/frontier/clock.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { fastestPath, pack, stepSecsOf } from '../../permutation-server/web/frontier/fcaravan.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { villageMaskOf } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { DEPART_STAMINA } from '../../permutation-server/web/frontier/fmarch.mjs';
import { routeHexes, turnsOnRoad } from '../../permutation-server/web/frontier/living/carts.mjs';
import { LIVING_UNDER_FOG, asksLocalPlay, fogBars, fogOf, loopbackHost, readFacts, tierBaseOf, turnNow, worldKnown } from '../../permutation-server/web/frontier/living/facts.mjs';

/** The chain second the season's turn 0 began (not the chain's zero: a turn counted from the wrong second shows), the turn now, and the chain second now: 100 s into it. */
const GENESIS = 1_700_000_123, TURN = 40, NOW = GENESIS + TURN * BELL_SECS + 100, ALL = ((1n << 61n) - 1n).toString();
/**
 * A page's records with nothing in them: the chain's clock at `now`; the season's figures — a reveal window of one
 * turn and a margin of a minute —; a survey that sees every tile; the viewer of nation 0. `facts(more)`: what
 * readFacts makes of them, with `more` its options.
 */
function page({ now = NOW } = {}) {
  const fs = { chain: { now: () => now, rate: 1 }, clock: { genesisTs: GENESIS, window: () => BELL_SECS, margin: 60 }, chronicle: [], overviews: new Map(), provinces: new Map(), holdings: [], marches: [], life: new Map(), s1: { caravans: { moving: [] } } };
  const board = { hosts: [], marches: [], arrivals: [], lead: null, work: null, nowBell: Math.floor((now - GENESIS) / BELL_SECS) };
  const model = { survey: { levelOf: () => 3, board }, viewerFaction: 0, s1: { vaults: [], structures: [], caravans: [] }, people: () => ({ departures: [] }) };
  return { fs, board, model, facts: (more = {}) => readFacts(fs, model, more) };
}

test('a caravan on the road is walked from its own records — only where that walk gives the turns its schedule gives, never while a raid holds it —; whose it is, is the map\'s mark of that very caravan\'s to say; where it goes, the feed\'s', () => {
  const from = { p: 1, q: 0, tile: 20 }, lands = [{ p: 1, q: 0, passable: ALL, rough: '0', road: '0' }];
  const dirs = fastestPath(from, { p: 1, q: 0, tile: 40 }, lands).dirs, secs = stepSecsOf(from, dirs, lands), total = secs.at(-1);
  // (it set out as this turn began, a hundred seconds ago, on a road of 720 s: it arrives 120 s into the next turn,
  // one turn having begun on the road)
  const leave = NOW - 100, arriveTs = leave + total;
  assert.deepEqual([total, turnsOnRoad(leave, total, GENESIS)], [720, 1], 'the road of this test');
  /** The public feed's record of caravan 3 of tag 77, with `more` in place. */
  const feed = (more = {}) => ({ ownerTag: '77', seq: 3, faction: 2, cargo: [0, 5, 0, 0, 0, 0, 0, 0], path: [...pack(dirs)], steps: dirs.length, provinces: [{ p: 1, q: 0 }], src: { ...from },
    dst: { p: 1, q: 0, tile: 40, kind: 2, at: 0 }, runs: [{ firstBell: TURN + 1, n: 1 }], arriveTs, raided: false, ...more });
  /** The carts the facts tell, on a page that holds the Province the road crosses (or not), with these caravans in the feed and these marks of them on the map. */
  const cartsOf = (caravans, marks = [], { held = true } = {}) => {
    const x = page();
    if (held) x.fs.provinces.set('1,0', { province: { p: 1, q: 0, entries: [], passableMask: ALL, roughMask: '0', roadMask: '0' } });
    x.fs.s1.caravans.moving = caravans;
    x.model.s1.caravans = marks;
    return x.facts().carts;
  };
  const mine = { ownerTag: '77', seq: 3, own: true };
  // walked: every field
  assert.deepEqual(cartsOf([feed()], [mine]), [{ key: '77:3', ownerTag: '77', seq: 3, own: true, faction: 2, cargo: [0, 5, 0, 0, 0, 0, 0, 0], hexes: routeHexes(from, dirs), secs, depart: leave, arriveTs,
    arriveBell: TURN + 1, to: { p: 1, q: 0, tile: 40, kind: 'vault', site: null } }]);
  // whose: the mark of this very caravan — its tag and its number — says; another's mark, or none, is not the viewer's
  assert.deepEqual(cartsOf([feed()], [{ ownerTag: '78', seq: 3, held: true }, { ownerTag: '77', seq: 4, held: true }, mine]).map(c => c.own), [true]);
  assert.deepEqual(cartsOf([feed()], [{ ...mine, own: false }]).map(c => c.own), [false]);
  assert.deepEqual(cartsOf([feed()]).map(c => c.own), [false]);
  // where it goes: a village, by its site (none where the feed names no whole number); a storehouse; neither; nowhere
  const to = dst => cartsOf([feed({ dst })], [mine])[0].to;
  assert.deepEqual(to({ p: 1, q: 0, tile: 40, kind: 1, at: 5 }), { p: 1, q: 0, tile: 40, kind: 'village', site: 5 });
  assert.deepEqual(to({ p: 1, q: 0, tile: 40, kind: 1, at: 2.5 }), { p: 1, q: 0, tile: 40, kind: 'village', site: null });
  assert.deepEqual(to({ p: 1, q: 0, tile: 40, kind: 3, at: 5 }), { p: 1, q: 0, tile: 40, kind: null, site: null });
  assert.equal(to(null), null);
  // not walked — left to the map's own mark: a raid holds it (the feed says so, or its mark), its walk gives another
  // number of turns than its schedule, it has no run or no road, its road crosses a Province the page has not read
  assert.deepEqual(cartsOf([feed({ raided: true })], [mine]), []);
  assert.deepEqual(cartsOf([feed()], [{ ...mine, held: true }]), []);
  assert.deepEqual(cartsOf([feed()], [{ ...mine, raided: true }]), []);
  assert.deepEqual(cartsOf([feed({ runs: [{ firstBell: TURN + 1, n: 2 }] })], [mine]), []);
  assert.deepEqual(cartsOf([feed({ runs: [] })], [mine]), []);
  assert.deepEqual(cartsOf([feed({ steps: 0 })], [mine]), []);
  assert.deepEqual(cartsOf([feed()], [mine], { held: false }), []);
});

test('a threat at the gates: a host of a nation at war with the viewer\'s — by the nations\' public stances, either way —, with troops, on the village\'s own tile or the next; never a host at peace, of the viewer\'s own nation or of no nation, an empty token, or one further off', () => {
  const VILLAGE = { p: 1, q: 0, site: 2, tile: 30 };
  const h = tileHex(VILLAGE.p, VILLAGE.q, VILLAGE.tile), c = project(h.q, h.r);
  /** The nations' stances (herald.mjs: 0 war, 1 pass, 2 ally): every pair `fill`, but these — [a, b]: a's stance to b — at war. */
  const stances = (wars = [], fill = 1) => { const t = Array.from({ length: 6 }, () => Array(6).fill(fill)); for (const [a, b] of wars) t[a][b] = 0; return t; };
  /**
   * The threats the facts tell of the viewer's village — the viewer of nation `viewer` —, with these tokens of the
   * map's frame: each [nation, troops, across, down], so many hex radii from the village's middle across and down the
   * unflattened board.
   */
  const threatsOf = (tokens, { table = null, viewer = 0, village = VILLAGE } = {}) => {
    const x = page();
    x.model.viewerFaction = viewer;
    if (village) x.fs.holdings = [{ ...village, reserve: [] }];
    if (table) x.fs.s1.nations = { stances: table };
    return x.facts({ tokens: tokens && tokens.map(([faction, troops, across = 0, down = 0]) => ({ faction, troops, x: c.x + RADIUS * across, y: c.y + RADIUS * down * FLATTEN })) }).threats;
  };
  const nations = (tokens, o) => threatsOf(tokens, o).flatMap(t => t.by.map(b => b.faction));
  // every field: who stands there, how many, where; the village; whether the season has stances
  assert.deepEqual(threatsOf([[2, 300, 1], [3, 200]], { table: stances([[0, 2], [2, 0], [0, 3], [3, 0]]) }), [{ ...VILLAGE, troops: 500, stances: true,
    by: [{ faction: 2, troops: 300, x: c.x + RADIUS, y: c.y }, { faction: 3, troops: 200, x: c.x, y: c.y }] }]);
  // at war either way is war; letting each other pass, or allied, is no threat
  assert.deepEqual(nations([[2, 300]], { table: stances([[0, 2]]) }), [2], 'the viewer\'s nation is at war with it');
  assert.deepEqual(nations([[2, 300]], { table: stances([[2, 0]]) }), [2], 'it is at war with the viewer\'s');
  assert.deepEqual(threatsOf([[2, 300]], { table: stances() }), [], 'each lets the other pass');
  assert.deepEqual(threatsOf([[2, 300]], { table: stances([], 2) }), [], 'allies');
  // a season without stances has no peace: every other nation is a threat — nation 0 and nation 5 among them —, the viewer's own is not
  assert.deepEqual(threatsOf([[1, 10], [0, 10], [5, 10]]), [{ ...VILLAGE, troops: 20, stances: false, by: [{ faction: 1, troops: 10, x: c.x, y: c.y }, { faction: 5, troops: 10, x: c.x, y: c.y }] }]);
  assert.deepEqual(nations([[0, 10]], { viewer: 1 }), [0]);
  // a nation that is none is no threat
  for (const f of [6, -1, 2.5, null]) assert.deepEqual(threatsOf([[f, 10]]), [], `a token of nation ${f}`);
  // with troops: one is a threat, none is not
  assert.deepEqual(nations([[2, 1], [3, 0]]), [2]);
  // how far: the next tile's middle (√3 radii away) is at the gates, 2.3 radii across is not; down the flattened
  // board the same in radii — 2.1 is, 2.3 is not
  assert.deepEqual(nations([[1, 10, Math.sqrt(3)], [2, 10, 2.3], [3, 10, 0, 2.1], [4, 10, 0, 2.3]]), [1, 3]);
  // nothing to tell: the viewer has no nation (or one that is no whole number), no village, a village with no tile;
  // the map has no tokens
  for (const viewer of [null, 2.5]) assert.deepEqual(threatsOf([[2, 10]], { viewer }), [], `the viewer of nation ${viewer}`);
  assert.deepEqual(threatsOf([[2, 10]], { village: null }), []);
  assert.deepEqual(threatsOf([[2, 10]], { village: { ...VILLAGE, tile: null } }), []);
  assert.deepEqual(threatsOf([]), []);
  assert.deepEqual(threatsOf(null), []);
});

test('the buildings going up: the viewer\'s own in the order of their times — the first is built, the others wait their turn —; another village\'s from its public BUILD record while it is not done; the viewer\'s own village never twice', () => {
  const FREE = { doneAt: '0', kind: 0, arg: 0 };
  /** A building of kind `item` in the queue of the viewer's village, done `doneIn` seconds from now. */
  const build = (item, doneIn) => ({ doneAt: String(NOW + doneIn), kind: 1, arg: item });
  /** The viewer's village at work: a town with nothing built yet (so a first farm takes 3,600 + 1,800 s), with this queue. */
  const work = queue => ({ p: 2, q: 0, site: 3, tile: 7, tier: 1, production: [], queue });
  const x = page();
  // (the record's slots are not in the order of the work: the item that ends first lies in the last slot)
  x.board.work = work([build(2, 20000), build(3, 9000), FREE, build(0, 1800)]);
  // the public life of the villages ("p,q,site" → its BUILD record as people/life.mjs folds it: the item, when it is
  // done, the turn it was logged in): one under way, logged in the turn before this one; the viewer's own village
  // (its queue tells it); one done this very second; two with no build; one in a Province the page does not hold
  x.fs.life = new Map([
    ['5,1,4', { build: { item: 1, doneAt: NOW + 600, bell: TURN - 1 } }],
    ['2,0,3', { build: { item: 0, doneAt: NOW + 1800, bell: TURN - 1 } }],
    ['6,1,0', { build: { item: 2, doneAt: NOW, bell: TURN - 9 } }],
    ['7,1,0', { build: null }], ['8,1,0', {}],
    ['9,1,1', { build: { item: 4, doneAt: NOW + 60, bell: TURN } }],
  ]);
  x.fs.provinces.set('5,1', { province: { p: 5, q: 1, sites: [3, 9, 15, 21, 33] } });
  const own = { own: true, p: 2, q: 0, site: 3, tile: 7, what: 'build', faction: 0 }, other = { own: false, slot: 0, what: 'build', queued: false, faction: null };
  assert.deepEqual(x.facts().builds, [
    // (a first farm began 5,400 s before its end: two thirds of it are done; the others begin when the one before them ends)
    { ...own, slot: 0, item: 0, queued: false, share: 2 / 3, doneAt: NOW + 1800, doneBell: TURN + 3 },
    { ...own, slot: 1, item: 3, queued: true, share: 0, doneAt: NOW + 9000, doneBell: TURN + 15, order: 1 },
    { ...own, slot: 2, item: 2, queued: true, share: 0, doneAt: NOW + 20000, doneBell: TURN + 33, order: 2 },
    // (the page's chronicle holds no building of theirs that is done — none of theirs at all —: an item ahead of this
    // one that the page did not read may be the one going up, and nothing says how far along this one is: 0. Until
    // 2026-12-07 the turn its record was logged in began the work: 700 s of 1,300 here, 100 of 160 below)
    { ...other, p: 5, q: 1, site: 4, tile: 33, item: 1, share: 0, doneAt: NOW + 600, doneBell: TURN + 1, bell: TURN - 1 },
    { ...other, p: 9, q: 1, site: 1, tile: null, item: 4, share: 0, doneAt: NOW + 60, doneBell: TURN, bell: TURN },
  ]);
  // (two that end in the same second — a serial queue's record has none —: in the order the map's own scaffolds give them)
  const tie = page();
  tie.board.work = work([build(0, 1800), build(3, 9000), build(2, 9000), FREE]);
  assert.deepEqual(tie.facts().builds.map(b => [b.item, b.order]), [[0, undefined], [3, 1], [2, 2]]);
  // a page with no village at work tells another's alone — of any village
  const none = page();
  none.fs.life = new Map([['2,0,3', { build: { item: 0, doneAt: NOW + 1800, bell: TURN } }]]);
  assert.deepEqual(none.facts().builds.map(b => [b.own, b.p, b.q, b.site]), [[false, 2, 0, 3]]);
  // whose village another's is, where the page holds no mirror of its site: the nation that holds it, as the rings'
  // overviews say — nation 0 too —; none where they say the site is not held or name no nation of the six (a number
  // that is none: 6, 255, under 0, not whole), say nothing of its Province, or hold a record of it that cannot be
  // read (no sites)
  const held = page(), at = { item: 1, doneAt: NOW + 600, bell: TURN - 1 };
  const sites = ['5,1,4', '5,1,0', '5,1,3', '5,1,2', '5,1,1', '5,1,5', '5,1,6', '6,1,0', '7,1,0'];
  held.fs.life = new Map(sites.map(k => [k, { build: at }]));
  held.fs.overviews.set(1, { provinces: [{ p: 5, q: 1, sites: [1, 1, 0, 1, 1, 1, 1], owners: [0, 6, 3, 255, 4, -1, 2.5] }, { p: 7, q: 1, owners: [3] }] });
  const whose = x => x.facts().builds.map(b => [`${b.p},${b.q},${b.site}`, b.faction]);
  assert.deepEqual(whose(held), [['5,1,4', 4], ['5,1,0', 0], ['5,1,3', null], ['5,1,2', null], ['5,1,1', null], ['5,1,5', null], ['5,1,6', null], ['6,1,0', null], ['7,1,0', null]]);
  // under the fog of war, by the fog's copies of the rings (`whose`, the head of facts.mjs): what its view says, not
  // the page's own; with no view yet, none
  held.fs.localPlay = true;
  held.fs.fog = { on: true, survey: { levelOf: () => 3 }, seen: () => true, clashSeen: () => true, overviews: new Map([[1, { provinces: [{ p: 5, q: 1, sites: [0, 0, 0, 0, 1], owners: [255, 255, 255, 255, 2] }] }]]) };
  assert.deepEqual(whose(held), sites.map(k => [k, k === '5,1,4' ? 2 : null]));
  delete held.fs.fog;
  assert.deepEqual(whose(held), sites.map(k => [k, null]));
  // the Province's own mirror of the site, where the page holds one, is believed before the overviews — as the map's
  // own tile names a village's holder (map/sprites.mjs), and the near view's worker there is drawn in that nation —:
  // the nation it names, of the six, whatever the state it says; none where it names another number; the overviews
  // where the mirror has no entry for the site. (For some hours of 2026-12-07 the overviews alone were asked: the
  // village of site 4, which the mirror says nation 3 holds, was nation 4's — the second round of the independent
  // review of unit 3d)
  const mirrored = page(), keys = ['5,1,4', '5,1,0', '5,1,1', '5,1,2', '5,1,3'];
  mirrored.fs.life = new Map(keys.map(k => [k, { build: at }]));
  mirrored.fs.overviews.set(1, { provinces: [{ p: 5, q: 1, sites: [1, 1, 0, 1, 1], owners: [0, 2, 255, 1, 4] }] });
  mirrored.fs.provinces.set('5,1', { province: { p: 5, q: 1, sites: [3, 9, 15, 21, 33], siteMirror: [{ state: 1, faction: 5 }, { state: 1, faction: 6 }, { state: 2, faction: 4 }, null, { state: 1, faction: 3 }] } });
  assert.deepEqual(whose(mirrored), [['5,1,4', 3], ['5,1,0', 5], ['5,1,1', null], ['5,1,2', 4], ['5,1,3', 1]]);
});

test('another village\'s building going up, as the rules build a village\'s line — one item at a time, in the order they were given; a training is none of its items —: the first of its records not done is the one told — the page\'s last record of the village among them, where the chronicle no longer holds it —, those after it wait unseen; how far along it is, from the LATEST it can have begun — when the one before it was done, or the end of the turn it was given in, and not after now —, where the chronicle holds a building of that village that is done; 0 otherwise, under the fog of war, and of a record that says no turn', () => {
  const T0 = GENESIS + TURN * BELL_SECS;  // the second this turn began: NOW is 100 s into it
  /** A BUILD record of the public log, of the village of site 4 in Province (5, 1) unless `at` says another: item `item`, done at `doneAt`, logged in turn `bell`. */
  const built = (seq, item, doneAt, bell, at = { p: 5, q: 1, site: 4 }) => ({ seq, record: { name: 'BUILD', ...at, item, cost_digest: '00', done_at: doneAt, bell } });
  /**
   * What the facts tell of that village's building — [item, share, doneAt, the turn its record was logged in] of each —
   * on a page whose chronicle holds these records and whose life of the village (people/life.mjs) holds `last`, its
   * last BUILD record; `now`, the chain's second; `more(x)` does more to the page.
   */
  const going = (chronicle, last, { now = NOW, more = null } = {}) => {
    const x = page({ now });
    x.fs.chronicle = chronicle;
    x.fs.life = new Map([['5,1,4', { build: last }]]);
    x.fs.provinces.set('5,1', { province: { p: 5, q: 1, sites: [3, 9, 15, 21, 33] } });
    more?.(x);
    return x.facts().builds.map(b => [b.item, b.share, b.doneAt, b.bell]);
  };
  // (its line: a farm done before this turn began; a mill given in the turn before this one, done in ten minutes; a
  // wall given this turn, behind the mill — the page's life of the village holds the wall alone, its last record)
  const farm = built(20, 0, T0 - 1000, TURN - 12), mill = built(31, 1, NOW + 600, TURN - 1), wall = built(33, 5, NOW + 600 + 5400, TURN);
  const lastWall = { item: 5, doneAt: NOW + 6000, bell: TURN };
  // the mill is going up, the wall waits: of the mill, 100 s of 700 at the least — it began by the end of the turn it
  // was given in, the farm being done before that. (Until 2026-12-07 the wall was told, from the beginning of the
  // turn it was logged in: 100 s of 6,000 — and in the reviewer's own case 0.42 of it, the scaffold at its second
  // stage with a worker, before it had begun)
  assert.deepEqual(going([farm, mill, wall], lastWall), [[1, 100 / 700, NOW + 600, TURN - 1]]);
  // in another order in the chronicle, or with the records of other villages among them: the same
  const elsewhere = { p: 5, q: 1, site: 3 };
  assert.deepEqual(going([built(19, 2, T0 - 9000, TURN - 30, elsewhere), wall, farm, built(32, 2, NOW + 99, TURN, elsewhere), mill], lastWall), [[1, 100 / 700, NOW + 600, TURN - 1]]);
  // the one before was done later than the end of the turn this one was given in: from that moment — 40 s of 640
  const lateFarm = built(20, 0, NOW - 40, TURN - 12), oldMill = built(21, 1, NOW + 600, TURN - 5);
  assert.deepEqual(going([lateFarm, oldMill], { item: 1, doneAt: NOW + 600, bell: TURN - 5 }), [[1, 40 / 640, NOW + 600, TURN - 5]]);
  // the reviewer's second case: a building of the first session (60 s) given 500 s into this turn — at the moment it
  // is given, and 59 s on, it may have begun that very second: 0, not 0.89 (until 2026-12-07)
  const quick = built(40, 0, T0 + 560, TURN), lastQuick = { item: 0, doneAt: T0 + 560, bell: TURN };
  for (const now of [T0 + 500, T0 + 559]) assert.deepEqual(going([farm, quick], lastQuick, { now }), [[0, 0, T0 + 560, TURN]], `${now - T0} s into the turn`);
  // …and once the turn it was given in is over, from its end: a building given this turn, done 900 s into the next,
  // 120 s into the next turn is 120 s of 900 along at the least
  const slow = built(41, 1, T0 + 1500, TURN);
  assert.deepEqual(going([farm, slow], { item: 1, doneAt: T0 + 1500, bell: TURN }, { now: T0 + 720 }), [[1, 120 / 900, T0 + 1500, TURN]]);
  // nothing tells how far along it is — 0, the first not done told all the same —: the chronicle holds no building of
  // the village that is done (an item ahead of the mill that the page did not read may be the one going up), or holds
  // only another village's; it holds none of the village (the life's last record alone: the wall is told); the page
  // is under the fog of war (its log is what the fog tells: a record may be left out of it); the record says no turn
  assert.deepEqual(going([mill, wall], lastWall), [[1, 0, NOW + 600, TURN - 1]]);
  assert.deepEqual(going([built(19, 2, T0 - 9000, TURN - 30, elsewhere), mill, wall], lastWall), [[1, 0, NOW + 600, TURN - 1]]);
  assert.deepEqual(going([], lastWall), [[5, 0, NOW + 6000, TURN]]);
  const fog = x => { x.fs.localPlay = true; x.fs.fog = { on: true, survey: { levelOf: () => 3 }, seen: () => true, clashSeen: () => true, overviews: new Map() }; };
  assert.deepEqual(going([farm, mill, wall], lastWall, { more: fog }), [[5, 0, NOW + 6000, TURN]]);
  const noTurn = built(31, 1, NOW + 600, undefined);
  assert.deepEqual(going([farm, noTurn], { item: 1, doneAt: NOW + 600, bell: NaN }), [[1, 0, NOW + 600, null]]);
  // the last record is the chronicle's too: told once
  assert.deepEqual(going([farm, mill], { item: 1, doneAt: NOW + 600, bell: TURN - 1 }), [[1, 100 / 700, NOW + 600, TURN - 1]]);
  // the life's last record, where the chronicle no longer holds it: told all the same, after the one before it that the
  // chronicle holds (this, and the one done this very second below: until 2026-12-07 no test held them — the
  // rewriting tool, after the second round of the independent review of unit 3d, found the rule could be broken there
  // and none would fail)
  assert.deepEqual(going([farm], { item: 1, doneAt: NOW + 600, bell: TURN - 1 }), [[1, 100 / 700, NOW + 600, TURN - 1]]);
  // a training is no item of the line — the rules train at once: the reserve grows, nothing is queued (permutation-
  // frontier proc/holding.rs train_as) —, though its TRAIN record names the village and says a done_at: it tells nothing
  // of when the item before was done
  const trained = (seq, doneAt, bell) => ({ seq, record: { name: 'TRAIN', p: 5, q: 1, site: 4, unit: 2, n: 300, done_at: doneAt, bell } });
  assert.deepEqual(going([trained(30, NOW - 50, TURN), mill, wall], lastWall), [[1, 0, NOW + 600, TURN - 1]]);
  assert.deepEqual(going([farm, trained(30, NOW - 50, TURN), mill, wall], lastWall), [[1, 100 / 700, NOW + 600, TURN - 1]]);
  // the one before it done this very second: this one may begin now — 0 —, and it is the one told, not the one done
  const justDone = built(30, 1, NOW, TURN - 2), next = built(31, 5, NOW + 600, TURN - 1);
  assert.deepEqual(going([farm, justDone, next], { item: 5, doneAt: NOW + 600, bell: TURN - 1 }), [[5, 0, NOW + 600, TURN - 1]]);
  // every one done: nothing is going up
  assert.deepEqual(going([farm], { item: 0, doneAt: T0 - 1000, bell: TURN - 12 }), []);
});

test('the troops trained: the TRAIN records of the last two turns, each named by its number in the log, and whether it is the viewer\'s own village\'s', () => {
  const x = page();
  x.fs.holdings = [{ p: 1, q: 0, site: 2, tile: 30, reserve: [] }];
  const train = (p, q, site, doneAt) => ({ name: 'TRAIN', p, q, site, unit: 1, n: 300, done_at: doneAt });
  x.fs.chronicle = [
    { seq: 12, record: train(1, 0, 2, NOW - 2 * BELL_SECS) },
    { seq: 13, record: train(1, 0, 2, NOW - 2 * BELL_SECS - 1) },
    train(1, 0, 3, NOW - 10),
    { seq: 15, record: train(1, 1, 2, NOW - 10) },
    { seq: 16, record: train(2, 0, 2, NOW - 10) },
    { seq: 17, record: { name: 'BUILD', p: 1, q: 0, site: 2, item: 0, done_at: NOW } },
  ];
  const trained = { unit: 1, n: 300 };
  // (exactly two turns ago is read, a second older is not; a record the log gives no number names itself by its
  // village and its moment; the viewer's own is of its very village — the Province AND the site)
  assert.deepEqual(x.facts().trains, [
    { seq: '12', p: 1, q: 0, site: 2, ...trained, at: NOW - 2 * BELL_SECS, own: true },
    { seq: `1,0,3,${NOW - 10}`, p: 1, q: 0, site: 3, ...trained, at: NOW - 10, own: false },
    { seq: '15', p: 1, q: 1, site: 2, ...trained, at: NOW - 10, own: false },
    { seq: '16', p: 2, q: 0, site: 2, ...trained, at: NOW - 10, own: false },
  ]);
  // a page with no village of its own: none is the viewer's
  x.fs.holdings = [];
  assert.deepEqual(x.facts().trains.map(t => t.own), [false, false, false, false]);
});

test('the viewer\'s own hosts and marches: the board\'s records — a march with its host\'s kind and number from the roster, none where the roster does not have them —, the host the viewer\'s character leads, and how far along its road a march is', () => {
  const x = page();
  x.board.hosts = [
    { id: 700, p: 1, q: 0, tile: 12, unit: 3, troops: 450, forming: 1, fromBell: TURN + 1 },
    { id: '701', p: 1, q: 0, tile: 13, unit: 'spear', troops: 0, forming: 0, fromBell: TURN - 5 },
    { id: '704', p: 1, q: 0, tile: 14, unit: 0, troops: 1 },
  ];
  x.board.lead = 700;
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }];
  x.board.marches = [
    { host: 700, known: true, hexes: road, departBell: TURN - 1, arriveBell: TURN + 2, arrived: false },
    { host: '701', known: true, departBell: TURN - 1, arriveBell: TURN + 2, arrived: false },
    { host: '704', known: true, hexes: [], departBell: TURN, arriveBell: TURN + 1, arrived: false },
    { host: '702', known: true, hexes: [], departBell: TURN, arriveBell: TURN + 1, arrived: false },
    { host: '703', known: false, hexes: [], departBell: TURN, arriveBell: TURN + 1, arrived: false },
  ];
  const f = x.facts();
  assert.deepEqual(f.hosts, [
    { id: '700', p: 1, q: 0, tile: 12, unit: 3, troops: 450, faction: 0, forming: true, fromBell: TURN + 1 },
    { id: '701', p: 1, q: 0, tile: 13, unit: 'spear', troops: 0, faction: 0, forming: false, fromBell: TURN - 5 },
    { id: '704', p: 1, q: 0, tile: 14, unit: 0, troops: 1, faction: 0, forming: false, fromBell: undefined },
  ]);
  // (700 s of a road of three turns are behind the first two, 100 s of one turn behind the others; a march this
  // browser does not know is not told)
  const on = { lead: false, hexes: [], arrived: false, faction: 0 };
  assert.deepEqual(f.marches, [
    { ...on, host: '700', unit: 3, troops: 450, lead: true, hexes: road, departBell: TURN - 1, arriveBell: TURN + 2, share: 700 / 1800 },
    { ...on, host: '701', unit: null, troops: null, departBell: TURN - 1, arriveBell: TURN + 2, share: 700 / 1800 },
    { ...on, host: '704', unit: 0, troops: 1, departBell: TURN, arriveBell: TURN + 1, share: 100 / 600 },
    { ...on, host: '702', unit: null, troops: null, departBell: TURN, arriveBell: TURN + 1, share: 100 / 600 },
  ]);
  // a board that names no host the character leads: none is led
  x.board.lead = null;
  assert.deepEqual(x.facts().marches.map(m => m.lead), [false, false, false, false]);
});

test('a march of the viewer\'s that has arrived: where, whether its seal is open, the stage of its turn as the page\'s own list last read it, and the earliest turn its clashes can be decided — a bound, by the season\'s figures — with how much of that wait is over', () => {
  /** A march of the viewer's that arrived in turn `arriveBell` at tile 9 of Province (1, 0). */
  const arrived = (host, arriveBell, more = {}) => ({ host, known: true, hexes: [], departBell: arriveBell - 3, arriveBell, arrived: true, dest: { p: 1, q: 0, tile: 9 }, ...more });
  const x = page();
  x.board.marches = [
    arrived('701', TURN - 1, { open: true }),
    arrived('702', TURN - 1, { expedition: true, revealed: true }),
    arrived('703', TURN - 1, { expedition: true, revealed: false }),
    arrived('704', TURN - 1, { revealed: true }),
    arrived('705', TURN - 3, { dest: undefined }),
  ];
  // (the page's own list of marches: fstate `marches[].facts.pipeline`, by the host its entry or its transit names)
  x.fs.marches = [{ entry: { host: '701' }, facts: { pipeline: 'awaitingSeed' } }, { transit: { hostId: 702 }, facts: { pipeline: 'revealing' } }, { entry: { host: '703' }, facts: { pipeline: 7 } }];
  const at = { unit: null, troops: null, lead: false, hexes: [], arrived: true, share: 1, faction: 0, dest: { p: 1, q: 0, tile: 9 } };
  // (arrived in the turn before this one, with a reveal window of one turn and a margin of a minute: decided at the
  // earliest a minute into the turn after this one — 700 s of a wait of 1,260 are over. One that arrived three turns
  // ago has waited its whole wait)
  const wait = { departBell: TURN - 4, arriveBell: TURN - 1, decideBell: TURN + 1, waitShare: 700 / 1260 };
  assert.deepEqual(x.facts().marches, [
    { ...at, ...wait, host: '701', open: true, stage: 'awaitingSeed' },
    { ...at, ...wait, host: '702', open: true, stage: 'revealing' },
    { ...at, ...wait, host: '703', open: false, stage: null },
    { ...at, ...wait, host: '704', open: false, stage: null },
    { ...at, host: '705', dest: null, open: false, stage: null, departBell: TURN - 6, arriveBell: TURN - 3, decideBell: TURN - 1, waitShare: 1 },
  ]);
  /** The wait of a march that arrived in the turn before this one, on a page whose season's figures are these: [the turn, the share, whether a turn is said]. */
  const waitWith = (window, margin) => {
    const y = page();
    y.fs.clock = { genesisTs: GENESIS, window, margin };
    y.board.marches = [arrived('701', TURN - 1)];
    const m = y.facts().marches[0];
    return [m.decideBell, m.waitShare, 'decideBell' in m];
  };
  assert.deepEqual(waitWith(() => BELL_SECS, 60), [TURN + 1, 700 / 1260, true]);
  assert.deepEqual(waitWith(() => 0, 0), [TURN, 1, true], 'no window and no margin: as its turn ends — the end of the turn before this one');
  // the page does not hold the season's figures, or they are no number, an endless one, or one below zero: nothing is said
  for (const [window, margin] of [[undefined, 60], [() => BELL_SECS, undefined], [() => 'x', 60], [() => Infinity, 60], [() => -1, 60], [() => BELL_SECS, -1]]) {
    assert.deepEqual(waitWith(window, margin), [undefined, undefined, false], `${window?.()} and ${margin}`);
  }
});

test('the viewer\'s own village: its troops in no host, by kind; how its workshops run at this second — read with the techs in effect for it, and a promotion done since its record was settled with the season\'s table of base productions —; and the turn an input runs dry', () => {
  const store = (value, rate) => ({ value: BigInt(value), rate: BigInt(rate), cap: 2_000_000n, t0: BigInt(NOW - 100), frac: 0n });
  // a hamlet with one workshop as the program left it a hundred seconds ago: 40 food an hour less an upkeep of 3;
  // 10 wood less the 4 a workshop uses, 20 ore less its 8; 4 arms. Its troops in no host: 300 of kind 1, 25 of kind 3
  const village = { p: 1, q: 0, site: 2, tile: 30, tier: 0, lastOwnerAction: NOW - 100, lentWorkshops: 0, reserve: [0, 300n, 0, 25, 0, 0, 0, 0],
    stores: [store(0, 37_000), store(100_000, 6_000), store(0, 0), store(100_000, 12_000), store(0, 4_000), store(0, 0), store(0, 0), store(0, 0)],
    production: [40_000n, 10_000n, 0n, 20_000n, 4_000n, 0n, 0n, 0n], upkeep: [3_000n, 0n, 0n, 0n, 0n, 0n, 0n, 0n], queue: [null, null, null, null] };
  /** What the facts tell of the viewer's own village, the viewer of nation `viewer`. */
  const of = (holding, viewer = 0) => { const x = page(); x.model.viewerFaction = viewer; x.fs.holdings = [holding]; const f = x.facts(); return { reserve: f.reserve, workshop: f.workshop }; };
  const at = { p: 1, q: 0, site: 2, tile: 30, faction: 0 };
  const full = { copies: 1, bps: 10000, state: 'full', lacking: [], perHour: 4000, dormant: false, t0: NOW - 100 };
  assert.deepEqual(of(village), { reserve: { ...at, units: [0, 300, 0, 25, 0, 0, 0, 0].map((n, unit) => ({ unit, n })) }, workshop: { ...at, ...full, dryAt: null, dryInput: null, dryBell: null } });
  // wood made 2 an hour and used 4: the 100 in store last 50 hours from when the record was settled
  const dry = { ...village, stores: village.stores.map((s, i) => (i === 1 ? store(100_000, -2_000) : s)), production: village.production.map((v, i) => (i === 1 ? 2_000n : v)) };
  assert.deepEqual(of(dry).workshop, { ...at, ...full, dryAt: NOW - 100 + 50 * 3600, dryInput: 'Wood', dryBell: TURN + 300 });
  // a village that knows agriculture (the mask its record carries — written for nation 0 —, flocalplay-research.mjs):
  // its food rate is a tenth more, 44 less 3; read with its techs its workshops run. Its record read by another nation's
  // viewer counts no techs, and says nothing of them
  const bytes = word => { const b = new Uint8Array(1260); b[1258] = word & 0xff; b[1259] = word >> 8; return b; };
  const knows = Object.defineProperty({ ...village, stores: village.stores.map((s, i) => (i === 0 ? store(0, 41_000) : s)) }, 'researchMask', { value: villageMaskOf(bytes((1 << 12) | 1)), enumerable: false });
  assert.deepEqual([of(knows).workshop?.state, of(knows, 2).workshop], ['full', null]);
  // a promotion done fifty seconds ago: read with the season's base productions of the two tiers (off S1, the M1
  // table: fland.mjs baseProduction) — the workshop reader says nothing of a record it cannot settle without them
  const promoted = { ...village, queue: [{ kind: 3, arg: 0, delta: 0n, doneAt: NOW - 50 }, null, null, null] };
  assert.deepEqual(of(promoted).workshop, { ...at, ...full, dryAt: null, dryInput: null, dryBell: null });
  assert.deepEqual([0, 1, 2, 3].map(tierBaseOf(village)), [0, 1, 2, 3].map(baseProduction));
  // a record with no troops in no host; a village with no tile; no village at all
  assert.deepEqual(of({ p: 1, q: 0, site: 2, tile: 30 }), { reserve: { ...at, units: [] }, workshop: null });
  assert.deepEqual(of({ ...village, tile: null }), { reserve: null, workshop: null });
  assert.deepEqual(of(null), { reserve: null, workshop: null });
});

test('the hosts that stand: the viewer\'s own of the board that stand — one entry a host, with its number, none being none — and those of its own whose seal is open where they arrived; those of one Province in their roster\'s order, those in no roster after them, by their numbers as text', () => {
  const x = page();
  // (rows as the board makes them of the rosters, map/board.mjs ownHostRows: with stamina enough to set out, or not)
  const row = (id, p, tile, troops, more = {}) => ({ id, p, q: 0, tile, unit: 2, troops, state: 1, standing: true, stamina: DEPART_STAMINA, readyBell: 0, fromBell: 0, home: false, ...more });
  x.board.hosts = [row('5', 1, 12, 0), row('6', 1, 13, 1, { home: true, stamina: DEPART_STAMINA - 1 }), row('8', 1, 15, 2, { stamina: null }), row('3', 1, 14, 5, { standing: false, state: 2 }), row('7', 3, 4, 9)];
  x.board.arrivals = [{ id: '9', p: 1, q: 0, tile: 20, unit: 4, troops: 0 }, { id: 12, p: 1, q: 0, tile: 21, unit: 'x', troops: 1, stamina: 55 }, { id: '13', p: 3, q: 0, tile: 5, unit: 1, troops: 4 }];
  x.fs.provinces.set('1,0', { province: { p: 1, q: 0, entries: [{ id: '6', state: 1, tile: 13 }, { id: '8', state: 1, tile: 15 }, { id: '5', state: 1, tile: 12 }] } });
  const own = { q: 0, faction: 0, own: true, forming: false };
  assert.deepEqual(x.facts().standing, [
    { ...own, id: '6', p: 1, tile: 13, unit: 2, troops: 1, stamina: DEPART_STAMINA - 1, ready: false, home: true, garrison: true, order: 0 },
    { ...own, id: '8', p: 1, tile: 15, unit: 2, troops: 2, stamina: null, ready: false, home: false, garrison: false, order: 1 },
    { ...own, id: '5', p: 1, tile: 12, unit: 2, troops: 0, stamina: DEPART_STAMINA, ready: true, home: false, garrison: false, order: 2 },
    { ...own, id: '12', p: 1, tile: 21, unit: null, troops: 1, stamina: 55, ready: false, home: false, garrison: false, arrived: true, order: 3 },
    { ...own, id: '9', p: 1, tile: 20, unit: 4, troops: 0, stamina: null, ready: false, home: false, garrison: false, arrived: true, order: 4 },
    // (a Province the page holds no record of: its rows and its arrivals alike are in no roster — by their numbers)
    { ...own, id: '13', p: 3, tile: 5, unit: 1, troops: 4, stamina: null, ready: false, home: false, garrison: false, arrived: true, order: 0 },
    { ...own, id: '7', p: 3, tile: 4, unit: 2, troops: 9, stamina: DEPART_STAMINA, ready: true, home: false, garrison: false, order: 1 },
  ]);
});

test('another nation\'s hosts that stand in a Province the page holds, on a tile the viewer sees — not where that cannot be read —: each with its nation, kind, whole troops and stamina; in a village of its own nation a garrison; one mustered for a turn that has not begun forming; with its Province\'s public relations — and a slip in reading them leaves that list empty', () => {
  const x = page();
  // (village 0 of the Province is on tile 5, village 1 on tile 6; the Province's own mirror says who holds village 0)
  x.fs.provinces.set('1,0', { province: { p: 1, q: 0, sites: [5, 6], siteMirror: [{ state: 1, faction: 2 }, null], relations: 9, entries: [
    { id: '41', state: 1, tile: 5, faction: 2, unit: 1, troops: 3000, staminaValue: 60 },
    { id: '42', state: 1, tile: 6, faction: 2, unit: 'x', troops: 2000 },
    { id: '43', state: 2, tile: 7, faction: 3, unit: 2, troops: 1500, fromBell: TURN + 1 },
    { id: '44', state: 2, tile: 8, faction: 3, unit: 2, troops: 1500, fromBell: TURN },
    { id: '45', state: 2, tile: 9, faction: 3, unit: 2, troops: 1500, fromBell: 1 },
    { id: '46', state: 2, tile: 10, faction: 2.5, unit: 2, troops: 1500, fromBell: 0 },
    { id: '47', state: 3, tile: 11, faction: 3, unit: 2, troops: 1500 },
    { id: '48', state: 1, tile: 12, faction: 4, unit: 2, troops: 999 },
  ] } });
  // (who holds village 1, the rings' overviews say — a held village, not a free city —; a record of another Province
  // whose first number is the same comes before it)
  x.fs.overviews.set(1, { provinces: [{ p: 1, q: 1, sites: [0, 1], owners: [255, 3] }, { p: 1, q: 0, siteKinds: [0, 0], sites: [0, 1], owners: [255, 2] }] });
  const f = x.facts();
  const other = { p: 1, q: 0, own: false, ready: false, home: false };
  assert.deepEqual(f.standing, [
    { ...other, id: '41', tile: 5, faction: 2, unit: 1, troops: 3, stamina: 60, garrison: true, forming: false, order: 0 },
    { ...other, id: '42', tile: 6, faction: 2, unit: null, troops: 2, stamina: null, garrison: true, forming: false, order: 1 },
    { ...other, id: '43', tile: 7, faction: 3, unit: 2, troops: 1, stamina: null, garrison: false, forming: true, order: 2 },
    { ...other, id: '44', tile: 8, faction: 3, unit: 2, troops: 1, stamina: null, garrison: false, forming: false, order: 3 },
    { ...other, id: '45', tile: 9, faction: 3, unit: 2, troops: 1, stamina: null, garrison: false, forming: false, order: 4 },
    { ...other, id: '46', tile: 10, faction: null, unit: 2, troops: 1, stamina: null, garrison: false, forming: true, order: 5 },
  ]);
  assert.deepEqual([f.relations.viewer, [...f.relations.of]], [0, [['1,0', 9]]]);
  // a tile whose sight cannot be read is not in sight: nothing of another's stands there — and that is no slip
  const unread = page(), said = [];
  unread.fs.provinces.set('1,0', x.fs.provinces.get('1,0'));
  unread.fs.overviews = x.fs.overviews;
  unread.model.survey.levelOf = () => { throw new Error('the survey fails'); };
  assert.deepEqual([unread.facts({ warn: e => said.push(e.message) }).standing, said], [[], []]);
  // a slip in reading them — a record the reading cannot take — leaves the list and the relations empty, and is told
  // to the caller's note; the rest of the facts stand
  const slip = page();
  slip.fs.provinces.set('1,0', { province: { p: 1, q: 0, relations: 9, entries: [
    { id: '41', state: 1, tile: 5, faction: 2, unit: 1, troops: 3000 }, { id: { toString() { throw new Error('unreadable'); } }, state: 1, tile: 6, faction: 2, unit: 1, troops: 3000 },
  ] } });
  const notes = [];
  const g = slip.facts({ warn: e => notes.push(e.message) });
  assert.deepEqual([g.standing, [...g.relations.of], notes, g.bell], [[], [], ['unreadable'], TURN]);
});

test('under the fog of war: the first tile of a Province is a tile like any other; before the fog has a view, nothing of another\'s stands', () => {
  /** The hosts that stand of a page that holds Province (1, 0) with three hosts of nation 2 in it — on tiles 0, 1 and 2, of 5, 1 and 0.999 troops —: [id, tile, troops]. */
  const others = x => {
    x.fs.provinces.set('1,0', { province: { p: 1, q: 0, sites: [], relations: 0, entries: [
      { id: '31', state: 1, tile: 0, faction: 2, unit: 1, troops: 5000 }, { id: '32', state: 1, tile: 1, faction: 2, unit: 1, troops: 1000 }, { id: '33', state: 1, tile: 2, faction: 2, unit: 1, troops: 999 },
    ] } });
    return x.facts().standing.map(h => [h.id, h.tile, h.troops]);
  };
  assert.deepEqual(others(page()), [['31', 0, 5], ['32', 1, 1]]);
  // under the fog (a local test world's play page), with a view that sees every tile
  const fogged = page();
  fogged.fs.localPlay = true;
  fogged.fs.fog = { on: true, survey: { levelOf: () => 3 }, seen: () => true, overviews: new Map(), clashSeen: () => true };
  assert.equal(fogged.facts().fog, 'view');
  assert.deepEqual(others(fogged), [['31', 0, 5], ['32', 1, 1]]);
  // …and with none yet
  const blind = page();
  blind.fs.localPlay = true;
  assert.equal(blind.facts().fog, 'blind');
  assert.deepEqual(others(blind), []);
});

test('what is in sight is the survey\'s to say, tile by tile: a tile it says less of than in sight is not seen, and another nation\'s host stands only on a tile in sight — a page with no survey, or with one that cannot say, sees no tile', () => {
  /** A page that holds Province (1, 0) with a host of nation 2 on tile 4 and one of nation 3 on tile 5, its survey as `survey` makes it: the ids of the hosts that stand, and the sight of tiles 4 and 5. */
  const seen = survey => {
    const x = page();
    x.fs.provinces.set('1,0', { province: { p: 1, q: 0, sites: [], relations: 0, entries: [
      { id: '31', state: 1, tile: 4, faction: 2, unit: 1, troops: 5000 }, { id: '32', state: 1, tile: 5, faction: 3, unit: 1, troops: 1000 },
    ] } });
    survey(x.model);
    const f = x.facts();
    return [f.standing.map(h => h.id), [4, 5].map(tile => f.sight(1, 0, tile))];
  };
  assert.deepEqual(seen(() => {}), [['31', '32'], [3, 3]], 'every tile in sight');
  assert.deepEqual(seen(m => { m.survey.levelOf = (p, q, tile) => (p === 1 && q === 0 && tile === 5 ? 3 : 2); }), [['32'], [2, 3]], 'tile 5 alone in sight');
  assert.deepEqual(seen(m => { m.survey.levelOf = () => 2; }), [[], [2, 2]], 'no tile in sight');
  assert.deepEqual(seen(m => { delete m.survey.levelOf; }), [[], [0, 0]], 'a survey that cannot say');
  assert.deepEqual(seen(m => { m.survey = null; }), [[], [0, 0]], 'no survey');
});

test('another nation\'s departures, as the page folds them from the public log: the host, the place it left, its nation, its size and its arrival turn — as the page hands them over, and nothing else', () => {
  const x = page();
  const d = { host: 7n, p: 2, q: 0, tile: 30, faction: 2, troops: 400, arriveBell: TURN + 2, seq: 5 };
  const told = [{ host: '7', p: 2, q: 0, tile: 30, faction: 2, troops: 400, arriveBell: TURN + 2 }];
  x.model.people = () => ({ departures: [d] });
  assert.deepEqual(x.facts().departures, told);
  x.model.people = { departures: [d] };
  assert.deepEqual(x.facts().departures, told);
  x.model.people = () => { throw new Error('unreadable'); };
  assert.deepEqual(x.facts().departures, []);
});

test('another nation\'s marches whose arrival turn has come, as the public log tells them: sealed, or opened — and once opened, the earliest turn its clashes can be decided, whether the map shows its host now, and whether that moment is LANDED_GRACE seconds past', () => {
  // (hosts of village 0 of Province (2, 0) — faddr.mjs names the village in a host's number —, which the rings say is nation 2's)
  const H = seq => hostId({ p: 2, q: 0, site: 0, gen: 0, seq }).toString();
  const depart = (host, arrive) => ({ record: { name: 'DEPART', host_id: host, origin_p: 2, origin_q: 0, origin_tile: 30, dep_mass: 400, depart_bell: arrive - 2, arrive_bell: arrive } });
  const reveal = (host, arrive) => ({ record: { name: 'REVEAL', host_id: host, arrive, p: 1, q: 0, tile: 9 } });
  /** The marches whose arrival turn has come of a page looked at `now`, whose log has these records; `tokens`: the map's of this frame; `clock`: the season's figures. */
  const dueOf = (chronicle, { now = NOW, tokens = null, clock = null } = {}) => {
    const x = page({ now });
    x.fs.chronicle = chronicle;
    x.fs.overviews.set(2, { provinces: [{ p: 2, q: 0, sites: [1, ...Array(11).fill(0)], owners: [2, ...Array(11).fill(255)] }] });
    if (clock) x.fs.clock = clock;
    return x.facts({ tokens }).due;
  };
  const left = (seq, arrive) => ({ host: H(seq), p: 2, q: 0, tile: 30, faction: 2, troops: 400, arriveBell: arrive });
  const log = [depart(H(1), TURN - 1), reveal(H(1), TURN - 1), depart(H(2), TURN - 1)];
  // (both arrived in the turn before this one: the one opened waits for that turn's clashes — decided at the earliest a
  // minute into the next turn, 700 s of a wait of 1,260 over —; the other is sealed still)
  assert.deepEqual(dueOf(log), [
    { ...left(1, TURN - 1), opened: { p: 1, q: 0, tile: 9, bell: TURN - 1 }, decideBell: TURN + 1, waitShare: 700 / 1260, standing: false, over: false },
    { ...left(2, TURN - 1), opened: null },
  ]);
  // the map's tokens of this frame show its host: it stands
  assert.deepEqual(dueOf(log, { tokens: [{ hosts: [H(1)] }] }).map(d => d.standing), [true, undefined]);
  // one that arrived two turns ago: its clashes could be decided 60 s into this turn; two minutes later the draw is
  // taken as come — a host the Province then holds is the map's to show
  const late = [depart(H(3), TURN - 2), reveal(H(3), TURN - 2)];
  assert.deepEqual(dueOf(late, { now: NOW + 79 }).map(d => [d.decideBell, d.over]), [[TURN, false]]);
  assert.deepEqual(dueOf(late, { now: NOW + 80 }).map(d => [d.decideBell, d.over]), [[TURN, true]]);
  // without the season's figures no turn is said, and none is taken as come
  assert.deepEqual(dueOf([...late, ...log], { clock: { genesisTs: GENESIS } }).map(d => [d.host, 'decideBell' in d, d.over]), [[H(3), false, false], [H(1), false, false], [H(2), false, undefined]]);
});

test('what the connection asks before it reads anything: the turn now; whether the page knows its world; whether it is under the fog of war — and so whether the living map may be on it —; whether it was opened for local play on this machine', () => {
  // the turn now and how far it has run, by the chain's clock — nothing before the page knows the chain's time or the season's first second
  assert.deepEqual(turnNow({ chain: { now: () => NOW }, clock: { genesisTs: GENESIS } }), { bell: TURN, turnShare: 100 / BELL_SECS });
  assert.equal(turnNow({ chain: { now: () => 0 }, clock: { genesisTs: GENESIS } }), null);
  assert.equal(turnNow({ chain: { now: () => NOW }, clock: {} }), null);
  assert.equal(turnNow({}), null);
  // the world: a pinned season, a season's record, or its clock
  assert.deepEqual([null, {}, { pin: {} }, { record: {} }, { clock: {} }].map(worldKnown), [false, false, true, true, true]);
  // under the fog of war: the play page of a local test world or of a devnet season (map/fog.mjs fogActive); its view,
  // where the fog has one with a survey
  const view = { on: true, survey: { levelOf: () => 3 } };
  assert.equal(fogOf({}), null);
  assert.equal(fogOf({ localPlay: true, mode: 'tile' }), null, 'not the play page');
  assert.deepEqual(fogOf({ localPlay: true }), { on: false, view: null });
  assert.deepEqual(fogOf({ pin: { cluster: 'devnet' } }), { on: false, view: null });
  assert.deepEqual(fogOf({ localPlay: true, fog: view }), { on: true, view });
  assert.deepEqual(fogOf({ localPlay: true, fog: { ...view, on: false } }), { on: false, view: null });
  assert.deepEqual(fogOf({ localPlay: true, fog: { on: true, survey: {} } }), { on: false, view: null });
  // a page whose world cannot be asked is taken as one under the fog with no view
  const unaskable = Object.defineProperty({}, 'mode', { get() { throw new Error('unreadable'); } });
  assert.deepEqual(fogOf(unaskable), { on: false, view: null });
  // the living map is not put on a page under the fog (its switch is off), and only such a page holds it off
  assert.equal(LIVING_UNDER_FOG, false);
  assert.deepEqual([fogBars({}), fogBars({ localPlay: true }), fogBars({ localPlay: true, fog: view }), fogBars(unaskable)], [false, true, true, true]);
  // this machine: localhost, a .localhost name, 127.0.0.0/8, ::1 — nothing else
  assert.deepEqual(['localhost', 'LOCALHOST', 'a.localhost', '127.0.0.1', '127.255.255.255', '::1', '[::1]'].map(loopbackHost), Array(7).fill(true));
  assert.deepEqual(['127.256.0.1', '128.0.0.1', 'example.com', 'localhost.example', '', 5, null].map(loopbackHost), Array(7).fill(false));
  // opened for local play: a play page on this machine whose address says exactly localPlay=1
  const asks = (fs, hostname, search) => asksLocalPlay(fs, { hostname, search });
  assert.deepEqual([asks({}, 'localhost', '?localPlay=1'), asks({ mode: 'play' }, '127.0.0.1', '?a=2&localPlay=1')], [true, true]);
  assert.deepEqual([asks({ mode: 'tile' }, 'localhost', '?localPlay=1'), asks({}, 'example.com', '?localPlay=1'), asks({}, 'localhost', '?localPlay=true'), asks({}, 'localhost', ''), asksLocalPlay({}, null)], [false, false, false, false, false]);
});

test('what the facts are of: the chain second now, the season\'s first second, the turn now and how far it has run, the viewer\'s nation — none where the page names no whole number —; and no facts before the page knows the chain\'s time and the season\'s first second', () => {
  const x = page();
  const f = x.facts();
  assert.deepEqual([f.now, f.genesisTs, f.bell, f.turnShare, f.viewerFaction, f.fog], [NOW, GENESIS, TURN, 100 / BELL_SECS, 0, null]);
  for (const viewerFaction of [2.5, '2', null]) {
    x.model.viewerFaction = viewerFaction;
    assert.equal(x.facts().viewerFaction, null, `nation ${viewerFaction}`);
  }
  assert.equal(page({ now: 0 }).facts(), null);
  const unknown = page();
  unknown.fs.clock = { window: () => BELL_SECS, margin: 60 };
  assert.equal(unknown.facts(), null);
});
