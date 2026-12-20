// v1-polish-1220: the small layout leftovers of verify-pr823 (D-verify-pr823-3..6). The live page's hud/livehud.mjs
// (A7–A9) and the shared hud/drawer.mjs settleRows (A6, the demo too). Fakes and text only: no browser, no port, no
// network. The browser before/after is in reports/v1-polish-1220.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';
import { settleRows } from '../../permutation-server/web/frontier/hud/drawer.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
const withStyle = (cs, fn) => {
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = e => ({ display: 'block', visibility: 'visible', opacity: '1', getPropertyValue: () => '', ...(typeof cs === 'function' ? cs(e) : cs) });
  try { return fn(); } finally { globalThis.getComputedStyle = gcs; }
};

test('A6 (D-verify-pr823-3): an order body held at its min-height keeps no row gap; above it the gap stays', () => {
  // 844 × 390 EN: the body is 96 px (its sideways floor), the destination's row cut at 47 px: a 49 px gap only pushed the foot down
  const part = (height, minHeight) => {
    const props = new Map();
    const rows = [{ top: 0, bottom: 47 }, { top: 50, bottom: 120 }, { top: 125, bottom: 300 }].map(r => ({ getBoundingClientRect: () => box(0, r.top, 300, r.bottom), querySelector: () => null, matches: () => false }));
    const p = { clientHeight: height, scrollHeight: 1117, scrollTop: 0, dataset: { scroll: 'order', gap: '' }, style: { setProperty: (k, v) => props.set(k, v) }, getBoundingClientRect: () => box(0, 0, 300, height), minHeight, props, rows };
    return p;
  };
  const run = p => withStyle(e => ({ minHeight: e.minHeight }), () => settleRows({ querySelectorAll: () => [p] }, () => p.rows));
  const floor = part(96, '96px');
  assert.equal(run(floor), 0);
  assert.equal(floor.props.get('--row-gap'), '0px', 'no bare paper: the body cannot give it up');
  const free = part(96, '0px');
  assert.equal(run(free), 1);
  assert.equal(free.props.get('--row-gap'), '49px', 'a body without a floor rests on a whole row as before');
  const tall = part(150, '96px');
  assert.equal(run(tall), 1, 'a body that can shrink to the whole row and stay at or above its floor still does');
  assert.equal(tall.props.get('--row-gap'), '30px', 'down to the row ending at 120 px, still above its 96 px floor');
});

test('A7 (D-verify-pr823-4): notices taller than the room above the Train card step aside when the room right of it holds them', () => {
  const col = box(1006, 64, 1354, 368), card = box(293, 152, 1073, 514);
  // one notice of 102 px against 80 px above the card (1366 × 768 EN): beside the card, its full height
  assert.deepEqual(LH.topPlace(64, col, [], 420, card, 102), { top: 64, cap: 420 - LH.GAP - 64, aside: true });
  assert.equal(LH.feedAside(col, card), 1354 - 1073 - LH.GAP);
  // one that fits above the card: as before (v1-fix-li-2 D-1)
  assert.deepEqual(LH.topPlace(64, col, [], 420, card, 72), { top: 64, cap: 152 - LH.GAP - 64, aside: false });
  assert.deepEqual(LH.topPlace(64, col, [], 420, card), { top: 64, cap: 152 - LH.GAP - 64, aside: false }, 'no height given: as before');
  // 1280 × 800: the room right of the card is under ASIDE_MIN — capped above the card as before (aside would overlap it)
  const col1280 = box(920, 64, 1268, 400), card1280 = box(250, 206, 1030, 546);
  assert.equal(LH.feedAside(col1280, card1280), null);
  assert.deepEqual(LH.topPlace(64, col1280, [], 452, card1280, 300), { top: 64, cap: 206 - LH.GAP - 64, aside: false });
  // the page passes the notices' own height
  assert.match(src('../../permutation-server/web/frontier/hud/livehud.mjs'), /boxes\(doc, '#mile-banner, #stale-banner, #error-line'\), keys, card, feed\.scrollHeight\);/);
});

test('A8 (D-verify-pr823-5): the page watches what hides the line — the turn\'s banner and the bar\'s card — not only the line', () => {
  const lh = src('../../permutation-server/web/frontier/hud/livehud.mjs');
  assert.ok(lh.includes("[['mile-banner', ['hidden']], ['bell-toll', ['hidden', 'class']], ['hand-pop', ['hidden', 'data-mode']]]"));
  assert.ok(lh.includes('mo.observe(el, { attributes: true, attributeFilter })'));
  assert.match(lh, /\n  watchLine\(\);\n  if \(globalThis\.ResizeObserver\)/, 'watched from the start (the toll\'s element is in the page from its HTML)');
  // what they hide it by (frontier.css): the line's visibility, which livehud's laidOut reads
  const css = src('../../permutation-server/web/frontier/frontier.css');
  assert.ok(css.includes('body:has(#bell-toll.fx-banner-host:not([hidden])) .mile-banner { visibility: hidden; }'));
  assert.ok(css.includes('@media (min-width: 760px) { body:has(#hand-pop[data-mode="card"]:not([hidden])) .mile-banner { visibility: hidden; } }'));
  // and the toll's on / off switch exactly those (fx/effects.mjs banner `into`)
  const fx = src('../../permutation-server/web/frontier/fx/effects.mjs');
  assert.ok(fx.includes("el.hidden = false; el.classList.add('fx-banner', 'fx-banner-host');"));
  assert.ok(fx.includes("off(el) { el.hidden = true; el.classList.remove('fx-banner', 'fx-banner-host');"));
});

test('A9 (D-verify-pr823-6): the cut-out is rounded as the notice; the line\'s words under it step back', () => {
  const line = box(162, 112, 682, 203);
  // the notice reaches below the line (844 × 390): its top corners rounded, its bottom edge is the line's
  assert.equal(LH.lineHole(line, box(264, 148, 566, 205), 0, 22),
    'path(evenodd, "M0 0H520V91H0Z M124 36H382A22 22 0 0 1 404 58V91H102V58A22 22 0 0 1 124 36Z")');
  // wholly inside: four rounded corners
  assert.equal(LH.lineHole(line, box(264, 148, 566, 190), 0, 11),
    'path(evenodd, "M0 0H520V91H0Z M113 36H393A11 11 0 0 1 404 47V67A11 11 0 0 1 393 78H113A11 11 0 0 1 102 67V47A11 11 0 0 1 113 36Z")');
  // no radius: the square hole as before; apart: none
  assert.match(LH.lineHole(line, box(264, 148, 566, 205)), /^polygon\(evenodd, /);
  assert.equal(LH.lineHole(line, box(264, 240, 566, 297), 0, 22), '');
  // a radius never more than half the hole
  assert.match(LH.lineHole(line, box(264, 190, 566, 200), 0, 22), /A5 5 /);

  // fitLive on a fake 844 × 390 page: the quote under the notice hides while the hole is cut, and comes back after
  const style = () => ({ getPropertyValue: () => '', setProperty() {}, removeProperty() {}, maxHeight: '', overflowY: '', top: '', right: '', width: '', clipPath: '', visibility: '' });
  const el = (r, extra = {}) => ({ hidden: false, style: style(), dataset: {}, scrollHeight: r.height, getClientRects: () => [r], getBoundingClientRect: () => r, children: [], ...extra });
  const tx = el(box(264, 148, 551, 205), { dataset: { key: 'tx' }, classList: { contains: () => false }, hasAttribute: () => false, getAttribute: () => null, setAttribute() {}, removeAttribute() {} });
  const feed = el(box(264, 148, 551, 205), { children: [tx] });
  const quote = el(box(262, 160, 556, 180)), sign = el(box(600, 160, 660, 180)), title = el(box(262, 122, 520, 146));
  const line2 = el(line, { querySelectorAll: () => [quote, sign] });
  const cls = new Set();
  const doc = {
    defaultView: { innerWidth: 844, innerHeight: 390, matchMedia: q => ({ matches: q.includes('orientation: landscape') }) },
    body: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: {} },
    documentElement: { style: style() },
    getElementById: id => ({ feed, 'mile-banner': line2, panel: { dataset: { drawer: 'closed' } } })[id] ?? null,
    querySelectorAll: () => [],
  };
  withStyle({ borderTopLeftRadius: '22px' }, () => {
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, 'line');
    assert.match(line2.style.clipPath, /^path\(evenodd, /);
    assert.equal(quote.style.visibility, 'hidden', 'the saying under the notice (its quote marks peeked at both sides)');
    assert.equal(sign.style.visibility, '', 'words clear of the notice stay');
    assert.equal(title.style.visibility, '', 'the title is never touched');
    line2.hidden = true;
    LH.fitLive(doc);
    assert.equal(line2.style.clipPath, '');
    assert.equal(quote.style.visibility, '', 'given back with the hole');
  });
});

test('no player text added; the demo is not given the live page\'s hud', () => {
  const lh = src('../../permutation-server/web/frontier/hud/livehud.mjs');
  assert.doesNotMatch(lh, /\bL`|\bt\(['"]/, 'livehud writes no words');
  assert.doesNotMatch(src('../../permutation-server/web/frontier/hud/drawer.mjs'), /v1-polish-1220[^\n]*\bL`/);
});
