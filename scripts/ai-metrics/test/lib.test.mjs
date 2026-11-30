// scripts/ai-metrics: the pure metrics on hand-made logs in the shapes ⑬'s runner writes (lib.mjs header).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseLines, withTurns, monitoring, followThrough, analyse, total, domainOf, commitLog } from '../lib.mjs';
import { main, findLogs } from '../civbench-metrics.mjs';

const jl = rows => rows.map(r => JSON.stringify(r)).join('\n') + '\n';
const tag = rows => withTurns(rows);

test('unreadable lines are counted, not guessed', () => {
  const { lines, bad } = parseLines('{"step":"a","bell":1}\nnot json\n[1,2]\n\n{"step":"b"}\n');
  assert.equal(lines.length, 2);
  assert.equal(bad, 2);
});

test('a line without a bell takes the last bell; a made plan takes the next one', () => {
  const t = tag([{ step: 'quiet', bell: 4 }, { step: 'mcp', tool: 'get_village_status' }, { step: 'plan', what: 'made', plan: 'P', steps: ['Build:0#1'] }, { step: 'decide', bell: 5 }]);
  assert.deepEqual(t.map(x => x.turn), [4, 4, 5, 5]);
  assert.equal(tag([{ step: 'start' }])[0].turn, null);
});

test('domains: MCP errors are not looks; step names and tools map to their domain', () => {
  assert.equal(domainOf({ step: 'mcp', tool: 'get_village_status', isError: false }), 'own');
  assert.equal(domainOf({ step: 'mcp', tool: 'get_village_status', isError: true }), null);
  assert.equal(domainOf({ step: 'goals' }), 'win');
  assert.equal(domainOf({ step: 'mcp', tool: 'get_world_goals' }), 'win');
  assert.equal(domainOf({ step: 'territory' }), 'land');
  assert.equal(domainOf({ step: 'decide' }), 'own', 'a decide line carries what the resident saw of its own village');
  assert.equal(domainOf({ step: 'quiet' }), null);
});

test('monitoring: a look covers the turns after it (window), never the turns before it', () => {
  // turns 0..20, one win look at turn 10: turns 0–9 blind (no look yet), 10–15 covered with window 5, 16–20 blind
  const rows = [{ step: 'quiet', bell: 0 }, { step: 'goals', bell: 10 }, { step: 'quiet', bell: 20 }];
  const m = monitoring(tag(rows), { window: 5 });
  assert.equal(m.turns, 21);
  assert.equal(m.domains.win.lookTurns, 1);
  assert.equal(m.domains.win.firstLook, 10);
  assert.equal(m.domains.win.maxGap, 10, 'turns 0–9 and 11–20: ten turns each without a look');
  assert.equal(m.domains.win.blindPct, Math.round(1000 * 15 / 21) / 10);
  assert.equal(m.domains.own.blindPct, 100, 'never looked: blind the whole span');
  assert.equal(m.domains.own.maxGap, 21);
  assert.equal(monitoring(tag([{ step: 'start' }])).turns, 0);
});

test('follow-through: steps within n of the plan, refusals, stops, replaces and censoring', () => {
  const rows = [
    { step: 'plan', what: 'made', plan: 'A', replaces: null, steps: ['s0', 's1', 's2', 's3'] },
    { step: 'decide', bell: 10 },
    { step: 0, what: 'settled', plan: 'A', outcome: 'landed' },                       // the older executor line
    { step: 'decide', bell: 11 },
    { step: 'plan', what: 'settled', plan: 'A', planStep: 1, outcome: 'refused' },
    { step: 'decide', bell: 13 },
    { step: 'plan', what: 'settled', plan: 'A', planStep: 1, outcome: 'landed' },
    { step: 'decide', bell: 40 },
    { step: 'plan', what: 'reconciled', plan: 'A', planStep: 2, outcome: 'landed' },  // after its n turns
    { step: 'plan', what: 'made', plan: 'B', replaces: 'A', steps: ['t0', 't1'] },  // A is replaced: s3 abandoned
    { step: 'decide', bell: 41 },
    { step: 'plan', what: 'settled', plan: 'B', planStep: 0, outcome: 'landed' },
    { step: 'quiet', bell: 45 },                                                      // log ends: B's t1 censored
  ];
  const f = followThrough(tag(rows), { n: 3 });
  assert.equal(f.plans, 2);
  assert.equal(f.stopped, 1, 'A replaced by B');
  // A: s0 (lag 0), s1 (lag 3), s2 (lag 30) counted (index < 3); B: t0 (lag 0); B t1 not landed and 41+3 ≤ 45? no: 44 ≤ 45 → counted
  assert.equal(f.censored, 0);
  assert.equal(f.commitments, 5);
  assert.equal(f.executedAtN, 3);
  assert.equal(f.ragAtN, 0.6);
  assert.equal(f.ever, 4);
  assert.equal(f.refused, 1);
  assert.equal(f.abandoned, 0, 'B is not stopped: its t1 is unexecuted, not abandoned');
  assert.deepEqual(f.lag, { p50: 0, max: 30 });
  assert.equal(f.firstStepAtN, 2);
  const g = followThrough(tag(rows), { n: 10 });
  assert.equal(g.censored, 1, 'with n 10, B\'s t1 could still land after turn 45: not counted');
  assert.equal(g.commitments, 4 + 1, 'A: four steps (s3 abandoned), B: t0');
  assert.equal(g.abandoned, 1);
  assert.equal(g.executedAtN, 3, 's0, s1, t0 (s2 landed 30 turns late)');
});

test('a plan step landed twice keeps its first turn; lines of unknown plans are ignored', () => {
  const rows = [
    { step: 'plan', what: 'made', plan: 'A', steps: ['s0'] }, { step: 'decide', bell: 1 },
    { step: 'plan', what: 'settled', plan: 'A', planStep: 0, outcome: 'landed' }, { step: 'decide', bell: 30 },
    { step: 'plan', what: 'reconciled', plan: 'A', planStep: 0, outcome: 'landed' },
    { step: 'plan', what: 'settled', plan: 'Z', planStep: 0, outcome: 'landed' },
  ];
  const f = followThrough(tag(rows), { n: 5 });
  assert.equal(f.executedAtN, 1);
  assert.equal(f.lag.max, 0);
  assert.equal(f.plans, 1);
});

test('totals recompute the rates from the sums', () => {
  const a = analyse(jl([{ step: 'plan', what: 'made', plan: 'A', steps: ['x'] }, { step: 'goals', bell: 0 }, { step: 'plan', what: 'settled', plan: 'A', planStep: 0, outcome: 'landed' }, { step: 'quiet', bell: 9 }]), { n: 2, window: 0 });
  const b = analyse(jl([{ step: 'plan', what: 'made', plan: 'B', steps: ['y'] }, { step: 'quiet', bell: 0 }, { step: 'plan', what: 'stopped', plan: 'B' }, { step: 'quiet', bell: 9 }]), { n: 2, window: 0 });
  const t = total([a, b]);
  assert.equal(t.turns, 20);
  assert.equal(t.commitments, 2);
  assert.equal(t.ragAtN, 0.5);
  assert.equal(t.abandoned, 1);
  assert.equal(t.domains.win.lookTurns, 1);
  assert.equal(t.domains.win.blindPct, 95, '19 of 20 turns: window 0 covers only the look\'s own turn');
});

// Q-TG15-1 (fix-ai-metrics-total): total() sums each log's exact blind-turn count. It used to rebuild it from the
// per-log percent already rounded to 0.1, which drifts for logs over ~1,000 turns: 16 + 12 blind turns in two
// 10,000-turn logs = 28/20,000 = 0.14 % (shown 0.1 %), not 0.2 %.
test('TOTAL blind % sums exact blind turns, not rounded per-log percents', () => {
  const log = (span, blind) => ({ monitoring: monitoring(tag(Array.from({ length: span }, (_, t) => ({ step: t < blind ? 'quiet' : 'decide', bell: t }))), { window: 0 }),
    followThrough: followThrough([], {}) });
  const a = log(10000, 16), b = log(10000, 12);
  assert.deepEqual([a.monitoring.domains.own.blindTurns, b.monitoring.domains.own.blindTurns], [16, 12]);
  assert.deepEqual([a.monitoring.domains.own.blindPct, b.monitoring.domains.own.blindPct], [0.2, 0.1]);
  const t = total([a, b]);
  assert.equal(t.domains.own.blindPct, 0.1, '28 of 20,000 turns = 0.14 %');
  assert.equal(t.domains.own.blindTurns, undefined, 'the total keeps its old shape');
  assert.equal(t.domains.own.maxGap, 16, 'the longest gap of either log');
});

test('the command: files and directories, symbolic links not followed, bad options refused', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'ai-metrics-'));
  mkdirSync(path.join(d, 'r1'));
  writeFileSync(path.join(d, 'r1', 'decisions.jsonl'), jl([{ step: 'quiet', bell: 0 }, { step: 'goals', bell: 1 }]));
  writeFileSync(path.join(d, 'r1', 'other.jsonl'), jl([{ step: 'quiet', bell: 0 }]));
  symlinkSync(path.join(d, 'r1'), path.join(d, 'link'));
  assert.deepEqual(findLogs(d), [path.join(d, 'r1', 'decisions.jsonl')]);
  const out = [];
  assert.equal(main(['--json', d], s => out.push(s)), 0);
  const j = JSON.parse(out[0]);
  assert.equal(j.total.logs, 1);
  assert.equal(j.logs[0].monitoring.domains.win.lookTurns, 1);
  const txt = [];
  main([d], s => txt.push(s));
  assert.match(txt.join('\n'), /TOTAL 1 logs, 2 turns/);
  assert.throws(() => main(['--n', '0', d], () => {}), /--n/);
  assert.throws(() => main([], () => {}), /decisions\.jsonl/);
});

test('commit log (civbench-impl): kept within N of the closed commitments; open ones censored; absent without commit lines', () => {
  const log = [{ step: 'decide', bell: 10 }, { step: 'commit', what: 'made', bell: 10, id: 'c1' }, { step: 'commit', what: 'made', bell: 10, id: 'c2' }, { step: 'commit', what: 'made', bell: 11, id: 'c3' },
    { step: 'commit', what: 'made', bell: 12, id: 'c4' }, { step: 'commit', what: 'refused', bell: 12 }, { step: 'commit', what: 'kept', bell: 12, id: 'c1', lag: 2 }, { step: 'commit', what: 'kept', bell: 23, id: 'c3', lag: 12 },
    { step: 'commit', what: 'missed', bell: 21, id: 'c2' }];
  const c = commitLog(withTurns(log), { n: 10 });
  assert.deepEqual(c, { n: 10, made: 4, kept: 2, keptWithinN: 1, missed: 1, dropped: 0, refused: 1, open: 1, rate: 0.333, lag: { p50: 2, max: 12 } });
  assert.equal(commitLog(withTurns([{ step: 'decide', bell: 1 }])), null);
  assert.ok(!('commitLog' in analyse(jl([{ step: 'decide', bell: 1 }]))), 'a log without commit lines: the analysis as before');
  assert.equal(analyse(jl(log)).commitLog.made, 4);
});

test('item ㉒: a model resident\'s spend (model lines, priced with --prices) and the plan steps left out as unaffordable; absent otherwise', async () => {
  const { modelUsage, leftOut } = await import('../lib.mjs');
  const log = [{ step: 'decide', bell: 5 }, { step: 'model', what: 'provider', name: 'm' }, { step: 'model', bell: 5, call: 1, inputTokens: 1000, outputTokens: 200, cacheReadTokens: 300, cacheWriteTokens: 0 },
    { step: 'model', bell: 6, call: 2, inputTokens: 900, outputTokens: 100, cacheReadTokens: 300, cacheWriteTokens: 0, bad: true },
    { step: 'plan', what: 'made', plan: 'p1', steps: ['Build:0#1'], left: [{ name: 'Build', item: 3, missing: { Wood: 135 } }, { name: 'Muster', missing: { spearmen: 100 } }] },
    { step: 'plan', what: 'not-made', left: [{ name: 'Train', missing: { Food: 20, Ore: 5 } }] }];
  const t = withTurns(log);
  assert.deepEqual(modelUsage(t, { prices: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 } }), { calls: 2, estimated: false, bad: 1, inputTokens: 1900, outputTokens: 300, cacheReadTokens: 600, cacheWriteTokens: 0, dollars: 0.0137 });
  assert.equal(modelUsage(t).dollars, undefined);
  assert.deepEqual(leftOut(t), { plans: 1, notMade: 1, steps: 3, missingBy: { Wood: 1, spearmen: 1, Food: 1, Ore: 1 } });
  const a = analyse(jl(log));
  assert.equal(a.model.calls, 2); assert.equal(a.leftOut.steps, 3);
  const none = analyse(jl([{ step: 'decide', bell: 1 }]));
  assert.ok(!('model' in none) && !('leftOut' in none), 'a log without them: the analysis as before');
  assert.equal(domainOf({ step: 'paths', bell: 1 }), 'win', 'the every-path line is a win look');
});
