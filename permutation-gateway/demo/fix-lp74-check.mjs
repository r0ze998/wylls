#!/usr/bin/env node
// fix-lp74 (loop-play74 BREAK-1..6, Q-LP74-1..6 ★, owner r0ze 2026-12-07 23:41 path-effects mandate): the path effects'
// live defects, in the built demo (headless Chromium, muted, the Pages host name routed in the browser as
// smoke-science.mjs — no server, no port). It joins, then wraps the demo world's goal() / diplomacyLog() records IN THE TEST
// PAGE ONLY (the world, the save and the page's code are untouched) so that the page's own presentation sees:
//   1  the player's great work +14 % with its site under the goal card, then with its site off the screen: no "+N%" word
//      may stand on the goal card, nor at the screen's edge (x < 12)
//   2  the same delivery crossing 25 % with the site off the screen: the stage ("Scaffolding up") is seen as a banner
//   3  a council session choosing the player 2/2 and the diplomacy result at once: the council banner is seen BEFORE the
//      result screen, and the result screen comes within 10 s
//   4  (a phone held sideways) a council session 1/2: its banner is as wide as the screen, title and line one line each
//   5  (a phone) the player's own "planted" moment with the marker off the free map: the map brings it into view
//   6  (a phone held sideways) More open with a turn's notice standing: the 「動きの演出」 / Effects "Off" button takes the tap
// Run it on main's build too (--dir) for the before.
//   node fix-lp74-check.mjs [--dir dist] [--views 390x844,667x375,1440x900] [--langs en,ja] [--shots DIR] [--out FILE] [--reduce]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, out: { type: 'string' },
  views: { type: 'string', default: '390x844,667x375,1440x900' }, langs: { type: 'string', default: 'en,ja' },
  reduce: { type: 'boolean', default: false }, effects: { type: 'string', default: 'full' },
} });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const pre = '/wylls/', base = `https://r0ze998.github.io${pre}`, hostOrigin = new URL(base).origin;
async function route(r) {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) return r.abort('blockedbyclient');
  const root = resolve(opt.dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, body: 'not found' });
}

// --- in the page
const SETUP = () => {
  const M = globalThis.__wyllsDemo.modules, FM = M['map/fmap.mjs'].FrontierMap.prototype;
  const d = FM.draw; FM.draw = function (...a) { globalThis.__lpMap = this; return d.apply(this, a); };
};
const WRAP = async () => {
  const live = await globalThis.__wyllsDemo.world(), goal = live.goal.bind(live), dlog = live.diplomacyLog?.bind(live), xlog = live.explorationLog?.bind(live);
  const R = globalThis.__lp = { share: null, result: null, dlog: [], xlog: [], marker: null };
  live.goal = function (...a) {
    const g = goal(...a);
    if (!g) return g;
    let e = g.economy, x = g.exploration;
    if (e && R.share !== null) e = { ...e, sites: e.sites.map(s => (s.nation === g.player ? { ...s, share: R.share } : s)) };
    if (x && R.marker) x = { ...x, marker: R.marker, holder: g.player, held: 1 };
    return { ...g, economy: e, exploration: x, ...(R.result ? { result: R.result } : {}) };
  };
  if (dlog) live.diplomacyLog = (...a) => [...(dlog(...a) ?? []), ...R.dlog];
  if (xlog) live.explorationLog = (...a) => [...(xlog(...a) ?? []), ...R.xlog];
  const g = goal();
  return { player: g.player, turn: g.turn, site: g.economy?.sites?.find(s => s.nation === g.player) ?? null, home: g.exploration?.marker ?? null };
};
// put tile (p, q, tile) at client point `want` (or far off the screen)
const FLY = ([p, q, tile, zoom, want]) => {
  const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), w = M['../map.mjs'].project(h.q, h.r), m = globalThis.__lpMap;
  m.setView({ x: w.x, y: w.y, zoom }, { ms: 0 });
  const a = m.project(w.x, w.y), b = m.project(w.x + 100, w.y + 100);
  if (a && b && Number.isFinite(a.x)) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100; m.setView({ x: w.x - (want.x - a.x) / kx, y: w.y - (want.y - a.y) / ky, zoom }, { ms: 0 }); }
  const c = m.project(w.x, w.y);
  return c ? { x: Math.round(c.x), y: Math.round(c.y) } : null;
};
const rectOf = sel => { const el = document.querySelector(sel); if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; };
const WORDS = () => {
  const out = [];
  for (const el of document.querySelectorAll('.fx-word')) {
    if (el.hidden) continue;
    const o = parseFloat(getComputedStyle(el).opacity);
    if (!(o > 0.05)) continue;
    const b = el.getBoundingClientRect();
    if (!(b.width > 0)) continue;
    out.push({ text: el.textContent.trim(), o: +o.toFixed(2), r: { x: b.left, y: b.top, w: b.width, h: b.height } });
  }
  return out;
};
const BANNERS = () => [...document.querySelectorAll('.fx-banner:not(.fx-banner-host)')].filter(el => !el.hidden && parseFloat(getComputedStyle(el).opacity) > 0.3).map(el => {
  const r = el.getBoundingClientRect(), t = el.querySelector('.fx-banner-title'), s = el.querySelector('.fx-banner-sub');
  // (lines from the layout box — offsetHeight, not the landing scale's transformed box — over the line height)
  const lh = e => { if (!e) return 0; const cs = getComputedStyle(e), l = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2; return Math.round(e.offsetHeight / l); };
  return { title: t?.textContent ?? '', sub: s?.textContent ?? '', path: el.dataset.path ?? null, x: Math.round(r.left), w: Math.round(r.width), tl: lh(t), sl: lh(s), fs: t ? parseFloat(getComputedStyle(t).fontSize) : 0 };
});
const hits = (a, b) => !!a && !!b && a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;

const browser = await chromium.launch(muted({ headless: true }));
const results = [];
try {
  for (const view of opt.views.split(',')) {
    const [vw, vh] = view.split('x').map(Number);
    const phone = vw < 760, sideways = phone && vw > vh;
    for (const lang of opt.langs.split(',')) {
      const tagOf = `${vw}x${vh}-${lang}${opt.reduce ? '-reduce' : ''}${opt.effects !== 'full' ? `-fx-${opt.effects}` : ''}`;
      const context = await browser.newContext({ viewport: { width: vw, height: vh }, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', hasTouch: phone, isMobile: false, reducedMotion: opt.reduce ? 'reduce' : 'no-preference' });
      await context.route('**/*', route);
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', e => problems.push(`page error: ${e.message}`));
      page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
      const shot = async n => { if (opt.shots) await page.screenshot({ path: join(opt.shots, `${tagOf}-${n}.png`) }).catch(() => {}); };
      await page.goto(base + `frontier/index.html?lang=${lang}`);
      await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
      for (let i = 0; i < 6 && sideways && await page.locator('#demo-upright [data-du="go"]').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright [data-du="go"]').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(500); }
      await page.locator('[data-act="pick-faction"]').nth(1).click();
      await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
      for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; }
      await page.evaluate(SETUP);
      for (let t = 0; t < 2; t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
      await sleep(2500);
      const CLEAR = () => page.evaluate(() => { for (const b of document.querySelectorAll('[data-act="feed-dismiss"], [data-act="notice-close"], [data-act="drawer-close"]')) { try { b.click(); } catch { /* gone */ } } });
      await CLEAR();
      // Effects level by the page's own control (More → 動きの演出), when asked
      const fxLevel = async v => {
        for (let i = 0; i < 3 && !(await page.locator(`[data-act="fx-level"][data-v="${v}"]`).count()); i++) { await page.locator('#tabs [data-act="tab"][data-tab="more"]').evaluate(e => e.click()).catch(() => {}); await sleep(700); }
        await page.locator(`[data-act="fx-level"][data-v="${v}"]`).first().evaluate(e => e.click()).catch(() => {});
        await sleep(300);
        await page.locator('#tabs [data-act="tab"][data-tab="map"]').evaluate(e => e.click()).catch(() => {});
        await sleep(500);
      };
      if (opt.effects !== 'full') await fxLevel(opt.effects);
      const { player, turn, site } = await page.evaluate(WRAP);
      const res = { view: tagOf, problems };

      // ---- 1: "+N%" never on the goal card nor at the screen's edge
      if (site) {
        const goalR = await page.evaluate(rectOf, '#demo-goal');
        const under = goalR ? { x: Math.round(goalR.x + Math.min(goalR.w * 0.5, 120)), y: Math.round(goalR.y + goalR.h / 2) } : { x: 100, y: 180 };
        const off = { x: -300, y: Math.round(vh * 0.5) };
        res.q1 = {};
        // (the control: the middle of the map between what stands at its top — the bar, the card, a notice — and the sheet / dock)
        const free = await page.evaluate(([vw, vh]) => {
          const b = sel => [...document.querySelectorAll(sel)].map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
          const top = Math.max(60, ...b('#topbar, #demo-goal, #feed > *').map(r => r.bottom));
          const foot = Math.min(vh, ...b('nav.tabs, #hand').map(r => r.top), ...(getComputedStyle(document.getElementById('panel')).position === 'absolute' ? b('#panel').map(r => r.top) : []));
          return { x: Math.round(vw * 0.5), y: Math.round((top + foot) / 2 + 30) };
        }, [vw, vh]);
        for (const [k, want, share] of [['free', free, 0.05], ['card', under, 0.09], ['off', off, 0.14]]) {
          await page.evaluate(FLY, [site.p, site.q, site.tile, 1.2, want]);
          await sleep(800);
          await page.evaluate(s => { globalThis.__lp.share = s; }, share);
          let onCard = 0, edge = 0, seen = 0;
          const t0 = Date.now();
          while (Date.now() - t0 < 2600) {
            const st = await page.evaluate(new Function(`const W = ${WORDS.toString()}; const R = ${rectOf.toString()}; return [W(), R('#demo-goal')];`));
            for (const w of st[0].filter(w => /%$/.test(w.text))) { seen++; if (hits(w.r, st[1])) onCard++; if (w.r.x < 12) edge++; }
            if (k === 'card' && onCard === 1) await shot('q1-oncard');
            await sleep(100);
          }
          res.q1[k] = { seen, onCard, edge, want, nogo: await page.evaluate(() => (globalThis.__wyllsHud?.noGo?.() ?? []).map(r => `${r.id}:${r.x},${r.y},${r.width}x${r.height}`)) };
          // (sideways the action bar and the goal card leave no free map — 9 px at 667 x 375 — and a word is rightly not shown)
          if (k === 'free') { if (!sideways) check(seen > 0, `${tagOf} Q-LP74-1 (control): the "+N%" word is seen over a site in the free map (${seen} samples)`); continue; }
          check(onCard === 0, `${tagOf} Q-LP74-1 (${k}): no "+N%" word on the goal card (${onCard} of ${seen} samples)`);
          check(edge === 0, `${tagOf} Q-LP74-1 (${k}): no "+N%" word stuck at the screen's edge (${edge} of ${seen} samples)`);
        }
        // ---- 2: crossing 25 % with the site off the screen → a banner names the stage
        await page.evaluate(FLY, [site.p, site.q, site.tile, 1.2, off]);
        await sleep(600);
        await page.evaluate(() => { globalThis.__lp.share = 0.3; });
        let stage = null;
        for (let i = 0; i < 60 && !stage; i++) { await sleep(100); stage = (await page.evaluate(BANNERS)).find(b => /Scaffolding up|足場が組まれた/.test(b.title)) ?? null; }
        if (stage) await shot('q2-stage-banner');
        res.q2 = stage;
        check(!!stage, `${tagOf} Q-LP74-2: the stage "Scaffolding up" is seen when its site is off the screen (${stage ? `${stage.title} · ${stage.sub}` : 'no banner'})`);
        await page.evaluate(() => { globalThis.__lp.share = null; });
      } else check(false, `${tagOf}: the player has no great-work site`);

      // ---- 4: (sideways) a council 1/2: its banner runs the screen's width, one line each
      if (sideways) {
        await sleep(3000);
        await page.evaluate(([p, b]) => { globalThis.__lp.dlog.push({ kind: 'session', bell: b, chosen: p, streak: 1, votes: {} }); }, [player, turn + 1]);
        let ban = null, widest = null;
        for (let i = 0; i < 60; i++) { await sleep(100); ban = (await page.evaluate(BANNERS)).find(b => /World council|世界会議/.test(b.title)) ?? null; if (ban && (!widest || ban.w > widest.w)) widest = ban; if (ban && i > 30) break; }
        if (widest) await shot('q4-council-sideways');
        res.q4 = widest;
        check(!!widest && widest.w >= vw * 0.9, `${tagOf} Q-LP74-4: the council banner runs the screen's width (${widest ? widest.w : 0} of ${vw} px)`);
        check(!!widest && widest.tl <= 1 && widest.sl <= 1, `${tagOf} Q-LP74-4: title and line on one line each (${widest ? `${widest.tl}/${widest.sl}` : '-'})`);
        await sleep(3500);
      }

      // ---- 6: (sideways) More open with a notice up: Effects "Off" takes the tap
      if (sideways) {
        await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
        await sleep(700);
        for (let i = 0; i < 3 && !(await page.locator('[data-act="fx-level"][data-v="off"]').count()); i++) { await page.locator('#tabs [data-act="tab"][data-tab="more"]').evaluate(e => e.click()).catch(() => {}); await sleep(700); }
        // a notice the turn brought (and one more of the page's own kind, so there is one for sure)
        await page.evaluate(() => { const feed = document.getElementById('feed'); if (feed && !feed.children.length) { const n = document.createElement('div'); n.className = 'toast toast-summary'; n.textContent = 'turn notice (check)'; n.style.cssText = 'height:120px'; feed.appendChild(n); }
          // (stacked over the sheet as phonelayout.mjs placeNotices stacks a notice that meets it: the sheet's z + 1)
          if (feed) feed.style.zIndex = String((parseInt(getComputedStyle(document.getElementById('panel')).zIndex, 10) || 22) + 1); });
        const target = await page.evaluate(() => {
          const b = document.querySelector('[data-act="fx-level"][data-v="off"]');
          if (!b) return null;
          b.scrollIntoView({ block: 'center' });
          const feed = [...document.querySelectorAll('#feed > *')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0);
          let r = b.getBoundingClientRect();
          // stand the row where a notice is (as loop-play74 shot 498: the notice over the row)
          const n0 = document.querySelector('#feed > *');
          if (n0 && feed[0] && !(r.top < feed[0].bottom && r.bottom > feed[0].top)) { n0.style.position = 'fixed'; n0.style.left = '16px'; n0.style.right = '16px'; n0.style.top = `${Math.round(r.top - 30)}px`; feed[0] = n0.getBoundingClientRect(); r = b.getBoundingClientRect(); }
          const x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y);
          const over = feed.some(n => x >= n.left && x <= n.right && y >= n.top && y <= n.bottom);
          return { x, y, over, takes: !!top && (top === b || b.contains(top)), at: top ? `${top.tagName.toLowerCase()}#${top.id}.${String(top.className).split(' ')[0]}` : null };
        });
        await shot('q6-more-notice');
        res.q6 = target;
        check(!!target && target.takes, `${tagOf} Q-LP74-6: Effects "Off" takes the tap with a notice standing (${target ? `${target.over ? 'a notice over the row' : 'no notice over the row'}, top: ${target.at}` : 'no row'})`);
        await page.locator('#tabs [data-act="tab"][data-tab="map"]').evaluate(e => e.click()).catch(() => {});
        await sleep(600);
      }

      // ---- 5: the player's own "planted" with the marker off the free map: the map brings it into view
      const mk = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.exploration?.marker ?? null);
      if (!phone) { /* the marker is a phone's defect (BREAK-5) */ } else if (!mk) { check(false, `${tagOf} Q-LP74-5: the world has an unexplored marker`); }
      else {
        await page.evaluate(FLY, [mk.p, mk.q, mk.tile, 1.2, { x: -400, y: Math.round(vh / 2) }]);
        await sleep(800);
        const vis = () => page.evaluate(() => { const el = document.querySelector('#demo-castles .demo-marker'); if (!el) return { on: false }; const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const top = document.elementFromPoint(x, y); return { on: !!top && (top.id === 'frontier-map' || !!top.closest('#demo-castles, #fx-hud, .fx-hud, .fx-top')), x: Math.round(x), y: Math.round(y), top: top ? (top.id || top.className) : null }; });
        const before = await vis();
        await page.evaluate(([p, b]) => { globalThis.__lp.xlog.push({ kind: 'planted', nation: p, bell: b }); }, [player, turn + 1]);
        await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
        let after = null;
        for (let i = 0; i < 40; i++) { await sleep(150); after = await vis(); if (after.on) break; }
        await sleep(1500); const settled = await vis(); res.q5settled = settled; say('settled', JSON.stringify(settled));
        await shot('q5-planted');
        res.q5 = { before, after };
        check(!before.on, `${tagOf} Q-LP74-5: (setup) the marker is not in sight before (${JSON.stringify(before)})`);
        const roomless = await page.evaluate(() => { const H = innerHeight, b = s => [...document.querySelectorAll(s)].map(e => e.getBoundingClientRect()).filter(r => r.height > 0); const top = Math.max(0, ...b('#topbar, #demo-goal, #feed > *').filter(r => r.top < H / 2).map(r => r.bottom)); const foot = Math.min(H, ...b('nav.tabs, #hand').filter(r => r.bottom > H / 2).map(r => r.top)); return foot - top < 80 ? { top, foot } : null; });
        if (roomless) { say(`${tagOf} Q-LP74-5: no free map (${JSON.stringify(roomless)}): the camera stays`); res.q5.roomless = roomless; }
        else check(!!after?.on && !!res.q5settled?.on, `${tagOf} Q-LP74-5: at "planted" the marker is brought into view (${JSON.stringify(after)})`);
      }

      // ---- 3: the winning council (2/2) and the result at once: the banner first, the result within 10 s
      await sleep(3500);
      await CLEAR();
      const t3 = Date.now();
      await page.evaluate(([p, b]) => {
        globalThis.__lp.dlog.push({ kind: 'session', bell: b, chosen: p, streak: 2, votes: {} });
        globalThis.__lp.result = { state: 'won', bell: b, nations: [p], paths: [{ path: 'diplomacy', nations: [p] }] };
      }, [player, turn + 2]);
      let bannerAt = null, resultAt = null, ban = null;
      while (Date.now() - t3 < 12_000 && resultAt === null) {
        const [bs, r] = await page.evaluate(new Function(`const B = ${BANNERS.toString()}; return [B(), !!document.getElementById('demo-result')];`));
        const b = bs.find(x => /World council|世界会議/.test(x.title));
        if (b && bannerAt === null) { bannerAt = Date.now() - t3; ban = b; await shot('q3-council-banner'); }
        if (r) resultAt = Date.now() - t3;
        await sleep(100);
      }
      await shot('q3-result');
      res.q3 = { bannerAt, resultAt, banner: ban };
      check(bannerAt !== null && (resultAt === null || bannerAt < resultAt), `${tagOf} Q-LP74-3: the council banner before the result screen (banner ${bannerAt ?? '—'} ms, result ${resultAt ?? '—'} ms)`);
      check(resultAt !== null && resultAt <= 10_000, `${tagOf} Q-LP74-3: the result screen within 10 s (${resultAt ?? '—'} ms)`);
      check(!problems.length, `${tagOf}: no console / page error (${problems.slice(0, 2).join(' | ')})`);
      results.push(res);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
if (opt.out) writeFileSync(opt.out, JSON.stringify({ dir: opt.dir, results, fails }, null, 1));
say(fails.length ? `${fails.length} FAILED` : 'all checks passed');
process.exitCode = fails.length ? 1 : 0;
