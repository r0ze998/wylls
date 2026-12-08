// Visual check for the battle-scene performance work (wyl16-perf): the same page at the same frozen moment of the
// staged battle (`?fx=battle&fxt=<s>`), shot with the optimisations on, off (`globalThis.__wyllsPerf = {dimStill:
// false}`: the dim painted as a gradient each frame, as before wyl16-perf; the blank canvases change no pixel) and on
// again. Shots of one page: the world, the camera and the clock are the same in all three; only
// ambient life on the wall clock (water glints, idle people) moves, and `on` against `on again` measures that floor.
// No socket: dist/ is routed inside the browser. Chrome muted.
//
//   node perf-battle-stills.mjs [--dist dist] [--view 1440x900] [--at 0.6,1.5,2.5,3.55,5.0] [--out dir] [--sample battle]
//
// Prints per beat: pixels whose largest channel difference is over 16/255 (a step a person could see on an edge),
// over 2/255, and the largest difference, for off-vs-on and for the floor. Exit code 1 when off-vs-on has clearly
// more pixels over 16/255 than the floor.
import { readFile, stat, mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { muted } from '../../scripts/browser/muted.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, 'package.json'))('playwright-core');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : (process.argv[i + 1] ?? true); };
const D = resolve(here, arg('dist', 'dist')), view = arg('view', '1440x900');
const beats = String(arg('at', '0.6,1.5,2.5,3.55,5.0')).split(',').map(Number), sample = arg('sample', 'battle');
const outDir = arg('out', null);
const [vw, vh] = view.split('x').map(Number), phone = vw < 800;
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const router = root => async r => {
  const u = new URL(r.request().url());
  if (u.origin !== 'https://wyl16-perf.invalid') return r.abort('blockedbyclient');
  let rel = decodeURIComponent(u.pathname.replace(/^\/play\//, '')); if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const full = normalize(join(root, rel));
  if (full.startsWith(root + sep) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};

const profile = await mkdtemp(join(tmpdir(), 'wyl16-perf-stills-'));
const ctx = await chromium.launchPersistentContext(profile, muted({ headless: true, viewport: { width: vw, height: vh }, deviceScaleFactor: phone ? 2 : 1, ...(phone ? { isMobile: true, hasTouch: true } : {}), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' }));
const flip = async (page, on, t) => {
  await page.evaluate(([on, t]) => {
    globalThis.__wyllsPerf = on ? {} : { dimStill: false };
    globalThis.__fx?.seek?.(t);
    // (a frozen clock leaves the engine's frame signature as it was: the resize resync draws the frame again)
    globalThis.dispatchEvent(new Event('resize'));
    const m = globalThis.__wyllsMap; if (m) m.dirty = true;
  }, [on, t]);
  await page.waitForTimeout(700);
  return page.screenshot();
};
const rows = [];
let worse = false;
try {
  if (outDir) await mkdir(outDir, { recursive: true });
  const cmp = await ctx.newPage();
  const diff = (p, q) => cmp.evaluate(async ([a, b]) => {
    const load = async s => { const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode(); const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
    const x = await load(a), y = await load(b);
    let n2 = 0, n16 = 0, max = 0;
    for (let i = 0; i < x.length; i += 4) { let m = 0; for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(x[i + k] - y[i + k])); if (m > max) max = m; if (m > 2) n2++; if (m > 16) n16++; }
    return { over16: n16, over2: n2, share2: +(n2 / (x.length / 4) * 100).toFixed(3), max };
  }, [p.toString('base64'), q.toString('base64')]);
  for (const t of beats) {
    const page = await ctx.newPage();
    await page.route('**/*', router(D));
    const at = phone ? '-16,32' : '-10,20';
    await page.goto(`https://wyl16-perf.invalid/play/frontier/index.html?fx=${sample}&fxt=${t}&fxmotion=full&fxat=${at}&fxcam=1.5`, { waitUntil: 'load' });
    await page.waitForSelector('#frontier-map', { timeout: 30000 });
    await page.waitForTimeout(2500); await page.keyboard.press('Escape'); await page.waitForTimeout(4500);
    const state = () => page.evaluate(() => ({ topBlank: document.getElementById('fx-top')?.dataset.blank ?? null, mapBlank: document.getElementById('frontier-map')?.dataset.blank ?? null }));
    const on1 = await flip(page, true, t), s1 = await state(), off = await flip(page, false, t), s2 = await state(), on2 = await flip(page, true, t), s3 = await state();
    const canvases = { on: s1, off: s2, onAgain: s3 };
    await page.close();
    const floor = await diff(on1, on2), d = await diff(on1, off);
    if (outDir) { await writeFile(join(outDir, `still-${view}-on-${t}.png`), on1); await writeFile(join(outDir, `still-${view}-off-${t}.png`), off); }
    const row = { t, view, canvases, floor, offVsOn: d };
    if (d.over16 > floor.over16 * 2 + 200) worse = true;
    rows.push(row); console.log(JSON.stringify(row));
  }
  await cmp.close();
} finally {
  await ctx.close();
  await rm(profile, { recursive: true, force: true });
}
process.exitCode = worse ? 1 : 0;
