// The living map's seals after the first independent review (2026-11-21, its five points; mended 2026-11-22):
//   living/seal.mjs    another nation's seal is that nation's own wax with its sigil, never one red for all
//   living/rings.mjs   the ring of the viewer's own wait: one ring, gold on a keyline, laid on the ground (for a
//                      day it was painted in two halves on two canvases — the review of that change, 2026-11-22)
//   living/words.mjs   the lines beside a seal and under a waiting host: shorter, the turn not last, no bare
//                      「到着」 on a seal that lies where its host LEFT, no bare 「開封…」 under the viewer's own host,
//                      and never a place but in the caption of an opening that is given one
// None of the three reads the page's state or its translator (words.mjs is handed one); seal.mjs and this file read
// the palette's colours (palette.mjs, which reads nothing). What the painters and the moments do with these three —
// living/paint.mjs, living/moments.mjs, which read the page — is held by web-frontier-living-opening.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as RINGS from '../../permutation-server/web/frontier/living/rings.mjs';
import { WAIT_RING, ringArcs } from '../../permutation-server/web/frontier/living/rings.mjs';
import { SEAL_KEY, SEAL_LIFT, SEAL_SIGILS, SIGIL_FROM, isNation, paintSeal, sealShards, sealWax, sigilPath, tone } from '../../permutation-server/web/frontier/living/seal.mjs';
import { dueLine, hostHead, landedLine, openedLine, roadLine, soonestLine, waitLine } from '../../permutation-server/web/frontier/living/words.mjs';
import { NATION_DARK, NATION_FILL, NATION_INK, NATION_ON, contrast } from '../../permutation-server/web/frontier/palette.mjs';

const NATIONS = [0, 1, 2, 3, 4, 5];
/**
 * A context that keeps what was drawn: every call by name (`[name, ...args]`), every colour it was given, and every
 * thing set on it, in its turn among the calls, as `['=name', value]` (a gradient as 'gradient'). Its `globalAlpha`
 * begins at 1, as a canvas's does.
 */
function recorder() {
  const calls = [], colours = [], stops = [];
  const g = new Proxy({ calls, colours, stops, globalAlpha: 1 }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createRadialGradient') return (...a) => { calls.push([k, ...a]); return { addColorStop: (at, c) => stops.push(c) }; };
      return typeof k === 'string' ? (...a) => { calls.push([k, ...a]); } : undefined;
    },
    set(t, k, v) {
      if (k === 'fillStyle' || k === 'strokeStyle') colours.push(typeof v === 'string' ? v : 'gradient');
      calls.push([`=${String(k)}`, typeof v === 'object' && v !== null ? 'gradient' : v]);
      t[k] = v;
      return true;
    },
  });
  return g;
}
const count = (g, name) => g.calls.filter(c => c[0] === name).length;

// ------------------------------------------------------------------ the wax
test('each nation\'s seal is its own wax: the colour of its banners, its sigil in a colour that reads on it', () => {
  for (const f of NATIONS) {
    const w = sealWax(f);
    assert.equal(w.nation, f);
    assert.equal(w.mid, NATION_FILL[f], 'the wax is the nation\'s own colour');
    assert.equal(w.lo, NATION_DARK[f]);
    assert.equal(w.edge, NATION_INK[f]);
    assert.equal(w.mark, NATION_ON[f]);
    assert.ok(contrast(w.mark, w.mid) >= 4.5, `nation ${f}: the sigil reads on the wax (${contrast(w.mark, w.mid).toFixed(2)}:1)`);
    assert.equal(w.sigil, SEAL_SIGILS[f]);
    assert.deepEqual(sealShards(f), [w.lo, w.mid, w.hi], 'what flies when it breaks is that wax');
  }
  assert.equal(new Set(NATIONS.map(f => sealWax(f).mid)).size, 6, 'six waxes');
  assert.equal(new Set(NATIONS.map(f => sealWax(f).sigil)).size, 6, 'six sigils: a nation is never told by colour alone');
  assert.deepEqual([...SEAL_SIGILS], ['circle', 'triangle', 'square', 'diamond', 'cross', 'hexagon'], 'the board\'s own shapes (map/layers.mjs SIGILS)');
  // the light of a wax is that wax a third toward white, its wet highlight nearly three quarters toward white — and
  // the light is LIGHTER than the wax, the wax lighter than its shade (how light a colour is: the share of light it
  // gives back, by the usual weights of red, green and blue. The fifth check, 2026-11-23, made the light of every
  // wax darker than its shade, and the comparison with the wax's own list of colours noticed nothing)
  const light = hex => { const n = parseInt(hex.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
  for (const f of NATIONS) {
    const w = sealWax(f);
    assert.deepEqual([w.hi, w.shine], [tone(NATION_FILL[f], 0.36), tone(NATION_FILL[f], 0.72)], `nation ${f}`);
    assert.ok(light(w.shine) > light(w.hi) && light(w.hi) > light(w.mid) && light(w.mid) > light(w.lo), `nation ${f}: highlight, light, wax, shade — each darker than the one before (${[w.shine, w.hi, w.mid, w.lo].map(c => light(c).toFixed(0))})`);
  }
});

test('what is not a nation has grey wax and a ring, and never a nation\'s colour', () => {
  for (const f of [null, undefined, 6, -1, 1.5, '2']) {
    const w = sealWax(f);
    assert.equal(w.nation, null);
    assert.equal(w.sigil, 'ring');
    assert.ok(!NATION_FILL.includes(w.mid));
  }
  // its wax is grey — its red, green and blue within a few steps of each other —, its mark ivory, and each of them a
  // colour (#rrggbb) and none of them a nation's (until 2026-12-06 only the wax's middle was held: a mark or a shade
  // of no colour at all passed)
  const w = sealWax(null), nations = [...NATION_FILL, ...NATION_DARK, ...NATION_INK, ...NATION_ON];
  for (const [k, c] of Object.entries({ mid: w.mid, hi: w.hi, lo: w.lo, edge: w.edge, shine: w.shine, mark: w.mark })) {
    assert.match(c, /^#[0-9a-f]{6}$/, `${k}: ${c}`);
    assert.ok(!nations.includes(c), `${k} is no nation's: ${c}`);
    const n = parseInt(c.slice(1), 16), rgb = [n >> 16, (n >> 8) & 255, n & 255];
    if (k !== 'mark') assert.ok(Math.max(...rgb) - Math.min(...rgb) <= 12, `${k} is grey: ${c}`);
  }
});

test('tone: toward white, toward black, clamped', () => {
  assert.equal(tone('#808080', 0), '#808080');
  assert.equal(tone('#000000', 1), '#ffffff');
  assert.equal(tone('#ffffff', -1), '#000000');
  assert.equal(tone('#cc303b', 0.5), '#e6989d');
  assert.equal(tone('#cc303b', -0.5), '#66181e');
});

test('the sigils\' paths: a circle, three corners, four, four, twelve, six; the ring of no nation is not filled', () => {
  const corners = shape => { const g = recorder(); const filled = sigilPath(g, shape, 10); return { filled, arc: count(g, 'arc'), pts: count(g, 'moveTo') + count(g, 'lineTo') }; };
  assert.deepEqual(corners('circle'), { filled: true, arc: 1, pts: 0 });
  assert.deepEqual(corners('triangle'), { filled: true, arc: 0, pts: 3 });
  assert.deepEqual(corners('square'), { filled: true, arc: 0, pts: 4 });
  assert.deepEqual(corners('diamond'), { filled: true, arc: 0, pts: 4 });
  assert.deepEqual(corners('cross'), { filled: true, arc: 0, pts: 12 });
  assert.deepEqual(corners('hexagon'), { filled: true, arc: 0, pts: 6 });
  assert.deepEqual(corners('ring'), { filled: false, arc: 1, pts: 0 });
  // the square stands on its side, not on its corner (as the board draws it): its corners are at ±0.62 r · √2 … along the axes' diagonals
  const g = recorder(); sigilPath(g, 'square', 10);
  const xs = g.calls.filter(c => c[0] === 'moveTo' || c[0] === 'lineTo').map(c => [Math.round(Math.abs(c[1]) * 100) / 100, Math.round(Math.abs(c[2]) * 100) / 100]);
  assert.ok(xs.every(([x, y]) => x === 6.2 && y === 6.2), JSON.stringify(xs));
  // which way each stands, as on the nations' banners (y grows downward): the triangle on its base with its point
  // UP, the diamond and the hexagon with a corner up, the cross upright (the fifth check, 2026-11-23, stood the
  // triangle on its point, and a count of corners noticed nothing)
  const cornersOf = shape => { const c = recorder(); sigilPath(c, shape, 10); return c.calls.filter(x => x[0] === 'moveTo' || x[0] === 'lineTo').map(x => [+x[1].toFixed(2), +x[2].toFixed(2)]); };
  assert.deepEqual(cornersOf('triangle'), [[0, -10], [8.66, 5], [-8.66, 5]], 'its point up, its base below');
  assert.deepEqual(cornersOf('diamond'), [[0, -10], [10, 0], [0, 10], [-10, 0]]);
  assert.deepEqual(cornersOf('hexagon'), [[0, -10], [8.66, -5], [8.66, 5], [0, 10], [-8.66, 5], [-8.66, -5]]);
  assert.deepEqual(cornersOf('cross'), [[-3.8, -10], [3.8, -10], [3.8, -3.8], [10, -3.8], [10, 3.8], [3.8, 3.8], [3.8, 10], [-3.8, 10], [-3.8, 3.8], [-10, 3.8], [-10, -3.8], [-3.8, -3.8]]);
  // the square's corners by their signs too, each in its own quarter: a check of how far out they lie (above) passed a
  // "square" whose four corners lay two and two on one diagonal — a line, filled as nothing (the rewrites of
  // 2026-12-06: `(x + y)` for `(x - y)` was not noticed)
  assert.deepEqual(cornersOf('square'), [[6.2, -6.2], [6.2, 6.2], [-6.2, 6.2], [-6.2, -6.2]]);
  // each a path of its own, laid from its first corner round to it again: a new path, a move to the first corner,
  // a line to each of the others, closed — not a line from wherever the context's pen was (a missing `beginPath`
  // filled the pressed ring's arc with the sigil's shade), nor moves alone (corners kept and `moveTo`, `lineTo`
  // swapped: nothing filled). The circle and the ring of no nation: one whole circle about the middle, 0.9 of the reach
  const opsOf = shape => { const c = recorder(); sigilPath(c, shape, 10); return c.calls.map(x => x[0]); };
  for (const [shape, n] of [['triangle', 3], ['square', 4], ['diamond', 4], ['cross', 12], ['hexagon', 6]]) {
    assert.deepEqual(opsOf(shape), ['beginPath', 'moveTo', ...Array(n - 1).fill('lineTo'), 'closePath'], shape);
  }
  const same = (a, b) => Math.abs(a - b) < 1e-9;
  for (const shape of ['circle', 'ring']) {
    const c = recorder(); sigilPath(c, shape, 10);
    assert.deepEqual(c.calls.map(x => x[0]), ['beginPath', 'arc'], shape);
    const [, x, y, r, a0, a1] = c.calls[1];
    assert.ok(same(x, 0) && same(y, 0) && same(r, 9) && same(a0, 0) && same(a1, 2 * Math.PI), `${shape}: a whole circle about the middle (${c.calls[1].slice(1)})`);
  }
});

test('the painted seal: the nation\'s wax and its sigil; an opened one in two halves; a small one without the sigil; nothing for nothing', () => {
  for (const f of NATIONS) {
    const g = recorder(), w = sealWax(f);
    assert.equal(paintSeal(g, 100, 50, 13.5, { faction: f }), true);
    assert.deepEqual(g.stops, [w.hi, w.mid, w.lo], 'the body is that wax, light to shade');
    assert.ok(g.colours.includes(w.mark), 'the sigil is pressed in it');
    // (a seal lies over the village its host left, whose roofs are the colour of its wax: a dark line round it,
    // drawn before the wax, twice as wide as it reaches beyond the wax — and never thinner than SEAL_KEY.px screen px)
    assert.equal(g.colours.indexOf(SEAL_KEY.colour) >= 0 && g.colours.indexOf(SEAL_KEY.colour) < g.colours.indexOf('gradient'), true, 'a dark keyline, under the wax');
    assert.equal(count(g, 'clip'), 0, 'a whole seal is one piece');
    assert.deepEqual(g.calls.find(c => c[0] === 'translate').slice(1), [100, 50]);
  }
  // how LARGE the sigil is pressed: it reaches 0.36 of the seal's radius — 4.9 px in a seal 27 px across —, its
  // shade a hair below it and then the mark itself, the same shape twice. A speck in the wax is no sigil: whose seal
  // it is could then be told by its colour alone (the re-check of the fifth check, 2026-11-23: only the mark's
  // colour was read)
  const pressed = f => { const c = recorder(); paintSeal(c, 0, 0, 13.5, { faction: f }); return c.calls; };
  // (the corners of what is pressed in the wax: a seal's own outline is scalloped at 0.86 of its radius and more)
  const cornersIn = f => pressed(f).filter(c => (c[0] === 'moveTo' || c[0] === 'lineTo') && Math.hypot(c[1], c[2]) < 13.5 * 0.6).map(c => [+c[1].toFixed(3), +c[2].toFixed(3)]);
  const triangle = [[0, -4.86], [4.209, 2.43], [-4.209, 2.43]];
  assert.deepEqual(cornersIn(1), [...triangle, ...triangle], 'the triangle: its shade, then the mark, each reaching 4.86 px');
  assert.deepEqual(cornersIn(3), [[0, -4.86], [4.86, 0], [0, 4.86], [-4.86, 0], [0, -4.86], [4.86, 0], [0, 4.86], [-4.86, 0]], 'the diamond');
  assert.deepEqual([cornersIn(2).length, cornersIn(4).length, cornersIn(5).length, Math.max(...cornersIn(5).map(([x, y]) => Math.hypot(x, y))).toFixed(2)], [8, 24, 12, '4.86'], 'the square, the cross, the hexagon: each twice');
  // (the circle of nation 0: two discs of 0.9 of that reach, beside the pressed ring's two arcs and the highlight)
  assert.deepEqual(pressed(0).filter(c => c[0] === 'arc' && Math.abs(c[3] - 13.5 * 0.36 * 0.9) < 1e-9).length, 2, 'the circle: its shade, then the mark');
  const split = recorder();
  paintSeal(split, 0, 0, 10.5, { faction: 2, split: 0.36 });
  assert.equal(count(split, 'clip'), 2, 'an opened seal lies in two halves');
  assert.equal(split.stops.length, 6, 'each half is the whole seal\'s wax');
  // the halves lie APART: each is moved away from the break by half the seal's radius times how far it has split,
  // sinks a little, and falls outward by half a radian times the same (the fifth check, 2026-11-23, left the two
  // halves together — an opened seal that looks shut —, and a count of two halves noticed nothing)
  const halves = (r, how) => { const c = recorder(); paintSeal(c, 0, 0, r, { faction: 2, split: how, crest: false }); return { moves: c.calls.filter(x => x[0] === 'translate').slice(1).map(x => [+x[1].toFixed(6), +x[2].toFixed(6)]), turns: c.calls.filter(x => x[0] === 'rotate').slice(1).map(x => +x[1].toFixed(6)) }; };
  assert.deepEqual(halves(10.5, 0.36), { moves: [[-1.89, 0.40824], [1.89, 0.40824]], turns: [-0.18, 0.18] }, 'as an opened seal lies on its tile: 1.9 px to either side of the break');
  assert.deepEqual(halves(20, 1), { moves: [[-10, 6], [10, 6]], turns: [-0.5, 0.5] }, 'fallen wholly apart: half its radius to either side');
  assert.deepEqual(halves(20, 0), { moves: [], turns: [] }, 'a seal that is shut is not moved apart at all');
  // too small for its sigil: said outright, or by the size it is on screen
  const bare = recorder(); paintSeal(bare, 0, 0, 6, { faction: 2, crest: false });
  assert.ok(!bare.colours.includes(sealWax(2).mark));
  const small = recorder(); paintSeal(small, 0, 0, 6 * 0.5, { faction: 2, px: 0.5 });   // 6 screen px of radius
  assert.ok(6 < SIGIL_FROM && !small.colours.includes(sealWax(2).mark), 'below SIGIL_FROM screen px the wax alone says whose it is');
  const large = recorder(); paintSeal(large, 0, 0, 10 * 0.5, { faction: 2, px: 0.5 });   // 10 screen px
  assert.ok(large.colours.includes(sealWax(2).mark));
  // nothing is drawn of a seal that is not there
  for (const o of [{ r: 0 }, { r: -3 }, { r: 10, alpha: 0 }]) { const g = recorder(); assert.equal(paintSeal(g, 0, 0, o.r, { faction: 0, alpha: o.alpha ?? 1 }), false); assert.equal(g.calls.length, 0); }
  assert.equal(SEAL_LIFT, 0.55, 'as high over its tile as the page\'s own seal breaks (fx/pieces.mjs unseal)');
  // the keyline's width: of the seal's radius, and at the least SEAL_KEY.px screen px where the painter knows a screen px
  const widths = (r, px) => { const g = recorder(); let w = null; const p = new Proxy(g, { set(t, k, v) { if (k === 'lineWidth' && w === null) w = v; t[k] = v; return true; } }); paintSeal(p, 0, 0, r, { faction: 1, px }); return w / 2; };
  assert.ok(Math.abs(widths(20, 1) - 20 * SEAL_KEY.share) < 1e-9, 'a large seal: a share of its radius');
  assert.equal(widths(5, 1), SEAL_KEY.px, 'a small one: never thinner than that on screen');
  assert.ok(SEAL_KEY.px >= 1.2 && SEAL_KEY.share > 0.08);
  // (the line as the owner was shown it, 2026-11-22: dark, 0.13 of the seal's radius beyond the wax — 1.8 screen px
  // round a seal whose turn has come —, and a px and a half at the least. Until 2026-11-23 only what follows from
  // these numbers was held, not the numbers: a line more than twice as wide, and a white one, passed)
  assert.deepEqual({ ...SEAL_KEY }, { colour: 'rgba(23,16,6,.92)', share: 0.13, px: 1.5 });
  assert.ok(Object.isFrozen(SEAL_KEY));
  assert.ok(Math.abs(widths(13.5, 1) - 1.755) < 1e-9, 'round a seal 27 px across: 1.755 px beyond the wax');
});

/** The colour `hex` at opacity `a`, as the seal's painter writes it. */
const rgbaOf = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
/** What a painter does to a context that stays done after it: what it sets, and how it moves, turns and cuts it. */
const KEPT = Object.freeze(['translate', 'scale', 'rotate', 'transform', 'setTransform', 'resetTransform', 'clip', 'setLineDash']);
/** That `calls` give the context back as they found it: every `save` has its `restore`, and nothing is set, moved, turned or cut outside them. */
function givenBack(calls, at) {
  let depth = 0;
  for (const [op] of calls) {
    if (op === 'save') depth++;
    else if (op === 'restore') { depth--; assert.ok(depth >= 0, `a restore with no save: ${at}`); }
    else if (op.startsWith('=') || KEPT.includes(op)) assert.ok(depth > 0, `${op} outside a save: ${at}`);
  }
  assert.equal(depth, 0, `every save has its restore: ${at}`);
}

test('a painted seal gives the context back as it found it; it fades with what it is painted in, and its squash is its own', () => {
  // (the board's painters lay a seal among everything else they paint: a seal that left the context moved, turned, cut
  // or faded moved, turned, cut or faded all that came after it. Until 2026-12-06 nothing held this: a seal with
  // any one of its saves or restores taken out passed every test — the rewrites of that day)
  const LOOKS = [
    ['whole', { faction: 1 }], ['of no nation', { faction: null }], ['opened', { faction: 2, split: 0.36 }], ['fallen apart', { faction: 4, split: 1 }],
    ['without its sigil', { faction: 3, crest: false }], ['too small for its sigil', { faction: 0, px: 2 }], ['fading', { faction: 5, alpha: 0.4 }],
    ['shivering', { faction: 2, sx: 1.06, sy: 1 }],
  ];
  for (const [what, o] of LOOKS) { const g = recorder(); assert.equal(paintSeal(g, 30, 40, 10, o), true, what); givenBack(g.calls, what); }
  // how clear it is: what it is painted in times its own — a seal that fades in a moment that fades fades with it
  // (the opening's seal, living/moments.mjs) —, set inside its own save
  const fading = recorder();
  fading.globalAlpha = 0.5;
  const from = fading.calls.length;
  paintSeal(fading, 30, 40, 10, { faction: 5, alpha: 0.4 });
  assert.equal(fading.calls[from][0], 'save');
  assert.deepEqual(fading.calls.slice(from).filter(c => c[0] === '=globalAlpha').map(c => +c[1].toFixed(9)), [0.2]);
  // its squash — the shiver of a seal whose turn has come, the swell of one that breaks — is laid on the seal alone
  const shiver = recorder();
  paintSeal(shiver, 30, 40, 10, { faction: 2, sx: 1.06, sy: 0.9 });
  assert.deepEqual(shiver.calls.filter(c => c[0] === 'scale').map(c => c.slice(1)), [[1.06, 0.9]]);
});

test('the seal as the owner was shown it: its shadow, its keyline, its wax, its edge, its pressed ring, its sigil pressed a hair deep, its wet highlight — in that order and by those measures', () => {
  // (as it was tried on the sample world and shown, 2026-11-22. Until 2026-12-06 its colours, its keyline and its
  // sigil's corners were held, and a seal with no pressed ring, no highlight or no shadow, a sigil drawn as an outline,
  // a body of no points, or halves cut on the wrong sides of the break passed — the rewrites of that day)
  const r = 13.5, f = 1, w = sealWax(f), TAU = 2 * Math.PI, n6 = v => (typeof v === 'number' ? +v.toFixed(6) : v);
  const look = g => g.calls.filter(c => c[0] !== 'moveTo' && c[0] !== 'lineTo').map(c => c.map(n6));
  const g = recorder();
  paintSeal(g, 0, 0, r, { faction: f, px: 1 });
  assert.deepEqual(look(g), [
    ['save'], ['translate', 0, 0], ['=globalAlpha', 1],
    // its shadow on the ground
    ['=fillStyle', 'rgba(12,22,20,.35)'], ['beginPath'], ['ellipse', r * 0.06, r * 0.12, r * 1.02, r * 0.98, 0, 0, TAU], ['fill'],
    // pressed a little askew
    ['scale', 1, 1], ['rotate', -0.14],
    // its scalloped body: the dark keyline outside it, then the wax, light to shade, then its edge
    ['beginPath'], ['closePath'], ['=strokeStyle', SEAL_KEY.colour], ['=lineWidth', r * SEAL_KEY.share * 2], ['=lineJoin', 'round'], ['stroke'],
    ['createRadialGradient', -r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.05], ['=fillStyle', 'gradient'], ['fill'],
    ['=strokeStyle', rgbaOf(w.edge, 0.9)], ['=lineWidth', r * 0.08], ['=lineJoin', 'round'], ['stroke'],
    // the pressed ring: dark below, light above
    ['=lineWidth', r * 0.06], ['=strokeStyle', rgbaOf(w.edge, 0.6)], ['beginPath'], ['arc', 0, r * 0.02, r * 0.68, 0, TAU], ['stroke'],
    ['=strokeStyle', rgbaOf(w.shine, 0.6)], ['beginPath'], ['arc', 0, -r * 0.02, r * 0.68, Math.PI * 1.05, Math.PI * 1.95], ['stroke'],
    // the sigil: its shade a hair below it, then the mark itself — both filled
    ['save'], ['translate', 0, r * 0.04], ['beginPath'], ['closePath'], ['=fillStyle', rgbaOf(w.edge, 0.5)], ['fill'], ['restore'],
    ['beginPath'], ['closePath'], ['=fillStyle', w.mark], ['fill'],
    // a wet highlight
    ['=strokeStyle', rgbaOf(w.shine, 0.55)], ['=lineWidth', r * 0.05], ['=lineCap', 'round'], ['beginPath'], ['arc', 0, 0, r * 0.82, Math.PI * 1.12, Math.PI * 1.42], ['stroke'],
    ['restore'],
  ].map(c => c.map(n6)));
  // of no nation: its ring is pressed in it as a line, its shade and its mark — a filled ring is nation 0's circle
  const none = recorder(), p = sealWax(null), rs = r * 0.36;
  paintSeal(none, 0, 0, r, { faction: null, px: 1 });
  const deep = none.calls.findIndex(c => c[0] === 'translate' && c[2] !== 0);
  assert.deepEqual(none.calls.slice(deep - 1, deep + 12).map(c => c.map(n6)), [
    ['save'], ['translate', 0, r * 0.04], ['beginPath'], ['arc', 0, 0, rs * 0.9, 0, TAU], ['=strokeStyle', rgbaOf(p.edge, 0.5)], ['=lineWidth', rs * 0.36], ['stroke'], ['restore'],
    ['beginPath'], ['arc', 0, 0, rs * 0.9, 0, TAU], ['=strokeStyle', p.mark], ['=lineWidth', rs * 0.36], ['stroke'],
  ].map(c => c.map(n6)));
  // its body's outline: fourteen scallops from its right-hand point round once to it again — 57 points, each at its
  // angle, at the whole radius, 0.93 of it, 0.86 of it, 0.93 of it and so on —, a move to the first, a line to each other, closed
  const bare = recorder();
  paintSeal(bare, 0, 0, r, { faction: f, crest: false });
  const outline = bare.calls.filter(c => c[0] === 'moveTo' || c[0] === 'lineTo');
  assert.deepEqual(outline.map(c => c[0]), ['moveTo', ...Array(56).fill('lineTo')]);
  outline.forEach((c, i) => {
    const a = (i / 56) * TAU, k = [1, 0.93, 0.86, 0.93][i % 4];
    assert.ok(Math.abs(c[1] - Math.cos(a) * r * k) < 1e-9 && Math.abs(c[2] - Math.sin(a) * r * k) < 1e-9, `point ${i}: ${c.slice(1)}`);
  });
  assert.equal(bare.calls[bare.calls.indexOf(outline[56]) + 1][0], 'closePath');
  // opened: each half is cut on its own side of the break, and by it alone — the left half to the left of it, the
  // right to the right —, the side it is moved to (two halves cut on the wrong sides lie across each other: an opened
  // seal that looks shut)
  const opened = recorder();
  paintSeal(opened, 0, 0, r, { faction: f, split: 0.36, px: 1 });
  assert.deepEqual(opened.calls.filter(c => c[0] === 'rect').map(c => c.slice(1).map(n6)), [[-r * 1.4, -r * 1.4, r * 1.4, r * 2.8], [0, -r * 1.4, r * 1.4, r * 2.8]].map(c => c.map(n6)));
  assert.deepEqual(opened.calls.filter(c => c[0] === 'translate' && c[1] !== 0).map(c => (c[1] < 0 ? 'left' : 'right')), ['left', 'right'], 'the left half moved left, the right half right (the seal itself lies at 0, and its sigil is moved only down)');
  // (2026-12-06: and by that side alone: what each half is clipped to is its rect, in a path begun afresh. The
  // rewriting tool took away the fresh path the rect is made in — the first half was then clipped to the seal's
  // shadow and its side together, the second to the first half's last line and its side: two whole seals, one over
  // the other — with no check here seeing it)
  const names = opened.calls.map(c => c[0]);
  const clippedTo = names.flatMap((n, i) => (n === 'clip' ? [names.slice(names.lastIndexOf('beginPath', i) + 1, i)] : []));
  assert.deepEqual(clippedTo, [['rect'], ['rect']], 'each half is clipped to its own side alone');
});

test('the sigil is pressed from SIGIL_FROM screen px of radius — at that size itself too —, and at any size where no screen px is told; a seal of any size is laid', () => {
  const marked = (r, o) => { const g = recorder(); assert.equal(paintSeal(g, 0, 0, r, { faction: 2, ...o }), true, `a seal of radius ${r}`); return g.colours.includes(sealWax(2).mark); };
  assert.equal(marked(SIGIL_FROM * 0.5, { px: 0.5 }), true, 'SIGIL_FROM screen px itself: with its sigil');
  assert.equal(marked(SIGIL_FROM * 0.5 * 0.999, { px: 0.5 }), false, 'a hair less: the wax alone');
  for (const r of [0.4, 3, 6.9]) assert.equal(marked(r, {}), true, `no screen px told, radius ${r}: the sigil is left out only when that is asked`);
  assert.equal(marked(6.9, { crest: false }), false);
});

// ------------------------------------------------------------------ the ring of a wait
const near = (a, b) => Math.abs(a - b) < 1e-9;
const TOP = -Math.PI / 2, WHOLE = 2 * Math.PI;

test('the ring fills clockwise from its top: what is filled and what is to come are one ring, end to end', () => {
  for (const s of [0.01, 0.1, 0.25, 0.3, 0.5, 0.74, 0.75, 0.76, 0.99]) {
    const { done, track, head } = ringArcs(s);
    assert.ok(near(done[0], TOP), `share ${s}: it begins at the top`);
    assert.ok(near(done[1] - done[0], WHOLE * s), `share ${s}: the filled part`);
    assert.ok(near(track[0], done[1]) && near(track[1], TOP + WHOLE), `share ${s}: what is to come runs on from it, round to the top`);
    assert.ok(near(head, done[1]), `share ${s}: its round end is where the filling has got to`);
  }
  // by its quarters (the canvas's own angles: 0 the right-hand point, π/2 the point nearest the viewer, π the left)
  assert.ok(near(ringArcs(0.25).head, 0) && near(ringArcs(0.5).head, Math.PI / 2) && near(ringArcs(0.75).head, Math.PI));
  // and evenly, through the whole of the wait: every thousandth of it is the same share of the ring — no stretch of
  // the wait runs ahead of the clock, or stands (the independent check of 2026-11-23, in the afternoon, put a kink
  // between a half and six tenths, and nothing noticed)
  for (let i = 1; i < 1000; i++) {
    const s = i / 1000, { done, track, head } = ringArcs(s);
    assert.ok(done && track && head !== null, `share ${s}: it has its filling, its track and its end`);
    assert.ok(near(done[0], TOP) && near(done[1], TOP + WHOLE * s), `share ${s}: filled from the top to exactly its share`);
    assert.ok(near(track[0], TOP + WHOLE * s) && near(track[1], TOP + WHOLE) && near(head, TOP + WHOLE * s), `share ${s}`);
  }
});

test('an empty ring is all track, a whole ring all filled, and neither has an end to show; what is no share is none, more than the whole is the whole', () => {
  assert.deepEqual(ringArcs(0), { done: null, track: [TOP, TOP + WHOLE], head: null });
  assert.deepEqual(ringArcs(1), { done: [TOP, TOP + WHOLE], track: null, head: null });
  for (const none of [-2, NaN, undefined, null, 'x']) assert.deepEqual(ringArcs(none), ringArcs(0));
  assert.deepEqual(ringArcs(7), ringArcs(1));
  // a ring is whole only when its wait is, and empty only when it has not begun: a ten-thousandth short of either
  // it still has its track, its filling and its end (the painter beats a ring whose share is 1, and no other: a ring
  // that lost its track sooner would stand whole and still)
  for (const s of [1e-4, 1e-5, 1 - 1e-4, 1 - 1e-5]) { const { done, track, head } = ringArcs(s); assert.ok(done && track && head !== null, `share ${s}: neither empty nor whole`); }
});

test('the ring is well clear of the page\'s own ring round an own host\'s base: gold on a keyline wider than the gold, and no core', () => {
  // (the page's ring round the base of an own host's miniature: 0.34 of the figure's height — people/minis.mjs
  // miniBaseR × 1.18; a wait's ring is twice as wide and more, and is not taken for it)
  assert.ok(WAIT_RING.reach >= 0.34 * 2);
  assert.ok(WAIT_RING.key >= WAIT_RING.gold + 2 && WAIT_RING.gold >= 3, 'a gold line of three screen px and more, a dark px on either side');
  assert.equal(WAIT_RING.core, undefined, 'no ivory core: in a line this narrow it turned the gold to cream');
  // (the ring as the owner was shown it, 2026-11-23: its reach of the figure's height, its three lines and the
  // dashes of its track in screen px. A line three times as wide passed every test until these were held)
  assert.deepEqual({ ...WAIT_RING }, { reach: 0.74, key: 5.6, gold: 3.4, track: 2.2, dash: 4 });
  assert.ok(Object.isFrozen(WAIT_RING));
});

test('the ring is one piece: nothing here cuts it in halves for two canvases, nor makes room for it among the map\'s words', () => {
  // (2026-11-22 it was painted in two halves, the near one on the canvas of the map's words: it crossed the host's
  // own flag and was missing at the picture's top edge. What made that possible is gone, not only unused)
  assert.deepEqual(Object.keys(RINGS).sort(), ['WAIT_RING', 'ringArcs']);
});

test('a nation is a whole number from 0 to 5: what a record without a nation gives is none — and is never named as one', () => {
  for (const f of [0, 1, 2, 3, 4, 5]) assert.equal(isNation(f), true);
  // (`null >= 0` is true: a check without the whole-number test called such a host by the name of nation "null")
  for (const f of [null, undefined, NaN, -1, 6, 2.5, '2', true, {}]) assert.equal(isNation(f), false, String(f));
  assert.equal(sealWax(null).nation, null);
});

// ------------------------------------------------------------------ the lines
/** The page's translator stood in for by one that says the Japanese as it is written, and plain numbers. */
const SAY = { L: (s, ...v) => s.reduce((out, part, i) => out + part + (i < v.length ? String(v[i]) : ''), ''), num: n => String(n) };
/** How wide a line is, in the width of a full-width character (a Latin letter, a digit, a space: half). */
const ems = text => [...text].reduce((n, ch) => n + (ch.charCodeAt(0) < 0x2000 ? 0.5 : 1), 0);
const CINDER = { who: 'シンダー', n: 900 };

test('a host is said by whose it is and how many', () => {
  assert.equal(hostHead(SAY, CINDER), 'シンダー 900');
  assert.equal(hostHead(SAY, { who: 'シンダー', n: 0 }), 'シンダーの軍勢');
  assert.equal(hostHead(SAY, { who: null, n: 900 }), '900 の軍勢');
  assert.equal(hostHead(SAY, {}), 'ある軍勢');
});

test('a count is said when there is one — a host of one too —, never when there is none, and never when none is given', () => {
  // (no line makes up a number: a record that gives no count says none. Until 2026-12-06 a host of one was held
  // nowhere, nor a line given no count: a count of one dropped, or one made up where none was given, passed)
  assert.equal(hostHead(SAY, { who: 'シンダー', n: 1 }), 'シンダー 1');
  assert.equal(hostHead(SAY, { who: null, n: 1 }), '1 の軍勢');
  assert.equal(roadLine(SAY, { who: 'シンダー', turn: 47 }), 'シンダーの軍勢 出発 · ターン 47 に到着 · 行き先は封印中');
  assert.equal(landedLine(SAY, { who: 'シンダー', earliest: 49, bell: 47 }), 'シンダーの軍勢 · ターン 49 以降に決着');
  // the caption of an opening: whose and how many, as given — the number alone for a host of no nation, the word
  // alone for a host of no nation and no count
  assert.equal(openedLine(SAY, { who: 'シンダー', n: 1 }), '開封されました · シンダー 1');
  assert.equal(openedLine(SAY, { who: 'シンダー', n: 0 }), '開封されました · シンダー');
  assert.equal(openedLine(SAY, { who: 'シンダー' }), '開封されました · シンダー');
  assert.equal(openedLine(SAY, { who: 'シンダー', where: '草原' }), '開封されました · シンダーの軍勢が草原に到着');
  assert.equal(openedLine(SAY, { who: null, n: 900 }), '開封されました · 900');
  for (const o of [{ who: null, n: 0 }, { who: null }, {}]) assert.equal(openedLine(SAY, o), '開封されました', JSON.stringify(o));
});

test('on the road: it LEFT here, the turn it arrives in, and that where it goes is sealed — in that order', () => {
  const line = roadLine(SAY, { ...CINDER, turn: 47 });
  assert.equal(line, 'シンダー 900 出発 · ターン 47 に到着 · 行き先は封印中');
  // the seal lies over the place the host left: what is read first says so, and a line cut short after the turn is still true
  assert.ok(line.indexOf('出発') < line.indexOf('到着') && line.indexOf('到着') < line.indexOf('封印中'));
  assert.equal(roadLine(SAY, { ...CINDER, turn: null }), 'シンダー 900 出発 · ターン — に到着 · 行き先は封印中');
  assert.equal(roadLine(SAY, { who: null, n: 0, turn: 47 }), 'ある軍勢 出発 · ターン 47 に到着 · 行き先は封印中');
});

test('its turn come: it has arrived SOMEWHERE — never a bare 「到着」 on a seal that lies where its host left', () => {
  const line = dueLine(SAY, CINDER);
  assert.equal(line, 'シンダー 900 · どこかに到着 · 開封待ち');
  assert.equal(line.replace('どこかに到着', '').includes('到着'), false);
  assert.equal(dueLine(SAY, { who: 'シンダー' }), 'シンダーの軍勢 · どこかに到着 · 開封待ち');
});

test('arrived, beside its opened seal: the earliest turn its fate is decided in; that turn come, that it is waited for', () => {
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49, bell: 47 }), 'シンダー 900 · ターン 49 以降に決着');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49, bell: 48 }), 'シンダー 900 · ターン 49 以降に決着');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49, bell: 49 }), 'シンダー 900 · 決着待ち', 'the turn has come: it is not said as if it were still ahead');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49, bell: 52 }), 'シンダー 900 · 決着待ち');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: null, bell: 47 }), 'シンダー 900 · 決着待ち');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49 }), 'シンダー 900 · ターン 49 以降に決着', 'the turn now not known: the earliest turn is said');
});

test('under the viewer\'s own host: one thing at a time — the turn while it is ahead; no bare 「開封…」 (its own seal is open), no word for the seconds before the key', () => {
  const at = stage => waitLine(SAY, { stage, earliest: 49, bell: 48 });
  assert.equal(waitLine(SAY, { stage: 'open', earliest: 49, bell: 47 }), 'ターン 49 以降に決着');
  assert.equal(waitLine(SAY, { stage: 'open', earliest: null, bell: 47 }), '決着はこのターンが終わってから');
  assert.equal(at('awaitingBeacon'), 'ターン 49 以降に決着', 'the key not out yet: no stage is said');
  assert.equal(at('revealing'), 'ターン 49 以降に決着', 'the seals are being opened and the turn is still ahead: the turn, and nothing after it');
  assert.equal(at('awaitingSeed'), '決着待ち');
  assert.equal(at('resolving'), '決着中');
  // the earliest turn come, or not known: the stage is what is left to say — and it says whose openings
  assert.equal(waitLine(SAY, { stage: 'revealing', earliest: 49, bell: 49 }), 'ほかの開封待ち');
  assert.equal(waitLine(SAY, { stage: 'revealing', earliest: null, bell: 48 }), 'ほかの開封待ち');
  assert.equal(waitLine(SAY, { stage: 'awaitingBeacon', earliest: null, bell: 48 }), '決着待ち');
  assert.equal(waitLine(SAY, { stage: 'something new', earliest: 49, bell: 48 }), 'ターン 49 以降に決着');
  assert.equal(waitLine(SAY, { stage: 'something new' }), '');
  // every word of opening under the viewer's own host says whose seals: the other ones
  for (const stage of ['open', 'awaitingBeacon', 'revealing', 'awaitingSeed', 'resolving']) for (const bell of [47, 48, 49, 50]) {
    const line = waitLine(SAY, { stage, earliest: 49, bell });
    assert.equal(line.replace('ほかの開封待ち', '').includes('開封'), false, `${stage} @${bell}: ${line}`);
    assert.ok(line.length > 0, `${stage} @${bell}: something is said`);
  }
});

test('the caption of an opening: where it arrived only when it is given a place; a village of the viewer\'s own is said to be', () => {
  assert.equal(openedLine(SAY, CINDER), '開封されました · シンダー 900', 'no place given: none said');
  assert.equal(openedLine(SAY, { ...CINDER, where: '' }), '開封されました · シンダー 900');
  assert.equal(openedLine(SAY, { ...CINDER, where: '草原' }), '開封されました · シンダー 900が草原に到着');
  assert.equal(openedLine(SAY, { ...CINDER, where: 'ラマールの町', yours: true }), '開封されました · シンダー 900があなたのラマールの町に到着');
  assert.equal(openedLine(SAY, { ...CINDER, where: 'ラマールの町' }), '開封されました · シンダー 900がラマールの町に到着', 'another\'s village is not called the viewer\'s');
  assert.equal(openedLine(SAY, { ...CINDER, yours: true }), '開封されました · シンダー 900', '`yours` without a place says nothing');
  assert.equal(openedLine(SAY, { who: 'シンダー', n: 0, where: '草原' }), '開封されました · シンダーの軍勢が草原に到着');
  assert.equal(openedLine(SAY, { who: null, n: 900, where: '草原' }), '開封されました · 900', 'a host of no nation: as before, and no place');
});

test('no line beside a seal or under a waiting host names a place: of these lines, only the caption of an opening can', () => {
  // (a sealed host's destination is never said — and a line that took a place could be given one by mistake. A
  // caravan's line over its cart, living/paint.mjs, does say where it goes: a caravan is public — its test is
  // web-frontier-living-near.test.mjs)
  const lines = [roadLine(SAY, { ...CINDER, turn: 47, where: '草原', to: '草原', place: '草原' }), dueLine(SAY, { ...CINDER, where: '草原', to: '草原' }),
    landedLine(SAY, { ...CINDER, earliest: 49, bell: 47, where: '草原' }), waitLine(SAY, { stage: 'revealing', earliest: 49, bell: 48, where: '草原' })];
  for (const line of lines) assert.equal(line.includes('草原'), false, line);
});

test('shorter than the lines they replace, and the turn is no longer the last thing in the line', () => {
  // the lines of 2026-11-21 (living/paint.mjs as it was), for the same host
  const was = { road: 'シンダーの軍勢 900 — ターン 47 に到着（行き先は封印中）', due: 'シンダーの軍勢 900 — 到着 · 開封待ち（行き先は封印中）', landed: 'シンダーの軍勢 900 — 到着 · 決着は早くてもターン 49' };
  const now = { road: roadLine(SAY, { ...CINDER, turn: 47 }), due: dueLine(SAY, CINDER), landed: landedLine(SAY, { ...CINDER, earliest: 49, bell: 47 }) };
  for (const k of Object.keys(was)) assert.ok(ems(now[k]) < ems(was[k]), `${k}: ${ems(now[k])} < ${ems(was[k])}`);
  // (as measured, in full-width characters: on the road 28 → 26.5 — it gained 「出発」, which is what keeps it from being
  // read as "arrives here" —, its turn come 27.5 → 19, arrived 26 → 17.5)
  assert.deepEqual([ems(was.road), ems(now.road), ems(was.due), ems(now.due), ems(was.landed), ems(now.landed)], [28, 26.5, 27.5, 19, 26, 17.5]);
  assert.ok(ems(now.due) <= ems(was.due) * 0.7, `the line of a seal whose turn has come: ${ems(now.due)} of ${ems(was.due)}`);
  assert.ok(ems(now.landed) <= ems(was.landed) * 0.7, `the line the review found cut off: ${ems(now.landed)} of ${ems(was.landed)}`);
  // (the line under the viewer's own host: 「開封中 · 決着は早くてもターン 49」 was 16; it is 10 while the turn is ahead,
  // 7 when the stage is all there is to say)
  assert.equal(ems('開封中 · 決着は早くてもターン 49'), 16);
  assert.deepEqual([ems(waitLine(SAY, { stage: 'revealing', earliest: 49, bell: 48 })), ems(waitLine(SAY, { stage: 'revealing', earliest: 49, bell: 49 }))], [10, 7]);
  // the turn: what follows it is the rest of the sentence — a line that loses a few characters at its end keeps the number
  for (const line of [now.landed, waitLine(SAY, { stage: 'open', earliest: 49, bell: 47 })]) {
    const after = line.slice(line.indexOf('49') + 2);
    assert.ok(after.length >= 5 && !/\d\s*$/.test(line), `${line}: ${after.length} characters after the turn`);
  }
  assert.equal(soonestLine(SAY, { earliest: 49, bell: 47 }), 'ターン 49 以降に決着');
  assert.equal(soonestLine(SAY, { earliest: 49, bell: 49 }), '');
});
