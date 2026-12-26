// test-gaps-57 — what the camera counts as covered while a building's tile is picked (hud/insets.mjs hudInsets):
// #531 fix-lp66b Q-LP66-4 (a) (a phone held upright: the wide notices and the demo's goal card cover the top) and #533
// fix-bi3 Q-VPR531-1 (a) (a short screen: the demo's tag, the folded goal card and the notices, however narrow).
// #531's own test pins two source lines for the upright rule; fix-bi3's fake page always has the goal card lowest and a
// notice wider than half the map. Here a fake page (rects and dataset only) asks the function itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hudInsets } from '../../permutation-server/web/frontier/hud/insets.mjs';
import { buildPickShort } from '../demo/src/phonelayout.mjs';

const box = (top, bottom, left, right) => ({ top, bottom, left, right, width: right - left, height: bottom - top });
const el = (r, extra = {}) => ({ hidden: false, dataset: {}, getBoundingClientRect: () => r, ...extra });
const gone = r => el(r, { gone: true });
/**
 * A page: the map full-bleed, the top bar 50 px, the dock 58 px at the foot, the bar's card (`#hand-pop`) `cardH` px over
 * the dock. `card`: its dataset; `cardHidden`; `goal` / `tag`: the demo's goal card and tag (an element or null);
 * `feed`: the notices.
 */
function page({ w = 390, h = 844, card = { mode: 'card', pop: 'build', pick: 'build' }, cardHidden = false, cardH = 67, goal = null, tag = null, feed = [] } = {}) {
  const ids = { 'frontier-map': el(box(0, h, 0, w)), topbar: el(box(0, 50, 0, w)), 'hand-pop': el(box(h - 58 - cardH, h - 58, 0, w), { dataset: card, hidden: cardHidden }), 'demo-goal': goal, 'sample-tag': tag };
  const dock = el(box(h - 58, h, 0, w));
  return { defaultView: { innerWidth: w, innerHeight: h, getComputedStyle: e => ({ display: e?.gone ? 'none' : 'block', visibility: 'visible', position: 'fixed' }) },
    getElementById: id => ids[id] ?? null,
    querySelector: s => (s === 'nav.tabs' ? dock : s === '#hand-pop[data-pick="build"]:not([hidden])' ? (card.pick === 'build' && !cardHidden ? ids['hand-pop'] : null) : null),
    querySelectorAll: s => (s === '#feed > *' ? feed : []) };
}
const FOOT = 58 + 67; // the dock and the chip row over it

test('tg57: Q-LP66-4 (a): a phone held upright — while a building\'s tile is picked the wide notices and the goal card cover the top', () => {
  // loop-play66 BREAK-1 at 390x844: the turn's notice (y 60–150) and the goal card under it (151–205) stood over every lit tile
  const notice = el(box(60, 150, 10, 380)), goal = el(box(151, 205, 8, 382));
  assert.deepEqual(hudInsets(page({ feed: [notice], goal })), { top: 205, right: 0, bottom: FOOT, left: 0 }, 'the free part: under the goal card, over the chip row');
  assert.equal(hudInsets(page({ feed: [notice] })).top, 150, 'no goal card: under the notice');
  assert.equal(hudInsets(page({ goal })).top, 205, 'no notice: under the goal card');
  assert.equal(hudInsets(page({ feed: [el(box(60, 150, 10, 380)), el(box(152, 230, 10, 380))], goal })).top, 230, 'the lowest of them');
  // nothing there: the top bar only
  assert.equal(hudInsets(page()).top, 50);
  // what is not on screen is not counted
  assert.equal(hudInsets(page({ feed: [gone(box(60, 150, 10, 380))], goal: gone(box(151, 205, 8, 382)) })).top, 50, 'display: none');
  assert.equal(hudInsets(page({ feed: [el(box(60, 150, 10, 380), { hidden: true })], goal: el(box(151, 205, 8, 382), { hidden: true }) })).top, 50, 'hidden');
  assert.equal(hudInsets(page({ feed: [el(box(60, 60, 10, 380))], goal: el(box(151, 151, 8, 382)) })).top, 50, 'no height');
  // upright, a narrow piece (less than half the map wide) is a corner piece: a tile may stand beside it
  assert.equal(hudInsets(page({ feed: [el(box(60, 300, 10, 150))], goal: el(box(151, 400, 250, 382)) })).top, 50);
  // at least 96 px stay free over the chip row, however long the notices
  assert.equal(hudInsets(page({ feed: [el(box(60, 700, 10, 380))] })).top, 844 - FOOT - 96);
  assert.equal(hudInsets(page({ goal: el(box(151, 800, 8, 382)) })).top, 844 - FOOT - 96);
});

test('tg57: Q-LP66-4 (a): only a building\'s tile pick counts the goal card; no pick, a hidden card or another card: as before', () => {
  const notice = el(box(60, 150, 10, 380)), goal = el(box(151, 205, 8, 382));
  // the build card open as the fan (no tile picked yet): neither is counted, nor the card
  assert.deepEqual(hudInsets(page({ card: { mode: 'fan', pop: 'build' }, feed: [notice], goal })), { top: 50, right: 0, bottom: 58, left: 0 });
  assert.equal(hudInsets(page({ card: { mode: 'card', pop: 'train' }, feed: [notice], goal })).top, 50, 'the training card: not a pick');
  // the route card of an expedition counted the notices before #531 and still does — but never the goal card
  assert.equal(hudInsets(page({ card: { mode: 'card', pop: 'expedition-compose' }, feed: [notice], goal })).top, 150);
  // the pick's card put away with its dataset still saying "build" (the hand gone): nothing of the pick is counted
  assert.deepEqual(hudInsets(page({ cardHidden: true, feed: [notice], goal })), { top: 50, right: 0, bottom: 58, left: 0 });
  // a desktop (1440x900): a building's pick counts the card, never the notices or the goal card
  assert.equal(hudInsets(page({ w: 1440, h: 900, feed: [el(box(60, 150, 100, 1300))], goal: el(box(151, 205, 100, 1300)) })).top, 50);
});

test('tg57: Q-VPR531-1 (a): a short screen — each of the tag, the goal card and a notice counts on its own, however narrow; nothing in the lower half', () => {
  const S = { w: 667, h: 375 };
  // the demo's tag alone (the goal card folded away or not there): the free part begins under the tag
  assert.equal(hudInsets(page({ ...S, tag: el(box(66, 96, 58, 290)) })).top, 96);
  // the goal card alone
  assert.equal(hudInsets(page({ ...S, goal: el(box(98, 128, 58, 572)) })).top, 128);
  // a narrow notice alone (200 px of 667: not "half the map wide") — counted on a short screen
  assert.equal(hudInsets(page({ ...S, feed: [el(box(100, 150, 100, 300))] })).top, 150);
  // a tag lower than the goal card (a two-line tag): the lowest wins
  assert.equal(hudInsets(page({ ...S, tag: el(box(66, 140, 58, 290)), goal: el(box(98, 128, 300, 572)) })).top, 140);
  // 844x390 (760 px and wider: the upright rule is off): a narrow notice and the tag count all the same
  assert.equal(hudInsets(page({ w: 844, h: 390, feed: [el(box(100, 150, 300, 500))] })).top, 150);
  assert.equal(hudInsets(page({ w: 844, h: 390, tag: el(box(66, 96, 250, 336)) })).top, 96);
  assert.equal(hudInsets(page({ w: 844, h: 390, goal: el(box(105, 133, 258, 830)) })).top, 133);
  // a piece whose top is in the lower half of the map is not "the row under the top bar": not counted
  assert.equal(hudInsets(page({ ...S, goal: el(box(98, 128, 58, 572)), feed: [el(box(200, 240, 100, 300))] })).top, 128);
  assert.equal(hudInsets(page({ ...S, tag: el(box(190, 230, 58, 290)) })).top, 50);
  // hidden pieces are not counted
  assert.equal(hudInsets(page({ ...S, tag: gone(box(66, 96, 58, 290)), goal: el(box(98, 128, 58, 572), { hidden: true }), feed: [gone(box(100, 160, 100, 300))] })).top, 50);
  // at least 96 px stay free over the chip row
  assert.equal(hudInsets(page({ ...S, tag: el(box(66, 186, 58, 290)) })).top, 375 - FOOT - 96);
  // exactly 500 px high is still short; 501 is not
  assert.equal(hudInsets(page({ w: 900, h: 500, tag: el(box(66, 96, 58, 290)) })).top, 96);
  assert.equal(hudInsets(page({ w: 900, h: 501, tag: el(box(66, 96, 58, 290)) })).top, 50);
  // no pick on a short screen: the tag and a narrow notice are corner pieces again
  assert.equal(hudInsets(page({ ...S, card: { mode: 'fan', pop: 'build' }, tag: el(box(66, 96, 58, 290)), feed: [el(box(100, 160, 100, 300))] })).top, 50);
  assert.equal(hudInsets(page({ ...S, cardHidden: true, tag: el(box(66, 96, 58, 290)) })).top, 50, 'the card put away');
});

test('tg57: Q-VPR531-1 (a): the notices are held only while the pick\'s chip row stands on a screen at most 500 px high', () => {
  assert.equal(buildPickShort(page({ w: 667, h: 375 })), true);
  assert.equal(buildPickShort(page({ w: 900, h: 500 })), true, '500 px: still short (the stylesheet\'s max-height: 500px)');
  assert.equal(buildPickShort(page({ w: 900, h: 501 })), false);
  assert.equal(buildPickShort(page({ w: 667, h: 375, cardHidden: true })), false, 'the chip row put away (hidden): the notices come back');
  assert.equal(buildPickShort(page({ w: 667, h: 375, card: { mode: 'card', pop: 'build', pick: 'dress' } })), false, 'another pick (a host\'s dress): not held');
  assert.equal(buildPickShort(page({ w: 667, h: 375, card: { mode: 'fan', pop: 'build' } })), false, 'the fan, no tile picked');
});

// ------------------------------------------------------------------ app.mjs (a browser module: source pins)
test('tg57: bld-impl-3 / fix-bi3: the map\'s tag is the short words but the live line keeps the full sentence; the dropped click is caught before any handler', () => {
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  // mapNote(hit, say, short): `say` stays the full sentence (the screen reader's line reads FS.mapNote.say), `text` — what
  // the map paints at the tile — is the short form when one is given
  assert.match(app, /function mapNote\(hit, say, short = null\) \{/);
  assert.match(app, /FS\.mapNote = \{ p: hit\.p, q: hit\.q, tile: hit\.idx, say, get text\(\) \{ return \(short \?\? say\)\(\); \}, at: fxNow\(\) \};/);
  // the one click after a tap on a lit tile is taken in the CAPTURE phase at the document (a bubble-phase listener would
  // run after the button's own handler had already opened the card), and removed in the same phase
  const drop = app.slice(app.indexOf('function dropGhostClick('), app.indexOf('/** Where the bar stands'));
  assert.equal([...drop.matchAll(/doc\.addEventListener\('click', drop, true\);/g)].length, 1);
  assert.equal([...drop.matchAll(/doc\.removeEventListener\('click', drop, true\)/g)].length, 2);
  assert.doesNotMatch(drop, /EventListener\('click', drop(, false)?\)/);
});
