#!/usr/bin/env node
// fix-loop59 (loop-play59 BREAK-1): on a phone held sideways with the sheet layout (667x375, after #446) the grouped "This
// turn" notice — one card with a row per own result, 180–238 px high (t58 / t110 of every marker game) — was lifted 26–84 px
// back over the goal card's race line (and "Fold"), and with the card's z + 1 = 22 = the resting sheet's z it sank under the
// sheet by DOM order: its text, "View" and × hidden. Now it stays under the card, its z is above the sheet's, and when it is
// too tall for the room down to the foot it is cut there and scrolls inside (the wide layout's rule since #446).
//
//   node fix-loop59-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--view 667x375,844x390] [--lang en,ja]
//
// Each view × language, a fresh context: joined by the in-page world's KEYLESS test join (testPlay.join, nothing signed), 12
// turns, the drawer closed (the resting sheet). The grouped notice is the PAGE's own: `?fx=` loads the page's effects test
// handle (fx/demo.mjs, the corner tag says so) and `__fx.play('turn')` puts this turn's results — three rows, taller than the
// two of t58 / t110 — on the bus (`turn:results`), which app.mjs draws with hud/feed.mjs renderTurnStrip, exactly as a turn's
// own results. With the card open, then folded:
//   N1  while the notice is up (sampled over 5 s): nothing lies over the race line (centre, left, right) or Show / Fold
//   N2  the notice is fully reachable: its head and × are the topmost element at their own centres (not under the sheet),
//       the notices' z above the sheet's, the column ending above the foot (sheet layout: the tabs / village card; wide:
//       the screen's foot 8 px), and a cut column scrolls inside (a real touch drag, else a real mouse wheel) to its last row's View, which is then on top
//   N3  a REAL tap on its × dismisses it; the race line uncovered after
// Always: no request off the site, no non-GET, no page / console / HTTP error, no signature. Muted (scripts/browser/muted.mjs).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { wholeCard, lineSays } from './phone-line.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '667x375,844x390' }, lang: { type: 'string', default: 'en,ja' },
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
  const sign = S.sign; globalThis.__fl59Signs = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__fl59Signs++; return sign.apply(this, a); };
}

// the race line, Show / Fold, the grouped notice and what stands on each (screen px)
function look() {
  const R = e => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  const name = e => e ? `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''}` : 'none';
  const top = (el, x, y) => { const e = document.elementFromPoint(x, y); return e && el.contains(e) ? 'self' : name(e); };
  const mid = (el, r = R(el)) => r ? top(el, r.l + r.w / 2, r.t + r.h / 2) : 'gone';
  const card = document.getElementById('demo-goal'), race = card?.querySelector('.dg-race'), rr = R(race), fold = card?.querySelector('[data-dg="fold"]');
  const feed = document.getElementById('feed'), strip = feed?.querySelector('.turn-strip'), panel = document.getElementById('panel');
  const x = strip?.querySelector('.toast-x'), head = strip?.querySelector('.toast-kind');
  const wide = matchMedia('(min-width: 760px)').matches;
  // the foot a notice must end above: sheet layout — the tabs, the village / host card, the hand bar (the resting sheet's
  // top is not one: a notice lies over it, Q-FLN-1 (a)); wide layout — the screen's foot 8 px and the tabs where they share
  // the column's width
  const fr = R(feed), feet = [...document.querySelectorAll('#rail > *, .hand, #tabs')].filter(shown).map(R).filter(b => b && b.h > 0 && b.t > 120 && (!wide || (fr && b.l < fr.r && b.r > fr.l))).map(b => b.t);
  const foot = Math.min(wide ? innerHeight - 8 : innerHeight, ...feet);
  const z = e => parseInt(getComputedStyle(e).zIndex, 10) || 0;
  return {
    race: rr, hits: rr ? [top(race, rr.l + rr.w / 2, rr.t + rr.h / 2), top(race, rr.l + 6, rr.t + rr.h / 2), top(race, rr.r - 6, rr.t + rr.h / 2)] : [],
    foldHit: shown(fold) ? mid(fold) : 'none', folded: !!card?.classList.contains('folded'), card: R(card),
    // (its lower body, where the sheet lay over it: a point 12 px above the column's visible foot)
    bodyHit: strip && fr ? top(strip, Math.min(fr.l + 120, fr.r - 20), Math.min(R(strip).b, fr.b) - 12) : 'gone',
    strip: R(strip), rows: strip?.querySelectorAll('.turn-row').length ?? 0, xHit: x ? mid(x) : 'gone', headHit: head ? mid(head) : 'gone',
    feed: fr, feedZ: feed ? z(feed) : 0, panelZ: panel ? z(panel) : 0, panel: R(panel), drawer: panel?.dataset.drawer, foot, wide,
    sh: feed?.scrollHeight ?? 0, ch: feed?.clientHeight ?? 0, ov: feed ? getComputedStyle(feed).overflowY : '', mt: feed?.style.marginTop ?? '',
  };
}
const fmt = b => (b ? `${Math.round(b.t)}–${Math.round(b.b)}` : '-');

const browser = await chromium.launch(muted({ headless: true }));
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
  const [w, h] = v.split('x').map(Number), touch = w < 1000, side = touch && w > h, tag = `${lang} ${v}`;
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const world = fn => page.evaluate(async f => { const x = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(x); }, String(fn));
  const turns = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(80); } };
  const shot = async nm => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/fl59-${lang}-${v}-${nm}.png` }).catch(() => {}); };
  // (the game page itself: the site root's refresh to frontier/index.html drops the query, ?fx= with it)
  await page.goto(`${o}${pre}frontier/?lang=${lang}&fx=`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  if (side) {
    const up = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
    if (up) { await page.locator('#demo-upright [data-du="go"]').tap(); await sleep(600); }
  }
  const j = await world(x => x.testPlay.join(1));
  check(j?.ok === true, `[${tag}] joined nation 1 by the world's keyless test join`);
  await turns(12);
  await sleep(1500);
  // (checks-hygiene, 12-14, as #729 did for fix-vfl59: the first village's welcome — the drawer's 'home' sheet, FS.homeGrant —
  //  opens when the page's poll first sees the joined village, 0.7–2.4 s after the join locally and later on a slow runner.
  //  When the close below came first, the welcome opened after it and stood open: "N1 … nothing over the race line (… div#panel-body)".
  //  Wait for it (≤ 10 s; a world where it never comes goes on as before), so the close is not raced; what is checked after
  //  it is unchanged.)
  await page.waitForFunction(() => document.getElementById('panel')?.dataset.kind === 'home', null, { timeout: 10_000 }).catch(() => {});
  for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(400); }
  await page.evaluate(() => document.querySelector('.hand [data-act="hand-close"]')?.click());
  // (checks-hygiene-2, 12-14, verify-checks-hygiene F1: with the welcome later than the fixed waits above, no turn passed between
  //  it and the close, and sideways the page keeps the map's notices waiting until the turn the first look began in is over
  //  (app.mjs openingWaits, hud/feed.mjs openingWait) — "the page drew the grouped 'This turn' notice" failed 3 of 12 at
  //  ja 667x375 with a turn of 12 s against the 10 s it waits. So: the welcome's sheet really closed, one more turn, and the
  //  page has read that turn (its own FS.nowBell moved on) — the state the 12 turns gave whenever the welcome was early.
  //  What is checked after it is unchanged.)
  await page.waitForFunction(() => document.getElementById('panel')?.dataset.drawer !== 'open', null, { timeout: 5_000 }).catch(() => {});
  const bell0 = await page.evaluate(() => globalThis.__wyllsDemo.modules?.['fstate.mjs']?.FS?.nowBell ?? null);
  await turns(1);
  if (bell0 !== null) await page.waitForFunction(b => (globalThis.__wyllsDemo.modules?.['fstate.mjs']?.FS?.nowBell ?? 0) > b, bell0, { timeout: 10_000 }).catch(() => {});
  check(await page.waitForFunction(() => !!globalThis.__fx?.play, null, { timeout: 15_000 }).then(() => true, () => false), `[${tag}] the page's effects test handle is up (?fx=)`);
  for (const want of ['open', 'folded']) {
    const isFolded = await page.evaluate(() => !!document.getElementById('demo-goal')?.classList.contains('folded'));
    if (isFolded !== (want === 'folded')) { await page.evaluate(() => document.querySelector('#demo-goal [data-dg="fold"]')?.click()); await sleep(900); }
    // this turn's results, as the page draws them
    await page.evaluate(() => globalThis.__fx.play('turn'));
    const up = await page.waitForFunction(() => !!document.querySelector('#feed .turn-strip'), null, { timeout: 10_000 }).then(() => true, () => false);
    // (the sample plays 6.6 s and starts again — the card leaves and comes back: the effects clock is frozen at 5 s, the card
    //  up, as a turn's own card stays up for its 60 s on the page)
    await page.evaluate(() => globalThis.__fx.seek(5));
    await sleep(400);
    if (!check(up && await page.evaluate(() => !!document.querySelector('#feed .turn-strip:not(.leaving)')), `[${tag} card ${want}] the page drew the grouped "This turn" notice`)) continue;
    // (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a): "notices show as 1-line toast auto-hiding after ~4s (kept in
    //  bell)" — on a phone during play the notice comes as ONE line; a tap shows its whole card, which stays: the rules
    //  below are the whole card's, as before — phone-line.mjs)
    check(...lineSays(await wholeCard(page, { touch }), `${tag} card ${want}`));
    await sleep(1500);
    const S = [];
    for (let k = 0; k < 5; k++) { S.push(await page.evaluate(look)); await sleep(1000); }
    const L = S[0];
    const badRace = S.filter(s => !(s.hits.length === 3 && s.hits.every(x => x === 'self'))), badFold = S.filter(s => s.foldHit !== 'self');
    check(!badRace.length && !badFold.length, `[${tag} card ${want}] N1 notice up (${L.rows} rows, ${Math.round(L.strip?.h)} px): nothing over the race line (${S.map(s => s.hits.join('/')).filter((x, i, a) => a.indexOf(x) === i).join(' | ')}) or Show/Fold (${[...new Set(S.map(s => s.foldHit))].join(', ')}); line ${fmt(L.race)}, notices ${fmt(L.feed)} (margin ${L.mt || '0'})`);
    const bad2 = S.filter(s => s.xHit !== 'self' || s.headHit !== 'self' || s.bodyHit !== 'self' || (s.panel && s.feed && s.feed.b > s.panel.t && !s.wide && !(s.feedZ > s.panelZ)) || s.feed.b > s.foot + 0.5);
    check(!bad2.length, `[${tag} card ${want}] N2 the notice fully reachable: × on top (${[...new Set(S.map(s => s.xHit))].join(', ')}), its head on top (${[...new Set(S.map(s => s.headHit))].join(', ')}), its lower body on top (${[...new Set(S.map(s => s.bodyHit))].join(', ')}), z ${L.feedZ} over the sheet's ${L.panelZ}, column ${fmt(L.feed)} above the foot ${Math.round(L.foot)}`);
    await shot(`${want}-up`);
    if (L.sh > L.ch + 1) {
      const fb = L.feed;
      // (a real finger drag up over the notice's middle — Chromium's own touch scroll gesture, as a phone's)
      const at = await page.evaluate(() => { const f = document.getElementById('feed'), r = f.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 200), y = r.top + r.height / 2, e = document.elementFromPoint(x, y); return { x, y, what: e ? e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0] + (f.contains(e) ? ' (in the notices)' : '') : 'none' }; });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(at.x), y: Math.round(at.y), yDistance: -Math.round(fb.h * 0.6), gestureSourceType: touch ? 'touch' : 'mouse', speed: 600, repeatCount: 2, repeatDelayMs: 100 });
      await cdp.detach(); await sleep(600);
      // (fix-vfl59: where the touch scroll gesture moves nothing — CI's headless Linux, run 47334917979 here as in #485's
      //  run 47308428759 — a real mouse wheel at the same point, by the column's whole height (a touch drag flings; one wheel
      //  turn of 60 % stopped at 73 px, the last row's View still under the tabs: run 47340934814); both are real input)
      let by = 'drag';
      if (!(await page.evaluate(() => document.getElementById('feed').scrollTop))) { by = 'wheel'; await page.mouse.move(Math.round(at.x), Math.round(at.y)); await page.mouse.wheel(0, Math.round(L.sh)); await sleep(600); }
      const sc = await page.evaluate(() => { const f = document.getElementById('feed'); const go = [...f.querySelectorAll('.turn-strip .turn-row')].pop()?.querySelector('.turn-acts button'); const r = go?.getBoundingClientRect(); const e = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null; return { top: f.scrollTop, last: !!go, hit: go && e && go.contains(e) ? 'self' : e ? e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0] : 'none', inside: r ? r.bottom <= f.getBoundingClientRect().bottom + 0.5 : false }; });
      check(L.ov === 'auto' && sc.top > 0 && (!sc.last || (sc.hit === 'self' && sc.inside)), `[${tag} card ${want}] N2 cut (${L.sh} px of ${L.ch} shown): a real ${by} over it (at ${at.what}) scrolls it inside (${sc.top} px), its last row's View then on top (${sc.hit})`);
      await shot(`${want}-scrolled`);
      await page.evaluate(() => { document.getElementById('feed').scrollTop = 0; }); await sleep(300);
    } else check(true, `[${tag} card ${want}] N2 not cut (${L.sh} px, all shown)`);
    // N3 a real tap on ×
    let tapped = 'ok';
    try { await page.locator('#feed .turn-strip .toast-x').tap({ timeout: 3000 }); } catch (e) { tapped = `FAILED: ${String(e.message).split('\n')[0]}`; }
    await sleep(900);
    const A = await page.evaluate(look);
    check(tapped === 'ok' && !A.strip && A.hits.every(x => x === 'self'), `[${tag} card ${want}] N3 a real tap on × dismisses it (${tapped}${A.strip ? ', still up' : ''}); the race line uncovered after (${A.hits.join(', ')})`);
  }
  const signs = await page.evaluate(() => globalThis.__fl59Signs ?? 0);
  check(!offsite.length && !problems.length && signs === 0, `[${tag}] no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures)`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
