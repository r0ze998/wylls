#!/usr/bin/env node
// The demo's background music (item ㉓) in a clean headless Chromium, on the REAL Pages host name by default: dist/ is
// routed in the browser at https://r0ze998.github.io/wylls/ (as smoke.mjs --origin does: no socket, every other request
// refused and counted).
//
//   node smoke-bgm.mjs [--dir dist] [--lang en|ja] [--mobile] [--pre-join] [--shots DIR] [--json FILE]
//
// Checks (both modes): the cold load fetches no music (no MANIFEST.json, no .mp3) and its bytes are counted; the first
// gesture fetches the manifest and ONE bed (title_menu, the nation picker's) and it plays at the manifest's gain;
// Settings has "Music" on / off next to "Sound"; off stops it and is remembered over a reload (nothing fetched after a
// gesture then), the UI sound's switch untouched; a swapped take (another file under title_menu.mp3 + its manifest row)
// is asked for by the same name and played at the new row's gain.
// Without --pre-join (signs with the page's in-browser test Dev Wallet: local / key-tests only, like smoke.mjs): join,
// map_peace; the player holding the unexplored marker → exploration, chosen at the last council → diplomacy (items-21-24);
// the viewer's clash → war, crossfaded in ~2 s (levels sampled); a clash on a flag castle's tile →
// castle_siege; a result → victory once, then the bed again; the title scene → title.
// (The clashes and the result are put into the page's own signals — FS.ownClashes, the world's goal record — so the
//  check does not wait 15 minutes of play; the verifier plays it for real. Each clash carries the bell the page really
//  lists it with: two turns before the turn it is listed at (verify-bgm B1: a current-turn bell hid that the tracker
//  dropped every real clash). The result comes with no gesture, under the per-element gesture rule this browser runs
//  with: the stinger must really sound — element playing, its time moving, no NotAllowedError (verify-bgm B2).)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, mobile: { type: 'boolean', default: false }, 'pre-join': { type: 'boolean', default: false }, shots: { type: 'string' }, json: { type: 'string' },
} });
const JA = opt.lang === 'ja';
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const TAG = `${opt.lang}${opt.mobile ? '-mobile' : ''}${opt['pre-join'] ? '-prejoin' : ''}`;
const out = { tag: TAG };

const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [], reqs = [];
let swap = null;   // {manifest, file: Buffer} served for bgm/MANIFEST.json and bgm/title_menu.mp3 when set
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  if (swap && rel === 'frontier/bgm/MANIFEST.json') { reqs.push({ rel, n: swap.manifest.length, at: Date.now() }); return r.fulfill({ status: 200, contentType: 'application/json', body: swap.manifest }); }
  if (swap && rel === 'frontier/bgm/title_menu.mp3') { reqs.push({ rel, n: swap.file.length, at: Date.now() }); return r.fulfill({ status: 200, contentType: 'audio/mpeg', body: swap.file }); }
  const full = rel === null ? null : await file(rel);
  if (full) { const body = await readFile(full); reqs.push({ rel, n: body.length, at: Date.now() }); return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body }); }
  const nf = await file('404.html');
  return r.fulfill({ status: 404, contentType: nf ? TYPES['.html'] : 'text/plain', body: nf ? await readFile(nf) : 'not found' });
};
const music = () => reqs.filter(x => x.rel.startsWith('frontier/bgm/'));

// Chromium's own autoplay rule (a gesture is required), as a player's browser has it
const browser = await chromium.launch(muted({ headless: true, args: ['--autoplay-policy=user-gesture-required'] }));
const view = opt.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } };
const context = await browser.newContext({ ...view, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
await context.route('**/*', route);
await context.addInitScript(() => { globalThis.__smokeSigns = 0; const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return; const sign = S.sign; S.sign = function (...a) { globalThis.__smokeSigns++; return sign.apply(this, a); }; });
const problems = [];
let page = await context.newPage();
const watch = p => {
  p.on('pageerror', e => problems.push(`page error: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
};
watch(page);
const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/bgm-${TAG}-${name}.png` }); };
const M = () => page.evaluate(() => { const m = globalThis.__fxMusic; if (!m) return null; const e = m.element; return { on: m.on, ready: m.ready, state: m.state, bed: m.bed, sting: m.sting, level: m.level, voices: m.voices, elements: m.elements, el: e ? { src: e.src.replace(/^.*\/bgm\//, ''), paused: e.paused, t: e.currentTime, loop: e.loop, preload: e.preload } : null, errors: m.log.errors.slice() }; });
const waitState = async (want, ms = 8000) => { const t0 = Date.now(); let m = null; while (Date.now() - t0 < ms) { m = await M(); if (m?.state === want) return m; await sleep(150); } return m; };
/** A gesture on the page that changes nothing in the game: a click on the page's top bar background. */
const gesture = async () => { await page.mouse.click(view.viewport.width / 2, 6); };
const openSettings = async () => {
  const tab = page.locator('#tabs [data-tab="more"]').first();
  if (await tab.isVisible().catch(() => false)) await tab.click();
  else await page.evaluate(() => { const S = globalThis.__wyllsDemo.modules['fstate.mjs']; S.FS.tab = 'more'; S.invalidate('panel', 'tabs'); });
  return page.locator('[data-act="fx-music"]').first().waitFor({ state: 'visible', timeout: 10_000 }).then(() => true, () => false);
};

// ------------------------------------------------------------------ cold load: no music fetched
say(`demo music smoke (${TAG}): ${o}${pre}frontier/index.html`);
await page.goto(`${o}${pre}frontier/index.html`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
await sleep(5000);
const cold = reqs.reduce((a, x) => a + x.n, 0);
out.coldBytes = cold; out.coldRequests = reqs.length;
check(music().length === 0, `cold load: ${reqs.length} requests, ${(cold / 1048576).toFixed(2)} MiB, none of them music (${music().map(x => x.rel).join(' ') || 'none'})`);
let m = await M();
check(!!m && m.on && !m.ready && m.state === null && m.bed === 'title_menu', `before the first gesture: silent, wanting title_menu (${JSON.stringify(m)})`);
await shot('01-picker');

// ------------------------------------------------------------------ the first gesture: the manifest and one bed
await gesture();
m = await waitState('title_menu');
await sleep(2500);
m = await M();
const manifest = JSON.parse(await readFile(join(root, 'frontier/bgm/MANIFEST.json'), 'utf8'));
const gainOf = (row, band) => Math.min(1, 10 ** ((band - row.I_lufs_enc) / 20));
const tm = manifest.tracks.find(t => t.state === 'title_menu');
check(m?.state === 'title_menu' && m.el?.src === 'title_menu.mp3' && m.el.loop && m.el.preload === 'none', `after the gesture: title_menu.mp3 (${JSON.stringify(m?.el)})`);
check(m?.el && !m.el.paused && m.el.t > 0.5, `it plays (currentTime ${m?.el?.t?.toFixed?.(2)} s; errors ${JSON.stringify(m?.errors)})`);
check(Math.abs((m?.level ?? 0) - gainOf(tm, -35)) < 1e-6, `at the manifest's gain: ${m?.level?.toFixed?.(4)} = -35 LUFS − (${tm.I_lufs_enc})`);
check(JSON.stringify(music().map(x => x.rel)) === JSON.stringify(['frontier/bgm/MANIFEST.json', 'frontier/bgm/title_menu.mp3']), `the gesture fetched the manifest and one bed only: ${music().map(x => `${x.rel} ${x.n}`).join(', ')}`);
out.firstGestureBytes = music().reduce((a, x) => a + x.n, 0);

// ------------------------------------------------------------------ Settings: Music next to Sound; off, remembered
check(await openSettings(), 'Settings shows the Music switch');
const rows = await page.evaluate(() => [...document.querySelectorAll('.choice-row')].map(r => ({ k: r.querySelector('.choice-k')?.textContent ?? '', acts: [...r.querySelectorAll('[data-act]')].map(b => `${b.dataset.act}:${b.dataset.v}:${b.getAttribute('aria-pressed')}`) })));
const iS = rows.findIndex(r => r.acts.some(a => a.startsWith('fx-sound'))), iM = rows.findIndex(r => r.acts.some(a => a.startsWith('fx-music')));
check(iS >= 0 && iM === iS + 1, `"${rows[iM]?.k}" follows "${rows[iS]?.k}" (${JSON.stringify(rows.slice(iS, iM + 1))})`);
check(rows[iM]?.k === (JA ? '音楽' : 'Music') && rows[iS]?.k === (JA ? '音' : 'Sound'), `labels: ${rows[iS]?.k} / ${rows[iM]?.k}`);
await shot('02-settings-on');
await page.locator('[data-act="fx-music"][data-v="off"]').first().click();
await sleep(800);
m = await M();
const ls = await page.evaluate(() => ({ bgm: localStorage.getItem('wylls-bgm:v1'), ffx: localStorage.getItem('ps-ffx:v1') }));
check(m?.on === false && m.state === null && m.voices === 0, `Music off: silent, no element left (${JSON.stringify(m)})`);
check(ls.bgm === '{"v":1,"on":false}' && ls.ffx === null, `remembered as wylls-bgm:v1, the UI sound untouched (${JSON.stringify(ls)})`);
check(await page.locator('[data-act="fx-sound"][data-v="on"][aria-pressed="true"]').count() === 1 && await page.locator('[data-act="fx-music"][data-v="off"][aria-pressed="true"]').count() === 1, 'the rows show Sound on, Music off');
await shot('03-settings-off');
const before = music().length;
await page.reload();
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
await gesture(); await sleep(2500);
m = await M();
check(m?.on === false && m.state === null && music().length === before, `after a reload Music is still off and a gesture fetches nothing (${music().length - before} music requests)`);
check(await openSettings() && await page.locator('[data-act="fx-music"][data-v="off"][aria-pressed="true"]').count() === 1, 'the reloaded Settings say Music off');
await page.locator('[data-act="fx-music"][data-v="on"]').first().click();
m = await waitState('title_menu');
check(m?.state === 'title_menu' && m.on, `Music on again: title_menu (${m?.state})`);

// ------------------------------------------------------------------ swap a take: same state name, new file + row
{
  const war = await readFile(join(root, 'frontier/bgm/war.mp3'));
  const mf = structuredClone(manifest), row = mf.tracks.find(t => t.state === 'title_menu');
  Object.assign(row, { take: 'swap-test.mp3', enc_bytes: war.length, I_lufs_enc: -21.0 });
  swap = { manifest: Buffer.from(JSON.stringify(mf)), file: war };
  const ctx2 = await browser.newContext({ ...view, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx2.route('**/*', route);
  const p2 = await ctx2.newPage(); watch(p2);
  const mark = reqs.length;
  await p2.goto(`${o}${pre}frontier/index.html`);
  await p2.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  await p2.mouse.click(view.viewport.width / 2, 6);
  let s2 = null;
  for (let i = 0; i < 40; i++) { await sleep(200); s2 = await p2.evaluate(() => ({ state: __fxMusic.state, level: __fxMusic.level, src: __fxMusic.element?.src ?? '', t: __fxMusic.element?.currentTime ?? 0 })); if (s2.state === 'title_menu' && s2.level >= gainOf(row, -35) - 1e-6 && s2.t > 0.3) break; }
  const got = reqs.slice(mark).filter(x => x.rel === 'frontier/bgm/title_menu.mp3');
  // (Q-CWT-1, owner 2026-12-04 09:02: at least one request, every one of them the NEW file — the point of the check is
  //  that no old take is served. In 3 of 95 CI runs the browser asked twice, both times the new file ("979014,979014
  //  bytes"), on the slower runner; a media element may re-request its source. A request that got any other size fails.)
  check(got.length >= 1 && got.every(x => x.n === war.length) && /\/bgm\/title_menu\.mp3$/.test(s2.src), `swapped take: the page asked for title_menu.mp3 and got the new file every time (${got.map(x => x.n).join(',')} bytes)`);
  check(Math.abs(s2.level - gainOf(row, -35)) < 1e-6 && s2.t > 0.3, `…and plays it at the new row's gain ${s2.level.toFixed(4)} (I ${row.I_lufs_enc})`);
  swap = null;
  await ctx2.close();
}

if (!opt['pre-join']) {
  // ------------------------------------------------------------------ in the world: peace → war → siege → result → title
  // (a reload: Music stays on; Settings put away, the nation picker again)
  await page.reload();
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  await gesture();
  m = await waitState('title_menu');
  check(m?.state === 'title_menu' && m.on, `a reload with Music on: title_menu after the gesture (${m?.state})`);
  await page.locator('[data-act="pick-faction"]').nth(1).click();
  const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
  await go.waitFor({ state: 'visible', timeout: 30_000 });
  await go.click();
  m = await waitState('map_peace', 30_000);
  check(m?.state === 'map_peace', `joined: map_peace (${m?.state})`);
  await sleep(2500);
  await shot('04-peace');
  const fs = (expr, arg) => page.evaluate(expr, arg);
  // (items-21-24) the path beds of the marker and the council, from the world's goal record: the player's nation holds
  // the unexplored marker → exploration; the council chose it at its last session → diplomacy; then the record as it was
  const pathBed = async (want, kind) => {
    await fs(async k => { const live = await globalThis.__wyllsDemo.world(); live.__g0 ??= live.goal.bind(live); const g0 = live.__g0;
      live.goal = () => { const g = g0(), me = g.player, posted = g.posted ?? g.turn;
        if (k === 'exploration') return { ...g, posted, exploration: { ...(g.exploration ?? {}), marker: g.exploration?.marker ?? { p: 0, q: 0, tile: 0, hex: { q: 0, r: 0 } }, holder: me, held: 1 } };
        return { ...g, posted, exploration: g.exploration ? { ...g.exploration, holder: null } : g.exploration, diplomacy: { ...(g.diplomacy ?? {}), streak: { nation: me, count: 1 } } }; }; }, kind);
    const r = await waitState(want);
    check(r?.state === want && r.el?.src === `${want}.mp3`, `${kind}: ${want} (${r?.state} ${r?.el?.src ?? ''})`);
  };
  await pathBed('exploration', 'exploration');
  await shot('04a-exploration');
  await pathBed('diplomacy', 'diplomacy');
  await fs(async () => { const live = await globalThis.__wyllsDemo.world(); if (live.__g0) { live.goal = live.__g0; delete live.__g0; } });
  m = await waitState('map_peace');
  check(m?.state === 'map_peace', `the record as it was: map_peace again (${m?.state})`);
  const at = await fs(async () => { const S = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; const g = (await globalThis.__wyllsDemo.world()).goal(); const h = S.holdings?.[0]; return { home: h ? { p: h.p, q: h.q } : null, turn: g.turn, castle: g.castles[0] }; });
  // a clash the viewer fought in, as the page lists it (hud/feed.mjs ownClashesFrom): ~2 turns after its bell
  const LAG = 2;
  await fs(a => { const S = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; S.ownClashes = [{ p: a.home.p, q: a.home.q, tile: 0, bell: a.turn - a.lag }, ...(S.ownClashes ?? [])]; }, { ...at, lag: LAG });
  const t0 = Date.now(), levels = [];
  for (let i = 0; i < 16; i++) { const x = await M(); levels.push({ ms: Date.now() - t0, state: x.state, level: +x.level.toFixed(4), voices: x.voices }); await sleep(200); }
  out.crossfade = levels;
  const warRow = manifest.tracks.find(t => t.state === 'war'), warGain = gainOf(warRow, -29);
  const firstWar = levels.find(x => x.state === 'war'), full = levels.find(x => x.state === 'war' && Math.abs(x.level - warGain) < 1e-3), two = levels.filter(x => x.state === 'war' && x.voices === 2);
  check(!!firstWar && firstWar.ms < 1200, `a clash of the viewer's: war within ${firstWar?.ms} ms`);
  check(!!full && full.ms - firstWar.ms >= 1500 && full.ms - firstWar.ms <= 2900, `crossfade ≈ 2 s: war at its gain ${warGain.toFixed(4)} ${full ? full.ms - firstWar.ms : '?'} ms after it began, both beds sounding meanwhile (${two.length} samples)`);
  await shot('05-war');
  await fs(a => { const S = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; S.ownClashes = [{ p: a.castle.p, q: a.castle.q, tile: a.castle.tile, bell: a.turn - a.lag + 1 }, ...S.ownClashes]; }, { ...at, lag: LAG });
  m = await waitState('castle_siege');
  check(m?.state === 'castle_siege', `a clash on a flag castle's tile: castle_siege (${m?.state})`);
  await sleep(2200);
  await shot('06-siege');
  // the goal's result, as the world's goal record carries it
  await fs(async () => { const live = await globalThis.__wyllsDemo.world(); const g0 = live.goal.bind(live); live.goal = () => { const g = g0(); return { ...g, posted: g.posted ?? g.turn, result: { state: 'won', bell: g.turn, nations: [g.player] } }; }; });
  m = await waitState('victory');
  check(m?.state === 'victory' && m.el?.loop === false, `the result: victory, once (${JSON.stringify(m?.el)})`);
  await sleep(1500);
  m = await M();
  check(m?.state === 'victory' && m.el?.paused === false && m.el.t > 0.5 && !m.errors.some(e => /NotAllowed/.test(e)) && m.elements === 2,
    `…and it sounds with no gesture (per-element rule): playing at ${m?.el?.t?.toFixed(2)} s on a pooled element (${m?.elements}), errors ${JSON.stringify(m?.errors)}`);
  await shot('07-victory');
  await fs(() => globalThis.__fxMusic.element.dispatchEvent(new Event('ended')));
  m = await waitState('castle_siege', 3000);
  const back = m?.state;
  check(['castle_siege', 'war', 'map_peace'].includes(back), `after the stinger: back to the bed (${back})`);
  await sleep(1500);
  m = await M();
  check(m?.state !== 'victory', `the same result does not play again (${m?.state})`);
  // the title scene (Settings → See the title)
  await fs(() => { const b = document.querySelector('#demo-result [data-dr="look"]'); b?.click(); });
  await openSettings();
  await page.locator('[data-act="intro-open"]').first().click().catch(() => {});
  m = await waitState('title');
  check(m?.state === 'title', `the title scene: title (${m?.state})`);
  await sleep(2200);
  await shot('08-title');
}

if (opt['pre-join']) {
  // (nothing joined: only the load-time Ed25519 test may sign, once a load — src/boot.mjs cryptoCheck, as smoke.mjs counts it)
  const signs = await page.evaluate(() => globalThis.__smokeSigns);
  check(signs <= 1, `pre-join: ${signs} signature(s) on the last load (≤ 1: the load-time test only)`);
}
check(offsite.length === 0, `no request left the host (${offsite.length})`);
check(problems.length === 0, `no page / console error (${problems.slice(0, 4).join(' | ')})`);
if (opt.json) writeFileSync(opt.json, JSON.stringify(out, null, 1));
await browser.close();
say(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
