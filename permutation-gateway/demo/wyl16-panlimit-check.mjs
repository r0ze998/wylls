#!/usr/bin/env node
// wyl16-panlimit (owner #577 P-4 (a)): a battle playback asked for in a report is framed in the part of the map the
// HUD leaves free, also for a clash on the open land's edge; the camera is back, inside the pan's limit, afterwards.
// Headless Chromium (muted) on dist/ routed in the browser (no socket, no network). For each screen size:
//   join, let the AI nations' marches come until a clash offers View / Replay battle (the notices' list or a report);
//   press it; read where the effects layer asks the scene to stand (map.viewShowing) and the camera while it plays.
//
//   node wyl16-panlimit-check.mjs [--view 1440x900,390x844] [--shots DIR] [--turns 90]
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, view: { type: 'string', default: '1440x900,390x844' }, shots: { type: 'string' }, turns: { type: 'string', default: '90' } } });
const say = (...a) => console.log(...a), sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let TAG = '';
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} [${TAG}] ${what}`); if (!ok) fails.push(`[${TAG}] ${what}`); };
if (opt.shots) (await import('node:fs')).mkdirSync(opt.shots, { recursive: true });
const o = 'https://r0ze998.github.io', pre = '/wylls/', root = resolve(opt.dir) + sep;
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) return r.abort('blockedbyclient');
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  return full ? r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) }) : r.fulfill({ status: 404, body: 'not found' });
};
const browser = await chromium.launch(muted({ headless: true, channel: 'chromium' }));
try {
  for (const view of opt.view.split(',')) {
    const [width, height] = view.split('x').map(Number), touch = width < 1000;
    TAG = view;
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { deviceScaleFactor: 2 }), locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    await ctx.route('**/*', route);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    const press = async (sel, ms = 8000) => { const l = page.locator(sel).first(); try { await l.waitFor({ state: 'visible', timeout: ms }); if (touch) await l.tap({ timeout: 3000 }); else await l.click({ timeout: 3000 }); return true; } catch { return false; } };
    const world = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
    await page.goto(`${o}${pre}frontier/index.html?lang=en`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
    await press('[data-act="pick-faction"] >> nth=0');
    await press('[data-stable="join-go"]:not([disabled])');
    for (let i = 0; i < 160 && !(await world()).me; i++) await sleep(250);
    await sleep(1500);
    await press('[data-act="drawer-close"]', 1500);
    const VIEW = '[data-act="battle-play"]';
    let found = false, where = '';
    const look = async () => (await page.locator(VIEW).first().isVisible().catch(() => false));
    const openMore = async () => {
      const is = () => page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.tab === 'more' && document.getElementById('panel')?.dataset.drawer === 'open');
      if (await is()) { await press('#panel [data-act="report-close"], #panel [data-act="report-back"]', 500); return true; }
      await press('#tabs [data-tab="more"]', 3000); await sleep(700);
      return is();
    };
    const inMore = async () => {
      if (!(await openMore())) return false;
      const n = await page.evaluate(() => document.querySelectorAll('#panel [data-act="report-open"]').length);
      if (await look()) { where = 'notification list'; return true; }
      for (let k = 0; k < Math.min(n, 8); k++) {
        if (!(await press(`#panel [data-act="report-open"]:visible >> nth=${k}`, 2000))) break;
        await sleep(1500);
        if (await look()) { where = 'report'; return true; }
        await press('#panel [data-act="report-close"]', 1500); await sleep(500);
      }
      await press('[data-act="drawer-close"]', 1500);
      return false;
    };
    for (let i = 0; i < Number(opt.turns) && !found; i++) {
      await page.evaluate(() => globalThis.__wyllsDemo.skip(11_000));
      await sleep(1200);
      if (await look()) { found = true; where = 'toast'; } else if (i % 4 === 3) found = await inMore();
    }
    check(found, `a clash offers View / Replay (${where}, turn ${(await world()).turn})`);
    if (!found) { await ctx.close(); continue; }
    await sleep(where === 'toast' ? 8000 : 500);
    if (!(await look())) await inMore();
    // what the effects layer asks of the map for its scene, and the page as it is at that moment
    await page.evaluate(() => {
      const m = globalThis.__wyllsMap, g = globalThis;
      g.__asks = [];
      const vs = m.viewShowing.bind(m);
      m.viewShowing = (pt, cx, cy, zoom, ...r) => {
        const out = vs(pt, cx, cy, zoom, ...r);
        const boxes = (g.__wyllsHud?.noGo?.() ?? []).map(b => ({ id: b.id, x: b.x, y: b.y, w: b.width, h: b.height }));
        g.__asks.push({ cx, cy, zoom, out, boxes, report: !!g.__wyllsDemo.modules['fstate.mjs']?.FS?.report });
        return out;
      };
      g.__cam = () => ({ view: { ...m.cam.view }, drawn: { ...m.cam.drawn }, past: m.pastLimit(), inset: m.inset(), piece: document.body.dataset.fxPiece ?? null });
    });
    const before = await page.evaluate(() => globalThis.__cam());
    const inReport = await page.evaluate(() => !!globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.report);
    await press(VIEW);
    await page.waitForFunction(() => !!document.body.dataset.fxPiece, null, { timeout: 5000 }).catch(() => {});
    await sleep(900);
    const mid = await page.evaluate(() => globalThis.__cam());
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/${view}-${where.replace(/ /g, '-')}-playback.jpg`, type: 'jpeg', quality: 62, scale: 'css' });
    const ask = (await page.evaluate(() => globalThis.__asks))[0] ?? null;
    say(`     pressed in ${inReport ? 'a report' : 'the list'}; scene asked at ${ask ? `${Math.round(ask.cx)},${Math.round(ask.cy)}` : 'nowhere'}; camera ${JSON.stringify(mid.view)} past ${mid.past}; inset ${JSON.stringify(mid.inset)}`);
    check(!!ask, 'the scene asked the map for its place');
    if (ask) {
      check(ask.report === false, `no report stands when the scene is framed (${inReport ? 'the press was made in one' : 'none was open'})`);
      // inside the screen and clear of every piece that stays through a set piece (the drawer, the dock, the plaques)
      const stay = ask.boxes.filter(b => ['drawer', 'dock', 'plaque-left', 'plaque-right', 'dial'].includes(b.id));
      const under = stay.filter(b => ask.cx > b.x && ask.cx < b.x + b.w && ask.cy > b.y && ask.cy < b.y + b.h).map(b => b.id);
      check(ask.cx > 0 && ask.cx < width && ask.cy > 0 && ask.cy < height, `the scene's place is on screen (${Math.round(ask.cx)},${Math.round(ask.cy)} of ${view})`);
      check(!under.length, `and under no piece of the HUD that stays (${under.join(', ') || 'none'})`);
      const dock = stay.find(b => b.id === 'dock');
      if (dock && !touch) check(ask.cy < dock.y - 60, `clear of the dock (${Math.round(ask.cy)} < ${dock.y} − 60)`);
      check(Math.abs(mid.view.x - ask.out.x) < 0.5 && Math.abs(mid.view.y - ask.out.y) < 0.5 && Math.abs(mid.drawn.x - ask.out.x) < 0.5 && Math.abs(mid.drawn.y - ask.out.y) < 0.5, 'the camera is exactly where the scene asked (no limit held the flight)');
    }
    await page.waitForFunction(() => !document.body.dataset.fxPiece, null, { timeout: 9000 }).catch(() => {});
    await sleep(1500);
    const after = await page.evaluate(() => globalThis.__cam());
    check(Math.abs(after.view.x - before.view.x) < 0.5 && Math.abs(after.view.y - before.view.y) < 0.5 && Math.abs(after.view.zoom - before.view.zoom) < 0.001, `after the playback the camera is back where it was (${JSON.stringify(after.view)})`);
    check(after.past === 0, `and inside the pan's limit (past ${after.past})`);
    check(errors.length === 0, `no page errors (${errors.join(' | ').slice(0, 200)})`);
    await ctx.close();
  }
} finally { await browser.close(); }
say(fails.length ? `\n${fails.length} FAILED:\n${fails.join('\n')}` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
