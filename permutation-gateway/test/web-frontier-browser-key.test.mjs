// p2-w4-guest-join-jp-audit (r0ze 2026-12-24: Q-P2F5-1 (a), Q-P1AO-6): the BROWSER KEY of a devnet visitor with no key
// app (web/frontier/fbrowserkey.mjs) and the fee-paid act it sends (web/frontier/fguest-act.mjs), checked against the
// REAL gateway flow (src/frontier/devnet-play-act.mjs `sponsoredContext` / `sponsoredSubmit`) over a scripted chain: the
// page's bytes are the bytes the gateway rebuilds, and the session key's real Ed25519 signature verifies there.
// A KEY TEST (it makes test keys in Node's WebCrypto and signs with them): listed in scripts/ci/node-key-tests.txt, not
// run by the key-free CI jobs. Test keys of no chain; no process, no network, no devnet; nothing is sent anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { decode, encode } from '../client/src/base58.mjs';
import { parseTransaction, wireTransaction, compileMessage } from '../client/src/solana-tx.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { rulesetFor } from '../../permutation-server/web/sdk/frontier/profile.mjs';
import * as BK from '../../permutation-server/web/frontier/fbrowserkey.mjs';
import * as RK from '../../permutation-server/web/frontier/frecovery-key.mjs';
import { readRecovery, writeRecovery } from '../../permutation-server/web/frontier/frecovery.mjs';
import { submitSponsoredAct, sponsoredActNames } from '../../permutation-server/web/frontier/fguest-act.mjs';
import { devnetPlayOf, devnetIdentityOf } from '../../permutation-server/web/frontier/fdevnetplay.mjs';
import { DEVNET_ACT_CONTEXT_PATH } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import { DEVNET_SPONSORED_ACT_COMMANDS, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, SPONSORED_ACT_FEE } from '../../permutation-server/web/frontier/fsponsored-act.mjs';
import { BROWSER_KEY_NAME } from '../../permutation-server/web/frontier/realworld.mjs';
import { createDevnetPlayAct, CITIZEN_SESSION } from '../src/frontier/devnet-play-act.mjs';
import { JoinSponsorBook, sponsorJoinLimits } from '../src/frontier/join-sponsor.mjs';

const subtle = globalThis.crypto.subtle;
const PROGRAM = encode(new Uint8Array(32).fill(0x61)), SEASON_ID = '1', HASH = rulesetFor(3);
const PAYER = encode(new Uint8Array(32).fill(0x55)), BLOCKHASH = encode(new Uint8Array(32).fill(0x09));
const A = seasonAddresses(PROGRAM, SEASON_ID);
const RIM = { p: 128, q: -60, site: 3 };
const ORIGIN = 'https://world4.example';
const SCOPE = BK.browserKeyScope({ origin: ORIGIN, programId: PROGRAM, seasonAddress: A.season });
const NOW = Date.UTC(2026, 11, 24, 0, 0, 0);

/** A minimal IndexedDB (as web-frontier-local-play-keystore.test.mjs): values are kept as given, as structured clone keeps a CryptoKey. */
function fakeIdb() {
  const dbs = new Map();
  const request = fn => { const r = {}; queueMicrotask(() => { try { r.result = fn(); r.onsuccess?.(); } catch (e) { r.error = e; r.onerror?.(); } }); return r; };
  return {
    dbs,
    open(name) {
      const r = {};
      queueMicrotask(() => {
        let db = dbs.get(name); const fresh = !db;
        if (!db) { db = new Map(); dbs.set(name, db); }
        r.result = {
          objectStoreNames: { contains: n => db.has(n) }, createObjectStore: n => { db.set(n, new Map()); },
          transaction(store) {
            const m = db.get(store), tx = {};
            tx.objectStore = () => ({ get: k => request(() => m.get(k)), put: (v, k) => { m.set(k, v); return {}; }, delete: k => { m.delete(k); return {}; } });
            setTimeout(() => tx.oncomplete?.(), 0);
            return tx;
          },
          close() {},
        };
        if (fresh) r.onupgradeneeded?.();
        r.onsuccess?.();
      });
      return r;
    },
  };
}
const kept = idb => idb.dbs.get(BK.BROWSER_KEY_DB)?.get('wallets')?.get(SCOPE) ?? null;
const open = (idb, over = {}) => BK.openBrowserKey({ cluster: 'devnet', scope: SCOPE, idb, subtle, ...over });
const verify = async (address, sig, bytes) => subtle.verify('Ed25519', await subtle.importKey('raw', decode(address), 'Ed25519', false, ['verify']), sig, bytes);

test('the browser key: devnet only; a look makes nothing; Start makes two non-extractable keys and keeps them BEFORE they are used', async () => {
  BK.forgetBrowserKeyHandle();
  for (const cluster of ['localnet', 'mainnet', 'mainnet-beta', 'testnet', undefined]) {
    assert.deepEqual(BK.browserKeyAllowed({ cluster }), { ok: false, code: 'BrowserKeyCluster' });
    await assert.rejects(BK.openBrowserKey({ cluster, scope: SCOPE, idb: fakeIdb(), subtle }), e => e.code === 'BrowserKeyCluster');
  }
  assert.throws(() => BK.browserKeyScope({ origin: ORIGIN, programId: '', seasonAddress: A.season }), e => e.code === 'BrowserKeyScope');
  await assert.rejects(BK.openBrowserKey({ cluster: 'devnet', scope: 'local-play-wallet:x', idb: fakeIdb(), subtle }), e => e.code === 'BrowserKeyScope');
  await assert.rejects(BK.openBrowserKey({ cluster: 'devnet', scope: SCOPE, idb: undefined, subtle }), e => e.code === 'NoIndexedDB');
  const idb = fakeIdb();
  assert.equal(await open(idb, { create: false }), null, 'a first-time visitor: nothing is made by a look');
  assert.equal(kept(idb), null);
  assert.equal(BK.currentBrowserKey(), null);
  const k = await open(idb);
  assert.equal(BK.currentBrowserKey(), k);
  assert.equal(k.name, BROWSER_KEY_NAME); assert.equal(k.reused, false);
  assert.notEqual(k.address, k.session.address, 'the player\'s key and its session key are two keys');
  const rec = kept(idb);
  assert.equal(rec.schema, 'frontier-browser-key-v1'); assert.equal(rec.cluster, 'devnet');
  assert.deepEqual([rec.own.address, rec.play.address], [k.address, k.session.address]);
  for (const p of [rec.own, rec.play]) {
    assert.equal(p.privateKey.extractable, false); assert.deepEqual(p.privateKey.usages, ['sign']);
    await assert.rejects(subtle.exportKey('pkcs8', p.privateKey), 'the private key cannot be exported');
  }
  assert.deepEqual(JSON.parse(JSON.stringify(k)), { name: BROWSER_KEY_NAME, address: k.address, session: k.session.address }, 'what may be logged: public addresses only');
  assert.equal(await open(idb), k, 'a second ask while it lives is the same key');
  await assert.rejects(BK.openBrowserKey({ cluster: 'devnet', scope: BK.browserKeyScope({ origin: ORIGIN, programId: PROGRAM, seasonAddress: PAYER }), idb, subtle }), e => e.code === 'BrowserKeyScope');
});

test('the browser key: the SAME two addresses after a reload; it signs as a Wallet Standard key for devnet only; a record it did not write is refused', async () => {
  BK.forgetBrowserKeyHandle();
  const idb = fakeIdb();
  const first = await open(idb);
  BK.forgetBrowserKeyHandle();   // "reload": the page's memory is gone, the browser's store is not
  const again = await open(idb, { create: false });
  assert.equal(again.reused, true);
  assert.deepEqual([again.address, again.session.address], [first.address, first.session.address]);
  // the Wallet Standard shape web/wallet.mjs asks of a key (unsupported())
  const w = again.wallet, f = w.features;
  assert.deepEqual([...w.chains], ['solana:devnet']);
  assert.ok(f['solana:signTransaction'].supportedTransactionVersions.includes('legacy'));
  const { accounts } = await f['standard:connect'].connect();
  assert.equal(accounts[0].address, again.address);
  // a Join-like message with two signers (a pool payer first, the key second): only its own slot is filled
  const message = compileMessage({ feePayer: PAYER, recentBlockhash: BLOCKHASH, instructions: [{ programId: PROGRAM, data: Uint8Array.of(1), keys: [{ pubkey: again.address, isSigner: true, isWritable: false }, { pubkey: PAYER, isSigner: true, isWritable: true }] }] });
  const [out] = await f['solana:signTransaction'].signTransaction({ account: accounts[0], transaction: wireTransaction(message, []), chain: 'solana:devnet' });
  const tx = parseTransaction(out.signedTransaction);
  const i = tx.signers.indexOf(again.address);
  assert.ok(await verify(again.address, tx.signatures[i], tx.message), 'its own signature verifies');
  assert.ok(tx.signatures[1 - i].every(b => b === 0), 'the payer\'s slot stays empty');
  await assert.rejects(f['solana:signTransaction'].signTransaction({ account: accounts[0], transaction: wireTransaction(message, []), chain: 'solana:mainnet' }), e => e.code === 'BrowserKeyCluster');
  const other = compileMessage({ feePayer: PAYER, recentBlockhash: BLOCKHASH, instructions: [{ programId: PROGRAM, data: Uint8Array.of(1), keys: [{ pubkey: PAYER, isSigner: true, isWritable: true }] }] });
  await assert.rejects(f['solana:signTransaction'].signTransaction({ account: accounts[0], transaction: wireTransaction(other, []) }), e => e.code === 'BrowserKeyNotSigner');
  const [m] = await f['solana:signMessage'].signMessage({ account: accounts[0], message: Uint8Array.of(1, 2, 3) });
  assert.ok(await verify(again.address, m.signature, Uint8Array.of(1, 2, 3)));
  assert.ok(await verify(again.session.address, await again.session.sign(Uint8Array.of(4, 5)), Uint8Array.of(4, 5)), 'the session key signs with ITS key');
  // announced through the Wallet Standard's own events, once
  const seen = [], target = new EventTarget();
  target.CustomEvent = class extends Event { constructor(t, o) { super(t); this.detail = o?.detail; } };
  target.addEventListener('wallet-standard:register-wallet', e => e.detail({ register: x => { seen.push(x); return () => {}; } }));
  again.announce(target); again.announce(target);
  assert.deepEqual(seen, [w]);
  // a record this module did not write: refused, never used, never repaired
  for (const bad of [{ ...kept(idb), schema: 'other' }, { ...kept(idb), cluster: 'mainnet' }, { ...kept(idb), play: kept(idb).own }, { ...kept(idb), own: { ...kept(idb).own, address: PAYER } }]) {
    BK.forgetBrowserKeyHandle();
    const b = fakeIdb(); await open(b); BK.forgetBrowserKeyHandle();
    b.dbs.get(BK.BROWSER_KEY_DB).get('wallets').set(SCOPE, bad);
    await assert.rejects(open(b), e => e.code === 'StoredKeyInvalid');
    assert.equal(b.dbs.get(BK.BROWSER_KEY_DB).get('wallets').get(SCOPE), bad, 'left as it was');
  }
});

// ---------------------------------------------------------------- the recovery file (launch-lane3), with real keys
// (what the store keeps, in which order, and what happens when a browser cannot: web-frontier-recovery-key.test.mjs, without a key)
/** The page's part about the file, over one browser's store. */
const recovery = (idb, crypto = subtle) => { RK.use({ ...BK.RECOVERY_PARTS, open: () => BK.RECOVERY_PARTS.open(idb) }, crypto); return RK; };
const beside = idb => [...idb.dbs.get(BK.BROWSER_KEY_DB).get('wallets').keys()].filter(k => k !== SCOPE).map(k => k.slice(SCOPE.length)).sort();

test('the recovery file: the copy made at the start is the village\'s own key; its file opens the same village in another browser, which signs with that key and has an order key of its own', async () => {
  BK.forgetBrowserKeyHandle();
  const one = fakeIdb(), k = await open(one), at = BK.besideKey(SCOPE, 'copy', k.address);
  assert.deepEqual(beside(one), [`#copy|${k.address}`], 'the order key has no copy');
  const copy = one.dbs.get(BK.BROWSER_KEY_DB).get('wallets').get(at).key;
  assert.deepEqual([copy.type, copy.extractable, [...copy.usages]], ['private', true, ['sign']]);
  assert.ok(await verify(k.address, await subtle.sign('Ed25519', copy, Uint8Array.of(7)), Uint8Array.of(7)), 'the copy is the same key');
  // saved, read back, checked: then the copy is gone
  recovery(one); assert.deepEqual((await RK.fileState(SCOPE, k.address)).state, 'copy');
  const key = await RK.copyBytes(SCOPE, k.address); assert.equal(key.length, 32);
  const bytes = await writeRecovery({ cluster: 'devnet', program: PROGRAM, season: A.season, number: SEASON_ID, village: k.address, page: ORIGIN }, key), f = await readRecovery(bytes);
  assert.equal(f.ok, true); assert.equal(f.village, k.address); assert.ok(f.key.length === 32 && f.key.every((x, i) => x === key[i])); key.fill(0);
  assert.ok(await RK.pairOf(Uint8Array.from(f.key), k.address)); assert.equal(await RK.fileChecked(SCOPE, k.address), true);
  assert.equal(await RK.copyBytes(SCOPE, k.address), null); assert.deepEqual(beside(one), [`#file|${k.address}`]);
  // the file's key is not that of another village
  const stranger = encode(new Uint8Array(await subtle.exportKey('raw', (await subtle.generateKey('Ed25519', false, ['sign', 'verify'])).publicKey)));
  assert.equal(await RK.pairOf(Uint8Array.from(f.key), stranger), null);
  // another browser, with nothing in it
  const two = fakeIdb(); recovery(two); assert.deepEqual(await RK.villages(SCOPE), { open: null, also: [] });
  const pair = await RK.pairOf(f.key, f.village); assert.ok(f.key.every(x => x === 0), 'what held the key is overwritten');
  assert.equal(pair.address, k.address); assert.deepEqual([pair.privateKey.extractable, [...pair.privateKey.usages]], [false, ['sign']]);
  await assert.rejects(subtle.exportKey('pkcs8', pair.privateKey));
  assert.equal(await RK.openVillage(SCOPE, f.village, { was: null, pair }), true);
  BK.forgetBrowserKeyHandle(); const back = await open(two, { create: false });
  assert.equal(back.address, k.address, 'the same village'); assert.notEqual(back.session.address, k.session.address, 'an order key of its own');
  const [m] = await back.wallet.features['solana:signMessage'].signMessage({ message: Uint8Array.of(9, 9) });
  assert.ok(await verify(k.address, m.signature, Uint8Array.of(9, 9)));
  assert.ok(await verify(back.session.address, await back.session.sign(Uint8Array.of(4)), Uint8Array.of(4)));
  assert.deepEqual(beside(two), ['#also', `#file|${k.address}`]); assert.equal((await RK.fileState(SCOPE, k.address)).state, 'came');
  assert.equal(await RK.copyBytes(SCOPE, k.address), null, 'a browser that got the village from a file makes no second one');
  // a second village of the same browser: the first one is put aside with both its keys, and comes back with them
  const before = [back.address, back.session.address]; BK.forgetBrowserKeyHandle();
  const three = fakeIdb(), other = await open(three); recovery(three); const theirs = await RK.copyBytes(SCOPE, other.address), pair2 = await RK.pairOf(theirs, other.address);
  recovery(two); assert.equal(await RK.openVillage(SCOPE, other.address, { was: (await RK.villages(SCOPE)).open, pair: pair2 }), true);
  BK.forgetBrowserKeyHandle(); assert.equal((await open(two, { create: false })).address, other.address);
  const list = await RK.villages(SCOPE); assert.deepEqual(list.also.map(x => x.address), [k.address]);
  assert.equal(await RK.openVillage(SCOPE, k.address, { was: list.open }), true);
  BK.forgetBrowserKeyHandle(); const again = await open(two, { create: false }); assert.deepEqual([again.address, again.session.address], before);
});

test('the recovery file: a browser that cannot copy a key starts as before, with a key that was never open and no file', async () => {
  BK.forgetBrowserKeyHandle();
  const poor = new Proxy({}, { get: (_, name) => (name === 'wrapKey' ? async () => { throw new DOMException('not here', 'NotSupportedError'); } : typeof subtle[name] === 'function' ? subtle[name].bind(subtle) : subtle[name]) });
  const idb = fakeIdb(), k = await open(idb, { subtle: poor });
  assert.deepEqual(beside(idb), [`#file|${k.address}`]); assert.equal(kept(idb).own.privateKey.extractable, false);
  recovery(idb); assert.equal((await RK.fileState(SCOPE, k.address)).state, 'none'); assert.equal(await RK.copyBytes(SCOPE, k.address), null);
  const [m] = await k.wallet.features['solana:signMessage'].signMessage({ message: Uint8Array.of(1) }); assert.ok(await verify(k.address, m.signature, Uint8Array.of(1)));
});

// ---------------------------------------------------------------- the fee-paid act, page → the real gateway flow
function citizenBytes(wallet, session, expiry = BigInt(NOW / 1000 + 86_400)) {
  const at = A.of('Citizen', { wallet });
  const b = new Uint8Array(384), v = new DataView(b.buffer);
  b.set(Buffer.from('PSF1CITZ'), 0); v.setBigUint64(8, 1n, true); v.setUint16(16, 2, true);
  b.set(decode(wallet), 64); b.set(decode(session), CITIZEN_SESSION.SESSION); v.setBigInt64(CITIZEN_SESSION.SESSION_EXPIRY, expiry, true);
  b.set(decode(at).subarray(0, 8), 208);
  return b;
}
function holdingBytes(wallet) { const b = new Uint8Array(1280), v = new DataView(b.buffer); b.set(Buffer.from('PSF1HOLD'), 0); v.setBigUint64(8, 1n, true); v.setInt16(64, RIM.p, true); v.setInt16(66, RIM.q, true); b[68] = RIM.site; b.set(decode(A.of('Citizen', { wallet })), 72); return b; }
const row = bytes => ({ owner: PROGRAM, executable: false, lamports: 1, data: [Buffer.from(bytes).toString('base64'), 'base64'] });

/** The gateway's own devnet play flow with --sponsor-join --sponsor-first-village --sponsor-acts, over a scripted chain. */
function gateway({ wallet, session, moves = SPONSORED_ACT_FEE, simErr = null }) {
  const calls = [], sent = [];
  const limits = sponsorJoinLimits({ cluster: 'devnet', sponsorJoin: true, sponsorFirstVillage: true, sponsorJoinDailyCount: 60, sponsorJoinDailySol: 0.3, sponsorActs: true });
  const store = { state: {}, save() {} };
  const book = new JoinSponsorBook({ limits, store, now: () => NOW, log: () => {} });
  const citizenAt = A.of('Citizen', { wallet });
  const rpc = async (method, params) => {
    calls.push(method);
    if (method === 'getLatestBlockhash') return { result: { context: { slot: 90 }, value: { blockhash: BLOCKHASH, lastValidBlockHeight: 300 } } };
    if (method === 'getMultipleAccounts') return { result: { context: { slot: 91 }, value: params[0].map(a => (a === citizenAt ? row(citizenBytes(wallet, session)) : row(holdingBytes(wallet)))) } };
    if (method === 'getBalance') return { result: { context: { slot: 92 }, value: 5_000_000 } };
    if (method === 'simulateTransaction') return { result: { context: { slot: 92 }, value: { err: simErr, logs: simErr ? ['Program log: refused'] : [], accounts: [{ lamports: 5_000_000 - moves }] } } };
    if (method === 'sendTransaction') { sent.push(params[0]); return { result: encode(Buffer.from(params[0], 'base64').subarray(1, 65)) }; }
    if (method === 'getSignatureStatuses') return { result: { context: { slot: 95 }, value: [{ slot: 93, confirmationStatus: 'confirmed', err: null }] } };
    return { error: { code: -1 } };
  };
  const cosign = (a, m) => { assert.equal(a, PAYER); return createHash('sha512').update(Buffer.from(m)).digest(); };
  const flow = createDevnetPlayAct({ cfg: { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: PROGRAM, seasonId: SEASON_ID, devnetPlay: true, devnetPlayRulesetHash: HASH, sponsorJoin: true, sponsorFirstVillage: true, sponsorActs: true },
    rpc, now: () => NOW, sponsor: { book, payers: { draw: () => PAYER, has: a => a === PAYER, cosign } } });
  return { flow, book, calls, sent };
}
/** The page's deps over that flow: the routes are the flow's own functions (what the herald's /gw forwards to). */
function pageDeps(g, key, { session = () => key.session } = {}) {
  const dp = devnetPlayOf(g.flow.info(), { origin: ORIGIN, programId: PROGRAM, season: A.season, seasonId: SEASON_ID, rulesetHash: HASH });
  const identity = devnetIdentityOf(dp, key.address), signer = Object.freeze({ address: key.address, destroyed: false });
  const posts = [];
  const refusal = e => Object.assign(new Error('refused'), { code: e.code, refused: true, status: e.status ?? 400, detail: e.detail });
  return { dp, posts, deps: { allowed: () => ({ ok: true, relay: ORIGIN }), identity: () => identity, rulesetHash: () => HASH, signer: () => signer, lane: dp.lane, session, names: dp.sponsoredActs,
    post: async (origin, path, body) => { posts.push([origin, path, body.schema]); assert.equal(path, DEVNET_ACT_CONTEXT_PATH); try { return await g.flow.context(body); } catch (e) { throw refusal(e); } },
    postSubmit: async (origin, body) => { posts.push([origin, 'sponsored', body.schema]); try { return await g.flow.sponsoredSubmit(body, { ip: '203.0.113.5' }); } catch (e) { throw refusal(e); } } } };
}

test('the gateway\'s info: a world that pays the Join, the first village and act fees lists the fee-paid acts for the page', async () => {
  BK.forgetBrowserKeyHandle();
  const key = await open(fakeIdb());
  const g = gateway({ wallet: key.address, session: key.session.address });
  const { dp } = pageDeps(g, key);
  assert.equal(dp.sponsoredJoin, true); assert.equal(dp.sponsoredVillage, true);
  assert.deepEqual([...dp.sponsoredActs], DEVNET_SPONSORED_ACT_COMMANDS.filter(n => dp.lane.names.includes(n)));
  for (const n of ['Harvest', 'Build', 'Train', 'Muster']) assert.ok(dp.sponsoredActs.includes(n), n);
  for (const n of ['Join', 'PlaceHome', 'FileTicket', 'WideClaim']) assert.ok(!dp.sponsoredActs.includes(n), `${n} is not a fee-paid act`);
  assert.deepEqual([...sponsoredActNames(['Harvest', 'SetSession', 7, 'Join'])], ['Harvest']);
  // a gateway without --sponsor-acts: nothing listed (the browser key's orders are then refused in words by the page)
  const off = devnetPlayOf({ ...g.flow.info(), actions: { sponsored: false, route: 'act', commands: [] } }, { origin: ORIGIN, programId: PROGRAM, season: A.season, seasonId: SEASON_ID, rulesetHash: HASH });
  assert.deepEqual([...off.sponsoredActs], []);
});

test('a fee-paid Harvest and Build by the browser key: the page\'s bytes are the gateway\'s, its session signature verifies there, ONE send, followed by the relay\'s signature', async () => {
  BK.forgetBrowserKeyHandle();
  const key = await open(fakeIdb());
  const g = gateway({ wallet: key.address, session: key.session.address });
  const { deps, posts } = pageDeps(g, key);
  const r = await submitSponsoredAct({ name: 'Harvest', v: { holding: RIM }, fields: {} }, deps);
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.sponsored, true); assert.equal(r.feePayer, PAYER); assert.equal(r.lastValidBlockHeight, 300);
  assert.deepEqual(posts, [[ORIGIN, DEVNET_ACT_CONTEXT_PATH, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA], [ORIGIN, 'sponsored', 'frontier-devnet-play-act-sponsored-submit-v1']]);
  assert.deepEqual(g.calls, ['getLatestBlockhash', 'getMultipleAccounts', 'getBalance', 'simulateTransaction', 'getBalance', 'sendTransaction']);
  assert.equal(g.sent.length, 1, 'ONE send');
  const tx = parseTransaction(Buffer.from(g.sent[0], 'base64'));
  assert.deepEqual(tx.signers, [PAYER, key.session.address], 'the pool payer pays; the session key acts');
  assert.ok(!Buffer.from(tx.message).includes(Buffer.from(decode(key.address))), 'the player\'s own key is not in the act at all');
  assert.ok(await verify(key.session.address, tx.signatures[1], tx.message));
  assert.equal(r.signature, encode(tx.signatures[0]), 'the transaction\'s signature is the payer\'s: known from the relay\'s answer');
  assert.deepEqual([...r.message], [...tx.message]);
  assert.equal((await g.flow.status({ schema: 'frontier-devnet-play-act-status-v1', signature: r.signature })).status, 'confirmed', 'followed by the ordinary status route');
  assert.equal(g.book.snapshot().acts.used.count, 1, 'counted in the operator\'s book');
  const b = await submitSponsoredAct({ name: 'Build', v: { holding: RIM }, fields: { item: 0 } }, deps);
  assert.equal(b.ok, true, JSON.stringify(b)); assert.equal(g.sent.length, 2);
});

test('refusals: nothing is sent for an act the operator does not pay, for the wrong session key, for a simulation that would cost rent; a lost answer is said as lost', async () => {
  BK.forgetBrowserKeyHandle();
  const key = await open(fakeIdb());
  // not a fee-paid command: refused by the page before anything is asked
  { const g = gateway({ wallet: key.address, session: key.session.address }), { deps, posts } = pageDeps(g, key);
    for (const name of ['PlaceHome', 'FileTicket', 'Join', 'WideClaim']) assert.deepEqual(await submitSponsoredAct({ name, v: { holding: RIM }, fields: {} }, deps), { ok: false, code: 'SponsorActNotAllowed', error: 'SponsorActNotAllowed' });
    assert.deepEqual(await submitSponsoredAct({ name: 'Harvest', v: { holding: RIM }, fields: {} }, { ...deps, names: [] }), { ok: false, code: 'SponsorActNotAllowed', error: 'SponsorActNotAllowed' });
    assert.deepEqual(posts, []); assert.deepEqual(g.calls, []); }
  // no session key, or the player's own key offered as the session: refused by the page
  { const g = gateway({ wallet: key.address, session: key.session.address });
    for (const session of [() => null, () => ({ address: key.address, sign: key.session.sign })]) {
      const { deps, posts } = pageDeps(g, key, { session });
      assert.equal((await submitSponsoredAct({ name: 'Harvest', v: { holding: RIM }, fields: {} }, deps)).code, 'SponsorActNotSession');
      assert.deepEqual(posts, []);
    } }
  // the Citizen names another session key (the Join was made by another device): the gateway refuses, nothing is sent
  { const g = gateway({ wallet: key.address, session: PAYER }), { deps } = pageDeps(g, key);
    const r = await submitSponsoredAct({ name: 'Harvest', v: { holding: RIM }, fields: {} }, deps);
    assert.equal(r.ok, false); assert.equal(r.code, 'SponsorActNotSession'); assert.equal(g.sent.length, 0); }
  // the payer would fund an account's rent: refused at the simulation, nothing sent, nothing counted
  { const g = gateway({ wallet: key.address, session: key.session.address, moves: 2_000_000 }), { deps } = pageDeps(g, key);
    const r = await submitSponsoredAct({ name: 'Harvest', v: { holding: RIM }, fields: {} }, deps);
    assert.equal(r.code, 'SponsorActPaysRent'); assert.equal(g.sent.length, 0); assert.equal(g.book.snapshot().acts.used.count, 0); }
  // the program refused in the simulation: the runner's "not taken"
  { const g = gateway({ wallet: key.address, session: key.session.address, simErr: { InstructionError: [2, { Custom: 21 }] } }), { deps } = pageDeps(g, key);
    const r = await submitSponsoredAct({ name: 'Build', v: { holding: RIM }, fields: { item: 0 } }, deps);
    assert.equal(r.ok, false); assert.equal(r.code, 'LocalActRejected'); assert.equal(g.sent.length, 0); }
  // the page changed while the context was read: nothing signed, nothing posted
  { const g = gateway({ wallet: key.address, session: key.session.address }), { deps, posts } = pageDeps(g, key);
    let n = 0; const r = await submitSponsoredAct({ name: 'Harvest', v: { holding: RIM }, fields: {} }, { ...deps, allowed: () => (++n > 1 ? { ok: false, code: 'NoWallet' } : { ok: true, relay: ORIGIN }) });
    assert.equal(r.code, 'NoWallet'); assert.equal(posts.length, 1); assert.equal(g.sent.length, 0); }
  // no answer to the ONE POST: there is no signature to follow — said as that, never as "not sent"
  { const g = gateway({ wallet: key.address, session: key.session.address }), { deps } = pageDeps(g, key);
    const r = await submitSponsoredAct({ name: 'Harvest', v: { holding: RIM }, fields: {} }, { ...deps, postSubmit: async () => { throw Object.assign(new Error('x'), { code: 'LocalActNoAnswer' }); } });
    assert.deepEqual(r, { ok: false, code: 'SponsoredActNoAnswer', error: 'SponsoredActNoAnswer', sent: true }); }
  // the relay says its send was refused and names the signature: followed, not rebuilt
  { const g = gateway({ wallet: key.address, session: key.session.address }), { deps } = pageDeps(g, key);
    const sig = encode(new Uint8Array(64).fill(3));
    const r = await submitSponsoredAct({ name: 'Harvest', v: { holding: RIM }, fields: {} }, { ...deps, postSubmit: async () => { throw Object.assign(new Error('refused'), { code: 'LocalActSendRefused', refused: true, status: 502, detail: { signature: sig } }); } });
    assert.equal(r.ok, true); assert.equal(r.signature, sig); assert.equal(r.outcome, 'unknown'); assert.equal(r.relayCode, 'LocalActSendRefused'); }
});
