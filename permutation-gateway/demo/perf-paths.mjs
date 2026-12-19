#!/usr/bin/env node
// perf-paths (perf-pathfx, Q-PI-2 follow-up): a FIXED played scene of the walletless demo for side-by-side fps runs —
// the built dist/ routed inside the browser at the Pages host name (no port, no request leaves it), muted, 1440x900.
// Join nation N, build up to L Libraries (village drawer → Build → Library → best plot), fast-forward T turns with the
// demo's own skip (pressing the goal card's science "Contribute" each turn when it can), then measure S s of rAF at rest
// and the map's draws (count, ms per draw, draws whose still layers were repainted = FrontierMap.stamp moved).
//
//   node perf-paths.mjs --dir dist [--label x] [--turns 30] [--libs 3] [--secs 15] [--nation 1] [--trace out.json]
//                       [--shot out.png] [--out rows.jsonl] [--query '&pathtiles=off'] [--mobile]
//
// --trace adds a Chrome trace of the measured window and prints main-thread / compositor task time per frame
// (CrRendererMain, VizCompositorThread): under software compositing the compositor, not the script, sets the frame rate.
// Interleave builds (A B A B …): the same build moves ±10–15 % between runs on a loaded machine.
import { chromium } from 'playwright-core';
import { appendFileSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: o } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, label: { type: 'string', default: 'run' },
  turns: { type: 'string', default: '30' }, libs: { type: 'string', default: '3' }, secs: { type: 'string', default: '15' }, nation: { type: 'string', default: '1' },
  trace: { type: 'string' }, shot: { type: 'string' }, out: { type: 'string' }, query: { type: 'string', default: '' }, mobile: { type: 'boolean', default: false },
} });
const root = resolve(o.dir) + sep, ORIGIN = 'https://r0ze998.github.io', PREFIX = '/wylls/';
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== ORIGIN || !u.pathname.startsWith(PREFIX)) return r.abort('blockedbyclient');
  let rel = decodeURIComponent(u.pathname.slice(PREFIX.length)); if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const full = normalize(join(root, rel));
  if (full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
// the map's draws, counted from the page's own module table (no source change)
const COUNT = `(() => { const S = globalThis.__perfPaths = { draws: 0, drawMs: 0, full: 0 };
  const hook = () => { const M = globalThis.__wyllsDemo?.modules?.['map/fmap.mjs']?.FrontierMap; if (!M) return setTimeout(hook, 100);
    const P = M.prototype, draw = P.draw; let stamp = -1;
    P.draw = function (...a) { if (this.stamp !== stamp) { stamp = this.stamp; S.full++; } const t = performance.now(); try { return draw.apply(this, a); } finally { S.drawMs += performance.now() - t; S.draws++; } }; };
  hook(); })();`;

const browser = await chromium.launch(muted({ headless: true }));
try {
  const view = o.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } };
  const ctx = await browser.newContext({ ...view, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  await ctx.addInitScript({ content: COUNT });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  const press = async (sel, ms = 4000) => { const l = page.locator(sel).first(), t0 = Date.now(); for (;;) { try { await l.waitFor({ state: 'attached', timeout: 800 }); await l.evaluate(el => el.scrollIntoView({ block: 'center' })); await l.click({ timeout: 1200 }); return true; } catch { if (Date.now() - t0 > ms) return false; await sleep(150); } } };
  const skip = () => page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await page.goto(`${ORIGIN}${PREFIX}?lang=en${o.query}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(o.nation)).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 60_000 });
  for (let i = 0; i < 240; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null).catch(() => false)) break; }
  await sleep(2000);
  const built = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).orders.filter(x => x.name === 'Build' && x.ok).length).catch(() => 0);
  for (let tries = 0; (await built()) < Number(o.libs) && tries < 20; tries++) {
    await page.keyboard.press('Escape').catch(() => {});
    const open = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.tab === 'holding' && document.getElementById('panel')?.dataset.drawer === 'open').catch(() => false);
    if (!open) await press('#tabs [data-tab="holding"]');
    await page.evaluate(() => { const d = document.querySelector('details[data-fold="v-build"]'); if (d && !d.open) d.open = true; });
    if (await press('#hp-build [data-act="build"][data-item="5"]:not([disabled])', 2500)) { await sleep(700); await press('#hand-pop [data-act="plot-here"]', 3000); await sleep(800); }
    await skip(); await sleep(700);
  }
  await page.keyboard.press('Escape').catch(() => {}); await press('[data-act="drawer-close"]', 1000);
  const libraries = await built();
  for (let i = 0; i < Number(o.turns); i++) {
    await page.evaluate(() => { const c = document.getElementById('demo-goal'); if (c?.classList.contains('folded')) c.querySelector('[data-dg="fold"]')?.click(); document.querySelector('#demo-goal [data-dg="sci"][data-tech]:not([disabled])')?.click(); }).catch(() => {});
    await skip(); await sleep(700);
  }
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(4000);
  let cdp = null; const events = [];
  if (o.trace) {
    cdp = await ctx.newCDPSession(page);
    cdp.on('Tracing.dataCollected', e => events.push(...e.value));
    await cdp.send('Tracing.start', { categories: 'toplevel,viz,cc,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
  }
  const m = await page.evaluate(secs => new Promise(done => {
    const S = globalThis.__perfPaths; S.draws = S.drawMs = S.full = 0;
    const d = []; let last = performance.now(); const t0 = last;
    const tick = now => { d.push(now - last); last = now; if (now - t0 < secs * 1000) requestAnimationFrame(tick); else {
      const s = d.slice(1).sort((a, b) => a - b), n = s.length, at = q => s[Math.min(n - 1, Math.floor(n * q))];
      done({ frames: n, fps: +(n / ((now - t0) / 1000)).toFixed(1), p50: +at(0.5).toFixed(1), p95: +at(0.95).toFixed(1), draws: S.draws, msPerDraw: +(S.drawMs / Math.max(1, S.draws)).toFixed(2), fullDraws: S.full });
    } };
    requestAnimationFrame(tick);
  }), Number(o.secs));
  let perFrame = null;
  if (cdp) {
    const done = new Promise(r => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await done;
    const names = {}; for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') names[`${e.pid}:${e.tid}`] = e.args.name;
    const busy = {}; for (const e of events) if (e.ph === 'X' && e.dur && (e.name === 'ThreadControllerImpl::RunTask' || e.name === 'RunTask')) { const k = names[`${e.pid}:${e.tid}`] ?? '?'; busy[k] = (busy[k] ?? 0) + e.dur / 1000; }
    perFrame = Object.fromEntries(Object.entries(busy).filter(([k]) => /CrRendererMain|VizCompositorThread/.test(k)).map(([k, v]) => [k, +(v / m.frames).toFixed(2)]));
    writeFileSync(o.trace, JSON.stringify({ traceEvents: events }));
  }
  const g = await page.evaluate(async () => { const g = (await globalThis.__wyllsDemo.world()).goal(); return { turn: g.turn, techs: (g.science?.techs ?? []).map(t => (t.known ? 1 : 0)).join(''), result: g.result?.state ?? null }; }).catch(() => null);
  if (o.shot) await page.screenshot({ path: o.shot });
  const row = { label: o.label, turns: Number(o.turns), libraries, ...m, msPerFrame: perFrame, goal: g, pageErrors: errors.length, at: new Date().toISOString() };
  console.log(JSON.stringify(row));
  if (o.out) appendFileSync(o.out, JSON.stringify(row) + '\n');
} finally { await browser.close(); }
