// p3-livehud-phone-readability-1225: where hud/livehud.mjs puts the notices and the left column. Two faults on a desktop: the
// strip of marks on a lifted bar lay over the last 27 px of the notice above it, and "While you wait" stood over the search
// button for a frame as the village's bar went up. The page itself is measured by screens/livehud-readable.screen.mjs (not
// run in CI). Keyless: a stand-in page; nothing of the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';

const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
const style = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '' }; };
const el = (rect, more = {}) => { const e = { hidden: false, style: style(), dataset: {}, getClientRects: () => [e.getBoundingClientRect()], getBoundingClientRect: typeof rect === 'function' ? rect : () => rect, ...more }; return e; };
/** One pass over a stand-in page of these pieces (`hidden`: those the stylesheet hides). */
function pass({ w = 1440, h = 900, root = { style: style() }, rail, feed = null, bar = null, strip = null, sheet = null, drawer = 'closed', hidden = [] }) {
  const at = { rail, 'search-btn': el(box(12, 64, 36, 36)), feed, panel: sheet ?? { dataset: { drawer } } };
  const doc = {
    defaultView: { innerWidth: w, innerHeight: h, matchMedia: () => ({ matches: false }) }, documentElement: root,
    body: { classList: { toggle() {}, contains: () => false }, dataset: { hand: bar ? 'village' : '', drawer } },
    getElementById: id => at[id] ?? null,
    querySelectorAll: sel => sel.split(/,\s*/).flatMap(s => ({ '#rail': [rail], '#rail > *': rail.children, '.hand:not([hidden])': [bar], '.tabs': [strip], '#panel': [sheet] })[s] ?? []).filter(Boolean),
  };
  const was = globalThis.getComputedStyle;
  globalThis.getComputedStyle = e => ({ display: 'block', visibility: hidden.includes(e) ? 'hidden' : 'visible', opacity: '1', getPropertyValue: () => '' });
  try { LH.fitLive(doc); } finally { globalThis.getComputedStyle = was; }
  return root.style;
}

test('the bar counts with the strip of marks on its edge, and only with that', () => {
  const bar = box(12, 293, 520, 209), strip = box(24, 258, 190, 37);
  assert.deepEqual(LH.barBox(bar, strip), { left: 12, top: 258, width: 520, height: 244, bottom: 502 });
  for (const other of [undefined, box(529, 826, 382, 62), box(24, 100, 190, 37), box(500, 258, 190, 37), box(24, 300, 190, 37)]) assert.equal(LH.barBox(bar, other), bar);
  assert.equal(LH.barBox(undefined, strip), undefined);
});

test('1440 x 900 in English, a village in hand and More open: the notice stands above the strip of marks', () => {
  // as measured: the strip's foot (295) is above 35 % of the screen (315), and it did not count
  const strip = box(24, 258, 190, 37), wait = el(box(12, 108, 288, 316)), rail = el(box(12, 108, 288, 525), { scrollHeight: 552, children: [wait], querySelector: () => wait });
  assert.ok(strip.bottom < 900 * LH.CORNER_LOW);
  const feed = el(box(12, 136, 348, 114), { scrollHeight: 114, children: [{ dataset: {}, offsetTop: 0, offsetHeight: 114 }] });
  const vars = pass({ rail, feed, bar: el(box(12, 293, 520, 209)), strip: el(strip), sheet: el(box(12, 510, 360, 378), { dataset: { drawer: 'open' } }), drawer: 'open', hidden: [rail, wait] });
  const foot = 900 - parseFloat(vars.getPropertyValue('--corner-feed-bottom'));
  assert.equal(foot, strip.top - LH.GAP);
  assert.equal(feed.dataset.liveSpot, undefined, 'there is room for it in the corner');
  assert.ok(foot - parseFloat(feed.style.maxHeight) >= 100 + LH.GAP, 'and under the search button');
});

test('the village\'s bar goes up: the column is capped from the foot it will have, in the same pass', () => {
  // frontier.css, 1400 px and wider: max(edge, hand-h + 2 edge + 34 - 100 * corner-rail) — with the length of the column still
  // there the foot is the screen's, with 0 it is above the bar (209 px)
  const root = { style: style() }; root.style.setProperty('--corner-rail', '552px');
  const rect = () => { const foot = 900 - Math.max(12, 209 + 24 + 34 - 100 * parseFloat(root.style.getPropertyValue('--corner-rail'))), tall = Math.min(552, parseFloat(rail.style.maxHeight) || 552); return box(12, foot - tall, 288, tall); };
  const wait = el(() => box(12, rect().top, 288, 317)), rail = el(rect, { scrollHeight: 552, children: [wait], querySelector: () => wait });
  assert.equal(rect().bottom, 888);
  pass({ root, rail, bar: el(box(12, 671, 520, 209)), strip: el(box(24, 636, 190, 37)), hidden: [rail] });
  assert.equal(rect().bottom, 633);
  assert.equal(rect().top, 100 + LH.GAP, 'its head stands under the search button (it stood at y 81)');
});

test('the bar put down: the column\'s own length is written again', () => {
  const wait = el(box(12, 336, 288, 317)), rail = el(box(12, 336, 288, 552), { scrollHeight: 552, children: [wait], querySelector: () => wait });
  assert.equal(pass({ rail }).getPropertyValue('--corner-rail'), '552px');
});
