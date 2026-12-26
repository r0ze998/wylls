// test-gaps-35 (2026-12-03): what PR CI did not see of #428's resident rules after test-gaps-34 (#437) — each case
// below is a deliberate break of the source that left every PR-CI test green (reports/test-gaps-35.md, sweep ids in []).
//   H1 [B5, B6]  ResearchPledge is HELD, never sent, when the nearest technology's number was not read, or nothing is
//                left to pay for it (the judge already counts it paid).
//   H2 [B9, B11] ResearchApply: nothing is offered when the nation knows no technology — even with the village's mask
//                not read; and only the 12 technology bits of a village mask are compared (higher bits are not techs).
//   H3 [B17]     an apply whose answer is not known ('unknown') is remembered like one that landed: not re-sent while
//                the herald trails; a refusal is the failure hold's, not this wait.
//   H4 [PF6]     Q-RES2-1 (b) when the chain has no Food copy, the next Food copy takes the place of the chain's LAST
//                build: the plan's builds stay as many as before (none added).
// KEY-FREE: hand-made villages and win-path blocks. No network, no process, no model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settled, storesAt, researchCandidate, researchApplyCandidate, noteOutcome, RESEARCH_APPLY_WAIT_BELLS } from '../resident/local/brain.mjs';
import { makePlan, PLAN_LIMITS } from '../resident/local/plan.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { GOALS } from '../resident/goals.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';
import { BUILD_ITEMS } from '../../../permutation-server/web/frontier/fland.mjs';

const NOW = 1_800_000_000;
const BASE = [40, 30, 20, 15, 0, 15, 5, 0];
function obsOf({ stores, prod = BASE, reserve = 0, bell = 10, extra = {} }) {
  const raw = { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(Math.round(v * 1000)), rate: BigInt(Math.round(prod[i] * 1000)), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: prod.map(x => BigInt(Math.round(x * 1000))), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
  return { bell, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
    province: { resolvedNext: bell - 1 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })), ...extra };
}
const mem = () => freshState({ wallet: 'W', goal: 'village-first', nation: 3 });
/** The win-path block a resident is shown (local-play-win-paths.mjs), science live. */
const paths = ({ nearest = null, knownMask } = {}) => ({ schema: 'wylls-win-paths/1', on: true, turn: 10, nation: 3, warnings: [], territory: { on: false },
  paths: [{ id: 'territory', live: false }, { id: 'science', kind: 'science', live: true, summary: {}, own: { known: 1, worldFirsts: 0, nearest, ...(knownMask === undefined ? {} : { knownMask }) } }] });
// (Science 100: idle well above RESEARCH_MIN_SCIENCE; nothing else payable)
const SCI = [10, 10, 10, 10, 0, 10, 100, 0];
const NEAR = { tech: 'agriculture', id: 2, left: 300, cost: 300, firstTaken: false };

test('H1 a pledge whose technology number was not read, or with nothing left to pay, is held — never sent', () => {
  const cand = near => researchCandidate(obsOf({ stores: SCI, extra: { winPaths: paths({ nearest: near }) } }), mem());
  // the control: the same village pledges to a read, unpaid technology
  const ok = cand(NEAR);
  assert.ok(ok && !ok.held, JSON.stringify(ok));
  assert.deepEqual(ok.order.fields, { tech: 2, amount: 100 });
  for (const id of [undefined, null, '2', 2.5]) {
    const c = cand({ ...NEAR, id });
    assert.ok(c?.held, `id ${String(id)}: held`);
    assert.match(c.held.join(' '), /technology's number was not read/, `id ${String(id)}`);
  }
  for (const left of [0, -5, null, 'x']) {
    const c = cand({ ...NEAR, left });
    assert.ok(c?.held, `left ${String(left)}: held`);
    assert.match(c.held.join(' '), /nothing is left to pay for agriculture/, `left ${String(left)}`);
  }
  // left 1 is still something to pay: one Science, not held
  const one = cand({ ...NEAR, left: 1 });
  assert.ok(!one.held); assert.equal(one.order.fields.amount, 1);
});

test('H2 ResearchApply: no candidate while the nation knows no technology (mask read or not); only the 12 tech bits are compared', () => {
  const apply = (knownMask, mask) => researchApplyCandidate(obsOf({ stores: SCI, extra: { winPaths: paths({ knownMask }), holding: { p: 2, q: 0, site: 3, tile: 7, ...(mask ? { researchMask: mask } : {}) } } }), mem());
  // the nation knows nothing: nothing to bring — not a held "mask not read" candidate
  for (const known of [0, undefined, null, -1, 1.5]) assert.equal(apply(known, null), null, `known ${String(known)}, mask not read`);
  assert.equal(apply(0, { techs: 0, nation: 3 }), null);
  // the control: a known tech and an unread mask is held with its reason
  assert.match(apply(0b100, null).held.join(' '), /research mask is not read/);
  // bits above the 12 technology bits are not techs: with every real tech here, nothing is missing
  assert.equal(apply(0b1_0000_0000_0100, { techs: 0b100, nation: 3 }), null);
  assert.equal(apply(0xf000 | 0b101, { techs: 0b101, nation: 3 }), null);
  // a real tech missing beside such bits is asked, and only that bit is missing
  const c = apply(0b1_0000_0000_0110, { techs: 0b100, nation: 3 });
  assert.ok(c && !c.held, JSON.stringify(c));
  assert.equal(c.meta.known & ~c.meta.here & 0x0fff, 0b10);
});

test('H3 an apply whose answer is not known is remembered as one that landed; a refused one is the failure hold\'s', () => {
  const obs = obsOf({ stores: SCI, extra: { winPaths: paths({ knownMask: 0b100 }), holding: { p: 2, q: 0, site: 3, tile: 7, researchMask: { techs: 0, nation: 3 } } } });
  for (const outcome of ['landed', 'unknown']) {
    const m = mem();
    noteOutcome(m, researchApplyCandidate(obs, m), outcome, { bell: 10 });
    assert.deepEqual(m.researchApply, { bell: 10, known: 0b100 }, outcome);
    assert.match(researchApplyCandidate({ ...obs, bell: 11 }, m).held.join(' '), /applied at turn 10/, outcome);
    assert.ok(!researchApplyCandidate({ ...obs, bell: 10 + RESEARCH_APPLY_WAIT_BELLS }, m).held, `${outcome}: the wait ends`);
  }
  const r = mem();
  noteOutcome(r, researchApplyCandidate(obs, r), 'refused', { bell: 10 });
  assert.equal(r.researchApply, undefined, 'a refusal is not "applied"');
  assert.doesNotMatch(researchApplyCandidate({ ...obs, bell: 11 }, r).held.join(' '), /applied at turn/);
  // a pledge's outcome never sets the apply wait
  const p = mem(), sci = obsOf({ stores: SCI, extra: { winPaths: paths({ nearest: NEAR }) } });
  noteOutcome(p, researchCandidate(sci, p), 'unknown', { bell: 10 });
  assert.equal(p.researchApply, undefined);
});

test('H4 Q-RES2-1 (b): with no Food copy in the chain, the next Food copy replaces the chain\'s last build — no build is added', () => {
  const names = made => [...made.steps.filter(s => s.name === 'Build').map(s => `${BUILD_ITEMS[s.fields.item].resource}#${s.expect.copy}`),
    ...made.left.filter(l => l.name === 'Build').map(l => `${BUILD_ITEMS[l.item].resource}#${l.copy}`)];
  // (item13 g1's starved village with its Food production at 56–80: the chain itself plans no Food building)
  for (const food of [56, 64, 72, 80]) {
    const obs = obsOf({ stores: [12, 553, 683, 300, 0, 495, 0, 0], prod: [food, 50, 36, 27, 0, 27, 5, 0], reserve: 700 });
    const ablated = makePlan(obs, GOALS['village-first'], { limits: { ...PLAN_LIMITS, buildFirst: false }, mem: mem() });
    const made = makePlan(obs, GOALS['village-first'], { limits: PLAN_LIMITS, mem: mem() });
    const before = names(ablated), now = names(made);
    assert.ok(!before.some(x => x.startsWith('Food#')), `food ${food}: the chain has no Food copy (${before})`);
    assert.match(made.steps[0].note, /first, Food is what my other builds are missing/, `food ${food}`);
    assert.equal(now.length, before.length, `food ${food}: as many builds as the chain (${before} → ${now})`);
    assert.equal(now.filter(x => x.startsWith('Food#')).length, 1, `food ${food}: one Food copy`);
    // the chain's builds stay in order, all but the last (the Food copy took its place)
    assert.deepEqual(now.filter(x => !x.startsWith('Food#')).sort(), before.slice(0, -1).sort(), `food ${food}`);
  }
});
