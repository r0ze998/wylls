#!/usr/bin/env node
// multitile-bld: the headline buildings over 2–3 hexes (map/bigbld.mjs, demo/src/bigbld-hud.mjs; ON BY DEFAULT in the
// walletless demo since owner r0ze 2026-12-09 11:01 Q-MTB-5 (b), ?bigbld=off / ?tiles=off turn them off) on the built
// demo's REAL map at the page's own zoom (headless Chromium, muted — --mute-audio AND the game's sound/music off before
// the page loads —, the Pages host routed in the browser as tile-paths-check.mjs: no server, no port).
// Three sessions at the same turn: the DEFAULT address (no switch: ON), ?bigbld=off (the map as on main) and ?tiles=off
// (every tile switch off: no big building either; plans and sprites only, no stills or frame rate). All stage the
// same path art (?bigbldcheck=1: a complete great work, the observatory, the council's hall on surveyed land, in a
// layer of the map's own — the demo reaches a complete great work only late), then for each building planned ON it
// screenshots ON / OFF at the same spot, selects a covered hex (the sprite fades), and measures the frame rate panning
// over the great work (median of 3 runs) both ways.
// Checks: by default every bigbld sprite asked for loaded; ?bigbld=off and ?tiles=off ask for none and hand the painter
// nothing; no console / page / HTTP error; each planned
// footprint is 2 or 3 hexes of land including the art's own tile; selecting a covered hex fades that building; the
// world's summary is the same either way (visual only).
//   node bigbld-check.mjs [--dir dist] [--shots DIR] [--turns 60] [--phone] [--lang en] [--nation 1] [--fps-secs 6]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, turns: { type: 'string', default: '60' },
  lang: { type: 'string', default: 'en' }, nation: { type: 'string', default: '1' }, 'fps-secs': { type: 'string', default: '6' }, phone: { type: 'boolean', default: false },
  zoom: { type: 'string' },
} });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const tag = opt.phone ? 'phone' : 'desk';
const viewport = opt.phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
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
// the game's own sound off before any script of the page runs (r0ze 2026-12-08 20:12: Chromium flag AND in-page mute)
const SILENT = () => {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ }
  const AC = globalThis.AudioContext;
  if (AC) globalThis.AudioContext = class extends AC { constructor(...a) { super(...a); try { this.suspend(); } catch { /* */ } } resume() { return Promise.resolve(); } };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) { this.muted = true; return play.apply(this, a); };
};
const browser = await chromium.launch(muted({ headless: true }));
let staged = null, planOn = null;
async function session(mode) {
  const on = mode === 'default', light = mode === 'tiles-off';
  const context = await browser.newContext({ viewport, deviceScaleFactor: opt.phone ? 2 : 1, isMobile: opt.phone, hasTouch: opt.phone, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.addInitScript(SILENT);
  await context.route('**/*', route);
  const page = await context.newPage();
  const problems = [], art = new Map();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { const u = r.url(); if (/\/art\/bigbld\//.test(u)) art.set(u, r.status()); else if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${u}`); });
  await page.goto(base + `frontier/index.html?lang=${opt.lang}&bigbldcheck=1${mode === 'off' ? '&bigbld=off' : mode === 'tiles-off' ? '&tiles=off' : ''}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
  for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; }
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; P.draw = function (...a) { globalThis.__mtbMap = this; return d.apply(this, a); }; });
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(3000);
  for (let k = 0; k < 3; k++) { await page.keyboard.press('Escape').catch(() => {}); await sleep(150); }
  if (opt.phone) for (let k = 0; k < 4; k++) {
    const n = await page.evaluate(() => { let n = 0; for (const b of document.querySelectorAll('button[aria-label]')) { const r = b.getBoundingClientRect(); if (/close|閉じる|dismiss/i.test(b.getAttribute('aria-label')) && r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden') { b.click(); n++; } } return n; });
    await sleep(400);
    if (!n) break;
  }
  const silent = await page.evaluate(() => ({ ffx: localStorage.getItem('ps-ffx:v1'), bgm: localStorage.getItem('wylls-bgm:v1') }));
  const sum = await page.evaluate(async () => { const g = (await globalThis.__wyllsDemo.world()).goal(); return { turn: g.turn, sites: g.economy?.sites?.map(s => Math.round(s.share * 100) / 100), marker: g.exploration?.holder ?? null, known: g.science?.known ?? null, holders: g.castles.map(c => c.holder) }; });
  // the staging, chosen in the ON session and reused OFF: surveyed open land round the player's own village (the map's
  // model: lv ≥ 2, grassland / plains / hills, no site, camp or path art), the three apart from each other
  if (!staged) staged = await page.evaluate(async () => {
    const g = (await globalThis.__wyllsDemo.world()).goal(), tiles = globalThis.__mtbMap?.art?.modelNow?.tiles ?? [];
    const hero = tiles.find(t => t.hero) ?? tiles.find(t => t.state === 1 && t.lv >= 3);
    if (!hero) return [];
    const d = (a, b) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
    const ok = t => t.lv >= 2 && /^(grassland|plains|hills)$/.test(t.name) && t.site === undefined && !t.camp && !t.path && !t.relic && !t.waystone;
    const list = [], used = [];
    const byHex = new Map(tiles.map(t => [`${t.q},${t.r}`, t]));
    // (a spot whose first placement is free land: the tri's two hexes behind, the pair's right neighbour — map/bigbld.mjs BIG_SHAPES)
    const room = (t, id) => (id.startsWith('work_') ? [[0, -1], [1, -1]] : [[1, 0]]).every(([dq, dr]) => { const n = byHex.get(`${t.q + dq},${t.r + dr}`); return n && ok(n) && !n.hero; });
    const pick = (dist, id) => {
      let c = null;
      for (let k = dist; k <= dist + 3 && !c; k++) c = tiles.filter(t => ok(t) && d(t, hero) === k && room(t, id) && used.every(u => d(u, t) >= 3)).sort((a, b) => b.lv - a.lv || a.r - b.r || a.q - b.q)[0] ?? null;
      if (c) { used.push(c); list.push({ p: c.p, q: c.pq, tile: c.idx, id }); }
    };
    const other = (g.castles ?? []).find(c => c.nation !== g.player)?.nation ?? 0;
    pick(3, `work_4_${g.player}`); pick(2, `library_${g.player}`); pick(2, `council_${other}`);
    return list;
  });
  await page.evaluate(list => globalThis.__wyllsBigBld?.stage?.(list), staged);
  await sleep(1500);
  const zoom0 = await page.evaluate(() => globalThis.__mtbMap?.cam?.view?.zoom ?? null);
  const zoom = opt.zoom ? Number(opt.zoom) : zoom0;
  const fly = async (p, q, tile) => {
    await page.evaluate(([p, q, tile, zoom, phone]) => {
      const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), w = M['../map.mjs'].project(h.q, h.r);
      const m = globalThis.__mtbMap, z = zoom ?? m.cam?.view?.zoom;
      m.setView({ x: w.x, y: w.y, zoom: z }, { ms: 0 });
      const a = m.project(w.x, w.y), b = m.project(w.x + 100, w.y + 100), want = phone ? { x: 195, y: 470 } : { x: 760, y: 520 };
      if (a && b && Number.isFinite(a.x)) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100; m.setView({ x: w.x - (want.x - a.x) / kx, y: w.y - (want.y - a.y) / ky, zoom: z }, { ms: 0 }); }
    }, [p, q, tile, zoom, opt.phone]);
    await sleep(1800);
  };
  // fly to each building first (the plan covers what is drawn: the tile view round it), then read the plan
  for (const s of staged) await fly(s.p, s.q, s.tile);
  const plans = [];
  for (const s of staged) {
    await fly(s.p, s.q, s.tile);
    const pl = on ? await page.evaluate(() => globalThis.__wyllsBigBld.last()) : [];
    const mine = pl.find(e => e.foot.some(u => u.p === s.p && u.q === s.q && u.tile === s.tile)) ?? null;
    plans.push({ ...s, plan: mine });
    if (opt.shots && !light) { await page.screenshot({ path: `${opt.shots}/${tag}-${s.id}-${on ? 'default-on' : 'bigbld-off'}.png` }); say(`shot ${s.id} ${on ? 'default-on' : 'bigbld-off'} at ${s.p},${s.q},${s.tile}${mine ? ` over ${mine.foot.length} hexes ${mine.foot.map(u => u.name).join('/')}` : ''}`); }
  }
  let fade = null;
  if (on) {
    // select a covered hex of the great work (not its own tile): the sprite must fade; the ring stays over it
    const w = plans.find(x => x.plan && x.plan.shape === 'tri') ?? plans.find(x => x.plan);
    if (w) {
      const cover = w.plan.foot.find(u => !(u.p === w.p && u.q === w.q && u.tile === w.tile));
      await fly(w.p, w.q, w.tile);
      await page.evaluate(c => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.selected = { p: c.p, q: c.q, idx: c.tile }; globalThis.__wyllsDemo.modules['fstate.mjs'].invalidate?.('map'); }, cover);
      await sleep(1200);
      const pl = await page.evaluate(() => globalThis.__wyllsBigBld.last());
      fade = pl.find(e => e.id === w.plan.id)?.fade ?? null;
      if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${w.id}-selected-fade.png` });
      await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.selected = null; globalThis.__wyllsDemo.modules['fstate.mjs'].invalidate?.('map'); });
      await sleep(600);
    }
  }
  const runs = [];
  const hook = await page.evaluate(() => globalThis.__wyllsBigBld?.on ?? null);
  if (staged[0] && !light) {
    await fly(staged[0].p, staged[0].q, staged[0].tile);
    for (let k = 0; k < 3; k++) runs.push(await page.evaluate(secs => new Promise(res => { const m = globalThis.__mtbMap, v0 = { ...m.cam.view ?? {} }; let n = 0; const t0 = performance.now(); const f = () => { n++; const dt = performance.now() - t0; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* */ } if (dt < secs * 1000) requestAnimationFrame(f); else res(Math.round(n / (dt / 1000) * 10) / 10); }; requestAnimationFrame(f); }), Number(opt['fps-secs'])));
  }
  const fps = runs.slice().sort((a, b) => a - b)[1] ?? null;
  say(`${mode} ${tag} turn ${sum.turn} zoom ${zoom} fps median ${fps} of ${JSON.stringify(runs)}`);
  await context.close();
  return { sum, problems, art, plans, fade, fps, runs, zoom, silent, hook };
}
const on = await session('default');
planOn = on.plans;
const off = await session('off');
const tilesOff = await session('tiles-off');
check(on.silent.ffx?.includes('"muted":true') && on.silent.bgm?.includes('"on":false'), `game sound and music off in the page (${JSON.stringify(on.silent)})`);
check(on.problems.length === 0, `no errors by default (${on.problems.slice(0, 3).join(' | ')})`);
check(off.problems.length === 0, `no errors with ?bigbld=off (${off.problems.slice(0, 3).join(' | ')})`);
check(tilesOff.problems.length === 0, `no errors with ?tiles=off (${tilesOff.problems.slice(0, 3).join(' | ')})`);
check(on.art.size > 0 && [...on.art.values()].every(s => s === 200), `by default (no switch in the address) bigbld sprites asked ${on.art.size}, all 200`);
check(on.hook === true, `by default the painter has the planner (${on.hook})`);
check(off.art.size === 0 && off.hook === false, `?bigbld=off asks for no bigbld sprite (${off.art.size}) and hands the painter nothing (${off.hook})`);
check(tilesOff.art.size === 0 && tilesOff.hook === false, `?tiles=off asks for no bigbld sprite (${tilesOff.art.size}) and hands the painter nothing (${tilesOff.hook})`);
check(staged.length === 3, `three buildings staged on surveyed land round the player's village (${staged.map(s => s.id).join(', ')})`);
for (const x of planOn) {
  const n = x.plan?.foot?.length ?? 0, want = x.id.startsWith('work_') ? 3 : 2;
  check(!x.plan || (n === want && x.plan.foot.every(u => u.name !== 'water' && u.name !== 'mountain')), `${x.id}: ${x.plan ? `${n} hexes (${x.plan.foot.map(u => u.name).join('/')})` : 'no free footprint → the one-hex art'}`);
}
check(planOn.some(x => x.plan), `at least one building drawn over several hexes (${planOn.filter(x => x.plan).length}/3)`);
check(on.fade === true, `selecting a covered hex fades the building (${on.fade})`);
const state = x => JSON.stringify(on.sum.turn === off.sum.turn ? x : { holders: x.holders, known: x.known, marker: x.marker });
check(state(on.sum) === state(off.sum) && Math.abs(on.sum.turn - off.sum.turn) <= 3, `the same world either way (${JSON.stringify(on.sum)} vs ${JSON.stringify(off.sum)})`);
const report = { view: tag, turns: Number(opt.turns), zoom: on.zoom, fpsOn: on.fps, fpsOff: off.fps, runsOn: on.runs, runsOff: off.runs, staged, plans: planOn, fade: on.fade, sprites: on.art.size, spritesOff: off.art.size, spritesTilesOff: tilesOff.art.size, fails };
say(JSON.stringify(report));
if (opt.shots) writeFileSync(`${opt.shots}/report-${tag}.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
