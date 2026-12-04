// The living map from afar — the armies (permutation-server/web/frontier/living/afar.mjs, and the hosts that stand as
// living/facts.mjs lists them for it): stepping back past the tile view, a host stays on the tile it stands on, as a
// flag in the form of the map's own flag of the tile view; the viewer's own march keeps its road; and nothing is
// told of a host on a tile the viewer does not see.
//
// What these tests hold:
//   - how a flag, a pennon, the road of the viewer's own march and its line are PAINTED (the calls, with numbers
//     written out here or taken from the board's own geometry — not from the painter);
//   - which hosts the page's records give (living/facts.mjs `standing`): the viewer's own, wherever they stand;
//     every other only where the viewer sees its tile — another nation's and the viewer's own nation's alike;
//   - a world with more hosts on unseen tiles paints the very same far pictures, call for call, wherever those
//     hosts are in their roster;
//   - one host, one mark: a flag, or its opened seal — never both, and never neither where one is due;
//   - what the page hands its memory of fights (living/traces.mjs), that a fight on a tile the viewer does not see
//     changes neither the cast nor the far picture, and how a trace is PAINTED.
// What they do not hold: WHICH hosts make a flag, their order and their rows as rules (web-frontier-living-farflags
// .test.mjs, which the CI runs, holds those; here they are seen through the painter); how a flag LOOKS to a person
// (its colours are compared as values, its place as numbers); anything of the map's own far marks (map/fmap.mjs,
// map/sprites.mjs); and that the page calls these painters (web-frontier-living-opening-board.test.mjs).
// (This file runs the page's own modules: the key-free CI job leaves it out. Run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-afar.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FLATTEN, RADIUS, project } from '../../permutation-server/web/map.mjs';
import { BELL_SECS } from '../../permutation-server/web/frontier/clock.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { PROVINCE_TILES } from '../../permutation-server/web/frontier/fgeo.mjs';
import { FACTION_COLORS } from '../../permutation-server/web/frontier/fi18n.mjs';
import { YOURS } from '../../permutation-server/web/frontier/map/chart.mjs';
import { marchTagText, paintActPip } from '../../permutation-server/web/frontier/map/hostmarks.mjs';
import { ownHostRows } from '../../permutation-server/web/frontier/map/board.mjs';
import { placePoint } from '../../permutation-server/web/frontier/map/opening.mjs';
import { NATION_ON } from '../../permutation-server/web/frontier/palette.mjs';
import { FACTION_DARK } from '../../permutation-server/web/frontier/people/avatar.mjs';
import { TILES, castOf } from '../../permutation-server/web/frontier/living/actors.mjs';
import { createLabelPass } from '../../permutation-server/web/frontier/map/labelpass.mjs';
import { paintCartArt } from '../../permutation-server/web/frontier/map/structures.mjs';
import { AFAR, FAR_WORDS, FLAG, FLAG_ROWS, MARCH_AFAR, TRACE, farFlags, farMarkBoxes, paintAfar, paintBorders, paintFarFlags, paintFarWords, shareOn, warningBoxes } from '../../permutation-server/web/frontier/living/afar.mjs';
import { BORDER, depthOf, dotGapAt, insetLoop, landLoops, onBoard, teethAt, teethOf, twoFit } from '../../permutation-server/web/frontier/living/borders.mjs';
import * as rules from '../../permutation-server/web/frontier/living/farflags.mjs';
import { SEEN_MAX_AGE, marchRecords, markFound, readFacts, viewerOf } from '../../permutation-server/web/frontier/living/facts.mjs';
import { SEAL_TAGS, cartText, marchPoint, sealText } from '../../permutation-server/web/frontier/living/paint.mjs';
import { createTraces } from '../../permutation-server/web/frontier/living/traces.mjs';

const fix = v => +Number(v).toFixed(6);
const GOLD = '#f3d58a', BRASS = '#c9a24a';
/**
 * A context that keeps every call with the look it was made under (what it fills and strokes with, the line's width
 * and dashes, the opacity, the face), as a canvas would hold them through `save` and `restore`; `depth()`: how many
 * `save`s have not been given back.
 */
function recorder({ strict = false } = {}) {
  const calls = [], stack = [];
  // (`other`: with `strict`, every property set on the context that is none of the look's — how it is composed, a
  // shadow, … —, kept through `save` and `restore` as the look is and written into each call; without `strict` such a
  // property is dropped, as it always was here)
  let look = { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', dash: [], lineCap: 'butt', lineJoin: 'miter', textAlign: 'start', textBaseline: 'alphabetic', other: {} };
  const own = { calls, measureText: text => ({ width: String(text).length * 7 }), createRadialGradient: () => ({ addColorStop() {} }),
    save() { stack.push({ ...look, dash: [...look.dash] }); }, restore() { if (stack.length) look = stack.pop(); }, depth: () => stack.length,
    setLineDash(d) { look.dash = [...d]; }, getLineDash: () => [...look.dash] };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : strict && Object.hasOwn(look.other, k) ? look.other[k] : typeof k === 'string' ? (...a) => { calls.push({ op: k, a, fill: look.fillStyle, stroke: look.strokeStyle, width: look.lineWidth, alpha: look.globalAlpha, font: look.font, dash: [...look.dash], cap: look.lineCap, align: look.textAlign, baseline: look.textBaseline, other: look.other }); } : undefined),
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
/** The plates of a painting — every rounded box the map's tag painter made, world px — and the colours of the bars down their left edges. */
const plates = g => g.calls.filter(c => c.op === 'roundRect').map(c => ({ x: c.a[0], y: c.a[1], w: c.a[2], h: c.a[3] }));
const accents = g => g.calls.filter(c => c.op === 'fillRect').map(c => c.fill);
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
      const wa = recorder(), wb = recorder(), ta = [], tb = [], how = { zoom, lod, seen: flat(placePoint(AT(20)), zoom), size: PIC, faction: 0, borders: new Set() };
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
  const flagsOn = (cast, lod = 'province', zoom = 0.42) => { const d = []; paintFarFlags(recorder(), cast, { zoom, lod, drawn: d }); return d.flatMap(x => x.hosts); };
  const SEAL = ['far:landed landed:77'];
  // the picture lays its flags: the host's flag is its mark
  assert.deepEqual([marks([host(), landed], { flags: true }), flagsOn([host(), landed])], [[], ['host:77']]);
  assert.deepEqual([marks([host(), landed], { flags: true }, 'world', 0.2), flagsOn([host(), landed], 'world', 0.2)], [[], ['host:77']]);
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
  for (const pv of provinces) fs.provinces.set(`${pv.p},${pv.q}`, { bell: pv.bell ?? BELL, province: { p: pv.p, q: pv.q, entries: pv.entries, sites: pv.sites ?? Array(12).fill(-1) } });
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
  const rest = ({ standing, sight, ...others }) => others;
  assert.deepEqual(rest(broken), rest(whole));
  assert.deepEqual(castOf(broken).map(a => a.id), castOf(whole).filter(a => a.kind !== 'host').map(a => a.id));
  // with no one to tell, or a teller that fails itself: nothing is thrown
  assert.doesNotThrow(() => { broken = readFacts(x.fs, x.model); });
  assert.deepEqual(broken.standing, []);
  assert.doesNotThrow(() => { broken = readFacts(x.fs, x.model, { warn: () => { throw new Error('the note itself fails'); } }); });
  assert.deepEqual(broken.standing, []);
});

// ------------------------------------------------------------------ the nations' borders by their stances (living/borders.mjs; painted by living/afar.mjs)
/** A nations' table: passage everywhere, but for what is said: `[[nation, of, stance], …]`. */
const table = (...said) => { const t = Array.from({ length: 6 }, () => Array(6).fill(1)); for (const [n, f, s] of said) t[n][f] = s; return t; };

test('the borders the page\'s records give: from the holders of the Provinces\' keeps and the nations\' table alone — nothing of the viewer\'s survey —; none without a table, for a viewer of no nation, or on a sample world that tells its land tile by tile', () => {
  const made = () => {
    const x = page();
    x.fs.s1 = { nations: { stances: table([2, 0, 0], [0, 2, 0], [3, 0, 2]) } };
    // (two rings' overviews; one Province in both; the viewer's own nation's land; a neutral Province and one of nobody)
    x.fs.overviews.set(1, { provinces: [{ p: 1, q: 0, control: 0 }, { p: -1, q: 1, control: 2 }, { p: 0, q: -1, control: 3 }, { p: 0, q: 0, control: 6 }] });
    x.fs.overviews.set(2, { provinces: [{ p: -2, q: 1, control: 2 }, { p: -1, q: 1, control: 2 }, { p: 2, q: 2, control: 7 }, { p: 3, q: 3 }] });
    return x;
  };
  const x = made(), want = [{ nation: 2, theirs: 0, ours: 0, land: ['-1,1', '-2,1'] }, { nation: 3, theirs: 2, ours: 1, land: ['0,-1'] }];
  assert.deepEqual(readFacts(x.fs, x.model).borders, want);
  assert.deepEqual(castOf(readFacts(x.fs, x.model)).map(a => [a.id, a.theirs, a.ours, a.land]), [['border:2', 0, 0, ['-1,1', '-2,1']], ['border:3', 2, 1, ['0,-1']]]);
  // the survey is not asked (this page has no host and no work: nothing else asks it either), and what it would say changes nothing
  let asked = 0;
  x.model.survey.levelOf = () => { asked++; return 0; };
  assert.deepEqual(readFacts(x.fs, x.model).borders, want);
  assert.equal(asked, 0);
  // the table as one flat list (the feed may give it so) says the same
  x.fs.s1.nations.stances = x.fs.s1.nations.stances.flat();
  assert.deepEqual(readFacts(x.fs, x.model).borders, want);
  // no table read — not yet, a read that failed, or a season without one —: no border at all
  for (const s1 of [{ nations: { stances: null } }, { nations: {} }, { nations: null, read: { nations: 'failed' } }, {}, null]) { const y = made(); y.fs.s1 = s1; assert.deepEqual(readFacts(y.fs, y.model).borders, [], `s1 ${JSON.stringify(s1)}`); }
  // a herald that has no table YET is another matter: by the rules a fresh season's stances are all war, the page
  // stands that table up itself (controller.mjs s1Fresh, marked `fresh`), and its lines are drawn — war, both ways
  const fresh = made();
  fresh.fs.s1 = { nations: { v: 1, stances: Array.from({ length: 6 }, () => Array(6).fill(0)), proposals: [] }, fresh: { nations: true }, read: { nations: 'missing' } };
  assert.deepEqual(readFacts(fresh.fs, fresh.model).borders.map(b => [b.nation, b.theirs, b.ours]), [[2, 0, 0], [3, 0, 0]]);
  // a viewer of no nation: none
  const watcher = made(); watcher.model.viewerFaction = null;
  assert.deepEqual(readFacts(watcher.fs, watcher.model).borders, []);
  // another viewer: the borders of the lands that are not its nation's
  const cinder = made(); cinder.model.viewerFaction = 2;
  assert.deepEqual(readFacts(cinder.fs, cinder.model).borders.map(b => [b.nation, b.theirs, b.ours, b.land]), [[0, 0, 0, ['1,0']], [3, 1, 1, ['0,-1']]]);
  // a sample world that tells its land tile by tile (territory.mjs): its Provinces' holders are not what its land is drawn from — none
  const tiled = made(); tiled.fs.sample = { territory: { mode: 'arrival-control' } };
  assert.deepEqual(readFacts(tiled.fs, tiled.model).borders, []);
  const plain = made(); plain.fs.sample = { territory: { mode: 'other' } };
  assert.deepEqual(readFacts(plain.fs, plain.model).borders, want);
  // where the map keeps a holder of its own for a Province — a season with keeps: the old holder until a capture's
  // picture has run —, the border rings the land as the MAP colours it; where it keeps none, the overview's holder
  const asks = [];
  const shown = (x, holderOf) => readFacts(x.fs, x.model, { holderOf }).borders.map(b => [b.nation, b.land]);
  assert.deepEqual(shown(made(), (p, q) => { asks.push(`${p},${q}`); return p === -1 && q === 1 ? 3 : null; }), [[2, ['-2,1']], [3, ['-1,1', '0,-1']]], 'the map shows (-1, 1) as nation 3\'s still');
  assert.deepEqual([...new Set(asks)].sort(), ['-1,1', '-2,1', '0,-1', '0,0', '1,0', '2,2', '3,3'], 'asked of each Province the overviews list, by its own numbers');
  assert.deepEqual(shown(made(), () => null), want.map(b => [b.nation, b.land]));
  assert.deepEqual(shown(made(), () => undefined), want.map(b => [b.nation, b.land]));
  assert.deepEqual(shown(made(), (p, q) => (p === 1 && q === 0 ? 4 : null)), [[2, ['-1,1', '-2,1']], [3, ['0,-1']], [4, ['1,0']]], 'the viewer\'s own nation\'s Province, shown as nation 4\'s: a border');
  assert.deepEqual(shown(made(), (p, q) => (p === 0 && q === -1 ? 0 : null)), [[2, ['-1,1', '-2,1']]], 'a Province shown as the viewer\'s own nation\'s: no border of it');
  // the facts made for a tile picture have no border (a border is a line of the far views alone)
  const tile = made();
  assert.deepEqual([readFacts(tile.fs, tile.model, { far: false }).borders, readFacts(tile.fs, tile.model, { far: true }).borders], [[], want]);
  // a slip in reading them: no border, told of once, the rest of the facts as they were
  const slip = made(), told = [];
  slip.fs.overviews = { values() { throw new TypeError('no overviews'); } };
  let facts = null;
  assert.doesNotThrow(() => { facts = readFacts(slip.fs, slip.model, { warn: e => told.push(e) }); });
  assert.deepEqual([facts.borders, told.length, facts.standing], [[], 1, []]);
  // …the hosts that stand among them: a slip in the borders takes no flag with it
  const keeps = made(), said = [];
  keeps.model.survey.board.hosts = [row('21', 9)];
  keeps.fs.provinces.set('2,0', { bell: BELL, province: { p: 2, q: 0, entries: [entry('31', 20)], sites: Array(12).fill(-1) } });
  assert.doesNotThrow(() => { facts = readFacts(keeps.fs, keeps.model, { holderOf: () => { throw new TypeError('no keeps'); }, warn: e => said.push(e) }); });
  assert.deepEqual([facts.borders, said.length, facts.standing.map(h => h.id)], [[], 1, ['31', '21']]);
  assert.deepEqual(castOf(facts).map(a => a.id), ['host:21', 'host:31']);
});

const borderActor = (nation, theirs, ours, land = ['2,0']) => ({ id: `border:${nation}`, kind: 'border', own: false, faction: nation, theirs, ours, land, evidence: { record: 'control+nations.json', provinces: land.length } });
const BORDER_HALO = 'rgba(250,246,232,.74)';
/** Whether a point lies inside a closed path (a ray to the right crosses its sides an odd number of times). */
const within = (poly, pt) => { let odd = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) odd = !odd; } return odd; };
/** How far a point is from a closed path (the nearest of its sides). */
const offPath = (poly, pt) => Math.min(...poly.map((a, i) => { const b = poly[(i + 1) % poly.length], sx = b.x - a.x, sy = b.y - a.y, s2 = sx * sx + sy * sy, t = s2 > 0 ? Math.max(0, Math.min(1, ((pt.x - a.x) * sx + (pt.y - a.y) * sy) / s2)) : 0; return Math.hypot(a.x + sx * t - pt.x, a.y + sy * t - pt.y); }));
/** A point of the board on the plane the board is drawn from (the board is that plane flattened). */
const onPlane = p => ({ x: p.x, y: p.y / FLATTEN });
/** Every ink of a painting of `cast` as borders, with the path it inked. */
const paintedBorders = (cast, zoom, lod, how = {}) => { const g = recorder(), drawn = []; const n = paintBorders(g, { zoom, lod }, cast, { faction: 0, drawn, ...how }); return { g, drawn, n, inks: g.calls.map((c, i) => ({ ...c, i, path: pathOf(g, i) })).filter(c => c.op === 'stroke' || c.op === 'fill') }; };

test('a border is painted inside the land it is the rim of: the outer line in that nation\'s colour, the inner in the viewer\'s nation\'s — war with teeth (the outer\'s out of the land, the inner\'s into it), alliance plain, passage dotted —; where each lets the other pass, one dotted line; the other ways to draw it', () => {
  const border = borderActor, HALO = BORDER_HALO, middle = placePoint({ p: 2, q: 0, tile: 30 });
  // (the area a closed path goes round, and how far a point is from the Province's middle — the board's own, not the painter's)
  const round = pts => Math.abs(pts.reduce((s, p, i) => { const n = pts[(i + 1) % pts.length]; return s + (p.x * n.y - n.x * p.y) / 2; }, 0));
  const far = p => Math.hypot(p.x - middle.x, p.y - middle.y);
  assert.equal(landLoops(['2,0']).length, 1, 'the Province of this test has its outline');
  const LOOP = landLoops(['2,0'])[0], rim = LOOP.map(onBoard);
  for (const [lod, zoom] of [['province', 0.42], ['province', 0.3], ['world', 0.27], ['world', 0.19]]) {
    const k = 1 / zoom, say = `${lod} at ${zoom}`, mid = lod === 'province', teeth = teethAt(zoom, mid);
    assert.deepEqual([twoFit(zoom), teeth], [true, { per: mid ? 2 : 1, every: 1 }], `${say}: two lines can be told apart, and every edge has its teeth`);
    const paint = (cast, how = {}) => paintedBorders(cast, zoom, lod, how);
    // (a line's look: what inks it, how wide on screen, its dashes, and the END of its strokes — a dot of a dotted line
    // is a dash of no length with a round end: with a flat end it is no dot at all)
    const look = c => [c.op, c.op === 'stroke' ? c.stroke : c.fill, c.op === 'stroke' ? fix(c.width * zoom) : null, c.dash.map(fix), ...(c.op === 'stroke' ? [c.cap] : [])];
    const lineAt = px => insetLoop(LOOP, depthOf(px, zoom)).map(onBoard).map(p => [fix(p.x), fix(p.y)]);
    // ---- war both ways: two lines with teeth — a halo, the line, its teeth; then the same for the inner line
    const war = paint([border(2, 0, 0)]);
    assert.equal(war.n, 1); assert.equal(war.g.depth(), 0);
    assert.deepEqual(war.inks.map(look), [
      ['stroke', HALO, BORDER.halo, [], 'round'], ['stroke', FACTION_DARK[2], BORDER.width, [], 'round'], ['fill', FACTION_DARK[2], null, []],
      ['stroke', HALO, BORDER.halo, [], 'round'], ['stroke', FACTION_DARK[0], BORDER.width, [], 'round'], ['fill', FACTION_DARK[0], null, []],
    ], `${say}: the outer line in Cinder's colour, the inner in the viewer's nation's`);
    const [, outer, outerTeeth, , inner, innerTeeth] = war.inks;
    // (every line goes all the way round: its path is closed before it is stroked — no gap where the loop begins)
    for (const c of war.inks.filter(x => x.op === 'stroke')) assert.equal(war.g.calls[c.i - 1].op, 'closePath', `${say}: a closed line`);
    // each line is the land's own outline, moved into the land by its depth — the rule's own (living/borders.mjs)
    for (const [line, px] of [[outer, BORDER.theirs], [inner, BORDER.ours]]) assert.deepEqual(line.path.map(p => [fix(p.x), fix(p.y)]), lineAt(px));
    // …both inside the rim, the inner inside the outer (each goes round less than the one outside it)
    assert.ok(round(rim) > round(outer.path) && round(outer.path) > round(inner.path), `${say}: rim, outer, inner`);
    // the teeth: so many a tile's edge, all round. Each stands with its feet ON its own line, its point BORDER.tooth
    // screen px off it (on the plane the board is drawn from) — the outer line's away from the land's middle, the
    // inner line's towards it —, and no point of a tooth lies outside the land
    for (const [fill, line, out, px] of [[outerTeeth, outer, true, BORDER.theirs], [innerTeeth, inner, false, BORDER.ours]]) {
      // (which sides carry how many teeth is the rule's — living/borders.mjs teethOf: none on a side shorter than half
      // a tile's edge, one where two would be narrower than BORDER.foot on screen —: here, that the painter asks it
      // of ITS line, with the sizes of this picture)
      const on = insetLoop(LOOP, depthOf(px, zoom)), high = out ? Math.min(BORDER.tooth * k, depthOf(px, zoom)) : BORDER.tooth * k;
      const want = teethOf(on, { per: teeth.per, every: teeth.every, h: high, out, short: RADIUS / 2, foot: BORDER.foot * k });
      assert.ok(want.length >= 48 && want.length <= 54 * teeth.per, `${say}: ${want.length} teeth`);
      assert.deepEqual(fill.path.map(p => [fix(p.x), fix(p.y)]), want.flat().map(onBoard).map(p => [fix(p.x), fix(p.y)]), `${say}: the teeth of this line`);
      for (let i = 0; i < fill.path.length; i += 3) {
        const [f0, tip, f1] = fill.path.slice(i, i + 3), foot = { x: (f0.x + f1.x) / 2, y: (f0.y + f1.y) / 2 }, at = `${say}: ${out ? 'outer' : 'inner'} tooth ${i / 3}`;
        assert.equal(far(tip) > far(foot), out, `${at} points ${out ? 'out of' : 'into'} the land`);
        assert.ok(offPath(line.path, f0) < 1e-6 && offPath(line.path, f1) < 1e-6, `${at}: its feet are on its line`);
        const [a, t, b] = [f0, tip, f1].map(onPlane), len = Math.hypot(b.x - a.x, b.y - a.y);
        assert.equal(fix(Math.abs((t.x - a.x) * (b.y - a.y) - (t.y - a.y) * (b.x - a.x)) / len * zoom), BORDER.tooth, `${at}: as high as a tooth is`);
        // (no sliver: a foot as wide as BORDER.foot on screen, or the one tooth of a side at least half a tile's edge long)
        assert.ok(len * zoom >= BORDER.foot - 1e-9 || len >= RADIUS / 2 - 1e-9, `${at}: a foot ${len * zoom} px wide`);
        assert.ok(within(rim, tip), `${at}: its point is inside the land`);
      }
    }
    assert.deepEqual(war.drawn, [{ id: 'border:2', part: 'far:border', nation: 2, theirs: 0, ours: 0, provinces: 1, loops: 1, lines: [{ of: 'theirs', kind: 'teeth', by: 2 }, { of: 'ours', kind: 'teeth', by: 0 }] }]);
    // ---- each lets the other pass: ONE dotted line, in that nation's colour — dots of one size, a share of a
    // tile's edge apart and never nearer than BORDER.gap on screen —, and no teeth
    const pass = paint([border(4, 1, 1)]);
    const gap = dotGapAt(zoom, mid), dash = [fix(0.01 * k), fix(gap)];
    assert.equal(fix(gap), fix(RADIUS / (mid ? BORDER.dots.mid : BORDER.dots.world)));
    assert.ok(gap * zoom >= BORDER.gap);
    assert.deepEqual(pass.inks.map(look), [['stroke', HALO, fix(BORDER.dot + 1.8), dash, 'round'], ['stroke', FACTION_DARK[4], BORDER.dot, dash, 'round']], `${say}: one dotted line`);
    assert.deepEqual(pass.inks[1].path.map(p => [fix(p.x), fix(p.y)]), lineAt(BORDER.one));
    assert.deepEqual(pass.drawn[0].lines, [{ of: 'both', kind: 'dots', by: 4 }]);
    // …the other way to draw it, both lines always: two dotted lines
    const pass2 = paint([border(4, 1, 1)], { how: 'two' });
    assert.deepEqual(pass2.inks.map(look), [
      ['stroke', HALO, fix(BORDER.dot + 1.8), dash, 'round'], ['stroke', FACTION_DARK[4], BORDER.dot, dash, 'round'],
      ['stroke', HALO, fix(BORDER.dot + 1.8), dash, 'round'], ['stroke', FACTION_DARK[0], BORDER.dot, dash, 'round'],
    ], `${say}: two dotted lines`);
    assert.deepEqual([pass2.inks[1].path, pass2.inks[3].path].map(path => path.map(p => [fix(p.x), fix(p.y)])), [lineAt(BORDER.theirs), lineAt(BORDER.ours)]);
    // ---- alliance both ways: two plain lines (a double line)
    const ally = paint([border(3, 2, 2)]);
    assert.deepEqual(ally.inks.map(look), [['stroke', HALO, BORDER.halo, [], 'round'], ['stroke', FACTION_DARK[3], BORDER.width, [], 'round'], ['stroke', HALO, BORDER.halo, [], 'round'], ['stroke', FACTION_DARK[0], BORDER.width, [], 'round']], `${say}: plain`);
    // ---- each way its own: that nation at war with the viewer's, the viewer's allied to it — teeth outside, a plain line inside
    const mixed = paint([border(2, 0, 2)]);
    assert.deepEqual(mixed.inks.map(c => [c.op, c.op === 'stroke' ? c.stroke : c.fill]), [['stroke', HALO], ['stroke', FACTION_DARK[2]], ['fill', FACTION_DARK[2]], ['stroke', HALO], ['stroke', FACTION_DARK[0]]]);
    assert.deepEqual(mixed.drawn[0].lines, [{ of: 'theirs', kind: 'teeth', by: 2 }, { of: 'ours', kind: 'plain', by: 0 }]);
    // …one of the two lets the other pass, the other does not: two lines — the dotted one with the other's
    assert.deepEqual([paint([border(2, 1, 0)]).drawn[0].lines, paint([border(2, 2, 1)]).drawn[0].lines], [[{ of: 'theirs', kind: 'dots', by: 2 }, { of: 'ours', kind: 'teeth', by: 0 }], [{ of: 'theirs', kind: 'plain', by: 2 }, { of: 'ours', kind: 'dots', by: 0 }]]);
    // ---- the other way to draw it: one line — the harsher of the two AS ITSELF. Here the viewer's nation is at war
    // with one that is allied to it: the line is in the VIEWER's nation's colour and its teeth point INTO that land —
    // the sign of "you declared it" in the two-line picture —, not in that nation's colour with teeth out
    const one = paint([border(2, 2, 0)], { how: 'one' });
    assert.deepEqual(one.inks.map(c => [c.op, c.op === 'stroke' ? c.stroke : c.fill]), [['stroke', HALO], ['stroke', FACTION_DARK[0]], ['fill', FACTION_DARK[0]]]);
    assert.deepEqual(one.inks[1].path.map(p => [fix(p.x), fix(p.y)]), lineAt(BORDER.one));
    assert.deepEqual(one.drawn[0].lines, [{ of: 'one', kind: 'teeth', by: 0 }]);
    for (let i = 0; i < one.inks[2].path.length; i += 3) { const [f0, tip, f1] = one.inks[2].path.slice(i, i + 3); assert.ok(far(tip) < far({ x: (f0.x + f1.x) / 2, y: (f0.y + f1.y) / 2 }), `${say}: the single line's tooth ${i / 3} points into the land`); }
    // …and the other way round: that nation at war, the viewer's allied — its colour, teeth out
    const theirWar = paint([border(2, 0, 2)], { how: 'one' });
    assert.deepEqual([theirWar.inks.map(c => (c.op === 'stroke' ? c.stroke : c.fill)), theirWar.drawn[0].lines], [[HALO, FACTION_DARK[2], FACTION_DARK[2]], [{ of: 'one', kind: 'teeth', by: 2 }]]);
    for (let i = 0; i < theirWar.inks[2].path.length; i += 3) { const [f0, tip, f1] = theirWar.inks[2].path.slice(i, i + 3); assert.ok(far(tip) > far({ x: (f0.x + f1.x) / 2, y: (f0.y + f1.y) / 2 }), `${say}: tooth ${i / 3} points out of the land`); }
    // ---- a land in two pieces: each piece its own loops; two borders: both, in the cast's order
    const many = paint([border(2, 2, 2, ['2,0', '5,5']), border(4, 1, 1, ['-3,0'])]);
    assert.deepEqual(many.drawn.map(d => [d.id, d.provinces, d.loops]), [['border:2', 2, 2], ['border:4', 1, 1]]);
    assert.equal(many.inks.length, 2 * 2 * 2 + 1 * 2);
    // ---- nothing of anything that is no border; nothing of a land that is none; a border that cannot be drawn is
    // left out and told of, and the others are drawn
    assert.equal(paint(castOf({ ...base, standing: [mine('21', 9), stands('31', 20)], departures: [{ host: '900', p: 2, q: 0, tile: 20, faction: 2, troops: 900, arriveBell: BELL + 2 }] })).g.calls.length, 0);
    assert.deepEqual([paint([border(2, 0, 0, [])]).n, paint([]).n, paint(null).n], [0, 0, 0]);
    const told = [];
    let broken = null;
    assert.doesNotThrow(() => { broken = paint([{ ...border(2, 0, 0), land: 5 }, border(4, 1, 1)], { warn: e => told.push(e) }); });
    assert.deepEqual([broken.n, broken.drawn.map(d => d.id), told.length, broken.g.depth()], [1, ['border:4'], 1, 0]);
    assert.doesNotThrow(() => paint([{ ...border(2, 0, 0), land: 5 }]));
  }
});

test('from far off a border is still whole: two lines that could not be told apart are ONE line of the harsher stance, however it is asked to be drawn; where the edges are short the teeth keep to every second edge, or every third; dots keep their gap; and the points of the teeth end inside the land', () => {
  assert.equal(landLoops(['2,0']).length, 1, 'the Province of this test has its outline');
  const LOOP = landLoops(['2,0'])[0], rim = LOOP.map(onBoard);
  for (const [lod, zoom] of [['world', 0.173], ['world', 0.15], ['province', 0.14], ['world', 0.1], ['world', 0.05]]) {
    const say = `${lod} at ${zoom}`, mid = lod === 'province', teeth = teethAt(zoom, mid);
    assert.equal(twoFit(zoom), false, say);
    for (const how of ['', 'two', 'one']) {
      const war = paintedBorders([borderActor(2, 0, 0)], zoom, lod, { how });
      assert.deepEqual(war.drawn[0].lines, [{ of: 'one', kind: 'teeth', by: 2 }], `${say}, drawn '${how}'`);
      assert.deepEqual(war.inks.map(c => c.op), ['stroke', 'stroke', 'fill']);
      const line = war.inks[1], fill = war.inks[2];
      assert.deepEqual(line.path.map(p => [fix(p.x), fix(p.y)]), insetLoop(LOOP, depthOf(BORDER.one, zoom)).map(onBoard).map(p => [fix(p.x), fix(p.y)]));
      // (the teeth the rule gives for this line at this zoom: a tooth to every `every`-th side, none on a side too short)
      const deep = depthOf(BORDER.one, zoom), want = teethOf(insetLoop(LOOP, deep), { per: teeth.per, every: teeth.every, h: Math.min(BORDER.tooth / zoom, deep), out: true, short: RADIUS / 2, foot: BORDER.foot / zoom });
      assert.ok(want.length > 0 && want.length <= Math.ceil(54 / teeth.every) * teeth.per, `${say}: ${want.length} teeth, a tooth to every ${teeth.every}. side at most`);
      assert.deepEqual(fill.path.map(p => [fix(p.x), fix(p.y)]), want.flat().map(onBoard).map(p => [fix(p.x), fix(p.y)]), `${say}: the teeth of the single line`);
      // (a tooth as high as its line is deep ends ON the rim: asked a thousandth of its height back from its point)
      for (let i = 0; i < fill.path.length; i += 3) { const [f0, tip, f1] = fill.path.slice(i, i + 3), back = { x: tip.x + ((f0.x + f1.x) / 2 - tip.x) * 0.001, y: tip.y + ((f0.y + f1.y) / 2 - tip.y) * 0.001 }; assert.ok(within(rim, back), `${say}: tooth ${i / 3} ends inside the land`); }
    }
    // a harsher stance one way: THAT one's line, as itself — whose stance it is stays told from far off (a war only
    // the viewer's nation has declared is in the viewer's nation's colour, its teeth into that land)
    assert.deepEqual(paintedBorders([borderActor(3, 2, 1)], zoom, lod).drawn[0].lines, [{ of: 'one', kind: 'dots', by: 0 }]);
    assert.deepEqual(paintedBorders([borderActor(3, 1, 2)], zoom, lod).drawn[0].lines, [{ of: 'one', kind: 'dots', by: 3 }]);
    const ourWar = paintedBorders([borderActor(2, 1, 0)], zoom, lod), mid9 = placePoint({ p: 2, q: 0, tile: 30 }), off = p => Math.hypot(p.x - mid9.x, p.y - mid9.y);
    assert.deepEqual([ourWar.drawn[0].lines, ourWar.inks.map(c => (c.op === 'stroke' ? c.stroke : c.fill))], [[{ of: 'one', kind: 'teeth', by: 0 }], [BORDER_HALO, FACTION_DARK[0], FACTION_DARK[0]]]);
    for (let i = 0; i < ourWar.inks[2].path.length; i += 3) { const [f0, tip, f1] = ourWar.inks[2].path.slice(i, i + 3); assert.ok(off(tip) < off({ x: (f0.x + f1.x) / 2, y: (f0.y + f1.y) / 2 }), `${say}: a tooth of the viewer's own war points into the land`); }
    assert.deepEqual(paintedBorders([borderActor(2, 0, 1)], zoom, lod).drawn[0].lines, [{ of: 'one', kind: 'teeth', by: 2 }]);
    // dots: never nearer than BORDER.gap on screen
    const pass = paintedBorders([borderActor(4, 1, 1)], zoom, lod), gap = pass.inks[1].dash[1];
    assert.ok(gap * zoom >= BORDER.gap - 1e-9, `${say}: dots ${gap * zoom} px apart`);
    assert.equal(fix(gap), fix(dotGapAt(zoom, mid)));
  }
  assert.deepEqual([teethAt(0.15, false), teethAt(0.1, false), teethAt(0.05, false), teethAt(0.14, true)], [{ per: 1, every: 1 }, { per: 1, every: 2 }, { per: 1, every: 3 }, { per: 1, every: 1 }]);
  // no zoom: nothing is drawn, and no error
  for (const zoom of [0, -1, NaN, undefined]) { const g = recorder(); assert.equal(paintBorders(g, { zoom, lod: 'world' }, [borderActor(2, 0, 0)], { faction: 0 }), 0); assert.equal(g.calls.length, 0); }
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
  // a survey with no word for a Province (the spectator's page): every Province is read; a page without the
  // season's figures: no turn is said; a map without art: no reader
  delete x.model.survey.province; delete x.model.clashOf; x.fs.clock = { genesisTs: 0 };
  readFacts(x.fs, x.model, { fought: spy });
  assert.deepEqual([seen[2].reads(3, 0), seen[2].decideBell(FOUGHT), seen[2].clashOf], [true, null, null]);
  // before the page knows the chain's time there are no facts, and the memory is not shown anything
  x.fs.chain.now = () => 0;
  assert.equal(readFacts(x.fs, x.model, { fought: spy }), null);
  assert.equal(seen.length, 3);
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
  // near: the memory judges at a near reading — by the sight of that moment — and the facts carry no trace; stepped
  // back, the traces are there, though their tiles have gone out of sight since
  const m = createTraces(), c = made(seenFights);
  assert.deepEqual(readFacts(c.fs, c.model, { fought: m, far: false }).traces, []);
  c.model.survey.levelOf = () => 0;
  assert.deepEqual(readFacts(c.fs, c.model, { fought: m }).traces.map(t => t.tile), [20, 21]);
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
  const raided = made({ '2,0': [came('71', 7, { fate: 3, troopsAfter: 100000 })] });
  raided.fs.holdings = [{ p: 7, q: 7, site: 0 }, { p: 2, q: 0, site: 3, tile: 7 }];
  assert.deepEqual(readFacts(raided.fs, raided.model, { fought: createTraces() }).traces, [{ p: 2, q: 0, tile: 7, bell: FOUGHT, age: 0, own: true }]);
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

test('a trace is painted on the ground of its tile: two crossed blades, pale under ink — the viewer\'s own fight in gold over ink —, paler with each turn of its age; at the middle distance over the tile\'s middle, each blade with its guard; on the world chart a small cross beside where a pennon stands', () => {
  const trace = (tile, more = {}) => ({ id: `trace:2,0,${tile}`, kind: 'trace', own: false, faction: null, place: AT(tile), bell: FOUGHT, age: 0, ...more });
  const paint = (cast, lod, zoom, opts = {}) => { const g = recorder(), drawn = []; const n = paintAfar(g, { zoom, lod, still: true }, cast, { drawn, ...opts }); return { g, drawn, n }; };
  const HALO = 'rgba(250,246,232,.8)', INK = 'rgba(20,14,6,.92)';
  // (the sizes, screen px, written out here: half-size, how far over the tile's middle, how far left of it; the widths of the halo, the ink, the ink under gold, the gold)
  for (const [lod, zoom, r, up, left, w] of [['province', 0.42, 8, 8, 0, { halo: 5, ink: 2, under: 3.2, gold: 1.5 }], ['province', 0.31, 8, 8, 0, { halo: 5, ink: 2, under: 3.2, gold: 1.5 }], ['world', 0.2, 4.4, 3, 6.5, { halo: 3.8, ink: 1.6, under: 2.6, gold: 1.2 }]]) {
    const say = `${lod} at ${zoom}`, wide = lod === 'province', mid = placePoint(AT(20)), c = { x: mid.x - left / zoom, y: mid.y - up / zoom }, R = r / zoom, k = 0.74 * R;
    // a blade from its hilt, low on side s, to its point, high on the other side; its guard across it, three tenths of the way up, six tenths of the half-size long
    const blade = s => [{ x: c.x + s * k, y: c.y + k }, { x: c.x - s * k, y: c.y - k }];
    const guard = s => { const [h, t] = blade(s), gx = h.x + (t.x - h.x) * 0.3, gy = h.y + (t.y - h.y) * 0.3, d = 0.3 * R * Math.SQRT1_2; return [{ x: gx + d, y: gy - s * d }, { x: gx - d, y: gy + s * d }]; };
    const shape = wide ? [...blade(-1), ...guard(-1), ...blade(1), ...guard(1)] : [...blade(-1), ...blade(1)];
    const round = pts => pts.map(p => [fix(p.x), fix(p.y)]);
    // (the shape is what it is said to be: the blades cross at its middle, at right angles; a guard lies across its blade, its middle on it)
    for (const s of [-1, 1]) {
      const [h, t] = blade(s), [g0, g1] = guard(s), gm = { x: (g0.x + g1.x) / 2, y: (g0.y + g1.y) / 2 };
      assert.ok(near({ x: (h.x + t.x) / 2, y: (h.y + t.y) / 2 }, c), `${say}: a blade's middle is the mark's`);
      assert.ok(Math.abs((t.x - h.x) * (g1.x - g0.x) + (t.y - h.y) * (g1.y - g0.y)) < 1e-6, `${say}: the guard lies across its blade`);
      assert.ok(Math.abs((gm.x - h.x) * (t.y - h.y) - (gm.y - h.y) * (t.x - h.x)) < 1e-6 && near({ x: h.x + (t.x - h.x) * 0.3, y: h.y + (t.y - h.y) * 0.3 }, gm), `${say}: its middle on the blade, three tenths up`);
      assert.equal(fix(Math.hypot(g1.x - g0.x, g1.y - g0.y)), fix(0.6 * R));
    }
    const [b0, b1] = [blade(-1), blade(1)];
    assert.ok(Math.abs((b0[1].x - b0[0].x) * (b1[1].x - b1[0].x) + (b0[1].y - b0[0].y) * (b1[1].y - b1[0].y)) < 1e-6, `${say}: the blades cross at right angles`);
    // another's fight: pale, then ink — the same shape twice, round ends, no dash, nothing filled
    const { g, drawn, n } = paint([trace(20)], lod, zoom);
    assert.equal(n, 1, say);
    assert.deepEqual(drawn.map(d => ({ ...d, x: fix(d.x), y: fix(d.y), r: fix(d.r) })), [{ id: 'trace:2,0,20', part: 'far:trace', x: fix(c.x), y: fix(c.y), r: fix(R), age: 0, own: false, bell: FOUGHT }], say);
    assert.deepEqual(strokes(g, zoom), [{ colour: HALO, width: w.halo, dashed: false }, { colour: INK, width: w.ink, dashed: false }], say);
    const inked = g.calls.map((call, i) => [call, i]).filter(([call]) => call.op === 'stroke');
    for (const [call, i] of inked) {
      assert.deepEqual(round(pathOf(g, i)), round(shape), `${say}: the path of a stroke`);
      assert.deepEqual([call.cap, call.alpha], ['round', 1], say);
    }
    assert.equal(g.calls.filter(call => call.op === 'fill' || call.op === 'fillRect' || call.op === 'fillText' || call.op === 'arc').length, 0, `${say}: lines alone`);
    assert.equal(g.depth(), 0, 'every save is given back');
    // the viewer's own: pale, a wider ink, the viewer's gold over it
    const mine2 = paint([trace(20, { own: true })], lod, zoom);
    assert.deepEqual(strokes(mine2.g, zoom), [{ colour: HALO, width: w.halo, dashed: false }, { colour: INK, width: w.under, dashed: false }, { colour: YOURS.gold, width: w.gold, dashed: false }], say);
    assert.deepEqual(mine2.drawn.map(d => d.own), [true]);
    for (const [, i] of mine2.g.calls.map((call, j) => [call, j]).filter(([call]) => call.op === 'stroke')) assert.deepEqual(round(pathOf(mine2.g, i)), round(shape));
    // paler with each turn of its age — and no paler than in its third turn, whatever the age said
    for (const [age, alpha] of [[0, 1], [1, 0.8], [2, 0.6], [3, 0.6], [9, 0.6]]) {
      const old = paint([trace(20, { age, own: true })], lod, zoom);
      assert.deepEqual(old.g.calls.filter(call => call.op === 'stroke').map(call => fix(call.alpha)), [alpha, alpha, alpha], `${say}, age ${age}`);
      assert.deepEqual(old.drawn.map(d => d.age), [age]);
    }
    // (an age that is no number of turns — an actor made by hand —: drawn as new, and said as new)
    for (const age of [undefined, null, -1, 0.5, 'old']) { const odd = paint([trace(20, { age })], lod, zoom); assert.deepEqual([odd.g.calls.filter(call => call.op === 'stroke').map(call => call.alpha), odd.drawn.map(d => d.age)], [[1, 1], [0]], `${say}, age ${age}`); }
    // painted into a picture that is itself half-clear, after something dashed: a trace pales FROM the picture's own
    // opacity (a turn old: eight tenths of the half), and its blades are whole lines
    const g2 = recorder();
    g2.globalAlpha = 0.5; g2.setLineDash([4, 4]);
    paintAfar(g2, { zoom, lod, still: true }, [trace(20, { age: 1 })], {});
    assert.deepEqual(g2.calls.filter(call => call.op === 'stroke').map(call => [fix(call.alpha), call.dash.length]), [[0.4, 0], [0.4, 0]], say);
    // what is painted after an old trace is not paler for it: the opacity is given back
    const seal = { id: 'seal:77', kind: 'seal', own: false, faction: 2, place: AT(30), troops: 900, arriveBell: BELL + 3, due: false };
    const both = paint([trace(20, { age: 2 }), seal], lod, zoom);
    assert.deepEqual(both.drawn.map(d => d.part), ['far:trace', 'far:seal'], `${say}: the trace lies under a departure's mark`);
    const after = both.g.calls.slice(both.g.calls.map(call => call.op).lastIndexOf('stroke') + 1).filter(call => call.op === 'fill' || call.op === 'stroke');
    assert.ok(after.length > 0 && after.every(call => call.alpha === 1), `${say}: the mark after it is whole`);
    // each trace on its own tile: two tiles, two marks, each over its own middle
    const two = paint([trace(20), trace(31, { own: true })], lod, zoom), m31 = placePoint(AT(31));
    assert.deepEqual(two.drawn.map(d => [d.id, fix(d.x), fix(d.y)]), [['trace:2,0,20', fix(c.x), fix(c.y)], ['trace:2,0,31', fix(m31.x - left / zoom), fix(m31.y - up / zoom)]]);
    assert.equal(two.n, 2);
  }
  // the sizes are the painter's own table (screen px, at both distances)
  assert.deepEqual([TRACE.r, TRACE.rWorld, TRACE.up, TRACE.upWorld, TRACE.leftWorld, [...TRACE.halo], [...TRACE.ink], [...TRACE.under], [...TRACE.gold], [...TRACE.fade]], [8, 4.4, 8, 3, 6.5, [5, 3.8], [2, 1.6], [3.2, 2.6], [1.5, 1.2], [1, 0.8, 0.6]]);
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

// ------------------------------------------------------------------------------ the far words (the middle distance)
/** Where the words of a plate are written (world px): a plate whose top is `top` under (or over) `c`, in row `row` of a stack. The numbers are the tag painter's, written out: a plate is 11.5 + 10 px high, its words half a px under its middle, a px and a half right of it. */
const wordsAt = (c, top, k, row = 0) => ({ x: fix(c.x + 1.5 * k), y: fix(c.y + (top + row * (21.5 + 3) + 10.75 + 0.5) * k) });
const hitsBox = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** How wide a letter is in the face `font`, on a canvas made by `faced()`: a number that differs with every face, weight and size — as a real canvas's widths do. */
const letterIn = font => 4 + [...String(font)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7) / 100;
/** A recording canvas on which a text's width depends on the face it is measured in. */
const faced = () => { const r = recorder(); return new Proxy(r, { get: (t, key) => (key === 'measureText' ? s => ({ width: String(s).length * letterIn(t.font) }) : t[key]), set: (t, key, v) => { t[key] = v; return true; } }); };

test('the far words\' numbers are written out here, a far line yields as far as a line of the tile view, and a plate is measured in the face the map\'s tag painter writes in', () => {
  assert.deepEqual({ ...FAR_WORDS }, { size: 11.5, reach: 34, under: 22, stack: 3, margin: 80, tries: 3, quiet: 0.78, seal: 13, cart: 22 });
  assert.ok(Object.isFrozen(FAR_WORDS));
  assert.equal(SEAL_TAGS, 3);
  const index = sourceOf('permutation-server/web/frontier/living/index.mjs');
  assert.ok(index.includes(`export const YIELD_REACH = ${FAR_WORDS.reach};`), 'living/index.mjs YIELD_REACH');
  // (the tile view ties a line that stands more than this beyond its gap from what it names: a test below uses the number)
  assert.ok(index.includes('export const LEADER_FROM = 12;'), 'living/index.mjs LEADER_FROM');
  const face = (path, name) => new RegExp(`const ${name} = '([^']+)';`).exec(sourceOf(path))?.[1] ?? null;
  const serif = face('permutation-server/web/frontier/map/hostmarks.mjs', 'SERIF');
  assert.ok(serif?.endsWith('serif'), 'map/hostmarks.mjs SERIF');
  assert.equal(face('permutation-server/web/frontier/living/afar.mjs', 'WORD_FACE'), serif);
  assert.equal(face('permutation-server/web/frontier/living/index.mjs', 'TAG_FONT'), serif);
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
  for (const line of [seal, { id: 'cart:a', kind: 'cart', own: true, faction: 0, cargo: [0, 0, 300, 0, 0], hexes: ROAD, k: 0, f: 0.5, arriveBell: BELL + 2, to: null }, borderActor(2, 0, 0, ['2,0'])]) {
    const gf = faced(), probes = [];
    const logging = { place: (ax, ay, box, opts) => { probes.push({ ...box }); return { dx: 0, dy: 0 }; }, block: () => null };
    assert.equal(paintFarWords(gf, [line], { zoom, lod: 'province', pass: logging, seen: flat(placePoint({ p: 2, q: 0 }), zoom), size: PIC, faction: 0, borders: new Set(['border:2']) }), 1, line.id);
    assert.deepEqual(plates(gf), [probes[0]], `${line.id}: measured as it is written`);
    assert.deepEqual(probes[1], probes[0]);
  }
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

test('a border is said in words under the middle of a Province of its land — the one nearest the picture\'s middle —: one line where the two nations have declared the same, two where they differ, each marked in the bright colour of the nation whose stance it says; quieter where each lets the other pass; only of a border the picture has drawn, and only of a land in the picture', () => {
  const zoom = 0.4, k = 1 / zoom, land = ['2,0', '3,0', '5,0'];
  const A = placePoint({ p: 2, q: 0 }), B = placePoint({ p: 3, q: 0 });
  const words = (cast, view, more = {}) => { const g = recorder(), drawn = []; const n = paintFarWords(g, cast, { zoom, lod: 'province', drawn, seen: flat(view, zoom), size: PIC, faction: 0, borders: new Set(cast.filter(a => a.kind === 'border').map(a => a.id)), ...more }); return { g, drawn, n }; };
  // war both ways; the picture's middle on Province (3, 0): one line, its plate's top 22 px under that Province's middle
  const war = words([borderActor(2, 0, 0, land)], B);
  assert.equal(war.n, 1);
  assert.deepEqual(texts(war.g), [{ text: 'シンダー ↔ あなたの国: 戦争', ...wordsAt(B, 22, k) }]);
  assert.deepEqual(plates(war.g).map(p => [fix(p.x + p.w / 2), fix(p.y), fix(p.h)]), [[fix(B.x), fix(B.y + 22 * k), fix(21.5 * k)]]);
  // (marked in that nation's own bright colour — of its land and its flags —: the hue of its line on the ground, which
  // is drawn in the nation's dark shade, not that colour itself)
  assert.deepEqual(accents(war.g), [FACTION_COLORS[2]], 'marked in that nation\'s colour');
  assert.notEqual(FACTION_COLORS[2], FACTION_DARK[2]);
  assert.deepEqual(war.drawn, [{ id: 'border:2', part: 'far:words', of: 'both', by: 2, text: 'シンダー ↔ あなたの国: 戦争' }]);
  assert.equal(war.g.depth(), 0);
  // how clear a land's words are written: war and alliance whole; where each lets the other pass — the quiet case of
  // the borders, one dotted line — quieter (0.78); two lines (the stances differ) whole, also when one of them is passage
  const clearOf = shot => [...new Set(shot.g.calls.filter(c => ['fill', 'stroke', 'fillRect', 'fillText'].includes(c.op)).map(c => c.alpha))];
  assert.deepEqual([[0, 0], [2, 2], [1, 1], [0, 1], [1, 2]].map(([theirs, ours]) => clearOf(words([borderActor(2, theirs, ours, land)], B))), [[1], [1], [0.78], [1], [1]]);
  // (the opacity is given back: what is painted after a quiet land's words is whole)
  const after = recorder(); after.globalAlpha = 1;
  paintFarWords(after, [borderActor(2, 1, 1, land)], { zoom, lod: 'province', seen: flat(B, zoom), size: PIC, faction: 0, borders: new Set(['border:2']) });
  assert.equal(after.globalAlpha, 1);
  // the same land, the picture's middle beside Province (2, 0): the words are under THAT Province's middle
  assert.deepEqual(texts(words([borderActor(2, 0, 0, land)], { x: A.x + 30, y: A.y - 20 }).g), [{ text: 'シンダー ↔ あなたの国: 戦争', ...wordsAt(A, 22, k) }]);
  // the other two stances, both ways
  assert.deepEqual([1, 2].map(s => texts(words([borderActor(2, s, s, land)], B).g).map(t => t.text)), [['シンダー ↔ あなたの国: 通行を許す'], ['シンダー ↔ あなたの国: 同盟']]);
  // each way its own: two lines, one under the other — that nation's first, in its colour; the viewer's nation's under it, in the viewer's nation's
  const each = words([borderActor(2, 0, 1, land)], B);
  assert.deepEqual(texts(each.g), [{ text: 'シンダー → あなたの国: 戦争', ...wordsAt(B, 22, k, 0) }, { text: 'あなたの国 → シンダー: 通行を許す', ...wordsAt(B, 22, k, 1) }]);
  assert.deepEqual(accents(each.g), [FACTION_COLORS[2], FACTION_COLORS[0]]);
  assert.deepEqual(each.drawn.map(d => [d.id, d.part, d.of, d.by]), [['border:2', 'far:words', 'theirs', 2], ['border:2', 'far:words', 'ours', 0]]);
  assert.deepEqual(plates(each.g).map(p => fix(p.x + p.w / 2)), [fix(B.x), fix(B.x)], 'the two plates share a middle');
  // (the viewer's nation not known to the caller: its line carries no nation's colour — the tag painter's own brass)
  assert.deepEqual(accents(words([borderActor(2, 0, 1, land)], B, { faction: null }).g), [FACTION_COLORS[2], BRASS]);
  // two lands in the picture: each has its words, each under its own Province
  const two = words([borderActor(2, 0, 0, ['3,0']), borderActor(4, 1, 1, ['2,0'])], B);
  assert.deepEqual(texts(two.g), [{ text: 'シンダー ↔ あなたの国: 戦争', ...wordsAt(B, 22, k) }, { text: 'エンバー ↔ あなたの国: 通行を許す', ...wordsAt(A, 22, k) }]);
  assert.deepEqual(accents(two.g), [FACTION_COLORS[2], FACTION_COLORS[4]]);
  // a land out of the picture has no words; nor one whose only Province is too near the picture's side (80 px)
  assert.equal(words([borderActor(2, 0, 0, land)], { x: B.x - 9000, y: B.y + 9000 }).n, 0);
  const side = px => words([borderActor(2, 0, 0, ['3,0'])], { x: B.x - (px - PIC.w / 2) / zoom, y: B.y }).n;   // (the Province's middle `px` from the picture's left side)
  assert.deepEqual([side(PIC.w - 79), side(PIC.w - 81), side(79), side(81), side(PIC.w + 5)], [0, 1, 0, 1, 0]);
  // only of a border this picture has drawn on the ground
  assert.equal(words([borderActor(2, 0, 0, land), borderActor(4, 1, 1, ['2,0'])], B, { borders: new Set(['border:4']) }).drawn.map(d => d.id).join(), 'border:4');
  // …and only where the caller says how the picture shows the world; at no distance but the middle one — the painter
  // itself lays nothing for the tile view or the world chart, whoever calls it —; nothing of it is a slip to be told of
  for (const none of [{ borders: new Set() }, { borders: null }, { seen: null }, { size: null }, { size: { w: 0, h: 800 } }, { lod: 'world' }, { lod: 'tile' }, { lod: 'region' }]) {
    const said = [], quiet = words([borderActor(2, 0, 0, land)], B, { ...none, warn: e => said.push(e) });
    assert.deepEqual([quiet.n, quiet.g.calls.length, said.length], [0, 0, 0], JSON.stringify(Object.keys(none)));
  }
  // a land's words are laid once: under the first of its Provinces that has room, and under no other
  assert.equal(words([borderActor(2, 0, 1, land)], B).n, 2, 'two lines, at one Province');
  assert.equal(plates(words([borderActor(2, 0, 0, land)], B).g).length, 1);
  // a border that cannot be said — its land no list, made by hand — is left out and told of; the others are said
  const told = [], slip = words([{ ...borderActor(2, 0, 0), land: 5 }, borderActor(4, 1, 1, ['3,0'])], B, { warn: e => told.push(e), borders: new Set(['border:2', 'border:4']) });
  assert.deepEqual([slip.drawn.map(d => d.id), told.length, slip.g.depth()], [['border:4'], 1, 0]);
});

test('every far line but the march\'s yields: it is laid only where a place near enough is free of what the frame\'s pass holds — a flag, a box taken in it, the HUD —; a land\'s words go to the next Province of it that has room, of three; a line that had to stand aside is a plate and nothing else; a plate the picture would cut is no line', () => {
  const zoom = 0.4, k = 1 / zoom;
  const [A, B, C, D] = [2, 3, 4, 5].map(p => placePoint({ p, q: 0 })), view = B, seen = flat(view, zoom);
  const passOf = (nogo = []) => createLabelPass({ nogo, zoom, screen: seen, bounds: PIC });
  const border = borderActor(2, 0, 0, ['2,0', '3,0', '4,0', '5,0']), text = 'シンダー ↔ あなたの国: 戦争';
  const run = (cast, pass, more = {}) => { const g = recorder(), drawn = []; const n = paintFarWords(g, cast, { zoom, lod: 'province', drawn, pass, seen, size: PIC, faction: 0, borders: new Set(['border:2']), ...more }); return { g, drawn, n }; };
  /** A box of the picture's px as the pass keeps it. */
  const onScreen = b => { const s = seen(b.x, b.y); return { x: s.x, y: s.y, w: b.w * zoom, h: b.h * zoom }; };
  /** Something that already stands round world point `c`: `w` by `h` px, its top `top` px under `c` (as it is: no place within a far line's reach under `c` is clear of it, and the next Province's middle is). */
  const stands0 = (pass, c, { w = 160, h = 140, top = -10 } = {}) => pass.block(c.x, c.y, { x: c.x - w / 2 * k, y: c.y + top * k, w: w * k, h: h * k });
  // (all four Provinces are in the picture, (3, 0) at its middle, (2, 0) and (4, 0) as near as each other, (5, 0) the farthest)
  const px = c => seen(c.x, c.y);
  assert.deepEqual([px(B), fix(Math.hypot(px(A).x - 600, px(A).y - 400) - Math.hypot(px(C).x - 600, px(C).y - 400))], [{ x: 600, y: 400 }, 0]);
  assert.ok(px(A).x < px(C).x && px(D).x < PIC.w - 80 && px(D).y > 80);

  // room everywhere: under the nearest Province's middle; the place is taken in the pass, so that no later label is laid on it
  const open = passOf(), first = run([border], open);
  assert.deepEqual(texts(first.g), [{ text, ...wordsAt(B, 22, k) }]);
  assert.deepEqual(open.taken.map(b => [fix(b.x), fix(b.y), fix(b.w), fix(b.h)]), plates(first.g).map(onScreen).map(b => [fix(b.x), fix(b.y), fix(b.w), fix(b.h)]));
  // something stands under that middle, with no room near: the next nearest — of two as near as each other, the one further left
  const one = passOf(); stands0(one, B);
  assert.deepEqual(texts(run([border], one).g), [{ text, ...wordsAt(A, 22, k) }]);
  const twoTaken = passOf(); stands0(twoTaken, B); stands0(twoTaken, A);
  assert.deepEqual(texts(run([border], twoTaken).g), [{ text, ...wordsAt(C, 22, k) }]);
  // three without room: the land has no words in this picture — a fourth Province is not tried
  const three = passOf(); for (const c of [A, B, C]) stands0(three, c);
  const quiet = run([border], three);
  assert.deepEqual([quiet.n, quiet.drawn, quiet.g.calls.filter(c => c.op === 'fillText').length], [0, [], 0]);
  // the HUD over that middle (a no-go rectangle of the picture): the same — the words are not laid under it
  const hud = passOf([{ x: 600 - 80, y: 400 - 10, w: 160, h: 140 }]);
  assert.deepEqual(texts(run([border], hud).g), [{ text, ...wordsAt(A, 22, k) }]);
  // a little in the way: the words stand aside — clear of it, no farther than their reach from where they were asked
  const nudged = passOf(), small = stands0(nudged, B, { w: 40, h: 12, top: 18 }), moved = run([border], nudged);
  assert.equal(moved.n, 1);
  const plate = onScreen(plates(moved.g)[0]), askedTop = px(B).y + 22;
  assert.ok(!hitsBox(plate, small), 'clear of what stood there');
  assert.ok(Math.abs(plate.y - askedTop) > 0 && Math.hypot(plate.x + plate.w / 2 - 600, plate.y - askedTop) <= 34 + 1e-6, 'moved, within reach');
  // a flag that hangs under the middle of the Province (a host on its middle tile): the words are not laid on it
  const flagged = passOf(), host = castOf({ ...base, standing: [{ ...stands('31', 30), p: 3 }] }), fg = recorder(), fd = [];
  paintFarFlags(fg, host, { zoom, lod: 'province', drawn: fd, pass: flagged });
  assert.deepEqual([fd.length, flagged.taken.length], [1, 1]);
  const withFlag = run([...host, border], flagged);
  assert.equal(withFlag.n, 1);
  assert.ok(!hitsBox(onScreen(plates(withFlag.g)[0]), flagged.taken[0]), 'the words are clear of the flag');

  // a departure's line: with no room near its badge it is left out; with a little in the way it stands higher — a
  // plate and nothing else: no thin line ties a far line to what it names (the tile view ties a line that stands
  // away; from afar none stands farther than its reach, and a tie would run through what made it stand aside)
  const seal = { id: 'seal:9', kind: 'seal', own: false, faction: 2, place: { p: 3, q: 0, tile: 20 }, troops: 900000, arriveBell: BELL + 2, due: false }, p = placePoint(seal.place), from = { x: p.x, y: p.y - RADIUS * 0.5 };
  const lineOps = g => g.calls.filter(c => ['moveTo', 'lineTo', 'arc', 'ellipse'].includes(c.op)).map(c => c.op);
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

  // what moves has the room before a land's words: a departure whose line is asked where a land's words would be —
  // its tile lies under the middle of the land's Province — stands where it is asked, and the land's words give way
  const under = Array.from({ length: PROVINCE_TILES }, (_, tile) => ({ tile, at: placePoint({ p: 3, q: 0, tile }) })).map(t => ({ ...t, dx: (t.at.x - B.x) * zoom, dy: (t.at.y - B.y) * zoom }))
    .filter(t => Math.abs(t.dx) <= 30 && t.dy >= 22 + 21.5 + 13 - 8 && t.dy <= 22 + 21.5 + 13 + 30).sort((a, b) => a.dy - b.dy)[0];
  assert.ok(under, 'a tile whose departure\'s line would lie on the place under the Province\'s middle');
  const below = { ...seal, id: 'seal:7', place: { p: 3, q: 0, tile: under.tile } }, land = borderActor(2, 0, 0, ['3,0']);
  const firstCome = run([land, below], passOf()), sealPlate = plates(firstCome.g)[0], wordsPlate = plates(firstCome.g)[1];
  assert.deepEqual(firstCome.drawn.map(d => d.part), ['far:tag', 'far:words'], 'the departure\'s line is laid first, whatever the cast\'s order');
  assert.deepEqual(texts(firstCome.g)[0], { text: sealText(below), ...wordsAt({ x: under.at.x, y: under.at.y - RADIUS * 0.5 }, -(13 + 21.5), k) }, 'where it is asked');
  assert.ok(hitsBox(onScreen(sealPlate), onScreen({ x: B.x - sealPlate.w / 2, y: B.y + 22 * k, w: sealPlate.w, h: 21.5 * k })), '(it lies on the place the land\'s words are asked at)');
  assert.ok(!hitsBox(onScreen(sealPlate), onScreen(wordsPlate)) && fix(wordsPlate.y) !== fix(B.y + 22 * k), 'the land\'s words stand aside');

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
  // (and at the foot: a land's two lines that a pass moves down — 30 px, within their reach — out through the
  // picture's foot are not laid; moved as far where there is room under them, they are. The Province's middle is
  // 81 px over the foot of the picture in the one, 200 px in the other: the block of two lines ends 68 px under it)
  const down = { place: (ax, ay, box, opts = {}) => (opts.keep ? { dx: 0, dy: 0 } : { dx: 0, dy: 30 * k }), block: () => null };
  const footed = over => { const v = { x: B.x, y: B.y - (PIC.h / 2 - over) / zoom }, d = []; paintFarWords(recorder(), [borderActor(2, 0, 1, ['3,0'])], { zoom, lod: 'province', drawn: d, pass: down, seen: flat(v, zoom), size: PIC, faction: 0, borders: new Set(['border:2']) }); return d.length; };
  assert.deepEqual([footed(81), footed(200)], [0, 2]);

  // a border's two lines are one block: where something beside the first row makes them stand aside (the second
  // row's own place is clear of it), BOTH stand aside — the second still under the first, the two sharing a middle
  const pair = borderActor(2, 0, 1, ['3,0']), rowTop = 22, rowH = 21.5;
  const beside = passOf(), w0 = 'シンダー → あなたの国: 戦争'.length * 7 + 22 * k;
  // (a box that covers the first row's left end, and ends before the second row begins)
  beside.block(B.x, B.y, { x: B.x - w0 / 2 - 30 * k, y: B.y + (rowTop - 12) * k, w: 40 * k, h: (12 + rowH - 4) * k });
  const aside = run([pair], beside, { borders: new Set(['border:2']) }), both = plates(aside.g);
  assert.equal(aside.n, 2);
  assert.ok(both[0].x + both[0].w / 2 > B.x + 1 * k, 'the first row stood aside, to the right');
  assert.equal(fix(both[0].y), fix(B.y + rowTop * k), '…in its own row');
  assert.equal(fix(both[1].x + both[1].w / 2), fix(both[0].x + both[0].w / 2), 'the second row under the first');
  assert.equal(fix(both[1].y), fix(both[0].y + (rowH + 3) * k), '…three px under it');
  assert.ok(both.every(b => !hitsBox(onScreen(b), beside.taken[0])), 'neither lies on what was in the way');
  // …and both or NEITHER: with room near for ONE row and none for two (something wide lies under the place: one
  // row can stand a little higher, clear of it; two rows would have to stand farther than a line may), the land has
  // no words under that Province — its first line alone would say what one nation has declared and nothing of the
  // other. With another Province of the land in the picture: there
  const under2 = () => { const pass = passOf(); pass.block(B.x, B.y, { x: B.x - 120 * k, y: B.y + (rowTop + 16) * k, w: 240 * k, h: 90 * k }); return pass; };
  assert.equal(run([borderActor(2, 0, 0, ['3,0'])], under2()).n, 1, '(one line has room there)');
  const neither = run([pair], under2());
  assert.deepEqual([neither.n, neither.drawn, plates(neither.g).length], [0, [], 0], 'no half of a border\'s words');
  const elsewhere = run([borderActor(2, 0, 1, ['3,0', '2,0'])], under2());
  assert.deepEqual(texts(elsewhere.g), [{ text: 'シンダー → あなたの国: 戦争', ...wordsAt(A, 22, k, 0) }, { text: 'あなたの国 → シンダー: 通行を許す', ...wordsAt(A, 22, k, 1) }]);
  // (the place taken in the pass is each row's own plate — a later label keeps clear of both)
  const taken2 = passOf(), laid2 = run([pair], taken2);
  assert.deepEqual(taken2.taken.map(b => [fix(b.x), fix(b.y), fix(b.w), fix(b.h)]), plates(laid2.g).map(onScreen).map(b => [fix(b.x), fix(b.y), fix(b.w), fix(b.h)]));
  // (the block is as wide as its WIDEST row. The second row of this pair is the wider: something just right of the
  // first row's end, where only the second row reaches, makes the BLOCK stand aside — both rows, still sharing a
  // middle, neither on what was in the way)
  const w1 = 'あなたの国 → シンダー: 通行を許す'.length * 7 + 22 * k;
  assert.ok(w1 * zoom - w0 * zoom > 2 * 2.4, 'the second row is the wider by more than the pass keeps between two boxes, twice');
  const rightOf = passOf(), edge = px(B).x + (w0 * zoom) / 2 + 2.4;   // (2 px is the room the pass keeps between a line and a taken box)
  assert.ok(edge < px(B).x + (w1 * zoom) / 2);
  const post = rightOf.block(B.x, B.y, { x: B.x + (edge - px(B).x) * k, y: B.y + rowTop * k, w: 30 * k, h: (2 * rowH + 3) * k });
  const widest = run([pair], rightOf), rows = plates(widest.g);
  assert.equal(widest.n, 2);
  assert.ok(rows.every(b => !hitsBox(onScreen(b), post)), 'neither row lies on it');
  assert.equal(fix(rows[1].x + rows[1].w / 2), fix(rows[0].x + rows[0].w / 2), 'the rows share a middle');
  assert.equal(fix(rows[1].y), fix(rows[0].y + (rowH + 3) * k), 'the second three px under the first');
  assert.ok(fix(rows[0].x + rows[0].w / 2) !== fix(B.x) || fix(rows[0].y) !== fix(B.y + rowTop * k), 'the block stood aside');
  // (…and where the block is moved UP — something lies under the SECOND row's place alone —, both rows are laid
  // that much higher: the first is not left where it was asked, with the second pushed about on its own. The thing
  // begins 10 px under the second row's top: the block's foot is 11.5 px in it, and the pass keeps 5 px clear)
  const lowPass = passOf(), sill = lowPass.block(B.x, B.y, { x: B.x - 150 * k, y: B.y + (rowTop + rowH + 3 + 10) * k, w: 300 * k, h: 60 * k });
  const lifted = run([pair], lowPass), up = plates(lifted.g);
  assert.equal(lifted.n, 2);
  assert.deepEqual(up.map(b => [fix(b.x + b.w / 2), fix(b.y)]), [[fix(B.x), fix(B.y + (rowTop - 16.5) * k)], [fix(B.x), fix(B.y + (rowTop - 16.5 + rowH + 3) * k)]], 'both rows 16.5 px higher, the second under the first');
  assert.ok(up.every(b => !hitsBox(onScreen(b), sill)));

  // a pass with no room for anything: no line that yields is laid — a border's, a departure's, a cart's
  const cart = { id: 'cart:a', kind: 'cart', own: true, faction: 0, cargo: [0, 0, 300, 0, 0], hexes: ROAD, k: 0, f: 0.5, arriveBell: BELL + 2, to: null };
  const full = run([border, seal, cart], { place: () => null, block: () => null });
  assert.deepEqual([full.n, full.g.calls.filter(c => c.op === 'fillText').length], [0, 0]);
  // …and with no pass at all every line that is in the picture is laid where it is asked — each a plate and nothing
  // else (the cart of this test walks far out of this picture: a line the picture does not hold is not laid)
  const plain = run([border, seal, cart], null);
  assert.deepEqual([plain.drawn.map(d => d.id), lineOps(plain.g), plates(plain.g).length], [['seal:9', 'border:2'], [], 2]);
  const unsized = recorder(), du = [];
  paintFarWords(unsized, [border, seal, cart], { zoom, lod: 'province', drawn: du });
  assert.deepEqual(du.map(d => d.id), ['seal:9', 'cart:a'], 'where the caller does not say how the picture shows the world: a departure and a cart, where they are asked; no land\'s words');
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
  // (the numbers are the painter's own, written out: a badge 9 px, an opened seal's ring 9.6, a trace 8 with a halo
  // 5 wide, the forge's point 4.2, an arrowhead 9, the ring at a road's end 6.5 — each with a little for its rim)
  assert.deepEqual([AFAR.badge, AFAR.landed, AFAR.forge, AFAR.cart, TRACE.r, TRACE.halo[0], MARCH_AFAR.head, MARCH_AFAR.end], [9, 6, 4.2, 30, 8, 5, 9, 6.5]);
  // a battle's trace: about the mark's own middle (eight px over its tile's), as far as its blades and their halo reach
  const trace = mark({ id: 'trace:2,0,20', kind: 'trace', own: true, faction: null, place: AT(20), bell: BELL - 2, age: 0 }, 'far:trace'), c20 = placePoint(AT(20));
  assert.deepEqual(square(boxOf(trace, 'far:trace')), disc(c20.x, c20.y - 8 * k, (8 + 2.5) * k));
  const blades = trace.g.calls.filter(c => c.op === 'moveTo' || c.op === 'lineTo').map(c => ({ x: c.a[0], y: c.a[1] })), tb = boxOf(trace, 'far:trace');
  assert.ok(blades.length >= 4 && blades.every(q => q.x >= tb.x && q.x <= tb.x + tb.w && q.y >= tb.y && q.y <= tb.y + tb.h), 'its blades lie in the box');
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
  // what is no such mark has no box: a border, a flag (its box is taken where it is laid), a mark with no place
  assert.deepEqual(farMarkBoxes([{ id: 'border:2', part: 'far:border' }, { id: 'f', part: 'far:host', x: 1, y: 2 }, { id: 't', part: 'far:trace' }, { id: 'w', part: 'far:words', text: 'x' }, null], zoom), []);
  assert.deepEqual([farMarkBoxes(null, zoom), farMarkBoxes([{ id: 's', part: 'far:seal', x: 1, y: 2 }], 0)], [[], []]);

  // ---- the words are laid clear of them
  const B = placePoint({ p: 3, q: 0 }), seen = flat(B, zoom), land = borderActor(2, 0, 0, ['3,0']);
  const onScreen = b => { const s = seen(b.x, b.y); return { x: s.x, y: s.y, w: b.w * zoom, h: b.h * zoom }; };
  const laid = (cast, more = {}) => {
    const ground = recorder(), drawn = [], g = recorder();
    paintAfar(ground, st, cast, { drawn });
    const marks = farMarkBoxes(drawn, zoom), pass = createLabelPass({ zoom, screen: seen, bounds: PIC });
    const n = paintFarWords(g, cast, { zoom, lod: 'province', drawn, pass, seen, size: PIC, faction: 0, borders: new Set(['border:2']), marks, ...more });
    return { g, drawn, n, marks, pass };
  };
  // a tile right under the middle of the land's Province: a battle's trace on it lies where the land's words are asked
  const under = Array.from({ length: PROVINCE_TILES }, (_, tile) => ({ tile, at: placePoint({ p: 3, q: 0, tile }) })).map(t => ({ ...t, dx: (t.at.x - B.x) * zoom, dy: (t.at.y - B.y) * zoom }))
    .filter(t => Math.abs(t.dx) <= 20 && t.dy >= 22 + 8 && t.dy <= 22 + 21.5 + 8).sort((a, b) => a.dy - b.dy)[0];
  assert.ok(under, 'a tile whose trace lies on the place under the Province\'s middle');
  const fought = { id: `trace:3,0,${under.tile}`, kind: 'trace', own: false, faction: null, place: { p: 3, q: 0, tile: under.tile }, bell: BELL - 2, age: 0 };
  const withTrace = laid([land, fought]), mb = onScreen(oneOf(withTrace.marks, 'far:trace'));
  assert.ok(hitsBox(mb, { x: 600 - 50, y: 400 + 22, w: 100, h: 21.5 }), '(the trace lies on the place the words are asked at)');
  assert.equal(withTrace.n, 1);
  assert.ok(!hitsBox(onScreen(plates(withTrace.g)[0]), mb), 'the land\'s words stand clear of the trace');
  // (without the boxes handed over they lie on it — as they did)
  const covered = (() => { const g = recorder(); paintFarWords(g, [land, fought], { zoom, lod: 'province', pass: createLabelPass({ zoom, screen: seen, bounds: PIC }), seen, size: PIC, faction: 0, borders: new Set(['border:2']) }); return onScreen(plates(g)[0]); })();
  assert.ok(hitsBox(covered, mb));
  // the same with a departure's badge there: its own line stands over the badge, where it is asked — its own badge
  // does not push it away —, and the land's words are clear of the badge
  const dep = { id: 'seal:5', kind: 'seal', own: false, faction: 2, place: { p: 3, q: 0, tile: under.tile }, troops: 900000, arriveBell: BELL + 2, due: false };
  const withBadge = laid([land, dep]), badge = onScreen(oneOf(withBadge.marks, 'far:seal'));
  assert.deepEqual(withBadge.drawn.filter(d => d.part === 'far:tag' || d.part === 'far:words').map(d => d.part), ['far:tag', 'far:words']);
  assert.deepEqual(texts(withBadge.g)[0], { text: sealText(dep), ...wordsAt({ x: under.at.x, y: under.at.y - RADIUS * 0.5 }, -(13 + 21.5), k) });
  for (const p of plates(withBadge.g)) assert.ok(!hitsBox(onScreen(p), badge), 'no plate on the badge');
  // two hosts that left one tile near the picture's top: the second line has no place over the first (the picture
  // would cut it) — and it is not put on the badge: it is left out
  const top = { x: under.at.x, y: under.at.y - RADIUS * 0.5 + (PIC.h / 2 - 40) / zoom }, topSeen = flat(top, zoom);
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
