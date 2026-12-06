#!/usr/bin/env node
// fix-vpr539 — owner Q-VPR539-1 (a) (r0ze 2026-12-06 19:57), in the browser: headless Chromium (muted) on the REAL Pages
// host name, dist/ routed in the browser (no socket; every other request refused and counted; only GET). Real clicks /
// keys on the page; the world's test hooks only read results.
//
//   node fix-vpr539-check.mjs [--dir dist] [--runs en-1440x900-click-0,...] [--shots DIR]
//   (a run is lang-WxH-input-nation; input click | key | tap)
//
//   R0  the "Relations" tag opens its card (real input); the card stands on the map
//   R1  the Village card's Farm Build → the lens: the card is CLOSED (verify-pr539: at 1440×900 it stayed open over 3 of 4
//       lit tiles and, its tag hidden during the pick by fix-vpr533, only its own Close took it away)
//   R2  over ~4 s EVERY lit tile stands inside the screen with the map on top at its centre, and neither the Relations
//       card nor a tag at its centre or 4 points around it (another piece at an off-centre point is listed as a note)
//   R3  Cancel / Esc: nothing built, the tag is back, the card is still closed; the tag opens it again
//   R4  with the card open again, a second pick closes it again and ends on a lit tile that lay UNDER the card (a real
//       click on the tile; key: its list row + Enter): built there
//   R5  after the pick the card stays closed, the tag is back and opens it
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
  runs: { type: 'string', default: 'en-1440x900-click-0,ja-1440x900-click-3,en-1440x900-key-0,en-1280x720-click-4,ja-1920x1080-click-1,en-1024x768-click-2' }, shots: { type: 'string' },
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
const browser = await chromium.launch(muted({ headless: true }));

for (const run of opt.runs.split(',')) {
  const [lang, view, input, nation = '0'] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, upright = phone && vh > vw;
  const TAG = run;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const world = (fn, arg = null) => page.evaluate(async ({ src, arg }) => { const live = await globalThis.__wyllsDemo.world(); return (0, eval)(src)(live, arg); }, { src: fn.toString(), arg });
  const fsPlots = () => page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.plots);
  const pickKind = () => page.evaluate(() => document.getElementById('frontier-map')?.dataset.pick ?? null);
  // the two tags: shown = laid out, placed by their slot finder, not visibility-hidden
  const tags = () => page.evaluate(() => Object.fromEntries(['demo-trav-list', 'demo-rel-btn'].map(id => { const e = document.getElementById(id); return [id, !!e && !e.hidden && e.getClientRects().length > 0 && e.classList.contains('placed') && getComputedStyle(e).visibility !== 'hidden']; })));
  const tagsSay = t => `Travelers ${t['demo-trav-list'] ? 'shown' : 'hidden'}, Relations ${t['demo-rel-btn'] ? 'shown' : 'hidden'}`;
  const tagsBack = async want => { let t = await tags(); for (let i = 0; i < 20 && Object.keys(want).some(k => want[k] && !t[k]); i++) { await sleep(150); t = await tags(); } return t; };
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    if (input === 'key') {
      // (the page gives the focus back to the pick's opener a moment after the pick ends: Enter goes out only once the
      //  element holds the focus over two looks — else it would press the village card's Build again)
      for (let i = 0, held = 0; i < 20 && held < 2; i++) { await loc.focus(); await sleep(120); held = await loc.evaluate(e => document.activeElement === e) ? held + 1 : 0; }
      if (!await loc.evaluate(e => document.activeElement === e)) throw new Error('the element does not hold the focus');
      await page.keyboard.press('Enter'); return;
    }
    const b = await loc.boundingBox();
    if (!b) throw new Error('no box');
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (input === 'tap') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  };
  const villageCard = async () => {
    for (let i = 0; i < 4; i++) {
      const on = await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' && globalThis.__wyllsDemo.modules['fstate.mjs'].FS.tab === 'holding' && !!document.querySelector('#panel [data-act="build"][data-item="0"]'));
      if (on) break;
      const tab = page.locator('#tabs [data-tab="holding"]').first();
      if (await tab.isVisible().catch(() => false)) await press(tab); else await page.evaluate(() => document.querySelector('[data-tab="holding"]')?.click());
      await sleep(1200);
    }
    await page.evaluate(() => { for (const s of document.querySelectorAll('#panel #hp-build details')) s.open = true; });
    await sleep(300);
  };
  const startFarmPick = async () => {
    for (let k = 0; k < 4 && (await pickKind()) !== 'build'; k++) {
      await villageCard();
      await page.evaluate(() => { document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()); document.querySelector('#dpl-held button')?.click(); });
      await sleep(400);
      const loc = page.locator('#panel [data-act="build"][data-item="0"]:not([data-best])').first();
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      const free = input === 'key' || await loc.evaluate(b => { const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && b.contains(t); }).catch(() => false);
      if (!free) { await sleep(600); continue; }
      await press(loc);
      for (let i = 0; i < 20 && (await pickKind()) !== 'build'; i++) await sleep(150);
    }
    return (await pickKind()) === 'build';
  };
  // the Relations card: open = laid out and not hidden; its box
  const card = () => page.evaluate(() => { const p = document.getElementById('demo-rel-panel'), b = document.getElementById('demo-rel-btn'); const open = !!p && !p.hidden && p.getClientRects().length > 0 && getComputedStyle(p).visibility !== 'hidden'; const r = open ? p.getBoundingClientRect() : null; return { open, expanded: b?.getAttribute('aria-expanded') ?? null, box: r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null }; });
  const cardSay = c => (c.open ? `open@${Math.round(c.box.l)},${Math.round(c.box.t)}–${Math.round(c.box.r)},${Math.round(c.box.b)}` : 'closed') + ` aria-expanded=${c.expanded}`;
  const openCard = async () => {
    for (let k = 0; k < 4 && !(await card()).open; k++) {
      let t = await tags();
      for (let i = 0; i < 40 && !t['demo-rel-btn']; i++) { await sleep(250); t = await tags(); }
      await sleep(450);                              // (the tag has settled in its slot)
      await press(page.locator('#demo-rel-btn'));
      for (let i = 0; i < 10 && !(await card()).open; i++) await sleep(150);
    }
    await sleep(500);
    return card();
  };
  // a lit tile's centre and 4 points around it: what is on top at each
  const tilePoints = t => page.evaluate(({ p, q, tile }) => {
    const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), c = M['../map.mjs'].project(h.q, h.r), at = globalThis.__wyllsMap.project(c.x, c.y);
    const r = document.getElementById('frontier-map').getBoundingClientRect();
    const cx = Math.round(r.left + at.x), cy = Math.round(r.top + at.y);
    const name = top => (top ? (top.id || `${top.tagName.toLowerCase()}.${String(top.className).split(' ')[0]}${top.closest('[id]') ? `@${top.closest('[id]').id}` : ''}`) : 'outside');
    return [[0, 0], [-7, 0], [7, 0], [0, -7], [0, 7]].map(([dx, dy]) => { const x = cx + dx, y = cy + dy, inside = x >= 2 && y >= 2 && x < innerWidth - 2 && y < innerHeight - 2; return { x, y, inside, on: inside ? name(document.elementFromPoint(x, y)) : 'outside' }; });
  }, t);
  const under = (pt, box) => !!box && pt.x >= box.l && pt.x < box.r && pt.y >= box.t && pt.y < box.b;
  const lookAll = async (opts, looks, name) => {
    let worst = null, last = null; const edge = new Set();
    for (let k = 0; k < looks; k++) {
      const seen = [];
      for (const t of opts) seen.push({ t, pts: await tilePoints(t) });
      const REL = /demo-rel-panel|demo-rel-btn|demo-trav-list|demo-trav-panel/;
      const bad = seen.filter(s => !s.pts[0].inside || s.pts[0].on !== 'frontier-map' || s.pts.some(p => REL.test(p.on)));
      for (const s of seen) for (const p of s.pts.slice(1)) if (p.inside && p.on !== 'frontier-map' && !REL.test(p.on)) edge.add(`tile ${s.t.tile}@${p.x},${p.y}→${p.on}`);
      if (!worst || bad.length > worst.bad.length) worst = { k, bad };
      last = seen;
      if (k === 0 && name) await shot(name);
      if (k < looks - 1) await sleep(1300);
    }
    if (edge.size) say(`  note: off-centre points (7 px from a lit tile's centre) under another piece, not the Relations card or a tag: ${[...edge].join(' ')}`);
    return { worst, last, say: `worst look ${worst.k}: ${worst.bad.length} covered ${worst.bad.map(b => `${b.t.tile}@${b.pts[0].x},${b.pts[0].y}→${[...new Set(b.pts.map(p => p.on))].join('/')}`).join(' ')}` };
  };
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(Number(nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    for (let i = 0; i < 60 && !(await fsPlots()); i++) await sleep(250);
    let t0 = await tags();
    for (let i = 0; i < 40 && !t0['demo-rel-btn']; i++) { await sleep(250); t0 = await tags(); }
    say(`  note: before the pick: ${tagsSay(t0)}`);

    // R0
    const c0 = await openCard();
    check(c0.open && c0.expanded === 'true', `${TAG} R0: the Relations tag opens its card (${cardSay(c0)})`);
    await shot('00-card-open');

    // R1/R2
    check(await startFarmPick(), `${TAG} R1: Farm Build → the lens`);
    await sleep(700);
    const c1 = await card(), t1 = await tags();
    check(!c1.open && c1.expanded === 'false', `${TAG} R1: the pick closed the Relations card (${cardSay(c1)})`);
    check(!t1['demo-trav-list'] && !t1['demo-rel-btn'], `${TAG} R1: both tags hidden during the pick (${tagsSay(t1)})`);
    const opts = (await fsPlots()).options[0];
    const l1 = await lookAll(opts, 3, '01-lens');
    const was1 = l1.last.filter(s => under(s.pts[0], c0.box)).map(s => s.t.tile);
    say(`  note: lit tiles whose centre lies where the card stood before the pick: ${was1.length} of ${opts.length} [${was1.join(',')}]`);
    check(l1.worst.bad.length === 0, `${TAG} R2: all ${opts.length} lit tiles inside, the map on top at the centre, no Relations card / tag at 5 points, over 3 looks (${l1.say})`);

    // R3: Cancel / Esc
    const n0 = (await world(live => live.plots())).plots.length;
    if (input === 'key') await page.keyboard.press('Escape'); else await press(page.locator('#hand-pop [data-act="plot-cancel"]').first());
    for (let i = 0; i < 20 && (await pickKind()) !== null; i++) await sleep(150);
    const t3 = await tagsBack({ 'demo-rel-btn': true });
    const n3 = (await world(live => live.plots())).plots.length, c3 = await card();
    check((await pickKind()) === null && n3 === n0 && t3['demo-rel-btn'], `${TAG} R3: ${input === 'key' ? 'Esc' : 'Cancel'} → no lens, nothing built (${n0}→${n3}), the Relations tag is back (${tagsSay(t3)})`);
    check(!c3.open && c3.expanded === 'false', `${TAG} R3: after ${input === 'key' ? 'Esc' : 'Cancel'} the card is still closed (${cardSay(c3)})`);
    await shot('02-after-cancel');
    // (keyboard: Esc gives the focus back to the bar's Build, whose fan of building cards opens over the map — the tags
    //  stand aside while it is open, as before this change; a second Esc closes the fan and they come back)
    if (input === 'key') for (let k = 0; k < 3; k++) { await sleep(1500); if ((await tags())['demo-rel-btn']) break; await page.keyboard.press('Escape'); }
    const c3b = await openCard();
    check(c3b.open && c3b.expanded === 'true', `${TAG} R3: the tag opens the card again (${cardSay(c3b)})`);

    // R4: the card open again → a second pick closes it again; end the pick on a lit tile that lay under the card
    check(await startFarmPick(), `${TAG} R4: Farm Build → the lens again`);
    await sleep(700);
    const c4 = await card();
    check(!c4.open && c4.expanded === 'false', `${TAG} R4: the second pick closed the card again (${cardSay(c4)})`);
    const opts4 = (await fsPlots()).options[0];
    const l4 = await lookAll(opts4, 2, '03-lens-2');
    check(l4.worst.bad.length === 0, `${TAG} R4: all ${opts4.length} lit tiles inside with the map on top (${l4.say})`);
    const was4 = l4.last.filter(s => under(s.pts[0], c3b.box));
    const pickOf = was4.length ? was4[was4.length - 1] : l4.last[l4.last.length - 1], want = pickOf.t;
    say(`  note: picking tile ${want.tile} at ${pickOf.pts[0].x},${pickOf.pts[0].y} (${was4.length ? 'it lay under the open card' : 'no lit tile lay under the card in this view: the last one'}; ${was4.length} of ${opts4.length} lay under it)`);
    if (input === 'key') { const row = page.locator(`#hand-pop .plot-row[data-plot="${want.p},${want.q},${want.tile}"]`).first(); await row.focus(); await page.keyboard.press('Enter'); }
    else { const a = (await tilePoints(want))[0]; if (input === 'tap') await page.touchscreen.tap(a.x, a.y); else await page.mouse.click(a.x, a.y); }
    let got = null;
    for (let i = 0; i < 40 && !got; i++) { await sleep(150); got = (await world(live => live.plots())).plots.find(x => x.item === 0) ?? null; }
    check(!!got && got.p === want.p && got.q === want.q && got.tile === want.tile, `${TAG} R4: Farm on the picked tile ${want.tile} (${got ? got.tile : 'nothing'})`);

    // R5
    for (let i = 0; i < 20 && (await pickKind()) !== null; i++) await sleep(150);
    const t5 = await tagsBack({ 'demo-rel-btn': true }), c5 = await card();
    check((await pickKind()) === null && t5['demo-rel-btn'] && !c5.open && c5.expanded === 'false', `${TAG} R5: after the pick the tag is back and the card stays closed (${tagsSay(t5)}; ${cardSay(c5)})`);
    await shot('04-after-pick');
    const c5b = await openCard();
    check(c5b.open, `${TAG} R5: the tag opens the card again (${cardSay(c5b)})`);
    await shot('05-card-reopened');
    check(!problems.length, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  } catch (e) {
    check(false, `${TAG}: ${e.message.split('\n')[0]}`);
    await shot('error');
  }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host, no non-GET (${offsite.length}${offsite.length ? `: ${offsite.slice(0, 3).join(' ')}` : ''})`);
say(`\n${fails.length ? `FAIL ${fails.length}` : 'PASS'} (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
