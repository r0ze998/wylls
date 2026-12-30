// v1-live-phone-hud (Public Persistent World v1, pillar 5b): the live shared map — the devnet page and local play — gets
// the walletless demo's phone layout and corner HUD where the two differed, with the demo's own code (no fork):
//   - hud/phonelines.mjs: the demo's one-line notices and sideways one-row bars (#707, owner Q-LP89-1 (a), Q-PP-2/3/4 (a)),
//     moved out of demo/src/phoneplay.mjs (which re-exports them); their CSS is frontier.css's "phone during play" block
//     (the live page's CSP is style-src 'self': it takes no style element);
//   - hud/livehud.mjs: the classes the demo's HUD sets (dpl-sideways-ok, dpl-play) and the corner HUD's two measured
//     lengths (#800 corner-hud, --corner-rail / --corner-feed-bottom), plus goalhud.mjs railFit's cap of the left column.
// The demo's first load is at its budget: the live module is loaded by the live page's own module tag, which the demo's
// build drops (demo/build.mjs; demo/check.mjs holds it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';
import * as LINES from '../../permutation-server/web/frontier/hud/phonelines.mjs';
import * as PP from '../demo/src/phoneplay.mjs';
import * as PL from '../demo/src/phonelayout.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const lh = src('../../permutation-server/web/frontier/hud/livehud.mjs');
const lines = src('../../permutation-server/web/frontier/hud/phonelines.mjs');
const index = src('../../permutation-server/web/frontier/index.html');
const css = src('../../permutation-server/web/frontier/frontier.css');

test('one code for both pages: the demo chunk re-exports the shared notice rules, and the media queries are the demo\'s', () => {
  for (const k of ['LINE_MS', 'lineRule', 'lineDue', 'lineToasts']) assert.equal(PP[k], LINES[k], k);
  assert.equal(LINES.LINE_MS, 4000, 'Q-LP89-1 (a): "~4 s"');
  assert.equal(LINES.SIDEWAYS, PL.SIDEWAYS);
  assert.equal(LINES.SIDE_SHEET, PL.SIDE_SHEET);
  // the demo's chunk keeps only its goal strip and camps CSS; the shared rules are in frontier.css once
  const pp = src('../demo/src/phoneplay.mjs');
  assert.doesNotMatch(pp, /\[data-dpl-line\]\{/, 'no copy of the notice rules in the demo chunk');
  assert.doesNotMatch(pp, /body\.dpl-play\.dpl-sideways-ok \.hand/, 'no copy of the sideways bar rules');
  assert.equal(css.split('body.dpl-play #feed>.toast[data-dpl-line]{grid-template-columns').length, 2, 'one copy in frontier.css');
  assert.doesNotMatch(lines + lh, /createElement\('style'\)/, 'the live page\'s CSP takes no style element');
});

test('the live page loads its HUD by its own tag after app.mjs; the demo build drops the tag and its check holds it', () => {
  const a = index.indexOf('<script type="module" src="app.mjs"></script>'), l = index.indexOf('<script type="module" src="hud/livehud.mjs"></script>');
  assert.ok(a > 0 && l > a, 'after app.mjs');
  assert.match(src('../demo/build.mjs'), /s = s\.replace\('<script type="module" src="hud\/livehud\.mjs"><\/script>\\n', ''\);/);
  assert.match(src('../demo/check.mjs'), /check\(!s\.includes\('hud\/livehud\.mjs'\)/);
  assert.match(lh, /if \(globalThis\.document && !globalThis\.__wyllsDemo\) startLiveHud\(\);/, 'and a page of the demo\'s world never starts it');
  for (const f of ['practice.html', 'spectate.html']) assert.doesNotMatch(src(`../../permutation-server/web/frontier/${f}`), /livehud/, f);
  assert.doesNotMatch(src('../../permutation-server/web/frontier/app.mjs'), /livehud|phonelines/, 'app.mjs (the demo\'s first load) is untouched');
});

test('the corner stack and the notices above it (#800 corner-hud: goalhud.mjs floorOf\'s filter)', () => {
  // the left column alone (1280x800, "While you wait" open): the notices end 8 px above it, scrolling under the search button
  assert.equal(LH.stackTop([{ top: 390, bottom: 788, left: 12, width: 288, height: 398 }], 800), 390);
  assert.deepEqual(LH.feedPlace(390, 800, 98), { bottom: 418, cap: 276 });
  // the village bar above the column, the dock tabs, an open sheet: the highest top wins
  assert.equal(LH.stackTop([{ top: 390, bottom: 788, left: 12, width: 288, height: 398 }, { top: 204, bottom: 382, left: 12, width: 520, height: 178 }, { top: 726, bottom: 788, left: 383, width: 514, height: 62 }], 800), 204);
  // not in the corner: right of 440 px, a foot in the top 35 %, a box under 8 px
  assert.equal(LH.stackTop([{ top: 600, bottom: 780, left: 954, width: 130, height: 180 }, { top: 60, bottom: 200, left: 12, width: 300, height: 140 }, { top: 500, bottom: 504, left: 12, width: 300, height: 4 }], 800), 788);
  // a stack reaching the top: one notice's room at least, scrolling inside
  assert.equal(LH.feedPlace(120, 800, 98).cap, 72);
  assert.equal(LH.feedPlace(799, 800, 98).bottom, 9);
});

test('the left column starts under the search button and scrolls inside (goalhud.mjs railFit\'s rule)', () => {
  assert.equal(LH.railCap(344, 304, 104), 192, '844x390: the column ran 40 px above the screen');
  assert.equal(LH.railCap(150, 304, 104), 0, 'room enough: no cap');
  assert.equal(LH.railCap(500, 150, 104), 60, 'at least 60 px');
  assert.match(lh, /railFit\(doc\.getElementById\('rail'\), under, narrow, side, drawerOpen\);/);
  // (verify-pr810, Q-PL823-1 ★(a)) the village bar up: the column is hidden and only "While you wait" shows — capped where 60 px of room is left, or hidden on sideways mobile when room < 60 px or More is open
  assert.match(lh, /const on = !narrow && \(rShown \|\| \(!hideWait && partShown\(rail\) && bottom - under - GAP >= 60\)\);/, 'a phone\'s column (the sheet layout) is the stylesheet\'s');
  assert.match(lh, /const cap = on \? railCap\(rail\.scrollHeight, bottom, under\) : 0;/);
  assert.match(lh, /const partShown = rail => \[\.\.\.\(rail\.children \?\? \[\]\)\]\.some\(shown\);/);
});

test('the classes: sideways = the demo after "Continue sideways anyway" (keeps the corner HUD off 844x390), dpl-play = a phone with a village', () => {
  assert.match(lh, /body\.classList\.toggle\('dpl-sideways-ok', side\);/);
  assert.match(lh, /body\.classList\.toggle\('dpl-play', narrow && joined\(\)\);/);
  // (verify-pr810: FS.wideHoldings is parseWideInventory's record {status, slots: [{holding}]}, not a list)
  assert.match(lh, /const joined = \(\) => \(FS\.holdings\?\.length \?\? 0\) > 0 \|\| \(FS\.wideHoldings\?\.slots \?\? \[\]\)\.some\(s => s\?\.holding\);/);
  assert.match(src('../../permutation-server/web/frontier/fwide.mjs'), /return Object\.freeze\(\{ status: 'ready', context: ctx, inventory: ctx\.inventory, slots: Object\.freeze\(slots\) \}\);/);
  // the corner rules (frontier.css, #800) stand on body:not(.dpl-sideways-ok) at 760 px and wider
  const corner = css.slice(css.indexOf('corner HUD (owner r0ze 2026-12-18)'));
  assert.match(corner, /@media \(min-width: 760px\) \{\n  body:not\(\.dpl-sideways-ok\)/);
  assert.match(corner, /bottom: calc\(var\(--edge\) \+ var\(--corner-rail, 0px\) \+ 8px\);/);
  assert.match(corner, /bottom: var\(--corner-feed-bottom, 420px\);/);
  assert.match(lh, /setVar\(root, '--corner-rail', /);
  assert.match(lh, /setVar\(root, '--corner-feed-bottom', /);
  // Q-CORNER-1 ★(a) + Q-LI-1 ★(a) (v1-li5-research): the research pledge's confirm is the large centred sheet, and only
  // the confirm (the rows stay in the village sheet) — this module does not touch it
  assert.doesNotMatch(lh, /research/);
  assert.match(corner, /\.panel \.research-armed\[aria-modal\] \{\n    position: fixed;/);
  assert.doesNotMatch(corner, /:is\(\.village-research, \.goal-research\)/);
});

test('a fake page: classes and lengths from what stands on it', () => {
  const style = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '', _m: m }; };
  const el = (r, extra = {}) => ({ hidden: false, style: style(), dataset: {}, scrollHeight: r.height, getClientRects: () => [r], getBoundingClientRect: () => r, ...extra });
  const rail = el({ top: 390, bottom: 788, left: 12, width: 288, height: 398 });
  const sb = el({ top: 66, bottom: 98, left: 12, width: 34, height: 32 });
  const feed = el({ top: 0, bottom: 0, left: 0, width: 0, height: 0 });
  const cls = new Set();
  const root = { style: style() };
  const mk = (w, h, side) => ({
    defaultView: { innerWidth: w, innerHeight: h, matchMedia: q => ({ matches: q === LINES.SIDEWAYS ? side : q === '(max-width: 759px)' ? w <= 759 : false }) },
    body: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: {} },
    documentElement: root,
    getElementById: id => ({ rail, 'search-btn': sb, feed, panel: { dataset: { drawer: 'closed' } } })[id] ?? null,
    querySelectorAll: sel => (sel.startsWith('#rail') ? [rail] : []),
  });
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  try {
    LH.fitLive(mk(1280, 800, false));
    assert.equal(root.style.getPropertyValue('--corner-rail'), '398px');
    assert.equal(root.style.getPropertyValue('--corner-feed-bottom'), '418px');
    assert.equal(feed.style.maxHeight, '276px');
    assert.ok(!cls.has('dpl-sideways-ok') && !cls.has('dpl-play'));
    LH.fitLive(mk(844, 390, true));
    assert.ok(cls.has('dpl-sideways-ok'), 'a phone held sideways is laid out sideways');
    assert.equal(root.style.getPropertyValue('--corner-rail'), '', 'no corner lengths there');
    // (v1-fix-li LI-4) 760 px and wider: one notice under the dial, as high as the room down to the screen's foot here
    assert.equal(feed.dataset.liveSpot, 'side');
    assert.equal(feed.style.top, '148px'); assert.equal(feed.style.maxHeight, '226px', 'the notices\' cap: the room from their top down to the screen\'s foot');
    LH.fitLive(mk(667, 375, true));
    assert.equal(feed.dataset.liveSpot, undefined, 'under 760 px: a phone\'s own notices (frontier.css), no spot');
    assert.equal(feed.style.maxHeight, '', 'the notices\' cap is taken back');
  } finally { globalThis.getComputedStyle = gcs; }
});

test('no player text (nothing translated, no string a player reads), so no wallet / connect / sign-up words either', () => {
  const code = (lh + lines).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\/\/ \(.*$/gm, '');
  assert.doesNotMatch(code, /\bL`|lang\(\)|wallet|connect|sign[ -]?up/i);
});

test('Q-PL823-1 ★(a): sideways 844x390 hides "While you wait" when village bar leaves < 60 px or More is open, and restores it when closed', () => {
  assert.equal(LH.waitHidden({ side: true, narrow: false, railShown: false, bottom: 140, under: 98, drawerOpen: false }), true, 'sideways + village bar + room 34 px (< 60) hides waitp');
  assert.equal(LH.waitHidden({ side: true, narrow: false, railShown: false, bottom: 170, under: 98, drawerOpen: false }), false, 'sideways + village bar + room 64 px (>= 60) keeps waitp capped');
  assert.equal(LH.waitHidden({ side: true, narrow: false, railShown: true, bottom: 304, under: 98, drawerOpen: false }), false, 'sideways + village bar closed shows waitp');
  assert.equal(LH.waitHidden({ side: true, narrow: false, railShown: true, bottom: 304, under: 98, drawerOpen: true }), true, 'sideways + More open hides waitp');
  assert.equal(LH.waitHidden({ side: false, narrow: false, railShown: false, bottom: 140, under: 98, drawerOpen: true }), false, 'desktop never hides waitp');
  assert.equal(LH.waitHidden({ side: true, narrow: true, railShown: false, bottom: 140, under: 98, drawerOpen: true }), false, 'narrow portrait uses sheet layout');

  const mkStyle = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '', visibility: '', pointerEvents: '' }; };
  const waitp = { hidden: false, style: mkStyle(), getClientRects: () => [{ top: -54, bottom: 140, left: 12, width: 260, height: 194 }], getBoundingClientRect: () => ({ top: -54, bottom: 140, left: 12, width: 260, height: 194 }) };
  let railBottom = 140, railVis = 'hidden', drawer = 'closed';
  const rail = {
    hidden: false, style: mkStyle(), dataset: {}, scrollHeight: 220, children: [waitp],
    getClientRects: () => [{ top: railBottom - 220, bottom: railBottom, left: 12, width: 260, height: 220 }],
    getBoundingClientRect: () => ({ top: railBottom - 220, bottom: railBottom, left: 12, width: 260, height: 220 }),
    querySelector: sel => (sel === '.waitp' ? waitp : null),
  };
  const sb = { hidden: false, style: mkStyle(), getClientRects: () => [{ top: 66, bottom: 98, left: 12, width: 34, height: 32 }], getBoundingClientRect: () => ({ top: 66, bottom: 98, left: 12, width: 34, height: 32 }) };
  const feed = { hidden: false, style: mkStyle(), dataset: {}, children: [], getClientRects: () => [], getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }) };
  const cls = new Set();
  const root = { style: mkStyle() };
  const doc = {
    defaultView: { innerWidth: 844, innerHeight: 390, matchMedia: q => ({ matches: q === LINES.SIDEWAYS }) },
    body: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: {} },
    documentElement: root,
    getElementById: id => ({ rail, 'search-btn': sb, feed, panel: { dataset: { drawer } } })[id] ?? null,
    querySelectorAll: () => [],
  };
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = el => (el === rail ? { display: 'block', visibility: railVis, opacity: '1' } : { display: 'block', visibility: el?.style?.visibility || 'visible', opacity: '1' });
  try {
    LH.fitLive(doc);
    assert.equal(waitp.style.visibility, 'hidden');
    assert.equal(waitp.style.pointerEvents, 'none');
    railVis = 'visible'; railBottom = 304;
    LH.fitLive(doc);
    assert.equal(waitp.style.visibility, '');
    assert.equal(waitp.style.pointerEvents, '');
    drawer = 'open';
    LH.fitLive(doc);
    assert.equal(waitp.style.visibility, 'hidden');
    assert.equal(waitp.style.pointerEvents, 'none');
    drawer = 'closed';
    LH.fitLive(doc);
    assert.equal(waitp.style.visibility, '');
    assert.equal(waitp.style.pointerEvents, '');
  } finally {
    globalThis.getComputedStyle = gcs;
  }
});
