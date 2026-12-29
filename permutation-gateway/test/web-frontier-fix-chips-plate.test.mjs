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
import { pickGroup, groupShapes, pickSlot, uprightPhone, desktopHome, villagePlateCall, watchSelectedPlate, relDeskSlots, NOTES_R, goneNotes, hudBox, hudSeen, mapUnder, cornerStackTop } from '../demo/src/travelhud.mjs';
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
const R_HOME = lineOf(REL, 'const home = desktopHome('), R_PLATE = lineOf(REL, 'const plate = uprightPhone('), R_WAIT = lineOf(REL, 'const wait = !!trav'), R_DESK = lineOf(REL, 'const desk = desktopHome('), R_PICK = lineOf(REL, 'at = pickSlot(desk ?? slots');
const relRun = new Function('desktopHome', 'relDeskSlots', 'SIDEWAYS', 'innerWidth', 'innerHeight', 'seen', 'box', 'tag', 'map', 'pickSlot', 'uprightPhone', 'slots', 'taken', 'hit', 'w', 'h', 'trav', 'tb', 'edge',
  `${R_HOME}\n${R_PLATE}\n${R_WAIT}\n${R_DESK}\n${R_PICK}\nreturn at;`);
// (node has no matchMedia: never sideways here.) `trav` = the Travelers button (null: none), `tb` = its box when it stands
const relAt = (...a) => relRun(desktopHome, relDeskSlots, '(sideways)', ...a, ...(a.length < 15 ? [null, null] : []), 12);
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
const homeFor = (tag, row, besideSeen = true, view = { w: 1440, h: 900 }, sideways = false, card = null) => new Function('desktopHome', 'sidewaysNow', 'view', 'beside', 'tag', 'seen', 'box', 'card', `${HOME.join('\n')}\nreturn { home, homeAt };`)(desktopHome, () => sideways, view, besideSeen ? {} : null, { ...tag, closest: () => row }, e => !!e, x => x, card);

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
  // nothing fits at home (a banner over the top row): the home alone says no — the page then asks the bottom-left corner
  // (owner Q-VPR687-1 (a), below), never a mid-map slot
  assert.equal(pickGroup(shapes, sh => [bsAt(sh)], D, [...dTaken, { l: 330, t: 40, r: 700, b: 200 }]), null);
});

// fix-687-f2 (verify-pr687b F-2). Measured in Chromium, Japanese, nation 1, both labels at their longest (「旅人・1人が来訪中」
// 145x31, 「関係・2か国と交戦中」 183x32): the tag's search row ends at x 316, the goal card at x 322, so the home's left edge
// (row + 8 = 324) was 2 px from the card where every button keeps 4 (`pickSlot`), and the column — Relations at y 106,
// beside the card (top 112) — was refused always. At 1280x800 the row reaches the dial (324 + 336 = 660 > 592), so the pair
// left the top row for 330,599 mid-map and stayed there.
const JA_LONG = { tag: { l: 54, t: 66, r: 286.828125, b: 98 }, row: { l: 12, t: 64, r: 316, b: 100 }, tw: 145, th: 31, rw: 183, rh: 32 };
const JA_VIEWS = [
  { name: '1280x800', view: { w: 1280, h: 800 }, card: { l: 12, t: 112, r: 322, b: 241 }, dial: { l: 592, t: 3, r: 688, b: 99 },
    rest: [{ l: 12, t: 249.359375, r: 300, b: 496.515625 }, { l: 884, t: 64, r: 1268, b: 554.875 }, { l: 111.0625, t: 671.90625, r: 772.9375, b: 788 }, { l: 329, t: 637, r: 555, b: 674 }] },
  // (1440x900: the row fits beside the resting dial, 672; the dial's pulse at a turn change reaches x 659 and refuses it)
  { name: '1440x900', view: { w: 1440, h: 900 }, card: { l: 12, t: 112, r: 322, b: 381 }, dial: { l: 659, t: -3, r: 768, b: 105 },
    rest: [{ l: 316, t: 772, r: 978, b: 888 }] },
];
test('fix-687-f2 desktop JA, labels at their longest (1280x800, 1440x900): the home column — Relations under Travelers — is accepted', () => {
  const { tag, row, tw, th, rw, rh } = JA_LONG;
  for (const v of JA_VIEWS) {
    const taken = [{ l: 0, t: 0, r: v.view.w, b: 52 }, v.dial, row, { l: 12, t: 64, r: 48, b: 100 }, tag, v.card, ...v.rest];
    const { home, homeAt } = homeFor(tag, row, true, v.view, false, v.card);
    assert.equal(home, true, v.name);
    const g = pickGroup(groupShapes(tw, th, rw, rh), sh => [homeAt(sh)], v.view, taken);
    assert.ok(g, `${v.name}: the home holds the pair (it was refused: 324 is 2 px from the goal card's 322)`);
    assert.equal(g.kind, 'col', v.name);
    assert.deepEqual(g.parts, [{ left: 326, top: 67 }, { left: 326, top: 106 }], `${v.name}: Travelers keeps the tag's line, Relations right under it`);
    // the goal card keeps its 4 px (the rule of every taken box is unchanged), the dial is not met, nothing mid-map
    assert.ok(g.parts[1].left >= v.card.r + 4 && g.left + rw <= v.dial.l - 4 && g.top + th + 8 + rh < 150);
    // the row's own edge is not moved: 324, as before (and with the short labels of the join the row is the shape, as before)
    assert.equal(homeAt({ kind: 'row', h: 32 }).left, 324, v.name);
    assert.deepEqual(pickGroup(groupShapes(54, th, 54, rh), sh => [homeAt(sh)], v.view, taken)?.parts[0], { left: 324, top: 67 }, `${v.name}: short labels — the row`);
  }
  // English (tag to x 337: the home is at 345, clear of the card already): row and column where they were
  const en = homeFor(dTag, JA_LONG.row, true, D, false, { l: 12, t: 112, r: 322, b: 375 });
  for (const sh of groupShapes(dw, dh, drw, drh)) assert.deepEqual(en.homeAt(sh), bsAt(sh), `EN ${sh.kind}`);
  // no goal card on screen: the home's own edge
  assert.equal(homeFor(tag, row, true, D, false, null).homeAt(groupShapes(tw, th, rw, rh)[1]).left, 324);
  // a card that ends between two pixels: still 4 whole px clear of it
  assert.equal(homeFor(tag, row, true, D, false, { l: 12, t: 112, r: 322.5, b: 381 }).homeAt(groupShapes(tw, th, rw, rh)[1]).left, 327);
});

test('Relations alone on a desktop: its home is beside the tag too; with no tag the old slots stay', () => {
  const rw = 200, rh = 32, slots = [{ left: 330, top: 699 }];
  const at = relAt(1440, 900, seenE, ident, dTag, mapWith({ l: 0, t: 0, r: 9999, b: 9999 }), pickSlot, uprightPhone, slots, [], yes, rw, rh);
  assert.deepEqual(at, { left: 345, top: 66 }, 'beside the tag; the plate is map on a desktop');
  assert.deepEqual(relAt(1440, 900, seenE, ident, dTag, mapWith(null), pickSlot, uprightPhone, slots, [{ l: 340, t: 50, r: 600, b: 110 }], yes, rw, rh), { left: 12, top: 900 - rh - 8 }, 'home taken: the bottom-left corner (Q-VPR687-1 (a)), not the old mid-map slot');
  assert.deepEqual(relAt(1440, 900, seenE, ident, dTag, mapWith(null), pickSlot, uprightPhone, slots, [{ l: 340, t: 50, r: 600, b: 110 }, { l: 0, t: 850, r: 300, b: 900 }], yes, rw, rh), { left: 330, top: 699 }, 'home and corner taken: the old low places, the last of its slots (★ Q-FCP2-1, not an owner decision yet)');
  assert.equal(relAt(1440, 900, seenE, ident, dTag, mapWith(null), pickSlot, uprightPhone, slots, [{ l: 340, t: 50, r: 600, b: 110 }, { l: 0, t: 650, r: 500, b: 900 }], yes, rw, rh), null, 'those taken too: hidden');
  assert.deepEqual(relAt(1440, 900, () => false, ident, null, mapWith(null), pickSlot, uprightPhone, slots, [], yes, rw, rh), { left: 330, top: 699 }, 'no tag: as before');
});

// ---------------------------------------------------------------- fix-chips-plate2, owner Q-VPR687-1 (a), r0ze 2026-12-10 18:02
// verify-pr687 F-1: on wide-layout windows of about 760–1000 px (and with Linux's wider fonts at 1280x800: CI test-gaps-22)
// the turn dial covers the top-row home for the whole game, and "home or hidden" hid both buttons all game. The answer:
// when the home cannot be used the buttons use the bottom-left corner (PR #675's last-resort slot, the same lines);
// TRAVELERS FIRST — Relations never takes that place while Travelers is hidden.
const cornerOf = (view, edge = 12) => sh => ({ left: edge, top: view.h - sh - 8 });
// the top row: the tag ends at 337; the dial starts at x 335 (768 wide) and 400 (900 wide) as verify-pr687 measured on the
// PR's build. The 1000-wide and the wide-letter 1280 rows are STAND-INS, not measured (fix-chips-plate2 stopped before its
// browser run: disk): a dial box close enough to the home that neither the row nor the column fits there
const VIEWS = [
  { name: '768x1024', view: { w: 768, h: 1024 }, dial: { l: 335, t: 3, r: 515, b: 100 } },
  { name: '900x700', view: { w: 900, h: 700 }, dial: { l: 400, t: 3, r: 580, b: 100 } },
  { name: '1000x800', view: { w: 1000, h: 800 }, dial: { l: 430, t: 3, r: 610, b: 100 } },
  { name: '1280x800 wide fonts (letter-spacing stand-in for Linux)', view: { w: 1280, h: 800 }, dial: { l: 500, t: 3, r: 680, b: 100 }, wide: 1.25 },
];
const CORNER = lineOf(TRAV, 'const corner = sh =>');
// (fix-chips-plate2) the desktop's block after #675's: the old low-left places (★ Q-FCP2-1), then Travelers alone
const ALONE = TRAV.slice(TRAV.indexOf('    if (!at && desktopHome(view, sidewaysNow())) {\n'), TRAV.indexOf("    list.classList.toggle('placed', !!at);"));
// the page's last-resort lines run as written after the home search said no: #675's block (group, or the button alone), then Travelers alone
// (the Travelers-alone line stands a few lines below #675's block in the page, so that both PRs merge in either order)
const LAST = TRAV.slice(TRAV.indexOf('    if (!at) {\n      if (grouped) {\n        const g = pickGroup(groupShapes(w, h, Math.ceil(rel.offsetWidth)'), TRAV.indexOf("    list.classList.toggle('compact', compact);"));
const lastRun = new Function('pickGroup', 'groupShapes', 'pickSlot', 'desktopHome', 'sidewaysNow', 'view', 'innerHeight', 'edge', 'w', 'h', 'rel', 'grouped', 'home', 'homeAt', 'fullTaken', 'hit', 'at', 'low', 'col', 'cornerStackTop',
  `${CORNER}\n${LAST}\n${ALONE}\nreturn { at, rel };`);
const relStub = (rw, rh) => ({ offsetWidth: rw, offsetHeight: rh, style: {}, dataset: {}, classList: { add() {} } });
// the whole desktop search as the page does it: the home (group or alone) first, then the last-resort lines
function deskPlace(view, taken, tw, th, rw, rh, tagBox = dTag, sideways = false) {
  // (the page's `low` and `col`: the top of what stands at the bottom left; right of the left column)
  const low = Math.min(view.h, ...taken.filter(b => b.l < 12 + tw + 4 && b.b > view.h - 140 && b.t > 0).map(b => b.t));
  const col = new Function('edge', 'beside', 'desktopHome', 'NOTES_R', 'view', 'sidewaysNow', 'taken', 'innerWidth', `${lineOf(TRAV, 'const col = Math.max(edge,')}\nreturn col;`)(12, {}, desktopHome, NOTES_R, view, () => sideways, taken, view.w);
  const { home, homeAt } = homeFor(tagBox, null, true, view, sideways);
  const rel = rw ? relStub(rw, rh) : null, grouped = !!rel;
  let at = null, kind = null;
  if (grouped) { const g = pickGroup(groupShapes(tw, th, rw, rh), sh => [homeAt(sh)], view, taken); if (g) { at = g.parts[0]; rel.style.left = `${g.parts[1].left}px`; rel.style.top = `${g.parts[1].top}px`; rel.dataset.group = kind = g.kind; } }
  else at = pickSlot([homeAt({ h: th })], tw, th, view, taken);
  const out = lastRun(pickGroup, groupShapes, pickSlot, desktopHome, () => sideways, view, view.h, 12, tw, th, rel, grouped, home, homeAt, taken, yes, at, low, col, cornerStackTop);
  return { trav: out.at, rel: rel?.dataset.group ? { left: parseFloat(rel.style.left), top: parseFloat(rel.style.top), kind: rel.dataset.group } : null };
}

test('#675\'s corner lines are in the page, after the chip and before the button is shown (the same lines as PR #675: either merge order)', () => {
  assert.equal(CORNER, 'const corner = sh => ({ left: edge, top: innerHeight - sh - 8 });');
  assert.match(TRAV, /\n    if \(!at\) \{\n      if \(grouped\) \{\n        const g = pickGroup\(groupShapes\(w, h, Math\.ceil\(rel\.offsetWidth\), Math\.ceil\(rel\.offsetHeight\)\), sh => \[corner\(sh\.h\)\], view, fullTaken, hit\);/);
  assert.match(TRAV, /\n      \} else at = pickSlot\(\[corner\(h\)\], w, h, view, fullTaken, hit\);\n    \}\n/);
  const chip = TRAV.indexOf('const c = pickCompact('), last = TRAV.indexOf('    if (!at) {\n      if (grouped) {'), alone = TRAV.indexOf(ALONE), shown = TRAV.indexOf("list.classList.toggle('placed', !!at);");
  assert.ok(chip > 0 && chip < last && last < alone && alone < shown, 'order: chip, corner, the desktop\'s last places, shown');
  // (either merge order with PR #675: the desktop's block is not next to #675's — unchanged lines stand between them)
  assert.ok(TRAV.slice(last, alone).includes("list.classList.toggle('compact', compact);"));
  // the desktop home is still the only slot asked first (never a mid-map slot): the corner is asked only when it said no
  assert.match(TRAV, /return home \? \[homeAt\(sh\)\] : \[now,/);
});

for (const v of VIEWS) {
  test(`desktop ${v.name}: the dial covers the top-row home → the pair stands in the bottom-left corner, not hidden (F-1)`, () => {
    const k = v.wide ?? 1, tagBox = { ...dTag, r: Math.round(54 + (dTag.r - 54) * k) }, tw = Math.round(88 * k), rw = Math.round(96 * k);
    const taken = [tagBox, { l: 0, t: 0, r: v.view.w, b: 52 }, v.dial, { l: 12, t: 112, r: 322, b: 375 }];
    const { home, homeAt } = homeFor(tagBox, null, true, v.view);
    assert.equal(home, true, 'a desktop: the home is asked first');
    // the PR as it was (home or hidden): nothing
    assert.equal(pickGroup(groupShapes(tw, 31, rw, 32), sh => [homeAt(sh)], v.view, taken), null, 'the home is covered by the dial');
    assert.equal(pickSlot([homeAt({ h: 31 })], tw, 31, v.view, taken), null, 'also for Travelers alone');
    const p = deskPlace(v.view, taken, tw, 31, rw, 32, tagBox);
    assert.deepEqual(p.trav, { left: 12, top: v.view.h - 32 - 8 + 1 }, 'Travelers in the corner (centred on the row\'s line)');
    assert.equal(p.rel.kind, 'row');
    assert.deepEqual({ left: p.rel.left, top: p.rel.top }, { left: 12 + tw + 8, top: v.view.h - 40 }, 'Relations beside it');
    // alone (no Relations button): the corner too
    assert.deepEqual(deskPlace(v.view, taken, tw, 31, 0, 0, tagBox).trav, { left: 12, top: v.view.h - 39 });
  });
}

test('desktop 1440x900 / 1280x800 with room beside the dial: the home, as before — the corner is not used', () => {
  for (const view of [{ w: 1440, h: 900 }, { w: 1280, h: 800 }]) {
    const p = deskPlace(view, dTaken.filter(b => b.r <= view.w), 88, 31, 96, 32);
    assert.deepEqual(p.trav, { left: 345, top: 67 }, `${view.w}`);
    assert.equal(p.rel.kind, 'row');
    assert.ok(p.rel.top < 120);
  }
});

test('TRAVELERS FIRST: where the pair fits together neither at the home nor in the corner, Travelers stands alone (home, then corner)', () => {
  assert.match(ALONE, /\} else at = pickSlot\(\[\.\.\.\(grouped \? \[home \? homeAt\(\{ h \}\) : null, corner\(h\)\] : \[\]\), \.\.\.lowLeft\(\{ h \}\)\], w, h, view, fullTaken, hit\);/);
  const view = { w: 900, h: 700 };
  // a wide card over the map; the corner strip is 150 px wide (the tabs start at 170) and one line high: the row and the
  // column fit nowhere, Travelers does
  const taken = [dTag, { l: 0, t: 0, r: 900, b: 52 }, { l: 400, t: 3, r: 580, b: 100 }, { l: 170, t: 650, r: 900, b: 700 }, { l: 0, t: 102, r: 900, b: 652 }];
  const p = deskPlace(view, taken, 88, 31, 200, 32);
  assert.deepEqual(p.trav, { left: 12, top: 700 - 31 - 8 }, 'Travelers alone in the corner');
  assert.equal(p.rel, null, 'Relations is not placed with it (relhud.mjs places it after, or hides it)');
  // the home has room for Travelers only (a wide Relations label, a notice under the home): Travelers keeps the home
  const t2 = [dTag, { l: 0, t: 0, r: 900, b: 52 }, { l: 450, t: 3, r: 630, b: 100 }, { l: 0, t: 102, r: 900, b: 700 }];
  const p2 = deskPlace(view, t2, 88, 31, 200, 32);
  assert.deepEqual(p2.trav, { left: 345, top: 67 }, 'Travelers alone at the home');
  assert.equal(p2.rel, null);
  // a phone held sideways is not a desktop: the alone line does not run (lane D's rule there is unchanged)
  const p3 = deskPlace({ w: 844, h: 390 }, [{ l: 0, t: 0, r: 844, b: 330 }, { l: 170, t: 330, r: 844, b: 390 }], 88, 31, 200, 32, dTag, true);
  assert.equal(p3.trav, null);
});

test('TRAVELERS FIRST (relhud.mjs): Relations takes no place on a desktop while the Travelers button is up but hidden', () => {
  const home = { left: 345, top: 66 }, corner = { left: 12, top: 860 }, old = [{ left: 330, top: 699 }];
  assert.deepEqual(relDeskSlots('wait', home, corner, old, 32), [], 'Travelers has no place: none for Relations');
  assert.deepEqual(relDeskSlots(null, home, corner, old, 32), [home, corner], 'no Travelers button: the home, then the corner — never the old mid-map slots');
  assert.deepEqual(relDeskSlots(null, null, corner, old, 32), [...old, corner], 'no tag (before joining): the old slots, the corner last');
  const tb = { l: 12, t: 861, r: 100, b: 892 };
  assert.deepEqual(relDeskSlots(tb, home, corner, old, 32), [{ left: 108, top: 860.5 }, { left: 12, top: 900 }, { left: 12, top: 821 }, home, corner], 'Travelers stands alone: beside, under, above it, then the home, then the corner');
  // the page's lines as written
  const rw = 96, rh = 32, slots = [{ left: 330, top: 699 }];
  const hidden = { hidden: false, classList: { contains: () => false } }, placed = { hidden: false, classList: { contains: () => true } }, none = { hidden: true, classList: { contains: () => false } };
  const dial = [{ l: 335, t: 3, r: 515, b: 100 }];
  assert.equal(relAt(768, 1024, seenE, ident, dTag, mapWith(null), pickSlot, uprightPhone, slots, dial, yes, rw, rh, hidden, null), null, 'Travelers up, not placed: Relations hidden (not the corner, not the home)');
  assert.equal(relAt(1440, 900, seenE, ident, dTag, mapWith(null), pickSlot, uprightPhone, slots, [], yes, rw, rh, hidden, null), null, 'also where the home is free (verify-pr687: at 1024 Relations stood alone at Travelers\' home)');
  assert.deepEqual(relAt(768, 1024, seenE, ident, dTag, mapWith(null), pickSlot, uprightPhone, slots, dial, yes, rw, rh, none, null), { left: 12, top: 1024 - 40 }, 'no Travelers button at all: the corner');
  // Travelers alone in the corner (CSS-hidden but placed counts as standing: a build pick): Relations beside it
  const tb2 = { l: 12, t: 985, r: 100, b: 1016 };
  assert.deepEqual(relAt(768, 1024, seenE, ident, dTag, mapWith(null), pickSlot, uprightPhone, slots, [...dial, tb2], yes, rw, rh, placed, tb2), { left: 108, top: 985 }, 'beside Travelers (pickSlot rounds 984.5)');
  // phones: the Travelers-first rule is a desktop's — the old slots stay
  assert.deepEqual(relAt(390, 844, seenE, ident, tag, mapWith(null), pickSlot, uprightPhone, [{ left: 8, top: 325 }], base, yes, 120, 31, hidden, null), { left: 8, top: 325 });
});

// ---------------------------------------------------------------- ★ Q-FCP2-1 (NOT an owner decision yet; fix-chips-plate2)
// Measured on this PR's build (evidence/fix-chips-plate2/stills/tg22): at 768x1024 and 900x700 the open village bar
// (y 898–1012 / 573–687, the full width) covers the corner too, so "home, else corner" still hid both buttons all game.
test('★ Q-FCP2-1: home and corner both covered (the village bar is open) → the old places low on the left, never hidden all game', () => {
  // 768x1024: tag …337, dial from 335, goal card + wait rail down to 770, tabs strip 28–250 x 865–893, the bar from 898
  const v = { w: 768, h: 1024 };
  const taken = [dTag, { l: 0, t: 0, r: 768, b: 52 }, { l: 335, t: 3, r: 435, b: 110 }, { l: 12, t: 112, r: 322, b: 346 }, { l: 12, t: 384, r: 300, b: 770 }, { l: 28, t: 865, r: 250, b: 893 }, { l: 14, t: 898, r: 754, b: 1012 }];
  const p = deskPlace(v, taken, 88, 31, 96, 32);
  assert.ok(p.trav && p.rel, 'both placed');
  assert.deepEqual(p.trav, { left: 12, top: 865 - 32 - 8 + 1 }, 'just above the tabs at the bottom left (the row\'s line)');
  assert.equal(p.rel.kind, 'row');
  // 900x700: the left column is full down to the tabs — beside the column, the lowest free place
  const v9 = { w: 900, h: 700 };
  const t9 = [dTag, { l: 0, t: 0, r: 900, b: 52 }, { l: 400, t: 3, r: 500, b: 110 }, { l: 12, t: 112, r: 322, b: 252 }, { l: 12, t: 265, r: 300, b: 556 }, { l: 92, t: 540, r: 318, b: 570 }, { l: 80, t: 573, r: 820, b: 687 }];
  const p9 = deskPlace(v9, t9, 88, 31, 96, 32);
  assert.ok(p9.trav && p9.rel, 'both placed');
  assert.equal(p9.trav.left, 368, 'beside the left column (lane 7, 2026-12-30: beside the notices\' place in it, 12 + 348 px; beside the goal card, 330, each notice pushed the pair aside)');
  assert.ok(p9.trav.top >= 400 && p9.trav.top < 540, `low, above the tabs (${p9.trav.top})`);
  // the bar closed: the corner again (the owner's place comes first)
  const p2 = deskPlace(v, taken.filter(b => b.t < 860), 88, 31, 96, 32);
  assert.deepEqual(p2.trav, { left: 12, top: 1024 - 40 + 1 });
  // before joining (no tag) nothing is added: the old slots were asked first already
  assert.match(ALONE, /const lowLeft = sh => \(home \? \[\{ left: edge, top: low - sh\.h - 8 \}, \.\.\.Array\.from\(\{ length: 8 \}, \(_, i\) => \(\{ left: col, top: innerHeight - 170 - sh\.h - i \* 44 \}\)\)\] : \[\]\);/);
  // relhud.mjs alone: the same, after the corner
  const low = [{ left: 12, top: 825 }];
  assert.deepEqual(relDeskSlots(null, { left: 345, top: 66 }, { left: 12, top: 984 }, [], 32, low), [{ left: 345, top: 66 }, { left: 12, top: 984 }, ...low]);
  assert.deepEqual(relDeskSlots('wait', { left: 345, top: 66 }, { left: 12, top: 984 }, [], 32, low), [], 'Travelers first holds there too');
  // (check-war-relations-wide-1223: the last 8 of them beside the left column, as `lowLeft` above — web-frontier-check-war-relations-wide-1223.test.mjs)
  assert.match(REL, /relDeskSlots\(wait \? 'wait' : tb, home\?\.\[0\] \?\? null, \{ left: edge, top: innerHeight - h - 8 \}, slots, h, slots\.slice\(-9\)\.map\(/);
});

test('verify-pr687c D-verify-pr687c-2: the swinging turn dial counts by its box at rest (no hop of the top-row home at each bell)', () => {
  const el = (sel, cls, rect) => ({ matches: s => s === sel, classList: { contains: c => cls.includes(c) }, getBoundingClientRect: () => rect, cls });
  const rest = { left: 464, top: 3, right: 560, bottom: 99 }, swing = { left: 450, top: -4, right: 559, bottom: 105 };
  const dial = el('.dial', [], rest);
  assert.deepEqual(hudBox(dial), { l: 464, t: 3, r: 560, b: 99 });
  dial.classList.contains = c => c === 'toll'; dial.getBoundingClientRect = () => swing;
  assert.deepEqual(hudBox(dial), { l: 464, t: 3, r: 560, b: 99 }, 'while it swings: the box last seen at rest');
  // a dial never seen at rest, and any other piece, by its client box as before
  const fresh = el('.dial', ['toll'], swing);
  assert.deepEqual(hudBox(fresh), { l: 450, t: -4, r: 559, b: 105 });
  const toast = el('.toast', ['toll'], swing);
  assert.deepEqual(hudBox(toast), { l: 450, t: -4, r: 559, b: 105 });
  // both slot finders read it (travelhud.mjs and relhud.mjs `box`), and the swing is the stylesheet's
  assert.match(src('../demo/src/travelhud.mjs'), /const box = hudBox;/);
  assert.match(src('../demo/src/relhud.mjs'), /const box = hudBox;/);
  assert.match(src('../../permutation-server/web/frontier/frontier.css'), /\.dial\.toll \{ animation: dial-swing/);
});

// ---------------------------------------------------------------- corner-hud Q-R687-3 (owner r0ze 2026-12-18)
// The raw corner is still the first fallback. When the goal card, notices and village sheet fill it, the next
// place is the top of that stack — not only the bottom 160 px, which used to land the buttons on the card.
test('Q-R687-3: the desktop fallback measures the whole bottom-left stack, and an empty corner stays the screen foot', () => {
  const edge = 12;
  assert.equal(cornerStackTop([], edge, 900, 88), 900, 'nothing there: the raw corner');
  // the old 768 fixture: tabs and the bar in the bottom band, the goal card still at the top — the stack stops at the tabs
  const taken = [
    { l: 54, t: 66, r: 337, b: 98 }, { l: 0, t: 0, r: 768, b: 52 }, { l: 335, t: 3, r: 435, b: 110 },
    { l: 12, t: 112, r: 322, b: 346 }, { l: 12, t: 384, r: 300, b: 770 },
    { l: 28, t: 865, r: 250, b: 893 }, { l: 14, t: 898, r: 754, b: 1012 },
  ];
  assert.equal(cornerStackTop(taken, edge, 1024, 88), 865);
  // the corner cluster: rail, goal card above it, notices above the card. The buttons stand above the notices.
  const cluster = [
    { l: 12, t: 780, r: 300, b: 888 },
    { l: 12, t: 480, r: 322, b: 772 },
    { l: 12, t: 400, r: 348, b: 472 },
    { l: 0, t: 0, r: 1440, b: 52 },
  ];
  assert.equal(cornerStackTop(cluster, edge, 900, 88), 400);
  // a top-row dial is not pulled into the stack
  assert.equal(cornerStackTop([{ l: 400, t: 3, r: 500, b: 110 }, { l: 12, t: 800, r: 300, b: 888 }], edge, 900, 88), 800);
});

// ---------------------------------------------------------------- check-war-relations-wide-1223: Relations ALONE on a wide screen
// The War has no Travelers button, so relhud.mjs places Relations itself: the top row beside the tag, then the bottom-left
// corner. Measured on main 8469a48e3 (muted headless Chromium, 1280x800 and 1440x900, EN + JA): with the village drawer open
// the notices stand at the top left and lie on the home, the drawer covers the corner, and the last places — "low on the
// left" — stood at the screen's edge UNDER the left column, so every place was refused and the button was hidden for as
// long as a notice stood (~30 s). The classic pair stood BESIDE the left column then (`col` above: Travelers at 380,599).
// Here: relhud.mjs's own lines run as written (`relAt`) on that measured picture.
// 1280x800 EN, the War, joined, the village drawer open (evidence: probe-main3.json, stage "village")
const wW = 1280, wH = 800, wEdge = 12, wh = 32, ww = 110;
const wRow = { l: 12, t: 64, r: 337, b: 100 }, wTag = { l: 54, t: 66, r: 337, b: 98 };
const wTagEl = { ...wTag, closest: () => wRow };
const wNotice = { l: 12, t: 44, r: 360, b: 138 }, wCard = { l: 12, t: 147, r: 322, b: 444 }, wDrawer = { l: 12, t: 452, r: 372, b: 788 };
const wFixed = [{ l: 0, t: 0, r: 1280, b: 52 }, { l: 592, t: 3, r: 688, b: 99 }, wRow, { l: 12, t: 64, r: 48, b: 100 }, wTag, { l: 12, t: 683, r: 300, b: 710 }, { l: 12, t: 710, r: 300, b: 788 },
  { l: 1048, t: 590, r: 1084, b: 626 }, { l: 1010, t: 528, r: 1268, b: 564 }, { l: 1100, t: 620, r: 1268, b: 788 }, wCard, { l: 516, t: 726, r: 956, b: 788 }];
// the slots as relhud.mjs place() lists them for the button alone (no Travelers button; not placed yet)
const wSlots = taken => [null, null, null, null, { left: wTag.r + 8, top: (wTag.t + wTag.b - wh) / 2 }, { left: wCard.l, top: wCard.b + 8 }, { left: wEdge, top: cornerStackTop(taken, wEdge, wH, ww) - wh - 8 },
  ...Array.from({ length: 8 }, (_, i) => ({ left: wEdge, top: wH - 170 - wh - i * 44 }))];
const wPlace = taken => relAt(wW, wH, seenE, ident, wTagEl, mapWith(null), pickSlot, uprightPhone, wSlots(taken), taken, yes, ww, wh);

test('the War on a wide screen: Relations alone keeps the top row beside the tag', () => {
  assert.deepEqual(wPlace(wFixed), { left: 345, top: 66 }, 'right of the tag (EN: 337 + 8), on the tag\'s line');
  // the drawer open, no notice on the home: still the home
  assert.deepEqual(wPlace([...wFixed, wDrawer]), { left: 345, top: 66 });
});

test('the village drawer open and a notice on the home: beside the left column, not hidden', () => {
  const taken = [...wFixed, wDrawer, wNotice];
  // the home lies under the notice, the corner under the drawer, and the left column is full from the notice down
  assert.equal(pickSlot([{ left: 345, top: 66 }], ww, wh, { w: wW, h: wH }, taken), null, 'the home is refused');
  assert.equal(pickSlot([{ left: wEdge, top: wH - wh - 8 }], ww, wh, { w: wW, h: wH }, taken), null, 'the corner is refused');
  assert.equal(pickSlot(wSlots(taken).slice(-9), ww, wh, { w: wW, h: wH }, taken), null, 'main: the nine places low on the left edge are all refused');
  const at = wPlace(taken);
  assert.deepEqual(at, { left: 380, top: 598 }, 'beside the column (the drawer ends at 372), the lowest place: where the classic Travelers button stood (380,599)');
  for (const b of taken) assert.equal(over(at, ww, wh, b), false, `clear of ${JSON.stringify(b)}`);
  // the notice gone: the home again (this finder never keeps "where it stands now" on a desktop with the tag up)
  assert.deepEqual(wPlace([...wFixed, wDrawer]), { left: 345, top: 66 });
});

test('what must not change: a phone\'s slots, the desk list\'s order, Travelers first', () => {
  // the 8 places of `slots` itself stay at the screen's edge (a phone, and a desktop before joining, ask them as before)
  assert.match(REL, /\.\.\.Array\.from\(\{ length: 8 \}, \(_, i\) => \(\{ left: edge, top: innerHeight - 170 - h - i \* 44 \}\)\),/);
  // only the desk list's `low` is moved: the place above the corner stack first (unchanged), then the 8 beside the column
  assert.match(REL, /slots, h, slots\.slice\(-9\)\.map\(\(s, i\) => \(i \? \{ \.\.\.s, left: Math\.max\(edge, \.\.\.taken\.filter\(b => b\.l < edge \+ 4 && b\.r < innerWidth \/ 2\)\.map\(b => b\.r\)\) \+ 8 \} : s\)\)\) : null;/);
  // an empty left column: beside it is the edge + 8
  const bare = wFixed.filter(b => b.l >= 16 || b.r >= wW / 2);
  const low = wSlots(bare).slice(-9).map((s, i) => (i ? { ...s, left: Math.max(wEdge, ...bare.filter(b => b.l < wEdge + 4 && b.r < wW / 2).map(b => b.r)) + 8 } : s));
  assert.equal(low[1].left, 20);
  // Travelers up but with no place: none for Relations either
  assert.deepEqual(relDeskSlots('wait', { left: 345, top: 66 }, { left: 12, top: 760 }, [], wh, low), []);
});

// ---------------------------------------------------------------- lane 7, 2026-12-30: no hop of the buttons when the turn changes
// Recorded frame by frame on the built demo at ac1b48aba, muted, nobody touching it, 95 s with one notice at every turn:
//   the War, 1024x768 EN: Relations went (349,67) → (349,522) → (349,67) in 0.2 s as the turn changed. Its box test asked for the
//     dial at rest (hudBox, above), but the hit test met the dial itself, swung to x 450, at the button's right end;
//   ?classic=1, 1024x768 EN and JA: for one milestone's line ("Your first host stands", 12 s) the pair made four moves: aside,
//     home under the turn's band — the line steps back for it, about 1.6 s —, aside again, home when the line had gone.
const STILL = { left: 464, top: 3, right: 560, bottom: 99 }, SWUNG = { left: 450, top: -4, right: 559, bottom: 105 }, SWINGS = [{ animationName: 'dial-swing' }];
const dialAt = () => { const d = { rect: STILL, toll: false, runs: [], matches: s => s === '.dial', closest: s => (s === '.dial' ? d : null), classList: { contains: c => c === 'toll' && d.toll }, getAnimations: () => d.runs, getBoundingClientRect: () => d.rect, getClientRects: () => [1] }; return d; };
const ltrb = r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });

test('the turn changes: the hit test of both finders looks through the dial while it swings; a dial that stands there is in the way', () => {
  const dial = dialAt(), ring = { closest: s => (s === '.dial' ? dial : null) }, map = { id: 'frontier-map', closest: () => null };
  const elementsFromPoint = (x, y) => (x >= dial.rect.left && x < dial.rect.right && y >= dial.rect.top && y < dial.rect.bottom ? [ring, dial, map] : [map]);
  const home = { l: 349, t: 67, r: 460, b: 99 };   // "Relations" at its home in English: it ends 4 px left of the dial at rest
  for (const [name, text] of [['travelhud.mjs', TRAV], ['relhud.mjs', REL]]) {
    const hit = new Function('doc', 'mapUnder', 'isMap', 'btn', 'list', 'panel', 'relBtn', 'relPanel', `${lineOf(text, 'const hit = b =>')}\nreturn hit;`)({ elementsFromPoint }, mapUnder, e => e === map, null, null, null, () => null, () => null);
    Object.assign(dial, { rect: STILL, toll: false, runs: [] });
    assert.equal(hit(home), true, `${name}: beside the dial at rest`);
    Object.assign(dial, { rect: SWUNG, toll: true, runs: SWINGS });
    assert.equal(hit(home), true, `${name}: the dial swings over the button's end for a moment: it keeps its place`);
    dial.runs = [];   // (the swing is over; the page leaves the class on)
    assert.equal(hit(home), false, `${name}: a dial that stands there is in the way`);
  }
});

test('the page leaves the class on the dial after the swing: its box is read anew then (another window size was judged by the old box)', () => {
  const dial = dialAt(), narrow = { left: 352, top: 3, right: 448, bottom: 99 };
  assert.deepEqual(hudBox(dial), ltrb(STILL));
  Object.assign(dial, { rect: SWUNG, toll: true, runs: SWINGS });
  assert.deepEqual(hudBox(dial), ltrb(STILL), 'it swings: its box at rest');
  Object.assign(dial, { rect: narrow, runs: [] });
  assert.deepEqual(hudBox(dial), ltrb(narrow), 'the swing is over and the window 800 px wide now: where it stands');
  Object.assign(dial, { rect: { ...narrow, left: 338 }, runs: SWINGS });
  assert.deepEqual(hudBox(dial), ltrb(narrow), 'the next swing: the new box at rest');
});

test('the window turned or resized while the dial swings: its box at rest is the old window\'s and counts no more', () => {
  // (the check of 2026-12-30: a phone turned from 390x844 to 844x390 within the swing had "Relations" half under the dial until the swing was over, 1.5 s; 0 ms with this)
  const dial = dialAt(), sideways = { left: 368, top: 1, right: 477, bottom: 110 }, was = [globalThis.innerWidth, globalThis.innerHeight];
  try {
    [globalThis.innerWidth, globalThis.innerHeight] = [390, 844];
    assert.deepEqual(hudBox(dial), ltrb(STILL));
    Object.assign(dial, { rect: SWUNG, toll: true, runs: SWINGS });
    assert.deepEqual(hudBox(dial), ltrb(STILL), 'the same window: its box at rest, as before');
    dial.rect = sideways;
    for (const size of [[844, 390], [390, 390], [844, 844]]) { [globalThis.innerWidth, globalThis.innerHeight] = size; assert.deepEqual(hudBox(dial), ltrb(sideways), `${size.join('x')}: where it is seen now`); }
    [globalThis.innerWidth, globalThis.innerHeight] = [390, 844];
    assert.deepEqual(hudBox(dial), ltrb(STILL), 'turned back within the same swing: the box at rest is this window\'s again');
  } finally { [globalThis.innerWidth, globalThis.innerHeight] = was; }
});

test('the AI seat\'s pill stands around "Relations" and makes room for it: it never pushes the button away', () => {
  // (seatbridge.mjs places #wylls-seat at the right end of Relations and looks again every half second. When the label grew to
  //  "Relations · 1 fighting you", 1280x800 EN, the pill still stood on the button's new end: Relations went (349,67) → (349,598)
  //  and back within half a second)
  assert.match(readFileSync(new URL('../demo/src/seatbridge.mjs', import.meta.url), 'utf8'), /const slots = \[\{ l: r\.right \+ 8, t: r\.top \}, \{ l: r\.left, t: r\.bottom \+ 8 \},/);
  const pill = { closest: s => (s === '#wylls-seat' ? pill : null) }, other = { closest: () => null }, map = { id: 'frontier-map', closest: () => null };
  assert.equal(mapUnder([pill, map], e => e === map), true);
  assert.equal(mapUnder([pill, other, map], e => e === map), false, 'what lies under the pill still counts');
});

test('a notice and a milestone\'s line slide in, a notice slides out: they count by the place they come to, not by where they are on the way', t => {
  // (frontier.css: toast-in 18 px from the right, `.toast.leaving` 14 px to the right, mile-in 12 px from above. On the way in
  //  the line's top was at y 100, 2 px under the lone Relations button: it hopped to (540,598) and back in 0.2 s; each notice
  //  pushed a pair beside the notices 1-6 px to the right and back)
  const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
  assert.match(css, /@keyframes toast-in \{ from \{ opacity: 0; transform: translateX\(18px\); \} \}/);
  assert.match(css, /\.toast\.leaving \{ opacity: 0; transform: translateX\(14px\); pointer-events: none; \}/);
  assert.match(css, /@keyframes mile-in \{ from \{ opacity: 0; transform: translate\(-50%, -12px\); \} \}/);
  const piece = (sel, more) => ({ matches: s => s.split(',').includes(sel), closest(s) { return this.matches(s) ? this : null; }, getBoundingClientRect() { return this.rect; }, getAnimations() { return this.runs ?? []; }, ...more });
  const was = globalThis.getComputedStyle; globalThis.getComputedStyle = e => ({ transform: e.tf ?? 'none' });
  t.after(() => { if (was) globalThis.getComputedStyle = was; else delete globalThis.getComputedStyle; });
  const note = piece('.toast', { tf: 'matrix(1, 0, 0, 1, 6, 0)', rect: { left: 18, top: 110, right: 366, bottom: 224 }, runs: [{ animationName: 'toast-in', playState: 'running' }] });
  assert.deepEqual(hudBox(note), { l: 12, t: 110, r: 360, b: 224 }, 'a notice on its way in');
  const line = piece('.mile-banner', { id: 'mile-banner', tf: 'matrix(1, 0, 0, 1, -260, -12)', rect: { left: 380, top: 100, right: 900, bottom: 278 }, runs: [{ animationName: 'mile-in', playState: 'running' }] });
  assert.deepEqual(hudBox(line), { l: 380, t: 112, r: 900, b: 290 }, 'the line: 12 px lower; its -50 % is its place');
  assert.deepEqual(pickSlot([{ left: 349, top: 66 }], 111, 32, { w: 1280, h: 800 }, [hudBox(line)]), { left: 349, top: 66 }, 'so "Relations" keeps its home in the top row');
  Object.assign(line, { tf: 'matrix(1, 0, 0, 1, -260, 0)', rect: { left: 380, top: 112, right: 900, bottom: 290 }, runs: [] });
  assert.deepEqual(hudBox(line), { l: 380, t: 112, r: 900, b: 290 }, 'at rest');
  // the hit test too: the first frames of a notice reach 18 px farther right than its place
  const map = { id: 'frontier-map', closest: () => null }, text = { closest: s => note.closest(s) };
  assert.equal(mapUnder([text, note, map], e => e === map), true, 'on its way in: its place is judged by its box');
  note.runs = [{ animationName: 'toast-in', playState: 'finished' }];   // (`both`: the browser lists it for as long as the notice stands)
  assert.equal(mapUnder([text, note, map], e => e === map), false, 'a notice that stands there is in the way');
});

test('one milestone\'s line, one step aside and one home: the line keeps its place while it steps back for the turn\'s band', t => {
  // the page's own `seen` and `taken`, run as written
  const own = TRAV.slice(TRAV.indexOf('  const box = hudBox;'), TRAV.indexOf('  const isMap = e =>'));
  const pass = new Function('doc', 'HUD', 'hudBox', 'hudSeen', 'goneNotes', `${own}\nreturn () => { ${lineOf(TRAV, 'const taken = [...doc.querySelectorAll(HUD)]')}\nreturn taken; };`);
  const at = (l, t, r, b, more) => ({ rect: { left: l, top: t, right: r, bottom: b }, hidden: false, matches: () => false, getBoundingClientRect() { return this.rect; }, getClientRects() { return this.hidden ? [] : [1]; }, ...more });
  const line = at(252, 112, 772, 290, { id: 'mile-banner', hidden: true }), rest = [at(0, 0, 1024, 52), dialAt(), at(54, 66, 337, 98), at(12, 122, 322, 226)];
  const now = { band: false, card: false };
  const doc = { querySelectorAll: () => [...rest, line], querySelector: s => ((s.includes('#bell-toll.fx-banner-host:not([hidden])') && now.band) || (s.includes('#hand-pop[data-mode="card"]:not([hidden])') && now.card) ? {} : null) };
  const was = globalThis.getComputedStyle; globalThis.getComputedStyle = e => ({ visibility: e === line && (now.band || now.card) ? 'hidden' : 'visible', opacity: '1' });
  t.after(() => { if (was) globalThis.getComputedStyle = was; else delete globalThis.getComputedStyle; });
  const takenNow = pass(doc, '', hudBox, hudSeen, goneNotes);
  const home = { left: 345, top: 67 }, places = [];
  const step = change => { Object.assign(now, change); if ('line' in change) line.hidden = !change.line; places.push(deskPlace({ w: 1024, h: 768 }, takenNow(), 88, 31, 111, 32).trav); return places.at(-1); };
  assert.deepEqual(step({}), home, 'a column at home: Relations under Travelers, where the line will lie');
  const aside = step({ line: true });
  assert.notDeepEqual(aside, home, 'the line lies on Relations\' place: aside');
  assert.deepEqual(step({ band: true }), aside, 'the turn\'s band: the line is coming back, so the pair stays');
  assert.deepEqual(step({ band: false }), aside);
  assert.deepEqual(step({ line: false }), home, 'the line has gone: home');
  assert.equal(places.filter((p, i) => i && JSON.stringify(p) !== JSON.stringify(places[i - 1])).length, 2, 'two moves for one line');
  // one that opens under the band takes its place when it is seen, not before
  assert.deepEqual(step({ band: true, line: true }), home);
  assert.deepEqual(step({ band: false }), aside);
  // a card of the bar hides the line for as long as it is open (frontier.css, LP14-13): the home is free then, also under the band
  assert.deepEqual(step({ card: true }), home);
  assert.deepEqual(step({ band: true }), home);
});

test('no room at home for many turns (1024x768, long labels, the village bar open): a notice that comes and goes in the left corner does not push the pair aside', () => {
  // (the pair stands beside the left column then; that column is 322 px wide with the goal card alone and 360 px with a notice)
  const view = { w: 1024, h: 768 }, b = (l, t, r, bottom) => ({ l, t, r, b: bottom });
  const without = [b(0, 0, 1024, 52), b(464, 3, 560, 99), b(54, 66, 337, 98), b(12, 122, 322, 560), b(12, 562, 1012, 756)], note = b(12, 110, 360, 224), card = b(12, 232, 322, 560);
  const long = taken => deskPlace(view, taken, 88, 31, 213, 32), before = long(without), during = long([...without.filter(x => x.t !== 122), note, card]);
  assert.ok(before.trav && before.rel, 'both stand somewhere');
  assert.ok(before.trav.left > 12, `beside the column: ${JSON.stringify(before)}`);
  assert.deepEqual(during, before, 'the same place while the notice stands');
  // the notices' column: 12 px from the left, 348 px wide
  assert.match(readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8'), /\n\.feed \{ position: absolute;[^}]*width: min\(348px, calc\(100% - 2 \* var\(--edge\)\)\)/);
  assert.match(readFileSync(new URL('../demo/src/phonelayout.mjs', import.meta.url), 'utf8'), /feed\.style\.left = top \? 'auto' : '12px';/);
});

test('a turn ends: one notice goes and the next comes 0.2 s later; the pair does not go home between them', () => {
  // (recorded at 1024x768 EN, three notices up to y 110: home at 63.15 s, aside again at 63.39 s; at 87.28 s to (12,193) for 0.2 s)
  const gone = goneNotes(), view = { w: 1024, h: 768 }, b = (l, t, r, bottom) => ({ l, t, r, b: bottom });
  const rest = [b(0, 0, 1024, 52), b(464, 3, 560, 99), b(54, 66, 337, 98), b(12, 424, 322, 560), b(12, 562, 1012, 756)];
  const high = [b(12, 110, 360, 224), b(12, 232, 360, 294), b(12, 302, 360, 416)], low = [b(12, 232, 360, 294), b(12, 302, 360, 416)];
  const at = (notes, now) => deskPlace(view, [...rest, ...notes, ...gone(notes, now)], 88, 31, 111, 32).trav;
  const aside = at(high, 0), home = { left: 345, top: 67 };
  assert.notDeepEqual(aside, home, 'the highest notice lies on Relations\' place');
  assert.deepEqual(at(low, 200), aside, 'it has just gone: its place still counts');
  assert.deepEqual(at(high, 400), aside, 'the next one is there');
  assert.deepEqual(at(low, 1300), aside);
  assert.deepEqual(at(low, 1500), home, 'a second later none has come: home');
  assert.deepEqual(gone([], 9000), [], 'nothing is remembered for longer');
  // the page asks it in every pass, before it looks for a place, and looks again when the second is over
  const use = TRAV.indexOf("for (const b of gone([...doc.querySelectorAll('#feed > *')].filter(seen).map(box), Date.now())) { taken.push(b); loop.wakeIn(b.until - Date.now()); }");
  assert.ok(use > TRAV.indexOf('    const taken = [...doc.querySelectorAll(HUD)]') && use < TRAV.indexOf('    const low = Math.min(innerHeight, ...taken'), 'after `taken`, before the first place is asked');
});
