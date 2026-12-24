#!/usr/bin/env node
// village-bld-wire: the bigger village buildings in the built demo (headless Chromium, MUTED twice: --mute-audio via
// muted() AND the game's own sound / music / chime off in localStorage plus every media element muted by an init
// script; the Pages host name routed in the browser — no port). Joins, builds through the world's own order API
// (live.order('Build') — the same order the page sends; the world picks the best tile), steps the demo clock, then:
//   · screenshots the home village and its building tiles at the page's normal zoom (with the art and with ?bld2=off)
//   · checks the art painted (placeholder or sprites), the growth overlay drew, effects ran only with motion full
//   · checks ?bld2=off asks for no art and installs nothing; no console / page / HTTP error
//   · the world record (plots, goal summary, stores) is the same with and without the art at the same turn
//   · fps over the village (median of 3, panning)
//
//   node village-bld-check.mjs [--dir dist] [--shots DIR] [--size 1440x900] [--turns 40] [--nation 1] [--lang en]
//                              [--only shots,fps,reduced] [--tag NAME] [--zoom 1.15]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, size: { type: 'string', default: '1440x900' },
  turns: { type: 'string', default: '40' }, nation: { type: 'string', default: '1' }, lang: { type: 'string', default: 'en' },
  only: { type: 'string', default: 'shots,fps,reduced' }, tag: { type: 'string', default: '' }, zoom: { type: 'string', default: '' }, 'fps-secs': { type: 'string', default: '6' },
} });
const [VW, VH] = opt.size.split('x').map(Number), phone = VW < 700;
const ZOOM = Number(opt.zoom || (phone ? 1.1 : 1.15));   // the page's normal zoom (tile-paths stills: 1.15 desk, 1.1 phone)
const TAG = opt.tag || `${phone ? 'phone' : 'desk'}`;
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
// the game's own sound OFF before any script runs (r0ze 2026-12-08 20:12): effects mute, music off, chime off; and
// every media element muted / every AudioContext suspended, whatever the page does
const SOUND_OFF = () => {
  try {
    localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true }));
    localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false }));
    localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false }));
  } catch { /* no storage */ }
  const P = globalThis.HTMLMediaElement?.prototype;
  if (P) { const play = P.play; P.play = function (...a) { this.muted = true; this.volume = 0; return play.apply(this, a); }; }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) {
    // (a context never resumes: it stays suspended as Chromium makes it without a gesture; --mute-audio holds anyway)
    C.prototype.resume = function () { try { this.suspend(); } catch { /* */ } return Promise.resolve(); };
  }
};
const browser = await chromium.launch(muted({ headless: true }));
const BUILD_PLAN = [0, 3, 2, 1, 4, 5, 0, 3, 0, 2, 3, 4, 0, 1, 5, 3, 2, 0];   // farm, mine, quarry, lumber, mint, library, then stacks

async function session(off, { reduced = false, build = true } = {}) {
  const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: opt.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await context.addInitScript(SOUND_OFF);
  await context.route('**/*', route);
  const page = await context.newPage();
  const problems = [], art = new Map();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/buildings2\/manifest\.json|Failed to load resource: the server responded with a status of 404/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { const u = r.url(); if (/\/art\/buildings2\//.test(u)) art.set(u, r.status()); else if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${u}`); });
  await page.goto(base + `frontier/index.html?lang=${opt.lang}${off ? '&bld2=off' : ''}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 90_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
  for (let i = 0; i < 160; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null).catch(() => false)) break; }
  await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; P.draw = function (...a) { globalThis.__vbMap = this; return d.apply(this, a); }; });
  const sound = await page.evaluate(() => ({ fx: localStorage.getItem('ps-ffx:v1'), bgm: localStorage.getItem('wylls-bgm:v1') }));
  // build through the world's order API, one order a turn (the world places each on the village's best tile)
  const orders = [];
  for (let t = 0; t < Number(opt.turns); t++) {
    if (build) {
      const item = BUILD_PLAN[orders.filter(o => o.ok).length % BUILD_PLAN.length];
      const r = await page.evaluate(async item => { const live = await globalThis.__wyllsDemo.world(); try { const x = await live.order('Build', { item }, null); return { ok: !!(x?.ok ?? x?.done ?? !x?.error), code: x?.error ?? x?.code ?? null }; } catch (e) { return { ok: false, code: String(e?.message ?? e).slice(0, 60) }; } }, item);
      orders.push({ t, item, ...r });
    }
    await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  }
  // let the last copies finish
  for (let t = 0; t < 8; t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(2500);
  const rec = await page.evaluate(async () => {
    const live = await globalThis.__wyllsDemo.world(), g = live.goal(), pl = live.plots?.(), k = live.test?.kernel?.() ?? null;
    // (the demo clock also runs in real time between two steps, so a copy's done time and the stores differ by seconds
    //  between two sessions — D-tile-paths-3: the record is compared as tiles, kinds, bonuses and copy counts)
    const plots = (pl?.plots ?? null)?.map(x => ({ p: x.p, q: x.q, tile: x.tile, item: x.item, bonus: x.bonus, terrain: x.terrain, copies: x.copies.length }));
    return { turn: g.turn, plots, village: pl?.village ?? null, sites: g.economy?.sites?.map(s => Math.round(s.share * 100) / 100) ?? null, known: g.science?.known ?? null, nations: live.nationPlots?.()?.villages?.map(v => [v.nation, v.plots.map(x => [x.item, x.p, x.q, x.tile, x.copies.length])]) ?? null };
  });
  say(`${off ? 'OFF' : 'ON '} ${TAG} turn ${rec.turn}: plots ${JSON.stringify((rec.plots ?? []).map(x => [x.item, x.copies, `${x.p},${x.q},${x.tile}`]))} orders ok ${orders.filter(o => o.ok).length}/${orders.length} refused ${JSON.stringify([...new Set(orders.filter(o => !o.ok).map(o => o.code))])}`);
  // close any sheet, put the village at a clear spot of the screen at the normal zoom; the passing notices (toasts) are
  // hidden in both runs alike so the two stills differ only by the art (the goal card and panels stay as the player sees)
  await page.keyboard.press('Escape').catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
  await page.addStyleTag({ content: '.toast{display:none!important}' }).catch(() => {});
  const fly = async (p, q, tile, zoom = ZOOM, want = null) => {
    await page.evaluate(([p, q, tile, zoom, want]) => {
      const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), w = M['../map.mjs'].project(h.q, h.r);
      const m = globalThis.__vbMap;
      m.setView({ x: w.x, y: w.y, zoom }, { ms: 0 });
      const a = m.project(w.x, w.y), b = m.project(w.x + 100, w.y + 100);
      if (want && a && b && Number.isFinite(a.x)) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100; m.setView({ x: w.x - (want.x - a.x) / kx, y: w.y - (want.y - a.y) / ky, zoom }, { ms: 0 }); }
    }, [p, q, tile, zoom, want]);
    // (shoot inside a quiet window: wait for the next turn to begin on its own, then for its banner and the yield
    //  captions to clear — ≈ 3.5 s + 1.2 s; the next turn is ≈ 12 s of real time away)
    const turnNow = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.turn ?? null);
    const t0 = await turnNow();
    for (let i = 0; i < 80 && (await turnNow()) === t0; i++) await sleep(200);
    await sleep(5200);
  };
  const out = { rec, orders, problems, art, sound };
  const v = rec.village;
  const clear = phone ? { x: VW / 2, y: VH * 0.5 } : { x: VW * 0.55, y: VH * 0.58 };
  if (v && opt.only.includes('shots') && !reduced) {
    await fly(v.p, v.q, v.tile, ZOOM, clear);
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-village-${off ? 'before' : 'after'}.png` });
    // a closer look (zoom × 1.6) for the contact sheet
    await fly(v.p, v.q, v.tile, ZOOM * 1.6, clear);
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-village-close-${off ? 'before' : 'after'}.png` });
    // each building tile closer (zoom × 2.2)
    const KIND = ['farm', 'lumber', 'quarry', 'mine', 'mint', 'library'];
    for (const x of (rec.plots ?? []).filter(x => !(x.p === v.p && x.q === v.q && x.tile === v.tile)).slice(0, 6)) {
      await fly(x.p, x.q, x.tile, ZOOM * 2.2, clear);
      if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-tile-${KIND[x.item]}${x.copies}-${off ? 'before' : 'after'}.png`, clip: phone ? { x: 0, y: VH * 0.25, width: VW, height: VH * 0.5 } : { x: VW * 0.3, y: VH * 0.25, width: VW * 0.5, height: VH * 0.6 } });
    }
    await fly(v.p, v.q, v.tile, ZOOM, clear);
  }
  out.stats = await page.evaluate(() => { const b = globalThis.__wyllsBld2; return b ? { ...b.stats, manifest: !!b.manifest(), spots: b.spots.size } : null; });
  if (opt.only.includes('fps') && v && !reduced) {
    const runs = [];
    for (let k = 0; k < 3; k++) runs.push(await page.evaluate(secs => new Promise(res => { const m = globalThis.__vbMap, v0 = { ...m.cam.view ?? {} }; let n = 0; const t0 = performance.now(); const f = () => { n++; const dt = performance.now() - t0; try { if (Number.isFinite(v0.x)) m.setView({ x: v0.x + 40 * Math.sin(dt / 600), y: v0.y, zoom: v0.zoom }, { ms: 0 }); } catch { /* */ } if (dt < secs * 1000) requestAnimationFrame(f); else res(Math.round(n / (dt / 1000) * 10) / 10); }; requestAnimationFrame(f); }), Number(opt['fps-secs'])));
    out.runs = runs; out.fps = runs.slice().sort((a, b) => a - b)[1];
    say(`${off ? 'OFF' : 'ON '} ${TAG} fps over the village (zoom ${ZOOM}), panning: median ${out.fps} of ${JSON.stringify(runs)}`);
  }
  await context.close();
  return out;
}

const on = await session(false);
const off = await session(true);
check(on.sound.fx?.includes('"muted":true') && on.sound.bgm?.includes('"on":false'), `the game's own sound is off (${on.sound.fx} ${on.sound.bgm})`);
check(on.problems.length === 0, `no errors with the art (${on.problems.slice(0, 3).join(' | ')})`);
check(off.problems.length === 0, `no errors with ?bld2=off (${off.problems.slice(0, 3).join(' | ')})`);
check((on.rec.plots ?? []).length >= 3, `the village built on ${on.rec.plots?.length ?? 0} tiles (≥ 3)`);
check(!!on.stats && on.stats.painted > 0, `the bigger art painted (${JSON.stringify(on.stats)})`);
check(!!on.stats && on.stats.growth > 0, `the village growth overlay drew (${on.stats?.growth})`);
check(!!on.stats && on.stats.fx > 0, `effects ran with motion full (${on.stats?.fx})`);
check(off.stats === null, `?bld2=off installs nothing (${JSON.stringify(off.stats)})`);
check(off.art.size === 0, `?bld2=off asks for no building art (${off.art.size})`);
check([...on.art.values()].every(s => s === 200 || s === 404), `art requests answered (${on.art.size}: ${[...new Set(on.art.values())].join(',')})`);
// (the turn itself may differ by one: the demo clock also runs in real time while a session steps it — D-tile-paths-3)
const noTurn = r => JSON.stringify({ ...r, turn: undefined });
const same = noTurn(on.rec) === noTurn(off.rec) && Math.abs(on.rec.turn - off.rec.turn) <= 1;
check(same, `the same world record with or without the art: plots, sites, science, rivals' plots (turn ${on.rec.turn} vs ${off.rec.turn})`);
if (!same) { writeFileSync(`${opt.shots ?? '/tmp'}/${TAG}-rec-diff.json`, JSON.stringify({ on: on.rec, off: off.rec }, null, 1)); }
let red = null;
if (opt.only.includes('reduced')) {
  red = await session(false, { reduced: true, build: true });
  check(!!red.stats && red.stats.painted > 0 && red.stats.fx === 0, `reduced motion: the art stands, no effects (${JSON.stringify(red.stats)})`);
}
const report = { tag: TAG, size: opt.size, zoom: ZOOM, fpsOn: on.fps ?? null, fpsOff: off.fps ?? null, runsOn: on.runs, runsOff: off.runs, statsOn: on.stats, statsReduced: red?.stats ?? null, plots: on.rec.plots, orders: on.orders, same, fails };
say(JSON.stringify({ tag: TAG, fpsOn: report.fpsOn, fpsOff: report.fpsOff, same, fails: fails.length }));
if (opt.shots) writeFileSync(`${opt.shots}/${TAG}-report.json`, JSON.stringify(report, null, 2));
await browser.close();
process.exit(fails.length ? 1 : 0);
