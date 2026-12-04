// test-gaps-39: PR-CI guards for #450 (fix-sci-pace, merged 12-03) — goalhud sciStartOffset / sciAiPerHour and sciLeft's
// "clean record" guard. Each test below turns red under a deliberate break that every existing test let through
// (reports/test-gaps-39.md; verify-pr450 found M1 — the whole-turn check — and left it as a nit).
// What these tests pin is the code's documented rule (goalhud.mjs sciStartOffset / sciLeft comments):
//   - the start offset is 1 only when the first tech came exactly one turn after the cost's WHOLE turns at the nation's rate
//     (a cost that is not whole turns at that rate, or a nation without a Library: 0);
//   - the offset applies only while no OTHER nation (any nation, not only the player) learned one of the rival's techs
//     before it (here: an open one);
//   - it does not depend on the world's need or discount size.
// Not pinned on purpose: who is named among rivals with the same count (Q-LP50-1), the judge lag (Q-VP436-1), the
// player's own count (#455 / #457), any count while the PLAYER researches (Q-FRS-1/2), and every count #435's replay
// gives differently (a discount on a tech the rival already knows, a nation without a Library, a single learned tech at
// another cost): each record below was checked to read the same under #435's sciLeft.
// Keyless: pure calls on hand-made science models (no world, no socket, no port, nothing signed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../demo/src/goalhud.mjs';
import { NATION_PATHS } from '../screens/demowin.mjs';

const N = () => [null, null, null, null];
/** A science model as scienceModel() returns it (the fields sciLeft reads): start 43, cost 60, −20 % per earlier nation (max 3). */
const sm = (at, o = {}) => ({ need: o.need ?? 3, cost: o.cost ?? 60, disc: o.disc ?? [2000, 3], at, start: o.start ?? 43, frozen: false });
/** Borealis (1) and Ember (4) at the AI's steady pace, village placed after its turn's npc step: learns 80 / 116 → third 152. */
const B = [80, 116, null, null];
const counts = (model, nation = 1, turns = [117, 120, 140]) => turns.map(t => H.sciLeft(model, nation, t));

test('G1 sciStartOffset: 0 when the cost is not whole turns at the nation\'s rate — never a rounded "whole"', () => {
  // 10 an hour (Borealis, Ember: 7 + one Library 3): cost 48 → 28.8 turns, cost 40 → 24 turns
  assert.equal(H.sciAiPerHour(1), 10);
  assert.equal(H.sciStartOffset(1, 30, 48), 0, 'cost 48: 28.8 turns — not 29 + 1');
  assert.equal(H.sciStartOffset(1, 29, 48), 0, 'cost 48: 28.8 turns — not 28 + 1');
  assert.equal(H.sciStartOffset(1, 25, 40), 1, 'cost 40 = 24 whole turns: 25 → 1');
  assert.equal(H.sciStartOffset(1, 24, 40), 0);
  // a nation without a Library grows 7 an hour: cost 60 → 51.4 turns, never whole, so never an offset
  for (let n = 0; n < 6; n++) {
    if (NATION_PATHS[n]?.libraries) continue;
    assert.equal(H.sciAiPerHour(n), 7, `nation ${n}`);
    for (const span of [51, 52, 53]) assert.equal(H.sciStartOffset(n, span, 60), 0, `nation ${n} span ${span}`);
  }
});

test('G2 the clean-record guard reads every other nation, not only the player: an AI\'s learn of an open tech drops the offset', () => {
  const clean = counts(sm([N(), B, N(), N(), B, N()]));
  assert.deepEqual(clean, [35, 32, 12], 'clean: offset applied, third tech at 152');
  // Ember (4) / Cinder (2) learned tech 3 at 100, which Borealis has not learned: Borealis\' open tech is 20 % cheaper
  // from 100. That cheaper tech already shortens the count; the start offset on top would read it a turn sooner.
  // (These are also the counts #435's replay gives: the guard\'s answer here is not one #435 changes.)
  const want = [29, 26, 6];
  assert.deepEqual(counts(sm([N(), B, N(), N(), [80, null, null, 100], N()])), want, 'Ember (an AI, not the player)');
  assert.deepEqual(counts(sm([N(), B, [null, null, null, 100], N(), B, N()])), want, 'Cinder (any nation, not only the science AIs)');
  assert.deepEqual(counts(sm([N(), B, [null, null, null, 100], N(), N(), N()])), want, 'Cinder alone');
});

test('G3 a missing row for another nation reads as a nation that knows nothing (sciLeft never throws on it)', () => {
  const full = counts(sm([N(), B, N(), N(), B, N()]));
  assert.deepEqual(counts(sm([N(), B, null, N(), B, N()])), full, 'Cinder\'s row null');
  assert.deepEqual(counts(sm([N(), B, N(), N(), B, undefined])), full, 'Fjordal\'s row missing');
});

test('G4 the offset does not depend on the world\'s need or discount size', () => {
  // cost 50 at 10 an hour = 30 whole turns; need 4; placed after the npc step: learns 74 / 104 / 134 → fourth at 164
  const c50 = sm([N(), [74, 104, 134, null], N(), N(), N(), N()], { cost: 50, need: 4 });
  assert.deepEqual(counts(c50, 1, [135, 150, 163]), [29, 14, 1], 'need 4, cost 50: to 164');
  // a world without the discount: the same clean record, the same offset
  assert.deepEqual(counts(sm([N(), B, N(), N(), B, N()], { disc: [0, 0] })), [35, 32, 12]);
});
