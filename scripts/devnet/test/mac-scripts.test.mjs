// The three shell scripts that keep a world on a Mac going, run as programs: mac-tunnel.sh, mac-job.sh, world-watch-loop.sh; and the commands
// that the guide gives to a person. The herald, the tunnel, launchctl, `ps`, Node and the channel are made up; nothing of a real world is asked,
// no network, no key. (The jobs themselves: mac-lib.test.mjs. The questions of ask-secrets.mjs: ask-secrets.test.mjs.)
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

/** A person at a real terminal (a pseudo-terminal of Python's): one answer at each "  > ", then what the screen holds and the exit code. */
const TERMINAL = `import json, os, pty, select, sys, time
o = json.loads(sys.argv[1]); pid, fd = pty.fork()
if pid == 0: os.execve('/bin/sh', ['/bin/sh', '-c', o['script']], o['env'])
seen, asked, end = b'', 0, time.time() + 40
while time.time() < end:
    if not select.select([fd], [], [], 0.2)[0]: continue
    try: more = os.read(fd, 65536)
    except OSError: break
    if not more: break
    seen += more
    while seen.count(b'  > ') > asked and asked < len(o['answers']):
        os.write(fd, o['answers'][asked].encode()); asked += 1
print(json.dumps({'screen': seen.decode('utf-8', 'replace'), 'asked': asked, 'code': os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])}))
`;
test('the guide\'s own command for whom the watch tells, in a real terminal: nothing that is typed stands on the screen, the file is right, and the terminal is as it was', slow, async () => {
  const home = mk('home'), f = path.join(home, '.wylls-watch/world-4/alert.env'), got = [];
  const s = http.createServer((q, r) => { got.push(`${q.method} ${q.url.slice(0, 9)}`); r.writeHead(204).end(); q.resume(); }); servers.push(s); await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  const block = fs.readFileSync(path.join(MAC, 'README.md'), 'utf8').split('```').find((b) => b.includes('ask-secrets.mjs')); assert.ok(block, 'the guide has it'); put(path.join(home, 'terminal.py'), TERMINAL);
  const at = `http://127.0.0.1:${s.address().port}`, HOOK = `${at}/a/SECRET-${'x'.repeat(1500)}`, BEAT = `${at}/b/SECRET-b`; // (a line of an ordinary terminal ends after 1,024 characters)
  const sit = async (answers) => {
    const o = { script: `cd "${path.resolve(DEVNET, '../..')}" && ${block.trim()}; code=$?; stty -a; exit $code`, answers, env: { PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, TERM: 'xterm' } };
    const c = spawn('python3', [path.join(home, 'terminal.py'), JSON.stringify(o)], { env: { PATH: '/usr/bin:/bin:/usr/local/bin' }, detached: true, stdio: ['ignore', 'pipe', 'inherit'] }); started.push(c); let out = ''; c.stdout.on('data', (d) => { out += d; }); await new Promise((r) => { c.on('close', r); });
    const r = JSON.parse(out); assert.equal(r.asked, answers.length, r.screen); assert.doesNotMatch(r.screen, /SECRET/); assert.match(r.screen, /[\s;]echo\b/, 'keys are shown again'); assert.doesNotMatch(r.screen, /-echo\b|-icanon\b/); return r;
  };
  const stopped = await sit(['4\r', `${HOOK}\r`, '\x03']); assert.equal(stopped.code, 130, stopped.screen); assert.deepEqual([got, fs.existsSync(f)], [[], false]);
  const r = await sit(['4\r', `${HOOK}\r`, 'none\r', `${BEAT}\r`]); assert.equal(r.code, 0, r.screen); assert.match(r.screen, /受け取りました（1\d{3}文字、127\.0\.0\.1）/); assert.deepEqual(got, ['POST /a/SECRET', 'GET /b/SECRET']);
  assert.equal(fs.statSync(f).mode & 0o777, 0o600); for (const l of [`WYLLS_ALERT_URL=${HOOK}`, `WYLLS_HEARTBEAT_URL=${BEAT}`]) assert.ok(lines(f).includes(l), l.slice(0, 20));
  const before = fs.readFileSync(f, 'utf8'); assert.equal((await sit(['\r', '\r', '\r', '\r'])).code, 0); assert.equal(fs.readFileSync(f, 'utf8'), before, 'a second time, Enter alone: what a person filled in stays');
});

test('mac-job.sh: who only reads or edits a loop file does not keep its program from starting; one that runs it does', slow, async () => {
  const dir = mk('job'), loop = path.join(dir, 'run-keeper-w4.sh'), ps = path.join(dir, 'ps');
  const job = async (...list) => { put(ps, `#!/bin/sh\ncat <<'E'\n    1 launchd\n${list.map((l, i) => `${4000 + i} ${l}`).join('\n')}\nE\n`); const c = run(path.join(MAC, 'mac-job.sh'), ['keeper', dir, '--unless', 'run-keeper-w4.sh', '--', '/bin/echo', 'STARTED'], { WYLLS_PS: ps, MAC_JOB_PAUSE: '0.01' }); assert.equal(await c.done, 0); return c.out; };
  assert.match(await job(...VIEWERS.map((v, i) => `${['', '/usr/bin/', '/opt/homebrew/bin/'][i % 3]}${v} ${loop}`), `tail -n 5 -f ${loop}`), /STARTED/);
  assert.match(await job(`less ${loop}`, `/bin/zsh ${loop}`), /stays off: it runs already \(pid 4001\)/);
  assert.match(await job(`caffeinate -i zsh ${loop}`), /stays off/);
});

test('mac-job.sh --again (the keeper): a loop that gave up is started again for ever, with pauses that grow, and all is asked again each time', slow, async () => {
  const dir = mk('again'), at = (n) => path.join(dir, n), loop = at('run-keeper-w4.sh'), program = at('frontier-keeper'); put(program, 'the REPAIRED one');
  put(at('ps'), `#!/bin/sh\necho '1 launchd'\n[ ! -e "${at('by-hand')}" ] || echo "77 /bin/zsh ${loop}"\n`); put(loop, `#!/bin/zsh\nprint run >> ${at('runs')}\n[[ -e ${at('good')} ]] && sleep 2.5\nexit 1\n`);
  const go = () => run(path.join(MAC, 'mac-job.sh'), ['keeper', dir, '--unless', 'run-keeper-w4.sh', '--again', '--knows', program, 'REPAIRED', '--', ZSH, loop], { WYLLS_PS: at('ps'), MAC_JOB_PAUSE: '0.01', MAC_JOB_AGAIN: '0.1 0.2 0.4' });
  const runs = () => lines(at('runs')).length, pauses = (c) => [...c.out.matchAll(/ended with 1.* again in ([\d.]+) s/g)].map((m) => m[1]);
  const c = go(); await until('five starts', () => runs() >= 5); assert.deepEqual(pauses(c).slice(0, 5), ['0.1', '0.2', '0.4', '0.4', '0.4'].slice(0, pauses(c).length));
  // it ran for a good while (six times the longest pause): the pauses begin anew
  put(at('good'), ''); const had = pauses(c).length; await until('a good run', () => pauses(c).length > had + 1); fs.rmSync(at('good')); assert.equal(pauses(c).at(-1), '0.1');
  // somebody started it by hand: this one waits beside it, says so once, and starts it when that one has given up
  put(at('by-hand'), ''); await until('it waits beside the other', () => /waits: .*pid 77/.test(c.out)); const n = runs(); await new Promise((r) => { setTimeout(r, 600); }); assert.equal(runs(), n); assert.equal(c.out.match(/waits: /g).length, 1);
  fs.rmSync(at('by-hand')); await until('it took over', () => runs() > n);
  // the older program was put back; the world has moved: it stays off, and launchd leaves it alone (0)
  put(program, 'the old one'); assert.equal(await c.done, 0); assert.match(c.out, /stays off: .*older one/); put(program, 'the REPAIRED one');
  const d = go(), m = runs(); await until('it runs again', () => runs() > m); fs.writeFileSync(at('MOVED-TO-SERVER'), ''); assert.equal(await d.done, 0); assert.match(d.out, /stays off: the world runs on the server/); const last = runs(); assert.equal(await go().done, 0); assert.equal(runs(), last);
});

test('mac-job.sh --again: what does not answer holds the keeper up for a while only, and only at its first start; the other programs wait for it', slow, async () => {
  const dir = mk('unanswered'), at = (n) => path.join(dir, n), loop = at('loop.sh'); put(at('ps'), "#!/bin/sh\necho '1 launchd'\n"); put(loop, `#!/bin/zsh\nprint run >> $1\nexit 1\n`);
  const go = (n, ...more) => run(path.join(MAC, 'mac-job.sh'), [n, dir, '--unless', 'loop.sh', ...more, '--wait', `file://${at('nowhere')}`, '--wait', `file://${at('nor-here')}`, '--', ZSH, loop, at(n)], { WYLLS_PS: at('ps'), MAC_JOB_PAUSE: '0.01', MAC_JOB_AGAIN: '0.1' });
  const other = go('gateway'), c = go('keeper', '--again'); await until('it waits', () => /waits for/.test(c.out)); assert.equal(lines(at('keeper')).length, 0);
  await until('three starts', () => lines(at('keeper')).length >= 3); assert.match(c.out, /does not answer: it starts all the same/); assert.equal(c.out.match(/waits for/g).length, 1, 'not again after a death');
  await until('the other one has asked for longer', () => (other.out.match(/waits for/g) ?? []).length >= 2); assert.equal(lines(at('gateway')).length, 0);
});

test('mac-job.sh: of two that would start the same program the one with the lower number does it, and the other one waits beside it', slow, async () => {
  const dir = mk('pair'), at = (n) => path.join(dir, n), loop = at('loop.sh'); put(loop, '#!/bin/zsh\nprint run >> $1\nsleep 30\n');
  /** One of the two; the other one, with the number `pid`, is only a line in the list. */
  const beside = (pid) => {
    put(at(`ps-${pid}`), `#!/bin/sh\necho '${pid} /bin/zsh /somewhere/mac-job.sh keeper /run --unless loop.sh --again -- /bin/zsh /run/loop.sh'\n`);
    return run(path.join(MAC, 'mac-job.sh'), ['keeper', dir, '--unless', 'loop.sh', '--again', '--', ZSH, loop, at(`ran-${pid}`)], { WYLLS_PS: at(`ps-${pid}`), MAC_JOB_PAUSE: '0.01', MAC_JOB_AGAIN: '0.05' });
  };
  const lower = beside(9_999_999), higher = beside(1); await until('the lower one starts it', () => lines(at('ran-9999999')).length === 1); await until('the higher one waits', () => /waits: it runs already \(pid 1\)/.test(higher.out));
  await new Promise((r) => { setTimeout(r, 1000); }); assert.deepEqual(lines(at('ran-1')), [], 'and goes on waiting'); assert.doesNotMatch(lower.out, /waits/);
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
