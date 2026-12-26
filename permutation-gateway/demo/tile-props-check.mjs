#!/usr/bin/env node
// tile-props: the on-tile props in the built demo (headless Chromium, muted; the Pages host name routed in the browser
// as path-tiles-check.mjs: no server, no port). Joins, steps the demo's clock, takes the same pictures with the props
// on and with ?tileprops=off (the "before"), measures the frame rate of a panning map both ways, and checks: every
// prop sprite the page asked for loaded, ?tileprops=off asks for none, no console / page / HTTP error, and the world's
// summary is the same with or without the props at the same turn (decoration only).
//
//   node tile-props-check.mjs [--dir dist] [--shots DIR] [--size 1440x900|390x844] [--turns 8] [--lang en] [--fps-secs 6] [--only shots,fps]
//                             [--biome sand|snow|ash|mist --tag sand-]   (one biome's set everywhere: the ?propsbiome= preview)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, turns: { type: 'string', default: '8' },
  size: { type: 'string', default: '1440x900' }, lang: { type: 'string', default: 'en' }, nation: { type: 'string', default: '1' },
  'fps-secs': { type: 'string', default: '6' }, only: { type: 'string', default: 'shots,fps' }, tag: { type: 'string', default: '' }, biome: { type: 'string', default: '' },
} });
const [VW, VH] = opt.size.split('x').map(Number), phone = VW < 600;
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
async function session(off) {
  const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  const page = await context.newPage();
  const problems = [], art = new Map();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { const u = r.url(); if (/\/art\/tileprops\//.test(u)) art.set(u, r.status()); else if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${u}`); });
  await page.goto(base + `frontier/index.html?lang=${opt.lang}${off ? '&tileprops=off' : ''}${opt.biome && !off ? `&propsbiome=${opt.biome}` : ''}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 90_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
  for (let i = 0; i < 160; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; }
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; P.draw = function (...a) { globalThis.__tpMap = this; return d.apply(this, a); }; });
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(4000);
  const sum = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), g = live.goal(); return JSON.stringify({ turn: g.turn, sites: g.economy?.sites?.map(s => s.share), marker: g.exploration?.holder ?? null, known: g.science?.known ?? null, castles: (g.goal?.castles ?? g.castles ?? []).map(c => [c.nation, c.p, c.q, c.tile, c.holder ?? null]) }); });
  const name = off ? 'before' : 'after', tag = `${opt.tag}${VW}x${VH}`;
  const shot = async (what) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${what}-${tag}-${name}.png` }); say(`shot ${what} ${name}`); };
  const view = async (dx, dy, zoom) => {
    await page.evaluate(([dx, dy, zoom]) => { const m = globalThis.__tpMap; globalThis.__tpHome ??= { ...m.cam.view }; const h = globalThis.__tpHome; m.setView({ x: h.x + dx, y: h.y + dy, zoom: zoom ?? h.zoom }, { ms: 0 }); }, [dx, dy, zoom]);
    await sleep(2500);
  };
  const out = { sum, problems, art };
  if (opt.only.includes('shots')) {
    // the picture a player has after joining (the page's own framing), then the same land nearer and further, and its neighbours
    await sleep(1500);
    await shot('01-joined');
    const z0 = await page.evaluate(() => globalThis.__tpMap.cam.view.zoom);
    out.zoom = z0;
    await view(0, 0, z0 * 1.6); await shot('02-near');
    await view(0, 0, z0 * 0.7); await shot('03-wide');
    await view(520, 0, z0); await shot('04-east');
    await view(-520, 300, z0); await shot('05-southwest');
    await view(0, -420, z0); await shot('06-north');
    await view(0, 0, z0);
    // the map alone (the HUD hidden for the picture), then with the survey lifted FOR THE PICTURE ONLY (a player sees
    // props only on surveyed land: the fogged pictures above are the real ones) — more land, so more of the roster shows
    await page.addStyleTag({ content: 'body > :not(main), main#frontier > :not(#map-clip):not(#frontier-map) { opacity: 0 !important; pointer-events: none !important }' });
    await view(0, 0, z0 * 1.25); await shot('07-bare');
    await page.evaluate(() => {
      const m = globalThis.__tpMap, s0 = m.source;
      m.source = () => { const s = s0(); return s?.survey ? { ...s, survey: { ...s.survey, levelAt: () => 3, levelOf: () => 3, province: () => ({ kind: 'sight', max: 3, min: 3, sig: '3', sig2: '3' }) } } : s; };
      globalThis.__wyllsDemo.modules['fstate.mjs'].invalidate('map');
    });
    await view(0, 0, z0); await shot('08-open');
    await view(0, 0, z0 * 1.6); await shot('09-open-near');
    await view(700, 200, z0); await shot('10-open-east');
    await view(-700, -200, z0); await shot('11-open-west');
    await view(200, 600, z0); await shot('12-open-south');
    await view(-200, -600, z0 * 1.3); await shot('13-open-north');
    // the selection: a tile that carries a standing prop, in the middle of the picture; selected, its prop is hidden
    const pickT = await page.evaluate(() => {
      const m = globalThis.__tpMap, M = globalThis.__wyllsDemo.modules, P = M['../map.mjs'].project, c = m.cam.view;
      const list = [...m.art.lastModel.byId.values()].filter(t => t.tp?.tall.length && !t.tp.wood).map(t => ({ p: t.p, q: t.pq, idx: t.idx, id: t.tp.tall[0].id, d: Math.hypot(t.x - c.x, t.y - c.y), x: t.x, y: t.y })).sort((a, b) => a.d - b.d);
      return list[0] ?? null;
    });
    if (pickT) {
      await page.evaluate(([x, y, z]) => globalThis.__tpMap.setView({ x, y, zoom: z }, { ms: 0 }), [pickT.x, pickT.y, z0 * 1.6]);
      await sleep(2500); await shot('14-prop');
      await page.evaluate(t => { const F = globalThis.__wyllsDemo.modules['fstate.mjs']; F.FS.selected = { kind: 'tile', p: t.p, q: t.q, idx: t.idx }; F.invalidate('map'); }, pickT);
      await sleep(2500); await shot('15-prop-selected');
      await page.evaluate(() => { const F = globalThis.__wyllsDemo.modules['fstate.mjs']; F.FS.selected = null; F.invalidate('map'); });
      out.selected = pickT;
      say(`selection: ${pickT.id} on ${pickT.p},${pickT.q},${pickT.idx}`);
    }
  }
  if (opt.only.includes('fps')) {
    await view(0, 0, null);
    const runs = [];
    for (let k = 0; k < 3; k++) runs.push(await page.evaluate(secs => new Promise(res => { const m = globalThis.__tpMap, v0 = { ...m.cam.view }; let n = 0; const t0 = performance.now(); const f = () => { n++; const dt = performance.now() - t0; try { m.setView({ x: v0.x + 60 * Math.sin(dt / 600), y: v0.y + 30 * Math.cos(dt / 800), zoom: v0.zoom }, { ms: 0 }); } catch { /* the view as it is */ } if (dt < secs * 1000) requestAnimationFrame(f); else { m.setView(v0, { ms: 0 }); res(Math.round(n / (dt / 1000) * 10) / 10); } }; requestAnimationFrame(f); }), Number(opt['fps-secs'])));
    out.runs = runs; out.fps = runs.slice().sort((a, b) => a - b)[1];
    say(`${name} fps panning at the joined view ${VW}x${VH}: median ${out.fps} of ${JSON.stringify(runs)}`);
  }
  await context.close();
  return out;
}
const on = await session(false), off = await session(true);
await browser.close();
check(on.problems.length === 0, `props on: no console / page / HTTP error ${on.problems.slice(0, 3).join(' | ')}`);
check(off.problems.length === 0, `props off: no error ${off.problems.slice(0, 3).join(' | ')}`);
check(on.art.size > 0 && [...on.art.values()].every(s => s === 200), `props on: ${on.art.size} prop sprites asked for, all loaded`);
check(off.art.size === 0, `?tileprops=off asks for no prop sprite (${off.art.size})`);
check(on.sum === off.sum, `the world is the same with and without the props at the same turn ${on.sum === off.sum ? '' : `${on.sum} vs ${off.sum}`}`);
if (on.fps !== undefined) say(`fps ${VW}x${VH}: props on ${on.fps} ${JSON.stringify(on.runs)} · off ${off.fps} ${JSON.stringify(off.runs)}`);
if (opt.shots) writeFileSync(`${opt.shots}/result-${opt.tag}${VW}x${VH}.json`, JSON.stringify({ size: opt.size, dir: opt.dir, zoom: on.zoom, sprites: [...on.art.keys()].map(u => u.split('/art/tileprops/')[1]).sort(), fps: { on: on.fps, onRuns: on.runs, off: off.fps, offRuns: off.runs }, world: on.sum, fails }, null, 1));
say(fails.length ? `FAILED ${fails.length}` : 'tile-props-check: all ok');
process.exit(fails.length ? 1 : 0);
