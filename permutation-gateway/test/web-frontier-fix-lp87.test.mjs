// fix-lp87 — loop-play87's leftovers that need no owner answer:
//   LP87-4  the viewer's own village's name plate vanished for ~2.5 s after a build or "Form 300": the moment's caption
//           (fx/stage.mjs playMoment caption → fx.hush) put the whole label pile of the village's tile away, own plate
//           too, while the caption stood above it anyway (fx/effects.mjs tag: pileRise). A caption on the viewer's OWN
//           village no longer hushes it; every other tile is hushed as before (and so are the landing and the promotion,
//           which show the name themselves).
//   LP87-6  great-work "N%" pins were cut by the goal card and by the screen's side: they stood on their tile point with
//           only that point tested. They join the map labels' nudge set (#542, map/labelpass.mjs): slide in from a side,
//           step out from under the card, else not drawn.
//   LP87-9  "Your first host stands" (milestone banner) and "Turn N / A new turn" (the toll's banner) came at one toll and
//           stood stacked mid-screen over the village (on a phone the banner's band reached down onto it): the milestone
//           steps back while the turn's banner plays (frontier.css), as it already does for an open card of the bar
//           (LP14-13), and one that opens under the banner gets that time back (app.mjs showMilestone).
// Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { playMoment, playLanded, ownVillageAt } from '../../permutation-server/web/frontier/fx/stage.mjs';
import { sitePinAt, sitePinBox, PIN_LIFT } from '../demo/src/goalhud.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const OWN = { p: 2, q: 0, tile: 7 }, OTHER = { p: 2, q: 0, tile: 9 };

/** A recording fx engine whose map draws the viewer's own village on OWN's tile (map/fmap.mjs villageAt → tile model). */
function rig({ own = OWN } = {}) {
  const hushed = [], played = [];
  const fx = {
    hushed, played,
    play(name, args) { played.push({ name, args }); return []; },
    hush(at, dur, delay = 0) { hushed.push({ at, dur, delay }); return { cancel() {} }; },
    sound() { return false; }, shake() { return true; }, add() { return null; },
    motionLevel: () => 'full', view: () => ({ x: 0, y: 0, zoom: 1 }), onStage: () => true,
    map: { villageAt: (p, q, tile) => (own && p === own.p && q === own.q && tile === own.tile ? { hero: true, state: 1, owner: 0, site: 3 } : p === 2 ? { hero: false, state: 1, owner: 1, site: 4 } : null), fieldPoints: () => [] },
  };
  return fx;
}
const bus = { emit() {} };

test('LP87-4: ownVillageAt reads the map\'s own-village flag; nothing else counts', () => {
  const fx = rig();
  assert.equal(ownVillageAt(fx, OWN), true);
  assert.equal(ownVillageAt(fx, OTHER), false, 'another nation\'s village');
  assert.equal(ownVillageAt(fx, { p: 5, q: 5, tile: 1 }), false, 'no village there');
  assert.equal(ownVillageAt({ map: null }, OWN), false, 'no map');
  assert.equal(ownVillageAt({ map: { villageAt() { throw new Error('x'); } } }, OWN), false, 'the map\'s own fault');
  assert.equal(ownVillageAt(fx, { q: 1, r: 2 }), false, 'a bare hex');
});

test('LP87-4: a "built" / "muster" caption on the OWN village keeps its plate (no hush); on another tile it still hushes', () => {
  for (const kind of ['built', 'muster']) {
    const fx = rig();
    playMoment(fx, { kind, ...OWN, site: 3, faction: 0, own: true, label: 'Farm', unit: 0, n: 7, troops: 300 }, { bus });
    assert.ok(fx.played.some(c => c.name === 'tag'), `${kind}: the caption still plays`);
    assert.deepEqual(fx.hushed, [], `${kind}: own village not hushed`);
    const fx2 = rig();
    playMoment(fx2, { kind, ...OTHER, site: 4, faction: 1, own: false, label: 'Farm', unit: 0, n: 7, troops: 300 }, { bus });
    assert.equal(fx2.hushed.length, 1, `${kind}: another village is hushed as before`);
    assert.deepEqual(fx2.hushed[0].at, { p: OTHER.p, q: OTHER.q, tile: OTHER.tile });
  }
});

test('LP87-4: an own order landing on the own village tile keeps its plate; on a plot tile it hushes as before', () => {
  const fx = rig();
  playLanded(fx, { id: 'a1', tile: OWN, faction: 0 });
  assert.deepEqual(fx.hushed, []);
  const fx2 = rig();
  playLanded(fx2, { id: 'a2', tile: { p: 2, q: 0, tile: 11 }, faction: 0 });
  assert.equal(fx2.hushed.length, 1);
});

test('LP87-4: a village LOST still puts its labels away (the band says it), even the own one', () => {
  const fx = rig();
  playMoment(fx, { kind: 'village', ...OWN, site: 3, from: 0, to: 2, own: true, lost: true }, { bus });
  assert.equal(fx.hushed.length, 1);
});

const VIEW = { w: 1440, h: 900 };
const CARD = { x: 12, y: 112, w: 310, h: 262 };   // the goal card at 1440×900 (loop-play87 r0ze-17: right edge x 322)
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('LP87-6: a free pin stands on its tile point', () => {
  assert.deepEqual(sitePinAt(700, 500, '34%', [CARD], VIEW), { x: 700, y: 500 });
});

test('LP87-6: a pin cut by the screen\'s left side (x 0) slides in whole', () => {
  const at = sitePinAt(0, 600, '0%', [CARD], VIEW);
  assert.ok(at, 'drawn');
  const b = sitePinBox(at.x, at.y, '0%');
  assert.ok(b.x >= 5.5, `left edge inside: ${b.x}`);
  assert.equal(at.y, 600);
  // r0ze-17's "0%" at (0, 397), just under the card's foot (374): in whole, and clear of the card too
  const c = sitePinAt(0, 397, '0%', [CARD], VIEW), cb = sitePinBox(c.x, c.y, '0%');
  assert.ok(cb.x >= 5.5 && !overlaps(cb, CARD), JSON.stringify(c));
  const r = sitePinAt(1440, 600, '100%', [], VIEW), br = sitePinBox(r.x, r.y, '100%');
  assert.ok(br.x + br.w <= VIEW.w - 5.5, 'the right side too');
});

test('LP87-6: a pin half under the goal card\'s right edge steps out of it', () => {
  const at = sitePinAt(320, 300, '0%', [CARD], VIEW);
  assert.ok(at, 'drawn');
  assert.ok(!overlaps(sitePinBox(at.x, at.y, '0%'), CARD), `clear of the card: ${JSON.stringify(at)}`);
  assert.ok(Math.hypot(at.x - 320, at.y - 300) <= 96, 'within the labels\' reach');
});

test('LP87-6: with the path art on, the pin stands PIN_LIFT px higher (pathtiles-hud #pt-lift) and is judged there', () => {
  const PT = read('../demo/src/pathtiles-hud.mjs');
  assert.ok(PT.includes(`.demo-castle.demo-site,.demo-castle.demo-marker{margin-top:-${PIN_LIFT}px}`));
  // (the browser's bad case: tile point (320, 440), lifted box 396..440 under the card's foot 398 — free when unlifted)
  assert.deepEqual(sitePinAt(320, 464, '0%', [CARD], VIEW), { x: 320, y: 464 });
  const at = sitePinAt(320, 464, '0%', [CARD], VIEW, PIN_LIFT);
  assert.ok(at && !overlaps(sitePinBox(at.x, at.y, '0%', PIN_LIFT), CARD), JSON.stringify(at));
});

test('LP87-6: a pin deep under the card is not drawn (no place within reach)', () => {
  assert.equal(sitePinAt(150, 250, '12%', [CARD], VIEW), null);
});

test('LP87-6: goalhud places the site pins through sitePinAt with the map\'s own no-go list', () => {
  const GOAL = read('../demo/src/goalhud.mjs');
  assert.match(GOAL, /import \{ createLabelPass \} from '..\/..\/..\/permutation-server\/web\/frontier\/map\/labelpass\.mjs'/);
  assert.match(GOAL, /map\.nogoBoxes\?\.\(\)/);
  assert.match(GOAL, /sc = on && sitePinAt\(on\.x, on\.y, /);
  assert.match(GOAL, /getElementById\?\.\('pt-lift'\) \? PIN_LIFT : 0/);
});

test('LP87-9: the milestone banner steps back while the turn\'s banner plays (every width), and gets that time back', () => {
  const CSS = read('../../permutation-server/web/frontier/frontier.css');
  assert.ok(CSS.includes('\nbody:has(#bell-toll.fx-banner-host:not([hidden])) .mile-banner { visibility: hidden; }\n'));
  const APP = read('../../permutation-server/web/frontier/app.mjs');
  assert.match(APP, /import \{ tollBanner, TOLL_BANNER_AT, TOLL_BANNER_SECS \} from '\.\/fx\/stage\.mjs';/);
  assert.match(APP, /const underToll = !!doc\.querySelector\?\.\('#bell-toll\.fx-banner-host:not\(\[hidden\]\)'\);/);
  assert.match(APP, /\+ \(underToll \? Math\.round\(\(TOLL_BANNER_AT \+ TOLL_BANNER_SECS\) \* 1000\) : 0\)\);/);
  // the toll's banner is carried in #bell-toll with that class while it plays (fx/effects.mjs banner `into`)
  const FX = read('../../permutation-server/web/frontier/fx/effects.mjs');
  assert.match(FX, /el\.classList\.add\('fx-banner', 'fx-banner-host'\)/);
  assert.match(FX, /el\.classList\.remove\('fx-banner', 'fx-banner-host'\)/);
  const ST = read('../../permutation-server/web/frontier/fx/stage.mjs');
  assert.match(ST, /into: fx\.doc\?\.getElementById\?\.\('bell-toll'\) \?\? '#bell-toll'/);
});

test('LP87-9 (verify-pr688): a turn banner that starts while the milestone stands gives the hidden time back', () => {
  // In the real play (build → train 300 → form 300, the demo's clock) the first host's line opened ~0.2 s after one toll's
  // banner and the next toll's banner hid it ~1.3 s later for ~1.6 s of a phone's 4.2 s; showMilestone's underToll never fired.
  const APP = read('../../permutation-server/web/frontier/app.mjs');
  assert.match(APP, /\n  mileEnd = mileAt \+ \(small \? MILE_PHONE_MS : milestones\.BANNER_MS\) \+ \(underToll \? TOLL_MS : 0\);\n/);
  assert.match(APP, /\nconst TOLL_MS = Math\.round\(\(TOLL_BANNER_AT \+ TOLL_BANNER_SECS\) \* 1000\);\n/);
  const fn = APP.slice(APP.indexOf('\nfunction mileTollBack() {'), APP.indexOf('\n}\n', APP.indexOf('\nfunction mileTollBack() {')) + 3);
  assert.ok(fn.includes('if (!mileTimer) return;') && fn.includes('mileEnd += TOLL_MS;') && fn.includes('mileTimer = setTimeout(closeMilestone, Math.max(0, mileEnd - Date.now()));'), fn);
  // it runs at the toll, on the line after the bell's emit, only when that toll shows its banner
  // (fix-lp88, D-merge-train-13: asked when the banner would start — web-frontier-fix-lp88.test.mjs)
  const bell = APP.indexOf("    fxEmit('bell', { turn: bell, home:"), back = APP.indexOf('    if (tollBanner(FS) && !quiet) setTimeout(() => { if (tollBanner(FS) && !demoEnded(FS)) mileTollBack(); }, Math.round(TOLL_BANNER_AT * 1000));', bell);
  assert.ok(bell > 0 && back > bell && back - bell < 400, `${bell} ${back}`);
});
