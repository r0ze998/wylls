#!/usr/bin/env node
// The five WIN PATHS' victory moments in the browser (victory-moments, spec canvas ch.2 「勝利の瞬間」, Week 4 item 1): REAL war
// matches (`?war=1&war-seed=N`, an idle player of nation P, the world's clock moved on a turn at a time — the matches
// goal-playtest --war measured, evidence solo-war-p4/living-idle-40.txt) are played to their result, and what the player sees
// at the instant of victory is taken: stills at the result, +1.2 s, +2.6 s and once the result screen stands.
// MUTED twice over (the browser's --mute-audio; the game's sound, music and bell off before the page loads).
//
//   node victory-moments-check.mjs --shots DIR [--paths territory,economy,…] [--lang en,ja] [--view desktop,phone]
//                                  [--port 41830] [--check] [--reduced] [--reload] [--skip-key]
//   --check   also asserts the moment (src/victorymoment.mjs): the overlay names the path and the winner's nation, it ends
//             in the result screen, the result screen is the same as without it (its parts are there), no page error.
//   --reduced the page with prefers-reduced-motion: the moment is ONE still end frame (no animation).
//   --reload  reloads the page at the result: the moment is not played again (the save's `vm` section), the result stands.
//   --skip-key presses a key during the moment: it ends at once and the result screen stands.
//   --tap-guard (vm-veil-skip, Q-V751-2 a) taps (phone) / clicks (desktop) the middle of the overlay ~0.1 s after it appears
//             — and, on desktop, presses Space at ~0.2 s — : ignored, the moment stays; a tap at ~0.5 s ends it and the
//             result screen stands. The overlay's age at each press is read in the page (pointerdown / keydown, capture),
//             by the event's timeStamp — what the moment judges by — and at its handler.
//   --par N   matches at a time (default 3; --tap-guard wants 1: a busy page lands the early press late)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '41830' }, prefix: { type: 'string', default: '/wylls/' },
  shots: { type: 'string', default: '' }, paths: { type: 'string', default: 'territory,science,economy,exploration,diplomacy' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: 'desktop,phone' },
  check: { type: 'boolean', default: false }, reduced: { type: 'boolean', default: false }, reload: { type: 'boolean', default: false }, 'skip-key': { type: 'boolean', default: false }, 'tap-guard': { type: 'boolean', default: false }, par: { type: 'string', default: '3' },
  film: { type: 'boolean', default: false }, preview: { type: 'string', default: '' }, sessions: { type: 'string', default: '' }, tag: { type: 'string', default: '' },
} });
if (!opt.shots) throw new Error('--shots DIR');
mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
/** path → [worldSeed, playerNation]: idle-player matches where that path is won by an AI rival (living-idle-40.txt). */
const SESSIONS = { territory: [1, 3], economy: [1, 0], diplomacy: [1, 2], science: [2, 3], exploration: [2, 1], ranking: [1, 0] };
// (judge-lines-d, owner Q-JL-9 a) `ranking`: a match that ends on TIME (no path complete at the last turn) — the time-up
// ranking's moment; --check wants the overlay's path 'ranking' and the first place's nation (the player's own when shared)
if (opt.sessions) for (const s of opt.sessions.split(',')) { const [p, w, n] = s.split(':'); SESSIONS[p] = [Number(w), Number(n)]; }
const VIEWS = { desktop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } };
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch {} };
// (--tap-guard, before the page's own scripts) when the overlay is first in, and every press's age against it
const TAP_LOG = () => {
  globalThis.__vmAt = null; globalThis.__vmTaps = [];
  let seen; globalThis.__vmIn = new Promise(r => { seen = r; });
  new MutationObserver(() => { if (globalThis.__vmAt === null && document.getElementById('victory-moment')) { globalThis.__vmAt = performance.now(); seen(true); } })
    .observe(document, { childList: true, subtree: true });
  const log = k => e => { if (globalThis.__vmAt !== null && !e.repeat) globalThis.__vmTaps.push([k === 'keydown' ? `key:${e.key}` : `${k}:${e.pointerType ?? ''}`, Math.round(e.timeStamp - globalThis.__vmAt), Math.round(performance.now() - globalThis.__vmAt), !!document.getElementById('victory-moment')]); };
  for (const k of ['pointerdown', 'click', 'keydown']) addEventListener(k, log(k), true);
};
const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const problems = [], rows = [];
const fail = m => { problems.push(m); say(`  FAIL ${m}`); };

async function one(path, lang, view) {
  const [seed, player] = SESSIONS[path];
  const tag = `${path}-${lang}-${view}${opt.reduced ? '-reduced' : ''}${opt.tag ? `-${opt.tag}` : ''}`;
  const ctx = await browser.newContext({ ...VIEWS[view], locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: opt.reduced ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(MUTE_GAME);
  if (opt['tap-guard']) await ctx.addInitScript(TAP_LOG);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(`${srv.url}?war=1&war-seed=${seed}&lang=${lang}${opt.film ? '&film=1' : ''}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(player).click();
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'visible', timeout: 30_000 });
  await go.click();
  for (let i = 0; i < 160; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me).catch(() => null)) break; }
  let res = null;
  for (let turn = 0; turn < 95 && !res; turn++) {
    await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
    for (let i = 0; i < 8; i++) {
      await sleep(90);
      res = await page.evaluate(async () => { const g = (await globalThis.__wyllsDemo.world()).goal(); return g.result ? { result: g.result, T: g.result.bell - g.posted, player: g.player } : null; });
      if (res) break;
    }
  }
  if (!res) { fail(`${tag}: no result after 95 turns`); await ctx.close(); return; }
  const r = res.result, paths = (r.paths ?? []).map(p => `${p.path}:${(p.nations ?? []).map(n => NAMES[n]).join('+')}`).join(' ');
  say(`[${tag}] w${seed} as ${NAMES[player]} → ${r.state} ${r.timeout ? 'timeout' : paths} at T${res.T}`);
  const t0 = Date.now(), shots = [];
  let row_tap = null;
  // (a timeline sampled every 100 ms in the page: the result box made, hidden under the moment, the overlay, the screen up)
  await page.evaluate(() => {
    const T0 = performance.now(), log = globalThis.__vmLog = [];
    let last = '';
    const id = setInterval(() => {
      const b = document.getElementById('demo-result'), o = document.getElementById('victory-moment');
      const s = `${b ? (b.classList.contains('dw-vm') ? 'box-hidden' : 'box-up') : 'no-box'}|${o ? `vm:${o.dataset.vmPath}:${o.dataset.vmPhase}:n${o.dataset.vmNation}:s${o.dataset.vmStill}${o.classList.contains('vm-out') ? ':out' : ''}` : 'no-vm'}`;
      if (s !== last) { log.push([Math.round(performance.now() - T0), s]); last = s; }
      if (performance.now() - T0 > 15000) clearInterval(id);
    }, 50);
  });
  const snap = async name => { const f = `${tag}-${name}.png`; await page.screenshot({ path: `${opt.shots}/${f}` }); shots.push(f); };
  const vmState = () => page.evaluate(() => { const o = document.getElementById('victory-moment'); return o ? { path: o.dataset.vmPath, nation: o.dataset.vmNation, mine: o.dataset.vmMine, still: o.dataset.vmStill, phase: o.dataset.vmPhase } : null; });
  const resultUp = () => page.evaluate(() => { const b = document.getElementById('demo-result'); return !!b && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden' && Number(getComputedStyle(b).opacity) > 0.5 && !document.getElementById('victory-moment'); });
  await snap('0-instant');
  let vm0 = await vmState();
  if (opt['skip-key']) { await sleep(500); await page.keyboard.press('Space'); await sleep(250); }
  else if (opt['tap-guard']) {
    // (the overlay's age is the page's own clock — TAP_LOG; wait for it in the page and press at once, no round trips: a
    // page busy simulating the war answers an evaluate in 100+ ms. Economy's moment comes seconds after the result.)
    // (an in-page promise the observer resolves: waitForSelector polls on animation frames, late on a busy desktop page)
    const ok = await page.evaluate(() => Promise.race([globalThis.__vmIn, new Promise(r => setTimeout(() => r(false), 15_000))])).catch(() => false);
    const { width: W, height: H } = page.viewportSize(), press = () => (view === 'phone' ? page.touchscreen.tap(W / 2, H / 2) : page.mouse.click(W / 2, H / 2));
    if (!ok) fail(`${tag}: no overlay to tap`);
    else {
      const tp = Date.now();
      await press();
      if (view !== 'phone') await page.keyboard.press('Space');
      await sleep(120);
      const [kept, nEarly] = await page.evaluate(() => [!!document.getElementById('victory-moment'), globalThis.__vmTaps.length]);
      await snap('1-early-press');
      await sleep(Math.max(0, 500 - (Date.now() - tp))); await press();
      await sleep(250);
      const taps = await page.evaluate(() => globalThis.__vmTaps);
      const gone = await page.evaluate(() => !document.getElementById('victory-moment'));
      const early = taps.slice(0, nEarly), late = taps.slice(nEarly);
      row_tap = { taps, keptAfterEarly: kept, goneAfterLate: gone };
      say(`  presses (kind, ms after the overlay at the event's timeStamp / at its handler, overlay there) ${JSON.stringify(taps)}; kept after early ${kept}; gone after late ${gone}`);
      // (only conclusive when the early presses really landed in the first 0.3 s: say so instead of passing)
      if (!early.length || early.some(x => x[1] >= 300)) fail(`${tag}: INCONCLUSIVE — the early presses did not all land in the first 0.3 s (${JSON.stringify(taps)})`);
      else if (!kept || early.some(x => !x[3])) fail(`${tag}: a press in the first 0.3 s skipped the moment (${JSON.stringify(taps)})`);
      if (!late.length) fail(`${tag}: no late press logged`);
      else if (!gone || late[0][1] < 300) fail(`${tag}: a press at ${late[0][1]} ms did not skip (${JSON.stringify(taps)})`);
    }
  }
  else {
    // (stills at the overlay's +1.2 s and +2.6 s — economy's moment comes 5–7 s after the result; none: from the result)
    const ok = await page.waitForSelector('#victory-moment', { state: 'attached', timeout: 9_000 }).then(() => true, () => false);
    const t1 = ok ? Date.now() : t0;
    await sleep(Math.max(0, 1200 - (Date.now() - t1))); vm0 = vm0 ?? await vmState(); await snap('1-1200ms'); await sleep(Math.max(0, 2600 - (Date.now() - t1))); await snap('2-2600ms');
  }
  let up = false;
  // (vm-veil-skip) up to ~16 s more: economy's moment starts 5–7 s after the result, and a loaded machine answers slowly
  for (let i = 0; i < 160 && !up; i++) { up = await resultUp(); if (!up) await sleep(100); }
  const upAt = Date.now() - t0;
  await sleep(300);
  await snap('3-result');
  const vmAfter = await vmState();
  const parts = await page.evaluate(() => [...document.querySelectorAll('#demo-result [data-dw-part]')].map(e => e.dataset.dwPart));
  const potWords = opt.film ? await page.evaluate(() => /USDC|\$|ドル/.test(document.getElementById('demo-result')?.innerText ?? '')) : null;
  const timeline = await page.evaluate(() => globalThis.__vmLog ?? []);
  // (economy: the moment starts after economyfx's own completion hold, seconds later — read it from the timeline)
  if (!vm0) { const m = timeline.map(x => /vm:(\w+):(\d+):n(\d+):s(\d)/.exec(x[1])).find(Boolean); if (m) vm0 = { path: m[1], phase: m[2], nation: m[3], still: m[4], from: 'timeline' }; }
  const row = { tap: row_tap, timeline, tag, seed, player: NAMES[player], state: r.state, paths, T: res.T, moment: vm0, resultAfterMs: upAt, momentGone: !vmAfter, parts, shots };
  if (opt.check) {
    const firsts = (r.ranks ?? []).filter(x => x.rank === 1).map(x => x.nation).sort((a, b) => (b === res.player) - (a === res.player) || a - b);
    const want = r.timeout ? (firsts.length ? { path: 'ranking', nations: firsts } : null) : (r.paths ?? [])[0];
    if (path === 'ranking' && !r.timeout) fail(`${tag}: the ranking session did not end on time (${paths})`);
    if ((!r.timeout || want) && !vm0) fail(`${tag}: no moment at the result`);
    if (vm0 && want && vm0.path !== want.path) fail(`${tag}: moment path ${vm0.path} ≠ ${want.path}`);
    if (vm0 && want && Number(vm0.nation) !== want.nations[0]) fail(`${tag}: moment nation ${vm0.nation} ≠ ${want.nations[0]}`);
    if (opt.reduced && vm0 && vm0.still !== '1') fail(`${tag}: reduced motion but the moment animates`);
    if (!up) fail(`${tag}: the result screen never stood`);
    if (vmAfter) fail(`${tag}: the moment still stands over the result`);
    if (opt['skip-key'] && upAt > (r.paths?.[0]?.path === 'economy' ? 9000 : 1500)) fail(`${tag}: a key did not skip (result after ${upAt} ms)`);
    for (const p of ['reveal', 'standing', 'timeline', 'lapse']) if (!parts.includes(p)) fail(`${tag}: result part ${p} missing`);
    if (potWords) fail(`${tag}: ?film=1 shows a currency word on the result`);
  }
  if (opt.reload) {
    await page.reload();
    let back = false, vmr = null;
    for (let i = 0; i < 200 && !back; i++) { await sleep(150); vmr = vmr ?? await vmState(); back = await resultUp(); }
    await sleep(800);
    vmr = vmr ?? await vmState();
    await snap('4-reload');
    row.reload = { result: back, moment: vmr };
    if (!back) fail(`${tag}: no result screen after a reload`);
    if (vmr) fail(`${tag}: the moment played again after a reload`);
  }
  if (errs.length) fail(`${tag}: page errors: ${errs.slice(0, 3).join(' | ')}`);
  rows.push(row);
  say(`  moment ${vm0 ? JSON.stringify(vm0) : 'none'}; result screen after ${upAt} ms; parts ${parts.join(',')}; timeline ${timeline.map(([t, s]) => `${t}:${s}`).join(' ')}`);
  await ctx.close();
}

/** --preview N: the page joined as nation N (war-seed 1), each path's moment played for the PLAYER's own nation through
 *  __wyllsWarResult.previewMoment (no result: what a player win looks like; a scripted player win in the browser is not cheap). */
async function preview(path, lang, view) {
  const me = Number(opt.preview), tag = `preview-${path}-${lang}-${view}-n${me}`;
  const ctx = await browser.newContext({ ...VIEWS[view], locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(MUTE_GAME);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(`${srv.url}?war=1&war-seed=1&lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(me).click();
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'visible', timeout: 30_000 }); await go.click();
  for (let i = 0; i < 160; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me && !!globalThis.__wyllsWarResult).catch(() => null)) break; }
  await sleep(1500);
  const plan = await page.evaluate(([p, n]) => globalThis.__wyllsWarResult.previewMoment(p, [n]), [path, me]);
  if (!plan?.mine) fail(`${tag}: the preview is not the player's`);
  await sleep(1200); await page.screenshot({ path: `${opt.shots}/${tag}-1-1200ms.png` });
  await sleep(1700); await page.screenshot({ path: `${opt.shots}/${tag}-2-2900ms.png` });
  await sleep(1500);
  if (await page.evaluate(() => !!document.getElementById('victory-moment'))) fail(`${tag}: the preview did not end`);
  if (errs.length) fail(`${tag}: page errors: ${errs.slice(0, 3).join(' | ')}`);
  say(`[${tag}] ok`); rows.push({ tag, plan });
  await ctx.close();
}
const jobs = [];
for (const path of opt.paths.split(',')) for (const lang of opt.lang.split(',')) for (const view of opt.view.split(',')) jobs.push([path, lang, view]);
// (three at a time: each match is ~70 turns of the page's own world)
const queue = [...jobs];
await Promise.all(Array.from({ length: Math.max(1, Number(opt.par) || 3) }, (_, k) => k).map(async () => { while (queue.length) { const j = queue.shift(); try { await (opt.preview ? preview : one)(...j); } catch (e) { fail(`${j.join('-')}: ${e.message}`); } } }));
await browser.close();
await srv.close?.();
writeFileSync(`${opt.shots}/runs${opt.tag ? `-${opt.tag}` : ''}${opt.reduced ? '-reduced' : ''}.json`, JSON.stringify(rows, null, 1));
say(problems.length ? `${problems.length} problem(s)` : `ok: ${rows.length} run(s), no problem`);
process.exit(problems.length ? 1 : 0);
