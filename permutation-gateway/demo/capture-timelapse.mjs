#!/usr/bin/env node
// Full-map timelapse of one real idle game: six nations, the demo's own AI and rules.
// Territory colour only — no text, no HUD, no units. 60 fps, exactly TIMELAPSE_S seconds.
//
//   node capture-timelapse.mjs [--out trailer-out] [--turns 180]
import { spawn } from 'node:child_process';
import { mkdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { ringProvinces, wedgeOf, tileHex, PROVINCE_TILES } from '../../permutation-server/web/frontier/fgeo.mjs';
import { project, hexPoints } from '../../permutation-server/web/map.mjs';
import { NATION_LAND } from '../../permutation-server/web/frontier/palette.mjs';
import { simulate } from './src/trailer/sim-timelapse.mjs';

const TIMELAPSE_S = 22;
const FPS = 60;
const SHARE = 15 * 1024 * 1024;

const { values: opt } = parseArgs({ options: {
  out: { type: 'string', default: 'trailer-out' },
  turns: { type: 'string', default: '180' },
  nation: { type: 'string', default: '3' },
  chrome: { type: 'string', default: process.env.CHROME_PATH || '/usr/local/bin/google-chrome' },
} });

const outDir = resolve(opt.out);
await mkdir(outDir, { recursive: true });
console.log('timelapse: simulating…');
const sim = await simulate({ turns: Number(opt.turns) || 180, nation: Number(opt.nation) || 0 });
console.log(`timelapse: ${sim.turns} turns, ${sim.flips.length} castle flips, result ${JSON.stringify(sim.result)}`);
for (const f of sim.flips) console.log(`  t${f.turn} ${f.castle}: ${f.from} → ${f.to}`);

const provinces = [];
for (let d = 0; d <= 2; d++) for (const pr of ringProvinces(d)) {
  const nation = wedgeOf(pr.p, pr.q);
  const polys = [];
  for (let i = 0; i < PROVINCE_TILES; i++) {
    const h = tileHex(pr.p, pr.q, i);
    if (!h) continue;
    const c = project(h.q, h.r);
    polys.push(hexPoints(c.x, c.y, 0));
  }
  provinces.push({ p: pr.p, q: pr.q, nation, polys });
}
const pack = {
  colors: NATION_LAND,
  seconds: TIMELAPSE_S,
  provinces,
  snaps: sim.snaps.map(s => ({
    castles: s.castles.map(c => [c.p, c.q, c.holder ?? c.nation]),
    owners: s.territory.map(pv => [pv.p, pv.q, pv.owners]),
  })),
};

const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#1a1410}canvas{display:block}</style><canvas id="c" width="1920" height="1080"></canvas><script>
const PACK = ${JSON.stringify(pack)};
const cvs = document.getElementById('c'), g = cvs.getContext('2d');
const W = 1920, H = 1080;
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (const pr of PACK.provinces) for (const poly of pr.polys) for (const [x, y] of poly) {
  if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
}
const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
const fit = Math.min(W * 0.96 / (maxX - minX), H * 0.96 / (maxY - minY));
const rgb = PACK.colors.map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
const PAPER = [228, 211, 176];
const CROWN = [176, 146, 98];
const mix = (a, b, u) => a.map((v, i) => Math.round(v + (b[i] - v) * u));
const css = c => 'rgb(' + c.join(',') + ')';
function holder(snap, p, q) {
  const row = snap.castles.find(c => c[0] === p && c[1] === q);
  return row ? row[2] : null;
}
function owned(snap, p, q, tile) {
  const row = snap.owners.find(o => o[0] === p && o[1] === q);
  const n = row ? row[2][tile] : 255;
  return n >= 0 && n < 6 ? n : null;
}
function path(poly) {
  g.beginPath();
  poly.forEach(([x, y], k) => k ? g.lineTo(x, y) : g.moveTo(x, y));
  g.closePath();
}
function grow(poly, s) {
  let sx = 0, sy = 0;
  for (const [x, y] of poly) { sx += x; sy += y; }
  sx /= poly.length; sy /= poly.length;
  return poly.map(([x, y]) => [sx + (x - sx) * s, sy + (y - sy) * s]);
}
function ground(nation, hold) {
  if (hold !== null && hold !== undefined) return rgb[hold];
  if (nation === null || nation === undefined) return CROWN;
  return mix(PAPER, rgb[nation], 0.7);
}
function draw(t) {
  const snaps = PACK.snaps;
  const along = Math.max(0, Math.min(1, t / PACK.seconds));
  // Castle flips sit in the back half of the game. Ease so that stretch is most of the film,
  // and the last seconds rest on the conquered map.
  const eased = 1 - Math.pow(1 - along, 1.25);
  const f = Math.min(0.9999, eased) * (snaps.length - 1);
  const i0 = Math.floor(f), u = f - i0, i1 = Math.min(snaps.length - 1, i0 + 1);
  const z = fit * (1 + 0.05 * along);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#e4d3b0';
  g.fillRect(0, 0, W, H);
  g.setTransform(z, 0, 0, z, W / 2 - cx * z, H / 2 - cy * z);
  g.lineWidth = 2.4;
  g.strokeStyle = 'rgba(70,48,24,0.28)';
  const claims = [];
  for (const pr of PACK.provinces) {
    const h0 = holder(snaps[i0], pr.p, pr.q), h1 = holder(snaps[i1], pr.p, pr.q);
    pr.polys.forEach((poly, tile) => {
      path(poly);
      g.fillStyle = css(mix(ground(pr.nation, h0), ground(pr.nation, h1 ?? h0), u));
      g.fill();
      g.stroke();
      const o0 = owned(snaps[i0], pr.p, pr.q, tile), o1 = owned(snaps[i1], pr.p, pr.q, tile);
      if (o0 === null && o1 === null) return;
      if (h0 !== null && o0 === h0 && (o1 === null || o1 === (h1 ?? h0))) return;
      const c0 = o0 === null ? ground(pr.nation, h0) : rgb[o0];
      const c1 = o1 === null ? ground(pr.nation, h1 ?? h0) : rgb[o1];
      claims.push([poly, mix(c0, c1, u)]);
    });
  }
  for (const [poly, col] of claims) {
    path(grow(poly, 1.22));
    g.fillStyle = css(col);
    g.fill();
  }
}
draw(0);
window.__tl = { draw, seconds: PACK.seconds };
</script>`;

const frames = TIMELAPSE_S * FPS;
const browser = await chromium.launch(muted({ headless: true, executablePath: opt.chrome, args: ['--window-size=1920,1080'] }));
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__tl);
  const out = join(outDir, 'timelapse.mp4');
  const ff = spawn('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-vcodec', 'mjpeg', '-i', 'pipe:0',
    '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-movflags', '+faststart', out,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  ff.stderr.on('data', d => { err += d; });
  const done = new Promise((res, rej) => ff.on('close', c => c === 0 ? res() : rej(new Error(err.slice(-400)))));
  const t0 = Date.now();
  for (let i = 0; i < frames; i++) {
    const t = i / FPS;
    await page.evaluate(tt => window.__tl.draw(tt), t);
    const buf = await page.screenshot({ type: 'jpeg', quality: 84, animations: 'disabled' });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % 120 === 0) console.log(`timelapse: frame ${i}/${frames} ${(Date.now() - t0) / 1000 | 0}s`);
    if (i === 0 || i === Math.round(5 * FPS) || i === Math.round(11 * FPS) || i === Math.round(16 * FPS) || i === frames - 1) {
      const { writeFile } = await import('node:fs/promises');
      await writeFile(join(outDir, `tl-${t.toFixed(0)}.jpg`), buf);
    }
  }
  ff.stdin.end();
  await done;
  let crf = 24;
  let final = out;
  while ((await stat(final)).size > SHARE && crf < 36) {
    crf += 3;
    const smaller = join(outDir, 'timelapse-share.mp4');
    await ffmpeg(['-y', '-loglevel', 'error', '-i', out, '-an', '-c:v', 'libx264', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', smaller]);
    final = smaller;
  }
  if (final !== out) {
    const { rename } = await import('node:fs/promises');
    await rename(final, out);
  }
  const sz = (await stat(out)).size;
  console.log(`timelapse: ${out} ${(sz / 1048576).toFixed(1)} MB, ${frames} frames`);
} finally {
  await browser.close();
}

function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let e = '';
    p.stderr.on('data', d => { e += d; });
    p.on('close', c => c === 0 ? resolve() : reject(new Error(e.slice(-400))));
  });
}
