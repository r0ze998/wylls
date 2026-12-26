// The words of the buildings on tiles are readable (p3-plots-phone-readability, 2026-12-25): hud/plots.mjs on the real game
// page over the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), in a sample world
// that puts every building on a tile. Everywhere a player meets them:
//   the Village card's line for each building, the hand's build fan (a list on a phone), the card of lit tiles, the tags the
//   map writes at a tile and over the lit tiles (read from the canvas's own calls), and the notices once a tile was pressed
//   ("started", refused), which the sample world in the fixture server answers. (The line that names another village's
//   buildings stands on the inspect card: inspect-readable.screen.mjs, #948.)
// The tiles are put in the page's own record (the richest a tile can be: wheat, a lake, two neighbours lifted, new land),
// and the page's own code draws them. Measured in the browser at 390 x 844 and 1440 x 900, in both languages: no words are
// cut, run out of their row or token, lie over other words or leave the screen, no word or rate is broken over two lines,
// keys are large enough and can be pressed, contrast is 4.5 : 1 or more. Muted; nothing is signed, nothing leaves this machine.
// LEFT TO A STYLESHEET (frontier.css, closed to this task): the rules in WANTED. What they mend is told as a `todo`, and the
// check lays them over the page to see that it is mended. When they are in frontier.css, empty LEFT and WANTED. (The last of
// them, whole words in the Japanese notices, comes with #955 by the class `village-read`.)
//   PORT=<first of four ports> (default: any free ones)   SHOTS=<directory for pictures and measurements>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
const VIEWS = [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]].flatMap(v => ['ja', 'en'].map(lang => [...v, lang]));
const LEFT = [[/^tiles-/, /^a key of \d+ x 40: /], [/^fan-/, /^out of its token: Best: /], [/^notice-/, /^a word on two lines: /]];
const WANTED = `@media (max-width: 759px) { #hand-pop[data-pick="build"] .plot-row { min-height: 44px; } }
.hand-pop[data-mode="fan"] .fan-tok .fan-plot { margin: 0 -4px; padding: 0; }
.hand-pop[data-mode="card"] :is(.fan-plot, .fan-yield) { white-space: normal; }
:lang(ja) .toast-text { word-break: auto-phrase; }`;
// (a world for each view: the four run side by side, and each builds in its own)
const srv = [], portOf = s => Number(new URL(s.url).port);
let browser;
before(async () => {
  for (const i of VIEWS.keys()) { const s = await startServer({ port: process.env.PORT ? Number(process.env.PORT) + i : 0, keyless: true }); srv.push(s); s.stage('holding'); s.live(true, { territory: true, landClaim: true, plots: true, smallStart: true, nations: true, neighbours: true, paused: true }); }
  browser = await chromium.launch(muted(NK.launchOptions(...srv.map(portOf)))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); for (const s of srv) await s.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}
/** Every line written on the map since `__said` was emptied, with where it stands on the screen (CSS px). */
function hear() {
  globalThis.__said = [];
  const P = CanvasRenderingContext2D.prototype, write = P.fillText;
  P.fillText = function (text, x, y, ...most) {
    if (this.canvas.id === 'frontier-map' && globalThis.__said.length < 20_000) {
      const w = this.measureText(text).width, l = this.textAlign === 'center' ? x - w / 2 : this.textAlign === 'right' ? x - w : x, k = this.canvas.width / this.canvas.getBoundingClientRect().width, M = this.getTransform();
      globalThis.__said.push({ text: String(text), left: M.transformPoint({ x: l, y }).x / k, right: M.transformPoint({ x: l + w, y }).x / k });
    }
    return write.call(this, text, x, y, ...most);
  };
}

/** Put a set of tiles in the page's record, and open the Village card or the hand's build card over it. */
async function put({ tiles, open, turns = false, far = false }) {
  const { FS, activeHolding, invalidate } = await import('/frontier/fstate.mjs'), { setTurnTerms } = await import('/frontier/clock.mjs');
  const kept = globalThis.__kept ??= FS.plots, at = kept.options[0], h = activeHolding(FS);
  const T = (i, terrain, parts = {}, more = {}) => ({ ...at[i], terrain, resource: 0, stack: false, level: 1, land: i ? 'edge' : 'home', ...more, parts: { terrain: 0, resource: 0, adjacency: 0, ...parts }, bonus: Object.values(parts).reduce((a, b) => a + b, 0) });
  // (terrain: 0 grassland, 1 plains, 2 forest, 3 hills, 4 mountain; resource: 1 wheat, 2 iron, 3 horses)
  const rich = {
    0: [T(0, 0, { terrain: 3, resource: 3, water: 2 }, { resource: 1, stack: true, level: 2 }), T(1, 0, { terrain: 3, resource: 3, water: 2 }, { resource: 1 }), T(2, 1, { terrain: 2 }), T(3, 2), T(4, 3, {}, { land: 'home', stack: true, level: 3 })],
    1: [T(0, 2, { terrain: 3 }, { resource: 3 }), T(1, 2, { terrain: 3 }, { resource: 3 })],
    2: [T(0, 3, { terrain: 2 }, { stack: true, level: 3, lift: { Gold: 2, Science: 1 } }), T(1, 3, { terrain: 2 }, { lift: { Gold: 2, Science: 2 } }), T(2, 0)],
    3: [T(1, 4, { terrain: 2, resource: 2 }, { resource: 2, lift: { Gold: 2, Science: 2 } }), T(0, 3, { terrain: 2, resource: 2 }, { resource: 2, lift: { Gold: 2 } })],
    4: [T(2, 1, { adjacency: 2, water: 2 }, { resource: 3 }), T(0, 0)],
    5: [T(1, 0, { adjacency: 2 }), T(0, 1, { adjacency: 1 }), T(2, 2)],
  };
  // (two tiles that give the same: "nearest", the longest the Village card's line gets)
  const near = Object.fromEntries(Object.keys(rich).map(i => [i, [T(0, 0, { terrain: 3, resource: 3 }, { resource: 1 }), T(1, 0, { terrain: 3, resource: 3 }, { resource: 1 })]]));
  FS.plots = { ...kept, options: { world: kept.options, rich, near, none: Object.fromEntries(Object.keys(rich).map(i => [i, []])) }[tiles] };
  setTurnTerms(turns); FS.buildPick = null; FS.mapNote = null;
  if (open === 'village') { FS.hand = null; FS.tab = 'holding'; } else { FS.tab = 'map'; FS.selected = { p: h.p, q: h.q, idx: h.tile }; FS.hand = { pop: 'build' }; }
  // (`far`: the board not at its tile detail — there the build tokens stand in a card, not round the village)
  delete FS.view.lod; if (far) Object.defineProperty(FS.view, 'lod', { configurable: true, get: () => 'province', set() {} }); else FS.view.lod = 'tile';
  invalidate('panel', 'tabs', 'rail', 'map');
  await new Promise(ok => setTimeout(ok, 350));
  if (open === 'village') for (const d of document.querySelectorAll('#hp-build details')) d.open = true;
}

/** What is wrong with the lines `sel` as drawn; `box`: what each has to stay in, `keys`: what has to be large enough. */
function measure([sel, box, keys, min]) {
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 70), out = [], roots = [...document.querySelectorAll(sel)].filter(e => e.checkVisibility() && e.getClientRects().length);
  const nodes = []; for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility()) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const name = { '.fan-tok': 'token', '.plot-row': 'row' }[box] ?? 'box';
  for (const n of nodes) { const e = n.parentElement.closest(box), b = e?.getBoundingClientRect(); if (b) for (const r of rects(n)) if (r.left < b.left + 1 || r.right > b.right - 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) { out.push(`out of its ${name}: ${say(n.data)}`); break; } }
  // (a row scrolled out of the list is drawn as far as the list's edge only)
  const drawn = (r, n) => { const l = n.parentElement.closest('.plot-list')?.getBoundingClientRect(); return l ? { left: Math.max(r.left, l.left), right: Math.min(r.right, l.right), top: Math.max(r.top, l.top), bottom: Math.min(r.bottom, l.bottom) } : r; };
  const words = nodes.flatMap(n => rects(n).map(r => [drawn(r, n), n]));
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 5) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`); });
  for (const e of roots.flatMap(r => [r, ...r.querySelectorAll('*')])) if (e.clientWidth && getComputedStyle(e).overflowX !== 'visible' && !/auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)}`);
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  const split = (n, a, b) => new Set(rects(n, a, b).map(r => Math.round(r.top / 6))).size > 1;
  for (const n of nodes) {
    for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && split(n, s.index, s.index + s.segment.length)) out.push(`a word on two lines: ${s.segment} in ${say(n.data)}`);
    for (const m of n.data.matchAll(/\+[\d,.]+(\/[\p{L}\u2060]+)?/gu)) if (split(n, m.index, m.index + m[0].length)) out.push(`a rate on two lines: ${m[0]} in ${say(n.data)}`);
  }
  // contrast: the words' colour over the nearest painted ground (a gradient or a pattern: its colour nearest to the ink)
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (t, u) => [0, 1, 2].map(i => t[i] * t[3] + u[i] * (1 - t[3])), lum = c => c.slice(0, 3).map(v => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  let low = 99;
  for (const e of new Set(nodes.map(n => n.parentElement))) {
    if (e.closest('[disabled], [aria-disabled="true"], .off')) continue; // (WCAG 1.4.3: a control that cannot be pressed is exempt)
    const ink = rgba(getComputedStyle(e).color), under = []; let fade = 1, ground = null;
    for (let p = e; p; p = p.parentElement) {
      const s = getComputedStyle(p); fade *= Number(s.opacity); if (ground) continue;
      const stops = (s.backgroundImage.match(/rgba?\([^)]*\)/g) ?? []).map(rgba).filter(c => c[3] > .95), c = rgba(s.backgroundColor);
      if (stops.length) ground = stops.sort((a, b) => ratio(ink, a) - ratio(ink, b))[0]; else if (c[3] > .95) ground = c; else if (c[3]) under.push(c);
    }
    ground = under.reduceRight((g, c) => over(c, g), ground ?? [16, 34, 31]); ink[3] *= fade;
    const k = ratio(over(ink, ground), ground); low = Math.min(low, k); if (k < 4.5) out.push(`contrast ${k.toFixed(2)}: ${say(e.textContent)}`);
  }
  const pressed = keys ? [...document.querySelectorAll(keys)].filter(e => e.checkVisibility()) : [];
  for (const k of pressed) { const r = k.getBoundingClientRect(); if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${say(k.textContent)}`); }
  // each line and key can be brought into view, with nothing over it
  for (const e of new Set([...nodes.map(n => n.parentElement), ...pressed])) {
    e.scrollIntoView({ block: 'center', inline: 'center' });
    const r = [...e.getClientRects()].find(x => x.width > 1), hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    if (r.left < 0 || r.right > innerWidth) out.push(`off the screen: ${say(e.textContent)}`); else if (!e.contains(hit) && !(hit?.contains(e) && hit !== document.body)) out.push(`under ${hit?.id || hit?.className || hit?.tagName || 'nothing'}: ${say(e.textContent)}`);
  }
  for (const r of roots) for (const p of [r, ...r.querySelectorAll('*')]) { p.scrollTop = 0; p.scrollLeft = 0; }
  return { out: [...new Set(out)], low: Math.round(low * 100) / 100, lines: roots.length, text: roots.map(r => r.innerText).join('\n') };
}

describe('the words of the buildings on tiles', { concurrency: 4 }, () => { for (const [i, [name, width, height, min, lang]] of VIEWS.entries()) test(`${name}, ${lang}`, { timeout: 180_000 }, async t => {
  const s = srv[i], phone = name === 'phone', ja = lang === 'ja', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: ja ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, s.viewer, { lang }); await ctx.addInitScript(quiet); await ctx.addInitScript(hear); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), errors = [], log = {}, found = [], left = [], tags = {};
    page.on('pageerror', e => errors.push(String(e)));
    const open = async () => { await page.goto(`${NK.pageBase(portOf(s))}/frontier/index.html`, { timeout: 60_000 }); await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 }); await until(page, async () => (await import('/frontier/fstate.mjs')).FS.plots?.v === 1); await page.waitForTimeout(1200); };
    const shot = async n => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${n}.png` }); };
    await open();
    // (while the states are looked at, the page's own next reads wait: they would draw the world's record over the state)
    const reads = u => /^\/(h|gw)\//.test(u.pathname), hold = () => {};
    await page.route(reads, hold); await page.waitForTimeout(300);
    const look = async (state, args) => {
      const m = log[state] = await page.evaluate(measure, args), rest = m.out.filter(x => LEFT.some(([s, r]) => s.test(state) && r.test(x)));
      assert.ok(m.lines, `${state}: nothing on the screen`);
      found.push(...m.out.filter(x => !rest.includes(x)).map(x => `${state}: ${x}`)); left.push(...rest.map(x => `${state}: ${x}`));
      assert.doesNotMatch(m.text, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, state);
      if (rest.length) {
        await page.evaluate(css => { const x = new CSSStyleSheet(); x.replaceSync(css); document.adoptedStyleSheets = [x]; }, WANTED);
        found.push(...(await page.evaluate(measure, args)).out.map(x => `${state}, under the wanted rules: ${x}`)); await shot(`${state}-wanted`);
        await page.evaluate(() => { document.adoptedStyleSheets = []; });
      }
      await shot(state);
    };
    const turns = [false, true], T = b => (b ? '-turns' : '');
    for (const tiles of ['near', 'rich', 'none']) for (const b of turns) {
      await page.evaluate(put, { tiles, open: 'village', turns: b });
      await page.evaluate(() => document.querySelector('.br-plot').scrollIntoView({ block: 'center' }));
      await look(`village-${tiles}${T(b)}`, ['#hp-build .br-plot', '.build-row', null, min]);
    }
    for (const [tiles, b, far] of [['rich', false], ['rich', true], ['none', false], ...(phone ? [] : [['rich', true, true]])]) {
      const state = `fan-${tiles}${T(b)}${far ? '-card' : ''}`;
      // (the list opens as a fan only once the map has drawn the village, on a slow machine after the list; and the map makes room for
      //  the fan once per opening, app.mjs placeHandPop: so the list is closed before it is opened again)
      const list = page.locator(`#hand-pop[data-mode="${phone || far ? 'card' : 'fan'}"] .fan-plot`).first();
      for (let i = 0; i < 6; i++) {
        if (i) await page.evaluate(async () => { const { FS, invalidate } = await import('/frontier/fstate.mjs'); FS.hand = null; invalidate('panel', 'tabs', 'rail', 'map'); await new Promise(ok => setTimeout(ok, 350)); });
        await page.evaluate(put, { tiles, open: 'hand', turns: b, far }); if (await list.waitFor({ timeout: 2000 }).then(() => true, () => false)) break;
      }
      await list.waitFor(); await page.waitForTimeout(400);
      await look(state, ['#hand-pop .fan-plot', '.fan-tok', null, min]);
      assert.equal(log[state].lines, 6);
    }
    // the card of lit tiles and what the map writes for it
    const said = async (state, want) => {
      const lines = [...new Map((await page.evaluate(() => globalThis.__said)).filter(x => want.test(x.text)).map(x => [x.text, x])).values()]; tags[state] = lines;
      assert.ok(lines.length, `${state}: the map says nothing like ${want}`);
      for (const x of lines) if (x.left < 0 || x.right > width) found.push(`${state}: off the screen on the map: ${x.text} [${Math.round(x.left)}, ${Math.round(x.right)}]`);
    };
    const pick = async (item, b) => {
      await page.evaluate(put, { tiles: 'rich', open: 'hand', turns: b }); await page.evaluate(() => { globalThis.__said = []; });
      await page.locator(`#hand-pop [data-act="build"][data-item="${item}"]`).evaluate(e => { e.removeAttribute('disabled'); e.removeAttribute('aria-disabled'); e.click(); });
      await page.locator('#hand-pop[data-pick="build"] .plot-row').first().waitFor(); await page.waitForTimeout(700);
    };
    for (const [item, b] of [[0, true], [2, true], [3, true], [4, true], [5, true], [0, false], [3, false]]) {
      const state = `tiles-${item}${T(b)}`; await pick(item, b);
      await look(state, ['#hand-pop', '.plot-row', '#hand-pop button', min]);
      await said(state, ja ? /マスを選ぶ|いちばん良い/ : /choose a tile|Best/);
      for (const k of ['ArrowRight', 'ArrowDown', 'ArrowLeft']) { await page.keyboard.press(k); await page.waitForTimeout(120); }
      await said(`${state}-stepped`, /\+\d/);
      if (item === 2) { // a press beside the lit tiles: the longest building name in Japanese
        await page.evaluate(() => { globalThis.__said = []; });
        const at = await page.evaluate(() => { const r = document.getElementById('frontier-map').getBoundingClientRect(); for (let y = 320; y < 460; y += 20) for (const x of [40, 60, r.width - 60]) if (document.elementFromPoint(x, y)?.id === 'frontier-map') return { x, y }; return null; });
        assert.ok(at); await (phone ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y)); await page.waitForTimeout(350);
        await shot('missed'); await said('missed', ja ? /光っているマス/ : /Press a lit tile/);
        assert.equal(/Esc/.test(tags.missed[0].text), !phone, 'the Esc key is named only where there may be one');
      }
      await page.locator('#hand-pop [data-act="plot-cancel"]').click(); await page.waitForTimeout(150);
    }
    // the notices: a building started, and every reason the world gives for refusing a tile (this fixture world signs no
    // order, so a real press is answered by its refusal; the words are given to the page's own notice)
    for (const what of ['started', 'started-new', 'NotYourLand', 'NotYourLand-small', 'EdgeUpkeep', 'PlotBlocked', 'PlotTerrain', 'PlotTaken', 'PlotFull', 'NoPlot']) {
      await page.evaluate(async w => {
        const { FS, invalidate } = await import('/frontier/fstate.mjs'), { setTurnTerms } = await import('/frontier/clock.mjs'), P = await import('/frontier/hud/plots.mjs'), [code, small] = w.split('-');
        setTurnTerms(true); FS.hand = null; FS.buildPick = null; FS.tab = 'map'; FS.selected = null;
        const o = FS.plots.options[0][small ? 1 : 0], ok = code === 'started';
        FS.notice = { ok, ...(ok ? {} : { code: 'PlotRule', retry: false }), text: () => (ok ? P.plotPlacedWords(0, o) : P.plotRefusalText(code, 2, !!small)) }; invalidate('panel', 'tabs', 'rail', 'map');
      }, what);
      await page.waitForTimeout(350); await look(`notice-${what}`, ['#feed > *', '#feed > *', '#feed button', min]);
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ found, left, tags, log }, null, 1));
    assert.deepEqual(found, []);
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
    await t.test('left to a stylesheet', { todo: 'the rules in WANTED, for frontier.css' }, () => assert.deepEqual(left, []));
  } finally { await ctx.close(); }
}); });
