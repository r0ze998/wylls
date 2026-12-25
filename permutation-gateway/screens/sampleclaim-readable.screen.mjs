// The demo's "Claim a tile" card (screens/sampleclaim.mjs) is readable (p3-sampleclaim-phone-readability, 2026-12-25): the
// real game page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), in a sample
// world of single-tile claims, at 390 x 844 and 1440 x 900, in both languages. Each state of the card is put in the page's
// own store and drawn by the page itself. Measured: nothing is cut, runs out of the sheet or lies over other words, no word
// is on two lines, a framed reason is one box, every key is large enough, stands clear of its neighbours and of the bars,
// and words stand out from their ground (4.5:1, the ground read from the picture; a shut key is exempt, as WCAG has it).
// Then the card's own way is pressed: a row, its cost, "Cancel", the row again, and the claim, which the sample world in
// the fixture server answers. Muted; nothing is signed and nothing leaves this machine.
// KNOWN, NOT THIS CARD'S: on the desktop in English the stores' table above it (screens/holding.mjs) is wider than the sheet
// while the food store is full and land takes its upkeep (「Full +6.7/turn」 on one line), and the sheet scrolls sideways.
// The rule for it: `.ledger tbody .ledger-full .ledger-rate { white-space: normal; }`. Told as a `todo`; it fails nothing.
//   PORT=<first of four ports> (default: any free ones)   SHOTS=<directory for pictures and measurements>
//   CSS=<rules laid over the page's own, to see the check find a fault>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { faint, steady } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, CARD = '#panel #hp-land-claim';
const VIEWS = [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]].flatMap(v => ['ja', 'en'].map(lang => [...v, lang]));
// (a world for each view: the four run side by side, and each makes its own claim)
const srv = [], portOf = s => Number(new URL(s.url).port);
let browser;
before(async () => {
  for (const i of VIEWS.keys()) { const s = await startServer({ port: process.env.PORT ? Number(process.env.PORT) + i : 0, keyless: true }); srv.push(s); s.stage('holding'); s.live(true, { territory: true, landClaim: true, plots: true, neighbours: false, paused: true }); }
  browser = await chromium.launch(muted(NK.launchOptions(...srv.map(portOf)))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); for (const s of srv) await s.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** state → what must be on the card in it. */
const STATES = {
  fresh: '[data-claim-row]', preview: '#hp-tile-preview', 'preview-turns': '#hp-tile-preview',
  land: '#hp-own-land-horizon', far: '[data-claim-row="-11,-10"]', full: '[data-nofree]', stalled: '#hp-own-land-stalled',
  'short-ore': '#hp-tile-why-ore', 'short-price': '#hp-tile-why-price',
  unpaid: '#hp-own-land-unpaid', letting: '#hp-own-land-unpaid', 'unpaid-turns': '#hp-own-land-unpaid', 'unpaid-none': '#hp-own-land-unpaid',
};
/** Put one state in the page's store and draw it. */
async function put(state) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), { setTurnTerms } = await import('/frontier/clock.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), ownLand: FS.ownLand, ui: FS.ui };
  Object.assign(FS, { holdings: keep.holdings, provinces: new Map(keep.provinces), ownLand: keep.ownLand, tilePreview: null, ui: { ...keep.ui, ownTiles: {} } });
  setTurnTerms(state.endsWith('-turns')); // (a war's words: by the turn)
  const h = activeHolding(FS), now = Math.floor(FS.chain?.now?.() ?? 0), big = v => (typeof h.stores[0].value === 'bigint' ? BigInt(v) : v);
  const stores = f => { const n = Object.create(Object.getPrototypeOf(h), Object.getOwnPropertyDescriptors(h)); Object.defineProperty(n, 'stores', { value: h.stores.map((x, i) => ({ ...x, ...f(i) })), enumerable: true, writable: true, configurable: true }); FS.holdings = [n, ...keep.holdings.slice(1)]; };
  // (stores: food, wood, stone, ore, … — in thousandths; the ore is index 3)
  const land = (x, food = 9_000_000) => { FS.ownLand = { ...(keep.ownLand ?? {}), player: { tiles: 24, upkeepMilliPerHour: 43_760, unpaid: false, unpaidSince: null, paidTo: now, remainder: 0, hist: [0, 0, 0, 24], ...x } }; stores(i => (i === 0 ? { value: big(food) } : i === 3 ? { value: big(900_000) } : {})); };
  const at = [...FS.provinces.values()].filter(e => e?.province && e.sampleTerritory), first = at.find(e => e.province.p !== h.p || e.province.q !== h.q) ?? at[0];
  const copy = (p, q, owners, over = {}) => FS.provinces.set(`${p},${q}`, { ...first, province: { ...first.province, p, q, ...over }, sampleTerritory: { ...first.sampleTerritory, owners } });
  const mine = Array(61).fill(255).map((o, i) => (i === 7 ? FS.citizen.faction : o));
  if (state === 'fresh' || state.startsWith('preview')) { FS.ownLand = { ...(keep.ownLand ?? {}), player: null }; stores(i => (i === 3 ? { value: big(900_000) } : {})); }
  if (state.startsWith('preview')) FS.tilePreview = { step: 'preview', demo: true, target: { p: '-1', q: '-1' }, tile: 47, cost: { ore: 1_234, upkeepMilli: 12_990 }, witness: null, at: Date.now() };
  if (state === 'land') land({ tiles: 1, upkeepMilliPerHour: 990 });
  if (state === 'far') { // rows reached through an own tile and through the nation's land, the longest a row's words get
    land({}); for (const e of at.slice(2)) FS.provinces.delete(`${e.province.p},${e.province.q}`); // (the card shows six rows)
    copy(-10, -10, mine); FS.ui.ownTiles = { '-10,-10,7': Date.now() }; copy(-11, -10, Array(61).fill(255));
    copy(h.p + 9, h.q, Array(61).fill(255), { siteMirror: [{ state: 1, faction: FS.citizen.faction }], siteCount: 1 }); copy(h.p + 10, h.q, Array(61).fill(255), { siteMirror: [], siteCount: 0 });
  }
  if (state === 'full') { land({}); const own = at.slice(0, 3); for (const e of own) { const { p, q } = e.province; FS.provinces.set(`${p},${q}`, { ...e, sampleTerritory: { ...e.sampleTerritory, owners: Array(61).fill(FS.citizen.faction) } }); FS.ui.ownTiles[`${p},${q},7`] = Date.now(); } }
  if (state === 'stalled') land({ tiles: 124, upkeepMilliPerHour: 143_760 }, 5_000_000);
  if (state === 'short-ore') { FS.ownLand = { ...(keep.ownLand ?? {}), player: null }; stores(i => (i === 3 ? { value: big(3_000), rate: big(0) } : {})); }
  if (state === 'short-price') { land({}); stores(i => (i === 3 ? { value: big(3_000), rate: big(0) } : {})); }
  if (state === 'unpaid' || state === 'unpaid-turns') land({ unpaid: true, unpaidSince: FS.nowBell - 3 }, 0);
  if (state === 'letting') land({ unpaid: true, unpaidSince: FS.nowBell - 40 }, 0);
  if (state === 'unpaid-none') land({ tiles: 0, upkeepMilliPerHour: 0, unpaid: true, unpaidSince: FS.nowBell - 40 }, 0);
  FS.tab = 'holding'; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}

/** What is wrong with the card as drawn. */
function measure([sel, min]) {
  const card = document.querySelector(sel); if (!card) return null;
  const box = document.getElementById('panel-body'), out = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 60);
  card.scrollIntoView({ block: 'start' });
  const B = box.getBoundingClientRect(), shown = e => e.checkVisibility() && !e.closest('.visually-hidden') && e.getClientRects().length, all = [card, ...card.querySelectorAll('*')].filter(shown);
  const nodes = []; { const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  for (const e of all) if (e.getBoundingClientRect().right > B.left + box.clientLeft + box.clientWidth + 1) out.push(`past the sheet's side: ${say(e.textContent)}`);
  // (the sheet itself can go sideways by another card's fault: told apart, see KNOWN above)
  const sideways = box.scrollWidth > box.clientWidth + 1 ? `${box.scrollWidth} > ${box.clientWidth}` : null, ledger = !!box.querySelector('.ledger-full .ledger-land');
  if (sideways && !ledger) out.push(`the sheet scrolls sideways: ${sideways}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.right + .5) out.push(`out of the sheet: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) out.push(`a word on two lines: ${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 12)))}`);
  for (const e of all) {
    if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)}`);
    if (e.matches('.blocked') && e.getClientRects().length > 1) out.push(`a frame in ${e.getClientRects().length} pieces: ${say(e.textContent)}`);
  }
  const keys = all.filter(e => e.matches('button, summary, a[href], input, select'));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), name = say(k.getAttribute('aria-label') || k.textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    const on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2;
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  // each line and key can be brought clear of the bars around the sheet
  for (const e of all.filter(x => x.matches('p, h3, li > span, button'))) {
    e.scrollIntoView({ block: 'center' });
    const q = [...e.getClientRects()].find(r => r.width > 1), hit = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(hit) && !hit?.contains(e)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  card.scrollIntoView({ block: 'start' });
  return { out: [...new Set(out)], sideways, rows: card.querySelectorAll('[data-claim-row]').length, keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.getAttribute('aria-label') || k.textContent), Math.round(r.left - B.left), Math.round(r.top - card.getBoundingClientRect().top), Math.round(r.width), Math.round(r.height)]; }), words: [...new Set(nodes.filter(n => !n.parentElement.closest(':disabled')).map(n => n.data.replace(/\s+/g, ' ').trim().slice(0, 50)))], text: card.innerText };
}

/** The card's words that stand clear of the shaded edges of the sheet now, with their ink (a word there is read at the next scroll). */
function inkNow([sel, from]) {
  // (on a phone the whole panel scrolls, on a desktop its body)
  const card = document.querySelector(sel), body = document.getElementById('panel-body'), box = body.scrollHeight > body.clientHeight + 1 ? body : body.closest('#panel');
  card.scrollIntoView({ block: 'start' }); box.scrollTop += from - 90;
  const B = box.getBoundingClientRect(), out = [], w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest('.visually-hidden, :disabled')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && r.top >= B.top + 24 && r.bottom <= B.bottom - 48 && document.elementFromPoint(r.x + r.width / 2, r.bottom + 40)?.closest('#panel') && document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2)[0]?.closest(sel)) out.push({ t: n.data.replace(/\s+/g, ' ').trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, at: Math.round(r.y - card.getBoundingClientRect().y), color: getComputedStyle(e).color });
  }
  return { boxes: out, more: card.getBoundingClientRect().bottom > B.top + B.height / 2 && box.scrollTop + box.clientHeight < box.scrollHeight - 1, step: Math.round(B.height * .5) };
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

describe('the claim card of the demo', { concurrency: 4 }, () => { for (const [i, [name, width, height, min, lang]] of VIEWS.entries()) test(`${name}, ${lang}`, { timeout: 600_000 }, async t => {
  const s = srv[i], phone = name === 'phone', scale = phone ? 2 : 1, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, s.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(20_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    await page.bringToFront();
    await page.goto(`${NK.pageBase(portOf(s))}/frontier/index.html`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    if (process.env.CSS) await page.evaluate(css => { const x = new CSSStyleSheet(); x.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; }, process.env.CSS);
    const press = async q => { const k = page.locator(q).first(); await k.scrollIntoViewIfNeeded(); await (phone ? k.tap() : k.click()); };
    await page.locator('[data-tab="holding"]:visible').first().click();
    await page.locator(CARD).waitFor({ state: 'attached' });
    // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state)
    const reads = u => /^\/(h|gw)\//.test(u.pathname), hold = () => {};
    await page.route(reads, hold); await page.waitForTimeout(300);
    const look = async (label, state) => {
      let m = null; const sign = `${CARD} ${STATES[state]}`;
      // (an answer still on its way when the reads were held may be drawn over the state: put again until it stands)
      for (let i = 0; i < 6 && !m; i++) { await page.evaluate(put, state); if (await page.locator(sign).count()) m = await page.evaluate(measure, [CARD, min]); if (m && !await page.locator(sign).count()) m = null; }
      assert.ok(m, `${label}: ${sign} is not on the screen`);
      m.contrast = []; log[label] = m;
      for (let i = 0, from = 0; i < 9; i++) {
        const [w, png] = await steady(page, CARD, () => page.evaluate(inkNow, [CARD, from]), () => page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${label}${i ? `-${i}` : ''}.png` } : {}));
        m.contrast.push(...await contrast(blank, png, w.boxes, scale)); if (!w.more) break; from += w.step;
      }
      const unread = m.words.filter(x => !m.contrast.some(c => c.t === x)); if (unread.length) faults.push(`${label}: not read in any picture: ${unread.join(' / ')}`);
      for (const x of m.out) faults.push(`${label}: ${x}`);
      for (const c of faint(m.contrast)) faults.push(`${label}: contrast ${c.ratio}: ${c.t}`);
      assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, label);
    };
    if (phone) { await look('as-the-sheet-opens', 'fresh'); for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
    for (const state of Object.keys(STATES)) await look(state, state);
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));

    // the card's own way, by presses, from the world's own records
    await page.unroute(reads, hold); await page.reload(); await page.locator('[data-tab="holding"]:visible').first().click();
    const row = `${CARD} [data-claim-row] button:not(:disabled)`, pv = `${CARD} #hp-tile-preview`;
    await page.locator(row).first().waitFor({ state: 'attached' });
    await press(row); await page.locator(pv).waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-pressed.png` });
    await press(`${pv} [data-act="territory-tile-cancel"]`); await page.locator(pv).waitFor({ state: 'detached' });
    assert.deepEqual(posts.filter(p => /territory/.test(p)), []);
    await press(row); await press(`${pv} [data-confirm]`);
    await page.locator(`${CARD} [data-pin="tiles"]`).first().waitFor();
    assert.deepEqual(posts.filter(p => /territory/.test(p)), ['/gw/f/sample/territory'], 'one claim, answered by the sample world');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-claimed.png` });

    assert.deepEqual(faults, []);
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
    await t.test('the sheet does not scroll sideways', { todo: 'the stores\' table: a rule in a closed sheet' }, () => assert.deepEqual(Object.entries(log).filter(([, m]) => m.sideways).map(([k, m]) => `${k}: ${m.sideways}`), []));
  } finally { await ctx.close(); }
}); });
