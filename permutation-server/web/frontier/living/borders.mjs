// The nations' borders by their stances (workstream 07, living/): WHICH lines stand for which records, and where they
// run. No canvas and no page here: the painter is living/afar.mjs (paintBorders).
//
// Two public records make a border, and nothing else does (the viewer's survey is never asked: where a nation's land
// lies and what the nations have declared of each other is public):
//   - the land: the nation that holds each Province's keep (`control` of the rings' overviews, /h/control);
//   - the stances: the nations' 6 × 6 table (/h/nations.json) — row N: what nation N has declared of each other
//     nation: war, passage, alliance. A stance has a direction: what A has declared of B, and what B has of A.
// A world without the first has no land to draw a rim of; a table that has not been read is not war — it is not
// known, and no line is drawn of it.
//
// What is drawn (the owner's direction of 2026-11-24, FARVIEW.ja.md 5-2): round the land of every nation but the
// viewer's own, just inside its rim, TWO lines about that nation and the viewer's:
//   - the outer of the two, in that nation's colour: what THAT nation has declared of the viewer's (its palisades
//     stop the viewer's hosts or let them by, its towers watch them or do not);
//   - the inner, in the colour of the viewer's nation: what the viewer's nation has declared of that one.
// War is a line with teeth (the outer line's point out of the land, the inner line's into it: both at war is a saw),
// passage a dotted line, alliance a plain line (both allied: a double line). `one`: a single line instead, of the
// harsher of the two stances (the other way to draw it: FARVIEW.ja.md 8, number 7).
// Both lines lie INSIDE the land they speak of, so where two such lands meet each has its own pair on its own side.
import { FLATTEN, RADIUS, SQRT3 } from '../../map.mjs';
import { PROVINCE_TILES, cellOf, tileHex } from '../fgeo.mjs';

/** A stance, as the nations' table has it. */
export const STANCE = Object.freeze({ war: 0, pass: 1, ally: 2 });
/** The kind of line a stance is drawn as. */
export const LINE_OF = Object.freeze(['teeth', 'dots', 'plain']);
/**
 * The lines' sizes, screen px: how far inside the land's rim the outer line (`theirs`) and the inner line (`ours`)
 * run — `one`: the single line of the other way to draw it —; a line's width and its pale or dark halo's; a tooth's
 * height; how many teeth and dots a tile's edge has at the middle distance and on the world chart; a dot's size.
 */
export const BORDER = Object.freeze({ theirs: 2.6, ours: 6.6, one: 3.2, width: 1.5, halo: 3.4, tooth: 3.4, teeth: Object.freeze({ mid: 2, world: 1 }), dots: Object.freeze({ mid: 3, world: 2 }), dot: 2.3 });

/** The six neighbours of a tile, as steps of (q, r). */
const STEPS = Object.freeze([[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]);
/** A tile's middle on the plane the board is drawn from (before it is flattened): world px across, unflattened down. */
const plane = (q, r) => ({ x: SQRT3 * RADIUS * (q + r / 2), y: RADIUS * 1.5 * r });
/** A point of that plane as the board shows it. */
export const onBoard = p => ({ x: p.x, y: p.y * FLATTEN });
const cornerKey = p => `${Math.round(p.x * 64)},${Math.round(p.y * 64)}`;

const RIMS = new Map();
/**
 * The tile edges on the outline of Province (p, q): `[{a, b, to}]` — 54 of them, nine towards each of its six
 * neighbours; `a` and `b` the edge's ends on the plane, `to` the Province on its other side ("p,q"). An edge runs so
 * that, walking from `a` to `b`, the Province is on the right hand (the plane's y grows downward, as the screen's):
 * the edges of one outline follow each other end to end.
 */
export function provinceRim(p, q) {
  const k = `${p},${q}`;
  let rim = RIMS.get(k);
  if (rim) return rim;
  rim = [];
  for (let i = 0; i < PROVINCE_TILES; i++) {
    const h = tileHex(p, q, i);
    for (const [dq, dr] of STEPS) {
      const n = cellOf(h.q + dq, h.r + dr);
      if (n.p === p && n.q === q) continue;
      // (the edge between two tiles lies across the line from one middle to the other, half-way, half a radius to each side)
      const A = plane(h.q, h.r), B = plane(h.q + dq, h.r + dr), len = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / len, uy = (B.y - A.y) / len;
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, half = RADIUS / 2;
      rim.push(Object.freeze({ a: Object.freeze({ x: mx + uy * half, y: my - ux * half }), b: Object.freeze({ x: mx - uy * half, y: my + ux * half }), to: `${n.p},${n.q}` }));
    }
  }
  if (RIMS.size > 512) RIMS.clear();
  RIMS.set(k, Object.freeze(rim));
  return rim;
}

const LOOPS = new Map();
/**
 * The outline of a land — the Provinces `land` (`["p,q", …]`) — as closed loops of points on the plane: `[[{x, y},
 * …], …]`. Walking a loop, the land is on the right hand: the outline of a land with a hole in it has a second loop
 * round the hole, the land again on its right. A tile's corner is shared by three tiles, so an outline never
 * branches: every corner on it has one edge that ends there and one that begins.
 */
export function landLoops(land) {
  const list = [...new Set((land ?? []).map(String))].sort(), sig = list.join(' ');
  const kept = LOOPS.get(sig);
  if (kept) return kept;
  const inside = new Set(list), from = new Map();
  for (const k of list) {
    const [p, q] = k.split(',').map(Number);
    if (!Number.isInteger(p) || !Number.isInteger(q)) continue;
    for (const e of provinceRim(p, q)) if (!inside.has(e.to)) from.set(cornerKey(e.a), e);
  }
  const loops = [];
  while (from.size) {
    const loop = [];
    let e = from.values().next().value;
    while (e) { from.delete(cornerKey(e.a)); loop.push(e.a); e = from.get(cornerKey(e.b)) ?? null; }
    if (loop.length > 2) loops.push(Object.freeze(loop));
  }
  if (LOOPS.size > 64) LOOPS.clear();
  LOOPS.set(sig, Object.freeze(loops));
  return loops;
}

const unit = (a, b) => { const x = b.x - a.x, y = b.y - a.y, len = Math.hypot(x, y) || 1; return { x: x / len, y: y / len }; };
/** The hand a walker's right is on, of a walk along `d` (the plane's y grows downward). */
const right = d => ({ x: -d.y, y: d.x });
/**
 * A loop moved `d` plane px to its right hand — into the land it is the outline of —, its corners mitred: every
 * side of the new loop runs `d` from the side it was made of, and the loop stays closed.
 */
export function insetLoop(loop, d) {
  const n = loop.length;
  return loop.map((p, i) => {
    const n0 = right(unit(loop[(i + n - 1) % n], p)), n1 = right(unit(p, loop[(i + 1) % n])), k = d / (1 + n0.x * n1.x + n0.y * n1.y);
    return { x: p.x + (n0.x + n1.x) * k, y: p.y + (n0.y + n1.y) * k };
  });
}
/**
 * The teeth of a line along a loop: `per` to each side of the loop, each a triangle `[foot, point, foot]` whose feet
 * are on the line and whose point is `h` plane px off it — `out`: to the left hand of the walk (out of the land),
 * else to the right (into it).
 */
export function teethOf(loop, { per = 2, h = 4, out = true } = {}) {
  const teeth = [], n = loop.length;
  for (let i = 0; i < n; i++) {
    const a = loop[i], b = loop[(i + 1) % n], d = unit(a, b), len = Math.hypot(b.x - a.x, b.y - a.y), off = right(d), s = out ? -h : h;
    for (let j = 0; j < per; j++) {
      const t0 = j / per, t1 = (j + 1) / per, tm = (t0 + t1) / 2;
      teeth.push([{ x: a.x + d.x * len * t0, y: a.y + d.y * len * t0 }, { x: a.x + d.x * len * tm + off.x * s, y: a.y + d.y * len * tm + off.y * s }, { x: a.x + d.x * len * t1, y: a.y + d.y * len * t1 }]);
    }
  }
  return teeth;
}

/** What a nations' table says nation `n` has declared of nation `f`: 0, 1 or 2 — or null where the table is no table, or says nothing there. */
export function stanceIn(stances, n, f) {
  if (!stances || !Number.isInteger(n) || !Number.isInteger(f) || n < 0 || n > 5 || f < 0 || f > 5) return null;
  const v = Array.isArray(stances[0]) ? stances[n]?.[f] : stances[n * 6 + f];
  return v === 0 || v === 1 || v === 2 ? v : null;
}
/**
 * The borders the records give, for a viewer of nation `viewer`: one for every other nation that holds land —
 * `[{nation, theirs, ours, land: ["p,q", …]}]`, by nation; `theirs`: what that nation has declared of the viewer's,
 * `ours`: what the viewer's has of it. `provinces`: the rings' overviews' records (`[{p, q, control}]`: 0 to 5 a
 * nation; anything else is nobody's land); `stances`: the nations' table, or nothing while it is not read.
 * None at all: for a viewer of no nation, with no table read, and of a nation the table says nothing whole of.
 */
export function bordersOf(provinces, stances, viewer) {
  if (!Number.isInteger(viewer) || viewer < 0 || viewer > 5) return [];
  const lands = new Map();
  for (const r of provinces ?? []) {
    const c = r?.control;
    if (!Number.isInteger(c) || c < 0 || c > 5 || c === viewer || !Number.isInteger(r.p) || !Number.isInteger(r.q)) continue;
    if (!lands.has(c)) lands.set(c, new Set());
    lands.get(c).add(`${r.p},${r.q}`);
  }
  const out = [];
  for (const nation of [...lands.keys()].sort((a, b) => a - b)) {
    const theirs = stanceIn(stances, nation, viewer), ours = stanceIn(stances, viewer, nation);
    if (theirs === null || ours === null) continue;
    out.push({ nation, theirs, ours, land: [...lands.get(nation)].sort() });
  }
  return out;
}
/**
 * The lines of one border, as the painter is to draw them: `[{of ('theirs' | 'ours' | 'one'), stance, kind ('teeth'
 * | 'dots' | 'plain'), inset (screen px inside the land's rim), out (its teeth point out of the land), by (the nation
 * whose stance it is: its colour)}]` — two, the outer first; `one`: a single line, of the harsher of the two stances,
 * in the colour of the nation whose land it is.
 */
export function linesOf(border, viewer, { one = false } = {}) {
  if (one) { const stance = Math.min(border.theirs, border.ours); return [{ of: 'one', stance, kind: LINE_OF[stance], inset: BORDER.one, out: true, by: border.nation }]; }
  return [
    { of: 'theirs', stance: border.theirs, kind: LINE_OF[border.theirs], inset: BORDER.theirs, out: true, by: border.nation },
    { of: 'ours', stance: border.ours, kind: LINE_OF[border.ours], inset: BORDER.ours, out: false, by: viewer },
  ];
}
