// fix-sideways-wait-column-1223 (D-playlocal-823-main-2), in a real browser on the keyless screens fixture (no chain, no
// key, no relay): on a phone held sideways "While you wait" (`.rail .waitp`) never stands above the search button — not
// in any frame while the village bar goes up, a card of the bar opens and closes, or the More sheet opens — and it is
// hidden behind an open card and behind the More sheet, and back when they close. With the local test world's folded
// note under the search button (mounted with local play's own module and stylesheet, as flocalplay.mjs does) it starts
// under the note, or is hidden where under 60 px is left (844 × 390). Nothing is sent: every non-GET request is counted.
// The browser is muted and the page's own sound is off.
// Run from this folder: node --test sideways-wait-column.screen.mjs      (SIDEWAYS_WAIT_PORT=<port> for a fixed port)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX, HOME } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

let srv, browser, base;
before(async () => {
  srv = await startServer({ keyless: true, port: Number(process.env.SIDEWAYS_WAIT_PORT) || 0 });
  srv.stage('holding');
  const port = Number(new URL(srv.url).port);
  base = NK.pageBase(port);
  browser = await chromium.launch(muted(NK.launchOptions(port)));
});
after(async () => { await browser?.close(); await srv?.close(); });

/** "While you wait" as the page shows it now: its tab's box cut to the column's (which scrolls), or null while hidden; the limit it must start under. */
function readWait() {
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
  const rail = document.getElementById('rail'), tab = rail?.querySelector('.waitp-tab'), sb = document.getElementById('search-btn'), note = document.getElementById('local-play-session');
  const limit = Math.max(sb.getBoundingClientRect().bottom, note && vis(note) && note.dataset.fold === 'folded' ? note.getBoundingClientRect().bottom : 0);
  let top = null, foot = null;
  if (vis(tab)) { const r = tab.getBoundingClientRect(), c = rail.getBoundingClientRect(), clip = getComputedStyle(rail).overflowY !== 'visible'; if (!(clip && (r.bottom <= c.top || r.top >= c.bottom))) { top = clip ? Math.max(r.top, c.top) : r.top; foot = clip ? Math.min(c.bottom, rail.querySelector('.waitp').getBoundingClientRect().bottom) : rail.querySelector('.waitp').getBoundingClientRect().bottom; } }
  const s = sb.getBoundingClientRect(), hit = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2);
  return { top, foot, limit, mark: document.body.dataset.liveWait ?? '', hand: document.body.dataset.hand ?? '', drawer: document.body.dataset.drawer ?? '', searchOnTop: !!hit && sb.contains(hit) };
}
/** From now on, every frame: the highest place "While you wait" was seen, and the frames it stood above its limit. */
function watchFrames() {
  window.__wait = { frames: 0, min: null, above: [] };
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
  const f = () => {
    const rail = document.getElementById('rail'), tab = rail?.querySelector('.waitp-tab'), sb = document.getElementById('search-btn'), note = document.getElementById('local-play-session');
    window.__wait.frames++;
    if (vis(tab)) {
      const r = tab.getBoundingClientRect(), c = rail.getBoundingClientRect(), clip = getComputedStyle(rail).overflowY !== 'visible';
      if (!(clip && (r.bottom <= c.top || r.top >= c.bottom))) {
        const top = clip ? Math.max(r.top, c.top) : r.top;
        const limit = Math.max(sb.getBoundingClientRect().bottom, note && vis(note) && note.dataset.fold === 'folded' ? note.getBoundingClientRect().bottom : 0);
        if (window.__wait.min === null || top < window.__wait.min) window.__wait.min = top;
        if (top < limit && window.__wait.above.length < 50) window.__wait.above.push(`${Math.round(top)} < ${Math.round(limit)} (hand ${document.body.dataset.hand ?? ''}, drawer ${document.body.dataset.drawer ?? ''})`);
      }
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}

async function openPage(w, h, lang, local) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: lang === 'en' ? 'en-US' : 'ja-JP', timezoneId: 'UTC', isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await NK.prepare(ctx, srv.viewer, { lang });
  // (the page's own sound off, and anything that would play is muted — over the browser's --mute-audio)
  await ctx.addInitScript(() => {
    try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch {}
    document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
  });
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
  await page.goto(`${base}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`);
  await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
  await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); for (let i = 0; i < 120 && !(FS.holdings ?? []).length; i++) await new Promise(r => setTimeout(r, 250)); });
  if (local) await page.evaluate(async () => {
    const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = '/frontier/flocalplay.css';
    await new Promise(r => { sheet.onload = r; sheet.onerror = r; document.head.append(sheet); });
    const { mountSessionNotice } = await import('/frontier/flocalplay-session.mjs');
    mountSessionNotice({ doc: document, win: window });
    // (the note folded, as it stands during play: its "Hide details" key, when it is open)
    const box = document.getElementById('local-play-session');
    if (box.dataset.fold !== 'folded') box.querySelector('.local-play-session-fold')?.click();
  });
  await page.waitForFunction(() => !!document.querySelector('.rail .waitp-tab') && document.body.dataset.liveWait === 'side');
  await page.waitForTimeout(1200);
  return { ctx, page, errors, posts };
}
/** The viewer's village is pressed where `?at=` centred it; the village bar comes up. */
async function raiseBar(page) {
  const pt = await page.evaluate(() => { const r = document.querySelector('#frontier-map canvas, canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  for (const [dx, dy] of [[0, 0], [0, -12], [0, 12], [-14, 0], [14, 0]]) {
    await page.mouse.move(pt.x + dx, pt.y + dy); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up();
    try { await page.waitForFunction(() => document.body.dataset.hand === 'village', null, { timeout: 1500 }); return; } catch { /* the next point */ }
  }
  throw new Error('the village bar did not come up');
}

// [width, height, the local test world's note under the search button, "While you wait" shows above the bar]
const CASES = [[844, 390, false, true], [844, 390, true, false], [932, 430, false, true], [932, 430, true, true]];
for (const [w, h, local, fitsBar] of CASES) for (const lang of ['en', 'ja']) test(`${w} × ${h} (${lang}${local ? ', test-world note' : ''}): "While you wait" never stands above ${local ? 'the note' : 'the search button'}; ${fitsBar ? 'it shows above the village bar' : 'under 60 px above the village bar: hidden'}; hidden behind a card and the More sheet, back after`, { timeout: 90_000 }, async () => {
  const { ctx, page, errors, posts } = await openPage(w, h, lang, local);
  const shot = async name => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/wait-${w}x${h}-${lang}${local ? '-local' : ''}-${name}.png` }); };
  const settled = async () => { await page.waitForTimeout(900); return page.evaluate(readWait); };
  const inBounds = (s, what) => { if (s.top !== null) assert.ok(s.top >= s.limit + 8 - 1, `${what}: its top ${s.top} is 8 px under ${s.limit} (${JSON.stringify(s)})`); assert.equal(s.searchOnTop, true, `${what}: the search button is not covered`); };
  try {
    const rest = await settled();
    assert.notEqual(rest.top, null, 'at rest the column shows "While you wait"');
    inBounds(rest, 'at rest');
    await page.evaluate(watchFrames);
    // the village bar up
    await raiseBar(page);
    const bar = await settled();
    await shot('1-bar');
    assert.equal(bar.mark, fitsBar ? 'fit' : 'fold');
    if (fitsBar) { assert.notEqual(bar.top, null, 'it shows above the bar'); assert.ok(bar.foot - bar.top >= 60, `60 px or more of it (${JSON.stringify(bar)})`); } else assert.equal(bar.top, null, 'hidden: under 60 px of room');
    inBounds(bar, 'the bar up');
    // a card of the bar (Train): hidden behind it; back when it closes
    await page.locator('#hand [data-hand="train"]').first().click();
    await page.locator('#hand-pop[data-mode="card"]').waitFor({ state: 'visible' });
    const card = await settled();
    await shot('2-card');
    assert.equal(card.top, null, `hidden behind the card (${JSON.stringify(card)})`);
    await page.evaluate(() => [...document.querySelectorAll('#hand-pop button')].find(b => /close|閉じる/i.test(b.getAttribute('aria-label') ?? ''))?.click());
    await page.waitForFunction(() => !document.querySelector('#hand-pop[data-mode="card"]:not([hidden])'));
    const closed = await settled();
    assert.equal(closed.top === null, !fitsBar, `the card closed: as with the bar alone (${JSON.stringify(closed)})`);
    inBounds(closed, 'the card closed');
    // the More sheet with the bar up: hidden
    await page.locator('.tabs [data-tab="more"]').first().click({ force: true });
    await page.waitForFunction(() => document.body.dataset.drawer === 'open');
    const more = await settled();
    await shot('3-more');
    assert.equal(more.top, null, `hidden behind the More sheet (${JSON.stringify(more)})`);
    assert.equal(more.searchOnTop, true);
    // the sheet closed and the hand put down: the column is whole again, under its limit
    await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click());
    await page.waitForFunction(() => document.body.dataset.drawer !== 'open');
    await page.evaluate(async () => { const { FS, invalidate } = await import('/frontier/fstate.mjs'); FS.hand = null; FS.sel = null; invalidate('map', 'panel', 'tabs'); });
    await page.waitForFunction(() => document.body.dataset.liveWait === 'side');
    const back = await settled();
    await shot('4-back');
    assert.notEqual(back.top, null, 'it is back');
    inBounds(back, 'back at rest');
    // every frame in between
    const seen = await page.evaluate(() => window.__wait);
    assert.ok(seen.frames > 60, `frames were watched (${seen.frames})`);
    assert.deepEqual(seen.above, [], `no frame showed it above its limit (highest: ${seen.min})`);
    assert.deepEqual(posts.filter(x => !x.endsWith('/f/nudge')), [], 'nothing sent');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
