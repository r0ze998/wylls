// The conquest screen is readable (p3-conquest-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). Every state of screens/conquest.mjs (the record
// of the nations, the keeps in reach, the keep's card, the outpost) is put in the page's own store and drawn by the page's
// own screen. Measured in the browser at 390 x 844 (the sheet half open and full) and 1440 x 900, in both languages:
// nothing is cut, runs out of its box or lies over other words, every key is large enough, and every line and key can be
// brought clear of the bars around it. Muted; nothing is sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   NO_CSS=1 (without conquest-readable.css: the faults it mends)
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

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

/** state → what must be on the screen in it (selectors of the page's own markup), so that no state is measured in name only. */
const STATES = {
  scores: ['.conquest-scores tbody tr:nth-child(6)', '.conquest-scores .tag', '[data-act="cq-refresh"]'], limit: ['.conquest-season-clock'], final: ['.conquest-season-clock.muted', '.conquest-scores'],
  loading: ['[data-act="cq-refresh"][disabled]', '.conquest-reach > .muted'], error: ['.conquest-standings > .muted', '.conquest-reach > .muted'],
  reach: ['.kr-rows > .kr-row:nth-child(3)'], defend: ['.kr-defend-go[data-act="cq-march"]', '.kr-defend-go[data-act="goto"]', '[data-keep-defend-far]'], held: ['[data-keep-held]:not([data-keep-wide])', '[data-keep-wide]'],
  waits: ['.conquest-reach .kh-wait-stamina'],
  'keep-none': ['.conquest-panel > .muted'], 'keep-unread': ['.conquest-keep > .muted'], 'keep-heartland': ['.kp-state-safe'], 'keep-protected': ['.kp-state-safe'],
  'keep-foe': ['.kp-go:nth-child(2)', '.kp-contest progress', '.kp-h-taken .kh-copy', '.kp-h-contest'], 'keep-far': ['.kp-orders .blocked [data-act="tab"]'], 'keep-mine': ['.kp-mine .kp-go', '.kp-h-taken .kh-copy'],
  'keep-here': ['.kp-here'], 'keep-waits': ['.kp-orders .kh-wait', '.kp-orders [data-tab="hosts"]'], 'keep-no-host': ['.kp-orders [data-act="next-army"]'], 'keep-marches': ['.kp-marches [data-act="keep-track"]'],
  outpost: ['.conquest-outpost [data-act="cq-outpost"]'], 'outpost-blocked': ['.conquest-outpost .blocked'],
};
/** Put one state in the page's store, in the shapes the controller writes, and draw it. */
async function put(state) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs');
  const { NO_END_BELL } = await import('/frontier/clock.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), marches: FS.marches, season: FS.season };
  FS.sample = false; FS.compose = null; FS.explore = null; FS.hand = null; FS.holdings = keep.holdings; FS.marches = []; FS.provinces = new Map(keep.provinces);
  const h = activeHolding(FS), key = `${h.p},${h.q}`, home = keep.provinces.get(key), bell = FS.nowBell, me = FS.citizen.faction, foe = (me + 1) % 6, foe2 = (me + 4) % 6;
  FS.season = { ...keep.season, programVersion: 3, endBell: state === 'limit' ? bell + 900 : state === 'final' ? bell - 1 : NO_END_BELL, conquestParams: { keepBells: 72, continuous: state === 'limit' || state === 'final' ? 0 : 1 } };
  const stand = home.province.entries.find(e => e.unit === 0 && e.state === 1), own = e => (BigInt(e.id) >> 32n) === (BigInt(stand.id) >> 32n), rest = home.province.entries.filter(e => !own(e)), base = BigInt(stand.id) + 100n;
  const hosts = list => FS.provinces.set(key, { ...home, province: { ...home.province, resolvedNext: bell, entries: [...rest, ...list] } });
  const host = (n, o) => ({ ...stand, id: base + BigInt(n), staminaValue: 120, staminaBell: bell, readyBell: bell, ...o });
  const ready = [host(1, { unit: 0, troops: 486000 }), host(2, { unit: 5, troops: 29999000 })];
  hosts(ready);
  const K = { p: h.p, q: h.q, tile: 30, holder: foe, troops: 29999, heartland: false, consolidatedUntil: 0, contender: null, progress: 0, requiredBells: 72, asOfBell: bell };
  const sig = '5h3kQ9mZr1yXw8bTn4cVf7sLd2gHj6pAeUuRtYiKoPzWqMxNvBcDsFgHjK3QwErTyUiAp';
  const history = { holder: foe, asOf: bell, holders: [{ holder: foe2, since: 0 }, { holder: foe, since: bell - 20 }], contests: [{ contender: foe, from: bell - 38, to: bell - 20, progress: 18, outcome: 'taken' }, { contender: me, from: bell - 16, to: bell - 9, progress: 7, outcome: 'broken' }, { contender: me, from: bell - 6, to: null, progress: 6, outcome: 'running' }],
    captures: [{ bell: bell - 20, from: foe2, to: foe, troops: 12345, sig, seq: 7 }] };
  const table = { metric: 'province-bells', bell, rows: [1284, 977, 977, 1284, 310, 42].map((provinces, faction) => ({ faction, provinces, provinceBells: String(7400000 - faction * 610000) })) };
  const route = (hexes, provinces, secs) => ({ hexes, provinces: Array.from({ length: provinces }, (_, i) => i), secs }), from = { host: String(base + 2n), unit: 5, troops: 29999000 };
  const row = (p, q, holder, r, more = {}) => ({ p, q, tile: 26, holder, troops: 29999, route: r, origin: from, ...more });
  const reach = (rows, more = {}) => ({ key: 'test', ok: true, home: false, unreachable: [], rows, ...more });
  const cq = FS.conquest = { status: 'ready', control: null, keeps: new Map(), history: new Map(), events: [], standings: table, final: table, reach: reach([]), outpost: null };
  FS.selected = null;
  if (state === 'loading') { cq.status = 'loading'; cq.standings = null; cq.reach = null; }
  if (state === 'error') { cq.status = 'error'; cq.standings = null; cq.reach = { ok: false, code: 'NoKernel' }; }
  if (state === 'reach') cq.reach = reach([row(-12, 23, foe, route(12, 3, 1440)), row(4, -1, foe2, route(1, 1, 120)), ...[0, 1, 2, 3, 4, 5].filter(f => f !== me).map((f, i) => row(20 + i, -11, f, route(44, 4, 5280)))]);
  if (state === 'defend') { cq.reach = reach([row(-12, 23, me, route(12, 3, 1440), { defend: true }), row(5, -3, me, route(19, 4, 2460), { defend: true, origin: null })]);
    cq.events = [{ kind: 'keep_contest', p: 14, q: -23, from: me, to: foe, bell: bell - 9, seq: 3 }]; cq.keeps.set('14,-23', { ...K, p: 14, q: -23, holder: me, contender: foe, progress: 9 }); }
  if (state === 'held') { cq.reach = reach([row(h.p, h.q, foe, route(3, 1, 360), { tile: stand.tile })]); FS.marches = [{ expedition: { stage: 'settled', fate: 'stays', dest: { p: -120, q: 233, tile: 4 }, hold: { progress: 31, required: 72 } } }]; }
  const tired = [host(1, { unit: 0, troops: 486000, staminaValue: 3 }), host(2, { unit: 5, troops: 29999000, staminaValue: 3 })];
  if (state === 'waits') { hosts(tired); cq.reach = reach([], { home: true }); }
  if (state.startsWith('keep-') && state !== 'keep-none') {
    FS.selected = { p: K.p, q: K.q, idx: K.tile };
    const k = { 'keep-heartland': { heartland: true }, 'keep-protected': { consolidatedUntil: bell + 60 }, 'keep-foe': { contender: me, progress: 6 }, 'keep-mine': { holder: me, contender: foe, progress: 44 }, 'keep-here': { tile: stand.tile, contender: me, progress: 6 } }[state] ?? {};
    if (state !== 'keep-unread') { cq.keeps.set(key, { ...K, ...k }); if (state === 'keep-foe' || state === 'keep-mine') cq.history.set(key, { ...history, holder: k.holder ?? K.holder }); }
    if (state === 'keep-far') cq.reach = reach([], { unreachable: [key] });
    if (state === 'keep-waits') hosts(tired);
    if (state === 'keep-no-host') hosts([]);
    if (state === 'keep-marches') { const m = (n, tile) => ({ ...keep.marches[0], entry: null, transit: { ...keep.marches[0]?.transit, hostId: base + BigInt(n), arriveBell: bell + 3 }, dest: { p: K.p, q: K.q, ...(tile === null ? {} : { tile }) } }); FS.marches = [m(2, K.tile), m(1, null)]; }
  }
  const { renderOutpost } = await import('/frontier/screens/conquest.mjs');
  FS.tab = 'territory'; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  document.querySelector('.conquest-outpost')?.remove();
  if (state.startsWith('outpost')) {
    // (the outpost's part stands in the inspector of a free site only: its own markup is drawn here, under the panel's rules)
    cq.outpost = state === 'outpost' ? { eligible: true, pending: false, cost: [1200, 1200, 800, 400, 0, 400, 0, 0], target: null } : { eligible: false, pending: false, reason: document.documentElement.lang === 'ja' ? 'この州は、あなたの国の土地から離れています。先に近くの州へ進んでください。' : 'This province is too far from your nation. Advance to a nearer province first.', target: null };
    document.querySelector('.conquest-panel')?.insertAdjacentHTML('afterbegin', String(renderOutpost(FS, { p: h.p, q: h.q, site: 3 })));
  }
}
/** What is wrong with the conquest screen as drawn: keys under `min` px; Japanese and English words broken over two lines apart. */
function measure([min, sel]) {
  const root = document.querySelector(sel); if (!root) return null;   // (the page drew something else in between: put again)
  const box = root.closest('#panel-body') ?? root.parentElement, B = box.getBoundingClientRect(), out = [];
  const all = sel => [...root.querySelectorAll(sel)], say = s => s.replace(/\s+/g, ' ').trim().slice(0, 50), hid = e => !!e.closest('.visually-hidden');
  const nodes = []; { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of all('*')) if (!hid(e) && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  // (words cut by an ancestor that hides what runs over, where the ancestor itself does not scroll)
  for (const [r, n] of words) for (let e = n.parentElement; e && e !== root; e = e.parentElement) { const c = e.getBoundingClientRect(); if (getComputedStyle(e).overflowX !== 'visible' && (r.right > c.right + .5 || r.left < c.left - .5)) out.push(`cut by ${e.className}: ${say(n.data)}`); }
  const keys = all('button').filter(k => k.getBoundingClientRect().width);
  for (const k of keys) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.textContent) || k.nodeName;
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  for (const e of all('p, li, tr, h3, h4, h5, dd, button').filter(x => x.getBoundingClientRect().width)) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  box.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: root.innerText };
}

describe('the conquest screen', { concurrency: 6 }, () => { 
for (const [name, width, height, min, full] of [['phone', 390, 844, 44, false], ['phone-full', 390, 844, 44, true], ['desktop', 1440, 900, 24, false]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every state of the conquest screen can be read, every key pressed`, async () => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.NO_CSS) await page.route('**/conquest-readable.css*', r => r.fulfill({ contentType: 'text/css', body: '' }));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      await page.locator('[data-tab="holding"]:visible').first().click();
      await page.waitForTimeout(500);
      const h = page.locator('[data-sheet-handle]');
      // (the sheet settles between two presses of its handle: each press waits for what the one before it did)
      const sheet = () => page.locator('#panel').getAttribute('data-sheet');
      for (let i = 0; full && i < 4 && await sheet() !== 'full'; i++) { const was = await sheet(); await h.click(); await page.waitForFunction(w => document.getElementById('panel').dataset.sheet !== w, was, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(500); }
      if (full) assert.equal(await sheet(), 'full');
      for (const [state, signs] of Object.entries(STATES)) {
        // (the page reads its records again on its own time and may draw them over the state: put again until it stands)
        const stands = async () => { for (const s of signs) if (!await page.locator(`#panel ${s}`).count()) return s; return null; };
        let m = null, missing = null;
        for (let i = 0; i < 5 && !m; i++) { await page.evaluate(put, state); missing = await stands(); if (!missing) m = await page.evaluate(measure, [min, '#panel .conquest-panel']); if (m && (missing = await stands())) m = null; }
        if (!m && SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-MISSING.png` });
        assert.ok(m, `${state}: ${missing} is not on the screen`);
        log[state] = m; found.push(...m.out.map(x => `${state}: ${x}`)); broken.push(...m.broken.map(x => `${state}: ${x}`));
        if (SHOTS) {
          if (!/^(scores|limit|final|loading|error|outpost)/.test(state)) await page.evaluate(k => document.querySelector(k ? '.conquest-keep, .conquest-panel > .muted' : '.conquest-reach')?.scrollIntoView({ block: 'start' }), state.startsWith('keep'));
          await page.waitForTimeout(150); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}.png` });
        }
      }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, broken, log }, null, 1));
      assert.deepEqual(found, []);
      assert.deepEqual(broken, []);
      assert.deepEqual(errors, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
}
// the same record on the spectator's page: in the sheet on a phone, in the corner plate on the desktop
for (const [name, width, height, min, sel] of [['phone', 390, 844, 44, '#panel-body .conquest-standings'], ['desktop', 1440, 900, 24, '.plate-watch .conquest-standings']]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: the spectator's record of the nations can be read`, async () => {
    const ctx = await browser.newContext({ viewport: { width, height }, ...(min === 44 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.NO_CSS) await page.route('**/conquest-readable.css*', r => r.fulfill({ contentType: 'text/css', body: '' }));
      await page.goto(`${NK.pageBase(port)}/frontier/spectate.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? ''), null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      let m = null;
      for (let i = 0; i < 5 && !m; i++) {
        await page.evaluate(async () => {
          const { FS, invalidate } = await import('/frontier/fstate.mjs'), { NO_END_BELL } = await import('/frontier/clock.mjs');
          FS.sample = false; FS.season = { ...FS.season, programVersion: 3, endBell: NO_END_BELL, conquestParams: { keepBells: 72, continuous: 1 } };
          FS.conquest = { status: 'ready', control: null, keeps: new Map(), history: new Map(), events: [], final: null, standings: { metric: 'province-bells', bell: FS.nowBell, rows: [128, 97, 97, 128, 31, 4].map((provinces, faction) => ({ faction, provinces, provinceBells: String(74000 - faction * 6100) })) } };
          invalidate('panel', 'rail'); await new Promise(ok => setTimeout(ok, 300));
        });
        // (as a person does: the fold is opened on a phone; on the desktop the drawer over the plate is closed)
        await page.evaluate(q => { for (let d = document.querySelector(q)?.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; }, sel);
        if (min !== 44 && await page.locator('#panel [data-act="drawer-close"]:visible').count()) await page.locator('#panel [data-act="drawer-close"]').click();
        await page.waitForTimeout(500);
        if (await page.locator(`${sel} .conquest-scores tr:nth-child(6)`).count()) m = await page.evaluate(measure, [min, sel]);
      }
      assert.ok(m, 'the record is not on the screen');
      if (SHOTS) { await page.evaluate(s => document.querySelector(`${s} .conquest-scores`).scrollIntoView({ block: 'center' }), sel); await page.screenshot({ path: `${SHOTS}/spectate-${name}-${lang}.png` }); }
      assert.deepEqual(m.out, []);
      assert.deepEqual(m.broken, []);
      assert.deepEqual(errors, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
