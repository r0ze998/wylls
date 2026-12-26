// The page's own lines over the map do not lie on each other (2026-12-26). The banner of a view that is behind
// (#stale-banner) is two to four lines high on a phone and two on a desktop; the red line of a failed read (#error-line)
// and the notices (#feed) had places meant for a banner of one line, so they hid its lower lines, or lay under it. The
// real game page of a player with a village, a newcomer's (the nation choice) and the spectator's, on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844, 360 x 640, 320 x 568, 667 x 375 and
// 844 x 390 (phones held sideways) and 1440 x 900, in both languages:
//   the banner alone is whole; with the red line, with a notice, and with both, none covers another; when they are gone
//   the banner is whole again;
//   the dial's bell lies on none of the banner's letters; a notice and the red line lie on none of the map's keys;
//   on the page of a player with a village the notice can be seen. Held sideways, the red line and the taller sheet of a page
//   without its reads leave no room for it: it waits wholly behind the sheet (its time stands still, hud/phonelines.mjs) and
//   is seen again when the red line goes.
// The red line is a real one: the page's reads are refused. "Behind" and the notice are put in the page's store.
// Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}
/** Hold the store: `behind` seconds behind, and one notice (or none). The page draws both itself. */
async function hold({ behind, notice }) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  if (!globalThis.__hold) {
    globalThis.__hold = {};
    Object.defineProperty(FS, 'stale', { configurable: true, enumerable: true, get: () => globalThis.__hold.stale, set: () => {} });
    Object.defineProperty(FS, 'feed', { configurable: true, enumerable: true, get: () => globalThis.__hold.feed, set: () => {} });
  }
  globalThis.__hold.stale = { stale: behind > 0, behind };
  globalThis.__hold.feed = notice ? [{ id: 'room:1', kind: 'build', bell: FS.nowBell, at: Date.now(), text: notice }] : [];
  FS.feedDismissed = new Set();
  // (a phone's one-line notice leaves after 4 s; a held one does not: hud/phonelines.mjs)
  document.getElementById('feed')?.setAttribute('data-dpl-hold', '1');
  invalidate('hud'); invalidate('panel');
}
/** Where the lines are, which of them lie on each other, on a key of the map or under the dial's bell, and which are hidden. */
function measure() {
  const parts = { banner: document.getElementById('stale-banner'), red: document.getElementById('error-line'), notice: document.querySelector('#feed > .toast') }, at = {}, over = [];
  for (const [k, e] of Object.entries(parts)) {
    if (!e || e.hidden || !e.checkVisibility()) continue;
    const r = e.getBoundingClientRect(); if (!r.height) continue;
    const g = document.createRange(); g.selectNodeContents(e); const words = [...g.getClientRects()].filter(x => x.width > 1);
    at[k] = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: Math.round(r.height), whole: e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1 && words.every(w => w.left >= r.left - .5 && w.right <= r.right + .5 && w.bottom <= r.bottom + .5), onScreen: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
  }
  const names = Object.keys(at);
  names.forEach((a, i) => { for (const b of names.slice(i + 1)) {
    const y = Math.min(at[a].bottom, at[b].bottom) - Math.max(at[a].top, at[b].top), x = Math.min(at[a].right, at[b].right) - Math.max(at[a].left, at[b].left);
    if (x > 1 && y > 1) over.push(`the ${a} and the ${b} lie on each other for ${Math.round(y)} px`);
  } });
  const on = (a, r) => Math.min(a.right, r.right) - Math.max(a.left, r.left) > 1 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 1;
  // (the banner stands between the key columns of a phone and reaches a little over the right one's icons: its own rule)
  for (const key of document.querySelectorAll('.map-tools button, .hud-tl button')) if (key.checkVisibility({ visibilityProperty: true, opacityProperty: true })) for (const k of ['red', 'notice']) if (at[k] && on(at[k], key.getBoundingClientRect())) over.push(`the ${k} lies on the key "${(key.getAttribute('aria-label') || key.textContent).trim()}"`);
  // (a line's letters are as high as its font; the rest of the line's box is air)
  const bell = document.querySelector('.dial-top')?.getBoundingClientRect(), b = parts.banner;
  if (at.banner && bell?.height) {
    const size = parseFloat(getComputedStyle(b).fontSize), g = document.createRange(); g.selectNodeContents(b);
    for (const l of g.getClientRects()) { const air = Math.max(0, (l.height - size) / 2); if (on({ left: l.left, right: l.right, top: l.top + air, bottom: l.bottom - air }, bell)) over.push('the dial\'s bell lies on the banner\'s words'); }
  }
  // seen: the middle and both ends of a line are the line's own
  const top = (x, y) => document.elementsFromPoint(x, y).find(e => getComputedStyle(e).pointerEvents !== 'none' && !e.matches('canvas, svg'));
  for (const [k, r] of Object.entries(at)) {
    const xs = [.1, .5, .9].map(x => r.left + (r.right - r.left) * x);
    r.seen = xs.every(x => top(x, (r.top + r.bottom) / 2)?.closest('#stale-banner, #error-line, #feed > .toast') === parts[k]);
    r.waits = xs.every(x => [r.top + 2, (r.top + r.bottom) / 2, r.bottom - 2].every(y => top(x, y)?.closest('#panel, #hand')));
  }
  return { at, over };
}

const SIZES = { phone: [390, 844, true], small: [360, 640, true], smallest: [320, 568, true], sideways: [667, 375, true], 'sideways-wide': [844, 390, true], desktop: [1440, 900, false] };
const PAGES = [['village', 'index', 'holding', SIZES], ['newcomer', 'index', 'none', { phone: SIZES.phone, small: SIZES.small, smallest: SIZES.smallest, sideways: SIZES.sideways }], ['spectator', 'spectate', 'holding', SIZES]];
const WORDS = { ja: '建設が終わりました：農場', en: 'Construction finished: Farm' };
for (const [who, where, stage, sizes] of PAGES) describe(`the page's own lines over the map: ${who}`, { concurrency: 4 }, () => { before(() => srv.stage(stage)); for (const lang of ['ja', 'en']) for (const [size, [width, height, phone]] of Object.entries(sizes)) test(`${who}, ${size}, ${lang}`, { timeout: 600_000 }, async () => {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage(), errors = [], posts = [], faults = []; let refuse = false;
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    // (the smallest phone gets the longer of the two everyday refusals: "Unknown error (HTTP503)")
    await page.route('**/h/**', r => (!refuse ? r.fallback() : size === 'smallest' ? r.fulfill({ status: 503, body: '' }) : r.abort('connectionrefused')));
    await page.goto(`${NK.pageBase(port)}/frontier/${where}.html`, { timeout: 60_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
    await page.waitForTimeout(1500);
    const look = async (label, { banner, red, notice }, wholeBanner) => {
      await page.waitForFunction(([b, r, n]) => {
        const up = e => !!e && !e.hidden && e.checkVisibility() && e.getBoundingClientRect().height > 0;
        return up(document.getElementById('stale-banner')) === b && up(document.getElementById('error-line')) === r && up(document.querySelector('#feed > .toast')) === n;
      }, [banner, red, notice]);
      await page.waitForTimeout(400);
      const m = await page.evaluate(measure);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${who}-${size}-${lang}-${label}.png` });
      for (const x of m.over) faults.push(`${label}: ${x}`);
      // (the spectator's page does not load hud/livehud.mjs: on a wide phone held sideways a notice stands above the top of the
      //  screen there, banner or not. Not this check's matter)
      for (const [k, r] of Object.entries(m.at)) if (!r.onScreen && !(k === 'notice' && who === 'spectator' && size === 'sideways-wide')) faults.push(`${label}: the ${k} runs off the screen`);
      if (wholeBanner && !m.at.banner.whole) faults.push(`${label}: the banner's sentence is cut`);
      if (red && !m.at.red.whole) faults.push(`${label}: the red line is cut`);
      for (const k of who === 'village' ? ['banner', 'red', 'notice'] : ['banner', 'red']) if (m.at[k] && !m.at[k].seen && !(k === 'notice' && red && size === 'sideways' && m.at[k].waits)) faults.push(`${label}: the ${k} is covered`);
      return m;
    };
    /** The page asks at once when it is shown again (app.mjs seasonLoop): no 30 s wait. */
    const poll = () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await page.evaluate(hold, { behind: 1234, notice: null }); await look('banner', { banner: true, red: false, notice: false }, true);
    await page.evaluate(hold, { behind: 1234, notice: WORDS[lang] }); await look('banner-notice', { banner: true, red: false, notice: true });
    refuse = true; await poll(); await look('banner-red-notice', { banner: true, red: true, notice: true });
    refuse = false; await poll(); await look('banner-notice-again', { banner: true, red: false, notice: true });
    refuse = true; await page.evaluate(hold, { behind: 1234, notice: null }); await poll(); await look('banner-red', { banner: true, red: true, notice: false });
    refuse = false; await poll(); await look('banner-again', { banner: true, red: false, notice: false }, true);
    assert.deepEqual(faults, []);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
