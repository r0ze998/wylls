// WORLD 4'S START SCREEN ON A PHONE HELD SIDEWAYS (launch-lane7, 2026-12-30), in a real browser, on the simulated World 4 (w4/). Run by hand, from this folder:
//   [W4_SHOTS=<folder>] [W4_SAFARI=1: Safari's engine] node --test w4-sideways.screen.mjs
//
// This page says that it is of a test network, so the note "this world is a test trial" (devnetnotice.mjs) stands on the card. join-readable.screen.mjs opens
// a world without that note: it called the start whole in windows where a visitor of World 4 saw not a letter of it.
//   1  The card as it opens: the note, the six names, the chosen nation's line and the start, each of them whole, before a nation is chosen and after.
//   2  What is said of a chosen recovery file, whole and with its keys, as it is drawn, its longest form too: a file saved under another address. A wrong file is
//      really chosen; the other answers are put where the page keeps them (its module is served with one line more), so that no right file is made or read here, and no key.
//   3  The card of a visitor whose browser has two key apps: the line that asks for one, and both keys, whole, before a nation is chosen and after; a finger's press in the middle
//      of a key reaches its app. The apps are stand-ins that only say their name: they hold no key and sign nothing.
//   4  A visitor whose key apps cannot be used in this world, and who has no other, begins as one without any: the start whole and in sight when the card opens, sideways, upright and on a
//      computer, and a press reaches it (it is taken before the page hears of it, so no key is made); the card says which app was found and why not.
//   5  Low windows on a computer or a tablet: the note and the start whole when the card opens, and every line and key of the card whole where it stands or once it is scrolled to.
//   6  Who used a key app of their own here and comes back while it cannot be used (on another network; not there, and another that cannot be used either) is not offered a newcomer's start: which app it is and what
//      to do, "Reload" and "Begin anew without it", whole when the card opens, and a press reaches both keys, on a phone in both positions and on a computer; pressed, "Begin anew" gives the start.
//      Pressed twice in quick succession it begins nothing: the second press, which falls on the start in its place, is not taken, however long the page needs to draw that start; one a second later is. On low phones held
//      upright it falls on a flag: the nation stays.
//      By the demo's link they have the same card while their app is there or another can be used: its first key is "Choose your key"; pressed, the apps stand in its place, in sight, and a press reaches each that can be
//      used; "Begin anew" pressed right after it is not taken.
//   7  The lowest windows held sideways while the gateway has not answered: the note and the line that says so, whole. And an app whose name is 60 letters without a space: the card stays as wide as its window;
//      an ordinary name is not broken inside a word, also where an app that can be used stands beside one that cannot.
//   8  A nation is chosen and the answers come late, on a computer and on a phone held upright: while its places are read a line says so, over no word and no key, and no key moves as it comes and goes.
// Muted; nothing leaves this machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { startW4 } from './w4/server.mjs';

const SHOTS = process.env.W4_SHOTS ?? null, SAFARI = process.env.W4_SAFARI === '1';
/** Windows of a phone held sideways, most of them with the browser's bars. (653 x 280 and 800 x 304 have no room for the note and the whole start.) */
const CARD = [[844, 390], [844, 340], [852, 343], [873, 337], [812, 375], [812, 331], [760, 331], [800, 360], [667, 331], [740, 360], [740, 350], [740, 304], [640, 360], [600, 340], [568, 320]];
const FILE = [[844, 390], [844, 340], [896, 414], [915, 412], [812, 331], [667, 375], [740, 360], [640, 360], [568, 320], [390, 844]];
/** Low phones held upright, with their browser's bars or without. */
const UPRIGHT = [[360, 640], [375, 667], [390, 664], [360, 700]];
/** Low windows of a computer or a tablet held sideways: what a screen of 1366 x 768 leaves a browser, of 1920 x 1080 at 125 %, of 1024 x 768; and three ordinary ones. */
const LOW = [[1366, 600], [1366, 625], [1366, 657], [1280, 595], [1280, 620], [1536, 703], [1180, 714], [1024, 672], [1024, 600], [800, 600], [760, 560]], DESK = [[1280, 720], [1024, 768], [1440, 900]];
const HOME = { p: 2, q: 1, site: 0, tier: 1, faction: 2 }, ANSWERS = { village: { home: HOME }, 'nobody home': { home: null }, 'another address': { home: HOME, page: 'https://wylls-world4.example.org' } };

let browser, srv;
before(async () => { srv = await startW4({ turn: 31 }); browser = await (SAFARI ? webkit : chromium).launch(muted({ headless: true })); if (SHOTS) mkdirSync(SHOTS, { recursive: true }); });
after(async () => { await browser?.close(); await srv?.close(); });

/** The page as a visitor without a wallet opens it; `apps`: the names of the key apps in the browser (globalThis.w4Asked: which of them a press reached; none ever answers, as while its own window is open; asked without a press, as the page asks the one used last, it is locked).
    `net`: the network those apps know (one with its own: [name, network]); `desk`: a computer; `from`: 'demo' = by the demo's link; `last`: the app this browser was used with before. A press on the start is noted in w4Asked too and goes no further,
    nor does one on the two keys of who used an app here before, until the page is told to let it through (globalThis.w4Let: their names). `silent`: the gateway does not answer.
    `gives`: a pressed app gives its address at once (and signs nothing); `at`: the window from the start; `late`: { ms }, by how much every answer comes late. With it the page notes, from its first frame on, how often the line "the places are
    being read" came or went, and which keys stood elsewhere in the frame after (globalThis.w4Line). */
async function open(lang, apps = [], { net = 'devnet', desk = false, from = '', last = null, silent = false, gives = false, at = null, late = null } = {}) {
  const ctx = await browser.newContext({ ...(desk ? { viewport: { width: 1366, height: 657 } } : { viewport: { width: at?.[0] ?? 844, height: at?.[1] ?? 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
  await ctx.addInitScript(([lang, ahead]) => {
    for (const [k, v] of [['ps-lang', lang], ['ps-fintro:v1', '1'], ['wylls-bgm:v1', '{"v":1,"on":false}'], ['ps-ffx:v1', '{"muted":true}'], ['wylls-bell:v1', '{"v":1,"on":false}']]) localStorage.setItem(k, v);
    const wall = Date.now; Date.now = () => wall() + ahead;   // (the player's clock shows the world's hour)
  }, [lang, Math.round(srv.clock.t * 1000 - Date.now())]);
  await ctx.addInitScript(([apps, net, last, gives]) => {
    if (last) localStorage.setItem('ps-wallet', last);
    addEventListener('click', e => { const what = e.target.closest?.('.nation-confirm :is([data-act="guest-join"], [data-act="guest-anew"], [data-act="guest-keys"], [data-act="reload"])')?.dataset.act; if (what && !globalThis.w4Let?.includes(what)) { globalThis.w4Asked.push(what === 'guest-join' ? 'start' : what); e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    globalThis.w4Asked = []; const no = async () => { throw new Error('a stand-in: it has no key'); }, account = { address: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', publicKey: new Uint8Array(32).fill(7), chains: ['solana:devnet'], features: ['solana:signTransaction', 'solana:signMessage'] };
    for (const x of apps) {
      const [name, on = net] = [x].flat(), app = { version: '1.0.0', name, icon: 'data:image/svg+xml;base64,PHN2Zy8+', chains: [`solana:${on}`], accounts: [], features: { 'standard:connect': { version: '1.0.0', connect: q => { if (q?.silent) return Promise.resolve({ accounts: [] }); globalThis.w4Asked.push(name); return gives ? Promise.resolve({ accounts: app.accounts = [account] }) : new Promise(() => {}); } }, 'standard:events': { version: '1.0.0', on: () => () => {} }, 'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: no }, 'solana:signMessage': { version: '1.0.0', signMessage: no } } };
      addEventListener('wallet-standard:app-ready', e => e.detail.register(app));
    }
  }, [apps, net, last, gives]);
  if (late) {
    await ctx.route(/\/(h|gw)\//, async r => { await new Promise(go => setTimeout(go, late.ms)); await r.continue().catch(() => {}); });
    await ctx.addInitScript(() => {
      globalThis.w4Line = { times: 0, moved: [] }; let last = null;
      const tick = () => {
        const line = !!document.querySelector('.nation-confirm > [data-homes="loading"]'), at = new Map([...document.querySelectorAll('.nations button')].filter(e => e.checkVisibility()).map(e => [e.textContent.trim().slice(0, 24), e.getBoundingClientRect().top]));
        if (last && last.line !== line) { globalThis.w4Line.times++; for (const [key, y] of at) if (Math.abs(y - (last.at.get(key) ?? y)) > .5) globalThis.w4Line.moved.push(`${key}: ${Math.round(last.at.get(key))} -> ${Math.round(y)}`); }
        last = { line, at }; requestAnimationFrame(tick);
      }; requestAnimationFrame(tick);
    });
  }
  await ctx.route('**/frontier/frecovery-ui.mjs*', async r => { const x = await r.fetch(); await r.fulfill({ response: x, body: `${await x.text()}\nglobalThis.w4Answer = x => { back = x; if (x) tell(); else P.draw(); };\n` }); });
  if (silent) await ctx.route(/\/gw\/f\/devnet-play\/act\/context/, () => {});
  const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${new URL(srv.url).port}/frontier/index.html?devWallet=off${from ? `#wylls-from=${from}&nation=2` : ''}`);
  if (silent) await page.waitForFunction(() => document.querySelector('#panel-body .nations > .dn-notice') && document.querySelector('#panel-body [data-guest-entry="pending"]'), null, { timeout: 60_000 });
  else await page.waitForFunction(() => document.querySelector('#panel-body .nations > .dn-notice') && document.querySelector('#panel-body :is([data-act="guest-join"], [data-act="guest-anew"], .wallet-list)') && document.querySelector('#panel-body [data-recovery="way"]') && globalThis.w4Answer, null, { timeout: 60_000 });   // (the start, or the keys to choose from: before the gateway has answered there is neither)
  await page.waitForTimeout(1500); if (!silent) await read(page);
  await page.evaluate(() => { for (const id of ['panel', 'panel-body']) document.getElementById(id).style.scrollbarWidth = 'none'; });   // (Safari's own scroll bar comes and goes over the last 3 px of a line)
  return { ctx, page, errors };
}
/** The places of the nation just chosen are read. While that takes longer than half a second a line of the card says so (home.mjs `homesLoadingLine`): what is looked at and pressed below is the card after that. (With that line: part 8) */
const read = async page => { await page.waitForTimeout(600); await page.waitForFunction(() => !document.querySelector('[data-homes="loading"]'), null, { timeout: 30_000 }); };
const choose = async page => { await page.locator('.banner-pick[data-f="2"]').tap(); await read(page); };
/** (a page opened with `late`) In this window nation `n` is chosen: what the line "the places are being read" stands over, and which keys moved as it came and went. {} = nothing. */
async function whileRead(page, [width, height], n, name) {
  const out = {}, flag = page.locator(`.banner-pick[data-f="${n}"]`); await size(page, width, height); await page.evaluate(() => { globalThis.w4Line = { times: 0, moved: [] }; });
  await (width < 760 ? flag.tap() : flag.click()); await page.waitForSelector('.nation-confirm > [data-homes="loading"]'); if (SHOTS) await page.screenshot({ path: `${SHOTS}/late-${name.replaceAll(/[ ,]+/g, '-')}.png` });
  const over = await page.evaluate(() => {
    const line = document.querySelector('.nation-confirm > [data-homes="loading"]'), a = line.getBoundingClientRect(), R = document.createRange(), T = document.createTreeWalker(document.querySelector('.nations'), NodeFilter.SHOW_TEXT), out = [], meets = r => r.width > 1 && Math.min(a.right, r.right) - Math.max(a.left, r.left) > 1 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 1;
    for (let t = T.nextNode(); t; t = T.nextNode()) if (!line.contains(t) && t.data.trim() && t.parentElement.checkVisibility()) { R.selectNodeContents(t); if ([...R.getClientRects()].some(meets)) out.push(t.data.trim().slice(0, 24)); }
    for (const e of document.querySelectorAll('.nation-confirm button')) if (e.checkVisibility() && meets(e.getBoundingClientRect())) out.push(`key: ${e.textContent.trim().slice(0, 24)}`);
    return a.width > 100 && a.height > 10 ? out : ['the line is not drawn'];
  });
  await read(page); const { times, moved } = await page.evaluate(() => globalThis.w4Line); if (over.length) out[`${name}: over`] = over; if (moved.length) out[`${name}: moved`] = moved; if (times !== 2) out[`${name}: the line came and went`] = times; return out;
}
/** The window at this size, scrolled to its top, nothing pressed yet. */
const size = async (page, width, height) => { await page.setViewportSize({ width, height }); await page.waitForTimeout(450); await page.evaluate(() => { for (const id of ['panel', 'panel-body']) document.getElementById(id).scrollTop = 0; globalThis.w4Asked.length = 0; }); await page.waitForTimeout(150); };
/** Of the words and the keys that `sel` names, those which are not drawn, or not on top, whole, where they stand; with `to`, once each is scrolled to (true: as little as it takes; 'center': to the middle). */
const hidden = ({ words, keys, to = false }) => {
  const out = [], on = (e, x, y) => { const at = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : null; return !!at && e.contains(at); }, say = e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 32), W = [...document.querySelectorAll(words)], K = [...document.querySelectorAll(keys)];
  for (const e of W) { if (to) e.scrollIntoView({ block: to === true ? 'nearest' : to }); const own = e.closest('.banner-pick') ?? e, g = document.createRange(); g.selectNodeContents(e); const R = [...g.getClientRects()].filter(r => r.width > 2); if (!R.length || R.some(r => [.2, .5, .8].some(f => [r.left + 2, (r.left + r.right) / 2, r.right - 5].some(x => !on(own, x, r.top + r.height * f))))) out.push(say(e)); }
  for (const e of K) { if (to) e.scrollIntoView({ block: to === true ? 'nearest' : to }); const r = e.getBoundingClientRect(); if (![r.left + 8, (r.left + r.right) / 2, r.right - 8].every(x => [r.top + 5, r.bottom - 5].every(y => on(e, x, y)))) out.push(`key: ${say(e)}`); }
  return W.length && K.length ? out : ['nothing is there'];
};

for (const lang of ['ja', 'en']) {
  test(`${lang}: the start is in sight when the card opens, under the whole note`, async () => {
    const { ctx, page, errors } = await open(lang), out = {};
    try {
      for (const nation of ['none yet', 'chosen']) {
        if (nation === 'chosen') { await page.setViewportSize({ width: 844, height: 390 }); await choose(page); }
        for (const [width, height] of CARD) {
          const at = `${width}x${height}, ${nation}`; await size(page, width, height);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/card-${width}x${height}-${nation.slice(0, 4)}-${lang}.png` });
          const no = await page.evaluate(hidden, { words: '.nations > .dn-notice, .banner-pick .bn-name, .nc-item.nc-def .nc-name', keys: '[data-stable="join-go"]' }); if (no.length) out[at] = no;
          const low = await page.evaluate(() => Math.min(...[...document.querySelectorAll('.banner-pick')].map(b => b.getBoundingClientRect().height))); if (low < 43.9) out[`${at}: banner`] = low;
        }
      }
    } finally { await ctx.close(); }
    assert.deepEqual([out, errors], [{}, []]);
  });

  test(`${lang}: a visitor with a key app: the keys are in sight when the card opens, beside the line that asks for one, and a press reaches the app`, async () => {
    const APPS = ['Phantom', 'Solflare'], { ctx, page, errors } = await open(lang, APPS), out = {};
    try {
      for (const nation of ['none yet', 'chosen']) {
        if (nation === 'chosen') { await page.setViewportSize({ width: 844, height: 390 }); await choose(page); }
        for (const [width, height] of [...CARD, [667, 375], [896, 414]]) {
          const at = `${width}x${height}, ${nation}`; await size(page, width, height);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/apps-${width}x${height}-${nation.slice(0, 4)}-${lang}.png` });
          const no = await page.evaluate(hidden, { words: '.nations > .dn-notice, .banner-pick .bn-name, .nc-wallet-k', keys: '.wallet-list button' }); if (no.length) { out[at] = no; continue; }
          const keys = await page.evaluate(() => [...document.querySelectorAll('.wallet-list button')].map(b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.height]; })); if (keys.some(k => k[2] < 43.9)) out[`${at}: height`] = keys.map(k => k[2]);
          for (const [x, y] of keys) { await page.touchscreen.tap(x, y); await page.waitForTimeout(250); }
          const asked = await page.evaluate(() => globalThis.w4Asked); if (asked.join() !== APPS.join()) out[`${at}: pressed`] = asked;
        }
      }
    } finally { await ctx.close(); }
    assert.deepEqual([out, errors], [{}, []]);
  });

  for (const [where, windows] of [['a phone', [...CARD, [667, 375], [896, 414], [390, 844], [360, 740], [430, 932]]], ['a computer', [...LOW, ...DESK]]]) {
    test(`${lang}: ${where}, a visitor whose key apps cannot be used here: the start is in sight when the card opens and a press reaches it; the card names the apps and says why`, async () => {
      const APPS = ['MetaMask', 'Rabby Wallet'], desk = where !== 'a phone', { ctx, page, errors } = await open(lang, APPS, { net: 'mainnet', desk }), out = {};
      try {
        for (const nation of ['none yet', 'chosen']) {
          if (nation === 'chosen') { await page.setViewportSize(desk ? { width: 1366, height: 657 } : { width: 844, height: 390 }); if (desk) { await page.locator('.banner-pick[data-f="2"]').click(); await read(page); } else await choose(page); }
          for (const [width, height] of windows) {
            const at = `${width}x${height}, ${nation}`; await size(page, width, height);
            if (SHOTS) await page.screenshot({ path: `${SHOTS}/off-${width}x${height}-${nation.slice(0, 4)}-${lang}.png` });
            const no = await page.evaluate(hidden, { words: `.nation${desk ? '-confirm' : 's'} > .dn-notice, .banner-pick .bn-name`, keys: '[data-act="guest-join"]' }); if (no.length) { out[at] = no; continue; }
            const [x, y] = await page.evaluate(() => { const r = document.querySelector('[data-act="guest-join"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
            if (nation === 'chosen') { if (desk) await page.mouse.click(x, y); else await page.touchscreen.tap(x, y); await page.waitForTimeout(150); if (!(await page.evaluate(() => globalThis.w4Asked)).includes('start')) out[`${at}: pressed`] = 'nothing came'; }
            const why = await page.evaluate(hidden, { words: '.nc-guest-off', keys: '[data-recovery="way"] button', to: true }); if (why.length) out[`${at}: why not`] = why;
          }
        }
        const said = await page.evaluate(() => [...document.querySelectorAll('.nc-guest-off')].map(e => e.textContent)); if (said.length !== 1 || !APPS.every(name => said[0].includes(name))) out['said of the apps'] = said;
        const dead = await page.locator('.nation-confirm [data-act="connect"]').count(); if (dead) out['keys that lead nowhere'] = dead;
      } finally { await ctx.close(); }
      assert.deepEqual([out, errors], [{}, []]);
    });
  }

  for (const [where, windows] of [['a phone', [...CARD, [667, 375], [896, 414], [390, 844], [360, 740], [430, 932], ...UPRIGHT]], ['a computer', [...LOW, ...DESK]]]) {
    const desk = where !== 'a phone', press = async (page, [x, y]) => { if (desk) await page.mouse.click(x, y); else await page.touchscreen.tap(x, y); await page.waitForTimeout(200); };
    const middle = (page, sel) => page.evaluate(sel => [...document.querySelectorAll(sel)].map(b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.height]; }), sel);
    const KEYS = '.nc-guest[data-guest-entry="back"] > button', SAID = '.nc-what [role="status"] > :is(strong, span)', OTHER = [['Phantom', 'mainnet'], 'Solflare'];
    test(`${lang}: ${where}, who used a key app here before and comes back while it cannot be used, or by the demo's link: what to do and both keys are in sight when the card opens, and a press reaches them; the start only once they ask for it`, async () => {
      for (const [who, apps, lines, o = { net: 'mainnet' }] of [['on another network', ['Phantom'], 3], ['not there', ['MetaMask'], 2], ['demo, there', ['Phantom'], 1, { from: 'demo' }], ['demo, on another network, another can be used', OTHER, 3, { from: 'demo' }]]) {
        const { ctx, page, errors } = await open(lang, apps, { ...o, desk, last: 'Phantom' }), first = o.from ? 'guest-keys' : 'reload', out = {};
        try {
          for (const nation of o.from ? ['chosen'] : ['none yet', 'chosen']) {   // (by the demo's link it is chosen already)
            if (nation === 'chosen' && !o.from) { await size(page, ...(desk ? [1366, 657] : [390, 844])); await page.locator('.banner-pick[data-f="2"]').click(); await read(page); }   // (a phone held sideways shows this person no flags)
            for (const [width, height] of windows) {
              const at = `${who}, ${width}x${height}, ${nation}`; await size(page, width, height);
              if (SHOTS) await page.screenshot({ path: `${SHOTS}/back-${width}x${height}-${who.replaceAll(/[ ,]+/g, '-').slice(0, 13)}-${nation.slice(0, 4)}-${lang}.png` });
              const no = await page.evaluate(hidden, { words: `.nation${desk ? '-confirm' : 's'} > .dn-notice, ${SAID}`, keys: KEYS }); if (no.length) { out[at] = no; continue; }
              const keys = await middle(page, KEYS); if (!desk && width > height && keys.some(k => k[2] < 43.9)) out[`${at}: height`] = keys.map(k => k[2]);
              for (const i of keys.keys()) await press(page, (await middle(page, KEYS))[i]);   // (where it stands at that moment)
              const asked = await page.evaluate(() => globalThis.w4Asked); if (asked.join() !== `${first},guest-anew`) out[`${at}: pressed`] = { asked, stood: keys, stand: await middle(page, KEYS) };
              const lost = await page.evaluate(hidden, { words: `${SAID}, ${desk ? '.nation-confirm' : '.nc-guest'} p`, keys: '.nation-confirm button', to: 'center' }); if (lost.length) out[`${at}: out of reach`] = lost;   // (568 x 320: scrolled back to by as little as it takes, the first key stood right under the sheet's own handle)
            }
          }
          const said = [...await page.locator(SAID).allTextContents(), ...lines === 1 ? await page.locator(KEYS).allTextContents() : []]; if (said.length !== (lines === 1 ? 3 : lines) || !said.at(lines === 1 ? 2 : 0).includes('Phantom')) out['said of the app'] = said;   // (their own app is there: only the second key names it)
          const start = await page.locator('.nation-confirm :is([data-act="guest-join"], [data-act="connect"])').count(); if (start) out['a start, or a key that leads nowhere'] = start;
          await size(page, ...(desk ? [1366, 657] : [844, 390])); await page.evaluate(() => { globalThis.w4Let = 'guest-anew'; }); await press(page, (await middle(page, KEYS))[1]); await page.waitForTimeout(800);   // (neither the flags nor the start take a press for 0.7 s after it)
          const then = await page.evaluate(hidden, { words: '.banner-pick .bn-name', keys: '[data-act="guest-join"]' }); if (then.length || await page.locator(KEYS).count()) out['after "Begin anew"'] = then;
        } finally { await ctx.close(); }
        assert.deepEqual([out, errors], [{}, []]);
      }
    });

    test(`${lang}: ${where}, by the demo's link, "Choose your key" pressed by who used a key app here before: the apps stand in its place, in sight, and a press reaches each that can be used; "Begin anew" right after it is not taken, a second later it is`, async () => {
      const { ctx, page, errors } = await open(lang, OTHER, { desk, from: 'demo', last: 'Phantom' }), out = {}, APPS = '.nc-guest .wallet-list button:not(:disabled)', ANEW = '.nc-guest [data-act="guest-anew"]';
      try {
        await size(page, ...(desk ? [1366, 657] : [390, 844])); await page.evaluate(() => { globalThis.w4Let = 'guest-keys guest-anew'; });
        await press(page, (await middle(page, KEYS))[0]); await page.locator(ANEW).click(); await page.waitForTimeout(1000); if (!await page.locator(APPS).count()) out['the second press of two'] = 'taken';
        for (const [width, height] of windows) {
          const at = `${width}x${height}`; await size(page, width, height); if (SHOTS) await page.screenshot({ path: `${SHOTS}/back-${at}-demo-pressed-${lang}.png` });
          const no = await page.evaluate(hidden, { words: SAID, keys: APPS }); if (no.length) { out[at] = no; continue; }
          for (const key of await middle(page, APPS)) { if (!desk && width > height && key[2] < 43.9) out[`${at}: height`] = key[2]; await press(page, key); }
          const asked = await page.evaluate(() => globalThis.w4Asked); if (asked.join() !== 'Solflare') out[`${at}: pressed`] = asked;
          const lost = await page.evaluate(hidden, { words: `${SAID}, .nc-guest p`, keys: '.nation-confirm button', to: 'center' }); if (lost.length) out[`${at}: out of reach`] = lost;
        }
        await page.locator(ANEW).click(); await page.waitForTimeout(800); const then = await page.evaluate(() => [document.querySelectorAll('.nation-confirm [data-act="guest-join"]').length, document.querySelector('.banner-pick[aria-pressed="true"]')?.dataset.f]); if (then.join() !== '1,2') out['after "Begin anew"'] = then;
      } finally { await ctx.close(); }
      assert.deepEqual([out, errors], [{}, []]);
    });
  }

  test(`${lang}: "Begin anew" pressed twice in quick succession begins nothing: the start, which has come in its place, does not take the second press, however long the page needs to draw it; it takes one a second later`, async () => {
    for (const [width, height, busy = 0] of [[390, 844], [844, 340], [568, 320], [390, 844, 1500]]) {
      const { ctx, page, errors } = await open(lang, [], { from: 'demo', last: 'Phantom' }), at = `${width}x${height}${busy ? ', a busy page' : ''}`;   // (by the demo's link: the nation is chosen already)
      try {
        await size(page, width, height);
        await page.evaluate(() => { globalThis.w4Let = 'guest-anew guest-join'; crypto.subtle.generateKey = async () => { if (!globalThis.w4Asked.includes('the start')) globalThis.w4Asked.push('the start'); throw new Error('no key is made in this check'); }; });   // (a start that is taken makes the visitor's key first: here it is told that this browser cannot)
        const place = act => page.evaluate(act => { const r = document.querySelector(`.nation-confirm [data-act="${act}"]:not(:disabled)`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, act), tap = async act => page.touchscreen.tap(...await place(act)), asked = () => page.evaluate(() => globalThis.w4Asked.join());
        if (busy) {   // (a slow phone: with the new card the page's one thread stands still for longer than the start waits, and the second press, at the same place, stands in line all the while)
          await page.evaluate(ms => { const card = new MutationObserver(() => { if (!document.querySelector('.nation-confirm [data-act="guest-join"]')) return; card.disconnect(); for (const t = performance.now(); performance.now() - t < ms;); }); card.observe(document.getElementById('panel-body'), { subtree: true, childList: true }); addEventListener('click', e => { (globalThis.w4On ??= []).push(e.target.closest?.('[data-act]')?.dataset.act); }, true); }, busy);
          const spot = await place('guest-anew'), one = page.touchscreen.tap(...spot); await page.waitForTimeout(300); await Promise.all([one, page.touchscreen.tap(...spot)]); await page.waitForTimeout(1200); assert.deepEqual(await page.evaluate(() => globalThis.w4On), ['guest-anew', 'guest-join'], 'where the two presses fell');
        } else { await tap('guest-anew'); await page.waitForTimeout(100); await tap('guest-join'); await page.waitForTimeout(1200); }
        assert.equal(await asked(), '', `${at}: the second press of two`);
        await tap('guest-join'); await page.waitForTimeout(500); assert.equal(await asked(), 'the start', `${at}: a press by itself`);
      } finally { await ctx.close(); }
      assert.deepEqual(errors, []);
    }
  });

  test(`${lang}: "Begin anew" pressed twice at one place where the flags come up (a low phone held upright, and one held sideways): the nation chosen before stays; a flag pressed a second later is chosen`, async () => {
    const met = [];
    for (const [width, height] of [[320, 480], [320, 568], [375, 553], [844, 390]]) {
      const { ctx, page, errors } = await open(lang, [], { from: 'demo', last: 'Phantom' }), at = `${width}x${height}`;
      try {
        await size(page, width, height); await page.evaluate(() => { globalThis.w4Let = 'guest-anew'; });
        const [x, y] = await page.evaluate(() => { const r = document.querySelector('.nation-confirm [data-act="guest-anew"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }), nation = () => page.evaluate(() => [document.querySelector('.banner-pick[aria-pressed="true"]')?.dataset.f, [...document.querySelectorAll('.nc-item')].filter(e => e.checkVisibility()).map(e => e.dataset.n).join()]);   // (the flag, and whose words the card says)
        await page.touchscreen.tap(x, y); await page.waitForTimeout(100); await page.touchscreen.tap(x, y); await page.waitForTimeout(1200); assert.deepEqual(await nation(), ['2', '2'], `${at}: after the second press of two`);
        const flag = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.banner-pick')?.dataset.f ?? null, [x, y]);
        if (flag !== null && flag !== '2') { met.push(at); await page.touchscreen.tap(x, y); await page.waitForTimeout(400); assert.deepEqual(await nation(), [flag, flag], `${at}: a press by itself`); }
      } finally { await ctx.close(); }
      assert.deepEqual(errors, []);
    }
    assert.ok(met.length >= 2, `another nation's flag stood where the key had been: ${met.join(', ') || 'nowhere'}`);   // (it depends on how wide the letters are: in the others the place is a gap between two flags)
  });

  test(`${lang}: the lowest windows held sideways while the gateway has not answered: the note is whole, and so is the line that says one has to wait`, async () => {
    const { ctx, page, errors } = await open(lang, [], { silent: true }), out = {};
    try {
      for (const nation of ['none yet', 'chosen']) {
        if (nation === 'chosen') await choose(page);
        for (const [width, height] of [[480, 320], [568, 320], [640, 304], [667, 331], [740, 304]]) {
          await size(page, width, height); if (SHOTS) await page.screenshot({ path: `${SHOTS}/wait-${width}x${height}-${nation.slice(0, 4)}-${lang}.png` });
          const no = await page.evaluate(hidden, { words: '.nations > .dn-notice, [data-guest-entry="pending"]', keys: '.banner-pick' }); if (no.length) out[`${width}x${height}, ${nation}`] = no;
        }
      }
    } finally { await ctx.close(); }
    assert.deepEqual([out, errors], [{}, []]);
  });

  test(`${lang}: an app that calls itself by 60 letters without a space: the card stays as wide as its window`, async () => {
    const NAME = 'Wallet'.repeat(10), out = {};
    for (const [who, apps, o] of [['the app they used before', [], { last: NAME }], ['an app that cannot be used', [NAME], { net: 'mainnet' }], ['an app that can be used', [NAME], {}]]) {
      const { ctx, page, errors } = await open(lang, apps, o);
      try {
        for (const [width, height] of [[390, 844], [360, 640], [320, 568], [844, 340], [568, 320]]) {
          await size(page, width, height); if (SHOTS) await page.screenshot({ path: `${SHOTS}/long-${width}x${height}-${who.slice(0, 19).replaceAll(' ', '-')}-${lang}.png` });
          const wide = await page.evaluate(() => { const B = document.getElementById('panel-body'), r = B.getBoundingClientRect(), out = []; if (B.scrollWidth > B.clientWidth + 1) out.push(`${B.scrollWidth} > ${B.clientWidth}`); for (const e of B.querySelectorAll('.nation-confirm :is(p, span, strong, button)')) { const g = document.createRange(); g.selectNodeContents(e); for (const x of g.getClientRects()) if (e.checkVisibility() && (x.right > r.right + .5 || x.left < r.left - .5)) out.push(e.className || e.tagName); } return [...new Set(out)]; }); if (wide.length) out[`${who}, ${width}x${height}`] = wide;
        }
      } finally { await ctx.close(); }
      assert.deepEqual(errors, []);
    }
    assert.deepEqual(out, {});
  });

  test(`${lang}: an app that can be used beside one that cannot: no name on the card's keys is broken inside a word`, async () => {
    const out = {};
    for (const apps of [[['Phantom', 'mainnet'], 'Solflare'], ['Phantom', ['MetaMask', 'mainnet'], ['Coinbase Wallet', 'mainnet']]]) {
      const { ctx, page, errors } = await open(lang, apps);
      try {
        for (const [width, height] of [...CARD, [667, 375], [390, 844], [320, 568]]) {
          await size(page, width, height); if (SHOTS) await page.screenshot({ path: `${SHOTS}/names-${width}x${height}-${apps.length}-${lang}.png` });
          const broken = await page.evaluate(() => [...document.querySelectorAll('.wallet-list button')].flatMap(b => { const t = b.firstChild, g = document.createRange(); return [...t.data.matchAll(/\S+/g)].filter(m => { g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length); return new Set([...g.getClientRects()].filter(r => r.width > .5).map(r => Math.round(r.top))).size !== 1; }).map(m => m[0]); })); if (broken.length) out[`${width}x${height}, ${apps.length} apps`] = broken;
        }
      } finally { await ctx.close(); }
      assert.deepEqual(errors, []);
    }
    assert.deepEqual(out, {});
  });

  test(`${lang}: a low window on a computer or a tablet: the note and the start are whole when the card opens, and nothing of the card is out of reach`, async () => {
    for (const from of ['', 'demo']) {
      const { ctx, page, errors } = await open(lang, [], { desk: true, from }), out = {};
      try {
        if (!from) { await page.locator('.banner-pick[data-f="2"]').click(); await read(page); }
        for (const [width, height] of [...LOW, ...DESK]) {
          const at = `${width}x${height}${from && `, from the ${from}`}`; await size(page, width, height);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/low-${width}x${height}-${from || 'straight'}-${lang}.png` });
          const no = await page.evaluate(hidden, { words: '.nation-confirm > .dn-notice, .banner-pick .bn-name', keys: '[data-act="guest-join"]' }); if (no.length) out[at] = no;
          const lost = await page.evaluate(hidden, { words: '.nation-confirm p', keys: '.nation-confirm button', to: true }); if (lost.length) out[`${at}: out of reach`] = lost;
        }
      } finally { await ctx.close(); }
      assert.deepEqual([out, errors], [{}, []]);
    }
  });

  test(`${lang}: the answers late, a computer: no key moves as the line "the places are being read" comes and goes, and it stands over no word and no key`, async () => {
    for (const [who, apps, o, sizes] of [['a newcomer', [], {}, [[1366, 600], [1920, 1080]]], ['with apps that can be used', ['Phantom', 'Solflare'], {}, [[1366, 768], [1024, 768]]], ['who comes back', ['Phantom'], { net: 'mainnet', last: 'Phantom' }, [[1366, 600], [1024, 768]]]]) {
      const late = { ms: 0 }, { ctx, page, errors } = await open(lang, apps, { ...o, desk: true, late }), out = {}; late.ms = 700;
      try { for (const [i, at] of sizes.entries()) Object.assign(out, await whileRead(page, at, [0, 5][i], `${who}, ${at.join('x')}, ${lang}`)); } finally { await ctx.close(); }
      assert.deepEqual([out, errors], [{}, []]);
    }
  });

  test(`${lang}: the answers late, a phone held upright: no key moves as the line "the places are being read" comes and goes, and it stands over no word and no key`, async () => {
    for (const [who, apps, o, sizes] of [['with apps that can be used', ['Phantom', 'Solflare'], {}, [[390, 844], [412, 700]]], ['whose app gave its address', ['Phantom'], { gives: true }, [[390, 844], [360, 640]]]]) {
      const late = { ms: 0 }, { ctx, page, errors } = await open(lang, apps, { ...o, at: sizes[0], late }), out = {};
      try {
        if (o.gives) { await page.locator('.nation-confirm .wallet-list button').first().tap(); await page.waitForSelector('.nation-confirm [data-act="home-confirm"]'); await read(page); }
        late.ms = 700; for (const [i, at] of sizes.entries()) Object.assign(out, await whileRead(page, at, [2, 0][i], `${who}, ${at.join('x')}, ${lang}`));
      } finally { await ctx.close(); }
      assert.deepEqual([out, errors], [{}, []]);
    }
    // who comes back without their app, by the demo's link: the nation is chosen already, so its places are read as the card opens
    for (const at of [[360, 640], [412, 700]]) {
      const { ctx, page, errors } = await open(lang, [], { from: 'demo', last: 'Phantom', at, late: { ms: 700 } });
      try { assert.deepEqual([at.join('x'), await page.evaluate(() => globalThis.w4Line), errors], [at.join('x'), { times: 2, moved: [] }, []]); } finally { await ctx.close(); }
    }
  });

  test(`${lang}: what is said of a chosen recovery file is in sight as it is drawn, with its keys`, async () => {
    const { ctx, page, errors } = await open(lang), out = {}; await choose(page); const sel = { words: '[data-recovery="panel"] p', keys: '[data-recovery="panel"] button' };
    const look = async (size, name) => { await page.waitForTimeout(450); if (SHOTS) await page.screenshot({ path: `${SHOTS}/file-${size}-${name}-${lang}.png` }); const no = await page.evaluate(hidden, sel); if (no.length) out[`${size} ${name}`] = no; };
    try {
      for (const [width, height] of FILE) {
        const size = `${width}x${height}`; await page.evaluate(() => globalThis.w4Answer(null)); await page.setViewportSize({ width, height }); await page.waitForTimeout(300);
        const picked = page.waitForEvent('filechooser'); await page.locator('[data-recovery="way"] button').tap(); await (await picked).setFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('no recovery file') });
        await page.locator('[data-recovery="panel"] [data-recovery-code="RecoveryNotFile"]').waitFor(); await look(size, 'no such file');
        for (const [name, what] of Object.entries(ANSWERS)) {
          await page.evaluate(() => { globalThis.w4Answer({ busy: true }); }); await page.waitForTimeout(100);
          await page.evaluate(what => globalThis.w4Answer({ village: 'x'.repeat(40), pair: null, was: null, here: false, page: null, nation: 2, ...what }), what); await look(size, name);
        }
      }
    } finally { await ctx.close(); }
    assert.deepEqual([out, errors], [{}, []]);
  });
}
