#!/usr/bin/env node
// bot-standard-move (owner r0ze 2026-12-14 20:57 Q-BOT-4 (a), inbox 2026-12-14-2057-r0ze-Q-BOT-approved.md): when one of
// the viewer's own buildings stands on the standard's tile, the standard moves to the village's other side (up-left);
// the name plate keeps its place. A browser check of the built demo + its stills. Headless Chromium, MUTED twice
// (--mute-audio via muted() AND the game's own sound / music / chime off + media muted + AudioContext suspended by an
// init script); the Pages host name routed in the browser — no port, no request off the site.
//   S1  the landing (first-village fly-in): the standard comes down on the RIGHT (no building yet) — stills of the drop
//   S2  the first Farm is built on the NE tile (the world's own order API, the page's best tile): once it stands the
//       standard is on the LEFT (the map's own record: __wyllsMap.standardSides), crossed over in an arc under full
//       motion (frames kept), at once under --reduced (the name plate's place is pure code: web-frontier-hero.test.mjs)
//   S3  (--all) every tile building: the side the record's rule gives (map/ownland.mjs standardSide) is the side drawn;
//       the demo's six fill NE and NW, so it is the top spot behind the village (owner Q-BSM-1 (c), 2026-12-14 22:05)
// Always: no page error. Stills: <shots>/<tag>-*.png. Exit 1 on a failed point.
//   node bot-standard-move-check.mjs --dir DIST [--shots DIR] [--size 1440x900] [--lang en] [--mode war|classic] [--tag T] [--all] [--reduced]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { standardSide } from '../../permutation-server/web/frontier/map/ownland.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, size: { type: 'string', default: '1440x900' },
  lang: { type: 'string', default: 'en' }, mode: { type: 'string', default: '' }, tag: { type: 'string', default: '' }, nation: { type: 'string', default: '1' },
  all: { type: 'boolean', default: false }, reduced: { type: 'boolean', default: false },
} });
const [VW, VH] = opt.size.split('x').map(Number), phone = VW < 700;
const TAG = opt.tag || `${opt.mode || 'default'}-${opt.lang}-${phone ? 'phone' : 'desk'}${opt.all ? '-all' : ''}${opt.reduced ? '-still' : ''}`;
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), TAG, ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const pre = '/wylls/', base = `https://r0ze998.github.io${pre}`, hostOrigin = new URL(base).origin;
const offSite = [];
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) { offSite.push(u.href.slice(0, 80)); return r.abort('blockedbyclient'); }
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, body: 'not found' });
}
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
const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: opt.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: opt.reduced ? 'reduce' : 'no-preference' });
await context.addInitScript(SOUND_OFF);
await context.route('**/*', route);
const page = await context.newPage();
const problems = [], fails = [];
const ok = (cond, what) => { say(cond ? 'PASS' : 'FAIL', what); if (!cond) fails.push(what); };
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
const q = new URLSearchParams(); q.set('lang', opt.lang); if (opt.mode === 'classic') q.set('classic', '1'); if (opt.mode === 'war') q.set('war', '1');
await page.goto(base + `frontier/index.html?${q}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 90_000 });
// (stills only: the goal card and notices are hidden so the village can be seen on a phone; nothing is pressed by this)
const HIDE = '.toast,.notice,.dcb-rival,#demo-goal,#demo-castles{visibility:hidden!important}';
// the side the map drew for the viewer's village, the move in hand, the plate anchor's world point
const state = () => page.evaluate(async () => {
  const D = globalThis.__wyllsDemo, M = D.modules, m = globalThis.__wyllsMap, live = await D.world(), pl = live.plots?.();
  const v = pl?.village ?? null, sides = m?.standardSides ? [...m.standardSides.values()] : [];
  const mine = sides.length === 1 ? sides[0] : null;
  const c = v ? M['fgeo.mjs'].tileHex(v.p, v.q, v.tile) : null;
  const plots = (pl?.plots ?? []).map(x => { const h = M['fgeo.mjs'].tileHex(x.p, x.q, x.tile); return { item: x.item, d: c && h ? [h.q - c.q, h.r - c.r] : null, copies: x.copies.length }; });
  return { village: v, villages: sides.length, side: mine?.side ?? null, from: mine?.from ?? null, at: mine?.at ?? null, plots, zoom: m?.cam?.view?.zoom ?? null };
}).then(s => ({ ...s, rule: standardSide({ q: 0, r: 0 }, s.plots.filter(p => p.copies && p.d).map(p => ({ q: p.d[0], r: p.d[1] }))) }));
const fly = (zoomK, want) => page.evaluate(async ([zoomK, want]) => {
  const D = globalThis.__wyllsDemo, M = D.modules, live = await D.world(), v = live.plots?.()?.village, m = globalThis.__wyllsMap;
  if (!v || !m) return;
  const h = M['fgeo.mjs'].tileHex(v.p, v.q, v.tile), w = M['../map.mjs'].project(h.q, h.r), zoom = (m.cam?.view?.zoom ?? 1.2) * zoomK;
  m.setView({ x: w.x, y: w.y, zoom }, { ms: 0 });
  const a = m.project(w.x, w.y), b = m.project(w.x + 100, w.y + 100);
  if (a && b) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100; m.setView({ x: w.x - (want[0] - a.x) / kx, y: w.y - (want[1] - a.y) / ky, zoom }, { ms: 0 }); }
}, [zoomK, want]);
const CLEAR = phone ? [VW / 2, VH * 0.5] : [VW * 0.56, VH * 0.52];
const clip = phone ? { x: 0, y: VH * 0.26, width: VW, height: VH * 0.48 } : { x: CLEAR[0] - 380, y: CLEAR[1] - 280, width: 760, height: 540 };
const shot = async name => { if (!opt.shots) return; if (!phone) await page.mouse.move(2, VH - 2).catch(() => {}); await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png`, clip }); };   // (the mouse off the map: no hover card in the stills)

// ---- S1 the landing: frames from the join on (the page's own fly-in; nothing moved by this check until it is over)
await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
const t0 = Date.now();
let landed = false;
for (let i = 0; i < 24 && opt.shots; i++) {
  await sleep(220);
  const s = await state().catch(() => null);
  if (s?.side) landed = true;
  if (landed && i % 2 === 0) await page.screenshot({ path: `${opt.shots}/${TAG}-landing-f${String(i).padStart(2, '0')}.png` });
}
for (let i = 0; i < 160; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null).catch(() => false)) break; }
await sleep(1500);
const s1 = await state();
say('after landing', JSON.stringify(s1), `${Date.now() - t0} ms`);
ok(s1.side === 'right', 'S1 the landing\'s standard stands on the right (no building yet)');
await page.addStyleTag({ content: HIDE }).catch(() => {});
for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape').catch(() => {}); await sleep(150); }
for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(300); }
await fly(1.6, CLEAR); await sleep(1800);
await shot('before-farm');

// ---- S2 the first Farm (or --all: every tile building), built through the world's own order API
const items = opt.all ? [0, 1, 2, 3, 4, 5] : [0];
for (const item of items) {
  let r = null;
  for (let tries = 0; tries < 30; tries++) {
    r = await page.evaluate(async item => { const live = await globalThis.__wyllsDemo.world(); try { const x = await live.order('Build', { item }, null); return { ok: !x?.error, code: x?.error ?? null }; } catch (e) { return { ok: false, code: String(e?.message ?? e).slice(0, 80) }; } }, item);
    if (r.ok || !/QueueFull|Insufficient/.test(r.code ?? '')) break;
    await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150);
  }
  say('build', item, JSON.stringify(r));
}
// watch the move: frames every 90 ms once the side changes (full motion: the arc; reduced: at once)
let moved = null;
for (let t = 0; t < 60 && !moved; t++) {
  const s = await state();
  if (s.side && s.side !== 'right' || s.from) { moved = s; break; }
  await page.evaluate(() => globalThis.__wyllsDemo.skip(4_000)); await sleep(120);
}
if (moved && opt.shots && !opt.reduced) for (let i = 0; i < 9; i++) { await shot(`move-f${i}`); await sleep(90); }
for (let t = 0; t < 30; t++) {
  const pending = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); const pl = live.plots?.(); const now = Number(globalThis.__wyllsDemo.modules['fstate.mjs']?.FS?.survey?.chainNow?.() ?? 0); return (pl?.plots ?? []).some(x => x.copies.some(d => Number(d) > now)); });
  if (!pending) break;
  await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(150);
}
await sleep(1800);
const s2 = await state();
say('after build', JSON.stringify(s2));
const farm = s2.plots.find(p => p.item === 0);
ok(s2.side === s2.rule, `S2 the side drawn (${s2.side}) is the record's rule (${s2.rule})`);
if (opt.all) ok(s2.side === 'top' && s2.plots.some(p => p.d?.[0] === 1 && p.d?.[1] === -1) && s2.plots.some(p => p.d?.[0] === 0 && p.d?.[1] === -1), 'S3 NE and NW both built: the standard stands on the top spot behind the village (Q-BSM-1 (c))');
if (!opt.all) {
  ok(!!farm && farm.d?.[0] === 1 && farm.d?.[1] === -1, `S2 the first Farm stands on the NE tile (${JSON.stringify(farm?.d)})`);
  ok(s2.side === 'left', 'S2 with the Farm on the NE tile the standard stands up-left');
  if (opt.reduced) ok(!!moved && !moved.from && moved.side === 'left', 'S2 reduced motion: the standard moved at once (no arc)');
  else ok(!!moved?.from, 'S2 full motion: the standard crossed over (an arc from the right)');
}
await fly(1, CLEAR); await sleep(400); await fly(1, CLEAR); await sleep(1500);
await shot('after-build');
ok(!problems.length, `no page error (${problems.length})`);
ok(!offSite.length, `no request off the site (${offSite.length})`);
const out = { tag: TAG, size: opt.size, lang: opt.lang, mode: opt.mode || 'default', reduced: opt.reduced, s1, s2, problems, offSite, fails };
if (opt.shots) writeFileSync(`${opt.shots}/${TAG}-check.json`, JSON.stringify(out, null, 2));
await context.close(); await browser.close();
say(fails.length ? `FAILED ${fails.length}` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
