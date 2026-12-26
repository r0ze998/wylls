// The card for a second or third village (screens/outpostcard.mjs) is readable (p3-outpost-card-phone-readability,
// 2026-12-25): the real game page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no
// key), at 390 x 844 and 1440 x 900, in both languages. A devnet page's lane and each state of the card are put in the
// page's own store and drawn by the page itself. Measured: nothing is cut, runs out of the sheet or lies over other words,
// no word is on two lines (a signature may be), a framed reason is one box, every key is large enough, stands clear of its
// neighbours and of the bars, and words stand out from their ground (4.5:1, the ground read from the picture; a shut key is
// exempt, as WCAG has it). Then "Cancel" is pressed. Muted; nothing is signed or sent.
// The card's own words name the wallet, who pays: an open question of the owner's, not judged here.
//   PORT=<first of four ports> (default: any free ones)   SHOTS=<directory for pictures and measurements>
//   CSS=<rules laid over the page's own>, SCREEN_FILE=<another outpostcard.mjs, main's say>: to see the check find a fault
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import { devnetLane } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const LANE = devnetLane('1', { extra: ['FileOutpost'] });
const SHOTS = process.env.SHOTS ?? null, CARD = '#panel #hp-outpost';
const VIEWS = [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]].flatMap(v => ['ja', 'en'].map(lang => [...v, lang]));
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
  unread: '[data-state="unknown"]', rows: '[data-state="ready"]', reasons: '[data-state="blocked"]', busy: '[data-act="outpost-scan"]:disabled',
  preview: '[data-act="outpost-send"]', 'preview-third': '[data-act="outpost-send"]', sent: '[data-outpost-sent]', pending: '[data-outpost-pending]', own: '[data-outpost-own="1"]', full: '[data-outpost-own="2"]',
};
/** Put one state in the page's store and draw it. */
async function put([state, lane]) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), { outpostCandidates } = await import('/frontier/screens/outpostcard.mjs'), { outpostCost } = await import('/frontier/fdevnet-outpost.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), reads: FS.provinceReads, citizen: FS.citizen, h: activeHolding(FS), busy: FS.homeActionBusy };
  // (a home on the rim, far from the centre: the longest coordinates the card can name)
  const big = v => (typeof keep.h.stores[0].value === 'bigint' ? BigInt(v) : v), as = over => { const n = Object.create(Object.getPrototypeOf(keep.h), Object.getOwnPropertyDescriptors(keep.h)); for (const [k, value] of Object.entries(over)) Object.defineProperty(n, k, { value, enumerable: true, writable: true, configurable: true }); return n; };
  const home = as({ p: 128, q: -120, site: 11, order: 1, state: 2, tier: 2, stores: keep.h.stores.map(x => ({ ...x, value: big(9_000_000) })) });
  const own = (order, p, q, site) => as({ order, p, q, site, state: 2 }), signature = '5'.repeat(20) + 'KxWmQzTgHvNbRcPdYsJf'.repeat(3) + 'aBcDeFgH';
  Object.assign(FS, { devnetPlay: { lane }, localPlay: null, holdings: [home], citizen: { ...keep.citizen, slots: 0, holding: null }, season: { ...FS.season, endBell: 100_000, conquestParams: {} }, record: null, provinces: new Map(keep.provinces), provinceReads: new Map(), outpostPreview: null, homeActionBusy: state === 'busy' });
  const at = outpostCandidates(home), sites = (n, taken) => Array.from({ length: n }, (_, j) => ({ state: j < taken ? 1 : 0, faction: FS.citizen.faction }));
  const open = (i, n, taken, over = {}) => { const { p, q } = at[i], first = [...keep.provinces.values()].find(e => e?.province); FS.provinces.set(`${p},${q}`, { ...first, province: { ...first.province, p, q, siteCount: n, siteMirror: sites(n, taken), conquest: [], ...over } }); };
  if (state === 'rows' || state === 'busy') { open(0, 12, 0); open(1, 12, 11, { siteMirror: sites(12, 11).map(x => ({ ...x, faction: 99 })) }); open(2, 6, 6); FS.provinceReads.set(`${at[3].p},${at[3].q}`, { state: 'missing' }); open(4, 12, 11); }
  // (each reason the card can give, one home at a time would hide the others: the longest of the province's own and of the citizen's)
  if (state === 'reasons') { for (let i = 0; i < 8; i++) open(i, 12, 0); FS.citizen = { ...FS.citizen, slots: 4 }; }
  if (state.startsWith('preview')) FS.outpostPreview = { step: 'preview', target: { p: at[0].p, q: at[0].q, site: 11 }, slot: state === 'preview' ? 2 : 3, cost: outpostCost({ holdingRent: 7152640n }), settler: state === 'preview' ? [800, 800, 400, 0, 0, 200, 0, 0] : [12_800, 12_800, 12_400, 11_000, 10_000, 12_200, 10_100, 10_100], wallet: 'w', at: Date.now() };
  if (state === 'sent') { FS.outpostPreview = { step: 'sent', target: { p: at[0].p, q: at[0].q, site: 11 }, signature }; FS.citizen = { ...FS.citizen, slots: 1 }; }
  if (state === 'pending') FS.citizen = { ...FS.citizen, slots: 2 };
  if (state === 'preview-third' || state === 'own') FS.holdings = [home, own(2, 127, -119, 11)];
  if (state === 'full') FS.holdings = [home, own(2, 127, -119, 11), own(3, 126, -118, 10)];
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
  // (the stores' table above can push the sheet sideways while its store is full: another card's fault, kept in the log only)
  const sideways = box.scrollWidth > box.clientWidth + 1 ? `${box.scrollWidth} > ${box.clientWidth}` : null, ledger = !!box.querySelector('.ledger-full .ledger-land');
  if (sideways && !ledger) out.push(`the sheet scrolls sideways: ${sideways}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.right + .5) out.push(`out of the sheet: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length < 40 && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) out.push(`a word on two lines: ${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 12)))}`);
  for (const e of all) {
    if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)}`);
    if (e.matches('.blocked') && e.getClientRects().length > 1) out.push(`a frame in ${e.getClientRects().length} pieces: ${say(e.textContent)}`);
  }
  for (const li of card.querySelectorAll('li')) for (const m of li.innerText.matchAll(/(?:村の場所|Village site) \d+/g)) { const n = nodes.find(x => li.contains(x) && x.data.includes(m[0])); if (n && new Set(rects(n).map(r => Math.round(r.top / 6))).size > 1) out.push(`a site apart from its number: ${m[0]}`); }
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
  return { out: [...new Set(out)], sideways, keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.getAttribute('aria-label') || k.textContent), Math.round(r.left - B.left), Math.round(r.top - card.getBoundingClientRect().top), Math.round(r.width), Math.round(r.height)]; }), words: [...new Set(nodes.filter(n => !n.parentElement.closest(':disabled')).map(n => n.data.replace(/\s+/g, ' ').trim().slice(0, 50)))], text: card.innerText };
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
    for (const r of g.getClientRects()) if (r.width > 1 && r.top >= B.top + 24 && r.bottom <= B.bottom - 48 && document.elementFromPoint(r.x + r.width / 2, r.bottom + 40)?.closest('#panel') && document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2)[0]?.closest(sel)) out.push({ t: n.data.replace(/\s+/g, ' ').trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(e).color });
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
    return { t: b.t, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

describe('the outpost card', { concurrency: 4 }, () => { for (const [i, [name, width, height, min, lang]] of VIEWS.entries()) test(`${name}, ${lang}`, { timeout: 90_000 }, async () => {
  const s = srv[i], phone = name === 'phone', scale = phone ? 2 : 1, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, s.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(8_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [], seen = new Set();
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/screens/outpostcard.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(portOf(s))}/frontier/index.html`, { timeout: 30_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    // (the held reads below end in a passing "could not reach" note, and the turn's card comes and goes: neither is the card's)
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#feed, #mile-banner, .banner.error { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    if (process.env.CSS) await page.evaluate(css => { const x = new CSSStyleSheet(); x.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; }, process.env.CSS);
    const press = async q => { const k = page.locator(q).first(); await k.scrollIntoViewIfNeeded(); await (phone ? k.tap() : k.click()); };
    await page.locator('[data-tab="holding"]:visible').first().click();
    await page.locator('#panel #hp-build').waitFor({ state: 'attached' });
    // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state)
    const reads = u => /^\/(h|gw)\//.test(u.pathname), hold = () => {};
    await page.route(reads, hold); await page.waitForTimeout(300);
    const look = async (label, state) => {
      let m = null; const sign = `${CARD} ${STATES[state]}`;
      // (an answer still on its way when the reads were held may be drawn over the state: put again until it stands)
      for (let i = 0; i < 6 && !m; i++) { await page.evaluate(put, [state, LANE]); if (await page.locator(sign).count()) m = await page.evaluate(measure, [CARD, min]); if (m && !await page.locator(sign).count()) m = null; }
      assert.ok(m, `${label}: ${sign} is not on the screen: ${m ? '' : await page.evaluate(q => document.querySelector(q)?.innerText, CARD)}`);
      m.contrast = []; log[label] = m;
      // (a word already read in this view, on the same ground, is not read again)
      const read = () => m.words.every(x => seen.has(x));
      for (let i = 0, from = 0; i < 9 && (!i || !read()); i++) {
        const w = await page.evaluate(inkNow, [CARD, from]), png = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${label}${i ? `-${i}` : ''}.png` } : {});
        const fresh = w.boxes.filter(b => !seen.has(b.t)); if (fresh.length) m.contrast.push(...await contrast(blank, png, fresh, scale)); for (const b of fresh) seen.add(b.t); if (!w.more) break; from += w.step;
      }
      const unread = m.words.filter(x => !seen.has(x)); if (unread.length) faults.push(`${label}: not read in any picture: ${unread.join(' / ')}`);
      for (const x of m.out) faults.push(`${label}: ${x}`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${label}: contrast ${c.ratio}: ${c.t}`);
    };
    if (phone) { await look('as-the-sheet-opens', 'unread'); for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
    for (const state of Object.keys(STATES)) await look(state, state);
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));

    // "Cancel" puts the preview away; no press of this check sends anything
    await page.evaluate(put, ['preview', LANE]); await press(`${CARD} [data-act="outpost-cancel"]`);
    await page.locator(`${CARD} [data-step="preview"]`).waitFor({ state: 'detached' }); await page.locator(`${CARD} [data-outpost]`).first().waitFor({ state: 'attached' });
    assert.deepEqual(posts, []);

    assert.deepEqual(faults, []);
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
