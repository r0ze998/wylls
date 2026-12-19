#!/usr/bin/env node
// fix-bi3 — owner Q-BI3-1 (a) and Q-VPR531-1 (a) (r0ze 2026-12-06 11:55), in the browser: headless Chromium (muted) on the
// REAL Pages host name, dist/ routed in the browser (no socket; every other request refused and counted; only GET). Real
// taps / clicks / keys on the page; the world's test hooks only read results.
//
//   node fix-bi3-check.mjs [--dir dist] [--runs ja-667x375-tap,en-667x360-tap,ja-740x360-tap,en-390x844-tap,ja-1440x900-key] [--shots DIR]
//
//   G1  (Q-BI3-1) the goal card's science start button says "Build a Library (best tile)" / 「書庫を建てる（いちばん良いマスに）」
//   S1  (Q-VPR531-1) a short screen (a phone held sideways): the Village card's Farm Build (a real tap) → the lens; the Village
//       bar's buttons are folded away; over ~6 s of turns EVERY lit tile stands inside the screen with nothing over it (the
//       point is the map's canvas), between the top bar and the chip row; a real tap on a lit tile that is not the best
//       builds there; the Build card comes back and the bar stays folded under it (v1-fix-li LI-2 / LI-3: a card of the bar
//       folds the bar on a short screen); the card's × brings the bar's buttons back
//   S2  (Q-VPR531-1) the same with "Cancel" / 「やめる」 in the chip row: nothing built, the bar's buttons back
//   U1  a phone held upright / a desktop (keyboard): the pick does NOT fold the bar (unchanged)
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
  runs: { type: 'string', default: 'ja-667x375-tap,en-667x375-tap,en-667x360-tap,ja-740x360-tap,en-390x844-tap,ja-1440x900-key' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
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
const LIB = { en: 'Build a Library (best tile)', ja: '書庫を建てる（いちばん良いマスに）' };

for (const run of opt.runs.split(',')) {
  const [lang, view, input, force] = run.split('-');
  // (`-s`: the short-screen steps on another size too — S1's pick and tap, S2's Cancel — without the fold checks)
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, folds = vh <= 500, short = folds || force === 's';
  const TAG = run;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const world = (fn, arg = null) => page.evaluate(async ({ src, arg }) => { const live = await globalThis.__wyllsDemo.world(); return (0, eval)(src)(live, arg); }, { src: fn.toString(), arg });
  const orders = () => world(live => live.orders.map(x => `${x.name}${x.ok ? '' : `!${x.code}`}`));
  const fsPlots = () => page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.plots);
  const pickKind = () => page.evaluate(() => document.getElementById('frontier-map')?.dataset.pick ?? null);
  // the Village bar's buttons (Build / Train / Form / Harvest / Promote): shown, and their height
  const acts = () => page.evaluate(() => { const a = document.querySelector('#hand .hand-acts'); const r = a?.getBoundingClientRect(); return { shown: !!a && !!r && r.height > 0 && a.checkVisibility(), h: r ? Math.round(r.height) : 0, hand: Math.round(document.getElementById('hand')?.getBoundingClientRect().height ?? 0) }; });
  const tileAt = t => page.evaluate(({ p, q, tile }) => {
    const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), c = M['../map.mjs'].project(h.q, h.r), at = globalThis.__wyllsMap.project(c.x, c.y);
    const r = document.getElementById('frontier-map').getBoundingClientRect();
    const x = Math.round(r.left + at.x), y = Math.round(r.top + at.y), inside = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
    const top = inside ? document.elementFromPoint(x, y) : null;
    return { x, y, inside, on: top?.id || (top ? `${top.tagName.toLowerCase()}.${String(top.className).split(' ')[0]}${top.closest('[id]') ? `@${top.closest('[id]').id}` : ''}` : null) };
  }, t);
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    if (input === 'key') { await loc.focus(); await page.keyboard.press('Enter'); return; }
    const b = await loc.boundingBox();
    if (!b) throw new Error('no box');
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (process.env.BI3_DEBUG) say('  press at', Math.round(x), Math.round(y), await page.evaluate(([x, y]) => { const t = document.elementFromPoint(x, y); return `${t?.tagName}#${t?.id}.${String(t?.className).slice(0, 30)} in ${t?.closest('[id]')?.id} "${t?.textContent.slice(0, 60)}"`; }, [x, y]));
    if (input === 'tap') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  };
  const villageCard = async () => {
    for (let i = 0; i < 4; i++) {
      const on = await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' && globalThis.__wyllsDemo.modules['fstate.mjs'].FS.tab === 'holding' && !!document.querySelector('#panel [data-act="build"][data-item="0"]'));
      if (on) break;
      const tab = page.locator('#tabs [data-tab="holding"]').first();
      if (await tab.isVisible().catch(() => false)) await press(tab); else await page.evaluate(() => document.querySelector('[data-tab="holding"]')?.click());
      await sleep(1200);
    }
    await page.evaluate(() => { for (const s of document.querySelectorAll('#panel #hp-build details')) s.open = true; });
    await sleep(300);
  };
  const startFarmPick = async () => {
    // (a turn's notice may stand over the card's Build — and the one of the last build comes a moment later: it is put
    //  away, as a player would, until the Build is what lies under the finger)
    for (let k = 0; k < 4 && (await pickKind()) !== 'build'; k++) {
      await villageCard();
      await page.evaluate(() => { document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()); document.querySelector('#dpl-held button')?.click(); });
      await sleep(400);
      const loc = page.locator('#panel [data-act="build"][data-item="0"]:not([data-best])').first();
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      const free = await loc.evaluate(b => { const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && b.contains(t); }).catch(() => false);
      if (!free) { await sleep(600); continue; }
      await press(loc);
      for (let i = 0; i < 20 && (await pickKind()) !== 'build'; i++) await sleep(150);
    }
    return (await pickKind()) === 'build';
  };
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    for (let i = 0; i < 60 && !(await fsPlots()); i++) await sleep(250);
    await sleep(1500);

    // G1: the goal card's science start button
    let g = null;
    for (let i = 0; i < 20 && !g; i++) { g = await page.evaluate(() => document.querySelector('#demo-goal [data-dg-start-go="science"]')?.textContent.trim() ?? null); if (!g) await sleep(250); }
    check(g === LIB[lang], `${TAG} G1: the goal card's science start says "${g}"`);

    if (short) {
      // S1: the pick folds the bar; every lit tile in sight and on top; a tap on a lit tile that is not the best builds there
      check(await startFarmPick(), `${TAG} S1: Farm → the lens`);
      await sleep(1800);
      const a0 = await acts();
      check(!folds || !a0.shown, `${TAG} S1: the Village bar's buttons are folded during the pick (shown ${a0.shown}, bar ${a0.hand} px)`);
      const opts = (await fsPlots()).options[0];
      const card = await page.evaluate(() => { const r = document.getElementById('hand-pop')?.getBoundingClientRect(); return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom) } : null; });
      let worst = null;
      for (let k = 0; k < 4; k++) {
        const seen = [];
        for (const t of opts) seen.push({ tile: t.tile, ...(await tileAt(t)) });
        const bad = seen.filter(s => !s.inside || s.on !== 'frontier-map');
        if (!worst || bad.length > worst.bad.length) worst = { k, bad, seen };
        if (k === 1) await shot('01-lens');
        await sleep(2000);
      }
      check(worst.bad.length === 0, `${TAG} S1: all ${opts.length} lit tiles in sight and on top over 4 looks ~6 s (chip row y ${card?.top}–${card?.bottom}; worst look ${worst.k}: ${worst.bad.length} hidden ${worst.bad.map(b => `${b.tile}@${b.x},${b.y}→${b.on}`).join(' ')}; tiles ${worst.seen.map(s => `${s.tile}:${s.x},${s.y}`).join(' ')})`);
      const want = opts[opts.length - 1], a = await tileAt(want);
      const o0 = (await orders()).length;
      await page.evaluate(() => { globalThis.__bi3 = []; for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click']) document.addEventListener(ev, e => { const t = e.target; globalThis.__bi3.push(`${ev}:${t.id || t.tagName}${t.closest?.('[data-act]') ? `[${t.closest('[data-act]').dataset.act}]` : ''}@${Math.round(performance.now())}`); }, true); });
      await page.touchscreen.tap(a.x, a.y);
      for (let i = 0; i < 40 && (await orders()).length <= o0; i++) await sleep(150);
      await sleep(800);
      if (process.env.BI3_DEBUG) say('  events', (await page.evaluate(() => globalThis.__bi3)).join(' '));
      const W = await world(live => live.plots());
      const got = W.plots.find(x => x.item === 0);
      check(!!got && got.tile === want.tile && got.p === want.p && got.q === want.q, `${TAG} S1: a tap on lit tile ${want.tile} (not the best ${opts[0].tile}) → Farm on ${got ? got.tile : 'nothing'} (${(await orders()).slice(o0).join(' ')})`);
      // (v1-fix-li LI-2 / LI-3, verify-pr820) on a short screen the Build card comes back after the pick, and while a card
      //  of the bar is open the bar stays folded under it (the card has the room): the card's own × brings the bar back
      const cardUp = () => page.evaluate(() => { const p = document.getElementById('hand-pop'); return !!p && !p.hidden && p.dataset.mode === 'card' && p.dataset.pick !== 'build'; });
      const aPick = await acts(), card0 = await cardUp();
      await shot('02-after-pick');
      if (folds && card0) {
        check(!aPick.shown && (await pickKind()) === null, `${TAG} S1: after the pick the Build card is back and the bar stays folded under it (bar shown ${aPick.shown})`);
        await press(page.locator('#hand-pop .pop-x').first());
        for (let i = 0; i < 20 && await cardUp(); i++) await sleep(150);
        await sleep(300);
      }
      const a1 = await acts();
      check(a1.shown && (await pickKind()) === null, `${TAG} S1: after the pick${folds && card0 ? ' and the card\'s ×' : ''} the bar's buttons are back (shown ${a1.shown}, ${a1.h} px)`);
      // S2: Cancel
      check(await startFarmPick(), `${TAG} S2: Farm → the lens again`);
      await sleep(800);
      check(!folds || !(await acts()).shown, `${TAG} S2: folded again`);
      const o2 = (await orders()).length;
      await press(page.locator('#hand-pop [data-act="plot-cancel"]').first());
      for (let i = 0; i < 20 && (await pickKind()) !== null; i++) await sleep(150);
      await sleep(600);
      // (Cancel gives back the card the pick came from — the Village card, app.mjs startBuildPick `back` — with its Build;
      //  the bar's fold is gone: nothing hides it any more)
      const a2 = await acts(), after = (await orders()).slice(o2);
      const back = await page.evaluate(() => ({ fold: document.body.dataset.pickFold ?? '', card: !!document.querySelector('#panel [data-act="build"][data-item="0"]')?.checkVisibility() }));
      check((await pickKind()) === null && !after.some(x => /^Build/.test(x)) && !back.fold && (a2.shown || back.card), `${TAG} S2: Cancel → no lens, nothing built (${after.join(' ') || 'none'}), no fold ("${back.fold}"), the bar's buttons (${a2.shown}) or the Village card (${back.card}) back`);
      await shot('03-after-cancel');
    } else {
      // U1: unchanged — the pick keeps the bar's buttons
      check(await startFarmPick(), `${TAG} U1: Farm → the lens`);
      await sleep(1200);
      const a0 = await acts();
      check(a0.shown, `${TAG} U1: the bar's buttons stay during the pick (shown ${a0.shown}, ${a0.h} px)`);
      await shot('01-lens');
      if (input === 'key') await page.keyboard.press('Escape'); else await press(page.locator('#hand-pop [data-act="plot-cancel"]').first());
      for (let i = 0; i < 20 && (await pickKind()) !== null; i++) await sleep(150);
      check((await pickKind()) === null, `${TAG} U1: the pick is let go`);
    }
    check(!problems.length, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  } catch (e) {
    check(false, `${TAG}: ${e.message}`);
    await shot('error');
  }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host, no non-GET (${offsite.length}${offsite.length ? `: ${offsite.slice(0, 3).join(' ')}` : ''})`);
say(`\n${fails.length ? `FAIL ${fails.length}` : 'PASS'} (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
