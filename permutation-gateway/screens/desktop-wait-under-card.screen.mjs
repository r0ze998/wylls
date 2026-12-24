// fix-desktop-wait-under-card-1223 (reports/fix-sideways-wait-column-1223.md D-…-5, reports/fix-about-box-desktop-1223.md
// D-…-1), in a real browser on the keyless screens fixture (no chain, no key, no relay, no cargo build): on a wide
// screen (1024 × 768, 1280 × 800, 1366 × 768) "While you wait" (`.rail .waitp`) is not shown behind an open card of the
// village bar, nor behind the bar itself while a sheet in the corner lifts it; it is back when the card or the sheet
// closes. At 1440 × 900 a card does not reach the column and "While you wait" stays; the lifted bar hides it there too.
// Every frame in between is watched: none shows it under a card or the bar, or above the search button's foot.
// Nothing is sent: every non-GET request is counted. The browser is muted and the page's own sound is off.
// Run from this folder: node --test desktop-wait-under-card.screen.mjs
//   DESKTOP_WAIT_PORT=<port>   a fixed port for the fixture server
//   DESKTOP_WAIT_CSS=<file>    serve this file as /frontier/frontier.css (main's copy: the checks then FAIL — the "before")
//   SHOT_DIR=<dir>             screenshots; DESKTOP_WAIT_LOG=1 prints every measurement
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX, HOME } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const CSS = process.env.DESKTOP_WAIT_CSS ? readFileSync(process.env.DESKTOP_WAIT_CSS, 'utf8') : null;
let srv, browser, base;
before(async () => {
  srv = await startServer({ keyless: true, port: Number(process.env.DESKTOP_WAIT_PORT) || 0 });
  srv.stage('holding');
  const port = Number(new URL(srv.url).port);
  base = NK.pageBase(port);
  browser = await chromium.launch(muted(NK.launchOptions(port)));
});
after(async () => { await browser?.close(); await srv?.close(); });

/** "While you wait", the village bar and its card as the page shows them now (a box is null while hidden), and where they cross. */
function read() {
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
  const R = e => { if (!vis(e)) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
  const cross = (a, b) => (a && b && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1 ? `${Math.min(a.r, b.r) - Math.max(a.l, b.l)} × ${Math.min(a.b, b.b) - Math.max(a.t, b.t)}` : null);
  const rail = document.getElementById('rail'), pop = document.getElementById('hand-pop');
  const wait = R(rail?.querySelector('.waitp')), bar = R(document.getElementById('hand')), card = pop?.dataset.mode === 'card' ? R(pop) : null;
  const tab = rail?.querySelector('.waitp-tab');
  // (what the pointer finds at the middle of the tab: the tab itself, or nothing of the panel while it is hidden)
  let tabOnTop = null;
  if (vis(tab)) { const r = tab.getBoundingClientRect(), t = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); tabOnTop = !!t && tab.contains(t); }
  return { wait, bar, card, panel: R(document.getElementById('panel')), search: R(document.getElementById('search-btn')), underCard: cross(wait, card), underBar: cross(wait, bar), tabOnTop, hand: document.body.dataset.hand ?? '', drawer: document.body.dataset.drawer ?? '', mark: document.body.dataset.liveWait ?? '' };
}
/** From now on, every frame: the frames "While you wait" showed under a card, under the bar, or above the search button's foot. */
function watchFrames() {
  window.__dw = { frames: 0, bad: [] };
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
  const cross = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const f = () => {
    window.__dw.frames++;
    const w = document.querySelector('#rail .waitp'), pop = document.getElementById('hand-pop'), bar = document.getElementById('hand'), sb = document.getElementById('search-btn');
    if (vis(w)) {
      const r = w.getBoundingClientRect(), note = what => { if (window.__dw.bad.length < 40) window.__dw.bad.push(`${what} (its box ${Math.round(r.left)}–${Math.round(r.right)} × ${Math.round(r.top)}–${Math.round(r.bottom)}, hand ${document.body.dataset.hand ?? ''}, sheet ${document.body.dataset.drawer ?? ''})`); };
      if (pop?.dataset.mode === 'card' && vis(pop) && cross(r, pop.getBoundingClientRect())) note('under the card');
      if (vis(bar) && cross(r, bar.getBoundingClientRect())) note('under the bar');
      if (vis(sb) && r.top < sb.getBoundingClientRect().bottom) note('above the search button\'s foot');
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}

async function openPage(w, h, lang) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: lang === 'en' ? 'en-US' : 'ja-JP', timezoneId: 'UTC' });
  await NK.prepare(ctx, srv.viewer, { lang });
  // (the page's own sound off, and anything that would play is muted — over the browser's --mute-audio)
  await ctx.addInitScript(() => {
    try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch {}
    document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
  });
  if (CSS) await ctx.route(u => u.pathname === '/frontier/frontier.css', r => r.fulfill({ status: 200, contentType: 'text/css', body: CSS }));
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
  await page.goto(`${base}/frontier/index.html?at=${HOME.p},${HOME.q},${HOME.tile},1.0`);
  await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading');
  await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); for (let i = 0; i < 120 && !(FS.holdings ?? []).length; i++) await new Promise(r => setTimeout(r, 250)); });
  await page.waitForFunction(() => !!document.querySelector('.rail .waitp-tab'));
  await page.waitForTimeout(1200);
  return { ctx, page, errors, posts };
}
/** The viewer's village is pressed where `?at=` centred it; the village bar comes up. */
async function raiseBar(page) {
  const pt = await page.evaluate(() => { const r = document.querySelector('#frontier-map canvas, canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  for (const [dx, dy] of [[0, 0], [0, -12], [0, 12], [-14, 0], [14, 0], [0, -24], [0, 24]]) {
    await page.mouse.move(pt.x + dx, pt.y + dy); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up();
    try { await page.waitForFunction(() => document.body.dataset.hand === 'village', null, { timeout: 1500 }); return; } catch { /* the next point */ }
  }
  throw new Error('the village bar did not come up');
}
const closeCard = async page => {
  await page.evaluate(() => [...document.querySelectorAll('#hand-pop button')].find(b => /close|閉じる/i.test(b.getAttribute('aria-label') ?? ''))?.click());
  await page.waitForFunction(() => !document.querySelector('#hand-pop[data-mode="card"]:not([hidden])'));
};

// [width, height, an open card of the bar reaches the left column (under 1400 px)]
const CASES = [[1024, 768, true], [1280, 800, true], [1366, 768, true], [1440, 900, false]];
for (const [w, h, cardCovers] of CASES) for (const lang of ['en', 'ja']) test(`${w} × ${h} (${lang}): "While you wait" is ${cardCovers ? 'hidden behind an open card of the bar' : 'clear of an open card and stays'}, hidden behind the bar a sheet lifts, and back after`, { timeout: 90_000 }, async () => {
  const { ctx, page, errors, posts } = await openPage(w, h, lang);
  const settled = async name => {
    await page.waitForTimeout(900);
    const s = await page.evaluate(read);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/desktop-wait-${w}x${h}-${lang}-${name}.png` });
    if (process.env.DESKTOP_WAIT_LOG) console.log(`${w}x${h} ${lang} ${name}: ${JSON.stringify(s)}`);
    return s;
  };
  const shownClear = (s, what) => {
    assert.notEqual(s.wait, null, `${what}: "While you wait" shows (${JSON.stringify(s)})`);
    assert.equal(s.underCard, null, `${what}: not under a card`);
    assert.equal(s.underBar, null, `${what}: not under the bar`);
    assert.equal(s.tabOnTop, true, `${what}: its tab is in reach`);
    assert.ok(s.wait.t >= s.search.b, `${what}: under the search button (${s.wait.t} ≥ ${s.search.b})`);
  };
  try {
    assert.equal(await page.evaluate(() => document.body.dataset.liveWait ?? ''), '', 'a wide screen: no sideways mark');
    shownClear(await settled('0-rest'), 'at rest');
    await page.evaluate(watchFrames);
    // the village bar up: the panel stands above it, as before
    await raiseBar(page);
    const bar = await settled('1-bar');
    shownClear(bar, 'the bar up');
    assert.notEqual(bar.bar, null);
    // a card of the bar (Train)
    await page.locator('#hand [data-hand="train"]').first().click();
    await page.locator('#hand-pop[data-mode="card"]').waitFor({ state: 'visible' });
    const card = await settled('2-card');
    assert.notEqual(card.card, null, 'the card is open');
    if (cardCovers) {
      // (the premise: the card does reach into the column's place, x 12–300)
      assert.ok(card.card.l < bar.wait.r && card.card.t < bar.wait.b, `the card (${JSON.stringify(card.card)}) reaches the panel's place (${JSON.stringify(bar.wait)})`);
      assert.equal(card.wait, null, `hidden behind the card (${JSON.stringify(card)})`);
    } else shownClear(card, 'a card open, clear of the column');
    await closeCard(page);
    const closed = await settled('3-card-closed');
    shownClear(closed, 'the card closed');
    assert.deepEqual(closed.wait, bar.wait, 'back where it stood with the bar up');
    // a sheet in the corner (More) with the bar up: the bar is lifted above the sheet, over the panel's place
    await page.locator('.tabs [data-tab="more"]').first().click({ force: true });
    await page.waitForFunction(() => document.body.dataset.drawer === 'open');
    const more = await settled('4-bar-lifted');
    assert.equal(more.hand, 'village');
    assert.ok(more.bar.t < bar.bar.t - 100 && more.panel && more.bar.b <= more.panel.t, `the bar is lifted above the sheet (${JSON.stringify(more.bar)}, sheet ${JSON.stringify(more.panel)})`);
    assert.ok(more.bar.t < bar.wait.b && more.bar.l < bar.wait.r, 'the lifted bar stands on the panel\'s place');
    assert.equal(more.wait, null, `hidden behind the lifted bar (${JSON.stringify(more)})`);
    // …and a card over the lifted bar
    await page.locator('#hand [data-hand="train"]').first().click();
    await page.locator('#hand-pop[data-mode="card"]').waitFor({ state: 'visible' });
    const both = await settled('5-bar-lifted-card');
    assert.equal(both.wait, null, `hidden behind the card and the lifted bar (${JSON.stringify(both)})`);
    await closeCard(page);
    // the sheet closed and the hand put down: the column is whole again
    await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click());
    await page.waitForFunction(() => document.body.dataset.drawer !== 'open');
    await page.evaluate(async () => { const { FS, invalidate } = await import('/frontier/fstate.mjs'); FS.hand = null; FS.sel = null; invalidate('map', 'panel', 'tabs'); });
    await page.waitForFunction(() => !document.body.dataset.hand);
    shownClear(await settled('6-back'), 'back at rest');
    // every frame in between
    const seen = await page.evaluate(() => window.__dw);
    assert.ok(seen.frames > 60, `frames were watched (${seen.frames})`);
    assert.deepEqual([...new Set(seen.bad)], [], 'no frame showed it under a card, under the bar, or above the search button');
    assert.deepEqual(posts.filter(x => !x.endsWith('/f/nudge')), [], 'nothing sent');
    assert.deepEqual(errors, [], 'no page or console error');
  } finally { await ctx.close(); }
});
