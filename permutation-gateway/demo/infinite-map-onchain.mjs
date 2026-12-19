#!/usr/bin/env node
// infinite-map: the ON-CHAIN web page (permutation-server/web/frontier/index.html, the real page, no demo shim) served
// statically on 127.0.0.1:41690 with no herald, no wallet and no chain: it opens its title, then (Enter) the map's
// waiting picture — the open land on the surround — with "Nothing recorded yet." Muted (--mute-audio + game sound off).
// Stills at 1440x900 and 390x844 (the camera cannot leave the waiting picture without a world: far / panned are the
// same picture).
//   node infinite-map-onchain.mjs <web dir> <out dir> <tag> [port, default 41690]
import { chromium } from 'playwright-core';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const [dir, out, tag, port = '41690'] = process.argv.slice(2);
const srv = await serveStatic({ dir, port: Number(port) });
console.log('serving', srv.url);
const browser = await chromium.launch(muted({ headless: true, channel: 'chromium' }));
try {
  for (const [w, h, s] of [[1440, 900, 2], [390, 844, 3]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: s, ...(w < 1000 ? { isMobile: true, hasTouch: true } : {}), locale: 'en-US' });
    await ctx.addInitScript(() => { try { localStorage.setItem('wylls-bgm:v1', '{"v":1,"on":false}'); localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); } catch {} HTMLMediaElement.prototype.play = function () { this.muted = true; return Promise.resolve(); }; });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(String(e)));
    await page.goto(`${srv.url}frontier/index.html?lang=en`);
    await new Promise(r => setTimeout(r, 6000));
    for (const sel of ['text=Enter the Frontier', '[data-act="title-enter"]']) { const l = page.locator(sel).first(); if (await l.isVisible().catch(() => false)) { await l.click().catch(() => {}); break; } }
    await new Promise(r => setTimeout(r, 8000));
    const info = await page.evaluate(() => { const m = globalThis.__wyllsMap; return m ? { view: m.cam.view, lod: m.lod, rings: m.rings } : null; });
    console.log(w, JSON.stringify(info), 'errors', errs.length, errs.slice(0, 2).join(' | '));
    await page.screenshot({ path: `${out}/${tag}-onchain-${w}x${h}-wait.png` });
    if (info) for (const [name, fn] of [['far', 'm.setView({ zoom: 0.0001 })'], ['panned', 'm.setView({ x: 1e6, y: -1e6, zoom: 0.5 }, { clamp: true })']]) {
      await page.evaluate(`(() => { const m = globalThis.__wyllsMap; ${fn}; })()`);
      await new Promise(r => setTimeout(r, 2500));
      await page.screenshot({ path: `${out}/${tag}-onchain-${w}x${h}-${name}.png` });
    }
    await ctx.close();
  }
} finally { await browser.close(); srv.close(); }
