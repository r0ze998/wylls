#!/usr/bin/env node
// postjoin-ci (owner Q-503B4-1 (b), r0ze 2026-12-09 23:30): the goal-card nudge exercised in a browser AFTER joining.
// fix-503-trav2 / fix-503-btn4 (owner Q-503T-1 (a)): on an upright phone the page moves the camera down (≤ 2 nudges per
// place it put the camera) so that no traveler marker starts under the folded goal card, the landing after joining
// included (travelhud.mjs clearCard + cardLook). The post-join phone smoke (smoke-travelers.mjs --mobile) sees 0 markers
// at its landing view, so its check is vacuous there (verify-lane-d5 G-2). This check FORCES the case: every camera
// placement of the page's own after joining (the landing flight, the opening frame's re-runs, the ease back — auto
// flights, not the 450 ms nudge itself) is aimed so that the traveler nearest the village stands just inside the folded
// goal card's bottom edge (the harness of evidence/verify-lane-d5/scripts/lpd-body.mjs). Then, at true rest (no flight
// of the page's own moving or pending, the same camera for a whole 900 ms look — the smoke's own markersUnderCard wait):
//   P1  the landing was forced: a page placement after joining was re-aimed onto the card, the marker was under it then
//   P2  the nudge ran after that placement (1 or 2 nudges: ≤ 2 per place, never more)
//   P3  at rest no traveler marker lies under the goal card, and the forced traveler's marker is still on screen
//   P4  the card stayed folded, the camera was never moved by the player (nothing here drags or pinches)
// Always: no request off the site, no non-GET, no page / console / HTTP error, nothing signed (joined by the in-page
// world's KEYLESS test join, testPlay.join: the start button is never pressed, no session key).
//   P5  at rest no traveler marker under the Travelers button either — unless the page's last look says both nudges for
//       this place are used ('2:full', marks.dataset.clear): logged, not failed, the post-join smoke's own rule
//       (smoke-travelers.mjs; verify-lane-d5 G-1). Here it is the forced (visiting) traveler pushed below the card onto
//       the button with the cap reached (35 of 40 local runs), not a walk-in.
// Phone 390x844 (touch), fixed map (every local world has the same map), nation 1, joined right after load.
// Muted (scripts/browser/muted.mjs + the game's own sound off). Without the landing nudge (clearCard off) P2/P3 fail.
//
//   node postjoin-landing-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--lang en,ja] [--runs 1] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, lang: { type: 'string', default: 'en,ja' }, runs: { type: 'string', default: '1' }, shots: { type: 'string' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const fails = [];
let oks = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };
const NATION = 1;

const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
function router(offsite) {
  return async r => {
    const u = new URL(r.request().url());
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
    if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
    let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
    if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
    const full = rel === null ? null : await file(rel);
    if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
  };
}
// the game's own sound off before any script of the page runs (r0ze 2026-12-08: muted in the page too)
function gameMute() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch {}
  document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
}
// any signature but the page's load-time preflight self-test is counted (the test join signs nothing)
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return;
  const sign = S.sign; globalThis.__pjSigns = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__pjSigns++; return sign.apply(this, a); };
}

// The harness (in the page): the map's setView wrapped. Every auto placement after `joined` that is not the nudge itself
// (450 ms 'fly') is re-aimed so that the traveler nearest the village stands 6 px above the folded card's bottom edge.
function harness() {
  const L = globalThis.__pj = { joined: false, calls: [], forced: null, nForced: 0, rec: null };
  const m = globalThis.__wyllsMap, orig = m.setView.bind(m);
  const poll = async () => { try { L.rec = (await globalThis.__wyllsDemo.world()).travelers(); } catch {} setTimeout(poll, 300); }; poll();
  const nudge = o => o.auto && o.ms === 450 && o.kind === 'fly';
  m.setView = function (v, o = {}) {
    const c = { t: Math.round(performance.now()), auto: !!o.auto, ms: o.ms ?? null, kind: o.kind ?? null, joined: L.joined, nudge: nudge(o), forced: false };
    L.calls.push(c);
    const r = orig(v, o);
    const card = document.getElementById('demo-goal');
    if (!L.joined || !o.auto || c.nudge || !L.rec?.home || !L.rec.travelers?.length || !card?.classList.contains('folded')) return r;
    const G = globalThis.__wyllsDemo.modules['fgeo.mjs'], M = globalThis.__wyllsDemo.modules['../map.mjs'];
    const h = L.rec.home, hx = G.tileHex(h.p ?? h[0], h.q ?? h[1], h.tile ?? h[2] ?? 0), hw = M.project(hx.q, hx.r);
    const near = L.rec.travelers.map(t => { const x = G.tileHex(t.p, t.q, t.tile), w = M.project(x.q, x.r); return { id: t.id, w, d: Math.hypot(w.x - hw.x, w.y - hw.y) }; }).sort((a, b) => a.d - b.d)[0];
    const box = card.getBoundingClientRect(), S = m.project(near.w.x, near.w.y, { logical: true });
    const T = { x: Math.round((box.left + box.right) / 2), y: Math.round(box.bottom - 6) };
    const a = m.unproject(S.x, S.y, { logical: true }), b = m.unproject(T.x, T.y, { logical: true }), cv = m.cam.view;
    if (![a?.x, a?.y, b?.x, b?.y].every(Number.isFinite)) return r;
    orig({ x: cv.x + a.x - b.x, y: cv.y + a.y - b.y, zoom: cv.zoom }, o);
    c.forced = true;
    L.nForced++; L.forced = { n: L.nForced, id: near.id, at: c.t, card: [box.left, box.top, box.right, box.bottom].map(Math.round), target: T };
    return r;
  };
}

// at rest (smoke-travelers.mjs markersUnderCard's wait): no flight of the page's own moving or pending, the same camera
// for a whole look (900 ms), up to 20 rounds; then what lies under the card / the Travelers button
async function atRest(page) {
  const rest = () => page.evaluate(() => { const m = globalThis.__wyllsMap ?? null, c = m?.cam; if (!c?.view) return 'none';
    return c.moving || m.landingFly || m.landing?.arriving || m.landingBack || m.reachFly ? '' : `${c.view.x}|${c.view.y}|${c.view.zoom}`; }).catch(() => 'none');
  let rounds = 0;
  for (; rounds < 20; rounds++) {
    let a = '';
    for (let j = 0; j < 40 && !(a = await rest()); j++) await sleep(150);
    await sleep(900);
    if (a === 'none' || (a && a === await rest())) break;
  }
  return { rounds, ...(await page.evaluate(() => {
    const seen = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && Number(s.opacity) > 0.05; };
    const blocks = [document.getElementById('demo-goal'), document.getElementById('demo-trav-list')].filter(seen).map(e => ({ id: e.id, r: e.getBoundingClientRect() }));
    const under = { 'demo-goal': [], 'demo-trav-list': [] };
    const ids = [];
    for (const mk of document.querySelectorAll('#demo-travelers .demo-trav')) {
      ids.push(mk.dataset.traveler);
      const r = mk.getBoundingClientRect();
      for (const k of blocks) if (r.left < k.r.right && r.right > k.r.left && r.top < k.r.bottom && r.bottom > k.r.top) under[k.id].push(`${mk.dataset.traveler} (${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} vs bottom ${Math.round(k.r.bottom)})`);
    }
    const L = globalThis.__pj, m = globalThis.__wyllsMap, f = L.forced;
    const after = f ? L.calls.filter(c => c.t >= f.at) : [];
    let run = 0, longest = 0;
    for (const c of L.calls.filter(c => c.joined)) { if (c.nudge) longest = Math.max(longest, ++run); else if (c.auto) run = 0; }
    return { under, ids, forced: f, nForced: L.nForced, nudgesAfterForced: after.filter(c => c.nudge).length, longestNudgeRun: longest,
      player: L.calls.filter(c => c.joined && !c.auto).length, moved: !!m.cam.userMoved, folded: !!document.getElementById('demo-goal')?.classList.contains('folded'),
      clear: document.getElementById('demo-travelers')?.dataset.clear ?? 'none',
      calls: L.calls.filter(c => c.joined).map(c => `${c.t}:${c.auto ? 'A' : 'P'}${c.ms ?? '-'}${c.kind ? c.kind[0] : ''}${c.forced ? '*' : ''}`).join(' ') };
  })) };
}

const browser = await chromium.launch(muted({ headless: true }));
const t0 = Date.now();
for (let run = 1; run <= Number(opt.runs); run++) for (const lang of opt.lang.split(',')) {
  const tag = `${lang} 390x844${Number(opt.runs) > 1 ? ` #${run}` : ''}`, ts = Date.now();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(gameMute);
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  // (the host's audio device, not the page: a machine with no output device logs this from the music bed's AudioContext)
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  for (let i = 0; i < 80 && !(await page.evaluate(() => !!globalThis.__wyllsMap?.cam?.view && !!globalThis.__wyllsDemo?.modules?.['fgeo.mjs'])); i++) await sleep(250);
  // (infinite-zoomout CI round 5: the join waits for the load cover to go, as every press of a player must — the cover takes
  //  every tap (src/loadcover.mjs) and the other picker checks wait for it the same way (fix-b1-picker, smoke-steady).
  //  Joined UNDER the cover — the keyless test join needs no press — the landing ran while the cover stood, where the
  //  nudge is applied in flight or at once (travelhud cardWhen 'aim' / calm), never as the 450 ms flight P2 looks for:
  //  P3 (no marker under the card) held and P2 failed, 9 of 9 runs at CPU ×4 once the regional camera's first screen
  //  (a region of the battlefield, not the whole world) took longer to settle than the join. A race of the check's own,
  //  not a nudge that failed: P1–P5 unchanged)
  await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 12_000 }).catch(() => {});
  await page.evaluate(harness);
  await page.evaluate(() => { globalThis.__pj.joined = true; });
  const j = await page.evaluate(async n => { const r = await (await globalThis.__wyllsDemo.world()).testPlay.join(n); return { ok: r?.ok ?? null, code: r?.code ?? null }; }, NATION);
  check(j.ok === true, `[${tag}] joined nation ${NATION} by the world's keyless test join${j.ok ? '' : ` (${j.code})`}`);
  // the landing's placements come after the page sees its village: wait for the first forced one (≤ 20 s)
  let f = null;
  for (let i = 0; i < 100 && !(f = await page.evaluate(() => globalThis.__pj.forced)); i++) await sleep(200);
  const R = await atRest(page);
  console.log(`    [${tag}] calls after join: ${R.calls}`);
  console.log(`    [${tag}] last forced: ${JSON.stringify(R.forced)}; rest after ${R.rounds + 1} look(s), last look ${R.clear}; markers ${R.ids.join(',') || 'none'}`);
  check(!!f && !!R.forced, `[${tag}] P1 a page placement after joining was aimed so the traveler nearest the village stands under the folded goal card (${R.nForced} forced${R.forced ? `, ${R.forced.id} at ${R.forced.target.x},${R.forced.target.y}` : ''})`);
  check(R.nudgesAfterForced >= 1 && R.longestNudgeRun <= 2, `[${tag}] P2 the goal-card nudge ran after the last forced placement (${R.nudgesAfterForced} nudge(s); longest run between page placements ${R.longestNudgeRun}, ≤ 2)`);
  check(R.under['demo-goal'].length === 0 && !!R.forced && R.ids.includes(R.forced.id), `[${tag}] P3 at rest no traveler marker under the goal card (${R.under['demo-goal'].join('; ') || 'none'}), the forced one (${R.forced?.id}) still on screen (${R.ids.length} marker(s))`);
  check(R.folded && !R.moved && R.player === 0, `[${tag}] P4 the card stayed folded (${R.folded}), the camera never moved by the player (${R.moved}, ${R.player} player call(s))`);
  const full = /^2:full$/.test(R.clear);
  if (R.under['demo-trav-list'].length && full) console.log(`note [${tag}] P5 under the Travelers button at rest with both nudges used (last look ${R.clear}: the smoke's own '2:full' rule, logged, not failed): ${R.under['demo-trav-list'].join('; ')}`);
  else check(R.under['demo-trav-list'].length === 0, `[${tag}] P5 at rest no traveler marker under the Travelers button (${R.under['demo-trav-list'].join('; ') || 'none'}; last look ${R.clear})`);
  if (opt.shots) await page.screenshot({ path: `${opt.shots}/postjoin-${lang}-${run}.png` }).catch(() => {});
  const signs = await page.evaluate(() => globalThis.__pjSigns ?? 0);
  check(!offsite.length && !problems.length && signs === 0, `[${tag}] no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures) — ${((Date.now() - ts) / 1000).toFixed(1)} s`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
