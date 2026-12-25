// test-gaps-61 (2026-12-09): the operator-paid paths stay INERT without their flags (item25-1 #554, item25-actions
// #561, fix-relay-403 #563, item13-devnet #570). The relay's own sponsor tests (frontier-join-sponsor-relay,
// frontier-relay-sponsor-cap) are KEY tests (scripts/ci/node-key-tests.txt), so CI's key-free jobs never ran them, and
// these breaks passed every CI list:
//   - withJoinSponsor without a book: the public devnet listener paid for Joins again (the 403 SponsorJoinOff dropped);
//   - FRONTIER_SPONSOR_JOIN=0 (any non-empty value) turned the operator's Join sponsoring ON;
//   - --sponsor-acts alone (no --sponsor-join) made a book; sponsorOf paid act fees without --sponsor-acts;
//   - GET /f/sponsor/join said {on: true} with no book.
// Key-free: plain config objects, fake ctx/req objects and a `run` that records whether it was called — no listener,
// no RPC, no key, no transaction is built or signed.
//
// launch lane 2 (2026-12-25), the second part: WHAT THE RELAY WRITES MUST LET THE SAME GATEWAY START AGAIN. The restart
// tests (frontier-relay-resume) are on the same list of tests CI leaves out, and with the fix of the dropped send undone
// every CI list stayed green. Same rules here: the relay's own code runs, with an object as the chain and the state file in
// a temporary directory. The third part takes one transaction through the whole send: the one thing only a key can do, the
// fee payer's signature, is 64 fixed bytes given by the test (`sign` of sponsor()), which this chain does not check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadFrontierConfig, checkFrontierConfig, FRONTIER_DEFAULTS, validateRelayRecords } from '../src/frontier/config.mjs';
import { sponsorJoinLimits, sponsorJoinConfigProblems } from '../src/frontier/join-sponsor.mjs';
import { sponsorOf } from '../src/frontier/app.mjs';
import { settleOpenSends, SETTLE_ASK_AFTER_MS, SETTLE_EVERY_MS, sponsor, withJoinSponsor, withActSponsor, refusePublicRelayOutsideCap, relayRoutes } from '../src/frontier/routes/relay.mjs';
import { busyPayers } from '../src/frontier/relay-attempts.mjs';
import { compileMessage, parseTransaction, wireTransaction } from '../client/src/solana-tx.mjs';
import { signatureOf } from '../src/cosign.mjs';
import { RouteError } from '../src/routes/errors.mjs';
import { QUOTA, QuotaBook } from '../src/frontier/quota.mjs';
import { RateLimiter, ReplayCache } from '../src/guards.mjs';
import { createStateStore } from '../src/state-store.mjs';
import { createDevnetPlayAct, DEVNET_ACT_INFO_SCHEMA, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA } from '../src/frontier/devnet-play-act.mjs';

const W1 = '11111111111111111111111111111112';
const PIN = ['--program', W1, '--season', '7'];

test('config: every sponsor switch is OFF by default, and only the exact value "1" in the environment turns one on', () => {
  assert.equal(FRONTIER_DEFAULTS.sponsorJoin, false);
  assert.equal(FRONTIER_DEFAULTS.sponsorActs, false);
  const plain = loadFrontierConfig(PIN, {});
  assert.equal(plain.sponsorJoin, false); assert.equal(plain.sponsorActs, false); assert.equal(plain.sponsorJoinRequireGuest, false);
  for (const v of ['0', 'false', 'no', 'off', 'true', 'yes', ' 1', '']) {
    assert.equal(loadFrontierConfig(PIN, { FRONTIER_SPONSOR_JOIN: v }).sponsorJoin, false, `FRONTIER_SPONSOR_JOIN=${JSON.stringify(v)}`);
    assert.equal(loadFrontierConfig(PIN, { FRONTIER_SPONSOR_ACTS: v }).sponsorActs, false, `FRONTIER_SPONSOR_ACTS=${JSON.stringify(v)}`);
  }
  assert.equal(loadFrontierConfig(PIN, { FRONTIER_SPONSOR_JOIN: '1' }).sponsorJoin, true);
  assert.equal(loadFrontierConfig([...PIN, '--sponsor-acts', '--sponsor-join'], {}).sponsorActs, true);
});

test('config: --sponsor-acts without --sponsor-join is refused by the checker and makes NO book (no act is paid)', () => {
  const acts = { cluster: 'devnet', sponsorActs: true };
  assert.ok(sponsorJoinConfigProblems(acts).some(p => /--sponsor-acts needs --sponsor-join/.test(p)));
  assert.ok(checkFrontierConfig({ ...loadFrontierConfig(PIN, {}), cluster: 'devnet', sponsorActs: true }).some(p => /--sponsor-acts needs --sponsor-join/.test(p)), 'checkFrontierConfig runs the sponsor checks');
  assert.equal(sponsorJoinLimits(acts), null, 'no --sponsor-join: no book, whatever else is set');
  assert.equal(sponsorJoinLimits({ cluster: 'localnet', sponsorActs: true }), null);
  assert.equal(sponsorJoinLimits({ cluster: 'devnet' }), null);
  // with --sponsor-join alone the book has no acts part
  assert.equal(sponsorJoinLimits({ cluster: 'localnet', sponsorJoin: true }).acts, undefined);
});

test('sponsorOf: no fee-paid act without --sponsor-acts, even when a book with acts and a pool are there', () => {
  const pool = { draw: () => ({ publicKey: { toBase58: () => W1 } }), has: () => true, keypair: () => null };
  const bookActs = { limits: { acts: { dailyCount: 1 } } };
  assert.equal(sponsorOf({ sponsorActs: false }, bookActs, pool), null);
  assert.equal(sponsorOf({}, bookActs, pool), null);
  assert.equal(sponsorOf({ sponsorActs: true }, { limits: {} }, pool), null, 'a book without acts');
  assert.equal(sponsorOf({ sponsorActs: true }, null, pool), null);
  assert.equal(sponsorOf({ sponsorActs: true }, bookActs, null), null);
  assert.ok(sponsorOf({ sponsorActs: true }, bookActs, pool), 'all three: the sponsor');
});

/** `run` that records its call (the sponsored send itself). */
const recorder = () => { const calls = []; return { calls, run: async hooks => { calls.push(hooks); return 'sent'; } }; };
const refused = (code, status = 403) => e => e?.status === status && e?.code === code;

test('withJoinSponsor without a book: the public listener of a live cluster pays for NO Join (403 SponsorJoinOff); localnet and the operator listener as before', async () => {
  for (const cluster of ['devnet', 'mainnet-beta', 'testnet']) {
    const r = recorder();
    await assert.rejects(withJoinSponsor({ cfg: { cluster }, joinSponsor: null }, { surface: 'public', ip: '203.0.113.9' }, { b: {}, tx: null, shape: {}, season: null }, r.run), refused('SponsorJoinOff'), cluster);
    assert.equal(r.calls.length, 0, `${cluster}: nothing sent`);
  }
  for (const [cluster, surface] of [['localnet', 'public'], ['devnet', 'operator']]) {
    const r = recorder();
    assert.equal(await withJoinSponsor({ cfg: { cluster }, joinSponsor: null }, { surface }, { b: {}, tx: null, shape: {}, season: null }, r.run), 'sent');
    assert.deepEqual(r.calls, [{}], `${cluster}/${surface}: as before, no book hooks`);
  }
});

test('withActSponsor without --sponsor-acts: the public listener of a live cluster pays no act fee (403 SponsorActOff); localnet and the operator listener as before', async () => {
  for (const joinSponsor of [null, { limits: {} }, { limits: { acts: null } }]) {
    const r = recorder();
    await assert.rejects(withActSponsor({ cfg: { cluster: 'devnet' }, joinSponsor }, { surface: 'public', ip: '203.0.113.9' }, { tx: null, shape: {} }, r.run), refused('SponsorActOff'), JSON.stringify(joinSponsor));
    assert.equal(r.calls.length, 0);
  }
  for (const [cluster, surface] of [['localnet', 'public'], ['devnet', 'operator']]) {
    const r = recorder();
    assert.equal(await withActSponsor({ cfg: { cluster }, joinSponsor: null }, { surface }, { tx: null, shape: {} }, r.run), 'sent');
    assert.deepEqual(r.calls, [{}]);
  }
});

test('refusePublicRelayOutsideCap: only --sponsor-join without --sponsor-acts on a live public listener refuses (fix-relay-403)', () => {
  const at = (cfg, surface = 'public') => () => refusePublicRelayOutsideCap({ cfg }, { surface });
  assert.throws(at({ cluster: 'devnet', sponsorJoin: true }), refused('SponsorActOff'));
  assert.throws(at({ cluster: 'devnet', sponsorJoin: true, sponsorActs: false }), refused('SponsorActOff'));
  for (const [cfg, surface] of [[{ cluster: 'localnet', sponsorJoin: true }, 'public'], [{ cluster: 'devnet', sponsorJoin: true }, 'operator'],
    [{ cluster: 'devnet' }, 'public'], [{ cluster: 'devnet', sponsorJoin: true, sponsorActs: true }, 'public'], [{ cluster: 'devnet', sponsorJoin: 'yes' }, 'public']]) {
    assert.doesNotThrow(at(cfg, surface), JSON.stringify([cfg, surface]));
  }
});

test('GET /f/sponsor/join without a book says {on: false} and nothing else', async () => {
  assert.deepEqual(await relayRoutes['GET /f/sponsor/join']({ joinSponsor: null }, {}), { body: { on: false } });
});

test('devnet play without the flags: the info says Join and acts are wallet-paid, and the sponsored routes answer 403 SponsorActOff', async () => {
  const cfg = { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: W1, seasonId: '1', devnetPlay: true, devnetPlayRulesetHash: '01'.repeat(32) };
  let asked = 0;
  const flow = createDevnetPlayAct({ cfg, rpc: async () => { asked++; return { error: { code: -1 } }; } });
  const info = await flow.context({ schema: DEVNET_ACT_INFO_SCHEMA });
  assert.deepEqual(info.join, { sponsored: false, route: 'act' });
  assert.deepEqual(info.actions, { sponsored: false, route: 'act', commands: [] });
  for (const v of [undefined, false, 'true', 1]) assert.deepEqual(createDevnetPlayAct({ cfg: { ...cfg, sponsorJoin: v } }).info().join, { sponsored: false, route: 'act' }, `sponsorJoin ${v}`);
  await assert.rejects(flow.context({ schema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet: W1 }), refused('SponsorActOff'));
  await assert.rejects(flow.sponsoredSubmit({ schema: 'x', wallet: W1, name: 'Harvest', subject: {}, fields: {}, transaction_b64: '' }), refused('SponsorActOff'));
  assert.equal(asked, 0, 'no RPC read before the refusal');
});

// ---- launch lane 2: whatever the relay itself writes must let the same gateway start again ------------------------------
// The relay learned a third final outcome, `expired` (a dropped send, proven by fateOf: Q-RPB-2 (a)), and the check every
// start makes on the saved file did not: ONE dropped send kept a restarted gateway down.
const SIG = '1'.repeat(64);   // (64 zero bytes in base58: a fixed test value, nobody's signature)
const PAYER = '11111111111111111111111111111111';
const openSend = extra => ({ status: 'submitted', signature: SIG, lastValidBlockHeight: 150, feePayer: PAYER, slotFloor: 77,
  kind: 'Join', quotaKey: 'addr:203.0.113.9', day: 3, moved: '2600960', ...extra });

/** A relay's state file in a temporary directory, by the relay's own store; `startsAgain()`: the check a start makes on it. */
function savedRelay(t, state = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'relay-restart-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = createStateStore(path.join(dir, 'relay-state.json'));
  store.state = { quota: {}, invitesUsed: {}, relayPending: {}, ...state };
  store.save();
  const onFile = () => JSON.parse(readFileSync(store.file, 'utf8'));
  return { store, onFile, startsAgain: () => validateRelayRecords(onFile()) };
}

/** The relay's own path closes the open send of PAYER while it takes another transaction; stopped before anything is signed. */
async function relayClosesOpenSend(store, connection) {
  const ctx = {
    store, connection, addresses: { season: 'season' }, pool: { has: k => k === PAYER },
    relayed: new ReplayCache(), limiter: new RateLimiter(), quota: new QuotaBook({ store }), blockhashes: {},
    chain: { season: async () => { throw new Error('stop: far enough'); } },
  };
  const shape = { name: 'Harvest', kind: 'settle', authority: null, feePayer: PAYER, accounts: { season: 'season' } };
  await assert.rejects(sponsor(ctx, { ip: '203.0.113.9' }, { tx: { message: new Uint8Array([1]), signers: [], signatures: [] }, wire: null, shape }), /stop: far enough/);
}

test('restart: the relay closes a landed, a failed and a dropped send, and a gateway holding any of them starts again', async t => {
  const chain = { getBlockHeight: async () => 151, getTransaction: async () => null, getFirstAvailableBlock: async () => 50 };
  for (const [outcome, status] of [['landed', { confirmationStatus: 'finalized', err: null }], ['failed', { confirmationStatus: 'finalized', err: { InstructionError: [0, 'Custom'] } }], ['expired', null]]) {
    const { store, onFile, startsAgain } = savedRelay(t, { relayPending: { [`sig:${SIG}`]: openSend() } });
    assert.doesNotThrow(startsAgain, 'the open send itself never stopped a restart');
    await relayClosesOpenSend(store, { ...chain, getSignatureStatuses: async () => ({ value: [status] }) });
    const saved = onFile().relayPending[`sig:${SIG}`];
    assert.deepEqual([saved.status, saved.outcome], ['finalized', outcome], 'written to the file by the relay itself');
    assert.doesNotThrow(startsAgain, `restart with a send that ${outcome}`);
  }
});

test('restart: a send whose RPC answer came after another request had closed it stays open and does not stop a restart', async t => {
  // sponsor() writes `submitted` when its own RPC answer arrives; a slow answer finds the record already closed.
  for (const status of ['submitted', 'unknown']) {
    const { store, startsAgain } = savedRelay(t, { relayPending: { [`sig:${SIG}`]: openSend({ status, outcome: 'landed' }) } });
    assert.doesNotThrow(startsAgain, status);
    // …and it is open: the relay asks the chain again before it uses that payer
    let asked = 0;
    await relayClosesOpenSend(store, { getSignatureStatuses: async () => { asked++; return { value: [{ confirmationStatus: 'finalized', err: null }] }; } });
    assert.equal(asked, 1);
    assert.equal(store.state.relayPending[`sig:${SIG}`].status, 'finalized');
  }
});

test('restart: a state file from before the per-payer records loads (no feePayer, no slotFloor, open and closed sends together)', t => {
  const old = i => ({ signature: SIG, lastValidBlockHeight: 400_000_000 + i, kind: i % 2 ? 'PlaceHome' : 'Join', quotaKey: `citizen:${PAYER}`, day: 1, moved: i % 2 ? '7152640' : '2600960' });
  const relayPending = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`msg:${String(i).padStart(64, '0')}`, { status: 'finalized', outcome: 'landed', ...old(i) }]));
  relayPending[`sig:${SIG}`] = { status: 'submitted', ...old(12) };
  const { startsAgain } = savedRelay(t, { relayPending, quota: { [`citizen:${PAYER}`]: { day: 4, left: 60, lamports: 0 } },
    sponsorJoin: { day: '2026-12-25', count: 0, lamports: 0, wallets: {}, ips: {}, guests: {}, villages: { count: 0, ips: {} },
      acts: { count: 84, lamports: 840_000, wallets: { [PAYER]: 84 }, ips: { '0123456789abcdef': 84 } } },
    sponsorVillageDone: { wallets: { [PAYER]: '2026-12-20' }, guests: {} } });
  assert.doesNotThrow(startsAgain);
});

test('restart: transactions given back over the game midnight leave a quota above the burst, and the gateway starts again', t => {
  const { store, startsAgain } = savedRelay(t);
  const quota = new QuotaBook({ store }), key = 'addr:203.0.113.9', day = 9;
  store.state.quota[key] = { day, left: QUOTA.burst, lamports: 0 };
  for (let i = 0; i < 3; i++) quota.charge(key, { day });          // three being checked when the day ends
  quota.charge(key, { day: day + 1 });                                // the first one of the new day
  for (let i = 0; i < 3; i++) quota.refund(key, { day });          // the three are refused, each given back
  assert.ok(store.state.quota[key].left > QUOTA.burst, `${store.state.quota[key].left}`);
  store.save();
  assert.doesNotThrow(startsAgain);
});

test('restart: a record no relay writes is still refused', t => {
  const { store, startsAgain } = savedRelay(t);
  const refusedFile = (what, mutate) => {
    const state = structuredClone(store.state);
    state.relayPending[`sig:${SIG}`] = openSend({ status: 'finalized', outcome: 'expired' });
    state.quota['addr:203.0.113.9'] = { day: 3, left: 5, lamports: 0 };
    mutate(state.relayPending[`sig:${SIG}`], state);
    writeFileSync(store.file, JSON.stringify(state));
    assert.throws(startsAgain, /invalid; refusing resume/, what);
  };
  for (const outcome of ['pending', 'unknown', 'cleared', 'Expired', '', null, undefined, 1, ['expired']]) {
    refusedFile(`finalized as ${JSON.stringify(outcome)}`, a => { a.outcome = outcome; });
    if (outcome !== undefined) refusedFile(`open with ${JSON.stringify(outcome)}`, a => { a.status = 'submitted'; a.outcome = outcome; });
  }
  refusedFile('an unknown status', a => { a.status = 'expired'; });
  refusedFile('no signature', a => { delete a.signature; });
  refusedFile('no lifetime', a => { a.lastValidBlockHeight = null; });
  refusedFile('a quota nobody can hold', (a, s) => { s.quota['addr:203.0.113.9'].left = 2 * QUOTA.burst + 1; });
});

// ---- launch lane 2: open sends are settled together, and a payer that waits is passed over --------------------------------
const sigOf = i => String.fromCharCode(65 + i).repeat(87);   // (told apart by the stand-in chain only; nothing decodes them)
const FINAL = { confirmationStatus: 'finalized', err: null };

test('GET /f/relay passes over a payer whose last send is not final yet, and starts settling the open sends', async t => {
  const { store } = savedRelay(t);
  Object.assign(store.state.relayPending, { a: openSend({ feePayer: 'P0', signature: sigOf(0) }), b: openSend({ feePayer: 'P1', signature: sigOf(1), status: 'finalized', outcome: 'landed' }) });
  let asked = null;
  const pool = { draw: ({ avoid }) => ({ publicKey: { toBase58: () => ['P0', 'P1'].find(p => !avoid.has(p)) } }) };
  const ctx = { store, pool, programId: 'p', blockhashes: { latest: async () => ({ blockhash: 'h', lastValidBlockHeight: 150 }) }, chain: { season: async () => { throw new RouteError(503, 'no season read here', 'WorldUnavailable'); } },
    connection: { getSignatureStatuses: async s => { asked = s; return { value: [FINAL] }; } }, quota: {}, log: () => {} };
  const get = async () => (await relayRoutes['GET /f/relay'](ctx, { url: new URL('http://x/f/relay') })).body.feePayer;
  assert.equal(await get(), 'P1', 'P0 waits; P1\'s send is final');
  await new Promise(r => setImmediate(r));
  assert.deepEqual(asked, [sigOf(0)]); assert.equal(store.state.relayPending.a.outcome, 'landed');
  assert.equal(await get(), 'P0', 'settled without a player having met it');
});

test('settling: one status read closes what is final; a send the chain does not know is closed on proof only; a failed save changes nothing', async t => {
  const { store, startsAgain } = savedRelay(t);
  const p = store.state.relayPending;
  const keys = ['landed', 'failed', 'confirmed', 'lost'].map((_, i) => `msg:${String(i).repeat(64)}`);
  keys.forEach((k, i) => { p[k] = openSend({ signature: sigOf(i), feePayer: `P${i}` }); });
  let reads = 0, first = 999, down = false;
  const rows = { [sigOf(0)]: FINAL, [sigOf(1)]: { confirmationStatus: 'finalized', err: { x: 1 } }, [sigOf(2)]: { confirmationStatus: 'confirmed', err: null } };
  const lines = [];
  const ctx = { store, log: l => lines.push(l), connection: { getSignatureStatuses: async s => { reads++; if (down) throw new Error('429'); return { value: s.map(x => rows[x] ?? null) }; }, getBlockHeight: async () => 151, getTransaction: async () => null, getFirstAvailableBlock: async () => first } };
  const T = 1_000_000, state = () => keys.map(k => p[k].outcome ?? p[k].status);
  const save = store.save; store.save = () => { throw new Error('disk full'); };
  await assert.rejects(settleOpenSends(ctx, T), /disk full/);
  assert.deepEqual(state(), ['submitted', 'submitted', 'submitted', 'submitted']);
  store.save = save;
  assert.equal(await settleOpenSends(ctx, T + 1), 0, 'not again at once'); assert.equal(reads, 1);
  const both = await Promise.all([settleOpenSends(ctx, T + SETTLE_EVERY_MS), settleOpenSends(ctx, T + 2 * SETTLE_EVERY_MS)]);
  assert.deepEqual(both, [2, 0], 'one at a time'); assert.equal(reads, 2);
  assert.deepEqual(state(), ['landed', 'failed', 'submitted', 'submitted']);
  assert.deepEqual([...busyPayers(p)], ['P2', 'P3']);
  // past its lifetime but the node's history starts later: open, and said so once
  await settleOpenSends(ctx, T + SETTLE_ASK_AFTER_MS); await settleOpenSends(ctx, T + SETTLE_ASK_AFTER_MS + SETTLE_EVERY_MS);
  assert.equal(state()[3], 'submitted'); assert.equal(lines.length, 1); assert.match(lines[0], /P3/);
  first = 50;
  assert.equal(await settleOpenSends(ctx, T + SETTLE_ASK_AFTER_MS + 700_000), 1); assert.equal(state()[3], 'expired');
  down = true; await assert.rejects(settleOpenSends(ctx, T + 2_000_000), /429/); down = false;
  rows[sigOf(2)] = FINAL; assert.equal(await settleOpenSends(ctx, T + 3_000_000), 1, 'a failed read does not stop the next round');
  keys.forEach(k => { p[k].signature = SIG; p[k].feePayer = PAYER; }); store.save();
  assert.doesNotThrow(startsAgain, 'what it wrote loads again');
});

test('a record without a slot (an old one, or its read failed) can still be proven dropped, from its lifetime; never from less history', async t => {
  for (const [first, closes] of [[8_700, true], [8_701, false]]) {
    const old = openSend({ lastValidBlockHeight: 9_000 }); delete old.feePayer; delete old.slotFloor;
    const { store } = savedRelay(t, { relayPending: { [`sig:${SIG}`]: old } });
    const node = { getSignatureStatuses: async () => ({ value: [null] }), getBlockHeight: async () => 9_001, getTransaction: async () => null, getFirstAvailableBlock: async () => first };
    if (closes) { await relayClosesOpenSend(store, node); assert.equal(old.outcome, 'expired'); }
    else await assert.rejects(relayClosesOpenSend(store, node), /no finalized outcome/);
  }
});

// ---- launch lane 2: one transaction through the whole send -----------------------------------------------------------------
const WORLD = { GENESIS_TS: 1_000n, MIN_REVEAL_PRIORITY_MILLI: 1n, REVEAL_CU_LIMIT: 200_000, REVEAL_LOADED_LIMIT: 65_536, MARCH_FEE: 0n, SEAL_BOND: 0n, LAYOUT_VERSION: 1 };
/** `go()`: the relay's own sponsor() on settle transaction number `n` of PAYER; `chain` replaces answers of the stand-in chain. */
function relaySend(store, chain = {}) {
  const connection = {
    getBalance: async () => 10_000_000, getSlot: async () => 4_242, sendRawTransaction: async wire => signatureOf(wire),
    simulateTransaction: async () => ({ value: { err: null, logs: [], accounts: [{ lamports: 9_995_000 }] } }), getSignatureStatuses: async s => ({ value: s.map(() => null) }), getBlockHeight: async () => 1, ...chain,
  };
  const ctx = {
    store, connection, addresses: { season: 'season' }, programId: W1, pool: { has: k => k === PAYER, keypair: () => null, note() {} }, sent: new Map(),
    relayed: new ReplayCache(), limiter: new RateLimiter(), quota: new QuotaBook({ store }), blockhashes: { expiryOf: async (_, hint) => Math.min(hint ?? 1_000_000, 1_000_000) },
    chain: { season: async () => WORLD, clock: async () => ({ unixTimestamp: 1_500 }) },
  };
  const shape = { name: 'Harvest', kind: 'settle', authority: null, feePayer: PAYER, signers: [PAYER], accounts: { season: 'season' } };
  const go = (n = 1, more = {}) => {
    const tx = parseTransaction(wireTransaction(compileMessage({ feePayer: PAYER, recentBlockhash: PAYER, instructions: [{ programId: W1, keys: [], data: [n] }] })));
    return sponsor(ctx, { ip: '203.0.113.9' }, { tx, wire: null, shape, sign: x => wireTransaction(x.message, [new Uint8Array(64).fill(n)]), ...more });
  };
  return { ctx, go };
}
const newest = attempts => Object.values(attempts).at(-1);

test('send: the record is on file before the bytes leave, closed records of the day before go with it, and the answer is written after it', async t => {
  const other = extra => openSend({ feePayer: W1, ...extra }), closed = lastValidBlockHeight => other({ status: 'finalized', outcome: 'landed', lastValidBlockHeight });
  const [old, fresh, open] = ['0', '1', '2'].map(c => `msg:${c.repeat(64)}`);
  const { store, onFile, startsAgain } = savedRelay(t, { relayPending: { [old]: closed(1_000), [fresh]: closed(999_900), [open]: other({ lastValidBlockHeight: 1_000 }) } });
  let atSend = null;
  const { ctx, go } = relaySend(store, { sendRawTransaction: async wire => { atSend = onFile(); return signatureOf(wire); } });
  // (a last block the client names itself never shortens the send's life: it would count as dropped while it can still land)
  const { ok, signature } = await go(1, { lastValidBlockHeight: 5 });
  assert.equal(ok, true);
  assert.deepEqual(Object.keys(atSend.relayPending).slice(0, 2), [fresh, open], 'the open one stays, however old');
  assert.equal(Object.keys(atSend.relayPending).length, 3);
  assert.deepEqual(newest(atSend.relayPending), { status: 'unknown', signature, lastValidBlockHeight: 1_000_000, feePayer: PAYER, slotFloor: 4_242, kind: 'Harvest', quotaKey: newest(atSend.relayPending).quotaKey, day: 0, moved: '0' });
  assert.deepEqual(newest(onFile().relayPending), { ...newest(atSend.relayPending), status: 'submitted' });
  assert.equal(ctx.sent.get(signature).lastValidBlockHeight, 1_000_000);
  assert.doesNotThrow(startsAgain);
});

test('send: an answer that comes after the send was closed leaves it closed, also when that cannot be saved', async t => {
  for (const diskFull of [false, true]) {
    const { store, onFile } = savedRelay(t);
    const save = store.save;
    const { ctx, go } = relaySend(store, {
      getSignatureStatuses: async s => ({ value: s.map(() => FINAL) }),
      sendRawTransaction: async wire => {   // the chain is final before the RPC answers, and another request sees that
        assert.equal(await settleOpenSends(ctx), 1);
        if (diskFull) store.save = () => { throw new Error('disk full'); };
        return signatureOf(wire);
      },
    });
    if (diskFull) await assert.rejects(go(), refused('RelayPending', 503)); else await go();
    store.save = save;
    for (const a of [newest(store.state.relayPending), newest(onFile().relayPending)]) assert.deepEqual([a.status, a.outcome], ['finalized', 'landed']);
    assert.equal(busyPayers(store.state.relayPending).size, 0, 'its payer does not wait for it a second time');
  }
});

test('send: without a record on file nothing leaves; without an answer the payer waits for proof; the same transaction never leaves twice', async t => {
  const sent = [];
  let answer = () => { throw new Error('timeout'); }, rows = null, height = 1;
  const { store, onFile } = savedRelay(t);
  const { go } = relaySend(store, { sendRawTransaction: async wire => { sent.push(signatureOf(wire)); return answer(wire); }, getSignatureStatuses: async s => ({ value: s.map(() => rows) }),
    getBlockHeight: async () => height, getTransaction: async () => null, getFirstAvailableBlock: async () => 1 });
  await assert.rejects(go(1), refused('RelayOutcomeUnknown', 504));
  assert.equal(sent.length, 1); assert.equal(newest(onFile().relayPending).status, 'unknown');
  await assert.rejects(go(2), refused('RelayPending', 503), 'the payer waits');
  await assert.rejects(go(1), refused('RelayPending', 503));
  assert.equal(sent.length, 1);
  height = 1_000_001;   // past its last block, and the chain has no such transaction: proven dropped
  await assert.rejects(go(1), refused('Duplicate', 409));
  assert.equal(newest(onFile().relayPending).outcome, 'expired'); assert.equal(sent.length, 1);
  // an RPC that answers with another signature is no answer
  answer = () => SIG;
  await assert.rejects(go(2), refused('RelayOutcomeUnknown', 504)); assert.equal(newest(onFile().relayPending).status, 'unknown');
  // the record cannot be written: nothing leaves
  rows = FINAL; answer = signatureOf;
  const save = store.save; store.save = () => { if (Object.values(store.state.relayPending).some(a => a.status === 'unknown')) throw new Error('disk full'); return save.call(store); };
  await assert.rejects(go(3), /cannot durably record a signed relay attempt/);
  assert.equal(sent.length, 2);
});
