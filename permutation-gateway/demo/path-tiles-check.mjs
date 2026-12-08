#!/usr/bin/env node
// WYL-16 path-tiles: the win paths' tile art in the built demo (headless Chromium, muted, 1440x900, the Pages host name
// routed in the browser as smoke-science.mjs). Joins (the page's test Dev Wallet signs, as the other smokes), steps the
// demo's clock, flies the camera over each piece of path art and screenshots it, then measures the frame rate over the
// home province with the art on and with ?pathtiles=off. Also checks: every path sprite the page asked for loaded, no
// console / page / HTTP error, and the world's summary is the same with or without the art at the same turn.
//
//   node path-tiles-check.mjs [--dir dist] [--shots DIR] [--turns 60] [--lang en] [--nation 1] [--fps-secs 6]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, turns: { type: 'string', default: '60' },
  lang: { type: 'string', default: 'en' }, nation: { type: 'string', default: '1' }, 'fps-secs': { type: 'string', default: '6' }, only: { type: 'string', default: 'shots,fps' },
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
const results = {};
async function session(off) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  const page = await context.newPage();
  const problems = [], art = new Map();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { const u = r.url(); if (/\/art\/paths\//.test(u)) art.set(u, r.status()); else if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${u}`); });
  await page.goto(base + `frontier/index.html?lang=${opt.lang}${off ? '&pathtiles=off' : ''}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
  for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; }
  // the map instance (the goal card finds it the same way: FrontierMap.prototype.draw)
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; P.draw = function (...a) { globalThis.__ptMap = this; return d.apply(this, a); }; });
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(3000);
  const sum = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), g = live.goal(); return { turn: g.turn, sites: g.economy?.sites?.map(s => s.share), marker: g.exploration?.holder ?? null, known: g.science?.known ?? null }; });
  say(`${off ? 'OFF' : 'ON '} at turn ${sum.turn}: sites ${JSON.stringify(sum.sites)} marker ${sum.marker} known ${JSON.stringify(sum.known)}`);
  const fly = async (p, q, tile, zoom = 1.4) => {
    await page.evaluate(([p, q, tile, zoom]) => {
      const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), w = M['../map.mjs'].project(h.q, h.r);
      const m = globalThis.__ptMap;
      m.setView({ x: w.x, y: w.y, zoom }, { ms: 0 });
      // (put the tile at a clear spot — lower middle, off the notices and drawers: the screen scale from two projections)
      const a = m.project(w.x, w.y), b = m.project(w.x + 100, w.y + 100);
      if (a && b && Number.isFinite(a.x)) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100, want = { x: 840, y: 590 }; m.setView({ x: w.x - (want.x - a.x) / kx, y: w.y - (want.y - a.y) / ky, zoom }, { ms: 0 }); }
    }, [p, q, tile, zoom]);
    await sleep(1800);
  };
  const out = { sum, problems, art };
  if (!off && opt.only.includes('shots')) {
    // the art now: the same pure function over the page's own goal record
    const now = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); return live.goal(); });
    const { pathTilesFromGoal } = await import('../../permutation-server/web/frontier/map/pathtiles-goal.mjs');
    const items = pathTilesFromGoal(now);
    const pick = new Map();
    for (const e of items) { const k = e.id.replace(/_\d+$/, '').replace(/^work_\d/, 'work'); if (!pick.has(k)) pick.set(k, e); }
    out.items = items.length;
    for (const [k, e] of pick) { await fly(e.p, e.q, e.tile); if (opt.shots) await page.screenshot({ path: `${opt.shots}/tile-${k}-${e.id}.png` }); say(`shot ${k} ${e.id} at ${e.p},${e.q},${e.tile}`); }
  }
  if (opt.only.includes('fps')) {
    const home = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), g = live.goal(), c = g.economy?.sites?.find(s => s.nation === g.player) ?? g.castles?.[0]; return c ? [c.p, c.q, c.tile] : [0, 0, 0]; });
    await fly(...home, 0.9);
    // (median of three runs, panning a little each frame so the map really redraws: the machine is shared)
    const runs = [];
    for (let k = 0; k < 3; k++) runs.push(await page.evaluate(secs => new Promise(res => { const m = globalThis.__ptMap, v0 = { ...m.cam.view ?? {} }; let n = 0; const t0 = performance.now(); const f = () => { n++; const dt = performance.now() - t0; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* the view as it is */ } if (dt < secs * 1000) requestAnimationFrame(f); else res(Math.round(n / (dt / 1000) * 10) / 10); }; requestAnimationFrame(f); }), Number(opt['fps-secs'])));
    out.runs = runs; out.fps = runs.slice().sort((a, b) => a - b)[1];
    say(`${off ? 'OFF' : 'ON '} fps over the home work site (zoom 0.9), panning: median ${out.fps} of ${JSON.stringify(out.runs)}`);
  }
  await context.close();
  return out;
}
const on = await session(false);
const off = await session(true);
check(on.problems.length === 0, `no errors with the art (${on.problems.slice(0, 3).join(' | ')})`);
check(off.problems.length === 0, `no errors without it (${off.problems.slice(0, 3).join(' | ')})`);
check([...on.art.values()].every(s => s === 200) && on.art.size > 0, `path sprites asked ${on.art.size}, all 200`);
check(off.art.size === 0, `?pathtiles=off asks for no path sprite (${off.art.size})`);
check(JSON.stringify(on.sum) === JSON.stringify(off.sum), `the same world at the same turn with or without the art (${JSON.stringify(on.sum)} vs ${JSON.stringify(off.sum)})`);
const report = { fpsOn: on.fps ?? null, fpsOff: off.fps ?? null, items: on.items ?? null, sprites: on.art.size, fails };
say(JSON.stringify(report));
if (opt.shots) writeFileSync(`${opt.shots}/report.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
