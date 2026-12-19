#!/usr/bin/env node
// fix-lp84b — loop-play84's LP84-5 and LP84-8 in the browser: headless Chromium (muted, and the game's own sound off) on
// the REAL Pages host name, dist/ routed in the browser (no socket; every other request refused and counted; only GET).
//
//   node fix-lp84b-check.mjs [--dir dist] [--view 1440x900,390x844,667x375] [--lang en,ja] [--shots DIR] [--nation 0] [--only C1,E1,E2]
//
//   C1  (LP84-5) after joining, "Choose your first building" opens the Village drawer with the build card at its head:
//       its title is the topmost element at its own place (not under the phone sheet's title band) and inside the
//       scroller's view; on a desktop the land card above it is out of the view (its upkeep paragraph opened the drawer)
//   E1  (LP84-8) Effects off: a rival completes the great work and the game ends on that poll (the goal record is
//       DRESSED, as fix-lp77-check.mjs): while the result card stands, no "great work complete" banner stands
//   E2  (control) Effects full, same dressing: the completion banner plays and the result card waits for it (unchanged)
// Always: no request off the host, no non-GET, no page error.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '667x375,390x844,1366x768,1440x900' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
  only: { type: 'string', default: 'C1,E1,E2' },
} });
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let oks = 0;
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
// (the game's own sound off before the page starts, on top of --mute-audio: owner rule 2026-12-08 20:12)
const SILENT = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ on: false })); } catch { /* no storage */ } };

const browser = await chromium.launch(muted({ headless: true }));
const me = Number(opt.nation), only = new Set(opt.only.split(','));
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, JA = lang === 'ja';
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(SILENT);
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    // (J1 watches every toast from the join on)
    await page.evaluate(() => { globalThis.__flp84bToasts = []; new MutationObserver(() => { for (const t of document.querySelectorAll('.toast')) { const s = t.textContent.replace(/\s+/g, ' ').trim(); if (s && !globalThis.__flp84bToasts.includes(s)) globalThis.__flp84bToasts.push(s); } }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
    await page.locator('[data-act="pick-faction"]').nth(me).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    const sound = await page.evaluate(() => [localStorage.getItem('ps-ffx:v1'), localStorage.getItem('wylls-bgm:v1')].join(' '));
    check(/"muted":true/.test(sound) && /"on":false/.test(sound), `${TAG} the game's sound and music are off (${sound})`);


    if (only.has('C1')) {
      await page.locator('[data-act="home-begin"]').first().click({ timeout: 10_000 });
      await sleep(1200);
      const c = await page.evaluate(() => {
        const h = document.getElementById('hp-build-h'), claim = document.getElementById('hp-land-claim');
        const sc = innerWidth < 760 ? document.getElementById('panel') : document.getElementById('panel-body');
        if (!h || !sc) return null;
        const r = h.getBoundingClientRect(), s = sc.getBoundingClientRect(), t = document.elementFromPoint(r.left + 24, r.top + 6);
        const band = document.querySelector('#panel > .panel-head');
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), sTop: Math.round(s.top), sBottom: Math.round(Math.min(s.bottom, innerHeight)), self: !!t && h.contains(t), on: t ? String(t.id || t.className || t.tagName).slice(0, 40) : null,
          band: band ? Math.round(band.getBoundingClientRect().bottom) : null, claimBottom: claim ? Math.round(claim.getBoundingClientRect().bottom) : null, text: h.textContent.replace(/\s+/g, ' ').trim() };
      });
      say(`  C1 ${JSON.stringify(c)}`);
      if (check(!!c, `${TAG} C1 the build card is in the drawer`)) {
        check(/Choose your first building|最初の建設を選ぶ/.test(c.text), `${TAG} C1 its title reads "${c.text}"`);
        check(c.self, `${TAG} C1 the title is the topmost element at its place (found ${c.on})`);
        check(c.top >= c.sTop - 1 && c.bottom <= c.sBottom, `${TAG} C1 the title is inside the scroller's view (${c.top}–${c.bottom} of ${c.sTop}–${c.sBottom})`);
        if (!phone) check(c.claimBottom === null || c.claimBottom <= c.sTop + 2, `${TAG} C1 the land card (its upkeep paragraph) is above the view (bottom ${c.claimBottom}, view top ${c.sTop})`);
        else check(c.band === null || c.top >= c.band, `${TAG} C1 the title is below the sheet's title band (${c.top} ≥ ${c.band})`);
      }
      await shot('c1');
    }
    for (const [id, mode] of [['E1', 'off'], ['E2', 'full']]) {
      if (!only.has(id)) continue;
      // a fresh look each time: the result of the previous dressing is taken away by reloading the page's state
      if (id === 'E2' && only.has('E1')) { say(`  (E2 runs in its own context: skipped after E1 in the same page)`); continue; }
      await page.evaluate(m => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: m }; }, mode);
      const words = await page.evaluate(me => globalThis.__wyllsDemo.world().then(live => {
        const goal = live.goal.bind(live);
        globalThis.__lp84bStage = 0;
        let at = null;
        live.goal = (...a) => {
          const g = goal(...a);
          if (!g || g.posted === null || !globalThis.__lp84bStage || !g.economy) return g;
          const foe = (me + 2) % 6, real = (g.economy.sites ?? []).find(x => x.nation === foe) ?? (g.economy.sites ?? [])[0];
          if (!real) return g;
          const done = globalThis.__lp84bStage >= 2;
          at ??= g.turn;
          const site = { ...real, nation: foe, share: done ? 1 : 0.9, done: done ? at : null };
          const out = { ...g, economy: { ...g.economy, sites: [...g.economy.sites.filter(x => x.nation !== foe), site] } };
          if (done) out.result = { state: 'lost', bell: at, nations: [foe], paths: [{ path: 'economy', nations: [foe] }], judgedBell: at };
          return out;
        };
        return document.documentElement.lang;
      }), me);
      await page.evaluate(() => { globalThis.__lp84bStage = 1; });
      await sleep(2200);
      await page.evaluate(() => {
        globalThis.__lp84bStage = 2;
        const log = globalThis.__lp84bLog = { both: 0, banner: 0, result: 0, firstResult: null, lastBanner: null, titles: [] };
        const t0 = performance.now();
        const seen = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity || 1) > 0.05; };
        const iv = setInterval(() => {
          const t = Math.round(performance.now() - t0);
          const bs = [...document.querySelectorAll('.fx-banner')].filter(b => seen(b) && /great work|大建造物/i.test(b.textContent));
          const res = !!document.getElementById('demo-result');
          if (bs.length) { log.banner++; log.lastBanner = t; for (const b of bs) { const s = b.textContent.replace(/\s+/g, ' ').trim(); if (!log.titles.includes(s)) log.titles.push(s); } }
          if (res) { log.result++; log.firstResult ??= t; }
          if (bs.length && res) log.both++;
          if (t > 11_000) clearInterval(iv);
        }, 100);
      });
      await sleep(2000);
      await shot(`${id.toLowerCase()}-mid`);
      await sleep(9600);
      const log = await page.evaluate(() => globalThis.__lp84bLog);
      say(`  ${id} (${mode}, lang ${words}) ${JSON.stringify(log)}`);
      check(log.result > 0, `${TAG} ${id} the result card came (first at ${log.firstResult} ms)`);
      check(log.both === 0, `${TAG} ${id} no great-work banner stands while the result card is up (${log.both} samples of 100 ms)`);
      if (mode === 'full') check(log.banner > 0 && log.lastBanner <= log.firstResult, `${TAG} ${id} effects on: the banner played (${log.banner} samples, last ${log.lastBanner} ms) before the result (${log.firstResult} ms)`);
      else check(log.banner === 0, `${TAG} ${id} effects off: no completion banner at the end (${log.banner} samples)`);
      await shot(id.toLowerCase());
    }

    check(!problems.length, `${TAG} no page error (${problems.join(' | ').slice(0, 300)})`);
  } catch (e) { check(false, `${TAG} ${e.message.split('\n')[0]}`); await shot('error'); }
  await ctx.close();
}
await browser.close();
check(!offsite.length, `no request off the host / no non-GET (${offsite.slice(0, 3).join(' ')})`);
say(`\n${oks} ok, ${fails.length} failed`);
for (const f of fails) say(`  FAIL ${f}`);
process.exit(fails.length ? 1 : 0);
