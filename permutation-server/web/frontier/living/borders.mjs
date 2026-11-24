// The nations' borders by their stances (workstream 07, living/): WHICH lines stand for which records, and where they
// run. No canvas and no page here: the painter is living/afar.mjs (paintBorders).
//
// Two public records make a border, and nothing else does (the viewer's survey is never asked: where a nation's land
// lies and what the nations have declared of each other is public):
//   - the land: the nation that holds each Province's keep (`control` of the rings' overviews, /h/control);
//   - the stances: the nations' 6 × 6 table (/h/nations.json) — row N: what nation N has declared of each other
//     nation: war, passage, alliance. A stance has a direction: what A has declared of B, and what B has of A.
// A world without the first has no land to draw a rim of; a table the page has not read is not war — it is not
// known, and no line is drawn of it. (A herald that has no table YET is another matter: by the rules a fresh
// season's stances are all war — permutation-rules structure.rs —, the page stands that table up itself —
// controller.mjs s1Fresh —, and its lines are drawn.)
//
// What is drawn (the owner's direction of 2026-11-24, FARVIEW.ja.md 5-2): round the land of every nation but the
// viewer's own, just inside its rim, lines about that nation and the viewer's. Every line speaks of the VIEWER'S
// nation and that one — never of two other nations —, all round that nation's land, its coasts too:
//   - the outer of two, in that nation's colour: what THAT nation has declared of the viewer's (its palisades
//     stop the viewer's hosts or let them by, its towers watch them or do not);
//   - the inner, in the colour of the viewer's nation: what the viewer's nation has declared of that one.
// War is a line with teeth (the outer line's point out of the land, the inner line's into it: both at war is a saw),
// passage a dotted line, alliance a plain line (both allied: a double line).
// Where the two nations let each other pass — the state in which nothing is at stake — ONE dotted line says both:
// two rows of dots round every land at peace were as loud as a war (the photographs of 2026-11-24, and the
// independent check of that day). `two`: both lines always. `one`: a single line of the harsher of the two stances
// (the other ways to draw it: FARVIEW.ja.md 8, number 7).
// The lines and the points of their teeth lie INSIDE the land they speak of (a tooth is no higher than its line is
// deep), so where two such lands meet each has its own on its own side. (From very far off — under zoom 0.04 — the
// lines of two lands that meet run within two or three px of each other: nothing here keeps those apart.)
//
// A line's sizes are screen px, and a land is made of tiles that shrink with the zoom: the rules below keep a line
// whole at any zoom — no line deeper into the land than `deep` of a tile's radius (beyond 0.866 of it the corners of
// a Province's outline fold over), two lines too near to be told apart drawn as one, no two dots nearer than `gap`;
// and of the teeth: none on a side shorter than half a tile's edge, one to a side where two would each be narrower
// than `foot`, and where a tile's edge itself is narrower than `foot` a tooth to every second side, every third… —
// such a tooth is as wide as its side, narrower than `foot`. On the sample worlds (zoom 0.19 and up) the first is
// reached under zoom 0.22 (the inner line runs a little nearer the rim than its screen px say), and the inner
// line's sides at a Province's corners are short enough to carry one tooth, or none.
// (`foot` is kept by the count of teeth on a side, not by every tooth: a side between half an edge and a whole one
// long — a corner of a deep line — carries ONE tooth as wide as itself, and from about zoom 0.2 down some of those
// are a little narrower than `foot`: the independent check of 2026-11-24, the evening, measured 4.2 px at the
// narrowest, on 200 of 13,392 teeth between zoom 0.19 and 0.30.)
import { FLATTEN, RADIUS, SQRT3 } from '../../map.mjs';
import { PROVINCE_TILES, cellOf, tileHex } from '../fgeo.mjs';

/** A stance, as the nations' table has it. */
export const STANCE = Object.freeze({ war: 0, pass: 1, ally: 2 });
/** The kind of line a stance is drawn as. */
export const LINE_OF = Object.freeze(['teeth', 'dots', 'plain']);
/**
 * The lines' sizes, screen px on the plane the board is drawn from (the board is that plane flattened — map.mjs
 * FLATTEN —: what runs up and down the screen is that share of these): how far inside the land's rim the outer line (`theirs`) and the inner line
 * (`ours`) run — `one`: a single line —; a line's width and its pale halo's; a tooth's height; how many teeth and
 * dots a tile's edge has at the middle distance and on the world chart; a dot's size.
 * And what keeps a line whole at any zoom: `deep` — no line runs deeper into the land than this share of a tile's
 * radius; `apart` — two lines nearer to each other than this are drawn as one; `gap` — two dots are at least this
 * far apart; `foot` — two teeth share a side only where each has a foot this wide, and where a tile's edge itself is
 * narrower than this a tooth stands on every second side, every third… (`teethAt`, `teethOf`).
 */
export const BORDER = Object.freeze({ theirs: 3.6, ours: 7.6, one: 3.6, width: 1.5, halo: 3.4, tooth: 3.4, teeth: Object.freeze({ mid: 2, world: 1 }), dots: Object.freeze({ mid: 3, world: 2 }), dot: 2.3,
  deep: 0.8, apart: 2.5, gap: 4, foot: 5 });
/** How deep into its land a line of `px` screen px runs at `zoom`, plane px: never deeper than `BORDER.deep` of a tile's radius. */
export const depthOf = (px, zoom) => Math.min(px / zoom, RADIUS * BORDER.deep);
/** Whether the two lines of a border can be told apart at `zoom`. */
export const twoFit = zoom => (depthOf(BORDER.ours, zoom) - depthOf(BORDER.theirs, zoom)) * zoom >= BORDER.apart;
/** The teeth of a line at `zoom`: `{per (to a tile's edge), every (on every n-th edge)}` — `mid`: the middle distance. */
export function teethAt(zoom, mid) {
  const edge = RADIUS * zoom, most = mid ? BORDER.teeth.mid : BORDER.teeth.world;
  return { per: edge / most < BORDER.foot ? 1 : most, every: Math.max(1, Math.ceil(BORDER.foot / edge)) };
}
/** How far apart two dots of a dotted line are at `zoom`, plane px. */
export const dotGapAt = (zoom, mid) => Math.max(RADIUS / (mid ? BORDER.dots.mid : BORDER.dots.world), BORDER.gap / zoom);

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
 * The teeth of a line along a loop: `per` to each side of the loop — of every `every`-th side —, each a triangle
 * `[foot, point, foot]` whose feet are on the line and whose point is `h` plane px off it — `out`: to the left hand
 * of the walk (out of the land), else to the right (into it).
 * `short`: a side shorter than this (plane px) carries no tooth; `foot`: a side whose teeth would each have a foot
 * narrower than this carries one tooth, not `per`. (A line deep in the land has short sides at the corners of a
 * Province's outline — the two sides that meet there both turn the same way —: `per` teeth on such a side were
 * slivers under a px wide and a tooth high. The check of 2026-11-24's mending found them.)
 */
export function teethOf(loop, { per = 2, h = 4, out = true, every = 1, short = 0, foot = 0 } = {}) {
  const teeth = [], n = loop.length;
  for (let i = 0; i < n; i++) {
    if (every > 1 && i % every) continue;
    const a = loop[i], b = loop[(i + 1) % n], d = unit(a, b), len = Math.hypot(b.x - a.x, b.y - a.y), off = right(d), s = out ? -h : h;
    if (len < short) continue;
    const count = per > 1 && len / per < foot ? 1 : per;
    for (let j = 0; j < count; j++) {
      const t0 = j / count, t1 = (j + 1) / count, tm = (t0 + t1) / 2;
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
 * The lines of one border, as the painter is to draw them: `[{of ('theirs' | 'ours' | 'both' | 'one'), stance, kind
 * ('teeth' | 'dots' | 'plain'), inset (screen px inside the land's rim), out (its teeth point out of the land), by
 * (the nation whose stance it is: its colour)}]`.
 *   - two, the outer (`theirs`) first; but where each lets the other pass, ONE dotted line (`both`), in the colour
 *     of the nation whose land it is;
 *   - `how` 'two': the two lines always; 'one': a single line (`one`) — the harsher of the two lines AS ITSELF: with
 *     the colour and the teeth of the line it is (that nation's colour and teeth out of the land where that nation's
 *     stance is the harsher, or the two are the same; the viewer's nation's colour and teeth into the land where the
 *     viewer's is). So a war that only the viewer's nation has declared is not drawn as one that nation declared
 *     (until the check of 2026-11-24's mending the single line was always in that nation's colour, teeth out: the
 *     sign of "they declared it");
 *   - `fit` false — the two lines cannot be told apart at this zoom (`twoFit`) —: that single line, whatever `how`.
 */
export function linesOf(border, viewer, { how = '', fit = true } = {}) {
  const theirs = { of: 'theirs', stance: border.theirs, kind: LINE_OF[border.theirs], inset: BORDER.theirs, out: true, by: border.nation };
  const ours = { of: 'ours', stance: border.ours, kind: LINE_OF[border.ours], inset: BORDER.ours, out: false, by: viewer };
  if (how === 'one' || !fit) return [{ ...(border.ours < border.theirs ? ours : theirs), of: 'one', inset: BORDER.one }];
  if (how !== 'two' && border.theirs === STANCE.pass && border.ours === STANCE.pass) return [{ of: 'both', stance: STANCE.pass, kind: LINE_OF[STANCE.pass], inset: BORDER.one, out: true, by: border.nation }];
  return [theirs, ours];
}
