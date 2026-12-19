// (v1-ops-gaps G-5) health.mjs --host linux: the systemd VPS mode (runbook §9). The default (mac) is covered by
// health.test.mjs / test-gaps-*-health.test.mjs and is unchanged. Key-free: stand-in herald / gateway / keeper on
// 127.0.0.1:0, no RPC (the RPC part is the same in both modes), no ps, no systemctl (units text given), no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LINUX_UNITS, overallOf, parseUnits, runChecks, unitCheck } from '../health.mjs';

const HEALTH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'health.mjs');

function stub(routes) {
  const srv = http.createServer((req, res) => {
    const r = routes[req.url] ?? { status: 404, body: 'nope' };
    res.writeHead(r.status, { 'content-type': typeof r.body === 'string' ? 'text/html' : 'application/json' });
    res.end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, port: srv.address().port })));
}
const unitBlock = (id, o = {}) => [`Id=${id}`, `LoadState=${o.load ?? 'loaded'}`, `ActiveState=${o.active ?? 'active'}`, `SubState=${o.sub ?? 'running'}`, `Result=${o.result ?? 'success'}`, `NRestarts=${o.restarts ?? 0}`].join('\n');
const UNITS_ALL = LINUX_UNITS.map((u) => unitBlock(u.id)).join('\n\n') + '\n';
const DF_ROOT = (gib) => `Filesystem     1024-blocks      Used Available Capacity Mounted on\n/dev/vda1 999 1 ${Math.round(gib * 1024 * 1024)} 1% /\n`;

async function vps({ units = UNITS_ALL, df = 100, publicHost, extra = {} } = {}) {
  const servers = [];
  const up = async (routes) => { const s = await stub(routes); servers.push(s.srv); return s.port; };
  const ph = await up({
    '/h/season': { status: 200, body: { statusName: 'Running', rings: [1, 2], ringsOpened: 2, rMax: 16, rulesetHash: 'ab'.repeat(32) } },
    '/h/status': { status: 200, body: { ingest: { state: 'ok', failures: 0, error: null }, alarms: {}, events: '9', provinces: 2, ws: { open: 1 }, live: [995, 0] } },
  });
  const ANSWER = { kind: 'world-goals', bell: 5, judge: { observations: 3 }, wideFlags: { flags: [] }, achievements: [] };
  const pg = await up({ '/f/season': { status: 200, body: { ok: true } }, '/f/goals/state': { status: 200, body: ANSWER } });
  const pk = await up({ '/v1/status': { status: 401, body: { code: 'Unauthorized' } } });
  const pp = await up({ '/frontier/frontier/': { status: 200, body: '<!doctype html><html></html>' }, '/h/season': { status: 200, body: { statusName: 'Running' } } });
  const goals = fs.mkdtempSync(path.join(os.tmpdir(), 'health-linux-'));
  fs.writeFileSync(path.join(goals, 'archive.jsonl'), '{}\n');
  fs.writeFileSync(path.join(goals, 'answer.json'), JSON.stringify(ANSWER));
  try {
    const r = await runChecks({
      host: 'linux', rpc: false, public: true, logLines: 500, runDir: null, logs: null, goalsDir: goals,
      ports: { herald: ph, gateway: 1, gatewayPublic: pg, keeper: pk }, unitsText: units, dfText: DF_ROOT(df), publicScheme: 'http',
      publicHost: publicHost === undefined ? `127.0.0.1:${pp}` : publicHost, psText: 'never read on linux', ...extra,
    });
    return { ...r, by: Object.fromEntries(r.out.map((c) => [c.key, c])) };
  } finally {
    for (const s of servers) s.close();
    fs.rmSync(goals, { recursive: true, force: true });
  }
}

test('--host linux: a healthy VPS is OK without caffeinate, ps, driver logs, a quick tunnel log or the Mac disk', async () => {
  const r = await vps();
  assert.deepEqual(r.out.filter((c) => c.level !== 'OK'), []);
  assert.equal(overallOf(r.out).level, 'OK');
  assert.match(r.by['goals.gateway'].detail, /read 3.*= answer\.json/, 'the judge dir is --goals-dir (default /var/lib/wylls/world-goals)');
  for (const k of ['unit.herald', 'unit.gateway', 'unit.keeper', 'unit.tunnel', 'unit.world-goals', 'herald.season', 'herald.status', 'gateway.health', 'keeper.api', 'keeper.landed', 'tunnel.host', 'public.page', 'public.season', 'join.check', 'disk.free', 'log.journald']) assert.ok(r.by[k], `check ${k} present`);
  for (const k of Object.keys(r.by)) assert.ok(!/^proc\.|^log\.(season-driver|herald|gateway|keeper-a|tunnel)$/.test(k), `no Mac process / log line: ${k}`);
  assert.ok(!r.by['proc.caffeinate']);
  assert.match(r.by['keeper.landed'].detail, /not checked: pass --keeper-journal/);
  assert.match(r.by['disk.free'].detail, /^100\.0 GiB free/);
  assert.match(r.by['gateway.health'].detail, /HTTP 200/, 'the gateway is checked (no driver log needed)');
});

test('--host linux: a failed, inactive, crash-looped or missing unit is a FAIL; restarts a WARN; world-goals only when installed', async () => {
  const set = (over) => LINUX_UNITS.map((u) => unitBlock(u.id, over[u.id] ?? {})).filter(Boolean).join('\n\n');
  const r = await vps({ units: set({ 'wylls-gateway.service': { active: 'failed', sub: 'failed', result: 'exit-code' }, 'wylls-keeper.service': { restarts: 3 },
    'wylls-tunnel.service': { active: 'inactive', sub: 'dead' }, 'wylls-world-goals.service': { load: 'not-found', active: 'inactive', sub: 'dead' } }) });
  assert.equal(r.by['unit.gateway'].level, 'FAIL');
  assert.equal(r.by['unit.keeper'].level, 'WARN');
  assert.match(r.by['unit.keeper'].detail, /3 restart/);
  assert.equal(r.by['unit.tunnel'].level, 'FAIL');
  assert.equal(r.by['unit.world-goals'].level, 'OK', 'not installed: not wanted');
  assert.match(r.by['goals.judge'].detail, /not installed/i);
  assert.equal(overallOf(r.out).level, 'FAIL');
  const missing = await vps({ units: unitBlock('wylls-herald.service') });
  assert.equal(missing.by['unit.gateway'].level, 'FAIL', 'a wanted unit absent from the output');
  assert.equal(unitCheck(LINUX_UNITS[0], { Id: 'x', ActiveState: 'activating', SubState: 'auto-restart', Result: 'start-limit-hit' }).level, 'FAIL');
  assert.deepEqual(Object.keys(parseUnits(UNITS_ALL)), LINUX_UNITS.map((u) => u.id));
});

test('--host linux: no --public-host is a WARN (no public check), low disk on / is judged, --keeper-journal is read', async () => {
  const r = await vps({ publicHost: null, df: 5, extra: { keeperJournal: { maxLanded: 990, maxSent: 994, sent: 3 } } });
  assert.equal(r.by['tunnel.host'].level, 'WARN');
  assert.ok(!r.by['public.page'], 'no host: the public page is not fetched');
  assert.equal(r.by['disk.free'].level, 'FAIL');
  assert.match(r.by['keeper.landed'].detail, /no rpc or herald live slot|newest landed/);
  const pp = await vps({ extra: { noWorldYet: true, unitsText: [unitBlock('wylls-herald.service'), unitBlock('wylls-tunnel.service')].join('\n\n') } });
  assert.equal(pp.by['world.creation'].level, 'OK');
  assert.equal(pp.by['unit.gateway'].level, 'OK', 'postponed: gateway not expected');
  assert.equal(pp.by['unit.keeper'].level, 'OK');
  assert.match(pp.by['gateway.health'].detail, /postponed/);
});

test('health.mjs CLI: --host takes mac or linux only; --public-host takes a bare host', () => {
  const run = (...a) => spawnSync(process.execPath, [HEALTH, ...a], { encoding: 'utf8', timeout: 20_000 });
  const bad = run('--host', 'windows');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /--host needs mac or linux/);
  const url = run('--host', 'linux', '--public-host', 'https://play.example/x');
  assert.equal(url.status, 2);
  assert.match(url.stderr, /--public-host needs a host name/);
});
