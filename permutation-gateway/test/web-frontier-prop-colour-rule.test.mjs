// docs-prop-rule (owner r0ze 2026-12-09 10:06, Q-VPR643-1 (a)): THE PROP COLOUR RULE, as written in
// docs/frontier/TILE-PROPS.md "Colour rule":
//   props (decoration on tiles)        CIELAB dE76 >= 20 from each of the six nation colours (palette.mjs NATION_FILL),
//                                      NORMAL VISION ONLY: protanopia / deuteranopia separation is not required
//   ground looks, mist, fields         dE76 >= 15 from every nation colour (FILL / DARK / LAND), under normal vision,
//                                      protanopia and deuteranopia (Machado 2009)
// This file holds the two numbers and the prop colours the rule has been applied to. The ground rule's own colours are
// held by web-frontier-tiles-all.test.mjs (mist ground, >= 15) and web-frontier-tile-water.test.mjs (mist lake, >= 18.4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PALETTE } from '../../permutation-server/web/frontier/map/tilelook.mjs';
import { NATION_DARK, NATION_FILL, NATION_LAND } from '../../permutation-server/web/frontier/palette.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
/** The owner's numbers. */
const PROP_MIN = 20, GROUND_MIN = 15;
// (the same Machado 2009 matrices and CIELAB dE76 as web-frontier-tiles-all.test.mjs and tile-art-3's cbcheck.py)
const SIM = { normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]], deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]] };
const hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb = c => (typeof c === 'string' ? hx(c) : [...c]);
const lin = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const mul = (M, v) => M.map(r => Math.min(1, Math.max(0, r[0] * v[0] + r[1] * v[1] + r[2] * v[2])));
const lab = v => { const X = [0.4124564, 0.3575761, 0.1804375], Y = [0.2126729, 0.7151522, 0.0721750], Z = [0.0193339, 0.1191920, 0.9503041]; const d = (A, w) => (A[0] * v[0] + A[1] * v[1] + A[2] * v[2]) / w; const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const fx = f(d(X, 0.95047)), fy = f(d(Y, 1)), fz = f(d(Z, 1.08883)); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
const de = (a, b, sim = 'normal') => { const A = lab(mul(SIM[sim], lin(rgb(a)))), B = lab(mul(SIM[sim], lin(rgb(b)))); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
/** A prop colour's distance: the least dE76 to the six nation colours, normal vision. */
const propOff = c => Math.min(...NATION_FILL.map(n => de(c, n)));
/** A ground colour's distance: the least dE76 to every nation colour (FILL / DARK / LAND), over the three visions. */
const groundOff = c => Math.min(...[...new Set([...NATION_FILL, ...NATION_DARK, ...NATION_LAND])].flatMap(n => Object.keys(SIM).map(sim => de(c, n, sim))));
const propOk = c => propOff(c) >= PROP_MIN, groundOk = c => groundOff(c) >= GROUND_MIN;

test('the prop rule is dE76 >= 20 from the six nation colours under normal vision: a prop at 19 fails, at 20 passes', () => {
  assert.deepEqual([...NATION_FILL], ['#cc303b', '#31bedb', '#eac21b', '#a34cd8', '#edeee7', '#f19232'], 'the six nation colours the rule is measured from');
  // two reds one step apart, either side of the line (from Aster's #cc303b): 19.66 and 20.13
  assert.ok(propOff('#a1303b') >= 19 && propOff('#a1303b') < 20, `#a1303b is dE ${propOff('#a1303b').toFixed(2)}`);
  assert.equal(propOk('#a1303b'), false, 'a prop at dE 19 is refused');
  assert.ok(propOff('#a0303b') >= 20 && propOff('#a0303b') < 21, `#a0303b is dE ${propOff('#a0303b').toFixed(2)}`);
  assert.equal(propOk('#a0303b'), true, 'a prop at dE 20 passes');
  // (the number before the owner's answer, 15 with colour-blind simulation, is NOT the prop rule: 19 passed it under normal vision)
  assert.ok(propOff('#a1303b') >= GROUND_MIN);
  for (const n of NATION_FILL) assert.equal(propOk(n), false, `a nation colour itself (${n})`);
});

test('colour-blind separation is not required of a prop, and is required of the ground', () => {
  // the big mushrooms' brown (#643): far from every nation colour for normal vision, next to one under protanopia
  const brown = '#6e5038';
  assert.ok(propOff(brown) > 50, `normal vision ${propOff(brown).toFixed(1)}`);
  assert.ok(Math.min(...NATION_FILL.map(n => de(brown, n, 'protanopia'))) < 5, 'protanopia: next to a nation colour');
  assert.equal(propOk(brown), true, 'a prop: allowed (normal vision only)');
  assert.equal(groundOk(brown), false, 'ground, mist, fields: refused (>= 15 under protanopia and deuteranopia too)');
  // the ground rule holds what it held: the mist ground (tiles-all's Q-VPR608-2 test recomputes the graded sprites too)
  for (const g of PALETTE.mist.ground) assert.ok(groundOk(g), `mist ground ${g}: dE ${groundOff(g).toFixed(1)}`);
});

test('the prop colours the rule has been applied to keep it (fairy ring, big mushrooms, maple accent, the ash land\'s leaves)', () => {
  const py = src('../../docs/frontier/art/tileprops/_src/tileprops3d.py');
  const fn = name => { const a = py.indexOf(`def ${name}(`); assert.ok(a >= 0, name); return py.slice(a, py.indexOf('\ndef ', a + 4)); };
  const pair = (name, re) => { const m = fn(name).match(re); assert.ok(m, `${name}: its colours are where the rule reads them`); return [m[1].toLowerCase(), m[2].toLowerCase()]; };
  const applied = {
    shroomring: pair('shroomring', /C\.mix\(hx\("(#[0-9a-f]{6})"\), hx\("(#[0-9a-f]{6})"\)/i),
    mushrooms: pair('mushrooms', /def mushrooms\(K, rng, lo="(#[0-9a-f]{6})", hi="(#[0-9a-f]{6})"/i),
    tree_maple: pair('tree_maple', /crown\(K, rng, 0, Z0 \+ 0\.8, 0\.46, hx\("(#[0-9a-f]{6})"\), hx\("(#[0-9a-f]{6})"\)/i),
    'ash leaf': PALETTE.ash.leaf.map(c => '#' + [...c].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')),
  };
  // The colours fix-0730-tiles (#643) replaces: Dunmar's purple, Aster's red, Fjordal's orange. Until #643 is on main
  // they stand here by name and by value only; #643's own test forbids them. Nothing else below 20 may enter.
  const BEFORE_643 = { shroomring: ['#6a2ac0', '#c07af8'], mushrooms: ['#a81f1c'], tree_maple: ['#b8321f', '#f08a2c'], 'ash leaf': ['#e2762e'] };
  for (const [name, cols] of Object.entries(applied)) for (const c of cols) assert.ok(propOk(c) || BEFORE_643[name].includes(c), `${name} ${c}: dE ${propOff(c).toFixed(1)} from a nation colour (the prop rule is >= ${PROP_MIN})`);
  for (const [name, cols] of Object.entries(BEFORE_643)) for (const c of cols) assert.equal(propOk(c), false, `${name} ${c} is listed because it breaks the rule`);
  // #643's colours pass, and pass WITHOUT colour-blind separation (what the owner was asked: Q-VPR643-1)
  for (const c of ['#6f8fb4', '#b4cce4', '#6e5038', '#c8aa82', '#5e5a24', '#a8a048', '#2c2620', '#5e5444', '#9a8c70']) assert.ok(propOk(c), `${c}: dE ${propOff(c).toFixed(1)}`);
  assert.ok(['#6f8fb4', '#b4cce4', '#6e5038', '#5e5a24', '#a8a048'].every(c => !groundOk(c)), 'five of them would fail the ground rule');
});

test('the rule is written where the props are documented, with both numbers', () => {
  const doc = src('../../docs/frontier/TILE-PROPS.md');
  assert.match(doc, /## Colour rule/);
  assert.match(doc, /at least ΔE76 20 from each of the six nation colours under normal vision; colour-blind \(protan\/deutan\) separation is NOT required for props/);
  assert.match(doc, /keep ΔE ≥ 15 from all nation colours including protan\/deutan simulation/);
});
