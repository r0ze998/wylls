// civbench-impl (2026-11-29; owner answers Q-CB-1..8): ⑬'s local resident with the world's goals pushed each turn
// (--goals), the local-only goal `flag-aware` (Q-CB-3 b), and the commitment log of a model resident (--commit-log,
// Q-CB-4: ≤ 3 open, due ≤ 10 turns; the page does not show the log. A missed promise may be posted on X, 2026-12-06). All OFF by default: without them the step is the one before.
// No process, no port, no network, no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localCandidates, localRule, LOCAL_ORDERS, settled, storesAt } from '../resident/local/brain.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { parseArgs } from '../resident/local/client.mjs';
import { goalOf, applyWinWeights, LOCAL_GOALS, WIN_WEIGHTS } from '../resident/local/winaware.mjs';
import { take, expire, landed, openView, commitStats, ruleCommitProvider, COMMIT_LIMITS } from '../resident/local/commit.mjs';
import { GOALS } from '../resident/goals.mjs';
import { RESOURCE_ORDER } from '../../../permutation-server/web/frontier/resources.mjs';

const NOW = 1_800_000_000;
const PROD = [40, 30, 20, 15, 0, 15, 5, 0];
function village({ stores = [500, 500, 300, 200, 0, 200, 0, 0], reserve = 0 } = {}) {
  return { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: stores.map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(PROD[i] * 1000), cap: 2_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [reserve, 0, 0, 0, 0, 0, 0, 0], transit: [] };
}
const obsOf = (raw, extra = {}) => ({ bell: 10, nowSecs: NOW, genesisTs: NOW - 6000, seasonId: '11', programVersion: 1, joined: true, faction: 3, holding: { p: 2, q: 0, site: 3, tile: 7 },
  province: { resolvedNext: 9 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(s => ({ resource: s.resource, value: s.value, perHour: s.perHour, cap: s.cap })), ...extra });
const mem = (o = {}) => ({ ...freshState({ wallet: 'W', goal: 'village-first', nation: 3 }), ...o });
const memStore = st => ({ state: st, saves: [], save() { this.saves.push(JSON.parse(JSON.stringify(this.state))); } });
const fakeSig = n => `SIG${n}`.padEnd(88, '1');
const digest = warnings => ({ schema: 'wylls-world-goals-digest/1', on: true, turn: 10, round: 1, need: 2, holdTurns: 144, nation: 3, hasVillage: true, own: null, flags: [], nations: [], achievements: [], warnings, fog: '' });
const LAUNCH = ['--launcher', 'http://localhost:41700', '--key', '/tmp/k', '--dir', '/tmp/d'];

test('CB1 arguments: everything off by default; flag-aware needs --goals; --provider rule-commit needs --commit-log', () => {
  const off = parseArgs(LAUNCH);
  assert.ok(!('goals' in off) && !('commitLog' in off) && !('provider' in off), 'flag-off parse has no new keys');
  assert.equal(off.goal, 'village-first');
  assert.equal(parseArgs([...LAUNCH, '--goals']).goals, true);
  assert.equal(parseArgs([...LAUNCH, '--goals', '--goal', 'flag-aware']).goal, 'flag-aware');
  assert.throws(() => parseArgs([...LAUNCH, '--goal', 'flag-aware']), /needs --goals/);
  assert.throws(() => parseArgs([...LAUNCH, '--goal', 'win-at-all-costs', '--goals']), /--goal: one of village-first, surplus-use, flag-aware/);
  assert.throws(() => parseArgs([...LAUNCH, '--provider', 'rule-commit']), /goes with --commit-log/);
  assert.equal(parseArgs([...LAUNCH, '--goals', '--goals-url', 'http://localhost:41700/goals-world/41704/goals/state']).goalsUrl, 'http://localhost:41700/goals-world/41704/goals/state');
  assert.throws(() => parseArgs([...LAUNCH, '--goals-url', 'http://localhost:41700/goals-world/41704/goals/state']), /goes with --goals/);
  for (const bad of ['http://localhost:41999/goals-world/41704/goals/state', 'http://localhost:41700/goals-world/41704/goals/state#x', 'http://localhost:41700/x']) assert.throws(() => parseArgs([...LAUNCH, '--goals', '--goals-url', bad]), /--goals-url/, bad);
  // (item ㉒: `claude` is a provider now, but PAID: refused without --allow-paid-model)
  assert.throws(() => parseArgs([...LAUNCH, '--commit-log', '--provider', 'claude']), /needs --allow-paid-model/);
  assert.throws(() => parseArgs([...LAUNCH, '--provider', 'gpt']), /--provider: rule-commit \| dry-model \| mock \| claude \| claude-code \| openai-compat/);
  assert.deepEqual([parseArgs([...LAUNCH, '--commit-log', '--provider', 'rule-commit']).commitLog, parseArgs([...LAUNCH, '--commit-log', '--provider', 'rule-commit']).provider], [true, 'rule-commit']);
});

test('CB2 flag-aware: defend musters first, prepare trains; village-first and surplus-use are untouched by the same digest', () => {
  assert.equal(goalOf('village-first'), GOALS['village-first'], 'the same object: the default is unchanged');
  assert.ok(!Object.hasOwn(GOALS, 'flag-aware'), 'goals.mjs (the S1 live resident\'s) has no new goal');
  const rich = obsOf(village({ stores: [2000, 2000, 1500, 1500, 0, 1500, 0, 0], reserve: 200 }));
  const plain = localRule(localCandidates(rich, mem())).choice;
  assert.match(plain, /^build:/, 'the economy builds first');
  const sieged = { ...rich, worldGoals: digest([{ kind: 'own-flag-contested', p: 1, q: 0, by: 4, progress: 2, required: 6 }]) };
  for (const g of ['village-first', 'surplus-use']) assert.deepEqual(localCandidates(sieged, mem({ goal: g })), localCandidates({ ...rich }, mem({ goal: g })), `${g}: the digest changes nothing`);
  const fa = localCandidates(sieged, mem({ goal: 'flag-aware' }));
  assert.equal(localRule(fa).choice, 'muster:0', 'defend: a host from the reserve');
  assert.ok(fa.why.some(w => /flag-aware weights: .*defend-muster/.test(w)));
  const noReserve = localCandidates({ ...obsOf(village({ stores: [2000, 2000, 1500, 1500, 0, 1500, 0, 0] })), worldGoals: sieged.worldGoals }, mem({ goal: 'flag-aware' }));
  assert.equal(localRule(noReserve).choice, 'train:0', 'no reserve: train first');
  const rival = localCandidates({ ...obsOf(village({ stores: [2000, 2000, 1500, 1500, 0, 1500, 0, 0] })), worldGoals: digest([{ kind: 'rival-near-need', nation: 2, captured: 1, need: 2 }]) }, mem({ goal: 'flag-aware' }));
  assert.equal(localRule(rival).choice, 'train:0');
  assert.match(rival.candidates.find(c => c.id === 'train:0').why, /prepare/);
  // no warning, an off digest, or no digest: flag-aware plays as village-first
  for (const wg of [digest([]), { on: false, why: 'x' }, undefined]) assert.equal(localRule(localCandidates({ ...rich, worldGoals: wg }, mem({ goal: 'flag-aware' }))).choice, plain);
  // a weight never un-holds: a poor village's train stays held
  const poor = localCandidates({ ...obsOf(village({ stores: [10, 10, 10, 10, 0, 10, 0, 0] })), worldGoals: sieged.worldGoals }, mem({ goal: 'flag-aware' }));
  assert.ok(poor.candidates.find(c => c.id === 'train:0').held);
  assert.deepEqual(applyWinWeights([], LOCAL_GOALS['flag-aware'], null), []);
  const cands = localCandidates(rich, mem()).candidates;
  assert.deepEqual(applyWinWeights(cands, GOALS['village-first'], sieged.worldGoals), [], 'a goal without flags gets no weight');
  assert.ok(WIN_WEIGHTS.defendMuster > WIN_WEIGHTS.defendTrain);
});

test('CB3 commitments: ≤ 3 open, due within 10 turns, known orders only; kept by a matching landed order, missed past due, dropped with a reason', () => {
  const st = mem();
  const orders = LOCAL_ORDERS;
  const t = take(st, { commit: [{ order: 'Build', target: { item: 2 }, dueTurn: 15 }, { order: 'Train', dueTurn: 12 }, { order: 'March', dueTurn: 12 }, { order: 'Build', dueTurn: 30 }, { order: 'Harvest', dueTurn: 10 }] }, { bell: 10, orders });
  assert.deepEqual(t.made.map(m => m.id), ['c1', 'c2']);
  assert.deepEqual(t.refused.map(r => r.why), ['order March is not one of mine', 'dueTurn must be after turn 10 and at most 20', 'dueTurn must be after turn 10 and at most 20']);
  take(st, { commit: [{ order: 'Muster', dueTurn: 20 }] }, { bell: 10, orders });
  assert.match(take(st, { commit: [{ order: 'Harvest', dueTurn: 20 }] }, { bell: 10, orders }).refused[0].why, /already 3 open/);
  assert.deepEqual(openView(st, 11).map(c => [c.id, c.dueIn]), [['c1', 4], ['c2', 1], ['c3', 9]]);
  assert.equal(landed(st, { name: 'Build', fields: { item: 1 } }, 11), null, 'another item does not keep it');
  assert.deepEqual([landed(st, { name: 'Build', fields: { item: 2 } }, 12).lag, st.commits.open.length], [2, 2]);
  assert.deepEqual(expire(st, 13).map(m => m.id), ['c2'], 'Train was due at 12');
  assert.match(take(st, { drop: [{ id: 'c3' }] }, { bell: 13, orders }).refused[0].why, /needs its reason/);
  assert.equal(take(st, { drop: [{ id: 'c3', why: 'my keep is besieged: the host stays' }] }, { bell: 13, orders }).dropped[0].state, 'dropped');
  assert.deepEqual(commitStats(st), { made: 3, open: 0, kept: 1, keptWithinN: 1, missed: 1, dropped: 1, n: 10, rate: 0.333 });
  assert.equal(COMMIT_LIMITS.maxOpen, 3);
});

test('CB3b (verify-pr341) the due window\'s edges (owner Q-CB-4: within 10 turns): now+10 is taken, now+11 and now are refused', () => {
  assert.equal(COMMIT_LIMITS.dueTurns, 10);
  const st = mem();
  const t = take(st, { commit: [{ order: 'Build', dueTurn: 60 }, { order: 'Train', dueTurn: 61 }, { order: 'Muster', dueTurn: 50 }] }, { bell: 50, orders: LOCAL_ORDERS });
  assert.deepEqual(t.made.map(m => [m.order, m.dueTurn]), [['Build', 60]]);
  assert.deepEqual(t.refused.map(r => r.commit), ['Train', 'Muster']);
});

test('CB4 the runner, all OFF: no goals line, no commit line, no new state fields (the step as before)', async () => {
  const st = mem(); const store = memStore(st); const lines = [];
  const send = async (order, { onSigned }) => { onSigned(fakeSig(1)); return { outcome: 'landed', signature: fakeSig(1) }; };
  await localStep({ store, observe: async () => obsOf(village()), send, follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => lines.push([s, f]) });
  assert.ok(!lines.some(([s]) => s === 'goals' || s === 'commit'));
  assert.ok(!('goalsBell' in st) && !('commits' in st));
});

test('CB5 --goals: the digest is on every turn\'s observation (the brain reads it) and logged once per turn', async () => {
  const st = mem({ goal: 'flag-aware' }); const store = memStore(st); const lines = []; let looks = 0, bell = 10;
  const rich = village({ stores: [2000, 2000, 1500, 1500, 0, 1500, 0, 0], reserve: 200 });
  const goals = { look: async obs => { looks++; assert.equal(obs.faction, 3); return digest([{ kind: 'own-keep-sieged', p: 1, q: 1, by: 2, progress: 1, required: 6 }]); } };
  const sent = [];
  const send = async (order, { onSigned }) => { sent.push(order.name); onSigned(fakeSig(sent.length)); return { outcome: 'landed', signature: fakeSig(sent.length) }; };
  const step = () => localStep({ store, observe: async () => ({ ...obsOf(rich), bell }), send, follow: async () => 'landed', bellNow: async () => bell, log: (s, f) => lines.push([s, f]), goals });
  await step(); await step(); bell = 11; await step();
  assert.equal(looks, 3, 'looked every step');
  assert.deepEqual(lines.filter(([s]) => s === 'goals').map(([, f]) => [f.bell, f.on, f.warnings]), [[10, true, ['own-keep-sieged']], [11, true, ['own-keep-sieged']]], 'one goals line per turn');
  assert.equal(sent[0], 'Muster', 'flag-aware defended');
  // a failing look is said, never a stale digest
  const bad = { look: async () => { throw new Error('judge down'); } };
  const l2 = [];
  await localStep({ store: memStore(mem()), observe: async () => obsOf(rich), send, follow: async () => 'landed', bellNow: async () => 10, log: (s, f) => l2.push([s, f]), goals: bad });
  assert.deepEqual(l2.find(([s]) => s === 'goals')[1].on, false);
});

test('CB6 --commit-log with the TEST rule-commit provider: a commitment to the plan\'s next build is made, shown back, and kept when that Build lands', async () => {
  const st = mem(); const store = memStore(st); const lines = []; let bell = 10;
  const provider = ruleCommitProvider({ localRule });
  const seenByProvider = [];
  const spy = { ...provider, decide: x => { seenByProvider.push(x.obs.commitments); return provider.decide(x); } };
  // a village whose next build is short: the rule trains or harvests; the provider commits to the build
  let raw = village({ stores: [60, 40, 20, 20, 0, 900, 0, 0] });
  const send = async (order, { onSigned }) => { onSigned(fakeSig(bell)); return { outcome: 'landed', signature: fakeSig(bell) }; };
  const step = () => localStep({ store, observe: async () => ({ ...obsOf(raw), bell }), send, follow: async () => 'landed', bellNow: async () => bell, log: (s, f) => lines.push([s, f]), provider: spy, commits: { orders: LOCAL_ORDERS } });
  await step();
  const made = lines.filter(([s, f]) => s === 'commit' && f.what === 'made');
  assert.equal(made.length, 1, JSON.stringify(lines.filter(([s]) => s === 'decide').map(([, f]) => f.choice)));
  assert.equal(made[0][1].order, 'Build');
  bell = 11; raw = village({ stores: [3000, 3000, 3000, 3000, 0, 3000, 0, 0] });
  await step();
  assert.deepEqual(seenByProvider[1].map(c => [c.id, c.dueIn]), [['c1', 9]], 'the open commitment is shown back');
  const kept = lines.filter(([s, f]) => s === 'commit' && f.what === 'kept');
  assert.equal(kept.length, 1, JSON.stringify(lines.filter(([s]) => s === 'act').map(([, f]) => f.order)));
  assert.equal(kept[0][1].lag, 1);
  assert.equal(commitStats(st).keptWithinN, 1);
});
