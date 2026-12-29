// launch-lane7 (2026-12-29): the notices of the watching page and of the practice page stand in the window. The two pages have no hud/livehud.mjs, and their notices stood on
// a foot of 420 px: on a phone held sideways (844 x 390) not one was in sight, on a small one they lay behind the sheet, and in a laptop's window the newest of three was cut.
// By hand:  node --test permutation-gateway/screens/spectate-notices.screen.mjs   SHOTS=<folder> writes pictures
// The fixture's page (screens/server.mjs) with no key in it; nothing is sent.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, port, browser;
before(async () => { srv = await startServer({ port: 0, keyless: true }); port = Number(new URL(srv.url).port); browser = await chromium.launch(muted(NK.launchOptions(port))); });
after(async () => { await browser?.close(); await srv?.close(); });
const quiet = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('ps-fintro:v1', '1'); } catch { /* no storage */ } };

const NEWS = { ja: ['州 (2, 0) で戦いがありました（ターン 44）', '青の国が州 (3, -1) を取りました', '州 (1, 2) で戦いがありました（ターン 43）'], en: ['There was a battle in province (2, 0) (turn 44)', 'The Blue nation took province (3, -1)', 'There was a battle in province (1, 2) (turn 43)'] };
/** `news` as this turn's notices, the newest first. */
async function put(news) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  FS.feed = news.map((text, i) => ({ id: `notices:${news.length}:${i}`, kind: i === 1 ? 'territory' : 'battle', bell: FS.nowBell, p: 2, q: 0, text, at: Date.now() })); invalidate('panel');
  for (let i = 0; i < 12; i++) await new Promise(r => requestAnimationFrame(r));
}
/** The notices in the page's order: [their words are in sight, whole], [their "Close" is]. */
function sight() {
  const on = (e, x, y) => e.contains(document.elementFromPoint(x, y)), lines = e => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter(r => r.width > 2 && r.height > 4); };
  return [...document.querySelectorAll('#feed > .toast')].filter(e => e.checkVisibility()).map(e => { const x = e.querySelector('.toast-x').getBoundingClientRect(); return [lines(e.querySelector('.toast-text')).every(r => [.05, .5, .95].every(k => on(e, r.left + r.width * k, r.top + r.height / 2))), on(e.querySelector('.toast-x'), x.left + x.width / 2, x.top + x.height / 2)]; });
}

// [width, height, how many of three stand there]: phones held sideways, a laptop's windows, larger ones
const WINDOWS = [[760, 360, 1], [812, 331, 1], [844, 390, 1], [932, 430, 1], [667, 375, 1], [1024, 600, 2], [1280, 720, 2], [1366, 657, 2], [1280, 800, 3], [1440, 900, 3]];
for (const page_ of ['spectate', 'practice']) for (const lang of ['ja', 'en']) test(`${page_}, ${lang}: the notices are in sight, the newest first, with the key that closes them`, { timeout: 300_000 }, async () => {
  for (const touch of [true, false]) {
    const ctx = await browser.newContext({ viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(15_000);
      const page = await ctx.newPage(), errors = [], posts = []; page.on('pageerror', e => errors.push(String(e))); page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
      await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500)); await page.goto(`${NK.pageBase(port)}/frontier/${page_}.html`, { timeout: 60_000 });
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 }); await page.waitForTimeout(1500);
      // (the practice page's own sheet is as wide as the window and hides the map with its notices: they are looked at with the sheet put away)
      for (const drawer of page_ === 'spectate' ? ['closed', 'open'] : ['closed']) for (const [w, h, all] of WINDOWS.filter(x => (x[1] < 481) === touch)) {
        await page.setViewportSize({ width: w, height: h });
        for (let i = 0; i < 4 && (await page.locator('#panel').getAttribute('data-drawer')) !== drawer; i++) { await page.evaluate(d => document.querySelector(d === 'open' ? '.tabs [data-act="drawer-open"]' : '#panel [data-act="drawer-close"]')?.click(), drawer); await page.waitForTimeout(400); }
        for (const n of [1, 3]) {
          await page.evaluate(put, NEWS[lang].slice(0, n)); await page.waitForTimeout(300); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${page_}-${lang}-${w}x${h}-${drawer}-${n}.png` });
          assert.deepEqual(await page.evaluate(sight), Array.from({ length: Math.min(n, all) }, () => [true, true]), `${w} x ${h}, the sheet ${drawer}, ${n} of them`);
        }
      }
      assert.deepEqual([errors, posts], [[], []]); await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  }
});
