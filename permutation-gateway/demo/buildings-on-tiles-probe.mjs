#!/usr/bin/env node
// buildings-on-tiles (r0ze 2026-12-14 19:28): DIAGNOSIS PROBE. Headless Chromium, MUTED twice (--mute-audio via muted()
// AND the game's own sound / music / chime off + media muted + AudioContext suspended by an init script); the Pages host
// name routed in the browser — no port. Joins, builds every tile building (Farm, Lumber camp, Quarry, Mine, Mint,
// Library) through the world's own order API, steps the clock until each is finished, then for each building's tile:
// was it painted this frame (kind, level, sprite or placeholder, on screen?), what stands on / over it (village, host
// token, flag, name plate), and does it carry a moving effect. Writes <shots>/<tag>-probe.json + stills.
//   node buildings-on-tiles-probe.mjs --dir DIST [--shots DIR] [--size 1440x900] [--lang en] [--mode war|classic] [--tag T]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, size: { type: 'string', default: '1440x900' },
  lang: { type: 'string', default: 'en' }, mode: { type: 'string', default: '' }, tag: { type: 'string', default: '' }, nation: { type: 'string', default: '1' },
  query: { type: 'string', default: '' }, items: { type: 'string', default: '0,1,2,3,4,5' }, perf: { type: 'string', default: '' }, frames: { type: 'string', default: '0' },
} });
const [VW, VH] = opt.size.split('x').map(Number), phone = VW < 700;
const TAG = opt.tag || `${opt.mode || 'default'}-${opt.lang}-${phone ? 'phone' : 'desk'}`;
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
const SOUND_OFF = () => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage */ }
  const P = globalThis.HTMLMediaElement?.prototype;
  if (P) { const play = P.play; P.play = function (...a) { this.muted = true; this.volume = 0; return play.apply(this, a); }; }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = function () { try { this.suspend(); } catch { /* */ } return Promise.resolve(); };
};
const KIND = ['farm', 'lumber', 'quarry', 'mine', 'mint', 'library'];
const browser = await chromium.launch(muted({ headless: true }));
const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: opt.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
await context.addInitScript(SOUND_OFF);
if (opt.dir === 'live') await context.route('**/*', r => (new URL(r.request().url()).origin === hostOrigin ? r.continue() : r.abort('blockedbyclient')));
else await context.route('**/*', route);
const page = await context.newPage();
const problems = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console error: ${m.text()}`); });   // (bldwork-live-anim: console errors too)
const q = new URLSearchParams(opt.query); q.set('lang', opt.lang); if (opt.mode === 'classic') q.set('classic', '1'); if (opt.mode === 'war') q.set('war', '1');
await page.goto(base + `frontier/index.html?${q}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 90_000 });
await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
for (let i = 0; i < 160; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null).catch(() => false)) break; }
await sleep(1500);
const zoom0 = await page.evaluate(() => globalThis.__wyllsMap?.cam?.view?.zoom ?? globalThis.__wyllsMap?.view?.zoom ?? null);
// build each kind once (one order at a time; wait for the queue to take the next)
const orders = [];
for (const item of opt.items.split(',').map(Number)) {
  let r = null;
  for (let tries = 0; tries < 30; tries++) {
    r = await page.evaluate(async item => { const live = await globalThis.__wyllsDemo.world(); try { const x = await live.order('Build', { item }, null); return { ok: !x?.error, code: x?.error ?? null, sub: x?.sub ?? null }; } catch (e) { return { ok: false, code: String(e?.message ?? e).slice(0, 80) }; } }, item);
    if (r.ok || !/QueueFull|Insufficient/.test(r.code ?? '')) break;
    await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150);
  }
  orders.push({ item, kind: KIND[item], ...r });
}
for (let t = 0; t < 30; t++) {
  const pending = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); const pl = live.plots?.(); const now = Number(live.test?.now?.() ?? 0); return (pl?.plots ?? []).some(x => x.copies.some(d => Number(d) > (globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.survey?.chainNow?.() ?? now))); });
  if (!pending) break;
  await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150);
}
await sleep(2500);
for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape').catch(() => {}); await sleep(200); }
for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(400); }
await page.evaluate(() => document.querySelector('.hand [data-act="hand-close"]')?.click());
const panelInfo = await page.evaluate(() => { const p = document.getElementById('panel'); return p ? { ds: { ...p.dataset }, buttons: [...p.querySelectorAll('button')].filter(b => b.offsetParent).slice(0, 8).map(b => [b.dataset.act, b.getAttribute('aria-label'), b.textContent.trim().slice(0, 12)]) } : null; });
say('panel', JSON.stringify(panelInfo));
await sleep(800);
// home view (the page's own fly home), then look at the tiles at the zoom the page has
const fly = (zoomK, want) => page.evaluate(async ([zoomK, want]) => {
  const D = globalThis.__wyllsDemo, M = D.modules, live = await D.world(), v = live.plots?.()?.village, m = globalThis.__wyllsMap;
  if (!v || !m) return;
  const h = M['fgeo.mjs'].tileHex(v.p, v.q, v.tile), w = M['../map.mjs'].project(h.q, h.r), zoom = (m.cam?.view?.zoom ?? 1.2) * zoomK;
  m.setView({ x: w.x, y: w.y, zoom }, { ms: 0 });
  const a = m.project(w.x, w.y), b = m.project(w.x + 100, w.y + 100);
  if (a && b) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100; m.setView({ x: w.x - (want[0] - a.x) / kx, y: w.y - (want[1] - a.y) / ky, zoom }, { ms: 0 }); }
}, [zoomK, want]);
const CLEAR = phone ? [VW / 2, VH * 0.48] : [VW * 0.56, VH * 0.5];
await fly(1, CLEAR);
await sleep(2500);
const look = async () => page.evaluate(async (KIND) => {
  const D = globalThis.__wyllsDemo, M = D.modules, live = await D.world(), pl = live.plots?.(), m = globalThis.__wyllsMap;
  const FS = M['fstate.mjs']?.FS, chainNow = Number(FS?.survey?.chainNow?.() ?? 0);
  const view = m?.cam?.view ?? null, art = globalThis.__wyllsBld2 ?? null;
  const tilebuild = M['map/tilebuild.mjs'] ?? null;
  const proj = (p, q, tile) => { const h = M['fgeo.mjs'].tileHex(p, q, tile), w = M['../map.mjs'].project(h.q, h.r); const s = m.project(w.x, w.y); return { hq: h.q, hr: h.r, wx: w.x, wy: w.y, sx: s?.x, sy: s?.y }; };
  const v = pl?.village ?? null;
  const vs = v ? proj(v.p, v.q, v.tile) : null;
  const toks = (m?.tokens ?? []).map(t => ({ x: t.x, y: t.y, tile: t.tile, character: !!t.character }));
  const spots = art ? [...art.spots.entries()].map(([k, s]) => ({ k, kinds: s.list.map(f => f.kind) })) : [];
  const rows = (pl?.plots ?? []).map(x => {
    const s = proj(x.p, x.q, x.tile), done = x.copies.filter(d => Number(d) <= chainNow).length;
    const onVillage = v && x.p === v.p && x.q === v.q && x.tile === v.tile;
    const dv = vs ? Math.hypot(s.wx - vs.wx, s.wy - vs.wy) : null;
    const tokNear = toks.filter(t => Math.hypot(t.x - s.wx, t.y - s.wy) < 30).length;
    const spot = spots.find(o => { const [a, b] = o.k.split(',').map(Number); return Math.hypot(a - s.wx, b - s.wy) < 30; }) ?? null;
    const onScreen = Number.isFinite(s.sx) && s.sx > 0 && s.sx < innerWidth && s.sy > 0 && s.sy < innerHeight;
    // what DOM card covers its screen spot
    let cover = null; if (onScreen) { const el = document.elementFromPoint(s.sx, s.sy); cover = el && el.tagName !== 'CANVAS' ? (el.className?.toString?.().slice(0, 40) || el.tagName) : null; }
    return { kind: KIND[x.item], item: x.item, at: `${x.p},${x.q},${x.tile}`, terrain: x.terrain, copies: x.copies.length, done, onVillage, distFromVillageWorld: dv && Math.round(dv), screen: onScreen ? [Math.round(s.sx), Math.round(s.sy)] : null, tokenOnTile: tokNear, fx: spot?.kinds ?? [], coveredBy: cover };
  });
  return { zoom: view?.zoom ?? null, village: v, villageScreen: vs && [Math.round(vs.sx), Math.round(vs.sy)], stats: art ? { ...art.stats, manifest: !!art.manifest() } : null, rows, motion: M['fx/motion.mjs']?.motion?.() ?? null, work: globalThis.__wyllsBldWork?.stats?.() ?? null, tilebuildModule: !!tilebuild, effects: FS?.ui?.effects ?? null };
}, KIND);
const before = await look();
if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-home.png` });
if (opt.shots) { await page.addStyleTag({ content: '.toast,.notice,.dcb-rival{visibility:hidden!important}' }).catch(() => {}); await fly(1.8, CLEAR); await sleep(2500); await page.screenshot({ path: `${opt.shots}/${TAG}-close.png`, clip: phone ? { x: 0, y: VH * 0.2, width: VW, height: VH * 0.56 } : { x: CLEAR[0] - 380, y: CLEAR[1] - 260, width: 760, height: 520 } }); await fly(1 / 1.8, CLEAR); await sleep(1500); }
// fx counter over 3 s with the view still (does anything move while you look?)
const fx0 = await page.evaluate(() => globalThis.__wyllsBld2?.stats?.fx ?? null);
await sleep(3000);
const fx1 = await page.evaluate(() => globalThis.__wyllsBld2?.stats?.fx ?? null);
await sleep(5000);
const fx2 = await page.evaluate(() => globalThis.__wyllsBld2?.stats?.fx ?? null);
// a frames strip near the farm when asked
const frames = Number(opt.frames);
if (frames && opt.shots) {
  // (close: the page's zoom × 2, the farm's tile in the clear middle of the map; notices hidden for the strip only)
  await page.addStyleTag({ content: '.toast,.notice,.dcb-rival{visibility:hidden!important}' }).catch(() => {});
  await fly(2, CLEAR); await sleep(2000);
  const farm = (await look()).rows.find(r => r.kind === 'farm' && r.screen);
  const w = phone ? 300 : 360, h = phone ? 260 : 300;
  if (farm) for (let i = 0; i < frames; i++) { await page.screenshot({ path: `${opt.shots}/${TAG}-farm-f${String(i).padStart(2, '0')}.png`, clip: { x: Math.max(0, Math.min(VW - w, farm.screen[0] - w / 2)), y: Math.max(0, Math.min(VH - h, farm.screen[1] - h * 0.55)), width: w, height: h } }); await sleep(150); }
  await fly(0.5, CLEAR);
}
// phone frame time (CPU x N via CDP), the village at the page's zoom, the map panned a little every frame (each frame paints)
let perf = null;
if (opt.perf) {
  await fly(1, CLEAR); await sleep(1500);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt.perf) });
  const runs = [];
  for (let k = 0; k < 3; k++) runs.push(await page.evaluate(secs => new Promise(res => { const m = globalThis.__wyllsMap, v0 = { ...(m.cam?.view ?? {}) }, d = []; let last = performance.now(); const t0 = last; const f = () => { const now = performance.now(); d.push(now - last); last = now; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 20 * Math.sin((now - t0) / 500), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* */ } if (now - t0 < secs * 1000) requestAnimationFrame(f); else { d.shift(); d.sort((a, b) => a - b); res({ mean: Math.round(d.reduce((a, b) => a + b, 0) / d.length * 10) / 10, p95: Math.round(d[Math.floor(d.length * 0.95)] * 10) / 10, n: d.length }); } }; requestAnimationFrame(f); }), 6));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  runs.sort((a, b) => a.mean - b.mean);
  perf = { cpu: Number(opt.perf), median: runs[1], runs, work: await page.evaluate(() => globalThis.__wyllsBldWork?.stats?.() ?? null) };
  say('perf', JSON.stringify(perf));
}
const out = { perf, tag: TAG, size: opt.size, lang: opt.lang, mode: opt.mode || 'default', zoom0, orders, look: before, fxCount: { t0: fx0, t3s: fx1, t8s: fx2 }, problems };
say(JSON.stringify(out, null, 1));
if (opt.shots) writeFileSync(`${opt.shots}/${TAG}-probe.json`, JSON.stringify(out, null, 2));
await context.close(); await browser.close();
