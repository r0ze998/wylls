// p3-search-phone-readability (2026-12-25): the map search (hud/search.mjs) at 390 px and 1440 px. Measured in a browser by
// screens/search-readable.screen.mjs (not run in CI): every one of eight results can be brought clear of the phone's
// sheet, the desktop's left column and a wide paper, no word is broken, the search key keeps its size. This file holds
// the sizes the results' box takes, on a page made of rectangles, and the words. Keyless: it makes no key and signs nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderResults } from '../../permutation-server/web/frontier/hud/search.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/search.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const rect = ([left, top, right, bottom]) => ({ left, top, right, bottom, height: bottom - top, width: right - left });
/** A page of rectangles, and the module's results drawn on it. */
function page(boxes, { height = 844, keyboard = 0, hidden = [] } = {}) {
  const els = {}, observed = [];
  for (const [id, b] of Object.entries(boxes)) els[id] = { box: b, getBoundingClientRect() { return rect(this.box); }, checkVisibility: () => !hidden.includes(id) };
  const res = els['map-search-results'] = { style: {}, childElementCount: 8 };
  let changed = null;
  Object.assign(globalThis, { innerHeight: height, visualViewport: { offsetTop: 0, height: height - keyboard }, document: { getElementById: id => els[id] ?? null }, ResizeObserver: class { constructor(f) { changed = f; } observe(e) { observed.push(e); } } });
  return { fit: n => { renderResults(Array.from({ length: n }, () => ({ kind: 'pin', text: 'x' })), 'x'); return res.style; }, els, observed, changed: () => changed(), style: res.style };
}
const PHONE = { 'map-search-q': [58, 110, 330, 154] }, DESK = { 'map-search-q': [54, 64, 316, 100] };
const whole = s => s.maxHeight === '' || px(s.maxHeight) >= 8 * 46 + 8;   // eight results of one line each
const px = s => (s ? Number(s.replace('px', '')) : null);

// (first: the module watches the first page's sheet for as long as it is loaded)
test('the box is fitted again when the sheet changes its size, and let go when there is room again', () => {
  const p = page({ ...PHONE, panel: [0, 625, 390, 786] }); assert.ok(whole(p.fit(8)));
  assert.ok(p.observed.includes(p.els.panel));
  p.els.panel.box = [0, 364, 390, 786]; p.changed(); assert.ok(158 + px(p.style.maxHeight) <= 364);
  p.els.panel.box = [0, 625, 390, 786]; p.changed(); assert.ok(whole(p.style));
  p.els.panel.box = [0, 807, 390, 844]; p.changed(); assert.equal(p.style.maxHeight, ''); assert.equal(p.style.overflowY, '');
});
test('phone: over the low sheet eight results stand whole; over the half sheet the box scrolls and shows a part of a row', () => {
  assert.ok(whole(page({ ...PHONE, panel: [0, 625, 390, 786] }).fit(8)));
  const s = page({ ...PHONE, panel: [0, 364, 390, 786] }).fit(8), h = px(s.maxHeight);
  assert.ok(158 + h <= 364, `ends at ${158 + h}, the sheet begins at 364`);
  assert.equal(s.overflowY, 'auto'); assert.equal(s.overscrollBehavior, 'contain');
  const part = ((h - 5) % 46) / 46; assert.ok(part > .3 && part < .7, `${part} of a row at the foot`);
  assert.equal(page({ ...PHONE, panel: [0, 364, 390, 786] }).fit(2).maxHeight, '', 'two results need no scrolling');
});
test('phone: the keyboard counts as an edge; a sheet over the field itself, or a hidden one, does not', () => {
  assert.ok(158 + px(page({ ...PHONE, panel: [0, 625, 390, 786] }, { keyboard: 400 }).fit(8).maxHeight) <= 444);
  assert.equal(page({ ...PHONE, panel: [0, 90, 390, 786] }).fit(8).maxHeight, '');
  assert.equal(page({ ...PHONE, panel: [0, 364, 390, 786] }, { hidden: ['panel'] }).fit(8).maxHeight, '');
});
test('desktop: the box ends above the left column, and beside a wide paper', () => {
  const s = page({ ...DESK, rail: [12, 360, 300, 888] }, { height: 900 }).fit(8);
  assert.ok(104 + px(s.maxHeight) <= 360); assert.equal(s.maxWidth, '');
  const w = page({ ...DESK, panel: [272, 112, 1168, 688] }, { height: 900 }).fit(8);
  assert.ok(54 + px(w.maxWidth) <= 272); assert.equal(w.maxHeight, '');
});
test('a long line wraps inside the box, between phrases; the live page\'s CSP takes no style attribute', () => {
  const s = page(DESK, { height: 900 }).fit(0);
  assert.equal(s.contain, 'inline-size'); assert.equal(s.wordBreak, 'auto-phrase');
  assert.doesNotMatch(src, /style="/);
  const own = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, x]) => /\.search-(results|list|hit|none|hint)(?![\w-])/.test(x));
  assert.ok(own.length >= 9, `${own.length} rules`);
  for (const [, x, d] of own) assert.doesNotMatch(d, /nowrap|text-overflow|line-clamp|overflow(-[xy])?:\s*(hidden|clip)/, x);
  assert.match(css, /@media \(max-width: 759px\) \{[^@]*\.search-hit \{ min-height: var\(--target\); \}/);
});
test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const said = [...src.matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  for (const page of ['index', 'practice', 'spectate']) { const row = web(`frontier/${page}.html`).match(/<div class="search-row">[\s\S]*?<\/form>/)[0]; said.push(...[...row.matchAll(/(?:placeholder|aria-label)="([^"]*[^\x00-\x7f][^"]*)"/g)].map(m => m[1])); }
  assert.ok(said.length >= 13, `${said.length} lines read`);
  const en = ['en-frontier', 'en-frontier-play'].flatMap(f => web(`lang/${f}.mjs`).split('\n')); let english = 0;
  for (const s of said) {
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`));
    if (line) { english++; assert.doesNotMatch(line.slice(line.indexOf("':") + 2), /wallet|connect|sign.?up/i, key); }
  }
  assert.ok(english >= 8, `${english} English lines read`);
});
