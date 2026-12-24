// econ-levers (owner r0ze 2026-12-08 06:20, Q-FRWP-1 (b) only): PLAYER-ONLY levers for the economy (great work) path,
// measured before any ships (screens/demoeconomy.mjs LEVERS; goal-playtest --levers; the page's ?econ-lever=). Every lever
// is OFF by default; each applies to the player's nation only; the AI nations' caravans are judged as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../screens/demoeconomy.mjs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { TEXT, economyModel, economyRows, cardModel, cardHtml } from '../demo/src/goalhud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const path = n => Array.from({ length: n }, (_, i) => ({ q: i, r: 0 }));
const world = (levers, player = 1) => {
  const st = E.createEconomy({ ...E.DEMO_ECONOMY, ...(levers ? { levers } : {}) }, []);
  st.start = 0;
  if (st.levers) st.levers.player = player;
  return st;
};
const go = (st, nation, n = 13) => E.send(st, { nation, from: { p: 0, q: 0, tile: 0 }, path: path(n), stores: [999, 999, 999], bell: 0 });

test('pure state: no levers unless asked, the record carries none, DEMO_ECONOMY has no lever (the live worlds add PLAYER_LEVERS)', () => {
  const st = world(null);
  assert.equal(st.levers, null);
  assert.deepEqual(E.rulesFor(st, 1), st.rules);
  assert.equal('levers' in E.recordOf(st, 1, 0), false);
  assert.equal('levers' in st.rules, false);
  // (the default rules are the page's: no lever number leaked into DEMO_ECONOMY)
  assert.deepEqual(Object.keys(E.DEMO_ECONOMY).sort(), ['aiMinLoad', 'aiShareBps', 'capacity', 'cost', 'lootBps', 'maxOnRoad', 'quarries', 'raidEvery', 'raidFrom', 'raidMinTroops', 'raidTroops', 'reach', 'speed'].sort());
  // the demo page turns the economy on with the world's own levers (PLAYER_LEVERS) unless ?econ-lever= asks for a measurement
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
  // (online-match: in an online match every person's caravans get the levers — demoeconomy.mjs leverFor `people`; solo: the player's)
  assert.match(lw, /!\(\(H === ME \|\| humans\.has\(H\.faction\)\) && E\.escorted\(ECO, H\.faction, h\.troops\)\)/);
  assert.match(lw, /turns: E\.walkTurns\(E\.rulesFor\(ECO, H\.faction\), r\.length\)/);
});

// ---- econ-escort (owner r0ze 2026-12-08 09:30, Q-EL-1/2): escort:200 ON for the player, said on the goal card
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation, economy = true) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, science: true, economy });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, turn: () => { c.move(12_000); live.clock(); } };
}

test('econ-escort: every live world gives the player escort:200 (none with levers none); fast / share / haul stay off', async () => {
  assert.deepEqual([...E.PLAYER_LEVERS], ['escort:200']);
  assert.ok(Object.isFrozen(E.PLAYER_LEVERS));
  const { live } = await joined(1);
  const e = live.goal().economy;
  assert.deepEqual(e.levers, ['escort']);
  assert.equal(e.escort, 200);
  // the player's rules are the page's: no fast / haul / share
  assert.deepEqual([e.rules.speed, e.rules.capacity, e.rules.maxOnRoad], [E.DEMO_ECONOMY.speed, E.DEMO_ECONOMY.capacity, E.DEMO_ECONOMY.maxOnRoad]);
  const off = (await joined(1, { levers: ['none'] })).live.goal().economy;
  assert.equal('levers' in off, false); assert.equal('escort' in off, false);
  const lw = src('../screens/liveworld.mjs');
  assert.match(lw, /createEcon\(\{ \.\.\.E\.DEMO_ECONOMY, levers: E\.PLAYER_LEVERS, \.\.\.\(typeof economy === 'object' \? economy : \{\}\) \}\)/);
});

test('econ-escort: the AI still ambushes the player\'s road at half done, but its 150-troop hosts neither block it nor make it risky', async () => {
  const { live, turn } = await joined(1);
  assert.equal(live.testPlay.economyShare(0.55).ok, true);
  let n = 0;
  while (!live.economyLog().some(x => x.kind === 'ambush' && x.ok) && n++ < 15) turn();
  const am = live.economyLog().find(x => x.kind === 'ambush' && x.ok);
  assert.ok(am && am.troops < 200, JSON.stringify(am));
  for (let i = 0; i < 14; i++) {
    turn();
    const road = live.goal().economy.roads.find(r => r.own);
    assert.deepEqual(road.blocked.filter(h => h.troops < 200), [], JSON.stringify(road));
    assert.deepEqual((road.risk ?? []).filter(h => h.troops < 200), [], JSON.stringify(road));
  }
  assert.doesNotMatch(economyRows(economyModel(live.goal()), TEXT.en), /data-dg-blocked=/);
});

test('econ-escort: the goal card says it once, under the raid rule, EN and JA (the owner\'s words); not without the lever', async () => {
  assert.equal(TEXT.en.ecoEscortRule(200), "Caravans travel escorted: armies under 200 can't stop them");
  assert.equal(TEXT.ja.ecoEscortRule(200), '隊商は護衛付き：200未満の軍は止められない');
  const { live } = await joined(2);
  const g = live.goal();
  assert.equal(economyModel(g).escort, 200);
  for (const lang of ['en', 'ja']) {
    const html = cardHtml(cardModel(g), TEXT[lang]);
    const at = html.indexOf('data-dg-escort="200"');
    assert.ok(at > html.indexOf(TEXT[lang].ecoRaidRule.slice(0, 12)), `${lang}: after the raid rule`);
    assert.equal(html.split('data-dg-escort=').length, 2, `${lang}: once`);
    assert.ok(html.includes(TEXT[lang].ecoEscortRule(200).replace("'", '&#39;')), lang);
  }
  const off = (await joined(2, { levers: ['none'] })).live.goal();
  assert.equal(economyModel(off).escort, null);
  assert.doesNotMatch(cardHtml(cardModel(off), TEXT.en), /data-dg-escort=/);
});
