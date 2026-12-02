#!/usr/bin/env node
// test-gaps-30 (#420 follow-up): audit one package's lockfile and say plainly what was found — or that the audit could not
// run. Usage: node scripts/ci/audit-lockfile.mjs <package-dir> [--level moderate]. Reads only package-lock.json
// (`npm audit --package-lock-only`: no install needed, so CI runs it before any build and a new advisory is red in
// seconds). Exit 0 clean, 1 a finding, 2 the audit did not run (scripts/ci/audit-verdict.mjs).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditVerdict } from './audit-verdict.mjs';

const args = process.argv.slice(2);
const li = args.indexOf('--level');
const level = li >= 0 ? args[li + 1] : 'moderate';
const dir = args.find((a, i) => !a.startsWith('--') && (li < 0 || i !== li + 1));
if (!dir) { console.error('usage: node scripts/ci/audit-lockfile.mjs <package-dir> [--level moderate]'); process.exit(2); }
let lock = null;
try { lock = JSON.parse(readFileSync(join(dir, 'package-lock.json'), 'utf8')); } catch (e) {
  console.log(`::error file=${dir}/package-lock.json::no readable package-lock.json in ${dir} (${e.code ?? e.message}); the audit cannot run.`);
  process.exit(2);
}
const r = spawnSync('npm', ['audit', '--json', '--package-lock-only', `--audit-level=${level}`], { cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20 });
if (r.error) { console.log(`::error::npm could not be started for ${dir} (${r.error.code ?? r.error.message}); the audit cannot run.`); process.exit(2); }
const v = auditVerdict(r.stdout, { lock, dir, level });
for (const l of v.lines) console.log(l);
// (npm's own exit says only "found or failed"; the verdict decides — but a clean verdict with a failed npm is not clean)
if (v.code === 0 && r.status !== 0) { console.log(`::error::npm audit exited ${r.status} for ${dir} with a clean report; treated as not run.`); process.exit(2); }
process.exit(v.code);
