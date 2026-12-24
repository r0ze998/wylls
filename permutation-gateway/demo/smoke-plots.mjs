#!/usr/bin/env node
// Buildings on tiles (bld-impl-1; owner r0ze 2026-12-05 12:37, Q-BLD-2..14 recommended): a building is placed on a tile
// the player picks, in the walletless demo. Headless Chromium (muted) on the REAL Pages host name (dist/ routed in the
// browser as smoke-card-focus.mjs: no socket, every other request refused and counted). Joining is a click (not judged).
//
//   node smoke-plots.mjs [--dir dist] [--view 1440x900,390x844,667x375,740x360] [--lang en,ja] [--shots DIR] [--nation 0]
//
//   P1  TAP: the build card's Farm → the map's lens (canvas data-pick="build", as many lit tiles as the world offers);
//       a tap/click on a lit tile that is NOT the best one → the Farm stands on THAT tile (the world's plots) and the
//       Build order landed
//   P2  KEYBOARD: focus on the Lumber camp's Build button, Enter → the lens, the focus on the map, the live line names
//       "Tile 1 of N" ("マス 1/N") and "Best tile"; an arrow steps to another lit tile (the live line follows); Enter →
//       the Lumber camp stands on the tile the cursor was on
//   P3  ESC: Quarry → the lens; Escape → no order, the lens is gone, the focus is back on the Quarry's Build button
//   P4  the words: never "season", never "AI" in the live line; no page error, no request off the host
//   (slice 2, bld-impl-2; owner Q-BLD-6/8/9)
//   P5  ADJACENCY: once a Mine stands, the Mint's lens offers a tile beside it at +1 gold (Gold +7), and its row says so
//   P6  FLOATER: at a turn's toll a "Food +N" caption stands over an own building tile (the effects' aria-hidden layer, no
//       live region), about 1.2 s, then is gone; the number is what that tile brought this turn (fix-lp67, Q-LP67-2 unit)
//   P7  REDUCED MOTION (once, --reduced view): with prefers-reduced-motion no "+N" caption ever stands
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '1440x900,390x844,667x375,740x360' }, shots: { type: 'string' }, nation: { type: 'string', default: '0' },
  reduced: { type: 'string', default: '1440x900' },
} });
const say = (...a) => console.log(...a);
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
const browser = await chromium.launch(muted({ headless: true }));

const runs = [...opt.view.split(',').flatMap(view => opt.lang.split(',').map(lang => ({ view, lang, reduced: false }))), ...(opt.reduced ? [{ view: opt.reduced, lang: 'en', reduced: true }] : [])];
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
  const world = fn => page.evaluate(async src => { const live = await globalThis.__wyllsDemo.world(); return (0, eval)(src)(live); }, fn.toString());
  const plotsW = () => world(live => live.plots());
  const orders = () => world(live => live.orders.map(x => `${x.name}${x.ok ? '' : `!${x.code}`}`));
  const fsPlots = () => page.evaluate(() => globalThis.__wyllsDemo.modules['fstate.mjs'].FS.plots);
  const pickKind = () => page.evaluate(() => document.getElementById('frontier-map')?.dataset.pick ?? null);
  const live = () => page.evaluate(() => document.getElementById('map-summary')?.textContent ?? '');
  // a tile's place on the page (client px): the board's own projection
  const tileAt = t => page.evaluate(({ p, q, tile }) => {
    const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, tile), c = M['../map.mjs'].project(h.q, h.r), at = globalThis.__wyllsMap.project(c.x, c.y);
    const r = document.getElementById('frontier-map').getBoundingClientRect();
    return { x: Math.round(r.left + at.x), y: Math.round(r.top + at.y) };
  }, t);
  const openBuildCard = async () => {
    // (the village selected and its build card open: the hand's 建てる; a click — what is judged is the placing)
    for (let i = 0; i < 8; i++) {
      if (await page.locator('[data-act="build"][data-item="0"]').count()) return true;
      await page.evaluate(() => { const b = document.querySelector('[data-act="hand-pop"][data-pop="build"]'); if (b) b.click(); else globalThis.__wyllsHud?.selectVillage?.(0, 'build'); });
      if (!(await page.locator('[data-act="hand-pop"][data-pop="build"]').count())) { await page.keyboard.press('h').catch(() => {}); await sleep(400); const c = await page.evaluate(() => { const r = document.getElementById('frontier-map').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); await page.mouse.click(c.x, c.y); }
      await sleep(700);
    }
    return (await page.locator('[data-act="build"][data-item="0"]').count()) > 0;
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
    for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) {
      await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600);
    }
    // (P6/P7) every "+N" caption the effects layer shows: its text, whether it stands in an aria-hidden layer, when it came and went
    await page.evaluate(() => {
      const seen = globalThis.__plotFloats = [];
      const look = () => { for (const el of document.querySelectorAll('#fx-hud .fx-tag')) { const t = el.querySelector('.fx-tag-text')?.textContent ?? ''; if (!/^\S[^+]* \+[\d,]+(?: · \S[^+]* \+[\d,]+)*$/.test(t) || /マス測量|surveyed/.test(t)) continue; let rec = seen.find(x => x.el === el); if (!rec) { rec = { el, text: t, hidden: !!el.closest('[aria-hidden="true"]'), live: !!el.closest('[aria-live],[role="status"],[role="alert"]'), from: performance.now(), to: null, shown: false }; seen.push(rec); } const on = !el.hidden && Number(getComputedStyle(el).opacity) > 0.05 && el.isConnected; if (on) { rec.shown = true; rec.to = performance.now(); } } };
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true });
      setInterval(look, 50);
    });
    if (reduced) {
      // P7: the world builds a Farm on its best tile (a quick button's route), the turns pass: no caption
      await world(live => live.order('Build', { item: 0 }, null));
      await sleep(30_000);
      const fl = await page.evaluate(() => (globalThis.__plotFloats ?? []).filter(x => x.shown).map(x => x.text));
      const built = (await plotsW()).plots.some(x => x.copies.some(d => d <= Date.now()) || x.copies.length);
      check(built && fl.length === 0, `${TAG} P7: reduced motion — a Farm stands, two tolls passed, no "+N" caption (${fl.join(' ') || 'none'})`);
      check(!problems.length, `${TAG} P7: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
      await ctx.close();
      continue;
    }
    const P0 = await fsPlots();
    check(!!P0 && P0.v === 1 && (P0.options?.[0]?.length ?? 0) > 1, `${TAG}: the page holds the world's plot record (Farm tiles: ${P0?.options?.[0]?.length ?? 0})`);
    await shot('01-joined');

    // P3: Escape
    check(await openBuildCard(), `${TAG}: the build card is open (Escape first, while the queue is empty)`);
    const qBtn = page.locator('[data-act="build"][data-item="2"]').first();
    await qBtn.focus();
    const o2 = (await orders()).length;
    await page.keyboard.press('Enter');
    for (let i = 0; i < 20 && (await pickKind()) !== 'build'; i++) await sleep(150);
    const lensOpen = (await pickKind()) === 'build';
    await page.keyboard.press('Escape');
    await sleep(700);
    const back = await page.evaluate(() => { const a = document.activeElement; return { act: a?.dataset?.act ?? null, item: a?.dataset?.item ?? null }; });
    check(lensOpen && (await pickKind()) === null && (await orders()).length === o2, `${TAG} P3: Quarry lens open ${lensOpen}, Escape → closed, no order (${(await orders()).slice(o2).join(' ') || 'none'})`);
    check(back.act === 'build' && back.item === '2', `${TAG} P3: the focus is back on the Quarry's Build button (${back.act}/${back.item})`);
    await sleep(600);

    // P1: tap
    check(await openBuildCard(), `${TAG}: the build card is open`);
    await page.locator('[data-act="build"][data-item="0"]').first().evaluate(e => e.click());
    for (let i = 0; i < 20 && (await pickKind()) !== 'build'; i++) await sleep(150);
    check((await pickKind()) === 'build', `${TAG} P1: Farm → the map's lens (data-pick="build")`);
    await sleep(900);   // the camera eases to the lit set
    await shot('02-lens-farm');
    const farmOpts = (await fsPlots()).options[0];
    // (a toast of the turn may lie over the tiles for a moment — as for a person, it is put away first: its own ×)
    await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click())); await sleep(500);
    // the first lit tile that is NOT the best one and that the player can see (on the canvas, not under the HUD)
    let want = farmOpts[1], at = await tileAt(want);
    for (const o of farmOpts.slice(1)) { const a = await tileAt(o); if ((await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id ?? null, a)) === 'frontier-map') { want = o; at = a; break; } }
    // (a toast of the turn may lie over the tile for a moment — as for a person, it is put away first: its own ×)
    const hitOf = () => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id ?? null, at);
    for (let i = 0; i < 6 && (await hitOf()) !== 'frontier-map'; i++) { await page.evaluate(() => document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click())); await sleep(500); }
    const hit = await hitOf();
    check(hit === 'frontier-map', `${TAG} P1: the tile to tap is clear of the HUD (point hits ${hit})`);
    // the card that stands with the lens lists the lit tiles, best first
    const rows = await page.evaluate(() => [...document.querySelectorAll('#hand-pop [data-act="plot-here"]')].map(b => b.dataset.plot));
    check(rows.length === farmOpts.length && rows[0] === `${farmOpts[0].p},${farmOpts[0].q},${farmOpts[0].tile}`, `${TAG} P1: the card lists the ${rows.length} lit tiles, best first`);
    const o0 = (await orders()).length;
    if (phone) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    for (let i = 0; i < 40 && (await orders()).length <= o0; i++) await sleep(150);
    await sleep(800);
    let W = await plotsW();
    const farm = W.plots.find(x => x.item === 0);
    check(!!farm && farm.p === want.p && farm.q === want.q && farm.tile === want.tile, `${TAG} P1: tapped tile ${want.p},${want.q},${want.tile} (not the best ${farmOpts[0].tile}) → Farm on ${farm ? `${farm.p},${farm.q},${farm.tile}` : 'nothing'}; orders: ${(await orders()).slice(o0).join(' ')}`);
    check((await orders()).slice(o0).some(x => x === 'Build'), `${TAG} P1: the Build order landed`);
    await shot('03-farm-placed');

    // P2: keyboard
    await sleep(1500);
    check(await openBuildCard(), `${TAG}: the build card is open again`);
    const lumberBtn = page.locator('[data-act="build"][data-item="1"]').first();
    await lumberBtn.focus();
    await page.keyboard.press('Enter');
    for (let i = 0; i < 20 && (await pickKind()) !== 'build'; i++) await sleep(150);
    const onMap = await page.evaluate(() => document.activeElement?.id === 'frontier-map');
    const l1 = await live();
    check((await pickKind()) === 'build' && onMap, `${TAG} P2: Enter on Lumber camp → the lens, the focus on the map (${onMap})`);
    check(lang === 'en' ? /^Tile 1 of \d+:.*Best tile/.test(l1) : /^マス 1\/\d+：.*いちばん良いマス/.test(l1), `${TAG} P2: live line "${l1}"`);
    await page.keyboard.press('ArrowRight');
    await sleep(250);
    let l2 = await live();
    if (l2 === l1) { await page.keyboard.press('ArrowLeft'); await sleep(250); l2 = await live(); }
    if (l2 === l1) { await page.keyboard.press('ArrowDown'); await sleep(250); l2 = await live(); }
    const cursor = await page.evaluate(() => { const P = globalThis.__wyllsMap.pick, c = P?.cursor; const t = c ? P.model.byHex.get(`${c.q},${c.r}`) : null; return t ? { p: t.p, q: t.q, tile: t.tile } : null; });
    check(l2 !== l1 && /(Tile \d+ of|マス \d+\/)/.test(l2), `${TAG} P2: an arrow steps to another lit tile: "${l2}"`);
    const o1 = (await orders()).length;
    await page.keyboard.press('Enter');
    for (let i = 0; i < 40 && (await orders()).length <= o1; i++) await sleep(150);
    await sleep(800);
    W = await plotsW();
    const lumber = W.plots.find(x => x.item === 1);
    check(!!lumber && !!cursor && lumber.p === cursor.p && lumber.q === cursor.q && lumber.tile === cursor.tile, `${TAG} P2: Enter → Lumber camp on ${lumber ? `${lumber.p},${lumber.q},${lumber.tile}` : 'nothing'} (cursor ${cursor ? `${cursor.p},${cursor.q},${cursor.tile}` : '-'}); orders: ${(await orders()).slice(o1).join(' ')}`);
    await shot('04-lumber-placed');

    // P2b: a row of the lens's card (the phone's easier target) — the Mine on the LAST listed tile
    await sleep(1500);
    if (await openBuildCard()) {
      const mineBtn = page.locator('[data-act="build"][data-item="3"]').first();
      if (await mineBtn.count()) {
        await mineBtn.evaluate(e => { e.removeAttribute('disabled'); e.removeAttribute('aria-disabled'); e.click(); });
        for (let i = 0; i < 20 && (await pickKind()) !== 'build'; i++) await sleep(150);
        await sleep(400);
        const rowsM = page.locator('#hand-pop [data-act="plot-here"]');
        const n = await rowsM.count(), last = n ? await rowsM.nth(n - 1).getAttribute('data-plot') : null;
        await shot('04b-mine-list');
        const o3 = (await orders()).length;
        if (n) { if (phone) await rowsM.nth(n - 1).tap(); else await rowsM.nth(n - 1).click(); }
        for (let i = 0; i < 40 && (await orders()).length <= o3; i++) await sleep(150);
        await sleep(600);
        const mine = (await plotsW()).plots.find(x => x.item === 3);
        const os = (await orders()).slice(o3);
        // (the queue may be full by now: the tile is still chosen, the Build refused QueueFull — the choice is what is judged)
        check(n > 0 && (os.includes('PlotChoose')) && (mine ? `${mine.p},${mine.q},${mine.tile}` === last : os.some(x => /^Build!/.test(x))), `${TAG} P2b: a row of the card → ${last}: ${os.join(' ')}${mine ? ` (Mine on ${mine.p},${mine.q},${mine.tile})` : ''}`);
      }
    }

    // P6: the turn floater over an own building tile (the Farm of P1 is done by now: its first copy is the opening's minute)
    await page.evaluate(() => { document.querySelectorAll('[data-act="plot-cancel"]').forEach(b => b.click()); });
    await page.keyboard.press('Escape').catch(() => {});
    for (let i = 0; i < 160 && !(await page.evaluate(() => (globalThis.__plotFloats ?? []).some(x => x.shown))); i++) await sleep(125);
    await sleep(250);
    await shot('06-floater');
    await sleep(2_500);
    const fl = await page.evaluate(() => (globalThis.__plotFloats ?? []).filter(x => x.shown).map(x => ({ text: x.text, hidden: x.hidden, live: x.live, secs: x.to !== null ? (x.to - x.from) / 1000 : null, gone: !x.el.isConnected || x.el.hidden || Number(getComputedStyle(x.el).opacity) < 0.05 })));
    const zoom = await page.evaluate(() => globalThis.__wyllsMap?.cam?.drawn?.zoom ?? globalThis.__wyllsMap?.zoom ?? null);
    // (each own plot's yield as the page's record says: done copies × (rate + tile bonus + adjacency 0–2))
    const yields = await page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS, now = FS.chain?.now?.() ?? Infinity, PER = [12, 10, 8, 6, 6, 3];
      return (FS.plots?.plots ?? []).flatMap(x => { const n = x.copies.filter(d => d <= now).length; return n ? [0, 1, 2].map(a => `+${n * (PER[x.item] + (x.bonus || 0) + a)}`) : []; }); });
    check(fl.length > 0 && fl.every(x => x.hidden && !x.live), `${TAG} P6: "+N" over own building tiles at the toll, on the aria-hidden layer, no live region: ${fl.map(x => `${x.text}${x.hidden ? '' : '(NOT hidden)'}`).join(' ') || 'none'} (zoom ${zoom})`);
    check(fl.length > 0 && fl.every(x => x.secs === null || x.secs <= 2.0) && fl.every(x => x.gone), `${TAG} P6: each stands about 1.2 s and is gone (${fl.map(x => x.secs?.toFixed(2)).join(' ')})`);
    // (fix-lp67, owner Q-LP67-2 unit: each number is what the building brought this turn — at most a turn of its hourly yield,
    //  rounded up — with its resource named; fix-lp67-check.mjs compares it with the store's own change)
    const most = Math.max(0, ...yields.map(y => Math.ceil(Number(y.slice(1)) / 6)));
    check(fl.length > 0 && fl.every(x => x.text.split(' · ').every(part => { const n = Number(/\+([\d,]+)$/.exec(part)?.[1]?.replace(/,/g, '')); return n > 0 && (/·/.test(x.text) || n <= most); })), `${TAG} P6: the numbers are a turn's gain, not the hourly yields (${fl.map(x => x.text).join(' | ')}; hourly ${yields.join(' ')})`);

    // P5: adjacency — the Mine stood in P2b (or stands now): the Mint's tiles beside it read +1 gold (Gold +7)
    if (!(await plotsW()).plots.some(x => x.item === 3)) await world(live => live.order('Build', { item: 3 }, null));
    for (let i = 0; i < 40 && !(await fsPlots())?.plots?.some(x => x.item === 3); i++) await sleep(250);
    const mintOpts = (await fsPlots())?.options?.[4] ?? [];
    const adj = mintOpts.find(o => o.parts?.adjacency === 1);
    if (await openBuildCard()) {
      await page.locator('[data-act="build"][data-item="4"]').first().evaluate(e => { e.removeAttribute('disabled'); e.removeAttribute('aria-disabled'); e.click(); });
      for (let i = 0; i < 20 && (await pickKind()) !== 'build'; i++) await sleep(150);
      await sleep(400);
      const row = adj ? await page.evaluate(k => document.querySelector(`#hand-pop [data-act="plot-here"][data-plot="${k}"]`)?.getAttribute('aria-label') ?? '', `${adj.p},${adj.q},${adj.tile}`) : '';
      await shot('07-mint-adjacent');
      check(!!adj && adj.bonus === 1 && (lang === 'en' ? /Gold \+(?:7\/h|1\.2\/turn)/.test(row) : /金 \+(?:7\/時|1\.2\/ターン)/.test(row)), `${TAG} P5: a Mint tile beside the Mine reads +1 gold: "${row}"`);
      await page.keyboard.press('Escape'); await sleep(500);
    } else check(false, `${TAG} P5: the build card did not open`);

    // P4: words
    const words = `${l1} ${l2} ${await live()}`;
    check(!/season|\bAI\b|シーズン/i.test(words), `${TAG} P4: no "season"/"AI" in the live line`);
    check(!problems.length, `${TAG} P4: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
    await shot('05-end');
  } catch (e) { check(false, `${TAG}: ${e?.message ?? e}`); }
  await ctx.close();
}
await browser.close();
check(!offsite.length, `no request off the host (${offsite.length})`);
say(`\n${fails.length ? `FAIL ${fails.length}` : 'PASS'}`);
process.exit(fails.length ? 1 : 0);
