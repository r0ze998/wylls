// mac-jobs.mjs + mac-job.sh: a made-up run directory, and what launchd would start. launchd itself is never asked. (What stands in the jobs:
// mac-lib.test.mjs. mac-tunnel.sh: mac-scripts.test.mjs.) Every test has a time limit: a job that starts although it should stay away never ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { jobsOf, plist } from '../production/mac/mac-jobs.mjs';
import { KEEPER_WORDS } from '../production/release-files.mjs';

const MAC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../production/mac'), REPO = path.resolve(MAC, '../../../..');
const skip = process.platform !== 'darwin' && 'launchd jobs are for a Mac';
const T = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'wylls-mac-')), at = (...p) => path.join(T, ...p);
const started = [];
test.after(() => { for (const c of started) try { process.kill(-c.pid, 'SIGKILL'); } catch { /* it ended */ } fs.rmSync(T, { recursive: true, force: true }); });
const put = (f, text, mode = 0o644) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), text, { mode }); };
const until = async (what, ok) => { for (let i = 0; i < 150; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(`waited 15 s for: ${what}`); };
const LOOPS = { herald: 'run-herald-w4.sh', keeper: 'run-keeper-w4.sh', 'world-goals': 'run-world-goals-w4.sh', gateway: 'run-gateway-w4.sh' };
const settings = { world: 4, runDir: '~/run & more/world4', logDir: '~/logs', loops: LOOPS, quickTunnel: true, residents: { config: '~/res.json', checkout: '~/src' }, mcp: { env: '~/mcp.env', checkout: '~/src' }, watch: { checkout: REPO, args: '--public-host-file ~/ph' }, keepAwake: true };
for (const [n, f] of Object.entries(LOOPS)) put(`run & more/world4/${f}`, `#!/bin/zsh\nprint "${n} \$\$ \$(ulimit -Sn)" >> ${at('ups')}\nwhile true; do sleep 1; done\n`, 0o755);
/** The keeper program that lies in the run directory: only looked at, never started here. The repair's, or the one from before it. */
const KEEPER = 'run & more/world4/bin/frontier-keeper', REPAIRED = `\0\x7f${Object.values(KEEPER_WORDS).join('\0')}\0`, OLD = '\0\x7funknown key `reveal_floor` send_spare_lamports\0'; put(KEEPER, REPAIRED);
fs.mkdirSync(at('logs')); put('res.json', '{}'); put('mcp.env', ''); put('src/scripts/devnet/ai-supervisor.mjs', ''); put('src/workstreams/03-composability/mcp/deploy/devnet/run-devnet-mcp.sh', '');
// `ps`, but only what belongs to this test: the machine this runs on may run the real world
put('ps', `#!/bin/sh\n/bin/ps -axo pid=,command= | grep -F "${T}" | grep -v "grep -F"\necho "1 launchd"\n`, 0o755);
const env = { PATH: '/usr/bin:/bin', HOME: T, WYLLS_PS: at('ps'), MAC_JOB_PAUSE: '0.2', MAC_JOB_AGAIN: '0.3 0.6' };
const jobs = () => jobsOf(settings, { home: T });
/** What launchd does with a job: its arguments, its directory, its own process group. Every --wait is a file here: no network. */
const start = (j, over = {}) => {
  const a = [...j.ProgramArguments]; for (let i = 0; i < a.length; i++) if (a[i - 1] === '--wait') a[i] = `file://${at('answers')}`;
  const c = spawn('/bin/zsh', ['-c', 'ulimit -Sn 256; exec "$@"', 'launchd', ...a], { cwd: j.WorkingDirectory, env: { ...env, ...over }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  started.push(c); c.out = ''; c.stdout.on('data', (d) => { c.out += d; }); c.stderr.on('data', (d) => { c.out += d; }); c.done = new Promise((r) => c.on('close', (code) => { c.code = code; r(code); })); return c;
};
const ups = (n) => (fs.existsSync(at('ups')) ? fs.readFileSync(at('ups'), 'utf8') : '').split('\n').filter((l) => l.startsWith(`${n} `)).length;
const byName = (n) => jobs().find((j) => j.Label.endsWith(`.${n}`));
const kill = async (c) => { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* it ended */ } await c.done; };

test('the jobs: every program, valid files, nothing installed', { skip }, () => {
  assert.deepEqual(jobs().map((j) => j.Label.split('.').pop()), ['herald', 'keeper', 'world-goals', 'gateway', 'tunnel', 'residents', 'mcp', 'awake', 'watch']);
  for (const n of ['keeper', 'herald']) assert.deepEqual(byName(n).KeepAlive, { SuccessfulExit: false }, n);
  put('set.json', JSON.stringify({ ...settings, runDir: at('run & more/world4'), logDir: at('logs'), residents: null, mcp: null }));
  const tool = (out) => spawnSync(process.execPath, [path.join(MAC, 'mac-jobs.mjs'), '--settings', at('set.json'), '--out', out], { encoding: 'utf8' });
  const r = tool(at('jobs')); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Nothing is installed/);
  const back = JSON.parse(spawnSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', at('jobs/local.wylls.w4.herald.plist')], { encoding: 'utf8' }).stdout);
  assert.deepEqual(back, { ...byName('herald'), EnvironmentVariables: { ...byName('herald').EnvironmentVariables, HOME: os.homedir() } }, 'also with & in a path');
  fs.mkdirSync(at('Library/LaunchAgents'), { recursive: true }); fs.symlinkSync(at('Library/LaunchAgents'), at('elsewhere'));
  for (const d of ['Library/LaunchAgents', 'Library/LaunchAgents/x', 'elsewhere', 'elsewhere/y']) { const no = tool(at(d)); assert.equal(no.status, 1, d); assert.match(no.stderr, /installs nothing/); }
  assert.deepEqual(fs.readdirSync(at('Library/LaunchAgents')), []);
});
test('settings: the example is refused until it is filled in; a file that is not there is named', { skip }, () => {
  assert.throws(() => jobsOf(JSON.parse(fs.readFileSync(path.join(MAC, 'mac.example.json'), 'utf8')), { home: T }), /CHANGE-ME/);
  assert.throws(() => jobsOf({ ...settings, loops: { ...LOOPS, keeper: 'no.sh' } }, { home: T }), /not there: .*no\.sh/);
  assert.throws(() => jobsOf({ ...settings, world: 9 }, { home: T }), /worlds/); assert.throws(() => jobsOf({ ...settings, logDir: undefined }, { home: T }), /logDir/);
  assert.match(plist({ a: '<&>' }), /&lt;&amp;&gt;/);
});
test('a restart: everything waits for the herald, then runs once; a second start stays away; a killed one comes back', { skip, timeout: 90_000 }, async () => {
  const names = Object.keys(LOOPS), first = Object.fromEntries(names.map((n) => [n, start(byName(n))]));
  await until('the herald', () => ups('herald') === 1); await until('the keeper says that it waits', () => /keeper: waits for/.test(first.keeper.out));
  assert.equal(ups('keeper') + ups('gateway') + ups('world-goals'), 0, 'not before the herald answers');
  put('answers', 'x'); await until('all of them', () => names.every((n) => ups(n) === 1));
  assert.match(fs.readFileSync(at('ups'), 'utf8'), /^herald \d+ 65536$/m, 'also when launchd gives only 256 open files');
  const second = names.filter((n) => n !== 'keeper').map((n) => start(byName(n))); await Promise.all(second.map((c) => c.done));
  for (const c of second) { assert.equal(c.code, 0); assert.match(c.out, /stays off: it runs already/); }
  await kill(first.gateway); first.gateway = start(byName('gateway')); await until('the gateway again', () => ups('gateway') === 2);
  assert.deepEqual(names.map(ups), [1, 1, 1, 2]);
  for (const c of Object.values(first)) await kill(c);
});
test('two keepers never run: started by hand, two jobs at once, a list of programs that cannot be read', { skip, timeout: 90_000 }, async () => {
  const n0 = ups('keeper'), k = byName('keeper');
  const hand = spawn('/bin/zsh', [at('run & more/world4', LOOPS.keeper)], { env, detached: true, stdio: 'ignore' }); hand.done = new Promise((r) => hand.on('close', r)); started.push(hand);
  await until('the keeper by hand', () => ups('keeper') === n0 + 1);
  // the job waits beside it, and starts it when that one has ended: a loop that was started by hand gives up for good
  const job = start(k); await until('it waits beside the one started by hand', () => /waits: it runs already/.test(job.out)); assert.equal(ups('keeper'), n0 + 1); await kill(hand); await until('it took over', () => ups('keeper') === n0 + 2);
  // … and again when its own ends, whoever ended it
  process.kill(Number(fs.readFileSync(at('ups'), 'utf8').trim().split('\n').at(-1).split(' ')[1]), 'SIGKILL'); await until('it is started again', () => ups('keeper') === n0 + 3); assert.match(job.out, /ended with \d+.*again in 0\.3 s/); await kill(job);
  const p0 = ups('keeper'), pair = [start(k), start(k)]; await until('one of the two', () => ups('keeper') > p0); await new Promise((r) => setTimeout(r, 2500)); assert.equal(ups('keeper') - p0, 1, 'two at once: one starts it, and they do not wait for each other'); for (const c of pair) await kill(c);
  const talk = spawn('/bin/zsh', ['-c', `sleep 20; : ${at('run & more/world4', LOOPS.keeper)}`.replace(/&/g, '\\&')], { env, detached: true, stdio: 'ignore' }); talk.done = new Promise((r) => talk.on('close', r)); started.push(talk);
  const m = ups('keeper'), sure = start(k); await until('the keeper, although a shell mentions its name', () => ups('keeper') === m + 1); await kill(sure); await kill(talk);
  // nobody can say what runs: the others stay off; the keeper, whose job must not end, asks again
  const none = start(byName('gateway'), { WYLLS_PS: '/usr/bin/false' }); assert.equal(await none.done, 0); assert.match(none.out, /stays off: .*could not be listed/);
  put('dark', ''); put('ps-later', `#!/bin/sh\n[ -e "${at('dark')}" ] && exit 1\nexec "${at('ps')}"\n`, 0o755); const b0 = ups('keeper'), blind = start(k, { WYLLS_PS: at('ps-later') });
  await until('it waits', () => /waits: .*could not be listed/.test(blind.out)); assert.equal(ups('keeper'), b0); fs.rmSync(at('dark')); await until('it can be seen again', () => ups('keeper') === b0 + 1); await kill(blind);
});
test('the keeper from before the repair is never started by its job: not at first, not when it is put back while the job waits; the repaired one is', { skip, timeout: 90_000 }, async () => {
  const n0 = ups('keeper'), off = /stays off: .*bin\/frontier-keeper is .*older/; put('answers', 'x');
  const stays = async (c, why) => { await until('it ends by itself', () => 'code' in c); assert.equal(c.code, 0, 'launchd leaves it alone'); assert.match(c.out, why); };
  put(KEEPER, OLD); await stays(start(byName('keeper')), off);
  fs.rmSync(at(KEEPER)); await stays(start(byName('keeper')), /stays off: .*bin\/frontier-keeper is not there/);
  put(KEEPER, REPAIRED); fs.rmSync(at('answers')); const waits = start(byName('keeper')); await until('it waits', () => /waits for/.test(waits.out));
  put(KEEPER, OLD); put('answers', 'x'); await stays(waits, off); assert.equal(ups('keeper'), n0, 'not once');
  // the other programs do not ask for it
  const g0 = ups('gateway'), gateway = start(byName('gateway')); await until('the gateway beside an old keeper', () => ups('gateway') === g0 + 1); await kill(gateway);
  put(KEEPER, REPAIRED); const right = start(byName('keeper')); await until('the repaired keeper', () => ups('keeper') === n0 + 1); await kill(right);
});
test('after the move nothing starts here, also when the world moves while a job waits', { skip, timeout: 90_000 }, async () => {
  const run = at('run & more/world4'), n0 = ups('keeper'); fs.rmSync(at('answers'), { force: true });
  const waits = start(byName('keeper')); await until('it waits', () => /waits for/.test(waits.out));
  fs.writeFileSync(path.join(run, 'MOVED-TO-SERVER'), ''); put('answers', 'x'); assert.equal(await waits.done, 0); assert.match(waits.out, /runs on the server/);
  for (const n of [...Object.keys(LOOPS), 'tunnel', 'residents', 'mcp', 'awake', 'watch']) { const c = start(byName(n)); assert.equal(await c.done, 0, n); assert.match(c.out, /runs on the server/, n); }
  assert.equal(ups('keeper'), n0); fs.rmSync(path.join(run, 'MOVED-TO-SERVER'));
});
test('a last copy that was cut off before it was whole moved nothing: the world starts here. While it is being made, and once its file is there, it stays off', { skip, timeout: 90_000 }, async () => {
  const mark = at('run & more/world4', 'MOVED-TO-SERVER'), copy = at('out dir/wylls-w4-last.tar.cms'), job = async () => { const c = start(byName('keeper')); await c.done; return c.out; }; put('answers', 'x');
  put('state-backup.mjs', '#!/bin/sh\nsleep 60\n', 0o755); const tool = spawn('/bin/sh', [at('state-backup.mjs')], { env, detached: true, stdio: 'ignore' }); tool.done = new Promise((r) => tool.on('close', r)); started.push(tool);
  fs.writeFileSync(mark, `packing ${tool.pid} ${copy}\nwhat a person reads\n`); assert.match(await job(), /stays off: the last copy for the server is being made/); await kill(tool);
  const n0 = ups('keeper'), on = start(byName('keeper')); await until('the keeper, after the cut-off', () => ups('keeper') === n0 + 1); assert.match(on.out, /was cut off/); await kill(on);
  // (another program has that number now)
  fs.writeFileSync(mark, `packing ${process.pid} ${copy}\n`); const other = start(byName('keeper')); await until('the keeper, the number being another program\'s', () => ups('keeper') === n0 + 2); await kill(other);
  put('out dir/wylls-w4-last.tar.cms', 'x'); assert.match(await job(), /runs on the server/); fs.rmSync(copy); assert.match(await job(), /runs on the server/, 'also when the copy was carried away since'); assert.equal(ups('keeper'), n0 + 2);
  fs.rmSync(mark);
});
