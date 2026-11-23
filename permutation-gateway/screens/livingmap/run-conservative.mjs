// Living map (workstream 07): run the web tests the key-free CI leaves out CONSERVATIVELY, one file at a time, each
// under the key-refusing guard (screens/codex/no-key-node.mjs: any key operation fails the run).
//
// scripts/ci/node-key-tests.txt lists, under "by the scan through src/", the test files whose import closure reaches
// a file that names a key API (a call is not proven). CI never runs them. Most of the map's own tests are in that
// list, so a change to the map is checked here: the same files, the same guard, before and after.
//
// Run from the repository root:
//   node permutation-gateway/screens/livingmap/run-conservative.mjs [--out <file.json>] [--only <substring>] [--cap 300]
// Prints one line per file and a summary; exit code 1 if any file failed that is not named in --known <file.json>
// (a result file of an earlier run: its failures are "known").
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out'), only = arg('only'), cap = Number(arg('cap', 300)) * 1000, knownPath = arg('known');

/** The web test files of the registry's conservative section, in its order. */
export function conservativeWebTests(text) {
  const files = [];
  let on = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('# by the scan through src/')) { on = true; continue; }
    if (line.startsWith('# unfollowed')) { on = false; continue; }
    if (on && /\/test\/web-.*\.test\.mjs$/.test(line.trim())) files.push(line.trim());
  }
  return files;
}

const files = conservativeWebTests(readFileSync(resolve(ROOT, 'scripts/ci/node-key-tests.txt'), 'utf8')).filter(f => !only || f.includes(only));
const known = new Set(knownPath ? JSON.parse(readFileSync(resolve(knownPath), 'utf8')).results.filter(r => !r.ok).map(r => r.file) : []);
const results = [];
function run(file) {
  const t0 = Date.now();
  // (the runner starts another process for the test file, and a runner stopped at the cap would leave that one
  // running with no parent. It is started through run-group.mjs, `detached`: that one leads a process group of its
  // own with the runner and the test process in it. At the cap it is told to end and ends its whole group;
  // whatever is left of the group is stopped here when it has ended; and where THIS tool is ended from outside —
  // it waits here and hears nothing meanwhile — run-group.mjs finds its parent gone and ends its group itself.
  // 2026-11-23, after two other tools of this folder had left such processes behind, and after the check of that
  // night had ended this one by an interrupt and found its runner and its test process left)
  const GUARD = './permutation-gateway/screens/codex/no-key-node.mjs';
  const r = spawnSync(process.execPath, ['--import', GUARD, './permutation-gateway/screens/livingmap/run-group.mjs', String(cap / 1000 + 5), String(process.pid), process.execPath, '--import', GUARD, '--test', file], { cwd: ROOT, encoding: 'utf8', timeout: cap, maxBuffer: 64 * 2 ** 20, detached: true });
  try { if (r.pid > 0) process.kill(-r.pid, 'SIGKILL'); } catch { /* the group has ended */ }
  const text = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  const num = name => { const m = new RegExp(`^# ${name} (\\d+)`, 'm').exec(text); return m ? Number(m[1]) : null; };
  return { file, ok: r.status === 0, exit: r.status, signal: r.signal ?? null, tests: num('tests'), pass: num('pass'), fail: num('fail'), ms: Date.now() - t0,
    keyRefused: /Prohibited key operation|Prohibited private-key import/.test(text), firstFailure: (/^not ok \d+ - (.*)$/m.exec(text) ?? [])[1] ?? null };
}
for (const file of files) {
  let res = run(file);
  // (a file that fails without a key refusal and is not a known failure is run twice more, alone as before: a test that
  // only fails on a crowded machine passes then, and is reported as flaky with what it failed on)
  if (!res.ok && !res.keyRefused && !known.has(file)) {
    const first = res.firstFailure;
    for (let i = 0; i < 2 && !res.ok; i++) res = run(file);
    if (res.ok) res = { ...res, flaky: true, failedOnce: first };
  }
  results.push(res);
  console.log(`${res.ok ? 'ok  ' : 'FAIL'} ${file}  tests ${res.tests ?? '?'} pass ${res.pass ?? '?'} fail ${res.fail ?? '?'} ${res.ms} ms${res.keyRefused ? '  [key operation refused]' : ''}${res.flaky ? `  [flaky: failed once on "${res.failedOnce}", then passed]` : ''}${res.ok ? '' : `  ${res.firstFailure ?? (res.signal ? `signal ${res.signal}` : '')}`}`);
}
const failed = results.filter(r => !r.ok), fresh = failed.filter(r => !known.has(r.file));
const summary = { at: new Date().toISOString(), files: results.length, ok: results.length - failed.length, failed: failed.length, newFailures: fresh.map(r => r.file), tests: results.reduce((a, r) => a + (r.tests ?? 0), 0), pass: results.reduce((a, r) => a + (r.pass ?? 0), 0) };
console.log(`\n${summary.files} files: ${summary.ok} ok, ${summary.failed} failed${knownPath ? ` (${fresh.length} not in --known)` : ''}; ${summary.pass}/${summary.tests} tests pass`);
if (out) { mkdirSync(dirname(resolve(out)), { recursive: true }); writeFileSync(resolve(out), JSON.stringify({ summary, results }, null, 1)); }
process.exit((knownPath ? fresh.length : failed.length) ? 1 : 0);
