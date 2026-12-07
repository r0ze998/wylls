#!/usr/bin/env node
// Record one castle clip from the running demo, using the page's own Share path
// (castleclip.mjs record → the map still, paintBattle, WebCodecs, the MP4 muxer).
//
//   node build.mjs
//   node capture-castle-clip.mjs [--dir dist] [--out /tmp/castle-clip]
//
// Joins a nation, fast-forwards the demo clock until the player takes or loses a
// flag castle, then calls the same encode the Share button runs.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname },
  port: { type: 'string', default: '0' },
  prefix: { type: 'string', default: '/play/' },
  out: { type: 'string', default: '/tmp/castle-clip' },
  nation: { type: 'string', default: '0' },
  turns: { type: 'string', default: '220' },
  chrome: { type: 'string', default: process.env.CHROME_PATH || '/usr/local/bin/google-chrome' },
} });

const outDir = resolve(opt.out);
await mkdir(outDir, { recursive: true });
const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const pageUrl = new URL(`frontier/index.html?lang=en`, srv.url).href;
const browser = await chromium.launch(muted({
  headless: true,
  executablePath: opt.chrome,
  args: ['--no-sandbox', '--window-size=1440,900'],
}));
const log = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block',
  });
  await context.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('ps-lang', 'en'); } catch { /* private */ } });
  const page = await context.newPage();
  page.on('pageerror', e => log.push(`pageerror ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') log.push(`console ${m.text()}`); });
  console.log(`open ${pageUrl}`);
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation) || 0).click({ timeout: 60_000 });
  await page.locator('[data-stable="join-go"]:not([disabled])').click({ timeout: 30_000 });
  await page.waitForFunction(() => {
    const card = document.getElementById('demo-goal');
    return card && !card.hidden;
  }, null, { timeout: 60_000 });
  console.log('joined, goal card is up');

  const cap = Number(opt.turns) || 220;
  let found = null;
  for (let turn = 0; turn < cap && !found; turn += 8) {
    await page.evaluate(ms => globalThis.__wyllsDemo.skip(ms), 8 * 12_000);
    await page.waitForTimeout(900);
    found = await page.evaluate(() => {
      const jobs = globalThis.__wyllsCastleClip?.jobs?.() ?? [];
      return jobs.find(j => j.state === 'offered' || j.state === 'ready' || j.state === 'preparing') ?? null;
    });
    if (turn % 40 === 0) console.log(`turn ~${turn} jobs ${found ? found.key : 'none'}`);
  }
  if (!found) throw new Error(`no castle clip within ${cap} turns\n${log.slice(0, 8).join('\n')}`);
  console.log(`clip ${found.key} ${found.text}`);
  const b64 = await page.evaluate(async (key) => {
    const blob = await globalThis.__wyllsCastleClip.record(key);
    if (!blob) return null;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const chunk = 0x8000;
    let s = '';
    for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
    const job = globalThis.__wyllsCastleClip.jobs().find(j => j.key === key);
    return { b64: btoa(s), text: job?.text ?? '', error: job?.error ?? null, bytes: bytes.length };
  }, found.key);
  if (!b64?.b64) throw new Error(`encode failed: ${b64?.error ?? 'no blob'}\n${log.slice(0, 12).join('\n')}`);
  const file = join(outDir, 'castle-clip.mp4');
  await writeFile(file, Buffer.from(b64.b64, 'base64'));
  await writeFile(join(outDir, 'castle-clip.json'), JSON.stringify({ key: found.key, text: b64.text, bytes: b64.bytes, error: b64.error, log: log.slice(0, 20) }, null, 2));
  console.log(`wrote ${file} ${b64.bytes} bytes`);
  console.log(b64.text);
  if (log.length) console.log(log.slice(0, 8).join('\n'));
} finally {
  await browser.close();
  await srv.close();
}

function ff(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('close', c => (c === 0 ? resolve() : reject(new Error(err.slice(-500)))));
  });
}
const file = join(outDir, 'castle-clip.mp4');
const probe = await new Promise(resolve => {
  const p = spawn('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,avg_frame_rate,nb_read_frames,duration', '-of', 'default=nw=1', file], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', d => { out += d; });
  p.stderr.on('data', d => { err += d; });
  p.on('close', c => resolve(c === 0 ? out.trim() : err));
});
console.log(probe);
for (const [name, t] of [['before', '0.4'], ['battle', '4.0'], ['after', '8.4'], ['mark', '9.7']]) {
  await ff(['-y', '-loglevel', 'error', '-ss', t, '-i', file, '-frames:v', '1', join(outDir, `${name}.png`)]);
}
