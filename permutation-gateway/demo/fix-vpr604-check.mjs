#!/usr/bin/env node
// fix-vpr604 — the two follow-ups to #604 (owner 2026-12-08 21:01, Q-VPR604-1 (a) / Q-VPR604-2 (a)), in the browser:
// headless Chromium on the REAL Pages host name, dist/ routed in the browser (no socket; every other request refused and
// counted; only GET), real clicks / taps. MUTED twice: --mute-audio (scripts/browser/muted.mjs) AND the game's own sound
// off before the page loads (ps-ffx:v1 muted, wylls-bgm:v1 off, wylls-bell:v1 off).
//
//   node fix-vpr604-check.mjs [--dir dist] [--runs en-1366x768-click-1,...] [--shots DIR]
//
//   S2 (wide screens, Q-VPR604-2 ★a) the bar's Build: the fan where there is room (1440 x 900, as #604), else the card
//      above the bar — kept right of the "While you wait" panel / goal card and left of the drawer, inside the window,
//      every building card inside it; with the drawer open and closed. Phones: the card as before (no override).
//   S1 (Q-VPR604-1 ★a) before the result a toll writes "A new turn" and asks for the chime; once the game has its result
//      (the goal record wrapped as fix-lp75-check does) the next tolls write no banner, ask for no chime and no tick, the
//      dial does not swing — and the world's turn still grows.
// Always: no request off the host, no non-GET, no page error.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  runs: { type: 'string', default: 'en-1440x900-click-1,ja-1440x900-click-1,en-1366x768-click-1,ja-1366x768-click-1,en-1280x720-click-1,ja-1280x720-click-1,en-390x844-tap-1,ja-390x844-tap-1,en-667x375-tap-1,ja-667x375-tap-1' }, shots: { type: 'string' },
} });
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let oks = 0;
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
const browser = await chromium.launch(muted({ headless: true }));
// the game's own sound off before any of its scripts run (r0ze 2026-12-08 20:12: 「ゲーム開くならミュートでね」)
const SOUND_OFF = () => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage */ }
  // every sound the page ASKS for is counted (it is muted: nothing is heard), with the time; banners into #bell-toll and the dial's swing too
  globalThis.__vpr = { sounds: [], banners: [], swings: [] };
  const wrap = () => {
    const a = globalThis.__fxAudio;
    if (!a || a.__vprWrapped) return !!a;
    const play = a.play.bind(a);
    a.play = (n, o) => { globalThis.__vpr.sounds.push([n, performance.now()]); return play(n, o); };
    a.__vprWrapped = true;
    return true;
  };
  const t = setInterval(() => { if (wrap()) clearInterval(t); }, 50);
  const watch = () => {
    const toll = document.getElementById('bell-toll'), pill = document.getElementById('bell-pill');
    if (!toll || !pill) return setTimeout(watch, 200);
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.textContent ?? '').trim()) globalThis.__vpr.banners.push([n.textContent.replace(/\s+/g, ' ').trim(), performance.now()]); }).observe(toll, { childList: true, subtree: true });
    new MutationObserver(() => { if (pill.classList.contains('toll')) globalThis.__vpr.swings.push(performance.now()); }).observe(pill, { attributes: true, attributeFilter: ['class'] });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
};

for (const run of opt.runs.split(',')) {
  const [lang, view, input, nation = '1'] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 760;
  const TAG = run;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  await ctx.addInitScript(SOUND_OFF);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    const b = await loc.boundingBox();
    if (!b) throw new Error('no box');
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (input === 'tap') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  };
  const pop = () => page.evaluate(() => { const p = document.getElementById('hand-pop'); return { hidden: !p || p.hidden, pop: p?.dataset.pop ?? '', mode: p?.dataset.mode ?? '', span: !!p?.hasAttribute('data-span') }; });
  const turnNow = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.turn ?? null);
  // the card / fan against the HUD pieces it must not cover
  const layout = () => page.evaluate(() => {
    const box = r => ({ l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) });
    const shown = e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
    const pieces = [['goal card', '#demo-goal'], ['wait panel', '#rail .waitp'], ['to-do', '#rail .todo-list'], ['plate', '#rail .plate'], ['drawer', '#panel[data-drawer="open"]'], ['top bar', '#topbar'], ['dial', '#bell-pill'], ['bar', '#hand'], ['map buttons', '.map-tools'], ['minimap', '.minimap']]
      .flatMap(([n, s]) => [...document.querySelectorAll(s)].filter(shown).map(e => [n, box(e.getBoundingClientRect())]));
    const p = document.getElementById('hand-pop');
    const hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
    const card = p?.dataset.mode === 'card' ? box(p.getBoundingClientRect()) : null;
    const toks = [...document.querySelectorAll('#hand-pop .fan-tok')].map(e => box(e.getBoundingClientRect()));
    const cols = new Set(toks.map(t => t.t)).size;
    const items = card ? [['card', card]] : toks.map((t, i) => [`card ${i + 1}`, t]);
    return { card, toks: toks.length, rows: cols, cardScroll: p ? p.scrollHeight - p.clientHeight : 0,
      tokInside: !card || toks.every(t => t.l >= card.l - 1 && t.r <= card.r + 1),
      // (the map's buttons / minimap: reported apart — a strip too narrow beside them, 1280 x 720 with the drawer open, lets the card cover them as main does)
      hits: items.flatMap(([n, b]) => pieces.filter(([pn, pb]) => !['bar', 'map buttons', 'minimap'].includes(pn) && hit(b, pb)).map(([pn]) => `${n} × ${pn}`)),
      soft: items.flatMap(([n, b]) => pieces.filter(([pn, pb]) => ['map buttons', 'minimap'].includes(pn) && hit(b, pb)).map(([pn]) => `${n} × ${pn}`)),
      inside: items.every(([, b]) => b.l >= 0 && b.t >= 0 && b.r <= innerWidth && b.b <= innerHeight),
      pieces: Object.fromEntries(pieces.map(([n, b]) => [n, b])) };
  });
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(Number(nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    const muteState = await page.evaluate(() => ({ fx: globalThis.__fxAudio?.muted ?? null, bgm: JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? 'null')?.on ?? null }));
    check(muteState.fx === true && muteState.bgm === false, `${TAG}: the game's own sound is off (effects muted ${muteState.fx}, music on ${muteState.bgm})`);

    // ------------------------------------------------------------ S2 (wide screens: the Build list)
    if (!phone) {
      const openBuild = async () => {
        for (let k = 0; k < 4; k++) {
          if (await page.locator('#hand [data-act="hand-pop"][data-pop="build"]').first().isVisible().catch(() => false)) break;
          await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
          const tab = page.locator('#tabs [data-tab="holding"]').first();
          if (await tab.isVisible().catch(() => false)) await press(tab); else await page.evaluate(() => document.querySelector('[data-tab="holding"]')?.click());
          await sleep(1200);
        }
        await press(page.locator('#hand [data-act="hand-pop"][data-pop="build"]').first());
        await sleep(1600);
      };
      for (const drawer of ['open', 'closed']) {
        const now = await page.evaluate(() => document.getElementById('panel')?.dataset.drawer ?? '');
        if (drawer === 'closed' && now === 'open') { const x = page.locator('#panel [data-act="drawer-close"]').first(); if (await x.isVisible().catch(() => false)) await press(x); await sleep(900); }
        if (drawer === 'open' && now !== 'open') { say(`  note: drawer not open at start (${now}) — the open case is skipped`); continue; }
        const p0 = await pop();
        if (p0.hidden || p0.pop !== 'build') await openBuild();
        else { await page.evaluate(() => globalThis.dispatchEvent(new Event('resize'))); await sleep(900); }
        const p1 = await pop(), L1 = await layout();
        check(p1.pop === 'build' && !p1.hidden, `${TAG} S2 drawer ${drawer}: the Build ${p1.mode} is open (${JSON.stringify(p1)})`);
        if (p1.mode === 'fan') check(L1.toks >= 7 && L1.hits.length === 0 && L1.inside, `${TAG} S2 drawer ${drawer}: fan — ${L1.toks} cards, none over the HUD (${L1.hits.join('; ') || 'none'})`);
        else {
          check(L1.toks >= 7 && L1.hits.length === 0 && L1.inside && L1.tokInside, `${TAG} S2 drawer ${drawer}: card ${JSON.stringify(L1.card)} (${L1.toks} building cards in ${L1.rows} row(s), scroll ${L1.cardScroll} px) over nothing of the HUD (${L1.hits.join('; ') || 'none'}), inside the window`);
          if (vw >= 1400) say(`  note: card mode on a 1440 window (no room for the arc at this camera)`);
        }
        say(`  note: over the map's buttons / minimap: ${L1.soft.join('; ') || 'none'}`);
        say(`  note: pieces ${JSON.stringify(L1.pieces)}`);
        await shot(`s2-build-drawer-${drawer}`);
      }
      await page.keyboard.press('Escape'); await sleep(300); await page.keyboard.press('Escape'); await sleep(600);
    } else {
      // phones: the bar's Build gives the card edge to edge as before, without the wide-screen override
      const b = page.locator('#hand [data-act="hand-pop"][data-pop="build"]').first();
      if (await b.isVisible().catch(() => false)) {
        await press(b); await sleep(1200);
        const p1 = await pop();
        check(p1.mode === 'card' && !p1.span, `${TAG} S2: phone — the Build card as before, no wide-screen span (${JSON.stringify(p1)})`);
        await shot('s2-build-phone');
        const x = page.locator('#hand-pop [data-act="hand-pop"][data-pop=""], #hand-pop .pop-x').first();
        if (await x.isVisible().catch(() => false)) await press(x); else await page.evaluate(() => document.querySelector('#hand-pop .pop-x')?.click());
        await sleep(600);
      } else say('  note: phone — the bar\'s Build is not on screen (sheet layout)');
      check(await page.evaluate(() => !document.getElementById('hand-pop')?.hasAttribute('data-span')), `${TAG} S2: phone — no wide-screen span on the hand card`);
    }

    // ------------------------------------------------------------ S1 (the toll after the result)
    const t0 = await page.evaluate(() => performance.now()), turnA = await turnNow();
    let turnB = turnA;
    for (let i = 0; i < 60 && turnB === turnA; i++) { await sleep(250); turnB = await turnNow(); }
    await sleep(2500);
    const before = await page.evaluate(t => ({ banners: __vpr.banners.filter(b => b[1] > t).map(b => b[0]), bells: __vpr.sounds.filter(s => s[1] > t && s[0] === 'bell').length, swings: __vpr.swings.filter(s => s > t).length }), t0);
    check(turnB > turnA && before.banners.length > 0 && before.bells > 0, `${TAG} S1: before the result a toll (turn ${turnA} → ${turnB}) writes the banner ("${before.banners.slice(-1)[0] ?? ''}") and asks for the chime (${before.bells}×; muted), dial swings ${before.swings}`);
    const wrapped = await page.evaluate(async () => {
      const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
      live.goal = () => { const g = goal(); if (!g) return g; globalThis.__vprBell ??= g.turn; return { ...g, result: { state: 'lost', bell: globalThis.__vprBell, nations: [(g.player + 1) % 6] } }; };
      return (await globalThis.__wyllsDemo.world()).goal()?.result?.state ?? null;
    });
    let end = null;
    for (let i = 0; i < 60 && !end; i++) { await sleep(250); end = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.demoEnded ?? null); }
    check(!!end && wrapped === 'lost', `${TAG} S1: the result is in (FS.demoEnded ${JSON.stringify(end)})`);
    await sleep(1500);
    await shot('s1-result');
    // past the result screen: Keep looking (the world goes on underneath)
    const keep = page.locator('[data-dr="look"]').first();
    const kept = await keep.isVisible().catch(() => false);
    if (kept) { await press(keep); await sleep(800); }
    check(kept && !(await keep.isVisible().catch(() => false)), `${TAG} S1: "Keep looking" pressed — the map is in view under the next tolls`);
    const t1 = await page.evaluate(() => performance.now()), turnC = await turnNow();
    await sleep(27_000);
    const turnD = await turnNow();
    const after = await page.evaluate(t => ({ banners: __vpr.banners.filter(b => b[1] > t).map(b => b[0]), sounds: __vpr.sounds.filter(s => s[1] > t).map(s => s[0]), swings: __vpr.swings.filter(s => s > t).length, dial: document.getElementById('bell-chip')?.textContent ?? '' }), t1);
    check(turnD >= turnC + 2, `${TAG} S1: the world keeps turning after the result (turn ${turnC} → ${turnD})`);
    check(after.banners.length === 0, `${TAG} S1: no "A new turn" banner after the result (${after.banners.join(' | ') || 'none'})`);
    check(!after.sounds.includes('bell') && !after.sounds.includes('tick'), `${TAG} S1: no turn chime and no tick asked for after the result (sounds asked: ${after.sounds.join(',') || 'none'})`);
    check(after.swings === 0, `${TAG} S1: the dial does not swing (${after.swings})`);
    say(`  note: dial after the result "${after.dial}"`);
    await shot('s1-after-result');
  } catch (e) { check(false, `${TAG}: ${e.message}`); }
  check(problems.length === 0, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host and no non-GET (${offsite.slice(0, 3).join(' ') || 'none'})`);
say(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) say(`FAIL ${f}`); process.exit(1); }
