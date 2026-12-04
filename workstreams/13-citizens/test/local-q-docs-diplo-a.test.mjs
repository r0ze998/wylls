// Q-docs-diplo-A (b) (owner r0ze 2026-12-04 09:02: all remaining questions = the recommended option; inbox
// 2026-12-03-0251-docs-diplo-questions.md). Under `--goal surplus-use` the free ResearchApply (0.32) lost to the idle
// orders that spend stock — Muster 0.40, Train from idle stock up to 0.95 — so a village with a tech to bring in trained
// spearmen instead. (b): ResearchApply ranks above idle Train / Muster; the pledge (ResearchPledge, it spends Science) is
// NOT moved — (c) was not chosen. Basis: reports/research-tiebreak.md §Q-docs-diplo-A — Unciv takes free techs and
// policies in `while` loops before it spends gold or orders units; Freeciv does tech as its own step every turn.
// KEY-FREE, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settled, storesAt, localCandidates, localRule, researchApplyScore, RESEARCH_APPLY_SCORE, RESEARCH_SCORE } from '../resident/local/brain.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';

const NOW = 1_800_000_000;
const BASE = [40, 30, 20, 15, 0, 15, 5, 0];
function obsOf({ stores, prod = BASE, reserve = 0, bell = 10, extra = {} }) {
  const raw = { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(Math.round(v * 1000)), rate: BigInt(Math.round(prod[i] * 1000)), cap: 9_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: prod.map(x => BigInt(Math.round(x * 1000))), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
  return { bell, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
    province: { resolvedNext: bell - 1 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })), ...extra };
}
const mem = (goal, o = {}) => ({ ...freshState({ wallet: 'W', goal, nation: 3 }), lastTouchBell: 9, ...o });
const near = { tech: 'roads', id: 3, left: 500, cost: 500, firstTaken: false };
const paths = (knownMask, nearest = near) => ({ schema: 'wylls-win-paths/1', on: true, turn: 10, nation: 3, warnings: [], territory: { on: false },
  paths: [{ id: 'territory', live: false }, { id: 'science', kind: 'science', live: true, summary: {}, own: { known: 1, worldFirsts: 0, knownMask, nearest } }] });
// a village with plenty of idle stock (Train at its top), a reserve for a host (Muster), 400 Science, and a tech its
// nation knows that it lacks (an apply)
const rich = (mask = { techs: 0, nation: 3 }) => obsOf({ stores: [3000, 3000, 3000, 3000, 0, 3000, 400, 0], reserve: 300,
  extra: { winPaths: paths(0b100), holding: { p: 2, q: 0, site: 3, tile: 7, researchMask: mask } } });

test('Q-docs-diplo-A (b): under surplus-use a ResearchApply ranks above idle Train and Muster — it is the turn\'s order', () => {
  const c = localCandidates(rich(), mem('surplus-use'));
  const by = k => c.candidates.find(x => x.kind === k);
  const train = by('train'), muster = by('muster'), apply = by('apply'), pledge = by('research');
  assert.ok(train && muster && apply && pledge, c.candidates.map(x => x.kind).join(' '));
  assert.ok(!train.held && !muster.held && !apply.held, JSON.stringify([train.held, muster.held, apply.held]));
  assert.ok(train.score > 0.4 && muster.score > 0.39, `the idle orders are high under surplus-use: ${train.score} / ${muster.score}`);
  assert.ok(apply.score > train.score && apply.score > muster.score, `apply ${apply.score} above train ${train.score} / muster ${muster.score}`);
  assert.equal(localRule(c).choice, 'research-apply');
  // the pledge is not moved: still its fixed score, below the idle orders
  assert.equal(pledge.score, RESEARCH_SCORE);
  assert.ok(pledge.score < muster.score);
  // nothing to apply (the village has the tech): the idle order wins as before
  assert.notEqual(localRule(localCandidates(rich({ techs: 0b100, nation: 3 }), mem('surplus-use'))).choice, 'research-apply');
});

test('Q-docs-diplo-A (b): village-first is unchanged — the apply keeps its 0.32 (already above the idle orders), builds still first', () => {
  const c = localCandidates(rich(), mem('village-first'));
  const apply = c.candidates.find(x => x.kind === 'apply'), idle = c.candidates.filter(x => x.kind === 'train' || x.kind === 'muster');
  assert.equal(apply.score, RESEARCH_APPLY_SCORE);
  assert.ok(idle.every(x => x.score < apply.score));
  assert.match(localRule(c).choice, /^build:/, 'a payable build of the plan still comes first');
});

test('researchApplyScore: the base, or 0.01 over the best Train / Muster — held or not, other kinds ignored', () => {
  assert.equal(researchApplyScore([]), RESEARCH_APPLY_SCORE);
  assert.equal(researchApplyScore([{ kind: 'train', score: 0.2 }, { kind: 'muster', score: 0.12 }]), RESEARCH_APPLY_SCORE);
  assert.equal(researchApplyScore([{ kind: 'train', score: 0.95 }, { kind: 'muster', score: 0.4 }, { kind: 'build', score: 2 }]), 0.96);
  assert.equal(researchApplyScore([{ kind: 'muster', score: 0.4, held: ['x'] }]), 0.41);
  assert.equal(researchApplyScore(undefined), RESEARCH_APPLY_SCORE);
});
