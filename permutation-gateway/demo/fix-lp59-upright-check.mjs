#!/usr/bin/env node
// fix-lp59-upright (Q-LP59-1 = (a), r0ze 2026-12-04 17:59): on an UPRIGHT phone (390x844, 375x667) with the village / host
// drawer half open, a long notice was lifted to fit above the drawer — over the auto-folded goal card's race line and "Show"
// (loop-play59: d 30/1,423 samples, f 34/1,060, k5 18 + 9 on Fold). The sideways rule of #446 (Q-FLN-1 (a)) now holds upright
// too: the notice sits UNDER the goal card and under the drawer's head row (its title and ×), over the top of the drawer's
// content, for its 45 s or until ×; the drawer's content still scrolls; nothing is held (an attack warning is not delayed).
//
//   node fix-lp59-upright-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--view 390x844,375x667] [--lang en,ja] [--drawer holding,hosts]
//
// Each view × language × drawer, a fresh context: joined by the in-page world's KEYLESS test join (testPlay.join, nothing
// signed), 12 turns, the drawer opened by its dock tab (it rests half up). The long notice is the PAGE's own grouped "This
// turn" card (`?fx=` → `__fx.play('turn')`, three rows, drawn by hud/feed.mjs renderTurnStrip as a turn's own results):
//   U1  while the notice is up (sampled over 5 s): nothing lies over the race line (centre, left, right at its middle, top and foot) or Show / Fold, and
//       the notice is shown at once (not held: no data-dpl-hold)
//   U2  the drawer's title and × are the topmost element at their own centres; the notice begins under the card and either
//       fits above the drawer or begins under the drawer's head row, its head, × and lower body on top (z above the drawer's), its column ending above the foot
//       (the tabs / the hand bar); a cut column scrolls inside
//   U3  the drawer's content scrolls: a real touch drag (or, where the browser answers no touch scroll gesture — CI's
//       headless Linux — a real mouse wheel) on the content under the notice moves it
//   U4  a REAL tap on the drawer's × closes the drawer; a real tap on the notice's × dismisses it; the race line uncovered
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
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, drawer: { type: 'string', default: 'holding,hosts' }, view: { type: 'string', default: '390x844,375x667' }, lang: { type: 'string', default: 'en,ja' },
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
  const sign = S.sign; globalThis.__fl59uSigns = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__fl59uSigns++; return sign.apply(this, a); };
}

// the race line, Show / Fold, the notice, the drawer's head row and what stands on each (screen px)
function look() {
  const R = e => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  const name = e => e ? `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''}` : 'none';
  const top = (el, x, y) => { const e = document.elementFromPoint(x, y); return e && el.contains(e) ? 'self' : name(e); };
  const mid = (el, r = R(el)) => r ? top(el, r.l + r.w / 2, r.t + r.h / 2) : 'gone';
  // (the drawer's title: under the sheet's full-width handle — anything of the drawer's own at its centre counts, no notice)
  const inPanel = (el, r = R(el)) => { if (!r) return 'gone'; const e = document.elementFromPoint(r.l + r.w / 2, r.t + r.h / 2); return e && document.getElementById('panel')?.contains(e) ? 'self' : name(e); };
  const card = document.getElementById('demo-goal'), race = card?.querySelector('.dg-race'), rr = R(race), fold = card?.querySelector('[data-dg="fold"]');
  const feed = document.getElementById('feed'), strip = feed?.querySelector('.turn-strip'), panel = document.getElementById('panel');
  const x = strip?.querySelector('.toast-x'), head = strip?.querySelector('.toast-kind');
  const ph = panel?.querySelector('.panel-head'), title = ph?.querySelector('h1, h2, h3, .panel-title, [id$="title"]') ?? ph?.firstElementChild, px = panel?.querySelector('[data-act="drawer-close"]');
  const fr = R(feed), feet = [...document.querySelectorAll('#rail > *, .hand, #tabs')].filter(shown).map(R).filter(b => b && b.h > 0 && b.t > 120).map(b => b.t);
  const foot = Math.min(innerHeight, ...feet);
  const z = e => parseInt(getComputedStyle(e).zIndex, 10) || 0;
  return {
    // (fix-503b, D-verify-typography-pass3-2: the line's top and foot too, not only its middle — at 375x667 the line's lower
    //  10 px went under the half-open drawer and the middle-only sample still passed on macOS)
    race: rr, hits: rr ? [rr.t + rr.h / 2, rr.t + 3, rr.b - 3].flatMap(y => [top(race, rr.l + rr.w / 2, y), top(race, rr.l + 6, y), top(race, rr.r - 6, y)]) : [],
    foldHit: shown(fold) ? mid(fold) : 'none', folded: !!card?.classList.contains('folded'), card: R(card),
    bodyHit: strip && fr ? top(strip, Math.min(fr.l + 120, fr.r - 20), Math.min(R(strip).b, fr.b) - 12) : 'gone',
    strip: R(strip), rows: strip?.querySelectorAll('.turn-row').length ?? 0, xHit: x ? mid(x) : 'gone', headHit: head ? mid(head) : 'gone',
    held: !!feed?.hasAttribute('data-dpl-hold'),
    titleHit: title ? inPanel(title) : 'gone', titleText: (title?.textContent ?? '').trim().slice(0, 40), pxHit: px ? mid(px) : 'gone', headRow: R(ph), px: R(px),
    feed: fr, feedZ: feed ? z(feed) : 0, panelZ: panel ? z(panel) : 0, panel: R(panel), drawer: panel?.dataset.drawer, kind: panel?.dataset.kind, foot,
    sh: feed?.scrollHeight ?? 0, ch: feed?.clientHeight ?? 0, ov: feed ? getComputedStyle(feed).overflowY : '', mt: feed?.style.marginTop ?? '',
  };
}
// the drawer's scrolled amount, and how far it could scroll: the panel and everything in it that scrolls
const scrolled = () => [document.getElementById('panel'), ...document.querySelectorAll('#panel *')].reduce((s, e) => s + (e?.scrollTop || 0), 0);
const scrollRoom = () => Math.max(0, ...[document.getElementById('panel'), ...document.querySelectorAll('#panel *')].filter(e => e && /auto|scroll/.test(getComputedStyle(e).overflowY)).map(e => e.scrollHeight - e.clientHeight - e.scrollTop));
const fmt = b => (b ? `${Math.round(b.t)}–${Math.round(b.b)}` : '-');
// a real drag at (x, y): Chromium's own touch scroll gesture; where it moves nothing (CI's headless Linux shell answered no
// touch scroll gesture, 2026-12-04 run 47308428759), a real mouse wheel at the same point — both real input, the browser
// picks what scrolls. → which input moved it ('touch' | 'wheel' | 'none')
async function dragAt(context, page, x, y, dist, read) {
  const s0 = await page.evaluate(read);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(x), y: Math.round(y), yDistance: -Math.round(dist), gestureSourceType: 'touch', speed: 600, repeatCount: 2, repeatDelayMs: 100 });
  await cdp.detach(); await sleep(600);
  if ((await page.evaluate(read)) !== s0) return 'touch';
  await page.mouse.move(Math.round(x), Math.round(y)); await page.mouse.wheel(0, Math.round(dist)); await sleep(600);
  return (await page.evaluate(read)) !== s0 ? 'wheel' : 'none';
}

const browser = await chromium.launch(muted({ headless: true }));
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) for (const kind of opt.drawer.split(',')) {
  const [w, h] = v.split('x').map(Number), tag = `${lang} ${v} ${kind}`;
  const context = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const world = fn => page.evaluate(async f => { const x = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(x); }, String(fn));
  const turns = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(80); } };
  const shot = async nm => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/fl59u-${lang}-${v}-${kind}-${nm}.png` }).catch(() => {}); };
  await page.goto(`${o}${pre}frontier/?lang=${lang}&fx=`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  const j = await world(x => x.testPlay.join(1));
  check(j?.ok === true, `[${tag}] joined nation 1 by the world's keyless test join`);
  await turns(12);
  await sleep(1500);
  // (checks-hygiene-2, 12-14, verify-checks-hygiene F2: the dock tab stands before the first village's welcome — 24–689 ms here,
  //  up to 9.3 s with the page slowed 6x — and a tap in that gap opens the drawer UNDER the welcome that then comes (the
  //  `tab` action puts away only a welcome that is already up). Wait for the welcome (≤ 10 s; a world where it never comes
  //  goes on as before) as fix-vfl59 (#729), fix-loop59 and fix-loop60-card (#739) do, so that the close below and the tap
  //  after it come after it: the order is certain, not observed. What is checked after it is unchanged.)
  await page.waitForFunction(() => document.getElementById('panel')?.dataset.kind === 'home', null, { timeout: 10_000 }).catch(() => {});
  for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(400); }
  await page.evaluate(() => document.querySelector('.hand [data-act="hand-close"]')?.click());
  check(await page.waitForFunction(() => !!globalThis.__fx?.play, null, { timeout: 15_000 }).then(() => true, () => false), `[${tag}] the page's effects test handle is up (?fx=)`);
  // the drawer by its dock tab: it rests half up (the panel's top in the screen's middle third)
  await page.locator(`#tabs [data-tab="${kind}"]`).tap();
  await sleep(1200);
  const D = await page.evaluate(look);
  if (!check(D.drawer === 'open' && D.kind === kind && D.panel && D.panel.t > h * 0.3 && D.panel.t < h * 0.75, `[${tag}] the ${kind} drawer is half open (top ${Math.round(D.panel?.t)} of ${h}, card ${D.folded ? 'folded' : 'open'})`)) { await context.close(); continue; }
  const before = await page.evaluate(scrolled);
  await page.evaluate(() => globalThis.__fx.play('turn'));
  const up = await page.waitForFunction(() => !!document.querySelector('#feed .turn-strip'), null, { timeout: 10_000 }).then(() => true, () => false);
  await page.evaluate(() => globalThis.__fx.seek(5));
  await sleep(400);
  if (!check(up && await page.evaluate(() => !!document.querySelector('#feed .turn-strip:not(.leaving)')), `[${tag}] the page drew the grouped "This turn" notice`)) { await context.close(); continue; }
  // (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a): "notices show as 1-line toast auto-hiding after ~4s (kept in
  //  bell)" — on a phone during play the notice comes as ONE line; a tap shows its whole card, which stays: the rules
  //  below are the whole card's, as before — phone-line.mjs)
  check(...lineSays(await wholeCard(page), tag));
  await sleep(1500);
  const S = [];
  for (let k = 0; k < 5; k++) { S.push(await page.evaluate(look)); await sleep(1000); }
  const L = S[0];
  const badRace = S.filter(s => !(s.hits.length === 9 && s.hits.every(x => x === 'self'))), badFold = S.filter(s => s.foldHit !== 'self' && s.foldHit !== 'none');
  check(!badRace.length && !badFold.length && S.every(s => !s.held && s.strip), `[${tag}] U1 notice up at once (${L.rows} rows, ${Math.round(L.strip?.h)} px, held ${L.held}): nothing over the race line (${[...new Set(S.map(s => s.hits.join('/')))].join(' | ')}) or Show/Fold (${[...new Set(S.map(s => s.foldHit))].join(', ')}); line ${fmt(L.race)}, notices ${fmt(L.feed)} (margin ${L.mt || '0'})`);
  const bad2 = S.filter(s => s.titleHit !== 'self' || s.pxHit !== 'self' || s.xHit !== 'self' || s.headHit !== 'self' || s.bodyHit !== 'self'
    || (s.card && s.feed.t < s.card.b - 0.5) || (s.headRow && s.feed.t < s.headRow.b - 0.5 && s.feed.b > s.headRow.t + 0.5) || (s.headRow && s.feed.b > s.headRow.t && !(s.feedZ > s.panelZ)) || s.feed.b > s.foot + 0.5);
  check(!bad2.length, `[${tag}] U2 drawer title "${L.titleText}" (${[...new Set(S.map(s => s.titleHit))].join(', ')}) and × (${[...new Set(S.map(s => s.pxHit))].join(', ')}) on top; notices ${fmt(L.feed)} under the card ${fmt(L.card)}, clear of the head row ${fmt(L.headRow)}, × ${[...new Set(S.map(s => s.xHit))].join(', ')}, head ${[...new Set(S.map(s => s.headHit))].join(', ')}, body ${[...new Set(S.map(s => s.bodyHit))].join(', ')}, z ${L.feedZ} (over the drawer's ${L.panelZ} where it meets it), above the foot ${Math.round(L.foot)}`);
  await shot('up');
  if (L.sh > L.ch + 1) {
    const at = await page.evaluate(() => { const r = document.getElementById('feed').getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 200), y: r.top + r.height / 2 }; });
    const how = await dragAt(context, page, at.x, at.y, L.feed.h * 0.6, () => document.getElementById('feed').scrollTop);
    const st = await page.evaluate(() => document.getElementById('feed').scrollTop);
    check(L.ov === 'auto' && st > 0, `[${tag}] U2 cut (${L.sh} px of ${L.ch} shown): a real ${how === 'wheel' ? 'wheel' : 'drag'} scrolls it inside (${st} px, by ${how})`);
    await page.evaluate(() => { document.getElementById('feed').scrollTop = 0; }); await sleep(300);
  } else check(true, `[${tag}] U2 not cut (${L.sh} px, all shown)`);
  // U3 the drawer's content under the notice scrolls (a real finger drag between the notice's foot and the foot)
  const y0 = Math.max(L.feed.b, L.headRow?.b ?? 0) + 4, y1 = L.foot - 4, room = await page.evaluate(scrollRoom);
  const pt = await page.evaluate(([y0, y1]) => { const y = Math.round((y0 + y1) / 2), x = Math.round(innerWidth / 2), e = document.elementFromPoint(x, y); return { x, y, inPanel: !!e && !!document.getElementById('panel')?.contains(e), what: e ? e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0] : 'none' }; }, [y0, y1]);
  let moved = 0, by = 'none';
  if (pt.inPanel && y1 - y0 > 16) {
    const s0 = await page.evaluate(scrolled);
    by = await dragAt(context, page, pt.x, pt.y, Math.max(60, Math.min(160, Math.round((y1 - y0) * 0.8))), scrolled);
    moved = (await page.evaluate(scrolled)) - s0;
  }
  if (room < 2) check(true, `[${tag}] U3 the drawer's content fits (nothing to scroll; under the notice: ${pt.what})`);
  else check(moved > 0, `[${tag}] U3 the drawer's content scrolls under the notice: real input (${by}) at (${pt.x}, ${pt.y}) on ${pt.what}${pt.inPanel ? '' : ' (not the drawer)'} moved it ${moved} px (room ${Math.round(y1 - y0)} px, scrolled ${before} before)`);
  await shot('scrolled');
  // U4 real taps: the drawer's ×, then the notice's ×
  let t1 = 'ok', t2 = 'ok';
  try { await page.locator('#panel [data-act="drawer-close"]').first().tap({ timeout: 3000 }); } catch (e) { t1 = `FAILED: ${String(e.message).split('\n')[0]}`; }
  await sleep(900);
  const B = await page.evaluate(look);
  check(t1 === 'ok' && B.drawer !== 'open', `[${tag}] U4 a real tap on the drawer's × closes it (${t1}; drawer ${B.drawer})`);
  try { await page.locator('#feed .turn-strip .toast-x').tap({ timeout: 3000 }); } catch (e) { t2 = `FAILED: ${String(e.message).split('\n')[0]}`; }
  await sleep(900);
  const A = await page.evaluate(look);
  check(t2 === 'ok' && !A.strip && A.hits.every(x => x === 'self'), `[${tag}] U4 a real tap on the notice's × dismisses it (${t2}${A.strip ? ', still up' : ''}); the race line uncovered after (${A.hits.join(', ')})`);
  const signs = await page.evaluate(() => globalThis.__fl59uSigns ?? 0);
  check(!offsite.length && !problems.length && signs === 0, `[${tag}] no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures)`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
