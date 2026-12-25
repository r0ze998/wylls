// The looks fold of the viewer's own village screen is readable (p3-cosmetics-phone-readability, 2026-12-25): the real game
// page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and
// 1440 x 900, in both languages. Every look of every slot is chosen by a real press; after each one the fold is measured
// closed and open: nothing is cut, runs out of the sheet or lies over other words, no word is on two lines, every key is
// large enough, lies clear of the bars and is the one a press at its middle meets, and words stand out from their ground
// (4.5:1, the ground read from the picture). Muted; nothing is sent: a look is stored in this browser only.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   CSS=<rules laid over the page's own, to see the check find a fault>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { COSMETICS, COSMETIC_SLOTS } from '../../permutation-server/web/frontier/fcosmetics.mjs';

const SHOTS = process.env.SHOTS ?? null, FOLD = '#panel [data-fold="v-looks"]';
let browser, s;
before(async () => {
  s = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); s.stage('holding');
  browser = await chromium.launch(muted(NK.launchOptions(Number(new URL(s.url).port)))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await s?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** What is wrong with the fold as drawn; the boxes and colours of its words for the contrast. */
function measure([sel, min]) {
  const fold = document.querySelector(sel), panel = document.getElementById('panel-body'), out = [];
  fold.scrollIntoView({ block: 'center' });
  const B = panel.getBoundingClientRect(), say = t => t.replace(/\s+/g, ' ').trim().slice(0, 60);
  const nodes = []; { const w = document.createTreeWalker(fold, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility()) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (panel.scrollWidth > panel.clientWidth + 1) out.push(`scrolls sideways: ${panel.scrollWidth} > ${panel.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.right + .5) out.push(`out of the sheet: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) out.push(`a word on two lines: ${w.segment} in ${say(n.data)}`);
  for (const e of [fold, ...fold.querySelectorAll('*')]) if (e.checkVisibility() && e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)}`);
  const keys = [...fold.querySelectorAll('button, summary')].filter(k => k.checkVisibility());
  for (const k of keys) {
    const r = k.getBoundingClientRect(), name = say(k.textContent), at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    if (!k.contains(at)) out.push(`${name} is under ${at?.id || at?.className || at?.tagName}`);
  }
  // the row's keys stand on one line beside or below their name, not one of them alone on the next
  for (const g of fold.querySelectorAll('.seg')) if (g.checkVisibility() && new Set([...g.children].map(k => Math.round(k.getBoundingClientRect().top))).size > 1) out.push(`a row of keys in two lines: ${say(g.textContent)}`);
  return { out: [...new Set(out)], keys: keys.length, text: fold.innerText, boxes: words.map(([r, n]) => { const c = getComputedStyle(n.parentElement); return { t: say(n.data), x: r.x, y: r.y, w: r.width, h: r.height, color: c.color, size: c.fontSize }; }) };
}

/** The lowest contrast of each word's ink against the ground in the picture (`png`, one screen px to `scale` of its own). */
async function contrast(page, png, boxes, scale) {
  return page.evaluate(async ([b64, bs, k]) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
    const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
    const lum = ([r, gr, b]) => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(r) + .7152 * f(gr) + .0722 * f(b); };
    return bs.map(b => {
      const ink = lum(b.color.match(/[\d.]+/g).slice(0, 3).map(Number)), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, ls = [];
      for (let i = 0; i < d.length; i += 4) ls.push(lum([d[i], d[i + 1], d[i + 2]]));
      ls.sort((p, q) => p - q);
      // the ground: the middle of the half of the pixels that are furthest from the ink
      const far = ls.sort((p, q) => Math.abs(q - ink) - Math.abs(p - ink)), bg = far[Math.floor(far.length / 4)];
      return { t: b.t, size: b.size, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
    });
  }, [png.toString('base64'), boxes, scale]);
}

describe('the looks fold', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 120_000 }, async () => {
  const phone = name === 'phone', scale = phone ? 2 : 1, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, s.viewer, { lang }); await ctx.addInitScript(quiet);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(Number(new URL(s.url).port))}/frontier/index.html`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const press = async q => { const k = page.locator(q).first(); await (phone ? k.tap() : k.click()); };
    await page.locator('[data-tab="holding"]:visible').first().click();
    await page.locator(FOLD).waitFor({ state: 'attached', timeout: 20_000 });
    if (process.env.CSS) await page.evaluate(css => { const x = new CSSStyleSheet(); x.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; }, process.env.CSS);
    const look = async state => {
      await page.waitForTimeout(400); // the browser's own blue flash of a tap, and the key's change of colour, are over
      const m = await page.evaluate(measure, [FOLD, min]), png = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${state}.png` } : {});
      m.contrast = await contrast(blank, png, m.boxes, scale); delete m.boxes; log[state] = m;
      for (const x of m.out) faults.push(`${state}: ${x}`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${state}: contrast ${c.ratio}: ${c.t}`);
      assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    };
    const isOpen = () => page.locator(FOLD).evaluate(d => d.open);
    if (phone) { await look('as-the-sheet-opens'); for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
    await look('closed');
    await press(`${FOLD} > summary`); assert.equal(await isOpen(), true);
    await look('none');
    // each look by a press; at the end of the turn all three slots wear one, so the summary is at its longest
    for (const i of [0, 1]) for (const slot of COSMETIC_SLOTS) {
      const v = COSMETICS[slot][i], key = `${FOLD} [data-slot="${slot}"][data-look="${v}"]`;
      await press(key);
      await page.locator(`${key}[aria-pressed="true"]`).waitFor({ timeout: 5000 });
      assert.equal(await isOpen(), true, 'the fold stays open after a press');
      await look(`${i}-${slot}-${v}`);
    }
    // the longest names together
    const longest = await page.evaluate(sel => Object.fromEntries(['village', 'host', 'banner'].map(slot => [slot, [...document.querySelectorAll(`${sel} [data-slot="${slot}"]:not([data-look=""])`)].sort((a, b) => b.textContent.length - a.textContent.length)[0].dataset.look])), FOLD);
    for (const [slot, v] of Object.entries(longest)) await press(`${FOLD} [data-slot="${slot}"][data-look="${v}"]`);
    await look('longest');
    await press(`${FOLD} > summary`); assert.equal(await isOpen(), false); await look('longest-closed');
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));
    assert.deepEqual(faults, []);
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
