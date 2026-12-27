// devnet-relay-loaded-limit (2026-12-20, WYL-39): the relayed shapes' SetLoadedAccountsDataSizeLimit on devnet.
//
// THIS FILE MAKES NO KEY and runs under the no-key guard:
//   node --import ./screens/codex/no-key-node.mjs --test ./test/frontier-devnet-relay-loaded-limit.test.mjs
// Messages are built and read back only; nothing is signed, sent or started.
//
// Why: World 4's three AI residents' POST /f/join failed simulation with MaxLoadedAccountsDataSizeExceeded (2026-12-20
// 17:38 JST). World 4's programdata is 3,498,029 B, World 3's 4,309,037 B; the release table's L(Join) at profile 3 is
// 1,835,008 — below the program alone. On devnet the page (fplay buildShape / fchainio messageProblems), the ⑬ residents
// (they build through fplay) and the gateway (routes/relay.mjs parseAndClassify → sdk classify) now all use LOADED_MAX
// (64 MiB, relayLoadedLimit('devnet')); every other cluster and the default classify() keep L(kind), exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountsFor, buildShape } from '../../permutation-server/web/frontier/fplay.mjs';
import * as io from '../../permutation-server/web/frontier/fchainio.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { parseMessage, parseTransaction, wireTransaction } from '../../permutation-server/web/sdk/solana-tx.mjs';
import * as WebBudgets from '../../permutation-server/web/sdk/frontier/budgets.mjs';
import { classify as webClassify } from '../../permutation-server/web/sdk/frontier/shapes.mjs';
import { budgetOf, LOADED_MAX, parseComputeBudgetIx, relayLoadedLimit } from '../client/src/frontier/budgets.mjs';
import { classify } from '../client/src/frontier/shapes.mjs';
import { rulesetFor } from '../client/src/frontier/profile.mjs';
import { decode } from '../client/src/base58.mjs';
import { parseAndClassify } from '../src/frontier/routes/relay.mjs';
import { allowanceFor, feeOf } from '../src/frontier/shapes.mjs';

const PROGRAM = 'GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr';
const SEASON_ID = '4';
const A = seasonAddresses(PROGRAM, SEASON_ID);
const PROFILE = 3;
// Throwaway public keys only (no secret exists for them).
const WALLET = 'BbPGAbHDvV5U43zQ5E8FmSnEzZ7r2vwWAZWTNAPTTSUT';
const SESSION = '9pu2gytR3GdZASNQgmVHao5yWsC8v4RVqUZNNCx1VV6A';
const FEE = '9dNDa8aDntP4NcNCn7x7nRPB3UF8vJMVs7Cvuo1rwG8f';
const BLOCKHASH = 'Fqn5ZhFxG2qqm27oiyzaPbeFX8PkR5egY74dQyTJb7mC';
const HOME = { p: 2, q: 0, site: 3 };
const RIM = [{ p: 68, q: 60, site: 1 }];
const WORLD4_PROGRAMDATA = 3_498_029, WORLD3_PROGRAMDATA = 4_309_037;

const ORDERS = {
  Join: { accounts: accountsFor('Join', { addresses: A, wallet: WALLET, faction: 2, profile: PROFILE }),
    fields: { faction: 2, session: Uint8Array.from(decode(SESSION)), session_expiry: 1_802_000_000n } },
  PlaceHome: { accounts: accountsFor('PlaceHome', { addresses: A, wallet: WALLET, actor: WALLET, holding: HOME, faction: 2, profile: PROFILE }),
    fields: { ...HOME } },
  FileTicket: { accounts: accountsFor('FileTicket', { addresses: A, wallet: WALLET, actor: WALLET, sites: RIM, profile: PROFILE }),
    fields: { sites: RIM } },
};
const build = (name, loadedLimit) => buildShape({ programId: PROGRAM, name, ...ORDERS[name], feePayer: FEE, blockhash: BLOCKHASH, profile: PROFILE,
  ...(loadedLimit === undefined ? {} : { loadedLimit }) });
const loadedOf = message => parseMessage(message).instructions.map(parseComputeBudgetIx).find(b => b?.kind === 'loaded').value;
const txOf = message => parseTransaction(wireTransaction(message));
const ctxFor = cluster => ({ programId: PROGRAM, cfg: { cluster }, chain: { season: async () => ({ RULESET_HASH: rulesetFor(PROFILE) }) } });
const bodyOf = message => ({ tx: Buffer.from(wireTransaction(message)).toString('base64') });

test('LL1 one constant, one rule: LOADED_MAX = 64 MiB on devnet only; the web SDK copy says the same', () => {
  assert.equal(LOADED_MAX, 67_108_864);
  assert.equal(relayLoadedLimit('devnet'), LOADED_MAX);
  for (const c of ['localnet', 'mainnet-beta', 'testnet', undefined, null, '']) assert.equal(relayLoadedLimit(c), null, String(c));
  assert.equal(WebBudgets.LOADED_MAX, LOADED_MAX);
  assert.equal(WebBudgets.relayLoadedLimit('devnet'), LOADED_MAX);
  assert.equal(WebBudgets.relayLoadedLimit('localnet'), null);
  // The release table is below either devnet program alone (the observed failure); 64 MiB is not.
  for (const name of Object.keys(ORDERS)) {
    const L = budgetOf(name, PROFILE).loadedLimit;
    assert.ok(L < WORLD4_PROGRAMDATA && L < WORLD3_PROGRAMDATA, `${name}: L = ${L}`);
    assert.ok(LOADED_MAX > WORLD3_PROGRAMDATA);
  }
  assert.equal(budgetOf('Join', PROFILE).loadedLimit, 1_835_008);
});

test('LL2 default/release: buildShape and classify keep L(kind) exactly (Join profile 3 = 1,835,008); 64 MiB is refused there', () => {
  for (const name of Object.keys(ORDERS)) {
    const L = budgetOf(name, PROFILE).loadedLimit;
    const rel = build(name);
    assert.equal(loadedOf(rel.message), L, name);
    assert.equal(rel.budget.loadedLimit, L);
    assert.deepEqual(Buffer.from(build(name, null).message), Buffer.from(rel.message), `${name}: loadedLimit null = the release bytes`);
    const ok = classify(txOf(rel.message), { programId: PROGRAM, profile: PROFILE });
    assert.equal(ok.ok, true, `${name}: ${ok.problem}`); assert.equal(ok.name, name);
    const big = classify(txOf(build(name, LOADED_MAX).message), { programId: PROGRAM, profile: PROFILE });
    assert.equal(big.ok, false, name); assert.equal(big.code, 'RelayRejected');
    assert.match(big.problem, new RegExp(`SetLoadedAccountsDataSizeLimit must be L\\(${name}\\) = ${L}`));
  }
});

test('LL3 devnet: buildShape carries 64 MiB for Join / PlaceHome / FileTicket and only those 4 bytes differ from the release message', () => {
  for (const name of Object.keys(ORDERS)) {
    const dev = build(name, relayLoadedLimit('devnet')), rel = build(name);
    assert.equal(loadedOf(dev.message), LOADED_MAX, name);
    assert.equal(dev.budget.loadedLimit, LOADED_MAX);
    assert.equal(dev.budget.cuLimit, budgetOf(name, PROFILE).cuLimit, `${name}: the CU limit stays the table's`);
    assert.equal(dev.message.length, rel.message.length);
    const differ = [...dev.message].filter((x, i) => x !== rel.message[i]).length;
    assert.ok(differ >= 1 && differ <= 4, `${name}: ${differ} bytes differ`);
    assert.deepEqual(Buffer.from(dev.expected.data), Buffer.from(rel.expected.data));
  }
});

test('LL4 devnet: sdk classify (both copies) accepts exactly 64 MiB and refuses L(kind) and any other value', () => {
  for (const name of Object.keys(ORDERS)) {
    for (const cls of [classify, webClassify]) {
      const ok = cls(txOf(build(name, LOADED_MAX).message), { programId: PROGRAM, profile: PROFILE, loadedLimit: LOADED_MAX });
      assert.equal(ok.ok, true, `${name}: ${ok.problem}`); assert.equal(ok.name, name); assert.equal(ok.budget.loadedLimit, LOADED_MAX);
      for (const wrong of [budgetOf(name, PROFILE).loadedLimit, LOADED_MAX - 1, 32 * 1024 * 1024]) {
        const r = cls(txOf(build(name, wrong).message), { programId: PROGRAM, profile: PROFILE, loadedLimit: LOADED_MAX });
        assert.equal(r.ok, false, `${name} at ${wrong}`); assert.equal(r.code, 'RelayRejected');
        assert.match(r.problem, new RegExp(`SetLoadedAccountsDataSizeLimit must be L\\(${name}\\) = 67108864`));
      }
    }
  }
});

test('LL5 gateway parseAndClassify: devnet accepts 64 MiB and refuses L(kind); localnet and mainnet-beta keep L(kind)', async () => {
  for (const name of Object.keys(ORDERS)) {
    const dev = bodyOf(build(name, LOADED_MAX).message), rel = bodyOf(build(name).message);
    const { shape } = await parseAndClassify(ctxFor('devnet'), dev);
    assert.equal(shape.ok, true); assert.equal(shape.name, name);
    await assert.rejects(parseAndClassify(ctxFor('devnet'), rel), e => e.code === 'RelayRejected' && new RegExp(`L\\(${name}\\) = 67108864`).test(e.message), name);
    for (const cluster of ['localnet', 'mainnet-beta']) {
      const r = await parseAndClassify(ctxFor(cluster), rel);
      assert.equal(r.shape.name, name, `${cluster} ${name}`);
      await assert.rejects(parseAndClassify(ctxFor(cluster), dev), e => e.code === 'RelayRejected' && new RegExp(`must be L\\(${name}\\) = ${budgetOf(name, PROFILE).loadedLimit}`).test(e.message), `${cluster} ${name}`);
    }
  }
  // A ctx without cfg (some test harnesses) is the default: strict L(kind).
  const { shape } = await parseAndClassify({ ...ctxFor('devnet'), cfg: undefined }, bodyOf(build('Join').message));
  assert.equal(shape.name, 'Join');
});

test('LL6 the page: messageProblems on a devnet pin wants 64 MiB, on a localnet pin L(kind) (the same value buildShape put in)', () => {
  const check = (name, cluster, loadedLimit) => {
    io.setPin({ programId: PROGRAM, cluster, seasonId: SEASON_ID, rulesetHash: rulesetFor(PROFILE) });
    const built = build(name, loadedLimit);
    return io.messageProblems(built.message, { feePayer: FEE, blockhash: BLOCKHASH, tag: built.expected.data[0], signers: [WALLET],
      cuLimit: built.budget.cuLimit, loadedLimit: built.budget.loadedLimit, expected: built.expected });
  };
  for (const name of Object.keys(ORDERS)) {
    assert.deepEqual(check(name, 'devnet', relayLoadedLimit('devnet')), [], `${name} devnet`);
    assert.deepEqual(check(name, 'localnet', relayLoadedLimit('localnet')), [], `${name} localnet`);
    // A devnet pin with the release value: the classify step refuses it (the page never sends what the relay refuses).
    const bad = check(name, 'devnet', null);
    assert.ok(bad.some(p => new RegExp(`not a relay shape: SetLoadedAccountsDataSizeLimit must be L\\(${name}\\) = 67108864`).test(p)), `${name}: ${bad}`);
    const bad2 = check(name, 'localnet', LOADED_MAX);
    assert.ok(bad2.some(p => new RegExp(`not a relay shape: SetLoadedAccountsDataSizeLimit must be L\\(${name}\\) = ${budgetOf(name, PROFILE).loadedLimit}`).test(p)), `${name}: ${bad2}`);
  }
  // The explicit check too: a message whose loaded limit is not the one asked for.
  io.setPin({ programId: PROGRAM, cluster: 'devnet', seasonId: SEASON_ID, rulesetHash: rulesetFor(PROFILE) });
  const built = build('Join', 1_835_008);
  const p = io.messageProblems(built.message, { feePayer: FEE, blockhash: BLOCKHASH, tag: built.expected.data[0], signers: [WALLET],
    cuLimit: built.budget.cuLimit, loadedLimit: LOADED_MAX, expected: built.expected });
  assert.ok(p.includes('loaded-data limit differs from L(kind)'), String(p));
});

// (launch-lane3, 2026-12-27: the page's own first village request names up to three places of one Province, home.mjs requestSites)
test('LL7 a village request with three places of one Province is to the relay what one with a single place is: its accounts, its fee, the one village\'s rent', async () => {
  const seen = [];
  for (const sites of [RIM, [{ ...RIM[0] }, { ...RIM[0], site: 4 }, { ...RIM[0], site: 9 }]]) {
    const accounts = accountsFor('FileTicket', { addresses: A, wallet: WALLET, actor: WALLET, sites, profile: PROFILE });
    const { message } = buildShape({ programId: PROGRAM, name: 'FileTicket', accounts, fields: { sites }, feePayer: FEE, blockhash: BLOCKHASH, profile: PROFILE, loadedLimit: relayLoadedLimit('devnet') });
    const { shape } = await parseAndClassify(ctxFor('devnet'), bodyOf(message));
    assert.equal(shape.name, 'FileTicket');
    assert.equal(message.at(-1), sites.at(-1).site, 'the last byte of the message is the last place named');
    seen.push({ accounts: shape.accounts, fee: feeOf(shape), budget: shape.budget, rent: [0n, 1n, 10n ** 12n].map(TICKET_ESCROW => allowanceFor(shape, { season: {}, citizen: { TICKET_ESCROW } })) });
  }
  assert.deepEqual(seen[1], seen[0]);
  assert.ok(seen[0].rent[0] > 0n && seen[0].rent[2] === 0n);
});
