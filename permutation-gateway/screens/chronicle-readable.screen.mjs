// The chronicle and the war digest are readable (p3-chronicle-phone-readability, 2026-12-25): the spectator page on the
// fixture server (server.mjs: a FIXTURE herald, no chain), its sheet given long worst-case records through the page's own
// renderer, at 390 x 844 and 1440 x 900 in both languages. Measured in the browser: nothing runs out of the sheet or over
// other words, a turn and a "yours" mark stay on one line, a wrapped line starts under its first, a heading stands clear
// of the list before it, keys are large enough and can be reached. Muted; no storage holds a key.
//   PORT=<port> (default: any free one)   CSS_FILE=<frontier.css to try instead>
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

let srv, browser;
before(async () => { srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); browser = await chromium.launch(muted()); });
after(async () => { await browser?.close(); await srv?.close(); });

function init(lang) {
  localStorage.setItem('ps-lang', lang); localStorage.setItem('ps-fintro:v1', '1');
  localStorage.setItem('ps-ffx:v1', JSON.stringify({ muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ on: false }));
}
/** Long lines of every kind, painted by the page's own chronicle screen into its own sheet (kept there over the page's redraws). */
async function paint() {
  const C = await import('/frontier/screens/chronicle.mjs'), rec = (seq, record) => ({ seq: String(seq), record });
  const chronicle = [rec(1, { name: 'PROVINCE_OPEN', p: -12, q: 7, site_count: 6, bell: 1201 }), rec(2, { name: 'TRANSIT_SETTLED', outcome: 2, bell: 1241 })];
  for (let i = 0; i < 4; i++) chronicle.push(rec(10 + 4 * i, { name: 'DEPART', host_id: 1n, origin_p: -12, origin_q: 7, origin_tile: 12, arrive_bell: 1244 + i, bell: 1236 + i }),
    rec(11 + 4 * i, { name: 'REVEAL', p: -12, q: 7, tile: 30, arrive: 1243 + i, bell: 1238 + i }), rec(12 + 4 * i, { name: 'CLASH', p: -12 + i, q: 7, bell: 1240 + i, engagements: 3 }));
  const events = [[1241, 'keep_taken', -12, 7, 1, 3], [1242, 'keep_contest', 11, -9, 5, 1], [1238, 'keep_taken', 11, -10, 0, 1], [1237, 'keep_taken', 4, -9, 2, 5]].map(([bell, kind, p, q, from, to], i) => ({ seq: `k${i}`, bell, kind, p, q, from, to }));
  const FS = { nowBell: 1244, chronicle, chronicleRead: { ok: true }, conquest: { events }, citizen: { faction: 1 }, isMine: r => r.name === 'DEPART' };
  const body = document.getElementById('panel-body'), put = () => { body.innerHTML = String(C.render(FS)); body.firstElementChild.dataset.rich = '1'; body.querySelectorAll('details').forEach(d => { d.open = true; }); };
  put(); new MutationObserver(() => { if (!body.firstElementChild?.dataset.rich) put(); }).observe(body, { childList: true });
}
function measure(min) {
  const body = document.getElementById('panel-body'), out = [], B = body.getBoundingClientRect(), say = e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 50);
  const rects = n => { const g = document.createRange(); g.selectNodeContents(n); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (body.scrollWidth > body.clientWidth + 1) out.push(`the sheet scrolls sideways: ${body.scrollWidth} > ${body.clientWidth}`);
  const words = [], w = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) if (n.data.trim()) for (const r of rects(n)) { words.push([r, n]); if (r.left < B.left || r.right > B.right) out.push(`out of the sheet: ${n.data.trim()}`); }
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1, i + 40)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${n.data.trim()} / ${m.data.trim()}`); });
  const oneLine = e => new Set(rects(e).map(r => Math.round(r.bottom / 8))).size <= 1;
  for (const e of body.querySelectorAll('.hl-go .muted, .mine-mark')) if (!oneLine(e)) out.push(`broken over two lines: ${say(e)} in "${say(e.closest('li'))}"`);
  // a nation's mark stands on the line of the name after it
  for (const m of body.querySelectorAll('.war-digest .swatch')) {
    const w = document.createTreeWalker(m.closest('li'), NodeFilter.SHOW_TEXT); w.currentNode = m; let n = w.nextNode(); while (n && !n.data.trim()) n = w.nextNode();
    const at = n.data.search(/\S/), g = document.createRange(); g.setStart(n, at); g.setEnd(n, at + 1);
    const a = m.getBoundingClientRect(), b = g.getBoundingClientRect(); if (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) < 4) out.push(`a mark parted from its name: ${say(m.closest('li'))}`);
  }
  // a province's ring is one piece (「第12輪の州」, "ring 9")
  for (const li of body.querySelectorAll('.war-digest li')) for (let w = document.createTreeWalker(li, NodeFilter.SHOW_TEXT), n; (n = w.nextNode());) for (const m of n.data.matchAll(/第\u2060?\d+輪の\u2060?州|ring\s\d+/g)) {
    const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); if (new Set([...g.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.bottom / 8))).size > 1) out.push(`a ring on two lines: ${say(li)}`);
  }
  let wrapped = 0;
  for (const s of body.querySelectorAll('.war-digest .hl-go > span')) {
    // (a line that begins with the second nation begins with its mark; the first nation's mark hangs before the words)
    const lefts = new Map(), tw = document.createTreeWalker(s, NodeFilter.SHOW_TEXT), drawn = []; for (let n; (n = tw.nextNode());) if (n.data.trim()) drawn.push(...rects(n));
    for (const r of [...drawn, ...[...s.querySelectorAll('.nowrap > .swatch')].map(m => m.getBoundingClientRect())]) { const y = [...lefts.keys()].find(k => Math.abs(k - r.bottom) < 10) ?? r.bottom; lefts.set(y, Math.min(lefts.get(y) ?? 1e9, r.left)); }
    const xs = [...lefts.values()]; if (xs.length > 1) { wrapped++; if (Math.max(...xs) - Math.min(...xs) > 3) out.push(`a wrapped line does not start under its first (${xs.map(Math.round)}): ${say(s)}`); }
  }
  for (const p of body.querySelectorAll('.digest-part + .digest-part')) { const gap = p.getBoundingClientRect().top - p.previousElementSibling.getBoundingClientRect().bottom; if (gap < 8) out.push(`a heading ${gap} px from the list before it: ${say(p.querySelector('h4'))}`); }
  const starts = new Set([...body.querySelectorAll('.chron-lines .chron-text')].map(e => Math.round(e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingLeft)))); if (starts.size !== 1) out.push(`the chronicle's lines start at ${[...starts]}`);
  for (const k of body.querySelectorAll('button, summary')) {
    const r = k.getBoundingClientRect(); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${r.width | 0} x ${r.height | 0}: ${say(k)}`);
    k.scrollIntoView({ block: 'center' }); const q = k.getBoundingClientRect(), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2); if (!k.contains(at)) out.push(`a key under ${at?.id || at?.className}: ${say(k)}`);
  }
  return { out, wrapped, lines: body.querySelectorAll('li').length };
}

for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['en', 'ja']) {
  test(`${name}, ${lang}: every line of the digest and the chronicle can be read, every key pressed`, async () => {
    const ctx = await browser.newContext({ viewport: { width, height }, ...(min === 44 ? { isMobile: true, hasTouch: true } : {}) });
    try {
      await ctx.addInitScript(init, lang);
      const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
      if (process.env.CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: await readFile(process.env.CSS_FILE) }));
      await page.goto(`${srv.url}/frontier/spectate.html`);
      await page.locator('.chronicle-card').waitFor({ state: 'attached', timeout: 20_000 });
      const h = page.locator('[data-sheet-handle]');
      if (await h.isVisible()) { for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) await h.click(); await page.waitForTimeout(400); }
      await page.evaluate(paint);
      const m = await page.evaluate(measure, min);
      assert.ok(m.lines > 20 && m.wrapped > 0, `the lists are there and some line wraps (${m.lines}, ${m.wrapped})`);
      assert.deepEqual([...new Set(m.out)], []);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}
