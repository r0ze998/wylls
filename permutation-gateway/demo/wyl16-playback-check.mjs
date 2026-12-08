#!/usr/bin/env node
// wyl16-playback (r0ze WYL-16): the clash notice's View plays the SHORT battle playback in the walletless demo.
// Headless Chromium (muted) on dist/ routed in the browser (no socket, no network). For each screen size:
//   join, let the AI nations' marches come until a clash notice offers View; press it; measure the frames while the
//   playback runs (fps, long frames), the time to its result, that the numbers it draws are the report's own, that the
//   Skip stands clear of the HUD (goal card, top strip, dock) and skips; with reduced motion: no Skip, the result at once;
//   the settings row "Screen shake" turns the shake off.
//
//   node wyl16-playback-check.mjs [--view 1440x900,390x844] [--lang en] [--shots DIR] [--turns 40]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, view: { type: 'string', default: '1440x900,390x844' },
  lang: { type: 'string', default: 'en' }, shots: { type: 'string' }, turns: { type: 'string', default: '45' }, shell: { type: 'boolean', default: false }, modes: { type: 'string', default: 'full,reduced' }, train: { type: 'boolean', default: false }, nation: { type: 'string', default: '2' },
} });
const say = (...a) => console.log(...a), sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let TAG = '';
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} [${TAG}] ${what}`); if (!ok) fails.push(`[${TAG}] ${what}`); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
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

// in the page: a frame recorder and a recorder of the loss numbers the battle canvas draws
const RECORDER = () => {
  const g = globalThis;
  g.__frames = []; g.__rec = false;
  const loop = t => { if (g.__rec) g.__frames.push(t); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  g.__drawn = [];
  const ft = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, ...a) { if (g.__rec && /^[−-]\s?[\d,]+/.test(String(text))) g.__drawn.push([performance.now(), String(text)]); return ft.call(this, text, ...a); };
};
const stats = (frames, from, to) => {
  const f = frames.filter(t => t >= from && t <= to), d = f.slice(1).map((t, i) => t - f[i]);
  if (!d.length) return { n: 0 };
  const sorted = [...d].sort((a, b) => a - b), mean = d.reduce((a, b) => a + b, 0) / d.length;
  const longAt = f.slice(1).map((t, i) => [Math.round(f[i] - from), Math.round(t - f[i])]).filter(x => x[1] > 50);
  return { longAt, n: f.length, fps: Math.round(1000 / mean * 10) / 10, p95: Math.round(sorted[Math.floor(d.length * 0.95)] * 10) / 10, max: Math.round(sorted.at(-1) * 10) / 10, long: d.filter(x => x > 50).length, over25: d.filter(x => x > 25).length };
};
const HUD = '#demo-goal, .top-strip, #topbar, #tabs, .dock, #hud-top, #dial, .bell-chip, #res-strip';

// (full Chromium in the new headless mode — `channel: 'chromium'` — draws canvases on the GPU as a desktop browser does;
//  the headless shell is CPU-only and measures the machine's software rasteriser, not the page: `--shell` to compare)
const browser = await chromium.launch(muted({ headless: true, ...(opt.shell ? {} : { channel: 'chromium' }) }));
const results = [];
try {
  for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) for (const reduce of opt.modes.split(',').map(m => m === 'reduced')) {
    const [width, height] = view.split('x').map(Number), touch = width < 1000;
    TAG = `${view} ${lang}${reduce ? ' reduced' : ''}`;
    const ctx = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { deviceScaleFactor: 2 }), reducedMotion: reduce ? 'reduce' : 'no-preference', locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    await ctx.route('**/*', route);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(RECORDER);
    const press = async (sel, ms = 8000) => { const l = page.locator(sel).first(); try { await l.waitFor({ state: 'visible', timeout: ms }); if (touch) await l.tap({ timeout: 3000 }); else await l.click({ timeout: 3000 }); return true; } catch { return false; } };
    const world = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
    const shot = async n => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${view}-${lang}${reduce ? '-reduced' : ''}-${n}.jpg`, type: 'jpeg', quality: 62, scale: 'css' }); };
    await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
    await press(`[data-act="pick-faction"] >> nth=${opt.nation}`);
    await press('[data-stable="join-go"]:not([disabled])');
    for (let i = 0; i < 160 && !(await world()).me; i++) await sleep(250);
    check(!!(await world()).me, 'joined');
    await sleep(1500);
    await press('[data-act="drawer-close"]', 1500);
    // (a garrison: the AI nations' attacks on the village are then the viewer's own clashes, with a notice and its View)
    if (opt.train) for (let k = 0; k < 3; k++) {
      await press('.hand-train', 3000); await press('.hand-pop .pop-presets button:last-child', 2000);
      await press('.hand-pop [data-act="train"]:not([disabled])', 3000); await sleep(600);
      if (await page.locator('.hand-pop .pop-x').count()) await press('.hand-pop .pop-x', 1500);
      await page.evaluate(() => globalThis.__wyllsDemo.skip(11_000)); await sleep(1200);
    }
    // the AI nations' marches come; a clash of the viewer's gives a notice with View
    const VIEW = '[data-act="battle-play"]';
    let found = false, where = '';
    const look = async () => (await page.locator(VIEW).first().isVisible().catch(() => false));
    // the notices' list (More: "Notifications", each battle with View) and, failing that, a recent clash's report (Replay battle)
    const openMore = async () => {
      const is = () => page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.tab === 'more' && document.getElementById('panel')?.dataset.drawer === 'open');
      if (await is()) { await press('#panel [data-act="report-close"], #panel [data-act="report-back"]', 500); return true; }
      await press('#tabs [data-tab="more"]', 3000); await sleep(700);
      return is();
    };
    const inMore = async () => {
      if (!(await openMore())) return false;
      const offer = await page.evaluate(() => ({ play: document.querySelectorAll('#panel [data-act="battle-play"]').length, reports: document.querySelectorAll('#panel [data-act="report-open"]').length }));
      if (process.env.WYL16_DEBUG) say(`     more: ${JSON.stringify(offer)} ${offer.reports ? JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('#panel [data-act="report-open"]')].map(e => [e.getClientRects().length, e.closest('details')?.open ?? null, (e.innerText || '').slice(0, 40)]))) : ''}`);
      if (await look()) { where = 'notification list'; return true; }
      for (let k = 0; k < Math.min(offer.reports, 8); k++) {
        if (!(await press(`#panel [data-act="report-open"]:visible >> nth=${k}`, 2000))) break;
        await sleep(1500);
        if (await look()) { where = 'report'; return true; }
        if (process.env.WYL16_DEBUG) say(`     report ${k}: ${(await page.evaluate(() => document.getElementById('panel')?.innerText ?? '')).replace(/\s+/g, ' ').slice(0, 160)}`);
        await press('#panel [data-act="report-close"]', 1500); await sleep(500);
      }
      await press('[data-act="drawer-close"]', 1500);
      return false;
    };
    for (let i = 0; i < Number(opt.turns) && !found; i++) {
      await page.evaluate(() => globalThis.__wyllsDemo.skip(11_000));
      await sleep(1200);
      if (await look()) { found = true; where = 'toast'; }
      else if (i % 4 === 3) found = await inMore();
    }
    check(found, `a clash offers View / Replay (${where}, turn ${(await world()).turn})`);
    if (!found) { await shot('no-view'); await ctx.close(); continue; }
    // let the page's own auto scene (if any) finish
    await sleep(where === 'toast' ? 8000 : 500);
    const back = async () => { if (await look()) return true; return inMore(); };
    const key = await page.locator(VIEW).first().evaluate(b => `${b.dataset.p},${b.dataset.q},${b.dataset.bell}`);
    // 0. the map at rest, the baseline (same page, same size, one second)
    await page.evaluate(() => { globalThis.__frames = []; globalThis.__rec = true; });
    await sleep(1500);
    const base = await page.evaluate(() => { globalThis.__rec = false; return globalThis.__frames; });
    const bst = stats(base, base[0] ?? 0, base.at(-1) ?? 0);
    // 1. the playback, measured (no screenshots while measuring)
    await page.evaluate(() => { globalThis.__frames = []; globalThis.__drawn = []; globalThis.__rec = true; globalThis.__t0 = performance.now(); });
    await press(VIEW);
    const t0 = await page.evaluate(() => globalThis.__t0);
    const skipSel = '[data-act="battle-skip"]';
    let skipSeen = null;
    if (!reduce) { await page.locator(skipSel).waitFor({ state: 'visible', timeout: 4000 }).then(() => { skipSeen = true; }).catch(() => { skipSeen = false; }); }
    // the Skip stands clear of the HUD: the browser answers the button at its centre, and no HUD box overlaps it
    const clear = reduce ? null : await page.evaluate(([sel, hud]) => {
      const b = document.querySelector(sel); if (!b || b.hidden) return { shown: false };
      const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const hit = [...document.querySelectorAll(hud)].filter(e => { const q = e.getBoundingClientRect(); return q.width > 0 && q.height > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none' && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; }).map(e => e.id || e.className);
      return { shown: true, self: top === b, overlaps: hit, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], font: getComputedStyle(b).fontFamily.slice(0, 60) };
    }, [skipSel, HUD]);
    await page.waitForFunction(() => !document.body.dataset.fxPiece, null, { timeout: 9000 }).catch(() => {});
    const t1 = await page.evaluate(() => performance.now());
    await page.evaluate(() => { globalThis.__rec = false; });
    const { frames, drawn } = await page.evaluate(() => ({ frames: globalThis.__frames, drawn: globalThis.__drawn }));
    const st = stats(frames, t0, t1);
    const firstLoss = drawn.length ? Math.round(drawn[0][0] - t0) : null;
    const finalNums = [...new Set(drawn.slice(-6).map(x => x[1].replace(/[^\d]/g, '')))];
    say(`     baseline (map at rest) ${JSON.stringify(bst)}`);
    say(`     frames ${JSON.stringify(st)}; piece ${Math.round(t1 - t0)} ms; first loss number at ${firstLoss} ms; final numbers ${finalNums.join(' / ')}; skip ${skipSeen} ${JSON.stringify(clear)}`);
    if (!reduce) {
      check(skipSeen === true, 'a Skip button while it plays');
      check(clear?.self === true && !clear.overlaps.length, `the Skip is clear of the HUD (${JSON.stringify(clear?.overlaps)})`);
      check(t1 - t0 < 4600, `the whole piece is short (${Math.round(t1 - t0)} ms incl. the flight and the result's stay)`);
      check(st.fps >= (touch ? 50 : 55) && st.long <= 1, `first press smooth (${st.fps} fps, ${st.long} frames > 50 ms; the map at rest: ${bst.fps} fps)`);
    } else {
      check(skipSeen === null && !(await page.locator(skipSel).isVisible().catch(() => false)), 'reduced: no Skip');
      check(firstLoss !== null && firstLoss < 1200, `reduced: the result's numbers at once (${firstLoss} ms after the press, incl. reading the record)`);
    }
    // 2. the report's own numbers equal what the playback drew
    if (where !== 'report') { await back(); await press(`[data-act="report-open"][data-bell="${key.split(',')[2]}"]`, 3000) || await press('[data-act="report-open"]', 3000); }
    else { await openMore(); await press(`#panel [data-act="report-open"][data-bell="${key.split(",")[2]}"]:visible`, 3000); }
    await sleep(1500);
    const report = await page.evaluate(() => document.getElementById('panel')?.innerText ?? '');
    if (opt.shots) (await import('node:fs')).writeFileSync(`${opt.shots}/${view}-${lang}${reduce ? '-reduced' : ''}-report.txt`, report);
    const repNums = finalNums.filter(n => n && report.replace(/[^\d\n ]/g, ' ').split(/\s+/).includes(n));
    check(finalNums.length > 0 && repNums.length === finalNums.length, `the numbers the playback ended on are the report's (${finalNums.join(', ')} in report: ${repNums.join(', ')})`);
    await shot('report');
    await press('[data-act="drawer-close"]', 1500);
    // 3. a second press, measured again: the art is decoded and cached now (the first press pays that once)
    let warm = null;
    if (!reduce) {
      await back();
      await page.evaluate(() => { globalThis.__frames = []; globalThis.__rec = true; globalThis.__t0 = performance.now(); });
      await press(VIEW, 3000);
      const w0 = await page.evaluate(() => globalThis.__t0);
      await page.waitForFunction(() => !!document.body.dataset.fxPiece, null, { timeout: 5000 }).catch(() => {});
      await page.waitForFunction(() => !document.body.dataset.fxPiece, null, { timeout: 9000 }).catch(() => {});
      const w1 = await page.evaluate(() => { globalThis.__rec = false; return performance.now(); });
      warm = stats(await page.evaluate(() => globalThis.__frames), w0, w1);
      say(`     warm second press ${JSON.stringify(warm)}`);
      check(warm.fps >= (touch ? 50 : 55) && warm.long === 0, `second press smooth (${warm.fps} fps, ${warm.long} frames > 50 ms)`);
    }
    // 4. stills of the sequence + the Skip (another press; screenshots slow the page, so no timing here)
    if (!reduce) {
      await sleep(600);
      await back(); await press(VIEW, 3000);
      await page.waitForFunction(() => !!document.body.dataset.fxPiece, null, { timeout: 5000 }).catch(() => {});
      // (the camera's 0.5 s flight first; then stills through the sequence — each screenshot costs some time itself)
      for (const [ms, n] of [[700, 'a-move'], [250, 'b-attack'], [250, 'c-kill'], [500, 'd-result']]) { await sleep(ms); await shot(n); }
      await page.waitForFunction(() => !document.body.dataset.fxPiece, null, { timeout: 9000 }).catch(() => {});
      await sleep(500);
      await back(); await press(VIEW, 3000);
      await page.locator(skipSel).waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
      await sleep(250);
      await shot('e-skip-button');
      await page.evaluate(() => { globalThis.__pieceOff = null; new MutationObserver((l, ob) => { if (!document.body.dataset.fxPiece) { globalThis.__pieceOff = performance.now(); ob.disconnect(); } }).observe(document.body, { attributes: true, attributeFilter: ['data-fx-piece'] }); });
      const ts = await page.evaluate(() => performance.now());
      if (touch) await page.locator(skipSel).tap({ timeout: 2000 }).catch(() => {}); else await page.locator(skipSel).click({ timeout: 2000 }).catch(() => {});
      const gone = await page.locator(skipSel).waitFor({ state: 'detached', timeout: 1500 }).then(() => true).catch(() => false);
      await sleep(150);
      await shot('f-skipped');
      await page.waitForFunction(() => !document.body.dataset.fxPiece, null, { timeout: 6000 }).catch(() => {});
      const after = await page.evaluate(() => globalThis.__pieceOff ?? performance.now());
      check(gone, 'Skip: the button goes at once');
      check(after - ts < 2200, `Skip: the result stands and leaves in ${Math.round(after - ts)} ms`);
      // the setting: More → Screen shake Off
      if (await openMore()) {
        await sleep(600);
        const off = await press('[data-act="fx-shake"][data-v="off"]', 3000);
        await sleep(300);
        const pressed = await page.locator('[data-act="fx-shake"][data-v="off"]').getAttribute('aria-pressed').catch(() => null);
        const ui = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.ui?.shake);
        check(off && pressed === 'true' && ui === 'off', `Screen shake: Off (aria-pressed ${pressed}, FS.ui.shake ${ui})`);   // (#575's one stored form, 'on' | 'off')
        await page.locator('[data-act="fx-shake"]').first().scrollIntoViewIfNeeded().catch(() => {});
        await shot('g-setting');
        await press('[data-act="fx-shake"][data-v="on"]', 2000);
        await press('[data-act="drawer-close"]', 1500);
      }
    }
    check(!errors.length, `no page errors (${errors.slice(0, 2).join(' | ')})`);
    results.push({ view, lang, reduce, baseline: bst, frames: st, warm, pieceMs: Math.round(t1 - t0), firstLoss, finalNums, clear });
    await ctx.close();
  }
} finally { await browser.close(); }
say(JSON.stringify(results));
say(fails.length ? `\n${fails.length} FAILED:\n${fails.join('\n')}` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
