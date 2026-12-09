#!/usr/bin/env node
// tiles-all: the tile drafts together in the built demo (#608 tile-art, #609 tile-props, #607 tile-edges, #610 tile-paths)
// — headless Chromium, muted (--mute-audio through muted(), and the game's own mute set before it loads); the Pages
// host name routed in the browser as tile-art-check.mjs (no socket, no key, no network).
// Configs (one join each, same nation, same turns): main (--main-dir, the build to compare with), all-off (?tiles=off),
// each feature alone (the other switches off), all on, and all on with Effects off + reduced motion. For each: stills
// of the home view (near and normal zoom) and of the nearest biome land, the frame rate panning over home (median of
// --runs; --throttle N = CPU N× slower through CDP), and the world's summary — which must be the same in every config.
//
//   node tiles-all-check.mjs [--dir dist] [--main-dir <main dist>] [--shots DIR] [--sizes 1440x900,390x844] [--runs 5]
//                            [--throttle 4] [--configs main,off,art,props,edges,paths,fx,water,nowater,nosea,all,calm] [--spectate] [--turns 6]
//                            [--biomes sand,snow] (fly to the nearest land of each: under fog unless surveyed — off by default)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { biomeAt } from '../../permutation-server/web/frontier/map/tilelook.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, 'main-dir': { type: 'string' }, shots: { type: 'string' },
  lang: { type: 'string', default: 'en' }, nation: { type: 'string', default: '1' }, sizes: { type: 'string', default: '1440x900,390x844' },
  runs: { type: 'string', default: '5' }, 'fps-secs': { type: 'string', default: '4' }, throttle: { type: 'string', default: '1' },
  configs: { type: 'string', default: 'main,off,art,props,edges,paths,all,calm' }, spectate: { type: 'boolean', default: false },
  turns: { type: 'string', default: '6' }, biomes: { type: 'string', default: '' },
} });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const ALL_OFF = { tileart: 'off', tileprops: 'off', edges: 'off', pathvariety: 'off', tilefx: 'off', tilefields: 'off', tilewater: 'off', tilesea: 'off', tileweather: 'off' };
const only = k => Object.entries(ALL_OFF).filter(([n]) => n !== k).map(([n, v]) => `&${n}=${v}`).join('');
const CONFIGS = {
  main: { label: 'main', qs: '', main: true }, main2: { label: 'main (2nd run, control)', qs: '', main: true }, off: { label: 'tiles-all, ?tiles=off', qs: '&tiles=off' },
  art: { label: 'tile-art only', qs: only('tileart') }, props: { label: 'tile-props only', qs: only('tileprops') },
  edges: { label: 'tile-edges only', qs: only('edges') }, paths: { label: 'tile-paths only', qs: only('pathvariety') },
  fx: { label: 'tile-fx only', qs: only('tilefx') },
  // (tile-fields-biome: the biome fields ride on tile-art's looks — `nofields` is everything on but them)
  nofields: { label: 'tiles-all, ?tilefields=off', qs: '&tilefields=off' },
  // (tile-water: the water's looks alone — its props ride the props switch, its effects tile-fx's —, and tiles-all without it)
  water: { label: 'tile-water only', qs: only('tilewater') }, nowater: { label: 'tiles-all without tile-water (?tilewater=off)', qs: '&tilewater=off' },
  // (demo-sea: everything but the sea past the land and its river)
  nosea: { label: 'without the sea and river (?tilesea=off)', qs: '&tilesea=off' },
  weather: { label: 'tile-weather only', qs: only('tileweather') },
  all: { label: 'tiles-all, everything on', qs: '' }, calm: { label: 'tiles-all, Effects off + reduced motion', qs: '', calm: true },
};
const pre = '/wylls/', base = `https://r0ze998.github.io${pre}`, hostOrigin = new URL(base).origin;
const router = dir => async r => {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) return r.abort('blockedbyclient');
  const root = resolve(dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, body: 'not found' });
};
const browser = await chromium.launch(muted({ headless: true }));

async function session(size, name, spectate) {
  const c = CONFIGS[name], [width, height] = size.split('x').map(Number), phone = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: c.calm ? 'reduce' : 'no-preference' });
  // (the game's own mute, before anything of it runs: fx/audio.mjs MUTE_KEY — owner 12-08 20:12 "open the game muted")
  await context.addInitScript(() => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); } catch { /* no storage */ } });
  await context.route('**/*', router(c.main ? opt['main-dir'] : opt.dir));
  const page = await context.newPage();
  const problems = [], art = { looks: 0, tileprops: 0, paths: 0, water: 0, rivers: 0 };
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { const u = r.url(); for (const k of Object.keys(art)) if (u.includes(`/art/${k}/`)) art[k]++; if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${u}`); });
  if (Number(opt.throttle) > 1) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt.throttle) }); }
  await page.goto(base + `frontier/${spectate ? 'spectate' : 'index'}.html?lang=${opt.lang}${c.qs}`);
  if (!spectate) {
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 120_000 });
    await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 60_000 });
    for (let i = 0; i < 240; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me != null)) break; }
  } else await page.waitForFunction(() => !!globalThis.__wyllsDemo?.modules?.['map/fmap.mjs'], null, { timeout: 120_000 });
  if (c.calm) await page.evaluate(() => { const F = globalThis.__wyllsDemo.modules['fstate.mjs']?.FS; if (F?.ui) F.ui.effects = 'off'; });
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; globalThis.__taDraw = { n: 0, ms: 0 }; P.draw = function (...a) { globalThis.__taMap = this; const t = performance.now(); const r = d.apply(this, a); globalThis.__taDraw.n++; globalThis.__taDraw.ms += performance.now() - t; return r; }; });
  for (let t = 0; t < Number(opt.turns) - 1; t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  // (the world's summary is read in the same synchronous step as the last skip: stores trickle in with the wall clock
  //  inside a turn, so a read seconds later differs by a unit between any two runs — main against main too)
  const sum = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); globalThis.__wyllsDemo.skip(12_000); const g = live.goal?.(), s = live.summary(); return { turn: g?.turn ?? s.turn, player: g?.player ?? null, village: s.me?.village ?? null, stores: s.me?.stores ?? null, sites: g?.economy?.sites?.map(x => x.share) ?? null, castles: g?.castles?.length ?? null, camps: live.camps ? live.camps().length : null }; });
  await sleep(4000);
  const tag = `${spectate ? 'spectate-' : ''}${size}-${name}`;
  const shot = async n => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${n}-${tag}.png` }); };
  const home = await page.evaluate(async () => { const me = (await globalThis.__wyllsDemo.world()).summary().me, v = me?.village; if (!v) return { q: 0, r: 0 }; const h = globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(v[0], v[1], v[2]); return { q: h.q, r: h.r }; });
  await shot('00-as-opened');
  for (let i = 0; i < 6; i++) { const b = page.locator('[data-act="feed-dismiss"]:visible, [data-act="drawer-close"]:visible, [data-act="hand-close"]:visible').first(); if (!(await b.count())) break; await b.click({ timeout: 2000 }).catch(() => {}); await sleep(250); }
  await page.getByRole('button', { name: 'Fold', exact: true }).first().click({ timeout: 2000 }).catch(() => {});
  const flyHex = async (q, r, zoom) => { await page.evaluate(([q, r, zoom]) => { const w = globalThis.__wyllsDemo.modules['../map.mjs'].project(q, r); globalThis.__taMap.setView({ x: w.x, y: w.y, zoom }, { ms: 0 }); }, [q, r, zoom]); await sleep(Number(opt.throttle) > 1 ? 4500 : 2500); };
  const zNear = phone ? 0.75 : 1.0, zNormal = phone ? 0.55 : 0.72;
  if (!spectate) {
    await page.waitForFunction(() => !document.querySelector('.turn-banner:not([hidden]), [data-banner="turn"]:not([hidden])'), null, { timeout: 8000 }).catch(() => {});
    await flyHex(home.q, home.r, zNear); await sleep(2500); await shot('01-home');
    await flyHex(home.q, home.r, zNormal); await shot('02-normal');
    for (const b of opt.biomes.split(',').filter(Boolean)) {
      let best = null;
      for (let d = 0; d <= 30 && !best; d++) for (let dq = -d; dq <= d && !best; dq++) for (let dr = Math.max(-d, -dq - d); dr <= Math.min(d, -dq + d) && !best; dr++) {
        if (Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) !== d) continue;
        const q = home.q + dq, r = home.r + dr;
        if (biomeAt(q, r) === b && [[2, 0], [-2, 0], [0, 2], [0, -2], [2, -2], [-2, 2]].every(([a, e]) => biomeAt(q + a, r + e) === b)) best = { q, r };
      }
      if (best) { await flyHex(best.q, best.r, zNormal); await shot(`03-${b}`); }
    }
    await flyHex(home.q, home.r, phone ? 0.7 : 0.9);
  } else {
    await shot('01-spectate');
    // (the win paths' buildings stand round castles and work sites: no fog for a spectator — the top work site and the first castle, normal zoom)
    const spots = await page.evaluate(async () => { const g = (await globalThis.__wyllsDemo.world()).goal?.(), hex = x => (x && Number.isInteger(x.tile) ? globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(x.p, x.q, x.tile) : null); const sites = [...(g?.economy?.sites ?? [])].sort((a, b) => (b.share ?? 0) - (a.share ?? 0)); const castles = g?.goal?.castles ?? g?.castles ?? []; return [['site', hex(sites[0])], ['castle', hex(castles[0])]].filter(([, h]) => h).map(([k, h]) => [k, h.q, h.r]); });
    for (const [k, q, r] of spots) { await flyHex(q, r, zNormal); await shot(`04-path-${k}`); }
  }
  const runs = [];
  for (let k = 0; k < Number(opt.runs); k++) runs.push(await page.evaluate(secs => new Promise(res => { const m = globalThis.__taMap, v0 = { ...m?.cam?.view ?? {} }; let n = 0; const t0 = performance.now(), d0 = { ...globalThis.__taDraw }; const f = () => { n++; const dt = performance.now() - t0; try { if (m && Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* as it is */ } if (dt < secs * 1000) requestAnimationFrame(f); else { const d = globalThis.__taDraw; res({ fps: Math.round(n / (dt / 1000) * 10) / 10, draw: Math.round((d.ms - d0.ms) / Math.max(1, d.n - d0.n) * 100) / 100 }); } }; requestAnimationFrame(f); }), Number(opt['fps-secs'])));
  const med = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const out = { name, label: c.label, sum, problems, art, fps: med(runs.map(r => r.fps)), draw: med(runs.map(r => r.draw)), runs };
  if (problems.length) say(`${tag} problems: ${problems.slice(0, 5).join(' | ')}`);
  say(`${tag}: turn ${sum.turn}; fps median ${out.fps} (${runs.map(r => r.fps).join(' ')}); draw ${out.draw} ms; art asked ${JSON.stringify(art)}; problems ${problems.length}`);
  await context.close();
  return out;
}
const report = { throttle: Number(opt.throttle), runs: Number(opt.runs), sizes: {}, fails };
const names = opt.configs.split(',').filter(n => CONFIGS[n] && (!CONFIGS[n].main || opt['main-dir']));
for (const size of opt.sizes.split(',')) {
  const got = {};
  for (const n of names) got[n] = await session(size, n, false);
  if (opt.spectate) for (const n of names.filter(n => ['main', 'off', 'all'].includes(n))) got[`spectate-${n}`] = await session(size, n, true);
  for (const [n, o] of Object.entries(got)) check(o.problems.length === 0, `${size} ${n}: no page / console / HTTP error (${o.problems.slice(0, 3).join(' | ')})`);
  const players = Object.entries(got).filter(([n]) => !n.startsWith('spectate-'));
  // exact: turn, player, village, sites, castles, camps; stores within one unit each (they trickle in with the wall
  // clock inside a turn — the main-vs-main2 control shows the same spread; the demo's clock cannot be stopped at one point)
  const ref = players[0][1].sum, fixed = x => JSON.stringify({ ...x, stores: null });
  const near = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1);
  for (const [n, o] of players) check(fixed(o.sum) === fixed(ref) && near(o.sum.stores, ref.stores), `${size} ${n}: the same world at the same turn as ${players[0][0]} (stores ±1; ${JSON.stringify(o.sum)})`);
  if (got.main && got.main2) say(`${size} control main vs main2: stores ${JSON.stringify(got.main.sum.stores)} vs ${JSON.stringify(got.main2.sum.stores)} (${JSON.stringify(got.main.sum.stores) === JSON.stringify(got.main2.sum.stores) ? 'same' : 'differ'})`);
  if (got.off) check(got.off.art.looks === 0 && got.off.art.tileprops === 0 && got.off.art.water === 0, `${size}: ?tiles=off asks for no look / prop / water sprite (${JSON.stringify(got.off.art)})`);
  if (got.nosea) check(!got.nosea.art.rivers && got.nosea.art.looks > 0, `${size}: ?tilesea=off asks for no river sprite, the rest as before (${JSON.stringify(got.nosea.art)})`);
  if (got.off) check(!got.off.art.rivers, `${size}: ?tiles=off asks for no river sprite either`);
  if (got.nowater) check(got.nowater.art.water === 0 && got.nowater.art.looks > 0, `${size}: ?tilewater=off asks for no water sprite, the rest as before (${JSON.stringify(got.nowater.art)})`);
  if (got.water) check(got.water.art.water > 0 && got.water.art.looks === 0 && got.water.art.tileprops === 0, `${size}: tile-water alone asks for water sprites only (${JSON.stringify(got.water.art)})`);
  if (got.all) check(got.all.art.looks > 0 && got.all.art.tileprops > 0 && got.all.art.water > 0, `${size}: everything on asks for look, prop and water sprites (${JSON.stringify(got.all.art)})`);
  report.sizes[size] = Object.fromEntries(Object.entries(got).map(([n, o]) => [n, { label: o.label, fps: o.fps, draw: o.draw, runs: o.runs, art: o.art, sum: o.sum }]));
}
say(JSON.stringify(report));
if (opt.shots) writeFileSync(`${opt.shots}/report.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
