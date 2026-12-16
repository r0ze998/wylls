// Pot PR 3 (r0ze 2026-12-13 18:09, spec ch.3 「1×3設計」 + ch.6 Pot PR 3 row; Q-POT2-2 (a), Q-POT2-5 (a)): the persona AIs
// weigh the share (20 / 35 / 50) against winner-takes-all and the other seat's SHOWN fulfilment rate — offer, accept,
// keep / break. Pure rules (screens/demopersona.mjs shareOffer / acceptScore / breakPot / payChance / winChances) and the
// world (screens/personaworld.mjs): the Oathkeeper keeps, the Backstabber lures with 50 and breaks only in T41–59, nobody
// from T60, the same seed makes the same decisions.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as PE from '../screens/demopersona.mjs';
import * as PA from '../screens/demopact.mjs';

const TURN = 12;
/** A page-like war world on a hand-moved clock; `hooks`: the pacts' own (the personas' minds and weigh log). */
async function world({ nation = 1, seed = 3 } = {}) {
  let real = 1_000_000, hooks = null;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    seed, war: true, pacts: ctx => (hooks = attachPacts(ctx)) });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null)?.ok);
  return { live, hooks: () => hooks, toResult: (max = 90) => { for (let k = 0; k < max && !live.goal().result; k++) step(TURN * 1000); return live.goal(); } };
}
/** A board of threats with these fracs (and levels). */
const board = (fracs, levels = []) => fracs.map((frac, nation) => ({ nation, frac, level: levels[nation] ?? null, paths: [] }));
/** Seeded roll triples 0..100. */
const triples = (seed, k) => { const r = PE.seedRand(seed); return Array.from({ length: k }, () => [r(101), r(101), r(101)]); };

// ------------------------------------------------------------------ the pure rules
test('win chances and the pay chance (Q-POT2-2 (a)): shares pay only before T60, more when a nation is near a win', () => {
  const w = PE.winChances(board([0.9, 0.3, 0.3, 0.1, 0, 0]));
  assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.ok(w[0] > w[1] && w[1] === w[2] && w[2] > w[3] && w[3] > w[4] && w[4] === w[5] && w[5] > 0);
  const b = l => board([0.5, 0.2, 0.2, 0.2, 0.2, 0.2], [l]);
  assert.equal(PE.payChance(60, b('check')), 0, 'the last bell ends every share');
  assert.equal(PE.payChance(70, b('check')), 0);
  assert.ok(PE.payChance(40, b('check')) > PE.payChance(40, b('near')) && PE.payChance(40, b('near')) > PE.payChance(40, b('rising')) && PE.payChance(40, b('rising')) > PE.payChance(40, b(null)));
  assert.ok(PE.payChance(15, b('near')) < PE.payChance(30, b('near')), 'an alliance that runs out before T45 pays only if extended');
});

test('a share\'s value: a strong nation loses by promising, a weak one gains; a promise its maker means to break costs it nothing', () => {
  const pay = 0.3;
  assert.ok(PE.shareValue(50, { pSelf: 0.5, pOther: 0.1, keepOther: 0.9, keepSelf: 1, pay }) < PE.shareValue(20, { pSelf: 0.5, pOther: 0.1, keepOther: 0.9, keepSelf: 1, pay }));
  assert.ok(PE.shareValue(50, { pSelf: 0.1, pOther: 0.5, keepOther: 0.9, keepSelf: 1, pay }) > PE.shareValue(20, { pSelf: 0.1, pOther: 0.5, keepOther: 0.9, keepSelf: 1, pay }));
  assert.ok(PE.shareValue(50, { pSelf: 0.9, pOther: 0.05, keepOther: 0.5, keepSelf: 0, pay }) > 0, 'keep 0: no cost');
  assert.equal(PE.shareValue(50, { pSelf: 0.5, pOther: 0.5, pay: 0 }), 0, 'no pay chance, no value');
  assert.equal(PE.keepOf(null), PE.POT_MIND.unknownRate / 100);
  assert.equal(PE.keepOf(92), 0.92);
});

test('offer: the Backstabber lures with 50; the Oathkeeper and the Mediator offer the fair 35 most; the Expander and the Opportunist offer 20 more; deterministic', () => {
  const T = triples(11, 300), boards = [[0.3, 0.3, 0.3, 0.3, 0.3, 0.3], [0.8, 0.2, 0.4, 0.1, 0.3, 0.5], [0.2, 0.7, 0.3, 0.3, 0.1, 0.2]];
  const dist = id => {
    const c = { 20: 0, 35: 0, 50: 0 };
    T.forEach((rolls, i) => { const w = PE.winChances(board(boards[i % 3])); c[PE.shareOffer(id, { pSelf: w[0], pTo: w[1 + (i % 5)], rateTo: 60 + (i % 35), pay: 0.12 + (i % 4) * 0.1, rolls }).share]++; });
    return c;
  };
  const d = Object.fromEntries(PE.PERSONA_IDS.map(id => [id, dist(id)]));
  assert.ok(d.backstabber[50] >= 0.8 * 300, `backstabber 50: ${JSON.stringify(d.backstabber)}`);
  for (const id of ['oathkeeper', 'mediator']) assert.ok(d[id][35] > d[id][20] && d[id][35] > d[id][50], `${id}: ${JSON.stringify(d[id])}`);
  for (const id of ['expander', 'opportunist']) assert.ok(d[id][20] > d.oathkeeper[20] && d[id][20] > d.mediator[20], `${id}: ${JSON.stringify(d[id])}`);
  for (const id of PE.PERSONA_IDS) assert.ok(Object.values(d[id]).filter(x => x > 0).length >= 2, `${id} varies: ${JSON.stringify(d[id])}`);
  // the board moves it: the Oathkeeper (keep 1) far ahead promises less than far behind, the same rolls
  const ahead = T.filter(r => PE.shareOffer('oathkeeper', { pSelf: 0.8, pTo: 0.04, rateTo: 90, pay: 0.55, rolls: r }).share === 50).length;
  const behind = T.filter(r => PE.shareOffer('oathkeeper', { pSelf: 0.04, pTo: 0.8, rateTo: 90, pay: 0.55, rolls: r }).share === 50).length;
  assert.ok(ahead < behind, `ahead ${ahead} < behind ${behind}`);
  assert.deepEqual(PE.shareOffer('avenger', { pSelf: 0.2, pTo: 0.3, rateTo: 77, pay: 0.3, rolls: [12, 80, 44] }), PE.shareOffer('avenger', { pSelf: 0.2, pTo: 0.3, rateTo: 77, pay: 0.3, rolls: [12, 80, 44] }));
  assert.deepEqual(PE.shareOffer('nobody', {}), { share: 35, u: [0, 0, 0] });
});

test('accept: the proposer\'s shown rate counts (a record-minded Oathkeeper most); a share is worth more from a strong, reliable proposer', () => {
  const base = { kind: 'ally', opinion: 0, roll: 0, from: 1, T: 40, share: 35 };
  for (const id of PE.PERSONA_IDS) assert.ok(PE.acceptScore(id, { ...base, rate: 95 }) >= PE.acceptScore(id, { ...base, rate: 45 }), id);
  const gap = id => PE.acceptScore(id, { ...base, rate: 95 }) - PE.acceptScore(id, { ...base, rate: 45 });
  assert.ok(gap('oathkeeper') > gap('backstabber') && gap('oathkeeper') > gap('opportunist'), `${gap('oathkeeper')} / ${gap('backstabber')} / ${gap('opportunist')}`);
  // a 50 % share from a strong partner (pFrom high) with a pay chance beats the same from a weak one
  const s = (pFrom, rate) => PE.acceptScore('opportunist', { ...base, share: 50, rate, pSelf: 0.1, pFrom, pay: 0.55 });
  assert.ok(s(0.7, 90) > s(0.05, 90));
  assert.ok(s(0.7, 90) > s(0.7, 45), 'a promise from a 45 % record is worth less');
  // the Oathkeeper far ahead (it pays what it promises): a 50 % share costs it
  assert.ok(PE.acceptScore('oathkeeper', { ...base, share: 50, rate: 90, pSelf: 0.8, pFrom: 0.04, pay: 0.55 }) < PE.acceptScore('oathkeeper', { ...base, share: 50, rate: 90, pSelf: 0.04, pFrom: 0.8, pay: 0.55 }));
});

test('keep / break: the pot term (saved − lost) and the shown-rate cost; the Oathkeeper never breaks; the Backstabber only in T41–59; nobody from T60', () => {
  const past = { rate: 70, matches: 20 };
  assert.ok(PE.rateDrop(past, { fulfilled: 2, broke: 0 }) > 0);
  assert.equal(PE.rateDrop({ rate: null, matches: 0 }, { fulfilled: 0, broke: 0 }), 0, 'no rate shown, nothing to lose');
  const o = { pct: 50, pSelf: 0.6, pPartner: 0.1, ratePartner: 80, pay: 0.55, drop: 1, T: 45 };
  for (const id of PE.PERSONA_IDS) {
    const b = PE.breakPot(id, o);
    assert.ok(b.saved > b.lost && b.rep > 0, id);
  }
  assert.ok(PE.breakPot('oathkeeper', o).pot <= 0, 'the Oathkeeper values keeping (breakX 0)');
  assert.ok(PE.breakPot('backstabber', o).pot > PE.breakPot('mediator', o).pot, 'the Backstabber cares least for its record');
  assert.ok(PE.breakPot('backstabber', { ...o, pSelf: 0.1, pPartner: 0.6 }).pot < PE.breakPot('backstabber', o).pot, 'breaking with a likely winner loses its promise to me');
  assert.ok(PE.breakPot('opportunist', { ...o, T: 42 }).rep > PE.breakPot('opportunist', { ...o, T: 58 }).rep, 'the rate matters more with more turns left');
  assert.equal(PE.breakPot('backstabber', { ...o, pay: PE.payChance(60, board([1, 0, 0, 0, 0, 0], ['check'])) }).saved, 0, 'from T60 no share is left');
  // the windows stay: even a huge pot term
  for (let T = 0; T < 80; T++) assert.equal(PE.wantsBetray('oathkeeper', { T, U: PE.betrayalU({ gain: 1, thin: 1, opinion: -100, bias: PE.PERSONA.oathkeeper.betrayBias, pot: 500 }) }), false);
  const bs = T => PE.wantsBetray('backstabber', { T, U: PE.betrayalU({ gain: 1, thin: 0.5, opinion: 20, bias: PE.PERSONA.backstabber.betrayBias, pot: PE.breakPot('backstabber', { ...o, T }).pot }) });
  assert.deepEqual(Array.from({ length: 80 }, (_, T) => T).filter(bs), Array.from({ length: 19 }, (_, k) => 41 + k));
  assert.equal(PE.betrayalU({ gain: 1, thin: 0.5, opinion: 40, bias: 45 }), PE.betrayalU({ gain: 1, thin: 0.5, opinion: 40, bias: 45, pot: 0 }));
});

// ------------------------------------------------------------------ the world
test('world: the AIs\' alliance offers carry their persona\'s share; the Backstabber lures with 50; the Oathkeeper never breaks; breaks only T41–59 (T30 with a nation near a win); the decisions are logged', async () => {
  const off = new Map(), toPlayer = new Set();
  let breaks = 0, weighed = 0;
  for (const seed of [3, 7, 11]) {
    const w = await world({ nation: 1, seed });
    const g = w.toResult();
    const log = w.live.pactLog(), ps = [0, 1, 2, 3, 4, 5].map(n => w.live.persona(n)), T = b => b - g.posted;
    for (const x of log.filter(y => y.kind === 'offer' && y.what === 'ally')) {
      assert.ok(PA.SHARE_PCTS.includes(x.share));
      const k = ps[x.a], c = off.get(k) ?? { 20: 0, 35: 0, 50: 0 };
      c[x.share]++; off.set(k, c);
      if (x.b === 1) toPlayer.add(x.share);
    }
    for (const x of log.filter(y => y.kind === 'betray')) {
      breaks++;
      assert.notEqual(ps[x.a], 'oathkeeper');
      assert.ok(T(x.bell) >= (PE.PERSONA[ps[x.a]]?.earlyFrom ?? 41) && T(x.bell) <= 59, `T${T(x.bell)}`);   // (judge-lines, Q-JL-2 (b): T30 with a nation near a win)
    }
    const weigh = w.hooks().personas().weigh;
    weighed += weigh.length;
    for (const x of weigh) if (x.what === 'break') assert.ok(T(x.bell) >= (PE.PERSONA[ps[x.nation]]?.earlyFrom ?? 41) && T(x.bell) < 60);
  }
  const bs = off.get('backstabber');
  assert.ok(bs && bs[50] > bs[20] + bs[35], `backstabber offers ${JSON.stringify(bs)}`);
  assert.ok(toPlayer.size >= 2, `the player was offered varied shares: ${[...toPlayer]}`);
  assert.ok(breaks >= 1 && weighed >= 10, `${breaks} breaks, ${weighed} weighed decisions`);
});

test('world: the same seed, the same share decisions (offers, answers, breaks and the weigh log)', async () => {
  const run = async () => {
    const w = await world({ nation: 2, seed: 5 });
    // (verify-pot-pr3) the page's handle on the weigh log names every persona: nothing until the match is over
    assert.equal(w.live.war.personas(), null);
    const g = w.toResult();
    assert.deepEqual(w.live.war.personas().weigh, w.hooks().personas().weigh);
    return JSON.stringify({ log: w.live.pactLog(), weigh: w.hooks().personas().weigh, result: g.result, prize: g.prize });
  };
  const a = await run();
  assert.ok(JSON.parse(a).weigh.length > 0);
  assert.equal(await run(), a);
});
