// item 25-2: the bridge from the walletless demo into the real world (r0ze 2026-12-07 14:20, Q1 b: the operator pays
// the Join; Q2 a: no wallet is shown until a payment or prize moment). What the "Join the real world" press carries
// (the guest's language and nation, nothing of the demo's key or save), how the real page reads it, the guest entry on
// the nation screen (no wallet until the guest asks; the walletless Join is item 25-1's and stays closed here), the demo's
// three places for the press (title, tag, result screen), and the words (EN + JA, no crypto words for the guest, no
// "season", nobody called an AI). Keyless: no key is derived or used here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as RW from '../../permutation-server/web/frontier/realworld.mjs';
import { renderNations, guestJoin } from '../../permutation-server/web/frontier/screens/join.mjs';
import { render as titleRender } from '../../permutation-server/web/frontier/intro/title.mjs';
import { L, setLang } from '../../permutation-server/web/lang.mjs';
import { scanForbidden } from '../../scripts/ci/first5-audit-lib.mjs';
import '../../permutation-server/web/frontier/devnetnotice.mjs';   // (the live page's own part: it brings the English of who comes back without their key app)
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const demoSrc = f => readFileSync(new URL(`../demo/${f}`, import.meta.url), 'utf8');
const LIVE = 'https://play.example.org/frontier/frontier/';
// the demo's guest key seeds (screens/world.mjs DEV_SEED / SESSION_SEED, read as text: this file imports no key code)
const WORLD = readFileSync(new URL('../screens/world.mjs', import.meta.url), 'utf8');
const SEEDS = [...WORLD.matchAll(/export const (?:DEV|SESSION)_SEED = new Uint8Array\(32\)\.fill\((0x[0-9a-f]{2})\);/g)].map(m => Number(m[1]).toString(16).padStart(2, '0').repeat(32));

test('the real world\'s address: https only, no credentials, no fragment; anything else gives no button', () => {
  assert.equal(RW.realWorldUrl(LIVE), LIVE);
  assert.equal(RW.realWorldUrl(`${LIVE}#old`), LIVE);
  assert.equal(RW.realWorldUrl(' https://a.example/x?y=1 '), 'https://a.example/x?y=1');
  for (const bad of ['', null, undefined, 'http://a.example/', 'javascript:alert(1)', '/frontier/', 'https://', 'https://u:p@a.example/', 'https://u@a.example/', 'ftp://a.example/']) assert.equal(RW.realWorldUrl(bad), null, String(bad));
  assert.equal(RW.bridgeHref('', { nation: 1, lang: 'en' }), null);
});

test('the bridge carries the language and the nation only — never the demo\'s key, session, save or world', () => {
  const href = RW.bridgeHref(LIVE, { nation: 4, lang: 'ja' });
  assert.equal(href, `${LIVE}#wylls-from=demo&nation=4&lang=ja`);
  const u = new URL(href);
  assert.equal(u.search, '', 'nothing in the query: a fragment is never sent to a server');
  assert.deepEqual([...new URLSearchParams(u.hash.slice(1)).keys()], ['wylls-from', 'nation', 'lang']);
  assert.deepEqual(RW.CARRIED, ['lang', 'nation']);
  for (const k of RW.NEVER_CARRIED) assert.ok(!href.includes(k), k);
  assert.equal(SEEDS.length, 2, 'both demo seeds found in screens/world.mjs');
  for (const seed of SEEDS) assert.ok(!href.includes(seed), 'no demo key seed');
  // invalid choices are left out, never guessed
  assert.equal(RW.bridgeHref(LIVE, { nation: 6, lang: 'fr' }), `${LIVE}#wylls-from=demo`);
  assert.equal(RW.bridgeHref(LIVE, { nation: -1 }), `${LIVE}#wylls-from=demo`);
  assert.equal(RW.bridgeHref(LIVE, { nation: '2' }), `${LIVE}#wylls-from=demo`, 'a string is not a nation');
  assert.equal(RW.bridgeHref(`${LIVE}?w=3#x`, { nation: 0, lang: 'en' }), `${LIVE}?w=3#wylls-from=demo&nation=0&lang=en`, 'the live address keeps its query, loses its old fragment');
});

test('readArrival: strict — the demo\'s own fragment only; any unknown, repeated or out-of-range key makes it no arrival', () => {
  assert.deepEqual(RW.readArrival('#wylls-from=demo&nation=2&lang=en'), { from: 'demo', nation: 2, lang: 'en' });
  assert.deepEqual(RW.readArrival('wylls-from=demo'), { from: 'demo', nation: null, lang: null });
  assert.deepEqual(RW.readArrival(new URL(RW.bridgeHref(LIVE, { nation: 5, lang: 'ja' })).hash), { from: 'demo', nation: 5, lang: 'ja' }, 'round trip');
  for (const bad of ['', '#', '#owner=abc', '#wylls-from=other', '#wylls-from=demo&nation=6', '#wylls-from=demo&nation=1.0', '#wylls-from=demo&nation=01', '#wylls-from=demo&lang=fr',
    '#wylls-from=demo&nation=1&nation=2', '#wylls-from=demo&wallet=abc', '#wylls-from=demo&ps-dev-wallet=11', `#wylls-from=demo&x=${'a'.repeat(200)}`]) assert.equal(RW.readArrival(bad), null, bad);
  assert.equal(RW.withoutArrival(`${LIVE}?a=1#wylls-from=demo&nation=1`), `${LIVE}?a=1`);
});

test('sponsorStatus: the relay\'s own answer (GET /f/sponsor/join) — open only when the Join AND the first village are paid today and no device proof is asked; every failure is closed', async () => {
  const asked = [];
  const req = answer => async (m, p) => { asked.push([m, p]); if (answer instanceof Error) throw answer; return answer; };
  const on = { ok: true, on: true, day: '2026-12-24', available: true, requireGuest: false, firstVillage: { on: true, available: true } };
  assert.deepEqual(await RW.sponsorStatus(req(on)), { open: true, left: null, code: null });
  assert.deepEqual(asked[0], ['GET', '/f/sponsor/join']); assert.equal(RW.SPONSOR_PATH, '/f/sponsor/join');
  assert.deepEqual(await RW.sponsorStatus(req({ ...on, available: false, firstVillage: { on: true, available: false } })), { open: false, left: null, code: 'SponsorCapReached' }, 'today\'s caps are used up');
  assert.deepEqual(await RW.sponsorStatus(req({ ...on, firstVillage: { on: true, available: false } })), { open: false, left: null, code: 'SponsorCapReached' });
  assert.deepEqual(await RW.sponsorStatus(req({ ok: true, on: false })), { open: false, left: null, code: 'SponsorClosed' });
  assert.deepEqual(await RW.sponsorStatus(req({ ...on, firstVillage: undefined })), { open: false, left: null, code: 'SponsorClosed' }, 'a Join without a paid first village is no start for a player without SOL');
  assert.deepEqual(await RW.sponsorStatus(req({ ...on, requireGuest: true })), { open: false, left: null, code: 'SponsorClosed' }, 'a device proof this page does not send');
  assert.deepEqual(await RW.sponsorStatus(req({ ...on, available: 'yes' })), { open: false, left: null, code: 'SponsorCapReached' });
  assert.deepEqual(await RW.sponsorStatus(req({ ok: true, open: true, left: 12 })), { open: false, left: null, code: 'SponsorClosed' }, 'the stub\'s old shape opens nothing');
  assert.deepEqual(await RW.sponsorStatus(req({ ok: false, code: 'HTTP404', httpStatus: 404 })), { open: false, left: null, code: 'HTTP404' });
  assert.deepEqual(await RW.sponsorStatus(req({ ok: false, code: 'NoRelay' })), { open: false, left: null, code: 'NoRelay' });
  assert.deepEqual(await RW.sponsorStatus(req({ ok: false, code: '"><b>x' })), { open: false, left: null, code: 'Unavailable' }, 'a code that is not a plain word');
  assert.deepEqual(await RW.sponsorStatus(req(new Error('x'))), { open: false, left: null, code: 'network' });
  assert.deepEqual(await RW.sponsorStatus(req(null)), { open: false, left: null, code: 'Unavailable' });
});

test('guestEntry: a demo arrival, or a visitor with no key app on a world that pays the Join and the first village; open only there, by the relay\'s answer', () => {
  const arrival = { from: 'demo', nation: 3, lang: 'en' };
  assert.equal(RW.GUEST_JOIN_READY, true, 'the walletless Join is wired: the browser key (fbrowserkey.mjs)');
  // a world that does not pay (not a verified devnet play, or no sponsorship): the demo guest is welcomed, nothing opens
  assert.deepEqual(RW.guestEntry({ arrival }), { show: true, nation: 3, asking: false, open: false, why: 'NotYet', walletShown: false, arrived: true, wallets: null });
  assert.equal(RW.guestEntry({ arrival, sponsor: { open: true } }).open, false, 'an "open" answer opens nothing where the gateway does not pay');
  for (const not of [{ arrival: null }, { arrival, mode: 'spectate' }, { arrival, sample: { demo: {} } }, { arrival, localPlay: {} }, { arrival, wallet: { address: 'w' } }, { arrival, joined: true }, { arrival: { from: 'x', nation: 1 } }]) assert.equal(RW.guestEntry(not).show, false, JSON.stringify(not));
  // a world that pays: asking → open / closed by the relay's answer
  assert.equal(RW.guestEntry({ arrival, sponsored: true }).asking, true);
  assert.deepEqual(RW.guestEntry({ arrival, sponsored: true, sponsor: { open: true, left: null } }), { show: true, nation: 3, asking: false, open: true, why: null, walletShown: false, arrived: true, wallets: null });
  assert.equal(RW.guestEntry({ arrival, sponsored: true, sponsor: { open: false, code: 'SponsorCapReached' } }).why, 'SponsorCapReached');
  assert.equal(RW.guestEntry({ arrival: { from: 'demo', nation: null, lang: null } }).nation, null);
  // NO KEY APP, no demo: the guest entry on a world that pays — and only there, only with none found, only before joining
  assert.deepEqual(RW.guestEntry({ sponsored: true, wallets: 0, sponsor: { open: true } }), { show: true, nation: null, asking: false, open: true, why: null, walletShown: false, arrived: false, wallets: 0 });
  assert.equal(RW.guestEntry({ sponsored: true, wallets: 0 }).asking, true);
  for (const not of [{ sponsored: true, wallets: 1 }, { sponsored: true, wallets: null }, { sponsored: false, wallets: 0 }, { wallets: 0 }, { sponsored: true, wallets: 0, wallet: { address: 'w' } },
    { sponsored: true, wallets: 0, joined: true }, { sponsored: true, wallets: 0, mode: 'spectate' }, { sponsored: true, wallets: 0, localPlay: {} }, { sponsored: true, wallets: 0, sample: {} }]) assert.equal(RW.guestEntry(not).show, false, JSON.stringify(not));
  assert.equal(RW.keyAppCount(undefined), null); assert.equal(RW.keyAppCount([]), 0);
  assert.equal(RW.keyAppCount([{ name: 'Phantom' }, { name: RW.BROWSER_KEY_NAME }]), 1, 'the browser\'s own key is not a key app');
});

const season = { programVersion: 3 };
const base = { mode: 'play', clock: { genesisTs: 1000 }, chain: { now: () => 2000 }, season, overviews: new Map(), walletList: [{ name: 'Phantom' }, { name: 'Solflare' }] };

test('the nation screen: a guest from the demo sees a welcome, the demo\'s nation and no wallet — the wallet only after "Join with a wallet instead"', () => {
  for (const l of ['ja', 'en']) {
    setLang(l);
    const page = String(renderNations({ ...base, arrival: { from: 'demo', nation: 1, lang: l }, joinDraft: { faction: 1 } }));
    assert.match(page, /data-guest-entry="closed"/);
    assert.match(page, /data-guest-why="NotYet"/);
    assert.doesNotMatch(page, /data-act="connect"/, 'no wallet button before the guest asks');
    assert.doesNotMatch(page, /Phantom|Solflare/);
    assert.match(page, /data-act="guest-join" disabled/, 'this world\'s gateway does not pay the Join: not open');
    assert.match(page, /data-act="guest-wallet"/);
    assert.match(page, l === 'en' ? /Welcome from the demo\. Borealis is chosen, as in the demo/ : /体験版からようこそ。体験版と同じボレアリスを選んであります/);
    assert.match(page, l === 'en' ? /Join with your own key instead/ : /代わりに自分の鍵で参加する/);
    assert.doesNotMatch(page, l === 'en' ? /signs each command|in-game key|SOL/ : /ゲーム内の鍵|SOL/, 'the guest\'s note says no wallet or fee words');
    const asked = String(renderNations({ ...base, arrival: { from: 'demo', nation: 1, lang: l }, joinDraft: { faction: 1 }, guestWallet: true }));
    assert.match(asked, /data-act="connect"/);
    assert.match(asked, /Phantom/);
    assert.doesNotMatch(asked, /data-act="guest-wallet"/);
  }
  setLang('ja');
});

test('the nation screen: everyone else sees what they saw before (no arrival, a wallet, the demo itself, local play)', () => {
  setLang('ja');
  const plain = String(renderNations({ ...base, joinDraft: { faction: 1 } }));
  assert.doesNotMatch(plain, /data-guest-entry/);
  assert.match(plain, /始めるには、先に自分の鍵を選びます。/);
  assert.match(plain, /data-act="connect"/);
  const withWallet = String(renderNations({ ...base, wallet: { address: 'w' }, arrival: { from: 'demo', nation: 1 }, joinDraft: { faction: 1 } }));
  assert.doesNotMatch(withWallet, /data-guest-entry/);
  assert.match(withWallet, /data-act="home-confirm"/);
  const demo = String(renderNations({ ...base, wallet: { address: 'w' }, sample: { demo: { save: { on: true } } }, arrival: { from: 'demo', nation: 1 }, joinDraft: { faction: 1 } }));
  assert.doesNotMatch(demo, /data-guest-entry/);
});

// (launch-lane7, 2026-12-30) A key app that cannot be used on this world (`why`, web/wallet.mjs unsupported: another network, no such signature) was counted
// like one that can: who had no other was asked to choose a key, saw theirs greyed out, and could not begin at all, where a visitor without any app can.
test('key apps that cannot be used here, and no other: the visitor begins as one without any, and still reads which were found and why not', () => {
  const off = [{ name: 'MetaMask', why: 'other network' }, { name: 'Suiet', why: 'no signature' }, { name: '<b>Rabby', why: 'other network' }], good = { name: 'Phantom', why: null }, own = { name: RW.BROWSER_KEY_NAME, why: null };
  assert.deepEqual([off, [own, ...off], [...off, good], [own, good, ...off], []].map(RW.keyAppCount), [0, 0, 1, 1, 0]);
  const pays = { ...base, devnetPlay: { sponsoredJoin: true, sponsoredVillage: true }, sponsor: { open: true, left: null, code: null }, joinDraft: { faction: 2 } }, draw = o => String(renderNations({ ...pays, ...o }));
  const starts = page => page.match(/<button[^>]*data-act="guest-join"[^>]*>/g) ?? [], LINE = /<p class="nc-early nc-guest-off">([^<]*)<\/p>/g, lines = page => [...page.matchAll(LINE)].map(m => m[1]);
  const keys = page => [...page.matchAll(/data-act="connect" data-i="(\d)" (disabled)?>([^<]*)<\/button>(?: <span class="muted">([^<]*)<)?/g)].map(m => m.slice(1, 5).map(x => x ?? '').join('|')), KEYS = ['0|disabled|MetaMask|other network', '1|disabled|Suiet|no signature', '2|disabled|&lt;b&gt;Rabby|other network'];
  for (const l of ['ja', 'en']) {
    setLang(l);
    // one line for each reason, with the names of all it is true of
    const LINES = l === 'en' ? ['MetaMask, &lt;b&gt;Rabby cannot be used: other network', 'Suiet cannot be used: no signature'] : ['MetaMask・&lt;b&gt;Rabbyは使えません：other network', 'Suietは使えません：no signature'];
    const page = draw({ walletList: off });
    assert.equal(starts(page).length, 1, l); assert.doesNotMatch(starts(page)[0], /disabled/, `${l}: the start can be pressed`);
    assert.deepEqual([lines(page), keys(page)], [LINES, []], l);
    // else it is the card of a visitor without any app, and those lines come after the start and all that is said of it
    assert.equal(page.replace(LINE, ''), draw({ walletList: [] }), `${l}: the same card`);
    assert.doesNotMatch(page.slice(page.search(LINE)).replace(LINE, '').split('</div>')[0], /\S/, `${l}: last`);
    assert.deepEqual(lines(draw({ walletList: [own, ...off] })), LINES, `${l}: this browser's own key is no key app: not named`);
    // before the gateway has said whether it pays: the waiting line, as for one without any app, and the same lines
    const wait = draw({ walletList: off, devnetPlay: undefined, devnetPlayPending: true, sponsor: undefined }), plain = draw({ walletList: [], devnetPlay: undefined, devnetPlayPending: true, sponsor: undefined });
    assert.deepEqual([lines(wait), keys(wait), starts(wait).length], [LINES, [], 0], l); assert.match(wait, /<div class="nc-guest" data-guest-entry="pending"><p class="nc-early" role="status">/); assert.match(plain, /<p class="nc-early" role="status" data-guest-entry="pending">/);
    // one that can be used is enough: the choice among all of them, as before
    const some = draw({ walletList: [...off, good] });
    assert.doesNotMatch(some, /data-guest-entry|nc-guest-off/); assert.deepEqual(keys(some), [...KEYS, '3||Phantom|'], l);
    // a world that does not pay starts nobody without a key: as before
    const unpaid = draw({ walletList: off, devnetPlay: null, sponsor: undefined });
    assert.doesNotMatch(unpaid, /data-guest-entry|nc-guest-off/); assert.deepEqual(keys(unpaid), KEYS, l);
    // from the demo no key app is named before the guest asks (r0ze 2026-12-07, Q2 a), also not one that cannot be used; asked, it says why: as before
    const demo = { walletList: off, arrival: { from: 'demo', nation: 2, lang: l } }, first = draw(demo), asked = draw({ ...demo, guestWallet: true });
    assert.deepEqual([starts(first).length, /MetaMask|Suiet|Rabby/.test(first), /data-act="guest-wallet"/.test(first)], [1, false, true], l);
    assert.deepEqual([starts(asked).length, lines(asked), keys(asked), /data-act="guest-wallet"/.test(asked)], [1, [], KEYS, false], l);
  }
  setLang('ja');
});

// (launch-lane7, 2026-12-30) Who used a key app of their own here and comes back while it cannot be used got that newcomer's start: one press gave one person two villages, and no key led back to the first.
// (From the page's start on, with stand-in apps: web-frontier-come-back.test.mjs. In a browser: screens/w4-sideways.screen.mjs.)
const NET = 'このネットワーク（solana:devnet）に対応していません', NOPAGE = 'このページからは使えません';
test('who used a key app here before and comes back without it: read from the name this browser keeps; never for one of the page\'s own keys, nor while another app can be used', () => {
  const app = (name, why = null) => ({ name, why }), own = app(RW.BROWSER_KEY_NAME), mm = app('MetaMask', NET), read = (list, last = 'Phantom') => RW.appBefore(list, last);
  for (const [list, why] of [[[], 'gone'], [[mm], 'gone'], [[own], 'gone'], [[own, mm], 'gone'], [[app('Phantom', NET)], 'net'], [[mm, own, app('Phantom', NET)], 'net'], [[app('Phantom', '取引の署名に対応していません')], 'no'], [[app('Phantom', NOPAGE)], 'no'],
    [[app('Phantom', NOPAGE), app('Phantom', NET)], 'net'], [[app('Phantom', NET), app('Phantom', NOPAGE)], 'net']]) assert.deepEqual(read(list), { name: 'Phantom', why }, JSON.stringify(list));   // (the last two: an app that is there twice, once for another chain)
  // the app itself, or another that can be used: the choice among them, as before; no list yet: nothing is said yet
  for (const list of [[app('Phantom')], [mm, app('Phantom')], [app('Solflare')], [app('Phantom', NET), app('Solflare')], [app('Phantom', NOPAGE), app('Phantom')], null, undefined]) assert.equal(read(list), null, JSON.stringify(list));
  for (const last of [null, undefined, '']) assert.equal(RW.appBefore([mm], last), null, 'nobody was here');
  // every name the page gives a key of its own, wherever one is defined
  const files = readdirSync(new URL('../../permutation-server/web/', import.meta.url), { recursive: true }).filter(f => f.endsWith('.mjs')), names = files.flatMap(f => [...web(f).matchAll(/export const \w+_(?:WALLET|KEY)_NAME = (['`])(.+?)\1/g)].map(m => m[2].replace('${EPHEMERAL_WALLET_NAME}', 'Local Play Wallet (memory only)')));
  assert.deepEqual(names.sort(), ['Dev Wallet (localnet)', 'Local Play TEST Wallet (kept in this browser)', 'Local Play Wallet (memory only)', 'Local Play Wallet (memory only) — co-op records only', RW.BROWSER_KEY_NAME]);
  for (const last of names) for (const list of [[], [mm]]) assert.equal(RW.appBefore(list, last), null, last);
  // (2026-12-31) by the demo's link they are told of while an app can be used too, theirs (`why` null) or another; by any other way in, and whoever has no name of an app kept here, as before
  const demo = { from: 'demo', nation: 3, lang: 'ja' }, by = (list, last = 'Phantom', from = demo) => RW.appBefore(list, last, from);
  for (const [list, why] of [[[app('Phantom')], null], [[mm, app('Phantom'), own], null], [[app('Phantom', NOPAGE), app('Phantom')], null], [[app('Phantom', NET), app('Phantom')], null], [[app('Solflare')], 'gone'], [[app('Phantom', NET), app('Solflare')], 'net'], [[app('Solflare'), app('Phantom', NOPAGE)], 'no']]) {
    assert.deepEqual(by(list), { name: 'Phantom', why, any: true }, JSON.stringify(list));
    for (const from of [null, {}, { from: 'x', nation: 1 }]) assert.equal(by(list, 'Phantom', from), null, 'not by the demo\'s link'); for (const last of [...names, null, '']) assert.equal(by(list, last), null, String(last));
  }
  for (const list of [[], [mm], [own, mm], [app('Phantom', NET)], [app('Phantom', NOPAGE)]]) assert.deepEqual(by(list), read(list), 'none can be used: the same with the link and without'); for (const list of [null, undefined]) assert.equal(by(list), null);
});
test('that person is no newcomer, from the demo either, where one can start without an app or nobody knows yet; elsewhere as before', () => {
  const before = { name: 'Phantom', why: 'net' }, arrival = { from: 'demo', nation: 3, lang: 'ja' }, pays = { sponsored: true, wallets: 0, before }, back = { show: false, back: before };
  for (const o of [pays, { ...pays, sponsor: { open: true } }, { ...pays, sponsor: { open: false, code: 'SponsorCapReached' } }, { ...pays, arrival }, { ...pays, sponsored: false, pending: true }, { ...pays, sponsored: false, pending: true, arrival }]) assert.deepEqual(RW.guestEntry(o), back, JSON.stringify(o));
  for (const o of [{ sponsored: false }, { wallet: { address: 'w' } }, { joined: true }, { mode: 'spectate' }, { localPlay: {} }, { sample: {} }]) assert.deepEqual(RW.guestEntry({ ...pays, ...o }), { show: false }, JSON.stringify(o));
  assert.deepEqual(RW.guestEntry({ ...pays, sponsored: false, arrival }), RW.guestEntry({ arrival, wallets: 0 }), 'from the demo to a world that does not pay');
  for (const o of [{}, { arrival }, { sponsor: { open: true } }]) assert.deepEqual(RW.guestEntry({ ...pays, ...o, before: null }), RW.guestEntry({ sponsored: true, wallets: 0, ...o }), 'everybody else');
});
test('their card: which app it is and what to do, "Reload" first and "Begin anew without it" under it, no start; the nations stay; without a word a visitor may not read', () => {
  const app = '<i>Phantom', kept = '&lt;i&gt;Phantom', mm = { name: 'MetaMask', why: NET }, pays = { ...base, devnetPlay: { sponsoredJoin: true, sponsoredVillage: true }, sponsor: { open: true, left: null, code: null }, joinDraft: { faction: 2 } }, draw = o => String(renderNations({ ...pays, ...o }));
  const text = s => s.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(), card = page => page.slice(page.indexOf('<div class="nation-confirm')), says = page => [.../<div class="nc-text" role="status">([\s\S]*?)<\/div>/.exec(page)[1].matchAll(/<(strong|span) class="(nc-[a-z]+)">([\s\S]*?)<\/\1>/g)].map(m => `${m[2]}|${text(m[3])}`);
  const keys = page => [...card(page).matchAll(/<button type="button" class="([^"]*)" data-act="([^"]*)"([^>]*)>([\s\S]*?)<\/button>/g)].filter(m => /^(?:reload|guest-|connect)/.test(m[2])).map(m => `${m[1]}|${m[2]}|${text(m[4])}${m[3].trim() && `|${m[3].trim()}`}`), off = page => [...page.matchAll(/<p class="nc-early nc-guest-off">([^<]*)<\/p>/g)].map(m => m[1]);
  for (const l of ['ja', 'en']) {
    setLang(l); const en = l === 'en', RELOAD = `btn primary nc-btn|reload|${en ? 'Reload' : '読み込み直す'}`, ANEW = `btn small nc-guest-alt|guest-anew|${en ? `Begin anew without ${kept}` : `${kept} を使わずに新しく始める`}|aria-describedby="nc-anew"`;
    // (right under that key, and read out with it: what becomes of a village they had, if they had one, and that no key here leads back to it; docs/frontier/PLAY-DEVNET says the same)
    const under = page => /data-act="guest-anew"[^>]*>[^<]*<\/button>\s*<p class="nc-early" id="nc-anew">([^<]*)<\/p>/.exec(page)?.[1] ?? null, KEPT = en ? 'If you had a village, beginning anew does not remove it, but this browser then has no button back to it.' : '前の村があれば、新しく始めても消えません。ただし、このブラウザには、そこへ戻るボタンがなくなります。';
    const OPEN = en ? `Open ${kept}, then reload the page.` : `${kept} を開いてから、ページを読み込み直してください。`, FIRST = { gone: en ? `You used ${kept} here before. It is not found now.` : `前に使っていた ${kept} が、いまは見つかりません。`, net: en ? `You used ${kept} here before. It is not on devnet now.` : `前に使っていた ${kept} が、いまは devnet になっていません。`,
      no: en ? `You used ${kept} here before. It cannot be used from this page now.` : `前に使っていた ${kept} が、いまはこのページから使えません。` }, THEN = { gone: OPEN, no: OPEN, net: en ? 'Switch it to devnet, then reload the page.' : 'devnet に切り替えてから、ページを読み込み直してください。' };
    const OFF = name => (en ? `${name} cannot be used: ${NET}` : `${name}は使えません：${NET}`);
    for (const [why, list, want] of [['gone', [], []], ['gone', [mm], [OFF('MetaMask')]], ['net', [{ name: app, why: NET }], []], ['net', [mm, { name: app, why: NET }, { name: app, why: NOPAGE }], [OFF('MetaMask')]], ['no', [{ name: app, why: 'x' }], [en ? `${kept} cannot be used: x` : `${kept}は使えません：x`]]]) {
      const page = draw({ walletList: list, appBefore: { name: app, why } }), at = `${l} ${why} ${list.length}`;
      assert.deepEqual([says(page), keys(page), off(page)], [[`nc-name|${FIRST[why]}`, `nc-pitch|${THEN[why]}`], [RELOAD, ANEW], want], at); assert.doesNotMatch(page, /guest-join|guest-wallet|nc-guest-hi|join-go/, at); assert.equal(under(page), KEPT, at);
      assert.deepEqual(scanForbidden([{ text: text(page) }]).map(h => h.match), [], at); assert.equal((page.match(/class="banner-pick/g) ?? []).length, (draw({ walletList: [] }).match(/class="banner-pick/g) ?? []).length, `${at}: the nations`);
    }
    // where an app keeps its network, when the page knows it (web/wallet.mjs DEVNET_HINTS): under the two sentences
    assert.deepEqual(says(draw({ walletList: [], appBefore: { name: app, why: 'net', how: () => 'its settings' } })), [`nc-name|${FIRST.net}`, `nc-pitch|${THEN.net}`, 'nc-title|its settings']);
    // until the gateway has said whether one can begin here without an app: the waiting line in the second key's place; and no nation chosen, or a full day: the same sentence
    const wait = draw({ walletList: [], devnetPlay: undefined, devnetPlayPending: true, sponsor: undefined, appBefore: { name: app, why: 'gone' } }); assert.deepEqual([says(wait)[0], keys(wait)], [`nc-name|${FIRST.gone}`, [RELOAD]]); assert.match(card(wait), en ? /<p class="nc-early" role="status">Preparing to join…<\/p>/ : /<p class="nc-early" role="status">参加の準備をしています…<\/p>/); assert.doesNotMatch(wait, /nc-anew/);
    for (const o of [{ joinDraft: {} }, { sponsor: undefined }, { arrival: { from: 'demo', nation: 2, lang: l } }]) { const page = draw({ walletList: [], appBefore: { name: app, why: 'gone' }, ...o }); assert.deepEqual([says(page)[0], keys(page)], [`nc-name|${FIRST.gone}`, [RELOAD, ANEW]], JSON.stringify(o)); }
    // (2026-12-31) while nobody can begin without an app — the day's places are used up, or it could not be read — that is said right under the small key, in the words of the card that comes after it, and read out with the key; nothing else changes
    const shut = page => /data-act="guest-anew" aria-describedby="nc-shut nc-anew">[^<]*<\/button>\s*<p class="nc-early" id="nc-shut" role="status">([^<]*)<\/p><p class="nc-early" id="nc-anew">/.exec(page)?.[1] ?? null, under2 = page => /<p class="nc-early" role="status">([^<]*)<\/p>/.exec(card(page))?.[1] ?? null;
    for (const [sponsor, word] of [[{ open: false, left: 0, code: 'SponsorCapReached' }, en ? /come back tomorrow/ : /明日また来てください。$/], [{ open: false, left: null, code: 'SponsorOff' }, en ? /not open/ : /まだ開いていません。/]]) {
      const page = draw({ walletList: [], appBefore: { name: app, why: 'gone' }, sponsor }), then = draw({ walletList: [], appBefore: null, sponsor }); assert.match(shut(page), word); assert.equal(shut(page), under2(then), 'as after the small key');
      assert.deepEqual([says(page)[0], keys(page)], [`nc-name|${FIRST.gone}`, [RELOAD, ANEW.replace('"nc-anew"', '"nc-shut nc-anew"')]], word); assert.deepEqual(scanForbidden([{ text: text(page) }]).map(h => h.match), []);
    }
    // a world that starts nobody without an app: the choice of a key, as before; and "begin anew" (controller.mjs takes `appBefore` away): the newcomer's card, letter for letter
    const unpaid = { walletList: [mm], devnetPlay: null, sponsor: undefined }; assert.equal(draw({ ...unpaid, appBefore: { name: app, why: 'gone' } }), draw(unpaid)); assert.match(draw(unpaid), /data-act="connect" data-i="0" disabled/);
    assert.match(draw({ walletList: [mm], appBefore: null }), /data-act="guest-join"/); assert.equal(draw({ walletList: [mm], appBefore: null }), draw({ walletList: [mm] })); assert.doesNotMatch(draw({ walletList: [mm] }), /nc-anew/);
  }
  setLang('ja');
});
// (2026-12-31) By the demo's link, while an app can be used: they read "Welcome from the demo" and one press gave them a second village; their own app stood unnamed behind a small key. (From the page's start on: web-frontier-come-back.test.mjs.)
test('the same person by the demo\'s link while an app can be used: their card: that they used it here before, "choose your key" first, all the apps in its place once it is pressed, "begin anew" under it, and no start', () => {
  const app = '<i>Phantom', kept = '&lt;i&gt;Phantom', mine = { name: app, why: null }, sol = { name: 'Solflare', why: null }, off = { name: app, why: NET }, mm = { name: 'MetaMask', why: NET };
  const pays = { ...base, devnetPlay: { sponsoredJoin: true, sponsoredVillage: true }, sponsor: { open: true, left: null, code: null }, joinDraft: { faction: 2 } }, draw = o => String(renderNations({ ...pays, ...o }));
  const text = s => s.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(), card = page => page.slice(page.indexOf('<div class="nation-confirm')), says = page => [.../<div class="nc-text" role="status">([\s\S]*?)<\/div>/.exec(page)[1].matchAll(/<(strong|span)[^>]*>([\s\S]*?)<\/\1>/g)].map(m => text(m[2]));
  const keys = page => [...card(page).matchAll(/<button type="button" class="([^"]*)" data-act="([^"]*)"([^>]*)>([\s\S]*?)<\/button>/g)].filter(m => /^(?:reload|guest-|connect)/.test(m[2])).map(m => `${m[1]}|${m[2]}|${text(m[4])}${/disabled/.test(m[3]) ? '|off' : ''}`);
  for (const l of ['ja', 'en']) {
    setLang(l); const en = l === 'en', arrival = { from: 'demo', nation: 2, lang: l }, ANEW = `btn small nc-guest-alt|guest-anew|${en ? `Begin anew without ${kept}` : `${kept} を使わずに新しく始める`}`, CHOOSE = `btn primary nc-btn|guest-keys|${en ? 'Choose your key' : '自分の鍵を選ぶ'}`;
    const ASK = en ? [`You used ${kept} here before.`, 'To begin, choose your key first.'] : [`前に ${kept} を使っていました。`, '始めるには、先に自分の鍵を選びます。'], GONE = en ? [`You used ${kept} here before. It is not found now.`, `Open ${kept}, then reload the page.`] : [`前に使っていた ${kept} が、いまは見つかりません。`, `${kept} を開いてから、ページを読み込み直してください。`];
    for (const [why, walletList, words, list] of [[null, [mm, mine], ASK, ['0|MetaMask|off', `1|${kept}`]], ['gone', [sol], GONE, ['0|Solflare']], ['net', [off, sol], null, [`0|${kept}|off`, '1|Solflare']]]) {
      const o = { walletList, arrival, appBefore: { name: app, why, any: true } }, page = draw(o), asked = draw({ ...o, guestWallet: true }), at = `${l} ${why}`;
      if (words) assert.deepEqual(says(page), words, at); assert.deepEqual(says(asked), says(page), at); assert.deepEqual(keys(page), [CHOOSE, ANEW], at); assert.doesNotMatch(page + asked, /guest-join|nc-guest-hi|nc-guest-off|join-go/, at); assert.match(page, /id="nc-anew"/);
      assert.deepEqual([[...card(asked).matchAll(/data-act="connect" data-i="(\d)" (disabled)?>([^<]*(?:&lt;[^<]*)?)<\/button>/g)].map(m => `${m[1]}|${m[3]}${m[2] ? '|off' : ''}`), keys(asked).at(-1)], [list, ANEW], at);
      for (const p of [page, asked]) { assert.deepEqual(scanForbidden([{ text: text(p.replaceAll(NET, '')) }]).map(h => h.match), [], at); assert.equal((p.match(/aria-pressed="true"/g) ?? []).length, 1, `${at}: the nation of the demo stays chosen`); }
      // until the gateway has answered: their key can be chosen, and the waiting line stands where "begin anew" will be; once they have asked for that (controller.mjs takes `appBefore` away): the card of a visitor from the demo, letter for letter
      const wait = draw({ ...o, devnetPlay: undefined, devnetPlayPending: true, sponsor: undefined }); assert.deepEqual(keys(wait), [CHOOSE], at); assert.match(card(wait), en ? /Preparing to join…/ : /参加の準備をしています…/);
      assert.match(draw({ ...o, appBefore: null }), /nc-guest-hi[\s\S]*data-act="guest-join" >/, at); assert.equal(draw({ ...o, sponsor: { open: false, left: 0, code: 'SponsorCapReached' } }).includes('id="nc-shut"'), true, at);
    }
    // a name that leaves no room for both lines in a small window on a computer (measured there: from 44 letters without a space on): only the asking, where the other states, which have to say what became of the app, still say all
    const named = (name, why, walletList) => says(draw({ walletList, arrival, appBefore: { name, why, any: true } })), told = name => [en ? `You used ${name} here before.` : `前に ${name} を使っていました。`, ASK[1]];
    for (const name of ['MetaMask Flask Developer Preview', 'W'.repeat(40), 'あ'.repeat(20)]) assert.deepEqual(named(name, null, [{ name, why: null }]), told(name), name);
    for (const name of ['W'.repeat(41), 'あ'.repeat(21), `${'W'.repeat(39)}あ`]) { assert.deepEqual(named(name, null, [{ name, why: null }]), [ASK[1]], name); assert.deepEqual([named(name, 'gone', [sol]).length, named(name, 'gone', [sol])[0].includes(name)], [2, true], name); }
  }
  setLang('ja');
});
// (2026-12-31: whose name the browser keeps after a start that was refused: controller.mjs `appThen`, web-frontier-come-back.test.mjs)
test('a start after which the key has no village for certain: only what the relay refuses before it sends, and not because this key has had one already', () => {
  const no = (httpStatus, code) => RW.nothingLeft({ ok: false, httpStatus, code });
  for (const [status, code] of [[429, 'SponsorDailyCount'], [429, 'RateLimited'], [503, 'SponsorOff'], [503, 'OperatorLowFunds'], [400, 'SimulationFailed'], [403, 'SponsorIpLimit'], [404, 'HTTP404']]) assert.equal(no(status, code), true, code);
  for (const [status, code] of [[409, 'AlreadyDone'], [409, 'AlreadyJoined'], [409, 'LocalActAlreadyJoined'], [429, 'SponsorWalletLimit'], [429, 'SponsorGuestLimit']]) assert.equal(no(status, code), false, `${code}: it has had one`);
  for (const [status, code] of [[0, 'network'], [502, 'HTTP502'], [503, 'RelayPending'], [503, 'Unavailable'], [504, 'RelayOutcomeUnknown'], [409, 'Duplicate'], [409, 'AlreadyProcessed'], [200, 'Unconfirmed'], [undefined, 'InFlight']]) assert.equal(no(status, code), false, code);
  for (const r of [undefined, null, { ok: true }, { ok: true, httpStatus: 200 }, { busy: true, text: 'x' }, { ok: false, httpStatus: 400, code: 'x', sent: true }]) assert.equal(RW.nothingLeft(r), false, JSON.stringify(r));
});
test('an app that cannot be used from this page is said to be so once', () => {
  const pays = { ...base, devnetPlay: { sponsoredJoin: true, sponsoredVillage: true }, sponsor: { open: true, left: null, code: null }, joinDraft: { faction: 2 } }, line = why => /<p class="nc-early nc-guest-off">([^<]*)<\/p>/.exec(String(renderNations({ ...pays, walletList: [{ name: 'Keyring', why }, { name: 'Suiet', why }] })))[1];
  setLang('ja'); assert.equal(line(NOPAGE), 'Keyring・Suietは、このページからは使えません');
  setLang('en'); assert.equal(line(L`このページからは使えません`), 'Keyring, Suiet cannot be used from this page');
  setLang('ja'); assert.match(web('wallet.mjs'), new RegExp(`return \\(\\) => L\`${NOPAGE}\`;`), 'the reason, as web/wallet.mjs `unsupported` gives it'); assert.match(web('wallet.mjs'), /return \(\) => L`このネットワーク（\$\{chain\}）に対応していません`;/);
});

test('guestJoin: open (once wired) enables "Join <nation>"; a nation not the demo\'s, or none, changes the welcome; the cap says come back tomorrow', () => {
  setLang('en');
  const pick = { faction: 2, name: 'Cinder' };
  const open = String(guestJoin({}, { show: true, nation: 2, open: true, asking: false, why: null, walletShown: false }, pick));
  assert.match(open, /data-guest-entry="open"/);
  assert.doesNotMatch(open, /data-act="guest-join" disabled/);
  assert.match(open, /Nothing to install: the people who run/);
  assert.match(String(guestJoin({}, { show: true, nation: 2, open: true }, pick, true)), /data-act="guest-join" disabled/, 'busy');
  assert.match(String(guestJoin({}, { show: true, nation: 2, open: true }, null)), /data-act="guest-join" disabled/, 'no nation picked');
  assert.match(String(guestJoin({}, { show: true, nation: 4, open: false, why: 'NotYet' }, pick)), /<p class="nc-guest-hi">Welcome from the demo\.<\/p>/, 'another nation picked: no "as in the demo"');
  assert.match(String(guestJoin({}, { show: true, nation: 4, open: false, why: 'NotYet' }, null)), /Welcome from the demo\. Choose a banner\./);
  assert.match(String(guestJoin({}, { show: true, nation: 2, open: false, why: '"><img src=x onerror=alert(1)>' }, pick)), /data-guest-why="&quot;&gt;&lt;img/, 'escaped, whatever the code');
  assert.match(String(guestJoin({}, { show: true, nation: 2, open: false, why: 'SponsorCapReached' }, pick)), /come back tomorrow/);
  assert.match(String(guestJoin({}, { show: true, nation: 2, asking: true }, pick)), /data-guest-entry="asking"/);
  setLang('ja');
});

test('the title: the demo\'s "Join the real world" line under the one button, only when given', () => {
  for (const l of ['ja', 'en']) {
    setLang(l);
    const href = RW.bridgeHref(LIVE, { nation: 0, lang: l });
    const on = String(titleRender({ mode: 'play', real: href }));
    assert.ok(on.includes(`<a class="intro-real" href="${href.replaceAll('&', '&amp;')}" data-real-world="title">`), 'the bridge address, escaped');
    assert.match(on, l === 'en' ? /Join the real world/ : /本物の世界に参加する/);
    assert.ok(on.indexOf('intro-go') < on.indexOf('intro-real'), 'under the one button');
    assert.doesNotMatch(String(titleRender({ mode: 'play' })), /intro-real/);
  }
  setLang('ja');
});

test('the demo\'s three places: the title (app renderIntro), the tag\'s live link and the result screen use the bridge address', async () => {
  const app = web('frontier/app.mjs');
  assert.match(app, /title\.render\(\{ mode: FS\.mode, live: introLive\(\), stage, real: demoBridge\(\) \}\)/);
  assert.match(app, /<a class="sample-live" href="\$\{demoBridge\(\) \?\? live\}"/);
  assert.match(app, /FS\.mode = cfg\.mode;\n\s+takeArrival\(\);/, 'the arrival is read before anything renders');
  assert.match(app, /e\.key === 'Enter' && e\.target\?\.closest\?\.\('\.intro-real'\)\) return;/, 'Enter on the link follows it');
  const hud = await import('../demo/src/goalhud.mjs');
  setLang('en');
  const FS = { sample: { demo: { live: LIVE } }, citizen: { faction: 5 } };
  assert.equal(hud.realHref(FS, 2), `${LIVE}#wylls-from=demo&nation=2&lang=en`, 'the result\'s player');
  assert.equal(hud.realHref(FS), `${LIVE}#wylls-from=demo&nation=5&lang=en`, 'else the guest\'s citizen');
  assert.equal(hud.realHref({ sample: { demo: { live: '' } } }), null, 'no --live-url: no button');
  assert.equal(hud.realHref({ sample: { demo: { live: 'http://x.example/' } } }), null);
  assert.equal(hud.realHref({ sample: {} }), null, 'not the demo');
  const box = hud.realWorldHtml(hud.realHref(FS, 2));
  assert.match(box, /<div class="dr-real" data-real-world="result"><p>The same six nations, shared with other rulers, in a world that never ends\.<\/p><button type="button" class="dr-real-go" data-dr="real" data-real-href="https:\/\/play\.example\.org\/frontier\/frontier\/#wylls-from=demo&amp;nation=2&amp;lang=en">Join the real world<\/button><\/div>/);
  // the press: the bridge address in this tab; nothing for any other press or a non-https address
  const went = [], loc = { assign: u => went.push(u) };
  const press = (href, inResult = true) => ({ prevented: false, preventDefault() { this.prevented = true; }, target: { closest: sel => (sel === '#demo-result [data-real-href]' && inResult ? { getAttribute: () => href } : null) } });
  const ev = press(hud.realHref(FS, 2));
  assert.equal(hud.realGo(ev, loc), true);
  assert.deepEqual(went, [`${LIVE}#wylls-from=demo&nation=2&lang=en`]);
  assert.equal(ev.prevented, true);
  assert.equal(hud.realGo(press('javascript:alert(1)'), loc), false);
  assert.equal(hud.realGo(press(LIVE, false), loc), false, 'not a press on the result screen\'s button');
  assert.equal(went.length, 1);
  assert.equal(hud.realWorldHtml(null), '');
  setLang('ja');
  assert.match(hud.realWorldHtml(hud.realHref(FS, 2)), /本物の世界に参加する/);
  const src = demoSrc('src/goalhud.mjs');
  assert.match(src, /<\/div>\$\{realWorldHtml\(realHref\(FS, m\.player\), t\)\}<\/div>`;/, 'after the result\'s two buttons');
  assert.match(src, /b\.querySelectorAll\('button:not\(\[disabled\]\)'\)/, 'a button: in the result screen\'s Tab ring as it is');
  assert.match(src, /doc\.addEventListener\('click', e => \{ realGo\(e\); \}\);/);
});

test('the words: EN for every new line; no crypto words for the guest, no "season", nobody called an AI', async () => {
  const keys = ['本物の世界に参加する', '体験版からようこそ。体験版と同じ{0}を選んであります。ほかの旗を押せば変えられます。', '体験版からようこそ。旗を一つ選んでください。', '体験版からようこそ。', '準備なしで参加できるか確かめています…',
    'インストールもいりません。参加の手続きは運営が引き受けます。', '今日の分の、準備なしの参加はいっぱいになりました。明日また来てください。', '国を選ぶだけで始められます。最初の村の場所は自動で決まります。',
    'あなたの鍵は、このブラウザが作って覚えておきます。同じブラウザで開けば、続きから遊べます。'];
  // (the other way in — a key the guest already has — is said without the word "wallet" too: r0ze 2026-12-24 Q-P1AO-5, "key")
  const fallback = ['準備なしの参加は、まだ開いていません。開くまでは、自分の鍵を使って参加できます。', '代わりに自分の鍵で参加する', '自分の鍵で参加する：'];
  for (const k of [...keys, ...fallback]) assert.ok(typeof EN[k] === 'string' && EN[k].length, `EN for ${k}`);
  const hud = await import('../demo/src/goalhud.mjs');
  setLang('en'); const en = hud.realWorldHtml('https://x.example/');
  setLang('ja'); const ja = hud.realWorldHtml('https://x.example/');
  const guestJa = [...keys, ja].join(' '), guestEn = [...keys.map(k => EN[k]), en].join(' ');
  assert.doesNotMatch(guestEn, /\b(season|AI|wallet|crypto|token|SOL|NFT|chain|devnet|blockchain)\b|\bsign(?!-up)(ed|ing)?\b/i);
  assert.doesNotMatch(guestJa, /ウォレット|シーズン|季|AI|ＡＩ|暗号|トークン|チェーン|SOL|NFT|署名|devnet/);
  assert.doesNotMatch([...fallback.map(k => EN[k])].join(' '), /\b(season|AI|wallet|connect|crypto|token|SOL|devnet)\b/i);
  assert.doesNotMatch(fallback.join(' '), /ウォレット|接続|サインアップ/);
});

test('the page code: arrival → language and nation; the wallet one press away; no network ask while the walletless Join is not wired', async () => {
  const app = web('frontier/app.mjs');
  assert.match(app, /'guest-wallet': \(\) => \{ FS\.guestWallet = true; invalidate\('panel'\); \},/);
  assert.match(app, /if \(GUEST_JOIN_READY && FS\.sponsor === undefined && !FS\.wallet\) \{/);
  assert.match(app, /ACTIONS\['pick-faction'\]\?\.\(\{ f: String\(n\) \}\)/, 'the controller\'s own pick: the land is read as for a press');
  const { takeArrival, demoBridge } = await import('../../permutation-server/web/frontier/app.mjs');
  const { FS } = await import('../../permutation-server/web/frontier/fstate.mjs');
  const { lang } = await import('../../permutation-server/web/lang.mjs');
  setLang('ja');
  const replaced = [];
  const hist = { state: { s: 1 }, replaceState: (st, _t, url) => replaced.push([st, url]) };
  const a = takeArrival({ hash: '#wylls-from=demo&nation=3&lang=en', href: `${LIVE}?x=1#wylls-from=demo&nation=3&lang=en` }, hist);
  assert.deepEqual(a, { from: 'demo', nation: 3, lang: 'en' });
  assert.deepEqual(FS.arrival, a);
  assert.equal(lang(), 'en', 'the demo\'s language');
  assert.deepEqual(replaced, [[{ s: 1 }, `${LIVE}?x=1`]], 'the fragment leaves the address bar');
  delete FS.arrival;
  assert.equal(takeArrival({ hash: '#owner=abc', href: `${LIVE}#owner=abc` }, hist), null, 'another fragment is left alone');
  assert.equal(replaced.length, 1);
  assert.equal(FS.arrival, undefined);
  assert.equal(demoBridge({ sample: { demo: { live: LIVE } }, joinDraft: { faction: 4 } }), `${LIVE}#wylls-from=demo&nation=4&lang=en`);
  assert.equal(demoBridge({ sample: null }), null);
  setLang('ja');
});
