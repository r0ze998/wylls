#!/usr/bin/env node
// fix-lp81 — loop-play81's findings in the browser: headless Chromium (muted, and the game's own sound off) on the REAL
// Pages host name, dist/ routed in the browser (no socket; every other request refused and counted; only GET).
// The council that chose nobody is DRESSED onto the world's goal record (as fix-0730-ui-check.mjs) instead of ~90 turns.
//
//   node fix-lp81-check.mjs [--dir dist] [--view 390x844,667x375,1440x900] [--lang en,ja] [--shots DIR] [--nation 0]
//
//   N1  (LP81-1, Q-LP81-1 ★a) a phone, the goal card OPEN, a council chooses NOBODY: the page's small banner comes after
//       the turn banner, under the dial, not on the open goal card, says "World council: nobody chosen" and why; the path
//       effects' big banner does not play; no notice with the count ("→ nobody chosen")
//   N2  a desktop: as before — no page banner; the effects' banner "World council — nobody chosen" and the notice
//   L1  (LP81-2) a lake tile's card: "A Farm beside it Food +2, a Mint Gold +1" / 「となりの農場は食料 +2、造幣所は金 +1」
//   W1  (LP81-3) Effects off: the weather's stats() say mode "off", tiles 0, marks 0 (and "full" with tiles again after)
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
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '390x844,667x375,1440x900' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
  only: { type: 'string', default: 'N1,N2,L1,W1' },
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

// (the game's own sound off before the page starts, on top of --mute-audio: owner rule 2026-12-08 20:12)
const SILENT = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ on: false })); } catch { /* no storage */ } };
const meet = (a, b) => (a && b ? Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)) : 0);
const R = r => (r ? `[${Math.round(r.l)},${Math.round(r.t)}]–[${Math.round(r.r)},${Math.round(r.b)}]` : 'none');

const browser = await chromium.launch(muted({ headless: true }));
const me = Number(opt.nation), only = new Set(opt.only.split(','));
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, JA = lang === 'ja';
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.addInitScript(SILENT);
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const look = () => page.evaluate(() => {
    const box = el => { const r = el?.getClientRects?.().length ? el.getBoundingClientRect() : null; return r && r.width > 0 && r.height > 0 ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; };
    const cb = document.getElementById('demo-council'), card = document.getElementById('demo-goal');
    const toll = [...document.querySelectorAll('.bell-toll, #bell-toll')].find(e => box(e) && Number(getComputedStyle(e).opacity) > 0.05);
    const said = [...document.querySelectorAll('#feed > *')].map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(s => /nobody chosen|だれも選ばれず/.test(s));
    const fxb = [...document.querySelectorAll('.fx-banner')].filter(e => box(e) && !e.closest('#bell-toll')).map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(s => /World council|世界会議/.test(s));
    return { up: !!cb && !cb.hidden && !!box(cb), cls: cb?.className ?? '', text: cb && !cb.hidden ? cb.innerText.replace(/\s+/g, ' ') : '', cb: box(cb), dial: box(document.querySelector('.dial')), card: box(card), folded: !!card?.classList.contains('folded'), body: box(card?.querySelector('.dg-body')), race: box(card?.querySelector('.dg-race')), toll: box(toll), said, fxb, vw: innerWidth, vh: innerHeight };
  });
  const dress = (fn, bell = null) => page.evaluate(`globalThis.__flp81Dress = ${fn}; ${bell === null ? '' : `globalThis.__flp81Log.push({ kind: 'session', bell: ${bell}, chosen: null, streak: 0, votes: { 0: 1, 2: 1, 3: 1 } });`}`);
  // a council that chose nobody: 2 votes for one nation (3 needed)
  const nobody = bell => `g => (g.diplomacy ? { ...g, diplomacy: { ...g.diplomacy, sessions: [...(g.diplomacy.sessions ?? []).filter(x => x.bell < ${bell}), { bell: ${bell}, chosen: null, streak: 0, total: [0, 2, 1, 0, 0, 0] }], streak: null } } : g)`;
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(me).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(2500);
    for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) {
      await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600);
    }
    const sound = await page.evaluate(() => [localStorage.getItem('ps-ffx:v1'), localStorage.getItem('wylls-bgm:v1')].join(' '));
    check(/"muted":true/.test(sound) && /"on":false/.test(sound), `${TAG} the game's sound and music are off (${sound})`);
    await page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; P.draw = function (...a) { globalThis.__flp81Map = this; return d.apply(this, a); }; });
    await sleep(800);

    // ---- L1: a lake tile's card (the nearest lake to the player's village, selected by a press in the middle of the view)
    if (only.has('L1') && !phone) {
      const lake = await page.evaluate(async () => {
        const live = await globalThis.__wyllsDemo.world(), v = live.summary().me?.village, G = globalThis.__wyllsDemo.modules['fgeo.mjs'];
        if (!v) return null;
        const h = G.tileHex(v[0], v[1], v[2]);
        let best = null;
        for (let dq = -6; dq <= 6; dq++) for (let dr = -6; dr <= 6; dr++) {
          const d = Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)); if (!d || d > 6) continue;
          const l = G.locate(h.q + dq, h.r + dr), pv = live.province(l.p, l.q);
          if (pv?.terrain?.[l.idx] === 5 && (!best || d < best.d)) best = { q: h.q + dq, r: h.r + dr, d };
        }
        return best;
      });
      check(!!lake, `${TAG} L1 a lake tile near the player's village (${JSON.stringify(lake)})`);
      if (lake) {
        await page.evaluate(([q, r]) => { const w = globalThis.__wyllsDemo.modules['../map.mjs'].project(q, r); globalThis.__flp81Map.setView({ x: w.x, y: w.y, zoom: 1.2 }, { ms: 0 }); }, [lake.q, lake.r]);
        await sleep(1500);
        await page.mouse.click(vw / 2, vh / 2); await sleep(1200);
        const txt = await page.evaluate(() => [...document.querySelectorAll('.chip, [class*="chip"]')].map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(s => /Lake:|湖：/.test(s)).join(' | '));
        await shot('l1-lake-card');
        const want = JA ? 'となりの農場は食料 +2、造幣所は金 +1' : 'A Farm beside it Food +2, a Mint Gold +1';
        check(txt.includes(want), `${TAG} L1 the lake card says the units: "${txt.slice(0, 200)}"`);
        await page.keyboard.press('Escape'); await sleep(500);
        for (let i = 0; i < 3; i++) { const b = page.locator('[data-act="drawer-close"]:visible, [data-act="hand-close"]:visible').first(); if (!(await b.count())) break; await b.click({ timeout: 2000 }).catch(() => {}); await sleep(250); }
      }
    }

    // ---- W1: the weather's stats under Effects off (the player's own setting), at the near view
    if (only.has('W1')) {
      await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(), v = live.summary().me?.village, G = globalThis.__wyllsDemo.modules['fgeo.mjs'], h = G.tileHex(v[0], v[1], v[2]), w = globalThis.__wyllsDemo.modules['../map.mjs'].project(h.q + 3, h.r); globalThis.__flp81Map.setView({ x: w.x, y: w.y, zoom: 1.1 }, { ms: 0 }); });
      // weather somewhere in view: hold the field at a turn with the most tiles under weather
      await page.evaluate(() => { const W = globalThis.__wyllsTileWeather, tiles = globalThis.__flp81Map?.art?.tiles ?? []; let best = [0, 0]; for (let t = 0; t < 200; t++) { const n = tiles.filter(x => W.at(x, t)).length; if (n > best[1]) best = [t, n]; } W.force(best[0]); globalThis.__flp81Map.invalidate(); });
      await sleep(1500);
      const on = await page.evaluate(() => globalThis.__wyllsTileWeather.stats());
      const FSset = v => page.evaluate(v => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: v }; globalThis.__flp81Map.invalidate(); }, v);
      await FSset('off'); await sleep(900); await page.evaluate(() => globalThis.__flp81Map.invalidate()); await sleep(600);
      const off = await page.evaluate(() => globalThis.__wyllsTileWeather.stats());
      await shot('w1-effects-off');
      await FSset('full'); await sleep(1500);
      const back = await page.evaluate(() => globalThis.__wyllsTileWeather.stats());
      await page.evaluate(() => globalThis.__wyllsTileWeather.force(null));
      check(on.mode === 'full' && on.tiles > 0, `${TAG} W1 weather drawn with Effects on (mode ${on.mode}, tiles ${on.tiles}, marks ${on.marks})`);
      check(off.mode === 'off' && off.tiles === 0 && off.marks === 0 && Object.keys(off.kinds).length === 0, `${TAG} W1 Effects off: stats() say mode ${off.mode}, tiles ${off.tiles}, marks ${off.marks}, kinds ${JSON.stringify(off.kinds)}`);
      check(back.mode === 'full' && back.tiles > 0, `${TAG} W1 Effects on again: mode ${back.mode}, tiles ${back.tiles}`);
    }

    // ---- the council: the world's goal record is dressed
    await page.evaluate(async () => {
      const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live);
      globalThis.__flp81Dress = g => g;
      live.goal = (...a) => { const g = goal(...a); return g && g.posted !== null ? globalThis.__flp81Dress(g) : g; };
      // (the path effects read the diplomacy LOG: the same session is put at its end, so they see the council too)
      const log = live.diplomacyLog.bind(live); globalThis.__flp81Log = [];
      live.diplomacyLog = (...a) => [...(log(...a) ?? []), ...globalThis.__flp81Log];
    });
    await sleep(1600);
    const turnNow = () => page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.turn ?? null);
    const nextTurn = async () => { const was = await turnNow(); for (let i = 0; i < 160 && await turnNow() === was; i++) await sleep(100); return (await turnNow()) - 1; };
    if (phone && only.has('N1')) {
      for (let i = 0; i < 6 && await page.locator('#feed [data-act="feed-dismiss"]').count(); i++) { await page.locator('#feed [data-act="feed-dismiss"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(250); }
      if ((await look()).folded) { await page.locator('#demo-goal [data-dg="fold"]').click({ timeout: 5_000 }); await sleep(700); }
      const base = await look();
      check(!base.folded && !!base.body, `${TAG} the goal card is open (card ${R(base.card)}; dial ${R(base.dial)})`);
      const bell = await nextTurn(), t0 = Date.now();
      await dress(nobody(bell), bell);
      let first = null, at = null, fxSeen = []; const early = [];
      for (let i = 0; i < 46; i++) {
        const s = await look(), ms = Date.now() - t0;
        if (s.fxb.length) fxSeen.push(...s.fxb);
        if (s.up && !first) { first = s; at = ms; }
        if (ms < 900) early.push(s.up);
        if (first && ms - at > 700 && ms > 3500) break;
        await sleep(150);
      }
      const s = await look();
      await shot('n1-nobody');
      check(!!first, `${TAG} N1 the page's council banner came (${at} ms after the record; "${first?.text ?? ''}")`);
      if (first) {
        check(/dcb-nobody/.test(s.cls) && /dcb-phone/.test(s.cls), `${TAG} N1 it is the phone's banner for nobody (class "${s.cls}")`);
        check(early.length > 0 && early.every(u => !u) && at >= 1300 && at <= 5600, `${TAG} N1 after the turn banner (${at} ms; up in the first 0.9 s: ${early.filter(Boolean).length} of ${early.length})`);
        check(!!s.cb && !!s.dial && meet(s.cb, s.dial) === 0 && s.cb.t <= s.dial.b + 12 && s.cb.b <= (s.race?.t ?? s.vh) + 1, `${TAG} N1 in the band under the dial, above the card's lines (banner ${R(s.cb)}, dial ${R(s.dial)}, card ${R(s.card)})`);
        check(!!s.cb && meet(s.cb, s.card) === 0 && s.cb.l >= 0 && s.cb.r <= s.vw + 1, `${TAG} N1 not on the open goal card, inside the screen`);
        const want = JA ? ['世界会議：だれも選ばれませんでした', '選ばれるには3国の票が必要です。'] : ['World council: nobody chosen', 'A nation needs the votes of 3 nations.'];
        check(want.every(w => s.text.includes(w)), `${TAG} N1 its words: "${s.text}"`);
      }
      check(fxSeen.length === 0, `${TAG} N1 the path effects' big council banner did not play (${fxSeen.length}: ${[...new Set(fxSeen)].join(' | ').slice(0, 120)})`);
      check(s.said.length === 0, `${TAG} N1 no notice with the same words (${s.said.length}: ${s.said.join(' | ').slice(0, 160)})`);
      await sleep(6500);
      const after = await look();
      check(!after.up && after.said.length === 0 && after.fxb.length === 0, `${TAG} N1 gone after ~6 s; nothing told after it (up ${after.up}, notices ${after.said.length}, effects banner ${after.fxb.length})`);
      await dress('g => g'); await sleep(1500);
    }
    if (!phone && only.has('N2')) {
      for (let i = 0; i < 6 && await page.locator('#feed [data-act="feed-dismiss"]').count(); i++) { await page.locator('#feed [data-act="feed-dismiss"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(250); }
      const bell = await nextTurn();
      await dress(nobody(bell), bell);
      let up = false, fxSeen = [], said = [];
      for (let i = 0; i < 30; i++) { const s = await look(); up ||= s.up; fxSeen.push(...s.fxb); if (s.said.length) said = s.said; if (fxSeen.length && said.length && i > 20) break; await sleep(150); }
      await shot('n2-nobody');
      check(!up, `${TAG} N2 a desktop: no page council banner for nobody (as before)`);
      check(said.length === 1, `${TAG} N2 the notice with the count is written (${said.join(' | ').slice(0, 160)})`);
      check(fxSeen.length > 0, `${TAG} N2 the effects' banner says it (as before): "${[...new Set(fxSeen)].join(' | ').slice(0, 120)}"`);
      await dress('g => g');
    }
    check(problems.length === 0, `${TAG} no page error (${problems.join(' | ')})`);
  } catch (e) { check(false, `${TAG}: ${String(e?.message ?? e).split('\n').slice(0, 3).join(' / ')}`); }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request left the host, none but GET (${offsite.slice(0, 3).join(' ')})`);
say(`\n${oks} ok, ${fails.length} failed`);
process.exitCode = fails.length ? 1 : 0;
