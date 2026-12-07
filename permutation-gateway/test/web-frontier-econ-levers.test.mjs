// econ-levers (owner r0ze 2026-12-08 06:20, Q-FRWP-1 (b) only): PLAYER-ONLY levers for the economy (great work) path,
// measured before any ships (screens/demoeconomy.mjs LEVERS; goal-playtest --levers; the page's ?econ-lever=). Every lever
// is OFF by default; each applies to the player's nation only; the AI nations' caravans are judged as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../screens/demoeconomy.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const path = n => Array.from({ length: n }, (_, i) => ({ q: i, r: 0 }));
const world = (levers, player = 1) => {
  const st = E.createEconomy({ ...E.DEMO_ECONOMY, ...(levers ? { levers } : {}) }, []);
  st.start = 0;
  if (st.levers) st.levers.player = player;
  return st;
};
const go = (st, nation, n = 13) => E.send(st, { nation, from: { p: 0, q: 0, tile: 0 }, path: path(n), stores: [999, 999, 999], bell: 0 });

test('off by default: the page and every test world have no levers, the record carries none, the numbers are unchanged', () => {
  const st = world(null);
  assert.equal(st.levers, null);
  assert.deepEqual(E.rulesFor(st, 1), st.rules);
  assert.equal('levers' in E.recordOf(st, 1, 0), false);
  assert.equal('levers' in st.rules, false);
  // (the default rules are the page's: no lever number leaked into DEMO_ECONOMY)
  assert.deepEqual(Object.keys(E.DEMO_ECONOMY).sort(), ['aiMinLoad', 'aiShareBps', 'capacity', 'cost', 'lootBps', 'maxOnRoad', 'quarries', 'raidEvery', 'raidFrom', 'raidMinTroops', 'raidTroops', 'reach', 'speed'].sort());
  // the demo page turns the economy on plainly unless ?econ-lever= asks for a measurement
  const boot = src('../demo/src/boot.mjs');
  assert.match(boot, /const ECON_OPT = ECON_LEVERS \? \{ economy: \{ levers: ECON_LEVERS \} \} : \{\};/);
  assert.match(boot, /landMs: DEMO\.landMs, \.\.\.ECON_OPT \}\);/);
});

test('leversOf: names, name:N, unknown names dropped; the player is set later (on join)', () => {
  assert.deepEqual(E.leversOf('fast,share'), { player: null, on: { fast: { speed: 6 }, share: { bps: 12_500 } } });
  assert.deepEqual(E.leversOf(['escort:200', 'nope', 'haul:300']).on, { escort: { minTroops: 200 }, haul: { capacity: 300, maxOnRoad: 3 } });
  assert.deepEqual(E.leversOf(['escort']).on.escort, { minTroops: null });
});

test('fast and haul: the player\'s caravans only — speed, capacity and road slots', () => {
  const st = world(['fast', 'haul']);
  const mine = go(st, 1), theirs = go(st, 2);
  assert.equal(mine.caravan.arrive, 2);       // 12 steps at 6 a turn
  assert.equal(theirs.caravan.arrive, 4);     // 12 steps at 3 a turn
  assert.equal(mine.cargo.reduce((a, k) => a + k, 0), 360);
  assert.equal(theirs.cargo.reduce((a, k) => a + k, 0), 240);
  assert.equal(go(st, 1).ok, true); assert.equal(go(st, 1).ok, true); assert.equal(go(st, 1).code, 'OnRoad');   // 3 slots
  assert.equal(go(st, 2).ok, true); assert.equal(go(st, 2).code, 'OnRoad');                                    // 2 slots
  assert.equal(E.indexAt(st, mine.caravan, 1), 6);
  assert.equal(E.indexAt(st, theirs.caravan, 1), 3);
  const rec = E.recordOf(st, 1, 0);
  assert.deepEqual(rec.levers, ['fast', 'haul']);
  assert.equal(rec.rules.capacity, 360); assert.equal(rec.rules.speed, 6); assert.equal(rec.rules.maxOnRoad, 3);
});

test('escort: a rival host takes no player caravan (escort:N — only hosts under N); AI caravans are raided as before', () => {
  const raider = () => [{ nation: 3, troops: 150, host: 'h' }];
  for (const [levers, taken] of [[['escort'], false], [['escort:200'], false], [['escort:100'], true], [null, true]]) {
    const st = world(levers);
    const mine = go(st, 1, 4), theirs = go(st, 2, 4);
    E.step(st, 1, raider);
    assert.equal(mine.caravan.state === 'taken', taken, JSON.stringify(levers));
    assert.equal(theirs.caravan.state, 'taken');
    assert.equal(E.escorted(st, 2, 150), false);
  }
});

test('share: the player\'s cargo counts bps/10,000 toward its work, loads only what it still lacks; AI cargo counts 1:1', () => {
  const st = world(['share']);
  const mine = go(st, 1, 2), theirs = go(st, 2, 2);
  E.step(st, 1, () => []);
  const sum = a => a.reduce((x, y) => x + y, 0);
  assert.equal(sum(st.nations[1].delivered), sum(mine.cargo.map(k => Math.floor((k * 12_500) / 10_000))));
  assert.equal(sum(st.nations[2].delivered), sum(theirs.cargo));
  // the last caravans: the player never hauls more than its work needs after the bonus
  while (st.nations[1].doneAt === null) { const r = go(st, 1, 2); assert.equal(r.ok, true); E.step(st, st.seq + 1, () => []); }
  const hauled = sum(st.caravans.filter(c => c.nation === 1).map(c => sum(c.cargo)));
  assert.ok(hauled < sum(E.DEMO_ECONOMY.cost) * 0.81, `hauled ${hauled}`);
  assert.deepEqual(st.nations[1].delivered, [...E.DEMO_ECONOMY.cost]);
});

test('liveworld: the player\'s nation gets the levers at the start; escort clears the player\'s blockade and risk only', () => {
  const lw = src('../screens/liveworld.mjs');
  assert.match(lw, /if \(ECO\.levers\) ECO\.levers\.player = GOAL\.player;/);
  assert.match(lw, /!\(H === ME && E\.escorted\(ECO, H\.faction, h\.troops\)\)/);
  assert.match(lw, /turns: E\.walkTurns\(E\.rulesFor\(ECO, H\.faction\), r\.length\)/);
});
