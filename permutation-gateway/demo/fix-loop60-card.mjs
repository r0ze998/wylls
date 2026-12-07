#!/usr/bin/env node
// fix-loop60 (loop-play60 BREAK-1, owner Q-LP46-1 (a) "the race line always in sight"): on a desktop (1280x800, 1440x900)
// the goal card that is NOT squeezed scrolls inside its room (loop-play60: 2,898 px of content in a 222 px box), and ONE
// mouse-wheel step (300 px) over it scrolled the header and the race line out of sight (race line at y −119, the card's
// top at 112). Now both are sticky inside the card (goalhud.mjs CSS, stuckOf / revealInGoal); the rest still scrolls.
//
//   node fix-loop60-card.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR]
//                            [--view 1280x800,1440x900,390x844] [--lang en,ja] [--turns 40]
//
// Each view × language, a fresh context: joined by the in-page world's KEYLESS test join (testPlay.join: no start button,
// no session key, nothing signed), N turns, the drawer and the hand put away, then on the open (not folded) card:
//   C0  desktop: the card is not squeezed (no dg-short) and scrolls inside (scrollHeight > clientHeight); a phone: the card
//       opened with its own Show (a phone starts folded), scrolling inside if its content is taller
//   C1  a REAL mouse wheel (300 px) over the card's body: the body scrolled (scrollTop > 0), the header still at the card's
//       top, the race line right under it, inside the card, and the element at the race line's centre is the race line
//   C2  wheeled to the very end: the same
//   C3  the keyboard: from the card's last control, Shift+Tab back through every control of the body — each focused
//       control in the card's view and below the race line (not behind the sticky part); then forward Tab to the next
//       one — the same. (#466 / fix-loop56 revealInCard, as revealInGoal with the sticky part as an inset)
//   C4  the header's Fold button pressed by the keyboard and pressed again: the card folds and opens, the race line stays
// Always: no request off the site, no non-GET, no page / console / HTTP error, no signature. Muted (scripts/browser/muted.mjs).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '1280x800,1440x900,390x844' }, lang: { type: 'string', default: 'en,ja' },
  turns: { type: 'string', default: '40' },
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
  const sign = S.sign; globalThis.__fl60Signs = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__fl60Signs++; return sign.apply(this, a); };
}
// the card, its header and race line (screen px), what stands on the race line, the focused element
function look() {
  const R = e => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const card = document.getElementById('demo-goal'), head = card?.querySelector(':scope > header'), race = card?.querySelector(':scope > .dg-race'), rr = R(race);
  const at = rr ? document.elementFromPoint(rr.l + rr.w / 2, rr.t + rr.h / 2) : null;
  const a = document.activeElement;
  return { cls: card?.className ?? '', st: card?.scrollTop ?? 0, sh: card?.scrollHeight ?? 0, ch: card?.clientHeight ?? 0, ct: card ? card.getBoundingClientRect().top + card.clientTop : 0,
    cb: card ? card.getBoundingClientRect().top + card.clientTop + card.clientHeight : 0, head: R(head), race: rr, text: race?.textContent ?? '', onRace: !!at && !!race && race.contains(at),
    focus: a && card?.contains(a) && a !== card ? { ...R(a), what: `${a.tagName}:${(a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 24)}`, sticky: !!a.closest('#demo-goal > header, #demo-goal > .dg-race') } : null };
}
const inSight = (L, eps = 1) => !!L.head && !!L.race && Math.abs(L.head.t - L.ct) <= eps && L.race.t >= L.head.b - eps && L.race.b <= L.cb + eps && L.onRace;
const where = L => `scrollTop ${Math.round(L.st)}/${L.sh - L.ch}, card ${Math.round(L.ct)}–${Math.round(L.cb)}, header ${Math.round(L.head?.t)}–${Math.round(L.head?.b)}, race ${Math.round(L.race?.t)}–${Math.round(L.race?.b)}${L.onRace ? '' : ' (covered)'}`;

const browser = await chromium.launch(muted({ headless: true }));
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
  const [w, h] = v.split('x').map(Number), touch = w < 1000, tag = `${lang} ${v}`;
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const world = fn => page.evaluate(async f => { const x = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(x); }, String(fn));
  const turns = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(60); } };
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/fl60-${lang}-${v}-${name}.png` }).catch(() => {}); };
  const L = () => page.evaluate(look);
  await page.goto(`${o}${pre}?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  const j = await world(x => x.testPlay.join(1));
  check(j?.ok === true, `[${tag}] joined nation 1 by the world's keyless test join`);
  await turns(Number(opt.turns));
  await sleep(1500);
  for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(400); }
  await page.evaluate(() => document.querySelector('.hand [data-act="hand-close"]')?.click());
  await page.evaluate(() => { const f = document.getElementById('feed'); if (f) f.style.display = 'none'; });   // (a notice may lie over the card by design: placeNotices)
  await sleep(1200);
  if (touch && await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await page.locator('#demo-goal [data-dg="fold"]').tap(); await sleep(1200); }
  let A = await L();
  const scrolls = A.sh > A.ch + 40;
  check(!!A.race && !/\b(folded|dg-short|dg-off)\b/.test(A.cls) && (touch || scrolls),
    `[${tag}] C0 the card open, not squeezed${touch ? '' : ', scrolling inside'} (${A.sh} px in ${A.ch}; ${A.cls.replace(/\s+/g, ' ')}); race line "${A.text}"`);
  await page.evaluate(() => { document.getElementById('demo-goal').scrollTop = 0; });
  await sleep(300);
  A = await L();
  check(inSight(A), `[${tag}] at the top: header and race line in the card (${where(A)})`);
  await shot('0-top');
  if (scrolls) {
    // C1 one real wheel step over the card's body (as loop-play60: dy 300 at x 150, under the race line)
    const bx = A.race.l + 140, by = Math.min(A.cb - 20, A.race.b + 60);
    await page.mouse.move(bx, by);
    await page.mouse.wheel(0, 300);
    await sleep(600);
    A = await L();
    check(A.st > 0 && inSight(A), `[${tag}] C1 one wheel step (300 px): the body scrolled, header + race line still in sight (${where(A)})`);
    await shot('1-wheel');
    for (let i = 0; i < 30 && A.st < A.sh - A.ch - 1; i++) { await page.mouse.wheel(0, 600); await sleep(120); A = await L(); }
    // (verify-fix-loop60: the card's content can grow a few px while it scrolls — a redraw — so "the end" is wheeled to
    //  again until it holds: one run read scrollTop 2954 of 2960 after the loop and failed C2 with the race line in sight)
    for (let k = 0; k < 5; k++) { await sleep(400); A = await L(); if (A.st >= A.sh - A.ch - 2) break; await page.mouse.wheel(0, 600); }
    check(A.st >= A.sh - A.ch - 2 && inSight(A), `[${tag}] C2 wheeled to the end: header + race line still in sight (${where(A)})`);
    await shot('2-end');
    // C3 the keyboard: from the last control back through the body (Shift+Tab), then forward again (Tab)
    const n = await page.evaluate(() => { const c = document.getElementById('demo-goal'); const all = [...c.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select, textarea')].filter(e => e.getClientRects().length && !e.closest(':scope > header, :scope > .dg-race')); all.at(-1)?.focus(); return all.length; });
    await sleep(200);
    const bad = [], seen = [];
    let steps = 0;
    for (const key of ['Shift+Tab', 'Tab']) {
      for (let i = 0; i < Math.min(n, 40); i++) {
        await page.keyboard.press(key); await sleep(90); steps++;
        const F = await L();
        if (!F.focus) break;   // (left the card)
        if (F.focus.sticky) continue;   // (the header's own buttons: always in sight)
        seen.push(F.focus.what);
        const clear = F.focus.t >= (F.race?.b ?? F.ct) - 1 && F.focus.b <= F.cb + 1;
        if (!clear) bad.push(`${key} ${F.focus.what} ${Math.round(F.focus.t)}–${Math.round(F.focus.b)} (race ends ${Math.round(F.race?.b)}, card ends ${Math.round(F.cb)})`);
        if (!inSight(F)) bad.push(`${key} race line out of sight: ${where(F)}`);
      }
      await page.evaluate(() => { const c = document.getElementById('demo-goal'); const all = [...c.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select, textarea')].filter(e => e.getClientRects().length && !e.closest(':scope > header, :scope > .dg-race')); all[0]?.focus(); c.scrollTop = 0; });
      await sleep(200);
    }
    check(n > 0 && seen.length > 0 && !bad.length, `[${tag}] C3 keyboard: ${seen.length} focus stops on body controls (${n} controls, back and forth, ${steps} keys) each in the card's view below the race line${bad.length ? `; ${bad.slice(0, 3).join(' | ')}` : ''}`);
    await shot('3-keys');
  }
  // C4 Fold / Show by the keyboard (the header's own button)
  await page.locator('#demo-goal [data-dg="fold"]').focus();
  await page.keyboard.press('Enter'); await sleep(900);
  const F1 = await L();
  await page.locator('#demo-goal [data-dg="fold"]').focus();
  await page.keyboard.press('Enter'); await sleep(900);
  const F2 = await L();
  check(/\bfolded\b/.test(F1.cls) && !!F1.race && F1.onRace && !/\bfolded\b/.test(F2.cls) && inSight(F2), `[${tag}] C4 folded and opened by the keyboard: the race line on screen both times (${where(F2)})`);
  const signs = await page.evaluate(() => globalThis.__fl60Signs ?? 0);
  check(!offsite.length && !problems.length && signs === 0, `[${tag}] no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures)`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
