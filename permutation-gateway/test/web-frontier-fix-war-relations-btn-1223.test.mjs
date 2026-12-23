// fix-war-relations-btn-1223 (D-fix-trav-label-shift-3): the Relations button ALONE on an upright phone. The War page has
// no Travelers button, so relhud.mjs places Relations itself — and that finder had neither the town plates as taken boxes
// (owner Q-503B2-1 (b), kept by the group's finder in travelhud.mjs) nor a place to go to when its usual slots were all
// refused. Two measured pictures, both 390x844 before joining:
//   - main 901975b17, EN: the goal card ended at y 249 and the nation picker's sheet began at y 259 — the slot under the
//     card (8,257) met the sheet and the button was never placed (in JA the sheet began at 293: placed at 8,257);
//   - main 74699b67c, EN and JA, the goal card opened: placed at 8,279 over the town plate at 45,290–75,334.
// Here: the two pure helpers, the page's own lines run as written on those two pictures, and what must not change
// (a place clear of the plates, a desktop, a phone held sideways). The browser half is in the PR's evidence
// (muted headless Chromium, EN + JA, 390x844 / 667x375 / 844x390 / 1280x800). Node only: no browser, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { relPhoneSlots, onPlate } from '../demo/src/relhud.mjs';
import { pickSlot, pickCompact, uprightPhone } from '../demo/src/travelhud.mjs';

const REL = readFileSync(new URL('../demo/src/relhud.mjs', import.meta.url), 'utf8');
const lineOf = (text, key) => { const l = text.split('\n').filter(x => x.includes(key)); assert.equal(l.length, 1, `one line with: ${key}`); return l[0]; };
const over = (at, w, h, x) => at.left < x.r && at.left + w > x.l && at.top < x.b && at.top + h > x.t;

// the button and the phone
const W = 390, H = 844, view = { w: W, h: H }, edge = 8, h = 32, wEn = 110, wJa = 76;
// the page's usual slots for the button alone, as relhud.mjs place() lists them when it has no place yet, no Travelers
// button and no tag (before joining): under the goal card, above the bottom band, then 8 places low on the left
const usual = (card, low) => [null, null, null, null, null, { left: edge, top: card.b + 8 }, { left: edge, top: low - h - 8 }, ...Array.from({ length: 8 }, (_, i) => ({ left: edge, top: H - 170 - h - i * 44 }))];
const topbar = { l: 0, t: 0, r: 390, b: 52 }, dial = { l: 190, t: 6, r: 278, b: 94 }, tabs = { l: 0, t: 785, r: 390, b: 844 };

// the page's second pass, run as written (relhud.mjs place())
const P_IF = lineOf(REL, 'const view = { w: innerWidth, h: innerHeight };'), P_END = "      btn.classList.toggle('placed', !!at);";
const P_BLOCK = REL.slice(REL.indexOf(P_IF), REL.indexOf(P_END, REL.indexOf(P_IF)));
assert.equal(P_BLOCK.trimEnd().split('\n').length, 7, 'the second pass: 7 lines, to the line that writes the place');
const second = new Function('uprightPhone', 'onPlate', 'pickSlot', 'relPhoneSlots', 'innerWidth', 'innerHeight', 'doc', 'seen', 'box', 'card', 'slots', 'taken', 'plate', 'hit', 'w', 'h', 'edge', 'at', 'lifted', `${P_BLOCK}\nreturn { at, lifted };`);
/** The page's whole answer: its first pick (the line of fix-chips-plate, unchanged), then the second pass. */
function place({ vw = W, vh = H, slots, taken, towns = [], card = null, plate = null, w = wEn, hit = () => true, lifted = false }) {
  let asked = 0;
  const doc = { querySelectorAll: sel => { asked++; assert.equal(sel, '#demo-castles .demo-castle'); return towns; } };
  const first = pickSlot(slots, w, h, { w: vw, h: vh }, plate ? [...taken, plate] : taken, hit);
  const r = second(uprightPhone, onPlate, pickSlot, relPhoneSlots, vw, vh, doc, e => !!e, x => x, card, slots, taken, plate, hit, w, h, edge, first, lifted);
  return { first, at: r.at, lifted: r.lifted, asked };
}

test('relPhoneSlots: the usual slots first and unchanged, then right of the goal card, then the strip above it', () => {
  const card = { l: 8, t: 166, r: 318, b: 249 }, slots = [null, { left: 8, top: 257 }];
  assert.deepEqual(relPhoneSlots(slots, card, edge, h), [null, { left: 8, top: 257 }, { left: 326, top: 166 }, { left: 8, top: 126 }]);
  assert.deepEqual(relPhoneSlots(slots, null, edge, h), slots, 'no goal card: no more places');
  assert.notEqual(relPhoneSlots(slots, null, edge, h), slots, 'a new list: the page\'s own is not changed');
  assert.equal(slots.length, 2);
  // the same two places as the compact Travelers chip's (travelhud.mjs pickCompact), for this button's height
  const c = pickCompact({ w: wEn, h }, null, () => [], card, edge, view, [], b => b.t === 126);
  assert.deepEqual(c.at, relPhoneSlots([], card, edge, h)[1]);
  assert.deepEqual(pickCompact({ w: 40, h }, null, () => [], card, edge, view, []).at, relPhoneSlots([], card, edge, h)[0]);
});

test('onPlate: a place on a plate or within pickSlot\'s 4 px of it; no place and no plates are not', () => {
  const plate = { l: 45, t: 290, r: 75, b: 334 };
  assert.equal(onPlate({ left: 8, top: 279 }, wEn, h, [plate]), true, 'over it');
  assert.equal(onPlate({ left: 8, top: 255 }, wEn, h, [plate]), true, '3 px above it');
  assert.equal(onPlate({ left: 8, top: 254 }, wEn, h, [plate]), false, '4 px above it: clear, as pickSlot counts');
  assert.equal(onPlate({ left: 79, top: 279 }, wEn, h, [plate]), false, '4 px right of it');
  assert.equal(onPlate({ left: 8, top: 126 }, wEn, h, [plate]), false);
  assert.equal(onPlate(null, wEn, h, [plate]), false);
  assert.equal(onPlate({ left: 8, top: 279 }, wEn, h), false);
  // the same rule as pickSlot's: a place it calls on a plate is refused by pickSlot with that plate taken, and the reverse
  for (const at of [{ left: 8, top: 279 }, { left: 8, top: 255 }, { left: 8, top: 254 }, { left: 79, top: 279 }, { left: 8, top: 126 }]) assert.equal(onPlate(at, wEn, h, [plate]), pickSlot([at], wEn, h, view, [plate]) === null, JSON.stringify(at));
});

test('main 901975b17, 390x844 EN before joining: the sheet 10 px under the goal card left no place — now the strip above the card', () => {
  const card = { l: 8, t: 166, r: 318, b: 249 };
  const en = [topbar, dial, { l: 0, t: 259, r: 390, b: 786 }, { l: 0, t: 260, r: 390, b: 304 }, card, tabs];
  const r = place({ slots: usual(card, H), taken: en, card });
  assert.equal(r.first, null, 'the defect: under the card meets the sheet, every low place is under it');
  assert.deepEqual(r.at, { left: 8, top: 126 });
  for (const x of en) assert.equal(over(r.at, wEn, h, x), false);
  // JA there: the sheet began at 293, the button stood under the card — and still does
  const ja = [topbar, dial, { l: 0, t: 293, r: 390, b: 786 }, { l: 0, t: 294, r: 390, b: 338 }, card, tabs];
  const j = place({ slots: usual(card, H), taken: ja, card, w: wJa });
  assert.deepEqual(j.first, { left: 8, top: 257 });
  assert.deepEqual(j.at, j.first, 'JA: unchanged');
});

test('main 74699b67c, 390x844 with the goal card opened: off the town plate, onto the strip above the card', () => {
  const card = { l: 8, t: 166, r: 318, b: 271 }, sheet = { l: 0, t: 339, r: 390, b: 786 };
  const taken = [topbar, dial, sheet, { l: 0, t: 340, r: 390, b: 384 }, card, tabs];
  const towns = [{ l: 160, t: 376, r: 186, b: 406 }, { l: 326, t: 238, r: 356, b: 282 }, { l: 45, t: 290, r: 75, b: 334 }];
  // (the bottom band's top — the sheet's — as the page's `band` measures it)
  const r = place({ slots: usual(card, sheet.t), taken, towns, card });
  assert.deepEqual(r.first, { left: 8, top: 279 }, 'main: under the card');
  assert.ok(over(r.first, wEn, h, towns[2]), 'main: on the town plate');
  assert.deepEqual(r.at, { left: 8, top: 126 });
  for (const x of [...taken, ...towns]) assert.equal(over(r.at, wEn, h, x), false);
  assert.equal(r.lifted, true, 'a place of the second pass');
  // while the plate is there it stays (where it stands now is asked first in the second pass: no hop between passes) …
  const stay = place({ slots: [r.at, ...usual(card, sheet.t).slice(1)], taken, towns, card, lifted: true });
  assert.deepEqual([stay.at, stay.lifted], [r.at, true]);
  // … and goes back under the card once the plate has gone: a lifted place is not kept for its own sake
  const back = place({ slots: [r.at, ...usual(card, sheet.t).slice(1)], taken, towns: [], card, lifted: true });
  assert.deepEqual([back.at, back.lifted], [{ left: 8, top: 279 }, false]);
  // then that place is its own again (fix-relations2: where it stands now first)
  const kept = place({ slots: [back.at, ...usual(card, sheet.t).slice(1)], taken, towns: [], card, lifted: false });
  assert.deepEqual([kept.at, kept.lifted], [back.at, false]);
  // the selected village's plate (Q-LP84B-1 (a)) is still taken in the second pass
  const sel = { l: 0, t: 120, r: 200, b: 160 };
  assert.equal(place({ slots: usual(card, sheet.t), taken, towns, card, plate: sel }).at, null, 'no free place at all: hidden, as before');
  // with nothing free the button stays hidden (the hit test refuses every place: no map under it)
  assert.equal(place({ slots: usual(card, sheet.t), taken, towns, card, hit: () => false }).at, null);
});

test('after joining: a plate passing under the button while the camera lands does not leave it mid-map', () => {
  // 390x844 EN after joining, settled: the folded card, the village sheet at y 639; the usual place is above the sheet
  const card = { l: 8, t: 166, r: 286, b: 208 }, sheet = { l: 0, t: 639, r: 390, b: 786 };
  const taken = [topbar, dial, { l: 8, t: 60, r: 330, b: 104 }, { l: 8, t: 110, r: 52, b: 154 }, sheet, card, tabs];
  // the goal card's slot is refused by the map's own pieces there (the hit test), as measured: 8,599 above the sheet
  const hit = b => b.t > 300;
  const rest = usual(card, sheet.t).slice(1);
  const calm = place({ slots: [null, ...rest], taken, card, hit });
  assert.deepEqual([calm.at, calm.lifted], [{ left: 8, top: 599 }, false], 'no plate: above the sheet');
  // a town plate over the low left while the camera moves: the button steps up, off it
  const passing = [{ l: 20, t: 420, r: 50, b: 640 }];
  const up = place({ slots: [calm.at, ...rest], taken, towns: passing, card, hit });
  assert.deepEqual([up.at, up.lifted], [{ left: 8, top: 378 }, true], 'mid-map, for now');
  // the plate has gone: back above the sheet at the next pass (before: it stood at 8,378 for the rest of the game)
  const down = place({ slots: [up.at, ...rest], taken, towns: [], card, hit, lifted: true });
  assert.deepEqual([down.at, down.lifted], [{ left: 8, top: 599 }, false]);
  // not lifted, the same picture keeps where it stands (a place the first pick gave is the button's own)
  const own = place({ slots: [up.at, ...rest], taken, towns: [], card, hit, lifted: false });
  assert.deepEqual(own.at, up.at);
  // the first-village sheet stands tall (y 405) while the camera lands: off the plate the button goes above THAT sheet,
  // 8,365 — a usual slot there, and mid-map once the sheet is down at 639. It stays lifted while the usual answer is
  // where it stands, and follows the usual slots when the sheet has gone (measured before this rule: 8,365 for good)
  const tall = { l: 0, t: 405, r: 390, b: 786 }, takenTall = taken.map(x => (x === sheet ? tall : x)), restTall = usual(card, tall.t).slice(1);
  const landing = place({ slots: [null, ...restTall], taken: takenTall, towns: [{ l: 20, t: 200, r: 50, b: 250 }], card });
  assert.deepEqual([landing.first, landing.at, landing.lifted], [{ left: 8, top: 216 }, { left: 8, top: 365 }, true]);
  const held = place({ slots: [landing.at, ...restTall], taken: takenTall, towns: [{ l: 20, t: 200, r: 50, b: 250 }], card, lifted: true });
  assert.deepEqual([held.at, held.lifted], [{ left: 8, top: 365 }, true], 'the usual answer is where it stands: still lifted');
  const settled = place({ slots: [held.at, ...rest], taken, towns: [], card, hit, lifted: true });
  assert.deepEqual([settled.at, settled.lifted], [{ left: 8, top: 599 }, false], 'the sheet is down: above it, not mid-map');
});

test('a place clear of the town plates is kept as it is — the second pass does not run a search', () => {
  // main 74699b67c, 390x844 EN before joining, the card folded: 8,216, the plates elsewhere
  const card = { l: 8, t: 166, r: 286, b: 208 }, sheet = { l: 0, t: 339, r: 390, b: 786 };
  const taken = [topbar, dial, sheet, card, tabs], towns = [{ l: 160, t: 376, r: 186, b: 406 }, { l: 326, t: 238, r: 356, b: 282 }, { l: 45, t: 290, r: 75, b: 334 }];
  let hits = 0;
  const r = place({ slots: usual(card, sheet.t), taken, towns, card, hit: () => (hits++, true) });
  assert.deepEqual(r.first, { left: 8, top: 216 });
  assert.equal(r.at, r.first, 'the very same answer');
  assert.equal(hits, 1, 'one hit test: the first pick\'s');
  assert.equal(r.asked, 1);
});

test('a desktop and a phone held sideways: no second pass — the town plates stay map there, no new places', () => {
  const card = { l: 12, t: 166, r: 322, b: 271 }, plateUnder = [{ l: 0, t: 0, r: 9999, b: 9999 }];
  for (const [vw, vh] of [[1280, 800], [1440, 900], [768, 1024], [844, 390], [667, 375]]) {
    assert.equal(uprightPhone({ w: vw, h: vh }), false);
    const slots = [{ left: 12, top: 100 }];
    const r = place({ vw, vh, slots, taken: [], towns: plateUnder, card });
    assert.deepEqual(r.at, { left: 12, top: 100 }, `${vw}x${vh}: stands where it stood`);
    assert.equal(r.asked, 0, `${vw}x${vh}: the plates are not even read`);
    assert.equal(place({ vw, vh, slots: [], taken: [], card }).at, null, `${vw}x${vh}: no place stays no place`);
  }
});

test('the page: the second pass follows the first pick, before the place is written; the group\'s path and the foot inset are as they were', () => {
  const first = REL.indexOf('at = pickSlot(desk ?? slots, w, h, { w: innerWidth, h: innerHeight }, plate ? [...taken, plate] : taken, hit);');
  const pass = REL.indexOf(P_IF), write = REL.indexOf("btn.classList.toggle('placed', !!at);"), foot = REL.indexOf('setFootTops(btn, null, [pickSlot(slots.slice(1)');
  assert.ok(first > 0 && pass > first && write > pass && foot > write);
  // (with a Travelers button, travelhud.mjs places the pair: this finder — and the second pass — is in the else branch)
  const grouped = REL.indexOf('if (btn.dataset.group && tb) at = ');
  assert.ok(grouped > 0 && grouped < first);
  // the foot inset still reads the plate-free place of the usual slots (fix-687-n4): not the two more places, not the towns
  assert.match(REL, /setFootTops\(btn, null, \[pickSlot\(slots\.slice\(1\), w, h, \{ w: innerWidth, h: innerHeight \}, footTaken, footHit\) \?\? 'none'\]\);/);
  assert.equal(REL.split('relPhoneSlots(').length - 1, 1, 'called once: only there');
  assert.match(REL, /let placedAt = 0, lifted = false;/);
});
