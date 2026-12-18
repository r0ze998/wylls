// water-rules (owner r0ze 2026-12-09 00:44, Q-TW-1 (b) 「ルールをおすすめでつける」): a small set of WATER RULES for the
// walletless demo only, behind a switch that is OFF by default (liveworld option `water`; the demo's boot turns it on,
// `?water=off` turns it off). The rules (fplots.mjs WATER_RULES):
//   W1 a Farm on a tile next to a lake: +2 food an hour a copy
//   W2 each lake tile within 2 of a village: +1 food an hour, at most +3 (every village, the AI nations' too)
//   W3 a Mint on a tile next to a lake: +1 gold an hour a copy
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import * as R from '../screens/rules.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import { tileHex, locate, DIRECTIONS } from '../../permutation-server/web/frontier/fgeo.mjs';
import { setLang, EN } from '../../permutation-server/web/lang.mjs';
import * as P from '../../permutation-server/web/frontier/hud/plots.mjs';
import { TEXT, cardModel, cardHtml, waterModel } from '../demo/src/goalhud.mjs';
import { lakeHome } from '../demo/goal-playtest.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];

async function world(opts = {}, { nation = 0, home = 'first' } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, camps: true, travelers: true, plots: true, science: true, economy: true, exploration: true, diplomacy: true, ...opts });
  const step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000);
  const j = live.testPlay.join(nation, home === 'lake' ? lakeHome(live, nation) : null);
  assert.equal(j?.ok, true, JSON.stringify(j));
  step(6_000);
  return { live, step };
}

test('W1–W3 numbers, and the pure helpers', () => {
  assert.deepEqual({ ...PL.WATER_RULES }, { farm: 2, mint: 1, fish: 1, fishMax: 3, fishReach: 2 });
  assert.equal(Object.isFrozen(PL.WATER_RULES), true);
  const w = PL.WATER_RULES;
  assert.equal(PL.plotWaterBonus(PL.FARM, 1, w), 2);
  assert.equal(PL.plotWaterBonus(PL.FARM, 3, w), 2, 'beside a lake, not per lake tile');
  assert.equal(PL.plotWaterBonus(PL.MINT, 2, w), 1);
  for (const item of [1, 2, 3, 5]) assert.equal(PL.plotWaterBonus(item, 2, w), 0, `item ${item} gets nothing`);
  assert.equal(PL.plotWaterBonus(PL.FARM, 0, w), 0);
  assert.equal(PL.plotWaterBonus(PL.FARM, 2, null), 0, 'off: nothing');
  // a hex with lakes on two sides; an unread tile is land
  const at = { hq: 10, hr: -4 }, wet = new Set(DIRECTIONS.slice(0, 2).map(([dq, dr]) => { const l = locate(at.hq + dq, at.hr + dr); return `${l.p},${l.q},${l.idx}`; }));
  assert.equal(PL.lakeSides(at, (p, q, t) => ({ terrain: wet.has(`${p},${q},${t}`) ? PL.T.WATER : PL.T.GRASSLAND })), 2);
  assert.equal(PL.lakeSides(at, () => null), 0);
  // fish: every lake tile within 2 (the village's own tile is not counted), capped
  const v = { p: 0, q: 0, tile: 0 }, c = tileHex(0, 0, 0);
  const lakesAt = n => { const s = new Set(); for (const [dq, dr] of DIRECTIONS.slice(0, n)) { const l = locate(c.q + dq, c.r + dr); s.add(`${l.p},${l.q},${l.idx}`); } return (p, q, t) => (s.has(`${p},${q},${t}`) ? PL.T.WATER : PL.T.PLAINS); };
  assert.deepEqual(PL.villageFish(v, lakesAt(0)), { lakes: 0, food: 0 });
  assert.deepEqual(PL.villageFish(v, lakesAt(2)), { lakes: 2, food: 2 });
  assert.deepEqual(PL.villageFish(v, lakesAt(5)), { lakes: 5, food: 3 }, 'at most +3');
  assert.deepEqual(PL.villageFish(v, (p, q, t) => (p === 0 && q === 0 && t === 0 ? PL.T.WATER : PL.T.PLAINS)), { lakes: 0, food: 0 });
});

test('plotJudge: a `water` part only when ctx.water is set and a lake is beside the tile; plotAdd keeps it with the plot', () => {
  const village = { p: 0, q: 0, tile: 0, tier: 1 };
  const c = tileHex(0, 0, 0);
  const lake = locate(c.q + 2, c.r - 1);              // two away: next to the tile at (+1, 0) and (+1, -1)
  const info = (p, q, tile) => ({ terrain: p === lake.p && q === lake.q && tile === lake.idx ? PL.T.WATER : PL.T.GRASSLAND, resource: 0, blocked: false });
  const next = locate(c.q + 1, c.r);
  const at = { p: next.p, q: next.q, tile: next.idx };
  const off = PL.plotJudge(0, at, { village, own: [], plots: [], info });
  assert.equal(off.ok, true);
  assert.equal('water' in off.parts, false, 'off: the answer is what it was');
  assert.equal(off.bonus, 3);
  const on = PL.plotJudge(0, at, { village, own: [], plots: [], info, water: PL.WATER_RULES });
  assert.equal(on.parts.water, 2);
  assert.equal(on.bonus, 5);
  assert.equal(PL.plotJudge(4, at, { village, own: [], plots: [], info, water: PL.WATER_RULES }).parts.water, 1);
  assert.equal('water' in PL.plotJudge(1, at, { village, own: [], plots: [], info, water: PL.WATER_RULES }).parts, false);
  const plots = [];
  const x = PL.plotAdd(plots, 0, on, 100);
  assert.equal(x.bonus, 5, 'grassland 3 + lake 2 stays with the plot');
  assert.equal(PL.plotYield(x, plots, 12, 200), 17);
  // the best Farm prefers the lakeside grassland over a dry one
  const best = PL.bestPlot(0, { village, own: [], plots: [], info, water: PL.WATER_RULES });
  assert.equal(best.parts.water, 2);
});

test('OFF by default: no record, no part, every village\'s production as before', async () => {
  const a = await world({}, { home: 'lake' });
  const b = await world({ water: false }, { home: 'lake' });
  const c = await world({ water: true }, { home: 'lake' });
  assert.equal('water' in a.live.goal(), false);
  assert.equal(JSON.stringify(await a.live.herald('/h/season')).includes('"water"'), false);
  for (const opts of Object.values(a.live.plots().options)) for (const o of opts) assert.equal('water' in o.parts, false);
  assert.deepEqual(a.live.plots(), b.live.plots());
  assert.deepEqual(a.live.summary().me.perHour, b.live.summary().me.perHour);
  assert.notDeepEqual(c.live.summary().me.perHour, a.live.summary().me.perHour, 'on: the lakeside village fishes');
  const prod = live => live.summary().neighbours.map(v => live.testPlay.productionOf(...v.village));
  assert.deepEqual(prod(a.live), prod(b.live));
});

test('ON: the lakeside village gets its fish (+3), lakeside Farms +2 and Mints +1; the world record says the numbers', async () => {
  const off = await world({}, { home: 'lake' });
  const on = await world({ water: true }, { home: 'lake' });
  const g = on.live.goal();
  assert.deepEqual({ ...g.water, own: undefined }, { ...PL.WATER_RULES, own: undefined });
  assert.equal(g.water.own.lakes >= 3, true, JSON.stringify(g.water.own));
  assert.equal(g.water.own.food, 3);
  const food = x => x.live.summary().me.perHour[R.RES.Food];
  assert.equal(food(on) - food(off), 3);
  const opts = on.live.plots().options;
  assert.equal(opts[0].some(o => o.parts.water === 2), true, 'a lakeside Farm tile');
  assert.equal(opts[4].some(o => o.parts.water === 1), true, 'a lakeside Mint tile');
  assert.equal(opts[1].some(o => 'water' in o.parts), false, 'no Lumber camp bonus');
  const season = await on.live.herald('/h/season');
  const body = JSON.stringify(season);
  assert.match(body, /"water":\{"farm":2,"mint":1,"fish":1,"fishMax":3,"fishReach":2\}/);
});

test('ON: the first free site (no lake within 2) gets no fish; the AI nations\' villages by a lake fish too, by the same rule', async () => {
  const on = await world({ water: true }), off = await world({});
  assert.deepEqual(on.live.goal().water.own, { lakes: 0, food: 0 });
  const terrainAt = (p, q, t) => on.live.province(p, q)?.terrain?.[t] ?? null;
  let fishing = 0;
  for (const v of on.live.summary().neighbours) {
    const [p, q, site] = v.village;
    const f = PL.villageFish({ p, q, tile: v.tile }, terrainAt);
    const d = on.live.testPlay.productionOf(p, q, site)[R.RES.Food] - off.live.testPlay.productionOf(p, q, site)[R.RES.Food];
    assert.equal(d, f.food, `${NAMES[v.nation]} village ${v.village}`);
    if (f.food > 0) fishing++;
  }
  assert.equal(fishing > 0, true, 'the fixed map has AI villages by a lake');
});

test('a Farm built on a lakeside tile carries the lake in its production', async () => {
  const on = await world({ water: true }, { home: 'lake' });
  const best = on.live.plots().options[0][0];
  assert.equal(best.parts.water, 2, JSON.stringify(best));
  const r = on.live.order('Build', { item: 0, tile: { p: best.p, q: best.q, tile: best.tile } });
  assert.equal(r.ok, true, JSON.stringify(r));
  const plot = on.live.plots().plots.find(x => x.p === best.p && x.q === best.q && x.tile === best.tile);
  assert.equal(plot.bonus, best.bonus);
  const q = on.live.testPlay.kernel().queue.find(x => x && x.arg === R.RES.Food);
  assert.equal(q.delta, (R.BUILDINGS[0].perHour + best.bonus) * R.MILLI, 'the queued Farm makes 12 + its tile, the lake included');
});

test('the demo page plays them; ?water=off does not, and keeps its save apart', () => {
  const boot = src('../demo/src/boot.mjs');
  assert.match(boot, /const WATER_ON = new URL\(globalThis\.location\.href\)\.searchParams\.get\('water'\) !== 'off';/);
  assert.match(boot, /const live = createLive\(\{ viewer: v, stage: 'none', opening: true, water: WATER_ON, territory: true,/);
  // (merge train 7: #595's ':mapchanges0' suffix stands before the water one on the same line)
  assert.match(boot, /const WORLD_ID = String\(DEMO\.worldId \?\? 'dev'\) \+ \(MAP_CHANGES \? '' : ':mapchanges0'\) \+ \(WATER_ON \? '' : ':water-off'\);/);
  // nothing else turns it on (the option is the demo's only)
  const live = src('../screens/liveworld.mjs');
  assert.match(live, /travelers = false, water = false, plots = false,/);
});

test('goal card: the lakes line (EN/JA), before and after the village; nothing without the rules', async () => {
  const on = await world({ water: true }, { home: 'lake' });
  const g = on.live.goal();
  for (const lang of ['en', 'ja']) {
    const html = cardHtml(cardModel(g), TEXT[lang]);
    assert.equal((html.match(/data-dg-water="1"/g) ?? []).length, 1);
    assert.match(html, /data-dg-water-own="3"/);
  }
  assert.equal(TEXT.en.waterRule(PL.WATER_RULES), 'Lakes: each lake tile within 2 of your village gives food +1/h (up to +3). A Farm beside a lake +2 food, a Mint +1 gold.');
  assert.equal(TEXT.ja.waterRule(PL.WATER_RULES), '湖：村から 2 マス以内の湖 1 マスごとに食料 +1/時（最大 +3）。湖のとなりの農場は食料 +2、造幣所は金 +1。');
  assert.equal(TEXT.en.waterYours(3, 3), 'Your village has 3 lake tiles near it: food +3/h.');
  assert.equal(TEXT.en.waterYours(1, 1), 'Your village has 1 lake tile near it: food +1/h.');
  assert.equal(TEXT.en.waterYours(0, 0), 'No lake near your village.');
  assert.equal(TEXT.ja.waterYours(3, 3), 'あなたの村の近くに湖が 3 マス：食料 +3/時。');
  // before the village (the picker): the rule, no own line
  const pre = { ...g, posted: null, player: null, water: { ...g.water, own: null } };
  const h0 = cardHtml(cardModel(pre), TEXT.en);
  assert.match(h0, /data-dg-water="1"/);
  assert.doesNotMatch(h0, /data-dg-water-own=/);
  // off: no line
  const off = await world({}, { home: 'lake' });
  assert.equal(waterModel(off.live.goal()), null);
  assert.doesNotMatch(cardHtml(cardModel(off.live.goal()), TEXT.en), /data-dg-water/);
});

test('tile card and build list: the lake in the number\'s breakdown and on a lake tile (EN/JA)', () => {
  const o = { terrain: 0, resource: 0, parts: { terrain: 3, resource: 0, adjacency: 0, water: 2 } };
  setLang('en');
  assert.equal(P.plotBreakdown(0, o), '12 + 3 grassland + 2 lake');
  assert.equal(P.plotBreakdown(4, { terrain: 1, resource: 0, parts: { terrain: 0, resource: 0, adjacency: 0, water: 1 } }), '6 + 1 lake');
  setLang('ja');
  assert.equal(P.plotBreakdown(0, o), '12＋草原3＋湖2');
  setLang('en');
  assert.equal(EN['＋湖{0}'], ' + {0} lake');
  // (fix-lp81 LP81-2: the units — food for the Farm, gold for the Mint — as the goal card's waterRule says)
  assert.equal(EN['湖：{0} マス以内の村は食料 +{1}/時（最大 +{2}）。となりの農場は食料 +{3}、造幣所は金 +{4}'], 'Lake: villages within {0} fish here, Food +{1}/h (up to +{2}). A Farm beside it Food +{3}, a Mint Gold +{4}');
  assert.equal(EN['湖：{0} マス以内の村は食料 +{1}/時（最大 +{2}）。となりの農場 +{3}、造幣所 +{4}'], undefined, 'the unit-less words are gone');
  const insp = src('../../permutation-server/web/frontier/hud/inspect.mjs');
  assert.match(insp, /const waterRule = t\?\.terrain === 'Water' && Number\.isFinite\(FS\?\.sample\?\.water\?\.fish\) \? FS\.sample\.water : null;/);
  assert.match(insp, /L`湖：\$\{fmtNum\(waterRule\.fishReach\)\} マス以内の村は食料 \+\$\{fmtNum\(waterRule\.fish\)\}\/時（最大 \+\$\{fmtNum\(waterRule\.fishMax\)\}）。となりの農場は食料 \+\$\{fmtNum\(waterRule\.farm\)\}、造幣所は金 \+\$\{fmtNum\(waterRule\.mint\)\}`/);
});

test('goal-playtest: --water is off unless asked (earlier reports stay comparable); --home lake picks the most lakes', async () => {
  const gp = src('../demo/goal-playtest.mjs');
  assert.match(gp, /water: \{ type: 'string', default: '' \}/);
  assert.match(gp, /home: \{ type: 'string', default: 'first' \}/);
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, wall: () => real, goal: true, plots: true });
  live.seen(); real += 4_000; live.clock();
  for (let n = 0; n < 6; n++) {
    const at = lakeHome(live, n);
    assert.ok(at, NAMES[n]);
    const pv = live.province(at.p, at.q);
    const f = PL.villageFish({ p: at.p, q: at.q, tile: pv.sites[at.site] }, (p, q, t) => live.province(p, q)?.terrain?.[t] ?? null);
    assert.equal(f.lakes >= 3, true, `${NAMES[n]} ${JSON.stringify(f)}`);
  }
});
