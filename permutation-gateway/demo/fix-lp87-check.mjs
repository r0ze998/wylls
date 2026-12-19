#!/usr/bin/env node
// fix-lp87: loop-play87's LP87-4 / LP87-6 / LP87-9 in the walletless demo. Headless Chromium (MUTED: muted() adds
// --mute-audio, and the game's own sound is off by its stored settings before the page loads) on the REAL Pages host
// name, dist/ routed in the browser (as fix-fml1-check.mjs: no socket, no port; every other request refused and counted).
//
//   node fix-lp87-check.mjs [--dir dist] [--view 1440x900,390x844,667x375] [--lang en,ja] [--shots DIR] [--log FILE] [--measure]
//
// The play is real: the world's own orders (`live.order`) — Build a Farm, Train 300 Spearmen, Muster them on the
// village's tile — and the world's clock stepped on (`live.advance`), with the camera on the player's village.
//   P1 (LP87-4)  while a moment's caption stands over the player's OWN village ("Farm built", "Host formed"), that
//                village's tile is never in the map's hushed set (`__wyllsMap.hiddenLabels`): its name plate stays drawn.
//                Sampled every animation frame.
//   P2 (LP87-9)  the milestone banner (#mile-banner, "Your first host stands") and the turn's banner (#bell-toll as
//                fx-banner-host) are never both visible in one frame (every width: on a phone the band reached the milestone)
//   P3 (LP87-6)  every great-work pin (.demo-site) on screen lies whole inside the screen and clear of the goal card, with
//                each site carried by the camera to the card's right edge, its foot, and the screen's two sides (zoom 0.55)
//   P4           no page error; no request off the host
// `--measure`: count and print only (the build before the fix), exit 0.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1440x900,390x844,667x375' }, shots: { type: 'string' }, log: { type: 'string' },
  measure: { type: 'boolean', default: false },
} });
const say = (...a) => { console.log(...a); if (opt.log) try { appendFileSync(opt.log, a.join(' ') + '\n'); } catch { /* the log is extra */ } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : opt.measure ? 'MEAS' : 'FAIL'} ${what}`); if (!ok && !opt.measure) fails.push(what); };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
// the game's own sound off before any of its code runs (effects sound, music, the bell)
const SILENT = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };

// in the page: a sampler on every animation frame (P1, P2)
const SAMPLE = ownKey => {
  const S = globalThis.__lp87 = { frames: 0, capOwn: 0, capOwnHushed: 0, both: 0, overlap: 0, mileFrames: 0, tollFrames: 0, caps: new Set(), firstHushAt: null };
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
  const tick = () => {
    S.frames++;
    const map = globalThis.__wyllsMap;
    // a caption standing at all (the moments' tags: .fx-tag with a text, not the "+N" toll floaters)
    const tags = [...document.querySelectorAll('.fx-tag')].filter(t => !t.hidden && Number(getComputedStyle(t).opacity) > 0.3).map(t => t.querySelector('.fx-tag-text')?.textContent ?? '').filter(t => t && !/^\S+ \+\d/.test(t));
    if (tags.length) { tags.forEach(t => S.caps.add(t)); S.capOwn++; if (map?.hiddenLabels?.has?.(ownKey)) { S.capOwnHushed++; S.firstHushAt ??= tags.join(' | '); } }
    const mile = document.getElementById('mile-banner'), toll = document.querySelector('#bell-toll.fx-banner-host');
    const mv = vis(mile), tv = vis(toll);
    if (mv) S.mileFrames++;
    if (tv) S.tollFrames++;
    if (mv && tv) {
      S.both++;
      const a = mile.getBoundingClientRect(), b = toll.getBoundingClientRect();
      if (a.left < b.right && b.left < a.right && a.top < b.bottom + 4 && b.top < a.bottom + 4) S.overlap++;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
// in the page: every great-work pin against the goal card and the screen (P3)
const PINS = () => {
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
  const g = document.getElementById('demo-goal'), gr = vis(g) ? g.getBoundingClientRect() : null;
  const out = [];
  for (const el of document.querySelectorAll('#demo-castles .demo-site')) {
    const r = el.getBoundingClientRect();
    const byCard = !!gr && Math.min(r.right, gr.right) - Math.max(r.left, gr.left) > 1 && Math.min(r.bottom, gr.bottom) - Math.max(r.top, gr.top) > 1;
    const byEdge = r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5;
    out.push({ site: el.dataset.site, box: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], text: el.querySelector('span')?.textContent ?? '', byCard, byEdge });
  }
  const fed = (globalThis.__wyllsMap?.nogoFed ?? []).find(b => b.id === 'demo-goal');
  return { card: gr ? [Math.round(gr.left), Math.round(gr.top), Math.round(gr.right), Math.round(gr.bottom)] : null, fed: fed ? [fed.x, fed.y, fed.x + fed.width, fed.y + fed.height] : null, pins: out };
};

const browser = await chromium.launch(muted({ headless: true }));
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, wide = vw >= 760;
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(SILENT);
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const world = (fn, arg) => page.evaluate(async ([src, a]) => { const live = await globalThis.__wyllsDemo.world(); const r = new Function('live', 'a', `return (${src})(live, a)`)(live, a); return r && typeof r === 'object' ? { ok: !!r.ok, code: r.code ?? null, error: r.error ? String(r.error) : null } : (typeof r === 'bigint' ? String(r) : r ?? null); }, [fn.toString(), arg]);
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').first().evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    for (let i = 0; i < 60 && !(await page.evaluate(() => !!globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.plots?.village)); i++) await sleep(250);
    const muteOk = await page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false);
    check(muteOk, `${TAG}: game sound off (effects muted, music off) + --mute-audio`);
    await sleep(1500);
    for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) {
      await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600);
    }
    if (phone) { await page.locator('[data-act="hand-close"]').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(500); }
    const village = await page.evaluate(() => { const v = globalThis.__wyllsDemo.modules['fstate.mjs'].FS.plots.village; return { p: v.p, q: v.q, tile: v.tile }; });
    const ownKey = `${village.p},${village.q},${village.tile}`;
    // the camera on the village, in the middle of the screen's free part, at the tile zoom (1.4)
    const centre = async () => page.evaluate(([T, x, y]) => { const M = globalThis.__wyllsDemo.modules, map = globalThis.__wyllsMap, hx = M['fgeo.mjs'].tileHex(T.p, T.q, T.tile), pt = M['../map.mjs'].project(hx.q, hx.r); map.setView(map.viewShowing(pt, x, y, 1.4), { ms: 0 }); }, [village, Math.round(vw * (phone ? 0.5 : 0.55)), Math.round(vh * (phone ? 0.42 : 0.55))]);
    await centre();
    await page.evaluate(SAMPLE, ownKey);
    // the play: a Farm, 300 Spearmen trained, then mustered on the village's tile (the first host: its milestone)
    let builtOk = false;
    for (let k = 0; k < 6 && !builtOk; k++) { const r = await world((live) => live.order('Build', { item: 0 }, null)); builtOk = !!r?.ok; if (!builtOk) { await world(live => live.advance()); await sleep(900); } }
    check(builtOk, `${TAG}: Build Farm ordered`);
    let shotCap = false;
    const watch = async (ms, name) => { for (let t = 0; t < ms; t += 150) { const s = await page.evaluate(() => ({ caps: globalThis.__lp87.capOwn, mile: globalThis.__lp87.mileFrames, toll: globalThis.__lp87.tollFrames })); if (!shotCap && s.caps > 3) { shotCap = true; await sleep(500); await shot(`${name}-caption`); } await sleep(150); } };
    for (let k = 0; k < 4; k++) { await world(live => live.advance()); await centre(); await watch(2600, 'p1-built'); }
    let trained = false;
    for (let k = 0; k < 8 && !trained; k++) { const r = await world(live => live.order('Train', { unit: 0, n: 300 }, null)); trained = !!r?.ok; if (!trained) { await world(live => live.advance()); await sleep(700); } }
    check(trained, `${TAG}: Train 300 ordered`);
    for (let k = 0; k < 3; k++) { await world(live => live.advance()); await sleep(900); }
    let mustered = false, why = '';
    for (let k = 0; k < 8 && !mustered; k++) { const r = await world((live, T) => live.order('Muster', { unit: 0, troops: 300, tile: T.tile }, { p: T.p, q: T.q }), village); mustered = !!r?.ok; why = JSON.stringify(r); if (!mustered) { await world(live => live.advance()); await sleep(900); } }
    check(mustered, `${TAG}: Muster 300 on the village tile ordered (${mustered ? 'ok' : why})`);
    shotCap = false;
    let mileShot = false;
    for (let k = 0; k < 4; k++) {
      await world(live => live.advance()); await centre();
      for (let t = 0; t < 3200; t += 120) {
        const s = await page.evaluate(() => ({ ...globalThis.__lp87, caps: [...globalThis.__lp87.caps] }));
        if (!shotCap && s.capOwn > 3) { shotCap = true; await sleep(400); await shot('p1-muster-caption'); }
        if (!mileShot && s.mileFrames > 0) { mileShot = true; await shot('p2-milestone-at-toll'); await sleep(900); await shot('p2-milestone-after-toll'); }
        await sleep(120);
      }
    }
    // (fix-lp89, D-merge-train-16: the survey's caption over the own village — "+61 tiles surveyed" hushed the own plate for a
    //  frame in 2 of 11 runs on train 23. Played through the page's own effects bus, as fix-maplabels-check does, with the
    //  camera on the village; counted apart from the moments above)
    const before = await page.evaluate(() => ({ cap: globalThis.__lp87.capOwn, hushed: globalThis.__lp87.capOwnHushed }));
    await centre();
    await page.evaluate(([T, n]) => { const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(T.p, T.q, T.tile); M['fx/bus.mjs'].emit('survey:gain', { n: 61, q: h.q, r: h.r, seq: 9100 + n }); }, [village, 1]);
    for (let t = 0; t < 3600; t += 150) await sleep(150);
    const after = await page.evaluate(() => ({ cap: globalThis.__lp87.capOwn, hushed: globalThis.__lp87.capOwnHushed }));
    say(`  ${TAG} survey caption over the village: ${after.cap - before.cap} caption frames, own plate hushed in ${after.hushed - before.hushed}`);
    check(after.hushed - before.hushed === 0, `${TAG} P1 (survey, D-merge-train-16): the own village's plate was never put away under the survey's caption (${after.hushed - before.hushed} of ${after.cap - before.cap} frames)`);
    const S = await page.evaluate(() => ({ ...globalThis.__lp87, caps: [...globalThis.__lp87.caps] }));
    say(`  ${TAG} frames ${S.frames}; caption frames ${S.capOwn} (own village hushed in ${S.capOwnHushed}${S.firstHushAt ? `, first under "${S.firstHushAt}"` : ''}); captions seen: ${S.caps.join(' | ') || 'none'}`);
    say(`  ${TAG} milestone frames ${S.mileFrames}, toll-banner frames ${S.tollFrames}, both visible ${S.both}, overlapping ${S.overlap}`);
    // (on a phone no caption stands in this play — the strict captions keep off the sheet and the goal card; main and this
    //  branch alike —: there P1 is counted only)
    if (wide) check(S.capOwn > 0, `${TAG} P1: a moment caption stood over the village (${S.capOwn} frames)`);
    check(S.capOwnHushed === 0, `${TAG} P1 (LP87-4): the own village's plate was never put away under a caption (${S.capOwnHushed} of ${S.capOwn} frames)`);
    check(S.mileFrames > 0, `${TAG} P2: the first host's milestone banner came (${S.mileFrames} frames)`);
    check(S.both === 0, `${TAG} P2 (LP87-9): milestone and turn banner never both visible (${S.both} frames, ${S.overlap} overlapping)`);
    // P3: the great-work pins at the card's edge and the screen's sides
    await page.evaluate(() => document.querySelector('[data-act="mile-close"]')?.click());
    await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); live.pause?.(); });
    const sites = await page.evaluate(async () => { const g = (await globalThis.__wyllsDemo.world()).goal(); return (g?.economy?.sites ?? []).map(x => ({ nation: x.nation, p: x.p, q: x.q, tile: x.tile })); });
    let tried = 0, cut = 0, edge = 0, shown = 0, first = null;
    const card = (await page.evaluate(PINS)).card;
    for (const s of sites.slice(0, 3)) {
      const spots = [[2, Math.round(vh * 0.6)], [vw - 2, Math.round(vh * 0.6)]];
      if (card) spots.push([card[2] - 4, Math.round((card[1] + card[3]) / 2)], [card[2] + 6, card[3] - 6], [Math.round((card[0] + card[2]) / 2), card[3] + 12], [card[2] - 30, card[3] + 4]);
      for (const [x, y] of spots) {
        await page.evaluate(([T, x, y]) => { const M = globalThis.__wyllsDemo.modules, map = globalThis.__wyllsMap, hx = M['fgeo.mjs'].tileHex(T.p, T.q, T.tile), pt = M['../map.mjs'].project(hx.q, hx.r); map.setView(map.viewShowing(pt, x, y, 0.55), { ms: 0 }); }, [s, x, y]);
        await sleep(450);
        const m = await page.evaluate(PINS);
        tried++; shown += m.pins.length;
        const bad = m.pins.filter(p => p.byCard || p.byEdge);
        cut += bad.filter(p => p.byCard).length; edge += bad.filter(p => p.byEdge).length;
        if (bad.length && !first) { first = { at: [x, y], card: m.card, fed: m.fed, bad }; await shot('p3-pin-cut'); }
      }
    }
    await shot('p3-pins-end');
    say(`  ${TAG} P3: ${sites.length} sites, ${tried} camera places, pins seen ${shown}; cut by the card ${cut}, by the screen's side ${edge}${first ? `; first ${JSON.stringify(first)}` : ''}`);
    check(tried > 0 && shown > 0, `${TAG} P3: great-work pins were on screen (${shown} at ${tried} places)`);
    check(cut === 0 && edge === 0, `${TAG} P3 (LP87-6): no great-work pin cut by the goal card (${cut}) or the screen's side (${edge})`);
  } catch (e) { check(false, `${TAG}: ${e.message}`); }
  check(!problems.length, `${TAG} P4: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
check(!offsite.length, `P4 no request off the host (${offsite.slice(0, 3).join(' ') || 'none'})`);
await browser.close();
say(`\n${opt.measure ? 'MEASURED' : fails.length ? `FAIL ${fails.length}` : 'PASS'}`);
process.exit(fails.length ? 1 : 0);
