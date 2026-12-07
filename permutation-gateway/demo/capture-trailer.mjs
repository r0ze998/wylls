#!/usr/bin/env node
// Record the director take one frame at a time and cut a trailer.
//
//   node build.mjs
//   node capture-trailer.mjs [--dir dist] [--port 41880] [--prefix /play/] [--out trailer-out] [--fps 60]
//
// Opens frontier/index.html?trailer=1&director=castle-storm&hold=1 at 1920×1080, waits until the
// director is ready, then calls __wyllsDirector.present(t) for every frame and screenshots it.
// Time does not run on the wall clock: frame i is script second i/fps, and the file is exactly
// DURATION seconds at that fps (60 → 1200 frames → 20.000 s). The same frame index is the same
// picture. ffmpeg encodes the master; the cut and the shot files are kept shareable (≤ 15 MB,
// with a preview copy when a file will not fit).
//
// The browser is the demo's own page. Nothing here draws a second map.
import { spawn } from 'node:child_process';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { DURATION, EDIT, FPS, frameCount, frameTime } from './src/trailer/script.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: 'dist' },
  port: { type: 'string', default: '41880' },
  prefix: { type: 'string', default: '/play/' },
  out: { type: 'string', default: 'trailer-out' },
  nation: { type: 'string', default: '0' },
  fps: { type: 'string', default: String(FPS) },
  chrome: { type: 'string', default: process.env.CHROME_PATH || '/usr/local/bin/google-chrome' },
} });

const WIDTH = 1920, HEIGHT = 1080;
const fps = Math.max(1, Math.round(Number(opt.fps) || FPS));
const frames = frameCount(fps);
const SHARE = 15 * 1024 * 1024;
const outDir = resolve(opt.out);
await mkdir(outDir, { recursive: true });

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const pageUrl = new URL(`frontier/index.html?trailer=1&director=castle-storm&hold=1&nation=${encodeURIComponent(opt.nation)}&lang=en`, srv.url.endsWith('/') ? srv.url : `${srv.url}/`).href;

const browser = await chromium.launch(muted({
  headless: true, executablePath: opt.chrome,
  args: [`--window-size=${WIDTH},${HEIGHT}`, '--force-device-scale-factor=1', '--disable-frame-rate-limit'],
}));
const log = [];
try {
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block',
  });
  await context.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('ps-lang', 'en'); } catch { /* private mode */ } });
  const page = await context.newPage();
  page.on('pageerror', e => log.push(`pageerror ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') log.push(`console ${m.text()}`); });
  console.log(`capture: ${pageUrl}`);
  console.log(`capture: ${frames} frames at ${fps} fps = ${(frames / fps).toFixed(3)} s`);
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => document.body?.dataset?.trailer === 'ready' || document.body?.dataset?.trailer === 'error', null, { timeout: 120_000 });
  const state = await page.evaluate(() => {
    const d = window.__wyllsDirector ?? {};
    return { status: document.body?.dataset?.trailer ?? '', script: d.script ?? null, error: d.error ?? null, note: d.note ?? null, world: d.world ?? null, present: typeof d.present };
  });
  if (state.status === 'error') throw new Error(`director: ${state.error}`);
  if (state.present !== 'function') throw new Error('director has no present(); rebuild the demo');
  console.log(`capture: world ${JSON.stringify(state.world)}${state.note ? ` (${state.note})` : ''}`);

  const take = join(outDir, 'take.mp4');
  const ff = spawn('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
    '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(fps),
    '-movflags', '+faststart', take,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', d => { ffErr += d; });
  const ffDone = new Promise((resolve, reject) => {
    ff.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${ffErr.slice(-600)}`))));
  });
  const writeFrame = buf => (ff.stdin.write(buf) ? Promise.resolve() : new Promise(r => ff.stdin.once('drain', r)));

  const t0 = Date.now();
  for (let i = 0; i < frames; i++) {
    const t = frameTime(i, fps);
    await page.evaluate(tt => window.__wyllsDirector.present(tt), t);
    const buf = await page.screenshot({ type: 'jpeg', quality: 86, animations: 'disabled' });
    await writeFrame(buf);
    if (i === Math.round(1 * fps) || i === Math.round(4 * fps) || i === Math.round(6.6 * fps) || i === Math.round(9 * fps) || i === Math.round(15 * fps) || i === Math.round(18 * fps)) {
      await writeFile(join(outDir, `still-${t.toFixed(0)}.jpg`), buf);
    }
    if (i === 0 || i === frames - 1 || (i + 1) % 120 === 0) {
      const sec = (Date.now() - t0) / 1000;
      const left = sec / (i + 1) * (frames - i - 1);
      console.log(`capture: frame ${i + 1}/${frames}  t=${t.toFixed(3)}  ${sec.toFixed(0)}s elapsed, ~${left.toFixed(0)}s left`);
    }
  }
  ff.stdin.end();
  await ffDone;
  const dur = await probe(take);
  if (Math.abs(dur - DURATION) > 0.05) throw new Error(`take is ${dur}s, want ${DURATION}s`);
  console.log(`capture: ${take} ${dur.toFixed(3)}s`);

  const shotsDir = join(outDir, 'shots');
  await mkdir(shotsDir, { recursive: true });
  const shared = [];
  for (const cut of EDIT) {
    const out = join(shotsDir, `${cut.id}.mp4`);
    await shareable(take, out, cut.start, cut.end, fps);
    shared.push([cut.id, await sizeOf(out)]);
  }
  const trailer = join(outDir, 'trailer.mp4');
  await shareable(take, trailer, null, null, fps, EDIT);
  shared.push(['trailer', await sizeOf(trailer)]);
  const preview = join(outDir, 'take-preview.mp4');
  await shareable(take, preview, 0, DURATION, fps);
  shared.push(['take-preview', await sizeOf(preview)]);

  for (const [name, t] of [['border', 1], ['march', 4], ['clash', 6.6], ['fall', 9], ['retake', 15], ['payoff', 18]]) {
    await page.evaluate(tt => window.__wyllsDirector.present(tt), t);
    await page.screenshot({ path: join(outDir, `${name}.png`), type: 'png', animations: 'disabled' });
  }
  const info = await page.evaluate(() => ({ t: window.__wyllsDirector.t, shot: window.__wyllsDirector.shot, world: window.__wyllsDirector.world, error: window.__wyllsDirector.error, note: window.__wyllsDirector.note ?? null }));
  await writeFile(join(outDir, 'take.json'), JSON.stringify({
    url: pageUrl, fps, frames, duration: dur, edit: EDIT, info, bytes: Object.fromEntries(shared), log,
  }, null, 2));
  console.log(`capture: ${trailer}`);
  for (const [name, n] of shared) console.log(`  ${name} ${(n / 1048576).toFixed(1)} MB`);
  if (log.length) console.log(log.slice(0, 12).join('\n'));
} finally {
  await browser.close();
  await srv.close();
}

function sizeOf(file) { return stat(file).then(s => s.size); }

/** Encode `src` from `start`–`end` (or a filter of every cut) into `dest`, tightening until it fits SHARE. */
async function shareable(src, dest, start, end, fps, cuts = null) {
  const span = cuts ? cuts.reduce((n, c) => n + (c.end - c.start), 0) : (end - start);
  let crf = span > 20 ? 28 : 23;
  let scale = null;
  for (let pass = 0; pass < 6; pass++) {
    const args = ['-y', '-loglevel', 'error', '-i', src];
    if (cuts) {
      const chain = cuts.map((c, i) => `[0:v]trim=start=${c.start}:end=${c.end},setpts=PTS-STARTPTS[v${i}]`).join(';');
      const cat = `${cuts.map((_, i) => `[v${i}]`).join('')}concat=n=${cuts.length}:v=1:a=0[out]`;
      const vf = scale ? `;[out]${scale}[scaled]` : '';
      args.push('-filter_complex', `${chain};${cat}${vf}`, '-map', scale ? '[scaled]' : '[out]');
    } else {
      args.push('-ss', String(start), '-to', String(end));
      if (scale) args.push('-vf', scale);
    }
    args.push('-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-r', String(fps), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', dest);
    await ffmpeg(args);
    if ((await sizeOf(dest)) <= SHARE) return;
    crf += 3;
    if (crf > 34 && !scale) scale = 'scale=1280:-2';
  }
}

function probe(file) {
  return new Promise(resolve => {
    const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.on('close', () => resolve(Number(out) || 0));
  });
}

function ffmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${err.slice(-500)}`))));
  });
}
