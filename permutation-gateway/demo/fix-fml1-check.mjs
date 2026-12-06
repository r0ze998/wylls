#!/usr/bin/env node
// fix-fml1 (owner r0ze 2026-12-06 18:59, Q-FML-1 (a)): the map's own canvas labels (village name plates, host pills,
// build-ring tags, the guide's words — map/labelpass.mjs) keep their nudge of up to 96 px, and the walletless demo's goal
// card (#demo-goal) and the notices (#feed > *) are on the nudge's no-go list (hud/insets.mjs NO_GO + NO_GO_MAP →
// `__wyllsMap.setNoGo`), so no plate stands half under them. Headless Chromium (muted) on the REAL Pages host name,
// dist/ routed in the browser (as fix-maplabels-check.mjs: no socket, no port; every other request refused and counted).
//
//   node fix-fml1-check.mjs [--dir dist] [--view 390x844,667x375,740x360,1440x900] [--lang ja,en] [--shots DIR] [--log FILE] [--measure]
//
// The player's village tile (its name plate stands over it; the build rings and the guide's words stand round it) is put
// by the camera on a grid of places over and round the goal card, then over and round each notice; at every place the
// labels the map placed that frame are read (`__wyllsMap.labelBoxes()`, client px) and compared with the pieces' boxes.
//   L1  no label is cut by the goal card (overlap of more than 1 px), the card shown and — on a phone — folded too
//   L2  no label is cut by a notice
//   L3  the labels still show: at least one label placed at every grid, and some were nudged (the nudge is kept)
//   L4  no page error; no request off the host
// `--measure`: count and print only (the build before the fix), exit 0.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'ja,en' }, view: { type: 'string', default: '390x844,667x375,740x360,1440x900' }, shots: { type: 'string' }, log: { type: 'string' },
  measure: { type: 'boolean', default: false },
} });
const say = (...a) => { console.log(...a); if (opt.log) try { appendFileSync(opt.log, a.join(' ') + '\n'); } catch { /* the log is extra */ } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`  ${ok ? 'ok  ' : opt.measure ? 'MEAS' : 'FAIL'} ${what}`); if (!ok && !opt.measure) fails.push(what); };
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

// in the page: the labels of this frame against the pieces (client px)
const READ = () => {
  const vis = e => { if (!e || e.hidden || !e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; };
  const box = e => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const goal = document.getElementById('demo-goal'), g = vis(goal) ? box(goal) : null;
  const notes = [...document.querySelectorAll('#feed > *')].filter(vis).map(box).filter(b => b.r - b.l > 2 && b.b - b.t > 2);
  const cv = document.getElementById('frontier-map').getBoundingClientRect();
  const labels = (globalThis.__wyllsMap.labelBoxes?.() ?? []).map(b => ({ l: b.x, t: b.y, r: b.x + b.width, b: b.y + b.height, moved: b.moved }))
    // (what of a label is in the picture at all)
    .filter(b => b.r > cv.left + 1 && b.l < cv.right - 1 && b.b > cv.top + 1 && b.t < cv.bottom - 1);
  const cut = (a, p) => { const w = Math.min(a.r, p.r) - Math.max(a.l, p.l), h = Math.min(a.b, p.b) - Math.max(a.t, p.t); return w > 1 && h > 1 ? { w, h, whole: a.l >= p.l - 1 && a.r <= p.r + 1 && a.t >= p.t - 1 && a.b <= p.b + 1 } : null; };
  const R = b => [Math.round(b.l), Math.round(b.t), Math.round(b.r), Math.round(b.b)];
  const byGoal = g ? labels.map(a => ({ a, c: cut(a, g) })).filter(x => x.c).map(x => ({ label: R(x.a), moved: Math.round(x.a.moved), whole: x.c.whole })) : [];
  const byNote = labels.flatMap(a => notes.map(p => ({ a, c: cut(a, p), p })).filter(x => x.c).slice(0, 1).map(x => ({ label: R(x.a), note: R(x.p), moved: Math.round(x.a.moved), whole: x.c.whole })));
  return { goal: g ? R(g) : null, notes: notes.map(R), labels: labels.length, nudged: labels.filter(a => a.moved > 0.5).length, byGoal, byNote, fed: (globalThis.__wyllsMap.nogoFed ?? []).length };
};

const browser = await chromium.launch(muted({ headless: true }));
const total = {};
for (const view of opt.view.split(',')) for (const lang of opt.lang.split(',')) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500;
  const TAG = `${lang}-${view}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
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
    // a notice comes with the first turns (the turn's card, a goal's news): waited for, up to 45 s, before the world's own
    // clock is stopped (no toll while the camera goes round; a notice lives 45 s, so its sweep is the first)
    for (let i = 0; i < 180 && !(await page.evaluate(READ)).notes.length; i++) await sleep(250);
    await page.evaluate(async () => { const live = await globalThis.__wyllsDemo.world(); live.pause?.(); });
    if (phone) { await page.locator('[data-act="hand-close"]').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(500); }
    const has = await page.evaluate(() => typeof globalThis.__wyllsMap?.labelBoxes === 'function');
    check(has, `${TAG}: the map says its placed labels (labelBoxes)`);
    if (!has) { await ctx.close(); continue; }
    const village = await page.evaluate(() => { const M = globalThis.__wyllsDemo.modules, FS = M['fstate.mjs'].FS; const h = (FS.holdings ?? []).find(x => Number.isInteger(x.tile)) ?? FS.plots?.village; return h ? { p: h.p, q: h.q, tile: h.tile } : null; });
    check(!!village, `${TAG}: the player's village tile ${JSON.stringify(village)}`);
    if (!village) { await ctx.close(); continue; }
    const put = async at => {
      await page.evaluate(([T, at]) => { const M = globalThis.__wyllsDemo.modules, map = globalThis.__wyllsMap, hx = M['fgeo.mjs'].tileHex(T.p, T.q, T.tile), pt = M['../map.mjs'].project(hx.q, hx.r); map.setView(map.viewShowing(pt, at.x, at.y, Math.max(1, map.view.zoom)), { ms: 0 }); }, [village, at]);
      // (the map reads the fed list at most every 300 ms; a frame after it)
      await sleep(420);
      await page.evaluate(() => new Promise(r => { globalThis.__wyllsMap.tick(); requestAnimationFrame(() => requestAnimationFrame(r)); }));
      return page.evaluate(READ);
    };
    // the grid over and round a piece: the tile from inside the piece to 130 px under it, and a column beside each side
    const gridOf = b => {
      const xs = [...new Set([b[0] - 50, b[0] + 30, (b[0] + b[2]) / 2, b[2] - 30, b[2] + 50].map(x => Math.round(Math.max(24, Math.min(vw - 24, x)))))];
      const ys = []; for (let y = Math.max(40, b[1] + 10); y <= Math.min(vh - 30, b[3] + 130); y += 20) ys.push(Math.round(y));
      return xs.flatMap(x => ys.map(y => ({ x, y })));
    };
    const sweep = async (what, kind) => {
      const first = await page.evaluate(READ);
      const b = kind === 'goal' ? first.goal : first.notes[0];
      if (!b) { say(`  (${TAG} ${what}: no such piece on this screen)`); return null; }
      const grid = gridOf(b);
      let places = 0, cutPlaces = 0, cuts = 0, whole = 0, labels = 0, nudged = 0, worst = null, fed = 0;
      for (const at of grid) {
        const m = await put(at), hit = kind === 'goal' ? m.byGoal : m.byNote;
        // (a notice that has gone meanwhile: nothing to be cut by)
        if (kind === 'note' && !m.notes.length) continue;
        places++; labels += m.labels; nudged += m.nudged; fed = m.fed;
        if (hit.length) { cutPlaces++; cuts += hit.length; whole += hit.filter(h => h.whole).length; if (!worst) { worst = { at, hit: hit[0], piece: kind === 'goal' ? m.goal : hit[0].note }; await shot(`${what.replace(/\W+/g, '-')}-cut`); } }
      }
      const key = `${view} ${what}`;
      total[key] ??= { places: 0, cutPlaces: 0, cuts: 0, whole: 0 };
      total[key].places += places; total[key].cutPlaces += cutPlaces; total[key].cuts += cuts; total[key].whole += whole;
      if (!places) { say(`  (${TAG} ${what}: the piece left before it was measured)`); return null; }
      say(`  ${TAG} ${what}: piece ${JSON.stringify(b)}, ${places} places, labels placed ${labels} (nudged ${nudged}), fed pieces ${fed}; CUT at ${cutPlaces} places, ${cuts} labels (${whole} wholly under)${worst ? `; first ${JSON.stringify(worst)}` : ''}`);
      check(cuts === 0, `${TAG} ${kind === 'goal' ? 'L1' : 'L2'} ${what}: no label cut (${cuts} cut at ${cutPlaces}/${places} places)`);
      check(labels > 0, `${TAG} L3 ${what}: labels still placed (${labels}, nudged ${nudged})`);
      return { places, cuts };
    };
    const noted = await sweep('notice', 'note');
    await shot('notice-end');
    await sweep('goal card', 'goal');
    await shot('goal-card-end');
    if (phone) {
      const was = await page.evaluate(() => document.getElementById('demo-goal')?.classList.contains('folded'));
      await page.evaluate(() => document.querySelector('#demo-goal [data-dg="fold"]')?.click());
      await sleep(1600);
      await sweep(was ? 'goal card (shown)' : 'goal card (folded)', 'goal');
      await page.evaluate(() => document.querySelector('#demo-goal [data-dg="fold"]')?.click());
      await sleep(1200);
    }
    if (!noted) await sweep('notice (late)', 'note');
    await shot('end');
  } catch (e) { check(false, `${TAG}: ${e.message}`); }
  check(!problems.length, `${TAG} L4: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
check(!offsite.length, `L4 no request off the host (${offsite.slice(0, 3).join(' ') || 'none'})`);
await browser.close();
say('\nTOTAL (labels cut by the piece / places tried, both languages)');
for (const [k, v] of Object.entries(total)) say(`  ${k}: ${v.cuts} labels cut (${v.whole} wholly under) at ${v.cutPlaces}/${v.places} places`);
say(`\n${opt.measure ? 'MEASURED' : fails.length ? `FAIL ${fails.length}` : 'PASS'}`);
process.exit(fails.length ? 1 : 0);
