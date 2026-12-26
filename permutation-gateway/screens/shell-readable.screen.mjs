// The play shell is readable (p3-shell-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). What screens/shell.mjs makes — the nation and
// quota chips of the top strip, the dock (three, five and six keys), the phone sheet's handle — is measured at 390 x 844
// and 1440 x 900 in both languages: nothing is cut or lies over other words, no word is broken, every phone key is 44 px
// and free of what stands around it, every dock key and every height of the sheet answers a press. Muted; nothing is sent.
// Two faults of the phone's resting sheet stand today, each a `todo` below: the handle's fade dims the top of the village's
// name, and the handle covers the top 22 px of the village's key, which leaves 40 px of a short one. The rule belongs in
// frontier.css, which another open change holds; drop the `todo`s with it. In the phones' block, after `.sheet-handle`:
//   .panel[data-drawer="closed"] .sheet-handle { margin-bottom: -16px; background: linear-gradient(180deg, #19352f 45%, rgba(25,53,47,0) 66%); }
//   PORT=<first of three ports> (default: any free ones)   SHOTS=<directory>   CSS_FILE=<rules to try on top of the page's>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, FIRST = Number(process.env.PORT ?? 0);
/** The viewer's stages and the dock keys each has. */
const STAGES = { joined: ['map', 'marches', 'more'], provisional: ['map', 'holding', 'hosts', 'marches', 'more'], holding: ['map', 'holding', 'hosts', 'marches', 'more'] };
const SIX = ['map', 'holding', 'hosts', 'marches', 'territory', 'more'];
const srv = {}, port = {};
let browser;
before(async () => {
  for (const [i, s] of Object.keys(STAGES).entries()) { srv[s] = await startServer({ port: FIRST && FIRST + i, keyless: true }); srv[s].stage(s); port[s] = Number(new URL(srv[s].url).port); }
  browser = await chromium.launch(muted(NK.launchOptions(...Object.values(port)))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); for (const s of Object.values(srv)) await s.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}
/** Hold fields of the page's store at these values (the page reads its records again on its own time) and draw it. */
async function hold({ faction, left, version }) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  const set = (k, v) => Object.defineProperty(FS, k, { configurable: true, enumerable: true, get: () => v, set: () => {} });
  if (faction !== undefined) set('citizen', { ...FS.citizen, faction });
  if (left !== undefined) set('quota', { left });
  if (version !== undefined) set('season', { ...FS.season, programVersion: version });
  invalidate('all');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}
/** What is wrong with the strip and the dock as drawn; `phone`: every key of theirs is at least 44 px. */
function measure(phone) {
  const out = [], say = s => s.replace(/\s+/g, ' ').trim().slice(0, 40), seen = e => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility === 'visible'; };
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('the page is wider than the screen');
  const words = [], seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const root of document.querySelectorAll('#topbar, #tabs')) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const p = n.parentElement, g = document.createRange();
      // (a phone's stores scroll sideways in their own strip: what stands past its edge is not cut)
      if (!n.data.trim() || !seen(p) || (phone && p.closest('.res-strip'))) continue;
      const rects = (a, b) => { g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
      for (const r of rects(0, n.data.length)) {
        words.push([r, n]);
        if (r.left < -.5 || r.right > innerWidth + .5 || r.bottom > innerHeight + .5) out.push(`off the screen: ${say(n.data)}`);
        const box = p.closest('.tab, .plaque, button').getBoundingClientRect();
        if (r.left < box.left - .5 || r.right > box.right + .5 || r.top < box.top - .5 || r.bottom > box.bottom + .5) out.push(`out of its key or plaque: ${say(n.data)}`);
        for (let e = p; e !== root; e = e.parentElement) { const c = e.getBoundingClientRect(); if (getComputedStyle(e).overflowX !== 'visible' && (r.right > c.right + 1 || r.left < c.left - 1)) out.push(`cut: ${say(n.data)}`); }
        if (!p.closest('.dial')) { const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (!at || !(at.contains(p) || p.contains(at))) out.push(`${say(n.data)} under ${at?.id || at?.className}`); }
      }
      for (const s of seg.segment(n.data)) if (s.isWordLike && new Set(rects(s.index, s.index + s.segment.length).map(r => Math.round(r.top / 4))).size > 1) out.push(`broken: ${s.segment}`);
    }
  }
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  const keys = [...document.querySelectorAll('#topbar button, #tabs button, .sheet-handle')].filter(seen).filter(k => !(phone && k.closest('.res-strip')));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), min = phone ? 44 : 24, name = k.dataset.tab ?? (k.id || k.className);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (!k.contains(at)) out.push(`the key ${name} under ${at?.id || at?.className}`);
  }
  return { out: [...new Set(out)], tabs: [...document.querySelectorAll('#tabs .tab')].map(t => t.dataset.tab), current: [...document.querySelectorAll('#tabs [aria-current="page"]')].map(t => t.dataset.tab), chip: document.getElementById('faction-chip').innerText.trim() };
}
/** The resting sheet: how far the handle's fade reaches below the top of the village's name, and the height of the village's key left free. */
function resting() {
  const h = document.querySelector('.sheet-handle'), H = h.getBoundingClientRect(), key = document.querySelector('#panel-body .plate-main'), K = key.getBoundingClientRect();
  const w = document.createTreeWalker(key, NodeFilter.SHOW_TEXT), g = document.createRange(); let top = Infinity;
  for (let n; (n = w.nextNode());) if (n.data.trim()) { g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width > 1) top = Math.min(top, r.top); }
  const end = Math.max(...[...getComputedStyle(h).backgroundImage.matchAll(/([\d.]+)%/g)].map(m => Number(m[1]))) / 100;
  let free = 0; for (let y = Math.floor(K.top) + .5; y < K.bottom; y++) if (key.contains(document.elementFromPoint(K.left + K.width / 2, y))) free++;
  // (what stands last in the resting sheet's first view, the one next thing, stays clear of the dock)
  const next = document.querySelector('#panel-body .next-row')?.getBoundingClientRect(), dock = document.getElementById('tabs').getBoundingClientRect();
  return { dimmed: Math.round((H.top + H.height * end - top) * 10) / 10, free, under: next ? Math.max(0, Math.round(next.bottom - dock.top)) : 0 };
}

describe('the play shell', { concurrency: 4 }, () => { for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1440, 900]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: the strip, the dock and the sheet's handle can be read and pressed`, async t => {
    const phone = name === 'phone', found = [], errors = [], rest = {};
    for (const [stage, ids] of Object.entries(STAGES)) {
      const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
      try {
        await NK.prepare(ctx, srv[stage].viewer, { lang }); await ctx.addInitScript(quiet);
        const page = await ctx.newPage(); page.on('pageerror', e => errors.push(String(e)));
        if (process.env.CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: `${await readFile(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8')}\n${await readFile(process.env.CSS_FILE, 'utf8')}` }));
        await page.goto(`${NK.pageBase(port[stage])}/frontier/index.html`);
        await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading' && document.querySelector('#tabs .tab'), null, { timeout: 60_000 });
        await page.waitForTimeout(1500);
        const press = l => (phone ? l.tap() : l.click()), sheet = () => page.locator('#panel').getAttribute('data-sheet');
        const look = async (at, want) => { const m = await page.evaluate(measure, phone); found.push(...m.out.map(x => `${stage} ${at}: ${x}`)); if (want) assert.deepEqual(m.tabs, want, `${stage} ${at}`); if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${stage}-${at}.png` }); return m; };
        if (await page.locator('#panel').getAttribute('data-drawer') === 'open') { await press(page.locator('.panel-close')); await page.waitForFunction(() => document.getElementById('panel').dataset.drawer === 'closed'); }
        await look('rest', ids);
        if (phone && stage !== 'joined') rest[stage] = await page.evaluate(resting);
        if (stage === 'joined') {
          // before a village the nation's name stands beside its crest: each of the six fits
          const names = new Set();
          for (let faction = 0; faction < 6; faction++) { await page.evaluate(hold, { faction, left: 0 }); names.add((await look(`nation-${faction}`)).chip); }
          assert.equal(names.size, 6, [...names].join(' '));
        }
        if (stage === 'holding') {
          await page.evaluate(hold, { left: 5, version: 3 });
          assert.equal(await page.locator('#quota-chip').isVisible(), !phone, 'the count stands in the strip on a desktop only');
          await look('six', SIX);
          for (const id of [...SIX.slice(1), 'map']) {
            await press(page.locator(`#tabs [data-tab="${id}"]`));
            await page.waitForFunction(x => document.querySelector('#tabs [aria-current="page"]')?.dataset.tab === x, id, { timeout: 5000 });
            await page.waitForTimeout(350);
            assert.deepEqual((await look(id, SIX)).current, [id]);
          }
          if (phone) {
            // the handle: a tap is one height up, from the full one back to the peek; Escape puts it down and keeps the focus
            const h = page.locator('[data-sheet-handle]'); assert.equal(await sheet(), 'peek');
            for (const to of ['half', 'full']) { await h.tap({ position: { x: 195, y: 8 } }); await page.waitForFunction(x => document.getElementById('panel').dataset.sheet === x, to, { timeout: 5000 }); await page.waitForTimeout(350); await look(`sheet-${to}`, SIX); }
            await h.focus(); await page.keyboard.press('Escape'); assert.equal(await sheet(), 'peek'); assert.ok(await h.evaluate(e => e === document.activeElement));
          }
        }
        await NK.assertKeyless(ctx, assert);
      } finally { await ctx.close(); }
    }
    t.diagnostic(JSON.stringify(rest));
    assert.deepEqual({ found, errors }, { found: [], errors: [] });
    if (!phone) return;
    for (const [s, r] of Object.entries(rest)) assert.equal(r.under, 0, `${s}: the next thing is under the dock`);
    await t.test('the fade of the handle ends above the name of the village', { todo: 'a rule for frontier.css: see the head of this file' }, () => { for (const [s, r] of Object.entries(rest)) assert.ok(r.dimmed <= 1, `${s}: ${r.dimmed} px of the name under it`); });
    await t.test('the key of the village keeps 44 px free of the handle', { todo: 'a rule for frontier.css: see the head of this file' }, () => { for (const [s, r] of Object.entries(rest)) assert.ok(r.free >= 44, `${s}: ${r.free} px`); });
  });
} });
