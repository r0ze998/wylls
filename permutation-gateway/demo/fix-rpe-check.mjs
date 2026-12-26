#!/usr/bin/env node
// fix-rpe (rec-path-effects Q-RPE-1/3/4): the path effects' on-screen defects, in the built demo (headless Chromium, muted,
// the Pages host name routed in the browser as smoke-science.mjs — no server, no port). It joins, then wraps the demo
// world's goal() record IN THE TEST PAGE ONLY (the world, the save and the page's code are untouched) so that the page's
// own economy presentation and marker see:
//   Q-RPE-1  a delivery: the player's great work 17 % → 34 % ("+17%" and the new state "Scaffolding up" on one spot)
//   Q-RPE-3  the player's caravan taken far off screen (its caption must not be put on the dock / anywhere), then near
//   Q-RPE-4  the unexplored marker held 11/65 on the player's home village and each tile round it: no map label (the
//            "<village> · Town" plate) may lie under the marker's standard and count
// Each at 390×844, 667×375 and 1440×900, EN and JA. Run it on main's build too (--dir) for the before.
//
//   node fix-rpe-check.mjs [--dir dist] [--shots DIR] [--out results.json] [--views 390x844,667x375,1440x900] [--langs en,ja]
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
} });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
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
  const d = FM.draw; FM.draw = function (...a) { globalThis.__rpeMap = this; return d.apply(this, a); };
  // every label the map placed this frame, in client px (read-only wrap of the frame's label pass)
  const lp = FM.labelPass;
  FM.labelPass = function (z, screen = true) {
    const pass = lp.call(this, z, screen);
    if (!screen) return pass;
    const map = this, place = pass.place;
    if (globalThis.__rpeFrame !== map.frameNo) { globalThis.__rpeFrame = map.frameNo; globalThis.__rpeLabels = []; }
    const list = globalThis.__rpeLabels, cr = map.canvas.getBoundingClientRect();
    pass.place = function (ax, ay, box, o) {
      const r = place.call(this, ax, ay, box, o);
      if (r) { const s = map.project(ax, ay, { box: true }); if (s && Number.isFinite(s.x)) list.push({ x: cr.left + s.x + (box.x - ax + r.dx) * z, y: cr.top + s.y + (box.y - ay + r.dy) * z, w: box.w * z, h: box.h * z }); }
      return r;
    };
    return pass;
  };
};
const WRAP = async () => {
  const live = await globalThis.__wyllsDemo.world(), orig = live.goal.bind(live);
  const R = globalThis.__rpe = { share: null, taken: [], marker: null };
  live.goal = function (...a) {
    const g = orig(...a);
    if (!g) return g;
    let e = g.economy, x = g.exploration;
    if (e && (R.share !== null || R.taken.length)) e = { ...e, sites: e.sites.map(s => (s.nation === g.player && R.share !== null ? { ...s, share: R.share } : s)), recent: [...(e.recent ?? []), ...R.taken] };
    if (x && R.marker) x = { ...x, marker: R.marker, holder: g.player, held: 11 };
    return { ...g, economy: e, exploration: x };
  };
  const g = orig();
  globalThis.__rpeTurn = g.turn;
  return { player: g.player, site: g.economy.sites.find(s => s.nation === g.player) };
};
const FLY = ([p, q, tile, zoom, want]) => {
  const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), w = M['../map.mjs'].project(h.q, h.r), m = globalThis.__rpeMap;
  m.setView({ x: w.x, y: w.y, zoom }, { ms: 0 });
  const a = m.project(w.x, w.y), b = m.project(w.x + 100, w.y + 100);
  if (a && b && Number.isFinite(a.x)) { const kx = (b.x - a.x) / 100, ky = (b.y - a.y) / 100; m.setView({ x: w.x - (want.x - a.x) / kx, y: w.y - (want.y - a.y) / ky, zoom }, { ms: 0 }); }
  return { hq: h.q, hr: h.r };
};
// the effects' words on screen now: {text, kind, rect, o}
const WORDS = () => {
  const out = [];
  for (const el of document.querySelectorAll('.fx-word, .fx-tag')) {
    if (el.hidden) continue;
    const o = parseFloat(getComputedStyle(el).opacity);
    if (!(o > 0.05)) continue;
    const box = (el.classList.contains('fx-tag') ? el.querySelector('.fx-tag-plate') : el)?.getBoundingClientRect();
    if (!box || !(box.width > 0)) continue;
    out.push({ text: el.textContent.trim(), kind: el.classList.contains('fx-tag') ? 'tag' : 'word', o: +o.toFixed(2), r: { x: box.left, y: box.top, w: box.width, h: box.height } });
  }
  return out;
};
const DOCK = () => { const r = document.querySelector('nav.tabs')?.getBoundingClientRect(); return r && r.width > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; };
const hits = (a, b, gap = 0) => a.x < b.x + b.w - gap && b.x < a.x + a.w - gap && a.y < b.y + b.h - gap && b.y < a.y + a.h - gap;

const browser = await chromium.launch(muted({ headless: true }));
const results = [];
const EN = { num: '+17%', stage: 'Scaffolding up', taken: 'Caravan taken', lost: '−70 goods' };
const JA = { num: '+17%', stage: '足場が組まれた', taken: '隊商を奪われた', lost: '荷 −70' };
try {
  for (const view of opt.views.split(',')) {
    const [vw, vh] = view.split('x').map(Number);
    for (const lang of opt.langs.split(',')) {
      const W = lang === 'ja' ? JA : EN, tagOf = `${vw}x${vh}-${lang}`;
      const context = await browser.newContext({ viewport: { width: vw, height: vh }, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', hasTouch: vw < 760, isMobile: false });
      await context.route('**/*', route);
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', e => problems.push(`page error: ${e.message}`));
      page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
      await page.goto(base + `frontier/index.html?lang=${lang}`);
      await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
      // (a phone held sideways is asked to turn upright first: "Play sideways" — fix-lp69-check.mjs)
      for (let i = 0; i < 6 && vw > vh && vw < 760 && await page.locator('#demo-upright [data-du="go"]').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright [data-du="go"]').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(500); }
      await page.locator('[data-act="pick-faction"]').nth(1).click();
      await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
      for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; }
      await page.evaluate(SETUP);
      // (the notices of the first turns fade; a couple of turns so the map has drawn its village plates)
      for (let t = 0; t < 2; t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
      await sleep(2500);
      // close what stands over the map (the notices, the village drawer) — as a player's taps
      const CLEAR = () => page.evaluate(() => { for (const b of document.querySelectorAll('[data-act="feed-dismiss"], [data-act="notice-close"], [data-act="drawer-close"]')) { try { b.click(); } catch { /* gone */ } } });
      await CLEAR();
      const { player, site } = await page.evaluate(WRAP);
      const want = vw >= 1000 ? { x: Math.round(vw * 0.55), y: Math.round(vh * 0.6) } : vw > vh ? { x: Math.round(vw * 0.5), y: Math.round(vh * 0.62) } : { x: Math.round(vw * 0.5), y: Math.round(vh * 0.58) };
      const res = { view: tagOf, problems, rpe1: {}, rpe3: {}, rpe4: {} };

      // ---- Q-RPE-1: the number and the stage words
      await CLEAR();
      const sh = await page.evaluate(FLY, [site.p, site.q, site.tile, 1.4, want]);
      await sleep(900);
      await page.evaluate(() => { globalThis.__rpe.share = 0.17; });
      await sleep(3600);
      await page.evaluate(() => { globalThis.__rpe.share = 0.34; });
      let sawNum = 0, sawStage = 0, both = 0, overlap = 0, shotN = false, shotS = false;
      for (let i = 0; i < 55; i++) {
        const ws = await page.evaluate(WORDS);
        const n = ws.find(w => w.text === W.num), s = ws.find(w => w.text === W.stage);
        if (n) sawNum++; if (s) sawStage++;
        if (n && s) { both++; if (hits(n.r, s.r, 1)) overlap++; }
        if (opt.shots && n && !shotN) { shotN = true; await page.screenshot({ path: `${opt.shots}/rpe1-${tagOf}-number.png` }); }
        if (opt.shots && s && !shotS) { shotS = true; await page.screenshot({ path: `${opt.shots}/rpe1-${tagOf}-stage.png` }); }
        await sleep(70);
      }
      res.rpe1 = { sawNum, sawStage, both, overlap };
      check(sawNum > 0, `${tagOf} Q-RPE-1 the "+17%" number shows (${sawNum} samples)`);
      check(overlap === 0, `${tagOf} Q-RPE-1 the number and "${W.stage}" never overlap (${overlap} of ${both} samples with both; stage seen in ${sawStage})`);
      await sleep(1500);

      // ---- Q-RPE-3: the player's caravan taken far off screen, then beside the site
      await page.evaluate(([hq, hr]) => { globalThis.__rpe.taken.push({ kind: 'taken', nation: 1, caravan: 9001, by: 4, cargo: [46, 24, 0], tile: { q: hq + 40, r: hr }, bell: globalThis.__rpeTurn }); }, [sh.hq, sh.hr]);
      let farShown = 0, lostShown = 0, onDock = 0, farShot = false;
      for (let i = 0; i < 40; i++) {
        const ws = await page.evaluate(WORDS), dock = await page.evaluate(DOCK);
        if (ws.some(w => w.text === W.taken)) farShown++;
        if (ws.some(w => w.text === W.lost)) lostShown++;
        if (dock && ws.some(w => hits(w.r, dock, 1))) onDock++;
        if (opt.shots && !farShot && i === 6) { farShot = true; await page.screenshot({ path: `${opt.shots}/rpe3-${tagOf}-far.png` }); }
        await sleep(70);
      }
      await sleep(1200);
      await page.evaluate(([hq, hr]) => { globalThis.__rpe.taken.push({ kind: 'taken', nation: 1, caravan: 9002, by: 4, cargo: [0, 120, 0], tile: { q: hq + 2, r: hr - 1 }, bell: globalThis.__rpeTurn }); }, [sh.hq, sh.hr]);
      let nearShown = 0, nearShot = false;
      for (let i = 0; i < 40; i++) {
        const ws = await page.evaluate(WORDS);
        if (ws.some(w => w.text === W.taken)) { nearShown++; if (opt.shots && !nearShot && i > 5) { nearShot = true; await page.screenshot({ path: `${opt.shots}/rpe3-${tagOf}-near.png` }); } }
        await sleep(70);
      }
      res.rpe3 = { farShown, lostShown, onDock, nearShown };
      check(farShown === 0, `${tagOf} Q-RPE-3 a raid off screen puts no "${W.taken}" on the screen (${farShown} samples)`);
      check(onDock === 0, `${tagOf} Q-RPE-3 no effect word on the dock (${onDock} samples)`);
      check(lostShown > 0 || vh < 400, `${tagOf} Q-RPE-3 the loss "${W.lost}" shows at the player's great work (${lostShown} samples)${vh < 400 ? ' (sideways: info only)' : ''}`);
      res.rpe3.nearInfo = `raid beside the site: caption seen in ${nearShown} samples`;
      say(`info ${tagOf} Q-RPE-3 ${res.rpe3.nearInfo}`);
      await sleep(1500);

      // ---- Q-RPE-4: the marker on the home village and round it
      await CLEAR(); await sleep(400); await CLEAR();
      const zoom = vw >= 1000 ? 2 : 1.6;
      // (the tile view is drawn round the village first: villageAt reads the tile model of what is drawn — the first holding)
      const hold = await page.evaluate(() => { const h = globalThis.__wyllsDemo.modules['fstate.mjs'].FS.holdings?.[0]; return h ? { p: h.p ?? h.province?.p, q: h.q ?? h.province?.q, tile: h.tile ?? h.idx ?? h.site, keys: Object.keys(h).join(',') } : null; });
      if (Number.isInteger(hold?.p) && Number.isInteger(hold?.q) && Number.isInteger(hold?.tile)) await page.evaluate(FLY, [hold.p, hold.q, hold.tile, zoom, want]);
      else { say('info holding', JSON.stringify(hold)); await page.evaluate(FLY, [site.p, site.q, site.tile, zoom, want]); }
      await sleep(1200);
      const homes = await page.evaluate(([player]) => {
        const M = globalThis.__wyllsDemo.modules, m = globalThis.__rpeMap, G = M['fgeo.mjs'];
        for (let p = -3; p <= 3; p++) for (let q = -3; q <= 3; q++) for (let t = 0; t < G.PROVINCE_TILES; t++) {
          const u = m.villageAt?.(p, q, t);
          if (u && u.owner === player) {
            const h = G.tileHex(p, q, t), out = [];
            for (let p2 = p - 1; p2 <= p + 1; p2++) for (let q2 = q - 1; q2 <= q + 1; q2++) for (let t2 = 0; t2 < G.PROVINCE_TILES; t2++) { const k = G.tileHex(p2, q2, t2); if (G.hexDistance(h.q, h.r, k.q, k.r) <= 1) out.push({ p: p2, q: q2, tile: t2, hex: { q: k.q, r: k.r }, d: G.hexDistance(h.q, h.r, k.q, k.r) }); }
            return { village: { p, q, tile: t }, around: out.sort((a, b) => a.d - b.d) };
          }
        }
        return null;
      }, [player]);
      if (!homes) say('debug', JSON.stringify(await page.evaluate(() => { const m = globalThis.__rpeMap; return { lod: m.drawnLod, zoom: m.cam?.drawn?.zoom, n: m.art?.modelNow?.byId?.size ?? null }; })));
      if (!homes) { check(false, `${tagOf} Q-RPE-4 no home village found on the tile view`); results.push(res); await context.close(); continue; }
      await page.evaluate(FLY, [homes.village.p, homes.village.q, homes.village.tile, zoom, want]);
      const has = await page.evaluate(() => typeof globalThis.__rpeMap.setMarks === 'function');
      let under = 0, underWithout = 0, tried = 0, worst = null;
      for (const c of homes.around) {
        await page.evaluate(mk => { globalThis.__rpe.marker = mk; }, { p: c.p, q: c.q, tile: c.tile, hex: c.hex });
        await sleep(1300);
        const read = () => page.evaluate(() => {
          const el = document.querySelector('#demo-castles .demo-marker'); if (!el) return null;
          const b = el.getBoundingClientRect(), mk = { x: b.left, y: b.top, w: b.width, h: b.height };
          const H = (a, o) => a.x < o.x + o.w - 1 && o.x < a.x + a.w - 1 && a.y < o.y + o.h - 1 && o.y < a.y + a.h - 1;
          return { mk, under: (globalThis.__rpeLabels ?? []).filter(l => H(l, mk)) };
        });
        const now = await read();
        if (process.env.RPE_DEBUG) { say('debug', c.tile, c.d, JSON.stringify(now?.mk), (await page.evaluate(() => (globalThis.__rpeLabels ?? []).length))); if (opt.shots) await page.screenshot({ path: `${opt.shots}/dbg-${tagOf}-${c.p},${c.q},${c.tile}.png` }); }
        if (!now) continue;
        tried++;
        if (now.under.length) { under++; worst ??= { c, now }; }
        if (has) {
          // the same frame without the marks (as main): how many labels the marker would cover
          const fn = await page.evaluate(() => { const m = globalThis.__rpeMap; globalThis.__rpeSaved = m.marksOf; m.setMarks(null); return true; });
          await sleep(500);
          const off = await read();
          if (off?.under.length) { underWithout++; if (opt.shots && underWithout === 1) await page.screenshot({ path: `${opt.shots}/rpe4-${tagOf}-without-marks.png` }); }
          await page.evaluate(() => { const m = globalThis.__rpeMap; m.setMarks(globalThis.__rpeSaved); });
          await sleep(500);
          if (fn && off?.under.length && opt.shots && underWithout === 1) await page.screenshot({ path: `${opt.shots}/rpe4-${tagOf}-with-marks.png` });
        } else if (now.under.length && opt.shots && under === 1) await page.screenshot({ path: `${opt.shots}/rpe4-${tagOf}-main.png` });
      }
      res.rpe4 = { tried, under, underWithout: has ? underWithout : null, worst: worst ? { tile: worst.c, marker: worst.now.mk, labels: worst.now.under } : null };
      check(tried > 0, `${tagOf} Q-RPE-4 the marker drawn on ${tried} tiles round the home village`);
      check(under === 0, `${tagOf} Q-RPE-4 no map label under the marker's standard and count (${under} of ${tried} tiles${has ? `; without the marks: ${underWithout}` : ''})`);
      check(problems.length === 0, `${tagOf} no page / console error${problems.length ? `: ${problems.slice(0, 3).join(' | ')}` : ''}`);
      results.push(res);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
if (opt.out) writeFileSync(opt.out, JSON.stringify({ dir: opt.dir, results, fails }, null, 1));
say(fails.length ? `FAIL ${fails.length}` : 'PASS');
process.exit(fails.length ? 1 : 0);
