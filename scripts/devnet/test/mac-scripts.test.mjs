// The three shell scripts that keep a world on a Mac going, run as programs: mac-tunnel.sh, mac-job.sh, world-watch-loop.sh. The herald, the
// tunnel, launchctl, `ps` and Node are made up; nothing of a real world is asked, no network, no key. (The jobs themselves: mac-lib.test.mjs.)
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWERS } from '../production/bootstrap/move-lib.mjs';

const DEVNET = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), MAC = path.join(DEVNET, 'production/mac');
const ZSH = ['/bin/zsh', '/usr/bin/zsh'].find((z) => fs.existsSync(z)), slow = { skip: !ZSH && 'no zsh here', timeout: 60_000 };
const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wylls-mac-scripts-'))), servers = [], started = [];
after(() => { for (const c of started) try { process.kill(-c.pid, 'SIGKILL'); } catch { /* it ended */ } for (const s of servers) { s.closeAllConnections(); s.close(); } fs.rmSync(T, { recursive: true, force: true }); });
const mk = (n) => fs.mkdtempSync(path.join(T, `${n}-`)), put = (f, text, mode = 0o755) => fs.writeFileSync(f, text, { mode });
const lines = (f) => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean); } catch { return []; } };
const until = async (what, ok) => { for (let i = 0; i < 300; i++) { if (ok()) return; await new Promise((r) => { setTimeout(r, 50); }); } assert.fail(`waited 15 s for: ${what}`); };
/** A script in its own process group → {done: Promise<code>, out}. */
const run = (script, args, env = {}) => {
  const c = spawn(ZSH, [script, ...args], { env: { PATH: '/usr/bin:/bin', HOME: T, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); started.push(c);
  c.out = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { c.out += d; }); c.done = new Promise((r) => { c.on('close', (code) => r(code)); }); return c;
};

test('mac-tunnel.sh: a new name counts once the herald answers under it. One that was started by hand refuses it, and that is said', slow, async () => {
  const name = 'made-up-name.trycloudflare.com';
  /** A herald that knows `knows`; `job`: launchctl starts it again with what public-host says. */
  const world = async (job) => {
    const dir = mk('tunnel'), kicks = path.join(dir, 'kicks'); let asked = 0;
    const s = http.createServer((q, r) => { asked++; const ok = q.headers.host === name && job && lines(kicks).length > 0; r.writeHead(ok ? 200 : 403); r.end(ok ? '{}' : 'HostNotAllowed'); }); servers.push(s); await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
    put(path.join(dir, 'launchctl'), `#!/bin/sh\necho "$@" >> "${kicks}"\n`); put(path.join(dir, 'cf'), `#!/bin/sh\necho "INF | https://${name} |"\necho "INF again https://${name}"\n`);
    const c = run(path.join(MAC, 'mac-tunnel.sh'), [dir, String(s.address().port), 'local.wylls.w4.herald', path.join(dir, 'cf')], { WYLLS_LAUNCHCTL: path.join(dir, 'launchctl'), MAC_JOB_PAUSE: '0.05' });
    assert.equal(await c.done, 1, 'it ended, so launchd starts the next one'); assert.deepEqual([lines(kicks).length, lines(path.join(dir, 'public-host'))], [1, [name]]); return { out: c.out, asked };
  };
  const job = await world(true); assert.match(job.out, /the herald answers under the new name/); assert.doesNotMatch(job.out, /NOT|refuses/); assert.ok(job.asked >= 1);
  const hand = await world(false); assert.match(hand.out, /the herald REFUSES the new name.*started by hand/s); assert.match(hand.out, /launchctl kickstart gui\/\d+\/local\.wylls\.w4\.herald/, 'what a person does'); assert.doesNotMatch(hand.out, /answers under|starts again with it/);
  assert.ok(hand.asked > 3, 'it gave the herald time');
});
test('mac-tunnel.sh: an error line is no name, and the same name again leaves the herald alone', slow, async () => {
  const dir = mk('same'), kicks = path.join(dir, 'kicks'), host = path.join(dir, 'public-host'); put(path.join(dir, 'launchctl'), `#!/bin/sh\necho "$@" >> "${kicks}"\n`);
  let asked = 0; const s = http.createServer((q, r) => { asked++; r.writeHead(200); r.end('{}'); }); servers.push(s); await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  const go = async (line) => { put(path.join(dir, 'cf'), `#!/bin/sh\ncat <<'E'\n${line}\nE\n`); const c = run(path.join(MAC, 'mac-tunnel.sh'), [dir, String(s.address().port), 'local.wylls.w4.herald', path.join(dir, 'cf')], { WYLLS_LAUNCHCTL: path.join(dir, 'launchctl'), MAC_JOB_PAUSE: '0.05' }); assert.equal(await c.done, 1); };
  await go('ERR Post "https://api.trycloudflare.com/tunnel": no such host'); assert.deepEqual([fs.existsSync(host), lines(kicks), asked], [false, [], 0]);
  await go('INF | https://made-up-name.trycloudflare.com |'); assert.deepEqual([fs.readFileSync(host, 'utf8'), lines(kicks).length, asked], ['made-up-name.trycloudflare.com\n', 1, 1]); assert.match(lines(kicks)[0], /^kickstart -k gui\/\d+\/local\.wylls\.w4\.herald$/);
  await go('INF | https://made-up-name.trycloudflare.com |'); assert.deepEqual([lines(kicks).length, asked], [1, 1]);
});

test('the guide\'s own command for alert.env, done a second time: what a person filled in stays', slow, async () => {
  const home = mk('home'), f = path.join(home, '.wylls-watch/world-4/alert.env'), guide = fs.readFileSync(path.join(MAC, 'README.md'), 'utf8');
  const block = guide.split('```').find((b) => b.includes('mkdir -p') && b.includes('alert.env.example')); assert.ok(block, 'the guide has it');
  put(path.join(home, 'guide.sh'), `cd "${path.resolve(DEVNET, '../..')}"\n${block}`); const go = async () => { const c = run(path.join(home, 'guide.sh'), [], { HOME: home }); await c.done; return c.out; };
  await go(); assert.equal(fs.statSync(f).mode & 0o777, 0o600); assert.equal(fs.readFileSync(f, 'utf8'), fs.readFileSync(path.join(DEVNET, 'production/env/alert.env.example'), 'utf8'));
  fs.writeFileSync(f, 'WYLLS_ALERT_FORMAT=slack\n'); await go(); assert.equal(fs.readFileSync(f, 'utf8'), 'WYLLS_ALERT_FORMAT=slack\n');
});

test('the guide\'s own commands that delete the logs after a move: World 4\'s go, also one that its job wrote a line into at the last login, and the MCP server\'s record goes with the value behind its codes. What another world still writes to stays, and so does what the keeper has read of the chain, whose files end in .log too', slow, async () => {
  const dir = mk('logs'), at = (...p) => path.join(dir, ...p), salt = `mcp/audit.jsonl.salt.${'P'.repeat(43)}.${'W'.repeat(43)}`;
  const go = ['logs/launchd-w4-keeper.log', 'logs/by-hand-gateway.log', 'run/judge.log', 'logs/launchd-w4-gateway.log', 'mcp/audit.jsonl', 'mcp/audit.jsonl.1', salt], fresh = ['logs/launchd-w4-gateway.log', 'logs/launchd-w3-herald.log'];
  const stay = ['logs/launchd-w3-herald.log', 'run/keeper-a/keeper.journal.sqlite.feed/seg-000001.log', 'run/world-goals-4/archive-w4.jsonl', 'mcp/keys.json'], old = new Date(Date.now() - 3 * 86_400_000);
  for (const f of [...go, ...stay]) { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), 'x'); if (!fresh.includes(f)) fs.utimesSync(at(f), old, old); }
  const block = fs.readFileSync(path.join(MAC, 'README.md'), 'utf8').split('```').find((b) => b.includes('-delete')); assert.ok(block, 'the guide has it');
  put(at('guide.sh'), block.replaceAll('<log directory>', at('logs')).replaceAll('<run directory>', at('run')).replaceAll('<audit file>', at('mcp/audit.jsonl'))); const c = run(at('guide.sh'), []); assert.equal(await c.done, 0, c.out);
  assert.deepEqual([...go, ...stay].filter((f) => fs.existsSync(at(f))), stay); for (const f of go) assert.ok(c.out.includes(at(f)), `${f} is named first`);
});

test('mac-job.sh: who only reads or edits a loop file does not keep its program from starting; one that runs it does', slow, async () => {
  const dir = mk('job'), loop = path.join(dir, 'run-keeper-w4.sh'), ps = path.join(dir, 'ps');
  const job = async (...list) => { put(ps, `#!/bin/sh\ncat <<'E'\n    1 launchd\n${list.map((l, i) => `${4000 + i} ${l}`).join('\n')}\nE\n`); const c = run(path.join(MAC, 'mac-job.sh'), ['keeper', dir, '--unless', 'run-keeper-w4.sh', '--', '/bin/echo', 'STARTED'], { WYLLS_PS: ps, MAC_JOB_PAUSE: '0.01' }); assert.equal(await c.done, 0); return c.out; };
  assert.match(await job(...VIEWERS.map((v, i) => `${['', '/usr/bin/', '/opt/homebrew/bin/'][i % 3]}${v} ${loop}`), `tail -n 5 -f ${loop}`), /STARTED/);
  assert.match(await job(`less ${loop}`, `/bin/zsh ${loop}`), /stays off: it runs already \(pid 4001\)/);
  assert.match(await job(`caffeinate -i zsh ${loop}`), /stays off/);
});

test('world-watch-loop.sh, one look for launchd: a loop started by hand for this world watches already. Two looks a second apart would count as "seen twice"', slow, async () => {
  const dir = mk('watch'), at = (...p) => path.join(dir, ...p); fs.mkdirSync(at('bin/worlds'), { recursive: true });
  fs.copyFileSync(path.join(DEVNET, 'world-watch-loop.sh'), at('bin/world-watch-loop.sh')); for (const n of [3, 4]) put(at(`bin/worlds/world-${n}.json`), '{}');
  put(at('node'), `#!/bin/sh\necho "$*" >> "${at('calls')}"\ncase "$1" in */world-watch.mjs) cat > /dev/null; echo '{}' ;; esac\n`);
  const look = (world, env = {}) => run(at('bin/world-watch-loop.sh'), [], { WORLD: String(world), NODE: at('node'), WATCH_DIR: at(`w${world}`), INTERVAL: '30', ...env });
  const hand = look(4); await until('the first look of the loop', () => lines(at('calls')).length === 2 && lines(at('w4/loop.pid')).length === 1);
  const once = look(4, { ONCE: '1' }); assert.equal(await once.done, 0); assert.match(once.out, new RegExp(`already .*pid ${hand.pid}`)); assert.equal(lines(at('calls')).length, 2, 'nothing was asked or told a second time');
  // another world's loop is no reason
  const other = look(3, { ONCE: '1' }); await other.done; assert.equal(lines(at('calls')).length, 4);
  // … and neither is one that has ended
  process.kill(-hand.pid, 'SIGKILL'); await hand.done; const again = look(4, { ONCE: '1' }); await again.done; assert.equal(lines(at('calls')).length, 6);
});
