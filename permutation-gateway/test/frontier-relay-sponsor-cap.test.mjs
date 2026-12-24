// fix-relay-403 (r0ze Q-I25-1V-1 (a), 2026-12-07; reports/verify-pr554.md): with --sponsor-join on a live cluster the relay's
// pool is funded for the operator's capped Joins, so the PUBLIC POST /f/relay must not pay any other shape outside those
// caps: 403 SponsorActOff before anything is simulated or sent. Localnet and the operator listener: as before. A gateway
// without --sponsor-join, or with item25-actions' --sponsor-acts (its book), is not refused by THIS gate.
// Over a scripted chain; no network except in-process handlers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey } from '@solana/web3.js';
import { toBase64 } from '../client/src/bytes.mjs';
import { encode as base58 } from '../client/src/base58.mjs';
import { CLOCK_SYSVAR, FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { encodeAccount } from '../client/src/frontier/codec.mjs';
import { commit, pack } from '../client/src/frontier/seal.mjs';
import { shapeMessage } from '../client/src/frontier/shapes.mjs';
import { relayLoadedLimit } from '../client/src/frontier/budgets.mjs';
import { parseTransaction, wireTransaction } from '../client/src/solana-tx.mjs';
import { signTalk, verifyTalk } from '../client/src/talk-node.mjs';
import { createFrontierApps } from '../src/frontier/app.mjs';
import { PayerPool } from '../src/frontier/payers.mjs';
import { call } from './gateway-fixtures.mjs';

const PROGRAM = Keypair.generate().publicKey.toBase58();
const SEASON_ID = 5n;
const A = new FrontierAddresses({ programId: PROGRAM, seasonId: SEASON_ID });
const GENESIS = 1_800_000_000;
const BLOCKHASH = Keypair.generate().publicKey.toBase58();
const HOLD = [-3, 7, 11];

const seasonAccount = () => encodeAccount('Season', { SEASON_ID, STATUS: 2, GENESIS_TS: BigInt(GENESIS), MARCH_FEE: 10_000n, SEAL_BOND: 20_000n,
  MIN_REVEAL_PRIORITY_MILLI: 433, REVEAL_CU_LIMIT: 26_000, REVEAL_LOADED_LIMIT: 1_048_576, JOIN_GATE: new Uint8Array(32) });
function clockAccount(unix) {
  const b = Buffer.alloc(40);
  b.writeBigUInt64LE(77n, 0);
  b.writeBigInt64LE(BigInt(unix), 32);
  return b;
}

/** A scripted chain that verifies signatures, charges 5,000 a signature and finalizes every send. */
function fakeChain() {
  const c = {
    accounts: new Map(), sent: [], simulated: 0, statuses: new Map(),
    set(key, v) { c.accounts.set(String(key), { lamports: v.lamports ?? 1_000_000_000, data: Buffer.from(v.data ?? []) }); },
    getAccountInfo: async key => c.accounts.get(new PublicKey(key).toBase58()) ?? null,
    getMultipleAccountsInfo: async keys => keys.map(k => c.accounts.get(new PublicKey(k).toBase58()) ?? null),
    getBalance: async key => c.accounts.get(new PublicKey(key).toBase58())?.lamports ?? 0,
    getLatestBlockhash: async () => ({ blockhash: BLOCKHASH, lastValidBlockHeight: 150 }),
    getBlockHeight: async () => 100,
    getSlot: async () => 77,
    simulateTransaction: async (vtx, cfg) => {
      c.simulated++;
      const tx = parseTransaction(vtx.serialize());
      for (const [i, s] of tx.signers.entries()) {
        if (!verifyTalk(tx.message, tx.signatures[i], new PublicKey(s).toBytes())) return { value: { err: 'SignatureFailure', logs: [] } };
      }
      const payer = tx.signers[0];
      const post = BigInt(c.accounts.get(payer)?.lamports ?? 0) - 5_000n * BigInt(tx.signers.length);
      return { value: { err: null, logs: [], unitsConsumed: 9_000, accounts: cfg.accounts.addresses.map(a => (a === payer ? { lamports: Number(post), data: ['', 'base64'] } : null)) } };
    },
    sendRawTransaction: async raw => {
      const tx = parseTransaction(new Uint8Array(raw));
      c.sent.push(tx);
      const signature = base58(tx.signatures[0]);
      c.statuses.set(signature, { slot: 77, confirmationStatus: 'finalized', err: null });
      return signature;
    },
    getSignatureStatuses: async sigs => ({ value: sigs.map(s => c.statuses.get(s) ?? null) }),
  };
  return c;
}

/** A relay whose pool is FUNDED (2 SOL a payer, as after SPONSORED-JOIN-RUNBOOK §5). `extra` lands in cfg as the flags would. */
function relay({ cluster = 'devnet', extra = {} } = {}) {
  const chain = fakeChain();
  const pool = new PayerPool({ masterSeed: Buffer.alloc(32, 7), n: 8, dev: true });
  for (const k of pool.publicKeys()) chain.set(k, { lamports: 2_000_000_000 });
  chain.set(A.season, { data: seasonAccount() });
  chain.set(CLOCK_SYSVAR, { data: clockAccount(GENESIS + 3_600) });
  const store = { state: {}, save() {} };
  const cfg = { cluster, programId: PROGRAM, seasonId: String(SEASON_ID), heraldPeer: '127.0.0.1', heraldUrl: 'http://127.0.0.1:41040', minPoolSol: 1,
    operatorToken: 'op-token', publicProxy: 'xff', ...extra };
  // (joinSponsor: null — the Join book is item25-1's; this gate reads only the flags, so it holds with or without the book)
  const apps = createFrontierApps({ cfg, connection: chain, pool, store, log: () => {}, ...(cfg.sponsorJoin ? { joinSponsor: null } : {}) });
  return { ...apps, chain, pool, store };
}

const wallet = Keypair.generate();
// (devnet-relay-loaded-limit: a devnet relay takes every shape at LOADED_MAX, so each builder carries its cluster's limit)
function harvestTx(feePayer, signer = Keypair.generate(), cluster = 'devnet') {
  const accounts = { actor: signer.publicKey.toBase58(), season: A.season, citizen: A.citizen(wallet.publicKey.toBase58()), holding: A.holding(...HOLD),
    province: A.province(HOLD[0], HOLD[1]), frontier: A.frontier };
  const message = shapeMessage({ programId: PROGRAM, name: 'Harvest', accounts, fields: {}, feePayer, recentBlockhash: Keypair.generate().publicKey.toBase58(), loadedLimit: relayLoadedLimit(cluster) });
  return toBase64(wireTransaction(message, { [signer.publicKey.toBase58()]: signTalk(message, signer) }));
}
function settleTx(feePayer, cluster = 'devnet') {
  const pl = pack({ hostId: 1n, arriveBell: 147, destP: 0, destQ: 0, destTile: 0, stance: 0, retreatBps: 0, pathLen: 0, path: new Uint8Array(12) });
  const accounts = { payer: feePayer, season: A.season, holding: A.holding(...HOLD), dest_province: A.province(-2, 7), inputs: A.clashInputs(-2, 7, 147),
    slot: A.arrivalSlot(-2, 7, 147, 3, 0), home_province: A.province(-3, 7), anchor_or_archive: A.bellAnchor(147, 4), slot_beneficiary: feePayer, resolver: feePayer,
    holding_rent_payer: Keypair.generate().publicKey.toBase58(), settle_beneficiary: feePayer };
  const message = shapeMessage({ programId: PROGRAM, name: 'SettleTransit', accounts, fields: { transit_slot: 1, commit: commit(pl, new Uint8Array(32)), seal: new Uint8Array(165),
    beneficiary: new PublicKey(feePayer).toBytes() }, feePayer, recentBlockhash: Keypair.generate().publicKey.toBase58(), loadedLimit: relayLoadedLimit(cluster) });
  return toBase64(wireTransaction(message));
}
function joinTx(feePayer, w = Keypair.generate(), cluster = 'devnet') {
  const accounts = { actor: w.publicKey.toBase58(), wallet: w.publicKey.toBase58(), season: A.season, citizen: A.citizen(w.publicKey.toBase58()),
    joinshard: A.joinShardFor(2, w.publicKey.toBase58()), frontier: A.frontier };
  const message = shapeMessage({ programId: PROGRAM, name: 'Join', accounts, fields: { faction: 2, session: Keypair.generate().publicKey.toBytes(), session_expiry: BigInt(GENESIS + 86_400) },
    feePayer, recentBlockhash: BLOCKHASH, loadedLimit: relayLoadedLimit(cluster) });
  return toBase64(wireTransaction(message, { [w.publicKey.toBase58()]: signTalk(message, w) }));
}

const viaTunnel = n => ({ ip: '127.0.0.1', headers: { 'x-forwarded-for': `198.51.100.${n}` } });
async function feePayerOf(app, opts) {
  const g = await call(app, 'GET', '/f/relay', opts);
  assert.equal(g.status, 200, JSON.stringify(g.json));
  return g.json.feePayer;
}
const OP = { ip: '127.0.0.1', headers: { authorization: 'Bearer op-token' } };

test('devnet + --sponsor-join, funded pool: the public POST /f/relay pays NO player shape outside the caps (403 SponsorActOff, nothing simulated or sent)', async () => {
  const r = relay({ extra: { sponsorJoin: true } });
  const out = [];
  for (let i = 1; i <= 5; i++) {
    const res = await call(r.public, 'POST', '/f/relay', { body: { tx: harvestTx(await feePayerOf(r.public, viaTunnel(i))) }, ...viaTunnel(i) });
    out.push(`${res.status} ${res.json.code ?? 'ok'}`);
  }
  assert.deepEqual(out, Array(5).fill('403 SponsorActOff'), 'before fix-relay-403: 5 × "200 ok", paid by the pool and counted nowhere (verify-pr554 probe)');
  assert.equal(r.chain.simulated, 0, 'refused before any RPC simulation');
  assert.equal(r.chain.sent.length, 0, 'nothing sent');
  assert.deepEqual(r.store.state.quota ?? {}, {}, 'no quota charged either');
});

test('devnet + --sponsor-join: a settle shape on the public listener is refused the same way', async () => {
  const r = relay({ extra: { sponsorJoin: true } });
  const res = await call(r.public, 'POST', '/f/relay', { body: { tx: settleTx(await feePayerOf(r.public, viaTunnel(9))) }, ...viaTunnel(9) });
  assert.equal(res.status, 403);
  assert.equal(res.json.code, 'SponsorActOff');
  assert.equal(r.chain.sent.length, 0);
});

test('a Join on POST /f/relay is still told to use POST /f/join (400 RelayRejected comes first)', async () => {
  const r = relay({ extra: { sponsorJoin: true } });
  const res = await call(r.public, 'POST', '/f/relay', { body: { tx: joinTx(await feePayerOf(r.public, viaTunnel(3))) }, ...viaTunnel(3) });
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'RelayRejected');
});

test('unchanged: the operator listener (keepers, operator tools) and localnet still relay with --sponsor-join', async () => {
  // (A live cluster's public listener without --sponsor-join, or with item25-actions' --sponsor-acts, is not refused by
  // this gate — the rule test below; item25-actions (#561) itself refuses the former and books the latter.)
  const cases = [
    ['operator listener, devnet + --sponsor-join', relay({ extra: { sponsorJoin: true } }), 'operator', 'devnet'],
    ['localnet + --sponsor-join, public', relay({ cluster: 'localnet', extra: { sponsorJoin: true, publicProxy: undefined } }), 'public-local', 'localnet'],
  ];
  for (const [what, r, surface, cluster] of cases) {
    const app = surface === 'operator' ? r.operator : r.public;
    const opts = surface === 'operator' ? OP : { ip: '203.0.113.9' };
    const res = await call(app, 'POST', '/f/relay', { body: { tx: harvestTx(await feePayerOf(app, opts), undefined, cluster) }, ...opts });
    assert.equal(res.json.ok, true, `${what}: ${JSON.stringify(res.json)}`);
    assert.equal(r.chain.sent.length, 1, `${what}: one send`);
  }
});

test('refusePublicRelayOutsideCap: the exact rule', async () => {
  // (imported here, so the route tests above still run — and fail — on a tree without the gate)
  const { refusePublicRelayOutsideCap } = await import('../src/frontier/routes/relay.mjs');
  const refused = (cfg, surface = 'public') => {
    try { refusePublicRelayOutsideCap({ cfg }, { surface }); return null; } catch (e) { return `${e.status} ${e.code}`; }
  };
  for (const cluster of ['devnet', 'testnet', 'mainnet-beta']) assert.equal(refused({ cluster, sponsorJoin: true }), '403 SponsorActOff', cluster);
  assert.equal(refused({ cluster: 'devnet', sponsorJoin: true }, 'operator'), null);
  assert.equal(refused({ cluster: 'localnet', sponsorJoin: true }), null);
  assert.equal(refused({ cluster: 'devnet' }), null);
  assert.equal(refused({ cluster: 'devnet', sponsorJoin: 'yes' }), null, 'only the parsed boolean flag');
  assert.equal(refused({ cluster: 'devnet', sponsorJoin: true, sponsorActs: true }), null);
  assert.equal(refused(undefined), null);
});
