// This turn's list (hud/turnlist.mjs) is readable (p3-turnlist-phone-readability, 2026-12-25): the real game page on the
// fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844 and 1440 x 900, in both
// languages. The list is opened as a person does (the dial); then every kind of line it can hold is put in the page's store
// and drawn by the page. Measured: nothing is cut, runs out of the card or lies over other words, no word is on two lines,
// every key is large enough and can be brought clear of what lies around the card, a line's words keep room beside its keys,
// and words stand out from their ground (4.5:1, the ground read from the picture). Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   SCREEN_FILE=<another turnlist.mjs to try instead: the one before this check shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, CARD = '#dial-pop';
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

/** state → the rows of each part of the list (a part with nothing to say has none). */
const STATES = { empty: [0, 0], orders: [11, 0], refused: [12, 0], sample: [12, 0], next: [0, 8], happened: [0, 0, 5], over: [11, 5] };

/** Put one state in the page's store, in the shapes the controller, the feed and the prototype write, and draw the list. */
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { L } = await import('/lang.mjs'), F = await import('/frontier/fland.mjs');
  const keys = ['holdings', 'provinces', 'marches', 'incoming', 'orders', 'feed', 'sample', 'demoEnded', 'nowBell', 'chain', 'proto'];
  const k = globalThis.__keep ??= { ...Object.fromEntries(keys.map(x => [x, FS[x]])), at: FS.chain.now() };
  // (the page reads its records again on its own time and would write over the state: what the list is drawn from is held)
  const hold = (key, value) => Object.defineProperty(FS, key, { configurable: true, enumerable: true, get: () => value, set: () => {} });
  const now = k.at, b = k.nowBell, big = 12345, h = k.holdings[0], far = { p: -12, q: 11, tile: 40 }, home = { p: h.p, q: h.q, tile: h.tile };
  for (const x of keys) hold(x, k[x]);
  for (const x of ['orders', 'feed', 'incoming', 'marches']) hold(x, []);
  hold('chain', new Proxy(k.chain, { get: (o, p) => (p === 'now' ? () => now : typeof o[p] === 'function' ? o[p].bind(o) : o[p]) }));
  hold('holdings', k.holdings.map(x => ({ ...x, transit: [], queue: [], explore: null })));
  hold('provinces', Object.assign(new Map(), { set() { return this; } }));
  let seq = 0; const o = (kind, over) => ({ id: `o${++seq}`, kind, turn: b, state: 'accepted', tile: home, unit: 1, troops: big, n: big, ...over });
  if (state === 'orders' || state === 'over') hold('orders', [o('harvest'), o('build', { item: 1, doneAt: now + 3725 }), o('walls', { doneAt: now + 90000 }), o('promote', { to: 3, doneAt: now + 3725 }), o('train'), o('muster'), o('garrison'), o('dissolve'),
    o('explore', { tiles: [1, 2, 3], resultTurn: b + 2 }), o('march', { dest: far, arriveBell: b + 1234 }), o('march', { home: true, arriveBell: b + 2 })]);
  // an order that was not taken, with the reason in the page's own words; one sent and not confirmed, with its signature
  if (state === 'refused') hold('orders', [...['harvest', 'build', 'walls', 'promote', 'train', 'muster', 'garrison', 'dissolve', 'explore', 'march'].map((kind, i) => o(kind, { state: 'refused', code: ['Insufficient', 'LocalPlayRejected', 'InFlight', 'NotReady'][i % 4] })),
    ...['build', 'march'].map(kind => o(kind, { state: 'unconfirmed', code: 'Unconfirmed', signature: '5VERv8NMvzbJMEkV8xnrLkEaWRtSz9Cos' }))]);
  if (state === 'sample') hold('orders', ['raise', 'dress', 'tend', 'take', 'pull', 'strike'].flatMap(x => [o(`banner-${x}`), o(`banner-${x}`, { state: 'refused', code: 'Insufficient' })]));
  if (state === 'next') {
    // (threats — one to a banner of the prototype, with two keys —, a promotion and buildings done before the toll, an exploration's result, a march whose seal opens)
    const toll = FS.clock.genesisTs + (b + 1) * 600; if (now > toll - 5) throw new Error('too near the toll');
    hold('holdings', [{ ...h, transit: [{ hostId: 1n, state: 1, arriveBell: b + 1 }, { hostId: 2n, state: 1, arriveBell: b }], explore: null, tier: 1,
      queue: [{ kind: F.QUEUE_KIND.PRODUCTION, arg: 1, doneAt: toll - 5 }, { kind: F.QUEUE_KIND.TIER_UP, arg: 0, doneAt: toll - 1 }] }]);
    hold('marches', [{ entry: { host: 1n }, dest: far }, { entry: { host: 2n }, dest: far }]);
    hold('proto', { me: { banners: [{ ...home, slot: 0 }] }, lands: new Map([[`${h.p},${h.q}`, { p: h.p, q: h.q, resolvedNext: b, banners: [{ slot: 0, pole: h.tile, contested: { nation: (FS.citizen.faction + 1) % 6, sinceTurn: b - 9, canTakeAtTurn: b - 1 } }] }]]) });
    hold('incoming', [0, 1, 2].map(i => ({ bell: b + 1, holding: { ...h, site: h.site + i } })));
  }
  if (state === 'happened' || state === 'over') { const battle = { p: h.p, q: h.q, bell: b }; hold('feed', [
    { id: 'f1', kind: 'battle', bell: b, ...home, text: L`あなたの旗が狙われています。いつ倒されてもおかしくありません`, battle }, { id: 'f2', kind: 'build', bell: b, ...home, text: L`鉱山` },
    { id: 'f3', kind: 'proto', proto: true, bell: b, ...home, send: far, text: L`あなたの旗が狙われています。いつ倒されてもおかしくありません` }, { id: 'f5', kind: 'keep', bell: b, ...far, text: L`この軍勢` }, { id: 'f6', kind: 'goal', bell: b, text: L`探索の結果が、次のターンのはじめに出ます` }]); }
  if (state === 'over') { hold('sample', { ...(k.sample ?? {}), demo: true }); hold('demoEnded', { state: 'won', bell: b }); }
  // (the page draws the card at a press, then once a second: the dial is pressed again, so what is measured is this state)
  invalidate('hud'); FS.dialOpen = false; document.getElementById('bell-pill').click();
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with the card as drawn. */
function measure([sel, min]) {
  const out = [], broken = [], root = document.querySelector(sel);
  if (!root || !root.getBoundingClientRect().width) return null;
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), all = [root, ...root.querySelectorAll('*')].filter(e => e.checkVisibility() && !e.closest('.visually-hidden')), nodes = [];
  { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && all.includes(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  const over = (a, b, dy) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > dy;
  const R = root.getBoundingClientRect(), scrolls = root.scrollHeight > root.clientHeight + 1;
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  if (root.scrollWidth > root.clientWidth + 1) out.push(`the card scrolls sideways: ${root.scrollWidth} > ${root.clientWidth}`);
  if (R.left < 0 || R.right > innerWidth + .5 || R.top < 0 || R.bottom > innerHeight + .5) out.push('the card runs off the screen');
  for (const e of all) if (e !== root && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < R.left - .5 || a.right > R.right + .5) out.push(`out of the card: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && over(a, b, 4)) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 14)))}`);
  const keys = all.filter(e => e.matches('button'));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), name = say(k.textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name} (${k.dataset.act})`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && over(r, b, 2)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && over(r, o.getBoundingClientRect(), 2)) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  // (a line squeezed by its keys is read a syllable at a time)
  for (const e of all.filter(x => x.matches('.tl-text'))) { const w = e.getBoundingClientRect().width; if (w < 120) out.push(`${Math.round(w)} px for the words of: ${say(e.textContent)}`); }
  const top = root.scrollTop;
  for (const e of all.filter(x => x.matches('button, p, h4, li, .tl-text'))) {
    if (scrolls) e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  root.scrollTop = top;
  return { out: [...new Set(out)], broken: [...new Set(broken)], scrolls, rect: [R.x, R.y, R.width, R.height].map(Math.round), rows: [...root.querySelectorAll('.turn-list > .dial-pop-h')].map(x => (x.nextElementSibling.matches('.tl') ? x.nextElementSibling.children.length : 0)), keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: root.innerText };
}
/** The words in sight with their ink, the card scrolled to `from`. */
function inkNow([sel, from]) {
  const root = document.querySelector(sel), boxes = []; root.scrollTop = from;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest('.visually-hidden')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && [r.y + 1, r.bottom - 1].every(y => document.elementFromPoint(r.x + r.width / 2, y)?.closest(sel))) boxes.push({ t: n.data.replace(/\s+/g, ' ').trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, warn: !!e.closest('li.warn'), color: getComputedStyle(e).color });
  }
  const R = root.getBoundingClientRect();
  return { boxes, clip: { x: Math.floor(R.x), y: Math.floor(R.y), width: Math.ceil(R.width), height: Math.ceil(R.height) }, more: root.scrollTop + root.clientHeight < root.scrollHeight - 1, step: Math.round(root.clientHeight * .7) };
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
    return { t: b.t, warn: b.warn, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

describe("this turn's list", { concurrency: 4 }, () => { for (const lang of ['ja', 'en']) for (const name of ['phone', 'desktop']) test(`${name}, ${lang}`, { timeout: 240_000 }, async () => {
  const phone = name === 'phone', [width, height, min, scale] = phone ? [390, 844, 44, 2] : [1440, 900, 24, 1];
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/hud/turnlist.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
    await until(page, async () => { const { FS } = await import('/frontier/fstate.mjs'); return /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading' && Number.isInteger(FS.nowBell) && FS.mode === 'play' && FS.holdings?.length && FS.provinces?.size; }, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const press = async q => { const e = page.locator(q).first(); await (phone ? e.tap() : e.click()); };
    await press('#bell-pill'); await page.locator(`${CARD} .turn-list`).waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-pressed.png` });
    for (const [state, rows] of Object.entries(STATES)) {
      await page.evaluate(put, state);
      const m = await page.evaluate(measure, [CARD, min]); if (!m) { faults.push(`${state}: not on the screen`); continue; }
      log[state] = m;
      if (JSON.stringify(m.rows) !== JSON.stringify(rows)) faults.push(`${state}: ${m.rows} rows drawn, not ${rows}`);
      for (const x of m.out) faults.push(`${state}: ${x}`);
      for (const x of m.broken) faults.push(`${state}: a word on two lines: ${x}`);
      if (lang === 'en' && /[\u3040-\u30ff\u4e00-\u9fff]/.test(m.text)) faults.push(`${state}: Japanese on the English page: ${m.text}`);
      m.contrast = [];
      for (let at = 0, i = 0; i < 12; i++) {
        // (the page may draw anew between the measurement and the picture: then both are taken again)
        // (a time counts down: a picture that takes longer than a second is one of another second, with every word where it was)
        const stand = x => JSON.stringify(x.boxes.map(b => [b.t.replace(/\d/g, '0'), Math.round(b.x), Math.round(b.y), b.color]));
        let w, png, still = false;
        for (let n = 0; n < 6 && !still; n++) {
          if (n) await page.evaluate(put, state);
          w = await page.evaluate(inkNow, [CARD, at]);
          png = await page.screenshot({ clip: w.clip, ...(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${state}${i ? `-${i}` : ''}.png` } : {}) });
          still = stand(await page.evaluate(inkNow, [CARD, at])) === stand(w);
        }
        if (!still) faults.push(`${state}: the list did not stand still for its picture`);
        m.contrast.push(...await contrast(blank, png, w.boxes.map(b => ({ ...b, x: b.x - w.clip.x, y: b.y - w.clip.y })), scale)); if (!w.more) break; at += w.step;
      }
      if (!m.contrast.length) faults.push(`${state}: no words were read from the picture`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${state}: contrast ${c.ratio}: ${c.t}`);
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ faults, log }, null, 1));
    // 見る closes the list and goes to the tile; nothing is sent
    await page.evaluate(put, 'orders'); await press(`${CARD} [data-act="turn-see"]`); await page.locator(CARD).waitFor({ state: 'hidden' });
    assert.deepEqual([faults, errors, posts], [[], [], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
