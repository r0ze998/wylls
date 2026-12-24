#!/usr/bin/env node
// tile-edges: where kinds of land meet in the built demo (headless Chromium, muted, the Pages host name routed in the
// browser as path-tiles-check.mjs). Joins, steps the clock, finds on the page's own tile model one meeting of each kind
// (grass|forest, plains|hills, land|water, hills|mountain) near the camera, screenshots each at 1440x900 and 390x844,
// then measures the frame rate panning over the home province. `--qs` adds to the page's query (e.g. `edges=off`).
//
//   node tile-edges-check.mjs [--dir dist] [--shots DIR] [--qs edges=off] [--turns 6] [--nation 1] [--fps-secs 6] [--only shots,fps]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, turns: { type: 'string', default: '6' },
  lang: { type: 'string', default: 'en' }, nation: { type: 'string', default: '1' }, 'fps-secs': { type: 'string', default: '6' }, only: { type: 'string', default: 'shots,fps' },
  qs: { type: 'string', default: '' }, zoom: { type: 'string', default: '1.6' },
} });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const pre = '/wylls/', base = `https://r0ze998.github.io${pre}`, hostOrigin = new URL(base).origin;
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) return r.abort('blockedbyclient');
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, body: 'not found' });
}
const browser = await chromium.launch(muted({ headless: true }));
const PAIRS = [['grassland', 'forest'], ['plains', 'hills'], ['grassland', 'water'], ['plains', 'water'], ['hills', 'mountain'], ['grassland', 'plains'], ['forest', 'hills']];
async function session(viewport, tag) {
  const context = await browser.newContext({ viewport, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', deviceScaleFactor: 1 });
  await context.route('**/*', route);
  const page = await context.newPage();
  const problems = [], edgeArt = new Map();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { const u = r.url(); if (/tileedges|\/art\/edges\//.test(u)) edgeArt.set(u, r.status()); else if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${u}`); });
  await page.goto(base + `frontier/index.html?lang=${opt.lang}${opt.qs ? '&' + opt.qs : ''}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
  for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; }
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; P.draw = function (...a) { globalThis.__teMap = this; return d.apply(this, a); }; });
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(2500);
  // the first village's card and notices put away (the map is what is looked at): Escape, then any open card's close
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(200); }
  await page.evaluate(() => { for (const b of document.querySelectorAll('[data-act="close-drawer"], .drawer-close, [aria-label="Close"], [aria-label="閉じる"]')) if (b.offsetParent) b.click(); });
  await sleep(600);
  const flyXY = async (x, y, zoom) => {
    await page.evaluate(([x, y, zoom, vw, vh]) => {
      const m = globalThis.__teMap;
      m.setView({ x, y, zoom }, { ms: 0 });
      const a = m.project(x, y), b = m.project(x + 100, y + 100);
      if (a && b && Number.isFinite(a.x)) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100, want = { x: vw * 0.55, y: vh * 0.6 }; m.setView({ x: x - (want.x - a.x) / kx, y: y - (want.y - a.y) / ky, zoom }, { ms: 0 }); }
    }, [x, y, zoom, viewport.width, viewport.height]);
    await sleep(2200);
  };
  // the home province first (the tile model then holds the land round it)
  const home = await page.evaluate(async () => { const M = globalThis.__wyllsDemo.modules, live = await globalThis.__wyllsDemo.world(), g = live.goal(), c = g.economy?.sites?.find(s => s.nation === g.player) ?? g.castles?.[0]; if (!c) return null; const h = M['fgeo.mjs'].tileHex(c.p, c.q, c.tile); return M['../map.mjs'].project(h.q, h.r); });
  if (home) await flyXY(home.x, home.y, 0.9);
  const out = { problems, edgeArt, shots: [] };
  // the map alone (every panel hidden): the ground is what changes
  const clean = on => page.evaluate(on => { let st = document.getElementById('te-clean'); if (on && !st) { st = document.createElement('style'); st.id = 'te-clean'; st.textContent = 'body *{visibility:hidden!important} #map-clip,#map-clip *,#frontier-map{visibility:visible!important}'; document.head.append(st); } if (!on) st?.remove(); }, on);
  out.names = await page.evaluate(() => { const c = {}; for (const t of globalThis.__teMap.art?.lastModel?.byHex?.values() ?? []) if (!t.cloud) c[t.name] = (c[t.name] ?? 0) + 1; return c; });
  say(`${tag} tile kinds near home: ${JSON.stringify(out.names)}`);
  if (opt.only.includes('shots')) {
    // spots chosen on the world's own tiles (the same world and seed with or without the change: the same spots)
    const spots = await page.evaluate((PAIRS) => {
      const m = globalThis.__teMap, byHex = m.art?.lastModel?.byHex; if (!byHex) return [];
      const D = [[0, -1], [-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1]], found = {};
      const list = [...byHex.values()].filter(t => !t.cloud && t.lv >= 2).sort((a, b) => (a.q * 131 + a.r * 7) - (b.q * 131 + b.r * 7));
      for (const [a, b] of PAIRS) {
        let best = null, bestN = -1;
        for (const t of list) {
          if (t.name !== a || t.site !== undefined || t.river || t.road) continue;
          const n = D.filter(([dq, dr]) => byHex.get(`${t.q + dq},${t.r + dr}`)?.name === b).length;
          if (n > bestN && n < 5) { best = t; bestN = n; }
        }
        if (best && bestN > 0) found[`${a}-${b}`] = { x: best.x, y: best.y, q: best.q, r: best.r, n: bestN };
      }
      return found;
    }, PAIRS);
    out.spots = spots;
    for (const [k, s] of Object.entries(spots)) {
      await flyXY(s.x, s.y, Number(opt.zoom));
      if (opt.shots) { await page.screenshot({ path: `${opt.shots}/${tag}-${k}.png` }); await clean(true); await page.screenshot({ path: `${opt.shots}/${tag}-${k}-map.png` }); await clean(false); }
      out.shots.push(k); say(`${tag} shot ${k} at ${s.q},${s.r} (${s.n} edges)`);
    }
    if (home) { await flyXY(home.x, home.y, 1.0); if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-home.png` }); }
  }
  out.stats = await page.evaluate(() => globalThis.__teMap.art?.edgeStats?.() ?? null);
  // the picture settles: no province's ground waits (a waiting picture is dimmed: fmap dressing `dusk`)
  out.settle = [];
  for (let i = 0; i < 6; i++) { out.settle.push(await page.evaluate(() => { const a = globalThis.__teMap.art; return `${a?.waiting ?? '?'}/${a?.misses ?? '?'}/${a?.groundCache?.size ?? '?'}`; })); await sleep(500); }
  say(`${tag} waiting/misses/bitmaps over 3 s: ${out.settle.join(' ')}`);
  say(`${tag} edges laid: ${JSON.stringify(out.stats)}`);
  if (opt.only.includes('fps') && home) {
    await flyXY(home.x, home.y, 0.9);
    const runs = [];
    for (let k = 0; k < 3; k++) runs.push(await page.evaluate(secs => new Promise(res => { const m = globalThis.__teMap, v0 = { ...m.cam.view ?? {} }; let n = 0; const t0 = performance.now(); const f = () => { n++; const dt = performance.now() - t0; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* as it is */ } if (dt < secs * 1000) requestAnimationFrame(f); else res(Math.round(n / (dt / 1000) * 10) / 10); }; requestAnimationFrame(f); }), Number(opt['fps-secs'])));
    out.runs = runs; out.fps = runs.slice().sort((a, b) => a - b)[1];
    say(`${tag} fps panning over home (zoom 0.9): median ${out.fps} of ${JSON.stringify(runs)}`);
    out.statsAfterFps = await page.evaluate(() => globalThis.__teMap.art?.edgeStats?.() ?? null);
    say(`${tag} edges laid by the end of the fps runs: ${JSON.stringify(out.statsAfterFps)}`);
  }
  await context.close();
  return out;
}
const desk = await session({ width: 1440, height: 900 }, 'desk');
const phone = await session({ width: 390, height: 844 }, 'phone');
check(desk.problems.length === 0, `no errors at 1440x900 (${desk.problems.slice(0, 3).join(' | ')})`);
check(phone.problems.length === 0, `no errors at 390x844 (${phone.problems.slice(0, 3).join(' | ')})`);
check([...desk.edgeArt.values()].every(s => s === 200), `edge assets asked ${desk.edgeArt.size}, all 200`);
if (/edges=(off|0)/.test(opt.qs)) check(desk.stats === null && phone.stats === null, `?edges=off: the edge chunk is not used (${JSON.stringify(desk.stats)})`);
const report = { qs: opt.qs, statsDesk: desk.stats ?? null, statsPhone: phone.stats ?? null, fpsDesk: desk.fps ?? null, fpsPhone: phone.fps ?? null, runsDesk: desk.runs, runsPhone: phone.runs, spots: desk.spots, edgeAssets: [...desk.edgeArt.keys()].map(u => u.replace(/^.*\/frontier\//, '')), fails };
say(JSON.stringify(report));
if (opt.shots) writeFileSync(`${opt.shots}/report.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
