#!/usr/bin/env node
// fix-lp66 (loop-play66 BREAK-3): on a phone with the Village drawer open — held sideways (667x375, 667x360, 740x360) or
// upright (390x844, 375x667) — a notice lay over the drawer's content: its × on the Village card's "Build" (「建てる」), a tap
// meant for Build closed the notice instead, and a new warning each turn kept it there (j1/j2: 8 checks over 24 s). The
// notice placement chain (#446, #484, #485, #488, #493: never over the race line, Show/Fold, the card's header) now keeps
// the drawer's own controls free too: the drawer's content starts under the notice (a band of the drawer's head colour lies
// under it), the column is cut so that a row of the drawer still shows above the tabs, and it scrolls inside.
//
//   node fix-lp66-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--view 667x375,667x360,740x360,390x844,375x667] [--lang ja,en]
//
// Each view × language, a fresh context: keyless test join (testPlay.join, nothing signed), 12 turns, the Village drawer
// opened by a real tap on its dock tab (it rests half up). The notice: one world-goal warning (kind 'goal', lead — the
// j1 shot's own words), pushed into FS.feed as goalhud.mjs does.
//   B1  while the notice is up (sampled over 5 s, and again with each Build button of the drawer scrolled to the drawer's
//       foot): no point of any control of the drawer's content (centre, left, right) has the notice on top
//   B2  the notice's head and × and the drawer's × are on top at their centres; the goal card's header / race line
//       uncovered; the notice ends above the tabs; a cut column scrolls inside on real input
//   B3  a REAL tap on the first enabled Build button opens the map's lens (data-pick="build"); upright the notice stays up;
//       on a short screen (innerHeight <= 500: sideways) the notices are HELD while the lens is open (#533 fix-bi3,
//       buildPickShort / holdNotices, owner Q-VPR531-1 (a): #feed[data-dpl-hold], no notice shown) and back after Escape
//   B4  a REAL tap on the notice's × dismisses it, and the drawer's content moves back up (no band left)
// Always: no request off the site, no non-GET, no page / console / HTTP error, no signature, no "season" / "AI" in the
// notice column or the drawer's band. Muted (scripts/browser/muted.mjs).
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
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '667x375,667x360,740x360,390x844,375x667' }, lang: { type: 'string', default: 'ja,en' },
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
  const sign = S.sign; globalThis.__lp66Signs = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__lp66Signs++; return sign.apply(this, a); };
}
// the j1 shot's warning (loop-play66 005-BREAK3-j1-toast-over-build.png), and its English
const WARN = {
  ja: '警告：フィヨルダルの大建造物が 91% できています。まもなく経済でフィヨルダルの勝ちです。いまあなたの軍勢はありません。このターンに兵200を訓練できます。',
  en: "Warning: Fjordal's great work is 91% built. Fjordal wins by the economy soon. You have no host now. You can train 200 troops this turn.",
};

// the drawer's controls and what stands on each; the notice, its × and head; the drawer's ×; the card's header / race line
function look() {
  const R = e => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  const name = e => e ? `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''}` : 'none';
  const feed = document.getElementById('feed'), panel = document.getElementById('panel'), body = document.getElementById('panel-body');
  const inFeed = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && !!feed?.contains(e); };
  const mid = el => { const r = R(el); if (!r) return 'gone'; const e = document.elementFromPoint(r.l + r.w / 2, r.t + r.h / 2); return e && el.contains(e) ? 'self' : name(e); };
  // (the drawer's content shows from under its head row — and under the band the drawer lays under a notice, where the
  //  content scrolls beneath it — down to the tabs: a control is judged on the part of it that shows there)
  const headB = R(panel?.querySelector('.panel-head'))?.b ?? 0, bandPx = panel?.classList.contains('dpl-band') ? parseFloat(panel.style.getPropertyValue('--dpl-band')) || 0 : 0;
  const top0 = Math.max(headB + bandPx, R(panel)?.t ?? 0), foot0 = Math.min(innerHeight, R(document.getElementById('tabs'))?.t ?? innerHeight, R(panel)?.b ?? innerHeight);
  const covered = [];
  let seen = 0;
  for (const b of body ? body.querySelectorAll('button, a[href], summary, input, select, [role="button"]') : []) {
    const r = R(b); if (!r || !shown(b) || r.w < 2 || r.h < 2) continue;
    const t = Math.max(r.t, top0), bt = Math.min(r.b, foot0);
    if (bt - t < 8) continue;
    seen++;
    const y = (t + bt) / 2, pts = [r.l + r.w / 2, r.l + 6, r.r - 6];
    if (pts.some(x => inFeed(x, y))) covered.push(`${b.dataset.act ?? b.tagName.toLowerCase()}${b.dataset.item ? '/' + b.dataset.item : ''} ${Math.round(r.t)}–${Math.round(r.b)}`);
  }
  const toast = [...(feed?.children ?? [])].find(e => shown(e) && !e.classList.contains('leaving'));
  const card = document.getElementById('demo-goal'), hdr = card?.querySelector('header'), race = card?.querySelector('.dg-race');
  const cardHit = el => { const r = R(el); if (!r) return 'none'; const y = r.t + r.h / 2, out = []; for (const x of [r.l + 8, r.l + r.w / 2]) { const e = document.elementFromPoint(x, y); out.push(e && card.contains(e) ? 'self' : name(e)); } return out.join('/'); };
  const tabs = R(document.getElementById('tabs'));
  return {
    covered, seen, toast: R(toast), kind: toast ? String(toast.className) : '', xHit: toast?.querySelector('.toast-x') ? mid(toast.querySelector('.toast-x')) : 'gone',
    headHit: toast?.querySelector('.toast-kind') ? mid(toast.querySelector('.toast-kind')) : 'gone', pxHit: mid(panel?.querySelector('[data-act="drawer-close"]')),
    hdrHit: cardHit(hdr), raceHit: race && shown(race) ? cardHit(race) : 'none', feed: R(feed), tabs, drawer: panel?.dataset.drawer, panel: R(panel), body: R(body),
    band: panel?.classList.contains('dpl-band') ? panel.style.getPropertyValue('--dpl-band') : '', sh: feed?.scrollHeight ?? 0, ch: feed?.clientHeight ?? 0,
    words: `${feed?.textContent ?? ''}`, scroll: panel?.scrollTop ?? 0,
  };
}
const fmt = b => (b ? `${Math.round(b.t)}–${Math.round(b.b)}` : '-');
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
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
  const [w, h] = v.split('x').map(Number), tag = `${lang} ${v}`, side = w > h;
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
  const shot = async nm => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/lp66-${lang}-${v}-${nm}.png` }).catch(() => {}); };
  const pickKind = () => page.evaluate(() => document.getElementById('frontier-map')?.dataset.pick ?? null);
  await page.goto(`${o}${pre}frontier/?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  if (side && await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; })) { await page.locator('#demo-upright [data-du="go"]').tap(); await sleep(600); }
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
  for (let i = 0; i < 8 && await page.evaluate(() => !!document.querySelector('#feed .toast-x')); i++) { await page.evaluate(() => document.querySelector('#feed .toast-x')?.click()); await sleep(250); }
  await page.locator('#tabs [data-tab="holding"]').tap();
  await sleep(1200);
  const D = await page.evaluate(look);
  if (!check(D.drawer === 'open' && D.panel && D.panel.t > h * 0.25 && D.panel.t < h * 0.75, `[${tag}] the Village drawer is half open (top ${Math.round(D.panel?.t)} of ${h}, ${D.seen} controls in view)`)) { await context.close(); continue; }
  await page.evaluate(([text, lang]) => {
    const m = globalThis.__wyllsDemo.modules['fstate.mjs'], FS = m.FS;
    const n = { id: `dg:lp66-${Date.now()}`, kind: 'goal', bell: 12, text, words: { [lang]: text }, demoGoal: 'castle', lead: true, at: Date.now() };
    FS.feed = [n, ...(FS.feed ?? [])]; m.invalidate?.('panel');
  }, [WARN[lang], lang]);
  const up = await page.waitForFunction(() => { const t = [...document.querySelectorAll('#feed > *')].find(e => e.getClientRects().length && !e.classList.contains('leaving')); return !!t && t.classList.contains('toast-goal'); }, null, { timeout: 10_000 }).then(() => true, () => false);
  // (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a): "notices show as 1-line toast auto-hiding after ~4s (kept in
  //  bell)" — on a phone during play the notice comes as ONE line; a tap shows its whole card, which stays: the rules
  //  below are the whole card's, as before — phone-line.mjs)
  const P0 = await wholeCard(page);
  await sleep(1500);
  if (!check(up, `[${tag}] the page drew the warning`)) { await shot('missing'); await context.close(); continue; }
  check(...lineSays(P0, tag));
  // B1 over 5 s at the drawer's own scroll
  const S = [];
  for (let k = 0; k < 5; k++) { S.push(await page.evaluate(look)); await sleep(1000); }
  const L = S[0];
  const cov = [...new Set(S.flatMap(s => s.covered))];
  check(!cov.length && S.every(s => s.toast), `[${tag}] B1 notice ${fmt(L.feed)} (band ${L.band || 'none'}): no control of the drawer under it over 5 s (${L.seen} in view${cov.length ? '; COVERED: ' + cov.slice(0, 4).join(', ') : ''})`);
  await shot('up');
  // B1 again with each Build button of the drawer at the drawer's foot (the j1 / j2 case: a Build row under the notice)
  const nb = await page.evaluate(() => document.querySelectorAll('#panel-body [data-act="build"]').length);
  const covB = [];
  for (let i = 0; i < nb; i++) {
    await page.evaluate(k => document.querySelectorAll('#panel-body [data-act="build"]')[k]?.scrollIntoView({ block: 'end' }), i);
    await sleep(250);
    const s = await page.evaluate(look);
    covB.push(...s.covered.filter(c => c.startsWith('build')));
    if (i === 0) await shot('build-foot');
  }
  check(nb > 0 && !covB.length, `[${tag}] B1 each of the drawer's ${nb} Build buttons at the drawer's foot: none under the notice${covB.length ? ' — COVERED: ' + [...new Set(covB)].slice(0, 4).join(', ') : ''}`);
  const B = await page.evaluate(look);
  check(B.xHit === 'self' && B.headHit === 'self' && B.pxHit === 'self' && !/^(?!self)/.test(B.hdrHit.split('/')[0]) && B.hdrHit.split('/').every(x => x === 'self') && (B.raceHit === 'none' || B.raceHit.split('/').every(x => x === 'self')) && B.feed.b <= B.tabs.t + 0.5,
    `[${tag}] B2 notice × ${B.xHit}, head ${B.headHit}, drawer × ${B.pxHit}; card header ${B.hdrHit}, race ${B.raceHit}; notice ${fmt(B.feed)} above the tabs ${Math.round(B.tabs.t)}`);
  if (B.sh > B.ch + 1) {
    await page.evaluate(() => { document.getElementById('feed').scrollTop = 0; });
    const at = await page.evaluate(() => { const r = document.getElementById('feed').getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 200), y: r.top + r.height / 2 }; });
    const how = await dragAt(context, page, at.x, at.y, B.feed.h * 0.6, () => document.getElementById('feed').scrollTop);
    check(how !== 'none', `[${tag}] B2 cut (${B.sh} px of ${B.ch} shown): real input scrolls it inside (by ${how})`);
    await page.evaluate(() => { document.getElementById('feed').scrollTop = 0; }); await sleep(300);
  } else check(true, `[${tag}] B2 not cut (${B.sh} px, all shown)`);
  // B3 a real tap on the first enabled Build
  const go = page.locator('#panel-body [data-act="build"]:not([disabled])').first();
  let t1 = 'none enabled';
  if (await go.count()) {
    await go.evaluate(e => e.scrollIntoView({ block: 'end' })); await sleep(400);
    t1 = 'ok';
    try { await go.tap({ timeout: 3000 }); } catch (e) { t1 = `FAILED: ${String(e.message).split('\n')[0]}`; }
    for (let i = 0; i < 20 && (await pickKind()) !== 'build'; i++) await sleep(150);
  }
  const held = () => page.evaluate(() => !!document.getElementById('feed')?.hasAttribute('data-dpl-hold'));
  const short = await page.evaluate(() => innerHeight <= 500);
  // (fix-ci-demo-flakes-1222: the lens (data-pick="build") is set a frame before the page's next layout pass holds the
  //  notices — 22–24 ms here, also with the page slowed 6x — and the three reads below were three round trips: on a loaded
  //  runner the notice was read in that frame ("shown") and the hold after it ("held"), main #858 attempt 1. So: the hold
  //  is waited for as the release is after Escape below (≤ 3 s; upright, where nothing is held, a wrong hold is given 1 s
  //  to come), and the notice and the hold are then read in ONE pass of the page. What is checked is unchanged.)
  if ((await pickKind()) === 'build') { if (short) { for (let i = 0; i < 20 && !(await held()); i++) await sleep(150); } else await sleep(1000); }
  const [A3, h3, k3] = await page.evaluate(f => { const A = (0, eval)(f)(); return [A, !!document.getElementById('feed')?.hasAttribute('data-dpl-hold'), document.getElementById('frontier-map')?.dataset.pick ?? null]; }, `(${look})`);
  if (short) check(t1 === 'ok' && k3 === 'build' && h3 && !A3.toast, `[${tag}] B3 a real tap on Build (${t1}) opens the lens (${k3}); short screen: the notices held (${h3 ? 'held' : 'not held'}, notice ${A3.toast ? 'shown' : 'hidden'})`);
  else check(t1 === 'ok' && k3 === 'build' && !h3 && !!A3.toast, `[${tag}] B3 a real tap on Build (${t1}) opens the lens (${k3}); the notice still up (${A3.toast ? 'yes' : 'no'}, ${h3 ? 'held' : 'not held'})`);
  await shot('lens');
  if ((await pickKind()) === 'build') { await page.keyboard.press('Escape'); await sleep(700); }
  if (short) {
    for (let i = 0; i < 20 && await held(); i++) await sleep(150);
    const E3 = await page.evaluate(look), h3e = await held(), k3e = await pickKind();
    check(k3e !== 'build' && !h3e && !!E3.toast, `[${tag}] B3 after Escape the lens is closed (${k3e ?? 'none'}) and the notice is back (${h3e ? 'held' : 'not held'}, notice ${E3.toast ? 'shown' : 'hidden'})`);
  }
  // B4 the notice's ×
  if ((await page.evaluate(() => document.getElementById('panel')?.dataset.drawer)) !== 'open') { await page.locator('#tabs [data-tab="holding"]').tap(); await sleep(1200); }
  let t2 = 'ok';
  try { await page.locator('#feed > *:not(.leaving) .toast-x').first().tap({ timeout: 3000 }); } catch (e) { t2 = `FAILED: ${String(e.message).split('\n')[0]}`; }
  await sleep(1600);
  const A4 = await page.evaluate(look);
  check(t2 === 'ok' && !A4.toast && !A4.band, `[${tag}] B4 a real tap on the notice's × dismisses it (${t2}); the drawer's band gone (${A4.band || 'none'})`);
  const bad = S.map(s => s.words).join(' ').match(/\bseasons?\b|\bAI\b|シーズン/g);
  const signs = await page.evaluate(() => globalThis.__lp66Signs ?? 0);
  check(!bad && !offsite.length && !problems.length && signs === 0, `[${tag}] no "season"/"AI" in the notices, no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures)`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
