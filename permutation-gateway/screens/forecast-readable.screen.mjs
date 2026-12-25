// The march order's forecast is readable (p3-forecast-phone-readability, 2026-12-25): the real game page on the fixture
// server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), a march to a defended village. The forecast
// is hud/forecast.mjs (the numbers, no words of its own) as hud/marchcard.mjs and hud/proto.mjs draw it:
//   by the page itself: the real figures, the four stances compared, the fold with how often each result came up, and the
//   "work it out again" key pressed;
//   put in the page's own order, for the page to draw: every other answer (five-digit armies, all five results, the towers'
//   wear, the camp's review, an estimate, a palisade on the road, land out of sight, no record, being worked out), and the one-line forms.
// Measured in the browser at 390 x 844 and 1440 x 900 in both languages: nothing is cut, runs out of the sheet or lies over
// other words, contrast is 4.5:1 or more, keys are large enough, every line can be brought clear of the bars. Muted;
// "seal and depart" is never pressed, nothing is sent.
// KNOWN, NOT FIXED HERE: in Japanese a word can be broken over two lines. The rule goes in frontier.css (see #927):
// `:lang(ja) .order, :lang(ja) .march-card { word-break: auto-phrase; }` — tried with CSS_ADD:
// one place is left on each screen (「12 / 回」, 「村へ押し戻さ / れる」, wider than its column). Until then a `todo`.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   CSS_ADD=<a file of rules to try after frontier.css>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}
const BIG = { ok: true, runs: 12, troops: { min: 10300, max: 11950, start: 12400 }, fates: { Stays: 4, Withdrew: 3, Bounced: 2, Retreated: 2, Destroyed: 1 }, certain: false, model: true, worn: { bps: 1250, before: 12400, after: 10850 } };
const ANSWERS = {
  big: BIG, estimate: { ...BIG, model: false, worn: undefined, estimate: true }, lost: { ...BIG, troops: { min: 0, max: 0, start: 12400 }, fates: { Destroyed: 12 } },
  palisade: { ok: false, why: 'PalisadeOnRoad' }, unseen: { ok: false, why: 'OutOfSight' }, refused: { ok: false, why: 'Refused' }, norecord: { ok: false, why: 'NoRecord', unread: true }, pending: { pending: true },
};
/** Every part of the open order that says something of the forecast, measured where it stands. */
function measure({ min, answer }) {
  const order = document.querySelector('#panel-body > .order'), body = document.getElementById('panel-body'), out = [], B = body.getBoundingClientRect(), say = s => s.replace(/\s+/g, ' ').trim().slice(0, 50);
  const roots = [...order.querySelectorAll('.mc-outlook, .mc-fc-unread, .mc-compare, .mc-odds, .mc-proto')], shown = e => e.checkVisibility() && !e.closest('.visually-hidden');
  const nodes = []; for (const root of roots) { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (body.scrollWidth > body.clientWidth + 1) out.push(`the sheet scrolls sideways: ${body.scrollWidth} > ${body.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left || r.right > B.right) out.push(`out of the sheet: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of roots.flatMap(r => [r, ...r.querySelectorAll('*')])) if (shown(e) && e.clientWidth && getComputedStyle(e).overflowX !== 'visible' && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)) out.push(`cut: ${e.className}: ${say(e.textContent)}`);
  // a word, or a count and its 回, on two lines; a number itself (a range of two five-digit armies may turn after its dash)
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [], figures = [];
  const split = (n, a, b) => new Set(rects(n, a, b).map(r => Math.round(r.top / 6))).size > 1;
  for (const n of nodes) {
    for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && split(n, s.index, s.index + s.segment.length)) broken.push(`${s.segment} in <${n.parentElement.className || n.parentElement.tagName}> ${say(n.data)}`);
    for (const [re, list] of [[/\d+(?:[,.]\d+)*%?/g, figures], [/\d+ ?回/g, broken]]) for (const m of n.data.matchAll(re)) if (split(n, m.index, m.index + m[0].length)) list.push(`${m[0]} in <${n.parentElement.className || n.parentElement.tagName}> ${say(n.data)}`);
  }
  // contrast: the words' colour over the nearest painted grounds below them (a pattern: its darkest colour)
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3])), lum = c => c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  let low = 99;
  for (const e of new Set(nodes.map(n => n.parentElement))) {
    const under = []; let fade = 1;
    for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); fade *= Number(s.opacity); if (under.at(-1)?.[3] !== 1) { const img = s.backgroundImage.match(/rgba?\([^)]*\)|color\([^)]*\)/g)?.map(rgba).filter(c => c[3] === 1).sort((a, b) => lum(a) - lum(b))[0]; if (img) under.push(img); else { const c = rgba(s.backgroundColor); if (c[3]) under.push(c); } } }
    const ground = under.reduceRight((g, c) => over(c, g), [255, 255, 255]), ink = rgba(getComputedStyle(e).color); ink[3] *= fade;
    const [a, b] = [lum(over(ink, ground)), lum(ground)].sort((x, y) => y - x), k = (a + .05) / (b + .05); low = Math.min(low, k);
    if (k < 4.5) out.push(`low contrast ${k.toFixed(2)}: ${say(e.textContent)}`);
  }
  const keys = [...order.querySelectorAll('.mc-fc-unread button, .mcc-row, .mc-odds summary')].filter(shown);
  const sizes = keys.map(k => { const r = k.getBoundingClientRect(); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(k.textContent)}`); return [k.dataset.act ?? k.tagName, Math.round(r.width), Math.round(r.height)]; });
  for (const e of new Set([...nodes.map(n => n.parentElement), ...keys])) {
    e.scrollIntoView({ block: 'center' });
    const q = [...e.getClientRects()].find(x => x.width > 1); if (!q) continue;
    const hit = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!(e.contains(hit) || (hit?.contains(e) && order.contains(hit)))) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  order.querySelector('.order-body').scrollTop = 0;
  return { answer, out: [...new Set(out)], broken: [...new Set(broken)], figures: [...new Set(figures)], low: Math.round(low * 100) / 100, keys: sizes, text: roots.map(r => r.innerText).join('\n') };
}
/** The page's own order given `answer` as its forecast, and its table of stances the same figures. */
async function give([name, fc]) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { forecastKey, compareKey } = await import('/frontier/hud/forecast.mjs'), c = FS.compose;
  globalThis.__fc ??= { f: c.forecast, m: c.compare };
  // (one being worked out is held there: the page would answer it at once)
  const value = { ...fc, key: forecastKey(c), rev: globalThis.__fc.f.rev };
  Object.defineProperty(c, 'forecast', { configurable: true, enumerable: true, ...(name === 'pending' ? { get: () => value, set() {} } : { value, writable: true }) });
  c.compare = fc.ok ? { key: compareKey(c), rev: globalThis.__fc.m.rev, rows: ['Stays', 'Withdrew', 'Bounced', 'Destroyed'].map((k, stance) => ({ stance, ok: true, runs: 8, troops: { min: 10300 - stance, max: 11950, start: 12400 }, fates: { [k]: 5, Retreated: 3 } })) } : null;
  invalidate('panel');
}
/** What only the demo's castle or the proto world draws: the estimate's table and the one-line forms, by their own renderers. */
async function giveLines(big) {
  const M = await import('/frontier/hud/marchcard.mjs'), P = await import('/frontier/hud/proto.mjs');
  const rows = [0, 1, 2, 3].map(stance => ({ stance, ok: true, runs: 8, troops: { min: 10300, max: 11950, start: 12400 }, fates: { Bounced: 8 } }));
  const lines = [{ pending: true }, { ...big, fates: { Stays: 12 } }, big, { ...big, fates: { Destroyed: 12 } }].map((fc, i) => `<p class="mc-proto${i === 3 ? ' no' : ''}"><span>42</span>${P.forecastLine(fc)}</p>`).join('');
  document.querySelector('.order-body .mc-compare').outerHTML = String(M.stanceCompare(1, { rows }, { faction: 1, estimate: true })) + lines;
}

describe('the forecast', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every line of the forecast can be read, its keys pressed`, { timeout: 60_000 }, async t => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      ctx.setDefaultTimeout(15_000);
      const page = await ctx.newPage(), errors = [], posts = [], all = {}; page.on('pageerror', e => errors.push(String(e)));
      page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
      if (process.env.CSS_ADD) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8') + await readFile(process.env.CSS_ADD, 'utf8') }));
      await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 30_000 });
      await page.waitForTimeout(1500);
      const press = async s => { const k = page.locator(s).first(); await k.scrollIntoViewIfNeeded(); await (phone ? k.tap() : k.click()); };
      const look = async (state, before = null) => {
        await page.waitForTimeout(400);
        if (before) await page.evaluate(before, BIG);
        all[state] = await page.evaluate(measure, { min, answer: state });
        if (SHOTS) for (const [i, sel] of ['.mc-outlook', '.mc-compare', '.mc-odds', '.mc-fc', '.mc-proto'].entries()) {
          if (!await page.evaluate(s => { const e = document.querySelector(`.order-body ${s}`); if (!e?.checkVisibility()) return false; e.scrollIntoView({ block: 'start' }); return true; }, sel)) continue;
          await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-${i}.png` });
        }
      };
      await press('[data-tab="hosts"]:visible');
      await press('#panel-body button[data-act="compose"]:not([disabled])');
      const h = page.locator('[data-sheet-handle]');
      if (await h.isVisible()) for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) { await h.click(); await page.waitForTimeout(400); }
      // (the defended village of the fixture, through the card's own coordinates form)
      await page.evaluate(() => { const f = document.querySelector('form[data-form="dest"]'); f.querySelector('[name=p]').value = 2; f.querySelector('[name=q]').value = 0; f.querySelector('[name=tile]').value = 26; f.requestSubmit(); });
      await page.locator('.mc-outlook .mo-fc').waitFor();
      await press('.mc-odds summary');
      const made = async () => { await page.locator('.mcc-row').first().waitFor(); await page.locator('.mc-fates li').first().waitFor(); };
      await made(); await look('real');
      assert.equal(await page.locator('.mcc-row').count(), 4);
      await press('.mcc-row[aria-checked="false"]');
      assert.equal(await page.locator('.mcc-row[aria-checked="true"]').count(), 1);
      await page.locator('.mc-outlook .mo-fc').filter({ hasText: /\d/ }).waitFor();
      await page.evaluate(give, ['unread', { ok: false, why: 'NoWasm', unread: true }]); await look('unread');
      await press('[data-act="forecast-retry"]');
      await made(); assert.equal(await page.locator('.mc-fc-unread').count(), 0, 'worked out again');
      for (const [k, fc] of Object.entries(ANSWERS)) { await page.evaluate(give, [k, fc]); await look(k); }
      await page.evaluate(give, ['big', BIG]); await look('lines', giveLines);

      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(all, null, 1));
      assert.deepEqual(all.unread.keys.map(k => k[0]).filter(k => k === 'forecast-retry'), ['forecast-retry']);
      assert.match(all.big.text, /10,300/); assert.match(all.estimate.text, lang === 'ja' ? /予測（推定）/ : /estimate/i);
      const said = f => Object.entries(all).flatMap(([s, m]) => m[f].map(x => `${s}: ${x}`));
      assert.deepEqual(said('out'), []);
      if (lang === 'en') assert.deepEqual(said('broken'), []);
      else await t.test('no word is broken over two lines', { todo: 'a rule for frontier.css: see the head of this file' }, () => assert.deepEqual([...new Set(Object.values(all).flatMap(m => m.broken))], []));
      assert.deepEqual(said('figures'), []);
      for (const m of Object.values(all)) assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
      assert.deepEqual([errors, posts], [[], []]);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
