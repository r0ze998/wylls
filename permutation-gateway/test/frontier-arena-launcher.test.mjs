// AI General arena, Phase 1: the launcher's `--ai-generals <register>` — the register's admitted Generals become the
// world's external residents (⑤B path) and each General's world proxy asks its fair-play gate before a write is passed
// on (arena/arena-world.mjs, arena/fairplay.mjs). Stand-in processes (runner, herald, relay) in a temp dir, loopback
// 41502–41521 only (the arena range 41500–41549); every process is stopped by the world's stop. No key, no chain.
import test from 'node:test';
import { admitAfterSmoke, passSmoke } from './fixtures/arena-world.mjs';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fsp } from 'node:fs';
import { parseConfig, startWorld, NATURAL_WORLD_PRESET } from '../src/frontier/local-play-launcher.mjs';
import * as LP from '../../permutation-server/web/frontier/flocalplay.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { admitGeneral, emptyRegister, registerGeneral } from '../src/frontier/arena/generals.mjs';
import { arenaEventsOf, lineupFromRegisterFile } from '../src/frontier/arena/arena-world.mjs';
import { fairPlaySummary } from '../src/frontier/arena/fairplay.mjs';

const WALLET = 'BbPGAbHDvV5U43zQ5E8FmSnEzZ7r2vwWAZWTNAPTTSUT';
const EXT = ['5fQPsn8hoaVddFG26cWQ5QFdqxWtUPNaZ9zH2E6LYzFn', 'C676sUVBzYBPsrUhf931tBwdM4XczCaG4jpChGnmMSwJ'];
const SEASON = seasonAddresses(LP.LOCAL_PLAY_PROGRAM, '11').season;
const T0 = Date.UTC(2026, 11, 11, 1);

async function tree(t) {
  const tmp = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), 'wylls-arena-test-')));
  t.after(() => fsp.rm(tmp, { recursive: true, force: true }));
  const script = async (rel, source) => { const f = path.join(tmp, rel); await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, `#!${process.execPath}\n${source}`, { mode: 0o755 }); return f; };
  const head = `const fs = require('node:fs'), path = require('node:path'), http = require('node:http');\nconst arg = k => process.argv[process.argv.indexOf(k) + 1];\nprocess.on('SIGINT', () => process.exit(0));\n`;
  const runner = await script('bin/natural-runner', head + `
console.log(JSON.stringify({ program: ${JSON.stringify(LP.LOCAL_PLAY_PROGRAM)}, rpc_url: 'http://127.0.0.1:' + arg('--rpc-port'), season: ${JSON.stringify(SEASON)}, season_id: 11,
  player_wallet: arg('--player-wallet'), artifact: { sha256: arg('--artifact-sha256') }, world: 'natural', world_preset: 'local-natural-v1' }));
console.log(JSON.stringify({ schema: 'x', natural_step: 'ready-for-join', home_provinces: [{ nation: 1, p: '-1', q: '2' }] }));
setInterval(() => {}, 1000);
`);
  const herald = await script('bin/herald', head + `
const [host, port] = arg('--listen').split(':');
http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ herald: true, path: req.url })); }).listen(Number(port), host);
`);
  // (a stand-in relay: every request it is passed is written down, so a request the gate answered itself is absent)
  await script('permutation-gateway/src/frontier/local-play-relay-server.mjs', `import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
const arg = k => process.argv[process.argv.indexOf(k) + 1];
process.on('SIGINT', () => process.exit(0));
const seen = path.join(${JSON.stringify(tmp)}, 'seen-' + arg('--listen-port') + '.log');
fs.writeFileSync(path.join(${JSON.stringify(tmp)}, 'relay-' + arg('--listen-port') + '.json'), JSON.stringify(process.argv.slice(2)));
http.createServer((req, res) => { fs.appendFileSync(seen, req.method + ' ' + req.url + '\\n'); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ relay: arg('--wallet'), path: req.url })); })
  .listen(Number(arg('--listen-port')), '127.0.0.1', () => console.log(JSON.stringify({ listen: '127.0.0.1:' + arg('--listen-port') })));
`);
  await fsp.mkdir(path.join(tmp, 'permutation-server/web'), { recursive: true });
  const so = path.join(tmp, 'bin/program.so'); await fsp.writeFile(so, 'x');
  // the operator's register: two creators, one admitted General each (+ one registered, not admitted)
  const reg = emptyRegister();
  const g0 = registerGeneral(reg, { creator: 'kai', playKey: EXT[0], persona: { name: '風林' }, now: T0 });
  const g1 = registerGeneral(reg, { creator: 'mio', playKey: EXT[1], persona: { name: '火山' }, now: T0 });
  registerGeneral(reg, { creator: 'ren', playKey: WALLET, persona: { name: '待機' }, now: T0 });
  await admitAfterSmoke(reg, g0.id, { now: T0 + 1 }); await admitAfterSmoke(reg, g1.id, { now: T0 + 2 });
  const regFile = path.join(tmp, 'generals.json'); await fsp.writeFile(regFile, JSON.stringify(reg));
  const c = { root: tmp, data: path.join(tmp, 'data'), runner, naturalRunner: runner, herald, depart: runner, preview: runner, resident: runner, artifact: so, artifactSha: 'cd'.repeat(32),
    port: 41502, worldPort: 41504, economy: 'page-signed-v1', worldPreset: NATURAL_WORLD_PRESET,
    guard: { naturalFirstLineMs: 8000, externalFund: async () => {}, externalListenTries: 30 } };
  await fsp.mkdir(c.data, { recursive: true });
  return { tmp, c, so, reg, regFile, g0, g1 };
}

test('--ai-generals: the register\'s admitted Generals are the external residents; refused with --external-residents, a relative path, none admitted', { timeout: 30000 }, async t => {
  const { tmp, c, so, regFile, g0, g1 } = await tree(t);
  const base = { root: tmp, data: path.join(tmp, 'data2'), runner: c.runner, herald: c.herald, depart: c.runner, preview: c.runner, resident: c.runner, artifact: so, 'artifact-sha': 'cd'.repeat(32),
    'world-preset': 'local-natural-v1', 'natural-runner': c.naturalRunner, economy: 'page-signed-v1', port: '41502', 'world-port': '41504' };
  const argv = o => Object.entries(o).flatMap(([k, v]) => [`--${k}`, String(v)]);
  const cfg = await parseConfig(argv({ ...base, 'ai-generals': regFile }));
  assert.deepEqual(cfg.externalResidents, EXT);
  assert.deepEqual([cfg.arena.register, cfg.arena.lineup.map(g => g.id)], [regFile, [g0.id, g1.id]]);
  const refused = (o, code) => assert.rejects(parseConfig(argv(o)), e => e.code === code, code);
  await refused({ ...base, 'ai-generals': regFile, 'external-residents': EXT[0] }, 'AiGeneralsWithExternalResidents');
  await refused({ ...base, 'ai-generals': 'generals.json' }, 'InvalidAiGenerals');
  await refused({ ...base, 'ai-generals': path.join(tmp, 'missing.json') }, 'InvalidAiGenerals');
  const none = path.join(tmp, 'none.json'); await fsp.writeFile(none, JSON.stringify(emptyRegister()));
  await refused({ ...base, 'ai-generals': none }, 'NoAdmittedGenerals');
  const { 'world-preset': _p, 'natural-runner': _n, ...plain } = base;
  await refused({ ...plain, 'ai-generals': regFile }, 'ExternalResidentsNeedNatural');
  await refused({ ...base, 'ai-generals': regFile, 'prize-epochs': '1' }, 'AiResidentsInPaidWindow');
  assert.deepEqual(lineupFromRegisterFile(regFile).lineup.map(g => g.creator), ['kai', 'mio']);
});

test('a General\'s proxy: a submit with no context or past the timeout is answered by the gate (never reaches its relay); the events are logged', { timeout: 60000 }, async t => {
  const { tmp, c, regFile } = await tree(t);
  const cfg = { ...c, arena: { register: regFile, lineup: lineupFromRegisterFile(regFile).lineup, limits: { actionTimeoutMs: 1000, actsPerDay: 2, timeoutShareFlag: 0.2 } } };
  // (the gate's clock is the wall clock in the launcher; the limits are shortened for this test only)
  const w = await startWorld(cfg, WALLET, 0, () => {}, undefined, { external: EXT });
  t.after(() => w.stop());
  assert.deepEqual(w.external, { [EXT[0]]: 'http://localhost:41514', [EXT[1]]: 'http://localhost:41516' });
  const post = (port, route) => fetch(`http://localhost:${port}${route}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:41502' }, body: '{}' });
  const r1 = await post(41514, '/gw/f/local-play/act/submit');
  assert.deepEqual([r1.status, (await r1.json()).error], [409, 'ArenaNoContext']);
  assert.equal((await post(41514, '/gw/f/local-play/act/context')).status, 200);
  const ok = await post(41514, '/gw/f/local-play/act/submit');
  assert.deepEqual([ok.status, (await ok.json()).path], [200, '/f/local-play/act/submit'], 'within the window: passed on to ITS relay');
  assert.equal((await post(41514, '/gw/f/local-play/march/capability')).status, 200);
  await new Promise(r => setTimeout(r, 1100));
  const late = await post(41514, '/gw/f/local-play/march/submit');
  assert.deepEqual([late.status, (await late.json()).error], [408, 'ArenaActionTimeout']);
  await post(41514, '/gw/f/local-play/act/context'); assert.equal((await post(41514, '/gw/f/local-play/act/submit')).status, 200);
  await post(41514, '/gw/f/local-play/act/context');
  const capped = await post(41514, '/gw/f/local-play/act/submit');
  assert.deepEqual([capped.status, (await capped.json()).error], [429, 'ArenaDailyCap']);
  // the other General's gate is its own
  await post(41516, '/gw/f/local-play/act/context'); assert.equal((await post(41516, '/gw/f/local-play/act/submit')).status, 200);
  // reads pass untouched; the relay saw exactly what the gate passed on
  assert.equal((await fetch('http://localhost:41514/h/status')).status, 200);
  const seen = (await fsp.readFile(path.join(tmp, 'seen-41515.log'), 'utf8')).trim().split('\n');
  assert.deepEqual(seen, ['POST /f/local-play/act/context', 'POST /f/local-play/act/submit', 'POST /f/local-play/march/capability', 'POST /f/local-play/act/context', 'POST /f/local-play/act/submit', 'POST /f/local-play/act/context']);
  const dir = path.join(c.data, (await fsp.readdir(c.data))[0]);
  const arena = JSON.parse(await fsp.readFile(path.join(dir, 'arena.json'), 'utf8'));
  assert.deepEqual([arena.schema, arena.test_only, arena.generals.map(g => g.playKey), arena.limits.actsPerDay], ['wylls-arena-world-v1', true, EXT, 2]);
  const ev = await fsp.readFile(path.join(dir, 'arena-events.jsonl'), 'utf8');
  const s0 = fairPlaySummary(arenaEventsOf(ev, arena.generals[0].id));
  assert.deepEqual([s0.acts, s0.timeouts, s0.noContext, s0.capped, s0.flagged], [2, 1, 1, 1, true]);
  assert.equal(fairPlaySummary(arenaEventsOf(ev, arena.generals[1].id)).acts, 1);
  // owner Q-AIM-8 "equal caps": the PERSON in an arena world gets the same turn cap (their relay: --resident-turns on the
  // residents' lease directory) and the same daily allowance on their proxy (no action timeout for a person)
  const relayArgs = JSON.parse(await fsp.readFile(path.join(tmp, 'relay-41507.json'), 'utf8'));
  const g0 = JSON.parse(await fsp.readFile(path.join(tmp, 'relay-41515.json'), 'utf8'));
  const at = (a, k) => a[a.indexOf(k) + 1];
  assert.equal(at(relayArgs, '--wallet'), WALLET);
  assert.equal(at(relayArgs, '--resident-turns'), at(g0, '--resident-turns'), 'one lease directory for the person and the Generals');
  assert.equal((await post(41506, '/gw/f/local-play/act/submit')).status, 409, 'the person\'s proxy has its gate too');
  await post(41506, '/gw/f/local-play/act/context'); await new Promise(r => setTimeout(r, 1100));
  assert.equal((await post(41506, '/gw/f/local-play/act/submit')).status, 200, 'no action timeout for a person');
  await post(41506, '/gw/f/local-play/act/context'); assert.equal((await post(41506, '/gw/f/local-play/act/submit')).status, 200);
  await post(41506, '/gw/f/local-play/act/context');
  assert.equal((await post(41506, '/gw/f/local-play/act/submit')).status, 429, 'the same daily allowance as a General');
  // the external roster is the ⑤B one, unchanged
  assert.deepEqual(JSON.parse(await fsp.readFile(path.join(dir, 'externals.json'), 'utf8')).wallets, EXT);
  await w.stop();
  await assert.rejects(fetch('http://localhost:41514/h/status'));
});
