#!/usr/bin/env node
// tile-paths: the win paths' tile VARIATIONS (map/pathtiles-variety.mjs) on the built demo's real map, at the page's own
// zoom (headless Chromium, muted, the Pages host name routed in the browser as path-tiles-check.mjs: no server, no port).
// Two sessions at the same turn: ON and ?pathvariety=off (= the map as on main). For each path it flies to the anchor with
// the most variation props of that path and screenshots ON / OFF at the same spot; then it measures the frame rate over
// the home province (median of 3 panning runs) both ways. Checks: every v_* sprite asked for loaded, ?pathvariety=off asks
// for none, no console / page / HTTP error, and the world's summary is the same either way (visual only).
//
// (the work shares are compared to 0.01: the demo's clock also runs in real time between the steps, and a share can move
//  by 0.001 between two sessions — seen once on the phone run, 0.914 vs 0.913 — whatever the map draws)
//   node tile-paths-check.mjs [--dir dist] [--shots DIR] [--turns 100] [--phone] [--lang en] [--nation 1] [--fps-secs 6]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, turns: { type: 'string', default: '100' },
  lang: { type: 'string', default: 'en' }, nation: { type: 'string', default: '1' }, 'fps-secs': { type: 'string', default: '6' }, phone: { type: 'boolean', default: false },
  zoom: { type: 'string' },
} });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const tag = opt.phone ? 'phone' : 'desk';
const viewport = opt.phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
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
const PATHS = ['economy', 'science', 'diplomacy', 'exploration', 'conquest'];
let spots = null;   // chosen in the ON session, reused OFF (same world, same turn)
async function session(off) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: opt.phone ? 2 : 1, isMobile: opt.phone, hasTouch: opt.phone, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  const page = await context.newPage();
  const problems = [], art = new Map();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { const u = r.url(); if (/\/art\/paths\/[^/]+\/v_/.test(u)) art.set(u, r.status()); else if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${u}`); });
  await page.goto(base + `frontier/index.html?lang=${opt.lang}${off ? '&pathvariety=off' : ''}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
  for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; }
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; P.draw = function (...a) { globalThis.__tpMap = this; return d.apply(this, a); }; });
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(3000);
  // (close what covers the map on a phone: the village sheet / drawers — the page's own close buttons, then Escape)
  for (let k = 0; k < 3; k++) { await page.keyboard.press('Escape').catch(() => {}); await sleep(150); }
  if (opt.phone) for (let k = 0; k < 4; k++) {
    const n = await page.evaluate(() => { let n = 0; for (const b of document.querySelectorAll('button[aria-label]')) { const r = b.getBoundingClientRect(); if (/close|閉じる|dismiss/i.test(b.getAttribute('aria-label')) && r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden') { b.click(); n++; } } return n; });
    await sleep(400);
    if (!n) break;
  }
  const sum = await page.evaluate(async () => { const g = (await globalThis.__wyllsDemo.world()).goal(); return { turn: g.turn, sites: g.economy?.sites?.map(s => Math.round(s.share * 100) / 100), marker: g.exploration?.holder ?? null, known: g.science?.known ?? null, holders: g.castles.map(c => c.holder) }; });
  const zoom0 = await page.evaluate(() => globalThis.__tpMap?.cam?.view?.zoom ?? null);
  say(`${off ? 'OFF' : 'ON '} ${tag} at turn ${sum.turn}: page zoom ${zoom0} ${JSON.stringify(sum)}`);
  const zoom = opt.zoom ? Number(opt.zoom) : zoom0;
  const fly = async (p, q, tile) => {
    await page.evaluate(([p, q, tile, zoom, phone]) => {
      const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), w = M['../map.mjs'].project(h.q, h.r);
      const m = globalThis.__tpMap, z = zoom ?? m.cam?.view?.zoom;
      m.setView({ x: w.x, y: w.y, zoom: z }, { ms: 0 });
      const a = m.project(w.x, w.y), b = m.project(w.x + 100, w.y + 100), want = phone ? { x: 195, y: 470 } : { x: 760, y: 520 };
      if (a && b && Number.isFinite(a.x)) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100; m.setView({ x: w.x - (want.x - a.x) / kx, y: w.y - (want.y - a.y) / ky, zoom: z }, { ms: 0 }); }
    }, [p, q, tile, zoom, opt.phone]);
    await sleep(1800);
  };
  const out = { sum, problems, art, zoom };
  if (!off) {
    const g = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal());
    const { pathTilesFromGoal } = await import('../../permutation-server/web/frontier/map/pathtiles-goal.mjs');
    const { pathVarietyFromGoal } = await import('../../permutation-server/web/frontier/map/pathtiles-variety.mjs');
    const { PATH_ART } = await import('../../permutation-server/web/frontier/map/pathtiles.mjs');
    const items = pathVarietyFromGoal(g, { taken: pathTilesFromGoal(g) });
    out.items = items.length;
    out.byId = {}; for (const e of items) out.byId[e.id] = (out.byId[e.id] ?? 0) + 1;
    // per path: the tile whose ring-2 neighbourhood holds the most of that path's props (the spot to look at)
    const { tileHex } = await import('../../permutation-server/web/frontier/fgeo.mjs');
    spots = {};
    for (const path of PATHS) {
      const mine = items.filter(e => PATH_ART[e.id].path === path).map(e => ({ ...e, h: tileHex(e.p, e.q, e.tile) }));
      let best = null, bestN = 0;
      for (const a of mine) { const n = mine.filter(b => Math.max(Math.abs(a.h.q - b.h.q), Math.abs(a.h.r - b.h.r), Math.abs(a.h.q + a.h.r - b.h.q - b.h.r)) <= 2).length; if (n > bestN) { best = a; bestN = n; } }
      if (best) spots[path] = { p: best.p, q: best.q, tile: best.tile, n: bestN, looks: [...new Set(mine.map(e => e.id))] };
    }
    say(`variation props ${items.length}: ${JSON.stringify(out.byId)}`);
  }
  if (opt.shots) for (const [path, s] of Object.entries(spots ?? {})) { await fly(s.p, s.q, s.tile); await page.screenshot({ path: `${opt.shots}/${tag}-${path}-${off ? 'before' : 'after'}.png` }); say(`shot ${path} ${off ? 'before' : 'after'} at ${s.p},${s.q},${s.tile} (${s.n} near)`); }
  {
    const home = await page.evaluate(async () => { const g = (await globalThis.__wyllsDemo.world()).goal(), c = g.castles?.find(x => x.nation === g.player) ?? g.castles?.[0]; return c ? [c.p, c.q, c.tile] : [0, 0, 0]; });
    await fly(...home);
    const runs = [];
    for (let k = 0; k < 3; k++) runs.push(await page.evaluate(secs => new Promise(res => { const m = globalThis.__tpMap, v0 = { ...m.cam.view ?? {} }; let n = 0; const t0 = performance.now(); const f = () => { n++; const dt = performance.now() - t0; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* the view as it is */ } if (dt < secs * 1000) requestAnimationFrame(f); else res(Math.round(n / (dt / 1000) * 10) / 10); }; requestAnimationFrame(f); }), Number(opt['fps-secs'])));
    out.runs = runs; out.fps = runs.slice().sort((a, b) => a - b)[1];
    say(`${off ? 'OFF' : 'ON '} fps over the home castle, panning: median ${out.fps} of ${JSON.stringify(runs)}`);
  }
  await context.close();
  return out;
}
const on = await session(false);
const off = await session(true);
check(on.problems.length === 0, `no errors with the variations (${on.problems.slice(0, 3).join(' | ')})`);
check(off.problems.length === 0, `no errors without them (${off.problems.slice(0, 3).join(' | ')})`);
check(on.art.size > 0 && [...on.art.values()].every(s => s === 200), `variation sprites asked ${on.art.size}, all 200`);
check(off.art.size === 0, `?pathvariety=off asks for no variation sprite (${off.art.size})`);
// (the turn itself is left out of the comparison: on a loaded machine a session can cross one more turn boundary in real
//  time before the read — seen 20:2x, 145 vs 146 with every state field equal; the turns are printed and must be ≤ 3 apart: 145 vs 143 seen 20:36)
// (and when the turns differ the work shares may differ too — a caravan delivered in that turn, 0.91 vs 0.92 seen 20:44 —
//  so then only the discrete state is compared: castle holders, techs known, the marker's holder)
const state = x => JSON.stringify(on.sum.turn === off.sum.turn ? x : { holders: x.holders, known: x.known, marker: x.marker });
check(state(on.sum) === state(off.sum) && Math.abs(on.sum.turn - off.sum.turn) <= 3, `the same world either way (${JSON.stringify(on.sum)} vs ${JSON.stringify(off.sum)})`);
const report = { view: tag, turns: Number(opt.turns), zoom: on.zoom, fpsOn: on.fps, fpsOff: off.fps, runsOn: on.runs, runsOff: off.runs, items: on.items, byId: on.byId, spots, sprites: on.art.size, fails };
say(JSON.stringify(report));
if (opt.shots) writeFileSync(`${opt.shots}/report-${tag}.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
