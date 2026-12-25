// The titles of cooperation between nations (hud/coopoutcomes.mjs, the card 「称号と記録」 after the chronicle under "More")
// are readable (p3-coopoutcomes-phone-readability, 2026-12-25): the real game page on the fixture server (server.mjs: a
// FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and 1440 x 900, in both languages. The page's own
// reader asks /coop/outcomes, answered here with every title workstream 15's evaluator can give: its own words, by copy (no code
// outside workstreams/ imports it, 15-coop-outcomes/test/live.test.mjs; web-frontier-coopoutcomes-readable.test.mjs keeps the copy true).
// Measured: nothing is cut, runs out of the sheet or lies over other words, no word is on two lines, the fold is large
// enough and shows its arrow, every line can be brought clear of the bars, and words stand out from their ground (4.5:1,
// the ground read from the picture). Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   HUD_FILE=<another coopoutcomes.mjs to try instead: the one before this task shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, CARD = '#panel .coop-titles';
const TITLES = JSON.parse(await readFile(new URL('../test/fixtures/frontier/coop-titles.json', import.meta.url), 'utf8'));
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

/** state → [titles drawn, in the fold]; every title there is, for each kind of holder, is in `many`. */
const goals = Object.entries(TITLES), STATES = { down: [0, 0], none: [0, 0], many: [2 * goals.length, 2 * goals.length - 6] };
function answer(state, seasonId, me) {
  const entries = state === 'none' ? [] : [0, 1].flatMap(k => goals.map(([goal, t], i) => {
    const nation = `n${(i + k) % 6}`, own = t === TITLES['P-board-helper'], actor = goal.startsWith('P');
    return { id: `${goal}|${k}`, goal, at: k && i === goals.length - 1 ? 0xffffffff : 12345 - k * 100 - i, title: t.title, reason: t.reason,
      subject: own ? { kind: 'actor', id: me, nation } : actor ? { kind: 'actor', id: `tag:${i}`, nation: k && i % 2 ? null : nation } : { kind: 'nation', id: nation, nation }, audience: own ? 'subject' : 'all' };
  }));
  return { ok: true, v: 1, kind: 'ws15-coop-outcomes', ruleset: { variant: 'B', carryInputs: true }, season: { seasonId }, effects: { win: 'none', score: 'none', prize: 'none', seasonEnd: 'none' }, entries, undecided: state === 'none' ? 0 : 1234 };
}

/** Install the page's own module again with one state's answer, and draw. */
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), T = await import('/frontier/hud/coopoutcomes.mjs');
  globalThis.__titlesOff?.();
  const body = await globalThis.__answer(state, String(FS.season.seasonId), T.viewerActor(FS));
  globalThis.__titlesOff = T.installCoopOutcomes({ fetch: async () => new Response(JSON.stringify(body ?? { code: 'NoSeason' }), { status: body ? 200 : 503 }), changed: () => invalidate('panel'), timers: { setTimeout: () => null, clearTimeout() {} } });
  invalidate('panel');
}

/** What is wrong with the card as drawn. */
function measure([sel, min]) {
  const card = document.querySelector(sel), box = document.getElementById('panel-body'), out = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 70);
  card.scrollIntoView({ block: 'start' });
  const B = box.getBoundingClientRect(), all = [card, ...card.querySelectorAll('*')].filter(e => e.checkVisibility() && e.getClientRects().length);
  const nodes = []; { const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility()) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`the sheet scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.left + box.clientLeft + box.clientWidth + .5) out.push(`out of the sheet: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  // (「と | いう」 is a break between two words of grammar, and the browser's own phrase rule allows it)
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment !== 'という' && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) out.push(`a word on two lines: ${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 12)))}`);
  for (const k of all.filter(e => e.matches('button, a[href], summary'))) {
    const r = k.getBoundingClientRect();
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(k.textContent)}`);
    if (k.matches('summary') && !k.querySelector('.fold-mark')?.getBoundingClientRect().width) out.push(`a fold with no arrow: ${say(k.textContent)}`);
  }
  for (const e of all.filter(x => x.matches('p, summary, h3, .c-sub, .chron-stamp, .chron-text'))) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect(), hit = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(hit)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  return { out: [...new Set(out)], titles: card.querySelectorAll('.coop-title-row').length, text: card.innerText };
}
/** The words in sight now, with their ink. */
function inkOf(sel) {
  const card = document.querySelector(sel), w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT), ink = [];
  for (let n; (n = w.nextNode());) {
    if (!n.data.trim() || !n.parentElement.checkVisibility()) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && [r.top + 1, r.bottom - 1].every(y => document.elementFromPoint(r.x + r.width / 2, y)?.closest(sel))) ink.push({ t: n.data.trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(n.parentElement).color });
  }
  return ink;
}
/** Each word's contrast against the ground in the picture. */
const contrast = (page, png, boxes, scale) => page.evaluate(async ([b64, bs, k]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = ([r, gr, b]) => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(r) + .7152 * f(gr) + .0722 * f(b); };
  return bs.map(b => {
    const ink = lum(b.color.match(/[\d.]+/g).slice(0, 3).map(Number)), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, ls = [];
    for (let i = 0; i < d.length; i += 4) ls.push(lum([d[i], d[i + 1], d[i + 2]]));
    // the ground: the middle of the half of the pixels that are furthest from the ink
    ls.sort((p, q) => Math.abs(q - ink) - Math.abs(p - ink)); const bg = ls[Math.floor(ls.length / 4)];
    return { t: b.t, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

describe('the titles of cooperation between nations', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 120_000 }, async () => {
  const phone = name === 'phone', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(10_000);
    await ctx.exposeFunction('__answer', (state, season, me) => (state === 'down' ? null : answer(state, season, me)));
    const asked = []; await ctx.route(/\/coop\/outcomes/, r => { asked.push(1); return r.fulfill({ status: 503, contentType: 'application/json', body: '{"code":"NoSeason"}' }); });
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], faults = [], log = {};
    page.on('pageerror', e => errors.push(String(e)));
    if (process.env.HUD_FILE) await page.route('**/frontier/hud/coopoutcomes.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.HUD_FILE) }));
    await page.bringToFront(); await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 30_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.locator('[data-tab="more"]:visible').first().click();
    await page.locator(CARD).waitFor({ state: 'attached' }); assert.equal(asked.length, 1, 'the page itself asked, once');
    // (the turn's card and the passing notes come and go over the sheet: not this surface's)
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#feed, #mile-banner { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    const full = async () => (await page.locator('#panel').getAttribute('data-sheet')) === 'full';
    const raise = async () => { for (let i = 0; phone && i < 4 && !await full(); i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); } };
    for (const [state, [titles, folded]] of Object.entries(STATES)) {
      await page.evaluate(put, state);
      await page.waitForFunction(([s, n, st]) => { const e = document.querySelector(s); return e && e.querySelectorAll('.coop-title-row').length === n && !!e.querySelector('[data-read="unread"]') === (st === 'down'); }, [CARD, titles, state]);
      await raise();
      if (folded) {
        const sum = page.locator(`${CARD} summary`); await sum.scrollIntoViewIfNeeded(); await (phone ? sum.tap() : sum.click());
        assert.equal(await page.locator(`${CARD} details .coop-title-row:visible`).count(), folded, 'the fold opens');
      }
      const m = await page.evaluate(measure, [CARD, min]); m.contrast = [];
      // (the card is longer than the sheet: a picture at each of its parts)
      const stops = folded ? ['.c-head', '.coop-title-row.own', 'summary', 'details li:last-child', ':scope > p:last-child'] : ['.c-head'];
      for (const [i, q] of stops.entries()) {
        await page.evaluate(([s, x]) => document.querySelector(s).querySelector(x).scrollIntoView({ block: 'center' }), [CARD, q]);
        const png = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${state}-${i}.png` } : {});
        const got = await contrast(blank, png, await page.evaluate(inkOf, CARD), phone ? 2 : 1);
        if (!got.length) faults.push(`${state}: no words in picture ${i}`); m.contrast.push(...got);
      }
      log[state] = m;
      for (const x of m.out) faults.push(`${state}: ${x}`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${state}: contrast ${c.ratio}: ${c.t}`);
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));
    assert.deepEqual([...new Set(faults)], []);
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
