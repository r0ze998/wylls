// docs-prop-rule (owner r0ze 2026-12-09 10:06, Q-VPR643-1 (a)): THE PROP COLOUR RULE, as written in
// docs/frontier/TILE-PROPS.md "Colour rule":
//   props (decoration on tiles)        CIELAB dE76 >= 20 from each of the six nation colours (palette.mjs NATION_FILL),
//                                      NORMAL VISION ONLY: protanopia / deuteranopia separation is not required
//   ground looks, mist, fields         dE76 >= 15 from every nation colour (FILL / DARK / LAND), under normal vision,
//                                      protanopia and deuteranopia (Machado 2009)
// Owner 10:36 (Q-DPR-1 (b), Q-DPR-2): the prop rule is held for each prop's MAIN colour only (whites, flames and accents
// are exempt), named per prop in docs/frontier/art/tileprops/main-colours.json (tools/prop-main-colours.mjs, from the
// real sprites); the ground rule is held for the mist ground and the fields only (snow and the rest are not).
// This file holds the two numbers, the table, and the source colours the rule was first applied to. The ground rule's own colours are
// held by web-frontier-tiles-all.test.mjs (mist ground, >= 15) and web-frontier-tile-water.test.mjs (mist lake, >= 18.4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { TILE_PROPS } from '../../permutation-server/web/frontier/map/tileprops-scatter.mjs';
import { WATER_PROPS } from '../../permutation-server/web/frontier/map/tilewater.mjs';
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

// ---------------------------------------------------------------- the main-colour table (owner 10:36, Q-DPR-1 (b))
const TABLE = JSON.parse(src('../../docs/frontier/art/tileprops/main-colours.json')).props;
/** The props on main: tile-props' roster and the on-water props. */
const PROPS_ON_MAIN = [...Object.keys(TILE_PROPS), ...Object.keys(WATER_PROPS)];
/** White to the eye (bone, ice, swans): the whole prop is under the whites' exemption. */
const WHITE_PROPS = ['dragonbones', 'icespires', 'p_swans'];
/**
 * Main colours under 20 on the day the table was made, by name and value: they wait for a recolour or the owner's word
 * (Q-F647-1). Nothing else under 20 may enter, and a row leaves this list with its recolour.
 */
const UNDER_20 = { pumpkins: '#ee8d2c', meadow_red: '#cf3a2e', sunflowers: '#e3b125', meadow_gold: '#d8ab32', meadow_violet: '#9864d7', icecave: '#91bed5' };
/** What is wrong with a table for a roster: one line per fault (none: the table keeps the rule). */
function tableFaults(table, ids, { white = WHITE_PROPS, under = UNDER_20 } = {}) {
  const out = [];
  for (const id of ids) {
    const row = table[id];
    if (!row) { out.push(`${id}: a prop on main with no main colour in the table`); continue; }
    if (!/^#[0-9a-f]{6}$/.test(row.main ?? '')) { out.push(`${id}: main colour ${row.main}`); continue; }
    if (Boolean(row.exempt) !== white.includes(id)) out.push(`${id}: only the named white props are exempt`);
    if (row.exempt || propOk(row.main)) continue;
    if (under[id] !== row.main) out.push(`${id}: main colour ${row.main} is dE ${propOff(row.main).toFixed(1)} from a nation colour (the prop rule is >= ${PROP_MIN})`);
  }
  for (const id of Object.keys(table)) if (!ids.includes(id)) out.push(`${id}: in the table, not a prop on main`);
  return out;
}

test('every prop on main has a main colour in the table, and each main colour keeps the prop rule', () => {
  assert.equal(PROPS_ON_MAIN.length, 83, '(tile-variety-6: + 3 crystal outcrops, 3 exploration marks)');
  assert.deepEqual(tableFaults(TABLE, PROPS_ON_MAIN), []);
  // the rows say what they measure: the nearest nation colour and its dE are recomputed here
  const names = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
  for (const [id, row] of Object.entries(TABLE)) {
    const d = NATION_FILL.map(n => de(row.main, n)), least = Math.min(...d);
    assert.equal(row.nearest, names[d.indexOf(least)], `${id}: nearest nation colour`);
    assert.ok(Math.abs(row.dE - least) <= 0.051, `${id}: dE ${row.dE} in the table, ${least.toFixed(2)} measured`);
  }
  // the names kept under 20 are under 20 (a recoloured prop leaves the list), and the white props are in the table
  for (const [id, c] of Object.entries(UNDER_20)) { assert.equal(TABLE[id].main, c, `${id} is listed with its colour`); assert.equal(propOk(c), false, `${id} ${c} is listed because it is under ${PROP_MIN}`); }
  for (const id of WHITE_PROPS) assert.equal(TABLE[id].exempt, 'white', id);
});

test('the table check itself: a main colour at dE 19 fails, at 20 passes, a prop without a row fails', () => {
  const ids = ['a', 'b'], ok = { a: { main: '#a0303b' }, b: { main: '#6e5038' } };
  assert.deepEqual(tableFaults(ok, ids), [], 'dE 20.1 and a brown that is only apart for normal vision');
  const at19 = tableFaults({ ...ok, a: { main: '#a1303b' } }, ids);
  assert.equal(at19.length, 1); assert.match(at19[0], /^a: main colour #a1303b is dE 19\.\d from a nation colour/);
  const missing = tableFaults({ a: ok.a }, ids);
  assert.equal(missing.length, 1); assert.match(missing[0], /^b: a prop on main with no main colour in the table/);
  assert.equal(tableFaults({ ...ok, c: { main: '#6e5038' } }, ids).length, 1, 'a row for no prop');
  // exemptions are by name only: a white row for another prop, and a low colour that is not the listed one
  assert.equal(tableFaults({ ...ok, a: { main: '#edeee7', exempt: 'white' } }, ids).length, 1);
  assert.equal(tableFaults({ ...ok, a: { main: '#edeee7', exempt: 'white' } }, ids, { white: ['a'] }).length, 0);
  assert.equal(tableFaults({ ...ok, a: { main: '#ee8d2c' } }, ids, { under: { a: '#ee8d2c' } }).length, 0);
  assert.equal(tableFaults({ ...ok, a: { main: '#ee8d2d' } }, ids, { under: { a: '#ee8d2c' } }).length, 1, 'a listed prop with another low colour');
  // the real table with one prop taken out, and with one main colour moved onto a nation colour
  const { tree_oak, ...less } = TABLE;
  assert.equal(tableFaults(less, PROPS_ON_MAIN).length, 1);
  assert.equal(tableFaults({ ...TABLE, tree_oak: { ...tree_oak, main: '#f19232' } }, PROPS_ON_MAIN).length, 1);
});

test('each row was measured from the sprite that is on main (a changed sprite needs the tool run again)', () => {
  // fix-0730-tiles (#643) recolours three sprites; the table is measured from its files. Until #643 is on main the
  // three old files stand here by hash, and no other sprite may differ from its row.
  const BEFORE_643 = { mushrooms: '4420da000de8783741b55e7e00a601717dd51918c3ca7426d95660b9a731e80b', shroomring: 'e2503e21ce12bf217832af90bb8c218b4a36fafc32243c12467e0f06eb023d78', tree_maple: '402b7d2674d0bc1b5f66f79ffc946aceeccc6ba3bd0a29d2ef069cdc8b69122d' };
  for (const id of PROPS_ON_MAIN) {
    const file = `../../permutation-server/web/frontier/art/${id in WATER_PROPS ? 'water' : 'tileprops'}/@2x/${id}.webp`;
    const sha = createHash('sha256').update(readFileSync(new URL(file, import.meta.url))).digest('hex');
    assert.ok(sha === TABLE[id].sha256 || sha === BEFORE_643[id], `${id}: its sprite changed since its main colour was measured: node tools/prop-main-colours.mjs --write, then look at the sheet`);
  }
});

test('the rule is written where the props are documented, with both numbers, what each applies to, and the table', () => {
  const doc = src('../../docs/frontier/TILE-PROPS.md');
  assert.match(doc, /## Colour rule/);
  assert.match(doc, /at least ΔE76 20 from each of the six nation colours under normal vision; colour-blind \(protan\/deutan\) separation is NOT required for props/);
  assert.match(doc, /keep ΔE ≥ 15 from all nation colours including protan\/deutan simulation/);
  // owner 10:36: main colour only (whites, flames, accents exempt); ground rule = mist ground and fields only
  assert.match(doc, /\*\*Props: the main colour only\*\* \(Q-DPR-1 \(b\)\)/);
  assert.match(doc, /Whites \([^)]*\), flames \([^)]*\)\s+and accents \([^)]*\) are exempt/);
  assert.match(doc, /\*\*Ground: mist ground and fields only\*\* \(Q-DPR-2\)/);
  assert.match(doc, /The other biomes' grounds are not held to it/);
  // the doc's table is the data's, row for row
  const a = doc.indexOf('<!-- main-colours:begin'), b = doc.indexOf('<!-- main-colours:end -->');
  assert.ok(a > 0 && b > a, 'the table markers');
  const rows = doc.slice(a, b).split('\n').filter(l => l.startsWith('| `'));
  assert.deepEqual(rows, Object.keys(TABLE).sort().map(id => { const r = TABLE[id]; return `| \`${id}\` | \`${r.main}\`${r.exempt ? ' (a white prop: exempt)' : ''} | ${r.nearest} | ${r.dE.toFixed(1)} |`; }));
  for (const id of Object.keys(UNDER_20)) assert.match(doc, new RegExp('`' + id + '` \\(' + TABLE[id].dE.toFixed(1).replace('.', '\\.')), `${id} is named as under 20 in the doc`);
});
