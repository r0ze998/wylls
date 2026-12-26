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

function hysteresis(raw, span, lead) {
  const out = [];
  let cur = raw[0];
  for (let i = 0; i < raw.length; i++) {
    const counts = new Map();
    for (let k = i; k < Math.min(raw.length, i + span); k++) {
      const v = raw[k];
      if (!(v >= 0)) continue;
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    let best = cur, bestN = counts.get(cur) ?? 0;
    for (const [v, n] of counts) if (n > bestN) { best = v; bestN = n; }
    if (best !== cur && bestN >= (counts.get(cur) ?? 0) + lead) cur = best;
    out.push(cur ?? -1);
  }
  return out;
}

const mid = poly => {
  let x = 0, y = 0;
  for (const p of poly) { x += p[0]; y += p[1]; }
  return [x / poly.length, y / poly.length];
};

const provinces = [];
for (let d = 0; d <= 2; d++) for (const pr of ringProvinces(d)) {
  const nation = wedgeOf(pr.p, pr.q);
  const polys = [];
  const centres = [];
  for (let i = 0; i < PROVINCE_TILES; i++) {
    const h = tileHex(pr.p, pr.q, i);
    if (!h) continue;
    const c = project(h.q, h.r);
    const poly = hexPoints(c.x, c.y, 0);
    polys.push(poly);
    centres.push(mid(poly));
  }
  let sx = 0, sy = 0;
  for (const c of centres) { sx += c[0]; sy += c[1]; }
  const ox = sx / centres.length, oy = sy / centres.length;
  const near = centres.map((c, i) => ({ i, d: Math.hypot(c[0] - ox, c[1] - oy) })).sort((a, b) => a.d - b.d).map(x => x.i);
  const castle = sim.snaps.some(s => s.castles.some(c => c.p === pr.p && c.q === pr.q));
  const base = nation === null || nation === undefined ? -1 : nation;
  const rawHold = sim.snaps.map(s => {
    const row = s.castles.find(c => c.p === pr.p && c.q === pr.q);
    return row ? (row.holder ?? row.nation) : base;
  });
  const hold = castle ? hysteresis(rawHold, 8, 3) : rawHold.map(() => base);
  const rawEdge = sim.snaps.map(s => {
    const pv = s.territory.find(t => t.p === pr.p && t.q === pr.q);
    const counts = [0, 0, 0, 0, 0, 0];
    for (const n of pv?.owners ?? []) if (n >= 0 && n < 6) counts[n] += 1;
    let best = -1, bestN = 5;
    counts.forEach((n, f) => { if (n > bestN) { best = f; bestN = n; } });
    return { nation: best, count: best < 0 ? 0 : Math.min(18, bestN) };
  });
  const edgeNation = castle ? rawEdge.map(() => -1) : hysteresis(rawEdge.map(e => e.nation), 8, 4);
  const edgeCount = [];
  let shown = 0;
  rawEdge.forEach((e, i) => {
    const count = edgeNation[i] < 0 ? 0 : e.count;
    if (Math.abs(count - shown) >= 4 || edgeNation[i] !== edgeNation[Math.max(0, i - 1)]) shown = count;
    edgeCount.push(shown);
  });
  provinces.push({
    nation: base, castle, polys, near, far: [...near].reverse(), hold, edgeNation, edgeCount,
  });
}
const pack = { colors: NATION_LAND, seconds: TIMELAPSE_S, provinces };
const shownFlips = provinces.filter(p => p.castle).map(p => p.hold.filter((h, i) => i > 0 && h !== p.hold[i - 1]).length);
console.log(`timelapse: smoothed castle flips ${shownFlips.reduce((a, b) => a + b, 0)} (raw ${sim.flips.length})`);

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
const ink = nation => nation >= 0 && nation < 6 ? mix(PAPER, rgb[nation], 0.82) : CROWN;
function paint(poly, nation) {
  g.beginPath();
  poly.forEach(([x, y], k) => k ? g.lineTo(x, y) : g.moveTo(x, y));
  g.closePath();
  g.fillStyle = css(ink(nation));
  g.fill();
  g.stroke();
}
function draw(t) {
  const nSnaps = PACK.provinces[0].hold.length;
  const along = Math.max(0, Math.min(1, t / PACK.seconds));
  const eased = 1 - Math.pow(1 - along, 1.25);
  const f = Math.min(0.9999, eased) * (nSnaps - 1);
  const i0 = Math.floor(f);
  const z = fit * (1 + 0.05 * along);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#e4d3b0';
  g.fillRect(0, 0, W, H);
  g.setTransform(z, 0, 0, z, W / 2 - cx * z, H / 2 - cy * z);
  g.lineWidth = 2.2;
  g.strokeStyle = 'rgba(70,48,24,0.22)';
  g.lineJoin = 'round';
  for (const pr of PACK.provinces) {
    const series = pr.hold;
    let from = series[i0], to = series[i0], sweep = 1;
    for (let k = i0; k > 0 && i0 - k < 3; k--) {
      if (series[k] !== series[k - 1]) {
        const age = f - k;
        if (age >= 0 && age < 1.8) { from = series[k - 1]; to = series[k]; sweep = age / 1.8; }
        break;
      }
    }
    const cut = from === to ? pr.near.length : Math.round(sweep * pr.near.length);
    pr.near.forEach((idx, rank) => paint(pr.polys[idx], from === to || rank < cut ? to : from));
    const edge = pr.edgeNation[i0];
    const count = pr.edgeCount[i0];
    if (edge >= 0 && count > 0) {
      for (let r = 0; r < count && r < pr.far.length; r++) paint(pr.polys[pr.far[r]], edge);
    }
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
