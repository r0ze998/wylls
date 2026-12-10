#!/usr/bin/env node
// fix-chips-plate — owner Q-LP84B-1 (a) and Q-LP85-1 (a) in the browser: headless Chromium (muted, and the game's own sound
// off) on the REAL Pages host name, dist/ routed in the browser (no socket; every other request refused and counted; only GET).
//
//   node fix-chips-plate-check.mjs [--dir dist] [--view 1440x900,1280x800,390x844,667x375] [--lang en,ja] [--shots DIR] [--nation 0]
//
// After joining (the village is the selected tile):
//   P1  (upright phone, Q-LP84B-1 (a)) the drawer is closed and the camera is moved so that the selected village's name
//       plate (map.selectedPlate(): the canvas plate as the last frame drew it) lies where the Travelers / Relations
//       group stood. A/B in the same page: with the plate reader switched off (main's rule) a button stands on the
//       plate; with it on, both buttons step off it (or hide), and each shown button answers a tap at its centre.
//   S1  (phones, before joining, where the buttons stand) a fake selected plate over the whole screen vs none: sideways
//       the plate is map — the buttons stand the same (unchanged rule); upright it is a taken box — no button stands.
//   D1  (desktop, Q-LP85-1 (a)) the group stands in the top row beside the "Playable demo" tag (1280 px and wider; narrower,
//       where the turn dial is near that home: both placed, at the home or low on the left — owner Q-VPR687-1 (a), ★ Q-FCP2-1).
//   D2  (desktop, LP85-6) Relations made as wide as "Relations · 1 fighting you" with the long tag: for 4 s the buttons
//       stand in the top rows (top < 150 px) or, when that home is refused, in the bottom-left corner / low on the left
//       (owner Q-VPR687-1 (a)); never mid-map; Relations never shown while Travelers is hidden (Travelers first).
// Always: no request off the host, no non-GET, no page error.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1440x900,1280x800,390x844,667x375' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
} });
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let oks = 0;
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};
// (the game's own sound off before the page starts, on top of --mute-audio: owner rule 2026-12-08 20:12)
const SILENT = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ on: false })); } catch { /* no storage */ } };

// in the page: the two buttons (box, shown, pressable at the centre), the tag, the selected plate
const STATE = () => {
  const m = globalThis.__wyllsMap;
  const one = id => {
    const e = document.getElementById(id);
    if (!e || e.hidden) return null;
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    const shown = e.classList.contains('placed') && cs.visibility !== 'hidden' && r.width > 0;
    const top = shown ? document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) : null;
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, shown, press: !!top && (top === e || e.contains(top)), on: top ? `${top.tagName}#${top.id}.${String(top.className).split(' ')[0]}` : null, text: e.textContent.replace(/\s+/g, ' ').trim() };
  };
  const te = document.getElementById('sample-tag'), tag = te?.getBoundingClientRect(), row = te?.closest('.search-row')?.getBoundingClientRect();
  // (the home's left edge: right of the tag, or of its search row when that ends later — the JA tag is shorter than its row)
  return { trav: one('demo-trav-list'), rel: one('demo-rel-btn'), tag: tag ? { l: tag.left, t: tag.top, r: Math.max(tag.right, row?.right ?? 0), b: tag.bottom } : null, plate: m?.selectedPlate?.() ?? null, sel: globalThis.__wyllsDemo.modules['fstate.mjs'].FS.selected ?? null };
};
const meets = (a, p) => !!a && !!p && a.shown && a.l < p.r && a.r > p.l && a.t < p.b && a.b > p.t;
const R = b => (b ? [b.l, b.t, b.r, b.b].map(Math.round).join(',') : '-');

const browser = await chromium.launch(muted({ headless: true }));
const me = Number(opt.nation);
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, upright = vw < 760 && vh >= vw, JA = lang === 'ja';
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(SILENT);
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    if (phone) {
      // S1 (before joining, where the buttons stand): a fake selected plate over the whole screen vs none. Sideways the
      // plate is map — the buttons stand the same; upright it is a taken box — no button can stand anywhere
      const pick = async plate => { await page.evaluate(b => { globalThis.__wyllsMap.selectedPlate = () => b; }, plate); await sleep(1300); return page.evaluate(STATE); };
      const none = await pick(null), all = await pick({ l: 0, t: 0, r: 9999, b: 9999 });
      await page.evaluate(() => { delete globalThis.__wyllsMap.selectedPlate; });
      const same = (a, b) => (!a?.shown && !b?.shown) || (!!a && !!b && a.shown === b.shown && Math.abs(a.l - b.l) < 2 && Math.abs(a.t - b.t) < 2);
      say(`  S1 none ${JSON.stringify({ trav: R(none.trav), t: none.trav?.shown, rel: R(none.rel), r: none.rel?.shown })} plate-everywhere ${JSON.stringify({ trav: R(all.trav), t: all.trav?.shown, rel: R(all.rel), r: all.rel?.shown })}`);
      if (upright) check(!!none.trav?.shown || !!none.rel?.shown, `${TAG} S1 before joining a button stands (the check is not empty)`);
      else say(`  (S1 ${TAG}: ${none.trav?.shown || none.rel?.shown ? 'a button stands' : 'no button stands sideways before joining (the main build too: logs/check-on-main-build.txt) — the comparison is of two hidden states; the node test covers the sideways rule'})`);
      if (upright) check(!all.trav?.shown && !all.rel?.shown, `${TAG} S1 upright: with the selected plate over everything no button stands (it is a taken box)`);
      else check(same(none.trav, all.trav) && same(none.rel, all.rel), `${TAG} S1 sideways: the selected plate is map — the buttons stand the same with it over the whole screen`);
      await sleep(800);
    }
    await page.locator('[data-act="pick-faction"]').nth(me).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    await page.evaluate(src => { globalThis.STATE_ = eval(src); }, `(${STATE.toString()})`);
    const sound = await page.evaluate(() => [localStorage.getItem('ps-ffx:v1'), localStorage.getItem('wylls-bgm:v1')].join(' '));
    check(/"muted":true/.test(sound) && /"on":false/.test(sound), `${TAG} the game's sound and music are off (${sound})`);

    if (upright) {
      // the drawer away (the village is under it), the village still selected
      await page.evaluate(() => { for (const b of document.querySelectorAll('[data-act="drawer-close"]')) if (b.getClientRects().length) { b.click(); break; } });
      await sleep(1200);
      let s0 = await page.evaluate(STATE);
      if (!s0.sel || !Number.isInteger(s0.sel.idx)) {
        await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, h = FS.holdings?.[0]; if (h) FS.selected = { kind: 'tile', p: h.p, q: h.q, idx: h.tile }; });
        await sleep(600); s0 = await page.evaluate(STATE);
      }
      say(`  start ${JSON.stringify({ trav: R(s0.trav), rel: R(s0.rel), plate: R(s0.plate), sel: s0.sel })}`);
      const target = s0.rel?.shown ? s0.rel : s0.trav;
      if (check(!!target?.shown, `${TAG} a button stands after closing the drawer (${R(target)})`)) {
        // move the camera: first the village to the middle, then its plate onto the button's place (the plate is drawn on
        // the canvas; a few rounds, as the tilt is not linear). The reader is OFF while moving, so the buttons hold still.
        await page.evaluate(() => { const m = globalThis.__wyllsMap; globalThis.__fcpReal = m.selectedPlate; m.selectedPlate = () => null; });
        await sleep(700);
        // (a little above the button's middle: the map keeps its labels clear of the HUD below, so the plate meets the button's upper half)
        const want = { x: (target.l + target.r) / 2, y: target.t - 2 };
        let lastGap = Infinity;
        for (let k = 0; k < 6; k++) {
          const moved = await page.evaluate(w => {
            const m = globalThis.__wyllsMap, p = globalThis.__fcpReal.call(m);
            if (!p) return null;
            const v = m.cam.view, cx = (p.l + p.r) / 2, cy = (p.t + p.b) / 2;
            const a = m.unproject(cx, cy, { logical: true }), b = m.unproject(w.x, w.y, { logical: true });
            m.setView({ x: v.x + (a.x - b.x), y: v.y + (a.y - b.y), zoom: v.zoom }, { ms: 0 });
            return [Math.hypot(cx - w.x, cy - w.y)];
          }, want);
          await sleep(500);
          if (moved === null || moved[0] < 8 || moved[0] > lastGap - 4) break;
          lastGap = moved[0];
        }
        await sleep(900);
        const off = await page.evaluate(STATE);
        const plateNow = await page.evaluate(() => globalThis.__fcpReal.call(globalThis.__wyllsMap));
        say(`  reader off (main's rule) ${JSON.stringify({ trav: R(off.trav), rel: R(off.rel), plate: R(plateNow) })}`);
        check(!!plateNow, `${TAG} the selected village's plate is drawn (${R(plateNow)})`);
        await shot(upright ? 'p1-off' : 's1-off');
        const onPlateOff = meets(off.trav, plateNow) || meets(off.rel, plateNow);
        if (upright) check(onPlateOff, `${TAG} P1 control: with the plate reader off a button stands on the plate (LP84-7 as on main)`);
        // the reader back on
        await page.evaluate(() => { delete globalThis.__wyllsMap.selectedPlate; });
        await sleep(1200);
        const on = await page.evaluate(STATE);
        say(`  reader on ${JSON.stringify({ trav: R(on.trav), rel: R(on.rel), plate: R(on.plate), tShown: on.trav?.shown, rShown: on.rel?.shown, compact: on.trav?.text })}`);
        if (upright) {
          check(!!on.plate, `${TAG} P1 map.selectedPlate() answers (${R(on.plate)})`);
          check(!meets(on.trav, on.plate) && !meets(on.rel, on.plate), `${TAG} P1 neither button stands on the selected village's plate (trav ${R(on.trav)} rel ${R(on.rel)} plate ${R(on.plate)})`);
          for (const [n, b] of [['Travelers', on.trav], ['Relations', on.rel]]) if (b?.shown) check(b.press, `${TAG} P1 ${n} answers a tap at its centre (${b.on})`);
          check(!!on.trav?.shown || !!on.rel?.shown, `${TAG} P1 the buttons found another place (not both hidden)`);
          await shot('p1-on');
        } else {
          const same = (a, b) => (!a?.shown && !b?.shown) || (!!a && !!b && a.shown === b.shown && Math.abs(a.l - b.l) < 2 && Math.abs(a.t - b.t) < 2);
          check(same(on.trav, off.trav) && same(on.rel, off.rel), `${TAG} S1 sideways the plate is map: the buttons did not move for it (trav ${R(off.trav)}→${R(on.trav)} rel ${R(off.rel)}→${R(on.rel)}; on the plate: ${onPlateOff})`);
          await shot('s1-on');
        }
      }
    } else if (!phone) {
      const s = await page.evaluate(STATE);
      say(`  D1 ${JSON.stringify({ trav: R(s.trav), rel: R(s.rel), tag: R(s.tag) })}`);
      // (fix-chips-plate2, owner Q-VPR687-1 (a), r0ze 2026-12-10 18:02) off the home the buttons stand in the bottom-left corner
      //  (★ Q-FCP2-1, not an owner decision yet: or, while the village bar covers it, low on the left) — never in the middle of the
      //  map, never hidden for good, and Relations never without Travelers
      const VW = page.viewportSize().width, VH = page.viewportSize().height;
      const zone = b => (b.t < 150 ? 'home' : b.l < 470 && b.t > VH * 0.5 ? 'low' : 'mid');
      const zones = l => l.flatMap(x => [x.trav, x.rel]).filter(b => b?.shown).map(zone);
      const first = l => l.every(x => !x.rel?.shown || !!x.trav?.shown);
      if (VW >= 1280) {
        check(!!s.trav?.shown && !!s.tag && Math.abs(s.trav.l - (s.tag.r + 8)) <= 1 && s.trav.t < s.tag.b && s.trav.b > s.tag.t, `${TAG} D1 Travelers stands in the top row right of the tag (and its row) (${R(s.trav)} tag ${R(s.tag)})`);
        check(!!s.rel?.shown && s.rel.t < 150, `${TAG} D1 Relations stands with it at the top (${R(s.rel)})`);
      } else {
        check(!!s.trav?.shown && !!s.rel?.shown, `${TAG} D1 (the dial is near the home) both buttons are placed, not hidden (trav ${R(s.trav)} rel ${R(s.rel)} tag ${R(s.tag)})`);
        check(zones([s]).every(z => z !== 'mid'), `${TAG} D1 at the home or low on the left, not mid-map (${zones([s]).join(',')})`);
      }
      for (const [n, b] of [['Travelers', s.trav], ['Relations', s.rel]]) if (b?.shown) check(b.press, `${TAG} D1 ${n} answers a click at its centre (${b.on})`);
      await shot('d1');
      // D2: LP85-6's widths — the tag with "clock x50", Relations "· 1 fighting you" — held for 4 s
      await page.evaluate(() => { const st = document.createElement('style'); st.id = 'fcp-wide'; st.textContent = '#demo-rel-btn{min-width:205px}#sample-tag{min-width:283px}'; document.head.appendChild(st); });
      const log = [];
      for (let i = 0; i < 16; i++) { await sleep(250); log.push(await page.evaluate(STATE)); }
      const tops = log.flatMap(x => [x.trav, x.rel]).filter(b => b?.shown).map(b => Math.round(b.t));
      const last = log.at(-1);
      say(`  D2 last ${JSON.stringify({ trav: R(last.trav), rel: R(last.rel), tag: R(last.tag) })} tops ${[...new Set(tops)].join(',')}`);
      check(zones(log).every(z => z !== 'mid'), `${TAG} D2 for 4 s no button stands mid-map: the top rows, or the corner / low on the left (zones ${[...new Set(zones(log))].join(',')}; max top ${Math.max(0, ...tops)})`);
      check(first(log), `${TAG} D2 Travelers first: Relations is never shown while Travelers is hidden (${log.filter(x => x.rel?.shown && !x.trav?.shown).length} samples)`);
      check(log.filter(x => x.trav?.shown).length >= 12, `${TAG} D2 Travelers is shown (${log.filter(x => x.trav?.shown).length}/16 samples)`);
      for (const [n, b] of [['Travelers', last.trav], ['Relations', last.rel]]) if (b?.shown) check(b.press, `${TAG} D2 ${n} answers a click at its centre (${b.on})`);
      await shot('d2');
      await page.evaluate(() => document.getElementById('fcp-wide')?.remove());
      // D3: the camera far from home (a march followed, the home pointer up): 4 s, never mid-map
      await page.evaluate(() => { const m = globalThis.__wyllsMap, v = m.cam.view; m.setView({ x: v.x + 900, y: v.y + 500, zoom: v.zoom }, { ms: 0 }); });
      const log3 = [];
      for (let i = 0; i < 16; i++) { await sleep(250); log3.push(await page.evaluate(() => ({ ...STATE_(), ptr: !!document.querySelector('.home-pointer') }))); }
      const tops3 = log3.flatMap(x => [x.trav, x.rel]).filter(b => b?.shown).map(b => Math.round(b.t));
      say(`  D3 last ${JSON.stringify({ trav: R(log3.at(-1).trav), rel: R(log3.at(-1).rel), shown: log3.at(-1).trav?.shown, pointer: log3.at(-1).ptr })} tops ${[...new Set(tops3)].join(',')}`);
      check(zones(log3).every(z => z !== 'mid') && first(log3), `${TAG} D3 camera away from home: no button mid-map, Travelers first (zones ${[...new Set(zones(log3))].join(',')}; max top ${Math.max(0, ...tops3)})`);
      await shot('d3');
    }
    check(!problems.length, `${TAG} no page error (${problems.join(' | ').slice(0, 300)})`);
  } catch (e) { check(false, `${TAG} ${e.message.split('\n')[0]}`); await shot('error'); }
  await ctx.close();
}
await browser.close();
check(!offsite.length, `no request off the host / no non-GET (${offsite.slice(0, 3).join(' ')})`);
say(`\n${oks} ok, ${fails.length} failed`);
for (const f of fails) say(`  FAIL ${f}`);
process.exit(fails.length ? 1 : 0);
