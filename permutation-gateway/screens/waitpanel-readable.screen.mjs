// "While you wait" (hud/waitpanel.mjs) is readable (p3-waitpanel-phone-readability, 2026-12-25): the real game page on the
// fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 (the sheet half open
// and full) and 1440 x 900 (the left column), in both languages. First the panel as the page itself draws it; then every
// kind of line it can say, drawn by its own renderer into its own place on the page. Measured: nothing is cut, runs out of
// the panel or lies over other words, no word is on two lines, every key is large enough and can be brought clear of the
// bars, and words stand out from their ground (4.5:1, the ground read from the picture). Then the panel is folded and
// opened by real presses. Muted; nothing is signed or sent.
// Run from this folder: node --test waitpanel-readable.screen.mjs
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   SCREEN_FILE=<another waitpanel.mjs to try instead: main's shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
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

/** state → what must be in the panel in it, so that no state is measured in name only. (`own`: as the page draws it.) */
const STATES = {
  own: '.waitp-body', marches: '[data-wait-timer="hostMarch"]:nth-child(4)', land: '[data-wait-timer="upkeepPaidAgain"]', unpaid: '[data-wait-timer="upkeepUnpaid"]', village: '[data-wait-timer="villageWait"]',
  unknown: '[data-wait-timer="villageWaitUnknown"]', battle: '[data-wait-suggest="verify"]', first: '[data-wait-suggest="practice"]', guide: '[data-wait-guide]', demo: '[data-wait-outlook="idle"]', 'demo-now': '[data-dg-act="sci"]', ended: '[data-act="demo-again"]', folded: '.waitp-soon',
};
/** Draw one state into the panel's own place on the page. */
async function put(state) {
  const { FS } = await import('/frontier/fstate.mjs'), W = await import('/frontier/hud/waitpanel.mjs'), { L } = await import('/lang.mjs');
  const old = [...document.querySelectorAll('.waitp')].find(e => e.closest('#rail, #panel-body')); if (!old) return false;
  if (state === 'own') return true;
  const now = FS.chain.now(), min = n => now + n * 60, march = { id: 'march', act: 'tab', data: { tab: 'hosts' }, unit: 1, troops: 12345 }, build = { id: 'build', act: 'cg-go', data: { pop: 'build' } };
  const host = (kind, at, more) => ({ id: `host:${kind}`, kind, at, turn: 1234, unit: 0, troops: 12345, stamina: null, ...more });
  const parts = [{ r: 0, have: 8100, need: 12000, secs: 900 }, { r: 3, have: 4500, need: 4000, secs: 0 }];
  const science = secs => ({ kind: 'science', village: 1234, perTurn: 12.5, turn: 1240, next: { id: 2, name: L`鍛冶`, left: 1200, secs } });
  const models = {
    marches: { timers: [{ id: 'report', kind: 'report', at: min(75), arrive: 1236 }, host('hostForms', min(14)), host('hostMarch', min(130)), host('hostMarch', min(1500), { unit: 3, stamina: 54 }), host('hostReady', null, { unit: 4 })], suggestions: [build] },
    land: { timers: [{ id: 'upkeep', kind: 'upkeep', at: null, tiles: 1234, perHour: 1234.567 }, { id: 'u2', kind: 'upkeepPaidAgain', at: min(40), paidIn: 3, now: false, sustainable: true }, { id: 'u3', kind: 'upkeepPaidAgain', at: null, paidIn: 0, now: true, sustainable: true }, { id: 'hold', kind: 'hold', at: min(700), p: 2, q: 0, progress: 41, required: 72 }], suggestions: [march, build] },
    unpaid: { timers: [{ id: 'upkeep', kind: 'upkeepUnpaid', at: min(200), tiles: 12 }, { id: 'u2', kind: 'upkeepUnpaid', at: null, tiles: 12 }], suggestions: [{ id: 'train', act: 'cg-go', data: { pop: 'train' } }, build] },
    village: { timers: [{ id: 'village', kind: 'villageWait', at: min(210), latest: true }, { id: 'v2', kind: 'villageWait', at: min(210) }], suggestions: [build] },
    unknown: { timers: [{ id: 'village', kind: 'villageWaitUnknown', at: null }, { id: 'v2', kind: 'villageNow', at: null }], suggestions: [{ id: 'confirm', act: 'harvest', data: {} }, build] },
    battle: { timers: [{ id: 'next-report', kind: 'nextReport', at: min(25) }], suggestions: [{ id: 'verify', act: 'report-open', data: { p: 2, q: 0, bell: 9 }, mine: true }, { id: 'verify', act: 'report-open', data: { p: 2, q: 0, bell: 9 }, mine: false }, march] },
    first: { timers: [], suggestions: [{ id: 'practice', act: 'practice-first', data: {} }, { id: 'muster', act: 'cg-go', data: { pop: 'muster' } }, build] },
    guide: { timers: [{ id: 'next-report', kind: 'nextReport', at: min(25) }], suggestions: [], guide: { id: 'build', n: 5, total: 6, title: L`建物を建てる`, text: L`建物の空きがあります。建物は毎ターンの産出を増やします。`, go: { act: 'cg-go', data: { pop: 'build' }, label: L`建設をひらく` } } },
    demo: { timers: [host('hostMarch', min(130), { stamina: 54 })], suggestions: [build], outlook: [{ kind: 'troops', unit: 0, n: 200, parts, secs: 900, turn: 1240, lever: { item: 0, resource: 'Food', perHour: 120, secs: 600 }, leverTurn: 1238, plots: true }, science(900), { kind: 'idle', idle: [{ r: 0, value: 12345 }, { r: 1, value: 8234 }, { r: 2, value: 7345 }, { r: 5, value: 4567 }], items: [0, 3, 5], train: { unit: 0, n: 200 }, caravan: true, plots: true }] },
    'demo-now': { timers: [], suggestions: [], outlook: [science(0), { kind: 'troops', unit: 2, n: 200, parts: parts.map(p => ({ ...p, secs: 0 })), secs: 0, turn: 1234, lever: null, leverTurn: null }, { ...science(null), turn: null }, { kind: 'idle', idle: [{ r: 1, value: 812 }], items: [3, 5], train: null, caravan: false }] },
    ended: { timers: [], suggestions: [], ended: 'won' },
  };
  models.folded = models.marches;
  const m = { outlook: [], soonest: { at: min(14) }, ...models[state] };
  const t = document.createElement('template'); t.innerHTML = String(W.renderWaitPanel(FS, m, { open: state !== 'folded' })); old.replaceWith(t.content);
  return true;
}

/** What is wrong with the panel as drawn: keys under `min` px, words cut, over others, on two lines, or out of reach. */
function measure(min) {
  const card = [...document.querySelectorAll('.waitp')].find(e => e.closest('#rail, #panel-body')); if (!card) return null;
  const out = [], broken = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 60), shown = e => e.checkVisibility() && !e.closest('.visually-hidden') && e.getClientRects().length;
  const B = card.getBoundingClientRect(), all = [card, ...card.querySelectorAll('*')].filter(shown), nodes = [];
  { const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (B.left < -.5 || B.right > innerWidth + .5) out.push(`the panel is past the screen's side: ${B.left} to ${B.right}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)} (${e.className} ${e.scrollWidth} > ${e.clientWidth})`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.right + .5) out.push(`out of the panel: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 14)))}`);
  const keys = all.filter(e => e.matches('button, a[href], summary'));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), name = say(k.textContent), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2;
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  // each line and key can be brought clear of the bars around it
  for (const e of all.filter(x => x.matches('p, h3, li, button'))) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 4, (q.top + q.bottom) / 2, q.bottom - 4]) { const hit = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(hit) && !hit?.contains(e)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`); }
  }
  card.scrollIntoView({ block: 'start' });
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: card.innerText };
}
/** The panel's words in sight, line by line, with their ink (its opacity counted). `i`: which line is brought to the middle. */
function inkNow(i) {
  const card = [...document.querySelectorAll('.waitp')].find(e => e.closest('#rail, #panel-body')), lines = [...card.querySelectorAll('.waitp-tab, li, p, h3')].filter(e => e.checkVisibility()), step = lines[i]; if (!step) return null;
  step.scrollIntoView({ block: 'center' }); const boxes = [], w = document.createTreeWalker(step, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility()) continue;
    let o = 1; for (let x = e; x && x !== card; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && [r.y + 1, r.bottom - 1].every(y => card.contains(document.elementFromPoint(r.x + r.width / 2, y)))) boxes.push({ t: n.data.replace(/\s+/g, ' ').trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(e).color, o });
  }
  return boxes;
}
/** Each word's contrast against the ground in the picture. */
const contrast = (page, png, boxes, scale) => page.evaluate(async ([b64, bs, k]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = c => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  return bs.map(b => {
    const c = b.color.match(/[\d.]+/g).slice(0, 3).map(Number), full = lum(c), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, px = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
    // the ground: the middle of the half of the pixels that are furthest from the ink
    px.sort((p, q) => Math.abs(lum(q) - full) - Math.abs(lum(p) - full)); const bg = px[Math.floor(px.length / 4)], ink = lum(c.map((v, i) => v * b.o + bg[i] * (1 - b.o))), G = lum(bg);
    return { t: b.t, ratio: +((Math.max(ink, G) + .05) / (Math.min(ink, G) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

describe('"While you wait"', { concurrency: 6 }, () => { for (const [name, size, width, height, min] of [['phone', 'half', 390, 844, 44], ['phone', 'full', 390, 844, 44], ['desktop', '', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}${size && ` (sheet ${size})`}, ${lang}`, { timeout: 240_000 }, async () => {
  const phone = name === 'phone', scale = phone ? 2 : 1, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(10_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/hud/waitpanel.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 30_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.locator('.waitp').first().waitFor({ state: 'attached', timeout: 60_000 }); await page.waitForTimeout(1500);
    // (while the states are looked at, the page's own next reads wait: they would draw the panel anew)
    await page.route(u => /^\/(h|gw)\//.test(u.pathname), () => {}); await page.waitForTimeout(300);
    const sheet = page.locator('#panel'), handle = page.locator('[data-sheet-handle]');
    {
      for (let i = 0; size && i < 4 && await sheet.getAttribute('data-sheet') !== size; i++) { await handle.click(); await page.waitForTimeout(500); }
      if (size) assert.equal(await sheet.getAttribute('data-sheet'), size);
      for (const [state, sign] of Object.entries(STATES)) {
        const label = size ? `${state}-${size}` : state, at = page.locator(`:is(#rail, #panel-body) .waitp ${sign}`);
        let m = null;
        for (let i = 0; i < 6 && !m; i++) { await page.evaluate(put, state); if (await at.count()) m = await page.evaluate(measure, min); if (m && !await at.count()) m = null; }
        if (!m) { faults.push(`${label}: ${sign} is not on the screen`); continue; }
        log[label] = m; m.contrast = [];
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${label}.png` });
        if (size !== 'half') for (let i = 0; i < 20; i++) {
          let boxes = await page.evaluate(inkNow, i); if (!boxes) break;
          const png = await page.screenshot(), again = await page.evaluate(inkNow, i);
          if (JSON.stringify(boxes) === JSON.stringify(again)) m.contrast.push(...await contrast(blank, png, boxes, scale)); else { await page.evaluate(put, state); if (!(m.retry = (m.retry ?? 0) + 1) || m.retry < 5) i--; }
        }
        if (size !== 'half' && !m.contrast.length) faults.push(`${label}: no words read from the picture`);
        for (const x of m.out) faults.push(`${label}: ${x}`);
        for (const x of m.broken) faults.push(`${label}: a word on two lines: ${x}`);
        for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${label}: contrast ${c.ratio}: ${c.t}`);
        if (/ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i.test(m.text)) faults.push(`${label}: a word that must not be said: ${m.text}`);
      }
    }
    // the tab really folds the panel and opens it again
    const tab = page.locator(':is(#rail, #panel-body) .waitp-tab').first(), press = async want => { await tab.scrollIntoViewIfNeeded(); await (phone ? tab.tap() : tab.click()); await page.locator(`:is(#rail, #panel-body) .waitp[data-wait-panel="${want}"]`).first().waitFor({ state: 'attached' }); };
    await page.evaluate(async () => { const { invalidate } = await import('/frontier/fstate.mjs'); invalidate('panel', 'hud'); }); await page.waitForTimeout(300);
    const was = await page.evaluate(async () => (await import('/frontier/fstate.mjs')).FS.ui?.waitPanel ?? 'open');
    await press(was === 'closed' ? 'open' : 'closed'); await press(was === 'closed' ? 'closed' : 'open');
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}${size && `-${size}`}.json`, JSON.stringify({ faults, log }, null, 1));
    assert.deepEqual(faults, []);
    assert.deepEqual([errors, posts.filter(x => !x.endsWith('/f/nudge'))], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
