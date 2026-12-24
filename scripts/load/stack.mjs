#!/usr/bin/env node
// v1-load-test: start / stop the LOCAL public stack the load harness talks to (scripts/load/README.md).
//
//   node scripts/load/stack.mjs start --run DIR --herald target/release/frontier-herald [--read-limit 600/60|off] [--no-mcp] [--mcp-keys 1]
//     [--header-timeout 10/120|off] [--max-connections 16384|off] [--body-timeout 30/60|off]  (v1-herald-harden, v1-herald-gw-body; passed to the herald)
//   node scripts/load/stack.mjs stop  --run DIR
//
//   herald   127.0.0.1:41826  --fixture conquest (synthetic season, no chain), --web permutation-server/web,
//                             --relay 127.0.0.1:41827 (its /gw proxy), --chat-dir DIR/chat
//   gateway  127.0.0.1:41827  public listener (the herald's /gw target), 41828 operator; scripts/load/gateway-offline.mjs
//                             (the real relay code over an in-process fake chain; --public-proxy xff = strict mode)
//   MCP      127.0.0.1:41829  the public read-only MCP (bin/wylls-mcp-public.mjs) over the herald, one local key
//
// DIR/pids.json records each PID with its start time and command; `stop` signals a PID only while `ps` still shows
// that start time and command (a reused PID is never touched), then deletes the entry. Nothing else is ever stopped.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { request, agentFor, sleep } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [cmd, ...args] = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const flag = k => args.includes(`--${k}`);
const run = opt('run');
if (!run || !['start', 'stop'].includes(cmd)) { console.error('usage: stack.mjs start|stop --run DIR [--herald BIN] [--read-limit B/R|off] [--no-mcp]'); process.exit(64); }
const PIDS = path.join(run, 'pids.json');
const lstart = pid => { try { return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)]).toString().trim(); } catch { return null; } };
const command = pid => { try { return execFileSync('ps', ['-o', 'command=', '-p', String(pid)]).toString().trim(); } catch { return null; } };
const load = () => (existsSync(PIDS) ? JSON.parse(readFileSync(PIDS, 'utf8')) : []);
const save = list => writeFileSync(PIDS, `${JSON.stringify(list, null, 1)}\n`);

function portsFree() {
  for (const p of [41826, 41827, 41828, 41829]) {
    let out = '';
    try { out = execFileSync('lsof', ['-nP', `-iTCP:${p}`, '-sTCP:LISTEN']).toString(); } catch { /* none */ }
    if (out.trim()) throw new Error(`port ${p} is in use:\n${out}`);
  }
}

function launch(name, bin, argv, env = {}) {
  const log = openSync(path.join(run, `${name}.log`), 'a');
  const c = spawn(bin, argv, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', log, log], detached: true });
  c.unref();
  const entry = { name, pid: c.pid, lstart: null, marker: argv.find(a => a.includes('41826') || a.includes('41827') || a.includes('gateway-offline') || a.includes('wylls-mcp-public')) ?? bin };
  for (let i = 0; i < 20 && !entry.lstart; i++) entry.lstart = lstart(c.pid);
  return entry;
}

async function up(url, ms = 20_000) {
  const agent = agentFor(1);
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(250)) {
    const r = await request(agent, url, { timeoutMs: 2_000 });
    if (r.status > 0) { agent.destroy(); return r.status; }
  }
  agent.destroy();
  throw new Error(`${url} did not answer within ${ms} ms`);
}

if (cmd === 'start') {
  const herald = opt('herald');
  if (!herald || !existsSync(herald)) { console.error('--herald BIN: the frontier-herald binary (built from this worktree)'); process.exit(2); }
  if (load().length) { console.error(`${PIDS} lists running processes: stop them first`); process.exit(2); }
  portsFree();
  mkdirSync(path.join(run, 'chat'), { recursive: true });
  const list = [];
  const hargs = ['--fixture', 'conquest', '--data', path.join(run, 'hdata'), '--listen', '127.0.0.1:41826', '--web', path.join(ROOT, 'permutation-server/web/frontier'),
    '--relay', '127.0.0.1:41827', '--chat-dir', path.join(run, 'chat')];
  if (opt('read-limit')) hargs.push('--read-limit', opt('read-limit'));
  // (v1-herald-harden: the accept loop's header timeout and connection cap, src/conn.rs)
  for (const f of ['header-timeout', 'max-connections', 'body-timeout']) if (opt(f)) hargs.push(`--${f}`, opt(f));
  list.push(launch('herald', path.resolve(herald), hargs));
  save(list);
  list.push(launch('gateway', process.execPath, [path.join(ROOT, 'scripts/load/gateway-offline.mjs'), '--dir', path.join(run, 'gw'), '--public-port', '41827', '--port', '41828', '--public-proxy', 'xff']));
  save(list);
  await up('http://127.0.0.1:41826/h/season');
  await up('http://127.0.0.1:41827/f/season');
  if (!flag('no-mcp')) {
    const keys = path.join(run, 'mcp-keys.json');
    const tokens = [];
    for (let k = 0; k < Number(opt('mcp-keys', '1')); k++) {
      const out = execFileSync(process.execPath, [path.join(ROOT, 'workstreams/03-composability/mcp/bin/wylls-mcp-key.mjs'), 'add', '--file', keys, '--label', `load-test-${k}`, '--kind', 'service', '--operator', 'load-test'], { cwd: ROOT }).toString();
      const token = /wylls_pk_\S+/.exec(out)?.[0];
      if (!token) throw new Error('no key token printed');
      tokens.push(token);
    }
    writeFileSync(path.join(run, 'mcp-key.txt'), `${tokens.join('\n')}\n`, { mode: 0o600 });
    chmodSync(path.join(run, 'mcp-key.txt'), 0o600);
    list.push(launch('mcp', process.execPath, [path.join(ROOT, 'workstreams/03-composability/mcp/bin/wylls-mcp-public.mjs')],
      { WYLLS_MCP_PUBLIC_PORT: '41829', WYLLS_MCP_PUBLIC_HERALD: 'http://127.0.0.1:41826', WYLLS_MCP_PUBLIC_KEYS: keys, WYLLS_MCP_PUBLIC_TRUST_PROXY: '1' }));
    save(list);
    await up('http://127.0.0.1:41829/public/mcp');
  }
  console.log(JSON.stringify(list));
} else {
  const left = [];
  for (const e of load()) {
    const now = lstart(e.pid), c = command(e.pid);
    if (!now) { console.log(`${e.name} ${e.pid}: already gone`); continue; }
    if (now !== e.lstart || !c?.includes(e.marker)) { console.log(`${e.name} ${e.pid}: start time or command differs (not ours any more): left alone`); continue; }
    process.kill(e.pid, 'SIGTERM');
    let gone = false;
    for (let i = 0; i < 40 && !gone; i++) { await sleep(100); gone = lstart(e.pid) !== e.lstart; }
    if (!gone && lstart(e.pid) === e.lstart) { process.kill(e.pid, 'SIGKILL'); await sleep(200); }
    if (lstart(e.pid) === e.lstart) left.push(e);
    console.log(`${e.name} ${e.pid}: ${lstart(e.pid) === e.lstart ? 'STILL RUNNING' : 'stopped'}`);
  }
  save(left);
}
