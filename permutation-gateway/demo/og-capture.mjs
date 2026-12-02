#!/usr/bin/env node
// Capture link-preview (OGP) candidates from the built demo: `node og-capture.mjs --dir dist-pages --out <dir> [--port 41650]`.
// Opens the demo in headless Chromium at 1200×630 (the og:image size), English, picks a nation, starts, and saves
// screenshots of the real map (villages, flag castles, units) as the world runs. The chosen one is committed as
// og-image.png (build.mjs copies it to dist/). Plays only the demo's in-browser sample world: no network, no real key.
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: 'dist-pages' }, out: { type: 'string', default: 'og-shots' }, port: { type: 'string', default: '41650' },
  prefix: { type: 'string', default: '/wylls/' }, nation: { type: 'string', default: '1' }, wait: { type: 'string', default: '45' },
} });
await mkdir(opt.out, { recursive: true });
const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
// the page's own panels over the map (not the map, its labels, castles, camps or travelers)
const CLEAN = '.map-tools, #hud-tl, #feed, #rail, #minimap, #panel, #demo-goal, #demo-trav-list, #hand, #hand-pop, #tabs, #intro, #stale-banner, #error-line, .strip-r';
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('ps-lang', 'en'); } catch {} });
  const page = await ctx.newPage();
  await page.goto(srv.url);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  // (fix-loop43: the page opens under its load cover, src/loadcover.mjs — the pictures are taken once it went)
  await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
  await sleep(1500);
  await page.screenshot({ path: join(opt.out, 'a-picker.png') });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'visible', timeout: 30_000 });
  await go.click();
  await page.locator('#tabs [data-tab="holding"]').first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
  await sleep(3000);
  await page.keyboard.press('Escape').catch(() => {});
  await page.screenshot({ path: join(opt.out, 'b-village.png') });
  await sleep(Number(opt.wait) * 1000);
  await page.keyboard.press('Escape').catch(() => {});
  // 1: the page as a player sees it
  await page.screenshot({ path: join(opt.out, '1-full-ui.png') });
  // 2: the same map with the side panels, cards and buttons hidden (the top bar and the map's own markers stay)
  await page.addStyleTag({ content: `${CLEAN} { visibility: hidden !important; }` });
  await sleep(500);
  await page.screenshot({ path: join(opt.out, '2-map-clean.png') });
  // 3: one step farther out (the mouse wheel over the map), more villages and castles in view
  await page.mouse.move(600, 340);
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 240); await sleep(400); }
  await sleep(1500);
  await page.screenshot({ path: join(opt.out, '3-map-clean-wide.png') });
  console.log(`og-capture: screenshots in ${opt.out}`);
} finally {
  await browser.close();
  await srv.close();
}
