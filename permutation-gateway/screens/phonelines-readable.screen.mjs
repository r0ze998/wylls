// The notices of a phone during play (hud/phonelines.mjs) are readable (p3-phonelines-phone-readability, 2026-12-25): the
// real game page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key) at 390 x 844,
// at 667 x 375 (a phone held sideways: the village bar is one row; once more in a browser without `checkVisibility`: that is
// an iPhone 8, which has this screen and no Safari 17.4) and at 1440 x 900 (never a one-line notice), in both languages.
// With the page at rest and with the village bar up: the one-line notice is in sight, one line, its × large enough and in
// the clear, over no key of the page, its words stand out (4.5:1, the ground read from the picture); it leaves after ~4 s; a
// tap opens the whole card, whose "View" can be reached. A notice that comes behind an open card of the bar waits there and
// leaves only after it was in sight. The opened card's own line breaks: hud/feed.mjs (#952), not here.
// The notices are put in the page's store, not reached by play. Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures>
//   SCREEN_FILE=<another phonelines.mjs to try instead: the one before this check shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { HOME } from './world.mjs';
import { until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, CARD = '#feed > .toast';
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}
/** One notice in the page's store, just come (null: none). */
async function put(n) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  if (!globalThis.__hold) {
    globalThis.__hold = []; Object.defineProperty(FS, 'feed', { configurable: true, enumerable: true, get: () => globalThis.__hold, set: () => {} });
    // (the fixture's world stands still: after a minute the page says it is behind, and that banner takes the notice's room. Its own check: banners-room.screen.mjs)
    Object.defineProperty(FS, 'stale', { configurable: true, enumerable: true, get: () => ({ stale: false, behind: 0 }), set: () => {} });
  }
  const { p, q } = FS.holdings[0];
  globalThis.__hold = n ? [{ p, q, bell: FS.nowBell, at: Date.now(), ...n }] : []; FS.feedDismissed = new Set(); invalidate('hud');
}
/** What is wrong with the notice in sight, and where its words are. */
function measure([sel, min]) {
  const t = document.querySelector(sel), out = [], say = e => (e?.getAttribute?.('aria-label') || e?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const at = e => { const r = e.getBoundingClientRect(); return document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); };
  const r = t.getBoundingClientRect(), line = t.hasAttribute('data-dpl-line'), text = t.querySelector('.toast-text'), x = t.querySelector('.toast-x'), xr = x.getBoundingClientRect();
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  if (r.left < 0 || r.right > innerWidth || r.top < 0) out.push('it runs off the screen');
  for (const [name, e] of [['its words', text], ['its ×', x]]) if (!t.contains(at(e))) out.push(`${name} under #${at(e)?.closest('[id]')?.id}`);
  // (every corner of the box is in sight, not its middle alone: a bar over half a line of words)
  for (const [px, py] of [[r.left + 14, r.top + 5], [r.right - 14, r.top + 5], [r.left + 14, r.bottom - 5], [r.right - 14, r.bottom - 5]]) if (!t.contains(document.elementFromPoint(px, py))) out.push(`a corner of it under #${document.elementFromPoint(px, py)?.closest('[id]')?.id}`);
  if (xr.width < min || xr.height < min) out.push(`× is ${Math.round(xr.width)} x ${Math.round(xr.height)}`);
  if (line && r.height > 56) out.push(`a one-line notice ${Math.round(r.height)} px high`);
  if (line && getComputedStyle(text).textOverflow !== 'ellipsis') out.push('cut without "…"');
  if (!line && text.scrollWidth > text.clientWidth + 1) out.push('its words are cut');
  for (const k of document.querySelectorAll('button, a[href], input')) { const b = k.getBoundingClientRect(); if (b.width && !t.contains(k) && (k.checkVisibility?.({ visibilityProperty: true }) ?? getComputedStyle(k).visibility === 'visible') && t.contains(at(k))) out.push(`it lies over the page's key "${say(k)}"`); }
  const w = text.getBoundingClientRect();
  return { line, out, ink: getComputedStyle(text).color, box: { x: w.x, y: w.y, width: w.width, height: Math.min(w.height, r.bottom - w.y - 2) } };
}
/** The contrast of `ink` against the ground in the picture (the half of its pixels furthest from the ink, the middle one). */
const contrast = (page, png, ink) => page.evaluate(async ([b64, ink]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' })), g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = c => { const [r, gr, b] = c.map(v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * gr + .0722 * b; };
  const i = lum(ink.match(/[\d.]+/g).slice(0, 3).map(Number)), d = g.getImageData(0, 0, bmp.width, bmp.height).data, ls = [];
  for (let k = 0; k < d.length; k += 4) ls.push(lum([d[k], d[k + 1], d[k + 2]]));
  ls.sort((a, b) => Math.abs(b - i) - Math.abs(a - i)); const bg = ls[Math.floor(ls.length / 4)];
  return +((Math.max(i, bg) + .05) / (Math.min(i, bg) + .05)).toFixed(2);
}, [png.toString('base64'), ink]);
/** What is wrong with the village bar's keys (`row`: one row of icon and word). */
function bar([min, row]) {
  const keys = [...document.querySelectorAll('#hand .hand-btn')], out = [], box = e => e.getBoundingClientRect();
  if (!keys.length) return ['no keys'];
  if (row && new Set(keys.map(k => Math.round(box(k).top))).size > 1) out.push('more than one row');
  keys.forEach((k, i) => {
    const r = box(k), w = k.querySelector('.hand-word'), g = document.createRange(); g.selectNodeContents(w); const b = g.getBoundingClientRect(), ic = box(k.querySelector('.hand-ic')), name = w.textContent;
    if (r.height < min || r.width < min) out.push(`${name}: ${Math.round(r.width)} x ${Math.round(r.height)}`);
    if (r.left < 0 || r.right > innerWidth || (i && r.left < box(keys[i - 1]).right - .5 && r.top < box(keys[i - 1]).bottom)) out.push(`${name}: over its neighbour or the edge`);
    if (b.left < r.left || b.right > r.right || b.bottom > r.bottom + .5 || w.scrollWidth > w.clientWidth + 1) out.push(`${name}: its word is cut`);
    // (held upright a long English label stands on two lines, parted at a space ("Form a / host", hand.mjs wordLines): never inside a word, and sideways on one)
    const lines = () => new Set([...g.getClientRects()].filter(x => x.width > 1).map(x => Math.round(x.top / 6))).size, tw = document.createTreeWalker(w, NodeFilter.SHOW_TEXT);
    if (row && lines() > 1) out.push(`${name}: its word is on two lines`);
    for (let n; (n = tw.nextNode());) for (const m of n.data.matchAll(/\S+/g)) { g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); if (lines() > 1) out.push(`${name}: "${m[0]}" is on two lines`); }
    if (row && b.left < ic.right) out.push(`${name}: its word on its icon`);
    if (!k.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2))) out.push(`${name}: under something`);
  });
  return out;
}

const SCREENS = [['phone', 390, 844], ['sideways', 667, 375], ['sideways-old', 667, 375, true], ['desktop', 1440, 900]];
describe('the notices of a phone during play', { concurrency: 6 }, () => { for (const lang of ['ja', 'en']) for (const [name, width, height, old] of SCREENS) test(`${name}, ${lang}`, { timeout: 120_000 }, async () => {
  const phone = name !== 'desktop', min = phone ? 44 : 24, faults = [];
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(15_000);
    if (old) await ctx.addInitScript(() => { delete Element.prototype.checkVisibility; });
    const page = await ctx.newPage(), errors = [], posts = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/hud/phonelines.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`, { timeout: 60_000 });
    await until(page, async p => { const { FS } = await import('/frontier/fstate.mjs'); return document.body.dataset.stage !== 'loading' && FS.mode === 'play' && FS.holdings?.length && Number.isInteger(FS.nowBell) && (!p || document.body.classList.contains('dpl-play')); }, phone, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const words = lang === 'ja' ? 'あなたの村に向かって、シンダーの軍勢 12,345 が来ています。第 1,234 ターンに着きます' : 'A host of 12,345 from Cinder is marching on your village. It arrives on turn 1,234';
    // (a line leaves after 4 s, sooner than a busy machine has measured it: the page's own hold — a march being composed sets it — stands while it is looked at)
    const hold = on => page.evaluate(on => document.querySelector('#feed').toggleAttribute('data-dpl-hold', on), on);
    const show = async (id, kind, held = true) => { await hold(held); await page.evaluate(put, { id, kind, text: words }); await page.locator(`${CARD}[data-key="n:${id}"]`).waitFor({ state: 'attached' }); await page.waitForTimeout(350); };
    const gone = async id => { await hold(false); await page.locator(`${CARD}[data-key="n:${id}"]`).waitFor({ state: 'detached', timeout: 15_000 }); };
    const look = async label => {
      const m = await page.evaluate(measure, [CARD, min]); faults.push(...m.out.map(x => `${label}: ${x}`));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${label.replace(/\W+/g, '-')}.png` });
      if (!m.out.length) { const c = await contrast(page, await page.screenshot({ clip: m.box }), m.ink); if (c < 4.5) faults.push(`${label}: contrast ${c}`); }
      return m;
    };
    for (const where of ['at rest', 'bar up']) {
      const id = where.replace(' ', '-');
      if (where === 'bar up') {
        await page.evaluate(put, null); await page.waitForTimeout(300);
        // (a tap on a phone: a mouse left resting there would hold the notice that comes under it)
        const y = await page.evaluate(() => { const r = document.querySelector('#frontier-map canvas, canvas').getBoundingClientRect(); return r.top + r.height / 2; });
        for (const [dx, dy] of [[0, 0], [0, -12], [0, 12], [-14, 0], [14, 0]]) { await (phone ? page.touchscreen.tap(width / 2 + dx, y + dy) : page.mouse.click(width / 2 + dx, y + dy, { delay: 90 })); if (await page.waitForFunction(() => document.body.dataset.hand === 'village', null, { timeout: 1500 }).then(() => true, () => false)) break; }
        assert.equal(await page.evaluate(() => document.body.dataset.hand), 'village', 'the village bar did not come up');
        await page.waitForTimeout(600); faults.push(...(await page.evaluate(bar, [min, phone && width > height])).map(x => `the bar: ${x}`));
      }
      await show(`${id}-line`, 'build');
      assert.equal((await look(where)).line, phone, phone ? 'a phone during play shows a line' : 'a desktop never does');
      if (!phone) { await hold(false); await page.waitForTimeout(4600); assert.equal(await page.locator(CARD).count(), 1, 'a desktop\'s notice does not leave after 4 s'); continue; }
      await gone(`${id}-line`);
      // a warning stays; a tap on its words opens the whole card, and its "View" can be reached
      await show(`${id}-open`, 'incoming'); await page.evaluate(q => document.querySelector(q).click(), `${CARD} .toast-text`); await page.waitForTimeout(300);
      assert.equal((await look(`${where}, opened`)).line, false);
      const seen = await page.evaluate(q => { const t = document.querySelector(q), k = t.querySelector('.toast-acts button'); t.scrollTop = 1e4; const r = k.getBoundingClientRect(), ok = k.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)); return { ok, top: t.scrollTop }; }, CARD);
      if (!seen.ok) faults.push(`${where}, opened: its "View" cannot be reached`);
      // (the page's slow pass, once a second, does not throw the reader back to the top)
      await page.waitForTimeout(1200); assert.equal(await page.evaluate(q => document.querySelector(q).scrollTop, CARD), seen.top, 'it stays where it was scrolled to');
    }
    if (phone) {
      // behind an open card of the bar it waits, and is then shown for its whole time
      await page.evaluate(put, null); await page.locator('#hand .hand-btn').nth(1).tap(); await page.locator('#hand-pop').waitFor(); await page.waitForTimeout(300);
      await show('behind', 'build', false); await page.waitForTimeout(4600);
      if (!await page.locator(CARD).count()) faults.push('behind a card: it left without having been seen');
      else { await hold(true); await page.locator('#hand-pop .pop-x').tap(); await page.locator('#hand-pop').waitFor({ state: 'hidden' }); await page.waitForTimeout(700); await look('after the card'); await gone('behind'); }
    }
    assert.deepEqual(faults, []);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
