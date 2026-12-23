#!/usr/bin/env node
// fix-loop48 (loop-play48 BREAK-1): on a phone held sideways (667x375, after "Continue sideways anyway") the goal card's race
// line — the one line #429 keeps on screen with the card folded — lay under the resting sheet on every turn (the card stood
// at the upright phone's 150 px, the sheet begins at 170 px). Now the card stands in the map's strip under the top row.
//
// fix-432b (verify-pr432 HOLD): those rules were for every phone held sideways, but 844x390, 852x393, 896x414 (today's
// iPhones) have the WIDE layout — no sheet, the left column: the card went to (58, 56) over "Start over", and its race line
// was not on screen there before or after (cut off above the left column). Now the sheet's place is for 759 px and
// narrower only, and with the wide layout the card stands right of the left column, under the top row.
//
//   node race-side-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--view 667x375,844x390,852x393,896x414,375x667,390x844,1440x900] [--lang en,ja]
//
// NEEDS A CLASSIC-MODE BUILD (fix-race-side-check-classic-hint-1223): this is a check of the CLASSIC demo's goal card, so
// --dir must hold a build made with `--default-mode classic`, as CI's walletless-demo job makes dist-pages (ci.yml):
//   node build.mjs --out dist-pages --default-mode classic        (CI adds --base / --live-url / --site-url)
// A build without that switch plays the WAR at the bare address (solo-war-p6); the war has no race line at the start
// and every view failed — 112 FAIL lines, none naming the cause. Now the check asks the first page which mode it
// started in (`__wyllsDemo.mode`) and, in the war, stops at once: exit 2 with that build line, nothing measured
// (race-side-mode.mjs). Exit 1 stays "a check failed"; a classic build runs exactly as before.
//
// Each view × language, a fresh context: joined by the in-page world's KEYLESS test join (testPlay.join: the start button
// is never pressed, no session key, nothing signed), 12 turns, the drawer closed (the resting sheet), then:
//   R1  the race line is there, and the element at its centre (and at its left and right ends) is the race line itself:
//       nothing lies over it (before: `.sheet-handle` at 667x375)
//   R2  it ends above the resting sheet / the hand bar on a phone, and inside the window
//   R3  every size: the folded card covers no control of the page — every visible button, link, [role=button] and the
//       sheet's handle, the Travelers / Relations buttons too (fix-432b: it covered "Start over" at 844x390); the map's own
//       markers (castles, camps, travelers) are map, not controls
//   R4  sideways, sheet layout (≤ 759 px): a race line of three lines (written into the card) shows two (fix-432b: the
//       header one row, the line clamped; the lift — goalhud.mjs fit → phonelayout.mjs sideLift — never above the top
//       row's controls) and ends above the sheet, the card under the top bar and over no control.
//       sideways, wide layout (fix-432b): the card stands right of the left column under the top row; a long race line
//       stays on screen and the card still covers no control
//   R7  sideways, sheet layout (recs-lp48): a TWO-line race line (the longest prefix of R4's line that wraps to two
//       lines in this browser's fonts) is whole — not cut — and leaves the card at its sideways place, not lifted
//   R5  the card folded and opened again (Show / Fold): the line still on screen
//   R10 (phone-play, owner r0ze 2026-12-11 03:26, Q-PP-1 (a): "Keep rival line in sight as ONE clipped line ending in "…";
//       tap shows it whole" — on phones, 759 px and narrower, over the older shape of Q-LP46-1 (a) there) under the
//       one-row play strip (the folded card after Join, src/phoneplay.mjs) a long race line is ONE line, clipped, on screen
//       with nothing over it; a REAL tap on it shows it whole, a second tap clips it again. On those views R4 and R7 say
//       the same of their lines (one clipped line, the card at its place, not lifted) and R9's council lines may be that
//       one clipped line; with the card OPEN, on the wide layout and on a PC the old rules stand unchanged.
//   R6  sideways, wide layout (fix-432b): with the notices shown (they stand at the top right there), nothing lies over
//       the race line or the card's Show button. (fix-landscape-notice, verify-pr432b gap 2: THREE notices, long enough
//       to pass the screen's foot — they were lifted back over the card; now the column ends above the foot, 8 px, and
//       above the tabs where they share its columns; it scrolls inside)
//   R8  sideways, sheet layout (fix-landscape-notice, D-verify-pr432-2): with the notices shown, nothing lies over the
//       race line or the card's Show button (they lay over both in 127/200 samples: the notice now lies over the resting
//       sheet's top, under the card), and a REAL tap on Show reaches it
// Always: no request off the site, no non-GET, no page / console / HTTP error, no signature. Muted (scripts/browser/muted.mjs).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { TEXT, raceLine, raceModel } from './src/goalhud.mjs';
import { modeProblem } from './race-side-mode.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '667x375,844x390,852x393,896x414,375x667,390x844,1440x900' }, lang: { type: 'string', default: 'en,ja' },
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
// any signature but the page's load-time preflight self-test is counted (the test join signs nothing)
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return;
  const sign = S.sign; globalThis.__raceSigns = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__raceSigns++; return sign.apply(this, a); };
}

// the race line's geometry and what stands on it (screen px)
function look() {
  const R = e => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const card = document.getElementById('demo-goal'), race = card?.querySelector('.dg-race'), rr = R(race);
  const at = (x, y) => { const e = document.elementFromPoint(x, y); return e ? (race.contains(e) ? 'race' : `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''}`) : 'none'; };
  // (fix-432b: every control, not five kinds; the map's own markers are map)
  const ctl = [...document.querySelectorAll('button, a[href], [role="button"], .sheet-handle')].filter(e => shown(e) && !card.contains(e) && !e.closest('#map-clip,#demo-castles,#demo-camps,#demo-travelers'))
    .map(e => ({ what: String(e.className).split(' ')[0] + ':' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 16), ...R(e) })).filter(b => b.w > 0 && b.h > 0);
  const fold = card?.querySelector('[data-dg="fold"]'), fr = R(fold);
  const panel = document.getElementById('panel'), hand = document.querySelector('.hand');
  const feet = [panel && panel.dataset.drawer !== 'open' && shown(panel) ? R(panel)?.t : null, shown(hand) ? R(hand)?.t : null].filter(x => x > 120);
  const cs = race ? getComputedStyle(race) : null;
  return { pad: cs ? parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) : 0, lh: cs ? parseFloat(cs.lineHeight) || 15 : 15, cut: race ? race.scrollHeight > race.clientHeight + 1 : false, cutX: race ? race.scrollWidth > race.clientWidth + 1 : false, strip: !!card?.classList.contains('dg-play-fold'), text: race?.textContent ?? '', race: rr, card: R(card), folded: card?.classList.contains('folded'), cls: card?.className ?? '',
    hits: rr ? [at(rr.l + rr.w / 2, rr.t + rr.h / 2), at(rr.l + 6, rr.t + rr.h / 2), at(rr.r - 6, rr.t + rr.h / 2)] : [], ctl,
    foldHit: fr ? (e => (e && fold.contains(e)) ? 'fold' : e ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') : 'none')(document.elementFromPoint(fr.l + fr.w / 2, fr.t + fr.h / 2)) : 'none',
    wide: matchMedia('(min-width: 760px)').matches, notices: document.getElementById('feed')?.childElementCount ?? 0, feed: R(document.getElementById('feed')), foot: feet.length ? Math.min(...feet) : innerHeight, vh: innerHeight, tabs: R(document.getElementById('tabs')), top: R(document.getElementById('topbar'))?.b ?? 0 };
}
/**
 * (fix-lp62, R9) The council race lines with the castle rival's counter-votes, as the page writes them for the joined
 * nation 1 (Borealis; its castle rival Dunmar): goalhud.mjs raceLine over hand-made council records — `counter` against
 * the player (its own half), then against Aster (a rival's half before the player's); `counter` false: the same records
 * without it (main's words). The longest council words: a council 12 turns away, "in 12 turns".
 */
function councilLines(lang, counter = true) {
  const rec = (counter, leaning, streak = null) => ({ turn: 111, posted: 43, player: 1, leader: 3, need: 0, castles: [], progress: [], paths: ['diplomacy'], result: null,
    diplomacy: { rules: { needStreak: 2, needVotes: 3, sessionEvery: 30, firstSession: 50, maxSpend: 2, favourPerVote: 20 }, start: 43, nextSession: 123, streak, leaning, sessions: [{ bell: 93 }], favour: [0, 0, 0, 40, 0, 0], counter } });
  setLang(lang);
  try {
    return [rec(counter ? { by: 3, against: 1, k: 2 } : null, { 0: 1, 2: 1, 4: 1, 5: 0, 3: 0 }, { nation: 1, count: 1 }), rec(counter ? { by: 3, against: 0, k: 2 } : null, { 1: 0, 2: 0, 4: 0, 5: 1, 3: 1 })].map(g => raceLine(raceModel(g), TEXT[lang]));
  } finally { setLang('en'); }
}
const meets = (a, b, e = 1) => !!a && !!b && a.l < b.r - e && b.l < a.r - e && a.t < b.b - e && b.t < a.b - e;

const browser = await chromium.launch(muted({ headless: true }));
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
  const [w, h] = v.split('x').map(Number), touch = w < 1000, side = touch && w > h, wideSide = side && w >= 760, tag = `${lang} ${v}`;
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  // (the host's audio device, not the page: a machine with no output device logs this from the music bed's AudioContext)
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const world = fn => page.evaluate(async f => { const x = await globalThis.__wyllsDemo.world(); return (0, eval)(f)(x); }, String(fn));
  const turns = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(80); } };
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/race-side-${lang}-${v}-${name}.png` }).catch(() => {}); };
  await page.goto(`${o}${pre}?lang=${lang}`);
  // (fix-race-side-check-classic-hint-1223: a war-mode build — no `--default-mode classic` — has no race line at the start.
  //  Asked of every page before anything is measured; the page's own handle, ≤ 30 s as the wait below. No handle: on as before)
  const bad = modeProblem(await page.waitForFunction(() => globalThis.__wyllsDemo?.mode, null, { timeout: 30_000 }).then(m => m.jsonValue(), () => null), { dir: opt.dir });
  if (bad) { await browser.close(); console.error(`\n${bad.join('\n')}\n`); process.exit(2); }
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  if (side) {
    const up = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
    check(up, `[${tag}] sideways: the page first asks to turn the phone upright`);
    // (fix-r6-flake: a set-up tap, not a check. With 8 browsers at once the tap hung in "performing tap action" for its whole
    //  30 s in 5 of 40 local runs and took the rest of the run with it; ≤ 3 taps of 10 s, a new one only while the notice
    //  still stands)
    for (let k = 0; up && k < 3; k++) {
      try { await page.locator('#demo-upright [data-du="go"]').tap({ timeout: 10_000 }); break; } catch (e) {
        const still = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
        if (!still) break;
        if (k === 2) throw e;
      }
    }
    if (up) await sleep(600);
  }
  const j = await world(x => x.testPlay.join(1));
  check(j?.ok === true, `[${tag}] joined nation 1 by the world's keyless test join`);
  await turns(12);
  await sleep(1500);
  // (fix-r6-flake: the drawer closed and STAYING closed — on a loaded machine the page's join opened it after the old three
  //  quick closes, 2 of 96 wide-view runs at 8 in parallel: its panel then lay over the card and R1/R3/R4/R5/R6 failed
  //  together. Closed for three looks in a row, ≤ 12 looks; the same before the measurements below)
  const drawerShut = async () => { for (let i = 0, calm = 0; i < 12 && calm < 3; i++) { if (await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open')) { calm = 0; await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); } else calm++; await sleep(400); } };
  await drawerShut();
  await page.evaluate(() => document.querySelector('.hand [data-act="hand-close"]')?.click());
  await page.evaluate(() => { const f = document.getElementById('feed'); if (f) f.style.display = 'none'; });   // (a notice may lie over the card by design: placeNotices)
  await sleep(1600);
  await drawerShut();
  let L = await page.evaluate(look);
  check(/^(Race: |Closest rival: |You: |競争：|いちばん近いライバル：|あなた：)/.test(L.text), `[${tag}] R1 the race line is there: "${L.text}" (card ${L.folded ? 'folded' : 'open'})`);
  check(L.hits.length === 3 && L.hits.every(x => x === 'race'), `[${tag}] R1 nothing lies over the race line (centre, left, right: ${L.hits.join(', ')})`);
  check(!!L.race && L.race.b <= Math.min(L.foot, L.vh) + 0.5 && L.race.t >= L.top - 0.5, `[${tag}] R2 it ends above the sheet / window (line ${Math.round(L.race?.t)}–${Math.round(L.race?.b)}, foot ${Math.round(L.foot)}, top bar ${Math.round(L.top)})`);
  await shot('folded');
  {
    // (sideways: 1 px. Upright and PC 4 px: on an upright phone the card's top, 150, meets the map-view button's foot, 154,
    //  as it did before #432 — an edge of a 44 px button, the page's upright layout, not this check's subject)
    const hit = L.ctl.filter(c => meets(c, L.card, side ? 1 : 4));
    check(!hit.length, `[${tag}] R3 the card covers no control (${L.ctl.length} checked${hit.length ? `; over: ${hit.map(c => c.what).join(', ')}` : ''})`);
  }
  const long = lang === 'ja' ? '競争：フィヨルダル（旗の城 3/3 を保持）勝利まで約17ターン · あなた：未踏の印 47/65（約18ターン）· 競争：フィヨルダル（旗の城 3/3 を保持）勝利まで約17ターン · あなた：未踏の印 47/65（約18ターン）'
    : 'Race: Fjordal (holds 3/3 flag castles) — about 17 turns to win · You: unexplored marker 47/65, about 18 turns · Race: Fjordal (holds 3/3 flag castles) — about 17 turns to win · You: unexplored marker 47/65, about 18 turns';
  const linesOf = x => (x?.race ? Math.round((x.race.h - x.pad) / x.lh) : 0);
  if (L.strip) {
    // R10 (Q-PP-1 (a), r0ze 2026-12-11 03:26): the play strip's race line is ONE clipped line; a tap shows it whole
    // (the long line is written back into each new drawing of the card while this runs, as for R4)
    await page.evaluate(t => {
      const put = () => { const r = document.querySelector('#demo-goal .dg-race'); if (r && r.textContent !== t) r.textContent = t; };
      globalThis.__raceOne = new MutationObserver(put); globalThis.__raceOne.observe(document.getElementById('demo-goal'), { childList: true, subtree: true, characterData: true }); put();
    }, long);
    const seen = async ok => { let x = null; for (let k = 0; k < 8; k++) { await sleep(400); x = await page.evaluate(look); if (x.text === long && ok(x)) break; } return x; };
    const one = x => linesOf(x) === 1 && (x.cut || x.cutX), whole = x => linesOf(x) >= 2 && !x.cutX;
    const A = await seen(one);
    const tap = async x => { if (x?.race) await page.touchscreen.tap(Math.round(x.race.l + 30), Math.round(x.race.t + x.race.h / 2)); };
    await tap(A); const W = await seen(whole);
    await tap(W); const B = await seen(one);
    await page.evaluate(() => { globalThis.__raceOne?.disconnect(); document.body.classList.remove('dpl-race-full', 'dpl-full-race'); });
    check(!!A && one(A) && A.hits.every(x => x === 'race') && A.race.b <= Math.min(A.foot, A.vh) + 0.5 && Math.round(A.card.t) === Math.round(L.card.t),
      `[${tag}] R10 (Q-PP-1 (a)) under the play strip a long race line is ONE clipped line (${linesOf(A)} line, ${Math.round(A?.race?.h)} px, clipped ${!!(A?.cut || A?.cutX)}), on screen ${Math.round(A?.race?.t)}–${Math.round(A?.race?.b)} above the foot ${Math.round(A?.foot)}, nothing over it (${A?.hits.join(', ')}), the card at its place (top ${Math.round(A?.card?.t)})`);
    check(!!W && whole(W) && !!B && one(B), `[${tag}] R10 a real tap on the line shows it whole (${linesOf(W)} lines, clipped ${!!W?.cutX}); a second tap clips it again (${linesOf(B)} line)`);
    await sleep(600);
  }
  if (side) {
    // R6 / R8 the notices shown again (they stand at the top right on the wide layout): under the card, not over it
    // (two notices as the page's feed writes them — the feed of a test join may be empty at this moment)
    //  the page's feed draws itself anew and drops them: an observer puts them back while this is measured. The page marks
    //  such strangers .leaving — no opacity, no pointer — so this measures where the notices' column stands, not a tap)
    await page.evaluate(l => {
      const f = document.getElementById('feed'); if (!f) return; f.style.display = '';
      // (fix-landscape-notice: three, the third long — verify-pr432b gap 2 had three up at 844x390, feed 64–451)
      const T = l === 'ja' ? ['ボレアリスが野営地を取りました。', 'エンバーが進軍しています。', 'フィヨルダルが旗の城を 3/3 保持しています。このターンの終わりに旗の城で勝ちます。あなたの軍はまだ間に合います。'] : ['Borealis took a camp.', 'Ember marches.', 'Fjordal holds 3/3 flag castles and wins by flag castles at the end of this turn. Your hosts can still reach one.'];
      const put = () => { if (f.querySelectorAll('.toast[data-rsc]').length >= 3) return; for (const t of T) { const d = document.createElement('div'); d.className = 'toast toast-war'; d.dataset.rsc = ''; d.setAttribute('role', 'status'); d.innerHTML = `<span class="toast-icon"></span><span class="toast-text"><span class="toast-kind">${l === 'ja' ? '戦い' : 'Battle'}</span>${t}</span><button type="button" class="toast-x" aria-label="${l === 'ja' ? '閉じる' : 'Close'}">×</button>`; f.appendChild(d); } };
      globalThis.__raceFeed = new MutationObserver(put); globalThis.__raceFeed.observe(f, { childList: true }); put();
    }, lang);
    await sleep(1600);
    const N = await page.evaluate(look);
    check(N.notices >= 3 && N.hits.every(x => x === 'race') && N.foldHit === 'fold' && !meets(N.feed, N.card) && (!wideSide || (N.feed.b <= N.vh - 8 + 0.5 && !(N.tabs && N.tabs.l < N.feed.r && N.tabs.r > N.feed.l && N.feed.b > N.tabs.t + 0.5))),
      `[${tag}] ${wideSide ? 'R6' : 'R8'} ${N.notices} notice(s) shown: nothing over the race line (${N.hits.join(', ')}) or the Show button (${N.foldHit}); notices ${N.notices ? `${Math.round(N.feed.t)}–${Math.round(N.feed.b)}` : 'none'}, card ${Math.round(N.card.t)}–${Math.round(N.card.b)}, window ${N.vh}`);
    await shot('notices');
    if (wideSide) {
      // R6 a column cut at the foot scrolls inside (no notice is out of reach)
      // (fix-r6-flake: the cap is the page's own layout pass — waited for, ≤ 3 s, so a late pass cannot read as "not cut")
      const col = () => page.evaluate(() => { const f = document.getElementById('feed'); return { sh: f.scrollHeight, ch: f.clientHeight, ov: getComputedStyle(f).overflowY }; });
      let sc = await col();
      for (let k = 0; k < 15 && !(sc.sh > sc.ch + 1 && sc.ov === 'auto'); k++) { await sleep(200); sc = await col(); }
      let moved = null, tries = 0, why = '';
      if (sc.sh > sc.ch + 1) {
        // (a real wheel over one of the column's notices: the browser scrolls it — its notices take pointers, the column itself not)
        // (verify-pr446: the page's feed redraw marks these written notices .leaving + inert, which take no pointer — the
        //  wheel then went through to the map, 0 px, in 4 of 18 runs. They take pointers again here, as the page's own do)
        // (fix-r6-flake, CI run 47297555096 "en 852x393 … moved it 0 px": that redraw, every ~2 s, also REMOVES these written
        //  notices 170 ms later and the observer writes new ones at the end; removed one by one from above a scrolled column,
        //  the browser's scroll anchoring takes the column back up with them — 86 → 16 → 0 px, measured — so the old read of
        //  scrollTop 500 ms after the wheel saw 0 when a redraw fell in between. The page's own notices are keyed and kept by
        //  a redraw. So: the furthest the column scrolled after the wheel (its own scroll events), the wheel aimed at a point
        //  the browser hit-tests to one of these notices, and a new wheel ONLY when a redraw fell into a try (≤ 3 tries))
        for (; tries < 3 && !(moved > 0); tries++) {
          const at = await page.evaluate(() => {
            const f = document.getElementById('feed'); f.scrollTop = 0;
            // (and kept still for the try: a node already .leaving is one the page's syncStack passes over — never removed by a
            //  later redraw — so these are marked so, shown and taking pointers as a kept notice of the page's own is)
            for (const d of f.querySelectorAll('.toast[data-rsc]')) { Object.defineProperty(d, 'inert', { configurable: true, get: () => false, set: () => {} }); d.removeAttribute('inert'); d.classList.add('leaving'); d.style.pointerEvents = 'auto'; d.style.opacity = '1'; d.style.transform = 'none'; }
            const w = globalThis.__raceWheel = { max: 0, redraws: 0 };
            f.onscroll = () => { w.max = Math.max(w.max, f.scrollTop); };
            w.obs = new MutationObserver(m => { w.redraws += m.length; }); w.obs.observe(f, { childList: true });
            const c = f.getBoundingClientRect();
            for (const d of f.querySelectorAll('.toast[data-rsc]')) {
              const r = d.getBoundingClientRect(), t = Math.max(r.top, c.top), b = Math.min(r.bottom, c.bottom);
              if (b - t < 8) continue;
              const x = r.left + r.width / 2, y = (t + b) / 2, e = document.elementFromPoint(x, y);
              if (e && d.contains(e)) return { x, y };
            }
            return null;
          });
          if (!at) { why = 'no notice of the column takes the pointer'; await sleep(300); continue; }
          await page.mouse.move(at.x, at.y); await page.mouse.wheel(0, 120);
          let w = null;
          for (let k = 0; k < 10 && !(w?.max > 0); k++) { await sleep(150); w = await page.evaluate(() => ({ max: globalThis.__raceWheel.max, redraws: globalThis.__raceWheel.redraws })); }
          await page.evaluate(() => { const f = document.getElementById('feed'); globalThis.__raceWheel.obs.disconnect(); f.onscroll = null; });
          moved = w.max; why = `${w.redraws} feed change(s) in the try`;
          if (!(moved > 0) && !w.redraws) break;   // nothing redrew under it: the wheel did not scroll the column — a real FAIL
        }
        await page.evaluate(() => { document.getElementById('feed').scrollTop = 0; });
      }
      check(sc.sh <= sc.ch + 1 || (sc.ov === 'auto' && moved > 0), `[${tag}] R6 the notices' column, ${sc.sh} px of ${sc.ch} shown, scrolls inside when cut (overflow-y ${sc.ov}; a wheel moved it ${moved ?? '-'} px${tries > 1 || !(moved > 0) ? `; ${tries} wheel(s), last: ${why}` : ''})`);
    }
    if (!wideSide) {
      // R8 a real tap on Show with the notices up (verify-pr432b: it timed out with two join notices up), and back. (With
      //  the notices written here it passes on main's layout too — the page's feed redraws under them; the visibility half
      //  above is what fails there. fix-landscape-notice's sampled probe taps with the page's own join notices up.)
      let tapped = 'ok';
      for (const k of [0, 1]) { try { await page.locator('#demo-goal [data-dg="fold"]').tap({ timeout: 3000 }); } catch (e) { tapped = `FAILED (${k ? 'Fold' : 'Show'}): ${String(e.message).split('\n')[0]}`; break; } await sleep(900); }
      check(tapped === 'ok', `[${tag}] R8 a real tap on Show, then Fold, with the notices up: ${tapped}`);
    }
    await page.evaluate(() => { globalThis.__raceFeed?.disconnect(); const f = document.getElementById('feed'); if (f) { for (const d of f.querySelectorAll('.toast[data-rsc]')) d.remove(); f.style.display = 'none'; } });
    await sleep(400);
  }
  if (side) {
    // R4 a three-line race line: lifted, still above the sheet, under the top bar
    // (fix-432b: the card is drawn anew at a turn, 2–3 times in 6 s here; an observer writes the long line back into each
    //  new drawing while it is measured — written once, it was often gone before a poll measured it: R4 read NaN)
    await page.evaluate(t => {
      const put = () => { const r = document.querySelector('#demo-goal .dg-race'); if (r && r.textContent !== t) r.textContent = t; };
      globalThis.__raceLong = new MutationObserver(put); globalThis.__raceLong.observe(document.getElementById('demo-goal'), { childList: true, subtree: true, characterData: true }); put();
    }, long);
    let lifted = null;
    for (let k = 0; k < 6 && !lifted; k++) {
      await sleep(1000);
      const x = await page.evaluate(look);
      if (x.text === long && k >= 1) lifted = x;
    }
    await page.evaluate(() => globalThis.__raceLong?.disconnect());
    if (!wideSide && lifted?.strip) {
      // (Q-PP-1 (a), r0ze 2026-12-11 03:26: under the play strip the three-line line is ONE clipped line — nothing to lift)
      const hit = lifted.ctl.filter(c => meets(c, lifted.card));
      check(linesOf(lifted) === 1 && (lifted.cut || lifted.cutX) && lifted.race.b <= lifted.foot + 0.5 && Math.round(lifted.card.t) === 98 && lifted.hits.every(x => x === 'race') && !hit.length,
        `[${tag}] R4 (Q-PP-1 (a)) a three-line race line is ONE clipped line under the play strip and ends above the sheet, the card at its sideways place over no control (card top ${Math.round(lifted.card.t)}, line ${Math.round(lifted.race.t)}–${Math.round(lifted.race.b)}, ${linesOf(lifted)} line, foot ${Math.round(lifted.foot)}${hit.length ? `; over: ${hit.map(c => c.what).join(', ')}` : ''})`);
    } else if (!wideSide) {
      const hit = lifted ? lifted.ctl.filter(c => meets(c, lifted.card)) : [];
      check(!!lifted && lifted.race.h > 20 && lifted.race.h <= 40 && lifted.race.b <= lifted.foot + 0.5 && lifted.card.t >= lifted.top - 0.5 && lifted.hits.every(x => x === 'race') && !hit.length,
        `[${tag}] R4 a three-line race line shows two lines and ends above the sheet, the card over no control (card top ${Math.round(lifted?.card.t)}, line ${Math.round(lifted?.race.t)}–${Math.round(lifted?.race.b)}, foot ${Math.round(lifted?.foot)}${hit.length ? `; over: ${hit.map(c => c.what).join(', ')}` : ''})`);
    } else {
      const hit = lifted ? lifted.ctl.filter(c => meets(c, lifted.card, 3)) : [];
      check(!!lifted && L.wide && L.card.l > 200 && L.card.t >= 98 && lifted.race.b <= lifted.vh && lifted.hits.every(x => x === 'race') && !hit.length,
        `[${tag}] R4 wide layout: the card right of the left column under the top row (${Math.round(L.card.l)},${Math.round(L.card.t)}); a long race line on screen (${Math.round(lifted?.race.t)}–${Math.round(lifted?.race.b)}), nothing over it, no control covered${hit.length ? ` (over: ${hit.map(c => c.what).join(', ')})` : ''}`);
    }
    if (!wideSide) {
      // R7 (recs-lp48) a TWO-line race line: whole (not cut by the clamp), the card at its sideways place, over no control
      // (Q-PP-1 (a): under the play strip one line is all the clamp shows — the two-line prefix is taken by length there,
      //  about half of R4's line, and it must be ONE clipped line, the card at its place)
      const strip7 = await page.evaluate(() => !!document.getElementById('demo-goal')?.classList.contains('dg-play-fold'));
      const two = strip7 ? long.slice(0, Math.ceil(long.length * 0.48)) : await page.evaluate(t => {
        const r = document.querySelector('#demo-goal .dg-race'); if (!r) return '';
        const keep = r.textContent; let best = '';
        for (let n = 1; n <= t.length; n++) { r.textContent = t.slice(0, n); if (r.scrollHeight <= r.clientHeight + 1) best = t.slice(0, n); else break; }
        r.textContent = keep; return best;
      }, long);
      await page.evaluate(t => {
        const put = () => { const r = document.querySelector('#demo-goal .dg-race'); if (r && r.textContent !== t) r.textContent = t; };
        globalThis.__raceTwo = new MutationObserver(put); globalThis.__raceTwo.observe(document.getElementById('demo-goal'), { childList: true, subtree: true, characterData: true }); put();
      }, two);
      let T2 = null;
      for (let k = 0; k < 6 && !T2; k++) { await sleep(1000); const x = await page.evaluate(look); if (x.text === two && k >= 1) T2 = x; }
      await page.evaluate(() => globalThis.__raceTwo?.disconnect());
      const n2 = T2?.race ? Math.round((T2.race.h - T2.pad) / T2.lh) : 0, hit2 = T2 ? T2.ctl.filter(c => meets(c, T2.card)) : [];
      // (ONE line whatever its length: clipped where it does not fit — 667 px wide —, whole where it does — 720 / 740 px)
      if (T2?.strip) check(n2 === 1 && Math.round(T2.card.t) === Math.round(L.card.t) && T2.race.b <= T2.foot + 0.5 && !hit2.length && T2.hits.every(x => x === 'race'),
        `[${tag}] R7 (Q-PP-1 (a)) a race line of two lines' length is ONE line under the play strip (${T2.cut || T2.cutX ? 'clipped, ending in "…"' : 'it fits whole'}) and not lifted (${two.length} of ${long.length} chars, ${n2} line, card top ${Math.round(T2.card.t)}, line ${Math.round(T2.race.t)}–${Math.round(T2.race.b)}, foot ${Math.round(T2.foot)}${hit2.length ? `; over: ${hit2.map(c => c.what).join(', ')}` : ''})`);
      else check(!!T2 && n2 === 2 && !T2.cut && Math.round(T2.card.t) === Math.round(L.card.t) && T2.race.b <= T2.foot + 0.5 && !hit2.length && T2.hits.every(x => x === 'race'),
        `[${tag}] R7 a two-line race line is whole and not lifted (${two.length} of ${long.length} chars, ${n2} lines, card top ${Math.round(T2?.card.t)}, line ${Math.round(T2?.race.t)}–${Math.round(T2?.race.b)}, foot ${Math.round(T2?.foot)}${hit2.length ? `; over: ${hit2.map(c => c.what).join(', ')}` : ''})`);
      await shot('two');
    }
    await shot('long');
  }
  // R9 (fix-lp62, owner Q-LP62-1 (b)) the council line with the castle rival's counter-votes — the page's own words
  //  (goalhud.mjs raceLine over a council record whose `counter` names the line's nation): your half alone, and a rival's
  //  half with it before yours — each measured with main's words (no counter) first, then with the clause. The clause
  //  line: nothing over it, above the sheet / window, under the top row, the card over no control the old words' card
  //  does not cover (fix-lp62 measured: at 390x844 a race line of 2+ lines meets the layers button with main's words
  //  too), and whole — or, sideways in the sheet layout, R4's rule for a line past two lines (two shown, clamped; JA
  //  rival + you, Q-FLP62-1 for r0ze), printed as a note.
  const putLine = async (text, key) => {
    await page.evaluate(([t, k]) => {
      const put = () => { const r = document.querySelector('#demo-goal .dg-race'); if (r && r.textContent !== t) r.textContent = t; };
      globalThis[k] = new MutationObserver(put); globalThis[k].observe(document.getElementById('demo-goal'), { childList: true, subtree: true, characterData: true }); put();
    }, [text, key]);
    let D = null;
    for (let k = 0; k < 6 && !D; k++) { await sleep(1000); const x = await page.evaluate(look); if (x.text === text && k >= 1) D = x; }
    await page.evaluate(k => globalThis[k]?.disconnect(), key);
    return D;
  };
  const lines = councilLines(lang), olds = councilLines(lang, false);
  for (const [i, text] of lines.entries()) {
    const O = await putLine(olds[i], '__raceDipOld'), D = await putLine(text, '__raceDip');
    const n = D?.race ? Math.round((D.race.h - D.pad) / D.lh) : 0, e = wideSide ? 3 : 1;
    const was = new Set((O ? O.ctl.filter(c => meets(c, O.card, e)) : []).map(c => c.what)), hit = D ? D.ctl.filter(c => meets(c, D.card, e) && !was.has(c.what)) : [];
    const clamp = side && !wideSide && !!D?.cut && n === 2;
    // (Q-PP-1 (a), r0ze 2026-12-11 03:26: under the play strip the council line too is ONE clipped line; a tap shows it whole — R10)
    const one = !!D?.strip && n === 1;
    check(!!O && !!D && text !== olds[i] && (!D.cut || clamp || one) && D.hits.every(x => x === 'race') && D.race.b <= Math.min(D.foot, D.vh) + 0.5 && D.race.t >= D.top - 0.5 && !hit.length,
      `[${tag}] R9 council line ${i + 1} with the rival's counter-votes: ${one && (D.cut || D.cutX) ? 'ONE clipped line under the play strip (Q-PP-1 (a); a tap shows it whole)' : D?.cut ? (clamp ? 'two lines shown, clamped (R4; Q-FLP62-1)' : 'CUT') : `whole, ${n} line${n === 1 ? '' : 's'}`} (main's words: ${O?.cut ? 'clamped' : 'whole'}), nothing over it (${D?.hits.join(', ')}), line ${Math.round(D?.race?.t)}–${Math.round(D?.race?.b)}, foot ${Math.round(D?.foot)}${was.size ? `; main's words meet too: ${[...was].join(', ')}` : ''}${hit.length ? `; NEW over: ${hit.map(c => c.what).join(', ')}` : ''} — "${text}"`);
    if (clamp) console.log(`note [${tag}] R9 council line ${i + 1}: sideways sheet layout clamps it to two lines (main's words ${O?.cut ? 'clamped too' : 'whole'}) — Q-FLP62-1`);
    await shot(`council-${i + 1}`);
  }
  // R5 Show / Fold
  for (const step of ['toggled', 'back']) {
    await page.evaluate(() => document.querySelector('#demo-goal [data-dg="fold"]')?.click());
    await sleep(1600);
    L = await page.evaluate(look);
    check(L.hits.length === 3 && L.hits.every(x => x === 'race') && L.race.b <= Math.min(L.foot, L.vh) + 0.5, `[${tag}] R5 card ${L.folded ? 'folded' : 'open'} (${step}): the race line on screen, nothing over it (${L.hits.join(', ')})`);
    await shot(step);
  }
  if (side && !wideSide) check(Math.round(L.card.t) === 98, `[${tag}] R4 the card is back at its sideways place once the line is short again (top ${Math.round(L.card.t)})`);
  const signs = await page.evaluate(() => globalThis.__raceSigns ?? 0);
  check(!offsite.length && !problems.length && signs === 0, `[${tag}] no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures)`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
