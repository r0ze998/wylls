// The watch and its alerts as PROGRAMS: exit codes, the loop of the Mac, the last-resort sender of a server and the journal line
// of wylls-status.service. A made-up herald and a made-up channel listen on 127.0.0.1, on ports the system picks; no chain, no
// wallet, no live port. These tests start programs, so CI runs this file only once somebody has looked that none of them touches a key
// (scripts/ci/node-key-reviewed.txt). The rules themselves: world-watch.test.mjs and alert.test.mjs.
//   node --import ./scripts/ci/no-keys-guard.mjs --test scripts/devnet/test/world-watch-run.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { channelOf } from '../alert.mjs';
import { jst } from '../world-watch-checks.mjs';
import { parseUnit } from '../production/unit-lint.mjs';
import { GENESIS, freezeWorld, heraldFetch, operatorDay } from './fixtures/freeze-world.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ww-run-')));
const servers = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } fs.rmSync(TMP, { recursive: true, force: true }); });
const mk = (name) => fs.mkdtempSync(path.join(TMP, `${name}-`));
const unix = () => Math.floor(Date.now() / 1000);
const lines = (f) => { try { return fs.readFileSync(f, 'utf8').trimEnd().split('\n'); } catch { return []; } };

/** Run a program to its end → {code, out, err}. (async: the made-up servers live in this process) */
const run = (cmd, args, { env = {}, input = '', onStart } = {}) => new Promise((resolve, reject) => {
  const p = spawn(cmd, args, { env: { PATH: '/usr/bin:/bin', HOME: TMP, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('error', reject); p.on('close', (code) => resolve({ code, out, err }));
  p.stdin.on('error', () => {}); p.stdin.end(input);
  onStart?.(p);
});
const node = (file, args, o) => run(process.execPath, [path.join(DIR, file), ...args], o);
const listen = async (handler) => { const s = http.createServer(handler); servers.push(s); await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); return s.address().port; };

/** A channel that keeps every message; `status` can be changed. */
async function channel() {
  const c = { got: [], status: 204 };
  c.port = await listen((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { c.got.push({ method: req.method, url: req.url, headers: req.headers, body: b }); res.writeHead(c.status).end(); }); });
  c.url = `http://127.0.0.1:${c.port}/hook/SECRET?a=1&b=2%20`;
  return c;
}

/** World 4's own watch file, but its herald is a made-up one: ten healthy hours, now. */
async function world() {
  const dir = mk('world'), frames = freezeWorld({ lateFrom: Infinity, stopAt: Infinity, minutes: 610 }), minute = 600;
  const answerTo = heraldFetch(frames, { now: GENESIS + minute * 60 });
  const port = await listen(async (req, res) => {
    const a = await answerTo(`http://127.0.0.1${req.url}`);
    let body = await a.json();
    if (req.url === '/h/season') body = { ...body, genesisTs: unix() - minute * 60, latestUnix: unix() };
    if (req.url === '/gw/f/sponsor/join') body = { ...body, ...operatorDay(unix()) };
    res.writeHead(a.status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  const profile = JSON.parse(fs.readFileSync(path.join(DIR, 'devnet-world4-profile.json'), 'utf8'));
  profile.services.herald.listen = `127.0.0.1:${port}`;
  fs.writeFileSync(path.join(dir, 'profile.json'), JSON.stringify(profile));
  const file = path.join(dir, 'world.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(DIR, 'worlds/world-4.json'), 'utf8')), profile: 'profile.json' }));
  return { dir, file, server: servers.at(-1) };
}

test('world-watch.mjs: the exit code is the level, the report one JSON line, the memory one private file; a dead herald is exit 2', async () => {
  const w = await world(), state = path.join(w.dir, 'state.json');
  const args = ['--world', w.file, '--state', state, '--no-rpc'];
  assert.deepEqual([(await node('world-watch.mjs', [])).code, (await node('world-watch.mjs', ['--world', '4'])).code, (await node('world-watch.mjs', ['--world', '77', '--state', state])).code], [2, 2, 2]);
  const a = await node('world-watch.mjs', [...args, '--json']);
  assert.equal(a.code, 1, a.err || a.out);
  assert.equal(a.out.trimEnd().split('\n').length, 1);
  const r = JSON.parse(a.out);
  assert.deepEqual(r.checks.filter((c) => c.key.startsWith('turns.')).map((c) => `${c.level} ${c.key}`), ['OK turns.advance', 'OK turns.behind', 'OK turns.posted']);
  assert.ok(r.checks.every((c) => c.level !== 'FAIL') && r.checks.some((c) => c.key === 'funds.keeper' && c.level === 'WARN'));
  assert.equal(fs.statSync(state).mode & 0o777, 0o600);
  // no address was given: a warning, until a person's file says that the door is closed on purpose
  const mark = path.join(w.dir, 'door-closed'), page = async () => { const c = JSON.parse((await node('world-watch.mjs', [...args, '--json', '--door-closed', mark])).out).checks.find((x) => x.key === 'public.page'); return `${c.level} ${c.detail}`; };
  assert.match(await page(), /^WARN no public address given/); fs.writeFileSync(mark, 'a repair\nmore\n'); assert.match(await page(), /^OK the door is closed on purpose since \d{4}-\d\d-\d\d \d\d:\d\d:\d\d JST: a repair$/);
  const text = await node('world-watch.mjs', args);
  assert.match(text.out, /^OK {3}turns\.advance {2}/m); assert.match(text.out, /World 4: overall WARN \(\d+ ok, \d+ warn, 0 fail\)\n$/);
  // half a memory file: it starts again. Another world's memory: it refuses
  fs.writeFileSync(state, '{"schema":"wylls-');
  assert.equal((await node('world-watch.mjs', args)).code, 1);
  fs.writeFileSync(state, JSON.stringify({ schema: 'wylls-world-watch-v1', world: 3, at: 1 }));
  const wrong = await node('world-watch.mjs', args);
  assert.deepEqual([wrong.code, wrong.out], [2, '']); assert.match(wrong.err, /belongs to world 3/);
  fs.rmSync(state);
  // a folder it cannot write (a full disk): it still says what it saw
  const shut = path.join(w.dir, 'shut'); fs.mkdirSync(shut, { mode: 0o500 });
  const blind = await node('world-watch.mjs', ['--world', w.file, '--state', path.join(shut, 'state.json'), '--no-rpc', '--json']);
  if (process.getuid() !== 0) { assert.equal(blind.code, 2); assert.deepEqual(JSON.parse(blind.out).checks.filter((c) => c.level === 'FAIL').map((c) => c.key), ['watch.state']); }
  w.server.closeAllConnections(); await new Promise((done) => { w.server.close(done); });
  const dead = await node('world-watch.mjs', [...args, '--json']);
  assert.equal(dead.code, 2);
  assert.ok(JSON.parse(dead.out).checks.some((c) => c.level === 'FAIL' && c.key === 'herald.answer'));
});

test('alert.mjs: a real message arrives, once; exit 1 when the channel refuses, 2 on wrong settings; the address is never printed', async () => {
  const c = await channel(), dir = mk('alert'), report = path.join(dir, 'report.json'), state = path.join(dir, 'state.json');
  const env = { WYLLS_ALERT_FORMAT: 'json', WYLLS_ALERT_URL: c.url, WYLLS_ALERT_TOKEN: 'TOKEN-SECRET', WYLLS_HEARTBEAT_URL: c.url.replace('hook', 'beat') };
  const put = (level) => fs.writeFileSync(report, `${JSON.stringify({ at: jst(unix()), label: 'World 4', checks: [{ level, key: 'turns.advance', detail: 'no turn for 30 min', ja: '30分間ターンが進んでいません' }] })}\n`);
  const once = (e = env) => node('alert.mjs', ['--from', report, '--state', state], { env: e });
  const said = [];
  put('FAIL');
  c.status = 500;
  const lost = await once(); said.push(lost);
  assert.equal(lost.code, 1); assert.match(lost.out, /NOT delivered \(HTTP 500\)/);
  assert.deepEqual(c.got.map((g) => g.method), ['POST'], 'no heartbeat while something is untold');
  c.status = 200; c.got.length = 0;
  said.push(await once(), await once());
  assert.deepEqual(c.got.map((g) => `${g.method} ${g.url.split('/')[1]}`), ['POST hook', 'GET beat', 'GET beat'], 'told once; the heartbeat goes on');
  const m = JSON.parse(c.got[0].body);
  assert.deepEqual([m.title, m.urgent, m.items[0].kind], ['WYLLS World 4: FAIL', true, 'fail']); assert.match(m.text, /30分間ターンが進んでいません \[turns\.advance\]/);
  assert.equal(c.got[0].headers.authorization, 'Bearer TOKEN-SECRET');
  // by hand: --test with a settings file, --dry-run without a channel
  const file = path.join(dir, 'alert.env');
  fs.writeFileSync(file, `WYLLS_ALERT_FORMAT=ntfy\nWYLLS_ALERT_URL=${c.url}\nWYLLS_ALERT_LANG=en\n`, { mode: 0o600 });
  c.got.length = 0;
  const t = await node('alert.mjs', ['--test', '--env-file', file]); said.push(t);
  assert.equal(t.code, 0, t.err); assert.match(c.got[0].body, /^This is a test/); assert.equal(c.got[0].headers.title, 'WYLLS watch: test');
  c.status = 404; const t2 = await node('alert.mjs', ['--test', '--env-file', file]); said.push(t2);
  assert.equal(t2.code, 1); assert.match(t2.out, /NOT taken \(HTTP 404\)/);
  fs.chmodSync(file, 0o644);
  for (const bad of [['--test', '--env-file', file], ['--test'], ['--from', report], ['--frm', report]]) { const r = await node('alert.mjs', bad); said.push(r); assert.equal(r.code, 2, bad.join(' ')); }
  fs.rmSync(state);
  const none = await once({}); said.push(none);
  assert.equal(none.code, 0); assert.match(none.out, /NO CHANNEL SET, nobody was told/);
  assert.doesNotMatch(said.map((r) => r.out + r.err).join('') + fs.readFileSync(state, 'utf8'), /SECRET/);
});

// ---------- the Mac's loop ----------
const ZSH = ['/bin/zsh', '/usr/bin/zsh'].find((z) => fs.existsSync(z));
/** A copy of the loop beside a made-up worlds/, and a stand-in for node: whatever goes wrong, no live world is asked. */
function loop() {
  const dir = mk('loop'), at = (...p) => path.join(dir, ...p);
  fs.mkdirSync(at('bin/worlds'), { recursive: true });
  fs.copyFileSync(path.join(DIR, 'world-watch-loop.sh'), at('bin/world-watch-loop.sh')); fs.writeFileSync(at('bin/worlds/world-4.json'), '{}');
  fs.writeFileSync(at('node'), `#!/bin/sh
echo "$*" >> "${dir}/calls"
case "$1" in
  */world-watch.mjs) cat > "${dir}/ps"; [ -e "${dir}/crash" ] && exit 2; echo "{\\"look\\":$(grep -c world-watch.mjs "${dir}/calls")}"; [ -e "${dir}/end" ] && touch "${dir}/watch/stop"; exit 1 ;;
esac
`, { mode: 0o755 });
  const start = (env = {}, o = {}) => run(ZSH, [at('bin/world-watch-loop.sh')], { env: { WORLD: '4', NODE: at('node'), WATCH_DIR: at('watch'), INTERVAL: '30', ...env }, ...o });
  return { at, start, calls: () => lines(at('calls')) };
}

test('world-watch-loop.sh, one look: the watch, then the alert; its own exit code; a watch that crashes leaves the old report to grow old', { skip: !ZSH }, async () => {
  const l = loop(), dir = l.at('watch');
  assert.equal((await l.start({ ONCE: '1', WATCH_ARGS: '--no-rpc --disk /x' })).code, 1);
  assert.deepEqual(l.calls(), [`${l.at('bin')}/world-watch.mjs --world 4 --state ${dir}/state.json --alert-state ${dir}/alert-state.json --door-closed ${dir}/door-closed --ps - --json --no-rpc --disk /x`,
    `${l.at('bin')}/alert.mjs --from ${dir}/report.json --state ${dir}/alert-state.json`]);
  assert.match(fs.readFileSync(l.at('ps'), 'utf8'), /^\s*\d+\s+[\d:-]+\s+\S/m, 'the process list went through the pipe');
  assert.deepEqual([lines(`${dir}/report.json`), lines(`${dir}/watch.log`)], [['{"look":1}'], ['{"look":1}']]);
  for (const f of ['report.json', 'watch.log']) assert.equal(fs.statSync(path.join(dir, f)).mode & 0o077, 0, f);
  assert.ok(!fs.existsSync(`${dir}/loop.pid`));
  fs.writeFileSync(l.at('crash'), ''); fs.writeFileSync(`${dir}/alert.env`, '');
  assert.equal((await l.start({ ONCE: '1' })).code, 2);
  assert.deepEqual(lines(`${dir}/report.json`), ['{"look":1}'], 'the old report stays: alert.mjs sees its age');
  assert.match(l.calls().at(-1), new RegExp(`alert\\.mjs .* --env-file ${dir}/alert\\.env$`), 'and the alert still runs');
});

test('world-watch-loop.sh, for ever: one per world, the stop file ends it, a signal ends it at once and leaves nothing behind', { skip: !ZSH }, async () => {
  const l = loop(), dir = l.at('watch'), until = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => { setTimeout(r, 50); }); assert.ok(f()); };
  // (the shell of another program that has the old number after a reboot does not block it)
  fs.mkdirSync(dir); fs.writeFileSync(`${dir}/loop.pid`, `${process.pid}\n`);
  let p;
  const first = l.start({}, { onStart: (x) => { p = x; } });
  await until(() => l.calls().length === 2 && lines(`${dir}/loop.pid`)[0] === String(p.pid));
  const second = await l.start();
  assert.equal(second.code, 2); assert.match(second.err, new RegExp(`already running for world 4 \\(pid ${p.pid}\\)`));
  assert.equal(lines(`${dir}/loop.pid`)[0], String(p.pid));
  const sleeps = async () => (await run('/bin/ps', ['-axo', 'pid=,ppid=,command='])).out.split('\n').map((x) => x.trim().split(/\s+/)).filter((x) => x[2] === 'sleep' && x[3] === '30' && x[1] === String(p.pid)).map((x) => x[0]);
  let child = []; for (let i = 0; i < 40 && !child.length; i++) { child = await sleeps(); await new Promise((r) => { setTimeout(r, 50); }); }
  assert.equal(child.length, 1, 'it sleeps now');
  const t0 = Date.now(); p.kill('SIGTERM');
  assert.equal((await first).code, 0); assert.ok(Date.now() - t0 < 5000, 'not after the 30 s of its sleep');
  assert.ok(!fs.existsSync(`${dir}/loop.pid`));
  // (its sleep went with it: told to end, it needs a moment on a busy machine)
  await until(() => { try { process.kill(Number(child[0]), 0); return false; } catch (e) { return e.code === 'ESRCH'; } });
  fs.writeFileSync(l.at('end'), '');
  assert.equal((await l.start()).code, 0, 'the stop file');
  assert.equal(l.calls().length, 4);
});

test('world-watch-loop.sh refuses to guess: no world, an unknown world, a wrong period, no node', { skip: !ZSH }, async () => {
  for (const [env, why] of [[{ WORLD: '' }, /set WORLD/], [{ WORLD: 'four' }, /set WORLD/], [{ WORLD: '9' }, /no worlds\/world-9\.json/], [{ INTERVAL: '5' }, /30 to 3600/], [{ INTERVAL: '1h' }, /30 to 3600/], [{ NODE: '/nope' }, /no Node\.js/]]) {
    const l = loop(), r = await l.start({ ONCE: '1', ...env });
    assert.equal(r.code, 2); assert.match(r.err, why); assert.deepEqual(l.calls(), []);
  }
});

// ---------- the server's last resort, and the journal line ----------
const SEND = path.join(DIR, 'production/alert-send.sh');
const back = (f, minutes) => { const t = unix() - minutes * 60; fs.utimesSync(f, t, t); };

test('alert-send: speaks only when the watch is dead, once in 6 hours a unit, in every format; the address is on no command line', async () => {
  const c = await channel(), dir = mk('send');
  const env = { STATE_DIRECTORY: dir, WYLLS_ALERT_FORMAT: 'discord', WYLLS_ALERT_URL: c.url };
  const send = (unit = 'wylls-herald.service', e = {}) => run('/bin/sh', [SEND, unit], { env: { ...env, ...e } });
  const memory = path.join(dir, 'alert-state.json');
  fs.writeFileSync(memory, '{}');
  assert.match((await send()).out, /the watch runs/); assert.equal(c.got.length, 0);
  back(memory, 16);
  assert.equal((await send()).code, 0); assert.equal(c.got.length, 1);
  assert.match(JSON.parse(c.got[0].body).content, /^\*\*WYLLS watch: FAIL\*\* wylls-herald\.service が止まり/);
  assert.equal(c.got[0].url, new URL(c.url).pathname + new URL(c.url).search, 'the address arrives as it was written');
  assert.match((await send()).out, /less than 6 hours ago/); assert.equal((await send('wylls-keeper.service')).code, 0); assert.equal(c.got.length, 2, 'each unit has its own 6 hours');
  back(path.join(dir, 'alert-send.wylls-herald.service'), 361); await send(); assert.equal(c.got.length, 3);
  fs.rmSync(memory);
  // the other formats; a token; a name that is no unit name
  c.got.length = 0;
  await send('a.service', { WYLLS_ALERT_FORMAT: 'slack' }); await send('b.service', { WYLLS_ALERT_FORMAT: 'json', WYLLS_ALERT_TOKEN: 'T' }); await send('c.service', { WYLLS_ALERT_FORMAT: 'ntfy' }); await send('x"; rm -rf /');
  assert.match(JSON.parse(c.got[0].body).text, /a\.service/);
  assert.deepEqual([JSON.parse(c.got[1].body).urgent, c.got[1].headers.authorization, c.got[0].headers.authorization], [true, 'Bearer T', undefined]);
  assert.match(c.got[2].body, /^c\.service が止まり/); assert.deepEqual([c.got[2].headers.title, c.got[2].headers.priority], ['WYLLS watch: FAIL', 'urgent']);
  assert.match(JSON.parse(c.got[3].body).content, / unknown が止まり/);
  // the same spelling as alert.mjs takes: capitals and stray blanks do not silence the last resort
  c.got.length = 0;
  assert.equal(channelOf({ WYLLS_ALERT_FORMAT: ' Slack ', WYLLS_ALERT_URL: `${c.url} ` }).format, 'slack');
  assert.equal((await send('g.service', { WYLLS_ALERT_FORMAT: ' Slack ', WYLLS_ALERT_URL: `${c.url} ` })).code, 0); assert.equal((await send('h.service', { WYLLS_ALERT_FORMAT: 'NTFY' })).code, 0);
  assert.match(JSON.parse(c.got[0].body).text, /g\.service/); assert.equal(c.got[1].headers.priority, 'urgent');
  // refused: exit 1, not remembered as told. No channel: quiet. A wrong format: exit 2
  c.status = 500;
  const lost = await send('d.service'); assert.equal(lost.code, 1); assert.match(lost.err, /NOT delivered \(curl exit 22\)/); assert.ok(!fs.existsSync(path.join(dir, 'alert-send.d.service')));
  assert.deepEqual(await send('e.service', { WYLLS_ALERT_URL: '' }), { code: 0, out: '', err: '' });
  assert.equal((await send('e.service', { WYLLS_ALERT_FORMAT: 'none' })).code, 2);
  // what `ps` could see
  const bin = mk('bin'); fs.writeFileSync(path.join(bin, 'curl'), `#!/bin/sh\necho "$*" > "${bin}/argv"\ncat > "${bin}/stdin"\n`, { mode: 0o755 });
  await send('f.service', { PATH: `${bin}:/usr/bin:/bin`, WYLLS_ALERT_TOKEN: 'T-SECRET' });
  assert.doesNotMatch(lines(`${bin}/argv`).join(), /SECRET/); assert.match(lines(`${bin}/stdin`).join('\n'), /SECRET[^]*T-SECRET/);
});

test('wylls-status.service: root takes only the words with 429 out of the journal, and world-watch counts them', async () => {
  const dir = mk('journal'), stub = path.join(dir, 'journalctl');
  const line = parseUnit(fs.readFileSync(path.join(DIR, 'production/systemd/wylls-status.service'), 'utf8')).sections.Service.ExecStartPre.find((l) => l.includes('journalctl'));
  const script = /^-\+\/bin\/sh -c '([^']+)'$/.exec(line)[1].replaceAll('$$', '$').replaceAll('/usr/bin/journalctl', stub).replaceAll('/run/wylls/status', dir).replace('/bin/chown wylls-status:wylls', ':');
  assert.doesNotMatch(script, /\/run\/|chown/);
  fs.writeFileSync(stub, `#!/bin/sh
[ -e "${dir}/broken" ] && { echo "no journal" >&2; exit 1; }
case "$*" in
  *wylls-keeper*) echo "fclient rpc: getAccountInfo throttled (429) x7 since the last line; it alone waits 500 ms"; echo "settled 0,3 bell 429 for player ABC" ;;
  *wylls-gateway*) echo "Server responded with 429 Too Many Requests.  Retrying after 500ms delay..."; echo 'GET /f/quota: Error: 429 Too Many Requests:  {"error":{"code": 429, "message":"Too many"}}' ;;
esac
`, { mode: 0o755 });
  const go = async () => { await run('/bin/sh', ['-c', script]); return lines(path.join(dir, 'refusals.txt')); };
  assert.deepEqual(await go(), ['seconds 300', 'herald', 'gateway', 'gateway 429 Too Many', 'gateway 429 Too Many', 'keeper', 'keeper (429) x7', 'world4-judges', 'world-goals'], 'no other word of the journal');
  const w = await world();
  const look = async () => JSON.parse((await node('world-watch.mjs', ['--world', w.file, '--state', path.join(dir, 's.json'), '--no-rpc', '--json', '--refusals', path.join(dir, 'refusals.txt')])).out).checks.filter((c) => c.key.startsWith('rpc.refusals')).map((c) => `${c.level} ${c.detail}`);
  assert.match((await look())[0], /^OK 108 RPC calls refused \(429\) an hour: gateway 24, keeper 84 /);
  fs.writeFileSync(path.join(dir, 'broken'), '');
  assert.equal((await go())[0], 'herald');
  assert.match((await look())[0], /^WARN the journal could not be read/);
});

test('wylls-status.service: its last command adds one line to a file that need not be there, and ends as status-view.mjs does', () => {
  const dir = mk('kept'), line = parseUnit(fs.readFileSync(path.join(DIR, 'production/systemd/wylls-status.service'), 'utf8')).sections.Service.ExecStart[0], file = path.join(dir, 'status.jsonl');
  const script = /^\/bin\/sh -c '([^']+)'$/.exec(line)[1].replaceAll('$$', '$').replace('/opt/wylls/current/node/bin/node', process.execPath).replace('/opt/wylls/current/src/scripts/devnet', DIR).replaceAll('/run/wylls/status', dir).replaceAll('/var/lib/wylls/status', dir);
  assert.doesNotMatch(script, /\/(?:opt|run|var\/lib)\/wylls/);
  const unit = (state) => `Id=wylls-herald.service\nLoadState=loaded\nActiveState=${state}\nSubState=x\nResult=success\nNRestarts=0\nUnitFileState=enabled\n`;
  const go = (state, extra) => { fs.writeFileSync(path.join(dir, 'units.txt'), unit(state)); const r = spawnSync('/bin/sh', ['-c', script], { env: { ...process.env, ...extra }, encoding: 'utf8' }); assert.equal(r.stdout, ''); return [r.status, lines(file).map((l) => JSON.parse(l).overall)]; };
  assert.deepEqual(go('active', {}), [0, ['OK']]);
  assert.deepEqual(go('inactive', {}), [2, ['OK', 'FAIL']]);
  // (its settings are words, not one word)
  assert.deepEqual(go('active', { STATUS_EXTRA_ARGS: `--supervisor ${path.join(dir, 'none.json')} --max-age-s 60` }), [2, ['OK', 'FAIL', 'FAIL']]); assert.match(lines(file).at(-1), /"ai-supervisor\.missing"|cannot read/);
});

test('started through a link, as on a server, each program runs: by the units\' flag, and by hand without it', () => {
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ww-link-')), 'current');
  fs.symlinkSync(fileURLToPath(new URL('../../..', import.meta.url)), link);
  try {
    const run = (flags, f) => spawnSync(process.execPath, [...flags, path.join(link, f), '--nonsense'], { encoding: 'utf8' });
    const flag = ['--preserve-symlinks-main'];
    for (const f of ['scripts/devnet/world-watch.mjs', 'scripts/devnet/alert.mjs', 'scripts/devnet/production/status-view.mjs', 'scripts/devnet/production/vps-release.mjs']) {
      const r = run(flag, f); assert.notEqual(r.status, 0, `${f} with the flag`); assert.match(r.stderr, /unknown|usage/, f);
    }
    for (const f of ['scripts/devnet/world-watch.mjs', 'scripts/devnet/alert.mjs', 'scripts/devnet/production/vps-release.mjs']) {
      const r = run([], f); assert.notEqual(r.status, 0, `${f} by hand`); assert.match(r.stderr, /unknown|usage/, f);
    }
  } finally { fs.rmSync(path.dirname(link), { recursive: true, force: true }); }
});

test('ai-supervisor --stay-on-halt: halted, it stays up, starts nobody and keeps saying so; the file gone, it ends so that systemd starts it afresh', async () => {
  const dir = mk('halt'), state = path.join(dir, 'state'), halt = path.join(state, 'HALT'), health = path.join(state, 'supervisor-health.json'); fs.mkdirSync(state); fs.writeFileSync(halt, '');
  fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify({ world: 'devnet-world4', gateway: 'http://127.0.0.1:1', herald: 'http://127.0.0.1:1', expectProgram: 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr', expectSeason: '5iDH2fZy6jstCpHRvnVxAKY5xqnS63ohAyayvVNPLBHJ', stateRoot: state, pollIntervalMs: 100, residents: [{ id: 'made-up', nation: 1, enabled: true }] }));
  const args = [path.join(DIR, 'ai-supervisor.mjs'), '--config', path.join(dir, 'c.json')], read = () => JSON.parse(fs.readFileSync(health, 'utf8'));
  assert.equal((await run(process.execPath, args)).code, 0, 'without the option it ends at once, as before'); fs.rmSync(health);
  let ended = false; const done = run(process.execPath, [...args, '--stay-on-halt']).then((r) => { ended = true; return r; });
  const wait = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => { setTimeout(r, 100); }); assert.ok(ok()); };
  await wait(() => fs.existsSync(health)); const first = read(); await wait(() => read().updatedAt !== first.updatedAt);
  assert.equal(ended, false); assert.deepEqual([read().fleet.stopped, read().fleet.running], [1, 0]);
  fs.rmSync(halt); const end = await done; assert.equal(end.code, 0); assert.equal(read().fleet.running, 0, 'nobody was started by the one that ends');
  assert.match(end.out, /^\d{4}-\d\d-\d\dT[\d:.]+Z made-up: stopped\n$/, 'its log says it once, not at every look');
  // the Mac's job: launchd starts again only what did not end with 0
  fs.writeFileSync(halt, ''); fs.rmSync(health); const mac = run(process.execPath, [...args, '--stay-on-halt=75']); await wait(() => fs.existsSync(health)); fs.rmSync(halt); assert.equal((await mac).code, 75);
  assert.notEqual((await run(process.execPath, [...args, '--stay-on-halt=x'])).code, 0, 'a number, or nothing');
});
