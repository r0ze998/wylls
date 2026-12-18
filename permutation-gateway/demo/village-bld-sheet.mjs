#!/usr/bin/env node
// village-bld-wire: a contact sheet of the bigger village buildings AS THE MAP DRAWS THEM (map/buildings2.mjs from the built
// demo, headless Chromium, muted, the Pages host routed in the browser — no port, no game page). Rows: the six kinds;
// columns: tier 1 / 2 / 3 at the page's normal zoom (u = 44 × 1.15) on a grass hex, own (gold ring + blue pennant) and
// another nation's (red pennant); then the village growth stages 1–4; then the old code art for comparison.
//   node village-bld-sheet.mjs [--dir dist] [--out sheet.png] [--zoom 1.15] [--placeholder]
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, out: { type: 'string', default: 'village-bld-sheet.png' }, zoom: { type: 'string', default: '1.15' }, placeholder: { type: 'boolean', default: false } } });
const pre = '/wylls/', base = `https://r0ze998.github.io${pre}`, hostOrigin = new URL(base).origin;
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) return r.abort('blockedbyclient');
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel === '' || rel === 'sheet.html') return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><body style="margin:0;background:#2b3a2a"><canvas id=c></canvas></body>' });
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, body: 'not found' });
}
const browser = await chromium.launch(muted({ headless: true }));
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1300 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await ctx.route('**/*', route);
const page = await ctx.newPage();
await page.goto(base + 'sheet.html');
const res = await page.evaluate(async ({ base, zoom, placeholder }) => {
  const B2 = await import(base + 'frontier/map/buildings2.mjs');
  const TB = await import(base + 'frontier/map/tilebuild.mjs');
  const art = B2.createBuildings2({ base: new URL('frontier/art/buildings2/', base) });
  if (!placeholder) art.setManifest(await (await fetch(base + 'frontier/art/buildings2/manifest.json')).json());
  const cv = document.getElementById('c'); cv.width = 1500; cv.height = 1300;
  const g = cv.getContext('2d'), u = 44, S = zoom;
  const hex = (x, y, fill) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g.lineTo(x + Math.cos(a) * u, y + Math.sin(a) * u * 0.76); } g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.stroke(); };
  const draw = (pass) => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#2b3a2a'; g.fillRect(0, 0, 1500, 1300);
    g.fillStyle = '#f3e8c8'; g.font = 'bold 16px sans-serif';
    ['tier 1', 'tier 2', 'tier 3', 'tier 1 (other)', 'tier 3 (other)', 'old code art t3'].forEach((t, i) => g.fillText(t, 150 + i * 220, 24));
    TB.BUILDING_KINDS.forEach((kind, r) => {
      const y = 110 + r * 150;
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#f3e8c8'; g.fillText(kind, 10, y);
      [[1, true, 0], [2, true, 0], [3, true, 0], [1, false, 3], [3, false, 3], [3, null, 0]].forEach(([tier, own, faction], c) => {
        const x = 200 + c * 220;
        g.setTransform(S, 0, 0, S, x * (1 - S), y * (1 - S));
        hex(x, y, '#7fa45a');
        if (own === null) TB.paintBuildingCode(g, x, y, u, { kind, level: tier, faction, own: true });
        else art.paint(g, x, y, u, { kind, level: tier, faction, own, at: { hq: c, hr: r } });
      });
    });
    // growth stages (1, 3, 5, 7 buildings) on a village tile
    [1, 3, 5, 7].forEach((count, i) => {
      const x = 200 + i * 300, y = 1130;
      g.setTransform(S, 0, 0, S, x * (1 - S), y * (1 - S));
      for (const [dx, dy] of [[0, 0], [-76.2, 0], [76.2, 0], [-38.1, -50.2], [38.1, -50.2], [-38.1, 50.2], [38.1, 50.2]]) hex(x + dx, y + dy, dx || dy ? '#7fa45a' : '#b9a06a');
      art.growth(g, x, y, u, { count, faction: 0, hq: i, hr: 0 });
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#f3e8c8'; g.fillText(`growth: ${count} building${count > 1 ? 's' : ''}`, x - 70, 1270);
    });
    void pass;
  };
  draw(0); await new Promise(r => setTimeout(r, 1500)); draw(1); await new Promise(r => setTimeout(r, 800)); draw(2);
  return { ...art.stats, manifest: !!art.manifest() };
}, { base, zoom: Number(opt.zoom), placeholder: opt.placeholder });
await page.locator('#c').screenshot({ path: opt.out });
console.log(JSON.stringify(res));
await browser.close();
