// fix-sideways-wait-column-1223 (reports/playlocal-823-main.md D-playlocal-823-main-2): on a phone held sideways
// (844 × 390, 932 × 430) "While you wait" (`.rail .waitp`) stood above the search button and under the top bar. #852
// (Q-PL823-1 ★(a)) hides it once the page has measured too little room; that came a frame or more late each time the
// village bar went up (y −7…55 for 1–3 frames), and an open card of the bar left its tab and a strip of its rows showing.
// Now the stylesheet keeps the column's box under the search button by itself and shows "While you wait" above the bar
// only under the mark livehud.mjs sets after measuring (`<body data-live-wait="fit">`).
// No browser, no port, no network: the pure rule, one pass over a small stand-in page, and the source lines the rule
// rests on. The browser before/after is in reports/fix-sideways-wait-column-1223.md
// (permutation-gateway/screens/sideways-wait-column.screen.mjs runs it again).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';
import * as LINES from '../../permutation-server/web/frontier/hud/phonelines.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const lh = src('../../permutation-server/web/frontier/hud/livehud.mjs');
const css = flat(src('../../permutation-server/web/frontier/frontier.css'));

test('the mark: only a phone held sideways has one; "fit" needs the village bar up, the measured room, and no open card', () => {
  const side = { side: true, narrow: false };
  assert.equal(LH.waitMark({ ...side, hand: 'village', fits: true }), 'fit');
  assert.equal(LH.waitMark({ ...side, hand: 'village', fits: false }), 'fold', 'less than 60 px under the search button');
  assert.equal(LH.waitMark({ ...side, hand: 'village', fits: true, card: true }), 'fold', 'a card of the bar covers the column');
  assert.equal(LH.waitMark({ ...side, hand: undefined, fits: false }), 'side', 'no village in hand: the column is whole');
  assert.equal(LH.waitMark({ ...side, hand: '', fits: true }), 'side');
  assert.equal(LH.waitMark({ ...side, hand: 'host', fits: true }), 'side', 'a host in hand: the stylesheet has no "While you wait" exception there');
  assert.equal(LH.waitMark({ side: false, narrow: false, hand: 'village', fits: true }), null, 'a wide screen keeps its own rules');
  assert.equal(LH.waitMark({ side: true, narrow: true, hand: 'village', fits: true }), null, 'under 760 px the column is in the sheet');
});

/** A stand-in page: the rail (hidden by the stylesheet while the village bar is up), its "While you wait", the search button. */
function page({ w = 844, h = 390, sideways = true } = {}) {
  const mkStyle = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '', visibility: '', pointerEvents: '' }; };
  const box = (top, bottom, left = 12, width = 240) => ({ top, bottom, left, right: left + width, width, height: bottom - top });
  const st = { railBottom: 251, railVis: 'hidden', waitVis: 'hidden', searchFoot: 100, pop: null };
  const waitp = { hidden: false, style: mkStyle(), getClientRects: () => [box(108, st.railBottom)], getBoundingClientRect: () => box(108, st.railBottom) };
  const rail = { hidden: false, style: mkStyle(), dataset: {}, scrollHeight: 504, children: [waitp], getClientRects: () => [box(108, st.railBottom)], getBoundingClientRect: () => box(108, st.railBottom), querySelector: sel => (sel === '.waitp' ? waitp : null) };
  const sb = { hidden: false, style: mkStyle(), getClientRects: () => [box(64, st.searchFoot, 12, 36)], getBoundingClientRect: () => box(64, st.searchFoot, 12, 36) };
  const feed = { hidden: false, style: mkStyle(), dataset: {}, children: [], getClientRects: () => [], getBoundingClientRect: () => box(0, 0, 0, 0) };
  const pop = { hidden: false, dataset: { mode: 'card' }, classList: { contains: () => false }, style: mkStyle(), getClientRects: () => [box(148, 378, 32, 780)], getBoundingClientRect: () => box(148, 378, 32, 780) };
  const cls = new Set();
  const root = { style: mkStyle() };
  const doc = {
    defaultView: { innerWidth: w, innerHeight: h, matchMedia: q => ({ matches: sideways && q === LINES.SIDEWAYS }) },
    body: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: {} },
    documentElement: root,
    getElementById: id => ({ rail, 'search-btn': sb, feed, panel: { dataset: { drawer: 'closed' } }, 'hand-pop': st.pop })[id] ?? null,
    querySelectorAll: () => [],
  };
  const computed = el => (el === rail ? { display: 'grid', visibility: st.railVis, opacity: '1' } : el === waitp ? { display: 'grid', visibility: el.style.visibility || st.waitVis, opacity: '1' } : { display: 'block', visibility: el?.style?.visibility || 'visible', opacity: '1' });
  return { doc, st, rail, waitp, root, pop, computed };
}
function withStyles(computed, f) {
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = computed;
  try { f(); } finally { globalThis.getComputedStyle = gcs; }
}

test('one pass on a phone held sideways: the column\'s top for the stylesheet, and the mark from the measured room', () => {
  const { doc, st, root, pop, computed } = page();
  withStyles(computed, () => {
    // nothing in hand: the column is whole (the stylesheet shows it); its top is told all the same
    st.railVis = 'visible'; st.waitVis = 'visible'; st.railBottom = 304;
    LH.fitLive(doc);
    assert.equal(doc.body.dataset.liveWait, 'side');
    assert.equal(root.style.getPropertyValue('--live-under'), '108px', 'the search button\'s foot (100) + 8');
    // the village bar up (844 × 390: the column\'s foot at 251): "While you wait" is hidden by the stylesheet until this
    // pass — which must not take "nothing of the column shows" for "no room" — says it fits: 251 − 100 − 8 = 143 px
    st.railVis = 'hidden'; st.waitVis = 'hidden'; st.railBottom = 251; doc.body.dataset.hand = 'village';
    LH.fitLive(doc);
    assert.equal(doc.body.dataset.liveWait, 'fit', 'measured while still hidden');
    // a local test world's folded note under the search button (its foot at 193): 251 − 193 − 8 = 50 px, under 60
    st.searchFoot = 193;
    LH.fitLive(doc);
    assert.equal(doc.body.dataset.liveWait, 'fold');
    assert.equal(root.style.getPropertyValue('--live-under'), '201px');
    // 932 × 430, the same note: the foot at 291 leaves 90 px
    st.railBottom = 291;
    LH.fitLive(doc);
    assert.equal(doc.body.dataset.liveWait, 'fit');
    // a card of the bar open: the bar is behind it (the column\'s foot is measured lower), the card covers the column
    st.pop = pop; st.railBottom = 366;
    LH.fitLive(doc);
    assert.equal(doc.body.dataset.liveWait, 'fold', 'never "fit" behind a card');
    pop.hidden = true; st.railBottom = 291;
    LH.fitLive(doc);
    assert.equal(doc.body.dataset.liveWait, 'fit', 'the card closed: it comes back');
    // the hand put down
    delete doc.body.dataset.hand; st.railVis = 'visible'; st.waitVis = 'visible'; st.railBottom = 344;
    LH.fitLive(doc);
    assert.equal(doc.body.dataset.liveWait, 'side');
  });
});

test('a wide screen gets no mark and no length: its rules are as they were', () => {
  for (const view of [{ w: 1280, h: 800, sideways: false }, { w: 1024, h: 768, sideways: false }]) {
    const { doc, st, root, computed } = page(view);
    withStyles(computed, () => {
      st.railBottom = 603; doc.body.dataset.hand = 'village'; doc.body.dataset.liveWait = 'fit';
      root.style.setProperty('--live-under', '108px');
      LH.fitLive(doc);
      assert.equal('liveWait' in doc.body.dataset, false, `${view.w}: the mark is taken back`);
      assert.equal(root.style.getPropertyValue('--live-under'), '', `${view.w}: the length is taken back`);
    });
  }
});

test('the stylesheet: on the marked page the column cannot stand above the search button, and "While you wait" shows only under "fit"', () => {
  // the box runs from under the search button to the bar; the page's own cap (an inline max-height) does not shorten it
  assert.ok(css.includes('body[data-live-wait][data-hand="village"] .rail { top: var(--live-under, calc(var(--strip) + var(--edge) + 44px)); max-height: none !important; overflow-y: auto; }'));
  // hidden unless measured to fit; hidden behind the More sheet and behind an open card of the bar
  assert.ok(css.includes('body[data-live-wait][data-hand="village"]:not([data-live-wait="fit"]) .rail .waitp,\n  body[data-live-wait][data-drawer="open"] .rail .waitp,\n  body[data-live-wait]:has(#hand-pop[data-mode="card"]:not([hidden])) .rail .waitp { visibility: hidden; }'));
  // …after the rule that shows it with the village bar up (the same block: 760 px and wider), which stays
  const show = css.indexOf('body[data-hand="village"] .rail .waitp { visibility: visible; }'), fix = css.indexOf('body[data-live-wait][data-hand="village"] .rail {');
  assert.ok(show > 0 && fix > show);
  assert.equal(css.slice(show, fix).includes('@media'), false, 'the same media block');
  // every rule of the fix needs the mark: a page without livehud.mjs (the demo) is not touched
  // (lane6, 2026-12-26: a rule that leaves the marked page out, `:not([data-live-wait])`, is not of the fix)
  for (const line of css.split('\n').filter(l => l.replaceAll(':not([data-live-wait])', '').includes('data-live-wait') || l.includes('--live-under'))) assert.match(line, /^\s*body\[data-live-wait\]/, line.trim().slice(0, 80));
});

test('livehud.mjs: the mark and the length are set each pass; the bar, a card and the test world\'s note are answered before the frame is painted', () => {
  assert.match(lh, /setVar\(root, '--live-under', side && !narrow \? `\$\{Math\.ceil\(under \+ GAP\)\}px` : null\);\n\s*const fits = railFit\(doc\.getElementById\('rail'\), under, narrow, side, drawerOpen\);/);
  // (the room itself, not whether a part of the column shows: it is hidden until this is true)
  assert.match(lh, /return !narrow && !rShown && !hideWait && !!waitp && !waitp\.hidden && \(waitp\.getClientRects\?\.\(\)\.length \?\? 0\) > 0 && bottom - under - GAP >= 60;/);
  // an observer of its own (the page's first observer and what it watches are as they were)
  assert.ok(lh.includes('waitMo = new MutationObserver(() => { fitLive(doc); ask(); });'));
  assert.ok(lh.includes("waitMo.observe(doc.body, { attributes: true, attributeFilter: ['data-hand'] });"));
  assert.ok(lh.includes("for (const [id, attributeFilter] of [['hand-pop', ['hidden', 'data-mode']], ['local-play-session', ['hidden', 'data-fold']]]) {"));
  assert.ok(lh.includes("mo.observe(doc.body, { childList: true, attributes: true, attributeFilter: ['data-drawer', 'data-doc', 'class'] });"));
  // the demo's own HUD does not use the mark
  for (const f of ['goalhud.mjs', 'phonelayout.mjs', 'phoneplay.mjs']) assert.equal(/liveWait|data-live-wait|--live-under/.test(src(`../demo/src/${f}`)), false, f);
});
