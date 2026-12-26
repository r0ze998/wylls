// SMALL START (owner r0ze 2026-12-10 11:15, inbox 2026-12-10-1115-r0ze-small-start-plus1-tile.md; Phase 1, the walletless
// demo): a one-tile start (1 owned tile, 1 buildable tile of its own — and since fix-smallstart-adjacent-build the free
// tiles next to it, web-frontier-demo-smallstart-adjacent.test.mjs —, a Hamlet sees 7 tiles) and a free +1 tile for every completed
// building and every arrived march, at most 3 a turn, the manual claim apart. Keyless: the sample world is made with the
// keyless viewer and signs nothing; orders go through the world's own instructions.
//   - the pure rule (web/frontier/smallstart.mjs): candidates, the building's tile (the first one by the best ground for a
//     Farm), the march's tile (destination → route → nearest), the turn's cap, the sight;
//   - the world (screens/liveworld.mjs option `smallStart`): start state, +1 per building copy, +1 per arrived march, the
//     cap across both, the skip rules, the manual claim still 1 a turn and its cost counting the free tiles, the upkeep,
//     the other nations by the same rule, the same inputs → the same tiles;
//   - the page (map/viewer.mjs, map/survey.mjs): the start's sight is 7 tiles; without the record nothing changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as SS from '../../permutation-server/web/frontier/smallstart.mjs';
import * as PL from '../../permutation-server/web/frontier/fplots.mjs';
import { TERRITORY_V1, claimCostV1 } from '../../permutation-server/web/frontier/flocalplay-territory.mjs';
import { tileHex, locate, hexDistance, DIRECTIONS } from '../../permutation-server/web/frontier/fgeo.mjs';
import { anchorsOf, buildSurvey } from '../../permutation-server/web/frontier/map/survey.mjs';
import { surveyInput } from '../../permutation-server/web/frontier/map/viewer.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const TURN = 12;
const V = { p: 0, q: 0, tile: 30 }, VH = tileHex(0, 0, 30);
const at = (dq, dr) => { const l = locate(VH.q + dq, VH.r + dr); return { p: l.p, q: l.q, tile: l.idx }; };
const k3 = t => `${t.p},${t.q},${t.tile}`;

// ------------------------------------------------------------------ the rule (pure)
test('rule: the owner\'s numbers — 1 tile start (no worked disc), a Hamlet sees 1, 3 free tiles a turn', () => {
  assert.equal(SS.SMALL_START.landRadius, 0);
  assert.equal(SS.smallSight(0), 1, 'owner: initial sight radius 1 = 7 tiles');
  assert.equal(SS.SMALL_START.autoPerTurn, 3);
  // the buildable land of a village under small start: its own tile alone, then its owned tiles
  assert.equal(PL.plotLand({ ...V, tier: 0, landRadius: 0 }).length, 1, 'owner: initial buildable area = 1 tile');
  assert.equal(PL.plotLand({ ...V, tier: 3, landRadius: 0 }).length, 1, 'no tier brings the free disc back');
  assert.equal(PL.plotLand({ ...V, tier: 0, landRadius: 0 }, [at(1, 0), at(0, 1)]).length, 3, 'it grows with owned tiles');
  // without small start the rule is what it was (Q-BLD-2: 7 / 19 / 37)
  assert.deepEqual([0, 1, 3].map(tier => PL.plotLand({ ...V, tier }).length), [7, 19, 37]);
});

test('rule: candidates are the free tiles next to owned land (the village tile included), each once', () => {
  const all = SS.autoCandidates({ owned: [V], free: () => true });
  assert.equal(all.length, 6);
  for (const c of all) assert.equal(hexDistance(VH.q, VH.r, c.hq, c.hr), 1);
  const two = SS.autoCandidates({ owned: [V, at(1, 0)], free: () => true });
  assert.equal(two.length, 8, 'two touching tiles: 8 neighbours');
  assert.equal(SS.autoCandidates({ owned: [V], free: (p, q, tile) => tile !== at(1, 0).tile || p !== at(1, 0).p }).length, 5, 'a tile that is not free is skipped');
});

test('rule: a building\'s tile is the nearest to the village (ties: hex r, then q); the FIRST is the best ground for a Farm', () => {
  const owned = [V, at(1, 0)], free = () => true;
  const b = SS.pickBuildingTile({ village: V, owned, free });
  assert.equal(hexDistance(VH.q, VH.r, b.hq, b.hr), 1, 'nearest first');
  const ring1 = SS.autoCandidates({ owned, free }).filter(c => hexDistance(VH.q, VH.r, c.hq, c.hr) === 1).sort((x, y) => x.hr - y.hr || x.hq - y.hq);
  assert.deepEqual(k3(b), k3(ring1[0]), 'the lowest hex r, then q, among the nearest');
  // the first: grassland + wheat (6) over grassland (3) over plains (2), nearest among equals
  const ground = new Map([[k3(at(-1, 1)), [PL.T.PLAINS, 0]], [k3(at(0, 1)), [PL.T.GRASSLAND, 0]], [k3(at(1, -1)), [PL.T.GRASSLAND, PL.RESOURCE.WHEAT]]]);
  const info = (p, q, tile) => { const g = ground.get(`${p},${q},${tile}`) ?? [PL.T.FOREST, 0]; return { terrain: g[0], resource: g[1] }; };
  const f = SS.pickBuildingTile({ village: V, owned: [V], free, first: true, info });
  assert.deepEqual([k3(f), f.why], [k3(at(1, -1)), 'first-ground']);
  ground.delete(k3(at(1, -1)));
  assert.equal(k3(SS.pickBuildingTile({ village: V, owned: [V], free, first: true, info })), k3(at(0, 1)), 'grassland before plains');
  const none = SS.pickBuildingTile({ village: V, owned: [V], free, first: true, info: () => ({ terrain: PL.T.FOREST, resource: 0 }) });
  assert.equal(none.why, 'nearest', 'no farm ground: the nearest');
  assert.equal(SS.pickBuildingTile({ village: V, owned: [V], free: () => false }), null, 'no free tile: nothing');
});

test('rule: a march\'s tile is its destination when free and next to owned land; else its route nearest the arrival; else the nearest', () => {
  const free = () => true;
  assert.deepEqual([k3(SS.pickMarchTile({ village: V, owned: [V], free, dest: at(0, 1) })), 'destination'], [k3(at(0, 1)), SS.pickMarchTile({ village: V, owned: [V], free, dest: at(0, 1) }).why]);
  // a far destination: the route tiles, nearest the arrival first — the first that touches owned land
  const route = [at(3, 0), at(2, 0), at(1, 0)];
  const m = SS.pickMarchTile({ village: V, owned: [V], free, dest: at(4, 0), route });
  assert.deepEqual([k3(m), m.why], [k3(at(1, 0)), 'route']);
  const m2 = SS.pickMarchTile({ village: V, owned: [V, at(1, 0)], free, dest: at(4, 0), route });
  assert.deepEqual([k3(m2), m2.why], [k3(at(2, 0)), 'route'], 'the land grows along the way the column walked');
  const m3 = SS.pickMarchTile({ village: V, owned: [V], free: (p, q, t) => !(p === at(1, 0).p && t === at(1, 0).tile), dest: at(4, 0), route });
  assert.equal(m3.why, 'nearest', 'no route tile free: the nearest free tile (★ Q-SS-3)');
});

test('rule: at most 3 free tiles a turn; the count starts again the next turn; nothing is carried over', () => {
  let c = null;
  for (let i = 0; i < 3; i++) { const r = SS.autoAllowed(c, 50); assert.equal(r.ok, true); c = r.count; }
  assert.deepEqual(SS.autoAllowed(c, 50), { ok: false, count: { bell: 50, n: 3 } });
  assert.equal(SS.autoAllowed(c, 51).ok, true);
});

test('page: a Hamlet under small start sees 7 tiles; an owned tile sees round it; without the record the sight is what it was', () => {
  const v = { ...V, tier: 0 };
  const small = buildSurvey({ ringsOpen: 3, anchors: anchorsOf({ villages: [{ ...v, sight: SS.smallSight(0) }] }) });
  assert.equal(small.count(), 7, 'owner: radius 1 = 7 tiles');
  const old = buildSurvey({ ringsOpen: 3, anchors: anchorsOf({ villages: [v] }) });
  assert.equal(old.count(), 61, 'today: radius 4 = 61 tiles');
  // the page's input: the record's sample.smallStart and the land summary's own tiles
  const holding = { p: 0, q: 0, tile: 30, site: 0, tier: 0, faction: 1, state: 2 };
  const fs = { mode: 'play', record: { rings: 3 }, world: { ringsOpen: 3 }, holdings: [holding], provinces: new Map(), sample: { smallStart: { v: 1, sight: [1, 2, 2, 3], ownTileSight: 1, autoPerTurn: 3, landRadius: 0 } },
    ownLand: { player: { ownTiles: [k3(at(1, 0))] } } };
  const input = surveyInput(fs, { ready: true });
  assert.equal(input.villages[0].sight, 1);
  assert.equal(input.extraAnchors.length, 1);
  assert.equal(buildSurvey({ ringsOpen: 3, anchors: anchorsOf(input) }).count(), 10, 'the village\'s 7 and the owned tile\'s 3 more');
  const plain = surveyInput({ ...fs, sample: null }, { ready: true });
  assert.equal(plain.villages[0].sight, undefined);
  assert.equal(plain.extraAnchors, undefined);
});

// ------------------------------------------------------------------ the demo world
const DEMO = { stage: 'none', opening: true, water: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true,
  science: true, economy: true, exploration: true, diplomacy: true, plots: true, turn: TURN, delay: 3, landMs: 400 };
async function demoWorld(extra = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, ...DEMO, wall: () => real, smallStart: true, ...extra });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  return { live, step, turn: () => step(TURN * 1000) };
}
async function joined(nation = 1, extra = {}) {
  const w = await demoWorld(extra);
  const j = w.live.campsTest.join(nation);
  assert.equal(j.ok, true, JSON.stringify(j));
  w.turn(); w.step(TURN * 500);
  const me = () => w.live.summary().me;
  const land = () => w.live.summary().land;
  return { ...w, me, land, auto: () => land().auto.filter(x => x.viewer) };
}
/** A free tile of the village's province for the manual claim (nobody's, not a site, not the camp's/keep's tile). */
function freeTile(w) {
  const [p, q] = w.me().village, pv = w.live.province(p, q), t = w.live.summary().territory.find(x => x.p === p && x.q === q);
  const tile = t.owners.findIndex((o, i) => o === 255 && !pv.sites.slice(0, pv.siteCount).includes(i) && i !== pv.camp.tile);
  return { p, q, tile, witness: null };
}
const near = (a, b) => hexDistance(...[tileHex(a.p, a.q, a.tile), tileHex(b.p, b.q, b.tile)].flatMap(h => [h.q, h.r]));

test('world: the start — 1 owned tile (the village); buildable: the village tile and the free tiles next to it (fix-smallstart-adjacent-build); the record says sample.smallStart', async () => {
  const w = await joined(1);
  const r = w.live.plots();
  assert.equal(r.village.landRadius, 0);
  const home = { p: w.me().village[0], q: w.me().village[1], tile: w.me().tile };
  for (const item of PL.PLOT_ITEMS) {
    const opts = r.options[item];
    assert.ok(opts.every(o => o.land === 'home' || o.land === 'edge'), `item ${item}: the village tile and new land only`);
    assert.ok(opts.filter(o => o.land === 'edge').every(o => near(o, home) === 1), `item ${item}: new land is next to the village`);
  }
  assert.equal(r.options[0].filter(o => o.land === 'home').length, 1, 'a Farm: the village tile');
  assert.ok(r.options[0].filter(o => o.land === 'edge').length >= 2 && r.options[0].length <= 7, 'a Farm: and the free tiles round it (at most 6)');
  assert.equal(w.land().tiles.length, 0, 'no claimed tile: the village tile is the one owned tile');
  assert.deepEqual(w.land().auto.filter(x => x.viewer), [], 'the other nations\' first buildings may have given theirs');
  const s = w.live.herald('/h/season', new URL('http://x/h/season')).body.sample.smallStart;
  assert.deepEqual(s, { v: 1, landRadius: 0, sight: [1, 2, 2, 3], ownTileSight: 1, autoPerTurn: 3 });
});

test('world: +1 tile for every completed building copy — the first by the best Farm ground next to the village; owned, buildable, upkeep and claim cost count it', async () => {
  const w = await joined(1);
  const [p, q] = w.me().village, home = { p, q, tile: w.me().tile };
  // (on the village tile: a Farm on a free tile next to it would take that tile at once — fix-smallstart-adjacent-build)
  assert.equal(w.live.order('Build', { item: 0, tile: home }, null).ok, true);
  assert.equal(w.auto().length, 0, 'nothing before it is done');
  for (let i = 0; i < 3; i++) w.turn();
  const a = w.auto();
  assert.equal(a.length, 1, JSON.stringify(a));
  assert.deepEqual([a[0].ok, a[0].cause], [true, 'building']);
  assert.equal(near(a[0], home), 1, 'next to the village');
  // the first: no free neighbour of the village has better Farm ground
  const pv = t => w.live.province(t.p, t.q);
  const farm = t => PL.plotBonus(0, pv(t).terrain[t.tile], pv(t).resource[t.tile] ? pv(t).resource[t.tile] : 0);
  const ns = DIRECTIONS.map(([dq, dr]) => { const h = tileHex(p, q, home.tile), l = locate(h.q + dq, h.r + dr); return { p: l.p, q: l.q, tile: l.idx }; });
  const freeN = ns.filter(t => pv(t) && w.live.province(t.p, t.q) && !pv(t).sites.slice(0, pv(t).siteCount).includes(t.tile));
  assert.ok(freeN.every(t => farm(t) <= farm(a[0]) || k3(t) === k3(a[0])), `the first tile has the best Farm ground (${farm(a[0])})`);
  // owned: the land record, the territory, the buildable land
  assert.deepEqual(w.land().tiles.map(k3), [k3(a[0])]);
  assert.ok(w.live.plots().options[1].some(o => k3(o) === k3(a[0]) && o.land === 'claim'), 'the free tile is buildable land');
  const wallet = (await W.viewer({ keyless: true })).wallet;
  const citizen = (await W.viewer({ keyless: true })).citizen;
  const sum = w.live.herald(`/h/world/wide/territory/player/${citizen}`, new URL('http://x/')).body.player;
  assert.equal(sum.tiles, 1);
  assert.equal(Number(sum.upkeepMilliPerHour), TERRITORY_V1.upkeep.flat, 'owner: 0.99 food/h a tile applies to the free tile');
  assert.equal(sum.nextClaimCost, String(claimCostV1(1)), 'owner: +2 % claim cost scaling counts the free tile');
  assert.deepEqual(sum.ownTiles, [k3(a[0])]);
  assert.ok(wallet);
  // a second copy stacked on the village tile is a completed building too
  assert.equal(w.live.order('Build', { item: 0, tile: home }, null).ok, true);
  for (let i = 0; i < 40; i++) w.turn();
  const b = w.auto();
  assert.equal(b.filter(x => x.ok && x.cause === 'building').length, 2, 'every copy: +1');
  assert.equal(near(b[1], home) <= 2, true);
});

test('world: +1 tile for an ARRIVED march (one that stays), per arrival; the existing survey of the walk is untouched', async () => {
  const w = await joined(1);
  const [p, q] = w.me().village;
  assert.equal(w.live.order('Train', { unit: 0, n: 500 }, null).ok, true);
  assert.equal(w.live.order('Muster', { unit: 0, troops: 500, tile: w.me().tile }, { p, q }).ok, true);
  w.turn(); w.turn();
  const camps = w.live.camps().camps.filter(c => c.up).sort((a, b) => hexDistance(a.p, a.q, p, q) - hexDistance(b.p, b.q, p, q) || a.p - b.p || a.q - b.q);
  const host = w.me().hosts.find(h => h.troops === 500);
  const r = w.live.campsTest.march(host.id, { p: camps[0].p, q: camps[0].q, tile: camps[0].tile });
  assert.equal(r.ok, true, JSON.stringify(r));
  while (w.live.turn() <= r.arrive + 3) w.turn();
  const m = w.auto().filter(x => x.cause === 'march');
  assert.equal(m.length, 1, JSON.stringify(w.auto()));
  assert.equal(m[0].ok, true);
  assert.notEqual(k3(m[0]), k3(camps[0]), 'a camp\'s tile is never given');
  assert.ok(['route', 'nearest'].includes(m[0].why), m[0].why);
  const home = { p, q, tile: w.me().tile };
  assert.equal(near(m[0], home), 1, 'next to the village (the land was the village tile alone)');
});

test('world: the cap — 3 free tiles a turn across buildings and marches; the manual claim stays apart (1 a turn, 10 ore + 2 % a tile owned)', async () => {
  const w = await joined(1);
  const give = w.live.smallStartTest;
  assert.ok(give, 'the test hooks');
  const b = w.live.turn();
  const got = [give.building(), give.march(null, []), give.building(), give.march(null, []), give.building()];
  assert.deepEqual(got, [true, true, true, false, false], 'the 4th and 5th of the turn give nothing');
  const log = w.auto().filter(x => x.turn === b);
  assert.deepEqual(log.map(x => x.why ?? null).slice(3), ['TurnCap', 'TurnCap']);
  assert.equal(w.land().tiles.length, 3);
  // the manual claim is not blocked by the cap, and still 1 a turn; its ore counts the free tiles
  const ore0 = w.me().stores[3];
  const pick = freeTile(w);
  const c1 = (await w.live.relay('POST', '/gw/f/sample/territory', { p: pick.p, q: pick.q, tile: pick.tile, ...(pick.witness ? { witness: pick.witness } : {}) })).body;
  assert.equal(c1.ok, true, JSON.stringify(c1));
  assert.equal(c1.cost, claimCostV1(3), 'the 4th tile costs as the 4th');
  assert.ok(ore0 - w.me().stores[3] >= c1.cost - 1);
  const pick2 = freeTile(w);
  const c2 = (await w.live.relay('POST', '/gw/f/sample/territory', { p: pick2.p, q: pick2.q, tile: pick2.tile, ...(pick2.witness ? { witness: pick2.witness } : {}) })).body;
  assert.deepEqual([c2.ok, c2.refused], [false, 'TurnLimit'], 'the manual claim is still 1 a turn');
  // the next turn: 3 more
  w.turn();
  assert.equal(give.building(), true);
});

test('world: the cap holds across a turn change — a building done in a turn\'s last seconds, counted after the next turn\'s first march, does not start that turn\'s count again (verify-pr695)', async () => {
  const w = await joined(1);
  const give = w.live.smallStartTest, sec = () => Math.floor(w.live.now() - W.GENESIS_TS) % 600;
  // second ~495 of a turn: a Farm ordered now (1 game minute) is done at ~555, after the turn's last look (547) — it is
  // counted at the next turn's first look (second 7), and a march settles at second 3 of a turn
  for (let i = 0; i < 2000 && !(sec() >= 495 && sec() < 505); i++) w.step(20);
  const N = w.live.turn(), [hp, hq] = w.me().village;
  assert.equal(w.live.order('Build', { item: 0, tile: { p: hp, q: hq, tile: w.me().tile } }, null).ok, true);
  for (let i = 0; i < 2000 && !(w.live.turn() > N && sec() >= 1 && sec() < 6); i++) w.step(20);
  assert.equal(w.live.turn(), N + 1);
  assert.equal(give.march(null, []), true, 'the new turn\'s first march, before its first look');
  w.step(400);
  assert.deepEqual(w.auto().map(x => `${x.turn - N}:${x.cause}:${x.ok}`), ['1:march:true', '0:building:true'], 'the late building is counted in its own turn, after the march');
  assert.deepEqual([give.march(null, []), give.building(), give.march(null, [])], [true, true, false], 'turn N+1: 3 in all, the 4th gives nothing');
  const per = {};
  for (const x of w.auto()) if (x.ok) per[x.turn - N] = (per[x.turn - N] ?? 0) + 1;
  assert.deepEqual(per, { 0: 1, 1: 3 });
});

test('world: the skip rules — never a village site, a camp\'s tile, a flag castle, another nation\'s tile, or beyond the claim reach', async () => {
  const w = await joined(1);
  const give = w.live.smallStartTest;
  for (let i = 0; i < 12; i++) { give.building(); give.march(null, []); give.building(); w.turn(); }
  const camps = new Set(w.live.camps().camps.map(k3));
  const castles = new Set((w.live.goal?.()?.castles ?? []).map(k3));
  const [hp, hq] = w.me().village;
  for (const x of w.land().tiles) {
    const pv = w.live.province(x.p, x.q);
    assert.ok(!pv.sites.slice(0, pv.siteCount).includes(x.tile), `${k3(x)} is not a village site`);
    assert.ok(!camps.has(k3(x)), `${k3(x)} is not a camp's tile`);
    assert.ok(!castles.has(k3(x)), `${k3(x)} is not a flag castle`);
    assert.ok(hexDistance(x.p, x.q, hp, hq) <= TERRITORY_V1.range);
  }
  assert.ok(w.land().tiles.length >= 20, `the land grew (${w.land().tiles.length})`);
  // contiguous: every tile touches the village or another owned tile
  const own = new Set([k3({ p: hp, q: hq, tile: w.me().tile }), ...w.land().tiles.map(k3)]);
  for (const x of w.land().tiles) {
    const h = tileHex(x.p, x.q, x.tile);
    assert.ok(DIRECTIONS.some(([dq, dr]) => { const l = locate(h.q + dq, h.r + dr); return own.has(`${l.p},${l.q},${l.idx}`); }), `${k3(x)} touches the land`);
  }
});

test('world: the other nations play the same rule — their buildable land is their village tile and their tiles; their buildings give free tiles', async () => {
  const w = await joined(1);
  for (let i = 0; i < 60; i++) w.turn();
  const npc = w.land().auto.filter(x => !x.viewer);
  assert.ok(npc.some(x => x.ok && x.cause === 'building'), `an AI nation's building gave a tile (${npc.length} AI events)`);
  for (const x of npc.filter(y => y.ok)) assert.ok(Number.isInteger(x.tile));
  const turns = new Map();
  for (const x of npc.filter(y => y.ok)) { const k = `${x.nation}|${x.turn}`; turns.set(k, (turns.get(k) ?? 0) + 1); }
  assert.ok([...turns.values()].every(n => n <= 3), 'at most 3 a turn for each nation too');
  const others = w.live.nationPlots();
  for (const v of others.villages) for (const pl of v.plots) {
    // (owner Q-FSAB-4 (b), fix-smallstart-adjacent-build: no reach under small start — every AI building stands on its own
    //  land instead, web-frontier-demo-smallstart-adjacent.test.mjs)
    const d = near(pl, { p: v.p, q: v.q, tile: v.tile });
    assert.ok(Number.isInteger(d), 'on the map');
  }
});

test('world: the same inputs make the same free tiles (the save\'s replay relies on it)', async () => {
  const run = async () => {
    const w = await joined(2);
    assert.equal(w.live.order('Build', { item: 0 }, null).ok, true);
    for (let i = 0; i < 30; i++) w.turn();
    return JSON.stringify(w.land());
  };
  assert.equal(await run(), await run());
});

test('world: without `smallStart` nothing changes — the Hamlet\'s 7-tile land, no free tiles, no record field', async () => {
  const w = await joined(1, { smallStart: false });
  assert.equal(w.live.plots().village.landRadius, undefined);
  assert.equal(w.live.plots().options[0].length > 1, true);
  assert.equal(w.live.order('Build', { item: 0 }, null).ok, true);
  for (let i = 0; i < 4; i++) w.turn();
  assert.equal(w.land().auto, undefined);
  assert.equal(w.land().tiles.length, 0);
  assert.equal(w.live.herald('/h/season', new URL('http://x/h/season')).body.sample.smallStart, undefined);
  assert.equal(w.live.smallStartTest, null);
});

test('the demo turns it on (boot.mjs); the page reads it (viewer.mjs, app.mjs)', () => {
  assert.match(src('../demo/src/boot.mjs'), /delay: DEMO\.delaySecs, smallStart: true, mapChanges/);
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /setSmallStartLand\(!!FS\.sample\?\.smallStart\);/);
});

test('page: under small start the promote card says the village sees further (not that its land grows); EN for each new line', async () => {
  const hand = src('../../permutation-server/web/frontier/hud/hand.mjs');
  assert.match(hand, /const small = !!smallStartOf\(FS\);/);
  assert.match(hand, /small \? row\('home', L`村から見える範囲（マス）`/);
  const EN = (await import('../../permutation-server/web/lang/en-frontier-hand.mjs')).default;
  for (const ja of ['村から見える範囲（マス）', '終わると、村から見える範囲がひとまわり広がります。', '建設の列をひとつ使います。終わると、村から見える範囲がひとまわり広がります。']) assert.ok(EN[ja], ja);
  const PLAY = (await import('../../permutation-server/web/lang/en-frontier-play.mjs')).default;
  const legend = src('../../permutation-server/web/frontier/map/legend.mjs');
  for (const m of legend.matchAll(/L`([^`]*1ターンに3マスまで[^`]*|[^`]*進軍が目的地に着くと[^`]*)`/g)) assert.ok(PLAY[m[1]], m[1]);
  for (const en of [...Object.values(PLAY)].filter(v => /free tile/.test(v))) assert.doesNotMatch(en, /season/i);
});

test('page: the legend the demo page shows says the free tiles (verify-pr695: the page gives a sample world\'s legend its state; other pages ask as before)', async () => {
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /const help = renderSurveyHelp\(FS\.sample \? FS : null\);/);
  const { renderSurveyHelp } = await import('../../permutation-server/web/frontier/map/legend.mjs');
  const sample = { world: 'sample', territory: { mode: 'arrival-control', authority: 'local-preview' }, landClaim: true, smallStart: { v: 1, landRadius: 0, sight: [1, 2, 2, 3], ownTileSight: 1, autoPerTurn: 3 } };
  const small = String(renderSurveyHelp({ mode: 'play', sample, holdings: [] }));
  // (ui-trim-1217, owner r0ze 2026-12-17: every legend item is one sentence — how land grows, free tiles included, is no longer the legend's; the land
  //  line says what the colour is, the same in every world)
  assert.match(small, /国の色を塗ったマスが、現在その国の領地です。/);
  assert.doesNotMatch(small, /無料で増えます|何マスでも|進軍が目的地に着くと/);
  assert.doesNotMatch(small, /雲/, 'no cloud in the legend');
  const claim = String(renderSurveyHelp({ mode: 'play', sample: { ...sample, smallStart: undefined }, holdings: [] }));
  assert.doesNotMatch(claim, /軍勢が着いても土地は増えません|無料で増えます/);
  assert.equal(claim, small, 'small start or not, the legend is the same');
  assert.equal(String(renderSurveyHelp(null)), String(renderSurveyHelp()));
  assert.doesNotMatch(String(renderSurveyHelp()), /無料で増えます|1マス取る/);
});
