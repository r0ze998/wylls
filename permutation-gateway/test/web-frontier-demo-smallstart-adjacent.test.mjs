// fix-smallstart-adjacent-build (owner r0ze 2026-12-12 19:00, inbox 2026-12-12-1900-r0ze-smallstart-adjacent-build.md):
// under small start (#695) a village owns one tile, so its first Farm took that tile and its Lumber Camp had none
// ("NoPlot"). A building may now stand on a FREE tile next to the village's land — at turn 0 the six tiles round the
// village — and standing there makes the tile the village's. Owner r0ze 19:35: those claims are NOT counted with the #695
// free tiles (Q-FSAB-1 (c): only the Build's cost and queue limit them) and have no reach from the village (Q-FSAB-4 (b):
// the frontier moves outward turn by turn); the other nations build by the same rule.
//   - the rule (web/frontier/fplots.mjs plotLand `edge`): which tiles, what is refused (far, water, a site, another kind);
//   - the world (screens/liveworld.mjs): turn 0 Farm + Lumber Camp on adjacent tiles through POST /gw/f/sample/plot and the
//     Build, the tiles owned, the cap, the refusal words, the AI, the same inputs → the same land;
//   - the page (web/frontier/hud/plots.mjs): the new-land tiles of the list, their words, EN for each new line.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import { tileHex, locate, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';
import * as T from '../../permutation-server/web/frontier/flocalplay-territory.mjs';
import { ownTileSight } from '../../permutation-server/web/frontier/map/viewer.mjs';

const TURN = 12;
const V = { p: 0, q: 0, tile: 30 }, VH = tileHex(0, 0, 30);
const at = (dq, dr) => { const l = locate(VH.q + dq, VH.r + dr); return { p: l.p, q: l.q, tile: l.idx }; };
const k3 = t => `${t.p},${t.q},${t.tile}`;
const near = (a, b) => hexDistance(...[tileHex(a.p, a.q, a.tile), tileHex(b.p, b.q, b.tile)].flatMap(h => [h.q, h.r]));

// ------------------------------------------------------------------ the rule (pure)
const ground = (terrain = PL.T.GRASSLAND, extra = {}) => (p, q, tile) => ({ terrain: extra[`${p},${q},${tile}`]?.terrain ?? terrain, resource: 0, blocked: !!extra[`${p},${q},${tile}`]?.blocked });
const ctxOf = (o = {}) => ({ village: { ...V, tier: 0, landRadius: 0 }, own: [], plots: [], info: ground(), edge: () => true, ...o });

test('rule: with `edge` the land is the village tile and the free tiles next to the land; without it nothing changes', () => {
  const land = PL.plotLand({ ...V, tier: 0, landRadius: 0 }, [], null, () => true);
  assert.equal(land.length, 7, 'turn 0: the village tile and its 6 neighbours');
  assert.deepEqual(land.map(x => x.land).sort(), ['edge', 'edge', 'edge', 'edge', 'edge', 'edge', 'home']);
  assert.ok(land.filter(x => x.land === 'edge').every(x => x.d === 1));
  assert.equal(PL.plotLand({ ...V, tier: 0, landRadius: 0 }).length, 1, 'no edge: the #695 land (the village tile)');
  assert.deepEqual([0, 1, 3].map(tier => PL.plotLand({ ...V, tier }).length), [7, 19, 37], 'no small start: Q-BLD-2 as before');
  // an owned tile: its own neighbours are new land too (8 round two touching tiles)
  const two = PL.plotLand({ ...V, tier: 0, landRadius: 0 }, [at(1, 0)], null, () => true);
  assert.deepEqual([two.filter(x => x.land === 'claim').length, two.filter(x => x.land === 'edge').length], [1, 8]);
  // the world's "may be taken now" and another nation's tile both keep a tile out
  const notOne = PL.plotLand({ ...V, tier: 0, landRadius: 0 }, [], null, (p, q, tile) => k3({ p, q, tile }) !== k3(at(0, 1)));
  assert.equal(notOne.length, 6);
  const foreign = PL.plotLand({ ...V, tier: 0, landRadius: 0 }, [], (p, q, tile) => k3({ p, q, tile }) === k3(at(-1, 0)), () => true);
  assert.ok(!foreign.some(x => k3(x) === k3(at(-1, 0))), 'another nation\'s tile is never new land');
  // small start (`frontier`, Q-FSAB-4 (b)): no reach — an owned tile at 4 is land and opens land at 5
  const line = [at(1, 0), at(2, 0), at(3, 0), at(4, 0)];
  const far = PL.plotLand({ ...V, tier: 0, landRadius: 0, frontier: true }, line, null, () => true);
  assert.ok(far.some(x => x.land === 'claim' && x.d === 4), 'an owned tile 4 away is buildable');
  assert.ok(far.some(x => x.land === 'edge' && x.d === 5), 'and the free tile beyond it is new land');
  // without `frontier` (any other caller): the claim reach 3, as before
  const near3 = PL.plotLand({ ...V, tier: 0, landRadius: 0 }, line, null, () => true);
  assert.ok(near3.every(x => x.d <= PL.PLOT_CLAIM_REACH));
});

test('rule: an adjacent free tile is judged as any tile — water, a site/camp/castle and another kind are refused; a tile two away is not land', () => {
  const water = at(1, 0), site = at(0, 1), farm = at(-1, 1);
  const ctx = ctxOf({ info: ground(PL.T.GRASSLAND, { [k3(water)]: { terrain: PL.T.WATER }, [k3(site)]: { blocked: true } }) });
  const okFarm = PL.plotJudge(PL.FARM, at(1, -1), ctx);
  assert.deepEqual([okFarm.ok, okFarm.land, okFarm.d], [true, 'edge', 1]);
  assert.equal(PL.plotJudge(PL.FARM, water, ctx).code, 'PlotTerrain', 'water');
  assert.equal(PL.plotJudge(PL.FARM, site, ctx).code, 'PlotBlocked', 'a village site, a camp, a flag castle');
  assert.equal(PL.plotJudge(PL.FARM, at(2, 0), ctx).code, 'NotYourLand', 'not next to the land');
  const plots = [];
  PL.plotAdd(plots, 1, PL.plotJudge(1, farm, ctx), 0);
  assert.equal(PL.plotJudge(PL.FARM, farm, { ...ctx, plots }).code, 'PlotTaken', 'another kind stands there');
  assert.equal(PL.plotJudge(PL.FARM, at(1, -1), { ...ctx, edge: undefined }).code, 'NotYourLand', 'no edge now (the cap): not land');
});

test('rule: on a tie the village\'s own land comes first (the quick buttons keep the turn\'s free tiles); a better tile next to it wins', () => {
  const ctx = ctxOf();
  assert.equal(PL.bestPlot(PL.FARM, ctx).land, 'home', 'grassland everywhere: the village tile');
  const better = ctxOf({ info: (p, q, tile) => ({ terrain: k3({ p, q, tile }) === k3(at(0, -1)) ? PL.T.GRASSLAND : PL.T.PLAINS, resource: k3({ p, q, tile }) === k3(at(0, -1)) ? PL.RESOURCE.WHEAT : 0, blocked: false }) });
  const b = PL.bestPlot(PL.FARM, better);
  assert.deepEqual([k3(b), b.land], [k3(at(0, -1)), 'edge']);
});

// ------------------------------------------------------------------ the demo world
const DEMO = { stage: 'none', opening: true, water: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true,
  science: true, economy: true, exploration: true, diplomacy: true, plots: true, turn: TURN, delay: 3, landMs: 400 };
async function joined(nation = 1, extra = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, ...DEMO, wall: () => real, smallStart: true, ...extra });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const j = live.campsTest.join(nation);
  assert.equal(j.ok, true, JSON.stringify(j));
  step(TURN * 1000); step(TURN * 500);
  const me = () => live.summary().me, land = () => live.summary().land;
  const home = () => ({ p: me().village[0], q: me().village[1], tile: me().tile });
  /** The page's way: the tile first (POST /gw/f/sample/plot), then the Build. */
  const build = async (item, t) => {
    const c = (await live.relay('POST', '/gw/f/sample/plot', { item, p: t.p, q: t.q, tile: t.tile })).body;
    if (!c.ok) return { choose: c };
    return { choose: c, build: live.order('Build', { item }, null) };
  };
  return { live, step, turn: () => step(TURN * 1000), me, land, home, build, auto: () => land().auto.filter(x => x.viewer) };
}
const edgesOf = (w, item) => w.live.plots().options[item].filter(o => o.land === 'edge');

test('world: turn 0 — a Farm and a Lumber Camp on two tiles next to the village: both build, both tiles become the village\'s', async () => {
  const w = await joined(1);
  const home = w.home();
  assert.equal(w.land().tiles.length, 0, 'the village tile alone');
  const f = edgesOf(w, 0)[0];
  assert.ok(f, 'a Farm may stand next to the village at turn 0');
  const r1 = await w.build(0, f);
  assert.equal(r1.choose.ok, true, JSON.stringify(r1));
  assert.equal(r1.build.ok, true, JSON.stringify(r1.build));
  const l = edgesOf(w, 1).find(o => k3(o) !== k3(f));
  const r2 = await w.build(1, l);
  assert.equal(r2.build?.ok, true, JSON.stringify(r2));
  assert.deepEqual(w.land().tiles.map(k3).sort(), [k3(f), k3(l)].sort(), 'both tiles are owned');
  for (const t of [f, l]) assert.equal(near(t, home), 1);
  assert.deepEqual(w.auto().map(x => [x.cause, x.ok, x.why]), [['plot', true, 'plot'], ['plot', true, 'plot']]);
  const owner = t => w.live.summary().territory.find(x => x.p === t.p && x.q === t.q).owners[t.tile];
  assert.equal(owner(f), 1, 'the territory record: nation 1 owns the Farm\'s tile');
  assert.equal(owner(l), 1);
  const plots = w.live.plots();
  assert.deepEqual(plots.plots.map(x => [k3(x), x.item]).sort(), [[k3(f), 0], [k3(l), 1]].sort());
  // the owned tiles are land now ('claim'); the land's new edge is next to them
  assert.ok(plots.options[2].some(o => k3(o) === k3(f) && o.land === 'claim') || plots.options[0].some(o => k3(o) === k3(f) && o.land === 'claim'));
  assert.ok(edgesOf(w, 2).some(o => near(o, home) === 2), 'new land two away: next to the tiles just taken');
});

test('world: no cap for building-claims (Q-FSAB-1 (c)) — after the turn\'s 3 free tiles, building next to the land still takes tiles, more than 3 in one turn; the #695 cap still holds for the rest', async () => {
  const w = await joined(1);
  const give = w.live.smallStartTest, b = w.live.turn();
  assert.deepEqual([give.building(), give.march(null, []), give.building()], [true, true, true], 'the turn\'s 3 free tiles');
  assert.equal(give.march(null, []), false, 'the #695 cap: a 4th free tile gives nothing');
  assert.ok(edgesOf(w, 0).length > 0, 'new land is still offered');
  // a real Build (cost, queue) on new land, then more placements by the same rule in the same turn
  const r = await w.build(0, edgesOf(w, 0)[0]);
  assert.equal(r.build?.ok, true, JSON.stringify(r));
  for (let i = 0; i < 4; i++) {
    const item = [1, 2, 3, 5][i], e = edgesOf(w, item)[0];
    assert.ok(e, `new land for item ${item}`);
    const p = give.place(item, e);
    assert.deepEqual([p.ok, p.land, p.claimed], [true, 'edge', true], JSON.stringify(p));
  }
  assert.equal(w.live.turn(), b, 'all in one turn');
  const now = w.auto().filter(x => x.turn === b && x.ok);
  assert.equal(now.filter(x => x.cause === 'plot').length, 5, '5 building-claims in one turn');
  assert.equal(now.filter(x => x.cause !== 'plot').length, 3, 'and the 3 free tiles');
  assert.equal(w.land().tiles.length, 8);
  assert.equal(give.building(), false, 'the free tiles stay capped at 3');
});

test('world: the frontier moves outward with no reach (Q-FSAB-4 (b)) — a building 4+ tiles from the village on the grown land, by a real Build', async () => {
  const w = await joined(1);
  const home = w.home(), give = w.live.smallStartTest;
  // grow a line of land outward: each time the new land farthest from the village
  for (let i = 0; i < 12 && !edgesOf(w, 0).some(o => near(o, home) >= 4); i++) {
    const far = [...edgesOf(w, 2)].sort((a, b) => near(b, home) - near(a, home))[0];
    assert.equal(give.place(2, far).claimed, true);
  }
  const e = [...edgesOf(w, 0)].sort((a, b) => near(b, home) - near(a, home))[0];
  assert.ok(e && near(e, home) >= 4, `new land ${e ? near(e, home) : '-'} tiles from the village`);
  const r = await w.build(0, e);
  assert.equal(r.build?.ok, true, JSON.stringify(r));
  assert.ok(w.land().tiles.some(x => k3(x) === k3(e)), 'the far tile is the village\'s');
  assert.ok(w.live.plots().plots.some(x => k3(x) === k3(e) && x.item === 0), 'the Farm stands 4+ tiles out');
  // the grown land stays buildable land (no reach): a second Farm copy stacks there
  assert.ok(w.live.plots().options[0].some(o => k3(o) === k3(e) && o.land === 'claim'));
});

test('world: a tile two away from the land is refused (not your land); the Build on it is refused and nothing is claimed', async () => {
  const w = await joined(1);
  const home = w.home(), h = tileHex(home.p, home.q, home.tile);
  let far = null;
  for (const [dq, dr] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, -2], [-2, 2]]) {
    const l = locate(h.q + dq, h.r + dr), c = { p: l.p, q: l.q, tile: l.idx }, info = w.live.testPlay.plotInfo(c.p, c.q, c.tile);
    if (info && !info.blocked && !info.foreign && info.terrain !== PL.T.WATER && info.terrain !== PL.T.MOUNTAIN) { far = c; break; }
  }
  assert.ok(far, 'a plain tile two away');
  const r = await w.build(0, far);
  assert.deepEqual([r.choose.ok, r.choose.refused], [false, 'NotYourLand']);
  assert.equal(w.live.order('Build', { item: 0, tile: far }, null).ok, false);
  assert.equal(w.land().tiles.length, 0);
});

test('world: the next turn the land grows again — tile by tile next to what was taken', async () => {
  const w = await joined(1);
  const home = w.home();
  const a = edgesOf(w, 0)[0];
  assert.equal((await w.build(0, a)).build?.ok, true);
  w.turn();
  // a Lumber Camp next to the Farm's tile, two from the village
  const b = edgesOf(w, 1).find(o => near(o, a) === 1 && near(o, home) === 2);
  assert.ok(b, 'new land next to the tile taken last turn');
  assert.equal((await w.build(1, b)).build?.ok, true);
  assert.ok(w.land().tiles.some(x => k3(x) === k3(b)));
  assert.equal(near(b, home), 2, 'the land spread a ring');
});

test('world: the other nations build by the same rule — every building of theirs stands on their own land; at most 3 tiles a turn', async () => {
  const w = await joined(1);
  for (let i = 0; i < 60; i++) w.turn();
  const terr = new Map(w.live.summary().territory.map(x => [`${x.p},${x.q}`, x.owners]));
  const others = w.live.nationPlots();
  let n = 0;
  for (const v of others.villages) for (const pl of v.plots) {
    const home = k3(pl) === k3({ p: v.p, q: v.q, tile: v.tile });
    assert.ok(home || terr.get(`${pl.p},${pl.q}`)?.[pl.tile] === v.nation, `${k3(pl)} is nation ${v.nation}'s (${terr.get(`${pl.p},${pl.q}`)?.[pl.tile]})`);
    n++;
  }
  assert.ok(n > 0, 'the AI built');
  const per = new Map();
  for (const x of w.land().auto.filter(y => !y.viewer && y.ok)) { const k = `${x.nation}|${x.turn}`; per.set(k, (per.get(k) ?? 0) + 1); }
  assert.ok([...per.values()].every(c => c <= 3));
});

test('world: the same inputs make the same land and buildings (the save\'s replay relies on it)', async () => {
  const run = async () => {
    const w = await joined(2);
    const f = edgesOf(w, 0)[0];
    await w.build(0, f);
    await w.build(1, edgesOf(w, 1).find(o => k3(o) !== k3(f)));
    for (let i = 0; i < 20; i++) w.turn();
    return JSON.stringify([w.land(), w.live.plots().plots, w.live.nationPlots()]);
  };
  assert.equal(await run(), await run());
});

test('world: without small start there is no new land (the plots world as it was)', async () => {
  const w = await joined(1, { smallStart: false });
  for (const item of PL.PLOT_ITEMS) assert.ok(w.live.plots().options[item].every(o => o.land !== 'edge'));
});

// ------------------------------------------------------------------ the page
test('page: the lit tiles that are new land, their words (tag, live line, row, placed, refusals); EN for each new line', async () => {
  const H = await import('../../permutation-server/web/frontier/hud/plots.mjs');
  const opts = [{ p: 0, q: 0, tile: 30, land: 'home', terrain: 0, resource: 0, bonus: 3 }, { p: 0, q: 0, tile: 31, land: 'edge', terrain: 2, resource: 0, bonus: 3 }];
  const FS = { sample: { plots: true, smallStart: { v: 1 } }, plots: { v: 1, village: V, plots: [], options: { 1: opts } } };
  assert.deepEqual(H.plotNewLandTiles(FS, 1).map(o => o.tile), [31]);
  assert.equal(H.plotNewLand(opts[0]), false);
  assert.match(H.plotTileTag(FS, 1, opts[1]), /新しい土地$/);
  assert.doesNotMatch(H.plotTileTag(FS, 1, opts[0]), /新しい土地/);
  assert.match(H.plotTileWords(FS, 1, opts[1]), /新しい土地：建てるとこのマスが村の土地になります$/);
  assert.match(H.plotPlacedWords(1, opts[1]), /このマスが村の土地になりました$/);
  assert.doesNotMatch(H.plotPlacedWords(1, opts[0]), /村の土地になりました/);
  assert.match(String(H.plotPickCard({ ...FS, buildPick: { item: 1 } })), /class="plot-new"/);
  assert.match(H.plotRefusalText('NotYourLand', 1, true), /となりの空きマス/);
  assert.doesNotMatch(H.plotRefusalText('NotYourLand', 1), /となりの空きマス/, 'other worlds: the words they had');
  assert.match(H.plotRefusalText('EdgeUpkeep', 1), /維持費/);
  const EN = (await import('../../permutation-server/web/lang/en-frontier-hand.mjs')).default;
  for (const ja of ['新しい土地：建てるとこのマスが村の土地になります', '新しい土地', '。このマスが村の土地になりました', '建てられるのは、自分の土地と、そのとなりの空きマスだけです', '土地の維持費が払えていないあいだは、となりの空きマスに建てて土地を増やせません']) assert.ok(EN[ja], ja);
  for (const en of ['新しい土地', '。このマスが村の土地になりました'].map(k => EN[k])) assert.doesNotMatch(en, /season|wallet|chain|token|sol\b/i, 'no crypto words');
});

// ------------------------------------------------------------------ the map's sight of the land that grew (verify-fix-smallstart-adjacent)
test('page: the land summary the page reads keeps the tiles themselves (`ownTiles`) — the map sees round every tile the village took, also past the village\'s own sight', async () => {
  const w = await joined(1);
  const a = edgesOf(w, 0)[0];
  assert.equal((await w.build(0, a)).build?.ok, true);
  const b = edgesOf(w, 1).find(o => near(o, w.home()) === 2);
  assert.ok(b, 'new land two tiles out, next to the tile just taken (a Hamlet sees 1 tile round the village)');
  assert.equal((await w.build(1, b)).build?.ok, true);
  const citizen = (await W.viewer({ keyless: true })).citizen;
  const json = w.live.herald(`/h/world/wide/territory/player/${citizen}`, new URL('http://x/')).body;
  // (the page's own reader of that answer: controller.mjs ownLandFromHerald → FS.ownLand.player → map/viewer.mjs surveyInput)
  const got = T.heraldTerritoryPlayer(json, { citizen });
  assert.ok(got?.player, JSON.stringify(json).slice(0, 200));
  assert.deepEqual(got.player.ownTiles, [k3(a), k3(b)].sort(), 'the tiles reach the page (they were dropped: the bytes alone were read)');
  assert.equal(got.player.tiles, 2);
  assert.equal(ownTileSight(got.player.ownTiles, 1).length, 2, 'each is an anchor of the map\'s sight');
  // an answer without the list (every world but small start), or with a list that is not the record's, reads as before
  const { ownTiles: _o, ...plain } = json.player;
  assert.equal(T.heraldTerritoryPlayer({ ...json, player: plain }, { citizen }).player.ownTiles, undefined);
  assert.equal(T.heraldTerritoryPlayer({ ...json, player: { ...json.player, ownTiles: [k3(a)] } }, { citizen }).player.ownTiles, undefined, 'not as many as the record says');
  assert.equal(T.heraldTerritoryPlayer({ ...json, player: { ...json.player, ownTiles: [k3(a), 'x'] } }, { citizen }).player.ownTiles, undefined, 'not tiles');
});
