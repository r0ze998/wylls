// fix-chips-plate — two owner decisions on the demo's Travelers / Relations buttons (travelhud.mjs, relhud.mjs):
//   Q-LP84B-1 (a), r0ze 2026-12-10 10:39: on an UPRIGHT phone the selected village's name plate (drawn on the map's canvas,
//     map.selectedPlate(), which travelhud.mjs adds to the map — the map's own files are unchanged) is a taken box for the button group, as the town plates are (Q-503B2-1 (b));
//     also for Relations when it stands alone. Desktop and a phone held sideways: the plate is map, as before.
//   Q-LP85-1 (a), r0ze 2026-12-10 10:58: on a DESKTOP the two buttons have a fixed home in the top row beside the demo's
//     tag; they never move into the middle of the map (loop-play85 LP85-6: 1440 EN at x 345, y 699 for the whole game).
// The page's own new lines are run as written against stub pages (dropping one fails a test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickGroup, groupShapes, pickSlot, uprightPhone, desktopHome, villagePlateCall, watchSelectedPlate } from '../demo/src/travelhud.mjs';
import { paintPlates } from '../../permutation-server/web/frontier/map/plates.mjs';
import { createLabelPass } from '../../permutation-server/web/frontier/map/labelpass.mjs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const TRAV = src('../demo/src/travelhud.mjs'), REL = src('../demo/src/relhud.mjs'), PLATES = src('../../permutation-server/web/frontier/map/plates.mjs');
const lineOf = (text, start) => { const i = text.indexOf(start); assert.ok(i > 0, `has: ${start}`); return text.slice(i, text.indexOf('\n', i)).trim(); };
const over = (at, w, h, p) => at.left < p.r && at.left + w > p.l && at.top < p.b && at.top + h > p.t;

// ---------------------------------------------------------------- the selected village's plate (watchSelectedPlate)
// The map's REAL plate painter on a stub canvas context, through a real label pass: the watcher must find the plate of the
// selected village among what the frame places (map/plates.mjs is not changed: if its plate call changes, this fails).
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? s => ({ width: String(s).length * 7, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })
  : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : typeof k === 'string' ? () => {} : undefined), set: (t, k, v) => { t[k] = v; return true; } });
const own = { p: 1, pq: 1, idx: 5, x: 100, y: 200, state: 1, owner: 0, site: 6, hero: true, tier: 1 };
const other = { p: 0, pq: 1, idx: 56, x: 400, y: 260, state: 1, owner: 4, site: 7, tier: 2 };
const fakeProto = () => ({ labelPass(z, screen = true) { return createLabelPass({ zoom: z, screen: screen ? (x, y) => ({ x: x * z, y: y * z }) : null }); } });
function frame(P, map, tiles = [own, other], screen = true) {
  map.art = { liveNow: { tiles } };
  const pass = P.labelPass.call(map, 2, screen);
  paintPlates(ctx2d(), { tiles, zoom: 2, pass });
  return pass;
}

test('villagePlateCall: the village plate\'s place call only (own and other villages), not the Seat, the build ring or pills', () => {
  const u = { x: 10, y: 20 };
  assert.equal(villagePlateCall(10, 20, { keep: false, reach: 150 }, u), true, 'own village');
  assert.equal(villagePlateCall(10, 20, { keep: false, reach: undefined }, u), true, 'another village');
  assert.equal(villagePlateCall(10, 20, { keep: false }, u), false, 'the Seat (no reach)');
  assert.equal(villagePlateCall(10, 20, { free: true }, u), false, 'the build ring');
  assert.equal(villagePlateCall(10, 20, { keep: false, reach: 60 }, u), false, 'a pill / the wait tag');
  assert.equal(villagePlateCall(10, 20, { keep: true, reach: 150 }, u), false);
  assert.equal(villagePlateCall(11, 20, { keep: false, reach: 150 }, u), false, 'another anchor');
  assert.equal(villagePlateCall(10, 20, { keep: false, reach: 150 }, null), false, 'no village selected');
  assert.equal(villagePlateCall(10, 20, undefined, u), false);
});

test('watchSelectedPlate: map.selectedPlate() is the selected village\'s plate as the real painter placed it (client px)', () => {
  const fs = { selected: { kind: 'tile', p: 1, q: 1, idx: 5 } }, P = fakeProto();
  watchSelectedPlate(P, fs);
  assert.equal(typeof P.selectedPlate, 'function');
  const map = Object.create(P);
  map.canvas = { getBoundingClientRect: () => ({ left: 10, top: 20 }) };
  assert.equal(map.selectedPlate(), null, 'no frame yet');
  const pass = frame(P, map);
  assert.equal(pass.placed.length, 2, 'both plates placed');
  const b = pass.placed[0];
  assert.deepEqual(map.selectedPlate(), { l: b.x + 10, t: b.y + 20, r: b.x + b.w + 10, b: b.y + b.h + 20 }, 'the own village (selected)');
  assert.ok(b.y + b.h <= 200 * 2 && b.x < 100 * 2 && b.x + b.w > 100 * 2, 'over the tile (screen x 200, y 400)');
  // another village selected: its plate
  fs.selected = { kind: 'tile', p: 0, q: 1, idx: 56 };
  const p2 = frame(P, map);
  assert.equal(map.selectedPlate().l, p2.placed[1].x + 10);
  // not a village / a province / nothing / its plate not placed: null
  for (const sel of [{ kind: 'tile', p: 1, q: 1, idx: 9 }, { kind: 'province', p: 1, q: 1 }, null]) { fs.selected = sel; frame(P, map); assert.equal(map.selectedPlate(), null, JSON.stringify(sel)); }
  fs.selected = { kind: 'tile', p: 1, q: 1, idx: 5 };
  frame(P, map, [other]);
  assert.equal(map.selectedPlate(), null, 'the village is not in the drawn model');
  // a pass that is not the screen's (the flat world pass) leaves the last frame's answer alone
  frame(P, map);
  const before = map.selectedPlate();
  frame(P, map, [own, other], false);
  assert.deepEqual(map.selectedPlate(), before);
  // once: a second call does not wrap again
  const lp = P.labelPass;
  watchSelectedPlate(P, fs);
  assert.equal(P.labelPass, lp);
});

test('the page installs the watcher on the map\'s own prototype, beside its draw hook (demo bundle only; the map is unchanged)', () => {
  assert.match(TRAV, /P\.draw = function \(\.\.\.a\) \{ map = this; return draw\.apply\(this, a\); \};\n\s+watchSelectedPlate\(P\);/);
  assert.match(TRAV, /import \{ FS \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/fstate\.mjs';/);
  assert.doesNotMatch(src('../../permutation-server/web/frontier/map/fmap.mjs'), /selectedPlate/);
  assert.doesNotMatch(PLATES, /selectedPlate|fix-chips-plate/);
  // the map calls labelPass(z, screen) once a frame, with the screen flag the watcher reads
  assert.match(src('../../permutation-server/web/frontier/map/fmap.mjs'), /const pass = F\.pass = this\.labelPass\(z, !!w\);/);
});

// ---------------------------------------------------------------- Q-LP84B-1 (a): travelhud.mjs
const SELP = lineOf(TRAV, 'const selPlate = upright ?'), PUSH = lineOf(TRAV, 'if (selPlate) fullTaken.push(selPlate);');
const PLATES_LINE = lineOf(TRAV, 'const plates = upright ?'), FULL = lineOf(TRAV, 'const fullTaken = ');
const fullTakenFor = new Function('upright', 'doc', 'seen', 'box', 'taken', 'map', `${PLATES_LINE}\n${FULL}\n${SELP}\n${PUSH}\nreturn fullTaken;`);
const noPlates = { querySelectorAll: () => [] };
const mapWith = b => ({ selectedPlate: () => b });

// the upright fixture of fix-503-btn3 (390x844 after joining): card, village sheet, dial, search row, map button
const up = { w: 390, h: 844 }, w = 145, h = 31, rel = { w: 120, h: 31 }, edge = 8;
const card = { l: 8, t: 166, r: 318, b: 267 }, sheet = { l: 0, t: 364, r: 390, b: 844 };
const base = [card, sheet, { l: 191, t: 3, r: 283, b: 96 }, { l: 8, t: 60, r: 330, b: 104 }, { l: 338, t: 60, r: 382, b: 104 }];
const tag = { l: 58, t: 66, r: 205, b: 97 };
const usual = sh => [{ left: edge, top: sheet.t - sh.h - 8 }, { left: edge, top: card.b + 8 }, { left: tag.r + 8, top: (tag.t + tag.b - sh.h) / 2 }];

test('upright phone: the page hands the selected village\'s plate to the placer, after the town plates', () => {
  const plate = { l: 60, t: 320, r: 200, b: 352 };
  const t = fullTakenFor(true, noPlates, () => true, x => x, base, mapWith(plate));
  assert.deepEqual(t, [...base, plate]);
  assert.equal(base.length, 5, 'the HUD list itself is not changed (it measures the bottom-left `low`)');
  assert.deepEqual(fullTakenFor(true, noPlates, () => true, x => x, base, mapWith(null)), base, 'no plate drawn: as before');
  assert.deepEqual(fullTakenFor(true, noPlates, () => true, x => x, base, null), base, 'no map yet');
  // desktop and sideways: the HUD boxes alone (the plate is map there), and selectedPlate is not even asked
  let asked = 0;
  const m = { selectedPlate: () => (asked++, plate) };
  assert.equal(fullTakenFor(false, noPlates, () => true, x => x, base, m), base);
  assert.equal(asked, 0);
  // every search reads that list (the group, the button alone, the chip): unchanged pins of fix-503-btn3 stay true
  assert.ok(TRAV.indexOf(PUSH) > TRAV.indexOf(FULL) && TRAV.indexOf(PUSH) < TRAV.indexOf('const rel = relBtn(), grouped'));
});

test('upright phone (LP84-7): the group steps off the selected village\'s plate to its next free place', () => {
  // "Relations · 2 fighting you" over the village's name: the plate stands just above the sheet, where the group goes first
  const plate = { l: 110, t: 322, r: 250, b: 352 };
  const before = pickGroup(groupShapes(w, h, rel.w, rel.h), usual, up, base);
  assert.deepEqual(before.parts[0], { left: 8, top: 325 }, 'main: above the sheet');
  assert.ok(over(before.parts[1], rel.w, rel.h, plate), 'main: Relations stands on the plate');
  const g = pickGroup(groupShapes(w, h, rel.w, rel.h), usual, up, fullTakenFor(true, noPlates, () => true, x => x, base, mapWith(plate)));
  assert.ok(g, 'the group finds a place');
  assert.deepEqual(g.parts[0], { left: 8, top: 275 }, 'its next place: under the goal card');
  g.parts.forEach((p, i) => assert.equal(over(p, i ? rel.w : w, i ? rel.h : h, plate), false, `part ${i} off the plate`));
});

test('desktop and a phone held sideways: the selected plate stays map for the buttons (unchanged)', () => {
  for (const view of [{ w: 1440, h: 900 }, { w: 1280, h: 800 }, { w: 667, h: 375 }, { w: 844, h: 390 }]) {
    assert.equal(uprightPhone(view), false);
    const t = fullTakenFor(uprightPhone(view), noPlates, () => true, x => x, base, mapWith({ l: 0, t: 0, r: 9999, b: 9999 }));
    assert.equal(t, base, `${view.w}x${view.h}`);
  }
});

// ---------------------------------------------------------------- Q-LP84B-1 (a): relhud.mjs alone
const R_HOME = lineOf(REL, 'const home = desktopHome('), R_PLATE = lineOf(REL, 'const plate = uprightPhone('), R_PICK = lineOf(REL, 'at = pickSlot(home ?? slots');
const relRun = new Function('desktopHome', 'SIDEWAYS', 'innerWidth', 'innerHeight', 'seen', 'box', 'tag', 'map', 'pickSlot', 'uprightPhone', 'slots', 'taken', 'hit', 'w', 'h',
  `${R_HOME}\n${R_PLATE}\n${R_PICK}\nreturn at;`);
const relAt = (...a) => relRun(desktopHome, '(sideways)', ...a);   // (node has no matchMedia: never sideways here)
const ident = x => x, yes = () => true, seenE = e => !!e;

test('Relations alone, upright phone: keeps off the selected village\'s plate; sideways it may stand on it', () => {
  const rw = 120, rh = 31, slots = [{ left: 8, top: 325 }, { left: 8, top: 275 }];
  const plate = { l: 40, t: 320, r: 180, b: 352 };
  assert.deepEqual(relAt(390, 844, seenE, ident, tag, mapWith(null), pickSlot, uprightPhone, slots, base, yes, rw, rh), { left: 8, top: 325 });
  const at = relAt(390, 844, seenE, ident, tag, mapWith(plate), pickSlot, uprightPhone, slots, base, yes, rw, rh);
  assert.deepEqual(at, { left: 8, top: 275 });
  assert.equal(over(at, rw, rh, plate), false);
  // a phone held sideways (667x375): the plate is map, as for the group
  const side = [{ left: 8, top: 200 }], sp = { l: 0, t: 190, r: 200, b: 240 };
  assert.deepEqual(relAt(667, 375, seenE, ident, tag, mapWith(sp), pickSlot, uprightPhone, side, [], yes, rw, rh), { left: 8, top: 200 });
});

// ---------------------------------------------------------------- Q-LP85-1 (a): a desktop's fixed home in the top row
// loop-play85 LP85-6 (1440 EN, `r0ze-06`): the tag "Playable demo clock x50 · Start over" ends at x 337; the unfolded goal
// card and the "While you wait" rail fill the left column; "Relations · 1 fighting you" is wide, so the row reaches the dial.
const D = { w: 1440, h: 900 }, dTag = { l: 54, t: 66, r: 337, b: 98 };
const dTaken = [dTag, { l: 0, t: 0, r: 600, b: 56 }, { l: 12, t: 112, r: 322, b: 375 }, { l: 12, t: 386, r: 300, b: 752 }, { l: 12, t: 766, r: 300, b: 888 }, { l: 600, t: 3, r: 780, b: 100 }, { l: 860, t: 10, r: 1430, b: 50 }];
const dw = 88, dh = 31, drw = 200, drh = 32;
const bsAt = sh => ({ left: dTag.r + 8, top: (dTag.t + dTag.b - (sh.kind === 'col' ? sh.parts[0].h : sh.h)) / 2 });   // the page's home `bs`
const HOME = ['const home = desktopHome(view, sidewaysNow()) && !!beside;', 'const homeLeft = home ?', 'const homeAt = sh =>'].map(k => lineOf(TRAV, k));
// the page's home lines, run as written: `tag` and its search row (`row`, or none)
const homeFor = (tag, row, besideSeen = true, view = { w: 1440, h: 900 }, sideways = false) => new Function('desktopHome', 'sidewaysNow', 'view', 'beside', 'tag', 'seen', 'box', `${HOME.join('\n')}\nreturn { home, homeAt };`)(desktopHome, () => sideways, view, besideSeen ? {} : null, { ...tag, closest: () => row }, e => !!e, x => x);

test('desktop: the page asks only the top-row home beside the tag (group and alone), never mid-map slots', () => {
  assert.match(TRAV, /return home \? \[homeAt\(sh\)\] : \[now, \.\.\.\(innerWidth < 760 \? \[ab, under, bs\] : \[bs, under, ab, \.\.\.nx\]\)\];/);
  assert.match(TRAV, /\} else at = pickSlot\(innerWidth < 760 \? \[above, under, beside\] : home \? \[homeAt\(\{ h \}\)\] : \[beside, under, above, \.\.\.next\], w, h, \{ w: innerWidth, h: innerHeight \}, fullTaken, hit\);/);
  // no tag (beside null): no home, main's slots
  assert.equal(homeFor(dTag, null, false).home, false);
  // a phone held sideways with the wide layout (844x390, SIDEWAYS matches) is a phone: no home, the slot finder as before;
  // a narrow window (< 760) neither; a tablet / desktop window yes
  assert.equal(homeFor(dTag, null, true, { w: 844, h: 390 }, true).home, false);
  assert.equal(homeFor(dTag, null, true, { w: 700, h: 900 }, false).home, false);
  assert.equal(desktopHome({ w: 1280, h: 800 }, false), true);
  assert.equal(desktopHome({ w: 768, h: 1024 }, false), true);
  assert.equal(desktopHome({ w: 932, h: 430 }, true), false);
  assert.match(TRAV, /import \{ SIDEWAYS \} from '\.\/phonelayout\.mjs';/);
  assert.match(REL, /desktopHome\(\{ w: innerWidth, h: innerHeight \}, !!globalThis\.matchMedia\?\.\(SIDEWAYS\)\?\.matches\) && seen\(tag\)/);
  // `home` is set after `beside` is known and before the searches
  assert.ok(TRAV.indexOf('const home = desktopHome(') > TRAV.indexOf('const beside = seen(tag)') && TRAV.indexOf('const homeAt = sh =>') < TRAV.indexOf('const rel = relBtn(), grouped'));
});

test('desktop JA: the home is right of the tag\'s search row when the tag is shorter than its row (1440 JA: tag 287, row 316)', () => {
  const jaTag = { l: 54, t: 66, r: 287, b: 98 }, row = { l: 12, t: 64, r: 316, b: 100 };
  const { home, homeAt } = homeFor(jaTag, row);
  assert.equal(home, true);
  assert.equal(homeAt({ kind: 'row', h: 32 }).left, 324, 'right of the row (beside the tag itself it lay on the row: always taken)');
  assert.equal(homeFor(dTag, row).homeAt({ kind: 'row', h: 32 }).left, 345, 'EN: the tag ends later — right of the tag');
  assert.equal(homeFor(jaTag, null).homeAt({ kind: 'row', h: 32 }).left, 295, 'no row: right of the tag');
  // main's `beside` slot for the JA tag meets the row: pickSlot refuses it, the home does not
  const taken = [row, jaTag, { l: 0, t: 0, r: 1440, b: 52 }];
  assert.equal(pickSlot([{ left: jaTag.r + 8, top: 67 }], 54, 31, D, taken), null);
  assert.deepEqual(pickSlot([homeAt({ kind: 'row', h: 31 })], 54, 31, D, taken), { left: 324, top: 67 });
  // relhud's alone home: the same rule
  assert.match(REL, /left: Math\.max\(box\(tag\)\.r, \.\.\.\[tag\.closest\?\.\('\.search-row'\)\]\.filter\(seen\)\.map\(e => box\(e\)\.r\)\) \+ 8/);
});

test('desktop (LP85-6): with no room for the row, Relations goes under Travelers at the home — not to x 345, y 699', () => {
  // the page's own home lines, run as written, equal the fixture's
  for (const sh of groupShapes(dw, dh, drw, drh)) assert.deepEqual(homeFor(dTag, { l: 12, t: 64, r: 316, b: 100 }).homeAt(sh), bsAt(sh), sh.kind);
  const nx = sh => Array.from({ length: 8 }, (_, i) => ({ left: 330, top: D.h - 170 - sh.h - i * 44 }));
  const shapes = groupShapes(dw, dh, drw, drh);
  // main's order: beside, under the card, above the plate, then up the column's side: the mid-map slot
  const main = pickGroup(shapes, sh => [bsAt(sh), { left: 12, top: 383 }, { left: 12, top: 766 - sh.h - 8 }, ...nx(sh)], D, dTaken);
  assert.ok(main && main.top > 600, `main lands mid-map (${JSON.stringify(main)})`);
  const g = pickGroup(shapes, sh => [bsAt(sh)], D, dTaken);
  assert.ok(g, 'the home holds the group');
  assert.equal(g.kind, 'col');
  assert.deepEqual(g.parts[0], { left: 345, top: 67 });
  assert.ok(g.parts[1].top < 120, 'Relations right under it, at the top');
  // a short Relations label: the row fits beside the tag, as at join
  const r = pickGroup(groupShapes(dw, dh, 110, drh), sh => [bsAt(sh)], D, dTaken);
  assert.equal(r.kind, 'row');
  assert.deepEqual(r.parts[0], { left: 345, top: 67 });
  // nothing fits at home (a banner over the top row): hidden, never moved into the map
  assert.equal(pickGroup(shapes, sh => [bsAt(sh)], D, [...dTaken, { l: 330, t: 40, r: 700, b: 200 }]), null);
});

test('Relations alone on a desktop: its home is beside the tag too; with no tag the old slots stay', () => {
  const rw = 200, rh = 32, slots = [{ left: 330, top: 699 }];
  const at = relAt(1440, 900, seenE, ident, dTag, mapWith({ l: 0, t: 0, r: 9999, b: 9999 }), pickSlot, uprightPhone, slots, [], yes, rw, rh);
  assert.deepEqual(at, { left: 345, top: 66 }, 'beside the tag; the plate is map on a desktop');
  assert.equal(relAt(1440, 900, seenE, ident, dTag, mapWith(null), pickSlot, uprightPhone, slots, [{ l: 340, t: 50, r: 600, b: 110 }], yes, rw, rh), null, 'home taken: hidden');
  assert.deepEqual(relAt(1440, 900, () => false, ident, null, mapWith(null), pickSlot, uprightPhone, slots, [], yes, rw, rh), { left: 330, top: 699 }, 'no tag: as before');
});
