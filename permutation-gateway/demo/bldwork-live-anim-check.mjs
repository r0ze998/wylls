#!/usr/bin/env node
// bldwork-live-anim (2026-12-24): the LIVE page's path of the buildings at work, in a real browser, from the SOURCE tree
// (permutation-server/web as the live Frontier page loads it: native modules, no bundle). Headless Chromium, MUTED
// (--mute-audio via muted(); the page opened here is a blank one — no game, no sound code is loaded). No port: the web
// root is routed in the browser under a made-up host name.
//   · map/bldwork-start.mjs startBuildingWork() on the real effects-engine contract → the painter's module arrives by
//     its dynamic import (the request for map/bldwork.mjs is seen AFTER the start, never before)
//   · a sheet of every building kind × tier 1..3 (+ a plot under way) in the CODE art (map/tilebuild.mjs, what the live
//     page draws) with the work painted over it: full motion at two times (the pictures differ: sails, smoke, hands),
//     reduced motion at two times (the same picture), Effects off (the still picture alone, its sails and smoke back)
//   · ?bldwork=off / ?tiles=off: the module is never requested
// Writes <shots>/<tag>-{full-a,full-b,reduced,off}.png and <tag>.json; exit 1 on any failed check or console/page error.
//   node bldwork-live-anim-check.mjs [--shots DIR] [--size 1440x900] [--tag T]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: { shots: { type: 'string' }, size: { type: 'string', default: '1440x900' }, tag: { type: 'string', default: '' } } });
const [VW, VH] = opt.size.split('x').map(Number), phone = VW < 700, TAG = opt.tag || `live-codeart-${phone ? 'phone' : 'desk'}`;
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const ROOT = resolve(fileURLToPath(new URL('../../permutation-server/web', import.meta.url))) + sep, ORIGIN = 'https://wylls-live.test';
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
const asked = [];
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== ORIGIN) return r.abort('blockedbyclient');
  asked.push(u.pathname);
  if (u.pathname === '/blank.html') return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>bldwork-live-anim</title><body style="margin:0;background:#20312a"><canvas id="c"></canvas>' });
  const full = normalize(join(ROOT, decodeURIComponent(u.pathname)));
  if (full.startsWith(ROOT) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, body: 'not found' });
}
const browser = await chromium.launch(muted({ headless: true }));
const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, serviceWorkers: 'block' });
await context.route('**/*', route);
const problems = [], checks = [];
const check = (ok, what) => { checks.push({ ok: !!ok, what }); console.log(ok ? 'ok  ' : 'FAIL', what); };

async function open(query) {
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console error: ${m.text()}`); });
  asked.length = 0;
  await page.goto(`${ORIGIN}/blank.html${query}`);
  return page;
}

// ---- the switches: the painter's module is never requested
for (const q of ['?bldwork=off', '?tiles=off']) {
  const page = await open(q);
  const r = await page.evaluate(async () => { const { startBuildingWork } = await import('/frontier/map/bldwork-start.mjs'); const { fx } = await import('/frontier/fx/index.mjs'); return startBuildingWork({ FS: {}, fx }) === null; });
  await page.waitForTimeout(300);
  check(r && !asked.includes('/frontier/map/bldwork.mjs'), `${q}: off, map/bldwork.mjs not requested`);
  await page.close();
}

// ---- on by default: the sheet
const page = await open('');
const before = await page.evaluate(async () => { await import('/frontier/map/bldwork-start.mjs'); await import('/frontier/fx/index.mjs'); await import('/frontier/map/tilebuild.mjs'); return true; });
check(before && !asked.includes('/frontier/map/bldwork.mjs'), 'before the start: map/bldwork.mjs not requested (not a static import of the page\'s modules)');
const res = await page.evaluate(async ({ VW, VH }) => {
  const { startBuildingWork } = await import('/frontier/map/bldwork-start.mjs');
  const { paintBuildingCode, buildingArtNow } = await import('/frontier/map/tilebuild.mjs');
  const { RADIUS: R, FLATTEN } = await import('/map.mjs');
  const KINDS = ['farm', 'lumber', 'quarry', 'mine', 'mint', 'library'], NOW = 1000;
  // one tile a (kind, tier), and a plot under way; far enough apart that no tile is another's neighbour
  const cols = innerWidth < 700 ? 3 : 7, gapX = innerWidth < 700 ? 118 : 128, gapY = 112;
  const cells = [];
  for (let k = 0; k < 6; k++) for (let tier = 1; tier <= 3; tier++) cells.push({ kind: KINDS[k], item: k, tier });
  cells.push({ kind: 'plot', item: 0, tier: 0 });
  const tiles = [], plots = [];
  cells.forEach((c, i) => {
    const col = i % cols, row = Math.floor(i / cols), t = { q: col * 5 + 1, r: row * 5 + 1, x: (col + 0.5) * gapX, y: (row + 0.62) * gapY, name: 'plains', cloud: false, lv: 3, fog: 'clear', p: 0, pq: 0, idx: 100 + i };
    tiles.push(t); c.t = t;
    plots.push({ p: 0, q: 0, tile: t.idx, item: c.item, copies: c.tier ? Array.from({ length: c.tier }, (_, j) => NOW - 10 - j) : [NOW + 500] });
  });
  const rows = Math.ceil(cells.length / cols), W = cols * gapX, H = rows * gapY + 10;
  const Z = Math.min(innerWidth / W, 2.4), dpr = devicePixelRatio || 1;
  const cv = document.getElementById('c'); cv.width = Math.round(W * Z * dpr); cv.height = Math.round(H * Z * dpr); cv.style.width = `${W * Z}px`; cv.style.height = `${H * Z}px`;
  const g = cv.getContext('2d');
  // the page's effects-engine contract (fx/engine.mjs onPaint): the painters are kept and run by this sheet
  const painters = { ground: [], over: [] };
  const fx = { onPaint(layer, fn) { painters[layer].push(fn); return () => { painters[layer] = painters[layer].filter(f => f !== fn); }; } };
  const FS = { survey: { showAll: false, board: { work: { p: 0, q: 0, tile: -1, plots } }, chainNow: () => NOW, faction: 1 }, selected: null };
  const handle = await startBuildingWork({ FS, fx });
  let invalidated = 0;
  const st = (t, mode) => ({ t, zoom: Z, px: 1 / Z, tiles, mode, view: { x: W / 2, y: H / 2, zoom: Z }, size: { width: W * Z, height: H * Z }, invalidate: () => { invalidated++; } });
  const hex = (t) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30), x = t.x + R * Math.cos(a), y = t.y + R * Math.sin(a) * FLATTEN; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); g.fillStyle = '#86a85c'; g.fill(); g.strokeStyle = 'rgba(40,60,30,.5)'; g.lineWidth = 0.8; g.stroke(); };
  const frame = (t, mode) => {
    // (a first pass tells the still picture who paints the sails and the smoke now — the page re-paints its still layers)
    const scratch = document.createElement('canvas').getContext('2d');
    for (const f of painters.ground) f(scratch, st(t, mode));
    for (const f of painters.over) f(scratch, st(t, mode));
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#31483a'; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(Z * dpr, 0, 0, Z * dpr, 0, 0);
    for (const c of cells) hex(c.t);
    let n = 0;
    for (const f of painters.ground) { g.save(); n += f(g, st(t, mode)) || 0; g.restore(); }
    for (const c of cells) paintBuildingCode(g, c.t.x, c.t.y, R, c.tier ? { kind: c.kind, level: c.tier, faction: 1, own: true } : { kind: 'plot', share: 0.4, own: true });
    for (const f of painters.over) { g.save(); n += f(g, st(t, mode)) || 0; g.restore(); }
    g.setTransform(Z * dpr, 0, 0, Z * dpr, 0, 0); g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '9px sans-serif';
    for (const c of cells) g.fillText(c.tier ? `${c.kind} ${c.tier}` : 'plot (under way)', c.t.x - 40, c.t.y + R * FLATTEN + 9);
    return { n, stats: handle.stats(), url: cv.toDataURL() };
  };
  const out = { handle: !!handle, global: globalThis.__wyllsBldWork === handle, Z, hexPx: R * Z, artVersion0: buildingArtNow().version };
  const snap = async (name, t, mode) => { const f = frame(t, mode); out[name] = { n: f.n, stats: f.stats, bytes: f.url.length }; globalThis.__shots = { ...(globalThis.__shots ?? {}), [name]: f.url }; return f.url; };
  const a = await snap('fullA', 10, 'full'), b = await snap('fullB', 10.6, 'full'), a2 = await snap('fullA2', 10, 'full');
  const r1 = await snap('reducedA', 10, 'reduced'), r2 = await snap('reducedB', 23.3, 'reduced');
  const o1 = await snap('off', 10, 'off');
  out.moves = a !== b; out.pure = a === a2; out.reducedStill = r1 === r2; out.offDiffers = o1 !== r1;
  out.artVersion1 = buildingArtNow().version; out.invalidated = invalidated;
  // a paint's cost (ms a frame, full motion, 19 buildings on screen)
  const t0 = performance.now(); for (let i = 0; i < 200; i++) { for (const f of painters.ground) f(g, st(10 + i * 0.12, 'full')); for (const f of painters.over) f(g, st(10 + i * 0.12, 'full')); } out.msPerFrame = (performance.now() - t0) / 200;
  out.after = handle.stats();
  frame(10, 'full');
  return out;
}, { VW, VH });
check(res.handle && res.global, 'on by default: the start installs the painter on the engine (__wyllsBldWork)');
check(asked.includes('/frontier/map/bldwork.mjs'), 'the painter\'s module arrived by the start\'s dynamic import');
check(res.hexPx >= 30, `the sheet is at the near view (hex radius ${res.hexPx.toFixed(1)} px ≥ 30)`);
check(res.fullA.stats.sails === 1, `one windmill turns: the tier-3 Farm's (${res.fullA.stats.sails})`);
check(res.fullA.stats.smoke >= (phone ? 5 : 5), `smoke on the Mint ×3, the Farm, the camp (${res.fullA.stats.smoke})`);
check(res.fullA.stats.embers >= 3 && res.fullA.stats.cues >= 5, `embers ${res.fullA.stats.embers}, lamps / hoists / fires ${res.fullA.stats.cues}`);
check(res.moves, 'full motion: the picture moves between two times');
check(res.pure, 'full motion: the same time gives the same picture, to the pixel (no state, no chance)');
check(res.reducedStill, 'reduced motion: one still picture whatever the clock');
check(res.reducedA.stats.sails === 1 && res.reducedA.stats.bits === 0 && res.reducedA.stats.embers === 0, 'reduced motion: sails at rest, no bits, no embers');
check(res.off.n === 0 && res.offDiffers, 'Effects off: nothing painted (the still picture alone)');
check(res.msPerFrame < 4, `a frame of all 19 buildings: ${res.msPerFrame.toFixed(3)} ms (this sheet shows every kind at once)`);
if (opt.shots) for (const [name, file] of [['fullA', 'full-a'], ['fullB', 'full-b'], ['reducedA', 'reduced'], ['off', 'off']]) {
  const url = await page.evaluate(n => globalThis.__shots[n], name);
  writeFileSync(`${opt.shots}/${TAG}-${file}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
check(problems.length === 0, `no console or page error (${problems.length}${problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''})`);
const failed = checks.filter(c => !c.ok).length;
if (opt.shots) writeFileSync(`${opt.shots}/${TAG}.json`, JSON.stringify({ tag: TAG, size: opt.size, checks, problems, res: { ...res } }, null, 2));
await context.close(); await browser.close();
console.log(failed ? `${failed} check(s) FAILED` : `all ${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
