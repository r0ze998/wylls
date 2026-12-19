// fix-rpe (rec-path-effects Q-RPE-4, inbox 2026-12-08-0628): the walletless demo's unexplored marker — its standard and its
// "n/65" count, page markers over the map — covered the "Sehall · Town" name plate of the village beside it. The map's
// labels now step round the marker's box as round the HUD (the label pass's nudge, map/labelpass.mjs; the rule of #542), or are left out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FrontierMap } from '../../permutation-server/web/frontier/map/fmap.mjs';
import { createLabelPass } from '../../permutation-server/web/frontier/map/labelpass.mjs';
import { markerBox, MARKER_BOX } from '../demo/src/goalhud.mjs';

// a map with no page (nogoBoxes: nothing measured) and a canvas at client (10, 20)
function bareMap() {
  const m = Object.create(FrontierMap.prototype);
  m.canvas = { getBoundingClientRect: () => ({ left: 10, top: 20, right: 1450, bottom: 920, width: 1440, height: 900 }), ownerDocument: { querySelectorAll: () => [] } };
  m.size = () => ({ width: 1440, height: 900 });
  m.tick = () => {};
  m.project = (x, y) => ({ x, y });
  m.nogoFed = [];
  return m;
}

test('markerBox: the standard (40 × 40) and its count stand on the tile point, centred — its whole box', () => {
  const b = markerBox(500, 400);
  assert.deepEqual(b, { id: 'demo-marker', x: 500 - MARKER_BOX.w / 2, y: 400 - MARKER_BOX.h, width: MARKER_BOX.w, height: MARKER_BOX.h });
  assert.ok(MARKER_BOX.w >= 40 && MARKER_BOX.h >= 40 + 13, 'the 40 px standard and an 11 px count');
});

test('map.setMarks: the page\'s marks join the frame\'s no-go list in the map\'s own px, asked once a frame (they move with the camera)', () => {
  const m = bareMap();
  let asked = 0, at = { x: 500, y: 400 };
  m.setMarks(() => { asked++; return [markerBox(at.x, at.y)]; });
  const p1 = m.labelPass(1, true);
  assert.equal(asked, 1);
  const mk = p1.nogo.find(r => r.w === MARKER_BOX.w && r.h === MARKER_BOX.h);
  assert.deepEqual(mk, { x: 500 - 22 - 10, y: 400 - 55 - 20, w: 44, h: 55 }, 'client px less the canvas corner');
  at = { x: 520, y: 380 };
  const p2 = m.labelPass(1, true);
  assert.equal(asked, 2);
  assert.ok(p2.nogo.some(r => r.x === 520 - 22 - 10 && r.y === 380 - 55 - 20), 'the next frame: where it stands now');
  // a flat pass (no screen) and no marks: nothing added; a mark function that throws: nothing, the map draws on
  assert.equal(m.labelPass(1, false).nogo.length, 0);
  m.setMarks(() => { throw new Error('gone'); });
  assert.doesNotThrow(() => m.labelPass(1, true));
  m.setMarks(null);
  assert.equal(m.labelPass(1, true).nogo.length, 0);
});

test('a town\'s name plate that stood on the marker slides out from under it (or is left out), never under it', () => {
  // the clip's frame (exploration.mp4 ~20 s): the plate's right end and the marker's standard on one spot
  const mark = markerBox(840, 445), nogo = [{ x: mark.x, y: mark.y, w: mark.width, h: mark.height }];
  const pass = createLabelPass({ nogo, zoom: 1, bounds: { w: 1600, h: 900 } });
  const plate = { x: 640, y: 400, w: 190, h: 28 };   // "Sehall · Town" plate round its anchor (735, 470)
  const mv = pass.place(735, 470, plate, { keep: false });
  assert.ok(mv, 'a place within reach');
  const moved = { x: plate.x + mv.dx, y: plate.y + mv.dy, w: plate.w, h: plate.h };
  const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  assert.ok(!hits(moved, nogo[0]), `plate ${JSON.stringify(moved)} clear of the marker ${JSON.stringify(nogo[0])}`);
  // without the marker in the list (main before fix-rpe) the plate stays on it
  const before = createLabelPass({ nogo: [], zoom: 1, bounds: { w: 1600, h: 900 } }).place(735, 470, plate, { keep: false });
  assert.deepEqual(before, { dx: 0, dy: 0 });
  assert.ok(hits(plate, nogo[0]), 'the clip\'s overlap is real in this model');
});

test('wiring: the demo card hands the marker\'s box to the map once it knows the map, from the map\'s own camera', () => {
  const src = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
  assert.match(src, /P\.draw = function \(\.\.\.a\) \{ if \(map !== this\) \{ map = this; this\.setMarks\?\.\(markerMarks\); \} return draw\.apply\(this, a\); \};/);
  assert.match(src, /function markerMarks\(\) \{\n    if \(!markerHex \|\| !map\) return null;\n    const w = project\(markerHex\.q, markerHex\.r\), sc = map\.project\(w\.x, w\.y\);/);
  // only while the standard is on screen (placeFlags' own test), and cleared with the flags
  assert.match(src, /if \(sc && Number\.isFinite\(sc\.x\) && sc\.x >= 0 && sc\.y >= 132 && sc\.x <= innerWidth && sc\.y <= innerHeight\) markerHex = h;\n      if \(markerHex\) out\.push\(`<div class="demo-castle demo-marker"/);
  assert.match(src, /\{ markerHex = null; if \(flagsHtml\) \{ flags\.innerHTML = ''; flagsHtml = ''; \} return; \}/);
});
