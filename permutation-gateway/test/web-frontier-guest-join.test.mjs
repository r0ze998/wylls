// p2-w4-guest-join-jp-audit (r0ze 2026-12-24: Q-P2F5-1 (a), Q-P2F5-2, Q-P1AO-5, Q-P1AO-6): World 4's nation screen for a
// visitor with NO key app — a working Start (the browser key, fbrowserkey.mjs) instead of a dead end — and the join
// screen's words: none of `wallet` / `connect` / `sign-up`, in English or in Japanese (ウォレット / サインアップ / 接続 as
// a wallet prompt), by the first-5-minute audit's own scanner (scripts/ci/first5-audit-lib.mjs `scanForbidden`).
// Rendering and source text only: no key is made, nothing is signed, nothing is sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderNations, guestOf, guestJoin, render } from '../../permutation-server/web/frontier/screens/join.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { BROWSER_KEY_NAME, GUEST_JOIN_READY } from '../../permutation-server/web/frontier/realworld.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { scanForbidden } from '../../scripts/ci/first5-audit-lib.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
/** What a player can read of a rendered piece: its text, and its title / aria-label / placeholder / alt (as the audit reads a page). */
function readable(html) {
  const s = String(html), attrs = [...s.matchAll(/\s(?:title|aria-label|placeholder|alt)="([^"]*)"/g)].map(m => m[1]);
  return [s.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, '\n'), ...attrs].join('\n').replace(/&[a-z]+;/g, ' ');
}
const forbidden = html => scanForbidden([{ text: readable(html) }]).map(h => `${h.word}:${h.match}`);

// World 4 as the page reads it: a verified devnet play whose gateway pays the Join, the first village and act fees
const W4 = { sponsoredJoin: true, sponsoredVillage: true, sponsoredActs: ['Harvest', 'Build', 'Train', 'Muster'] };
const base = { mode: 'play', clock: { genesisTs: 1000 }, chain: { now: () => 2000 }, season: { programVersion: 3 }, overviews: new Map(), devnetPlay: W4 };
const OPEN = { open: true, left: null, code: null };
const each = fn => { for (const l of ['en', 'ja']) { setLang(l); fn(l); } setLang('ja'); };

test('World 4, no key app: choosing a nation offers a working Start at once (the guest entry, open) — no dead end, no list, no forbidden word', () => {
  assert.equal(GUEST_JOIN_READY, true);
  each(l => {
    const fs = { ...base, walletList: [], sponsor: OPEN, joinDraft: { faction: 2 } };
    assert.deepEqual(guestOf(fs), { show: true, nation: null, asking: false, open: true, why: null, walletShown: false, arrived: false, wallets: 0 });
    const page = String(renderNations(fs));
    assert.match(page, /data-guest-entry="open"/);
    const go = page.match(/<button[^>]*data-stable="join-go"[^>]*>/g);
    assert.equal(go?.length, 1, 'one start control');
    assert.match(go[0], /data-act="guest-join"/); assert.doesNotMatch(go[0], /disabled/, 'it can be pressed');
    assert.match(page, l === 'en' ? /Nothing to install/ : /インストールもいりません/);
    assert.match(page, l === 'en' ? /This browser makes your key and keeps it\./ : /あなたの鍵は、このブラウザが作って覚えておきます。/);
    assert.match(page, l === 'en' ? /Just choose a nation to begin\./ : /国を選ぶだけで始められます。最初の村の場所は自動で決まります。/);
    assert.doesNotMatch(page, /data-act="connect"|data-act="guest-wallet"|class="nc-wallet"|nc-guest-hi/, 'no key list, no "use your own key" (none was found), no demo welcome');
    assert.deepEqual(forbidden(page), [], `${l}: the first-5-minute audit's words`);
    // no nation chosen yet: the same entry, the button waits for the choice
    const none = String(renderNations({ ...base, walletList: [], sponsor: OPEN }));
    assert.match(none, /data-act="guest-join" disabled/); assert.deepEqual(forbidden(none), [], l);
  });
});

test('World 4, no key app: while the relay is asked, and when today\'s free starts are used up, the button waits and says why — in plain words', () => {
  each(l => {
    const asking = String(renderNations({ ...base, walletList: [], joinDraft: { faction: 2 } }));
    assert.match(asking, /data-guest-entry="asking"/); assert.match(asking, /data-act="guest-join" disabled/);
    assert.match(asking, l === 'en' ? /Checking whether you can join without any setup…/ : /準備なしで参加できるか確かめています…/);
    const full = String(renderNations({ ...base, walletList: [], sponsor: { open: false, left: null, code: 'SponsorCapReached' }, joinDraft: { faction: 2 } }));
    assert.match(full, /data-guest-entry="closed"/); assert.match(full, /data-guest-why="SponsorCapReached"/); assert.match(full, /data-act="guest-join" disabled/);
    assert.match(full, l === 'en' ? /come back tomorrow/ : /明日また来てください/);
    const closed = String(renderNations({ ...base, walletList: [], sponsor: { open: false, left: null, code: 'SponsorClosed' }, joinDraft: { faction: 2 } }));
    assert.match(closed, l === 'en' ? /you can join with your own key/ : /自分の鍵を使って参加できます/);
    for (const page of [asking, full, closed]) { assert.doesNotMatch(page, /nc-guest-key/, 'the key line stands only with an open Start'); assert.deepEqual(forbidden(page), [], l); }
  });
});

test('who gets the guest entry: only a visitor with no key app on a world that pays; the browser\'s own key is not a key app; everyone else sees their own screen', () => {
  setLang('en');
  const draft = { joinDraft: { faction: 2 } };
  // the page has not listed the keys yet (null): nothing is concluded
  assert.equal(guestOf({ ...base, sponsor: OPEN }).show, false);
  // a key app is there: the ordinary choice, reworded
  const apps = String(renderNations({ ...base, walletList: [{ name: 'Phantom', why: null }, { name: BROWSER_KEY_NAME, why: null }], sponsor: OPEN, ...draft }));
  assert.doesNotMatch(apps, /data-guest-entry/);
  assert.match(apps, /To begin, choose your key first\./);
  assert.match(apps, /<button type="button" class="btn" data-act="connect" data-i="0" >Phantom<\/button>/);
  assert.match(apps, new RegExp(`data-i="1" >${BROWSER_KEY_NAME}<`), 'a kept browser key that was offered again is a key to choose like the others');
  // only the browser's own key was offered before (a returning guest who let go of it): still the guest entry
  const back = { ...base, walletList: [{ name: BROWSER_KEY_NAME, why: null }], sponsor: OPEN, ...draft };
  assert.equal(guestOf(back).wallets, 0); assert.match(String(renderNations(back)), /data-act="guest-join" >/);
  // a world that does not pay the first village, another cluster's page, local play, the demo, a spectator, a joined player
  for (const [why, fs] of [['no sponsorship', { ...base, devnetPlay: { sponsoredJoin: true, sponsoredVillage: false } }], ['no devnet play', { ...base, devnetPlay: null }], ['local play', { ...base, localPlay: {} }],
    ['the demo', { ...base, sample: { demo: {} } }], ['spectate', { ...base, mode: 'spectate' }], ['a citizen', { ...base, citizen: { faction: 1 } }], ['a key', { ...base, wallet: { address: 'w' } }]]) {
    assert.equal(guestOf({ ...fs, walletList: [], sponsor: OPEN }).show, false, why);
  }
  // a demo guest WITH a key app on World 4: the same open Start, and the other way in one press away
  const demo = String(renderNations({ ...base, walletList: [{ name: 'Phantom', why: null }], arrival: { from: 'demo', nation: 2, lang: 'en' }, sponsor: OPEN, ...draft }));
  assert.match(demo, /data-act="guest-join" >/); assert.match(demo, /Welcome from the demo\./); assert.match(demo, /data-act="guest-wallet">Join with your own key instead</);
  assert.deepEqual(forbidden(demo), []);
  setLang('ja');
});

test('the join screen\'s words: no forbidden word in any of its states, English and Japanese (key apps are named by their own names only)', () => {
  const key = { address: 'w' }, draft = { joinDraft: { faction: 1 } };
  const states = {
    'key app found, none chosen': { ...base, devnetPlay: null, walletList: [{ name: 'Lantern', why: null }], ...draft },
    'no key app, a devnet page still reading its gateway': { ...base, devnetPlay: undefined, devnetPlayPending: true, walletList: [], ...draft },
    'devnet, Join and first village paid': { ...base, wallet: key, ...draft },
    'devnet, Join paid': { ...base, devnetPlay: { sponsoredJoin: true }, wallet: key, ...draft },
    'devnet, nothing paid': { ...base, devnetPlay: {}, wallet: key, ...draft },
    'the browser key, joining': { ...base, wallet: key, browserKey: true, homeChoice: { busy: true }, ...draft },
    'the ordinary page with a key': { ...base, devnetPlay: null, wallet: key, ...draft },
    'local play': { ...base, devnetPlay: null, localPlay: {}, wallet: key, ...draft },
    'the candidates were dropped': { ...base, wallet: key, homeDropped: { why: 'context' }, ...draft },
    'guest from the demo, asked for the key list': { ...base, devnetPlay: null, walletList: [{ name: 'Lantern', why: null }], arrival: { from: 'demo', nation: 1, lang: 'en' }, guestWallet: true, ...draft },
  };
  each(l => { for (const [name, fs] of Object.entries(states)) assert.deepEqual(forbidden(renderNations(fs)), [], `${l}: ${name}`); });
  setLang('en');
  assert.match(String(renderNations(states['devnet, Join and first village paid'])), /After that your key signs each command once and pays its fees and rent/);
  assert.match(String(renderNations(states['the browser key, joining'])), /Just choose a nation to begin\. Your first village(?:'|&#39;)s place is chosen for you\./);
  assert.doesNotMatch(String(renderNations(states['the browser key, joining'])), /signs each command|pays its fees/, 'the browser key pays nothing: its note says so by saying nothing of fees');
  // a devnet page that has not read its gateway yet, no key app: a waiting line — never a flash of the key prompt
  const pending = String(renderNations(states['no key app, a devnet page still reading its gateway']));
  assert.match(pending, /<p class="nc-early" role="status" data-guest-entry="pending">Preparing to join…<\/p>/); assert.doesNotMatch(pending, /nc-wallet|data-stable="join-go"/);
  assert.doesNotMatch(String(renderNations({ ...states['no key app, a devnet page still reading its gateway'], walletList: [{ name: 'Lantern', why: null }] })), /data-guest-entry/, 'with a key app the ordinary choice stands at once');
  // the cards behind the nation choice: the key choice, the in-game key, the resident NFTs
  each(l => {
    const land = { stage: 'ticket', ticket: { sites: [], next: 0, bell: 1 } };
    assert.deepEqual(forbidden(render({ ...base, land, walletList: [{ name: 'Lantern', why: null }] })), [], `${l}: choose your key`);
    assert.deepEqual(forbidden(render({ ...base, devnetPlay: null, land, wallet: key, session: null })), [], `${l}: the in-game key card`);
    assert.deepEqual(forbidden(render({ ...base, wallet: key, nftsRead: { ok: false, code: 'HTTP503' } })), [], `${l}: the NFT list not read`);
    assert.deepEqual(forbidden(render({ ...base, wallet: key, resident: { asset: 'AssetAssetAsset' }, citizen: { faction: 1 } })), [], `${l}: playing an NFT`);
  });
  // the guest's own confirm, every state
  each(l => { for (const g of [{ open: true }, { asking: true }, { open: false, why: 'NotYet' }, { open: false, why: 'SponsorCapReached' }, { open: true, walletShown: true }, { open: true, wallets: 0 }, { open: true, arrived: false }]) {
    assert.deepEqual(forbidden(guestJoin({ walletList: [{ name: 'Lantern', why: null }] }, { show: true, nation: 2, ...g }, { faction: 2, name: 'Cinder' })), [], `${l}: ${JSON.stringify(g)}`);
  } });
});

test('the refusals a start can meet: each has its sentence, English and Japanese, with no forbidden word', () => {
  const codes = ['NoWallet', 'PickFaction', 'GuestJoinClosed', 'BrowserKeyNotPaid', 'BrowserKeyNoIndexedDB', 'BrowserKeyNoEd25519', 'BrowserKeyStoredKeyInvalid', 'BrowserKeyFailed', 'BrowserKeyScope', 'BrowserKeyCluster',
    'BrowserKeyAccount', 'BrowserKeyNotSigner', 'BrowserKeyNoPage', 'SponsoredActNoAnswer', 'SponsorClosed',
    'SponsorJoinOff', 'SponsorDailyCount', 'SponsorDailySol', 'SponsorWalletLimit', 'SponsorIpLimit', 'SponsorGuestLimit', 'SponsorBookUnavailable',
    'SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageUsed', 'SponsorVillageGuestUsed', 'SponsorVillageIpLimit', 'SponsorVillageBookUnavailable'];
  each(l => {
    for (const code of codes) {
      const t = failureText({ code });
      assert.ok(typeof t === 'string' && t.length > 8 && !t.includes(code), `${l} ${code}: its own sentence`);
      if (l === 'en') assert.doesNotMatch(t, /[぀-ヿ一-鿿]/, `${code}: English`);
      assert.deepEqual(scanForbidden([t]).map(h => h.match), [], `${l} ${code}: ${t}`);
    }
  });
  setLang('en');
  assert.match(failureText({ code: 'BrowserKeyNotPaid' }), /needs devnet SOL\. This browser's key holds none.*nothing was sent/);
  assert.match(failureText({ code: 'BrowserKeyNoIndexedDB' }), /cannot keep a key here \(a private window, perhaps\)/);
  setLang('ja');
});

test('the page code: Start makes the browser key the connected key, then goes on as the ordinary Start; an order the operator does not pay is refused before anything is built', () => {
  const ctl = web('frontier/controller.mjs'), app = web('frontier/app.mjs');
  assert.doesNotMatch(app, /'guest-join': \(\) => \{\}/, 'the stub is gone: the press reaches the controller');
  const i = ctl.indexOf("'guest-join': async () => {"), body = ctl.slice(i, ctl.indexOf('\n  },\n', i));
  assert.ok(i > 0 && body.length < 3_000, 'controller.mjs guest-join');
  // only on a verified devnet world whose gateway pays the Join and the first village
  assert.match(body, /if \(!scopeNow \|\| devnetPlay\?\.sponsoredVillage !== true\) return failed\(\{ code: 'GuestJoinClosed' \}\);/);
  const order = ["if (!Number.isInteger(faction)) return failed({ code: 'PickFaction' });", 'if (FS.wallet) return start();', "await openBrowserKey({ cluster: 'devnet', scope: scopeNow })", 'key.announce()',
    "await wallet.connect(key.wallet, { chain: wallet.chainOf('devnet') })", 'await syncConnectedWallet({ refreshUnchanged: true });', "if (!browserKeyNow()) return failed({ code: 'BrowserKeyFailed' });",
    'if (FS.citizen) return;', "await ACTIONS['pick-faction']({ f: String(faction) });", 'return await start();'];
  let at = 0; for (const line of order) { const j = body.indexOf(line, at); assert.ok(j >= at && j >= 0, `in order: ${line}`); at = j; }
  assert.match(body, /const start = \(\) => \(instantHomeEnabled\(FS\.season\) \? confirmHome\(\) : ACTIONS\.join\(\)\);/);
  // the scope of the kept key: this origin, the pinned devnet program and Season; never local play, never another cluster
  assert.match(ctl, /if \(localPlay \|\| pin\?\.cluster !== 'devnet'\) return null;\n  try \{ return browserKeyScope\(\{ origin: globalThis\.location\?\.origin, programId: pin\.programId, seasonAddress: pin\.addresses\?\.season \}\); \} catch \{ return null; \}/);
  // a returning player: the kept key is offered again only when it was the key used last (nothing is made at start)
  assert.match(ctl, /if \(last === BROWSER_KEY_NAME && browserKeyScopeNow\(\)\) \{\n\s+try \{ \(await openBrowserKey\(\{ cluster: 'devnet', scope: browserKeyScopeNow\(\), create: false \}\)\)\?\.announce\(\); \}/);
  // the order path: an unpaid order is refused in words; a paid one is the fee-paid act signed by the session key
  assert.match(ctl, /if \(route === 'local-act'\) \{\n(?:\s+\/\/[^\n]*\n)*\s+if \(browserKeyNow\(\) && !browserKeyPays\(name\)\) return early\(\{ code: 'BrowserKeyNotPaid' \}\);/);
  assert.ok(ctl.indexOf('if (local && browserKeyPays(name)) return submitSponsoredAct(') < ctl.indexOf('if (local) return localAct.submitLocalAct({ name, v, fields }, lo.deps)'), 'before the wallet-paid act');
  assert.match(ctl, /return k && !localPlay && devnetPlay && FS\.wallet\?\.address === k\.address && wallet\.connected\(\)\?\.address === k\.address \? k : null;/);
  // the relay's word on today's caps is asked once, only without a key, only where the gateway pays
  assert.match(ctl, /if \(FS\.sponsor !== undefined \|\| FS\.wallet \|\| devnetPlay\?\.sponsoredVillage !== true\) return;/);
});
