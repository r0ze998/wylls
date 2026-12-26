// The notices of what happened (hud/feed.mjs) are readable (p3-feed-phone-readability, 2026-12-25): the real game page on
// the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and 1440 x 900, in
// both languages. Notices made by the page's own functions are put in the page's store and drawn by the page, in the three
// places a player sees them: the list under "More", the cards over the map (on a phone one line that a tap opens), and the
// card of this turn's results. Measured: nothing is cut, runs out of its box or lies over other words, no word is on two
// lines, every key is large enough and clear of the bars, and words stand out from their ground (4.5:1, the ground read
// from the picture). Then the filter, the fold and × are pressed. Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   SCREEN_FILE=<another feed.mjs to try instead: the one before this check shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { faint, steady, until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, LIST = '#panel-body section[aria-labelledby="feed-title"]';
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** Make the notices once, by the page's own functions, and hold the store's list: the page's next reads add nothing to it. */
async function make() {
  const { FS } = await import('/frontier/fstate.mjs'), F = await import('/frontier/hud/feed.mjs'), { said } = await import('/frontier/hud/words.mjs'), RW = await import('/frontier/hud/returnwords.mjs'), { L, fmtNum } = await import('/lang.mjs');
  const { factionName } = await import('/frontier/fi18n.mjs');
  const b = FS.nowBell, h = FS.holdings[0], me = FS.citizen?.faction ?? 0;
  const snap = over => ({ bell: b, now: 1e9, holdings: new Map(), marches: new Map(), clashes: new Set(), incoming: new Set(), builds: new Set(), keeps: new Map(), returns: new Map(), explored: new Map(), territory: new Map(), ...over });
  const own = (site, tier, state = 2) => [`${h.p},${h.q},${site}`, { p: h.p, q: h.q, site, tier, state }], dest = { p: -12, q: 11, tile: 40 };
  const marchA = { dest, bell: b - 1, revealed: false, pipeline: 'open', settle: false }, marchB = { ...marchA, revealed: true, pipeline: 'resolved', settle: true };
  const news = F.diffFeed(
    snap({ holdings: new Map([own(0, 0, 1), own(1, 1), own(2, 0, 1), own(3, 1)]), marches: new Map([['7', marchA]]), territorySeen: new Set(), territoryKnown: new Set(['-12,11']) }),
    snap({ holdings: new Map([own(0, 0), own(1, 2), own(4, 0)]), marches: new Map([['7', marchB]]), clashes: new Set([`${h.p},${h.q},${b - 1}`, `-9,10,${b - 1}`]), fights: new Map([[`-9,10,${b - 1}`, 0]]), incoming: new Set([`${b + 3},${h.p},${h.q}`]), builds: new Set([`${h.p},${h.q},0,1,5`, `${h.p},${h.q},1,3,6`]),
      returns: new Map([['r', { p: h.p, q: h.q, site: 0, troops: 12345, bell: b - 1 }]]), explored: new Map([[`x,${b - 1}`, 12345]]),
      territory: new Map([['t1', { p: -12, q: 11, tile: 40, bell: b, mine: true, reason: 'battle', name: L`丘` }], ['t2', { p: -12, q: 11, tile: 41, bell: b, mine: false, name: L`丘` }]]) }));
  const at = { bell: b, p: h.p, q: h.q }, rival = factionName((me + 1) % 6);
  const summary = { read: { n: 1234, fromBell: b - 30, toBell: b }, since: { bell: b - 30 }, mode: 'sinceConfirmed', horizonBell: 2, windowFrom: b - 20, gap: null, failed: false, incomplete: true, bad: 2, items: [], confirm: { ok: true, toBell: b, partial: true } };
  const items = [
    { id: 'away:x', kind: 'away', bell: b, ...said(() => `${RW.headText(summary)} ${RW.confirmText(summary)}`), away: { ok: true } },
    ...['CARAVAN_RAIDED', 'SIEGE_DECLARED', 'NATION_PROPOSED'].map((kind, i) => ({ id: `aw:${i}`, kind: 's1', ...at, ...said(() => RW.itemText({ kind, bell: b - 2, tone: i ? 'info' : 'loss', facts: { cargo: [1200, 3400, 560, 0, 0], choice: 'take', attacker: (me + 1) % 6, required: 24, closeBell: b + 9, aboutMe: true, proposal: 'expel' } })) })),
    ...[['gain', `${L`砦`} +1`], ['loss', `${L`砦`} −1`], ['defend', L`砦`]].map(([side, t]) => ({ id: `kp:${side}`, kind: 'keep', ...at, side, text: `${rival} · ${t}` })),
    { id: 'goal:1', kind: 'goal', bell: b, over: true, ...said(() => L`${factionName((me + 1) % 6)}の旗を止めました。このマスは、あなたの軍勢が押さえています`) },
    { id: 'proto:1', kind: 'proto', proto: true, ...at, send: { p: h.p, q: h.q, tile: 40 }, ...said(() => L`あなたの旗が狙われています。いつ倒されてもおかしくありません`) },
    ...news,
  ];
  const sum = F.bellSummary(items, b); items.push({ ...sum, bell: b + 1 });
  const hold = globalThis.__hold = { feed: [], feedDismissed: new Set(), proto: null };
  for (const k of ['feed', 'feedDismissed']) Object.defineProperty(FS, k, { configurable: true, enumerable: true, get: () => hold[k], set: v => { if (k === 'feedDismissed') hold[k] = v; } });
  // (a kind of notice that was not made would be measured by nobody)
  globalThis.__items = items.map(x => ({ ...x, quiet: false }));
  return items.map(x => ({ id: x.id, kind: x.kind }));
}
/** Put these notices (null: all) in the store, all just come, and draw the page. `turn`: ids for the card of this turn's results. */
async function put({ ids = null, turn = null }) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { emit } = await import('/frontier/fx/bus.mjs');
  const take = l => l.map(id => globalThis.__items.find(x => x.id === id)), now = Date.now();
  globalThis.__hold.feed = (ids ? take(ids) : globalThis.__items).map(x => ({ ...x, at: now, over: ids ? undefined : x.over })); globalThis.__hold.feedDismissed = new Set(); FS.feedFilter = 'all';
  if (turn) emit('turn:results', { turn: FS.nowBell, items: take(turn).map((x, i) => ({ ...x, kind: x.battle ? 'battle' : x.kind === 'incoming' ? 'incoming' : 'arrival', at: performance.now() / 1000 - 9 + i, secs: 1 })), startsIn: 0 });
  // (a one-line notice leaves after 4 s; a held one does not: hud/phonelines.mjs lineToasts)
  document.getElementById('feed').setAttribute('data-dpl-hold', '1');
  invalidate('panel'); invalidate('hud');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  for (const d of document.querySelectorAll('#panel-body section[aria-labelledby="feed-title"] details')) d.open = true;
  await new Promise(ok => requestAnimationFrame(ok));
}
/** What is wrong with `sel` as drawn. `line`: the phone's one-line notice, whose words may end in "…" (a tap opens it). */
function measure([sel, min, line]) {
  const out = [], broken = [], roots = [...document.querySelectorAll(sel)].filter(r => r.getBoundingClientRect().width), body = roots[0]?.closest('#panel-body');
  if (!roots.length) return null;
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), all = roots.flatMap(r => [r, ...r.querySelectorAll('*')]).filter(e => e.checkVisibility() && !e.closest('.visually-hidden')), nodes = [];
  for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && all.includes(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  const over = (a, b, dy) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > dy;
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  if (body && body.scrollWidth > body.clientWidth + 1) out.push(`the sheet scrolls sideways: ${body.scrollWidth} > ${body.clientWidth}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  if (!line) {
    for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)} (${e.className} ${e.scrollWidth} > ${e.clientWidth})`);
    words.forEach(([a, n], i) => {
      const R = n.parentElement.closest(sel).getBoundingClientRect();
      if (a.left < R.left - .5 || a.right > R.right + .5 || a.left < 0 || a.right > innerWidth) out.push(`out of its box: ${say(n.data)}`);
      for (const [b, m] of words.slice(i + 1)) if (n !== m && over(a, b, 4)) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
    });
    const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
    // (もう｜一度 is a break between two phrases: the segmenter takes them for one word)
    for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && w.segment !== 'もう一度' && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 14)))}`);
  }
  const keys = all.filter(e => e.matches('button, summary, a[href]'));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), name = say(k.getAttribute('aria-label') || k.textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name} (${k.dataset.act ?? 'fold'})`);
    if (!line) for (const [b, n] of words) if (!k.contains(n.parentElement) && over(r, b, 2)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && over(r, o.getBoundingClientRect(), 2)) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  for (const e of all.filter(x => x.matches(line ? 'button' : 'li, button, summary, .toast-text, .turn-text, .feed-text, h3'))) {
    // (three notices may be taller than their column, which scrolls: hud/livehud.mjs setCap)
    if (body || e.closest('[data-live-cap]')) e.scrollIntoView({ block: 'center' });
    const q = [...e.getClientRects()].find(r => r.width > 1), hit = q && document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (q && !e.contains(hit) && !hit?.contains(e)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  // a key of the page under a notice
  const hidden = [];
  if (!body) for (const k of document.querySelectorAll('button, a[href], input')) {
    const r = k.getBoundingClientRect(); if (!r.width || k.closest(sel) || !k.checkVisibility({ visibilityProperty: true })) continue;
    if (document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.closest(sel)) hidden.push(say(k.getAttribute('aria-label') || k.textContent) || k.id);
  }
  roots[0].scrollIntoView({ block: 'start' });
  return { out: [...new Set(out)], broken: [...new Set(broken)], hidden, keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.getAttribute('aria-label') || k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: roots.map(r => r.innerText).join('\n') };
}
/** The words of `sel` in sight, with their ink and how much their boxes fade them; the sheet scrolled on by `from`. */
function inkNow([sel, from]) {
  const roots = [...document.querySelectorAll(sel)].filter(r => r.getBoundingClientRect().width), body = roots[0]?.closest('#panel-body'), boxes = [];
  if (!roots.length) return { boxes, more: false, step: 0 };
  const box = body && (body.scrollHeight > body.clientHeight + 1 ? body : body.closest('#panel'));
  if (box) { roots[0].scrollIntoView({ block: 'start' }); if (from) box.scrollTop += from; }
  for (const r0 of roots) { const w = document.createTreeWalker(r0, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest('.visually-hidden, .feed-over')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && [r.y + 1, r.bottom - 1].every(y => [r.x + 1, r.right - 1].every(x => document.elementFromPoint(x, y)?.closest(sel))) && (!box || document.elementFromPoint(r.x + r.width / 2, r.y - 24)?.closest('#panel-body'))) boxes.push({ t: n.data.replace(/\s+/g, ' ').trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, at: Math.round(r.y - r0.getBoundingClientRect().y), color: getComputedStyle(e).color });
  } }
  const end = box && roots[0].getBoundingClientRect().bottom > box.getBoundingClientRect().bottom;
  return { boxes, more: !!end && box.scrollTop + box.clientHeight < box.scrollHeight - 1, step: box ? Math.round(box.clientHeight * .6) : 0 };
}
/** Each word's contrast against the ground in the picture. */
const contrast = (page, png, boxes, scale) => page.evaluate(async ([b64, bs, k]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = ([r, gr, b]) => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(r) + .7152 * f(gr) + .0722 * f(b); };
  return bs.map(b => {
    const ink = lum(b.color.match(/[\d.]+/g).slice(0, 3).map(Number)), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, ls = [];
    for (let i = 0; i < d.length; i += 4) ls.push(lum([d[i], d[i + 1], d[i + 2]]));
    // the ground: the middle of the half of the pixels that are furthest from the ink
    ls.sort((p, q) => Math.abs(q - ink) - Math.abs(p - ink)); const bg = ls[Math.floor(ls.length / 4)];
    return { t: b.t, at: b.at, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

/** Where the notices are looked at; each part has a page of its own, so that the parts run side by side. */
const PARTS = [['phone', 'cards 1/3'], ['phone', 'cards 2/3'], ['phone', 'cards 3/3'], ['phone', 'list'], ['desktop', 'cards 1/1'], ['desktop', 'list']];
describe('the notices of what happened', { concurrency: 4 }, () => { for (const lang of ['ja', 'en']) for (const [name, part] of PARTS) test(`${name}, ${lang}, ${part}`, { timeout: 600_000 }, async () => {
  const phone = name === 'phone', [width, height, min, scale] = phone ? [390, 844, 44, 2] : [1440, 900, 24, 1];
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/hud/feed.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
    await until(page, async () => { const { FS } = await import('/frontier/fstate.mjs'); return /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading' && FS.mode === 'play' && FS.holdings?.length && Number.isInteger(FS.nowBell); }, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const press = async q => { const k = page.locator(q).first(); await (phone ? k.tap() : k.click()); };
    const made = await page.evaluate(make);
    for (const k of ['battle', 'march', 'explore', 'incoming', 'build', 'holding', 'territory', 'keep', 'summary', 'proto', 'away', 's1', 'goal']) assert.ok(made.some(x => x.kind === k), `no notice of the kind ${k} was made`);
    /** Draw `state` and look at `sel` once `ready`; `ink` false: the same words and ground are read in another look. */
    const look = async (label, sel, state, ready, { line = false, ink = true } = {}) => {
      if (state) await page.evaluate(put, state);
      await ready(); await page.waitForTimeout(120);
      const m = await page.evaluate(measure, [sel, min, line]);
      if (!m) { faults.push(`${label}: not on the screen`); return; }
      log[label] = m; m.contrast = [];
      for (let i = 0, from = 0; ink && i < 12; i++) {
        await page.evaluate(inkNow, [sel, from]); await page.waitForTimeout(60);
        const [w, png] = await steady(page, sel, () => page.evaluate(inkNow, [sel, from]), () => page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${label}${i ? `-${i}` : ''}.png` } : {}));
        m.contrast.push(...await contrast(blank, png, w.boxes, scale)); if (!w.more) break; from += w.step;
      }
      if (ink && !m.contrast.length) faults.push(`${label}: no words were read from the picture`);
      for (const x of m.out) faults.push(`${label}: ${x}`);
      for (const x of m.broken) faults.push(`${label}: a word on two lines: ${x}`);
      for (const x of m.hidden) faults.push(`${label}: lies over the page's key "${x}"`);
      for (const c of faint(m.contrast)) faults.push(`${label}: contrast ${c.ratio}: ${c.t}`);
    };
    const [what, share] = part.split(' '), [nth, of] = (share ?? '1/1').split('/').map(Number), last = nth === of;
    if (what === 'cards') {
      const key = id => `#feed > .toast[data-key="n:${id}"]`, strip = '#feed > .turn-strip';
      if (phone) for (const { id, kind } of made.filter((_, i) => i % of === nth - 1)) {
        // a phone shows one notice, as a line; a tap opens the whole of it (hud/phonelines.mjs)
        const card = key(id), tag = id.replace(/[^\w-]+/g, '_');
        await look(tag, card, { ids: [id] }, () => page.locator(card).waitFor(), { line: true, ink: ['away', 'proto'].includes(kind) });
        if (['away', 'proto'].includes(kind)) { log[tag].whole = true; const m = await page.evaluate(measure, [card, min, false]); faults.push(...[...m.out, ...m.broken].map(x => `${tag}: ${x}`)); continue; }
        await press(`${card} .toast-icon`); await look(`${tag}-open`, card, null, () => page.locator(`${card}:not([data-dpl-line])`).waitFor());
      }
      else for (let i = 0; i < made.length; i += 3) { const ids = made.slice(i, i + 3).map(x => x.id); await look(`cards-${i / 3}`, '#feed > .toast', { ids }, () => page.locator(key(ids.at(-1))).waitFor({ state: 'attached' })); }
      if (last) {
        const pick = k => made.find(x => x.kind === k).id, turn = [pick('battle'), pick('march'), pick('incoming')];
        await look('turn', strip, { ids: [], turn }, () => page.locator(strip).waitFor(), { line: phone });
        if (phone) { await press(`${strip} .toast-face, ${strip} .toast-icon`); await look('turn-open', strip, null, () => page.locator(`${strip}:not([data-dpl-line])`).waitFor()); }
        await press(`${strip} .toast-x`); await page.locator(strip).waitFor({ state: 'detached' });
        // (the turn's own results are not told again as single notices, so another one is closed)
        await page.evaluate(put, { ids: ['goal:1'] }); await page.locator(key('goal:1')).waitFor(); await press(`${key('goal:1')} .toast-x`); await page.locator(key('goal:1')).waitFor({ state: 'detached' });
      }
    } else {
      const all = () => page.waitForFunction(([q, n]) => document.querySelectorAll(`${q} .feed-list > li`).length === n, [LIST, made.length]);
      await page.locator('[data-tab="more"]:visible').first().click(); await page.locator(LIST).waitFor({ state: 'attached' });
      if (!phone) await look('cards-beside-sheet', '#feed > .toast', { ids: made.slice(-3).map(x => x.id) }, () => page.locator('#feed > .toast').first().waitFor());
      // (the notices over the map are looked at in the other parts: here they would lie over a full sheet's edge)
      await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#feed { visibility: hidden !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
      const h = page.locator('[data-sheet-handle]'), sheet = () => page.locator('#panel').getAttribute('data-sheet');
      for (const full of phone ? [false, true] : [false]) {
        if (full) { for (let i = 0; i < 4 && await sheet() !== 'full'; i++) { const was = await sheet(); await h.click(); await page.waitForFunction(w => document.getElementById('panel').dataset.sheet !== w, was, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(400); } assert.equal(await sheet(), 'full'); }
        const end = full ? '-full' : '';
        await look(`list-none${end}`, LIST, { ids: [] }, () => page.locator(`${LIST} .feed-list`).waitFor({ state: 'detached' }));
        await look(`list${end}`, LIST, {}, all, { ink: full || !phone });
      }
      // the filter and the fold answer a press
      for (const f of ['battle', 'march', 'holding', 'all']) { await press(`${LIST} [data-act="feed-filter"][data-f="${f}"]`); await page.locator(`${LIST} [data-f="${f}"][aria-pressed="true"]`).waitFor(); }
      const fold = page.locator(`${LIST} [data-fold="feed-old"]`), was = await fold.evaluate(d => d.open); await press(`${LIST} [data-fold="feed-old"] > summary`);
      await page.waitForFunction(([q, o]) => document.querySelector(`${q} [data-fold="feed-old"]`)?.open === !o, [LIST, was]);
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${part.replace(/\W/g, '-')}.json`, JSON.stringify({ faults, log }, null, 1));
    assert.deepEqual(faults, []);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
