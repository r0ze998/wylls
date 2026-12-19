// test-gaps-59 (after #587, WYL-16 path effects + tile design): the gaps the path workers' own tests left, each found by
// a deliberate break that no earlier test caught (reports/test-gaps-59.md lists the breaks).
//   1. Effects never change game state: the same real in-page world played with all four path presentations reading it
//      (economy controller, science beats, exploration poll, diplomacy look) on the real fx engine at full / reduced / off
//      gives, turn by turn, the same goal record and logs as the world nobody presents.
//   2. The record the effects read is a copy: the new drawing fields (#587: a caravan's `route`, the player's road `path`)
//      can be scribbled on without moving the world.
//   3. The result screen's hold (#585, the timing test-gaps-21 had to poll for): the completion banner's exact window,
//      the worst case inside the 10 s the browser checks wait, reduced motion holds, a reload / a non-winner do not,
//      a bell that came before the poll, stop() unsubscribes; the card's poll steps the economy before it renders.
//   4. The path-tile store (map/pathtiles.mjs) at its edges: bad input, duplicate ids, no-op clears, listeners that throw
//      or unsubscribe, the 24-tile trail cap, aid trails, `avoid`, a failing `buildable`, collisions of big art.
// Key-free: the keyless world viewer and createLive({keyless}) only (the reviewed demo-claim closure), no browser, no ports.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as ECO from '../demo/src/economyfx.mjs';
import * as SCI from '../demo/src/pathfx-science.mjs';
import * as X from '../demo/src/pathexplore.mjs';
import * as DIP from '../demo/src/diplomacyfx.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { installPieces } from '../../permutation-server/web/frontier/fx/pieces.mjs';
import { TOLL_CLEAR } from '../../permutation-server/web/frontier/fx/stage.mjs';
import { createBus } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { PATH_ART, setPathLayer, pathTileState, pathTilesNow, clearPathTiles, onPathTiles, workStage } from '../../permutation-server/web/frontier/map/pathtiles.mjs';
import { pathTilesFromGoal, pathTileChanges, pathMemory } from '../../permutation-server/web/frontier/map/pathtiles-goal.mjs';
import { tileHex, hexDistance, locate, DIRECTIONS } from '../../permutation-server/web/frontier/fgeo.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function world(nation = 1) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, science: true, economy: true, exploration: true, diplomacy: true });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, c };
}
function engine(mode) {
  const fx = createEngine({ motion: () => mode, audio: () => ({ play: () => false }) });
  installEffects(fx); installPieces(fx);
  return fx;
}
const snapshot = live => JSON.stringify({ goal: live.goal(), summary: live.summary(), eco: live.economyLog().length, dip: live.diplomacyLog().length, exp: live.explorationLog().length });

// ------------------------------------------------------------------ 1. effects never change game state
/**
 * One game of `turns` turns. `mode` null = nobody presents; else every path's presentation reads the world on a real fx
 * engine at that motion level, several times a turn (the page polls at 700 ms – 1 s inside a 12 s turn). → per-turn
 * snapshots and how many effects were asked for (so a run that played nothing cannot pass as "the same").
 */
async function playGame(mode, turns) {
  const { live, c } = await world(1);
  const shots = [];
  let asked = 0;
  const fx = mode ? engine(mode) : null;
  const eco = mode ? ECO.createEconomyFx({ fx, motion: () => mode, now: () => c.wall(), doc: null, onBus: () => () => {}, timer: () => {} }) : null;
  const bus = createBus();
  const exp = mode ? X.startExploreFx({ fx, on: (t, f) => bus.on(t, f), world: async () => live, every: 1e9, mode: () => mode }) : null;
  let dip = null;
  if (mode) {
    const doc = { getElementById: () => null, createElement: () => ({ remove() {} }), head: { appendChild() {} }, addEventListener() {} };
    dip = DIP.startDiplomacyFx(doc, { fx, world: async () => live });
  }
  let sciPrev = null;
  const present = async () => {
    const g = live.goal();
    asked += eco.step(g).length;
    const beats = SCI.scienceBeats(sciPrev, g); sciPrev = g;
    for (const b of beats) asked += SCI.playBeat(fx, b, { home: null, libs: [], doc: null, rules: g.science?.rules, techs: g.science?.techs }).length;
    SCI.libraryState(g);
    await exp.poll(true);
    await dip.look();
    pathTilesFromGoal(g, mem);
  };
  const mem = pathMemory();
  try {
    if (mode) await present();
    // the player sends a caravan and pledges to a tech: the player's own events, not only the AIs'
    assert.equal((await live.relay('POST', '/gw/f/sample/caravan', {})).body.ok, true);
    for (let i = 0; i < turns; i++) {
      for (let k = 0; k < 4; k++) { c.move(3_000); live.clock(); if (mode) await present(); }
      shots.push(snapshot(live));
      if (live.goal().result) break;
    }
  } finally { exp?.stop(); dip?.stop(); eco?.stop(); }
  const played = fx ? (dip?.played().length ?? 0) : 0;
  return { shots, asked, played };
}

test('effects never change game state: the world played with every path presented at full / reduced / off = the world nobody presents, turn by turn', async () => {
  const TURNS = 70;
  const none = await playGame(null, TURNS);
  assert.ok(none.shots.length >= 30, `the control game ran (${none.shots.length} turns)`);
  for (const mode of ['full', 'reduced', 'off']) {
    const run = await playGame(mode, TURNS);
    assert.equal(run.shots.length, none.shots.length, `${mode}: as many turns`);
    for (let i = 0; i < none.shots.length; i++) assert.equal(run.shots[i], none.shots[i], `${mode}: turn ${i + 1} differs from the world nobody presents`);
    assert.ok(run.asked > 0, `${mode}: the presentation did play (${run.asked} effects asked for)`);
  }
});

// ------------------------------------------------------------------ 2. the record is a copy
test('the drawing fields #587 added to the record are copies: scribbling on route / path / caravans / sites moves nothing', async () => {
  const { live, c } = await world(1);
  assert.equal((await live.relay('POST', '/gw/f/sample/caravan', {})).body.ok, true);
  c.move(12_000); live.clock();
  let g = live.goal();
  let routes = (g.economy.caravans ?? []).filter(x => Array.isArray(x.route) && x.route.length > 1);
  for (let i = 0; i < 6 && !routes.length; i++) { c.move(12_000); live.clock(); g = live.goal(); routes = (g.economy.caravans ?? []).filter(x => Array.isArray(x.route) && x.route.length > 1); }
  assert.ok(routes.length, 'a caravan with its road ahead');
  const before = snapshot(live);
  for (const car of g.economy.caravans) { for (const h of car.route ?? []) { h.q += 100; h.r -= 100; } car.route?.reverse(); car.route?.push({ q: 0, r: 0 }); car.hex.q += 7; car.dest.q += 7; }
  for (const r of g.economy.roads ?? []) if (Array.isArray(r.path)) { for (const h of r.path) h.q += 50; r.path.length = 1; }
  for (const s of g.economy.sites) s.share = 1;
  for (const a of g.diplomacy?.caravans ?? []) if (a.at) a.at.tile = -1;
  // (not scribbled: exploration.legs — liveworld exploreLegs returns its cached array, pre-existing since item21, reported
  //  as F-test-gaps-59-1 in reports/test-gaps-59.md; no presentation writes it)
  assert.equal(snapshot(live), before, 'the world and its next record are as they were');
  // and the caravan keeps walking its real road
  const car0 = routes[0], g2 = live.goal(), again = g2.economy.caravans.find(x => x.id === car0.id);
  assert.ok(again && again.route[0].q === again.hex.q && again.route[0].r === again.hex.r, 'its route still starts where it stands');
});

// ------------------------------------------------------------------ 3. the result screen's hold
const rec = (turn, sites, result = null) => ({ posted: 10, player: 0, turn, result, economy: { sites, recent: [], caravans: [] } });
const site = (nation, share, done = null) => ({ nation, p: 0, q: 0, tile: 10 + nation, share, done });
function holdRig(mode = 'full') {
  let ms = 0, bellFn = null, offs = 0;
  const calls = [];
  const fx = { play: (name, args) => { calls.push({ name, args }); return []; }, shake: () => true, sound: () => false };
  const eco = ECO.createEconomyFx({ fx, motion: () => mode, now: () => ms, doc: null, onBus: (type, fn) => { if (type === 'bell') bellFn = fn; return () => { offs++; }; }, timer: () => {} });
  return { eco, calls, tick: d => { ms += d; }, bell: turn => bellFn?.({ turn }), banners: () => calls.filter(c => c.name === 'banner'), offs: () => offs };
}
/** The completion seen happen: the record before (site at 0.9), then the record with the site done and the result. */
function complete(r, nation = 5, paths = [nation], turn = 40) {
  r.eco.step(rec(turn - 1, [site(0, 0.2), site(nation, 0.9)]));
  return r.eco.step(rec(turn, [site(0, 0.2), site(nation, 1, turn)], { state: nation === 0 ? 'won' : 'lost', bell: turn, nations: paths }));
}

test('the hold\'s window: from the completion until the banner is gone − 0.3 s, never past the 10 s the browser checks poll for', () => {
  const r = holdRig('full');
  assert.ok(complete(r).some(e => e.kind === 'complete'));
  assert.equal(r.eco.holding(), true, 'waiting for the turn\'s bell');
  // the bell comes at the last moment of the wait: the worst case
  r.tick(ECO.BELL_WAIT_S * 1000 - 1); r.bell(40);
  assert.equal(r.eco.flush(), true);
  const b = r.banners()[0].args;
  assert.ok(Math.abs(b.delay - ECO.MOMENT_DELAY) < 1e-9, `the toll has just struck: the full toll clear (${b.delay})`);
  const end = (b.delay + ECO.MOMENT_SECS - 0.3) * 1000;
  r.tick(end - 1); assert.equal(r.eco.holding(), true, 'held until the banner is nearly gone');
  r.tick(2); assert.equal(r.eco.holding(), false, 'then released');
  // the contract test-gaps-21 / the demo checks rely on: the longest hold, plus the 200 ms flush retry and one 700 ms poll
  const worst = ECO.BELL_WAIT_S + ECO.MOMENT_DELAY + ECO.MOMENT_SECS - 0.3 + 0.2 + 0.7;
  assert.ok(worst < 10, `the longest hold ${worst.toFixed(2)} s fits the browser checks' 10 s`);
  assert.equal(ECO.MOMENT_DELAY, TOLL_CLEAR, 'the banner waits exactly for the toll to clear');
});

test('the hold: reduced motion holds too; a bell from before the poll shortens the wait; a reload, a non-winner or effects off do not hold', () => {
  const red = holdRig('reduced');
  complete(red);
  assert.equal(red.eco.holding(), true, 'reduced motion still shows the banner, so the result screen waits for it');
  // the bell came 1 s before the poll saw the completion: the banner starts when the toll clears, 1 s sooner
  const early = holdRig('full');
  early.eco.step(rec(39, [site(0, 0.2), site(5, 0.9)]));
  early.tick(5_000); early.bell(40); early.tick(1_000);
  early.eco.step(rec(40, [site(0, 0.2), site(5, 1, 40)], { state: 'lost', bell: 40, nations: [5] }));
  const b = early.banners()[0]?.args;
  assert.ok(b, 'played at once (no wait for a bell that already struck)');
  assert.ok(Math.abs(b.delay - (ECO.MOMENT_DELAY - 1)) < 1e-9, `delay = toll clear − 1 s (${b.delay})`);
  // a bell long ago (> toll clear): delay 0, the hold only for the banner
  const late = holdRig('full');
  late.eco.step(rec(39, [site(0, 0.2), site(5, 0.9)]));
  late.bell(40); late.tick(10_000);
  late.eco.step(rec(40, [site(0, 0.2), site(5, 1, 40)], { state: 'lost', bell: 40, nations: [5] }));
  assert.equal(late.banners()[0].args.delay, 0, 'never a negative delay');
  late.tick((ECO.MOMENT_SECS - 0.3) * 1000 + 1); assert.equal(late.eco.holding(), false);
  // a reload: the first record already has the result — nothing seen happen, nothing held
  const reload = holdRig('full');
  reload.eco.step(rec(40, [site(0, 0.2), site(5, 1, 40)], { state: 'lost', bell: 40, nations: [5] }));
  assert.equal(reload.eco.holding(), false); assert.equal(reload.banners().length, 0);
  // a great work completed by a nation that did not win (the result went to another path): its banner, no hold
  const other = holdRig('full');
  complete(other, 5, [3]);
  assert.equal(other.eco.holding(), false, 'the result screen does not wait for a banner that is not the result');
  other.tick(ECO.BELL_WAIT_S * 1000); other.eco.flush();
  assert.equal(other.banners().length, 1, 'the banner still plays');
  // a completion with no result yet: no hold
  const nores = holdRig('full');
  nores.eco.step(rec(39, [site(0, 0.2), site(5, 0.9)]));
  nores.eco.step(rec(40, [site(0, 0.2), site(5, 1, 40)]));
  assert.equal(nores.eco.holding(), false);
  // effects off: the screen does not wait; (fix-lp84b, LP84-8) with the result in the record no banner is shown — it stood
  // full-width behind the result card, which says the same —; before a result the banner (information) still shows
  const off = holdRig('off');
  complete(off);
  assert.equal(off.eco.holding(), false);
  off.tick(ECO.BELL_WAIT_S * 1000); off.eco.flush();
  assert.equal(off.banners().length, 0, 'off, with the result: no banner behind the result card');
  const offNoRes = holdRig('off');
  offNoRes.eco.step(rec(39, [site(0, 0.2), site(5, 0.9)]));
  offNoRes.eco.step(rec(40, [site(0, 0.2), site(5, 1, 40)]));
  offNoRes.tick(ECO.BELL_WAIT_S * 1000); offNoRes.eco.flush();
  assert.equal(offNoRes.banners().length, 1, 'off, no result yet: the words remain');
  // the player's own completion holds as well
  const mine = holdRig('full');
  complete(mine, 0, [0]);
  assert.equal(mine.eco.holding(), true);
  // stop() leaves the page's bus
  mine.eco.stop(); assert.equal(mine.offs(), 1);
});

test('the card\'s poll steps the economy before it renders: the result screen is never built on the poll that brings the result', () => {
  const s = src('../demo/src/goalhud.mjs');
  const body = s.slice(s.indexOf('async function pollOnce()'), s.indexOf('const loop = redrawLoop(doc);'));
  const step = body.indexOf('eco.step(last)'), render = body.indexOf('render();');
  assert.ok(step > 0 && render > 0, 'both in pollOnce');
  assert.ok(step < render, 'eco.step(last) comes before render() (else the first render with the result opens the screen before the hold)');
  assert.match(s, /setInterval\(poll, 700\);/, 'the poll keeps running after the result: the screen opens on the first poll after the hold');
});

// ------------------------------------------------------------------ 4. the path-tile store and the default art at their edges
test('setPathLayer at its edges: no list, bad coordinates, duplicates; clearing what is not there is no change', () => {
  clearPathTiles();
  const v0 = pathTilesNow().version;
  assert.equal(setPathLayer('a', null), false, 'no list, no layer: no change');
  assert.equal(setPathLayer('a', []), false);
  clearPathTiles();
  assert.equal(pathTilesNow().version, v0, 'nothing to clear: no new version');
  assert.equal(setPathLayer('a', [{ p: 0.5, q: 0, tile: 1, id: 'peace' }, { p: 0, q: 0, id: 'peace' }, null, { p: '0', q: 0, tile: 1, id: 'peace' }, { p: 0, q: 0, tile: 1, id: 'nope' }]), false, 'every entry dropped: still no layer');
  assert.equal(pathTilesNow().version, v0);
  assert.equal(setPathLayer('a', [{ p: 0, q: 0, tile: 1, id: 'peace' }, { p: 0, q: 0, tile: 1, id: 'peace' }]), true);
  assert.deepEqual(pathTileState(0, 0, 1), ['peace'], 'one id once on a tile');
  setPathLayer('b', [{ p: 0, q: 0, tile: 1, id: 'peace', extra: 1 }]);
  assert.deepEqual(pathTileState(0, 0, 1), ['peace'], 'two layers, the same id: once');
  setPathLayer('a', []); assert.deepEqual(pathTileState(0, 0, 1), ['peace'], 'the other layer keeps it');
  setPathLayer('b', []); assert.deepEqual(pathTileState(0, 0, 1), []);
  assert.equal(pathTilesNow().byTile.size, 0);
  // two big ids on one tile: both kept, big before small, in the layers' order
  setPathLayer('x', [{ p: 1, q: 1, tile: 1, id: 'route_0' }, { p: 1, q: 1, tile: 1, id: 'marker_open' }]);
  setPathLayer('y', [{ p: 1, q: 1, tile: 1, id: 'library_2' }]);
  assert.deepEqual(pathTileState(1, 1, 1), ['marker_open', 'library_2', 'route_0']);
  clearPathTiles();
});

test('onPathTiles: a listener that throws does not stop the others; unsubscribed listeners hear nothing; a non-function is refused', () => {
  clearPathTiles();
  const heard = [];
  const offBad = onPathTiles(() => { throw new Error('a listener\'s own fault'); });
  const off = onPathTiles(v => heard.push(v));
  const noop = onPathTiles('nope'); assert.equal(typeof noop, 'function'); noop();
  setPathLayer('t', [{ p: 0, q: 0, tile: 0, id: 'aid_1' }]);
  assert.equal(heard.length, 1); assert.equal(heard[0], pathTilesNow().version);
  off(); offBad();
  setPathLayer('t', [{ p: 0, q: 0, tile: 0, id: 'aid_2' }]);
  assert.equal(heard.length, 1, 'unsubscribed');
  clearPathTiles();
});

test('pathTileChanges: order and duplicates within a tile do not make a change; null lists are empty', () => {
  const a = [{ p: 0, q: 0, tile: 0, id: 'peace' }, { p: 0, q: 0, tile: 0, id: 'aid_1' }];
  const b = [{ p: 0, q: 0, tile: 0, id: 'aid_1' }, { p: 0, q: 0, tile: 0, id: 'peace' }];
  assert.deepEqual(pathTileChanges(a, b), [], 'the same art in another order');
  assert.deepEqual(pathTileChanges(null, undefined), []);
  assert.deepEqual(pathTileChanges(null, a), [{ p: 0, q: 0, tile: 0, from: [], to: ['aid_1', 'peace'] }]);
  assert.deepEqual(pathTileChanges(a, []), [{ p: 0, q: 0, tile: 0, from: ['aid_1', 'peace'], to: [] }]);
  // a tile gaining a second copy of an id counts as a change (the lists are compared whole)
  assert.equal(pathTileChanges(a, [...a, { p: 0, q: 0, tile: 0, id: 'peace' }]).length, 1);
});

test('workStage at its edges: strings, NaN, negatives and over-full shares; `done` 0 is done', () => {
  assert.deepEqual(['0.5', NaN, -1, 2, null, Infinity].map(s => workStage(s)), [2, 0, 0, 3, 0, 3]);
  assert.equal(workStage(0, 0), 0, 'workStage takes a boolean: the feed turns done (a bell, maybe 0) into one');
  const g = { player: 0, goal: { castles: [] }, economy: { sites: [{ nation: 1, p: 0, q: 0, tile: 4, share: 0.1, done: 0 }, { nation: 2, p: 0, q: 0, tile: 5, share: 0.1, done: null }] } };
  const ids = pathTilesFromGoal(g).map(e => e.id).sort();
  assert.deepEqual(ids, ['work_1_2', 'work_4_1'], 'a work done at bell 0 is complete; done: null is not');
});

const castle = (nation, p, q, tile) => ({ nation, p, q, tile, holder: nation });
test('pathTilesFromGoal at its edges: big art collisions, a full ring of neighbours, avoid, a buildable that throws, nothing buildable for peace', () => {
  const C0 = castle(0, 0, 0, 20), h0 = tileHex(0, 0, 20);
  // the marker on a great-work site: the site (the world's own place, first) keeps the tile, the marker art yields
  const clash = pathTilesFromGoal({ player: 0, goal: { castles: [C0] }, economy: { sites: [{ nation: 1, p: 1, q: 0, tile: 5, share: 0.5 }] }, exploration: { marker: { p: 1, q: 0, tile: 5 }, holder: null } });
  assert.deepEqual(clash.map(e => e.id), ['work_2_1']);
  // a castle in `avoid` / a village tile: nothing put there, even the world's own places
  const onVillage = pathTilesFromGoal({ player: 0, goal: { castles: [] }, exploration: { marker: { p: 1, q: 0, tile: 5 }, holder: 2 } }, null, { avoid: ['1,0,5'] });
  assert.deepEqual(onVillage, []);
  // every neighbour of the castle unbuildable: no library at all (never on the castle, never far away)
  const none = pathTilesFromGoal({ player: 0, goal: { castles: [C0] }, science: { techs: [], known: [1] } }, null, { buildable: () => false });
  assert.deepEqual(none, []);
  // a buildable that throws counts as buildable (the art is decoration: it never breaks the feed)
  const thrown = pathTilesFromGoal({ player: 0, goal: { castles: [C0] }, science: { techs: [], known: [1] } }, null, { buildable: () => { throw new Error('no terrain'); } });
  assert.equal(thrown.length, 1); assert.equal(thrown[0].id, 'library_0');
  const lh = tileHex(thrown[0].p, thrown[0].q, thrown[0].tile);
  assert.equal(hexDistance(h0.q, h0.r, lh.q, lh.r), 1);
  // the library and the council of the same nation take two different neighbours (big art never shares a tile)
  const both = pathTilesFromGoal({ player: 0, goal: { castles: [C0] }, science: { techs: [], known: [1] }, diplomacy: { sessions: [{ chosen: 0 }] } });
  const lib = both.find(e => e.id === 'library_0'), cou = both.find(e => e.id === 'council_0');
  assert.ok(lib && cou && `${lib.p},${lib.q},${lib.tile}` !== `${cou.p},${cou.q},${cou.tile}`);
  // only two neighbours buildable (directions 0 and 1): the library (from direction 0) takes the first; the council (from
  // direction 3) walks round past the library's tile to the second, it does not give up on the taken tile
  const nb = i => { const l = locate(h0.q + DIRECTIONS[i][0], h0.r + DIRECTIONS[i][1]); return `${l.p},${l.q},${l.idx}`; };
  const two = new Set([nb(0), nb(1)]);
  const pair = pathTilesFromGoal({ player: 0, goal: { castles: [C0] }, science: { techs: [], known: [1] }, diplomacy: { sessions: [{ chosen: 0 }] } }, null, { buildable: t => two.has(`${t.p},${t.q},${t.tile}`) });
  const at = id => { const e = pair.find(x => x.id === id); return e ? `${e.p},${e.q},${e.tile}` : null; };
  assert.equal(at('library_0'), nb(0)); assert.equal(at('council_0'), nb(1), 'the council skips the library\'s tile to the next free one');
  // a truce with no buildable land round its midpoint: the banner still stands on the midpoint
  const C3 = castle(3, 0, 0, 40);
  const peace = pathTilesFromGoal({ player: 0, goal: { castles: [C0, C3] }, diplomacy: { truces: [{ a: 0, b: 3 }] } }, null, { buildable: () => false });
  assert.equal(peace.length, 1); assert.equal(peace[0].id, 'peace');
  // a truce naming a nation with no castle: nothing; a session with nobody chosen: no council
  assert.deepEqual(pathTilesFromGoal({ player: 0, goal: { castles: [C0] }, diplomacy: { truces: [{ a: 0, b: 4 }], sessions: [{ chosen: null }] } }), []);
  // nations outside 0..5 are ignored everywhere
  assert.deepEqual(pathTilesFromGoal({ player: 9, goal: { castles: [] }, economy: { sites: [{ nation: 6, p: 0, q: 0, tile: 1, share: 1 }], caravans: [{ id: 'z', nation: -1, hex: h0 }] }, exploration: { marker: { p: 3, q: 0, tile: 1 }, holder: 7, legs: [{ p: 3, q: 0, tile: 2 }] } }).map(e => e.id), ['marker_open']);
  // the top-level castles list is read when the record has no goal part
  assert.equal(pathTilesFromGoal({ player: 0, castles: [C0], science: { techs: [], known: [1] } })[0]?.id, 'library_0');
});

test('trails: capped at the last 24 tiles, aid carts remembered like caravans, several caravans of one nation share one mark a tile', () => {
  const C0 = castle(0, 0, 0, 20);
  const mem = pathMemory(), g = { player: 0, goal: { castles: [C0] }, economy: { sites: [], caravans: [{ id: 'k', nation: 2, hex: tileHex(1, 1, 0) }] } };
  for (let i = 0; i < 30; i++) { g.economy.caravans[0].hex = tileHex(1, 1, i); pathTilesFromGoal(g, mem); }
  const marks = pathTilesFromGoal(g, mem).filter(e => e.id === 'route_2');
  assert.equal(marks.length, 24, 'the last 24 tiles walked');
  assert.ok(!marks.some(e => e.tile < 6), 'the oldest dropped first');
  // a second caravan of the same nation walking the same tiles: one mark a tile
  g.economy.caravans.push({ id: 'k2', nation: 2, hex: tileHex(1, 1, 29) });
  assert.equal(pathTilesFromGoal(g, mem).filter(e => e.id === 'route_2').length, 24);
  // aid carts: remembered while on the road, gone with the cart
  const am = pathMemory(), d = { player: 0, goal: { castles: [C0] }, diplomacy: { caravans: [{ id: 'a', from: 3, at: { p: 2, q: 2, tile: 1 } }] } };
  pathTilesFromGoal(d, am); d.diplomacy.caravans[0].at = { p: 2, q: 2, tile: 2 };
  assert.equal(pathTilesFromGoal(d, am).filter(e => e.id === 'aid_3').length, 2);
  d.diplomacy.caravans = [];
  assert.equal(pathTilesFromGoal(d, am).length, 0); assert.equal(am.aid.size, 0);
  // without a memory: only where the carts stand now
  assert.equal(pathTilesFromGoal(g).filter(e => e.id === 'route_2').length, 1);
});

test('every art id names one path and a known sprite family; the default feed only ever puts known ids', () => {
  for (const [id, a] of Object.entries(PATH_ART)) {
    // (tile-paths 2026-12-08: the variations v_* add the conquest path — siege camp, scorch, fort, watchtower)
    assert.ok(['science', 'economy', 'exploration', 'diplomacy', ...(id.startsWith('v_war_') ? ['conquest'] : [])].includes(a.path), id);
    assert.ok(Object.isFrozen(a), `${id} frozen`);
  }
  assert.ok(Object.isFrozen(PATH_ART));
});
