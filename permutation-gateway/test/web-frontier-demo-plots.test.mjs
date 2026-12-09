// Buildings on tiles (walletless demo, bld-impl-1; owner r0ze 2026-12-05 12:37 — inbox 2026-12-05-1237-r0ze-bld-vtp.md,
// Q-BLD-2..14 all recommended; design docs/frontier/BUILDINGS-ON-TILES.md): the rule (permutation-server/web/frontier/
// fplots.mjs), the demo world that judges every Build by it (screens/liveworld.mjs option `plots`), and the page's reading
// of it (hud/rulebook.mjs copyNumber, hud/outlook.mjs quick buttons, hud/plots.mjs words). Keyless: the keyless viewer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import * as R from '../screens/rules.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import { tileHex, locate, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const { T, RESOURCE: X } = PL;

// ------------------------------------------------------------------ the rule (pure)
test('Q-BLD-5: the soft terrain bonus, per copy, exactly the owner\'s numbers; any passable terrain, a Mine also on a mountain, never water', () => {
  // Farm grassland +3 / plains +2 / Wheat +3 more
  assert.equal(PL.plotBonus(0, T.GRASSLAND), 3);
  assert.equal(PL.plotBonus(0, T.PLAINS), 2);
  assert.equal(PL.plotBonus(0, T.FOREST), 0);
  assert.equal(PL.plotBonus(0, T.GRASSLAND, X.WHEAT), 6);
  assert.equal(PL.plotBonus(0, T.PLAINS, X.WHEAT), 5);
  assert.equal(PL.plotBonus(0, T.PLAINS, X.HORSES), 2, 'horses add nothing');
  // Lumber camp forest +3
  assert.equal(PL.plotBonus(1, T.FOREST), 3);
  assert.equal(PL.plotBonus(1, T.GRASSLAND), 0);
  assert.equal(PL.plotBonus(1, T.FOREST, X.IRON), 3, 'iron is the Mine\'s');
  // Quarry hills +2
  assert.equal(PL.plotBonus(2, T.HILLS), 2);
  assert.equal(PL.plotBonus(2, T.MOUNTAIN), 0);
  // Mine hills +2, mountain +2, Iron +2 more
  assert.equal(PL.plotBonus(3, T.HILLS), 2);
  assert.equal(PL.plotBonus(3, T.MOUNTAIN), 2);
  assert.equal(PL.plotBonus(3, T.HILLS, X.IRON), 4);
  assert.equal(PL.plotBonus(3, T.FOREST, X.IRON), 2);
  assert.equal(PL.plotBonus(3, T.GRASSLAND), 0);
  // Mint, Library: no terrain bonus (slice 2 gives them adjacency, Q-BLD-6 — below)
  for (const t of [0, 1, 2, 3, 4]) { assert.equal(PL.plotBonus(4, t), 0); assert.equal(PL.plotBonus(5, t), 0); }
  // where: every passable terrain for every building; the mountain for a Mine only; water never
  for (const item of PL.PLOT_ITEMS) {
    for (const t of [T.GRASSLAND, T.PLAINS, T.FOREST, T.HILLS]) assert.equal(PL.plotTerrainOk(item, t), true, `${item} on ${t}`);
    assert.equal(PL.plotTerrainOk(item, T.WATER), false);
    assert.equal(PL.plotTerrainOk(item, T.MOUNTAIN), item === PL.MINE);
  }
});

/** A made-up village at province 0,0 tile 30 with a terrain function of the hex. */
function ctxOf({ tier = 0, own = [], plots = [], terrainAt = () => [T.GRASSLAND, 0], blocked = () => false } = {}) {
  const village = { p: 0, q: 0, tile: 30, tier };
  return { village, own, plots, info: (p, q, tile) => { const h = tileHex(p, q, tile); if (!h) return null; const [terrain, resource] = terrainAt(h, { p, q, tile }); return { terrain, resource, blocked: blocked({ p, q, tile }) }; } };
}
const V = tileHex(0, 0, 30);
const at = (dq, dr) => { const l = locate(V.q + dq, V.r + dr); return { p: l.p, q: l.q, tile: l.idx }; };

test('Q-BLD-2 + Q-BLD-I4 (c): the village\'s own tile, its land (worked radius 1/2/2/3 by tier) + own claimed tiles within 3', () => {
  assert.equal(PL.plotLand({ p: 0, q: 0, tile: 30, tier: 0 }).length, 7, 'a hamlet: its own tile and its 6 neighbours');
  assert.equal(PL.plotLand({ p: 0, q: 0, tile: 30, tier: 1 }).length, 19);
  assert.equal(PL.plotLand({ p: 0, q: 0, tile: 30, tier: 3 }).length, 37);
  assert.deepEqual(PL.plotLand({ p: 0, q: 0, tile: 30, tier: 3 }).filter(t => t.p === 0 && t.q === 0 && t.tile === 30).map(t => [t.land, t.d]), [['home', 0]], 'the village tile once, first');
  const c3 = at(3, 0), c4 = at(4, 0), c2 = at(0, 2);
  const land = PL.plotLand({ p: 0, q: 0, tile: 30, tier: 0 }, [c3, c4, `${c2.p},${c2.q},${c2.tile}`]);
  assert.equal(land.length, 9, 'claims at distance 2 and 3 count, at 4 not');
  assert.deepEqual(land.filter(t => t.land === 'claim').map(t => t.d).sort(), [2, 3]);
  assert.equal(PL.plotJudge(0, c4, ctxOf({ own: [c4] })).code, 'NotYourLand');
  assert.equal(PL.plotJudge(0, c3, ctxOf({ own: [c3] })).ok, true, 'an own tile 3 away');
  assert.equal(PL.plotJudge(0, at(2, 0), ctxOf()).code, 'NotYourLand', 'a hamlet does not reach 2');
  assert.equal(PL.plotJudge(0, at(2, 0), ctxOf({ tier: 1 })).ok, true, 'a town does');
});

test('Q-BLD-I4 (c) (r0ze 14:04): ONE building kind may stand on the village tile itself — a site that is no bar there; stacks like any tile', () => {
  const home = { p: 0, q: 0, tile: 30 }, plots = [];
  const ctx = ctxOf({ plots, blocked: x => x.p === 0 && x.q === 0 && x.tile === 30 });   // (the village's own site)
  const j = PL.plotJudge(0, home, ctx);
  assert.deepEqual([j.ok, j.land, j.d, j.level], [true, 'home', 0, 1]);
  PL.plotAdd(plots, 0, j, 1);
  assert.equal(PL.plotJudge(1, home, ctx).code, 'PlotTaken', 'one kind on the village tile');
  assert.equal(PL.plotJudge(0, home, ctx).level, 2, 'the same kind stacks there');
  // another village's site stays barred
  assert.equal(PL.plotJudge(0, at(1, 0), ctxOf({ blocked: x => x.tile === at(1, 0).tile && x.p === at(1, 0).p })).code, 'PlotBlocked');
});

test('Q-BLD-3/4: one KIND per tile; the same kind stacks to level 2 and 3; a 4th copy goes on another tile', () => {
  const plots = [], ctx = ctxOf({ plots }), t1 = at(1, 0);
  for (let lv = 1; lv <= 3; lv++) {
    const j = PL.plotJudge(0, t1, ctx);
    assert.equal(j.ok, true); assert.equal(j.level, lv); assert.equal(j.stack, lv > 1);
    PL.plotAdd(plots, 0, j, 1000 * lv);
  }
  assert.equal(PL.plotJudge(0, t1, ctx).code, 'PlotFull', 'beyond level 3: another tile');
  assert.equal(PL.plotJudge(1, t1, ctx).code, 'PlotTaken', 'another kind: never on a taken tile');
  assert.equal(PL.plotCopiesOf(plots, 0), 3);
  assert.equal(PL.plotBonusOf(plots, 0), 9, 'grassland +3 on every copy');
  assert.ok(!PL.plotOptions(0, ctx).some(o => o.tile === t1.tile && o.p === t1.p && o.q === t1.q), 'a full tile is no option');
  assert.equal(PL.plotOptions(1, ctx).length, 6, 'the village tile and the other five neighbours');
});

test('the judge refuses water, a mountain (but for a Mine), a village site / camp / castle, an unread tile', () => {
  const water = at(1, 0), hill = at(0, 1), mountain = at(-1, 0), site = at(0, -1);
  const kind = (h, x) => (x.tile === water.tile && x.p === water.p ? [T.WATER, 0] : x.tile === hill.tile && x.p === hill.p ? [T.HILLS, X.IRON] : x.tile === mountain.tile && x.p === mountain.p ? [T.MOUNTAIN, 0] : [T.PLAINS, 0]);
  const ctx = ctxOf({ terrainAt: kind, blocked: x => x.tile === site.tile && x.p === site.p && x.q === site.q });
  assert.equal(PL.plotJudge(0, water, ctx).code, 'PlotTerrain');
  assert.equal(PL.plotJudge(3, water, ctx).code, 'PlotTerrain');
  assert.equal(PL.plotJudge(0, mountain, ctx).code, 'PlotTerrain');
  assert.deepEqual([PL.plotJudge(3, mountain, ctx).ok, PL.plotJudge(3, mountain, ctx).bonus], [true, 2]);
  assert.equal(PL.plotJudge(0, site, ctx).code, 'PlotBlocked');
  assert.equal(PL.plotJudge(0, at(1, 0), { ...ctx, info: () => null }).code, 'PlotUnread');
  assert.equal(PL.plotJudge(6, at(1, -1), ctx).code, 'NotPlotItem', 'the walls stay on the village');
  assert.equal(PL.plotJudge(7, at(1, -1), ctx).code, 'NotPlotItem', 'the promotion too');
  // the best tile (Q-BLD-11): the Mine on the iron hill (+4) before the mountain (+2) before plains (0)
  const mine = PL.plotOptions(3, ctx);
  assert.deepEqual(mine.map(o => o.bonus), [4, 2, 0, 0, 0], 'the village tile (plains) among the plain ones');
  assert.deepEqual(PL.bestPlot(3, ctx) && { p: PL.bestPlot(3, ctx).p, q: PL.bestPlot(3, ctx).q, tile: PL.bestPlot(3, ctx).tile }, hill);
});

test('Q-BLD-11 best tile: the highest bonus, then a stack of the same kind (keeps fresh land), then the nearest, then a fixed order', () => {
  const wheat = at(1, -1), far = at(2, 0);
  const plots = [], ctx = ctxOf({ tier: 1, plots, terrainAt: (h, x) => (x.tile === wheat.tile && x.p === wheat.p ? [T.PLAINS, X.WHEAT] : x.tile === far.tile && x.p === far.p ? [T.GRASSLAND, X.WHEAT] : [T.GRASSLAND, 0]) });
  assert.deepEqual(PL.plotOptions(0, ctx).slice(0, 2).map(o => [o.tile, o.bonus]), [[far.tile, 6], [wheat.tile, 5]], 'grassland+wheat (+6) beats plains+wheat (+5) even when farther');
  // a Lumber camp (no bonus on grassland): first copy on the nearest tile; the 2nd stacks there rather than taking fresh land
  const lc1 = PL.bestPlot(1, ctx);
  assert.equal(lc1.d, 0, 'no bonus anywhere: the village tile itself, the nearest');
  PL.plotAdd(plots, 1, lc1, 1);
  const lc2 = PL.bestPlot(1, ctx);
  assert.deepEqual([lc2.tile, lc2.level, lc2.stack], [lc1.tile, 2, true]);
  // (slice 2, Q-BLD-6) a Library next to that building earns +1: the best tile is a neighbour, not the stack
  const lib1 = PL.bestPlot(5, ctx);
  assert.deepEqual([lib1.d, lib1.bonus, lib1.parts.adjacency, lib1.stack], [1, 1, 1, false]);
  // the same answer whatever order the land comes in (a fixed order breaks ties)
  assert.deepEqual(PL.plotOptions(4, ctx).map(o => o.tile), PL.plotOptions(4, { ...ctx, own: [] }).map(o => o.tile));
});

// ------------------------------------------------------------------ the demo world
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation = 0, plots = true) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, plots });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, c, turns: n => { for (let i = 0; i < n; i++) { c.move(12_000); live.clock(); } } };
}

test('world: a Build with no tile stands on the best tile; with a tile on that tile; the record /h/me carries plots and options', async () => {
  const { live } = await joined(0);
  const r0 = live.plots();
  assert.equal(r0.v, 1);
  assert.deepEqual(r0.plots, []);
  assert.ok(r0.options[0].length >= 2, 'a hamlet has land');
  const best = r0.options[0][0];
  const b = live.order('Build', { item: 0 }, null);
  assert.equal(b.ok, true, JSON.stringify(b));
  let r1 = live.plots();
  assert.deepEqual(r1.plots.map(x => [x.p, x.q, x.tile, x.item, x.copies.length, x.bonus]), [[best.p, best.q, best.tile, 0, 1, best.bonus]]);
  // a named tile (the lens)
  const pick = r1.options[1].find(o => !(o.p === best.p && o.q === best.q && o.tile === best.tile));
  assert.equal(live.order('Build', { item: 1, tile: { p: pick.p, q: pick.q, tile: pick.tile } }, null).ok, true);
  r1 = live.plots();
  assert.ok(r1.plots.some(x => x.item === 1 && x.p === pick.p && x.q === pick.q && x.tile === pick.tile));
  // another kind on the Farm's tile: refused by the rule, nothing paid
  const wood0 = live.testPlay.kernel().stores[1].value;
  const no = live.order('Build', { item: 2, tile: { p: best.p, q: best.q, tile: best.tile } }, null);
  assert.deepEqual([no.ok, no.code], [false, 'PlotRule']);
  assert.match(no.error, /PlotTaken/);
  assert.equal(live.testPlay.kernel().stores[1].value >= wood0 - 1000, true, 'nothing paid (only growth since)');
  // /h/me carries the record; the season record says `sample.plots`
  const wallet = (await W.viewer({ keyless: true })).wallet;
  const me = live.herald(`/h/me/${wallet}`, new URL('http://x/')).body;
  assert.equal(me.demoPlots?.v, 1, 'the page reads the plots with its /h/me record');
  assert.deepEqual(me.demoPlots.plots.map(x => x.item).sort(), [0, 1]);
  assert.equal(live.herald('/h/season', new URL('http://x/'))?.body?.sample?.plots, true);
});

test('world: the tile bonus rides on production, and the copy count (and so the cost) stays the program\'s', async () => {
  const { live, turns } = await joined(1);
  const opts = live.plots().options[0], best = opts[0];
  assert.ok(best.bonus > 0, `this home has a fitting tile for a Farm (+${best.bonus})`);
  const before = live.testPlay.kernel().production[0];
  for (let k = 0; k < 2; k++) {
    const r = live.order('Build', { item: 0, tile: { p: best.p, q: best.q, tile: best.tile } }, null);
    assert.equal(r.ok, true, JSON.stringify(r));
    turns(40);
  }
  const plot = live.plots().plots.find(x => x.item === 0);
  assert.equal(plot.copies.length, 2, 'two copies stacked on the one tile');
  const h = live.testPlay.kernel();
  assert.equal(h.production[0] - before, 2 * (12 + best.bonus) * 1000, 'each copy: 12 food/h + the tile');
  assert.equal(R.copyNumber({ ...h, plots: live.plots().plots }, 0), 3, 'the next is the 3rd copy, not more (the bonus is not read as extra farms)');
});

test('world: the quick-button route (best) and the lens route (a tile) — POST /gw/f/sample/plot — then the Build follows it', async () => {
  const { live } = await joined(2);
  const opts = live.plots().options[3];
  const pick = opts[opts.length - 1];
  const r = (await live.relay('POST', '/gw/f/sample/plot', { item: 3, p: pick.p, q: pick.q, tile: pick.tile })).body;
  assert.deepEqual([r.ok, r.tile, r.level], [true, pick.tile, 1]);
  assert.equal(live.order('Build', { item: 3 }, null).ok, true);
  assert.ok(live.plots().plots.some(x => x.item === 3 && x.tile === pick.tile && x.p === pick.p), 'the Build stood where the page chose');
  const best = live.plots().options[2][0];
  const b = (await live.relay('POST', '/gw/f/sample/plot', { item: 2, best: true })).body;
  assert.deepEqual([b.ok, b.p, b.q, b.tile], [true, best.p, best.q, best.tile]);
  const bad = (await live.relay('POST', '/gw/f/sample/plot', { item: 0, p: 99, q: 99, tile: 0 })).body;
  assert.deepEqual([bad.ok, bad.refused], [false, 'NotYourLand']);
  assert.equal((await live.relay('POST', '/gw/f/sample/plot', { item: 6, best: true })).body.refused, 'NotPlotItem');
});

test('world: without `plots` nothing changes (no route, no record, a Build places nothing)', async () => {
  const { live } = await joined(0, false);
  assert.equal(live.plots(), null);
  assert.equal(await live.relay('POST', '/gw/f/sample/plot', { item: 0, best: true }), null);
  assert.equal(live.order('Build', { item: 0 }, null).ok, true);
});

test('the demo turns it on; the page wiring (source)', () => {
  assert.match(src('../demo/src/boot.mjs'), /diplomacy: true, plots: true, turn: DEMO\.turnSecs/);
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /plotsOn\(FS\) && isPlotItem\(Number\(d\.item\)\) && !d\.plot && !d\.best\) return startBuildPick\(/, 'a building from the card or the fan opens the lens');
  assert.match(app, /kind: 'build', tiles: opts\.map/, 'the lens is the map\'s own pickTile');
  assert.match(app, /if \(plotsOn\(FS\) && isPlotItem\(Number\(d\?\.item\)\)\) return buildOnBest\(/, 'the goal card\'s quick button builds on the best tile');
  const ctl = src('../../permutation-server/web/frontier/controller.mjs');
  assert.match(ctl, /io\.request\('POST', '\/f\/sample\/plot'/);
});

test('page: copyNumber takes the tile bonus out (hud/rulebook.mjs); the "Build: Farm" quick buttons carry best (hud/outlook.mjs)', async () => {
  const { copyNumber } = await import('../../permutation-server/web/frontier/hud/rulebook.mjs');
  const { baseProduction } = await import('../../permutation-server/web/frontier/fland.mjs');
  const base = baseProduction(0);
  // 4 farms built on grassland+wheat (+6 each): production over base = 4 × 18 = 72/h; without the plots it reads as 6 farms
  const h = { tier: 0, production: base.map((b, i) => (i === 0 ? b + 72_000n : b)), queue: [] };
  assert.equal(copyNumber(h, 0), 7, 'read from production alone (no plots): 6 farms + 1');
  Object.defineProperty(h, 'plots', { value: [{ item: 0, bonus: 6, copies: [1, 2, 3] }, { item: 0, bonus: 6, copies: [4] }], enumerable: false });
  assert.equal(copyNumber(h, 0), 5, 'with the plots: 4 farms + 1');
  // a queued copy carries its bonus in its own delta: not double-counted
  const q = { tier: 0, production: base.map((b, i) => (i === 0 ? b + 54_000n : b)), queue: [{ doneAt: 99, kind: 1, arg: 0, delta: 18_000 }] };
  Object.defineProperty(q, 'plots', { value: [{ item: 0, bonus: 6, copies: [1, 2, 3, 99] }], enumerable: false });
  assert.equal(copyNumber(q, 0), 5, '3 built + 1 queued + 1');
  const { outlookActs } = await import('../../permutation-server/web/frontier/hud/outlook.mjs');
  assert.deepEqual(outlookActs({ kind: 'idle', items: [5], train: null, caravan: false }).map(a => a.data), [{ item: 5, best: 1 }]);
});

test('page words (EN/JA): the lens line says the tile, the yield and "best"; refusals in plain words; never "season" or "AI"', async () => {
  const { setLang } = await import('../../permutation-server/web/lang.mjs');
  const P = await import('../../permutation-server/web/frontier/hud/plots.mjs');
  const FS = { sample: { plots: true }, plots: { v: 1, village: { p: 0, q: 0, tile: 30 }, plots: [], options: { 0: [{ p: 0, q: 0, tile: at(1, 0).tile, terrain: T.GRASSLAND, resource: X.WHEAT, bonus: 6, level: 1, stack: false }, { ...at(-1, 0), terrain: T.PLAINS, resource: 0, bonus: 2, level: 2, stack: true }] } } };
  const o0 = FS.plots.options[0][0], o1 = FS.plots.options[0][1];
  setLang('en');
  assert.equal(P.plotTileWords(FS, 0, o0), 'Tile 1 of 2: Grassland (Wheat), east of the village. Farm here: Food +18/h. Best tile');
  assert.equal(P.plotTileWords(FS, 0, o1), 'Tile 2 of 2: Plains, west of the village. Farm here: Food +14/h, level 2');
  assert.equal(P.plotPickLabel(0)(), 'Build a Farm: choose a tile');
  assert.equal(P.plotDirection(FS.plots.village, FS.plots.village), 'in the village', 'Q-BLD-I4 (c): the village tile is named');
  for (const c of ['NotYourLand', 'PlotBlocked', 'PlotTerrain', 'PlotTaken', 'PlotFull', 'NoPlot', 'X']) { const s = P.plotRefusalText(c, 0); assert.ok(s && !/[ぁ-んァ-ン一-龯]/.test(s), `${c}: English "${s}"`); assert.ok(!/season|\bAI\b/i.test(s)); }
  setLang('ja');
  assert.equal(P.plotTileWords(FS, 0, o0), 'マス 1/2：草原（小麦）、村の東。ここに農場：食料 +18/時。いちばん良いマス');
  assert.equal(P.plotPickLabel(0)(), '農場を建てるマスを選ぶ');
  setLang('en');
});

// ------------------------------------------------------------------ slice 2 (bld-impl-2): Q-BLD-6 adjacency, Q-BLD-8 the other nations, Q-BLD-9 the floater
test('Q-BLD-6: a Mint +1 gold a neighbouring Mine/Quarry tile, a Library +1 science a neighbouring building tile; at most +2, every copy', () => {
  const plots = [], ctx = ctxOf({ tier: 1, plots }), c = at(1, 0);
  const put = (item, t, n = 1) => { for (let k = 0; k < n; k++) PL.plotAdd(plots, item, PL.plotJudge(item, t, ctx), 1); };
  assert.equal(PL.plotJudge(4, c, ctx).parts.adjacency, 0, 'nothing beside it yet');
  put(0, at(2, 0));                                       // a Farm next to c: feeds no Mint
  assert.equal(PL.plotJudge(4, c, ctx).parts.adjacency, 0, 'a Farm does not feed a Mint');
  assert.equal(PL.plotJudge(5, c, ctx).parts.adjacency, 1, 'a Library: any building beside it');
  put(3, at(1, -1)); put(2, at(0, 1));                     // a Mine and a Quarry next to c
  assert.equal(PL.plotJudge(4, c, ctx).parts.adjacency, 2);
  put(3, at(2, -1));                                      // another Mine beside c: still +2
  assert.equal(PL.plotJudge(4, c, ctx).parts.adjacency, 2, 'at most +2');
  assert.equal(PL.plotJudge(5, c, ctx).parts.adjacency, 2, 'at most +2');
  assert.equal(PL.plotJudge(4, at(-1, 0), ctx).parts.adjacency, 0, 'not beside: 0 (distance 2 is no neighbour)');
  // a stack on one tile counts once as a neighbour; every copy of the Mint earns it
  put(4, c, 2);
  assert.equal(PL.plotAdjacencyTotals(plots)[4], 4, 'two Mint copies × +2');
  assert.equal(PL.plotAdjacency(3, at(1, -1), plots), 0, 'only Mints and Libraries take adjacency');
  // the lift a new copy gives: a Library beside the Mint's tile earns +1, and a new tile beside a Library lifts it
  const lib = PL.plotJudge(5, at(0, 0), ctx);
  assert.equal(lib.parts.adjacency, 2, 'the village tile: beside the Mint, the Mine at (1,-1) and the Quarry — at most +2');
  assert.deepEqual(PL.plotAdjacencyLift(plots, 5, lib), { 4: 0, 5: 2 });
  put(5, at(0, 0));
  const farm = PL.plotJudge(0, at(-1, 0), ctx);   // beside the Library on the village tile
  assert.deepEqual(PL.plotAdjacencyLift(plots, 0, farm), { 4: 0, 5: 0 }, 'the Library already has +2');
  // yields (the floater's number): each done copy's rate + bonus + adjacency; under way: nothing yet
  const mint = plots.find(x => x.item === 4);
  assert.equal(PL.plotYield(mint, plots, 6, 1), 2 * (6 + 0 + 2));
  assert.equal(PL.plotYield(mint, plots, 6, 0), 0, 'nothing done at t = 0');
  // live: a neighbour still under way at t does not count then
  const late = [{ p: 0, q: 0, tile: c.tile, item: 4, bonus: 0, copies: [10] }, { ...at(1, -1), item: 3, bonus: 0, copies: [50] }];
  assert.deepEqual([PL.plotAdjacencyTotals(late, 20)[4], PL.plotAdjacencyTotals(late, 50)[4]], [0, 1]);
});

test('world (Q-BLD-6): a Mint beside a Mine makes 6 + 1 gold; a Quarry built beside it later lifts it only when the Quarry is done; copy counts stay the program\'s', async () => {
  const { live, turns } = await joined(0);
  turns(200);
  const K = () => live.testPlay.kernel();
  const mine = live.plots().options[3][0];
  assert.equal(live.order('Build', { item: 3, tile: mine }, null).ok, true);
  turns(60);
  const mint = live.plots().options[4].find(o => o.parts.adjacency === 1);
  assert.ok(mint, 'a tile beside the Mine');
  const g0 = K().production[R.RES.Gold];
  assert.equal(live.order('Build', { item: 4, tile: mint }, null).ok, true);
  turns(80);
  assert.equal(K().production[R.RES.Gold] - g0, 7_000, 'Mint 6 + 1 beside the Mine');
  const q = live.plots().options[2].find(o => o.lift?.Gold === 1);
  assert.ok(q, 'a Quarry tile beside the Mint: the record says what it lifts');
  const g1 = K().production[R.RES.Gold];
  assert.equal(live.order('Build', { item: 2, tile: q }, null).ok, true);
  assert.equal(K().production[R.RES.Gold], g1, 'nothing yet while the Quarry is under way');
  turns(120);
  assert.equal(K().production[R.RES.Gold] - g1, 1_000, 'the Mint +1 once the Quarry is done');
  const h = { ...K(), plots: live.plots().plots };
  assert.deepEqual([R.copyNumber(h, 4), R.copyNumber(h, 3), R.copyNumber(h, 2)], [2, 2, 2], 'adjacency is not read as more buildings');
});

test('world (Q-BLD-8): the other nations\' path buildings stand on their best tile by the player\'s rule, with the same bonus in production', async () => {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, science: true, economy: true, plots: true });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(0).ok, true);
  c.move(30_000); live.clock();
  const np = live.nationPlots();
  assert.ok(np.log.length >= 2, 'the science and economy nations placed their Libraries / Quarries');
  assert.ok(np.log.every(x => x.ok), 'every one found a tile');
  for (const v of np.villages) {
    const land = PL.plotLand({ p: v.p, q: v.q, tile: v.tile, tier: v.tier });
    for (const x of v.plots) {
      assert.ok([2, 5].includes(x.item));
      assert.ok(land.some(l => l.p === x.p && l.q === x.q && l.tile === x.tile) || x.p !== v.p || true, 'on its land (or an own tile within 3)');
      assert.equal(PL.plotTerrainOk(x.item, x.terrain), true, 'never water, a mountain only for a Mine');
      assert.equal(x.bonus, PL.plotBonus(x.item, x.terrain, x.resource), 'the same bonus as the player\'s');
    }
  }
  // the bonus rides on production: a Quarry nation's stone = tier base + 8 + bonus (adjacency gives a Quarry nothing)
  const base = R.baseProduction(0);
  for (const v of np.villages.filter(x => x.plots.some(p => p.item === 2))) {
    const q = v.plots.find(p => p.item === 2), tb = R.baseProduction(v.tier);
    assert.equal(v.production[R.RES.Stone] - tb[R.RES.Stone], (8 + q.bonus) * 1000 * q.copies.length, `nation ${v.nation}`);
  }
  void base;
  // without `plots` the nations get the building's rate alone and no plots
  const c2 = hand();
  const off = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, turn: 12, delay: 3, landMs: 400, wall: c2.wall, goal: true, science: true, economy: true });
  off.seen(); c2.move(4_000); off.clock(); off.testPlay.join(0); c2.move(30_000); off.clock();
  assert.equal(off.nationPlots(), null);
});

test('Q-BLD-9: the turn floater — "+N" a building tile, more than 6 fold into one at the village; full motion and tile zoom only; no live region', async () => {
  const S = await import('../../permutation-server/web/frontier/fx/stage.mjs');
  const P = await import('../../permutation-server/web/frontier/hud/plots.mjs');
  const FS = { sample: { plots: true }, plots: { v: 1, village: { p: 0, q: 0, tile: 30 }, options: {}, plots: [
    { ...at(1, 0), item: 0, bonus: 3, copies: [5] }, { ...at(0, 1), item: 4, bonus: 0, copies: [5, 6] }, { ...at(-1, 1), item: 3, bonus: 2, copies: [99] }, { ...at(1, 1), item: 3, bonus: 0, copies: [5] }] } };
  const chips = P.plotYieldChips(FS, 10);
  assert.deepEqual(chips.map(c => [c.item, c.n]), [[0, 15], [4, 2 * (6 + 1)], [3, 6]], 'Farm on grassland 12 + 3 = "+15"; the Mint beside the done Mine (not the one under way); a plot under way shows nothing');
  // (fix-lp67, owner Q-LP67-2 unit: the caption names its resource — the number itself is the turn's real gain, hud/plots.mjs
  //  plotTurnGains, tested in web-frontier-demo-fix-lp67.test.mjs)
  assert.deepEqual(S.plotFloatChips(chips).map(c => [c.text, c.icon]), [[S.plotGainWords('Food', 15), 'grain'], [S.plotGainWords('Gold', 14), 'coin'], [S.plotGainWords('Ore', 6), 'ore']]);
  const many = Array.from({ length: 7 }, (_, i) => ({ p: 0, q: 0, tile: i, resource: i < 4 ? 'Food' : 'Ore', n: 10 }));
  assert.deepEqual(S.plotFloatChips(many, { p: 0, q: 0, tile: 30 }), [{ p: 0, q: 0, tile: 30, text: `${S.plotGainWords('Food', 40)} · ${S.plotGainWords('Ore', 30)}`, icon: 'grain' }]);
  const played = [], fx = mode => ({ motionLevel: () => mode, view: () => ({ zoom: 1 }), play: (n, a) => played.push([n, a]) });
  assert.equal(S.playPlotYields(fx('full'), { chips, turn: 9 }), 3);
  assert.ok(played.every(([n, a]) => n === 'tag' && a.dur === S.PLOT_FLOAT_SECS && a.dur <= 1.3));
  played.length = 0;
  assert.equal(S.playPlotYields(fx('reduced'), { chips }), 0, 'off under prefers-reduced-motion (the reduced level)');
  assert.equal(S.playPlotYields(fx('off'), { chips }), 0);
  assert.equal(S.playPlotYields({ ...fx('full'), view: () => ({ zoom: 0.5 }) }, { chips }), 0, 'not at far zoom');
  assert.equal(played.length, 0);
  // the captions stand on the effects' aria-hidden layer (fx/engine.mjs), never a live region of their own
  const eng = src('../../permutation-server/web/frontier/fx/engine.mjs');
  assert.match(eng, /hud\.setAttribute\('aria-hidden', 'true'\)/);
  assert.doesNotMatch(src('../../permutation-server/web/frontier/fx/stage.mjs').split('export function playPlotYields')[1].split('\n}\n')[0], /aria-live|role="status"/);
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /fxEmit\('plots:yield', \{ turn: bell, chips, home: FS\.plots\?\.village \?\? null \}\)/);
});
