#!/usr/bin/env node
// Record the director take from the built demo and cut a trailer.
//
//   node build.mjs
//   node capture-trailer.mjs [--dir dist] [--port 41880] [--prefix /play/] [--out trailer-out]
//
// Opens frontier/index.html?trailer=1&director=castle-storm&hold=1 at 1920×1080, waits until the
// director is ready (fresh seed, nation joined, HUD hidden), then records the take with Chrome's
// screencast and ffmpeg. The master take is trailer-out/take.mp4. EDIT in src/trailer/script.mjs
// cuts it, action first, into trailer-out/trailer.mp4 and one file per shot.
//
// The browser is the demo's own page. Nothing here draws a second map.
import { spawn } from 'node:child_process';
import { mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { DURATION, EDIT } from './src/trailer/script.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: 'dist' },
  port: { type: 'string', default: '41880' },
  prefix: { type: 'string', default: '/play/' },
  out: { type: 'string', default: 'trailer-out' },
  nation: { type: 'string', default: '0' },
  chrome: { type: 'string', default: process.env.CHROME_PATH || '/usr/local/bin/google-chrome' },
} });

const WIDTH = 1920, HEIGHT = 1080;
const outDir = resolve(opt.out);
await mkdir(outDir, { recursive: true });
const framesDir = join(outDir, 'frames');
await rm(framesDir, { recursive: true, force: true });
await mkdir(framesDir, { recursive: true });

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const pageUrl = new URL(`frontier/index.html?trailer=1&director=castle-storm&hold=1&nation=${encodeURIComponent(opt.nation)}&lang=en`, srv.url.endsWith('/') ? srv.url : `${srv.url}/`).href;

const browser = await chromium.launch(muted({ headless: true, executablePath: opt.chrome, args: [`--window-size=${WIDTH},${HEIGHT}`] }));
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
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => document.body?.dataset?.trailer === 'ready' || document.body?.dataset?.trailer === 'error', null, { timeout: 120_000 });
  const state = await page.evaluate(() => {
    const d = window.__wyllsDirector ?? {};
    return { status: document.body?.dataset?.trailer ?? '', script: d.script ?? null, error: d.error ?? null, note: d.note ?? null, world: d.world ?? null };
  });
  if (state.status === 'error') throw new Error(`director: ${state.error}`);
  const client = await context.newCDPSession(page);
  const frames = [];
  let stopped = false;
  client.on('Page.screencastFrame', async ev => {
    if (stopped) { try { await client.send('Page.screencastFrameAck', { sessionId: ev.sessionId }); } catch { /* closed */ } return; }
    frames.push({ data: Buffer.from(ev.data, 'base64'), t: ev.metadata?.timestamp ?? null });
    try { await client.send('Page.screencastFrameAck', { sessionId: ev.sessionId }); } catch { /* closed */ }
  });
  await client.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: WIDTH, maxHeight: HEIGHT, everyNthFrame: 1 });
  await page.evaluate(() => window.__wyllsDirector.roll());
  await page.waitForFunction(() => document.body?.dataset?.trailer === 'done', null, { timeout: 90_000 });
  await page.waitForTimeout(300);
  stopped = true;
  try { await client.send('Page.stopScreencast'); } catch { /* already stopped */ }
  console.log(`capture: ${frames.length} frames, director ${JSON.stringify({ script: state.script, world: state.world, note: state.note ?? null })}`);
  if (frames.length < 8) throw new Error(`screencast returned ${frames.length} frames`);

  const list = [];
  for (let i = 0; i < frames.length; i++) {
    const name = `f${String(i).padStart(5, '0')}.jpg`;
    await writeFile(join(framesDir, name), frames[i].data);
    const dt = i + 1 < frames.length && frames[i].t !== null && frames[i + 1].t !== null
      ? Math.max(0.008, Math.min(0.2, frames[i + 1].t - frames[i].t))
      : 1 / 30;
    list.push(`file '${name}'`, `duration ${dt.toFixed(4)}`);
  }
  list.push(`file 'f${String(frames.length - 1).padStart(5, '0')}.jpg'`);
  await writeFile(join(framesDir, 'frames.ffconcat'), `ffconcat version 1.0\n${list.join('\n')}\n`);
  const take = join(outDir, 'take.mp4');
  await ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', join(framesDir, 'frames.ffconcat'), '-fps_mode', 'vfr', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '18', '-movflags', '+faststart', take], framesDir);

  const shotsDir = join(outDir, 'shots');
  await mkdir(shotsDir, { recursive: true });
  // Screencast timestamps run a little short of the director's wall clock. Scale the cut list onto the file.
  const videoDur = await probe(take);
  const scale = videoDur > 1 ? videoDur / DURATION : 1;
  const cuts = EDIT.map(c => ({ ...c, start: +(c.start * scale).toFixed(3), end: +Math.min(videoDur - 0.04, c.end * scale).toFixed(3) }));
  for (const cut of cuts) {
    const out = join(shotsDir, `${cut.id}.mp4`);
    await ffmpeg(['-y', '-i', take, '-ss', String(cut.start), '-to', String(cut.end), '-an', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  }
  const filters = cuts.map((c, i) => `[0:v]trim=start=${c.start}:end=${c.end},setpts=PTS-STARTPTS[v${i}]`).join(';');
  const concat = `${cuts.map((_, i) => `[v${i}]`).join('')}concat=n=${cuts.length}:v=1:a=0[out]`;
  await ffmpeg(['-y', '-i', take, '-filter_complex', `${filters};${concat}`, '-map', '[out]', '-an', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(outDir, 'trailer.mp4')]);

  // stills at the beats a person judges: village buildings, the march, the fall, the retake
  for (const [name, t] of [['village', 8], ['march', 16], ['siege', 26], ['retake', 41]]) {
    await page.evaluate(tt => window.__wyllsDirector.seek(tt), t);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(outDir, `${name}.png`) });
  }
  const info = await page.evaluate(() => ({ t: window.__wyllsDirector.t, shot: window.__wyllsDirector.shot, world: window.__wyllsDirector.world, error: window.__wyllsDirector.error, note: window.__wyllsDirector.note ?? null }));
  await writeFile(join(outDir, 'take.json'), JSON.stringify({ url: pageUrl, frames: frames.length, edit: EDIT, info, log }, null, 2));
  console.log(`capture: ${join(outDir, 'trailer.mp4')} and ${shotsDir}/`);
  if (log.length) console.log(log.slice(0, 12).join('\n'));
} finally {
  await browser.close();
  await srv.close();
}

function probe(file) {
  return new Promise(resolve => {
    const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.on('close', () => resolve(Number(out) || 0));
  });
}

function ffmpeg(args, cwd = opt.out) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, { cwd, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${err.slice(-500)}`))));
  });
}
