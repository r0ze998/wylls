#!/usr/bin/env node
// fix-vpr533 — owner Q-VPR533-1 (a) (r0ze 2026-12-06 17:08), in the browser: headless Chromium (muted) on the REAL Pages
// host name, dist/ routed in the browser (no socket; every other request refused and counted; only GET). Real taps /
// clicks / keys on the page; the world's test hooks only read results.
//
//   node fix-vpr533-check.mjs [--dir dist] [--runs ja-390x844-tap-0,...] [--shots DIR]
//   (a run is lang-WxH-input-nation; input tap | click | key)
//
//   P1  the Village card's Farm Build (real input) → the lens; the "Travelers" and "Relations" tags are hidden while the
//       tile is picked (both stood on the map before the pick on an upright phone)
//   P2  over ~4 s EVERY lit tile stands inside the screen with nothing over it (the point is the map's canvas) — on an
//       upright phone verify-pr533 saw a tag on 1–2 lit tiles in 7 of 8 views
//   P3  the pick ends with Cancel / 「やめる」 (tap, click) or Esc (key): nothing built, the tags are back
//   P4  a second pick ends with a lit tile (tap / click on the tile; key: its list row + Enter): built there, the tags back
// Always: no request off the host, no non-GET, no page error.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const UPRIGHT = 'ja-390x844-tap-0,ja-390x844-tap-1,en-390x844-tap-2,ja-390x844-tap-3,en-390x844-tap-4,ja-390x844-tap-5,en-390x844-tap-1,en-390x844-tap-5';
const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  runs: { type: 'string', default: `${UPRIGHT},ja-667x375-tap-0,en-740x360-tap-4,en-1440x900-key-0,ja-1440x900-click-3` }, shots: { type: 'string' },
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

for (const run of opt.runs.split(',')) {
  const [lang, view, input, nation = '0'] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, upright = phone && vh > vw;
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
  const fsPlots = () => page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.plots);
  const pickKind = () => page.evaluate(() => document.getElementById('frontier-map')?.dataset.pick ?? null);
  // the two tags: shown = laid out, placed by their slot finder, not visibility-hidden
  const tags = () => page.evaluate(() => Object.fromEntries(['demo-trav-list', 'demo-rel-btn'].map(id => { const e = document.getElementById(id); return [id, !!e && !e.hidden && e.getClientRects().length > 0 && e.classList.contains('placed') && getComputedStyle(e).visibility !== 'hidden']; })));
  const tagsSay = t => `Travelers ${t['demo-trav-list'] ? 'shown' : 'hidden'}, Relations ${t['demo-rel-btn'] ? 'shown' : 'hidden'}`;
  const tagsBack = async want => { let t = await tags(); for (let i = 0; i < 20 && Object.keys(want).some(k => want[k] && !t[k]); i++) { await sleep(150); t = await tags(); } return t; };
  const tileAt = t => page.evaluate(({ p, q, tile }) => {
    const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), c = M['../map.mjs'].project(h.q, h.r), at = globalThis.__wyllsMap.project(c.x, c.y);
    const r = document.getElementById('frontier-map').getBoundingClientRect();
    const x = Math.round(r.left + at.x), y = Math.round(r.top + at.y), inside = x >= 2 && y >= 2 && x < innerWidth - 2 && y < innerHeight - 2;
    const top = inside ? document.elementFromPoint(x, y) : null;
    return { x, y, inside, on: top ? (top.id || `${top.tagName.toLowerCase()}.${String(top.className).split(' ')[0]}${top.closest('[id]') ? `@${top.closest('[id]').id}` : ''}`) : 'outside' };
  }, t);
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    if (input === 'key') { await loc.focus(); await page.keyboard.press('Enter'); return; }
    const b = await loc.boundingBox();
    if (!b) throw new Error('no box');
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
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
    for (let k = 0; k < 4 && (await pickKind()) !== 'build'; k++) {
      await villageCard();
      await page.evaluate(() => { document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()); document.querySelector('#dpl-held button')?.click(); });
      await sleep(400);
      const loc = page.locator('#panel [data-act="build"][data-item="0"]:not([data-best])').first();
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      const free = input === 'key' || await loc.evaluate(b => { const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && b.contains(t); }).catch(() => false);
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
    await page.locator('[data-act="pick-faction"]').nth(Number(nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    for (let i = 0; i < 60 && !(await fsPlots()); i++) await sleep(250);
    // (the travelers come by in the first turns; both tags are on the map before the pick — on an upright phone this is
    //  what stood on lit tiles)
    let t0 = await tags();
    for (let i = 0; i < 40 && !(t0['demo-trav-list'] && t0['demo-rel-btn']); i++) { await sleep(250); t0 = await tags(); }
    say(`  note: before the pick: ${tagsSay(t0)}`);
    if (upright) check(t0['demo-trav-list'] && t0['demo-rel-btn'], `${TAG} P0: both tags on the map before the pick (${tagsSay(t0)})`);

    // P1/P2
    check(await startFarmPick(), `${TAG} P1: Farm Build → the lens`);
    await sleep(1200);
    const t1 = await tags();
    check(!t1['demo-trav-list'] && !t1['demo-rel-btn'], `${TAG} P1: both tags hidden during the pick (${tagsSay(t1)})`);
    const opts = (await fsPlots()).options[0];
    let worst = null;
    for (let k = 0; k < 3; k++) {
      const seen = [];
      for (const t of opts) seen.push({ tile: t.tile, ...(await tileAt(t)) });
      const bad = seen.filter(s => !s.inside || s.on !== 'frontier-map');
      if (!worst || bad.length > worst.bad.length) worst = { k, bad, seen };
      if (k === 0) await shot('01-lens');
      await sleep(1300);
    }
    check(worst.bad.length === 0, `${TAG} P2: all ${opts.length} lit tiles inside and on top over 3 looks (worst look ${worst.k}: ${worst.bad.length} hidden ${worst.bad.map(b => `${b.tile}@${b.x},${b.y}→${b.on}`).join(' ')})`);

    // P3: Cancel / Esc
    const n0 = (await world(live => live.plots())).plots.length;
    if (input === 'key') await page.keyboard.press('Escape'); else await press(page.locator('#hand-pop [data-act="plot-cancel"]').first());
    for (let i = 0; i < 20 && (await pickKind()) !== null; i++) await sleep(150);
    const t3 = await tagsBack(t0);
    const n3 = (await world(live => live.plots())).plots.length;
    check((await pickKind()) === null && n3 === n0 && (!t0['demo-trav-list'] || t3['demo-trav-list']) && (!t0['demo-rel-btn'] || t3['demo-rel-btn']), `${TAG} P3: ${input === 'key' ? 'Esc' : 'Cancel'} → no lens, nothing built (${n0}→${n3}), tags back (${tagsSay(t3)})`);
    await shot('02-after-cancel');

    // P4: pick again and end it on a lit tile (the last one: not the best)
    check(await startFarmPick(), `${TAG} P4: Farm Build → the lens again`);
    await sleep(900);
    const t4 = await tags();
    check(!t4['demo-trav-list'] && !t4['demo-rel-btn'], `${TAG} P4: both tags hidden again (${tagsSay(t4)})`);
    const opts4 = (await fsPlots()).options[0], want = opts4[opts4.length - 1];
    if (input === 'key') { const row = page.locator(`#hand-pop .plot-row[data-plot="${want.p},${want.q},${want.tile}"]`).first(); await row.focus(); await page.keyboard.press('Enter'); }
    else { const a = await tileAt(want); if (input === 'tap') await page.touchscreen.tap(a.x, a.y); else await page.mouse.click(a.x, a.y); }
    let got = null;
    for (let i = 0; i < 40 && !got; i++) { await sleep(150); got = (await world(live => live.plots())).plots.find(x => x.item === 0) ?? null; }
    check(!!got && got.p === want.p && got.q === want.q && got.tile === want.tile, `${TAG} P4: Farm on the picked tile ${want.tile} (${got ? got.tile : 'nothing'})`);
    for (let i = 0; i < 20 && (await pickKind()) !== null; i++) await sleep(150);
    const t5 = await tagsBack(t0);
    check((await pickKind()) === null && (!t0['demo-trav-list'] || t5['demo-trav-list']) && (!t0['demo-rel-btn'] || t5['demo-rel-btn']), `${TAG} P4: after the pick the tags are back (${tagsSay(t5)})`);
    await shot('03-after-pick');
    check(!problems.length, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  } catch (e) {
    check(false, `${TAG}: ${e.message.split('\n')[0]}`);
    await shot('error');
  }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host, no non-GET (${offsite.length}${offsite.length ? `: ${offsite.slice(0, 3).join(' ')}` : ''})`);
say(`\n${fails.length ? `FAIL ${fails.length}` : 'PASS'} (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
