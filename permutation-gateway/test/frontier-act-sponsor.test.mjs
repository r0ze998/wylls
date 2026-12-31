// item25-actions (r0ze 2026-12-07 15:05, Q-I25-3-3 (a)): the operator relay pays the FEE of in-game acts on devnet, under
// the SAME daily cap as the sponsored Join (item25-1). The two-signer act: the device session key signs as actor, a relay
// pool payer pays (fsponsored-act.mjs, devnet-play-act.mjs `sponsoredSubmit`), the operator's book holds the money limits
// (join-sponsor.mjs `reserveAct`), and POST /f/relay on a live public listener obeys the same book (relay.mjs
// `withActSponsor`). KEY-FREE: no key is made and nothing is signed here — the session key's signatures are fixed vectors
// (test/fixtures/act-sponsor-vectors.json, scripts/gen-act-sponsor-vectors.mjs: public key and signatures only), the pool
// payer's co-signature is a stand-in (64 bytes of a hash), and the chain is a script (no process, no network, no devnet).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { decode, encode } from '../client/src/base58.mjs';
import { parseTransaction, parseMessage, wireTransaction } from '../client/src/solana-tx.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { rulesetFor } from '../../permutation-server/web/sdk/frontier/profile.mjs';
import { worldIdOf } from '../../permutation-server/web/frontier/map/wide.mjs';
import { wideVillageAccounts } from '../../permutation-server/web/frontier/flocalplay-wide-host.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { sponsoredActMessage, DEVNET_SPONSORED_ACT_COMMANDS, DEVNET_UNSPONSORED_ACTS, DEVNET_SPONSORED_ACT_ROUTE, DEVNET_SPONSORED_ACT_PATH, SPONSORED_ACT_FEE,
  DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA } from '../../permutation-server/web/frontier/fsponsored-act.mjs';
import { departUnsignedMessage } from '../../permutation-server/web/frontier/fexpedition-depart-message.mjs';
import { createDevnetPlayAct, DEVNET_WIDE_VILLAGE_CONTEXT_SCHEMA, DEVNET_TERRITORY_CONTEXT_SCHEMA, DEVNET_OUTPOST_CONTEXT_SCHEMA, DEVNET_ACT_COMMANDS, DEVNET_ACT_ROUTES, DEVNET_ACT_CONTEXT_SCHEMA, DEVNET_ACT_STATUS_SCHEMA, DEVNET_ACT_SUBMIT_SCHEMA, DEVNET_WIDE_HOLDING, CITIZEN_SESSION,
  DEVNET_MARCH_ROUTES, DEVNET_MARCH_STATUS_SCHEMA, DEVNET_MARCH_SUBMIT_SCHEMA, DEVNET_EXPEDITION_ROUTES, DEVNET_EXPEDITION_STATUS_SCHEMA, DEVNET_EXPEDITION_SUBMIT_SCHEMA, SEASON_MARCH, hostHome } from '../src/frontier/devnet-play-act.mjs';
import { localMarchIntent, localMarchMessage } from '../src/frontier/local-play-march.mjs';
import { canonicalDepartProposal } from '../src/frontier/expedition-depart-prepare.mjs';
import { localActIntent, localActMessage, LocalActError } from '../src/frontier/local-play-act.mjs';
import { JoinSponsorBook, sponsorJoinLimits, sponsorJoinConfigProblems, SPONSOR_ACT_CODES, SPONSOR_ACTS_DEFAULTS } from '../src/frontier/join-sponsor.mjs';
import { loadFrontierConfig, validateRelayRecords } from '../src/frontier/config.mjs';
import { devnetPlayRoutes, DEVNET_PLAY_PUBLIC_ROUTES, DEVNET_PLAY_IP_LIMITS } from '../src/frontier/routes/devnet-play.mjs';
import { RouteError } from '../src/routes/errors.mjs';
import { RENT_CONTEXT_SCHEMA } from '../../permutation-server/web/frontier/frent.mjs';

const V = JSON.parse(readFileSync(new URL('./fixtures/act-sponsor-vectors.json', import.meta.url), 'utf8'));
// (the generator's constants, repeated: scripts/gen-act-sponsor-vectors.mjs VECTOR_PINS)
const PROGRAM = encode(new Uint8Array(32).fill(0x61)), SEASON_ID = '1', HASH = rulesetFor(3);
const WALLET = encode(new Uint8Array(32).fill(0x77)), PAYER = encode(new Uint8Array(32).fill(0x55)), SESSION = V.session;
const A = seasonAddresses(PROGRAM, SEASON_ID), CITIZEN_AT = A.of('Citizen', { wallet: WALLET });
const RIM = { p: 128, q: -60, site: 3 };
const WIDE = wideVillageAccounts({ programId: PROGRAM, seasonId: SEASON_ID, world: worldIdOf(A.season, PROGRAM), village: { p: '130', q: '-60', site: 2 } });
const cfg = { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: PROGRAM, seasonId: SEASON_ID, devnetPlay: true, devnetPlayRulesetHash: HASH };
const NOW = Date.UTC(2026, 11, 7, 6, 0, 0);   // 15:00 JST
const PINS = { program: PROGRAM, season: A.season, seasonId: SEASON_ID, rulesetHash: HASH, wallet: WALLET };

function citizenBytes({ session = SESSION, expiry = BigInt(NOW / 1000 + 86_400) } = {}) {
  const b = new Uint8Array(384), v = new DataView(b.buffer);
  b.set(Buffer.from('PSF1CITZ'), 0); v.setBigUint64(8, 1n, true); v.setUint16(16, 2, true);
  b.set(decode(WALLET), 64); b.set(decode(session), CITIZEN_SESSION.SESSION); v.setBigInt64(CITIZEN_SESSION.SESSION_EXPIRY, expiry, true);
  b.set(decode(CITIZEN_AT).subarray(0, 8), 208);
  return b;
}
function holdingBytes() { const b = new Uint8Array(1280), v = new DataView(b.buffer); b.set(Buffer.from('PSF1HOLD'), 0); v.setBigUint64(8, 1n, true); v.setInt16(64, RIM.p, true); v.setInt16(66, RIM.q, true); b[68] = RIM.site; b.set(decode(CITIZEN_AT), 72); return b; }
function wideHoldingBytes() { const b = new Uint8Array(DEVNET_WIDE_HOLDING.SIZE), v = new DataView(b.buffer); b.set(Buffer.from(DEVNET_WIDE_HOLDING.MAGIC), 0); v.setBigUint64(DEVNET_WIDE_HOLDING.SEASON_ID, 1n, true); b.set(decode(CITIZEN_AT), DEVNET_WIDE_HOLDING.OWNER_CITIZEN); return b; }
const row = bytes => (bytes === null ? null : { owner: PROGRAM, executable: false, lamports: 1, data: [Buffer.from(bytes).toString('base64'), 'base64'] });
/** The pool payer's stand-in co-signature: 64 bytes of a hash of the message (the scripted chain checks none). */
const standIn = message => createHash('sha512').update(Buffer.from(message)).digest();
const limitsOf = (over = {}) => sponsorJoinLimits({ cluster: 'devnet', sponsorJoin: true, sponsorJoinDailyCount: 30, sponsorJoinDailySol: 0.1, sponsorJoinPerWallet: 1, sponsorJoinPerIp: 3, sponsorJoinPerGuest: 1, sponsorActs: true, ...over });
const memStore = (state = {}) => { const s = { state, saves: 0, file: '{}', fail: false, save() { if (s.fail) throw new Error('disk full'); s.saves++; s.file = JSON.stringify(s.state); } }; return s; };
/** The store a restarted gateway reads: what was SAVED, not what the stopped one had in memory. */
const restarted = store => memStore(JSON.parse(store.file));

/** The flow over a scripted chain: `citizen` (bytes), the payer's balance, what a simulation moves and answers. */
function chain({ citizen = citizenBytes(), balance = 5_000_000, moves = SPONSORED_ACT_FEE, simErr = null, sendError = null, sponsorOn = true, limits = limitsOf(), store = memStore(), payers = [PAYER], now = () => NOW, over = {} } = {}) {
  const calls = [], sims = [], sent = [];
  const book = new JoinSponsorBook({ limits, store, now, log: () => {} });
  const rpc = async (method, params) => {
    calls.push(method);
    if (method === 'getLatestBlockhash') return { result: { context: { slot: 90 }, value: { blockhash: V.cases['harvest-9'].blockhash, lastValidBlockHeight: 300 } } };
    if (method === 'getMultipleAccounts') return { result: { context: { slot: 91 }, value: params[0].map(a => (a === CITIZEN_AT ? row(citizen) : a === WIDE.holding ? row(wideHoldingBytes()) : a === WIDE.province ? row(new Uint8Array(64)) : row(holdingBytes()))) } };
    if (method === 'getBalance') return { result: { context: { slot: 92 }, value: balance } };
    if (method === 'simulateTransaction') { sims.push(params); return { result: { context: { slot: 92 }, value: { err: simErr, logs: simErr ? ['Program log: refused'] : [], accounts: [{ lamports: balance - moves }] } } }; }
    if (method === 'sendTransaction') { sent.push(params[0]); if (sendError) return { error: sendError }; return { result: encode(Buffer.from(params[0], 'base64').subarray(1, 65)) }; }
    if (method === 'getSignatureStatuses') return { result: { context: { slot: 95 }, value: [{ slot: 93, confirmationStatus: 'confirmed', err: null }] } };
    return { error: { code: -1 } };
  };
  const sponsor = sponsorOn ? { book, payers: { draw: () => payers[0], has: a => payers.includes(a), cosign: (a, m) => { assert.ok(payers.includes(a)); return standIn(m); } } } : null;
  const flowWith = r => createDevnetPlayAct({ cfg: { ...cfg, sponsorJoin: true, sponsorActs: sponsorOn, ...over }, rpc: r, now, sponsor, store });
  return { flow: flowWith(rpc), flowWith, rpc, book, store, calls, sims, sent };
}
/** The submitted body of vector `id`: the session key's signature in slot 1, the payer's slot empty. */
function bodyOf(id, { sig = null, message = null, over = {} } = {}) {
  const c = V.cases[id];
  const msg = message ?? Buffer.from(c.message_b64, 'base64');
  const tx = wireTransaction(msg, [new Uint8Array(64), sig ?? Buffer.from(c.session_sig_b64, 'base64')]);
  return { schema: DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA, wallet: WALLET, ...c.body, transaction_b64: Buffer.from(tx).toString('base64'), ...over };
}
/** A wallet nobody has a key of, and the orders it pays for itself: the identity point of the curve (R = that point and S = 0 pass the signature check for every message, so no key is made or used). */
function ownWallet() {
  const point = Uint8Array.of(1, ...new Uint8Array(31)), wallet = encode(point), at = A.of('Citizen', { wallet }), sig = Uint8Array.of(...point, ...new Uint8Array(32));
  const citizen = citizenBytes(), holding = holdingBytes(); citizen.set(point, 64); citizen.set(decode(at).subarray(0, 8), 208); holding.set(decode(at), 72);
  const order = (act, blockhash = V.cases['harvest-9'].blockhash) => ({ schema: DEVNET_ACT_SUBMIT_SCHEMA, ...act,
    transaction_b64: Buffer.from(wireTransaction(localActMessage(localActIntent(act, { wallet }), { ...PINS, wallet }, blockhash).message, [sig])).toString('base64') });
  return { wallet, sig, rows: [row(citizen), row(holding)], order };
}
const code = async (p, want) => {
  try { await p; } catch (e) { assert.equal(e.code, want, `${e.code}: ${e.message}`); return e; }
  assert.fail(`expected a refusal ${want}`);
};

test('the program\'s session rules, read from its source: every player act takes the session key; SetSession (and ② IssueGrant) the wallet only; the payer is any signer', () => {
  const prologue = readFileSync(new URL('../../frontier-abi/src/prologue.rs', import.meta.url), 'utf8');
  assert.match(prologue, /if !actor\.is_signer \|\| !payer\.is_signer \{/, 'actor and payer: two signers');
  assert.match(prologue, /if !session_ok \|\| session == \[0u8; 32\] \|\| \*actor\.key != session \{/, 'the session key acts unless session_ok is false');
  assert.match(prologue, /if now >= rd_i64\(d, C::SESSION_EXPIRY\)/, 'an expired session is refused on chain too');
  const citizen = readFileSync(new URL('../../permutation-frontier/src/proc/citizen.rs', import.meta.url), 'utf8');
  const falses = [...citizen.matchAll(/player_as\(p, a, now\.ts, false, auth\)/g)];
  assert.equal(falses.length, 1, 'one wallet-only player instruction in citizen.rs');
  assert.ok(citizen.lastIndexOf('pub(crate) fn set_session_as', falses[0].index) > citizen.lastIndexOf('pub fn ', falses[0].index) - 400, 'and it is SetSession');
  assert.match(readFileSync(new URL('../../permutation-frontier/src/proc/rights.rs', import.meta.url), 'utf8'), /Wallet-only \(owner decision ② A\): a session key cannot issue/);
  // the whitelist: devnet page acts only; every devnet act not on it has its reason and refusal code
  for (const n of DEVNET_SPONSORED_ACT_COMMANDS) assert.ok(DEVNET_ACT_COMMANDS.includes(n), n);
  for (const n of DEVNET_ACT_COMMANDS) assert.ok(DEVNET_SPONSORED_ACT_COMMANDS.includes(n) !== Object.hasOwn(DEVNET_UNSPONSORED_ACTS, n), n);
  for (const n of ['PlaceHome', 'FileTicket', 'FileOutpost', 'WideClaim']) assert.equal(DEVNET_UNSPONSORED_ACTS[n].code, 'SponsorActPaysRent', n);
  for (const n of ['Join', 'SetSession']) assert.equal(DEVNET_UNSPONSORED_ACTS[n].code, 'SponsorActNotAllowed', n);
  assert.equal(SPONSORED_ACT_FEE, 10_000, 'two signatures at 5,000 lamports, unit price 0');
});

test('the two-signer message: the wallet-paid act with the session key as actor and the pool payer as fee payer and payer — nothing else moves', () => {
  for (const id of Object.keys(V.cases)) {
    const c = V.cases[id];
    const intent = localActIntent(c.body, { wallet: WALLET, outpost: false, wideVillage: true });
    const wallet = parseMessage(localActMessage(intent, PINS, c.blockhash).message);
    const two = parseMessage(sponsoredActMessage(localActMessage(intent, PINS, c.blockhash).message, { programId: PROGRAM, wallet: WALLET, session: SESSION, feePayer: PAYER }));
    assert.equal(Buffer.from(sponsoredActMessage(localActMessage(intent, PINS, c.blockhash).message, { programId: PROGRAM, wallet: WALLET, session: SESSION, feePayer: PAYER })).toString('base64'), c.message_b64, `${id}: the vector is the builder's`);
    assert.deepEqual(two.signers, [PAYER, SESSION], id);
    assert.deepEqual(two.header, { numRequiredSignatures: 2, numReadonlySignedAccounts: 1, numReadonlyUnsignedAccounts: wallet.header.numReadonlyUnsignedAccounts }, `${id}: the session key signs read-only`);
    assert.equal(two.recentBlockhash, wallet.recentBlockhash);
    assert.equal(two.instructions.length, wallet.instructions.length);
    two.instructions.forEach((ix, i) => {
      const w = wallet.instructions[i];
      assert.equal(ix.programId, w.programId); assert.deepEqual([...ix.data], [...w.data], `${id} ix ${i}: same data`);
      const keys = ix.keys.map(k => k.pubkey), wkeys = w.keys.map(k => (k.pubkey === WALLET ? null : k.pubkey));
      if (ix.programId === PROGRAM) { assert.deepEqual(keys.slice(0, 2), [SESSION, PAYER]); assert.deepEqual(keys.slice(2), wkeys.slice(2)); }
      else assert.deepEqual(keys, wkeys);
    });
    assert.ok(!two.accountKeys.includes(WALLET), `${id}: the wallet is not in the fee-paid act at all`);
  }
  const m = localActMessage(localActIntent(V.cases['harvest-9'].body, { wallet: WALLET }), PINS, V.cases['harvest-9'].blockhash).message;
  for (const over of [{ session: WALLET }, { feePayer: WALLET }, { session: PAYER }, { session: CITIZEN_AT }, { programId: encode(new Uint8Array(32).fill(1)) }, { wallet: PAYER }]) {
    assert.throws(() => sponsoredActMessage(m, { programId: PROGRAM, wallet: WALLET, session: SESSION, feePayer: PAYER, ...over }), JSON.stringify(over));
  }
});

test('a fee-paid Harvest: rebuilt and compared, the session key verified, the Citizen read, the book holds it, ONE simulation, ONE send; the book counts the fee', async () => {
  const h = chain();
  const info = h.flow.info();
  assert.deepEqual(info.actions, { sponsored: true, route: DEVNET_SPONSORED_ACT_ROUTE, commands: [...DEVNET_SPONSORED_ACT_COMMANDS], fee: '10000' });
  assert.equal(DEVNET_SPONSORED_ACT_PATH, `/gw${DEVNET_SPONSORED_ACT_ROUTE.slice(5)}`);
  const ctxAns = await h.flow.context({ schema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet: WALLET });
  assert.equal(ctxAns.fee_payer, PAYER); assert.equal(ctxAns.fee, '10000'); assert.equal(ctxAns.blockhash.hash, V.cases['harvest-9'].blockhash);
  const out = await h.flow.sponsoredSubmit(bodyOf('harvest-9'), { ip: '203.0.113.5' });
  assert.equal(out.status, 'submitted'); assert.equal(out.sponsored, true); assert.equal(out.name, 'Harvest');
  assert.deepEqual(h.calls, ['getLatestBlockhash', 'getMultipleAccounts', 'getBalance', 'simulateTransaction', 'getBalance', 'sendTransaction']);
  assert.equal(h.sims.length, 1); assert.equal(h.sent.length, 1);
  assert.equal(h.sims[0][1].sigVerify, true); assert.deepEqual(h.sims[0][1].accounts.addresses, [PAYER]);
  const tx = parseTransaction(Buffer.from(h.sent[0], 'base64'));
  assert.equal(encode(tx.signatures[0]), out.signature, 'the transaction id is the pool payer\'s signature');
  assert.deepEqual([...tx.signatures[0]], [...standIn(tx.message)]);
  assert.equal(Buffer.from(tx.signatures[1]).toString('base64'), V.cases['harvest-9'].session_sig_b64, 'the session key\'s signature unchanged');
  const snap = h.book.snapshot();
  assert.equal(snap.acts.used.count, 1); assert.equal(snap.acts.used.lamports, 10_000); assert.equal(snap.used.count, 0, 'no Join counted');
  assert.equal(snap.left.lamports, 100_000_000 - 10_000, 'the shared SOL cap');
  assert.equal(snap.acts.used.networks, 1); assert.ok(!JSON.stringify(snap).includes('203.0.113.5') && !JSON.stringify(snap).includes(WALLET), 'no address, no key in the metrics');
  assert.ok(!JSON.stringify(h.store.state).includes('203.0.113.5'), 'nor in the state file');
  // the status route answers for it; the same bytes again are refused (nothing more counted)
  assert.equal((await h.flow.status({ schema: DEVNET_ACT_STATUS_SCHEMA, signature: out.signature })).status, 'confirmed');
  await code(h.flow.sponsoredSubmit(bodyOf('harvest-9')), 'LocalActMessageUsed');
  assert.equal(h.book.snapshot().acts.used.count, 1); assert.equal(h.sent.length, 1);
});

test('a fee-paid WideHarvest and Build: the same path (the wide holding and its province read in the same call)', async () => {
  const h = chain();
  assert.equal((await h.flow.sponsoredSubmit(bodyOf('wide-harvest-9'))).status, 'submitted');
  assert.equal((await h.flow.sponsoredSubmit(bodyOf('build-9'))).status, 'submitted');
  assert.equal(h.sent.length, 2); assert.equal(h.book.snapshot().acts.used.count, 2);
});

test('refusals before anything is held or sent: off, not on the list, rent, a foreign payer, the wallet as actor, a changed command, a bad signature', async () => {
  const off = chain({ sponsorOn: false });
  assert.deepEqual(off.flow.info().actions, { sponsored: false, route: 'act', commands: [] });
  const e0 = await code(off.flow.sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActOff');
  assert.ok(e0 instanceof RouteError); assert.equal(e0.status, 403);
  await code(off.flow.context({ schema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet: WALLET }), 'SponsorActOff');
  const h = chain();
  for (const [name, want] of [['PlaceHome', 'SponsorActPaysRent'], ['FileTicket', 'SponsorActPaysRent'], ['WideClaim', 'SponsorActPaysRent'], ['FileOutpost', 'SponsorActPaysRent'],
    ['Join', 'SponsorActNotAllowed'], ['SetSession', 'SponsorActNotAllowed'], ['Depart', 'SponsorActNotAllowed'], ['__proto__', 'SponsorActNotAllowed']]) {
    const e = await code(h.flow.sponsoredSubmit(bodyOf('harvest-9', { over: { name } })), want);
    assert.equal(e.status, 403); assert.match(e.message, /wallet-paid/);
  }
  await code(chain({ payers: [encode(new Uint8Array(32).fill(0x56))] }).flow.sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActPayer');
  // the wallet signing as actor (a two-signer message whose actor is the wallet): not a session act
  const asWallet = sponsoredActMessage(localActMessage(localActIntent(V.cases['harvest-9'].body, { wallet: WALLET }), PINS, V.cases['harvest-9'].blockhash).message, { programId: PROGRAM, wallet: WALLET, session: SESSION, feePayer: PAYER });
  await code(h.flow.sponsoredSubmit({ ...bodyOf('harvest-9'), wallet: SESSION, transaction_b64: Buffer.from(wireTransaction(asWallet, [new Uint8Array(64), new Uint8Array(64)])).toString('base64') }), 'SponsorActNotSession');
  // the stated command is not the signed one (Build item 1 vs the signed item 0); a signature by another key; a one-signer transaction
  await code(h.flow.sponsoredSubmit(bodyOf('build-9', { over: { fields: { item: 1 } } })), 'LocalActMessageMismatch');
  const bad = Buffer.from(V.cases['harvest-9'].session_sig_b64, 'base64'); bad[5] ^= 1;
  await code(h.flow.sponsoredSubmit(bodyOf('harvest-9', { sig: bad })), 'LocalActSigner');
  await code(h.flow.sponsoredSubmit(bodyOf('harvest-10', { sig: Buffer.from(V.cases['harvest-9'].session_sig_b64, 'base64') })), 'LocalActSigner');
  // a session "key" that is no curve point (32 bytes of 0xff): a bad signature, not a crash
  const offCurve = encode(new Uint8Array(32).fill(0xff));
  const offMsg = sponsoredActMessage(localActMessage(localActIntent(V.cases['harvest-9'].body, { wallet: WALLET }), PINS, V.cases['harvest-9'].blockhash).message, { programId: PROGRAM, wallet: WALLET, session: offCurve, feePayer: PAYER });
  await code(h.flow.sponsoredSubmit(bodyOf('harvest-9', { message: offMsg })), 'LocalActSigner');
  await code(h.flow.sponsoredSubmit({ ...bodyOf('harvest-9'), extra: 1 }), 'LocalActInvalid');
  await code(h.flow.sponsoredSubmit({ ...bodyOf('harvest-9'), schema: 'frontier-devnet-play-act-submit-v1' }), 'LocalActInvalid');
  assert.equal(h.sent.length + h.sims.length, 0, 'nothing simulated or sent');
  assert.deepEqual(h.book.snapshot().acts.used, { count: 0, lamports: 0, wallets: 0, networks: 0 });
  assert.equal(h.book.snapshot().acts.inFlight.count, 0);
});

test('the Citizen\'s own bytes decide the session: another device\'s key, an expired session — refused before the book, nothing sent', async () => {
  const other = chain({ citizen: citizenBytes({ session: encode(new Uint8Array(32).fill(0x31)) }) });
  const e = await code(other.flow.sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActNotSession');
  assert.match(e.message, /another device/);
  const expired = chain({ citizen: citizenBytes({ expiry: BigInt(NOW / 1000) }) });
  await code(expired.flow.sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActSessionExpired');
  for (const h of [other, expired]) { assert.equal(h.sent.length + h.sims.length, 0); assert.equal(h.book.snapshot().acts.sinceStart.reserved, 0); }
});

test('the simulation decides the money: a failed act or one that would make the payer pay rent is refused, the hold given back, the bytes may be sent again later', async () => {
  const failing = chain({ simErr: { InstructionError: [3, { Custom: 6 }] } });
  const e = await code(failing.flow.sponsoredSubmit(bodyOf('harvest-9')), 'LocalActRejected');
  assert.ok(e instanceof LocalActError); assert.deepEqual(e.detail.logs, ['Program log: refused']);
  const rent = chain({ moves: SPONSORED_ACT_FEE + 2_039_280 });
  const r = await code(rent.flow.sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActPaysRent');
  assert.equal(r.status, 403); assert.equal(r.extra.moved, String(SPONSORED_ACT_FEE + 2_039_280));
  for (const h of [failing, rent]) {
    assert.equal(h.sent.length, 0);
    const s = h.book.snapshot().acts;
    assert.equal(s.used.count, 0); assert.equal(s.inFlight.count, 0); assert.equal(s.sinceStart.released, 1);
  }
  // given back: the same bytes are not "used" on this gateway (nothing left it), so a later try goes through the checks again
  await code(rent.flow.sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActPaysRent');
  assert.equal(rent.sims.length, 2);
});

test('another order of the same payer lands while this one is measured: it is measured again and goes out at its own cost; a drain is refused all the same', async () => {
  const lamportsMore = (r, more, slot) => ({ result: { context: { slot: slot ?? r.result.context.slot }, value: r.result.value + more } });
  for (const [what, disturb] of [
    ['it landed between the first reading and the simulation', (m, p, n, r) => (m === 'getBalance' && n === 1 ? lamportsMore(r, 10_000) : r)],
    ['the simulation\'s node is ahead of the one that reads', (m, p, n, r) => (m === 'getBalance' && n <= 2 ? lamportsMore(r, 10_000, 90) : r)]]) {
    const h = chain(), n = {};
    const flow = h.flowWith(async (m, p) => { n[m] = (n[m] ?? 0) + 1; return disturb(m, p, n[m], await h.rpc(m, p)); });
    assert.equal((await flow.sponsoredSubmit(bodyOf('harvest-9'))).status, 'submitted', what);
    assert.deepEqual([h.sims.length, h.sent.length, h.store.state.sponsorJoin.acts.lamports], [2, 1, SPONSORED_ACT_FEE], what);
  }
  const drain = chain({ moves: 900_000 }); let n = 0;   // (the balance moves around every reading)
  const flow = drain.flowWith(async (m, p) => { const r = await drain.rpc(m, p); return m === 'getBalance' ? lamportsMore(r, n++ * 1_000) : r; });
  await code(flow.sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActPaysRent');
  assert.deepEqual([drain.sims.length, drain.sent.length, drain.book.snapshot().acts.used.count], [3, 0, 0]);
});

test('fail closed: when the book cannot be written nothing is sent (503 SponsorActBookUnavailable)', async () => {
  const store = memStore(); store.fail = true;
  const h = chain({ store });
  const e = await code(h.flow.sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActBookUnavailable');
  assert.equal(e.status, 503); assert.equal(h.sent.length, 0); assert.equal(h.book.snapshot().acts.used.count, 0);
  store.fail = false;
  assert.equal((await h.flow.sponsoredSubmit(bodyOf('harvest-9'))).status, 'submitted', 'a retry of the same bytes after the write works');
});

test('a restart: an act is written down before its bytes leave, so the same bytes stay refused, the book counts one, and its status is answered', async () => {
  const h = chain(); let atSend = null;
  const flow = h.flowWith((m, p) => { if (m === 'sendTransaction') atSend = JSON.parse(h.store.file); return h.rpc(m, p); });
  const { signature } = await flow.sponsoredSubmit(bodyOf('harvest-9'));
  assert.deepEqual(Object.values(atSend.playSent).map(e => [e.signature, e.name, e.at]), [[signature, 'Harvest', NOW]], 'in the file before the send');
  assert.equal(atSend.sponsorJoin.acts.count, 1, 'and counted in the same save');
  assert.ok(!JSON.stringify(atSend.playSent).includes(WALLET), 'the player is not named in it');
  assert.doesNotThrow(() => validateRelayRecords({ quota: {}, invitesUsed: {}, relayPending: {}, ...atSend }), 'the loader takes the file');
  // stopped in that very moment, or later: the same
  for (const store of [memStore(atSend), restarted(h.store)]) {
    const next = chain({ store });
    assert.deepEqual((await code(next.flow.sponsoredSubmit(bodyOf('harvest-9')), 'LocalActMessageUsed')).detail, { signature });
    assert.equal(next.sent.length, 0); assert.equal(next.book.snapshot().acts.used.count, 1);
    assert.equal((await next.flow.status({ schema: DEVNET_ACT_STATUS_SCHEMA, signature })).status, 'confirmed');
    assert.equal((await next.flow.sponsoredSubmit(bodyOf('harvest-10'))).status, 'submitted');
  }
});

// ---- launch lane 2: an order that never reached the chain ------------------------------------------------------------------
// The page sends nothing more while it does not know what became of the last order. One that was lost was `pending` for good, and
// that browser stood still. `expired` lets the player order again, and pay again: it is said only when the lost one can never
// land any more. The blockhash here is of the block at slot 90 and good up to block 300, which is the one at slot 240 when no
// slot is skipped.
const LANDED = { slot: 241, confirmationStatus: 'confirmed', err: null }, LATE = { slot: 90, confirmationStatus: 'finalized', err: null }, AFTER = { ...LATE, slot: 241 };
/** The orders a page sends: an act (a request for a village, or a harvest), a march, and a departure over the border; the player's own wallet pays, or the operator. → `post` (on the blockhash number `n`), who answers for it with which `code`s, the accounts it is checked against. (The operator's marches: fixed vectors too, those of frontier-march-sponsor.test.mjs.) */
const KINDS = ['own', 'operator', 'own march', 'operator march', 'own departure', 'operator departure'], ACTS = KINDS.slice(0, 2), MARCHES = JSON.parse(readFileSync(new URL('./fixtures/march-sponsor-vectors.json', import.meta.url), 'utf8'));
function orderOf(kind) {
  const [who, what] = kind.split(' '), own = who === 'own' ? ownWallet() : null, wallet = own?.wallet ?? WALLET, hash = n => V.cases[`harvest-${n}`].blockhash;
  if (!what) {
    const act = { name: 'FileTicket', subject: { sites: [RIM] }, fields: { sites: [RIM] } };
    return { own, wallet, name: own ? act.name : 'Harvest', route: DEVNET_ACT_ROUTES.status, schema: DEVNET_ACT_STATUS_SCHEMA, code: 'LocalAct', rows: own?.rows, post: (f, n = 9) => (own ? f.submit(own.order(act, hash(n))) : f.sponsoredSubmit(bodyOf(`harvest-${n}`))) };
  }
  const march = what === 'march', at = A.of('Citizen', { wallet }), pins = { ...PINS, wallet, rulesetHash: 'c3'.repeat(32) }, vector = n => MARCHES.cases[`${march ? 'depart' : 'expedition'}-${n}`], { body } = vector(9);
  const { proposal, ...scope } = { ...body.request, wallet, payer: wallet }, request = march ? null : { ...scope, proposal: canonicalDepartProposal(scope) };
  const home = march ? RIM : hostHome(request.host), land = march ? body.subject.province : { p: Number(request.standing.p), q: Number(request.standing.q) };
  const record = (magic, size, { p, q, site = null }) => { const b = Buffer.alloc(size); b.write(magic, 0, 'latin1'); b.writeBigUInt64LE(1n, 8); b.writeInt16LE(p, 64); b.writeInt16LE(q, 66); if (site !== null) { b[68] = site; b.set(decode(at), 72); } return b; };
  const season = Buffer.alloc(SEASON_MARCH.SIZE); season.write(SEASON_MARCH.MAGIC, 0, 'latin1'); season.writeBigUInt64LE(1n, 8); season.writeBigUInt64LE(20_000n, SEASON_MARCH.MARCH_FEE); season.writeBigUInt64LE(50_000n, SEASON_MARCH.SEAL_BOND);
  season.writeUInt32LE(1_000, SEASON_MARCH.MIN_REVEAL_PRIORITY_MILLI); season.writeUInt32LE(200_000, SEASON_MARCH.REVEAL_CU_LIMIT); season.writeUInt32LE(65_536, SEASON_MARCH.REVEAL_LOADED_LIMIT);
  const wire = (message, sigs) => ({ transaction_b64: Buffer.from(wireTransaction(message, sigs)).toString('base64') });
  const post = (f, n = 9) => {
    if (!own) { const c = vector(n); return f.sponsoredMarchSubmit({ schema: DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA, wallet, ...c.body, ...wire(Buffer.from(c.message_b64, 'base64'), [new Uint8Array(64), Buffer.from(c.session_sig_b64, 'base64')]) }); }
    return march ? f.marchSubmit({ schema: DEVNET_MARCH_SUBMIT_SCHEMA, ...body, ...wire(localMarchMessage(localMarchIntent(body), pins, hash(n)), [own.sig]) })
      : f.expeditionSubmit({ schema: DEVNET_EXPEDITION_SUBMIT_SCHEMA, request, blockhash: hash(n), ...wire(departUnsignedMessage({ request, blockhash: hash(n) }).message, [own.sig]) });
  };
  return { own, wallet, name: march ? 'Depart' : 'ExpeditionDepart', code: 'LocalMarch', post, chain: { limits: limitsOf({ sponsorMarches: true }), over: { devnetPlayRulesetHash: pins.rulesetHash, sponsorMarches: true } },
    ...(march ? { route: DEVNET_MARCH_ROUTES.status, schema: DEVNET_MARCH_STATUS_SCHEMA } : { route: DEVNET_EXPEDITION_ROUTES.status, schema: DEVNET_EXPEDITION_STATUS_SCHEMA }),
    rows: [own?.rows[0] ?? row(citizenBytes({ session: MARCHES.session })), row(record('PSF1HOLD', 1280, home)), row(record('PSF1PROV', 4096, land)), row(season)] };
}
/** An order sent (`KINDS`), and nodes that answer as `say` tells them: `sig` one [slot, what it knows of the order, of the block's others, of those of the first block too late] a look (the last one stays), `not` the one of them it does not know, `final` [slot, height] of the newest final block, `block` the others, `parents` those of the blocks before it, `after` those of the blocks too late, `list` the slots from the block on. Every question is 10 s after the last one. `between`: after the gateway gave out the blockhash it was started again, and so the nodes answer the new one when the order comes: `knows` [slot, whether they know the order's blockhash], `latest` one [slot, the last block it is good for] a read of the latest one (the last one stays); a function answers itself; `context`: somebody asked the new one for a blockhash just before. */
async function sentAndLost(kind, { between = null } = {}) {
  const order = orderOf(kind), { own, wallet, code: refusal } = order, asked = [], before = [], say = {}, clock = { t: NOW }, then = { knows: [99, true], latest: [[100, 310]], context: false, ...between }, newest = [...then.latest], at = between ? newest.at(-1)[0] ?? 100 : 90;
  let stopped = false;
  const node = next => async (m, p, o) => {
    if (stopped && (m === KNOWS || (m === FINAL && p[0].commitment !== 'finalized'))) {
      before.push([m, p, o, Date.now()]);
      const as = m === KNOWS ? then.knows : newest.length > 1 ? newest.shift() : newest[0]; if (typeof as === 'function') return as();
      const [slot, value] = as;
      return { result: { context: { slot }, value: m === KNOWS ? value : { blockhash: PAYER, lastValidBlockHeight: value } } };
    }
    const reads = { [STATUS]: () => { const [slot, s, other = null, after = null] = say.sig.length > 1 ? say.sig.shift() : say.sig[0]; return { context: { slot }, value: p[0].map((x, i) => (i === 0 ? s : x === say.not || !p[1]?.searchTransactionHistory ? null : x[0] === 'z' ? after : other)) }; },   // (without its history a node knows none of the others)
      [LIST]: () => say.list ?? Array.from({ length: p[1] }, (_, i) => p[0] + i),
      [FINAL]: () => ({ context: { slot: say.final[0] }, value: { blockhash: WALLET, lastValidBlockHeight: say.final[1] + 150 } }), [BLOCK]: () => ({ parentSlot: p[0] - 2, blockHeight: p[0] + 60, signatures: p[0] === at ? say.block : p[0] > at ? say.after[p[0] - at - say.good - 1] ?? [] : say.parents[(at - 2 - p[0]) / 2] ?? [] }) };
    if (order.rows && m === 'getMultipleAccounts') return { result: { context: { slot: 91 }, value: order.rows.slice(0, p[0].length) } };
    if (m === 'getMinimumBalanceForRentExemption') return { result: 3_229_440 };
    if (m === FINAL && p[0].commitment !== 'finalized') return { result: { context: { slot: 90 }, value: { blockhash: V.cases['harvest-9'].blockhash, lastValidBlockHeight: 300 } } };
    if (!Object.hasOwn(reads, m)) return next(m, p, o);
    asked.push([m, p, o]);
    const down = say.down[`${m} ${asked.filter(a => a[0] === m).length}`];
    return down ? down() : { result: reads[m]() };
  };
  let h = chain({ now: () => clock.t, ...order.chain }), flow = h.flowWith(node(h.rpc)); const context = () => flow.context({ schema: own ? DEVNET_ACT_CONTEXT_SCHEMA : DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet });
  await context();
  if (between) { stopped = true; h = chain({ store: restarted(h.store), now: () => clock.t, ...order.chain }); flow = h.flowWith(node(h.rpc)); if (then.context) await context(); }
  const { post } = order;
  const { signature } = await post(flow); assert.equal(h.sent.length, 1); if (!between) assert.ok(!h.calls.includes(KNOWS), 'an order on a blockhash that was handed out here asks for nothing more');
  /** What the route says, as the page asks for it. */
  const ask = async (over = {}, f = flow, after = 10_000) => {
    Object.assign(say, { sig: [[95, null]], final: [63, 123], block: ['a', 'b', 'c'], parents: [], not: null, after: [['z1', 'z2']], list: null, good: 150, down: {} }, over); say.sig = [...say.sig]; asked.length = 0; clock.t += after;
    const r = await devnetPlayRoutes[order.route]({ devnetPlay: f }, { json: async () => ({ schema: order.schema, signature }), surface: 'public', ip: '203.0.113.5' });
    assert.equal(r.status, 200); return r.body;
  };
  /** The next gateway, over what this one saved (or `store`). */
  const next = (store = restarted(h.store)) => { const n = chain({ store, now: () => clock.t, ...order.chain }); return n.flowWith(node(n.rpc)); };
  /** What was written down of it for its proof. */
  const kept = () => Object.fromEntries(Object.entries(Object.values(JSON.parse(h.store.file).playSent)[0]).filter(([k]) => ['slot', 'lastValid', 'spare'].includes(k)));
  return { ...h, flow, post, ask, asked, before, kept, next, signature, refusal, reads: () => asked.map(a => a[0]) };
}
const KNOWS = 'isBlockhashValid', STATUS = 'getSignatureStatuses', FINAL = 'getLatestBlockhash', BLOCK = 'getBlock', LIST = 'getBlocksWithLimit', LATE_READS = [STATUS, FINAL, BLOCK, LIST, BLOCK, STATUS];
/** What the nodes say when it can never land any more; `n`: the blockhash the proof stands on is of so many blocks later; `spare`: and it may land so many after that one's end. */
const gone = (n = 0, spare = 0) => ({ sig: [[273 + n + spare, null]], final: [241 + n + spare, 301 + n + spare] }), goneLongAgo = (n = 0, spare = 0) => ({ good: 150 + spare, sig: [[9_000, null], [9_000, null, { ...LATE, slot: 90 + n }, { ...AFTER, slot: 241 + n + spare }]], final: [8_960, 701 + n + spare] }), GONE = gone(), GONE_LONG_AGO = goneLongAgo();

test('an order that never reached the chain: `expired` once it can never land any more, never before; also from the next gateway, over the saved file', async () => {
  for (const kind of KINDS) for (const again of [false, true]) {
    for (const [what, say, want, reads] of [
      ['just sent', {}, 'pending', [STATUS]],
      ['too young for a proof', { ...GONE, sig: [[239, null]] }, 'pending', [STATUS]],
      ['the newest final block is one it could still be in', { sig: [[273, null]], final: [240, 300] }, 'pending', [STATUS, FINAL]],
      ['slots were skipped: it is good for longer than 150 of them', { sig: [[290, null]], final: [258, 299] }, 'pending', [STATUS, FINAL]],
      ['it landed in the last block it could', { ...GONE, sig: [[273, LANDED]] }, 'confirmed', [STATUS]],
      ['it failed on the chain', { ...GONE, sig: [[273, { ...LANDED, err: { InstructionError: [2, { Custom: 1 }] } }]] }, 'failed', [STATUS]],
      ['a node that is behind the final block, or may stand on a side branch', { ...GONE, sig: [[272, null]] }, 'pending', [STATUS, FINAL]],
      ['the last slot at which every node still knows it', { sig: [[390, null]], final: [358, 418] }, 'expired', [STATUS, FINAL]],
      ['one more, and what it knows of back then could be from its short memory', { sig: [[391, null]], final: [358, 418] }, 'pending', [STATUS, FINAL]],
      ['the last slot at which it could', { ...GONE_LONG_AGO, final: [8_960, 700] }, 'pending', [STATUS, FINAL]],
      ['and the first at which it is from its history', GONE_LONG_AGO, 'expired', LATE_READS],
      ['long ago, nobody has asked before, and a block is final two slots later', { ...GONE_LONG_AGO, final: [8_998, 8_000] }, 'expired', LATE_READS],
      ['the last look is answered by a node that is not so far', { ...GONE_LONG_AGO, sig: [[9_000, null], [8_000, null, LATE, AFTER]] }, 'pending', LATE_READS],
      ['long ago, and it does not know ONE of that block', { ...GONE_LONG_AGO, not: 'b' }, 'pending', LATE_READS],
      ['long ago, and it does not know ONE of the first block too late', { ...GONE_LONG_AGO, not: 'z1' }, 'pending', LATE_READS],
      ['long ago, and a node that has forgotten', { ...GONE_LONG_AGO, sig: [[9_000, null]] }, 'pending', LATE_READS],
      ['long ago, and a node that lost what came after that block', { ...GONE_LONG_AGO, sig: [[9_000, null], [9_000, null, LATE]] }, 'pending', LATE_READS],
      ['long ago, and a node that knows only what came later', { ...GONE_LONG_AGO, sig: [[9_000, null], [9_000, null, null, AFTER]] }, 'pending', LATE_READS],
      ['long ago, and the list of blocks has a hole: the 152nd in it is a later one', { ...GONE_LONG_AGO, list: Array.from({ length: 155 }, (_, i) => (i < 20 ? 90 + i : 91 + i)), after: [[], ['z']] }, 'pending', [STATUS, FINAL, BLOCK, LIST, BLOCK]],
      ['long ago, and the list ends before it', { ...GONE_LONG_AGO, list: Array.from({ length: 151 }, (_, i) => 90 + i) }, 'pending', [STATUS, FINAL, BLOCK, LIST]],
      ['long ago, and the first block too late had nothing in it: the next one has', { ...GONE_LONG_AGO, sig: [[9_000, null], [9_000, null, LATE, { ...AFTER, slot: 242 }]], after: [[], ['z']] }, 'expired', [STATUS, FINAL, BLOCK, LIST, BLOCK, BLOCK, STATUS]],
      ['long ago, and four of them in a row had nothing', { ...GONE_LONG_AGO, after: [] }, 'pending', [STATUS, FINAL, BLOCK, LIST, BLOCK, BLOCK, BLOCK, BLOCK]],
      ['long ago, and what it knows is of another block', { ...GONE_LONG_AGO, sig: [[9_000, null], [9_000, null, { ...LATE, slot: 91 }, AFTER]] }, 'pending', LATE_READS],
      ['long ago, and the block had nothing else in it: one before it does', { ...GONE_LONG_AGO, sig: [[9_000, null], [9_000, null, { ...LATE, slot: 86 }, AFTER]], block: [], parents: [[], ['x', 'y']] }, 'expired', [STATUS, FINAL, BLOCK, BLOCK, BLOCK, LIST, BLOCK, STATUS]],
      ['the same, and the node does not know those', { ...GONE_LONG_AGO, sig: [[9_000, null], [9_000, null, null, AFTER]], block: [], parents: [['x', 'y']] }, 'pending', [STATUS, FINAL, BLOCK, BLOCK, LIST, BLOCK, STATUS]],
      ['long ago, and four blocks in a row had nothing in them', { ...GONE_LONG_AGO, block: [], parents: [[], [], [], ['x']] }, 'pending', [STATUS, FINAL, BLOCK, BLOCK, BLOCK, BLOCK]],
      ['long ago, and the last look is answered by a node that is behind', { ...GONE_LONG_AGO, sig: [[9_000, null], [8_991, null, LATE, AFTER]] }, 'pending', LATE_READS],
      ['long ago, and it landed', { ...GONE_LONG_AGO, sig: [[9_000, null], [9_000, LANDED, LATE, AFTER]] }, 'confirmed', LATE_READS],
      ['nobody can have it, now or later', GONE, 'expired', [STATUS, FINAL]],
      ['the same, nobody has asked before, and a block is final two slots later', { ...GONE, final: [271, 331] }, 'expired', [STATUS, FINAL]],
      ['and a slot was skipped: the first block too late for it may be the one at 242', { ...GONE, final: [271, 330] }, 'pending', [STATUS, FINAL]],
      ['more blocks than slots, which cannot be', { sig: [[272, null]], final: [271, 9_000] }, 'pending', [STATUS, FINAL]],
    ]) {
      const h = await sentAndLost(kind), flow = again ? h.next() : h.flow, name = `${kind}${again ? ', after a restart' : ''}: ${what}`;
      const answer = await h.ask(say, flow);
      assert.equal(answer.status, want, name); assert.deepEqual(h.reads(), reads, name);
      for (const [i, p] of h.asked.filter(a => a[0] === FINAL).map(a => a[1]).entries()) assert.deepEqual([i, p], [0, [{ commitment: 'finalized' }]]);
      for (const [i, p] of h.asked.filter(a => a[0] === BLOCK && a[1][0] <= 90).map(a => a[1]).entries()) assert.deepEqual(p, [90 - 2 * i, { transactionDetails: 'signatures', rewards: false, maxSupportedTransactionVersion: 0, commitment: 'finalized' }]);
      for (const [, p] of h.asked.filter(a => a[0] === LIST)) assert.deepEqual(p, [90, 155, { commitment: 'finalized' }]);
      if (want !== 'expired') continue;
      assert.deepEqual(answer, { signature: h.signature, status: 'expired', context_slot: say.sig.at(-1)[0] });
      assert.deepEqual([await h.ask({}, flow), h.reads()], [answer, []], 'that is for good: the chain is not asked again');
      await code(h.post(flow), `${h.refusal}MessageUsed`);   // (the lost bytes themselves never leave a second time)
    }
  }
});

test('an order that never reached the chain, asked about in time and again later: the later proof stands on the later final block', async () => {
  for (const kind of KINDS) {
    // (a node that is between the two may know the block that is too late from its short memory, and have lost the ones before)
    const h = await sentAndLost(kind); assert.equal((await h.ask({ ...GONE, sig: [[272, null]] })).status, 'pending');
    assert.equal((await h.ask({ ...GONE_LONG_AGO, sig: [[9_000, null], [8_000, null, LATE, AFTER]] })).status, 'pending'); assert.deepEqual(h.reads(), LATE_READS);
    assert.equal((await h.ask(GONE_LONG_AGO)).status, 'expired'); assert.deepEqual(h.reads(), [STATUS, STATUS]);
  }
});

test('an order that never reached the chain: a read that fails, is late or makes no sense leaves it `pending`; one time to wait for all of them', async () => {
  const bad = [() => { throw new Error('429'); }, () => { throw Object.assign(new Error('busy'), { code: 'RpcBusy', retryInMs: 2_000 }); }, () => ({ error: { code: -32601, message: 'Method not found' } }), () => null, () => ({ result: null }), () => ({ result: 0 }),
    () => ({ result: { context: { slot: '9000' }, value: { lastValidBlockHeight: 9_000 } } }), () => ({ result: { context: { slot: 9_000 }, value: { lastValidBlockHeight: '9000' } } }), () => ({ result: { context: { slot: 9_000 }, value: [null, LATE] } }), () => ({ result: { signatures: [7] } }), () => ({ result: { signatures: [] } }), () => ({ result: { signatures: [], parentSlot: 90 } })];
  for (const kind of KINDS) {
    const h = await sentAndLost(kind);
    for (const [k, read] of [FINAL, BLOCK, LIST, BLOCK, STATUS].entries()) for (const [i, down] of bad.entries()) {   // (the second block: the one too late, once the first is known)
      const answer = await h.ask({ ...GONE_LONG_AGO, down: { [read === STATUS ? `${STATUS} 2` : `${read} 1`]: down } });
      assert.deepEqual(answer, { signature: h.signature, status: 'pending', context_slot: 9_000 }, `${kind}, ${k} ${read}, ${i}`);
    }
    for (const down of [...bad.slice(0, 7), bad[8]]) await assert.rejects(h.ask({ ...GONE, down: { [`${STATUS} 1`]: down } }), e => e.status === 503 && e.code === `${h.refusal}RpcUnavailable` && e.extra.retryIn > 0);   // (as before: no answer at all)
    const all = await sentAndLost(kind); assert.equal((await all.ask(GONE_LONG_AGO)).status, 'expired'); assert.equal(all.asked.length, 6);
    assert.equal(new Set(all.asked.map(([, , o]) => o.deadline)).size, 1); assert.deepEqual(new Set(all.asked.map(([, , o]) => o.priority)), new Set([2]));
  }
});

test('an order that never reached the chain: who asks again and again, or many at once, costs the RPC what one question does', async () => {
  for (const kind of KINDS) {
    // (one read of the newest final block for everybody in 1.5 s, and none any more once it is past the order's last block)
    const h = await sentAndLost(kind), soon = { sig: [[250, null]], final: [240, 300] };
    assert.deepEqual([(await Promise.all(Array.from({ length: 40 }, (_, i) => h.ask(soon, h.flow, i ? 0 : 10_000)))).every(a => a.status === 'pending'), h.reads().filter(m => m === FINAL).length], [true, 1]);
    for (const [after, reads] of [[1_499, [STATUS]], [1, [STATUS, FINAL]]]) { await h.ask(soon, h.flow, after); assert.deepEqual(h.reads(), reads); }
    await h.ask({ ...GONE, sig: [[272, null]] }); await h.ask({ ...GONE, sig: [[272, null]] }); assert.deepEqual(h.reads(), [STATUS]);
    assert.equal((await h.ask({ ...GONE, final: [0, 0] })).status, 'expired'); assert.deepEqual(h.reads(), [STATUS]);
    // (one that nobody can prove, because the node has no history: the second look once in 10 s, and the blocks only until they are known)
    const old = await sentAndLost(kind), forgot = { ...GONE_LONG_AGO, sig: [[9_000, null]] };
    await Promise.all(Array.from({ length: 40 }, (_, i) => old.ask(forgot, old.flow, i ? 0 : 10_000))); assert.deepEqual([old.reads().filter(m => m === BLOCK).length, old.reads().filter(m => m === LIST).length, old.reads().filter(m => m === STATUS).length], [2, 1, 41]);
    for (const [after, reads] of [[9_999, [STATUS]], [1, [STATUS, STATUS]], [5_000, [STATUS]]]) { assert.equal((await old.ask(forgot, old.flow, after)).status, 'pending'); assert.deepEqual(old.reads(), reads); }
    assert.equal((await old.ask(GONE_LONG_AGO)).status, 'expired');
    // (of a block with many transactions, 20 from all over it: not every archive keeps the votes that most of them are)
    const big = await sentAndLost(kind); assert.equal((await big.ask({ ...GONE_LONG_AGO, block: Array.from({ length: 1_999 }, (_, i) => `t${i}`) })).status, 'expired');
    assert.deepEqual(big.asked.at(-1)[1][0], [big.signature, ...Array.from({ length: 20 }, (_, i) => `t${i * 100}`), 'z1', 'z2']);
  }
});

// (its blockhash is of the block at slot 90 and good up to block 300, as above; the latest one when it comes is of the block at slot 100, and good up to block 310)
test('an order that never reached the chain, whose gateway was started again while the wallet\'s window was open: `expired` too, by a newer blockhash than its own; a little later, never too soon', async () => {
  for (const kind of KINDS) for (const again of [false, true]) for (const [what, say, want, reads] of [
    ['it landed in the last block it could', { ...GONE, sig: [[273, { ...LANDED, slot: 240 }]] }, 'confirmed', [STATUS]],
    ['where one whose blockhash was handed out here is proven lost', GONE, 'pending', [STATUS, FINAL]],
    ['the newest final block is the last one that takes the newer blockhash', { ...gone(10), final: [250, 310] }, 'pending', [STATUS, FINAL]],
    ['a node that is behind the final block', { ...gone(10), sig: [[282, null]] }, 'pending', [STATUS, FINAL]],
    ['nobody can have it, now or later', gone(10), 'expired', [STATUS, FINAL]],
    ['long ago, and a node that has forgotten', { ...goneLongAgo(10), sig: [[9_000, null]] }, 'pending', LATE_READS],
    ['long ago, and it landed', { ...goneLongAgo(10), sig: [[9_000, null], [9_000, LANDED, { ...LATE, slot: 100 }, { ...AFTER, slot: 251 }]] }, 'confirmed', LATE_READS],
    ['long ago, and nobody has it', goneLongAgo(10), 'expired', LATE_READS],
  ]) {
    const h = await sentAndLost(kind, { between: {} }), flow = again ? h.next() : h.flow, name = `${kind}${again ? ', after one more restart' : ''}: ${what}`, answer = await h.ask(say, flow);
    assert.equal(answer.status, want, name); assert.deepEqual(h.reads(), reads, name); assert.deepEqual(h.kept(), { slot: 100, lastValid: 310 });
    // (two reads before it left, and no more)
    assert.deepEqual(h.before.map(([m, p]) => [m, p]), [[KNOWS, [V.cases['harvest-9'].blockhash, { commitment: 'confirmed' }]], [FINAL, [{ commitment: 'confirmed' }]]]);
    for (const [, , o, t] of h.before) { assert.deepEqual([Object.keys(o).sort(), o.priority], [['deadline', 'priority'], 2]); assert.ok(o.deadline > t && o.deadline <= t + 2_000); }
    if (want === 'expired') await code(h.post(flow), `${h.refusal}MessageUsed`);
  }
});

const NO = [() => { throw new Error('429'); }, () => { throw Object.assign(new Error('busy'), { code: 'RpcBusy', retryInMs: 2_000 }); }, () => ({ error: { code: -32601, message: 'Method not found' } }), () => null, () => ({ result: null }), () => ({ result: 0 }), () => ({ result: {} })];
test('an order over a restart: a node may be behind and call an older blockhash than the order\'s own the latest; the order counts as good for as many blocks more as that node is slots behind, and for 400 when nobody can say', async () => {
  const known = (slot, value) => ({ knows: () => ({ result: { context: { slot }, value } }) });
  for (const kind of KINDS) for (const [between, slot, spare, reads = [KNOWS, FINAL]] of [
    [{ latest: [[99, 309]] }, 99, 0],
    [{ latest: [[95, 305], [100, 310]], context: true }, 100, 0, [FINAL, KNOWS, FINAL]],   // (not the one that is kept for the players who ask for a context)
    [{ knows: [90, true], latest: [[79, 289]] }, 79, 11],   // (just what it needs: its own blockhash is of slot 90, and good up to block 300)
    [{ latest: [[98, 308]] }, 98, 1], [{ knows: [217, true] }, 100, 117], [{ knows: [218, true] }, 100, 118], [{ knows: [1_100, true] }, 100, 1_000],
    [{ knows: [99, false] }, 100, 400],   // (it has run out, or that node is behind)
    ...[known(99, 'true'), known(99, null), known(null, true), known('99', true), known(undefined, true), { knows: () => ({ result: { value: true } }) }, ...NO.map(knows => ({ knows }))].map(odd => [odd, 100, 400]),
  ]) {
    const h = await sentAndLost(kind, { between }), n = slot - 90, name = `${kind}: ${JSON.stringify(between)} ${between.knows ?? ''}`, is = async (say, want, asks, flow) => { assert.deepEqual([(await h.ask(say, flow)).status, h.reads()], [want, asks], `${name}: ${JSON.stringify(say)}`); };
    assert.deepEqual([h.kept(), h.before.map(b => b[0])], [{ slot, lastValid: slot + 210 + spare, ...(spare ? { spare } : {}) }, reads], name);
    const end = slot + 150 + spare, landed = { ...LANDED, slot: end }, over = gone(n, spare), last = goneLongAgo(n, spare);   // (`end`: the last slot it could be in)
    await is({ ...over, sig: [[end - 1, null]] }, 'pending', [STATUS]);
    if (spare <= 117) {   // (so many blocks more, and the proof still comes within the 300 slots that every node remembers)
      await is({ ...over, final: [end, end + 60] }, 'pending', [STATUS, FINAL]); await is({ ...over, sig: [[end + 32, null]] }, 'pending', [STATUS, FINAL]);
      await is({ ...over, sig: [[end + 33, landed]] }, 'confirmed', [STATUS]); await is(over, 'expired', [STATUS, FINAL], h.next()); await is(over, 'expired', [STATUS]);
      continue;
    }
    await is(over, 'pending', [STATUS, FINAL]);   // (its blocks more are over, but by now a node may have forgotten what landed early: that it does not know the order is no proof)
    await is(goneLongAgo(n), 'pending', [STATUS, FINAL]); await is({ ...last, final: [8_960, 700 + n + spare] }, 'pending', [STATUS, FINAL]);
    await is({ ...last, sig: [[9_000, landed]] }, 'confirmed', [STATUS]); await is({ ...last, sig: [[9_000, null], [9_000, landed, ...last.sig[1].slice(2)]] }, 'confirmed', LATE_READS);
    await is({ ...last, not: 'z1' }, 'pending', [STATUS, STATUS]);   // (the blocks it has to know are read once; and by the first gateway only: the next one reads them itself)
    await is(last, 'expired', LATE_READS, h.next()); await is(last, 'expired', [STATUS, STATUS]);
  }
});

test('an act over a restart: when no newer blockhash can be read, that does not keep it here; it leaves, and stays `pending` as before', async () => {
  const latest = (slot, value) => () => ({ result: { context: { slot }, value } }), silent = () => new Promise(() => {});
  const bad = [...NO, latest('100', { blockhash: PAYER, lastValidBlockHeight: 310 }), latest(100, { blockhash: PAYER, lastValidBlockHeight: '310' }), latest(100, { blockhash: 'none', lastValidBlockHeight: 310 }), latest(100, null)];
  await Promise.all(ACTS.map(async kind => {
    const took = async list => {   // (that it was sent, `sentAndLost` looks itself)
      const t = Date.now();
      for (const [i, between] of list.entries()) { const h = await sentAndLost(kind, { between }); assert.deepEqual([h.kept(), (await h.ask(goneLongAgo(10, 400))).status, h.reads()], [{}, 'pending', [STATUS]], `${kind} ${i}`); }
      return Date.now() - t;
    };
    // (an RPC that says nothing holds it back for two seconds; one that has no answer, not at all)
    const refused = await took(bad.map(no => ({ latest: [no] }))), unheard = [await took([{ knows: silent }]), await took([{ latest: [silent] }])];
    assert.ok(refused < 10_000 && unheard.every(ms => ms >= 1_900 && ms < 10_000), `${kind}: ${refused} ms, ${unheard} ms`);
  }));
});

test('orders over a restart, many at once: the same bytes leave once, one read of the latest blockhash serves them all, the next order reads it again, and one that is refused asks for nothing', async () => {
  const own = ownWallet(), node = (h, rows) => (m, p) => (rows && m === 'getMultipleAccounts' ? { result: { context: { slot: 91 }, value: rows.slice(0, p[0].length) } } : m === KNOWS ? { result: { context: { slot: 90 }, value: true } } : h.rpc(m, p));
  for (const kind of KINDS.slice(0, 5)) {   // (of the operator's departures there are two vectors only)
    const order = orderOf(kind), h = chain(order.chain), all = [], flow = h.flowWith(async (m, p) => { all.push(m); return node(h, order.rows)(m, p); });
    const got = await Promise.allSettled([10, 10, 11].map(n => order.post(flow, n)));
    assert.deepEqual([got.map(r => r.value?.status ?? r.reason.code), h.sent.length, all.filter(m => m === FINAL).length], [['submitted', `${order.code}MessageUsed`, 'submitted'], 2, 1], kind);
    assert.deepEqual([(await order.post(flow, 12)).status, all.filter(m => m === FINAL).length], ['submitted', 2], kind);
  }
  const strangers = [[row(citizenBytes()), own.rows[1]], null].map(rows => { const h = chain({ citizen: citizenBytes({ session: encode(new Uint8Array(32).fill(0x31)) }) }), all = []; return [rows, all, h.flowWith(async (m, p) => { all.push(m); return node(h, rows)(m, p); })]; });
  await code(strangers[0][2].submit(own.order(V.cases['harvest-9'].body)), 'LocalActCitizen'); await code(strangers[1][2].sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActNotSession');
  for (const [, all] of strangers) assert.deepEqual(all, ['getMultipleAccounts']);
});

test('an act that never reached the chain, and the gateway does not know since when: `pending` for good, as before; without the file it does not know the act', async () => {
  for (const kind of ACTS) {
    // (a blockhash that was not handed out here, and no newer one could be read: how long it is good would be a guess, also when the gateway knows it of another one)
    for (const between of [{ latest: [NO[0]] }, { latest: [[95, 305], NO[0]], context: true }]) {
      const stranger = await sentAndLost(kind, { between });
      assert.deepEqual([(await stranger.ask(GONE)).status, stranger.reads()], ['pending', [STATUS]]);
    }
    // (the file of an older gateway: the signature, the name and the time only)
    const h = await sentAndLost(kind), old = JSON.parse(h.store.file);
    const [[digest, { sponsored, ...entry }]] = Object.entries(old.playSent);
    assert.deepEqual([entry, sponsored === true], [{ signature: h.signature, name: kind === 'own' ? 'FileTicket' : 'Harvest', at: NOW, slot: 90, lastValid: 300 }, kind === 'operator']);
    for (const broken of [{ slot: undefined, lastValid: undefined }, { lastValid: undefined }, { slot: undefined }]) {
      old.playSent = { [digest]: { ...entry, ...broken } };
      assert.deepEqual([(await h.ask(GONE, h.next(memStore(JSON.parse(JSON.stringify(old)))))).status, h.reads()], ['pending', [STATUS]]);
    }
    for (const broken of [undefined, { ...entry, lastValid: '300' }, { ...entry, lastValid: -1 }, { ...entry, spare: '400' }, { ...entry, spare: -1 }]) {   // (no file, or an entry that is none of ours)
      old.playSent = broken && { [digest]: broken };
      await assert.rejects(h.ask(GONE, h.next(memStore(JSON.parse(JSON.stringify(old))))), e => e.status === 404 && e.code === 'LocalActUnknownSignature'); assert.deepEqual(h.reads(), []);
    }
  }
});

// (what proves an old order lost takes reads of blocks, and the public devnet RPC allows few of them: whoever has many such orders waits for them one after the other)
test('old orders that never reached the chain: the blocks for them are read for one order of an address at a time, so everybody has a turn; the turn is given back whatever comes of it', async () => {
  const ways = ['operator', 'own march', 'own departure'].map(orderOf), orders = Array.from({ length: 7 }, (_, i) => ({ signature: encode(new Uint8Array(64).fill(i + 1)), name: ways[i % 3].name, at: NOW, slot: 90, lastValid: 300, ...(i % 3 ? { blockhash: V.cases['harvest-9'].blockhash } : {}) }));
  const clock = { t: NOW }, h = chain({ now: () => clock.t, store: memStore({ playSent: Object.fromEntries(orders.map((o, i) => [createHash('sha256').update(`${i}`).digest('hex'), o])) }) }), blocks = [];
  const flow = h.flowWith(async (m, p) => {
    if (m === STATUS) return { result: { context: { slot: 9_000 }, value: p[0].map((s, i) => (i ? { ...LATE, slot: Number(s.slice(1)) } : null)) } };
    if (m === FINAL) return { result: { context: { slot: 8_960 }, value: { blockhash: WALLET, lastValidBlockHeight: 8_960 + 210 } } };
    if (m === LIST) return { result: Array.from({ length: p[1] }, (_, i) => p[0] + i) };
    await new Promise((go, stop) => blocks.push({ go, stop })); return { result: { parentSlot: p[0] - 1, blockHeight: p[0] + 60, signatures: [`s${p[0]}`] } };
  });
  const ask = (i, ip, surface = 'public') => devnetPlayRoutes[ways[i % 3].route]({ devnetPlay: flow }, { json: async () => ({ schema: ways[i % 3].schema, signature: orders[i].signature }), surface, ip }).then(r => r.body.status);
  const soon = () => new Promise(r => setImmediate(r)), answer = async (all, no = null) => { let done = false; const words = Promise.all(all).finally(() => { done = true; }); while (!done) { for (const b of blocks.splice(0)) if (no) b.stop(new Error(no)); else b.go(); await soon(); } return words; };
  // (three questions of one network — an IPv6 /64 counts as one, as everywhere here — and one of another)
  const first = ask(0, '2001:db8:1:2::1'), others = [ask(1, '2001:db8:1:2::1'), ask(2, '2001:DB8:1:2:0:0:0:ffff')], stranger = ask(3, '203.0.113.5'); await soon();
  assert.equal(blocks.length, 2, 'one block for each of the two'); assert.deepEqual(await Promise.all(others), ['pending', 'pending'], 'told at once: they do not wait');
  assert.deepEqual(await answer([first, stranger]), ['expired', 'expired']);
  // (then it is the next one's turn, and not only ten seconds later)
  assert.deepEqual(await answer([ask(1, '2001:db8:1:2::1')]), ['expired']);
  // the operator's own listener has no address and no such limit
  const both = [ask(2, null, 'operator'), ask(4, null, 'operator')]; await soon(); assert.equal(blocks.length, 2); assert.deepEqual(await answer(both), ['expired', 'expired']);
  // a read that fails: that order is tried again after its ten seconds, and the next one at once
  assert.deepEqual(await answer([ask(5, '203.0.113.5')], '429'), ['pending']); assert.deepEqual([await ask(5, '203.0.113.5'), blocks.length], ['pending', 0]);
  assert.deepEqual(await answer([ask(6, '203.0.113.5')]), ['expired']); clock.t += 10_000; assert.deepEqual(await answer([ask(5, '203.0.113.5')]), ['expired']);
});

test('an act that did not leave is not written down: a simulation that failed, a book that cannot be written', async () => {
  const no = chain({ simErr: { InstructionError: [2, { Custom: 1 }] } });
  await code(no.flow.sponsoredSubmit(bodyOf('harvest-9')), 'LocalActRejected'); assert.deepEqual(no.store.state.playSent, {});
  const h = chain(); h.store.fail = true;
  await code(h.flow.sponsoredSubmit(bodyOf('harvest-9')), 'SponsorActBookUnavailable'); assert.deepEqual(h.store.state.playSent, {});
  h.store.fail = false;
  await h.flow.sponsoredSubmit(bodyOf('harvest-9')); assert.equal(Object.keys(JSON.parse(h.store.file).playSent).length, 1);
});

test('the operator\'s limits: per wallet, per network, the act count, and the SOL cap SHARED with Joins (each way)', async () => {
  const perWallet = chain({ limits: limitsOf({ sponsorActsPerWallet: 2 }) });
  await perWallet.flow.sponsoredSubmit(bodyOf('harvest-9')); await perWallet.flow.sponsoredSubmit(bodyOf('harvest-10'));
  const w = await code(perWallet.flow.sponsoredSubmit(bodyOf('harvest-11')), 'SponsorActWalletLimit');
  assert.equal(w.status, 429); assert.equal(w.extra.retryAt, Date.UTC(2026, 11, 7, 15, 0, 0) / 1000, 'retry at the operator\'s midnight (00:00 JST)');
  const perIp = chain({ limits: limitsOf({ sponsorActsPerIp: 1 }) });
  await perIp.flow.sponsoredSubmit(bodyOf('harvest-9'), { ip: '198.51.100.7' });
  await code(perIp.flow.sponsoredSubmit(bodyOf('harvest-10'), { ip: '198.51.100.7' }), 'SponsorActIpLimit');
  assert.equal((await perIp.flow.sponsoredSubmit(bodyOf('harvest-11'), { ip: null })).status, 'submitted', 'the operator listener has no address limit');
  const count = chain({ limits: limitsOf({ sponsorActsDailyCount: 1 }) });
  await count.flow.sponsoredSubmit(bodyOf('harvest-9'));
  await code(count.flow.sponsoredSubmit(bodyOf('harvest-10')), 'SponsorActDailyCount');
  // the SOL cap: 0.00003 SOL = 30,000 lamports → three acts; a Join (worst ~2.6M) no longer fits, and the reverse
  const sol = chain({ limits: limitsOf({ sponsorJoinDailySol: 0.00003 }) });
  for (const id of ['harvest-9', 'harvest-10', 'harvest-11']) await sol.flow.sponsoredSubmit(bodyOf(id));
  await code(sol.flow.sponsoredSubmit(bodyOf('harvest-12')), 'SponsorActDailySol');
  assert.throws(() => sol.book.reserve({ wallet: WALLET, ip: null, worstLamports: 5_000 }), e => e.code === 'SponsorDailySol', 'a Join after the acts used the shared cap');
  const book = new JoinSponsorBook({ limits: limitsOf({ sponsorJoinDailySol: 0.003 }), store: memStore(), now: () => NOW, log: () => {} });
  book.reserve({ wallet: WALLET, ip: null, worstLamports: 2_995_000 }).commit();
  assert.throws(() => book.reserveAct({ wallet: WALLET, ip: null, worstLamports: SPONSORED_ACT_FEE }), e => e.code === 'SponsorActDailySol', 'an act after Joins used the shared cap');
  const ok = book.reserveAct({ wallet: WALLET, ip: null, worstLamports: 5_000 }); ok.commit(); ok.settle(5_000);
  assert.equal(book.snapshot().left.lamports, 0);
});

test('the book\'s act ledger: commit before the bytes leave, settle to what moved, the day rolls at the operator\'s midnight, a restart resumes it, publicView says only on/available', () => {
  let t = NOW;
  const store = memStore();
  const book = new JoinSponsorBook({ limits: limitsOf(), store, now: () => t, log: () => {} });
  const k = book.reserveAct({ wallet: WALLET, ip: '2001:db8:1:2::9', worstLamports: 10_000 });
  assert.equal(store.saves, 0, 'nothing written while held');
  k.commit(); assert.equal(store.saves, 1); k.settle(5_000);
  assert.equal(store.state.sponsorJoin.acts.lamports, 5_000);
  assert.deepEqual(Object.keys(store.state.sponsorJoin.acts.ips).map(x => x.length), [24], 'an address tag, never the address');
  const relayState = sj => ({ quota: {}, invitesUsed: {}, relayPending: {}, sponsorJoin: sj });
  assert.doesNotThrow(() => validateRelayRecords(relayState(JSON.parse(JSON.stringify(store.state.sponsorJoin)))));
  assert.throws(() => validateRelayRecords(relayState({ ...store.state.sponsorJoin, acts: { count: -1, lamports: 0, wallets: {}, ips: {} } })), /sponsored-act record is invalid/);
  const resumed = new JoinSponsorBook({ limits: limitsOf(), store: { state: JSON.parse(JSON.stringify(store.state)), save() {} }, now: () => t, log: () => {} });
  assert.equal(resumed.snapshot().acts.used.count, 1);
  assert.deepEqual(book.publicView().acts, { on: true, available: true });
  assert.deepEqual(Object.keys(book.publicView()).sort(), ['acts', 'available', 'day', 'on', 'requireGuest', 'resetsAt']);
  t = Date.UTC(2026, 11, 7, 15, 0, 1);   // 00:00:01 JST the next day
  assert.equal(book.snapshot().acts.used.count, 0); assert.equal(book.snapshot().day, '2026-12-08');
  // without --sponsor-acts the Join book is item25-1's exactly (no acts keys anywhere)
  const joinOnly = new JoinSponsorBook({ limits: limitsOf({ sponsorActs: false }), store: memStore(), now: () => NOW, log: () => {} });
  assert.equal('acts' in joinOnly.snapshot(), false); assert.equal('acts' in joinOnly.publicView(), false); assert.equal('acts' in joinOnly.limits, false);
  assert.throws(() => joinOnly.reserveAct({ wallet: WALLET, worstLamports: 1 }), e => e.code === 'SponsorActOff');
});

test('configuration: --sponsor-acts rides on --sponsor-join; its limits are positive integers with defaults; the flags parse', () => {
  const base = { cluster: 'devnet', sponsorJoin: true, sponsorJoinDailyCount: 30, sponsorJoinDailySol: 0.1 };
  assert.deepEqual(sponsorJoinConfigProblems(base), []);
  assert.deepEqual(sponsorJoinConfigProblems({ ...base, sponsorActs: true }), []);
  assert.match(sponsorJoinConfigProblems({ cluster: 'devnet', sponsorActs: true }).join(';'), /--sponsor-acts needs --sponsor-join/);
  assert.match(sponsorJoinConfigProblems({ ...base, sponsorActsPerIp: 3 }).join(';'), /need --sponsor-acts/);
  for (const k of ['sponsorActsDailyCount', 'sponsorActsPerWallet', 'sponsorActsPerIp']) for (const v of [0, -1, 1.5, NaN]) assert.ok(sponsorJoinConfigProblems({ ...base, sponsorActs: true, [k]: v }).length > 0, `${k}=${v}`);
  assert.match(sponsorJoinConfigProblems({ ...base, cluster: 'mainnet-beta', sponsorActs: true }).join(';'), /no mainnet/);
  assert.deepEqual(limitsOf().acts, { ...SPONSOR_ACTS_DEFAULTS });
  const flags = ['--program', PROGRAM, '--season', '1', '--port', '41540', '--public-port', '41541', '--dev', '--pool-size', '1', '--cluster', 'devnet', '--rpc', 'https://rpc.devnet.example'];
  const join = ['--sponsor-join', '--sponsor-join-daily-count', '30', '--sponsor-join-daily-sol', '0.1'];
  assert.equal(loadFrontierConfig([...flags, ...join]).sponsorActs, false, 'off unless asked');
  const on = loadFrontierConfig([...flags, ...join, '--sponsor-acts', '--sponsor-acts-daily-count', '500', '--sponsor-acts-per-wallet', '50', '--sponsor-acts-per-ip', '100']);
  assert.equal(on.sponsorActs, true); assert.deepEqual(sponsorJoinLimits(on).acts, { dailyCount: 500, perWallet: 50, perIp: 100 });
  assert.throws(() => loadFrontierConfig([...flags, '--sponsor-acts']), /--sponsor-acts needs --sponsor-join/);
});

test('the routes: public, rate-limited per address, funded (paused below the pool minimum), 404 without --devnet-play; the client address reaches the book only from the public listener', async () => {
  const { FRONTIER_PUBLIC_ROUTES, FRONTIER_FUNDED_ROUTES, FRONTIER_IP_LIMITS } = await import('../src/frontier/app.mjs');
  assert.ok(DEVNET_PLAY_PUBLIC_ROUTES.includes(DEVNET_SPONSORED_ACT_ROUTE)); assert.ok(FRONTIER_PUBLIC_ROUTES.includes(DEVNET_SPONSORED_ACT_ROUTE));
  assert.ok(FRONTIER_FUNDED_ROUTES.includes(DEVNET_SPONSORED_ACT_ROUTE)); assert.ok(!FRONTIER_FUNDED_ROUTES.includes(DEVNET_ACT_ROUTES.submit), 'the wallet-paid act stays unfunded');
  assert.deepEqual(DEVNET_PLAY_IP_LIMITS[DEVNET_SPONSORED_ACT_ROUTE], FRONTIER_IP_LIMITS[DEVNET_SPONSORED_ACT_ROUTE]);
  const route = devnetPlayRoutes[DEVNET_SPONSORED_ACT_ROUTE];
  await assert.rejects(route({ devnetPlay: null }, { json: async () => ({}) }), e => e.code === 'NotFound');
  const seen = [];
  const ctx = { devnetPlay: { sponsoredSubmit: async (b, meta) => { seen.push(meta); return { ok: 1 }; } } };
  await route(ctx, { surface: 'public', ip: '192.0.2.1', json: async () => ({}) });
  await route(ctx, { surface: 'operator', ip: '127.0.0.1', json: async () => ({}) });
  assert.deepEqual(seen, [{ ip: '192.0.2.1' }, { ip: null }]);
});

test('POST /f/relay on a live public listener obeys the same book: off → 403 SponsorActOff; on → one act, fee only, committed before the send; localnet and the operator listener as before', async () => {
  const { withActSponsor } = await import('../src/frontier/routes/relay.mjs');
  const shape = { authority: null, signers: [PAYER] };
  const run = async hooks => hooks;
  // localnet, or the operator listener: untouched (no hooks)
  assert.deepEqual(await withActSponsor({ cfg: { cluster: 'localnet' }, joinSponsor: null }, { surface: 'public' }, { tx: null, shape }, run), {});
  assert.deepEqual(await withActSponsor({ cfg: { cluster: 'devnet' }, joinSponsor: null }, { surface: 'operator' }, { tx: null, shape }, run), {});
  await assert.rejects(withActSponsor({ cfg: { cluster: 'devnet' }, joinSponsor: null }, { surface: 'public', ip: '192.0.2.1' }, { tx: null, shape }, run), e => e.code === 'SponsorActOff' && e.status === 403);
  const joinOnly = new JoinSponsorBook({ limits: limitsOf({ sponsorActs: false }), store: memStore(), now: () => NOW, log: () => {} });
  await assert.rejects(withActSponsor({ cfg: { cluster: 'devnet' }, joinSponsor: joinOnly }, { surface: 'public', ip: '192.0.2.1' }, { tx: null, shape }, run), e => e.code === 'SponsorActOff');
  const book = new JoinSponsorBook({ limits: limitsOf(), store: memStore(), now: () => NOW, log: () => {} });
  // (a blockhash this relay gave out with time left to land: one that is about to expire would only hold a payer)
  const message = Uint8Array.of(1, 2, 3), tx = { recentBlockhash: 'fresh', message }, relayPending = {}, ctx = { store: { state: { relayPending } }, relayed: new Set(), cfg: { cluster: 'devnet' }, joinSponsor: book, blockhashes: { latest: async () => ({ lastValidBlockHeight: 1_150 }), known: new Map([['fresh', 1_100], ['old', 1_010]]) } };
  for (const recentBlockhash of ['old', 'unknown']) await assert.rejects(withActSponsor(ctx, { surface: 'public', ip: '192.0.2.1' }, { tx: { recentBlockhash, message }, shape }, run), e => e.status === 409 && e.code === 'BlockhashExpired');
  // a copy of what was sent already is answered as one, with its signature, also when its blockhash is old by now: never "nothing was sent"
  const one = Object.values(V.cases)[0], sig = Buffer.from(one.session_sig_b64, 'base64'), signed = { recentBlockhash: 'old', message: Buffer.from(one.message_b64, 'base64'), signers: [PAYER, SESSION], signatures: [null, sig] };
  relayPending[`msg:${createHash('sha256').update(message).digest('hex')}`] = { signature: 'SETTLED' };
  relayPending[`sig:${encode(sig)}`] = { signature: 'ACTED' };
  for (const [copy, of, signature] of [[{ recentBlockhash: 'old', message }, shape, 'SETTLED'], [signed, { authority: SESSION, signers: [PAYER, SESSION] }, 'ACTED']]) {
    await assert.rejects(withActSponsor(ctx, { surface: 'public', ip: '192.0.2.1' }, { tx: copy, shape: of }, run), e => e.status === 409 && e.code === 'Duplicate' && e.extra.signature === signature);
  }
  for (const k of Object.keys(relayPending)) delete relayPending[k];
  const hooks = await withActSponsor(ctx, { surface: 'public', ip: '192.0.2.1' }, { tx, shape }, run);
  assert.equal(hooks.feeOnly, true);
  assert.equal(book.snapshot().acts.used.count, 0, 'the run returned before beforeSend: given back');
  const sent = await withActSponsor(ctx, { surface: 'public', ip: '192.0.2.1' }, { tx, shape },
    async h => { h.beforeSend(); h.onSent({ moved: 0n }); return 'sent'; });
  assert.equal(sent, 'sent');
  assert.equal(book.snapshot().acts.used.count, 1); assert.equal(book.snapshot().acts.used.lamports, 5_000, 'one signature\'s fee');
});

test('every refusal of the fee-paid act has its own Japanese and English text (never "unknown error")', () => {
  try {
    for (const lang of ['ja', 'en']) {
      setLang(lang);
      const texts = SPONSOR_ACT_CODES.map(c => failureText({ code: c }));
      for (const [i, t] of texts.entries()) {
        assert.ok(typeof t === 'string' && t.length > 8, `${lang} ${SPONSOR_ACT_CODES[i]}`);
        if (lang === 'en') assert.ok(!/[぀-ヿ一-鿿]/.test(t), `${SPONSOR_ACT_CODES[i]} has an English text: ${t}`);
      }
      assert.equal(new Set(texts).size, texts.length, `${lang}: one text per code`);
    }
  } finally { setLang('ja'); }
});

// ---- launch lane 2: a limited RPC (rpc-pace.mjs) ---------------------------------------------------------------------
/** The scripted chain with places to send: `busyAt` = the step that meets the limit ('read' | 'place' | 'late'). */
function limited(busyAt) {
  const h = chain(), log = [];
  const busy = () => Object.assign(new Error('busy'), { code: 'RpcBusy', retryInMs: 7_400 });
  const inner = h.rpc;
  const rpc = async (m, p, o) => { log.push([m, o?.priority]); assert.ok(o.deadline > Date.now()); if (busyAt === 'read' && m === 'getMultipleAccounts') throw busy(); return inner(m, p); };
  const line = [], kept = [];
  rpc.permit = async o => { log.push(['place', o.priority]); line.push([o.who, o.needs]); if (busyAt === 'place') throw busy();
    let mine = false; return { keep: ms => { if (!mine) { mine = true; kept.push(ms); } }, send: async (p, before) => { if (busyAt === 'late') throw busy(); before(); log.push(['send', null]); return inner('sendTransaction', p); } }; };
  return { ...h, log, line, kept, flow: h.flowWith(rpc) };
}
test('a limited RPC: the act is refused BEFORE its send with 503, Retry-After and retryIn; nothing is counted and the same bytes may be sent again', async () => {
  for (const at of ['read', 'place', 'late']) {
    const h = limited(at);
    const e = await code(h.flow.sponsoredSubmit(bodyOf('harvest-9')), 'LocalActRpcUnavailable');
    assert.deepEqual([e.status, e.extra, e.headers], [503, { retryIn: 8 }, { 'Retry-After': '8' }], at);
    assert.equal(h.sent.length, 0, at); assert.equal(h.book.snapshot().acts.used.count, 0, at); assert.equal(h.book.snapshot().acts.inFlight.count, 0, at);
    assert.equal(h.log.filter(([m]) => m === KNOWS).length, at === 'late' ? 1 : 0, 'what its proof would need is asked only once it has its place');
    // (in the line it stands for the player, and a place it had but could not use stays the player's)
    assert.deepEqual(h.line, at === 'read' ? [] : [[WALLET, ['simulateTransaction']]]); assert.deepEqual(h.kept, at === 'late' ? [8_000] : []);
    await code(h.flow.sponsoredSubmit(bodyOf('harvest-9')), 'LocalActRpcUnavailable');   // (not LocalActMessageUsed: the claim was given back)
  }
  const ok = limited(null);
  assert.equal((await ok.flow.sponsoredSubmit(bodyOf('harvest-9'))).status, 'submitted');
  // (no context was asked here, so its blockhash is not one of this gateway's)
  assert.deepEqual(ok.log.map(x => x[0]), ['getMultipleAccounts', 'place', KNOWS, FINAL, 'getBalance', 'simulateTransaction', 'getBalance', 'send'], 'the place to send is taken before the measurement');
  assert.ok(ok.log[2][1] > ok.log[1][1] && ok.log[4][1] > ok.log[1][1], 'and from there on the order goes first');
  // a message sent before: 409 names its signature
  const again = await code(ok.flow.sponsoredSubmit(bodyOf('harvest-9')), 'LocalActMessageUsed');
  assert.equal(again.status, 409); assert.equal(again.detail.signature, encode(Buffer.from(ok.sent[0], 'base64').subarray(1, 65))); assert.equal(ok.sent.length, 1);
});

test('a wallet-paid act that the RPC had no room for is not used up: nothing left, and the same bytes go out once there is room', async () => {
  const { sig, rows, order } = ownWallet(), body = order(V.cases['harvest-9'].body);
  let room = false, wait = 0, full = true; const sent = [], kept = [], asked = [];
  const rpc = async method => { asked.push(method); return method === KNOWS ? { error: { code: -1 } } : { result: { context: { slot: 91 }, value: rows } }; };
  rpc.permit = async () => (full ? Promise.reject(Object.assign(new Error('busy'), { code: 'RpcBusy', retryInMs: 7_400 })) : { keep: ms => kept.push(ms), send: async ([tx], before) => { if (!room) throw Object.assign(new Error('busy'), { code: 'RpcBusy', retryInMs: wait }); before(); sent.push(tx); return { result: encode(sig) }; } });
  const { flowWith, store } = chain(), flow = flowWith(rpc);
  await code(flow.submit(body), 'LocalActRpcUnavailable'); assert.deepEqual(asked, ['getMultipleAccounts'], 'without a place it asks for nothing more'); full = false;
  // (the time it is told is the true one, also when that is more than a minute; ten minutes is the most that is ever named)
  for (const [ms, secs] of [[7_400, 8], [95_000, 95], [3_600_000, 600]]) { wait = ms; const e = await code(flow.submit(body), 'LocalActRpcUnavailable'); assert.deepEqual([e.status, e.extra, e.headers], [503, { retryIn: secs }, { 'Retry-After': `${secs}` }]); }
  assert.deepEqual([sent, kept, store.state.playSent], [[], [8_000, 95_000, 600_000], {}]);
  room = true;
  assert.equal((await flow.submit(body)).status, 'submitted'); assert.deepEqual(sent, [body.transaction_b64]);
  await code(flow.submit(body), 'LocalActMessageUsed'); assert.equal(sent.length, 1); assert.deepEqual([...new Set(asked)], ['getMultipleAccounts', KNOWS, FINAL]);
});

test('a display read with a kept good answer does not wait with a slow RPC; the slow read still refreshes it', async () => {
  let hold = null, t = NOW, rate = 7_152_640;
  const rpc = async () => { const v = rate; if (hold) await hold.p; return { result: v }; };
  const flow = createDevnetPlayAct({ cfg, rpc, now: () => t });
  const ask = () => flow.context({ schema: RENT_CONTEXT_SCHEMA }).then(v => v.holding_rent);
  assert.equal(await ask(), '7152640');
  t += 5 * 60_000 + 1; rate = 7_152_640 / 2; hold = {}; hold.p = new Promise(r => { hold.go = r; });   // (past the share: a new read, and it hangs)
  const began = Date.now();
  assert.equal(await ask(), '7152640'); assert.ok(Date.now() - began < 6_000);
  hold.go(); await new Promise(r => setImmediate(r));
  assert.equal(await ask(), '3576320');
});

test('a context that needs several reads has ONE time to wait for all of them (the page gives it 30 s)', async () => {
  let t = 1_000_000; const ends = [];
  const rpc = async (m, p, o) => { ends.push(o.deadline - 1_000_000); t += 5_000;
    return m === 'getLatestBlockhash' ? { result: { context: { slot: 90 }, value: { blockhash: V.cases['harvest-9'].blockhash, lastValidBlockHeight: 300 } } }
      : m === 'getMinimumBalanceForRentExemption' ? { result: 1 } : { result: { context: { slot: 90 }, value: p[0].map(() => null) } }; };
  rpc.now = () => t;
  const contexts = [{ schema: DEVNET_WIDE_VILLAGE_CONTEXT_SCHEMA, wallet: WALLET, village: { p: '130', q: '-60', site: 2 } },
    { schema: DEVNET_TERRITORY_CONTEXT_SCHEMA, wallet: WALLET, target: { p: '130', q: '-60' } }, { schema: DEVNET_OUTPOST_CONTEXT_SCHEMA, wallet: WALLET }];
  for (const body of contexts) {
    t = 1_000_000; ends.length = 0;
    await createDevnetPlayAct({ cfg, rpc, now: () => NOW }).context(body);
    assert.ok(ends.length >= 2); assert.deepEqual(new Set(ends), new Set([12_000]), body.schema);
  }
});

test('an order signed on a blockhash the chain is past is told so at once, as its simulation would, and asks the RPC nothing; its place in the line stays', async () => {
  const body = bodyOf('harvest-9'), hash = V.cases['harvest-9'].blockhash, ctx = { schema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet: WALLET };
  let t = NOW, last = 1_000, bh = hash;
  const build = () => { const h = limited(null), inner = h.rpc;
    const rpc = async (m, p, o) => (m === 'getLatestBlockhash' ? { result: { context: { slot: 90 }, value: { blockhash: bh, lastValidBlockHeight: last } } } : inner(m, p, o));
    rpc.permit = async o => { h.line.push([o.who, o.needs]); await h.wait?.(); return { keep: ms => { h.kept.push(ms); }, send: async (q, before) => { before(); return inner('sendTransaction', q); } }; };
    h.flow = createDevnetPlayAct({ cfg: { ...cfg, sponsorJoin: true, sponsorActs: true }, rpc, now: () => t, sponsor: { book: h.book, payers: { draw: () => PAYER, has: a => a === PAYER, cosign: (a, m) => standIn(m) } } }); return h; };
  const h = build();
  await h.flow.context(ctx);                                         // the blockhash is handed out: good up to block 1,000
  bh = PAYER; last = 1_150; t += 2_000; await h.flow.context(ctx);   // block 1,000 now: still good
  const calls = h.calls.length;
  last = 1_151; t += 2_000; await h.flow.context(ctx);               // block 1,001: past
  const e = await code(h.flow.sponsoredSubmit(body), 'LocalActRejected');
  assert.deepEqual([e.status, e.detail], [422, { err: 'BlockhashNotFound', logs: [] }]);
  assert.equal(h.calls.length, calls); assert.equal(h.sent.length, 0); assert.equal(h.line.length, 0); assert.equal(h.book.snapshot().acts.used.count, 0);
  // past only while it stood in the line: not simulated, and the place is the player's for the order signed anew
  t = NOW; last = 1_000; bh = hash; const g = build(); await g.flow.context(ctx);
  g.wait = async () => { bh = PAYER; last = 1_200; t += 2_000; await g.flow.context(ctx); };
  await code(g.flow.sponsoredSubmit(body), 'LocalActRejected');
  assert.deepEqual(g.kept, [0]); assert.equal(g.sims.length, 0); assert.equal(g.book.snapshot().acts.inFlight.count, 0);
});

test('the same bytes while the first post still waits: 409 says nothing was sent yet; once they left, only the signature', async () => {
  const h = chain(); let go; const held = new Promise(r => { go = r; });
  const rpc = async (m, p) => h.rpc(m, p); rpc.permit = async () => { await held; return { keep: () => {}, send: async (q, before) => { before(); return h.rpc('sendTransaction', q); } }; };
  const flow = h.flowWith(rpc), first = flow.sponsoredSubmit(bodyOf('harvest-9')); await new Promise(r => setImmediate(r));
  const e = await code(flow.sponsoredSubmit(bodyOf('harvest-9')), 'LocalActMessageUsed'); assert.equal(e.detail.sent, false); assert.equal(typeof e.detail.signature, 'string');
  go(); assert.equal((await first).signature, e.detail.signature);
  const later = await code(flow.sponsoredSubmit(bodyOf('harvest-9')), 'LocalActMessageUsed'); assert.deepEqual(later.detail, { signature: e.detail.signature }); assert.equal(h.sent.length, 1);
});

test('an act that waited for the RPC across the operator\'s midnight is one of the new day\'s, inside that day\'s limits', () => {
  let t = Date.UTC(2026, 11, 7, 14, 59, 50);   // 23:59:50 JST
  const store = memStore(), book = new JoinSponsorBook({ limits: { ...limitsOf(), acts: { dailyCount: 5, perWallet: 1, perIp: 4 } }, store, now: () => t, log: () => {} });
  const a = book.reserveAct({ wallet: 'w1', ip: '203.0.113.7', worstLamports: 10_000 }), b = book.reserveAct({ wallet: 'w2', ip: '203.0.113.7', worstLamports: 10_000 });
  t += 20_000;
  a.commit(); assert.equal(a.committed, true);
  const now = store.state.sponsorJoin; assert.equal(now.day, '2026-12-08');
  assert.deepEqual([now.acts.count, now.acts.lamports, now.acts.wallets], [1, 10_000, { w1: 1 }]); assert.equal(Object.values(now.acts.ips)[0], 1);
  a.settle(5_000); assert.equal(now.acts.lamports, 5_000); assert.equal(book.snapshot().acts.inFlight.count, 0);
  // the new day's own limit holds
  assert.throws(() => book.reserveAct({ wallet: 'w1', worstLamports: 10_000 }), e => e.code === 'SponsorActWalletLimit');
  const c = book.reserveAct({ wallet: 'w2', worstLamports: 10_000 }); c.commit();
  assert.throws(() => b.commit(), e => e.code === 'SponsorActWalletLimit'); b.release();
  assert.deepEqual([store.state.sponsorJoin.acts.count, book.snapshot().acts.inFlight.count], [2, 0]);
});
