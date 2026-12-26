// fix-opening — owner r0ze 2026-12-10 17:58 (inbox 2026-12-10-1758-r0ze-lp86-lp87-fgc-fcp.md):
//   Q-LP86-1 (a): on a phone the opening shows the player's own village — the camera aims at the free map (the folded
//                 goal card counted as covering the top), the goal card folds to its one-line strip at Join, and the
//                 join notices ("Your village is placed", the turn's summary) wait while the first village's sheet is up.
//   Q-LP86-2 (a): the opening zoom is chosen by the map's CSS width, not by devicePixelRatio.
// (loop-play86 LP86-1, loop-play87 LP87-1)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as opening from '../../permutation-server/web/frontier/map/opening.mjs';
import { RADIUS } from '../../permutation-server/web/map.mjs';
import { hudInsets, JOIN_PLATE_ROOM } from '../../permutation-server/web/frontier/hud/insets.mjs';
import { openingHold, openingKeep, openingWait } from '../../permutation-server/web/frontier/hud/feed.mjs';
import { joinFoldNext } from '../demo/src/goalhud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

// ------------------------------------------------------------------ Q-LP86-2 (a): the hero zoom by CSS width
test('Q-LP86-2 (a): the hero zoom is chosen by CSS width — 1.4 from 1024 px, 1.34 below — at any devicePixelRatio', () => {
  assert.equal(opening.HERO_WIDE, 1024);
  for (const w of [1024, 1280, 1366, 1440, 1920, 2560]) assert.equal(opening.heroZoom(w), 1.4, `${w} px`);
  for (const w of [1023, 932, 844, 768, 667, 430, 390, 375, 320]) assert.equal(opening.heroZoom(w), 1.34, `${w} px`);
  // (no width known — a canvas not laid out yet, or a caller without one: the desktop's)
  assert.equal(opening.heroZoom(), 1.4); assert.equal(opening.heroZoom(0), 1.4); assert.equal(opening.heroZoom(Number.NaN), 1.4);
  // the same layout gets the same zoom: a Retina Mac at 1440 CSS px is a 1440 px screen (loop-play86 r0ze-01 / r0ze-02)
  const lord = { mode: 'play', ready: true, stage: 'final', faction: 0, candidates: [], active: 0 };
  const own = [{ p: 2, q: 0, tile: 7 }];
  for (const dpr of [1, 2, 3]) {
    assert.equal(opening.openingPlan(lord, { ringsOpen: 2, own }, { width: 1440, height: 900 }, { dpr }).view.zoom, 1.4, `1440 at dpr ${dpr}`);
    assert.equal(opening.openingPlan(lord, { ringsOpen: 2, own }, { width: 390, height: 844 }, { dpr }).view.zoom, 1.34, `390 at dpr ${dpr}`);
  }
  // the phone value keeps every village's plate and badges (map/plates.mjs PLATE_BADGES_R: a hex radius of 48 px)
  assert.ok(opening.heroZoom(390) * RADIUS >= 48);
  // nothing asks the screen's density for it any more
  for (const f of ['map/fmap.mjs', 'app.mjs', 'people/onboard.mjs', 'people/battle.mjs']) {
    assert.doesNotMatch(src(`../../permutation-server/web/frontier/${f}`), /heroZoom\((?:this\.)?dpr|heroZoom\(map\.dpr|heroZoom\(dpr\)/, f);
  }
});

// ------------------------------------------------------------------ Q-LP86-1 (a): the camera aims under the folded card
const box = (top, bottom, left = 0, right = 390) => ({ top, bottom, left, right, width: right - left, height: bottom - top });
function page({ w = 390, h = 844, goal = box(166, 216, 8, 310), cls = ['folded', 'dg-join-fold'], sheet = box(420, 844, 0, 390), trav = null, rel = null } = {}) {
  const el = (r, extra = {}) => ({ hidden: false, dataset: {}, getBoundingClientRect: () => r, ...extra });
  const ids = {
    'frontier-map': el(box(0, h, 0, w)), topbar: el(box(0, 50, 0, w)),
    panel: sheet && el(sheet, { dataset: { drawer: 'open', sheet: 'half' } }),
    'demo-goal': goal && el(goal, { classList: { contains: c => cls.includes(c) } }),
    'demo-trav-list': trav && el(trav), 'demo-rel-btn': rel && el(rel),
  };
  return { defaultView: { innerWidth: w, innerHeight: h, getComputedStyle: e => ({ display: 'block', visibility: 'visible', position: e === ids.panel ? 'absolute' : 'fixed' }) },
    getElementById: id => ids[id] ?? null, querySelector: () => null, querySelectorAll: () => [] };
}
test('Q-LP86-1 (a): on a phone the goal card folded at Join covers the top of the map — the opening frames the village under it', () => {
  assert.equal(JOIN_PLATE_ROOM, 28, 'room for the village\'s name plate under the strip (360x640: its top half went under it)');
  // 390x844, the first village's sheet half up: the free part is between the card's foot and the sheet
  assert.deepEqual(hudInsets(page()), { top: 216 + JOIN_PLATE_ROOM, right: 0, bottom: 424, left: 0 });
  // the Travelers / Relations buttons on the sheet's edge cover the foot too (the palisade stood under them)
  assert.deepEqual(hudInsets(page({ trav: box(380, 412, 8, 166), rel: box(380, 412, 176, 284) })), { top: 216 + JOIN_PLATE_ROOM, right: 0, bottom: 844 - 380, left: 0 });
  // ... but not when they stand above the card (the strip above it, Q-503B-1 (a)), and never past 96 px free
  assert.equal(hudInsets(page({ trav: box(130, 160, 8, 60) })).bottom, 424);
  assert.equal(hudInsets(page({ trav: box(300, 360, 8, 166) })).bottom, 844 - 216 - JOIN_PLATE_ROOM - 96);
  // not when they stand away from the sheet's edge (under the card, the sheet down: 430x932 JA)
  assert.equal(hudInsets(page({ w: 430, h: 874, sheet: null, goal: box(166, 208, 8, 350), trav: box(341, 375, 8, 150) })).bottom, 0);
  // and not without Join's fold
  assert.equal(hudInsets(page({ cls: ['folded'], trav: box(323, 353, 8, 166) })).bottom, 424);
  // the sheet down, the village bar standing: the same top
  assert.equal(hudInsets(page({ sheet: null })).top, 216 + JOIN_PLATE_ROOM);
  // 430x932, 375x667: the same rule
  assert.equal(hudInsets(page({ w: 430, h: 932, goal: box(166, 214, 8, 350), sheet: box(470, 932, 0, 430) })).top, 214 + JOIN_PLATE_ROOM);
  assert.equal(hudInsets(page({ w: 375, h: 667, sheet: box(380, 667, 0, 375) })).top, 216 + JOIN_PLATE_ROOM);
  // never more than leaves 96 px free above what covers the foot (667x375 sideways: the band is the top bar's)
  assert.equal(hudInsets(page({ w: 667, h: 375, goal: box(98, 128, 58, 572), sheet: box(155, 375, 0, 667) })).top, 59);
  // not at Join's fold: as before (the top bar only) — a card the player opened, or before Join
  assert.equal(hudInsets(page({ cls: ['folded'] })).top, 50);
  assert.equal(hudInsets(page({ cls: [] })).top, 50);
  // a desktop: never (the card stands beside the left column, not over the middle)
  assert.equal(hudInsets(page({ w: 1440, h: 900, sheet: null, goal: box(112, 300, 72, 382) })).top, 50);
});

// ------------------------------------------------------------------ Q-LP86-1 (a): the card folds to one line at Join
test('Q-LP86-1 (a): the goal card folds to its one-line strip at Join on a phone, until the player opens it or touches the map', () => {
  assert.equal(joinFoldNext(false, { joinedNow: true, narrow: true }), true, 'joined just now, on a phone');
  assert.equal(joinFoldNext(true, { narrow: true }), true, 'it stays');
  assert.equal(joinFoldNext(true, { narrow: true, byHand: true }), false, 'Show (or a tap on the pill): the player opened it');
  assert.equal(joinFoldNext(true, { narrow: true, touched: true }), false, 'the player touched the map: the village was seen');
  assert.equal(joinFoldNext(false, { joinedNow: true, narrow: false }), false, 'a desktop: never');
  assert.equal(joinFoldNext(true, { narrow: false }), false, 'the window grew wider than a phone');
  assert.equal(joinFoldNext(false, { narrow: true }), false, 'a reload of a joined game: not folded by this');
  const g = src('../demo/src/goalhud.mjs'), pl = src('../demo/src/phonelayout.mjs');
  assert.match(g, /card\.classList\.toggle\('dg-join-fold', joinFold\)/);
  // the strip: flag + progress + Show on one row (the title is dropped), the race line under it (Q-LP46-1 (a))
  assert.match(pl, /#demo-goal\.dg-join-fold header>span:not\(\.dg-pill\)\{display:none\}/);
  assert.match(pl, /#demo-goal\.dg-join-fold header \.dg-pill\{margin-left:0;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/);
  assert.doesNotMatch(pl, /dg-join-fold[^{]*\.dg-race\{display:none/, 'the race line stays in sight');
});

// ------------------------------------------------------------------ Q-LP86-1 (a): the join notices wait for the sheet
test('Q-LP86-1 (a): on a phone the notices wait while the first village\'s sheet is up; a refusal and a standing threat never wait', () => {
  const FS = { homeGrant: { p: 2, q: 0, site: 0 } };
  assert.equal(openingHold(FS, { phone: true }), true);
  assert.equal(openingHold(FS, { phone: false }), false, 'a desktop: the notice stands beside the drawer');
  assert.equal(openingHold({ ...FS, titleUp: true }, { phone: true }), false, 'the title card: nothing is shown anyway');
  assert.equal(openingHold({}, { phone: true }), false, 'the sheet put away: they come');
  // (Q-FO-1 (a)) sideways they wait for the whole first look — until the player touches the map or the sheet's handle
  assert.equal(openingHold({ openingLow: true }, { phone: true, sideways: true }), true);
  assert.equal(openingHold({ openingLow: false }, { phone: true, sideways: true }), false);
  assert.equal(openingHold({ openingLow: true }, { phone: true, sideways: false }), false, 'upright: only while the sheet is up');
  const done = { state: 'done', text: 'Your village is placed' }, refused = { state: 'refused', text: 'No.' }, busy = { state: 'busy', text: 'Sending…' };
  const items = [{ id: 'tx' }, { id: 'replay' }, { id: 'turn:44' }, { id: 'n:a', alarm: false }, { id: 'n:b', alarm: true }];
  assert.deepEqual(openingKeep(items, done).map(x => x.id), ['replay', 'n:b']);
  assert.deepEqual(openingKeep(items, refused).map(x => x.id), ['tx', 'replay', 'n:b']);
  assert.deepEqual(openingKeep([{ id: 'tx' }], busy).map(x => x.id), ['tx']);
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /const opening = openingWaits\(\);\n  if \(opening\) items\.splice\(0, items\.length, \.\.\.feed\.openingKeep\(items, st\)\);\n[^]*?openingWas = opening;\n  syncStack\(el, items\);/);
  // the sheet put away: the map at rest is woken, so the opening re-reads what covers it (430x932 JA stayed under the sheet's old top)
  assert.match(app, /if \(openingWas && !opening\) for \(const ms of \[0, 450, 1000\]\) setTimeout\(\(\) => \{ try \{ globalThis\.__wyllsMap\?\.invalidate\?\.\(\); \}/);
  // a held "done" is told in full once the sheet is down: its time counts from then
  assert.match(app, /if \(openingWaits\(\) && n\?\.ok\) noticeSeen\.at = Date\.now\(\);/);
});

// ------------------------------------------------------------------ verify-pr691 (CI fix-loop59-check, 667x375 EN + JA)
// The sideways first look kept the notices waiting until the map was touched: a player who joined on a phone held sideways,
// put the welcome away and only watched got no turn's card at all (12 turns in the check). That wait now ends with the turn
// the first look began in; while the first village's sheet stands they wait as before (Q-LP86-1 (a)).
test('verify-pr691: sideways, with the welcome put away the notices wait no longer than the turn the first look began in; Tab into the low welcome ends the first look', () => {
  assert.equal(openingHold({ openingLow: true }, { phone: true, sideways: true, sameTurn: true }), true, 'the join turn: they wait');
  assert.equal(openingHold({ openingLow: true }, { phone: true, sideways: true, sameTurn: false }), false, 'a later turn: they come');
  assert.equal(openingHold({ openingLow: true, homeGrant: { p: 2, q: 0, site: 0 } }, { phone: true, sideways: true, sameTurn: false }), true, 'the sheet still up: the owner\'s rule');
  assert.equal(openingHold({ homeGrant: { p: 2, q: 0, site: 0 } }, { phone: true, sameTurn: false }), true, 'upright: as before');
  assert.deepEqual(openingWait(false, 43, null), { wait: false, since: null }, 'nothing waits');
  assert.deepEqual(openingWait(true, 43, null), { wait: true, since: 43 }, 'the wait begins: this turn is remembered');
  assert.deepEqual(openingWait(true, 43, 43), { wait: true, since: 43 }, 'the same turn: still waiting');
  assert.deepEqual(openingWait(true, 44, 43), { wait: false, since: 43 }, 'the next turn: the wait is over');
  assert.deepEqual(openingWait(true, 55, 43), { wait: false, since: 43 }, 'and it does not begin again while the first look stands');
  assert.deepEqual(openingWait(false, 55, 43), { wait: false, since: null }, 'the first look over: forgotten');
  assert.deepEqual(openingWait(true, 0, null), { wait: true, since: 0 }, 'turn 0 is a turn');
  assert.deepEqual(openingWait(true, 1, 0), { wait: false, since: 0 });
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /const w = feed\.openingWait\(!!FS\.openingLow && sideways\(\), bell, openingSince\);\n  openingSince = w\.since;\n  return feed\.openingHold\(FS, \{ phone: phone\(\), sideways: sideways\(\), sameTurn: w\.wait \}\);/);
  assert.equal(app.split('feed.openingHold(').length - 1, 1, 'openingHold is asked in one place, behind the turn bound');
  // keyboard: the welcome's button stood under the 64 px peek's cut with the focus on it
  assert.match(app, /if \(FS\.openingLow && e\.key === 'Tab' && e\.target\?\.closest\?\.\('#panel-body'\)\) openingLowEnd\(\);/);
});

// ------------------------------------------------------------------ Q-FO-1 (a), r0ze 2026-12-10 (manager 18:52)
// A phone held sideways (667x375): the "First village" sheet and the village bar open LOW for the first look only.
test('Q-FO-1 (a): sideways, the first village\'s sheet stays at its peek and the village bar is one row, for the first look only', async () => {
  const { lowFirstLook, SIDEWAYS_PHONE } = await import('../../permutation-server/web/frontier/hud/drawer.mjs');
  assert.equal(SIDEWAYS_PHONE, '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)');
  assert.equal(lowFirstLook('home', { sideways: true, low: true }), true, 'the welcome, sideways, first look: stays low');
  assert.equal(lowFirstLook('home', { sideways: true, low: false }), false, 'after the first look: it lifts as before');
  assert.equal(lowFirstLook('home', { sideways: false, low: true }), false, 'upright: as before');
  assert.equal(lowFirstLook('holding', { sideways: true, low: true }), false, 'another drawer the player asked for: lifts');
  const app = src('../../permutation-server/web/frontier/app.mjs'), css = src('../../permutation-server/web/frontier/frontier.css');
  assert.match(app, /else if \(lowFirstLook\(d\.kind, \{ sideways: sideways\(\), low: !!FS\.openingLow \}\)\) \{ if \(sheetRef\.state\(\) !== 'peek'\) sheetRef\.set\('peek'\); \}\n    else if \(LIFTS\.has\(d\.kind\) && sheetRef\.state\(\) === 'peek'\) sheetRef\.set\('half'\);/);
  // the first look starts with the welcome sideways and ends at the player's first touch of the map or of the sheet
  assert.match(app, /if \(d\?\.kind === 'home' && sideways\(\) && FS\.openingLow === undefined\) FS\.openingLow = true;/);
  assert.match(app, /e\.target\?\.closest\?\.\('#frontier-map, \[data-sheet-handle\]'\)/, 'the map or the sheet\'s handle — not the welcome\'s ✕');
  // the bar: one row — the figures, the reasons and the note wait
  assert.match(css, /body\.opening-low \.hand :is\(\.hand-fig, \.hand-why\), body\.opening-low \.hand \.hand-note \{ display: none; \}/);
  // the welcome at its peek: its handle and title row only
  assert.match(css, /body\.opening-low \.panel\[data-sheet="peek"\]\[data-kind="home"\] \{ max-height: 64px; overflow: hidden; \}/);
});
