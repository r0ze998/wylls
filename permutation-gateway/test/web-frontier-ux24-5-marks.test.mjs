// ㉔-5 識別 (owner 11-30: "nation identity uses a crest / flag / mark plus edge, not fill colour alone"; done-check: six
// nations side by side and a grayscale check). Measured on main f75930ade (reports/ux24-5-marks.md): a host's pill told
// its nation by its colour alone — two foes' pills were the same picture in grayscale. The pill now carries the
// nation's sigil (the plate's and the banner's six shapes) at its left end. Key-free: canvas recording only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pillSize, unitPill, pillSigil, PILL_SIGIL_W } from '../../permutation-server/web/frontier/people/units.mjs';
import { FACTION_FILL, FACTION_ON } from '../../permutation-server/web/frontier/people/avatar.mjs';
import { contrast } from '../../permutation-server/web/frontier/palette.mjs';

function recorder() {
  const calls = [];
  const state = { font: '', fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1 };
  const g = new Proxy(state, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return s => ({ width: String(s).length * 8 });
      return (...a) => { calls.push({ fn: k, fill: t.fillStyle, a }); return undefined; };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return { g, calls };
}
/** The path filled in `fill`: its calls between the beginPath before that fill and the fill ("arc", "moveTo lineTo…"). */
const pathFilled = (calls, fill) => {
  const i = calls.findIndex(c => c.fn === 'fill' && c.fill === fill);
  if (i < 0) return null;
  let j = i; while (j > 0 && calls[j].fn !== 'beginPath') j--;
  return calls.slice(j + 1, i).filter(c => ['arc', 'moveTo', 'lineTo', 'closePath'].includes(c.fn));
};
// the shape alone, with no colour, about the disc's centre: what a grayscale viewer has (an arc by its radius, a
// polygon by its corners; a square and a diamond have the same four calls and different corners)
const shapeOf = (path, cx, cy) => path.map(c => (c.fn === 'arc' ? `arc r${c.a[2].toFixed(1)}` : c.fn === 'closePath' ? 'z' : `${(c.a[0] - cx).toFixed(1)},${(c.a[1] - cy).toFixed(1)}`)).join(' ');

test('a pill makes room for its nation’s sigil (15 px at scale 1), and only for a nation', () => {
  const { g } = recorder();
  const bare = pillSize(g, 1, { troops: 250 }).w;
  for (let f = 0; f < 6; f++) assert.equal(pillSize(g, 1, { troops: 250, faction: f }).w - bare, PILL_SIGIL_W, `nation ${f}`);
  assert.equal(PILL_SIGIL_W, 15);
  for (const f of [6, -1, null, undefined, 1.5]) assert.equal(pillSize(g, 1, { troops: 250, faction: f }).w, bare, `no sigil for ${f}`);
  assert.equal(pillSize(g, 2, { troops: 250, faction: 3 }).w - pillSize(g, 2, { troops: 250 }).w, 30, 'screen sized by k');
  // the relation mark's room (㉔-3) is still its own 17 px on top
  assert.equal(pillSize(g, 1, { troops: 250, faction: 3, rel: 'hostile' }).w - pillSize(g, 1, { troops: 250, faction: 3 }).w, 17);
});

test('the pill PAINTS the sigil: a disc in the nation’s colour, then the nation’s shape in its on-colour', () => {
  const shapes = [];
  for (let f = 0; f < 6; f++) {
    const r = recorder();
    const box = unitPill(r.g, 200, 200, 1, { faction: f, troops: 250, rel: 'hostile' });
    const disc = pathFilled(r.calls, FACTION_FILL[f]);
    assert.ok(disc && disc.length === 1 && disc[0].fn === 'arc', `nation ${f}: a disc in its fill colour`);
    const [cx, cy, rad] = disc[0].a;
    assert.ok(cx - rad >= box.x && cx + rad <= box.x + box.w && cy - rad >= box.y && cy + rad <= box.y + box.h, `nation ${f}: the disc is inside the pill`);
    assert.ok(rad * 2 >= 12, `nation ${f}: the disc is at least 12 px across (${rad * 2})`);
    const shape = pathFilled(r.calls, FACTION_ON[f]);
    assert.ok(shape && shape.length > 0, `nation ${f}: its shape in its on-colour`);
    // the number does not start under the sigil
    const text = r.calls.find(c => c.fn === 'fillText');
    assert.ok(text.a[1] >= cx + rad, `nation ${f}: the number starts after the sigil (${text.a[1]} ≥ ${cx + rad})`);
    assert.ok(box.w === pillSize(r.g, 1, { faction: f, troops: 250, rel: 'hostile' }).w, 'the painted box is the measured one');
    shapes.push(shapeOf(shape, cx, cy));
  }
  assert.equal(new Set(shapes).size, 6, `six different shapes without colour: ${shapes.join(' | ')}`);
});

test('the six shapes are the plate’s: circle, triangle, square, diamond, cross, hexagon (corner counts)', () => {
  const corners = [];
  for (let f = 0; f < 6; f++) {
    const r = recorder();
    assert.equal(pillSigil(r.g, f, 50, 50, 6.5, 1), true);
    const shape = pathFilled(r.calls, FACTION_ON[f]);
    corners.push(shape.some(c => c.fn === 'arc') ? 0 : shape.filter(c => c.fn === 'moveTo' || c.fn === 'lineTo').length);
  }
  assert.deepEqual(corners, [0, 3, 4, 4, 12, 6]);
  // (square and diamond both have four corners: the square's sides are level, the diamond stands on a point)
  const pts = f => { const r = recorder(); pillSigil(r.g, f, 0, 0, 10, 1); return pathFilled(r.calls, FACTION_ON[f]).filter(c => c.fn !== 'closePath').map(c => c.a); };
  assert.ok(pts(2).every(([x, y]) => Math.abs(Math.abs(x) - Math.abs(y)) < 1e-9), 'square: corners on the diagonals');
  assert.ok(pts(3).every(([x, y]) => Math.abs(x) < 1e-9 || Math.abs(y) < 1e-9), 'diamond: corners on the axes');
});

test('the shape reads on its disc (non-text contrast ≥ 3:1, WCAG 2.2 1.4.11)', () => {
  for (let f = 0; f < 6; f++) assert.ok(contrast(FACTION_ON[f], FACTION_FILL[f]) >= 3, `nation ${f}: ${contrast(FACTION_ON[f], FACTION_FILL[f]).toFixed(2)}`);
});

test('a status mark and the sigil stand side by side (the status first), and a pill with no nation is as before', () => {
  const r = recorder();
  unitPill(r.g, 200, 200, 1, { faction: 4, troops: 250, status: 'march' });
  const status = pathFilled(r.calls, '#2f6b8f'), sig = pathFilled(r.calls, FACTION_FILL[4]);
  assert.ok(status && sig);
  assert.ok(sig[0].a[0] - sig[0].a[2] >= status[0].a[0] + status[0].a[2], 'the sigil’s disc starts where the status mark ends');
  const n = recorder();
  const box = unitPill(n.g, 200, 200, 1, { faction: 6, troops: 250 });
  assert.equal(box.w, pillSize(n.g, 1, { troops: 250 }).w);
  assert.equal(pillSigil(n.g, 6, 0, 0, 6), false);
  assert.equal(n.calls.filter(c => c.fn === 'arc').length, 0, 'no disc on a pill with no nation');
});
