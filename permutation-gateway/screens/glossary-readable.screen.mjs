// The glossary is readable (p3-glossary-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 (the sheet half open and full) and
// 1440 x 900, in both languages. Every term of hud/glossary.mjs is opened in the popover of the "?" and read in the list
// under "More": nothing is cut, runs out of its box or lies over other words, no word is on two lines, every key is large
// enough and is the one a press at its middle meets, every line can be brought clear of the bars, and words stand out from
// their ground (4.5:1, the ground read from the picture). Muted; nothing is sent.
// Two faults stand today, each a `todo` below. Their rules belong in frontier.css, which another open change holds; drop
// the `todo` with the rule:
//   on a phone the popover is 506 px tall for some 170 px of words (`.res-pop`'s phone `top` comes after `.term-pop`'s
//     `top: auto` and wins): `top: auto;` in the phone's own `.term-pop` rule;
//   on a phone "Open the glossary" brings the list's title under the sheet's head: `[data-fold="more-glossary"]
//     { scroll-margin-top: 48px; }` in the phones' block.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   CSS_FILE=<rules to try on top of the page's>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, TODO = 'a rule for frontier.css: see the head of this file';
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

/** Open the popover of `term` by the page's own act. (Some "?" stand only in cards this fixture does not reach.) */
async function openTerm(term) {
  if (document.querySelector('#term-pop:not([hidden])')) document.querySelector('#term-pop [data-act="term-close"]').click();
  const k = document.createElement('button'); Object.assign(k.dataset, { act: 'term', term }); document.body.append(k); k.click(); k.remove();
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with `sel` as drawn (its words must stay inside `boxSel`); the boxes and colours of its words in sight, for the contrast. */
function measure([sel, boxSel, min]) {
  const root = document.querySelector(sel), B = document.querySelector(boxSel).getBoundingClientRect(), out = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 60);
  // (the list's own heading is for a screen reader alone, a box of 1 px: the fold's title says it)
  const shown = e => { const r = e.getBoundingClientRect(); return e.checkVisibility() && r.width > 1 && r.height > 1; };
  const nodes = []; { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < Math.max(0, B.left) - .5 || a.right > Math.min(innerWidth, B.right) + .5) out.push(`out of the box: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) out.push(`a word on two lines: ${w.segment} in ${say(n.data)}`);
  for (const e of [root, ...root.querySelectorAll('*')]) if (shown(e) && e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)}`);
  const keys = [...root.querySelectorAll('button, summary')].filter(k => k.checkVisibility());
  for (const k of keys) {
    const r = k.getBoundingClientRect(); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(k.textContent) || k.getAttribute('aria-label')}`);
  }
  for (const e of root.querySelectorAll('button, summary, strong, p, dt, dd')) if (e.checkVisibility()) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  root.scrollIntoView({ block: 'start' });
  const box = document.querySelector(boxSel).getBoundingClientRect(), last = root.lastElementChild.getBoundingClientRect();
  const inSight = nodes.flatMap(n => rects(n).map(r => [r, n])).filter(([r, n]) => r.top > 0 && r.bottom < innerHeight && n.parentElement.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)));
  return { out: [...new Set(out)], text: root.innerText, blank: Math.round(box.bottom - last.bottom), boxes: inSight.map(([r, n]) => ({ t: say(n.data), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(n.parentElement).color })) };
}
/** Each word's ink against the ground in the picture (`png`, one screen px to `scale` of its own). */
async function contrast(page, png, boxes, scale) {
  return page.evaluate(async ([b64, bs, k]) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
    const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
    const lum = ([r, gr, b]) => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(r) + .7152 * f(gr) + .0722 * f(b); };
    return bs.map(b => {
      const ink = lum(b.color.match(/[\d.]+/g).slice(0, 3).map(Number)), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, ls = [];
      for (let i = 0; i < d.length; i += 4) ls.push(lum([d[i], d[i + 1], d[i + 2]]));
      // the ground: the middle of the half of the pixels that are furthest from the ink
      const far = ls.sort((p, q) => Math.abs(q - ink) - Math.abs(p - ink)), bg = far[Math.floor(far.length / 4)];
      return { t: b.t, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
    });
  }, [png.toString('base64'), boxes, scale]);
}

describe('the glossary', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}: every term can be read in the popover and in the list`, { timeout: 120_000 }, async t => {
  const phone = name === 'phone', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], found = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
    if (process.env.CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: `${await readFile(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8')}\n${await readFile(process.env.CSS_FILE, 'utf8')}` }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const press = l => (phone ? l.tap() : l.click());
    const look = async (state, sel, box) => {
      const m = await page.evaluate(measure, [sel, box, min]), png = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${state}.png` } : {});
      m.contrast = await contrast(blank, png, m.boxes, phone ? 2 : 1); assert.ok(m.boxes.length, `${state}: no word in sight`); delete m.boxes; log[state] = m;
      found.push(...m.out.map(x => `${state}: ${x}`), ...m.contrast.filter(c => c.ratio < 4.5).map(c => `${state}: contrast ${c.ratio}: ${c.t}`));
      assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    };
    // a real "?" on the village's screen, pressed as a person does; its popover closes by its own key
    await page.locator('[data-tab="holding"]:visible').first().click();
    await press(page.locator('#panel [data-act="term"][data-term="shield"]:visible').first());
    await page.locator('#term-pop:not([hidden])').waitFor({ timeout: 5000 });
    await press(page.locator('#term-pop [data-act="term-close"]')); await page.locator('#term-pop').waitFor({ state: 'hidden', timeout: 5000 });
    const terms = await page.evaluate(async () => Object.entries((await import('/frontier/hud/glossary.mjs')).TERMS).map(([k, t]) => [k, t.name(), t.text()]));
    assert.ok(terms.length >= 11);
    for (const [k, title, words] of terms) {
      await page.evaluate(openTerm, k); await look(`term-${k}`, '#term-pop', '#term-pop');
      assert.ok(log[`term-${k}`].text.includes(title) && log[`term-${k}`].text.includes(words), `${k}: its popover is the one open`);
    }
    // its key opens the list; on a phone in the half-open sheet, then the full one
    await press(page.locator('#term-pop [data-act="glossary-open"]'));
    await page.locator('#glossary').waitFor({ timeout: 5000 }); await page.waitForTimeout(900);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-arrive.png` });
    const title = await page.evaluate(() => { const e = document.querySelector('[data-fold="more-glossary"] > summary'), r = e.getBoundingClientRect(); return [r.top + 8, (r.top + r.bottom) / 2].every(y => e.contains(document.elementFromPoint((r.left + r.right) / 2, y))); });
    await look('list', '#glossary', '#panel-body');
    if (phone) {
      const h = page.locator('[data-sheet-handle]'), sheet = () => page.locator('#panel').getAttribute('data-sheet');
      for (let i = 0; i < 4 && await sheet() !== 'full'; i++) { await h.click(); await page.waitForTimeout(500); }
      assert.equal(await sheet(), 'full'); await look('list-full', '#glossary', '#panel-body');
    }
    for (const [, n, words] of terms) assert.ok(log.list.text.includes(n) && log.list.text.includes(words), `${n}: in the list`);
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, title, log }, null, 1));
    assert.deepEqual({ found, errors }, { found: [], errors: [] });
    await t.test('the popover is as tall as its words', phone ? { todo: TODO } : {}, () => assert.deepEqual(terms.map(([k]) => log[`term-${k}`].blank).filter(b => b > 40), []));
    await t.test("the list's title is in sight when the list opens", phone ? { todo: TODO } : {}, () => assert.equal(title, true));
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
