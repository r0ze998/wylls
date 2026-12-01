// The seams the board's own painters have for the living map (workstream 07): a setter, an option, a hook — each of
// which does nothing until something sets it. Nothing of the page sets one yet: the modules that will (the living
// map's own folder) come to the main line with later units. So the seams are held here as they stand alone, by what
// can be told WITHOUT a picture of the main line to lay beside them:
//   THE DEFAULTS        each seam that can be asked is off as its module loads; a painter that takes an option draws,
//                       with the option's neutral word said, what it draws with nothing said; and where the neutral
//                       word alone would not show a default gone wrong, a property of the default itself (a tag is
//                       centred on its place; a character stands at its first place; a kept picture has three
//                       variants, stops at its last step, is gilded for the viewer's own keep; the workshop stands at
//                       its place among the annexes; a waiting scaffold is smaller and fainter).
//   SET AND GIVEN BACK  a seam that is set changes what its painter says or draws, and its neutral word gives back
//                       what was said or drawn before — call for call, on a canvas that keeps its calls. (What the
//                       living map will ask of each seam when it is taken off: `false`, `1`, `null`.)
//   THE FIGURE          the seams about a character's figure, drawn with its sheets stood in for (as the main line's
//                       own test of the characters does): what lies under it, the edge about it — standing,
//                       marching, and asked of the figure's painter itself.
// NOT held here — and why:
//   - that the lines the unit REWROTE draw what the main line's drew, where no seam's default is at stake: the plan of
//     a tile's fields (map/landuse.mjs: its crops, its parcels' depth), the order of a peak's two fields of snow
//     (map/relief.mjs), the pixel ratio the keeps' book hands on while a keep is taken (map/keeps.mjs), and every
//     changed line of the tile painter and of the map itself (map/sprites.mjs: the kept pictures' keys, a wood's
//     kept list, the low things on the ground, what covers a host; map/fmap.mjs: the caps of its kept canvases, where
//     the words under the viewer's character begin). There is no telling those without a "before": they were laid
//     beside the main-line commit the unit was cut from, module by module and call for call, before the merge — the
//     unit's note says with what, what of it was only read, and how to run it again (workstreams/07-player-experience/
//     living-map/UNIT-2-SEAMS.ja.md). After the merge nothing here holds them.
//   - the hooks on the map's own objects when they are SET (map/fmap.mjs `afar`, `apronMax`, `stillMax`;
//     map/sprites.mjs `landDetail`, `landOver`, `landCalm`, `landOwnsLow`, `landStanding`, `woodKinds`, `villageLook`,
//     `standSig`, `landDetailSig`): they are tested with what sets them, in the units that bring it.
//   - how each of the scaffold's four stages LOOKS (people/units.mjs: only that they are four pictures, and which of
//     them a share is); that the chimney `workshopSpots` tells is where the forge's chimney is drawn (only that the
//     spots move with the place).
// (This file loads the page's own painters: the key-free CI job runs it by its line in scripts/ci/node-key-reviewed.txt.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS, project } from '../../permutation-server/web/map.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { paintSmoke, setSmokeRule } from '../../permutation-server/web/frontier/fx/idle.mjs';
import { LEADER_MOTIONS } from '../../permutation-server/web/frontier/leader-motion-data.mjs';
import { paintBellTag } from '../../permutation-server/web/frontier/map/hostmarks.mjs';
import { KeepBoard, paintKeepFortress } from '../../permutation-server/web/frontier/map/keeps.mjs';
import { MARCHER, marcherTop, marcherUnit, paintMarcher, setMarcherEdge, setMarcherShare } from '../../permutation-server/web/frontier/map/marcher.mjs';
import { HERO, VILLAGE_SCALE } from '../../permutation-server/web/frontier/map/plates.mjs';
import { paintMountain, reliefSprite, setReliefDetail, setReliefKinds } from '../../permutation-server/web/frontier/map/relief.mjs';
import { paintFortArt, paintPalisadeArt, paintTowerArt } from '../../permutation-server/web/frontier/map/structures.mjs';
import { ANNEX_AT, VILLAGE, VILLAGE_PALETTE, fortressSprite, paintFortress, paintVillage, setVillageDetail, setWorkshopPlace, villageDetailStamp, villageSprite, workshopSpots } from '../../permutation-server/web/frontier/map/village.mjs';
import { BUILDING_FROM, paintPeople } from '../../permutation-server/web/frontier/people/crowds.mjs';
import { paintLeaderMotion } from '../../permutation-server/web/frontier/people/leader-motion.mjs';
import { CHARACTER_OUT, FADE_IN, characterBody, characterShare, characterSpot, characterSpots, characterTokens, paintCharacter, setBoardCharacters, setCharacterBeside, setCharacterEdge, setCharacterGround, setCharacterShare, villageShare } from '../../permutation-server/web/frontier/people/onboard.mjs';
import { scaffold, scaffoldStage, scaffoldStages, setScaffoldStages } from '../../permutation-server/web/frontier/people/units.mjs';

/**
 * A context that keeps every call by name and what it was made with, and everything that is set of it — and behaves
 * as a canvas where a painter reads back what it set (its opacity, its line's width), keeps and restores. It hands
 * out gradients whose stops are kept too, and measures words by their length. A kept picture that is drawn on it
 * (a stand-in canvas, below) is told by its size and every call that was made on it.
 */
function recorder() {
  const calls = [], stack = [];
  let look = { globalAlpha: 1, lineWidth: 1, font: '10px sans-serif', fillStyle: '#000', strokeStyle: '#000', lineCap: 'butt', lineJoin: 'miter', textAlign: 'start', textBaseline: 'alphabetic', shadowBlur: 0, shadowColor: 'rgba(0,0,0,0)', shadowOffsetX: 0, shadowOffsetY: 0,
    globalCompositeOperation: 'source-over', filter: 'none', imageSmoothingEnabled: true, lineDashOffset: 0, miterLimit: 10 };
  const plain = v => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toFixed(4) : String(v)) : typeof v === 'string' || typeof v === 'boolean' || v === null ? v : v === undefined ? null : Array.isArray(v) ? v.map(plain) : v?.gradient ? `gradient#${v.gradient}` : v instanceof SpareCanvas ? v.toJSON() : typeof v);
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
/** A stand-in for the canvas a painter keeps a picture on (`OffscreenCanvas`): its size, and every call made on it. */
class SpareCanvas {
  constructor(w, h) { this.width = w; this.height = h; this.g = recorder(); }
  getContext() { return this.g; }
  toJSON() { return { spare: [this.width, this.height], calls: this.g.calls }; }
}
/** Every call a painter makes on a fresh canvas. */
const drawn = fn => { const g = recorder(); fn(g); return g.calls; };
/**
 * A page's `Image`, stood in for as the main line's own test of the characters does (web-frontier-players.test.mjs):
 * every picture asked for is kept, and `loadSheets()` says of each sheet of a character that it has come, with the
 * size that sheet has (leader-motion-data.mjs). With it a character's figure is DRAWN here: one `drawImage` of an
 * object that stands for its sheet.
 */
const sheets = [];
class SheetImage { constructor() { sheets.push(this); } load(w, h) { this.width = w; this.height = h; this.onload?.(); } }
const loadSheets = () => { for (const img of sheets) { const m = LEADER_MOTIONS.find(x => img.src?.endsWith(`_${x.key}.webp`)), fine = /sprite@2x\//.test(img.src ?? ''); if (m && !img.width) img.load((fine ? 512 : 256) * (fine && m.key === 'idle' ? 8 : m.frames), fine ? 512 : 256); } };
/** Run `fn` with the page's global `name` standing as `value`, and give it back whatever happens. */
const withGlobal = async (name, value, fn) => { const was = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); try { return await fn(); } finally { if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name]; } };
/** Run `fn` with the two stand-ins a painter needs to keep a picture and to draw a character: the spare canvas and the page's `Image`. */
const standIns = fn => withGlobal('OffscreenCanvas', SpareCanvas, () => withGlobal('Image', SheetImage, fn));

/** A village's tile, as the tile painter's model has one (fx/idle.mjs paintSmoke, people/crowds.mjs paintPeople). */
const villageTile = (q, r, more = {}) => ({ q, r, x: 100 + q * 60, y: 80 + r * 40, p: 1, pq: 0, idx: 3 + q, site: 2 + q, state: 1, owner: 2, tier: 1, lv: 3, fog: 'sight', hero: false, ...more });
const frame = tiles => ({ t: 12.5, zoom: 1.2, px: 1 / 1.2, mode: 'full', tiles, view: { x: 100, y: 80, zoom: 1.2 }, size: { width: 1440, height: 900 } });
/** Four tiles: a held village in sight, the viewer's own, one that is not held, one that is not in sight. */
const TILES = [villageTile(0, 0), villageTile(1, 0, { hero: true }), villageTile(2, 0, { state: 0 }), villageTile(3, 0, { lv: 2 })];
const VILLAGE_OPTS = { tier: 2, faction: 3, annex: [1, 1, 1, 1, 1, 1, 2] };
const village = (g, more = {}) => paintVillage(g, 100, 80, 40, { ...VILLAGE_OPTS, ...more });
const fortress = (g, more = {}) => paintFortress(g, 100, 80, 40, { faction: 4, mine: true, ...more });
/** The people's painter with one building at the village of `villageTile(0, 0)`, its scaffold placed by the map. */
const building = (g, { queued = false, share = 0.3, scale = 1, alpha = 1, t = 12.5 } = {}) => paintPeople(g, { tiles: [villageTile(0, 0)], zoom: 1.2, t, ring: false, scaffoldAt: () => ({ x: 70, y: 95, scale, alpha }), constructions: [{ p: 1, q: 0, site: 2, share, queued, label: 'farm' }] });
/** The calls that are not the marker a stand-in painter leaves (a square of 3 at the origin). */
const MARK = [0, 0, 3, 3], mark = g => g.fillRect(...MARK);
const unmarked = calls => calls.filter(c => !(c[0] === 'fillRect' && MARK.every((v, i) => c[i + 1] === v)));
const marks = calls => calls.length - unmarked(calls).length;
const near = (a, b) => Math.abs(a - b) < 1e-9;

test('THE DEFAULTS: each seam that can be asked is off as its module loads — the scaffold\'s stages, the village\'s detail, the characters\' and the marchers\' size, the smoke\'s rule, a keep\'s look', () => {
  assert.equal(scaffoldStages(), false);
  assert.equal(villageDetailStamp(), 0, 'no detail was ever set');
  assert.equal(characterShare(), 1); assert.equal(villageShare(true), 1);
  assert.equal(villageShare(false), VILLAGE_SCALE / HERO.scale, 'another\'s character: in the proportion of its village to the viewer\'s');
  // (the marching figure at a zoom where its least size on the screen does not decide: its unit, whole…
  assert.equal(marcherUnit(1e9), MARCHER.unit);
  // …and far out, where it does: MARCHER.minPx tall on the screen, no more and no less)
  for (const zoom of [0.02, 0.1]) assert.ok(near(marcherTop(zoom, true) * zoom, MARCHER.minPx), `zoom ${zoom}`);
  // the smoke's rule: none — every village in view that is held smokes (decoration, as before the living map)
  const smoke = recorder();
  assert.equal(paintSmoke(smoke, frame(TILES)), 2, 'the two held villages in sight');
  assert.ok(smoke.calls.length > 0);
  // a keep's look: nothing says one — 0, and nothing is asked
  const keeps = new KeepBoard();
  assert.equal(keeps.fortLook, null);
  assert.equal(keeps.lookOf({ key: '4,-1', p: 4, q: -1 }), 0);
});

test('THE DEFAULTS, drawn: a painter that takes an option draws with its neutral word said what it draws with nothing said — and the default itself is the one of old where that can be told', () => standIns(async () => {
  // ---- a village, a fortress, a keep's fortress: `look` (0), and any look while no detail is set
  const villageOfOld = drawn(village), fortressOfOld = drawn(fortress);
  for (const look of [0, 1, 5]) { assert.deepEqual(drawn(g => village(g, { look })), villageOfOld, `a village asked for look ${look}`); assert.deepEqual(drawn(g => fortress(g, { look })), fortressOfOld, `a fortress asked for look ${look}`); }
  const keepOfOld = drawn(g => paintKeepFortress(g, 100, 80, 40, { faction: 1, mine: true, zoom: 1.15, dpr: 2 }));
  assert.ok(keepOfOld.some(c => c[0] === 'drawImage' && c[1]?.spare), 'a keep\'s fortress is drawn from its kept picture');
  for (const look of [0, 2]) assert.deepEqual(drawn(g => paintKeepFortress(g, 100, 80, 40, { faction: 1, mine: true, zoom: 1.15, dpr: 2, look })), keepOfOld, `a keep's fortress asked for look ${look}`);
  // (a kept picture is kept under a look only while a detail is set: the one picture, whatever look is asked for)
  assert.equal(villageSprite(61, { tier: 1, faction: 2, look: 2 }), villageSprite(61, { tier: 1, faction: 2 }));
  assert.equal(fortressSprite(61, { faction: 4, mine: true, look: 2 }), fortressSprite(61, { faction: 4, mine: true }));
  // …the viewer's own keep is gilded in its kept picture too (`mine` is handed on beside the look)
  assert.notDeepEqual(fortressSprite(61, { faction: 4, mine: true }).cv.toJSON(), fortressSprite(61, { faction: 4, mine: false }).cv.toJSON());
  assert.notDeepEqual(drawn(g => paintKeepFortress(g, 100, 80, 40, { faction: 1, mine: false, zoom: 1.15, dpr: 2 })), keepOfOld, 'another\'s keep is not the viewer\'s own');
  // …and with no detail set a kept picture is never made finer than the last of its steps (280 px a unit)
  const B = VILLAGE.box;
  assert.equal(villageSprite(400, { tier: 1, faction: 2 }).cv.width, Math.ceil((B.left + B.right) * 280));
  // ---- the kit with no detail: a detail that changes nothing is the kit of old (its pieces are drawn from the
  // options as given), and the S1 structures that draw with the kit are handed none
  setVillageDetail({ shape: (kind, o) => o });
  try { assert.deepEqual(drawn(village), villageOfOld, 'a `shape` that gives the options back'); assert.deepEqual(drawn(fortress), fortressOfOld); } finally { setVillageDetail(null); }
  setVillageDetail({ shape: () => undefined });
  try { assert.deepEqual(drawn(village), villageOfOld, 'a `shape` that says nothing'); } finally { setVillageDetail(null); }
  // ---- where the workshop stands with no place given: its place among the annexes, by the village's ring
  for (const tier of [0, 1, 2, 3]) {
    const k = VILLAGE.ring[tier] / 0.78, foot = workshopSpots(tier).foot;
    assert.ok(near(foot[0], ANNEX_AT[6][0] * k) && near(foot[1], ANNEX_AT[6][1] * k * VILLAGE_PALETTE.F), `tier ${tier}`);
  }
  // ---- a tag (map/hostmarks.mjs): centred on its place, `start: false` or nothing said
  const tagAt = (more = {}) => { let box; const calls = drawn(g => { box = paintBellTag(g, 100, 80, 'turn 44', { zoom: 1, place: 'below', size: 12, ...more }); }); return { calls, box }; };
  const tagOfOld = tagAt();
  assert.deepEqual(tagAt({ start: false }), tagOfOld);
  assert.ok(near(tagOfOld.box.x + tagOfOld.box.w / 2, 100), 'centred on x');
  // ---- the scaffold (people/units.mjs, people/crowds.mjs): off, a share handed to it says nothing; an item that
  // waits is drawn smaller and fainter, as the map places it
  const frameOfOld = drawn(g => scaffold(g, 100, 80, 30, 0.4));
  assert.ok(frameOfOld.length > 0);
  for (const share of [null, 0, 0.5, 1]) assert.deepEqual(drawn(g => scaffold(g, 100, 80, 30, 0.4, share)), frameOfOld, `off: the scaffold it always was, handed the share ${share}`);
  const waiting = drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78 }));
  assert.ok(waiting.length > 0);
  assert.deepEqual(drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78, share: 0.9 })), waiting, 'off: whatever share the item has');
  assert.notDeepEqual(drawn(g => building(g, { queued: true, scale: 0.86, alpha: 0.78 })), waiting, 'the smaller size the map gives it is taken');
  assert.notDeepEqual(drawn(g => building(g, { queued: true, scale: 0.74, alpha: 1 })), waiting, 'the faintness the map gives it is taken');
  assert.ok(waiting.some(c => c[0] === '=globalAlpha' && c[1] === 0.78));
  // ---- the mountains and the trees (map/relief.mjs): a kept picture of each of the three kinds, in three variants;
  // of a kind nobody knows, none (that a peak has its grain's lines is seen where they are taken away, below)
  for (const kind of ['mountain', 'fir', 'leaf']) {
    const [a, b, c] = [0, 1, 2].map(v => reliefSprite(kind, 40, v));
    assert.ok(a?.cv && b?.cv && c?.cv, kind);
    assert.equal(new Set([a, b, c]).size, 3, `${kind}: three pictures`);
    assert.equal(reliefSprite(kind, 40, 3), a, `${kind}: the fourth is the first`);
  }
  assert.equal(reliefSprite('reed', 40, 0), null);
  // ---- where a character stands (people/onboard.mjs): at the first of its usual places, nothing asked
  const centre = { x: 300, y: 200 };
  for (const own of [true, false]) for (const tier of [0, 2]) {
    const usual = characterSpots(own, tier), spot = characterSpot(centre, own, [], tier);
    assert.ok(near(spot.x, centre.x + usual[0][0] * RADIUS) && near(spot.y, centre.y + usual[0][1] * RADIUS), `own ${own} tier ${tier}: the first place`);
    assert.equal('asked' in spot, false);
    assert.deepEqual(characterSpot(centre, own, [], tier, { beyond: null }), spot);
  }
}));

test('SET AND GIVEN BACK: a seam that is set changes what its painter says or draws, and its neutral word gives back what was there before — the scaffold, the smoke, the two sizes, the village\'s detail and its looks, the workshop\'s place, the relief\'s detail and kinds, a keep\'s look, where a tag begins, where a character stands', () => standIns(async () => {
  // ---- the scaffold's stages (people/units.mjs), and the people's painter with them (people/crowds.mjs)
  const frameOfOld = drawn(g => scaffold(g, 100, 80, 30, 0.4));
  const waitingOfOld = drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78 }));
  setScaffoldStages(true);
  try {
    assert.equal(scaffoldStages(), true);
    const stages = [0, 0.3, 0.6, 0.9].map(share => drawn(g => scaffold(g, 100, 80, 30, 0.4, share)));
    for (const s of stages) assert.notDeepEqual(s, frameOfOld, 'on, with a share: the building as far along as it is');
    assert.equal(new Set(stages.map(s => JSON.stringify(s))).size, 4, 'four states, each its own picture');
    assert.deepEqual(drawn(g => scaffold(g, 100, 80, 30, 0.4)), frameOfOld, 'on, with no share handed: the scaffold of old all the same');
    // an item that waits is the staked plot — no wall on it —, at full strength and never under 0.86 of its size,
    // whatever its share; the one being built begins a stage on (BUILDING_FROM): never taken for one that waits
    const waits = drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78, t: 0 }));
    assert.notDeepEqual(waits, waitingOfOld);
    assert.equal(waits.filter(c => c[0] === 'strokeRect').length, 0, 'a plot: no wall');
    assert.deepEqual(drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78, t: 0, share: 0.9 })), waits);
    assert.deepEqual(drawn(g => building(g, { queued: true, scale: 0.86, alpha: 1, t: 0 })), waits, 'at full strength, and no smaller than 0.86');
    assert.notDeepEqual(drawn(g => building(g, { queued: true, scale: 1, alpha: 1, t: 0 })), waits);
    const begun = drawn(g => building(g, { queued: false, scale: 0.86, alpha: 1, t: 0, share: 0 }));
    assert.notDeepEqual(begun, waits, 'being built, at no share yet: its first course is laid');
    assert.ok(begun.filter(c => c[0] === 'strokeRect').length > 0);
    assert.equal(scaffoldStage(BUILDING_FROM), 1);
    assert.notDeepEqual(drawn(g => building(g, { queued: false, scale: 0.86, alpha: 1, t: 0, share: 0.95 })), begun, '…and further along as its share grows');
  } finally { setScaffoldStages(false); }
  assert.equal(scaffoldStages(), false);
  assert.deepEqual(drawn(g => scaffold(g, 100, 80, 30, 0.4, 0.5)), frameOfOld, 'given back');
  assert.deepEqual(drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78 })), waitingOfOld, 'given back');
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
    assert.ok(near(villageShare(false), otherShare * 0.6), 'another\'s character keeps its proportion to the viewer\'s');
    // (what is no size is the one size)
    for (const no of [0, -1, NaN, Infinity, '0.5', null, undefined]) { setCharacterShare(no); assert.equal(characterShare(), 1, String(no)); }
  } finally { setCharacterShare(1); }
  assert.deepEqual([characterShare(), villageShare(true), villageShare(false)], [1, 1, otherShare], 'given back');
  setMarcherShare(0.6);
  try {
    assert.ok(near(marcherUnit(1e9), MARCHER.unit * 0.6));
    // (far out, its least size on the screen is that share of the least size too)
    assert.ok(near(marcherTop(0.02, true) * 0.02, MARCHER.minPx * 0.6));
    for (const no of [0, -1, NaN, Infinity, '0.5', null, undefined]) { setMarcherShare(no); assert.equal(marcherUnit(1e9), MARCHER.unit, String(no)); }
  } finally { setMarcherShare(1); }
  assert.equal(marcherUnit(1e9), MARCHER.unit, 'given back');

  // ---- what is drawn over the village's kit (map/village.mjs): its painters are called by the kit, each after the
  // thing it names; taken away, the village of old. The stamp only ever goes on.
  const villageOfOld = drawn(village), fortressOfOld = drawn(fortress), towerOfOld = drawn(g => paintTowerArt(g, 100, 80, 40, { faction: 0 })), stamp = villageDetailStamp();
  const keptOfOld = villageSprite(100, VILLAGE_OPTS), keptFortOfOld = fortressSprite(61, { faction: 4, mine: true });
  const seen = new Set(), looks = [];
  setVillageDetail({
    house: g => { seen.add('house'); mark(g); }, tower: () => { seen.add('tower'); }, keep: () => { seen.add('keep'); }, ring: () => { seen.add('ring'); }, annex: i => { seen.add(`annex ${i}`); },
    village: o => { seen.add(`village tier ${o.tier}`); }, structure: (kind, g) => { seen.add(`structure ${kind}`); mark(g); },
    begin: o => { seen.add(o.fortress ? 'begin a fortress' : `begin tier ${o.tier}`); looks.push(o.look); }, end: () => { seen.add('end'); },
  });
  try {
    assert.equal(villageDetailStamp(), stamp + 1);
    const withDetail = drawn(village);
    assert.notDeepEqual(withDetail, villageOfOld);
    drawn(fortress);
    assert.deepEqual([...seen].sort(), ['annex 0', 'annex 1', 'annex 2', 'annex 3', 'annex 4', 'annex 5', 'annex 6', 'begin a fortress', 'begin tier 2', 'end', 'house', 'keep', 'ring', 'tower', 'village tier 2']);
    // (the detail's own calls come on top: without them, the village of old — nothing of the kit's own is drawn otherwise)
    assert.ok(marks(withDetail) > 0);
    assert.deepEqual(unmarked(withDetail), villageOfOld);
    // the S1 structures that draw with the kit hand their own pieces to the detail's `structure`
    for (const [kind, paint] of [['tower', paintTowerArt], ['palisade', paintPalisadeArt], ['fort', paintFortArt]]) {
      const plainly = (setVillageDetail(null), drawn(g => paint(g, 100, 80, 40, { faction: 0 })));
      setVillageDetail({ structure: (k, g) => { seen.add(`structure ${k}`); mark(g); } });
      const fine = drawn(g => paint(g, 100, 80, 40, { faction: 0 }));
      assert.ok(seen.has(`structure ${kind}`), kind);
      assert.equal(marks(fine), 1, kind); assert.deepEqual(unmarked(fine), plainly, kind);
    }
    // a `shape` that changes a house's measures changes the houses (its answer is what the kit draws from)
    setVillageDetail({ shape: (kind, o) => (kind === 'house' ? { ...o, h: (o.h ?? 0.11) * 1.5 } : o) });
    assert.notDeepEqual(drawn(village), villageOfOld, 'taller houses');
    // the looks: handed to `begin` — a village's, a fortress's, a keep's by way of its fortress — and a kept picture
    // under each (made anew when the detail was set: finer by two steps, and not the picture of old)
    looks.length = 0;
    setVillageDetail({ begin: o => { looks.push([o.fortress ? 'fortress' : 'village', o.look]); } });
    village(recorder(), { look: 3 }); fortress(recorder(), { look: 2 });
    paintKeepFortress(recorder(), 100, 80, 40, { faction: 1, mine: true, zoom: 1.15, dpr: 2, look: 4 });
    assert.deepEqual(looks, [['village', 3], ['fortress', 2], ['fortress', 4]]);
    const kept = villageSprite(100, VILLAGE_OPTS);
    assert.notEqual(kept, keptOfOld, 'a picture kept without the detail is not shown with it');
    assert.notEqual(villageSprite(100, { ...VILLAGE_OPTS, look: 2 }), kept, 'a picture of its own under a look');
    assert.equal(villageSprite(100, { ...VILLAGE_OPTS, look: 2 }), villageSprite(100, { ...VILLAGE_OPTS, look: 2 }));
    assert.notEqual(fortressSprite(61, { faction: 4, mine: true }), keptFortOfOld);
    assert.notEqual(fortressSprite(61, { faction: 4, mine: true, look: 2 }), fortressSprite(61, { faction: 4, mine: true }));
    const B = VILLAGE.box;
    assert.equal(villageSprite(400, { tier: 1, faction: 2 }).cv.width, Math.ceil((B.left + B.right) * 420), 'two steps finer with a detail');
  } finally { setVillageDetail(null); }
  assert.ok(villageDetailStamp() > stamp + 1, 'the stamp goes on when the detail is taken away too: a picture kept with it is not shown without it');
  assert.deepEqual(drawn(village), villageOfOld, 'given back');
  assert.deepEqual(drawn(fortress), fortressOfOld, 'given back');
  assert.deepEqual(drawn(g => paintTowerArt(g, 100, 80, 40, { faction: 0 })), towerOfOld, 'given back');
  assert.deepEqual(villageSprite(100, VILLAGE_OPTS).cv.toJSON(), keptOfOld.cv.toJSON(), 'the kept picture of old, made anew');
  assert.deepEqual(fortressSprite(61, { faction: 4, mine: true }).cv.toJSON(), keptFortOfOld.cv.toJSON());
  // (what is no set of painters is none)
  setVillageDetail('fine');
  assert.deepEqual(drawn(village), villageOfOld);
  setVillageDetail(null);

  // ---- where the workshop stands in a village's picture (map/village.mjs)
  const spots = [0, 1, 2, 3].map(workshopSpots);
  for (const s of spots) { assert.equal(s.chimney.length, 2); assert.equal(s.door.length, 4); assert.equal(s.foot.length, 2); }
  // (a village with a school and no workshop: the workshop's place is not its concern)
  const school = g => village(g, { annex: [0, 0, 0, 0, 0, 1, 0] }), schoolOfOld = drawn(school), keptBefore = villageSprite(100, VILLAGE_OPTS);
  setWorkshopPlace([0.2, 0.3]);
  try {
    // (a place given is the same for every tier, as the standard's is: the foot there, the chimney and the door with it)
    for (const tier of [0, 1, 2, 3]) {
      const s = workshopSpots(tier);
      assert.ok(near(s.foot[0], 0.2) && near(s.foot[1], 0.3 * VILLAGE_PALETTE.F), `tier ${tier}`);
      assert.ok(near(s.chimney[0] - s.foot[0], spots[tier].chimney[0] - spots[tier].foot[0]) && near(s.chimney[1] - s.foot[1], spots[tier].chimney[1] - spots[tier].foot[1]), `tier ${tier}: the chimney moves with it`);
    }
    assert.notDeepEqual(drawn(village), villageOfOld, 'the forge of a village that has one is drawn there');
    assert.deepEqual(drawn(school), schoolOfOld, 'no other building moves');
    assert.notEqual(villageSprite(100, VILLAGE_OPTS), keptBefore, 'a picture kept with the forge elsewhere is not shown');
    // (what is no place is none)
    for (const no of [[0.2], [0.2, NaN], '0.2,0.3', {}]) { setWorkshopPlace(no); assert.deepEqual(workshopSpots(2), spots[2], JSON.stringify(no)); }
  } finally { setWorkshopPlace(null); }
  assert.deepEqual([0, 1, 2, 3].map(workshopSpots), spots, 'given back');
  assert.deepEqual(drawn(village), villageOfOld);

  // ---- what draws the mountains and the trees more finely, and kinds of its own (map/relief.mjs)
  const peak = g => paintMountain(g, 100, 80, 40, { variant: 1 }), peakOfOld = drawn(peak), keptPeak = reliefSprite('mountain', 40, 1);
  const strokes = calls => calls.filter(c => c[0] === 'stroke').length;
  const seenPeaks = [];
  setReliefDetail({ grain: false, peak: (g, o) => { seenPeaks.push(o.u); mark(g); } });
  try {
    const fine = drawn(peak);
    assert.ok(seenPeaks.length > 0 && marks(fine) === seenPeaks.length, 'its `peak` is called for every peak');
    assert.ok(strokes(fine) < strokes(peakOfOld), 'with `grain: false` the peaks\' own thin lines are left out');
    assert.notEqual(reliefSprite('mountain', 40, 1), keptPeak, 'a picture kept without the detail is not shown with it');
    // (`grain` may be a function of the peak's size; saying nothing of it leaves the lines)
    setReliefDetail({ grain: () => false });
    assert.equal(strokes(drawn(peak)), strokes(fine));
    setReliefDetail({});
    assert.deepEqual(drawn(peak), peakOfOld);
  } finally { setReliefDetail(null); }
  assert.deepEqual(drawn(peak), peakOfOld, 'given back');
  assert.deepEqual(reliefSprite('mountain', 40, 1).cv.toJSON(), keptPeak.cv.toJSON());
  const reeds = [];
  setReliefKinds({ reed: { paint: (g, x, y, u, o) => { reeds.push(o.variant); mark(g); }, box: { left: 0.5, right: 0.5, top: 1, bottom: 0.25 }, variants: 2 }, fir: { paint: () => { throw new Error('a name of the board\'s own is never taken from outside'); }, box: { left: 1, right: 1, top: 1, bottom: 1 }, variants: 1 } });
  try {
    const reed = reliefSprite('reed', 40, 0);
    assert.ok(reed?.cv, 'a kind that was set has its kept picture');
    assert.deepEqual([reed.ox, reed.oy, reed.w, reed.h], [0.5, 1, 1, 1.25], 'in its own box');
    assert.equal(reliefSprite('reed', 40, 2), reed, 'of its own number of variants');
    assert.notEqual(reliefSprite('reed', 40, 1), reed);
    assert.deepEqual(reeds, [0, 1]);
    assert.ok(reliefSprite('fir', 40, 0)?.cv, 'the board\'s own fir');
    assert.equal(reliefSprite('rush', 40, 0), null, 'a kind nobody set');
  } finally { setReliefKinds(null); }
  assert.equal(reliefSprite('reed', 40, 0), null, 'given back');

  // ---- a keep's look (map/keeps.mjs): what `fortLook` says of a row, when it says a whole number above 0
  const keeps = new KeepBoard(), row = { key: '4,-1', p: 4, q: -1 };
  keeps.fortLook = r => (r === row ? 3 : 0);
  assert.equal(keeps.lookOf(row), 3);
  for (const no of [0, -2, 1.5, NaN, '2', null, undefined]) { keeps.fortLook = () => no; assert.equal(keeps.lookOf(row), 0, String(no)); }
  keeps.fortLook = 'all'; assert.equal(keeps.lookOf(row), 0, 'what is no function says nothing');
  keeps.fortLook = null; assert.equal(keeps.lookOf(row), 0, 'given back');

  // ---- where a tag begins (map/hostmarks.mjs): `start` — at its place, running to the right
  const tag = (more = {}) => paintBellTag(recorder(), 100, 80, 'turn 44', { zoom: 1, place: 'below', size: 12, ...more });
  const centred = tag(), begun = tag({ start: true });
  assert.ok(near(begun.x, 100), 'it begins at x');
  assert.ok(near(begun.w, centred.w) && near(begun.x - centred.x, centred.w / 2));

  // ---- where a character stands (people/onboard.mjs characterSpot `beyond`; setCharacterBeside for the viewer's own)
  const centre = { x: 300, y: 200 }, usual = characterSpots(true, 2), body = characterBody(villageShare(true));
  const at = i => ({ x: centre.x + usual[i][0] * RADIUS, y: centre.y + usual[i][1] * RADIUS });
  const stands = (spot, p, what) => assert.ok(near(spot.x, p.x) && near(spot.y, p.y), what);
  // (something stands at the first place: a body clear of its far side, level with where it was)
  const past = characterSpot(centre, true, [], 2, { beyond: { x: centre.x + 50, half: 10 } });
  stands(past, { x: centre.x + 60 + (CHARACTER_OUT.gap + body.half) * RADIUS, y: at(0).y }, 'beyond what stands there');
  assert.equal('asked' in past, false, 'the places were not asked for in another order');
  // (the places in another order of preference — the last, on the village's own tile, stays last whatever is asked)
  const second = characterSpot(centre, true, [], 2, { beyond: { x: NaN, half: 0, order: [1, 0] } });
  stands(second, at(1), 'the second place first'); assert.equal(second.asked, true);
  const lastAsked = characterSpot(centre, true, [], 2, { beyond: { x: NaN, half: 0, order: [usual.length - 1] } });
  stands(lastAsked, at(0), 'the last place is not to be asked for first'); assert.equal('asked' in lastAsked, false);
  // (places of the asker's own are tried before the usual ones)
  const own = characterSpot(centre, true, [], 2, { beyond: { x: NaN, half: 0, places: [[0.5, 0.25]] } });
  stands(own, { x: centre.x + 0.5 * RADIUS, y: centre.y + 0.25 * RADIUS }, 'a place of the asker\'s own'); assert.equal(own.asked, true);
  // on the board: `setCharacterBeside` is asked for the viewer's own village — its middle, its tier, the hosts' unit
  const hex = tileHex(1, 0, 30), middle = project(hex.q, hex.r);
  setBoardCharacters([{ p: 1, q: 0, tile: 30, faction: 0, own: true, tier: 2 }, { p: 1, q: 0, tile: 3, faction: 2, own: false, tier: 1 }]);
  const tokensNow = () => characterTokens({ p: 1, q: 0, tokens: [], villages: new Set([3]), heroTiles: new Set([30]), now: 1000, level: 'reduced' });
  const tokensOfOld = tokensNow(), mine = t => t.find(x => x.character.own);
  assert.equal(tokensOfOld.length, 2);
  stands(mine(tokensOfOld), { x: middle.x + usual[0][0] * RADIUS, y: middle.y + usual[0][1] * RADIUS }, 'the viewer\'s own, at its first place');
  assert.equal('asked' in mine(tokensOfOld).character, false);
  const besideAsked = [];
  setCharacterBeside((c, o) => { besideAsked.push([c.x, c.y, o.tier, typeof o.unit]); return { x: c.x + 50, half: 10 }; });
  try {
    const moved = tokensNow();
    assert.deepEqual(besideAsked, [[middle.x, middle.y, 2, 'number']], 'asked once, for the viewer\'s own village');
    stands(mine(moved), { x: middle.x + 60 + (CHARACTER_OUT.gap + body.half) * RADIUS, y: middle.y + usual[0][1] * RADIUS }, 'beyond what stands at its first place');
    assert.deepEqual(moved.find(x => !x.character.own), tokensOfOld.find(x => !x.character.own), 'another\'s character stands where it stood');
    // (what is no function is nothing)
    setCharacterBeside('forge');
    assert.deepEqual(tokensNow(), tokensOfOld);
  } finally { setCharacterBeside(null); }
  assert.deepEqual(tokensNow(), tokensOfOld, 'given back');
}));

test('THE FIGURE: what lies under a character and the edge about its figure — nothing by default; set, each is asked once and the figure is the same; given back, the picture of old (standing, marching, and the figure\'s own painter)', () => standIns(async () => {
  setBoardCharacters([{ p: 1, q: 0, tile: 30, faction: 0, own: true, tier: 2 }]);
  const token = characterTokens({ p: 1, q: 0, tokens: [], villages: new Set(), heroTiles: new Set([30]), now: 1000, level: 'reduced' })[0];
  // (a figure comes in over a moment from the first picture its sheet is here for: painted once to ask for the
  // sheets, said to have come, painted once more at that moment — and asked of from then on, when it is there)
  const stand = (g, now = 10) => paintCharacter(g, token, { s: 30, t: 0.6, now, level: 'full' });
  const lead = g => paintMarcher(g, { x: 100, y: 80, face: 1, kind: 'lead', i: 0 }, { zoom: 1.15, faction: 0, now: 4321 });
  const figure = (g, more = {}) => paintLeaderMotion(g, 100, 80, 30, { leader: 'aster', motion: 'idle', ...more });
  stand(recorder()); lead(recorder()); figure(recorder());
  loadSheets();
  stand(recorder());
  const there = 10 + FADE_IN + 0.1, standing = g => stand(g, there);
  const pictures = () => Object.fromEntries([['standing', standing], ['leading', lead], ['figure', figure]].map(([k, fn]) => { let back; const calls = drawn(g => { back = fn(g); }); return [k, { back, calls }]; }));
  const ofOld = pictures();
  for (const [k, p] of Object.entries(ofOld)) { assert.equal(p.back, true, `${k}: the figure is drawn`); assert.equal(p.calls.filter(c => c[0] === 'drawImage').length, 1, `${k}: one figure`); }
  // ---- the figure's own painter: `edge: null`, or nothing said
  assert.deepEqual(drawn(g => figure(g, { edge: null })), ofOld.figure.calls);
  const laid = [];
  const edged = drawn(g => figure(g, { edge: (ctx, image, sx, cell, x, y, width, devicePx) => { laid.push([typeof image, sx, cell, x < 0, y < 0, width > 0, devicePx > 0]); mark(ctx); } }));
  assert.equal(laid.length, 1, 'an edge handed to it is asked once');
  assert.deepEqual(laid[0].slice(3), [true, true, true, true], 'with where the frame is about to be drawn, and how wide');
  assert.deepEqual(unmarked(edged), ofOld.figure.calls, 'and the frame is drawn as it is');
  assert.ok(edged.findIndex(c => c[0] === 'fillRect' && MARK.every((v, i) => c[i + 1] === v)) < edged.findIndex(c => c[0] === 'drawImage'), 'under the frame: before it');
  // ---- the ground under a standing character: says `true` — its shadow and its ring are not drawn; anything else — they are
  const groundAsked = [];
  setCharacterGround((ctx, x, y, u, o) => { groundAsked.push([typeof x, typeof y, u > 0, o.own, o.alpha]); mark(ctx); return true; });
  try {
    const own = drawn(standing);
    assert.deepEqual(groundAsked, [['number', 'number', true, true, 1]], 'asked once, with where the character stands');
    assert.ok(unmarked(own).length < ofOld.standing.calls.length, 'the shadow and the ring are left to it');
    assert.equal(own.filter(c => c[0] === 'drawImage').length, 1, 'the figure all the same');
    setCharacterGround(ctx => { mark(ctx); return false; });
    assert.deepEqual(unmarked(drawn(standing)), ofOld.standing.calls, 'one that says it has not drawn it: the shadow and the ring as they are');
    setCharacterGround('plinth');
    assert.deepEqual(drawn(standing), ofOld.standing.calls, 'what is no function is nothing');
  } finally { setCharacterGround(null); }
  assert.deepEqual(drawn(standing), ofOld.standing.calls, 'given back');
  // ---- the edge about the figure, standing and marching: each set by its own setter
  for (const [what, set, paint, old] of [['standing', setCharacterEdge, standing, ofOld.standing.calls], ['marching', setMarcherEdge, lead, ofOld.leading.calls]]) {
    let asked = 0;
    set(ctx => { asked++; mark(ctx); });
    try {
      const fine = drawn(paint);
      assert.equal(asked, 1, `${what}: asked once`);
      assert.equal(marks(fine), 1); assert.deepEqual(unmarked(fine), old, `${what}: the picture of old besides`);
      set('dark');
      assert.deepEqual(drawn(paint), old, `${what}: what is no function is nothing`);
    } finally { set(null); }
    assert.deepEqual(drawn(paint), old, `${what}: given back`);
  }
  // (each setter its own figure: the standing character's edge is not the marching one's)
  setCharacterEdge(mark);
  try { assert.deepEqual(drawn(lead), ofOld.leading.calls); } finally { setCharacterEdge(null); }
  setMarcherEdge(mark);
  try { assert.deepEqual(drawn(standing), ofOld.standing.calls); } finally { setMarcherEdge(null); }
}));
