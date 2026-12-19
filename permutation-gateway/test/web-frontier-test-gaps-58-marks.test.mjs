// test-gaps-58: breaks of #558 (ux24-5-marks, a host's pill carries its nation's sigil) that the PR's own test let
// through (evidence/test-gaps-58/table.md): the sigil at zoom (k ≠ 1), the shape kept inside its disc, the disc's
// light rim, the canvas state left as it was, a missing canvas, and the two callers that measure and paint pills
// (people/units.mjs placePills, map/plates.mjs paintPlates) giving the sigil its room. Key-free: canvas recording only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pillSize, unitPill, pillSigil, placePills, PILL_SIGIL_W } from '../../permutation-server/web/frontier/people/units.mjs';
import { FACTION_FILL, FACTION_ON } from '../../permutation-server/web/frontier/people/avatar.mjs';
import { paintPlates } from '../../permutation-server/web/frontier/map/plates.mjs';
import { OPEN_PASS } from '../../permutation-server/web/frontier/map/labelpass.mjs';

// a recording canvas with a real save/restore stack: each call keeps the state it was made in
function recorder() {
  const calls = [];
  let st = { font: '', fillStyle: '#000', strokeStyle: '#000', globalAlpha: 1, lineWidth: 1, textAlign: 'start', textBaseline: 'alphabetic' };
  const stack = [];
  const own = {
    save: () => { stack.push({ ...st }); calls.push({ fn: 'save', ...st, a: [] }); },
    restore: () => { if (stack.length) st = stack.pop(); calls.push({ fn: 'restore', ...st, a: [] }); },
    measureText: s => ({ width: String(s).length * 8 }),
  };
  const g = new Proxy({}, {
    get(_t, k) {
      if (k in own) return own[k];
      if (k in st) return st[k];
      if (k === 'canvas') return { width: 800, height: 600 };
      return (...a) => { calls.push({ fn: k, ...st, a }); return undefined; };
    },
    set(_t, k, v) { st[k] = v; return true; },
  });
  return { g, calls, state: () => ({ ...st }), depth: () => stack.length };
}
const discOf = (calls, f) => {
  const i = calls.findIndex(c => c.fn === 'fill' && c.fillStyle === FACTION_FILL[f]);
  if (i < 0) return null;
  let j = i; while (j > 0 && calls[j].fn !== 'beginPath') j--;
  const arc = calls.slice(j, i).find(c => c.fn === 'arc');
  return arc ? { x: arc.a[0], y: arc.a[1], r: arc.a[2], at: i } : null;
};
const shapeOf = (calls, f) => {
  const i = calls.findIndex(c => c.fn === 'fill' && c.fillStyle === FACTION_ON[f]);
  let j = i; while (j > 0 && calls[j].fn !== 'beginPath') j--;
  return calls.slice(j + 1, i).filter(c => c.fn === 'arc' || c.fn === 'moveTo' || c.fn === 'lineTo');
};

test('at zoom (k = 2) the pill is measured and painted with the sigil’s room, disc and place all scaled', () => {
  for (const status of [null, 'march']) {
    const r = recorder();
    const box = unitPill(r.g, 300, 300, 2, { faction: 2, troops: 250, status });
    assert.equal(box.w, pillSize(r.g, 2, { faction: 2, troops: 250, status }).w, 'the painted box is the measured one');
    assert.equal(box.w - pillSize(r.g, 2, { troops: 250, status }).w, PILL_SIGIL_W * 2);
    const d = discOf(r.calls, 2);
    assert.equal(d.r, 6.5 * 2, 'the disc is screen sized');
    assert.equal(d.x, box.x + (status ? 12 * 2 : 0) + 9.5 * 2, 'its centre too');
    const text = r.calls.find(c => c.fn === 'fillText');
    assert.ok(text.a[1] >= d.x + d.r, 'the number after the disc');
    const rim = r.calls.find((c, i) => i > d.at && c.fn === 'stroke');
    assert.equal(rim.lineWidth, 2, 'the rim line is screen sized');
  }
});

test('the disc has a light rim, and the shape stands inside the disc for every nation', () => {
  for (let f = 0; f < 6; f++) {
    const r = recorder();
    assert.equal(pillSigil(r.g, f, 40, 40, 10, 1), true);
    const d = discOf(r.calls, f);
    const rim = r.calls.find((c, i) => i > d.at && c.fn === 'stroke');
    assert.ok(rim, `nation ${f}: the disc is outlined`);
    assert.equal(rim.strokeStyle, 'rgba(255,250,240,.8)');
    assert.equal(rim.lineWidth, 1);
    for (const c of shapeOf(r.calls, f)) {
      if (c.fn === 'arc') assert.ok(c.a[2] < d.r * 0.8, `nation ${f}: the circle (${c.a[2]}) is well inside the disc (${d.r})`);
      else assert.ok(Math.hypot(c.a[0] - d.x, c.a[1] - d.y) < d.r * 0.8, `nation ${f}: corner ${c.a} inside the disc`);
    }
  }
});

test('pillSigil leaves the canvas as it found it (save … restore), and draws nothing without a canvas', () => {
  for (let f = 0; f < 6; f++) {
    const r = recorder();
    r.g.fillStyle = '#123456'; r.g.strokeStyle = '#654321'; r.g.lineWidth = 3;
    const before = r.state();
    pillSigil(r.g, f, 0, 0, 6.5, 2);
    assert.deepEqual(r.state(), before, `nation ${f}`);
    assert.equal(r.depth(), 0, 'balanced');
    assert.equal(r.calls[0].fn, 'save', 'saved before anything is set');
  }
  assert.equal(pillSigil(null, 0, 0, 0, 6), false);
  assert.equal(pillSigil(undefined, 3, 0, 0, 6), false);
  assert.equal(pillSigil({}, 3, 0, 0, 6), false, 'not a canvas');
});

test('placePills: the box a pill takes is the painted pill’s, sigil included, and the painted pill carries the sigil', () => {
  const r = recorder();
  const taken = placePills(r.g, [{ tok: { x: 100, y: 200, faction: 4, troops: 250 }, s: 20 }], 1, 0);
  const d = discOf(r.calls, 4);
  assert.ok(d, 'the sigil is painted');
  const bg = r.calls.filter(c => c.fn === 'roundRect').map(c => c.a[2]);
  assert.equal(taken[0].w, pillSize(r.g, 1, { faction: 4, troops: 250 }).w);
  assert.ok(bg.includes(taken[0].w), `painted width ${bg} = taken ${taken[0].w}`);
});

test('paintPlates: a host afield is placed by its measured box with the sigil’s room, and painted with the sigil', () => {
  for (const own of [false, true]) {
    const placed = [];
    const pass = { ...OPEN_PASS, place: (x, y, b, o) => { placed.push(b); return { dx: 0, dy: 0 }; } };
    const r = recorder();
    const tok = { x: 400, y: 300, p: 2, q: 0, tile: 30, faction: 3, troops: 250, own };
    paintPlates(r.g, { pills: [{ tok, s: 29 }], zoom: 1, pass, viewer: own ? { faction: 3 } : { faction: 0 } });
    assert.equal(placed.length, 1);
    const d = discOf(r.calls, 3);
    assert.ok(d, 'the sigil is painted');
    const bg = r.calls.filter(c => c.fn === 'roundRect').map(c => c.a[2]);
    assert.ok(bg.includes(placed[0].w), `own ${own}: painted width ${bg} = placed ${placed[0].w}`);
    assert.ok(d.x - d.r >= placed[0].x && d.x + d.r <= placed[0].x + placed[0].w, 'the disc inside the placed box');
  }
});
