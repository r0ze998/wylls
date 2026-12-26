// Record the spectator page with the HUD hidden and the camera fixed, then compress to a short silent mp4.
// Chrome is started through scripts/browser/muted.mjs (always --mute-audio). No paid call, no key.
import { spawn, execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromeArgs } from '../../browser/muted.mjs';
import { ffmpegArgs, CLIP_MAX_BYTES } from './lib.mjs';

const exec = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const WEB = path.join(ROOT, 'permutation-server/web');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };

function serve(root) {
  const base = path.resolve(root);
  return new Promise(resolve => {
    const s = http.createServer((req, res) => {
      const u = new URL(req.url ?? '/', 'http://127.0.0.1');
      const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
      const file = path.resolve(base, rel);
      if (file !== base && !file.startsWith(base + path.sep)) { res.writeHead(403); res.end(); return; }
      try {
        const buf = readFileSync(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(buf);
      } catch { res.writeHead(404); res.end('not found'); }
    });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}

const delay = ms => new Promise(r => setTimeout(r, ms));

async function debugList(port) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1000) });
      if (r.ok) { const j = await r.json(); if (Array.isArray(j) && j.some(t => t.webSocketDebuggerUrl)) return j; }
    } catch { /* chrome still starting */ }
    await delay(200);
  }
  throw new Error('chrome did not open a debug port');
}

function cdp(ws) {
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', async ev => {
    let data = ev.data;
    if (typeof data !== 'string') data = typeof data?.text === 'function' ? await data.text() : new TextDecoder().decode(data);
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (msg.id && pending.has(msg.id)) { const { res, rej } = pending.get(msg.id); pending.delete(msg.id); msg.error ? rej(new Error(msg.error.message ?? 'cdp')) : res(msg.result); }
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const msgId = ++id; pending.set(msgId, { res, rej }); ws.send(JSON.stringify({ id: msgId, method, params })); });
  return { send };
}

/**
 * Record `seconds` of the spectator page. Without `url`, serves this checkout's frontier page at
 * `spectate.html?clean=1` (no herald: the page is the client, not a running world).
 * `keep`: `{p, q}` for `__wyllsCamera.flyToKeep`. → the mp4 path.
 */
export async function recordSpectate({ out, seconds = 8, url = null, keep = { p: 2, q: 0, zoom: 1 } } = {}) {
  mkdirSync(path.dirname(out), { recursive: true });
  const server = url ? null : await serve(WEB);
  // Without a herald the page's art preview is what draws the chart. A live `url` is the world as it is.
  const pageUrl = url ?? `http://127.0.0.1:${server.address().port}/frontier/spectate.html?clean=1&art=1`;
  const userDir = mkdtempSync(path.join(tmpdir(), 'wylls-clip-'));
  const debugPort = 9300 + Math.floor(Math.random() * 400);
  const proc = spawn(process.env.CHROME ?? 'google-chrome', chromeArgs([
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDir}`, '--window-size=1920,1080',
    '--force-device-scale-factor=1', '--no-first-run', '--remote-allow-origins=*', pageUrl,
  ]), { stdio: 'ignore' });
  let frameDir = null;
  try {
    const list = await debugList(debugPort);
    const page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl) ?? list.find(t => t.webSocketDebuggerUrl);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
    const { send } = cdp(ws);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    for (let i = 0; i < 30; i++) {
      const ready = await send('Runtime.evaluate', { expression: '!!document.querySelector("#frontier-map")', returnByValue: true }).catch(() => null);
      if (ready?.result?.value) break;
      await delay(300);
    }
    await delay(1500);
    const cam = url
      ? `document.querySelector('[data-act=intro-close]')?.click(); localStorage.setItem('ps-fwatch:v1','0'); globalThis.__wyllsCamera?.lock?.(true); globalThis.__wyllsCamera?.flyToKeep?.(${JSON.stringify(keep)});`
      : `document.querySelector('[data-act=intro-close]')?.click(); localStorage.setItem('ps-fwatch:v1','0'); globalThis.__wyllsCamera?.lock?.(true); globalThis.__wyllsMap?.setView?.({x:0,y:0,zoom:0.18},{ms:0});`;
    await send('Runtime.evaluate', { expression: cam }).catch(() => {});
    const frames = [];
    const shots = Math.max(4, Math.round(seconds * 2));
    for (let i = 0; i < shots; i++) {
      await send('Runtime.evaluate', { expression: cam }).catch(() => {});
      const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60, fromSurface: true });
      if (shot?.data) frames.push(Buffer.from(shot.data, 'base64'));
      await delay(400);
    }
    ws.close();
    if (frames.length < 2) throw new Error(`spectator recording got ${frames.length} frames`);
    frameDir = mkdtempSync(path.join(tmpdir(), 'wylls-frames-'));
    frames.forEach((buf, i) => writeFileSync(path.join(frameDir, `f${String(i).padStart(4, '0')}.jpg`), buf));
    const fps = Math.max(1, Math.round(frames.length / seconds));
    const encode = crf => exec('ffmpeg', ffmpegArgs({ frames: path.join(frameDir, 'f%04d.jpg'), out, fps, srcSeconds: seconds, crf }), { timeout: 120000 });
    await encode(28);
    if (statSync(out).size > CLIP_MAX_BYTES) await encode(36);
    if (statSync(out).size > CLIP_MAX_BYTES) throw new Error(`clip is ${statSync(out).size} bytes, over ${CLIP_MAX_BYTES}`);
    return out;
  } finally {
    try { proc.kill('SIGKILL'); } catch { /* gone */ }
    server?.close();
    await delay(200);
    try { rmSync(userDir, { recursive: true, force: true }); } catch { /* chrome may still hold a file */ }
    if (frameDir) try { rmSync(frameDir, { recursive: true, force: true }); } catch { /* gone */ }
  }
}

if (process.argv[1] && import.meta.url === pathToFile(process.argv[1])) {
  const out = process.argv[2];
  if (!out) { console.error('usage: node scripts/demo/engine/clip.mjs <out.mp4> [seconds]'); process.exitCode = 2; }
  else process.exitCode = await recordSpectate({ out, seconds: Number(process.argv[3] ?? 8) }).then(() => 0).catch(e => { console.error(e.message); return 1; });
}

function pathToFile(p) { return new URL(`file://${path.resolve(p)}`).href; }
