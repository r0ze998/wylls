#!/usr/bin/env node
// infinite-map (owner r0ze 2026-12-10 10:51, Option A): stills and frame times of the map's surround, before vs after.
// Headless Chromium (muted: --mute-audio + the game's sound and music off) on dist/ routed in the browser (no socket,
// no network). For each screen size, after joining: near (hero zoom on the home), default (the camera as the join
// leaves it), far (the world chart), panned out (a pan pushed far past the open land's edge, as a drag would: the pan's
// limit), and beyond (the farthest zoom out, then panned out). Each state: one still, the camera, and the map's own
// draw time (FrontierMap.draw wrapped) over a short pan wiggle that makes every frame paint.
//
//   node infinite-map-stills.mjs [--dir dist] [--view 1440x900,390x844] [--shots DIR] [--tag before|after] [--query ?tilesea=off]
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, view: { type: 'string', default: '1440x900,390x844' }, shots: { type: 'string', default: '/tmp/im-shots' }, tag: { type: 'string', default: 'now' }, query: { type: 'string', default: '' }, frames: { type: 'string', default: '40' } } });
const say = (...a) => console.log(...a), sleep = ms => new Promise(r => setTimeout(r, ms));
await mkdir(opt.shots, { recursive: true });
const o = 'https://r0ze998.github.io', pre = '/wylls/', root = resolve(opt.dir) + sep;
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) return r.abort('blockedbyclient');
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  return full ? r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) }) : r.fulfill({ status: 404, body: 'not found' });
};
const out = { tag: opt.tag, query: opt.query, views: {} };
const browser = await chromium.launch(muted({ headless: true, channel: 'chromium' }));
try {
  for (const view of opt.view.split(',')) {
    const [width, height] = view.split('x').map(Number), touch = width < 1000;
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { deviceScaleFactor: 2 }), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    // the game's own sound and music off before any script of the page runs (r0ze 12-08: muted twice)
    await ctx.addInitScript(() => { try { localStorage.setItem('wylls-bgm:v1', '{"v":1,"on":false}'); localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); } catch {} const A = globalThis.AudioContext; if (A) A.prototype.resume = function () { return Promise.resolve(); }; HTMLMediaElement.prototype.play = function () { this.muted = true; return Promise.resolve(); }; });
    await ctx.route('**/*', route);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    const press = async (sel, ms = 8000) => { const l = page.locator(sel).first(); try { await l.waitFor({ state: 'visible', timeout: ms }); if (touch) await l.tap({ timeout: 3000 }); else await l.click({ timeout: 3000 }); return true; } catch { return false; } };
    const world = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
    const q = opt.query ? `&${opt.query.replace(/^[?&]/, '')}` : '';
    await page.goto(`${o}${pre}frontier/index.html?lang=en${q}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
    await press('[data-act="pick-faction"] >> nth=0');
    await press('[data-stable="join-go"]:not([disabled])');
    for (let i = 0; i < 160 && !(await world()).me; i++) await sleep(250);
    await sleep(2500);
    await press('[data-act="drawer-close"]', 1500);
    await sleep(1500);
    // time the map's own draw
    await page.evaluate(() => { const m = globalThis.__wyllsMap, d = m.draw.bind(m); globalThis.__imT = []; m.draw = (...a) => { const t = performance.now(); const r = d(...a); globalThis.__imT.push(performance.now() - t); return r; }; });
    const settle = async (ms = 2500) => { await sleep(ms); await page.waitForFunction(() => !globalThis.__wyllsMap.cam.moving, null, { timeout: 8000 }).catch(() => {}); await sleep(600); };
    const measure = async () => page.evaluate(async n => {
      const m = globalThis.__wyllsMap, v0 = { ...m.cam.view };
      globalThis.__imT.length = 0;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; m.cam.view = { ...v0, x: v0.x + Math.cos(a) * 6 / v0.zoom, y: v0.y + Math.sin(a) * 6 / v0.zoom }; m.cam.drawn = { ...m.cam.view }; m.dirty = true; await new Promise(r => requestAnimationFrame(() => r())); }
      m.cam.view = { ...v0 }; m.cam.drawn = { ...v0 }; m.dirty = true;
      await new Promise(r => requestAnimationFrame(() => r()));
      const t = globalThis.__imT.slice(2).sort((a, b) => a - b);
      const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
      return { frames: t.length, median: +(t[Math.floor(t.length / 2)] ?? 0).toFixed(2), p95: +(t[Math.floor(t.length * 0.95)] ?? 0).toFixed(2), max: +(t.at(-1) ?? 0).toFixed(2), heapMiB: mem };
    }, Number(opt.frames));
    const cam = () => page.evaluate(() => { const m = globalThis.__wyllsMap; return { ...m.cam.view, lod: m.lod }; });
    const states = {};
    const shoot = async name => {
      await settle();
      const c = await cam();
      const t = await measure();
      await sleep(400);
      const path = join(opt.shots, `${opt.tag}-${view}-${name}.png`);
      await page.screenshot({ path });
      states[name] = { cam: c, draw: t };
      say(`${view} ${name}: zoom ${c.zoom.toFixed(3)} at ${c.x.toFixed(0)},${c.y.toFixed(0)} lod ${c.lod}; draw median ${t.median} ms p95 ${t.p95} max ${t.max}; heap ${t.heapMiB} MiB`);
    };
    await shoot('default');
    await page.evaluate(() => { const m = globalThis.__wyllsMap; m.home(); m.cam.finish(); m.setView({ zoom: m.cam.view.zoom * 1.7 }); });
    await shoot('near');
    await page.evaluate(() => { const m = globalThis.__wyllsMap; m.worldChart(); });
    await shoot('far');
    // panned out: from the default zoom, a pan pushed 1,000,000 world px east (clamped as a person's pan is)
    await page.evaluate(() => { const m = globalThis.__wyllsMap; m.home(); m.cam.finish(); const z = m.cam.view.zoom * 0.6; m.setView({ x: 1e6, y: m.cam.view.y, zoom: z }, { clamp: true }); });
    await shoot('panned');
    // and south-west
    await page.evaluate(() => { const m = globalThis.__wyllsMap; m.setView({ x: -1e6, y: 1e6 }, { clamp: true }); });
    await shoot('panned-sw');
    // beyond: the farthest zoom out, pushed out the same way
    await page.evaluate(() => { const m = globalThis.__wyllsMap; m.setView({ zoom: 0.0001 }, {}); m.setView({ x: 1e6, y: -1e6 }, { clamp: true }); });
    await shoot('farthest-panned');
    // the minimap at the far view (desktop only shows it by default)
    out.views[view] = { states, errors };
    say(`${view}: page errors ${errors.length}${errors.length ? ' ' + errors.slice(0, 3).join(' | ') : ''}`);
    await ctx.close();
  }
} finally { await browser.close(); }
await writeFile(join(opt.shots, `${opt.tag}-results.json`), JSON.stringify(out, null, 2));
