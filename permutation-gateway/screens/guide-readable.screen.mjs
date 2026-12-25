// The on-map guide is readable (p3-guide-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). hud/guide.mjs says where the current step is done
// and what its key says (goText), and how loud the guide is (GUIDE_LEVELS). Each target it can name is put in the page's
// own store and drawn by the page in the three places a player meets it: the guide's card, the line on the map (a phone's
// row under the village plate, the desktop's top strip) and the 「ガイドの強さ」 row under More, whose keys are really pressed.
// Measured at 390 x 844 and 1440 x 900 in both languages: nothing is cut, runs out of its box or lies over other words,
// every key is large enough and can be brought clear of the bars around it, keys and labels have 4.5:1 contrast. Muted;
// nothing is sent. Japanese words of the card's sentences (screens/onboarding.mjs) still break over two lines: they are
// counted in the output and must be none under WANTED, the rule that mends them, which waits for frontier.css. The guide's
// own words, its key and its level, must never break. (guideLabel's words are not measured: app.mjs `guideChip: true` keeps them off the map; the ring alone is drawn.)
// The conquest world's own eight steps are in screens/conquestguide-readable.screen.mjs.
//   PORT=<port> (default: any free one)   SHOTS=<directory>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import { CONTRAST } from './contrast.mjs';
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

/** state → the target it must name ("step kind", "+host" with a host ready to march). */
const STATES = { build: 'build build', scout: 'scout scout', march: 'march march +host', 'march-nohost': 'march march', train: 'train train', muster: 'muster muster', 'train-building': 'build train' };

/** Put one state in the page's store and draw the guide: `card` with its card open, else the map. → the target, its key's words. */
async function put([state, card]) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), G = await import('/frontier/hud/guide.mjs'), { FLAG } = await import('/frontier/onboarding.mjs');
  const k = globalThis.__keep ??= { holdings: FS.holdings, provinces: new Map(FS.provinces), season: FS.season, citizen: FS.citizen, ui: FS.ui };
  const h0 = k.holdings[0], now = FS.chain.now(), bell = FS.nowBell, skip = (...ids) => ids.map(FLAG.skip);
  const h = { ...h0, state: 2, queue: [], flags: 2, reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [{ state: 0 }], explore: { ...h0.explore, state: 0 } }, arrival = ['train', 'muster', 'train-building'].includes(state);
  FS.localPlay = null; FS.compose = null; FS.explore = null; FS.hand = null; FS.report = null; FS.selected = null; FS.orders = []; FS.marches = []; FS.homeGrant = null; FS.practice = null; FS.joinShut = false;
  FS.sample = arrival ? { territory: { mode: 'arrival-control' } } : false;
  FS.season = { ...k.season, programVersion: 1 }; FS.citizen = { ...k.citizen, arrivals: 0, explores: 0 };
  const key = `${h.p},${h.q}`, home = k.provinces.get(key), own = e => (BigInt(e.id) >> 32n) === (BigInt(stand.id) >> 32n), stand = home.province.entries.find(e => e.unit === 0 && e.state === 1);
  const hosts = state === 'march' ? [...home.province.entries.filter(e => !own(e)), { ...stand, readyBell: bell, staminaBell: bell, staminaValue: 120 }] : home.province.entries.filter(e => !own(e));
  FS.provinces = new Map([...k.provinces].map(([id, v]) => [id, { ...v, province: { ...v.province, entries: v.province.entries.filter(e => !own(e)) } }]));
  FS.provinces.set(key, { ...home, province: { ...home.province, entries: hosts, camp: { ...home.province.camp, state: 1, tile: 3, troops: 300 }, siteMirror: home.province.siteMirror.map((s, i) => (i > 5 ? { ...s, state: 0 } : s)) } });
  FS.holdings = [h];
  if (state === 'muster') h.reserve = [500, 0, 0, 0, 0, 0, 0, 0];
  if (state === 'train-building') h.queue = [{ kind: 1, arg: 0, delta: 12000n, doneAt: BigInt(Math.floor(now) + 900) }];
  FS.ui = { ...k.ui, guide: 'all', dismissed: { build: [], scout: skip('build'), march: skip('build', 'scout', 'practice'), 'march-nohost': skip('build', 'scout', 'practice'), train: skip('build'), muster: skip('build', 'train'), 'train-building': [] }[state] };
  FS.tab = 'map'; FS.guideOpen = card; invalidate('map', 'panel', 'tabs', 'rail');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  await new Promise(ok => setTimeout(ok, 200));
  const t = G.guideTarget(FS);
  return { is: t ? `${t.step} ${t.kind}${t.host ? ' +host' : ''}` : null, go: t ? G.goText(t) : null };
}

/** What is wrong with `sel` as drawn: keys under `min` px, words cut, out of the box, over each other, under a bar; words broken over two lines. */
function measure([min, sel]) {
  const root = document.querySelector(sel); if (!root) return null;
  const box = root.closest('#panel-body') ?? root.parentElement, B = box.getBoundingClientRect(), out = [];
  const all = q => [...root.querySelectorAll(q)], say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), hid = e => !!e.closest('.visually-hidden');
  const nodes = []; { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) {
    if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
    for (let e = n.parentElement; e && e !== root; e = e.parentElement) { const c = e.getBoundingClientRect(); if (getComputedStyle(e).overflowX !== 'visible' && (r.right > c.right + .5 || r.left < c.left - .5)) out.push(`cut by ${e.className || e.tagName}: ${say(n.data)}`); }
  }
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of all('*')) if (!hid(e) && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  const keys = all('button, summary').filter(k => k.getBoundingClientRect().width);
  for (const k of keys) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.textContent) || k.getAttribute('aria-label');
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  for (const e of all('p, li, h3, h4, button, summary, .choice-k').filter(x => x.getBoundingClientRect().width)) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent) || k.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height)]; }), text: root.innerText };
}

const CARD = '#panel .onboarding', ROW = '#panel .choice-row:has([data-act="guide-level"])';
describe('the guide on the map', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: the guide's key, its line on the map and its level can be read and pressed`, async t => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], cardBroken = [], left = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      const shot = n => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}-${lang}-${n}.png` }) : null);
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state)
      await still(page);
      const press = l => (phone ? l.tap() : l.click());
      // (a constructed sheet: the page's CSP takes no <style>)
      const wanted = on => page.evaluate(css => { const t = globalThis.__wanted ??= new CSSStyleSheet(); t.replaceSync(css); if (!document.adoptedStyleSheets.includes(t)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, t]; }, on ? WANTED : '');
      const keep = (at, m, low, own = () => true) => { log[at] = { ...m, low }; found.push(...m.out.map(x => `${at}: ${x}`), ...low.map(x => `${at}: contrast ${x.contrast}: ${x.text}`)); for (const x of m.broken) (own(x) ? broken : cardBroken).push(`${at}: ${x}`); };
      const LINE = phone ? '#panel .next-row' : '.strip-r:has(.next-btn)';
      for (const [state, want] of Object.entries(STATES)) for (const card of [false, true]) {
        const sel = card ? CARD : LINE, at = `${state}${card ? '' : ', on the map'}`;
        // (a read that was under way may still draw its records over the state: put again until it stands)
        let m = null, s = null, low = [];
        for (let i = 0; i < 6 && !m; i++) {
          s = await page.evaluate(put, [state, card]);
          if (s.is !== want) continue;
          m = await page.evaluate(measure, [min, sel]); low = (await page.evaluate(CONTRAST, sel) ?? []).filter(x => x.contrast < 4.5);
          if (m && !m.text.includes(s.go)) m = null;
        }
        if (SHOTS) await shot(`${state}${card ? '' : '-map'}`);
        if (m) {
          keep(at, m, low, x => !card || x.includes(s.go));
          if (card && m.broken.length) {
            await wanted(true); const w = await page.evaluate(measure, [min, sel]); await wanted(false);
            assert.ok(w, `${at}: gone under the wanted rule`); left.push(...[...w.out, ...w.broken].map(x => `${at}: ${x}`));
          }
        } else found.push(`${at}: not on the screen: ${JSON.stringify(s)}`);
      }
      // the guide's level under More: each key pressed; at "warn" and "off" the card and the line are gone, at "all" they are back
      const level = async v => {
        await page.evaluate(put, ['build', false]);
        await press(page.locator('[data-tab="more"]:visible').first());
        await page.locator(ROW).waitFor({ state: 'attached', timeout: 20_000 });
        const key = page.locator(`${ROW} [data-v="${v}"]`); await key.scrollIntoViewIfNeeded(); await press(key);
        await page.waitForFunction(([q, x]) => document.querySelector(`${q} [data-v="${x}"]`)?.getAttribute('aria-pressed') === 'true' && document.querySelectorAll(`${q} [aria-pressed="true"]`).length === 1, [ROW, v], { timeout: 5000 });
        keep(`level ${v}`, await page.evaluate(measure, [min, ROW]), (await page.evaluate(CONTRAST, ROW)).filter(x => x.contrast < 4.5));
        await shot(`level-${v}`);
        return page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'), G = await import('/frontier/hud/guide.mjs'), O = await import('/frontier/screens/onboarding.mjs'); return { level: G.guideLevel(FS), target: !!G.guideTarget(FS), card: !!String(O.render(FS)), line: !!O.objectiveModel(FS) }; });
      };
      for (const v of ['warn', 'off', 'all']) assert.deepEqual(await level(v), { level: v, target: v === 'all', card: v === 'all', line: v === 'all' });
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, broken, cardBroken, left, log }, null, 1));
      assert.deepEqual({ found, errors }, { found: [], errors: [] });
      assert.deepEqual(broken, [], "the guide's own words never break over two lines");
      if (cardBroken.length) t.diagnostic(`${cardBroken.length} words of the card's sentences over two lines, ${left.length} faults with the wanted rule`);
      assert.deepEqual(left, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
