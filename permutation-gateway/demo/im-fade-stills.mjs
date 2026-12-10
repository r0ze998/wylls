#!/usr/bin/env node
// im-fade (owner r0ze 2026-12-11 02:02, Q-IM-2 ★): stills, frame times and a pan-seam check of the unseen sea band's
// outer border, before vs after. Headless Chromium, MUTED (--mute-audio + the game's sound and music off), ONE page at
// a time, on dist/ routed in the browser (no socket, no network). For each screen: after joining, at zoom 0.55 / 1.4 /
// 2.2 the camera is pushed to the north, east, south and west limits of the pan (as a drag would), then the World
// view. Each state: one still, the camera, the map's own draw time (FrontierMap.draw wrapped) over a pan wiggle that
// makes every frame paint. `--seam`: at each edge of zoom 1.4 the ground canvas is read at 8 pans and each picture is
// compared with the first one shifted by the pan: the border must travel with the world (a seam between two tiles'
// bitmaps, or a fade that is not the world position's, shows as a difference). `--only-seam`: no stills, zoom 1.4 only.
//
//   node im-fade-stills.mjs [--dir dist] [--view 1440x900@1,1440x900@2,390x844@3,667x375@2] [--shots DIR] [--tag before|after] [--frames 60] [--seam]
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, view: { type: 'string', default: '1440x900@1,1440x900@2,390x844@3,667x375@2' }, shots: { type: 'string', default: '/tmp/im-fade-shots' }, tag: { type: 'string', default: 'now' }, frames: { type: 'string', default: '60' }, seam: { type: 'boolean', default: false }, 'only-seam': { type: 'boolean', default: false }, zooms: { type: 'string', default: '0.55,1.4,2.2' } } });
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
const out = { tag: opt.tag, views: {} };
const EDGES = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
for (const spec of opt.view.split(',')) {
  // one browser, one page at a time
  const browser = await chromium.launch(muted({ headless: true, channel: 'chromium' }));
  try {
    const [size, dprText] = spec.split('@'), [width, height] = size.split('x').map(Number), dpr = Number(dprText ?? 1), touch = width < 1000;
    const view = `${size}-dpr${dpr}`;
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, ...(touch ? { isMobile: true, hasTouch: true } : {}), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('wylls-bgm:v1', '{"v":1,"on":false}'); localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); } catch {} const A = globalThis.AudioContext; if (A) A.prototype.resume = function () { return Promise.resolve(); }; HTMLMediaElement.prototype.play = function () { this.muted = true; return Promise.resolve(); }; });
    await ctx.route('**/*', route);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    const press = async (sel, ms = 8000) => { const l = page.locator(sel).first(); try { await l.waitFor({ state: 'visible', timeout: ms }); if (touch) await l.tap({ timeout: 3000 }); else await l.click({ timeout: 3000 }); return true; } catch { return false; } };
    const world = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
    await page.goto(`${o}${pre}frontier/index.html?lang=en`);
    // (a phone held sideways is asked to turn upright first: go on sideways, as its button offers)
    if (touch && width > height) await press('text=Continue sideways anyway', 12_000);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
    await press('[data-act="pick-faction"] >> nth=0');
    await press('[data-stable="join-go"]:not([disabled])');
    for (let i = 0; i < 160 && !(await world()).me; i++) await sleep(250);
    await sleep(2500);
    await press('[data-act="drawer-close"]', 1500);
    await sleep(1500);
    await page.evaluate(() => { const m = globalThis.__wyllsMap, d = m.draw.bind(m); globalThis.__imT = []; m.draw = (...a) => { const t = performance.now(); const r = d(...a); globalThis.__imT.push(performance.now() - t); return r; }; });
    const settle = async (ms = 2200) => { await sleep(ms); await page.waitForFunction(() => !globalThis.__wyllsMap.cam.moving, null, { timeout: 8000 }).catch(() => {}); await sleep(600); };
    const measure = async () => page.evaluate(async n => {
      const m = globalThis.__wyllsMap, v0 = { ...m.cam.view };
      globalThis.__imT.length = 0;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; m.cam.view = { ...v0, x: v0.x + Math.cos(a) * 6 / v0.zoom, y: v0.y + Math.sin(a) * 6 / v0.zoom }; m.cam.drawn = { ...m.cam.view }; m.dirty = true; await new Promise(r => requestAnimationFrame(() => r())); }
      m.cam.view = { ...v0 }; m.cam.drawn = { ...v0 }; m.dirty = true;
      await new Promise(r => requestAnimationFrame(() => r()));
      const t = globalThis.__imT.slice(4).sort((a, b) => a - b);
      return { frames: t.length, median: +(t[Math.floor(t.length / 2)] ?? 0).toFixed(2), p95: +(t[Math.floor(t.length * 0.95)] ?? 0).toFixed(2), max: +(t.at(-1) ?? 0).toFixed(2) };
    }, Number(opt.frames));
    const cam = () => page.evaluate(() => { const m = globalThis.__wyllsMap; return { ...m.cam.view, lod: m.lod }; });
    const states = {};
    const shoot = async name => {
      await settle();
      const c = await cam();
      const t = await measure();
      await sleep(500);
      await page.screenshot({ path: join(opt.shots, `${opt.tag}-${view}-${name}.png`) });
      states[name] = { cam: c, draw: t };
      say(`${view} ${name}: zoom ${c.zoom.toFixed(3)} at ${c.x.toFixed(0)},${c.y.toFixed(0)} lod ${c.lod}; draw median ${t.median} ms p95 ${t.p95} max ${t.max}`);
    };
    // the pan seam check: the GROUND canvas (the tilted stage's `#map-ground`, where the land, the sea band and the
    // surround are painted; the flat canvas above it carries only labels) is read at 8 pans; each picture is compared
    // with the first one shifted by the whole number of canvas px that fits best (found, not assumed). A border that
    // travels with the world differs nowhere but by resampling; a seam between two bitmaps or a fade that is not the
    // world position's shows as pixels over 24/255. `varied` / `moved`: the probe's own check (not blank; the pan moved it).
    const seam = async name => {
      const r = await page.evaluate(async () => {
        const m = globalThis.__wyllsMap, cv = m.ground ?? m.canvas, v0 = { ...m.cam.view };
        const W = cv.width, H = cv.height;
        const grab = async dx => {
          m.cam.view = { ...v0, x: v0.x + dx }; m.cam.drawn = { ...m.cam.view }; m.dirty = true;
          for (let i = 0; i < 8; i++) await new Promise(r => requestAnimationFrame(() => r()));
          const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0);
          return g.getImageData(0, 0, W, H).data;
        };
        const a = await grab(0);
        let varied = 0, moved = 0;
        for (let i = 0; i < a.length; i += 4 * 97) if (a[i] !== a[0] || a[i + 1] !== a[1] || a[i + 2] !== a[2]) varied++;
        const diff = (b, s, step) => { let over = 0, worst = 0, n = 0; for (let y = 16; y < H - 16; y += step) for (let x = 16; x < W - 16 - s; x += step) { const i = (y * W + x) * 4, j = (y * W + x + s) * 4; const d = Math.max(Math.abs(b[i] - a[j]), Math.abs(b[i + 1] - a[j + 1]), Math.abs(b[i + 2] - a[j + 2])); if (d > worst) worst = d; if (d > 24) over++; n++; } return { over, worst, n }; };
        let worst = 0, over = 0, n = 0; const shifts = [];
        for (const dx of [3, 7, 12, 20, 33, 47, 60, 80]) {
          const b = await grab(dx / v0.zoom);
          if (dx === 80) for (let i = 0; i < a.length; i += 4 * 97) if (Math.abs(b[i] - a[i]) > 24) moved++;
          let best = 0, bestOver = Infinity;
          for (let s = 0; s <= 400; s++) { const d = diff(b, s, 9); if (d.over < bestOver) { bestOver = d.over; best = s; } }
          const d = diff(b, best, 2);
          shifts.push(best); over += d.over; n += d.n; if (d.worst > worst) worst = d.worst;
        }
        m.cam.view = { ...v0 }; m.cam.drawn = { ...v0 }; m.dirty = true;
        return { canvas: `${W}x${H}`, shifts, samples: n, worst, over, share: +(over / n).toFixed(6), varied, moved };
      });
      states[name].seam = r;
      say(`${view} ${name} pan seam: ground ${r.canvas}, shifts ${r.shifts.join('/')} px, ${r.samples} samples, ${r.over} over 24/255 (${(r.share * 100).toFixed(4)} %), worst ${r.worst}; probe: ${r.varied} varied px, ${r.moved} changed by the pan before shifting back`);
    };
    for (const z of opt.zooms.split(',').map(Number)) for (const [edge, [ex, ey]] of Object.entries(EDGES)) {
      await page.evaluate(([z, ex, ey]) => { const m = globalThis.__wyllsMap; m.home(); m.cam.finish(); m.setView({ zoom: z }); m.cam.finish?.(); m.setView({ x: ex ? ex * 1e6 : 0, y: ey ? ey * 1e6 : 0, zoom: z }, { clamp: true }); }, [z, ex, ey]);
      if (opt['only-seam']) { if (z !== 1.4) continue; await settle(); states[`z${z}-${edge}`] = { cam: await cam() }; await seam(`z${z}-${edge}`); continue; }
      await shoot(`z${z}-${edge}`);
      if (opt.seam && z === 1.4) await seam(`z${z}-${edge}`);
    }
    if (!opt['only-seam']) { await page.evaluate(() => { const m = globalThis.__wyllsMap; m.worldChart(); }); await shoot('world'); }
    out.views[view] = { states, errors };
    say(`${view}: page errors ${errors.length}${errors.length ? ' ' + errors.slice(0, 3).join(' | ') : ''}`);
    await ctx.close();
  } finally { await browser.close(); }
}
await writeFile(join(opt.shots, `${opt.tag}-results.json`), JSON.stringify(out, null, 2));
