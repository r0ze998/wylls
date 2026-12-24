#!/usr/bin/env node
// fix-flicker (merge-queue-1 D-merge-queue-1-2, live-check-390 D-live-check-390-1, verify-pr391 D-verify-pr391-1): before
// joining, nothing of the nation picker moves, flickers or goes away — not even for one painted frame (#381: a control
// that jumps under a finger is pressed by mistake). Two causes were seen, both one frame long, at each turn's tick:
//   - the page's redraw of the sheet dropped the goal card's win-rule line (.dg-pickline) and the redraw loop put it back
//     one frame later: the sheet jumped 56 px on a 375x667 JA phone (goalhud.mjs, put back before the paint now);
//   - the land candidates read again at each turn (and once at a nation's press) showed 「土地の候補を読み込んでいます…」
//     for a frame: +36–40 px (home.mjs homesLoadingLine: never for a turn's re-read, else only after 500 ms).
// Headless Chromium on the REAL Pages host name (dist/ routed in the browser as smoke-idle.mjs does: no socket, every
// other request refused and counted). The start button is never pressed: only the page's load-time Ed25519 test signs
// (counted apart, as smoke.mjs does); any other signature or private key fails the run.
//
//   node smoke-steady.mjs --pre-join [--dir dist] [--view 375x667,1440x900] [--lang en,ja] [--origin URL --prefix /wylls/]
//
// The layout is sampled once per painted frame (a task posted from each animation frame: it reads what the browser has
// just painted): the sheet, its head, the win-rule line, every nation's banner, the confirm block and each of its
// parts, the start button, the goal card. Not sampled: the travelers and the turn dial (they move by design).
//   S0  the load, in two parts (one S0: fix-loop43 + test-gaps-23 merged; sideways, S0 settle ends at S4's press)
//       S0 cover (fix-loop43, loop-play43 nit-2): from the first painted frame, the page stands under its load cover
//       (src/loadcover.mjs) until its first screen rests; from the frame the cover goes, nothing moves for LOAD_MS —
//       the sheet, the rail, the goal card, the dock, the minimap, the map's camera (its drawn view), the Travelers and
//       Relations buttons and the camp markers included (verify-pr408: placed by a hit test, they came after the cover
//       went while it took the hit: any of them shown or moved after the first uncovered frame fails). S1 watches
//       the buttons and the markers at rest too
//       S0 settle (test-gaps-23) the first seconds after load: from the first painted frame with the picker until it has
//       settled — the window the settle wait restarts over and S1 starts after. The sheet slides in and is filled (its own
//       top and height are not judged; places inside it are read from its corner), but nothing it shows goes away and
//       comes back, no layout state returns, and no element moves one way and back by more than 2 px (a line shown for a
//       frame and gone again: everything below it goes down and up). A line that arrives late and stays (320x568: the
//       win-rule line one frame after the nations) is one move, not judged here. It samples under the cover too (the
//       page lays itself out there), so it judges the layout the cover hides as well as the one shown
//   S1  at rest, at least REST_MS and until a turn's tick has passed (+1 s): every sample equals the first, to the pixel
//       (an element gone or come back counts); at least MIN_FPS frames a second were sampled
//   S3  the sheet redrawn by the page from inside an animation frame (the same markup, 3 times): nothing moves, the
//       win-rule line never goes for a frame (goalhud.mjs puts it back before the paint)
//   S4  (a phone held sideways, e.g. 667x375 — fix-loop43, loop-play43 nit-3) after "Continue sideways anyway": every
//       nation's banner shows at least SIDE_MIN px above the confirm line, the win rule shows whole (or, clamped to two lines —
//       owner Q-TP-2 (b) — a tap on it and a keyboard's focus in the banners show it whole: Q-VTP5-1 (a)), and the start
//       button is on screen — with the sheet at its head (no scroll needed); the rest of the checks run sideways after it
//   S2  a nation pressed: the layout goes from the first state to the last one in one step — no state in between, no
//       change after it (a line shown for a frame and gone again fails), sampled PRESS_MS after the press
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { bootProblems } from './steady-judge.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

export const REST_MS = 4000, LOAD_MS = 3000, COVER_MS = 12_000, SIDE_MIN = 40, PRESS_MS = 3000, MIN_FPS = 20, SETTLE_FRAMES = 20;
const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '375x667,1440x900' }, 'pre-join': { type: 'boolean', default: false },
} });
if (!opt['pre-join']) { console.error('smoke-steady.mjs runs only before joining: pass --pre-join'); process.exit(2); }
const say = (...a) => console.log(...a);
const fails = [];
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};

// (in the page: the sampler. One sample per painted frame; a change of state is logged with its time and frame)
const SAMPLER = () => {
  const SEL = ['#panel', '#panel .nations-head', '#panel .dg-pickline', '#panel [data-act="pick-faction"]', '#panel .nation-confirm', '#panel .nation-confirm > *', '#panel .nc-btn', '#demo-goal'];
  const box = e => { if (!e.getClientRects().length) return '-'; const r = e.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)}`; };
  // (verify-pr408 D-1/D-2: the map's own overlays placed by a hit test — the Travelers and Relations buttons, the camp
  //  markers. They stand `visibility: hidden` until placed, so a hidden one counts as not shown; watched in S0 and S1.
  //  Not in S2: a nation's press glides the camera, and the markers go with the map)
  const HUD = ['#demo-trav-list', '#demo-rel-btn', '#demo-camps > .demo-camp'];
  const shown = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' ? box(e) : '-';
  const hudState = o => { for (const s of HUD) { const all = [...document.querySelectorAll(s)]; o[s] = all.length ? all.map(e => `${e.dataset.camp ?? e.id}@${shown(e)}`).join(' ') : 'none'; } return o; };
  const state = () => {
    const o = {};
    for (const s of SEL) { const all = [...document.querySelectorAll(s)]; o[s] = all.length ? all.map(e => `${e.className?.baseVal ?? e.className ?? e.tagName}@${box(e)}`).join(' ') : 'none'; }
    return S.hud ? hudState(o) : o;
  };
  const S = globalThis.__steady = { on: false, hud: false, frames: 0, t0: 0, log: [], bells: [], load: [], loadOn: true, boot: { on: true, frames: 0, log: [] } };
  const mc = new MessageChannel();
  let last = null, lastLoad = null, bootLast = null;
  // (S0: from the first frame, a wider state — the map HUD and the camera too — and whether the load cover stands)
  const LOAD_SEL = [...SEL, '#rail', '#tabs', '#minimap', '#hud-tl'];
  const loadState = () => {
    const o = {};
    for (const s of LOAD_SEL) { const all = [...document.querySelectorAll(s)]; o[s] = all.length ? all.map(e => `${e.className?.baseVal ?? e.className ?? e.tagName}@${box(e)}`).join(' ') : 'none'; }
    const v = globalThis.__wyllsMap?.cam?.drawn; o.cam = v ? `${Math.round(v.x)},${Math.round(v.y)},${v.zoom.toFixed(4)}` : 'none';
    return hudState(o);
  };
  const t00 = performance.now();
  mc.port1.onmessage = () => {
    if (S.loadOn && document.body) {
      const c = document.getElementById('demo-cover'), cover = !!c && !c.hidden && c.getClientRects().length > 0;
      const st = cover ? null : loadState(), k = cover ? 'cover' : JSON.stringify(st);
      if (k !== lastLoad) { S.load.push({ t: Math.round(performance.now() - t00), cover, st }); lastLoad = k; }
    }
    // (S0: from the first painted frame after load, apart from the windows below — until bootStop)
    if (S.boot.on && document.querySelector('#panel [data-act="pick-faction"]')) {
      S.boot.frames++;
      const st = state(), k = JSON.stringify(st);
      if (k !== bootLast) { S.boot.log.push({ t: Math.round(performance.now()), f: S.boot.frames, st }); bootLast = k; }
    }
    if (S.on) {
      S.frames++;
      const st = state(), k = JSON.stringify(st);
      if (k !== last) { S.log.push({ t: Math.round(performance.now() - S.t0), f: S.frames, st }); last = k; }
      // (the turn's number: the chip's first number — "Turn 42 · …" / "ターン 42 · …")
      const b = (document.getElementById('bell-chip')?.textContent ?? '').match(/\d+/)?.[0] ?? '';
      if (S.bells.at(-1)?.b !== b) S.bells.push({ t: Math.round(performance.now() - S.t0), b });
    }
    requestAnimationFrame(() => mc.port2.postMessage(0));
  };
  requestAnimationFrame(() => mc.port2.postMessage(0));
  S.start = (hud = false) => { S.hud = hud; S.on = true; S.frames = 0; S.t0 = performance.now(); S.log = []; S.bells = []; last = null; };
  S.bootStop = () => { S.boot.on = false; return S.boot; };
  S.stop = () => { S.on = false; return { frames: S.frames, ms: Math.round(performance.now() - S.t0), log: S.log, bells: S.bells }; };
};
// what changed between two states, in a line
const diff = (a, b) => Object.keys({ ...a, ...b }).filter(k => a[k] !== b[k]).map(k => `${k}: ${String(a[k]).slice(0, 160)} → ${String(b[k]).slice(0, 160)}`).join('; ');

async function run(view, lang, browser) {
  const [width, height] = view.split('x').map(Number), sideways = width > height && height <= 500, touch = width < 1000 || sideways, TAG = `${view} ${lang}`, out = [];
  const check = (ok, what) => { out.push(`${ok ? 'ok  ' : 'FAIL'} [${TAG}] ${what}`); if (!ok) fails.push(`[${TAG}] ${what}`); };
  const context = await browser.newContext({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  // signatures (smoke-idle.mjs): the load-time test (seed 0x07, fixed text) apart from every other; other private keys listed
  await context.addInitScript(() => {
    const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign || !S?.importKey) return;
    const PRE = 'Wylls demo preflight', preKeys = new WeakSet();
    const bytes = d => { try { return d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null; } catch { return null; } };
    const SEEDS = { 7: 'preflight', 17: 'dev', 34: 'session' };
    const seedOf = d => { const b = bytes(d); if (!b || b.length !== 48) return null; const x = b.subarray(16); return x.every(y => y === x[0]) ? SEEDS[x[0]] ?? null : null; };
    const importKey = S.importKey, generateKey = S.generateKey, sign = S.sign;
    globalThis.__smokeSigns = 0; globalThis.__smokePreflight = 0; globalThis.__smokeOtherKeys = [];
    S.importKey = async function (...a) {
      const k = await importKey.apply(this, a);
      const priv = a[0] === 'pkcs8' || (a[0] === 'jwk' && a[1]?.d != null);
      if (priv) { const seed = a[0] === 'pkcs8' ? seedOf(a[1]) : null; if (seed === 'preflight') preKeys.add(k); else if (!seed) globalThis.__smokeOtherKeys.push(`importKey ${a[0]}`); }
      return k;
    };
    if (generateKey) S.generateKey = function (...a) { globalThis.__smokeOtherKeys.push(`generateKey ${a[0]?.name ?? a[0]}`); return generateKey.apply(this, a); };
    S.sign = function (...a) {
      let txt = null; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(bytes(a[2])); } catch {}
      if (txt === PRE && preKeys.has(a[1])) globalThis.__smokePreflight++; else globalThis.__smokeSigns++;
      return sign.apply(this, a);
    };
  });
  await context.addInitScript(SAMPLER);
  const page = await context.newPage(), problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  // ---- S0: the load, under its cover, then still
  const lifted = await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: COVER_MS }).then(() => true, () => false);
  await page.waitForTimeout(LOAD_MS);
  const load = await page.evaluate(() => { const S = globalThis.__steady; S.loadOn = false; return S.load; });
  // (what the first uncovered frame shows of the map's overlays: placed under the cover, they are there at once)
  const hudAt = load.find(x => !x.cover)?.st ?? {};
  check(lifted, `S0 the load cover went (within ${COVER_MS} ms)`);
  check(load.length > 0 && load[0].cover, `S0 the first painted frame is the load cover (${load[0]?.cover ? 'cover' : 'the page itself'} at ${load[0]?.t ?? '?'} ms)`);
  const up = load.findIndex(x => !x.cover), after = up < 0 ? [] : load.slice(up);
  check(up >= 0 && !after.some(x => x.cover), `S0 the cover went once (${load.filter(x => x.cover).length} cover state(s), ${after.length} after)`);
  say(`     [${view} ${lang}] S0 overlays in the first uncovered frame: ${['#demo-trav-list', '#demo-rel-btn', '#demo-camps > .demo-camp'].map(k => `${k} ${String(hudAt[k] ?? '?').slice(0, 80)}`).join(', ')}`);
  check(after.length === 1, `S0 from the cover's going, nothing moved for ${LOAD_MS} ms (the sheet, rail, goal card, dock, minimap, camera, Travelers/Relations buttons, camp markers)${after.length > 1 ? `: ${after.length - 1} change(s); first at ${after[1].t} ms: ${diff(after[0].st, after[1].st)}` : ''}`);
  // ---- S4: sideways — the page asks for the phone upright first; the player goes on sideways
  // (S0 settle's window ends before that press: a press is judged by S2's rules, not as the load)
  let boot = null;
  if (sideways) {
    boot = await page.evaluate(() => globalThis.__steady.bootStop());
    const go = page.locator('[data-du="go"]');
    check(await go.isVisible(), 'S4 the page asks to turn the phone upright, with "Continue sideways anyway"');
    if (await go.isVisible()) await go.tap();
    await page.waitForTimeout(800);
    const side = await page.evaluate(() => {
      const r = e => e?.getBoundingClientRect(), panel = document.getElementById('panel'), conf = document.querySelector('#panel .nation-confirm');
      const pr = r(panel), cr = r(conf), head = document.querySelector('#panel .nations-head'), hr = r(head);
      const top = Math.max(pr.top, hr ? hr.top : pr.top), foot = cr ? cr.top : pr.bottom;
      const banners = [...document.querySelectorAll('#panel [data-act="pick-faction"]')].map(e => { const b = r(e); return Math.round(Math.min(b.bottom, foot) - Math.max(b.top, top)); });
      const pl = document.querySelector('#panel .dg-pickline'), plr = r(pl);
      const btn = document.querySelector('#panel .nc-btn'), br = r(btn);
      // (test-gaps-25: one row, inside the screen's width, nothing scrolled, and what is on screen is the one a tap hits —
      //  the banners' and the start button's centres are theirs, not under another layer)
      const bs = [...document.querySelectorAll('#panel [data-act="pick-faction"]')].map(r);
      const scrolled = [...document.querySelectorAll('#panel, #panel *')].filter(e => e.scrollTop > 0).map(e => `${e.id || e.className}:${e.scrollTop}`);
      const hits = (e, b) => { const t = b && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!t && (t === e || e.contains(t)); };
      const bannerHits = [...document.querySelectorAll('#panel [data-act="pick-faction"]')].map(e => hits(e, r(e)));
      return { banners, rule: pl ? { top: Math.round(plr.top - top), bottom: Math.round(foot - plr.bottom), text: pl.textContent.length, cut: pl.scrollHeight > pl.clientHeight + 1 } : null, button: br ? [Math.round(br.top), Math.round(br.bottom), innerHeight] : null, scroll: (phoneScroller => phoneScroller ? phoneScroller.scrollTop : 0)(panel),
        row: bs.length ? Math.round(Math.max(...bs.map(b => b.top)) - Math.min(...bs.map(b => b.top))) : -1, inside: bs.every(b => b.left >= 0 && b.right <= innerWidth) && (!br || (br.left >= 0 && br.right <= innerWidth)),
        scrolled, bannerHits, buttonHit: !!btn && hits(btn, br), buttonH: br ? Math.round(br.height) : 0 };
    });
    check(side.banners.length === 6 && side.banners.every(h => h >= SIDE_MIN), `S4 all 6 banners show ≥ ${SIDE_MIN} px above the confirm line (${side.banners.join(', ')} px)`);
    // (fix-503d, owner Q-VTP5-1 (a), 12-06 07:06: owner Q-TP-2 (b) clamps the rule to two lines sideways and a tap shows
    //  it whole. A clamped rule passes only when a tap on it AND a keyboard's focus in the banners show it whole, and a
    //  second tap / the focus gone clamp it again — the banners' ≥ SIDE_MIN check above is read with it clamped)
    const ruleNow = () => page.evaluate(() => { const pl = document.querySelector('#panel .dg-pickline'); if (!pl) return null; const b = pl.getBoundingClientRect(); return { cut: pl.scrollHeight > pl.clientHeight + 1, top: Math.round(b.top), bottom: Math.round(b.bottom), inView: b.top >= 0 && b.bottom <= innerHeight }; });
    let full = null;
    if (side.rule?.cut) {
      const pl = page.locator('#panel .dg-pickline');
      await pl.tap(); await page.waitForTimeout(400);
      const tap = await ruleNow();
      await pl.tap(); await page.waitForTimeout(400);
      const untap = await ruleNow();
      // (a keyboard's focus: a key pressed, then the first banner focused — :focus-visible, as Tab would give it)
      await page.keyboard.press('Shift');
      const fv = await page.evaluate(() => { const b = document.querySelector('#panel [data-act="pick-faction"]'); b?.focus({ preventScroll: true }); return !!b && b.matches(':focus-visible'); });
      await page.waitForTimeout(200);
      const focus = await ruleNow();
      await page.evaluate(() => document.activeElement?.blur?.());
      await page.waitForTimeout(200);
      const back = await ruleNow();
      full = { tap, untap, fv, focus, back };
    }
    const wholeAt = x => !!x && !x.cut && x.inView;
    const shown = !!side.rule && !side.rule.cut || (!!full && wholeAt(full.tap) && !!full.untap?.cut && full.fv && wholeAt(full.focus) && !!full.back?.cut);
    check(!!side.rule && side.rule.top >= 0 && side.rule.bottom >= 0 && side.rule.text > 40 && shown, `S4 the win rule shows whole — or, clamped (Q-TP-2 (b)), a tap and a keyboard's focus in the banners show it whole (${JSON.stringify(side.rule)}${full ? ` ${JSON.stringify(full)}` : ''})`);
    check(!!side.button && side.button[0] >= 0 && side.button[1] <= side.button[2], `S4 the start button is on screen (${JSON.stringify(side.button)})`);
    // (test-gaps-25: what nit-3 promised and the lines above did not hold — 6 banners in ONE row, all inside the width, no
    //  scroll needed, and each banner and the start button take a tap at their centre; the start button keeps 44 px)
    check(side.banners.length === 6 && side.row >= 0 && side.row <= 2, `S4 the 6 banners stand in one row (tops differ by ${side.row} px)`);
    check(side.inside, 'S4 every banner and the start button are inside the screen\'s width');
    check(side.scrolled.length === 0, `S4 nothing in the sheet is scrolled (${side.scrolled.join(', ') || 'none'})`);
    check(side.bannerHits.length === 6 && side.bannerHits.every(Boolean), `S4 a tap at each banner's centre hits that banner (${side.bannerHits.map(x => x ? 'y' : 'n').join('')})`);
    check(side.buttonHit && side.buttonH >= 44, `S4 a tap at the start button's centre hits it, ${side.buttonH} px tall (≥ 44)`);
  }
  // (the sheet's own entrance — it slides up as it is first filled — is over once SETTLE_FRAMES frames in a row are alike)
  const settled = await page.evaluate(async n => {
    const S = globalThis.__steady, fr = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    for (let k = 0; k < 400; k++) { S.start(); for (let i = 0; i < n; i++) await fr(); const r = S.stop(); if (r.log.length <= 1) return k; }
    return null;
  }, SETTLE_FRAMES);
  check(settled !== null, `the picker settles after it shows (${settled ?? 'never'} restarts)`);
  // ---- S0: the first seconds after load, from the first painted frame with the picker until it has settled (the window
  //      the settle loop above restarts over, and S1 starts after): the sheet may slide in and fill, but nothing it shows
  //      goes away and comes back, no layout state returns, and no element turns back (a line shown for a frame and gone
  //      again moves everything below it down and up)
  boot ??= await page.evaluate(() => globalThis.__steady.bootStop());
  const b0 = bootProblems(boot.log);
  check(boot.frames > 0 && b0.length === 0, `S0 from load until settled (${boot.frames} frames, ${boot.log.length} state(s), ${boot.log.length ? boot.log.at(-1).t - boot.log[0].t : 0} ms): nothing came back, returned or turned back${b0.length ? `: ${b0.slice(0, 3).join(' | ')}` : ''}`);

  // ---- S1: at rest, across a turn's tick
  const rest = await page.evaluate(async ([min, cap]) => {
    const S = globalThis.__steady; S.start(true);
    const t0 = performance.now();
    for (;;) {
      await new Promise(r => setTimeout(r, 100));
      const el = performance.now() - t0, tick = S.bells.length > 1 ? S.bells[1].t : null;
      if (el >= min && tick !== null && el >= tick + 1000) break;
      if (el >= cap) break;
    }
    return S.stop();
  }, [REST_MS, 16_000]);
  const fps = rest.frames / (rest.ms / 1000);
  check(fps >= MIN_FPS, `S1 sampled every frame: ${rest.frames} frames in ${rest.ms} ms (${fps.toFixed(1)}/s, ≥ ${MIN_FPS})`);
  check(rest.bells.length > 1, `S1 a turn's tick was inside the window (turn ${rest.bells.map(b => `${b.b} at ${b.t} ms`).join(' → ')})`);
  const moves = rest.log.slice(1);
  check(moves.length === 0, `S1 at rest nothing moved, flickered or went away over ${rest.ms} ms${moves.length ? `: ${moves.length} change(s); first at ${moves[0].t} ms (frame ${moves[0].f}): ${diff(rest.log[0].st, moves[0].st)}` : ''}`);

  // ---- S3: the page's own redraw of the sheet, from inside an animation frame (as a turn's tick makes it: the land
  //      candidates' re-read, an AI's move told) — the same markup written anew (util.mjs setHtml skips an unchanged one:
  //      its memo is cleared), 3 times 300 ms apart: nothing moves, the win-rule line never goes for a frame
  const redraw = await page.evaluate(async () => {
    const S = globalThis.__steady, fs = globalThis.__wyllsDemo?.modules?.['fstate.mjs'], body = document.getElementById('panel-body');
    if (!fs?.invalidate || !body) return null;
    S.start();
    for (let k = 0; k < 3; k++) {
      await new Promise(r => requestAnimationFrame(() => { body.__html = undefined; fs.invalidate('panel'); r(); }));
      await new Promise(r => setTimeout(r, 300));
    }
    await new Promise(r => setTimeout(r, 300));
    return S.stop();
  });
  const rmoves = redraw?.log.slice(1) ?? [];
  check(!!redraw && rmoves.length === 0, `S3 the sheet redrawn from an animation frame 3 times: nothing moved or went away${!redraw ? ' (no fstate module / sheet)' : rmoves.length ? `: ${rmoves.length} change(s); first at ${rmoves[0].t} ms (frame ${rmoves[0].f}): ${diff(redraw.log[0].st, rmoves[0].st)}` : ` (${redraw.frames} frames)`}`);

  // ---- S2: a nation pressed: one step from the first state to the last
  const target = page.locator('#panel [data-act="pick-faction"]').nth(2);
  await page.evaluate(() => globalThis.__steady.start());
  if (touch) await target.tap(); else await target.click();
  await page.waitForTimeout(PRESS_MS);
  const press = await page.evaluate(() => globalThis.__steady.stop());
  const pressed = await target.getAttribute('aria-pressed');
  check(pressed === 'true', `S2 the pressed nation is chosen (aria-pressed ${pressed})`);
  const keys = press.log.map(x => JSON.stringify(x.st)), between = keys.length > 2 ? press.log.slice(1, -1) : [];
  const back = new Set(keys).size !== keys.length;
  check(keys.length <= 2 && !back, `S2 the press changed the layout in one step (${keys.length} state(s) in ${press.ms} ms)${between.length ? `; in between at ${between[0].t} ms (frame ${between[0].f}): ${diff(press.log[0].st, between[0].st)}` : ''}`);

  const s = await page.evaluate(() => [globalThis.__smokeSigns, globalThis.__smokePreflight, globalThis.__smokeOtherKeys]);
  check(s[0] === 0 && s[1] <= 1, `nothing signed but the load-time preflight (other ${s[0]}, preflight ${s[1]})`);
  check(s[2].length === 0, `no private key but the fixed sample seeds (${s[2].join(', ') || 'none'})`);
  check(problems.length === 0, `no console / page errors ${[...new Set(problems)].slice(0, 4).join(' | ')}`);
  await context.close();
  return out;
}

const browser = await chromium.launch(muted({ headless: true }));
for (const v of opt.view.split(',')) for (const l of opt.lang.split(',')) {
  const out = await run(v, l, browser).catch(e => { fails.push(`[${v} ${l}] ${e.message.split('\n')[0]}`); return [`FAIL [${v} ${l}] ${e.message.split('\n')[0]}`]; });
  for (const x of out) say(x);
}
await browser.close();
if (offsite.length) fails.push(`requests left the host: ${offsite.length}`);
say(`${offsite.length ? 'FAIL' : 'ok  '} no request left the host (${offsite.length})`);
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall pre-join steadiness checks passed');
process.exit(fails.length ? 1 : 0);
