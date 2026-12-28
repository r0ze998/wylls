// The map search is readable (p3-search-phone-readability, 2026-12-25): the real game page, the spectator's page and the
// practice page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844
// and 1440 x 900, in both languages. The field empty, an answer of nothing, one province, a nation's lands, the longest
// lord names, and a full list of eight: no word is cut, faint or broken, the search key keeps its size, every key is
// large enough, and each of eight results can be brought clear of the sheet, the left column and the edge, and pressed.
// Muted; nothing is sent.
// Three faults stand today, each a `todo` below. Their rules belong in frontier.css, which another open change holds; drop
// the `todo` with the rule:
//   under a wide paper (the practice battle on a desktop) the search stays at 42 % while it is used (after the rule that
//   dims it): body[data-doc="wide"] #hud-tl > .search-row:has(#map-search:not([hidden])) > * { opacity: 1; }
// and on a phone (max-width: 759px), after the rules named:
//   the full sheet lies over the field that the search key opens (after `.hud-tl`):
//     body:has(#search-btn[aria-expanded="true"]) .hud-tl { z-index: 23; }
//   the field's clear mark is 16 px (after `.map-search input::-webkit-search-cancel-button`):
//     .map-search input { padding-right: 0; }
//     .map-search input::-webkit-search-cancel-button { width: 44px; height: 44px; background-size: 16px 16px; background-position: center; background-repeat: no-repeat; }
//   PORT=<port> (default: any free one)   SHOTS=<directory>   CSS_FILE=<rules to try on top of the page's>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, TODO = process.env.CSS_FILE ? false : 'a rule for frontier.css: see the head of this file';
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
async function open(place, { phone, lang }) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
  await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
  const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
  if (process.env.CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: `${await readFile(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8')}\n${await readFile(process.env.CSS_FILE, 'utf8')}` }));
  await page.goto(`${NK.pageBase(port)}/frontier/${place}.html`);
  await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const press = l => (phone ? l.tap({ timeout: 5000 }) : l.click({ timeout: 5000 }));
  // (the viewer's own pins, as hud/pins.mjs keeps them: eight results for "pin" on every page)
  await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'), pins = Array.from({ length: 8 }, (_, i) => ({ p: i % 3, q: 0, tile: i, at: 0 })); Object.defineProperty(FS, 'pins', { configurable: true, enumerable: true, get: () => pins, set: () => {} }); });
  return { ctx, page, errors, press };
}
/** Draw the longest lord names with the module's own function (the fixture's few lords have short ones). */
async function longNames() {
  const S = await import('/frontier/hud/search.mjs'), I = await import('/frontier/people/identity.mjs'), { lang } = await import('/lang.mjs'), { setHtml } = await import('/util.mjs'), ja = lang() === 'ja', all = [];
  for (let i = 1; i < 4000; i++) { const n = I.displayName(I.identityOf(BigInt(i) * 0x9e3779b97f4a7c15n), { full: true }), at = I.placeName(i % 40, i % 17, i % 12); all.push(ja ? `${n}（${at.ja}）` : `${n} (${at.en})`); }
  const list = all.sort((a, b) => b.length - a.length).slice(0, 8).map(text => ({ kind: 'lord', text, p: 0, q: 0 }));
  setHtml(document.getElementById('map-search-results'), S.renderResults(list, 'x'));
}
/** What is wrong with the search as drawn. Each result is first brought into sight, as a person scrolls to it. */
function measure(min) {
  const out = [], broken = [], $ = id => document.getElementById(id), res = $('map-search-results'), field = $('map-search-q'), key = $('search-btn');
  const say = e => e.textContent.trim().slice(0, 50) || e.id;
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('the page is wider than the screen');
  const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const seen = e => { const r = e.getBoundingClientRect(); for (const x of [.1, .5, .9]) for (const y of [.15, .5, .85]) { const at = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); if (!e.contains(at)) return `under ${at?.closest('[id]')?.id}`; } return ''; };
  const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(field).font;
  if (c.measureText(field.placeholder).width > field.clientWidth - 24) out.push('the field\'s hint is cut');
  for (const e of [key, field, ...res.querySelectorAll('.search-hit')]) {
    if (e.closest('.search-list')) e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect(), u = seen(e);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(e)}`);
    if (u) out.push(`${say(e)} ${u}`);
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  const w = document.createTreeWalker(res, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (!n.data.trim()) continue;
    const e = n.parentElement, box = e.closest('.search-hit, .search-none').getBoundingClientRect(), g = document.createRange(); e.scrollIntoView({ block: 'nearest' });
    g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.left < box.left - .5 || r.right > box.right + .5) out.push(`out of its box: ${say(e)}`);
    if (seen(e)) out.push(`${say(e)} ${seen(e)}`);
    // (the plate's darkest and lightest inks are both under this grey: rgb(27 56 50) is lighter than any of the plate)
    const k = (lum(getComputedStyle(e).color) + .05) / (lum('rgb(27, 56, 50)') + .05); if (k < 4.5) out.push(`${say(e)} at ${k.toFixed(2)}:1`);
    for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1) { g.setStart(n, s.index); g.setEnd(n, s.index + s.segment.length); if (new Set([...g.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${n.data}`); }
  }
  const list = res; res.scrollTop = 0;
  let o = 1; for (let e = res; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
  return { out: [...new Set(out)], broken, opacity: o, hits: res.querySelectorAll('.search-hit').length, key: Math.round(key.getBoundingClientRect().width), scrolls: list.scrollHeight > list.clientHeight + 1 };
}

describe('the map search', { concurrency: 6 }, () => {
  for (const place of ['index', 'spectate', 'practice']) for (const phone of [true, false]) for (const lang of ['ja', 'en']) {
    const name = `${place}-${phone ? 'phone' : 'desktop'}-${lang}`, min = phone ? 44 : 36, ja = lang === 'ja';
    test(`${name}: every answer can be read and every result pressed`, async t => {
      const { ctx, page, errors, press } = await open(place, { phone, lang }), found = [], log = {};
      try {
        await press(page.locator('#search-btn'));
        for (const [state, query, hits] of [['empty', '', 0], ['none', 'zzz', 0], ['province', '0,0', 1], ['nation', ja ? 'アステル' : 'aster', 1], ['names', null, 8], ['full', 'pin', 8]]) {
          if (query === null) await page.evaluate(longNames); else await page.fill('#map-search-q', query);
          if (state === 'full' && place === 'index' && phone) { await press(page.locator('[data-tab="more"]:visible').first()); await page.waitForTimeout(600); }
          const m = log[state] = await page.evaluate(measure, min);
          assert.ok(m.hits >= hits && (hits || !m.hits), `${state}: ${m.hits} results`);
          found.push(...m.out.map(x => `${state}: ${x}`), ...m.broken.map(x => `${state}: broken: ${x}`)); if (m.key !== min) found.push(`${state}: the search key is ${m.key} px wide`);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${state}.png` });
        }
        assert.deepEqual({ found, errors }, { found: [], errors: [] });
        const dim = !phone && place === 'practice';
        await t.test('the search in use is not dimmed', dim ? { todo: TODO } : {}, () => assert.deepEqual(Object.values(log).map(m => m.opacity).filter(o => o < 1), []));
        // under the half-open sheet eight do not fit: the list scrolls under a finger or a wheel, and its last is pressed
        if (phone && place !== 'practice') assert.equal(log.full.scrolls, true, 'the sheet leaves room for fewer than eight');
        if (log.full.scrolls) {
          const box = await page.locator('#map-search-results').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height - 20;
          if (phone) { const cdp = await ctx.newCDPSession(page); await cdp.send('Input.synthesizeScrollGesture', { x, y, yDistance: -400, gestureSourceType: 'touch', speed: 3000 }); } else { await page.mouse.move(x, y); await page.mouse.wheel(0, 600); }
          await page.waitForFunction(() => { const l = document.getElementById('map-search-results'); return l.scrollTop + l.clientHeight >= l.scrollHeight - 2; }, null, { timeout: 5000 });
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-full-end.png` });
        }
        const last = await page.locator('.search-hit').last().boundingBox(), px = last.x + last.width / 2, py = last.y + last.height / 2;
        await (phone ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
        await page.waitForFunction(() => document.getElementById('map-search').hidden, null, { timeout: 5000 });
        await NK.assertKeyless(ctx, assert);
      } finally { await ctx.close(); }
    });
  }
  test('phone: results drawn over a low sheet are fitted again when the sheet is raised', async () => {
    const { ctx, page, press } = await open('index', { phone: true, lang: 'en' });
    try {
      await press(page.locator('#search-btn')); await page.fill('#map-search-q', 'pin');
      assert.equal((await page.evaluate(measure, 44)).scrolls, false, 'eight fit over the low sheet');
      await press(page.locator('[data-tab="more"]:visible').first()); await page.waitForTimeout(600);
      const m = await page.evaluate(measure, 44); assert.deepEqual([m.out, m.scrolls], [[], true]);
    } finally { await ctx.close(); }
  });
  test('phone: the search key opens the field in sight while the sheet stands full', { todo: TODO }, async () => {
    const { ctx, page, press } = await open('index', { phone: true, lang: 'ja' });
    try {
      await press(page.locator('[data-tab="more"]:visible').first()); const h = page.locator('[data-sheet-handle]'), sheet = () => page.locator('#panel').getAttribute('data-sheet');
      for (let i = 0; i < 4 && await sheet() !== 'full'; i++) { await page.waitForTimeout(400); await h.click(); await page.waitForTimeout(400); }
      assert.equal(await sheet(), 'full');
      await press(page.locator('#search-btn')); await page.fill('#map-search-q', 'pin');
      const m = await page.evaluate(measure, 44); if (SHOTS) await page.screenshot({ path: `${SHOTS}/sheet-full.png` });
      assert.deepEqual(m.out, []);
    } finally { await ctx.close(); }
  });
  test('phone: the field\'s clear mark takes a press 18 px from its middle', { todo: TODO }, async () => {
    const { ctx, page, press } = await open('index', { phone: true, lang: 'ja' });
    try {
      await press(page.locator('#search-btn')); const q = page.locator('#map-search-q'), b = await q.boundingBox(), left = [];
      const mid = b.x + b.width - (process.env.CSS_FILE ? 23 : 21);
      for (const [dx, dy] of [[0, 0], [-18, 0], [0, 18], [0, -18]]) { await q.fill('zzz'); await page.touchscreen.tap(mid + dx, b.y + b.height / 2 + dy); await page.waitForTimeout(80); if (await q.inputValue()) left.push([dx, dy]); }
      if (SHOTS) { await q.fill('zzz'); await page.screenshot({ path: `${SHOTS}/clear-mark.png` }); }
      assert.deepEqual(left, []);
    } finally { await ctx.close(); }
  });
});
