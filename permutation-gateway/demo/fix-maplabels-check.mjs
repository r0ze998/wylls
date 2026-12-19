#!/usr/bin/env node
// fix-maplabels (owner r0ze 2026-12-06 16:31, Q-FLP67-3 (a)): every caption of the map's effects keeps #537's strict rule —
// never on the HUD's rows, the goal card, a notice or toast or the drawer, never moved aside onto them; over its tile, else
// under it, else not shown. Headless Chromium (muted) on the REAL Pages host name, dist/ routed in the browser (as
// fix-lp67-check.mjs: no socket, no port; every other request refused and counted).
//
//   node fix-maplabels-check.mjs [--dir dist] [--view 390x844,667x375,667x360,740x360,1440x900] [--lang en,ja] [--shots DIR] [--log FILE]
//
// Each caption kind is played through the page's own effects bus (__wyllsDemo.modules['fx/bus.mjs'], the events the page
// sends) on the player's village tile, put by the camera at three places: just under the goal card, just under the dial,
// and in the open map. Every 50 ms each caption standing on the effects layer is read: what of the page lies under its
// plate's corners, edges and middle (anything but the map and the effects = on the HUD), and whether its plate stands
// right over or under the tile its leader starts at (else it was moved aside).
//   M1  no caption on the HUD at any place, any kind
//   M2  no caption moved aside
//   M3  in the open map every kind shows (the rule hides only what has no room)
//   M4  reduced motion (--reduced views, comma-separated): the same — no caption on the HUD, none moved aside
//   M5  no "season" / "AI" in the captions; no page error; no request off the host
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat, appendFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '390x844,667x375,667x360,740x360,1440x900' }, shots: { type: 'string' }, log: { type: 'string' },
  reduced: { type: 'string', default: '390x844' }, only: { type: 'string', default: '' },
} });
const say = (...a) => { console.log(...a); if (opt.log) appendFile(opt.log, a.join(' ') + '\n').catch(() => {}); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};

// the kinds: [name, bus events] — `T` is the village tile {p, q, tile}, `H` its hex {q, r}
const KINDS = [
  ['survey gain', (T, H, n) => [['survey:gain', { n: 61, q: H.q, r: H.r, seq: 9000 + n }]]],
  // (the survey's own caption 「新しく N マスを測量しました」 never shows on this page: the map counts the survey, and 「+N マス
  //  測量」 stands in for it — fx/stage.mjs on('reveal'); it is checked in test/web-frontier-fix-maplabels.test.mjs)
  ['moment built', T => [['moment', { kind: 'built', ...T, own: true, label: null, id: `fml-b-${Math.random()}` }]]],
  ['moment arrive', T => [['moment', { kind: 'arrive', ...T, own: true, faction: 0, id: `fml-a-${Math.random()}` }]]],
  ['refusal', (T, H, n) => [['action:refused', { id: `fml-r${n}`, name: 'Build', faction: 0, tile: T }]]],
  ['sending', (T, H, n) => [['action:busy', { id: `fml-s${n}`, name: 'Build', faction: 0, tile: T }]]],
  ['landing name', T => [['landing', { ...T, faction: 0, name: 'Lamar', impact: 0.2 }]]],
  ['promotion line', T => [['promotion', { ...T, faction: 0, grew: true }]]],
];

const browser = await chromium.launch(muted({ headless: true }));
const runs = [...opt.view.split(',').flatMap(view => opt.lang.split(',').map(lang => ({ view, lang, reduced: false }))), ...(opt.reduced ? opt.reduced.split(',').map(view => ({ view, lang: 'ja', reduced: true })) : [])];
for (const { view, lang, reduced } of runs) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500;
  const TAG = `${lang}-${view}${reduced ? '-reduced' : ''}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').first().evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    await sleep(1500);
    for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) {
      await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600);
    }
    // the world's own clock stops: no toll, no news while the kinds play one by one (the page's effects run on)
    await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); live.pause?.(); });
    if (phone) { await page.locator('[data-act="hand-close"]').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(500); }
    const ok = await page.evaluate(() => !!globalThis.__wyllsDemo?.modules?.['fx/bus.mjs']);
    check(ok, `${TAG}: the page lists its effects bus (fx/bus.mjs)`);
    if (!ok) { await ctx.close(); continue; }
    // the sampler: every caption standing on the effects layer, each 50 ms
    await page.evaluate(() => {
      const hudAt = (x, y) => { for (const el of document.elementsFromPoint(x, y)) { if (el.closest('#fx-hud, .fx-hud, #fx-top')) continue; if (el.id === 'frontier-map' || el.tagName === 'CANVAS' || el === document.body || el === document.documentElement) return null; const cs = getComputedStyle(el); if (cs.pointerEvents === 'none' && !el.closest('#topbar,#objective,[id^="demo-goal"],.goal-card,#hud-tl,#bell-pill,#feed,.toast')) continue; return (el.id ? `#${el.id}` : '') + (el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : el.tagName.toLowerCase()); } return null; };
      globalThis.__fml = { seen: [], on: false };
      const look = () => {
        if (!globalThis.__fml.on) return;
        for (const el of document.querySelectorAll('.fx-tag, .fx-word')) {
          if (el.hidden || !el.isConnected || Number(getComputedStyle(el).opacity) < 0.3) continue;
          const tag = el.classList.contains('fx-tag'), plate = tag ? el.querySelector('.fx-tag-plate') : el, r = plate.getBoundingClientRect();
          if (!(r.width > 0)) continue;
          const text = tag ? el.querySelector('.fx-tag-text')?.textContent ?? '' : el.textContent;
          const ax = parseFloat(el.style.getPropertyValue('--fx-ax')), x = parseFloat(el.style.getPropertyValue('--fx-x'));
          const under = new Set();
          for (const [px, py] of [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2], [(r.left + r.right) / 2, (r.top + r.bottom) / 2], [(r.left + r.right) / 2, r.top + 2], [(r.left + r.right) / 2, r.bottom - 2]]) { const h = hudAt(px, py); if (h) under.add(h); }
          // (and by box: a piece the page hit-test skips — the top strip is pointer-events: none — is in the way all the same;
          //  the strip's two plaques are one band across the map, fx/safe.mjs HUD_IDS.strip)
          const vis = e => { if (!e || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
          const plaques = [...document.querySelectorAll('#topbar .strip-l, #topbar .strip-r, #topbar .strip-side')].filter(vis).map(e => e.getBoundingClientRect());
          const band = plaques.length ? Math.max(...plaques.map(b => b.bottom)) : 0;
          if (band > 0 && r.top < band - 1) under.add('top strip band');
          for (const e of document.querySelectorAll('#bell-pill, #demo-goal, #feed > *, nav.tabs, #hand, .toast, .toasts > *, #panel[data-drawer="open"], #mile-banner, #sample-tag')) {
            if (!vis(e)) continue;
            const b = e.getBoundingClientRect();
            if (r.left < b.right - 1 && r.right > b.left + 1 && r.top < b.bottom - 1 && r.bottom > b.top + 1) under.add(`box:${e.id ? `#${e.id}` : e.className?.toString().split(' ')[0] ?? e.tagName}`);
          }
          globalThis.__fml.seen.push({ k: el.strictSpot, sc: el.style.getPropertyValue('--fx-s'), y: parseFloat(el.style.getPropertyValue('--fx-y')), goal: (() => { const g = document.getElementById('demo-goal')?.getBoundingClientRect(); return g ? [Math.round(g.left), Math.round(g.top), Math.round(g.right), Math.round(g.bottom)] : null; })(), text, tag, x, ax, l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), under: [...under] });
        }
      };
      setInterval(look, 50);
    });
    const village = await page.evaluate(() => { const M = globalThis.__wyllsDemo.modules, FS = M['fstate.mjs'].FS; const h = (FS.holdings ?? []).find(x => Number.isInteger(x.tile)) ?? FS.plots?.village; if (!h) return null; const hx = M['fgeo.mjs'].tileHex(h.p, h.q, h.tile); return { T: { p: h.p, q: h.q, tile: h.tile }, H: { q: hx.q, r: hx.r } }; });
    check(!!village, `${TAG}: the player's village tile ${JSON.stringify(village?.T)}`);
    if (!village) { await ctx.close(); continue; }
    // the three places of the tile on screen
    const places = await page.evaluate(([w, h]) => {
      const g = document.getElementById('demo-goal')?.getBoundingClientRect(), d = document.getElementById('bell-pill')?.getBoundingClientRect(), top = document.getElementById('topbar')?.getBoundingClientRect();
      const out = {};
      if (g && g.width > 0) out['under the goal card'] = { x: Math.round((g.left + g.right) / 2), y: Math.round(g.bottom + 36) };
      if (d && d.width > 0) out['under the dial'] = { x: Math.round((d.left + d.right) / 2), y: Math.round(Math.max(d.bottom, top?.bottom ?? 0) + 30) };
      // the open map: the tallest stretch of a column where the map is the first thing under the point (a sideways phone
      // has the village's sheet, the goal card and the guide up: a thin band); the tile two thirds down it
      const mapAt = (x, y) => { for (const el of document.elementsFromPoint(x, y)) { if (el.closest('#fx-hud, .fx-hud, #fx-top')) continue; return el.id === 'frontier-map' || el.tagName === 'CANVAS'; } return false; };
      const strip = [...document.querySelectorAll('#topbar .strip-l, #topbar .strip-r, #topbar .strip-side')].map(e => e.getBoundingClientRect().bottom).filter(Number.isFinite);
      const top0 = strip.length ? Math.max(...strip) : 0;
      let best = null;
      for (let x = Math.round(w * (h < 500 ? 0.2 : 0.38)); x <= Math.round(w * (h < 500 ? 0.8 : 0.62)); x += 16) {
        let run = null;
        for (let y = Math.ceil(top0) + 2; y < h; y += 4) {
          if (mapAt(x, y)) { run ??= { x, t: y }; run.b = y; } else { if (run && (!best || run.b - run.t > best.b - best.t)) best = run; run = null; }
        }
        if (run && (!best || run.b - run.t > best.b - best.t)) best = run;
      }
      out['open map'] = best ? { x: best.x, y: Math.round(best.t + (best.b - best.t) * 0.7), room: best.b - best.t } : null;
      return out;
    }, [vw, vh]);
    say(`  places ${JSON.stringify(places)}`);
    let n = 0;
    for (const [place, at] of Object.entries(places)) {
      if (!at) { say(`  (${place}: no free map on this screen)`); continue; }
      for (const [kind, events] of KINDS) {
        if (opt.only && !kind.includes(opt.only)) continue;
        n++;
        const put = await page.evaluate(([T, at]) => {
          document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click());
          const M = globalThis.__wyllsDemo.modules, map = globalThis.__wyllsMap, hx = M['fgeo.mjs'].tileHex(T.p, T.q, T.tile), pt = M['../map.mjs'].project(hx.q, hx.r);
          map.setView(map.viewShowing(pt, at.x, at.y, Math.max(1, map.view.zoom)), { ms: 0 });
          return true;
        }, [village.T, at]);
        await sleep(350);
        await page.evaluate(() => { globalThis.__fml.seen = []; globalThis.__fml.on = true; });
        await page.evaluate(([evs]) => { const bus = globalThis.__wyllsDemo.modules['fx/bus.mjs']; for (const [type, p] of evs) bus.emit(type, p); }, [events(village.T, village.H, n)]);
        await sleep(3400);
        if (kind === 'sending') await page.evaluate(([id]) => globalThis.__wyllsDemo.modules['fx/bus.mjs'].emit('action:landed', { id, name: 'Build', faction: 0 }), [`fml-s${n}`]);
        const seen = await page.evaluate(() => { globalThis.__fml.on = false; return globalThis.__fml.seen; });
        if (place === 'under the goal card' && kind === 'survey gain') await shot('goalcard-survey-gain');
        const texts = [...new Set(seen.map(s => s.text))];
        const onHud = seen.filter(s => s.under.length);
        // (a tag's plate stands over the point `lift` tiles above its tile; on the tilted board that point leans away from the
        //  screen's middle — up to ~7 % of the tile's distance from it —: a move-aside shifts it by half a plate or more)
        const moved = seen.filter(s => s.tag && Number.isFinite(s.ax) && Math.abs(s.x - s.ax) > Math.max(2, 0.1 * Math.abs(s.ax - vw / 2)));
        if (process.env.FML_PROBE && onHud.length) say('   PROBE', JSON.stringify(onHud.slice(0, 3)));
        check(put && !onHud.length, `${TAG} M1 ${place} / ${kind}: on no piece of the HUD (${onHud.length ? [...new Set(onHud.map(s => `"${s.text}" on ${s.under.join(',')} @${s.l},${s.t}`))].slice(0, 3).join(' | ') : `${texts.length ? texts.join(' | ') : 'not shown'}`})`);
        check(!moved.length, `${TAG} M2 ${place} / ${kind}: never moved aside (${moved.length ? [...new Set(moved.map(s => `"${s.text}" x ${Math.round(s.x)} vs tile ${Math.round(s.ax)}`))].slice(0, 2).join(' | ') : 'over / under its tile'})`);
        // (a band of free map under ~110 px leaves no room over or under the tile for a caption with its leader: the rule
        //  kept, as owner Q-FLP67-1 (a) took for the turn captions sideways — said, not failed)
        if (place === 'open map') { if (at.room >= 110) check(seen.length > 0, `${TAG} M3 open map (${at.room} px of free map) / ${kind}: shown (${texts.join(' | ') || 'none'})`); else say(`  info ${TAG} open map only ${at.room} px tall / ${kind}: ${texts.join(' | ') || 'not shown (no room)'}`); }
        check(!texts.some(t => /season|シーズン|\bAI\b/i.test(t)), `${TAG} M5 ${kind}: no "season"/"AI"`);
      }
    }
    await shot('end');
  } catch (e) { check(false, `${TAG}: ${e.message}`); }
  check(!problems.length, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
check(!offsite.length, `no request off the host (${offsite.slice(0, 3).join(' ') || 'none'})`);
await browser.close();
say(`\n${fails.length ? `FAIL ${fails.length}` : 'PASS'}`);
process.exit(fails.length ? 1 : 0);
