#!/usr/bin/env node
// wyl16-roster-impl: the WYL-16 roster items in the walletless demo (owner r0ze 2026-12-07 Q-W16R-1..9 all ★a), through
// the page's own demo switch (fx/demo.mjs `battle` / `battle-siege`, sample scenes at the viewer's village, the camera
// sent there), frozen on the effects clock (`&fxt=` seconds). Headless Chromium, MUTED twice: `--mute-audio`
// (scripts/browser/muted.mjs) AND the game's own sound off before any script of the page runs (UI sounds `ps-ffx:v1`
// muted, music `wylls-bgm:v1` off, every media element muted, every AudioContext suspended). dist/ is routed inside the
// browser at the Pages host: no socket, no port, every other request refused.
//
//   node wyl16-roster-check.mjs [--dir dist] [--shots DIR] [--view 1440x900,390x844] [--fps]
//
//   R1 LAZY: the battle sheets (art/units/@*/battle_*.webp) and the ram (ram.webp) are not fetched by the page at rest;
//      they are fetched once a battle is staged (the ram only for the siege sample)
//   R2 FRAMES: during the battle the figures are drawn from the battle sheet (strike / hit / fall frames: the page's
//      canvas is asked for cells of a battle_<f>.webp image)
//   R3 SIEGE: the siege sample draws the ram (cells of ram.webp); the plain sample never asks for it
//   R4 REDUCED: with prefers-reduced-motion the scene stands at its result: no streak / hero burst (no particles, no shake)
//   R5 SHAKE: More → settings "Screen shake" has On / Lighter / Off; Lighter is saved (FS.ui.shake 'light') and survives a reload
//   R6 no page error, no request off the host
//   --fps: frames over 5 s of the looping battle sample (rAF intervals), printed (headless: no gate)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' },
  view: { type: 'string', default: '1440x900,390x844' }, at: { type: 'string', default: '2.45,3.6,4.12,4.3,5.0' }, fps: { type: 'boolean', default: false }, only: { type: 'string', default: '' }, cam: { type: 'string', default: '' } } });
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const o = 'https://r0ze998.github.io', pre = '/wylls/', root = resolve(opt.dir) + sep;
const fails = [];
let TAG = '';
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} [${TAG}] ${what}`); if (!ok) fails.push(`[${TAG}] ${what}`); };
const offsite = [];
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  return full ? r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) }) : r.fulfill({ status: 404, body: 'not found' });
};
// the game's own sound off, before the page: UI sounds and music saved off, media elements muted, audio contexts suspended
const SILENCE = () => {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ }
  const AC = globalThis.AudioContext;
  if (AC) globalThis.AudioContext = class extends AC { constructor(...a) { super(...a); try { this.suspend(); } catch { /* */ } } resume() { return Promise.resolve(); } };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) { this.muted = true; this.volume = 0; return play.apply(this, a); };
  // what the canvas is asked to draw from: the battle sheets and the ram (R2, R3)
  globalThis.__drawnFrom = new Set();
  for (const C of [globalThis.CanvasRenderingContext2D, globalThis.OffscreenCanvasRenderingContext2D]) {
    if (!C) continue;
    const di = C.prototype.drawImage;
    C.prototype.drawImage = function (img, ...a) { const s = img?.src; if (s && /\/(battle_\d|ram)\.webp/.test(s)) globalThis.__drawnFrom.add(s.replace(/^.*\/art\/units\//, '')); return di.call(this, img, ...a); };
  }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch(muted({ headless: true, channel: 'chromium' }));
const join1 = async page => {
  await page.goto(`${o}${pre}frontier/index.html?lang=en`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
  await page.locator('[data-act="pick-faction"] >> nth=0').click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 8000 });
  for (let i = 0; i < 160 && !(await page.evaluate(async () => !!(await globalThis.__wyllsDemo.world()).summary().me)); i++) await sleep(250);
  await sleep(1500);
  await page.locator('[data-act="drawer-close"]').first().click({ timeout: 1500 }).catch(() => {});
};
// (--cam <zoom>: the camera on the viewer's village at that zoom, what the page does when it flies to a battle: &fxat= + &fxcam=)
let CAM = '';
const sample = async (page, name, t, extra = '') => {
  await page.goto(`${o}${pre}frontier/index.html?lang=en&fx=${name}${t === null ? '' : `&fxt=${t}`}${extra}${CAM}`);
  await page.waitForFunction(() => !document.getElementById('demo-cover') && !!globalThis.__fx, null, { timeout: 20_000 }).catch(() => {});
  await sleep(2500);
  // (a frozen clock paints once: seek again once the scene's sheets, asked for when it was staged, are here)
  if (t !== null) { await page.evaluate(at => globalThis.__fx?.seek?.(at), t).catch(() => {}); await sleep(900); await page.evaluate(at => globalThis.__fx?.seek?.(at + 0.001), t).catch(() => {}); await sleep(350); }
};
try {
  for (const view of opt.view.split(',')) {
    const [width, height] = view.split('x').map(Number), touch = width < 1000;
    TAG = view;
    const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { deviceScaleFactor: 2 }), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    await ctx.addInitScript(SILENCE);
    await ctx.route('**/*', route);
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(String(e)));
    const got = []; page.on('request', r => { const m = /\/art\/units\/(@[12]x\/(?:battle_\d|ram)\.webp)/.exec(r.url()); if (m) got.push(m[1]); });
    await join1(page);
    if (opt.cam) { const own = await page.evaluate(() => (globalThis.__wyllsMap?.source?.()?.own ?? []).find(h => Number.isInteger(h.tile))); CAM = own ? `&fxat=${own.p},${own.q},${own.tile}&fxcam=${opt.cam}` : ''; }
    check(await page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false), 'the game\'s own sound is off (UI sounds muted, music off)');
    await sleep(3000);
    check(got.length === 0, `R1 nothing of the battle frames or the ram fetched at rest (${got.join(', ') || 'none'})`);
    if (!opt.only || opt.only === 'battle') {
      for (const t of opt.at.split(',').map(Number)) {
        await sample(page, 'battle', t);
        if (opt.shots) await page.screenshot({ path: `${opt.shots}/${view}${opt.cam ? `-cam${opt.cam}` : ''}-battle-t${t}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
      }
      // (and playing on its own clock, as the page plays it: every figure's frame is drawn as it comes)
      await sample(page, 'battle', null, '&fxrate=1'); await sleep(8000);
      const drawn = await page.evaluate(() => [...globalThis.__drawnFrom]);
      check(got.some(g => /battle_\d/.test(g)) && !got.some(g => /ram/.test(g)), `R1 the battle sheets fetched once a battle is staged, the ram not (${[...new Set(got)].join(', ')})`);
      check(drawn.some(d => /battle_0/.test(d)) && drawn.some(d => /battle_2/.test(d)), `R2 both sides' figures drawn from their battle sheets (${drawn.join(', ') || 'none'})`);
      check(!drawn.some(d => /ram/.test(d)), 'R3 the plain battle draws no ram');
    }
    if (!opt.only || opt.only === 'siege') {
      for (const t of [2.2, 2.4, 4.0, 4.3]) {
        await sample(page, 'battle-siege', t);
        if (opt.shots) await page.screenshot({ path: `${opt.shots}/${view}${opt.cam ? `-cam${opt.cam}` : ''}-siege-t${t}.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
      }
      const drawn = await page.evaluate(() => [...globalThis.__drawnFrom]);
      check(drawn.some(d => /ram\.webp/.test(d)), `R3 the siege sample draws the ram (${drawn.join(', ') || 'none'})`);
    }
    // (--only aftermath: the aftermath sample, where a riderless horse stands on a tile — Q-W16R-6 a)
    if (opt.only === 'aftermath') {
      await sample(page, 'aftermath', null); await sleep(2500);
      const drawn = await page.evaluate(() => [...globalThis.__drawnFrom]);
      check(drawn.some(d => /battle_\d/.test(d)), `R2 the aftermath's riderless horse drawn from a battle sheet (${drawn.join(', ') || 'none'})`);
      if (opt.shots) await page.screenshot({ path: `${opt.shots}/${view}${opt.cam ? `-cam${opt.cam}` : ''}-aftermath.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
    }
    if (opt.fps && !touch) {
      await sample(page, 'battle', null, '&fxrate=1');
      const f = await page.evaluate(() => new Promise(res => { const ts = []; const step = t => { ts.push(t); if (t - ts[0] < 5000) requestAnimationFrame(step); else res(ts); }; requestAnimationFrame(step); }));
      const d = f.slice(1).map((t, i) => t - f[i]).sort((a, b) => a - b);
      console.log(`  fps [${view}] battle loop: ${(d.length / ((f.at(-1) - f[0]) / 1000)).toFixed(1)} fps, p50 ${d[d.length >> 1].toFixed(1)} ms, p95 ${d[Math.floor(d.length * 0.95)].toFixed(1)} ms, >50 ms ${d.filter(x => x > 50).length}`);
    }
    // R5 the shake setting's three levels
    if (!touch) {
      await page.goto(`${o}${pre}frontier/index.html?lang=en`);
      await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 20_000 }).catch(() => {});
      await sleep(2500);
      const opened = await page.evaluate(() => { const b = document.querySelector('[data-act="tab"][data-tab="more"], [data-tab="more"]'); b?.click(); return !!b; });
      await sleep(600);
      const levels = await page.evaluate(() => [...document.querySelectorAll('[data-act="fx-shake"]')].map(b => `${b.dataset.v}:${b.textContent.trim()}`));
      check(opened && levels.join(',') === 'on:On,light:Lighter,off:Off', `R5 Screen shake row: ${levels.join(', ') || '(not found)'}`);
      if (opt.shots) await page.locator('[data-act="fx-shake"]').first().scrollIntoViewIfNeeded().catch(() => {}), await page.screenshot({ path: `${opt.shots}/${view}-settings-shake.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
      await page.locator('[data-act="fx-shake"][data-v="light"]').first().click({ timeout: 3000 }).catch(() => {});
      await sleep(400);
      await page.reload(); await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 20_000 }).catch(() => {});
      await sleep(2000);
      const kept = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ps-fui')).map(k => { try { return JSON.parse(localStorage.getItem(k)).shake; } catch { return null; } }));
      check(kept.includes('light'), `R5 Lighter saved and kept over a reload (${kept.join(',')})`);
    }
    check(errors.length === 0, `R6 no page error (${errors.slice(0, 2).join(' | ') || 'none'})`);
    await ctx.close();
    // R4 reduced motion: a fresh context with the system setting
    TAG = `${view} reduced`;
    const rctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { deviceScaleFactor: 2 }), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: 'reduce' });
    await rctx.addInitScript(SILENCE);
    await rctx.route('**/*', route);
    const rp = await rctx.newPage();
    const rerr = []; rp.on('pageerror', e => rerr.push(String(e)));
    await join1(rp);
    await sample(rp, 'battle', 4.12);
    const live = await rp.evaluate(() => { const fx = globalThis.__fx; return { particles: fx?.engine?.particles?.live?.() ?? fx?.stats?.()?.particles ?? null, sx: getComputedStyle(document.documentElement).getPropertyValue('--fx-sx') }; });
    if (opt.shots) await rp.screenshot({ path: `${opt.shots}/${view}-reduced-battle.jpg`, type: 'jpeg', quality: 70, scale: 'css' });
    check(!live.particles && !(Math.abs(parseFloat(live.sx) || 0) > 0), `R4 reduced motion: no particles, no shake (${JSON.stringify(live)})`);
    check(rerr.length === 0, `R6 no page error (${rerr.slice(0, 2).join(' | ') || 'none'})`);
    await rctx.close();
  }
} finally { await browser.close(); }
TAG = 'all';
check(offsite.length === 0, `R6 no request off the host (${offsite.slice(0, 3).join(', ') || 'none'})`);
console.log(fails.length ? `\n${fails.length} check(s) FAILED` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
