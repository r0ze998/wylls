#!/usr/bin/env node
// fix-lp76 (Q-LP76-1 (a), Q-LP76-2 (a), owner 2026-12-08 19:59) — the path effects' lazy chunk on a slow or failed network,
// in headless Chromium AND WebKit (playwright-core, muted), against a built dist/ served by serve.mjs:
//
//   node fix-lp76-check.mjs [--dir dist] [--port 41761] [--browsers chromium,webkit] [--shots DIR] [--expect after|before]
//
//   slow     the chunk is held; the player joins; the chunk arrives 3 s later → the opening fog-lift is replayed once
//            (`__wyllsExploreFx`: reveals 1, a `replayed` note)                                        [LP76-1]
//   stale    the same, the chunk arrives 13 s after the join → nothing replayed (older than ~10 s)
//   online   the chunk's fetch fails; the browser goes offline and online again → one retry (`?retry=1`), the effects and
//            the marker standard start without a reload                                                [LP76-2]
//   timer    the chunk's fetch fails, the browser stays online → one retry ~15 s later
//   once     both fetches fail → no third request (40 s), the game plays on with plain markers, no page error
// --expect before: the same steps against a build without the fix must show the defects (0 reveals, no retry).
// Every page is silent (see `silence`): Chromium --mute-audio, and in both browsers the game's sound switches off, media muted, no AudioContext running.
// Needs WebKit: `node node_modules/playwright-core/cli.js install webkit`. Local only (not in CI: ~4 min, two browsers).
import { chromium, webkit } from 'playwright-core';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '41761' },
  browsers: { type: 'string', default: 'chromium,webkit' }, shots: { type: 'string' }, expect: { type: 'string', default: 'after' },
  only: { type: 'string', default: 'slow,stale,online,timer,once' }, nation: { type: 'string', default: '1' },
} });
const AFTER = opt.expect !== 'before';
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });

// the path effects' chunk: the one bundled file that exports startExploreFx
const FRONTIER = join(opt.dir, 'frontier');
const chunks = readdirSync(FRONTIER).filter(f => /^chunk-[A-Z0-9]+\.mjs$/.test(f) && /\bas startExploreFx\b/.test(readFileSync(join(FRONTIER, f), 'utf8')));
if (chunks.length !== 1) throw new Error(`fix-lp76-check: the path effects' chunk is not one file in ${FRONTIER} (${chunks.join(' ')})`);
const CHUNK = chunks[0];
const server = await serveStatic({ dir: opt.dir, port: Number(opt.port), gzip: true });
say(`fix-lp76 check (${opt.expect}): ${server.url} chunk ${CHUNK}`);

const TYPES = { chromium, webkit };
// SILENCE (r0ze 2026-12-08 20:12 "ゲーム開くならミュートでね"): Chromium gets --mute-audio; WebKit has no such flag, so in BOTH
// browsers, before any page script: the game's own switches are off (sound effects muted, BGM off), every media element
// is muted at volume 0, and no AudioContext can run (made suspended, resume() does nothing). Each scene then proves it:
// no AudioContext running, no media element playing unmuted — or the scene fails.
function silence() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ }
  const made = []; globalThis.__silence = { made };
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const Real = globalThis[name]; if (!Real) continue;
    Real.prototype.resume = function resume() { return Promise.resolve(); };
    const Quiet = new Proxy(Real, { construct(T, args) { const ac = new T(...args); made.push(ac); try { ac.suspend(); } catch { /* closed */ } return ac; } });
    try { Object.defineProperty(globalThis, name, { value: Quiet, configurable: true, writable: true }); } catch { /* fixed */ }
  }
  const M = globalThis.HTMLMediaElement?.prototype;
  if (M) {
    const play = M.play;
    M.play = function quietPlay() { try { this.muted = true; this.volume = 0; } catch { /* gone */ } return play.call(this); };
    try { const d = Object.getOwnPropertyDescriptor(M, 'muted'); Object.defineProperty(M, 'muted', { get() { return d.get.call(this); }, set() { d.set.call(this, true); }, configurable: true }); } catch { /* fixed */ }
    try { const d = Object.getOwnPropertyDescriptor(M, 'volume'); Object.defineProperty(M, 'volume', { get() { return d.get.call(this); }, set() { d.set.call(this, 0); }, configurable: true }); } catch { /* fixed */ }
  }
}
const silent = page => page.evaluate(() => ({ hook: !!globalThis.__silence, running: (globalThis.__silence?.made ?? []).filter(ac => ac.state === 'running').length, contexts: (globalThis.__silence?.made ?? []).length,
  loud: [...document.querySelectorAll('audio,video')].filter(m => !m.paused && !(m.muted || m.volume === 0)).length, fx: globalThis.__fxAudio?.muted ?? null }));
async function scene(browser, name, tag, run) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.addInitScript(silence);
  const page = await context.newPage();
  const problems = [], asked = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  // (a failed fetch of a script is logged by the browser itself — "Failed to load resource" — and is the scene's own doing)
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_|chunk-/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('request', r => { const u = new URL(r.url()); if (u.pathname.endsWith(`/${CHUNK}`)) asked.push(u.search || '(plain)'); });
  const S = {
    page, context, asked, problems, t0: Date.now(),
    fx: () => page.evaluate(() => ({ explore: globalThis.__wyllsExploreFx ? { reveals: globalThis.__wyllsExploreFx.reveals, tiles: globalThis.__wyllsExploreFx.tiles, replayed: globalThis.__wyllsExploreFx.log.filter(x => x.kind === 'replayed').length } : null,
      sci: !!globalThis.__wyllsSciFx, dip: !!globalThis.__wyllsPathDiplomacy, standard: document.querySelectorAll('svg.dg-standard').length, marker: document.querySelectorAll('.demo-marker').length, card: !!document.querySelector('#demo-goal')?.innerText?.trim() })),
    async open() { await page.goto(`${server.url}frontier/index.html?lang=en`, { waitUntil: 'commit' });   /* (a held chunk holds WebKit's load event) */
      const q = await silent(page); if (!q.hook || q.running || q.loud) throw new Error(`not silent at open: ${JSON.stringify(q)}`); await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 }); },
    async join() {
      await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
      await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
      // joined: the world has the player's village (the survey's reveal is told with it)
      for (let i = 0; i < 160; i++) { if (await page.evaluate(async () => { const w = await globalThis.__wyllsDemo?.world?.(); return !!w?.goal?.()?.posted; }).catch(() => false)) break; await sleep(250); }
      S.joined = Date.now();
    },
    // (the map's marker is drawn only while it is on screen: zoom out until it is, at most 8 notches)
    async findMarker() {
      await page.mouse.move(720, 520);
      for (let i = 0; i < 8 && !(await page.locator('#demo-castles .demo-marker').count()); i++) { await page.mouse.wheel(0, 400); await sleep(900); }
    },
    shot: async n => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${opt.expect}-${name}-${tag}-${n}.png` }).catch(() => {}); },
  };
  try {
    await run(S);
    const q = await silent(page);
    check(q.hook && q.running === 0 && q.loud === 0 && q.fx !== false, `${name} ${tag}: silent (sound effects muted ${q.fx}, ${q.contexts} AudioContext made, ${q.running} running, ${q.loud} media playing unmuted)`);
    check(problems.length === 0, `${name} ${tag}: no page / console error${problems.length ? `: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''}`); }
  catch (e) { check(false, `${name} ${tag}: ${String(e?.message ?? e).split('\n')[0]}`); await S.shot('error'); }
  finally { await context.close(); }
}

/** Hold the chunk's first request until `release()`. */
async function held(S) {
  let release = null; const gate = new Promise(r => { release = r; });
  await S.page.route(u => u.pathname.endsWith(`/${CHUNK}`) && !u.search, async r => { await gate; await r.continue().catch(() => {}); });
  return release;
}
/** Fail the chunk's plain request (and, with `all`, the retry's too) as a network failure. */
const failing = (S, all = false) => S.page.route(u => u.pathname.endsWith(`/${CHUNK}`) && (all || !u.search), r => r.abort('internetdisconnected'));

const SCENES = {
  async slow(S, name) {
    const release = await held(S);
    await S.open(); await S.join();
    const pre = await S.fx();
    check(pre.explore === null && !pre.sci, `${name} slow: joined before the chunk arrived (no effects yet)`);
    await sleep(3000); release();
    for (let i = 0; i < 80 && !(await S.fx()).explore; i++) await sleep(250);
    await sleep(600); await S.shot('1-replay');
    await sleep(3000);
    const fx = await S.fx();
    say(`   ${name} slow: ${JSON.stringify(fx)}`);
    if (AFTER) check(fx.explore?.reveals === 1 && fx.explore.replayed === 1 && fx.explore.tiles > 0, `${name} slow: the join's fog-lift is replayed once when the chunk arrives (reveals ${fx.explore?.reveals}, ${fx.explore?.tiles} tiles)`);
    else check(fx.explore?.reveals === 0, `${name} slow (before the fix): the join's fog-lift is lost (reveals ${fx.explore?.reveals})`);
    check(fx.card && fx.sci, `${name} slow: the goal card and the other path effects started`);
  },
  async stale(S, name) {
    const release = await held(S);
    await S.open(); await S.join();
    await sleep(13_000); release();
    for (let i = 0; i < 80 && !(await S.fx()).explore; i++) await sleep(250);
    await sleep(1500);
    const fx = await S.fx();
    say(`   ${name} stale: ${JSON.stringify(fx)}`);
    check(fx.explore?.replayed === 0, `${name} stale: a reveal older than ~10 s is not replayed (replayed ${fx.explore?.replayed}, reveals ${fx.explore?.reveals})`);
  },
  async online(S, name) {
    await failing(S);
    // (offline at once after the failure, well inside the 15 s of the timer — a loaded machine can take longer than that
    //  to join; the join comes after the retry, or — before the fix — after the wait)
    await S.open();
    const pre = await S.fx();
    check(pre.explore === null && !pre.sci && S.asked.join(' ') === '(plain)', `${name} online: the chunk failed — the page is there, no path effects (${JSON.stringify(pre)})`);
    await S.shot('1-failed');
    await S.context.setOffline(true); await sleep(1500);
    const off = await S.page.evaluate(() => navigator.onLine);
    await S.context.setOffline(false);
    const t = Date.now();
    for (let i = 0; i < 40 && !(await S.fx()).explore; i++) await sleep(250);
    const since = Date.now() - t;
    await S.join();
    await sleep(2500);
    await S.findMarker();
    const fx = await S.fx();
    say(`   ${name} online: navigator.onLine while offline ${off}; ${JSON.stringify(fx)}; asked ${S.asked.join(' ')}; effects ${since} ms after online (10 s = none)`);
    await S.shot('2-online');
    if (AFTER) {
      check(S.asked.join(' ') === '(plain) ?retry=1', `${name} online: one retry under its own URL after \`online\` (asked: ${S.asked.join(' ')})`);
      check(!!fx.explore && fx.sci && fx.dip, `${name} online: the path effects started without a reload`);
      check(fx.marker === 1 && fx.standard === 1, `${name} online: the map's marker is the standard (${fx.standard} of ${fx.marker})`);
    } else check(S.asked.join(' ') === '(plain)' && !fx.explore && !fx.sci && fx.marker === 1 && fx.standard === 0, `${name} online (before the fix): never asked again, no path effects, a bare marker (asked: ${S.asked.join(' ')}; standard ${fx.standard} of ${fx.marker})`);
  },
  async timer(S, name) {
    await failing(S);
    await S.open();
    const failedAt = Date.now();
    await S.join();
    let at = null;
    for (let i = 0; i < 100 && at === null; i++) { if (S.asked.length > 1) at = Date.now(); else await sleep(250); }
    await sleep(3000);
    await S.findMarker();
    const fx = await S.fx();
    say(`   ${name} timer: ${JSON.stringify(fx)}; asked ${S.asked.join(' ')}; retry ≤ ${at === null ? '—' : ((at - failedAt) / 1000).toFixed(1)} s after the picker showed`);
    await S.shot('1-timer');
    if (AFTER) {
      check(S.asked.join(' ') === '(plain) ?retry=1' && at !== null, `${name} timer: one retry ~15 s after the failure, the browser online all along (asked: ${S.asked.join(' ')})`);
      check(!!fx.explore && fx.sci && fx.dip && fx.marker === 1 && fx.standard === 1, `${name} timer: the path effects and the marker standard started without a reload (standard ${fx.standard} of ${fx.marker})`);
    } else check(S.asked.join(' ') === '(plain)' && !fx.explore && fx.standard === 0, `${name} timer (before the fix): never asked again (asked: ${S.asked.join(' ')})`);
  },
  async once(S, name) {
    await failing(S, true);
    await S.open(); await S.join();
    await sleep(40_000);
    await S.findMarker();
    const fx = await S.fx();
    say(`   ${name} once: ${JSON.stringify(fx)}; asked ${S.asked.join(' ')}`);
    await S.shot('1-once');
    check(S.asked.join(' ') === (AFTER ? '(plain) ?retry=1' : '(plain)'), `${name} once: ${AFTER ? 'two requests and no third in 40 s' : 'one request'} (asked: ${S.asked.join(' ')})`);
    check(fx.card && !fx.explore && fx.marker === 1 && fx.standard === 0, `${name} once: the game plays on with the card and a plain marker (standard ${fx.standard} of ${fx.marker})`);
  },
};

try {
  for (const name of opt.browsers.split(',')) {
    // (verify-pr612: muted(…) for both — scripts/ci/browser-mute.mjs wants every launch's options to be muted(…); Playwright
    //  WebKit 26.0 starts with the extra `--mute-audio` argument and ignores it, so WebKit's silence is `silence` above)
    const browser = await TYPES[name].launch(muted({ headless: true }));
    say(`${name} ${browser.version()}`);
    try { for (const tag of opt.only.split(',')) await scene(browser, name, tag, S => SCENES[tag](S, name)); }
    finally { await browser.close(); }
  }
} finally { await server.close(); }
say(fails.length ? `${fails.length} check(s) FAILED` : 'all checks passed');
process.exit(fails.length ? 1 : 0);
