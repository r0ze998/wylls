// Research rule V2 (owner r0ze 2026-12-05 12:35, every Q-ERA recommendation; report era23-impl): world 4's eras 2/3 in
// the page mirror (flocalplay-research.mjs) and the judge (world-research.mjs) — the costs 300 / 8,000 / 20,000
// (Q-ERA-1 (c)), every era open, the cap of 2 world firsts per nation per era with the first passing on (Q-ERA-2 (b)),
// "science path complete" at 3 era-3 techs as a title and a chronicle line (Q-ERA-3 (b)), the one-way switch's bytes
// (Q-ERA-4 (b)). V1 views stay as they were (frontier-world-research.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as J from '../src/frontier/world-research.mjs';
import * as R from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';

/** A world record with rule byte, era bells and the science path (frontier-abi research_world: 18, 68, 212, 216). */
function worldV(o = {}, { rule = 2, eraBell = [], path = null } = {}) {
  const b = worldBytes(o), dv = new DataView(b.buffer);
  b[18] = rule;
  eraBell.forEach((x, i) => dv.setUint32(68 + 4 * (i + 1), x, true));
  if (path) { dv.setUint32(212, path.bell, true); b[216] = path.mask; }
  return b;
}
const nationV = (f, o, rule = 2) => { const b = nationBytes(f, o); b[18] = rule; return b; };
const read = (w, ns, opt) => ({ world: R.decodeResearchWorld(worldV(w, opt)), nations: Array.from({ length: 6 }, (_, f) => R.decodeNationResearch(nationV(f, ns[f] ?? {}, opt?.rule ?? 2))) });

test('V2 numbers: era 1 as V1, eras 2/3 at 8,000 / 20,000, every era open; V1 unchanged', () => {
  assert.equal(R.costOf(0, 0, 2), 300);
  assert.equal(R.costOf(4, 0, 2), 8000);
  assert.equal(R.costOf(8, 0, 2), 20000);
  assert.equal(R.costOf(8, 3, 2), 8000);
  assert.equal(R.costV1(4, 0), 800);
  assert.equal(R.refusalOf(4, 2, 0b1, 2), null);
  assert.equal(R.refusalOf(4, 2, 0b1, 1), 'EraClosed');
  assert.equal(R.refusalOf(8, 2, 0b1_0001, 2), 'EraClosed', 'era 3 not before the world reaches it');
  assert.equal(R.researchParams(2).firstCapPerEra, 2);
  assert.equal(R.researchParams(1).firstCapPerEra, 0);
  assert.equal(R.researchParams(9), R.RESEARCH_V1, 'an unknown byte is never read as a higher rule');
  assert.deepEqual(R.EFFECT_LIVE.map((x, i) => [i, x]).filter(([, x]) => x).map(([i]) => i), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'era 1, iron (Q-ERA-I1 (b)), writing, currency, navigation, administration (era23-effects), wallcraft, cartography, fortification (era23-effects-2)');
  // every era-2/3 effect is live (fortification: Q-ERA-E2-1 (a), owner 2026-12-05 19:11)
  assert.ok(R.EFFECT_LIVE.every(Boolean));
});

test('the view under V2: era 2 open at 8,000, the cap marked for a nation holding two era-1 firsts', () => {
  const r = read({ era: 2, first: { 0: 5, 1: 6 }, firstNations: { 0: 0b1, 1: 0b1 }, known: { 0: 0b1, 1: 0b1, 2: 0b1 } },
    { 0: { learned: { 0: 5, 1: 6, 2: 7 } } }, { eraBell: [7] });
  const v = J.viewOf(r.world, r.nations, 0);
  assert.equal(v.openEras, 3);
  assert.equal(v.firstCap, 2);
  const writing = v.techs[4];
  assert.equal(writing.open, true);
  assert.equal(writing.base, 8000);
  assert.equal(writing.effectLive, true, 'writing: science +10 % (era23-effects)');
  assert.equal(v.techs[5].effectLive, true, 'wallcraft is live (era23-effects-2, Q-ERA-E-1 (a))');
  assert.equal(v.techs[9].effectLive, true, 'fortification is live (era23-effects-2, Q-ERA-E2-1 (a))');
  assert.equal(writing.mine.refusal, null);
  assert.equal(writing.mine.cost, 8000);
  assert.equal(writing.mine.capped, false, 'era-2 firsts are open to it again');
  assert.equal(v.techs[3].mine.capped, true, 'roads: its third era-1 first would pass on');
  assert.equal(v.techs[8].open, false, 'era 3 waits for the world');
  assert.deepEqual(J.postingOf(r.world).techs.map(t => [t.id, t.cost]), [[2, 300], [3, 300], [4, 8000], [5, 8000], [6, 8000], [7, 8000]], "bronze: still open (its learner was capped)");
});

test('world firsts under the cap: the world record names the first; a capped earlier learner is no first', () => {
  // nation 0 holds agriculture and masonry; it learned bronze at bell 7 (capped), nation 3 at bell 9 is the first
  const ok = read({ era: 2, first: { 0: 5, 1: 6, 2: 9 }, firstNations: { 0: 0b1, 1: 0b1, 2: 0b1000 }, known: { 0: 0b1, 1: 0b1, 2: 0b1001 } },
    { 0: { learned: { 0: 5, 1: 6, 2: 7 } }, 3: { learned: { 2: 9 } } }, { eraBell: [7] });
  const a = J.firstsOf(ok.world, ok.nations);
  assert.deepEqual(a.problems, []);
  assert.deepEqual(a.firsts.map(f => [f.tech, f.bell, f.nations]), [[0, 5, [0]], [1, 6, [0]], [2, 9, [3]]]);
  // only capped learners so far: no first yet, no problem
  const open = read({ era: 2, first: { 0: 5, 1: 6 }, firstNations: { 0: 0b1, 1: 0b1 }, known: { 0: 0b1, 1: 0b1, 2: 0b1 } },
    { 0: { learned: { 0: 5, 1: 6, 2: 7 } } }, { eraBell: [7] });
  const o = J.firstsOf(open.world, open.nations);
  assert.deepEqual([o.firsts.length, o.problems], [2, []]);
  // a forged record: nation 3 named first although nation 5, within its cap, learned it earlier
  const bad = read({ first: { 2: 9 }, firstNations: { 2: 0b1000 }, known: { 2: 0b10_1000 } },
    { 3: { learned: { 2: 9 } }, 5: { learned: { 2: 8 } } });
  const b = J.firstsOf(bad.world, bad.nations);
  assert.deepEqual(b.firsts, []);
  assert.match(b.problems[0].why, /ResearchMismatch/);
  // V1 keeps the earliest-learner rule (no cap): the same record is a mismatch there too
  const v1 = read({ first: { 2: 9 }, firstNations: { 2: 0b1000 }, known: { 2: 0b10_1000 } }, { 3: { learned: { 2: 9 } }, 5: { learned: { 2: 8 } } }, { rule: 1 });
  assert.match(J.firstsOf(v1.world, v1.nations).problems[0].why, /ResearchMismatch/);
});

test('science path complete (Q-ERA-3 (b)): the first nation(s) to know 3 era-3 techs — a title and a chronicle line', () => {
  const learned = { 0: 5, 1: 6, 2: 7, 4: 20, 5: 21, 6: 22, 8: 40, 9: 41, 10: 42 };
  const known = Object.fromEntries(Object.keys(learned).map(t => [t, 0b10]));
  const firstNations = { ...known };
  const first = { ...learned };
  const r = read({ era: 3, first, firstNations, known }, { 1: { learned } }, { eraBell: [7, 22], path: { bell: 42, mask: 0b10 } });
  assert.deepEqual(r.world.path, { nations: [1], bell: 42 });
  const st = J.researchStep(null, r);
  assert.deepEqual(st.path, { bell: 42, nations: [1], title: 'science-path-complete' });
  const lines = st.chronicle.filter(l => l.what !== 'first');
  assert.deepEqual(lines, [
    { bell: 7, kind: 'growth', what: 'era', era: 2, nations: [] },
    { bell: 22, kind: 'growth', what: 'era', era: 3, nations: [] },
    { bell: 42, kind: 'growth', what: 'path', era: 3, nations: [1] },
  ]);
  // the world record disagreeing (no path written) stops it with the reason
  const bad = read({ era: 3, first, firstNations, known }, { 1: { learned } }, { eraBell: [7, 22] });
  const sb = J.researchStep(null, bad);
  assert.equal(sb.path, null);
  assert.match(sb.problems.at(-1).why, /science path/);
  // V1: never (no such event)
  assert.equal(J.pathOf(read({}, {}, { rule: 1 }).world, []), null);
});

test('receipts: path and rule kinds, the capped flag; the switch instruction is 0xDB op 3 over nine accounts', () => {
  const body = (kind, flags) => { const x = new Uint8Array(57); x[0] = kind; x[3] = flags; return x; };
  const tag = Uint8Array.from([...'PSR1'].map(c => c.charCodeAt(0)));
  assert.equal(R.decodeResearchReceipt([tag, body(6, 0)]).kind, 'path');
  assert.equal(R.decodeResearchReceipt([tag, body(7, 2)]).kind, 'rule');
  assert.equal(R.decodeResearchReceipt([tag, body(7, 2)]).capped, false, 'only a learn is capped');
  const capped = R.decodeResearchReceipt([tag, body(2, 2)]);
  assert.deepEqual([capped.kind, capped.first, capped.capped], ['learn', false, true]);
  const ix = R.setResearchRuleInstruction({ programId: '11111111111111111111111111111112', seasonId: 7, authority: '11111111111111111111111111111113' });
  assert.deepEqual([...ix.data], [0xdb, 0xff, 0x01, 0x03, 0x02]);
  assert.equal(ix.keys.length, 9);
  assert.deepEqual(ix.keys.map(k => k.isWritable), [false, false, true, true, true, true, true, true, true]);
  assert.equal(ix.keys[0].isSigner, true);
});

// fix-507 (verify-pr507 H1): world 4 plays era 1 under V1 and switches later (Q-ERA-4 (b)). The bytes are the program's
// own (frontier-abi world_index::research v1_firsts_then_switch_vectors_are_current writes and pins them): nation 0
// took 3 era-1 firsts under V1, the switch came at bell 10, then the cap held (roads passed to nation 4; nation 4's
// third era-2 first passed to nation 1). The cap is checked only at a learn under the rule of that moment, so the V1
// firsts stay — and the judge must keep them.
const VECTORS = readFileSync(new URL('../../frontier-abi/vectors/research-v1-then-v2.txt', import.meta.url), 'utf8');
function recorded() {
  const line = k => Buffer.from(VECTORS.split('\n').find(l => l.startsWith(`${k} `)).split(' ')[1], 'hex');
  return {
    switchBell: Number(VECTORS.split('\n').find(l => l.startsWith('switch_bell ')).split(' ')[1]),
    world: R.decodeResearchWorld(new Uint8Array(line('world'))),
    nations: Array.from({ length: 6 }, (_, f) => R.decodeNationResearch(new Uint8Array(line(`nation${f}`)))),
  };
}
const FIRSTS = [[0, 5, [0]], [1, 6, [0]], [2, 7, [0]], [3, 13, [4]], [4, 16, [4]], [5, 17, [4]], [6, 19, [1]]];

test('a recorded V1 → V2 world: the V1 firsts (3 of one nation in era 1) stay firsts and chronicle lines', () => {
  const r = recorded();
  assert.equal(r.world.rule, 2);
  assert.equal(r.switchBell, 10);
  for (const opt of [{ switchBell: r.switchBell }, {}]) {
    const a = J.firstsOf(r.world, r.nations, opt);
    assert.deepEqual(a.problems, [], JSON.stringify(opt));
    assert.deepEqual(a.firsts.map(f => [f.tech, f.bell, f.nations]), FIRSTS, JSON.stringify(opt));
  }
  // (merge with main fix-b3-firsts: a first is fresh only once its bell has closed — read after every first's bell)
  const st = J.researchStep(null, { world: r.world, nations: r.nations, switchBell: r.switchBell }, { bell: Math.max(...FIRSTS.map(f => f[1])) + 1 });
  assert.deepEqual(st.problems, []);
  assert.deepEqual(st.chronicle.filter(l => l.what === 'first').map(l => [l.tech, l.bell, l.nations]), FIRSTS);
  assert.deepEqual(st.fresh.map(f => f.tech), [0, 1, 2, 3, 4, 5, 6]);
  // read as plain V1 (the same records before the switch): the earliest-learner rule gives the V1 firsts too
  const v1 = { world: { ...r.world, rule: 1 }, nations: r.nations };
  assert.deepEqual(J.firstsOf(v1.world, v1.nations).firsts.slice(0, 3).map(f => [f.tech, f.bell, f.nations]), FIRSTS.slice(0, 3));
});

test('a recorded V1 → V2 world: what the cap forbids after the switch is still a mismatch', () => {
  const r = recorded();
  const forge = (t, bell, mask) => ({ ...r.world, techs: r.world.techs.map(w => (w.id === t ? { ...w, firstBell: bell, firstNations: [0, 1, 2, 3, 4, 5].filter(n => mask & (1 << n)) } : w)) });
  // roads to nation 0 at bell 12 — its 4th era-1 first, after the switch: the RULE receipt's bell catches it
  const roads = J.firstsOf(forge(3, 12, 0b1), r.nations, { switchBell: 10 });
  assert.deepEqual(roads.problems.map(p => p.tech), [3]);
  assert.match(roads.problems[0].why, /within the cap/);
  // (without the receipt the judge may only ask that SOME switch bell explains the record: a switch at bell 12–18 does)
  assert.deepEqual(J.firstsOf(forge(3, 12, 0b1), r.nations).problems, []);
  // nation 4's third era-2 first (tactics at 18): no switch bell explains it next to roads at 13 — caught either way
  for (const opt of [{ switchBell: 10 }, {}]) {
    const b = J.firstsOf(forge(6, 18, 0b1_0000), r.nations, opt);
    assert.deepEqual(b.problems.map(p => p.tech), [6], JSON.stringify(opt));
  }
  // a tech learned before the switch with no first recorded: under V1 every learn of an open first is the first
  const open = { ...r.world, techs: r.world.techs.map(w => (w.id === 2 ? { ...w, firstBell: null, firstNations: [] } : w)) };
  assert.match(J.firstsOf(open, r.nations, { switchBell: 10 }).problems[0].why, /learned under V1/);
});

test('a learn AT the switch bell is judged under either rule (the bell does not order the switch against it)', () => {
  // (fix-507c; the verifier's break B13) nation 0 holds agriculture (5) and masonry (6); the switch is at bell 8.
  // It learned bronze at bell 8 too. Before the switch in that bell (V1): nation 0 is bronze's first — its third
  // era-1 first, which V2's cap would forbid.
  const before = read({ era: 2, first: { 0: 5, 1: 6, 2: 8 }, firstNations: { 0: 0b1, 1: 0b1, 2: 0b1 }, known: { 0: 0b1, 1: 0b1, 2: 0b1 } },
    { 0: { learned: { 0: 5, 1: 6, 2: 8 } } });
  const a = J.firstsOf(before.world, before.nations, { switchBell: 8 });
  assert.deepEqual(a.problems, [], 'V1 at the switch bell: the capped nation may take its third first');
  assert.deepEqual(a.firsts.map(f => [f.tech, f.bell, f.nations]), [[0, 5, [0]], [1, 6, [0]], [2, 8, [0]]]);
  // After the switch in that bell (V2): nation 0 was capped, bronze stayed open and passed to nation 3 at bell 9.
  const after = read({ era: 2, first: { 0: 5, 1: 6, 2: 9 }, firstNations: { 0: 0b1, 1: 0b1, 2: 0b1000 }, known: { 0: 0b1, 1: 0b1, 2: 0b1001 } },
    { 0: { learned: { 0: 5, 1: 6, 2: 8 } }, 3: { learned: { 2: 9 } } });
  const b = J.firstsOf(after.world, after.nations, { switchBell: 8 });
  assert.deepEqual(b.problems, [], 'V2 at the switch bell: the capped learner leaves the first open');
  assert.deepEqual(b.firsts.map(f => [f.tech, f.bell, f.nations]), [[0, 5, [0]], [1, 6, [0]], [2, 9, [3]]]);
  // one bell later the same third first is past the cap under V2 only: a mismatch
  const late = read({ era: 2, first: { 0: 5, 1: 6, 2: 9 }, firstNations: { 0: 0b1, 1: 0b1, 2: 0b1 }, known: { 0: 0b1, 1: 0b1, 2: 0b1 } },
    { 0: { learned: { 0: 5, 1: 6, 2: 9 } } });
  assert.deepEqual(J.firstsOf(late.world, late.nations, { switchBell: 8 }).problems.map(p => p.tech), [2]);
});
