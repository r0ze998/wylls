// launch-lane3 (2026-12-25): the sealed march of a player who started with the browser key — the page's sender
// (fguest-march.mjs createSponsoredMarchSender) under the page's own march flow (fmarch.mjs sendMarch), against the
// gateway's REAL operator-paid march (devnet-play-act.mjs sponsoredMarchSubmit, join-sponsor.mjs JoinSponsorBook) over
// a scripted chain. KEY-FREE: the session key's signature is the fixed vector's (test/fixtures/march-sponsor-vectors.json:
// a public key and its signatures only), looked up by the exact message it was made for — so a page that built one byte
// differently finds no signature —, and the pool payer's co-signature is a stand-in. No network, no devnet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { decode, encode } from '../client/src/base58.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { minTipLamports } from '../../permutation-server/web/sdk/frontier/fees.mjs';
import * as book from '../../permutation-server/web/frontier/marchbook.mjs';
import { createLocalMarchSender, devnetMarchLane, memoryStorage, postLocalMarch } from '../../permutation-server/web/frontier/flocalplay-march.mjs';
import * as localMarch from '../../permutation-server/web/frontier/flocalplay-march.mjs';
import { DEVNET_SPONSORED_MARCH_PATH, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA } from '../../permutation-server/web/frontier/fsponsored-act.mjs';
import { SPONSORED_MARCH_PARTS, guestMarchClosedText } from '../../permutation-server/web/frontier/fguest-act.mjs';
import * as localAct from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import { devnetPlayOf } from '../../permutation-server/web/frontier/fdevnetplay.mjs';
import { createSponsoredMarchSender, SPONSORED_MARCH_NOT_SENT, GUEST_LOOK_EVERY_MS, GUEST_OVER_FROM_MS, GUEST_UNSEEN_MS,
  GUEST_MARCH_CLOSED, guestMarchAnswer, guestMarchText, guestHeldText, guestLookText, guestLookNotice, guestLookAnswer, guestLookGone, guestOrderCard, guestSend, guestStoppedText, use } from '../../permutation-server/web/frontier/fguest-march.mjs';
import { TRANSIT_OUTCOMES } from '../../permutation-server/web/frontier/flog.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { statusOf, renderStatus } from '../../permutation-server/web/frontier/hud/status.mjs';
import { createDevnetPlayAct, CITIZEN_SESSION, SEASON_MARCH, DEVNET_BLOCKHASH_SHARE_MS } from '../src/frontier/devnet-play-act.mjs';
import { LOCAL_MARCH_PRESEND_REFUSALS } from '../src/frontier/local-play-march.mjs';
import { JoinSponsorBook, sponsorJoinLimits } from '../src/frontier/join-sponsor.mjs';
import { devnetPlayRoutes } from '../src/frontier/routes/devnet-play.mjs';
import { errorResponse } from '../src/routes/errors.mjs';
import { addEnglish, setLang } from '../../permutation-server/web/lang.mjs';
import MARCH_EN from '../../permutation-server/web/lang/en-frontier-march.mjs';
import { loadAgainTexts } from '../../permutation-server/web/frontier/fagain-load.mjs';
import { againTexts } from '../../permutation-server/web/frontier/fagain.mjs';
import { heldMarchAnswer } from '../../permutation-server/web/frontier/screens/villageorders.mjs';
import { composerArrival, composerMarch } from '../../permutation-server/web/frontier/screens/march.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { sendMarch, sendMarchRetrying, tipOptions } from '../../permutation-server/web/frontier/fmarch.mjs';
import { render as marchCard, unsentWords } from '../../permutation-server/web/frontier/hud/marchcard.mjs';
import { render as marchList } from '../../permutation-server/web/frontier/screens/tracker.mjs';
import { render as hostList } from '../../permutation-server/web/frontier/screens/host.mjs';
import { attentionItems } from '../../permutation-server/web/frontier/hud/hud.mjs';
import { turnModel } from '../../permutation-server/web/frontier/hud/turnlist.mjs';
import { keepName, tileName } from '../../permutation-server/web/frontier/hud/place.mjs';
import { createFogger, resetFogNow } from '../../permutation-server/web/frontier/map/fog.mjs';
import { pack, encodePath } from '../../permutation-server/web/frontier/seal.mjs';

// (what comes after the page's first load, as a running page has it: controller.mjs startPlay and marchFile)
await loadAgainTexts(); addEnglish({ late: MARCH_EN }); use(SPONSORED_MARCH_PARTS);
const V = JSON.parse(readFileSync(new URL('./fixtures/march-sponsor-vectors.json', import.meta.url), 'utf8'));
const CTL = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
const PROGRAM = encode(new Uint8Array(32).fill(0x61)), SEASON_ID = '1', HASH = 'c3'.repeat(32);
const WALLET = encode(new Uint8Array(32).fill(0x77)), PAYER = encode(new Uint8Array(32).fill(0x55)), SESSION = V.session;
const SEASON = { minRevealPriorityMilli: 1000, revealCuLimit: 200_000, revealLoadedLimit: 65_536, marchFee: 20_000n, sealBond: 50_000n };
const TIP = minTipLamports(SEASON.minRevealPriorityMilli, SEASON.revealCuLimit, SEASON.revealLoadedLimit);
const A = seasonAddresses(PROGRAM, SEASON_ID), CITIZEN_AT = A.of('Citizen', { wallet: WALLET });
const VILLAGE = { p: 128, q: -60, site: 3 }, PROVINCE = { p: 128, q: -60 }, ORIGIN = 'https://world.example';
const DEPART = V.cases['depart-9'], F = DEPART.body.fields;
const hex = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));
const FIELDS = Object.freeze({ host_id: BigInt(F.host_id), commit: hex(F.commit), seal: hex(F.seal), arrive_bell: F.arrive_bell, tip: BigInt(F.tip), transit_slot: F.transit_slot });
const ROOT = createHash('sha256').update(Buffer.concat([Buffer.from(F.commit, 'hex'), createHash('sha256').update(Buffer.from(F.seal, 'hex')).digest()])).digest('hex');
const T0 = Date.UTC(2026, 11, 7, 10, 0, 0);

const row = b => ({ owner: PROGRAM, executable: false, lamports: 1, data: [Buffer.from(b).toString('base64'), 'base64'] });
function account(magic, size, fill) { const b = new Uint8Array(size), v = new DataView(b.buffer); b.set(Buffer.from(magic), 0); v.setBigUint64(8, 1n, true); fill(b, v); return b; }
const citizen = (session, expiry) => account('PSF1CITZ', 384, (b, v) => { v.setUint16(16, 2, true); b.set(decode(WALLET), 64); b.set(decode(session), CITIZEN_SESSION.SESSION); v.setBigInt64(CITIZEN_SESSION.SESSION_EXPIRY, expiry, true); b.set(decode(CITIZEN_AT).subarray(0, 8), 208); });
const ROWS = new Map([
  [A.of('Holding', VILLAGE), account('PSF1HOLD', 1280, (b, v) => { v.setInt16(64, VILLAGE.p, true); v.setInt16(66, VILLAGE.q, true); b[68] = VILLAGE.site; b.set(decode(CITIZEN_AT), 72); })],
  [A.of('Province', PROVINCE), account('PSF1PROV', 4096, (b, v) => { v.setInt16(64, PROVINCE.p, true); v.setInt16(66, PROVINCE.q, true); })],
  [A.season, (() => { const b = Buffer.alloc(SEASON_MARCH.SIZE); b.write(SEASON_MARCH.MAGIC, 0, 'latin1'); b.writeBigUInt64LE(1n, 8); b.writeBigUInt64LE(SEASON.marchFee, SEASON_MARCH.MARCH_FEE);
    b.writeBigUInt64LE(SEASON.sealBond, SEASON_MARCH.SEAL_BOND); b.writeUInt32LE(SEASON.minRevealPriorityMilli, SEASON_MARCH.MIN_REVEAL_PRIORITY_MILLI); b.writeUInt32LE(SEASON.revealCuLimit, SEASON_MARCH.REVEAL_CU_LIMIT);
    b.writeUInt32LE(SEASON.revealLoadedLimit, SEASON_MARCH.REVEAL_LOADED_LIMIT); return new Uint8Array(b); })()]]);

/**
 * One world: the gateway's real flow and routes over a scripted chain, and the page's sender against it through `fetch`.
 * `chain` is what the script answers with (changed by a test as time passes); `http` replaces an answer on its way.
 */
function world({ marches = true, limits = {}, session = SESSION, expiry = BigInt(T0 / 1000 + 86_400), storage = memoryStorage() } = {}) {
  const clock = { t: T0 }, posts = [], sent = [];
  const chain = { height: 1_000, slot: 90, status: { slot: 93, confirmationStatus: 'confirmed', err: null }, sim: null, send: null, blockhash: DEPART.blockhash, valid: true };
  const rpc = async (method, params) => {
    // (the newest final block is 32 behind the newest one)
    if (method === 'getLatestBlockhash') { const back = params[0].commitment === 'finalized' ? 32 : 0; return { result: { context: { slot: chain.slot - back }, value: { blockhash: chain.blockhash, lastValidBlockHeight: chain.height - back + 150 } } }; }
    if (method === 'getMultipleAccounts') return { result: { context: { slot: chain.slot }, value: params[0].map(a => (a === CITIZEN_AT ? row(citizen(session, expiry)) : ROWS.has(a) ? row(ROWS.get(a)) : null)) } };
    if (method === 'getBalance') return { result: { context: { slot: chain.slot }, value: 50_000_000 } };
    if (method === 'simulateTransaction') return { result: { context: { slot: chain.slot }, value: { err: chain.sim, logs: [], accounts: [{ lamports: 50_000_000 - 10_000 }] } } };
    if (method === 'sendTransaction') { sent.push(params[0]); return chain.send ? chain.send() : { result: encode(Buffer.from(params[0], 'base64').subarray(1, 65)) }; }
    if (method === 'isBlockhashValid') return { result: { context: { slot: chain.slot }, value: chain.valid } };
    if (method === 'getSignatureStatuses') return { result: { context: { slot: chain.slot }, value: [chain.status] } };
    return { error: { code: -1 } };
  };
  const lim = sponsorJoinLimits({ cluster: 'devnet', sponsorJoin: true, sponsorJoinDailyCount: 30, sponsorJoinDailySol: 0.1, sponsorJoinPerWallet: 1, sponsorJoinPerIp: 3, sponsorJoinPerGuest: 1, sponsorActs: true, sponsorMarches: marches, ...limits });
  const store = { state: {}, save() {} }, bk = new JoinSponsorBook({ limits: lim, store, now: () => clock.t, log: () => {} });
  const flow = createDevnetPlayAct({ cfg: { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: PROGRAM, seasonId: SEASON_ID, devnetPlay: true, devnetPlayRulesetHash: HASH, sponsorJoin: true, sponsorActs: true, sponsorMarches: marches },
    rpc, now: () => clock.t, sponsor: { book: bk, payers: { draw: () => PAYER, has: a => a === PAYER, cosign: (_a, m) => createHash('sha512').update(Buffer.from(m)).digest() } } });
  // the gateway's own route table and error answers, as the page's fetch meets them
  const http = { swap: null, answer: (status, out, headers = {}) => ({ ok: status === 200, status, headers: { get: k => headers[k.toLowerCase()] ?? null }, text: async () => JSON.stringify(out) }) };
  const fetcher = async (url, init) => {
    const path = new URL(url).pathname.replace('/gw/', '/'), body = JSON.parse(init.body);
    posts.push({ path, body });
    const run = async () => {
      let status = 200, out;
      // (the march status route hands the flow a second argument that `marchStatus` takes for the march's name, and so
      //  answers 404 for every march — found by this test, told to the gateway's owner 2026-12-25 —: asked of the flow
      //  directly here, as the gateway's own tests do; what the page does with that 404 is a test of its own below)
      const step = path.endsWith('/march/status') ? async () => ({ body: await flow.marchStatus(body) }) : devnetPlayRoutes[`POST ${path}`];
      try { out = (await step({ devnetPlay: flow }, { surface: 'public', ip: '203.0.113.7', json: async () => body })).body; } catch (e) { const r = errorResponse(e); status = r.status; out = r.body; }
      return http.answer(status, out);
    };
    return http.swap ? http.swap(path, run) : run();
  };
  const own = { identity: Object.freeze({ address: WALLET, programId: PROGRAM, seasonAddress: A.season, cluster: 'devnet' }), signer: { address: WALLET, destroyed: false },
    session: { address: SESSION, sign: async m => { const c = Object.values(V.cases).find(x => Buffer.from(x.message_b64, 'base64').equals(Buffer.from(m))); assert.ok(c, 'the message is, byte for byte, the one the vector was signed for'); return new Uint8Array(Buffer.from(c.session_sig_b64, 'base64')); } } };
  const on = { value: marches }, flushed = { n: 0, fail: false };
  const lane = devnetMarchLane(SEASON_ID);
  const make = (over = {}) => createSponsoredMarchSender({ allowed: () => ({ ok: true, relay: ORIGIN }), on: () => on.value, identity: () => own.identity, rulesetHash: () => HASH, signer: () => own.signer, session: () => own.session,
    lane, storage, bookKey: 'guest', flush: async () => { flushed.n++; if (flushed.fail) throw Object.assign(new Error('x'), { code: 'NoIndexedDB' }); },
    post: (o, p, b) => postLocalMarch(o, p, b, { fetch: fetcher }), postMarch: (o, b) => SPONSORED_MARCH_PARTS.postSponsoredMarch(o, b, { fetch: fetcher }), wait: async () => {}, tries: 3, now: () => clock.t, ...over });
  return { clock, chain, posts, sent, http, on, own, flushed, storage, flow, bk, sender: make(), make, entry: () => book.loadBook(storage, 'guest')[0] ?? null };
}
/** The march as fmarch.mjs sendMarch hands it over: sealed and KEPT first, then submitted, then its answer written. */
async function press(w, sender = w.sender, send = undefined) {
  const entry = book.entryOf({ host: FIELDS.host_id, transitSlot: 0, departBell: 18, arriveBell: 21, holding: 'H', plain: new Uint8Array(37), salt: new Uint8Array(32), commit: FIELDS.commit, sealRoot: hex(ROOT), ctHash: new Uint8Array(32), round: 1, tip: FIELDS.tip });
  book.saveBook(w.storage, 'guest', book.addSealed(book.loadBook(w.storage, 'guest'), entry));
  const save = p => book.saveBook(w.storage, 'guest', book.mark(book.loadBook(w.storage, 'guest'), entry, p));
  const d = sender.depsFor({ holding: VILLAGE, province: PROVINCE, ...(send ? { send } : {}) }), r = await d.submit({ name: 'Depart', fields: FIELDS });
  if (!r.ok) { if (r.code !== 'network') save({ state: 'failed', failure: r.code }); return r; }
  save({ state: 'sent', signature: r.signature });
  return { ...r, track: () => d.track(r.signature) };
}
const marchPosts = w => w.posts.filter(p => p.path === DEVNET_SPONSORED_MARCH_PATH.replace('/gw/', '/'));
const ME = (over = {}) => ({ latestSlot: 0, transits: [], ...over });
const ON_ITS_WAY = { holding: [128, -60, 3], transitSlot: 0, state: 1, host: F.host_id, departBell: 18, arriveBell: 21, sealRoot: ROOT, tip: F.tip };

test('the switch is read from the gateway\'s own info, with the rest of it (fdevnetplay.mjs): on, off, and a gateway from before it', () => {
  const of = v => { const dp = devnetPlayOf(v, { origin: ORIGIN, programId: PROGRAM, season: A.season, seasonId: SEASON_ID, rulesetHash: HASH }); assert.ok(Object.isFrozen(dp.sponsoredMarches)); return [...dp.sponsoredMarches]; };
  const info = world().flow.info();
  assert.deepEqual(of(info), ['Depart', 'ExpeditionDepart']); assert.deepEqual(of(world({ marches: false }).flow.info()), []);
  for (const marches of [undefined, null, [], { sponsored: true }, { sponsored: true, commands: 'Depart' }, { sponsored: 'yes', commands: ['Depart'] }, { sponsored: true, commands: ['WideDepart', 7] }]) assert.deepEqual(of({ ...info, marches }), [], JSON.stringify(marches));
});

test('the page asks the switch again while it is off: at most once a minute, one question at a time; an answer that is no answer changes nothing', async () => {
  const from = CTL.indexOf('export const MARCH_PAYS_EVERY_MS'), end = '\n}\n', to = CTL.indexOf(end, CTL.indexOf('function askMarchPays(')) + end.length; assert.ok(from > 0 && to > from);
  const clock = { t: T0 }, asked = [], told = [], FS = { season: { rulesetHash: HASH }, notice: null }; let answer = { sponsoredMarches: [], sponsoredActs: ['Harvest'] };
  const page = new Function('devnetPlay', 'devnetPlayMod', 'io', 'FS', 'guestMarchReady', 'invalidate', 'Date', `${CTL.slice(from, to).replace(/^export /gm, '')}\nreturn { askMarchPays, marchPaysNow, unpaid: () => !ordersPaid, start: dp => { marchPays = dp.sponsoredMarches; marchPaysAt = Date.now(); } };`)(
    { relay: ORIGIN }, { readDevnetPlay: async q => { asked.push(q.origin); return answer; } }, { pinned: () => 'pin' }, FS, () => told.push('file'), (...k) => told.push(k.join()), { now: () => clock.t });
  const ask = async (ms, o) => { clock.t += ms; page.askMarchPays(o); await new Promise(r => setImmediate(r)); };
  page.start({ sponsoredMarches: [] }); assert.equal(page.marchPaysNow(), false);
  await ask(59_000); assert.equal(asked.length, 0, 'read a moment ago'); await ask(1_000); assert.deepEqual(asked, [ORIGIN]); assert.deepEqual(told, []);
  await ask(0, { force: true }); assert.equal(asked.length, 2, 'after a refusal that says it is off: at once');
  await ask(60_000, { every: 300_000 }); assert.equal(asked.length, 2, 'by itself, while somebody only looks: slowly');
  answer = null; await ask(60_000); assert.deepEqual([asked.length, page.marchPaysNow()], [3, false]);
  // (whether it pays any order at all comes with the same answer: the words for a march that cannot go promise nothing else then)
  assert.equal(page.unpaid(), false); answer = { sponsoredMarches: [], sponsoredActs: [] }; await ask(60_000); assert.deepEqual([page.unpaid(), told.splice(0)], [true, ['file', 'panel,map']], 'the words on the screen are drawn again');
  answer = null; await ask(60_000); assert.deepEqual([page.unpaid(), told], [true, []], 'no answer: as it was');
  // (found on the screen 2026-12-26: a notice that marches are not open stood on after they were, in the words of "not open yet")
  const shut = FS.notice = { ok: false, shut: true };
  answer = { sponsoredMarches: ['ExpeditionDepart'], sponsoredActs: ['Harvest'] }; await ask(60_000); assert.deepEqual([page.marchPaysNow(), page.unpaid()], [false, false], 'the boundary departure is not sent from here'); told.length = 0;
  assert.equal(FS.notice, shut, 'still true: it stands');
  answer = { sponsoredMarches: ['Depart', 'ExpeditionDepart'], sponsoredActs: ['Harvest'] }; await ask(60_000); assert.equal(page.marchPaysNow(), true); assert.deepEqual(told, ['file', 'panel,map']);
  assert.equal(FS.notice, null, 'marches are open: it is gone');
  answer = { sponsoredMarches: [], sponsoredActs: ['Harvest'] }; await ask(60_000); const other = FS.notice = { ok: false, code: 'Cooldown' };
  answer = { sponsoredMarches: ['Depart'], sponsoredActs: ['Harvest'] }; await ask(60_000); assert.deepEqual([page.marchPaysNow(), FS.notice], [true, other], 'any other notice stays');
  assert.match(CTL, /setNotice\(\{ ok: false, loss: true, retry: false, shut: true, text: /, 'the press while they are closed'); assert.match(CTL, /failed\(\{ \.\.\.r, shut, /, 'and the answer that they were closed meanwhile');
  answer = null; await ask(60_000); assert.equal(page.marchPaysNow(), true, 'a lost answer does not close it');
  // the open page asks by itself, and the guide knows (hud/firststeps.mjs marchOpenFor reads FS.marchUnpaid)
  assert.match(CTL, /if \(!hidden\(\) && marchUnpaidNow\(\)\) askMarchPays\(\{ every: 5 \* MARCH_PAYS_EVERY_MS \}\);/);
  assert.match(CTL, /const marchUnpaidNow = \(\) => !localPlay && browserKeyNow\(\) !== null && !marchPaysNow\(\);/);
  assert.match(CTL, /Object\.defineProperty\(FS, 'marchUnpaid', \{ configurable: true, enumerable: false, get: marchUnpaidNow \}\);/);
  assert.match(CTL, /Object\.defineProperty\(FS, 'ordersUnpaid', \{ configurable: true, enumerable: false, get: \(\) => !ordersPaid \}\);/);
  assert.match(CTL, /ordersPaid = !devnetPlay \|\| devnetPlay\.sponsoredActs\.length > 0;/); assert.match(CTL, /text: \(\) => guestMarchClosedText\(!ordersPaid\) \}\);/);
});

test('one press: the vector\'s exact message, one POST the real gateway takes, one send; the payer\'s signature names it; followed to its landing', async () => {
  const w = world();
  const r = await press(w);
  assert.deepEqual([r.ok, r.outcome], [true, undefined], JSON.stringify(r));
  assert.equal(marchPosts(w).length, 1); assert.equal(w.sent.length, 1);
  const body = marchPosts(w)[0].body;
  assert.deepEqual(Object.keys(body), ['schema', 'wallet', 'name', 'subject', 'fields', 'transaction_b64']);
  assert.equal(body.schema, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA);
  assert.deepEqual({ name: body.name, subject: body.subject, fields: body.fields }, DEPART.body);
  assert.equal(BigInt(body.fields.tip), TIP);
  const tx = Buffer.from(w.sent[0], 'base64');
  assert.equal(r.signature, encode(tx.subarray(1, 65)), 'the transaction\'s name on the chain: the payer\'s signature');
  assert.equal(encode(tx.subarray(65, 129)), encode(Buffer.from(DEPART.session_sig_b64, 'base64')));
  assert.deepEqual([w.entry().state, w.entry().signature, w.sender.held(F.host_id)], ['sent', r.signature, [r.signature]]);
  assert.deepEqual(await r.track(), { ok: true, slot: null });
  assert.equal(w.bk.snapshot().acts.marches.used, 1);
});

test('the march is KEPT as sent, encrypted write included, before anything leaves the page', async () => {
  const w = world(); let at = null;
  w.http.swap = (path, run) => { if (path.endsWith('/march/sponsored')) at = { entry: w.entry(), flushed: w.flushed.n }; return run(); };
  await press(w);
  assert.equal(at.entry.state, 'sent'); assert.equal(at.entry.signature, undefined, 'its name on the chain is not known yet');
  assert.equal(at.entry.posted.by, encode(Buffer.from(DEPART.session_sig_b64, 'base64'))); assert.equal(at.entry.posted.height, '1150'); assert.equal(at.flushed, 1);
  // a browser that cannot keep it: nothing leaves, and the entry is let go
  const n = world(); n.flushed.fail = true;
  const r = await press(n);
  assert.deepEqual([r.ok, r.code, marchPosts(n).length, n.entry().state, n.entry().posted], [false, 'NoIndexedDB', 0, 'failed', undefined]);
});

test('refused before the send: the reason comes back with what it carries, the army is free, nothing was sent', async () => {
  { const w = world(); w.chain.sim = { InstructionError: [2, { Custom: 26 }] };   // the simulation: the province is not resolved yet
    const r = await press(w); assert.deepEqual([r.ok, r.code, r.programCode, r.sent, w.sent.length], [false, 'LocalActRejected', 26, undefined, 0]); assert.deepEqual(w.sender.held(null), []); assert.equal(w.entry().state, 'failed'); }
  { const w = world({ limits: { sponsorMarchesPerWallet: 1 } }); assert.equal((await press(w)).ok, true);
    book.saveBook(w.storage, 'guest', []); w.clock.t += DEVNET_BLOCKHASH_SHARE_MS; w.chain.blockhash = V.cases['depart-10'].blockhash;
    const r = await press(w); assert.deepEqual([r.ok, r.code, w.sent.length], [false, 'SponsorMarchWalletLimit', 1]);
    assert.equal(r.retryAt, Date.UTC(2026, 11, 7, 15) / 1000, 'when the day of the operator begins again: 00:00 in Japan'); }
  { const w = world({ expiry: BigInt(T0 / 1000 - 1) }); assert.equal((await press(w)).code, 'SponsorActSessionExpired'); assert.equal(w.sent.length, 0); }
  { const w = world({ session: encode(new Uint8Array(32).fill(0x33)) }); assert.equal((await press(w)).code, 'SponsorActNotSession'); assert.equal(w.sent.length, 0); }
  // the operator switched it off after the page read the info
  { const w = world({ marches: false }); w.on.value = true; assert.equal((await press(w)).code, 'SponsorMarchOff'); assert.equal(marchPosts(w).length, 1); assert.deepEqual(w.sender.held(null), []); }
  // off by the info: nothing is even asked
  { const w = world({ marches: false }); assert.equal((await press(w)).code, 'SponsorMarchOff'); assert.equal(w.posts.length, 0); }
  // the send itself refused by the RPC's own check (its preflight): not taken
  { const w = world(); w.chain.send = () => ({ error: { code: -32002, message: 'Transaction simulation failed: Error processing Instruction 2: custom program error: 0x1f', data: { err: { InstructionError: [2, { Custom: 31 }] } } } });
    const r = await press(w); assert.deepEqual([r.code, r.programCode], ['LocalActRejected', 31]); assert.deepEqual(w.sender.held(null), []); }
});

test('a busy world names its wait — in the answer, or only in its header; at the send, or already at the read before it —: carried to the player, the army free, the POST not repeated', async () => {
  const busy = (http, body, headers) => http.answer(503, { error: 'x', code: 'LocalActRpcUnavailable', ...body }, headers);
  for (const [at, posts] of [['/march/sponsored', 1], ['/act/context', 0]]) for (const [body, headers, wait, ja] of [
    [{ retryIn: 10 }, { 'retry-after': '10' }, { retryIn: 10 }, /10 秒ほど待ってから、もう一度押してください。$/], [{}, { 'retry-after': '12' }, { retryIn: 12 }, /12 秒ほど待ってから/], [{ retryIn: 1 }, {}, { retryIn: 1 }, /2 秒ほど待ってから/],
    [{}, {}, {}, /少し待ってから、もう一度押してください。$/]]) {
    const w = world(); w.http.swap = async (path, run) => (path.endsWith(at) ? busy(w.http, body, headers) : run());
    const r = await press(w), told = guestMarchAnswer({ ok: false, step: 'sent', arriveBell: 21, code: r.code }, r);
    assert.deepEqual([r.ok, r.code, r.sent, marchPosts(w).length, w.sent.length, w.sender.held(null).length], [false, 'LocalActRpcUnavailable', undefined, posts, 0, 0]);
    assert.deepEqual({ ...(r.retryIn ? { retryIn: r.retryIn } : {}), ...(r.retryAt ? { retryAt: r.retryAt } : {}) }, wait);
    setLang('ja'); assert.match(told.text(), ja); setLang('en'); assert.doesNotMatch(told.text(), /[\u3040-\u30ff\u3400-\u9fff]/); setLang('ja');
  }
});

test('every refusal the gateway makes before its send is on the list, read from its source; the two that may be a sent march are not', () => {
  const act = readFileSync(new URL('../src/frontier/devnet-play-act.mjs', import.meta.url), 'utf8'), sponsor = readFileSync(new URL('../src/frontier/join-sponsor.mjs', import.meta.url), 'utf8');
  const part = (src, from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a > 0 && b > a, from); return src.slice(a, b); };
  const said = [part(act, 'async sponsoredMarchSubmit(', '\n    },'), part(act, 'const sponsoredSend = async', '\n  };'), part(act, 'const requireSponsor =', '\n'), part(act, 'const balanceOf =', '\n'), part(sponsor, 'reserveAct({', '\n  }\n}'),
    ...(sponsor.includes('const ACT_REFUSAL = ') ? [part(sponsor, 'const ACT_REFUSAL = ', '\n}')] : [])].join('\n');   // (a gateway that shares its places out names the limits in a table)
  const named = new Set([...said.matchAll(/'((?:LocalMarch|LocalAct|SponsorMarch|SponsorAct)[A-Z][A-Za-z]*)'/g)].map(m => m[1]).filter(c => !['LocalActError', 'LocalMarchError'].includes(c)));
  assert.ok(named.size > 20, [...named].join());
  // (the shared march checks' own refusals; the four of local play's relay alone are never said on this route)
  for (const c of LOCAL_MARCH_PRESEND_REFUSALS) if (!['LocalMarchBusy', 'LocalMarchClosed', 'ResidentAlreadyActed', 'ResidentTurnUnavailable'].includes(c)) named.add(c);
  const perhaps = ['LocalMarchMessageUsed', 'LocalActSendRefused'];
  for (const c of named) assert.equal(SPONSORED_MARCH_NOT_SENT.includes(c), !perhaps.includes(c), c);
  for (const c of perhaps) assert.ok(named.has(c), c);
  for (const c of SPONSORED_MARCH_NOT_SENT) assert.ok(named.has(c) || ['NotFound', 'RateLimited', 'OperatorLowFunds'].includes(c), `${c}: not a refusal of this route`);
  for (const c of ['RelayUnavailable', 'RelayTimeout', 'LocalActNoAnswer', 'SponsoredMarchNoAnswer']) assert.ok(!SPONSORED_MARCH_NOT_SENT.includes(c), c);
});

test('perhaps sent: no answer, a proxy\'s 502, an unbelievable answer, an unknown code — one POST, the army is held, never sent again', async () => {
  const cases = {
    silence: async run => { await run(); throw new Error('ECONNRESET'); },
    proxy502: async run => { await run(); return { ok: false, status: 502, text: async () => JSON.stringify({ code: 'RelayUnavailable' }) }; },
    notJson: async run => { await run(); return { ok: false, status: 504, text: async () => '<html>' }; },
    newCode: async run => { await run(); return { ok: false, status: 418, text: async () => JSON.stringify({ code: 'SomethingNew' }) }; },
    otherSeal: async run => { const r = JSON.parse(await (await run()).text()); return { ok: true, status: 200, text: async () => JSON.stringify({ ...r, seal_root: '00'.repeat(32) }) }; },
  };
  for (const [name, f] of Object.entries(cases)) {
    const w = world(); w.http.swap = (path, run) => (path.endsWith('/march/sponsored') ? f(run) : run());
    const r = await press(w);
    assert.deepEqual([r.ok, r.code, r.sent], [false, 'network', true], name);
    assert.deepEqual([w.entry().state, w.entry().signature, w.sender.held(F.host_id).length, w.sent.length], ['sent', undefined, 1, 1], name);
    // another press for the same army: refused before a byte leaves, and the kept march is still the first one
    const kept = JSON.stringify(w.entry()), n = w.posts.length;
    await assert.rejects(() => press(w), /already sent/, name);
    const again = await w.sender.depsFor({ holding: VILLAGE, province: PROVINCE }).submit({ name: 'Depart', fields: FIELDS });
    assert.deepEqual([again.code, w.posts.length, JSON.stringify(w.entry())], ['LocalMarchHeld', n, kept], name);
    // and a reload (a new sender over the same book) still holds it
    assert.equal(w.make().held(F.host_id).length, 1, name);
  }
});

test('the relay\'s own send failed after it named the transaction: followed by that name', async () => {
  const w = world(); w.chain.send = () => ({ error: { code: -32005, message: 'node is behind' } });
  const r = await press(w);
  assert.deepEqual([r.ok, r.outcome, r.relayCode], [true, 'unknown', 'LocalActSendRefused']);
  assert.equal(r.signature, encode(Buffer.from(w.sent[0], 'base64').subarray(1, 65)));
  const u = world(); u.chain.send = () => { throw new Error('timeout'); };
  const q = await press(u); assert.deepEqual([q.ok, q.outcome], [true, 'unknown']);
});

test('the same bytes were posted before (a proxy or the browser sent them twice): followed by the name the answer gives, never posted again; one that still waits in line is not called sent', async () => {
  const twice = async detail => {
    const w = world(); let name = null;
    w.http.swap = async (path, run) => { if (!path.endsWith('/march/sponsored')) return run(); name = JSON.parse(await (await run()).text()).signature; return w.http.answer(409, { error: 'x', code: 'LocalMarchMessageUsed', detail: detail(name) }); };
    const r = await press(w); return { w, r, name };
  };
  for (const detail of [signature => ({ signature }), signature => ({ signature, sent: false })]) {
    const { w, r, name } = await twice(detail);
    assert.deepEqual([r.ok, r.outcome, r.signature, marchPosts(w).length, w.sender.held(null)], [true, 'unknown', name, 1, [name]]);
    assert.deepEqual(await r.track(), { ok: true, slot: null });
  }
  // still in line for as long as the page follows it: not known — the words claim neither "sent" nor "not sent"
  const { w, r, name } = await twice(signature => ({ signature, sent: false })); w.chain.status = null;
  assert.equal((await r.track()).state, 'unconfirmed'); assert.deepEqual(w.sender.held(null), [name]);
  assert.doesNotMatch(both(guestHeldText).ja, /送りました|送信済み/); assert.doesNotMatch(both(guestHeldText).en, /was sent|has been sent/i);
  // (an answer without a name, main's today: nobody knows, held by this page's own name)
  const old = await twice(() => undefined); assert.deepEqual([old.r.ok, old.r.code, old.w.sender.held(null).length], [false, 'network', 1]);
});

test('"over" from the relay is one node\'s word: not believed right after the send, and later only the herald\'s record says that the army never left', async () => {
  // a node that is ahead calls the blockhash over while another has not seen the march: it lands a moment later
  { const w = world(); const r = await press(w); w.chain.status = null; w.chain.valid = false; let polls = 0;
    w.http.swap = async (path, run) => { if (path.endsWith('/march/status') && ++polls === 3) { w.chain.status = { slot: 93, confirmationStatus: 'confirmed', err: null }; } return run(); };
    assert.deepEqual(await r.track(), { ok: true, slot: null }); assert.equal(polls, 3); }
  // once a blockhash of that age can be over, the word ends the following — the march stays held, and is looked for
  { const w = world(); const r = await press(w); w.chain.status = null; w.chain.valid = false; let polls = 0; w.clock.t += GUEST_OVER_FROM_MS; w.chain.height += 183; w.chain.slot = 301;
    w.http.swap = async (path, run) => { if (path.endsWith('/march/status')) polls++; return run(); };
    assert.deepEqual(await r.track(), { ok: false, state: 'unconfirmed', code: 'Unconfirmed' }); assert.equal(polls, 1); assert.deepEqual(w.sender.held(null), [r.signature]);
    // … it had landed after all
    assert.equal((await w.sender.look(ME({ transits: [ON_ITS_WAY] })))[0].state, 'landed'); }
  { const w = world(); const { signature: name } = await press(w), sender = w.make(); w.chain.status = null; w.chain.valid = false;
    assert.deepEqual(await sender.look(ME({ latestSlot: 1e9 }), { nowBell: 19 }), []); assert.equal(w.entry().state, 'sent', 'too early');
    w.clock.t += GUEST_OVER_FROM_MS; w.chain.height += 151; w.chain.slot = 301;
    assert.deepEqual(await sender.look(ME({ latestSlot: 1e9 }), { nowBell: 19 }), [], 'the record in hand was read before this was known'); w.clock.t += GUEST_LOOK_EVERY_MS;
    assert.deepEqual(await sender.look(ME({ latestSlot: 301 }), { nowBell: 19 }), [{ name, host: F.host_id, state: 'never' }]); assert.equal(w.entry().state, 'failed'); }
});

test('look: the herald shows the army on its way under this seal — landed; under another seal — another order took it; another army is not it', async () => {
  const lost = async () => { const w = world(); w.http.swap = async (path, run) => { if (path.endsWith('/march/sponsored')) { await run(); throw new Error('lost'); } return run(); }; await press(w); w.posts.length = 0; return w; };
  { const w = await lost(); const [name] = w.sender.held(null);
    assert.deepEqual(await w.sender.look(ME({ transits: [ON_ITS_WAY] })), [{ name, host: F.host_id, state: 'landed' }]); assert.equal(w.entry().state, 'landed'); assert.equal(w.posts.length, 0, 'the record was enough'); }
  { const w = await lost(); assert.deepEqual(await w.sender.look(ME({ transits: [{ ...ON_ITS_WAY, host: '5' }] })), []); assert.equal(w.entry().state, 'sent'); }
  // (the army left on another order — another tab of this browser —: the program lets it leave once, so this march can never land)
  { const w = await lost(); const [name] = w.sender.held(null);
    assert.deepEqual(await w.sender.look(ME({ transits: [{ ...ON_ITS_WAY, sealRoot: '11'.repeat(32) }] })), [{ name, host: F.host_id, state: 'other' }]);
    assert.deepEqual([w.entry().state, w.entry().mismatch, w.sender.held(null)], ['failed', true, []]); }
});

test('look: what the record shows is taken at once, at every call — within the 5 seconds, and while another look still waits', async () => {
  const w = world(); w.http.swap = async (path, run) => { if (path.endsWith('/march/sponsored')) { await run(); throw new Error('lost'); } return run(); };
  await press(w); w.clock.t += GUEST_OVER_FROM_MS;
  let release; const gate = new Promise(r => { release = r; }), asked = [];
  w.http.swap = async (path, run) => { asked.push(path); await gate; return run(); };
  const first = w.sender.look(ME());   // (this one waits on the relay)
  await new Promise(r => setImmediate(r)); assert.equal(asked.length, 1);
  const second = w.sender.look(ME({ transits: [ON_ITS_WAY] }));
  assert.equal(w.entry().state, 'landed', 'written before the call has returned: the page\'s own list of marches comes next and tells nobody');
  assert.equal((await second)[0].state, 'landed'); assert.equal(asked.length, 1, 'no second look at the relay beside the first');
  release(); assert.deepEqual(await first, [], 'the first look does not tell it again, nor write over it'); assert.equal(w.entry().state, 'landed');
});

test('the herald shows the army while its own POST still waits: told by that send, once — and never as "not known" when the answer is lost', async () => {
  for (const [sealRoot, said, state] of [[ROOT, 'landed', 'landed'], ['11'.repeat(32), 'other', 'failed']]) {
    const w = world(); let look;
    w.http.swap = async (path, run) => { if (!path.endsWith('/march/sponsored')) return run(); await run(); look = await w.sender.look(ME({ transits: [{ ...ON_ITS_WAY, sealRoot }] })); throw new Error('lost'); };
    const r = await press(w);
    assert.deepEqual(look, [], 'the send that is under way tells it'); assert.deepEqual([r.ok, r.code, r.landed, w.entry().state, w.sender.held(null)], [false, 'network', said, state, []]);
  }
});

test('followed to its landing by either word: the relay\'s status, or the herald\'s record of the army on its way', async () => {
  const w = world(); let polls = 0;
  w.http.swap = async (path, run) => {
    if (!path.endsWith('/march/status')) return run();
    // (this relay knows none of its marches; the page reads its record meanwhile)
    if (++polls === 2) assert.deepEqual(await w.sender.look(ME({ transits: [ON_ITS_WAY] })), [], 'followed by its send: not told twice');
    return { ok: false, status: 404, text: async () => '{"code":"LocalMarchUnknownSignature"}' };
  };
  const r = await press(w); assert.deepEqual(await r.track(), { ok: true, slot: null }); assert.equal(polls, 2); assert.equal(w.entry().state, 'landed');
});

test('a gateway whose status route knows none of its marches (404, as main\'s does today): the answer is "not known", the march stays held, and the herald\'s record settles it', async () => {
  const w = world(); w.http.swap = async (path, run) => (path.endsWith('/march/status') ? { ok: false, status: 404, text: async () => '{"error":"x","code":"LocalMarchUnknownSignature"}' } : run());
  const r = await press(w);
  assert.equal(r.ok, true); assert.deepEqual(await r.track(), { ok: false, state: 'unconfirmed', code: 'Unconfirmed' });
  assert.deepEqual([w.entry().state, w.sender.held(F.host_id)], ['sent', [r.signature]]);
  assert.deepEqual(await w.sender.look(ME({ transits: [ON_ITS_WAY] })), [{ name: r.signature, host: F.host_id, state: 'landed' }]);
  assert.equal(marchPosts(w).length, 1);
});

test('look: "it never left" is said only when the message can no longer land AND the herald has read past that moment', async () => {
  const w = world(); w.http.swap = async (path, run) => { if (path.endsWith('/march/sponsored')) throw new Error('never reached'); return run(); };
  await press(w); w.posts.length = 0;
  const [name] = w.sender.held(null), look = (me, o) => w.sender.look(ME(me), { nowBell: 19, ...o });
  assert.deepEqual(await look({ latestSlot: 1e9 }), []); assert.equal(w.posts.length, 0, 'too early to ask');
  w.clock.t += GUEST_OVER_FROM_MS; w.chain.height += 150; w.chain.slot = 300;
  assert.deepEqual(await look({ latestSlot: 1e9 }), []); assert.equal(w.posts.length, 1); assert.equal(w.entry().posted.over, undefined, 'its last block is not over yet');
  assert.deepEqual(await look({ latestSlot: 1e9 }), []); assert.equal(w.posts.length, 1, 'not asked again at once');
  w.clock.t += GUEST_LOOK_EVERY_MS; w.chain.height += 1; w.chain.slot = 301;
  assert.deepEqual(await look({ latestSlot: 1e9 }), [], 'the record in hand was read before this was known'); assert.equal(w.entry().posted.over.slot, 301);
  w.clock.t += GUEST_LOOK_EVERY_MS;
  assert.deepEqual(await look({ latestSlot: 300 }), [], 'the herald has not read that far');
  w.clock.t += GUEST_LOOK_EVERY_MS;
  assert.deepEqual(await look({ latestSlot: 301 }), [{ name, host: F.host_id, state: 'never' }]);
  assert.deepEqual([w.entry().state, w.sender.held(null), w.sent.length], ['failed', [], 0]);
  // the player may press again now (a new message on a new blockhash)
  w.clock.t += DEVNET_BLOCKHASH_SHARE_MS; w.http.swap = null; w.chain.blockhash = V.cases['depart-10'].blockhash; assert.equal((await press(w)).ok, true); assert.equal(w.sent.length, 1);
});

test('look: a quiet world\'s record names no later slot — believed after GUEST_UNSEEN_MS, but never while the herald is known to be behind; past its arrival it is "not known", not "never"', async () => {
  const over = async () => { const w = world(); w.http.swap = async (path, run) => { if (path.endsWith('/march/sponsored')) throw new Error('x'); return run(); }; await press(w); w.clock.t += GUEST_OVER_FROM_MS; w.chain.height += 151; await w.sender.look(ME()); assert.ok(w.entry().posted.over); return w; };
  { const w = await over(); w.clock.t += GUEST_UNSEEN_MS - 1; assert.deepEqual(await w.sender.look(ME(), { nowBell: 19 }), []);
    w.clock.t += GUEST_LOOK_EVERY_MS; assert.deepEqual(await w.sender.look(ME({ latestSlot: 1e9 }), { nowBell: 19, behind: true }), [], 'a herald that is behind proves nothing');
    w.clock.t += GUEST_LOOK_EVERY_MS; assert.equal((await w.sender.look(ME(), { nowBell: 19 }))[0].state, 'never'); }
  { const w = await over(); w.clock.t += GUEST_UNSEEN_MS; const [x] = await w.sender.look(ME({ hosts: STANDS }), { nowBell: 22 }); assert.deepEqual([x.state, x.stands], ['past', { p: 4, q: -1, tile: 60 }]); assert.deepEqual(w.sender.held(null), []); }
  // no record, or one that lists no marches: nothing is concluded
  { const w = await over(); w.clock.t += GUEST_UNSEEN_MS; assert.deepEqual(await w.sender.look(null, { nowBell: 19 }), []); w.clock.t += GUEST_LOOK_EVERY_MS; assert.deepEqual(await w.sender.look({ latestSlot: 1e9 }, { nowBell: 19 }), []); assert.equal(w.entry().state, 'sent'); }
});

/** How an army's march ended, as `/h/me` lists it (`seals`: the last one of each army, with the turn it was finished in), and where the army stands. */
const ENDED = (over = {}) => [{ host: F.host_id, outcome: 1, code: 0, bell: 23, ...over }], STANDS = [{ id: '5', province: [0, 1], tile: 3 }, { id: F.host_id, province: [4, -1], tile: 60, troops: 488000 }];

test('back after the arrival turn (the phone was away): the player\'s own record says how the march ended — told at once, with where the army stands, whatever the relay knows', async () => {
  for (const [how, swap] of [['the answer was lost', async (path, run) => { if (path.endsWith('/march/sponsored')) { await run(); throw new Error('lost'); } return run(); }],
    ['the relay forgot it', async (path, run) => (path.endsWith('/march/status') ? { ok: false, status: 404, text: async () => '{"code":"LocalMarchUnknownSignature"}' } : run())]]) {
    const w = world(); w.http.swap = swap; await press(w); const sender = w.make(), [name] = sender.held(null); w.posts.length = 0;
    // (an older end, another army's end and a record without a turn are not this march's)
    for (const seals of [ENDED({ bell: 20 }), ENDED({ host: '5' }), ENDED({ bell: undefined }), 'x', undefined]) assert.deepEqual(await sender.look(ME({ seals, hosts: STANDS }), { nowBell: 30 }), [], how);
    assert.equal(w.entry().state, 'sent'); w.posts.length = 0;
    assert.deepEqual(await sender.look(ME({ seals: ENDED({ outcome: 5 }), hosts: STANDS }), { nowBell: 30 }), [{ name, host: F.host_id, state: 'arrived', outcome: 5, stands: { p: 4, q: -1, tile: 60 } }], how);
    assert.deepEqual([w.entry().state, w.entry().outcome, w.entry().failure, sender.held(null), w.posts.length], ['settled', 5, undefined, [], 0], `${how}: the record was enough`);
    assert.deepEqual(await sender.look(ME({ seals: ENDED(), hosts: STANDS }), { nowBell: 30 }), [], 'told once');
  }
});

test('back after the arrival turn, the army still listed as on its way: recorded, but no longer "on the march"', async () => {
  const w = world(); w.http.swap = async (path, run) => { if (path.endsWith('/march/sponsored')) { await run(); throw new Error('lost'); } return run(); }; await press(w); const [name] = w.sender.held(null);
  assert.deepEqual(await w.sender.look(ME({ transits: [ON_ITS_WAY], seals: ENDED({ bell: 12 }) }), { nowBell: 22 }), [{ name, host: F.host_id, state: 'landed', late: true }]);
});

test('the send still follows its march when the page wakes up after the arrival: a success, with the end the record shows — with the answer in hand, and with the answer lost', async () => {
  const back = ME({ seals: ENDED({ outcome: 3 }), hosts: STANDS });
  { const w = world(); let polls = 0;
    w.http.swap = async (path, run) => { if (!path.endsWith('/march/status')) return run(); if (++polls === 1) assert.deepEqual(await w.sender.look(back, { nowBell: 30 }), [], 'told by the send that is under way'); return { ok: false, status: 404, text: async () => '{"code":"LocalMarchUnknownSignature"}' }; };
    const r = await press(w); assert.deepEqual(await r.track(), { ok: true, slot: null }); assert.equal(polls, 1); assert.deepEqual([w.entry().state, w.entry().outcome], ['settled', 3]);
    assert.deepEqual(guestMarchAnswer({ ok: true, step: 'onChain', signature: r.signature, entry: { ...w.entry(), state: 'landed' } }).back, { state: 'arrived', outcome: 3 }); }
  { const w = world(); w.http.swap = async (path, run) => { if (!path.endsWith('/march/sponsored')) return run(); await run(); await w.sender.look(back, { nowBell: 30 }); throw new Error('lost'); };
    const r = await press(w); assert.deepEqual([r.ok, r.code, r.landed, r.outcome], [false, 'network', 'landed', 3]);
    const told = guestMarchAnswer({ ok: false, step: 'sent', code: 'network', arriveBell: 21 }, r); assert.deepEqual([told.ok, told.back], [true, { state: 'arrived', outcome: 3 }]); }
});

test('look: a named march is asked by its name — landed, or refused on the chain; a relay that forgot it is no answer', async () => {
  // (the page was opened again since: the send that followed this march is gone with the old one)
  const sent = async () => { const w = world(); const r = await press(w); w.posts.length = 0; return { w: { ...w, sender: w.make() }, name: r.signature }; };
  { const { w, name } = await sent(); assert.deepEqual(await w.sender.look(ME()), [{ name, host: F.host_id, state: 'landed' }]); }
  { const { w, name } = await sent(); w.chain.status = { slot: 93, confirmationStatus: 'confirmed', err: { InstructionError: [2, { Custom: 58 }] } }; assert.deepEqual(await w.sender.look(ME()), [{ name, host: F.host_id, state: 'failed' }]); assert.equal(w.entry().state, 'failed'); }
  { const { w } = await sent(); w.http.swap = async (path, run) => (path.endsWith('/march/status') ? { ok: false, status: 404, text: async () => JSON.stringify({ code: 'LocalMarchUnknownSignature' }) } : run());
    assert.deepEqual(await w.sender.look(ME()), []); assert.equal(w.entry().state, 'sent'); }
});

test('a held march kept by an older page (a name, no last block) is not held for good: the blockhash of now is its latest', async () => {
  const old = world(); await press(old); const w = { ...old, sender: old.make() }; w.http.swap = async (path, run) => (path.endsWith('/march/status') ? { ok: false, status: 404, text: async () => '{"code":"LocalMarchUnknownSignature"}' } : run());
  book.saveBook(w.storage, 'guest', book.loadBook(w.storage, 'guest').map(({ posted: _p, ...e }) => e));
  await w.sender.look(ME()); assert.equal(w.entry().posted.height, '1150'); assert.equal(w.entry().posted.by, w.entry().signature);
  w.clock.t += GUEST_OVER_FROM_MS; w.chain.height += 151; await w.sender.look(ME()); assert.ok(w.entry().posted.over);
  w.clock.t += GUEST_UNSEEN_MS; assert.equal((await w.sender.look(ME(), { nowBell: 19 }))[0].state, 'never');
});

test('a march sealed here whose page closed before it was sent never left: let go when the page opens again', () => {
  const storage = memoryStorage();
  const e = book.entryOf({ host: 9n, transitSlot: 1, departBell: 1, arriveBell: 4, holding: 'H', plain: new Uint8Array(37), salt: new Uint8Array(32), commit: new Uint8Array(32), sealRoot: new Uint8Array(32), ctHash: new Uint8Array(32), round: 1, tip: 1n });
  book.saveBook(storage, 'guest', [e, { ...e, transitSlot: 2, state: 'landed' }]);
  world({ storage });
  assert.deepEqual(book.loadBook(storage, 'guest').map(x => [x.state, x.failure ?? null]), [['failed', 'NotSent'], ['landed', null]]);
});

test('the page moved while it signed or waited (another key, another world): nothing leaves', async () => {
  for (const change of [w => { w.own.session = { ...w.own.session }; }, w => { w.own.signer = { ...w.own.signer }; }, w => { w.own.identity = { ...w.own.identity }; }, w => { w.on.value = false; }]) {
    const w = world(), sign = w.own.session.sign, s = w.own.session;
    w.own.session = { ...s, sign: async m => { const r = await sign(m); change(w); return r; } };
    const r = await press(w);
    assert.equal(r.ok, false); assert.ok(['LocalMarchChanged', 'SponsorMarchOff'].includes(r.code), r.code); assert.equal(marchPosts(w).length, 0); assert.deepEqual(w.sender.held(null), []);
  }
});

/** The relay is slow to answer `path`: `go()` lets it. */
const slowly = (w, path) => { let go; const gate = new Promise(r => { go = r; }), was = w.http.swap; w.http.swap = (p, run) => (p.endsWith(path) ? gate.then(run) : was ? was(p, run) : run()); return go; };
const soon = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

test('"cancel" before the order is signed takes it back at once: nothing is signed, nothing leaves, the kept copy never says "sent", and the army can march again', async () => {
  const states = [], kept = memoryStorage(), storage = { get: k => kept.get(k), set: (k, v) => { const ok = kept.set(k, v); states.push(book.loadBook(kept, 'guest')[0]?.state); return ok; } };
  const w = world({ storage }), go = slowly(w, '/act/context'), s = w.own.session, { sign } = s, card = { sending: true }, FS = { compose: card, notice: null }, told = []; let signed = 0;
  w.own.session = { ...s, sign: m => { signed++; return sign(m); } };
  const send = guestSend(card, FS, n => { FS.notice = n; told.push(n); });
  let r = null; const p = press(w, w.sender, send).then(x => { r = x; }); await soon();
  assert.equal(r, null, 'the relay is still asked'); assert.equal(w.posts.filter(x => x.path.endsWith('/act/context')).length, 1);
  send.putAway(); FS.compose = null; await soon();
  assert.ok(r, 'the relay\'s answer is not waited for'); await p;
  assert.deepEqual([r.ok, r.code, signed, marchPosts(w).length, w.sent.length, w.entry().state, w.sender.held(null)], [false, 'MarchStopped', 0, 0, 0, 'failed', []]);
  go(); await soon(); assert.deepEqual([signed, marchPosts(w).length, w.entry().state], [0, 0, 'failed'], 'the answer comes: still nothing');
  assert.ok(states.length && !states.includes('sent'), `kept as ${[...new Set(states)]}`); assert.deepEqual(told, []);
  // put away before the relay was even asked: it is not asked
  const early = guestSend(card, { compose: card }, () => {}), n = w.posts.length; early.putAway(); assert.equal((await press(w, w.sender, early)).code, 'MarchStopped'); assert.deepEqual([w.posts.length, signed], [n, 0]);
  // (the last question before the signature counts by itself, whatever was waited for before it)
  assert.equal((await press(w, w.sender, { until: ask => ask(), leave: () => false })).code, 'MarchStopped'); assert.deepEqual([signed, marchPosts(w).length], [0, 0]);
  // the same army, pressed again: an ordinary march
  const again = await press(w); assert.equal(again.ok, true); assert.deepEqual([signed, marchPosts(w).length], [1, 1]);
});

test('from the signature on "cancel" cannot take it back: the order goes out once, and the page says that it is on its way instead of falling silent', async () => {
  const w = world(), s = w.own.session, { sign } = s, card = { sending: true }, FS = { compose: card, notice: 'as it was' }, told = []; let go, signing = 0;
  w.own.session = { ...s, sign: async m => { signing++; await new Promise(r => { go = r; }); return sign(m); } };
  const send = guestSend(card, FS, n => told.push(n)); assert.equal(send.left, null);
  const p = press(w, w.sender, send); await soon();
  assert.equal(signing, 1); assert.equal(send.left, card, 'the card knows it: its button no longer says "cancel"'); assert.deepEqual(told, ['as it was'], 'and is drawn again');
  send.putAway(); FS.compose = null; assert.equal(told.length, 2); assert.equal(told[1].busy, true); plain(told[1].text, 'on its way'); assert.match(told[1].text(), /取り消せません/);
  go(); const r = await p; assert.equal(r.ok, true); assert.equal(marchPosts(w).length, 1);
  // another army's card, opened and put away meanwhile, says nothing about this one, and takes nothing back
  const said = [], other = guestSend(card, { compose: { sending: false } }, n => said.push(n)); other.putAway(); assert.deepEqual(said, []); assert.equal(other.leave(), true);
});

/** A function of controller.mjs as it stands there, from its first words to its last line. */
const cut = (a, b = '\n}\n') => { const i = CTL.indexOf(a); assert.ok(i > 0, a); return CTL.slice(i, CTL.indexOf(b, i) + b.length); };
/** What the page knows of the gateway's answer, for the two pages below. */
const gateOf = gate => ({ gatewaySilent: () => gate.silent, gateway: { now: () => { gate.asked = (gate.asked ?? 0) + 1; } }, ANSWER_WAIT_MS: gate.wait ?? 12_000, answerWait: null, MARCH_LAST_ACT: () => ({ name: 'march-send' }) });
/** The page's own send and its card's "cancel", as controller.mjs has them, over the real march flow and the sender above. `key`: the renewal of the order key (fkeyrenew.mjs), a stand-in; without one the key runs. `kit`: the march's own file, null while it did not come. `gate`: whether the gateway has not answered yet what it carries (`silent`), how often it was asked, how long a press waits. `more`: further code of the controller instead of a stand-in here (`src`), with what it asks for (`names(FS)`), and what of it is handed out (`out`). */
function page(w, key = { over: () => false }, kit = { guestMarchAnswer, guestLookNotice, GUEST_MARCH_CLOSED, guestSend, guestStoppedText }, gate = { silent: false }, more = { src: '', names: () => ({}), out: '' }) {
  const body = ['async function sendTheMarch() {', 'async function keyWait(', 'async function afterAnswer(', 'function marchLater(', 'async function marchKeyEnded('].map(f => cut(f)).join('') + cut('const heldSaid = ', ';\n') + cut('const OPEN_ANSWER = ', ';\n') + more.src, close = /\n  'compose-close': (\(\) => \{[^\n]+\}),\n/.exec(CTL)[1];
  const compose = { holding: { ...VILLAGE, gen: 0 }, host: { id: F.host_id, unit: 0, troops: 500, tile: 0 }, origin: { ...PROVINCE }, dest: { p: 1, q: 1, tile: 2 }, route: { secs: 1 }, arriveBell: 21 };
  const FS = { compose, inFlight: 0, holdings: [], provinces: new Map(), selected: 'here', tab: 'map', inspectOpen: true, notice: null }, notices = [], orders = [], fx = [];
  const names = { FS, localPlay: null, failed: r => { notices.push({ ok: false, ...r }); FS.notice = notices.at(-1); }, localPlayReadOnly: () => ({}), holdingByRef: () => ({ ...VILLAGE, gen: 0, tile: 9 }), activeHolding: () => null, guestMarchShut: () => false, io: { pinned: () => ({ addresses: A }) },
    composerArrival: () => ({}), composerMarch: () => ({ earliest: 20, arriveBell: 21 }), invalidate: () => {}, fxSeq: 0, fxEmit: (k, a) => fx.push(a?.unknown ? `${k}, not known` : k), marchScope: () => null, devnetOwn: () => ({}), devnetMarchSenderNow: async () => ({ guest: true, book: { flush: async () => {} }, sender: w.sender }), browserKeyNow: () => ({}), marchBlocked: () => false,
    ...gateOf(gate), guestMarch: kit, guestSending: null, keyRenewal: key, orderScope: () => FS.player ?? 'me', loadAgainTexts: () => {}, againTexts, setNotice: n => { FS.notice = n; if (n) notices.push(n); }, done: text => { FS.notice = { ok: true, text }; notices.push(FS.notice); }, sealMarch: null, seasonRulesetHex: null, earliestBell: null, minLeadOf: null, now: () => 0, margin: () => 0, sendMarchRetrying: null, localMarchSenderNow: null, book, bookKey: null, accountsFor: null, ctx: null,
    submit: null, track: null, loadEnvelope: null, nowBell: () => 18, busy: text => { FS.notice = { busy: true, text }; notices.push(FS.notice); }, L: (s, ...v) => s.reduce((a, b, i) => a + v[i - 1] + b), fmtNum: String, orderOf: (...a) => a, orderUnconfirmed: (...a) => orders.push(['unconfirmed', ...a]), orderAnswered: (...a) => orders.push(['answered', ...a]), LOCAL_MARCH_ANSWERED: ['TransactionFailed', 'LocalMarchExpired'], departedText: () => 'left',
    arrivalWindow: () => ({ min: 0 }), askMarchPays: () => {}, localMarchUnconfirmedText: null, recheckHeldMarch: null, localMarchRejectedText: null, refreshSoon: () => {}, pendingDriver: { cancel: () => {} },
    // (the march flow's own steps, with the sealing already done: `press` seals, keeps and hands over as fmarch.mjs sendMarch does)
    sendMarch: async (_m, deps) => { const r = await press(w, { depsFor: () => deps }); if (!r.ok) return { ok: false, step: 'sent', code: r.code, entry: w.entry() }; const t = await r.track(); return t.ok ? { ok: true, step: 'onChain', signature: r.signature, entry: w.entry() } : { ok: false, step: 'onChain', code: t.code, signature: r.signature, entry: w.entry() }; }, ...more.names(FS) };
  const own = new Function(...Object.keys(names), `${body}\nreturn { send: sendTheMarch, close: ${close}, sending: () => guestSending, ${more.out} };`)(...Object.values(names));
  return { FS, compose, notices, orders, fx, ...own };
}

test('the page: the card put away while the relay is still asked — "stopped, nothing was sent", no order in the village\'s list, the page free at once; after the signature the army leaves and the page stays where the player went', async () => {
  const w = world(), go = slowly(w, '/act/context'), p = page(w), run = p.send().catch(e => assert.fail(e)); await soon();
  assert.equal(p.compose.sending, true); p.close(); assert.equal(p.FS.compose, null); await run;
  assert.deepEqual([p.compose.sending, p.FS.inFlight, p.orders, p.fx, p.sending(), marchPosts(w).length], [false, 0, [], ['action:busy', 'action:refused'], null, 0]);
  assert.equal(p.notices.length, 1); assert.equal(p.notices[0].ok, true, 'what the player asked for was done: not "that did not work"'); const { ja } = plain(p.notices[0].text, 'stopped'); assert.match(ja, /やめました.*送っていません/); assert.deepEqual([p.FS.tab, p.FS.selected], ['map', 'here']);
  go();
  // the other side of the moment
  const v = world(), late = slowly(v, '/march/sponsored'), q = page(v), sent = q.send(); await soon();
  assert.equal(marchPosts(v).length, 1); assert.equal(q.sending().left, q.compose); q.close(); assert.equal(q.FS.compose, null); assert.equal(q.FS.notice.busy, true); plain(q.FS.notice.text, 'on its way');
  q.FS.compose = { host: { id: '8' }, sending: false }; q.FS.selected = 'elsewhere'; q.FS.tab = 'hosts'; late(); await sent;
  assert.equal(q.notices.at(-1).ok, true); assert.deepEqual([q.FS.tab, q.FS.selected, q.FS.compose?.host.id, q.FS.departed?.host, q.orders.length, q.orders[0][2]], ['hosts', 'elsewhere', '8', F.host_id, 1, true], 'told; the card opened meanwhile and the place stay');
  // … and refused after the card was put away: said, without a "try again" that has no card to send
  const x = world(), off = slowly(x, '/march/sponsored'), z = page(x), no = z.send(); await soon(); z.close(); x.chain.sim = { InstructionError: [2, { Custom: 26 }] }; off(); await no;
  assert.equal(z.notices.at(-1).ok, false); assert.equal(z.notices.at(-1).retry, false); assert.equal(z.FS.compose, null);
  // (the card on the screen is told that its order is signed: FS.guestCard)
  assert.match(CTL, /guestOrderCard\(card, \{ tip: tipOptions\(FS\.season\)\[0\]\.lamports, left: !!FS\.compose && guestSending\?\.left === FS\.compose, busy: !!FS\.compose\?\.sending \}\)/);
  // (the card still open, as ever: put away by the success, the page on its map)
  const y = page(world()); await y.send(); assert.deepEqual([y.FS.compose, y.FS.tab, y.FS.selected, y.notices.at(-1).ok], [null, 'map', null, true]);
  // … and another drawer opened over it meanwhile (the village's, with its orders) stays open: the order card stands on the map only (hud/drawer.mjs)
  const u = world(), slow = slowly(u, '/march/sponsored'), v2 = page(u), out = v2.send(); await soon(); v2.FS.tab = 'holding'; slow(); await out;
  assert.deepEqual([v2.FS.compose, v2.FS.tab, v2.FS.selected, v2.notices.at(-1).ok], [null, 'holding', null, true]);
});

// ------------------------------------------------------------------ one army, sent again and again
/**
 * One army and its world, and pages that play it. On a page (`open`) everything of the page is its own: controller.mjs's send, hold and look, its orders' records and its lines for the book of marches; the order with all
 * its checks (screens/march.mjs, fmarch.mjs); the sender; the gateway's context route. Stand-ins: the seal and the in-game key's signature (bytes: the fixed vectors know one arrival turn only), and the
 * world behind the march route. THAT WORLD KEEPS THE PROGRAM'S LAW: an army that has left is on its way until its arrival turn is closed and resolved (transit.rs settle_transit, the one place where a march's record is
 * freed), and an army on its way cannot leave (host.rs depart). So the next march of one army always arrives in a LATER turn than its last.
 */
function armyStory() {
  const w = world(), at = { turn: 18 }, village = 9, field = 10, army = { tile: village, staminaBell: 0, staminaValue: 120 }, posted = [], sha = (...b) => createHash('sha256').update(Buffer.concat(b)).digest();
  const record = { latestSlot: 100, transits: [], seals: [], hosts: [] }, stand = () => { record.hosts = record.transits.length ? [] : [{ id: F.host_id, province: [PROVINCE.p, PROVINCE.q], tile: army.tile }]; }; stand();
  let lost = false, going = null;
  /** The world takes the march of `f`, the order's fields: the army is on its way. */
  const leave = f => { const ct = sha(Buffer.from(f.seal, 'hex')), root = sha(Buffer.from(f.commit, 'hex'), ct).toString('hex');
    assert.deepEqual(record.transits, [], 'an army on its way cannot leave'); assert.ok(f.arrive_bell >= at.turn + 2, 'two turns off at least'); assert.ok(f.arrive_bell > (posted.at(-1) ?? 0), 'later than its march before');
    posted.push(f.arrive_bell); record.transits = [{ ...ON_ITS_WAY, departBell: at.turn, arriveBell: f.arrive_bell, sealRoot: root }]; Object.assign(army, { staminaBell: at.turn + 1, staminaValue: Math.min(120, army.staminaValue + at.turn + 1 - army.staminaBell) - 74 }); stand(); return { ct, root }; };
  w.own.session = { address: SESSION, sign: async () => new Uint8Array(64).fill(7) };
  w.http.swap = async (path, run) => {
    if (path.endsWith('/march/status')) return w.http.answer(200, { signature: w.posts.at(-1).body.signature, status: 'confirmed' });
    if (!path.endsWith('/march/sponsored')) return run();
    const { ct, root } = leave(w.posts.at(-1).body.fields);
    if (lost) { lost = false; throw new Error('the line broke'); }
    return w.http.answer(200, { status: 'submitted', signature: encode(new Uint8Array(64).fill(posted.length)), name: 'Depart', ct_hash: ct.toString('hex'), seal_root: root });
  };
  /** The world goes on to `turn`: a march whose arrival turn is over is over, and its army stands where it was sent, free to leave when it has rested. */
  const until = turn => { at.turn = turn; const t = record.transits[0]; if (t && turn > t.arriveBell + 1) { record.transits = []; record.seals = [{ host: F.host_id, outcome: 1, code: 0, bell: t.arriveBell + 1 }]; army.tile = going; } stand(); };
  const LIST = CTL.slice(CTL.indexOf('  const transits = holding ? holding.transit.map('), CTL.indexOf('\n', CTL.indexOf("    dest: (t.flags & 4) ?"))) + cut('  const held = book.loadBook(store, key);\n', '\n  FS.book = entries;\n');
  const kit = { guestMarchAnswer, guestMarchText, guestLookNotice, guestLookAnswer, guestLookGone, GUEST_MARCH_CLOSED, guestSend, guestStoppedText };
  function open(sender = w.make(), guest = true, more = { src: '', names: () => ({}) }) {
    const lane = { guest, book: { flush: async () => {} }, sender };
    const p = page(w, undefined, kit, undefined, {
      src: ['function guestMarchHeld() {', 'async function marchBlocked(', 'function guestLookTold(', 'async function guestMarchLook(', 'const OWN_ASK_EVERY_MS = ', 'function ownMarchesTold(', 'function orderOf(', 'function orderAnswered(', 'function orderUnconfirmed('].map(f => cut(f)).join('') + cut('const ownMarches = ', ';\n')
        + `function list(holding, b) { const store = guestStore, key = 'guest', revealed = [], forming = [];\n${LIST}}\n${more.src}`,
      names: FS => ({ devnetMarchSenderNow: async () => lane, devnetMarchSender: lane, guestStore: w.storage, nowBell: () => at.turn, composerArrival, composerMarch, sendMarch, sealMarch: async ({ plain, arriveBell }) => { const seal = hex(F.seal); seal[seal.length - 1] = arriveBell; const commit = sha(Buffer.from(plain)), ctHash = sha(Buffer.from(seal));
        return { ok: true, commit: Uint8Array.from(commit), salt: new Uint8Array(32), seal, ctHash: Uint8Array.from(ctHash), sealRoot: Uint8Array.from(sha(commit, ctHash)), round: arriveBell }; },
        orderSeq: 0, orderHere: () => true, ORDERS_MAX: 12, failureText, heldMarchAnswer, Buffer2hex: b => Buffer.from(b).toString('hex'), ...more.names(FS) }), out: `look: guestMarchLook, list${more.out ? `, ${more.out}` : ''}` }), { FS } = p;
    /** What the page reads at every refresh: the turn, the village with its four records of marches, the armies that stand in the province; then the look, and the list. */
    const refresh = async () => {
      const free = { state: 0, hostId: 0n, arriveBell: 0, sealRoot: new Uint8Array(32), flags: 0 }, t = record.transits[0];
      FS.nowBell = at.turn; FS.holdings = [{ ...VILLAGE, gen: 0, tile: village, state: 2, faction: 2, shieldUntil: 0n, transit: [t ? { state: 1, hostId: BigInt(t.host), arriveBell: t.arriveBell, sealRoot: hex(t.sealRoot), flags: 0 } : free, free, free, free] }];
      FS.provinces = new Map([[`${PROVINCE.p},${PROVINCE.q}`, { province: { ...PROVINCE, resolvedNext: at.turn, sites: [village], siteCount: 1, siteMirror: [{ state: 1, faction: 2, shieldUntilBell: 0 }], entries: t ? [] : [{ id: BigInt(F.host_id), state: 1, pendOp: 0, unit: 0, troops: 500_000, tile: army.tile, readyBell: 0, staminaBell: army.staminaBell, staminaValue: army.staminaValue }] } }]]);
      await p.look(record); p.list(FS.holdings[0], at.turn); await soon();
    };
    /** The army's order card, as controller.mjs `compose` opens it, with its destination: from the village to the field beside it, or home. */
    const card = () => { const e = FS.provinces.get(`${PROVINCE.p},${PROVINCE.q}`).province.entries[0], to = e.tile === village ? field : village;
      FS.compose = { holding: { ...VILLAGE, gen: 0 }, host: { ...e, id: F.host_id, troops: 500 }, origin: { ...PROVINCE }, stance: 0, retreat: 'never', ratio: null, tip: String(TIP), dest: { ...PROVINCE, tile: to }, route: { dirs: [0], provinces: [[PROVINCE.p, PROVINCE.q]], hexes: 1, secs: 60 }, arriveBell: at.turn + 2 }; going = to; return FS.compose; };
    Object.assign(FS, { compose: null, season: { ...SEASON, minLead: 2, maxLead: 72 }, book: [], orders: [], guest, wallet: { address: WALLET } });
    return { ...p, refresh, card, press: async () => { const c = FS.compose ?? card(); await p.send(); await soon(); return c; }, said: () => plain(FS.notice.text, 'said').ja, books: () => book.loadBook(w.storage, 'guest').map(e => [e.state, e.arriveBell]), held: () => sender.held(F.host_id).length };
  }
  return { w, at, posted, record, leave, until, lose: () => { lost = true; }, open };
}

/** What the page says of a march at the map (the notice, with "try again" on it) and in this turn's list, as plain text. */
const toldOf = FS => { const text = x => String(x).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); return { state: statusOf({ ...FS, lastAct: { kind: 'act', name: 'march-send' } }, { canRetry: true })?.state, map: text(renderStatus(statusOf({ ...FS, lastAct: { kind: 'act', name: 'march-send' } }, { canRetry: true }))), list: turnModel(FS).orders.map(o => text(`${o.text} ${o.why}`)) }; };
const DENIED = /できませんでした|送られていません|送っていません/;
/** What controller.mjs says of a march that was held, wherever its answer comes from; and of one that has left, by the turn of story `s`. */
const TOLD = () => `${cut('const HELD_TOLD = {', '\n};\n')}${cut('function heldTold(')}${cut('async function askHeldMarches(')}`, departed = s => new Function('nowBell', 'L', 'fmtNum', `${cut('const departedText = ', ';\n')}return departedText;`)(() => s.at.turn, (x, ...v) => x.reduce((a, b, i) => a + v[i - 1] + b), String);
for (const closed of [false, true])
  test(`the page: an army whose answer was lost is not held for good: found on its way, over, it leaves again at the next press; lost again and found only at its end, it leaves again (${closed ? 'the tab closed after each lost answer, the page opened anew' : 'one page, open all the time'})`, async () => {
    const s = armyStory(); let p = s.open(); await p.refresh(); const back = async () => { if (closed) p = s.open(); await p.refresh(); };
    // ---- the answer is lost: not known, the card stays, the army is held: a second press sends nothing
    s.lose(); const card = await p.press();
    assert.equal(p.said(), guestHeldText()); assert.deepEqual([s.posted, p.held(), p.books(), p.FS.compose === card, p.FS.orders.map(o => [o.state, o.sent])], [[20], 1, [['sent', 20]], true, [['unconfirmed', true]]]);
    await p.press(); assert.match(p.said(), /世界に届いたかどうかを確かめています。わかるまで、この軍勢の進軍は出せません。/); assert.equal(p.FS.notice.code, 'LocalActUnconfirmed'); assert.deepEqual(s.posted, [20]);
    // ---- the world's record shows it on its way: said, its order answered, its card put away, nothing held
    await back();
    assert.equal(p.said(), '送信済みだった進軍は記録されました。軍勢は進軍中です。'); assert.deepEqual([p.held(), p.books(), p.FS.compose, p.FS.orders.map(o => o.state)], [0, [['landed', 20]], null, closed ? [] : ['accepted']]);
    // ---- it has arrived and rested: the next press sends it, home this time
    s.until(60); await p.refresh(); assert.deepEqual(p.books(), [['settled', 20]]);
    await p.press(); assert.equal(p.FS.notice.ok, true, JSON.stringify(p.FS.notice)); assert.deepEqual([s.posted, p.held(), p.books(), p.FS.compose, p.FS.orders[0].state], [[20, 62], 0, [['settled', 20], ['landed', 62]], null, 'accepted']);
    // (pressed once more in the seconds in which this page's own reading of the village still has the army at its place: the same army for the same arrival turn IS that march, whatever the page has read. Nothing is sent)
    await p.press(); assert.deepEqual([p.said(), toldOf(p.FS).map, p.FS.orders.filter(o => o.state === 'refused').length, s.posted, p.books()], ['この進軍はすでに送られています', 'この進軍はすでに送られています', 0, [20, 62], [['settled', 20], ['landed', 62]]]); assert.equal(p.FS.compose, null, 'nothing to try again, and its card goes');
    // ---- lost again, and the page reads nothing until the march is over: its end is in the record, the army is where it was sent
    s.until(130); await p.refresh(); s.lose(); await p.press(); assert.equal(p.said(), guestHeldText()); assert.deepEqual([s.posted, p.held()], [[20, 62, 132], 1]);
    s.until(200); await back();
    assert.match(p.said(), /^この軍勢の進軍は終わりました。結果：.+。軍勢はいま、州 128,-60 にいます。$/); assert.deepEqual([p.held(), p.books().at(-1), p.FS.compose], [0, ['settled', 132], null]);
    // ---- and it leaves again
    await p.press(); assert.equal(p.FS.notice.ok, true, JSON.stringify(p.FS.notice)); assert.deepEqual([s.posted, p.books().at(-1), p.FS.orders[0].state], [[20, 62, 132, 202], ['landed', 202], 'accepted']);
  });

// ---- (2026-12-30) players who sign their marches themselves: one march, one answer. What the notice says of it, no other line of the page denies

test('the page, a wallet of the player\'s own: a march that went out and is not known yet is asked about at the next press, by its signature; nothing is sealed or sent, and nothing says that it was not sent', async () => {
  const lane = devnetMarchLane(SEASON_ID), words = new Function('L', `${/\nconst localMarchUnconfirmedText = [^\n]+\n/.exec(CTL)[0]}return localMarchUnconfirmedText;`)((s, ...v) => s.reduce((a, b, i) => a + v[i - 1] + b));
  for (const [end, says, orders] of [['confirmed', '送信済みだった進軍は記録されました。軍勢は進軍中です。', 'accepted'], ['failed', '取引は記録されましたが失敗しました', 'refused'],
    ['expired', '進軍は期限までに記録されませんでした。これから記録されることはありません。', 'refused']]) {
    const s = armyStory(), asked = [], names = ['5'.repeat(88), '6'.repeat(88)]; let now = 'pending', signed = 0, meanwhile = () => {};
    const own = createLocalMarchSender({ allowed: () => ({ ok: true, relay: ORIGIN }), open: () => true, identity: () => s.w.own.identity, rulesetHash: () => HASH, signer: () => s.w.own.signer, lane, storage: s.w.storage, bookKey: 'guest', tries: 2, wait: async () => {},
      sign: async () => ({ signature: names[signed++], wire: new Uint8Array(1) }),
      post: async (_at, path, body) => { asked.push(path);
        if (path === lane.context) return { wallet: WALLET, blockhash: { hash: DEPART.blockhash, last_valid_block_height: '1150' } };
        if (path === lane.submit) throw new Error('the line broke');
        await soon(); meanwhile();
        return { signature: body.signature, status: now, ...(now === 'failed' ? { err: { InstructionError: [2, { Custom: 26 }] } } : {}) }; } });
    const p = s.open(own, false, { src: TOLD(), names: () => ({ browserKeyNow: () => null, localMarchUnconfirmedText: words, localMarchSender: null, refresh: async () => {}, departedText: departed(s) }) });
    await p.refresh(); const card = await p.press(), first = toldOf(p.FS);
    assert.equal(first.state, 'unconfirmed'); assert.match(first.map, /^進軍は送信済みですが、まだ確認できていません。同じ進軍は送り直しません。.*「もう一度」でも確認できます.*署名 5{88} もう一度$/); assert.match(first.list.join(), /^進軍 — 送信しました。確定はまだ確認できていません。/);
    assert.deepEqual([signed, own.held(null).length, p.books(), p.FS.compose === card], [1, 1, [['sent', 20]], true]);
    // pressed again: in the same turn (the same arrival), and in the next one (a later arrival: to the book of marches another march)
    for (const turn of end === 'confirmed' ? [18] : [18, 19]) {
      const during = []; s.until(turn); await p.refresh(); asked.length = 0; meanwhile = () => { during.push([card.sending, p.FS.inFlight, p.FS.notice.busy]); p.send(); }; await p.press(); meanwhile = () => {};
      assert.deepEqual(during, [[true, 1, true]], 'the page is busy until the answer is there; a press meanwhile adds nothing');
      const told = toldOf(p.FS); assert.doesNotMatch(`${told.map} ${told.list}`, DENIED, `turn ${turn}`); assert.equal(told.map, first.map); assert.deepEqual(asked, [lane.status], 'one question, by its signature');
      assert.deepEqual([signed, p.books(), p.FS.orders.map(o => [o.state, o.sent, o.signature]), p.FS.compose === card, card.sending, p.FS.inFlight], [1, [['sent', 20]], [['unconfirmed', true, names[0]]], true, false, 0]);
    }
    // its answer has come: told, its order answered, and the army is free where it did not leave (its card stays then)
    now = end; asked.length = 0; await p.press(); assert.deepEqual(asked, [lane.status]);
    // (where the army stands is not said: it need not be in its village. Nor that the march was not sent; the card's foot says the same)
    assert.equal(toldOf(p.FS).map, end === 'confirmed' ? says : `できませんでした ${says}`); assert.equal(unsentWords(p.FS.notice, 'march-send'), end === 'confirmed' ? '' : says); assert.deepEqual([own.held(null).length, p.FS.orders.map(o => [o.state, o.sent ?? null])[0], signed], [0, [orders, true], 1]);
    if (end === 'confirmed') { assert.equal(p.FS.compose, null, 'its card goes, as after every march that leaves');
      // (its card opened again and pressed before the page has read that the army is on its way: the same army for the same arrival turn IS that march)
      await p.press(); assert.deepEqual([toldOf(p.FS).map, p.FS.orders.map(o => o.state), signed, p.books().length, p.FS.compose], ['この進軍はすでに送られています', ['accepted'], 1, 1, null]); }
    else { assert.equal(p.FS.compose, card); now = 'confirmed'; await p.press(); assert.deepEqual([signed, p.FS.notice.ok, p.books().at(-1)], [2, true, ['landed', 21]], 'the next press sends it, once'); }
  }
});

// ---- (2026-12-30) a march that the player's own wallet signed and that was lost before it reached the gateway
/**
 * The own-wallet sender as controller.mjs builds it (`devnetMarchSenderNow`), with the page's own answer for a march its gateway never heard of (`lostOrder`; fagain-text.mjs), over a gateway and a chain of a few numbers.
 * `net.takes`: whether the next Depart arrives there, `net.leaves`: whether the world takes it then, so that the player's record shows it. Of one that did not it answers 404, as the real one does; `net.old`: of every one. `pass(n)`: n blocks later, the world's record as new as the chain. Kept on the
 * device: the book. The wallet's signature is a stand-in: no key. `net.ms`: the page's clock for the questions it asks by itself (before 0 none is due), `net.hidden`: another tab is in front, `net.soon`: the readings it wants before its next one, `net.silent`: an answer that is waited for.
 */
function ownWallet(s, lane = devnetMarchLane(SEASON_ID)) {
  const net = { height: 1_000, slot: 5_000, folded: 5_000, takes: false, old: false, heard: {}, tx: () => ({ ok: true, state: 'unknown' }), transits: [], asked: [], signed: [], fails: null, leaves: false, cancelled: [], meanwhile: null, ms: -1, hidden: false, soon: [], silent: null };
  const fetch = async (url, init) => { const what = new URL(url).pathname.split('/').at(-1), body = JSON.parse(init.body), reply = (status, x) => ({ ok: status === 200, status, headers: { get: () => null }, text: async () => JSON.stringify(x) }); net.asked.push(what); await net.silent;
    if (net.fails === what) throw new Error('the line broke');
    if (what === 'context') return reply(200, { wallet: WALLET, blockhash: { hash: DEPART.blockhash, last_valid_block_height: String(net.height + 150), context_slot: String(net.slot) } });
    if (what === 'status') return net.heard[body.signature] && !net.old ? reply(200, { signature: body.signature, status: net.heard[body.signature], ...(net.heard[body.signature] === 'failed' ? { err: { InstructionError: [2, { Custom: 26 }] } } : {}) }) : reply(404, { code: 'LocalMarchUnknownSignature' });
    if (net.leaves) s.leave(body.fields); if (!net.takes) throw new Error('the line broke');
    const f = body.fields, ct = createHash('sha256').update(Buffer.from(f.seal, 'hex')).digest(); net.heard[net.signed.at(-1)] = 'confirmed';
    return reply(200, { status: 'submitted', signature: net.signed.at(-1), name: 'Depart', ct_hash: ct.toString('hex'), seal_root: createHash('sha256').update(Buffer.concat([Buffer.from(f.commit, 'hex'), ct])).digest('hex') }); };
  const make = async ({ guest = false, kit = null } = {}) => {
    const names = { FS: { wallet: { address: WALLET } }, devnetOwn: () => ({ identity: s.w.own.identity, signer: s.w.own.signer }), devnetBookNow: async () => ({ storage: s.w.storage, wallet: WALLET, flush: async () => {} }), bookKey: () => 'guest', browserKeyNow: () => (guest ? {} : null), guestMarchReady: async () => kit, marchPaysNow: null, book, devnetMarchSender: null, devnetMarchKey: null,
      devnetGate: () => ({ ok: true, relay: ORIGIN }), seasonRulesetHex: () => HASH, devnetPlay: { relay: ORIGIN, seasonId: SEASON_ID, lane: localAct.devnetLane(SEASON_ID) }, wallet: {}, orderScope: () => 'me', loadAgainTexts: () => null, againTexts, readHome: () => ({ pending: null }), io: { txStatus: async sig => { net.asked.push('tx'); return net.tx(sig); } }, landState: null,
      herald: { me: async () => { net.asked.push('me'); return { ok: true, citizen: {}, holdings: [], record: { latestSlot: net.folded, transits: net.transits } }; } }, localAct: { ...localAct, postLocalAct: (o, p, b) => localAct.postLocalAct(o, p, b, { fetch }) },
      localMarch: { ...localMarch, createLocalMarchSender: deps => createLocalMarchSender({ ...deps, lane, tries: 2, wait: async () => { await net.meanwhile?.(); }, post: (o, p, b) => postLocalMarch(o, p, b, { fetch }), sign: async () => { net.signed.push(String(net.signed.length + 5).repeat(88)); return { signature: net.signed.at(-1), wire: new Uint8Array(1) }; } }) } };
    return (await new Function(...Object.keys(names), `${cut('async function lostOrder(')}${cut('async function devnetMarchSenderNow() {')}return devnetMarchSenderNow();`)(...Object.values(names))).sender;
  };
  const words = new Function('L', `${/\nconst localMarchUnconfirmedText = [^\n]+\n/.exec(CTL)[0]}return localMarchUnconfirmedText;`)((x, ...v) => x.reduce((a, b, i) => a + v[i - 1] + b));
  // (`button`: the order card's own key, `march-send-wait` on a devnet page with its wallet; `press`: "try again" on the notice, and the key of every other page)
  const open = async () => { const p = s.open(await make(), false, { src: `${TOLD()}${cut('const devnetHeldNow = ', ';\n')}${cut('function armMarchWait() {')}`, out: 'button: armMarchWait',
    names: () => ({ browserKeyNow: () => null, localMarchUnconfirmedText: words, localMarchSender: null, refresh: async () => {}, departedText: departed(s), pendingDriver: { cancel: why => net.cancelled.push(why) }, marchWaitOn: () => true, heldNow: null, marchNow: () => ({ problems: [], intent: null }), marchNearEnd: () => false, pendable: null, armPending: null,
      Date: { now: () => net.ms }, globalThis: { get document() { return { hidden: net.hidden }; } }, refreshSoon: ms => { net.soon.push(ms); } }) }); await p.refresh(); return p; };
  return { net, make, open, pass: n => { net.height += n; net.slot += n; net.folded = net.slot; }, entry: () => book.loadBook(s.w.storage, 'guest').at(-1) };
}
const ONWAY = '送信済みだった進軍は記録されました。軍勢は進軍中です。', NEVER = '進軍は期限までに記録されませんでした。これから記録されることはありません。';
for (const closed of [false, true])
  test(`the page, a wallet of the player's own: a march lost before it reached the gateway is held while a block may still take it; then the press says that it never will be recorded, and the next one sends it (${closed ? 'the page opened anew after it was lost' : 'one page, open all the time'})`, async () => {
    const s = armyStory(), { net, open, pass, entry } = ownWallet(s); let p = await open(); await p.press();
    assert.deepEqual([net.asked, net.signed.length, p.books(), entry().height, toldOf(p.FS).state], [['context', 'submit', 'status', 'status'], 1, [['sent', 20]], '1150', 'unconfirmed'], 'while it is followed only its status is asked for');
    if (closed) p = await open();
    for (const at of [1_150, 1_300]) { pass(at - net.height); net.asked.length = 0; await p.press();
      assert.deepEqual([net.asked, net.signed.length, p.books(), p.held(), toldOf(p.FS).state], [['status', 'context'], 1, [['sent', 20]], 1, 'unconfirmed'], `block ${at}`); assert.doesNotMatch(`${toldOf(p.FS).map} ${toldOf(p.FS).list}`, DENIED); }
    pass(1); net.asked.length = 0; await p.press();
    assert.deepEqual([net.asked, net.signed.length, p.books(), p.held(), toldOf(p.FS).map, entry().failure], [['status', 'context', 'tx', 'me'], 1, [['failed', 20]], 0, `できませんでした ${NEVER}`, 'LocalMarchExpired']); assert.ok(p.FS.compose, 'its card stays, to press again');
    net.takes = true; net.asked.length = 0; await p.press(); assert.deepEqual([net.asked, net.signed.length, p.books().at(-1), p.FS.notice.ok, p.held()], [['context', 'submit', 'status'], 2, ['landed', 20], true, 0], 'the next press sends it, once');
  });

test('the page, a wallet of the player\'s own: the order card\'s own key asks about a march of that army that is not known yet, as "try again" on the notice does (it did nothing and said nothing); nothing is sealed or sent until it is over', async () => {
  const s = armyStory(), { net, open, pass } = ownWallet(s), p = await open(); await p.press();
  // a new card of the same army, the notice put away: the key is all that is left
  for (const at of [1_000, 1_300]) { pass(at - net.height); p.FS.compose = null; p.card(); p.FS.notice = p.FS.lastAct = null; net.asked.length = 0; await p.button();
    assert.deepEqual([net.asked, net.signed.length, p.books(), p.FS.lastAct?.name, toldOf(p.FS).state], [['status', 'context'], 1, [['sent', 20]], 'march-send', 'unconfirmed'], `block ${at}`); assert.match(toldOf(p.FS).map, /^進軍は送信済みですが、まだ確認できていません。.*もう一度$/); assert.ok(p.FS.compose); }
  pass(1); net.asked.length = 0; await p.button(); assert.deepEqual([net.asked, net.signed.length, p.held(), toldOf(p.FS).map], [['status', 'context', 'tx', 'me'], 1, 0, `できませんでした ${NEVER}`]);
  net.takes = true; await p.button(); await soon(); assert.deepEqual([net.signed.length, p.books().at(-1), p.FS.notice.ok, p.FS.compose], [2, ['landed', 20], true, null], 'the next press sends it, once');
  // found on its way by the press: said, and its card goes
  const t = armyStory(), w = ownWallet(t), q = await w.open(); await q.press(); w.net.heard[w.net.signed[0]] = 'confirmed'; await q.button(); assert.deepEqual([toldOf(q.FS).map, q.FS.compose, w.net.signed.length], [ONWAY, null, 1]);
});

test('the page, a wallet of the player\'s own: a march its gateway never heard of, and the chain or the world\'s record knows it (or nobody can say): told as what it is; only a march is let go of which nothing more can come', async () => {
  // what is known of it, long after the send, and what the press says. `seal`: of the march in the record
  const root = e => e.sealRoot_hex, mine = e => [{ host: F.host_id, sealRoot: root(e) }], other = e => [{ host: F.host_id, sealRoot: '00'.repeat(32) }], elsewhere = e => [{ host: '99', sealRoot: root(e) }];
  for (const [what, set, says, state] of [
    ['it is on its way by the record', (n, e) => { n.transits = mine(e); }, ONWAY, 'landed'], ['a gateway of before, which answers 404 of every march: the chain has it', n => { n.old = true; n.tx = () => ({ ok: true, state: 'landed', slot: 5_010 }); }, ONWAY, 'landed'],
    ['another march of the same army, sent on another device', (n, e) => { n.transits = other(e); }, `できませんでした ${NEVER}`, 'failed'], ['another army', (n, e) => { n.transits = elsewhere(e); }, `できませんでした ${NEVER}`, 'failed'],
    ['the chain refused it', n => { n.tx = () => ({ ok: true, state: 'failed', slot: 5_010, programCode: 26 }); }, 'できませんでした 取引は記録されましたが失敗しました', 'failed'],
    ['the chain does not answer', n => { n.tx = () => ({ ok: false, code: 'network' }); }, null, 'sent'], ['nobody says where the chain is', n => { n.fails = 'context'; }, null, 'sent'], ['the gateway does not answer', n => { n.fails = 'status'; }, null, 'sent'], ['the record is older than the last block that could take it', n => { n.folded = n.slot - 151; }, null, 'sent']]) {
    const s = armyStory(), { net, open, pass, entry } = ownWallet(s), p = await open(); await p.press(); pass(301); set(net, entry()); await p.press();
    assert.equal(entry().state, state, what); if (says) assert.equal(toldOf(p.FS).map, says, what); else { assert.equal(toldOf(p.FS).state, 'unconfirmed', what); assert.doesNotMatch(toldOf(p.FS).map, DENIED); } assert.equal(net.signed.length, 1);
  }
  // a player whose marches the operator pays for, and the local test world, are not asked for more than before
  { const s = armyStory(); let given = null; await ownWallet(s).make({ guest: true, kit: { createSponsoredMarchSender: d => (given = d) } }); assert.ok(given); assert.equal('lost' in given, false); }
  { const storage = memoryStorage(), asks = [], own = createLocalMarchSender({ allowed: () => ({ ok: true, relay: ORIGIN }), storage, bookKey: 'b', post: async (_o, p) => { asks.push(p); throw Object.assign(new Error('refused'), { code: 'LocalMarchUnknownSignature', refused: true, status: 404 }); } });
    storage.set('b', JSON.stringify([{ signature: 's', host: '7', state: 'sent' }])); assert.equal(await own.ask('s'), 'unconfirmed'); assert.equal(asks.length, 1); assert.deepEqual(JSON.parse(storage.get('b')), [{ signature: 's', host: '7', state: 'sent' }]); }
});

// ---- (2026-12-31) an order that is not known yet is no refusal, and "the page keeps checking" is true
test('the page: a march that is out, or may be, and is not known yet is no refusal at the map (a red "not sent" and its sound stood at the army beside "sent, not confirmed yet"): not when its answer is lost, not at a press that asks about it, not where it has left already; one that was not sent is, as ever', async () => {
  const sent = ['action:busy', 'march:sealed'], open = ['action:busy', 'action:refused, not known'], refused = ['action:busy', 'action:refused'];
  const fx = async (p, what, says) => { p.fx.length = 0; await p.press(); assert.deepEqual(p.fx.filter(x => !x.startsWith('order:')), says, what); };
  { const s = armyStory(), { net, open: page1, pass } = ownWallet(s), p = await page1(); net.fails = 'context'; await fx(p, 'refused before the wallet is asked', refused); assert.equal(net.signed.length, 0); net.fails = null;
    await fx(p, 'the line broke', open); assert.equal(toldOf(p.FS).state, 'unconfirmed'); await fx(p, 'a press that asks', open); pass(301); await fx(p, 'a press that finds it over', open); assert.equal(toldOf(p.FS).map, `できませんでした ${NEVER}`);
    net.takes = true; await fx(p, 'sent anew', sent); await fx(p, 'pressed again before the page has seen it leave', open); assert.equal(toldOf(p.FS).map, 'この進軍はすでに送られています'); assert.equal(net.signed.length, 2); }
  { const s = armyStory(), { open: page1 } = ownWallet(s), p = await page1(); p.card(); s.leave({ ...F, arrive_bell: 20 }); await p.refresh(); await fx(p, 'it has left by another order', open); }
  { const s = armyStory(), p = s.open(); await p.refresh(); s.lose(); await fx(p, 'no wallet: the answer is lost', open); assert.equal(p.said(), guestHeldText()); await fx(p, 'no wallet: pressed again', open); }
  { const w = world(), p = page(w); w.chain.sim = { InstructionError: [2, { Custom: 26 }] }; await p.send(); assert.deepEqual([p.fx, p.notices.at(-1).ok], [refused, false], 'no wallet: refused by the world'); }
});

test('the page, a wallet of the player\'s own: what became of a march that is not known yet is asked again by the page itself, now and then, while it is in front (the notice said so, and nothing asked), and told without a press; nothing is signed or sent for it', async () => {
  const lost = async () => { const s = armyStory(), o = ownWallet(s), p = await o.open(), card = await p.press(); assert.equal(toldOf(p.FS).state, 'unconfirmed'); o.net.asked.length = 0; o.net.soon.length = 0; const look = async ms => { o.net.ms = ms; o.net.asked.length = 0; await p.refresh(); await soon(); return o.net.asked; }; return { s, p, card, look, ...o }; };
  { const { p, card, look, net, pass } = await lost(), first = toldOf(p.FS).map; assert.match(first, /しばらく自動で確かめます/);
    for (const [ms, asks] of [[0, 1], [10_000, 0], [19_999, 0], [20_000, 1], [30_000, 0], [90_000, 1]]) { assert.deepEqual(await look(ms), asks ? ['status', 'context'] : [], `${ms}`); assert.deepEqual([toldOf(p.FS).map, net.soon, net.signed.length], [first, [], 1]); }
    // another tab in front: nothing, however long; shown again: at once
    net.hidden = true; for (const ms of [120_000, 600_000]) assert.deepEqual(await look(ms), []); net.hidden = false; assert.deepEqual(await look(600_001), ['status', 'context']);
    // not beside an order that is being sent, or words that say so
    for (const busy of [{ inFlight: 1 }, { notice: { busy: true, text: 'an order' } }]) { const was = { inFlight: p.FS.inFlight, notice: p.FS.notice }; Object.assign(p.FS, busy); assert.deepEqual(await look(700_000), []); Object.assign(p.FS, was); }
    // it never left: found by the page's own question, read again at once, told once; its card stays, and the next press sends it, once
    pass(301); assert.deepEqual(await look(700_000), ['status', 'context', 'tx', 'me']); assert.deepEqual([net.soon, p.held(), toldOf(p.FS).map], [[300], 0, first]); assert.deepEqual(await look(700_300), []); assert.deepEqual([toldOf(p.FS).map, p.FS.compose === card, p.FS.orders.map(o => o.state)], [`できませんでした ${NEVER}`, true, ['refused']]);
    p.FS.notice = null; for (const ms of [700_600, 800_000]) assert.deepEqual(await look(ms), []); assert.equal(p.FS.notice, null, 'said once'); net.takes = true; await p.press(); assert.deepEqual([net.signed.length, p.FS.notice.ok], [2, true]); }
  // it left: told, and its card goes
  { const { p, look, net } = await lost(); net.heard[net.signed[0]] = 'confirmed'; assert.deepEqual(await look(0), ['status']); assert.deepEqual(await look(300), []); assert.deepEqual([toldOf(p.FS).map, p.FS.compose, p.FS.orders.map(o => o.state), net.signed.length], [ONWAY, null, ['accepted'], 1]); }
  // the page opened anew, whose list has the march on its way: it asks at once, and tells
  for (const [status, says] of [[null, `できませんでした ${NEVER}`], ['confirmed', ONWAY]]) { const { net, open, pass } = await lost(); if (status) net.heard[net.signed[0]] = status; else pass(301); net.ms = 0; const q = await open(); await soon(); assert.deepEqual(net.soon, [300]); await q.refresh(); assert.deepEqual([toldOf(q.FS).map, q.held(), net.signed.length], [says, 0, 1]); }
  // two armies whose marches are both open: both are asked about, both are told
  { const { p, card, look, net, pass } = await lost(), other = p.FS.compose = { ...card, host: { ...card.host, id: '99' }, sending: false }; await p.press(); assert.equal(net.signed.length, 2); assert.deepEqual(await look(0), ['status', 'context', 'status', 'context']); pass(301); await look(20_000); await look(20_300); assert.deepEqual([p.FS.orders.map(o => [o.host, o.state]), p.books().map(x => x[0]), p.FS.compose === other], [[[other.host.id, 'refused'], [F.host_id, 'refused']], ['failed', 'failed'], true]); }
  // no answer: the page's own reading does not wait for it, and no second question goes out beside it
  { const { p, look, net } = await lost(); let answer; net.silent = new Promise(ok => { answer = ok; }); assert.deepEqual(await look(0), ['status']); assert.deepEqual(await look(60_000), []); net.silent = null; answer(); await soon(); assert.deepEqual(await look(79_999), []); assert.deepEqual(await look(80_000), ['status', 'context']); assert.equal(toldOf(p.FS).state, 'unconfirmed'); }
  // a press asks as before, once
  { const { p, net } = await lost(); net.ms = 0; await p.press(); assert.deepEqual(net.asked, ['status', 'context']); }
});

// ---- (2026-12-30) the world's record is faster than the answer, or another tab is
const PAST = '軍勢は出発していました。着くターン 20 は、もう過ぎています';
/** A page whose march has left and whose question about it has no answer: called "not known yet", with its card and "try again". */
const unheardOf = async () => { const s = armyStory(), o = ownWallet(s), p = await o.open(); Object.assign(o.net, { leaves: true, fails: 'status' }); const card = await p.press();
  assert.deepEqual([toldOf(p.FS).state, p.books(), p.FS.compose === card, o.net.signed.length, p.FS.orders[0].state], ['unconfirmed', [['sent', 20]], true, 1, 'unconfirmed']); assert.match(toldOf(p.FS).map, /もう一度$/); o.net.asked.length = 0; return { s, p, card, ...o }; };

test('the page, a wallet of the player\'s own: the player\'s record shows a march on its way that this page has called "not known yet": told once, in the words of a player without a wallet; its card and its "try again" go, so that nothing sends it a second time when the army is home', async () => {
  { const { s, p, net } = await unheardOf(); await p.refresh();
    assert.deepEqual([toldOf(p.FS).map, p.FS.compose, p.books(), p.held(), p.FS.orders.map(o => o.state), net.cancelled], [ONWAY, null, [['landed', 20]], 0, ['accepted'], ['changed']]); assert.doesNotMatch(`${toldOf(p.FS).list}`, DENIED);
    p.FS.notice = null; await p.refresh(); assert.equal(p.FS.notice, null, 'said once'); assert.deepEqual([net.asked, net.signed.length], [[], 1], 'nothing is asked or sent for it');
    // home again and rested: a new order is a new march
    s.until(60); await p.refresh(); assert.equal(p.FS.compose, null); Object.assign(net, { fails: null, takes: true }); await p.press(); assert.deepEqual([net.signed.length, s.posted, p.FS.notice.ok], [2, [20, 62], true]); }
  // (by the record of the player, not by the one village that is open: the armies of all their villages stand in it)
  { const { s, p } = await unheardOf(); await p.look({ transits: [{ ...s.record.transits[0], holding: [1, 2, 3], sealRoot: s.record.transits[0].sealRoot.toUpperCase() }] }); assert.deepEqual([toldOf(p.FS).map, p.held()], [ONWAY, 0]); }
  // another army's card, opened meanwhile, stays
  { const { p, net } = await unheardOf(), other = p.FS.compose = { host: { id: '8' } }; await p.refresh(); assert.deepEqual([toldOf(p.FS).map, p.FS.compose === other, net.cancelled], [ONWAY, true, []]); }
  // not while an order is being sent, whose words stand there: right after it
  for (const [busy, free] of [[{ inFlight: 1 }, { inFlight: 0 }], [{ notice: { busy: true, text: 'an order' } }, { notice: null }]]) { const { p } = await unheardOf(); Object.assign(p.FS, busy); const was = p.FS.notice; await p.refresh(); assert.deepEqual([p.FS.notice === was, p.FS.compose !== null], [true, true]);
    Object.assign(p.FS, free); await p.refresh(); assert.deepEqual([toldOf(p.FS).map, p.FS.compose], [ONWAY, null]); }
  // a page that has said nothing of it (opened anew) says nothing: its list has the march. One that was asked, and had to say it, tells it as the first one does
  { const { open } = await unheardOf(), q = await open(); await q.refresh(); assert.deepEqual([q.FS.notice, q.books()], [null, [['landed', 20]]]); }
  { const s = armyStory(), { net, open } = ownWallet(s); await (await open()).press(); const q = await open(); await q.press(); assert.equal(toldOf(q.FS).state, 'unconfirmed'); s.leave({ ...F, arrive_bell: 20 }); Object.assign(s.record.transits[0], { sealRoot: book.loadBook(s.w.storage, 'guest')[0].sealRoot_hex }); await q.refresh(); assert.deepEqual([toldOf(q.FS).map, q.FS.compose, net.signed.length], [ONWAY, null, 1]); }
  // (this browser's own key has come in the wallet's place in the same moment: its marches have their own look)
  { const s = armyStory(), asked = [], p = s.open({ ...s.w.make(), seen: () => {}, ask: async x => { asked.push(x); return 'unconfirmed'; } }, true, { src: TOLD(), names: () => ({ browserKeyNow: () => null }) }); s.lose(); await p.refresh(); await p.press(); const was = p.FS.notice; assert.equal(p.held(), 1); await p.refresh(); assert.deepEqual([p.FS.notice === was, asked], [true, []]); }
  // the record names another seal: another order has taken the army, and this one is over
  { const { s, p, card, net } = await unheardOf(); s.record.transits[0].sealRoot = '00'.repeat(32); await p.refresh(); await p.refresh(); assert.deepEqual([toldOf(p.FS).map, p.held(), p.FS.compose === card, net.signed.length], [`できませんでした ${NEVER}`, 0, true, 1]); }
  // while the page still asks: an ordinary departure, within seconds and not after all its questions
  { const s = armyStory(), { net, open } = ownWallet(s), p = await open(); Object.assign(net, { leaves: true, fails: 'status', meanwhile: () => p.refresh() }); await p.press();
    assert.deepEqual([toldOf(p.FS).map, p.FS.compose, p.books(), net.asked, p.FS.orders.map(o => o.state)], ['封をして出発しました。ターン 20 に着きます', null, [['landed', 20]], ['context', 'submit', 'status', 'status'], ['accepted']]); }
});

test('the page, a wallet of the player\'s own: "try again" left on the screen until the army is home asks what became of the march; it has left: told in the past, its card goes, and it is not sent a second time', async () => {
  for (const reads of [false, true]) {
    const { s, p, net } = await unheardOf(); s.until(60); if (reads) await p.refresh();
    await p.press(); assert.deepEqual([net.asked, toldOf(p.FS).state, net.signed.length, p.held()], [['status'], 'unconfirmed', 1, 1], 'still no answer: still held');
    net.fails = null; net.heard[net.signed[0]] = 'confirmed'; await p.press(); assert.deepEqual([toldOf(p.FS).map, p.FS.compose, net.signed.length, p.FS.orders.map(o => o.state), s.posted], [PAST, null, 1, ['accepted'], [20]]);
  }
});

test('the page, a wallet of the player\'s own: what another tab has found out of a march that this page calls "not known yet" is told here too, at the next refresh or the next press, once; nothing is asked or sent for it', async () => {
  for (const by of ['refresh', 'press']) for (const [status, says, order, goes] of [['confirmed', ONWAY, 'accepted', true], ['failed', 'できませんでした 取引は記録されましたが失敗しました', 'refused', false], [null, `できませんでした ${NEVER}`, 'refused', false]]) {
    const s = armyStory(), { net, open, pass } = ownWallet(s), p = await open(), q = await open(), card = await p.press(), what = `${status} ${by}`; assert.equal(toldOf(p.FS).state, 'unconfirmed');
    if (status) net.heard[net.signed[0]] = status; else pass(301);
    await q.press(); assert.equal(toldOf(q.FS).map, says, `the other tab, ${what}`); assert.equal(toldOf(p.FS).state, 'unconfirmed'); net.asked.length = 0;
    await p[by](); assert.deepEqual([toldOf(p.FS).map, p.FS.orders.map(o => o.state), p.FS.compose === (goes ? null : card), net.asked, net.signed.length, card.sending ?? false, p.FS.inFlight], [says, [order], true, [], 1, false, 0], what);
    p.FS.notice = null; await p.refresh(); assert.equal(p.FS.notice, null, 'said once'); if (goes) continue;
    net.takes = true; await p.press(); assert.deepEqual([net.signed.length, p.FS.notice.ok, p.FS.compose], [2, true, null], `the next press sends it, once: ${what}`);
  }
  // (the answer for another army is not taken for the one that is pressed: its order goes, and the answer is told at the refresh after it)
  const { p, net, open } = await unheardOf(), q = await open(), other = p.card(); other.host = { ...other.host, id: '99' }; assert.deepEqual(q.books(), [['landed', 20]]); Object.assign(net, { leaves: false, takes: true, fails: null }); await p.press();
  assert.deepEqual([net.signed.length, toldOf(p.FS).map, p.FS.compose, p.FS.orders.map(o => o.state)], [2, '封をして出発しました。ターン 20 に着きます', null, ['accepted', 'unconfirmed']]);
  const sent = p.FS.notice; for (const ms of [0, 2_999]) { net.ms = ms; await p.refresh(); assert.equal(p.FS.notice, sent, 'its answer is read first (3 s)'); } net.ms = 3_000; await p.refresh(); assert.deepEqual([toldOf(p.FS).map, p.FS.orders.map(o => o.state)], [ONWAY, ['accepted', 'accepted']]);
});

// ---- (2026-12-31) a press asks about a march, and somebody else finds out meanwhile
/** An own march that this page has called "not known yet". `left`: it did leave, and the player's record is late (`shows`: now it says so). `anew`: the page opened again since. */
const notKnown = async ({ left = false, anew = false } = {}) => {
  const s = armyStory(), o = ownWallet(s); let p = await o.open(); Object.assign(o.net, left ? { leaves: true, fails: 'status' } : {}); await p.press(); assert.equal(toldOf(p.FS).state, 'unconfirmed');
  Object.assign(o.net, { leaves: false, fails: null }); const on = s.record.transits.splice(0); if (anew) p = await o.open(); return { s, p, shows: () => { s.record.transits.push(...on); }, ...o };
};
/** A question that is waiting for its answer. → its answer: whole, or (`'status'`) the line breaks. */
const asking = async (net, run) => { let go; net.silent = new Promise(ok => { go = ok; }); const asked = run(); await soon(); net.silent = null; return async (fails = null) => { net.fails = fails; go(); await asked; await soon(); net.fails = null; }; };
const OVER = `できませんでした ${NEVER}`;

test('the page, a wallet of the player\'s own: a press asks about a march and gets no answer, and somebody else has found out meanwhile (the page\'s own question, the player\'s record, another tab): told, once. "The result is being checked" stood there for good, and while it stood the page asked and told nothing', async () => {
  const ring = p => assert.deepEqual([p.FS.notice.busy, p.held()], [true, 0], 'it is known by now, and the words of the press stand');
  const once = async (p, net, says) => { assert.deepEqual([toldOf(p.FS).map, net.signed.length], [says, 1]); p.FS.notice = null; for (const ms of [50_000, 90_000]) { net.ms = ms; await p.refresh(); await soon(); } assert.equal(p.FS.notice, null, 'said once'); };
  { const { p, net, pass } = await notKnown(); pass(301); net.ms = 0; const own = await asking(net, p.refresh), press = await asking(net, p.press); await own(); ring(p); await press('status'); assert.deepEqual([p.FS.orders.map(o => o.state), !!p.FS.compose], [['refused'], true]); await once(p, net, OVER);
    net.takes = true; await p.press(); assert.deepEqual([net.signed.length, p.FS.notice.ok], [2, true], 'the next press sends it, once'); }
  // (the page opened anew has not said anything of it yet: told all the same, it was asked for)
  for (const anew of [false, true]) { const { p, net, shows } = await notKnown({ left: true, anew }), press = await asking(net, p.press); shows(); await p.refresh(); ring(p); await press('status'); assert.equal(p.FS.compose, null, 'it is on its way: its card goes'); await once(p, net, ONWAY); }
  { const { p, net, pass, open } = await notKnown(), q = await open(); pass(301); const press = await asking(net, p.button); await q.press(); assert.equal(toldOf(q.FS).map, OVER); ring(p); await press('status'); await once(p, net, OVER); }
  // nothing is kept of it any more: nothing to say, and the words go
  { const { s, p, net } = await notKnown(), press = await asking(net, p.press); book.saveBook(s.w.storage, 'guest', []); await press('status'); assert.equal(p.FS.notice, null); }
  // still open: said as that, as ever
  { const { p, net } = await notKnown(), press = await asking(net, p.press); await press('status'); assert.deepEqual([toldOf(p.FS).state, p.held()], ['unconfirmed', 1]); }
});

test('the page, a wallet of the player\'s own: a press that asked about a march takes away its own words only: those of another order given meanwhile stay, and what became of the march is told after them', async () => {
  const { p, net, pass } = await notKnown(); pass(301); net.ms = 0; const own = await asking(net, p.refresh), press = await asking(net, p.press), other = p.FS.notice = { busy: true, text: 'an order' }; await own(); await press('status'); assert.equal(p.FS.notice, other);
  await p.refresh(); assert.equal(p.FS.notice, other); p.FS.notice = null; await p.refresh(); assert.equal(toldOf(p.FS).map, OVER);
});

test('the page, a wallet of the player\'s own: another order is given while a press still asks about a march, and that one is answered first: the words of the order that is being sent stay, its answer is read (3 s), then what became of the march is told, once', async () => {
  for (const [left, says, order] of [[true, ONWAY, 'accepted'], [false, OVER, 'refused'], [null, null, 'unconfirmed']]) {
    const { p, net, pass } = await notKnown(); net.ms = 0; if (left) net.heard[net.signed[0]] = 'confirmed'; if (left === false) pass(301);
    const press = await asking(net, p.press), other = p.FS.notice = { busy: true, text: 'an order' }; await press(); assert.equal(p.FS.notice, other, 'the order that is being sent keeps its words'); assert.equal(p.FS.orders[0].state, 'unconfirmed');
    for (const ms of [0, 5_000]) { net.ms = ms; await p.refresh(); assert.equal(p.FS.notice, other, `however long it takes, ${ms}`); } const done = p.FS.notice = { ok: true, text: 'done' };
    for (const ms of [10_000, 12_999]) { net.ms = ms; await p.refresh(); assert.equal(p.FS.notice, done, `its answer, ${ms}`); }
    net.ms = 13_000; await p.refresh(); await soon(); assert.deepEqual([says === null ? p.FS.notice === done : toldOf(p.FS).map === says, p.FS.orders[0].state, net.signed.length], [true, order, 1], `${left}`);
    if (says) { p.FS.notice = null; net.ms = 60_000; await p.refresh(); await soon(); assert.equal(p.FS.notice, null, 'told once'); }
  }
});

test('the page, a player without a wallet: a look finds what became of a march while another order is being sent: that one keeps its words, and its answer is read (3 s) before the march is told; half a minute at most, and nothing on a page that is another player\'s by then', async () => {
  const at = async then => { const s = armyStory(), clock = { ms: 0, waits: 0 }, other = { busy: true, text: 'an order' }, done = { ok: true, text: 'done' }, seen = []; let p = null;
    p = s.open(s.w.make(), true, { src: 'function leave() { devnetMarchSender = null; }', out: 'leave', names: FS => ({ Date: { now: () => clock.ms }, setTimeout: (f, ms) => { clock.ms += ms; seen.push(FS.notice === other ? 'sending' : FS.notice === done ? 'done' : 'told'); if (++clock.waits === 2) then(FS, p, done); setImmediate(f); } }) });
    await p.refresh(); s.lose(); await p.press(); assert.equal(p.said(), guestHeldText()); p.FS.notice = other; p.FS.inFlight = 1; await p.refresh(); for (let n = 0; n < 150; n++) await soon(); return { p, clock, seen: seen.join() }; };
  const answered = (FS, _p, done) => { FS.notice = done; FS.inFlight = 0; }, says = '送信済みだった進軍は記録されました。軍勢は進軍中です。', end = p => [p.said(), p.FS.orders[0].state, p.FS.compose];
  { const { p, clock, seen } = await at(answered); assert.deepEqual([...end(p), clock.ms, seen], [says, 'accepted', null, 4_000, `sending,sending${',done'.repeat(6)}`]); }
  { const { p, clock, seen } = await at(() => {}); assert.deepEqual([...end(p), clock.ms, seen], [says, 'accepted', null, 30_000, `sending${',sending'.repeat(59)}`]); }
  const theirs = { ok: true, text: 'of the player who is here now' }, { p } = await at((FS, page) => { page.leave(); FS.inFlight = 0; FS.notice = theirs; }); assert.equal(p.FS.notice, theirs); assert.equal(p.FS.orders[0].state, 'unconfirmed');
});

test('the page: two quick presses that ask about one march tell what became of it once; the later answer does not cover what was said or sent since', async () => {
  const said = p => p.notices.filter(n => n.code === 'LocalMarchExpired').length;
  for (const later of [0, 1]) { const { p, net, pass } = await notKnown(); pass(301); const both = [await asking(net, p.button), await asking(net, p.press)]; await both[1 - later](); assert.equal(p.FS.notice.code, 'LocalMarchExpired'); await both[later](); assert.deepEqual([said(p), toldOf(p.FS).map, p.FS.orders.map(o => o.state)], [1, OVER, ['refused']]); }
  { const { p, net, pass } = await notKnown(); pass(301); const one = await asking(net, p.button), two = await asking(net, p.button); await one(); net.takes = true; await p.press(); const sent = p.FS.notice; assert.deepEqual([sent.ok, net.signed.length], [true, 2]); await two(); assert.deepEqual([said(p), p.FS.notice === sent, net.signed.length], [1, true, 2]); }
  // the local test world's page, whose marches are asked about by the same function
  let open = ['s']; const FS = { orders: [] }, told = [], asks = [], names = { FS, L: String.raw, localPlay: {}, heldMarchAnswer: () => null, orderAnswered: () => {}, done: () => {}, setNotice: n => { FS.notice = n; if (n) told.push(n.unsent); }, busy: () => { FS.notice = { busy: true }; }, refresh: async () => {}, invalidate: () => {}, heldSaid: new Set(), ownMarches: () => [], ownMarchesTold: () => false,
    localMarchUnconfirmedText: String, localMarchSender: { held: () => open, ask: () => new Promise((ok, no) => asks.push({ ok, no })) } }, ask = new Function(...Object.keys(names), `${TOLD()}return askHeldMarches;`)(...Object.values(names));
  { const a = ask('7', { told: true }), b = ask('7', { told: true }); open = []; asks[0].ok('expired'); await a; asks[1].ok('expired'); await b; assert.deepEqual([told, FS.notice.unsent], [['march-held'], 'march-held']); }
  { open = ['s']; const a = ask('7', { told: true }); open = []; asks[2].no(new Error('no answer')); await a; assert.equal(FS.notice, null); }
});

test('the sender of a wallet\'s own marches: what the player\'s record shows on its way is kept as that, by army and seal, and nothing else is touched; a march that is still followed ends with it. The local test world\'s asks on, as before', async () => {
  const entry = (state, over = {}) => ({ signature: `${state}${over.host ?? ''}${over.sealRoot_hex ?? ''}`, host: '7', sealRoot_hex: 'ab'.repeat(32), state, ...over }), record = [{ host: '7', sealRoot: 'AB'.repeat(32) }, { host: 9n, sealRoot: 'cd'.repeat(32) }];
  const make = (more = {}) => { let asks = 0; const own = createLocalMarchSender({ allowed: () => ({ ok: true, relay: ORIGIN }), tries: 3, wait: async () => {}, post: async () => { asks++; throw new Error('the line broke'); }, ...more }); return { own, asks: () => asks, put: list => own.storage.set(own.bookKey, JSON.stringify(list)), states: () => JSON.parse(own.storage.get(own.bookKey)).map(e => e.state) }; };
  const a = make({ storage: memoryStorage(), bookKey: 'b' }), kept = ['sealed', 'landed', 'revealing', 'revealed', 'settled', 'failed'];
  a.put([entry('sent'), entry('sent', { host: '9' }), entry('sent', { sealRoot_hex: 'cd'.repeat(32) }), entry('sent', { host: '9', sealRoot_hex: 'cd'.repeat(32) }), ...kept.map(x => entry(x))]);
  for (const none of [undefined, null, []]) { a.own.seen(none); assert.deepEqual(a.states(), ['sent', 'sent', 'sent', 'sent', ...kept]); }
  a.own.seen(record); assert.deepEqual(a.states(), ['landed', 'sent', 'sent', 'landed', ...kept]); assert.equal(a.asks(), 0);
  for (const [state, ends] of [['landed', true], ['revealing', true], ['revealed', true], ['settled', true], ['sent', false], ['failed', false]]) for (const local of [false, true]) {
    if (local) localMarch.useLocalMarchStorage(memoryStorage());
    try { const b = make(local ? {} : { storage: memoryStorage(), bookKey: 'b' }); b.put([entry('sent', { signature: 'another' }), entry(state)]); const r = await b.own.depsFor({}).track(state); assert.deepEqual([r.ok, b.asks()], ends && !local ? [true, 1] : [false, 3], `${state} ${local}`); } finally { localMarch.useLocalMarchStorage(null); } }
});

test('the page of a devnet world: an army that has left by another order (another device\'s) cannot leave: said without "not sent, it is still at the village" and without a "try again"; nothing is signed', async () => {
  for (const guest of [false, true]) {
    const s = armyStory(), own = guest ? null : ownWallet(s), p = guest ? s.open() : await own.open(); await p.refresh(); const card = p.card(); s.leave({ ...F, arrive_bell: 20 }); await p.refresh(); await p.press();
    assert.deepEqual([toldOf(p.FS).map, p.FS.compose === card, p.books(), s.posted, own?.net.signed.length ?? 0], [failureText({ code: 'HostInTransit' }), true, [], [20], 0], `${guest}`); assert.equal(toldOf(p.FS).state, 'unconfirmed');
  }
});

test('the page: once a march asked about is known to be recorded its card goes, and no other: not the card of another army opened meanwhile, and not while it is not known or when the army stayed', async () => {
  for (const [answer, id, stays] of [['landed', 7n, false], ['landed', '7', false], ['landed', '8', true], ['failed', '7', true], ['expired', '7', true], ['unconfirmed', '7', true], [null, '7', true]]) {
    const FS = { compose: { host: { id } } }, names = { FS, busy: () => { FS.notice = { busy: true }; }, L: String, invalidate: () => {}, heldTold: x => x === 'landed', localMarchSender: null, localMarchUnconfirmedText: String, setNotice: () => {}, heldSaid: new Set() };
    await new Function(...Object.keys(names), `${cut('async function askHeldMarches(')}return askHeldMarches;`)(...Object.values(names))('7', { sender: { held: () => ['s'], ask: async () => { if (answer === null) throw new Error('no answer'); return answer; } } });
    assert.equal(FS.compose !== null, stays, `${answer} ${id}`);
  }
  // (2027-01-02) another order is being sent by the time the answer comes: told at a later refresh (ownMarchLook). The local test world has no such refresh: told at once there
  for (const [localPlay, words, tells] of [[null, { busy: true }, 0], [null, { busy: true, asks: true }, 1], [null, { ok: true }, 1], [null, null, 1], [{}, { busy: true }, 1]]) { let told = 0;
    const FS = { compose: null }, names = { FS, localPlay, busy: () => { FS.notice = { busy: true }; }, L: String, invalidate: () => {}, heldTold: () => { told++; return true; }, localMarchSender: null, localMarchUnconfirmedText: String, setNotice: () => {}, heldSaid: new Set() };
    await new Function(...Object.keys(names), `${cut('async function askHeldMarches(')}return askHeldMarches;`)(...Object.values(names))('7', { sender: { held: () => ['s'], ask: async () => { FS.notice = words; return 'landed'; } } }); assert.equal(told, tells, `${JSON.stringify(localPlay)} ${JSON.stringify(words)}`); }
  // (one that did not leave: the local test world tells it in its own words, as before)
  for (const [answer, says] of [['failed', /^送信済みだった進軍はチェーンで断られました。/], ['expired', /^送信済みだった進軍は期限までに記録されませんでした/]]) {
    let n = null; const names = { FS: { orders: [] }, L: String.raw, localPlay: {}, heldMarchAnswer: () => null, orderAnswered: () => {}, done: () => {}, setNotice: x => { n = x; }, refresh: async () => {}, heldSaid: new Set(), ownMarches: () => [] };
    assert.equal(new Function(...Object.keys(names), `${cut('const HELD_TOLD = {', '\n};\n')}${cut('function heldTold(')}return heldTold;`)(...Object.values(names))(answer), true); assert.match(n.text(), says); assert.deepEqual([n.ok, n.unsent, n.retry, n.code], [false, 'march-held', false, undefined]);
  }
});

test('the page, a world whose marches are signed with its in-game key: sent, and nobody can say what became of it: told as that at the map and in the turn\'s list; one that failed or was refused is told as before', async () => {
  for (const [t, state, order] of [[{ state: 'unknown', code: 'Unconfirmed' }, 'unconfirmed', ['unconfirmed', true, 'SIG', 'Unconfirmed']], [{ state: 'unqueryable', code: 'TxUnqueryable' }, 'unconfirmed', ['unconfirmed', true, 'SIG', 'TxUnqueryable']],
    [{ state: 'expired', code: 'Expired' }, 'refused', ['refused', false, null, 'Expired']], [{ state: 'failed', code: 'TransactionFailed', programCode: 29 }, 'refused', ['refused', false, null, 'TransactionFailed']], [null, 'refused', ['refused', false, null, 'QuotaExceeded']]]) {
    const s = armyStory(), p = s.open(undefined, false, { src: '', names: () => ({ browserKeyNow: () => null, devnetOwn: () => null, sendMarchRetrying, book: { ...book, browserStorage: s.w.storage }, bookKey: () => 'guest', accountsFor: () => null, ctx: () => null,
      submit: async () => (t ? { ok: true, signature: 'SIG' } : { ok: false, code: 'QuotaExceeded' }), track: async () => ({ ok: false, ...t }) }) });
    await p.refresh(); await p.press(); const told = toldOf(p.FS), o = p.FS.orders[0];
    assert.deepEqual([told.state, p.FS.orders.length, o.state, o.sent, o.signature ?? null, o.code], [state, 1, ...order], JSON.stringify(t));
    if (state === 'unconfirmed') {
      await p.press(); assert.deepEqual([toldOf(p.FS).map, toldOf(p.FS).list, unsentWords(p.FS.notice, 'march-send')], ['この進軍はすでに送られています もう一度', told.list, 'この進軍はすでに送られています'], 'pressed again in the same turn: the same march, and no second line'); assert.ok(p.FS.compose, 'and its card stays: that page has no other word of it');
      assert.equal(told.map, `${failureText(t)} もう一度`); assert.match(told.list[0], /^進軍 — 送信しました。確定はまだ確認できていません。署名 SIG /); assert.doesNotMatch(`${told.map} ${told.list}`.replaceAll(failureText(t), ''), DENIED); }
    else { assert.match(told.map, /^できませんでした 進軍は送られていません/); assert.match(told.list[0], /^進軍は送られていません/); }
  }
});

test('the page: a march pressed after the key\'s end waits for its renewal, and says so; then it goes, once. Refused: with the time, and nothing sent. The card put away meanwhile: stopped, nothing sent', async () => {
  const wait = () => { const k = { asked: 0, over: () => !k.runs, ready: () => { k.asked++; return new Promise(r => { k.answer = no => { k.runs = no === null; r(no); }; }); } }; return k; };
  // renewed: the march leaves
  const w = world(), k = wait(), p = page(w, k), run = p.send(); await soon();
  assert.equal(marchPosts(w).length, 0); assert.equal(p.compose.sending, true, 'its card shows that it is being sent'); assert.equal(p.FS.notice.busy, true); assert.match(plain(p.FS.notice.text, 'waits').ja, /鍵の期限を延ばしています/);
  assert.match(String(renderStatus(statusOf(p.FS))), /鍵の期限を延ばしています/, 'said at the map, not "sealing"'); assert.doesNotMatch(String(renderStatus(statusOf(p.FS))), /封をしています|1\/4/);
  assert.match(String(renderStatus(statusOf({ ...p.FS, compose: { ...p.compose, step: 'saved' } }))), /この端末に保存/, 'under way, its own steps are shown');
  p.send(); await soon(); assert.equal(k.asked, 1, 'a second press adds nothing');
  k.answer(null); await run; assert.equal(marchPosts(w).length, 1); assert.equal(p.notices.at(-1).ok, true); assert.deepEqual([p.compose.sending, p.FS.inFlight, p.FS.compose], [false, 0, null]);
  // not now
  const x = world(), j = wait(), q = page(x, j), no = q.send(); await soon(); j.answer({ ok: false, code: 'SponsorActSessionExpired', retryAt: 7 }); await no;
  assert.equal(marchPosts(x).length, 0); assert.deepEqual(q.notices.at(-1), { ok: false, code: 'SponsorActSessionExpired', retryAt: 7, unsent: 'march-send' }); assert.deepEqual([q.compose.sending, q.FS.inFlight, q.FS.compose, q.orders, q.fx], [false, 0, q.compose, [], ['action:busy', 'action:refused']], 'the card stays, to press again');
  // put away while it waited
  const y = world(), i = wait(), z = page(y, i), gone = z.send(); await soon(); z.close(); assert.equal(z.FS.compose, null); i.answer(null); await gone;
  assert.equal(marchPosts(y).length, 0); assert.equal(z.notices.at(-1).ok, true); assert.match(plain(z.notices.at(-1).text, 'stopped').ja, /やめました.*送っていません/); assert.deepEqual([z.compose.sending, z.FS.inFlight, z.orders], [false, 0, []]);
  const d = wait(), bare = page(world(), d, null), quiet = bare.send(); await soon(); bare.close(); d.answer(null); await quiet; assert.equal(bare.FS.notice, null, 'the march\'s own file was lost on the way: nothing is said rather than "done"');
  // another player's page by the time it is answered: nothing is sent or said there
  const v = world(), h = wait(), u = page(v, h), moved = u.send(); await soon(); u.FS.player = 'somebody else'; h.answer(null); await moved;
  assert.equal(marchPosts(v).length, 0); assert.equal(u.FS.notice, null); assert.equal(u.notices.filter(n => !n.busy).length, 0);
});

/** The page's ordinary orders (`act`), over stand-ins for all that is under them. */
const press2 = (key, pays = true, gate = { silent: false }) => {
  const FS = { notice: null }, ledger = localAct.createLocalActLedger(), out = { FS, ledger, sent: [], refused: [], answered: [], asked: [] };
  const names = { ...gateOf(gate), FS, recovery: { elsewhere: () => FS.elsewhere ?? null }, browserKeyPays: () => pays, browserKeyNow: () => ({}), keyRenewal: key, orderScope: () => FS.player ?? 'me', loadAgainTexts: () => {}, invalidate: () => {}, againTexts, setNotice: n => { FS.notice = n; }, busy: text => { FS.notice = { busy: true, text }; }, L: (s, ...v) => s.reduce((a, b, i) => a + v[i - 1] + b),
    orderAnswered: (o, ok, x) => out.answered.push([ok, x]), failed: r => { FS.notice = { ok: false, ...r }; out.refused.push(r); return { ok: false, ...r }; }, playLane: () => ({ identity: {}, lane: { names: [] }, gate: () => ({ ok: true, relay: 'r' }), deps: {}, otherwise: 'general' }), localPlayReadOnly: () => ({}),
    localAct: { ...localAct, localOrderRoute: () => 'local-act', localActScope: () => 'scope', localActKey: (n, v, f) => `${n}|${JSON.stringify(f)}` }, localActLedger: ledger, localActAsk: async (n, lo) => { out.asked.push([n, lo.scope]); return { ok: true, reconciled: true }; }, sending: new Set(), sendKey: null, actOnce: async (n, { fields }) => { out.sent.push([n, fields]); await new Promise(r => setImmediate(r)); return { ok: true }; } };
  out.act = new Function(...Object.keys(names), `${cut('async function keyWait(')}${cut('async function afterAnswer(')}${cut('async function act(name, {')}\nreturn act;`)(...Object.values(names));
  return out;
};

test('the page: an ordinary order pressed twice while its key is given more time goes once; refused, it is answered as refused, with the time; one the operator does not pay, or with a key that runs, waits for nothing', async () => {
  const wait = () => { const k = { asked: 0, runs: false, over: () => !k.runs, ready: () => { k.asked++; return (k.p ??= new Promise(r => { k.answer = no => { k.runs = no === null; r(no); }; })); } }; return k; };
  const k = wait(), p = press2(k), a = p.act('Build', { fields: { slot: 1 } }), b = p.act('Build', { fields: { slot: 1 } }), c = p.act('Harvest', { fields: {} }); await soon();
  assert.deepEqual(p.sent, []); assert.match(plain(p.FS.notice.text, 'waits').ja, /鍵の期限を延ばしています/);
  k.answer(null); assert.deepEqual([(await a).ok, (await b).code, (await c).ok], [true, 'InFlight', true]); assert.deepEqual(p.sent, [['Build', { slot: 1 }], ['Harvest', {}]]);
  await p.act('Build', { fields: { slot: 1 } }); assert.deepEqual([k.asked, p.sent.length], [3, 3], 'the key runs again: nothing is waited for');
  const j = wait(), q = press2(j), no = q.act('Build', { fields: {} }); await soon(); j.answer({ ok: false, code: 'SponsorActSessionExpired', retryAt: 7 });
  assert.deepEqual(await no, { ok: false, code: 'SponsorActSessionExpired', retryAt: 7 }); assert.deepEqual([q.sent, q.refused.length, q.answered], [[], 1, [[false, { code: 'SponsorActSessionExpired', sent: false }]]]);
  const i = wait(), z = press2(i), moved = z.act('Build', { fields: {} }); await soon(); z.FS.player = 'somebody else'; i.answer(null);
  assert.equal((await moved).code, 'ScopeChanged'); assert.deepEqual([z.sent, z.refused, z.answered, z.FS.notice], [[], [], [], null]);
  // sent before and not confirmed yet: a press only asks what became of it, whatever the key's end
  const o = wait(), x = press2(o); x.ledger.hold('scope', 'Build|{"slot":1}', { name: 'Build', signature: 's' });
  assert.deepEqual(await Promise.race([x.act('Build', { fields: { slot: 1 } }), soon().then(() => 'waits for the key')]), { ok: true, reconciled: true }); assert.deepEqual([o.asked, x.asked, x.sent, x.refused], [0, [['Build', 'scope']], [], []]);
  // (launch-lane3: another device moves this village now: refused at once, nothing is built or asked for; what was sent before is still asked about)
  const e = wait(), v = press2(e); v.FS.elsewhere = 'another key'; assert.equal((await v.act('Build', { fields: {} })).code, 'SponsorActNotSession'); assert.deepEqual([e.asked, v.sent, v.answered], [0, [], [[false, { code: 'SponsorActNotSession', sent: false }]]]);
  v.ledger.hold('scope', 'Build|{"slot":1}', { name: 'Build', signature: 's' }); assert.deepEqual(await v.act('Build', { fields: { slot: 1 } }), { ok: true, reconciled: true });
  const h = wait(), y = press2(h, false); await y.act('Sail', { fields: {} }); assert.deepEqual([h.asked, y.sent, y.refused.map(r => r.code)], [0, [], ['BrowserKeyNotPaid']]);
});

test('the page: a march pressed before the gateway has said what it carries here waits for that answer, asked for at once, and says so; then it goes, once. No answer: that is said, nothing is sent and the card stays', async () => {
  const w = world(), gate = { silent: true }, p = page(w, undefined, undefined, gate), run = p.send(); await soon();
  assert.deepEqual([gate.asked, marchPosts(w).length, p.fx, p.FS.inFlight], [1, 0, [], 0]); assert.equal(p.FS.notice.busy, true); assert.match(plain(p.FS.notice.text, 'waits').ja, /^先に、サーバーの返事を待っています…$/);
  assert.match(String(renderStatus(statusOf(p.FS))), /サーバーの返事を待っています/, 'said at the map');
  const again = p.send(); await soon(); p.FS.lastAct = { name: 'train' }; gate.silent = false; await run; await again;
  assert.deepEqual([marchPosts(w).length, p.FS.lastAct], [1, { name: 'march-send' }], 'pressed twice, sent once; "try again" is the march, not what was pressed meanwhile'); assert.equal(p.notices.at(-1).ok, true); assert.deepEqual([p.compose.sending, p.FS.inFlight, p.FS.compose], [false, 0, null]);
  // nobody answers: refused in words a player without a wallet understands, with the card as it was, to press again
  const x = world(), q = page(x, undefined, undefined, { silent: true, wait: 250 }); q.FS.lastAct = { name: 'march-send' }; { const run = q.send(); await soon(); q.FS.lastAct = { name: 'train' }; await run; } assert.deepEqual(q.FS.lastAct, { name: 'march-send' });
  assert.equal(marchPosts(x).length, 0); assert.deepEqual(q.notices.at(-1), { ok: false, code: 'LocalActNoAnswer', unsent: 'march-send' }); assert.deepEqual([!!q.compose.sending, q.FS.inFlight, q.FS.compose, q.orders, q.fx], [false, 0, q.compose, [], []]);
  for (const l of ['ja', 'en']) { setLang(l); assert.match(failureText({ code: 'LocalActNoAnswer', guest: true }), l === 'ja' ? /^サーバーが応じませんでした。少し待ってから、もう一度試してください。$/ : /did not answer|not respond/i); } setLang('ja');
  // its card put away meanwhile, or another player's page by then: nothing is sent, and nothing goes on standing there
  const y = world(), g = { silent: true }, z = page(y, undefined, undefined, g), gone = z.send(); await soon(); z.FS.compose = null; g.silent = false; await gone; assert.deepEqual([marchPosts(y).length, z.FS.notice, z.fx], [0, null, []]);
  const o = world(), k = { silent: true }, n = page(o, undefined, undefined, k), other = n.send(); await soon(); n.FS.compose = { ...n.compose, host: { ...n.compose.host, id: '8' } }; k.silent = false; await other; assert.deepEqual([marchPosts(o).length, !!n.FS.compose.sending, n.fx], [0, false, []], 'nor does another army\'s card go in its place, opened meanwhile and not pressed');
  const v = world(), h = { silent: true }, u = page(v, undefined, undefined, h), moved = u.send(); await soon(); u.FS.player = 'somebody else'; h.silent = false; await moved; assert.deepEqual([marchPosts(v).length, u.FS.notice, u.notices.filter(n => !n.busy).length], [0, null, 0]);
});

test('the page: every other order pressed before that answer waits for it too, and only then its way is chosen; the start of a player with a wallet app likewise', async () => {
  const runs = { over: () => false }, gate = { silent: true }, p = press2(runs, true, gate), a = p.act('Build', { fields: { slot: 1 }, order: { id: 'o1' } }); await soon();
  assert.deepEqual([gate.asked, p.sent, p.refused], [1, [], []]); assert.match(plain(p.FS.notice.text, 'waits').ja, /サーバーの返事を待っています/); gate.silent = false; assert.equal((await a).ok, true); assert.deepEqual(p.sent, [['Build', { slot: 1 }]]);
  await p.act('Harvest', { fields: {} }); assert.deepEqual([gate.asked, p.sent.length], [1, 2], 'answered: nothing is waited for');
  // the same order pressed twice, the second time a moment later: both go on together, and the second finds the first on its way
  const t = { silent: true }, w = press2(runs, true, t), one = w.act('Train', { fields: { unit: 1, n: 5 } }); await new Promise(r => setTimeout(r, 90)); const two = w.act('Train', { fields: { unit: 1, n: 5 } }); await soon(); t.silent = false;
  assert.deepEqual([(await one).ok, (await two).code, w.sent, t.asked], [true, 'InFlight', [['Train', { unit: 1, n: 5 }]], 1]);
  const q = press2(runs, true, { silent: true, wait: 250 }); assert.deepEqual(await q.act('Build', { fields: {} }), { ok: false, code: 'LocalActNoAnswer' }); assert.deepEqual([q.sent, q.answered], [[], [[false, { code: 'LocalActNoAnswer', sent: false }]]], 'the village\'s list says that it was not sent');
  assert.match(CTL, /\nexport async function confirmHome\(\) \{\n  if \(gatewaySilent\(\)\) return afterAnswer\(confirmHome\);/);
  // a village asked for: who pays it is decided after the answer, not before; by itself the page asks for none until then
  const g = { silent: true }, acts = [], file = new Function('gatewaySilent', 'afterAnswer', 'firstVillageVia', 'act', 'nowBell', `${/\nasync function fileTicket\([\s\S]+?\n\}\n/.exec(CTL)[0]}\nreturn fileTicket;`)(() => g.silent, async go => { acts.push('waits'); g.silent = false; return go(); }, () => (g.silent ? null : { actor: 'operator', via: 'relay', signer: 'wallet' }), async (name, o) => { acts.push([name, o.via, o.v.actor]); return { ok: true }; }, () => 9);
  assert.equal((await file(['a site'])).ok, true); assert.deepEqual(acts, ['waits', ['FileTicket', 'relay', 'operator']]);
  assert.match(CTL, /\n  if \(!force && gatewaySilent\(\)\) return;[^\n]*\n  const b = nowBell\(\);\n  const rec = readLand\(\);/);
  assert.match(CTL, /\nconst gatewaySilent = \(\) => devnetFeedsPending && !localPlay && io\.pinned\(\)\?\.cluster === 'devnet';\n/, 'only on a devnet page');
});

test('who plays without a wallet is known from this browser\'s own key, also before the gateway has said anything: no word of a wallet to them meanwhile', () => {
  const get = /Object\.defineProperty\(FS, 'guest', \{ configurable: true, enumerable: false, get: (\(\) => \{[^\n]+\}) \}\);\n/.exec(CTL)?.[1]; assert.ok(get);
  const guest = (key, wallet, localPlay = null) => new Function('currentBrowserKey', 'FS', 'localPlay', `return (${get})();`)(() => key, { wallet }, localPlay), KEY = { address: 'a' };
  assert.deepEqual([guest(KEY, { address: 'a' }), guest(KEY, { address: 'b' }), guest(KEY, null), guest(null, { address: 'a' }), guest(KEY, { address: 'a' }, {})], [true, false, false, false, false]);
});

// ------------------------------------------------------------------ which device moves the village (launch-lane3, 2026-12-26: frecovery-ui.mjs)
test('this browser\'s order key is named to the world only in place of the key that stood there as it was decided: the record is read right before, and with another key in it, none, or another player on the page nothing is sent', async () => {
  const page = () => {
    const p = { asked: [], sent: [], session: 'mine', me: null, answer: { ok: true, signature: 's' }, seen: { ok: true }, FS: { citizen: { faction: 4, session: 'mine', sessionExpiry: 5n }, who: 'me' } };
    const names = { orderScope: () => p.FS.who, browserKeyNow: () => ({ address: 'village', session: { address: 'mine' } }), herald: { me: async a => { p.asked.push(a); await p.meanwhile?.(); return p.me ?? { ok: true, citizen: { session: p.session } }; } }, now: () => 1000.7, SESSION_DAYS: 30 * 86_400, registeredKey: c => c?.session ?? null, FS: p.FS,
      tx: { submit: async x => { p.sent.push(x); return p.answer; }, track: async s => { assert.equal(s, 's'); return p.seen; } }, accountsFor: n => `accounts of ${n}`, ctx: () => null, fromBase58: s => s, wallet: { connected: () => 'the village\'s own key' } };
    p.name = new Function(...Object.keys(names), `${cut('async function nameOrderKey(from) {')}\nreturn nameOrderKey;`)(...Object.values(names)); return p;
  };
  const END = 1000 + 30 * 86_400 - 600, SENT = { name: 'SetSession', accounts: 'accounts of SetSession', fields: { session: 'mine', expiry: BigInt(END) }, signer: { wallet: 'the village\'s own key' } };
  // the same key again (the renewal), and in place of another device's
  for (const from of ['mine', 'theirs']) { const p = page(); p.session = from; p.FS.citizen.session = from; assert.deepEqual(await p.name(from), { ok: true, set: { key: 'mine', at: END } }); assert.deepEqual([p.asked, p.sent], [['village'], [SENT]]); assert.deepEqual(p.FS.citizen, { faction: 4, session: 'mine', sessionExpiry: BigInt(END) }, 'the page knows it at once'); }
  // another device was quicker, or this browser's key was replaced meanwhile
  for (const [from, there] of [['theirs', 'a third one'], ['theirs', 'mine'], ['mine', 'theirs'], ['mine', null]]) { const p = page(); p.session = there; assert.deepEqual(await p.name(from), { ok: false, code: 'SponsorActNotSession' }, `${from} ${there}`); assert.deepEqual(p.sent, []); assert.equal(p.FS.citizen.sessionExpiry, 5n); }
  const down = page(); down.me = { ok: false, code: 'HTTP503' }; assert.deepEqual(await down.name('mine'), { ok: false, code: 'Unavailable' }); assert.deepEqual(down.sent, []);
  const other = page(); other.meanwhile = () => { other.FS.who = 'somebody else'; }; assert.deepEqual(await other.name('mine'), { ok: false, code: 'ScopeChanged' }); assert.deepEqual(other.sent, []);
  // refused, or not confirmed: the page goes on with what it knew
  for (const [answer, seen] of [[{ ok: false, code: 'SponsorActDailyCount' }, null], [{ ok: true, signature: 's' }, { ok: false, code: 'RelayOutcomeUnknown' }]]) { const p = page(); Object.assign(p, { session: 'theirs', answer, seen }); p.FS.citizen.session = 'theirs'; const r = await p.name('theirs'); assert.deepEqual([r.ok, r.code], [false, (seen ?? answer).code]); assert.equal(p.sent.length, 1); assert.equal(p.FS.citizen.session, 'theirs'); }
});

test('a refusal because another key moves the village: the part about the device is told, and says it in its own words; without that part, in the page\'s', () => {
  const run = recovery => { const out = []; new Function('loadAgainTexts', 'FS', 'recovery', 'delegationOf', 'refusalNote', 'failureText', 'pm', 'setNotice', 'invalidate', `${cut('const failed = r => {', '\n};\n')}\nreturn failed;`)(() => {}, { guest: true }, recovery, () => null, () => null, null, null, n => { out.push(n); }, () => {})({ code: 'SponsorActNotSession' }); return out[0]; };
  let told = 0; assert.equal(run({ stale: () => { told++; return 'its words'; } }).text, 'its words'); assert.equal(told, 1); assert.deepEqual(run({}), { ok: false, code: 'SponsorActNotSession', guest: true, text: null });
});

test('a march of a village that another device moves is stopped before its card and before its send, with that reason; the part comes for whoever has no wallet here, once a real world is open', async () => {
  const run = (code, names, back) => new Function(...Object.keys(names), `${code}\nreturn ${back};`)(...Object.values(names)), out = { refused: [], notices: [], asked: 0, brought: 0 }, w = { elsewhere: null, unpaid: false };
  const shut = run(cut('function guestMarchShut() {'), { recovery: { elsewhere: () => w.elsewhere }, failed: r => out.refused.push(r), marchUnpaidNow: () => w.unpaid, askMarchPays: () => { out.asked++; }, setNotice: n => out.notices.push(n), guestMarchClosedText: () => 'closed', ordersPaid: true }, 'guestMarchShut');
  assert.equal(shut(), false); w.elsewhere = 'another key'; assert.equal(shut(), true); assert.deepEqual([out.refused, out.notices, out.asked], [[{ code: 'SponsorActNotSession' }], [], 0]);
  w.elsewhere = null; w.unpaid = true; assert.equal(shut(), true); assert.deepEqual([out.refused.length, out.notices.length, out.asked], [1, 1, 1]);
  assert.equal(run(cut('function guestMarchShut() {'), { recovery: {}, failed: () => assert.fail('its part is not here'), marchUnpaidNow: () => false, askMarchPays: null, setNotice: null, guestMarchClosedText: null, ordersPaid: true }, 'guestMarchShut')(), false);
  // (the send's own look at it: nothing in the way of local play, which has no devnet sender at all, nor of anybody with nothing out. A wallet's march that is out is asked about, by its own sender, and the press waits for the answer)
  const stops = async (key, dm, news = false) => { const told = []; return [await run(cut('async function marchBlocked('), { browserKeyNow: () => key, fxEmit: (k, a) => told.push(a.unknown ? `${k}, not known` : k), guestMarchHeld: () => told.push('held'), failed: r => told.push(r.code), guestMarch: null, ownMarchesTold: () => news, askHeldMarches: async (id, o) => { await new Promise(ok => setImmediate(ok)); told.push([id, o.told, o.sender === dm.sender]); } }, 'marchBlocked')(dm, { host: { id: '7' } }, {}), told]; }, sender = n => ({ sender: { held: () => Array(n) } });
  assert.deepEqual([await stops(null, null), await stops(null, sender(0)), await stops({}, sender(0))], [[false, []], [false, []], [false, []]]);
  assert.deepEqual([await stops(null, sender(1)), await stops({}, null), await stops({}, sender(1))], [[true, ['action:refused, not known', ['7', true, true]]], [true, ['action:refused', 'PagePart']], [true, ['action:refused, not known', 'held']]]);
  // (… and what became of an earlier one, told by this press: nor is that a refusal of anything)
  assert.deepEqual(await stops(null, sender(0), true), [true, ['action:refused, not known']]);
  for (const [devnetPlay, wallet, key, comes] of [[null, null, null, 0], [{}, null, null, 1], [{}, { address: 'W' }, null, 0], [{}, { address: 'V' }, { address: 'V' }, 1]]) {
    const FS = { wallet }, recovery = {}; let n = 0; run(cut('function wantRecovery() {', ' }\n'), { devnetPlay, FS, browserKeyNow: () => key, recovery, recoveryPage: 'page', loadRecovery: (p, draw) => { n++; assert.equal(p, 'page'); draw(); }, invalidate: x => assert.equal(x, 'panel') }, 'wantRecovery')(); assert.equal(n, comes); assert.equal(FS.recovery, comes ? recovery : undefined);
  }
  assert.match(CTL, /  updateHomeGrant\(\);\n  wantRecovery\(\);\n/, 'at every reading of the world');
});

// ------------------------------------------------------------------ the words
const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;
const BANNED_EN = /\bbell \d|\bsecret|beacon|\bsettle[ds]?\b|settlement|\bseed\b|site ticket|keeper|lamport/i;
// (RULES 12: no word of a wallet, a connection or a sign-up for a player who has none; nor of the machinery under it)
const OF_A_WALLET = /ウォレット|署名|チェーン|取引|リレー|ノード|devnet|\bSOL\b|セッション|接続|wallet|\bsign(s|ed|ature)?\b|\bchain\b|transaction|relay|\bnode\b|session|connect/i;
const both = f => { setLang('ja'); const ja = f(); setLang('en'); const en = f(); setLang('ja'); return { ja, en }; };
function plain(f, what) {
  const { ja, en } = both(f);
  assert.ok(typeof ja === 'string' && ja.length > 8 && typeof en === 'string' && en.length > 8, what);
  assert.match(ja, CJK, what); assert.doesNotMatch(en, CJK, `${what}: ${en}`); assert.doesNotMatch(en, BANNED_EN, `${what}: ${en}`);
  for (const x of [ja, en]) { assert.doesNotMatch(x, OF_A_WALLET, `${what}: ${x}`); assert.doesNotMatch(x, /undefined|null|NaN|\{\d\}/, `${what}: ${x}`); }
  return { ja, en };
}

test('every reason a march was not sent has plain words in both languages, without a word of a wallet', () => {
  const page = ['BadLocalMarchContext', 'LocalMarchNoAnswer', 'LocalActNoAnswer', 'LocalMarchChanged', 'LocalMarchHeld', 'LocalMarchIdentity', 'LocalMarchTooLarge', 'LocalMarchShape', 'LocalMarchFailed', 'LocalMarchRefused',
    'NoIndexedDB', 'NotSaved', 'AlreadySent', 'NoWallet', 'DevnetPlayOff', 'DevnetPlayResident', 'LocalMarchGate'];
  for (const code of [...SPONSORED_MARCH_NOT_SENT, ...page]) { const f = guestMarchText({ code }); assert.equal(typeof f, 'function', code); plain(f, code); }
  for (const programCode of [26, 31]) plain(guestMarchText({ code: 'LocalActRejected', programCode }), `program ${programCode}`);
  for (const [f, what] of [[guestMarchClosedText, 'closed'], [guestHeldText, 'held'], ...['landed', 'arrived', 'other', 'failed', 'never', 'past'].map(s => [guestLookText(s), s])]) plain(f, what);
  assert.equal(guestLookText('pending'), null);
  // the page's own checks keep the words they have
  for (const code of ['ArrivalBell', 'NotResident', 'NoPath', 'HostBusy', 'Cooldown', 'SealFailed', null]) assert.equal(guestMarchText({ code }), null, String(code));
});

/** The notice as the map's first toast shows it (hud/status.mjs). */
const toast = n => String(renderStatus(statusOf({ notice: n })));
test('what a march came to, told late: its end in plain words and where the army is; the headline "that did not work" only for an order that did not go through', () => {
  const FS = { holdings: [{ p: 2, q: 1, tile: 45 }] }, away = { p: 3, q: 1, tile: 9 }, home = { p: 2, q: 1, tile: 45 }, seen = new Set();
  const of = x => { const n = guestLookNotice({ name: 'n', host: '1', ...x }, FS); return { n, ...plain(n.text, JSON.stringify(x)) }; };
  const NO = /できませんでした|did not work/i;
  assert.match(toast(guestLookNotice({ state: 'never' }, FS)), NO, 'the headline this test looks for');
  for (const [i, name] of TRANSIT_OUTCOMES.entries()) for (const stands of [away, home, null]) {
    const { n, ja, en } = of({ state: 'arrived', outcome: i + 1, stands });
    assert.match(ja, /進軍は終わりました。結果：/, name); assert.doesNotMatch(ja, /記録が見つか|送れませ/); setLang('en'); assert.doesNotMatch(toast(n), NO); setLang('ja'); assert.doesNotMatch(toast(n), NO); assert.ok(toast(n).length > 20);
    assert.equal(n.ok === true, name === 'Stays', 'an army that holds its place is a success; any other end is told as what happened, and stays until it is put away');
    assert.equal(/いま、州 3,1 にいます/.test(ja), stands === away); assert.equal(/いま、村にいます/.test(ja), stands === home); assert.equal(/now in Province 3,1/.test(en), stands === away); assert.equal(/now at your village/.test(en), stands === home);
    if (!stands) { assert.ok(!seen.has(ja)); seen.add(ja); }
  }
  assert.match(of({ state: 'arrived', outcome: null, stands: away }).ja, /^この軍勢の進軍は終わりました。軍勢はいま、州 3,1 にいます。$/);
  // on its way, and at its arrival
  assert.match(of({ state: 'landed' }).ja, /進軍中です/); assert.doesNotMatch(of({ state: 'landed', late: true }).ja, /進軍中/); assert.equal(of({ state: 'landed', late: true }).n.ok, true);
  // nobody can say any more what became of it: not a refusal
  for (const [stands, ja] of [[away, /もう確かめられません。軍勢はいま、州 3,1 にいます。$/], [home, /村にいます。$/], [null, /いま見あたりません。$/], [undefined, /もう確かめられません。$/]]) {
    const x = of({ state: 'past', stands }); assert.match(x.ja, ja); assert.equal(statusOf({ notice: x.n }, { canRetry: true }).retry, false); assert.doesNotMatch(toast(x.n), NO); setLang('en'); assert.doesNotMatch(toast(x.n), NO); setLang('ja'); }
  for (const state of ['never', 'failed', 'other']) assert.match(toast(of({ state }).n), NO, state);
  assert.equal(guestLookNotice({ state: 'pending' }, FS), null);
});

test('the page takes what a look found: the order\'s own record is answered, the card of an army that is not where it was is put away, the notice is the one above', () => {
  const from = CTL.indexOf('function guestLookTold('), src = CTL.slice(from, CTL.indexOf('\n}\n', from) + 3); assert.ok(from > 0);
  const run = (x, compose = { host: { id: '7' }, sending: false }) => {
    const FS = { compose, orders: 'orders', holdings: [] }, told = [], answered = [];
    new Function('guestMarch', 'heldMarchAnswer', 'FS', 'orderAnswered', 'pendingDriver', 'setNotice', 'done', `${src}\nreturn guestLookTold;`)({ guestLookNotice, guestLookAnswer, guestLookGone }, (_o, name, a) => ({ record: name, ok: a === 'landed', extra: { code: a, sent: true } }), FS,
      (...a) => answered.push(a), { cancel: () => {} }, n => told.push(n), text => told.push({ ok: true, text }))([{ name: 'n', host: '7', ...x }]);
    assert.equal(told.length, 1); assert.equal(typeof told[0].text(), 'string'); return { FS, n: told[0], order: answered[0] };
  };
  for (const [x, ok, code, open] of [[{ state: 'landed' }, true, 'landed', false], [{ state: 'arrived', outcome: 1 }, true, 'landed', false], [{ state: 'arrived', outcome: 5, stands: null }, true, 'landed', false],
    [{ state: 'other' }, false, 'expired', false], [{ state: 'never' }, false, 'expired', true], [{ state: 'failed' }, false, 'failed', true], [{ state: 'past', stands: null }, false, 'Unconfirmed', false]]) {
    const r = run(x); assert.deepEqual([r.order[1], r.order[2].code, r.order[2].sent, r.FS.compose !== null], [ok, code, true, open], JSON.stringify(x));
  }
  assert.ok(run({ state: 'arrived', outcome: 1 }, { host: { id: '8' }, sending: false }).FS.compose, 'another army\'s card stays');
  assert.ok(run({ state: 'arrived', outcome: 1 }, { host: { id: '7' }, sending: true }).FS.compose, 'a card that is sending belongs to its send');
});

test('a march told as sent after its arrival turn is not told as one that will arrive', () => {
  const from = CTL.indexOf('const departedText = '), src = CTL.slice(from, CTL.indexOf(';\n', from) + 2); assert.ok(from > 0);
  const of = turn => new Function('L', 'fmtNum', 'nowBell', `${src}\nreturn departedText;`)((s, ...v) => s.reduce((a, b, i) => a + v[i - 1] + b), String, () => turn);
  assert.equal(of(20)(21, null, false), '封をして出発しました。ターン 21 に着きます'); assert.equal(of(21)(21, null, true), '封をして村へ向かいました。ターン 21 に着きます'); assert.match(of(20)(21, 20, false), /第20ターンから第21ターンになりました/);
  for (const [moved, home] of [[null, false], [null, true], [20, false]]) { const t = of(22)(21, moved, home); assert.match(t, /21/); assert.doesNotMatch(t, /着きます|なりました/); }
  assert.match(CTL, /r\.back \? setNotice\(guestMarch\.guestLookNotice\(r\.back, FS\)\) : done\(\(\) => departedText\(arrive, moved, home\)\)/);
});

test('the answer the page tells, from sendMarch\'s and the submit\'s own: every way a press can end', () => {
  const sent = { ok: false, step: 'sent', arriveBell: 14 }, base = { ok: false, step: 'onChain', signature: 'S', arriveBell: 14 };
  const say = r => (r.text ? r.text() : null);
  // landed; or landed although the answer was lost (the herald showed it meanwhile): both a success, the turn kept
  assert.deepEqual(guestMarchAnswer({ ok: true, step: 'onChain', signature: 'S' }), { ok: true, step: 'onChain', signature: 'S' });
  assert.deepEqual(guestMarchAnswer({ ...sent, code: 'network' }, { held: 'mine', landed: 'landed' }), { ok: true, step: 'onChain', arriveBell: 14, code: 'network' });
  // perhaps sent: held by this page's name for it — no refusal, no "again"
  const lost = guestMarchAnswer({ ...sent, code: 'network' }, { held: 'mine' });
  assert.deepEqual([lost.ok, lost.code, lost.signature, say(lost)], [false, 'LocalActUnconfirmed', 'mine', guestHeldText()]);
  // (another order took the army meanwhile: this one never can be, so nothing is held)
  const other = guestMarchAnswer({ ...sent, code: 'network' }, { held: 'mine', landed: 'other' });
  assert.deepEqual([other.code, other.signature, say(other)], ['LocalMarchHeld', undefined, guestLookText('other')()]);
  // sent and followed: refused by the chain, or not answered in time
  assert.deepEqual(['TransactionFailed', 'Unconfirmed'].map(code => { const r = guestMarchAnswer({ ...base, code }); return [r.code, r.signature, say(r)]; }),
    [['TransactionFailed', 'S', guestLookText('failed')()], ['Unconfirmed', 'S', guestHeldText()]]);
  // refused before the send: the reason with what the submit said beside its code
  assert.equal(say(guestMarchAnswer({ ...sent, code: 'SponsorMarchOff' }, { code: 'SponsorMarchOff' })), guestMarchClosedText()); assert.ok(GUEST_MARCH_CLOSED.includes('SponsorMarchOff'));
  // the operator pays nothing at all: said as that — no word that the other orders still go —, and the page asks the switch again
  const none = plain(guestMarchAnswer({ ...sent, code: 'SponsorActOff' }, { code: 'SponsorActOff' }).text, 'SponsorActOff'); assert.ok(GUEST_MARCH_CLOSED.includes('SponsorActOff'));
  assert.match(none.ja, /命令の手数料を払っていません/); assert.match(none.en, /not paying/); assert.doesNotMatch(`${none.ja}${none.en}`, /いまもできます|work now/); assert.match(guestMarchClosedText(), /いまもできます/);
  assert.equal(guestMarchClosedText(true), none.ja);
  const rejected = guestMarchAnswer({ ...sent, code: 'LocalActRejected' }, { programCode: 26 }); assert.equal(rejected.programCode, 26); assert.match(say(rejected), /決着/);
  assert.equal(guestMarchAnswer({ ...sent, code: 'SponsorMarchDailyCount' }, { retryAt: 1796655600 }).retryAt, 1796655600);
  // the page's own checks: their words are the page's (no text here)
  assert.equal(guestMarchAnswer({ ok: false, step: 'check', code: 'ArrivalBell' }).text, null);
});

test('a limit says when marches can be sent again, in the reader\'s own time — the gateway may refuse before the day\'s limit is reached, so never "today"; without a time it names none', () => {
  const now = new Date(); now.setHours(12, 0, 0, 0); const was = Date.now; Date.now = () => now.getTime();
  try {
    const soon = now.getTime() / 1000 + 25 * 60, day = now.getTime() / 1000 + 12 * 3600;   // (12:25 today, and 0:00 of tomorrow on the reader's clock)
    for (const code of ['SponsorMarchDailyCount', 'SponsorActDailyCount', 'SponsorActDailySol', 'SponsorMarchWalletLimit', 'SponsorActWalletLimit', 'SponsorActIpLimit']) {
      const t = plain(guestMarchText({ code, retryAt: soon }), code), d = plain(guestMarchText({ code, retryAt: day }), code), n = plain(guestMarchText({ code }), code);
      assert.match(t.ja, /12:25 を過ぎたら、もう一度押してください。$/); assert.match(t.en, /Try again after 12:25\sPM\.$/); assert.match(d.ja, /月\d+日 0:00 を過ぎたら/); assert.match(d.en, /after \w+ \d+, 12:00\sAM\.$/);
      for (const x of [t.ja, t.en, d.ja, d.en, n.ja, n.en]) assert.doesNotMatch(x, /今日|本日|午前0時|today|midnight/i, x);
      assert.doesNotMatch(n.ja, /もう一度押/); assert.doesNotMatch(n.en, /again/i);
    }
  } finally { Date.now = was; }
});

// ------------------------------------------------------------------ the order card
const CARD_SEASON = { programVersion: 3, layoutVersion: 2, endBell: 96, bellSecs: 600, dormantAfterSecs: 86400, releaseAfterSecs: 172800, minLead: 2, maxLead: 72, minRevealPriorityMilli: 1000, revealCuLimit: 200000, revealLoadedLimit: 64000, marchFee: 0n, sealBond: 0n };
const armyOf = seq => ({ id: hostId({ p: 2, q: 0, site: 2, gen: 0, seq }), unit: 0, state: 1, tile: 20, troops: 500000, staminaValue: 120, staminaBell: 10, readyBell: 10, pendOp: 0, fromBell: 10 });
const homeOf = transit => ({ p: 2, q: 0, site: 2, gen: 0, tile: 20, faction: 0, state: 2, order: 1, tier: 0, flags: 0, production: baseProduction(0), upkeep: Array(8).fill(0n), stores: [], reserve: Array(8).fill(0), queue: [], transit, explore: { state: 0 }, lastOwnerAction: 1000n, finalTs: 1n, shieldUntil: 0n });
function cardOf(over = {}, now = {}, compose = {}) {
  const entry = armyOf(1), home = homeOf([{ state: 0 }, ...(now.away ? [{ state: 1, hostId: entry.id, arriveBell: 12 }] : [])]);
  const FS = { mode: 'play', season: CARD_SEASON, citizen: { faction: 0 }, holdings: [home], nowBell: 10, chain: { now: () => 1000 }, land: { stage: 'final' }, inFlight: 0, provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext: 10, entries: [entry], ticketCohorts: [] } }]]),
    devnetPlay: { relay: ORIGIN, seasonId: '4' }, marchWaitOn: true, localPlay: null, ...over };
  FS.compose = { holding: home, host: { ...entry, troops: 500, ...now.host }, origin: { p: 2, q: 0 }, stance: 1, retreat: 'never', ratio: null, tip: String(tipOptions(CARD_SEASON)[0].lamports), quick: [], dest: { p: 4, q: -1, tile: 60 }, route: { hexes: 13, dirs: [0], provinces: [{ p: 2, q: 0 }, { p: 4, q: -1 }], secs: 1800 }, earliest: 12, arriveBell: 12, ...compose };
  return String(marchCard(FS));
}
test('a card that cannot be sent says why beside its grey button; one whose press waits says that; one that can be sent says that it cannot be taken back, where to, and when', () => {
  const rule = c => /<p class="order-irrev order-devnet-rule">[\s\S]*?<span>([^<]*)<\/span>/.exec(c)?.[1], grey = c => /data-act="march-send-wait" disabled/.test(c), tip = String(tipOptions(CARD_SEASON)[0].lamports);
  for (const l of ['ja', 'en']) {
    setLang(l);
    const says = (...x) => { const c = guestOrderCard(cardOf(...x), { tip, busy: x[2]?.sending === true }); return [grey(c), rule(c)]; };
    const to = /<strong class="os-dest">([^<]*)</.exec(cardOf())[1], order = l === 'ja' ? `${to}へ、ターン 12 に到着。` : ` To ${to}, arriving on turn 12.`;
    const goes = `${l === 'ja' ? '送った命令は取り消せません。' : 'Once sent, an order cannot be taken back.'}${order}`;
    assert.deepEqual(says(), [false, goes]);
    // an army that has just left, and one that rests
    assert.deepEqual(says({}, { away: true }), [true, failureText({ code: 'HostInTransit' })]);
    assert.deepEqual(says({}, { host: { readyBell: 40 } }), [true, failureText({ code: 'Cooldown' })]);
    // the turn before it is not finished: a press waits, and while it does the card says what it waits for
    const lag = { provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext: 8, entries: [], ticketCohorts: [] } }]]) };
    assert.deepEqual(says(lag), [false, `${l === 'ja' ? '押すと、州のターンの決着を待ってから1回だけ送ります。送った命令は取り消せません。' : 'A press waits for the province to finish its turn, then sends the order once. Once sent, it cannot be taken back.'}${order}`]);
    assert.deepEqual(says(lag, {}, { pending: { untilBell: 12 } }), [true, `${l === 'ja' ? '州のターンの決着を待っています。整いしだい、1回だけ送ります。' : 'Waiting for the province to finish its turn. The order is then sent once.'}${order}`]); assert.deepEqual(says({}, {}, { sending: true }), [true, goes]); assert.deepEqual(says(lag, {}, { sending: true, step: 'saved' }), [true, goes]);
    // (a world that has run for a week: the whole number of the turn)
    const old = says({ season: { ...CARD_SEASON, endBell: 0xffffffff }, nowBell: 1100, chain: { now: () => 1100 * 600 }, provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext: 1100, entries: [], ticketCohorts: [] } }]]) }, {}, { earliest: 1104, arriveBell: 1104 });
    assert.ok(old[1].endsWith(l === 'ja' ? `${to}へ、ターン 1,104 に到着。` : ` To ${to}, arriving on turn 1,104.`), old[1]);
    // the steps of a send that failed stay on the card: the grey button has its reason all the same
    assert.deepEqual(says({}, { host: { readyBell: 40 } }, { step: 'saved' }), [true, failureText({ code: 'Cooldown' })]);
    // the way there is still looked for (the card's own list has "no way there" already), and there is none
    assert.deepEqual(says({}, {}, { route: null, arriveBell: null }), [true, l === 'ja' ? '道のりを探しています…' : 'Finding the route…']);
    assert.deepEqual(says({}, {}, { route: null, arriveBell: null, routeError: 'NoPath' }), [true, failureText({ code: 'NoPath' })]);
    assert.equal(rule(guestOrderCard(cardOf({}, { away: true }), { tip, left: true })), l === 'ja' ? '命令を送っています。もう取り消せません。このカードを閉じても、軍勢は出発します。' : 'The order is being sent. It can no longer be taken back. The host leaves even if you close this card.');
  }
  setLang('ja');
});

test('beside the button: where the army goes, on which turn it arrives, and the odds where the defenders are known', () => {
  const rule = c => /<p class="order-irrev order-devnet-rule">[\s\S]*?<span>([^<]*)<\/span>/.exec(c)?.[1], tip = String(tipOptions(CARD_SEASON)[0].lamports);
  // (the card's own markup, with another place, turn and defenders put in: the name of a keep has an apostrophe in English)
  const odds = (w, id = 'weak') => c => c.replace('</div>\n    <footer', `<div class="mc-odds mc-odds-${id}">\n      <p class="mc-odds-head"><strong>${w}</strong><span class="muted">x 1</span></p></div></div>\n    <footer`);
  const put = c => c.replace(/(<strong class="os-dest">)[^<]*/, '$1Dunmar&#39;s keep').replace(/(<strong class="os-dest">[\s\S]*?<span class="os-part">[\s\S]*?<\/svg>[^<\d]*)12/, '$11,034');
  for (const [l, word, want] of [['ja', 'やや不利', '送った命令は取り消せません。Dunmar&#39;s keepへ、ターン 1,034 に到着（見込み：やや不利）。'], ['en', 'Slightly behind', 'Once sent, an order cannot be taken back. To Dunmar&#39;s keep, arriving on turn 1,034 (outlook: Slightly behind).']]) {
    setLang(l); const c = put(cardOf()); assert.match(c, /1,034/);
    assert.equal(rule(guestOrderCard(odds(word)(c), { tip })), want); 
    // (nobody there — the player's own village is such a place — is no odds of a fight: not said)
    const bare = want.replace(/（見込み：[^）]*）| \(outlook: [^)]*\)/, ''); assert.equal(rule(guestOrderCard(c, { tip })), bare); assert.equal(rule(guestOrderCard(odds('守り手なし', 'free')(c), { tip })), bare);
  }
  setLang('ja');
});

const TIPS = m => [...m.matchAll(/<input type="radio" name="tip" data-bind="tip" value="(\d+)"([^>]*)>/g)].map(x => [x[1], /disabled/.test(x[2]), /checked/.test(x[2])]);

test('a castle has the order card\'s name in the list of marches, in the list of armies and in the word that a result is there; and that list tells this player nothing of a wallet', () => {
  const { id } = armyOf(1), dest = { p: 4, q: -1, tile: 60 };   // (the second army is at home: the list of armies names those on the road only beside such a one)
  const plain = pack({ version: 1, hostId: BigInt(id), arriveBell: 12, destP: dest.p, destQ: dest.q, destTile: dest.tile, stance: 1, retreatBps: 0, pathLen: 1, path: encodePath([0]).path }), b64 = b => Buffer.from(b).toString('base64');
  const entry = { v: 1, host: String(id), transitSlot: 0, arriveBell: 12, plain_b64: b64(plain), salt_b64: b64(new Uint8Array(32)), state: 'landed', attempts: [{ route: 'self' }] };
  const conquest = keep => ({ keeps: new Map([['4,-1', { p: 4, q: -1, tile: 60, holder: 2, troops: 300, ...keep }]]) }), hills = { terrainOf: () => ({ names: ['Hills'], terrain: Array(61).fill(0), sites: [] }) };
  const page = over => ({ mode: 'play', citizen: { faction: 0 }, holdings: [homeOf([])], provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext: 11, entries: [armyOf(2)], ticketCohorts: [] } }]]), season: CARD_SEASON, nowBell: 11, chain: { now: () => 1000 }, ...hills, conquest: conquest(), guest: true,
    marches: [{ entry, transit: { state: 1, hostId: String(id), arriveBell: 12 }, facts: { nowBell: 11, settleReady: true }, dest }], ...over });
  const read = h => String(h).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  for (const l of ['ja', 'en']) {
    setLang(l);
    for (const [keep, name] of [[{}, l === 'ja' ? 'シンダーの砦' : "Cinder's keep"], [{ holder: 0 }, l === 'ja' ? 'あなたの国の砦' : "Your nation's keep"], [{ tile: 7 }, l === 'ja' ? '丘' : 'Hills']]) {
      const FS = page({ conquest: conquest(keep) }), to = l === 'ja' ? `${name}へ` : `To ${name}`;
      assert.equal(/<strong class="os-dest">([^<]*)</.exec(cardOf({ conquest: FS.conquest, ...hills }))[1].replace(/&#39;/g, "'"), name, 'the order card');
      const list = read(marchList(FS)).replace(/&#39;/g, "'");
      assert.ok(list.includes(` ${to} `), list); assert.doesNotMatch(list, OF_A_WALLET, OF_A_WALLET.exec(list)?.[0]);
      assert.match(list, l === 'ja' ? /到着のターンが始まると、この端末が封を開けます。/ : /When the arrival turn begins, this device opens the seal\./);
      const armies = read(hostList(FS)).replace(/&#39;/g, "'"); assert.ok(armies.includes(l === 'ja' ? `${name}への進軍` : name), armies); const due = attentionItems(FS).find(x => x.kind === 'settle').text; assert.ok(due.toLowerCase().includes(name.toLowerCase()), due);   // (within an English sentence: "your nation's keep", "hills")
    }
    // a player with a wallet is told that it is not needed, as before
    assert.match(read(marchList(page({ guest: false }))), l === 'ja' ? /ウォレットの操作は要りません/ : /your wallet is not needed/);
  }
  setLang('ja');
  // under the fog a castle nobody has seen is its ground; one that was seen has its last known holder's name, also when it fell to another nation out of sight
  const kept = new Map(), fog = createFogger({ storage: { get: k => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); return true; } } }); let rev = 0;
  const look = level => fog({ active: true, survey: { rev: ++rev, showAll: false, levelOf: (p, q, t) => (p === 4 && q === -1 && t === 60 ? level : 0), province: () => ({ kind: 'none' }) }, overviews: new Map(), wide: null, viewer: 0, ...hills, memKey: 'w' });
  try {
    look(0); assert.match(read(marchList(page())), / 丘へ /); look(3); assert.match(read(marchList(page())), / シンダーの砦へ /);
    look(2); assert.match(read(marchList(page({ conquest: conquest({ holder: 3 }) }))), / シンダーの砦へ /, 'not given away');
  } finally { resetFogNow(); }
  // the demo page's flag castles keep the names they have there, whatever a castle's record says
  const demo = page({ sample: { demo: {}, territory: { mode: 'arrival-control' }, goal: { kind: 'flag-castles', castles: [{ p: 4, q: -1, tile: 60, nation: 3 }] } } });
  assert.deepEqual([keepName(demo, 4, -1, 60), tileName(demo, 4, -1, 60)], [null, 'ダンマールの城']);
});

test('the order card as this player reads it: no word of a wallet, only the tip the operator pays; everything else as it is', () => {
  const [std, ...more] = tipOptions(CARD_SEASON).map(o => String(o.lamports));
  for (const l of ['ja', 'en']) {
    setLang(l);
    const before = cardOf(), after = guestOrderCard(before, { tip: std });
    assert.match(before, l === 'ja' ? /ウォレット/ : /wallet/i, 'the card is written for every devnet page');
    const shown = after.replace(/<[^>]*>/g, ' ');   // (what is read, not the markup)
    assert.doesNotMatch(shown, OF_A_WALLET, OF_A_WALLET.exec(shown)?.[0]);
    assert.deepEqual(TIPS(after), [[std, false, true], ...more.map(v => [v, true, false])], 'the operator pays the Standard tip only');
    // (the three changes and nothing more: the same card once they are taken out; the third: the long rule stands at the end of
    //  the order, not over the keys: there it left 4 to 18 px of a phone's card for the order itself)
    const long = /<p class="order-irrev order-local-rule">[\s\S]*?<\/p>/, bare = m => m.replace(/(order-devnet-rule">[\s\S]*?<span>)[^<]*</, '$1<').replace(/ disabled/g, '').replace(long, '');
    assert.equal(bare(after), bare(before)); assert.equal(long.exec(after)[0], long.exec(before)[0]);
    const foot = m => m.slice(m.indexOf('<footer class="order-foot">')); assert.match(foot(before), long); assert.doesNotMatch(foot(after), long);
    assert.ok(after.includes(`${long.exec(after)[0]}</div>`) && after.indexOf('order-local-rule') > after.indexOf('data-fold="o-more"'), 'the last line of the order itself');
    assert.equal(guestOrderCard('<p>x</p>', { tip: std }), '<p>x</p>');
    // (once the order is signed: no "cancel" that cannot cancel; the card says so and can still be closed)
    const close = c => /<button type="button" class="btn quiet" data-act="compose-close">([^<]*)<\/button>/.exec(c)?.[1], gone = guestOrderCard(before, { tip: std, left: true });
    assert.deepEqual([close(after), close(gone)], l === 'ja' ? ['やめる', '閉じる'] : ['Cancel', 'Close']); assert.match(gone, l === 'ja' ? /命令を送っています。もう取り消せません。/ : /The order is being sent\. It can no longer be taken back\./); assert.doesNotMatch(gone.replace(/<[^>]*>/g, ' '), OF_A_WALLET);
  }
  setLang('ja');
});
