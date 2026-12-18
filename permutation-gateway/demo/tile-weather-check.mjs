#!/usr/bin/env node
// tile-weather: the weather over the land in the built demo (headless Chromium, MUTED: --mute-audio and the game's own
// sound off; the Pages host name routed in the browser as tile-fx-check does: no socket, no key, no network).
// Per window size, on the player's page and on the spectator's page (all land in sight: the worst case for cost, and
// where every biome's weather shows), it joins with the weather and with ?tileweather=off and measures:
//   fps while panning (the map paints every frame), the map's own draw ms a frame, the weather's own ms a frame
//   (__wyllsTileWeather.stats().ms), map draws a second at rest (weather must not add frames beyond idle life's pace),
//   and a PAIRED A/B on the same page (weather enabled / disabled by turns: the figure a shared machine can resolve).
// With the weather it checks: it is installed and drawn; the weather's ms a frame stays under the budget (0.5 ms) or
// the share was lowered; the selected tile and the tiles with a village carry none; Effects off draws nothing; reduced
// motion draws still mist only and asks no frame; a hidden page paints none; ?tileweather=off and ?tiles=off install
// nothing; no console / page / HTTP error; the player's world is the same with or without it (village, castles, turn ±1).
// --shots DIR: stills at the normal zoom of the nearest tile of each kind (rain and sand come and go: the probe holds
// the field at a turn on which they are there, `force(turn)`); --clips: JPEG frame runs there (ffmpeg makes mp4).
//
//   node tile-weather-check.mjs [--dir dist] [--shots DIR] [--clips] [--sizes 1440x900,390x844] [--runs 5] [--throttle 1]
//                               [--fps-secs 4] [--turns 6] [--nation 1] [--zoom 1.0] [--no-spectate] [--no-player] [--clip-secs 6]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, clips: { type: 'boolean', default: false },
  sizes: { type: 'string', default: '1440x900,390x844' }, runs: { type: 'string', default: '5' }, throttle: { type: 'string', default: '1' },
  'fps-secs': { type: 'string', default: '4' }, turns: { type: 'string', default: '6' }, 'clip-secs': { type: 'string', default: '6' },
  nation: { type: 'string', default: '1' }, 'no-spectate': { type: 'boolean', default: false }, 'no-player': { type: 'boolean', default: false }, zoom: { type: 'string' }, lang: { type: 'string', default: 'en' },
} });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const pre = '/wylls/', base = `https://r0ze998.github.io${pre}`, hostOrigin = new URL(base).origin;
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) return r.abort('blockedbyclient');
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, body: 'not found' });
}
const browser = await chromium.launch(muted({ headless: true }));
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const KINDS = ['rain', 'snow', 'ash', 'sand', 'mist'];

async function session(size, mode, { spectate = false } = {}) {
  const on = mode === 'on', [width, height] = size.split('x').map(Number), phone = width < 600;
  const tag = `${spectate ? 'spectate-' : ''}${size}-${mode}${opt.throttle !== '1' ? `-cpu${opt.throttle}x` : ''}`;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  // (the game's own mute, before anything of it runs: fx/audio.mjs MUTE_KEY — owner 12-08 20:12 "open the game muted")
  await context.addInitScript(() => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); } catch { /* no storage */ } });
  await context.route('**/*', route);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' || /painter/i.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const qs = mode === 'on' ? '' : mode === 'tilesoff' ? '&tiles=off' : '&tileweather=off';
  await page.goto(base + `frontier/${spectate ? 'spectate' : 'index'}.html?lang=${opt.lang}${qs}`);
  if (!spectate) {
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me != null)) break; }
  } else await page.waitForFunction(() => !!globalThis.__wyllsDemo?.modules?.['map/fmap.mjs'], null, { timeout: 60_000 });
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; globalThis.__twDraw = { n: 0, ms: 0 }; P.draw = function (...a) { globalThis.__twMap = this; const t = performance.now(); const r = d.apply(this, a); globalThis.__twDraw.n++; globalThis.__twDraw.ms += performance.now() - t; return r; }; });
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(3000);
  const sum = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), g = live.goal(), s = live.summary(); return { turn: g?.turn ?? s.turn, village: s.me?.village ?? null, castles: g?.castles?.length ?? null }; });
  for (let i = 0; i < 6; i++) { const b = page.locator('[data-act="feed-dismiss"]:visible, [data-act="drawer-close"]:visible, [data-act="hand-close"]:visible').first(); if (!(await b.count())) break; await b.click({ timeout: 2000 }).catch(() => {}); await sleep(250); }
  await page.getByRole('button', { name: 'Fold', exact: true }).first().click({ timeout: 2000 }).catch(() => {});
  // (the village's TILE is the map source's own[0].tile — summary().me.village carries a site index: loop-play-tiles)
  const home = spectate ? { q: 0, r: 0 } : await page.evaluate(async () => { const v = (await globalThis.__wyllsDemo.world()).summary().me?.village, own = globalThis.__wyllsMap?.source?.()?.own?.[0]; if (!v) return { q: 0, r: 0 }; const h = globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(v[0], v[1], Number.isInteger(own?.tile) ? own.tile : v[2]); return { q: h.q, r: h.r }; });
  const zNear = Number(opt.zoom ?? (phone ? 0.75 : 1.0));
  const flyHex = async (q, r, zoom = zNear, wait = 2200) => { await page.evaluate(([q, r, zoom]) => { const w = globalThis.__wyllsDemo.modules['../map.mjs'].project(q, r); globalThis.__twMap.setView({ x: w.x, y: w.y, zoom }, { ms: 0 }); }, [q, r, zoom]); await sleep(wait); };
  if (opt.throttle !== '1') { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt.throttle) }); }
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${name}-${tag}.png` }); };
  // (the middle of the view at twice the size: what a mark looks like)
  const crop = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${name}-${tag}.png`, clip: { x: Math.max(0, width / 2 - 260), y: Math.max(0, height / 2 - 170), width: Math.min(width, 520), height: 340 }, scale: 'css' }); };
  const clip = async name => {
    if (!opt.shots || !opt.clips) return;
    const d = `${opt.shots}/${name}-${tag}`; mkdirSync(d, { recursive: true });
    const t0 = Date.now(), times = [];
    for (let i = 0; Date.now() - t0 < Number(opt['clip-secs']) * 1000; i++) { await page.screenshot({ path: `${d}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 85 }); times.push(Date.now() - t0); }
    writeFileSync(`${d}/times.txt`, times.join('\n'));
  };
  await flyHex(home.q, home.r);
  const out = { tag, sum, problems };
  const installed = await page.evaluate(() => typeof globalThis.__wyllsTileWeather?.stats === 'function');
  check(installed === on, `${tag}: weather ${on ? 'installed' : 'NOT installed (the switch)'}`);
  if (mode === 'tilesoff') { check(problems.length === 0, `${tag}: no console / page / HTTP error (${problems.slice(0, 3).join(' | ')})`); await context.close(); return out; }

  if (on) {
    // the nearest in-sight tile of each kind and a turn on which it is under strong weather (rain and sand come and go)
    const spots = await page.evaluate(([hq, hr, kinds]) => {
      const W = globalThis.__wyllsTileWeather, tiles = globalThis.__twMap?.art?.tiles ?? [], now = W.stats().turn, best = {};
      const dist = t => Math.max(Math.abs(t.q - hq), Math.abs(t.r - hr), Math.abs(t.q + t.r - hq - hr));
      for (const k of kinds) for (let turn = Math.round(now); turn < now + 150 && !best[k]; turn++) {
        let b = null;
        // (a tile inside its kind's land — all six neighbours of the kind too — shows it best; else any tile of the kind)
        const strong = new Map(); for (const t of tiles) { const w = W.at(t, turn); if (w && w.kind === k && w.i >= 0.8) strong.set(`${t.q},${t.r}`, t); }
        for (const t of strong.values()) { const inside = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]].every(([dq, dr]) => strong.has(`${t.q + dq},${t.r + dr}`)), d = dist(t) + (inside ? 0 : 1000); if (!b || d < b.d) b = { q: t.q, r: t.r, d, turn, i: W.at(t, turn).i }; }
        if (b && (b.d <= 6 || turn === Math.round(now) + 149)) best[k] = b; else if (b && (!best[`_${k}`] || b.d < best[`_${k}`].d)) best[`_${k}`] = b;
      }
      for (const k of kinds) if (!best[k] && best[`_${k}`]) best[k] = best[`_${k}`];
      return { now, spots: Object.fromEntries(kinds.filter(k => best[k]).map(k => [k, best[k]])), inSight: tiles.filter(t => W.at(t, now) !== null || (t.lv === 3 && !t.cloud)).length };
    }, [home.q, home.r, KINDS]);
    out.spots = spots.spots;
    say(`${tag}: turn ${spots.now.toFixed(1)}, ${spots.inSight} tiles in sight; kinds reachable ${JSON.stringify(Object.fromEntries(Object.entries(spots.spots).map(([k, v]) => [k, `d${v.d}@turn${v.turn}`])))}`);
    check(Object.keys(spots.spots).length > 0 && (!spectate || Object.keys(spots.spots).length >= 4), `${tag}: weather kinds in sight: ${Object.keys(spots.spots).join(', ')}`);
    out.kindStats = {};
    for (const [k, s] of Object.entries(spots.spots)) {
      await page.evaluate(t => globalThis.__wyllsTileWeather.force(t), s.turn);
      await flyHex(s.q, s.r, zNear, 2500);
      // (sand comes in gusts of a few seconds: wait for one)
      let st = await page.evaluate(() => globalThis.__wyllsTileWeather.stats());
      for (let i = 0; i < 40 && !((st.kinds[k] ?? 0) > 0) && st.density > 0; i++) { await sleep(250); st = await page.evaluate(() => globalThis.__wyllsTileWeather.stats()); }
      out.kindStats[k] = { tiles: st.tiles, marks: st.marks, ms: Math.round(st.ms * 1000) / 1000, density: st.density, kinds: st.kinds };
      // (a machine too slow for the budget — CPU 4× on the spectator's page — has the weather paused: share 0, by design)
      check((st.kinds[k] ?? 0) > 0 || st.density === 0, `${tag}: ${k} ${st.density === 0 ? 'NOT drawn: the budget paused the weather' : 'drawn at its spot'} (${JSON.stringify(st.kinds)}, ${st.marks} marks, ${st.faces} faces, ${st.ms.toFixed(3)} ms a frame, share ${st.density})`);
      await shot(`02-${k}`); await crop(`02-${k}-near`); await clip(`clip-${k}`);
      if (k === (spots.spots.rain ? 'rain' : Object.keys(spots.spots)[0])) {
        // the same view with the weather off for one still (what it adds), then the selected tile: no weather on it
        await page.evaluate(() => { globalThis.__wyllsTileWeather.enable(false); globalThis.__twMap.invalidate(); }); await sleep(700); await shot(`02-${k}-without`);
        await page.evaluate(() => { globalThis.__wyllsTileWeather.enable(true); globalThis.__twMap.invalidate(); }); await sleep(500);
        if (!phone) {
          await page.mouse.click(width / 2, height / 2); await sleep(900);
          const sel = await page.evaluate(() => { const s = globalThis.__wyllsDemo.modules['fstate.mjs'].FS.selected; return s ? { p: s.p, q: s.q, idx: s.idx, kind: s.kind ?? null } : null; });
          // (the painter learns the selection at its next frame: a slow machine — CPU 4×, the spectator's page — takes a while)
          let after = null;
          for (let i = 0; i < 40; i++) { await page.evaluate(() => globalThis.__twMap.invalidate()); await sleep(300); after = await page.evaluate(() => globalThis.__wyllsTileWeather.stats()); if (after.selected || after.density === 0) break; }
          check(sel !== null && Number.isInteger(sel.idx) && ((after.selected === true && after.kept >= 1) || after.density === 0), `${tag}: the selected tile carries no weather (selected ${JSON.stringify(sel)}; the painter kept it clear: ${after.selected}; ${after.kept} tiles kept clear in view)`);
          await shot(`04-selected-${k}`); await crop(`04-selected-${k}-near`);
          await page.keyboard.press('Escape'); await sleep(400);
          for (let i = 0; i < 3; i++) { const b = page.locator('[data-act="drawer-close"]:visible, [data-act="hand-close"]:visible').first(); if (!(await b.count())) break; await b.click({ timeout: 2000 }).catch(() => {}); await sleep(250); }
        }
      }
    }
    // measured from here on with the field held at a turn that has weather at home (rain there, or the first kind found)
    const hold = spots.spots.rain ?? Object.values(spots.spots)[0];
    await page.evaluate(t => globalThis.__wyllsTileWeather.force(t), hold?.turn ?? null);
    out.heldTurn = hold?.turn ?? null;
    if (spectate) await flyHex(home.q, home.r); else await flyHex(hold?.q ?? home.q, hold?.r ?? home.r);
    await shot('01-measured-view');
  } else { await flyHex(home.q, home.r); await shot('01-measured-view'); }

  // fps while panning (the map paints each frame), the draw ms and the weather's own ms a frame
  const pan = () => page.evaluate(secs => new Promise(res => {
    const m = globalThis.__twMap, v0 = { ...m.cam.view ?? {} }, W = globalThis.__wyllsTileWeather; let n = 0, ms = 0; const t0 = performance.now(), d0 = { ...globalThis.__twDraw };
    const f = () => { n++; const dt = performance.now() - t0; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* as it is */ } ms += W?.stats?.().ms ?? 0;
      if (dt < secs * 1000) requestAnimationFrame(f); else { const d = globalThis.__twDraw, s = W?.stats?.(); try { m.setView(v0, { ms: 0 }); } catch { /* as it is */ } res({ fps: Math.round(n / (dt / 1000) * 10) / 10, draw: Math.round((d.ms - d0.ms) / Math.max(1, d.n - d0.n) * 100) / 100, wMs: Math.round(ms / n * 1000) / 1000, density: s?.density ?? null, tiles: s?.tiles ?? null, marks: s?.marks ?? null }); } };
    requestAnimationFrame(f); }), Number(opt['fps-secs']));
  const runs = [];
  for (let k = 0; k < Number(opt.runs); k++) runs.push(await pan());
  out.runs = runs; out.fps = median(runs.map(r => r.fps)); out.draw = median(runs.map(r => r.draw)); out.wMs = median(runs.map(r => r.wMs));
  if (on) {
    const last = runs.at(-1);
    check(out.wMs <= 0.5, `${tag}: weather ${out.wMs} ms a frame (budget 0.5; share ${last.density}; ${last.tiles} tiles, ${last.marks} marks)`);
    // PAIRED: the same page, weather on and off by turns (enable(), nothing else changes)
    const pairs = [];
    for (let k = 0; k < Number(opt.runs); k++) {
      const order = k % 2 ? [false, true] : [true, false], r = {};
      for (const en of order) { await page.evaluate(b => globalThis.__wyllsTileWeather.enable(b), en); await sleep(300); r[en ? 'on' : 'off'] = await pan(); }
      pairs.push({ on: r.on.fps, off: r.off.fps, drawOn: r.on.draw, drawOff: r.off.draw });
    }
    await page.evaluate(() => globalThis.__wyllsTileWeather.enable(true));
    out.pairs = pairs; out.pairedFps = median(pairs.map(p => (p.on - p.off) / p.off * 100)); out.pairedDraw = median(pairs.map(p => (p.drawOn - p.drawOff) / p.drawOff * 100));
    say(`${tag}: PAIRED fps on/off ${pairs.map(p => `${p.on}/${p.off}`).join(' ')} → median Δ ${out.pairedFps.toFixed(1)} %; draw ms on/off ${pairs.map(p => `${p.drawOn}/${p.drawOff}`).join(' ')} → median Δ ${out.pairedDraw.toFixed(1)} %`);
  }
  // map draws a second at rest (6 s): weather rides on the pace idle life and tile-fx already ask
  const rest = await page.evaluate(() => new Promise(res => { const d0 = globalThis.__twDraw.n; setTimeout(() => res((globalThis.__twDraw.n - d0) / 6), 6000); }));
  out.restDraws = Math.round(rest * 10) / 10;
  say(`${tag}: turn ${sum.turn}; pan fps median ${out.fps} (${runs.map(r => r.fps).join(' ')}); map draw ${out.draw} ms; weather ${out.wMs} ms a frame; rest ${out.restDraws} map draws/s`);
  if (on) {
    // Effects off (the player's setting) draws nothing; reduced motion only still mist and asks no frame; hidden: none
    const frames = () => page.evaluate(() => globalThis.__wyllsTileWeather.stats().frames);
    await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: 'off' }; globalThis.__twMap.invalidate(); });
    await sleep(600); const f0 = await frames(); await page.evaluate(() => globalThis.__twMap.invalidate()); await sleep(1500); const f1 = await frames();
    check(f1 === f0, `${tag}: Effects off: no weather painted (frames ${f0} → ${f1})`);
    await shot('03-effects-off');
    await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: 'full' }; });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => globalThis.__twMap.invalidate()); await sleep(800);
    const mm = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    const red = await page.evaluate(() => { globalThis.__twMap.invalidate(); return new Promise(r => setTimeout(() => r(globalThis.__wyllsTileWeather.stats()), 500)); });
    const moving = Object.keys(red.kinds).filter(k => k !== 'mist');
    check(mm && (red.mode === 'reduced' || red.frames === f1) && moving.length === 0 && red.marks === 0, `${tag}: reduced motion: still mist only, nothing that falls (matchMedia ${mm}, mode ${red.mode}, kinds ${JSON.stringify(red.kinds)}, marks ${red.marks})`);
    await shot('03-reduced');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); globalThis.__twMap.invalidate(); });
    await sleep(600); const h0 = await frames(); await page.evaluate(() => globalThis.__twMap.invalidate()); await sleep(1200); const h1 = await frames();
    check(h1 === h0, `${tag}: hidden page: no weather painted (frames ${h0} → ${h1})`);
    await page.evaluate(() => { delete document.hidden; });
  }
  check(problems.length === 0, `${tag}: no console / page / HTTP error (${problems.slice(0, 3).join(' | ')})`);
  await context.close();
  return out;
}

const report = { throttle: Number(opt.throttle), sizes: {}, fails };
for (const size of opt.sizes.split(',')) {
  const res = {};
  if (!opt['no-player']) {
    for (const m of ['on', 'off']) res[m] = await session(size, m);
    // (the clock runs on while a session measures: the turn may differ by one; the village and the castles may not)
    check(JSON.stringify(res.on.sum.village) === JSON.stringify(res.off.sum.village) && res.on.sum.castles === res.off.sum.castles && Math.abs(res.on.sum.turn - res.off.sum.turn) <= 1, `${size}: the same world with or without the weather (${JSON.stringify(res.on.sum)} vs ${JSON.stringify(res.off.sum)})`);
    res.tilesoff = await session(size, 'tilesoff');
  }
  if (!opt['no-spectate']) for (const m of ['on', 'off']) res[`spectate-${m}`] = await session(size, m, { spectate: true });
  report.sizes[size] = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { fps: v.fps, draw: v.draw, wMs: v.wMs, restDraws: v.restDraws, pairedFps: v.pairedFps, pairedDraw: v.pairedDraw, pairs: v.pairs, runs: v.runs, spots: v.spots, kindStats: v.kindStats, heldTurn: v.heldTurn, turn: v.sum?.turn }]));
}
say(JSON.stringify(report));
if (opt.shots) writeFileSync(`${opt.shots}/report${opt.throttle !== '1' ? `-cpu${opt.throttle}x` : ''}.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
