// launch-lane7 (2026-12-30): SOMEBODY WHO PLAYED WORLD 4 WITH A KEY APP OF THEIR OWN COMES BACK, AND THE APP CANNOT BE USED NOW: it is on another network, or the page does not find it (yet). They were offered a
// newcomer's start. One press gave one person two villages, the page opened with the new one from then on, and no key led back to the first.
// This is the page itself, from its start on: controller.mjs startPlay and ACTIONS, ../../permutation-server/web/wallet.mjs, and the nation screen as it is drawn from what they leave in FS. (In a real browser: screens/w4-sideways.screen.mjs.)
// KEY-FREE: the apps are stand-ins that hold no key (screens/w4/keyapp.mjs) and are never asked to sign; the browser's store, the herald and the gateway are stand-ins of this file, and the only network is its
// `fetch`. "Start as <nation>" is pressed only while no nation is chosen, and answers that: with one it would make a key.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { encode } from '../client/src/base58.mjs';
import * as C from '../../permutation-server/web/frontier/controller.mjs';
import * as io from '../../permutation-server/web/frontier/fchainio.mjs';
import * as wallet from '../../permutation-server/web/wallet.mjs';
import { FS, registerRenderers } from '../../permutation-server/web/frontier/fstate.mjs';
import { seasonClock } from '../../permutation-server/web/frontier/clock.mjs';
import { DEVNET_ACT_CONTEXT_PATH, DEVNET_ACT_INFO_SCHEMA, DEVNET_ACT_NAMES } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import { BROWSER_KEY_NAME, SPONSOR_PATH, appBefore, nothingLeft } from '../../permutation-server/web/frontier/realworld.mjs';
import '../../permutation-server/web/frontier/devnetnotice.mjs';   // (the live page's own part: it brings this card's English)
import { guestOf, renderNations } from '../../permutation-server/web/frontier/screens/join.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { keyApp } from '../screens/w4/keyapp.mjs';

const ORIGIN = 'https://world.example', PROGRAM = encode(new Uint8Array(32).fill(0x61)), HASH = 'c3'.repeat(32), SEASON_ID = '4', TURN = 10, GENESIS = 1_796_000_000 - TURN * 600 - 300;
const SEASON = { programVersion: 3, layoutVersion: 2, endBell: 9999, bellSecs: 600, dormantAfterSecs: 86_400, releaseAfterSecs: 172_800, minLead: 2, maxLead: 72, minRevealPriorityMilli: 1000, revealCuLimit: 200_000, revealLoadedLimit: 64_000,
  marchFee: 0n, sealBond: 0n, genesisTs: BigInt(GENESIS), drandGenesis: 0n, drandPeriod: 3, seedMargin: 30, rulesetHash: new Uint8Array(32).fill(0xc3), joinGate: new Uint8Array(32), conquestParams: { keepBells: 72 } };
const NO = { ok: false, code: 'NotFound' }, herald = new Proxy({ pin() {} }, { get: (t, k) => t[k] ?? (k === 'then' ? undefined : async () => NO) });

/** The gateway: whether it pays a visitor's start; `answers` false: it says nothing yet. */
const gate = { pays: true, answers: true, waiting: [] };
const info = () => ({ schema: DEVNET_ACT_INFO_SCHEMA, cluster: 'devnet', program: PROGRAM, season: io.pinned().addresses.season, season_id: SEASON_ID, ruleset_hash: HASH, commands: DEVNET_ACT_NAMES,
  join: { sponsored: gate.pays }, first_village: { sponsored: gate.pays }, actions: { sponsored: false, commands: [] }, feeds: { prize: false } });

/** The short waits after a press that changes the start card (controller.mjs `pressedOnce`: seven of 0.1 s, one after the other): each is held until a test lets it run out. */
const waits = [], runOut = (n = 1) => { while (n-- > 0) waits.shift()(); };
const was = {}, saved = {}, local = new Map(), turnOf = () => new Promise(r => setImmediate(r)), settled = async () => { for (let i = 0; i < 40; i++) await turnOf(); };
const json = (status, v) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
before(() => {
  for (const k of ['window', 'location', 'localStorage', 'fetch']) was[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  set('window', new EventTarget()); set('location', { origin: ORIGIN, hostname: 'world.example', href: `${ORIGIN}/frontier/`, search: '', protocol: 'https:' });
  set('localStorage', { getItem: k => local.get(k) ?? null, setItem: (k, v) => { local.set(k, String(v)); }, removeItem: k => { local.delete(k); } });
  set('fetch', async (url, init) => {
    const u = new URL(String(url), ORIGIN); assert.equal(u.origin, ORIGIN, 'the world\'s own address only'); await turnOf();
    if (u.pathname.endsWith(SPONSOR_PATH)) return json(200, { on: true, available: true, firstVillage: { on: true, available: true } });
    if (u.pathname !== DEVNET_ACT_CONTEXT_PATH || JSON.parse(init.body).schema !== DEVNET_ACT_INFO_SCHEMA) return json(404, NO);
    if (!gate.answers) await new Promise(r => { gate.waiting.push(r); }); return json(200, info());
  });
  was.now = Date.now; Date.now = () => (GENESIS + TURN * 600 + 300) * 1000;
  was.later = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => (ms >= 700 ? 0 : ms === 100 ? waits.push(f) : was.later(f, ms, ...a));   // (what the page does later by itself, its polls, is not part of this test)
  Object.assign(saved, FS); io.setRelay(`${ORIGIN}/gw`);
});
after(() => { Date.now = was.now; globalThis.setTimeout = was.later; delete was.now; delete was.later; for (const [k, d] of Object.entries(was)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } for (const k of Object.keys(FS)) if (!(k in saved)) delete FS[k]; Object.assign(FS, saved); setLang('ja'); });

/** An app comes to the page, as one does: it says so, and answers a page that asks who is there. → how it goes away. */
function come(app) {
  let gone = () => {}; const reg = api => { gone = api.register(app); }, asked = e => reg(e.detail);
  window.addEventListener('wallet-standard:app-ready', asked); window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: reg }));
  return () => { window.removeEventListener('wallet-standard:app-ready', asked); gone(); };
}
const here = [];
/** The page is opened: `last` the name this browser keeps of the key used last, `apps` those in the browser, `from` how the visitor came. */
async function open({ last = null, apps = [], from = null, pays = true, answers = true, lang = 'ja' } = {}) {
  for (const go of here.splice(0)) go(); await wallet.disconnect(); await settled(); C.adoptConnectedWallet({ address: PROGRAM }); C.adoptConnectedWallet(null);   // (a page just opened: nobody has asked it for anything)
  waits.length = 0; Object.assign(gate, { pays, answers, waiting: [] }); setLang(lang); local.clear(); if (last !== null) local.set('ps-wallet', last);
  const pin = io.setPin({ programId: PROGRAM, cluster: 'devnet', seasonId: Number(SEASON_ID) });
  Object.assign(FS, { mode: 'play', pin, record: { cluster: 'devnet', programId: PROGRAM, season: Number(SEASON_ID), seasonAddress: pin.addresses.season, rings: [0, 1, 2, 3, 4].map(d => ({ d, seed: 'ab'.repeat(32) })) }, season: SEASON, clock: seasonClock(SEASON),
    chain: { now: () => Date.now() / 1000, accelerated: false, behind: () => 0 }, beacon: { ok: false }, kernel: { call: () => ({ ok: false }) }, land: { stage: 'final' }, provinces: new Map(), overviews: new Map(), marches: [], book: [], orders: [], compose: null, notice: null, inFlight: 0,
    conquest: { status: 'ready', keeps: new Map(), history: new Map(), standings: null, final: null, events: [] }, arrival: from, joinDraft: { faction: 2 }, sponsor: undefined, devnetPlay: undefined, guestWallet: false, flagsWait: false });
  for (const app of apps) here.push(come(app));
  const started = C.startPlay({ herald, cfg: { dev: false, herald: ORIGIN } }); if (answers) await started; await settled();
}
/** The nation screen now: what is said of the app that was used before; the card's ways into the world in their order (one that cannot be pressed: "(off)"); what is said of the apps that cannot be used. */
const card = () => {
  const page = String(renderNations(FS)), at = page.indexOf('<div class="nation-confirm'), text = s => s.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(), part = page.slice(at);
  const says = /<div class="nc-text" role="status">([\s\S]*?)<\/div>/.exec(part);
  return { says: says && [...says[1].matchAll(/<(strong|span)[^>]*>([\s\S]*?)<\/\1>/g)].map(m => text(m[2])), keys: [...part.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(m => [/data-act="([^"]*)"/.exec(m[1])?.[1] ?? '', text(m[2])].join(': ') + (/\sdisabled/.test(m[1]) ? ' (off)' : '')).filter(k => /^(?:guest-|connect:|reload:)/.test(k)),
    off: [...part.matchAll(/<p class="nc-early nc-guest-off">([^<]*)<\/p>/g)].map(m => m[1]) };
};
const START = 'guest-join: シンダーで始める', RELOAD = 'reload: 読み込み直す', ANEW = 'guest-anew: Phantom を使わずに新しく始める', NET = ['前に使っていた Phantom が、いまは devnet になっていません。', 'devnet に切り替えてから、ページを読み込み直してください。', 'Phantom：設定 → 開発者設定 →「テストネットモード」をオン（Solana Devnet）'];
const GONE = ['前に使っていた Phantom が、いまは見つかりません。', 'Phantom を開いてから、ページを読み込み直してください。'], NOTNET = name => `${name}は使えません：このネットワーク（solana:devnet）に対応していません`;
const phantom = o => keyApp('Phantom', o), meta = () => keyApp('MetaMask', { net: 'mainnet', byte: 0x42 });

test('a newcomer, without an app or with only one that cannot be used here, is offered the start, as before', async () => {
  for (const last of [null, BROWSER_KEY_NAME, 'Dev Wallet (localnet)', 'Local Play Wallet (memory only)']) {   // (none of these names is an app of somebody's own)
    await open({ last }); assert.deepEqual(card(), { says: null, keys: [START], off: [] }, String(last));
    await open({ last, apps: [meta()] }); assert.deepEqual(card(), { says: null, keys: [START], off: [NOTNET('MetaMask')] }, String(last));
  }
});

test('opened again while their app is on another network, or not there, with another app that cannot be used or with none: no start; which app it is, what to do, and "begin anew" as the second key', async () => {
  for (const [name, o, want] of [
    ['on another network', { apps: [phantom({ net: 'mainnet' })] }, { says: NET, off: [] }],
    ['on another network, and another app', { apps: [meta(), phantom({ net: 'mainnet' })] }, { says: NET, off: [NOTNET('MetaMask')] }],
    ['not there, and another app', { apps: [meta()] }, { says: GONE, off: [NOTNET('MetaMask')] }],
    ['not there, and no other', {}, { says: GONE, off: [] }],
    ['by the demo\'s link', { from: { from: 'demo', nation: 2, lang: 'ja' } }, { says: GONE, off: [] }],
  ]) {
    await open({ last: 'Phantom', ...o }); assert.deepEqual(card(), { ...want, keys: [RELOAD, ANEW] }, name);
    assert.deepEqual([guestOf(FS).show, FS.wallet ?? null, local.get('ps-wallet')], [false, null, 'Phantom'], name);
  }
  await open({ last: 'Phantom', apps: [phantom({ net: 'mainnet' })], lang: 'en' });
  assert.deepEqual(card(), { says: ['You used Phantom here before. It is not on devnet now.', 'Switch it to devnet, then reload the page.', 'Phantom: Settings → Developer Settings → turn on “Testnet Mode” (Solana Devnet)'], keys: ['reload: Reload', 'guest-anew: Begin anew without Phantom'], off: [] });
  await open({ last: 'Phantom', lang: 'en' }); assert.deepEqual(card().says, ['You used Phantom here before. It is not found now.', 'Open Phantom, then reload the page.']);
});

test('their app comes later: its own key at once, whether the gateway has answered or not; on the wrong network the sentence says that; another app that can be used is offered beside it as before', async () => {
  for (const answers of [true, false]) {
    await open({ last: 'Phantom', apps: [meta()], answers });
    assert.deepEqual(card(), { says: GONE, keys: answers ? [RELOAD, ANEW] : [RELOAD], off: [NOTNET('MetaMask')] });   // (until the gateway has answered nobody knows whether one can begin here without an app)
    const app = phantom(); here.push(come(app)); await settled();
    assert.deepEqual(card(), { says: null, keys: ['connect: MetaMask (off)', 'connect: Phantom'], off: [] });
    await C.ACTIONS.connect({ i: '1' }); await settled(); assert.equal(FS.wallet?.address, app.address, 'one press'); assert.equal(app.signs, 0);
    for (const go of gate.waiting) go(); await settled();
  }
  await open({ last: 'Phantom' }); here.push(come(phantom({ net: 'mainnet' }))); await settled(); assert.deepEqual(card(), { says: NET, keys: [RELOAD, ANEW], off: [] });
  await open({ last: 'Phantom', apps: [phantom({ net: 'mainnet' }), keyApp('Solflare', { byte: 0x43 })] }); assert.deepEqual(card(), { says: null, keys: ['connect: Phantom (off)', 'connect: Solflare'], off: [] });
});

// (2026-12-31) By the demo's link, while an app could be used, they were offered the start: at once, or as soon as one said that it was there. Pressed once, it founded a second village.
test('by the demo\'s link, while their app is there and locked, or another can be used, or one comes later: never the start; "choose your key", then all the apps, and "begin anew", with the nation of the demo', async () => {
  const from = { from: 'demo', nation: 2, lang: 'ja' }, ASK = ['前に Phantom を使っていました。', '始めるには、先に自分の鍵を選びます。'], CHOOSE = 'guest-keys: 自分の鍵を選ぶ', OTHER = 'guest-wallet: 代わりに自分の鍵で参加する', mine = () => phantom({ trusts: false }), sol = () => keyApp('Solflare', { byte: 0x43, trusts: false }), sees = () => [card(), guestOf(FS).show, FS.joinDraft.faction, local.get('ps-wallet') ?? null];
  for (const [name, apps, says, list] of [
    ['theirs, locked', () => [mine()], ASK, ['connect: Phantom']], ['theirs, locked, and one that cannot be used', () => [meta(), mine()], ASK, ['connect: MetaMask (off)', 'connect: Phantom']],
    ['theirs on another network, and another', () => [phantom({ net: 'mainnet' }), sol()], NET, ['connect: Phantom (off)', 'connect: Solflare']], ['theirs not there, and another', () => [sol()], GONE, ['connect: Solflare']],
  ]) {
    const CARD = [{ says, keys: [CHOOSE, ANEW], off: [] }, false, 2, 'Phantom'];
    await open({ last: 'Phantom', apps: apps(), from }); assert.deepEqual(sees(), CARD, name); C.ACTIONS['guest-keys'](); const LIST = [{ says, keys: [...list, ANEW], off: [] }, false, 2, 'Phantom']; assert.deepEqual(sees(), LIST, `${name}: the first key pressed`);
    // (on a computer "begin anew" may come up to where that key was: it takes the second of two quick presses no more than the start does)
    runOut(6); C.ACTIONS['guest-anew'](); assert.deepEqual(sees(), LIST, `${name}: pressed twice`); runOut(); assert.equal(waits.length, 0);
    C.ACTIONS['guest-anew'](); assert.deepEqual(sees(), [{ says: null, keys: [START, ...list], off: [] }, true, 2, 'Phantom'], `${name}: "begin anew"`); FS.guestWallet = false; assert.deepEqual(card().keys, [START, OTHER]);
    // they come one by one while the card stands, and go again
    await open({ last: 'Phantom', from }); assert.deepEqual(sees(), [{ says: GONE, keys: [RELOAD, ANEW], off: [] }, false, 2, 'Phantom']);
    for (const app of apps()) { here.push(come(app)); await settled(); assert.equal(guestOf(FS).show, false, `${name}: later`); } assert.deepEqual(sees(), CARD, `${name}: later`);
    for (const go of here.splice(0)) { go(); await settled(); assert.equal(guestOf(FS).show, false); } assert.deepEqual(sees(), [{ says: GONE, keys: [RELOAD, ANEW], off: [] }, false, 2, 'Phantom'], `${name}: gone again`);
    // the gateway has not answered
    await open({ last: 'Phantom', apps: apps(), from, answers: false }); assert.deepEqual(sees(), [{ says, keys: [CHOOSE], off: [] }, false, 2, 'Phantom'], `${name}: no answer yet`); for (const go of gate.waiting) go(); await settled(); assert.deepEqual(sees(), CARD, name);
    // a newcomer from the demo, and whoever comes to a world that starts nobody without an app: as before
    await open({ apps: apps(), from }); assert.deepEqual(sees(), [{ says: null, keys: [START, OTHER], off: [] }, true, 2, null], `${name}: a newcomer`); await open({ last: 'Phantom', apps: apps(), from, pays: false }); assert.deepEqual(sees(), [{ says: null, keys: [`${START} (off)`, OTHER], off: [] }, true, 2, 'Phantom']);
  }
  const app = mine(); await open({ last: 'Phantom', apps: [app], from, lang: 'en' }); assert.deepEqual(card(), { says: ['You used Phantom here before.', 'To begin, choose your key first.'], keys: ['guest-keys: Choose your key', 'guest-anew: Begin anew without Phantom'], off: [] });
  await C.ACTIONS.connect({ i: '0' }); await settled(); assert.equal(FS.wallet?.address, app.address, 'their key: one press in the list');
});

test('their app is there and trusts the page: they are in without a press; it changes its network while they play: the same sentence, never the start', async () => {
  const app = phantom(); await open({ last: 'Phantom', apps: [app] }); assert.deepEqual([FS.wallet?.address, app.asked], [app.address, ['silent']]);
  app.move('mainnet'); await settled();
  assert.deepEqual([FS.wallet ?? null, card()], [null, { says: NET, keys: [RELOAD, ANEW], off: [] }]);
  await open({ last: 'Phantom', apps: [phantom()] }); assert.ok(FS.wallet, 'opened again with the app put right: in again');
});

// (2026-12-31: the page keeps the list of the apps it found; its reasons stayed in the language of the moment they were found)
test('the language changed while the card stands: the reason why an app cannot be used changes with it, and is still said once', async () => {
  const other = keyApp('Keyring', { byte: 0x44 }); delete other.features['standard:connect']; await open({ apps: [meta(), other] }); const ja = card().off; assert.deepEqual(ja, [NOTNET('MetaMask'), 'Keyringは、このページからは使えません']);
  setLang('en'); assert.deepEqual(card().off, ['MetaMask cannot be used: This network (solana:devnet) not supported', 'Keyring cannot be used from this page']); setLang('ja'); assert.deepEqual(card().off, ja);
  await open({ last: 'Keyring', apps: [other] }); assert.deepEqual(card().off, []); setLang('en'); assert.deepEqual([card().says[0], card().off], ['You used Keyring here before. It cannot be used from this page now.', []]);
});

// (2026-12-31: which of the kept apps can be used was asked anew at each look, and who comes back without theirs was read once, beside it: somebody with a village was asked for the key of their app, which was locked,
// the app changed its network, and at the next look the card was a newcomer's: one press founded a second village)
test('an app changes its network, or puts it right, while the card stands, and tells the page nothing: the card stays what it was, in the language of the page; the next time the page looks for apps, it says what is so then', async () => {
  const PRESS = { says: null, keys: ['connect: Phantom'], off: [] }, sees = () => [card(), guestOf(FS).show];
  const mine = phantom({ trusts: false }); await open({ last: 'Phantom', apps: [mine] }); assert.deepEqual(sees(), [PRESS, false], 'their app is there, and locked');
  mine.chains = ['solana:mainnet']; assert.deepEqual(sees(), [PRESS, false], 'no newcomer\'s start'); delete mine.features['standard:connect']; assert.deepEqual(sees(), [PRESS, false]);
  await C.ACTIONS.connect({ i: '0' }); assert.deepEqual([FS.notice.ok, FS.notice.code, FS.wallet ?? null, sees()], [false, 'WalletUnsupported', null, [PRESS, false]], 'the key pressed: refused, with the reason');
  const other = keyApp('Solflare', { byte: 0x43, trusts: false }); await open({ last: 'Phantom', apps: [other] }); other.chains = ['solana:mainnet']; assert.deepEqual(sees(), [{ ...PRESS, keys: ['connect: Solflare'] }, false], 'another app than the one they used');
  here.push(come(meta())); await settled(); assert.deepEqual(sees(), [{ says: GONE, keys: [RELOAD, ANEW], off: [NOTNET('Solflare・MetaMask')] }, false], 'one more app comes: the page looks again');
  // the other way round
  const wrong = phantom({ net: 'mainnet', trusts: false }); await open({ last: 'Phantom', apps: [wrong] }); wrong.chains = ['solana:devnet']; assert.deepEqual(sees(), [{ says: NET, keys: [RELOAD, ANEW], off: [] }, false], '"switch it, then reload" stays: nothing else is said under the small key');
  const theirs = meta(); await open({ apps: [theirs] }); theirs.chains = ['solana:devnet']; assert.deepEqual(sees(), [{ says: null, keys: [START], off: [NOTNET('MetaMask')] }, true], 'a newcomer');
  setLang('en'); assert.deepEqual(card().off, ['MetaMask cannot be used: This network (solana:devnet) not supported']);
});

test('"begin anew": the card of a visitor without an app, with the nation they chose; the name is kept, so that the page opened again says the same; their app comes all the same: its own key', async () => {
  await open({ last: 'Phantom' }); C.ACTIONS['guest-anew']();
  assert.deepEqual([card(), local.get('ps-wallet'), FS.joinDraft.faction], [{ says: null, keys: [START], off: [] }, 'Phantom', 2]);
  const app = phantom({ net: 'mainnet' }); here.push(come(app)); await settled(); assert.deepEqual(card(), { says: null, keys: [START], off: [NOTNET('Phantom')] }, 'they have said it once');
  app.move('devnet'); here.push(come(keyApp('Solflare', { byte: 0x43 }))); await settled(); assert.deepEqual(card().keys, ['connect: Phantom', 'connect: Solflare']);
  await C.ACTIONS.connect({ i: '0' }); await settled(); app.move('mainnet'); here.splice(-1)[0](); await settled(); assert.deepEqual(card(), { says: NET, keys: [RELOAD, ANEW], off: [] }, 'after they have played with it again');
});

test('"begin anew" pressed twice in quick succession: the second press falls on the start, which now stands there, and is not taken; from 0.7 s on it is', async () => {
  const press = async () => { FS.notice = null; await C.ACTIONS['guest-join'](); return FS.notice?.code ?? null; };
  await open({ last: 'Phantom' }); FS.joinDraft = {};   // (no nation: a press that is taken is answered with that, and no key is made)
  assert.equal(await press(), 'PickFaction', 'the start takes a press');
  C.ACTIONS['guest-anew'](); assert.deepEqual([card().keys, await press()], [['guest-join: 国を選んで始める (off)'], null], 'at once');
  // (2026-12-31: a slow phone is busy for five seconds with drawing the card, and the second press stands in line meanwhile. One wait of 0.7 s was over when its turn came, and it founded a village)
  const clock = Object.getOwnPropertyDescriptor(performance, 'now'), now = performance.now(); Object.defineProperty(performance, 'now', { value: () => now + 5_000, configurable: true, writable: true });
  try { runOut(); assert.equal(await press(), null, 'the first of the seven waits has run out, and no other'); } finally { if (clock) Object.defineProperty(performance, 'now', clock); else delete performance.now; }
  runOut(5); assert.equal(await press(), null, '0.6 s later'); runOut(); assert.deepEqual([await press(), waits.length], ['PickFaction', 0], '0.7 s later');
});

// (2026-12-31: on low phones held upright, 320x480 to 375x553, it is the flags that come up where the small key was: the second press chose another nation, and the next press on the start founded a village there)
test('"begin anew" pressed twice in quick succession: the flags take no press for 0.7 s either; what the page chooses by itself is chosen', async () => {
  const drawn = [], still = () => /^<section class="nations"[^>]* data-flags-wait>/.test(String(renderNations(FS)));   // (what that does to a press: devnetnotice.css, held in web-frontier-devnet-notice.test.mjs; with a finger: screens/w4-sideways.screen.mjs)
  await open({ last: 'Phantom' }); registerRenderers([['panel', () => { drawn.push(still()); }]]);
  try {
    assert.equal(still(), false); C.ACTIONS['guest-anew'](); assert.equal(still(), true);
    await C.ACTIONS['pick-faction']({ f: '3' }); assert.deepEqual([FS.joinDraft.faction, still()], [3, true], 'the page\'s own choice for who comes from the demo');
    runOut(6); await settled(); assert.deepEqual([still(), drawn.at(-1)], [true, true]); runOut(); await settled(); assert.deepEqual([still(), drawn.at(-1), waits.length], [false, false, 0], 'they take presses again, by themselves: the page is drawn anew');
  } finally { registerRenderers([['panel', () => {}]]); }
});

// (2026-12-31) The start itself makes a key, so these two parts of controller.mjs run here from their own lines, with stand-ins for the key, the page's reading of who it is, and the order's way to the relay; the name kept is
// the real one, web/wallet.mjs's. (With a real browser's key, against the stand-in of World 4: the report of this change.)
const CTL = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
const part = (from, to) => { const i = CTL.indexOf(from), j = CTL.indexOf(to, i); assert.ok(i > 0 && j > i && CTL.indexOf(from, i + 1) < 0, from); return new Function('S', `with (S) { return (async () => { ${CTL.slice(i, j)} })(); }`); };
const MADE = part('      const had = appBefore(', '      setNotice(null);\n      // (a kept key that has joined already'), JOIN = part('        const app = browserKeyNow() ? appThen : null;', '      }\n      return act(\'Join\', {');
/** Somebody presses the start: `last` the name kept before; `me` what the page reads of its new key; `answers` what each Join comes to: a refusal of the relay, or 'lost' (sent; the chain says it failed), 'sent' (sent; not known), 'ok'. */
async function starts({ last, me = {}, note = null, answers = [], meanwhile = null }) {
  local.clear(); if (last) local.set('ps-wallet', last); const names = [], asked = [];
  const S = { appThen: null, connectingWallet: true, key: {}, FS: { meStatus: 'ready', citizen: null, notice: null, joinDraft: { faction: 2 }, wallet: { address: PROGRAM }, ...me }, appBefore, nothingLeft, BROWSER_KEY_NAME, noteAt: null, noteSent: new Set(), SESSION_DAYS: 0, now: () => 0, fromBase58: x => x,
    wallet: { ...wallet, chainOf: () => null, connect: async () => { local.set('ps-wallet', BROWSER_KEY_NAME); } }, syncConnectedWallet: async () => {}, browserKeyNow: () => ({ session: { address: PROGRAM } }), failed: r => assert.fail(r.code), readHome: () => ({ pending: note }), saveHomeAt() {}, dropHomeNote() {},
    act: async (_name, o) => { asked.push(local.get('ps-wallet')); const a = answers[asked.length - 1]; if (meanwhile) local.set('ps-wallet', meanwhile); if (a.joined) S.FS.citizen = {}; if (typeof a === 'string') o.onSent({ signature: 's' }); if (a === 'lost') o.onLost(); if (a === 'ok') return { ok: true }; S.FS.notice = { ok: false, ...(typeof a === 'string' ? { code: 'TransactionFailed', httpStatus: 400 } : a) }; } };
  await MADE(S); names.push(local.get('ps-wallet')); for (const _ of answers) { await JOIN(S); names.push(local.get('ps-wallet')); } assert.ok(asked.every(x => x === (meanwhile ?? BROWSER_KEY_NAME) || x === BROWSER_KEY_NAME), 'while a start is on its way the name is that of the page\'s own key');
  return names.map(x => (x === BROWSER_KEY_NAME ? 'own' : x));
}
test('a start without their app that comes to nothing: the browser goes on naming their app, so that the page opened again asks for it; a start that was sent, or of which nobody knows, leaves the name of the page\'s own key', async () => {
  const FULL = { httpStatus: 429, code: 'SponsorDailyCount' }, UNKNOWN = { httpStatus: 504, code: 'RelayOutcomeUnknown' }, last = 'Phantom';
  assert.deepEqual(await starts({ last }), ['Phantom'], 'stopped before anything is sent: no place free, the card that asks once more, the page closed');
  for (const [answer, name] of [[FULL, 'Phantom'], [{ httpStatus: 400, code: 'SimulationFailed' }, 'Phantom'], ['lost', 'Phantom'], ['sent', 'own'], ['ok', 'own'], [UNKNOWN, 'own'], [{ httpStatus: 0, code: 'network' }, 'own'], [{ httpStatus: 502, code: 'HTTP502' }, 'own'], [{ httpStatus: 409, code: 'Duplicate' }, 'own']])
    assert.deepEqual(await starts({ last, answers: [answer] }), ['Phantom', name], JSON.stringify(answer));
  assert.deepEqual(await starts({ last, answers: [FULL, FULL, 'ok'] }), ['Phantom', 'Phantom', 'Phantom', 'own'], 'pressed again');
  assert.deepEqual(await starts({ last, answers: [UNKNOWN, FULL] }), ['Phantom', 'own', 'own'], 'once one may have arrived, a later refusal changes nothing');
  assert.deepEqual(await starts({ last, answers: [FULL], meanwhile: 'Solflare' }), ['Phantom', 'Solflare'], 'another app connected in between: its name stays');
  // the page's own key has a village here, or may have one: nothing is put back. Not read yet: only after a refusal
  assert.deepEqual(await starts({ last, me: { citizen: {} } }), ['own']); assert.deepEqual(await starts({ last, note: { kind: 'Join' }, answers: [FULL] }), ['own', 'own']); assert.deepEqual(await starts({ last, me: { meStatus: 'error' }, answers: [FULL] }), ['own', 'Phantom']);
  assert.deepEqual(await starts({ last, me: { meStatus: 'error' }, answers: [{ httpStatus: 400, code: 'SimulationFailed', joined: true }] }), ['own', 'own'], 'the page found, while it asked, that its key has a village');
  for (const none of [null, BROWSER_KEY_NAME, 'Dev Wallet (localnet)']) assert.deepEqual(await starts({ last: none, answers: [FULL] }), ['own', 'own'], `${none}: a newcomer, as before`);
});

test('a world that starts nobody without a key app asks for one, as before', async () => {
  await open({ last: 'Phantom', apps: [phantom({ net: 'mainnet' })], pays: false }); assert.deepEqual(card(), { says: null, keys: ['connect: Phantom (off)'], off: [] });
  await open({ last: 'Phantom', pays: false }); assert.deepEqual(card(), { says: null, keys: [], off: [] });
});
