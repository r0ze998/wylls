// The Hall of Records is readable (p3-hall-phone-readability, 2026-12-25): the real page (frontier/hall.html with its own
// style, words and data files) from a static file server on 127.0.0.1, no herald, no key, nothing sent. Drawn: the sample
// hall, the arena walkthrough (all matches open; one card edited by the page's own button), long names, the status line
// while the files are read, and the line for a hall file that is missing. Measured in the browser at 390 x 844 and
// 1440 x 900 in both languages: nothing is cut or runs off the screen (the leaderboard may scroll in its own box, and
// then the General's name stays in sight), no words lie over other words, no Japanese word of the page is broken over two lines (a General's own name may be), the
// words stand out from their ground (4.5 : 1, opacity counted) and every key is large enough. Muted.
//   PORT=<port> (default: any free one)   SHOTS=<directory>   CSS_FILE=<hall/hall.css to try instead>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { muted } from '../../scripts/browser/muted.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/', import.meta.url));
const SHOTS = process.env.SHOTS ?? null;
const TYPE = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };
let server, base, browser;
before(async () => {
  server = createServer(async (q, r) => {
    const f = normalize(join(WEB, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    try {
      if (!f.startsWith(WEB.endsWith(sep) ? WEB : WEB + sep) || !TYPE[extname(f)]) throw new Error('no');
      const body = await readFile(process.env.CSS_FILE && f.endsWith('/hall/hall.css') ? process.env.CSS_FILE : f);
      r.writeHead(200, { 'content-type': TYPE[extname(f)] }).end(body);
    } catch { r.writeHead(404).end(); }
  });
  await new Promise((ok, no) => server.once('error', no).listen(Number(process.env.PORT ?? 0), '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}/frontier/hall.html`;
  browser = await chromium.launch(muted({ channel: 'chromium' })); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); await new Promise(ok => server?.close(ok) ?? ok()); });

const STATES = ['sample', 'walk', 'edited', 'long', 'loading', 'missing'];

/** What is wrong with the page as it is drawn; keys under `min` px. */
function measure(min) {
  const root = document.getElementById('hall'), out = [], say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60);
  const shown = e => e.checkVisibility({ checkVisibilityCSS: true });
  const nodes = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n);
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is wider than the screen: ${document.documentElement.scrollWidth}`);
  const wrap = root.querySelector('.hall-table-wrap'), words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (!wrap.contains(n.parentElement) && (r.left < 0 || r.right > innerWidth)) out.push(`off the screen: ${say(n.data)}`);
  for (const box of root.querySelectorAll('.hall-general, .hall-card, .hall-walk')) if (shown(box)) { const c = box.getBoundingClientRect(); for (const [r, n] of words) if (box.contains(n) && (r.left < c.left || r.right > c.right || r.bottom > c.bottom)) out.push(`out of its card: ${say(n.data)}`); }
  words.sort((x, y) => x[0].top - y[0].top);
  words.forEach(([a, n], i) => { for (let j = i + 1; j < words.length && words[j][0].top < a.bottom; j++) { const [b, m] = words[j]; if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); } });
  const rgba = s => { const [r, g, b, a = 1] = s.match(/[\d.]+/g).map(Number); return [r, g, b, a]; }, lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const mix = (t, u, a) => [0, 1, 2].map(i => t[i] * a + u[i] * (1 - a));
  // (an element's opacity mixes its words AND its ground with what is behind it)
  const paint = e => { const up = []; for (let a = e; a; a = a.parentElement) up.unshift(a); let under = [0, 0, 0], ink = null; const layers = up.map(a => { const c = getComputedStyle(a); return [rgba(c.backgroundColor), Number(c.opacity)]; }); const go = (i, back) => { if (i === layers.length) { const f = rgba(getComputedStyle(e).color); return [mix(f, back, f[3]), back]; } const [b, o] = layers[i], [t, g] = go(i + 1, mix(b, back, b[3])); return [mix(t, back, o), mix(g, back, o)]; }; [ink, under] = go(0, under); return [ink, under]; };
  for (const n of nodes) { const [x, y] = paint(n.parentElement).map(lum).sort((p, q) => q - p), c = (x + .05) / (y + .05); if (c < 4.5) out.push(`faint ${c.toFixed(1)}: ${n.parentElement.className} ${say(n.data)}`); }
  for (const n of nodes) { const s = parseFloat(getComputedStyle(n.parentElement).fontSize); if (s < 12) out.push(`small words ${s}px: ${say(n.data)}`); }
  const keys = [...root.querySelectorAll('button, a, summary')].filter(shown).map(k => [say(k.textContent), k.getBoundingClientRect()]);
  for (const [k, r] of keys) if (r.height < min - .5 || r.width < min - .5) out.push(`small key: ${k} ${Math.round(r.width)}x${Math.round(r.height)}`);
  const broken = [];
  if (document.documentElement.lang === 'ja') for (const n of nodes) if (!n.parentElement.matches('h3, .hall-gen, td:nth-child(2)')) for (const s of new Intl.Segmenter('ja', { granularity: 'word' }).segment(n.data)) if (s.isWordLike && s.segment.length > 1 && !/^[\x20-\x7e]+$/.test(s.segment) && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${s.segment} in ${say(n.data)}`);
  // the leaderboard, scrolled to its end: whose row it is can still be read
  if (shown(wrap) && wrap.scrollWidth > wrap.clientWidth + 1) {
    wrap.scrollLeft = wrap.scrollWidth; const c = wrap.getBoundingClientRect();
    for (const tr of wrap.querySelectorAll('tr')) { const td = tr.children[1], r = td.getBoundingClientRect(); if (r.left < c.left - 1 || r.right > c.right) out.push(`the General's name scrolls away: ${say(td.textContent)}`); }
    wrap.scrollLeft = 0;
  }
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.map(([k, r]) => [k, Math.round(r.width), Math.round(r.height)]), board: [wrap.clientWidth, wrap.scrollWidth], text: root.innerText.slice(0, 1500) };
}

describe('the Hall of Records', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) {
  test(`${name}, ${lang}: every state of the page can be read, every key pressed`, async () => {
    const phone = min === 44, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US' });
    try {
      const found = [], broken = [], log = {};
      for (const state of STATES) {
        const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
        const data = { sample: '', long: '', loading: '', missing: '&data=hall/none.json' }[state] ?? '&data=hall/arena-walk.json';
        if (state === 'loading') await page.route('**/hall-sample.json', () => {});
        if (state === 'long') await page.route('**/hall-sample.json', async r => {
          const h = JSON.parse(await readFile(join(WEB, 'frontier/hall/hall-sample.json'), 'utf8')), g = h.generals;
          // (the longest the arena takes: GENERAL_LIMITS of src/frontier/arena/generals.mjs)
          Object.assign(g[0].persona, { name: 'W'.repeat(24), motto: 'M'.repeat(80), style: 'W'.repeat(120), model: 'm'.repeat(60) }); g[0].creator = 'w'.repeat(32);
          Object.assign(g[1].persona, { name: '疾風迅雷鉄壁白鷺風林火山疾風迅雷鉄壁白鷺風林火山' });
          const c = h.cards.find(x => x.tier === 'C'); c.body.fairPlay.acts += 1; // (an edited preview card: its red line on the dimmed card)
          await r.fulfill({ json: h });
        });
        await page.goto(`${base}?lang=${lang}${data}`);
        if (state === 'loading') await page.waitForTimeout(400); else await page.waitForSelector('#hall:not([aria-busy])');
        if (state === 'walk' || state === 'edited') { await page.locator('.hall-steps summary').click(); assert.ok(await page.locator('.hall-steps details[open] li').count() > 10); }
        if (state === 'edited') { await page.locator('#hall-try').click(); await page.waitForSelector('.hall-id.is-bad'); }
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}.png` });
        if (SHOTS && phone && state === 'long') { const b = page.locator('.hall-table-wrap'); await b.evaluate(e => { e.scrollLeft = 1e4; }); await b.screenshot({ path: `${SHOTS}/${name}-${lang}-board-end.png` }); await b.evaluate(e => { e.scrollLeft = 0; }); }
        if (SHOTS && phone && state !== 'edited') await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-long.png`, clip: { x: 0, y: 0, width, height: Math.min(3400, await page.evaluate(() => document.documentElement.scrollHeight)) }, fullPage: true });
        const m = log[state] = await page.evaluate(measure, min);
        found.push(...m.out.map(x => `${state}: ${x}`), ...errors); broken.push(...m.broken.map(x => `${state}: ${x}`)); await page.close();
      }
      if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));
      assert.deepEqual({ found, broken }, { found: [], broken: [] });
    } finally { await ctx.close(); }
  });
} });
