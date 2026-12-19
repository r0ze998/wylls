// test-gaps-21: the walletless demo's win paths (item ㉑ #375 science, #382 economy, #386 exploration) where the merged
// tests left the WORLD side unchecked. Each test below was proven red on a deliberate break that every key-free CI test
// on main left green (reports/test-gaps-21.md, evidence/test-gaps-21/breaks/):
//   E1 a raid's loot reaches the raider's village (verify-pr382 B2: only the pure lootOf was tested);
//   E2 a host on the march neither raids nor blocks a road (verify-pr382 B5: code reading only);
//   X1 the unexplored marker is never posted in a flag castle's province (verify-pr386 B11: no tested nation's best
//      candidate lay there — with the marker in the castles' ring every candidate does);
//   X2 the world's interruption: a rival's contest ends the player's hold, and the next holder's 65 turns count from
//      its own planting (verify-pr386 D-4: the scripted games never lost a claim, only the unit judge did);
//   W1 the world's "any one path wins" with a same-turn tie of two paths (Q-SCI-1 a: Cinder's great work and Ember's
//      castles at one bell, verify-pr382 §5) — the record, the result and the screen's words from three views;
//   S1 "first to 3 of the 4 era-1 techs" in a played world: the result's bell is the first bell any nation knew 3, its
//      nations exactly those, every learned tech era 1.
// Keyless createLive worlds only (the walletless demo's in-page world): nothing signs, no socket, no port.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as E from '../screens/demoeconomy.mjs';
import * as X from '../screens/demoexplore.mjs';
import * as WP from '../screens/demowin.mjs';
import * as S from '../screens/demoscience.mjs';
import { TEXT, resultWords, cardModel } from '../demo/src/goalhud.mjs';
import { CIV_NAMES } from '../../permutation-server/web/i18n.mjs';
import { game } from '../demo/goal-playtest.mjs';

const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation, opts = {}) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, ...opts });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, turn: () => { c.move(12_000); live.clock(); } };
}
const until = (turn, ok, max) => { for (let i = 0; i < max && !ok(); i++) turn(); return ok(); };

test('E1 a raid\'s loot reaches the raider\'s village: half the cargo, in the material it was, the turn it is taken', async () => {
  const { live, turn } = await joined(0, { economy: true });
  const fj = live.goal().economy.roads.find(r => r.nation === 5);
  assert.equal(live.testPlay.placeHost(fj.mid, 400).ok, true);
  let before = live.summary().me.stores, prevGain = null;
  const taken = () => live.economyLog().find(x => x.kind === 'taken' && x.nation === 5);
  for (let i = 0; i < 60 && !taken(); i++) {
    const s0 = live.summary().me.stores;
    turn();
    if (!taken()) prevGain = live.summary().me.stores.map((v, k) => v - s0[k]);
    before = s0;
  }
  const t = taken();
  assert.ok(t, 'a Fjordal caravan was taken by the player\'s host');
  assert.equal(t.mine, true);
  const loot = E.lootOf(E.DEMO_ECONOMY, t.cargo), after = live.summary().me.stores;
  assert.ok(loot.some(k => k > 0), JSON.stringify(t.cargo));
  E.MATERIALS.forEach((m, i) => {
    const gain = after[m.res] - before[m.res], usual = prevGain ? prevGain[m.res] : 0;
    // (the turn's own production is the previous turn's gain, give or take one unit of rounding)
    assert.ok(Math.abs(gain - usual - loot[i]) <= 2, `${m.key}: gained ${gain}, usual ${usual}, loot ${loot[i]} (cargo ${t.cargo})`);
  });
  assert.equal(loot.reduce((a, b) => a + b, 0), Math.floor(t.cargo.reduce((a, b) => a + b, 0) / 2), 'the raider keeps half');
});

test('E2 a host on the march neither raids nor blocks: a caravan walks past it while it is in transit, and the road shows no blockade', async () => {
  const { live, turn } = await joined(0, { economy: true });
  const fj = live.goal().economy.roads.find(r => r.nation === 5);
  const sent = () => live.economyLog().find(x => x.kind === 'send' && x.nation === 5);
  assert.ok(until(turn, sent, 80), 'Fjordal sends a caravan');
  const c = sent(), me = live.summary().me;
  // the host stands on the road's middle and departs home at once: it is on the march while the caravan passes
  const h = live.testPlay.placeHost(fj.mid, 400);
  assert.equal(h.ok, true);
  const m = live.testPlay.march(BigInt(h.host), { p: me.village[0], q: me.village[1], tile: me.tile });
  assert.equal(m.ok, true, JSON.stringify(m));
  assert.ok(m.arrive > c.arrive, `the march lands (${m.arrive}) after the caravan arrives (${c.arrive})`);
  const fate = () => live.economyLog().find(x => x.caravan === c.caravan && x.kind !== 'send');
  for (let i = 0; i < 12 && !fate(); i++) {
    turn();
    const road = live.goal().economy.roads.find(r => r.nation === 5);
    if (live.summary().turn <= m.arrive) assert.deepEqual(road.blocked, [], `turn ${live.summary().turn}: a host on the march is no blockade`);
  }
  assert.equal(fate()?.kind, 'delivered', JSON.stringify(fate()));
  assert.ok(!live.economyLog().some(x => x.kind === 'taken' && x.mine), 'the player\'s marching host took nothing');
});

test('X1 the unexplored marker is never posted in a flag castle\'s province (posted in the castles\' ring 1: no marker at all)', async () => {
  for (let nation = 0; nation < 6; nation++) {
    const { live } = await joined(nation, { exploration: { ring: 1 } });
    const g = live.goal();
    // (the six flag castles are in the six ring-1 provinces: every candidate there is in a castle's province)
    assert.equal(new Set(g.castles.map(c => `${c.p},${c.q}`)).size, 6);
    const m = g.exploration.marker;
    assert.ok(!m || !g.castles.some(c => c.p === m.p && c.q === m.q), `nation ${nation}: marker ${JSON.stringify(m)} in a castle province`);
    assert.equal(m, null, `nation ${nation}: ring 1 is all castle provinces`);
  }
  // the default ring 2 still posts one, out of every castle province, for every player
  for (let nation = 0; nation < 6; nation++) {
    const { live } = await joined(nation, { exploration: true });
    const g = live.goal(), m = g.exploration.marker;
    assert.ok(m && !g.castles.some(c => c.p === m.p && c.q === m.q), `nation ${nation}: ${JSON.stringify(m)}`);
  }
});

test('X2 interruption resets in the world: a contest ends the player\'s hold short of 65; the next holder founds exactly 65 turns after ITS planting', async () => {
  let L = null, held = [];
  // Borealis' explorer without reinforcements (verify-pr386 probe-reset): the contest breaks the hold
  const r = await game({ nation: 1, strategy: 'explore', turns: 220, science: true, economy: true, exploration: true, expOpts: { reinforce: 1e9 },
    onLook: (live, s) => { L = live; const x = s.goal?.exploration; if (x) held.push({ turn: s.turn, holder: x.holder, held: x.held, since: x.since }); } });
  const log = L.explorationLog().filter(x => ['planted', 'lost', 'founded'].includes(x.kind));
  const pl = log.find(x => x.kind === 'planted' && x.nation === 1), lost = log.find(x => x.kind === 'lost' && x.nation === 1);
  assert.ok(pl && lost && lost.bell > pl.bell, JSON.stringify(log));
  assert.equal(lost.held, lost.bell - pl.bell);
  assert.ok(lost.held < X.DEMO_EXPLORATION.holdBells, 'lost short of the hold');
  // the record the card reads: the player's count climbs from its planting, and is gone after the loss
  const mine = held.filter(x => x.holder === 1);
  assert.ok(mine.length > 10 && mine.every(x => x.since === pl.bell && x.held === x.turn - pl.bell), JSON.stringify(mine.slice(0, 3)));
  // (the card's record trails the judge by a turn or two: count by the planting, not by the turn read)
  assert.equal(log.filter(x => x.kind === 'planted' && x.nation === 1).length, 1, 'the player never planted again');
  assert.ok(held.filter(x => x.holder === 1).every(x => x.since === pl.bell), 'no hold of the player but the one it lost');
  // the next holder: founded exactly holdBells after its own planting — the count started again
  const f = log.find(x => x.kind === 'founded');
  const next = log.filter(x => x.kind === 'planted' && x.nation === f.nation && x.bell <= f.bell).at(-1);
  assert.ok(next.bell >= lost.bell, 'planted after the interruption');
  assert.equal(f.bell - next.bell, X.DEMO_EXPLORATION.holdBells);
  assert.ok(held.filter(x => x.holder === f.nation).every(x => x.since === next.bell && x.held === x.turn - next.bell), "the next holder counts from its own planting");
  // and that is the game's result: lost, by exploration, to that nation alone
  const g = L.goal();
  assert.equal(r.result, 'lost'); assert.equal(r.paths, 'exploration');
  assert.equal(g.result.bell, f.bell);
  assert.deepEqual(g.result.paths, [{ path: 'exploration', nations: [f.nation] }]);
});

test('W1 any one path wins, ties count every path reached that turn: Cinder\'s great work and Ember\'s castles at one bell (from three views)', async () => {
  let L = null;
  // (econ-escort, owner Q-EL-1/2: with the player's escort:200 Cinder's work comes alone, earlier — the tie is the world
  //  without the lever)
  const r = await game({ nation: 2, strategy: 'economy', turns: 200, set: {}, science: true, economy: { levers: ['none'] }, onLook: live => { L = live; } });
  const g = L.goal(), res = g.result;
  assert.equal(r.result, 'won');
  assert.deepEqual(res.paths, [{ path: 'territory', nations: [4] }, { path: 'economy', nations: [2] }], 'both paths of that bell, in the registry\'s order');
  assert.deepEqual(res.nations, [2, 4]);
  assert.equal(res.state, 'won', 'a tie is the player\'s win');
  // every path's own first achievement: territory and economy at the result's bell, science not before it
  const eco = g.economy.reach, sci = g.science.reach;
  assert.deepEqual(eco, { bell: res.bell, nations: [2] });
  assert.ok(!sci || sci.bell > res.bell, JSON.stringify(sci));
  assert.deepEqual(WP.firstWin([{ path: 'territory', bell: res.bell, nations: [4] }, { path: 'economy', ...eco }, ...(sci ? [{ path: 'science', ...sci }] : [])]), { bell: res.bell, nations: [2, 4], paths: res.paths });
  // the result screen's words, EN + JA: the player names its own path; Ember (a winner too) its own; Aster both
  const m = cardModel(g), nm = n => CIV_NAMES[['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n]];
  assert.ok(m.need === 3 && m.hold === g.rules.holdBells);
  const view = (P, lang) => resultWords({ ...m, player: P, result: { ...res, state: res.nations.includes(P) ? 'won' : 'lost' } }, TEXT[lang]);
  // (fix-loop43, loop-play43 nit-1: Ember won the same turn by another path — it is named after the player's sentence)
  assert.deepEqual(view(2, 'en'), { paths: ['economy'], text: `${TEXT.en.wonEco} ${TEXT.en.alsoWon(nm(4), TEXT.en.pathName.territory)}`, line: 'Win path: Economy' });
  assert.deepEqual(view(2, 'ja'), { paths: ['economy'], text: `${TEXT.ja.wonEco} ${TEXT.ja.alsoWon(nm(4), TEXT.ja.pathName.territory)}`, line: '勝った道：経済' });
  assert.deepEqual(view(4, 'en').paths, ['territory']);
  assert.equal(view(4, 'en').line, 'Win path: Flag castles');
  assert.equal(view(4, 'ja').line, '勝った道：旗の城');
  const lost = view(0, 'en'), lostJa = view(0, 'ja');
  assert.deepEqual(lost.paths, ['territory', 'economy']);
  assert.equal(lost.line, 'Win path: Flag castles + Economy');
  assert.equal(lostJa.line, '勝った道：旗の城 + 経済');
  // (the nation names are the page's language's: CIV_NAMES, as the card says them)
  assert.equal(lost.text, `${TEXT.en.lostText(nm(4), m.need, m.hold)} ${TEXT.en.lostEco(nm(2))}`);
  assert.equal(lostJa.text, `${TEXT.ja.lostText(nm(4), m.need, m.hold)} ${TEXT.ja.lostEco(nm(2))}`);
  for (const w of [lost, lostJa, view(2, 'en'), view(4, 'ja')]) assert.ok(!/season|シーズン|\bAI\b/i.test(`${w.line} ${w.text}`), w.text);
});

test('S1 first to 3 of the 4 era-1 techs, in a played world: the result is the first bell any nation knew 3, its nations exactly those', async () => {
  let L = null;
  const r = await game({ nation: 0, strategy: 'idle', turns: 220, set: {}, science: true, onLook: live => { L = live; } });
  const g = L.goal(), res = g.result, log = L.scienceLog();
  assert.equal(r.result, 'lost'); assert.equal(r.paths, 'science');
  // every tech any nation learned is one of the demo's 4 era-1 techs
  const learned = log.filter(x => x.kind === 'settle' || (x.kind === 'pledge' && x.learned));
  assert.ok(learned.length >= 6, JSON.stringify(log.slice(-5)));
  const era1 = new Set(S.DEMO_TECHS.map(t => t.id));
  assert.equal(S.DEMO_TECHS.length, 4);
  assert.ok(learned.every(x => era1.has(x.tech)), 'era 1 only');
  // the bell each nation learned its 3rd tech: the result's nations are exactly those of the earliest such bell
  const third = new Map();
  for (let n = 0; n < 6; n++) {
    const at = learned.filter(x => x.nation === n).map(x => x.bell).sort((a, b) => a - b);
    if (at.length >= S.DEMO_SCIENCE.need) third.set(n, at[S.DEMO_SCIENCE.need - 1]);
  }
  const first = Math.min(...third.values());
  assert.deepEqual(res.nations, [...third].filter(([, b]) => b === first).map(([n]) => n).sort((a, b) => a - b), JSON.stringify([...third]));
  assert.deepEqual(res.paths, [{ path: 'science', nations: res.nations }]);
  assert.ok(res.nations.every(n => WP.favours(n, 'science')), 'the science nations');
  // (test-gaps-21 BREAK-1: the judge of bell b runs after the npc step of bell b+1, so it counted techs the AIs learned AT
  //  b+1 — the result was dated the bell before its third tech. Q-VP436-1 (b), owner 12-04: the judge compares learn
  //  bells — the result is the third tech's own bell)
  assert.equal(res.bell, first, `result ${res.bell}, third tech ${first}`);
  // the record the card reads at the result: the winners know 3 (not 4), nobody else 3 or more
  g.science.known.forEach((k, n) => assert.ok(res.nations.includes(n) ? k === S.DEMO_SCIENCE.need : k < S.DEMO_SCIENCE.need, `nation ${n} knows ${k}`));
});

// (was a todo — test-gaps-21 BREAK-1: goalJudge(b) counted techs pledged in the npc step of bell b+1, S.reachedOf ignored
//  learnedAt. Fixed by Q-VP436-1 (b), owner 12-04: the judge compares learn bells.)
test('S1b (BREAK-1) the science result is never dated before the bell its third tech was learned', async () => {
  let L = null;
  await game({ nation: 0, strategy: 'idle', turns: 220, set: {}, science: true, onLook: live => { L = live; } });
  const res = L.goal().result;
  const at = L.scienceLog().filter(x => x.kind === 'settle' || (x.kind === 'pledge' && x.learned));
  const third = n => at.filter(x => x.nation === n).map(x => x.bell).sort((a, b) => a - b)[S.DEMO_SCIENCE.need - 1];
  for (const n of res.nations) assert.ok(res.bell >= third(n), `nation ${n}: result at bell ${res.bell}, its third tech at bell ${third(n)}`);
});
