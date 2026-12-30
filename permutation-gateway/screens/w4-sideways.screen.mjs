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
// Muted; nothing leaves this machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { startW4 } from './w4/server.mjs';

const SHOTS = process.env.W4_SHOTS ?? null, SAFARI = process.env.W4_SAFARI === '1';
/** Windows of a phone held sideways, most of them with the browser's bars. (653 x 280 and 800 x 304 have no room for the note and the whole start.) */
const CARD = [[844, 390], [844, 340], [852, 343], [873, 337], [812, 375], [812, 331], [760, 331], [800, 360], [667, 331], [740, 360], [740, 304], [640, 360], [568, 320]];
const FILE = [[844, 390], [844, 340], [896, 414], [915, 412], [812, 331], [667, 375], [740, 360], [640, 360], [568, 320], [390, 844]];
const HOME = { p: 2, q: 1, site: 0, tier: 1, faction: 2 }, ANSWERS = { village: { home: HOME }, 'nobody home': { home: null }, 'another address': { home: HOME, page: 'https://wylls-world4.example.org' } };

let browser, srv;
before(async () => { srv = await startW4({ turn: 31 }); browser = await (SAFARI ? webkit : chromium).launch(muted({ headless: true })); if (SHOTS) mkdirSync(SHOTS, { recursive: true }); });
after(async () => { await browser?.close(); await srv?.close(); });

/** The page as a visitor without a wallet opens it; `apps`: the names of the key apps in the browser (globalThis.w4Asked: which of them a press reached; none ever answers, as while its own window is open). */
async function open(lang, apps = []) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
  await ctx.addInitScript(([lang, ahead]) => {
    for (const [k, v] of [['ps-lang', lang], ['ps-fintro:v1', '1'], ['wylls-bgm:v1', '{"v":1,"on":false}'], ['ps-ffx:v1', '{"muted":true}'], ['wylls-bell:v1', '{"v":1,"on":false}']]) localStorage.setItem(k, v);
    const wall = Date.now; Date.now = () => wall() + ahead;   // (the player's clock shows the world's hour)
  }, [lang, Math.round(srv.clock.t * 1000 - Date.now())]);
  await ctx.addInitScript(apps => {
    globalThis.w4Asked = []; const no = async () => { throw new Error('a stand-in: it has no key'); };
    for (const name of apps) {
      const app = { version: '1.0.0', name, icon: 'data:image/svg+xml;base64,PHN2Zy8+', chains: ['solana:devnet'], accounts: [], features: { 'standard:connect': { version: '1.0.0', connect: () => { globalThis.w4Asked.push(name); return new Promise(() => {}); } }, 'standard:events': { version: '1.0.0', on: () => () => {} }, 'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: no }, 'solana:signMessage': { version: '1.0.0', signMessage: no } } };
      addEventListener('wallet-standard:app-ready', e => e.detail.register(app));
    }
  }, apps);
  await ctx.route('**/frontier/frecovery-ui.mjs*', async r => { const x = await r.fetch(); await r.fulfill({ response: x, body: `${await x.text()}\nglobalThis.w4Answer = x => { back = x; if (x) tell(); else P.draw(); };\n` }); });
  const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${new URL(srv.url).port}/frontier/index.html?devWallet=off`);
  await page.waitForFunction(go => document.querySelector('#panel-body .nations > .dn-notice') && document.querySelector(`#panel-body [data-act="${go}"]`) && document.querySelector('#panel-body [data-recovery="way"]') && globalThis.w4Answer, apps.length ? 'connect' : 'guest-join', { timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { for (const id of ['panel', 'panel-body']) document.getElementById(id).style.scrollbarWidth = 'none'; });   // (Safari's own scroll bar comes and goes over the last 3 px of a line)
  return { ctx, page, errors };
}
const choose = async page => { await page.locator('.banner-pick[data-f="2"]').tap(); await page.waitForTimeout(400); };
/** Of the words and the keys that `sel` names, those which are not on top, whole, where they stand. */
const hidden = ({ words, keys }) => {
  const out = [], on = (e, x, y) => { const at = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : null; return !!at && e.contains(at); }, say = e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 32), W = [...document.querySelectorAll(words)], K = [...document.querySelectorAll(keys)];
  for (const e of W) { const own = e.closest('.banner-pick') ?? e, g = document.createRange(); g.selectNodeContents(e); if ([...g.getClientRects()].some(r => r.width > 2 && [.2, .5, .8].some(f => [r.left + 2, (r.left + r.right) / 2, r.right - 5].some(x => !on(own, x, r.top + r.height * f))))) out.push(say(e)); }
  for (const e of K) { const r = e.getBoundingClientRect(); if (![r.left + 8, (r.left + r.right) / 2, r.right - 8].every(x => [r.top + 5, r.bottom - 5].every(y => on(e, x, y)))) out.push(`key: ${say(e)}`); }
  return W.length && K.length ? out : ['nothing is there'];
};

for (const lang of ['ja', 'en']) {
  test(`${lang}: the start is in sight when the card opens, under the whole note`, async () => {
    const { ctx, page, errors } = await open(lang), out = {};
    try {
      for (const nation of ['none yet', 'chosen']) {
        if (nation === 'chosen') { await page.setViewportSize({ width: 844, height: 390 }); await choose(page); }
        for (const [width, height] of CARD) {
          const size = `${width}x${height}, ${nation}`; await page.setViewportSize({ width, height }); await page.waitForTimeout(450); await page.evaluate(() => { for (const id of ['panel', 'panel-body']) document.getElementById(id).scrollTop = 0; }); await page.waitForTimeout(150);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/card-${width}x${height}-${nation.slice(0, 4)}-${lang}.png` });
          const no = await page.evaluate(hidden, { words: '.nations > .dn-notice, .banner-pick .bn-name, .nc-item.nc-def .nc-name', keys: '[data-stable="join-go"]' }); if (no.length) out[size] = no;
          const low = await page.evaluate(() => Math.min(...[...document.querySelectorAll('.banner-pick')].map(b => b.getBoundingClientRect().height))); if (low < 43.9) out[`${size}: banner`] = low;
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
          const size = `${width}x${height}, ${nation}`; await page.setViewportSize({ width, height }); await page.waitForTimeout(450); await page.evaluate(() => { for (const id of ['panel', 'panel-body']) document.getElementById(id).scrollTop = 0; globalThis.w4Asked.length = 0; }); await page.waitForTimeout(150);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/apps-${width}x${height}-${nation.slice(0, 4)}-${lang}.png` });
          const no = await page.evaluate(hidden, { words: '.nations > .dn-notice, .banner-pick .bn-name, .nc-wallet-k', keys: '.wallet-list button' }); if (no.length) { out[size] = no; continue; }
          const keys = await page.evaluate(() => [...document.querySelectorAll('.wallet-list button')].map(b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.height]; })); if (keys.some(k => k[2] < 43.9)) out[`${size}: height`] = keys.map(k => k[2]);
          for (const [x, y] of keys) { await page.touchscreen.tap(x, y); await page.waitForTimeout(250); }
          const asked = await page.evaluate(() => globalThis.w4Asked); if (asked.join() !== APPS.join()) out[`${size}: pressed`] = asked;
        }
      }
    } finally { await ctx.close(); }
    assert.deepEqual([out, errors], [{}, []]);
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
