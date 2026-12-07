// The living map from afar — the armies (permutation-server/web/frontier/living/afar.mjs, and the hosts that stand as
// living/facts.mjs lists them for it): stepping back past the tile view, a host stays on the tile it stands on, as a
// flag in the form of the map's own flag of the tile view — another nation's with the map's own mark of how it
// stands to the viewer's —; the viewer's own march keeps its road; and nothing is told of a host on a tile the viewer
// does not see.
//
// What these tests hold:
//   - how a flag with its mark, a pennon, the road of the viewer's own march and its line are PAINTED (the calls,
//     with numbers written out here or taken from the board's own geometry — not from the painter);
//   - which hosts the page's records give (living/facts.mjs `standing`): the viewer's own, wherever they stand;
//     every other only where the viewer sees its tile — another nation's and the viewer's own nation's alike —; and
//     what the marks are read from (`relations`: the viewer the map's own marks take, the Provinces' public relations);
//   - a world with more hosts on unseen tiles paints the very same far pictures, call for call, wherever those
//     hosts are in their roster;
//   - one host, one mark: a flag, or its opened seal — never both, and never neither where one is due;
//   - another village's building going up: drawn only where its tile is in sight, in the colour of the nation that
//     holds the village;
//   - a mark that cannot be drawn is left out and told of: the marks after it are drawn as they are alone, and the
//     canvas is given back as it was taken;
//   - what the page hands its memory of fights (living/traces.mjs) — another's fight is told only while its tile is in
//     sight now —, that a fight on a tile the viewer does not see changes neither the cast nor the far picture, and
//     how a trace is PAINTED (a burst of ink; the viewer's own of gold);
//   - that no land is drawn or said from afar any more (the borders left the far views on 2026-12-07: FARVIEW-2.ja.md).
// What they do not hold: WHICH hosts make a flag, their order, their marks, their seats and their rows as rules
// (web-frontier-living-farflags.test.mjs, which the CI runs, holds those; here they are seen through the painter); how
// a flag LOOKS to a person (its colours are compared as values, its place as numbers); anything of the map's own far
// marks (map/fmap.mjs, map/sprites.mjs); and that the page calls these painters (the tests of the connection that
// calls them, living/index.mjs — a later unit's).
// (This file runs the page's own modules, among them some whose files name a key API — the wallet's and the seal's
// that the map's modules import —. The key-free CI job, scripts/ci/node-keyfree.sh, runs it with its guard where
// scripts/ci/node-key-reviewed.txt has a row for it, and leaves it out where scripts/ci/node-key-tests.txt lists it
// instead; alone, run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-afar.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RADIUS, project } from '../../permutation-server/web/map.mjs';
import { BELL_SECS } from '../../permutation-server/web/frontier/clock.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { PROVINCE_TILES } from '../../permutation-server/web/frontier/fgeo.mjs';
import { FACTION_COLORS } from '../../permutation-server/web/frontier/fi18n.mjs';
import { YOURS } from '../../permutation-server/web/frontier/map/chart.mjs';
import { marchTagText, paintActPip } from '../../permutation-server/web/frontier/map/hostmarks.mjs';
import { ownHostRows } from '../../permutation-server/web/frontier/map/board.mjs';
import { placePoint } from '../../permutation-server/web/frontier/map/opening.mjs';
import { NATION_ON } from '../../permutation-server/web/frontier/palette.mjs';
import { TILES, castOf } from '../../permutation-server/web/frontier/living/actors.mjs';
import { createLabelPass } from '../../permutation-server/web/frontier/map/labelpass.mjs';
import { paintS1Marks } from '../../permutation-server/web/frontier/map/s1marks.mjs';
import { loadOf, paintCartArt } from '../../permutation-server/web/frontier/map/structures.mjs';
import { standing } from '../../permutation-server/web/frontier/map/tilt.mjs';
import { paintBadge } from '../../permutation-server/web/frontier/people/activity.mjs';
import { FACTION_DARK, FACTION_FILL } from '../../permutation-server/web/frontier/people/avatar.mjs';
import { paintSeal } from '../../permutation-server/web/frontier/living/seal.mjs';
import { AFAR, BURST, FAR_WORDS, FLAG, FLAG_KEEPS, FLAG_ROWS, MARCH_AFAR, TRACE, farFlags, farMarkBoxes, flagBlocks, paintAfar, paintFarFlags, paintFarWords, shareOn, warningBoxes } from '../../permutation-server/web/frontier/living/afar.mjs';
import { paintRelationBadge, relationOf } from '../../permutation-server/web/frontier/map/relation.mjs';
import * as rules from '../../permutation-server/web/frontier/living/farflags.mjs';
import { SEEN_MAX_AGE, marchRecords, markFound, readFacts, viewerOf } from '../../permutation-server/web/frontier/living/facts.mjs';
import { SEAL_TAGS, cartText, marchPoint, sealText } from '../../permutation-server/web/frontier/living/paint.mjs';
import { createTraces } from '../../permutation-server/web/frontier/living/traces.mjs';

const fix = v => +Number(v).toFixed(6);
const GOLD = '#f3d58a', BRASS = '#c9a24a';
/** A gradient as the stand-in keeps it: its kind, the numbers it was made with, and its stops in the order they were added. */
class Gradient {
  constructor(kind, a) { this.kind = kind; this.a = a.map(v => (typeof v === 'number' ? fix(v) : v)); this.stops = []; }
  addColorStop(at, colour) { this.stops.push([fix(at), colour]); }
}
/**
 * A context that keeps every call with the look it was made under (what it fills and strokes with, the line's width
 * and dashes, the opacity, the face), as a canvas would hold them through `save` and `restore`; `depth()`: how many
 * `save`s have not been given back. `art`: it makes gradients as a canvas does, each kept with its stops (`Gradient`)
 * — the map's art (map/structures.mjs) paints only on a canvas that makes a linear one: on a stand-in without `art`
 * it draws nothing, and a radial gradient keeps nothing there.
 */
function recorder({ strict = false, art = false } = {}) {
  const calls = [], stack = [];
  // (`other`: with `strict`, every property set on the context that is none of the look's — how it is composed, a
  // shadow, … —, kept through `save` and `restore` as the look is and written into each call; without `strict` such a
  // property is dropped, as it always was here)
  let look = { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', dash: [], lineCap: 'butt', lineJoin: 'miter', textAlign: 'start', textBaseline: 'alphabetic', other: {} };
  const gradients = art ? { createRadialGradient: (...a) => new Gradient('radial', a), createLinearGradient: (...a) => new Gradient('linear', a) } : { createRadialGradient: () => ({ addColorStop() {} }) };
  const own = { calls, measureText: text => ({ width: String(text).length * 7 }), ...gradients,
    save() { stack.push({ ...look, dash: [...look.dash] }); }, restore() { if (stack.length) look = stack.pop(); }, depth: () => stack.length,
    setLineDash(d) { look.dash = [...d]; }, getLineDash: () => [...look.dash] };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : strict && Object.hasOwn(look.other, k) ? look.other[k] : typeof k === 'string' ? (...a) => { calls.push({ op: k, a, fill: look.fillStyle, stroke: look.strokeStyle, width: look.lineWidth, alpha: look.globalAlpha, font: look.font, dash: [...look.dash], cap: look.lineCap, join: look.lineJoin, align: look.textAlign, baseline: look.textBaseline, other: look.other }); } : undefined),
    set: (_, k, v) => { if (Object.hasOwn(look, k)) look[k] = v; else if (strict && typeof k === 'string') look.other = { ...look.other, [k]: v }; return true; },
  });
}
const texts = g => g.calls.filter(c => c.op === 'fillText').map(c => ({ text: c.a[0], x: fix(c.a[1]), y: fix(c.a[2]) }));
/**
 * Everything a picture inked, in the order it was inked: each fill and each stroke with the path it was made of (the
 * path-making calls since the last `beginPath`, with their numbers), its colour and its opacity — a stroke with its
 * width and its dashes too —, each text with where it is written, its colour, opacity, face and how it is aligned, each
 * filled rectangle with its place, size, colour and opacity. And what is no ink but changes one: any other call the
 * context was given (a transform, a clip, a rectangle cleared, a text stroked, …) is in the list as itself, with what
 * it was handed; a fill or a stroke that was handed anything, and how many things a text was handed (a fourth is the
 * width it is squeezed into), are said; and, of a context made `strict`, every other property that was set when a
 * call was made (`other`). Two pictures with the same list are the same picture as far as this stand-in can tell —
 * which is not as far as a canvas goes: it does not apply a transform or a clip, it lists them.
 */
const PATH_CALLS = new Set(['moveTo', 'lineTo', 'arc', 'ellipse', 'rect', 'roundRect', 'closePath', 'quadraticCurveTo', 'bezierCurveTo']);
const num = v => (typeof v === 'number' ? fix(v) : v);
function inks(g) {
  const out = [];
  let path = [];
  for (const c of g.calls) {
    const more = { ...(c.other && Object.keys(c.other).length ? { other: { ...c.other } } : {}) }, handed = c.a.length ? { with: c.a.map(num) } : {};
    if (c.op === 'beginPath') path = [];
    else if (PATH_CALLS.has(c.op)) path.push([c.op, ...c.a.map(num)]);
    else if (c.op === 'fill') out.push({ op: 'fill', colour: c.fill, alpha: fix(c.alpha), path: [...path], ...handed, ...more });
    else if (c.op === 'stroke') out.push({ op: 'stroke', colour: c.stroke, alpha: fix(c.alpha), width: fix(c.width), dash: c.dash.map(num), path: [...path], ...handed, ...more });
    else if (c.op === 'fillText') out.push({ op: 'text', text: c.a[0], x: fix(c.a[1]), y: fix(c.a[2]), handed: c.a.length, colour: c.fill, alpha: fix(c.alpha), font: c.font, align: c.align, baseline: c.baseline, ...more });
    else if (c.op === 'fillRect') out.push({ op: 'rect', x: fix(c.a[0]), y: fix(c.a[1]), w: fix(c.a[2]), h: fix(c.a[3]), colour: c.fill, alpha: fix(c.alpha), ...more });
    else out.push({ op: 'call', name: c.op, ...handed, ...more });
  }
  return out;
}
/** Every stroke made, with the colour, the width in screen px at `zoom`, and whether the line was dashed. */
const strokes = (g, zoom) => g.calls.filter(c => c.op === 'stroke').map(c => ({ colour: c.stroke, width: fix(c.width * zoom), dashed: c.dash.length > 0 }));
/** The points of the path that call number `i` (a stroke or a fill) inked: every `moveTo` and `lineTo` since the last `beginPath` before it. */
const pathOf = (g, i) => { let from = i; while (from > 0 && g.calls[from].op !== 'beginPath') from--; return g.calls.slice(from, i).filter(c => c.op === 'moveTo' || c.op === 'lineTo').map(c => ({ x: c.a[0], y: c.a[1] })); };
const near = (a, b, eps = 1e-6) => Math.hypot(a.x - b.x, a.y - b.y) <= eps;
/**
 * What a picture inked, in the numbers the far painters are written in: each fill and each stroke with the path it
 * was made of — every point in screen px from world point `o`, every size (a radius, a line's width, its dashes) in
 * screen px at `zoom`, to a thousandth of a px, an angle to a ten-thousandth —, its colour (a gradient: its kind,
 * where it was made, in the same numbers, and its stops) and its opacity; a stroke with its caps and joins. Any other
 * call is said by its name alone. (`calls`: a stand-in, or a part of the calls of one.)
 */
const r3 = v => +Number(v).toFixed(3) || 0, r4 = v => +Number(v).toFixed(4) || 0;
function screenInks({ calls }, zoom, o = { x: 0, y: 0 }) {
  const X = x => r3((x - o.x) * zoom), Y = y => r3((y - o.y) * zoom), L = v => r3(v * zoom);
  const step = ([op, ...a]) => (op === 'moveTo' || op === 'lineTo' ? [op, X(a[0]), Y(a[1])]
    : op === 'arc' ? [op, X(a[0]), Y(a[1]), L(a[2]), r4(a[3]), r4(a[4]), ...a.slice(5)]
    : op === 'ellipse' ? [op, X(a[0]), Y(a[1]), L(a[2]), L(a[3]), r4(a[4]), r4(a[5]), r4(a[6])]
    : [op, ...a.map(v => (typeof v === 'number' ? r3(v) : v))]);
  const paint = c => (!(c instanceof Gradient) ? c : { [c.kind]: c.kind === 'radial' ? [X(c.a[0]), Y(c.a[1]), L(c.a[2]), X(c.a[3]), Y(c.a[4]), L(c.a[5])] : [X(c.a[0]), Y(c.a[1]), X(c.a[2]), Y(c.a[3])], stops: c.stops });
  const out = [];
  let path = [];
  for (const c of calls) {
    if (c.op === 'beginPath') path = [];
    else if (PATH_CALLS.has(c.op)) path.push(step([c.op, ...c.a]));
    else if (c.op === 'fill') out.push({ fill: paint(c.fill), alpha: r3(c.alpha), path: [...path] });
    else if (c.op === 'stroke') out.push({ stroke: paint(c.stroke), alpha: r3(c.alpha), width: L(c.width), dash: c.dash.map(L), cap: c.cap, join: c.join, path: [...path] });
    else out.push({ call: c.op });
  }
  return out;
}
/** How a context looks when it is made — as a painter that is done gives it back, with nothing it saved left unrestored. */
const FRESH = Object.freeze({ fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', dash: [], lineCap: 'butt', lineJoin: 'miter', depth: 0 });
const lookOf = g => ({ fillStyle: g.fillStyle, strokeStyle: g.strokeStyle, lineWidth: g.lineWidth, globalAlpha: g.globalAlpha, font: g.font, dash: g.getLineDash(), lineCap: g.lineCap, lineJoin: g.lineJoin, depth: g.depth() });
/** A tilt that stands a figure up (map/tilt.mjs `standing` takes it): a picture made under it shows where a figure stood. */
const TILT = Object.freeze({ sh: 0.25, vs: 0.8 });

const NOW = 42 * BELL_SECS + 150, BELL = 42;
// (a survey that sees every tile: with none handed in, the cast shows nothing of another's — living/actors.mjs)
const base = { now: NOW, bell: BELL, turnShare: 0.25, genesisTs: 0, sight: () => 3 };
const AT = tile => ({ p: 2, q: 0, tile });
/** A host that stands, as living/facts.mjs lists it (its place in the order: its number, where none is said). */
const stands = (id, tile, more = {}) => ({ id, p: 2, q: 0, tile, faction: 2, unit: 0, troops: 400, stamina: 90, own: false, ready: false, home: false, garrison: false, forming: false, order: Number(id) || 0, ...more });
const mine = (id, tile, more = {}) => stands(id, tile, { faction: 0, own: true, stamina: 120, troops: 600, ...more });
const ROAD = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }];
/** The viewer's own that do not stand yet: one that forms (tile 9), one arrived and sealed (tile 30), one arrived, open, and waiting (tile 31). */
const waiting = () => castOf({ ...base,
  hosts: [{ id: '54', p: 2, q: 0, tile: 9, unit: 0, troops: 300, faction: 0, forming: true, fromBell: BELL + 1 }],
  marches: [
    { host: '52', unit: 0, troops: 300, hexes: ROAD, departBell: BELL - 2, arriveBell: BELL, arrived: true, open: false, dest: AT(30), faction: 0 },
    { host: '53', unit: 0, troops: 300, hexes: ROAD, departBell: BELL - 2, arriveBell: BELL, arrived: true, open: true, stage: 'revealing', dest: AT(31), faction: 0 },
  ] });

/** A departure of another nation, as living/facts.mjs lists one (its troops in thousandths, as the public log has them): `host` left tile `tile` of Province (2, 0) to arrive in turn `arriveBell`. */
const leaving = (host, tile, troops, arriveBell, more = {}) => ({ host: String(host), p: 2, q: 0, tile, faction: 2, troops: troops * 1000, arriveBell, ...more });
/** A picture `PIC.w` by `PIC.h` px that shows the world flat at `zoom`, its middle on world point `view`: where world point (x, y) is seen, px from the picture's corner. */
const PIC = Object.freeze({ w: 1200, h: 800 });
const flat = (view, zoom) => (x, y) => ({ x: (x - view.x) * zoom + PIC.w / 2, y: (y - view.y) * zoom + PIC.h / 2 });
/** The plates of a painting — every rounded box the map's tag painter made, world px. */
const plates = g => g.calls.filter(c => c.op === 'roundRect').map(c => ({ x: c.a[0], y: c.a[1], w: c.a[2], h: c.a[3] }));
const sourceOf = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('the painter\'s flags are the rules\' flags (living/farflags.mjs), each on the middle of its tile as the board has it', () => {
  assert.equal(FLAG, rules.FLAG); assert.equal(FLAG_ROWS, rules.FLAG_ROWS);
  assert.equal(TILES, PROVINCE_TILES, 'the cast\'s number of a Province\'s tiles is the page\'s own');
  const cast = castOf({ ...base, standing: [mine('21', 9), stands('32', 9), stands('35', 30, { forming: true }), stands('34', 20, { garrison: true })] });
  const flags = farFlags(cast);
  assert.deepEqual(flags, rules.flagsOf(cast, placePoint));
  assert.deepEqual(flags.map(f => [f.at.tile, f.own, f.state, f.i]), [[30, false, 'forming', 0], [9, true, null, 0], [9, false, null, 1]]);
  for (const f of flags) { const c = placePoint(f.at); assert.deepEqual([fix(f.x), fix(f.y)], [fix(c.x), fix(c.y)], 'at the middle of its tile'); }
  assert.deepEqual(farFlags([]), []); assert.deepEqual(farFlags(null), []);
});

test('at the middle distance a flag is written where the map\'s own flag stands: its figures at the tile\'s middle across, its top four screen px under it; the viewer\'s own has the gold rim, and the brass pip only when it can be ordered; one that does not stand yet is paler under a dashed rim', () => {
  for (const zoom of [0.42, 0.33]) {
    const k = 1 / zoom, c9 = placePoint(AT(9)), c7 = placePoint(AT(7)), c30 = placePoint(AT(30));
    const cast = castOf({ ...base, standing: [mine('21', 9, { ready: true }), stands('32', 9), stands('33', 9, { troops: 1300 }), mine('23', 7, { home: true, garrison: true, troops: 300, stamina: 20 }), stands('35', 30, { forming: true, troops: 12000, stamina: null })] });
    const g = recorder(), drawn = [], taken = [];
    const n = paintFarFlags(g, cast, { zoom, lod: 'province', drawn, pass: { block: (ax, ay, box) => taken.push({ ax: fix(ax), ay: fix(ay), x: fix(box.x), y: fix(box.y), w: fix(box.w), h: fix(box.h) }) } });
    assert.equal(n, 4);
    // (`shift`: a flag of more than one host has its figures five px to the left, for the dot that counts them)
    const w = FLAG.w * k, h = FLAG.h * k, mid = (c, i, drop, shift = 0) => ({ x: fix(c.x - w / 2 + i * (w + FLAG.gap * k) + w / 2 - shift * k), y: fix(c.y + drop * k + h / 2 + 0.5 * k) });
    // (two hosts of Cinder on one tile: their troops together)
    assert.deepEqual(texts(g), [
      { text: '⚔12k', ...mid(c30, 0, FLAG.drop) },
      { text: '⚔300', ...mid(c7, 0, FLAG.home) },
      { text: '⚔600', ...mid(c9, 0, FLAG.drop) },
      { text: '⚔1.7k', ...mid(c9, 1, FLAG.drop, 5) },
      { text: '2', x: fix(c9.x - w / 2 + (w + FLAG.gap * k) + w - k), y: fix(c9.y + FLAG.drop * k + 1.5 * k) },
    ], `zoom ${zoom}`);
    for (const c of g.calls.filter(x => x.op === 'fillText')) assert.equal(c.font, `700 ${FLAG.font * k}px system-ui, sans-serif`);
    // what is written: each flag's figures in its nation's "on" colour — the viewer's nation's and Cinder's are two
    // colours —, the number of a flag's hosts ivory in its dark dot
    assert.deepEqual(g.calls.filter(x => x.op === 'fillText').map(c => c.fill), [NATION_ON[2], NATION_ON[0], NATION_ON[0], NATION_ON[2], '#fffaf0'], `zoom ${zoom}`);
    assert.notEqual(NATION_ON[2], NATION_ON[0]);
    // the bodies: each in its nation's colour, on a dark back
    const bodies = g.calls.filter(c => c.op === 'roundRect');
    assert.equal(bodies.length, 8, 'a back and a body for each of four flags');
    const fills = g.calls.filter(c => c.op === 'fill').map(c => c.fill);
    assert.deepEqual(fills.filter(f => f === FACTION_COLORS[0]).length, 2); assert.deepEqual(fills.filter(f => f === FACTION_COLORS[2]).length, 2);
    // rims: the viewer's own two in gold, whole; the forming one dashed, in its nation's "on" colour; the standing host of another nation none
    assert.deepEqual(strokes(g, zoom), [{ colour: NATION_ON[2], width: 1.2, dashed: true }, { colour: GOLD, width: FLAG.rim, dashed: false }, { colour: GOLD, width: FLAG.rim, dashed: false }]);
    // the pip: one, by the flag of the host that can be ordered (the one at home is spent)
    assert.equal(fills.filter(f => f === BRASS).length, 1);
    // the stamina's bar: of each flag whose record says it — a track and what is left, in the colour of how much
    const bars = g.calls.filter(c => c.op === 'fillRect').map(c => ({ w: fix(c.a[2] * zoom), h: fix(c.a[3] * zoom), fill: c.fill }));
    assert.deepEqual(bars, [
      { w: FLAG.w, h: FLAG.bar, fill: 'rgba(255,255,255,.18)' }, { w: fix(FLAG.w * 20 / 120), h: FLAG.bar, fill: '#e0533d' },
      { w: FLAG.w, h: FLAG.bar, fill: 'rgba(255,255,255,.18)' }, { w: FLAG.w, h: FLAG.bar, fill: '#5fbf6a' },
      { w: FLAG.w, h: FLAG.bar, fill: 'rgba(255,255,255,.18)' }, { w: fix(FLAG.w * 90 / 120), h: FLAG.bar, fill: '#5fbf6a' },
    ], 'the forming host, whose stamina no record says, has no bar');
    // what the picture says it drew, and the room each flag takes in the frame's label pass
    assert.deepEqual(drawn.map(d => [d.part, d.form, d.at.tile, d.text, d.own, d.n, d.troops, d.ready, d.state]), [
      ['far:host', 'flag', 30, '⚔12k', false, 1, 12000, false, 'forming'], ['far:host', 'flag', 7, '⚔300', true, 1, 300, false, null],
      ['far:host', 'flag', 9, '⚔600', true, 1, 600, true, null], ['far:host', 'flag', 9, '⚔1.7k', false, 2, 1700, false, null]]);
    assert.deepEqual(taken.map(b => [b.w, b.h]), Array(4).fill([fix((FLAG.w + 2 * FLAG.back) * k), fix((FLAG.h + FLAG.foot) * k)]));
    assert.deepEqual(taken.map(b => [b.ax, b.ay]), [c30, c7, c9, c9].map(c => [fix(c.x), fix(c.y)]), 'each box belongs to its tile\'s middle');
    for (const [i, d] of drawn.entries()) assert.deepEqual([fix(d.x - FLAG.back * k), fix(d.y - FLAG.back * k)], [taken[i].x, taken[i].y]);
    // the order of a tile's flags is the roster's, as near: a host of Cinder that is before the viewer's own in it has the first seat
    const swapped = [];
    paintFarFlags(recorder(), castOf({ ...base, standing: [mine('21', 9, { order: 5 }), stands('32', 9, { troops: 200, order: 2 })] }), { zoom, lod: 'province', drawn: swapped });
    assert.deepEqual(swapped.map(d => [d.text, d.own, fix(d.x)]), [['⚔200', false, fix(c9.x - w / 2)], ['⚔600', true, fix(c9.x - w / 2 + w + FLAG.gap * k)]]);
    // the viewer's own that does not stand yet — forming, arrived and sealed, arrived and waiting —: its gold rim is
    // dashed and its body paler; no pip, and no bar (no record says the stamina of such a host)
    const gw = recorder(), dw = [];
    assert.equal(paintFarFlags(gw, waiting(), { zoom, lod: 'province', drawn: dw }), 3);
    // (two of these three tiles touch: the thin line that ties a row hung away is stroked too — not in gold)
    assert.deepEqual(strokes(gw, zoom).filter(s => s.colour === GOLD), Array(3).fill({ colour: GOLD, width: FLAG.rim, dashed: true }));
    assert.deepEqual(strokes(gw, zoom).filter(s => s.colour !== GOLD && s.dashed), []);
    assert.deepEqual(gw.calls.filter(c => c.op === 'fill' && c.fill === FACTION_COLORS[0]).map(c => fix(c.alpha)), [0.78, 0.78, 0.78]);
    assert.equal(gw.calls.filter(c => c.op === 'fill' && c.fill === BRASS).length, 0);
    assert.deepEqual(gw.calls.filter(c => c.op === 'fillRect'), []);
    assert.deepEqual(dw.map(d => [d.at.tile, d.state, d.text, d.own, d.ready]), [[30, 'sealed', '⚔300', true, false], [31, 'waiting', '⚔300', true, false], [9, 'forming', '⚔300', true, false]]);
    // (a body that stands is written whole)
    assert.deepEqual(g.calls.filter(c => c.op === 'fill' && c.fill === FACTION_COLORS[0]).map(c => fix(c.alpha)), [1, 1]);
  }
});

test('what is written on a far flag can be read on it: for each of the six nations the figures — and the dashed rim of a host that does not stand yet — are in that nation\'s "on" colour, the one the map\'s own flag writes with; the number of hosts stays ivory in its dark dot; a host of no nation is written in ivory on grey', () => {
  // (the contrast of two colours as WCAG counts it: 1 for the same colour, 21 for black on white)
  const lum = hex => { const [r, gr, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
  const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  assert.deepEqual([contrast('#000000', '#ffffff'), contrast('#777777', '#777777')].map(fix), [21, 1]);
  const zoom = 0.42, IVORY = '#fffaf0';
  assert.equal(NATION_ON.length, 6);
  for (let nation = 0; nation < 6; nation++) {
    const cast = castOf({ ...base, standing: [stands('41', 9, { faction: nation, troops: 500 }), stands('42', 9, { faction: nation, troops: 700 }), stands('43', 30, { faction: nation, forming: true, troops: 900, stamina: null })] });
    const g = recorder();
    assert.equal(paintFarFlags(g, cast, { zoom, lod: 'province' }), 2, `nation ${nation}: a flag of two hosts, and one that is forming`);
    assert.deepEqual(g.calls.filter(c => c.op === 'fillText').map(c => [c.a[0], c.fill]), [['⚔900', NATION_ON[nation]], ['⚔1.2k', NATION_ON[nation]], ['2', IVORY]], `nation ${nation}: what is written, and in what`);
    assert.deepEqual(strokes(g, zoom), [{ colour: NATION_ON[nation], width: 1.2, dashed: true }], `nation ${nation}: the forming host's rim`);
    // the body the figures are written on, and how far they stand out from it (ivory, which every far flag was written
    // in until the second merge of the main line, has 1.1 to 1 on the palest of these bodies)
    assert.deepEqual(g.calls.filter(c => c.op === 'fill').map(c => c.fill).filter(f => f !== '#1a1d22'), [FACTION_COLORS[nation], FACTION_COLORS[nation]], `nation ${nation}: two bodies in its colour`);
    const ratio = contrast(FACTION_COLORS[nation], NATION_ON[nation]);
    assert.ok(ratio >= 3, `nation ${nation}: ${NATION_ON[nation]} on ${FACTION_COLORS[nation]} has a contrast of ${ratio.toFixed(2)} to 1`);
  }
  // a host whose nation no record says — or says with a number that is no nation —: a grey flag, written in ivory
  for (const faction of [null, undefined, 6, -1]) {
    const g = recorder();
    assert.equal(paintFarFlags(g, castOf({ ...base, standing: [stands('44', 9, { faction }), stands('45', 30, { faction, forming: true, stamina: null })] }), { zoom, lod: 'province' }), 2);
    assert.deepEqual(g.calls.filter(c => c.op === 'fillText').map(c => c.fill), [IVORY, IVORY], `faction ${faction}`);
    assert.deepEqual(strokes(g, zoom), [{ colour: IVORY, width: 1.2, dashed: true }], `faction ${faction}`);
    assert.deepEqual(g.calls.filter(c => c.op === 'fill').map(c => c.fill).filter(f => f !== '#1a1d22'), ['#8a8f86', '#8a8f86'], `faction ${faction}`);
  }
  // the viewer's own that does not stand yet (here: one that forms) keeps its gold rim, dashed, whatever its nation's
  // "on" colour is; its figures are in that colour all the same
  for (const nation of [0, 4]) {
    const g = recorder();
    assert.equal(paintFarFlags(g, castOf({ ...base, hosts: [{ id: '54', p: 2, q: 0, tile: 9, unit: 0, troops: 300, faction: nation, forming: true, fromBell: BELL + 1 }] }), { zoom, lod: 'province' }), 1);
    assert.deepEqual(strokes(g, zoom), [{ colour: GOLD, width: FLAG.rim, dashed: true }], `nation ${nation}`);
    assert.deepEqual(g.calls.filter(c => c.op === 'fillText').map(c => [c.a[0], c.fill]), [['⚔300', NATION_ON[nation]]], `nation ${nation}`);
  }
  // Every kind of flag the rules make (living/farflags.mjs), for each nation and for no nation: what is written on it is
  // in the "on" colour whoever it is of and however it stands — the viewer's own or another's, one host or more,
  // standing or not yet, able to be ordered or not, at home or not, its troops said or not — and is written WHOLE, as
  // its back, its rim and its bar are: only the body of one that does not stand yet is paler. (Until the independent
  // check of this change the scenes above painted, of a nation whose "on" colour is not ivory, only a flag of two hosts
  // and one that forms: seven rewrites that wrote the commonest flags in ivory again, or left the paleness on, passed
  // every test. Its re-check found nine more that passed a table which read each kind of call by itself: the figures
  // written before the back, no dark disc or no dark back, dashes of another length, the pip elsewhere, the figures not
  // centred, a flag of three hosts or of a host at home in ivory. The table now holds the whole picture.)
  const forms = (more = {}) => ({ id: '54', p: 2, q: 0, tile: 9, unit: 0, troops: 300, forming: true, fromBell: BELL + 1, ...more });
  const arrived = (more = {}) => ({ host: '52', unit: 0, troops: 300, hexes: ROAD, departBell: BELL - 2, arriveBell: BELL, arrived: true, open: false, dest: AT(9), ...more });
  const kinds = nation => [
    ['another\'s host that stands', { standing: [stands('41', 9, { faction: nation, troops: 500 })] }, { text: '⚔500', body: 1, rim: null, bar: true }],
    ['two hosts of another that stand', { standing: [stands('41', 9, { faction: nation, troops: 500 }), stands('42', 9, { faction: nation, troops: 700 })] }, { text: '⚔1.2k', dot: '2', body: 1, rim: null, bar: true }],
    ['three hosts of another that stand', { standing: [stands('41', 9, { faction: nation, troops: 500 }), stands('42', 9, { faction: nation, troops: 700 }), stands('46', 9, { faction: nation, troops: 900 })] }, { text: '⚔2.1k', dot: '3', body: 1, rim: null, bar: true }],
    ['another\'s host that forms', { standing: [stands('43', 9, { faction: nation, forming: true, troops: 900, stamina: null })] }, { text: '⚔900', body: 0.78, rim: [NATION_ON[nation] ?? IVORY, 1.2, true], bar: false }],
    ['the viewer\'s own that stands and can be ordered', { standing: [mine('21', 9, { faction: nation, ready: true })] }, { text: '⚔600', body: 1, rim: [GOLD, FLAG.rim, false], pip: 1, bar: true }],
    ['the viewer\'s own that stands and cannot be ordered', { standing: [mine('21', 9, { faction: nation })] }, { text: '⚔600', body: 1, rim: [GOLD, FLAG.rim, false], bar: true }],
    ['the viewer\'s own at home, in its own village, spent', { standing: [mine('21', 9, { faction: nation, home: true, garrison: true, troops: 300, stamina: 20 })] }, { text: '⚔300', body: 1, rim: [GOLD, FLAG.rim, false], bar: true, st: 20, home: true }],
    ['the viewer\'s own that forms', { hosts: [forms({ faction: nation })] }, { text: '⚔300', body: 0.78, rim: [GOLD, FLAG.rim, true], bar: false }],
    ['the viewer\'s own that has arrived, its seal shut', { marches: [arrived({ faction: nation })] }, { text: '⚔300', body: 0.78, rim: [GOLD, FLAG.rim, true], bar: false }],
    ['the viewer\'s own that has arrived, its troops not said', { marches: [arrived({ faction: nation, troops: 0 })] }, { text: '⚔?', body: 0.78, rim: [GOLD, FLAG.rim, true], bar: false }],
  ];
  let painted = 0;
  for (const nation of [0, 1, 2, 3, 4, 5, null]) {
    const on = NATION_ON[nation] ?? IVORY, body = FACTION_COLORS[nation] ?? '#8a8f86';
    for (const [what, facts, want] of kinds(nation)) {
      const g = recorder({ strict: true }), said = `nation ${nation}, ${what}`;
      assert.equal(paintFarFlags(g, castOf({ ...base, ...facts }), { zoom, lod: 'province' }), 1, said);
      // The whole picture of the one flag, ink by ink and in its order, worked out here from the flag's sizes (FLAG: held
      // to the map's own flag in web-frontier-living-farflags.test.mjs) and from what this kind is: its dark back; its
      // body; its rim where it has one; its figures, centred; where it is of more hosts than one, their number in a dark
      // dot; the stamina's bar where a record says it; the pip of the tile view (map/hostmarks.mjs) at its near corner
      // where it can be ordered. Nothing else, and nothing in another order.
      const own = want.rim?.[0] === GOLD, n = want.dot ? Number(want.dot) : 1, stamina = want.bar ? want.st ?? (own ? 120 : 90) : null;
      const k = 1 / zoom, c = placePoint(AT(9)), w = FLAG.w * k, h = FLAG.h * k, x = c.x - w / 2, y = c.y + (want.home ? FLAG.home : FLAG.drop) * k;
      const face = { font: `700 ${FLAG.font * k}px system-ui, sans-serif`, align: 'center', baseline: 'middle', alpha: 1, handed: 3 };
      const plate = [['roundRect', fix(x), fix(y), fix(w), fix(h), fix(5 * k)]];
      const picture = [
        { op: 'fill', colour: '#1a1d22', alpha: 1, path: [['roundRect', fix(x - FLAG.back * k), fix(y - FLAG.back * k), fix(w + 2 * FLAG.back * k), fix(h + FLAG.foot * k), fix(6 * k)]] },
        { op: 'fill', colour: body, alpha: want.body, path: plate },
        ...(want.rim ? [{ op: 'stroke', colour: want.rim[0], alpha: 1, width: fix(want.rim[1] * k), dash: want.rim[2] ? [fix(3 * k), fix(2 * k)] : [], path: plate }] : []),
        { op: 'text', text: want.text, x: fix(x + w / 2 - (n > 1 ? 5 * k : 0)), y: fix(y + h / 2 + 0.5 * k), colour: on, ...face },
        ...(n > 1 ? [{ op: 'fill', colour: '#1a1d22', alpha: 1, path: [['arc', fix(x + w - k), fix(y + k), fix(8 * k), 0, fix(Math.PI * 2)]] }, { op: 'text', text: want.dot, x: fix(x + w - k), y: fix(y + 1.5 * k), colour: IVORY, ...face }] : []),
        ...(stamina !== null ? [{ op: 'rect', x: fix(x), y: fix(y + h + 1.5 * k), w: fix(w), h: fix(FLAG.bar * k), colour: 'rgba(255,255,255,.18)', alpha: 1 }, { op: 'rect', x: fix(x), y: fix(y + h + 1.5 * k), w: fix(w * stamina / 120), h: fix(FLAG.bar * k), colour: stamina < 40 ? '#e0533d' : stamina < 74 ? '#e0a83d' : '#5fbf6a', alpha: 1 }] : []),
        ...(want.pip ? (() => { const p = recorder({ strict: true }); paintActPip(p, x - k, y - k, k); return inks(p); })() : []),
      ];
      // (the context is one that keeps every property set on it, and the list has every call it was given: a flag that
      // is wiped off, moved, cut away, composed another way, shadowed, or whose figures are squeezed or stroked over is
      // another list. Until the last look of the independent check those seven passed: the stand-in kept none of it)
      assert.deepEqual(inks(g), picture, `${said}: the picture, ink by ink`);
      assert.equal(g.depth(), 0, `${said}: every save is given back`);
      painted++;
    }
  }
  assert.equal(painted, 70, 'ten kinds of flag for six nations and for none');
});

test('two tiles that lie side by side are closer than a flag is wide: a flag that would lie on another hangs a row lower or higher, under its own tile\'s middle across — no flag lies on a flag, and the viewer\'s own keep their places first', () => {
  // (seen on the sample world, 2026-11-24: the flag of a host at the gates lay on the flag of the hosts in the village)
  const boxesOf = (cast, zoom) => { const taken = [], drawn = []; paintFarFlags(recorder(), cast, { zoom, lod: 'province', drawn, pass: { block: (ax, ay, box) => taken.push({ ...box }) } }); return { taken, drawn }; };
  const lie = (a, b) => a.x < b.x + b.w - 1e-9 && a.x + a.w > b.x + 1e-9 && a.y < b.y + b.h - 1e-9 && a.y + a.h > b.y + 1e-9;
  for (const zoom of [0.45, 0.42, 0.36, 0.31]) {
    const k = 1 / zoom, pitch = (FLAG.h + FLAG.foot + 2) * k;
    // tiles 1 and 7 of a province lie side by side (the sample's scene: a host at the gates, two in the village)
    const pair = boxesOf(castOf({ ...base, standing: [mine('21', 1, { ready: true }), mine('22', 7, { home: true, garrison: true }), mine('23', 7, { home: true, garrison: true, troops: 100 })] }), zoom);
    assert.equal(pair.taken.length, 2);
    assert.equal(lie(pair.taken[0], pair.taken[1]), false, `zoom ${zoom}: the two flags do not lie on each other`);
    const [gate, home] = [pair.drawn.find(d => d.at.tile === 1), pair.drawn.find(d => d.at.tile === 7)];
    assert.equal(gate.row, undefined, 'the first placed keeps its own row');
    assert.equal(home.row, 1, 'the other hangs one row lower');
    assert.equal(fix(home.y), fix(placePoint(AT(7)).y + FLAG.home * k + pitch));
    assert.equal(fix(home.x), fix(placePoint(AT(7)).x - FLAG.w * k / 2), 'and is still under its own tile across');
    // a skirmish at the gates: five flags on three tiles that touch (two nations on two of them) — no two lie on each other
    const skirmish = [mine('21', 7, { home: true, garrison: true }), mine('22', 1), stands('61', 1), stands('62', 8, { faction: 4 }), stands('63', 8)];
    const all = boxesOf(castOf({ ...base, standing: skirmish }), zoom);
    assert.equal(all.taken.length, 5);
    for (let i = 0; i < all.taken.length; i++) for (let j = i + 1; j < all.taken.length; j++) assert.equal(lie(all.taken[i], all.taken[j]), false, `zoom ${zoom}: flags ${i} and ${j}`);
    // the flags of ONE tile stay side by side, in one row — two hosts that met on a tile are read as a pair —: on
    // tile 1 the viewer's own and Cinder's, on tile 8 Fjordal's and Cinder's: each pair a flag's width and the gap
    // apart, at one height, whatever row the tile's flags hang in
    for (const tile of [1, 8]) {
      const [a, b] = all.drawn.filter(d => d.at.tile === tile);
      assert.deepEqual([fix(b.x - a.x), fix(b.y - a.y), a.row, fix(a.x)], [fix((FLAG.w + FLAG.gap) * k), 0, b.row, fix(placePoint(AT(tile)).x - FLAG.w * k / 2)], `zoom ${zoom}, tile ${tile}`);
    }
    // a tile with a flag of the viewer's own is placed before a tile without, and of two such the one higher and
    // farther left first: tile 1 keeps its row, the village (tile 7) hangs one lower, tile 8 — which has none of
    // the viewer's own — two lower
    assert.deepEqual([1, 7, 8].map(tile => all.drawn.find(d => d.at.tile === tile).row ?? 0), [0, 1, 2], `zoom ${zoom}`);
    // a row that hangs away from its tile is tied to it by a thin line, with a dot on the tile: two rows hang away
    // here, each tied from its tile's middle to the row's near edge — its top, 2.5 screen px above where its flags' tops are
    const tied = recorder();
    paintFarFlags(tied, castOf({ ...base, standing: skirmish }), { zoom, lod: 'province' });
    const leads = tied.calls.map((c, i) => [c, i]).filter(([c, i]) => c.op === 'stroke' && tied.calls[i - 1]?.op === 'lineTo' && tied.calls[i - 2]?.op === 'moveTo' && tied.calls[i - 3]?.op === 'beginPath' && c.dash.length === 0)
      .map(([c, i]) => ({ width: fix(c.width * zoom), from: tied.calls[i - 2].a.map(fix), to: tied.calls[i - 1].a.map(fix) }));
    assert.deepEqual(leads.map(l => l.width), [2.8, 1.2, 2.8, 1.2], 'two thin lines, each dark under pale');
    for (const [n, tile, drop] of [[0, 7, FLAG.home], [2, 8, FLAG.drop]]) {
      const c = placePoint(AT(tile)), row = all.drawn.find(d => d.at.tile === tile).row;
      assert.deepEqual([leads[n].from, leads[n].to], [[fix(c.x), fix(c.y)], [fix(c.x), fix(c.y + (drop - FLAG.back) * k + row * pitch)]], `zoom ${zoom}: the line of tile ${tile}`);
      assert.deepEqual([leads[n + 1].from, leads[n + 1].to], [leads[n].from, leads[n].to]);
      assert.equal(tied.calls.filter(x => x.op === 'arc' && fix(x.a[0]) === fix(c.x) && fix(x.a[1]) === fix(c.y)).length, 2, `a dot on tile ${tile}`);
    }
    const alone = recorder();
    paintFarFlags(alone, castOf({ ...base, standing: [stands('31', 30)] }), { zoom, lod: 'province' });
    assert.deepEqual(alone.calls.filter(c => c.op === 'lineTo'), [], 'no thin line of a flag in its own row');
    // a village of the viewer's own hangs every flag of its tile under its picture: a host of another nation that
    // stands there with the viewer's own is beside it, not on the village's picture
    const siege = boxesOf(castOf({ ...base, standing: [mine('21', 7, { home: true, garrison: true }), stands('61', 7)] }), zoom).drawn;
    assert.deepEqual(siege.map(d => fix(d.y)), Array(2).fill(fix(placePoint(AT(7)).y + FLAG.home * k)));
    // a crowd too thick for the rows a flag is tried in: every flag is still drawn (none is dropped, none merged) —
    // such a flag stays in its own row, as the map's own flags of the tile view do
    const crowd = [1, 7, 2, 8, 0, 6, 3].flatMap((tile, i) => [stands(`8${i}`, tile, { faction: 2 }), stands(`9${i}`, tile, { faction: 4 }), mine(`7${i}`, tile)]);
    const thick = boxesOf(castOf({ ...base, standing: crowd }), zoom);
    assert.equal(thick.drawn.length, 21);
    assert.deepEqual(thick.drawn.flatMap(d => d.hosts).sort(), castOf({ ...base, standing: crowd }).map(a => a.id).sort());
    for (const d of thick.drawn) assert.ok(d.row === undefined || Math.abs(d.row) <= 3, 'never more than three rows from its own');
    // and a flag that stands alone is never moved
    assert.equal(boxesOf(castOf({ ...base, standing: [stands('31', 30)] }), zoom).drawn[0].row, undefined);
  }
});

test('another nation\'s far flag carries the map\'s own mark of how that nation stands to the viewer\'s — an ally\'s, a foe\'s — in a pocket at its left, its figures still over its tile\'s middle; the viewer\'s own, a host of no nation, a pennon of the world chart and every flag of a page with no viewer of a nation or no relations carry none; the war lens shows the viewer\'s own alone', () => {
  const zoom = 0.42, k = 1 / zoom, { FLAG_MARK } = rules, c9 = placePoint(AT(9)), c50 = placePoint(AT(50)), c7 = placePoint(AT(7));
  assert.deepEqual({ ...FLAG_MARK }, { pocket: 18, size: 13, at: 8, afterDot: 10 });
  // (the Province's relations as the map reads them — map/relation.mjs: bit a·8+b set, nation a is at peace with
  // nation b there —: the viewer's nation (0) with Fjordal (4), and Fjordal with it; at war with every other)
  const PACT = (1n << 4n) | (1n << 32n), relationsAt = (p, q) => (p === 2 && q === 0 ? PACT : 0n);
  assert.deepEqual([relationOf(0, 4, PACT), relationOf(0, 2, PACT), relationOf(0, 0, PACT), relationOf(4, 0, PACT), relationOf(0, null, PACT), relationOf(null, 2, PACT)], ['ally', 'hostile', 'ally', 'ally', 'neutral', null]);
  // ---- one flag of each kind that carries a mark, on tile 9 alone: the whole picture, ink by ink — its dark back,
  // its body, the dashed rim of one that does not stand yet, the map's own badge of the relation (painted by the map's
  // own painter, at the pocket's middle), its figures over the tile's middle, its bar. Its pocket is to the left of
  // the map's own flag: the flag begins 18 px further left, and is 18 px wider
  const face = { font: `700 ${FLAG.font * k}px system-ui, sans-serif`, align: 'center', baseline: 'middle', alpha: 1, handed: 3 };
  const badgeInks = (rel, x, y) => { const b = recorder({ strict: true }); assert.equal(paintRelationBadge(b, rel, x, y, FLAG_MARK.size * k, { k }), true); return inks(b); };
  for (const [what, host, rel, nation] of [
    ['a foe that stands', stands('41', 9, { troops: 500 }), 'hostile', 2],
    ['an ally that stands', stands('41', 9, { troops: 500, faction: 4 }), 'ally', 4],
    ['a host of the viewer\'s own nation, another player\'s', stands('41', 9, { troops: 500, faction: 0 }), 'ally', 0],
    ['a foe that forms', stands('41', 9, { troops: 500, forming: true, stamina: null }), 'hostile', 2],
  ]) {
    const g = recorder({ strict: true }), drawn = [], taken = [];
    assert.equal(paintFarFlags(g, castOf({ ...base, standing: [host] }), { zoom, lod: 'province', drawn, viewer: 0, relationsAt, pass: { block: (ax, ay, box) => taken.push({ ...box }) } }), 1, what);
    const x = c9.x - (FLAG.w / 2 + FLAG_MARK.pocket) * k, y = c9.y + FLAG.drop * k, w = (FLAG.w + FLAG_MARK.pocket) * k, h = FLAG.h * k, forming = !!host.forming;
    const plate = [['roundRect', fix(x), fix(y), fix(w), fix(h), fix(5 * k)]];
    const picture = [
      { op: 'fill', colour: '#1a1d22', alpha: 1, path: [['roundRect', fix(x - FLAG.back * k), fix(y - FLAG.back * k), fix(w + 2 * FLAG.back * k), fix(h + FLAG.foot * k), fix(6 * k)]] },
      { op: 'fill', colour: FACTION_COLORS[nation], alpha: forming ? 0.78 : 1, path: plate },
      ...(forming ? [{ op: 'stroke', colour: NATION_ON[nation], alpha: 1, width: fix(1.2 * k), dash: [fix(3 * k), fix(2 * k)], path: plate }] : []),
      ...badgeInks(rel, x + FLAG_MARK.at * k, y + h / 2),
      { op: 'text', text: '⚔500', x: fix(c9.x), y: fix(y + h / 2 + 0.5 * k), colour: NATION_ON[nation], ...face },
      ...(forming ? [] : [{ op: 'rect', x: fix(x), y: fix(y + h + 1.5 * k), w: fix(w), h: fix(FLAG.bar * k), colour: 'rgba(255,255,255,.18)', alpha: 1 }, { op: 'rect', x: fix(x), y: fix(y + h + 1.5 * k), w: fix(w * 90 / 120), h: fix(FLAG.bar * k), colour: '#5fbf6a', alpha: 1 }]),
    ];
    assert.deepEqual(inks(g), picture, `${what}: the picture, ink by ink`);
    assert.equal(g.depth(), 0, `${what}: every save is given back`);
    // what the picture says it drew — its mark, and where the map's own flag in it begins —, and the room it takes in the pass: the whole flag, its pocket too
    assert.deepEqual(drawn.map(d => [d.rel, fix(d.x), fix(d.body), fix(d.w)]), [[rel, fix(x), fix(c9.x - FLAG.w / 2 * k), fix(w)]], what);
    assert.deepEqual(taken.map(b => [fix(b.x), fix(b.w)]), [[fix(x - FLAG.back * k), fix(w + 2 * FLAG.back * k)]], what);
  }
  // ---- several nations on several tiles: tile 9 — the viewer's own, then Fjordal's —; tile 50 — Cinder's, forming —;
  // tile 7 — a host of no nation, then two of Cinder in one flag. Each flag where the rules seat it (living/
  // farflags.mjs seatsOf): a marked one first on its tile begins its pocket's width further left, so that its figures
  // stay over the tile's middle; the next one begins after it as after a flag without one; after a flag whose hosts
  // are counted in a dot, a wider gap. (Three tiles far enough apart that no row of flags hangs away from its tile —
  // the rows, marked flags in them too, are the flags' own test's)
  const cast = castOf({ ...base, standing: [mine('21', 9, { ready: true }), stands('32', 9, { faction: 4 }), stands('35', 50, { forming: true, troops: 12000, stamina: null }), stands('36', 7, { faction: null }), stands('37', 7, { troops: 500 }), stands('38', 7, { troops: 700 })] });
  const g = recorder(), drawn = [];
  assert.equal(paintFarFlags(g, cast, { zoom, lod: 'province', drawn, viewer: 0, relationsAt }), 5);
  assert.ok(drawn.every(d => d.row === undefined), '(no flag of this scene hangs in another row)');
  const of = id => drawn.find(d => d.hosts.includes(`host:${id}`)), at = (c, px) => fix(c.x + px * k);
  assert.deepEqual(['21', '32', '35', '36', '37'].map(id => { const d = of(id); return [d.rel ?? null, fix(d.x), d.body === undefined ? null : fix(d.body), fix(d.w)]; }), [
    [null, at(c9, -22), null, fix(44 * k)],                    // the viewer's own: no mark
    ['ally', at(c9, 25), at(c9, 43), fix(62 * k)],             // Fjordal's, after it: 44 + 3 on
    ['hostile', at(c50, -40), at(c50, -22), fix(62 * k)],      // Cinder's, first on its tile
    [null, at(c7, -22), null, fix(44 * k)],                    // of no nation: no mark
    ['hostile', at(c7, 25), at(c7, 43), fix(62 * k)],          // two of Cinder's, after it
  ]);
  assert.equal(of('38'), of('37'), 'two hosts of one nation on one tile: one flag');
  // (their figures: over the middle of the map's own flag in each — of the first on a tile, over the tile's middle —,
  // five px to the left where a dot counts the hosts; the dot at the flag's corner)
  assert.deepEqual(texts(g).map(t => `${t.text} at ${t.x}`).sort(), [`⚔12k at ${at(c50, 0)}`, `⚔400 at ${at(c7, 0)}`, `⚔1.2k at ${at(c7, 43 + 22 - 5)}`, `2 at ${at(c7, 25 + 62 - 1)}`, `⚔600 at ${at(c9, 0)}`, `⚔400 at ${at(c9, 43 + 22)}`].sort());
  // a gap of ten after a flag whose hosts are counted in a dot: a host of Fjordal after the two of Cinder on tile 7
  const three = []; paintFarFlags(recorder(), castOf({ ...base, standing: [stands('37', 7, { troops: 500 }), stands('38', 7, { troops: 700 }), stands('39', 7, { faction: 4 })] }), { zoom, lod: 'province', drawn: three, viewer: 0, relationsAt });
  assert.deepEqual(three.map(d => [d.rel, fix(d.x)]), [['hostile', at(c7, -40)], ['ally', at(c7, -40 + 62 + 10)]]);
  // ---- no mark: a page whose viewer is of no nation (one who looks on), a page with no relations read or one whose
  // relations cannot be read — the same picture, call for call, as of flags that never had one —; and a pennon of the
  // world chart, whatever the relations
  const bare = recorder(), bareDrawn = [];
  paintFarFlags(bare, cast, { zoom, lod: 'province', drawn: bareDrawn });
  assert.ok(bareDrawn.every(d => !d.rel) && bareDrawn.length === 5);
  for (const how of [{ viewer: null, relationsAt }, { viewer: 0, relationsAt: null }, { viewer: 0 }, { viewer: 0, relationsAt: () => { throw new RangeError('no relations'); } }]) {
    const g2 = recorder(), d2 = [];
    assert.equal(paintFarFlags(g2, cast, { zoom, lod: 'province', drawn: d2, ...how }), 5);
    assert.deepEqual([g2.calls, d2], [bare.calls, bareDrawn], JSON.stringify(Object.keys(how)));
  }
  const world = recorder(), worldBare = recorder(), wd = [];
  assert.equal(paintFarFlags(world, cast, { zoom: 0.2, lod: 'world', drawn: wd, viewer: 0, relationsAt }), 4);
  paintFarFlags(worldBare, cast, { zoom: 0.2, lod: 'world' });
  assert.deepEqual(world.calls, worldBare.calls, 'the world chart: no mark');
  assert.ok(wd.every(d => d.form === 'pennon' && !('rel' in d)));
  // ---- the war lens: the viewer's own alone — seated as if no other flag were on its tile; nothing of another's
  const war = recorder(), wl = [];
  assert.equal(paintFarFlags(war, cast, { zoom, lod: 'province', drawn: wl, viewer: 0, relationsAt, lens: 'war' }), 1);
  assert.deepEqual(wl.map(d => [d.hosts.join(), d.rel ?? null, fix(d.x)]), [['host:21', null, at(c9, -22)]]);
  assert.deepEqual(farFlags(cast, { lens: 'war' }).map(f => f.hosts.join()), ['host:21']);
  assert.deepEqual(farFlags(cast, { lens: 'trade' }).length, 5, 'another lens: every flag');
});

test('on the world chart a host is a pennon — no figures, no bar, no pip —, the viewer\'s own rimmed in gold; the viewer\'s own that has arrived keeps its pennon, a host still forming has none', () => {
  const zoom = 0.2, k = 1 / zoom;
  const cast = castOf({ ...base, standing: [mine('21', 9, { ready: true }), stands('32', 9), stands('35', 30, { forming: true })] });
  const g = recorder(), drawn = [];
  assert.equal(paintFarFlags(g, cast, { zoom, lod: 'world', drawn }), 2);
  assert.deepEqual(texts(g), []);
  assert.deepEqual(g.calls.filter(c => c.op === 'fillRect' || c.op === 'roundRect'), []);
  assert.equal(g.calls.filter(c => c.op === 'fill' && c.fill === BRASS).length, 0);
  const c9 = placePoint(AT(9));
  assert.deepEqual(drawn.map(d => [d.part, d.form, d.at.tile, d.own, fix(d.x), fix(d.y)]), [['far:host', 'pennon', 9, true, fix(c9.x), fix(c9.y)], ['far:host', 'pennon', 9, false, fix(c9.x + 7 * k), fix(c9.y)]]);
  // the cloths: each filled in its nation's colour; gold is stroked for the viewer's own alone (its pole and its cloth's rim)
  const fills = g.calls.filter(c => c.op === 'fill').map(c => c.fill);
  assert.equal(fills.filter(f => f === FACTION_COLORS[0]).length, 1); assert.equal(fills.filter(f => f === FACTION_COLORS[2]).length, 1);
  assert.equal(strokes(g, zoom).filter(s => s.colour === GOLD).length, 2);
  // and under the viewer's own alone a gold disc at its foot (the rim round so small a cloth is hardly seen)
  assert.equal(fills.filter(f => f === GOLD).length, 1);
  // the viewer's own that has arrived — sealed, or open and waiting — is on the world chart too; the one that forms is not
  const dw = [];
  assert.equal(paintFarFlags(recorder(), waiting(), { zoom, lod: 'world', drawn: dw }), 2);
  assert.deepEqual(dw.map(d => [d.form, d.at.tile, d.state, d.own]), [['pennon', 30, 'sealed', true], ['pennon', 31, 'waiting', true]]);
  // the rows are a thing of the middle distance: on the world chart no pennon hangs away from its tile and no thin
  // line ties a tile to a row — also of tiles that lie side by side, whose flags hang in rows at the middle distance
  const close = castOf({ ...base, standing: [mine('21', 7, { home: true, garrison: true }), mine('22', 1), stands('61', 1), stands('62', 8, { faction: 4 }), stands('63', 8)] });
  const gw = recorder(), dc = [];
  assert.equal(paintFarFlags(gw, close, { zoom, lod: 'world', drawn: dc }), 5);
  assert.ok(dc.every(d => d.form === 'pennon' && d.row === undefined));
  assert.deepEqual(gw.calls.filter(c => c.op === 'stroke' && (c.stroke === 'rgba(14,22,20,.7)' || c.stroke === 'rgba(244,239,224,.95)')), [], 'no thin line');
  assert.deepEqual(gw.calls.filter(c => c.op === 'arc'), [], 'and no dot on a tile');
  // nothing is painted without a canvas, or at no zoom
  assert.equal(paintFarFlags(null, cast, { zoom, lod: 'world' }), 0); assert.equal(paintFarFlags(recorder(), cast, { zoom: 0, lod: 'world' }), 0);
});

test('a world with more hosts on tiles the viewer does not see — and more departures from such tiles — paints the very same far pictures, call for call — flags, pennons, the words, the ground\'s marks', () => {
  const seen = [mine('21', 9), stands('31', 20), stands('32', 20, { faction: 4 }), stands('33', 44)];
  // (the unseen ones have places in the order before, between and after the seen ones; one is of the viewer's own nation)
  const more = [stands('41', 21, { order: 1 }), stands('42', 21, { faction: 5, troops: 9000, order: 25 }), stands('43', 45, { forming: true, order: 99 }), { ...stands('44', 20), p: 3 }, { ...stands('45', 9), q: 1 }, stands('46', 21, { faction: 0, order: 31.5 })];
  // (departures: one the viewer sees leave, and — in the second world — more from tiles it does not see, on the road and with their turn come)
  const left = [leaving(901, 20, 900, BELL + 2)], leftUnseen = [leaving(911, 21, 800, BELL + 1), leaving(912, 45, 400, BELL + 3, { faction: 4 }), { ...leaving(913, 20, 600, BELL + 2), p: 3 }];
  const dueUnseen = [leaving(914, 21, 500, BELL), leaving(915, 45, 700, BELL, { faction: 0 })];
  for (const level of [0, 1, 2]) {
    const sight = (p, q, tile) => (p === 2 && q === 0 && [9, 20, 44].includes(tile) ? 3 : level);
    const a = castOf({ ...base, viewerFaction: 0, sight, standing: seen, departures: left }), b = castOf({ ...base, viewerFaction: 0, sight, standing: [...seen, ...more], departures: [leftUnseen[0], ...left, ...leftUnseen.slice(1)], due: dueUnseen });
    assert.deepEqual(b, a, `level ${level}: the cast`);
    assert.deepEqual(a.filter(x => x.kind === 'seal').map(x => x.id), ['seal:901']);
    for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
      const ga = recorder(), gb = recorder(), da = [], db = [];
      paintFarFlags(ga, a, { zoom, lod, drawn: da }); paintFarFlags(gb, b, { zoom, lod, drawn: db });
      assert.ok(ga.calls.length > 10, 'something is painted');
      assert.deepEqual(gb.calls, ga.calls, `level ${level}, ${lod}: the label canvas`);
      assert.deepEqual(db, da);
      // (the words: the one departure in sight is said at the middle distance — and nothing of the others)
      const wa = recorder(), wb = recorder(), ta = [], tb = [], how = { zoom, lod, seen: flat(placePoint(AT(20)), zoom), size: PIC };
      paintFarWords(wa, a, { ...how, drawn: ta }); paintFarWords(wb, b, { ...how, drawn: tb });
      assert.deepEqual(wb.calls, wa.calls, `level ${level}, ${lod}: the words`);
      assert.deepEqual([tb, ta.map(d => d.id)], [ta, lod === 'province' ? ['seal:901'] : []]);
      for (const flags of [false, true]) {
        const ha = recorder(), hb = recorder(), ea = [], eb = [];
        paintAfar(ha, { zoom, lod, still: true }, a, { drawn: ea, flags }); paintAfar(hb, { zoom, lod, still: true }, b, { drawn: eb, flags });
        assert.deepEqual(hb.calls, ha.calls, `level ${level}, ${lod}: the ground`);
        assert.deepEqual(eb, ea);
      }
    }
    // and the hosts that are seen are all there
    const d = []; paintFarFlags(recorder(), b, { zoom: 0.42, lod: 'province', drawn: d });
    assert.deepEqual(d.flatMap(x => x.hosts).sort(), ['host:21', 'host:31', 'host:32', 'host:33']);
  }
});

test('the viewer\'s own march from afar: its road, in ink where it has been and in gold over ink where it still goes, its end ringed, an arrowhead pointing the way it goes where the map\'s own marker walks — and a road of no one else', () => {
  // (a straight road of three steps: where a point is ALONG it is asked of the board's own geometry, not of the painter)
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }];
  const start = project(0, 0), goal = project(3, 0), span = (goal.x - start.x) ** 2 + (goal.y - start.y) ** 2;
  const along = p => ((p.x - start.x) * (goal.x - start.x) + (p.y - start.y) * (goal.y - start.y)) / span;
  assert.ok(span > 1000, 'the road has a length');
  const march = share => ({ host: '51', unit: 0, troops: 300, hexes: road, departBell: BELL - 1, arriveBell: BELL + 2, arrived: false, share, faction: 0 });
  for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
    for (const share of [0, 0.4, 1]) {
      const cast = castOf({ ...base, marches: [march(share)] }), g = recorder(), drawn = [], say = `${lod}, share ${share}`;
      assert.equal(paintAfar(g, { zoom, lod, still: true }, cast, { drawn }), 1);
      assert.equal(g.depth(), 0, 'the canvas is given back as it was taken');
      // its marker stands where the map's own marker of the tile view stands (never on the seal itself, never before the road's first step)
      const at = marchPoint(cast[0]);
      assert.deepEqual(drawn.map(d => [d.id, d.part, fix(d.x), fix(d.y)]), [['march:51', 'far:march', fix(at.x), fix(at.y)]], `${say}: its arrowhead is where the near marker is`);
      assert.ok(near(drawn[0].end, goal), `${say}: the road's end is the last tile's middle`);
      assert.ok(along(at) > 0.02 && along(at) < 0.95);
      const inks = g.calls.map((c, i) => ({ ...c, i, path: pathOf(g, i) })).filter(c => c.op === 'stroke' || c.op === 'fill');
      // where it has been: one line in ink, from the road's start to the marker
      const [been] = inks;
      assert.ok(been.op === 'stroke' && been.stroke !== YOURS.gold && been.dash.length === 0 && near(been.path[0], start) && near(been.path.at(-1), at), `${say}: the first line runs from the road's start to the marker, in ink`);
      // where it still goes: gold over ink, from the marker to the road's end — and nothing of the gold behind the marker
      // (the arrowhead's outline is gold too: its path is closed, a road's is not)
      const closed = c => g.calls[c.i - 1]?.op === 'closePath';
      const golden = inks.filter(c => c.op === 'stroke' && c.stroke === YOURS.gold && c.path.length > 1 && !closed(c));
      assert.equal(golden.length, 1, `${say}: one gold line`);
      assert.ok(near(golden[0].path[0], at) && near(golden[0].path.at(-1), goal), `${say}: the gold runs from the marker to the road's end`);
      for (const p of golden[0].path) assert.ok(along(p) >= along(at) - 1e-9, `${say}: no gold behind the marker`);
      assert.equal(golden[0].dash.length > 0, lod === 'province', 'what is ahead is dashed at the middle distance alone');
      const under = inks[inks.indexOf(golden[0]) - 1];
      assert.ok(under.op === 'stroke' && under.width > golden[0].width && near(under.path[0], at) && near(under.path.at(-1), goal), `${say}: on a wider line of ink`);
      // the road's END is ringed — two strokes of one circle about the last tile's middle —, and its start is not
      const rings = c => g.calls.filter(x => x.op === 'arc' && near({ x: x.a[0], y: x.a[1] }, c)).length;
      assert.deepEqual([rings(goal), rings(start)], [2, 0], `${say}: the ring`);
      // the arrowhead: filled once, in the nation's colour; its tip is ahead of the marker and its notch behind
      const heads = inks.filter(c => c.op === 'fill');
      assert.equal(heads.length, 1);
      const [tip, , notch] = heads[0].path;
      assert.ok(heads[0].path.length === 4 && along(tip) > along(at) && along(notch) < along(at), `${say}: the arrowhead points the way the march goes`);
    }
  }
  // the arrowhead moves along the road with the march
  const xs = [0.1, 0.5, 0.9].map(share => { const d = []; paintAfar(recorder(), { zoom: 0.42, lod: 'province', still: true }, castOf({ ...base, marches: [march(share)] }), { drawn: d }); return d[0].share; });
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2], `shares along the road: ${xs}`);
  // a march without a road, one that has arrived, one that is not the viewer's own: no road. (The cast makes no
  // march of another's — the painter is asked all the same, with an actor made by hand)
  for (const cast of [castOf({ ...base, marches: [{ ...march(0.4), hexes: [road[0]] }] }), castOf({ ...base, marches: [{ ...march(1), arrived: true, open: false, dest: AT(30) }] }), [{ ...castOf({ ...base, marches: [march(0.4)] })[0], own: false }]]) {
    const g = recorder(), drawn = [];
    assert.equal(paintAfar(g, { zoom: 0.42, lod: 'province', still: true }, cast, { drawn }), 0);
    assert.deepEqual(g.calls.filter(c => c.op === 'stroke' || c.op === 'fill'), []);
  }
  // and another nation's departure is still a mark at the place it left: no line leaves it
  const seal = castOf({ ...base, departures: [{ host: '900', p: 2, q: 0, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 }] }), gs = recorder(), ds = [];
  paintAfar(gs, { zoom: 0.2, lod: 'world', still: true }, seal, { drawn: ds });
  assert.deepEqual(ds.map(d => d.part), ['far:seal']);
  assert.deepEqual(gs.calls.filter(c => c.op === 'lineTo' || c.op === 'moveTo'), [], 'no line');
  // a road that cannot be drawn (an actor made by hand, with tiles that are none) is left out and told of: the
  // marks after it — another march's road, a departure — are drawn all the same, and the canvas is given back
  const broken = { ...castOf({ ...base, marches: [march(0.4)] })[0], id: 'march:x', hexes: [null, null] };
  const good = castOf({ ...base, marches: [march(0.4)] })[0], gb = recorder(), db = [], told = [];
  let n = null;
  assert.doesNotThrow(() => { n = paintAfar(gb, { zoom: 0.42, lod: 'province', still: true }, [broken, good, ...seal], { drawn: db, warn: e => told.push(e) }); }, 'a road that cannot be drawn does not stop the picture');
  assert.equal(n, 2);
  assert.deepEqual(db.map(d => [d.id, d.part]), [['march:51', 'far:march'], ['seal:900', 'far:seal']]);
  assert.ok(told.length === 1 && told[0] instanceof TypeError, 'told once, of the road that failed');
  assert.equal(gb.depth(), 0);
  assert.doesNotThrow(() => { n = paintAfar(recorder(), { zoom: 0.42, lod: 'province', still: true }, [broken, good], {}); }, 'and with no one to tell, nothing is thrown');
  assert.equal(n, 1);
  assert.doesNotThrow(() => { n = paintAfar(recorder(), { zoom: 0.42, lod: 'province', still: true }, [broken, good], { warn: () => { throw new Error('the note itself fails'); } }); }, 'nor when the note itself fails');
  assert.equal(n, 1);
});

test('how far along a path a point lies: the share of its length at the nearest place of it', () => {
  const path = { pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }], len: [0, 10, 40], total: 40 };
  assert.equal(shareOn(path, { x: 0, y: 0 }), 0); assert.equal(shareOn(path, { x: 10, y: 30 }), 1);
  assert.equal(shareOn(path, { x: 5, y: 0 }), 0.125); assert.equal(shareOn(path, { x: 10, y: 15 }), 0.625);
  assert.equal(shareOn(path, { x: 12, y: 15 }), 0.625, 'a point beside the path: the nearest place of it');
  assert.equal(shareOn({ pts: [{ x: 0, y: 0 }], len: [0], total: 0 }, { x: 3, y: 3 }), 0);
});

test('the line of the viewer\'s own march from afar is the map\'s own line of the tile view, at the middle distance alone — and of no march that is not the viewer\'s own', () => {
  const march = { host: '51', unit: 0, troops: 300, hexes: ROAD, departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 };
  const cast = castOf({ ...base, marches: [march], standing: [stands('31', 20)] });
  const g = recorder(), drawn = [];
  assert.equal(paintFarWords(g, cast, { zoom: 0.42, lod: 'province', drawn }), 1);
  assert.deepEqual(texts(g).map(t => t.text), [marchTagText(BELL + 2)]);
  assert.deepEqual(drawn, [{ id: 'march:51', part: 'far:tag', text: marchTagText(BELL + 2) }]);
  const gw = recorder();
  assert.equal(paintFarWords(gw, cast, { zoom: 0.2, lod: 'world' }), 0); assert.deepEqual(gw.calls, []);
  // no line of a host that stands: its flag says it
  assert.equal(paintFarWords(recorder(), cast.filter(a => a.kind !== 'march'), { zoom: 0.42, lod: 'province' }), 0);
  // the march's line is never left out: with a pass that has no room for anything it is laid all the same, where it is asked
  const full = recorder();
  assert.equal(paintFarWords(full, cast, { zoom: 0.42, lod: 'province', pass: { place: () => null, block: () => null } }), 1);
  assert.deepEqual(texts(full), texts(g));
  // (the cast makes no march of another's; the painter is asked all the same, with an actor made by hand: no words)
  const theirs = recorder();
  assert.equal(paintFarWords(theirs, cast.map(a => (a.kind === 'march' ? { ...a, own: false } : a)), { zoom: 0.42, lod: 'province' }), 0);
  assert.deepEqual(theirs.calls.filter(c => c.op === 'fillText'), []);
});

test('one host, one mark: where a far picture lays a host\'s flag its opened seal is left out — in that picture and in no other; a host with no flag keeps its opened seal', () => {
  // (the host of another nation whose seal is open and whose arrival turn is decided: the Province holds it — it is
  // an actor that stands —, and its opened seal is still told for a while: living/facts.mjs LANDED_GRACE)
  const landed = { id: 'landed:77', kind: 'landed', own: false, faction: 2, place: AT(30), troops: 400, arriveBell: BELL - 2, earliest: BELL, share: 1, evidence: { record: 'REVEAL', host: '77', arriveBell: BELL - 2 } };
  const host = (more = {}, id = '77') => castOf({ ...base, standing: [stands(id, 30, more)] })[0];
  const marks = (cast, how = {}, lod = 'province', zoom = 0.42) => { const d = []; paintAfar(recorder(), { zoom, lod, still: true }, cast, { drawn: d, ...how }); return d.map(x => `${x.part} ${x.id}`); };
  const flagsOn = (cast, lod = 'province', zoom = 0.42, lens = null) => { const d = []; paintFarFlags(recorder(), cast, { zoom, lod, drawn: d, lens }); return d.flatMap(x => x.hosts); };
  const SEAL = ['far:landed landed:77'];
  // the picture lays its flags: the host's flag is its mark
  assert.deepEqual([marks([host(), landed], { flags: true }), flagsOn([host(), landed])], [[], ['host:77']]);
  assert.deepEqual([marks([host(), landed], { flags: true }, 'world', 0.2), flagsOn([host(), landed], 'world', 0.2)], [[], ['host:77']]);
  // …but under the war lens, which lays the flags of the viewer's own alone: another's host has no flag there, and
  // its opened seal stays its mark; the viewer's own keeps its flag (and an opened seal of its own is none of these)
  assert.deepEqual([marks([host(), landed], { flags: true, lens: 'war' }), flagsOn([host(), landed], 'province', 0.42, 'war')], [SEAL, []]);
  assert.deepEqual([marks([host(), landed], { flags: true, lens: 'trade' }), flagsOn([host(), landed], 'province', 0.42, 'trade')], [[], ['host:77']], 'another lens: as without one');
  // a picture that lays no flags — the opening holds the board, a set piece has the stage —: its opened seal
  assert.deepEqual(marks([host(), landed], { flags: false }), SEAL);
  assert.deepEqual(marks([host(), landed]), SEAL, 'no flags unless the caller says they are laid');
  assert.deepEqual(marks([host(), landed], { flags: false }, 'world', 0.2), SEAL);
  // a host that has no flag from afar keeps its opened seal: one on a village of its own nation, one with no troops said
  assert.deepEqual([marks([host({ garrison: true }), landed], { flags: true }), flagsOn([host({ garrison: true }), landed])], [SEAL, []]);
  assert.deepEqual(marks([host({ troops: 0 }), landed], { flags: true }), SEAL);
  // not in a roster yet: its opened seal; and ANOTHER host's flag on that tile takes nothing from it
  assert.deepEqual(marks([landed], { flags: true }), SEAL);
  assert.deepEqual([marks([host({}, '78'), landed], { flags: true }), flagsOn([host({}, '78'), landed])], [SEAL, ['host:78']]);
  assert.deepEqual(marks([host({}, '7'), host({}, '770'), landed], { flags: true }), SEAL, 'a host\'s number is whole');
  // (a flag that the world chart does not draw — a host still forming has no pennon there — takes nothing either;
  // an actor made by hand: a host that forms has not arrived)
  assert.deepEqual(marks([host({ forming: true }), landed], { flags: true }, 'world', 0.2), SEAL);
  assert.deepEqual(marks([host({ forming: true }), landed], { flags: true }), []);
});

// ------------------------------------------------------------------ the list the page's records give (living/facts.mjs)
/**
 * A page's records, as living/facts.mjs reads them: the chain's clock (`clock.now`, which a test may move on), the
 * Provinces the page holds, the rings' overviews; the board's own rows (`rows`), marches (`marches`) and arrivals of
 * the viewer's hosts, the survey's list of the viewer's hosts (`own`), the page's own list of marches (`list`).
 */
function page({ sight = () => 3, rows = [], own = [], provinces = [], departures = [], chronicle = [], marches = [], arrivals = [], list = [], nowBell = BELL } = {}) {
  const clock = { now: NOW };
  const fs = { chain: { now: () => clock.now, rate: 1 }, clock: { genesisTs: 0, window: () => BELL_SECS, margin: 60 }, chronicle, overviews: new Map(), provinces: new Map(), holdings: [], marches: list, life: new Map(), s1: null };
  for (const pv of provinces) fs.provinces.set(`${pv.p},${pv.q}`, { bell: pv.bell ?? BELL, province: { p: pv.p, q: pv.q, entries: pv.entries, sites: pv.sites ?? Array(12).fill(-1), ...(pv.relations !== undefined ? { relations: pv.relations } : {}) } });
  const model = { survey: { levelOf: sight, board: { hosts: rows, marches, arrivals, lead: null, work: null, nowBell }, ownHosts: new Set(own) }, viewerFaction: 0, s1: null, people: () => ({ departures }) };
  return { fs, model, clock };
}
/** A roster entry, as a decoded Province holds one (troops in thousandths). */
const entry = (id, tile, more = {}) => ({ id, state: 1, tile, faction: 2, unit: 0, troops: 400000, staminaValue: 90, fromBell: 0, ...more });
/** A row of the board's own hosts (map/board.mjs ownHostRows): with the village it is of, as the board's rows carry it — in another Province than the row stands in. */
const row = (id, tile, more = {}) => ({ id, village: { p: 9, q: 9, tile: 5 }, p: 2, q: 0, tile, unit: 0, troops: 600, state: 1, standing: true, forming: false, sealed: false, stamina: 120, readyBell: 0, fromBell: 0, home: false, ...more });
/** A DEPART record of the public log: `host` set out from tile `tile` of province (p, 0), to arrive in turn `arrive`. */
const leave = (host, tile, arrive, p = 2) => ({ record: { name: 'DEPART', host_id: host, origin_p: p, origin_q: 0, origin_tile: tile, dep_mass: 400000, depart_bell: arrive - 2, arrive_bell: arrive } });
const ids = x => readFacts(x.fs, x.model).standing.map(h => h.id);

test('the hosts that stand, as the page\'s records give them: the viewer\'s own from the board\'s rows, wherever they stand; every other from the Provinces the page holds, only on a tile the viewer sees — a host of the viewer\'s own nation too', () => {
  const entries = [
    entry('31', 20), entry('32', 21, { faction: 4, troops: 1250999 }), entry('21', 9, { faction: 0 }), entry('0', 0, { state: 0, troops: 0 }), entry('33', 22, { state: 3 }),
    entry('34', 23, { state: 2, fromBell: BELL + 1 }), entry('35', 24, { state: 2, fromBell: BELL }), entry('36', 25, { troops: 999 }), entry('37', 26, { state: 2, fromBell: 0 }), entry('38', 27, { staminaValue: undefined }),
    entry('39', PROVINCE_TILES), entry('40', -1), entry('41', 5.5), entry('42', 28, { faction: 0 }),
  ];
  const rows = [row('21', 9, { home: true }), row('22', 30, { standing: false, forming: true, state: 2 }), row('23', 31, { standing: false, sealed: true, state: 3 }), row('24', 32, { stamina: 10 }),
    row('25', 33, { readyBell: BELL + 1 }), row('26', 34, { readyBell: BELL }), row('27', 35, { state: 2, fromBell: BELL }), row('28', 36, { stamina: null }), row('29', PROVINCE_TILES), row('30', -1)];
  const { fs, model } = page({ rows, provinces: [{ p: 2, q: 0, entries }] });
  const list = readFacts(fs, model).standing;
  // (`order`: its place among the hosts listed, in the roster's order — the viewer's own that no roster the page holds has, last)
  assert.deepEqual(list.map(h => [h.id, h.own, h.tile, h.faction, h.troops, h.stamina, h.ready, h.home, h.garrison, h.forming, h.order]), [
    ['31', false, 20, 2, 400, 90, false, false, false, false, 0],
    ['32', false, 21, 4, 1250, 90, false, false, false, false, 1],
    ['21', true, 9, 0, 600, 120, true, true, true, false, 2],                     // the viewer's own, third in the roster
    ['34', false, 23, 2, 400, 90, false, false, false, true, 3],                  // mustered for the next turn: forming
    ['35', false, 24, 2, 400, 90, false, false, false, false, 4],                 // mustered for this turn: it stands
    ['37', false, 26, 2, 400, 90, false, false, false, true, 5],                  // mustered, with no turn said: forming (as the map's own tokens read it)
    ['38', false, 27, 2, 400, null, false, false, false, false, 6],               // its stamina is not in the roster: none is said
    ['42', false, 28, 0, 400, 90, false, false, false, false, 7],                 // of the viewer's own nation, another player's: seen, and not the viewer's own
    ['24', true, 32, 0, 600, 10, false, false, false, false, 8],                  // spent: it stands, and cannot be ordered
    ['25', true, 33, 0, 600, 120, false, false, false, false, 9],                 // it rests until the next turn
    ['26', true, 34, 0, 600, 120, true, false, false, false, 10],                 // its rest ends this turn: it can be ordered
    ['27', true, 35, 0, 600, 120, false, false, false, false, 11],                // mustered for this turn: it stands, and cannot be ordered until the roster says so
    ['28', true, 36, 0, 600, null, false, false, false, false, 12],               // its stamina is not known: none is said
  ], 'not: an empty place of the roster, a host that has set out, a host with no whole troop, a tile that is none, the viewer\'s own a second time, the viewer\'s own that forms or is on the road');
  for (const h of list) assert.equal('arrived' in h, false);
  // the turn "can be ordered" is asked of is the board's own
  const later = page({ rows, provinces: [{ p: 2, q: 0, entries }], nowBell: BELL + 1 });
  assert.deepEqual(readFacts(later.fs, later.model).standing.filter(h => h.ready).map(h => h.id), ['21', '25', '26']);
  // out of sight, at each level that is not "in sight", asked of the tile by its province and its number — whatever nation the host is of
  const all = list.map(h => h.id);
  for (const level of [0, 1, 2]) {
    for (const [tile, id] of [[20, '31'], [28, '42']]) {
      const one = page({ sight: (p, q, t) => (p === 2 && q === 0 && t === tile ? level : 3), rows, provinces: [{ p: 2, q: 0, entries }, { p: 3, q: 0, entries: [entry('61', tile)] }, { p: 2, q: 1, entries: [entry('62', tile, { faction: 0 })] }] });
      assert.deepEqual(ids(one), [...all.filter(x => x !== id), '61', '62'], `level ${level}: the host on the unseen tile ${tile} alone is left out`);
    }
    const none = page({ sight: () => level, rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries }] });
    assert.deepEqual(ids(none), ['21'], `level ${level} everywhere: the viewer's own alone`);
  }
  // the viewer's own host is the viewer's own by the board's rows AND by the survey's own list of its hosts: an
  // entry of a roster with such a number is never told as another's
  const known = page({ own: ['31'], provinces: [{ p: 2, q: 0, entries }] });
  assert.deepEqual(readFacts(known.fs, known.model).standing.map(h => [h.id, h.own]), [['32', false], ['21', false], ['34', false], ['35', false], ['37', false], ['38', false], ['42', false]], 'here no row says 21 is the viewer\'s own: it is told as a host of its nation that is seen, in the roster\'s order; 31 is the survey\'s, and is not told as another\'s');
  // a decoded Province has its hosts' numbers as BigInts; the board's rows, the survey's list and the public log
  // have them as text: one host is one host whichever way its number is written
  const big = page({ rows: [row('21', 9)], own: ['22'], provinces: [{ p: 2, q: 0, entries: [entry(31n, 20), entry(21n, 9, { faction: 0 }), entry(22n, 10, { faction: 0 }), entry(32n, 21), entry(33n, 22), entry(34n, 23)] }], chronicle: [leave('32', 21, BELL + 1), leave(33n, 22, BELL)] });
  assert.deepEqual(readFacts(big.fs, big.model).standing.map(h => [h.id, h.own, h.order]), [['31', false, 0], ['21', true, 1], ['34', false, 2]], '21 once, as the viewer\'s own, at its place in the roster — after 31; 22 not as another\'s; 32 and 33 have set out');
  // every tile of a Province is a tile — its first (0) and its last —: of a roster's hosts, the board's rows and the open seals alike
  const last = PROVINCE_TILES - 1, opened = (id, tile) => ({ id, p: 2, q: 0, tile, unit: 0, troops: 300, stamina: 80 });
  const ends = page({ rows: [row('21', 0), row('22', last)], provinces: [{ p: 2, q: 0, entries: [entry('31', 0), entry('32', last)] }], arrivals: [opened('28', 0), opened('29', last)] });
  assert.deepEqual(readFacts(ends.fs, ends.model).standing.map(h => [h.id, h.tile]), [['31', 0], ['32', last], ['21', 0], ['22', last], ['28', 0], ['29', last]]);
  assert.deepEqual(castOf(readFacts(ends.fs, ends.model)).filter(a => a.kind === 'host').map(a => a.place.tile).sort((a, b) => a - b), [0, 0, 0, last, last, last]);
});

test('a host on a village of its own nation is marked so (the map\'s flags leave it to the village\'s plate) — by the Province\'s own mirror of the site before the rings\' overview, and never of a free city', () => {
  // (the tile of each site, as a decoded Province holds it: a typed array — the page's own. A list is read as well)
  for (const sites of [Uint8Array.from([20, 21, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]), [20, 21, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]]) {
    const { fs, model } = page({ provinces: [{ p: 2, q: 0, sites, entries: [entry('31', 20), entry('32', 21), entry('33', 22)] }] });
    // (site 0, on tile 20, is Cinder's; site 1, on tile 21, is Fjordal's — by the rings' overview)
    const overview = (more = {}) => ({ provinces: [{ p: 9, q: 9, sites: Array(12).fill(1), owners: Array(12).fill(2) }, { p: 2, q: 0, sites: [1, 1, ...Array(10).fill(0)], owners: [2, 5, ...Array(10).fill(255)], ...more }] });
    fs.overviews.set(2, overview());
    assert.deepEqual(readFacts(fs, model).standing.map(h => [h.id, h.garrison]), [['31', true], ['32', false], ['33', false]]);
    // a free city (the overview's kind 2) is no nation's village, whatever its other numbers say; a site that is not held is none
    fs.overviews.set(2, overview({ siteKinds: [2, 0, ...Array(10).fill(0)] }));
    assert.deepEqual(readFacts(fs, model).standing.map(h => h.garrison), [false, false, false]);
    fs.overviews.set(2, overview({ siteKinds: [1, 0, ...Array(10).fill(0)] }));
    assert.deepEqual(readFacts(fs, model).standing.map(h => h.garrison), [true, false, false]);
    fs.overviews.set(2, overview({ sites: [2, 1, ...Array(10).fill(0)] }));
    assert.deepEqual(readFacts(fs, model).standing.map(h => h.garrison), [false, false, false], 'a camp is no village');
    fs.overviews.set(2, overview({ owners: [6, 2, ...Array(10).fill(255)] }));
    assert.deepEqual(readFacts(fs, model).standing.map(h => h.garrison), [false, true, false]);
    // the Province's own mirror of a site is read BEFORE the overview — as the map's tile model names a village's
    // holder —: where the two say different things the mirror is believed (a village that changed hands: the
    // overview is read once in a while), and a mirror that says "no village" (state 0, or 3: taken down) is believed too
    const mirrored = (held, over = overview()) => { const x = page({ provinces: [{ p: 2, q: 0, sites, entries: [entry('31', 20), entry('32', 21)] }] }); x.fs.overviews.set(2, over); x.fs.provinces.get('2,0').province.siteMirror = held; return readFacts(x.fs, x.model).standing.map(h => h.garrison); };
    const none = { state: 0, tier: 0, faction: 6 };
    assert.deepEqual(mirrored([{ state: 1, tier: 2, faction: 2 }, { state: 1, tier: 0, faction: 2 }, ...Array(10).fill(none)]), [true, true], 'the overview says site 1 is Fjordal\'s; the mirror, Cinder\'s');
    assert.deepEqual(mirrored([{ state: 1, tier: 2, faction: 5 }, { state: 3, tier: 0, faction: 2 }, ...Array(10).fill(none)]), [false, false], 'the overview says site 0 is Cinder\'s; the mirror, Fjordal\'s');
    assert.deepEqual(mirrored([none, { state: 1, tier: 0, faction: 7 }, ...Array(10).fill(none)]), [false, false], 'the overview says site 0 is Cinder\'s; the mirror, that it is no village');
    assert.deepEqual(mirrored([null, { state: 1, tier: 0, faction: 2 }, ...Array(10).fill(none)]), [true, true], 'a site with no mirror: the overview\'s word');
    assert.deepEqual(mirrored([{ state: 1, tier: 2, faction: 2 }, none, ...Array(10).fill(none)], { provinces: [] }), [true, false], 'no overview at all: the mirror\'s word alone');
    // a host of the viewer's OWN nation that is another player's, on a village of that nation (site 2, tile 40): left
    // to the village's plate as any other nation's is — and not on a village another nation holds (site 3, tile 41)
    const kin = page({ provinces: [{ p: 2, q: 0, sites, entries: [entry('35', 40, { faction: 0 }), entry('36', 41, { faction: 0 })] }] });
    kin.fs.overviews.set(2, { provinces: [{ p: 2, q: 0, sites: [0, 0, 1, 1, ...Array(8).fill(0)], owners: [255, 255, 0, 2, ...Array(8).fill(255)] }] });
    assert.deepEqual(readFacts(kin.fs, kin.model).standing.map(h => [h.id, h.own, h.faction, h.garrison]), [['35', false, 0, true], ['36', false, 0, false]]);
    assert.deepEqual(farFlags(castOf(readFacts(kin.fs, kin.model))).map(f => f.hosts), [['host:36']], 'the one in its nation\'s village has no flag');
  }
});

test('what the far flags\' marks are read from, as the page\'s records give it: the viewer the map\'s own marks take — the viewer\'s nation; on a page that names none, the survey\'s where it is not the spectator\'s — and the public relations of each Province that has a host of another the list holds, as the map\'s own tiles read them; with them, each flag carries the mark the map\'s own pill of that host carries', () => {
  // (the map's own rule, as text: map/sprites.mjs takes the viewer so — ㉔-3: no relation is drawn for nobody —, and
  // a tile's relations from the Province record the page holds; people/units.mjs marks an ally and a foe alone)
  const sprites = sourceOf('permutation-server/web/frontier/map/sprites.mjs');
  for (const line of ['const relViewer = Number.isInteger(viewerFaction) ? viewerFaction : survey && !survey.showAll && Number.isInteger(survey.faction) ? survey.faction : null;', 't.rel = e.prov?.relations ?? 0;']) assert.ok(sprites.includes(line), `map/sprites.mjs: ${line}`);
  assert.ok(sourceOf('permutation-server/web/frontier/people/units.mjs').includes("const RELATION_MARKED = rel => rel === 'ally' || rel === 'hostile';"), 'people/units.mjs RELATION_MARKED');
  // (nation 0 at peace with Fjordal (4) in Province (2, 0), and Fjordal with it: bits 0·8+4 and 4·8+0)
  const PACT = (1n << 4n) | (1n << 32n);
  const made = () => page({ sight: (p, q) => (p === 4 ? 2 : 3), rows: [row('21', 9)], own: ['22'], provinces: [
    { p: 2, q: 0, relations: PACT, entries: [entry('31', 20), entry('32', 21, { faction: 4 }), entry('21', 9, { faction: 0 })] },
    { p: 3, q: 0, entries: [entry('33', 5)] },                                       // a record that says no relations: none (0)
    { p: 4, q: 0, relations: 7n, entries: [entry('34', 5)] },                        // its one host on a tile out of sight
    { p: 5, q: 0, relations: 9n, entries: [entry('35', 5, { faction: 0 })] },        // a host of the viewer's own nation, another player's
    { p: 6, q: 0, relations: 3n, entries: [] },                                      // no host
    { p: 7, q: 0, relations: 5n, entries: [entry('22', 4, { faction: 0 })] },        // the viewer's own alone
  ] });
  const x = made(), facts = readFacts(x.fs, x.model);
  // of the Provinces that have a host of another in the list alone — nothing is read for it that the list has not
  // read already —, in the order the page holds them; the bits as the record has them
  assert.deepEqual([facts.relations.viewer, [...facts.relations.of]], [0, [['2,0', PACT], ['3,0', 0], ['5,0', 9n]]]);
  assert.deepEqual(facts.standing.map(h => h.id), ['31', '32', '21', '33', '35']);
  assert.equal('borders' in facts, false, 'and no borders: they left the far views on 2026-12-07 (FARVIEW-2.ja.md, 案 A)');
  // the viewer the marks take: the viewer's nation; on a page that names none, the survey's — not the spectator's,
  // who sees every tile —; nobody's, and no mark, where neither says one
  const viewerAs = (viewerFaction, survey = {}) => { const y = made(); y.model.viewerFaction = viewerFaction; Object.assign(y.model.survey, survey); return readFacts(y.fs, y.model).relations.viewer; };
  assert.deepEqual([viewerAs(null, { faction: 3 }), viewerAs(null, { faction: 3, showAll: true }), viewerAs(null, { faction: null }), viewerAs(null), viewerAs(undefined, { faction: 5 }), viewerAs(2, { faction: 3, showAll: true }), viewerAs(1, { faction: 3 })], [3, null, null, null, 5, 2, 1]);
  // with them, the flags of the far views: another nation's at war with the viewer's — a foe —, Fjordal's — an ally —,
  // the viewer's own nation's other player — an ally —, the viewer's own — none; a record that says no relations: a foe
  const cast = castOf(facts), rel = facts.relations;
  const flags = farFlags(cast, { viewer: rel.viewer, relationsAt: (p, q) => rel.of.get(`${p},${q}`) ?? 0 });
  assert.deepEqual(flags.map(f => [`${f.at.p},${f.at.q},${f.at.tile}`, f.hosts.join(), f.rel ?? null]).sort(), [
    ['2,0,20', 'host:31', 'hostile'], ['2,0,21', 'host:32', 'ally'], ['2,0,9', 'host:21', null], ['3,0,5', 'host:33', 'hostile'], ['5,0,5', 'host:35', 'ally'],
  ].sort());
  // …as the map's own pill of each says it (map/relation.mjs relationOf, as map/sprites.mjs asks it of a token)
  for (const f of flags.filter(f => !f.own)) assert.equal(f.rel, relationOf(rel.viewer, f.faction, rel.of.get(`${f.at.p},${f.at.q}`) ?? 0), f.hosts.join());
  // a viewer the marks take none of: no flag carries a mark
  const watcher = made(); watcher.model.viewerFaction = null;
  const seen = readFacts(watcher.fs, watcher.model);
  assert.deepEqual(farFlags(castOf(seen), { viewer: seen.relations.viewer, relationsAt: (p, q) => seen.relations.of.get(`${p},${q}`) ?? 0 }).filter(f => f.rel).length, 0);
  // an old record (held for more than a turn) is not read — its hosts are not listed, and its relations not taken
  x.clock.now = (BELL + 2) * BELL_SECS;
  assert.deepEqual([...readFacts(x.fs, x.model).relations.of], []);
});

test('a Province record tells of now for as long as the page has held it no longer than a turn — counted from when the PAGE first held that record, not from a number in it', () => {
  assert.equal(SEEN_MAX_AGE, 1);
  // (the viewer's own 21 stands — on its own village — in the Province whose record the page holds; its own 22 in a
  // Province the page holds no record of — the board made that row otherwise —; its own 28 has just arrived there,
  // its seal open: the page's list of marches tells that one, not a roster)
  const old = page({ rows: [row('21', 9, { home: true }), row('22', 9, { p: 5, q: 5 })], provinces: [{ p: 2, q: 0, entries: [entry('31', 20)] }], arrivals: [{ id: '28', p: 2, q: 0, tile: 36, unit: 0, troops: 300, stamina: 80 }] });
  // whatever turn the record carries: with a herald that is the turn its Province was last resolved through, which
  // lags many turns behind for a quiet Province and says nothing of when the record was read
  for (const bell of [BELL, BELL - 1, BELL - 2, BELL - 30, 0, undefined, BELL + 5]) { old.fs.provinces.get('2,0').bell = bell; assert.deepEqual(ids(old), ['31', '21', '28', '22'], `a record that carries turn ${bell}, just read`); }
  // the same record, held on: told through the turn after the one it was found in, and not after
  old.clock.now = (BELL + 1) * BELL_SECS; assert.deepEqual(ids(old), ['31', '21', '28', '22'], 'the turn after');
  old.clock.now = (BELL + 2) * BELL_SECS - 1; assert.deepEqual(ids(old), ['31', '21', '28', '22'], 'the last second of the turn after');
  // (the viewer's OWN host too — on its own village as anywhere —: the board makes its row of that very record, and a
  // record the page does not read again — its host fell away from home, and the viewer's own record lists it no
  // more — kept its gold flag for good. Not the host whose seal is open: no roster tells that one)
  old.clock.now = (BELL + 2) * BELL_SECS; assert.deepEqual(ids(old), ['22', '28'], 'the second turn after: the hosts of that record are left out, the viewer\'s own with them — the row that is made of no record stays, and the host that has just arrived');
  old.clock.now = (BELL + 40) * BELL_SECS; assert.deepEqual(ids(old), ['22', '28']);
  // …whatever turn it carries then
  for (const bell of [BELL + 40, BELL + 39, undefined]) { old.fs.provinces.get('2,0').bell = bell; assert.deepEqual(ids(old), ['22', '28'], `held for forty turns, carrying turn ${bell}`); }
  // the page reads the Province again — a new record in the old one's place (controller.mjs loadEnvelope) —: told again
  old.fs.provinces.set('2,0', { ...old.fs.provinces.get('2,0'), bell: BELL - 30 });
  assert.deepEqual(ids(old), ['31', '21', '28', '22'], 'a record just read, though it carries a turn seventy turns ago');
  // the Province of the viewer's own village is no exception: the hosts of others in it are left out of an old record as anywhere
  const home = page({ provinces: [{ p: 2, q: 0, entries: [entry('31', 20)] }] });
  home.fs.holdings = [{ p: 2, q: 0, site: 0, gen: 0, tile: 30, transit: [] }];
  assert.deepEqual(ids(home), ['31']);
  home.clock.now = (BELL + 2) * BELL_SECS;
  assert.deepEqual(ids(home), []);
  // a record that is none (the page's map holds something else under that Province): the row is taken as it is
  for (const none of [null, 5, 'x']) { const odd = page({ rows: [row('21', 9)] }); odd.fs.provinces.set('2,0', none); odd.clock.now = (BELL + 40) * BELL_SECS; assert.deepEqual(ids(odd), ['21'], `a record that is ${JSON.stringify(none)}`); }
  // a record the page came to hold while nothing was drawn — no cast was made — is found by the look the living map
  // takes once a second (`markFound`), and is counted from then: not from the first cast made much later
  const hidden = page({ provinces: [{ p: 2, q: 0, entries: [entry('31', 20)] }] });
  markFound(hidden.fs);
  hidden.clock.now = (BELL + 2) * BELL_SECS;
  assert.deepEqual(ids(hidden), [], 'found two turns ago by the once-a-second look');
  const unseen = page({ provinces: [{ p: 2, q: 0, entries: [entry('31', 20)] }] });
  unseen.clock.now = (BELL + 2) * BELL_SECS;
  assert.deepEqual(ids(unseen), ['31'], 'never looked at before: found now');
  // (the look takes nothing before the page knows the chain's time — a record looked at then is found by the next
  // look, not "at second 0" —, and is not thrown by a page with no records)
  const early = page({ provinces: [{ p: 2, q: 0, entries: [entry('31', 20)] }] }), clockOf = early.fs.chain.now;
  for (const t of [0, null, undefined, NaN, -5]) { early.fs.chain.now = () => t; markFound(early.fs); }
  early.fs.chain.now = clockOf;
  assert.deepEqual(ids(early), ['31'], 'looked at before the page knew the time: found now');
  assert.doesNotThrow(() => { markFound(null); markFound({}); markFound({ chain: { now: () => 5 }, provinces: new Map([['1,1', null], ['1,2', 7]]) }); });
  // no records at all: no list, and no error
  const bare = page();
  assert.deepEqual(readFacts(bare.fs, bare.model).standing, []);
  bare.fs.provinces.set('9,9', { bell: BELL, province: null }); bare.fs.provinces.set('8,8', null); bare.fs.provinces.set('7,7', 5);
  assert.deepEqual(readFacts(bare.fs, bare.model).standing, []);
});

test('a host of the viewer\'s own that marched on while the page read nothing: the old record of the Province it left does not take its flag — the rosters that are not old are read again, and the host stands where a fresh one has it; one that no fresh record has stands nowhere', () => {
  // (rows as the board itself makes them — map/board.mjs ownHostRows —, of a village of the viewer's own and real host numbers)
  const HOLD = { p: 2, q: 0, site: 0, gen: 0, tile: 30, transit: [] }, H = hostId({ p: 2, q: 0, site: 0, gen: 0, seq: 1 }), G = hostId({ p: 2, q: 0, site: 0, gen: 0, seq: 2 });
  const own = (id, tile, more = {}) => ({ id, state: 1, tile, faction: 0, unit: 0, troops: 600000, staminaValue: 120, staminaBell: 0, readyBell: 0, fromBell: 0, pendOp: 0, ...more });
  const x = page();
  x.fs.holdings = [HOLD];
  const put = (p, q, entries) => x.fs.provinces.set(`${p},${q}`, { bell: BELL, province: { p, q, entries, sites: Array(12).fill(-1) } });
  const board = () => { x.model.survey.board.hosts = ownHostRows({ ...x.fs, nowBell: BELL }); return x.model.survey.board.hosts.map(h => [h.id, h.p, h.q, h.tile, h.standing]); };
  const stands = () => readFacts(x.fs, x.model).standing.map(h => [h.id, h.p, h.q, h.tile, h.own, h.troops]);
  // H stands in Province (3, 0), G in (5, 0)
  put(3, 0, [own(H, 9)]); put(5, 0, [own(G, 4)]);
  assert.deepEqual(board(), [[String(H), 3, 0, 9, true], [String(G), 5, 0, 4, true]]);
  assert.deepEqual(stands(), [[String(H), 3, 0, 9, true, 600], [String(G), 5, 0, 4, true, 600]]);
  // two turns on. The page was hidden and read nothing; now it reads the Provinces its own record lists hosts in:
  // H has marched on to (4, 0); G fell. (3, 0) and (5, 0) are read no more, and their old records still have the two
  x.clock.now = (BELL + 2) * BELL_SECS + 5;
  put(4, 0, [own(H, 12, { troops: 550000 })]);
  // (the board keeps the first roster it finds H standing in — the old one —, and G's)
  assert.deepEqual(board(), [[String(H), 3, 0, 9, true], [String(G), 5, 0, 4, true]]);
  assert.deepEqual(stands(), [[String(H), 4, 0, 12, true, 550]], 'H where the fresh record has it, with what that record says of it; G, which no fresh record has, nowhere');
  assert.deepEqual(castOf(readFacts(x.fs, x.model)).map(a => [a.id, a.place, a.own]), [[`host:${H}`, { p: 4, q: 0, tile: 12 }, true]]);
  // …and it is told once, as the viewer's own: the fresh roster's entry of it is not told a second time as another's
  x.model.survey.ownHosts = new Set([String(H), String(G)]);
  assert.deepEqual(stands().map(h => h[0]), [String(H)]);
  // a fresh record that has H mustered for a turn that has begun: it stands there (the board is asked with the turn now)
  put(4, 0, [own(H, 12, { state: 2, fromBell: BELL })]);
  assert.deepEqual(stands(), [[String(H), 4, 0, 12, true, 600]]);
  // …forming for a turn that has not begun, or sealed for a march: it does not stand there
  put(4, 0, [own(H, 12, { state: 2, fromBell: BELL + 9 })]);
  assert.deepEqual(stands(), []);
  put(4, 0, [own(H, 12, { state: 3 })]);
  assert.deepEqual(stands(), []);
  // two fresh records have H — the one it is sealed in for a march, read first, and the one it stands in —: the one
  // it stands in is its row (as the board keeps a second roster's entry only when it stands and the first did not)
  put(6, 0, [own(H, 7)]);
  assert.deepEqual(stands(), [[String(H), 6, 0, 7, true, 600]]);
  x.fs.provinces.delete('6,0');
  // the old records read again: the board's rows are of fresh records, and are taken as the map was given them
  put(3, 0, [own(H, 9)]); put(4, 0, []); put(5, 0, []);
  assert.deepEqual([board(), stands()], [[[String(H), 3, 0, 9, true]], [[String(H), 3, 0, 9, true, 600]]]);
});

test('the row asked again is the fresh record\'s in all it says — its place in that roster, its stamina, whether it can be ordered, whether it is at home, whether it is on a march — and is the row the board itself makes of that record; asking again writes nothing of the board\'s own memory', () => {
  const HOLD = { p: 2, q: 0, site: 0, gen: 0, tile: 30, transit: [] }, H = hostId({ p: 2, q: 0, site: 0, gen: 0, seq: 1 }), K = hostId({ p: 2, q: 0, site: 0, gen: 0, seq: 3 });
  const own = (id, tile, more = {}) => ({ id, state: 1, tile, faction: 0, unit: 0, troops: 600000, staminaValue: 120, staminaBell: 0, readyBell: 0, fromBell: 0, pendOp: 0, ...more });
  /** A page two turns after it last read anything; `old`: it still holds the records of then — H first in the roster of (3, 0), rested and whole; K in (5, 0), away from home. */
  const made = ({ old = true } = {}) => {
    const x = page();
    x.fs.holdings = [HOLD];
    const put = (p, q, entries) => x.fs.provinces.set(`${p},${q}`, { bell: BELL, province: { p, q, entries, sites: Array(12).fill(-1) } });
    if (old) { put(3, 0, [own(H, 9)]); put(5, 0, [own(K, 4)]); readFacts(x.fs, x.model); }
    x.clock.now = (BELL + 2) * BELL_SECS + 5;
    // the fresh records: H in (4, 0) behind another nation's host, tired — 30 four turns before the board's turn, so
    // 34 by now: the roster is read as of the board's turn, not of the season's first —, at rest until a later turn;
    // K at home
    put(4, 0, [entry('31', 20), own(H, 12, { troops: 550000, staminaValue: 30, staminaBell: BELL - 4, readyBell: BELL + 5 })]);
    put(2, 0, [own(K, 30, { troops: 200000 })]);
    x.model.survey.board.hosts = ownHostRows({ ...x.fs, nowBell: BELL });
    return x;
  };
  const list = x => readFacts(x.fs, x.model).standing.map(h => [h.id, h.p, h.q, h.tile, h.own, h.troops, h.stamina, h.ready, h.home, h.garrison, h.order]);
  // the board's rows are the OLD records' (it keeps the first roster it finds a host in): each is asked again
  const x = made();
  assert.deepEqual(x.model.survey.board.hosts.map(h => [h.id, h.p, h.q, h.tile]), [[String(H), 3, 0, 9], [String(K), 5, 0, 4]]);
  const through = list(x);
  assert.deepEqual(through, [
    ['31', 4, 0, 20, false, 400, 90, false, false, false, 0],
    [String(H), 4, 0, 12, true, 550, 34, false, false, false, 1],     // behind the other host in THAT roster; tired; at rest: no pip
    [String(K), 2, 0, 30, true, 200, 120, true, true, true, 0],       // on its own village
  ]);
  // …and it is the row the board itself makes of those records: a page that holds the fresh records alone lists the same
  const alone = made({ old: false });
  assert.deepEqual(alone.model.survey.board.hosts.map(h => [h.id, h.p, h.q, h.tile]), [[String(H), 4, 0, 12], [String(K), 2, 0, 30]]);
  assert.deepEqual(list(alone), through);
  // a march of H's is still listed — arrived, its road begun on the tile the OLD record has H on —: whether H is on
  // that march is asked of the fresh row, and H stands where the fresh record has it
  const y = made();
  y.model.survey.board.marches = [{ host: String(H), departBell: BELL, arriveBell: BELL + 2, route: { p: 3, q: 0, tile: 9, dirs: [0] }, hexes: [], dest: { p: 4, q: 0, tile: 12 }, known: false, arrived: true, open: true }];
  assert.deepEqual(list(y), through);
  // (…and a march whose road began on the tile the FRESH record has it on takes its flag: that roster is the stale one)
  y.model.survey.board.marches[0].route = { p: 4, q: 0, tile: 12, dirs: [0] };
  assert.deepEqual(list(y).map(h => h[0]).sort(), [String(K), '31'].sort());
  // asking again writes nothing of the board's own memory of its hosts (map/board.mjs keeps what the rosters last
  // said of each — its kind and number — for a host on the road that no roster holds): after the facts were read,
  // the board's row of H on the road says what the BOARD last saw of it — the first roster's 600, not the 550 the
  // fresh record says (a first mending asked the board's own function a second time, of the fresh records alone,
  // and the map's own row said 550 with the living map on and 600 with it off)
  const z = made();
  readFacts(z.fs, z.model);
  for (const k of ['3,0', '4,0']) z.fs.provinces.get(k).province.entries = [];
  z.fs.marches = [{ entry: { host: String(H) }, transit: null, facts: { pipeline: 'open' } }];
  assert.deepEqual(ownHostRows({ ...z.fs, nowBell: BELL }).filter(r => r.id === String(H)).map(r => [!!r.road, r.troops]), [[true, 600]]);

  // every field of the row read again that the far views use is the fresh record's own — three hosts that tell them
  // apart, each moved on from the old record of (3, 0) to the fresh one of (4, 0): a Scout, tired (it can be ordered
  // all the same: its kind says so); a rested host that is at rest until a later turn (it cannot); and a host that
  // stands abroad on a tile with the NUMBER of its village's tile (it is not at home)
  const S = hostId({ p: 2, q: 0, site: 0, gen: 0, seq: 4 }), R = hostId({ p: 2, q: 0, site: 0, gen: 0, seq: 5 }), A = hostId({ p: 2, q: 0, site: 0, gen: 0, seq: 6 });
  const three = ({ old = true } = {}) => {
    const v = page();
    v.fs.holdings = [HOLD];
    const put = (p, q, entries) => v.fs.provinces.set(`${p},${q}`, { bell: BELL, province: { p, q, entries, sites: Array(12).fill(-1) } });
    if (old) { put(3, 0, [own(S, 1), own(R, 2), own(A, 3)]); readFacts(v.fs, v.model); }
    v.clock.now = (BELL + 2) * BELL_SECS + 5;
    put(4, 0, [own(S, 13, { unit: 6, staminaValue: 10, staminaBell: BELL }), own(R, 14, { readyBell: BELL + 5 }), own(A, HOLD.tile)]);
    v.model.survey.board.hosts = ownHostRows({ ...v.fs, nowBell: BELL });
    return v;
  };
  const moved = three();
  assert.deepEqual(moved.model.survey.board.hosts.map(h => [h.id, h.p, h.tile]), [[String(S), 3, 1], [String(R), 3, 2], [String(A), 3, 3]], 'the board\'s rows are the old record\'s');
  const rows = list(moved);
  assert.deepEqual(rows, [
    [String(S), 4, 0, 13, true, 600, 10, true, false, false, 0],        // a Scout: the pip, tired as it is
    [String(R), 4, 0, 14, true, 600, 120, false, false, false, 1],      // rested, and at rest until a later turn: no pip
    [String(A), 4, 0, HOLD.tile, true, 600, 120, true, false, false, 2], // on tile 30 of ANOTHER Province: not at home
  ]);
  assert.deepEqual(list(three({ old: false })), rows, 'as the board itself makes them of the fresh record');
  // …and of every village of the viewer's: a host of a second village that moved on is read again like one of the first
  const HOLD2 = { p: 6, q: 0, site: 1, gen: 0, tile: 8, transit: [] }, W = hostId({ p: 6, q: 0, site: 1, gen: 0, seq: 1 });
  const second = page();
  second.fs.holdings = [HOLD, HOLD2];
  const put2 = (p, q, entries) => second.fs.provinces.set(`${p},${q}`, { bell: BELL, province: { p, q, entries, sites: Array(12).fill(-1) } });
  put2(7, 0, [own(W, 3)]); readFacts(second.fs, second.model);
  second.clock.now = (BELL + 2) * BELL_SECS + 5;
  put2(8, 0, [own(W, 5, { troops: 450000 })]);
  second.model.survey.board.hosts = ownHostRows({ ...second.fs, nowBell: BELL });
  assert.deepEqual(second.model.survey.board.hosts.map(h => [h.id, h.p, h.tile]), [[String(W), 7, 3]]);
  assert.deepEqual(readFacts(second.fs, second.model).standing.map(h => [h.id, h.p, h.q, h.tile, h.own, h.troops]), [[String(W), 8, 0, 5, true, 450]]);
});

test('a host the public log says has set out no longer stands on the tile it left, whatever its roster still says — whoever holds its village; and it stands where it arrived', () => {
  // (seen on the sample world, 2026-11-24: a flag and the mark of a departure for one host on one tile)
  // (hosts of the village on site 0 of province (2, 0), which the rings' overview says is Cinder's: a host's number
  // names its village — faddr.mjs —, and the page asks the overviews whose that village is)
  const H = seq => hostId({ p: 2, q: 0, site: 0, gen: 0, seq }).toString();
  const entries = [entry(H(1), 20), entry(H(2), 21), entry(H(3), 22), entry(H(4), 23), entry(H(6), 24), entry(H(7), 21)];
  const cinder = fs => fs.overviews.set(2, { provinces: [{ p: 2, q: 0, sites: [1, ...Array(11).fill(0)], owners: [2, ...Array(11).fill(255)] }] });
  // 1 is on the road (the page's own list of departures has it); 2 has arrived this turn, somewhere, sealed (its
  // record is in the public log); 4 left tile 40 — its roster holds it on tile 23, where it arrived; 6 left tile 24
  // of ANOTHER province and stands on tile 24 of this one; 7 stands on tile 21, which 2 left
  const log = [leave(H(2), 21, BELL), leave(H(4), 40, BELL - 1), leave(H(6), 24, BELL - 1, 3)];
  const { fs, model } = page({ provinces: [{ p: 2, q: 0, entries }], departures: [{ host: H(1), p: 2, q: 0, tile: 20, faction: 2, troops: 400, arriveBell: BELL + 1 }], chronicle: log });
  cinder(fs);
  const facts = readFacts(fs, model);
  assert.deepEqual(facts.due.map(d => d.host), [H(2), H(4), H(6)], 'the marches whose turn has come are read from the public log');
  assert.deepEqual(facts.standing.map(h => h.id), [H(3), H(4), H(6), H(7)], '1 and 2 have set out from the tiles their roster shows them on');
  // their seals are their marks: one actor a host
  const cast = castOf(facts);
  assert.deepEqual(cast.map(a => a.id).sort(), [`host:${H(3)}`, `host:${H(4)}`, `host:${H(6)}`, `host:${H(7)}`, `seal:${H(1)}`, `seal:${H(2)}`].sort());
  // without those records each stands, as its roster says
  const calm = page({ provinces: [{ p: 2, q: 0, entries }] });
  cinder(calm.fs);
  assert.deepEqual(ids(calm), [H(1), H(2), H(3), H(4), H(6), H(7)]);
  // a village whose holder the page does not know (no overview names it): no seal is told of its hosts — and a host
  // of it that has set out does not go on standing where it left either
  const nameless = page({ provinces: [{ p: 2, q: 0, entries }], chronicle: [leave(H(2), 21, BELL), leave(H(1), 20, BELL + 3)] });
  assert.deepEqual(readFacts(nameless.fs, nameless.model).due, [], 'no seal: whose it is is not known');
  assert.deepEqual(ids(nameless), [H(3), H(4), H(6), H(7)]);
  // how long a march of the log is read for that: on the road, and while its arrival turn is not more than two turns
  // past — after that the roster is the Province's word again (a host that was turned back stands where it left)
  for (const [arrive, gone] of [[BELL + 9, true], [BELL, true], [BELL - 1, true], [BELL - 2, true], [BELL - 3, false], [BELL - 30, false]]) {
    const x = page({ provinces: [{ p: 2, q: 0, entries: [entry(H(2), 21)] }], chronicle: [leave(H(2), 21, arrive)] });
    assert.deepEqual(ids(x), gone ? [] : [H(2)], `a march that arrives in turn ${arrive}`);
  }
  // a record that is not a departure, or has no turn, takes nothing
  const odd = page({ provinces: [{ p: 2, q: 0, entries: [entry(H(2), 21)] }], chronicle: [{ record: { name: 'REVEAL', host_id: H(2), arrive: BELL, p: 2, q: 0, tile: 21 } }, { record: { name: 'DEPART', host_id: H(2), origin_p: 2, origin_q: 0, origin_tile: 21 } }, null, {}] });
  assert.deepEqual(ids(odd), [H(2)]);
});

test('a host whose seal is open: from afar the cast holds both its opened seal and — once a roster holds it — the host; near, the map\'s own token of the host takes the opened seal\'s place', () => {
  const H = seq => hostId({ p: 2, q: 0, site: 0, gen: 0, seq }).toString();
  const opened = (held, more = {}) => {
    const x = page({ provinces: [{ p: 2, q: 0, sites: more.sites, entries: held ? [entry(H(5), 30)] : [] }], chronicle: [leave(H(5), 40, BELL), { record: { name: 'REVEAL', host_id: H(5), arrive: BELL, p: 2, q: 0, tile: 30 } }] });
    x.fs.overviews.set(2, { provinces: [{ p: 2, q: 0, sites: [1, more.village ? 1 : 0, ...Array(10).fill(0)], owners: [2, more.village ? 2 : 255, ...Array(10).fill(255)] }] });
    return x;
  };
  const before = opened(false), after = opened(true);
  const castIds = (x, how) => castOf(readFacts(x.fs, x.model, how)).map(a => a.id).sort();
  assert.deepEqual(castIds(before), [`landed:${H(5)}`], 'not in the roster yet: its opened seal');
  // from afar (the map makes no tokens there): both actors — which of the two is drawn is the far painter's to say,
  // picture by picture (the test before this one)
  assert.deepEqual(castIds(after), [`host:${H(5)}`, `landed:${H(5)}`]);
  const marks = (x, flags) => { const cast = castOf(readFacts(x.fs, x.model)), d = [], f = []; paintAfar(recorder(), { zoom: 0.42, lod: 'province', still: true }, cast, { drawn: d, flags }); if (flags) paintFarFlags(recorder(), cast, { zoom: 0.42, lod: 'province', drawn: f }); return [...d, ...f].map(m => m.part); };
  assert.deepEqual(marks(after, true), ['far:host'], 'a picture with its flags: the flag');
  assert.deepEqual(marks(after, false), ['far:landed'], 'a picture without: the opened seal — never neither');
  assert.deepEqual(marks(before, true), ['far:landed']);
  // (it arrived on a village of its own nation: no flag from afar — the opened seal stays its mark)
  const home = opened(true, { village: true, sites: [40, 30, ...Array(10).fill(-1)] });
  assert.deepEqual(readFacts(home.fs, home.model).standing.map(h => h.garrison), [true]);
  assert.deepEqual(marks(home, true), ['far:landed']);
  // near, the map's own tokens say whether the board shows a host: with tokens that do not name it the opened seal
  // stays — the tile view's rule, as it was —, and with one that does it goes
  assert.deepEqual(castIds(after, { tokens: [] }), [`host:${H(5)}`, `landed:${H(5)}`]);
  assert.deepEqual(castIds(after, { tokens: [{ hosts: [H(5)] }] }), [`host:${H(5)}`]);
  assert.deepEqual(castIds(before, { tokens: [{ hosts: [H(5)] }] }), []);
});

test('the viewer\'s own host that is on a march does not stand where it set out, also when this browser does not hold the march\'s order; one whose seal is open stands where it arrived', () => {
  const stand = x => readFacts(x.fs, x.model).standing.map(h => [h.id, h.tile, h.ready]);
  const at9 = [row('21', 9), row('22', 10)];
  // (a march of the board: `known` — this browser holds its sealed order, with its route —, `arrived` — its arrival turn has begun)
  const march = (more = {}) => ({ host: '21', departBell: BELL - 1, arriveBell: BELL + 1, route: null, hexes: [], dest: null, known: false, arrived: false, open: false, ...more });
  assert.deepEqual(stand(page({ rows: at9 })), [['21', 9, true], ['22', 10, true]], 'no march: both stand, and can be ordered');
  // on the road by the Holding's own transit record — the order sealed in another browser: no flag at home
  assert.deepEqual(stand(page({ rows: at9, marches: [march()] })), [['22', 10, true]]);
  assert.deepEqual(stand(page({ rows: at9, marches: [march({ known: true, route: { p: 2, q: 0, tile: 9, dirs: [0] }, dest: AT(30) })] })), [['22', 10, true]]);
  // its arrival turn has begun and nothing says where it set out from: the roster's word stands
  assert.deepEqual(stand(page({ rows: at9, marches: [march({ arriveBell: BELL, arrived: true })] })), [['21', 9, true], ['22', 10, true]]);
  // …with its route held: a row still on the tile the route began on is the old roster's — it is not there
  assert.deepEqual(stand(page({ rows: at9, marches: [march({ known: true, arriveBell: BELL, arrived: true, route: { p: 2, q: 0, tile: 9, dirs: [0] }, dest: AT(30) })] })), [['22', 10, true]]);
  // …and a row on another tile than the route began on is where it arrived: it stands there
  assert.deepEqual(stand(page({ rows: [row('21', 30), row('22', 10)], marches: [march({ known: true, arriveBell: BELL - 3, arrived: true, open: true, route: { p: 2, q: 0, tile: 9, dirs: [0] }, dest: AT(30) })] })), [['21', 30, true], ['22', 10, true]]);
  assert.deepEqual(stand(page({ rows: at9, marches: [march({ known: true, arriveBell: BELL, arrived: true, route: { p: 3, q: 0, tile: 9, dirs: [0] }, dest: AT(30) })] })), [['21', 9, true], ['22', 10, true]], 'the same tile number of another province is another tile');
  // (…of the province beside it along the OTHER axis too — the host marched from tile 9 of one Province onto tile 9 of the next, and stands there)
  assert.deepEqual(stand(page({ rows: at9, marches: [march({ known: true, arriveBell: BELL, arrived: true, route: { p: 2, q: 1, tile: 9, dirs: [0] }, dest: AT(30) })] })), [['21', 9, true], ['22', 10, true]]);
  assert.deepEqual(stand(page({ rows: at9, marches: [march({ known: true, arriveBell: BELL, arrived: true, route: { p: 2, q: 0, tile: 10, dirs: [0] }, dest: AT(30) })] })), [['21', 9, true], ['22', 10, true]], 'a route that began on another tile of the same Province: of host 21, which stands on tile 9');
  // a march with no arrival turn said takes nothing; a march of another host takes nothing of this one
  assert.deepEqual(stand(page({ rows: at9, marches: [march({ arriveBell: null })] })), [['21', 9, true], ['22', 10, true]]);
  assert.deepEqual(stand(page({ rows: at9, marches: [march({ host: '210' })] })), [['21', 9, true], ['22', 10, true]]);
  // a host whose seal is open stands on its destination, in no roster there yet (the board's `arrivals`): it is
  // listed there, the viewer's own, not to be ordered — once, also when a row tells it
  const landed = page({ rows: [row('22', 10)], arrivals: [{ id: '28', p: 2, q: 0, tile: 36, unit: 3, troops: 300, stamina: 80 }, { id: '22', p: 2, q: 0, tile: 37, unit: 0, troops: 600, stamina: 120 }, { id: '29', p: 2, q: 0, tile: PROVINCE_TILES, unit: 0, troops: 1, stamina: 1 }] });
  const got = readFacts(landed.fs, landed.model).standing;
  assert.deepEqual(got.map(h => [h.id, h.own, h.tile, h.unit, h.troops, h.stamina, h.ready, h.home, h.garrison, h.arrived ?? false]), [['22', true, 10, 0, 600, 120, true, false, false, false], ['28', true, 36, 3, 300, 80, false, false, false, true]]);
  assert.deepEqual(castOf(readFacts(landed.fs, landed.model)).map(a => [a.id, a.evidence.record]), [['host:22', 'Province.entries'], ['host:28', 'ArrivalSlot']]);
  // (while the page knows the stage of its arrival turn, that host is the cast's `pending`: one actor, not two)
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }];
  const waits = page({ arrivals: [{ id: '28', p: 2, q: 0, tile: 36, unit: 3, troops: 300, stamina: 80 }], marches: [march({ host: '28', known: true, arriveBell: BELL, arrived: true, open: true, hexes: road, route: { p: 2, q: 0, tile: 9, dirs: [0] }, dest: AT(36) })], list: [{ entry: { host: '28' }, facts: { pipeline: 'revealing' } }] });
  assert.deepEqual(castOf(readFacts(waits.fs, waits.model)).map(a => a.id), ['pending:28']);
  waits.fs.marches = [{ entry: { host: '28' }, facts: {} }];
  assert.deepEqual(castOf(readFacts(waits.fs, waits.model)).map(a => a.id), ['host:28'], 'the stage not read: it stands there by its open seal');
});

test('from the page\'s records to the far picture: hosts added on unseen tiles change nothing of what is drawn — wherever they are in the roster, whatever nation they are of', () => {
  const entries = [entry('31', 20), entry('32', 21, { faction: 4 }), entry('33', 21)];
  // (before, between and after the seen ones in the roster; one of the viewer's own nation; one province more)
  const crowded = [entry('41', 40), entries[0], entry('42', 41, { faction: 5, troops: 9000000 }), entry('44', 42, { faction: 0 }), entries[1], entries[2], entry('45', 43, { state: 2, fromBell: BELL + 1 })];
  for (const level of [0, 1, 2]) {
    const sight = (p, q, tile) => (p === 2 && q === 0 && tile < 30 ? 3 : level);
    const a = page({ sight, rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries }] }), b = page({ sight, rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries: crowded }, { p: 3, q: 0, entries: [entry('43', 5)] }] });
    assert.deepEqual(readFacts(b.fs, b.model).standing, readFacts(a.fs, a.model).standing, `level ${level}: the list`);
    const ca = castOf(readFacts(a.fs, a.model)), cb = castOf(readFacts(b.fs, b.model));
    assert.deepEqual(cb, ca, `level ${level}: the cast`);
    assert.deepEqual(ca.filter(x => x.kind === 'host').map(x => [x.id, x.order]), [['host:21', 3], ['host:31', 0], ['host:32', 1], ['host:33', 2]]);
    for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
      const ga = recorder(), gb = recorder(), da = [], db = [];
      paintFarFlags(ga, ca, { zoom, lod, drawn: da }); paintFarFlags(gb, cb, { zoom, lod, drawn: db });
      assert.ok(ga.calls.length > 10);
      assert.deepEqual(gb.calls, ga.calls, `level ${level}, ${lod}`);
      assert.deepEqual(db, da);
    }
    // the viewer's own host IN the roster, with another nation's host on its tile after it: unseen hosts before
    // it in the roster — which move its place there — change neither the list nor the order the two flags sit in
    const pair = [entry('21', 9, { faction: 0 }), entry('31', 9)], shifted = [entry('41', 40), entry('46', 44, { faction: 0 }), pair[0], entry('47', 45), pair[1]];
    const c = page({ sight, rows: [row('21', 9)], own: ['21'], provinces: [{ p: 2, q: 0, entries: pair }] }), d = page({ sight, rows: [row('21', 9)], own: ['21'], provinces: [{ p: 2, q: 0, entries: shifted }] });
    assert.deepEqual(readFacts(d.fs, d.model).standing, readFacts(c.fs, c.model).standing, `level ${level}: the list, the viewer's own in the roster`);
    assert.deepEqual(readFacts(c.fs, c.model).standing.map(h => [h.id, h.own, h.order]), [['21', true, 0], ['31', false, 1]]);
    const seats = x => farFlags(castOf(readFacts(x.fs, x.model))).map(f => [f.hosts.join(), f.i]);
    assert.deepEqual([seats(c), seats(d)], [[['host:21', 0], ['host:31', 1]], [['host:21', 0], ['host:31', 1]]], `level ${level}: the viewer's own first, as the roster has it`);
  }
});

test('a slip in the list of the hosts that stand leaves that list empty and is told of — the rest of the facts, and with them the near view\'s cast, are as they were', () => {
  const x = page({ rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries: [entry('31', 20)] }], chronicle: [leave('900', 20, BELL + 1)] });
  const whole = readFacts(x.fs, x.model);
  assert.deepEqual(whole.standing.map(h => h.id), ['31', '21']);
  // (the survey's list of the viewer's hosts is not a list: the one thing only this part of the facts reads)
  x.model.survey.ownHosts = 5;
  const told = [];
  let broken = null;
  assert.doesNotThrow(() => { broken = readFacts(x.fs, x.model, { warn: e => told.push(e) }); }, 'the slip is not thrown on');
  assert.deepEqual(broken.standing, []);
  assert.ok(told.length === 1 && told[0] instanceof TypeError, 'told once');
  // (…and with it the relations its hosts' flags would be marked by: no flag, no mark — the viewer is still said)
  assert.deepEqual([[...whole.relations.of], broken.relations.viewer, [...broken.relations.of]], [[['2,0', 0]], 0, []]);
  const rest = ({ standing, sight, relations, ...others }) => others;
  assert.deepEqual(rest(broken), rest(whole));
  assert.deepEqual(castOf(broken).map(a => a.id), castOf(whole).filter(a => a.kind !== 'host').map(a => a.id));
  // with no one to tell, or a teller that fails itself: nothing is thrown
  assert.doesNotThrow(() => { broken = readFacts(x.fs, x.model); });
  assert.deepEqual(broken.standing, []);
  assert.doesNotThrow(() => { broken = readFacts(x.fs, x.model, { warn: () => { throw new Error('the note itself fails'); } }); });
  assert.deepEqual(broken.standing, []);
});

// ------------------------------------------------------------------ where a fight was decided (living/traces.mjs; painted by living/afar.mjs)
/** An arrival of a clash record, as a decoded record holds one (troops in thousandths): destroyed, unless said otherwise. */
const came = (hostId, tile, more = {}) => ({ hostId, tile, faction: 2, fate: 5, troops: 400000, troopsAfter: 0, present: 1, ...more });
/** A march of the board that this browser does not hold the order of. */
const afield = (host, more = {}) => ({ host, departBell: BELL - 1, arriveBell: BELL + 1, route: null, hexes: [], dest: null, known: false, arrived: false, open: false, ...more });
/** The turn of the clashes of these tests: with the page's figures (a window of one turn, a margin of a minute) it can be decided in turn BELL at the earliest. */
const FOUGHT = BELL - 2;

test('what the page\'s memory of fights is shown: the Provinces the page holds, the viewer\'s own marches with the world their list was read for, every list of the viewer\'s own hosts, its villages\' tiles, its lands, the map\'s own reader of a clash, the survey and the season\'s figures — at every reading, near too; its traces are in the facts of a far picture alone', () => {
  const seen = [], told = [{ p: 2, q: 0, tile: 9, bell: FOUGHT, age: 1, own: true }];
  const spy = { look(o) { seen.push(o); return told; } };
  const inputs = { p: 5, q: 1, bell: 41, arrivals: [came(25n, 7)] };
  const x = page({ rows: [row('21', 9, { p: 9, q: 1 })], own: ['22'], arrivals: [{ id: '23', p: 3, q: 0, tile: 4, unit: 0, troops: 300, stamina: 80 }],
    marches: [afield('24', { dest: { p: 4, q: 0, tile: 2 } }), afield('26')],
    list: [{ entry: { host: '25' }, transit: { hostId: 250n }, env: { inputs }, dest: { p: 5, q: 1, tile: 7 } }, { entry: null, transit: { hostId: 27n }, env: null, dest: null }, { entry: null, transit: null }, null],
    provinces: [{ p: 2, q: 0, entries: [] }, { p: 8, q: 8, entries: [] }] });
  // (the village the page shows now has no tile said: it is a land of the viewer's, and nothing of the facts' own
  // reading of a village is asked of this test's bare records)
  x.fs.holdings = [{ p: 7, q: 7, site: 0 }, { p: 2, q: 0, site: 3, tile: 7 }, { p: 6, q: 6, site: 1, tile: 11 }];
  x.fs.marchesRead = { key: 'k', world: 'W', viewer: 'wallet-1' };
  x.fs.wallet = { address: 'wallet-1' };
  const asked = [];
  x.model.clashOf = function (p, q) { asked.push([p, q, this === x.model]); return inputs; };
  x.model.survey.province = (p, q) => ({ max: p === 2 ? 3 : 2 });
  const far = readFacts(x.fs, x.model, { fought: spy });
  assert.deepEqual(far.traces, told, 'a far picture\'s facts carry what the memory tells');
  assert.equal(seen.length, 1);
  const o = seen[0];
  assert.deepEqual([typeof o.clashOf, typeof o.sight, typeof o.reads, typeof o.decideBell, typeof o.turnOf], ['function', 'function', 'function', 'function', 'function'], 'the page\'s readers are handed over');
  // the Province records, the very ones the page holds
  assert.deepEqual(o.provinces.map(e => `${e.province.p},${e.province.q}`), ['2,0', '8,8']);
  assert.ok(o.provinces[0] === x.fs.provinces.get('2,0') && o.provinces[1] === x.fs.provinces.get('8,8'));
  // the viewer's own marches as the page lists them: the host by the book's entry, else by the Holding's transit;
  // the record of the arrival turn out of the envelope the list read; the world the list was read for
  assert.deepEqual(o.marches, { world: 'W', viewer: 'wallet-1', rows: [{ host: '25', inputs }, { host: 27n, inputs: null }, { host: null, inputs: null }, { host: null, inputs: null }] });
  assert.equal(o.marches.rows[0].inputs, inputs, 'the record itself');
  assert.deepEqual(o.marches, marchRecords(x.fs));
  assert.deepEqual([marchRecords(null), marchRecords({}), marchRecords({ marches: null, marchesRead: null })], [{ world: undefined, viewer: null, rows: [] }, { world: undefined, viewer: null, rows: [] }, { world: undefined, viewer: null, rows: [] }]);
  // (whom the list was read FOR is the list's own mark — not who looks now: a list still held from the former
  // viewer of the page is the former viewer's, and the memory does not read it for this one)
  assert.deepEqual([marchRecords({ marches: [], marchesRead: { world: 'W', viewer: 'wallet-1' }, wallet: { address: 'wallet-2' } }).viewer, marchRecords({ marches: [], marchesRead: { world: 'W' }, wallet: { address: 'wallet-2' } }).viewer], ['wallet-1', null]);
  // who looks: the page's own mark of its viewer — the NFT played, else the wallet; nobody: null (another viewer of
  // the page empties the memory: the page keeps its Provinces when its wallet changes)
  assert.equal(o.viewer, 'wallet-1');
  assert.deepEqual([viewerOf({ wallet: { address: 'w' }, resident: { asset: 'nft' } }), viewerOf({ wallet: { address: 'w' }, resident: null }), viewerOf({ wallet: null }), viewerOf({}), viewerOf(null)], ['nft', 'w', null, null, null]);
  // (the page's own function for that mark, as text: the same two, in the same order)
  assert.ok(readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8').includes('const viewerKey = () => FS.resident?.asset ?? FS.wallet?.address;'), 'controller.mjs viewerKey');
  assert.equal(o.bell, BELL);
  // every list of the viewer's own hosts: the board's rows, the survey's own list, the open seals, the board's
  // marches — also one this browser does not hold the order of —, the page's own list of marches
  assert.deepEqual([...o.ownHosts].map(String).sort(), ['21', '22', '23', '24', '25', '26', '27']);
  assert.deepEqual([...o.ownTiles].sort(), ['2,0,7', '6,6,11'], 'the tiles of the viewer\'s villages');
  // …and its lands, each by one list alone here: its villages' Provinces (2, 0), (6, 6), (7, 7); the one its host
  // stands in (9, 1); the one a host of its has arrived in (3, 0); those its marches end in — by the board (4, 0),
  // by the page's own list (5, 1)
  assert.deepEqual([...o.ownLands].sort(), ['2,0', '3,0', '4,0', '5,1', '6,6', '7,7', '9,1']);
  // the map's own reader, called as the map's source has it
  assert.equal(o.clashOf(7, 8), inputs);
  assert.deepEqual(asked, [[7, 8, true]]);
  // "reads": a tile of the Province is in the viewer's sight (the survey's own word for a Province)
  assert.deepEqual([o.reads(2, 0), o.reads(3, 0)], [true, false]);
  assert.equal(o.sight(2, 0, 9), 3);
  // "offered": whether another's fight on a tile may be told at this look — on a page without the fog of war, while
  // its tile is in sight NOW, asked of the survey at the moment it is asked (no ghost is kept of what the viewer no
  // longer sees: FARVIEW-2.ja.md, 7)
  assert.equal(typeof o.offered, 'function');
  assert.deepEqual([o.offered(2, 0, 9), o.offered(3, 0, 4)], [true, true]);
  const levelOf = x.model.survey.levelOf;
  for (const level of [0, 1, 2]) { x.model.survey.levelOf = (p, q, t) => (t === 9 ? level : 3); assert.deepEqual([o.offered(2, 0, 9), o.offered(2, 0, 10)], [false, true], `a tile at level ${level}`); }
  x.model.survey.levelOf = levelOf;
  // the season's own figures: the clash of a turn can be decided two turns on (a window of one turn, a margin of a minute)
  assert.deepEqual([o.decideBell(FOUGHT), o.decideBell(7)], [BELL, 9]);
  // a clash record's own moment — seconds from the season's beginning, as the resolve writes them — as a turn
  assert.deepEqual([o.turnOf(FOUGHT * BELL_SECS + 5), o.turnOf(BELL * BELL_SECS - 1), o.turnOf(0)], [FOUGHT, BELL - 1, 0]);
  // (…from the SEASON's beginning, whenever that was: of a season that began at chain second 7000, too)
  const y = page(), handed = [];
  y.fs.clock.genesisTs = 7000; y.clock.now = 7000 + NOW;
  readFacts(y.fs, y.model, { fought: { look(q) { handed.push(q); return []; } } });
  assert.deepEqual([handed[0].bell, handed[0].turnOf(FOUGHT * BELL_SECS + 5), handed[0].decideBell(FOUGHT)], [BELL, FOUGHT, BELL]);
  // near: the memory is shown the same, and the facts carry no trace
  const near = readFacts(x.fs, x.model, { fought: spy, far: false });
  assert.deepEqual(near.traces, []);
  assert.equal(seen.length, 2, 'the memory looks at a near reading too');
  assert.deepEqual([seen[1].marches, seen[1].bell, [...seen[1].ownLands].sort()], [o.marches, BELL, [...o.ownLands].sort()]);
  // no memory, or a thing that is none: no traces, and nothing else of the facts changes
  const rest = ({ traces, sight, ...others }) => others;
  const whole = readFacts(x.fs, x.model);
  assert.deepEqual(whole.traces, []);
  assert.deepEqual(readFacts(x.fs, x.model, { fought: {} }).traces, []);
  assert.deepEqual(rest(far), rest(whole));
  assert.equal(seen.length, 2);
  // a memory that fails: no traces, told of once, the rest of the facts as they were
  const said = [];
  let broken = null;
  assert.doesNotThrow(() => { broken = readFacts(x.fs, x.model, { fought: { look() { throw new RangeError('the memory fails'); } }, warn: e => said.push(e) }); });
  assert.deepEqual(broken.traces, []);
  assert.ok(said.length === 1 && said[0] instanceof RangeError, 'told once');
  assert.deepEqual(rest(broken), rest(whole));
  assert.doesNotThrow(() => readFacts(x.fs, x.model, { fought: { look() { throw new Error('fails'); } }, warn: () => { throw new Error('the note itself fails'); } }));
  // a survey with no word for a Province: a Province is read where its word for a place, asked of the Province, says
  // it is in sight — here it says every tile is —; a page without the season's figures: no turn is said; a map
  // without art: no reader
  delete x.model.survey.province; delete x.model.clashOf; x.fs.clock = { genesisTs: 0 };
  readFacts(x.fs, x.model, { fought: spy });
  assert.deepEqual([seen[2].reads(3, 0), seen[2].decideBell(FOUGHT), seen[2].clashOf], [true, null, null]);
  // …where that word says it is not, the Province is not read; a page with no survey sees nothing and reads nothing
  // (until 2026-12-07 both read every Province: the second round of the independent review of unit 3d)
  const saysOf = x.model.survey.levelOf, surveyed = x.model.survey;
  x.model.survey.levelOf = () => 0;
  readFacts(x.fs, x.model, { fought: spy });
  assert.deepEqual([seen[3].reads(3, 0), seen[3].sight(3, 0, 4)], [false, 0]);
  x.model.survey.levelOf = saysOf;
  x.model.survey = null;
  readFacts(x.fs, x.model, { fought: spy });
  assert.deepEqual([seen[4].reads(3, 0), seen[4].reads(2, 0), seen[4].sight(2, 0, 9)], [false, false, 0]);
  x.model.survey = surveyed;
  // before the page knows the chain's time there are no facts, and the memory is not shown anything
  x.fs.chain.now = () => 0;
  assert.equal(readFacts(x.fs, x.model, { fought: spy }), null);
  assert.equal(seen.length, 5);
});

test('from the page\'s records to the far picture: a fight is a trace on the tile the viewer saw it on, or fought on — and a world with more fights on tiles the viewer does not see gives the very same cast and paints the very same far pictures, call for call', () => {
  const sight = (p, q, tile) => (p === 2 && q === 0 && tile < 30 ? 3 : 2);
  /** A page that holds Provinces (2, 0) — some of it in sight — and (3, 0) — none of it —, both resolved through turn FOUGHT with engagements; `fights`: the arrivals of each clash. */
  const made = (fights, more = {}) => {
    const x = page({ sight, rows: [row('21', 9)], provinces: [{ p: 2, q: 0, entries: [] }, { p: 3, q: 0, entries: [] }], ...more });
    x.fs.provinces.get('2,0').province.resolveSummary = { bell: FOUGHT, engagements: 2 };
    x.fs.provinces.get('3,0').province.resolveSummary = { bell: FOUGHT, engagements: 1 };
    x.model.survey.province = (p, q) => ({ max: p === 2 && q === 0 ? 3 : 2 });
    x.asked = [];
    x.model.clashOf = (p, q) => { x.asked.push(`${p},${q}`); const arrivals = fights[`${p},${q}`]; return arrivals ? { p, q, bell: FOUGHT, arrivals } : null; };
    return x;
  };
  const seenFights = { '2,0': [came('71', 20), came('72', 21, { fate: 1, troopsAfter: 300000 })] };
  // (more: on unseen tiles of the Province in sight — one of the viewer's own NATION among them —, and in the Province out of sight)
  const more = { '2,0': [...seenFights['2,0'], came('73', 40), came('74', 41, { faction: 0 }), came('76', 42, { fate: 2, troopsAfter: 1 })], '3,0': [came('75', 5), came('77', 20)] };
  const a = made(seenFights), b = made(more);
  const fa = readFacts(a.fs, a.model, { fought: createTraces() }), fb = readFacts(b.fs, b.model, { fought: createTraces() });
  assert.deepEqual(fa.traces, [{ p: 2, q: 0, tile: 20, bell: FOUGHT, age: 0, own: false }, { p: 2, q: 0, tile: 21, bell: FOUGHT, age: 0, own: false }]);
  assert.deepEqual(fb.traces, fa.traces, 'the list');
  const ca = castOf(fa), cb = castOf(fb);
  assert.deepEqual(cb, ca, 'the cast');
  assert.deepEqual(ca.filter(x => x.kind === 'trace').map(x => [x.id, x.own, x.age, x.evidence]), [['trace:2,0,20', false, 0, { record: 'ClashInputs', p: 2, q: 0, bell: FOUGHT }], ['trace:2,0,21', false, 0, { record: 'ClashInputs', p: 2, q: 0, bell: FOUGHT }]]);
  for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
    const ga = recorder(), gb = recorder(), da = [], db = [];
    paintAfar(ga, { zoom, lod, still: true }, ca, { drawn: da }); paintAfar(gb, { zoom, lod, still: true }, cb, { drawn: db });
    assert.ok(ga.calls.length > 10, lod);
    assert.deepEqual(gb.calls, ga.calls, lod);
    assert.deepEqual(db, da);
    assert.deepEqual(da.filter(d => d.part === 'far:trace').map(d => d.id), ['trace:2,0,20', 'trace:2,0,21']);
  }
  // the clash of the Province the viewer does not read is never asked for (the viewer's host stands in (2, 0): that is its land)
  assert.deepEqual([[...new Set(a.asked)], [...new Set(b.asked)]], [['2,0'], ['2,0']]);
  // a page with no survey sees nothing of another's and reads nothing for it: of the viewer's own land alone — here
  // its village's Province — the clash is asked for, and no trace is told (until 2026-12-07 such a page asked for
  // the clash of every Province it held: the second round of the independent review of unit 3d)
  const blind = made(more);
  blind.model.survey = null;
  blind.fs.holdings = [{ p: 2, q: 0, site: 3, tile: 7 }];
  assert.deepEqual(readFacts(blind.fs, blind.model, { fought: createTraces() }).traces, []);
  assert.deepEqual([...new Set(blind.asked)], ['2,0'], 'the viewer\'s own land alone');
  // near: the memory judges at a near reading — by the sight of that moment — and the facts carry no trace; stepped
  // back, the traces are there while their tiles are in sight. A tile gone out of sight since takes another's trace
  // with it — no ghost is kept of what the viewer no longer sees (until 2026-12-07 such a trace stayed for its turns:
  // FARVIEW-2.ja.md, 7) —, and a tile in sight again has its trace again, as the memory judged it
  const m = createTraces(), c = made(seenFights);
  assert.deepEqual(readFacts(c.fs, c.model, { fought: m, far: false }).traces, []);
  assert.deepEqual(readFacts(c.fs, c.model, { fought: m }).traces.map(t => t.tile), [20, 21]);
  for (const level of [0, 1, 2]) { c.model.survey.levelOf = () => level; assert.deepEqual(readFacts(c.fs, c.model, { fought: m }).traces, [], `every tile at level ${level}: no trace`); }
  c.model.survey.levelOf = (p, q, tile) => (tile === 21 ? 3 : 0);
  assert.deepEqual(readFacts(c.fs, c.model, { fought: m }).traces.map(t => t.tile), [21], 'tile 21 in sight again: its trace alone');
  c.model.survey.levelOf = sight;
  assert.deepEqual(readFacts(c.fs, c.model, { fought: m }).traces.map(t => [t.tile, t.age]), [[20, 0], [21, 0]], 'both again');
  // …and a memory that first looks when those tiles are out of sight tells nothing of them — nor later, when they are in sight again
  const d = made(seenFights), late = createTraces();
  d.model.survey.levelOf = () => 2;
  assert.deepEqual(readFacts(d.fs, d.model, { fought: late }).traces, []);
  d.model.survey.levelOf = sight;
  assert.deepEqual(readFacts(d.fs, d.model, { fought: late }).traces, []);
  // the viewer's own march: the record of its arrival turn at its destination is in the page's own list — the tile
  // its host fought on is the viewer's own, in a Province the viewer sees no tile of; another's fight there is not told
  const listed = [{ entry: { host: '77' }, env: { inputs: { p: 3, q: 0, bell: FOUGHT, arrivals: [came(77n, 12, { faction: 0 }), came('90', 40)] } }, dest: { p: 3, q: 0, tile: 12 } }];
  const own = made({}, { list: listed });
  assert.deepEqual(readFacts(own.fs, own.model, { fought: createTraces() }).traces, [{ p: 3, q: 0, tile: 12, bell: FOUGHT, age: 0, own: true }]);
  assert.deepEqual(castOf(readFacts(own.fs, own.model, { fought: createTraces() })).filter(x => x.kind === 'trace').map(x => [x.id, x.own]), [['trace:3,0,12', true]]);
  // (a list read for another world than the Provinces are of is not read)
  const other = made({}, { list: listed });
  other.fs.marchesRead = { world: 'B' };
  assert.deepEqual(readFacts(other.fs, other.model, { fought: createTraces() }).traces, []);
  // the village of the viewer's own that was attacked: its tile is the viewer's own, whoever came
  const raided = made({ '2,0': [came('71', 7, { fate: 3, troopsAfter: 100000 })] }), raids = createTraces();
  raided.fs.holdings = [{ p: 7, q: 7, site: 0 }, { p: 2, q: 0, site: 3, tile: 7 }];
  assert.deepEqual(readFacts(raided.fs, raided.model, { fought: raids }).traces, [{ p: 2, q: 0, tile: 7, bell: FOUGHT, age: 0, own: true }]);
  // …and the viewer's own is told wherever it is: its village's tile gone out of sight, its trace stays (the fog of
  // war, too, always offers the viewer its own clashes)
  raided.model.survey.levelOf = () => 0;
  assert.deepEqual(readFacts(raided.fs, raided.model, { fought: raids }).traces, [{ p: 2, q: 0, tile: 7, bell: FOUGHT, age: 0, own: true }], 'out of sight: the viewer\'s own stays');
  // a trace is counted by the chain's turns: of a record that does not say when it was decided, from the earliest
  // turn the season's figures allow — new in that turn, a turn older with each turn, gone after the third
  const e = made(seenFights), kept = createTraces();
  const agesAt = bell => { e.clock.now = bell * BELL_SECS + 150; return readFacts(e.fs, e.model, { fought: kept }).traces.map(t => t.age); };
  assert.deepEqual([agesAt(BELL), agesAt(BELL + 1), agesAt(BELL + 2), agesAt(BELL + 3)], [[0, 0], [1, 1], [2, 2], []]);
  // …and of a record that says when — the moment its resolve wrote —, from THAT turn: a clash of four turns ago that
  // was decided late, in this very turn, is new now (by the earliest turn it would be in its last turn)
  const tardy = made({});
  tardy.fs.provinces.get('2,0').province.resolveSummary = { bell: FOUGHT - 2, engagements: 1 };
  tardy.model.clashOf = (p, q) => (p === 2 && q === 0 ? { p, q, bell: FOUGHT - 2, resolvedTs: BELL * BELL_SECS + 40, arrivals: [came('71', 20)] } : null);
  const late2 = createTraces();
  assert.deepEqual(readFacts(tardy.fs, tardy.model, { fought: late2 }).traces, [{ p: 2, q: 0, tile: 20, bell: FOUGHT - 2, age: 0, own: false }]);
  tardy.clock.now = (BELL + 2) * BELL_SECS + 150;
  assert.deepEqual(readFacts(tardy.fs, tardy.model, { fought: late2 }).traces.map(t => t.age), [2]);
  tardy.clock.now = (BELL + 3) * BELL_SECS + 150;
  assert.deepEqual(readFacts(tardy.fs, tardy.model, { fought: late2 }).traces, []);
});

test('a trace is painted on the ground of its tile: a burst of ink on a pale halo — the viewer\'s own fight a burst of gold rimmed in ink —, paler with each turn of its age; at the middle distance over the tile\'s middle, on the world chart smaller, beside where a pennon stands', () => {
  const trace = (tile, more = {}) => ({ id: `trace:2,0,${tile}`, kind: 'trace', own: false, faction: null, place: AT(tile), bell: FOUGHT, age: 0, ...more });
  const paint = (cast, lod, zoom, opts = {}) => { const g = recorder({ strict: true }), drawn = []; const n = paintAfar(g, { zoom, lod, still: true }, cast, { drawn, ...opts }); return { g, drawn, n }; };
  const HALO = 'rgba(250,246,232,.85)', INK = 'rgba(20,14,6,.88)', RIM = 'rgba(20,14,6,.92)';
  // (the burst's outline at half-size 8, written out here — the shape of the proposal's picture the owner chose on
  // 2026-12-07, FARVIEW-2.ja.md and shots/farview2/mock-trace-shapes.svg: eight points of uneven length, clockwise
  // from the top, between eight hollows)
  const OUTLINE = [[0, -8], [1.15, -2.77], [4.53, -4.53], [2.77, -1.15], [7.8, 0], [2.77, 1.15], [4.24, 4.24], [1.15, 2.77], [0, 8], [-1.15, 2.77], [-4.38, 4.38], [-2.77, 1.15], [-7.6, 0], [-2.77, -1.15], [-4.31, -4.31], [-1.15, -2.77]];
  assert.deepEqual(BURST.map(p => [...p]), OUTLINE);
  assert.ok(Object.isFrozen(BURST) && BURST.every(p => Object.isFrozen(p)) && Object.isFrozen(TRACE) && Object.isFrozen(TRACE.halo) && Object.isFrozen(TRACE.haloOwn) && Object.isFrozen(TRACE.rim) && Object.isFrozen(TRACE.fade));
  // (it is a burst: each of its points about twice as far out as the hollows beside it, or more — the shortest, at the
  // lower right, 6.0 against 3.0 —, and none farther out than its half-size)
  const out = j => Math.hypot(...OUTLINE[(j + 16) % 16]);
  for (let j = 0; j < 16; j += 2) assert.ok(out(j) > 1.9 * out(j + 1) && out(j) > 1.9 * out(j - 1) && out(j) <= 8, `point ${j / 2}`);
  // (the sizes, screen px, written out here: half-size, how far over the tile's middle, how far left of it; the widths
  // of the halo round another's, of the halo round the viewer's own, of the ink round the gold)
  for (const [lod, zoom, r, up, left, w] of [['province', 0.42, 8, 8, 0, { halo: 3.6, haloOwn: 4.4, rim: 1.3 }], ['province', 0.31, 8, 8, 0, { halo: 3.6, haloOwn: 4.4, rim: 1.3 }], ['world', 0.2, 4.4, 3, 6.5, { halo: 2.9, haloOwn: 3.5, rim: 1.05 }]]) {
    const say = `${lod} at ${zoom}`, px = 1 / zoom, mid = placePoint(AT(20)), c = { x: mid.x - left * px, y: mid.y - up * px }, s = r / 8 * px;
    /** The burst about `at`, as the inks list a path: its sixteen corners, and closed. */
    const outline = at => [...OUTLINE.map(([x, y], j) => [j ? 'lineTo' : 'moveTo', fix(at.x + x * s), fix(at.y + y * s)]), ['closePath']];
    const stroke = (colour, width, alpha = 1) => ({ op: 'stroke', colour, alpha, width: fix(width * px), dash: [], path: outline(c) });
    const fill = (colour, alpha = 1) => ({ op: 'fill', colour, alpha, path: outline(c) });
    // another's fight: the burst's pale halo, then the burst filled in ink — nothing else, in that order
    const { g, drawn, n } = paint([trace(20)], lod, zoom);
    assert.equal(n, 1, say);
    assert.deepEqual(drawn.map(d => ({ ...d, x: fix(d.x), y: fix(d.y), r: fix(d.r) })), [{ id: 'trace:2,0,20', part: 'far:trace', x: fix(c.x), y: fix(c.y), r: fix(r * px), age: 0, own: false, bell: FOUGHT }], say);
    assert.deepEqual(inks(g), [stroke(HALO, w.halo), fill(INK)], `${say}: another's, ink by ink`);
    assert.deepEqual(g.calls.filter(call => call.op === 'stroke').map(call => [call.cap, call.join]), [['round', 'round']], `${say}: a halo with round corners`);
    assert.equal(g.depth(), 0, 'every save is given back');
    // the viewer's own: the burst on a wider halo, filled in the viewer's gold, rimmed in ink
    const own = paint([trace(20, { own: true })], lod, zoom);
    assert.deepEqual(inks(own.g), [stroke(HALO, w.haloOwn), fill(YOURS.gold), stroke(RIM, w.rim)], `${say}: the viewer's own, ink by ink`);
    assert.deepEqual(own.g.calls.filter(call => call.op === 'stroke').map(call => [call.cap, call.join]), [['round', 'round'], ['round', 'round']]);
    assert.deepEqual(own.drawn.map(d => d.own), [true]);
    // paler with each turn of its age — every ink of it alike — and no paler than in its third turn, whatever the age said
    for (const [age, alpha] of [[0, 1], [1, 0.8], [2, 0.6], [3, 0.6], [9, 0.6]]) {
      const old = paint([trace(20, { age, own: true })], lod, zoom);
      assert.deepEqual(inks(old.g), [stroke(HALO, w.haloOwn, alpha), fill(YOURS.gold, alpha), stroke(RIM, w.rim, alpha)], `${say}, age ${age}`);
      assert.deepEqual(old.drawn.map(d => d.age), [age]);
    }
    // (an age that is no number of turns — an actor made by hand —: drawn as new, and said as new)
    for (const age of [undefined, null, -1, 0.5, 'old']) { const odd = paint([trace(20, { age })], lod, zoom); assert.deepEqual([inks(odd.g).map(x => x.alpha), odd.drawn.map(d => d.age)], [[1, 1], [0]], `${say}, age ${age}`); }
    // painted into a picture that is itself half-clear, after something dashed: a trace pales FROM the picture's own
    // opacity (a turn old: eight tenths of the half), and its halo is a whole line
    const g2 = recorder();
    g2.globalAlpha = 0.5; g2.setLineDash([4, 4]);
    paintAfar(g2, { zoom, lod, still: true }, [trace(20, { age: 1 })], {});
    assert.deepEqual(inks(g2).map(x => [x.op, x.alpha, x.dash ?? null]), [['stroke', 0.4, []], ['fill', 0.4, null]], say);
    // what is painted after an old trace is not paler for it, nor otherwise changed: a departure's mark after it is the
    // mark painted alone, ink by ink
    const seal = { id: 'seal:77', kind: 'seal', own: false, faction: 2, place: AT(30), troops: 900, arriveBell: BELL + 3, due: false };
    const both = paint([trace(20, { age: 2 }), seal], lod, zoom);
    assert.deepEqual(both.drawn.map(d => d.part), ['far:trace', 'far:seal'], `${say}: the trace lies under a departure's mark`);
    const alone = inks(paint([seal], lod, zoom).g);
    assert.ok(alone.length > 0);
    assert.deepEqual(inks(both.g).slice(2), alone, `${say}: the mark after it is as it is alone`);
    // each trace on its own tile: two tiles, two marks, each over its own middle
    const two = paint([trace(20), trace(31, { own: true })], lod, zoom), m31 = placePoint(AT(31));
    assert.deepEqual(two.drawn.map(d => [d.id, fix(d.x), fix(d.y)]), [['trace:2,0,20', fix(c.x), fix(c.y)], ['trace:2,0,31', fix(m31.x - left * px), fix(m31.y - up * px)]]);
    assert.equal(two.n, 2);
  }
  // the sizes are the painter's own table (screen px, at both distances)
  assert.deepEqual([TRACE.r, TRACE.rWorld, TRACE.up, TRACE.upWorld, TRACE.leftWorld, [...TRACE.halo], [...TRACE.haloOwn], [...TRACE.rim], [...TRACE.fade]], [8, 4.4, 8, 3, 6.5, [3.6, 2.9], [4.4, 3.5], [1.3, 1.05], [1, 0.8, 0.6]]);
  // among the far marks of one picture a trace lies on the ground under the departures and the opened seals, over
  // the viewer's own road
  const road = { id: 'march:52', kind: 'march', own: true, faction: 0, unit: 0, troops: 300, lead: false, hexes: ROAD, share: 0.4, departBell: BELL - 1, arriveBell: BELL + 1 };
  const landed = { id: 'landed:78', kind: 'landed', own: false, faction: 2, place: AT(31), troops: 400, arriveBell: BELL - 1, earliest: BELL + 1, share: 0.5 };
  assert.deepEqual(paint([landed, trace(20), road], 'province', 0.42).drawn.map(d => d.part), ['far:march', 'far:trace', 'far:landed']);
  // a trace that cannot be drawn — an actor with no place, made by hand — is left out and told of; the marks after it are drawn
  const told = [];
  let slip = null;
  assert.doesNotThrow(() => { slip = paint([{ id: 'trace:x', kind: 'trace', own: false, age: 0 }, trace(20)], 'province', 0.42, { warn: e => told.push(e) }); }, 'the slip is not thrown on');
  assert.deepEqual([slip.drawn.map(d => d.id), told.length, slip.g.depth()], [['trace:2,0,20'], 1, 0]);
  assert.doesNotThrow(() => paint([{ id: 'trace:x', kind: 'trace' }, trace(20)], 'province', 0.42, { warn: () => { throw new Error('the note itself fails'); } }));
  // no trace in the cast: nothing of one is painted
  assert.deepEqual(paint([], 'province', 0.42).g.calls, []);
});

test('at the middle distance no row of flags hangs over a battle\'s trace, another nation\'s departure or an opened seal: a row that would hangs a row lower or higher, tied to its tile — the mark\'s own tile keeps its flags in their own place under it —; what else the ground shows is not kept clear of, and on the world chart no pennon moves', () => {
  // (seen on the sample world's page, 2026-12-07: the viewer's own trace lay whole under the flag of a host on the
  // tile above it — FARVIEW-2.ja.md, shots/farview2)
  const trace = tile => ({ id: `trace:2,0,${tile}`, kind: 'trace', own: true, faction: null, place: AT(tile), bell: FOUGHT, age: 0 });
  const seal = tile => ({ id: `seal:${tile}`, kind: 'seal', own: false, faction: 2, place: AT(tile), troops: 900, arriveBell: BELL + 3, due: false });
  const landed = tile => ({ id: `landed:${tile}`, kind: 'landed', own: false, faction: 2, place: AT(tile), troops: 400, arriveBell: BELL - 1, earliest: BELL + 1, share: 0.5 });
  const lie = (a, b) => a.x < b.x + b.w - 1e-9 && a.x + a.w > b.x + 1e-9 && a.y < b.y + b.h - 1e-9 && a.y + a.h > b.y + 1e-9;
  /** A far picture at the middle distance as the page lays it: the ground's marks, then the flags, handed what the ground drew. */
  const lay = (cast, zoom) => {
    const drawn = [], taken = [];
    paintAfar(recorder(), { zoom, lod: 'province', still: true }, cast, { drawn, flags: true });
    const marks = farMarkBoxes(drawn, zoom);
    paintFarFlags(recorder(), cast, { zoom, lod: 'province', drawn, pass: { block: (ax, ay, box) => taken.push({ ...box }) } });
    return { marks, flags: drawn.filter(d => d.part === 'far:host'), taken };
  };
  const T = 20;
  for (const zoom of [0.45, 0.42, 0.36, 0.31]) {
    const k = 1 / zoom, say = `zoom ${zoom}`;
    // (where a tile's flag hangs alone in its own place: its dark back round it, from the tile's middle — the numbers
    // of the map's own flag, as the test of the rows above has them)
    const room = tile => { const c = placePoint(AT(tile)); return { x: c.x - (FLAG.w / 2 + FLAG.back) * k, y: c.y + (FLAG.drop - FLAG.back) * k, w: (FLAG.w + 2 * FLAG.back) * k, h: (FLAG.h + FLAG.foot) * k }; };
    for (const [what, m] of [['a trace', trace(T)], ['a departure', seal(T)], ['an opened seal', landed(T)]]) {
      const its = lay([m], zoom).marks;
      assert.equal(its.length, 1, `${say}: ${what} has its box`);
      // the tiles whose flag, in its own place, would lie on the mark — the tiles over it and beside it on the board
      const over = [...Array(PROVINCE_TILES).keys()].filter(u => u !== T && lie(room(u), its[0]));
      assert.ok(over.length >= 2, `${say}: the flags of the tiles over ${what} would lie on it (${over})`);
      for (const u of over) for (const who of [stands('31', u), mine('21', u)]) {
        const host = castOf({ ...base, standing: [who] }), how = `${say}, ${what}, ${who.own ? 'the viewer\'s own' : 'another\'s'} host on tile ${u}`;
        const without = lay(host, zoom), withIt = lay([...host, m], zoom);
        // without the mark the flag hangs in its own place, where it lies on the mark's place; with it, away, tied
        assert.deepEqual([without.flags.length, without.flags[0].row, lie(without.taken[0], its[0])], [1, undefined, true], how);
        assert.ok(Number.isInteger(withIt.flags[0].row) && withIt.flags[0].row !== 0, `${how}: the row hangs away`);
        assert.equal(lie(withIt.taken[0], its[0]), false, `${how}: and lies on the mark no more`);
        assert.deepEqual(withIt.marks, its, `${how}: the mark itself is where it was`);
      }
      // the mark's own tile keeps its flags in their own place, under the tile's middle — also where the mark reaches
      // into it (a departure's badge stands over the middle by world px, and from far enough reaches into the row's
      // room; an opened seal is on the middle)
      for (const who of [stands('31', T), mine('21', T)]) {
        const home = lay([...castOf({ ...base, standing: [who] }), m], zoom);
        assert.deepEqual([home.flags.length, home.flags[0].row], [1, undefined], `${say}: the flag of ${what}'s own tile keeps its own place`);
      }
    }
  }
  // what the rows keep clear of is the ground's trace, departure and opened seal alone, each in the box the far words
  // keep clear of, with the tile it marks: a cart, the viewer's own march and its road's end, a building's badge and
  // the forge are not kept clear of — nor is anything that is not of the ground
  assert.deepEqual([...FLAG_KEEPS], ['far:trace', 'far:seal', 'far:landed']);
  const zoom = 0.42, k = 1 / zoom, cast = [trace(20), seal(30), landed(31)];
  const ground = [
    { id: 'trace:2,0,20', part: 'far:trace', x: 100, y: 50, r: 8 * k }, { id: 'seal:30', part: 'far:seal', x: 200, y: 50 }, { id: 'landed:31', part: 'far:landed', x: 300, y: 50 },
    { id: 'cart:1', part: 'far:cart', x: 10, y: 10 }, { id: 'march:1', part: 'far:march', x: 20, y: 20, end: { x: 40, y: 40 } }, { id: 'build:x', part: 'far:build', x: 50, y: 50 },
    { id: 'workshop:x', part: 'far:forge', x: 60, y: 60 }, { id: 'host:1', part: 'far:host', x: 1, y: 2, w: 3, h: 4 }, { id: 't', part: 'tag', text: 'x' }, null,
  ];
  const keep = farMarkBoxes(ground, zoom).filter(b => FLAG_KEEPS.includes(b.part));
  assert.equal(keep.length, 3);
  assert.deepEqual(flagBlocks(ground, cast, zoom), keep.map((b, i) => ({ id: b.id, part: b.part, tile: ['2,0,20', '2,0,30', '2,0,31'][i], x: b.x, y: b.y, w: b.w, h: b.h })));
  // a mark whose actor the cast does not hold marks no tile — every row keeps clear of it —; no ground, no zoom: none
  assert.deepEqual(flagBlocks(ground, [], zoom).map(b => b.tile), [null, null, null]);
  assert.deepEqual([flagBlocks(null, cast, zoom), flagBlocks(ground, cast, 0), flagBlocks(ground, null, zoom).length], [[], [], 3]);
  // on the world chart no row is hung: a pennon stands where it stands, with a trace and a departure on its tile or not
  const pennons = c => { const drawn = []; paintAfar(recorder(), { zoom: 0.2, lod: 'world', still: true }, c, { drawn, flags: true }); paintFarFlags(recorder(), c, { zoom: 0.2, lod: 'world', drawn }); return drawn.filter(d => d.part === 'far:host').map(d => [d.form, fix(d.x), fix(d.y)]); };
  const host = castOf({ ...base, standing: [stands('31', 9), mine('21', 10)] });
  assert.deepEqual(pennons([...host, trace(9), seal(10), landed(9)]), pennons(host));
  assert.equal(pennons(host).length, 2);
});

// ------------------------------------------------------------------------------ the far words (the middle distance)
/** Where the words of a plate are written (world px): a plate whose top is `top` under (or over) `c`, in row `row` of a stack. The numbers are the tag painter's, written out: a plate is 11.5 + 10 px high, its words half a px under its middle, a px and a half right of it. */
const wordsAt = (c, top, k, row = 0) => ({ x: fix(c.x + 1.5 * k), y: fix(c.y + (top + row * (21.5 + 3) + 10.75 + 0.5) * k) });
const hitsBox = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** How wide a letter is in the face `font`, on a canvas made by `faced()`: a number that differs with every face, weight and size — as a real canvas's widths do. */
const letterIn = font => 4 + [...String(font)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7) / 100;
/** A recording canvas on which a text's width depends on the face it is measured in. */
const faced = () => { const r = recorder(); return new Proxy(r, { get: (t, key) => (key === 'measureText' ? s => ({ width: String(s).length * letterIn(t.font) }) : t[key]), set: (t, key, v) => { t[key] = v; return true; } }); };

test('the far words\' numbers are written out here, and a plate is measured in the face the map\'s tag painter writes in', () => {
  assert.deepEqual({ ...FAR_WORDS }, { size: 11.5, reach: 34, seal: 13, cart: 22 });
  assert.ok(Object.isFrozen(FAR_WORDS));
  assert.equal(SEAL_TAGS, 3);
  // (that a far line yields as far as a line of the tile view, that the tile view ties a line that stands more than 12
  // px beyond its gap from what it names — a test below uses the number —, and that its lines are written in this face
  // are held with the connection that lays the tile view's lines, by its own tests: living/index.mjs YIELD_REACH,
  // LEADER_FROM and TAG_FONT, a later unit's)
  const face = (path, name) => new RegExp(`const ${name} = '([^']+)';`).exec(sourceOf(path))?.[1] ?? null;
  const serif = face('permutation-server/web/frontier/map/hostmarks.mjs', 'SERIF');
  assert.ok(serif?.endsWith('serif'), 'map/hostmarks.mjs SERIF');
  assert.equal(face('permutation-server/web/frontier/living/afar.mjs', 'WORD_FACE'), serif);
  // …and the plate asked of a pass is the plate the tag painter then makes — its size is measured the same way
  const zoom = 0.4, k = 1 / zoom, asked = [], g = recorder();
  const pass = { place: (ax, ay, box, opts) => { asked.push({ at: [fix(ax), fix(ay)], box: { ...box }, opts: { ...opts } }); return { dx: 0, dy: 0 }; }, block: () => null };
  const seal = { id: 'seal:9', kind: 'seal', own: false, faction: 2, place: AT(20), troops: 900000, arriveBell: BELL + 2, due: false };
  assert.equal(paintFarWords(g, [seal], { zoom, lod: 'province', pass }), 1);
  assert.equal(asked.length, 2, 'asked once without taking the place, then by the tag painter');
  assert.deepEqual(asked.map(a => a.opts), [{ solid: false, reach: 34 }, { keep: true }]);
  // (the point of the board a departure's line belongs to is the point its BADGE stands on — half a tile over the
  // middle of the tile —, both times: on a tilted board the line stands upright about that point)
  const badge20 = placePoint(AT(20));
  assert.deepEqual(asked.map(a => a.at), [[fix(badge20.x), fix(badge20.y - RADIUS * 0.5)], [fix(badge20.x), fix(badge20.y - RADIUS * 0.5)]]);
  assert.deepEqual(asked[1].box, asked[0].box);
  assert.deepEqual(plates(g), [asked[0].box]);
  const text = 'シンダー 900 出発 · ターン 44 に到着 · 行き先は封印中';
  assert.deepEqual([fix(asked[0].box.w), fix(asked[0].box.h)], [fix(text.length * 7 + 22 * k), fix(21.5 * k)]);
  assert.ok(g.calls.filter(c => c.op === 'fillText').every(c => c.font === `600 ${11.5 * k}px ${serif}`));
  // (a canvas on which a text's width depends on the face it is measured in, as a real one's does: the plate asked
  // is still the plate made — the words are measured in the very face, weight and size they are then written in)
  for (const line of [seal, { id: 'cart:a', kind: 'cart', own: true, faction: 0, cargo: [0, 0, 300, 0, 0], hexes: ROAD, k: 0, f: 0.5, arriveBell: BELL + 2, to: null }]) {
    const gf = faced(), probes = [];
    const logging = { place: (ax, ay, box, opts) => { probes.push({ ...box }); return { dx: 0, dy: 0 }; }, block: () => null };
    assert.equal(paintFarWords(gf, [line], { zoom, lod: 'province', pass: logging, seen: flat(placePoint({ p: 2, q: 0 }), zoom), size: PIC }), 1, line.id);
    assert.deepEqual(plates(gf), [probes[0]], `${line.id}: measured as it is written`);
    assert.deepEqual(probes[1], probes[0]);
  }
  // (no land is said in words from afar any more — the borders left the far views on 2026-12-07, FARVIEW-2.ja.md, 案
  // A —: an actor of a border, made by hand — the cast makes none now —, is said nothing, and a departure's line beside
  // it is laid as it is alone)
  const border = { id: 'border:2', kind: 'border', own: false, faction: 2, theirs: 0, ours: 0, land: ['2,0'] }, sight20 = flat(placePoint({ p: 2, q: 0 }), zoom);
  const withBorder = recorder(), saidWith = [], sealAlone = recorder(), saidAlone = [];
  assert.equal(paintFarWords(withBorder, [border, seal], { zoom, lod: 'province', drawn: saidWith, seen: sight20, size: PIC }), 1);
  paintFarWords(sealAlone, [seal], { zoom, lod: 'province', drawn: saidAlone, seen: sight20, size: PIC });
  assert.deepEqual([saidWith, withBorder.calls], [saidAlone, sealAlone.calls]);
  assert.deepEqual(saidWith.map(d => [d.id, d.part]), [['seal:9', 'far:tag']]);
  // the march's own line is written at the far words' size too
  const march = castOf({ ...base, marches: [{ host: '51', unit: 0, troops: 300, hexes: ROAD, departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 }] }), gm = recorder();
  paintFarWords(gm, march, { zoom, lod: 'province' });
  assert.deepEqual(gm.calls.filter(c => c.op === 'fillText').map(c => c.font), [`600 ${11.5 * k}px ${serif}`]);
});

test('at the middle distance another nation\'s departure is said in the tile view\'s own line, over its badge — of the three nearest the picture\'s middle among those in the picture —; one whose turn has come says that it waits to be opened; and no word of one on the world chart', () => {
  const zoom = 0.4, k = 1 / zoom;
  const cast = castOf({ ...base, departures: [leaving(901, 20, 900, BELL + 2), leaving(902, 7, 300, BELL + 1), leaving(903, 44, 1200, BELL + 3), leaving(904, 9, 500, BELL + 2)], due: [leaving(905, 30, 700, BELL)] });
  const seals = cast.filter(a => a.kind === 'seal');
  assert.deepEqual(seals.map(a => [a.id, a.due]), [['seal:901', false], ['seal:902', false], ['seal:903', false], ['seal:904', false], ['seal:905', true]]);
  // the picture's middle on tile 20: by the board's own geometry the badges nearest it — a badge stands half a tile
  // over the middle of the tile its host left — are those of tile 20, tile 7, tile 30
  const view = placePoint(AT(20)), off = a => { const p = placePoint(a.place); return Math.hypot(p.x - view.x, p.y - RADIUS * 0.5 - view.y); };
  assert.deepEqual([...seals].sort((a, b) => off(a) - off(b)).map(a => a.place.tile), [20, 7, 30, 9, 44]);
  const g = recorder(), drawn = [];
  assert.equal(paintFarWords(g, cast, { zoom, lod: 'province', drawn, seen: flat(view, zoom), size: PIC }), 3);
  const lines = ['シンダー 900 出発 · ターン 44 に到着 · 行き先は封印中', 'シンダー 300 出発 · ターン 43 に到着 · 行き先は封印中', 'シンダー 700 · どこかに到着 · 開封待ち'];
  // (over its badge: the plate's foot 13 px over the badge's middle)
  const over = tile => { const p = placePoint(AT(tile)); return wordsAt({ x: p.x, y: p.y - RADIUS * 0.5 }, -(13 + 21.5), k); };
  assert.deepEqual(texts(g), [{ text: lines[0], ...over(20) }, { text: lines[1], ...over(7) }, { text: lines[2], ...over(30) }]);
  assert.deepEqual(drawn, [{ id: 'seal:901', part: 'far:tag', text: lines[0] }, { id: 'seal:902', part: 'far:tag', text: lines[1] }, { id: 'seal:905', part: 'far:tag', text: lines[2] }]);
  // only those whose badge is IN the picture are among the three: a picture whose left side cuts through the
  // Province — tiles 30 and 44 in it, the other three (20, 7, 9) out of it through that side — says those two, each
  // slid in from the side so far that its plate is whole (a plate the picture would cut is no line), and still over
  // its badge. (With two in the picture this scene does not say whether one out of it TAKES a place of the three:
  // the scene of the picture's three sides, below, does)
  const cut = { x: view.x + PIC.w / 2 / zoom + 50, y: view.y }, cutSeen = flat(cut, zoom), gc = recorder(), dc = [];
  assert.deepEqual(seals.map(a => { const p = placePoint(a.place), s = cutSeen(p.x, p.y - RADIUS * 0.5); return s.x >= 0 && s.x <= PIC.w; }), [false, false, true, false, true]);
  paintFarWords(gc, cast, { zoom, lod: 'province', drawn: dc, pass: createLabelPass({ zoom, screen: cutSeen, bounds: PIC }), seen: cutSeen, size: PIC });
  assert.deepEqual(dc.map(d => d.id), ['seal:903', 'seal:905']);
  for (const [i, tile] of [[0, 44], [1, 30]]) {
    const p = placePoint(AT(tile)), badge = cutSeen(p.x, p.y - RADIUS * 0.5), box = plates(gc)[i], s = cutSeen(box.x, box.y);
    assert.ok(s.x >= 0 && s.x + box.w * zoom <= PIC.w, `tile ${tile}: its plate is whole in the picture`);
    assert.ok(s.x <= badge.x && badge.x <= s.x + box.w * zoom && fix(s.y + box.h * zoom) === fix(badge.y - 13), `tile ${tile}: over its badge, at its own height`);
  }
  // (with no pass nothing slides a plate in: one the picture's side would cut is left out)
  const bare = []; paintFarWords(recorder(), cast, { zoom, lod: 'province', drawn: bare, seen: cutSeen, size: PIC });
  assert.deepEqual(bare, []);
  // each is the tile view's own line of that seal (living/paint.mjs), and its numbers are the record's
  for (const d of drawn) assert.equal(d.text, sealText(seals.find(a => a.id === d.id)), d.id);
  assert.equal(g.depth(), 0);
  // the picture's middle elsewhere: another three
  const far9 = []; paintFarWords(recorder(), cast, { zoom, lod: 'province', drawn: far9, seen: flat(placePoint(AT(9)), zoom), size: PIC });
  assert.deepEqual(far9.map(d => d.id), ['seal:904', 'seal:902', 'seal:905']);
  // (a departure the picture cannot place — `seen` has no answer for its badge's point — is not among the three: it
  // takes no line from one that can be placed. Here the nearest of all cannot be: the next three are said)
  const badge20 = placePoint(AT(20)), unplaced = (x, y) => (Math.abs(x - badge20.x) < 1e-6 && Math.abs(y - (badge20.y - RADIUS * 0.5)) < 1e-6 ? null : flat(view, zoom)(x, y));
  const placed = []; paintFarWords(recorder(), cast, { zoom, lod: 'province', drawn: placed, seen: unplaced, size: PIC });
  assert.deepEqual(placed.map(d => d.id), ['seal:902', 'seal:905', 'seal:904']);
  // a departure just OUT of the picture takes no place of the three, through whichever side it is out: three in the
  // picture — one of them in a corner, the farthest from its middle —, and a fourth just beyond the left side, the
  // right side, the top or the foot, nearer the middle than the one in the corner. The three in the picture are said
  // (the independent re-check of 2026-11-24, the night: only the foot was held — beyond the other three sides the
  // fourth took the corner one's line, and had none itself)
  const tilesAbout = [];
  for (let p = -1; p <= 5; p++) for (let q = -3; q <= 3; q++) for (let tile = 0; tile < PROVINCE_TILES; tile++) tilesAbout.push({ p, q, tile });
  const shown = flat(view, zoom), badgeOf = place => { const c = placePoint(place); return shown(c.x, c.y - RADIUS * 0.5); };
  const fromMiddle = place => { const s = badgeOf(place); return Math.hypot(s.x - PIC.w / 2, s.y - PIC.h / 2); };
  const nearestOf = ok => tilesAbout.filter(pl => ok(badgeOf(pl))).sort((a, b) => fromMiddle(a) - fromMiddle(b))[0];
  const inside = s => s.x >= 0 && s.x <= PIC.w && s.y >= 0 && s.y <= PIC.h;
  // (in the picture: one over its middle, one under it, and the farthest of those in its lower left corner that keep
  // a plate's room from the sides)
  const upper = nearestOf(s => Math.abs(s.x - PIC.w / 2) < 30 && Math.abs(s.y - 250) < 30), lower = nearestOf(s => Math.abs(s.x - PIC.w / 2) < 30 && Math.abs(s.y - 560) < 30);
  const corner = tilesAbout.filter(pl => { const s = badgeOf(pl); return s.x > 70 && s.x < 260 && s.y > 600 && s.y < PIC.h - 10; }).sort((a, b) => fromMiddle(b) - fromMiddle(a))[0];
  assert.ok(upper && lower && corner && [upper, lower, corner].every(pl => inside(badgeOf(pl))), 'three places in the picture');
  const beyond = {
    left: nearestOf(s => s.x < 0 && s.x > -40),
    right: nearestOf(s => s.x > PIC.w && s.x < PIC.w + 40),
    top: nearestOf(s => s.y < 0 && s.y > -40),
    foot: nearestOf(s => s.y > PIC.h && s.y < PIC.h + 40 && Math.abs(s.x - PIC.w / 2) > 250),
  };
  const sealAt = (id, place) => ({ id: `seal:${id}`, kind: 'seal', own: false, faction: 2, place, troops: 200000, arriveBell: BELL + 2, due: false });
  for (const [side, out] of Object.entries(beyond)) {
    assert.ok(out && !inside(badgeOf(out)) && fromMiddle(out) < fromMiddle(corner), `${side}: a place just out of the picture, nearer its middle than the corner's`);
    const four = [sealAt('out', out), sealAt('corner', corner), sealAt('upper', upper), sealAt('lower', lower)], said = [];
    paintFarWords(recorder(), four, { zoom, lod: 'province', drawn: said, pass: createLabelPass({ zoom, screen: shown, bounds: PIC }), seen: shown, size: PIC });
    assert.deepEqual(said.map(d => d.id).sort(), ['seal:corner', 'seal:lower', 'seal:upper'], `${side}: the three in the picture are said, and the one out of it is not`);
  }
  // (two as near as each other: the one that arrives sooner first, then by its name — the tile view's own rule)
  const twins = [{ ...seals[0], id: 'seal:b', arriveBell: BELL + 2 }, { ...seals[0], id: 'seal:a', arriveBell: BELL + 2 }, { ...seals[0], id: 'seal:c', arriveBell: BELL + 1 }, { ...seals[0], id: 'seal:d', arriveBell: BELL + 3 }], order = [];
  paintFarWords(recorder(), twins, { zoom, lod: 'province', drawn: order, seen: flat(view, zoom), size: PIC });
  assert.deepEqual(order.map(d => d.id), ['seal:c', 'seal:a', 'seal:b']);
  // where the caller does not say how the picture shows the world: the first three of the cast
  const plain = []; paintFarWords(recorder(), cast, { zoom, lod: 'province', drawn: plain });
  assert.deepEqual(plain.map(d => d.id), ['seal:901', 'seal:902', 'seal:903']);
  // the world chart: no word, and nothing is painted
  const gw = recorder();
  assert.equal(paintFarWords(gw, cast, { zoom: 0.2, lod: 'world', seen: flat(view, 0.2), size: PIC }), 0); assert.deepEqual(gw.calls, []);
  // an opened seal (a host that has arrived) and a host that stands have no line here: their marks say them
  const others = [{ id: 'landed:77', kind: 'landed', own: false, faction: 2, place: AT(30), troops: 400000, arriveBell: BELL - 2, earliest: BELL, share: 1 }, ...castOf({ ...base, standing: [stands('31', 20)] })];
  assert.equal(paintFarWords(recorder(), others, { zoom, lod: 'province', seen: flat(view, zoom), size: PIC }), 0);
  // a seal that cannot be said — one with no place, made by hand — is left out and told of; the others are said
  const told = [], kept = [];
  assert.doesNotThrow(() => paintFarWords(recorder(), [{ id: 'seal:x', kind: 'seal', place: null }, { id: 'seal:y', kind: 'seal', faction: 2, troops: 1000, place: { p: 2, q: 0, tile: 20 }, get arriveBell() { throw new TypeError('no turn'); } }, seals[0]], { zoom, lod: 'province', drawn: kept, warn: e => told.push(e) }));
  assert.deepEqual([kept.map(d => d.id), told.length], [['seal:901'], 2]);
});

test('a caravan of the viewer\'s own is said in the tile view\'s line of it, over its cart; another\'s caravan, and one with no road, has no words', () => {
  const zoom = 0.4, k = 1 / zoom;
  const cart = (id, own, more = {}) => ({ id: `cart:${id}`, kind: 'cart', own, faction: own ? 0 : 2, cargo: [0, 0, 300, 0, 0], hexes: ROAD, k: 0, f: 0.5, arriveBell: BELL + 2, to: { p: 2, q: 0, tile: 30, kind: 'vault', site: null }, ...more });
  const own = cart('a', true), g = recorder(), drawn = [];
  assert.equal(paintFarWords(g, [cart('b', false), own, cart('c', true, { hexes: [ROAD[0]] })], { zoom, lod: 'province', drawn }), 1);
  // (the cart is half-way along the first step of its road, by the board's own geometry; the plate's foot 22 px over it)
  const a = project(ROAD[0].q, ROAD[0].r), b = project(ROAD[1].q, ROAD[1].r), at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const line = '石材 300 → 貯蔵庫 · ターン 44 に到着';
  assert.deepEqual(texts(g), [{ text: line, ...wordsAt(at, -(22 + 21.5), k) }]);
  assert.deepEqual(drawn, [{ id: 'cart:a', part: 'far:tag', text: line }]);
  assert.equal(line, cartText(own, { named: false }), 'the tile view\'s line, without the word for what it is');
  // further along its road: the line is over where the cart is then
  const later = recorder(); paintFarWords(later, [cart('a', true, { k: 1, f: 0.25 })], { zoom, lod: 'province' });
  const c = project(ROAD[2].q, ROAD[2].r);
  assert.deepEqual(texts(later).map(t => [t.x, t.y]), [[wordsAt({ x: b.x + (c.x - b.x) * 0.25, y: b.y + (c.y - b.y) * 0.25 }, -(22 + 21.5), k).x, wordsAt({ x: b.x + (c.x - b.x) * 0.25, y: b.y + (c.y - b.y) * 0.25 }, -(22 + 21.5), k).y]]);
  // the world chart: none
  assert.equal(paintFarWords(recorder(), [own], { zoom: 0.2, lod: 'world' }), 0);
});

test('every far line but the march\'s yields: it is laid only where a place near enough is free of what the frame\'s pass holds — a flag, a box taken in it, the HUD —; a line that had to stand aside is a plate and nothing else; a plate the picture would cut is no line', () => {
  const zoom = 0.4, k = 1 / zoom;
  const B = placePoint({ p: 3, q: 0 }), view = B, seen = flat(view, zoom);
  const passOf = (nogo = []) => createLabelPass({ nogo, zoom, screen: seen, bounds: PIC });
  const run = (cast, pass, more = {}) => { const g = recorder(), drawn = []; const n = paintFarWords(g, cast, { zoom, lod: 'province', drawn, pass, seen, size: PIC, ...more }); return { g, drawn, n }; };
  /** A box of the picture's px as the pass keeps it. */
  const onScreen = b => { const s = seen(b.x, b.y); return { x: s.x, y: s.y, w: b.w * zoom, h: b.h * zoom }; };
  // (a departure from tile 20 of the Province at the picture's middle: its line is asked with its plate's foot 13 px
  // over its badge — half a tile over the tile's middle —, as wide as its words with their margins, 21.5 px high)
  const seal = { id: 'seal:9', kind: 'seal', own: false, faction: 2, place: { p: 3, q: 0, tile: 20 }, troops: 900000, arriveBell: BELL + 2, due: false }, p = placePoint(seal.place), from = { x: p.x, y: p.y - RADIUS * 0.5 };
  const plateW = sealText(seal).length * 7 + 22 * k, asked = { x: from.x - plateW / 2, y: from.y - (13 + 21.5) * k, w: plateW, h: 21.5 * k }, askedPx = onScreen(asked);
  const lineOps = g => g.calls.filter(c => ['moveTo', 'lineTo', 'arc', 'ellipse'].includes(c.op)).map(c => c.op);
  assert.ok(askedPx.x > 100 && askedPx.x + askedPx.w < PIC.w - 100 && askedPx.y > 100 && askedPx.y + askedPx.h < PIC.h - 100, '(the place asked is well inside the picture)');

  // room everywhere: where it is asked; the place is taken in the pass, so that no later label is laid on it
  const open = passOf(), first = run([seal], open);
  assert.deepEqual(texts(first.g), [{ text: sealText(seal), ...wordsAt(from, -(13 + 21.5), k) }]);
  assert.deepEqual(plates(first.g).map(b => [fix(b.x), fix(b.y), fix(b.w), fix(b.h)]), [[fix(asked.x), fix(asked.y), fix(asked.w), fix(asked.h)]]);
  assert.deepEqual(open.taken.map(b => [fix(b.x), fix(b.y), fix(b.w), fix(b.h)]), plates(first.g).map(onScreen).map(b => [fix(b.x), fix(b.y), fix(b.w), fix(b.h)]));
  // the HUD over that place and all about it (a no-go rectangle of the picture): no line
  const hud = passOf([{ x: askedPx.x - 200, y: askedPx.y - 60, w: askedPx.w + 400, h: 200 }]);
  assert.deepEqual(run([seal], hud).drawn, []);
  // a little in the way: the line stands aside — clear of it, no farther than its reach from where it was asked
  const nudged = passOf(), small = nudged.block(from.x, from.y, { x: from.x - 20 * k, y: asked.y + 12 * k, w: 40 * k, h: 12 * k }), moved = run([seal], nudged);
  assert.equal(moved.n, 1);
  const plate = onScreen(plates(moved.g)[0]);
  assert.ok(!hitsBox(plate, small), 'clear of what stood there');
  assert.ok((fix(plate.x) !== fix(askedPx.x) || fix(plate.y) !== fix(askedPx.y)) && Math.hypot(plate.x - askedPx.x, plate.y - askedPx.y) <= 34 + 1e-6, 'moved, within reach');
  // a flag laid in the pass where the line is asked — a host on a tile whose flag hangs there —: the line is not laid on it
  const flagBox = c => ({ x: c.x - (FLAG.w / 2 + FLAG.back) * k, y: c.y + (FLAG.drop - FLAG.back) * k, w: (FLAG.w + 2 * FLAG.back) * k, h: (FLAG.h + FLAG.foot) * k });
  const onPlate = Array.from({ length: PROVINCE_TILES }, (_, tile) => tile).find(tile => hitsBox(flagBox(placePoint({ p: 3, q: 0, tile })), asked));
  assert.ok(onPlate !== undefined, 'a tile whose flag hangs where the line is asked');
  const flagged = passOf(), host = castOf({ ...base, standing: [{ ...stands('31', onPlate), p: 3 }] }), fd = [];
  paintFarFlags(recorder(), host, { zoom, lod: 'province', drawn: fd, pass: flagged });
  assert.deepEqual([fd.length, flagged.taken.length], [1, 1]);
  assert.ok(hitsBox(askedPx, flagged.taken[0]), '(the flag lies where the line is asked)');
  const withFlag = run([...host, seal], flagged);
  assert.equal(withFlag.n, 1);
  assert.ok(!hitsBox(onScreen(plates(withFlag.g)[0]), flagged.taken[0]), 'the line is clear of the flag');

  // a departure's line: with no room near its badge it is left out; with a little in the way it stands higher — a
  // plate and nothing else: no thin line ties a far line to what it names (the tile view ties a line that stands
  // away — more than 12 px beyond its gap: living/index.mjs LEADER_FROM —; from afar none stands farther than its
  // reach, and a tie would run through what made it stand aside)
  const clear = run([seal], passOf());
  assert.deepEqual(clear.drawn, [{ id: 'seal:9', part: 'far:tag', text: sealText(seal) }]);
  const none = passOf(); none.block(from.x, from.y, { x: from.x - 400 * k, y: from.y - 120 * k, w: 800 * k, h: 240 * k });
  assert.deepEqual(run([seal], none).drawn, []);
  const low = passOf(); low.block(from.x, from.y, { x: from.x - 200 * k, y: from.y - 30 * k, w: 400 * k, h: 16 * k });
  const raised = run([seal], low);
  assert.deepEqual(raised.drawn, [{ id: 'seal:9', part: 'far:tag', text: sealText(seal) }]);
  const high = plates(raised.g)[0];
  assert.ok(high.y + high.h < from.y - 30 * k, 'over what was in the way');
  assert.ok(from.y - (high.y + high.h) > (13 + 12) * k, '…farther from its badge than the tile view lets a line stand untied');
  assert.deepEqual([lineOps(clear.g), lineOps(raised.g)], [[], []], 'nothing is drawn along a line');
  // two hosts that left one tile: both are said, the one that arrives sooner over the badge and the other over it —
  // and nothing is drawn across either
  const twin = { ...seal, id: 'seal:8', troops: 300000, arriveBell: BELL + 3 }, twins = run([twin, seal], passOf()), stack = plates(twins.g).map(onScreen);
  assert.deepEqual(twins.drawn.map(d => d.id), ['seal:9', 'seal:8']);
  assert.ok(stack[1].y + stack[1].h <= stack[0].y && !hitsBox(stack[0], stack[1]), 'one over the other');
  assert.deepEqual(lineOps(twins.g), []);

  // at the picture's sides: a departure seen at the very side has its line all the same — the pass slides the plate
  // in, whole, and it still stands over its badge: how far the side made it slide is not "standing aside" (for a
  // while such a line was left out: a departure within some 170 px of either side had none) —; one whose badge is
  // out of the picture has none; and near the top, where its plate would be cut, it has none either
  const at = (px, py = PIC.h / 2) => {
    const v = { x: from.x - (px - PIC.w / 2) / zoom, y: from.y - (py - PIC.h / 2) / zoom }, s = flat(v, zoom), g = recorder(), d = [];
    paintFarWords(g, [seal], { zoom, lod: 'province', drawn: d, pass: createLabelPass({ zoom, screen: s, bounds: PIC }), seen: s, size: PIC });
    const box = plates(g)[0] ?? null, c = box ? s(box.x, box.y) : null;
    return { n: d.length, left: c ? fix(c.x) : null, right: c ? fix(c.x + box.w * zoom) : null, top: c ? fix(c.y) : null, foot: c ? fix(c.y + box.h * zoom) : null };
  };
  const wide = (sealText(seal).length * 7 + 22 * k) * zoom;
  assert.ok(wide / 2 > 20 + 34, 'at 20 px from the side the plate must slide farther than a line may stand aside');
  for (const px of [20, 600, PIC.w - 20]) {
    const laid = at(px);
    assert.equal(laid.n, 1, `the badge ${px} px from the left side`);
    assert.ok(laid.left >= 0 && laid.right <= PIC.w && laid.left <= px && px <= laid.right, `${px}: whole in the picture, and over its badge`);
    assert.equal(laid.foot, fix(PIC.h / 2 - 13), `${px}: at its own height over the badge`);
  }
  assert.deepEqual([at(-10).n, at(PIC.w + 10).n, at(600, -10).n, at(600, PIC.h + 10).n], [0, 0, 0, 0], 'the badge out of the picture: no line');
  // (the plate is 21.5 px high, its foot 13 px over the badge: a badge less than 34.5 px under the picture's top has no line)
  assert.deepEqual([at(600, 20).n, at(600, 34).n, at(600, 35).n, at(600, 60).n], [0, 0, 1, 1]);
  assert.equal(at(600, 35).top, 0.5);
  // (…a plate the picture would cut is no line at ANY of its sides. With no pass nothing slides a plate in: a badge
  // 20 px from the right side, or from the left, has no line — its plate would be cut there)
  const unslid = px => { const v = { x: from.x - (px - PIC.w / 2) / zoom, y: from.y }, d = []; paintFarWords(recorder(), [seal], { zoom, lod: 'province', drawn: d, seen: flat(v, zoom), size: PIC }); return d.length; };
  assert.deepEqual([unslid(20), unslid(600), unslid(PIC.w - 20)], [0, 1, 0]);
  // (and at the foot: a line that a pass moves down — 30 px, within its reach — out through the picture's foot is not
  // laid; moved as far where there is room under it, it is. Its badge is 10 px over the foot of the picture in the
  // one, 100 px in the other: the plate moved down ends 17 px under the badge)
  const down = { place: (ax, ay, box, opts = {}) => (opts.keep ? { dx: 0, dy: 0 } : { dx: 0, dy: 30 * k }), block: () => null };
  const footed = over => { const v = { x: from.x, y: from.y - (PIC.h / 2 - over) / zoom }, d = []; paintFarWords(recorder(), [seal], { zoom, lod: 'province', drawn: d, pass: down, seen: flat(v, zoom), size: PIC }); return d.length; };
  assert.deepEqual([footed(10), footed(100)], [0, 1]);

  // a pass with no room for anything: no line that yields is laid — a departure's, a cart's
  const cart = { id: 'cart:a', kind: 'cart', own: true, faction: 0, cargo: [0, 0, 300, 0, 0], hexes: ROAD, k: 0, f: 0.5, arriveBell: BELL + 2, to: null };
  const full = run([seal, cart], { place: () => null, block: () => null });
  assert.deepEqual([full.n, full.g.calls.filter(c => c.op === 'fillText').length], [0, 0]);
  // …and with no pass at all every line that is in the picture is laid where it is asked — a plate and nothing else
  // (the cart of this test walks far out of this picture: a line the picture does not hold is not laid)
  const plain = run([seal, cart], null);
  assert.deepEqual([plain.drawn.map(d => d.id), lineOps(plain.g), plates(plain.g).length], [['seal:9'], [], 1]);
  const unsized = recorder(), du = [];
  paintFarWords(unsized, [seal, cart], { zoom, lod: 'province', drawn: du });
  assert.deepEqual(du.map(d => d.id), ['seal:9', 'cart:a'], 'where the caller does not say how the picture shows the world: a departure and a cart, where they are asked');
  // (a cart's line that had to stand higher is not tied to its cart either)
  const road0 = project(ROAD[0].q, ROAD[0].r), road1 = project(ROAD[1].q, ROAD[1].r), cartAt = { x: (road0.x + road1.x) / 2, y: (road0.y + road1.y) / 2 };
  const cartSeen = flat(cartAt, zoom), over = createLabelPass({ zoom, screen: cartSeen, bounds: PIC });
  over.block(cartAt.x, cartAt.y, { x: cartAt.x - 200 * k, y: cartAt.y - 40 * k, w: 400 * k, h: 16 * k });
  const gc = recorder(), dc = [];
  assert.equal(paintFarWords(gc, [cart], { zoom, lod: 'province', drawn: dc, pass: over, seen: cartSeen, size: PIC }), 1);
  assert.ok(plates(gc)[0].y + plates(gc)[0].h < cartAt.y - 40 * k, 'over what was in the way');
  assert.deepEqual([dc, lineOps(gc)], [[{ id: 'cart:a', part: 'far:tag', text: cartText(cart, { named: false }) }], []]);
  // only a cart that is IN the picture has its line (as a departure's badge): one that has walked 20 px out through
  // the picture's foot has none — though a plate 22 px over it would still lie whole in the picture —, nor one just
  // over the picture's top; 20 px inside the foot, and 60 px under the top, it has
  const cartLine = py => { const s = flat({ x: cartAt.x, y: cartAt.y - (py - PIC.h / 2) / zoom }, zoom), d = []; paintFarWords(recorder(), [cart], { zoom, lod: 'province', drawn: d, pass: createLabelPass({ zoom, screen: s, bounds: PIC }), seen: s, size: PIC }); return d.length; };
  assert.deepEqual([cartLine(PIC.h - 20), cartLine(PIC.h + 20), cartLine(-5), cartLine(60)], [1, 0, 0, 1]);
  // a departure's line is laid before a cart's: where both want one place, the departure's stands where it is asked
  // (the cart of this scene is right under the badge: its line would lie on the departure's)
  const hex20 = (() => { const want = placePoint({ p: 3, q: 0, tile: 20 }); for (let q = -40; q <= 40; q++) for (let r = -40; r <= 40; r++) { const c = project(q, r); if (Math.hypot(c.x - want.x, c.y - want.y) < 1) return { q, r }; } return null; })();
  assert.ok(hex20, 'the hex of that tile');
  const there = { ...cart, id: 'cart:t', hexes: [hex20, { q: hex20.q + 1, r: hex20.r }], k: 0, f: 0 };
  const order = run([there, seal], passOf());
  assert.deepEqual(order.drawn.map(d => d.id).slice(0, 1), ['seal:9']);
  assert.deepEqual(texts(order.g)[0], { text: sealText(seal), ...wordsAt(from, -(13 + 21.5), k) }, 'the departure\'s line where it is asked');
  assert.ok(order.drawn.length === 1 || !hitsBox(onScreen(plates(order.g)[0]), onScreen(plates(order.g)[1])), 'the cart\'s line gives way');
});

test('what the ground shows of the cast has a box each, which holds its mark — a battle\'s trace, a departure\'s badge, an opened seal, a cart, a building\'s badge, the forge, the arrowhead of the viewer\'s own march and its road\'s end —; the far words are laid clear of them: a mark\'s own line stands over its own mark, where it is asked — and the viewer\'s own march\'s line, near the end of its road, over the ring that marks that end', () => {
  const zoom = 0.4, k = 1 / zoom, st = { zoom, lod: 'province', still: true };
  const mark = (actor, part) => { const g = recorder(), drawn = []; paintAfar(g, st, [actor], { drawn }); const d = drawn.find(x => x.part === part); assert.ok(d, `${part} is drawn`); return { g, d, boxes: farMarkBoxes(drawn, zoom) }; };
  /** The one box of that kind among `boxes` — that there IS one is asserted (a mark with no box is the fault this test is for). */
  const oneOf = (boxes, part) => { const found = boxes.filter(b => b.part === part); assert.equal(found.length, 1, `one box of ${part}`); return found[0]; };
  const boxOf = (shot, part) => oneOf(shot.boxes, part);
  const square = b => [fix(b.ax), fix(b.ay), fix(b.x), fix(b.y), fix(b.w), fix(b.h)];
  const disc = (x, y, r) => [fix(x), fix(y), fix(x - r), fix(y - r), fix(2 * r), fix(2 * r)];
  // (the numbers are the painter's own, written out: a badge 9 px, an opened seal's ring 9.6, a trace's burst 8 with
  // a halo 4.4 wide round the viewer's own — the wider —, the forge's point 4.2, an arrowhead 9, the ring at a road's
  // end 6.5 — each with a little for its rim)
  assert.deepEqual([AFAR.badge, AFAR.landed, AFAR.forge, AFAR.cart, TRACE.r, TRACE.haloOwn[0], MARCH_AFAR.head, MARCH_AFAR.end], [9, 6, 4.2, 30, 8, 4.4, 9, 6.5]);
  assert.ok(TRACE.haloOwn[0] >= TRACE.halo[0]);
  // a battle's trace: about the mark's own middle (eight px over its tile's), as far as its burst and the halo round it reach
  const trace = mark({ id: 'trace:2,0,20', kind: 'trace', own: true, faction: null, place: AT(20), bell: BELL - 2, age: 0 }, 'far:trace'), c20 = placePoint(AT(20));
  assert.deepEqual(square(boxOf(trace, 'far:trace')), disc(c20.x, c20.y - 8 * k, (8 + 2.2) * k));
  const corners = trace.g.calls.filter(c => c.op === 'moveTo' || c.op === 'lineTo').map(c => ({ x: c.a[0], y: c.a[1] })), tb = boxOf(trace, 'far:trace'), halo = 2.2 * k;
  assert.ok(corners.length === 2 * BURST.length && corners.every(q => q.x - halo >= tb.x - 1e-9 && q.x + halo <= tb.x + tb.w + 1e-9 && q.y - halo >= tb.y - 1e-9 && q.y + halo <= tb.y + tb.h + 1e-9), 'its burst, with its halo, lies in the box');
  // a departure's badge: half a tile over the middle of the tile it left — where the page's badge is drawn (it is
  // moved there, and drawn about that point: its discs' radii are within the box)
  const seal = mark({ id: 'seal:9', kind: 'seal', own: false, faction: 2, place: AT(7), troops: 900000, arriveBell: BELL + 2, due: false }, 'far:seal'), c7 = placePoint(AT(7));
  assert.deepEqual(square(boxOf(seal, 'far:seal')), disc(c7.x, c7.y - RADIUS * 0.5, 10 * k));
  assert.deepEqual(seal.g.calls.filter(c => c.op === 'translate').map(c => c.a.map(fix)), [[fix(c7.x), fix(c7.y - RADIUS * 0.5)]]);
  assert.ok(Math.max(...seal.g.calls.filter(c => c.op === 'arc').map(c => c.a[2])) <= 10 * k);
  // an opened seal, in its ring
  const landed = mark({ id: 'landed:77', kind: 'landed', own: false, faction: 2, place: AT(30), troops: 400000, arriveBell: BELL - 2, earliest: BELL, share: 1 }, 'far:landed'), c30 = placePoint(AT(30));
  assert.deepEqual(square(boxOf(landed, 'far:landed')), disc(c30.x, c30.y, (9.6 + 2) * k));
  assert.ok(Math.max(...landed.g.calls.filter(c => c.op === 'arc' && fix(c.a[0]) === fix(c30.x) && fix(c.a[1]) === fix(c30.y)).map(c => c.a[2] + c.width / 2)) <= 11.6 * k + 1e-9, 'its ring, as wide as it is stroked');
  // a building's badge with the ring of its share, and the forge's point (a cold forge: a lit one has a soft glow about it, which a line may cross)
  const build = mark({ id: 'build:x', kind: 'build', own: true, faction: 0, place: AT(9), share: 0.4, queued: false }, 'far:build'), c9 = placePoint(AT(9));
  assert.deepEqual(square(boxOf(build, 'far:build')), disc(c9.x - RADIUS * 0.9, c9.y - RADIUS * 0.35, 15 * k));
  assert.ok(Math.max(...build.g.calls.filter(c => c.op === 'arc' && fix(c.a[0]) === fix(c9.x - RADIUS * 0.9)).map(c => c.a[2] + c.width / 2)) <= 15 * k + 1e-9);
  const forge = mark({ id: 'workshop:x', kind: 'workshop', own: true, faction: 0, place: AT(9), state: 'cold' }, 'far:forge');
  assert.deepEqual(square(boxOf(forge, 'far:forge')), disc(c9.x + RADIUS * 1.0, c9.y - RADIUS * 0.3, 6.2 * k));
  assert.ok(Math.max(...forge.g.calls.filter(c => c.op === 'arc').map(c => c.a[2])) <= 6.2 * k);
  // a cart: the box holds the cart's art, whichever way it faces (the art itself, painted as the far painter paints it)
  const cartActor = { id: 'cart:a', kind: 'cart', own: true, faction: 0, cargo: [0, 0, 300, 0, 0], hexes: ROAD, k: 0, f: 0.5, arriveBell: BELL + 2, to: null }, cart = mark(cartActor, 'far:cart'), cb = boxOf(cart, 'far:cart');
  const u = Math.max(RADIUS * 0.95 * 1.25, 30 * k);
  assert.deepEqual(square(cb), [fix(cart.d.x), fix(cart.d.y), fix(cart.d.x - 0.62 * u), fix(cart.d.y - 0.47 * u), fix(1.24 * u), fix(0.84 * u)]);
  // (the art itself, painted on a canvas that has gradients — the art asks for them — far from the board's origin,
  // so that what it draws about its own foot is told from what it draws under a moved canvas: its soft shadow.
  // Every place it inks — the ends of its lines, its ellipses as wide as they are stroked — as a share of its size)
  const X = 5000, Y = 3000, art = (() => { const r = recorder(); return new Proxy(r, { get: (t, key) => (key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : t[key]), set: (t, key, v) => { t[key] = v; return true; } }); })();
  paintCartArt(art, X, Y, u, { faction: 0, own: true, load: null, dir: 1 });
  const pts = art.calls.flatMap(c => (c.op === 'ellipse' ? [[c.a[0] - c.a[2] - c.width / 2, c.a[1] - c.a[3] - c.width / 2], [c.a[0] + c.a[2] + c.width / 2, c.a[1] + c.a[3] + c.width / 2]] : c.op === 'moveTo' || c.op === 'lineTo' ? [[c.a[0], c.a[1]]] : c.op === 'bezierCurveTo' ? [[c.a[0], c.a[1]], [c.a[2], c.a[3]], [c.a[4], c.a[5]]] : []))
    .filter(([x]) => Math.abs(x - X) < 3 * u).map(([x, y]) => [(x - X) / u, (y - Y) / u]);
  assert.ok(pts.length > 40, 'the art is drawn about its own foot');
  // (facing right as drawn, and facing left — the same art mirrored about the cart's foot)
  for (const way of [1, -1]) for (const [x, y] of pts) assert.ok(way * x >= -0.62 && way * x <= 0.62 && y >= -0.47 - 1e-9 && y <= 0.37, `the cart's art at ${fix(x)}, ${fix(y)} of its size, facing ${way}`);
  assert.ok(Math.max(...pts.map(q => q[0])) > 0.55 && Math.min(...pts.map(q => q[1])) < -0.4 && Math.max(...pts.map(q => q[1])) > 0.3, 'and the box is no larger than the art asks');
  // the viewer's own march: its arrowhead, and the ring at its road's end
  const march = mark(castOf({ ...base, marches: [{ host: '51', unit: 0, troops: 300, hexes: ROAD, departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 }] })[0], 'far:march');
  assert.deepEqual(march.boxes.map(b => [b.part, ...square(b)]), [['far:march', ...disc(march.d.x, march.d.y, 9.5 * k)], ['far:march:end', ...disc(march.d.end.x, march.d.end.y, 8 * k)]]);
  // what is no such mark has no box: a flag (its box is taken where it is laid), a mark with no place, and a part the
  // far views draw no more — a border's line, a land's words: the borders left the far views on 2026-12-07
  // (FARVIEW-2.ja.md, 案 A)
  assert.deepEqual(farMarkBoxes([{ id: 'border:2', part: 'far:border' }, { id: 'f', part: 'far:host', x: 1, y: 2 }, { id: 't', part: 'far:trace' }, { id: 'w', part: 'far:words', text: 'x' }, null], zoom), []);
  assert.deepEqual([farMarkBoxes(null, zoom), farMarkBoxes([{ id: 's', part: 'far:seal', x: 1, y: 2 }], 0)], [[], []]);

  // ---- the words are laid clear of them
  const B = placePoint({ p: 3, q: 0 }), seen = flat(B, zoom);
  const onScreen = b => { const s = seen(b.x, b.y); return { x: s.x, y: s.y, w: b.w * zoom, h: b.h * zoom }; };
  const laid = (cast, more = {}) => {
    const ground = recorder(), drawn = [], g = recorder();
    paintAfar(ground, st, cast, { drawn });
    const marks = farMarkBoxes(drawn, zoom), pass = createLabelPass({ zoom, screen: seen, bounds: PIC });
    const n = paintFarWords(g, cast, { zoom, lod: 'province', drawn, pass, seen, size: PIC, marks, ...more });
    return { g, drawn, n, marks, pass };
  };
  // a departure from tile 20 of the Province at the picture's middle, and the place its line is asked at (world px):
  // its plate's foot 13 px over its badge
  const dep = { id: 'seal:5', kind: 'seal', own: false, faction: 2, place: { p: 3, q: 0, tile: 20 }, troops: 900000, arriveBell: BELL + 2, due: false }, d20 = placePoint(dep.place), badge20 = { x: d20.x, y: d20.y - RADIUS * 0.5 };
  const depW = sealText(dep).length * 7 + 22 * k, askedAt = { x: badge20.x - depW / 2, y: badge20.y - (13 + 21.5) * k, w: depW, h: 21.5 * k };
  // its own badge does not push it away: alone, its line stands over its badge, where it is asked
  const lone = laid([dep]);
  assert.deepEqual(texts(lone.g), [{ text: sealText(dep), ...wordsAt(badge20, -(13 + 21.5), k) }]);
  // a tile whose battle's trace lies on that place: the line stands clear of the trace
  const others = Array.from({ length: PROVINCE_TILES }, (_, tile) => tile).filter(tile => tile !== 20);
  const traceAt = tile => { const c = placePoint({ p: 3, q: 0, tile }), r = (TRACE.r + TRACE.haloOwn[0] / 2) * k; return { x: c.x - r, y: c.y - TRACE.up * k - r, w: 2 * r, h: 2 * r }; };
  const struck = others.find(tile => hitsBox(traceAt(tile), askedAt));
  assert.ok(struck !== undefined, 'a tile whose trace lies on the place the line is asked at');
  const fought = { id: `trace:3,0,${struck}`, kind: 'trace', own: false, faction: null, place: { p: 3, q: 0, tile: struck }, bell: BELL - 2, age: 0 };
  const withTrace = laid([dep, fought]), mb = onScreen(oneOf(withTrace.marks, 'far:trace'));
  assert.ok(hitsBox(mb, onScreen(askedAt)), '(the trace lies on the place the line is asked at)');
  assert.equal(withTrace.n, 1);
  assert.ok(!hitsBox(onScreen(plates(withTrace.g)[0]), mb), 'the departure\'s line stands clear of the trace');
  // (without the boxes handed over it lies on it)
  const covered = (() => { const g = recorder(); paintFarWords(g, [dep, fought], { zoom, lod: 'province', pass: createLabelPass({ zoom, screen: seen, bounds: PIC }), seen, size: PIC }); return onScreen(plates(g)[0]); })();
  assert.ok(hitsBox(covered, mb));
  // the same with another departure's badge there: no plate lies on a badge — the other's line stands over its own
  // badge, and this one's stands aside or is left out
  const badgeAt = tile => { const c = placePoint({ p: 3, q: 0, tile }); return { x: c.x - 10 * k, y: c.y - RADIUS * 0.5 - 10 * k, w: 20 * k, h: 20 * k }; };
  const beneath = others.find(tile => hitsBox(badgeAt(tile), askedAt));
  assert.ok(beneath !== undefined, 'a tile whose departure\'s badge lies on the place the line is asked at');
  const dep2 = { ...dep, id: 'seal:6', place: { p: 3, q: 0, tile: beneath } }, d2 = placePoint(dep2.place);
  const withBadge = laid([dep, dep2]), badges = withBadge.marks.filter(b => b.part === 'far:seal').map(onScreen);
  assert.equal(badges.length, 2);
  assert.ok(withBadge.n >= 1);
  for (const pl of plates(withBadge.g)) for (const b of badges) assert.ok(!hitsBox(onScreen(pl), b), 'no plate on a badge');
  const said = withBadge.drawn.filter(d => d.part === 'far:tag').map(d => d.id), at6 = texts(withBadge.g)[said.indexOf('seal:6')];
  assert.ok(said.includes('seal:6'));
  assert.ok(Math.abs(at6.x - wordsAt({ x: d2.x, y: d2.y - RADIUS * 0.5 }, -(13 + 21.5), k).x) <= 34 * k + 1e-6, 'the other\'s line over its own badge');
  // two hosts that left one tile near the picture's top: the second line has no place over the first (the picture
  // would cut it) — and it is not put on the badge: it is left out
  const top = { x: badge20.x, y: badge20.y + (PIC.h / 2 - 40) / zoom }, topSeen = flat(top, zoom);
  const twoG = recorder(), twoGround = recorder(), twoDrawn = [], pair = [dep, { ...dep, id: 'seal:6', arriveBell: BELL + 3 }];
  paintAfar(twoGround, st, pair, { drawn: twoDrawn });
  const twoMarks = farMarkBoxes(twoDrawn, zoom);
  paintFarWords(twoG, pair, { zoom, lod: 'province', drawn: twoDrawn, pass: createLabelPass({ zoom, screen: topSeen, bounds: PIC }), seen: topSeen, size: PIC, marks: twoMarks });
  assert.deepEqual(twoDrawn.filter(d => d.part === 'far:tag').map(d => d.id), ['seal:5']);
  // a cart, and the viewer's own march: each line where it is asked, over its own mark
  const ownCart = laid([cartActor], { seen: flat(cart.d, zoom), pass: createLabelPass({ zoom, screen: flat(cart.d, zoom), bounds: PIC }) });
  assert.deepEqual(texts(ownCart.g), [{ text: cartText(cartActor, { named: false }), ...wordsAt(cart.d, -(22 + 21.5), k) }]);
  const marching = castOf({ ...base, marches: [{ host: '51', unit: 0, troops: 300, hexes: ROAD, departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 }] });
  const head = marchPoint(marching[0]), ownMarch = laid(marching, { seen: flat(head, zoom), pass: createLabelPass({ zoom, screen: flat(head, zoom), bounds: PIC }) });
  assert.deepEqual(texts(ownMarch.g), [{ text: marchTagText(BELL + 2), ...wordsAt(head, -(12 + 21.5), k) }]);
  // …the march's own line, though, is laid through the pass that holds the marks, and the ring at the END of its own
  // road is one of them: where the arrowhead comes close under that ring — a road that runs up the picture — the line
  // (never left out) stands over the ring, clear of it, not 12 px over the arrowhead. Far from the end it stands
  // where it always did; and without the boxes it would lie on the ring (as it did until the ground's marks were
  // taken in the pass: the independent re-check of 2026-11-24, the night, measured the change)
  const upRoad = [{ q: 0, r: 4 }, { q: 0, r: 3 }, { q: 0, r: 2 }, { q: 0, r: 1 }, { q: 0, r: 0 }];
  const marchLine = (share, withMarks = true) => {
    const walking = castOf({ ...base, marches: [{ host: '51', unit: 0, troops: 300, hexes: upRoad, departBell: BELL - 2, arriveBell: BELL + 1, arrived: false, share, faction: 0 }] });
    const at = marchPoint(walking[0]), seenM = flat(at, zoom), gd = [], gl = recorder(), d = [];
    paintAfar(recorder(), st, walking, { drawn: gd });
    const boxes = farMarkBoxes(gd, zoom), ring = oneOf(boxes, 'far:march:end');
    paintFarWords(gl, walking, { zoom, lod: 'province', drawn: d, pass: createLabelPass({ zoom, screen: seenM, bounds: PIC }), seen: seenM, size: PIC, marks: withMarks ? boxes : [] });
    const plate = plates(gl)[0];
    // (screen px: how far the plate's foot stands over the arrowhead, how far aside its middle is, and how far over the arrowhead the ring's top is)
    return { n: d.length, foot: fix((at.y - (plate.y + plate.h)) * zoom), aside: fix((plate.x + plate.w / 2 - at.x) * zoom) || 0, onRing: hitsBox(plate, ring), ringTop: fix((at.y - ring.y) * zoom) };
  };
  const farOff = marchLine(0.3), close = marchLine(0.9), boxless = marchLine(0.9, false);
  assert.deepEqual([farOff.n, farOff.foot, farOff.aside, farOff.onRing], [1, 12, 0, false], 'far from its road\'s end: 12 px over the arrowhead');
  assert.deepEqual([boxless.n, boxless.foot, boxless.aside, boxless.onRing], [1, 12, 0, true], '(near the end, without the boxes: on the ring)');
  assert.deepEqual([close.n, close.aside, close.onRing], [1, 0, false], 'near the end: laid, straight over the arrowhead, clear of the ring');
  assert.ok(close.foot >= close.ringTop + 2 - 1e-6 && close.foot <= close.ringTop + 2 + 5 + 1e-6, `over the ring, as near as the pass lets a label stand (its foot ${close.foot} px over the arrowhead, the ring's top ${close.ringTop})`);
  // a mark's box that cannot be taken — a pass that fails — is told of, and the words are laid all the same
  const told = [], failing = { block: () => { throw new TypeError('no room for boxes'); }, place: () => ({ dx: 0, dy: 0 }) };
  assert.equal(paintFarWords(recorder(), [dep], { zoom, lod: 'province', pass: failing, marks: [{ ax: 0, ay: 0, x: 0, y: 0, w: 1, h: 1 }, null], warn: e => told.push(e) }), 1);
  assert.equal(told.length, 1);
});

test('the map\'s own warning of an attack — the red ring round a holding of the viewer\'s, and the earliest turn under it, which the map writes without its label pass — has a box the far words keep clear of', () => {
  const zoom = 0.4, k = 1 / zoom, c = placePoint(AT(30));
  // (the map's own measures of that label, as text: the ring's size and its breath, the face of the words, their margins and where they hang)
  const fmap = sourceOf('permutation-server/web/frontier/map/fmap.mjs');
  for (const line of ['const r = Math.max(RADIUS * 1.3, 18 * k) * (1 + pulse * 0.12);', 'ctx.font = `700 ${12 * k}px system-ui, sans-serif`; ctx.textAlign = \'center\'; ctx.textBaseline = \'middle\';', 'const tw = ctx.measureText(text).width + 12 * k, th = 18 * k, y = c.y + r * 0.78 + 4 * k;', "if (src.threats?.length) { paintThreats(o, src.threats, z, src.threatLabel ?? null, 'label'); this.invalidateSoon(); }"]) assert.ok(fmap.includes(line), line);
  const label = w => `来襲の恐れ · ターン ${w.bell}`, g = recorder();
  const boxes = warningBoxes([{ p: 2, q: 0, tile: 30, bell: 44 }, { p: 2, q: 0, tile: 30, bell: 45 }, { p: 2, q: 0, bell: 44 }, null], { zoom, label, g });
  const r = Math.max(RADIUS * 1.3, 18 * k) * 1.12, tw = label({ bell: 44 }).length * 7 + 12 * k, half = Math.max(r, tw / 2);
  assert.deepEqual(boxes.map(b => [b.id, b.part, fix(b.ax), fix(b.ay), fix(b.x), fix(b.y), fix(b.w), fix(b.h)]), [['threat:2,0,30', 'map:threat', fix(c.x), fix(c.y), fix(c.x - half), fix(c.y - r), fix(2 * half), fix(r + r * 0.78 + 22 * k)]], 'one a holding: the ring at its widest, and the words under it');
  assert.equal(g.depth(), 0);
  // (the words' rectangle as the map draws it at any moment of the ring's breath lies in the box)
  for (const pulse of [0, 0.5, 1]) { const rr = Math.max(RADIUS * 1.3, 18 * k) * (1 + pulse * 0.12), y = c.y + rr * 0.78 + 4 * k, b = boxes[0]; assert.ok(c.x - tw / 2 >= b.x - 1e-9 && c.x + tw / 2 <= b.x + b.w + 1e-9 && y >= b.y && y + 18 * k <= b.y + b.h + 1e-9 && c.y - rr >= b.y - 1e-9, `pulse ${pulse}`); }
  // (these words are narrower than the ring: the box is as wide as the ring. Longer words — made up for this test:
  // the page's own are short — make it as wide as their plate, measured in the very face the map writes them in, with
  // its margins: on a canvas where every face has its own widths)
  assert.ok(tw / 2 < r);
  const long = w => `来襲の恐れ · ターン ${w.bell} · 門の前の軍は、兵 12,000`, gf = faced();
  const wideBox = warningBoxes([{ p: 2, q: 0, tile: 30, bell: 44 }], { zoom, label: long, g: gf })[0];
  const twLong = long({ bell: 44 }).length * letterIn(`700 ${12 * k}px system-ui, sans-serif`) + 12 * k;
  assert.ok(twLong / 2 > r && letterIn(`700 ${12 * k}px system-ui, sans-serif`) !== letterIn(`400 ${12 * k}px system-ui, sans-serif`));
  assert.deepEqual([fix(wideBox.x), fix(wideBox.w), fix(wideBox.y), fix(wideBox.h)], [fix(c.x - twLong / 2), fix(twLong), fix(c.y - r), fix(r + r * 0.78 + 22 * k)]);
  assert.equal(gf.depth(), 0);
  // no words to say (the map draws the ring alone), no canvas to measure them on: the ring's box — the ring whole
  assert.deepEqual(warningBoxes([{ p: 2, q: 0, tile: 30 }], { zoom }).map(b => [fix(b.x), fix(b.y), fix(b.w), fix(b.h)]), [[fix(c.x - r), fix(c.y - r), fix(2 * r), fix(2 * r)]]);
  assert.deepEqual(warningBoxes([{ p: 2, q: 0, tile: 30 }], { zoom, label, g: null }).map(b => fix(b.h)), [fix(2 * r)]);
  assert.deepEqual(warningBoxes([{ p: 2, q: 0, tile: 30 }], { zoom, label: () => { throw new Error('no words'); }, g: recorder() }).map(b => fix(b.h)), [fix(2 * r)]);
  assert.deepEqual(warningBoxes([{ p: 2, q: 0, tile: 30 }], { zoom, label: () => '', g: recorder() }).map(b => fix(b.h)), [fix(2 * r)], 'words that are none');
  assert.deepEqual([warningBoxes(null), warningBoxes([], { zoom }), warningBoxes([{ p: 2, q: 0, tile: 30 }], { zoom: 0 })], [[], [], []]);
  // a departure next to the threatened holding: its line would lie on the warning — it stands clear of it, or is left out
  const tile = Array.from({ length: PROVINCE_TILES }, (_, i) => ({ i, at: placePoint(AT(i)) })).filter(t => Math.abs(t.at.x - c.x) * zoom <= 12 && (t.at.y - c.y) * zoom >= 60 && (t.at.y - c.y) * zoom <= 100).sort((a, b) => a.at.y - b.at.y)[0];
  assert.ok(tile, 'a tile under the holding, whose departure\'s line would lie on the warning\'s words');
  const dep = { id: 'seal:5', kind: 'seal', own: false, faction: 2, place: AT(tile.i), troops: 900000, arriveBell: BELL + 2, due: false }, seen = flat(c, zoom);
  const onScreen = b => { const s = seen(b.x, b.y); return { x: s.x, y: s.y, w: b.w * zoom, h: b.h * zoom }; };
  const run = marks => { const gw = recorder(), d = []; paintFarWords(gw, [dep], { zoom, lod: 'province', drawn: d, pass: createLabelPass({ zoom, screen: seen, bounds: PIC }), seen, size: PIC, marks }); return plates(gw).map(onScreen); };
  const warning = onScreen(boxes[0]);
  assert.ok(run([]).some(p => hitsBox(p, warning)), '(without the box the line lies on the warning)');
  assert.ok(run(boxes).every(p => !hitsBox(p, warning)), 'with it: clear of the warning, or not laid');
});

// ---- each far mark, drawn whole (2026-12-07: of the rewrites of living/afar.mjs that no test saw — part-mutants.mjs
// —, most were in HOW a mark is drawn: its colours, its sizes in screen px, its place beside its tile, what the world
// chart leaves out, whether the canvas is given back. Each test below holds one mark's picture, in screen px; the
// page's own badge, seal and art are held against their own painters, called as the far painter is to call them.)
const TAU4 = 6.2832;
/** A stroke and a fill as `screenInks` lists them (a stroke's caps and joins round, as the far marks have them, unless said). */
const stroked = (stroke, width, path, { dash = [], cap = 'round', join = 'round', alpha = 1 } = {}) => ({ stroke, alpha, width, dash, cap, join, path });
const filled = (fill, path, alpha = 1) => ({ fill, alpha, path });
const circle = (x, y, r) => [['arc', x, y, r, 0, TAU4]];

test('the forge from afar tells how the viewer\'s own workshop runs, at the middle distance alone: lit, a glow round a warm point — full at full run, half as bright when short of what it works —; cold, a dark point and no glow. It stands beside the village\'s tile, to the right and up', () => {
  const zoom = 0.42, c = placePoint(AT(30)), o = { x: c.x + RADIUS, y: c.y - RADIUS * 0.3 };
  const forge = state => castOf({ ...base, workshop: { p: 2, q: 0, site: 4, tile: 30, faction: 0, copies: 2, bps: 10000, state, lacking: state === 'full' ? [] : ['ore'], perHour: 12 } });
  const glow = a => filled({ radial: [0, 0, 0, 0, 0, 14.28], stops: [[0, `rgba(255,190,90,${a})`], [1, 'rgba(255,150,60,0)']] }, circle(0, 0, 14.28));
  for (const [state, picture] of [
    ['full', [glow('0.750'), filled('rgba(20,14,6,.8)', circle(0, 0, 5.4)), filled('#ffd27a', circle(0, 0, 4.2))]],
    ['short', [glow('0.375'), filled('rgba(20,14,6,.8)', circle(0, 0, 5.4)), filled('#c2562a', circle(0, 0, 4.2))]],
    ['cold', [filled('rgba(20,14,6,.8)', circle(0, 0, 5.4)), filled('#4a443e', circle(0, 0, 4.2))]]]) {
    const cast = forge(state), g = recorder({ art: true }), drawn = [];
    assert.equal(paintAfar(g, { zoom, lod: 'province', still: true }, cast, { drawn }), 1, state);
    assert.deepEqual(screenInks(g, zoom, o), picture, state);
    assert.deepEqual(drawn.map(d => [d.id, d.part, fix(d.x), fix(d.y), d.state]), [['workshop:2,0,4', 'far:forge', fix(o.x), fix(o.y), state]]);
    assert.deepEqual(lookOf(g), FRESH, `${state}: the canvas is given back`);
    // the world chart: no forge
    const w = recorder({ art: true }), dw = [];
    assert.equal(paintAfar(w, { zoom: 0.2, lod: 'world', still: true }, cast, { drawn: dw }), 0);
    assert.deepEqual([w.calls, dw], [[], []], `${state}: none on the world chart`);
  }
});

test('a building going up, from afar: the page\'s own "build" badge beside the village\'s tile, to the left and up, stood there; round it a ring that fills from the top as far as the work is along. Nothing of an item that waits its turn, and nothing on the world chart', () => {
  const zoom = 0.42, c = placePoint(AT(30)), x = c.x - RADIUS * 0.9, y = c.y - RADIUS * 0.35;
  const build = more => ({ p: 2, q: 0, site: 4, tile: 30, slot: 0, item: 3, own: true, faction: 0, share: 0.25, doneAt: NOW + 600, ...more });
  const track = stroked('rgba(14,22,20,.6)', 3.6, circle(0, 0, 13), { join: 'miter' });
  const along = end => stroked(GOLD, 2.2, [['arc', 0, 0, 13, -1.5708, end]], { join: 'miter' });
  for (const [faction, fill, dark] of [[0, FACTION_FILL[0], FACTION_DARK[0]], [null, '#8a8a80', '#3a3a34']]) {
    for (const [share, ring] of [[0.25, [track, along(0)]], [0.6, [track, along(2.1991)]], [0.005, [track, along(-1.5394)]], [0.003, [track]], [0, [track]]]) {
      for (const tilt of [null, TILT]) {
        const say = `nation ${faction}, share ${share}, ${tilt ? 'tilted' : 'flat'}`, g = recorder({ art: true }), drawn = [], asked = [];
        const n = paintAfar(g, { zoom, lod: 'province', still: true }, castOf({ ...base, builds: [build({ faction, share })] }), { drawn, standAt: (sx, sy) => { asked.push([fix(sx), fix(sy)]); return tilt; } });
        assert.equal(n, 1, say);
        assert.deepEqual(asked, [[fix(x), fix(y)]], `${say}: it is stood where it is drawn`);
        const badge = recorder({ art: true });
        standing(badge, tilt, x, y, () => paintBadge(badge, x, y, 'build', { faction: faction ?? 6, zoom, r: 9, fill, dark }));
        assert.ok(badge.calls.length > 5);
        assert.deepEqual(g.calls.slice(0, badge.calls.length), badge.calls, `${say}: the badge`);
        // (the ring is read from the whole picture: a path the badge left is not in it)
        assert.deepEqual(screenInks(g, zoom, { x, y }).slice(-ring.length), ring, `${say}: the ring`);
        assert.deepEqual(drawn.map(d => [d.id, d.part, fix(d.x), fix(d.y), d.share]), [['build:2,0,4:0', 'far:build', fix(x), fix(y), share]]);
        if (!tilt) assert.deepEqual(lookOf(g), FRESH, `${say}: the canvas is given back`);
      }
    }
  }
  const queued = recorder({ art: true }), dq = [];
  assert.equal(paintAfar(queued, { zoom, lod: 'province', still: true }, castOf({ ...base, builds: [build({ queued: true, order: 1 })] }), { drawn: dq }), 0);
  assert.deepEqual([queued.calls, dq], [[], []], 'an item that waits its turn');
  const world = recorder({ art: true }), dw = [];
  assert.equal(paintAfar(world, { zoom: 0.2, lod: 'world', still: true }, castOf({ ...base, builds: [build()] }), { drawn: dw }), 0);
  assert.deepEqual([world.calls, dw], [[], []], 'the world chart');
});

test('another village\'s building going up, from the page\'s records to the far picture: its badge only where its tile is in sight, in the colour of the nation that holds the village as the map\'s own tile names it — the Province\'s own mirror of the site where the page holds one, else the rings\' overviews; nation 0\'s too —, grey where they name none of the six; out of sight, the very same picture as with no such record', () => {
  const zoom = 0.42, c = placePoint(AT(30)), x = c.x - RADIUS * 0.9, y = c.y - RADIUS * 0.35;
  // (Province (2, 0): its village 4 on tile 30, which `owner` holds — the rings' overview —; the village's public
  // BUILD record, logged the turn before this one, done in ten minutes. The survey says `level` of tile 30, 3 of the
  // rest)
  const scene = (owner, level, life = true) => {
    const s = page({ sight: (p, q, tile) => (p === 2 && q === 0 && tile === 30 ? level : 3), provinces: [{ p: 2, q: 0, entries: [], sites: [3, 9, 15, 21, 30] }] });
    if (life) s.fs.life = new Map([['2,0,4', { build: { item: 1, doneAt: NOW + 600, bell: BELL - 1 } }]]);
    s.fs.overviews.set(1, { provinces: [{ p: 2, q: 0, sites: [0, 0, 0, 0, 1], owners: [255, 255, 255, 255, owner] }] });
    return s;
  };
  const picture = s => { const g = recorder({ art: true }), drawn = []; return { g, drawn, n: paintAfar(g, { zoom, lod: 'province', still: true }, castOf(readFacts(s.fs, s.model)), { drawn, standAt: () => TILT }) }; };
  for (const [owner, f, fill, dark] of [[3, 3, FACTION_FILL[3], FACTION_DARK[3]], [0, 0, FACTION_FILL[0], FACTION_DARK[0]], [255, 6, '#8a8a80', '#3a3a34'], [6, 6, '#8a8a80', '#3a3a34']]) {
    const seen = picture(scene(owner, 3)), badge = recorder({ art: true });
    standing(badge, TILT, x, y, () => paintBadge(badge, x, y, 'build', { faction: f, zoom, r: 9, fill, dark }));
    assert.ok(badge.calls.length > 5);
    assert.equal(seen.n, 1, `held by ${owner}`);
    assert.deepEqual(seen.g.calls.slice(0, badge.calls.length), badge.calls, `held by ${owner}: the badge, in the colour of its nation`);
    assert.deepEqual(seen.drawn.map(d => [d.id, d.part, fix(d.x), fix(d.y)]), [['build:2,0,4:0', 'far:build', fix(x), fix(y)]], `held by ${owner}`);
    // out of sight — the survey's level 2, 1 or 0 for its tile —: nothing, call for call as a page with no such record
    for (const level of [2, 1, 0]) {
      const unseen = picture(scene(owner, level)), none = picture(scene(owner, level, false));
      assert.deepEqual([unseen.n, unseen.drawn, unseen.g.calls], [0, [], none.g.calls], `held by ${owner}, level ${level}`);
    }
  }
  // the Province's own mirror of the site is believed before the overviews, as the map's own tile believes it — the
  // near view's worker there is drawn in that nation —: a village the overviews still give to nation 4 and the
  // mirror to nation 3 has nation 3's badge (for some hours of 2026-12-07 nation 4's: the second round of the
  // independent review of unit 3d)
  const changed = scene(4, 3);
  changed.fs.provinces.get('2,0').province.siteMirror = [null, null, null, null, { state: 1, faction: 3 }];
  const shown = picture(changed), badge = recorder({ art: true });
  standing(badge, TILT, x, y, () => paintBadge(badge, x, y, 'build', { faction: 3, zoom, r: 9, fill: FACTION_FILL[3], dark: FACTION_DARK[3] }));
  assert.equal(shown.n, 1);
  assert.deepEqual(shown.g.calls.slice(0, badge.calls.length), badge.calls, 'the mirror\'s nation');
});

test('another nation\'s departure from afar is the page\'s own "departed" badge half a hex over the tile it left, stood there — on the world chart a point in its nation\'s colour on a dark rim —, and nothing more: an actor that carried a road, a goal, a way or another size and turn is drawn the very same', () => {
  const c = placePoint(AT(20)), bx = c.x, by = c.y - RADIUS * 0.5;
  const seal = (faction, more = {}) => ({ id: 'seal:900', kind: 'seal', own: false, faction, place: AT(20), troops: 900, arriveBell: BELL + 2, due: false, ...more });
  for (const [faction, fill, dark, dot] of [[2, FACTION_FILL[2], FACTION_DARK[2], FACTION_FILL[2]], [null, '#8a8a80', '#3a3a34', '#b07a12']]) {
    const zoom = 0.42, g = recorder(), want = recorder(), drawn = [];
    assert.equal(paintAfar(g, { zoom, lod: 'province', still: true }, [seal(faction)], { drawn, standAt: () => TILT }), 1);
    standing(want, TILT, bx, by, () => paintBadge(want, bx, by, 'depart', { faction: faction ?? 6, zoom, r: 9, fill, dark }));
    assert.ok(want.calls.length > 5);
    assert.deepEqual(g.calls, want.calls, `nation ${faction}: the badge`);
    assert.deepEqual([drawn, lookOf(g)], [[{ id: 'seal:900', part: 'far:seal', x: c.x, y: c.y }], FRESH]);
    const w = recorder(), dw = [];
    assert.equal(paintAfar(w, { zoom: 0.2, lod: 'world', still: true }, [seal(faction)], { drawn: dw }), 1);
    assert.deepEqual(screenInks(w, 0.2, c), [filled('rgba(20,14,6,.75)', circle(0, 0, 4.2)), filled(dot, circle(0, 0, 3))], `nation ${faction}: the point`);
    assert.deepEqual([dw, lookOf(w)], [[{ id: 'seal:900', part: 'far:seal', x: c.x, y: c.y }], FRESH]);
  }
  for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
    const plain = recorder(), more = recorder();
    paintAfar(plain, { zoom, lod, still: true }, [seal(2)], { standAt: () => TILT });
    paintAfar(more, { zoom, lod, still: true }, [seal(2, { hexes: ROAD, dest: AT(44), to: AT(44), share: 0.5, dir: -1, troops: 90000, arriveBell: BELL + 9 })], { standAt: () => TILT });
    assert.ok(plain.calls.length > 0);
    assert.deepEqual(more.calls, plain.calls, lod);
  }
});

test('another nation\'s host that has arrived, from afar: a ring round its tile\'s middle — ink, then its nation\'s colour, grey of no nation —, and in it at the middle distance its opened seal in its nation\'s wax; on the world chart the ring alone, smaller and thinner', () => {
  const c = placePoint(AT(31)), plain = { cap: 'butt', join: 'miter' };
  const landed = faction => ({ id: 'landed:78', kind: 'landed', own: false, faction, place: AT(31), troops: 400, arriveBell: BELL - 1, earliest: BELL + 1, share: 0.5 });
  for (const [faction, colour] of [[2, FACTION_FILL[2]], [null, '#8a8a80']]) {
    const zoom = 0.42, g = recorder({ art: true }), seal = recorder({ art: true }), drawn = [];
    assert.equal(paintAfar(g, { zoom, lod: 'province', still: true }, [landed(faction)], { drawn }), 1);
    paintSeal(seal, c.x, c.y, 6 / zoom, { faction, split: 0.36, crest: false });
    assert.ok(seal.calls.length > 5);
    const ring = g.calls.length - seal.calls.length;
    assert.deepEqual(screenInks({ calls: g.calls.slice(0, ring) }, zoom, c), [stroked('rgba(20,14,6,.72)', 3.6, circle(0, 0, 9.6), plain), stroked(colour, 1.9, circle(0, 0, 9.6), plain)], `nation ${faction}: the ring`);
    // (to a millionth of a px: its size is worked out as six screen px, which a world px is not a whole number of)
    assert.deepEqual(inks({ calls: g.calls.slice(ring) }), inks(seal), `nation ${faction}: the seal`);
    assert.deepEqual([drawn, lookOf(g)], [[{ id: 'landed:78', part: 'far:landed', x: c.x, y: c.y, wax: faction }], FRESH]);
    const w = recorder({ art: true });
    assert.equal(paintAfar(w, { zoom: 0.2, lod: 'world', still: true }, [landed(faction)], {}), 1);
    assert.deepEqual(screenInks(w, 0.2, c), [stroked('rgba(20,14,6,.72)', 2.8, circle(0, 0, 4.8), plain), stroked(colour, 1.5, circle(0, 0, 4.8), plain)], `nation ${faction}: on the world chart`);
    assert.deepEqual(lookOf(w), FRESH);
  }
});

test('a caravan from afar: its road in ink where it has been and in its owner\'s colour over a wider ink where it still goes — dashed at the middle distance —, a bar across the road where it stood as each turn began, the road\'s end ringed, and the cart itself, stood where it is and facing the way it goes, with its load and its nation\'s pennon — none of a nation on a cart of no nation —, never smaller than on its tile; on the world chart the road, thinner, and a bead', () => {
  // (a road that turns: a bar stands across the step it lies on)
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 1, r: 1 }, { q: 2, r: 1 }];
  const marks = [{ k: 0, f: 0.5 }, { k: 1, f: 0.25 }, { k: 2, f: 0.5 }, { k: 3, f: 0 }];
  // (what it carries is drawn on it: the feed's cargo, eight slots — its largest here is stone: map/structures.mjs loadOf)
  const cart = (more = {}) => ({ id: 'cart:7', kind: 'cart', own: false, faction: 2, cargo: [0, 0, 300, 0, 0, 0, 0, 0], hexes: road, k: 1, f: 0.5, marks, arriveBell: BELL + 2, to: null, ...more });
  assert.equal(loadOf(cart().cargo), 'stone');
  const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  for (const [what, a, colour, art] of [
    ['another nation\'s', cart(), FACTION_COLORS[2], { faction: 2, own: false }],
    ['the viewer\'s own', cart({ own: true, faction: 0 }), YOURS.gold, { faction: 0, own: true }],
    // (a cart whose record names no nation of the six flies no nation's pennon — it is handed to the map's cart
    // painter as null, which that painter draws in the colour of none, as near: living/paint.mjs — and its road is
    // grey. Until 2026-12-07 its pennon was nation 0's here, and this test held that. A nation said in letters has
    // that nation's colour on its road and no nation's pennon — as near too: unit 3c's paper, 7-2 6)
    ...[null, undefined, 6, -1, 2.5].map(f => [`of no nation (${f})`, cart({ faction: f }), '#9a9a9a', { faction: null, own: false }]),
    ['of a nation said in letters', cart({ faction: '3' }), FACTION_COLORS[3], { faction: null, own: false }],
    ['on its way back', cart({ hexes: [...road].reverse() }), FACTION_COLORS[2], { faction: 2, own: false }]]) {
    const p = a.hexes.map(h => project(h.q, h.r)), at = mix(p[1], p[2], 0.5), dir = p[2].x > p[1].x ? 1 : -1;
    for (const [lod, zoom] of [['province', 0.42], ['province', 1], ['world', 0.2]]) {
      const mid = lod === 'province', px = 1 / zoom, say = `${what}, ${lod} at ${zoom}`;
      const sp = q => [r3(q.x * zoom), r3(q.y * zoom)];
      // a bar `d` screen px to each side of the road, square to the step it lies on
      const across = (m, d) => {
        const i = Math.min(m.k, 2), sx = p[i + 1].x - p[i].x, sy = p[i + 1].y - p[i].y, len = Math.hypot(sx, sy), q = m.k < 3 ? mix(p[m.k], p[m.k + 1], m.f) : p[3];
        return [['moveTo', ...sp({ x: q.x + (sy / len) * d * px, y: q.y - (sx / len) * d * px })], ['lineTo', ...sp({ x: q.x - (sy / len) * d * px, y: q.y + (sx / len) * d * px })]];
      };
      const g = recorder({ art: true }), drawn = [];
      assert.equal(paintAfar(g, { zoom, lod, still: true }, [a], { drawn, standAt: () => TILT }), 1, say);
      const behind = [['moveTo', ...sp(p[0])], ['lineTo', ...sp(p[1])], ['lineTo', ...sp(at)]], ahead = [['moveTo', ...sp(at)], ['lineTo', ...sp(p[2])], ['lineTo', ...sp(p[3])]];
      const lines = [stroked('rgba(20,14,6,.5)', mid ? 2.2 : 1.6, behind), stroked('rgba(20,14,6,.38)', mid ? 4 : 3, ahead), stroked(colour, mid ? 2 : 1.5, ahead, { dash: mid ? [6, 5] : [] })];
      if (mid) {
        const want = recorder({ art: true });
        standing(want, TILT, at.x, at.y, () => paintCartArt(want, at.x, at.y, Math.max(RADIUS * 0.95 * 1.25, 30 * px), { ...art, load: loadOf(a.cargo), dir }));
        assert.ok(want.calls.length > 20, 'the cart\'s art is drawn');
        const n = g.calls.length - want.calls.length;
        assert.deepEqual(screenInks({ calls: g.calls.slice(0, n) }, zoom), [...lines,
          ...marks.flatMap(m => [stroked('rgba(14,22,20,.85)', 3.2, across(m, 5)), stroked('#f4efe0', 1.4, across(m, 4))]),
          stroked(colour, 1.8, circle(...sp(p[3]), 6))], say);
        assert.deepEqual(g.calls.slice(n), want.calls, `${say}: the cart`);
      } else assert.deepEqual(screenInks(g, zoom), [...lines, filled('rgba(20,14,6,.7)', circle(...sp(at), 4.6)), filled(colour, circle(...sp(at), 3.4))], say);
      assert.deepEqual(drawn.map(d => [d.id, d.part, fix(d.x), fix(d.y), d.k, d.f]), [['cart:7', 'far:cart', fix(at.x), fix(at.y), 1, 0.5]], say);
      assert.deepEqual(lookOf(g), FRESH, `${say}: the canvas is given back`);
    }
  }
  // (what the comparisons hold: the pennon of no nation is none of the six nations', and the load is drawn)
  const artOf = o => { const w = recorder({ art: true }); paintCartArt(w, 0, 0, 60, { own: false, dir: 1, load: 'stone', ...o }); return JSON.stringify(w.calls); };
  for (let f = 0; f < 6; f++) assert.notEqual(artOf({ faction: null }), artOf({ faction: f }), `the pennon of no nation is not nation ${f}'s`);
  assert.notEqual(artOf({ faction: 2 }), artOf({ faction: 2, load: null }), 'the load is drawn');
  // a road of one tile is no road: no cart is drawn on it; one of two tiles is
  for (const [hexes, n] of [[road.slice(0, 1), 0], [road.slice(0, 2), 1]]) assert.equal(paintAfar(recorder(), { zoom: 0.42, lod: 'province', still: true }, [cart({ hexes, k: 0, marks: [] })], {}), n, `${hexes.length} tiles`);
});

test('the S1 world stays when stepping back to the middle distance: the map\'s own marks of it, by the map\'s own painter, with the viewer\'s nation, the zoom and the tilt of the far picture — and on the world chart none of it', () => {
  const S1 = { vaults: [{ kind: 'vault', p: 2, q: 0, tile: 12, faction: 1, own: false, ownerTag: 'v' }],
    structures: [{ kind: 'tower', p: 2, q: 0, tile: 20, faction: 3, own: false, ownerTag: 't', cover: [19, 20, 21], sent: null, notify: null }], caravans: [] };
  for (const [faction, zoom] of [[3, 0.42], [0, 0.42], [3, 0.6]]) {
    const g = recorder({ art: true }), want = recorder({ art: true }), drawn = [];
    assert.equal(paintAfar(g, { zoom, lod: 'province', still: true }, [], { marks: S1, faction, standAt: () => TILT, drawn }), 0, 'the map\'s own marks are none of the cast\'s');
    paintS1Marks(want, S1, { zoom, faction, stand: (x, y, fn) => standing(want, TILT, x, y, fn) });
    assert.deepEqual(g.calls, want.calls, `nation ${faction}, zoom ${zoom}`);
    assert.deepEqual(drawn, []);
  }
  // (what the comparison holds: the art of both is drawn, each stood up under the tilt; the tower's cover — a dashed
  // hexagon a tile — of the viewer's nation alone, at the zoom's widths)
  const seen = (faction, zoom) => { const g = recorder({ art: true }); paintAfar(g, { zoom, lod: 'province', still: true }, [], { marks: S1, faction, standAt: () => TILT }); return g; };
  const g3 = seen(3, 0.42);
  assert.equal(g3.calls.filter(c => c.op === 'transform').length, 2, 'the vault and the tower, each stood up');
  assert.ok(g3.calls.filter(c => c.op === 'fill').length > 10, 'their art is drawn');
  const cover = g => g.calls.filter(c => c.op === 'stroke' && c.alpha === 0.55).map(c => [c.stroke, r3(c.width * 0.42), c.dash.map(d => r3(d * 0.42))]);
  assert.deepEqual(cover(g3), Array(3).fill([FACTION_COLORS[3], 1.4, [5, 4]]));
  assert.deepEqual(cover(seen(0, 0.42)), []);
  // the world chart: none of it; and marks that cannot be drawn leave the cast's marks drawn
  const w = recorder({ art: true });
  paintAfar(w, { zoom: 0.2, lod: 'world', still: true }, [], { marks: S1, faction: 3, standAt: () => TILT });
  assert.deepEqual(w.calls, []);
  const db = [];
  assert.doesNotThrow(() => paintAfar(recorder(), { zoom: 0.42, lod: 'province', still: true }, [{ id: 'seal:900', kind: 'seal', own: false, faction: 2, place: AT(20), troops: 900, arriveBell: BELL + 2, due: false }], { marks: { vaults: 5 }, drawn: db }));
  assert.deepEqual(db.map(d => d.part), ['far:seal']);
});

test('a pennon of the world chart, drawn: a dark spot at its foot — wider under the viewer\'s own, with a gold disc in it —, its pole of ink with a pale core — gold for the viewer\'s own —, its cloth in its nation\'s colour on a dark outline — wider for the viewer\'s own, and rimmed in gold —; and what it says it drew', () => {
  const zoom = 0.2, c = placePoint(AT(9)), ink = 'rgba(20,14,6,.9)';
  const pole = [['moveTo', 0, 0], ['lineTo', 0, -12]], cloth = [['moveTo', 0, -12], ['lineTo', 9.5, -10.3], ['lineTo', 6.4, -8.5], ['lineTo', 9.5, -6.7], ['lineTo', 0, -5], ['closePath']];
  const foot = (rx, ry) => [['ellipse', 0, 0, rx, ry, 0, 0, TAU4]];
  for (const [who, host, picture] of [
    ['the viewer\'s own', mine('21', 9), [filled('rgba(20,14,6,.5)', foot(4.2, 2.6)), filled(GOLD, foot(3, 1.7)), stroked(ink, 2.4, pole), stroked(GOLD, 1, pole), stroked(ink, 3.2, cloth), stroked(GOLD, 1.5, cloth), filled(FACTION_COLORS[0], cloth)]],
    ['another\'s', stands('32', 9), [filled('rgba(20,14,6,.5)', foot(2.8, 1.4)), stroked(ink, 2.4, pole), stroked('#efe6d2', 1, pole), stroked(ink, 2, cloth), filled(FACTION_COLORS[2], cloth)]]]) {
    const cast = castOf({ ...base, standing: [host] }), [rf] = rules.flagsOf(cast, placePoint), g = recorder(), drawn = [];
    assert.equal(paintFarFlags(g, cast, { zoom, lod: 'world', drawn }), 1, who);
    assert.deepEqual(screenInks(g, zoom, c), picture, who);
    assert.deepEqual(lookOf(g), FRESH, `${who}: the canvas is given back`);
    assert.deepEqual(drawn, [{ id: rf.id, part: 'far:host', form: 'pennon', x: c.x, y: c.y, at: { p: 2, q: 0, tile: 9 }, faction: rf.faction, own: rf.own, n: 1, state: null, hosts: [`host:${host.id}`] }], who);
  }
});

test('a row of flags that hangs away from its tile is tied to it by a thin line — dark under pale — from the tile\'s middle to the row\'s near edge, with a dot on the tile, dark under pale; the lines are drawn before the flags, and the canvas is given back', () => {
  const zoom = 0.42, g = recorder();
  const skirmish = [mine('21', 7, { home: true, garrison: true }), mine('22', 1), stands('61', 1), stands('62', 8, { faction: 4 }), stands('63', 8)];
  paintFarFlags(g, castOf({ ...base, standing: skirmish }), { zoom, lod: 'province' });
  // (the row of tile 7 — the village — hangs one row lower, that of tile 8 two: test 'two tiles that lie side by side…')
  const lead = to => [['moveTo', 0, 0], ['lineTo', 0, to]], miter = { join: 'miter' };
  for (const [n, tile, to] of [[0, 7, 12 - 1.5 + 24], [1, 8, 4 - 1.5 + 2 * 24]]) {
    assert.deepEqual(screenInks({ calls: g.calls.slice(14 * n, 14 * (n + 1)) }, zoom, placePoint(AT(tile))), [
      stroked('rgba(14,22,20,.7)', 2.8, lead(to), miter), stroked('rgba(244,239,224,.95)', 1.2, lead(to), miter),
      filled('rgba(14,22,20,.8)', circle(0, 0, 3)), filled('rgba(244,239,224,.95)', circle(0, 0, 1.9))], `the line of tile ${tile}`);
  }
  assert.deepEqual([g.calls[28].op, g.calls[29].op], ['beginPath', 'roundRect'], 'and then the flags');
  assert.deepEqual(lookOf(g), FRESH);
});

test('a far flag says what it drew — its box, its figures, its nation, whose, how many, how strong, how rested —; its bar never runs past it, however rested its host; its back is a box of its own; and a picture asked with no zoom and no distance is one of the middle distance at zoom 1', () => {
  const zoom = 0.42, k = 1 / zoom, c9 = placePoint(AT(9));
  const cast = castOf({ ...base, standing: [mine('21', 9, { ready: true, stamina: 150 })] }), [rf] = rules.flagsOf(cast, placePoint), g = recorder(), drawn = [];
  assert.equal(paintFarFlags(g, cast, { zoom, lod: 'province', drawn }), 1);
  assert.deepEqual(drawn.map(d => ({ ...d, x: fix(d.x), y: fix(d.y), w: fix(d.w), h: fix(d.h) })), [{ id: rf.id, part: 'far:host', form: 'flag', x: fix(c9.x - 22 * k), y: fix(c9.y + 4 * k), w: fix(44 * k), h: fix(15 * k),
    at: { p: 2, q: 0, tile: 9 }, text: `⚔${rules.flagTroops(600)}`, faction: 0, own: true, n: 1, troops: 600, stamina: 150, ready: true, state: null, hosts: ['host:21'], rel: rf.rel }]);
  assert.deepEqual(lookOf(g), FRESH);
  // the bar: the whole flag's width under it, and over it how rested its host is — never more than the whole
  const bar = [fix(c9.x - 22 * k), fix(c9.y + 4 * k + 15 * k + 1.5 * k), fix(44 * k), fix(3 * k)];
  assert.deepEqual(g.calls.filter(c => c.op === 'fillRect').map(c => [...c.a.map(fix), c.fill]), [[...bar, 'rgba(255,255,255,.18)'], [...bar, rules.staminaColour(150)]]);
  // two flags: the back of each is a box of its own (no line of the flag before it in it)
  const two = recorder();
  paintFarFlags(two, castOf({ ...base, standing: [mine('21', 9, { ready: true }), stands('31', 30)] }), { zoom, lod: 'province' });
  assert.deepEqual(screenInks(two, zoom).filter(i => i.fill === '#1a1d22').map(i => i.path.map(s => s[0])), [['roundRect'], ['roundRect']]);
  // asked with nothing: the middle distance, at zoom 1
  const bare = recorder(), told = recorder();
  paintFarFlags(bare, cast); paintFarFlags(told, cast, { zoom: 1, lod: 'province' });
  assert.ok(told.calls.some(c => c.op === 'roundRect'), 'a flag');
  assert.deepEqual(bare.calls, told.calls);
});

test('the viewer\'s own march from afar, drawn: the ink of where it has been; a wider ink under the gold of where it still goes — the gold dashed at the middle distance —; a ring of ink and gold at its road\'s end; and the arrowhead — ink, gold, its nation\'s colour — pointing the way it goes. On the world chart thinner and smaller, the gold whole. A road that goes nowhere is not drawn', () => {
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }], start = project(0, 0), goal = project(3, 0);
  const march = faction => ({ host: '51', unit: 0, troops: 300, hexes: road, departBell: BELL - 1, arriveBell: BELL + 2, arrived: false, share: 0.4, faction });
  const ends = i => ({ ...i, path: [i.path[0], i.path.at(-1)] });
  for (const [faction, wax] of [[0, FACTION_FILL[0]], [null, '#8a8a80']]) {
    for (const [lod, zoom, w] of [['province', 0.42, { been: 2.6, under: 4.4, gold: 2.2, dash: [7, 5], ink: 3.6, ring: 1.9, end: 6.5, head: 9 }], ['world', 0.2, { been: 1.8, under: 3.2, gold: 1.6, dash: [], ink: 2.8, ring: 1.5, end: 4.5, head: 6.5 }]]) {
      const cast = castOf({ ...base, marches: [march(faction)] }), at = marchPoint(cast[0]), g = recorder(), say = `nation ${faction}, ${lod}`;
      assert.equal(paintAfar(g, { zoom, lod, still: true }, cast, {}), 1, say);
      const L = w.head, head = [['moveTo', r3(0.62 * L), 0], ['lineTo', r3(-0.5 * L), r3(0.48 * L)], ['lineTo', r3(-0.2 * L), 0], ['lineTo', r3(-0.5 * L), r3(-0.48 * L)], ['closePath']];
      const from = [r3((start.x - at.x) * zoom), 0], to = [r3((goal.x - at.x) * zoom), 0], got = screenInks(g, zoom, at);
      assert.deepEqual(got.slice(0, 3).map(ends), [
        stroked('rgba(20,14,6,.55)', w.been, [['moveTo', ...from], ['lineTo', 0, 0]]),
        stroked('rgba(20,14,6,.42)', w.under, [['moveTo', 0, 0], ['lineTo', ...to]]),
        stroked(YOURS.gold, w.gold, [['moveTo', 0, 0], ['lineTo', ...to]], { dash: w.dash })], `${say}: the road`);
      assert.deepEqual(got.slice(3), [stroked('rgba(20,14,6,.62)', w.ink, circle(...to, w.end)), stroked(YOURS.gold, w.ring, circle(...to, w.end)),
        stroked('rgba(20,14,6,.85)', 4.4, head), stroked(YOURS.gold, 2.4, head), filled(wax, head)], `${say}: its end and its arrowhead`);
      assert.deepEqual(lookOf(g), FRESH, say);
    }
  }
  // a road that runs down the picture, slanting: the arrowhead is the same shape turned whole the way it goes — its
  // tip ahead, its barbs to the sides, its notch behind (the road above runs straight across: half of each corner's
  // reckoning was nought there)
  const slant = [{ q: 0, r: 0 }, { q: 0, r: 1 }, { q: 0, r: 2 }, { q: 0, r: 3 }];
  for (const [lod, zoom, L] of [['province', 0.42, 9], ['world', 0.2, 6.5]]) {
    const cast = castOf({ ...base, marches: [{ ...march(0), hexes: slant }] }), at = marchPoint(cast[0]), g = recorder();
    const way = Math.atan2(at.dy, at.dx), turn = (x, y) => [r3(x * Math.cos(way) - y * Math.sin(way)), r3(x * Math.sin(way) + y * Math.cos(way))];
    assert.ok(Math.abs(Math.sin(way)) > 0.3 && Math.abs(Math.cos(way)) > 0.3, 'the road slants');
    const head = [['moveTo', ...turn(0.62 * L, 0)], ['lineTo', ...turn(-0.5 * L, 0.48 * L)], ['lineTo', ...turn(-0.2 * L, 0)], ['lineTo', ...turn(-0.5 * L, -0.48 * L)], ['closePath']];
    assert.equal(paintAfar(g, { zoom, lod, still: true }, cast, {}), 1, lod);
    assert.deepEqual(screenInks(g, zoom, at).slice(-3), [stroked('rgba(20,14,6,.85)', 4.4, head), stroked(YOURS.gold, 2.4, head), filled(FACTION_FILL[0], head)], `slanting, ${lod}`);
  }
  // a road whose two tiles are one has no length: nothing of it is drawn
  const nowhere = castOf({ ...base, marches: [{ ...march(0), hexes: [road[0], road[0]] }] }), gn = recorder();
  assert.deepEqual(nowhere.map(a => a.kind), ['march']);
  assert.equal(paintAfar(gn, { zoom: 0.42, lod: 'province', still: true }, nowhere, {}), 0);
  assert.deepEqual(gn.calls.filter(c => c.op === 'stroke' || c.op === 'fill'), []);
});

test('what a painter before them left on the canvas — a path begun, a line\'s dashes — changes nothing of the far marks: each begins its own path and draws its lines whole, at the middle distance and on the world chart; nor of the flags, the lines that tie a row to its tile, or the pennons; and each gives the canvas back as it took it, with what the painter before had saved', () => {
  // (the ground's marks are drawn on the map's own ground canvas, after what the map draws there: a path is not kept
  // by `save` and `restore`, and a dash is given back by `restore` to what it was before)
  const left = g => { g.setLineDash([2, 3]); g.beginPath(); g.moveTo(-50, -50); g.lineTo(50, 50); g.rect(0, 0, 30, 30); return g; };
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 1, r: 1 }, { q: 2, r: 1 }];
  const cast = [...castOf({ ...base, builds: [{ p: 2, q: 0, site: 4, tile: 30, slot: 0, item: 3, own: true, faction: 0, share: 0.25, doneAt: NOW + 600 }],
    workshop: { p: 2, q: 0, site: 4, tile: 30, faction: 0, copies: 2, bps: 10000, state: 'full', lacking: [], perHour: 12 },
    marches: [{ host: '51', unit: 0, troops: 300, hexes: [{ q: 0, r: 0 }, { q: 0, r: 1 }, { q: 0, r: 2 }], departBell: BELL - 1, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 }] }),
  { id: 'cart:7', kind: 'cart', own: false, faction: 2, cargo: [0, 0, 300, 0, 0, 0, 0, 0], hexes: road, k: 1, f: 0.5, marks: [{ k: 0, f: 0.5 }, { k: 2, f: 0.5 }], arriveBell: BELL + 2, to: null },
  { id: 'trace:2,0,20', kind: 'trace', own: true, faction: null, place: AT(20), bell: BELL - 2, age: 0 },
  { id: 'trace:2,0,12', kind: 'trace', own: false, faction: null, place: AT(12), bell: BELL - 2, age: 1 },
  { id: 'seal:900', kind: 'seal', own: false, faction: 2, place: AT(40), troops: 900, arriveBell: BELL + 2, due: false },
  { id: 'landed:78', kind: 'landed', own: false, faction: 3, place: AT(44), troops: 900, arriveBell: BELL } ];
  assert.deepEqual([...new Set(cast.map(a => a.kind))].sort(), ['build', 'cart', 'landed', 'march', 'seal', 'trace', 'workshop']);
  // (each mark alone: what a mark before it in the same picture leaves is the same with and without the painter before)
  for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
    let drawn = 0;
    for (const a of cast) {
      const fresh = recorder({ art: true }), after = left(recorder({ art: true }));
      const n = paintAfar(fresh, { zoom, lod, still: true }, [a], { standAt: () => TILT });
      assert.equal(paintAfar(after, { zoom, lod, still: true }, [a], { standAt: () => TILT }), n, `${a.id}, ${lod}`);
      assert.deepEqual(inks(after), inks(fresh), `${a.id}, ${lod}`);
      // (and the canvas is given back as it was taken: a mark that gave back one save too many would take with it what
      // the painter before had saved — here a dash of its own, over the one it left —, one that gave back too few would
      // leave its own look on the canvas)
      const kept = left(recorder({ art: true })); kept.save(); kept.setLineDash([4, 1]); const was = lookOf(kept);
      paintAfar(kept, { zoom, lod, still: true }, [a], { standAt: () => TILT });
      assert.deepEqual(lookOf(kept), was, `${a.id}, ${lod}: the canvas given back as it was taken`);
      drawn += n;
    }
    assert.equal(drawn, lod === 'province' ? 8 : 6, `${lod}: every mark of the middle distance, and on the world chart all but the building and the forge`);
  }
  const hosts = [mine('21', 7, { home: true, garrison: true }), mine('22', 1), stands('61', 1), stands('62', 8, { faction: 4 }), stands('63', 8), stands('35', 50, { forming: true })];
  for (const [lod, zoom] of [['province', 0.42], ['world', 0.2]]) {
    const flags = castOf({ ...base, standing: hosts }), fresh = recorder(), after = left(recorder());
    const n = paintFarFlags(fresh, flags, { zoom, lod });
    assert.equal(paintFarFlags(after, flags, { zoom, lod }), n);
    assert.ok(n >= 4, `${lod}: ${n} flags`);
    if (lod === 'province') assert.ok(fresh.calls.filter(c => c.op === 'stroke' && c.stroke === 'rgba(14,22,20,.7)').length >= 2, 'rows tied to their tiles');
    assert.deepEqual(inks(after), inks(fresh), `${lod}: the flags`);
    const kept = left(recorder()); kept.save(); kept.setLineDash([4, 1]); const was = lookOf(kept);
    paintFarFlags(kept, flags, { zoom, lod });
    assert.deepEqual(lookOf(kept), was, `${lod}: the canvas given back as it was taken`);
  }
});

/** The stand-in `g` as a canvas that fails — throws `err` — at its first call of `op`, and at no call after it. */
function failsAt(g, op, err) {
  let failed = false;
  return new Proxy(g, { get: (t, k) => (k === op && !failed ? () => { failed = true; throw err; } : t[k]), set: (t, k, v) => { t[k] = v; return true; } });
}

test('a mark of the ground that cannot be drawn — an actor made by hand that cannot be read, a canvas that fails while the mark is drawn — is left out and told of, once; the marks after it are drawn as they are alone, and the canvas is given back as it was taken, with what the painter before had saved; with no one to tell, or a note that fails, nothing is thrown', () => {
  const road = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 1, r: 1 }, { q: 2, r: 1 }];
  const cart = { id: 'cart:7', kind: 'cart', own: false, faction: 2, cargo: [0, 0, 300, 0, 0, 0, 0, 0], hexes: road, k: 1, f: 0.5, marks: [{ k: 0, f: 0.5 }, { k: 2, f: 0.5 }], arriveBell: BELL + 2, to: null };
  const [build] = castOf({ ...base, builds: [{ p: 2, q: 0, site: 4, tile: 30, slot: 0, item: 3, own: true, faction: 0, share: 0.25, doneAt: NOW + 600 }] });
  const [forge] = castOf({ ...base, workshop: { p: 2, q: 0, site: 4, tile: 30, faction: 0, copies: 2, bps: 10000, state: 'full', lacking: [], perHour: 12 } });
  const seal = { id: 'seal:900', kind: 'seal', own: false, faction: 2, place: AT(40), troops: 900, arriveBell: BELL + 2, due: false };
  const landed = { id: 'landed:78', kind: 'landed', own: false, faction: 3, place: AT(44), troops: 900, arriveBell: BELL };
  // (the marks after one, each in a pass of the painter's after its own or later in its own: a caravan, a battle's
  // trace, a departure, an opened seal)
  const later = { cart: { ...cart, id: 'cart:8', hexes: [{ q: 3, r: 0 }, { q: 4, r: 0 }], k: 0, f: 0.5, marks: [] }, trace: { id: 'trace:2,0,20', kind: 'trace', own: true, faction: null, place: AT(20), bell: BELL - 2, age: 0 },
    seal: { ...seal, id: 'seal:901', place: AT(12) }, landed: { ...landed, id: 'landed:79', place: AT(50) } };
  const after = { cart: [later.cart, later.trace, later.seal, later.landed], build: [later.trace, later.seal, later.landed], seal: [later.seal, later.landed], landed: [later.landed] };
  // (a building whose share cannot be read: its badge is drawn, then the ring round it fails, within what the ring
  // saved)
  const unread = Object.defineProperty({ ...build }, 'share', { get() { throw new TypeError('no share'); } });
  const boom = new Error('the canvas fails');
  /** A canvas a painter before has left a dash on and saved, and has dashed anew since. */
  const taken = () => { const g = recorder({ art: true }); g.setLineDash([2, 3]); g.save(); g.setLineDash([4, 1]); return g; };
  for (const [say, lod, zoom, mark, op, err, then] of [
    // (a turn on the road at a step before its first: the bar across the road fails, within what the road saved)
    ['a cart whose turn on the road is no step of it', 'province', 0.42, { ...cart, marks: [{ k: -1, f: 0 }] }, null, TypeError, after.cart],
    ['a cart, its road', 'province', 0.42, cart, 'stroke', boom, after.cart],
    ['a cart, its road', 'world', 0.2, cart, 'stroke', boom, after.cart],
    ['a cart, its bead', 'world', 0.2, cart, 'fill', boom, after.cart],
    ['a building whose share cannot be read', 'province', 0.42, unread, null, TypeError, after.build],
    ['the forge', 'province', 0.42, forge, 'fill', boom, after.build],
    ['a departure', 'world', 0.2, seal, 'fill', boom, after.seal],
    ['an opened seal', 'province', 0.42, landed, 'stroke', boom, after.landed],
    ['an opened seal', 'world', 0.2, landed, 'stroke', boom, after.landed]]) {
    const was = lookOf(taken()), kept = taken(), g = op ? failsAt(kept, op, err) : kept, drawn = [], told = [];
    let n = null;
    assert.doesNotThrow(() => { n = paintAfar(g, { zoom, lod, still: true }, [mark, ...then], { drawn, warn: e => told.push(e), standAt: () => TILT }); }, `${say}, ${lod}`);
    assert.deepEqual([n, drawn.map(d => d.id)], [then.length, then.map(a => a.id)], `${say}, ${lod}: the marks after it`);
    assert.ok(told.length === 1 && (op ? told[0] === err : told[0] instanceof err), `${say}, ${lod}: told once, of what failed`);
    assert.deepEqual(lookOf(g), was, `${say}, ${lod}: the canvas given back as it was taken`);
    const alone = taken();
    paintAfar(alone, { zoom, lod, still: true }, then, { standAt: () => TILT });
    assert.ok(alone.calls.length >= 6, `${say}, ${lod}: ${alone.calls.length} calls`);
    assert.deepEqual(kept.calls.slice(-alone.calls.length), alone.calls, `${say}, ${lod}: the marks after it, as they are alone`);
    // with no one to tell, or a note that fails, nothing is thrown
    for (const warn of [null, () => { throw new Error('the note itself fails'); }]) {
      const quiet = op ? failsAt(taken(), op, err) : taken();
      assert.equal(paintAfar(quiet, { zoom, lod, still: true }, [mark, ...then], { warn, standAt: () => TILT }), then.length, `${say}, ${lod}: ${warn ? 'a note that fails' : 'no one to tell'}`);
    }
  }
  // a mark whose drawing fails in the map's own painter — a departure's badge at the middle distance (people/
  // activity.mjs) —: left out and told of, and the marks after it are drawn (what that painter saved is its own to
  // give back)
  const told = [], drawn = [];
  assert.equal(paintAfar(failsAt(recorder({ art: true }), 'fill', boom), { zoom: 0.42, lod: 'province', still: true }, [seal, ...after.seal], { drawn, warn: e => told.push(e), standAt: () => TILT }), 2);
  assert.deepEqual([drawn.map(d => d.id), told], [['seal:901', 'landed:79'], [boom]]);
  // the map's own S1 marks that its painter cannot draw: told of, once — the cast is drawn all the same, the canvas
  // given back
  const s1 = [], g1 = taken(), was1 = lookOf(taken());
  assert.equal(paintAfar(g1, { zoom: 0.42, lod: 'province', still: true }, after.landed, { marks: { vaults: [], structures: null, caravans: [] }, warn: e => s1.push(e), standAt: () => TILT }), 1);
  assert.ok(s1.length === 1 && s1[0] instanceof TypeError, 'the S1 marks: told once');
  assert.deepEqual(lookOf(g1), was1, 'the S1 marks: the canvas given back');
  // which hosts have flags cannot be worked out: told of, once, and none has — each opened seal is its host's mark
  const flagless = [], df = [];
  const host = { id: 'host:78', kind: 'host', own: false, garrison: false, faction: 3, troops: 900, get place() { throw new TypeError('no place'); } };
  assert.equal(paintAfar(recorder(), { zoom: 0.42, lod: 'province', still: true }, [host, landed], { flags: true, drawn: df, warn: e => flagless.push(e) }), 1);
  assert.ok(flagless.length === 1 && flagless[0] instanceof TypeError && df.length === 1 && df[0].id === 'landed:78', 'the flags: told once, the opened seal drawn');
});

test('a flag that cannot be drawn — a canvas that fails while it is drawn, at the middle distance or on the world chart —, or the tie of a row hung away, is left out and told of, once; the flags after it are drawn as they are alone, and the canvas is given back as it was taken; hosts whose flags cannot be worked out are told of, and no flag is laid; a flag whose box the pass will not take is drawn and counted, and that is told of; with no one to tell, or a note that fails, nothing is thrown', () => {
  const boom = new Error('the canvas fails');
  /** A canvas a painter before has left a dash on and saved, and has dashed anew since. */
  const taken = () => { const g = recorder(); g.setLineDash([2, 3]); g.save(); g.setLineDash([4, 1]); return g; };
  // (three hosts of three nations, on tiles far apart: a flag each, in their tiles' order — the first is the one that fails)
  const three = castOf({ ...base, standing: [stands('61', 1), stands('62', 20, { faction: 4 }), stands('63', 40, { faction: 3 })] }), then = three.filter(a => a.id !== 'host:61');
  for (const [say, lod, zoom, op] of [['its plate', 'province', 0.42, 'roundRect'], ['its fill', 'province', 0.42, 'fill'], ['its figures', 'province', 0.42, 'fillText'],
    ['a pennon\'s foot', 'world', 0.2, 'fill'], ['a pennon\'s pole', 'world', 0.2, 'stroke']]) {
    const was = lookOf(taken()), kept = taken(), g = failsAt(kept, op, boom), drawn = [], told = [];
    let n = null;
    assert.doesNotThrow(() => { n = paintFarFlags(g, three, { zoom, lod, drawn, warn: e => told.push(e) }); }, `${say}, ${lod}`);
    assert.deepEqual([n, drawn.map(d => d.hosts.join())], [2, ['host:62', 'host:63']], `${say}, ${lod}: the flags after it`);
    assert.deepEqual(told, [boom], `${say}, ${lod}: told once, of what failed`);
    assert.deepEqual(lookOf(g), was, `${say}, ${lod}: the canvas given back as it was taken`);
    const alone = taken();
    assert.equal(paintFarFlags(alone, then, { zoom, lod }), 2);
    assert.ok(alone.calls.length >= 10, `${say}, ${lod}: ${alone.calls.length} calls`);
    assert.deepEqual(kept.calls.slice(-alone.calls.length), alone.calls, `${say}, ${lod}: the flags after it, as they are alone`);
    for (const warn of [null, () => { throw new Error('the note itself fails'); }]) {
      assert.equal(paintFarFlags(failsAt(taken(), op, boom), three, { zoom, lod, warn }), 2, `${say}, ${lod}: ${warn ? 'a note that fails' : 'no one to tell'}`);
    }
  }
  // the tie of a row hung away (a skirmish at the gates: five flags — the viewer's two, and three of others', two of
  // them of two nations on one tile —, and two rows hang away, each tied to its tile — the first tie fails): every
  // flag is drawn, the other tie too, and the canvas is given back
  const skirmish = castOf({ ...base, standing: [mine('21', 7, { home: true, garrison: true }), mine('22', 1), stands('61', 1), stands('62', 8, { faction: 4 }), stands('63', 8)] });
  const whole = recorder();
  assert.equal(paintFarFlags(whole, skirmish, { zoom: 0.42, lod: 'province' }), 5);
  const ties = c => c.op === 'moveTo';
  assert.equal(whole.calls.filter(ties).length, 4, '(two ties, each a dark line under a pale one)');
  const tk = taken(), was = lookOf(taken()), told = [], drawn = [];
  assert.equal(paintFarFlags(failsAt(tk, 'moveTo', boom), skirmish, { zoom: 0.42, lod: 'province', drawn, warn: e => told.push(e) }), 5);
  assert.deepEqual([drawn.length, told, lookOf(tk)], [5, [boom], was], 'a tie that fails');
  assert.equal(tk.calls.filter(ties).length, 2, 'the other tie is drawn');
  // (the flags are drawn after the ties, each beginning with its plate: from there on the two pictures are one)
  const flagsFrom = whole.calls.findIndex(c => c.op === 'roundRect') - 1;
  assert.ok(flagsFrom > 0 && whole.calls[flagsFrom].op === 'beginPath');
  assert.deepEqual(tk.calls.slice(-(whole.calls.length - flagsFrom)), whole.calls.slice(flagsFrom), 'the flags, as they are');
  // which hosts have flags cannot be worked out — a host whose place cannot be read —: told of, once, and no flag is
  // laid, as `paintAfar` then leaves each opened seal its host's mark (until 2026-12-07 the painter threw: the
  // second round of the independent review of unit 3d)
  const host = { id: 'host:78', kind: 'host', own: false, garrison: false, faction: 3, troops: 900, get place() { throw new TypeError('no place'); } };
  for (const lod of ['province', 'world']) {
    const unread = taken(), said = [], none = [];
    let n = null;
    assert.doesNotThrow(() => { n = paintFarFlags(unread, [host, ...three], { zoom: 0.42, lod, drawn: none, warn: e => said.push(e) }); }, lod);
    assert.deepEqual([n, none, unread.calls, lookOf(unread)], [0, [], [], lookOf(taken())], lod);
    assert.ok(said.length === 1 && said[0] instanceof TypeError, `${lod}: told once`);
    assert.doesNotThrow(() => paintFarFlags(taken(), [host], { zoom: 0.42, lod, warn: () => { throw new Error('the note itself fails'); } }), `${lod}: a note that fails`);
  }
  // a pass that will not take a flag's box: the flag is drawn and counted, and that is told of, once a flag
  const refused = [], dr = [];
  assert.equal(paintFarFlags(recorder(), three, { zoom: 0.42, lod: 'province', drawn: dr, pass: { block: () => { throw new RangeError('no room for boxes'); } }, warn: e => refused.push(e) }), 3);
  assert.ok(dr.length === 3 && refused.length === 3 && refused.every(e => e instanceof RangeError), 'a box the pass will not take');
});

test('the far words when something fails: a march whose line cannot be laid — its road cannot be read, the canvas fails while its line is drawn — is told of, once, and the lines after it are laid (one whose road has no length has no line, and that is no failure); a pass that fails is told of each time it is asked — the march\'s own line then stands where it is asked, as where no place near is free, and another\'s line is left out —, and the canvas is given back', () => {
  const zoom = 0.42, boom = new Error('the canvas fails');
  const march = castOf({ ...base, marches: [{ host: '51', unit: 0, troops: 300, hexes: ROAD, departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 }] })[0];
  const dep = { id: 'seal:5', kind: 'seal', own: false, faction: 2, place: AT(20), troops: 900000, arriveBell: BELL + 2, due: false };
  // a march whose road has a hole: told of, the departure's line laid (until 2026-12-07 the words ended there: the
  // second round of the independent review of unit 3d)
  const holed = { ...march, id: 'march:x', hexes: [{ q: 0, r: 0 }, null, { q: 2, r: 0 }] }, told = [], drawn = [];
  let n = null;
  assert.doesNotThrow(() => { n = paintFarWords(recorder(), [holed, dep], { zoom, lod: 'province', drawn, warn: e => told.push(e) }); });
  assert.deepEqual([n, drawn.map(d => d.id)], [1, ['seal:5']]);
  assert.ok(told.length === 1 && told[0] instanceof TypeError, 'told once');
  // a march whose road has no length — of its tiles, one alone can be placed — has no line, as it has no road on the
  // ground (paintAfar): that is no failure, and nothing is told (until 2026-12-07 no test held this: the rewriting
  // tool, after the second round of the independent review of unit 3d, found the guard could go and none would fail)
  const pointless = { ...march, id: 'march:y', hexes: [{ q: 0, r: 0 }, { q: NaN, r: 0 }] }, toldP = [], drawnP = [];
  assert.deepEqual([paintFarWords(recorder(), [pointless, dep], { zoom, lod: 'province', drawn: drawnP, warn: e => toldP.push(e) }), drawnP.map(d => d.id), toldP], [1, ['seal:5'], []]);
  // the canvas fails while the march's own line is drawn: told of, and the departure's line is laid after it, with its
  // words where they are alone. (The line is drawn by the map's tag painter — map/hostmarks.mjs paintBellTag —, and
  // what it had saved and set when the canvas failed is its own to give back: the canvas is left a save deeper)
  const kept = recorder(), saidC = [], dc = [];
  assert.equal(paintFarWords(failsAt(kept, 'fillText', boom), [march, dep], { zoom, lod: 'province', drawn: dc, warn: e => saidC.push(e) }), 1);
  assert.deepEqual([dc.map(d => d.id), saidC], [['seal:5'], [boom]]);
  const alone = recorder();
  assert.equal(paintFarWords(alone, [dep], { zoom, lod: 'province' }), 1);
  assert.deepEqual(texts(kept), texts(alone), 'the departure\'s words, where they are alone');
  assert.equal(kept.depth(), 1, 'the map\'s tag painter\'s own save, not given back');
  // a pass that fails each time it is asked: the march's own line stands where it is asked — as with no pass —, the
  // departure's is left out; told of twice; and the canvas is given back (the map's tag painter asks the pass after it
  // has saved the canvas: through the guard it is not left so)
  const g = recorder(), said = [], dp = [];
  const failing = { place: () => { throw new Error('the pass fails'); }, block() {} };
  assert.doesNotThrow(() => { n = paintFarWords(g, [march, dep], { zoom, lod: 'province', pass: failing, drawn: dp, warn: e => said.push(e) }); });
  assert.deepEqual([n, dp.map(d => d.id), said.map(e => e.message), lookOf(g)], [1, ['march:51'], ['the pass fails', 'the pass fails'], FRESH]);
  const free = recorder();
  paintFarWords(free, [march], { zoom, lod: 'province' });
  assert.deepEqual(g.calls, free.calls, 'the march\'s own line, where it is asked');
  // a pass that has no word for a place — only boxes —: the lines are laid as with no pass
  const boxesOnly = recorder(), plain = recorder();
  assert.equal(paintFarWords(boxesOnly, [march, dep], { zoom, lod: 'province', pass: { block() {} } }), 2);
  paintFarWords(plain, [march, dep], { zoom, lod: 'province' });
  assert.deepEqual(boxesOnly.calls, plain.calls);
  // with no one to tell, or a note that fails, nothing is thrown
  for (const warn of [null, () => { throw new Error('the note itself fails'); }]) {
    assert.doesNotThrow(() => paintFarWords(recorder(), [holed, march, dep], { zoom, lod: 'province', pass: failing, warn }), warn ? 'a note that fails' : 'no one to tell');
  }
});

test('the boxes of the ground\'s marks, at their edges: a mark whose place is half said has none; a trace\'s is of the size it was drawn at; a cart\'s is never smaller than the cart on its tile; a march whose road\'s end is no point has its arrowhead\'s alone — each box with its mark\'s name —; and the tile of a mark\'s actor is said only of a place of three whole numbers', () => {
  const zoom = 0.42, k = 1 / zoom;
  assert.deepEqual(farMarkBoxes([{ id: 'a', part: 'far:seal', x: 5, y: NaN }, { id: 'b', part: 'far:seal', x: NaN, y: 5 }, { id: 'c', part: 'far:landed', x: 5 }], zoom), []);
  // a trace: about its point, as far as its burst was drawn — or, where that is not said, the middle distance's 8 px — and half the widest halo
  // (each mark is first held to have its one box, so that a mark left out fails here as a test, not by reading a box
  // that is not there — a rewriting tool cannot tell that from a broken test. Until 2026-12-07 three rewrites of the
  // far views' tool, permutation-gateway/screens/livingmap/afar-mutants.mjs on the branch that joins the units, failed
  // so: its full run after the second round of the independent review of unit 3d)
  const traceBox = more => { const boxes = farMarkBoxes([{ id: 't', part: 'far:trace', x: 100, y: 50, ...more }], zoom); assert.equal(boxes.length, 1, 'a trace has its box'); const [b] = boxes; return [b.id, fix(b.x), fix(b.y), fix(b.w)]; };
  assert.deepEqual(traceBox({ r: 30 }), ['t', fix(100 - 30 - 2.2 * k), fix(50 - 30 - 2.2 * k), fix(60 + 4.4 * k)]);
  for (const more of [{}, { r: NaN }, { r: '30' }]) assert.deepEqual(traceBox(more), ['t', fix(100 - 10.2 * k), fix(50 - 10.2 * k), fix(20.4 * k)], JSON.stringify(more));
  // a cart: near, the cart on its tile is the larger, and its box is of that size
  assert.ok(RADIUS * 0.95 * 1.25 > 30, '(at zoom 1 the cart on its tile is the larger)');
  for (const z of [0.42, 1]) {
    const u = Math.max(RADIUS * 0.95 * 1.25, 30 / z), boxes = farMarkBoxes([{ id: 'cart:a', part: 'far:cart', x: 100, y: 50 }], z);
    assert.equal(boxes.length, 1, `zoom ${z}: a cart has its box`);
    const [b] = boxes;
    assert.deepEqual([b.id, b.part, fix(b.ax), fix(b.ay), fix(b.x), fix(b.y), fix(b.w), fix(b.h)], ['cart:a', 'far:cart', 100, 50, fix(100 - 0.62 * u), fix(50 - 0.47 * u), fix(1.24 * u), fix(0.84 * u)], `zoom ${z}`);
  }
  for (const end of [{ x: 5, y: NaN }, { x: NaN, y: 5 }, null, undefined]) assert.deepEqual(farMarkBoxes([{ id: 'march:51', part: 'far:march', x: 100, y: 50, end }], zoom).map(b => [b.id, b.part]), [['march:51', 'far:march']], JSON.stringify(end));
  // (flagBlocks) a place that is not three whole numbers — or none — names no tile
  const ids = ['seal:1', 'seal:2', 'seal:3', 'seal:4', 'seal:5', 'seal:6', 'seal:7'];
  const actors = [{ id: 'seal:1', place: { p: 2, q: 0, tile: 20 } }, { id: 'seal:2', place: { p: 'x', q: 0, tile: 20 } }, { id: 'seal:3', place: { p: 2, q: 'y', tile: 20 } }, { id: 'seal:4', place: { p: 2, q: 0, tile: null } },
    { id: 'seal:5', place: null }, { id: 'seal:6' }, null, { id: 'seal:7', place: { p: 2, q: 0, tile: 2.5 } }];
  assert.deepEqual(flagBlocks(ids.map(id => ({ id, part: 'far:seal', x: 10, y: 10 })), actors, zoom).map(b => [b.id, b.tile]), ids.map((id, i) => [id, i === 0 ? '2,0,20' : null]));
});

test('the box of the map\'s warning at its edges: far out, the ring is its 18 screen px and the box is of that; a zoom not said is 1; the canvas the words are measured on is given back — also when its measure throws, and then the box is the ring\'s alone', () => {
  const c = placePoint(AT(30)), label = w => `来襲の恐れ · ターン ${w.bell}`, threat = [{ p: 2, q: 0, tile: 30, bell: 44 }];
  assert.ok(18 * 4 > RADIUS * 1.3);
  const [far] = warningBoxes(threat, { zoom: 0.25 }), ring = 18 * 4 * 1.12;
  assert.deepEqual([fix(far.x), fix(far.y), fix(far.w), fix(far.h)], [fix(c.x - ring), fix(c.y - ring), fix(2 * ring), fix(2 * ring)]);
  const g1 = recorder(), g2 = recorder();
  assert.deepEqual(warningBoxes(threat, { label, g: g1 }), warningBoxes(threat, { zoom: 1, label, g: g2 }));
  assert.ok(warningBoxes(threat, { zoom: 1, label, g: recorder() })[0].h > warningBoxes(threat, { zoom: 1 })[0].h, '(at zoom 1 the words reach below the ring)');
  assert.deepEqual([lookOf(g1), lookOf(g2)], [FRESH, FRESH]);
  const shaky = new Proxy(recorder(), { get: (t, key) => (key === 'measureText' ? () => { throw new Error('no measure'); } : t[key]), set: (t, key, v) => { t[key] = v; return true; } });
  const shaken = warningBoxes(threat, { zoom: 0.4, label, g: shaky }), r = Math.max(RADIUS * 1.3, 18 / 0.4) * 1.12;
  assert.equal(shaken.length, 1, 'the ring keeps its box though its words cannot be measured');
  const [b] = shaken;
  assert.deepEqual([fix(b.h), lookOf(shaky)], [fix(2 * r), FRESH]);
});

test('the far words at their edges: a plate the picture would cut by a fifth of a px is no line, one inside it by as much is — at its left, its top and its right; a caravan\'s as a departure\'s, asked of where its cart is drawn —; a picture of no size, or one that cannot say where anything is seen, is none; asked with nothing they are of the middle distance at zoom 1, and of no canvas, no zoom, the world chart or the tile view there are none; a plate is measured as the map\'s tag painter measures it, a letter a letter where the canvas cannot measure; a line on a road of two tiles is laid; a line that cannot be laid is not counted; a line that fails is told of, and the canvas is given back', () => {
  const zoom = 0.42, k = 1 / zoom, dep = { id: 'seal:5', kind: 'seal', own: false, faction: 2, place: AT(20), troops: 900000, arriveBell: BELL + 2, due: false };
  const c = placePoint(AT(20)), from = { x: c.x, y: c.y - RADIUS * 0.5 }, text = sealText(dep);
  // (screen px: the plate's width — this stand-in measures 7 px a letter, and a plate has 22 px of margins — and its height)
  const W = (7 * text.length + 22 * k) * zoom, H = FAR_WORDS.size + 10, big = 4000;
  const laid = (ax, ay, size) => paintFarWords(recorder(), [dep], { zoom, lod: 'province', seen: (x, y) => ({ x: (x - from.x) * zoom + ax, y: (y - from.y) * zoom + ay }), size });
  assert.deepEqual([laid(W / 2 + 0.2, 400, { w: big, h: big }), laid(W / 2 - 0.2, 400, { w: big, h: big })], [1, 0], 'at its left');
  assert.deepEqual([laid(1000, FAR_WORDS.seal + H + 0.2, { w: big, h: big }), laid(1000, FAR_WORDS.seal + H - 0.2, { w: big, h: big })], [1, 0], 'at its top');
  assert.deepEqual([laid(1000, 400, { w: 1000 + W / 2 + 0.2, h: big }), laid(1000, 400, { w: 1000 + W / 2 - 0.2, h: big })], [1, 0], 'at its right');
  // a picture said with no size — or that cannot say where anything is seen — is no picture: the line is laid as where
  // the caller says nothing of one (here of a departure far out of what the picture would show)
  const away = (x, y) => ({ x: (x - from.x) * zoom - 5000, y: (y - from.y) * zoom - 5000 });
  for (const [size, n] of [[{ w: 1200, h: 800 }, 0], [{ w: 1, h: 1 }, 0], [{ w: 0, h: 800 }, 1], [{ w: 1200, h: 0 }, 1], [{ w: 1200 }, 1], [null, 1]]) assert.equal(paintFarWords(recorder(), [dep], { zoom, lod: 'province', seen: away, size }), n, JSON.stringify(size));
  assert.equal(paintFarWords(recorder(), [dep], { zoom, lod: 'province', seen: 'here', size: { w: 1200, h: 800 } }), 1);
  // asked with nothing: the middle distance at zoom 1; of no canvas, no zoom, the world chart, the tile view: none, and
  // nothing to tell (the tile view's lines are the map's own. The page asks for no far words there — living/index.mjs
  // — and until 2026-12-07 no test held the painter to it: a rewrite of the far views' tool found it, in its full run
  // after the second round of the independent review of unit 3d)
  const bare = recorder(), plain = recorder();
  assert.equal(paintFarWords(bare, [dep]), 1);
  paintFarWords(plain, [dep], { zoom: 1, lod: 'province' });
  assert.deepEqual(bare.calls, plain.calls);
  for (const [g, how, what] of [[null, {}, 'no canvas'], [{}, {}, 'a canvas that cannot save'], [recorder(), { zoom: 0 }, 'zoom 0'], [recorder(), { zoom: -1 }, 'a zoom under 0'], [recorder(), { lod: 'world' }, 'the world chart'], [recorder(), { lod: 'tile' }, 'the tile view']]) {
    const told = [];
    assert.deepEqual([paintFarWords(g, [dep], { zoom, lod: 'province', ...how, warn: e => told.push(e) }), told.length], [0, 0], what);
  }
  // a plate: as the map's tag painter measures one — in its face, with its margins —; where the canvas cannot measure, a letter as wide as the words are high
  const asked = [], pass = { place: (ax, ay, box, how) => { if (how?.reach === FAR_WORDS.reach) asked.push([fix(box.w), fix(box.h)]); return { dx: 0, dy: 0 }; } };
  const blind = new Proxy(recorder(), { get: (t, key) => (key === 'measureText' ? undefined : t[key]), set: (t, key, v) => { t[key] = v; return true; } });
  for (const [g, w] of [[recorder(), 7 * text.length + 22 * k], [blind, text.length * FAR_WORDS.size * k + 22 * k]]) {
    asked.length = 0;
    assert.equal(paintFarWords(g, [dep], { zoom, lod: 'province', pass }), 1);
    assert.deepEqual([asked, lookOf(g)], [[[fix(w), fix(H * k)]], FRESH]);
  }
  // a road of two tiles: its line is laid — the viewer's own march's and its own caravan's
  const march2 = castOf({ ...base, marches: [{ host: '51', unit: 0, troops: 300, hexes: ROAD.slice(0, 2), departBell: BELL, arriveBell: BELL + 2, arrived: false, share: 0.4, faction: 0 }] })[0];
  const cart = (more = {}) => ({ id: 'cart:a', kind: 'cart', own: true, faction: 0, cargo: [0, 0, 300, 0, 0], hexes: ROAD.slice(0, 2), k: 0, f: 0.5, arriveBell: BELL + 2, to: null, ...more });
  const d2 = [];
  assert.equal(paintFarWords(recorder(), [march2, cart()], { zoom, lod: 'province', drawn: d2 }), 2);
  assert.deepEqual(d2.map(d => d.id), ['march:51', 'cart:a']);
  // a caravan's line as a departure's: a plate the picture would cut at its left or its top is no line, one inside it
  // by as much is — the picture is asked of the point the cart is drawn at, and so is the pass
  const own = cart(), dc = [];
  paintAfar(recorder(), { zoom, lod: 'province', still: true }, [own], { drawn: dc });
  const at = { x: dc[0].x, y: dc[0].y }, WC = (7 * cartText(own, { named: false }).length + 22 * k) * zoom;
  const laidCart = (ax, ay) => paintFarWords(recorder(), [own], { zoom, lod: 'province', seen: (x, y) => ({ x: (x - at.x) * zoom + ax, y: (y - at.y) * zoom + ay }), size: { w: big, h: big } });
  assert.deepEqual([laidCart(WC / 2 + 0.2, 400), laidCart(WC / 2 - 0.2, 400)], [1, 0], 'a caravan\'s, at its left');
  assert.deepEqual([laidCart(1000, FAR_WORDS.cart + H + 0.2), laidCart(1000, FAR_WORDS.cart + H - 0.2)], [1, 0], 'a caravan\'s, at its top');
  const askedAt = [];
  paintFarWords(recorder(), [own], { zoom, lod: 'province', pass: { place: (ax, ay, box, how) => { if (how?.reach === FAR_WORDS.reach) askedAt.push([fix(ax), fix(ay)]); return { dx: 0, dy: 0 }; } } });
  assert.deepEqual(askedAt, [[fix(at.x), fix(at.y)]], 'the pass is asked of the cart\'s point');
  // a march whose road cannot be read has no line, and the others are laid
  assert.equal(paintFarWords(recorder(), [{ ...march2, id: 'march:x', hexes: [{ q: NaN, r: 0 }, { q: NaN, r: 0 }] }, dep], { zoom, lod: 'province' }), 1);
  // a caravan's line that the pass gives no room is not laid, nor counted
  const dr = [];
  assert.equal(paintFarWords(recorder(), [cart()], { zoom, lod: 'province', pass: { place: (ax, ay, box, how) => (how?.reach ? null : { dx: 0, dy: 0 }) }, drawn: dr }), 0);
  assert.deepEqual(dr, []);
  // a line that fails — the pass throws, the road cannot be read, the canvas cannot measure — is told of once, the
  // others are laid, and the canvas is given back
  const told = [];
  assert.equal(paintFarWords(recorder(), [dep], { zoom, lod: 'province', pass: { place: () => { throw new Error('no room'); } }, warn: e => told.push(e) }), 0);
  assert.equal(told.length, 1);
  told.length = 0;
  assert.equal(paintFarWords(recorder(), [cart({ hexes: [{ q: 0, r: 0 }, null] }), dep], { zoom, lod: 'province', warn: e => told.push(e) }), 1);
  assert.ok(told.length === 1 && told[0] instanceof TypeError);
  told.length = 0;
  const shaky = new Proxy(recorder(), { get: (t, key) => (key === 'measureText' ? () => { throw new Error('no measure'); } : t[key]), set: (t, key, v) => { t[key] = v; return true; } });
  assert.equal(paintFarWords(shaky, [dep], { zoom, lod: 'province', warn: e => told.push(e) }), 0);
  assert.deepEqual([told.length, lookOf(shaky)], [1, FRESH]);
});

test('how far along a path a point lies, at its edges: a path of two points is a path, however short — two points that are one are none —; a point before its start is at 0, one past its end at 1, one beside it where it is nearest; of two places of it as near, the first; a point that is nowhere, at 0', () => {
  const two = { pts: [{ x: 10, y: 10 }, { x: 4, y: 2 }], len: [0, 10], total: 10 };
  assert.deepEqual([shareOn(two, { x: 7, y: 6 }), shareOn(two, { x: 13, y: 14 }), shareOn(two, { x: 1, y: -2 }), shareOn(two, { x: 11, y: 3 })], [0.5, 0, 1, 0.5]);
  assert.equal(shareOn({ pts: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }], len: [0, 0.5], total: 0.5 }, { x: 0.25, y: 0 }), 0.5);
  assert.equal(shareOn({ pts: [{ x: 2, y: 2 }, { x: 2, y: 2 }], len: [0, 0], total: 0 }, { x: 3, y: 3 }), 0);
  assert.equal(shareOn({ pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 0 }], len: [0, 10, 20], total: 20 }, { x: 5, y: 0 }), 0.25, 'out and back: the first');
  assert.equal(shareOn(two, { x: NaN, y: 6 }), 0);
});
