#!/usr/bin/env node
// fix-flp66 (owner Q-FLP66-1 (a), r0ze 2026-12-06 08:04; loop-play66 BREAK-2): on a phone held sideways the nation
// picker's line for a castle-only nation (goalhud.mjs CASTLE_ONLY: Ember) is clamped to two lines (phonelayout.mjs), and
// the JA line needed three — 「…アステルが旗の城で勝ち、ほかの道はそれまでに間に合いません」 was cut before Join. Sideways
// the picker now shows the short line (castleOnlyPickSide, row A; the EN line was measured cut too — 3 lines — so it says
// row A in English); upright and the goal card keep the long one.
//
//   node fix-flp66-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--view 667x375,667x360,740x360,375x667] [--lang ja,en]
//
// Pre-join only: each view × language, a fresh context; sideways, "Continue sideways anyway" is tapped; each castle-only
// nation's banner is chosen by a REAL tap (the start button is never pressed), then:
//   P1  the nation's line shows in the confirm block, the shown text is the expected one (sideways: castleOnlyPickSide;
//       upright: castleOnlyPick), the other one is not shown
//   P2  sideways: the line is still clamped to two lines (the clamp it fits) and it shows WHOLE in them — exactly 2 lines
//       (row A at 12 px: 667x375 / 667x360 / 740x360), nothing cut (scrollHeight ≤ clientHeight + 1)
//   P3  upright: the long line, whole (no clamp there)
// Always: no request off the site, no non-GET, no page / console / HTTP error, no signature but the load-time self-test.
// Muted (scripts/browser/muted.mjs).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as H from './src/goalhud.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '667x375,667x360,740x360,375x667' }, lang: { type: 'string', default: 'ja,en' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const fails = [];
let oks = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };

const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
function router(offsite) {
  return async r => {
    const u = new URL(r.request().url());
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
    if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
    let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
    if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
    const full = rel === null ? null : await file(rel);
    if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
  };
}
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return;
  const sign = S.sign; globalThis.__flp66Signs = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__flp66Signs++; return sign.apply(this, a); };
}
// the nation's line in the confirm block: what shows, how many lines, cut or not
function look(n) {
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
  const item = document.querySelector(`#panel .nc-what .nc-item[data-n="${n}"]`), el = item?.querySelector('.dg-castle-only');
  if (!shown(item) || !shown(el)) return { item: shown(item), el: !!el, shownEl: shown(el) };
  const kids = [...el.children].filter(shown), cs = getComputedStyle(el), lh = parseFloat(cs.lineHeight) || 0;
  // lines as laid out (the clamp hides the rest: the full height counts them), and the lines on screen
  const lines = lh ? Math.round(el.scrollHeight / lh) : -1, seen = lh ? Math.round(el.clientHeight / lh) : -1;
  const r = el.getBoundingClientRect();
  return { item: true, el: true, shownEl: true, text: kids.map(k => k.textContent).join(''), kids: kids.map(k => k.className), clamp: cs.webkitLineClamp || cs.getPropertyValue('-webkit-line-clamp'),
    fs: cs.fontSize, lh, sh: el.scrollHeight, ch: el.clientHeight, lines, seen, onScreen: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] };
}

const browser = await chromium.launch(muted({ headless: true }));
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
  const [w, h] = v.split('x').map(Number), tag = `${lang} ${v}`, side = w > h;
  setLang(lang);
  const t = H.TEXT[lang];
  const context = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${o}${pre}?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  if (side) {
    const up = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
    check(up, `[${tag}] sideways: the page first asks to turn the phone upright`);
    for (let k = 0; up && k < 3; k++) {
      try { await page.locator('#demo-upright [data-du="go"]').tap({ timeout: 10_000 }); break; } catch (e) {
        const still = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
        if (!still) break;
        if (k === 2) throw e;
      }
    }
    await sleep(600);
  }
  for (const n of Object.keys(H.CASTLE_ONLY).map(Number)) {
    const want = H.castleOnlyPickLine(n, t, side), other = side ? H.castleOnlyPickLine(n, t) : H.castleOnlyPickLine(n, t, true);
    await page.locator(`#panel [data-act="pick-faction"][data-f="${n}"]`).tap({ timeout: 10_000 });
    let L = null;
    for (let k = 0; k < 20; k++) { await sleep(250); L = await page.evaluate(look, n); if (L.shownEl && L.text) break; }
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/flp66-${lang}-${v}-n${n}.png` }).catch(() => {});
    console.log(`     [${tag}] nation ${n}: ${JSON.stringify(L)}`);
    check(L.shownEl && L.text === want, `[${tag}] P1 nation ${n}'s line shows the ${side ? 'sideways' : 'upright'} line: "${L.text ?? '-'}"`);
    check(L.shownEl && (want === other || !L.text.includes(other)) && L.kids?.length === 1, `[${tag}] P1 only one of the two lines is shown (${(L.kids ?? []).join(', ') || 'none'})`);
    if (side) {
      check(String(L.clamp) === '2', `[${tag}] P2 the line is clamped to two lines sideways (line-clamp ${L.clamp})`);
      check(L.shownEl && L.sh <= L.ch + 1 && L.lines === 2, `[${tag}] P2 nation ${n}'s line is whole in exactly 2 lines (${L.lines} line(s), scroll ${L.sh} / client ${L.ch}, ${L.fs}/${L.lh}px)`);
    } else {
      check(L.shownEl && L.sh <= L.ch + 1, `[${tag}] P3 upright: the long line shows whole (${L.lines} line(s), scroll ${L.sh} / client ${L.ch})`);
    }
    check(L.onScreen, `[${tag}] nation ${n}'s line is on screen (${JSON.stringify(L.box)})`);
  }
  const signs = await page.evaluate(() => globalThis.__flp66Signs ?? 0);
  check(signs === 0, `[${tag}] nothing signed but the load-time self-test (${signs})`);
  check(!offsite.length, `[${tag}] no request off the site, no non-GET (${offsite.slice(0, 3).join(', ') || 'none'})`);
  check(!problems.length, `[${tag}] no page / console / HTTP error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
