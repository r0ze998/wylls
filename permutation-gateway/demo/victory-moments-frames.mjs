#!/usr/bin/env node
// The five victory moments' frames — and the time-up ranking's (judge-lines-d) — as pictures (victory-moments): for each path × nation, src/victorymoment.mjs
// drawVictoryFrame at t = 0.15 / 0.35 / 0.55 / 0.8 / 1 (the FINAL frame — the one the timelapse ends on), in headless
// Chromium (muted), from the source modules (no build). A contact sheet per size; the single final frames as files.
//
//   node victory-moments-frames.mjs --out DIR [--port 41831] [--nations 0,3] [--sizes 1440x900,390x844] [--lang en]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  out: { type: 'string', default: '' }, port: { type: 'string', default: '41831' }, nations: { type: 'string', default: '0,1,2,3,4,5' },
  sizes: { type: 'string', default: '1440x900,390x844' }, lang: { type: 'string', default: 'en' }, ts: { type: 'string', default: '0.15,0.35,0.55,0.8,1' },
} });
if (!opt.out) throw new Error('--out DIR');
mkdirSync(opt.out, { recursive: true });
const REPO = fileURLToPath(new URL('../..', import.meta.url));
const srv = await serveStatic({ dir: REPO, port: Number(opt.port), prefix: '/' });
const browser = await chromium.launch(muted({ headless: true }));
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(`${srv.url}permutation-gateway/demo/package.json`);
const PATHS = ['economy', 'science', 'territory', 'exploration', 'diplomacy', 'ranking'];   // (judge-lines-d: + the time-up ranking)
const ts = opt.ts.split(',').map(Number);
for (const sz of opt.sizes.split(',')) {
  const [w, h] = sz.split('x').map(Number);
  for (const n of opt.nations.split(',').map(Number)) {
    // the contact sheet: a row per path, a column per t (scaled down), and each final frame at full size
    const sheet = await page.evaluate(async ({ w, h, n, PATHS, ts, lang, base }) => {
      const M = await import(`${base}permutation-gateway/demo/src/victorymoment.mjs`);
      const sc = Math.min(1, 300 / w), cw = Math.round(w * sc), ch = Math.round(h * sc);
      const out = document.createElement('canvas'); out.width = cw * ts.length; out.height = ch * PATHS.length;
      const o = out.getContext('2d');
      const finals = {};
      for (const [r, p] of PATHS.entries()) for (const [c, t] of ts.entries()) {
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const x = cv.getContext('2d');
        x.fillStyle = '#7d8a62'; x.fillRect(0, 0, w, h);   // (a map-ish ground under the veil)
        M.drawVictoryFrame(x, p, n, { w, h }, { t, lang, places: [[(n + 1) % 6], [(n + 2) % 6]] });   // (places: the ranking's 2nd / 3rd)
        o.drawImage(cv, c * cw, r * ch, cw, ch);
        if (t === 1) finals[p] = cv.toDataURL('image/png');
      }
      return { sheet: out.toDataURL('image/png'), finals };
    }, { w, h, n, PATHS, ts, lang: opt.lang, base: srv.url });
    const { writeFileSync } = await import('node:fs');
    const save = (f, d) => writeFileSync(`${opt.out}/${f}`, Buffer.from(d.split(',')[1], 'base64'));
    save(`sheet-${sz}-n${n}-${opt.lang}.png`, sheet.sheet);
    for (const [p, d] of Object.entries(sheet.finals)) save(`final-${p}-${sz}-n${n}-${opt.lang}.png`, d);
    console.log(`${sz} nation ${n}: sheet + ${Object.keys(sheet.finals).length} final frames`);
  }
}
await browser.close();
await srv.close?.();
