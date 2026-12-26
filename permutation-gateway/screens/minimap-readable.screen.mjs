// The minimap and its lens buttons are readable (p3-minimap-phone-readability, 2026-12-25): the real pages on the fixture
// server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). The game page, the spectator's page and
// the practice page at 390 x 844 (one layers button and its list; the round map is not shown there) and 1440 x 900 (the
// row of lens keys over the round map), in both languages, under each of the four lenses: no word is cut, broken or
// faint, every key is large enough and free of what stands around it, a press changes the lens, and on the round map the
// free sites and the clash have an edge that tells them from the land under them. Muted; nothing is sent.
// One fault stands today, a `todo` below: on a phone the search field (and, in the banner prototype's sample world, its
// score and its tag) lies over the open list. The rule belongs in frontier.css, which another open change holds; drop the
// `todo` with it. In the phones' block, after `.lenses[data-open="true"] .lens-list`:
//   .minimap:has(.lenses[data-open="true"]) { z-index: 76; }
//   PORT=<first of two ports> (default: any free ones)   SHOTS=<directory>   CSS_FILE=<rules to try on top of the page's>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, FIRST = Number(process.env.PORT ?? 0);
const LENSES = ['realm', 'war', 'land', 'settle'];
const WORDS = { ja: ['国の色', '軍事', '地形', '空き地', '地図の見かた'], en: ['Nations', 'Military', 'Terrain', 'Free sites', 'Reading the map'] };
let plain, claims, browser;
const portOf = s => Number(new URL(s.url).port);
before(async () => {
  plain = await startServer({ port: FIRST, keyless: true }); plain.stage('holding');
  claims = await startServer({ port: FIRST && FIRST + 1, keyless: true }); claims.stage('holding'); claims.live(true, { claims: true, paused: true });
  browser = await chromium.launch(muted(NK.launchOptions(portOf(plain), portOf(claims)))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await plain?.close(); await claims?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}
async function open(srv, place, { phone, lang }) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', reducedMotion: 'reduce' });
  await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
  const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
  if (process.env.CSS_FILE) await page.route('**/frontier/frontier.css*', async r => r.fulfill({ contentType: 'text/css', body: `${await readFile(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8')}\n${await readFile(process.env.CSS_FILE, 'utf8')}` }));
  await page.goto(`${NK.pageBase(portOf(srv))}/frontier/${place}.html`);
  await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading' && document.querySelector('#lenses .lens'), null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const press = l => (phone ? l.tap({ timeout: 5000 }) : l.click({ timeout: 5000 }));
  const list = async () => { if (phone && await page.locator('#lenses').getAttribute('data-open') !== 'true') await press(page.locator('.lens-toggle')); await page.waitForTimeout(250); };
  return { ctx, page, errors, press, list };
}
/** The words and keys of the lenses as drawn, and what is wrong with them. (`pointer-events` are set on while it asks what lies on top: a label that lets presses through still hides words.) */
function measure(min) {
  const root = document.getElementById('lenses'), out = [], covered = [], boxes = [], words = [];
  const style = document.head.appendChild(document.createElement('style')); style.textContent = '* { pointer-events: auto !important; } .map-stage *, .map-dress, .map-light { pointer-events: none !important; }';
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('the page is wider than the screen');
  for (const k of root.querySelectorAll('button')) {
    const r = k.getBoundingClientRect(); if (r.width < 2 || getComputedStyle(k).visibility !== 'visible') continue;
    const name = k.dataset.lens ?? k.dataset.act;
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push(`off the screen: ${name}`);
    for (const b of boxes) if (Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1) out.push(`keys over keys: ${name}`);
    boxes.push(r);
    for (const x of [.25, .5, .75]) for (const y of [.25, .5, .75]) { const at = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); if (!k.contains(at)) covered.push(`${name} under ${at?.closest('[id]')?.id}`); }
    const t = k.querySelector('.lens-text'); if (!t || !t.getClientRects().length) continue;
    const g = document.createRange(); g.selectNodeContents(t); const lines = [...g.getClientRects()];
    if (lines.length !== 1) out.push(`broken over ${lines.length} lines: ${t.textContent}`);
    if (lines.some(l => l.left < r.left + 4 || l.right > r.right - 4 || l.top < r.top || l.bottom > r.bottom)) out.push(`out of its key: ${t.textContent}`);
    words.push({ text: t.textContent, colour: getComputedStyle(t).color, box: { x: r.left, y: r.top, width: r.width, height: r.height } });
  }
  style.remove();
  return { out, covered: [...new Set(covered)], words, pressed: [...root.querySelectorAll('.lens[aria-pressed="true"]')].map(k => k.dataset.lens) };
}
/** The contrast of a colour with the commonest colour of a picture of its key. */
async function contrast([png, colour]) {
  const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, n = new Map(); let best = null;
  for (let i = 0; i < d.length; i += 4) { const k = [d[i] >> 3, d[i + 1] >> 3, d[i + 2] >> 3].join(), v = (n.get(k) ?? 0) + 1; n.set(k, v); if (!best || v > best.v) best = { v, rgb: [d[i], d[i + 1], d[i + 2]] }; }
  const L = rgb => { const [r, gr, b] = rgb.map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * gr + .0722 * b; };
  const a = L(colour.match(/[\d.]+/g).slice(0, 3).map(Number)), b = L(best.rgb); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
/**
 * The round map as painted: for each mark it holds under the lens (the page's own records and survey), how much darker
 * its edge is than its middle (contrast), on at least 8 of 12 points around it (another mark may stand on the rest).
 */
async function marks(lens) {
  const { FS } = await import('/frontier/fstate.mjs'), M = await import('/frontier/hud/minimap.mjs'), { provincePixel, PROVINCE_CIRCUMRADIUS } = await import('/frontier/map/layers.mjs');
  const cv = document.getElementById('minimap-canvas'), px = M.MINIMAP_PX, k = cv.width / px, g = cv.getContext('2d'), recs = [...FS.overviews.values()].flatMap(o => o.provinces), sv = FS.survey, limited = sv && !sv.showAll;
  const fr = M.frameOf(FS.world.ringsOpen + 1, px), r = PROVINCE_CIRCUMRADIUS * fr.k * 1.02;
  const at = (x, y) => [...g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3);
  const L = rgb => { const [a, b, c] = rgb.map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * a + .7152 * b + .0722 * c; };
  const { TILE_OFFSETS } = await import('/frontier/fgeo.mjs'), centre = TILE_OFFSETS.findIndex(o => o.q === 0 && o.r === 0), out = [];
  for (const rec of recs) {
    const free = rec.sites.filter(s => s === 0).length, size = lens === 'settle' ? free && Math.min(r * .6, 1 + free * .5) : rec.clash && Math.max(1.6, r * .32);
    if (!size || (limited && (lens === 'settle' ? sv.province(rec.p, rec.q).max < 2 : sv.levelOf(rec.p, rec.q, centre) < 3))) continue;
    const c = provincePixel(rec.p, rec.q), o = fr.toPx(c.x, c.y), edge = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return Math.min(...[-.5, 0, .5].map(d => L(at(o.x + Math.cos(a) * (size + d), o.y + Math.sin(a) * (size + d))))); });
    edge.sort((a, b) => a - b);
    out.push({ p: rec.p, q: rec.q, edge: edge[7], middle: L(at(o.x, o.y)) });
  }
  return out.map(m => ({ ...m, ratio: (m.middle + .05) / (m.edge + .05) }));
}

describe('the minimap and its lens buttons', { concurrency: 4 }, () => {
  for (const place of ['index', 'spectate', 'practice']) for (const phone of [true, false]) for (const lang of ['ja', 'en']) {
    const name = `${place}-${phone ? 'phone' : 'desktop'}-${lang}`;
    test(`${name}: every lens can be read and pressed`, async () => {
      const { ctx, page, errors, press, list } = await open(plain, place, { phone, lang }), found = [], names = WORDS[lang].slice(0, place === 'index' ? 5 : 4);
      try {
        const x = page.locator('.panel-close');
        if (!phone && await page.locator('#panel').getAttribute('data-drawer') === 'open' && await x.isVisible()) await press(x);
        assert.equal(await page.locator('#minimap-canvas').isVisible(), !phone, 'the round map is a desktop\'s');
        // (a gold ring breathes round the viewer's own pip and passes over a mark that stands beside it, here the clash: the round
        //  map is read as painted at the end of a breath, when the ring is gone; the effects clock stands there)
        await page.evaluate(async () => { const { clock } = await import('/frontier/fx/clock.mjs'); clock.seek(Math.ceil(clock.now() / 1.8) * 1.8 + 1.79); });
        for (const lens of [...LENSES.slice(1), 'realm']) {
          await list(); await press(page.locator(`.lens[data-lens="${lens}"]`));
          if (phone) assert.equal(await page.locator('#lens-list').isVisible(), false, 'choosing puts the list away');
          await list();
          const m = await page.evaluate(measure, phone ? 44 : 24);
          assert.deepEqual(m.pressed, [lens]);
          assert.deepEqual(m.words.map(w => w.text), phone ? names : [names[LENSES.indexOf(lens)]]);
          found.push(...[...m.out, ...m.covered].map(f => `${lens}: ${f}`));
          for (const w of m.words) { const c = await page.evaluate(contrast, [(await page.screenshot({ clip: w.box })).toString('base64'), w.colour]); if (c < 4.5) found.push(`${lens}: ${w.text} at ${c.toFixed(2)}:1`); }
          if (!phone && lens !== 'land') {
            // (on the game page: the marks of what the viewer has surveyed; the fixture's clash is in the viewer's own sight)
            const got = await page.evaluate(marks, lens); assert.ok(got.length, `${lens}: no mark on the round map`);
            for (const g of got) if (g.ratio < 3) found.push(`${lens}: the mark at ${g.p},${g.q} against its edge ${g.ratio.toFixed(2)}:1`);
          }
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lens}.png` });
        }
        assert.deepEqual({ found, errors }, { found: [], errors: [] });
        await NK.assertKeyless(ctx, assert);
      } finally { await ctx.close(); }
    });
  }
  for (const lang of ['ja', 'en']) test(`phone, ${lang}: nothing lies over the open list`, { todo: process.env.CSS_FILE ? false : 'a rule for frontier.css: see the head of this file' }, async () => {
    const found = [];
    for (const [kind, srv] of [['search', plain], ['prototype', claims]]) {
      const { ctx, page, press, list } = await open(srv, 'index', { phone: true, lang });
      try {
        if (kind === 'search') { await press(page.locator('#search-btn')); await page.fill('#map-search-q', lang === 'ja' ? 'ア' : 'A'); await page.locator('.search-hit').first().waitFor({ timeout: 5000 }); }
        await list();
        const m = await page.evaluate(measure, 44); found.push(...[...m.out, ...m.covered].map(f => `${kind}: ${f}`));
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/over-${kind}-${lang}.png` });
      } finally { await ctx.close(); }
    }
    assert.deepEqual(found, []);
  });
});
