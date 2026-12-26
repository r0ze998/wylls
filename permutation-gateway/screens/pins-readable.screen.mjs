// The map pins (hud/pins.mjs) are readable (p3-pins-phone-readability, 2026-12-25): the real game page and the spectator's
// page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and
// 1440 x 900, in both languages. Looked at: the list with no pin and with PIN_MAX pins of every kind of name (under "More"
// on the game page, under the standings on the spectator's).
// Measured in the list: nothing is cut, runs out of its box or lies over other words, no word is on two lines, every key
// is large enough and not under anything, words stand out from their ground (4.5:1). Then a pin is taken off and one is
// gone to. Muted; nothing is sent.
// Not checked here: on the map a pin is painted over the words of a village's plate that stands behind it. The order is
// map/fmap.mjs's (`over`: paintPins comes after `realm` and `labels`), not this module's.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { SHOTS } = process.env, LIST = '#panel-body [aria-labelledby="pins-title"]';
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

/** Put these pins in the page's store: the home village's tiles, places near it, every side of the frontier, far rings. */
async function fill(many) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  const { PIN_MAX } = await import('/frontier/hud/pins.mjs');
  const h = FS.holdings?.[0] ?? { p: 1, q: 0 }, rec = FS.provinces?.get?.(`${h.p},${h.q}`)?.province;
  const near = [null, ...Array.from(rec?.sites ?? []).slice(0, 4), rec?.camp?.tile ?? 30, 7].map(tile => ({ p: h.p, q: h.q, tile }));
  const far = [[0, 0, null], [2, 0, null], [0, 2, null], [-2, 2, null], [-2, 0, null], [0, -2, null], [2, -2, null], [-104, 121, null], [128, -104, null], [-104, 121, 44], [0, 0, 30], [1, 1, 3], [-1, 1, 12]].map(([p, q, tile]) => ({ p, q, tile }));
  FS.pins = many ? [...near, ...far].slice(0, PIN_MAX).map((x, i) => ({ ...x, at: i + 1 })) : [];
  invalidate('panel', 'map');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  return FS.pins.length;
}

/** What is wrong with the words and keys of the list as drawn. */
function measure({ sel, min }) {
  const root = document.querySelector(sel), box = document.getElementById('panel-body'), B = box.getBoundingClientRect(), out = [], say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60);
  const nodes = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !n.parentElement.matches('.fold-doc h3')) nodes.push(n);   // (the fold says the title; the h3 is for a screen reader)
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('the page is wider than the screen');
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) { const k = (n.parentElement.closest('button') ?? root).getBoundingClientRect(); if (r.left < k.left - .5 || r.right > k.right + .5 || r.top < k.top - .5 || r.bottom > k.bottom + .5 || r.right > B.right) out.push(`out of its box: ${say(n.data)}`); }
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of root.querySelectorAll('*')) if (!e.closest('svg') && !e.matches('.fold-doc h3') && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  let low = 99;
  for (const n of nodes) {
    let e = n.parentElement, back = null; const fg = rgba(getComputedStyle(e).color);
    for (; e && !back; e = e.parentElement) { const s = getComputedStyle(e), g = s.backgroundImage.includes('linear-gradient') ? (s.backgroundImage.match(/rgba?\([^)]*\)/g) ?? []).map(rgba) : []; if (g.length && g.every(c => c[3] > 250)) back = g; else if (rgba(s.backgroundColor)[3] > 250) back = [rgba(s.backgroundColor)]; }
    if (!back) out.push(`no ground found: ${say(n.data)}`);
    for (const b of back ?? []) { const [x, y] = [lum(fg), lum(b)].sort((p, q) => q - p), k = (x + .05) / (y + .05); low = Math.min(low, k); if (k < 4.5) out.push(`contrast ${k.toFixed(2)}: ${say(n.data)}`); }
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [], lines = r => new Set(r.map(x => Math.round(x.top / 6))).size;
  // (a pair of coordinates, a ring's number and "Ring 2" are one word to a reader)
  for (const n of nodes) {
    for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && lines(rects(n, s.index, s.index + s.segment.length)) > 1) broken.push(`${s.segment} in ${say(n.data)}`);
    for (const s of n.data.matchAll(/第\d+輪|-?\d+,-?\d+|ring \d+/g)) if (lines(rects(n, s.index, s.index + s[0].length)) > 1) broken.push(`${s[0]} in ${say(n.data)}`);
  }
  // a name stands beside its icon, not under it; it is said once; 「州」 / "Province" and its coordinates are on one line
  for (const k of root.querySelectorAll('[data-act="goto-pin"]')) {
    const i = k.querySelector('svg').getBoundingClientRect(), n = nodes.find(n => k.contains(n)), r = rects(n);
    if (r.some(x => x.left < i.right)) out.push(`the name is under its icon: ${say(n.data)}`);
    const at = [...n.data.matchAll(/(?:州|province)\s(-?\d+,-?\d+)/gi)]; if (new Set(at.map(m => m[1])).size !== at.length) out.push(`said twice: ${say(n.data)}`);
    for (const m of at) if (lines(rects(n, m.index, m.index + m[0].length)) > 1) broken.push(`${m[0]} in ${say(n.data)}`);
  }
  let least = 999; const tall = Math.max(0, ...[...root.querySelectorAll('li')].map(e => e.getBoundingClientRect().height));
  for (const e of root.querySelectorAll('button')) {
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect(); least = Math.min(least, r.width, r.height); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(e.textContent) || e.dataset.act}`);
    for (const x of [.1, .5, .9]) { const at = document.elementFromPoint(r.left + r.width * x, (r.top + r.bottom) / 2); if (!e.contains(at)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent) || e.dataset.act}`); }
  }
  return { out, broken, low: Math.round(low * 100) / 100, least: Math.round(least), tall: Math.round(tall), names: [...root.querySelectorAll('[data-act="goto-pin"]')].map(e => say(e.textContent)), labels: [...root.querySelectorAll('[data-act="pin-toggle"]')].map(e => e.getAttribute('aria-label')) };
}

describe('pins', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) for (const path of ['index', 'spectate']) {
  test(`${name}, ${lang}, ${path}.html: the list can be read and every key pressed`, async t => {
    const phone = min === 44, play = path === 'index', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      const press = l => (phone ? l.tap() : l.click()), shot = async at => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${path}-${at}.png` }); };
      const keep = (at, m) => { log[at] = m; found.push(...m.out.map(x => `${at}: ${x}`)); broken.push(...m.broken.map(x => `${at}: ${x}`)); };
      const pins = () => page.evaluate(async () => (await import('/frontier/fstate.mjs')).FS.pins);
      const raise = async () => { if (!phone) return; const h = page.locator('[data-sheet-handle]'); for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) { await h.click(); await page.waitForTimeout(400); } };
      await page.goto(`${NK.pageBase(port)}/frontier/${path}.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await until(page, async () => Array.isArray((await import('/frontier/fstate.mjs')).FS.pins), null, { timeout: 20_000 });
      const open = async () => {
        if (play) {
          await press(page.locator('#tabs [data-tab="more"]')); const fold = page.locator('details:has(#pins-title)'); await fold.waitFor({ state: 'attached', timeout: 20_000 }); await raise();
          if (!await fold.evaluate(e => e.open)) await press(fold.locator('> summary'));
        } else await raise();
        await page.locator(LIST).waitFor();
      };
      await open();
      await page.evaluate(fill, false); keep('none', await page.evaluate(measure, { sel: LIST, min }));
      await page.locator(LIST).evaluate(e => e.scrollIntoView({ block: 'center' })); await shot('none');
      const n = await page.evaluate(fill, true); keep('many', await page.evaluate(measure, { sel: LIST, min })); assert.equal(log.many.names.length, n);
      await page.locator(LIST).evaluate(e => e.scrollIntoView({ block: 'start' })); await shot('many');
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${path}.json`, JSON.stringify({ found, broken, errors, log }, null, 1));

      // ✕ takes off its own pin and no other; the pin itself goes to its place
      await press(page.locator(`${LIST} [data-act="pin-toggle"]`).nth(1)); assert.equal((await pins()).length, n - 1);
      await press(page.locator(`${LIST} [data-act="goto-pin"]`).first());
      const to = await page.evaluate(async () => (await import('/frontier/fstate.mjs')).FS.selected), first = (await pins())[0];
      assert.deepEqual([to?.p, to?.q], [first.p, first.q]);
      await page.waitForTimeout(1500); await shot('went');
      t.diagnostic(`lowest contrast ${Math.min(log.none.low, log.many.low)}; smallest key ${log.many.least} px; tallest line ${log.many.tall} px`);
      assert.deepEqual({ found, broken, errors }, { found: [], broken: [], errors: [] });
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
