// v1-ops-gaps as a process: `node src/frontier/server.mjs` with --data-dir (G-9), --operator-token-file (G-3) and
// --rpc-fallback (G-2) against two scripted JSON-RPC servers on 127.0.0.1:0 — a primary that answers 503 to every
// request and a fallback with the Season account. The relay's reads come from the fallback, its files land in the
// data dir, the operator token comes from the file. Key-free; every port is ephemeral; no other network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Keypair } from '@solana/web3.js';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { encodeAccount } from '../client/src/frontier/codec.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(HERE, '../src/frontier/server.mjs');
const PROGRAM = Keypair.generate().publicKey.toBase58();
const SEASON_ID = 9n;
const A = new FrontierAddresses({ programId: PROGRAM, seasonId: SEASON_ID });
const SEASON = encodeAccount('Season', {
  SEASON_ID, STATUS: 2, GENESIS_TS: 1_800_000_000n, MARCH_FEE: 10_000n, SEAL_BOND: 20_000n, MIN_REVEAL_PRIORITY_MILLI: 433,
  REVEAL_CU_LIMIT: 26_500, REVEAL_LOADED_LIMIT: 1_146_880, JOIN_GATE: new Uint8Array(32),
});

/** `down`: every request 503; otherwise the Season account and a few reads. `calls`: the methods asked. */
function scripted({ down = false } = {}) {
  const calls = [];
  const account = key => (key === A.season.toString()
    ? { data: [Buffer.from(SEASON).toString('base64'), 'base64'], executable: false, lamports: 1_000_000_000, owner: PROGRAM, rentEpoch: 0, space: SEASON.length }
    : null);
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const msg = JSON.parse(body);
      for (const m of Array.isArray(msg) ? msg : [msg]) calls.push(m.method);
      if (down) { res.statusCode = 503; res.end('down'); return; }
      const reply = m => {
        const ctx = { context: { slot: 42 } };
        const result = { getAccountInfo: () => ({ ...ctx, value: account(m.params[0]) }), getMultipleAccounts: () => ({ ...ctx, value: m.params[0].map(account) }),
          getSignatureStatuses: () => ({ ...ctx, value: m.params[0].map(() => null) }), getBlockHeight: () => 100, getSlot: () => 42 }[m.method]?.();
        return result === undefined ? { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: `not scripted: ${m.method}` } } : { jsonrpc: '2.0', id: m.id, result };
      };
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(Array.isArray(msg) ? msg.map(reply) : reply(msg)));
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, calls, url: `http://127.0.0.1:${server.address().port}` })));
}

test('server.mjs: --data-dir holds the relay files, --operator-token-file is the token, reads fail over to --rpc-fallback', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'v1-ops-gaps-proc-'));
  const data = path.join(dir, 'data');
  const tokenFile = path.join(dir, 'operator.token');
  const TOKEN = 'c3'.repeat(24);
  writeFileSync(tokenFile, `${TOKEN}\n`, { mode: 0o600 });
  const primary = await scripted({ down: true });
  const fallback = await scripted();
  const env = { ...process.env };
  delete env.FRONTIER_OPERATOR_TOKEN; delete env.PS_OPERATOR_TOKEN;
  const child = spawn(process.execPath, [SERVER, '--program', PROGRAM, '--season', SEASON_ID.toString(),
    '--rpc', primary.url, '--rpc-fallback', fallback.url, '--port', '0', '--public-port', '0', '--dev', '--pool-size', '4',
    '--data-dir', data, '--operator-token-file', tokenFile, '--herald', 'http://127.0.0.1:41040'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stderr.on('data', c => { out += c; });
  const exited = new Promise(r => child.on('exit', (code, signal) => r({ code, signal })));
  t.after(() => { child.kill('SIGKILL'); primary.server.close(); fallback.server.close(); rmSync(dir, { recursive: true, force: true }); });
  const port = await new Promise((resolve, reject) => {
    child.stdout.on('data', c => { out += c; const m = /operator 127\.0\.0\.1:(\d+)/.exec(out); if (m) resolve(Number(m[1])); });
    child.on('exit', code => reject(new Error(`relay exited ${code}: ${out}`)));
  });
  const base = `http://127.0.0.1:${port}`;

  for (const f of ['relay-state.json', 'invite.secret', 'relay-master.seed']) assert.ok(existsSync(path.join(data, f)), `${f} in --data-dir`);
  assert.ok(!existsSync(path.join(data, 'operator-token')), 'the token came from the file: none made in the data dir');
  assert.equal(JSON.parse(readFileSync(path.join(data, 'relay-state.json'), 'utf8')).runIdentity.seasonId, SEASON_ID.toString());

  const s = await fetch(`${base}/f/season`);
  assert.equal(s.status, 200, out);
  assert.equal((await s.json()).season, A.season.toString());
  assert.ok(primary.calls.length > 0, 'the primary is asked first');
  assert.ok(fallback.calls.some(m => m === 'getAccountInfo' || m === 'getMultipleAccounts'), 'the Season came from the fallback');
  assert.ok(fallback.calls.every(m => /^get/.test(m)), `the fallback only ever reads: ${fallback.calls}`);
  assert.match(out, /rpc fallback: get\w+ read from rpc #2 \(rpc #1: HTTP 503\)/);
  assert.ok(!out.includes(fallback.url) && !out.includes(primary.url), 'no RPC URL in the log');

  assert.equal((await fetch(`${base}/f/operator/pool`)).status, 403, 'no token: refused');
  assert.notEqual((await fetch(`${base}/f/operator/pool`, { headers: { authorization: `Bearer ${TOKEN}` } })).status, 403, 'the file token opens the operator routes');

  child.kill('SIGTERM');
  assert.equal((await exited).code, 0, out);
});
