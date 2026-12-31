// item25-depart (r0ze Q-I25-A-4 (a); Q-I25-D-1): the operator relay funds a MARCH on devnet — the ordinary sealed march
// (Depart) and the boundary departure (ExpeditionDepart) — in the two-signer form of item25-actions: the device session
// key signs as actor, a relay pool payer pays (fsponsored-act.mjs, devnet-play-act.mjs `sponsoredMarchSubmit`). The program
// makes a march's payer fund its escrow, so the operator pays fee + escrow (+ the transit rent), pinned to the Season's
// minimum tip, inside the march limits and the shared daily SOL cap (join-sponsor.mjs `reserveAct({march: true})`), only
// with --sponsor-marches. KEY-FREE: the session key's signatures are fixed vectors (test/fixtures/march-sponsor-vectors.json,
// scripts/gen-march-sponsor-vectors.mjs: public key and signatures only), the pool payer's co-signature is a stand-in,
// and the chain is a script (no process, no network, no devnet).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { decode, encode } from '../client/src/base58.mjs';
import { wireTransaction } from '../client/src/solana-tx.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { minTipLamports } from '../../permutation-server/web/sdk/frontier/fees.mjs';
import { DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, DEVNET_SPONSORED_MARCH_ROUTE, DEVNET_SPONSORED_MARCH_PATH, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA, DEVNET_SPONSORED_MARCH_COMMANDS, SPONSORED_ACT_FEE,
  sponsoredMarchWorst } from '../../permutation-server/web/frontier/fsponsored-act.mjs';
import { createDevnetPlayAct, CITIZEN_SESSION, SEASON_MARCH, DEVNET_EXPEDITION_TRANSIT_BYTES, DEVNET_MARCH_ROUTES, DEVNET_EXPEDITION_ROUTES,
  DEVNET_EXPEDITION_STATUS_SCHEMA, DEVNET_MARCH_STATUS_SCHEMA, hostHome } from '../src/frontier/devnet-play-act.mjs';
import { JoinSponsorBook, sponsorJoinLimits, sponsorJoinConfigProblems, SPONSOR_MARCH_CODES, SPONSOR_MARCHES_DEFAULTS, SPONSOR_ACTS_DEFAULTS } from '../src/frontier/join-sponsor.mjs';
import { loadFrontierConfig, validateRelayRecords } from '../src/frontier/config.mjs';
import { devnetPlayRoutes, DEVNET_PLAY_PUBLIC_ROUTES, DEVNET_PLAY_IP_LIMITS } from '../src/frontier/routes/devnet-play.mjs';
import { FRONTIER_FUNDED_ROUTES, FRONTIER_PUBLIC_ROUTES } from '../src/frontier/app.mjs';

const V = JSON.parse(readFileSync(new URL('./fixtures/march-sponsor-vectors.json', import.meta.url), 'utf8'));
// (the generator's constants, repeated: scripts/gen-march-sponsor-vectors.mjs MARCH_VECTOR_PINS)
const PROGRAM = encode(new Uint8Array(32).fill(0x61)), SEASON_ID = '1', HASH = 'c3'.repeat(32);
const WALLET = encode(new Uint8Array(32).fill(0x77)), PAYER = encode(new Uint8Array(32).fill(0x55)), SESSION = V.session;
const SEASON = { minRevealPriorityMilli: 1000, revealCuLimit: 200_000, revealLoadedLimit: 65_536, marchFee: 20_000n, sealBond: 50_000n };
const TIP = minTipLamports(SEASON.minRevealPriorityMilli, SEASON.revealCuLimit, SEASON.revealLoadedLimit);
const TRANSIT_RENT = 3_229_440;
const A = seasonAddresses(PROGRAM, SEASON_ID), CITIZEN_AT = A.of('Citizen', { wallet: WALLET });
const RIM = { p: 128, q: -60, site: 3 }, PROVINCE = { p: 128, q: -60 };
const cfg = { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: PROGRAM, seasonId: SEASON_ID, devnetPlay: true, devnetPlayRulesetHash: HASH };
const NOW = Date.UTC(2026, 11, 7, 10, 0, 0);   // 19:00 JST
const DEPART_WORST = Number(sponsoredMarchWorst({ tip: TIP, marchFee: SEASON.marchFee, sealBond: SEASON.sealBond }));
const EXPEDITION_WORST = Number(sponsoredMarchWorst({ tip: TIP, marchFee: SEASON.marchFee, sealBond: SEASON.sealBond, transitRent: BigInt(TRANSIT_RENT) }));

function citizenBytes({ session = SESSION, expiry = BigInt(NOW / 1000 + 86_400) } = {}) {
  const b = new Uint8Array(384), v = new DataView(b.buffer);
  b.set(Buffer.from('PSF1CITZ'), 0); v.setBigUint64(8, 1n, true); v.setUint16(16, 2, true);
  b.set(decode(WALLET), 64); b.set(decode(session), CITIZEN_SESSION.SESSION); v.setBigInt64(CITIZEN_SESSION.SESSION_EXPIRY, expiry, true);
  b.set(decode(CITIZEN_AT).subarray(0, 8), 208);
  return b;
}
function holdingBytes(h) { const b = new Uint8Array(1280), v = new DataView(b.buffer); b.set(Buffer.from('PSF1HOLD'), 0); v.setBigUint64(8, 1n, true); v.setInt16(64, h.p, true); v.setInt16(66, h.q, true); b[68] = h.site; b.set(decode(CITIZEN_AT), 72); return b; }
function provinceBytes(pv) { const b = new Uint8Array(4096), v = new DataView(b.buffer); b.set(Buffer.from('PSF1PROV'), 0); v.setBigUint64(8, 1n, true); v.setInt16(64, pv.p, true); v.setInt16(66, pv.q, true); return b; }
function seasonBytes() {
  const b = Buffer.alloc(SEASON_MARCH.SIZE); b.write(SEASON_MARCH.MAGIC, 0, 'latin1'); b.writeBigUInt64LE(1n, 8);
  b.writeBigUInt64LE(SEASON.marchFee, SEASON_MARCH.MARCH_FEE); b.writeBigUInt64LE(SEASON.sealBond, SEASON_MARCH.SEAL_BOND);
  b.writeUInt32LE(SEASON.minRevealPriorityMilli, SEASON_MARCH.MIN_REVEAL_PRIORITY_MILLI); b.writeUInt32LE(SEASON.revealCuLimit, SEASON_MARCH.REVEAL_CU_LIMIT);
  b.writeUInt32LE(SEASON.revealLoadedLimit, SEASON_MARCH.REVEAL_LOADED_LIMIT);
  return new Uint8Array(b);
}
const row = bytes => (bytes === null ? null : { owner: PROGRAM, executable: false, lamports: 1, data: [Buffer.from(bytes).toString('base64'), 'base64'] });
const standIn = message => createHash('sha512').update(Buffer.from(message)).digest();
const limitsOf = (over = {}) => sponsorJoinLimits({ cluster: 'devnet', sponsorJoin: true, sponsorJoinDailyCount: 30, sponsorJoinDailySol: 0.1, sponsorJoinPerWallet: 1, sponsorJoinPerIp: 3, sponsorJoinPerGuest: 1, sponsorActs: true, sponsorMarches: true, ...over });
const memStore = (state = {}) => { const s = { state, saves: 0, file: '{}', save() { s.saves++; s.file = JSON.stringify(s.state); } }; return s; };
/** The store a restarted gateway reads: what was SAVED, not what the stopped one had in memory. */
const restarted = store => memStore(JSON.parse(store.file));
const EXP = V.cases['expedition-9'].body.request;
const EXP_ROLE = n => EXP.proposal.roles.find(r => r.name === n).address;

/** The flow over a scripted chain; `moves(worst)`: what the simulation takes from the payer (default: exactly the worst case). */
function chain({ citizen = citizenBytes(), balance = 50_000_000, moves = null, limits = limitsOf(), store = memStore(), marchesOn = true, payers = [PAYER],
  valid = [94, true], status = [95, { slot: 93, confirmationStatus: 'confirmed', err: null }] } = {}) {
  const calls = [], sims = [], sent = [], at = { valid, status };
  const book = new JoinSponsorBook({ limits: marchesOn ? limits : limitsOf({ sponsorMarches: false }), store, now: () => NOW, log: () => {} });
  const rows = new Map([[CITIZEN_AT, citizen], [A.of('Holding', RIM), holdingBytes(RIM)], [A.of('Province', PROVINCE), provinceBytes(PROVINCE)], [A.season, seasonBytes()],
    [EXP_ROLE('holding'), holdingBytes(hostHome(EXP.host))], [EXP_ROLE('province'), provinceBytes({ p: Number(EXP.standing.p), q: Number(EXP.standing.q) })]]);
  let expedition = false;
  const rpc = async (method, params) => {
    calls.push(method);
    if (method === 'getMultipleAccounts') { expedition = params[0][1] === EXP_ROLE('holding'); return { result: { context: { slot: 91 }, value: params[0].map(a => (rows.has(a) ? row(rows.get(a)) : null)) } }; }
    if (method === 'getMinimumBalanceForRentExemption') { assert.equal(params[0], DEVNET_EXPEDITION_TRANSIT_BYTES); return { result: TRANSIT_RENT }; }
    if (method === 'getBalance') return { result: { context: { slot: 92 }, value: balance } };
    if (method === 'simulateTransaction') {
      sims.push(params);
      const worst = expedition ? EXPEDITION_WORST : DEPART_WORST;
      return { result: { context: { slot: 92 }, value: { err: null, logs: [], accounts: [{ lamports: balance - (moves === null ? worst : moves(worst)) }] } } };
    }
    if (method === 'sendTransaction') { sent.push(params[0]); return { result: encode(Buffer.from(params[0], 'base64').subarray(1, 65)) }; }
    // (`valid`, `status`: the answers of the status route's two reads, each with the slot its node is at)
    if (method === 'isBlockhashValid') return { result: { context: { slot: at.valid[0] }, value: at.valid[1] } };
    if (method === 'getSignatureStatuses') return { result: { context: { slot: at.status[0] }, value: [at.status[1]] } };
    if (method === 'getLatestBlockhash') return at.handed === null ? { error: { code: -1 } } : { result: { context: { slot: at.handed ?? 90 }, value: { blockhash: V.cases['depart-9'].blockhash, lastValidBlockHeight: 300 } } };
    return { error: { code: -1 } };
  };
  const sponsor = { book, payers: { draw: () => payers[0], has: a => payers.includes(a), cosign: (a, m) => { assert.ok(payers.includes(a)); return standIn(m); } } };
  const flow = createDevnetPlayAct({ cfg: { ...cfg, sponsorJoin: true, sponsorActs: true, sponsorMarches: marchesOn }, rpc, now: () => NOW, sponsor, store });
  return { flow, book, store, calls, sims, sent, at };
}
function bodyOf(id, { sig = null, message = null, over = {} } = {}) {
  const c = V.cases[id];
  const msg = message ?? Buffer.from(c.message_b64, 'base64');
  const tx = wireTransaction(msg, [new Uint8Array(64), sig ?? Buffer.from(c.session_sig_b64, 'base64')]);
  return { schema: DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA, wallet: WALLET, ...c.body, transaction_b64: Buffer.from(tx).toString('base64'), ...over };
}
const code = async (p, want) => {
  try { await p; } catch (e) { assert.equal(e.code, want, `${e.code}: ${e.message}`); return e; }
  assert.fail(`expected a refusal ${want}`);
};

test('the program\'s rules, read from its source: both marches take the session key, and both make the PAYER fund the escrow (and the boundary departure its transit rent)', () => {
  const host = readFileSync(new URL('../../permutation-frontier/src/proc/host.rs', import.meta.url), 'utf8');
  const depart = host.slice(host.indexOf('pub(crate) fn depart_as('), host.indexOf('// ------------------------------------------------------------ SettleDeparture'));
  assert.match(depart, /let pl = player_as\(p, a, auth\)\?;/);
  assert.match(depart, /init::transfer\(payer, holding, total\)\?;/, 'tip + march fee + seal bond leave the payer');
  assert.match(depart, /\.tip\s*\.checked_add\(fee\)\s*\.and_then\(\|v\| v\.checked_add\(bond\)\)/);
  const holding = readFileSync(new URL('../../permutation-frontier/src/proc/holding.rs', import.meta.url), 'utf8');
  assert.match(holding, /let pc = super::citizen::player_as\(program, a, now\.ts, true, auth\)\?;/, 'a village player instruction takes the session key');
  const wide = readFileSync(new URL('../../permutation-frontier/src/proc/wide.rs', import.meta.url), 'utf8');
  assert.match(wide, /fn player_start_as[^]*?ap::player_prologue\(&views, p\.as_array\(\), &RULESET_HASH, now, true\)\?\n/, 'a wide player instruction takes the session key');
  const exec = readFileSync(new URL('../../permutation-frontier/src/proc/wide_expedition_exec.rs', import.meta.url), 'utf8');
  assert.match(exec, /init::transfer\(payer, holding, escrow\)\?;\s*init::init_with_seed\(\s*payer,\s*external,/, 'the boundary departure: escrow and the transit record from the payer');
  assert.match(exec, /init::rent\(OWNED_BRIDGE_LEN\)\?/);
  assert.equal(DEVNET_EXPEDITION_TRANSIT_BYTES, 336);
  assert.deepEqual([...DEVNET_SPONSORED_MARCH_COMMANDS], ['Depart', 'ExpeditionDepart']);
});

test('off unless --sponsor-marches: 403 SponsorMarchOff, nothing read or sent; the info says which marches are operator-paid', async () => {
  const off = chain({ marchesOn: false });
  await code(off.flow.sponsoredMarchSubmit(bodyOf('depart-9')), 'SponsorMarchOff');
  assert.deepEqual(off.calls, []); assert.equal(off.sent.length, 0);
  assert.deepEqual(off.flow.info().marches, { sponsored: false, route: 'march', commands: [] });
  // and the book refuses a march on its own too
  assert.throws(() => off.book.reserveAct({ wallet: WALLET, worstLamports: 1, march: true }), e => e.code === 'SponsorMarchOff');
  const on = chain();
  assert.deepEqual(on.flow.info().marches, { sponsored: true, route: DEVNET_SPONSORED_MARCH_ROUTE, commands: ['Depart', 'ExpeditionDepart'], tip: 'minimum' });
});

test('an honest Depart: one read (with the Season), one simulation, one send; the book counts one act, one march, and what the simulation moved', async () => {
  const c = chain({ moves: w => w - 3_000 }); await c.flow.context({ schema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet: WALLET });
  const r = await c.flow.sponsoredMarchSubmit(bodyOf('depart-9'), { ip: '203.0.113.7' });
  assert.equal(r.status, 'submitted'); assert.equal(r.sponsored, true); assert.equal(r.name, 'Depart');
  assert.equal(r.cost, String(DEPART_WORST)); assert.equal(r.status_route, DEVNET_MARCH_ROUTES.status);
  assert.match(r.seal_root, /^[0-9a-f]{64}$/);
  assert.deepEqual(c.calls, ['getLatestBlockhash', 'getMultipleAccounts', 'getBalance', 'simulateTransaction', 'getBalance', 'sendTransaction']);
  assert.equal(c.sent.length, 1);
  const a = c.store.state.sponsorJoin.acts;
  assert.equal(a.count, 1); assert.equal(a.marches.count, 1); assert.equal(a.marches.wallets[WALLET], 1);
  assert.equal(a.lamports, DEPART_WORST - 3_000, 'settled at what the simulation moved');
  assert.equal(DEPART_WORST, SPONSORED_ACT_FEE + Number(TIP) + 20_000 + 50_000);
  // the wallet-paid status route answers for it
  const s = await c.flow.marchStatus({ schema: DEVNET_MARCH_STATUS_SCHEMA, signature: r.signature });
  assert.equal(s.status, 'confirmed');
  // the same bytes again: refused (replay), nothing more sent
  await code(c.flow.sponsoredMarchSubmit(bodyOf('depart-9')), 'LocalMarchMessageUsed');
  assert.equal(c.sent.length, 1);
  const snap = c.book.snapshot();
  assert.equal(snap.acts.marches.used, 1); assert.equal(snap.acts.marches.left, SPONSOR_MARCHES_DEFAULTS.dailyCount - 1);
});

test('an honest boundary departure: the transit record\'s rent is in the worst case; the expedition status route answers for it', async () => {
  const c = chain(); await c.flow.context({ schema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet: WALLET });
  const r = await c.flow.sponsoredMarchSubmit(bodyOf('expedition-9'));
  assert.equal(r.status, 'submitted'); assert.equal(r.name, 'ExpeditionDepart'); assert.equal(r.cost, String(EXPEDITION_WORST));
  assert.equal(r.status_route, DEVNET_EXPEDITION_ROUTES.status);
  assert.deepEqual(c.calls, ['getLatestBlockhash', 'getMultipleAccounts', 'getMinimumBalanceForRentExemption', 'getBalance', 'simulateTransaction', 'getBalance', 'sendTransaction']);
  assert.equal(c.store.state.sponsorJoin.acts.lamports, EXPEDITION_WORST);
  assert.equal(EXPEDITION_WORST - DEPART_WORST, TRANSIT_RENT);
  const s = await c.flow.expeditionStatus({ schema: DEVNET_EXPEDITION_STATUS_SCHEMA, signature: r.signature });
  assert.equal(s.status, 'confirmed');
});

test('refused before any simulation or send: a tip above the minimum, the wallet as signer, a foreign payer, tampered bytes, a bad signature, another device\'s key, an expired session', async () => {
  const none = async (c, p, want) => { await code(p, want); assert.equal(c.sims.length, 0, want); assert.equal(c.sent.length, 0, want); assert.equal(c.store.state.sponsorJoin?.acts, undefined, want); };
  { const c = chain(); const e = await code(c.flow.sponsoredMarchSubmit(bodyOf('depart-decisive-9')), 'SponsorMarchTip'); assert.equal(e.tip_min ?? e.extra?.tip_min ?? String(TIP), String(TIP)); assert.equal(c.sent.length, 0); }
  { const c = chain(); await none(c, c.flow.sponsoredMarchSubmit(bodyOf('depart-9', { over: { wallet: SESSION } })), 'SponsorActNotSession'); }
  { const c = chain({ payers: [encode(new Uint8Array(32).fill(0x56))] }); await none(c, c.flow.sponsoredMarchSubmit(bodyOf('depart-9')), 'SponsorActPayer'); }
  { const c = chain(); const m = Buffer.from(V.cases['depart-9'].message_b64, 'base64'); m[m.length - 1] ^= 1; await none(c, c.flow.sponsoredMarchSubmit(bodyOf('depart-9', { message: m })), 'LocalMarchMessageMismatch'); }
  { const c = chain(); await none(c, c.flow.sponsoredMarchSubmit(bodyOf('depart-9', { sig: Buffer.from(V.cases['depart-10'].session_sig_b64, 'base64') })), 'LocalMarchSigner'); }
  { const c = chain({ citizen: citizenBytes({ session: encode(new Uint8Array(32).fill(0x33)) }) }); await none(c, c.flow.sponsoredMarchSubmit(bodyOf('depart-9')), 'SponsorActNotSession'); }
  { const c = chain({ citizen: citizenBytes({ expiry: BigInt(NOW / 1000 - 1) }) }); await none(c, c.flow.sponsoredMarchSubmit(bodyOf('depart-9')), 'SponsorActSessionExpired'); }
  { const c = chain(); await none(c, c.flow.sponsoredMarchSubmit({ ...bodyOf('depart-9'), name: 'WideDepart' }), 'LocalMarchNotAllowed'); }
  { const c = chain(); await none(c, c.flow.sponsoredMarchSubmit({ ...bodyOf('expedition-9'), blockhash: V.cases['expedition-10'].blockhash }), 'LocalMarchInvalid'); }
});

test('a simulation that takes more than fee + escrow (+ rent) is refused: SponsorMarchOverCost, nothing counted, nothing sent, the bytes may come again', async () => {
  const c = chain({ moves: w => w + 1 });
  const e = await code(c.flow.sponsoredMarchSubmit(bodyOf('depart-9')), 'SponsorMarchOverCost');
  assert.match(e.message, /march refused/);
  assert.equal(c.sent.length, 0);
  assert.equal(c.store.state.sponsorJoin?.acts, undefined);
  assert.equal(c.book.snapshot().acts.inFlight.count, 0);
  assert.equal(c.book.snapshot().acts.marches.inFlight, 0);
});

test('the march limits and the shared SOL cap: per wallet, per day, and the Joins\' and acts\' one daily budget', async () => {
  { const c = chain({ limits: limitsOf({ sponsorMarchesPerWallet: 2 }) });
    for (const id of ['depart-9', 'depart-10']) assert.equal((await c.flow.sponsoredMarchSubmit(bodyOf(id))).status, 'submitted');
    await code(c.flow.sponsoredMarchSubmit(bodyOf('depart-11')), 'SponsorMarchWalletLimit');
    assert.equal(c.sent.length, 2); }
  { const c = chain({ limits: limitsOf({ sponsorMarchesDailyCount: 1 }) });
    await c.flow.sponsoredMarchSubmit(bodyOf('depart-9'));
    await code(c.flow.sponsoredMarchSubmit(bodyOf('depart-10')), 'SponsorMarchDailyCount'); }
  { // a SOL cap that holds two Departs' worst case and not three
    const sol = (2 * DEPART_WORST + 1) / 1e9;
    const c = chain({ limits: limitsOf({ sponsorJoinDailySol: sol }) });
    await c.flow.sponsoredMarchSubmit(bodyOf('depart-9')); await c.flow.sponsoredMarchSubmit(bodyOf('depart-10'));
    await code(c.flow.sponsoredMarchSubmit(bodyOf('depart-11')), 'SponsorActDailySol');
    assert.equal(c.sent.length, 2); }
  { // and a march counts against the act limits too
    const c = chain({ limits: limitsOf({ sponsorActsPerWallet: 1 }) });
    await c.flow.sponsoredMarchSubmit(bodyOf('depart-9'));
    await code(c.flow.sponsoredMarchSubmit(bodyOf('depart-10')), 'SponsorActWalletLimit'); }
});

test('configuration: --sponsor-marches needs --sponsor-acts; defaults (acts 2000/200/400 = r0ze Q-I25-A-1 (a); marches 200/20); resume checks the march record', () => {
  assert.deepEqual({ ...SPONSOR_ACTS_DEFAULTS }, { dailyCount: 2000, perWallet: 200, perIp: 400 });
  assert.deepEqual({ ...SPONSOR_MARCHES_DEFAULTS }, { dailyCount: 200, perWallet: 20 });
  const base = { cluster: 'devnet', sponsorJoin: true, sponsorJoinDailyCount: 30, sponsorJoinDailySol: 0.1 };
  assert.deepEqual(sponsorJoinConfigProblems({ ...base, sponsorMarches: true }), ['--sponsor-marches needs --sponsor-acts (a march is a fee-paid act that also funds its escrow)']);
  assert.deepEqual(sponsorJoinConfigProblems({ ...base, sponsorActs: true, sponsorMarchesPerWallet: 5 }), ['--sponsor-marches-* options need --sponsor-marches']);
  assert.deepEqual(sponsorJoinConfigProblems({ ...base, sponsorActs: true, sponsorMarches: true, sponsorMarchesDailyCount: 0 }), ['--sponsor-marches-daily-count must be a positive integer']);
  assert.deepEqual(sponsorJoinConfigProblems({ ...base, sponsorActs: true, sponsorMarches: true }), []);
  assert.deepEqual({ ...sponsorJoinLimits({ ...base, sponsorActs: true, sponsorMarches: true }).acts.marches }, { dailyCount: 200, perWallet: 20 });
  assert.equal(sponsorJoinLimits({ ...base, sponsorActs: true }).acts.marches, undefined, 'no march limits (and no marches) without the switch');
  // (parsed only: no listener is opened)
  const flags = ['--program', PROGRAM, '--season', '1', '--port', '41550', '--public-port', '41551', '--dev', '--pool-size', '1', '--cluster', 'devnet', '--rpc', 'https://rpc.devnet.example',
    '--sponsor-join', '--sponsor-join-daily-count', '30', '--sponsor-join-daily-sol', '0.1', '--sponsor-acts'];
  const c = loadFrontierConfig([...flags, '--sponsor-marches', '--sponsor-marches-daily-count', '50', '--sponsor-marches-per-wallet', '5']);
  assert.equal(c.sponsorMarches, true); assert.deepEqual({ ...sponsorJoinLimits(c).acts.marches }, { dailyCount: 50, perWallet: 5 });
  assert.equal(loadFrontierConfig(flags).sponsorMarches, false, 'off unless asked');
  assert.throws(() => loadFrontierConfig([...flags.slice(0, -1), '--sponsor-marches']), /--sponsor-marches needs --sponsor-acts/);
  const state = acts => ({ quota: {}, invitesUsed: {}, relayPending: {}, sponsorJoin: { day: '2026-12-07', count: 0, lamports: 0, wallets: {}, ips: {}, guests: {}, acts } });
  const acts = marches => ({ count: 1, lamports: 10, wallets: { [WALLET]: 1 }, ips: {}, ...(marches === undefined ? {} : { marches }) });
  validateRelayRecords(state(acts()));
  validateRelayRecords(state(acts({ count: 1, wallets: { [WALLET]: 1 } })));
  assert.throws(() => validateRelayRecords(state(acts({ count: -1, wallets: {} }))), /sponsored-act record is invalid/);
  assert.throws(() => validateRelayRecords(state(acts({ count: 1 }))), /sponsored-act record is invalid/);
});

test('a restart: a march sent before it still has its status, on its own route only; the same bytes are refused and the book counts one', async () => {
  for (const [id, own, schema, other, otherSchema] of [
    ['depart-9', 'marchStatus', DEVNET_MARCH_STATUS_SCHEMA, 'expeditionStatus', DEVNET_EXPEDITION_STATUS_SCHEMA],
    ['expedition-9', 'expeditionStatus', DEVNET_EXPEDITION_STATUS_SCHEMA, 'marchStatus', DEVNET_MARCH_STATUS_SCHEMA]]) {
    const before = chain(), { signature } = await before.flow.sponsoredMarchSubmit(bodyOf(id));
    const after = chain({ store: restarted(before.store) });
    const s = await after.flow[own]({ schema, signature }); assert.equal(s.status, 'confirmed'); assert.equal(s.signature, signature);
    await code(after.flow[other]({ schema: otherSchema, signature }), 'LocalMarchUnknownSignature');
    const e = await code(after.flow.sponsoredMarchSubmit(bodyOf(id)), 'LocalMarchMessageUsed');
    assert.deepEqual(e.detail, { signature }, 'and the refusal names the transaction, so the sender can follow it');
    assert.equal(after.sent.length, 0); assert.equal(after.book.snapshot().acts.marches.used, 1);
    // another march is as good as ever
    assert.equal((await after.flow.sponsoredMarchSubmit(bodyOf(id.replace('9', '10')))).status, 'submitted');
    assert.equal(after.book.snapshot().acts.marches.used, 2);
  }
});

// (when `expired` is said of every other march: frontier-act-sponsor.test.mjs, for a march is proven lost as an act is)
test('a march for which no newer blockhash could be read, or that an older gateway sent: `expired` once its own blockhash has run out; never from a node that does not know that one yet, or that is behind', async () => {
  // (read at slot 91: a blockhash of then lives until slot 241 at least)
  for (const [id, own, schema] of [['depart-9', 'marchStatus', DEVNET_MARCH_STATUS_SCHEMA], ['expedition-9', 'expeditionStatus', DEVNET_EXPEDITION_STATUS_SCHEMA]]) {
    const c = chain(); c.at.handed = null; const { signature } = await c.flow.sponsoredMarchSubmit(bodyOf(id)), word = async (valid, status, flow = c.flow) => { Object.assign(c.at, { valid, status }); return (await flow[own]({ schema, signature })).status; };
    assert.equal(await word([92, false], [95, null]), 'pending', 'a node that does not know the blockhash yet');
    assert.equal(await word([240, false], [240, null]), 'pending');
    assert.equal(await word([241, false], [241, null]), 'expired');
    assert.equal(await word([300, false], [299, null]), 'pending', '"not found" at a node that has not seen every block it could be in');
    assert.equal(await word([300, true], [300, null]), 'pending');
    assert.equal(await word([300, false], [300, { slot: 230, confirmationStatus: 'finalized', err: null }]), 'finalized');
    const next = chain({ store: restarted(c.store), valid: [92, false], status: [95, null] });
    assert.equal((await next.flow[own]({ schema, signature })).status, 'pending', 'and so after a restart');
    next.at.valid = [241, false]; next.at.status = [241, null]; assert.equal((await next.flow[own]({ schema, signature })).status, 'expired');
  }
  // the file of an older gateway, for a blockhash that one had handed out: its life counts from there, not from the march's own read later on
  const c = chain(); c.at.handed = 60; await c.flow.context({ schema: 'frontier-devnet-play-act-context-v1', wallet: WALLET });
  const { signature } = await c.flow.sponsoredMarchSubmit(bodyOf('depart-9')), old = JSON.parse(c.store.file), [mine] = Object.values(old.playSent);
  assert.deepEqual([mine.slot, mine.lastValid, mine.blockhash], [60, 300, V.cases['depart-9'].blockhash]); delete mine.lastValid;
  const next = chain({ store: memStore(old) });
  for (const [slot, want] of [[209, 'pending'], [210, 'expired']]) { Object.assign(next.at, { valid: [slot, false], status: [slot, null] }); assert.equal((await next.flow.marchStatus({ schema: DEVNET_MARCH_STATUS_SCHEMA, signature })).status, want); }
});

test('through the ROUTES, as a page asks: a march this gateway sent has a status; each kind answers on its own route only', async () => {
  // (the routes call every step as step(body, {ip}); the tests above call the steps themselves and cannot see that)
  for (const [id, own, schema, other, otherSchema] of [
    ['depart-9', DEVNET_MARCH_ROUTES.status, DEVNET_MARCH_STATUS_SCHEMA, DEVNET_EXPEDITION_ROUTES.status, DEVNET_EXPEDITION_STATUS_SCHEMA],
    ['expedition-9', DEVNET_EXPEDITION_ROUTES.status, DEVNET_EXPEDITION_STATUS_SCHEMA, DEVNET_MARCH_ROUTES.status, DEVNET_MARCH_STATUS_SCHEMA]]) {
    for (const surface of ['public', 'operator']) {
      const ctx = { devnetPlay: chain().flow }, post = (route, body) => devnetPlayRoutes[route](ctx, { json: async () => body, surface, ip: '203.0.113.7' });
      const { signature } = (await post(DEVNET_SPONSORED_MARCH_ROUTE, bodyOf(id))).body;
      const s = await post(own, { schema, signature });
      assert.equal(s.status, 200); assert.equal(s.body.status, 'confirmed'); assert.equal(s.body.signature, signature);
      const e = await code(post(other, { schema: otherSchema, signature }), 'LocalMarchUnknownSignature'); assert.equal(e.status, 404);
    }
  }
});

test('the route: public on the devnet listener, a funded route, rate-limited; 404 without --devnet-play; every refusal code has a JA and an EN page text', async () => {
  assert.ok(DEVNET_PLAY_PUBLIC_ROUTES.includes(DEVNET_SPONSORED_MARCH_ROUTE) && FRONTIER_PUBLIC_ROUTES.includes(DEVNET_SPONSORED_MARCH_ROUTE));
  assert.ok(FRONTIER_FUNDED_ROUTES.includes(DEVNET_SPONSORED_MARCH_ROUTE));
  assert.deepEqual(DEVNET_PLAY_IP_LIMITS[DEVNET_SPONSORED_MARCH_ROUTE], { burst: 10, perSecond: 0.5 });
  assert.equal(DEVNET_SPONSORED_MARCH_PATH, '/gw' + DEVNET_SPONSORED_MARCH_ROUTE.slice('POST '.length));
  await assert.rejects(devnetPlayRoutes[DEVNET_SPONSORED_MARCH_ROUTE]({ devnetPlay: null }, { json: async () => ({}) }), e => e.code === 'NotFound');
  // through the route: a march refusal is an HTTP one (the book's status), and the public listener passes the client address
  const c = chain({ limits: limitsOf({ sponsorMarchesPerWallet: 1 }) });
  const r = await devnetPlayRoutes[DEVNET_SPONSORED_MARCH_ROUTE]({ devnetPlay: c.flow }, { json: async () => bodyOf('depart-9'), surface: 'public', ip: '198.51.100.4' });
  assert.equal(r.status, 200); assert.equal(Object.keys(c.store.state.sponsorJoin.acts.ips).length, 1);
  await assert.rejects(devnetPlayRoutes[DEVNET_SPONSORED_MARCH_ROUTE]({ devnetPlay: c.flow }, { json: async () => bodyOf('depart-10'), surface: 'public', ip: '198.51.100.4' }),
    e => e.code === 'SponsorMarchWalletLimit' && e.status === 429);
  try {
    for (const lang of ['ja', 'en']) {
      setLang(lang);
      for (const k of SPONSOR_MARCH_CODES) {
        const t = failureText({ code: k });
        assert.ok(typeof t === 'string' && t.length > 8, `${lang} ${k}`);
        if (lang === 'en') assert.ok(!/[぀-ヿ一-鿿]/.test(t), `${k} has an English text: ${t}`);
      }
    }
  } finally { setLang('ja'); }
});
