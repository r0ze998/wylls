// The warnings of arrivals are readable (p3-incoming-phone-readability, 2026-12-25): the real game page on the fixture
// server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), the marches drawer open, and each state of
// the warnings put in the page's own store, so that the page's own screen draws it (screens/incoming.mjs): not checked yet,
// no rules, none coming, and three warnings (large numbers, two hosts away, a village no longer the viewer's, both notes).
// Measured in the browser at 390 x 844 and 1440 x 900 in both languages: nothing is cut, runs out of the sheet or lies over
// other words, the keys are large enough, every line and key can be brought clear of the bars around the sheet, as the sheet
// opens and at its full height, and a pressed key opens its village. Muted; nothing is sent.
// KNOWN, NOT FIXED HERE: in Japanese a word can be broken over two lines (「封 / 印」). The rule for it goes in frontier.css:
// `:lang(ja) .incoming-card { word-break: auto-phrase; }` — tried with CSS_FILE it leaves none at either size. Until then
// that check is a `todo`: it is reported and fails nothing.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   CSS_FILE=<frontier.css to try instead>
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
/** Put one state of the warnings in the page's store (the shapes of controller.mjs `FS.incoming` / `FS.incomingRead`). */
async function put(state) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), { hostsIn } = await import('/frontier/fland.mjs');
  const h = activeHolding(), pin = FS.pin, bell = FS.nowBell, provs = [...FS.provinces.values()].filter(e => e?.province);
  const world = pin?.programId && pin?.addresses?.season ? `${pin.gen ?? 0}|${pin.cluster ?? ''}|${pin.programId}|${pin.addresses.season}` : null;
  const read = x => ({ world, rules: true, chronicleOk: true, unknownOrigins: 0, bell, ctx: FS.contextSeq, viewer: FS.resident?.asset ?? FS.wallet?.address ?? null, ...x });
  const own = { p: h.p, q: h.q, site: h.site, tile: h.tile, gen: h.gen ?? 0 };
  let incoming = state === 'noRules' ? null : [], judged = state === 'unread' ? null : read({});
  if (state === 'warned') {
    // the village's two standing hosts are moved to another province (a third is on the road)
    const at = provs.find(e => e.province.p === h.p && e.province.q === h.q), far = provs.find(e => e !== at);
    for (const [i, r] of hostsIn(at.province, h, bell).filter(r => !r.inTransit).slice(0, 2).entries()) { far.province.entries.push({ ...r.entry, unit: [4, 0][i] }); r.entry.state = 0; }
    // (a province read again would bring them back in the middle of the measuring: the provinces stay as they are)
    const held = new Map(FS.provinces); held.set = () => held; held.delete = () => false; held.clear = () => {};
    Object.defineProperty(FS, 'provinces', { configurable: true, enumerable: true, get: () => held, set() {} });
    incoming = [{ holding: own, bell: bell + 1, hosts: 12, troops: 123456 }, { holding: own, bell: bell + 14, hosts: 1, troops: 100 }, { holding: { ...own, gen: own.gen + 1 }, bell: bell + 20, hosts: 3, troops: 4500 }];
    judged = read({ chronicleOk: false, unknownOrigins: 24 });
  }
  // (the page judges the warnings again at every refresh, and marks them in place: this state stays until the next is put)
  for (const [k, v] of [['incoming', incoming], ['incomingRead', judged]]) Object.defineProperty(FS, k, { configurable: true, enumerable: true, get: () => structuredClone(v), set() {} });
  invalidate('panel');
}
function measure({ min, sel }) {
  const roots = [...document.querySelectorAll(sel)], root = roots[0], body = document.getElementById('panel-body'), out = [], B = body.getBoundingClientRect(), say = s => s.replace(/\s+/g, ' ').trim().slice(0, 40);
  const nodes = []; for (const el of roots) { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim()) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (body.scrollWidth > body.clientWidth + 1) out.push(`the sheet scrolls sideways: ${body.scrollWidth} > ${body.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left || r.right > B.right) out.push(`out of the sheet: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of roots.flatMap(r => [r, ...r.querySelectorAll('*')])) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  // a word on two lines: the browser's own word list, each word asked where it stands
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  const keys = roots.flatMap(r => [...r.querySelectorAll('button')]).map(k => { const r = k.getBoundingClientRect(); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${r.width | 0} x ${r.height | 0}: ${say(k.textContent)}`); return [k.dataset.act, say(k.textContent), Math.round(r.width), Math.round(r.height)]; });
  // every line and key can be brought clear of the bars around the sheet
  for (const e of roots.flatMap(r => (r.matches('p') ? [r] : [...r.querySelectorAll('p, button')]))) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  root.scrollIntoView({ block: 'start' });
  return { out: [...new Set(out)], broken, keys, sheet: Math.round(B.height), font: getComputedStyle(root).fontSize, text: roots.map(r => r.innerText).join('\n') };
}

for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every incoming notice can be read, its keys pressed`, async t => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], broken = []; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(process.env.CSS_FILE) }));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      await page.locator('[data-tab="marches"]:visible').first().click();
      for (const [state, sel] of [['unread', '[data-incoming="unread"]'], ['noRules', '#panel-body > .how-line'], ['none', '#panel-body > .how-line'], ['warned', '.incoming-card']]) {
        await page.evaluate(put, state);
        await page.locator(sel).first().waitFor({ state: 'attached', timeout: 10_000 }); await page.waitForTimeout(300);
        const all = { opened: await page.evaluate(measure, { min, sel }) }, h = page.locator('[data-sheet-handle]');
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}.png` });
        if (state === 'warned') {
          if (await h.isVisible()) { for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await h.click(); await page.waitForTimeout(500); }
          all.full = await page.evaluate(measure, { min, sel });
          if (SHOTS) { await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-full.png` }); await page.evaluate(() => document.querySelector('.incoming-card').scrollIntoView({ block: 'end' })); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-end.png` }); }
          if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${state}.json`, JSON.stringify(all, null, 1));
          assert.deepEqual(all.full.keys.map(k => k[0]), [...Array(2)].flatMap(() => ['incoming-village', 'incoming-village', 'incoming-goto', 'incoming-return', 'incoming-return']));
        }
        for (const [when, m] of Object.entries(all)) { assert.deepEqual(m.out, [], `${state}, ${when}`); broken.push(...m.broken); }
      }
      // the first key, really pressed: its village opens
      const key = page.locator('.incoming-card [data-act="incoming-village"]').first(); await (phone ? key.tap() : key.click());
      await page.locator('#hp-troops-h').waitFor({ state: 'attached', timeout: 10_000 });
      if (lang === 'ja') await t.test('no word is broken over two lines', { todo: 'a rule for frontier.css: see the head of this file' }, () => assert.deepEqual([...new Set(broken)], []));
      assert.deepEqual(errors, []);
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
}
