// preflight.mjs [ARGS…] : the launch preflight by itself (scripts/devnet/load/v1-launch-preflight.mjs: no key, only this machine). One of its checks is red as long as the lines of the key review
// are not renewed (exit 5 = "stale review", and nothing else); its test in the step before is red for that, and behind that red it cannot show the other checks. Here each of them is looked at.
import { spawnSync } from 'node:child_process';
const r = spawnSync(process.execPath, ['--import', './scripts/ci/no-keys-guard.mjs', 'scripts/devnet/load/v1-launch-preflight.mjs', '--json', ...process.argv.slice(2)], { encoding: 'utf8', maxBuffer: 1 << 26 });
let s; try { s = JSON.parse(r.stdout); } catch { console.log(`BAD the preflight gives no report: exit ${r.status}: ${`${r.stderr}${r.stdout}`.slice(-600)}`); process.exit(1); }
let bad = s.checks.length === 0;
for (const c of s.checks) {
  const stale = c.id === 'key-scan' && c.exitCode === 5, good = stale || c.status === 'PASS' || c.status === 'INFO'; if (!good) bad = true;
  console.log(`${good ? 'ok ' : 'BAD'} ${c.id}: ${c.status}, exit ${c.exitCode}, ${c.duration_ms} ms: ${c.detail}${stale ? ' (expected: old lines of the key review, and nothing else)' : ''}`);
  if (!good) for (const l of c.tail ?? []) console.log(`      ${l}`);
}
process.exit(bad ? 1 : 0);
