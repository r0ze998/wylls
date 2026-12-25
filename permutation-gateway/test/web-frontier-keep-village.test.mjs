// (launch-lane3 2026-12-25) A village started without a key app lives in one browser. What the page does about it without touching
// the key: it says so before the start, warns inside another app's screen, and asks the browser to keep the data.
// KEY-FREE: fkeepvillage.mjs is a leaf, the start screen is rendered from plain state, the controller is read as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askToKeep, keepNotes, loadKeepNotes } from '../../permutation-server/web/frontier/fkeepvillage.mjs';
import { guestJoin } from '../../permutation-server/web/frontier/screens/join.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`;
const CHROME = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0';
const store = (persisted, grant) => { const s = { asked: 0, persisted: async () => persisted, persist: async () => { s.asked++; if (grant instanceof Error) throw grant; return grant; } }; return s; };

test('the browser is asked once to keep the data; a browser that cannot, refuses or fails never stops a start', async () => {
  const yes = store(false, true), no = store(false, false), had = store(true, true), bad = store(false, new TypeError('no storage'));
  assert.equal(await askToKeep({ storage: yes, ua: CHROME, first: true }), 'kept'); assert.equal(yes.asked, 1);
  assert.equal(await askToKeep({ storage: no, ua: CHROME, first: true }), 'not-kept');
  assert.equal(await askToKeep({ storage: had, ua: CHROME }), 'kept'); assert.equal(had.asked, 0, 'kept already: not asked again');
  assert.equal(await askToKeep({ storage: bad, ua: CHROME }), 'unknown');
  for (const storage of [null, {}, { persist: 1 }]) assert.equal(await askToKeep({ storage, ua: CHROME }), 'unknown');
});

test('Firefox shows the visitor a question: only at the start itself, never again at a return', async () => {
  const s = store(false, false);
  assert.equal(await askToKeep({ storage: s, ua: FIREFOX }), 'not-kept'); assert.equal(s.asked, 0);
  await askToKeep({ storage: s, ua: FIREFOX, first: true }); assert.equal(s.asked, 1);
});

let forgetsInAWeek, fromAnIcon, insideAnApp;
test('before the notes are here (their file comes after the first load, or failed to come) the start screen keeps the line it had; then they come once, and never in the demo', async () => {
  const draw = () => String(guestJoin({}, { show: true, nation: null, asking: false, open: true, why: null, walletShown: false, arrived: false, wallets: 0 }, { faction: 2, name: 'X' }));
  assert.equal(keepNotes.html, undefined, 'the join screen does not bring them along');
  assert.match(draw(), /あなたの鍵は、このブラウザが作って覚えておきます/); assert.doesNotMatch(draw(), /nc-guest-keep|undefined|null/); assert.match(draw(), /data-act="guest-join" ?>/);
  globalThis.__wyllsDemo = {}; assert.equal(loadKeepNotes(() => assert.fail('the demo asks for nothing')), null); delete globalThis.__wyllsDemo;
  let drawn = 0; const a = loadKeepNotes(() => { drawn++; }); assert.equal(loadKeepNotes(), a, 'one request at a time');
  await a; assert.equal(drawn, 1); assert.equal(loadKeepNotes(), null, 'here: not asked again');
  assert.match(draw(), /nc-guest-key/); assert.match(draw(), /nc-guest-keep/);
  ({ forgetsInAWeek, fromAnIcon, insideAnApp } = await import('../../permutation-server/web/frontier/fkeepvillage-text.mjs'));
});

test('a screen inside another app is known by what it says of itself; the browsers and a home-screen page are not one', () => {
  for (const [name, ua] of [['LINE', `${IPHONE} Mobile/15E148 Safari Line/15.6.0`], ['X', `${IPHONE} Mobile/15E148 Twitter for iPhone/11.2`], ['Instagram', `${IPHONE} Mobile/15E148 Instagram 390.0.0.0`],
    ['Facebook', `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/520.0]`], ['an Android web view', CHROME.replace('Pixel 9)', 'Pixel 9; wv)')], ['another iPhone app', `${IPHONE} Mobile/15E148`]]) assert.equal(insideAnApp({ ua, standalone: false }), true, name);
  for (const ua of [SAFARI, CHROME, FIREFOX, '']) assert.equal(insideAnApp({ ua, standalone: false }), false, ua);
  assert.equal(insideAnApp({ ua: `${IPHONE} Mobile/15E148`, standalone: true }), false, 'kept on the home screen');
});

const APPLE = 'Apple Computer, Inc.';
test('the browsers built on WebKit forget a page after a week without a touch; the engine decides, not the name; a page that runs as an app of its own is spared', () => {
  for (const [vendor, standalone, want] of [[APPLE, false, true], [APPLE, true, false], ['Google Inc.', false, false], ['', false, false]]) assert.equal(forgetsInAWeek({ vendor, standalone }), want, `${vendor} ${standalone}`);
  assert.equal(forgetsInAWeek(), false, 'no browser at all');
  for (const [vendor, standalone, want] of [[APPLE, true, true], [APPLE, false, false], ['Google Inc.', true, false], ['', true, false]]) assert.equal(fromAnIcon({ vendor, standalone }), want, `${vendor} ${standalone}`);
  assert.equal(fromAnIcon(), false);
});

test('opened from its icon, the page saves apart from Safari: the start screen says where a village begun in Safari is, so that nobody takes it for lost', t => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), as = more => Object.defineProperty(globalThis, 'navigator', { value: { userAgent: `${IPHONE} Mobile/15E148`, vendor: APPLE, ...more }, configurable: true });
  t.after(() => { own ? Object.defineProperty(globalThis, 'navigator', own) : delete globalThis.navigator; setLang('ja'); });
  const draw = (over = {}) => String(guestJoin({}, { show: true, nation: null, asking: false, open: true, why: null, walletShown: false, arrived: false, wallets: 0, ...over }, { faction: 2, name: 'X' }));
  as({ standalone: true });
  assert.match(draw(), /アイコンから開いた、この画面だけです/); assert.match(draw(), /Safari で始めた村は、ここには出ません。Safari で開いてください/); assert.match(draw(), /データを消すと、村には戻れません/);
  assert.doesNotMatch(draw(), /このブラウザ|7 日間|nc-guest-app/);
  // (a start that is closed today still tells the one who already has a village where it is)
  assert.match(draw({ open: false, why: 'SponsorClosed' }), /Safari で始めた村は、ここには出ません/);
  setLang('en');
  assert.match(draw(), /A village started in Safari does not appear here\. Open the page in Safari\./); assert.doesNotMatch(draw(), /[\u3040-\u30ff\u4e00-\u9fff]/);
  as({ standalone: false }); assert.doesNotMatch(draw(), /does not appear here/);
});

test('the start screen names the week where the browser keeps one: what to do about it, and nothing about a home-screen icon, which an iPhone before iOS 26 opens in the browser again', t => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), as = (ua, more = {}) => Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua, ...more }, configurable: true });
  t.after(() => { own ? Object.defineProperty(globalThis, 'navigator', own) : delete globalThis.navigator; delete globalThis.matchMedia; setLang('ja'); });
  const draw = () => String(guestJoin({}, { show: true, nation: null, asking: false, open: true, why: null, walletShown: false, arrived: false, wallets: 0 }, { faction: 2, name: 'X' })).replace(/<[^>]+>/g, ' ').replaceAll('&#39;', "'");
  const WEEK = /7 日間さわらないページのデータを自動で消すことがあります。7 日に一度は開いて、どこかを押してください。/, SOME = /長く開かないと、データを自動で消すブラウザもあります/;
  for (const [name, ua, more, week] of [['Safari on an iPhone', SAFARI, { vendor: APPLE, standalone: false }, true], ['Chrome on an iPhone', `${IPHONE} CriOS/140.0.7339.101 Mobile/15E148 Safari/604.1`, { vendor: APPLE, standalone: false }, true],
    ['Safari on a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', { vendor: APPLE }, true], ['the home-screen page', SAFARI, { vendor: APPLE, standalone: true }, false],
    ['Chrome', CHROME, { vendor: 'Google Inc.' }, false], ['Firefox', FIREFOX, { vendor: '' }, false], ['LINE on an iPhone', `${IPHONE} Mobile/15E148 Safari Line/15.6.0`, { vendor: APPLE, standalone: false }, false]]) {
    as(ua, more);
    for (const l of ['ja', 'en']) {
      setLang(l); const text = draw();
      assert.match(text, l === 'ja' ? /データを消すと、村には戻れません/ : /you cannot get back to the village/, name);
      assert.equal((l === 'ja' ? WEEK : /delete a page's data by itself after 7 days without a tap on it\. Open the page and tap it at least once every 7 days\./).test(text), week, `${name}, ${l}`);
      assert.equal((l === 'ja' ? SOME : /Some browsers clear the data by themselves/).test(text), !week && !more.standalone, `${name}, ${l}`);
      assert.doesNotMatch(text, /ホーム画面|Home Screen/i);
    }
  }
  // (a Mac's page in the Dock says so only through its display mode)
  as(SAFARI.replace('iPhone; CPU iPhone OS 18_5 like Mac OS X', 'Macintosh; Intel Mac OS X 10_15_7'), { vendor: APPLE }); globalThis.matchMedia = q => ({ matches: q === '(display-mode: standalone)' }); setLang('ja');
  assert.doesNotMatch(draw(), WEEK);
});

test('the start screen says what loses the village, in both languages, only where a start is open; the app hint only inside an app', t => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), as = ua => Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua }, configurable: true });
  t.after(() => { own ? Object.defineProperty(globalThis, 'navigator', own) : delete globalThis.navigator; setLang('ja'); });
  const g = { show: true, nation: null, asking: false, open: true, why: null, walletShown: false, arrived: false, wallets: 0 }, draw = (over = {}) => String(guestJoin({}, { ...g, ...over }, { faction: 2, name: 'X' }));
  as(SAFARI);
  assert.match(draw(), /閲覧データを消すと、村には戻れません/); assert.doesNotMatch(draw(), /nc-guest-app/);
  assert.doesNotMatch(draw({ open: false, why: 'SponsorClosed' }), /nc-guest-keep|nc-guest-app/);
  as(`${IPHONE} Mobile/15E148 Safari Line/15.6.0`);
  assert.match(draw(), /先に Safari や Chrome で開き直してから始めてください/); assert.doesNotMatch(draw(), /class="notice/, 'the paper\'s pale box takes the dark plate\'s light ink: not readable');
  assert.match(draw(), /data-act="guest-join" ?>/, 'a hint: the start is not closed');
  setLang('en');
  assert.match(draw(), /If you clear its browsing data, you cannot get back/); assert.match(draw(), /Open the page in Safari or Chrome first/);
  assert.doesNotMatch(draw(), /[\u3040-\u30ff\u4e00-\u9fff]/, 'no Japanese left'); assert.doesNotMatch(draw().replace(/<[^>]+>/g, ' '), /wallet|connect|sign.?up/i);
});

test('source: asked after the key is made, and at a return with a kept key; neither is waited for, and no key goes into it', () => {
  const ctl = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
  const i = ctl.indexOf("'guest-join': async () => {"), body = ctl.slice(i, ctl.indexOf('\n  },\n', i));
  assert.ok(body.indexOf('askToKeep({ first: true });') > body.indexOf("openBrowserKey({ cluster: 'devnet', scope: scopeNow })"));
  assert.match(ctl, /create: false \}\)\)\?\.announce\(\); \} catch [^\n]+\n\s+if \(currentBrowserKey\(\)\) askToKeep\(\);\n/);
  assert.doesNotMatch(ctl, /await askToKeep/);
  assert.equal((ctl.match(/  loadKeepNotes\(\(\) => invalidate\('panel'\)\);/g) ?? []).length, 2, 'as the page starts, and at the start screen\'s question');
  assert.doesNotMatch(readFileSync(new URL('../../permutation-server/web/frontier/fkeepvillage.mjs', import.meta.url), 'utf8'), /^import /m);
});
