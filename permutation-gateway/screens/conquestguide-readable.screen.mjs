// The conquest world's guide is readable (p3-conquestguide-phone-readability, 2026-12-25): the real game page on the fixture
// server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). Every step of screens/conquestguide.mjs, and
// the main ways it can stand, is put in the page's own store and drawn by the page: the card with the eight steps. Measured
// in the browser at 390 x 844 (the sheet half open and full) and 1440 x 900, in both languages: nothing is cut, runs out of
// its box or lies over other words, every key is large enough, and every line and key can be brought clear of the bars
// around it. Muted; nothing is sent.
// Japanese words broken over two lines are listed (test output) and must be none under WANTED, the rule that mends them; it
// waits for a stylesheet this work could not touch (reports/p3-conquestguide-phone-readability-1225.md).
//   PORT=<port> (default: any free one)   SHOTS=<directory>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { still } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const WANTED = ':lang(ja) .onboarding { word-break: auto-phrase; }';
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

/** state → the step it must be on and its press ("step act pop|tab"), so that no state is measured in name only. */
const STATES = {
  village: 'village join-open', train: 'train cg-go train', 'train-camp': 'train cg-go train', muster: 'muster cg-go muster', 'muster-waits': 'muster cg-go build', 'muster-past': 'muster harvest', 'muster-due': 'muster cg-go muster',
  forming: 'muster', 'camp-good': 'camp ob-go', 'camp-poor': 'camp cg-go train', 'camp-full': 'camp practice-open', 'camp-far': 'camp practice-open', 'camp-none': 'camp cg-go march', 'camp-waits': 'camp tab hosts', 'camp-nofight': 'camp',
  build: 'build cg-go build', 'build-due': 'build cg-go build', march: 'march cg-go keeps', 'march-poor': 'march cg-go train', 'march-far': 'march cg-go march', 'march-closed': 'march cg-go train', 'march-back': 'march',
  'march-sealed': 'march tab marches', 'march-out': 'march tab marches', 'march-lost': 'march cg-go', hold: 'hold goto', 'hold-count': 'hold goto', taken: 'done cg-go', 'taken-limit': 'done cg-go',
};
/** Put one state in the page's store, in the shapes the controller writes, and draw the guide. → "step act pop", its words. */
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { NO_END_BELL } = await import('/frontier/clock.mjs'), G = await import('/frontier/screens/conquestguide.mjs'), { FLAG } = await import('/frontier/onboarding.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), marches: FS.marches, season: FS.season, citizen: FS.citizen, ui: FS.ui };
  const h0 = keep.holdings[0], key = `${h0.p},${h0.q}`, home = keep.provinces.get(key), bell = FS.nowBell, now = FS.chain.now(), me = keep.citizen.faction, foe = (me + 1) % 6, foe2 = (me + 4) % 6;
  FS.sample = false; FS.localPlay = null; FS.localMarch = null; FS.compose = null; FS.explore = null; FS.hand = null; FS.report = null; FS.selected = null; FS.orders = []; FS.ownClashes = []; FS.marches = []; FS.homeGrant = null;
  FS.season = { ...keep.season, programVersion: 3, endBell: state === 'taken-limit' ? bell + 900 : NO_END_BELL, conquestParams: { keepBells: 72, continuous: state === 'taken-limit' ? 0 : 1 } };
  const h = { ...h0, state: 2, queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [{ state: 0 }], production: [...h0.production] };
  FS.holdings = state === 'village' ? [] : [h]; FS.citizen = { ...keep.citizen, arrivals: 0 }; FS.ui = { ...keep.ui, dismissed: [] };
  const stand = home.province.entries.find(e => e.unit === 0 && e.state === 1), own = e => (BigInt(e.id) >> 32n) === (BigInt(stand.id) >> 32n), rest = home.province.entries.filter(e => !own(e)), base = BigInt(stand.id) + 100n;
  const camp = (tile, troops) => ({ ...home.province.camp, state: 1, tile, troops });
  FS.provinces = new Map([...keep.provinces].map(([k, v]) => [k, { ...v, province: { ...v.province, camp: { ...v.province.camp, state: 0 } } }]));
  const province = more => FS.provinces.set(key, { ...home, province: { ...home.province, resolvedNext: bell, camp: { ...home.province.camp, state: 0 }, entries: rest, ...more } });
  const host = o => ({ ...stand, id: base + 1n, unit: 0, troops: 486000, staminaValue: 120, staminaBell: bell, readyBell: bell, ...o }), ready = (o, more) => province({ entries: [...rest, host(o)], ...more });
  const K = { p: h.p, q: h.q, tile: 30, holder: foe, troops: 29999, heartland: false, consolidatedUntil: 0, contender: null, progress: 0, requiredBells: 72, asOfBell: bell };
  const cq = FS.conquest = { status: 'ready', control: null, keeps: new Map([[key, K]]), history: new Map(), events: [], standings: null, final: null, reach: null, hostReach: null, outpost: null };
  const sent = (dest, arrive, facts = {}) => ({ entry: null, transit: { hostId: base + 1n, arriveBell: arrive }, dest, facts }), full = home.province.siteMirror.map(s => ({ ...s, state: 1 }));
  province({});
  if (state.startsWith('muster')) h.reserve = [486, 0, 0, 0, 0, 0, 0, 0];
  if (state === 'train-camp') province({ camp: camp(3, 300) });
  if (state === 'muster-waits') Object.assign(h, { state: 1, ticketBell: bell, finalTs: BigInt(Math.floor(now) + 9000) });
  if (state === 'muster-past') { Object.assign(h, { state: 1, ticketBell: bell - 40, finalTs: BigInt(Math.floor(now) - 60) }); FS.provinces.delete(key); }
  if (state === 'muster-due') Object.assign(h, { state: 1, ticketBell: bell - 40, finalTs: BigInt(Math.floor(now) - 60) });
  if (state === 'forming') ready({ state: 2, fromBell: bell + 1 });
  if (state === 'camp-good') ready({ troops: 29999000 }, { camp: camp(3, 300) });
  if (state === 'camp-poor') ready({ troops: 100000 }, { camp: camp(3, 29999) });
  if (state === 'camp-full') ready({}, { camp: camp(3, 300), siteMirror: full });
  if (state === 'camp-far') { ready({}); const far = [...FS.provinces.values()].map(e => e.province).sort((a, b) => Math.abs(b.p) + Math.abs(b.q) - Math.abs(a.p) - Math.abs(a.q))[0]; far.camp = camp(3, 300); if (Math.max(Math.abs(far.p - h.p), Math.abs(far.q - h.q)) <= 4) FS.provinces.set('40,-20', { ...home, province: { ...home.province, p: 40, q: -20, entries: [], siteMirror: home.province.siteMirror.map(s => ({ ...s, state: 0, garrison: 0 })), camp: camp(3, 300) } }), far.camp = { ...far.camp, state: 0 }; }
  if (state === 'camp-none') ready({});
  if (state === 'camp-waits') ready({ staminaValue: 3 });
  if (state === 'camp-nofight') { ready({}, { siteMirror: full }); FS.ownClashes = [{ p: h.p, q: h.q, tile: 3, bell: bell - 2, engagements: 0 }]; }
  if (state === 'build' || state.startsWith('march')) { FS.ui = { ...keep.ui, dismissed: [FLAG.skip('camp')] }; ready({ troops: 29999000 }); h.queue = []; h.production = h.production.map(() => 0); }
  if (state === 'build-due') { FS.marches = [sent({ p: h.p, q: h.q, tile: 3 }, bell + 3)]; h.production = h.production.map(() => 0); }
  if (state.startsWith('march')) h.queue = [{ kind: 1, arg: 0, delta: 12000n, doneAt: BigInt(Math.floor(now) + 900) }];
  if (state === 'march-poor') { ready({ troops: 100000 }); }
  if (state === 'march-far') cq.hostReach = { host: String(base + 1n), ok: true, rows: [], unreachable: [] };
  if (state === 'march-closed') { ready({ troops: 100000 }); FS.localPlay = { clockScale: 1 }; FS.localMarch = { open: false, reason: 'LocalMarchHeld' }; }
  if (state === 'march-back') FS.ownClashes = [{ p: h.p, q: h.q, tile: 30, bell: bell - 2 }];
  if (state === 'march-sealed') { province({}); FS.marches = [sent(null, bell + 3)]; h.transit = [{ state: 1, hostId: base + 1n, arriveBell: bell + 3 }]; }
  if (state === 'march-out') { province({}); FS.marches = [sent({ p: h.p, q: h.q, tile: 3 }, bell - 1, { pipeline: 'resolved' })]; }
  if (state === 'march-lost') { province({}); FS.marches = [sent({ p: h.p, q: h.q, tile: 30 }, bell - 3, { pipeline: 'resolved', settled: { outcome: 'Destroyed' } })]; }
  if (state === 'hold') FS.marches = [sent({ p: h.p, q: h.q, tile: 30 }, bell + 3)];
  if (state === 'hold-count') { cq.keeps.set(key, { ...K, tile: stand.tile, contender: me, progress: 44 }); ready({}); }
  if (state.startsWith('taken')) { cq.keeps.set(key, { ...K, tile: stand.tile, holder: me }); if (state === 'taken') ready({}); FS.marches = state === 'taken' ? [] : [sent({ p: h.p, q: h.q, tile: stand.tile }, bell - 90, { pipeline: 'resolved', settled: { outcome: 'Stays' } })]; cq.events = [{ kind: 'keep_taken', p: h.p, q: h.q, from: foe2, to: me, bell: bell - 4, seq: 7 }]; }
  FS.practice = null; FS.tab = 'map'; FS.guideOpen = true; FS.joinShut = false; invalidate('map', 'panel', 'tabs', 'rail');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  const g = G.conquestGuide(FS), o = G.conquestObjective(FS), next = o?.go ?? G.afterCapture(FS).go;
  return { is: [g?.current, next?.act, next?.data?.pop ?? next?.data?.tab].filter(Boolean).join(' '), title: document.querySelector('.onboarding #ob-title')?.textContent ?? null };
}
/** What is wrong with the guide as drawn: keys under `min` px; Japanese and English words broken over two lines apart. */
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
  // (「軍勢にして」 comes back as 軍勢・にし・て: the splitter's mistake. A line may end after 「軍勢に」)
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && s.segment !== 'にし' && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  for (const e of all('p, li, tr, h3, h4, h5, dd, button').filter(x => x.getBoundingClientRect().width)) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  box.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: root.innerText };
}


const CARD = '#panel .onboarding';
describe('the guide of a conquest world', { concurrency: 6 }, () => {
for (const [name, width, height] of [['phone', 390, 844], ['phone-full', 390, 844], ['desktop', 1440, 900]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every step of the guide can be read, every key pressed`, async t => {
    const phone = width === 390, full = name === 'phone-full', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], left = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      // (the passing notes are not this surface's; no more are the page's own lines, and its next reads would draw over a state)
      await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#feed { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
      await still(page);
      await page.evaluate(put, 'train'); await page.waitForTimeout(700);
      const sheet = () => page.locator('#panel').getAttribute('data-sheet'), h = page.locator('[data-sheet-handle]');
      for (let i = 0; full && i < 4 && await sheet() !== 'full'; i++) { const was = await sheet(); await h.click(); await page.waitForFunction(w => document.getElementById('panel').dataset.sheet !== w, was, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(500); }
      if (full) assert.equal(await sheet(), 'full');
      // (what the page drew last on its own may still come over the state: put again until it stands)
      const look = async (state, want) => {
        let m = null, s = null;
        for (let i = 0; i < 6 && !m; i++) {
          s = await page.evaluate(put, state);
          if (s.is.startsWith(want) && s.title) m = await page.evaluate(measure, [44, CARD]);
          if (m && !m.text.includes(s.title)) m = null;
        }
        if (!m) found.push(`${state}: not on the screen: ${JSON.stringify(s)}`);
        return m && { ...m, is: s.is };
      };
      // (a constructed sheet: the page's CSP takes no <style>)
      const wanted = on => page.evaluate(([css, on]) => { const e = new CSSStyleSheet(); e.replaceSync(css); globalThis.__plain ??= [...document.adoptedStyleSheets]; document.adoptedStyleSheets = on ? [...__plain, e] : __plain; }, [WANTED, on]);
      const shot = async file => { await page.evaluate(q => { for (let e = document.querySelector(q); e; e = e.parentElement) e.scrollTop = 0; }, CARD); await page.screenshot({ path: `${SHOTS}/${file}.png` }); };
      for (const [state, want] of Object.entries(STATES)) {
        const m = await look(state, want); if (!m) continue;
        log[state] = m; found.push(...m.out.map(x => `${state}: ${x}`)); broken.push(...m.broken.map(x => `${state}: ${x}`));
        if (SHOTS) await shot(`${name}-${lang}-${state}`);
        if (lang !== 'ja') { left.push(...m.broken.map(x => `${state}: ${x}`)); continue; }
        await wanted(true); const w = await look(state, want); if (w) { left.push(...w.broken.map(x => `${state}: ${x}`)); found.push(...w.out.map(x => `${state}, with the rule: ${x}`)); }
        if (SHOTS) await shot(`${name}-${lang}-${state}-wanted`); await wanted(false);
      }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, broken, left, log }, null, 1));
      if (broken.length) t.diagnostic(`${broken.length} words over two lines, ${left.length} with the wanted rule`);
      assert.deepEqual(found, []);
      assert.deepEqual(left, []);
      assert.deepEqual(errors, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
