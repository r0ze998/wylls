#!/usr/bin/env node
// v1-load-test: the Frontier relay (permutation-gateway/src/frontier/server.mjs, the real code and its real
// per-address limits) over an in-process fake chain (the gateway tests' fakeChain), for a LOCAL load test.
// No RPC, no network: every chain call answers from memory. The relay pool's payers read 50 SOL each, so the
// funded routes pass the funds check and reach their own validation (an unsigned or made-up body is refused
// there, after the per-address bucket was taken: what a load test of the caps needs).
//
//   node scripts/load/gateway-offline.mjs --dir DIR --public-port 41827 --port 41828 [--public-proxy xff]
//
// DIR gets throwaway dev files (pool seed, invite secret, state) — random, local, deleted with DIR.
// Ports: 41000–41999 only (the relay's own rule); the load harness passes 41827/41828.
import path from 'node:path';
import { mkdirSync, rmSync } from 'node:fs';
import { CLOCK_SYSVAR } from '../../permutation-gateway/client/src/frontier/addresses.mjs';
import { loadFrontierConfig } from '../../permutation-gateway/src/frontier/config.mjs';
import { startFrontierRelay } from '../../permutation-gateway/src/frontier/server.mjs';
import { A, PROGRAM, SEASON_ID, GENESIS, clockAccount, fakeChain, seasonAccount } from '../../permutation-gateway/test/agent-wallet-fixtures.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const dir = opt('dir');
if (!dir) { console.error('--dir DIR is required'); process.exit(2); }
mkdirSync(dir, { recursive: true });
// (the fixture's program id is new per process: the previous run's dev files belong to another run)
for (const f of ['seed', 'inv', 'state.json', 'state.json.lock']) rmSync(path.join(dir, f), { force: true });
const pub = opt('public-port', '41827'), op = opt('port', '41828');
for (const p of [pub, op]) if (!/^418(2[6-9])$/.test(p)) { console.error(`port ${p}: this harness uses 41826-41829 only`); process.exit(2); }

const chain = fakeChain();
chain.set(A.season, { data: seasonAccount() });
chain.set(CLOCK_SYSVAR, { data: clockAccount(GENESIS + 3_600) });
const rich = new Set();
const multi = chain.getMultipleAccountsInfo;
chain.getMultipleAccountsInfo = async keys => (await multi(keys)).map((a, i) => a ?? (rich.has(String(keys[i])) ? { lamports: 50e9, data: Buffer.alloc(0) } : null));
chain.getBalance = async () => 50e9;

const argv = ['--program', PROGRAM, '--season', String(SEASON_ID), '--port', op, '--public-port', pub, '--dev', '--pool-size', '3',
  '--master-seed-file', path.join(dir, 'seed'), '--invite-secret-file', path.join(dir, 'inv'), '--state-file', path.join(dir, 'state.json')];
const proxy = opt('public-proxy');
if (proxy) argv.push('--public-proxy', proxy);
const cfg = loadFrontierConfig(argv, {});
const relay = await startFrontierRelay(cfg, { connection: chain, log: m => process.stderr.write(`[gateway] ${m}\n`) });
for (const k of relay.ctx.pool.publicKeys()) rich.add(k);
process.stderr.write(`[gateway] offline relay up: public 127.0.0.1:${relay.ports.public}, operator 127.0.0.1:${relay.ports.operator}, strict=${!!proxy}\n`);
const stop = () => { setTimeout(() => process.exit(0), 2_000).unref(); relay.close().finally(() => process.exit(0)); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
