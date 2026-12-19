#!/usr/bin/env node
// test-gaps-29: the last step of a CI job that starts browsers under scripts/browser/mute-belt.mjs. Reads the belt's log
// and fails (exit 1) unless
//   - every script the job runs (`node <name>.mjs` in the job's steps, from --dir) that launches a browser
//     (it imports playwright-core and calls .launch( / .launchPersistentContext() logged at least one launch, and
//   - every launch logged is muted (its browser's command line, read over CDP, has --mute-audio).
// A script that ran no browser because an earlier step failed fails here too (its line is missing) — the job is red then
// anyway. Reads files only.
//   node scripts/browser/mute-belt-report.mjs --log FILE --workflow .github/workflows/ci.yml --job walletless-demo --dir permutation-gateway/demo [--shard 1/3]
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

/** The text of job `job` in a workflow (from `  job:` to the next job at the same indent). */
export function jobText(workflow, job) {
  const lines = workflow.split('\n'), i = lines.findIndex(l => l === `  ${job}:`);
  if (i < 0) return null;
  const end = lines.findIndex((l, k) => k > i && /^ {2}[\w-]+:\s*$/.test(l));
  return lines.slice(i, end < 0 ? undefined : end).join('\n');
}
/** The `node <x>.mjs` scripts a job's text runs (comments left out), in order, once each. */
export function scriptsRun(text) {
  const out = [];
  for (const l of text.split('\n')) {
    const code = l.replace(/(^|\s)#.*$/, '');
    for (const m of code.matchAll(/\bnode\s+(?:--\S+\s+)*([\w./-]+\.mjs)\b/g)) if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}
/**
 * ci-throughput (12-08): a sharded job (`strategy.matrix.shard`) runs only the steps whose `if:` is
 * `matrix.shard == '<this shard>'` / `matrix.shard != '<another shard>'` (alone or `&& (…)`); the job text of the steps
 * shard `shard` runs. A step with any other `if:` is kept (expected), so a shard rule this does not read fails loudly.
 */
export function shardText(text, shard) {
  const [head, ...steps] = text.split(/\n(?= {6}- )/);
  const keep = steps.filter(st => {
    const cond = /\n {8}if: (.*)/.exec(st)?.[1];
    const m = cond && /^matrix\.shard (==|!=) '([^']+)'(?: && \(.*\))?$/.exec(cond.trim());
    if (!m) return true;
    return m[1] === '==' ? m[2] === shard : m[2] !== shard;
  });
  return [head, ...keep].join('\n');
}
/** Whether a script's source starts a browser itself. */
// (the method in a character class: the static scan reads a regex literal's `.launch(` as a call)
export const launches = src => /from\s+['"]playwright(?:-core)?['"]/.test(src) && /[.]launch(?:PersistentContext)?\s*[(]/.test(src);
/** The verdict over the log's rows for the expected scripts: {ok, lines: [...]} */
export function verdict(rows, expected) {
  const lines = [], bad = [];
  for (const r of rows.filter(r => !r.muted)) bad.push(`UNMUTED browser from ${r.script} (pid ${r.pid}, ${r.method}): ${r.error ?? (r.argv ?? []).join(' ')}`);
  for (const s of expected) {
    const n = rows.filter(r => r.script === s.split('/').at(-1)).length;
    if (n === 0) bad.push(`no launch of ${s} was checked (did it run under NODE_OPTIONS=--import=…/mute-belt.mjs?)`);
    else lines.push(`ok   ${s}: ${n} browser launch(es), all with --mute-audio`);
  }
  if (!rows.length) bad.push('the belt logged nothing');
  return { ok: bad.length === 0, lines: [...lines, ...bad.map(b => `FAIL ${b}`)] };
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const { values: o } = parseArgs({ options: { log: { type: 'string' }, workflow: { type: 'string' }, job: { type: 'string' }, dir: { type: 'string' }, shard: { type: 'string' } } });
  const rows = o.log && existsSync(o.log) ? readFileSync(o.log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  const whole = jobText(readFileSync(o.workflow, 'utf8'), o.job);
  if (!whole) { console.error(`mute-belt-report: no job ${o.job} in ${o.workflow}`); process.exit(1); }
  const text = o.shard ? shardText(whole, o.shard) : whole;
  const expected = scriptsRun(text).filter(s => s !== 'mute-belt-report.mjs' && existsSync(join(o.dir, s)) && launches(readFileSync(join(o.dir, s), 'utf8')));
  const v = verdict(rows, expected);
  console.log(v.lines.join('\n'));
  console.log(v.ok ? `\nmute-belt: ${rows.length} browser launch(es) by ${expected.length} script(s), every one muted` : '\nmute-belt: FAILED');
  process.exit(v.ok ? 0 : 1);
}
