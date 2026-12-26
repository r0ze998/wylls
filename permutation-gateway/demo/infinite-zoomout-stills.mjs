#!/usr/bin/env node
// infinite-zoomout (owner r0ze 2026-12-13 08:04): zoomed-out stills of the walletless demo, before vs after — the World
// view (the world chart), the farthest zoom out, zoom 0.55 at the open land's edge; before joining and after joining +
// some turns; the normal demo and ?war=1. Headless Chromium (muted: --mute-audio + the game's sound and music off before
// any script runs) on dist/ routed in the browser (no socket, no network). Also the map's own draw time per state.
//
//   node infinite-zoomout-stills.mjs [--dir dist] [--view 1440x900,390x844] [--shots DIR] [--tag before|after]
//        [--query ',war=1'] [--wait 40] [--cpu 1] [--frames 40]
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, view: { type: 'string', default: '1440x900,390x844' }, shots: { type: 'string', default: '/tmp/imz-shots' }, tag: { type: 'string', default: 'now' }, query: { type: 'string', default: ',war=1' }, wait: { type: 'string', default: '40' }, cpu: { type: 'string', default: '1' }, frames: { type: 'string', default: '40' }, only: { type: 'string', default: '' } } });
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
const out = { tag: opt.tag, cpu: Number(opt.cpu), runs: {} };
const browser = await chromium.launch(muted({ headless: true, channel: 'chromium' }));
try {
  for (const query of opt.query.split(',')) for (const view of opt.view.split(',')) {
    const name = `${query ? query.replace(/=.*/, '') : 'demo'}-${view}`;
    const [width, height] = view.split('x').map(Number), touch = width < 1000;
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { deviceScaleFactor: 2 }), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('wylls-bgm:v1', '{"v":1,"on":false}'); localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); } catch {} const A = globalThis.AudioContext; if (A) A.prototype.resume = function () { return Promise.resolve(); }; HTMLMediaElement.prototype.play = function () { this.muted = true; return Promise.resolve(); }; });
    await ctx.route('**/*', route);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    if (Number(opt.cpu) > 1) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt.cpu) }); }
    const press = async (sel, ms = 8000) => { const l = page.locator(sel).first(); try { await l.waitFor({ state: 'visible', timeout: ms }); if (touch) await l.tap({ timeout: 3000 }); else await l.click({ timeout: 3000 }); return true; } catch { return false; } };
    const world = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
    await page.goto(`${o}${pre}frontier/index.html?lang=en${query ? `&${query}` : ''}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
    await sleep(1500);
    await page.evaluate(() => { const m = globalThis.__wyllsMap, d = m.draw.bind(m); globalThis.__imT = []; m.draw = (...a) => { const t = performance.now(); const r = d(...a); globalThis.__imT.push(performance.now() - t); return r; }; });
    const settle = async (ms = 2500) => { await sleep(ms); await page.waitForFunction(() => !globalThis.__wyllsMap.cam.moving, null, { timeout: 8000 }).catch(() => {}); await sleep(900); };
    const measure = () => page.evaluate(async n => {
      const m = globalThis.__wyllsMap, v0 = { ...m.cam.view };
      globalThis.__imT.length = 0;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; m.cam.view = { ...v0, x: v0.x + Math.cos(a) * 6 / v0.zoom, y: v0.y + Math.sin(a) * 6 / v0.zoom }; m.cam.drawn = { ...m.cam.view }; m.dirty = true; await new Promise(r => requestAnimationFrame(() => r())); }
      m.cam.view = { ...v0 }; m.cam.drawn = { ...v0 }; m.dirty = true;
      await new Promise(r => requestAnimationFrame(() => r()));
      const t = globalThis.__imT.slice(2).sort((a, b) => a - b);
      return { frames: t.length, median: +(t[Math.floor(t.length / 2)] ?? 0).toFixed(2), p95: +(t[Math.floor(t.length * 0.95)] ?? 0).toFixed(2), max: +(t.at(-1) ?? 0).toFixed(2) };
    }, Number(opt.frames));
    const cam = () => page.evaluate(() => { const m = globalThis.__wyllsMap; return { ...m.cam.view, lod: m.lod }; });
    const states = {};
    const shoot = async st => {
      if (opt.only && !opt.only.split(',').includes(st)) return;
      await settle();
      const c = await cam(), t = await measure();
      await sleep(700);
      await page.screenshot({ path: join(opt.shots, `${opt.tag}-${name}-${st}.png`) });
      states[st] = { cam: c, draw: t };
      say(`${name} ${st}: zoomMin ${(await page.evaluate(() => globalThis.__wyllsMap.zoomMin())).toFixed(3)} tools ${await page.evaluate(() => [...document.querySelectorAll('.map-btn[data-map]')].map(b => b.dataset.map).join('/'))}; zoom ${c.zoom.toFixed(3)} at ${c.x.toFixed(0)},${c.y.toFixed(0)} lod ${c.lod}; draw median ${t.median} p95 ${t.p95} max ${t.max}`);
    };
    const views = async when => {
      // (the regional camera, owner r0ze 2026-12-13 10:38: `max` = zoomed out as far as the camera goes; `edge-*` = at that
      //  zoom, a pan pushed 1,000,000 world px out (clamped as a person's pan is); `far` = the farView the opening uses)
      await page.evaluate(() => { const m = globalThis.__wyllsMap; m.setView(m.farView(), {}); m.cam.finish?.(); });
      await shoot(`${when}-world`);
      await page.evaluate(() => { const m = globalThis.__wyllsMap; m.setView({ zoom: 0.0001 }, { clamp: true }); m.cam.finish?.(); });
      await shoot(`${when}-farthest`);
      for (const [name, x, y] of [['edge-e', 1e6, 0], ['edge-w', -1e6, 0], ['edge-n', 0, -1e6], ['edge-s', 0, 1e6]]) {
        await page.evaluate(([x, y]) => { const m = globalThis.__wyllsMap; m.setView({ x, y, zoom: 0.0001 }, { clamp: true }); m.cam.finish?.(); }, [x, y]);
        await shoot(`${when}-${name}`);
      }
      await page.evaluate(() => { const m = globalThis.__wyllsMap; m.setView({ x: 1e6, y: -2e5, zoom: 0.55 }, { clamp: true }); m.cam.finish?.(); });
      await shoot(`${when}-z055-edge`);
      await page.evaluate(() => { const m = globalThis.__wyllsMap; m.setView({ x: -1e6, y: 1e6, zoom: 0.3 }, { clamp: true }); m.cam.finish?.(); });
      await shoot(`${when}-z03-edge`);
    };
    await views('pre');
    await press('[data-act="pick-faction"] >> nth=0');
    await press('[data-stable="join-go"]:not([disabled])');
    for (let i = 0; i < 160 && !(await world()).me; i++) await sleep(250);
    await sleep(Number(opt.wait) * 1000);
    await press('[data-act="drawer-close"]', 1500);
    const w = await world().catch(() => ({}));
    say(`${name}: joined, turn ${w.turn ?? w.bell ?? '?'}`);
    // (r0ze 13:05: the first-village fly-in at the tighter floor — the camera as the join left it — and the minimap's jump)
    await shoot('post-landing');
    if (!opt.only || opt.only.split(',').includes('post-minimap')) {
      const mm = page.locator('#minimap-canvas').first();
      const box = await mm.boundingBox().catch(() => null);
      if (box) { const before = await cam(); await mm.click({ position: { x: box.width * 0.22, y: box.height * 0.3 } }).catch(() => {}); await settle(); const after = await cam(); say(`${name} minimap jump: ${before.x.toFixed(0)},${before.y.toFixed(0)} → ${after.x.toFixed(0)},${after.y.toFixed(0)} zoom ${after.zoom.toFixed(3)}`); await shoot('post-minimap'); }
      else say(`${name} minimap: not on screen at this size`);
    }
    await views('post');
    out.runs[name] = { states, errors };
    say(`${name}: page errors ${errors.length}${errors.length ? ' ' + errors.slice(0, 3).join(' | ') : ''}`);
    await ctx.close();
  }
} finally { await browser.close(); }
await writeFile(join(opt.shots, `${opt.tag}-results.json`), JSON.stringify(out, null, 2));
