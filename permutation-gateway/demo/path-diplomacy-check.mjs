#!/usr/bin/env node
// path-diplomacy — the diplomacy path's effects and tiles in the built demo (src/diplomacyfx.mjs), in headless Chromium
// (playwright-core, --mute-audio through scripts/browser/muted.mjs): the built dist/ AT the Pages host name (routed in the
// browser, as smoke-diplomacy.mjs: no server, no port), a fresh profile.
//
//   node path-diplomacy-check.mjs [--dir dist] [--lang en|ja] [--shots DIR] [--view 1440x900] [--mobile] [--fps-only] [--motion full|reduce]
//
// Joins as Aster, frames the six castles, presses the goal card's own buttons — Send (aid), a vote, Make peace when a
// war is listed — and skips turns (the demo's own __wyllsDemo.skip) to the first council. Screenshots: aid sent, the
// ballot, the council's ballots in flight, the chosen seat, the banner, the still marks. Checks: each act played its
// effect (__wyllsPathDiplomacy.played), the council's ballots flew, the seat's wreath is in the marks, no console /
// page / HTTP error. --fps-only: the map's frame rate at rest and while an effect plays (requestAnimationFrame count),
// for the before/after table (run it on a main build and on this one).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, lang: { type: 'string', default: 'en' }, shots: { type: 'string' },
  view: { type: 'string', default: '1440x900' }, mobile: { type: 'boolean', default: false }, 'fps-only': { type: 'boolean', default: false },
  motion: { type: 'string', default: 'full' }, nation: { type: 'string', default: '0' }, councils: { type: 'string', default: '1' }, 'preview-only': { type: 'boolean', default: false }, video: { type: 'string' },
} });
const JA = opt.lang === 'ja';
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const TAG = `${opt.lang}-${opt.view}${opt.motion === 'reduce' ? '-reduced' : ''}`;
const shot = async (page, name) => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };

const pre = '/wylls/', base = `https://r0ze998.github.io${pre}`, hostOrigin = new URL(base).origin;
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) return r.abort('blockedbyclient');
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: TYPES['.html'], body: 'not found' });
}

const browser = await chromium.launch(muted({ headless: true }));
const [vw, vh] = opt.view.split('x').map(Number);
const view = opt.mobile ? { viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: vw, height: vh } };
const context = await browser.newContext({ ...view, ...(opt.video ? { recordVideo: { dir: opt.video, size: { width: Math.min(vw, 1280), height: Math.round(Math.min(vw, 1280) * vh / vw) } } } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: opt.motion === 'reduce' ? 'reduce' : 'no-preference' });
await context.route('**/*', route);
const page = await context.newPage();
const problems = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });

const W = () => page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); const g = live.goal(); return { turn: g.turn, posted: g.posted, d: g.diplomacy, log: live.diplomacyLog().map(x => x.kind) }; });
const played = () => page.evaluate(() => globalThis.__wyllsPathDiplomacy?.played() ?? null);
const skipTurn = () => page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
/** The turn's notices make way (their own × buttons), as a player closes them. */
async function clearNotices() { for (let i = 0; i < 8; i++) { const l = page.locator('[data-act="feed-dismiss"]:visible, [data-act="turn-dismiss"]:visible, [data-act="notice-close"]:visible').first(); if (!(await l.count())) break; await l.click({ timeout: 800 }).catch(() => {}); await sleep(120); } }
/** Frame the six nations' castles (the seats) in the free part of the map. */
const frame = async () => { await clearNotices(); return page.evaluate(async () => {
  const live = await globalThis.__wyllsDemo.world(), g = live.goal(), M = globalThis.__wyllsDemo.modules, map = globalThis.__wyllsMap;
  const pts = g.castles.map(c => { const h = M['fgeo.mjs'].tileHex(c.p, c.q, c.tile); return M['../map.mjs'].project(h.q, h.r); });
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y), w = Math.max(...xs) - Math.min(...xs) + 260, h = Math.max(...ys) - Math.min(...ys) + 260;
  // the free part of the map: right of the goal card (≈ 330 px), above the village bar (≈ 700 px), under the top strip (≈ 120 px)
  const free = innerWidth > 760 ? { l: 330, r: innerWidth - 200, t: 130, b: innerHeight - 220 } : { l: 10, r: innerWidth - 10, t: 150, b: innerHeight - 260 };
  const zoom = Math.min((free.r - free.l) / w, (free.b - free.t) / h);
  const fx = (free.l + free.r) / 2 - innerWidth / 2, fy = (free.t + free.b) / 2 - innerHeight / 2;
  map.setView({ x: (Math.max(...xs) + Math.min(...xs)) / 2 - fx / zoom, y: (Math.max(...ys) + Math.min(...ys)) / 2 - fy / zoom, zoom });
  return zoom;
}); };
/** Frames counted by requestAnimationFrame over `ms` → fps. */
const fps = ms => page.evaluate(ms => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(Math.round((n * 10000) / (performance.now() - t0)) / 10); }; requestAnimationFrame(f); }), ms);
const showGoal = async () => { if (await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'))) { const l = page.locator('#demo-goal [data-dg="fold"]').first(); await l.click({ timeout: 3000 }).catch(() => {}); await sleep(400); } };
const press = async sel => { if (sel.startsWith('#demo-goal')) await showGoal(); return press0(sel); };
const press0 = async sel => { const l = page.locator(sel).first(); if (!(await l.count())) return false; try { await l.evaluate(el => el.scrollIntoView({ block: 'center' })); await l.click({ timeout: 2000 }); return true; } catch { return false; } };

say(`path-diplomacy check (${opt.lang}, ${opt.view}${opt.mobile ? ' phone' : ''}, motion ${opt.motion})`);
await page.goto(base + `?lang=${opt.lang}`);
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
let s = null;
for (let i = 0; i < 160 && !(s?.posted); i++) { await sleep(250); s = await W().catch(() => null); }
check(!!s?.posted, `joined (turn ${s?.posted}, next council ${s?.d?.nextSession})`);
await sleep(2500);
const hasFx = await page.evaluate(() => !!globalThis.__wyllsPathDiplomacy);
check(opt['fps-only'] || hasFx, 'the diplomacy presentation started (src/diplomacyfx.mjs)');
// the village drawer and the turn notices make way (the player's own close buttons), then the six seats are framed
await press('[data-act="drawer-close"]');
for (let i = 0; i < 4; i++) await press('#notices [data-act="dismiss"], .notice [aria-label="Close"], [data-act="notice-close"]');
await frame(); await sleep(1500);
const fpsRest = await fps(5000);
say(`fps at rest (${opt.view}): ${fpsRest}`);
// the cost of what the presentation reads: the log (every 700 ms) and the goal record (on a change, ≥ every 3 s)
const cost = await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); let t = performance.now(); for (let i = 0; i < 20; i++) live.diplomacyLog(); const logMs = (performance.now() - t) / 20; t = performance.now(); for (let i = 0; i < 5; i++) live.goal(); return { logMs: +logMs.toFixed(3), goalMs: +((performance.now() - t) / 5).toFixed(2) }; });
say(`read cost: diplomacyLog ${cost.logMs} ms, goal() ${cost.goalMs} ms`);

const PO = opt['preview-only'];
// aid: wait for an open request (turns skipped), press its Send
let aid = false;
for (let i = 0; i < (PO ? 0 : 25) && !aid; i++) {
  aid = await press('#demo-goal [data-dg="aid"]:not([disabled])');
  if (!aid) { await skipTurn(); await sleep(450); }
}
await frame();
if (aid) { await sleep(900); await shot(page, '01-aid-sent'); }
if (!PO) check(aid, 'pressed Send (aid) on the card');
// a vote for Borealis (or the first nation offered)
const voted = PO ? false : (await press('#demo-goal [data-dg="vote"][data-n="1"]:not([disabled])')) || (await press('#demo-goal [data-dg="vote"]:not([data-n=""]):not([disabled])'));
if (voted) { await sleep(700); await shot(page, '02-vote-flight'); await sleep(900); await shot(page, '03-vote-landed'); }
if (!PO) check(voted, 'pressed a vote on the card');
await sleep(1200);
let p = await played();
if (!opt['fps-only'] && !PO) {
  check(p?.some(k => k.startsWith('aid|')), `aid sent played its effect (${p?.filter(k => k.startsWith('aid|')).join(', ')})`);
  check(p?.some(k => k.startsWith('vote|')), `the vote played its ballot (${p?.filter(k => k.startsWith('vote|')).join(', ')})`);
}
// skip to the first council; meanwhile press Make peace once if a war is listed, screenshot the delivery
let session = false, med = false, delivered = false, fpsFx = null, sessions = 0;
const WANT = PO ? 0 : Math.max(1, Number(opt.councils) || 1);
for (let i = 0; i < 120 + 60 * WANT && sessions < WANT; i++) {
  // near a council the clock runs in real time (12 s a turn), so its moment is seen as it plays
  const now = await W();
  if (now.d?.nextSession !== null && now.d?.nextSession !== undefined && now.turn >= now.d.nextSession - 1) await sleep(500);
  else { await skipTurn(); await sleep(420); }
  if (!med) { med = await press('#demo-goal [data-dg="med"]:not([disabled])'); if (med) { await frame(); await sleep(800); await shot(page, '04-truce'); } }
  p = await played();
  if (!delivered && p?.some(k => k.startsWith('del|'))) { delivered = true; await shot(page, '05-aid-delivered'); }
  const w = await W();
  if (w.log.filter(k => k === 'session').length > sessions) {
    session = true; sessions++;
    const c = sessions === 1 ? '' : `c${sessions}-`;
    await frame();
    // the look runs every 700 ms: the ballots start within it
    for (let k = 0; k < 6; k++) { await sleep(330); await shot(page, `06-${c}council-${k}`); }
    const f = await fps(1500); fpsFx = fpsFx === null ? f : Math.min(fpsFx, f);
    await shot(page, `08-${c}council-banner`);
    await sleep(2500); await shot(page, `09-${c}still-marks`);
  }
}
if (!PO) check(session, 'reached the first council');
p = await played();
if (!opt['fps-only'] && session) {
  check(p?.some(k => k.startsWith('session|')), 'the council moment played (ballots → the chosen seat)');
  const marks = await page.evaluate(() => globalThis.__wyllsPathDiplomacy.marks());
  const w = await W();
  check(w.d.streak ? marks.seat?.nation === w.d.streak.nation : marks.seat === null, `the council seat's wreath follows the streak (${JSON.stringify(marks.seat && { nation: marks.seat.nation, k: marks.seat.k })} vs ${JSON.stringify(w.d.streak)})`);
  say(`marks: seat ${marks.seat ? marks.seat.nation : '—'}, peace ${marks.peace.length}, roads ${marks.roads.length}; truce pressed ${med}, delivered seen ${delivered}`);
}
say(`fps while the council plays (${opt.view}): ${fpsFx}`);
// PREVIEW (the module's test-only preview(): not a game event — the file names say "preview") — the council choosing the
// player's nation with every ballot, a truce, an aid caravan on the road and the seat's wreath, for the clips and stills
if (!opt['fps-only']) {
  await frame(); await sleep(800);
  const k = await page.evaluate(async () => {
    const P = globalThis.__wyllsPathDiplomacy, live = await globalThis.__wyllsDemo.world(), g = live.goal(), me = g.player;
    const others = [0, 1, 2, 3, 4, 5].filter(n => n !== me);
    const ballots = others.map(n => ({ from: n, to: me })).concat([{ from: me, to: others[0] }]);
    const castle = n => g.castles.find(c => c.nation === n);
    return P.preview([{ kind: 'session', id: 'preview|session', bell: g.turn, chosen: me, streak: 1, mine: true, spent: 0, need: 2, needVotes: 3, ballots }],
      { streak: { nation: me, count: 1 }, truces: [{ a: others[1], b: others[3], by: me, end: g.turn + 20 }, { a: others[2], b: others[4], by: others[0], end: g.turn + 20 }],
        caravans: [{ id: 990, from: me, to: others[1], at: castle(me) }, { id: 991, from: others[2], to: others[0], at: castle(others[2]) }] }, 12_000);
  });
  check(k > 6, `preview: the council moment for the player's nation played (${k} effects)`);
  for (let i = 0; i < 6; i++) { await sleep(300); await shot(page, `10-preview-council-${i}`); }
  await sleep(1500); await shot(page, '11-preview-banner');
  await sleep(2500); await shot(page, '12-preview-still-marks');
}
check(problems.length === 0, `no console / page / HTTP error${problems.length ? `: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''}`);
console.log(JSON.stringify({ view: opt.view, lang: opt.lang, motion: opt.motion, fpsRest, fpsFx, played: p?.length ?? null }));
await context.close(); await browser.close();
say(fails.length ? `FAILED: ${fails.length}\n  - ${fails.join('\n  - ')}` : 'all checks passed');
process.exit(fails.length ? 1 : 0);
