// The war digest is readable (p3-digest-phone-readability, 2026-12-25): the real game page on the fixture server
// (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), its drawer "More" open, where the digest stands
// over the chronicle. The events are put in the page's own store and drawn by the page's own screen. For each of the six
// nations as the viewer: 「（あなたの国）」 stands right after the viewer's own nation, never after another one. Measured at
// 390 x 844 (the sheet half open and full) and 1440 x 900, in both languages: nothing is cut, runs out of its box or lies
// over other words, every key is large enough, in reach and over 4.5:1. Muted; nothing is sent.
// A word, a turn or the mark cut over two lines is counted and said, not failed: those rules are #920's (frontier.css).
// With them on the page (CSS_FILE=<that frontier.css>, or once merged) STRICT=1 fails on them too.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   CSS_FILE=<frontier.css to try instead>   STRICT=1
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { SHOTS, CSS_FILE, STRICT } = process.env;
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

/** The digest as nation `me` sees it: it fights the nations on both sides of it, takes a keep and a castle, and loses one of each. */
async function put(me) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { CIV_NAMES } = await import('/i18n.mjs'), { lang } = await import('/lang.mjs');
  const { warDigest } = await import('/frontier/screens/digest.mjs');
  const bell = FS.nowBell = 12345, a = (me + 1) % 6, b = (me + 5) % 6, c = (me + 2) % 6, name = f => CIV_NAMES[['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][f]];
  const keep = (n, kind, from, to) => ({ seq: `k${n}`, bell: bell - n, kind, p: 0, q: n - 2, from, to });
  const castle = (n, nation, holder) => ({ key: `castle:${nation}:${holder}:${bell - n}`, seq: `c${n}`, bell: bell - n, nation, holder, from: null, mine: [nation, holder].includes(me), p: 1, q: -1, tile: 30,
    words: lang() === 'en' ? { en: `${name(holder)} took ${name(nation)}'s castle` } : { ja: `${name(holder)}が${name(nation)}の城を奪った` } });
  FS.citizen = { ...FS.citizen, faction: me };
  FS.conquest = { ...FS.conquest, events: [keep(1, 'keep_taken', a, me), keep(2, 'keep_taken', me, b), keep(3, 'keep_contest', a, c), keep(4, 'keep_contest', a, me)] };
  FS.demoCastles = [castle(1, b, me), castle(2, me, a), castle(3, c, b)];
  FS.tab = 'more'; invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  return { name: name(me), fights: warDigest(FS).fights.length };
}
function measure({ min, own }) {
  const sec = document.querySelector('#panel .war-digest'), box = sec.closest('#panel-body'), B = box.getBoundingClientRect(), out = [], say = s => s.replace(/\s+/g, ' ').trim();
  const scr = [box, box.closest('#panel')].find(e => /auto|scroll/.test(getComputedStyle(e).overflowY)) ?? box;
  const nodes = [], w = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim()) nodes.push(n);
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  for (const e of new Set([box, scr])) if (e.scrollWidth > e.clientWidth + 1) out.push(`scrolls sideways: ${e.scrollWidth} > ${e.clientWidth}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5) out.push(`out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of sec.querySelectorAll('*')) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  // contrast: the words' colour on the first opaque colour behind them (the paper's texture is lighter than its colour)
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  let low = 99;
  for (const n of nodes) {
    let e = n.parentElement; const fg = rgba(getComputedStyle(e).color); while (e && rgba(getComputedStyle(e).backgroundColor)[3] < 250) e = e.parentElement;
    const [x, y] = [lum(fg), lum(e ? rgba(getComputedStyle(e).backgroundColor) : [255, 255, 255])].sort((p, q) => q - p), k = (x + .05) / (y + .05); low = Math.min(low, k);
    if (k < 4.5) out.push(`contrast ${k.toFixed(2)}: ${say(n.data)}`);
  }
  // the mark: right after the viewer's own nation (its name, or a thing of its own: "Aster's keep (your nation)")
  const lines = [...sec.querySelectorAll('[data-part="fights"] li, [data-part="changes"] li')].map(li => say(li.textContent)), wrong = [];
  for (const li of sec.querySelectorAll('[data-part="fights"] li, [data-part="changes"] li')) {
    const text = say(li.textContent), marks = [...li.querySelectorAll('.mine-mark')], has = text.includes(own);
    if (marks.length !== (has ? 1 : 0)) { wrong.push(`${marks.length} marks: ${text}`); continue; }
    if (!has) continue;
    const g = document.createRange(); g.setStart(li, 0); g.setEndBefore(marks[0]); const before = say(g.toString());
    if (!before.endsWith(own) && !new RegExp(`${own}'s (keep|castle)$`).test(before)) wrong.push(text);
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' }), broken = [], split = (n, a, b) => new Set(rects(n, a, b).map(r => Math.round(r.top / 6))).size > 1;
  for (const n of nodes) { if (n.parentElement.matches('.mine-mark, .hl-go .muted') && split(n)) broken.push(say(n.data)); else for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && split(n, s.index, s.index + s.segment.length)) broken.push(`${s.segment} in ${say(n.data)}`); }
  let least = 999;
  for (const k of sec.querySelectorAll('button')) { const r = k.getBoundingClientRect(); least = Math.min(least, r.width, r.height); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${r.width | 0} x ${r.height | 0}: ${say(k.textContent)}`); }
  for (const e of sec.querySelectorAll('h4, li')) {
    e.scrollIntoView({ block: 'center' }); const q = e.getBoundingClientRect();
    for (const y of [q.top + 3, (q.top + q.bottom) / 2, q.bottom - 3]) { const at = document.elementFromPoint((q.left + q.right) / 2, y); if (!e.contains(at) && !at?.contains(e)) out.push(`under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`); }
  }
  sec.scrollIntoView({ block: 'start' });
  return { out, wrong, broken, lines, low: Math.round(low * 100) / 100, least: Math.round(least) };
}

describe('the war digest', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every line can be read, every key reached, the mark stands by the viewer's own nation`, async t => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
    try {
      await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
      const page = await ctx.newPage(), errors = [], found = [], wrong = [], broken = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
      if (CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(CSS_FILE) }));
      await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
      await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
      await page.waitForTimeout(1500);
      await page.locator('#tabs [data-tab="more"]').click();
      await page.locator('#chronicle-title').waitFor({ state: 'attached', timeout: 20_000 });
      const h = page.locator('[data-sheet-handle]');
      for (const full of [false, true]) {
        if (full) { if (!await h.isVisible()) break; for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await h.click(); await page.waitForTimeout(500); }
        for (let me = 0; me < 6; me++) {
          // (the page reads its records again on its own time and may draw them over the state: put again until it stands)
          let m = null;
          for (let i = 0; i < 5 && !m; i++) { const { name: own, fights } = await page.evaluate(put, me); if (await page.locator('#panel [data-part="fights"] li').count() !== fights || fights < 3) continue; m = await page.evaluate(measure, { min, own }); if (m.lines.length !== fights + 5) m = null; }
          const at = `nation-${me}${full ? '-full' : ''}`;
          assert.ok(m, `${at}: the digest is not on the screen`);
          log[at] = m; found.push(...m.out.map(x => `${at}: ${x}`)); wrong.push(...m.wrong.map(x => `${at}: ${x}`)); broken.push(...m.broken.map(x => `${at}: ${x}`));
          if (SHOTS) { await page.evaluate(put, me); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${at}.png` }); }
        }
      }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, wrong, broken, log }, null, 1));
      t.diagnostic(`${broken.length} words, turns or marks over two lines; lowest contrast ${Math.min(...Object.values(log).map(m => m.low))}; smallest key ${Math.min(...Object.values(log).map(m => m.least))} px`);
      assert.deepEqual({ found, wrong, errors, broken: STRICT ? broken : [] }, { found: [], wrong: [], errors: [], broken: [] });
      await NK.assertKeyless(ctx, assert);
    } finally { await ctx.close(); }
  });
} });
