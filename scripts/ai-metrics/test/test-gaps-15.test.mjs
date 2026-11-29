// test-gaps-15 (#339 civbench-mcp-plan, verify-pr339): the metric definitions at their exact edges, and the edge cases
// verify-pr339 checked by hand (empty log, plan that never moves, truncated last line, `steps: []`, empty directory,
// missing path, bad options), now in PR CI. Pure: hand-made logs, a temp directory, one child `node` for the exit code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withTurns, monitoring, followThrough, analyse, total } from '../lib.mjs';
import { main } from '../civbench-metrics.mjs';

const CLI = fileURLToPath(new URL('../civbench-metrics.mjs', import.meta.url));
const jl = rows => rows.map(r => JSON.stringify(r)).join('\n') + '\n';
const tag = rows => withTurns(rows);
const bells = (from, to, step = 'quiet') => Array.from({ length: to - from + 1 }, (_, i) => ({ step, bell: from + i }));
const made = (plan, steps, extra = {}) => ({ step: 'plan', what: 'made', plan, steps, ...extra });
const landed = (plan, k) => ({ step: 'plan', what: 'settled', plan, planStep: k, outcome: 'landed' });

test('blind %: a look covers exactly `window` turns after it (t − look = window covered, window + 1 blind)', () => {
  // turns 0..30, one own-village look at 10, window 5 → covered 10..15 (6 turns), blind 0..9 and 16..30 (25 turns)
  const m = monitoring(tag([{ step: 'quiet', bell: 0 }, { step: 'decide', bell: 10 }, { step: 'quiet', bell: 30 }]), { window: 5 });
  assert.equal(m.domains.own.blindPct, Math.round(1000 * 25 / 31) / 10);
  // window 0: only the look's own turn
  const z = monitoring(tag([{ step: 'quiet', bell: 0 }, { step: 'decide', bell: 10 }, { step: 'quiet', bell: 30 }]), { window: 0 });
  assert.equal(z.domains.own.blindPct, Math.round(1000 * 30 / 31) / 10);
  // a look every turn: never blind, whatever the window
  assert.equal(monitoring(tag(bells(0, 9, 'decide')), { window: 0 }).domains.own.blindPct, 0);
});

test('looks: per100 counts turns with a look (two looks in one turn = one), `looks` counts lines', () => {
  const m = monitoring(tag([{ step: 'decide', bell: 0 }, { step: 'mcp', tool: 'get_village_status' }, { step: 'observe', bell: 0 }, { step: 'quiet', bell: 9 }]));
  assert.equal(m.domains.own.looks, 3);
  assert.equal(m.domains.own.lookTurns, 1);
  assert.equal(m.domains.own.per100, 10, '1 turn with a look in a 10-turn span');
});

test('max gap = the longest run of turns WITHOUT a look, edges included (lib.mjs; README wording is looser, D-verify-pr339-2)', () => {
  // looks at the first and the last turn of 0..10: the 9 turns between
  assert.equal(monitoring(tag([{ step: 'goals', bell: 0 }, { step: 'goals', bell: 10 }])).domains.win.maxGap, 9);
  // looks on consecutive turns only: 0
  assert.equal(monitoring(tag(bells(0, 5, 'goals'))).domains.win.maxGap, 0);
  // the stretch before the first look counts: span 0..20, looks at 15 and 20 → turns 0..14 = 15
  assert.equal(monitoring(tag([{ step: 'quiet', bell: 0 }, { step: 'goals', bell: 15 }, { step: 'goals', bell: 20 }])).domains.win.maxGap, 15);
  // and the stretch after the last one: span 0..20, look at 0 → turns 1..20 = 20
  assert.equal(monitoring(tag([{ step: 'goals', bell: 0 }, { step: 'quiet', bell: 20 }])).domains.win.maxGap, 20);
});

test('RAG@N: a step landed exactly N turns after the plan counts, N + 1 does not', () => {
  for (const [lag, hit] of [[0, 1], [5, 1], [6, 0]]) {
    const rows = [made('A', ['s0']), { step: 'decide', bell: 10 }, { step: 'quiet', bell: 10 + lag }, landed('A', 0), { step: 'quiet', bell: 40 }];
    const f = followThrough(tag(rows), { n: 5 });
    assert.equal(f.commitments, 1, `lag ${lag}`);
    assert.equal(f.executedAtN, hit, `lag ${lag}`);
    assert.equal(f.ever, 1);
    assert.equal(f.lag.max, lag);
    assert.equal(f.firstStepAtN, hit);
  }
});

test('commitments: only step indexes < N (one action a turn); a 12-step plan at N = 10 commits 10', () => {
  const rows = [made('A', Array.from({ length: 12 }, (_, i) => `s${i}`)), { step: 'decide', bell: 0 }, ...bells(1, 30)];
  const f = followThrough(tag(rows), { n: 10 });
  assert.equal(f.commitments, 10);
  assert.equal(f.executedAtN, 0);
  assert.equal(f.ragAtN, 0);
  assert.equal(followThrough(tag(rows), { n: 20 }).commitments, 12, 'N 20: all 12 (made at 0, log to 30: not censored)');
});

test('censoring: an unlanded step is censored while plan turn + N > the log\'s last turn, counted at = ', () => {
  const rows = last => [made('A', ['s0']), { step: 'decide', bell: 10 }, { step: 'quiet', bell: last }];
  const at = followThrough(tag(rows(15)), { n: 5 }), past = followThrough(tag(rows(14)), { n: 5 });
  assert.deepEqual([at.commitments, at.censored], [1, 0], '10 + 5 = 15 = last turn: the log could see it: an unexecuted commitment');
  assert.deepEqual([past.commitments, past.censored], [0, 1], '10 + 5 > 14: the log ends first: not counted');
  assert.equal(past.ragAtN, null);
  assert.equal(past.firstSteps, 0, 'a censored first step is not a first step either');
  // a landed step is never censored, however late the log ends
  const early = followThrough(tag([made('A', ['s0']), { step: 'decide', bell: 10 }, landed('A', 0)]), { n: 5 });
  assert.deepEqual([early.commitments, early.censored, early.executedAtN], [1, 0, 1]);
  // a stopped plan is never censored: its unlanded steps are abandoned
  const stop = followThrough(tag([made('A', ['s0', 's1']), { step: 'decide', bell: 10 }, { step: 'plan', what: 'stopped', plan: 'A' }]), { n: 5 });
  assert.deepEqual([stop.commitments, stop.censored, stop.abandoned, stop.stopped], [2, 0, 2, 1]);
});

test('outcomes: "failed" counts as refused; a refused-then-landed step is both refused and executed; other outcomes neither', () => {
  const rows = [made('A', ['s0', 's1', 's2']), { step: 'decide', bell: 0 },
    { step: 'plan', what: 'settled', plan: 'A', planStep: 0, outcome: 'failed' },
    { step: 'plan', what: 'settled', plan: 'A', planStep: 1, outcome: 'refused' }, landed('A', 1),
    { step: 'plan', what: 'settled', plan: 'A', planStep: 2, outcome: 'pending' }, ...bells(1, 20)];
  const f = followThrough(tag(rows), { n: 5 });
  assert.deepEqual([f.commitments, f.refused, f.executedAtN, f.ever], [3, 2, 1, 1]);
  // a settled line whose planStep is not a whole number is ignored
  const g = followThrough(tag([made('A', ['s0']), { step: 'decide', bell: 0 }, { step: 'plan', what: 'settled', plan: 'A', planStep: '0', outcome: 'landed' }, ...bells(1, 20)]), { n: 5 });
  assert.equal(g.executedAtN, 0);
  // the older executor line counts only with what: settled
  const h = followThrough(tag([made('A', ['s0']), { step: 'decide', bell: 0 }, { step: 0, what: 'sent', plan: 'A', outcome: 'landed' }, ...bells(1, 20)]), { n: 5 });
  assert.equal(h.executedAtN, 0);
});

test('a made plan takes the NEXT bell: a step landed in that turn has lag 0', () => {
  const t = tag([{ step: 'quiet', bell: 3 }, made('A', ['s0']), { step: 'decide', bell: 7 }, landed('A', 0), { step: 'quiet', bell: 20 }]);
  assert.equal(t[1].turn, 7);
  assert.deepEqual(followThrough(t, { n: 1 }).lag, { p50: 0, max: 0 });
  // a plan made after the last bell has no next bell: it keeps the last one
  assert.equal(tag([{ step: 'quiet', bell: 3 }, made('A', ['s0'])])[1].turn, 3);
});

test('a plan made twice under one id: the second replaces the first (current behaviour; 0 such ids in the 55 logs)', () => {
  const rows = [made('A', ['s0']), { step: 'decide', bell: 0 }, landed('A', 0), made('A', ['t0', 't1']), { step: 'decide', bell: 1 }, ...bells(2, 30)];
  const f = followThrough(tag(rows), { n: 5 });
  assert.equal(f.plans, 1);
  assert.equal(f.commitments, 2);
  assert.equal(f.executedAtN, 0, 'the first plan\'s landed step is lost');
});

test('edge cases: empty log, no bell at all, a plan that never moves, truncated last line, steps []', () => {
  const empty = analyse('');
  assert.deepEqual([empty.lines, empty.badLines, empty.monitoring.turns, empty.followThrough.ragAtN, empty.followThrough.lag.p50], [0, 0, 0, null, null]);
  const nobell = analyse(jl([made('A', ['s0']), landed('A', 0)]));
  assert.equal(nobell.monitoring.turns, 0);
  assert.deepEqual([nobell.followThrough.executedAtN, nobell.followThrough.ever], [0, 1], 'landed but no turn to measure a lag from');
  const still = analyse(jl([made('A', ['s0', 's1']), { step: 'decide', bell: 5 }, { step: 'quiet', bell: 30 }]));
  assert.deepEqual([still.followThrough.commitments, still.followThrough.executedAtN, still.followThrough.firstStepAtN, still.followThrough.firstSteps], [2, 0, 0, 1]);
  const cut = analyse(jl([made('A', ['s0']), { step: 'decide', bell: 5 }, { step: 'quiet', bell: 6 }]) + '{"step":"plan","what":"settled","plan":"A","planStep":0,"outc');
  assert.equal(cut.badLines, 1);
  assert.deepEqual([cut.followThrough.censored, cut.followThrough.commitments], [1, 0], 'the cut line is not read: its step is still open at the log end');
  const none = analyse(jl([made('A', []), { step: 'decide', bell: 0 }, { step: 'quiet', bell: 30 }]));
  assert.deepEqual([none.followThrough.plans, none.followThrough.commitments, none.followThrough.firstSteps], [1, 0, 0]);
  assert.equal(total([]).ragAtN, null);
  assert.equal(total([]).turns, 0);
});

test('the command: an empty directory is TOTAL 0; a missing path and bad options exit 2 with a message; it writes nothing', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'ai-metrics-tg15-'));
  mkdirSync(path.join(d, 'none'));
  const out = [];
  assert.equal(main([path.join(d, 'none')], s => out.push(s)), 0);
  assert.match(out.join('\n'), /^TOTAL 0 logs, 0 turns/m);
  assert.match(out.join('\n'), /RAG@10 — \(0\)/);
  const run = args => { try { return { rc: 0, out: execFileSync(process.execPath, [CLI, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e) { return { rc: e.status, err: String(e.stderr) }; } };
  const missing = run([path.join(d, 'no-such')]);
  assert.equal(missing.rc, 2);
  assert.match(missing.err, /civbench-metrics: .*ENOENT/);
  for (const bad of [['--n', '0'], ['--n', '1.5'], ['--window', '-1'], ['--window', 'x'], []]) {
    const r = run([...bad, ...(bad.length ? [d] : [])]);
    assert.equal(r.rc, 2, `${bad.join(' ') || '(no path)'}`);
    assert.match(r.err, /civbench-metrics: /);
  }
  writeFileSync(path.join(d, 'none', 'decisions.jsonl'), jl([{ step: 'decide', bell: 0 }, { step: 'quiet', bell: 4 }]));
  const ok = run(['--json', d]);
  assert.equal(ok.rc, 0);
  assert.equal(JSON.parse(ok.out).total.turns, 5);
  assert.deepEqual(readdirSync(d).sort(), ['none']);
  assert.deepEqual(readdirSync(path.join(d, 'none')), ['decisions.jsonl'], 'stdout only: no file written');
});

// A REAL BUG (test-gaps-15, not fixed: tests-only run; inbox 2026-11-29-*-test-gaps-15-questions.md, Q-TG15-1).
// total() rebuilds each log's blind turns from its percent ROUNDED to 0.1 (Math.round(blindPct × turns / 100)), so for
// logs longer than ~1,000 turns the TOTAL blind % drifts: two 10,000-turn logs with 16 and 12 blind turns (true 28 of
// 20,000 = 0.14 % → 0.1) print TOTAL 0.2 %. The 55 logs today are ~160 turns each (no visible effect).
test('TOTAL blind % is computed from exact blind turns, not from rounded percents', { todo: 'Q-TG15-1: total() rounds per-log blind % before summing' }, () => {
  const log = (span, blind) => ({ monitoring: monitoring(tag(Array.from({ length: span }, (_, t) => ({ step: t < blind ? 'quiet' : 'decide', bell: t }))), { window: 0 }),
    followThrough: followThrough([], {}) });
  const a = log(10000, 16), b = log(10000, 12);
  assert.deepEqual([a.monitoring.domains.own.blindPct, b.monitoring.domains.own.blindPct], [0.2, 0.1]);
  assert.equal(total([a, b]).domains.own.blindPct, Math.round(1000 * 28 / 20000) / 10);
});
