#!/usr/bin/env node
// fix-687-n4 (verify-687-delta N-4): on an upright phone the Travelers / Relations buttons must not hop back and forth after
// Join. The loop it guards: the buttons step off the selected village's name plate (owner Q-LP84B-1 (a)) and the home pointer;
// the map's foot inset counted the buttons where they stood (#691 fix-opening, owner Q-LP86-1 (a)); the plate and the
// pointer move with the camera and the camera re-aims on the inset — so a move of the buttons moved the camera, which moved
// them back (390x844 EN nation 1, drawer open: 7 round trips in 5 s; 18 moves in 20 s on the merged tree). Now the inset
// reads the buttons' plate-free place (travelhud.mjs setFootTops → hud/insets.mjs footBox), so a placement never changes
// the input that decides it.
// Per session (joined by the world's keyless test join — nothing signs; the first village's sheet left open, nothing touched):
//   S1  in the 20 s after the landing has rested (no camera write of the page's for 2.5 s), each button changes place at most
//       once, and never goes back to a place it left (no round trip)
//   S2  the plate-free place is published (data-foot-top on the Travelers button) — the inset reads it
//   F1  forced: the camera is put back on the landing's view, then moved by script (no flight, not a drag) so that the selected village's name plate stands on the
//       Travelers button; in the 5 s after it, each button changes place at most once (it steps off once), no round trip
//   F2  ... and the map's foot inset stays as it was (a move of the buttons does not move what frames the map)
//   F0  (once, at the end) the forced row ran in at least half the sessions (a session where no plate of the selected village
//       is drawn — the village under the sheet — logs a note and skips it)
// Always: no request off the site, no non-GET, no page / console / HTTP error, nothing signed.
// Muted (scripts/browser/muted.mjs + the game's own sound off). ONE page at a time.
//
//   node fix-687-n4-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--view 390x844]
//                             [--lang en] [--nations 0,1,2,3,4,5] [--closed] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, view: { type: 'string', default: '390x844' }, lang: { type: 'string', default: 'en' },
  nations: { type: 'string', default: '0,1,2,3,4,5' }, closed: { type: 'boolean', default: false }, shots: { type: 'string' },
  window: { type: 'string', default: '20' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const fails = [];
let oks = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };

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
function gameMute() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch {}
  document.addEventListener('play', e => { if (e.target && 'muted' in e.target) e.target.muted = true; }, true);
}

// any signature but the page's load-time preflight self-test is counted (the test join signs nothing)
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return;
  const sign = S.sign; globalThis.__n4Signs = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__n4Signs++; return sign.apply(this, a); };
}
// In the page: the camera's writes (time of the last), the selected village's plate (our own label-pass hook, not the
// page's), and per frame the two buttons' places and the map's foot inset (rows on change only).
function harness() {
  const m = globalThis.__wyllsMap; if (!m || globalThis.__n4) return !!globalThis.__n4;
  const L = globalThis.__n4 = { lastCam: 0, fr: [], plate: null, plateAt: null, t0: performance.now() };
  const c = m.cam;
  for (const k of ['set', 'retarget']) { const f = c[k].bind(c); c[k] = function (...a) { const b = { ...c.view }; const r = f(...a); const v = c.view; if (Math.abs(v.x - b.x) > 0.01 || Math.abs(v.y - b.y) > 0.01 || Math.abs(v.zoom - b.zoom) > 1e-5) L.lastCam = performance.now(); return r; }; }
  const P = Object.getPrototypeOf(m), lp = P.labelPass;
  P.labelPass = function (z, screen = true, ...rest) {
    const pass = lp.call(this, z, screen, ...rest);
    if (!screen || typeof pass?.place !== 'function') return pass;
    const s = globalThis.__wyllsDemo.modules['fstate.mjs'].FS.selected;
    const u = s && Number.isInteger(s.idx) ? (this.art?.liveNow?.tiles ?? []).find(t => t.p === s.p && t.pq === s.q && t.idx === s.idx) : null;
    L.plate = null;
    if (!u) return pass;
    const place = pass.place;
    pass.place = (ax, ay, b, op) => {
      const n = pass.placed?.length ?? 0, at = place(ax, ay, b, op);
      if (at && ax === u.x && ay === u.y && op && op.keep === false && !op.free && (pass.placed?.length ?? 0) > n) {
        const bb = pass.placed[n], r = this.canvas.getBoundingClientRect();
        L.plate = { l: bb.x + r.left, t: bb.y + r.top, r: bb.x + bb.w + r.left, b: bb.y + bb.h + r.top };
        // (its centre on the map, kept: after the travelers' nudge the village may be under the sheet, its plate not drawn)
        const wc = this.unproject((L.plate.l + L.plate.r) / 2, (L.plate.t + L.plate.b) / 2, { logical: true });
        if (Number.isFinite(wc?.x) && Number.isFinite(wc?.y)) L.plateAt = wc;
      }
      return at;
    };
    return pass;
  };
  const at = id => { const e = document.getElementById(id); if (!e || e.hidden || !e.classList.contains('placed')) return 'off'; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none') return 'off'; const r = e.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)}`; };
  let last = null;
  const tick = () => {
    const row = { t: at('demo-trav-list'), r: at('demo-rel-btn'), ins: Math.round(m.inset?.()?.bottom ?? 0) };
    const k = `${row.t}|${row.r}|${row.ins}`;
    if (k !== last) { L.fr.push({ ms: Math.round(performance.now() - L.t0), ...row }); last = k; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
// place changes and round trips of one button in the rows from `from` to `to` (ms). The ROW counts (top; 'off' when not
// shown): the loop was edge ↔ under the card. A button sliding along its row is not a hop — Relations follows the width of
// the Travelers label ("Travelers · 1 visiting" → "Travelers": 175 → 104); those are listed in `seq`, not counted.
function moves(fr, key, from, to) {
  const seq = [], row = p => (p === 'off' ? 'off' : p.split(',')[1]); let cur = null;
  for (const f of fr) { if (f.ms > to) break; if (f[key] !== cur && (cur === null || row(f[key]) !== row(cur))) { cur = f[key]; if (f.ms >= from) seq.push(cur); else seq.length = 0, seq.push(cur); } else if (f[key] !== cur) cur = f[key]; }
  const rows = seq.map(row), ch = Math.max(0, seq.length - 1), trips = rows.filter((p, i) => i >= 2 && rows.slice(0, i - 1).includes(p)).length;
  return { ch, trips, seq };
}

const [vw, vh] = opt.view.split('x').map(Number);
const browser = await chromium.launch(muted({ headless: true }));
const t0 = Date.now(), WIN = Number(opt.window) * 1000;
let forced = 0;
for (const lang of opt.lang.split(',')) for (const nat of opt.nations.split(',').map(Number)) {
  const tag = `${lang} ${opt.view} n${nat}${opt.closed ? ' drawer closed' : ''}`, ts = Date.now();
  const context = await browser.newContext({ viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(gameMute);
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 40_000 });
    for (let i = 0; i < 80 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(100);
    for (let i = 0; i < 80 && !(await page.evaluate(harness)); i++) await sleep(250);
    // joined by the in-page world's KEYLESS test join (postjoin-landing-check.mjs: the start button is never pressed, nothing signs)
    const j = await page.evaluate(async n => { const r = await (await globalThis.__wyllsDemo.world()).testPlay.join(n); return { ok: r?.ok ?? null, code: r?.code ?? null }; }, nat);
    if (!check(j.ok === true, `[${tag}] joined nation ${nat} by the world's keyless test join${j.ok ? '' : ` (${j.code})`}`)) throw new Error('no join');
    const tj = await page.evaluate(() => Math.round(performance.now() - globalThis.__n4.t0));
    if (opt.closed) { await sleep(1500); await page.evaluate(() => { for (const b of document.querySelectorAll('[data-act="drawer-close"]')) if (b.getClientRects().length) { b.click(); break; } }); }
    // the landing has rested: no camera write of the page's for 2.5 s (travelhud.mjs LAND_REST_MS on fix-lp89), ≤ 20 s
    let rest = null;
    for (let i = 0; i < 100; i++) { const r = await page.evaluate(() => { const L = globalThis.__n4, now = performance.now(); return L.lastCam && now - L.lastCam >= 2500 ? Math.round(L.lastCam - L.t0 + 2500) : null; }); if (r !== null && r > tj) { rest = r; break; } await sleep(200); }
    rest ??= tj + 20_000;
    const restView = await page.evaluate(() => ({ ...globalThis.__wyllsMap.cam.view }));
    const until = rest + WIN;
    for (;;) { const now = await page.evaluate(() => performance.now() - globalThis.__n4.t0); if (now >= until) break; await sleep(Math.min(1000, until - now)); }
    const fr = await page.evaluate(() => globalThis.__n4.fr);
    const T = moves(fr, 't', rest, until), R = moves(fr, 'r', rest, until);
    check(T.ch <= 1 && R.ch <= 1 && !T.trips && !R.trips, `[${tag}] S1 in the ${WIN / 1000} s after the landing rested (${(rest - tj) / 1000} s after Join) Travelers changed place ${T.ch}×, Relations ${R.ch}× (≤ 1), round trips ${T.trips + R.trips} (${T.seq.join(' → ')} | ${R.seq.join(' → ')})`);
    const ft = await page.evaluate(() => document.getElementById('demo-trav-list')?.dataset.footTop ?? null);
    check(ft !== null, `[${tag}] S2 the Travelers button publishes its plate-free place for the foot inset (data-foot-top ${ft})`);
    // forced: back to the landing's view (the buttons on the sheet's edge again), then the plate onto the Travelers button
    await page.evaluate(v => globalThis.__wyllsMap.setView({ x: v.x, y: v.y, zoom: v.zoom }, { ms: 0 }), restView);
    await sleep(2500);
    const f = await page.evaluate(() => {
      const L = globalThis.__n4, m = globalThis.__wyllsMap, a = L.plateAt, e = document.getElementById('demo-trav-list');
      if (!a || !e || !e.classList.contains('placed')) return null;
      const b = e.getBoundingClientRect(), v = m.cam.view;
      const w = m.unproject((b.left + b.right) / 2, (b.top + b.bottom) / 2, { logical: true });
      const ins = Math.round(m.inset?.()?.bottom ?? 0), at = Math.round(performance.now() - L.t0);
      m.setView({ x: v.x + (a.x - w.x), y: v.y + (a.y - w.y), zoom: v.zoom }, { ms: 0 });
      return { at, ins };
    });
    if (!f) console.log(`note [${tag}] F0 no selected village plate seen (or Travelers not placed): the forced row is skipped here`);
    else {
      forced++;
      await sleep(5000);
      const fr2 = await page.evaluate(() => globalThis.__n4.fr);
      const T2 = moves(fr2, 't', f.at, f.at + 5000), R2 = moves(fr2, 'r', f.at, f.at + 5000);
      const insAfter = [...new Set(fr2.filter(x => x.ms >= f.at && x.ms <= f.at + 5000).map(x => x.ins))];
      check(T2.ch <= 1 && R2.ch <= 1 && !T2.trips && !R2.trips, `[${tag}] F1 plate moved onto Travelers by script: in 5 s Travelers changed place ${T2.ch}×, Relations ${R2.ch}× (≤ 1), round trips ${T2.trips + R2.trips} (${T2.seq.join(' → ')} | ${R2.seq.join(' → ')})`);
      check(insAfter.every(x => x === f.ins), `[${tag}] F2 the map's foot inset stayed ${f.ins} (seen ${insAfter.join(', ') || f.ins})`);
    }
  } catch (e) { check(false, `[${tag}] session: ${e.message.split('\n')[0]}`); }
  if (opt.shots) await page.screenshot({ path: `${opt.shots}/n4-${lang}-${opt.view}-n${nat}.png` }).catch(() => {});
  const signs = await page.evaluate(() => globalThis.__n4Signs ?? 0).catch(() => -1);
  check(!offsite.length && !problems.length && signs === 0, `[${tag}] no off-site / non-GET request, no error, nothing signed (${offsite.length} off-site, ${problems.length} errors${problems.length ? ': ' + problems.slice(0, 2).join(' | ') : ''}, ${signs} signatures) — ${((Date.now() - ts) / 1000).toFixed(1)} s`);
  await context.close();
}
await browser.close();
const sessions = opt.lang.split(',').length * opt.nations.split(',').length;
check(forced >= Math.ceil(sessions / 2), `F0 the forced row ran in ${forced} of ${sessions} sessions (≥ half: the selected village's plate drawn and Travelers placed)`);
console.log(`\n${oks} ok, ${fails.length} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
