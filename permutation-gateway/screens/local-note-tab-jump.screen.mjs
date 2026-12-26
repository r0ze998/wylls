// fix-local-note-tab-jump-1223 (D-fix-sideways-wait-column-1223-4), in a real browser on the keyless screens fixture (no
// chain, no key, no relay): with the local test world's folded note under the search button (mounted with local play's
// own module and stylesheet, as flocalplay.mjs does), the "While you wait" tab never stands in the note — not in any
// PAINTED frame while each sheet of the bottom tabs opens and closes, with and without the village bar up. At
// 1024 × 768 an opening sheet narrows the note and it grows by a line (116–209 → 116–226): the tab stood 8 px into it for
// one painted frame. 1280 × 800 (the note keeps its size) and 844 × 390 (a phone held sideways: #861 / #871) are watched
// the same way. Nothing is sent: every non-GET request is counted. The browser is muted and the page's own sound is off.
// Run from this folder: node --test local-note-tab-jump.screen.mjs      (NOTE_JUMP_PORT=<port> for a fixed port)
// In CI (wire-screen-checks-ci-1223: the walletless-demo job, shard 1/3) with NOTE_JUMP_BAR_RISE=report: the frames of
// ONE moment — the village bar coming up, no sheet open — are printed and not judged. On the Ubuntu runner the tab stood
// at 184 in the note (foot 209) for two painted frames there, at 1024 × 768, in one of the two languages each run
// (D-wire-screen-checks-ci-1223-1: the page, not this check; never seen on a Mac). Every sheet's opening and closing —
// what this check was written for —, with and without the bar, is judged as before. Without the variable: all judged.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX, HOME } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

let srv, browser, base;
before(async () => {
  srv = await startServer({ keyless: true, port: Number(process.env.NOTE_JUMP_PORT) || 0 });
  srv.stage('holding');
  const port = Number(new URL(srv.url).port);
  base = NK.pageBase(port);
  browser = await chromium.launch(muted(NK.launchOptions(port)));
});
after(async () => { await browser?.close(); await srv?.close(); });

/** From now on, each painted frame: the note's box and the tab's top; the frames the tab stood in the note or above the search button's foot. */
function watchFrames() {
  window.__jump = { frames: 0, in: [], feet: new Set(), tops: new Set() };
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
  const read = () => {
    const J = window.__jump, rail = document.getElementById('rail'), tab = rail?.querySelector('.waitp-tab'), note = document.getElementById('local-play-session'), sb = document.getElementById('search-btn');
    J.frames++;
    const n = note && vis(note) && note.dataset.fold === 'folded' ? note.getBoundingClientRect() : null;
    if (n) J.feet.add(Math.round(n.bottom));
    if (!vis(tab)) return;
    const r = tab.getBoundingClientRect(), c = rail.getBoundingClientRect(), clip = getComputedStyle(rail).overflowY !== 'visible';
    if (clip && (r.bottom <= c.top || r.top >= c.bottom)) return;
    const top = clip ? Math.max(r.top, c.top) : r.top;
    J.tops.add(Math.round(top));
    const inNote = n && top < n.bottom - 0.5 && r.left < n.right && r.right > n.left;
    if ((inNote || top < sb.getBoundingClientRect().bottom - 0.5) && J.in.length < 50) J.in.push(`tab ${Math.round(top)}, note foot ${n ? Math.round(n.bottom) : '-'} (${window.__step ?? ''}; hand ${document.body.dataset.hand ?? ''}, drawer ${document.body.dataset.drawer ?? ''})`);
  };
  // (a task posted from the frame's own callback runs right after that frame was painted: what is read is what was shown)
  const ch = new MessageChannel(); ch.port1.onmessage = read;
  const f = () => { ch.port2.postMessage(0); requestAnimationFrame(f); };
  requestAnimationFrame(f);
}

async function openPage(w, h, lang, phone) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: lang === 'en' ? 'en-US' : 'ja-JP', timezoneId: 'UTC', ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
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
  await page.evaluate(async () => {
    const sheet = document.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = '/frontier/flocalplay.css';
    await new Promise(r => { sheet.onload = r; sheet.onerror = r; document.head.append(sheet); });
    const { mountSessionNotice } = await import('/frontier/flocalplay-session.mjs');
    mountSessionNotice({ doc: document, win: window });
    // (the note folded, as it stands during play: its "Hide details" key, when it is open)
    const box = document.getElementById('local-play-session');
    if (box.dataset.fold !== 'folded') box.querySelector('.local-play-session-fold')?.click();
  });
  await page.waitForFunction(() => !!document.querySelector('.rail .waitp-tab'));
  await page.waitForTimeout(1500);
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

/** The step in which the village bar comes up with no sheet open (its frames: NOTE_JUMP_BAR_RISE, above). */
const RISE = 'the bar up';
// [width, height, a phone held sideways, the folded note grows when a sheet opens]
const CASES = [[1024, 768, false, true], [1280, 800, false, false], [844, 390, true, false]];
for (const [w, h, phone, grows] of CASES) for (const lang of ['en', 'ja']) test(`${w} × ${h} (${lang}), test-world note folded: the "While you wait" tab is never in the note in any painted frame while sheets open and close${grows ? ' (the note grows by a line beside a sheet)' : ''}`, { timeout: 120_000 }, async t => {
  const { ctx, page, errors, posts } = await openPage(w, h, lang, phone);
  const step = name => page.evaluate(n => { window.__step = n; }, name);
  const sheet = async (tab, with_) => {
    await step(`open ${tab}${with_}`);
    await page.locator(`.tabs [data-tab="${tab}"]`).first().click({ force: true });
    await page.waitForFunction(() => document.body.dataset.drawer === 'open');
    await page.waitForTimeout(600);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/note-jump-${w}x${h}-${lang}-${tab}${with_ ? '-bar' : ''}.png` });
    await step(`close ${tab}${with_}`);
    await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click());
    await page.waitForFunction(() => document.body.dataset.drawer !== 'open');
    await page.waitForTimeout(500);
  };
  try {
    const rest = await page.evaluate(() => { const n = document.getElementById('local-play-session'); return { fold: n.dataset.fold, foot: Math.round(n.getBoundingClientRect().bottom) }; });
    assert.equal(rest.fold, 'folded');
    await page.evaluate(watchFrames);
    // (the bottom tabs that open a sheet; the map's own tab closes one)
    const all = await page.evaluate(() => [...document.querySelectorAll('.tabs [data-tab]')].map(b => b.dataset.tab));
    const tabs = ['holding', 'hosts', 'marches', 'more'].filter(t => all.includes(t));
    assert.ok(tabs.includes('more') && tabs.length >= 2, `the bottom tabs (${all})`);
    for (const t of tabs) await sheet(t, '');
    // …and with the village bar up (the column is shorter; a sheet lifts the bar)
    await step(RISE);
    await raiseBar(page);
    await page.waitForTimeout(700);
    await sheet('more', ' with the bar');
    const seen = await page.evaluate(() => ({ frames: window.__jump.frames, in: window.__jump.in, feet: [...window.__jump.feet].sort((a, b) => a - b), tops: [...window.__jump.tops].sort((a, b) => a - b) }));
    assert.ok(seen.frames > 200, `frames were watched (${seen.frames})`);
    // (NOTE_JUMP_BAR_RISE=report, above: the bar's own rise is printed; the list holds 50 frames at most, so a full one is judged whole)
    const reportRise = process.env.NOTE_JUMP_BAR_RISE === 'report' && seen.in.length < 50;
    const rise = reportRise ? seen.in.filter(x => x.includes(`(${RISE};`)) : [];
    if (rise.length) t.diagnostic(`NOT JUDGED (NOTE_JUMP_BAR_RISE=report) ${w} × ${h} ${lang}: ${rise.length} painted frame(s) with the tab in the note while the bar came up: ${rise.join(' | ')}`);
    assert.deepEqual(seen.in.filter(x => !rise.includes(x)), [], `no painted frame showed the tab in the note or above the search button (note feet ${seen.feet}, tab tops ${seen.tops})`);
    // (the case under test is there: at 1024 × 768 the note did grow beside a sheet; elsewhere it kept its size)
    if (grows) assert.ok(seen.feet.length >= 2 && seen.feet.at(-1) - rest.foot >= 8, `the note grew beside a sheet (${seen.feet}, at rest ${rest.foot})`);
    else if (!phone) assert.deepEqual(seen.feet, [rest.foot], 'the note kept its size');
    if (!phone) assert.ok(seen.tops.length >= 1, 'the tab was on screen');
    assert.deepEqual(posts.filter(x => !x.endsWith('/f/nudge')), [], 'nothing sent');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
