// (launch-lane3 2026-12-25) A village started without a key app lives in one browser. What the page does about it without touching
// the key: it says so before the start, warns inside another app's screen, and asks the browser to keep the data.
// KEY-FREE: fkeepvillage.mjs is a leaf, the start screen is rendered from plain state, the controller is read as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askToKeep, insideAnApp } from '../../permutation-server/web/frontier/fkeepvillage.mjs';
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

test('a screen inside another app is known by what it says of itself; the browsers and a home-screen page are not one', () => {
  for (const [name, ua] of [['LINE', `${IPHONE} Mobile/15E148 Safari Line/15.6.0`], ['X', `${IPHONE} Mobile/15E148 Twitter for iPhone/11.2`], ['Instagram', `${IPHONE} Mobile/15E148 Instagram 390.0.0.0`],
    ['Facebook', `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/520.0]`], ['an Android web view', CHROME.replace('Pixel 9)', 'Pixel 9; wv)')], ['another iPhone app', `${IPHONE} Mobile/15E148`]]) assert.equal(insideAnApp({ ua, standalone: false }), true, name);
  for (const ua of [SAFARI, CHROME, FIREFOX, '']) assert.equal(insideAnApp({ ua, standalone: false }), false, ua);
  assert.equal(insideAnApp({ ua: `${IPHONE} Mobile/15E148`, standalone: true }), false, 'kept on the home screen');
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
  assert.doesNotMatch(readFileSync(new URL('../../permutation-server/web/frontier/fkeepvillage.mjs', import.meta.url), 'utf8'), /^import /m);
});
