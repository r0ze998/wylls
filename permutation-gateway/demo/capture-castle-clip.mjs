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
import { mkdir, readdir, writeFile } from 'node:fs/promises';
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
  const joined = await page.evaluate(async () => {
    for (let i = 0; i < 80; i++) {
      const w = await globalThis.__wyllsDemo.world();
      const g = w.goal?.();
      const me = w.summary?.().me;
      if (g && Number.isInteger(g.player) && g.posted != null && me?.village) return { player: g.player, hosts: me.hosts?.length ?? 0, garrison: me.garrison ?? 0 };
      await new Promise(r => setTimeout(r, 250));
    }
    return null;
  });
  if (!joined) throw new Error('the player never got a village');
  console.log('joined', JSON.stringify(joined));
  const marched = await page.evaluate(() => globalThis.__wyllsDemo.world().then(world => {
    const s = world.summary?.();
    const g = s?.goal;
    const me = s?.me;
    const hosts = me?.hosts ?? [];
    const castles = (g?.castles ?? []).filter(c => c.holder !== g.player);
    if (!world.testPlay?.march || !me || !castles.length) return { ok: false, why: !me ? 'no village' : 'no castle', hosts: hosts.length, castles: castles.length };
    const tried = [];
    for (const castle of castles) {
      for (let tile = 0; tile < 12; tile++) {
        if (tile === castle.tile) continue;
        const placed = world.testPlay.placeHost({ p: castle.p, q: castle.q, tile }, 500);
        if (!placed?.ok) { tried.push(placed?.code ?? 'place'); continue; }
        const r = world.testPlay.march(placed.host, { p: castle.p, q: castle.q, tile: castle.tile });
        if (r?.ok) return { ok: true, arrive: r.arrive ?? null, castle: castle.nation, fromTile: tile };
        tried.push(r?.code ?? 'march');
        if (tried.length > 8) return { ok: false, why: tried.join(',') };
      }
    }
    return { ok: false, why: tried.join(',') || 'none' };
  }));
  console.log('march', JSON.stringify(marched));

  const cap = Number(opt.turns) || 220;
  const seen = new Map();
  for (let turn = 0; turn < cap; turn += 6) {
    await page.evaluate(ms => globalThis.__wyllsDemo.skip(ms), 6 * 12_000);
    await page.waitForTimeout(700);
    const jobs = await page.evaluate(() => globalThis.__wyllsCastleClip?.jobs?.() ?? []);
    for (const j of jobs) seen.set(j.key, j);
    const kinds = new Set([...seen.values()].map(j => j.key.split(':')[0]));
    if (turn % 36 === 0) console.log(`turn ~${turn} clips ${[...seen.keys()].join(' ') || 'none'}`);
    if (seen.size >= 3 && kinds.has('lost') && (kinds.has('took') || kinds.has('retaken'))) break;
  }
  const picked = pickClips([...seen.values()]);
  if (!picked.length) throw new Error(`no castle clip within ${cap} turns\n${log.slice(0, 8).join('\n')}`);
  const written = [];
  for (const job of picked) {
    console.log(`record ${job.key} ${job.text}`);
    const b64 = await page.evaluate(async (key) => {
      const blob = await globalThis.__wyllsCastleClip.record(key);
      if (!blob) return null;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const chunk = 0x8000;
      let s = '';
      for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
      const row = globalThis.__wyllsCastleClip.jobs().find(j => j.key === key);
      return { b64: btoa(s), text: row?.text ?? '', error: row?.error ?? null, bytes: bytes.length };
    }, job.key);
    if (!b64?.b64) throw new Error(`encode failed ${job.key}: ${b64?.error ?? 'no blob'}\n${log.slice(0, 12).join('\n')}`);
    const name = `castle-${job.key.replace(/:/g, '-')}.mp4`;
    const file = join(outDir, name);
    await writeFile(file, Buffer.from(b64.b64, 'base64'));
    written.push({ key: job.key, text: b64.text, bytes: b64.bytes, file: name });
    console.log(`wrote ${file} ${b64.bytes} bytes`);
    console.log(b64.text);
  }
  await writeFile(join(outDir, 'castle-clips.json'), JSON.stringify({ clips: written, log: log.slice(0, 20) }, null, 2));
  if (log.length) console.log(log.slice(0, 8).join('\n'));
  globalThis.__clips = written.map(w => w.file);
} finally {
  await browser.close();
  await srv.close();
}

function pickClips(jobs) {
  const loss = jobs.filter(j => j.key.startsWith('lost:'));
  const take = jobs.filter(j => j.key.startsWith('took:') || j.key.startsWith('retaken:'));
  const out = [];
  if (loss[0]) out.push(loss[0]);
  if (take[0]) out.push(take[0]);
  for (const j of [...loss.slice(1), ...take.slice(1), ...jobs]) {
    if (out.length >= 3) break;
    if (!out.some(x => x.key === j.key)) out.push(j);
  }
  return out.slice(0, 3);
}

function ff(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('close', c => (c === 0 ? resolve() : reject(new Error(err.slice(-500)))));
  });
}
const files = (await readdir(outDir)).filter(f => f.endsWith('.mp4'));
for (const name of files) {
  const file = join(outDir, name);
  const probe = await new Promise(resolve => {
    const p = spawn('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,avg_frame_rate,nb_read_frames,duration', '-of', 'default=nw=1', file], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.on('close', c => resolve(c === 0 ? out.trim() : err));
  });
  console.log(`\n${name}\n${probe}`);
  const stem = name.replace(/\.mp4$/, '');
  for (const [shot, t] of [['before', '0.4'], ['battle', '4.0'], ['after', '8.4'], ['mark', '9.7']]) {
    await ff(['-y', '-loglevel', 'error', '-ss', t, '-i', file, '-frames:v', '1', join(outDir, `${stem}-${shot}.png`)]);
  }
}
