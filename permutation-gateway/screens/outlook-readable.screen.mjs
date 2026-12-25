// The demo's outlook (hud/outlook.mjs) is readable (p3-outlook-phone-readability, 2026-12-25): the real game page on the
// fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and 1440 x 900, in
// both languages. Its two places: the phone's next thing (hud/hud.mjs renderNextRow, the sheet at rest and full) and the
// "Looking ahead" lines of "While you wait" (hud/waitpanel.mjs), each drawn by the page's own renderer from made-up items.
// Measured: no name is parted from its figure or tick, nothing is cut, runs out or lies over other words, the row is
// 44 px and not covered, words stand out from their ground (4.5:1, the ground read from the picture).
// (The panel's own faults — a Japanese word on two lines, its presses' height — are waitpanel-readable.screen.mjs's.)
// Muted; nothing is signed or sent. Run from this folder: node --test outlook-readable.screen.mjs
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures>
//   SCREEN_FILE=<another outlook.mjs to try instead: main's shows the fault>   PANEL_FILE=<another waitpanel.mjs>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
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

/** Draw the outlook into its place: `row` — the phone's next thing for item `i`; else the panel with group `i` of lines. */
async function put([row, i]) {
  const O = await import('/frontier/hud/outlook.mjs'), H = await import('/frontier/hud/hud.mjs'), W = await import('/frontier/hud/waitpanel.mjs'), { FS } = await import('/frontier/fstate.mjs'), { L } = await import('/lang.mjs');
  const full = [{ r: 0, value: 12345 }, { r: 1, value: 8234 }, { r: 2, value: 7345 }, { r: 5, value: 4567 }];
  const idle = more => ({ kind: 'idle', idle: full, items: [], train: null, caravan: false, plots: true, ...more });
  const big = [{ r: 0, have: 8100, need: 12000, secs: 900 }, { r: 3, have: 4500, need: 4000, secs: 0 }, { r: 5, have: 155, need: 20, secs: 0 }], small = [{ r: 0, have: 81, need: 120, secs: 900 }, { r: 3, have: 45, need: 40, secs: 0 }, { r: 5, have: 155, need: 20, secs: 0 }];
  const troops = (unit, parts, more) => ({ kind: 'troops', unit, n: 200, parts, secs: 900, turn: 125, lever: { item: 0, resource: 'Food', perHour: 120, secs: 600 }, leverTurn: 118, plots: true, ...more });
  const science = (secs, turn = 1240) => ({ kind: 'science', village: 1234, perTurn: 12.5, turn, next: { id: 2, name: L`石工`, left: 1200, secs } });
  const rows = [...[0, 3, 5].flatMap(b => [idle({ items: [b] }), idle({ items: [b], plots: false })]), ...[0, 1, 2, 3].map(unit => idle({ train: { unit, n: 200 } })), troops(0, small)];
  const groups = [[0, 1, 2, 3].map(u => troops(u, big)), [0, 1, 2, 3].map(u => troops(u, small)), [troops(0, small, { secs: null, turn: null, lever: null }), troops(3, small.map(p => ({ ...p, secs: 0 })), { secs: 0, lever: null }), science(900), science(0), science(null, null)], [idle({ items: [0, 3, 5], train: { unit: 0, n: 200 }, caravan: true }), idle({ idle: full.slice(0, 1), items: [3, 5], train: { unit: 3, n: 200 } })]];
  if (i >= (row ? rows : groups).length) return 'end';
  const old = [...document.querySelectorAll(row ? '.next-row' : '.waitp')].find(e => e.closest('#rail, #panel-body')); if (!old) return 'none';
  const next = { kind: 'guide', icon: 'compass', kicker: L`ガイド ${5}/${6}`, title: '', label: '', short: '', text: '', hint: '', act: 'cg-go', data: { pop: 'build' }, more: 0 };
  const t = document.createElement('template'); t.innerHTML = String(row ? H.renderNextRow(O.outlookNext(next, [rows[i]])) : W.renderWaitPanel(FS, { timers: [], suggestions: [], soonest: null, outlook: groups[i] }, { open: true }));
  const n = t.content.firstElementChild; document.querySelector('[data-outlook-read]')?.removeAttribute('data-outlook-read'); n.dataset.outlookRead = ''; old.replaceWith(n);
  if (!row) n.querySelector('.waitp-ahead').scrollIntoView({ block: 'start' });
  return 'drawn';
}
function measure(row) {
  const root = document.querySelector('[data-outlook-read]'); if (!root) return null;
  const out = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 60), B = root.getBoundingClientRect(), words = [], inks = [];
  if (document.documentElement.scrollWidth > innerWidth || B.left < -.5 || B.right > innerWidth + .5) out.push('wider than the screen');
  for (const e of [root, ...root.querySelectorAll('*')]) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && e.checkVisibility()) out.push(`cut: ${say(e.textContent)}`);
  const rects = (n, a, b) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  const body = root.querySelector('.waitp-body'), V = body?.getBoundingClientRect(), hidden = (n, r) => body?.contains(n) && (r.bottom < V.top + 1 || r.top > V.bottom - 1);   // scrolled out of the panel
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (!n.data.trim() || !n.parentElement.checkVisibility()) continue;
    for (const r of rects(n, 0, n.data.length)) {
      if (hidden(n, r)) continue;
      words.push([r, n]); if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of its box: ${say(n.data)}`);
      const x = r.x + r.width / 2; if ([r.y + 1, r.bottom - 1].every(y => root.contains(document.elementFromPoint(x, y)))) inks.push({ t: say(n.data), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(n.parentElement).color });
    }
    // a name and its figure, a figure and its unit or tick: on one line
    for (const m of n.data.matchAll(/(?:[\p{sc=Han}\u2060]+[\p{sc=Hira}\u2060]*|[\p{sc=Kana}ー\u2060]+|[\p{sc=Hira}\u2060]+|\p{sc=Latin}+)\s[+\d][\d,./]*(\s✓)?|\d[\d,]*\s\p{Lu}\p{L}+|\s·/gu)) if (new Set(rects(n, m.index, m.index + m[0].length).map(r => Math.round(r.top / 6))).size > 1) out.push(`parted: ${say(m[0])} in ${say(n.data.slice(Math.max(0, m.index - 12)))}`);
  }
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  if (row) for (const k of root.querySelectorAll('button')) {
    const r = k.getBoundingClientRect(); if (r.width < 43.5 || r.height < 43.5) out.push(`a key of ${r.width} x ${r.height}: ${say(k.textContent)}`);
    for (const [x, y] of [[r.x + 6, r.y + 6], [r.right - 6, r.bottom - 6], [r.x + r.width / 2, r.y + r.height / 2]]) if (!k.contains(document.elementFromPoint(x, y))) out.push(`covered: ${say(k.textContent)}`);
  }
  return { out: [...new Set(out)], inks, text: `${root.innerText} ${root.querySelector('.next-row-go')?.getAttribute('aria-label') ?? ''}` };
}
/** Each word's contrast against the ground in the picture. */
const contrast = (page, png, boxes, scale) => page.evaluate(async ([b64, bs, k]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' })), g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = c => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  return bs.map(b => {
    const ink = lum(b.color.match(/[\d.]+/g).slice(0, 3).map(Number)), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, px = [];
    for (let i = 0; i < d.length; i += 4) px.push(lum([d[i], d[i + 1], d[i + 2]]));
    // the ground: the middle of the half of the pixels that are furthest from the ink
    px.sort((p, q) => Math.abs(q - ink) - Math.abs(p - ink)); const G = px[Math.floor(px.length / 4)];
    return { t: b.t, ratio: +((Math.max(ink, G) + .05) / (Math.min(ink, G) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

describe('the outlook', { concurrency: 4 }, () => { for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1440, 900]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 180_000 }, async t => {
  const phone = name === 'phone', scale = phone ? 2 : 1, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(10_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], faults = [], seen = { row: 0, lines: 0 };
    let low = Infinity;
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    for (const [file, env] of [['outlook', 'SCREEN_FILE'], ['waitpanel', 'PANEL_FILE']]) if (process.env[env]) await page.route(`**/frontier/hud/${file}.mjs*`, async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env[env]) }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 30_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.locator('.waitp').first().waitFor({ state: 'attached', timeout: 60_000 }); await page.waitForTimeout(1500);
    // (while the states are looked at, the page's own next reads wait: they would draw the panel anew)
    await page.route(u => /^\/(h|gw)\//.test(u.pathname), () => {}); await page.waitForTimeout(300);
    const look = async (kind, tag) => {
      const row = kind === 'row';
      for (let i = 0; ; i++) {
        let was, m = null, png, ok = false;
        for (let n = 0; n < 6 && !ok; n++) {
          was = await page.evaluate(put, [row, i]); if (was !== 'drawn') break;
          m = await page.evaluate(measure, row); if (!m) continue;
          png = await page.screenshot(); ok = JSON.stringify(m) === JSON.stringify(await page.evaluate(measure, row));
        }
        if (was === 'end') break;
        assert.ok(ok, `${tag} ${i}: drawn and at rest (${was})`); seen[kind]++;
        assert.ok(m.inks.length, `${tag} ${i}: words in sight`);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${tag}-${i}.png` });
        faults.push(...m.out.map(x => `${tag} ${i}: ${x}`));
        for (const c of await contrast(blank, png, m.inks, scale)) { low = Math.min(low, c.ratio); if (c.ratio < 4.5) faults.push(`${tag} ${i}: contrast ${c.ratio}: ${c.t}`); }
        if (/ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i.test(m.text.replace(/\u2060/g, ''))) faults.push(`${tag} ${i}: a word that must not be said: ${m.text}`);
      }
    };
    if (phone) for (const size of ['peek', 'full']) {
      const sheet = page.locator('#panel');
      for (let i = 0; i < 4 && await sheet.getAttribute('data-sheet') !== size; i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(500); }
      assert.equal(await sheet.getAttribute('data-sheet'), size); await look('row', `row-${size}`);
    }
    await look('lines', 'lines');
    assert.deepEqual(seen, { row: phone ? 22 : 0, lines: 4 }); t.diagnostic(`lowest contrast ${low}:1`);
    assert.deepEqual(faults, []);
    assert.deepEqual([errors, posts.filter(x => !x.endsWith('/f/nudge'))], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
