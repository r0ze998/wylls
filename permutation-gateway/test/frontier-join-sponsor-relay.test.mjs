// item25-1: the operator-paid Join end to end through the relay's POST /f/join over a scripted chain (no network, no
// devnet): the daily caps and per-wallet / per-address / per-guest-key limits around the existing sponsor path, replay
// protection, refusals that send and count nothing, an ambiguous send that stays counted, the off switch on a live
// cluster, the metrics routes, and log lines without client addresses. Keys here are throwaway test keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey } from '@solana/web3.js';
import { toBase64 } from '../client/src/bytes.mjs';
import { encode as base58 } from '../client/src/base58.mjs';
import { CLOCK_SYSVAR, FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { encodeAccount } from '../client/src/frontier/codec.mjs';
import { relayLoadedLimit } from '../client/src/frontier/budgets.mjs';
import { shapeMessage } from '../client/src/frontier/shapes.mjs';
import { parseTransaction, wireTransaction } from '../client/src/solana-tx.mjs';
import { signTalk, verifyTalk } from '../client/src/talk-node.mjs';
import { createFrontierApps } from '../src/frontier/app.mjs';
import { InviteBook } from '../src/frontier/invites.mjs';
import { PayerPool } from '../src/frontier/payers.mjs';
import { CITIZEN_RENT } from '../src/frontier/shapes.mjs';
import { createDevnetPlayAct, DEVNET_ACT_INFO_SCHEMA } from '../src/frontier/devnet-play-act.mjs';
import { call } from './gateway-fixtures.mjs';

const PROGRAM = Keypair.generate().publicKey.toBase58();
const SEASON_ID = 5n;
const A = new FrontierAddresses({ programId: PROGRAM, seasonId: SEASON_ID });
const GENESIS = 1_800_000_000;
const BLOCKHASH = Keypair.generate().publicKey.toBase58();
const OPERATOR = 'op-token';
const T0 = Date.UTC(2026, 11, 7, 5, 0, 0);   // 14:00 JST
const FEE2 = 10_000n;                         // two signatures: the pool payer and the wallet

function seasonAccount(over = {}) {
  return encodeAccount('Season', { SEASON_ID, STATUS: 2, GENESIS_TS: BigInt(GENESIS), MARCH_FEE: 10_000n, SEAL_BOND: 20_000n, MIN_REVEAL_PRIORITY_MILLI: 433, REVEAL_CU_LIMIT: 26_000,
    REVEAL_LOADED_LIMIT: 1_048_576, JOIN_GATE: new Uint8Array(32), ...over });
}
function clockAccount(unix) {
  const b = Buffer.alloc(40);
  b.writeBigUInt64LE(77n, 0);
  b.writeBigInt64LE(BigInt(unix), 32);
  return b;
}

/** A scripted chain (as frontier-relay.test.mjs): simulate verifies signatures and debits the payer fee + `debit`. */
function fakeChain({ debit = () => CITIZEN_RENT, fail = () => null, sendThrows = () => false } = {}) {
  const c = {
    accounts: new Map(), sent: [], statuses: new Map(), simulated: 0,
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
      const err = fail(tx);
      if (err) return { value: { err, logs: ['Program log: refused'] } };
      const payer = tx.signers[0];
      const pre = BigInt(c.accounts.get(payer)?.lamports ?? 0);
      const post = pre - 5_000n * BigInt(tx.signers.length) - BigInt(debit(tx));
      return { value: { err: null, logs: [], unitsConsumed: 9_000, accounts: cfg.accounts.addresses.map(a => (a === payer ? { lamports: Number(post), data: ['', 'base64'] } : null)) } };
    },
    sendRawTransaction: async raw => {
      const tx = parseTransaction(new Uint8Array(raw));
      if (sendThrows(tx)) throw new Error('RPC timeout');
      c.sent.push(tx);
      const signature = base58(tx.signatures[0]);
      c.statuses.set(signature, { slot: 77, confirmationStatus: 'finalized', err: null });
      return signature;
    },
    getSignatureStatuses: async sigs => ({ value: sigs.map(s => c.statuses.get(s) ?? null) }),
  };
  return c;
}

const MASTER = Buffer.alloc(32, 9);

function relay({ chain = fakeChain(), cluster = 'localnet', sponsor = true, limits = {}, now = () => T0, store: given, gateKey = null, season = {} } = {}) {
  const pool = new PayerPool({ masterSeed: MASTER, n: 4, dev: true });
  for (const k of pool.publicKeys()) chain.set(k, { lamports: 2_000_000_000 });
  chain.set(A.season, { data: seasonAccount(season) });
  chain.set(CLOCK_SYSVAR, { data: clockAccount(GENESIS + 3_600) });
  const store = given ?? { state: {}, save() { store.saves = (store.saves ?? 0) + 1; } };
  const cfg = { cluster, programId: PROGRAM, seasonId: String(SEASON_ID), heraldPeer: '127.0.0.1', publicProxy: 'xff', heraldUrl: 'http://127.0.0.1:41040', minPoolSol: 1, operatorToken: OPERATOR,
    sponsorJoin: sponsor, sponsorJoinDailyCount: 3, sponsorJoinDailySol: 0.01, ...limits };
  const logs = [];
  const invites = new InviteBook({ secret: Buffer.alloc(32, 3), seasonId: SEASON_ID, store });
  const apps = createFrontierApps({ cfg, connection: chain, pool, invites, gateKey, store, log: l => logs.push(String(l)), now });
  return { ...apps, chain, pool, store, logs, invites };
}

async function feePayerOf(r) {
  const g = await call(r.public, 'GET', '/f/relay', { ip: '127.0.0.1' });
  assert.equal(g.status, 200, JSON.stringify(g.json));
  return g.json.feePayer;
}

/** A wallet-signed Join paid by `feePayer` (the wallet is its own session key, as the devnet page's); `cluster`: the
 *  relay's (devnet-relay-loaded-limit: a devnet relay takes the Join at LOADED_MAX). */
function joinMessage(w, feePayer, gate = null, cluster = 'localnet') {
  const wk = w.publicKey.toBase58();
  return shapeMessage({ programId: PROGRAM, name: 'Join', recentBlockhash: BLOCKHASH, feePayer,
    accounts: { actor: wk, wallet: wk, season: A.season, frontier: A.frontier, citizen: A.citizen(wk), joinshard: A.joinShardFor(2, wk), ...(gate ? { join_gate: gate } : {}) },
    fields: { faction: 2, session: w.publicKey.toBytes(), session_expiry: BigInt(GENESIS + 86_400) }, loadedLimit: relayLoadedLimit(cluster) });
}
const signed = (message, keys) => toBase64(wireTransaction(message, Object.fromEntries(keys.map(k => [k.publicKey.toBase58(), signTalk(message, k)]))));
function joinBody(w, feePayer, { guest = null, sigs = [w], cluster = 'localnet' } = {}) {
  const message = joinMessage(w, feePayer, null, cluster);
  return { tx: signed(message, sigs), ...(guest ? { guest: guest.publicKey.toBase58(), guestSig: toBase64(signTalk(message, guest)) } : {}) };
}
const join = (r, body, ip = '203.0.113.9') => call(r.public, 'POST', '/f/join', { body, ip: '127.0.0.1', headers: { 'x-forwarded-for': ip } });
const sponsorState = r => r.store.state.sponsorJoin ?? { count: 0, lamports: 0 };

test('a sponsored Join: the pool payer co-signs and pays fee + rent; the day ledger counts what it really cost', async () => {
  const r = relay();
  const fp = await feePayerOf(r);
  const w = Keypair.generate();
  const res = await join(r, joinBody(w, fp));
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(r.chain.sent.length, 1);
  assert.equal(r.chain.sent[0].signers[0], fp, 'the pool payer is the fee payer');
  assert.equal(sponsorState(r).count, 1);
  assert.equal(sponsorState(r).lamports, Number(FEE2 + CITIZEN_RENT), 'fee + the rent the simulation moved');
  assert.deepEqual(Object.keys(sponsorState(r).wallets), [w.publicKey.toBase58()]);
  const pub = await call(r.public, 'GET', '/f/sponsor/join', { ip: '203.0.113.9' });
  assert.deepEqual(pub.json, { on: true, day: '2026-12-07', resetsAt: Date.UTC(2026, 11, 7, 15) / 1000, available: true, requireGuest: false });
  const op = await call(r.operator, 'GET', '/f/operator/sponsor-join', { headers: { authorization: `Bearer ${OPERATOR}` } });
  assert.equal(op.json.used.count, 1);
  assert.equal(op.json.limits.dailyCount, 3);
  assert.equal((await call(r.public, 'GET', '/f/operator/sponsor-join', { ip: '203.0.113.9' })).status, 404, 'metrics are not public');
  assert.equal((await call(r.operator, 'GET', '/f/operator/sponsor-join', {})).json.code, 'OperatorOnly');
  assert.ok(r.logs.some(l => /f\/join sponsored/.test(l)));
  assert.ok(r.logs.every(l => !l.includes('203.0.113.9')), 'no client address in the logs');
  assert.ok(!JSON.stringify(r.store.state).includes('203.0.113.9'), 'no client address in the state file');
});

test('replay: the same Join again is a Duplicate — not sent, not counted twice', async () => {
  const r = relay();
  const fp = await feePayerOf(r);
  const w = Keypair.generate();
  const body = joinBody(w, fp);
  assert.equal((await join(r, body)).json.ok, true);
  const again = await join(r, body, '198.51.100.7');
  assert.equal(again.status, 409);
  assert.equal(again.json.code, 'Duplicate');
  assert.equal(r.chain.sent.length, 1);
  assert.equal(sponsorState(r).count, 1);
  assert.equal(r.ctx.joinSponsor.snapshot().inFlight.count, 0, 'the refused copy holds nothing');
  assert.equal(r.ctx.joinSponsor.metrics.refused.SponsorWalletLimit, undefined, 'a replay is a Duplicate, not a used-up wallet');
});

test('daily count cap: the 4th free Join of the day is refused 429 SponsorDailyCount with retryAt; nothing sent', async () => {
  const r = relay({ limits: { sponsorJoinPerIp: 10 } });
  const fp = await feePayerOf(r);
  for (let i = 0; i < 3; i++) assert.equal((await join(r, joinBody(Keypair.generate(), fp), `198.51.100.${i + 1}`)).json.ok, true);
  const res = await join(r, joinBody(Keypair.generate(), fp), '198.51.100.9');
  assert.equal(res.status, 429);
  assert.equal(res.json.code, 'SponsorDailyCount');
  assert.equal(res.json.retryAt, Date.UTC(2026, 11, 7, 15) / 1000);
  assert.equal(r.chain.sent.length, 3);
  assert.equal(r.chain.simulated, 3, 'refused before any simulation');
  assert.equal((await call(r.public, 'GET', '/f/sponsor/join', { ip: '203.0.113.9' })).json.available, false);
});

test('daily SOL cap: refused at the worst case before the simulation', async () => {
  const worst = Number(FEE2 + CITIZEN_RENT);
  const r = relay({ limits: { sponsorJoinDailyCount: 50, sponsorJoinDailySol: (worst * 2 - 1) / 1e9, sponsorJoinPerIp: 10 } });
  const fp = await feePayerOf(r);
  assert.equal((await join(r, joinBody(Keypair.generate(), fp), '198.51.100.1')).json.ok, true);
  const res = await join(r, joinBody(Keypair.generate(), fp), '198.51.100.2');
  assert.equal(res.json.code, 'SponsorDailySol');
  assert.equal(r.chain.sent.length, 1);
});

test('per wallet / per address / per guest key', async () => {
  const r = relay({ limits: { sponsorJoinDailyCount: 50, sponsorJoinDailySol: 1, sponsorJoinPerIp: 2, sponsorJoinPerWallet: 1 } });
  const fp = await feePayerOf(r);
  const w = Keypair.generate();
  // a wallet whose first free Join landed: a second (new bytes) is refused before the chain is asked
  assert.equal((await join(r, joinBody(w, fp), '198.51.100.1')).json.ok, true);
  const second = joinMessage(w, fp);
  const wallet2 = await join(r, { tx: signed(second, [w]), lastValidBlockHeight: 150 }, '198.51.100.50');
  assert.ok(['SponsorWalletLimit', 'Duplicate'].includes(wallet2.json.code), JSON.stringify(wallet2.json));
  // per address (IPv6 /64)
  assert.equal((await join(r, joinBody(Keypair.generate(), fp), '2001:db8:5:6::1')).json.ok, true);
  assert.equal((await join(r, joinBody(Keypair.generate(), fp), '2001:db8:5:6::2')).json.ok, true);
  const ip3 = await join(r, joinBody(Keypair.generate(), fp), '2001:db8:5:6:abcd::3');
  assert.equal(ip3.status, 429);
  assert.equal(ip3.json.code, 'SponsorIpLimit');
  // per guest key: one device, two fresh wallets
  const g = Keypair.generate();
  assert.equal((await join(r, joinBody(Keypair.generate(), fp, { guest: g }), '198.51.100.20')).json.ok, true);
  const g2 = await join(r, joinBody(Keypair.generate(), fp, { guest: g }), '198.51.100.21');
  assert.equal(g2.json.code, 'SponsorGuestLimit');
  assert.equal(r.ctx.joinSponsor.snapshot().used.count, 4);
});

test('guest proof: a wrong or moved proof is 400 SponsorGuestProof and spends nothing; requireGuest refuses a Join without one', async () => {
  const r = relay();
  const fp = await feePayerOf(r);
  const g = Keypair.generate();
  const w1 = Keypair.generate(), w2 = Keypair.generate();
  // the proof of w1's Join, moved onto w2's Join
  const proof = joinBody(w1, fp, { guest: g });
  const moved = { ...joinBody(w2, fp), guest: proof.guest, guestSig: proof.guestSig };
  const res = await join(r, moved);
  assert.equal(res.status, 400);
  assert.equal(res.json.code, 'SponsorGuestProof');
  assert.equal((await join(r, { ...joinBody(w2, fp), guest: g.publicKey.toBase58() })).json.code, 'SponsorGuestProof');
  assert.equal(r.chain.sent.length, 0);
  assert.equal(sponsorState(r).count, 0);
  const strict = relay({ limits: { sponsorJoinRequireGuest: true } });
  const fp2 = await feePayerOf(strict);
  const no = await join(strict, joinBody(Keypair.generate(), fp2));
  assert.equal(no.status, 403);
  assert.equal(no.json.code, 'SponsorGuestRequired');
  assert.equal((await join(strict, joinBody(Keypair.generate(), fp2, { guest: Keypair.generate() }))).json.ok, true);
});

test('a forged Join (wallet signature missing) spends nothing of that wallet', async () => {
  const r = relay();
  const fp = await feePayerOf(r);
  const victim = Keypair.generate(), other = Keypair.generate();
  const message = joinMessage(victim, fp);
  const forged = toBase64(wireTransaction(message, { [victim.publicKey.toBase58()]: signTalk(message, other) }));
  const res = await join(r, { tx: forged });
  assert.equal(res.json.code, 'BadSignature');
  assert.equal(sponsorState(r).count, 0);
  assert.equal((await join(r, joinBody(victim, fp))).json.ok, true, 'the victim still has its free Join');
});

test('a failed simulation counts nothing; a send whose outcome is unknown stays counted (it may have landed)', async () => {
  let refuse = true, timeout = false;
  const chain = fakeChain({ fail: () => (refuse ? { InstructionError: [3, { Custom: 6 }] } : null), sendThrows: () => timeout });
  const r = relay({ chain, limits: { sponsorJoinPerIp: 10 } });
  const fp = await feePayerOf(r);
  const w = Keypair.generate();
  const failed = await join(r, joinBody(w, fp));
  assert.notEqual(failed.json.ok, true);
  assert.equal(sponsorState(r).count, 0);
  assert.equal(r.ctx.joinSponsor.snapshot().inFlight.count, 0);
  refuse = false; timeout = true;
  const unknown = await join(r, joinBody(Keypair.generate(), fp), '198.51.100.3');
  assert.equal(unknown.json.code, 'RelayOutcomeUnknown');
  assert.equal(sponsorState(r).count, 1, 'counted: the bytes may have left');
  assert.equal(sponsorState(r).lamports, Number(FEE2 + CITIZEN_RENT), 'at the worst case (never settled)');
});

test('fail closed: when the state file cannot be written the Join is refused 503 and nothing is sent', async () => {
  // (the disk fails exactly when the free Join is to be recorded: the quota's own earlier writes succeed)
  const store = { state: {}, save() { if ((store.state.sponsorJoin?.count ?? 0) > 0) throw new Error('disk full'); } };
  const r = relay({ store });
  const fp = await feePayerOf(r);
  const res = await join(r, joinBody(Keypair.generate(), fp));
  assert.equal(res.status, 503);
  assert.ok(['SponsorBookUnavailable'].includes(res.json.code), JSON.stringify(res.json));
  assert.equal(r.chain.sent.length, 0);
  assert.equal(store.state.sponsorJoin.count, 0, 'the ledger is as it was');
  assert.equal(r.ctx.joinSponsor.snapshot().inFlight.count, 0);
});

test('the off switch: a live cluster without --sponsor-join pays for no public Join; localnet and the operator listener as before', async () => {
  const dev = relay({ cluster: 'devnet', sponsor: false, limits: { sponsorJoinDailyCount: null, sponsorJoinDailySol: null } });
  const fp = await feePayerOf(dev);
  const res = await join(dev, joinBody(Keypair.generate(), fp, { cluster: 'devnet' }));
  assert.equal(res.status, 403);
  assert.equal(res.json.code, 'SponsorJoinOff');
  assert.equal(dev.chain.sent.length, 0);
  assert.deepEqual((await call(dev.public, 'GET', '/f/sponsor/join', { ip: '203.0.113.9' })).json, { on: false });
  const viaOperator = await call(dev.operator, 'POST', '/f/join', { body: joinBody(Keypair.generate(), fp, { cluster: 'devnet' }) });
  assert.equal(viaOperator.json.ok, true, JSON.stringify(viaOperator.json));
  const local = relay({ sponsor: false, limits: { sponsorJoinDailyCount: null, sponsorJoinDailySol: null } });
  const fpl = await feePayerOf(local);
  assert.equal((await join(local, joinBody(Keypair.generate(), fpl))).json.ok, true, 'localnet unchanged');
  assert.equal(local.store.state.sponsorJoin, undefined);
});

test('a gated season: the free Join still needs its invite; the invite is spent only with a counted Join', async () => {
  const gate = Keypair.generate();
  const r = relay({ gateKey: gate, season: { JOIN_GATE: gate.publicKey.toBytes() } });
  const fp = await feePayerOf(r);
  const w = Keypair.generate();
  const message = joinMessage(w, fp, gate.publicKey.toBase58());
  const tx = signed(message, [w]);
  assert.equal((await join(r, { tx })).json.code, 'InviteRequired');
  const inv = await call(r.operator, 'POST', '/f/operator/invites', { body: { count: 1 }, headers: { authorization: `Bearer ${OPERATOR}` } });
  // the markOperatorMember step needs a prize program; this season has none, so it is a no-op
  const ok = await join(r, { tx, invite: inv.json.invites[0] });
  assert.equal(ok.json.ok, true, JSON.stringify(ok.json));
  assert.equal(sponsorState(r).count, 1);
});

test('devnet play info tells the page whether the Join is sponsored', () => {
  const cfg = { cluster: 'devnet', rpc: 'https://rpc.invalid', programId: PROGRAM, seasonId: '5', devnetPlay: true, devnetPlayRulesetHash: 'ab'.repeat(32) };
  const off = createDevnetPlayAct({ cfg, rpc: async () => { throw new Error('no rpc in this test'); } });
  const info = off.info();
  assert.equal(info.schema, DEVNET_ACT_INFO_SCHEMA);
  assert.deepEqual(info.join, { sponsored: false, route: 'act' });
  const on = createDevnetPlayAct({ cfg: { ...cfg, sponsorJoin: true }, rpc: async () => { throw new Error('no rpc in this test'); } });
  assert.deepEqual(on.info().join, { sponsored: true, route: 'POST /f/join' });
});

test('a cluster whose rent is above the model (devnet at 6,960 lamports a byte): the Join is allowed the cluster\'s Citizen rent and counted at it', async () => {
  const { rentAt } = await import('../client/src/frontier/fees.mjs');
  const { layoutOf } = await import('../client/src/frontier/codec.mjs');
  const real = rentAt(layoutOf('Citizen').size, 6_960);
  assert.ok(real > CITIZEN_RENT);
  const plain = fakeChain({ debit: () => real });
  const r0 = relay({ chain: plain });
  const refused = await join(r0, joinBody(Keypair.generate(), await feePayerOf(r0)));
  assert.equal(refused.json.code, 'RelayRejected', 'without the cluster\'s figure the drain guard refuses');
  assert.equal(sponsorState(r0).count, 0);
  const chain = fakeChain({ debit: () => real });
  chain.getMinimumBalanceForRentExemption = async size => Number(rentAt(size, 6_960));
  const r = relay({ chain, limits: { sponsorJoinDailySol: 0.01 } });
  const res = await join(r, joinBody(Keypair.generate(), await feePayerOf(r)));
  assert.equal(res.json.ok, true, JSON.stringify(res.json));
  assert.equal(sponsorState(r).lamports, Number(FEE2 + real));
  // a cluster below the model: nothing extra
  const low = fakeChain();
  low.getMinimumBalanceForRentExemption = async () => 1;
  const r2 = relay({ chain: low });
  assert.equal((await join(r2, joinBody(Keypair.generate(), await feePayerOf(r2)))).json.ok, true);
});
