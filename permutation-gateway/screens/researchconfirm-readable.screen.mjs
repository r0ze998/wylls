// The research pledge's confirm is readable (p3-researchconfirm-phone-readability, 2026-12-25): the real game page on the
// fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). A row's 「差し出す」 is pressed for
// every one of the twelve techs, in the first home and in a wide village: on the desktop (1440 x 900) the confirm is the
// centred dialog hud/researchconfirm.mjs keeps the keys and the focus of, on the phone (390 x 844) it opens in the row.
// Measured in both languages as it stands after the press: nothing is cut, runs out or lies over other words, words stand
// out from the paper, keys are large enough, nothing of the page lies over the dialog. The dialog is then closed by each of
// its four ways (Cancel, ×, Escape, the backdrop) and the focus is back on the row. Muted; "sign" is never pressed.
// (screens/research-readable.screen.mjs, #943, checks the card the rows are in.)
// KNOWN, NOT FIXED HERE, on the phone only (each a `todo` below; the dialog of the desktop has neither):
//   - in Japanese a word can be broken over two lines (「差し出 / した」): people/leaders.css, the rule of #943;
//   - a row pressed near the foot of the sheet opens its two keys under the tab bar: the sheet has to be scrolled by hand.
//     The page loads hud/researchconfirm.mjs for a dialog alone, so the fix is in app.mjs renderDrawer.
//   PORT=<port> (default: any free one)   SHOTS=<directory>
//   TRY=<directory>: its files are served in place of web/frontier's of the same path (app.mjs, people/leaders.css, …)
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { viewOf } from '../src/frontier/world-research.mjs';
import { worldBytes, nationBytes } from '../test/research-fixtures.mjs';

const SHOTS = process.env.SHOTS ?? null;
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

/** The research answer of nation `v` in each era, its four techs open to it. From era 2 it holds its two world firsts. */
const ids = m => [...Array(12).keys()].filter(t => m & (1 << t));
function answer(v, era) {
  const known = (1 << (4 * (era - 1))) - 1, firsts = era === 1 ? 0 : era === 2 ? 0b110011 & known : 0b0011_0011;
  const at = m => Object.fromEntries(ids(m).map(t => [t, 40 + t])), by = m => Object.fromEntries(ids(m).map(t => [t, 1 << v]));
  const wb = worldBytes({ era, startBell: 10, first: at(firsts), firstNations: by(firsts), known: by(known) }); wb[18] = 2;
  for (let e = 2; e <= era; e++) new DataView(wb.buffer).setUint32(68 + 4 * (e - 1), 40 + e, true);
  const pledged = Object.fromEntries([0, 1, 2, 3].map(i => [4 * (era - 1) + i, [0, 77, 200, 299][i] * [1, 25, 60][era - 1]]));
  const nations = Array.from({ length: 6 }, (_, f) => { const b = nationBytes(f, f === v ? { learned: at(known), pledged } : {}); b[18] = 2; return decodeNationResearch(b); });
  return { schema: 'frontier-devnet-play-research-context-v1', bell: 80, context_slot: '1', research: { view: viewOf(decodeResearchWorld(wb), nations, v, { bell: 80 }), history: [] } };
}
const ANSWERS = Array.from({ length: 6 }, (_, v) => [1, 2, 3].map(e => answer(v, e)));

/** The village (the fixture's own, or a wide one as its screen reads it) with 39,999 science, and the era's answer. */
async function put([era, wide, all]) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), R = await import('/frontier/fdevnet-research.mjs'), { RESOURCE_ORDER: order } = await import('/frontier/resources.mjs');
  const me = FS.citizen.faction, now = Math.floor(FS.chain?.now?.() ?? 1_800_000_000), mask = { techs: (1 << (4 * (era - 1))) - 1, nation: me, rebased: era > 1 };
  const keep = globalThis.__keep ??= { holdings: FS.holdings };
  // (held there: the page's own read, every few seconds, would put the fixture's village back in the middle of a press)
  const hold = o => { for (const [k, value] of Object.entries(o)) Object.defineProperty(FS, k, { configurable: true, enumerable: true, get: () => value, set() {} }); };
  FS.ui = { ...(FS.ui ?? {}), researchArm: null };
  if (wide) {
    const p = 4611686018427387000n, q = -4611686018427380000n, owner = 'Cq5tVwWmX8Zr3uYbN7eKdPfHs2LgJ9aRxTn4QoUiMhGv', n8 = v => order.map(() => v);
    const economy = { tier: 2, state: 2, flags: 0, faction: me, order: 2, walls: 1000, foundedTs: '1799990000', lastOwnerAction: '1800000000', shieldUntil: '1800090000', finalTs: '1799995000', foodShortfall: '0', escrow: '123', wallsCommittedBefore: '0',
      stores: order.map(resource => ({ resource, value: '39999999', rate: '1234567', cap: '40000000', t0: String(now - 60), frac: '0' })), production: n8('1234567'), upkeep: n8('0'),
      queue: [0, 1, 2, 3].map(index => ({ index, kind: 1, arg: 1, doneAt: '1800003600', delta: '10000', inUse: false })), reserve: n8(0), researchMask: mask };
    const holding = { kind: 'WideHolding', wide: true, readOnly: true, executable: false, key: 'k', inventorySlot: 2, world: 'ab'.repeat(32), season: '4', p, q, ring: 4611686018427387000n, site: 11, generation: 1, ownerCitizen: owner, hostIdentity: 0, openTransits: 0,
      capture: { address: owner, slot: 412345678n, archiveSequence: 1234567n, postState: 'transaction', verification: 'captured-unverified' }, currentness: { capturedSlot: 412345678n, latestSlot: 412349999n, slotsBehind: 4321n, current: 'unverified', age: 'unknown' }, economy };
    hold({ wideStatus: 'ready', wideError: null, wideSelect: { inventorySlot: 2 }, wideHoldings: { status: 'ready', context: null, slots: [{ inventorySlot: 2, status: 'captured-unverified', holding }] } });
  } else {
    const h = globalThis.__home ??= activeHolding(FS), { researchMask: _, ...rest } = Object.getOwnPropertyDescriptors(h), n = Object.create(Object.getPrototypeOf(h), rest), big = v => (typeof h.stores[0].value === 'bigint' ? BigInt(v) : v);
    for (const [k, v] of Object.entries({ researchMask: mask, stores: h.stores.map(s => ({ ...s, value: big(39_999_000), cap: big(40_000_000) })) })) Object.defineProperty(n, k, { value: v, enumerable: true, writable: true, configurable: true });
    hold({ holdings: [n, ...keep.holdings.slice(1)] });
  }
  globalThis.__stop?.();
  globalThis.__stop = R.installDevnetResearch({ dp: { relay: 'x', lane: { names: ['ResearchPledge', 'ResearchApply'] } }, nation: () => me, post: async () => all[me][era - 1] })?.stop;
  await new Promise(ok => setTimeout(ok, 50));
  FS.tab = 'holding'; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}

/** What is wrong with the open confirm, as it stands. */
function measure([sel, min]) {
  const box = document.querySelector(sel), dlg = box.getAttribute('role') === 'dialog', B = box.getBoundingClientRect(), out = [], broken = [];
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60);
  const nodes = []; { const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility()) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  const words = nodes.flatMap(n => rects(n).map(r => [r, n])), keys = [...box.querySelectorAll('button')];
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (dlg && box.scrollHeight > box.clientHeight + 1) out.push('the dialog has to be scrolled');
  if (B.left < 0 || B.right > innerWidth || (dlg && (B.top < 0 || B.bottom > innerHeight))) out.push('off the screen');
  if (dlg && Math.abs((B.left + B.right) / 2 - innerWidth / 2) > 1) out.push('not centred');
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  const sizes = keys.map(k => {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.getAttribute('aria-label') || k.textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    if (k.scrollWidth > k.clientWidth + 1) out.push(`words wider than the key: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
    return [name, Math.round(r.width), Math.round(r.height)];
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data.slice(Math.max(0, s.index - 12)))}`);
  // the words against the paper they lie on (WCAG 1.4.3)
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])), lum = c => c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  let low = 99;
  for (const n of nodes) {
    const e = n.parentElement, ink = lum(rgba(getComputedStyle(e).color)), under = [];
    for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x), c = rgba(s.backgroundColor), g = [...s.backgroundImage.matchAll(/rgba?\([^)]*\)/g)].map(k => rgba(k[0])).filter(k => k[3] > .9);
      if (g.length) { under.push([...g.sort((a, b) => Math.abs(lum(a) - ink) - Math.abs(lum(b) - ink))[0].slice(0, 3), 1]); break; } if (c[3]) under.push(c); if (c[3] === 1) break; }
    const bg = under.reverse().reduce((b, c) => over(c, b), [255, 255, 255]), s = getComputedStyle(e), [a, b] = [lum(over(rgba(s.color), bg)), lum(bg)].sort((x, y) => y - x), k = (a + .05) / (b + .05);
    low = Math.min(low, k); if (k < 4.5) out.push(`faint, ${k.toFixed(2)}: ${say(n.data)}`);
    if (parseFloat(s.fontSize) < 11) out.push(`small, ${s.fontSize}: ${say(n.data)}`);
  }
  // every word and key as it stands after the press: on the screen, with nothing of the page over it
  const hidden = [];
  for (const [r, e] of [...words.map(([r, n]) => [r, n.parentElement]), ...keys.map(k => [k.getBoundingClientRect(), k])]) {
    const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    if (!at || !(e.contains(at) || (at.contains(e) && box.contains(at)) || at === box)) hidden.push(`${say(e.textContent)} under ${at?.id || at?.className || at?.tagName || 'the edge'}`);
  }
  // what of the page can still be pressed while the dialog is open: the top bar and the tabs stand above the backdrop
  const through = dlg ? [...document.querySelectorAll('button, a[href], input')].filter(k => !box.contains(k) && !k.closest('.topbar, .tabs') && k.checkVisibility()).filter(k => { const r = k.getBoundingClientRect(), at = r.width && document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return at && k.contains(at); }).map(k => say(k.getAttribute('aria-label') || k.textContent || k.id)) : [];
  return { out: [...new Set(out)], broken: [...new Set(broken)], hidden: [...new Set(hidden)], through, low: Math.round(low * 100) / 100, keys: sizes, box: [Math.round(B.width), Math.round(B.height)], text: box.innerText };
}

describe('the research pledge\'s confirm', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) for (const place of ['home', 'wide']) test(`${name}, ${lang}: ${place}`, { timeout: 600_000 }, async t => {
  const phone = min === 44, wide = place === 'wide', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
    ctx.setDefaultTimeout(10_000);
    const page = await ctx.newPage(), errors = [], posts = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'HEAD') posts.push(`${r.method()} ${new URL(r.url()).pathname}`); });
    if (process.env.TRY) for (const f of (await readdir(process.env.TRY, { recursive: true })).filter(f => /\.(css|mjs)$/.test(f))) await page.route(u => u.pathname === `/frontier/${f}`, async r => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: await readFile(`${process.env.TRY}/${f}`) }));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-tab="holding"]:visible').first().click();
    await page.locator('#holding-title').waitFor({ state: 'attached', timeout: 20_000 });
    const card = `#panel .village-research${wide ? '[data-wide]' : ':not([data-wide])'}`, armed = `${card} .research-armed`;
    if (phone) for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
    const close = [
      () => page.locator(`${armed} .actions [data-act="research-cancel"]`)[phone ? 'tap' : 'click'](),
      () => page.locator(`${armed} > .research-x`).click(),
      () => page.keyboard.press('Escape'),
      () => page.mouse.click(width / 2, 200),
    ];
    for (const era of [1, 2, 3]) for (let i = 0; i < 4; i++) {
      const tech = 4 * (era - 1) + i, row = `${card} [data-act="research-arm"][data-tech="${tech}"]:enabled`;
      await page.evaluate(put, [era, wide, ANSWERS]);
      await page.locator(row)[phone ? 'tap' : 'click']();
      await page.locator(`${armed}${phone ? ':not([role])' : '[role="dialog"]'}`).waitFor();
      if (!phone) await page.waitForFunction(q => document.activeElement?.matches(q), `${armed} .actions [data-act="research-cancel"]`);
      await page.waitForTimeout(100);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${place}-${tech}.png` });
      log[tech] = await page.evaluate(measure, [armed, min]);
      await close[phone ? 0 : i]();
      await page.locator(armed).waitFor({ state: 'detached' });
      if (!phone) await page.waitForFunction(q => document.activeElement?.matches(q), row);
      assert.ok(await page.locator(card).count(), 'the village is still open');
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${place}.json`, JSON.stringify(log, null, 1));
    const said = f => Object.entries(log).flatMap(([t, m]) => m[f].map(x => `${t}: ${x}`));
    assert.deepEqual([said('out'), said('through')], [[], []]);
    const known = async (say, todo, list) => (todo ? t.test(say, { todo }, () => assert.deepEqual(list, [])) : assert.deepEqual(list, [], say));
    await known('no word is broken over two lines', phone && lang === 'ja' && 'people/leaders.css, #943', said('broken'));
    await known('the confirm is on the screen after the press', phone && 'app.mjs renderDrawer: see the head of this file', said('hidden'));
    for (const m of Object.values(log)) assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
