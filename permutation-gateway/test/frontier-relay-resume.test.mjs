// Restart preflight is exercised without HTTP, a wallet, or a generated key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStateStore } from '../src/config.mjs';
import { loadFrontierConfig, persistInitialRelayState, requireExistingRelayFiles, validateAgentDepositSends, validateRelayRecords } from '../src/frontier/config.mjs';
import { QUOTA, QuotaBook } from '../src/frontier/quota.mjs';
import { relayRoutes, settleOpenSends, sponsor, SETTLE_ASK_AFTER_MS, SETTLE_EVERY_MS } from '../src/frontier/routes/relay.mjs';
import { busyPayers, CLOSED_KEEP_BLOCKS, landingFloor, pruneClosed } from '../src/frontier/relay-attempts.mjs';
import { RouteError } from '../src/routes/errors.mjs';
import { PayerPool } from '../src/frontier/payers.mjs';
import { RateLimiter, ReplayCache } from '../src/guards.mjs';

function fixture(t, extra = []) {
  const dir = mkdtempSync(path.join(tmpdir(), 'relay-resume-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const args = ['--program', 'test-program', '--season', '7', '--state-file', path.join(dir, 'relay-state.json'),
    '--master-seed-file', path.join(dir, 'relay-master.seed'), '--invite-secret-file', path.join(dir, 'invite.secret'), ...extra];
  const cfg = loadFrontierConfig(args);
  const masterSeed = Buffer.alloc(32, 0x11);
  const inviteSecret = Buffer.alloc(32, 0x22);
  // Fixed test bytes, removed with the temporary directory; no keypair is generated.
  writeFileSync(cfg.masterSeedFile, `${masterSeed.toString('hex')}\n`);
  writeFileSync(cfg.inviteSecretFile, `${inviteSecret.toString('hex')}\n`);
  const store = createStateStore(cfg.stateFile);
  store.state = {};
  persistInitialRelayState(store, cfg, { masterSeed, inviteSecret });
  const resume = loadFrontierConfig([...args, '--require-existing-state']);
  return { cfg, resume, store, dir };
}

test('resume flag and first-run state are explicit; an unused relay still has a saved quota and invite book', t => {
  const { cfg, resume, store } = fixture(t);
  assert.equal(cfg.requireExistingState, false);
  assert.equal(resume.requireExistingState, true);
  assert.ok(existsSync(cfg.stateFile));
  assert.deepEqual(store.load().quota, {});
  assert.deepEqual(store.state.invitesUsed, {});
  assert.equal(store.state.runIdentity.programId, cfg.programId);
  assert.equal(store.state.runIdentity.seasonId, String(cfg.seasonId));
  assert.doesNotThrow(() => requireExistingRelayFiles(resume));
  store.state.quota['citizen:test'] = { day: 2, left: 3, lamports: 14 };
  store.state.invitesUsed['11'.repeat(12)] = 123;
  store.save();
  const reloaded = createStateStore(cfg.stateFile);
  reloaded.load();
  assert.equal(reloaded.state.quota['citizen:test'].left, 3);
  assert.equal(reloaded.state.invitesUsed['11'.repeat(12)], 123);
  assert.doesNotThrow(() => requireExistingRelayFiles(resume));
  assert.deepEqual(readdirSync(path.dirname(cfg.stateFile)).filter(name => name.endsWith('.tmp')), []);
  assert.equal(statSync(cfg.stateFile).mode & 0o777, 0o600);
});

test('resume rejects malformed budget, used-invite and faucet values while accepting valid records', t => {
  const { resume, store } = fixture(t, ['--prize-program', 'test-prize', '--prize-mint', 'test-mint']);
  const good = structuredClone(store.state);
  const signature = '1'.repeat(64); // fixed 64-byte test value
  good.quota['citizen:valid'] = { day: 2, left: 3, lamports: 14 };
  good.invitesUsed['ab'.repeat(12)] = 123;
  good.faucet['11111111111111111111111111111111'] = { status: 'pending', amount: '100000000', signature, at: 123 };
  good.claimPending['11111111111111111111111111111111'] = { status: 'pending', signature, at: 123 };
  good.relayPending['msg:' + 'ab'.repeat(32)] = { status: 'unknown', signature, lastValidBlockHeight: 123,
    kind: 'Harvest', quotaKey: 'citizen:valid', day: 2, moved: '1000' };
  assert.doesNotThrow(() => validateRelayRecords(good, { prize: true }));
  const bad = [
    s => { s.quota['citizen:valid'].left = -1; },
    s => { s.quota['citizen:valid'].left = Number.MAX_SAFE_INTEGER; },
    s => { s.quota['citizen:valid'].lamports = -2; },
    s => { s.quota['citizen:valid'].day = 1.5; },
    s => { s.invitesUsed['not-a-nonce'] = 123; },
    s => { s.invitesUsed['ab'.repeat(12)] = 'yesterday'; },
    s => { s.faucet['11111111111111111111111111111111'].amount = '-1'; },
    s => { s.faucet['11111111111111111111111111111111'].amount = '18446744073709551616'; },
    s => { s.faucet['11111111111111111111111111111111'].at = null; },
    s => { s.faucet['11111111111111111111111111111111'].status = 'cleared'; },
    s => { s.claimPending['11111111111111111111111111111111'].status = 'cleared'; },
    s => { s.relayPending['msg:' + 'ab'.repeat(32)].status = 'cleared'; },
    s => { s.relayPending['msg:' + 'ab'.repeat(32)].moved = '-1'; },
  ];
  for (const mutate of bad) {
    const state = structuredClone(good);
    mutate(state);
    writeFileSync(resume.stateFile, JSON.stringify(state));
    assert.throws(() => requireExistingRelayFiles(resume), /invalid; refusing resume/);
  }
});

// launch lane 2 (2026-12-25): whatever the relay itself writes must let the same gateway start again. The relay learned a
// third final outcome, `expired` (a dropped send, proven by fateOf: Q-RPB-2 (a)), and the loader did not, so ONE dropped
// send kept a restarted gateway down.
const SIG = '1'.repeat(64); // fixed 64-byte test value
const PAYER = '11111111111111111111111111111111';
const openSend = extra => ({ status: 'submitted', signature: SIG, lastValidBlockHeight: 150, feePayer: PAYER, slotFloor: 77,
  kind: 'Join', quotaKey: 'addr:203.0.113.9', day: 3, moved: '2600960', ...extra });

/** The relay's own path closes the open send of PAYER while it takes another transaction; stops before anything is signed. */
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
    const { resume, store } = fixture(t);
    store.state.relayPending[`sig:${SIG}`] = openSend();
    store.save();
    assert.doesNotThrow(() => requireExistingRelayFiles(resume), 'the open send itself never stopped a restart');
    await relayClosesOpenSend(store, { ...chain, getSignatureStatuses: async () => ({ value: [status] }) });
    const saved = JSON.parse(readFileSync(resume.stateFile, 'utf8')).relayPending[`sig:${SIG}`];
    assert.deepEqual([saved.status, saved.outcome], ['finalized', outcome], 'written by the relay itself');
    assert.doesNotThrow(() => requireExistingRelayFiles(resume), `restart with a send that ${outcome}`);
  }
});

test('restart: a send whose RPC answer came after another request had closed it stays open and does not stop a restart', async t => {
  // sponsor() writes `submitted` when its own RPC answer arrives; a slow answer finds the record already closed.
  for (const status of ['submitted', 'unknown']) {
    const { resume, store } = fixture(t);
    store.state.relayPending[`sig:${SIG}`] = openSend({ status, outcome: 'landed' });
    store.save();
    assert.doesNotThrow(() => requireExistingRelayFiles(resume), status);
    // …and it is open: the relay asks the chain again before it uses that payer
    let asked = 0;
    await relayClosesOpenSend(store, { getSignatureStatuses: async () => { asked++; return { value: [{ confirmationStatus: 'finalized', err: null }] }; } });
    assert.equal(asked, 1);
    assert.equal(store.state.relayPending[`sig:${SIG}`].status, 'finalized');
  }
});

test('restart: a state file from before the per-payer records loads (no feePayer, no slotFloor, open and closed sends together)', t => {
  const { resume, store } = fixture(t);
  const old = i => ({ signature: SIG, lastValidBlockHeight: 400_000_000 + i, kind: i % 2 ? 'PlaceHome' : 'Join', quotaKey: `citizen:${PAYER}`, day: 1, moved: i % 2 ? '7152640' : '2600960' });
  for (let i = 0; i < 11; i++) store.state.relayPending[`msg:${String(i).padStart(64, '0')}`] = { status: 'finalized', outcome: 'landed', ...old(i) };
  store.state.relayPending[`sig:${SIG}`] = { status: 'submitted', ...old(12) };
  store.state.quota[`citizen:${PAYER}`] = { day: 4, left: 60, lamports: 0 };
  store.state.sponsorJoin = { day: '2026-12-25', count: 0, lamports: 0, wallets: {}, ips: {}, guests: {}, villages: { count: 0, ips: {} },
    acts: { count: 84, lamports: 840_000, wallets: { [PAYER]: 84 }, ips: { '0123456789abcdef': 84 } } };
  store.state.sponsorVillageDone = { wallets: { [PAYER]: '2026-12-20' }, guests: {} };
  store.save();
  assert.doesNotThrow(() => requireExistingRelayFiles(resume));
});

test('restart: transactions given back over the game midnight leave a quota above the burst, and the gateway starts again', t => {
  const { resume, store } = fixture(t);
  const quota = new QuotaBook({ store }), key = 'addr:203.0.113.9', day = 9;
  store.state.quota[key] = { day, left: QUOTA.burst, lamports: 0 };
  for (let i = 0; i < 3; i++) quota.charge(key, { day });          // three being checked when the day ends
  quota.charge(key, { day: day + 1 });                                // the first one of the new day
  for (let i = 0; i < 3; i++) quota.refund(key, { day });          // the three are refused, each given back
  assert.ok(store.state.quota[key].left > QUOTA.burst, `${store.state.quota[key].left}`);
  store.save();
  assert.doesNotThrow(() => requireExistingRelayFiles(resume));
});

test('restart: a record no relay writes is still refused', t => {
  const { resume, store } = fixture(t);
  const refused = (what, mutate) => {
    const state = structuredClone(store.state);
    state.relayPending[`sig:${SIG}`] = openSend({ status: 'finalized', outcome: 'expired' });
    state.quota['addr:203.0.113.9'] = { day: 3, left: 5, lamports: 0 };
    mutate(state.relayPending[`sig:${SIG}`], state);
    writeFileSync(resume.stateFile, JSON.stringify(state));
    assert.throws(() => requireExistingRelayFiles(resume), /invalid; refusing resume/, what);
  };
  for (const outcome of ['pending', 'unknown', 'cleared', 'Expired', '', null, undefined, 1, ['expired']]) {
    refused(`finalized as ${JSON.stringify(outcome)}`, a => { a.outcome = outcome; });
    if (outcome !== undefined) refused(`open with ${JSON.stringify(outcome)}`, a => { a.status = 'submitted'; a.outcome = outcome; });
  }
  refused('an unknown status', a => { a.status = 'expired'; });
  refused('no signature', a => { delete a.signature; });
  refused('no lifetime', a => { a.lastValidBlockHeight = null; });
  refused('a quota nobody can hold', (a, s) => { s.quota['addr:203.0.113.9'].left = 2 * QUOTA.burst + 1; });
});

// ---- launch lane 2: open sends are settled together, closed records go, and a waiting payer is not handed out ------------
const sigOf = i => String.fromCharCode(65 + i).repeat(87);   // (told apart by the fakes only; nothing decodes them)
const FINAL = { confirmationStatus: 'finalized', err: null };
/** A pool of `n` stand-in payers P0… (addresses only: no key is derived). */
function standInPool(n, pick = 0) {
  const pool = Object.create(PayerPool.prototype);
  return Object.assign(pool, { keys: Array.from({ length: n }, (_, i) => ({ publicKey: { toBase58: () => `P${i}` } })), balances: Array(n).fill(null), minLamports: 0, randomIndex: k => Math.min(pick, k - 1) });
}

test('GET /f/relay passes over a payer whose last send is not final yet, and starts settling the open sends', async t => {
  const { store } = fixture(t);
  Object.assign(store.state.relayPending, { a: openSend({ feePayer: 'P0', signature: sigOf(0) }), b: openSend({ feePayer: 'P1', signature: sigOf(1), status: 'finalized', outcome: 'landed' }) });
  let asked = null;
  const ctx = { store, pool: standInPool(3), programId: 'p', blockhashes: { latest: async () => ({ blockhash: 'h', lastValidBlockHeight: 150 }) }, chain: { season: async () => { throw new RouteError(503, 'no season read here', 'WorldUnavailable'); } },
    connection: { getSignatureStatuses: async s => { asked = s; return { value: [FINAL] }; } }, quota: {}, log: () => {} };
  const get = async () => (await relayRoutes['GET /f/relay'](ctx, { url: new URL('http://x/f/relay') })).body.feePayer;
  assert.equal(await get(), 'P1', 'P0 waits; P1\'s send is final');
  await new Promise(r => setImmediate(r));
  assert.deepEqual(asked, [sigOf(0)]); assert.equal(store.state.relayPending.a.outcome, 'landed');
  assert.equal(await get(), 'P0', 'settled without a player having met it');
  // every payer waiting, or none funded: a payer is still named
  const busy = new Set(['P0', 'P1', 'P2']);
  assert.ok(standInPool(3).draw({ avoid: busy }));
  const poor = standInPool(3); poor.minLamports = 5; poor.balances = [9, 1, 9];
  assert.equal(poor.draw({ avoid: new Set(['P0']) }).publicKey.toBase58(), 'P2', 'a payer below the floor is not used instead');
  assert.equal(poor.draw({ avoid: busy }).publicKey.toBase58(), 'P0');
});

test('settling: one status read closes what is final; a send the chain does not know is closed on proof only; a failed save changes nothing', async t => {
  const { store, resume } = fixture(t);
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
  keys.forEach(k => { p[k].signature = SIG; }); store.save();
  assert.doesNotThrow(() => requireExistingRelayFiles(resume), 'what it wrote loads again');
});

test('a record without a slot (an old one, or its read failed) can still be proven dropped, from its lifetime; never from less history', async t => {
  assert.deepEqual([landingFloor({ slotFloor: 77, lastValidBlockHeight: 9_000 }), landingFloor({ slotFloor: null, lastValidBlockHeight: 9_000 }), landingFloor({ lastValidBlockHeight: 100 }), landingFloor({})], [77, 8_700, 0, null]);
  for (const [first, closes] of [[8_700, true], [8_701, false]]) {
    const { store } = fixture(t);
    const old = openSend({ lastValidBlockHeight: 9_000 }); delete old.feePayer; delete old.slotFloor;
    store.state.relayPending[`sig:${SIG}`] = old;
    const node = { getSignatureStatuses: async () => ({ value: [null] }), getBlockHeight: async () => 9_001, getTransaction: async () => null, getFirstAvailableBlock: async () => first };
    if (closes) { await relayClosesOpenSend(store, node); assert.equal(old.outcome, 'expired'); }
    else await assert.rejects(relayClosesOpenSend(store, node), /no finalized outcome/);
  }
});

test('closed records go a day after their transaction could last land; an open one never does', () => {
  const rec = (h, extra = {}) => openSend({ status: 'finalized', outcome: 'landed', lastValidBlockHeight: h, ...extra });
  const now = 10_000_000, edge = now - CLOSED_KEEP_BLOCKS, make = () => ({ old: rec(edge - 1), edge: rec(edge), fresh: rec(now), open: openSend({ lastValidBlockHeight: 1 }), odd: rec(undefined) });
  const p = make();
  assert.equal(pruneClosed(p, now + 150), 1); assert.deepEqual(Object.keys(p), ['edge', 'fresh', 'open', 'odd']);
  for (const bad of [undefined, null, NaN, 'x']) { const q = make(); assert.equal(pruneClosed(q, bad), 0); assert.equal(Object.keys(q).length, 5); }
});

test('agent resume refuses a missing or malformed signed-deposit journal', () => {
  const signature = '1'.repeat(64); // fixed test bytes, not a generated key
  const good = { agents: { agent1: {} }, deposits: {}, ownerNonces: {}, depositSends: { [signature]: {
    agentId: 'agent1', signature, ownerSignature: signature, amount: '123', lastValidBlockHeight: 150,
    slotFloor: 9, state: 'pending', at: 123,
  } } };
  assert.doesNotThrow(() => validateAgentDepositSends(good));
  assert.throws(() => validateAgentDepositSends({ agents: good.agents }), /signed-deposit records/);
  for (const mutate of [
    s => { s.depositSends[signature].signature = 'wrong'; },
    s => { s.depositSends[signature].ownerSignature = 'wrong'; },
    s => { s.depositSends[signature].amount = '-1'; },
    s => { s.depositSends[signature].agentId = 'missing'; },
    s => { s.depositSends[signature].state = 'cleared'; },
    s => { s.depositSends[signature].lastValidBlockHeight = -1; },
  ]) {
    const state = structuredClone(good);
    mutate(state);
    assert.throws(() => validateAgentDepositSends(state), /signed-deposit record/);
  }
});

test('resume rejects a missing, malformed, or wrong-run relay state without creating a replacement', t => {
  const { resume, store } = fixture(t);
  writeFileSync(resume.stateFile, 'not json');
  assert.throws(() => requireExistingRelayFiles(resume), SyntaxError);
  writeFileSync(resume.stateFile, JSON.stringify({ quota: {}, invitesUsed: {} }));
  assert.throws(() => requireExistingRelayFiles(resume), /identity/);
  const good = store.state;
  for (const [field, value] of [['quota', []], ['invitesUsed', null]]) {
    writeFileSync(resume.stateFile, JSON.stringify({ ...good, [field]: value }));
    assert.throws(() => requireExistingRelayFiles(resume), /records/);
  }
  writeFileSync(resume.stateFile, JSON.stringify({ ...good, runIdentity: { ...good.runIdentity, seasonId: '8' } }));
  assert.throws(() => requireExistingRelayFiles(resume), /identity/);
  rmSync(resume.stateFile);
  assert.throws(() => requireExistingRelayFiles(resume), /missing/);
  assert.equal(existsSync(resume.stateFile), false);
});

test('resume rejects a changed or missing payer seed and a missing join-gate key', t => {
  const { resume } = fixture(t);
  writeFileSync(resume.masterSeedFile, `${'33'.repeat(32)}\n`);
  assert.throws(() => requireExistingRelayFiles(resume), /secrets disagree/);
  rmSync(resume.masterSeedFile);
  assert.throws(() => requireExistingRelayFiles(resume), /does not exist/);
  assert.equal(existsSync(resume.masterSeedFile), false);
  const gateCfg = { ...resume, gateKeyFile: path.join(path.dirname(resume.stateFile), 'missing-gate.json') };
  writeFileSync(resume.masterSeedFile, `${'11'.repeat(32)}\n`);
  assert.throws(() => requireExistingRelayFiles(gateCfg), /join gate key is missing/);
  assert.equal(existsSync(gateCfg.gateKeyFile), false);
  writeFileSync(gateCfg.gateKeyFile, '[1]');
  assert.throws(() => requireExistingRelayFiles(gateCfg), /join gate key is invalid/);
});

test('a prize relay saves empty faucet history; resume rejects its loss and missing agent wallet state', t => {
  const { resume } = fixture(t, ['--prize-program', 'test-prize', '--prize-mint', 'test-mint']);
  const state = JSON.parse(readFileSync(resume.stateFile, 'utf8'));
  assert.deepEqual(state.faucet, {});
  assert.doesNotThrow(() => requireExistingRelayFiles(resume));
  delete state.faucet;
  writeFileSync(resume.stateFile, JSON.stringify(state));
  assert.throws(() => requireExistingRelayFiles(resume), /faucet records/);
  state.faucet = {};
  writeFileSync(resume.stateFile, JSON.stringify(state));
  const agentCfg = { ...resume, agentWallet: true, agentStateFile: path.join(path.dirname(resume.stateFile), 'agent-wallet.json') };
  assert.throws(() => requireExistingRelayFiles(agentCfg), /agent wallet state is missing/);
  assert.equal(existsSync(agentCfg.agentStateFile), false);
});

test('normal startup refuses old relay and agent journals before a listener or replacement key is created', async t => {
  const { cfg, store, dir } = fixture(t);
  const { startFrontierRelay, startAgentWallet } = await import('../src/frontier/server.mjs');
  const oldRelay = structuredClone(store.state);
  delete oldRelay.relayPending;
  writeFileSync(cfg.stateFile, JSON.stringify(oldRelay));
  await assert.rejects(startFrontierRelay(cfg, { connection: {} }), /records are invalid; refusing resume/);
  assert.equal(readFileSync(cfg.stateFile, 'utf8'), JSON.stringify(oldRelay));

  const agentStateFile = path.join(dir, 'agent-wallet.json');
  const agentCfg = { ...cfg, agentWallet: true, agentStateFile, agentCustodyKeyFile: path.join(dir, 'missing-custody.key') };
  writeFileSync(agentStateFile, JSON.stringify({ runIdentity: {
    programId: cfg.programId, seasonId: String(cfg.seasonId), prizeProgram: null, prizeMint: null,
  }, agentWallet: { agents: {}, deposits: {}, ownerNonces: {} } }));
  assert.throws(() => startAgentWallet(agentCfg, {}, { connection: {}, pool: {} }), /signed-deposit records are invalid; refusing resume/);
  assert.equal(existsSync(agentCfg.agentCustodyKeyFile), false);
  assert.equal(existsSync(`${agentStateFile}.lock`), false);
});
