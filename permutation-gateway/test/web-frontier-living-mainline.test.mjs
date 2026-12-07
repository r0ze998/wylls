// The living map on the main line's records (workstream 07): what the merge with the main line changed UNDER the
// living map without a line of it changing — the seven points of CHECKPOINT-2.ja.md, appendix B, as they were found
// to stand when each was looked at in the merged code (INTEGRATION.ja.md, chapter 10). Held here are the four that
// can be held by a test:
//   1  an expedition into the wide land is in the board's list of the viewer's marches (map/board.mjs ownMarches: a
//      road of two tiles, never `open`, `revealed` once the runner has opened its seal). The living map tells it as
//      a march; arrived and revealed it is no longer a seal that waits to be opened.
//   2  a caravan's arrival turn is the turn its arrival time falls in — what the map's own mark of that caravan says
//      (map/s1marks.mjs s1Marks, the main line's fix-loop13) —, not the turn after its last run.
//   6  the ore of a village's terrain is read through the main line's own reader, with the fallback the main line
//      gave it (the Holding's own record where the map has no reading): nothing of the living map reads another.
//   7  the middle tile of a first-ring Province takes the land's detail where the season says its rings 0–1 are
//      ordinary land (map/sprites.mjs centreLand), and not where a Seat's camp stands there.
// And one that was found later (2026-12-02, when living/workshop.mjs was read against the rules line by line):
//   8  research (the main line's world goal ②): the techs in effect for the viewer's own village are the main
//      line's own reading of the mask its record carries (flocalplay-research.mjs holdingTechs), and with them the
//      workshops of a village that knows agriculture are read. Until then the living map read every village
//      without them: one with agriculture carries a food rate the reading did not know, and nothing was said of
//      its workshops.
// And one the owner decided (2026-12-07, UNITS.ja.md 5-11):
//   9  the turn's ledger counts the viewer's own village's stores as the rules' settle leaves them (living/workshop.mjs
//      settleS1), and where that reading says nothing — the demo's world settles a store or two at a time, so its
//      stores stand at different seconds and its record does not pass the rules' own check — as the page's own
//      projection leaves them (fland.mjs projectedHolding), only where the two cannot differ: no workshops, no item
//      of the queue done but walls, no dormancy begun since the oldest store's second (living/index.mjs ledgerStores).
// Not held by a test, and said in the record instead: 3 (the map moves a second column of the viewer's aside; the
// living map's line stays where the road has it — some 40 screen px beside its column), 4 (only the map's own
// 「留守」 line reads the turn the chain was last SEEN in; the living map takes "arrived" from the board), 5 (the
// frames the living map asks for are drawn at most every 70 ms on the page — held only as the two numbers).
// (This file runs the page's own modules. Run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-mainline.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BELL_SECS, bellAt } from '../../permutation-server/web/frontier/clock.mjs';
import { fastestPath, pack, stepSecsOf } from '../../permutation-server/web/frontier/fcaravan.mjs';
import { locate, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { TIER_BONUS_PCT, projectedHolding } from '../../permutation-server/web/frontier/fland.mjs';
import { ORE_BASE_PER_HOUR, s1OreBase, setOreExtraProvider, setS1 } from '../../permutation-server/web/frontier/fs1.mjs';
import { buildingsOf, ownMarches } from '../../permutation-server/web/frontier/map/board.mjs';
import { AMBIENT_FRAME_MS } from '../../permutation-server/web/frontier/map/fmap.mjs';
import { markerTagText, revealedWaitText } from '../../permutation-server/web/frontier/map/hostmarks.mjs';
import { caravanArriveBell, s1Marks } from '../../permutation-server/web/frontier/map/s1marks.mjs';
import { setCentreLand } from '../../permutation-server/web/frontier/map/sprites.mjs';
import { RESOURCE_ORDER } from '../../permutation-server/web/frontier/resources.mjs';
import { castOf } from '../../permutation-server/web/frontier/living/actors.mjs';
import { routeHexes, turnsOnRoad } from '../../permutation-server/web/frontier/living/carts.mjs';
import { setCentreFree, takesScatter } from '../../permutation-server/web/frontier/living/detail/ground.mjs';
import { readFacts, techsOf, tierBaseOf } from '../../permutation-server/web/frontier/living/facts.mjs';
import { holdingTechs, villageMaskOf } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { LIVING_FRAME_MS, ledgerStores, startLiving } from '../../permutation-server/web/frontier/living/index.mjs';
import { createLedger, ledgerLines } from '../../permutation-server/web/frontier/living/ledger.mjs';
import { ARMS, DORMANT_AFTER, settleS1 } from '../../permutation-server/web/frontier/living/workshop.mjs';
import { settleHolding } from '../screens/rules.mjs';

/** The chain second the season's turn 0 began (not the chain's zero: a turn counted from the wrong second shows), the turn now, and the chain second now. */
const GENESIS = 1_700_000_123, TURN = 40, NOW = GENESIS + TURN * BELL_SECS + 100, ALL = ((1n << 61n) - 1n).toString();
/** A page's records for the facts (living/facts.mjs readFacts), with nothing in them: the chain's clock at `now`, a survey that sees everything. */
function page({ now = NOW } = {}) {
  const clock = { now };
  const fs = { chain: { now: () => clock.now, rate: 1 }, clock: { genesisTs: GENESIS, window: () => BELL_SECS, margin: 60 }, nowBell: Math.floor((now - GENESIS) / BELL_SECS), chronicle: [], overviews: new Map(), provinces: new Map(), holdings: [], marches: [], life: new Map(), s1: { caravans: { moving: [] } } };
  const board = { hosts: [], marches: [], arrivals: [], lead: null, work: null, nowBell: fs.nowBell };
  const model = { survey: { levelOf: () => 3, board }, viewerFaction: 0, s1: { vaults: [], structures: [], caravans: [] }, people: () => ({ departures: [] }) };
  return { fs, board, model, clock, cast: () => castOf(readFacts(fs, model)), facts: () => readFacts(fs, model) };
}

test('1 — an expedition into the wide land: told as a march while it is on the road; arrived and sealed it waits to be opened; once the runner has opened it, it is no seal that waits any more', () => {
  const HOST = '700', FROM = { p: 1, q: 0, tile: 30 }, DEST = { p: 130, q: -2, tile: 7 };
  /** The page's list of marches with one expedition in it (controller.mjs readMarches), and the board's rows made of it by the map's own reader. */
  const withExpedition = (stage, { arrive = TURN + 3, pipeline = null } = {}) => {
    const x = page();
    x.fs.marches = [{ expedition: { host: HOST, stage, origin: FROM, dest: DEST, arriveBell: arrive }, transit: { hostId: HOST, departBell: TURN - 1, arriveBell: arrive }, ...(pipeline ? { facts: { pipeline } } : {}) }];
    x.board.marches = ownMarches(x.fs);
    return x;
  };
  // on the road: the board's row is a road of two tiles, and the cast's march is that road
  const road = withExpedition('sealed');
  assert.deepEqual(road.board.marches.map(m => [m.host, m.known, m.arrived, m.open, m.expedition, m.hexes.length]), [[HOST, true, false, false, true, 2]]);
  const march = road.cast().find(a => a.kind === 'march');
  assert.equal(march.id, `march:${HOST}`);
  assert.deepEqual(march.hexes, [tileHex(FROM.p, FROM.q, FROM.tile), tileHex(DEST.p, DEST.q, DEST.tile)].map(h => ({ q: h.q, r: h.r })));
  assert.equal(march.arriveBell, TURN + 3);
  // arrived, its seal not opened: it lies on its destination and waits to be opened — as the map's own line says
  const sealed = withExpedition('sealed', { arrive: TURN });
  assert.equal(sealed.board.marches[0].arrived, true); assert.equal(sealed.board.marches[0].revealed, false);
  assert.deepEqual(sealed.cast().map(a => [a.id, a.place]), [[`await:${HOST}`, DEST]]);
  assert.notEqual(markerTagText(sealed.board.marches[0]), revealedWaitText());
  // arrived, opened by the runner (the board never says `open` of an expedition; it says `revealed`): no seal that waits
  const opened = withExpedition('revealed', { arrive: TURN });
  assert.deepEqual([opened.board.marches[0].open, opened.board.marches[0].revealed], [false, true]);
  assert.equal(markerTagText(opened.board.marches[0]), revealedWaitText(), 'the map\'s own line: opened, the result is waited for');
  assert.deepEqual(opened.cast().map(a => a.id), [], 'the page has not read the stage of its turn: nothing is said of it here — the map\'s own line says it');
  assert.deepEqual(opened.facts().marches.map(m => [m.host, m.open]), [[HOST, true]]);
  // …and where the page's list says the stage of its arrival turn, it waits for that turn to be decided. (The rule,
  // for the day the list says it: today the page's list gives an expedition's row no stage — flocalplay-expedition.mjs
  // makes it with `pipeline: null` —, so on a page an opened expedition is told by the map's own line alone.)
  const waits = withExpedition('revealed', { arrive: TURN, pipeline: 'awaitingSeed' });
  assert.deepEqual(waits.cast().map(a => [a.id, a.place, a.stage]), [[`pending:${HOST}`, DEST, 'awaitingSeed']]);
  // an expedition that has arrived and was NOT opened is not taken as open (with or without a stage): it lies sealed
  assert.deepEqual(withExpedition('sealed', { arrive: TURN, pipeline: 'awaitingSeed' }).cast().map(a => a.id), [`await:${HOST}`]);
  // a march that is no expedition is as it was: `revealed` alone opens nothing
  const plain = page();
  plain.board.marches = [{ host: '701', known: true, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], departBell: TURN - 2, arriveBell: TURN, arrived: true, open: false, revealed: true, dest: FROM }];
  assert.deepEqual(plain.cast().map(a => a.id), ['await:701']);
  // settled: the board lists it no more
  assert.deepEqual(withExpedition('settled', { arrive: TURN - 3 }).board.marches, []);
});

test('2 — a caravan arrives in the turn its arrival time falls in, as the map\'s own mark of it says — not in the turn after its last run; the turn after its last run only where that time gives no turn', () => {
  const from = { p: 1, q: 0, tile: 20 }, lands = [{ p: 1, q: 0, passable: ALL, rough: '0', road: '0' }];
  /**
   * A caravan of tag 77 that leaves `from` at chain second `leave` along `dirs` (the road, step by step), as the
   * public feed lists one; on a page looked at `at` seconds after it left. Returns what the map's own mark of it says
   * — made as the page makes it (app.mjs s1MarksNow: the season's clock for its arrival time) —, what the living
   * map's facts and cast say, and the two ways of counting.
   */
  const told = (leave, dirs, at = 100) => {
    const x = page({ now: leave + at });
    x.fs.provinces.set('1,0', { bell: TURN, province: { p: 1, q: 0, entries: [], passableMask: ALL, roughMask: '0', roadMask: '0' } });
    const secs = stepSecsOf(from, dirs, lands), total = secs[secs.length - 1], arriveTs = leave + total, end = routeHexes(from, dirs).at(-1), to = locate(end.q, end.r);
    const feed = { ownerTag: '77', seq: 3, faction: 2, cargo: [0, 5, 0, 0, 0, 0, 0, 0], path: [...pack(dirs)], steps: dirs.length, provinces: [{ p: 1, q: 0 }], src: { ...from }, dst: { p: to.p, q: to.q, tile: to.idx, kind: 2, at: 0 },
      runs: [{ firstBell: Math.floor((leave - GENESIS) / BELL_SECS) + 1, n: turnsOnRoad(leave, total, GENESIS) }], arriveTs, raided: false };
    x.fs.s1.caravans.moving.push(feed);
    const marks = s1Marks(x.fs.s1, { own: 77n, bell: x.fs.nowBell, provinces: x.fs.provinces, bellOfTs: ts => bellAt(GENESIS, ts) });
    x.model.s1 = marks;
    const cart = x.facts().carts[0], actor = x.cast().find(a => a.kind === 'cart');
    return { total, byTime: bellAt(GENESIS, arriveTs), byRuns: caravanArriveBell(feed), mark: marks.caravans[0].arriveBell, facts: cart?.arriveBell, cast: actor?.arriveBell, key: cart?.key };
  };
  const road = fastestPath(from, { p: 1, q: 0, tile: 40 }, lands).dirs;
  // it leaves 400 s into turn 40 and walks 720 s: it arrives 520 s into turn 41, having seen one turn begin on the road
  assert.deepEqual(told(GENESIS + TURN * BELL_SECS + 400, road), { total: 720, byTime: TURN + 1, byRuns: TURN + 2, mark: TURN + 1, facts: TURN + 1, cast: TURN + 1, key: '77:3' });
  // it arrives at the very second turn 41 begins: turn 41 (that turn has begun as it arrives; no turn begins on the road after turn 40's)
  assert.deepEqual(told(GENESIS + (TURN + 1) * BELL_SECS - 720, road), { total: 720, byTime: TURN + 1, byRuns: TURN + 1, mark: TURN + 1, facts: TURN + 1, cast: TURN + 1, key: '77:3' });
  // …and one second before it: turn 40
  assert.deepEqual(told(GENESIS + (TURN + 1) * BELL_SECS - 721, road), { total: 720, byTime: TURN, byRuns: TURN + 1, mark: TURN, facts: TURN, cast: TURN, key: '77:3' });
  // a caravan that arrives in the season's turn 0: its time gives no turn the map's mark will say (it says a turn from 1 on), and both fall back to the turn after its last run
  const short = road.slice(0, 2);
  assert.deepEqual(told(GENESIS + 50, short), { total: 360, byTime: 0, byRuns: 1, mark: 1, facts: 1, cast: 1, key: '77:3' });
});

test('6 — the ore of a village\'s terrain: the living map reads it through the main line\'s reader, with its fallback to the Holding\'s own record', () => {
  setS1({ layoutVersion: 2, programVersion: 4 });
  try {
    const holding = { p: 1, q: 0, site: 2, tile: 30, tier: 1, terrainOre: String((ORE_BASE_PER_HOUR + 7) * 1000), production: [0n, 0n, 0n, s1OreBase(7, TIER_BONUS_PCT[1]) + 2n * 3000n, 0n, 0n, 0n, 0n] };
    // the map has no reading (its terrain is not loaded): the Holding's own record — 7 above the base
    setOreExtraProvider(() => null);
    assert.equal(tierBaseOf(holding)(1)[3], s1OreBase(7, TIER_BONUS_PCT[1]));
    assert.equal(tierBaseOf(holding)(0)[3], s1OreBase(7, TIER_BONUS_PCT[0]));
    assert.deepEqual(buildingsOf(holding, { oreExtra: null }), buildingsOf(holding), 'no reading handed in: the reader falls back by itself');
    // the map has a reading: that one, before the Holding's
    setOreExtraProvider(() => 3);
    assert.equal(tierBaseOf(holding)(1)[3], s1OreBase(3, TIER_BONUS_PCT[1]));
    assert.deepEqual(buildingsOf(holding, { oreExtra: 3 }), buildingsOf(holding), 'the reading the living map hands in is the map\'s own: one number');
    // neither: the ore's base is not known, and the living map takes the M1 base for the workshop's reckoning (living/facts.mjs tierBaseOf)
    setOreExtraProvider(() => null);
    const bare = { ...holding, terrainOre: undefined };
    assert.equal(typeof tierBaseOf(bare)(1)[3], 'bigint');
  } finally { setOreExtraProvider(null); setS1(null); }
});

test('8 — research: the techs in effect for the viewer\'s own village are the main line\'s reading of the mask its record carries, and with them the workshops of a village that knows agriculture are read', () => {
  // (research.rs: with agriculture the program writes a food rate a tenth above the production's. The mask is two
  // reserved bytes of the record — the techs in bits 0–11, the nation it was written for, plus one, in bits 12–14 —,
  // which the herald's decoding keeps beside the decoded record: herald.mjs, flocalplay-research.mjs villageMaskOf)
  const bytes = word => { const b = new Uint8Array(1260); b[1258] = word & 0xff; b[1259] = word >> 8; return b; };
  const t0 = BigInt(NOW - 100), store = (value, rate) => ({ value: BigInt(value), rate: BigInt(rate), cap: 2_000_000n, t0, frac: 0n });
  // a hamlet with one workshop and plenty of ore and wood, as the program left it a hundred seconds ago: 40 food an
  // hour are 44 with agriculture, less an upkeep of 3; 20 ore less the 8 a workshop uses, 10 wood less its 4, 4 arms
  const record = { p: 1, q: 0, site: 2, tile: 30, tier: 0, lastOwnerAction: NOW - 100, lentWorkshops: 0, reserve: [],
    stores: [store(0, 41_000), store(100_000, 6_000), store(0, 0), store(100_000, 12_000), store(0, 4_000), store(0, 0), store(0, 0), store(0, 0)],
    production: [40_000n, 10_000n, 0n, 20_000n, 4_000n, 0n, 0n, 0n], upkeep: [3_000n, 0n, 0n, 0n, 0n, 0n, 0n, 0n], queue: [null, null, null, null] };
  const withMask = (word, more = {}) => Object.defineProperty({ ...record, ...more }, 'researchMask', { value: villageMaskOf(bytes(word)), enumerable: false });
  const AGRICULTURE = 1, mine = withMask((1 << 12) | AGRICULTURE), taken = withMask((3 << 12) | AGRICULTURE);
  assert.deepEqual([techsOf(mine, 0), techsOf(mine, 2), techsOf(taken, 0), techsOf(record, 0)], [1, 0, 0, 0], 'the techs count for the nation the mask was written for; a record without a mask has none');
  assert.equal(techsOf(mine, 0), holdingTechs(mine, 0));
  /** The workshop the facts tell of the viewer's village (the viewer's nation is 0: `page`). */
  const workshopOf = holding => { const x = page(); x.fs.holdings = [holding]; return x.facts().workshop; };
  const w = workshopOf(mine);
  assert.deepEqual([w.state, w.bps, w.copies, w.perHour, w.dormant, w.p, w.q, w.site, w.tile, w.t0], ['full', 10000, 1, 4000, false, 1, 0, 2, 30, NOW - 100]);
  assert.equal(castOf(page().facts()).length, 0);
  // the same record of a village another nation took, or read without its mask: 41 food an hour is not what its
  // production gives without the tenth — nothing is said of its workshops (none is shown burning, none cold)
  assert.equal(workshopOf(taken), null);
  assert.equal(workshopOf(record), null);
  // a village that knows no agriculture is read as it always was: 40 food an hour less 3
  const plain = withMask(1 << 12, { stores: record.stores.map((s, i) => (i === 0 ? store(0, 37_000) : s)) });
  assert.deepEqual([techsOf(plain, 0), workshopOf(plain).state], [0, 'full']);
});

test('9 — the turn\'s ledger where the rules\' reading says nothing: the page\'s own projection, only where the two cannot differ — and then it is the demo world\'s own settle', () => {
  const T0 = NOW - 900;
  const store = (value, rate) => ({ value: BigInt(value), rate: BigInt(rate), cap: 2_000_000n, t0: BigInt(T0), frac: 0n });
  // a hamlet as the program leaves it, with no workshops: every store at one second; 40 food an hour less an upkeep of 3, 10 wood, 20 ore
  const program = { p: 1, q: 0, site: 2, tile: 30, tier: 0, lastOwnerAction: T0, lentWorkshops: 0, reserve: [],
    stores: [store(10_000, 37_000), store(5_000, 10_000), store(0, 0), store(3_000, 20_000), store(0, 0), store(0, 0), store(0, 0), store(0, 0)],
    production: [40_000n, 10_000n, 0n, 20_000n, 0n, 0n, 0n, 0n], upkeep: [3_000n, 0n, 0n, 0n, 0n, 0n, 0n, 0n], queue: [null, null, null, null] };
  const values = got => got.stores.map(a => Number(a.value));
  /** One store at second `t` (holding.rs Accrual::settle): the gain whole thousandths, the remainder carried. */
  const settledAt = (a, t) => { const num = a.frac + a.rate * (BigInt(t) - a.t0), rem = ((num % 3600n) + 3600n) % 3600n; return { ...a, value: a.value + (num - rem) / 3600n, frac: rem, t0: BigInt(t) }; };
  // the rules' reading speaks: it is the one counted
  const ruled = ledgerStores(program, NOW);
  assert.equal(ruled.from, 'rules');
  assert.deepEqual(values(ruled), values(settleS1(program, NOW)));
  // the demo's world after a trade (permutation-gateway/screens/liveworld.mjs settles the food and the ore alone, and
  // adds what the trade brought): two stores at the trade's second, the others where the program left them
  const TRADE = T0 + 333;
  const demo = { ...program, stores: program.stores.map((a, i) => (i === 0 || i === 3 ? { ...settledAt(a, TRADE), value: settledAt(a, TRADE).value + 2_500n } : a)) };
  assert.equal(settleS1(demo, NOW), null, 'the rules\' reading says nothing of it: its stores stand at two seconds');
  const paged = ledgerStores(demo, NOW);
  assert.equal(paged.from, 'page');
  assert.deepEqual(values(paged), values(projectedHolding(demo, NOW)), 'the page\'s own projection');
  assert.deepEqual(values(paged), demo.stores.map(a => Number(settledAt(a, NOW).value)), 'each store from its own second, at the rate its record carries');
  // …which is what the demo world's own settle makes of that record (permutation-gateway/screens/rules.mjs settleHolding)
  const asDemo = { ...demo, foodShortfall: 0, lastOwnerAction: Number(demo.lastOwnerAction), stores: demo.stores.map(a => ({ value: Number(a.value), rate: Number(a.rate), cap: Number(a.cap), t0: Number(a.t0), frac: Number(a.frac) })) };
  settleHolding(asDemo, NOW);
  assert.deepEqual(values(paged), asDemo.stores.map(a => a.value));
  assert.notDeepEqual(values(paged), values(ruled), 'the trade is in it');
  // where the two could differ, nothing is counted
  const none = (why, record, now = NOW) => assert.equal(ledgerStores(record, now), null, why);
  // (workshops: an input that runs dry sets the rates anew without a record, and the projection knows no conversion)
  none('a workshop', { ...demo, production: demo.production.map((v, i) => (i === ARMS ? 4_000n : v)) });
  none('a workshop lent', { ...demo, lentWorkshops: 1 });
  // (an item of the queue done by now — after the stores' seconds, between them, before them, at this very second —
  // sets the rates anew, and the projection sets them without the techs)
  const item = (kind, doneAt) => ({ kind, arg: 0, delta: 5_000n, doneAt: BigInt(doneAt) });
  for (const kind of [1, 2, 3]) for (const at of [NOW - 10, TRADE - 10, T0 - 10, NOW]) none(`an item of kind ${kind} done ${NOW - at} seconds ago`, { ...demo, queue: [null, item(kind, at), null, null] });
  // (an item of a kind the program does not know, done or still to come: its reading refuses the record)
  none('an item of a kind nothing here knows, done', { ...demo, queue: [item(9, NOW - 10), null, null, null] });
  none('an item of a kind nothing here knows, still to come', { ...demo, queue: [item(9, NOW + 100), null, null, null] });
  none('an item with no second', { ...demo, queue: [{ kind: 1, arg: 0, delta: 5_000n }, null, null, null] });
  // (dormancy begun since the oldest store's second: the stores that stand there would have slowed)
  none('dormancy begun ten seconds ago', { ...demo, lastOwnerAction: NOW - DORMANT_AFTER - 10 });
  none('dormancy begun a second after the oldest store\'s second', { ...demo, lastOwnerAction: T0 - DORMANT_AFTER + 1 });
  none('a moment that is no number', demo, Number.NaN);
  none('no moment', demo, null);
  none('a moment that is a word', demo, String(NOW));
  none('no stores', { ...demo, stores: [] });
  // where they cannot differ, it is counted
  const page = (why, record) => assert.equal(ledgerStores(record, NOW)?.from, 'page', why);
  page('an item still to come', { ...demo, queue: [item(1, NOW + 1), null, null, null] });
  page('walls done: they set no rate', { ...demo, queue: [item(4, NOW - 10), null, null, null] });
  page('a free slot as the page\'s codec gives it', { ...demo, queue: [{ kind: 0, arg: 0, delta: 0n, doneAt: 0n }, null, null, null] });
  page('dormant since before the oldest store\'s second: its record\'s rates are the dormant ones', { ...demo, lastOwnerAction: T0 - DORMANT_AFTER });
  page('no owner\'s action on the record', { ...demo, lastOwnerAction: undefined });
  // the turn's making told from such looks is what the stores grew by, look to look — no more: a turn watched whole,
  // a look every ten seconds, from five seconds before it to five after
  const ledger = createLedger({ bellSecs: BELL_SECS }), start = GENESIS + (TURN + 1) * BELL_SECS, looks = [];
  for (let t = start - 5; t <= start + BELL_SECS + 5; t += 10) {
    const bell = bellAt(GENESIS, t), got = ledgerStores(demo, t);
    assert.equal(got.from, 'page');
    ledger.sample(bell, t - (GENESIS + bell * BELL_SECS), 'the demo\'s record', values(got));
    looks.push(t);
  }
  const told = ledger.turn(TURN + 1), first = start - 5, last = looks.filter(t => bellAt(GENESIS, t) === TURN + 1).at(-1);
  assert.equal(told.whole, true);
  assert.deepEqual(told.gains, demo.stores.map(a => Number(settledAt(a, last).value - settledAt(a, first).value)));
  assert.deepEqual(ledgerLines(told.gains, RESOURCE_ORDER).map(l => [l.resource, l.n]), [['Food', 6], ['Ore', 3], ['Wood', 1]]);
});

test('7 — the middle tile of a first-ring Province takes the land\'s detail where the season says it is ordinary land, and not where a Seat\'s camp stands', () => {
  const tile = more => ({ q: 9, r: -4, x: 0, y: 0, name: 'grassland', lv: 3, ring: 1, ...more });
  try {
    // as the module loads: a camp stands there (the season with the centre) — and only on the middle tile of a FIRST-ring Province
    assert.equal(takesScatter(tile({ centre: true })), false);
    assert.equal(takesScatter(tile({ centre: false })), true);
    assert.equal(takesScatter(tile({ centre: true, ring: 2 })), true);
    // (Province (0, 0) — ring 0 — is land like any other since the map has no centre: the map's painter draws no camp there, and the detail is laid)
    assert.equal(takesScatter(tile({ centre: true, ring: 0 })), true);
    // the season says its rings 0–1 are ordinary land
    setCentreFree(() => true);
    assert.equal(takesScatter(tile({ centre: true })), true);
    // only a plain yes; a word that cannot be asked is taken as a camp
    setCentreFree(() => 1); assert.equal(takesScatter(tile({ centre: true })), false);
    setCentreFree(() => { throw new Error('no season'); }); assert.equal(takesScatter(tile({ centre: true })), false);
    setCentreFree(null); assert.equal(takesScatter(tile({ centre: true })), false);
    // the living map hands the detail the map's own word (map/sprites.mjs centreLand) when it is put on, and takes it back when it is taken off
    const kept = new Map();
    const put = (k, v) => { kept.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
    put('performance', { now: () => 1000 }); put('setTimeout', () => 0); put('clearTimeout', () => {}); put('setInterval', () => null); put('clearInterval', () => {}); put('location', { search: '' }); put('document', { hidden: false });
    try {
      const map = { source: () => ({}), art: { tiles: [], tokens: [] }, canvas: { dataset: {} }, tick() {}, invalidate() {} };
      // (a page that knows its world — it has its season's clock — and is not under the fog: the living map is put on at once)
      const on = () => startLiving({ map, engine: { onPaint: () => () => {}, motionLevel: () => 'full' }, fs: { clock: { genesisTs: GENESIS }, holdings: [], overviews: new Map(), provinces: new Map() } });
      const living = on();
      assert.equal(typeof living?.stop, 'function', 'put on');
      setCentreLand(false);
      assert.equal(takesScatter(tile({ centre: true })), false);
      const camp = [map.art.landDetailSig, map.art.standSig];
      setCentreLand(true);
      assert.equal(takesScatter(tile({ centre: true })), true, 'asked anew at every tile: the page may say it after the living map is on');
      assert.notEqual(map.art.landDetailSig, camp[0], 'the kept pictures of the land are made anew'); assert.notEqual(map.art.standSig, camp[1]);
      living.stop();
      assert.equal(takesScatter(tile({ centre: true })), false, 'taken off: the detail has no word of the season any more');
      // with the land's items left out (?items=0) the detail is on all the same, and its kept pictures are keyed by the season's word too
      put('location', { search: '?items=0' });
      setCentreLand(false);
      const plain = on(), was = map.art.landDetailSig;
      setCentreLand(true);
      assert.equal(takesScatter(tile({ centre: true })), true);
      assert.notEqual(map.art.landDetailSig, was, '?items=0: the kept pictures of the ground are made anew as well');
      plain.stop();
      // with the detail left out (?detail=0) the word is not handed over at all
      setCentreLand(true);
      put('location', { search: '?detail=0' });
      const bare = on();
      assert.equal(takesScatter(tile({ centre: true })), false);
      bare.stop();
    } finally { for (const [k, d] of kept) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } }
  } finally { setCentreFree(null); setCentreLand(false); }
});

test('5 — the frames: the living map asks for one every 50 ms; on the page the asking goes to the map\'s ambient frames, which are drawn at most every 70 ms', () => {
  assert.equal(LIVING_FRAME_MS, 50); assert.equal(AMBIENT_FRAME_MS, 70);
  // (the page mounts the effects engine with the map's `ambient` for its asking, where the map has one: fx/index.mjs)
  const mount = readFileSync(new URL('../../permutation-server/web/frontier/fx/index.mjs', import.meta.url), 'utf8');
  assert.ok(mount.includes('invalidate: () => (map.ambient ? map.ambient() : map.tick ? map.tick() : map.invalidate?.())'));
});
