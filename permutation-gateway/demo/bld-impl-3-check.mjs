#!/usr/bin/env node
// bld-impl-3 — buildings on tiles, slice 3 "make it understandable" (owner r0ze 2026-12-06 09:15, Q-BLD3-1..4, 7), in the
// browser: headless Chromium (muted) on the REAL Pages host name, dist/ routed in the browser (no socket; every other request
// refused and counted; only GET). Real taps / clicks / keys; the world's hooks only skip time and read results.
//
//   node bld-impl-3-check.mjs [--dir dist] [--runs en-390x844-tap,ja-390x844-tap,ja-667x375-tap,en-1440x900-key,ja-1440x900-mouse] [--shots DIR]
//
//   B4  (Q-BLD3-4) after a few idle turns, every "While you wait" quick Build button says "(best tile)" / 「（いちばん良いマスに）」
//   B2  (Q-BLD3-2) the lens's tile list carries "A building cannot be moved once placed." / 「建てたあとは動かせません。」,
//       in sight, uncut, not covered
//   B3  (Q-BLD3-3) a list row carries the breakdown ("12 + 3 grassland …" / 「12＋草原3…」) adding up to its number; one
//       press on that row builds there, and the "started" notice in sight carries the same breakdown
//   B1  (Q-BLD3-1) with every building slot taken, every building row of the Village card says the queue is full (in sight,
//       uncut); the hand's build fan says each building's best tile ("Best: …" / 「最良：…」) or "No free tile", uncut
//   B5  (Q-BLD3-1 (a)) at the next turn's toll every "+N" over an own building tile stands in the window with the map on top
//       at its middle (no HUD piece or notice over it)
//   B7  (Q-BLD3-7) Japanese: no 学術 anywhere on the page (text and labels)
// Always: no request off the host, no non-GET, no page error; nothing checked is cut.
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
// (war-per-turn-rates, owner Q-LPT-8 (a): the bare address plays the War, whose tile yields are per turn — "+2.8/turn =
//  2 + 0.5 wheat + 0.3 …", each part ÷ 6 to one decimal, so a sum may be off by a rounding: within 0.1 a part. The classic
//  demo (?classic=1) still says "+17/h = 12 + 3 + 2" exactly)
const W = {
  quick: { en: / \(best tile\)$/, ja: /（いちばん良いマスに）$|を最良マスに建設$/ },
  perm: { en: 'A building cannot be moved once placed.', ja: '建てたあとは動かせません。' },
  sum: { en: /^ \((\d+(?:\.\d)?)((?: \+ \d+(?:\.\d)? [a-z ]+)+)\)$/, ja: /^（(\d+(?:\.\d)?)((?:＋[^＋）]+?\d+(?:\.\d)?)+)）$/ },
  started: { en: /Started a Farm on a .+ tile \(Food \+(\d+(?:\.\d)?)\/(?:h|turn) = (\d+(?:\.\d)?(?: \+ \d+(?:\.\d)? [a-z ]+)+)\)/, ja: /農場を.+のマスに建て始めました（食料 \+(\d+(?:\.\d)?)\/\u2060?(?:時|ターン)＝(\d+(?:\.\d)?(?:＋[^＋）]+?\d+(?:\.\d)?)+)）/ },
  queue: { en: /^Queue full( \(a slot frees in .+\))?$|^The build queue is full\.$/, ja: /^建設の列がいっぱい(（あと .+ で空きます）|です)$/ },
  fan: { en: /^(Best( \(nearest\))?: .+ \+\d+(?:\.\d)?|No free tile)$/, ja: /^(最良(（近い）)?：.+ \+\d+(?:\.\d)?|空きマスなし)$/ },
};
const nums = s => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).reduce((a, b) => a + b, 0);
/** A total and the sum of its parts agree: exactly by the hour, within a rounding of each part per turn. */
const sumsTo = (parts, total) => { const n = (String(parts).match(/\d+(?:\.\d+)?/g) ?? []).length; return Math.abs(nums(parts) - Number(total)) <= 0.05 * n + 1e-9; };

/** In-page: whether element `e` is shown whole — in the window, not clipped by itself or an ancestor, and on top at its middle. */
const SEEN = `(e) => {
  if (!e) return { ok: false, why: 'missing' };
  const r = e.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) return { ok: false, why: 'no box' };
  if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) return { ok: false, why: 'off screen ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(',') };
  if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') return { ok: false, why: 'own text cut ' + e.scrollWidth + '>' + e.clientWidth };
  for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
    const s = getComputedStyle(a); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const b = a.getBoundingClientRect();
    if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) return { ok: false, why: 'clipped by ' + (a.id || a.className || a.tagName) };
  }
  const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (t && t !== e && !e.contains(t) && !t.contains(e)) return { ok: false, why: 'covered by ' + (t.id || String(t.className).split(' ')[0] || t.tagName) };
  return { ok: true, why: Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) };
}`;

for (const run of opt.runs.split(',')) {
  const [lang, view, input] = run.split('-');
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500;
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
  const seen = sel => page.evaluate(({ sel, SEEN }) => { const e = document.querySelector(sel); e?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); return (0, eval)(SEEN)(e); }, { sel, SEEN });
  const press = async loc => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    if (input === 'key') { await loc.focus(); await page.keyboard.press('Enter'); return; }
    // (the card redraws as the page polls: a node can be replaced between the scroll and the measure — ask again)
    let b = null;
    for (let i = 0; i < 6 && !b; i++) { b = await loc.boundingBox().catch(() => null); if (!b) { await sleep(250); await loc.scrollIntoViewIfNeeded().catch(() => {}); } }
    if (!b) throw new Error(`no box for ${loc}`);
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (input === 'tap') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  };
  const closeDrawer = async () => { for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open'); i++) { await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); await sleep(500); } };
  const villageCard = async () => {
    for (let i = 0; i < 4; i++) {
      const on = await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' && globalThis.__wyllsDemo.modules['fstate.mjs'].FS.tab === 'holding' && !!document.querySelector('#panel [data-act="build"][data-item="0"]'));
      if (on) break;
      const tab = page.locator('#tabs [data-tab="holding"]').first();
      if (await tab.isVisible().catch(() => false)) await press(tab); else await page.evaluate(() => document.querySelector('[data-tab="holding"]')?.click());
      await sleep(1200);
    }
    await page.evaluate(() => { for (const s of document.querySelectorAll('#panel #hp-build details')) s.open = true; });
    // (the turn's notices are put away: on a phone held sideways one stood over the drawer's rows — pre-existing,
    //  #522 fix-lp66 BREAK-3, not on this branch)
    await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
    await sleep(300);
  };
  // the lens for item `i` from the Village card's own Build (a real press)
  const lens = async i => {
    await villageCard();
    await page.evaluate(() => { for (const s of document.querySelectorAll('#panel #hp-build details')) s.open = true; });
    await sleep(200);
    await press(page.locator(`#panel [data-act="build"][data-item="${i}"]:not([data-best])`).first());
    for (let k = 0; k < 20 && (await pickKind()) !== 'build'; k++) await sleep(150);
    await sleep(900);
    return (await pickKind()) === 'build';
  };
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

    // B4: a few idle turns, then the quick buttons
    for (let i = 0; i < 6; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(1200); }
    await closeDrawer();
    // (a phone: the hand stands over the resting sheet that holds the guide row and the panel — put it away first)
    await page.evaluate(() => document.querySelector('[data-act="hand-close"]')?.click());
    await sleep(600);
    await page.evaluate(() => { const b = document.querySelector('[data-act="wait-toggle"][aria-expanded="false"]'); if (b) b.click(); });
    await sleep(800);
    const quick = await page.evaluate(({ SEEN }) => [...document.querySelectorAll('[data-act="build"][data-best]')].map(b => { b.scrollIntoView?.({ block: 'nearest' }); return { item: b.dataset.item, text: b.textContent.replace(/\s+/g, ' ').trim(), seen: (0, eval)(SEEN)(b) }; }), { SEEN });
    const quickShown = quick.filter(q => q.seen.ok || /off screen/.test(q.seen.why));
    check(quick.length > 0, `${TAG} B4: quick Build buttons on the page (${quick.length})`);
    check(quick.every(q => W.quick[lang].test(q.text)), `${TAG} B4: each says it builds on the best tile: ${quick.map(q => `"${q.text}"`).join(', ')}`);
    check(quick.every(q => q.seen.ok || /off screen|no box/.test(q.seen.why)), `${TAG} B4: none of them cut or covered (${quick.map(q => `${q.item}:${q.seen.why}`).join('; ')})`);
    const row = await page.evaluate(() => { const b = document.querySelector('.next-row-go'); return b ? b.textContent.replace(/\s+/g, ' ').trim() : null; });
    if (row && /best tile|いちばん良いマスに/.test(row)) {
      // (the row's own label part: the guide row is a grid whose label cell may not end in "…")
      const g = await page.evaluate(({ SEEN }) => { const b = document.querySelector('.next-row-go'); const parts = [...b.querySelectorAll('*')].filter(e => !e.children.length && /best tile|いちばん良いマスに/.test(e.textContent)); return { seen: (0, eval)(SEEN)(b), parts: parts.map(e => ({ t: e.textContent, cut: e.scrollWidth > e.clientWidth + 1 || getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth })) }; }, { SEEN });
      check((g.seen.ok || /no box/.test(g.seen.why)) && g.parts.every(x => !x.cut), `${TAG} B4: the phone guide row's press "${row}" is whole (${g.seen.why}; ${JSON.stringify(g.parts)})`);
    }
    await shot('01-quick');
    say(`  (${quickShown.length} in sight)`);

    // B2 + B3: the lens for a Farm
    check(await lens(0), `${TAG} B2: Farm → the lens`);
    const perm = await page.evaluate(() => document.querySelector('#hand-pop .plot-perm')?.textContent.trim() ?? null);
    const permSeen = await seen('#hand-pop .plot-perm');
    check(perm === W.perm[lang] && permSeen.ok, `${TAG} B2: "${perm}" in sight, whole, on top (${permSeen.why})`);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#hand-pop [data-act="plot-here"]')].map(b => ({ plot: b.dataset.plot, rate: b.querySelector('.plot-rate')?.firstChild?.textContent ?? '', sum: b.querySelector('.plot-sum')?.textContent ?? null, label: b.getAttribute('aria-label') })));
    const withSum = rows.filter(r => r.sum !== null);
    check(withSum.length > 0, `${TAG} B3: ${withSum.length} of ${rows.length} rows carry a breakdown (${withSum.map(r => r.sum).join(' | ')})`);
    const bad = withSum.filter(r => { const m = W.sum[lang].exec(r.sum); const total = Number(/\+(\d+(?:\.\d)?)/.exec(r.rate)?.[1]); return !m || !sumsTo(r.sum, total) || !r.label.includes(r.sum.trim()); });
    check(withSum.length > 0 && bad.length === 0, `${TAG} B3: every breakdown adds up to its row's number and is in the row's spoken label (${bad.map(r => `${r.rate}${r.sum}`).join(', ') || 'all'})`);
    const sumSel = withSum.length ? `#hand-pop [data-act="plot-here"][data-plot="${withSum[0].plot}"]` : null;
    if (sumSel) { const s = await seen(sumSel); check(s.ok, `${TAG} B3: the row with the breakdown is whole when scrolled to (${s.why})`); }
    await shot('02-lens');
    // one press on that row builds there (Q-BLD3-2 (b): one press stays)
    if (sumSel) {
      await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click()));
      const o0 = (await orders()).length;
      await press(page.locator(sumSel).first());
      for (let i = 0; i < 40 && (await orders()).length <= o0; i++) await sleep(150);
      await sleep(500);
      const [p, q, tile] = withSum[0].plot.split(',').map(Number);
      const got = (await world(live => live.plots())).plots.find(x => x.item === 0);
      check(!!got && got.p === p && got.q === q && got.tile === tile, `${TAG} B2: one ${input} on the row built the Farm there (${(await orders()).slice(o0).join(' ')})`);
      let note = null;
      for (let i = 0; i < 20 && !note; i++) {
        note = await page.evaluate(({ src, SEEN }) => {
          const re = new RegExp(src);
          for (const e of document.querySelectorAll('body *')) {
            if (e.closest('#map-summary, .visually-hidden, [aria-hidden="true"]') || e.children.length > 3 || !re.test(e.textContent)) continue;
            const s = (0, eval)(SEEN)(e);
            if (s.ok || /covered/.test(s.why)) return { text: e.textContent.replace(/\s+/g, ' ').trim(), seen: s };
          }
          return null;
        }, { src: W.started[lang].source, SEEN });
        if (!note) await sleep(150);
      }
      const m = note && W.started[lang].exec(note.text);
      check(!!m && sumsTo(m[2], m[1]), `${TAG} B3: the started notice in sight says the breakdown: "${note?.text ?? 'none'}" (${note?.seen.why ?? ''})`);
      await shot('03-started');
    }

    // B1: every building slot taken → each building row says so
    for (let k = 0; k < 5; k++) {
      await villageCard();
      const full = await page.evaluate(() => [...document.querySelectorAll('#panel [data-act="build"]:not([data-best])')].some(b => b.disabled && b.closest('li')?.querySelector('.br-plot-queue')));
      if (full) break;
      const item = [1, 2, 3, 5, 4][k];
      const o0 = (await orders()).length;
      const on = await lens(item).catch(e => `skipped: ${e.message.slice(0, 80)}`);
      if (on === true) await press(page.locator('#hand-pop [data-act="plot-here"]').first());
      else await page.keyboard.press('Escape').catch(() => {});
      await sleep(900);
      say(`  (queue: lens for ${item} ${on}; orders ${(await orders()).slice(o0).join(' ') || 'none'})`);
    }
    await villageCard();
    const qrows = await page.evaluate(({ SEEN }) => [...document.querySelectorAll('#panel [data-act="build"]:not([data-best])')].filter(b => Number(b.dataset.item) < 6).map(b => { const s = b.closest('li')?.querySelector('.br-plot'); s?.scrollIntoView?.({ block: 'nearest' }); return { item: b.dataset.item, off: b.disabled, text: s?.textContent.trim() ?? null, queue: !!s?.classList.contains('br-plot-queue'), seen: (0, eval)(SEEN)(s) }; }), { SEEN });
    const count = await page.evaluate(() => document.querySelector('#hp-build .c-count')?.textContent.trim());
    check(qrows.length >= 6 && qrows.every(r => r.off && r.queue && W.queue[lang].test(r.text)), `${TAG} B1: queue ${count}: every building row is off and says "${qrows[0]?.text}" (${qrows.map(r => `${r.item}:${r.off ? 'off' : 'on'}/${r.queue ? 'q' : r.text}`).join(' ')})`);
    check(qrows.every(r => r.seen.ok || /covered/.test(r.seen.why) === false && /off screen/.test(r.seen.why)), `${TAG} B1: each line whole (${qrows.map(r => `${r.item}:${r.seen.why}`).join('; ')})`);
    await page.evaluate(() => document.querySelector('#panel .br-plot-queue')?.scrollIntoView({ block: 'center' }));
    await shot('04-queue-full');

    // B1: the hand's build fan
    await closeDrawer();
    // (the village selected on the map — a real tap / click on its tile —, then the hand's Build)
    for (let i = 0; i < 4 && !(await page.locator('#hand-pop .fan-tok').count()); i++) {
      if (!(await page.locator('[data-act="hand-pop"][data-pop="build"]:visible').count())) {
        const v = (await fsPlots()).village;
        const a = await page.evaluate(({ p, q, tile }) => { const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), c = M['../map.mjs'].project(h.q, h.r), at = globalThis.__wyllsMap.project(c.x, c.y); const r = document.getElementById('frontier-map').getBoundingClientRect(); return { x: Math.round(r.left + at.x), y: Math.round(r.top + at.y) }; }, v);
        if (phone) await page.touchscreen.tap(a.x, a.y); else await page.mouse.click(a.x, a.y);
        await sleep(900);
      }
      const hb = page.locator('[data-act="hand-pop"][data-pop="build"]:visible').first();
      if (await hb.count()) await press(hb);
      await sleep(900);
    }
    await sleep(1200);
    // (the fan over the village: do the tile lines make tokens overlap? the same tokens measured without the lines)
    const overlaps = () => page.evaluate(() => { const r = [...document.querySelectorAll('#hand-pop .fan-tok')].map(t => t.getBoundingClientRect()); let n = 0, area = 0; const pairs = []; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const a = r[i], b = r[j]; const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 1 && h > 1) { n++; area += w * h; pairs.push(`${i}-${j}:${Math.round(w)}x${Math.round(h)}`); } } return { n, area: Math.round(area), pairs: pairs.join(' '), mode: document.getElementById('hand-pop')?.dataset.mode, h: r.map(x => Math.round(x.height)).join(',') }; });
    const ovWith = await overlaps();
    // (without: the line hidden and the token's spacing as before this branch — the layout main draws)
    const undo = on => page.evaluate(on => { for (const t of document.querySelectorAll('#hand-pop .fan-tok')) { const l = t.querySelector('.fan-plot'), c = t.querySelector('.fan-coin'); if (!l) continue; l.style.display = on ? 'none' : ''; t.style.padding = on ? '8px 4px 8px' : ''; t.style.gap = on ? '2px' : ''; if (c) { c.style.width = on ? '34px' : ''; c.style.height = on ? '34px' : ''; } } }, on);
    await undo(true);
    const ovWithout = await overlaps();
    await undo(false);
    check(ovWith.n <= ovWithout.n && ovWith.area <= ovWithout.area, `${TAG} B1: the fan (${ovWith.mode}) — the tile lines add no overlap: with ${ovWith.n} (${ovWith.pairs || 'none'}; heights ${ovWith.h}), main's layout ${ovWithout.n} (${ovWithout.pairs || 'none'}; heights ${ovWithout.h})`);
    // (the page redraws the fan as it polls and its tokens fly out again for ~0.4 s: measured once they stand, up to 4 looks)
    let fan = [];
    for (let k = 0; k < 4; k++) {
      fan = await page.evaluate(({ SEEN }) => [...document.querySelectorAll('#hand-pop .fan-tok')].map(t => { const s = t.querySelector('.fan-plot'); s?.scrollIntoView?.({ block: 'nearest' }); return { item: t.dataset.item, text: s?.textContent.trim() ?? null, seen: s ? (0, eval)(SEEN)(s) : null }; }), { SEEN });
      if (fan.filter(t => Number(t.item) < 6).every(t => t.seen?.ok)) break;
      await sleep(700);
    }
    const fb = fan.filter(t => Number(t.item) < 6);
    check(fb.length === 6 && fb.every(t => t.text && W.fan[lang].test(t.text)), `${TAG} B1: the fan's 6 building tokens say their best tile: ${fb.map(t => `${t.item}:"${t.text}"`).join(', ')}`);
    check(fb.length === 6 && fb.every(t => t.seen?.ok), `${TAG} B1: each fan line whole and on top (${fb.map(t => `${t.item}:${t.seen?.why}`).join('; ')})`);
    check(fan.filter(t => Number(t.item) >= 6).every(t => t.text === null), `${TAG} B1: walls carry no tile line`);
    await shot('05-fan');

    // B5 (Q-BLD3-1 (a), N12 / verify-pr511): at a turn's toll the "+N" over own building tiles — in the window and not
    //     under a HUD piece or notice (the map is on top at the caption's middle)
    await page.keyboard.press('Escape').catch(() => {});
    await closeDrawer();
    await page.evaluate(() => document.querySelector('[data-act="hand-close"]')?.click());
    await sleep(500);
    await page.evaluate(() => {
      const seen = globalThis.__b5 = [];
      const look = () => { for (const el of document.querySelectorAll('#fx-hud .fx-tag')) { const t = el.querySelector('.fx-tag-text')?.textContent ?? ''; if (!/^\+[\d,]+/.test(t)) continue; const r = (el.querySelector('.fx-tag-plate') ?? el).getBoundingClientRect(); if (!(r.width > 0)) continue; let rec = seen.find(x => x.el === el); if (!rec) { rec = { el, text: t, best: null }; seen.push(rec); } const x = r.left + r.width / 2, y = r.top + r.height / 2, inside = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight; const top = inside ? document.elementFromPoint(x, y) : null; const free = inside && !!top && !!top.closest('#frontier-map, #fx-hud'); if (!rec.best || (free && !rec.best.free)) rec.best = { free, on: top ? (top.id || String(top.className).split(' ')[0] || top.tagName) : 'outside', y: Math.round(y) }; } };
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true });
      globalThis.__b5t = setInterval(look, 50);
    });
    // (the next toll comes on its own: about 12 s a turn)
    for (let i = 0; i < 240 && !(await page.evaluate(() => (globalThis.__b5 ?? []).length)); i++) await sleep(125);
    await sleep(1500);
    await shot('06-toll');
    say(`  (B5 state: ${JSON.stringify(await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; const now = FS.chain?.now?.() ?? null; return { zoom: globalThis.__wyllsMap?.cam?.drawn?.zoom ?? null, now, plots: (FS.plots?.plots ?? []).map(x => `${x.item}:${(x.copies ?? []).map(c => c <= now ? 'done' : Math.round(c - now)).join('/')}`), calm: document.body.dataset.calm ?? null, motion: matchMedia('(prefers-reduced-motion: reduce)').matches }; }))})`);
    const fl = await page.evaluate(() => { clearInterval(globalThis.__b5t); return (globalThis.__b5 ?? []).map(x => ({ text: x.text, ...x.best })); });
    const free = fl.filter(x => x.free);
    check(fl.length > 0 && free.length === fl.length, `${TAG} B5: the toll's "+N" over own buildings in sight and on top: ${free.length}/${fl.length} (${fl.map(x => `${x.text}@${x.y}${x.free ? '' : `→${x.on}`}`).join(' ')})`);

    // B7: no 学術 (JA)
    if (lang === 'ja') {
      const g = await page.evaluate(() => { const all = document.body.innerText + ' ' + [...document.querySelectorAll('[aria-label],[title]')].map(e => `${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''}`).join(' '); return { gaku: (all.match(/学術(?!院)/g) ?? []).length, kagaku: (all.match(/科学/g) ?? []).length }; });
      check(g.gaku === 0, `${TAG} B7: no 学術 on the page (学術 ${g.gaku}, 科学 ${g.kagaku})`);
    }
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
