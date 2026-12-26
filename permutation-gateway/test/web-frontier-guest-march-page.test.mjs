// launch-lane3 (2026-12-25): THE PAGE's march of a player who started with the browser key — the REAL controller
// (controller.mjs startPlay, ACTIONS, refresh) from the press on the order card to what the player is told: a world that
// does not pay marches yet, a march that lands, one whose answer is lost (told, held, found again — also after the tab
// was closed), a day's limit, a world that stopped paying. The gateway and the herald are scripts (the real gateway's side
// of the same march is web-frontier-guest-march.test.mjs).
// KEY-FREE: the browser's store, its "keys" and its cryptography are stand-ins made here (a key is a label, a signature
// is a counter); nothing is generated or signed, and the only network is a `fetch` of this file. The march's time-lock
// seal is made for real: it takes the public randomness key only.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { encode } from '../client/src/base58.mjs';
import * as C from '../../permutation-server/web/frontier/controller.mjs';
import * as io from '../../permutation-server/web/frontier/fchainio.mjs';
import { DEVNET_BOOK_DB } from '../../permutation-server/web/frontier/fdevnetbook.mjs';
import { FS } from '../../permutation-server/web/frontier/fstate.mjs';
import { QUICKNET } from '../../permutation-server/web/frontier/abi.mjs';
import { seasonClock } from '../../permutation-server/web/frontier/clock.mjs';
import { BROWSER_KEY_NAME, BROWSER_KEY_DB, BROWSER_KEY_SCHEMA, browserKeyScope } from '../../permutation-server/web/frontier/fbrowserkey.mjs';
import { DEVNET_ACT_CONTEXT_PATH, DEVNET_ACT_INFO_SCHEMA, DEVNET_ACT_NAMES } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import { devnetMarchLane } from '../../permutation-server/web/frontier/flocalplay-march.mjs';
import { DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, DEVNET_SPONSORED_MARCH_PATH } from '../../permutation-server/web/frontier/fsponsored-act.mjs';
import { SPONSORED_MARCH_PARTS, guestMarchClosedText } from '../../permutation-server/web/frontier/fguest-act.mjs';
import { loadAgainTexts } from '../../permutation-server/web/frontier/fagain-load.mjs';
import { guestHeldText, guestLookText, guestMarchText, use } from '../../permutation-server/web/frontier/fguest-march.mjs';
import { render as marchCard } from '../../permutation-server/web/frontier/hud/marchcard.mjs';
import * as status from '../../permutation-server/web/frontier/hud/status.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

use(SPONSORED_MARCH_PARTS);   // (for this file's own calls; the page hands them over itself)

const ORIGIN = 'https://world.example', PROGRAM = encode(new Uint8Array(32).fill(0x61)), HASH = 'c3'.repeat(32), SEASON_ID = '4';
const PAYER = encode(new Uint8Array(32).fill(0x55)), BLOCKHASH = encode(new Uint8Array(32).fill(0x66));
const LANE = devnetMarchLane(SEASON_ID);
const bytes = hex => Uint8Array.from(hex.match(/../g).map(x => parseInt(x, 16)));
const label = n => ({ privateKey: { type: 'private', extractable: false, algorithm: { name: 'Ed25519' }, usages: ['sign'] }, publicKey: { type: 'public', bytes: new Uint8Array(32).fill(n) }, address: encode(new Uint8Array(32).fill(n)) });
const OWN = label(0x77), PLAY = label(0x78);

// ---------------------------------------------------------------- stand-ins for the browser
/** IndexedDB, as far as flocalplay-keystore.mjs openKeyStore uses it, over a Map that outlives the "tab". */
function memoryDb(kept) {
  const later = (r, f) => queueMicrotask(() => { try { r.result = f(); r.onsuccess?.(); } catch (e) { r.error = e; r.onerror?.(); } });
  return { open(name) {
    const r = {}, stores = kept.get(name) ?? (kept.set(name, new Map()), kept.get(name));
    const db = { objectStoreNames: { contains: s => stores.has(s) }, createObjectStore: s => { stores.set(s, new Map()); }, close() {},
      transaction: s => { const tx = {}, req = f => { const q = {}; later(q, f); queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => tx.oncomplete?.()))); return q; };
        tx.objectStore = () => ({ get: k => req(() => stores.get(s).get(k)), put: (v, k) => req(() => { stores.get(s).set(k, v); }), delete: k => req(() => { stores.get(s).delete(k); }) }); return tx; } };
    r.result = db; queueMicrotask(() => { r.onupgradeneeded?.(); r.onsuccess?.(); });
    return r;
  } };
}
let signed = 0;
const subtle = {
  exportKey: async (_f, k) => k.bytes.slice().buffer,
  sign: async () => new Uint8Array(64).fill(++signed).buffer,
  generateKey: async (a, extractable, usages) => ({ type: 'secret', extractable, algorithm: { name: a.name }, usages }),   // (the march book's own key: a label; `encrypt` below keeps the bytes as they are)
  encrypt: async (_a, _k, b) => Uint8Array.from(b).buffer, decrypt: async (_a, _k, b) => Uint8Array.from(b).buffer,
};

// ---------------------------------------------------------------- the world
const TURN = 10, GENESIS = 1_796_000_000 - TURN * 600 - 300;
const clock = { t: (GENESIS + TURN * 600 + 300) * 1000 };
const SEASON = { programVersion: 3, layoutVersion: 2, endBell: 9999, bellSecs: 600, dormantAfterSecs: 86_400, releaseAfterSecs: 172_800, minLead: 2, maxLead: 72, minRevealPriorityMilli: 1000, revealCuLimit: 200_000, revealLoadedLimit: 64_000,
  marchFee: 0n, sealBond: 0n, genesisTs: BigInt(GENESIS), drandGenesis: BigInt(QUICKNET.genesis), drandPeriod: QUICKNET.period, seedMargin: 30, rulesetHash: bytes(HASH), conquestParams: { keepBells: 72 } };
const VILLAGE = { p: 2, q: 0, site: 2, gen: 0 }, [HOST, OTHER, THIRD] = [1, 2, 3].map(seq => hostId({ ...VILLAGE, seq }));
const village = transit => ({ ...VILLAGE, tile: 20, faction: 0, state: 2, order: 1, tier: 0, flags: 0, production: baseProduction(0), upkeep: Array(8).fill(0n), stores: [], reserve: Array(8).fill(0), queue: [],
  transit, explore: { state: 0 }, lastOwnerAction: 1000n, finalTs: 1n, shieldUntil: 0n });
const army = id => ({ id, unit: 0, state: 1, tile: 20, troops: 500_000, staminaValue: 120, staminaBell: TURN, readyBell: TURN, pendOp: 0, fromBell: TURN });
// (a founded village: Citizen flag bit 2 = the first village is final, no open ticket — fland.mjs landState)
const CITIZEN = { faction: 0, wallet: new Uint8Array(32).fill(0x77), ticketEscrow: 0n, holding: [VILLAGE], ticketBell: 0xffffffff, ticketNext: 0, ticketSites: [], flags: 4, slots: 1 };
// (this world stands still in its turn TURN. `chain.transits = []` empties the herald's list for the next test; it brings no army home: on the chain a march's record is freed only when its arrival turn is over
//  (contract §5.11), and only then can the same army leave again, for a later turn. The same army for the same arrival turn is the march it has sent already, and the page refuses it as that (marchbook.mjs addSealed).
//  So from "refused before the send" on it is THIRD that is sent, an army that has not left yet. One army's whole course, sent, lost, found, home and sent again: web-frontier-guest-march.test.mjs)
const chain = { transits: [], slot: 1_000, bell: TURN };
const NO = { ok: false, code: 'NotFound' };
const herald = new Proxy({
  pin() {},
  me: async () => ({ ok: true, citizen: CITIZEN, slots: [],
    holdings: [village([0, 1].map(slot => { const t = chain.transits.find(x => x.transitSlot === slot); return { state: t?.state ?? 0, hostId: BigInt(t?.host ?? 0), arriveBell: t?.arriveBell ?? 0, departBell: t?.departBell ?? 0, sealRoot: bytes(t?.sealRoot ?? '00'.repeat(32)), flags: 0 }; }))],
    record: { v: 1, latestSlot: chain.slot, transits: chain.transits } }),
  province: async (p, q) => (p === 2 && q === 0 ? { ok: true, seq: '1', slot: String(chain.slot), bell: chain.bell, province: { p, q, gen: 0, resolvedNext: chain.bell, entries: [army(HOST), army(OTHER), army(THIRD)], ticketCohorts: [] } } : NO),
}, { get: (t, k) => t[k] ?? (k === 'then' ? undefined : async () => NO) });

/** The gateway: its info, and its march. `pays` the switch; `march` what it does with a POST (null: it takes it). */
const gate = { pays: true, march: null, height: 1_000, info: 0, marches: [], status: new Map() };
const sha = (...b) => createHash('sha256').update(Buffer.concat(b.map(x => Buffer.from(x)))).digest();
const refusal = (statusCode, body) => ({ status: statusCode, body });
function answer(path, body) {
  if (path === DEVNET_ACT_CONTEXT_PATH && body.schema === DEVNET_ACT_INFO_SCHEMA) {
    gate.info++;
    return { schema: DEVNET_ACT_INFO_SCHEMA, cluster: 'devnet', program: PROGRAM, season: io.pinned().addresses.season, season_id: SEASON_ID, ruleset_hash: HASH, commands: DEVNET_ACT_NAMES,
      join: { sponsored: true }, first_village: { sponsored: true }, actions: { sponsored: true, commands: ['Harvest', 'Build', 'Train', 'Muster'] }, feeds: { prize: false },
      ...(gate.pays === null ? {} : { marches: { sponsored: gate.pays, commands: gate.pays ? ['Depart', 'ExpeditionDepart'] : [] } }) };
  }
  if (path === LANE.context && body.schema === DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA) return { wallet: body.wallet, blockhash: { hash: BLOCKHASH, last_valid_block_height: String(gate.height + 150), context_slot: chain.slot }, fee_payer: PAYER };
  if (path === LANE.status) return { signature: body.signature, status: gate.status.get(body.signature) ?? 'pending' };
  if (path !== DEVNET_SPONSORED_MARCH_PATH) return refusal(404, { ok: false, code: 'NotFound' });
  const ct = sha(Buffer.from(body.fields.seal, 'hex')), root = sha(Buffer.from(body.fields.commit, 'hex'), ct).toString('hex');
  gate.marches.push({ body, root, signature: encode(new Uint8Array(64).fill(100 + gate.marches.length)) });
  const m = gate.marches.at(-1), took = { status: 'submitted', signature: m.signature, name: 'Depart', ct_hash: ct.toString('hex'), seal_root: root };
  return gate.march ? gate.march(m, took) : took;
}
/** The army of the last march set out: the herald shows it on its way. */
const sets = (m, sealRoot = m.root) => { chain.slot += 10; chain.transits = [{ holding: [2, 0, 2], transitSlot: 0, state: 1, host: m.body.fields.host_id, departBell: TURN, arriveBell: m.body.fields.arrive_bell, sealRoot, tip: m.body.fields.tip }]; };

const kept = new Map(), saved = {}, was = {};
const turnOf = () => new Promise(r => setImmediate(r));
const settled = async () => { for (let i = 0; i < 40; i++) await turnOf(); };
const said = () => (typeof FS.notice?.text === 'function' ? FS.notice.text() : FS.notice?.text ?? null);
const toast = () => String(status.renderStatus(status.statusOf(FS, { canRetry: !!FS.lastAct }))).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '\n');
/** The march book as the browser's store holds it now (a new tab would read just this). */
const keptBook = () => [...(kept.get(DEVNET_BOOK_DB)?.values() ?? [])].flatMap(s => [...s.values()]).filter(v => v?.data).flatMap(v => JSON.parse(new TextDecoder().decode(v.data))).flatMap(([, v]) => { const x = JSON.parse(v); return Array.isArray(x) ? x : x.entries ?? []; });

/** The player's order card for `host`, whole: a place in the next province with its way, arriving in turn `arrive`, the Standard tip. */
function plan(host = HOST, arrive = TURN + 3) {
  const c = C.ACTIONS.compose({ host: String(host), stay: 'map' });
  if (!c) return null;
  Object.assign(c, { dest: { p: 2, q: -1, tile: 60 }, route: { hexes: 13, dirs: [0], provinces: [{ p: 2, q: 0 }, { p: 2, q: -1 }], secs: 1_200 }, earliest: arrive, arriveBell: arrive });
  return c;
}
async function press() { C.ACTIONS['march-send-wait'](); for (let i = 0; i < 400 && (FS.compose?.sending || (FS.inFlight ?? 0) > 0); i++) await new Promise(r => setTimeout(r, 5)); await settled(); }

before(async () => {
  for (const k of ['window', 'location', 'localStorage', 'indexedDB', 'crypto', 'fetch', 'document']) was[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  const local = new Map([['ps-wallet', BROWSER_KEY_NAME]]);   // (the key this page was used with last: ../wallet.mjs)
  set('window', new EventTarget()); set('location', { origin: ORIGIN, hostname: 'world.example', href: `${ORIGIN}/frontier/`, search: '', protocol: 'https:' });
  set('localStorage', { getItem: k => local.get(k) ?? null, setItem: (k, v) => { local.set(k, String(v)); }, removeItem: k => { local.delete(k); } });
  set('indexedDB', memoryDb(kept));
  const real = globalThis.crypto; set('crypto', { subtle: { ...subtle, digest: (...a) => real.subtle.digest(...a) }, getRandomValues: a => real.getRandomValues(a), randomUUID: () => real.randomUUID() });
  set('fetch', async (url, init) => {
    const u = new URL(String(url), ORIGIN); assert.equal(u.origin, ORIGIN, 'the world\'s own address only');
    await turnOf();   // (an answer from a network never comes within the same task)
    if (String(init?.method ?? 'GET').toUpperCase() !== 'POST') return new Response('{"ok":false,"code":"NotFound"}', { status: 404, headers: { 'content-type': 'application/json' } });
    let v; try { v = await answer(u.pathname, JSON.parse(init.body)); } catch (e) { throw new TypeError(`fetch failed: ${e.message}`); }
    if (!v?.body || !Number.isInteger(v.status)) v = { status: 200, body: v };
    return new Response(JSON.stringify(v.body), { status: v.status, headers: { 'content-type': 'application/json' } });
  });
  was.now = Date.now; Date.now = () => clock.t;
  Object.assign(saved, FS); setLang('ja');
  const pin = io.setPin({ programId: PROGRAM, cluster: 'devnet', seasonId: Number(SEASON_ID) }); io.setRelay(`${ORIGIN}/gw`);
  // the key this browser kept for this world, as fbrowserkey.mjs writes it
  kept.set(BROWSER_KEY_DB, new Map([['wallets', new Map([[browserKeyScope({ origin: ORIGIN, programId: PROGRAM, seasonAddress: pin.addresses.season }), { schema: BROWSER_KEY_SCHEMA, cluster: 'devnet', devnet_only: true, own: OWN, play: PLAY }]])], ['secrets', new Map()]]));
  Object.assign(FS, { mode: 'play', pin, record: { cluster: 'devnet', programId: PROGRAM, season: Number(SEASON_ID), seasonAddress: pin.addresses.season, rings: [0, 1, 2, 3, 4].map(d => ({ d, seed: 'ab'.repeat(32) })) }, season: SEASON, clock: seasonClock(SEASON),
    chain: { now: () => clock.t / 1000, accelerated: false, behind: () => 0 }, beacon: { ok: true, publicKey: QUICKNET.publicKey }, kernel: { call: () => ({ ok: false }) }, land: { stage: 'final' }, provinces: new Map(), overviews: new Map(), marches: [], book: [], orders: [], compose: null, notice: null, inFlight: 0,
    conquest: { status: 'ready', keeps: new Map(), history: new Map(), standings: null, final: null, events: [] } });
  C.useHerald(herald);
  await start(C); await loadAgainTexts();   // (asked for by the start itself, which does not wait for it)
});
/** The page starts (startPlay); its poll timers are not part of this test: `later` below is the poll. */
async function start(page) {
  const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => (ms >= 1_000 ? 0 : real(f, ms, ...a));
  try { await page.startPlay({ herald, cfg: { dev: false, herald: ORIGIN } }); } finally { globalThis.setTimeout = real; }
  await settled();
}
after(() => { Date.now = was.now; delete was.now; for (const [k, d] of Object.entries(was)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } for (const k of Object.keys(FS)) if (!(k in saved)) delete FS[k]; Object.assign(FS, saved); });
beforeEach(() => { FS.compose = null; FS.notice = null; });

test('the page started with the kept browser key, in a world that pays marches', () => {
  assert.equal(FS.wallet?.address, OWN.address); assert.equal(FS.browserKey, true); assert.equal(FS.marchWaitOn, true);
  assert.equal(FS.marchShut(), false); assert.equal(gate.info, 1);
});

const orderOf = signature => FS.orders.find(o => o.kind === 'march' && o.signature === signature) ?? null;
const inBook = () => FS.book.map(e => [e.host, e.state]);
/** The page looks at its world again, `secs` later (its poll). */
async function later(secs = 6) { clock.t += secs * 1000; await C.refresh(); await settled(); }

test('one press: sealed, kept in the encrypted book before the one POST, landed; the player is told, the card is closed, the order is answered', async () => {
  let atPost = null;
  gate.march = (m, took) => { atPost = keptBook(); gate.status.set(m.signature, 'confirmed'); return took; };
  assert.ok(plan(), 'the order card opens'); await press();
  assert.equal(gate.marches.length, 1, said());
  const m = gate.marches[0];
  assert.deepEqual([m.body.wallet, m.body.name, m.body.fields.host_id, m.body.fields.arrive_bell], [OWN.address, 'Depart', String(HOST), TURN + 3]);
  assert.deepEqual(atPost.map(e => [e.host, e.state, typeof e.posted.by, e.signature]), [[String(HOST), 'sent', 'string', undefined]], 'on this device, as sent, before it left');
  assert.equal(FS.notice.ok, true, toast()); assert.equal(FS.compose, null);
  assert.deepEqual([FS.orders[0].kind, FS.orders[0].state], ['march', 'accepted']);
  assert.deepEqual(keptBook().map(e => [e.state, e.signature]), [['landed', m.signature]]);
  sets(m); await later();
  assert.deepEqual(inBook(), [[String(HOST), 'landed']]);
});

test('the answer is lost: said as "not known yet" with nothing to press, the army is held, and the herald\'s record answers it — told once', async () => {
  gate.march = () => { throw new Error('the line broke'); };
  chain.transits = []; const n = gate.marches.length;
  assert.ok(plan(OTHER)); await press();
  assert.equal(gate.marches.length, n + 1);
  assert.equal(said(), guestHeldText()); assert.equal(FS.notice.code, 'LocalActUnconfirmed');
  assert.doesNotMatch(toast(), /できませんでした|もう一度|署名|ウォレット/);
  const o = FS.orders[0]; assert.deepEqual([o.state, o.sent], ['unconfirmed', true]);
  // a second press for the same army sends nothing and says why; another way in, the card's own "send", neither
  assert.ok(plan(OTHER)); await press();
  assert.equal(said(), guestMarchText({ code: 'LocalMarchHeld' })()); FS.notice = null;
  await C.ACTIONS['march-send'](); await settled();
  assert.equal(said(), guestMarchText({ code: 'LocalMarchHeld' })()); assert.equal(gate.marches.length, n + 1, 'nothing left the page again');
  // the army set out after all
  sets(gate.marches.at(-1)); FS.notice = null; await later();
  assert.equal(said(), guestLookText('landed')()); assert.equal(FS.notice.ok, true);
  assert.equal(FS.compose, null, 'its order card is put away'); assert.equal(orderOf(o.signature).state, 'accepted');
  FS.notice = null; await later(); assert.equal(FS.notice, null, 'told once');
});

test('it never left: the message is over and the herald, having read past that moment, shows no such army — said, and the army may march again', async () => {
  gate.march = () => { throw new Error('the line broke'); };
  chain.transits = []; const n = gate.marches.length;
  assert.ok(plan(HOST, TURN + 4));   // (another arrival than the first test's march)
  await press(); const name = FS.orders[0].signature; FS.notice = null;
  await later(60); assert.equal(FS.notice, null, 'its message could still land: nothing is said');
  gate.height += 200; await later(); assert.equal(FS.notice, null, 'over; the herald\'s next record decides');
  chain.slot += 100; await later();
  assert.equal(said(), guestLookText('never')()); assert.equal(orderOf(name).state, 'refused');
  assert.match(toast(), /もう一度送れます/);
  gate.march = (m, took) => { gate.status.set(m.signature, 'confirmed'); return took; };
  assert.ok(plan(HOST, TURN + 4)); await press(); assert.equal(FS.notice?.ok, true, `${said()} ${FS.notice?.code}`); assert.equal(gate.marches.length, n + 2);
});

test('refused before the send: the player\'s limit (with the time from which it is worth another press), a turn that just changed, the operator\'s purse — the card stays with the reason, in plain words', async () => {
  chain.transits = []; await later();
  for (const [code, http, extra, words] of [['SponsorMarchWalletLimit', 429, { retryAt: 1_796_003_600 }, /あなたが費用なしで出せる進軍は、いまは残っていません。.+ を過ぎたら、もう一度押してください。/], ['LocalActRejected', 422, { detail: { program_code: 26 } }, /前のターンの決着がまだでした/], ['OperatorLowFunds', 503, {}, /いまは送れませんでした/]]) {
    gate.march = () => refusal(http, { ok: false, code, error: code, ...extra });
    assert.ok(plan(THIRD), code); await press();
    const text = toast(); assert.match(text, words, code); assert.match(text, /進軍は送られていません/, code); assert.doesNotMatch(text, /署名|ウォレット|undefined/, code);
    assert.equal(String(FS.compose?.host.id), String(THIRD), `${code}: the card is still there`); assert.deepEqual([FS.orders[0].state, FS.orders[0].sent], ['refused', false]);
    FS.compose = null;
  }
});

test('the world stops paying marches: the refusal says so kindly, the switch is read again, and the next press opens no card', async () => {
  const asked = gate.info;
  gate.pays = false; gate.march = () => refusal(403, { ok: false, code: 'SponsorMarchOff', error: 'off' });
  assert.ok(plan(THIRD)); await press();
  assert.equal(said(), guestMarchClosedText()); assert.equal(gate.info, asked + 1, 'asked again at once');
  FS.compose = null; FS.notice = null; const n = gate.marches.length;
  assert.equal(plan(THIRD), null, 'no order card'); assert.equal(FS.compose, null);
  assert.equal(said(), guestMarchClosedText()); assert.doesNotMatch(toast(), /できませんでした|もう一度/, 'how the world is, not an order that failed');
  assert.equal(gate.info, asked + 1, 'not asked at every press');
  assert.equal(FS.marchShut(), true); await C.ACTIONS['march-send'](); assert.equal(gate.marches.length, n);
  // it opens: within a minute of a press the page knows, and the card opens
  gate.pays = true; clock.t += C.MARCH_PAYS_EVERY_MS; assert.equal(plan(THIRD), null); await settled();
  assert.equal(gate.info, asked + 2); assert.ok(plan(THIRD)); assert.equal(FS.marchShut(), false);
});

test('the order card on the page: no word of a wallet, the Standard tip only — whatever is asked for', () => {
  assert.ok(plan(THIRD));
  const card = FS.guestCard(marchCard(FS)); assert.doesNotMatch(card.replace(/<[^>]*>/g, ' '), /ウォレット|署名/);
  const tip = FS.compose.tip; C.bind('tip', '999999'); assert.equal(FS.compose.tip, tip);
});

test('the tab was closed after the send: the page that opens again finds the march and tells', async () => {
  chain.transits = []; gate.march = () => { throw new Error('the line broke'); };
  assert.ok(plan(THIRD)); await press(); assert.equal(keptBook().filter(e => e.state === 'sent').length, 1); await later(1);
  // (another load of the page's controller over the same store: a new page has none of the old one's memory)
  const page = await import('../../permutation-server/web/frontier/controller.mjs?reopened');
  FS.orders = []; FS.compose = null; FS.notice = null; sets(gate.marches.at(-1)); clock.t += 30_000;
  page.useHerald(herald);
  await start(page);
  assert.equal(said(), guestLookText('landed')()); assert.deepEqual(keptBook().filter(e => e.host === String(THIRD)).map(e => e.state).at(-1), 'landed');
});
