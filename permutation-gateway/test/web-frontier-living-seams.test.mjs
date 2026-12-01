// The seams the board's own painters have for the living map (workstream 07): a setter, an option, a hook — each of
// which does nothing until something sets it. Nothing of the page sets one yet: the modules that will (the living
// map's own folder) come to the main line with later units. So the seams are held here as they stand alone:
//   THE DEFAULTS        each seam that can be asked is off as its module loads: the scaffold's stages, the village's
//                       detail, the characters' and the marchers' size, the smoke's rule, the workshop's place.
//   SET AND GIVEN BACK  a seam that is set changes what its painter says or draws, and its neutral word gives back
//                       what was said or drawn before — call for call, on a canvas that keeps its calls. (What the
//                       living map will ask of each seam when it is taken off: `false`, `1`, `null`.)
// NOT held here — and why:
//   - that, with the seams off, the board's painters draw what the main line's drew BEFORE the seams were cut. That
//     was compared on the unit's own branch, module by module and call for call, against the main-line commit the
//     branch was cut from (315 things asked of both; and, for the five modules whose default paths cannot be run
//     without a page — the map itself, its tile painter, the keeps' book, where a character stands, its figure —, the
//     changed lines were read, hunk by hunk). Such a comparison has its day: on the main line there is no "before"
//     to compare with. It is written down in the unit's note (workstreams/07-player-experience/living-map/
//     UNIT-2-SEAMS.ja.md), with how to run it again on that branch.
//   - the seams that are hooks on the map's own objects (map/fmap.mjs `afar`, `apronMax`, `stillMax`; map/sprites.mjs
//     `landDetail`, `landOver`, `landCalm`, `landStanding`, `woodKinds`, `villageLook`; map/keeps.mjs `fortLook`):
//     they need the map's pictures and a document. Unset, each is skipped by an `?.` or an `??`.
//   - the options a painter takes and hands on (`look` of a village and a fortress, `start` of a tag, `edge` of a
//     figure, `kept` of the tile painter): each defaults to what was drawn before, and is in the comparison above.
// (This file loads the page's own painters: the key-free CI job runs it by its line in scripts/ci/node-key-reviewed.txt.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paintSmoke, setSmokeRule } from '../../permutation-server/web/frontier/fx/idle.mjs';
import { MARCHER, marcherUnit, setMarcherShare } from '../../permutation-server/web/frontier/map/marcher.mjs';
import { paintVillage, setVillageDetail, setWorkshopPlace, villageDetailStamp, workshopSpots } from '../../permutation-server/web/frontier/map/village.mjs';
import { characterShare, setCharacterShare, villageShare } from '../../permutation-server/web/frontier/people/onboard.mjs';
import { scaffold, scaffoldStage, scaffoldStages, setScaffoldStages } from '../../permutation-server/web/frontier/people/units.mjs';

/**
 * A context that keeps every call by name and what it was made with, and everything that is set of it — and behaves
 * as a canvas where a painter reads back what it set (its opacity, its line's width), keeps and restores. It hands
 * out gradients whose stops are kept too, and measures words by their length.
 */
function recorder() {
  const calls = [], stack = [];
  let look = { globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', fillStyle: '#000', strokeStyle: '#000', lineCap: 'butt', lineJoin: 'miter', textAlign: 'start', textBaseline: 'alphabetic', shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)', shadowOffsetX: 0, shadowOffsetY: 0,
    globalCompositeOperation: 'source-over', filter: 'none', imageSmoothingEnabled: true, lineDashOffset: 0, miterLimit: 10 };
  const plain = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : String(v)) : typeof v === 'string' || typeof v === 'boolean' || v === null ? v : v === undefined ? null : Array.isArray(v) ? v.map(plain) : v?.gradient ? `gradient#${v.gradient}` : typeof v);
  let grads = 0;
  const gradient = kind => (...a) => { const id = ++grads; calls.push([kind, id, ...a.map(plain)]); return { gradient: id, addColorStop(at, colour) { calls.push(['addColorStop', id, plain(at), colour]); } }; };
  const own = { calls, canvas: undefined, createRadialGradient: gradient('createRadialGradient'), createLinearGradient: gradient('createLinearGradient'), createConicGradient: gradient('createConicGradient'), createPattern: () => null,
    measureText: text => ({ width: String(text).length * 7 }), getLineDash: () => [], getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    save() { stack.push({ ...look }); calls.push(['save']); }, restore() { if (stack.length) look = stack.pop(); calls.push(['restore']); } };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : typeof k === 'string' ? (...a) => { calls.push([k, ...a.map(plain)]); } : undefined),
    set: (_, k, v) => { calls.push([`=${String(k)}`, plain(v)]); if (Object.hasOwn(look, k)) look[k] = v; return true; },
  });
}
/** Every call a painter makes on a fresh canvas. */
const drawn = fn => { const g = recorder(); fn(g); return g.calls; };

/** A village's tile, as the tile painter's model has one (fx/idle.mjs paintSmoke). */
const villageTile = (q, r, more = {}) => ({ q, r, x: 100 + q * 60, y: 80 + r * 40, p: 1, pq: 0, idx: 3 + q, site: 2 + q, state: 1, owner: 2, tier: 1, lv: 3, fog: 'sight', hero: false, ...more });
const frame = tiles => ({ t: 12.5, zoom: 1.2, px: 1 / 1.2, mode: 'full', tiles, view: { x: 100, y: 80, zoom: 1.2 }, size: { width: 1440, height: 900 } });
/** Four tiles: a held village in sight, the viewer's own, one that is not held, one that is not in sight. */
const TILES = [villageTile(0, 0), villageTile(1, 0, { hero: true }), villageTile(2, 0, { state: 0 }), villageTile(3, 0, { lv: 2 })];
const village = g => paintVillage(g, 100, 80, 40, { tier: 2, faction: 3, annex: [1, 1, 1, 1, 1, 1, 2] });

test('THE DEFAULTS: each seam of the board\'s painters is off as its module loads — the scaffold\'s stages, the village\'s detail, the characters\' and the marchers\' size, the smoke\'s rule', () => {
  assert.equal(scaffoldStages(), false);
  assert.equal(villageDetailStamp(), 0, 'no detail was ever set');
  assert.equal(characterShare(), 1); assert.equal(villageShare(true), 1);
  // (the marching figure at a zoom where its least size on the screen does not decide: its unit, whole)
  assert.equal(marcherUnit(1e9), MARCHER.unit);
  // the smoke's rule: none — every village in view that is held smokes (decoration, as before the living map)
  const smoke = recorder();
  assert.equal(paintSmoke(smoke, frame(TILES)), 2, 'the two held villages in sight');
  assert.ok(smoke.calls.length > 0);
});

test('SET AND GIVEN BACK: a seam that is set changes what its painter says or draws, and its neutral word gives back what was there before — the scaffold, the smoke, the two sizes, the village\'s detail, the workshop\'s place', () => {
  // ---- the scaffold's stages (people/units.mjs): off, a share handed to the scaffold says nothing
  const frameOfOld = drawn(g => scaffold(g, 100, 80, 30, 0.4));
  assert.ok(frameOfOld.length > 0);
  assert.deepEqual(drawn(g => scaffold(g, 100, 80, 30, 0.4, 0.5)), frameOfOld, 'off: the scaffold it always was, whatever share it is handed');
  setScaffoldStages(true);
  try {
    assert.equal(scaffoldStages(), true);
    const stages = [0, 0.3, 0.6, 0.9].map(share => drawn(g => scaffold(g, 100, 80, 30, 0.4, share)));
    for (const s of stages) assert.notDeepEqual(s, frameOfOld, 'on, with a share: the building as far along as it is');
    assert.equal(new Set(stages.map(s => JSON.stringify(s))).size, 4, 'four states, each its own picture');
    assert.deepEqual(drawn(g => scaffold(g, 100, 80, 30, 0.4)), frameOfOld, 'on, with no share handed: the scaffold of old all the same');
  } finally { setScaffoldStages(false); }
  assert.equal(scaffoldStages(), false);
  assert.deepEqual(drawn(g => scaffold(g, 100, 80, 30, 0.4, 0.5)), frameOfOld, 'given back');
  // (the four states by the share of the time gone; what is no share is the first)
  assert.deepEqual([0, 0.24, 0.25, 0.49, 0.5, 0.74, 0.75, 1, 7, -1, 'x', null].map(scaffoldStage), [0, 0, 1, 1, 2, 2, 3, 3, 3, 0, 0, 0]);

  // ---- the smoke's rule (fx/idle.mjs)
  const smokeOfOld = drawn(g => paintSmoke(g, frame(TILES)));
  setSmokeRule(tile => tile.hero);
  try {
    assert.equal(paintSmoke(recorder(), frame(TILES)), 1, 'a rule: only the villages it says');
    setSmokeRule(() => false);
    assert.equal(paintSmoke(recorder(), frame(TILES)), 0);
    // (what is no function is no rule)
    setSmokeRule('all');
    assert.equal(paintSmoke(recorder(), frame(TILES)), 2);
  } finally { setSmokeRule(null); }
  assert.deepEqual(drawn(g => paintSmoke(g, frame(TILES))), smokeOfOld, 'given back');

  // ---- how large the characters stand, and march (people/onboard.mjs, map/marcher.mjs)
  const otherShare = villageShare(false);
  setCharacterShare(0.6);
  try {
    assert.equal(characterShare(), 0.6);
    assert.equal(villageShare(true), 0.6);
    assert.ok(Math.abs(villageShare(false) - otherShare * 0.6) < 1e-12, 'another\'s character keeps its proportion to the viewer\'s');
    // (what is no size is the one size)
    for (const no of [0, -1, NaN, Infinity, '0.5', null, undefined]) { setCharacterShare(no); assert.equal(characterShare(), 1, String(no)); }
  } finally { setCharacterShare(1); }
  assert.deepEqual([characterShare(), villageShare(true), villageShare(false)], [1, 1, otherShare], 'given back');
  setMarcherShare(0.6);
  try {
    assert.ok(Math.abs(marcherUnit(1e9) - MARCHER.unit * 0.6) < 1e-12);
    for (const no of [0, -1, NaN, Infinity, '0.5', null, undefined]) { setMarcherShare(no); assert.equal(marcherUnit(1e9), MARCHER.unit, String(no)); }
  } finally { setMarcherShare(1); }
  assert.equal(marcherUnit(1e9), MARCHER.unit, 'given back');

  // ---- what is drawn over the village's kit (map/village.mjs): its painters are called by the kit, each after the
  // thing it names; taken away, the village of old. The stamp only ever goes on.
  const villageOfOld = drawn(village), stamp = villageDetailStamp();
  const seen = new Set();
  setVillageDetail({ house: g => { seen.add('house'); g.fillRect(0, 0, 1, 1); }, tower: () => { seen.add('tower'); }, ring: () => { seen.add('ring'); }, begin: o => { seen.add(`begin tier ${o.tier}`); }, end: () => { seen.add('end'); } });
  try {
    assert.equal(villageDetailStamp(), stamp + 1);
    const withDetail = drawn(village);
    assert.notDeepEqual(withDetail, villageOfOld);
    assert.deepEqual([...seen].sort(), ['begin tier 2', 'end', 'house', 'ring', 'tower']);
    // (the detail's own calls come on top: without them, the village of old — nothing of the kit's own is drawn otherwise)
    assert.equal(withDetail.length - withDetail.filter(c => c[0] === 'fillRect' && c[1] === 0 && c[2] === 0 && c[3] === 1 && c[4] === 1).length, villageOfOld.length);
  } finally { setVillageDetail(null); }
  assert.equal(villageDetailStamp(), stamp + 2, 'the stamp goes on when the detail is taken away too: a picture kept with it is not shown without it');
  assert.deepEqual(drawn(village), villageOfOld, 'given back');
  // (what is no set of painters is none)
  setVillageDetail('fine');
  assert.deepEqual(drawn(village), villageOfOld);
  setVillageDetail(null);

  // ---- where the workshop stands in a village's picture (map/village.mjs)
  const spots = [0, 1, 2, 3].map(workshopSpots);
  for (const s of spots) { assert.equal(s.chimney.length, 2); assert.equal(s.door.length, 4); assert.equal(s.foot.length, 2); }
  setWorkshopPlace([0.2, 0.3]);
  try {
    // (a place given is the same for every tier, as the standard's is)
    assert.deepEqual([0, 1, 2, 3].map(t => workshopSpots(t).foot), [0, 1, 2, 3].map(() => workshopSpots(0).foot));
    assert.notDeepEqual(workshopSpots(2), spots[2]);
    assert.notDeepEqual(drawn(village), villageOfOld, 'the forge of a village that has one is drawn there');
    // (what is no place is none)
    for (const no of [[0.2], [0.2, NaN], '0.2,0.3', {}]) { setWorkshopPlace(no); assert.deepEqual(workshopSpots(2), spots[2], JSON.stringify(no)); }
  } finally { setWorkshopPlace(null); }
  assert.deepEqual([0, 1, 2, 3].map(workshopSpots), spots, 'given back');
  assert.deepEqual(drawn(village), villageOfOld);
});
