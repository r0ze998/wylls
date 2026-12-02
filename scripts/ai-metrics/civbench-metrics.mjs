#!/usr/bin/env node
// CivBench-style metrics over AI residents' decision logs (lib.mjs says what and why). Reads files, prints numbers.
// Starts nothing, reads no network, needs no key. Nothing in the game or in CI runs it: it is run by hand.
//
//   node scripts/ai-metrics/civbench-metrics.mjs [--window 10] [--n 10] [--json] <decisions.jsonl | directory> …
//
// A directory is searched for files named decisions.jsonl (not following symbolic links).
import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { analyse, total } from './lib.mjs';

export function findLogs(p, out = []) {
  const st = lstatSync(p);
  if (st.isSymbolicLink()) return out;
  if (st.isFile()) { out.push(p); return out; }
  if (st.isDirectory()) for (const e of readdirSync(p).sort()) {
    const q = path.join(p, e), s = lstatSync(q);
    if (s.isDirectory() && !s.isSymbolicLink()) findLogs(q, out);
    else if (s.isFile() && e === 'decisions.jsonl') out.push(q);
  }
  return out;
}

export function main(argv = process.argv.slice(2), print = console.log) {
  const { values: o, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    window: { type: 'string', default: '10' }, n: { type: 'string', default: '10' }, json: { type: 'boolean', default: false }, prices: { type: 'string' } } });
  const window = Number(o.window), n = Number(o.n);
  // (item ㉒) --prices <input>,<output>[,<cacheRead>,<cacheWrite>]: $ per million tokens, to price a model's `model` lines
  let prices = null;
  if (o.prices !== undefined) {
    const v = o.prices.split(',').map(Number);
    if (![2, 4].includes(v.length) || v.some(x => !Number.isFinite(x) || x < 0)) throw new Error('--prices: input,output[,cacheRead,cacheWrite] in $ per million tokens');
    prices = { input: v[0], output: v[1], ...(v.length === 4 ? { cacheRead: v[2], cacheWrite: v[3] } : {}) };
  }
  if (!Number.isSafeInteger(window) || window < 0 || !Number.isSafeInteger(n) || n < 1) throw new Error('--window: a whole number ≥ 0; --n: a whole number ≥ 1');
  if (!positionals.length) throw new Error('give one or more decisions.jsonl files or directories');
  const files = positionals.flatMap(p => findLogs(p));
  const results = files.map(f => ({ file: f, ...analyse(readFileSync(f, 'utf8'), { window, n, prices }) }));
  const sum = total(results);
  if (o.json) { print(JSON.stringify({ window, n, logs: results, total: sum }, null, 1)); return 0; }
  for (const r of results) {
    const m = r.monitoring, f = r.followThrough, d = m.domains;
    const dom = Object.entries(d).map(([k, v]) => `${k} ${v.per100}/100t gap ${v.maxGap} blind ${v.blindPct}%`).join(' · ');
    print(`${r.file}\n  turns ${m.first}–${m.last} (${m.turns}) · ${dom}\n  plans ${f.plans} (stopped ${f.stopped}) · commitments ${f.commitments} (+${f.censored} censored) · RAG@${n} ${f.ragAtN ?? '—'} (${f.executedAtN}) · first step ≤${n} ${f.firstStepAtN}/${f.firstSteps} · ever ${f.ever} · refused ${f.refused} · abandoned ${f.abandoned} · lag p50 ${f.lag.p50 ?? '—'} max ${f.lag.max ?? '—'}${r.badLines ? ` · ${r.badLines} unreadable lines` : ''}`);
    // (civbench-impl: a model resident's commitment log, only when the log has one)
    if (r.model) { const u = r.model; print(`  model: ${u.calls} calls${u.estimated ? ' (DRY: estimated tokens, no model)' : ''} · unusable answers ${u.bad} · tokens in ${u.inputTokens} out ${u.outputTokens} cache read ${u.cacheReadTokens} write ${u.cacheWriteTokens}${u.dollars !== undefined ? ` · $${u.dollars}` : ''}`); }
    if (r.leftOut) { const x = r.leftOut; print(`  left out as unaffordable: ${x.steps} step(s) in ${x.plans} plan(s) · ${x.notMade} plan(s) not made · missing ${Object.entries(x.missingBy).map(([k, v]) => `${k} ×${v}`).join(', ') || '—'}`); }
    if (r.commitLog?.byPlan) print(`  commit log: under a plan the plan's steps are the commitments (above: commitments ${f.commitments}, RAG@${n} ${f.ragAtN ?? '—'}); a provider's own were not taken (refused ${r.commitLog.refused})`);
    if (r.commitLog && (!r.commitLog.byPlan || r.commitLog.made)) { const c = r.commitLog; print(`  commit log: made ${c.made} · kept ${c.kept} (≤${n}: ${c.keptWithinN}) · missed ${c.missed} · dropped ${c.dropped} · refused ${c.refused} · open ${c.open} · rate ${c.rate ?? '—'} · lag p50 ${c.lag.p50 ?? '—'} max ${c.lag.max ?? '—'}`); }
  }
  const dom = Object.entries(sum.domains).map(([k, v]) => `${k} ${v.per100}/100t max gap ${v.maxGap} blind ${v.blindPct}%`).join(' · ');
  print(`TOTAL ${sum.logs} logs, ${sum.turns} turns · ${dom}\n  plans ${sum.plans} (stopped ${sum.stopped}) · commitments ${sum.commitments} (+${sum.censored} censored) · RAG@${n} ${sum.ragAtN ?? '—'} (${sum.executedAtN}) · first step ≤${n} ${sum.firstStepAtN}/${sum.firstSteps} = ${sum.firstStepRate ?? '—'} · ever ${sum.ever} · refused ${sum.refused} · abandoned ${sum.abandoned}`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { process.exitCode = main(); } catch (e) { console.error(`civbench-metrics: ${e.message}`); process.exitCode = 2; }
}
