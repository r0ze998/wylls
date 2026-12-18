// Render one of the page's synthesised sounds (web/frontier/fx/audio.mjs `render`) to a WAV file in headless Chromium,
// the same WebAudio graph the page plays (OfflineAudioContext), so the file can be measured (ffmpeg ebur128) and heard.
//
//   node render-sfx.mjs --sound bell --out /tmp/bell.wav [--module path/to/audio.mjs] [--seed s] [--seconds 9]
//                       [--repeat 5 --every 12]   (a run of strikes, as the demo plays them every turn)
//                       [--voice temple]          (the bell's voice: fx/audio.mjs setBellVoice; the demo strikes 'temple')
//
// Serves the module's directory on 127.0.0.1 (a free port in 41550–41599) for the one render, then stops.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, join, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const { values: opt } = parseArgs({ options: {
  sound: { type: 'string', default: 'bell' }, out: { type: 'string' },
  module: { type: 'string', default: join(HERE, '../../permutation-server/web/frontier/fx/audio.mjs') },
  seed: { type: 'string', default: '0' }, seconds: { type: 'string', default: '' },
  repeat: { type: 'string', default: '1' }, every: { type: 'string', default: '12' },
  'sample-rate': { type: 'string', default: '48000' }, voice: { type: 'string', default: '' },
} });
if (!opt.out) throw new Error('--out file.wav');
const MOD = resolve(opt.module), ROOT = dirname(MOD);

const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>r</title>'); return; }
  const f = resolve(ROOT, `.${p}`);
  if (!f.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  try { const b = await readFile(f); res.writeHead(200, { 'content-type': extname(f) === '.mjs' || extname(f) === '.js' ? 'text/javascript' : 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
let port = 41550;
for (; port < 41600; port++) {
  const ok = await new Promise(r => { server.once('error', () => r(false)); server.listen(port, '127.0.0.1', () => r(true)); });
  if (ok) break;
}
if (port >= 41600) throw new Error('no free port in 41550–41599');

const browser = await chromium.launch(muted({ headless: true }));
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/`);
  const n = Math.max(1, Number(opt.repeat)), every = Number(opt.every), sr = Number(opt['sample-rate']);
  const pcm = await page.evaluate(async ({ mod, name, seed, seconds, n, every, sr, voice }) => {
    const m = await import(mod);
    const one = Number(seconds) > 0 ? Number(seconds) : (m.SOUND_SECS[name] ?? 1);
    const total = Math.round(((n - 1) * every + one) * sr);
    const out = new Float32Array(total);
    for (let i = 0; i < n; i++) {
      // each strike its own seed (the page seeds the bell by its turn: `bell|<turn>`)
      const r = await m.render(name, { seconds: one, sampleRate: sr, seed: n > 1 ? `${seed}|${i}` : seed, ...(voice ? { voice } : {}) });
      const at = Math.round(i * every * sr);
      for (let k = 0; k < r.data.length && at + k < total; k++) out[at + k] += r.data[k];
    }
    return Array.from(out);
  }, { mod: `/${basename(MOD)}`, name: opt.sound, seed: opt.seed, seconds: opt.seconds, n, every, sr, voice: opt.voice });
  // 16-bit PCM mono WAV
  const len = pcm.length, buf = Buffer.alloc(44 + len * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(len * 2, 40);
  let peak = 0;
  for (let i = 0; i < len; i++) { const v = Math.max(-1, Math.min(1, pcm[i])); peak = Math.max(peak, Math.abs(v)); buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2); }
  await writeFile(opt.out, buf);
  console.log(`${opt.sound} → ${opt.out} (${(len / sr).toFixed(2)} s, ${n} strike(s), sample peak ${peak.toFixed(3)})`);
} finally { await browser.close(); server.close(); }
