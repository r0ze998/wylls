// (launch-lane3 2026-12-25) A village started without a key app lives in one browser. What the page does about it without touching
// the key: it says so before the start, warns inside another app's screen, and asks the browser to keep the data.
// KEY-FREE: fkeepvillage.mjs is a leaf, the start screen is rendered from plain state, the controller is read as text.
// The last two tests read what README and the guides say of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { askToKeep, keepNotes, loadKeepNotes } from '../../permutation-server/web/frontier/fkeepvillage.mjs';
import { guestJoin, renderGrant, renderNations } from '../../permutation-server/web/frontier/screens/join.mjs';
import { html } from '../../permutation-server/web/util.mjs';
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

let forgetsUnused, fromAnIcon, insideAnApp, addressToCopy, copyText, pressCopy;
test('before the notes are here (their file comes after the first load, or failed to come) the start screen keeps the line it had; then they come once, and never in the demo', async () => {
  const draw = () => String(guestJoin({}, { show: true, nation: null, asking: false, open: true, why: null, walletShown: false, arrived: false, wallets: 0 }, { faction: 2, name: 'X' }));
  assert.equal(keepNotes.html, undefined, 'the join screen does not bring them along');
  assert.match(draw(), /あなたの鍵は、このブラウザが作って覚えておきます/); assert.doesNotMatch(draw(), /nc-guest-keep|undefined|null/); assert.match(draw(), /data-act="guest-join" ?>/);
  globalThis.__wyllsDemo = {}; assert.equal(loadKeepNotes(() => assert.fail('the demo asks for nothing')), null); delete globalThis.__wyllsDemo;
  let drawn = 0; const a = loadKeepNotes(() => { drawn++; }); assert.equal(loadKeepNotes(), a, 'one request at a time');
  await a; assert.equal(drawn, 1); assert.equal(loadKeepNotes(), null, 'here: not asked again');
  assert.match(draw(), /nc-guest-key/); assert.match(draw(), /nc-guest-keep/);
  ({ forgetsUnused, fromAnIcon, insideAnApp, addressToCopy, copyText, pressCopy } = await import('../../permutation-server/web/frontier/fkeepvillage-text.mjs'));
});

test('a screen inside another app is known by what it says of itself; the browsers and a home-screen page are not one', () => {
  for (const [name, ua] of [['LINE', `${IPHONE} Mobile/15E148 Safari Line/15.6.0`], ['X', `${IPHONE} Mobile/15E148 Twitter for iPhone/11.2`], ['Instagram', `${IPHONE} Mobile/15E148 Instagram 390.0.0.0`],
    ['Facebook', `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/520.0]`], ['an Android web view', CHROME.replace('Pixel 9)', 'Pixel 9; wv)')], ['another iPhone app', `${IPHONE} Mobile/15E148`],
    ['Telegram\'s own browser', `${CHROME} Telegram-Android/11.5.3 (Samsung SM-S911B; Android 14; SDK 34; HIGH)`]]) assert.equal(insideAnApp({ ua, standalone: false }), true, name);
  for (const ua of [SAFARI, CHROME, FIREFOX, '']) assert.equal(insideAnApp({ ua, standalone: false }), false, ua);
  assert.equal(insideAnApp({ ua: `${IPHONE} Mobile/15E148`, standalone: true }), false, 'kept on the home screen');
});

const APPLE = 'Apple Computer, Inc.';
test('the browsers built on WebKit forget a page that was not touched for a while; the engine decides, not the name; a page that runs as an app of its own is spared', () => {
  for (const [vendor, standalone, want] of [[APPLE, false, true], [APPLE, true, false], ['Google Inc.', false, false], ['', false, false]]) assert.equal(forgetsUnused({ vendor, standalone }), want, `${vendor} ${standalone}`);
  assert.equal(forgetsUnused(), false, 'no browser at all');
  for (const [vendor, standalone, want] of [[APPLE, true, true], [APPLE, false, false], ['Google Inc.', true, false], ['', true, false]]) assert.equal(fromAnIcon({ vendor, standalone }), want, `${vendor} ${standalone}`);
  assert.equal(fromAnIcon(), false);
});

test('opened from its icon, the page saves apart from Safari: the start screen says where a village begun in the browser is, so that nobody takes it for lost', t => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), as = more => Object.defineProperty(globalThis, 'navigator', { value: { userAgent: `${IPHONE} Mobile/15E148`, vendor: APPLE, ...more }, configurable: true });
  t.after(() => { own ? Object.defineProperty(globalThis, 'navigator', own) : delete globalThis.navigator; setLang('ja'); });
  const draw = (over = {}) => String(guestJoin({}, { show: true, nation: null, asking: false, open: true, why: null, walletShown: false, arrived: false, wallets: 0, ...over }, { faction: 2, name: 'X' }));
  as({ standalone: true });
  assert.match(draw(), /アイコンから開いた、この画面だけです/); assert.match(draw(), /ブラウザで始めた村は、ここには出ません。始めたブラウザ（Safari など）で開いてください/); assert.match(draw(), /データを消すと、村には戻れません/);
  assert.doesNotMatch(draw(), /このブラウザ|しばらくさわらない|nc-app/);
  // (a start that is closed today still tells the one who already has a village where it is)
  assert.match(draw({ open: false, why: 'SponsorClosed' }), /ブラウザで始めた村は、ここには出ません/);
  setLang('en');
  assert.match(draw(), /A village started in the browser does not appear here\. Open the page in the browser you started it in/); assert.doesNotMatch(draw(), /[\u3040-\u30ff\u4e00-\u9fff]/);
  as({ standalone: false }); assert.doesNotMatch(draw(), /does not appear here/);
});

test('the start screen says so where the browser forgets by itself, and what to do about it — after how many days is told by no browser, so no number is given —; nothing about a home-screen icon, which an iPhone before iOS 26 opens in the browser again', t => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), as = (ua, more = {}) => Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua, ...more }, configurable: true });
  t.after(() => { own ? Object.defineProperty(globalThis, 'navigator', own) : delete globalThis.navigator; delete globalThis.matchMedia; setLang('ja'); });
  const draw = () => String(guestJoin({}, { show: true, nation: null, asking: false, open: true, why: null, walletShown: false, arrived: false, wallets: 0 }, { faction: 2, name: 'X' })).replace(/<[^>]+>/g, ' ').replaceAll('&#39;', "'");
  const WEEK = /しばらくさわらないページのデータを自動で消すことがあります。週に一度は開いて、どこかを押してください。/, SOME = /長く開かないと、データを自動で消すブラウザもあります/;
  for (const [name, ua, more, week] of [['Safari on an iPhone', SAFARI, { vendor: APPLE, standalone: false }, true], ['Chrome on an iPhone', `${IPHONE} CriOS/140.0.7339.101 Mobile/15E148 Safari/604.1`, { vendor: APPLE, standalone: false }, true],
    ['Safari on a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', { vendor: APPLE }, true], ['the home-screen page', SAFARI, { vendor: APPLE, standalone: true }, false],
    ['Chrome', CHROME, { vendor: 'Google Inc.' }, false], ['Firefox', FIREFOX, { vendor: '' }, false], ['LINE on an iPhone', `${IPHONE} Mobile/15E148 Safari Line/15.6.0`, { vendor: APPLE, standalone: false }, false]]) {
    as(ua, more);
    for (const l of ['ja', 'en']) {
      setLang(l); const text = draw();
      assert.match(text, l === 'ja' ? /データを消すと、村には戻れません/ : /you cannot get back to the village/, name);
      assert.equal((l === 'ja' ? WEEK : /can delete a page's data by itself when the page was not touched for a while\. Open it and tap it at least once a week\./).test(text), week, `${name}, ${l}`);
      assert.equal((l === 'ja' ? SOME : /Some browsers clear the data by themselves/).test(text), !week && !more.standalone, `${name}, ${l}`);
      assert.doesNotMatch(text, /ホーム画面|Home Screen/i); assert.doesNotMatch(text, /\d+ ?(日|days?)/, 'a number of days nobody has promised');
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
  assert.match(draw(), /閲覧データを消すと、村には戻れません/); assert.doesNotMatch(draw(), /nc-app/);
  assert.doesNotMatch(draw({ open: false, why: 'SponsorClosed' }), /nc-guest-keep/);
  as(`${IPHONE} Mobile/15E148 Safari Line/15.6.0`);
  assert.match(draw(), /data-act="guest-join" ?>/, 'the start is not closed'); assert.doesNotMatch(draw(), /ほかのアプリの中/, 'said above the nations, not again below the button');
  setLang('en');
  assert.match(draw(), /If you clear its browsing data, you cannot get back/);
  assert.doesNotMatch(draw(), /[\u3040-\u30ff\u4e00-\u9fff]/, 'no Japanese left'); assert.doesNotMatch(draw().replace(/<[^>]+>/g, ' '), /wallet|connect|sign.?up/i);
});

test('inside another app the warning stands before the nations and the start button, with a button that copies the address; a usual browser\'s screen is as it was', async t => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), place = Object.getOwnPropertyDescriptor(globalThis, 'location'), as = (ua, more = {}) => Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua, ...more }, configurable: true });
  Object.defineProperty(globalThis, 'location', { value: { href: 'https://world.example/frontier/index.html?lang=ja&utm_source=x&igsh=abc&fbclid=I1' }, configurable: true });
  t.after(() => { own ? Object.defineProperty(globalThis, 'navigator', own) : delete globalThis.navigator; place ? Object.defineProperty(globalThis, 'location', place) : delete globalThis.location; setLang('ja'); });
  const FS = { mode: 'play', season: { programVersion: 3, conquestParams: { heartlandMaxRing: 3 } }, wallet: null, walletList: [], joinDraft: { faction: 2 }, inFlight: 0, devnetPlay: { relay: 'x', sponsoredVillage: true }, sponsor: { open: true, left: 5, code: null } };
  const draw = (over = {}) => String(renderNations({ ...FS, ...over })), text = h => h.replace(/<[^>]+>/g, ' ').replaceAll('&#39;', "'"), warning = h => /<div class="nc-app"[\s\S]*?<\/div>/.exec(h)?.[0] ?? '';
  as(SAFARI, { vendor: APPLE, standalone: false }); const usual = draw(); assert.match(usual, /data-act="guest-join" ?>/); assert.doesNotMatch(usual, /nc-app|data-keep-copy|ほかのアプリ/);
  as(`${IPHONE} Mobile/15E148 Twitter for iPhone/11.2`, { vendor: APPLE, standalone: false });
  for (const [l, say, button] of [['ja', /ほかのアプリの中の画面で開いているようです。ここで始めた村は、ふだんのブラウザでは開けません。始める前に、アドレスをコピーし、Safari や Chrome を開いて貼り付けてください。/, /アドレスをコピー/],
    ['en', /This page seems to be open inside another app\. A village started here cannot be opened in your usual browser\. Before you start, copy the address, open Safari or Chrome, and paste it there\./, /Copy the address/]]) {
    setLang(l); const h = draw(), at = h.indexOf('nc-app');
    assert.ok(at > 0 && at < h.indexOf('class="banners"') && at < h.indexOf('data-act="guest-join"'), 'before the nations and the button');
    assert.match(text(warning(h)), say); assert.match(text(warning(h)), button); assert.match(warning(h), /<button type="button" class="btn[^"]*" data-keep-copy="1">/); assert.match(h, /data-act="guest-join" ?>/, 'the start stays possible');
    if (l === 'en') assert.doesNotMatch(text(warning(h)), /[\u3040-\u30ff\u4e00-\u9fff]/); assert.doesNotMatch(text(warning(h)), /wallet|connect|sign.?up|ウォレット|接続/i);
  }
  setLang('ja');
  // (still asking whether a start is open: the warning is there already, so the nations do not jump away under a finger; closed: nothing to warn of)
  assert.match(draw({ sponsor: null }), /nc-app/); assert.doesNotMatch(draw({ sponsor: { open: false, left: null, code: 'SponsorClosed' } }), /nc-app/); assert.doesNotMatch(draw({ wallet: { address: 'W', name: 'T' } }), /nc-app/);
  // the press: the address of this page without the marks an app hangs on its links; then what to do next stands where the warning stood
  assert.equal(addressToCopy(), 'https://world.example/frontier/index.html?lang=ja'); assert.equal(addressToCopy('https://world.example/?a=1&b=%20x#y'), 'https://world.example/?a=1&b=%20x#y', 'left as it is');
  let drawn = 0; const wrote = [], was = keepNotes.draw; keepNotes.draw = () => { drawn++; }; t.after(() => { keepNotes.draw = was; });
  as(`${IPHONE} Mobile/15E148 Twitter for iPhone/11.2`, { vendor: APPLE, standalone: false, clipboard: { writeText: async x => { wrote.push(x); } } });
  await pressCopy(); assert.deepEqual([wrote, drawn], [['https://world.example/frontier/index.html?lang=ja'], 1]); assert.match(text(warning(draw())), /アドレスをコピーしました。Safari や Chrome を開いて、アドレスの欄に貼り付けてください。/); assert.match(warning(draw()), /data-keep-copy/);
  // neither way works: it says so and shows the address, to be copied by hand
  as(`${IPHONE} Mobile/15E148 Twitter for iPhone/11.2`, { vendor: APPLE, standalone: false }); await pressCopy();
  assert.match(text(warning(draw())), /コピーできませんでした。/); assert.match(text(warning(draw())), /https:\/\/world\.example\/frontier\/index\.html\?lang=ja/); setLang('en'); assert.match(text(warning(draw())), /could not be copied/i); assert.doesNotMatch(text(warning(draw())), /[\u3040-\u30ff\u4e00-\u9fff]/);
});

test('the address is copied the new way, else the old one (many apps\' screens refuse the new one); "copied" is said only when one of them says so', async () => {
  const field = { style: {}, setAttribute() {}, focus() {}, select() { field.selected = field.value; }, setSelectionRange() {}, remove() { field.gone = true; } }, page = ok => ({ createElement: () => field, body: { append() { field.gone = false; } }, execCommand: c => { field.did = `${c} ${field.selected}`; if (ok instanceof Error) throw ok; return ok; } });
  const no = { clipboard: { writeText: async () => { throw Object.assign(new Error('denied'), { name: 'NotAllowedError' }); } } };
  assert.equal(await copyText('A', { nav: { clipboard: { writeText: async () => {} } }, doc: { createElement: () => assert.fail('not needed') } }), true);
  for (const nav of [no, {}, null]) { field.did = null; assert.equal(await copyText('A', { nav, doc: page(true) }), true); assert.deepEqual([field.did, field.gone], ['copy A', true]); }
  assert.equal(await copyText('A', { nav: no, doc: page(false) }), false); assert.equal(await copyText('A', { nav: no, doc: page(new Error('x')) }), false); assert.equal(field.gone, true, 'the helper field does not stay'); assert.equal(await copyText('A', { nav: no, doc: null }), false);
});

// (the first picture of it: a button of the right size whose words nobody could read — the page's plain button is ink for parchment)
test('the warning\'s own sheet: every text on it stands out from what is painted under it (WCAG AA, 4.5)', () => {
  const css = readFileSync(new URL('../../permutation-server/web/frontier/fkeepvillage.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = sel => css.slice(css.indexOf(sel + ' {')).match(/\{([^}]*)\}/)[1], hex = s => [...s.matchAll(/#([0-9a-f]{6})\b/gi)].map(m => [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255));
  const of = (r, p) => hex(new RegExp(`(?:^|[;\\s])${p}:([^;]*)`).exec(r)[1]), lum = c => c.map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const least = r => Math.min(...of(r, 'background').map(g => { const [a, b] = [lum(of(r, 'color')[0]), lum(g)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); }));
  for (const sel of ['.nations > .nc-app', '.nc-app .btn']) assert.ok(least(rule(sel)) >= 4.5, `${sel}: ${least(rule(sel))}`);
});

test('the recovery file on the start screen and on the first card (frecovery-ui.mjs): its quiet button below the start, a chosen file in place of it; until it is here, all is as it was', t => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), as = (ua, more = {}) => Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua, ...more }, configurable: true }), was = keepNotes.file;
  t.after(() => { own ? Object.defineProperty(globalThis, 'navigator', own) : delete globalThis.navigator; keepNotes.file = was; setLang('ja'); });
  const FS = { mode: 'play', season: { programVersion: 3, conquestParams: { heartlandMaxRing: 3 } }, wallet: null, walletList: [], joinDraft: { faction: 2 }, inFlight: 0, devnetPlay: { relay: 'x', sponsoredVillage: true }, sponsor: { open: true, left: 5, code: null } }, draw = recovery => String(renderNations({ ...FS, ...(recovery ? { recovery } : {}) }));
  as(CHROME); const usual = draw(null), empty = s => s.replace(/\s+/g, ' ');
  assert.equal(empty(draw({})), empty(usual), 'its part has not come yet'); assert.match(usual, /data-act="guest-join" ?>/);
  const quiet = draw({ panel: () => null, way: () => html`<i>WAY</i>` }); assert.ok(quiet.indexOf('data-act="guest-join"') > 0 && quiet.indexOf('data-act="guest-join"') < quiet.indexOf('<i>WAY</i>')); assert.equal(empty(quiet.replace('<i>WAY</i>', '')), empty(usual));
  const file = draw({ panel: () => html`<i>FILE</i>`, way: () => html`<i>WAY</i>` }); assert.match(file, /<div class="nc-go"><i>FILE<\/i>/); assert.doesNotMatch(file, /data-act="guest-join"|WAY/, 'one thing to decide at a time'); assert.match(file, /class="banners"/);
  // what loses the village: with the file there is a way back, and it is said once it can be offered
  for (const [offered, says, not] of [[true, /復元ファイルを保存できます。ファイルがないままデータを消すと、村には戻れません。/, /開けるのは、このブラウザだけです|長く開かないと/], [false, /この村を開けるのは、このブラウザだけです。閲覧データを消すと、村には戻れません。/, /復元ファイル/], [undefined, /この村を開けるのは、このブラウザだけです。/, /復元ファイル/]]) {
    keepNotes.file = offered === undefined ? undefined : () => offered; assert.match(draw(null), says, String(offered)); assert.doesNotMatch(draw(null), not, String(offered));
  }
  keepNotes.file = () => true; as(SAFARI, { vendor: APPLE, standalone: false }); assert.match(draw(null), /村には戻れません。このブラウザは、しばらくさわらないページのデータを自動で消すことがあります。週に一度は開いて、/);
  setLang('en'); assert.match(draw(null).replace(/<[^>]+>/g, ' '), /you cannot get back to the village\. This browser may clear the data/); assert.doesNotMatch(/<p class="nc-early nc-guest-keep"[^>]*>([\s\S]*?)<\/p>/.exec(draw(null))[1], /[\u3040-\u30ff\u4e00-\u9fff]/); setLang('ja');
  assert.doesNotMatch(String(guestJoin({}, { show: true, nation: null, asking: false, open: false, why: 'SponsorClosed', walletShown: false, arrived: false, wallets: 0 }, { faction: 2, name: 'X' })), /nc-guest-keep/, 'no start is open: nothing to lose yet');
  // the first card of the village
  const grant = { season: { programVersion: 3 }, citizen: { faction: 5 }, homeGrant: { p: 2, q: -2, site: 0, state: 2, stores: [] } }, plain = String(renderGrant(grant)), more = String(renderGrant({ ...grant, recovery: { first: () => html`<i>FIRST</i>` } }));
  assert.ok(more.indexOf('data-act="home-begin"') > 0 && more.indexOf('data-act="home-begin"') < more.indexOf('<i>FIRST</i>'), 'after the card\'s own button'); assert.equal(empty(more.replace('<i>FIRST</i>', '')), empty(plain)); assert.equal(empty(String(renderGrant({ ...grant, recovery: {} }))), empty(plain));
});

test('source: asked after the key is made, and at a return with a kept key; neither is waited for, and no key goes into it', () => {
  const ctl = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
  const i = ctl.indexOf("'guest-join': async () => {"), body = ctl.slice(i, ctl.indexOf('\n  },\n', i));
  assert.ok(body.indexOf('askToKeep({ first: true });') > body.indexOf("openBrowserKey({ cluster: 'devnet', scope: scopeNow })"));
  // whether the copy for the recovery file is made is said right before, by the gateway's own word: only a clear "there is a prize" makes none
  assert.match(body, /\n      keepCopies\(devnetPlay\.feeds\?\.prize !== true\);[^\n]*\n      try \{ key = await openBrowserKey\(/); assert.equal(ctl.split('keepCopies(').length, 2);
  assert.match(ctl, /create: false \}\)\)\?\.announce\(\); \} catch [^\n]+\n\s+if \(currentBrowserKey\(\)\) askToKeep\(\);\n/);
  assert.doesNotMatch(ctl, /await askToKeep/);
  assert.equal((ctl.match(/  loadKeepNotes\(\(\) => invalidate\('panel'\)\);/g) ?? []).length, 2, 'as the page starts, and at the start screen\'s question');
  assert.deepEqual([...readFileSync(new URL('../../permutation-server/web/frontier/fkeepvillage.mjs', import.meta.url), 'utf8').matchAll(/^import .*from '([^']+)';$/gm)].map(m => m[1]), ['./flate.mjs', '../util.mjs', './hud/icons.mjs']);
});

// (lane 9, 2026-12-27) What README, the two play guides and the operator's documents say of all this. They are read here against the
// page and the settings they speak of, so that neither changes without the other.
const repo = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), WEB = 'permutation-server/web/', DOCS = 'docs/frontier/';
/** A document without its line breaks: Japanese breaks anywhere, English at a space. */
const prose = f => (/\.ja\.md$/.test(f) ? repo(f).replace(/\s+/g, '') : repo(f).replace(/\s+/g, ' '));
const [README, GUIDE, GUIDE_JA, LIST, PAID] = ['README.md', `${DOCS}PLAY-DEVNET.md`, `${DOCS}PLAY-DEVNET.ja.md`, `${DOCS}devnet/WORLD4-LAUNCH-CHECKLIST.md`, `${DOCS}devnet/SPONSORED-JOIN-RUNBOOK.md`];
const says = (f, words) => assert.ok(prose(f).includes(f === GUIDE_JA ? words.replace(/\s+/g, '') : words), `${f} says: ${words}`);

test('the play guides quote only words that the page has, and the same ones in both languages for a village without a wallet', async () => {
  // (web-lang.test.mjs: every entry of these lists is a text of the page, and every text of the page has one)
  const LANG = new URL(`../../${WEB}lang/`, import.meta.url), EN = {};
  for (const f of readdirSync(LANG).filter(f => /^en-.*\.mjs$/.test(f))) for (const [k, v] of Object.entries((await import(new URL(f, LANG))).default)) if (typeof v === 'string') EN[k] = v;
  const plain = (s, gap) => s.replace(/\s+/g, gap).trim(), words = { [GUIDE_JA]: Object.keys(EN).map(k => plain(k, '')), [GUIDE]: Object.values(EN).map(v => plain(v, ' ')) };
  const WALLETS = ['Testnet Mode', 'テストネットモード', 'Devnet'];   // (the wallets' own menus)
  for (const [f, quote] of [[GUIDE_JA, /「([^」]+)」/g], [GUIDE, /"([^"]+)"/g]]) {
    const quotes = [...prose(f).matchAll(quote)].map(m => m[1]).filter(q => !WALLETS.includes(q)); assert.ok(quotes.length >= 25, `${f}: ${quotes.length} quotations`);
    // ("…" at the end of a quotation: the page's text goes on; "<nation>": what the page puts in)
    for (const q of quotes) { const is = q.replace(/<[^>]+>/g, '{0}'), begin = / ?…$/.test(is) ? is.replace(/ ?…$/, '') : null; assert.ok(words[f].some(w => w === is || begin !== null && w.startsWith(begin)), `${f} quotes what the page does not say: ${q}`); }
  }
  const first = (s, end) => s.slice(0, s.indexOf(end) + 1);
  for (const ja of ['この村の鍵', '復元ファイルで戻る', 'この端末で動かす', '参加の準備をしています…']) { says(GUIDE_JA, `「${ja}」`); says(GUIDE, `"${EN[ja]}"`); }
  for (const from of ['いまは、参加の受付から返事がありません。このページが', 'この世界の進軍は、まだ開放されていません。開放されたら', 'この村は、いま別の端末（または別のブラウザ）から動かされています。見ることは']) {
    const ja = Object.keys(EN).find(k => k.startsWith(from)); assert.ok(ja, `the page says: ${from}`); says(GUIDE_JA, `「${first(ja, '。')}…」`); says(GUIDE, `"${first(EN[ja], '.')} …"`);
  }
});

test('README, the guides and the operator\'s documents: the way back, the key\'s 30 days, and what a player without a wallet can send', () => {
  const page = f => repo(`${WEB}frontier/${f}`);
  // the recovery file: the only way back, a danger in other hands (said before every save), and to be opened once
  says(README, 'Its one backup is a recovery file that the player saves and keeps: once both are gone, the village can no longer be played');
  for (const w of ['only this file brings you back', '**Whoever has the file can command the village.** The page says so before every save.', 'nobody can stop that later', 'Then open the saved file once in the page to check it', 'Keep it in another place too, not only on the same device', 'The operator never asks for it', 'cannot make it again if you lose it']) says(GUIDE, w);
  for (const w of ['その村へ戻れるのは、このファイルだけです', '**ファイルを持っている人は、だれでもその村を動かせます。** ページも、保存の前にいつもそう言います。', 'あとから止めることはできません', '保存したら、そのファイルをページで一度開いて、確かめてください', '同じ端末の中だけに置かず、別の場所にも置いてください', '運営がファイルを求めることはありません', '運営には作り直せません']) says(GUIDE_JA, w);
  assert.equal(page('frecovery-ui.mjs').split('L`持っている人は、だれでもこの村を動かせます。だれにも送らないでください。あとから止めることはできません。`').length, 2, 'the page\'s own warning');
  assert.match(page('frecovery-ui.mjs'), /\bDAY_MS = 86_400_000\b[\s\S]* > DAY_MS \? html`<p class="callout" data-recovery-remind=/, 'reminded after a day'); says(GUIDE, 'from the second day on'); says(GUIDE_JA, '2 日目から');
  says(LIST, "only the player's own recovery file, if one was saved, opens it at another");
  // the 30 days, and the week in which the page renews the key by itself
  const days = Number(/^const SESSION_DAYS = (\d+) \* 86_400;$/m.exec(page('controller.mjs'))?.[1]); assert.match(page('fkeyrenew.mjs'), /^export const RENEW_FROM_S = 7 \* 86_400,/m, 'a week');
  says(README, `The key works for ${days} days at a time, and the page renews it by itself while it is open.`);
  says(GUIDE, `The key works for ${days} days after you join. From a week before the end the page renews it by itself while it is open`); says(GUIDE_JA, `参加してから ${days} 日間です。終わりの 1 週間前から、ページを開いているあいだに、ページが自分でのばします`);
  // … which the operator pays as it pays an order: only while it pays for orders at all, and World 4's settings do
  const WORLD4 = repo('scripts/devnet/production/env/world4/gateway.env.example'), on = flag => new RegExp(`^GATEWAY_SPONSOR_ARGS=.*${flag}(?![\\w-])`, 'm').test(WORLD4);
  assert.ok(on('--sponsor-acts'), 'World 4 pays for orders'); assert.match(page('controller.mjs'), /\n  ends: \(\) => \{[^\n]* devnetPlay\.sponsoredActs\.length && /);
  says(GUIDE, 'The operator pays the fee for it; while that is switched off, the key cannot be renewed.'); says(GUIDE_JA, '手数料は運営が払い、払っていないあいだはのばせません。');
  // a march goes out while the operator pays for it: World 4's settings say whether that is so today
  const paid = on('--sponsor-marches');
  for (const [f, off] of [[README, "World 4's settings leave that off today"], [GUIDE, "World 4's settings leave it off today"], [GUIDE_JA, 'World4の設定では、今は切ってあります'], [LIST, 'off by default and off in `env/world4`'], [LIST, '(`--sponsor-marches`, off in World 4)']]) {
    assert.equal(prose(f).includes(off), !paid, `${f}: "${off}"; the settings ${paid ? 'pay' : 'do not pay'} for marches`);
  }
  says(README, 'can march **only while the operator pays for marches too**'); says(GUIDE, '**Marches: only while the operator pays for them too.**'); says(GUIDE_JA, '**進軍は、運営がその費用も払っているあいだだけできます。**'); says(PAID, 'The page calls the route for a player who started without a wallet');
  // … but only the ordinary march: the keeps that count for a world goal lie in the wide land, which only an expedition reaches
  assert.match(page('fguest-march.mjs'), /check\(req\?\.name === 'Depart', 'LocalMarchNotAllowed'\);/); assert.match(repo('permutation-gateway/src/frontier/wide-flags.mjs'), /every keep of a wide Province \(ring ≥ 129/);
  says(README, 'so flag keeps and science below cannot be worked on that way yet'); says(GUIDE, 'the keeps that count lie in the wide land'); says(GUIDE_JA, '数えられる砦は広い土地にある'); says(LIST, 'paid marches can bring at most the unexplored marker within reach'); says(PAID, 'never an ExpeditionDepart');
  // … and the marker is posted once, for the first village on the newcomers' land: on the last ring of the ordinary land, never in the wide land (the judge's own line)
  assert.match(repo('permutation-gateway/src/frontier/devnet-world4-judges.mjs'), /^const MARKER_LAND = [^\n]* \[-R_MAX_HARD, 62 \+ i\]\);$/m, 'where the marker is posted: the checklist and both guides say it');
  says(LIST, "that happens once, after the first village stands on the newcomers' land, within one march of that village and never in the wide land"); says(GUIDE, 'The unexplored marker needs at least a march. It is posted only once, after the first village stands on the land where newcomers begin: within one march of that village, and never in the wide land.'); says(GUIDE_JA, '未踏の印には、少なくとも進軍が要ります。印が立つのは 1 回だけです。新しく来た人が始める土地に最初の村ができたあと、その村から進軍 1 回で届く所に立ちます。広い土地には立ちません。');
  // an AI resident marches only when it is told to
  assert.match(repo('workstreams/13-citizens/resident/devnet/client.mjs'), /flags = new Set\(\['new-key', 'marches'\]\)/); says(README, 'They march only when they are started with `--marches`'); says(LIST, 'It marches only when it is started with `--marches`');
  // what was true before, and is not any more
  for (const f of [README, GUIDE, GUIDE_JA, LIST, PAID]) assert.doesNotMatch(prose(f), /no backup|no way to renew|\*\*not march\*\*|none of the three goals|cannot send one|does not call the route|nothing carries it|if it stands in the wide land|after the wide land has opened|鍵の控えはありません|のばす方法がありません|進軍はできません|印が広い土地にあるとき/, f);
});
