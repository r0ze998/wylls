#!/usr/bin/env node
// tile-fx: the ambient tile effects in the built demo (headless Chromium, muted; the Pages host name routed in the browser
// as tile-art / path-tiles checks do: no socket, no key, no network). Per window size it joins with the effects and with
// ?tilefx=off and, for each, flies to the home province at the normal zoom and measures (≥ --runs samples):
//   fps while panning (the map paints every frame), the map's own draw ms a frame, the effects' own ms a frame
//   (__wyllsTileFx.stats().ms, both painters), and map draws a second at rest (the effects must not add frames).
// The same on the spectator's page (all land in sight: the worst case for cost, and where every kind shows). There, with
// the effects, it also checks: effects are drawn; Effects off (the player's setting, FS.ui.effects) draws nothing;
// reduced motion (the system setting) draws only still glows; a hidden tab paints none. Every session: no console /
// page / HTTP error; the player's world is the same with or without them (village, castles; the turn ±1). --shots DIR: stills of the home
// view and of the nearest tile of each effect kind; --clips: JPEG frame runs there (--clip-secs; made into mp4/gif by ffmpeg).
//
//   node tile-fx-check.mjs [--dir dist] [--shots DIR] [--clips] [--sizes 1440x900,390x844] [--runs 5] [--throttle 1]
//                          [--modes on,off] [--fps-secs 4] [--turns 6] [--nation 1] [--zoom 1.0] [--no-spectate] [--stage-paths] [--paired]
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
  modes: { type: 'string', default: 'on,off' }, 'fps-secs': { type: 'string', default: '4' }, turns: { type: 'string', default: '6' },
  'clip-secs': { type: 'string', default: '6' }, 'stage-paths': { type: 'boolean', default: false }, paired: { type: 'boolean', default: false }, nation: { type: 'string', default: '1' }, 'no-spectate': { type: 'boolean', default: false }, zoom: { type: 'string' }, lang: { type: 'string', default: 'en' }, extra: { type: 'string', default: '' },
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
// the game's own sound OFF before any script runs (r0ze 2026-12-08 20:12; as village-bld-check.mjs): effects mute, music
// off, chime off; every media element muted, every AudioContext kept suspended — --mute-audio holds anyway
const SOUND_OFF = () => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage */ }
  const P = globalThis.HTMLMediaElement?.prototype;
  if (P) { const play = P.play; P.play = function (...a) { this.muted = true; this.volume = 0; return play.apply(this, a); }; }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = function () { try { this.suspend(); } catch { /* */ } return Promise.resolve(); };
};
const browser = await chromium.launch(muted({ headless: true }));
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

async function session(size, on, { clips = false, spectate = false } = {}) {
  const [width, height] = size.split('x').map(Number), phone = width < 600;
  const tag = `${spectate ? 'spectate-' : ''}${size}-${on ? 'on' : 'off'}${opt.throttle !== '1' ? `-cpu${opt.throttle}x` : ''}`;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  await context.addInitScript(SOUND_OFF);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(base + `frontier/${spectate ? 'spectate' : 'index'}.html?lang=${opt.lang}${on ? '' : '&tilefx=off'}${opt.extra ? `&${opt.extra}` : ''}`);
  if (!spectate) {
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me != null)) break; }
  } else await page.waitForFunction(() => !!globalThis.__wyllsDemo?.modules?.['map/fmap.mjs'], null, { timeout: 60_000 });
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; globalThis.__tfDraw = { n: 0, ms: 0 }; P.draw = function (...a) { globalThis.__tfMap = this; const t = performance.now(); const r = d.apply(this, a); globalThis.__tfDraw.n++; globalThis.__tfDraw.ms += performance.now() - t; return r; }; });
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(3000);
  const sum = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), g = live.goal(), s = live.summary(); return { turn: g?.turn ?? s.turn, village: s.me?.village ?? null, castles: g?.castles?.length ?? null }; });
  for (let i = 0; i < 6; i++) { const b = page.locator('[data-act="feed-dismiss"]:visible, [data-act="drawer-close"]:visible, [data-act="hand-close"]:visible').first(); if (!(await b.count())) break; await b.click({ timeout: 2000 }).catch(() => {}); await sleep(250); }
  await page.getByRole('button', { name: 'Fold', exact: true }).first().click({ timeout: 2000 }).catch(() => {});
  const home = spectate ? { q: 0, r: 0 } : await page.evaluate(async () => { const v = (await globalThis.__wyllsDemo.world()).summary().me?.village; if (!v) return { q: 0, r: 0 }; const h = globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(v[0], v[1], v[2]); return { q: h.q, r: h.r }; });
  const zNear = Number(opt.zoom ?? (phone ? 0.75 : 1.0));
  const flyHex = async (q, r, zoom = zNear, wait = 2200) => { await page.evaluate(([q, r, zoom]) => { const w = globalThis.__wyllsDemo.modules['../map.mjs'].project(q, r); globalThis.__tfMap.setView({ x: w.x, y: w.y, zoom }, { ms: 0 }); }, [q, r, zoom]); await sleep(wait); };
  if (opt.throttle !== '1') { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt.throttle) }); }
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${name}-${tag}.png` }); };
  // a clip: JPEG frames for --clip-secs at the pace the page gives (frame NNN.jpg + times.txt; ffmpeg makes the mp4/gif)
  const clip = async name => {
    if (!opt.shots) return;
    const d = `${opt.shots}/${name}-${tag}`; mkdirSync(d, { recursive: true });
    const t0 = Date.now(), times = [];
    for (let i = 0; Date.now() - t0 < Number(opt['clip-secs']) * 1000; i++) { await page.screenshot({ path: `${d}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 85 }); times.push(Date.now() - t0); }
    writeFileSync(`${d}/times.txt`, times.join('\n'));
  };
  await flyHex(home.q, home.r);
  // --stage-paths (evidence only, a STAND-IN for a later game): path art put on a few in-sight tiles near home through the
  // path-art layer setter, when the build exposes it (globalThis.__ptSetLayer: only the scratch integration build does).
  if (opt['stage-paths'] && !spectate && on) {
    const n = await page.evaluate(([hq, hr]) => {
      const ids = ['library_1', 'v_exp_lighthouse', 'v_eco_market', 'council_1', 'v_sci_observatory', 'v_war_siege'];
      const free = (globalThis.__tfMap.art?.tiles ?? []).filter(t => t.lv === 3 && t.site === undefined && !t.path && !t.camp && !['water', 'mountain'].includes(t.name))
        .sort((a, b) => Math.hypot(a.q - hq, a.r - hr) - Math.hypot(b.q - hq, b.r - hr)).slice(1, 1 + ids.length);
      // (a build that exposes the path-art layer setter — the scratch integration build — stages through the map's own layer)
      if (typeof globalThis.__ptSetLayer !== 'function') return 0;
      globalThis.__ptSetLayer('fxstage', free.map((t, i) => ({ p: t.p, q: t.pq, tile: t.idx, id: ids[i] })));
      globalThis.__tfMap.invalidate();
      return free.length;
    }, [home.q, home.r]);
    say(`${size}: staged path art on ${n} in-sight tiles (stand-in)`);
    await sleep(3500);
    await shot('01-home-staged-paths');
    if (clips) await clip('clip-paths');
  }
  await shot('01-home');
  const out = { tag, sum, problems };
  // the nearest tile (to home) of every kind the effects know, from the map's own model tiles
  const spots = on ? await page.evaluate(([hq, hr]) => {
    const T = globalThis.__wyllsTileFx, tiles = globalThis.__tfMap?.art?.tiles ?? [], best = {};
    for (const t of tiles) {
      if (t.cloud || (t.lv !== undefined && t.lv < 3) || t.fog === 'unopened' || t.fog === 'distant') continue;
      for (const a of T?.kinds?.(t) ?? []) { const d = Math.max(Math.abs(t.q - hq), Math.abs(t.r - hr), Math.abs(t.q + t.r - hq - hr)); if (!best[a.k] || d < best[a.k].d) best[a.k] = { q: t.q, r: t.r, d }; }
    }
    return best;
  }, [home.q, home.r]) : {};
  out.spots = spots;
  if (on) {
    const st = await page.evaluate(() => globalThis.__wyllsTileFx?.stats?.());
    out.home = st;
    // (the player sees only the land in sight — at the start a few dozen tiles, often none with an effect on main —; the
    //  spectator sees all of it: there the effects must show, and every kind found gets a still)
    if (spectate) check(!!st && st.frames > 0 && Object.keys(spots).length > 0, `${tag}: effects in sight (kinds anywhere ${Object.keys(spots).join(',')}; at the centre ${st?.tiles} tiles ${JSON.stringify(st?.kinds)})`);
    else say(`${tag}: at home ${st?.tiles} effect tiles ${JSON.stringify(st?.kinds)} (land in sight only)`);
    // (LP80-1, fix-0730-tiles: the water's glints — lake / lagoon water carries them; they never showed while tile-fx read no water kind)
    if (spectate && !/tilewater=off|tiles=off/.test(opt.extra)) check(!!spots.shimmer, `${tag}: the water's shimmer is among the effects (kinds anywhere ${Object.keys(spots).join(',')})`);
    for (const [k, s] of Object.entries(spots)) {
      await flyHex(s.q, s.r, zNear, 1800); await shot(`02-${k}`);
      if (clips) await clip(`clip-${k}`);
      // the same spot with the effects drawn at full share: what each one adds (the kinds drawn there now)
      out.spotKinds = { ...(out.spotKinds ?? {}), [k]: await page.evaluate(() => globalThis.__wyllsTileFx.stats().kinds) };
    }
    if (clips) { await flyHex(home.q, home.r); await clip('clip-home'); }
    await flyHex(home.q, home.r);
  }
  // (the player clip session films only)
  if (clips && !spectate) { check(problems.length === 0, `${tag} (clips): no console / page / HTTP error (${problems.slice(0, 3).join(' | ')})`); await context.close(); return out; }
  // fps while panning around home (the map paints each frame) and the draw / effects ms a frame
  const runs = [];
  for (let k = 0; k < Number(opt.runs); k++) runs.push(await page.evaluate(secs => new Promise(res => {
    const m = globalThis.__tfMap, v0 = { ...m.cam.view ?? {} }, T = globalThis.__wyllsTileFx; let n = 0; const t0 = performance.now(), d0 = { ...globalThis.__tfDraw }, f0 = T?.stats?.().frames ?? 0; let ms = 0;
    const f = () => { n++; const dt = performance.now() - t0; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* as it is */ } ms += T?.stats?.().ms ?? 0;
      if (dt < secs * 1000) requestAnimationFrame(f); else { const d = globalThis.__tfDraw; res({ fps: Math.round(n / (dt / 1000) * 10) / 10, draw: Math.round((d.ms - d0.ms) / Math.max(1, d.n - d0.n) * 100) / 100, fxMs: Math.round(ms / n * 1000) / 1000, fxFrames: (T?.stats?.().frames ?? 0) - f0, density: T?.stats?.().density ?? null }); } };
    requestAnimationFrame(f); }), Number(opt['fps-secs'])));
  out.runs = runs; out.fps = median(runs.map(r => r.fps)); out.draw = median(runs.map(r => r.draw)); out.fxMs = median(runs.map(r => r.fxMs));
  // --paired: the same page, tile-fx on and off by turns (enable(), nothing else changes), --runs pairs: the A/B that
  // separate sessions cannot give on a shared machine (their spread is larger than the effect)
  if (opt.paired && on) {
    const pan = () => page.evaluate(secs => new Promise(res => { const m = globalThis.__tfMap, v0 = { ...m.cam.view ?? {} }; let n = 0; const t0 = performance.now(), d0 = { ...globalThis.__tfDraw };
      const f = () => { n++; const dt = performance.now() - t0; try { m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* as it is */ }
        if (dt < secs * 1000) requestAnimationFrame(f); else { const d = globalThis.__tfDraw; res({ fps: n / (dt / 1000), draw: (d.ms - d0.ms) / Math.max(1, d.n - d0.n) }); } };
      requestAnimationFrame(f); }), Number(opt['fps-secs']));
    const pairs = [];
    for (let k = 0; k < Number(opt.runs); k++) {
      const order = k % 2 ? [false, true] : [true, false], r = {};
      for (const en of order) { await page.evaluate(b => globalThis.__wyllsTileFx.enable(b), en); await sleep(300); r[en ? 'on' : 'off'] = await pan(); }
      pairs.push({ on: Math.round(r.on.fps * 10) / 10, off: Math.round(r.off.fps * 10) / 10, drawOn: Math.round(r.on.draw * 100) / 100, drawOff: Math.round(r.off.draw * 100) / 100 });
    }
    await page.evaluate(() => globalThis.__wyllsTileFx.enable(true));
    out.pairs = pairs;
    out.pairedDelta = median(pairs.map(p => (p.on - p.off) / p.off * 100));
    say(`${tag}: PAIRED fps on/off ${pairs.map(p => `${p.on}/${p.off}`).join(' ')} → median Δ ${out.pairedDelta.toFixed(1)} %; draw ms on/off ${pairs.map(p => `${p.drawOn}/${p.drawOff}`).join(' ')}`);
  }
  // map draws a second at rest (6 s): the effects ride on idle life's frames and must not add any
  const rest = await page.evaluate(() => new Promise(res => { const d0 = globalThis.__tfDraw.n; setTimeout(() => res((globalThis.__tfDraw.n - d0) / 6), 6000); }));
  out.restDraws = Math.round(rest * 10) / 10;
  say(`${tag}: turn ${sum.turn}; pan fps median ${out.fps} (${runs.map(r => r.fps).join(' ')}); map draw ${out.draw} ms; effects ${out.fxMs} ms a frame (density ${runs.at(-1)?.density}); rest ${out.restDraws} map draws/s; kinds near home ${JSON.stringify(Object.fromEntries(Object.entries(spots).map(([k, v]) => [k, v.d])))}`);
  if (on && spectate) {
    // Effects off (the player's setting) draws nothing; reduced motion only still glows and asks no frame; hidden: none
    const frames = () => page.evaluate(() => globalThis.__wyllsTileFx.stats().frames);
    await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: 'off' }; globalThis.__tfMap.invalidate(); });
    await sleep(600); const f0 = await frames(); await page.evaluate(() => globalThis.__tfMap.invalidate()); await sleep(1500); const f1 = await frames();
    check(f1 === f0, `${tag}: Effects off: no effect painted (frames ${f0} → ${f1})`);
    await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: 'full' }; });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => globalThis.__tfMap.invalidate()); await sleep(800);
    const red = await page.evaluate(() => globalThis.__wyllsTileFx.stats());
    const moving = Object.keys(red.kinds).filter(k => !['lava', 'fire', 'vent', 'smoulder', 'lamp', 'beacon', 'torch', 'spore', 'crater'].includes(k));
    const d0 = await page.evaluate(() => globalThis.__tfDraw.n); await sleep(3000); const d1 = await page.evaluate(() => globalThis.__tfDraw.n);
    check(red.mode === 'reduced' && moving.length === 0, `${tag}: reduced motion: still glows only (mode ${red.mode}, kinds ${JSON.stringify(red.kinds)})`);
    out.reducedDrawsPerSec = (d1 - d0) / 3;
    await shot('03-reduced');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // a hidden tab: the browser stops frames; document.hidden also turns the painters off
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); globalThis.__tfMap.invalidate(); });
    await sleep(600); const h0 = await frames(); await page.evaluate(() => globalThis.__tfMap.invalidate()); await sleep(1200); const h1 = await frames();
    check(h1 === h0, `${tag}: hidden page: no effect painted (frames ${h0} → ${h1})`);
    await page.evaluate(() => { delete document.hidden; });
  }
  check(problems.length === 0, `${tag}: no console / page / HTTP error (${problems.slice(0, 3).join(' | ')})`);
  await context.close();
  return out;
}

const report = { throttle: Number(opt.throttle), sizes: {}, fails };
for (const size of opt.sizes.split(',')) {
  const res = {};
  for (const m of opt.modes.split(',')) res[m] = await session(size, m === 'on');
  // (the clock runs on while a session measures: the turn may differ by one; the village and the castles may not)
  if (res.on && res.off) check(JSON.stringify(res.on.sum.village) === JSON.stringify(res.off.sum.village) && res.on.sum.castles === res.off.sum.castles && Math.abs(res.on.sum.turn - res.off.sum.turn) <= 1, `${size}: the same world with or without the effects (${JSON.stringify(res.on.sum)} vs ${JSON.stringify(res.off.sum)})`);
  if (!opt['no-spectate']) for (const m of opt.modes.split(',')) res[`spectate-${m}`] = await session(size, m === 'on', { spectate: true });
  if (opt.clips) res.clips = await session(size, true, { clips: true, spectate: true });
  if (opt.clips && opt['stage-paths']) res.clipsPlayer = await session(size, true, { clips: true });
  report.sizes[size] = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { pairs: v.pairs, pairedDelta: v.pairedDelta, fps: v.fps, draw: v.draw, fxMs: v.fxMs, restDraws: v.restDraws, reducedDrawsPerSec: v.reducedDrawsPerSec, runs: v.runs, home: v.home, spots: v.spots, spotKinds: v.spotKinds, turn: v.sum?.turn }]));
}
say(JSON.stringify(report));
if (opt.shots) writeFileSync(`${opt.shots}/report${opt.throttle !== '1' ? `-cpu${opt.throttle}x` : ''}.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
