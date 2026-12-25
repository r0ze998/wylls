// The wide village on the village screen is readable (p3-wideholding-phone-readability, 2026-12-25): the real game page on
// the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). The states of
// screens/wideholding.mjs are put in the page's own store and drawn by the page's own screen, every fold open. Measured at
// 390 x 844 and 1440 x 900, in both languages: nothing is cut, runs out of the sheet or lies over other words, no Japanese
// word is on two lines, words stand out from the paper, every key is large enough and clear of the bars; the stores table
// scrolls in its own box and says so. Then two keys are pressed. Muted; nothing is sent.
// KNOWN, NOT FIXED (files closed to this change): the research card (hud/research.mjs) has no rule that keeps a Japanese word
// whole, and the ordinary village's 「となりの」 (screens/holding-readable.screen.mjs): these are let through. So is 「はい」 of
// 「兵はいません」 / 「軍勢はいない」, which the browser's word list reads wrongly.
//   PORT=<port> (default: any free one)   SCREEN_FILE=<another wideholding.mjs to try instead: main's shows the faults>
//   SHOTS=<directory>   SHOT_STATES=<states to picture, by commas>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { devnetLane } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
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

/** state → what must be on the screen in it. */
const STATES = {
  captured: '.village-head.wide-village .wide-noexec', far: '.queue li:nth-child(4)', 'not-captured': '.wide-village .stamp-warn', ambiguous: '.wide-village .stamp-bad',
  acts: '#wide-acts form', preview: '[data-wide-act-step="preview"]', sent: '[data-wide-act-step="sent"]', result: '[data-wide-act-step="result"]',
  host: '#wide-host [data-act="wide-host-step"]', waiting: '#wide-host .wide-host-wait', research: '.village-research .research-list', armed: '.village-research .research-armed',
  unread: '.wide-inventory-status [data-act="me-retry"]',
};
const LANE = devnetLane('1', { extra: ['WideHarvest', 'WideBuild', 'WideTrain', 'WideMuster'] });
/** The research answer for nation `v` (as test/web-frontier-wide-research-page.test.mjs makes it). */
function research(v) {
  const wb = worldBytes({ era: 2, startBell: 10, first: { 0: 40, 1: 41 }, firstNations: { 0: 1 << v, 1: 1 << v }, known: { 0: 1 << v, 1: 1 << v, 2: 1 << v } });
  wb[18] = 2; new DataView(wb.buffer).setUint32(72, 42, true);
  const nations = Array.from({ length: 6 }, (_, f) => { const b = nationBytes(f, f === v ? { learned: { 0: 40, 1: 41, 2: 42 }, pledged: { 4: 1200 } } : {}); b[18] = 2; return decodeNationResearch(b); });
  return { schema: 'frontier-devnet-play-research-context-v1', bell: 80, context_slot: '1', research: { view: viewOf(decodeResearchWorld(wb), nations, v, { bell: 80 }), history: [] } };
}
async function put([state, lane, answers]) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), R = await import('/frontier/fdevnet-research.mjs');
  const own = (k, v) => Object.defineProperty(FS, k, { value: v, configurable: true, writable: true, enumerable: true });
  const big = state !== 'captured', p = big ? 4611686018427387000n : 129n, q = big ? -4611686018427380000n : 0n, me = FS.citizen.faction, now = Math.floor(FS.chain?.now?.() ?? 1_800_000_000);
  const names = ['Food', 'Wood', 'Stone', 'Ore', 'Gold', 'Science', 'Horses', 'Arms'], order = (await import('/frontier/resources.mjs')).RESOURCE_ORDER ?? names;
  const economy = { tier: big ? 2 : 1, state: 2, flags: 0, faction: me, order: 2, walls: big ? 1000 : 250, foundedTs: '1799990000', lastOwnerAction: '1800000000', shieldUntil: '1800090000', finalTs: '1799995000', foodShortfall: big ? '1234567' : '0', escrow: big ? '123456789' : '123', wallsCommittedBefore: '0',
    stores: order.map((r, i) => ({ resource: r, value: big ? '39999999' : String(1220000 - i * 90000), rate: big ? '1234567' : '30000', cap: big ? '40000000' : '6000000', t0: String(now - 60), frac: '0' })),
    production: order.map((_, i) => (big ? '1234567' : String(40000 - i * 5000))), upkeep: order.map(() => (big ? '1234567' : '0')),
    queue: [0, 1, 2, 3].map(i => ({ index: i, kind: 1, arg: i + 1, doneAt: String(1_800_003_600 + 86_400 * i), delta: '10000', inUse: big || i === 0 })),
    reserve: big ? [29_999, 12_345, 30_000, 8_800, 25_000, 9_999, 12_000, 7_777] : [400, 0, 0, 0, 0, 0, 100, 0], researchMask: { techs: 1, nation: me, rebased: true } };
  const who = 'Cq5tVwWmX8Zr3uYbN7eKdPfHs2LgJ9aRxTn4QoUiMhGv';
  const holding = { kind: 'WideHolding', wide: true, readOnly: true, executable: false, key: 'k', inventorySlot: 2, world: 'ab'.repeat(32), season: '4', p, q, ring: big ? 4611686018427387000n : 129n, site: 11, generation: 1, ownerCitizen: who, hostIdentity: big ? 1 : 0, openTransits: 0,
    capture: { address: who, slot: 412345678n, archiveSequence: 1234567n, postState: big ? 'at-or-after-transaction' : 'transaction', verification: 'captured-unverified' }, currentness: { capturedSlot: 412345678n, latestSlot: 412349999n, slotsBehind: 4321n, current: 'unverified', age: 'unknown' }, economy };
  const only = ['not-captured', 'ambiguous'].includes(state) ? state : null;
  FS.wideStatus = 'ready'; FS.wideError = null; FS.wideSelect = { inventorySlot: 2 }; FS.wideHoldings = { status: 'ready', context: null, slots: [{ inventorySlot: 2, status: only ?? 'captured-unverified', holding: only ? null : holding }] };
  own('localPlay', null); own('devnetPlay', null); own('wideActPreview', null); own('wideActProvince', null); Object.assign(FS.ui, { wideHost: null, wideHostSay: null, wideHostWhy: null, wideHostReady: null, researchArm: null });
  if (['acts', 'preview', 'sent', 'result'].includes(state)) own('devnetPlay', { lane });
  const act = { village: { p: String(p), q: String(q), site: 11 }, name: 'WideMuster', fields: { unit: 6, troops: 30_000, tile: 17 } };
  if (state === 'preview') own('wideActPreview', { ...act, step: 'preview', cost: { total: 23_501_960n, fee: 5_000n, deposit: 23_496_960n }, rosterNew: true, warn: ['WideProvinceLag'], province: { resolvedNext: 30 } });
  if (state === 'sent') own('wideActPreview', { ...act, step: 'sent', signature: `${who}${who}`, result: null });
  if (state === 'result') own('wideActPreview', { ...act, step: 'sent', signature: `${who}${who}`, result: { changed: true, reserve: [{ unit: 6, from: 30_000, to: 0 }], queue: { from: 1, to: 2 }, walls: { from: 250, to: 500 }, tier: { from: 1, to: 2 }, stores: order.slice(0, 4).map(resource => ({ resource, from: '39999999', to: '1234567' })) } });
  if (state === 'host' || state === 'waiting') own('localPlay', { wideLand: { targets: [] } });
  if (state === 'host') Object.assign(FS.ui, { wideHostSay: { kind: 'decision', rebuild: true, name: 'WideTrain', n: 100, ended: 'wiped', march: { phase: 'gone', to: { p: 130, q: -60 } } }, wideHostReady: 'rebuild' });
  if (state === 'waiting') Object.assign(FS.ui, { wideHostSay: { kind: 'wait', wait: 'march', cap: 2, march: { phase: 'stands', faction: me, troops: 1_000, to: { p: 130, q: -60 }, keep: { contender: me, holder: 6, progress: 3, required: 72 } } }, wideHost: { waiting: { reason: 'hold', hold: { required: 72, progress: 3 } } } });
  globalThis.__stop?.(); globalThis.__stop = null;
  if (state === 'research' || state === 'armed') { globalThis.__stop = R.installDevnetResearch({ dp: { relay: 'x', lane: { names: ['ResearchPledge', 'ResearchApply'] } }, nation: () => me, post: async () => answers[me] })?.stop; await new Promise(ok => setTimeout(ok, 50)); }
  if (state === 'armed') FS.ui.researchArm = { at: `${p},${q},11`, tech: 4, amount: 1_005 };
  if (state === 'unread') { FS.wideSelect = null; FS.wideHoldings = null; FS.wideStatus = 'error'; FS.wideError = { code: 'BadWideRecord' }; }
  FS.tab = 'holding'; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  for (const d of document.querySelectorAll('#panel-body details')) d.open = true;
  await new Promise(ok => requestAnimationFrame(ok));
}
/** What is wrong with the drawer as drawn, each line led by its card. */
function measure(min) {
  const box = document.querySelector('#panel-body [role="dialog"]') ?? document.getElementById('panel-body'), B = box.getBoundingClientRect(), out = [], broken = [];
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), where = e => { const c = e.closest('section, form, .village-read, .village-hosts'); return c?.id || c?.getAttribute('aria-labelledby') || c?.className || '-'; };
  const shown = e => e.checkVisibility() && !e.closest('.visually-hidden') && e.getClientRects().length;
  const nodes = []; { const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  const add = (e, t) => out.push(`[${where(e)}] ${t}`);
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (!n.parentElement.closest('.wide-ledger-scroll') && (r.left < B.left - .5 || r.right > B.right + .5)) add(n.parentElement, `out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) add(n.parentElement, `words over words: ${say(n.data)} / ${say(m.data)}`); });
  const all = [...box.querySelectorAll('*')].filter(shown);
  for (const e of all) if (!e.matches('.wide-ledger-scroll') && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') add(e, `cut: ${say(e.textContent)}`);
  const keys = all.filter(e => e.matches('button, summary, select, a[href], input:not([type="radio"]), .unit-pick'));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.getAttribute('aria-label') || k.textContent || k.name);
    if (r.width < min - .5 || r.height < min - .5) add(k, `a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    if (k.scrollWidth > k.clientWidth + 1) add(k, `words wider than the key: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) add(k, `${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && !o.contains(k) && !k.contains(o) && on(o.getBoundingClientRect())) add(k, `${name} over a key: ${say(o.textContent)}`);
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && /[\p{sc=Han}\p{sc=Hira}\p{sc=Kana}]/u.test(s.segment) && !n.parentElement.closest('.village-research') && !(s.segment === 'となり' && n.data.startsWith('戦いません。')) && !(s.segment === 'はい' && /^はい(ません|ない)/.test(n.data.slice(s.index))) && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`[${where(n.parentElement)}] ${s.segment} in ${say(n.data.slice(Math.max(0, s.index - 12)))}`);
  // a framed reason is one box: in pieces its frame runs through the words
  for (const e of all.filter(x => x.matches('.blocked'))) if (e.getClientRects().length > 1) add(e, `a frame in ${e.getClientRects().length} pieces: ${say(e.textContent)}`);
  // a picture beside its words, not alone on the line above them
  for (const ic of all.filter(e => e.matches('.ic') && e.parentElement.matches('li, p, span, .fold-sum'))) { const t = nodes.find(n => ic.parentElement.contains(n) && ic.compareDocumentPosition(n) & 4), a = ic.getBoundingClientRect(), b = t && rects(t)[0]; if (b && b.top >= a.bottom - 1) add(ic, `a picture alone above: ${say(t.data)}`); }
  for (const e of all.filter(x => x.matches('p, th, .br-main, button, summary, input, select, h3'))) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect(), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(at) && !at?.contains(e) && !at?.closest('.unit-pick')) add(e, `under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`);
  }
  // the stores table: what does not fit is reached by its own scroll, and the line that says so is there
  for (const t of box.querySelectorAll('.wide-ledger-scroll')) if (t.scrollWidth > t.clientWidth + 1) { const last = t.querySelector('tbody tr td:last-child'); t.scrollLeft = 1e6; if (last.getBoundingClientRect().right > t.getBoundingClientRect().right + 1) add(t, 'the last column cannot be reached'); t.scrollLeft = 0; if (!shown(box.querySelector('.wide-ledger-hint'))) add(t, 'nothing says that the table scrolls'); }
  // the words against the paper they lie on (WCAG 1.4.3); a key that is off is let through
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])), lum = c => c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  for (const n of nodes) { const e = n.parentElement; if (e.closest(':disabled')) continue;
    const under = []; for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x), c = rgba(s.backgroundColor); const g = [...s.backgroundImage.matchAll(/rgba?\([^)]*\)/g)].map(k => rgba(k[0])).filter(k => k[3] > .9); if (g.length) { under.push([...g.sort((a, b) => lum(a) - lum(b))[0].slice(0, 3), 1]); break; } if (c[3]) under.push(c); if (c[3] === 1) break; }
    const bg = under.reverse().reduce((b, c) => over(c, b), [255, 255, 255]), s = getComputedStyle(e), ink = over(rgba(s.color), bg), [a, b] = [lum(ink), lum(bg)].sort((x, y) => y - x), k = (a + .05) / (b + .05), px = parseFloat(s.fontSize);
    if (k < (px >= 24 || (px >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.5)) add(e, `faint, ${k.toFixed(2)}: ${say(n.data)}`);
    if (px < 11) add(e, `small, ${px} px: ${say(n.data)}`); }
  box.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.length, text: box.innerText };
}

const ANSWERS = Array.from({ length: 6 }, (_, v) => research(v));

describe('the wide village', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 240_000 }, async () => {
  const phone = min === 44, port = Number(new URL(srv.url).port), ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
    const page = await ctx.newPage(), errors = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
    if (process.env.SCREEN_FILE) await page.route('**/frontier/screens/wideholding.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-tab="holding"]:visible').first().click();
    await page.locator('#holding-title').waitFor({ state: 'attached', timeout: 20_000 });
    // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state. The
    //  banner that this world shows after a minute, "the view is behind", is another check's: banners-room)
    await page.route(u => /^\/(h|gw)\//.test(u.pathname), () => {}); await page.waitForTimeout(300);
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#stale-banner { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    const show = s => page.evaluate(put, [s, LANE, ANSWERS]);
    if (phone) { await show('captured'); log['captured, the sheet as it opens'] = await page.evaluate(measure, min); for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
    for (const [state, sign] of Object.entries(STATES)) {
      let m = null;
      for (let i = 0; i < 5 && !m; i++) { await show(state); if (await page.locator(`#panel ${sign}`).count()) m = await page.evaluate(measure, min); if (m && !await page.locator(`#panel ${sign}`).count()) m = null; }
      if (!m) { log[state] = 'NOT ON THE SCREEN'; continue; }
      log[state] = m;
      if (SHOTS && (process.env.SHOT_STATES ?? 'far,preview,waiting,armed').split(',').includes(state)) {
        const cards = await page.locator('#panel-body section.vcard').count();
        // (the page's own read may put the ordinary village back in between: then once more)
        for (let i = 0; i < cards; i++) for (let k = 0; k < 4; k++) { await show(state); await page.evaluate(n => document.querySelectorAll('#panel-body section.vcard')[n]?.scrollIntoView({ block: 'start' }), i); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-${i}.png` }); if (await page.locator(`#panel ${sign}`).count()) break; }
      }
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));
    assert.deepEqual(Object.entries(log).flatMap(([k, m]) => (m.out ? [...m.out, ...(lang === 'ja' ? m.broken : [])] : [m]).map(x => `${k}: ${x}`)), []);
    // (the orders of a devnet village say who pays, 「ウォレット」 / "wallet": an open question of the owner's, let through)
    for (const [k, m] of Object.entries(log)) if (!['acts', 'preview', 'sent', 'result'].includes(k)) assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, k);
    // the keys answer a press: a fold closes, the way back shows the ordinary village
    // (the page's own read may put the ordinary village back under the finger: put and pressed again until a press was taken)
    const press = async (q, told) => {
      for (let i = 0; i < 6; i++) {
        await show('captured'); const k = page.locator(q).first(), taken = await (phone ? k.tap({ timeout: 3000 }) : k.click({ timeout: 3000 })).then(() => true, () => false);
        if (taken && await page.waitForFunction(told, null, { timeout: 3000 }).then(() => true, () => false)) return true;
      }
      return false;
    };
    assert.ok(await press('[data-fold="wide-v-raw"] > summary', () => document.querySelector('[data-fold="wide-v-raw"]')?.open === false), 'a fold closes');
    assert.ok(await press('[data-act="wide-close"]', () => !!document.querySelector('#hp-muster') && !document.querySelector('.wide-village')), 'the way back shows the ordinary village');
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
