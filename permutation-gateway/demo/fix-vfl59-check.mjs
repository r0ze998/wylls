#!/usr/bin/env node
// fix-vfl59 (Q-VFL59-1 = (a), r0ze 2026-12-04 21:13): on an UPRIGHT phone (375x667, 390x844) with the drawer CLOSED and the
// goal card OPEN, stacked warnings (verify-fix-loop59 real play t90–96: 2–3 warnings in one notice, column 228–461 px) were
// lifted over the card's race line (z 22, 50 samples at 2 Hz). The rule of #484 (sideways) and #485 (upright, drawer open)
// now holds here too: the notice column begins under the card, is cut above the plate (the resting sheet) and scrolls inside;
// the race line and Fold are never covered. Notice text and timing unchanged; nothing is held.
//
//   node fix-vfl59-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--view 375x667,390x844] [--lang en,ja] [--entry warn,warn5,turn]
//
// Each view × language × entry, a fresh context: joined by the in-page world's KEYLESS test join (testPlay.join, nothing
// signed), 12 turns, drawer and hand closed, the goal card open (a real tap on Show if folded). The tall notice:
//   warn  the page's own notice list gets one stacked warning of the world goals (kind 'goal', lead — the shape goalhud.mjs
//         alertsNotice writes; three warnings' words), pushed into FS.feed as goalhud.mjs does, drawn by hud/feed.mjs
//   warn5 the same with five warnings (a longer stack: 390x844 has room under the capped card for three)
//   turn  the page's grouped "This turn" card (`?fx=` → `__fx.play('turn')`, three rows, renderTurnStrip)
//   V1  while the notice is up (sampled over 5 s): nothing outside the card lies over the race line (centre, left, right) or Fold, and the
//       notice is shown at once (not held: no data-dpl-hold)
//   V2  the notice begins under the card, its column ends above the plate (#panel's top, the tabs, the hand bar), its head
//       and × are on top; a cut column scrolls inside on real input (touch drag, else a real mouse wheel)
//   V3  a REAL tap on the notice's × dismisses it; the race line uncovered after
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
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, entry: { type: 'string', default: 'warn,warn5,turn' }, view: { type: 'string', default: '375x667,390x844' }, lang: { type: 'string', default: 'en,ja' },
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
  const sign = S.sign; globalThis.__vfl59Signs = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__vfl59Signs++; return sign.apply(this, a); };
}
// three warnings' words in one notice, as verify-fix-loop59's real play showed them at t89–95 (goalhud.mjs alertsNotice)
const WARN = {
  en: 'Warning: a Dunmar host (375 troops) marches on your marker, arriving turn 94. Your troops there: 200. Hosts → march a host, then "March here". '
    + 'Warning: Borealis now holds 2 of the 3 flag castles. One more and Borealis wins. Take one back. '
    + 'Warning: Dunmar planted a claim on the unexplored marker. Held 65 turns, it wins. Take it from them. Your hosts can march again from turn 13.',
  // (warn5: two more — a longer turn's stack, so that even 390x844's room under the capped card is too short)
  en5: ' Warning: a Cinder host (500 troops) marches on your castle, arriving turn 97. Your troops there: 300. Hosts → march a host, then "March here". '
    + 'Warning: Cinder now holds 2 of the 3 flag castles. One more and Cinder wins. Take one back.',
  ja5: '警告：シンダーの軍勢（500 人）があなたの城に向かっています。到着はターン 97。そこにいるあなたの兵：300。軍勢 → 軍勢を進め、「ここへ進軍」。'
    + '警告：シンダーが旗の城 3 つのうち 2 つを持っています。あと 1 つでシンダーの勝ちです。1 つ取り返してください。',
  ja: '警告：ダンマーの軍勢（375 人）があなたの印に向かっています。到着はターン 94。そこにいるあなたの兵：200。軍勢 → 軍勢を進め、「ここへ進軍」。'
    + '警告：ボレアリスが旗の城 3 つのうち 2 つを持っています。あと 1 つでボレアリスの勝ちです。1 つ取り返してください。'
    + '警告：ダンマーが未踏の印に名乗りを上げました。65 ターン持てば勝ちです。奪い返してください。あなたの軍勢はターン 13 からまた進軍できます。',
};

// the race line, Fold, the notice and what stands on each (screen px)
function look() {
  const R = e => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  const name = e => e ? `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''}` : 'none';
  const top = (el, x, y) => { const e = document.elementFromPoint(x, y); return e && el.contains(e) ? 'self' : name(e); };
  const mid = (el, r = R(el)) => r ? top(el, r.l + r.w / 2, r.t + r.h / 2) : 'gone';
  const card = document.getElementById('demo-goal'), race = card?.querySelector('.dg-race'), rr = R(race), fold = card?.querySelector('[data-dg="fold"]');
  // (the race line's own points: 'self', or the card's own box there — the capped open card scrolls inside, and its edge
  //  answers the hit test at the line's right end — 'card'; anything else, a notice above all, covers it)
  const own = (x, y) => { const e = document.elementFromPoint(x, y); return e && race.contains(e) ? 'self' : e && card.contains(e) ? 'card' : name(e); };
  const feed = document.getElementById('feed'), toast = [...(feed?.children ?? [])].find(e => shown(e) && !e.classList.contains('leaving')), panel = document.getElementById('panel');
  const x = toast?.querySelector('.toast-x'), head = toast?.querySelector('.toast-kind');
  const fr = R(feed), feet = [...document.querySelectorAll('#panel, #rail > *, .hand, #tabs')].filter(shown).map(R).filter(b => b && b.h > 0 && b.w > 0 && b.t > 120).map(b => b.t);
  return {
    race: rr, hits: rr ? [own(rr.l + rr.w / 2, rr.t + rr.h / 2), own(rr.l + 6, rr.t + rr.h / 2), own(rr.r - 6, rr.t + rr.h / 2)] : [],
    foldHit: shown(fold) ? mid(fold) : 'none', folded: !!card?.classList.contains('folded'), card: R(card),
    toast: R(toast), kind: toast ? String(toast.className).split(' ').find(c => c.startsWith('toast-') || c === 'turn-strip') : '', xHit: x ? mid(x) : 'gone', headHit: head ? mid(head) : 'gone',
    held: !!feed?.hasAttribute('data-dpl-hold'), feed: fr, drawer: panel?.dataset.drawer, foot: Math.min(innerHeight, ...feet), panelT: R(panel)?.t ?? innerHeight,
    sh: feed?.scrollHeight ?? 0, ch: feed?.clientHeight ?? 0, ov: feed ? getComputedStyle(feed).overflowY : '', mt: feed?.style.marginTop ?? '', z: feed?.style.zIndex ?? '',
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
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) for (const entry of opt.entry.split(',')) {
  const [w, h] = v.split('x').map(Number), tag = `${lang} ${v} ${entry}`;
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
  const shot = async nm => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/vfl59-${lang}-${v}-${entry}-${nm}.png` }).catch(() => {}); };
  await page.goto(`${o}${pre}frontier/?lang=${lang}&fx=`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  const j = await world(x => x.testPlay.join(1));
  check(j?.ok === true, `[${tag}] joined nation 1 by the world's keyless test join`);
  await turns(12);
  await sleep(1500);
  // (pot-pr4 CI fix, 12-14: the first village's welcome — the drawer's 'home' sheet, FS.homeGrant — opens when the page's
  //  poll first sees the joined village: 0.3–1.1 s after the join locally, later on a slow runner. The close below ran
  //  before it there and the welcome then stood open: "drawer closed (open) … card 166–289". Wait for it (≤ 10 s; a world
  //  where it never comes goes on as before), so the close is not raced; what is checked after it is unchanged.)
  await page.waitForFunction(() => document.getElementById('panel')?.dataset.kind === 'home', null, { timeout: 10_000 }).catch(() => {});
  for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(400); }
  await page.evaluate(() => document.querySelector('.hand [data-act="hand-close"]')?.click());
  // earlier notices away (dismissed by the page's own ×), so the tall one is the one shown
  for (let i = 0; i < 8 && await page.evaluate(() => !!document.querySelector('#feed .toast-x')); i++) { await page.evaluate(() => document.querySelector('#feed .toast-x')?.click()); await sleep(250); }
  check(await page.waitForFunction(() => !!globalThis.__fx?.play, null, { timeout: 15_000 }).then(() => true, () => false), `[${tag}] the page's effects test handle is up (?fx=)`);
  if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { await page.locator('#demo-goal [data-dg="fold"]').tap(); await sleep(800); }
  const C = await page.evaluate(look);
  if (!check(C.drawer !== 'open' && !C.folded && C.race && C.card, `[${tag}] drawer closed (${C.drawer}), the goal card open with its race line ${fmt(C.race)} (card ${fmt(C.card)}, plate ${Math.round(C.panelT)})`)) { await context.close(); continue; }
  if (entry === 'turn') {
    await page.evaluate(() => globalThis.__fx.play('turn'));
    await page.waitForFunction(() => !!document.querySelector('#feed .turn-strip'), null, { timeout: 10_000 }).catch(() => {});
    await page.evaluate(() => globalThis.__fx.seek(5));
  } else {
    await page.evaluate(([text, lang]) => {
      const m = globalThis.__wyllsDemo.modules['fstate.mjs'], FS = m.FS, turn = Number(FS.chain?.now?.() ?? 0);
      const n = { id: `dg:vfl59-${Date.now()}`, kind: 'goal', bell: 12, text, words: { [lang]: text }, demoGoal: 'castle', lead: true, at: Date.now() };
      FS.feed = [n, ...(FS.feed ?? [])]; m.invalidate?.('panel'); return turn;
    }, [entry === 'warn5' ? WARN[lang] + WARN[`${lang}5`] : WARN[lang], lang]);
  }
  const up = await page.waitForFunction(k => { const t = [...document.querySelectorAll('#feed > *')].find(e => e.getClientRects().length && !e.classList.contains('leaving')); return !!t && (k === 'turn' ? t.classList.contains('turn-strip') : t.classList.contains('toast-goal')); }, entry, { timeout: 10_000 }).then(() => true, () => false);
  // (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a): "notices show as 1-line toast auto-hiding after ~4s (kept in
  //  bell)" — on a phone during play the notice comes as ONE line; a tap shows its whole card, which stays: the rules
  //  below are the whole card's, as before — phone-line.mjs)
  const P0 = await wholeCard(page);
  await sleep(1500);
  if (!check(up, `[${tag}] the page drew the tall notice (${entry === 'turn' ? 'grouped "This turn" card' : 'stacked world-goal warnings'})`)) { await shot('missing'); await context.close(); continue; }
  check(...lineSays(P0, tag));
  const S = [];
  for (let k = 0; k < 5; k++) { S.push(await page.evaluate(look)); await sleep(1000); }
  const L = S[0];
  const badRace = S.filter(s => !(s.hits.length === 3 && s.hits.every(x => x === 'self' || x === 'card'))), badFold = S.filter(s => s.foldHit !== 'self');
  check(!badRace.length && !badFold.length && S.every(s => !s.held && s.toast), `[${tag}] V1 notice up at once (${Math.round(L.sh)} px, held ${L.held}): nothing over the race line ${fmt(L.race)} (${[...new Set(S.map(s => s.hits.join('/')))].join(' | ')}) or Fold (${[...new Set(S.map(s => s.foldHit))].join(', ')}); notices ${fmt(L.feed)} (margin ${L.mt || '0'}, z ${L.z || '-'})`);
  const bad2 = S.filter(s => s.xHit !== 'self' || s.headHit !== 'self' || (s.card && s.feed.t < s.card.b - 0.5) || s.feed.b > s.foot + 0.5);
  check(!bad2.length, `[${tag}] V2 notices ${fmt(L.feed)} under the card ${fmt(L.card)} and above the plate / foot ${Math.round(L.foot)}; × ${[...new Set(S.map(s => s.xHit))].join(', ')}, head ${[...new Set(S.map(s => s.headHit))].join(', ')}`);
  await shot('up');
  if (L.sh > L.ch + 1) {
    const at = await page.evaluate(() => { const r = document.getElementById('feed').getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 200), y: r.top + r.height / 2 }; });
    const how = await dragAt(context, page, at.x, at.y, L.feed.h * 0.6, () => document.getElementById('feed').scrollTop);
    const st = await page.evaluate(() => document.getElementById('feed').scrollTop);
    const A = await page.evaluate(look);
    check(L.ov === 'auto' && st > 0 && A.hits.every(x => x === 'self' || x === 'card'), `[${tag}] V2 cut (${L.sh} px of ${L.ch} shown): a real ${how === 'wheel' ? 'wheel' : 'drag'} scrolls it inside (${st} px, by ${how}); race line still uncovered (${A.hits.join(', ')})`);
    await shot('scrolled');
    await page.evaluate(() => { document.getElementById('feed').scrollTop = 0; }); await sleep(300);
  } else check(true, `[${tag}] V2 not cut (${L.sh} px, all shown)`);
  let t2 = 'ok';
  try { await page.locator('#feed > *:not(.leaving) .toast-x').first().tap({ timeout: 3000 }); } catch (e) { t2 = `FAILED: ${String(e.message).split('\n')[0]}`; }
  await sleep(900);
  const A = await page.evaluate(look);
  check(t2 === 'ok' && !(A.toast && A.toast.t === L.toast?.t && A.kind === L.kind) && A.hits.every(x => x === 'self' || x === 'card'), `[${tag}] V3 a real tap on the notice's × dismisses it (${t2}); the race line uncovered after (${A.hits.join(', ')})`);
  const signs = await page.evaluate(() => globalThis.__vfl59Signs ?? 0);
  check(!offsite.length && !problems.length && signs === 0, `[${tag}] no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures)`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
