// The turn sheet is readable (p3-bell-phone-readability, 2026-12-25): the real game page and the spectator's page on the
// fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). Every state of screens/bell.mjs
// is put in the page's own store and drawn by the page's own screen: under "More → details" for a player, as a card for
// a spectator. Measured in the browser at 390 x 844 (the sheet half open and full) and 1440 x 900, in both languages:
// nothing is cut, runs out of its box or lies over other words, no word is broken over two lines, every key is large
// enough, and every line and key can be brought clear of the bars around it. Muted; nothing is sent.
// Two faults stand today, each a `todo` below. Their rules belong in frontier.css, which another open change holds; drop
// the `todo` with the rule:
//   Japanese words break across lines: `:lang(ja) [aria-labelledby="bell-title"] { word-break: auto-phrase; }` after the
//     `.bell-until` rules;
//   on a phone the "?" opens a box of 506 px for 130 px of words (`.res-pop`'s phone `top` comes after `.term-pop`'s
//     `top: auto` and wins): `top: auto;` in the phone's own `.term-pop` rule.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   CSS_FILE=<rules to try on top of the page's>
import { describe, test, before, after } from 'node:test';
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

const SHEET = '#panel-body section[aria-labelledby="bell-title"]';
/** state → [rows it draws, chips that must be on the sheet by their tone]; `stages` holds the six stages of a turn. */
const STATES = { stages: [6, ['info', 'warn', 'ok']], long: [5, ['info', 'warn']], one: [1, ['info']], none: [0, []] };

/** Put one state in the page's store, in the shapes the controller writes, draw it and open the folds it stands in. */
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { bellEnd } = await import('/frontier/clock.mjs'), { setTermsPace } = await import('/frontier/seasonterms.mjs');
  const k = globalThis.__keep ??= { clock: FS.clock, pin: FS.pin, quota: FS.quota, chain: FS.chain }, c = k.clock, b = FS.nowBell, now = k.chain.now();
  // (the page reads its records again on its own time and would write over the state: what the sheet is drawn from is held)
  const hold = o => { for (const [key, value] of Object.entries(o)) Object.defineProperty(FS, key, { configurable: true, enumerable: true, get: () => value, set: () => {} }); };
  const items = bellItems => hold({ bellItems });
  hold({ chain: k.chain, pin: k.pin, quota: k.quota, clock: c });
  const past = n => b - n, open = { bell: b, region: 13, why: 'current', facts: {} };
  // (an anchor so placed that the stage asked for is the one at `now`)
  const at = (n, off) => ({ a: now + off - c.window(past(n)) });
  if (state === 'stages') items([open,
    { bell: past(1), region: 13, why: 'arrival', facts: {} },
    { bell: past(2), region: 13, why: 'explore', facts: { anchor: at(2, 95) } },
    { bell: past(3), region: 13, why: 'clash', facts: { anchor: at(3, -1) } },
    { bell: past(4), region: 13, why: 'ticket', facts: { anchor: at(4, -300), seed: true } },
    { bell: past(5), region: 13, why: 'clash', facts: { resolvedNext: b } }]);
  if (state === 'long') {
    // large figures, a far arrival, the archive's note, the line about this device's clock, the actions left; the
    // natural clock, on which a stage's end is said with the time of day (「（15:41 ごろ）」) too
    const clock = { ...c, genesisTs: c.genesisTs - 600 * 12345 }, B = b + 12345;
    items([{ bell: B, region: 12345, why: 'current', facts: {} }, { bell: B + 600, region: 12345, why: 'arrival', facts: {} }, { bell: B + 71, region: 12345, why: 'ticket', facts: {} },
      { bell: B - 3, region: 12345, why: 'explore', facts: { archive: { archived: true, aOff: now + 95 - c.window(B - 3) - bellEnd(clock.genesisTs, B - 3) } } }, { bell: B - 80, region: 12345, why: 'arrival', facts: {} }]);
    setTermsPace(() => 1);
    hold({ clock, quota: { left: 12345 }, pin: { ...k.pin, cluster: 'devnet' }, chain: new Proxy(k.chain, { get: (o, p) => (p === 'offset' ? () => -12345 : typeof o[p] === 'function' ? o[p].bind(o) : o[p]) }) });
  }
  if (state === 'one') items([open]);
  if (state === 'none') items([]);
  invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  const sec = document.querySelector('#panel-body section[aria-labelledby="bell-title"]');
  for (let d = sec?.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
  for (const d of sec?.querySelectorAll('details') ?? []) d.open = true;
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with the sheet as drawn: keys under `min` px, words cut, out of the box, over each other, under a bar; words broken over two lines. */
function measure([min, sel]) {
  const root = document.querySelector(sel), box = root.closest('#panel-body'), B = box.getBoundingClientRect(), out = [];
  const all = q => [...root.querySelectorAll(q)], say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), hid = e => !!e.closest('.visually-hidden');
  const nodes = []; { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !hid(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) {
    if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
    for (let e = n.parentElement; e && e !== root; e = e.parentElement) { const c = e.getBoundingClientRect(); if (getComputedStyle(e).overflowX !== 'visible' && (r.right > c.right + .5 || r.left < c.left - .5)) out.push(`cut by ${e.className}: ${say(n.data)}`); }
  }
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of all('*')) if (!hid(e) && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  const keys = all('button, summary').filter(k => k.getBoundingClientRect().width);
  for (const k of keys) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.textContent) || k.nodeName;
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [];
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  for (const e of all('p, li, h3, h4, button, summary').filter(x => x.getBoundingClientRect().width)) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  root.scrollIntoView({ block: 'start' });
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: root.innerText };
}

describe('the turn sheet', { concurrency: 5 }, () => { for (const place of ['index', 'spectate']) for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${place}, ${name}, ${lang}: every state of the turn sheet can be read, every key pressed`, async t => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], broken = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: `${await readFile(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8')}\n${await readFile(process.env.CSS_FILE, 'utf8')}` }));
      await page.goto(`${NK.pageBase(port)}/frontier/${place}.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      if (place === 'index') await page.locator('[data-tab="more"]:visible').first().click();
      await page.locator(SHEET).waitFor({ state: 'attached', timeout: 20_000 });
      const h = page.locator('[data-sheet-handle]'), sheet = () => page.locator('#panel').getAttribute('data-sheet');
      for (const full of [false, true]) {
        if (full) {
          if (!await h.isVisible()) break;
          for (let i = 0; i < 4 && await sheet() !== 'full'; i++) { const was = await sheet(); await h.click(); await page.waitForFunction(w => document.getElementById('panel').dataset.sheet !== w, was, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(500); }
          assert.equal(await sheet(), 'full');
        }
        for (const [state, [rows, tones]] of Object.entries(STATES)) {
          const stands = async () => await page.locator(`${SHEET} .bells > li`).count() === rows && (await Promise.all(tones.map(t => page.locator(`${SHEET} .bells .chip-${t}`).count()))).every(Boolean);
          let m = null;
          for (let i = 0; i < 5 && !m; i++) { await page.evaluate(put, state); if (await stands()) m = await page.evaluate(measure, [min, SHEET]); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${place}-${name}-${lang}-${full ? `${state}-full` : state}.png` }); if (m && !await stands()) m = null; }
          const at = full ? `${state}-full` : state;
          assert.ok(m, `${at}: the sheet does not show it`);
          log[at] = m; found.push(...m.out.map(x => `${at}: ${x}`)); broken.push(...m.broken.map(x => `${at}: ${x}`));
        }
      }
      // the fold "How a turn works" closes and opens under a press
      const fold = page.locator(`${SHEET} [data-fold="bell-how"]`), was = await fold.evaluate(d => d.open);
      await (phone ? fold.locator('summary').tap() : fold.locator('summary').click());
      await page.waitForFunction(([q, o]) => document.querySelector(`${q} [data-fold="bell-how"]`)?.open === !o, [SHEET, was], { timeout: 5000 });
      // the "?" beside the title is pressed as a person does, and its answer opens
      const term = page.locator(`${SHEET} [data-act="term"]`); await (phone ? term.tap() : term.click());
      await page.locator('[data-act="term-close"]:visible').waitFor({ timeout: 5000 });
      const blank = await page.evaluate(() => { const e = document.getElementById('term-pop'); return Math.round(e.getBoundingClientRect().bottom - e.lastElementChild.getBoundingClientRect().bottom); });
      if (SHOTS) { await page.screenshot({ path: `${SHOTS}/${place}-${name}-${lang}-term.png` }); await writeFile(`${SHOTS}/${place}-${name}-${lang}.json`, JSON.stringify({ found, broken, blank, log }, null, 1)); }
      assert.match(log.long.text, lang === 'ja' ? /次の段階まで 100:\d\d:\d\d（\d\d?:\d\d ごろ）/ : /next step in 100:\d\d:\d\d \(around \d\d?:\d\d\)/i, 'the longest line of a row, kept on one line');
      assert.deepEqual({ found, errors }, { found: [], errors: [] });
      await t.test('no word is broken over two lines', lang === 'ja' ? { todo: 'a rule for frontier.css: see the head of this file' } : {}, () => assert.deepEqual(broken, []));
      await t.test('the box of the "?" is as tall as its words', phone ? { todo: 'a rule for frontier.css: see the head of this file' } : {}, () => assert.ok(blank < 40, `${blank} px of nothing under them`));
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
