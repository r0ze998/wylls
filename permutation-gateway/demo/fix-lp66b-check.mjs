#!/usr/bin/env node
// fix-lp66b — owner Q-LP66-1 (a) and Q-LP66-4 (a) (r0ze 2026-12-06 07:00; loop-play66 BREAK-4 and BREAK-1), in the browser:
// headless Chromium (muted) on the REAL Pages host name, dist/ routed in the browser (no socket; every other request refused
// and counted; only GET). Real taps / clicks / keys on the page; the world's test hooks only set the premise and read results.
//
//   node fix-lp66b-check.mjs [--dir dist] [--runs en-390x844-tap,ja-390x844-tap,ja-667x375-tap,en-1440x900-key] [--shots DIR]
//
//   F1  (Q-LP66-4) phone held upright: the Village card's Farm Build (a real tap) → the lens; over ~6 s of turns (the turn's
//       notices come and go, none is put away) EVERY lit tile stands inside the screen with nothing over it (the point is
//       the map's canvas); a real tap on a lit tile that is not the best builds there
//   F2  (Q-LP66-1) the card row of each building says where the next copy would go ("Best tile: …" / 「いちばん良いマス：…」)
//   F3  (Q-LP66-1) the village has no free tile for a Library (premise: plotsFill): its row says "No free tile" /
//       「空いているマスがありません」; the Library's Build (a real tap, a click, or Enter from the keyboard) → a VISIBLE
//       notice with the reason (not only the hidden live line), no lens, no order but the refused PlotChoose
//   F4  (Q-LP66-1) "While you wait" offers no "Build: Library" quick button then
// Always: no request off the host, no non-GET, no page error; no "season" / "AI" in what is checked.
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  runs: { type: 'string', default: 'en-390x844-tap,ja-390x844-tap,ja-667x375-tap,en-1440x900-key,ja-1440x900-mouse' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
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
const NOPLOT = { en: 'No free tile left for Library', ja: '書庫を建てられる空いたマスがありません' };
const NOTILE = { en: 'No free tile', ja: '空いているマスがありません' };
// (war-per-turn-rates, owner Q-LPT-8 (a): the War — the bare address — says "+2.8/turn"; the classic demo "+17/h")
const BEST = { en: /^Best tile( \(nearest\))?: .+ \+\d+(?:\.\d)?\/(?:h|turn)$/, ja: /^いちばん良いマス(（いちばん近い）)?：.+ \+\d+(?:\.\d)?\/\u2060?(?:時|ターン)$/ };

for (const run of opt.runs.split(',')) {
  const [lang, view, input] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, upright = vw < 760 && vh > 500;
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
  const orders = () => world(live => live.orders.map(x => `${x.name}${x.ok ? '' : `!${x.code}`}`));
  const fsPlots = () => page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.plots);
  const pickKind = () => page.evaluate(() => document.getElementById('frontier-map')?.dataset.pick ?? null);
  const tileAt = t => page.evaluate(({ p, q, tile }) => {
    const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), c = M['../map.mjs'].project(h.q, h.r), at = globalThis.__wyllsMap.project(c.x, c.y);
    const r = document.getElementById('frontier-map').getBoundingClientRect();
    const x = Math.round(r.left + at.x), y = Math.round(r.top + at.y), inside = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
    const top = inside ? document.elementFromPoint(x, y) : null;
    return { x, y, inside, on: top?.id || (top ? `${top.tagName.toLowerCase()}.${String(top.className).split(' ')[0]}${top.closest('[id]') ? `@${top.closest('[id]').id}` : ''}` : null) };
  }, t);
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    if (input === 'key') { await loc.focus(); await page.keyboard.press('Enter'); return; }
    const b = await loc.boundingBox();
    if (!b) throw new Error('no box');
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (input === 'tap') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  };
  // the Village card (the tab), with the "Other buildings" fold open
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
  const rowLine = item => page.evaluate(i => { const b = document.querySelector(`#panel [data-act="build"][data-item="${i}"]:not([data-best])`); const li = b?.closest('li'); const s = li?.querySelector('.br-plot'); return s ? { text: s.textContent.trim(), none: s.classList.contains('br-plot-none'), shown: s.getBoundingClientRect().height > 0, disabled: !!b.disabled } : null; }, item);
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    for (let i = 0; i < 60 && !(await fsPlots()); i++) await sleep(250);
    await sleep(1500);

    // F2: the card rows
    await villageCard();
    const farm = await rowLine(0), lib0 = await rowLine(5);
    check(!!farm && farm.shown && BEST[lang].test(farm.text), `${TAG} F2: the Farm row says "${farm?.text}"`);
    check(!!lib0 && lib0.shown && BEST[lang].test(lib0.text), `${TAG} F2: the Library row says "${lib0?.text}"`);
    await shot('01-card');

    // F1: phone upright, every lit tile in sight and free to press
    if (upright) {
      await press(page.locator('#panel [data-act="build"][data-item="0"]:not([data-best])').first());
      for (let i = 0; i < 20 && (await pickKind()) !== 'build'; i++) await sleep(150);
      check((await pickKind()) === 'build', `${TAG} F1: Farm → the lens`);
      await sleep(1800);
      const opts = (await fsPlots()).options[0];
      const card = await page.evaluate(() => { const r = document.getElementById('hand-pop')?.getBoundingClientRect(); return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom) } : null; });
      let worst = null;
      for (let k = 0; k < 4; k++) {
        const seen = [];
        for (const t of opts) seen.push({ tile: t.tile, ...(await tileAt(t)) });
        const bad = seen.filter(s => !s.inside || s.on !== 'frontier-map');
        const feed = await page.evaluate(() => [...document.querySelectorAll('#feed > *')].filter(e => e.getBoundingClientRect().height > 0).length);
        if (!worst || bad.length > worst.bad.length) worst = { k, bad, seen, feed };
        if (k === 1) await shot('02-lens');
        await sleep(2000);
      }
      check(worst.bad.length === 0, `${TAG} F1: all ${opts.length} lit tiles in sight and on top over 4 looks ~6 s (card y ${card?.top}–${card?.bottom}; worst look ${worst.k}: ${worst.bad.length} hidden ${worst.bad.map(b => `${b.tile}@${b.x},${b.y}→${b.on}`).join(' ')}; notices up ${worst.feed}; tiles ${worst.seen.map(s => `${s.tile}:${s.y}`).join(' ')})`);
      // a real tap on a lit tile that is not the best
      const want = opts[opts.length - 1], a = await tileAt(want);
      const o0 = (await orders()).length;
      await page.touchscreen.tap(a.x, a.y);
      for (let i = 0; i < 40 && (await orders()).length <= o0; i++) await sleep(150);
      await sleep(600);
      const W = await world(live => live.plots());
      const got = W.plots.find(x => x.item === 0);
      check(!!got && got.tile === want.tile && got.p === want.p && got.q === want.q, `${TAG} F1: a tap on lit tile ${want.tile} (not the best ${opts[0].tile}) → Farm on ${got ? got.tile : 'nothing'} (${(await orders()).slice(o0).join(' ')})`);
      await villageCard();
    }

    // F3: no free tile for a Library
    const fill = await world(live => live.testPlay.plotsFill(5));
    for (let i = 0; i < 40 && ((await fsPlots())?.options?.[5]?.length ?? 1) > 0; i++) await sleep(250);
    await sleep(800);
    await villageCard();
    const lib = await rowLine(5);
    check(fill.ok && fill.left === 0 && !!lib && lib.shown && lib.none && lib.text === NOTILE[lang], `${TAG} F3: premise ${fill.tiles?.length} tiles taken; the Library row says "${lib?.text}" (marked ${lib?.none})`);
    // (no notice from before on screen: the turn's notices are put away first, so the one checked is the press's)
    await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
    await sleep(400);
    const o1 = (await orders()).length;
    const btn = page.locator('#panel [data-act="build"][data-item="5"]:not([data-best])').first();
    check(!lib.disabled, `${TAG} F3: the Library's Build stays enabled (owner (a): a press says why)`);
    await press(btn);
    let seen = null;
    for (let i = 0; i < 20 && !seen; i++) {
      await sleep(200);
      seen = await page.evaluate(t => {
        for (const e of document.querySelectorAll('body *')) {
          if (e.closest('#map-summary, .visually-hidden, [aria-hidden="true"]') || e.children.length > 3 || !e.textContent.includes(t)) continue;
          const r = e.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false) return { tag: e.tagName.toLowerCase(), cls: String(e.className).slice(0, 40), y: Math.round(r.top), text: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 160) };
        }
        return null;
      }, NOPLOT[lang]);
    }
    await shot('03-library-refused');
    const after = (await orders()).slice(o1);
    check(!!seen, `${TAG} F3: a visible notice with the reason after the ${input} on Build: ${seen ? `${seen.tag}.${seen.cls} y${seen.y} "${seen.text}"` : 'none'}`);
    check((await pickKind()) === null && after.every(x => !/^Build/.test(x)) && after.some(x => x === 'PlotChoose!NoPlot'), `${TAG} F3: no lens, no Build; the world refused the tile ask (${after.join(' ') || 'none'})`);
    check(!seen || !/season|\bAI\b/i.test(seen.text), `${TAG} F3: no "season"/"AI" in the notice`);
    if (input === 'key') {
      const f = await page.evaluate(() => { const a = document.activeElement; return `${a?.dataset?.act ?? a?.tagName}/${a?.dataset?.item ?? ''}`; });
      check(f !== 'BODY/', `${TAG} F3: the keyboard focus is not lost (${f})`);
    }

    // F4: "While you wait" — no "Build: Library"
    const quick = await page.evaluate(() => [...document.querySelectorAll('[data-act="build"][data-best]')].map(b => `${b.dataset.item}:${b.textContent.trim()}`));
    check(!quick.some(q => q.startsWith('5:')), `${TAG} F4: no "Build: Library" quick button (${quick.join(', ') || 'none shown'})`);
    check(!problems.length, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  } catch (e) {
    check(false, `${TAG}: ${e.message}`);
    await shot('error');
  }
  await ctx.close();
}
await browser.close();
check(offsite.length === 0, `no request off the host, no non-GET (${offsite.length}${offsite.length ? `: ${offsite.slice(0, 3).join(' ')}` : ''})`);
say(`\n${fails.length ? `FAIL ${fails.length}` : 'PASS'} (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
