// v1-fix-li-2 (Public Persistent World v1, pillar 5): the live page's layout overlaps left by v1-fix-li
// (reports/verify-pr820.md D-verify-pr820-1..4, 6). The live page's own hud/livehud.mjs where only the live page has the
// case (the demo's first-load script is unchanged: demo/check.mjs); shared frontier.css where the demo shares it.
// Fakes and text only: no browser, no port, no network. The browser before/after is in reports/v1-fix-li-2.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const css = src('../../permutation-server/web/frontier/frontier.css');
const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');

const style = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '', top: '', right: '', width: '', clipPath: '' }; };
const el = (r, extra = {}) => ({ hidden: false, style: style(), dataset: {}, scrollHeight: r.height, getClientRects: () => [r], getBoundingClientRect: () => r, children: [], ...extra });
const box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
const visible = fn => {
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1', getPropertyValue: () => '' });
  try { fn(); } finally { globalThis.getComputedStyle = gcs; }
};

test('D-1 / D-2: the right column\'s place (pure) — under a banner only across it; above a card, or beside it', () => {
  const col = box(1006, 240, 1354, 368);
  // 1366 × 768, the milestone's band (423–943) stands clear left of the column: under the top bar (it stood at y 240)
  assert.deepEqual(LH.topPlace(64, col, [box(423, 112, 943, 203)], 420, null), { top: 64, cap: 420 - LH.GAP - 64, aside: false });
  // a banner across the column (a narrower window): GAP under it
  assert.equal(LH.topPlace(64, col, [box(900, 112, 1100, 203)], 420, null).top, 203 + LH.GAP);
  // the Train card (293–1073, from y 152): capped above it, one notice and more (it lay over the notices' first 67 px)
  assert.deepEqual(LH.topPlace(64, col, [], 420, box(293, 152, 1073, 514)), { top: 64, cap: 152 - LH.GAP - 64, aside: false });
  // a card starting too high for one notice above it: the column keeps its height and steps aside
  const hi = LH.topPlace(64, col, [], 420, box(293, 100, 1073, 514));
  assert.equal(hi.aside, true); assert.equal(hi.cap, 420 - LH.GAP - 64);
  assert.equal(LH.feedAside(col, box(293, 100, 1073, 514)), 1354 - 1073 - LH.GAP, 'right of the card');
  assert.equal(LH.feedAside(box(920, 64, 1268, 200), box(250, 100, 1030, 546)), null, 'under ASIDE_MIN (1280 px): as it was');
  // a card outside the column (the muster card at 1280: 290–990 against 920–1268 overlaps; one at 290–900 does not)
  assert.deepEqual(LH.topPlace(64, box(920, 64, 1268, 200), [], 452, box(290, 403, 900, 568)), { top: 64, cap: 452 - LH.GAP - 64, aside: false });
});

test('D-1 / D-2: a fake 1366 × 768 page — the right column under the top bar, capped above the open Train card', () => {
  // (v1-polish-1220 A7: one notice that fits the 80 px above the card; a taller one steps beside the card — that test's own)
  const feed = el(box(1006, 240, 1354, 404), { scrollHeight: 72 });
  const rail = el(box(12, 218, 300, 537)), hand = el(box(12, 548, 532, 748)), tabs = el(box(24, 513, 250, 550));
  const card = el(box(293, 152, 1073, 514)), keys = el(box(1040, 420, 1170, 544)), sb = el(box(12, 64, 48, 100));
  const note = el(box(12, 116, 352, 209), { dataset: { fold: 'folded' } });
  const cls = new Set(), root = { style: style() };
  const doc = {
    defaultView: { innerWidth: 1366, innerHeight: 768, matchMedia: () => ({ matches: false }) },
    body: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: {} },
    documentElement: root,
    getElementById: id => ({ rail, 'search-btn': sb, feed, 'local-play-session': note, panel: { dataset: { drawer: 'closed' } } })[id] ?? null,
    querySelectorAll: sel => (sel.startsWith('#rail') ? [rail, hand, tabs] : sel.startsWith('.lenses') ? [keys] : sel.startsWith('#hand-pop') ? [card] : []),
  };
  visible(() => {
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, 'top');
    assert.equal(feed.style.top, '64px', 'under the top bar (52 + 12), not uplift.css\'s 240');
    assert.equal(feed.style.maxHeight, `${152 - LH.GAP - 64}px`, 'above the card');
    assert.equal(feed.style.width, '', 'full width');
    // the card closes: down to the map's keys again
    doc.querySelectorAll = sel => (sel.startsWith('#rail') ? [rail, hand, tabs] : sel.startsWith('.lenses') ? [keys] : []);
    LH.fitLive(doc);
    assert.equal(feed.style.maxHeight, `${420 - LH.GAP - 64}px`);
    // room above the corner stack again: the corner's lengths, the inline top and width taken back
    doc.querySelectorAll = sel => (sel.startsWith('#rail') ? [el(box(12, 600, 300, 756))] : []);
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, undefined);
    assert.equal(feed.style.top, ''); assert.equal(feed.style.width, '');
  });
});

test('D-3: a fake 844 × 390 page with a milestone\'s line — the order\'s status keeps its place under the dial (pure + CSS)', () => {
  assert.equal(LH.sideSpot(false, true), 'line');
  assert.equal(LH.sideSpot(true, true), 'away', 'a sheet first: behind it as before');
  assert.equal(LH.sideSpot(false), 'side');
  const feed = el(box(264, 240, 566, 297));
  const line = el(box(162, 112, 682, 203)), bar = el(box(86, 263, 758, 378)), tabs = el(box(98, 228, 324, 265));
  const cls = new Set(), body = { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: {} };
  const doc = {
    defaultView: { innerWidth: 844, innerHeight: 390, matchMedia: q => ({ matches: q.includes('orientation: landscape') }) },
    body, documentElement: { style: style() },
    getElementById: id => ({ feed, 'mile-banner': line, panel: { dataset: { drawer: 'closed' } } })[id] ?? null,
    querySelectorAll: sel => (sel.startsWith('.hand') ? [bar, tabs] : []),
  };
  visible(() => {
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, 'line');
    assert.equal(feed.style.top, `${52 + 84 + 12}px`, 'its own place under the dial (uplift.css moved it to 240, behind the bar)');
    line.hidden = true;
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, 'side', 'the line gone: one notice as before');
    assert.equal(feed.style.top, `${52 + 84 + 12}px`, 'the same place (a line hidden behind a card no longer moves it)');
  });
  const c = flat(css);
  assert.ok(c.includes('body.dpl-sideways-ok #feed[data-live-spot="line"] { top: calc(var(--strip) + var(--dial) + var(--edge)); bottom: auto; left: calc(var(--plate-w) + 2 * var(--edge)); right: calc(var(--mini) + 2 * var(--edge)); translate: none; width: auto; }'), 'the side spot\'s place');
  assert.ok(c.includes('body.dpl-sideways-ok #feed[data-live-spot="line"] > :not([data-key="tx"]) { display: none; }'), 'the order\'s own status alone');
  assert.match(c, /\.mile-banner \{ position: fixed; z-index: 65;/, 'the line is a fixed layer over main: hence the hole, not a z-index');
  assert.match(c, /^main \{ position: fixed; inset: 0; overflow: hidden; \}/m, 'main (the notices\' box) is its own stacking context');
  // the hole: where the notice stands on the line (844 × 390: line 162–682 × 112–203, notice 264–566 × 148–205)
  assert.equal(LH.lineHole(box(162, 112, 682, 203), box(264, 148, 566, 205)), 'polygon(evenodd, 0 0, 520px 0, 520px 91px, 0 91px, 0 0, 102px 36px, 404px 36px, 404px 91px, 102px 91px, 102px 36px)');
  assert.equal(LH.lineHole(box(162, 112, 682, 203), box(264, 240, 566, 297)), '', 'apart: no hole');
  // fitLive cuts it while the order's status stands there, and takes it back when the line's spot ends
  const tx = el(box(264, 148, 566, 205), { dataset: { key: 'tx' }, classList: { contains: () => false }, hasAttribute: () => false, getAttribute: () => null, setAttribute() {}, removeAttribute() {} });
  feed.children = [tx];
  line.hidden = false;
  visible(() => {
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, 'line');
    assert.match(line.style.clipPath, /^polygon\(evenodd, /);
    line.hidden = true;
    LH.fitLive(doc);
    assert.equal(line.style.clipPath, '');
  });
});

test('D-4: on a wide sideways phone the order\'s body keeps 96 px; the foot scrolls under its held keys', () => {
  const c = flat(css);
  assert.ok(c.includes('@media (orientation: landscape) and (max-height: 500px) and (min-width: 760px) {\n  .panel:has(#panel-body > .order) .order-body { min-height: 96px; }\n}'));
  assert.ok(c.indexOf('.panel:has(#panel-body > .order) .order-body { min-height: 96px; }') > c.indexOf('.panel:has(#panel-body > .order) .order-foot > .order-acts { position: sticky;'), 'after LI-1 / LI-11\'s foot rules (they stay)');
});

test('no player text added (no translation key, no wallet / connect / sign-up words)', () => {
  const lh = src('../../permutation-server/web/frontier/hud/livehud.mjs');
  assert.doesNotMatch(lh, /\bL`|\bt\(['"]/, 'livehud writes no words');
  assert.doesNotMatch(flat(css), /content: "[^"]*(wallet|connect|sign up)/i);
});

test('D-6: on a phone held sideways the folded test-world note keeps its 340 px beside an open sheet', () => {
  const lp = flat(src('../../permutation-server/web/frontier/flocalplay.css'));
  assert.ok(lp.includes('@media (min-width: 760px) and (max-width: 1279px) {\n  body[data-drawer="open"][data-doc=""]:not(.dpl-sideways-ok) #local-play-session[data-fold="folded"] { max-width: max(150px, min(340px,'));
  assert.ok(lp.includes('#local-play-session[data-fold="folded"] { top: calc(var(--strip) + var(--edge) + 52px); bottom: auto; left: var(--edge); translate: none; max-width: min(340px, calc(100vw - 24px));'), 'its own width, as with the sheet closed');
});

test('D-3: the page watches the milestone\'s line once it exists (its pass comes with the line, not up to 1 s later)', () => {
  const lh = src('../../permutation-server/web/frontier/hud/livehud.mjs');
  // (v1-polish-1220 A8: one list of watched elements now; the line still by its hidden switch alone)
  assert.ok(lh.includes("['mile-banner', ['hidden']]") && lh.includes('mo.observe(el, { attributes: true, attributeFilter })'), 'only its hidden switch: holeLine writes its style, which must not wake the pass again');
  assert.match(lh, /fitLive\(doc\); markPlayed\(doc\); watchLine\(\);/);
});
