// Milestones are readable (p3-milestones-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). The banner first comes by the page's own way
// (a milestone missing from the seen record, app.mjs checkMilestones) and its ✕ closes it; then every kind of milestone,
// the first few for all six nations, is drawn into that same banner by hud/milestones.mjs. The timeline (More → 世界の年表) is drawn by the
// page from a record of every kind. Measured at 390 x 844, 360 x 640 and 1440 x 900 in both languages: nothing is cut,
// leaves the screen or its box, or lies over other words; no word is broken; every key is large enough and in reach;
// contrast is 4.5:1 or more. Muted; nothing is sent.
// On a phone the banner has its place from what stands at the foot (app.mjs placeMilestone): the tallest one, the first
// host's, is told over the sheet at half and at its full height, with a village in hand (its bar up, the sheet put away: the
// banner stood above the top of the screen then) and with a card of that bar open. It is whole on the screen each time and
// stands clear of the bar, or of the card's words and keys.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   APP_FILE=<app.mjs to try instead>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { SHOTS, APP_FILE } = process.env;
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

/** Every kind of banner, with the longest words each can carry. */
const BANNERS = [
  { kind: 'first-holding', p: 0, q: 0, site: 0, tier: 0 }, { kind: 'first-holding', p: -104, q: 37, site: 2, tier: 0 },
  { kind: 'confirmed', p: 88, q: -121, site: 1, tier: 0 }, { kind: 'first-march' }, { kind: 'first-win', p: -104, q: 37 }, { kind: 'first-win', p: 0, q: 0 },
  ...[1, 2, 3].map(tier => ({ kind: 'tier-up', p: 3, q: -5, site: 1, tier })), { kind: 'ring', ring: 2 }, { kind: 'ring', ring: 128 },
  ...[null, 'camp', 'seeKeeps', 'addTroops', 'growToward', 'keepsOnly'].flatMap(next => [0, 3, 5].map(unit => ({ kind: 'first-host', unit, troops: 12345, need: 67890, next }))),
];

/** Draw banner `m` for nation `f` where the page draws it. */
async function draw({ m, f }) {
  const { renderBanner } = await import('/frontier/hud/milestones.mjs'), el = document.getElementById('mile-banner');
  el.innerHTML = String(renderBanner(m, f)); el.hidden = false;
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}

/** What is wrong with the words and keys of `sel` as drawn. `scroll`: bring each line to the middle first. */
function measure({ sel, min, scroll }) {
  const root = document.querySelector(sel), box = scroll ? document.getElementById('panel-body') : root, B = box.getBoundingClientRect(), out = [], say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60);
  const nodes = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !n.parentElement.matches('.fold-doc h3')) nodes.push(n);   // (the fold says the title; the h3 is for a screen reader)
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('the page is wider than the screen');
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (!scroll && (B.left < 0 || B.right > innerWidth || B.top < 0 || B.bottom > innerHeight)) out.push('the banner leaves the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5 || (!scroll && (r.top < B.top || r.bottom > B.bottom))) out.push(`out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of root.querySelectorAll('*')) if (!e.closest('svg') && !e.matches('.fold-doc h3') && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  // contrast: the words' colour on what stands behind them (a gradient: its lightest and darkest stops)
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  let low = 99;
  for (const n of nodes) {
    let e = n.parentElement, back = null; const fg = rgba(getComputedStyle(e).color);
    for (; e && !back; e = e.parentElement) { const s = getComputedStyle(e), g = s.backgroundImage.startsWith('linear-gradient') ? (s.backgroundImage.match(/rgba?\([^)]*\)/g) ?? []).map(rgba) : []; if (g.length && g.every(c => c[3] > 250)) back = g; else if (rgba(s.backgroundColor)[3] > 250) back = [rgba(s.backgroundColor)]; }
    for (const b of back ?? [[255, 255, 255]]) { const [x, y] = [lum(fg), lum(b)].sort((p, q) => q - p), k = (x + .05) / (y + .05); low = Math.min(low, k); if (k < 4.5) out.push(`contrast ${k.toFixed(2)}: ${say(n.data)}`); }
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  // (「第104輪」 is one word to a reader; the segmenter makes three of it)
  for (const n of nodes) for (const s of n.data.matchAll(/第\d+輪/g)) if (new Set(rects(n, s.index, s.index + s[0].length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s[0]} in ${say(n.data)}`);
  let least = 999;
  for (const e of root.querySelectorAll(scroll ? 'li, button' : '.mile-title, .mile-line, .mile-next, button')) {
    if (scroll) e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect(), key = e.matches('button');
    if (key) { least = Math.min(least, r.width, r.height); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(e.textContent) || e.dataset.act}`); }
    const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent) || e.dataset.act}`);
  }
  return { out, broken, low: Math.round(low * 100) / 100, least: Math.round(least), height: Math.round(B.height), text: say(root.innerText) };
}

describe('milestones', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['low-phone', 360, 640, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every banner and the timeline can be read, every key pressed`, async t => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      const press = l => (phone ? l.tap() : l.click());
      const keep = (at, m) => { log[at] = m; found.push(...m.out.map(x => `${at}: ${x}`)); broken.push(...m.broken.map(x => `${at}: ${x}`)); };
      const shot = async at => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${at}.png` }); };
      if (APP_FILE) await page.route(/\/frontier\/app\.mjs(\?.*)?$/, async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(APP_FILE) }));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      if (await page.locator('#panel').getAttribute('data-drawer') === 'open') await press(page.locator('.panel-close'));

      // the page's own way: once its first 20 seconds are over, a milestone missing from the record is told, and ✕ closes it
      await page.waitForTimeout(21_000);
      await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); const { confirmed, ...seen } = FS.mileRecord.seen; if (!confirmed) throw new Error('the fixture village is not confirmed'); FS.mileRecord = { v: 1, seen }; });
      await page.locator('#mile-banner:not([hidden])').waitFor({ timeout: 15_000 });
      keep('own', await page.evaluate(measure, { sel: '#mile-banner', min })); await shot('own');
      await press(page.locator('#mile-banner [data-act="mile-close"]'));
      await page.locator('#mile-banner').waitFor({ state: 'hidden', timeout: 3000 });

      for (const [i, m] of BANNERS.entries()) for (const f of i < 3 ? [0, 1, 2, 3, 4, 5] : [i % 6]) {
        await page.evaluate(draw, { m, f });
        const at = `${m.kind}-${i}-nation-${f}`; keep(at, await page.evaluate(measure, { sel: '#mile-banner', min }));
        if (f === i % 6) await shot(`${m.kind}-${i}`);
      }
      await page.evaluate(() => { document.getElementById('mile-banner').hidden = true; });

      // the sheet raised: the banner stands over its head
      if (phone) for (const [to, id] of [['half', 'tier:'], ['full', 'first-march']]) {
        const h = page.locator('[data-sheet-handle]');
        for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== to; i++) { await h.tap({ position: { x: width / 2, y: 8 } }); await page.waitForTimeout(400); }
        await page.evaluate(async ({ id, first }) => { const { FS } = await import('/frontier/fstate.mjs'); const k = Object.keys(FS.mileRecord.seen).find(x => x.startsWith(id)), { [k]: gone, ...seen } = FS.mileRecord.seen; if (!gone) throw new Error(`no ${id}`); FS.mileQueue = first; FS.mileRecord = { v: 1, seen }; }, { id, first: to === 'full' ? [{ id: 'first-host', ...BANNERS.find(m => m.next === 'camp') }] : [] });
        await page.locator('#mile-banner:not([hidden])').waitFor({ timeout: 15_000 });
        if (to === 'full') {   // (the first host's, the tallest, then the first march's, as the page queues them)
          keep('sheet-full-host', await page.evaluate(measure, { sel: '#mile-banner', min })); await shot('sheet-full-host');
          await page.locator('#mile-banner .mile-next').waitFor({ state: 'detached', timeout: 15_000 }); await page.locator('#mile-banner:not([hidden])').waitFor({ timeout: 5000 });
        }
        keep(`sheet-${to}`, await page.evaluate(measure, { sel: '#mile-banner', min })); await shot(`sheet-${to}`);
        await page.locator('#mile-banner').waitFor({ state: 'hidden', timeout: 8000 });
      }
      if (phone) { await page.locator('[data-sheet-handle]').focus(); await page.keyboard.press('Escape'); await page.waitForTimeout(400); }

      // a village in hand: the sheet is away and the bar stands at the foot; then a card of that bar over it
      if (phone) for (const pop of [null, 'build']) {
        const at = pop ? 'card' : 'bar';
        await page.evaluate(async pop => { const { FS, invalidate } = await import('/frontier/fstate.mjs'), h = FS.holdings[0]; FS.selected = { p: h.p, q: h.q, idx: h.tile }; FS.hand = pop ? { pop } : {}; invalidate('all'); }, pop);
        await page.locator(pop ? '#hand-pop[data-mode="card"]' : '#hand').waitFor(); await page.locator('#panel').waitFor({ state: 'hidden' }); await page.waitForTimeout(500);
        await page.evaluate(async ({ first, id }) => { const { FS } = await import('/frontier/fstate.mjs'), { confirmed, ...seen } = FS.mileRecord.seen; FS.mileQueue = [{ ...first, id }]; FS.mileRecord = { v: 1, seen }; }, { first: BANNERS.find(m => m.next === 'camp'), id: `first-host-${at}` });
        await page.locator('#mile-banner:not([hidden])').waitFor({ timeout: 15_000 });
        keep(at, await page.evaluate(measure, { sel: '#mile-banner', min })); await shot(at);
        const over = await page.evaluate(q => { const [a, b] = ['#mile-banner', q].map(s => document.querySelector(s).getBoundingClientRect()); return Math.round(Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); }, pop ? '#hand-pop' : '#hand');
        // (the tallest one in English is as high as the bar it lies on: with the 8 px it keeps from the tabs it may reach that far into the card's foot, no more)
        if (over > (pop ? 8 : 0)) found.push(`${at}: the banner lies over the ${at}: ${over} px`);
        await press(page.locator('#mile-banner [data-act="mile-close"]')); await page.locator('#mile-banner').waitFor({ state: 'hidden', timeout: 3000 });
      }
      if (phone) { await page.evaluate(async () => { const { FS, invalidate } = await import('/frontier/fstate.mjs'); FS.selected = null; FS.hand = null; invalidate('all'); }); await page.locator('#hand').waitFor({ state: 'hidden' }); }

      // the timeline: More, its fold
      await page.evaluate(async list => {
        const { FS, invalidate } = await import('/frontier/fstate.mjs');
        FS.mileRecord = { v: 1, seen: { ...FS.mileRecord.seen, ...Object.fromEntries(list.map((m, i) => [`t${i}`, { bell: 100 + i * 1234, ...m }])) } }; invalidate('all');
      }, BANNERS.filter((m, i) => m.kind !== 'first-host' || i === BANNERS.length - 1));
      await press(page.locator('#tabs [data-tab="more"]'));
      const fold = page.locator('details:has(#timeline-title)'); await fold.waitFor({ state: 'attached', timeout: 20_000 });
      if (phone) { const h = page.locator('[data-sheet-handle]'); for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) { await h.click(); await page.waitForTimeout(400); } }
      if (!await fold.evaluate(e => e.open)) await press(fold.locator('> summary'));
      await page.locator('.timeline li').first().waitFor();
      assert.ok(await page.locator('.timeline li').count() >= 12, 'every kind stands in the timeline');
      keep('timeline', await page.evaluate(measure, { sel: '[aria-labelledby="timeline-title"]', min, scroll: true }));
      await page.locator('#timeline-title').evaluate(e => e.scrollIntoView({ block: 'start' })); await shot('timeline');
      const go = page.locator('.timeline [data-act="goto"]').first(); await press(go);   // (a press scrolls to its key, and tries again when the page has just drawn it anew)

      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, broken, errors, log }, null, 1));
      const all = Object.values(log);
      t.diagnostic(`${all.length} views; lowest contrast ${Math.min(...all.map(m => m.low))}; smallest key ${Math.min(...all.map(m => m.least))} px; tallest banner ${Math.max(...Object.entries(log).filter(([k]) => k !== 'timeline').map(([, m]) => m.height))} px`);
      assert.deepEqual({ found, broken, errors }, { found: [], broken: [], errors: [] });
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
