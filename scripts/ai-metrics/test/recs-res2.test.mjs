// recs-res2-mcp2 (2026-12-02): Q-RES2-4 (a) — under ⑬ `--plan` the plan's steps are the commitments (the log says so once
// per world: `commit` / `plan-steps`), so a plan game's commit log is read as that, not as "0 made"; and
// D-item13-residents-local-6 — a plan not made because its first step would stop it at once (no `left`) is counted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { withTurns, commitLog, leftOut } from '../lib.mjs';
import { main } from '../civbench-metrics.mjs';

const PLAN_GAME = [
  { step: 'commit', what: 'plan-steps', bell: 5, why: 'under --plan my plan\'s steps are my commitments' },
  { step: 'plan', what: 'made', plan: 'P1', steps: ['Build:0#1', 'Harvest'], left: [{ name: 'Build', item: 3, copy: 2, missing: { Food: 40 }, turns: 14, why: 'x' }] },
  { step: 'act', bell: 6, plan: 'P1', planStep: 0, order: 'Build', outcome: 'landed' },
  { step: 'commit', what: 'refused', bell: 7, commit: 'Build', why: 'under --plan the plan\'s steps are my commitments: no separate commitment is taken' },
  { step: 'plan', what: 'not-made', why: 'its first step (WideClaim) would stop it at once: a touch first' },
  { step: 'plan', what: 'not-made', why: 'no step my village can pay for within the plan\'s window', left: [] },
];

test('Q-RES2-4: a plan game\'s commit log is marked byPlan; a log without the line is as before', () => {
  const c = commitLog(withTurns(PLAN_GAME));
  assert.equal(c.byPlan, true); assert.equal(c.made, 0); assert.equal(c.refused, 1);
  const plain = commitLog(withTurns([{ step: 'commit', what: 'made', bell: 3, id: 'c1' }, { step: 'commit', what: 'kept', bell: 5, id: 'c1', lag: 2 }]));
  assert.equal(plain.byPlan, undefined); assert.deepEqual([plain.made, plain.kept, plain.keptWithinN], [1, 1, 1]);
});

test('D-item13-6: plans not made are counted with or without `left`', () => {
  const lo = leftOut(withTurns(PLAN_GAME));
  assert.deepEqual([lo.plans, lo.notMade, lo.steps], [1, 2, 1]);
  assert.deepEqual(lo.missingBy, { Food: 1 });
});

test('Q-RES2-4: the report says the plan\'s steps are the commitments instead of "made 0"', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'recs-res2-'));
  writeFileSync(path.join(dir, 'decisions.jsonl'), PLAN_GAME.map(r => JSON.stringify(r)).join('\n') + '\n');
  const out = [];
  assert.equal(await main([dir], s => out.push(s)), 0);
  const text = out.join('\n');
  assert.match(text, /commit log: under a plan the plan's steps are the commitments \(above: commitments \d+, RAG@10 [^)]+\); a provider's own were not taken \(refused 1\)/);
  assert.doesNotMatch(text, /commit log: made 0/);
  assert.match(text, /2 plan\(s\) not made/);
});
