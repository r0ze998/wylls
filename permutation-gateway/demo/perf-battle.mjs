// Frame-time benchmark of the staged battle (the `?fx=battle` demo sample, the same set piece `stageBattle` plays for a
// real clash) on the walletless demo build. No socket: dist/ is routed inside the browser. Chrome muted.
//
//   node perf-battle.mjs [--dist dist] [--view 1440x900] [--sample battle] [--motion full] [--secs 10] [--runs 1]
//                        [--shot out.png] [--fxt seconds (frozen clock)] [--init experiment.js] [--gpu] [--cpu-profile out.cpuprofile] [--trace out.json] [--json out.json]
//
// Default rendering is what a headless Chromium gives on this machine (software raster: the condition where the
// wyl16-roster run measured 38.5 fps at 1440×900); --gpu asks for the real GPU (ANGLE Metal on a Mac).
// Prints one JSON line per run: fps, p50/p95/p99 frame ms, frames over 25/50 ms, long tasks, and (in-page) the time
// spent inside the battle's own draw per frame when the page exposes it.
import { readFile, stat, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { muted } from '../../scripts/browser/muted.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, 'package.json'))('playwright-core');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : (process.argv[i + 1] ?? true); };
const flag = k => process.argv.includes(`--${k}`);
const dist = resolve(here, arg('dist', 'dist')), view = arg('view', '1440x900'), sample = arg('sample', 'battle');
const motionLevel = arg('motion', 'full'), secs = +arg('secs', 16), runs = +arg('runs', 1);
const [vw, vh] = view.split('x').map(Number), phone = vw < 800;
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
const O = 'https://wyl16-perf.invalid', root = dist + sep;
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== O) return r.abort('blockedbyclient');
  let rel = decodeURIComponent(u.pathname.replace(/^\/play\//, '')); if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const full = normalize(join(root, rel));
  if (full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};

const profile = await mkdtemp(join(tmpdir(), 'wyl16-perf-profile-'));
const args = ['--mute-audio', ...(flag('gpu') ? ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] : [])];
const ctx = await chromium.launchPersistentContext(profile, muted({ headless: true, args, viewport: { width: vw, height: vh }, deviceScaleFactor: phone ? 2 : 1, ...(phone ? { isMobile: true, hasTouch: true } : {}), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' }));
/**
 * CPU ms per rAF frame by thread group, from top-level task events (`ThreadControllerImpl::RunTask`, category
 * toplevel), thread clock (`tdur`) where the trace has it. main = CrRendererMain; viz = VizCompositorThread (the
 * display compositor: with software compositing it draws every quad on the CPU); raster = the renderer's raster
 * workers; cc = the renderer's compositor thread.
 */
export function threadCpu(events, frames) {
  const names = new Map();
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args?.name ?? '');
  // the measured windows: between the page's wyl16perf:on / :off marks (user timing), else the whole trace
  const marks = events.filter(e => /^wyl16perf:(on|off)$/.test(e.name ?? '') && (e.ph === 'R' || e.ph === 'I' || e.ph === 'n' || e.ph === 'i' || e.ph === 'b')).sort((a, b) => a.ts - b.ts);
  const wins = []; let open = null;
  for (const e of marks) { if (e.name.endsWith(':on')) open = e.ts; else if (open !== null) { wins.push([open, e.ts]); open = null; } }
  const inside = wins.length ? ts => wins.some(([a, b]) => ts >= a && ts < b) : () => true;
  const sum = { main: 0, viz: 0, raster: 0, cc: 0 };
  for (const e of events) {
    if (e.ph !== 'X' || e.name !== 'ThreadControllerImpl::RunTask' || !inside(e.ts)) continue;
    const n = names.get(`${e.pid}:${e.tid}`) ?? '', d = (e.tdur ?? e.dur ?? 0) / 1000;
    const k = n === 'CrRendererMain' ? 'main' : n === 'VizCompositorThread' ? 'viz' : n === 'Compositor' ? 'cc' : /^ThreadPool|CompositorTileWorker/.test(n) ? 'raster' : null;
    if (k) sum[k] += d;
  }
  const per = { windows: wins.length }; for (const k in sum) per[k] = frames > 0 ? +(sum[k] / frames).toFixed(2) : null;
  return per;
}

const out = [];
const initFile = arg('init', null);
if (initFile) await ctx.addInitScript({ path: resolve(initFile) });
try {
  await ctx.route('**/*', route);
  const at = phone ? '-16,32' : '-10,20';
  for (let run = 0; run < runs; run++) {
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(String(e).slice(0, 200))); page.on('console', m => { if (/^(AREA|PERF)\b/.test(m.text())) console.log(m.text()); });
    const q = sample === 'idle' ? `?fx=&fxat=${at}&fxcam=1.5` : `?fx=${sample}&${arg('fxt', null) ? `fxt=${arg('fxt')}` : 'fxrate=1'}&fxmotion=${motionLevel}&fxat=${at}&fxcam=1.5`;
    await page.goto(`${O}/play/frontier/index.html${q}`, { waitUntil: 'load' });
    await page.waitForSelector('#frontier-map', { timeout: 30000 });
    await page.waitForTimeout(2500); await page.keyboard.press('Escape'); await page.waitForTimeout(3500);   // settle: art, world, first loops
    const cdp = await ctx.newCDPSession(page);
    const cpuOut = arg('cpu-profile', null), traceOut = arg('trace', null);
    if (cpuOut && run === 0) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    const traceChunks = [];
    // always: a light trace for the CPU each thread spends (thread clock `tdur`, so a busy machine inflates it far less
    // than it inflates wall-clock fps). With --trace (first run) the full timeline instead, saved to the file.
    const full = traceOut && run === 0;
    cdp.on('Tracing.dataCollected', e => { for (const x of e.value) traceChunks.push(x); });
    if (!full) await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['toplevel', 'blink.user_timing', '__metadata'] } });
    if (full) { await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'toplevel', 'blink', 'cc', 'gpu', 'viz', 'skia', 'v8.execute', 'blink.user_timing'] } }); }
    // frames are kept only while the battle plays (`--sample idle`: all of them): the demo loops a 7.6 s sample whose
    // last second is the map at rest, so a window of plain wall time would mix the two by chance. The battle's frames are
    // those with live effects between 0.2 s and 6.8 s on the effects clock; `performance.mark`s bracket them for the
    // trace, so the CPU figures are taken over the same frames.
    const m = await page.evaluate(([ms, all]) => new Promise(done => {
      const d = []; let last = performance.now(); const t0 = last; const longs = []; let on = false, liveMs = 0;
      try { new PerformanceObserver(l => { for (const e of l.getEntries()) longs.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch {}
      const isLive = () => { if (all) return true; const s = globalThis.__fx?.state?.(); return !!(s && s.live?.live > 0 && s.t >= 0.2 && s.t < 6.8); };
      const tick = now => {
        const dt = now - last; last = now;
        if (on) { d.push(dt); liveMs += dt; }
        const live = isLive();
        if (live !== on) { performance.mark(live ? 'wyl16perf:on' : 'wyl16perf:off'); on = live; }
        if (now - t0 < ms) requestAnimationFrame(tick); else {
          if (on) performance.mark('wyl16perf:off');
          const s = d.slice().sort((a, b) => a - b), n = s.length, q = p => s[Math.min(n - 1, Math.floor(n * p))];
          done({ frames: n, fps: n ? +(n / (liveMs / 1000)).toFixed(1) : null, p50: n ? +q(0.5).toFixed(1) : null, p95: n ? +q(0.95).toFixed(1) : null, p99: n ? +q(0.99).toFixed(1) : null, max: n ? +s[n - 1].toFixed(1) : null, over20ms: s.filter(x => x > 20).length, over25ms: s.filter(x => x > 25).length, over50ms: s.filter(x => x > 50).length, longtasks: longs.length, longMax: Math.max(0, ...longs), liveSecs: +(liveMs / 1000).toFixed(2) });
        }
      };
      requestAnimationFrame(tick);
    }), [secs * 1000, sample === 'idle']);
    if (cpuOut && run === 0) { const { profile: p } = await cdp.send('Profiler.stop'); await writeFile(cpuOut, JSON.stringify(p)); }
    { const doneP = new Promise(r => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await doneP; }
    if (full) await writeFile(traceOut, JSON.stringify({ traceEvents: traceChunks }));
    const shotOut = arg('shot', null);
    if (shotOut && run === 0) await page.screenshot({ path: resolve(shotOut) });
    const cpu = threadCpu(traceChunks, m.frames);
    const row = { view, sample, motion: motionLevel, gpu: flag('gpu'), dist: dist.split(sep).at(-1), run, ...m, cpuMsPerFrame: cpu, errors: errs.length, firstError: errs[0] ?? null };
    out.push(row); console.log(JSON.stringify(row));
    await page.close();
  }
} finally {
  await ctx.close();
  await rm(profile, { recursive: true, force: true });
}
const jsonOut = arg('json', null);
if (jsonOut) await writeFile(jsonOut, JSON.stringify({ when: new Date().toISOString(), rows: out }, null, 1));
