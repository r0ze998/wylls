#!/usr/bin/env node
// village-life-fx: village life in the built demo (headless Chromium, MUTED: --mute-audio and the game's own sound off;
// the Pages host name routed in the browser as tile-weather-check does: no socket, no port, no key, no network).
// Per window size, on the player's page, it opens the demo three ways — ?villagelife=on, the default (no switch: off,
// the map as on main) and ?villagelife=on&tiles=off (off) — and checks / measures:
//   installed only with the switch; drawn at home (villagers, lights); its ms a frame under the budget (0.5 ms) or the
//   share lowered; fps while panning, the map's draw ms a frame, the painter's own ms (__wyllsVillageLife.stats().ms);
//   map draws a second at rest (life must not add frames beyond idle life's pace); a PAIRED A/B on the same page
//   (enable on / off by turns); Effects off draws nothing; reduced motion draws a still picture (no carts, no smoke) and
//   asks no frame; a hidden page paints none; the selected tile carries no life; no console / page / HTTP error; the
//   world is the same with or without it (village, castles, turn ±1).
// --stage: a STAND-IN for a later game (marked in every file name): the page's painter is replaced by one fed with a
//   market plot beside the home village and the nearest other village counted as the viewer's own (carts need two own
//   villages; a fresh demo has one) — pictures only, never measured as the real page.
// --shots DIR: stills at the normal zoom; --clips: JPEG frame runs there (ffmpeg makes mp4).
//
//   node village-life-check.mjs [--dir dist] [--shots DIR] [--clips] [--stage] [--sizes 1440x900,390x844] [--runs 5]
//                               [--throttle 1] [--fps-secs 4] [--turns 6] [--nation 1] [--zoom 1.0] [--clip-secs 6]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, clips: { type: 'boolean', default: false }, stage: { type: 'boolean', default: false },
  sizes: { type: 'string', default: '1440x900,390x844' }, runs: { type: 'string', default: '5' }, throttle: { type: 'string', default: '1' },
  'fps-secs': { type: 'string', default: '4' }, turns: { type: 'string', default: '6' }, 'clip-secs': { type: 'string', default: '6' },
  nation: { type: 'string', default: '1' }, zoom: { type: 'string' }, lang: { type: 'string', default: 'en' }, modes: { type: 'string', default: 'on,off,tilesoff' },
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
// (the lazy chunk that exports installVillageLife: --stage installs its own painter from it)
const chunk = readdirSync(join(opt.dir, 'frontier')).filter(f => /^chunk-.*\.mjs$/.test(f)).find(f => /\binstallVillageLife\b/.test(readFileSync(join(opt.dir, 'frontier', f), 'utf8')) && /export\s*\{[^}]*installVillageLife/.test(readFileSync(join(opt.dir, 'frontier', f), 'utf8')));
const browser = await chromium.launch(muted({ headless: true }));
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const VL = 'globalThis.__wyllsVillageLife';

async function session(size, mode) {
  const on = mode === 'on', [width, height] = size.split('x').map(Number), phone = width < 600;
  const tag = `${size}-${mode}${opt.stage && on ? '-STANDIN' : ''}${opt.throttle !== '1' ? `-cpu${opt.throttle}x` : ''}`;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 3 : 1, isMobile: phone, hasTouch: phone, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  // (the game's own mute, before anything of it runs: fx/audio.mjs MUTE_KEY — owner 12-08 20:12 "open the game muted")
  await context.addInitScript(() => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); } catch { /* no storage */ } });
  await context.route('**/*', route);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' || /painter/i.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const qs = mode === 'on' ? '&villagelife=on' : mode === 'tilesoff' ? '&villagelife=on&tiles=off' : '';
  await page.goto(base + `frontier/index.html?lang=${opt.lang}${qs}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
  for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me != null)) break; }
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; globalThis.__vlDraw = { n: 0, ms: 0 }; P.draw = function (...a) { globalThis.__vlMap = this; const t = performance.now(); const r = d.apply(this, a); globalThis.__vlDraw.n++; globalThis.__vlDraw.ms += performance.now() - t; return r; }; });
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(3000);
  const sum = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), g = live.goal(), s = live.summary(); return { turn: g?.turn ?? s.turn, village: s.me?.village ?? null, castles: g?.castles?.length ?? null }; });
  for (let i = 0; i < 6; i++) { const b = page.locator('[data-act="feed-dismiss"]:visible, [data-act="drawer-close"]:visible, [data-act="hand-close"]:visible').first(); if (!(await b.count())) break; await b.click({ timeout: 2000 }).catch(() => {}); await sleep(300); }
  await page.getByRole('button', { name: 'Fold', exact: true }).first().click({ timeout: 2000 }).catch(() => {});
  const home = await page.evaluate(async () => { const v = (await globalThis.__wyllsDemo.world()).summary().me?.village, own = globalThis.__wyllsMap?.source?.()?.own?.[0]; if (!v) return { q: 0, r: 0 }; const h = globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(v[0], v[1], Number.isInteger(own?.tile) ? own.tile : v[2]); return { q: h.q, r: h.r }; });
  const zNear = Number(opt.zoom ?? (phone ? 0.75 : 1.0));
  const flyHex = async (q, r, zoom = zNear, wait = 2200, dy = 0) => { await page.evaluate(([q, r, zoom, dy]) => { const w = globalThis.__wyllsDemo.modules['../map.mjs'].project(q, r); globalThis.__vlMap.setView({ x: w.x, y: w.y + dy, zoom }, { ms: 0 }); }, [q, r, zoom, dy]); await sleep(wait); };
  if (opt.throttle !== '1') { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt.throttle) }); }
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${name}-${tag}.png` }); };
  const crop = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${name}-${tag}.png`, clip: { x: Math.max(0, width / 2 - 260), y: Math.max(0, height / 2 - 170), width: Math.min(width, 520), height: 340 }, scale: 'css' }); };
  const clip = async name => {
    if (!opt.shots || !opt.clips) return;
    const d = `${opt.shots}/${name}-${tag}`; mkdirSync(d, { recursive: true });
    const t0 = Date.now(), times = [];
    for (let i = 0; Date.now() - t0 < Number(opt['clip-secs']) * 1000; i++) { await page.screenshot({ path: `${d}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 85 }); times.push(Date.now() - t0); }
    writeFileSync(`${d}/times.txt`, times.join('\n'));
  };
  await flyHex(home.q, home.r);
  const out = { tag, sum, problems, home };
  const installed = await page.evaluate(() => typeof globalThis.__wyllsVillageLife?.stats === 'function');
  check(installed === on, `${tag}: village life ${on ? 'installed' : 'NOT installed (default off / ?tiles=off)'}`);
  const stats = () => page.evaluate(() => globalThis.__wyllsVillageLife.stats());
  if (on && opt.stage) {
    // STAND-IN: the page's painter off; one fed with a market plot beside home and a near village counted as own
    const staged = await page.evaluate(async ([url, hq, hr]) => {
      const m = await import(url), fx = globalThis.__wyllsDemo.modules['fx/engine.mjs']?.fx ?? null;
      globalThis.__wyllsVillageLife.off();
      const tiles = () => globalThis.__vlMap?.art?.tiles ?? [];
      const d = t => Math.max(Math.abs(t.q - hq), Math.abs(t.r - hr), Math.abs(t.q + t.r - hq - hr));
      const vis = t => !t.cloud && t.lv >= 3 && t.name !== 'water' && t.site === undefined && !t.camp && !(t.path?.length);
      const ts = tiles(), homeT = ts.find(t => t.q === hq && t.r === hr);
      const mk = ts.filter(t => d(t) === 1 && vis(t))[0] ?? null;
      const other = ts.filter(t => t.site !== undefined && t.state === 1 && t.owner < 6 && !t.hero && d(t) >= 2 && d(t) <= 8 && t.lv >= 3).sort((a, b) => d(a) - d(b))[0] ?? null;
      const plot = mk ? { p: mk.p, q: mk.pq, tile: mk.idx, item: 4, copies: [1] } : null;
      const real = globalThis.__wyllsDemo.modules['fstate.mjs'].FS?.survey?.board?.work?.plots ?? [];
      if (!fx) return { error: 'no fx engine in the module list' };
      const wrap = { onPaint: (layer, fn) => fx.onPaint(layer, (ctx, st) => { if (other) for (const t of st.tiles) if (t.q === other.q && t.r === other.r) t.hero = true; return fn(ctx, st); }) };
      globalThis.__wyllsVillageLife = m.installVillageLife(wrap, { plots: () => [...real, ...(plot ? [plot] : [])], tokens: () => globalThis.__wyllsMap?.art?.tokens ?? null });
      return { home: homeT ? [homeT.q, homeT.r] : null, market: mk ? [mk.q, mk.r] : null, other: other ? [other.q, other.r] : null, fx: !!fx };
    }, [`${base}frontier/${chunk}`, home.q, home.r]).catch(e => ({ error: String(e) }));
    out.staged = staged; say(`${tag}: STAND-IN ${JSON.stringify(staged)}`);
  }
  if (!on) { await shot('00-view'); check(problems.length === 0, `${tag}: no console / page / HTTP error (${problems.slice(0, 3).join(' | ')})`); }
  if (on) {
    await page.evaluate(() => globalThis.__vlMap.invalidate()); await sleep(1500);
    const st = await stats();
    out.home = { ...home, stats: st };
    check(st.walkers > 0 && st.lights > 0, `${tag}: drawn at home (${st.villages} villages, ${st.walkers} walkers, ${st.buyers} buyers, ${st.carts} carts, ${st.lights} lights, ${st.puffs} puffs, ${st.hidden} marks kept clear, ${st.ms.toFixed(3)} ms, share ${st.density})`);
    await shot('01-home'); await crop('01-home-near'); await clip('clip-home');
    // the same view without it (what it adds)
    await page.evaluate(() => { globalThis.__wyllsVillageLife.enable(false); globalThis.__vlMap.invalidate(); }); await sleep(700); await crop('01-home-near-without');
    await page.evaluate(() => { globalThis.__wyllsVillageLife.enable(true); globalThis.__vlMap.invalidate(); }); await sleep(500);
    if (opt.stage && out.staged?.other) {
      // the cart's road: the view between home and the other village
      const [oq, or] = out.staged.other;
      await flyHex(Math.round((home.q + oq) / 2), Math.round((home.r + or) / 2), zNear * 1.4, 1500);
      let c = await stats(); for (let i = 0; i < 40 && !c.carts; i++) { await sleep(250); c = await stats(); }
      check(c.links >= 1, `${tag}: STAND-IN cart link between own villages (${c.links} links, ${c.carts} carts drawn now)`);
      await shot('05-cart'); await crop('05-cart-near'); await clip('clip-cart');
      await flyHex(home.q, home.r);
    }
    if (opt.stage && out.staged?.market) {
      const [mq, mr] = out.staged.market;
      await flyHex(mq, mr, zNear * 1.25, 1500);
      const c = await stats();
      check(c.markets >= 1 && c.buyers > 0, `${tag}: STAND-IN market bustle (${c.markets} markets, ${c.buyers} buyers)`);
      await crop('06-market-near'); await clip('clip-market');
      await flyHex(home.q, home.r);
    }
    if (!phone) {
      // the selected tile: the home village's tile itself (clicked at the middle of the view) carries nothing
      await page.mouse.click(width / 2, height / 2); await sleep(900);
      const sel = await page.evaluate(() => { const s = globalThis.__wyllsDemo.modules['fstate.mjs'].FS.selected; return s ? { p: s.p, q: s.q, idx: s.idx, kind: s.kind ?? null } : null; });
      let after = null;
      for (let i = 0; i < 20; i++) { await page.evaluate(() => globalThis.__vlMap.invalidate()); await sleep(300); after = await stats(); if (after.density === 0 || after.selectedClear) break; }
      // (whether the selected tile is the village: its life count drops by the village's own walkers)
      out.selected = { sel, walkers: after.walkers, lights: after.lights };
      check(sel !== null && Number.isInteger(sel.idx), `${tag}: selected ${JSON.stringify(sel)} (walkers ${after.walkers}, lights ${after.lights} — home had ${st.walkers}/${st.lights})`);
      await shot('04-selected'); await crop('04-selected-near');
      await page.keyboard.press('Escape'); await sleep(400);
      for (let i = 0; i < 3; i++) { const b = page.locator('[data-act="drawer-close"]:visible, [data-act="hand-close"]:visible').first(); if (!(await b.count())) break; await b.click({ timeout: 2000 }).catch(() => {}); await sleep(250); }
    }
  }
  if (opt.stage) { await context.close(); return out; }

  const pan = () => page.evaluate(secs => new Promise(res => {
    const m = globalThis.__vlMap, v0 = { ...m.cam.view ?? {} }, W = globalThis.__wyllsVillageLife; let n = 0, ms = 0; const t0 = performance.now(), d0 = { ...globalThis.__vlDraw };
    const f = () => { n++; const dt = performance.now() - t0; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* as it is */ } ms += W?.stats?.().ms ?? 0;
      if (dt < secs * 1000) requestAnimationFrame(f); else { const d = globalThis.__vlDraw, s = W?.stats?.(); try { m.setView(v0, { ms: 0 }); } catch { /* as it is */ } res({ fps: Math.round(n / (dt / 1000) * 10) / 10, draw: Math.round((d.ms - d0.ms) / Math.max(1, d.n - d0.n) * 100) / 100, vMs: Math.round(ms / n * 1000) / 1000, density: s?.density ?? null, walkers: s?.walkers ?? null }); } };
    requestAnimationFrame(f); }), Number(opt['fps-secs']));
  const runs = [];
  for (let k = 0; k < Number(opt.runs); k++) runs.push(await pan());
  out.runs = runs; out.fps = median(runs.map(r => r.fps)); out.draw = median(runs.map(r => r.draw)); out.vMs = median(runs.map(r => r.vMs));
  if (on) {
    const last = runs.at(-1);
    check(out.vMs <= 0.5, `${tag}: village life ${out.vMs} ms a frame (budget 0.5; share ${last.density}; ${last.walkers} walkers)`);
    const pairs = [];
    for (let k = 0; k < Number(opt.runs); k++) {
      const order = k % 2 ? [false, true] : [true, false], r = {};
      for (const en of order) { await page.evaluate(b => globalThis.__wyllsVillageLife.enable(b), en); await sleep(300); r[en ? 'on' : 'off'] = await pan(); }
      pairs.push({ on: r.on.fps, off: r.off.fps, drawOn: r.on.draw, drawOff: r.off.draw });
    }
    await page.evaluate(() => globalThis.__wyllsVillageLife.enable(true));
    out.pairs = pairs; out.pairedFps = median(pairs.map(p => (p.on - p.off) / p.off * 100)); out.pairedDraw = median(pairs.map(p => (p.drawOn - p.drawOff) / p.drawOff * 100));
    say(`${tag}: PAIRED fps on/off ${pairs.map(p => `${p.on}/${p.off}`).join(' ')} → median Δ ${out.pairedFps.toFixed(1)} %; draw ms on/off ${pairs.map(p => `${p.drawOn}/${p.drawOff}`).join(' ')} → median Δ ${out.pairedDraw.toFixed(1)} %`);
  }
  const rest = await page.evaluate(() => new Promise(res => { const d0 = globalThis.__vlDraw.n; setTimeout(() => res((globalThis.__vlDraw.n - d0) / 6), 6000); }));
  out.restDraws = Math.round(rest * 10) / 10;
  say(`${tag}: turn ${sum.turn}; pan fps median ${out.fps} (${runs.map(r => r.fps).join(' ')}); map draw ${out.draw} ms; village life ${out.vMs} ms a frame; rest ${out.restDraws} map draws/s`);
  if (on) {
    const frames = () => page.evaluate(() => globalThis.__wyllsVillageLife.stats().frames);
    await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: 'off' }; globalThis.__vlMap.invalidate(); });
    await sleep(600); const f0 = await frames(); await page.evaluate(() => globalThis.__vlMap.invalidate()); await sleep(1500); const f1 = await frames();
    check(f1 === f0, `${tag}: Effects off: no village life painted (frames ${f0} → ${f1})`);
    await shot('03-effects-off');
    await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: 'full' }; });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => globalThis.__vlMap.invalidate()); await sleep(800);
    const mm = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    const red = await page.evaluate(() => { globalThis.__vlMap.invalidate(); return new Promise(r => setTimeout(() => r(globalThis.__wyllsVillageLife.stats()), 500)); });
    // (still: the villagers stand at their first stop — two stills a second apart are the same picture)
    const a = await page.screenshot({ clip: { x: width / 2 - 150, y: height / 2 - 100, width: 300, height: 200 } });
    await page.evaluate(() => globalThis.__vlMap.invalidate()); await sleep(1200);
    const b = await page.screenshot({ clip: { x: width / 2 - 150, y: height / 2 - 100, width: 300, height: 200 } });
    check(mm && red.mode === 'reduced' && red.carts === 0 && red.puffs === 0, `${tag}: reduced motion: a still picture (matchMedia ${mm}, mode ${red.mode}, walkers ${red.walkers} standing, carts ${red.carts}, puffs ${red.puffs}; two stills ${a.equals(b) ? 'identical' : 'DIFFER (other layers may move)'})`);
    out.reducedStillsEqual = a.equals(b);
    await shot('03-reduced'); await crop('03-reduced-near');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); globalThis.__vlMap.invalidate(); });
    await sleep(600); const h0 = await frames(); await page.evaluate(() => globalThis.__vlMap.invalidate()); await sleep(1200); const h1 = await frames();
    check(h1 === h0, `${tag}: hidden page: no village life painted (frames ${h0} → ${h1})`);
    await page.evaluate(() => { delete document.hidden; });
  }
  check(problems.length === 0, `${tag}: no console / page / HTTP error (${problems.slice(0, 3).join(' | ')})`);
  await context.close();
  return out;
}

const report = { throttle: Number(opt.throttle), stage: opt.stage, chunk, sizes: {}, fails };
for (const size of opt.sizes.split(',')) {
  const res = {};
  for (const m of opt.modes.split(',')) res[m] = await session(size, m);
  if (res.on && res.off && !opt.stage) check(JSON.stringify(res.on.sum.village) === JSON.stringify(res.off.sum.village) && res.on.sum.castles === res.off.sum.castles && Math.abs(res.on.sum.turn - res.off.sum.turn) <= 1, `${size}: the same world with or without village life (${JSON.stringify(res.on.sum)} / ${JSON.stringify(res.off.sum)})`);
  report.sizes[size] = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { fps: v.fps, draw: v.draw, vMs: v.vMs, restDraws: v.restDraws, pairedFps: v.pairedFps, pairedDraw: v.pairedDraw, pairs: v.pairs, runs: v.runs, home: v.home, staged: v.staged, selected: v.selected, reducedStillsEqual: v.reducedStillsEqual }]));
}
say(JSON.stringify(report));
if (opt.shots) writeFileSync(`${opt.shots}/report${opt.stage ? '-standin' : ''}${opt.throttle !== '1' ? `-cpu${opt.throttle}x` : ''}.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
