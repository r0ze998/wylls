// fix-host-bar-desktop-1400-1223 (owner Q-FHBD-1 (a), 2026-12-23; reports/fix-host-bar-desktop-overlap-1223.md D-…-1):
// from 1400 px a host's bar stood above the whole left column (`--corner-rail`), while under 1400 px (PR #884) it keeps
// the bottom-left corner with the column above it. At 1440 × 720 the bar stood at y 48–163, over the search button and
// the top bar, its strip of marks under the top bar; at 1440 × 900 the notices reached 27 px over the strip. One rule at
// every width of the corner HUD now. And the notices' place: a room above the corner stack that is 72 px or more but
// shorter than the first notice cut that notice (1440 × 900 JA: 83 px for a 102 px notice) — they go to the right column.
// No browser, no port, no network: where the rules stand, what they outrank, the corner's arithmetic at the three wide
// sizes, `feedSpot`, and a fake page through `fitLive`. The browser before/after is in
// reports/fix-host-bar-desktop-1400-1223.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';

const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const css = flat(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8'));
const lh = readFileSync(new URL('../../permutation-server/web/frontier/hud/livehud.mjs', import.meta.url), 'utf8');

const BAR = 'body:not(.dpl-sideways-ok)[data-hand="host"] .hand { bottom: var(--edge); }';
const COLUMN = 'body:not(.dpl-sideways-ok)[data-hand="host"] .rail { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge) + 34px); }';
const SHEET = 'body:not(.dpl-sideways-ok)[data-hand="host"][data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]) .rail { visibility: hidden; }';
const CORNER_BAR = 'body:not(.dpl-sideways-ok) .hand {';
const LIFTED_BAR = 'body:not(.dpl-sideways-ok)[data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]) .hand {';

/** Every `@media` condition list under which `rule` stands in the stylesheet (one entry per place). */
function mediasOf(rule) {
  const out = [];
  for (let at = css.indexOf(rule); at >= 0; at = css.indexOf(rule, at + 1)) {
    const open = [];
    let head = 0;
    for (let i = 0; i < at; i++) {
      if (css[i] === '{') { open.push(css.slice(head, i).trim()); head = i + 1; } else if (css[i] === '}') { open.pop(); head = i + 1; } else if (css[i] === ';') head = i + 1;
    }
    out.push(open.filter(h => h.startsWith('@media')).map(h => h.replace(/^@media\s*/, '')));
  }
  return out;
}
function weight(sel) {
  const s = sel.replace(/:(not|has|is)\(/g, ' ').replace(/\)/g, ' ');
  const ids = (s.match(/#[\w-]+/g) ?? []).length, mid = (s.match(/\.[\w-]+|\[[^\]]*\]/g) ?? []).length;
  const types = (s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]*\]/g, ' ').match(/\b[a-z][\w-]*\b/g) ?? []).length;
  return [ids, mid, types];
}
const outranks = (a, b) => { const x = weight(a), y = weight(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const selOf = rule => rule.slice(0, rule.indexOf('{')).trim();

test('Q-FHBD-1 (a): one rule at every width of the corner HUD — no bound at 1400 px', () => {
  const ALL = [['(min-width: 760px)']];
  assert.deepEqual(mediasOf(BAR), ALL, 'the bar keeps the corner: once, from 760 px, no upper bound');
  assert.deepEqual(mediasOf(COLUMN), ALL, 'the column stands above the bar and its strip: once, from 760 px, no upper bound');
  assert.deepEqual(mediasOf(SHEET), ALL);
  assert.deepEqual(mediasOf(CORNER_BAR), ALL, 'the same widths as the corner HUD\'s own rule for the bar');
  // no other rule places a host's bar or its column by width: the only host rules on `.hand` / `.rail` bottoms are these
  const hostBottoms = [...css.matchAll(/([^{}]*\[data-hand="host"\][^{}]*)\{([^}]*)\}/g)].filter(m => /(^|[\s,])[^,]*\.hand\s*(,|$)/.test(m[1].trim()) && /\bbottom:/.test(m[2])).map(m => m[1].trim());
  // (fix-desktop-strip-and-short-window-1223: …and one more, by the window's height, not its width — 760 px high or less
  //  with a sheet open, a village's or a host's bar stands beside the sheet on the same foot, `var(--edge)`)
  const BESIDE = 'body:not(.dpl-sideways-ok)[data-drawer="open"]:not([data-doc="wide"]):not([data-doc="stage"]):is([data-hand="village"], [data-hand="host"]) .hand';
  assert.deepEqual(hostBottoms, [selOf(BAR), BESIDE], 'one rule gives a host\'s bar its foot; beside an open sheet in a short window it keeps that foot');
  assert.deepEqual(mediasOf(`${BESIDE} {`), [['(min-width: 760px) and (max-height: 760px)']]);
  // the corner HUD's rule — the bar `--corner-rail` above the foot — is the weaker one for a host, wherever each stands…
  assert.ok(outranks(selOf(BAR), selOf(CORNER_BAR)));
  // …an open sheet still lifts the bar above itself, and the column steps back while it does
  assert.ok(outranks(selOf(LIFTED_BAR), selOf(BAR)));
  // the column's rule is the stronger one against every other rule that gives the column a foot under a bar
  // (`:is()` weighs as its heaviest branch — one class or attribute: the 760–1399 px rule `body[data-hand="host"]
  //  :is(.rail, .minimap, .map-tools)` and the 1100–1399 px `body:is([data-hand="village"], [data-hand="host"]) .rail`)
  assert.ok(css.includes('body[data-hand="host"] :is(.rail, .minimap, .map-tools) { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge)); }'));
  assert.ok(css.includes('body:is([data-hand="village"], [data-hand="host"]) .rail { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge) + 34px); }'));
  assert.ok(outranks(selOf(COLUMN), 'body[data-hand="host"] .rail'));
  // a phone held sideways (844 × 390 is 760 px wide and more) keeps its own layout; a village's bar is as it was
  for (const r of [BAR, COLUMN]) { assert.ok(r.startsWith('body:not(.dpl-sideways-ok)[data-hand="host"]')); assert.ok(!r.includes('village')); }
  // the header of livehud.mjs no longer says the length places a host's bar from 1400 px
  assert.ok(!lh.includes('the length places the bar from 1400 px only'));
  assert.match(lh, /Q-FHBD-1 \(a\): from 1400 px too/);
});

test('the corner at the wide sizes: before, the bar above the whole column; now at the foot, the column under the search button', () => {
  const edge = Number(/:root \{[^}]*--edge: (\d+)px;/.exec(css)[1]);
  assert.equal(edge, 12);
  // measured on PR #884's head (reports/fix-host-bar-desktop-1400-1223.md): the host's bar is 115 px high, its strip
  // of marks 37 px high and 35 px above the bar's top, the search button's foot at y 100, the top bar's at 52; the
  // column's content is 552 px (EN) — at 1440 × 720 livehud had capped it to 537 px
  const HAND = 115, STRIP_UP = 35, UNDER = 100, TOPBAR = 52, RAIL = 552;
  for (const [w, h, rail0, before, clear] of [[1440, 720, 537, [48, 163], false], [1440, 900, 552, [213, 328], true], [1920, 1080, 552, [393, 508], true]]) {
    // before: bottom = edge + --corner-rail + 8
    const top0 = h - (edge + rail0 + 8) - HAND;
    assert.deepEqual([top0, top0 + HAND], before, `${w} × ${h}: the bar stood at y ${before.join('–')}`);
    assert.equal(top0 - STRIP_UP >= UNDER, clear, `${w} × ${h}: its strip ${clear ? 'stood clear of' : 'reached'} the search button's row`);
    if (!clear) assert.ok(top0 < TOPBAR, 'at 1440 × 720 the bar itself reached under the top bar');
    // after: the bar at the foot; the column's foot 34 px above the bar's top, clear of the strip
    const barTop = h - edge - HAND, stripTop = barTop - STRIP_UP, railFoot = h - (HAND + 2 * edge + 34);
    assert.ok(railFoot <= stripTop, `${w} × ${h}: the column's foot (${railFoot}) is above the strip (${stripTop})`);
    // the column starts under the search button; one too tall for the room scrolls inside (hud/livehud.mjs railCap)
    const cap = LH.railCap(RAIL, railFoot, UNDER);
    const top = railFoot - (cap || RAIL);
    assert.ok(top >= UNDER + LH.GAP, `${w} × ${h}: the column's top (${top}) is under the search button`);
    assert.equal(cap > 0, h === 720, `${w} × ${h}: the column ${h === 720 ? 'scrolls inside' : 'stands whole'}`);
  }
});

test('feedSpot: a room shorter than the first notice does not hold one notice', () => {
  // 1440 × 900 JA, a host in hand: the column's top at y 199, the search button's foot at 100 — a room of 83 px
  assert.equal(Math.floor(199 - LH.GAP - 100 - LH.GAP), 83);
  assert.equal(LH.feedSpot(199, 900, 100), 'corner', 'by the 72 px rule alone it was the corner: 83 of the notice\'s 102 px shown');
  assert.equal(LH.feedSpot(199, 900, 100, 102), 'top', 'the notice is 102 px: the right column');
  assert.equal(LH.feedSpot(199, 900, 100, 82), 'corner', 'a notice of 82 px stands whole there');
  assert.equal(LH.feedSpot(199, 900, 100, 83), 'corner');
  assert.equal(LH.feedSpot(199, 900, 100, 84), 'top');
  // no notice yet (0), or a short one: the 72 px rule, as before
  assert.equal(LH.feedSpot(98 + 8 + 8 + LH.ONE_NOTICE, 800, 98, 0), 'corner');
  assert.equal(LH.feedSpot(98 + 8 + 8 + LH.ONE_NOTICE, 800, 98, 40), 'corner');
  assert.equal(LH.feedSpot(98 + 8 + 8 + LH.ONE_NOTICE - 1, 800, 98, 40), 'top');
  // livehud asks with the first notice's foot (its height: the column is its offset parent)
  assert.match(lh, /const spot = feedSpot\(top, vh, under, \(feed && noticeEnds\(feed\)\[0\]\) \|\| 0\);/);
});

test('a fake page at 1440 × 900: a host in hand, the column above the bar, a first notice taller than the room', () => {
  const style = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '' }; };
  const el = (r, extra = {}) => ({ hidden: false, style: style(), dataset: {}, scrollHeight: r.height, getClientRects: () => [r], getBoundingClientRect: () => r, ...extra });
  const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  // as measured (JA): the search button 12–48 × 64–100, the column 12–300 × 199–727, the bar 12–473 × 773–888, its
  // strip 24–214 × 738–775; the map's keys from y 720 in the right column
  const sb = el(box(12, 64, 36, 36));
  const rail = el(box(12, 199, 288, 528));
  const waitp = el(box(12, 199, 288, 297));
  const hand = el(box(12, 773, 461, 115));
  const tabs = el(box(24, 738, 190, 37));
  const keys = el(box(1115, 720, 313, 168));
  const notice = (top, h) => ({ ...el(box(12, 108 + top, 348, h)), offsetTop: top, offsetHeight: h });
  const feed = el(box(12, 108, 348, 83), { scrollHeight: 322, children: [notice(0, 102), notice(110, 102), notice(220, 102)] });
  rail.children = [waitp]; rail.querySelector = () => waitp;
  const root = { style: style() };
  const doc = {
    defaultView: { innerWidth: 1440, innerHeight: 900, matchMedia: q => ({ matches: false, media: q }) },
    body: { classList: { toggle() {}, contains: () => false }, dataset: { hand: 'host', drawer: 'closed' } },
    documentElement: root,
    getElementById: id => ({ rail, 'search-btn': sb, feed, panel: { dataset: { drawer: 'closed' } } })[id] ?? null,
    querySelectorAll: sel => (sel.startsWith('#rail') ? [rail, waitp, hand, tabs] : sel.startsWith('.lenses') ? [keys] : []),
  };
  const gcs = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1', getPropertyValue: () => '' });
  try {
    LH.fitLive(doc);
    // the room above the column is 83 px, the first notice 102: the right column, from under the top bar to the keys
    assert.equal(feed.dataset.liveSpot, 'top');
    assert.equal(feed.style.maxHeight, `${720 - 8 - 64}px`, 'all three stand whole there (322 px in 648)');
    // the length is still measured (a village's bar reads 0 from it; a host's bar no longer reads it)
    assert.equal(root.style.getPropertyValue('--corner-rail'), '528px');
    // the first notice is a short one (82 px): it stands whole in the corner, above the column
    feed.children = [notice(0, 82)]; feed.scrollHeight = 82;
    LH.fitLive(doc);
    assert.equal(feed.dataset.liveSpot, undefined, 'the corner');
    assert.equal(root.style.getPropertyValue('--corner-feed-bottom'), `${900 - 199 + 8}px`);
    assert.equal(feed.style.maxHeight, '83px');
  } finally { globalThis.getComputedStyle = gcs; }
});
