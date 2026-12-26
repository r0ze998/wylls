// fix-repin-tmp (2026-12-10): repin-node-key-reviewed.mjs never leaves its $TMPDIR/repin-sides-XXXXXX behind.
//   node --import ./scripts/ci/no-keys-guard.mjs --test scripts/ci/repin-tmp-cleanup.test.mjs
// Every run gets its own TMPDIR (a mkdtemp dir), so nothing here reads or removes the real $TMPDIR's entries.
// 1. SIGTERM / SIGINT / SIGHUP while the tool is busy inside its temp dir (a fixture PR tree whose own scanner waits)
//    → the dir is gone and the tool exits 128+signo; the fixture files are untouched.
// 2. a normal run and a refused argument (exit 64) leave no dir behind either; a TMPDIR spelled with `//` runs one
//    worker (a path check once made every worker a new supervisor); REPIN_SIDES_CHILD from a caller → exit 1.
// 3. the start-up sweep: only `repin-sides-` + 6 characters, a real directory, mtime older than 2 h, no live owner
//    (.owner pid + start time) and held by no process (lsof) is removed; everything else stays.
// Fixture text only: nothing generates, derives or signs; the processes started are git, node and ps/lsof (read-only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, copyFileSync, existsSync, readdirSync, utimesSync, symlinkSync, chmodSync } from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const TOOL = path.join(here, 'repin-node-key-reviewed.mjs');
const RV = 'scripts/ci/node-key-reviewed.txt', LIST = 'scripts/ci/node-key-tests.txt';
const HOURS3 = (Date.now() - 3 * 3600 * 1000) / 1000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sidesIn = dir => readdirSync(dir).filter(n => n.startsWith('repin-sides-'));
const hasLsof = !spawnSync('lsof', ['-v'], { encoding: 'utf8' }).error;

// The PR side's own scanner (run by the tool as `<pr tree>/scripts/ci/scan-node-key-tests.mjs --check` with cwd in the
// temp dir): records its pid, then waits until its parent is gone (killed) and exits by itself (40 s at most).
const SLOW_SCANNER = `import { writeFileSync } from 'node:fs';
const parent = process.ppid;
writeFileSync(process.env.REPIN_TEST_SLOW_PID, String(process.pid));
const t0 = Date.now();
setInterval(() => { if (process.ppid !== parent || Date.now() - t0 > 40000) process.exit(0); }, 100);
`;

function fixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'repin-tmpfix-'));
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'repin-tmpdir-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...a) => execFileSync('git', a, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const write = (rel, body) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), body); };
  git('init', '-q', '-b', 'main');
  mkdirSync(path.join(dir, 'scripts/ci'), { recursive: true });
  for (const f of ['scan-node-key-tests.mjs', 'repin-node-key-reviewed.mjs']) copyFileSync(path.join(here, f), path.join(dir, 'scripts/ci', f));
  write('pkg/src/lib.mjs', 'export const add = (a, b) => a + b;\n');
  write('pkg/test/a.test.mjs', "import { add } from '../src/lib.mjs';\nexport const v = add(1, 2);\n");
  write(RV, '# fixture header\n');
  write(LIST, '');
  git('add', '-A', '--', '.');
  const relist = spawnSync(process.execPath, [path.join(dir, 'scripts/ci/scan-node-key-tests.mjs')], { cwd: dir, encoding: 'utf8' });
  assert.equal(relist.status, 0, relist.stderr);
  git('add', '-A', '--', '.'); git('commit', '-q', '-m', 'base');
  const tool = path.join(dir, 'scripts/ci/repin-node-key-reviewed.mjs');
  return { dir, tmp, git, write, tool, rm: () => { rmSync(dir, { recursive: true, force: true }); rmSync(tmp, { recursive: true, force: true }); } };
}
const runEnv = (tmp, extra = {}) => ({ ...process.env, TMPDIR: tmp, ...extra });

for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  test(`${sig} while the tool works inside repin-sides-*: the dir is removed and the tool exits 128+signo`, async () => {
    const f = fixture();
    let slowPid = null;
    try {
      f.git('checkout', '-q', '-b', 'pr');
      f.write('scripts/ci/scan-node-key-tests.mjs', SLOW_SCANNER);
      f.git('add', '-A', '--', '.'); f.git('commit', '-q', '-m', 'pr: a scanner that waits');
      f.git('checkout', '-q', 'main');
      const before = [RV, LIST].map(r => readFileSync(path.join(f.dir, r), 'utf8'));
      const pidFile = path.join(f.dir, 'slow.pid');
      const child = spawn(process.execPath, [f.tool, '--main', 'main', '--pr', 'pr'], { cwd: f.dir, env: runEnv(f.tmp, { REPIN_TEST_SLOW_PID: pidFile }), stdio: ['ignore', 'pipe', 'pipe'] });
      let err = '';
      child.stderr.on('data', d => { err += d; });
      child.stdout.resume();
      const exited = new Promise(r => child.on('exit', (code, signal) => r({ code, signal })));
      for (let i = 0; i < 600 && !existsSync(pidFile); i++) await sleep(50);
      assert.ok(existsSync(pidFile), `the PR tree's scanner started inside the temp dir (stderr: ${err})`);
      slowPid = Number(readFileSync(pidFile, 'utf8'));
      const made = sidesIn(f.tmp);
      assert.equal(made.length, 1, 'one repin-sides-* dir while the tool runs');
      assert.ok(existsSync(path.join(f.tmp, made[0], 'pr')) && existsSync(path.join(f.tmp, made[0], 'main')), 'both trees were extracted into it');
      child.kill(sig);
      const { code, signal } = await exited;
      assert.equal(signal, null);
      assert.equal(code, 128 + os.constants.signals[sig]);
      assert.deepEqual(sidesIn(f.tmp), [], 'the temp dir is gone after the signal');
      assert.deepEqual([RV, LIST].map(r => readFileSync(path.join(f.dir, r), 'utf8')), before, 'fixture files untouched');
      // the waiting scanner sees its parent gone and exits on its own
      let alive = true;
      for (let i = 0; i < 100 && alive; i++) { try { process.kill(slowPid, 0); await sleep(50); } catch { alive = false; } }
      assert.equal(alive, false, 'the orphaned fixture scanner exited');
      slowPid = null;
    } finally {
      if (slowPid) { const cmd = spawnSync('ps', ['-o', 'command=', '-p', String(slowPid)], { encoding: 'utf8' }).stdout; if (cmd.includes(f.dir) || cmd.includes('repin-sides-')) { try { process.kill(slowPid, 'SIGKILL'); } catch {} } }
      f.rm();
    }
  });
}

// verify-pr680: a process the worker started (a tar still extracting, a scanner) used to run on after a signal to the
// supervisor alone (a command timeout) and keep writing into the dir while it was removed: ENOTEMPTY → uncaught throw,
// exit 1, the dir left behind. The PR side's scanner here writes into its cwd (inside the dir) for up to 8 s and only
// stops when it is signalled; the supervisor now signals the worker's descendants and retries the removal.
const WRITING_SCANNER = `import { writeFileSync, mkdirSync } from 'node:fs';
writeFileSync(process.env.REPIN_TEST_SLOW_PID, String(process.pid));
const t0 = Date.now();
for (let i = 0; Date.now() - t0 < 8000; i++) { try { mkdirSync('w/' + (i % 50), { recursive: true }); writeFileSync('w/' + (i % 50) + '/f' + i, 'x'); } catch {} }
`;
test('SIGTERM to the supervisor alone while a descendant still writes into repin-sides-*: exit 143, the dir is gone, the writer stopped', async () => {
  const f = fixture();
  let slowPid = null;
  try {
    f.git('checkout', '-q', '-b', 'pr');
    f.write('scripts/ci/scan-node-key-tests.mjs', WRITING_SCANNER);
    f.git('add', '-A', '--', '.'); f.git('commit', '-q', '-m', 'pr: a scanner that keeps writing');
    f.git('checkout', '-q', 'main');
    const pidFile = path.join(f.dir, 'slow.pid');
    const child = spawn(process.execPath, [f.tool, '--main', 'main', '--pr', 'pr'], { cwd: f.dir, env: runEnv(f.tmp, { REPIN_TEST_SLOW_PID: pidFile }), stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', d => { err += d; });
    child.stdout.resume();
    const exited = new Promise(r => child.on('exit', (code, signal) => r({ code, signal })));
    for (let i = 0; i < 600 && !existsSync(pidFile); i++) await sleep(50);
    assert.ok(existsSync(pidFile), `the writing scanner started (stderr: ${err})`);
    slowPid = Number(readFileSync(pidFile, 'utf8'));
    await sleep(300);
    child.kill('SIGTERM');
    const { code, signal } = await exited;
    assert.equal(signal, null);
    assert.equal(code, 143, err);
    assert.deepEqual(sidesIn(f.tmp), [], 'the temp dir is gone after the signal');
    let alive = true;
    for (let i = 0; i < 40 && alive; i++) { try { process.kill(slowPid, 0); await sleep(50); } catch { alive = false; } }
    assert.equal(alive, false, 'the writer got the signal too (not left running)');
    slowPid = null;
  } finally {
    if (slowPid) { const cmd = spawnSync('ps', ['-o', 'command=', '-p', String(slowPid)], { encoding: 'utf8' }).stdout; if (cmd.includes(f.dir) || cmd.includes('repin-sides-')) { try { process.kill(slowPid, 'SIGKILL'); } catch {} } }
    f.rm();
  }
});

// verify-680-delta2: a signal that reaches the WORKER alone (a kill by pid), or the worker before the supervisor, while
// a `tar -xf` (or the scanner) still writes into the dir: the orphaned writer kept writing and the dir was left
// (ENOTEMPTY). The fake tar (first on PATH) writes files into its -C dir for up to 8 s, then runs the real tar; the
// writing scanner does the same in its cwd. Each records "pid ppid" (ppid = the worker) when it starts.
const FAKE_TAR = realTar => `#!/bin/sh
dest=""; prev=""
for a in "$@"; do [ "$prev" = "-C" ] && dest="$a"; prev="$a"; done
[ -f "$REPIN_TEST_SLOW_PID" ] || echo "$$ $PPID" > "$REPIN_TEST_SLOW_PID"
i=0; end=$(( $(date +%s) + 8 ))
while [ "$(date +%s)" -lt "$end" ]; do mkdir -p "$dest/w$((i % 50))"; echo x > "$dest/w$((i % 50))/f$i"; i=$((i + 1)); done
exec ${realTar} "$@"
`;
const WRITING_SCANNER_PPID = `import { writeFileSync, mkdirSync } from 'node:fs';
writeFileSync(process.env.REPIN_TEST_SLOW_PID, process.pid + ' ' + process.ppid);
const t0 = Date.now();
for (let i = 0; Date.now() - t0 < 8000; i++) { try { mkdirSync('w/' + (i % 50), { recursive: true }); writeFileSync('w/' + (i % 50) + '/f' + i, 'x'); } catch {} }
`;
const REAL_TAR = spawnSync('sh', ['-c', 'command -v tar'], { encoding: 'utf8' }).stdout.trim();
for (const phase of ['tar', 'scanner']) for (const target of ['worker', 'both']) {
  test(`SIGTERM to ${target === 'worker' ? 'the worker alone (by pid)' : 'the worker, then the supervisor'} during the ${phase} phase: the dir is gone, nothing of the run is left`, async () => {
    const f = fixture();
    const bin = mkdtempSync(path.join(os.tmpdir(), 'repin-faketar-'));
    let writer = null;
    try {
      if (phase === 'tar') { writeFileSync(path.join(bin, 'tar'), FAKE_TAR(REAL_TAR)); chmodSync(path.join(bin, 'tar'), 0o755); }
      else {
        f.git('checkout', '-q', '-b', 'pr');
        f.write('scripts/ci/scan-node-key-tests.mjs', WRITING_SCANNER_PPID);
        f.git('add', '-A', '--', '.'); f.git('commit', '-q', '-m', 'pr: a scanner that keeps writing');
        f.git('checkout', '-q', 'main');
      }
      const pidFile = path.join(f.dir, 'slow.pid');
      const extra = { REPIN_TEST_SLOW_PID: pidFile, ...(phase === 'tar' ? { PATH: `${bin}:${process.env.PATH}` } : {}) };
      const child = spawn(process.execPath, [f.tool, '--main', 'main', '--pr', phase === 'tar' ? 'main' : 'pr'], { cwd: f.dir, env: runEnv(f.tmp, extra), stdio: ['ignore', 'pipe', 'pipe'] });
      let err = '';
      child.stderr.on('data', d => { err += d; });
      child.stdout.resume();
      const exited = new Promise(r => child.on('exit', (code, signal) => r({ code, signal })));
      for (let i = 0; i < 600 && !(existsSync(pidFile) && readFileSync(pidFile, 'utf8').includes(' ')); i++) await sleep(50);
      assert.ok(existsSync(pidFile), `the ${phase} writer started (stderr: ${err})`);
      const [wpid, worker] = readFileSync(pidFile, 'utf8').trim().split(/\s+/).map(Number);
      writer = wpid;
      assert.notEqual(worker, child.pid, 'the writer\'s parent is the worker, not the supervisor');
      await sleep(300);
      process.kill(worker, 'SIGTERM');
      if (target === 'both') child.kill('SIGTERM');
      const { code, signal } = await exited;
      assert.equal(signal, null);
      assert.equal(code, 143, err);
      assert.doesNotMatch(err, /could not remove/);
      assert.deepEqual(sidesIn(f.tmp), [], 'the temp dir is gone');
      await sleep(500);
      assert.deepEqual(sidesIn(f.tmp), [], 'and nothing recreated it afterwards');
      for (const pid of [worker, wpid]) assert.throws(() => process.kill(pid, 0), /ESRCH/, `pid ${pid} of the run is gone`);
      writer = null;
    } finally {
      if (writer) { const cmd = spawnSync('ps', ['-o', 'command=', '-p', String(writer)], { encoding: 'utf8' }).stdout; if (cmd.includes(f.dir) || cmd.includes('repin-sides-') || cmd.includes(bin)) { try { process.kill(writer, 'SIGKILL'); } catch {} } }
      rmSync(bin, { recursive: true, force: true });
      f.rm();
    }
  });
}

test('a normal run (exit 0) and a refused argument (exit 64) leave no repin-sides-* dir; the exit codes are unchanged', () => {
  const f = fixture();
  try {
    const ok = spawnSync(process.execPath, [f.tool, '--main', 'main', '--pr', 'main'], { cwd: f.dir, env: runEnv(f.tmp), encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr + ok.stdout);
    assert.match(ok.stdout, /scan-node-key-tests\.mjs --check: 0/);
    assert.deepEqual(sidesIn(f.tmp), []);
    const bad = spawnSync(process.execPath, [f.tool, '--dry-run'], { cwd: f.dir, env: runEnv(f.tmp), encoding: 'utf8' });
    assert.equal(bad.status, 64);
    assert.match(bad.stderr, /unknown argument "--dry-run": nothing written/);
    assert.deepEqual(sidesIn(f.tmp), []);
    const none = spawnSync(process.execPath, [f.tool], { cwd: f.dir, env: runEnv(f.tmp), encoding: 'utf8' });
    assert.equal(none.status, 64, 'outside a merge without refs: still 64');
    assert.deepEqual(sidesIn(f.tmp), []);
  } finally { f.rm(); }
});

test('TMPDIR spelled with `//` and a trailing `/` (what "$TMPDIR/x" gives on macOS): one worker, exit 0, no dir left', () => {
  const f = fixture();
  try {
    const odd = f.tmp.replace(/\/([^/]+)$/, '//$1') + '/';
    // a regression here would chain supervisors; the timeout's SIGTERM goes to the first one, which passes it down
    const r = spawnSync(process.execPath, [f.tool, '--main', 'main', '--pr', 'main'], { cwd: f.dir, env: runEnv(odd), encoding: 'utf8', timeout: 60000 });
    assert.equal(r.signal, null, 'finished by itself');
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.equal((r.stdout.match(/^repin-node-key-reviewed: main /gm) ?? []).length, 1, 'one worker printed one summary');
    assert.deepEqual(sidesIn(f.tmp), []);
  } finally { f.rm(); }
});

test('REPIN_SIDES_CHILD set by a caller (not the tool\'s own supervisor) → exit 1, nothing written, no dir made', () => {
  const f = fixture();
  try {
    const fake = path.join(f.tmp, 'repin-sides-zzzzzz');
    mkdirSync(fake);
    writeFileSync(path.join(fake, '.owner'), '1\nThu Jan  1 00:00:00 1970\n');
    const before = [RV, LIST].map(r => readFileSync(path.join(f.dir, r), 'utf8'));
    for (const value of [fake, path.join(f.tmp, 'elsewhere'), '']) {
      const r = spawnSync(process.execPath, [f.tool, '--main', 'main', '--pr', 'main'], { cwd: f.dir, env: runEnv(f.tmp, { REPIN_SIDES_CHILD: value }), encoding: 'utf8', timeout: 60000 });
      assert.equal(r.status, 1, `${JSON.stringify(value)}: ${r.stderr}`);
      assert.match(r.stderr, /is not this worker's temp dir[\s\S]*nothing was written/);
    }
    assert.deepEqual(sidesIn(f.tmp), ['repin-sides-zzzzzz'], 'no new dir; the caller\'s own dir is not removed either');
    assert.deepEqual([RV, LIST].map(r => readFileSync(path.join(f.dir, r), 'utf8')), before);
  } finally { f.rm(); }
});

test('stale sweep: only an old, unowned, unheld repin-sides-XXXXXX directory is removed at start', async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'repin-sweep-'));
  const holders = [];
  try {
    const d = n => { const p = path.join(tmp, n); mkdirSync(path.join(p, 'main'), { recursive: true }); writeFileSync(path.join(p, 'main', 'x.txt'), 'x'); return p; };
    const lstart = pid => spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
    const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout;
    const cases = {
      old: d('repin-sides-aaaaaa'),
      fresh: d('repin-sides-bbbbbb'),
      liveOwner: d('repin-sides-cccccc'),
      deadOwner: d('repin-sides-dddddd'),
      reusedPid: d('repin-sides-eeeeee'),
      held: d('repin-sides-ffffff'),
      longSuffix: d('repin-sides-ggggggg'),
      otherPrefix: d('xrepin-sides-hhhhhh'),
      noDash: d('repin-sidesiiiiii'),
      target: d('linked-target'),
    };
    writeFileSync(path.join(cases.liveOwner, '.owner'), `${process.pid}\n${lstart(process.pid)}\n`);
    writeFileSync(path.join(cases.deadOwner, '.owner'), `${dead}\nThu Jan  1 00:00:00 1970\n`);
    writeFileSync(path.join(cases.reusedPid, '.owner'), `${process.pid}\nThu Jan  1 00:00:00 1970\n`);
    const link = path.join(tmp, 'repin-sides-jjjjjj'); symlinkSync(cases.target, link);
    const file = path.join(tmp, 'repin-sides-kkkkkk'); writeFileSync(file, 'not a dir');
    // a live process with its cwd inside the dir (what a scanner in an extracted tree looks like)
    const h = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { cwd: path.join(cases.held, 'main'), stdio: 'ignore' });
    holders.push(h);
    await sleep(300);
    for (const [k, p] of Object.entries(cases)) if (k !== 'fresh') utimesSync(p, HOURS3, HOURS3);
    utimesSync(file, HOURS3, HOURS3);
    spawnSync('touch', ['-h', '-t', '197001020000', link]);
    const r = spawnSync(process.execPath, [TOOL, '--bogus'], { env: runEnv(tmp), encoding: 'utf8' });
    assert.equal(r.status, 64, 'the refusal itself is unchanged');
    const gone = k => !existsSync(cases[k]);
    for (const k of ['fresh', 'liveOwner', 'held', 'longSuffix', 'otherPrefix', 'noDash', 'target']) assert.equal(gone(k), false, `${k} kept`);
    assert.ok(existsSync(link) && existsSync(file), 'a symlink / a plain file with the prefix is kept');
    if (hasLsof) {
      for (const k of ['old', 'deadOwner', 'reusedPid']) assert.equal(gone(k), true, `${k} removed`);
      assert.equal((r.stderr.match(/removed stale /g) ?? []).length, 3, r.stderr);
    } else {
      for (const k of ['old', 'deadOwner', 'reusedPid']) assert.equal(gone(k), false, `${k} kept: without lsof nothing is swept`);
    }
    assert.deepEqual(sidesIn(tmp).filter(n => /^repin-sides-[A-Za-z0-9]{6}$/.test(n)).sort(),
      (hasLsof ? ['bbbbbb', 'cccccc', 'ffffff', 'jjjjjj', 'kkkkkk'] : ['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd', 'eeeeee', 'ffffff', 'jjjjjj', 'kkkkkk']).map(s => `repin-sides-${s}`),
      'and the run\'s own dir is gone');
  } finally {
    for (const h of holders) h.kill('SIGKILL');
    rmSync(tmp, { recursive: true, force: true });
  }
});
