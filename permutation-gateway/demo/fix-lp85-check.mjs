#!/usr/bin/env node
// fix-lp85-advice — LP85-13 (owner r0ze 2026-12-10 10:58, Q-LP85-2 ★a) in the browser: until the guide reaches 6/6 the
// "While you wait" rail and the village drawer only repeat the guide's current step; after it, both are as before.
// Headless Chromium on the REAL Pages host name, dist/ routed in the browser (no socket; every other request refused and
// counted; only GET), real clicks / taps. MUTED twice: --mute-audio (scripts/browser/muted.mjs) AND the game's own sound
// off before the page loads (ps-ffx:v1 muted, wylls-bgm:v1 off, wylls-bell:v1 off).
//
//   node fix-lp85-check.mjs [--dir dist] [--runs en-1440x900-click,...] [--shots DIR]
//
//   A1 guide 1/6 (nothing built): the rail repeats the build step (data-wait-guide="build", "Guide 1/6"), no "Looking
//      ahead", no "Things you can do", no "Recompute" / "chain record"
//   A2 the village drawer: the guide step on top (data-guide-repeat="build"), the build card first and marked
//   A3 the first building through the guide's own press (ob-go → Farm → a tile): while it builds the guide says to prepare
//      troops, and once built (60 s; ×50) it is 2/6 Train — either way the drawer puts the troops card first and the rail
//      still repeats the guide
//   A4 every later step through the guide's "Skip this step" (2/6 … 5/6): the rail repeats that step, never advice
//   A5 after 6/6: the rail is as before (its outlook / suggestions are back, no guide block), the drawer has no guide strip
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
  runs: { type: 'string', default: 'en-1440x900-click,ja-1440x900-click,en-390x844-tap,ja-390x844-tap,en-667x375-tap,ja-667x375-tap' }, shots: { type: 'string' },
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
const browser = await chromium.launch(muted({ headless: true }));
const SOUND_OFF = () => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage */ }
};
const ADVICE = /Looking ahead|Things you can do|Recompute|chain record|Idle in your village|この先の見込み|できること|使われずに貯まっています|計算し直/;
const STEP_IDS = ['build', 'train', 'muster', 'march', 'castle'];

for (const run of opt.runs.split(',')) {
  const [lang, view, input, nation = '1'] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 760;
  const TAG = run;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  await ctx.addInitScript(SOUND_OFF);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  // (the toasts are closed before a still, so they do not cover the rail or the drawer — their own close button, by DOM)
  const shot = async name => {
    if (!opt.shots) return;
    await page.evaluate(() => { for (const b of document.querySelectorAll('[data-act="notice-close"]')) if (b.getClientRects().length) b.click(); }).catch(() => {});
    await sleep(500);
    await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {});
  };
  const press = async (loc, { dom = false } = {}) => {
    if (dom && !(await loc.isVisible().catch(() => false))) { await loc.evaluate(e => e.click()); return 'dom'; }
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    const b = await loc.boundingBox();
    if (!b) throw new Error('no box');
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (input === 'tap') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
    return 'real';
  };
  const closeDrawer = async () => {
    for (let k = 0; k < 3; k++) {
      const x = page.locator('[data-act="drawer-close"]').first();
      if (!(await x.isVisible().catch(() => false))) break;
      await press(x); await sleep(700);
    }
  };
  const panel = () => page.evaluate(() => {
    const p = [...document.querySelectorAll('.waitp')].find(e => e.getClientRects().length > 0) ?? document.querySelector('.waitp');
    if (!p) return null;
    return { open: p.dataset.waitPanel, text: (p.textContent ?? '').replace(/\s+/g, ' ').trim(), guide: p.querySelector('[data-wait-guide]')?.dataset.waitGuide ?? null,
      sugg: p.querySelectorAll('[data-wait-suggest]').length, timers: p.querySelectorAll('[data-wait-timer]').length, outlook: p.querySelectorAll('[data-wait-outlook]').length, visible: p.getClientRects().length > 0 };
  });
  const openPanel = async () => {
    if (phone) await closeDrawer();
    // (a phone: the village bar holds the foot of the screen over the sheet at rest — its own close button puts it away)
    if (phone && !(await page.locator('.waitp').first().isVisible().catch(() => false))) {
      const x = page.locator('[data-act="hand-close"]').first();
      if (await x.isVisible().catch(() => false)) { await press(x); await sleep(800); }
    }
    const w = await panel();
    if (w && w.open === 'closed') { const t = page.locator('.waitp [data-act="wait-toggle"]').first(); if (await t.isVisible().catch(() => false)) { await press(t); await sleep(700); } }
    // (a phone: the panel sits under the plate in the sheet at rest — scrolled into view for the still)
    if (phone) { await page.locator('.waitp').first().scrollIntoViewIfNeeded({ timeout: 2_000 }).catch(() => {}); await sleep(400); }
  };
  const drawer = () => page.evaluate(() => {
    const b = document.getElementById('panel-body');
    if (!b) return null;
    const cards = [...b.querySelectorAll('section.vcard')];
    const idx = sel => cards.findIndex(c => c.matches(sel) || !!c.querySelector(sel));
    return { repeat: b.querySelector('[data-guide-repeat]')?.dataset.guideRepeat ?? null, repeatText: (b.querySelector('[data-guide-repeat]')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      now: [...b.querySelectorAll('[data-guide-now]')].map(e => e.id || e.getAttribute('aria-labelledby')), iRepeat: idx('[data-guide-repeat]'), iHead: idx('.village-head'), iBuild: idx('#hp-build'), iHarvest: idx('#hp-harvest'), iTroops: idx('[aria-labelledby="hp-troops-h"]') };
  });
  const openVillage = async () => {
    const t = page.locator('[data-act="tab"][data-tab="holding"]');
    let how = null;
    for (let k = 0; k < await t.count() && !how; k++) if (await t.nth(k).isVisible().catch(() => false)) { await press(t.nth(k)); how = 'real'; }
    if (!how && await t.count()) { await t.first().evaluate(e => e.click()); how = 'dom'; }
    await sleep(1200);
    return how;
  };
  const guideCount = txt => { const m = txt.match(/(?:Guide|ガイド) (\d)\/6/); return m ? Number(m[1]) : null; };
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(Number(nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    const muteState = await page.evaluate(() => ({ fx: globalThis.__fxAudio?.muted ?? null, bgm: JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? 'null')?.on ?? null }));
    check(muteState.fx === true && muteState.bgm === false, `${TAG}: the game's own sound is off (effects muted ${muteState.fx}, music on ${muteState.bgm})`);

    // A1
    await openPanel();
    const w1 = await panel();
    say(`  note: guide 1/6 rail "${(w1?.text ?? '').slice(0, 220)}"`);
    check(!!w1 && w1.guide === 'build' && guideCount(w1.text) === 1, `${TAG} A1: the rail repeats the guide's build step (guide ${w1?.guide}, count ${guideCount(w1?.text ?? '')})`);
    check(!!w1 && w1.sugg === 0 && w1.outlook === 0 && !ADVICE.test(w1.text), `${TAG} A1: no outlook, no "Things you can do", no Recompute / chain record (${w1?.sugg}/${w1?.outlook})`);
    await shot('a1-rail-guide-1');
    // A2
    const how2 = await openVillage();
    const d2 = await drawer();
    say(`  note: drawer (${how2}) ${JSON.stringify(d2)?.slice(0, 300)}`);
    check(!!d2 && d2.repeat === 'build' && d2.iRepeat >= 0 && (d2.iHead < 0 || d2.iRepeat < d2.iHead), `${TAG} A2: the village drawer is headed by the guide step (${d2?.repeat}, at ${d2?.iRepeat}, head ${d2?.iHead})`);
    check(!!d2 && d2.iBuild >= 0 && d2.iBuild < d2.iHarvest && d2.now.includes('hp-build'), `${TAG} A2: the build card stands first and is marked (build ${d2?.iBuild}, stores ${d2?.iHarvest}, marked ${d2?.now})`);
    await shot('a2-drawer-guide-1');
    // A3 the first building through the guide's own press
    await closeDrawer();
    const go = page.locator('[data-act="ob-go"]');
    let pressed = null;
    for (let k = 0; k < await go.count() && !pressed; k++) if (await go.nth(k).isVisible().catch(() => false)) { await press(go.nth(k)); pressed = 'real'; }
    if (!pressed && await go.count()) { await go.first().evaluate(e => e.click()); pressed = 'dom'; }
    await sleep(1200);
    const farm = page.locator('.hand-pop [data-act="build"]').first();
    if (await farm.isVisible().catch(() => false)) await press(farm); else if (await farm.count()) await farm.evaluate(e => e.click());
    await sleep(1200);
    const plot = page.locator('[data-act="plot-here"]').first();
    if (await plot.isVisible().catch(() => false)) await press(plot); else if (await plot.count()) await plot.evaluate(e => e.click());
    let queued = false;
    for (let i = 0; i < 40 && !queued; i++) { await sleep(250); queued = await page.evaluate(() => { const F = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; const h = (F.holdings ?? [])[0]; return (h?.queue ?? []).some(q => q && q.kind === 1); }); }
    check(queued, `${TAG} A3: the first building is under way through the guide's press (ob-go ${pressed})`);
    await sleep(1500);
    await openVillage();
    const d3 = await drawer();
    check(!!d3 && ['build', 'train'].includes(d3.repeat) && d3.now.some(x => /hp-troops-h/.test(x)) && d3.iTroops < d3.iHarvest, `${TAG} A3: while it builds (or once built: 2/6 Train) the drawer repeats the guide with the troops card first (${d3?.repeat}, marked ${d3?.now}, troops ${d3?.iTroops})`);
    say(`  note: drawer while building: "${(d3?.repeatText ?? '').slice(0, 160)}"`);
    await shot('a3-drawer-building');
    await closeDrawer();
    await openPanel();
    const w3 = await panel();
    check(!!w3 && ['build', 'train'].includes(w3.guide) && w3.sugg === 0 && w3.outlook === 0 && !ADVICE.test(w3.text), `${TAG} A3: the rail still repeats the guide only (${w3?.guide}, ${w3?.sugg}/${w3?.outlook})`);
    await shot('a3-rail-building');
    // A4 the later steps, each through the guide's "Skip this step" (the drawer's guide list)
    let lastId = 'build';
    for (let k = 0; k < 6; k++) {
      // wait for the building, then skip whatever step the guide stands on
      const open = page.locator('[data-act="guide-open"]');
      let opened = null;
      for (let j = 0; j < await open.count() && !opened; j++) if (await open.nth(j).isVisible().catch(() => false)) { await press(open.nth(j)); opened = 'real'; }
      if (!opened && await open.count()) { await open.first().evaluate(e => e.click()); opened = 'dom'; }
      await sleep(900);
      const skip = page.locator('#panel-body [data-act="ob-skip"]').first();
      if (!(await skip.count())) { say(`  note: no "Skip this step" left (guide-open ${opened})`); break; }
      const id = await skip.getAttribute('data-step');
      await press(skip, { dom: true });
      await sleep(1500);
      await closeDrawer();
      await openPanel();
      const w = await panel();
      const nowId = w?.guide ?? null;
      say(`  note: skipped ${id} → rail guide ${nowId} "${(w?.text ?? '').slice(0, 140)}"`);
      if (nowId) {
        check(STEP_IDS.includes(nowId) && w.sugg === 0 && w.outlook === 0 && !ADVICE.test(w.text) && guideCount(w.text) >= 1, `${TAG} A4: guide ${guideCount(w.text)}/6 (${nowId}): the rail repeats it, no advice (${w.sugg}/${w.outlook})`);
        await shot(`a4-rail-guide-${guideCount(w.text)}-${nowId}`);
        if (nowId !== lastId && (nowId === 'muster' || nowId === 'castle')) {
          await openVillage();
          const d = await drawer();
          check(!!d && d.repeat === nowId, `${TAG} A4: the village drawer repeats ${nowId} (${d?.repeat}, marked ${d?.now})`);
          await shot(`a4-drawer-${nowId}`);
          await closeDrawer();
        }
        lastId = nowId;
      } else { lastId = null; break; }
    }
    // A5 after 6/6
    await openPanel();
    const w5 = await panel();
    say(`  note: after 6/6 rail "${(w5?.text ?? '').slice(0, 220)}"`);
    check(lastId === null && !!w5 && w5.guide === null && (w5.sugg + w5.outlook) > 0, `${TAG} A5: after 6/6 the rail is as before (guide ${w5?.guide}, suggestions ${w5?.sugg}, outlook ${w5?.outlook})`);
    await shot('a5-rail-after');
    await openVillage();
    const d5 = await drawer();
    check(!!d5 && d5.repeat === null && d5.now.length === 0 && (d5.iHarvest < 0 || d5.iBuild > d5.iHarvest), `${TAG} A5: after 6/6 the drawer is as before (strip ${d5?.repeat}, marked ${d5?.now})`);
    await shot('a5-drawer-after');
  } catch (e) { check(false, `${TAG}: ${e.message}`); }
  check(problems.length === 0, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host and no non-GET (${offsite.slice(0, 3).join(' ') || 'none'})`);
say(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) say(`FAIL ${f}`); process.exit(1); }
