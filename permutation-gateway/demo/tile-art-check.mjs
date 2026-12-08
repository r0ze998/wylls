#!/usr/bin/env node
// tile-art: the looks of the ground in the built demo (headless Chromium, muted; the Pages host name routed in the
// browser as path-tiles-check.mjs; no socket, no key, no network). For each window size (1440x900 and 390x844) it
// joins twice — with the looks and with ?tileart=off — and for each: screenshots the home view, a wider view and, with
// the looks, the nearest land of every biome the viewer has in sight; measures the frame rate and the map's own draw
// time while panning over the home province. Checks: every look sprite the page asked for loaded (and none is asked
// with ?tileart=off), no console / page / HTTP error, the world's summary is the same with or without the looks.
//
//   node tile-art-check.mjs [--dir dist] [--shots DIR] [--lang en] [--nation 1] [--fps-secs 5] [--sizes 1440x900,390x844] [--page index.html]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { biomeAt, BIOMES } from '../../permutation-server/web/frontier/map/tilelook.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, lang: { type: 'string', default: 'en' },
  nation: { type: 'string', default: '1' }, 'fps-secs': { type: 'string', default: '5' }, sizes: { type: 'string', default: '1440x900,390x844' },
  turns: { type: 'string', default: '6' },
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

async function session(size, off, spectate = false) {
  const [width, height] = size.split('x').map(Number), phone = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  const page = await context.newPage();
  const problems = [], art = new Map();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { const u = r.url(); if (/\/art\/looks\//.test(u)) art.set(u, r.status()); else if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${u}`); });
  await page.goto(base + `frontier/${spectate ? 'spectate' : 'index'}.html?lang=${opt.lang}${off ? '&tileart=off' : ''}`);
  if (!spectate) {
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me != null)) break; }
  } else await page.waitForFunction(() => !!globalThis.__wyllsDemo?.modules?.['map/fmap.mjs'], null, { timeout: 60_000 });
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; globalThis.__taDraw = { n: 0, ms: 0 }; P.draw = function (...a) { globalThis.__taMap = this; const t = performance.now(); const r = d.apply(this, a); globalThis.__taDraw.n++; globalThis.__taDraw.ms += performance.now() - t; return r; }; });
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(3500);
  const sum = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), g = live.goal(), s = live.summary(); return { turn: g?.turn ?? s.turn, player: g?.player ?? null, village: s.me?.village ?? null, stores: s.me?.stores ?? null, sites: g?.economy?.sites?.map(s => s.share) ?? null, castles: g?.castles?.length ?? null }; });
  const tag = `${spectate ? 'spectate-' : ''}${size}-${off ? 'off' : 'on'}`;
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${name}-${tag}.png` }); };
  // (the viewer's own village; a spectator has none: the middle of the world)
  const home = await page.evaluate(async () => { const me = (await globalThis.__wyllsDemo.world()).summary().me, v = me?.village; if (!v) return { q: 0, r: 0 }; const h = globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(v[0], v[1], v[2]); return { q: h.q, r: h.r }; });
  // the whole page as a person sees it first, then the map alone (the cards and notices closed: what is under them)
  await shot('00-as-opened');
  for (let i = 0; i < 6; i++) { const b = page.locator('[data-act="feed-dismiss"]:visible, [data-act="drawer-close"]:visible, [data-act="hand-close"]:visible').first(); if (!(await b.count())) break; await b.click({ timeout: 2000 }).catch(() => {}); await sleep(250); }
  await page.getByRole('button', { name: 'Fold', exact: true }).first().click({ timeout: 2000 }).catch(() => {});
  const flyHex = async (q, r, zoom) => {
    await page.evaluate(([q, r, zoom]) => { const w = globalThis.__wyllsDemo.modules['../map.mjs'].project(q, r); globalThis.__taMap.setView({ x: w.x, y: w.y, zoom }, { ms: 0 }); }, [q, r, zoom]);
    await sleep(2200);
  };
  const zNear = phone ? 0.75 : 1.0, zWide = phone ? 0.42 : 0.55;
  await flyHex(home.q, home.r, zNear); await shot('01-home');
  await flyHex(home.q, home.r, zWide); await shot('02-wide');
  // the nearest tile of every biome (the same pure function the page uses), near and wide: both sessions shoot the same places
  const spots = {};
  for (const b of BIOMES) {
    let best = null;
    for (let d = 0; d <= (spectate ? 16 : 40) && !best; d++) for (let dq = -d; dq <= d && !best; dq++) for (let dr = Math.max(-d, -dq - d); dr <= Math.min(d, -dq + d) && !best; dr++) {
      if (Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) !== d) continue;
      // (a tile well inside its region: its neighbours two away are the same biome)
      const q = home.q + dq, r = home.r + dr;
      if (biomeAt(q, r) === b && [[2, 0], [-2, 0], [0, 2], [0, -2], [2, -2], [-2, 2]].every(([a, c]) => biomeAt(q + a, r + c) === b)) best = { q, r, d };
    }
    if (best) { spots[b] = best; await flyHex(best.q, best.r, zNear); await shot(`03-${b}`); }
  }
  const out = { sum, problems, art, spots };
  await flyHex(home.q, home.r, phone ? 0.7 : 0.9);
  const runs = [];
  for (let k = 0; k < 3; k++) runs.push(await page.evaluate(secs => new Promise(res => { const m = globalThis.__taMap, v0 = { ...m.cam.view ?? {} }; let n = 0; const t0 = performance.now(), d0 = { ...globalThis.__taDraw }; const f = () => { n++; const dt = performance.now() - t0; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* the view as it is */ } if (dt < secs * 1000) requestAnimationFrame(f); else { const d = globalThis.__taDraw; res({ fps: Math.round(n / (dt / 1000) * 10) / 10, draw: Math.round((d.ms - d0.ms) / Math.max(1, d.n - d0.n) * 100) / 100 }); } }; requestAnimationFrame(f); }), Number(opt['fps-secs'])));
  runs.sort((a, b) => a.fps - b.fps);
  out.fps = runs[1].fps; out.draw = runs.map(r => r.draw).sort((a, b) => a - b)[1]; out.runs = runs;
  say(`${tag}: turn ${sum.turn}; fps panning over home: median ${out.fps} (${runs.map(r => r.fps).join(' ')}); map draw ${out.draw} ms a frame; look sprites asked ${art.size}; biomes near home ${JSON.stringify(Object.fromEntries(Object.entries(spots).map(([k, v]) => [k, v.d])))}`);
  await context.close();
  return out;
}
const report = { sizes: {}, fails };
for (const size of opt.sizes.split(',')) {
  const on = await session(size, false), off = await session(size, true);
  // (the spectator sees all the land: every biome in one picture)
  const son = await session(size, false, true), soff = await session(size, true, true);
  check(son.problems.length === 0 && soff.problems.length === 0, `${size}: no errors on the spectator's page (${[...son.problems, ...soff.problems].slice(0, 3).join(' | ')})`);
  check(son.art.size > 0 && [...son.art.values()].every(s => s === 200) && soff.art.size === 0, `${size}: spectator: look sprites asked ${son.art.size}, all 200; none with ?tileart=off (${soff.art.size})`);
  check(on.problems.length === 0, `${size}: no errors with the looks (${on.problems.slice(0, 3).join(' | ')})`);
  check(off.problems.length === 0, `${size}: no errors with ?tileart=off (${off.problems.slice(0, 3).join(' | ')})`);
  check(on.art.size > 0 && [...on.art.values()].every(s => s === 200), `${size}: look sprites asked ${on.art.size}, all 200`);
  check(off.art.size === 0, `${size}: ?tileart=off asks for no look sprite (${off.art.size})`);
  // (the demo's clock is the wall clock: when the two sessions read on either side of a turn's end, only what a turn does not move is compared)
  const still = x => JSON.stringify(on.sum.turn === off.sum.turn ? x : { player: x.player, village: x.village, castles: x.castles });
  check(Math.abs(on.sum.turn - off.sum.turn) <= 1 && still(on.sum) === still(off.sum), `${size}: the same world with or without the looks (${JSON.stringify(on.sum)} vs ${JSON.stringify(off.sum)})`);
  report.sizes[size] = { fpsOn: on.fps, fpsOff: off.fps, drawMsOn: on.draw, drawMsOff: off.draw, spectatorFpsOn: son.fps, spectatorFpsOff: soff.fps, spectatorDrawMsOn: son.draw, spectatorDrawMsOff: soff.draw, sprites: on.art.size, spectatorSprites: son.art.size, spots: on.spots };
}
say(JSON.stringify(report));
if (opt.shots) writeFileSync(`${opt.shots}/report.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
