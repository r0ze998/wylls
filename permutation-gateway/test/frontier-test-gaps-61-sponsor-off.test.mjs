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
// fee payer's signature, is 64 fixed bytes given by the test (`sign` of sponsor()), which this chain does not check. The
// fourth part sends a free Join and a free first village that way, with the operator's book as World 4 runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadFrontierConfig, checkFrontierConfig, FRONTIER_DEFAULTS, validateRelayRecords } from '../src/frontier/config.mjs';
import { groupOf, ipTag, JoinSponsorBook, networkOf, sponsorJoinLimits, sponsorJoinConfigProblems } from '../src/frontier/join-sponsor.mjs';
import { createFrontierContext, everyMinute, sponsorOf } from '../src/frontier/app.mjs';
import { InviteBook } from '../src/frontier/invites.mjs';
import { LEAST_BLOCKS, settleOpenSends, SETTLE_ASK_AFTER_MS, SETTLE_ASK_AGAIN_MS, SETTLE_EVERY_MS, sponsor, UNREAD_MS, UNREAD_TRIES, withJoinSponsor, withActSponsor, withVillageSponsor, refusePublicRelayOutsideCap, relayRoutes } from '../src/frontier/routes/relay.mjs';
import { FILE_TICKET_TAG, JOIN_TAG, PLACE_HOME_TAG } from '../client/src/frontier/shapes.mjs';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { decodeAccount, encodeAccount } from '../client/src/frontier/codec.mjs';
import { rulesetFor } from '../client/src/frontier/profile.mjs';
import { busyPayers, pruneClosed } from '../src/frontier/relay-attempts.mjs';
import { compileMessage, parseTransaction, pubkeyBytes, wireTransaction } from '../client/src/solana-tx.mjs';
import { signatureOf } from '../src/cosign.mjs';
import { RouteError } from '../src/routes/errors.mjs';
import { QUOTA, QuotaBook } from '../src/frontier/quota.mjs';
import { RateLimiter, ReplayCache } from '../src/guards.mjs';
import { createStateStore } from '../src/state-store.mjs';
import { createDevnetPlayAct, DEVNET_ACT_INFO_SCHEMA, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA } from '../src/frontier/devnet-play-act.mjs';
import { seasonRoutes } from '../src/frontier/routes/season.mjs';
import { track } from '../../permutation-server/web/frontier/fplay.mjs';
import * as act from '../../permutation-server/web/frontier/flocalplay-act.mjs';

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
  kind: 'Join', quotaKey: 'address', day: 3, moved: '2600960', ...extra });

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

test('restart: an older gateway left a quota above the burst (given back over the game midnight); this one starts with it and writes none itself', t => {
  const { store, startsAgain } = savedRelay(t);
  const quota = new QuotaBook({ store }), key = `citizen:${PAYER}`, day = 9;
  store.state.quota[key] = { day, left: 2 * QUOTA.burst, lamports: 0 }; store.save();
  assert.doesNotThrow(startsAgain);
  store.state.quota[key] = { day, left: QUOTA.burst, lamports: 0 };
  for (let i = 0; i < 3; i++) quota.charge(key, { day });          // three being checked when the day ends
  quota.charge(key, { day: day + 1 });                                // the first one of the new day
  for (let i = 0; i < 3; i++) quota.refund(key, { day });          // the three are refused, each given back
  assert.deepEqual(store.state.quota[key], { day: day + 1, left: QUOTA.burst, lamports: 0 });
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
  const receipt = { kind: 'village', day: '2026-12-25', wallet: W1, guest: W1, lamports: 7_162_640 };
  for (const wrong of [{ kind: 'act' }, { day: '25 Dec' }, { day: null }, { wallet: undefined }, { wallet: '' }, { wallet: 'x'.repeat(65) }, { guest: {} }, { lamports: -1 }, { lamports: '7' }, { lamports: undefined },
    { room: 1 }, { room: {} }, { room: { until: -1 } }]) {
    refusedFile(`a receipt with ${JSON.stringify(wrong)}`, a => { Object.assign(a, openSend({ sponsored: { ...receipt, ...wrong } })); });
  }
  for (const wrong of [null, true, 'village', [receipt]]) refusedFile(`the receipt ${JSON.stringify(wrong)}`, a => { a.sponsored = wrong; });
  for (const r of [receipt, { ...receipt, room: { until: 1_766_700_000 } }, { ...receipt, kind: 'join', guest: undefined }]) assert.doesNotThrow(savedRelay(t, { relayPending: { [`sig:${SIG}`]: openSend({ sponsored: r }) } }).startsAgain);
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
function relaySend(store, chain = {}, now = Date.now) {
  const connection = {
    getBalance: async () => 10_000_000, getSlot: async () => 4_242, sendRawTransaction: async wire => signatureOf(wire),
    simulateTransaction: async () => ({ value: { err: null, logs: [], accounts: [{ lamports: 9_995_000 }] } }), getSignatureStatuses: async s => ({ value: s.map(() => null) }), getBlockHeight: async () => 1, ...chain,
  };
  const ctx = {
    store, connection, addresses: { season: 'season' }, programId: W1, pool: { has: k => k === PAYER, keypair: () => null, note() {} }, sent: new Map(),
    relayed: new ReplayCache(), limiter: new RateLimiter(), quota: new QuotaBook({ store, now }), blockhashes: { expiryOf: async (_, hint) => Math.min(hint ?? 1_000_000, 1_000_000) },
    chain: { season: async () => WORLD, clock: async () => ({ unixTimestamp: 1_500 }) },
  };
  const go = (n = 1, more = {}) => {
    const shape = { name: 'Harvest', kind: 'settle', authority: null, feePayer: PAYER, signers: [PAYER], accounts: { season: ctx.addresses.season } };
    const tx = parseTransaction(wireTransaction(compileMessage({ feePayer: PAYER, recentBlockhash: PAYER, instructions: [{ programId: W1, keys: [], data: [n] }] })));
    return sponsor(ctx, { ip: more.ip ?? '203.0.113.9' }, { tx, wire: null, shape, sign: x => wireTransaction(x.message, [new Uint8Array(64).fill(n)]), ...more });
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

test('after a restart the same bytes are refused by their record alone; hundreds of open sends are asked about 256 at a time, the chain\'s own limit', async t => {
  const { store, onFile } = savedRelay(t), first = relaySend(store);
  const { signature } = await first.go(1);
  const next = relaySend(savedRelay(t, onFile()).store, { getSignatureStatuses: async s => ({ value: s.map(() => FINAL) }), sendRawTransaction: () => assert.fail('sent again') });
  await assert.rejects(next.go(1), e => refused('Duplicate', 409)(e) && e.extra.signature === signature);
  const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`msg:${String(i).padStart(64, '0')}`, openSend({ feePayer: W1 })])), asked = [];
  const { ctx } = relaySend(savedRelay(t, { relayPending: many }).store, { getSignatureStatuses: async s => { asked.push(s.length); return { value: s.map(() => FINAL) }; } });
  assert.equal(await settleOpenSends(ctx, 0), 256); assert.equal(await settleOpenSends(ctx, SETTLE_EVERY_MS), 44);
  assert.deepEqual(asked, [256, 44]);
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
  // the record cannot be written: nothing leaves, and that is the answer
  rows = FINAL; answer = signatureOf;
  const save = store.save; store.save = () => { if (Object.values(store.state.relayPending).some(a => a.status === 'unknown')) throw new Error('disk full'); return save.call(store); };
  await assert.rejects(go(3), e => refused('SponsorActBookUnavailable', 503)(e) && /nothing was sent/.test(e.message));
  assert.equal(sent.length, 2); assert.equal(busyPayers(store.state.relayPending).size, 0, 'and its payer waits for nothing');
  // (another book has it by then, as the agent wallet's does: it stays held, under the signature that book follows)
  let marked = null;
  await assert.rejects(go(3, { beforeSend: ({ signature }) => { marked = signature; } }), e => refused('RelayPending', 503)(e) && e.extra.signature === marked);
  assert.equal(sent.length, 2); assert.deepEqual([...busyPayers(store.state.relayPending)], [PAYER]); await assert.rejects(go(3), refused('Duplicate', 409));
});

// ---- launch lane 2: a free Join or first village that never landed gives its place back ------------------------------------
// The operator pays a wallet's first village ONCE (r0ze Q-I25-1-2 b). It is counted before its bytes leave, because they may
// land, and nothing was ever given back: a player whose village was dropped had it paid zero times, for good. The proof that
// a send never landed (Q-RPB-2 (a)) settles the question. The wallet here is the throwaway key of
// fixtures/act-sponsor-vectors.json (its public half and six signatures only): the relay checks each signature on its bytes,
// and what the bytes ask for is said by the hand-made `shape`.
const SIGNED = JSON.parse(readFileSync(new URL('./fixtures/act-sponsor-vectors.json', import.meta.url), 'utf8'));
const WALLET = SIGNED.session, IP = '203.0.113.9', DAY_1 = Date.parse('2026-12-25T03:00:00Z'), DAY = 86_400_000;
const PRESSES = Object.values(SIGNED.cases).map(c => [c.message_b64, c.session_sig_b64].map(b => Uint8Array.from(Buffer.from(b, 'base64'))));
/** World 4's own numbers (frontier-abi presets, S1_DEVNET_WORLD4): a player's daily allowance there has room for another try. */
const WORLD_4 = { GENESIS_TS: BigInt(DAY_1 / 1000 - 3_600), LAYOUT_VERSION: 2, RULESET_HASH: Uint8Array.from(Buffer.from(rulesetFor(3), 'hex')), MARCH_FEE: 10_000n, SEAL_BOND: 20_000n,
  MIN_REVEAL_PRIORITY_MILLI: 433n, REVEAL_CU_LIMIT: 28_000, REVEAL_LOADED_LIMIT: 1_867_776 };
/** The day's book before the test: others of the same network played already, so that taking too much back would show. */
const THE_DAY = { day: '2026-12-25', secret: '5e'.repeat(32) }, TAG = ipTag(THE_DAY, IP);
const OTHERS = () => ({ sponsorJoin: { ...THE_DAY, count: 9, lamports: 40_000_000, wallets: { [W1]: 1 }, ips: { [TAG]: 1 }, guests: { [W1]: 1 }, villages: { count: 4, ips: { [TAG]: 1 } } },
  sponsorVillageDone: { wallets: { [W1]: '2026-12-25' }, guests: { [W1]: '2026-12-25' } } });
/** What each costs the operator (the simulation moves 1,000 lamports less than the worst case), and the answer once it is used. */
const KINDS = [['join', 2_610_960 - 1_000, 'SponsorWalletLimit'], ['village', 7_162_640 - 1_000, 'SponsorVillageUsed']];

/** The invite of a gated season's Join: its nonce. */
const INVITE = 'a1'.repeat(12);
/** A second player. */
const OTHER = 'SysvarC1ock11111111111111111111111111111111';
/** The wallet's own record on the chain, as the program writes it: joined (FLAGS 1), no village and no ticket unless `has` says so. */
const ADDRESSES = new FrontierAddresses({ programId: W1, seasonId: '7' });
const citizenOf = (wallet, has = {}) => encodeAccount('Citizen', { SEASON_ID: 7n, LAYOUT_VERSION: 2, WALLET: pubkeyBytes(wallet), FLAGS: 1, HOLDINGS_N: 0, TICKET_BELL: 0xffff_ffff, ...has }, { profile: 2 });
/** A wallet that has its first village: that is when its one free one is used (launch lane 2, 2026-12-27: not when it asked). */
const HAS_ONE = { HOLDINGS_N: 1, FLAGS: 1 | 8 };

/** The relay with World 4's book (60 a day, 0.3 SOL), over a chain that takes every send and lands none until the test says so. */
function freeStart(t, saved = OTHERS(), caps = {}) {
  const { store, onFile, startsAgain } = savedRelay(t, saved), lines = [], said = [];
  // (`behind`: how many slots the node that answers for accounts is behind; slot = height + 1,000, as skipped slots make it)
  const world = { now: DAY_1, height: 1, first: 1, status: new Map(), sent: [], down: new Set(), moved: 0, onSend: () => {}, countedAtSlotRead: null, citizens: new Map(), seen: new Map(), behind: 0, reads: [] };
  const read = (name, f) => async (...a) => { if (world.down.has(name)) throw new Error('429 Too Many Requests'); return f(...a); };
  const { ctx, go } = relaySend(store, {
    getBalance: async () => 50_000_000, simulateTransaction: async () => ({ value: { err: null, logs: [], accounts: [{ lamports: 50_000_000 - 10_000 - world.moved }] } }),
    getSlot: async () => { world.countedAtSlotRead = counted(); return 4_242; },
    sendRawTransaction: async wire => { world.sent.push(signatureOf(wire)); await world.onSend(); return signatureOf(wire); },
    getSignatureStatuses: read('status', s => ({ value: s.map(x => world.status.get(x) ?? null) })), getBlockHeight: async () => world.height,
    getTransaction: read('transaction', () => null), getFirstAvailableBlock: async () => world.first,
    // (`late`: how many blocks the node that names the slot is behind)
    getEpochInfo: read('epoch', level => { const blockHeight = world.height - (world.late ?? 0); world.reads.push(['epoch', level]); return { absoluteSlot: blockHeight + 1_000, blockHeight }; }),
    getAccountInfoAndContext: read('account', (k, o) => {
      const slot = world.height + 1_000 - world.behind; world.reads.push(['account', k.toBase58(), o]);
      if (o.minContextSlot > slot && !world.ignoresMinSlot) throw new Error('Minimum context slot has not been reached');
      return { context: { slot }, value: world.citizens.get(k.toBase58()) ? { data: Buffer.from(world.citizens.get(k.toBase58())) } : null };
    }),
  }, () => world.now);
  const book = new JoinSponsorBook({ store, now: () => world.now, log: l => said.push(l),
    limits: sponsorJoinLimits({ cluster: 'devnet', sponsorJoin: true, sponsorFirstVillage: true, sponsorJoinDailyCount: 60, sponsorJoinDailySol: 0.3, ...caps }) });
  /** What the book counts. (How many places a network got back today is its own line: `returned`.) */
  const counted = () => { const { L: { returns, ...L }, done } = book.ledger(); return structuredClone({ L, done }); }, returned = () => book.ledger().L.returns ?? {};
  const known = new Map();
  // (the book of the invites without its secret: what is asked here is only which are used)
  const invites = Object.assign(Object.create(InviteBook.prototype), { store, now: () => Math.floor(world.now / 1000) });
  Object.assign(ctx, { joinSponsor: book, invites, cfg: { cluster: 'devnet' }, log: l => lines.push(l), addresses: ADDRESSES, pool: { has: () => true, keypair: () => null, note() {} },
    blockhashes: { known, latest: async () => ({ lastValidBlockHeight: world.height + 150 }), expiryOf: async hash => known.get(hash) ?? world.height + 150 },
    chain: { season: async () => WORLD_4, clock: async () => ({ unixTimestamp: world.now / 1000 }), citizen: async at => seenAt(at) } });
  /** The Citizen at `at` as the relay reads it first, at confirmed (`firstVillageOf`): `world.seen`, or what is final; one that is not there: a player who has joined and nothing more. */
  const seenAt = (at, wallet = WALLET) => { const read = b => decodeAccount('Citizen', b, { seasonId: '7' }); try { return read(world.seen.get(at) ?? world.citizens.get(at)); } catch { return read(citizenOf(wallet)); } };
  /** Press number `n` (0 to 5) of a 'join', a 'village' or an 'act': the wallet's signed bytes, through the wrapper their route uses. `guest`: with the device's proof. `age`: the blocks since this relay gave out its blockhash (null: it did not). `ticket`: the village is asked for with a request (FileTicket), which pays what the player's record lacks of the rent. */
  const press = (kind, n, { wallet = WALLET, guest = true, age = 0, surface = 'public', ip = IP, nft = null, ticket = false, invite = null } = {}) => {
    const village = kind === 'village', act = kind === 'act', [message, signature] = PRESSES[n], feePayer = n % 2 ? W1 : PAYER, req = { surface, ip };
    if (village && !world.citizens.has(ADDRESSES.citizen(wallet))) world.citizens.set(ADDRESSES.citizen(wallet), citizenOf(wallet));   // (it has joined)
    const citizen = village ? seenAt(ADDRESSES.citizen(wallet), wallet) : null, paid = ticket ? Number(citizen.TICKET_ESCROW) : 0;
    world.moved = act ? 0 : Math.max(0, (village ? 7_152_640 - paid : 2_600_960) - 1_000);
    const tx = parseTransaction(wireTransaction(message, [null, signature]));
    if (age === null) known.delete(tx.recentBlockhash); else known.set(tx.recentBlockhash, world.height - age + 150);
    const b = guest ? { guest: WALLET, guestSig: Buffer.from(signature).toString('base64') } : {};
    const shape = { name: ticket ? 'FileTicket' : village ? 'PlaceHome' : 'Join', kind: 'player', tag: ticket ? FILE_TICKET_TAG : village ? PLACE_HOME_TAG : JOIN_TAG, authority: WALLET, feePayer, signers: [feePayer, WALLET], accounts: { season: ADDRESSES.season, citizen: nft ?? ADDRESSES.citizen(wallet) },
      ...(nft ? { name: 'JoinResident', wrapper: 'JoinResident' } : {}) };
    const send = hooks => sponsor(ctx, req, { tx, wire: null, shape, limitKind: kind === 'join' ? 'join' : 'relay', invite, sign: x => wireTransaction(x.message, [new Uint8Array(64).fill(n + 1), signature]), ...hooks });
    if (act) return withActSponsor(ctx, req, { tx, shape: Object.assign(shape, { name: 'SetVigil', tag: 0 }) }, send);
    return village ? withVillageSponsor(ctx, req, { b, tx, shape, first: { wallet, citizen } }, send) : withJoinSponsor(ctx, req, { b, tx, shape, season: WORLD_4 }, send);
  };
  /** A settle nobody signed for, from `more.ip`: it costs the fee of its one signature (a press has two). */
  const settle = (n, more) => { world.moved = -5_000; return go(n, more); };
  return { ctx, store, onFile, startsAgain, lines, said, world, press, settle, counted, returned };
}

test('a free Join or first village that was dropped can be sent again, and is paid once', async t => {
  for (const [kind, cost, used] of KINDS) {
    const { world, press, counted, onFile, startsAgain, lines } = freeStart(t);
    const before = counted(); let atSend = null;
    world.onSend = () => { atSend = onFile(); };
    await press(kind, 0);
    const one = counted();
    assert.deepEqual([one.L.count, one.L.lamports], [before.L.count + 1, before.L.lamports + cost]);
    // the count and the send's record are on file together, with nothing awaited between them
    assert.deepEqual(world.countedAtSlotRead, before);
    const receipt = { kind, day: '2026-12-25', wallet: WALLET, guest: WALLET, lamports: cost + 1_000 };
    assert.deepEqual(newest(atSend.relayPending).sponsored, receipt); assert.equal(atSend.sponsorJoin.count, before.L.count + 1);
    assert.deepEqual(newest(onFile().relayPending).sponsored, { ...receipt, lamports: cost }, 'settled: what is counted is what would be given back');
    world.height += 151;   // its last block is over, and the chain has no such transaction
    await press(kind, 1);
    assert.equal(world.sent.length, 2); assert.deepEqual(counted(), one, 'counted once: the dropped one cost nothing');
    assert.equal(lines.filter(l => l.includes(`${world.sent[0]} never landed`)).length, 1);
    assert.doesNotThrow(startsAgain);
    world.status.set(world.sent[1], FINAL); if (kind === 'village') world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, HAS_ONE));
    await assert.rejects(press(kind, 2), refused(used, 429), 'it landed: no second gift');
    await assert.rejects(press(kind, 0), refused('Duplicate', 409), 'the dropped bytes never leave again');
    assert.equal(world.sent.length, 2); assert.deepEqual(counted(), one);
    assert.deepEqual(Object.values(onFile().relayPending).map(a => [a.outcome, 'sponsored' in a]), [['expired', false], ['landed', false]]);
    assert.doesNotThrow(startsAgain);
  }
});

// A gateway that died between two writes kept the place as used, with no record to prove by that nothing had left: a first
// village was gone for good. (Found by the independent check, which let the gateway die at every step.)
test('the count of a free Join, first village or act, the record of its send and the invite of a gated Join are ONE write: whenever the gateway dies or the disk is full, no place is lost', async t => {
  // (`wait`: how long the chain takes to answer; an act that waited over the operator's midnight is one of the new day's)
  for (const [kind, code, wait = 0, gated = {}] of [['join', 'SponsorBookUnavailable'], ['village', 'SponsorVillageBookUnavailable'], ['act', 'SponsorActBookUnavailable'], ['act', 'SponsorActBookUnavailable', DAY], ['join', 'SponsorBookUnavailable', 0, { invite: INVITE }]]) {
    const records = f => Object.keys(f.relayPending ?? {}).length, counted = f => (kind === 'act' ? f.sponsorJoin.acts?.count ?? 0 : f.sponsorJoin.count - 9), used = f => (gated.invite ? Object.keys(f.invitesUsed).length : records(f));
    const relay = saved => { const r = freeStart(t, saved, { sponsorActs: true }), { getSlot } = r.ctx.connection; r.ctx.connection.getSlot = () => { r.world.now += wait; return getSlot(); }; return r; };
    const first = relay(OTHERS()), save = first.store.save, files = [first.onFile()]; let atSend = 0;
    first.store.save = () => { save.call(first.store); files.push(first.onFile()); };
    first.world.onSend = () => { atSend = files.filter(records).length; };
    await first.press(kind, 0, gated);
    assert.deepEqual(files.map(counted), files.map(records), `${kind}: what is on file after each write`); assert.deepEqual(files.map(used), files.map(records), 'and so is its invite');
    assert.deepEqual([counted(files[0]), counted(files.at(-1)), atSend], [0, 1, 1], `${kind}: one write before the bytes leave`);
    // it died right after that write, and nothing ever landed: the next gateway gives the place to the next press
    for (const [i, file] of kind === 'act' ? [] : files.entries()) {
      const { world, press, onFile, startsAgain } = relay(structuredClone(file));
      assert.doesNotThrow(startsAgain); world.height += 151;
      await press(kind, 1);
      assert.deepEqual([world.sent.length, counted(onFile())], [1, 1], `${kind}: died after write ${i}`);
    }
    // the write fails: nothing is counted, recorded or sent, and the same press goes when there is room again
    const full = relay(OTHERS()), write = full.store.save;
    full.store.save = () => { if (records(full.store.state)) throw new Error('disk full'); write.call(full.store); };
    await assert.rejects(full.press(kind, 0, gated), refused(code, 503));
    assert.deepEqual([full.world.sent.length, counted(full.store.state), records(full.store.state), used(full.store.state), records(full.onFile())], [0, 0, 0, 0, 0], kind);
    full.store.save = write; await full.press(kind, 0, gated);
    assert.deepEqual([full.world.sent.length, counted(full.onFile()), records(full.onFile()), used(full.onFile())], [1, 1, 1, 1], kind);
    // (a book that counts in a file of its own: the relay writes its record itself, before the bytes leave)
    const apart = relay(OTHERS()); let onOwnFile = null;
    apart.ctx.joinSponsor.store = { state: structuredClone(apart.store.state), save() {} };
    apart.world.onSend = () => { onOwnFile = records(apart.onFile()); };
    await apart.press(kind, 0, gated); assert.equal(onOwnFile, 1, `${kind}: the book has another file`); assert.equal(used(apart.onFile()), 1);
  }
});

// The player's own allowance of the day is written before the operator's count. When one of THOSE writes failed, the answer was a
// bare 500, the bytes counted as used for half an hour, and each press cost one more of the day's few. (Also found by that check.)
test('a disk that is full at any write before the bytes leave: the player hears that nothing was sent, loses nothing of the day, and the same bytes go when there is room', async t => {
  const PLAYER = `citizen:${ADDRESSES.citizen(WALLET)}`, USED = { day: 0, left: 7, lamports: 1_000 };   // (seven transactions left today)
  // (`own`: from the operator's own listener. An act there is in no book, even with --sponsor-acts, and a Join is in none without
  //  --sponsor-join; nor is this settle.)
  const own = { surface: 'operator' }, all = [['join', 'SponsorBookUnavailable'], ['village', 'SponsorVillageBookUnavailable'], ['act', 'SponsorActBookUnavailable'],
    ['settle', 'SponsorActBookUnavailable'], ['act', 'SponsorActBookUnavailable', own], ['join', 'SponsorBookUnavailable', own],
    // (a gated season's: the invite is as good as before)
    ['join', 'SponsorBookUnavailable', { invite: INVITE }], ['join', 'SponsorBookUnavailable', { ...own, invite: INVITE }]];
  // (the 1st write holds the allowance, the 2nd gives back what is not needed, the 3rd is the send's record, with the operator's count if there is one.
  //  The 4th comes when the bytes have left: that order may land, and its signature says which one it is.)
  for (const [kind, code, from] of all) for (const [first, last, goes] of [[1, 1], [1, 9], [2, 2, true], [2, 9], [3, 3], [3, 9], [4, 4, 'left']]) {
    const { ctx, store, onFile, startsAgain, world, press, settle, counted } = freeStart(t, { ...OTHERS(), quota: { [PLAYER]: USED } }, { sponsorActs: true }), what = `${from?.surface ? 'own ' : ''}${from?.invite ? 'gated ' : ''}${kind}, write ${first} to ${last}`, used = [ctx.invites.used(INVITE), Boolean(from?.invite)];
    if (from?.surface && kind === 'join') ctx.joinSponsor = null;
    // (the player's Citizen is a resident: an order takes its one action of the turn, and a refused one gives it back)
    let turn = 'free'; ctx.agents = { isAgentKey: () => false, residentCitizen: () => true };
    ctx.residentTurns = { claim() { assert.equal(turn, 'free', what); turn = 'held'; return { release() { turn = 'free'; }, sent() { turn = 'used'; } }; } };
    const send = () => (kind === 'settle' ? settle(0) : press(kind, 0, from)), spent = () => Object.entries(store.state.quota).filter(([, q]) => q.left !== QUOTA.earlyPerDay || q.lamports !== 0);
    const state = () => structuredClone({ spent: spent(), open: store.state.relayPending, book: counted(), turn, invites: store.state.invitesUsed }), before = state(), save = store.save; let writes = 0;
    store.save = () => { writes++; if (writes >= first && writes <= last) throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC', syscall: 'write' }); save.call(store); };
    if (goes === 'left') {
      await assert.rejects(send(), e => refused('RelayPending', 503)(e) && e.extra.signature === world.sent[0], what); assert.deepEqual([world.sent.length, ctx.invites.used(INVITE)], [1, used[1]], what);
      continue;
    }
    if (!goes) {
      await assert.rejects(send(), e => refused(code, 503)(e) && /nothing was sent/.test(e.message) && e.extra?.signature === undefined, what);
      assert.equal(world.sent.length, 0, what); assert.deepEqual(state(), before, `${what}: nothing is counted`);
      store.save = save;
    }
    await send();
    assert.equal(world.sent.length, 1, what);
    assert.deepEqual([Object.keys(onFile().relayPending).length, onFile().quota], [1, store.state.quota], `${what}: the file has it all in the end`);
    assert.deepEqual(spent().map(([k, q]) => [k === PLAYER, q.left]), kind === 'settle' ? [[false, QUOTA.earlyPerDay - 1], [true, 7]] : [[true, 6]], `${what}: one transaction of the day`);
    assert.equal(turn, ['village', 'act'].includes(kind) ? 'used' : 'free', what);
    assert.deepEqual([used[0], ctx.invites.used(INVITE), Object.keys(onFile().invitesUsed).length], [false, used[1], Number(used[1])], what); assert.doesNotThrow(startsAgain, what);
  }
});

test('what refuses an order is what the player hears, also when giving its hold back cannot be written; and the same bytes may come again', async t => {
  for (const late of [false, true]) {
    const { store } = savedRelay(t), save = store.save; let wrong = true;
    const { ctx, go } = relaySend(store, late ? { getSlot: async () => { if (wrong) store.save = full; return 4_242; } } : { simulateTransaction: async () => { if (wrong) store.save = full; return { value: { err: null, logs: [], accounts: [{ lamports: wrong ? 1 : 9_995_000 }] } }; } });
    const full = () => { throw new Error('disk full'); };
    if (late) ctx.pool.note = () => { store.state.relayPending.other = openSend({ status: 'submitted' }); };   // (another order of this payer left meanwhile)
    await assert.rejects(go(), refused(...(late ? ['RelayPending', 503] : ['RelayRejected', 400])), `late: ${late}`);
    assert.deepEqual(Object.values(store.state.quota).map(q => [q.left, q.lamports]), [[QUOTA.earlyPerDay, 0]], 'given back');
    wrong = false; store.save = save; delete store.state.relayPending.other; ctx.pool.note = () => {};
    assert.equal((await go()).ok, true, `late: ${late}`);
  }
});

test('a free Join or first village is not refused because somebody\'s act moved the same payer while it was measured; one that takes too much is', async t => {
  for (const [kind, cost] of KINDS) {
    const { ctx, world, press, counted } = freeStart(t), before = counted().L.lamports; let reads = 0;
    const balance = ctx.connection.getBalance; ctx.connection.getBalance = async k => (await balance(k)) + (++reads === 1 ? 10_000 : 0);
    await press(kind, 0);
    assert.deepEqual([world.sent.length, reads, counted().L.lamports - before], [1, 4, cost], `${kind}: sent once, counted at its own cost`);
  }
  for (const [kind] of KINDS) {
    const { ctx, world, press, counted } = freeStart(t), before = counted(); let sims = 0;
    const simulate = ctx.connection.simulateTransaction; ctx.connection.simulateTransaction = async (...a) => { sims++; world.moved = 9_000_000; return simulate(...a); };
    await assert.rejects(press(kind, 0), refused('RelayRejected', 400));
    assert.deepEqual([world.sent.length, sims], [0, 2]); assert.deepEqual(counted(), before);
  }
});

test('the free first village of a dropped send is still there a day later, after a restart, and for another wallet of the same device', async t => {
  const stopped = freeStart(t);
  await stopped.press('village', 0);
  const { world, press, counted, store, startsAgain } = freeStart(t, stopped.onFile());   // the next gateway starts from the first one's file
  assert.doesNotThrow(startsAgain);
  world.now += DAY; world.height += 151;
  const other = OTHER;
  world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET));
  await press('village', 1, { wallet: other });
  assert.equal(world.sent.length, 1);
  assert.deepEqual([counted().L.count, counted().L.villages.count], [1, 1], 'the new day counts the new one only');
  const others = OTHERS().sponsorVillageDone;
  assert.deepEqual(store.state.sponsorVillageDone, { wallets: { ...others.wallets, [other]: '2026-12-26' }, guests: { ...others.guests, [WALLET]: '2026-12-26' } });
  world.status.set(world.sent[0], FINAL); world.citizens.set(ADDRESSES.citizen(other), citizenOf(other, HAS_ONE));
  await assert.rejects(press('village', 2, { wallet: other }), refused('SponsorVillageUsed', 429));
  await assert.rejects(press('village', 2), refused('SponsorVillageGuestUsed', 429));
});

test('while the chain has not decided about the first one the answer is "wait"; landed, failed or not provable: a Join is used, as before, and so is the first village of a wallet that has one', async t => {
  const past = w => { w.height += 151; };
  for (const [kind, , used] of KINDS) for (const [what, change, wait] of [
    ['no status yet', () => {}, true],
    ['confirmed, not final', (w, s) => w.status.set(s, { confirmationStatus: 'confirmed', err: null }), true],
    ['its status cannot be read', w => w.down.add('status'), true],
    ['past its lifetime, but the last read fails', w => { past(w); w.down.add('transaction'); }, true],
    ['landed', (w, s) => w.status.set(s, FINAL), false],
    ['failed (it cost a fee)', (w, s) => w.status.set(s, { confirmationStatus: 'finalized', err: { InstructionError: [0, 'Custom'] } }), false],
    ['past its lifetime, on a node whose history starts later', w => { past(w); w.first = 9_999; }, false],
  ]) {
    const { world, press, counted } = freeStart(t);
    await press(kind, 0);
    const one = counted();
    change(world, world.sent[0]); if (!wait && kind === 'village') world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, HAS_ONE));
    await assert.rejects(press(kind, 1), e => (wait ? refused('RelayPending', 503)(e) && e.extra.signature === world.sent[0] && e.extra.retryIn === 15 && e.headers['Retry-After'] === '15' : refused(used, 429)(e)), `${kind}: ${what}`);
    assert.equal(world.sent.length, 1, what); assert.deepEqual(counted(), one, what);
  }
});

test('a place that is free is never made to wait for an earlier send: a limit above one, or a new day', async t => {
  const shared = freeStart(t, OTHERS(), { sponsorJoinPerWallet: 2, sponsorJoinPerGuest: 2 });
  await shared.press('join', 0); await shared.press('join', 1);
  assert.equal(shared.world.sent.length, 2, 'the second place of the device, with the first send still open');
  await assert.rejects(shared.press('join', 2), refused('RelayPending', 503), 'both places taken: now its own open sends matter');
  shared.world.height += 151;   // both dropped: two presses at once get both places, whichever of them closed the records
  await Promise.all([shared.press('join', 2), shared.press('join', 3)]);
  assert.equal(shared.world.sent.length, 4); assert.equal(shared.counted().L.wallets[WALLET], 2);
  const night = freeStart(t);
  await night.press('join', 0);
  night.world.now += DAY;
  await night.press('join', 1);
  assert.equal(night.world.sent.length, 2); assert.equal(night.counted().L.count, 1);
});

test('"wait" ends when the node keeps failing to answer: then a Join hears the limit\'s own answer, and a good read starts the count again; a first village waits on, for it is the wallet\'s own record that cannot be read', async t => {
  for (const [kind, , used] of KINDS) for (const down of kind === 'join' ? ['status', 'transaction', 'epoch', 'account'] : ['epoch', 'account']) {
    const { world, press, counted } = freeStart(t);
    await press(kind, 0);
    const one = counted(), wait = () => assert.rejects(press(kind, 1), refused('RelayPending', 503), `${kind}, ${down}`);
    world.height += 151; world.down.add(down);
    for (let i = 0; i < UNREAD_TRIES + 2; i++) await wait();   // (often, but not for long)
    world.now += UNREAD_MS;
    if (kind === 'join') await assert.rejects(press(kind, 1), refused(used, 429), `${kind}, ${down}`); else await wait();
    world.down.clear(); world.status.set(world.sent[0], { confirmationStatus: 'confirmed', err: null });
    await wait();
    world.status.clear(); world.down.add(down); world.now += UNREAD_MS;
    await wait(); world.now += UNREAD_MS; await wait();   // (for long, but not often)
    assert.equal(world.sent.length, 1); assert.deepEqual(counted(), one);
    world.down.clear();
    await press(kind, 1);   // the node answers again: proven dropped, and the place is taken anew
    assert.equal(world.sent.length, 2); assert.deepEqual(counted(), one);
  }
});

test('the place comes back in the one write that closes the send, and once: a failed write changes nothing, two presses at once get one', async t => {
  const { ctx, store, onFile, world, press, counted } = freeStart(t);
  const before = counted(), village = n => press('village', n, { wallet: OTHER });
  await press('join', 0); await village(1);
  const both = counted();
  world.height += 151;
  const state = structuredClone(store.state), save = store.save;
  store.save = () => { throw new Error('disk full'); };
  await assert.rejects(village(2), refused('RelayPending', 503));
  await assert.rejects(settleOpenSends(Object.assign(ctx, { relaySettle: { at: -Infinity, running: false, ask: new Map(world.sent.map(s => [s, 0])) } }), DAY_1), /disk full/);
  assert.deepEqual(store.state, state); assert.deepEqual(onFile(), state);
  store.save = save;
  const got = await Promise.allSettled([village(2), village(3)]);
  assert.deepEqual(got.map(r => r.reason?.code ?? r.value.ok).sort(), ['RelayPending', true], 'the other one is not decided yet');
  assert.equal(world.sent.length, 3);
  world.status.set(world.sent[2], FINAL);
  // the Join is settled without a player asking for it (or was, by the press that needed its payer), and never a second time
  for (const T of [1, 2, 3]) await settleOpenSends(ctx, DAY_1 + T * SETTLE_ASK_AGAIN_MS);
  assert.equal(busyPayers(store.state.relayPending).size, 0);
  assert.deepEqual([counted().L.count, counted().L.wallets, counted().L.villages.count], [before.L.count + 1, before.L.wallets, both.L.villages.count]);
});

test('an RPC answer that comes after its send was settled as dropped takes nothing back a second time', async t => {
  for (const [kind] of KINDS) {
    const { ctx, world, press, counted, onFile } = freeStart(t);
    const before = counted();
    world.onSend = async () => { world.height += 151; await settleOpenSends(ctx, DAY_1); await settleOpenSends(ctx, DAY_1 + SETTLE_ASK_AFTER_MS); };
    await press(kind, 0);
    assert.equal(newest(onFile().relayPending).outcome, 'expired'); assert.deepEqual(counted(), before, kind);
  }
});

test('a place comes back only when the wallet itself is shown to have nothing: a node that is behind or fails proves nothing, and what the wallet has stays paid for', async t => {
  const VILLAGE = ADDRESSES.citizen(WALLET), wait = refused('RelayPending', 503);
  const theirs = has => w => w.citizens.set(VILLAGE, citizenOf(WALLET, has));
  for (const [kind, what, change, answer] of [
    ['village', 'the wallet has a village', theirs({ HOLDINGS_N: 1 }), 'used'],
    // (the marks the program leaves on a wallet that ever had one, frontier-abi player.rs: first village final, provisional, refugee, home granted)
    ...[4, 8, 16, 32].map(flag => ['village', `it had a village and lost it (mark ${flag})`, theirs({ FLAGS: 1 | flag }), 'used']),
    // (its first request is decided, landed, and its place stays used; the draw is still to come: a minute. What is asked for after that: the tests further down)
    ['village', 'it has a ticket for one', theirs({ TICKET_BELL: 12 }), 'draw'],
    ['join', 'the wallet has joined', theirs({}), 'used'],
    ...KINDS.flatMap(([k]) => [
      [k, 'the account cannot be read', w => w.down.add('account'), 'wait'],
      [k, 'the slot cannot be read', w => w.down.add('epoch'), 'wait'],
      [k, 'the node that names the slot is not past the send itself', w => { w.late = 1; }, 'wait'],
      [k, 'the node that answers is a slot behind', w => { w.behind = 1; }, 'wait'],
      [k, 'and one that is behind and does not say so', w => { w.behind = 1; w.ignoresMinSlot = true; }, 'wait'],
      [k, 'the record is not one of this season', w => w.citizens.set(VILLAGE, new Uint8Array(384)), 'wait'],
    ]),
    ['village', 'the wallet\'s record is not there', w => { w.citizens.set(VILLAGE, null); }, 'wait'],
  ]) {
    const { world, press, counted, returned, onFile, startsAgain } = freeStart(t);
    await press(kind, 0);
    const one = counted();
    world.height += 151; change(world);
    await assert.rejects(press(kind, 1), answer === 'wait' ? wait : answer === 'draw' ? e => wait(e) && e.extra.retryIn === 60 : refused(KINDS.find(([k]) => k === kind)[2], 429), `${kind}: ${what}`);
    assert.deepEqual([world.sent.length, counted(), returned()], [1, one, {}], what);
    const record = newest(onFile().relayPending);
    assert.deepEqual([record.status, record.gaveBack, 'sponsored' in record], answer === 'wait' ? ['submitted', undefined, true] : ['finalized', false, false], what);
    assert.doesNotThrow(startsAgain);
    if (answer === 'wait') {   // looked at again later: then it is proven, and the place is there
      world.down.clear(); world.behind = world.late = 0; world.citizens.clear();
      if (kind === 'village') theirs({})(world);
      await press(kind, 1);
      assert.equal(world.sent.length, 2); assert.deepEqual(counted(), one);
    }
  }
  // asked at finalized, by a node at least as far as the block that ended the send's life
  const { world, press } = freeStart(t);
  await press('village', 0); world.height += 151; await press('village', 1);
  assert.deepEqual(world.reads, [['epoch', 'finalized'], ['account', VILLAGE, { commitment: 'finalized', minContextSlot: 1_152 }]]);
});

test('the free Join of an NFT resident is judged by the Citizen it makes, not by its owner\'s own', async t => {
  const nft = ADDRESSES.citizen(OTHER), owner = ADDRESSES.citizen(WALLET);   // (the resident's Citizen is another account than the owner's)
  // it is there: the place stays used, although the owner has no Citizen of their own
  const there = freeStart(t); await there.press('join', 0, { nft });
  there.world.height += 151; there.world.citizens.set(nft, citizenOf(OTHER));
  await assert.rejects(there.press('join', 1, { nft }), refused('SponsorWalletLimit', 429)); assert.equal(there.world.sent.length, 1);
  // it is not: the place is free again, although the owner has one
  const gone = freeStart(t); await gone.press('join', 0, { nft });
  gone.world.height += 151; gone.world.citizens.set(owner, citizenOf(WALLET));
  await gone.press('join', 1, { nft }); assert.equal(gone.world.sent.length, 2);
});

// ---- launch lane 3 (2026-12-27): the page's next press after such a send ---------------------------------------------------
// The page notes in the browser what the relay took for it (a Join, a request for a village, a village), and its next press asks
// what became of that one before it sends anything. Of a send that never reached the chain GET /f/tx/ says "unknown" for good: the
// browser asked at every press and never sent again, and a player without a wallet has no other. What runs here: the page's own
// lines from the note to the chosen place, with its own `track`, over the relay's own answers; then the relay's book and send.
const PAGE = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
const AT_THE_NOTE = PAGE.slice(PAGE.indexOf('    const saved = readHome();'), PAGE.indexOf('    let site = run.choice.selected;'));
const PLAYERS = ['Join', 'FileTicket', 'PlaceHome'].flatMap(name => [true, false].map(guest => ({ name, guest, what: `${name}, ${guest ? 'without' : 'with'} a wallet` })));

/** One player's page over the relay of `start` (freeStart). `via`: 'relay' as the page notes what the operator pays for; null: a send of another way. */
function pageOver(start, { name, guest, via = 'relay' }) {
  const { ctx, world, press } = start, kind = name === 'Join' ? 'join' : 'village', page = { note: null, asked: 0, answers: true, shows: false };
  const FS = { citizen: kind === 'village' ? {} : null, homeGrant: null, land: {} };
  const refresh = async () => { if (page.shows) Object.assign(FS, { citizen: {} }, name === 'PlaceHome' ? { homeGrant: {} } : name === 'FileTicket' ? { land: { stage: 'ticket' } } : {}); };
  const read = async sig => { page.asked++; return page.answers ? { ok: true, ...(await seasonRoutes['GET /f/tx/'](ctx, { url: new URL(`http://relay/f/tx/${sig}`) })).body } : { ok: false, code: 'network' }; };
  const use = { FS, againTexts: {}, io: {}, L: s => s.join(''), playLane: () => (via ? {} : null), mine: () => true, pending: () => {}, refresh, readHome: () => ({ pending: page.note }), saveHomePatch: p => { page.note = p.pending; },
    error: code => code, notShown: what => `no ${what} shown`, ticketShown: () => FS.land.stage === 'ticket', waitForOwn: async shown => { await refresh(); return !!shown(); }, tx: { track: sig => track(sig, { read, wait: async () => {} }) } };
  const atTheNote = new Function(...Object.keys(use), `return (async () => {${AT_THE_NOTE}\nreturn 'goes on'; })();`);
  /** A press → what stopped it at the note ('shown': the page shows what it had sent), or what the relay said to the wallet's signed bytes number `n`. */
  page.press = async n => {
    const end = await atTheNote(...Object.values(use));
    if (end !== 'goes on' || (kind === 'join' && FS.citizen)) return end === 'goes on' ? 'shown' : end ?? 'shown';
    try { await press(kind, n, { guest, ticket: name === 'FileTicket' }); } catch (e) { if (!(e instanceof RouteError)) throw e; return e.code; }
    page.note = { kind: name, signature: world.sent.at(-1), ...(via ? { via } : {}) };
    return 'sent';
  };
  /** Send number `i` lands and is final; `shows`: the page's own record has it. */
  page.lands = (i, shows) => { world.status.set(world.sent[i], FINAL); page.shows = shows; world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, { Join: {}, FileTicket: { TICKET_BELL: 12 }, PlaceHome: { HOLDINGS_N: 1, FLAGS: 1 | 8 } }[name])); };
  return page;
}

test('a Join, a request for a village or a village that never reached the chain: the page\'s next press leaves it to the relay, which sends one more once the first is lost for certain; paid once', async t => {
  for (const { what, ...player } of PLAYERS) {
    const start = freeStart(t), { world, counted } = start, page = pageOver(start, player);
    assert.equal(await page.press(0), 'sent', what); const one = counted();
    // it may still land: nothing is sent and nothing is counted, however often the player presses, and the page asks for it once (its 40 reads, a minute)
    for (let i = 0; i < 3; i++) assert.equal(await page.press(1), 'RelayPending', what);
    assert.deepEqual([world.sent.length, page.note, page.asked], [1, null, 40], what); assert.deepEqual(counted(), one, what);
    world.height += 151;
    assert.equal(await page.press(1), 'sent', what); assert.equal(page.note.signature, world.sent[1]); assert.deepEqual(counted(), one, `${what}: the lost one cost nothing`);
    page.lands(1, true);
    assert.equal(await page.press(2), 'shown', what); assert.equal(world.sent.length, 2, what); assert.deepEqual(counted(), one, what);
  }
});

test('the one the page no longer asks for lands after all, and the page\'s own record is late: nothing is sent and nothing is paid a second time', async t => {
  for (const { what, ...player } of PLAYERS) {
    const start = freeStart(t), { world, counted } = start, page = pageOver(start, player);
    await page.press(0); const one = counted(); assert.equal(await page.press(1), 'RelayPending', what);
    page.lands(0, false);
    for (const later of [0, 151]) { world.height += later; assert.match(await page.press(1), /^(SponsorWalletLimit|SponsorVillageUsed|RelayPending)$/, what); }
    assert.deepEqual([world.sent.length, counted()], [1, one], what);
  }
});

test('the page keeps its note while nobody answers for it, and the note of a send that is not in the relay\'s book for good', async t => {
  for (const { what, ...player } of PLAYERS) {
    const start = freeStart(t), { world } = start, page = pageOver(start, player);
    await page.press(0); const [sent] = world.sent; world.height += 151; page.answers = false;
    for (let i = 0; i < 2; i++) assert.equal(await page.press(1), 'PendingHome', what);
    assert.deepEqual([world.sent.length, page.note.signature], [1, sent], what);
    // the relay answers, its node does not: that is the relay's own "wait"
    page.answers = true; world.down.add('status'); assert.equal(await page.press(1), 'RelayPending', what); world.down.clear();
    assert.equal(await page.press(1), 'sent', what);
    const other = freeStart(t), own = pageOver(other, { ...player, via: null }); await own.press(0); other.world.height += 151;
    for (let i = 0; i < 2; i++) assert.equal(await own.press(1), 'PendingHome', what);
    assert.deepEqual([other.world.sent.length, own.note.signature], [1, other.world.sent[0]], what);
  }
});

// ---- launch lane 3 (2026-12-27): the same, for a send that the player's own wallet paid for -------------------------------
// Nothing but this browser's note keeps such a one from being paid for twice. So the note goes only when the gateway has PROVED that
// the send can no longer land: `expired`, said as it is of a march (devnet-play-act.mjs marchStatus). What runs here: the page's own
// lines at the note, its reader of the gateway's answers and its ledger of sent orders (flocalplay-act.mjs), over HTTP answers.
const LANE = act.devnetLane('7'), GATE = 'http://gateway', OWNER = { address: WALLET, programId: W1, seasonAddress: OTHER }, SCOPE = act.localActScope({ identity: OWNER, relay: GATE });
/** What the gateway can say of a send without having proved that it is over: [body, HTTP status], or null when nothing comes back. */
const NOT_PROVED = {
  'it is under way': s => [{ signature: s, status: 'pending', context_slot: 9 }],
  'it is in a block that may still go': s => [{ signature: s, status: 'processed', err: null, slot: 8, context_slot: 9 }],
  'nobody answers': () => null,
  'a server in between answers': () => ['<html>', 502],
  'the gateway has no answer from the chain': () => [{ code: 'LocalActRpcUnavailable' }, 503],
  'the gateway does not know this send': () => [{ code: 'LocalActUnknownSignature' }, 404],
  'another send is over': () => [{ signature: 'another', status: 'expired', context_slot: 9 }],
  'some send is over': () => [{ status: 'expired', context_slot: 9 }],
  'a refusal that has the word in it': s => [{ code: 'Expired', signature: s, status: 'expired' }, 429],
  'a list with the word in it': s => [[{ signature: s, status: 'expired' }]],
  'a list for a word': s => [{ signature: s, status: ['expired'] }],
  'a word the page does not know': s => [{ signature: s, status: 'dropped', context_slot: 9 }],
  'no JSON': () => ['expired'],
};
const over = s => [{ signature: s, status: 'expired', context_slot: 999 }];
/** The page's way to ask: its own POST, answered by `says(signature)`. */
const postTo = says => (origin, path, body) => act.postLocalAct(origin, path, body, { fetch: async (url, init) => {
  const { schema, signature } = JSON.parse(init.body); assert.deepEqual([url, schema], [`${GATE}/gw/f/devnet-play/act/status`, LANE.schemas.status]);
  const [value, status = 200] = says(signature) ?? assert.fail('nothing comes back');
  return new Response(typeof value === 'string' ? value : JSON.stringify(value), { status });
} });

/** The page of a player whose own wallet pays for `name`. `page.says`: the gateway's answer; `page.shows(FS)`: what the player's record has by now. */
function ownPage(name) {
  const page = { note: null, sent: [], ledger: act.createLocalActLedger(), scope: SCOPE, says: over, shows: () => {} }, FS = { citizen: name === 'Join' ? null : {}, homeGrant: null, land: {} };
  const use = { FS, againTexts: {}, io: {}, tx: {}, L: s => s.join(''), mine: () => true, pending: () => {}, refresh: async () => page.shows(FS), readHome: () => ({ pending: page.note }), saveHomePatch: p => { page.note = p.pending; },
    error: code => code, notShown: what => `no ${what} shown`, ticketShown: () => FS.land.stage === 'ticket', waitForOwn: async shown => shown(), localActLedger: page.ledger, localActScopeNow: () => page.scope,
    playLane: () => ({ lane: LANE, identity: OWNER, gate: () => ({ ok: true, relay: GATE }) }), localAct: { ...act, recheckLocalPending: (l, s, n, o) => act.recheckLocalPending(l, s, n, { ...o, post: postTo(x => page.says(x)) }) } };
  const atTheNote = new Function(...Object.keys(use), `return (async () => {${AT_THE_NOTE}\nreturn 'goes on'; })();`);
  /** A press → what stopped it at the note (undefined: it is shown, or not this page's any more), or 'sent': the wallet paid for one more. */
  page.press = async () => {
    const end = await atTheNote(...Object.values(use));
    if (end !== 'goes on' || (name === 'Join' && FS.citizen)) return end;   // (a Citizen: on to the place, no second Join)
    const signature = `${name} ${page.sent.length}`; page.sent.push(signature);
    act.settleLocalSend(page.ledger, { scope: SCOPE, key: name }, name, { signature }, { still: () => true, onSent: (r, at) => { page.note = { kind: name, signature: r.signature, scope: at.scope }; } });
    return 'sent';
  };
  page.held = () => page.ledger.list(SCOPE).map(e => e.signature);
  return page;
}

test('a Join, a request for a village or a village the player\'s own wallet paid for: whatever is said of it, nothing is paid for a second time until the gateway has proved that it can no longer land; then the next press sends one', async () => {
  for (const name of ['Join', 'FileTicket', 'PlaceHome']) {
    const page = ownPage(name); assert.equal(await page.press(), 'sent', name); const [first] = page.sent, note = page.note;
    for (const [what, says] of Object.entries(NOT_PROVED)) {
      page.says = says;
      for (let i = 0; i < 2; i++) assert.equal(await page.press(), 'PendingHome', `${name}: ${what}`);
      assert.deepEqual([page.sent, page.note, page.held()], [[first], note, [first]], `${name}: ${what}`);
    }
    // the word comes when the page is another wallet's already: it is not used
    page.says = s => { page.scope = 'another'; return over(s); };
    assert.equal(await page.press(), undefined, name); assert.deepEqual([page.sent, page.note, page.held()], [[first], note, [first]], name); page.scope = SCOPE;
    page.says = s => (s === first ? over(s) : NOT_PROVED['it is under way'](s));
    assert.equal(await page.press(), 'sent', name); assert.deepEqual([page.sent.length, page.note.signature, page.held()], [2, page.sent[1], [page.sent[1]]], name);
    for (let i = 0; i < 2; i++) assert.equal(await page.press(), 'PendingHome', `${name}: the second one is waited for as the first was`);
    assert.equal(page.sent.length, 2, name);
  }
});

test('one that landed after all is not sent again: what the player\'s record shows goes before the gateway\'s word', async () => {
  for (const [name, shows, end] of [['Join', FS => { FS.citizen = {}; }, 'goes on'], ['FileTicket', FS => { FS.land = { stage: 'ticket' }; }, undefined], ['PlaceHome', FS => { FS.homeGrant = {}; }, undefined]]) {
    const page = ownPage(name); await page.press(); page.shows = shows;
    assert.equal(await page.press(), end, name); assert.deepEqual([page.sent.length, page.held()], [1, []], name);
  }
});

test('any other order the wallet paid for is held while nothing is proved, and let go by the same one word: as a refusal, with its own reason', async () => {
  const held = () => { const ledger = act.createLocalActLedger(); ledger.hold(SCOPE, 'k', { name: 'Build', signature: 's' }); return ledger; };
  const ask = (ledger, says) => act.settleLocalAct(ledger, SCOPE, 'k', act.localActRead({ allowed: () => ({ ok: true, relay: GATE }), post: postTo(says), lane: LANE }));
  const follow = says => act.followLocalAct('s', { origin: GATE, still: () => true, post: postTo(says), lane: LANE, tries: 3, every: 0, wait: async () => {} });
  for (const [what, says] of Object.entries(NOT_PROVED)) {
    const ledger = held(); assert.deepEqual(await ask(ledger, says), { state: 'unconfirmed', signature: 's' }, what); assert.equal(ledger.held(SCOPE, 'k')?.signature, 's', what);
    assert.deepEqual(await follow(says), { state: 'unconfirmed' }, what);
  }
  const ledger = held(); assert.deepEqual(await ask(ledger, over), { state: 'failed', signature: 's', code: 'Expired' }); assert.equal(ledger.held(SCOPE, 'k'), null);
  assert.deepEqual(await follow(over), { state: 'failed', code: 'Expired' });
  // (the page follows a send for a minute, and the word can come within it)
  let n = 0; assert.deepEqual(await follow(s => (++n < 3 ? NOT_PROVED['it is under way'](s) : over(s))), { state: 'failed', code: 'Expired' });
});

/** A saved gateway from before the receipts: the first village of WALLET (and of its own key as the device) is counted, and its send is on record as `status`, `outcome`. */
const lostBefore = (extra = {}, state = {}) => {
  const record = openSend({ kind: 'PlaceHome', quotaKey: `citizen:${ADDRESSES.citizen(WALLET)}`, moved: '7152640', status: 'finalized', outcome: 'expired', ...extra });
  if (record.outcome === null) delete record.outcome;
  return { ...OTHERS(), sponsorVillageDone: { wallets: { [W1]: '2026-12-25', [WALLET]: '2026-12-22' }, guests: { [W1]: '2026-12-25', [WALLET]: '2026-12-22' } }, relayPending: { [`sig:${SIG}`]: record }, ...state };
};
const lands = (world, i) => { world.status.set(world.sent[i], FINAL); world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, { HOLDINGS_N: 1 })); };

test('a first village an older gateway lost is there again too, by the same proof, once; the day keeps its counts', async t => {
  for (const [what, extra] of [['closed as never landed', {}], ['not closed yet', { status: 'submitted', outcome: null }]]) {
    const { world, press, counted, onFile, startsAgain, lines } = freeStart(t, lostBefore(extra)), before = counted();
    assert.doesNotThrow(startsAgain);
    world.height = 9_000; world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET));
    await press('village', 0);
    assert.equal(world.sent.length, 1, what);
    assert.equal(lines.filter(l => l.includes(`${SIG} never landed`)).length, 1);
    assert.deepEqual([counted().L.count, counted().L.villages.count], [before.L.count + 1, before.L.villages.count + 1]);
    assert.deepEqual([onFile().relayPending[`sig:${SIG}`].gaveBack, onFile().relayPending[`sig:${SIG}`].outcome], [true, 'expired']);
    assert.doesNotThrow(startsAgain);
    lands(world, 0);
    await assert.rejects(press('village', 1), refused('SponsorVillageUsed', 429), 'one, and not a second one');
    // and after another restart
    const next = freeStart(t, onFile());
    next.world.height = 9_200; lands(next.world, 0); next.world.status.set(world.sent[0], FINAL);
    await assert.rejects(next.press('village', 2), refused('SponsorVillageUsed', 429));
    assert.equal(next.world.sent.length, 0);
  }
});

test('an old village stays used while nothing is proven and when the wallet has one; when another send of it may have landed it is not given back, and what the wallet holds decides', async t => {
  const other = { ['sig:' + '2'.repeat(87)]: openSend({ kind: 'PlaceHome', quotaKey: `citizen:${ADDRESSES.citizen(WALLET)}`, moved: '7152640', status: 'finalized', outcome: 'landed', signature: '2'.repeat(87) }) };
  for (const [what, change, answer, state] of [
    ['the wallet\'s record cannot be read', w => w.down.add('account'), refused('RelayPending', 503)],
    ['the wallet has a village', w => w.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, { HOLDINGS_N: 1 })), refused('SponsorVillageUsed', 429)],
    ['the wallet had one and lost it', w => w.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, { FLAGS: 1 | 4 | 32 })), refused('SponsorVillageUsed', 429)],
    ['the wallet\'s record is not there', w => w.citizens.set(ADDRESSES.citizen(WALLET), null), refused('RelayPending', 503)],
    ['it is another wallet\'s', w => w.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(W1)), null],
    ['another village of it went out', () => {}, null, other],
  ]) {
    const saved = lostBefore(); Object.assign(saved.relayPending, state ?? {});
    const { ctx, world, press, counted, store } = freeStart(t, saved), before = counted();
    world.height = 9_000; world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET)); change(world);
    if (answer) await assert.rejects(press('village', 0), answer, what); else assert.equal(await settleOpenSends(ctx, DAY_1), 1, what);
    assert.equal(world.sent.length, 0); assert.deepEqual(counted(), before, what);
    assert.equal(store.state.relayPending[`sig:${SIG}`].gaveBack, what.includes('record') ? undefined : false, what);
    if (!state) continue;
    await press('village', 0);   // (the wallet holds nothing: its second request, and the first one stays counted)
    assert.deepEqual([world.sent.length, store.state.sponsorVillageTries], [1, { wallets: { [WALLET]: 2 }, guests: { [WALLET]: 2 } }]);
  }
  // a village that no gift was counted for (an act, or a relay without the book) is not looked at
  for (const extra of [{ moved: '0' }, { gaveBack: false }]) {
    const { ctx, world, press, store } = freeStart(t, lostBefore(extra));
    world.height = 9_000; world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET));
    assert.equal(await settleOpenSends(ctx, DAY_1), 0); assert.deepEqual(world.reads, []);
    await press('village', 0); assert.deepEqual([world.sent.length, store.state.sponsorVillageTries.wallets], [1, { [WALLET]: 2 }], 'its own record decides, and what was counted stays counted');
  }
});

test('old villages are looked at without a press too, one a round; until then their record is not dropped', async t => {
  const { ctx, world, store, onFile, counted } = freeStart(t, lostBefore());
  world.height = 9_000; world.down.add('epoch');
  assert.equal(await settleOpenSends(ctx, DAY_1), 0);
  assert.equal(pruneClosed(store.state.relayPending, 10_000_000), 0, 'kept: its player is still owed one');
  world.down.clear(); world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET));
  assert.equal(await settleOpenSends(ctx, DAY_1 + SETTLE_EVERY_MS), 0, 'asked again after a while, not every round');
  assert.equal(await settleOpenSends(ctx, DAY_1 + SETTLE_ASK_AGAIN_MS), 1);
  assert.deepEqual(onFile().sponsorVillageDone, { wallets: { [W1]: '2026-12-25' }, guests: { [W1]: '2026-12-25' } });
  assert.deepEqual(counted().L.count, 9);
  assert.equal(await settleOpenSends(ctx, DAY_1 + 2 * SETTLE_ASK_AGAIN_MS), 0, 'once');
  assert.equal(pruneClosed(store.state.relayPending, 10_000_000), 1);
});

test('sends left to expire do not go round for ever: a network gets as many places a day back as it has; the first village itself is never lost by that', async t => {
  const saved = OTHERS(); saved.sponsorJoin.returns = { [TAG]: 5 };
  const { world, press, counted, returned, startsAgain } = freeStart(t, saved), before = counted(), next = () => { world.height += 151; };
  assert.doesNotThrow(startsAgain);
  await press('join', 0); next(); await press('join', 1); next();
  assert.deepEqual([returned(), counted().L.count], [{ [TAG]: 6 }, before.L.count + 1], 'the sixth came back');
  await assert.rejects(press('join', 2), refused('SponsorWalletLimit', 429), 'the seventh does not: the day keeps it');
  assert.equal(world.sent.length, 2); assert.deepEqual(counted().L.wallets[WALLET], 1);
  await press('village', 2); next(); await press('village', 3);
  assert.equal(world.sent.length, 4, 'the village is there again');
  assert.deepEqual([counted().L.count, counted().L.villages.count, returned()], [before.L.count + 3, before.L.villages.count + 2, { [TAG]: 6 }], 'and the day counts both of them');
  assert.doesNotThrow(startsAgain);
  world.now += DAY; next();
  assert.deepEqual(returned(), {}, 'a new day');
  await press('village', 4);
  assert.deepEqual([world.sent.length, returned()], [5, {}], '(what was sent yesterday is no place of today)');
});

test('a send at the operator\'s cost needs a blockhash this relay gave out, with time left to land; then nothing can be left to expire by choice', async t => {
  for (const [kind] of KINDS) {
    const { world, press, counted } = freeStart(t), before = counted(); world.height = 5_000;
    for (const age of [null, 150, 150 - LEAST_BLOCKS + 1]) await assert.rejects(press(kind, 0, { age }), refused('BlockhashExpired', 409), `${kind}, ${age}`);
    assert.equal(world.sent.length, 0); assert.deepEqual(counted(), before);
    await press(kind, 0, { age: 150 - LEAST_BLOCKS });
    assert.equal(world.sent.length, 1);
    await assert.rejects(press(kind, 0, { age: null }), refused('Duplicate', 409), 'a copy is still answered as one');
  }
  // the operator listener and localnet: as before
  const own = freeStart(t); await own.press('join', 0, { age: null, surface: 'operator' });
  const local = freeStart(t); local.ctx.cfg.cluster = 'localnet'; await local.press('join', 0, { age: null });
  assert.deepEqual([own.world.sent.length, local.world.sent.length], [1, 1]);
});

test('an RPC answer that comes when the record is long gone is still an answer', async t => {
  const { ctx, world, press, store } = freeStart(t);
  world.onSend = async () => { world.status.set(world.sent[0], FINAL); await settleOpenSends(ctx, DAY_1); assert.equal(pruneClosed(store.state.relayPending, 10_000_000), 1); };
  assert.equal((await press('join', 0)).ok, true);
  assert.deepEqual(store.state.relayPending, {});
});

// ---- launch lane 2, 2026-12-27: the one free first village is used when the wallet HAS a village, not when it asked for one ----
// Newcomers of one nation who ask in the same turn are drawn for their places. Who lost the draw held nothing, but the book had
// counted the request as the wallet's one village: every later press said "used", for good, in the player's first minutes. The
// same for a request that landed and failed. What counts now is the wallet's own record on the chain, and three requests in all.
const RENT = 7_152_640, FULL = RENT + 10_000 - 1_000, FEE = 10_000;   // (a request that pays the rent, and one that finds it paid)
/** What the program leaves in that record (citizen.rs FileTicket, SettleTicket): `by` paid the rent. */
const paidBy = by => ({ TICKET_ESCROW: BigInt(RENT), TICKET_FUNDER: pubkeyBytes(by) });
const OPEN_DRAW = { ...paidBy(W1), TICKET_BELL: 12 }, LOST_DRAW = paidBy(W1), PUSHED_OUT = {};   // (pushed out by a better one of the same draw: the rent went back to who had paid it)
/** The last request is final on the chain, ten minutes are over, and the wallet's record is `has`. */
const became = has => ({ world }) => { world.status.set(world.sent.at(-1), FINAL); world.height += 1_500; world.now += 600_000; world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, has)); };
const failedOnChain = ({ world }) => { world.status.set(world.sent.at(-1), { confirmationStatus: 'finalized', err: { InstructionError: [2, { Custom: 45 }] } }); };
const waits = secs => e => refused('RelayPending', 503)(e) && e.extra.retryIn === secs && e.headers['Retry-After'] === String(secs) && /nothing was sent/.test(e.message);
const usedUp = e => refused('SponsorVillageUsed', 429)(e) && e.extra.retryAt === undefined;
/** World 4's book, with room for three requests of one network. */
const newcomer = (t, saved = OTHERS(), caps = {}) => { const r = freeStart(t, saved, { sponsorJoinPerIp: 9, ...caps }); return { ...r, ask: (n, more) => r.press('village', n, { ticket: true, ...more }), home: (n, more) => r.press('village', n, more),
  tries: () => r.store.state.sponsorVillageTries, book: () => structuredClone([r.counted(), r.store.state.sponsorVillageTries]) }; };

test('who lost the draw asks again at the operator\'s cost, three requests in all; the rent is in the player\'s record already, so a further one costs the fee', async t => {
  const r = newcomer(t), before = r.counted();
  await r.ask(0);
  assert.equal(r.tries(), undefined, 'one request: the file is as every gateway writes it');
  for (const times of [2, 3]) {
    became(LOST_DRAW)(r);
    await r.ask(times - 1);
    const { L, done } = r.counted();
    assert.deepEqual([r.world.sent.length, L.count - before.L.count, L.villages.count - before.L.villages.count, L.lamports - before.L.lamports], [times, times, times, FULL + (times - 1) * FEE]);
    assert.deepEqual([done.wallets[WALLET], done.guests[WALLET], r.onFile().sponsorVillageTries], ['2026-12-25', '2026-12-25', { wallets: { [WALLET]: times }, guests: { [WALLET]: times } }]);
    assert.doesNotThrow(r.startsAgain);
  }
  became(LOST_DRAW)(r); r.world.reads.length = 0;
  for (const press of [r.ask, r.ask]) await assert.rejects(press(3), e => usedUp(e) && e.extra.tries === 3);
  assert.deepEqual([r.world.sent.length, r.world.reads], [3, []]);
  assert.ok(r.said.some(l => /request 2 of 3/.test(l)) && r.said.some(l => /request 3 of 3/.test(l)), r.said.join('\n'));
});

test('what the wallet\'s record says decides: nothing there, it may ask again; a draw to come, it waits; a village now or ever, its one free village is used', async t => {
  const HAD = [4, 8, 16, 32].map(flag => [`it had a village (mark ${flag})`, became({ FLAGS: 1 | flag }), usedUp, usedUp]);
  for (const [what, then, request, home] of [
    ['it lost the draw', became(LOST_DRAW), FEE, refused('UseFileTicket', 409)],
    ['it was pushed out', became(PUSHED_OUT), FULL, FULL],
    ['it failed on the chain', failedOnChain, FULL, FULL],
    ['a rent the player paid lies there', became(paidBy(OTHER)), FEE, FULL],
    ['its draw has not come', became(OPEN_DRAW), waits(60), waits(60)],
    ['it has the village', became({ HOLDINGS_N: 1, FLAGS: 1 | 8 }), usedUp, usedUp],
    ...HAD, ['it had a village, and the rent of a lost draw lies there', became({ ...LOST_DRAW, FLAGS: 1 | 4 | 32 }), usedUp, usedUp],
  ]) for (const [kind, answer] of [['ask', request], ['home', home]]) {
    const r = newcomer(t); r.ctx.pool.has = k => [PAYER, W1].includes(k);
    await r.ask(0); then(r);
    const [one, sent, lamports] = [r.book(), r.world.sent.length, r.counted().L.lamports];
    if (typeof answer === 'number') {
      await r[kind](1);
      assert.deepEqual([r.world.sent.length, r.counted().L.lamports - lamports, r.tries().wallets], [2, answer, { [WALLET]: 2 }], `${kind}: ${what}`);
    } else {
      await assert.rejects(r[kind](1), answer, `${kind}: ${what}`);
      assert.deepEqual([r.world.sent.length, r.book()], [sent, one], `${kind}: ${what}`);
    }
  }
  // (the rent of a request this file knows nothing of, as after a lost one: not paid a second time either, and nobody is asked)
  const r = newcomer(t); r.world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, LOST_DRAW));
  const none = r.book(); await assert.rejects(r.home(0), refused('UseFileTicket', 409)); assert.deepEqual([r.world.sent.length, r.world.reads, r.book()], [0, [], none]);
  await r.ask(0); assert.deepEqual([r.world.sent.length, r.tries()], [1, undefined]);
});

test('a read that fails, is late or says something else than the one before proves nothing: the player waits, however long it lasts; then the place is there', async t => {
  const AT = ADDRESSES.citizen(WALLET), final = (w, has) => { w.seen.set(AT, citizenOf(WALLET, LOST_DRAW)); w.citizens.set(AT, has); };   // (`seen`: what the relay saw at confirmed)
  for (const [what, spoil, clear = w => { w.down.clear(); w.behind = w.late = 0; w.ignoresMinSlot = false; w.seen.clear(); became(LOST_DRAW)({ world: w }); }] of [
    ['the account cannot be read', w => w.down.add('account')], ['the slot cannot be read', w => w.down.add('epoch')],
    ['the node that answers is a slot behind', w => { w.behind = 1; }], ['and one that does not say so', w => { w.behind = 1; w.ignoresMinSlot = true; }],
    ['the node is a transaction\'s life behind the others', w => { w.late = 150; }],
    ['the record is not there yet', w => final(w, null)], ['it is not one of this season', w => final(w, new Uint8Array(384))],
    ['the draw is settled, not final yet', w => final(w, citizenOf(WALLET, OPEN_DRAW))], ['it was pushed out, not final yet', w => final(w, citizenOf(WALLET, { HOLDINGS_N: 1, FLAGS: 1 | 8 }))],
  ]) {
    const r = newcomer(t); await r.ask(0); became(LOST_DRAW)(r); spoil(r.world);
    const one = r.book();
    for (let i = 0; i < 2 * UNREAD_TRIES; i++) { await assert.rejects(r.ask(1), waits(15), what); r.world.now += UNREAD_MS; }
    assert.deepEqual([r.world.sent.length, r.book()], [1, one], what);
    clear(r.world); await r.ask(1);
    assert.deepEqual([r.world.sent.length, r.tries().wallets], [2, { [WALLET]: 2 }], what);
  }
  // (the relay's first look was at an old record, from before the request: the rent that lies there for good is not paid a second time)
  const r = newcomer(t); await r.ask(0); became(LOST_DRAW)(r); r.world.seen.set(AT, citizenOf(WALLET));
  const one = r.book(); await assert.rejects(r.home(1), refused('UseFileTicket', 409));
  assert.deepEqual([r.world.sent.length, r.book()], [1, one]);
  // (past the last block the request could land in, with its record; without one, at least near the others)
  for (const [gone, late, passes] of [[false, 0, true], [false, 1, false], [true, 149, true], [true, 150, false]]) {
    const r = newcomer(t); await r.ask(0); const { height } = r.world; became(LOST_DRAW)(r); await settleOpenSends(r.ctx, DAY_1);
    if (gone) r.store.state.relayPending = {}; else r.world.height = height + 151;
    r.world.late = late; r.world.reads.length = 0;
    if (!passes) { await assert.rejects(r.ask(1), waits(15), `${gone}, ${late}`); continue; }
    await r.ask(1);
    assert.deepEqual([r.world.sent.length, r.world.reads], [2, [['epoch', 'finalized'], ['account', AT, { commitment: 'finalized', minContextSlot: r.world.height - late + 1_000 }]]]);
  }
});

test('two presses at once: one request goes, and the other hears "not decided yet", not "used"', async t => {
  for (const further of [false, true]) {
    const r = newcomer(t); if (further) { await r.ask(0); became(PUSHED_OUT)(r); }
    const got = await Promise.allSettled([r.ask(1), r.ask(2), r.home(3)]);
    assert.deepEqual(got.map(x => x.reason?.code ?? x.value.ok).sort(), ['RelayPending', 'RelayPending', true].sort());
    assert.ok(got.filter(x => x.reason).every(x => waits(15)(x.reason)));
    assert.equal(r.world.sent.length, further ? 2 : 1); assert.equal(r.tries()?.wallets[WALLET], further ? 2 : undefined);
  }
  // (one was read for so long that the other had gone all the way: what was read says nothing about that one)
  const r = newcomer(t); await r.ask(0); became(LOST_DRAW)(r);
  const { connection } = r.ctx, read = connection.getAccountInfoAndContext; let reads, answer; const reading = new Promise(f => { reads = f; }), slow = new Promise(f => { answer = f; });
  connection.getAccountInfoAndContext = async (...a) => { connection.getAccountInfoAndContext = read; const x = await read(...a); reads(); await slow; return x; };
  const first = r.ask(1); await reading; await r.ask(2);
  const one = r.book(); assert.deepEqual([r.world.sent.length, r.tries().wallets], [2, { [WALLET]: 2 }]);
  answer(); await assert.rejects(first, waits(15));
  assert.deepEqual([r.world.sent.length, r.book()], [2, one]);
});

test('a further request that never landed is taken back like the first; what the wallet had asked for before stays counted', async t => {
  for (const [has, cost] of [[LOST_DRAW, FEE], [PUSHED_OUT, FULL]]) {
    const r = newcomer(t); await r.ask(0); became(has)(r);
    const one = r.book();
    await r.ask(1); const two = r.book(); assert.equal(two[0].L.lamports - one[0].L.lamports, cost);
    r.world.height += 151; r.world.status.delete(r.world.sent[1]);
    await r.ask(2);
    assert.deepEqual([r.world.sent.length, r.book()], [3, two], 'counted once: the dropped one cost nothing');
    r.world.height += 151; assert.equal(await settleOpenSends(Object.assign(r.ctx, { relaySettle: { at: -Infinity, running: false, ask: new Map(r.world.sent.map(s => [s, 0])) } }), r.world.now), 1);
    assert.deepEqual([r.book()[0], r.tries()], [one[0], { wallets: {}, guests: {} }]); assert.doesNotThrow(r.startsAgain);
  }
  // it did land, whatever the node says: the rent it brought lies in the record
  const r = newcomer(t); await r.ask(0); became(PUSHED_OUT)(r); await r.ask(1);
  r.world.height += 151; r.world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, LOST_DRAW));
  await r.ask(2);
  assert.deepEqual([r.world.sent.length, r.tries().wallets], [3, { [WALLET]: 3 }]);
  assert.deepEqual(Object.values(r.onFile().relayPending).filter(a => a.signature === r.world.sent[1]).map(a => [a.outcome, a.gaveBack, 'sponsored' in a]), [['expired', false, false]]);
});

test('who has no request left hears "used" for a village at once too, not how to send another request; but first what became of the last one is looked at, for one that never landed leaves it', async t => {
  /** The wallet has sent all its `times` requests. It lost every draw but the last one's, which has not landed yet; the rent of the first lies in its record. */
  const sentAll = async (times, caps) => { const r = newcomer(t, OTHERS(), caps); for (let i = 0; i < times; i++) { if (i) became(LOST_DRAW)(r); await r.ask(i); } return r; };
  for (const [times, caps] of [[3, {}], [1, { sponsorVillageTries: 1 }]]) {
    // that one is lost too: used, whatever it asks for, and no node is asked for its record
    const r = await sentAll(times, caps); became(LOST_DRAW)(r); r.world.reads.length = 0;
    const all = r.book(); for (const press of [r.home, r.ask, r.home]) await assert.rejects(press(times), e => usedUp(e) && e.extra.tries === times, `after ${times}`);
    assert.deepEqual([r.world.sent.length, r.world.reads, r.book()], [times, [], all]);
    // that one is not decided yet: it waits for it, and is not sent away
    const open = await sentAll(times, caps), one = open.book();
    for (const press of [open.home, open.ask]) await assert.rejects(press(times), e => waits(15)(e) && e.extra.signature === open.world.sent.at(-1), `after ${times}, the last one open`);
    assert.deepEqual([open.world.sent.length, open.book()], [times, one]);
    // and that one never landed: it is no request, so there is one left. With the rent there the way to use it is said now, and it goes
    open.world.height += 151;
    if (times > 1) { await assert.rejects(open.home(times), refused('UseFileTicket', 409)); assert.deepEqual([open.world.sent.length, open.tries().wallets], [times, { [WALLET]: times - 1 }]); await open.ask(times); } else await open.home(times);
    assert.deepEqual([open.world.sent.length, open.book()], [times + 1, one], `after ${times}, the last one never landed`);
  }
});

test('a further request and its count are ONE write: whenever the gateway dies or the disk is full, no request is forgotten and none is counted that did not leave', async t => {
  const first = newcomer(t); await first.ask(0); became(LOST_DRAW)(first); await settleOpenSends(first.ctx, DAY_1);
  const start = first.onFile(), count = f => f.sponsorVillageTries?.wallets[WALLET] ?? 1, records = f => Object.keys(f.relayPending).length;
  const relay = () => { const r = newcomer(t, structuredClone(start)); became(LOST_DRAW)({ world: Object.assign(r.world, { sent: [...first.world.sent] }) }); return r; };
  const r = relay(), save = r.store.save, files = []; let atSend = 0;
  r.store.save = () => { save.call(r.store); files.push(r.onFile()); };
  r.world.onSend = () => { atSend = files.length; };
  await r.ask(1);
  assert.deepEqual([files.map(count), files.slice(0, atSend).filter(f => count(f) === 2).length], [files.map(records), 1], 'on file before the bytes leave, in one write with the record');
  for (const file of files.filter(f => count(f) === 2)) {   // (it died there: the next gateway knows of both)
    const next = newcomer(t, structuredClone(file)); next.world.sent.push(...r.world.sent); next.world.height = r.world.height; became(LOST_DRAW)(next); assert.doesNotThrow(next.startsAgain);
    await next.ask(2); assert.deepEqual(next.tries().wallets, { [WALLET]: 3 });
    became(LOST_DRAW)(next); await assert.rejects(next.ask(3), usedUp);
  }
  const full = relay(), before = structuredClone(full.store.state), write = full.store.save;
  full.store.save = () => { if (records(full.store.state) > records(before)) throw new Error('disk full'); write.call(full.store); };
  await assert.rejects(full.ask(1), refused('SponsorVillageBookUnavailable', 503));
  assert.deepEqual([full.world.sent.length, full.store.state.sponsorVillageTries, full.store.state.sponsorVillageDone], [1, undefined, before.sponsorVillageDone]);
  full.store.save = write; await full.ask(1); assert.deepEqual(full.tries().wallets, { [WALLET]: 2 });
});

/** Nobody can tell what became of a send: how, and how often who asks for it past its life hears "in a moment" first. */
const BLIND = [['the node\'s history starts later', w => { w.first = 9_999; }, 0], ['its status cannot be read, for long', w => { w.down.add('status'); }, UNREAD_TRIES - 1], ['nor the transaction', w => { w.down.add('transaction'); }, UNREAD_TRIES - 1]];
test('a request whose fate nobody can prove is no reason to wait for ever: past its life the wallet\'s own record decides, and the proof may still come', async t => {
  for (const [what, blind, later] of BLIND) { const asks = what.includes('status') ? 0 : later;   // (that one was asked for often enough while it could still land)
    const r = newcomer(t), notYet = async times => { for (let i = 0; i < times; i++) { await assert.rejects(r.ask(1), refused('RelayPending', 503), what); r.world.now += UNREAD_MS; } };
    await r.ask(0); blind(r.world);
    await notYet(2 * UNREAD_TRIES); assert.equal(r.world.sent.length, 1, `${what}: as long as it can still land`);
    r.world.height += 151; await notYet(asks);
    const { count } = r.store.state.sponsorJoin; r.store.state.sponsorJoin.count = 60; await assert.rejects(r.ask(1), refused('SponsorVillageDailyCount', 429), `${what}: a full day has its own answer`); r.store.state.sponsorJoin.count = count;
    r.world.now += DAY; await r.ask(1);
    assert.deepEqual([r.world.sent.length, r.tries().wallets, busyPayers(r.store.state.relayPending).size], [2, { [WALLET]: 2 }, 2], `${what}: and its payer still waits for the proof`);
    // the proof comes: that one never landed, and is taken back; the one of today stays
    const { L } = r.counted(); r.world.first = 1; r.world.down.clear();
    assert.equal(await settleOpenSends(Object.assign(r.ctx, { relaySettle: { at: -Infinity, running: false, ask: new Map(r.world.sent.map(s => [s, 0])) } }), r.world.now), 1);
    assert.deepEqual([r.tries(), r.counted().done.wallets[WALLET], r.counted().L], [{ wallets: {}, guests: {} }, '2026-12-26', L], what); assert.doesNotThrow(r.startsAgain);
  }
});

// (its third request may be there again, and "used" sends a player without SOL away for good)
test('nobody can tell what became of a wallet\'s last request, or of a device\'s one: who asks waits that day, and is not told "used"; once the node can tell, that decides', async t => {
  for (const [what, blind, asks] of BLIND) for (const [who, times, by, used] of [['wallet', 3, {}, usedUp], ['device', 1, { wallet: OTHER }, refused('SponsorVillageGuestUsed', 429)]]) for (const landed of [false, true]) {
    const r = newcomer(t), told = `${what}, the ${who}'s, ${landed ? 'landed' : 'lost'}`; for (let i = 0; i < times; i++) { if (i) became(LOST_DRAW)(r); await r.ask(i); }
    blind(r.world); r.world.height += 151;
    for (let i = 0; i < asks; i++) { await assert.rejects(r.ask(times, by), waits(15), told); r.world.now += UNREAD_MS; }
    const all = r.book(), wait = e => waits(SETTLE_ASK_AGAIN_MS / 1000)(e) && e.extra.signature === undefined;
    for (const press of [r.ask, r.home, r.ask]) await assert.rejects(press(times, by), wait, told);
    assert.deepEqual([r.world.sent.length, r.book()], [times, all], told);
    // on a full day too: it is not a place of tomorrow that is missing
    r.store.state.sponsorJoin.count = 60; await assert.rejects(r.ask(times, by), wait, told); r.store.state.sponsorJoin.count = all[0].L.count;
    // but not for ever: that would keep who has SOL from paying for a village, too
    r.world.now += DAY; for (const press of [r.ask, r.home]) await assert.rejects(press(times, by), used, told);
    // who has a village has used it, whatever became of that one
    if (who === 'wallet') { const at = ADDRESSES.citizen(WALLET), none = r.world.citizens.get(at); r.world.citizens.set(at, citizenOf(WALLET, HAS_ONE)); await assert.rejects(r.ask(times), used, told); r.world.citizens.set(at, none); }
    // the node can tell again
    const open = structuredClone(Object.values(r.store.state.relayPending).at(-1)), records = r.store.state.relayPending;
    r.world.first = 1; r.world.down.clear(); if (landed) became(LOST_DRAW)(r);
    if (landed) await assert.rejects(r.ask(times, by), used, told); else await r.ask(times, by);
    assert.equal(r.world.sent.length, times + !landed, told); assert.doesNotThrow(r.startsAgain, told);
    // (a free Join sent today that nobody can tell about is no such request)
    if (landed) { r.world.first = 9_999; records.join = { ...open, signature: 'join', sponsored: { ...open.sponsored, kind: 'join', day: r.counted().L.day } }; await assert.rejects(r.ask(times, by), used, told); }
  }
});

test('the day\'s limits hold for a further request too, and so does the device\'s; days later the wallet still has the rest of its three', async t => {
  const midnight = Date.parse('2026-12-25T15:00:00Z') / 1000, later = (code, at = midnight) => e => refused(code, 429)(e) && e.extra.retryAt === at;
  for (const [caps, code] of [[{ sponsorJoinDailyCount: 10 }, 'SponsorVillageDailyCount'], [{ sponsorJoinDailySol: (40_000_000 + FULL + 1_000) / 1e9 }, 'SponsorVillageDailySol'], [{ sponsorJoinPerIp: 2 }, 'SponsorVillageIpLimit']]) {
    const r = newcomer(t, OTHERS(), caps); await r.ask(0); became(LOST_DRAW)(r); if (code === 'SponsorVillageDailySol') r.store.state.sponsorJoin.lamports += 1_000;
    await assert.rejects(r.ask(1), later(code), code); assert.deepEqual([r.world.sent.length, r.tries()], [1, undefined]);
    r.world.now += DAY; r.world.height += 1_500; await r.ask(1);
    assert.deepEqual([r.counted().L.count, r.counted().done.wallets[WALLET], r.tries().wallets], [1, '2026-12-26', { [WALLET]: 2 }], code);
  }
  // another wallet of a device that asked: nobody can say what became of the device's request, so it stays used
  const r = newcomer(t); await r.ask(0); became(LOST_DRAW)(r);
  await assert.rejects(r.ask(1, { wallet: OTHER }), refused('SponsorVillageGuestUsed', 429)); await r.ask(1, { wallet: OTHER, guest: false });
  assert.deepEqual([r.world.sent.length, r.tries()], [2, undefined]);
  // and a device that has asked three times, with whatever wallets, does not ask a fourth time
  r.store.state.sponsorVillageTries = { wallets: {}, guests: { [WALLET]: 3 } };
  await assert.rejects(r.ask(2), refused('SponsorVillageGuestUsed', 429)); await r.ask(2, { guest: false }); assert.deepEqual(r.tries(), { wallets: { [WALLET]: 2 }, guests: { [WALLET]: 3 } });
});

test('--sponsor-village-tries 1: a request is the wallet\'s one village, as before; and an older gateway\'s file and one that went back to it are read', async t => {
  const once = newcomer(t, OTHERS(), { sponsorVillageTries: 1 }); await once.ask(0); became(LOST_DRAW)(once);
  await assert.rejects(once.ask(1), usedUp); assert.equal(once.world.sent.length, 1);
  // (it wrote one mark for a wallet, and nothing about a second request; what it keeps of ours goes on)
  const two = { wallets: { [WALLET]: 2 }, guests: {} };
  for (const [what, done, tries, then] of [['its own file', { [WALLET]: '2026-12-22' }, undefined, 2], ['a file it kept for us', { [WALLET]: '2026-12-22' }, two, 3], ['and in which it gave the last one back', {}, two, 3]]) {
    const saved = OTHERS(); Object.assign(saved.sponsorVillageDone.wallets, done); if (tries) saved.sponsorVillageTries = structuredClone(tries);
    const r = newcomer(t, saved); assert.doesNotThrow(r.startsAgain); r.world.height = 9_000; r.world.citizens.set(ADDRESSES.citizen(WALLET), citizenOf(WALLET, LOST_DRAW));
    await r.ask(0, { guest: false }); assert.deepEqual([r.world.sent.length, r.tries().wallets], [1, { [WALLET]: then }], what);
  }
});

// ---- launch lane 2: what the gateway keeps of an address -------------------------------------------------------------------
// It counts free starts, acts and the sends nobody can be named for by address, and must know an address again after a
// restart. What it writes down for that is not the address, nor anything it can be computed from by whoever has the file (a
// plain hash is no protection: there are 2^32 IPv4 addresses to try).
const V6 = '2001:db8:1:2::9', V6_BUCKET = '2001:db8:1:2::/64';
/** The plain hash an older gateway stored for a limit bucket on the day of these tests. */
const plainHash = (what, domain = 'wylls-sponsor-join-ip-v1') => createHash('sha256').update(`${domain}\0${'2026-12-25'}\0${what}`).digest('hex').slice(0, 16);
/** What would give `ip` away in a text: the address or a part of it, and every hash that needs no secret. */
const traces = ip => [ip.includes(IP) ? '203.0.' : '2001:db8', ...[IP, V6_BUCKET].map(b => plainHash(b)), ...[networkOf(ip), groupOf(ip)].flatMap(n => [n, `join ${n}`, `village ${n}`, `act ${n}`]).map(n => plainHash(n, 'wylls-sponsor-share-v1'))];
const noTrace = (text, ip, where) => { for (const trace of traces(ip)) assert.ok(!text.includes(trace), `${where}: ${trace} (${ip})`); };
/** The tags of addresses in a saved file. */
const tagsIn = ({ sponsorJoin: L, quota }) => [L.ips, L.villages?.ips, L.groups, L.returns, L.acts?.ips, L.acts?.groups].flatMap(o => Object.keys(o ?? {})).concat(Object.keys(quota).filter(k => k.startsWith('addr:')).map(k => k.slice(5)));

test('the saved file and the log hold no address and nothing it can be computed from, and no record or line has the tag of one beside an account', async t => {
  for (const ip of [IP, `::ffff:${IP}`, V6]) {
    const { ctx, store, press, settle, world, onFile, lines, said, startsAgain } = freeStart(t, {}, { sponsorFairShares: true, sponsorActs: true, sponsorActsPerWallet: 1 });
    await press('join', 0, { ip });
    await press('village', 1, { ip });
    await assert.rejects(press('join', 2, { ip }), refused('RelayPending', 503));   // (its wallet has had one: the book says so in its log)
    ctx.joinSponsor.reserveAct({ wallet: WALLET, ip, worstLamports: 10_000 }).commit();
    assert.throws(() => ctx.joinSponsor.reserveAct({ wallet: WALLET, ip, worstLamports: 10_000 }), refused('SponsorActWalletLimit', 429));
    for (const s of world.sent) world.status.set(s, FINAL);
    await settle(7, { ip });   // (nobody can be named for it: the address is charged)
    const file = readFileSync(store.file, 'utf8'), log = [...lines, ...said].join('\n'), saved = onFile();
    assert.match(log, /f\/join sponsor refused SponsorWalletLimit \(wallet /); assert.match(log, /f\/act sponsor refused SponsorActWalletLimit \(wallet /); assert.match(log, /f\/relay Harvest /);
    noTrace(file, ip, 'the file'); noTrace(log, ip, 'the log');
    const tags = tagsIn(saved);
    assert.ok(tags.length >= 8, 'it did count by address'); assert.equal(Object.keys(saved.relayPending).length, 3);
    for (const [where, text] of [['the sends', JSON.stringify(saved.relayPending)], ['the rooms', JSON.stringify(saved.sponsorJoin.rooms ?? {})], ['the log', log]]) for (const tag of tags) assert.ok(!text.includes(tag), `${where}: ${tag}`);
    assert.doesNotThrow(startsAgain);
  }
});

/** What an older gateway saved at 12:00 on the day of these tests: addresses as they are in its quota and its records, plain hashes in the operator's book. */
const [CLOSED, OPEN] = ['0', '1'].map(c => `msg:${c.repeat(64)}`);
const BEFORE = () => ({
  quota: { [`addr:${IP}`]: { day: 0, left: 7, lamports: 0 }, [`addr:${V6_BUCKET}`]: { day: 0, left: 1, lamports: 5 }, [`citizen:${PAYER}`]: { day: 0, left: 9, lamports: 0 } },
  relayPending: { [CLOSED]: openSend({ status: 'finalized', outcome: 'landed', quotaKey: `addr:${IP}`, lastValidBlockHeight: 1_000_000 }), [OPEN]: openSend({ feePayer: W1, quotaKey: `addr:${V6_BUCKET}` }) },
  sponsorJoin: { day: '2026-12-25', count: 5, lamports: 9_000, wallets: { [W1]: 1 }, ips: { [plainHash(IP)]: 3 }, guests: {}, villages: { count: 2, ips: { [plainHash(V6_BUCKET)]: 2 } }, acts: { count: 4, lamports: 40, wallets: { [W1]: 4 }, ips: { [plainHash(IP)]: 4 } } },
});
const noTraces = (text, where) => { noTrace(text, IP, where); noTrace(text, V6, where); };

test('an older gateway\'s file: its counts go on, and what it says about addresses is gone with the first save', async t => {
  const { store, press, settle, onFile, startsAgain } = freeStart(t, BEFORE());
  assert.doesNotThrow(startsAgain);
  await assert.rejects(press('join', 0), refused('SponsorIpLimit', 429), 'this network had its three today');
  await settle(1);
  noTraces(readFileSync(store.file, 'utf8'), 'the file'); const { quota, relayPending, sponsorJoin: L } = onFile();
  assert.deepEqual(Object.values(quota).map(q => q.left).sort(), [1, 6, 9], 'one of the seven is used');
  assert.deepEqual([L.ips, L.villages.ips, L.acts.ips].map(o => Object.values(o)), [[3], [2], [4]]);
  assert.deepEqual([relayPending[CLOSED].outcome, relayPending[OPEN].status], ['landed', 'submitted']);
  assert.doesNotThrow(startsAgain);
});

test('every minute, also when nobody plays: an older file is written anew at the start, and a day that is over leaves the file with its secret', async t => {
  const { ctx, store, onFile, startsAgain, world, press, settle } = freeStart(t, BEFORE(), { sponsorJoinPerIp: 9 }), minute = everyMinute(ctx), text = () => readFileSync(store.file, 'utf8');
  ctx.limiter.now = () => world.now;   // (from the start: never the machine's clock beside this fixed day)
  minute();
  noTraces(text(), 'the file'); assert.equal(tagsIn(onFile()).length, 5); assert.doesNotThrow(startsAgain);
  await press('join', 0); world.status.set(world.sent[0], FINAL); await settle(1); minute();
  const day = onFile(), kept = text(); minute(); assert.equal(text(), kept);
  world.now += DAY;
  ctx.joinSponsor.publicView();   // (a page asks: the new day has begun in memory, and nothing was written)
  assert.equal(text(), kept);
  const save = store.save; store.save = () => { throw new Error('disk full'); };
  assert.throws(minute, /disk full/); store.save = save; minute();
  const next = onFile();
  assert.deepEqual([tagsIn(next), next.quotaSecret, next.sponsorJoin.day, next.sponsorJoin.count], [[], undefined, '2026-12-26', 0]);
  for (const gone of [day.sponsorJoin.secret, day.quotaSecret.secret, ...tagsIn(day)]) assert.ok(!text().includes(gone));
  assert.deepEqual([Object.keys(next.relayPending).length, next.sponsorVillageDone, next.quota[`citizen:${PAYER}`]], [Object.keys(day.relayPending).length, day.sponsorVillageDone, day.quota[`citizen:${PAYER}`]]);
  assert.doesNotThrow(startsAgain);
  // ... and the day after, when not even a page asks
  world.now += DAY; minute(); assert.equal(onFile().sponsorJoin.day, '2026-12-27'); assert.ok(!text().includes(next.sponsorJoin.secret));
  // the request limits forget whoever has been quiet
  ctx.limiter.check('someone', { burst: 2, perSecond: 1 }); minute(); assert.equal(ctx.limiter.buckets.has('someone'), true);
  world.now += 2_000; minute(); assert.equal(ctx.limiter.buckets.size, 0);
});

// A gateway that is killed inside a write leaves the copy it was writing beside the file, with that day's secret and counts in
// it, and nothing ever took it away. (Found by the independent check.)
test('the start takes away the copies that a killed gateway left beside its state file, by their exact name, also on a full disk', async t => {
  const { ctx, store, onFile } = freeStart(t, BEFORE()), minute = everyMinute(ctx), dir = path.dirname(store.file), name = path.basename(store.file), save = store.save;
  const left = [`${name}.4242.0123456789abcdef.tmp`, `${name}.7.${'f'.repeat(16)}.tmp`];
  const stay = [name, `${name}.bak`, `agent-${name}.4242.0123456789abcdef.tmp`, `${name.replace('relay', 'other')}.4242.0123456789abcdef.tmp`, `${name}.4242.tmp`, `${name}.4242.0123456789abcdef.tmp.txt`, `${name}.x.0123456789abcdef.tmp`, 'notes.tmp', `${name}.9.0123456789abcdef.tmp`];
  for (const f of [...left, ...stay.slice(1, -1)]) writeFileSync(path.join(dir, f), 'x');
  mkdirSync(path.join(dir, stay.at(-1)));   // (no file: left alone, and no reason to stop)
  store.save = () => { throw new Error('disk full'); };
  assert.throws(minute, /disk full/); assert.deepEqual(readdirSync(dir).sort(), [...stay].sort());
  store.save = save; minute(); assert.deepEqual([readdirSync(dir).sort(), onFile().sponsorJoin.count], [[...stay].sort(), 5]);
  // (a store without a file, as tests and tools have it)
  assert.doesNotThrow(everyMinute({ ...ctx, store: { state: store.state, save() {} } }));
});

test('a gateway without the operator\'s book forgets what an earlier start counted by address, as it is put together', t => {
  const { store, onFile, startsAgain } = savedRelay(t, BEFORE());
  createFrontierContext({ cfg: loadFrontierConfig(PIN, {}), connection: {}, pool: { refresh: async () => {} }, store, log() {}, now: () => DAY_1 });
  store.save();
  noTraces(readFileSync(store.file, 'utf8'), 'the file'); assert.equal(tagsIn(onFile()).length, 2, 'the quota\'s two go on'); assert.equal(onFile().sponsorJoin.count, 5);
  assert.doesNotThrow(startsAgain);
});

test('a place that comes back after a restart: the day, the player and the device get it; the network\'s own count stays until midnight, for the file does not say whose it was', async t => {
  for (const [kind] of KINDS) {
    const stopped = freeStart(t), before = stopped.counted();
    await stopped.press(kind, 0);
    const { world, press, counted, returned } = freeStart(t, stopped.onFile()), ips = L => (kind === 'join' ? L.ips : L.villages.ips);
    world.height += 151; world.citizens.set(ADDRESSES.citizen(WALLET), kind === 'join' ? null : citizenOf(WALLET));
    world.down.add('epoch'); await assert.rejects(press(kind, 1), refused('RelayPending', 503)); world.down.clear(); world.now += UNREAD_MS;
    await press(kind, 1);
    const { L, done } = counted();
    assert.equal(world.sent.length, 1); assert.deepEqual([L.count, L.lamports, L.guests, L.wallets, done], (b => { const one = stopped.counted(); return [one.L.count, one.L.lamports, one.L.guests, one.L.wallets, one.done]; })());
    assert.deepEqual([ips(before.L), ips(L), returned()], [{ [TAG]: 1 }, { [TAG]: 3 }, {}], kind);
  }
});
