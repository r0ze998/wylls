#!/usr/bin/env node
// fix-lp88: loop-play88's LP88-7 / LP88-8 in the walletless demo. Headless Chromium (MUTED: muted() adds --mute-audio, and
// the game's own sound is off by its stored settings before the page loads) on the REAL Pages host name, dist/ routed in
// the browser (as fix-lp87-check.mjs: no socket, no port; every other request refused and counted). One page at a time.
//
//   node fix-lp88-check.mjs [--dir dist] [--view 1000x800,1024x768,1280x800,1440x900,390x844,667x375] [--lang en,ja] [--shots DIR] [--log FILE] [--measure]
//
// The play is real: Train 300 Spearmen and Muster them (the world's own orders), the turns stepped on (`live.advance`),
// then the march from the page itself — Hosts → the host's march card → the nearest camp → "Seal and depart".
//   M1 (LP88-7)  whenever a milestone card stands (#mile-banner: "Your first host stands", "The first march") on a wide
//                window, it never touches the goal card (#demo-goal) — its header and Fold least of all. Every frame.
//                On a phone (< 760 px) the milestone stands at the sheet's head: measured and reported only.
//   R1 (LP88-8)  after the game's result (handed to the goal record at a turn change: won / lost by turns) and "Keep
//                looking": no Summary notice ("Turn N in brief") comes, and the turn's own card has no "This turn · Turn N"
//                heading, while the dial stands at the result's turn. The march sealed before the result arrives after it.
//   P            no page error; no request off the host
// `--measure`: count and print only (the build before the fix), exit 0.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1000x800,1024x768,1280x800,1440x900,390x844,667x375' }, shots: { type: 'string' }, log: { type: 'string' },
  measure: { type: 'boolean', default: false },
} });
const say = (...a) => { console.log(...a); if (opt.log) try { appendFileSync(opt.log, a.join(' ') + '\n'); } catch { /* the log is extra */ } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : opt.measure ? 'MEAS' : 'FAIL'} ${what}`); if (!ok && !opt.measure) fails.push(what); };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
// the game's own sound off before any of its code runs (effects sound, music, the bell)
const SILENT = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };

// in the page: a sampler on every animation frame
const SAMPLE = () => {
  const S = globalThis.__lp88 = { frames: 0, mile: 0, mileGoal: 0, touch: 0, touchHead: 0, titles: [], last: null, worst: null, ended: null, sums: [], heads: [], strips: 0, stripRows: [], dial: [] };
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
  const box = e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
  const hit = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.5 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.5;
  const add = (list, t) => { if (t && !list.includes(t)) list.push(t); };
  const tick = () => {
    S.frames++;
    const mile = document.getElementById('mile-banner'), goal = document.getElementById('demo-goal');
    if (vis(mile)) {
      S.mile++;
      add(S.titles, mile.querySelector('.mile-title')?.textContent?.trim());
      const m = box(mile), gv = vis(goal), head = gv ? goal.querySelector(':scope > header') : null, fold = head ? [...head.querySelectorAll('button')].pop() : null;
      const now = { title: mile.querySelector('.mile-title')?.textContent?.trim() ?? '', mile: m, goal: gv ? box(goal) : null, head: head ? box(head) : null, fold: fold ? box(fold) : null, foldText: fold?.textContent?.trim() ?? null };
      S.last = now;
      if (gv) { S.mileGoal++; if (hit(m, now.goal)) { S.touch++; S.worst ??= now; } if (now.head && hit(m, now.head)) S.touchHead++; }
    }
    const FS = globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS;
    if (FS?.demoEnded?.state && !document.getElementById('demo-result')) {
      S.ended = FS.demoEnded;
      for (const t of document.querySelectorAll('#feed .toast.toast-summary')) if (vis(t)) add(S.sums, t.querySelector('.toast-text')?.textContent?.replace(/\s+/g, ' ').trim());
      for (const t of document.querySelectorAll('#feed .toast.turn-strip')) if (vis(t)) {
        S.strips++;
        add(S.heads, t.querySelector('.toast-kind')?.textContent?.replace(/\s+/g, ' ').trim());
        for (const r of t.querySelectorAll('.turn-text')) add(S.stripRows, r.textContent.replace(/\s+/g, ' ').trim().slice(0, 70));
      }
      add(S.dial, document.getElementById('bell-pill')?.textContent?.replace(/\s+/g, ' ').trim());
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const browser = await chromium.launch(muted({ headless: true }));
const views = opt.view.split(','), langs = opt.lang.split(',');
for (const [vi, view] of views.entries()) for (const [li, lang] of langs.entries()) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, wide = vw >= 760;
  const want = (vi + li) % 2 ? 'won' : 'lost';
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG} (result: ${want})`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(SILENT);
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const world = (fn, arg) => page.evaluate(async ([src, a]) => { const live = await globalThis.__wyllsDemo.world(); const r = await new Function('live', 'a', `return (${src})(live, a)`)(live, a); return r && typeof r === 'object' ? { ok: !!r.ok, code: r.code ?? null } : null; }, [fn.toString(), arg]);
  const S = () => page.evaluate(() => JSON.parse(JSON.stringify(globalThis.__lp88)));
  const press = async (sel, timeout = 8_000) => { const l = page.locator(sel).first(), t0 = Date.now(); for (;;) { try { await l.waitFor({ state: 'attached', timeout: 1_000 }); await l.evaluate(el => el.scrollIntoView({ block: 'center' })); await l.click({ timeout: 1_500 }); return true; } catch { if (Date.now() - t0 > timeout) return false; await sleep(150); } } };
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').first().evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    for (let i = 0; i < 60 && !(await page.evaluate(() => !!globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.plots?.village)); i++) await sleep(250);
    const muteOk = await page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false);
    check(muteOk, `${TAG}: game sound off (effects muted, music off) + --mute-audio`);
    await sleep(1500);
    const closeDrawer = async () => { for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) { await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600); } };
    await closeDrawer();
    if (phone) { await page.locator('[data-act="hand-close"]').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(500); }
    const village = await page.evaluate(() => { const v = globalThis.__wyllsDemo.modules['fstate.mjs'].FS.plots.village; return { p: v.p, q: v.q, tile: v.tile }; });
    await page.evaluate(SAMPLE);
    // ---------------------------------------------------------------- the first host, then the first march
    let trained = false;
    for (let k = 0; k < 8 && !trained; k++) { const r = await world(live => live.order('Train', { unit: 0, n: 300 }, null)); trained = !!r?.ok; if (!trained) { await world(live => live.advance()); await sleep(700); } }
    check(trained, `${TAG}: Train 300 ordered`);
    for (let k = 0; k < 3; k++) { await world(live => live.advance()); await sleep(900); }
    let mustered = false;
    for (let k = 0; k < 8 && !mustered; k++) { const r = await world((live, T) => live.order('Muster', { unit: 0, troops: 300, tile: T.tile }, { p: T.p, q: T.q }), village); mustered = !!r?.ok; if (!mustered) { await world(live => live.advance()); await sleep(900); } }
    check(mustered, `${TAG}: Muster 300 ordered`);
    const seen = new Set();
    const mileWatch = async (ms, name) => { for (let t = 0; t < ms; t += 150) { const s = await S(); const title = s.last?.title; if (s.mile > 8 && title && !seen.has(title) && await page.evaluate(() => { const e = document.getElementById('mile-banner'); return !!e && !e.hidden && getComputedStyle(e).visibility !== 'hidden'; })) { seen.add(title); await sleep(600); await shot(`m1-${name}-${seen.size}`); say(`  ${TAG} milestone "${title}": card ${JSON.stringify(s.last.mile)}, goal card ${JSON.stringify(s.last.goal)}, its header ${JSON.stringify(s.last.head)}, ${s.last.foldText ?? '-'} ${JSON.stringify(s.last.fold)}`); } await sleep(150); } };
    for (let k = 0; k < 3; k++) { await world(live => live.advance()); await mileWatch(2600, 'milestone'); }
    await page.evaluate(() => document.querySelector('[data-act="mile-close"]')?.click());
    await sleep(300);
    // the march, from the page: Hosts → the host's march card → the nearest camp → Seal and depart
    let marched = false;
    if (await press('#tabs [data-tab="hosts"]')) {
      if (await press('[data-act="compose"]:not([disabled])', 10_000)) {
        await page.locator('#mc-title').waitFor({ timeout: 8_000 }).catch(() => {});
        if (await press('[data-act="dest-quick"]')) marched = await press('[data-act="march-send"]:not([disabled])', 25_000);
      }
    }
    check(marched, `${TAG}: the march sealed from the page (Hosts → march card → nearest camp → Seal and depart)`);
    await mileWatch(3500, 'milestone');
    await closeDrawer();
    if (phone) { await page.locator('[data-act="hand-close"]').first().click({ timeout: 1_500 }).catch(() => {}); }
    await mileWatch(2500, 'milestone');
    const A = await S();
    say(`  ${TAG} milestone frames ${A.mile} (titles: ${A.titles.join(' | ') || 'none'}); with the goal card up ${A.mileGoal}; touching the goal card ${A.touch}, its header ${A.touchHead}${A.worst ? `; first: ${JSON.stringify(A.worst)}` : ''}`);
    check(A.mile > 0 && A.titles.length > 0, `${TAG} M1: a milestone card stood (${A.titles.join(' | ') || 'none'})`);
    if (wide) check(A.touch === 0 && A.touchHead === 0, `${TAG} M1 (LP88-7): the milestone card never touched the goal card (${A.touch} of ${A.mileGoal} frames; header ${A.touchHead})`);
    else say(`  note ${TAG}: a phone — the milestone stands at the sheet's head (frontier.css), touching the goal card in ${A.touch} of ${A.mileGoal} frames`);
    await page.evaluate(() => document.querySelector('[data-act="mile-close"]')?.click());
    // ---------------------------------------------------------------- the result, then the turns after it
    const turnA = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.turn ?? null);
    const pending = page.evaluate(async ([a, state]) => {
      const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
      for (let i = 0; i < 1500; i++) { if ((goal()?.turn ?? a) !== a) break; await new Promise(r => setTimeout(r, 20)); }
      const at = goal()?.turn;
      live.goal = () => { const g = goal(); if (!g) return g; return { ...g, result: { state, bell: at, nations: [state === 'won' ? g.player : (g.player + 1) % 6] } }; };
      return at;
    }, [turnA, want]);
    await sleep(100);
    await world(live => live.advance());
    const at = await pending;
    for (let i = 0; i < 40 && !(await page.evaluate(() => !!document.getElementById('demo-result'))); i++) await sleep(150);
    await sleep(700);
    await shot(`r1-result-${want}`);
    const looked = await press('#demo-result [data-dr="look"]', 6_000);
    check(looked && Number.isInteger(at), `${TAG} R1: the result (${want}) came at turn ${at}; "Keep looking" pressed`);
    await sleep(500);
    await closeDrawer();
    let shotAfter = false;
    for (let k = 0; k < 9; k++) {
      await world(live => live.advance());
      for (let t = 0; t < 2400; t += 200) { const s = await S(); if (!shotAfter && (s.strips > 5 || s.sums.length)) { shotAfter = true; await sleep(300); await shot(`r1-after-${want}-notices`); } await sleep(200); }
    }
    await shot(`r1-after-${want}-end`);
    const B = await S();
    const fed = await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, end = FS.demoEnded?.bell ?? 1e9; return { end: FS.demoEnded ?? null, later: (FS.feed ?? []).filter(x => Number(x.bell) > end).map(x => `${x.kind}@${x.bell}`), sums: (FS.feed ?? []).filter(x => x.kind === 'summary' && Number(x.bell) > end).map(x => x.id)}; });
    say(`  ${TAG} after the result ${JSON.stringify(fed.end)}: dial ${JSON.stringify(B.dial)}; feed lines of later turns ${JSON.stringify(fed.later.slice(0, 12))}; summaries in the list ${JSON.stringify(fed.sums)}`);
    say(`  ${TAG} notices seen: Summary ${JSON.stringify(B.sums)}; the turn's card in ${B.strips} frames, headings ${JSON.stringify(B.heads)}, rows ${JSON.stringify(B.stripRows.slice(0, 4))}`);
    // (the frame of the result's own toll can still carry the turn before; never a later one)
    const dialTurns = B.dial.map(d => Number(/\d[\d,]*/.exec(d)?.[0]?.replace(/,/g, '')));
    check(fed.end?.state === want && dialTurns.length >= 1 && dialTurns.at(-1) === at && dialTurns.every(n => n <= at), `${TAG} R1: the dial stands at the result's turn ${at} (${JSON.stringify(B.dial)})`);
    check(fed.later.length > 0, `${TAG} R1: the world went on — feed lines of later turns came (${fed.later.length})`);
    // (a Summary told before the result may still stand for its time: only one that sums up the result's turn or a later one counts)
    const lateSums = B.sums.filter(t => (t.match(/\d[\d,]*/g) ?? []).some(n => Number(n.replace(/,/g, '')) >= at));
    check(lateSums.length === 0 && fed.sums.length === 0, `${TAG} R1 (LP88-8): no Summary notice of turn ${at} or later after the result (${JSON.stringify(lateSums)}; in the list ${JSON.stringify(fed.sums)}; older ones still standing ${B.sums.length - lateSums.length})`);
    check(B.heads.length === 0, `${TAG} R1 (LP88-8): the turn's card has no "This turn · Turn N" heading after the result (${JSON.stringify(B.heads)}; card seen in ${B.strips} frames)`);
  } catch (e) { check(false, `${TAG}: ${e.message.split('\n')[0]}`); }
  check(!problems.length, `${TAG} P: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
check(!offsite.length, `P no request off the host (${offsite.slice(0, 3).join(' ') || 'none'})`);
await browser.close();
say(`\n${opt.measure ? 'MEASURED' : fails.length ? `FAIL ${fails.length}` : 'PASS'}`);
process.exit(fails.length ? 1 : 0);
