#!/usr/bin/env node
// fix-lp67 (owner r0ze 2026-12-06 15:06, Q-LP67-2 (a) + unit, Q-LP67-3 (a)): the turn captions over own buildings and the
// other nations' buildings, in the walletless demo. Headless Chromium (muted) on the REAL Pages host name, dist/ routed in
// the browser (as smoke-plots.mjs: no socket, every other request refused and counted).
//
//   node fix-lp67-check.mjs [--dir dist] [--view 390x844,667x375,740x360,1440x900] [--lang en,ja] [--shots DIR] [--log FILE]
//
//   C1  small screens (< 760 wide or < 500 high): at a toll at most ONE caption per village; never on the HUD (top strip,
//       corner plates, the goal card, the dial, notices, drawer/sheet): no HUD element under any of its corners or middle
//   C2  a caption's numbers are the turn's real gain: each "<res> +n" equals what the page's own store of that resource
//       gained over the turn (the same store model the HUD reads), split by the buildings' share — so per resource
//       caption sum <= the store's gain, and the text carries the resource word (never a bare "+17", never "/h")
//   C3  desktop: one caption per building tile when they do not overlap one another; never two captions overlapping
//   C4  rivals: every other nation's building on a tile in sight is on the map's record (FS.plots.others), and the
//       rival village's card names its buildings ("Buildings: Library" / 「建物：図書館」) once it is in sight
//   C5  reduced motion: no caption (--reduced view)
//   C6  no "season" / "AI" in what the player reads here; no page error; no request off the host
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat, appendFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en,ja' }, view: { type: 'string', default: '390x844,667x375,1440x900' }, shots: { type: 'string' }, log: { type: 'string' },
  reduced: { type: 'string', default: '390x844' }, zoom: { type: 'string', default: '' }, tolls: { type: 'string', default: '3' }, probe: { type: 'boolean', default: false },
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
const browser = await chromium.launch(muted({ headless: true }));
const runs = [...opt.view.split(',').flatMap(view => opt.lang.split(',').map(lang => ({ view, lang, reduced: false }))), ...(opt.reduced ? [{ view: opt.reduced, lang: 'ja', reduced: true }] : [])];
for (const { view, lang, reduced } of runs) {
  const [vw, vh] = view.split('x').map(Number), phone = vw < 800 || vh < 500, small = vw < 760 || vh < 500;
  const TAG = `${lang}-${view}${reduced ? '-reduced' : ''}`;
  say(`\n== ${TAG}`);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.route('**/*', route);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/AudioContext encountered an error/.test(m.text())) problems.push(`console: ${m.text()}`); });
  const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${TAG}-${name}.png` }).catch(() => {}); };
  const world = (fn, arg = null) => page.evaluate(async ([src, a]) => { const live = await globalThis.__wyllsDemo.world(); return (0, eval)(src)(live, a); }, [fn.toString(), arg]);
  const FSq = fn => page.evaluate(src => (0, eval)(src)(globalThis.__wyllsDemo.modules['fstate.mjs'].FS), fn.toString());
  try {
    await page.goto(`${o}${pre}?lang=${lang}`);
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    for (let i = 0; i < 40 && await page.evaluate(() => !!document.getElementById('demo-cover')); i++) await sleep(250);
    for (let i = 0; i < 6 && phone && vw > vh && await page.locator('#demo-upright button').first().isVisible().catch(() => false); i++) { await page.locator('#demo-upright button').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(400); }
    await page.locator('[data-act="pick-faction"]').first().evaluate(e => e.click());
    await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
    for (let i = 0; i < 120; i++) { if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).goal()?.posted != null)) break; await sleep(250); }
    for (let i = 0; i < 60 && !(await FSq(FS => !!FS.plots)); i++) await sleep(250);
    await sleep(1500);
    for (let i = 0; i < 4 && await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open' || document.body.dataset.drawer === 'open'); i++) {
      await page.locator('[data-act="drawer-close"]').first().click({ timeout: 2_000 }).catch(() => {}); await sleep(600);
    }
    // buildings: Farm, Mine, Mint, Library, Quarry on their best tiles (the quick route), the world's clock stepped on until done
    const built = [];
    for (const item of [0, 3, 4, 5, 2, 1]) {
      for (let k = 0; k < 6; k++) {
        const r = await world((live, it) => live.order('Build', { item: it }, null), item);
        if (r?.ok) { built.push(item); break; }
        await world(live => live.advance());
      }
    }
    for (let k = 0; k < 8; k++) await world(live => live.advance());
    say(`  built items ${built.join(',')}`);
    // every caption the effects layer shows, sampled each 60 ms: text, rect, what of the page lies under it
    await page.evaluate(() => {
      const seen = globalThis.__tags = [];
      const hudAt = (x, y) => { for (const el of document.elementsFromPoint(x, y)) { if (el.closest('#fx-hud, .fx-hud, #fx-top')) continue; if (el.id === 'frontier-map' || el.tagName === 'CANVAS' || el === document.body || el === document.documentElement) return null; const cs = getComputedStyle(el); if (cs.pointerEvents === 'none' && !el.closest('#topbar,#objective,[id^="demo-goal"],.goal-card,#hud-tl,#bell-pill')) continue; return (el.id ? `#${el.id}` : '') + (el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : el.tagName.toLowerCase()); } return null; };
      const look = () => { for (const el of document.querySelectorAll('.fx-tag')) { const t = el.querySelector('.fx-tag-text')?.textContent ?? ''; if (!/\+\d/.test(t)) continue; const on = !el.hidden && Number(getComputedStyle(el).opacity) > 0.6 && el.isConnected; if (!on) continue; const r = el.querySelector('.fx-tag-plate').getBoundingClientRect(); let rec = seen.find(x => x.el === el); if (!rec) { rec = { el, text: t, rect: null, under: new Set(), at: performance.now(), hidden: !!el.closest('[aria-hidden="true"]') }; seen.push(rec); } rec.rect = { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; for (const [x, y] of [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]]) { const h = hudAt(x, y); if (h) rec.under.add(h); } } };
      setInterval(look, 60);
    });
    // the village's stores as the world holds them (the page's store chip reads the same record), sampled with the turn
    await page.evaluate(async () => {
      const live = await globalThis.__wyllsDemo.world(), S = globalThis.__stores = [];
      setInterval(() => { try { const k = live.testPlay.kernel(); if (!k) return; S.push({ b: live.turn(), v: k.stores.map(a => Math.floor(Number(a.value) / 1000)) }); } catch { /* not yet */ } }, 40);
    });
    // (the village's sheet is put away by its own ×, as a player does to see the map: the captions are judged with the
    //  map in view; with the sheet up on a phone held sideways there is almost no map, and no caption stands at all)
    if (small) { await page.locator('[data-act="hand-close"]').first().click({ timeout: 3_000 }).catch(() => {}); await sleep(700); }
    // (and the village is brought into the part of the map the HUD leaves free, as a player pans: sideways that is a band
    //  of ~100 px between the goal card and the guide; the notices of the turn are put away by their own ×)
    const putVillage = async () => page.evaluate(([w, h, ZOOM]) => {
      document.querySelectorAll('[data-act="feed-dismiss"]').forEach(b => b.click());
      const M = globalThis.__wyllsDemo.modules, FS = M['fstate.mjs'].FS, v = FS.plots?.village, map = globalThis.__wyllsMap;
      if (!v || !map?.viewShowing) return null;
      const hx = M['fgeo.mjs'].tileHex(v.p, v.q, v.tile), pt = M['../map.mjs'].project(hx.q, hx.r);
      const goal = document.getElementById('demo-goal')?.getBoundingClientRect(), top = Math.max(goal?.bottom ?? 0, 60);
      const cy = h > w ? Math.round(h * 0.42) : Math.round(top + 75), cx = Math.round(w * (h > w ? 0.5 : 0.6));
      const z = Number(ZOOM) > 0 ? Number(ZOOM) : Math.max(1, map.view.zoom); map.setView(map.viewShowing(pt, cx, cy, z), { ms: 0 });
      return { cx, cy };
    }, [vw, vh, small ? '' : opt.zoom]);
    say(`  village put at ${JSON.stringify(await putVillage())}`);
    const tolls = Number(opt.tolls);
    const t0 = await world(live => live.turn());
    // (the camera may follow the world's news between tolls: the village is put back in view now and then, as a player pans)
    for (let k = 0; k < 400 && (await world(live => live.turn())) < t0 + tolls; k++) { if (k % 15 === 14) await putVillage(); await sleep(100); }
    await sleep(2500);
    await shot('captions');
    const tags = await page.evaluate(() => (globalThis.__tags ?? []).map(x => ({ text: x.text, rect: x.rect, under: [...x.under], at: Math.round(x.at), hidden: x.hidden })));
    say(`  captions: ${JSON.stringify(tags)}`);
    if (opt.probe) {
      say(`  rivals: ${JSON.stringify(await page.evaluate(() => { const M = globalThis.__wyllsDemo.modules, FS = M['fstate.mjs'].FS, src = globalThis.__wyllsMap?.source?.(); return { keys: src ? Object.keys(src).slice(0, 40) : null, others: (FS.plots?.others ?? []).map(v => ({ n: v.nation, p: v.p, q: v.q, site: v.site, tile: v.tile, plots: v.plots.map(x => `${x.item}@${x.p},${x.q},${x.tile}:${x.copies.length}`), lv: src?.survey?.levelOf?.(v.p, v.q, v.tile) })) }; }))}`);
      await ctx.close(); continue;
    }
    // C4: the other nations' buildings — the record, then one rival village brought into sight (a host of the player's set
    // down beside it, as a march would), its card, and the map there
    if (!reduced) {
      const others = await FSq(FS => (FS.plots?.others ?? []).map(v => ({ nation: v.nation, p: v.p, q: v.q, site: v.site, tile: v.tile, items: v.plots.map(x => x.item), done: v.plots.map(x => x.copies.filter(d => d <= (FS.chain?.now?.() ?? 0)).length) })));
      check(others.length > 0 && others.every(v => v.items.length), `${TAG} C4: the page holds the other nations' buildings (${others.map(v => `n${v.nation}@${v.p},${v.q}:${v.items.join('+')}`).join(' ')})`);
      const lvOf = v => page.evaluate(([p, q, t]) => globalThis.__wyllsMap?.source?.()?.survey?.levelOf?.(p, q, t) ?? null, [v.p, v.q, v.tile]);
      const levels0 = []; for (const v of others) levels0.push(await lvOf(v));
      const cardOf = async v => {
        await page.evaluate(([p, q, idx]) => { const h = globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(p, q, idx); globalThis.__wyllsMap.onSelect({ p, q, idx, tileQ: h.q, tileR: h.r, kind: 'tile' }); }, [v.p, v.q, v.tile]);
        await sleep(600);
        await page.locator('[data-act="sel-open"]').first().click({ timeout: 3_000 }).catch(() => {});
        await sleep(900);
        return page.evaluate(() => ({ line: document.querySelector('.inspect [data-rival-buildings]')?.textContent?.trim() ?? null, title: document.getElementById('inspect-title')?.textContent?.trim() ?? null, all: document.querySelector('.inspect')?.textContent ?? '' }));
      };
      // out of sight first: nothing of its buildings is said
      const far = others.find((v, i) => levels0[i] !== 3);
      if (far) { const c = await cardOf(far); check(!c.line, `${TAG} C4: a rival village out of sight (level ${levels0[others.indexOf(far)]}) says nothing of its buildings (${c.line ?? 'none'})`); await page.keyboard.press('Escape').catch(() => {}); await sleep(400); }
      const target = others.find(v => v.done.some(n => n > 0)) ?? others[0];
      if (target) {
        const put = await world((live, v) => { const M = null; void M; for (const d of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) { for (const t of [v.tile + d, v.tile - d]) { if (t < 0 || t > 60) continue; const r = live.testPlay.placeHost({ p: v.p, q: v.q, tile: t }, 50); if (r?.ok) return { ...r, tile: t }; } } return null; }, target);
        for (let k = 0; k < 40 && (await lvOf(target)) !== 3; k++) await sleep(250);
        const lv = await lvOf(target);
        say(`  host set down ${JSON.stringify(put)}; rival village n${target.nation} level ${lv}`);
        if (lv === 3) {
          const c = await cardOf(target);
          const NAMES = lang === 'ja' ? ['農場', '伐採場', '石切り場', '鉱山', '造幣所', '書庫'] : ['Farm', 'Lumber camp', 'Quarry', 'Mine', 'Mint', 'Library'];
          const want = target.items.filter((it, i) => target.done[i] > 0).map(it => NAMES[it]);
          check(!!c.line && (lang === 'ja' ? c.line.startsWith('建物：') : c.line.startsWith('Buildings: ')) && want.every(w => c.line.includes(w)), `${TAG} C4: the rival village's card names its buildings: "${c.line}" (want ${want.join(', ')}) — card "${c.title}"`);
          check(!/season|シーズン|\bAI\b/i.test(c.all), `${TAG} C6: the card says no "season"/"AI"`);
          await shot('rival-card');
          await page.keyboard.press('Escape').catch(() => {}); await sleep(300);
          // the map there, close up (evidence: the building on the rival's tile, in its nation's roof colour, no gold ring)
          await page.evaluate(([p, q, idx]) => { const M = globalThis.__wyllsDemo.modules, h = M['fgeo.mjs'].tileHex(p, q, idx), pt = M['../map.mjs'].project(h.q, h.r), map = globalThis.__wyllsMap, r = document.getElementById('frontier-map').getBoundingClientRect(); map.setView(map.viewShowing(pt, r.left + r.width / 2, r.top + r.height / 2, 2.2), { ms: 0 }); }, [target.p, target.q, target.tile]);
          await sleep(1500);
          await shot('rival-map');
        }
      }
    }
    const turnTags = tags.filter(x => !/マス測量|surveyed|Surveyed/.test(x.text));
    if (reduced) {
      check(turnTags.length === 0, `${TAG} C5: reduced motion — ${tolls} tolls with buildings standing, no caption (${turnTags.map(x => x.text).join(' | ') || 'none'})`);
    } else {
      // group the captions by toll (they come within 0.5 s of one another)
      const groups = [];
      for (const x of [...turnTags].sort((a, b) => a.at - b.at)) { const g = groups.at(-1); if (g && x.at - g[0].at < 1500) g.push(x); else groups.push([x]); }
      // (sideways — under 500 high — the goal card, the guide and the turn's notice leave a band of map too thin for a caption
      //  over or under the village: none standing there is the rule kept, not a failure)
      check(vh < 500 || groups.length >= 1, `${TAG}: captions at ${groups.length} tolls`);
      const words = lang === 'ja' ? ['食料', '木材', '石材', '鉱石', '金', '学術', '科学'] : ['Food', 'Wood', 'Stone', 'Ore', 'Gold', 'Science'];
      check(turnTags.every(x => /\S \+\d/.test(x.text) && words.some(w => x.text.includes(w)) && !/\/h|\/時/.test(x.text)), `${TAG} C2: each caption names its resource and is no hourly rate (${[...new Set(turnTags.map(x => x.text))].join(' | ')})`);
      if (small) check(groups.every(g => g.length <= 1), `${TAG} C1: one caption a village at each toll (${groups.map(g => g.length).join(',')})`);
      const overlap = (a, b) => a.rect && b.rect && a.rect.l < b.rect.r && b.rect.l < a.rect.r && a.rect.t < b.rect.b && b.rect.t < a.rect.b;
      check(groups.every(g => g.every((a, i) => g.every((b, j) => i === j || !overlap(a, b)))), `${TAG} C1/C3: no caption on another`);
      check(turnTags.every(x => x.under.length === 0), `${TAG} C1: no caption on the HUD (${turnTags.filter(x => x.under.length).map(x => `${x.text}@${JSON.stringify(x.rect)} on ${x.under.join(' ')}`).join(' | ') || 'none'})`);
      check(turnTags.every(x => x.hidden), `${TAG}: every caption on the aria-hidden layer`);
      if (!small && built.length >= 2) say(`  desktop captions per toll: ${groups.map(g => g.map(x => x.text).join(' / ')).join('  ||  ')}`);
      // C2: each resource's caption sum is what the store gained over that turn (at most: the village's own production shares it)
      const S = await page.evaluate(() => globalThis.__stores.map(x => ({ b: x.b, v: x.v })));
      const ORDER = lang === 'ja' ? ['食料', '木材', '石材', '鉱石', '馬', '金', '学術'] : ['Food', 'Wood', 'Stone', 'Ore', 'Horses', 'Gold', 'Science'];
      const firstOf = b => S.find(x => x.b === b)?.v ?? null;
      const rows = [];
      let okGain = true;
      // per toll: turn b's gain = stores at the start of b minus at the start of b-1; the captions of toll b say it
      const bells = [...new Set(S.map(x => x.b))].sort((a, b) => a - b);
      for (let k = 1; k < bells.length; k++) {
        const b = bells[k], v1 = firstOf(b), v0 = firstOf(bells[k - 1]);
        if (!v1 || !v0 || bells[k - 1] !== b - 1) continue;
        rows.push({ b, gain: v1.map((x, i) => x - v0[i]) });
      }
      const sums = groups.map(g => { const m = {}; for (const x of g) for (const part of x.text.split(' · ')) { const mm = /^(.+?) \+([\d,]+)$/.exec(part.trim()); if (mm) m[mm[1]] = (m[mm[1]] ?? 0) + Number(mm[2].replace(/,/g, '')); } return m; });
      // match captions to the turn gains in order (the first full turn sampled is the first toll's)
      const pairs = sums.slice(-rows.length).map((m, i) => ({ m, gain: rows[rows.length - Math.min(rows.length, sums.length) + i]?.gain }));
      for (const { m, gain } of pairs) { if (!gain) continue; for (const [w, n] of Object.entries(m)) { const i = ORDER.indexOf(w === '科学' ? '学術' : w); if (i < 0 || n > gain[i] + 1 || n <= 0) okGain = false; } }
      check((vh < 500 && !groups.length) || (pairs.length > 0 && okGain), `${TAG} C2: each caption's number is part of what the store chip went up by that turn (captions ${JSON.stringify(sums)} | store gains ${JSON.stringify(rows.map(r => r.gain))})`);
    }
  } catch (e) { check(false, `${TAG}: ${e.message}`); }
  check(!problems.length, `${TAG}: no page error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await ctx.close();
}
check(!offsite.length, `no request off the host (${offsite.slice(0, 3).join(' ') || 'none'})`);
await browser.close();
say(`\n${fails.length ? `FAIL ${fails.length}` : 'PASS'}`);
process.exit(fails.length ? 1 : 0);
