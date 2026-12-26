// The three shell scripts that keep a world on a Mac going, run as programs: mac-tunnel.sh, mac-job.sh, world-watch-loop.sh; and the commands
// that the guide gives to a person. The herald, the keeper, the tunnel, launchctl, `ps`, Node, the channel and the RPC are made up; nothing of a
// real world is asked or stopped, no network, no key. (The jobs themselves: mac-lib.test.mjs. The questions of ask-secrets.mjs: ask-secrets.test.mjs.)
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWERS } from '../production/bootstrap/move-lib.mjs';
import { DEVNET_GENESIS } from '../production/mac/own-rpc.mjs';

const DEVNET = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), MAC = path.join(DEVNET, 'production/mac');
const ZSH = ['/bin/zsh', '/usr/bin/zsh'].find((z) => fs.existsSync(z)), slow = { skip: !ZSH && 'no zsh here', timeout: 60_000 }, slower = { ...slow, timeout: 180_000 };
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
/** The command of the guide that holds `what`, typed in a real terminal at the top of this repository, with these answers → {screen, code}. */
async function sitDown(home, what, answers, more = '') {
  const block = fs.readFileSync(path.join(MAC, 'README.md'), 'utf8').split('```').find((b) => b.includes(what)); assert.ok(block, 'the guide has it'); put(path.join(home, 'terminal.py'), TERMINAL);
  const o = { script: `cd "${path.resolve(DEVNET, '../..')}" && ${block.trim()}${more}; code=$?; stty -a; exit $code`, answers, env: { PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, TERM: 'xterm' } };
  const c = spawn('python3', [path.join(home, 'terminal.py'), JSON.stringify(o)], { env: { PATH: '/usr/bin:/bin:/usr/local/bin' }, detached: true, stdio: ['ignore', 'pipe', 'inherit'] }); started.push(c); let out = ''; c.stdout.on('data', (d) => { out += d; }); await new Promise((r) => { c.on('close', r); });
  const r = JSON.parse(out); assert.equal(r.asked, answers.length, r.screen); assert.doesNotMatch(r.screen, /SECRET/); assert.match(r.screen, /[\s;]echo\b/, 'keys are shown again'); assert.doesNotMatch(r.screen, /-echo\b|-icanon\b/); return r;
}
test('the guide\'s own command for whom the watch tells, in a real terminal: nothing that is typed stands on the screen, the file is right, and the terminal is as it was', slow, async () => {
  const home = mk('home'), f = path.join(home, '.wylls-watch/world-4/alert.env'), got = [];
  const s = http.createServer((q, r) => { got.push(`${q.method} ${q.url.slice(0, 9)}`); r.writeHead(204).end(); q.resume(); }); servers.push(s); await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  const at = `http://127.0.0.1:${s.address().port}`, HOOK = `${at}/a/SECRET-${'x'.repeat(1500)}`, BEAT = `${at}/b/SECRET-b`; // (a line of an ordinary terminal ends after 1,024 characters)
  const sit = (answers) => sitDown(home, 'ask-secrets.mjs alert', answers);
  const stopped = await sit(['4\r', `${HOOK}\r`, '\x03']); assert.equal(stopped.code, 130, stopped.screen); assert.deepEqual([got, fs.existsSync(f)], [[], false]);
  const r = await sit(['4\r', `${HOOK}\r`, 'none\r', `${BEAT}\r`]); assert.equal(r.code, 0, r.screen); assert.match(r.screen, /受け取りました（1\d{3}文字、127\.0\.0\.1）/); assert.deepEqual(got, ['POST /a/SECRET', 'GET /b/SECRET']);
  assert.equal(fs.statSync(f).mode & 0o777, 0o600); for (const l of [`WYLLS_ALERT_URL=${HOOK}`, `WYLLS_HEARTBEAT_URL=${BEAT}`]) assert.ok(lines(f).includes(l), l.slice(0, 20));
  const before = fs.readFileSync(f, 'utf8'); assert.equal((await sit(['\r', '\r', '\r', '\r'])).code, 0); assert.equal(fs.readFileSync(f, 'utf8'), before, 'a second time, Enter alone: what a person filled in stays');
});

// ---- mac-rpc.mjs: stop, switch, start, back. What it sees of the running programs is what this test has started, so it can end nothing else ----
const PUB = 'https://api.devnet.solana.com', REPAIRED = 'each write now keeps back what it needs itself';
/** A made-up world: a keeper and a herald that do nothing, their loops as they are on the Mac, and a launchctl that keeps its jobs as files. */
function macWorld({ keeper = REPAIRED } = {}) {
  const home = mk('mac'), dir = path.join(home, 'run/world4'), at = (...p) => path.join(dir, ...p), jobs = path.join(home, 'jobs'), plists = path.join(home, 'Library/LaunchAgents');
  for (const d of [at('bin'), at('keeper-a'), jobs, plists, path.join(home, 'run/bin')]) fs.mkdirSync(d, { recursive: true });
  // (the keeper opens its journal before it looks at the rest of its settings, as the real one does)
  const program = (f, word) => put(f, `#!${ZSH}\n# ${word}\n[[ $0 != *keeper ]] || print x >> ${at('keeper-a/keeper.journal.sqlite')}\n[[ -e ${home}/refuses || -e ${home}/refuses-\${0:t} ]] && exit 2\n[[ -e ${home}/deaf-\${0:t} ]] && trap '' TERM\nexec -a "$0 $*" /bin/sleep 170\n`);
  program(at('bin/frontier-herald'), 'herald'); program(at('bin/frontier-keeper'), keeper); program(path.join(home, 'run/bin/frontier-herald'), 'the herald of another world');
  const loop = (n, args) => put(at(`run-${n}-w4.sh`), `#!/bin/zsh\n# --rpc https://old.example\nset -u\nR=${dir}\nLOG=/dev/null\ncd $R\nwhile true; do\n  $R/bin/frontier-${n} ${args} >> $LOG 2>&1\n  sleep 5\ndone\n`, 0o700);
  loop('herald', `--data $R/herald-4     --rpc ${PUB} --source rpc --cluster devnet --rpc-min-gap-ms 250     --relay 127.0.0.1:41233`); loop('keeper', '--config keeper-a/keeper.toml'); put(at('keeper-a/keeper.toml'), `season = 4\nrpc = ["${PUB}"]\nrpc_min_gap_ms = 400\nreveal_floor = 7\n`, 0o600);
  put(path.join(home, 'ps'), `#!/bin/sh\n/bin/ps "$@" | awk 'BEGIN { while ((getline p < "${home}/pids") > 0) mine[p] = 1 } index($0, "${home}/") || ($1 in mine)'\n`); put(path.join(home, 'pids'), '');
  put(path.join(home, 'launchctl'), `#!/bin/sh\ncd '${jobs}' && echo "$1 $2" >> calls\ncase $1 in\n  print) [ -e "$(basename "$2")" ] ;;\n  bootout) if [ -e slow ]; then case $2 in *keeper) sleep 0.1; echo x >> '${at('keeper-a/keeper.journal.sqlite')}' ;; esac; (sleep 1.5; rm "$(basename "$2")") > /dev/null 2>&1 & else rm "$(basename "$2")"; fi ;;\n  bootstrap) [ ! -e no ] || { echo 'Bootstrap failed: 5: Input/output error' >&2; exit 5; }; touch "$(basename "$3" .plist)"; case $3 in *herald*) /bin/zsh '${at('run-herald-w4.sh')}' > /dev/null 2>&1 & ;; esac ;;\nesac\n`);
  const env = { HOME: home, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, WYLLS_PS: path.join(home, 'ps'), WYLLS_LAUNCHCTL: path.join(home, 'launchctl'), MAC_RPC_SECOND: '100' };
  /** Types one line, at the top of this repository → {code, out}. */
  const type = (line) => { const r = spawnSync('/bin/sh', ['-c', line], { cwd: path.resolve(DEVNET, '../..'), env, encoding: 'utf8', timeout: 50_000 }), out = r.stdout + r.stderr; assert.doesNotMatch(out, /SECRET/); return { code: r.status, out }; };
  const list = () => spawnSync(path.join(home, 'ps'), ['-axwwo', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n').map((l) => l.trim());
  /** The lines of what runs of `n` in this world: [loops, programs]. */
  const runs = (n) => [list().filter((l) => new RegExp(`^\\d+ \\S*zsh (\\./|${dir}/)run-${n}-w4\\.sh$`).test(l)), list().filter((l) => l.split(' ')[1] === at(`bin/frontier-${n}`))];
  const files = () => Object.fromEntries(['keeper-a/keeper.toml', 'run-herald-w4.sh'].flatMap((f) => ['', '.before-repair', '.repair'].map((c) => f + c)).filter((f) => fs.existsSync(at(f))).map((f) => [f, [fs.readFileSync(at(f), 'utf8'), fs.statSync(at(f)).mode & 0o777]]));
  /** The loop as a person starts it: by its full path, or from inside its directory. */
  const byHand = async (n, args = [at(`run-${n}-w4.sh`)]) => { const c = spawn(ZSH, args, { cwd: dir, env: { PATH: '/usr/bin:/bin', HOME: home }, detached: true, stdio: 'ignore' }); started.push(c); fs.appendFileSync(path.join(home, 'pids'), `${c.pid}\n`); await until(`${n} runs`, () => runs(n)[1].length === 1); return c; };
  const next = (o) => { fs.mkdirSync(at('rpc'), { recursive: true, mode: 0o700 }); put(at('rpc/next.json'), JSON.stringify({ url: 'https://own.example/', header: 'X-Api-Key: SECRET', gap: 20, heraldGap: 100, ...o }), 0o600); };
  swept.push(home); return { home, dir, at, jobs, plists, type, rpc: (verb) => type(`node scripts/devnet/production/mac/mac-rpc.mjs ${verb} --world 4 --run ${dir}`), list, runs, files, byHand, next, calls: () => lines(path.join(jobs, 'calls')).filter((l) => !l.startsWith('print')) };
}
const swept = []; after(() => { for (const home of swept) for (const l of spawnSync('/bin/ps', ['-axwwo', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n')) if (l.includes(`${home}/`)) try { process.kill(Number(l.trim().split(' ')[0]), 'SIGKILL'); } catch { /* it ended */ } });

test('an RPC of its own, by the guide: the command in a real terminal, then the three lines it prints, as they are; and back again. Other programs run on, and the files are as they were', slower, async () => {
  const w = macWorld(), asked = []; await w.byHand('herald'); await w.byHand('keeper');
  // the repair has made its copies: with one more word for the herald, one line less for the keeper
  for (const [f, change] of [['run-herald-w4.sh', (t) => t.replace('--relay 127.0.0.1:41233', '& --keeper-health k')], ['keeper-a/keeper.toml', (t) => t.replace('reveal_floor = 7\n', '')]]) { fs.copyFileSync(w.at(f), w.at(`${f}.before-repair`)); put(w.at(`${f}.repair`), change(fs.readFileSync(w.at(f), 'utf8')), 0o644); }
  // somebody reads the loop; another world's herald; a shell that only talks about the program
  const others = [['/usr/bin/tail', '-f', w.at('run-herald-w4.sh')], [path.join(w.home, 'run/bin/frontier-herald'), '--data', 'x'], [ZSH, '-c', `sleep 170; : ${w.at('bin/frontier-herald')} ${w.at('run-herald-w4.sh')}`]].map(([f, ...a]) => spawn(f, a, { detached: true, stdio: 'ignore' })); started.push(...others);
  const s = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => { asked.push(`${q.method} ${q.url} ${JSON.parse(b).method}`); r.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: DEVNET_GENESIS })); }); }); servers.push(s); await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  const own = `http://127.0.0.1:${s.address().port}/SECRET-token/`, before = w.files();
  const sat = await sitDown(w.home, 'ask-secrets.mjs rpc', [`${own}\r`, '1\r', '50\r'], ` --run ${w.dir}`); assert.equal(sat.code, 0, sat.screen); assert.deepEqual(asked, ['POST /SECRET-token/ getGenesisHash']); assert.deepEqual(w.files(), before); assert.equal(w.runs('herald')[1].length, 1);
  const [stop, change, start, back] = sat.screen.split(/\r?\n/).filter((l) => /^node .*mac-rpc\.mjs /.test(l)); assert.match(back, / back --world 4 --run /);
  // switch does nothing while they run
  const early = w.type(change); assert.equal(early.code, 1); assert.match(early.out, /まだ動いています：画面用サーバー（ヘラルド）、ターンを進める係（キーパー）/); assert.deepEqual(w.files(), before);
  const ended = w.type(stop); assert.equal(ended.code, 0, ended.out); assert.match(ended.out, /キーパー）を止めました[^]*ヘラルド）を止めました[^]*次は「2 切りかえる」/); assert.deepEqual([w.runs('herald'), w.runs('keeper')], [[[], []], [[], []]]);
  const done = w.type(change); assert.equal(done.code, 0, done.out); assert.match(done.out, /127\.0\.0\.1 に聞きます[^]*keeper\.toml、.*run-herald-w4\.sh\.repair/); assert.deepEqual(fs.readdirSync(w.at('rpc')).sort(), ['keeper-was-stopped', 'public.json']);
  const now = w.files(); for (const [f, [t, mode]] of Object.entries(now)) { assert.equal(mode, before[f][1] & 0o700, `${f}: for nobody else`); assert.ok(t.includes(f.startsWith('run') ? `--rpc '${own}' --rpc-fallback ${PUB} --source rpc --cluster devnet --rpc-min-gap-ms 100 ` : `rpc = ["${own}", "${PUB}"]\nrpc_feed_gap_ms = 20\nrpc_min_gap_ms = 20\n`), t); assert.equal(/keeper-health/.test(t), f === 'run-herald-w4.sh.repair'); assert.equal(/reveal_floor/.test(t), f.startsWith('keeper') && !f.endsWith('.repair')); }
  assert.match(w.type(change).out, /もう切りかわっています/);
  const up = w.type(start); assert.equal(up.code, 0, up.out); assert.match(up.out, /ヘラルド）を始めました[^]*キーパー）を始めました/); assert.deepEqual([w.runs('herald'), w.runs('keeper')].map((r) => r.map((l) => l.length)), [[1, 1], [1, 1]]); assert.ok(w.runs('herald')[1][0].includes(`--rpc ${own} --rpc-fallback`)); assert.deepEqual(fs.readdirSync(w.at('rpc')), ['public.json']);
  assert.match(w.type(start).out, /ヘラルド）は、もう動いています[^]*キーパー）は、もう動いています/); assert.equal(w.runs('herald')[1].length, 1);
  // and back
  assert.equal(w.type(back).code, 1); assert.equal(w.type(stop).code, 0); const home = w.type(back); assert.equal(home.code, 0, home.out); assert.deepEqual(Object.entries(w.files()).map(([f, [t]]) => [f, t]), Object.entries(before).map(([f, [t]]) => [f, t]), 'the same bytes'); assert.deepEqual(fs.readdirSync(w.at('rpc')), ['keeper-was-stopped']); assert.equal(w.type(start).code, 0); assert.match(w.runs('herald')[1][0], /--rpc https:\/\/api\.devnet\.solana\.com --source/); assert.match(w.type(back).out, /いまも公開の RPC です/);
  assert.deepEqual(others.filter((c) => !w.list().some((l) => l.startsWith(`${c.pid} `))).map((c) => c.spawnargs), [], 'what is not of this world runs on'); assert.deepEqual(w.calls(), [], 'no job was there');
});

test('mac-rpc.mjs: the keeper from before the repair is neither ended nor started, and neither is one that somebody else has ended; the RPC is switched beside it', slower, async () => {
  const w = macWorld({ keeper: 'the old one' }); await w.byHand('herald', ['./run-herald-w4.sh']); await w.byHand('keeper'); w.next();
  const old = w.runs('keeper')[1]; for (const verb of ['stop', 'switch', 'start']) { const r = w.rpc(verb); assert.equal(r.code, 0, r.out); assert.equal(/直す前の古い物/.test(r.out), verb !== 'switch'); assert.deepEqual(w.runs('keeper')[1], old, verb); if (verb === 'stop') assert.deepEqual(w.runs('herald'), [[], []], 'its loop too, although it does not say its full path'); }
  assert.equal(fs.readFileSync(w.at('rpc/header'), 'utf8'), 'X-Api-Key: SECRET\n'); assert.equal(fs.statSync(w.at('rpc/header')).mode & 0o777, 0o600); assert.match(w.runs('herald')[1][0], new RegExp(`--rpc https://own\\.example/ --rpc-fallback ${PUB} --rpc-header-file ${w.at('rpc/header')} `)); assert.match(w.files()['keeper-a/keeper.toml'][0], new RegExp(`^rpc_header_file = "${w.at('rpc/header')}"$`, 'm'));
  // the repair: the old one is ended, the new one lies there, and it is not its moment yet
  for (const l of w.runs('keeper').flat()) process.kill(Number(l.split(' ')[0]), 'SIGKILL'); await until('it has ended', () => !w.runs('keeper').flat().length); fs.writeFileSync(w.at('bin/frontier-keeper'), fs.readFileSync(w.at('bin/frontier-keeper'), 'utf8').replace('the old one', REPAIRED));
  const r = ['stop', 'start'].map((v) => w.rpc(v)); assert.deepEqual(r.map((x) => x.code), [0, 0]); assert.match(r[0].out, /キーパー）は、動いていませんでした/); assert.match(r[1].out, /ヘラルド）を始めました[^]*止めた物ではないので、ここでは始めません/); assert.deepEqual(w.runs('keeper'), [[], []]);
  // it says nothing about a pace or a key when nobody prepared one
  assert.match(w.rpc('switch').out, /もう切りかわっています（own\.example）/); fs.writeFileSync(w.at('MOVED-TO-SERVER'), ''); for (const v of ['stop', 'switch', 'start', 'back']) { const m = w.rpc(v); assert.equal(m.code, 1); assert.match(m.out, /MOVED-TO-SERVER/); } assert.equal(w.runs('herald')[1].length, 1);
});

test('mac-rpc.mjs: a program that its new settings end at once is said, with the way back; and what cannot be changed safely stays as it is, all of it', slower, async () => {
  const w = macWorld(); await w.byHand('herald'); await w.byHand('keeper'); const before = w.files(); assert.equal(w.rpc('switch').code, 1); assert.match(w.rpc('switch').out, /先に ask-secrets\.mjs rpc/); assert.match(w.rpc('back').out, /いまも公開の RPC です/);
  w.next(); assert.equal(w.rpc('stop').code, 0); fs.writeFileSync(path.join(w.home, 'refuses'), ''); assert.equal(w.rpc('switch').code, 0);
  const dies = w.rpc('start'); assert.equal(dies.code, 1); assert.match(dies.out, /ヘラルド）が、始めてすぐに止まりました.*run-herald-w4\.sh の LOG=[^]*「1 止める」、「公開の RPC に戻す」、「3 始める」/); assert.doesNotMatch(dies.out, /キーパー/, 'the keeper has not been tried');
  // … by that way: all is as before, and the keeper that stop ended runs again
  fs.rmSync(path.join(w.home, 'refuses')); for (const v of ['stop', 'back', 'start']) { const r = w.rpc(v); assert.equal(r.code, 0, r.out); } assert.deepEqual(w.files(), before); assert.equal(w.runs('keeper')[1].length, 1);
  // something starts the herald that is none of its loops: said, and not taken for ended
  assert.equal(w.rpc('stop').code, 0); const other = await w.byHand('herald', ['-c', `while true; do ${w.at('bin/frontier-herald')} --x; sleep 0.3; done`]), again = w.rpc('stop'); assert.equal(again.code, 1); assert.match(again.out, /ヘラルド）を止めましたが、また始まりました（番号 \d+）/); process.kill(-other.pid, 'SIGKILL'); await until('it has ended', () => !w.runs('herald').flat().length);
  // one of the copies names the RPC twice: nothing at all is written
  w.next(); assert.equal(w.rpc('stop').code, 0); put(w.at('run-herald-w4.sh.repair'), `h --rpc ${PUB}\nh --rpc ${PUB}\n`); const as = [w.files(), fs.readdirSync(w.at('rpc'))]; const no = w.rpc('switch'); assert.equal(no.code, 1); assert.match(no.out, /run-herald-w4\.sh\.repair: --rpc stands there 2 times\. Nothing has changed/); assert.deepEqual([w.files(), fs.readdirSync(w.at('rpc'))], as);
  // an RPC that somebody put in by hand: it can be replaced, but there is no way back from here
  fs.rmSync(w.at('run-herald-w4.sh.repair')); for (const f of ['run-herald-w4.sh', 'keeper-a/keeper.toml']) put(w.at(f), before[f][0].replace(`${PUB}`, 'https://by-hand.example/x'), before[f][1]); assert.equal(w.rpc('switch').code, 0); assert.ok(!fs.existsSync(w.at('rpc/public.json'))); const lost = w.rpc('back'); assert.equal(lost.code, 1); assert.match(lost.out, /控えがないので、戻せません/);
  for (const [args, why] of [['', /stop, switch, start or back/], ['stop', /number of a world/], ['stop --world 4 --run', /needs a value/], ['stop now --world 4', /unknown argument/], [`stop --world 4 --run ${w.dir}/no`, /not there/]]) { const r = w.type(`node scripts/devnet/production/mac/mac-rpc.mjs ${args}`); assert.equal(r.code, 2, args); assert.match(r.out, why); }
});

test('mac-rpc.mjs: the keeper that stop ended is started again also after a failed try; but one that has run since then and was ended by a person is not', slower, async () => {
  const w = macWorld(), mark = w.at('rpc/keeper-was-stopped'), kill = async (n) => { for (const l of w.runs(n).flat()) process.kill(Number(l.split(' ')[0]), 'SIGKILL'); await until(`${n} has ended`, () => !w.runs(n).flat().length); };
  // (no keeper has run here yet, so there is no journal either)
  await w.byHand('herald'); for (const v of ['stop', 'start']) assert.equal(w.rpc(v).code, 0, v); assert.deepEqual(w.runs('keeper'), [[], []]);
  await w.byHand('keeper'); assert.equal(w.rpc('stop').code, 0);
  // the keeper refuses its settings: its loop is not left to try on, and once that is put right it is started
  const no = path.join(w.home, 'refuses-frontier-keeper'); fs.writeFileSync(no, ''); const dies = w.rpc('start'); assert.equal(dies.code, 1); assert.match(dies.out, /ヘラルド）を始めました[^]*キーパー）が、始めてすぐに止まりました/); assert.deepEqual(w.runs('keeper'), [[], []]);
  fs.rmSync(no); for (const v of ['stop', 'start']) assert.equal(w.rpc(v).code, 0, v); assert.equal(w.runs('keeper')[1].length, 1); assert.ok(!fs.existsSync(mark));
  // the herald fails, so the mark stays; a person starts both by hand, and days later ends the keeper: it is spending what it must not
  assert.equal(w.rpc('stop').code, 0); const herald = path.join(w.home, 'refuses-frontier-herald'); fs.writeFileSync(herald, ''); assert.equal(w.rpc('start').code, 1); assert.ok(fs.existsSync(mark)); fs.rmSync(herald); await kill('herald');
  await w.byHand('herald'); await w.byHand('keeper'); await kill('keeper'); w.next(); for (const v of ['stop', 'switch']) assert.equal(w.rpc(v).code, 0, v);
  const r = w.rpc('start'); assert.equal(r.code, 0, r.out); assert.match(r.out, /ヘラルド）を始めました[^]*止めた物ではないので、ここでは始めません/); assert.deepEqual(w.runs('keeper'), [[], []]);
});

test('mac-rpc.mjs: a stop that is cut off, and one that the keeper outlives for a while, have ended it all the same: start brings it back', slower, async () => {
  const w = macWorld(), job = path.join(w.jobs, 'local.wylls.w4.keeper'), slow = path.join(w.jobs, 'slow'), deaf = path.join(w.home, 'deaf-frontier-keeper');
  const again = (why) => { for (const v of ['stop', 'start']) { const r = w.rpc(v); assert.equal(r.code, 0, `${why}: ${v}: ${r.out}`); } assert.equal(w.runs('keeper')[1].length, 1, why); assert.ok(!fs.existsSync(w.at('rpc/keeper-was-stopped')), why); };
  // cut off while launchd still takes the job out. The keeper wrote into its journal until it ended, and a second stop finds nothing that runs
  await w.byHand('herald'); await w.byHand('keeper'); put(job, ''); put(slow, '');
  const cut = w.type(`node scripts/devnet/production/mac/mac-rpc.mjs stop --world 4 --run ${w.dir} > /dev/null & p=$!; while "$WYLLS_PS" -axwwo command= | grep -q 'bin/[f]rontier-keeper '; do sleep 0.1; done; kill $p && while [ -e '${job}' ]; do sleep 0.1; done`); assert.equal(cut.code, 0, cut.out);
  fs.rmSync(slow); put(deaf, ''); again('cut off');
  // this one does not hear SIGTERM: stop says so, and asks for another one. By then it has ended, and has written until then
  const still = w.rpc('stop'); assert.equal(still.code, 1); assert.match(still.out, /キーパー）が、まだ動いています（番号 \d+）。1分待って/);
  fs.appendFileSync(w.at('keeper-a/keeper.journal.sqlite'), 'x'); for (const l of w.runs('keeper').flat()) process.kill(Number(l.split(' ')[0]), 'SIGKILL'); await until('it has ended', () => !w.runs('keeper').flat().length); fs.rmSync(deaf); again('outlived');
});

test('mac-rpc.mjs with the jobs of launchd: they are taken out before anything is ended, and put in again; one that launchd does not take is started as by hand', slower, async () => {
  const w = macWorld(), job = (n) => path.join(w.jobs, `local.wylls.w4.${n}`), id = `gui/${process.getuid()}`; for (const n of ['herald', 'keeper']) { put(job(n), ''); put(path.join(w.plists, `local.wylls.w4.${n}.plist`), ''); } const before = w.files(); await w.byHand('herald'); await w.byHand('keeper'); w.next();
  assert.equal(w.rpc('stop').code, 0); assert.deepEqual(w.calls(), [`bootout ${id}/local.wylls.w4.keeper`, `bootout ${id}/local.wylls.w4.herald`]); assert.deepEqual([w.runs('herald'), w.runs('keeper')].flat(2), []); assert.equal(w.rpc('switch').code, 0);
  const up = w.rpc('start'); assert.equal(up.code, 0, up.out); assert.match(up.out, /ヘラルド）を始めました[^]*キーパー）を、自動の起こし直し（launchd）に渡しました/); assert.deepEqual(w.calls().slice(2), [`bootstrap ${id}`, `bootstrap ${id}`]); assert.deepEqual([w.runs('herald')[1].length, w.runs('keeper')[1].length], [1, 0], 'the keeper is its job\'s');
  const twice = w.rpc('start'); assert.equal(twice.code, 0); assert.match(twice.out, /もう動いています[^]*キーパー）を、自動の起こし直し/); assert.equal(w.calls().length, 4);
  // a job that is loaded and has started nothing yet would come in the middle of it
  for (const l of w.runs('herald').flat()) process.kill(Number(l.split(' ')[0]), 'SIGKILL'); await until('it has ended', () => !w.runs('herald').flat().length); w.next(); assert.match(w.rpc('switch').out, /まだ動いています：画面用サーバー（ヘラルド）、ターンを進める係/);
  // (launchd answers before it has taken a job out: stop waits for that)
  for (const f of ['no', 'slow']) put(path.join(w.jobs, f), ''); assert.equal(w.rpc('stop').code, 0); assert.deepEqual(['herald', 'keeper'].filter((n) => fs.existsSync(job(n))), []); w.next({ url: 'https://own.example/SECRET', header: null, gap: 600 }); assert.ok(fs.existsSync(w.at('rpc/header'))); assert.equal(w.rpc('switch').code, 0); assert.deepEqual(fs.readdirSync(w.at('rpc')).sort(), ['keeper-was-stopped', 'public.json']); assert.match(w.files()['keeper-a/keeper.toml'][0], /SECRET", .*\nrpc_feed_gap_ms = 600\nrpc_min_gap_ms = 600\nreveal/); const hand = w.rpc('start'); assert.equal(hand.code, 0, hand.out); assert.match(hand.out, /launchd）は、始まりませんでした（Bootstrap failed: 5: Input\/output error）[^]*ヘラルド）を始めました[^]*キーパー）を始めました/); assert.deepEqual([w.runs('herald')[1].length, w.runs('keeper')[1].length], [1, 1]);
  // (the run directory by another name)
  fs.symlinkSync(w.dir, path.join(w.home, 'link')); const link = (v) => w.type(`node scripts/devnet/production/mac/mac-rpc.mjs ${v} --world 4 --en --run ${w.home}/link`); assert.match(link('switch').out, /Done already/); assert.match(link('stop').out, /the keeper has ended\.\nthe herald has ended\.\nNext: "2 switch"/); assert.match(link('back').out, /Both ask the public RPC again/); assert.deepEqual([w.files(), fs.readdirSync(w.at('rpc'))], [before, ['keeper-was-stopped']]);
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

test('mac-job.sh --again: between two starts it waits as long as the guide says, and never less than before', slow, async () => {
  const dir = mk('pauses'), at = (n) => path.join(dir, n), slept = () => lines(at('slept')); fs.mkdirSync(at('bin')); put(at('ps'), "#!/bin/sh\necho '1 launchd'\n"); put(at('loop.sh'), '#!/bin/zsh\nexit 1\n'); put(at('bin/sleep'), `#!/bin/sh\necho "$1" >> ${at('slept')}\n`);
  // (its own numbers, no MAC_JOB_AGAIN; a made-up `sleep` writes them down and is over at once)
  const c = run(path.join(MAC, 'mac-job.sh'), ['keeper', dir, '--unless', 'loop.sh', '--again', '--', ZSH, at('loop.sh')], { PATH: `${at('bin')}:/usr/bin:/bin`, WYLLS_PS: at('ps') }); await until('six pauses', () => slept().length >= 6); process.kill(-c.pid, 'SIGKILL'); await c.done;
  assert.deepEqual(slept().slice(0, 6), ['60', '120', '240', '300', '300', '300']); assert.match(fs.readFileSync(path.join(MAC, 'README.md'), 'utf8'), /after 1 minute, then 2, then 4, and from then on every 5\b/);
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
