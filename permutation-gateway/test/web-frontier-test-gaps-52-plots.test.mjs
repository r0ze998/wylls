// test-gaps-52 (2026-12-06): breaks of #508 / #511 (buildings on tiles, slices 1 and 2) that left every suite green.
// Each test names the deliberate break(s) it catches (evidence/test-gaps-52/scripts/muts.mjs). Owner rules asserted:
// Q-BLD-2/3/4/5/6/9/11/12, Q-BLD-I2/I3/I4, Q-V508-1 (a), Q-BLD-S2-1 (a). Deliberately NOT asserted (open questions
// Q-LP66-1..4): what a Build press says when no tile is free, which tile the demo's claim takes, the order among tiles
// of equal bonus ("best" is only ever compared with the world's own first option, or between different bonuses), and
// the phone camera / the card's "press a lit tile" sentence. Keyless: the keyless viewer; no key, no server, no port.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import * as R from '../screens/rules.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import { tileHex, locate, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as P from '../../permutation-server/web/frontier/hud/plots.mjs';
import * as S from '../../permutation-server/web/frontier/fx/stage.mjs';
import * as B from '../../permutation-server/web/frontier/map/board.mjs';
import { copyNumber, settled } from '../../permutation-server/web/frontier/hud/rulebook.mjs';
import { baseProduction, BUILD_ITEMS } from '../../permutation-server/web/frontier/fland.mjs';
import { startRow, TEXT } from '../demo/src/goalhud.mjs';

const { T, RESOURCE: X } = PL;
const V = tileHex(0, 0, 30);
const at = (dq, dr) => { const l = locate(V.q + dq, V.r + dr); return { p: l.p, q: l.q, tile: l.idx }; };
const same = (a, b) => a.p === b.p && a.q === b.q && a.tile === b.tile;
function ctxOf({ tier = 0, own = [], plots = [], terrainAt = () => [T.GRASSLAND, 0] } = {}) {
  const village = { p: 0, q: 0, tile: 30, tier };
  return { village, own, plots, info: (p, q, tile) => { const h = tileHex(p, q, tile); if (!h) return null; const [terrain, resource] = terrainAt({ p, q, tile }); return { terrain, resource, blocked: false }; } };
}

// ------------------------------------------------------------------ the rule (fplots.mjs)
test('Q-BLD-6: a Library is fed by ANY building beside it — another Library and a Mint too; a Mint only by a Mine or a Quarry [F1 F3]', () => {
  for (const other of PL.PLOT_ITEMS) {
    assert.equal(PL.plotFeeds(PL.LIBRARY, other), true, `a Library beside building ${other}`);
    assert.equal(PL.plotFeeds(PL.MINT, other), other === 2 || other === 3, `a Mint beside building ${other}`);
    for (const item of [0, 1, 2, 3]) assert.equal(PL.plotFeeds(item, other), false, 'the four producers take no adjacency');
  }
  const c = at(1, 0), lib = { ...at(2, 0), item: 5, bonus: 0, copies: [1] }, mint = { ...at(1, -1), item: 4, bonus: 0, copies: [1] };
  assert.equal(PL.plotAdjacency(5, c, [lib]), 1, 'a Library beside a Library');
  assert.equal(PL.plotAdjacency(5, c, [mint]), 1, 'a Library beside a Mint');
  assert.equal(PL.plotAdjacency(5, c, [lib, mint]), 2);
  assert.equal(PL.plotAdjacency(4, c, [lib, mint]), 0, 'a Mint is fed by neither');
  // two Libraries side by side lift each other: +1 each, every copy
  const pair = [{ ...c, item: 5, bonus: 0, copies: [1, 2] }, lib];
  assert.equal(PL.plotAdjacencyTotals(pair)[5], 3, '2 copies × 1 + 1 copy × 1');
});

test('Q-BLD-6 live timing: a copy done exactly at t counts at t; only copies done by t earn; only neighbours standing at t feed [F4 F5 F9 F10 F11]', () => {
  const mint = { ...at(1, 0), item: 4, bonus: 0, copies: [10, 30] }, mine = { ...at(1, -1), item: 3, bonus: 0, copies: [20] };
  const plots = [mint, mine];
  assert.equal(PL.plotDoneAt(mint, 9), 0);
  assert.equal(PL.plotDoneAt(mint, 10), 1, 'done at 10 counts at 10');
  assert.equal(PL.plotDoneAt(mint, 30), 2);
  assert.equal(PL.plotDoneAt(mint), 2, 'no time: every copy');
  assert.equal(PL.plotAdjacency(4, mint, plots, 19), 0, 'the Mine is still under way at 19');
  assert.equal(PL.plotAdjacency(4, mint, plots, 20), 1, 'it stands from its own done time');
  assert.equal(PL.plotAdjacency(4, mint, plots), 1, 'no time (the judge): built or under way');
  assert.deepEqual([15, 19, 20, 29, 30].map(t => PL.plotAdjacencyTotals(plots, t)[4]), [0, 0, 1, 1, 2], 'one Mint copy earns from 20, the second from 30');
  assert.deepEqual([9, 10, 19, 20, 30].map(t => PL.plotYield(mint, plots, 6, t)), [0, 6, 6, 7, 14], 'the floater number follows');
});

test('Q-BLD-2: the worked radius is 1/2/2/3 by tier — a tier-2 village has the 19 tiles of radius 2; an unknown tier is a hamlet [F6 F14]', () => {
  assert.deepEqual([0, 1, 2, 3].map(tier => PL.plotLand({ p: 0, q: 0, tile: 30, tier }).length), [7, 19, 19, 37]);
  assert.deepEqual([...PL.PLOT_LAND_RADIUS], [1, 2, 2, 3]);
  assert.equal(PL.plotLand({ p: 0, q: 0, tile: 30 }).length, 7, 'no tier: a hamlet');
  assert.equal(Math.max(...PL.plotLand({ p: 0, q: 0, tile: 30, tier: 2 }).map(t => t.d)), 2);
  assert.equal(PL.plotJudge(0, at(3, 0), ctxOf({ tier: 2 })).code, 'NotYourLand', 'a tier-2 village does not reach 3 without a claim');
  assert.equal(PL.plotJudge(0, at(3, 0), ctxOf({ tier: 3 })).ok, true);
});

test('Q-BLD-5: Wheat is +3 more for a Farm on any terrain it may stand on; Horses add nothing to a Mine [F7 F12]', () => {
  assert.equal(PL.plotBonus(0, T.FOREST, X.WHEAT), 3, 'wheat on a forest tile: no terrain bonus, the wheat counts');
  assert.equal(PL.plotBonus(0, T.HILLS, X.WHEAT), 3);
  assert.deepEqual(PL.plotBonusParts(0, T.HILLS, X.WHEAT), { terrain: 0, resource: 3, adjacency: 0 });
  assert.equal(PL.plotBonus(3, T.HILLS, X.HORSES), 2, 'hills +2; horses are no iron');
  assert.equal(PL.plotBonus(3, T.GRASSLAND, X.HORSES), 0);
  assert.equal(PL.plotBonus(3, T.MOUNTAIN, X.IRON), 4);
  assert.equal(PL.plotBonus(3, T.GRASSLAND, X.WHEAT), 0, 'wheat is the Farm\'s');
});

test('a plot keeps the tile\'s own bonus (terrain + resource), never the adjacency: the floater does not count a neighbour twice [F8]', () => {
  const plots = [], ctx = ctxOf({ tier: 1, plots, terrainAt: () => [T.GRASSLAND, 0] });
  PL.plotAdd(plots, 0, PL.plotJudge(0, at(1, 0), ctx), 1);            // a Farm
  const j = PL.plotJudge(5, at(2, 0), ctx);                           // a Library beside it
  assert.deepEqual([j.bonus, j.parts.adjacency], [1, 1]);
  const lib = PL.plotAdd(plots, 5, j, 1);
  assert.equal(lib.bonus, 0, 'the record keeps what the tile gives; the adjacency is counted live');
  assert.equal(PL.plotYield(lib, plots, 3, 1), 4, 'Library 3 + 1 beside the Farm (not 5)');
  assert.equal(PL.plotBonusOf(plots, 5), 0);
  assert.equal(PL.plotAdd(plots, 0, PL.plotJudge(0, at(1, 0), ctx), 2).bonus, 3, 'a Farm on grassland keeps +3');
});

// ------------------------------------------------------------------ the demo world (screens/liveworld.mjs option `plots`)
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation = 0, opts = {}) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, plots: true, ...opts });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, c, turns: n => { for (let i = 0; i < n; i++) { c.move(12_000); live.clock(); } } };
}
const tileOf = o => ({ p: o.p, q: o.q, tile: o.tile });

test('world (Q-BLD-2): own claimed tiles 2 and 3 from the village are building land, 4 is not; a claimed tile that is another village\'s site takes no building [W1 W4]', async () => {
  const { live, turns } = await joined(0);
  turns(30);
  const v = live.plots().village, h = tileHex(v.p, v.q, v.tile), pv = live.province(v.p, v.q);
  const dOf = tile => { const x = tileHex(v.p, v.q, tile); return hexDistance(h.q, h.r, x.q, x.r); };
  const sites = pv.sites.slice(0, pv.siteCount);
  const claim = async tile => (await live.relay('POST', '/gw/f/sample/territory', { p: v.p, q: v.q, tile })).body;
  // (the world's claim route takes the tile it is given; which tile the PAGE's claim button asks for is Q-LP66-2, not tested)
  const got = {};
  for (const d of [2, 3, 4]) {
    for (let tile = 0; tile < 61 && got[d] === undefined; tile++) {
      if (dOf(tile) !== d || sites.includes(tile) || pv.camp.tile === tile || pv.terrain[tile] >= T.MOUNTAIN) continue;
      if ((await claim(tile)).ok) got[d] = tile;
    }
    assert.ok(Number.isInteger(got[d]), `claimed a free tile ${d} from the village`);
    turns(2);
  }
  const site = sites.find(tile => dOf(tile) === 2);
  assert.ok(Number.isInteger(site), 'a village site 2 from the village');
  assert.equal((await claim(site)).ok, true, 'the site\'s tile is claimed too');
  turns(2);
  const rec = live.plots();
  for (const item of PL.PLOT_ITEMS) {
    const find = tile => rec.options[item].find(o => o.p === v.p && o.q === v.q && o.tile === tile);
    assert.deepEqual([find(got[2])?.land, find(got[2])?.d], ['claim', 2], `item ${item}: the claimed tile 2 away`);
    assert.deepEqual([find(got[3])?.land, find(got[3])?.d], ['claim', 3], `item ${item}: the claimed tile 3 away`);
    assert.equal(find(got[4]), undefined, `item ${item}: a claimed tile 4 away is no building land`);
    assert.equal(find(site), undefined, `item ${item}: another village's site, though claimed, is no option`);
  }
  const no = live.order('Build', { item: 1, tile: { p: v.p, q: v.q, tile: site } }, null);
  assert.deepEqual([no.ok, no.code], [false, 'PlotRule']);
  assert.match(no.error, /PlotBlocked/);
  assert.equal((await live.relay('POST', '/gw/f/sample/plot', { item: 1, p: v.p, q: v.q, tile: site })).body.refused, 'PlotBlocked');
  const far = live.order('Build', { item: 1, tile: { p: v.p, q: v.q, tile: got[4] } }, null);
  assert.deepEqual([far.ok, far.code], [false, 'PlotRule']);
  assert.match(far.error, /NotYourLand/);
  const b = live.order('Build', { item: 1, tile: { p: v.p, q: v.q, tile: got[3] } }, null);
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.ok(live.plots().plots.some(x => x.item === 1 && x.tile === got[3]), 'a Lumber camp stands on the claimed tile 3 away');
});

test('world: a live camp\'s tile on the village\'s land takes no building [W2]', async () => {
  const { live } = await joined(2);
  const rec = live.plots(), v = rec.village, pv = live.province(v.p, v.q), h = tileHex(v.p, v.q, v.tile), c = tileHex(v.p, v.q, pv.camp.tile);
  assert.deepEqual([pv.camp.state, hexDistance(h.q, h.r, c.q, c.r)], [1, 1], 'this home has a camp next to the village');
  assert.ok(pv.terrain[pv.camp.tile] < T.MOUNTAIN, 'on passable land (only the camp bars it)');
  for (const item of PL.PLOT_ITEMS) assert.ok(!rec.options[item].some(o => o.p === v.p && o.q === v.q && o.tile === pv.camp.tile), `item ${item}: the camp's tile is no option`);
  assert.equal(rec.options[0].length, 6, 'the village tile and five neighbours');
  const no = live.order('Build', { item: 0, tile: { p: v.p, q: v.q, tile: pv.camp.tile } }, null);
  assert.deepEqual([no.ok, no.code], [false, 'PlotRule']);
  assert.match(no.error, /PlotBlocked/);
  assert.deepEqual(live.plots().plots, [], 'nothing stands');
});

test('world: the tile the page chose is for THAT building\'s next Build only — another building\'s Build does not take it, and it is used once [W8 W9]', async () => {
  // another building's Build stands on its own first option, not on the tile chosen for the Farm
  {
    const { live } = await joined(1);
    const o = live.plots().options, farmPick = o[0][o[0].length - 1], lumberFirst = o[1][0];
    assert.ok(!same(farmPick, lumberFirst), 'the Farm\'s chosen tile is not the Lumber camp\'s first option');
    assert.equal((await live.relay('POST', '/gw/f/sample/plot', { item: 0, ...tileOf(farmPick) })).body.ok, true);
    assert.equal(live.order('Build', { item: 1 }, null).ok, true);
    assert.deepEqual(live.plots().plots.map(x => [x.item, x.p, x.q, x.tile]), [[1, lumberFirst.p, lumberFirst.q, lumberFirst.tile]], 'the Lumber camp stands on the world\'s first option for a Lumber camp');
  }
  // a chosen tile is used by one Build: the next Build of the same building, with no choice, takes the world's first option again
  {
    const { live, turns } = await joined(1);
    const o = live.plots().options[0], first = o[0], pick = o[o.length - 1];
    assert.ok(pick.bonus < first.bonus, `the chosen tile gives less (+${pick.bonus}) than the first option (+${first.bonus})`);
    assert.equal((await live.relay('POST', '/gw/f/sample/plot', { item: 0, ...tileOf(pick) })).body.ok, true);
    assert.equal(live.order('Build', { item: 0 }, null).ok, true);
    assert.deepEqual(live.plots().plots.map(x => [x.item, x.tile, x.copies.length]), [[0, pick.tile, 1]], 'the first Farm on the chosen tile');
    turns(40);
    const again = live.plots().options[0][0];
    assert.ok(again.bonus > pick.bonus && !same(again, pick), 'the first option is a better tile than the one chosen before');
    assert.equal(live.order('Build', { item: 0 }, null).ok, true);
    assert.ok(live.plots().plots.some(x => x.item === 0 && same(x, again) && x.copies.length === 1), 'the second Farm, with no choice, stands on the world\'s first option');
    assert.equal(live.plots().plots.find(x => same(x, pick)).copies.length, 1, 'not on the tile chosen for the first again');
  }
});

test('world (Q-BLD-6): a Library beside a Farm makes 3 + 1 science, every copy — the copy\'s own adjacency is added once; the record keeps each copy\'s done time [W11 W13 W20]', async () => {
  const { live, turns } = await joined(0);
  turns(200);
  const K = () => live.testPlay.kernel();
  const farm = live.plots().options[0][0];
  const fb = live.order('Build', { item: 0, tile: tileOf(farm) }, null);
  assert.equal(fb.ok, true, JSON.stringify(fb));
  // the record keeps the copy's done time: under way now, standing from then (the page's floater, scaffold and annex read it)
  const p0 = live.plots().plots[0], now = K().stores[0].t0;
  assert.equal(p0.copies[0], fb.doneAt, 'the copy\'s done time is the queue\'s');
  assert.ok(p0.copies[0] > now, 'under way, not standing yet');
  assert.equal(PL.plotYield(p0, live.plots().plots, 12, now), 0, 'no floater number while it is under way');
  turns(80);
  const lib = live.plots().options[5].find(o => o.parts.adjacency === 1 && !o.stack);
  assert.ok(lib, 'a tile beside the Farm');
  assert.equal(lib.bonus, 1);
  const s0 = K().production[R.RES.Science];
  for (let k = 1; k <= 2; k++) {
    const r = live.order('Build', { item: 5, tile: tileOf(lib) }, null);
    assert.equal(r.ok, true, JSON.stringify(r));
    turns(200);
    assert.equal(K().production[R.RES.Science] - s0, k * 4_000, `${k} Library cop${k > 1 ? 'ies' : 'y'}: 3 + 1 each`);
  }
  const rec = live.plots().plots, lp = rec.find(x => x.item === 5);
  assert.deepEqual([lp.copies.length, lp.bonus], [2, 0]);
  assert.equal(R.copyNumber({ ...K(), plots: rec }, 5), 3, 'the next Library is the 3rd copy: the plot\'s copies are counted, not the plots');
  assert.equal(PL.plotYield(lp, rec, 3, K().stores[0].t0), 8, 'the floater says what the world makes');
  assert.equal(PL.plotYield(rec.find(x => x.item === 0), rec, 12, K().stores[0].t0), 12 + farm.bonus);
});

test('world: the walls and the promotion stay on the village — never judged as a tile building; without `plots` /h/me carries no plots [W16 W18]', async () => {
  const { live } = await joined(0);
  for (const item of [6, 7]) {
    const r = live.order('Build', { item }, null);
    assert.notEqual(r.code, 'PlotRule', `item ${item}: not refused by the tile rule (${JSON.stringify(r).slice(0, 120)})`);
  }
  assert.deepEqual(live.plots().plots, [], 'and no plot is made for them');
  const off = await joined(0, { plots: false });
  const wallet = (await W.viewer({ keyless: true })).wallet;
  assert.equal('demoPlots' in off.live.herald(`/h/me/${wallet}`, new URL('http://x/')).body, false, 'Q-BLD-12: a world without plots sends none');
  assert.equal(live.herald(`/h/me/${wallet}`, new URL('http://x/')).body.demoPlots.v, 1);
});

test('world (Q-BLD-8): each other nation\'s building stands on ITS OWN village\'s land — the village tile, its worked radius, or a tile of its nation within 3 — never on the player\'s [W21]', async () => {
  // (the existing Q-BLD-8 test's "on its land" assertion ends in `|| true`: D-verify-pr511-1)
  const { live, turns } = await joined(0, { science: true, economy: true });
  turns(3);
  const np = live.nationPlots(), mine = live.plots().village, land = live.testPlay.land();
  assert.ok(np.villages.length >= 2 && np.log.length >= 2 && np.log.every(x => x.ok), 'the science and economy nations placed their buildings');
  for (const v of np.villages) {
    assert.notEqual(v.nation, 0, 'not the player\'s nation\'s village');
    assert.ok(!(v.p === mine.p && v.q === mine.q && v.tile === mine.tile));
    const disc = PL.plotLand({ p: v.p, q: v.q, tile: v.tile, tier: v.tier }), h = tileHex(v.p, v.q, v.tile);
    for (const x of v.plots) {
      const g = tileHex(x.p, x.q, x.tile), d = hexDistance(h.q, h.r, g.q, g.r);
      const onDisc = disc.some(l => same(l, x)), ownTile = land[`${x.p},${x.q}`]?.owners?.[x.tile] === v.nation;
      assert.ok(onDisc || (d <= PL.PLOT_CLAIM_REACH && ownTile), `nation ${v.nation}: building ${x.item} at ${x.p},${x.q},${x.tile} is ${d} from its village ${v.p},${v.q},${v.tile}`);
      assert.ok(x.copies.length >= 1 && x.copies.length <= PL.PLOT_MAX_LEVEL);
    }
    for (const e of np.log.filter(e => e.nation === v.nation)) assert.ok(v.plots.some(x => same(x, e) && x.item === e.item), 'the log names where it stands');
  }
});

// ------------------------------------------------------------------ the page's counting (hud/rulebook.mjs, map/board.mjs)
const hidden = (h, plots) => Object.defineProperty(h, 'plots', { value: plots, enumerable: false, configurable: true });

test('page: the next copy\'s number counts that building\'s plots only; a settled village still carries its plots (not enumerable) [P1 P2 P3]', () => {
  const base = baseProduction(0);
  const h = hidden({ tier: 0, production: base.map((b, i) => (i === 0 ? b + 30_000n : b)), queue: [], stores: [{ value: 0n, rate: 0n, cap: 1000n, t0: 0n, frac: 0n }] },
    [{ item: 0, bonus: 3, copies: [1, 2] }, { item: 3, bonus: 2, copies: [3] }, { item: 5, bonus: 0, copies: [4, 5, 6] }]);
  assert.deepEqual([0, 1, 3, 5].map(i => copyNumber(h, i)), [3, 1, 2, 4], 'Farm 2 + 1, Lumber camp 0 + 1, Mine 1 + 1, Library 3 + 1');
  const s = settled(h, 100);
  assert.equal(s.plots, h.plots, 'the plots ride along through the settling');
  assert.equal(Object.keys(s).includes('plots'), false, 'not enumerable: the holding\'s own fields are compared and copied elsewhere');
  assert.deepEqual([0, 3, 5].map(i => copyNumber(s, i)), [3, 2, 4], 'so the settled village counts the same');
  assert.equal('plots' in settled({ tier: 0, production: base, queue: [], stores: h.stores }, 100), false, 'a village without plots gets none (devnet, local)');
});

test('page: the village\'s built buildings are its plots\' copies less those still queued, kind by kind [P4 P5 P6 P7]', () => {
  const base = baseProduction(0).map(String);
  // 2 Farm copies (one still queued: kind 1 = production, arg 0 = Food), a Mine, 2 Library copies (one queued: arg 6 = Science)
  const h = { tier: 0, production: base, plots: [{ item: 0, copies: [10, 500] }, { item: 3, copies: [20] }, { item: 5, copies: [30, 600] }],
    queue: [{ doneAt: 500, kind: 1, arg: 0 }, { doneAt: 600, kind: 1, arg: 6 }, { doneAt: 0, kind: 0, arg: 0 }] };
  assert.deepEqual(B.buildingsOf(h), [1, 0, 0, 1, 0, 1], 'Farm 2 − 1 queued, Mine 1 (another kind\'s queue does not take it off), Library 2 − 1 queued');
  assert.deepEqual(B.buildingsOf({ ...h, queue: [] }), [2, 0, 0, 1, 0, 2], 'all done');
  assert.deepEqual(B.buildingsOf({ ...h, plots: [] }), [0, 0, 0, 0, 0, 0], 'plots but none placed: nothing built, whatever production says');
  // the board's own record of the village at work carries the plots as plain data (map/sprites.mjs draws from it)
  const HOME = { p: 2, q: 0, site: 3, gen: 1, tile: 7 };
  const fs = hold => ({ mode: 'play', nowBell: 42, holdings: [hold], marches: [], citizen: { faction: 0 }, wallet: { address: 'W' }, record: { rings: [0, 1, 2] },
    provinces: new Map([['2,0', { province: { p: 2, q: 0, entries: [], sites: [0, 1, 2, 7] } }]]) });
  const hold = () => ({ ...HOME, state: 2, tier: 0, transit: [], queue: [{ doneAt: 500n, kind: 1, arg: 0, delta: 15_000n }], stores: [], production: baseProduction(0), explore: { state: 0 } });
  const plots = [{ p: 2, q: 0, tile: 8, item: 0, bonus: 3, terrain: 0, resource: 0, copies: [10, 500] }, { p: 2, q: 0, tile: 7, item: 5, bonus: 0, terrain: 1, resource: 0, copies: [30] }];
  const work = B.boardRecords(fs(hidden(hold(), plots))).work;
  assert.deepEqual(work.plots, [{ p: 2, q: 0, tile: 8, item: 0, bonus: 3, copies: [10, 500] }, { p: 2, q: 0, tile: 7, item: 5, bonus: 0, copies: [30] }], 'each plot: its tile, kind, bonus and copies');
  assert.notEqual(work.plots[0].copies, plots[0].copies, 'a copy, not the holding\'s own list');
  assert.doesNotThrow(() => JSON.stringify(work));
  assert.deepEqual(B.buildingsOf(work), [1, 0, 0, 0, 0, 1], 'and the record counts as the holding does: Farm 2 − 1 queued, the Library');
  assert.equal('plots' in B.boardRecords(fs(hold())).work, false, 'a village without plots: no such field (devnet, local play — Q-BLD-12)');
});

// ------------------------------------------------------------------ the page's words and card (hud/plots.mjs)
const fsOf = options => ({ sample: { plots: true }, plots: { v: 1, village: { p: 0, q: 0, tile: 30 }, plots: [], options } });

test('Q-BLD-12: the page plays buildings on tiles only in a sample world that says so AND whose record is read [H3 H4]', () => {
  const rec = { v: 1, village: { p: 0, q: 0, tile: 30 }, plots: [{ ...at(1, 0), item: 0, bonus: 3, copies: [1] }], options: { 0: [{ ...at(1, 0), terrain: 0, resource: 0, bonus: 3, level: 2, stack: true }] } };
  assert.equal(P.plotsOn({ sample: { plots: true }, plots: rec }), true);
  for (const FS of [{ plots: rec }, { sample: {}, plots: rec }, { sample: { plots: 1 }, plots: rec }, { sample: { plots: true } }, { sample: { plots: true }, plots: null }, { sample: { plots: true }, plots: { ...rec, v: 2 } }, null]) {
    assert.equal(P.plotsOn(FS), false, JSON.stringify(FS)?.slice(0, 60));
    assert.deepEqual([P.plotOptions(FS, 0), P.plotsNow(FS), P.plotYieldChips(FS, 5)], [[], [], []], 'nothing is shown there (devnet, local play)');
  }
});

test('page words: which way a tile lies — north is up, all eight ways; the tile\'s resource by its own name [H5 H10]', () => {
  setLang('en');
  try {
    const v = { p: 0, q: 0, tile: 30 };
    const dir = (dq, dr) => P.plotDirection(v, at(dq, dr));
    assert.deepEqual([dir(1, 0), dir(0, 1), dir(-1, 1), dir(-1, 0), dir(0, -1), dir(1, -1)],
      ['east of the village', 'south-east of the village', 'south-west of the village', 'west of the village', 'north-west of the village', 'north-east of the village'], 'the six neighbours (r grows southward)');
    assert.deepEqual([dir(1, -2), dir(-1, 2)], ['north of the village', 'south of the village'], 'two away, straight up and down');
    assert.deepEqual([1, 2, 3, 0].map(P.plotResourceName), ['Wheat', 'Iron', 'Horses', '']);
    const FS = fsOf({ 3: [{ ...at(0, -1), terrain: T.HILLS, resource: X.IRON, bonus: 4, level: 1, stack: false }] });
    assert.equal(P.plotTileWords(FS, 3, FS.plots.options[3][0]), 'Tile 1 of 1: Hills (Iron), north-west of the village. Mine here: Ore +10/h. Best tile');
  } finally { setLang('en'); }
});

test('page words (Q-BLD-6): a tile that lifts the Mint / Library beside it says so, EN and JA; a lift of 0 is not said [H1 H2]', () => {
  const FS = fsOf({ 2: [{ ...at(1, 0), terrain: T.HILLS, resource: 0, bonus: 2, level: 1, stack: false, lift: { Gold: 1 } }, { ...at(-1, 0), terrain: T.PLAINS, resource: 0, bonus: 0, level: 1, stack: false }],
    0: [{ ...at(0, 1), terrain: T.GRASSLAND, resource: 0, bonus: 3, level: 1, stack: false, lift: { Gold: 0, Science: 2 } }] });
  const [q0, q1] = FS.plots.options[2], f0 = FS.plots.options[0][0];
  try {
    setLang('en');
    assert.equal(P.plotLiftWords(q0), ' (next door: Gold +1/h)');
    assert.equal(P.plotLiftWords(f0), ' (next door: Science +2/h)', 'only what it lifts');
    assert.equal(P.plotLiftWords(q1), '');
    assert.equal(P.plotLiftWords({ lift: { Gold: 0, Science: 0 } }), '');
    assert.equal(P.plotTileWords(FS, 2, q0), 'Tile 1 of 2: Hills, east of the village. Quarry here: Stone +10/h (next door: Gold +1/h). Best tile');
    assert.equal(P.plotTileWords(FS, 2, q1), 'Tile 2 of 2: Plains, west of the village. Quarry here: Stone +8/h');
    setLang('ja');
    assert.equal(P.plotLiftWords(q0), '（となりの建物に 金 +1/時）');
    assert.match(P.plotTileWords(FS, 2, q0), /石材 \+10\/時（となりの建物に 金 \+1\/時）。いちばん良いマス$/);
  } finally { setLang('en'); }
});

test('page: the lens\'s card — one row a lit tile in the world\'s order, each naming its own tile and yield; only the first is "best"; Cancel is its own button [H6 H7 H8 H9 H12 H13]', () => {
  setLang('en');
  try {
    const opts = [{ p: 1, q: -2, tile: 7, terrain: T.PLAINS, resource: X.WHEAT, bonus: 5, level: 1, stack: false }, { p: 0, q: 0, tile: 31, terrain: T.GRASSLAND, resource: 0, bonus: 3, level: 3, stack: true }, { p: 0, q: 0, tile: 30, terrain: T.FOREST, resource: 0, bonus: 0, level: 1, stack: false }];
    const FS = { ...fsOf({ 0: opts }), buildPick: { item: 0, token: 1 } };
    const html = String(P.plotPickCard(FS));
    const rows = [...html.matchAll(/<button[^>]*data-act="plot-here"[^>]*>[\s\S]*?<\/button>/g)].map(m => m[0]);
    assert.equal(rows.length, 3, 'a row a tile');
    assert.deepEqual(rows.map(r => r.match(/data-plot="([^"]*)"/)[1]), ['1,-2,7', '0,0,31', '0,0,30'], 'each row carries its tile as p,q,tile — what the press builds on');
    assert.ok(rows.every(r => /data-item="0"/.test(r)));
    assert.deepEqual(rows.map(r => /class="[^"]*\bbest\b[^"]*"/.test(r)), [true, false, false], 'only the first row is the best one');
    assert.equal(html.split('class="plot-best"').length - 1, 1, 'one "best" badge');
    assert.deepEqual(rows.map(r => r.match(/<strong class="plot-rate">([^<]*)<\/strong>/)[1]), ['Food +17', 'Food +15', 'Food +12'], 'the rate on each tile: the Farm\'s 12 + the tile');
    assert.match(rows[0], /Plains \(Wheat\)/);
    assert.match(rows[1], /<span class="plot-ground">Grassland, level 3<\/span>/, 'a stack says the level the copy makes');
    assert.doesNotMatch(rows[0], /level/);
    assert.match(rows[1], /aria-label="Tile 2 of 3: Grassland, [^"]*Farm here: Food \+15\/h, level 3"/, 'the row\'s name is the tile said in full');
    assert.equal(html.split('data-act="plot-cancel"').length - 1, 1, 'one Cancel');
    assert.equal(html.split('data-act="plot-here"').length - 1, 3, 'Cancel builds nowhere');
    assert.equal(String(P.plotPickCard({ ...FS, buildPick: null })), '', 'no pick: no card');
    assert.match(P.plotPlacedWords(0, opts[0]), /Farm.*Plains.*\(Food \+17\/h\)/, 'the placed words give the rate on that tile');
    assert.match(P.plotPlacedWords(5, { terrain: T.GRASSLAND, bonus: 1 }), /Library.*\(Science \+4\/h\)/);
  } finally { setLang('en'); }
});

// ------------------------------------------------------------------ the turn floater (fx/stage.mjs, Q-BLD-9)
test('Q-BLD-9: six tiles each show their own "+N" (seven fold); with no village to fold at, each still shows; every resource has its own icon; nothing under way shows [S1 S2 S6 S8]', () => {
  const chip = (i, resource = 'Food', n = 10) => ({ p: 0, q: 0, tile: i, resource, n });
  const six = Array.from({ length: 6 }, (_, i) => chip(i)), seven = [...six, chip(6, 'Ore')];
  assert.equal(S.PLOT_FLOAT_MAX, 6);
  assert.deepEqual(S.plotFloatChips(six, { p: 0, q: 0, tile: 30 }).map(c => [c.tile, c.text]), six.map(c => [c.tile, 'Food +10']), 'six: one a tile');
  assert.equal(S.plotFloatChips(seven, { p: 0, q: 0, tile: 30 }).length, 1, 'seven fold into one at the village');
  assert.deepEqual(S.plotFloatChips(seven).map(c => c.tile), [0, 1, 2, 3, 4, 5, 6], 'no village known: nothing to fold at, each shows');
  assert.deepEqual(S.plotFloatChips(seven, null).length, 7);
  assert.deepEqual(['Food', 'Wood', 'Stone', 'Ore', 'Gold', 'Science'].map(r => S.plotFloatChips([chip(1, r)])[0].icon), ['grain', 'wood', 'stone', 'ore', 'coin', 'tome']);
  assert.deepEqual(S.plotFloatChips([chip(1, 'Food', 0), chip(2, 'Food', 15), null, { p: 0, q: 0, tile: 'x', resource: 'Food', n: 3 }]).map(c => [c.tile, c.text]), [[2, 'Food +15']], 'a tile that yields nothing shows nothing');
});

test('Q-BLD-9: the "+N" comes after the turn\'s banner has cleared, at tile zoom from 0.75, one caption a tile; the stage plays it on `plots:yield` [S3 S4 S5 S7]', () => {
  const chips = [{ p: 0, q: 0, tile: 1, resource: 'Food', n: 15 }, { p: 0, q: 0, tile: 2, resource: 'Gold', n: 7 }, { p: 1, q: 0, tile: 1, resource: 'Ore', n: 6 }];
  const played = [], fx = zoom => ({ motionLevel: () => 'full', view: () => ({ zoom }), play: (n, a) => played.push([n, a]) });
  assert.equal(S.PLOT_FLOAT_ZOOM, 0.75);
  assert.equal(S.playPlotYields(fx(0.75), { chips, turn: 9 }), 3, 'shown at exactly the tile zoom');
  assert.equal(S.playPlotYields(fx(0.74), { chips, turn: 9 }), 0);
  assert.equal(played.length, 3);
  assert.ok(S.TOLL_CLEAR > 0);
  for (const [, a] of played) assert.ok(a.delay >= S.TOLL_CLEAR, `after the banner clears (${a.delay} ≥ ${S.TOLL_CLEAR})`);
  assert.deepEqual(played.map(([, a]) => [a.p, a.q, a.tile, a.text]), [[0, 0, 1, 'Food +15'], [0, 0, 2, 'Gold +7'], [1, 0, 1, 'Ore +6']], 'each over its own tile');
  assert.equal(new Set(played.map(([, a]) => a.seed)).size, 3, 'each caption its own seed (one a tile)');
  // the stage: the page's `plots:yield` event (app.mjs) plays them, only while the effects are mounted
  const subs = new Map(), bus = { on: (type, fn) => { subs.set(type, [...(subs.get(type) ?? []), fn]); return () => {}; }, emit: (type, p) => (subs.get(type) ?? []).forEach(fn => fn(p)) };
  const tags = [], noop = () => {};
  const stageFx = new Proxy({ mounted: true, staged: null, motionLevel: () => 'full', view: () => ({ zoom: 1 }), play: (n, a) => { if (n === 'tag' && String(a?.seed).startsWith('plotyield|')) tags.push(a); } }, { get: (o, k) => (k in o ? o[k] : noop), has: () => true });
  S.installStage(stageFx, { bus });
  assert.ok(subs.has('plots:yield'), 'the stage listens for the page\'s event');
  bus.emit('plots:yield', { turn: 12, chips, home: { p: 0, q: 0, tile: 30 } });
  assert.deepEqual(tags.map(a => a.text), ['Food +15', 'Gold +7', 'Ore +6']);
});

// ------------------------------------------------------------------ the goal card's start row (demo/src/goalhud.mjs, Q-BLD-11 (a) / I3 (a))
test('Q-BLD-11 (a) / Q-BLD-I3 (a): "Build a Library" names ONE building — the Library, item 5 — so the page builds it on the best tile; "a Lumber camp or Quarry" names two and names no item [G1 G2 G3]', () => {
  const sci = startRow('science', { started: true, known: 0, techs: [{ pledged: 0 }] }, TEXT.en);
  const eco = startRow('economy', { started: true, share: 0, onRoad: 0, recent: [] }, TEXT.en);
  const btn = h => h.match(/<button[^>]*>/)[0];
  assert.match(btn(sci), /data-act="village-build"/);
  assert.equal(btn(sci).match(/data-item="(\d+)"/)?.[1], '5', 'the science row\'s button carries the Library');
  assert.equal(BUILD_ITEMS[5].resource, 'Science', 'item 5 is the Library');
  assert.match(sci, /Library/);
  assert.match(btn(eco), /data-act="village-build"/);
  assert.doesNotMatch(btn(eco), /data-item/, 'two buildings named: the cards open, nothing is ordered');
  assert.match(eco, /Lumber camp or Quarry|Lumber camp|Quarry/);
  const ja = startRow('science', { started: true, known: 0, techs: [] }, TEXT.ja);
  assert.equal(btn(ja).match(/data-item="(\d+)"/)?.[1], '5');
  assert.equal(startRow('science', { started: true, known: 1, techs: [] }, TEXT.en), '', 'gone once the path is begun');
});
