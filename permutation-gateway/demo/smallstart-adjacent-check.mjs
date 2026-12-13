#!/usr/bin/env node
// fix-smallstart-adjacent-build (owner r0ze 2026-12-12 19:00, inbox 2026-12-12-1900-r0ze-smallstart-adjacent-build.md) — in
// the browser: a fresh small-start demo, turn 0, a Farm and a Lumber Camp built on tiles NEXT TO the village by real clicks
// on the lit map tiles; each tile becomes the village's land; the next turn once more; a reload resumes the same land.
// Headless Chromium, muted twice (--mute-audio via muted(), and the game's own sound/BGM/bell off before the page loads),
// dist/ routed in the browser on the real Pages host name (no socket; only GET; anything off the host is refused).
//
//   node smallstart-adjacent-check.mjs [--dir dist] [--runs en-1440x900,ja-390x844,en-1440x900-war] [--shots DIR]
//
// `-war` runs the same page with ?war=1 (War mode, Solo MVP PR 1). Before PR 1 is on main the page ignores the flag and
// plays the classic demo; the plot rule this checks is the one world rule both modes share.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { tileHex, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  runs: { type: 'string', default: 'en-1440x900,ja-390x844,en-1440x900-war' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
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
// (the game's own sound off — SFX muted, BGM off, the bell off — before any page script runs: r0ze 2026-12-08 20:12)
const SILENT = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const browser = await chromium.launch(muted({ headless: true }));
const k3 = t => `${t.p},${t.q},${t.tile}`;
const dist = (a, b) => { const x = tileHex(a.p, a.q, a.tile), y = tileHex(b.p, b.q, b.tile); return hexDistance(x.q, x.r, y.q, y.r); };

for (const run of opt.runs.split(',')) {
  const [lang, view, mode] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, war = mode === 'war';
  const TAG = run;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(SILENT);
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const world = (fn, arg = null) => page.evaluate(async ({ src, arg }) => { const live = await globalThis.__wyllsDemo.world(); return (0, eval)(src)(live, arg); }, { src: fn.toString(), arg });
  const land = () => world(live => live.summary().land.tiles.map(x => `${x.p},${x.q},${x.tile}`));
  const plots = () => world(live => live.plots().plots.map(x => ({ p: x.p, q: x.q, tile: x.tile, item: x.item })));
  const orders = () => world(live => live.orders.map(x => `${x.name}${x.ok ? '' : `!${x.code}`}`));
  const fsPlots = () => page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.plots);
  const pickKind = () => page.evaluate(() => document.getElementById('frontier-map')?.dataset.pick ?? null);
  const tap = async (x, y) => { if (phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    let b = null;
    for (let i = 0; i < 6 && !b; i++) { b = await loc.boundingBox().catch(() => null); if (!b) { await sleep(250); await loc.scrollIntoViewIfNeeded().catch(() => {}); } }
    if (!b) throw new Error(`no box for ${loc}`);
    await tap(b.x + b.width / 2, b.y + b.height / 2);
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
    await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
    await sleep(300);
  };
  /** The lens for building `i` from the Village card's own Build press. */
  const lens = async i => {
    await villageCard();
    await press(page.locator(`#panel [data-act="build"][data-item="${i}"]:not([data-best])`).first());
    for (let k = 0; k < 20 && (await pickKind()) !== 'build'; k++) await sleep(150);
    await sleep(900);
    return (await pickKind()) === 'build';
  };
  /** Where tile `t` is seen on the screen now (client px), or null when off the map's box. */
  const tileXY = t => page.evaluate(t => {
    const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(t.p, t.q, t.tile), w = M['../map.mjs'].project(h.q, h.r), s = globalThis.__wyllsMap.project(w.x, w.y);
    const r = document.getElementById('frontier-map')?.getBoundingClientRect?.() ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    return s.x > r.left + 4 && s.x < r.right - 4 && s.y > r.top + 4 && s.y < r.bottom - 4 ? s : null;
  }, t);
  /** Build `item` on a free tile next to the land: the lens, then a click on that lit tile on the map (the list's row when the tile is under the HUD). */
  const buildNext = async (item, avoid = [], pick = null, quiet = false) => {
    const lit = await lens(item);
    // (`quiet`: the outward walk tries the next building when this one cannot be pressed now — queue full, short of goods)
    if (!lit && quiet) { await page.keyboard.press('Escape').catch(() => {}); await sleep(300); return null; }
    check(lit, `${TAG}: building ${item} → the map lights its tiles`);
    const opts = ((await fsPlots())?.options?.[item] ?? []);
    const edges = opts.filter(x => x.land === 'edge' && !avoid.includes(k3(x)));
    const marked = await page.evaluate(() => document.querySelectorAll('#hand-pop .plot-new').length);
    check(edges.length > 0 && marked === opts.filter(x => x.land === 'edge').length, `${TAG}: ${edges.length} lit tile(s) are new land next to the village's land, each row marked "${lang === 'ja' ? '新しい土地' : 'New land'}" (${marked})`);
    if (!edges.length) return null;
    const t = pick ? pick(edges) : edges[0];
    // the cursor on the new-land tile: its tag on the map says so (the live line too)
    await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
    await shot(`lens-${item}`);
    const before = (await orders()).length;
    let how = 'map';
    // the tile's own tag on the map says it is new land once the cursor is on it
    const xy = await tileXY(t);
    const onTop = xy && await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return !!e && (e.tagName === 'CANVAS' || !!e.closest('#frontier-map')); }, xy);
    if (onTop) await tap(xy.x, xy.y);
    else { how = 'row'; await press(page.locator(`#hand-pop [data-act="plot-here"][data-plot="${k3(t)}"]`).first()); }
    for (let i = 0; i < 40 && (await orders()).length < before + 2; i++) await sleep(150);
    await sleep(600);
    const got = (await plots()).find(x => k3(x) === k3(t));
    check(!!got && got.item === item, `${TAG}: one ${phone ? 'tap' : 'click'} on the lit tile (${how}) built building ${item} on ${k3(t)} (${(await orders()).slice(before).join(' ')})`);
    return t;
  };
  try {
    await page.goto(`${o}${pre}?lang=${lang}${war ? '&war=1' : '&classic=1'}`);   // (solo-war-p6: the bare address is the war now; the classic run asks for ?classic=1)
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    check(await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('ps-ffx:v1')).muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1')).on === false; } catch { return false; } }), `${TAG}: the game's sound is off (SFX muted, BGM off)`);
    await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    for (let i = 0; i < 60 && !(await fsPlots()); i++) await sleep(250);
    await sleep(1500);
    const turn0 = await world(live => live.turn());
    check((await land()).length === 0, `${TAG}: turn 0 — the village owns its own tile only`);
    await shot('01-start');

    // a Farm next to the village
    const f = await buildNext(0);
    await shot('02-farm-lens-done');
    const l1 = await land();
    check(!!f && l1.includes(k3(f)) && l1.length === 1, `${TAG}: the Farm's tile is the village's now (${l1.join(' ')})`);
    // a Lumber Camp next to the village, the same turn
    const lc = await buildNext(1, f ? [k3(f)] : []);
    const l2 = await land();
    // (≥ 2: the Farm, done in a game minute as the opening's first building, may have given its own free tile by now — #695)
    check(!!lc && l2.includes(k3(lc)) && l2.includes(k3(f)) && l2.length >= 2, `${TAG}: the Lumber Camp's tile too — the land grew to ${l2.length + 1} tiles (${l2.join(' ')})`);
    check(await world(live => live.turn()) === turn0, `${TAG}: both in the first turn (turn ${turn0})`);
    await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
    await sleep(400);
    await shot('03-two-tiles');

    // the next turn: once more (a Quarry), next to the land
    await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
    await sleep(2500);
    check(await world(live => live.turn()) > turn0, `${TAG}: the next turn`);
    const village = (await fsPlots()).village, farthest = es => [...es].sort((a, b) => dist(b, village) - dist(a, village))[0];
    const qy = await buildNext(2, [f, lc].filter(Boolean).map(k3), farthest);
    const l3 = await land();
    check(!!qy && l3.includes(k3(qy)) && l3.length >= 3, `${TAG}: the next turn the land grows again (${l3.length + 1} tiles)`);
    await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
    await sleep(400);
    await shot('04-next-turn');

    // (owner Q-FSAB-4 (b): no reach) real Builds, turn after turn, each on the new land farthest from the village, until one
    // stands 4+ tiles out — the frontier moves outward (a Hamlet's 2 build slots: a few turns' wait between them)
    let far = null, items = [4, 5, 3, 0, 1, 2], n = 0;
    for (let round = 0; round < 8 && !(far && dist(far, village) >= 4); round++) {
      for (let i = 0; i < 10; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(350); }
      await sleep(1500);
      let t = null;
      for (let k = 0; k < items.length && !t; k++) t = await buildNext(items[n++ % items.length], [], farthest, true);
      if (t) far = t;
      await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
      await sleep(300);
    }
    const lfar = await land();
    check(!!far && dist(far, village) >= 4 && lfar.includes(k3(far)), `${TAG}: a building ${far ? dist(far, village) : '-'} tiles from the village on the grown frontier, by a real ${phone ? 'tap' : 'click'} — its tile is the village's (${lfar.length + 1} tiles)`);
    await shot('05-far-frontier');

    // reload: the save resumes the same land and buildings
    const plotsBefore = JSON.stringify((await plots()).map(k3).sort()), landBefore = JSON.stringify([...lfar].sort());
    await page.reload();
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => { try { return (await globalThis.__wyllsDemo.world()).summary().me != null; } catch { return false; } })) break; await sleep(250); }
    await sleep(2500);
    const landAfter = JSON.stringify([...(await land())].filter(x => JSON.parse(landBefore).includes(x)).sort());
    check(landAfter === landBefore, `${TAG}: reload — the same land is the village's (${landAfter})`);
    check(JSON.stringify((await plots()).map(k3).filter(x => JSON.parse(plotsBefore).includes(x)).sort()) === plotsBefore, `${TAG}: reload — the same buildings stand on it`);
    await shot('06-reloaded');

    // (owner Q-FSAB-1 (c): no cap) more than 3 building-claims in one turn: one real Build, then the same rule's placement
    // (smallStartTest.place: the Build's plot rule + claim without its cost/queue — the 2 build slots allow no more by hand)
    // after the turn's 3 free tiles are used; this is after the reload check: a test placement is not a saved order
    const tb = await world(live => live.turn());
    const r = await world(live => {
      const g = live.smallStartTest, out = [g.building(), g.march(null, []), g.building(), g.march(null, [])];
      for (const item of [0, 1, 2, 3, 5]) { const e = live.plots().options[item].find(o => o.land === 'edge'); out.push(e ? g.place(item, e).claimed : 'none'); }
      return out;
    });
    const per = await world((live, b) => live.summary().land.auto.filter(x => x.viewer && x.ok && x.turn === b).map(x => x.cause), tb);
    check(r[3] === false && r.slice(4).every(x => x === true) && per.filter(x => x === 'plot').length >= 5 && await world(live => live.turn()) === tb,
      `${TAG}: one turn — the 3 free tiles then a 4th refused (#695 cap), and 5 more building-claims all taken (${r.join(' ')}; this turn: ${per.join(' ')})`);
    await sleep(2500);
    await shot('07-five-claims-one-turn');
  } catch (e) {
    check(false, `${TAG}: ${e.message}`);
    await shot('99-error');
  }
  check(problems.length === 0, `${TAG}: no page error (${problems.slice(0, 3).join(' | ')})`);
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host, no non-GET (${offsite.slice(0, 3).join(' ')})`);
say(`\n${oks} ok, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
