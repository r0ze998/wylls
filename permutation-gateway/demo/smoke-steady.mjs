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
//   S0  (test-gaps-23) the first seconds after load: from the first painted frame with the picker until it has settled —
//       the window the settle wait restarts over and S1 starts after. The sheet slides in and is filled (its own top and
//       height are not judged; places inside it are read from its corner), but nothing it shows goes away and comes back, no
//       layout state returns, and no element moves one way and back by more than 2 px (a line shown for a frame and gone
//       again: everything below it goes down and up). A line that arrives late and stays (320x568: the win-rule line one
//       frame after the nations) is one move, not judged here.
//   S1  at rest, at least REST_MS and until a turn's tick has passed (+1 s): every sample equals the first, to the pixel
//       (an element gone or come back counts); at least MIN_FPS frames a second were sampled
//   S3  the sheet redrawn by the page from inside an animation frame (the same markup, 3 times): nothing moves, the
//       win-rule line never goes for a frame (goalhud.mjs puts it back before the paint)
//   S2  a nation pressed: the layout goes from the first state to the last one in one step — no state in between, no
//       change after it (a line shown for a frame and gone again fails), sampled PRESS_MS after the press
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { bootProblems } from './steady-judge.mjs';

export const REST_MS = 4000, PRESS_MS = 3000, MIN_FPS = 20, SETTLE_FRAMES = 20;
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
  const state = () => {
    const o = {};
    for (const s of SEL) { const all = [...document.querySelectorAll(s)]; o[s] = all.length ? all.map(e => `${e.className?.baseVal ?? e.className ?? e.tagName}@${box(e)}`).join(' ') : 'none'; }
    return o;
  };
  const S = globalThis.__steady = { on: false, frames: 0, t0: 0, log: [], bells: [], boot: { on: true, frames: 0, log: [] } };
  const mc = new MessageChannel();
  let last = null, bootLast = null;
  mc.port1.onmessage = () => {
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
  S.start = () => { S.on = true; S.frames = 0; S.t0 = performance.now(); S.log = []; S.bells = []; last = null; };
  S.bootStop = () => { S.boot.on = false; return S.boot; };
  S.stop = () => { S.on = false; return { frames: S.frames, ms: Math.round(performance.now() - S.t0), log: S.log, bells: S.bells }; };
};
// what changed between two states, in a line
const diff = (a, b) => Object.keys({ ...a, ...b }).filter(k => a[k] !== b[k]).map(k => `${k}: ${String(a[k]).slice(0, 160)} → ${String(b[k]).slice(0, 160)}`).join('; ');

async function run(view, lang, browser) {
  const [width, height] = view.split('x').map(Number), touch = width < 1000, TAG = `${view} ${lang}`, out = [];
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
  const boot = await page.evaluate(() => globalThis.__steady.bootStop());
  const b0 = bootProblems(boot.log);
  check(boot.frames > 0 && b0.length === 0, `S0 from load until settled (${boot.frames} frames, ${boot.log.length} state(s), ${boot.log.length ? boot.log.at(-1).t - boot.log[0].t : 0} ms): nothing came back, returned or turned back${b0.length ? `: ${b0.slice(0, 3).join(' | ')}` : ''}`);

  // ---- S1: at rest, across a turn's tick
  const rest = await page.evaluate(async ([min, cap]) => {
    const S = globalThis.__steady; S.start();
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

const browser = await chromium.launch({ headless: true });
for (const v of opt.view.split(',')) for (const l of opt.lang.split(',')) {
  const out = await run(v, l, browser).catch(e => { fails.push(`[${v} ${l}] ${e.message.split('\n')[0]}`); return [`FAIL [${v} ${l}] ${e.message.split('\n')[0]}`]; });
  for (const x of out) say(x);
}
await browser.close();
if (offsite.length) fails.push(`requests left the host: ${offsite.length}`);
say(`${offsite.length ? 'FAIL' : 'ok  '} no request left the host (${offsite.length})`);
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall pre-join steadiness checks passed');
process.exit(fails.length ? 1 : 0);
