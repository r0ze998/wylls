// item25-1-village (r0ze 2026-12-07 Q-I25-1-2 = b): the player's FIRST village paid by the operator once, end to end
// through the relay's POST /f/relay over a scripted chain (no network, no devnet): PlaceHome and the rim FileTicket of a
// Citizen with no village go through the sponsored-Join book (kind 'village') — once per wallet and per guest key ever,
// per network per day, in the SAME daily count and SOL caps as the Joins —; a later village, an off switch, a forged or
// repeated transaction and a failed simulation count nothing; the cluster's Holding rent above the model is allowed and
// counted. Keys here are throwaway test keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey } from '@solana/web3.js';
import { toBase64 } from '../client/src/bytes.mjs';
import { encode as base58 } from '../client/src/base58.mjs';
import { CLOCK_SYSVAR, FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { encodeAccount } from '../client/src/frontier/codec.mjs';
import { JOIN_TAG, shapeMessage } from '../client/src/frontier/shapes.mjs';
import { relayLoadedLimit } from '../client/src/frontier/budgets.mjs';
import { parseTransaction, wireTransaction } from '../client/src/solana-tx.mjs';
import { signTalk, verifyTalk } from '../client/src/talk-node.mjs';
import { createFrontierApps } from '../src/frontier/app.mjs';
import { InviteBook } from '../src/frontier/invites.mjs';
import { PayerPool } from '../src/frontier/payers.mjs';
import { CITIZEN_RENT, HOLDING_RENT } from '../src/frontier/shapes.mjs';
import { rentAt } from '../client/src/frontier/fees.mjs';
import { layoutOf } from '../client/src/frontier/codec.mjs';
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
    sponsorJoin: sponsor, sponsorFirstVillage: sponsor, sponsorJoinDailyCount: 4, sponsorJoinDailySol: 0.1, ...limits };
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

/** A wallet-signed Join paid by `feePayer` (the wallet is its own session key, as the devnet page's). */
function joinMessage(w, feePayer, gate = null) {
  const wk = w.publicKey.toBase58();
  return shapeMessage({ programId: PROGRAM, name: 'Join', recentBlockhash: BLOCKHASH, feePayer,
    accounts: { actor: wk, wallet: wk, season: A.season, frontier: A.frontier, citizen: A.citizen(wk), joinshard: A.joinShardFor(2, wk), ...(gate ? { join_gate: gate } : {}) },
    fields: { faction: 2, session: w.publicKey.toBytes(), session_expiry: BigInt(GENESIS + 86_400) } });
}
const signed = (message, keys) => toBase64(wireTransaction(message, Object.fromEntries(keys.map(k => [k.publicKey.toBase58(), signTalk(message, k)]))));
function joinBody(w, feePayer, { guest = null, sigs = [w] } = {}) {
  const message = joinMessage(w, feePayer);
  return { tx: signed(message, sigs), ...(guest ? { guest: guest.publicKey.toBase58(), guestSig: toBase64(signTalk(message, guest)) } : {}) };
}
const join = (r, body, ip = '203.0.113.9') => call(r.public, 'POST', '/f/join', { body, ip: '127.0.0.1', headers: { 'x-forwarded-for': ip } });
const sponsorState = r => r.store.state.sponsorJoin ?? { count: 0, lamports: 0 };


const HOME = { p: -3, q: 7, site: 11 };
/** A Citizen of `w` on the scripted chain: `holdings` villages so far, `escrow` in its ticket escrow, no ticket; `flags` 4: its first village stood, whatever became of it. */
function citizenOf(r, w, { holdings = 0, escrow = 0n, flags = 1 } = {}) {
  r.chain.set(A.citizen(w.publicKey.toBase58()), { data: encodeAccount('Citizen', { SEASON_ID, WALLET: w.publicKey.toBytes(), SESSION: w.publicKey.toBytes(),
    SESSION_EXPIRY: BigInt(GENESIS + 86_400), FACTION: 2, HOLDINGS_N: holdings, FLAGS: flags, TICKET_BELL: 0xffff_ffff, TICKET_ESCROW: escrow }) });
}
/** A wallet-signed first village paid by `feePayer` (the devnet page's: the wallet is actor and session key). */
// (`cluster`: the relay's — devnet-relay-loaded-limit: a devnet relay takes the village at LOADED_MAX)
function villageMessage(w, feePayer, name = 'PlaceHome', { blockhash = BLOCKHASH, cluster = 'localnet' } = {}) {
  const wk = w.publicKey.toBase58();
  const accounts = { actor: wk, season: A.season, citizen: A.citizen(wk), holding: A.holding(HOME.p, HOME.q, HOME.site), province: A.province(HOME.p, HOME.q),
    frontier: A.frontier, joinshard: A.joinShardFor(2, wk) };
  const fields = name === 'PlaceHome' ? { ...HOME } : { sites: [HOME] };
  return shapeMessage({ programId: PROGRAM, name, recentBlockhash: blockhash, feePayer, accounts, fields, loadedLimit: relayLoadedLimit(cluster) });
}
function villageBody(w, feePayer, { name = 'PlaceHome', guest = null, sigs = [w], blockhash, cluster } = {}) {
  const message = villageMessage(w, feePayer, name, { blockhash, cluster });
  return { tx: signed(message, sigs), ...(guest ? { guest: guest.publicKey.toBase58(), guestSig: toBase64(signTalk(message, guest)) } : {}) };
}
const place = (r, body, ip = '203.0.113.9') => call(r.public, 'POST', '/f/relay', { body, ip: '127.0.0.1', headers: { 'x-forwarded-for': ip } });
const done = r => r.store.state.sponsorVillageDone ?? { wallets: {}, guests: {} };
const holdingChain = (debit = HOLDING_RENT) => fakeChain({ debit: tx => (tx.instructions.at(-1).data[0] === JOIN_TAG ? CITIZEN_RENT : debit) });

test('a sponsored first village (PlaceHome): pool payer pays fee + Holding rent; counted in the same day ledger; once per wallet', async () => {
  const r = relay({ chain: holdingChain() });
  const w = Keypair.generate();
  citizenOf(r, w);
  const res = await place(r, villageBody(w, await feePayerOf(r)));
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.ok, true);
  assert.equal(r.chain.sent.length, 1);
  const L = sponsorState(r);
  assert.equal(L.count, 1, 'one unit of the shared daily count');
  assert.equal(L.lamports, Number(FEE2 + HOLDING_RENT), 'settled to fee + the Holding rent moved');
  assert.equal(L.villages.count, 1);
  assert.equal(done(r).wallets[w.publicKey.toBase58()], '2026-12-07');
  assert.ok(r.logs.some(l => /f\/relay first village sponsored/.test(l)));
  assert.ok(r.logs.every(l => !l.includes('203.0.113')), 'no client address in a log line');
  // the same wallet again (another blockhash: a new transaction), when it had its village: its one sponsored first village is used
  citizenOf(r, w, { flags: 1 | 4 });
  const again = await place(r, villageBody(w, await feePayerOf(r), { blockhash: Keypair.generate().publicKey.toBase58() }));
  assert.equal(again.status, 429);
  assert.equal(again.json.code, 'SponsorVillageUsed');
  assert.equal(r.chain.sent.length, 1, 'nothing sent');
  // ... and on the next operator day too: once ever, not once a day
  let t = T0 + 86_400_000;
  const r2 = relay({ chain: holdingChain(), store: r.store, now: () => t });
  citizenOf(r2, w, { flags: 1 | 4 });
  const later = await place(r2, villageBody(w, await feePayerOf(r2), { blockhash: Keypair.generate().publicKey.toBase58() }));
  assert.equal(later.json.code, 'SponsorVillageUsed');
  assert.equal(sponsorState(r2).count, 0, 'a new day, nothing counted for the refusal');
});

test('the same daily caps as the Joins: a Join and a first village are two units; the cap refuses the village with its own code', async () => {
  const r = relay({ chain: holdingChain(), limits: { sponsorJoinDailyCount: 2, sponsorJoinPerIp: 10 } });
  const a = Keypair.generate(), b = Keypair.generate();
  assert.equal((await join(r, joinBody(a, await feePayerOf(r)))).json.ok, true);
  citizenOf(r, a);
  assert.equal((await place(r, villageBody(a, await feePayerOf(r)))).json.ok, true);
  assert.equal(sponsorState(r).count, 2);
  citizenOf(r, b);
  const full = await place(r, villageBody(b, await feePayerOf(r)), '198.51.100.7');
  assert.equal(full.status, 429);
  assert.equal(full.json.code, 'SponsorVillageDailyCount');
  assert.equal(full.json.retryAt, Date.UTC(2026, 11, 7, 15) / 1000);
  const fullJoin = await join(r, joinBody(b, await feePayerOf(r)), '198.51.100.7');
  assert.equal(fullJoin.json.code, 'SponsorDailyCount', 'a Join after the village is refused by the same count');
  assert.equal(r.chain.sent.length, 2);
  // the SOL cap: 0.009 SOL holds one Join (fee + model Citizen rent, 2,610,960) and not a village on top (7,162,640)
  const s = relay({ chain: holdingChain(), limits: { sponsorJoinDailySol: 0.009, sponsorJoinPerIp: 10 } });
  const c = Keypair.generate();
  assert.equal((await join(s, joinBody(c, await feePayerOf(s)))).json.ok, true);
  citizenOf(s, c);
  const poor = await place(s, villageBody(c, await feePayerOf(s)));
  assert.equal(poor.json.code, 'SponsorVillageDailySol');
  assert.equal(s.chain.simulated, 1, 'refused before the simulation');
});

test('per network per day (its own count beside the Joins\') and once per guest key ever', async () => {
  const r = relay({ chain: holdingChain(), limits: { sponsorJoinDailyCount: 20, sponsorJoinPerIp: 1 } });
  const [a, b, c] = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
  // a Join from the network does not use up its first-village count
  assert.equal((await join(r, joinBody(a, await feePayerOf(r)), '198.51.100.1')).json.ok, true);
  for (const w of [a, b, c]) citizenOf(r, w);
  assert.equal((await place(r, villageBody(a, await feePayerOf(r)), '198.51.100.1')).json.ok, true);
  assert.equal((await place(r, villageBody(b, await feePayerOf(r)), '198.51.100.1')).json.code, 'SponsorVillageIpLimit');
  // guest key: once ever
  const g = Keypair.generate();
  assert.equal((await place(r, villageBody(b, await feePayerOf(r), { guest: g }), '198.51.100.2')).json.ok, true);
  assert.equal(done(r).guests[g.publicKey.toBase58()], '2026-12-07');
  assert.equal((await place(r, villageBody(c, await feePayerOf(r), { guest: g }), '198.51.100.3')).json.code, 'SponsorVillageGuestUsed');
  // a guest proof of another transaction is refused, spending nothing
  const msgOther = villageMessage(c, await feePayerOf(r), 'PlaceHome', { blockhash: Keypair.generate().publicKey.toBase58() });
  const moved = { ...villageBody(c, await feePayerOf(r)), guest: g.publicKey.toBase58(), guestSig: toBase64(signTalk(msgOther, g)) };
  assert.equal((await place(r, moved, '198.51.100.4')).json.code, 'SponsorGuestProof');
  assert.equal(sponsorState(r).villages.count, 2);
});

test('requireGuest: a first village without the guest proof is refused 403 SponsorVillageGuestRequired', async () => {
  const r = relay({ chain: holdingChain(), limits: { sponsorJoinRequireGuest: true } });
  const w = Keypair.generate();
  citizenOf(r, w);
  const res = await place(r, villageBody(w, await feePayerOf(r)));
  assert.equal(res.status, 403);
  assert.equal(res.json.code, 'SponsorVillageGuestRequired');
  assert.equal(r.chain.sent.length, 0);
});

test('the rim FileTicket is a first village too: allowed the escrow shortfall, counted once', async () => {
  const r = relay({ chain: holdingChain() });
  const w = Keypair.generate();
  citizenOf(r, w, { escrow: 1_000n });
  const res = await place(r, villageBody(w, await feePayerOf(r), { name: 'FileTicket' }));
  assert.notEqual(res.json.ok, true, 'moving the full Holding rent over a part-paid escrow is more than the shortfall');
  assert.equal(res.json.code, 'RelayRejected');
  assert.equal(sponsorState(r).count, 0, 'a refused simulation counts nothing');
  assert.equal(done(r).wallets[w.publicKey.toBase58()], undefined, 'nor uses the wallet\'s one sponsored village');
  const r2 = relay({ chain: holdingChain(HOLDING_RENT - 1_000n) });
  citizenOf(r2, w, { escrow: 1_000n });
  const ok = await place(r2, villageBody(w, await feePayerOf(r2), { name: 'FileTicket' }));
  assert.equal(ok.json.ok, true, JSON.stringify(ok.json));
  assert.equal(sponsorState(r2).villages.count, 1);
  assert.equal(sponsorState(r2).lamports, Number(FEE2 + HOLDING_RENT - 1_000n));
});

test('not a first village, or not sponsored: the ordinary path, the book untouched', async () => {
  // a Citizen that already holds a village
  const r = relay({ chain: holdingChain() });
  const w = Keypair.generate();
  citizenOf(r, w, { holdings: 1 });
  const res = await place(r, villageBody(w, await feePayerOf(r)));
  assert.equal(res.json.ok, true, 'the ordinary sponsored path, as before this change');
  assert.equal(sponsorState(r).count, 0);
  assert.deepEqual(done(r).wallets, {});
  // --sponsor-join without --sponsor-first-village
  const j = relay({ chain: holdingChain(), limits: { sponsorFirstVillage: false } });
  citizenOf(j, w);
  assert.equal((await place(j, villageBody(w, await feePayerOf(j)))).json.ok, true);
  assert.equal(sponsorState(j).count, 0);
  const pub = await call(j.public, 'GET', '/f/sponsor/join', { ip: '127.0.0.1' });
  assert.equal(pub.json.firstVillage, undefined);
  // a Citizen that is not this wallet's canonical one is not judged a first village (nothing to count it against)
  const k = relay({ chain: holdingChain() });
  const other = Keypair.generate();
  k.chain.set(A.citizen(w.publicKey.toBase58()), { data: encodeAccount('Citizen', { SEASON_ID, WALLET: other.publicKey.toBytes(), HOLDINGS_N: 0 }) });
  await place(k, villageBody(w, await feePayerOf(k)));
  assert.equal(sponsorState(k).count, 0);
});

test('replay, forgery, a failed simulation, an unknown send and a failed write', async () => {
  const r = relay({ chain: holdingChain() });
  const w = Keypair.generate();
  citizenOf(r, w);
  const body = villageBody(w, await feePayerOf(r));
  assert.equal((await place(r, body)).json.ok, true);
  const copy = await place(r, body);
  assert.equal(copy.status, 409);
  assert.equal(copy.json.code, 'Duplicate', 'a copy is a Duplicate, not a used-up wallet');
  // forged: the wallet's signature missing
  const f = Keypair.generate();
  citizenOf(r, f);
  const fp = await feePayerOf(r);
  const forged = { tx: toBase64(wireTransaction(villageMessage(f, fp), {})) };
  assert.equal((await place(r, forged)).json.code, 'BadSignature');
  assert.equal(done(r).wallets[f.publicKey.toBase58()], undefined);
  // failed simulation
  const bad = relay({ chain: fakeChain({ fail: () => ({ InstructionError: [3, { Custom: 45 }] }) }) });
  citizenOf(bad, w);
  await place(bad, villageBody(w, await feePayerOf(bad)));
  assert.equal(sponsorState(bad).count, 0);
  assert.deepEqual(done(bad).wallets, {});
  // unknown send: stays counted, the wallet's one village used
  const lost = relay({ chain: fakeChain({ debit: () => HOLDING_RENT, sendThrows: () => true }) });
  citizenOf(lost, w);
  const u = await place(lost, villageBody(w, await feePayerOf(lost)));
  assert.equal(u.json.code, 'RelayOutcomeUnknown');
  assert.equal(sponsorState(lost).count, 1);
  assert.ok(done(lost).wallets[w.publicKey.toBase58()]);
  // the state file cannot be written: 503, nothing sent, nothing kept in memory
  // (the disk fails exactly when the free village is to be recorded: the quota's own earlier writes succeed)
  const store = { state: {}, save() { if ((store.state.sponsorJoin?.villages?.count ?? 0) > 0) throw new Error('disk full'); } };
  const ro = relay({ chain: holdingChain(), store });
  citizenOf(ro, w);
  const res = await place(ro, villageBody(w, await feePayerOf(ro)));
  assert.equal(res.status, 503);
  assert.equal(res.json.code, 'SponsorVillageBookUnavailable');
  assert.equal(ro.chain.sent.length, 0);
  assert.equal(store.state.sponsorJoin.count, 0);
  assert.equal(store.state.sponsorJoin.villages.count, 0);
  assert.deepEqual(store.state.sponsorVillageDone.wallets, {});
  assert.equal(ro.ctx.joinSponsor.snapshot().inFlight.count, 0);
});

test('a cluster whose rent is above the model (the old 6,960 a byte, if SIMD-0438 activates): the first village is allowed the cluster\'s Holding rent and counted at it', async () => {
  const real = rentAt(layoutOf('Holding').size, 6_960);
  assert.ok(real > HOLDING_RENT);
  const chain = holdingChain(real);
  chain.getMinimumBalanceForRentExemption = async size => Number(rentAt(size, 6_960));
  const r = relay({ chain });
  const w = Keypair.generate();
  citizenOf(r, w);
  const res = await place(r, villageBody(w, await feePayerOf(r)));
  assert.equal(res.json.ok, true, JSON.stringify(res.json));
  assert.equal(sponsorState(r).lamports, Number(FEE2 + real));
  assert.equal(Number(FEE2 + real), 9_809_680, 'the runbook\'s 6,960 figure');
  // devnet today (5,080 = the model): nothing extra, counted at fee + the model rent
  const today = holdingChain();
  today.getMinimumBalanceForRentExemption = async size => Number(rentAt(size, 5_080));
  const r2 = relay({ chain: today });
  citizenOf(r2, w);
  assert.equal((await place(r2, villageBody(w, await feePayerOf(r2)))).json.ok, true);
  assert.equal(sponsorState(r2).lamports, 7_162_640);
});

test('metrics and the page\'s view: first villages counted, no addresses; devnet play info names the route', async () => {
  const r = relay({ chain: holdingChain() });
  const w = Keypair.generate();
  citizenOf(r, w);
  await place(r, villageBody(w, await feePayerOf(r)));
  const m = await call(r.operator, 'GET', '/f/operator/sponsor-join', { headers: { authorization: `Bearer ${OPERATOR}` } });
  assert.equal(m.status, 200, JSON.stringify(m.json));
  assert.equal(m.json.used.villages, 1);
  assert.equal(m.json.used.villageWalletsEver, 1);
  assert.equal(m.json.limits.firstVillage, true);
  assert.doesNotMatch(JSON.stringify(m.json), /203\.0\.113|${w.publicKey.toBase58()}/);
  const pub = await call(r.public, 'GET', '/f/sponsor/join', { ip: '127.0.0.1' });
  assert.deepEqual(pub.json.firstVillage, { on: true, available: true });
  const cfg = { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: PROGRAM, seasonId: String(SEASON_ID), devnetPlay: true, devnetPlayRulesetHash: 'c3'.repeat(32) };
  const info = createDevnetPlayAct({ cfg: { ...cfg, sponsorJoin: true, sponsorFirstVillage: true }, rpc: async () => { throw new Error('no rpc'); } }).info();
  assert.deepEqual(info.first_village, { sponsored: true, route: 'POST /f/relay', tries: 3 });
  assert.deepEqual(createDevnetPlayAct({ cfg: { ...cfg, sponsorFirstVillage: true }, rpc: async () => { throw new Error('no rpc'); } }).info().first_village, { sponsored: false, route: 'act' });
  void DEVNET_ACT_INFO_SCHEMA;
});

test('FR403 composed (#554+#562+fix-relay-403) on DEVNET public: the sponsored first village passes, any other village is 403 SponsorActOff', async () => {
  const r = relay({ chain: holdingChain(), cluster: 'devnet' });
  const w = Keypair.generate();
  citizenOf(r, w);
  const first = await place(r, villageBody(w, await feePayerOf(r), { cluster: 'devnet' }));
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(sponsorState(r).villages.count, 1);
  const w2 = Keypair.generate();
  citizenOf(r, w2, { holdings: 1 });
  const second = await place(r, villageBody(w2, await feePayerOf(r), { cluster: 'devnet' }));
  assert.equal(second.status, 403, JSON.stringify(second.json));
  assert.equal(second.json.code, 'SponsorActOff');
  const j = relay({ chain: holdingChain(), cluster: 'devnet', limits: { sponsorFirstVillage: false } });
  citizenOf(j, w);
  const off = await place(j, villageBody(w, await feePayerOf(j), { cluster: 'devnet' }));
  assert.equal(off.json.code, 'SponsorActOff', '--sponsor-join without --sponsor-first-village: the first village is outside the caps too');
  assert.equal(r.chain.sent.length, 1, 'only the sponsored first village was sent');
  assert.equal(j.chain.sent.length, 0);
});
