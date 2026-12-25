// The village's research card is readable (p3-research-card-phone-readability, 2026-12-25): the real game page on the fixture
// server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). The card (hud/research.mjs
// villageResearchCard) is drawn by the page's own screens in both places that have it, the first home (screens/holding.mjs)
// and a wide village (screens/wideholding.mjs), from research records laid out as the program writes them. Measured at
// 390 x 844 and 1440 x 900, in both languages: nothing is cut, runs out of the card or lies over other words, no Japanese
// word is on two lines, words stand out from the paper, every key is large enough and can be brought clear of the bars.
// Then a row's key is pressed, and Cancel. Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   CSS_FILE=<people/leaders.css to try instead: main's shows the faults>
//   SHOTS=<directory>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { viewOf } from '../src/frontier/world-research.mjs';
import { worldBytes, nationBytes } from '../test/research-fixtures.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, browser;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding');
  browser = await chromium.launch(muted(NK.launchOptions(Number(new URL(srv.url).port)))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

const CARD = '#panel .village-research';
/** state → [the research records, what must be in the card, the techs the village has, wide villages only]. */
const STATES = {
  first: ['first', '[data-act="research-arm"]:enabled', 0], late: ['late', '[data-capped]', 0b110111], pending: ['late', '[data-act="research-apply"]', 0b1],
  all: ['all', '.research-pending', 0], none: ['none', '[data-in-village]', 0xfff], soon: ['soon', '[data-act="research-arm"]:disabled', 0], paused: ['paused', '.c-head + p, .c-head + p + p', 0],
  armed: ['late', '.research-armed', 0b1], unsure: ['late', '[data-not-final]', 0b1, true],
};
/** The research answers for nation `v`, one for each kind. */
function answers(v) {
  const ids = m => [...Array(12).keys()].filter(t => m & (1 << t));
  const make = ({ era, known, firsts, pledged = {}, bell = 80, startBell = 10, paused = false }) => {
    const at = m => Object.fromEntries(ids(m).map(t => [t, 40 + t])), by = m => Object.fromEntries(ids(m).map(t => [t, 1 << v]));
    const wb = worldBytes({ era, startBell, first: at(firsts), firstNations: by(firsts), known: by(known) }); wb[18] = 2;
    for (let e = 2; e <= era; e++) new DataView(wb.buffer).setUint32(68 + 4 * (e - 1), 40 + e, true);
    const nations = Array.from({ length: 6 }, (_, f) => { const b = nationBytes(f, f === v ? { learned: at(known), pledged } : {}); b[18] = 2; return decodeNationResearch(b); });
    const view = viewOf(decodeResearchWorld(wb), nations, v, { bell });
    return { schema: 'frontier-devnet-play-research-context-v1', bell, context_slot: '1', research: { view: paused ? { ...view, paused } : view, history: [] } };
  };
  return { first: make({ era: 1, known: 0, firsts: 0, pledged: { 0: 200 } }), late: make({ era: 3, known: 0b110111, firsts: 0b110011, pledged: { 6: 1200, 7: 999 } }),
    all: make({ era: 3, known: 0xfff, firsts: 0b1100110011 }), none: make({ era: 3, known: 0xfff, firsts: 0b1100110011 }), soon: make({ era: 1, known: 0, firsts: 0, bell: 3 }), paused: make({ era: 1, known: 0, firsts: 0, paused: true }) };
}
const ANSWERS = Array.from({ length: 6 }, (_, v) => answers(v));

async function put([state, wide, kind, techs, all]) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), R = await import('/frontier/fdevnet-research.mjs'), { RESOURCE_ORDER: order } = await import('/frontier/resources.mjs');
  const me = FS.citizen.faction, now = Math.floor(FS.chain?.now?.() ?? 1_800_000_000), mask = { techs, nation: me, rebased: state !== 'first' };
  const keep = globalThis.__keep ??= { holdings: FS.holdings };
  FS.holdings = keep.holdings; FS.wideSelect = null; FS.wideHoldings = null; FS.ui = { ...(FS.ui ?? {}), researchArm: null };
  let at;
  if (wide) {
    const p = 4611686018427387000n, q = -4611686018427380000n, owner = 'Cq5tVwWmX8Zr3uYbN7eKdPfHs2LgJ9aRxTn4QoUiMhGv', n8 = v => order.map(() => v);
    const economy = { tier: 2, state: state === 'unsure' ? 1 : 2, flags: 0, faction: me, order: 2, walls: 1000, foundedTs: '1799990000', lastOwnerAction: '1800000000', shieldUntil: '1800090000', finalTs: '1799995000', foodShortfall: '0', escrow: '123', wallsCommittedBefore: '0',
      stores: order.map(resource => ({ resource, value: '39999999', rate: '1234567', cap: '40000000', t0: String(now - 60), frac: '0' })), production: n8('1234567'), upkeep: n8('0'),
      queue: [0, 1, 2, 3].map(index => ({ index, kind: 1, arg: 1, doneAt: '1800003600', delta: '10000', inUse: false })), reserve: n8(0), researchMask: mask };
    const holding = { kind: 'WideHolding', wide: true, readOnly: true, executable: false, key: 'k', inventorySlot: 2, world: 'ab'.repeat(32), season: '4', p, q, ring: 4611686018427387000n, site: 11, generation: 1, ownerCitizen: owner, hostIdentity: 0, openTransits: 0,
      capture: { address: owner, slot: 412345678n, archiveSequence: 1234567n, postState: 'transaction', verification: 'captured-unverified' }, currentness: { capturedSlot: 412345678n, latestSlot: 412349999n, slotsBehind: 4321n, current: 'unverified', age: 'unknown' }, economy };
    FS.wideStatus = 'ready'; FS.wideError = null; FS.wideSelect = { inventorySlot: 2 }; FS.wideHoldings = { status: 'ready', context: null, slots: [{ inventorySlot: 2, status: 'captured-unverified', holding }] };
    at = `${p},${q},11`;
  } else {
    const h = activeHolding(FS), { researchMask: _, ...rest } = Object.getOwnPropertyDescriptors(h), n = Object.create(Object.getPrototypeOf(h), rest), big = v => (typeof h.stores[0].value === 'bigint' ? BigInt(v) : v);
    for (const [k, v] of Object.entries({ researchMask: mask, stores: h.stores.map(s => ({ ...s, value: big(39_999_000), cap: big(40_000_000) })) })) Object.defineProperty(n, k, { value: v, enumerable: true, writable: true, configurable: true });
    FS.holdings = [n, ...keep.holdings.slice(1)]; at = `${h.p},${h.q},${h.site}`;
  }
  globalThis.__stop?.();
  globalThis.__stop = R.installDevnetResearch({ dp: { relay: 'x', lane: { names: ['ResearchPledge', 'ResearchApply'] } }, nation: () => me, post: async () => all[me][kind] })?.stop;
  await new Promise(ok => setTimeout(ok, 50));
  if (state === 'armed') FS.ui.researchArm = { at, tech: 6, amount: 39_999 };
  FS.tab = 'holding'; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with the card (or its open dialog) as drawn. */
function measure([sel, min]) {
  const card = document.querySelector(sel), box = card.querySelector('[role="dialog"]') ?? card, panel = document.getElementById('panel-body'), B = box.getBoundingClientRect(), out = [], broken = [];
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), shown = e => e.checkVisibility() && !e.closest('.visually-hidden') && e.getClientRects().length;
  const nodes = []; { const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const e of [panel, box]) if (e.scrollWidth > e.clientWidth + 1) out.push(`scrolls sideways: ${e.scrollWidth} > ${e.clientWidth}`);
  if (B.left < -.5 || B.right > innerWidth + .5) out.push('the card runs off the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the card: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  const all = [...box.querySelectorAll('*')].filter(shown), keys = all.filter(e => e.matches('button'));
  for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  for (const k of keys) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.getAttribute('aria-label') || k.textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    if (k.scrollWidth > k.clientWidth + 1) out.push(`words wider than the key: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data.slice(Math.max(0, s.index - 12)))}`);
  // the words against the paper they lie on (WCAG 1.4.3); a key that is off is let through
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])), lum = c => c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  for (const n of nodes) { const e = n.parentElement; if (e.closest(':disabled')) continue;
    const under = []; for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x), c = rgba(s.backgroundColor), g = [...s.backgroundImage.matchAll(/rgba?\([^)]*\)/g)].map(k => rgba(k[0])).filter(k => k[3] > .9), ink = lum(rgba(s.color));
      if (g.length) { under.push([...g.sort((a, b) => Math.abs(lum(a) - ink) - Math.abs(lum(b) - ink))[0].slice(0, 3), 1]); break; } if (c[3]) under.push(c); if (c[3] === 1) break; }
    const bg = under.reverse().reduce((b, c) => over(c, b), [255, 255, 255]), s = getComputedStyle(e), [a, b] = [lum(over(rgba(s.color), bg)), lum(bg)].sort((x, y) => y - x), k = (a + .05) / (b + .05);
    if (k < 4.5) out.push(`faint, ${k.toFixed(2)}: ${say(n.data)}`);
    if (parseFloat(s.fontSize) < 11) out.push(`small, ${s.fontSize}: ${say(n.data)}`); }
  for (const e of all.filter(x => x.matches('p, li > span, button, h3, h4'))) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect(), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`);
  }
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.length, text: box.innerText };
}

describe('the research card', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) for (const place of ['home', 'wide']) test(`${name}, ${lang}: ${place}`, { timeout: 120_000 }, async () => {
  const phone = min === 44, wide = place === 'wide', port = Number(new URL(srv.url).port), ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
    const page = await ctx.newPage(), errors = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
    if (process.env.CSS_FILE) await page.route('**/frontier/people/leaders.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(process.env.CSS_FILE) }));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-tab="holding"]:visible').first().click();
    await page.locator('#holding-title').waitFor({ state: 'attached', timeout: 20_000 });
    const mine = `${CARD}${wide ? '[data-wide]' : ':not([data-wide])'}`;
    const show = s => page.evaluate(put, [s, wide, STATES[s][0], STATES[s][2], ANSWERS]);
    // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state)
    await page.route(u => /^\/(h|gw)\//.test(u.pathname), () => {}); await page.waitForTimeout(300);
    // (a read that was under way may put the fixture's village back: then once more)
    // (the mouse goes into the corner first: it stays where the sheet's handle was pressed, and with some fonts a key came to lie there, in its colours for a pointer)
    const look = async s => { await page.mouse.move(0, 0); for (let i = 0; i < 5; i++) { await show(s); const on = `${mine}:has(${STATES[s][1]})`; if (!await page.locator(on).count()) continue; const m = await page.evaluate(measure, [mine, min]).catch(() => null); if (m && await page.locator(on).count()) return m; } return { out: ['NOT ON THE SCREEN'], broken: [], keys: 0, text: '' }; };
    if (phone) { log['late, the sheet as it opens'] = await look('late'); for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
    for (const [state, [,,, wideOnly]] of Object.entries(STATES)) if (wide || !wideOnly) {
      log[state] = await look(state);
      if (SHOTS) { await show(state); await page.evaluate(q => document.querySelector(q)?.scrollIntoView({ block: 'start' }), mine); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${place}-${state}.png` }); }
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${place}.json`, JSON.stringify(log, null, 1));
    assert.deepEqual(Object.entries(log).flatMap(([k, m]) => [...m.out, ...(lang === 'ja' ? m.broken : [])].map(x => `${k}: ${x}`)), []);
    for (const [k, m] of Object.entries(log)) assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, k);
    // a row's key opens its confirm (a dialog on the desktop), Cancel closes it: nothing is given
    const press = async q => { const k = page.locator(`${mine} ${q}`).first(); await (phone ? k.tap() : k.click()); };
    await show('first'); await press('[data-act="research-arm"]:enabled');
    await page.locator(`${mine} .research-armed${phone ? ':not([role])' : '[role="dialog"]'}`).waitFor({ timeout: 10_000 });
    await press('.actions [data-act="research-cancel"]');
    await page.locator(`${mine} .research-armed`).waitFor({ state: 'detached', timeout: 10_000 });
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
