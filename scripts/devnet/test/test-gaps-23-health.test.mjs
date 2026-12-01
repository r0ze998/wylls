// test-gaps-23 (#400 scripts-ops-fix): what could break in the devnet health monitor with PR CI green.
//   - health-loop.sh had no test at all: its UNTIL / FAST_* / INTERVAL guards (an UNTIL already past must refuse, exit 2,
//     before it writes a pid file or runs health.mjs once) were checked by hand only (verify-scriptsops).
//   - worldFrom accepted two services on one port (verify-scriptsops F3).
// Fixtures and fakes only. health-loop.sh runs from a COPY in a temp dir with no health.mjs beside it and NODE = a fake
// recorder script, STATE_DIR = the temp dir: even a broken guard cannot reach health.mjs, the network or the live state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { worldFrom } from '../health.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));

test('worldFrom: two services on one port is a config error naming both (keeper = herald, public = private gateway port)', () => {
  const p = readJson('devnet-new-world-profile.json');
  assert.equal(new Set(Object.values(worldFrom(p).ports)).size, 4, 'the committed world-3 profile has four distinct ports');
  const a = structuredClone(p); a.services.keeperA.api = a.services.herald.listen;
  assert.throws(() => worldFrom(a), (e) => e.code === 'HEALTH_CONFIG' && /services: the keeper port 41140 is also the herald port/.test(e.message));
  const b = structuredClone(p); b.services.relay.publicPort = b.services.relay.port;
  assert.throws(() => worldFrom(b), /services: the gatewayPublic port 41130 is also the gateway port/);
  const c = structuredClone(p); c.services.herald.listen = `127.0.0.1:${c.services.relay.publicPort}`;
  assert.throws(() => worldFrom(c), /services: the gatewayPublic port 41133 is also the herald port/);
});

// ---------- health-loop.sh ----------
const ZSH = ['/bin/zsh', '/usr/bin/zsh'].find((z) => fs.existsSync(z));
// (CI installs zsh for this job: a CI run without it must fail, not skip — the guard would go untested again)
const skip = !ZSH && !process.env.CI ? 'zsh not installed (the live loop runs under zsh on macOS)' : false;

function loop(env) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tg23-loop-'));
  const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin);
  fs.copyFileSync(path.join(DIR, 'health-loop.sh'), path.join(bin, 'health-loop.sh')); // no health.mjs beside it
  // NODE: records its arguments and asks the loop to stop (the stop file), so one run is the whole loop
  const node = path.join(tmp, 'fake-node.sh');
  fs.writeFileSync(node, `#!/bin/sh\necho "$*" >> "${tmp}/node-calls"\nmkdir -p "${tmp}/logs" && touch "${tmp}/logs/devnet-health.stop"\n`, { mode: 0o755 });
  const r = spawnSync(ZSH ?? 'zsh', [path.join(bin, 'health-loop.sh')], {
    env: { PATH: '/usr/bin:/bin', HOME: tmp, STATE_DIR: tmp, NODE: node, ...env }, encoding: 'utf8', timeout: 60_000,
  });
  const read = (f) => { try { return fs.readFileSync(path.join(tmp, f), 'utf8'); } catch { return null; } };
  const out = { status: r.status, stderr: r.stderr, calls: read('node-calls'), pid: read('logs/devnet-health-loop.pid'), log: read('logs/devnet-health.log') ?? '' };
  fs.rmSync(tmp, { recursive: true, force: true });
  return out;
}
const now = () => Math.floor(Date.now() / 1000);

test('health-loop.sh: an UNTIL that is past, now, not a unix time — and the old default 1795550400 — refuses: exit 2, no pid file, health.mjs never run', { skip }, () => {
  const cases = [
    [String(now() - 5), /is in the past: nothing to run/],
    [String(now()), /is in the past: nothing to run/],
    ['1795550400', /UNTIL=1795550400 .*is in the past/], // the loop's old built-in end (season 2), now behind us
    ['tomorrow', /UNTIL=tomorrow is not a unix time/],
    ['-5', /UNTIL=-5 is not a unix time/],
    ['1796353200.5', /is not a unix time/],
  ];
  for (const [UNTIL, why] of cases) {
    const r = loop({ UNTIL });
    assert.equal(r.status, 2, `UNTIL=${UNTIL}: exit ${r.status} ${r.stderr}`);
    assert.match(r.stderr, why, `UNTIL=${UNTIL}`);
    assert.equal(r.calls, null, `UNTIL=${UNTIL}: health.mjs was run`);
    assert.equal(r.pid, null, `UNTIL=${UNTIL}: a pid file was written`);
    assert.doesNotMatch(r.log, /health-loop pid \d+ start/);
  }
});

test('health-loop.sh: FAST_FROM without FAST_TO, INTERVAL 0 or "10m", FAST_INTERVAL 0 → exit 2 before anything runs', { skip }, () => {
  const t = now();
  for (const [env, why] of [
    [{ FAST_FROM: String(t) }, /FAST_FROM and FAST_TO must both be unix times/],
    [{ FAST_TO: String(t + 60) }, /FAST_FROM and FAST_TO must both be unix times/],
    [{ FAST_FROM: 'now', FAST_TO: String(t + 60) }, /FAST_FROM and FAST_TO must both be unix times/],
    [{ INTERVAL: '0' }, /INTERVAL \/ FAST_INTERVAL must be seconds > 0/],
    [{ INTERVAL: '10m' }, /INTERVAL \/ FAST_INTERVAL must be seconds > 0/],
    [{ FAST_INTERVAL: '0' }, /INTERVAL \/ FAST_INTERVAL must be seconds > 0/],
  ]) {
    const r = loop(env);
    assert.equal(r.status, 2, `${JSON.stringify(env)}: exit ${r.status} ${r.stderr}`);
    assert.match(r.stderr, why);
    assert.equal(r.calls, null); assert.equal(r.pid, null);
  }
});

test('health-loop.sh: a future UNTIL (and no UNTIL) runs health.mjs with --state/--report in STATE_DIR, ends on the stop file, removes its pid file', { skip }, () => {
  for (const env of [{ UNTIL: String(now() + 600) }, {}, { HEALTH_ARGS: '--no-world-yet' }]) {
    const r = loop(env);
    assert.equal(r.status, 0, `${JSON.stringify(env)}: ${r.stderr}`);
    const calls = r.calls.trim().split('\n');
    assert.match(calls[0], /\/bin\/health\.mjs --state .*\/evidence\/devnet-health\/state\.json --report .*\/reports\/devnet-health\.md/);
    if (env.HEALTH_ARGS) assert.match(calls[0], / --no-world-yet$/);
    assert.match(calls.at(-1), /health\.mjs --timeline --state /, 'the end-of-loop timeline');
    assert.match(r.log, env.UNTIL ? /health-loop pid \d+ start; until \S/ : /start; until the stop file \(no end\)/);
    assert.match(r.log, /stop file seen; exiting/);
    assert.equal(r.pid, null, 'the pid file is removed at the end');
  }
});
