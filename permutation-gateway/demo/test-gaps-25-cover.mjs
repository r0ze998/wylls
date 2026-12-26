#!/usr/bin/env node
// test-gaps-25 (#408 fix-loop43 + fix-408b, verify-pr408b): the walletless demo's LOAD COVER, held up in a real browser.
//
// What PR CI did not see: smoke-steady.mjs S0 watches the Travelers/Relations buttons and the camp markers only by TIMING
// (nothing appears after the cover goes) — a run where the cover goes late or early can pass or fail by chance, and
// nothing in CI ever taps the cover: verify-pr408b's tap probe (taps on the cover never reach the page) was its own
// script. Here the build's own cover is HELD up (its watcher is told it is watched, so src/loadcover.mjs never lifts it,
// and the inline 9 s removal / CSS 9 s animation are switched off on that one element; its style, its pointer-events,
// its place in the page are the build's), then:
//
//   A  look-through (390x844 and 1440x900, where the buttons have a slot): with the cover STILL UP, the Travelers button,
//      the Relations button and at least one camp marker are placed (shown, not `visibility:hidden`). Their placement
//      hit tests (travelhud.mjs mapUnder, the same mapUnder in relhud.mjs, camphud.mjs topUnderCover) must look through
//      the cover: revert any one and that overlay never shows while the cover stands → red, every run (no timing).
//   B  taps on the cover (8 runs: 375x667, 390x844, 667x375 phones with touch, 1440x900 mouse × EN/JA): at the Travelers
//      button, the Relations button, a camp marker, a nation banner, the map's centre (and the sideways notice's
//      "Continue" button at 667x375) the topmost element is the cover; a tap (touch) or click (mouse) at each, a drag over
//      the map and (mouse) a wheel: every input event's target is the cover, no panel opens, no nation is chosen, the
//      drawer and the map's camera do not change, the sideways notice stays.
//   C  control (the same run): the cover taken away by hand, the same taps DO reach the page — the nation banner is
//      chosen, the Travelers button opens its panel, "Continue sideways anyway" goes on sideways. So B cannot pass on
//      dead targets: a cover that lets taps through (pointer-events none) or stands under the page is red in B.
//   every run: nothing signed but the load-time Ed25519 preflight (counted as smoke.mjs counts it), no private key, no
//   request off the site, no non-GET, no page / console error.
//
// The bundle is opened at the real Pages host name (dist-pages routed in the browser: no server, no socket).
//   node test-gaps-25-cover.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--parallel 2]
//                               [--view 375x667,390x844,667x375,1440x900] [--lang en,ja]
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, parallel: { type: 'string', default: '2' },
  view: { type: 'string', default: '375x667,390x844,667x375,1440x900' }, lang: { type: 'string', default: 'en,ja' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
// the sizes where the Travelers / Relations buttons have a slot over free map (verify-pr408b: at 375x667 and 667x375 the
// sheet takes it and they stay hidden, cover or not)
const SLOT = new Set(['390x844', '1440x900']);
export const HOLD_MS = 20_000;

// ------------------------------------------------------------------ the bundle at origin + prefix (smoke.mjs routedHost)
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
// signatures: the load-time Ed25519 test (seed 0x07, fixed text) counted apart from every other (smoke.mjs, test-gaps-22)
function countSigns() {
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
}
// in the page from its first script: hold the build's cover (the watcher sees `data-watched` and leaves it; the inline
// script's remove() and the 9 s CSS animation are off for this element only), and log every input event's target
function holdCover() {
  const H = globalThis.__tg25 = { held: false, events: [], log: false };
  const hold = c => {
    if (H.held || !c) return; H.held = true;
    c.dataset.watched = '1';                         // src/loadcover.mjs startLoadCover: "watched" → it does nothing
    c.remove = () => {};                              // the inline script's setTimeout(c.remove(), 9000)
    c.style.animation = 'none';                       // the CSS fallback that hides it after 9 s
  };
  new MutationObserver((_, ob) => { const c = document.getElementById('demo-cover'); if (c) { hold(c); ob.disconnect(); } }).observe(document, { childList: true, subtree: true });
  H.lift = () => { const c = document.getElementById('demo-cover'); if (c) Element.prototype.remove.call(c); document.getElementById('demo-cover-css')?.remove(); };
  for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
    addEventListener(ev, e => {
      if (!H.log) return;
      const t = e.target, inC = !!t?.closest?.('#demo-cover');
      H.events.push(inC ? `${ev}:cover` : `${ev}:${t?.id || t?.className?.baseVal || t?.className || t?.tagName || t}`);
    }, true);
  }
}

/** One browser context: its checks are collected and printed together (runs go in parallel). */
const placedRuns = [];
async function run(browser, { name, lang, w, h, touch, slot }) {
  const lines = [], fails = [];
  let oks = 0;
  const check = (ok, what) => { lines.push(`${ok ? 'ok  ' : 'FAIL'} [${name}] ${what}`); if (ok) oks++; else fails.push(`[${name}] ${what}`); return ok; };
  const say = what => lines.push(`     [${name}] ${what}`);
  const view = touch ? { viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: h } };
  const context = await browser.newContext({ ...view, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  await context.addInitScript(holdCover);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  // (the host's audio device, not the page: a Mac with no output device logs this from the music bed's AudioContext)
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  try {
    await page.goto(`${o}${pre}frontier/index.html?lang=${lang}`, { waitUntil: 'domcontentloaded' });
    check(await page.evaluate(() => globalThis.__tg25.held && !!document.getElementById('demo-cover')), 'the build\'s load cover is in the page and held up');

    // ---- the page under the held cover reads its record, draws the picker and the map, and rests (camera still)
    const ready = await page.waitForFunction(() => {
      const FS = globalThis.__wyllsDemo?.modules?.['fstate.mjs']?.FS, cam = globalThis.__wyllsMap?.cam;
      return !!FS?.playReady && !!document.querySelector('#panel [data-act="pick-faction"]') && !!cam?.drawn && !cam.moving && !globalThis.__wyllsMap?.reachFly;
    }, null, { timeout: HOLD_MS, polling: 100 }).then(() => true, () => false);
    check(ready, 'under the held cover the page reads its record, shows the nation picker and its camera comes to rest');
    // (infinite-zoomout, owner r0ze 2026-12-13: the walletless demo's camera is regional — its opening shows a slice of the
    //  battlefield, never the whole world — so the picker's view may hold no camp at all where the map is uncovered (main's
    //  whole-world opening always held all 18). Then, and only then, the camera is placed as the page's own opening places
    //  it (setView, auto) with the nearest camp in the middle of the uncovered part, and comes to rest — still under the
    //  held cover. A judges the same thing as before: a marker placed while the cover stands, by the look-through hit test)
    // (fix-tg25-cover: every overlay is judged where it RESTS — 20 painted frames with the same layout AND the same
    //  shown/hidden state of what will be tapped. Read earlier, a camp marker could count as "placed" in a frame before
    //  the goal card / the Travelers–Relations group settled over it (camphud.mjs drops a tent wherever the map is not on
    //  top: by design), and B then found no camp to tap — main CI red at 390x844 JA since #719)
    const shownJs = `(s => { const e = document.querySelector(s); return !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; })`;
    const A = { trav: '#demo-trav-list', rel: '#demo-rel-btn', camp: '#demo-camps > .demo-camp' };
    const rest = () => page.evaluate(async js => { // 20 painted frames with the same layout of what will be tapped
      const sh = eval(js);
      const key = () => ['#demo-trav-list', '#demo-rel-btn', '#demo-camps > .demo-camp', '#panel [data-act="pick-faction"]', '#demo-goal'].map(s => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return '-'; const r = e.getBoundingClientRect(); return `${r.left|0},${r.top|0},${r.width|0},${r.height|0},${sh(s) ? 1 : 0}`; }).join('|') + JSON.stringify(globalThis.__wyllsMap?.cam?.drawn ?? null);
      let k = key(), n = 0; const t0 = performance.now();
      while (n < 20 && performance.now() - t0 < 6000) { await new Promise(r => requestAnimationFrame(r)); const k2 = key(); n = k2 === k ? n + 1 : 0; k = k2; }
    }, shownJs);
    const readPlaced = () => page.evaluate(([js, A]) => { const sh = eval(js); return Object.fromEntries(Object.entries(A).map(([k, s]) => [k, sh(s)])); }, [shownJs, A]);
    // (infinite-zoomout, owner r0ze 2026-12-13: the walletless demo's camera is regional — its opening shows a slice of the
    //  battlefield, never the whole world — so the picker's view may hold no camp at all where the map is uncovered (main's
    //  whole-world opening always held all 18). Then, and only then, the camera is placed as the page's own opening places
    //  it (setView, auto) with the nearest camp on a point of the uncovered strip where the map itself is on top (not under
    //  the goal card, the Travelers / Relations group, the top bar or the sheet — fix-tg25-cover: the strip's bare middle
    //  was under the goal card at 390x844 EN, so the placed camp was never shown, verify-infinite-zoomout-delta F-2), and
    //  comes to rest — still under the held cover. A judges the same thing as before: a marker placed while the cover
    //  stands, by the look-through hit test)
    if (slot) {
      await page.waitForFunction(([js, A]) => { const sh = eval(js); return sh(A.trav) && sh(A.rel); }, [shownJs, A], { timeout: 8000, polling: 'raf' }).catch(() => {});
      await rest();
      const tried = [];
      for (let i = 0; i < 4 && !(await readPlaced()).camp; i++) {
        const moved = await page.evaluate(async tried => {
          const m = globalThis.__wyllsMap, D = globalThis.__wyllsDemo;
          if (!m?.regionPoint || !m.canvas) return null;
          const live = await D.world(), rec = live?.camps?.(), camps = rec?.v === 1 && Array.isArray(rec.camps) ? rec.camps.filter(c => c.up) : [];
          const G = D.modules['fgeo.mjs'], M = D.modules['../map.mjs'];
          if (!camps.length || !G || !M) return null;
          // the map on top at (x, y), looking through the cover and the map's own marker layers (camphud.mjs's test)
          const skip = e => e.closest?.('#demo-cover, #demo-camps, #demo-travelers');
          const bare = (x, y) => document.elementsFromPoint(x, y).find(e => !skip(e)) === m.canvas;
          const panel = document.getElementById('panel')?.getBoundingClientRect(), bottom = panel && panel.top > 160 ? panel.top : innerHeight;
          const mid = { x: innerWidth / 2, y: (160 + bottom) / 2 }, pts = [];
          for (let y = 150; y < bottom - 24; y += 8) for (let x = 24; x < innerWidth - 24; x += 8) {
            if (tried.some(t => Math.hypot(t.x - x, t.y - y) < 40)) continue;
            // the tent's box (24×20 over the point, its count under it) all on bare map, with a margin
            if ([[0, -8], [-18, -24], [18, -24], [-18, 8], [18, 8], [0, 14]].every(([dx, dy]) => bare(x + dx, y + dy))) pts.push({ x, y });
          }
          if (!pts.length) return null;
          const at = pts.sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0];
          const aim = m.unproject(at.x, at.y, { logical: true }), v = m.cam.view;
          const w = camps.map(c => { const h = G.tileHex(c.p, c.q, c.tile); return M.project(h.q, h.r); }).sort((a, b) => Math.hypot(a.x - aim.x, a.y - aim.y) - Math.hypot(b.x - aim.x, b.y - aim.y))[0];
          m.setView({ x: v.x + w.x - aim.x, y: v.y + w.y - aim.y, zoom: v.zoom }, { auto: true });
          return at;
        }, tried);
        if (!moved) break;
        tried.push(moved);
        say(`    (the regional opening holds no camp marker where the map is uncovered: the camera placed on the nearest camp at the bare map point ${moved.x},${moved.y}, as an opening places it)`);
        await page.waitForFunction(() => !globalThis.__wyllsMap?.cam?.moving, null, { timeout: 5000, polling: 100 }).catch(() => {});
        await rest();
      }
    }
    // (the buttons settle in their slot ~0.75 s after load: wait for every overlay where it belongs, then for it to rest)
    let placed = {};
    if (slot) {
      await page.waitForFunction(([js, A]) => { const sh = eval(js); return Object.values(A).every(s => sh(s)); }, [shownJs, A], { timeout: 8000, polling: 'raf' }).catch(() => {});
      await rest();
      placed = await readPlaced();
      // A (judged after C's lift below): what is placed once the cover goes must already be placed while it stands
      const still = await page.evaluate(() => !!document.getElementById('demo-cover') && getComputedStyle(document.getElementById('demo-cover')).visibility !== 'hidden');
      check(still, 'A the cover still stands while the overlays are read');
      say(`A placed under the cover: ${Object.entries(placed).map(([k, v]) => `${k} ${v ? 'yes' : 'no'}`).join(', ')}`);
    } else await rest();

    // ---- B: taps on the cover
    const before = await page.evaluate(() => {
      // (a target whose middle is off the screen has no point to tap: null — fix-tg25-cover, "on screen" is judged, not assumed)
      const c = e => { if (!e || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') return null; const r = e.getBoundingClientRect(), p = [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; return p[0] >= 0 && p[0] < innerWidth && p[1] >= 0 && p[1] < innerHeight ? p : null; };
      const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, cam = globalThis.__wyllsMap?.cam?.drawn;
      const banner = [...document.querySelectorAll('#panel [data-act="pick-faction"]')].find(e => { const p = c(e); return p && p[0] > 0 && p[0] < innerWidth && p[1] > 0 && p[1] < innerHeight; });
      const up = document.querySelector('#demo-upright [data-du="go"]');
      return {
        pts: { trav: c(document.getElementById('demo-trav-list')), rel: c(document.getElementById('demo-rel-btn')), camp: c(document.querySelector('#demo-camps > .demo-camp')), banner: c(banner), up: c(up), map: [Math.round(innerWidth / 2), Math.round(innerHeight / 2)] },
        bannerF: banner?.dataset.f ?? null,
        faction: FS.joinDraft?.faction ?? null, pressed: [...document.querySelectorAll('[data-act="pick-faction"][aria-pressed="true"]')].map(e => e.dataset.f),
        drawer: document.body.dataset.drawer ?? '', panel: document.getElementById('panel')?.dataset.kind ?? '',
        cam: cam ? [cam.x, cam.y, cam.zoom] : null, sideways: document.body.classList.contains('dpl-sideways-ok'), upright: !!c(document.getElementById('demo-upright')),
      };
    });
    const pts = Object.entries(before.pts).filter(([, p]) => p);
    say(`targets under the cover: ${pts.map(([k, p]) => `${k}@${p}`).join(' ')}`);
    if (slot) check(['banner', 'map'].every(k => before.pts[k]) && ['trav', 'rel', 'camp'].every(k => !placed[k] || before.pts[k]), 'B every target is on screen to tap (the placed overlays, a banner, the map)');
    else check(!!before.pts.banner || !!before.pts.up, 'B a nation banner or the sideways notice is on screen to tap');
    if (w === 667) check(before.upright && !!before.pts.up, 'B sideways: the page\'s "turn your phone upright" notice stands under the cover');
    const tops = await page.evaluate(pts => pts.map(([k, [x, y]]) => [k, !!document.elementFromPoint(x, y)?.closest?.('#demo-cover')]), pts);
    check(tops.every(([, c]) => c), `B the cover is the topmost element at every target (${tops.filter(([, c]) => !c).map(([k]) => k).join(', ') || 'all'})`);
    await page.evaluate(() => { globalThis.__tg25.events = []; globalThis.__tg25.log = true; });
    for (const [, [x, y]] of pts) { if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); await sleep(60); }
    await page.mouse.move(w / 2, h / 2); await page.mouse.down(); await page.mouse.move(w / 2 + 80, h / 2 + 50, { steps: 6 }); await page.mouse.up();
    if (!touch) { await page.mouse.move(w / 2, h / 2); await page.mouse.wheel(0, -500); }
    await sleep(500);
    const after = await page.evaluate(() => {
      const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, cam = globalThis.__wyllsMap?.cam?.drawn, ev = globalThis.__tg25.events;
      globalThis.__tg25.log = false;
      const open = id => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; };
      return {
        cover: !!document.getElementById('demo-cover'), events: ev.length, outside: ev.filter(e => !e.endsWith(':cover')),
        faction: FS.joinDraft?.faction ?? null, pressed: [...document.querySelectorAll('[data-act="pick-faction"][aria-pressed="true"]')].map(e => e.dataset.f),
        travOpen: open('demo-trav-panel'), relOpen: open('demo-rel-panel'), drawer: document.body.dataset.drawer ?? '', panel: document.getElementById('panel')?.dataset.kind ?? '',
        cam: cam ? [cam.x, cam.y, cam.zoom] : null, sideways: document.body.classList.contains('dpl-sideways-ok'),
      };
    });
    check(after.cover, 'B the cover still stands after the taps');
    check(after.events >= pts.length * 2 && after.outside.length === 0, `B every input event landed on the cover (${after.events} events, outside: ${after.outside.slice(0, 6).join(' ') || 'none'})`);
    check(after.faction === before.faction && JSON.stringify(after.pressed) === JSON.stringify(before.pressed), `B no nation was chosen (draft ${before.faction} → ${after.faction}, pressed [${after.pressed}])`);
    check(!after.travOpen && !after.relOpen, `B no Travelers / Relations panel opened (${after.travOpen ? 'travelers ' : ''}${after.relOpen ? 'relations' : ''})`);
    check(after.drawer === before.drawer && after.panel === before.panel, `B the drawer / panel did not change ("${before.drawer}"/${before.panel} → "${after.drawer}"/${after.panel})`);
    check(JSON.stringify(after.cam) === JSON.stringify(before.cam), `B the map's camera did not move (${JSON.stringify(before.cam)} → ${JSON.stringify(after.cam)})`);
    check(after.sideways === before.sideways, `B the sideways choice did not change (${before.sideways} → ${after.sideways})`);

    // ---- C: control — the cover taken away, the same taps reach the page
    await page.evaluate(() => globalThis.__tg25.lift());
    await sleep(150);
    if (slot) {
      // A: nothing comes only once the cover is gone (CI's Linux fonts leave 390x844 EN no slot for the buttons, cover
      //    or not: a button hidden both under the cover and after it is fine; one shown only after it is the D-1 pop-in)
      await sleep(1500);
      const later = await page.evaluate(([js, A]) => { const sh = eval(js); return Object.fromEntries(Object.entries(A).map(([k, s]) => [k, sh(s)])); }, [shownJs, A]);
      const what = { trav: 'the Travelers button (travelhud.mjs mapUnder looks through the cover)', rel: 'the Relations button (relhud.mjs, the same mapUnder)', camp: 'the camp markers (camphud.mjs topUnderCover)' };
      for (const k of Object.keys(A)) check(!later[k] || placed[k], `A ${what[k]}: ${later[k] ? 'shown after the cover goes, ' : 'not shown after it either, '}${placed[k] ? 'already placed while it stood' : 'not placed while it stood'}`);
      placedRuns.push(placed);
    }
    if (before.pts.up) {
      if (touch) await page.touchscreen.tap(...before.pts.up); else await page.mouse.click(...before.pts.up);
      await sleep(400);
      check(await page.evaluate(() => document.body.classList.contains('dpl-sideways-ok')), 'C without the cover, the same tap on "Continue sideways anyway" goes on sideways');
    } else {
      if (slot && before.pts.trav) {   // (no button: A and B already failed above)
        if (touch) await page.touchscreen.tap(...before.pts.trav); else await page.mouse.click(...before.pts.trav);
        await sleep(400);
        const opened = await page.evaluate(() => { const e = document.getElementById('demo-trav-panel'); return !!e && !e.hidden && e.getClientRects().length > 0; });
        check(opened, 'C without the cover, the same tap on the Travelers button opens its panel');
        if (opened) { if (touch) await page.touchscreen.tap(...before.pts.trav); else await page.mouse.click(...before.pts.trav); await sleep(300); }
      }
      const p = await page.evaluate(f => { const e = document.querySelector(`#panel [data-act="pick-faction"][data-f="${f}"]`); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; }, before.bannerF);
      if (p) { if (touch) await page.touchscreen.tap(...p); else await page.mouse.click(...p); }
      await sleep(500);
      const chosen = await page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.joinDraft?.faction ?? null);
      check(p && String(chosen) === String(before.bannerF), `C without the cover, a tap on the nation banner chooses it (banner ${before.bannerF} → draft ${chosen})`);
    }
    const signs = await page.evaluate(() => [globalThis.__smokeSigns ?? 0, globalThis.__smokePreflight ?? 0, globalThis.__smokeOtherKeys ?? []]);
    check(signs[0] === 0 && signs[1] <= 1 && signs[2].length === 0, `nothing signed but the load-time preflight (other ${signs[0]}, preflight ${signs[1]}, keys ${signs[2].join(',') || 'none'})`);
    check(offsite.length === 0, `no request off the site, no non-GET (${offsite.slice(0, 3).join(' ')})`);
    check(problems.length === 0, `no page / console error ${[...new Set(problems)].slice(0, 3).join(' | ')}`);
  } catch (e) {
    check(false, `run threw: ${e?.stack ?? e}`);
  } finally {
    await context.close();
  }
  return { lines, fails, oks };
}

const RUNS = [];
for (const v of opt.view.split(',').filter(Boolean)) for (const lang of opt.lang.split(',').filter(Boolean)) {
  const [w, h] = v.split('x').map(Number);
  RUNS.push({ name: `${v} ${lang}`, lang, w, h, touch: w < 1000, slot: SLOT.has(v) });
}
const browser = await chromium.launch(muted());
const results = [];
const par = Math.max(1, Number(opt.parallel) || 1);
for (let i = 0; i < RUNS.length; i += par) results.push(...await Promise.all(RUNS.slice(i, i + par).map(r => run(browser, r))));
await browser.close();
for (const r of results) console.log(r.lines.join('\n'));
// (A cannot pass on hidden: each overlay must have been placed under the cover in at least one run with a slot)
const fails = results.flatMap(r => r.fails);
let oks = results.reduce((a, r) => a + r.oks, 0);
if (RUNS.some(r => r.slot)) for (const [k, label] of [['trav', 'the Travelers button'], ['rel', 'the Relations button'], ['camp', 'a camp marker']]) {
  const n = placedRuns.filter(p => p[k]).length, ok = n > 0;
  console.log(`${ok ? 'ok  ' : 'FAIL'} A ${label} was placed under the cover in ${n} of ${placedRuns.length} run(s) with a slot (at least one)`);
  if (ok) oks++; else fails.push(`A ${label} placed under the cover in no run`);
}
console.log(`\ntest-gaps-25-cover: ${oks} ok, ${fails.length} FAIL (${RUNS.length} runs)`);
if (fails.length) { console.log(fails.map(f => `  FAIL ${f}`).join('\n')); process.exit(1); }
