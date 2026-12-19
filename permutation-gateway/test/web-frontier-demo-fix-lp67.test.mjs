// fix-lp67 (owner r0ze 2026-12-06 15:06 — inbox 2026-12-06-1506-r0ze-lp67-vpr522.md; questions 2026-12-06-0920-loop-play67-
// questions.md; evidence reports/loop-play67.md BREAK-2/3, loop-play68.md):
//   Q-LP67-2 (a)   the turn captions fold into ONE a village on a small screen (phone upright or sideways), and on a larger
//                  one when two would touch; a caption is never moved aside onto the HUD's rows or the goal card
//   Q-LP67-2 unit  each caption is the TURN'S REAL GAIN, read from the store the HUD shows, with its resource's name
//   Q-LP67-3 (a)   the other nations' buildings: the world serves them with the plot record, the map draws those on tiles in
//                  sight now (fog unchanged, Q-BLD3-5 (a)), the rival village's card names them
// Keyless: the keyless viewer; no page, no socket.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { tileHex, locate } from '../../permutation-server/web/frontier/fgeo.mjs';
import { storeExactAt } from '../../permutation-server/web/frontier/fland.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as P from '../../permutation-server/web/frontier/hud/plots.mjs';
import * as S from '../../permutation-server/web/frontier/fx/stage.mjs';
import { strictTagPlace } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { boardRecords } from '../../permutation-server/web/frontier/map/board.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const WEB = '../../permutation-server/web/frontier/';
const at = (dq, dr, c = tileHex(0, 0, 30)) => { const l = locate(c.q + dq, c.r + dr); return { p: l.p, q: l.q, tile: l.idx }; };
// a holding of the page's shape: stores in milli-units, rate milli an hour, the carried remainder 0..3599
const store = (value, rate, t0 = 0, frac = 0, cap = 2_000_000) => ({ value, rate, cap, t0, frac });
const holding = (stores, production = stores.map(a => a.rate)) => ({ p: 0, q: 0, site: 0, tile: 30, tier: 0, stores, production, upkeep: stores.map(() => 0), queue: [] });
const unitsAt = (h, t, i) => Math.floor(storeExactAt(h, t, i).value / 1000);

test('Q-LP67-2 unit: storeTurnGain is what the store chip went up by over the turn — rate, carried remainder and cap; the same when the holding was settled mid-turn', () => {
  // food 55/h from t0 = 0: over the turn 600..1200 the chip goes from floor(9.166) to floor(18.333)
  const h = holding([store(0, 55_000)]);
  assert.equal(P.storeTurnGain(h, 1200, 0), unitsAt(h, 1200, 0) - unitsAt(h, 600, 0));
  assert.equal(P.storeTurnGain(h, 1200, 0), 9);
  for (const t of [600, 1800, 2400, 3000, 3600, 4200]) assert.equal(P.storeTurnGain(h, t, 0), unitsAt(h, t, 0) - unitsAt(h, t - 600, 0), `turn ending ${t}`);
  // settled at 900 (an order spent nothing): the snapshot starts inside the turn — taken back from the end at the rate
  const mid = storeExactAt(h, 900, 0), h2 = holding([store(mid.value, 55_000, 900, mid.frac)]);
  assert.equal(P.storeTurnGain(h2, 1200, 0), P.storeTurnGain(h, 1200, 0), 'the same gain as the untouched store');
  // full: nothing arrives past the cap
  assert.equal(P.storeTurnGain(holding([store(2_000_000, 55_000, 0, 0, 2_000_000)]), 1200, 0), 0);
  // upkeep eats it: nothing arrived
  assert.equal(P.storeTurnGain(holding([store(50_000, -3_000)]), 1200, 0), 0);
  assert.equal(P.storeTurnGain(null, 1200, 0), 0);
});

test('Q-LP67-2 unit: plotTurnGains — each building\'s own output over the turn as a store counts it (whole units, remainder carried), never more than the store really gained; never an hourly rate', () => {
  setLang('ja');
  const farm = { ...at(1, 0), item: 0, bonus: 3, copies: [5] };          // 12 + 3 = 15 food an hour
  const lib = { ...at(0, 1), item: 5, bonus: 0, copies: [5] };           // 3 science (+1 beside the Farm) = 4 an hour
  const village = { p: 0, q: 0, tile: 30 };
  // food: the village's own 40 an hour + the Farm's 15 = 55; science: the Library's 4 only
  const stores = [store(0, 55_000), store(0, 0), store(0, 0), store(0, 0), store(0, 0), store(0, 0), store(0, 4_000), store(0, 0)];
  const FS = { sample: { plots: true }, plots: { v: 1, village, options: {}, plots: [farm, lib] }, holdings: [{ ...holding(stores), p: 0, q: 0 }] };
  const H = FS.holdings[0];
  const turns = [1200, 1800, 2400, 3000, 3600, 4200];
  const farmN = turns.map(t => P.plotTurnGains(FS, t).find(c => c.item === 0)?.n ?? 0);
  assert.deepEqual(farmN, [3, 2, 3, 2, 3, 2], 'six turns of a 15-an-hour Farm: what arrived each turn');
  assert.equal(farmN.reduce((a, b) => a + b, 0), 15, 'an hour of captions = the hourly yield');
  for (const t of turns) {
    const sci = P.plotTurnGains(FS, t).find(c => c.item === 5)?.n ?? 0;
    assert.equal(sci, P.storeTurnGain(H, t, 6), `turn ${t}: science comes from the Library alone — its caption is the whole change of the store chip`);
    assert.ok((P.plotTurnGains(FS, t).find(c => c.item === 0)?.n ?? 0) <= P.storeTurnGain(H, t, 0), 'never more than the store gained');
  }
  // a full food store: nothing arrived, nothing said; upkeep eating most of it: the store's real gain, shared
  const full = { ...FS, holdings: [{ ...holding(stores.map((a, i) => (i === 0 ? store(2_000_000, 55_000, 0, 0, 2_000_000) : a))), p: 0, q: 0 }] };
  assert.equal(P.plotTurnGains(full, 1800).find(c => c.item === 0), undefined);
  const eaten = { ...FS, holdings: [{ ...holding(stores.map((a, i) => (i === 0 ? store(0, 3_000) : a))), p: 0, q: 0 }] };
  assert.equal(P.plotTurnGains(eaten, 1800).find(c => c.item === 0)?.n ?? 0, P.storeTurnGain(eaten.holdings[0], 1800, 0));
  // a bare record (no stores): each building's own output
  assert.deepEqual(P.plotTurnGains({ ...FS, holdings: [] }, 1800).map(c => [c.item, c.n]), [[0, 2], [5, 1]]);
  assert.deepEqual(P.plotTurnGains({ sample: {}, plots: null }, 1200), []);
});

test('Q-LP67-2 (a): the caption words — the resource named, folded per village with the sum of each resource; JA and EN', () => {
  const chips = [{ ...at(1, 0), resource: 'Food', n: 3 }, { ...at(0, 1), resource: 'Gold', n: 1 }, { ...at(1, 1), resource: 'Food', n: 2 }];
  const home = { p: 0, q: 0, tile: 30 };
  setLang('ja');
  assert.deepEqual(S.plotFloatChips(chips, home).map(c => c.text), ['食料 +3', '金 +1', '食料 +2']);
  assert.deepEqual(S.plotFloatChips(chips, home, { fold: true }), [{ ...home, text: '食料 +5 · 金 +1', icon: 'grain' }]);
  setLang('en');
  try {
    assert.deepEqual(S.plotFloatChips(chips, home, { fold: true }).map(c => c.text), ['Food +5 · Gold +1']);
    assert.equal(S.plotGainWords('Science', 4), 'Science +4');
  } finally { setLang('ja'); }
  assert.deepEqual(S.plotFloatChips([], home, { fold: true }), []);
  for (const c of S.plotFloatChips(chips, home)) assert.doesNotMatch(c.text, /\/時|\/h|^\+/, 'never an hourly rate, never a bare number');
});

test('Q-LP67-2 (a): small screens (390×844, 667×375, 667×360, 740×360) fold into ONE caption at the village; desktop one a building unless two would touch; every caption strict; reduced motion none', () => {
  for (const [w, h, small] of [[390, 844, true], [667, 375, true], [667, 360, true], [740, 360, true], [1440, 900, false], [1024, 768, false]]) assert.equal(S.plotSmallStage({ width: w, height: h }), small, `${w}×${h}`);
  const chips = [{ ...at(1, 0), resource: 'Food', n: 3 }, { ...at(0, 1), resource: 'Gold', n: 1 }, { ...at(-2, 2), resource: 'Ore', n: 1 }];
  const home = { p: 0, q: 0, tile: 30 };
  const run = ({ w, h, scale, mode = 'full' }) => {
    const played = [];
    const fx = { motionLevel: () => mode, view: () => ({ zoom: 1 }), size: () => ({ width: w, height: h }), play: (n, a) => played.push(a),
      anchor: (x, y) => ({ x: x * scale, y: y * scale }), pileRise: () => null };
    return { n: S.playPlotYields(fx, { chips, home, turn: 7 }), played };
  };
  const phone = run({ w: 390, h: 844, scale: 10 });
  assert.equal(phone.n, 1);
  assert.deepEqual([phone.played[0].p, phone.played[0].q, phone.played[0].tile, phone.played[0].text], [0, 0, 30, '食料 +3 · 金 +1 · 鉱石 +1']);
  assert.equal(run({ w: 667, h: 375, scale: 10 }).n, 1, 'sideways too');
  const apart = run({ w: 1440, h: 900, scale: 10 });   // tiles ~760 px apart: no two touch
  assert.equal(apart.n, 3);
  assert.ok(apart.played.every(a => a.strict === true && a.dur === S.PLOT_FLOAT_SECS), 'never moved aside');
  assert.equal(run({ w: 1440, h: 900, scale: 0.3 }).n, 1, 'neighbouring tiles ~25 px apart: the captions would touch — folded');
  assert.equal(run({ w: 390, h: 844, scale: 10, mode: 'reduced' }).n, 0, 'reduced motion: none');
  assert.equal(run({ w: 1440, h: 900, scale: 10, mode: 'off' }).n, 0);
});

test('Q-LP67-2 (a): a strict caption stands over its tile, else under it, else not at all — never on a piece of the HUD (the goal card, the top row), never outside the free map, never for a tile under a piece', () => {
  const box = { w: 120, h: 30 }, A = { x: 300, y: 300 };
  const spots = [{ x: 300, y: 260 }, { x: 300, y: 335 }];
  const free = (boxes = [], bounds = { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }) => ({ free: { bounds, boxes, kept: [] } });
  assert.equal(strictTagPlace(null, free(), A, spots, box), 0, 'above');
  // the goal card over the space above the tile: under it
  const goal = { left: 100, top: 200, right: 700, bottom: 270 };
  assert.equal(strictTagPlace(null, free([goal]), A, spots, box), 1, 'under the tile');
  // a notice under it too: nowhere — not shown (the old rule moved it aside, onto the top row: loop-play67 BREAK-3)
  assert.equal(strictTagPlace(null, free([goal, { left: 100, top: 320, right: 700, bottom: 380 }]), A, spots, box), null);
  // the map's free part ends above (the top strip's band): the rise counts
  assert.equal(strictTagPlace(null, free([], { left: 0, top: 240, right: 800, bottom: 600, width: 800, height: 520 }), A, spots, box, 18), 1);
  // the page says what lies there: anything but the map is in the way; the tile itself under a piece — no caption
  const map = { id: 'frontier-map', contains: x => x === map }, card = { id: 'demo-goal', contains: () => false, closest: () => null };
  const el = { parentElement: null, contains: () => false, ownerDocument: { getElementById: id => (id === 'frontier-map' ? map : null), elementsFromPoint: (x, y) => (y < 280 ? [card, map] : [map]) } };
  assert.equal(strictTagPlace(el, free(), A, spots, box), 1, 'the goal card (by the page) over the upper spot');
  const under = { ...el, ownerDocument: { ...el.ownerDocument, elementsFromPoint: () => [card, map] } };
  assert.equal(strictTagPlace(under, free(), A, spots, box), null, 'its tile is under the card');
  // the turn captions are strict — and (fix-maplabels, owner Q-FLP67-3 (a)) every other caption too: no move-aside is left
  const eff = src(`${WEB}fx/effects.mjs`);
  assert.ok(eff.includes('const at = strictAt ?? want;'));
  assert.ok(eff.includes('const off = covered || !strictAt ||'));
  assert.ok(!eff.includes('s.free.place('), 'no caption of the effects is moved aside');
});

test('Q-LP67-2: the page asks for the turn that just ended (from its start bell), and for the real gains', () => {
  const app = src(`${WEB}app.mjs`);
  assert.ok(app.includes("import { plotTurnGains } from './hud/plots.mjs';"));
  assert.match(app, /const chips = plotTurnGains\(FS, [^;]+\); if \(chips\.length\) fxEmit\('plots:yield', \{ turn: bell, chips, home: FS\.plots\?\.village \?\? null \}\)/);
  assert.ok(app.includes('bellStart(FS.clock.genesisTs, bell)'));
});

test('Q-LP67-3 (a): the world serves the other nations\' buildings with the plot record; the page keeps them for the map and the card', async () => {
  let now = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => now, goal: true, science: true, economy: true, plots: true });
  live.seen(); now += 4_000; live.clock();
  assert.equal(live.testPlay.join(0).ok, true);
  now += 30_000; live.clock();
  const rec = live.plots(), np = live.nationPlots();
  assert.ok(Array.isArray(rec.others) && rec.others.length >= 2, 'the other nations\' villages with buildings');
  assert.deepEqual(rec.others.map(v => [v.nation, v.p, v.q, v.site, v.plots.map(x => x.item)]), np.villages.map(v => [v.nation, v.p, v.q, v.site, v.plots.map(x => x.item)]));
  for (const v of rec.others) {
    assert.ok(v.nation !== 0, 'never the player\'s own');
    for (const x of v.plots) assert.deepEqual(Object.keys(x).sort(), ['copies', 'item', 'p', 'q', 'tile'], 'where, what and when — nothing more');
  }
  // the map's record carries them (map/board.mjs → map/sprites.mjs)
  const b = boardRecords({ holdings: [], plots: rec });
  assert.deepEqual(b.others.map(v => v.plots.length), rec.others.map(v => v.plots.length));
  assert.equal(boardRecords({ holdings: [] }).others, undefined);
});

test('Q-LP67-3 (a): the rival village\'s card names its finished buildings — 「建物：書庫、石切り場」 / "Buildings: Library, Quarry"; only in sight; the map draws them only on tiles in sight', () => {
  const FS = { sample: { plots: true }, chain: { now: () => 100 }, plots: { v: 1, village: { p: 0, q: 0, tile: 30 }, options: {}, plots: [], others: [
    { nation: 2, p: 1, q: 1, site: 2, tile: 10, plots: [{ p: 1, q: 1, tile: 10, item: 5, copies: [50] }, { p: 1, q: 1, tile: 11, item: 2, copies: [60, 70] }, { p: 1, q: 1, tile: 12, item: 0, copies: [500] }] }] } };
  setLang('ja');
  assert.deepEqual(P.rivalBuildingNames(FS, { p: 1, q: 1, site: 2 }), ['石切り場 ×2', '書庫']);
  assert.equal(P.rivalBuildingsLine(P.rivalBuildingNames(FS, { p: 1, q: 1, site: 2 })), '建物：石切り場 ×2、書庫');
  assert.deepEqual(P.rivalBuildingNames(FS, { p: 1, q: 1, site: 3 }), [], 'another village');
  assert.deepEqual(P.rivalBuildingNames({ ...FS, sample: {} }, { p: 1, q: 1, site: 2 }), [], 'no plot world: nothing');
  assert.equal(P.rivalBuildingsLine([]), '');
  setLang('en');
  try { assert.equal(P.rivalBuildingsLine(P.rivalBuildingNames(FS, { p: 1, q: 1, site: 2 })), 'Buildings: Quarry ×2, Library'); } finally { setLang('ja'); }
  // the card says it only for another nation's village in sight now (level 3)
  const insp = src(`${WEB}hud/inspect.mjs`);
  assert.ok(insp.includes("const rivalBuilt = held && !site.mine && m.level === 3 ? rivalBuildingsLine(rivalBuildingNames(FS, { p: m.p, q: m.q, site: site.index })) : '';"));
  // the map: on tiles in sight now only (L3), finished copies only, no gold "yours" ring, the nation's roof
  const spr = src(`${WEB}map/sprites.mjs`);
  assert.ok(spr.includes('if (!far && rivalBy && t.lv === L3) rivalOf(t);'));
  assert.ok(spr.includes("const annex = !mineV ? (t.lv === L3 ? rivalHome?.get(`${t.p},${t.pq},${t.idx}`) ?? null : null)"));
  assert.ok(spr.includes('paintBuildingTile(g, t.x, t.y, RADIUS, { kind: BUILDING_KINDS[x.item], level: x.done, faction: x.nation ?? 0, own: false, at: { hq: t.q, hr: t.r, capped } });'));
  // (lane-d-catchup, verify-pr619 F2) with village-bld-wire's big art: the rival copy gets the own copy's layout and height
  // cap — the same `capped` reading as the own building's (a village, camp, relic or waystone just above keeps it low)
  const capRead = 'const capped = [keyOf(t.q, t.r - 1), keyOf(t.q + 1, t.r - 1)].map(k => byHex.get(k)).some(n => n && !n.cloud && (n.site !== undefined || n.camp || n.relic || n.waystone));';
  const rivalFn = spr.slice(spr.indexOf('const rivalOf = (t) => {'), spr.indexOf('const rivalOf = (t) => {') + 1400);
  assert.ok(rivalFn.includes(capRead), 'rivalOf reads the cap as the own building does');
  assert.equal(spr.split(capRead).length - 1, 2, 'the own and the rival building, one reading each');
  // no "season" / "AI" in what the player reads here
  for (const w of [P.rivalBuildingsLine(['書庫']), S.plotGainWords('Food', 3)]) assert.doesNotMatch(w, /season|シーズン|\bAI\b/i);
});
