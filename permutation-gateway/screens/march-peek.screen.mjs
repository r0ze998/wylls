// On a phone the order card opens low, its body folded away. With no destination chosen yet that body held the only choices
// there are — the nearby places — and nothing said so: "Choose land to march to" opened a card with a Cancel button (lane 6,
// playtest problem 2 of 2026-12-26). They stand in one row above the foot now: this check opens the card as a player does,
// on the real game page over the fixture server (a FIXTURE herald, no chain, no key), at 390 x 844 and 375 x 667 in both
// languages, and presses one. Muted; nothing is sent. Not run in CI.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures>
//   CSS_FILE=<another frontier.css to try instead: the one before this change shows the fault>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { LATEST_UNIX } from './world.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage: the browser is muted anyway */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** The row and the foot as drawn: which buttons a finger can reach without moving anything. */
function measure() {
  const sheet = document.getElementById('panel'), body = sheet.querySelector('.order-body'), foot = sheet.querySelector('.order-foot');
  const reach = b => { const r = b.getBoundingClientRect(), x = Math.min(r.right, innerWidth) / 2 + Math.max(r.left, 0) / 2, y = (r.top + r.bottom) / 2; return r.width > 0 && r.height > 0 && x > 0 && x < innerWidth && b.contains(document.elementFromPoint(x, y)); };
  const row = [...sheet.querySelectorAll('.quick-dest button')], tabs = document.querySelector('.tabs').getBoundingClientRect(), f = foot.getBoundingClientRect();
  return { sheet: sheet.dataset.sheet, all: row.length, reach: row.filter(reach).length, tall: Math.min(...row.map(b => b.getBoundingClientRect().height)), lines: new Set(row.filter(b => b.checkVisibility()).map(b => Math.round(b.getBoundingClientRect().top))).size,
    shown: [...body.children].filter(e => e.checkVisibility()).map(e => e.className), foot: [...foot.querySelectorAll('button')].every(reach), clear: f.bottom <= tabs.top + 1, map: Math.round(sheet.getBoundingClientRect().top), wide: document.documentElement.scrollWidth <= innerWidth };
}

describe('the order card at its lowest on a phone', { concurrency: 1 }, () => { for (const [width, height] of [[390, 844], [375, 667]]) for (const lang of ['ja', 'en']) test(`${width} x ${height}, ${lang}: the nearby places are in sight and one press chooses`, { timeout: 120_000 }, async () => {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), errors = [], posts = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
    if (process.env.CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(process.env.CSS_FILE) }));
    await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-tab="hosts"]:visible').first().tap();
    await page.locator('#panel-body button[data-act="compose"]:not([disabled])').first().tap();
    await page.locator('#panel-body > .order-empty').waitFor();
    // (the fixture has one place near this host; a war has six castles and the camps: four more of them, put in the page's own store)
    await page.evaluate(async () => {
      const { FS, invalidate } = await import('/frontier/fstate.mjs'), [first] = FS.compose.quick, o = FS.compose.origin, list = [first, { ...first, tile: 5, kind: 'home' }, { p: o.p, q: o.q, tile: 9, kind: 'castle', reinforce: true }, { p: o.p, q: o.q, tile: 11, kind: 'castle' }, { ...first, tile: 12, strong: true }];
      Object.defineProperty(FS.compose, 'quick', { configurable: true, enumerable: true, get: () => list, set() {} });
      invalidate('panel');
    });
    await page.locator('.quick-dest li').nth(4).waitFor({ state: 'attached' });
    for (let i = 0; i < 4 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'peek'; i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(350); }
    await page.waitForTimeout(400);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/march-peek-${width}-${lang}.png` });
    const m = await page.evaluate(measure);
    assert.equal(m.sheet, 'peek');
    assert.ok(m.all >= 2, `the fixture has nearby places: ${m.all}`);
    assert.ok(m.reach >= 2, `at least two in sight, to be pressed as they stand: ${JSON.stringify(m)}`);
    assert.deepEqual([m.lines, m.shown.length, m.shown.at(-1)], [1, 2, 'quick-dest'], `one row under its heading, and nothing else of the folded part: ${m.shown}`);
    assert.ok(m.tall >= 40, `tall enough for a finger: ${m.tall}`);
    assert.ok(m.foot && m.clear && m.wide, `the foot stays whole above the tabs: ${JSON.stringify(m)}`);
    assert.ok(m.map > height * .55, `the map keeps more than half of the screen: the sheet begins at ${m.map} of ${height}`);
    await page.locator('.quick-dest button').first().tap();
    await page.locator('#panel-body > .order:not(.order-empty)').waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/march-peek-${width}-${lang}-chosen.png` });
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
