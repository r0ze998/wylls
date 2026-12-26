#!/usr/bin/env node
// chart-wording (owner r0ze 2026-12-17 10:23, Q-DM1217-1 (a)): on each screen of the walletless demo, does the world
// chart 「全体図」 still open — the map's World key, the M key, the March card's 「全体図から選ぶ」 — and does any text
// still promise it? infinite-zoomout (#719) gave the demo the REGIONAL camera (map/camera.mjs REGION, demo/src/
// camera-start.mjs): the World key is gone, M and the March card's far way zoom out as far as the camera goes (a slice
// of the battlefield, never the whole world). Headless Chromium on dist/ routed in the browser (no socket, no network),
// muted (--mute-audio + the game's sound and music off before any script runs). Joins by the world's keyless test join
// and stands a host by the world's test premise (placeHost): no key, nothing signed.
//
//   node chart-wording-check.mjs [--dir dist] [--view 1440x900,390x844,844x390,667x375] [--query ',classic=1']
//        [--lang ja,en] [--shots DIR] [--tag now] [--report]   (--report: measure and print, never fail on the wording)
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, view: { type: 'string', default: '1440x900,390x844,844x390,667x375' }, query: { type: 'string', default: ',classic=1' }, lang: { type: 'string', default: 'ja,en' }, shots: { type: 'string', default: '' }, tag: { type: 'string', default: 'now' }, report: { type: 'boolean', default: false } } });
const say = (...a) => console.log(...a), sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) await mkdir(opt.shots, { recursive: true });
/** The words that promise the world chart (JA and EN). */
const CHART_WORDS = /全体図|world chart/i;
let fails = 0;
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : (opt.report ? 'note' : 'FAIL')} ${what}`); if (!ok && !opt.report) fails++; };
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
const rows = [];
const browser = await chromium.launch(muted({ headless: true, channel: 'chromium' }));
try {
  for (const lang of opt.lang.split(',')) for (const query of opt.query.split(',')) for (const view of opt.view.split(',')) {
    const name = `${lang}-${query ? query.replace(/=.*/, '') : 'war'}-${view}`;
    const [width, height] = view.split('x').map(Number), touch = width < 1000 || height < 500;
    say(`${name}`);
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { deviceScaleFactor: 1 }), locale: lang === 'en' ? 'en-US' : 'ja-JP', timezoneId: 'UTC', serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('wylls-bgm:v1', '{"v":1,"on":false}'); localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); } catch {} const A = globalThis.AudioContext; if (A) A.prototype.resume = function () { return Promise.resolve(); }; HTMLMediaElement.prototype.play = function () { this.muted = true; return Promise.resolve(); }; });
    await ctx.route('**/*', route);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    const press = async (sel, ms = 8000) => { const l = page.locator(sel).first(); try { await l.waitFor({ state: 'visible', timeout: ms }); if (touch) await l.tap({ timeout: 3000 }); else await l.click({ timeout: 3000 }); return true; } catch { return false; } };
    const world = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
    const skip = async n => { for (let i = 0; i < n; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(11_000)); await sleep(1300); } };
    const cam = () => page.evaluate(() => { const m = globalThis.__wyllsMap, v = m.cam.view; return { zoom: +v.zoom.toFixed(3), x: Math.round(v.x), y: Math.round(v.y), lod: m.lod, min: +m.zoomMin().toFixed(3), chartOn: !!m.chartOn() }; });
    const settle = async () => { await sleep(600); await page.waitForFunction(() => !globalThis.__wyllsMap.cam.moving, null, { timeout: 8000 }).catch(() => {}); await sleep(500); };
    const shot = async st => { if (opt.shots) await page.screenshot({ path: join(opt.shots, `${opt.tag}-${name}-${st}.png`) }); };
    await page.goto(`${o}${pre}frontier/index.html?lang=${lang}${query ? `&${query}` : ''}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
    if (await page.locator('[data-du="go"]').isVisible().catch(() => false)) await press('[data-du="go"]', 3000);
    await sleep(1200);
    const row = { name };
    row.label = await page.evaluate(() => document.getElementById('frontier-map')?.getAttribute('aria-label') ?? '');
    row.tools = await page.evaluate(() => [...document.querySelectorAll('.map-btn[data-map]')].map(b => `${b.dataset.map}${b.getClientRects().length ? '' : '(hidden)'}`).join('/'));
    check(!/(^|\/)chart/.test(row.tools), `no World key among the map's buttons (${row.tools})`);
    // M: from the opening view, then again
    await settle();
    // (the opening already rests at the farthest zoom: come in close first, as a player looking at a village is)
    await page.evaluate(() => { const m = globalThis.__wyllsMap; m.setView({ zoom: 1.6 }, { clamp: true }); m.cam.finish?.(); });
    await settle();
    const c0 = await cam();
    await page.locator('#frontier-map').focus();
    await page.keyboard.press('m'); await settle();
    const c1 = await cam();
    await shot('after-M');
    await page.keyboard.press('m'); await settle();
    const c2 = await cam();
    row.m = { before: c0, after: c1, again: c2 };
    check(!c1.chartOn && !c2.chartOn, `M opens no world chart (chartOn ${c1.chartOn}/${c2.chartOn}); zoom ${c0.zoom} → ${c1.zoom} (farthest ${c1.min}) → ${c2.zoom}, lod ${c1.lod}`);
    check(!CHART_WORDS.test(row.label), `the map's aria-label promises no world chart: "${row.label}"`);
    // the March card: join (keyless test join), a host at the village (test premise), March, its far ways
    const faction = await page.evaluate(() => Number(document.querySelectorAll('[data-act="pick-faction"]')[2]?.dataset.faction ?? 2));
    await page.evaluate(async f => (await globalThis.__wyllsDemo.world()).testPlay.join(f), faction);
    for (let i = 0; i < 20 && !(await world()).me; i++) await sleep(300);
    await sleep(2500);
    await page.evaluate(async () => { const w = await globalThis.__wyllsDemo.world(), me = w.summary().me; return w.testPlay.placeHost({ p: me.village[0], q: me.village[1], tile: me.tile }, 500); });
    await sleep(1500);
    let host = (await world()).me?.hosts?.[0];
    for (let i = 0; i < 8; i++) { const w = await world(), h = w.me.hosts[0]; if (h && h.state === 1 && h.readyBell < w.turn) break; await skip(1); }
    host = (await world()).me?.hosts?.[0];
    if (await page.locator('.hand-pop .pop-x').count()) await press('.hand-pop .pop-x', 1500);
    // (a phone opens the village's sheet on joining: it lies over the host bar)
    await press('[data-act="drawer-close"]', 1500);
    for (let i = 0; i < 3 && !(await page.locator('.hand-march').count()); i++) { await press(`.hand [data-act="hand-host"][data-host="${host?.id}"]`, 3000); await sleep(800); }
    for (let i = 0; i < 4 && !(await page.locator('.hand-pop [data-act="hand-far"]').count()); i++) { await press('.hand-march', 3000); await sleep(1200); }
    const far = await page.evaluate(() => [...document.querySelectorAll('.hand-pop [data-act="hand-far"]')].map(b => ({ how: b.dataset.how, text: b.textContent.trim(), shown: b.getClientRects().length > 0 })));
    row.far = far;
    await shot('march-card');
    const chartBtn = far.find(b => b.how === 'chart');
    check(!!chartBtn, `the March card is open with its far ways (${far.map(b => `${b.how}:"${b.text}"${b.shown ? '' : ' hidden'}`).join(', ') || 'none'})`);
    if (chartBtn) {
      check(!CHART_WORDS.test(chartBtn.text), `the March card's zoom-out way promises no world chart: "${chartBtn.text}"`);
      await settle();
      const f0 = await cam();
      await page.evaluate(() => document.querySelector('.hand-pop [data-act="hand-far"][data-how="chart"]').click());
      await settle();
      const f1 = await cam();
      row.farPress = { before: f0, after: f1 };
      await shot('after-far');
      check(!f1.chartOn, `its press opens no world chart; it zooms ${f0.zoom} → ${f1.zoom} (farthest ${f1.min}), lod ${f1.lod}`);
    }
    check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(' | ')}`);
    row.errors = errors.length;
    rows.push(row);
    await ctx.close();
  }
} finally { await browser.close(); }
if (opt.shots) await writeFile(join(opt.shots, `${opt.tag}-rows.json`), JSON.stringify(rows, null, 1));
say(fails ? `chart-wording: ${fails} FAIL` : 'chart-wording: all ok');
process.exit(fails ? 1 : 0);
