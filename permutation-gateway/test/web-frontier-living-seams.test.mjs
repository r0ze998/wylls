// The seams the board's own painters have for the living map (workstream 07): a setter, an option, a hook — each of
// which does nothing until something sets it —, and the one the page's stage has (fx/stage.mjs setRecruitsElsewhere,
// unit 6: whose the recruits of an order to train are as it lands). The living map's own folder sets them while it is
// on (living/index.mjs; that it gives each back is held by web-frontier-living-switch.test.mjs) — when this file was
// written, with unit 2, nothing of the page set one yet. The seams are held here as they stand alone, by what can be
// told WITHOUT a picture of the main line to lay beside them:
//   THE DEFAULTS        each seam that can be asked is off as its module loads (asked at the top of this file, before
//                       any test); and, drawn: an option's neutral word said is nothing said, and — where the neutral
//                       word alone would not show a default gone wrong — a property of the default itself (a tag is
//                       centred on its place; a character stands at its first place, and on its own tile where
//                       nothing else is open; a kept picture's variants are different pictures, and the viewer's own
//                       keep is gilded in its; the workshop stands at its place among the annexes; a waiting scaffold
//                       is smaller and fainter; under a standing character, its shadow and its ring).
//   SET AND GIVEN BACK  a seam that is set changes what its painter says or draws, and its neutral word gives back
//                       what was said or drawn before — call for call, on a canvas that keeps its calls — and the
//                       pictures that were kept while it was set are not served after it. (What the living map will
//                       ask of each seam when it is taken off: `false`, `1`, `null`.)
//   THE FIGURE          the seams about a character's figure, drawn with its sheets stood in for (as the main line's
//                       own test of the characters does): what lies under it, the edge about it — standing,
//                       marching, and asked of the figure's painter itself.
//   THE STAGE'S SEAM    an order to train that lands: the stage walks its recruits in — a file, its line, a drum —
//                       unless the seam says they are walked in elsewhere, and then plays the landing alone; played on
//                       the effects engine, on a page just large enough for it (as the main line's own test of the
//                       set pieces does).
// NOT held here — and why:
//   - that the lines the unit REWROTE draw what the main line's drew, wherever no seam's default decides it. To make
//     room for a seam, a call or a default was written again in twelve of the fourteen modules (fx/idle.mjs and
//     map/structures.mjs only gained lines, each behind its seam's default): the plan of a
//     tile's fields (map/landuse.mjs), a peak's snow and the painter a kept picture is made by (map/relief.mjs), a
//     house's own defaults, the annexes' places and the step a kept picture is made at (map/village.mjs), the pixel
//     ratio a keep's picture is made for (map/keeps.mjs), what the marching leader and the standing character are
//     handed besides their edge (map/marcher.mjs, people/onboard.mjs), a waiting scaffold's stillness
//     (people/crowds.mjs), and every changed line of the tile painter and of the map itself (map/sprites.mjs,
//     map/fmap.mjs). There is no telling those without a "before". They were laid beside the main-line commit the
//     unit was cut from, module by module and call for call, before the merge — the unit's note says with what, what
//     of it was only read, and how to run it again (workstreams/07-player-experience/living-map/UNIT-2-SEAMS.ja.md).
//     The independent check's rewrites of such lines (it tried 49, then 16 more) are examples of the class, not a
//     list of it: this file catches 33 of the 49 and 3 of the 16. After the merge nothing here holds the rest.
//   - the hooks on the map's own objects when they are SET (map/fmap.mjs `afar`, `apronMax`, `stillMax`;
//     map/sprites.mjs `landDetail`, `landOver`, `landCalm`, `landOwnsLow`, `landStanding`, `woodKinds`, `villageLook`,
//     `standSig`, `landDetailSig`): they are tested with what sets them, in the units that bring it.
//   - how each of the scaffold's four stages LOOKS (people/units.mjs: only that they are four pictures, which of
//     them a share is, and that a waiting item is none of those a building under way is); that the chimney
//     `workshopSpots` tells is where the forge's chimney is drawn (only that the spots move with the place).
// (This file loads the page's own painters: the key-free CI job runs it by its line in scripts/ci/node-key-reviewed.txt.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS, project } from '../../permutation-server/web/map.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { createBus } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { createClock } from '../../permutation-server/web/frontier/fx/clock.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { paintSmoke, setSmokeRule } from '../../permutation-server/web/frontier/fx/idle.mjs';
import { installStage, recruitsElsewhere, setRecruitsElsewhere } from '../../permutation-server/web/frontier/fx/stage.mjs';
import { LEADER_MOTIONS } from '../../permutation-server/web/frontier/leader-motion-data.mjs';
import { paintBellTag } from '../../permutation-server/web/frontier/map/hostmarks.mjs';
import { KeepBoard, paintKeepFortress } from '../../permutation-server/web/frontier/map/keeps.mjs';
import { MARCHER, marcherTop, marcherUnit, paintMarcher, setMarcherEdge, setMarcherShare } from '../../permutation-server/web/frontier/map/marcher.mjs';
import { HERO, VILLAGE_SCALE } from '../../permutation-server/web/frontier/map/plates.mjs';
import { paintMountain, reliefSprite, setReliefDetail, setReliefKinds } from '../../permutation-server/web/frontier/map/relief.mjs';
import { paintFortArt, paintPalisadeArt, paintTowerArt } from '../../permutation-server/web/frontier/map/structures.mjs';
import { ANNEX_AT, VILLAGE, VILLAGE_PALETTE, fortressSprite, paintFortress, paintVillage, setVillageDetail, setWorkshopPlace, villageDetailStamp, villageSprite, workshopSpots } from '../../permutation-server/web/frontier/map/village.mjs';
import { BUILDING_FROM, paintPeople } from '../../permutation-server/web/frontier/people/crowds.mjs';
import { paintContactShadow, paintLeaderMotion } from '../../permutation-server/web/frontier/people/leader-motion.mjs';
import { CHARACTER_OUT, FADE_IN, characterBody, characterShare, characterSpot, characterSpots, characterTokens, paintCharacter, paintYoursRing, setBoardCharacters, setCharacterBeside, setCharacterEdge, setCharacterGround, setCharacterShare, villageShare } from '../../permutation-server/web/frontier/people/onboard.mjs';
import { scaffold, scaffoldStage, scaffoldStages, setScaffoldStages } from '../../permutation-server/web/frontier/people/units.mjs';

/** An order of this browser's own to train, as the page's stage has it: set out with its kind and its count, and as it lands. */
const TRAIN = Object.freeze({ id: 'Train#1', name: 'Train', faction: 0, tile: Object.freeze({ p: 2, q: 0, tile: 7 }), unit: 1, n: 300 });
/** What each seam that can be asked says as its module loads: asked here, before any test has set anything. */
const AT_LOAD = Object.freeze({ stages: scaffoldStages(), stamp: villageDetailStamp(), share: characterShare(), own: villageShare(true), other: villageShare(false), marcher: marcherUnit(1e9), recruits: recruitsElsewhere(TRAIN) });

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
/** A kept picture as a plain value: the calls that made it (its stand-in canvas holds a Proxy, which no comparison should be handed). */
const picture = kept => JSON.stringify(kept.cv.toJSON());
/**
 * A page's `Image`, stood in for as the main line's own test of the characters does (web-frontier-players.test.mjs):
 * every picture asked for is kept, and `loadSheets()` says of each sheet of a character that it has come, with the
 * size that sheet has (leader-motion-data.mjs). With it a character's figure is DRAWN here: a `drawImage` of an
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
/** Five tiles: a held village in sight, the viewer's own, one that is not held, one that is not in sight, another of the viewer's own. */
const TILES = [villageTile(0, 0), villageTile(1, 0, { hero: true }), villageTile(2, 0, { state: 0 }), villageTile(3, 0, { lv: 2 }), villageTile(4, 0, { hero: true })];
const VILLAGE_OPTS = { tier: 2, faction: 3, annex: [1, 1, 1, 1, 1, 1, 2] };
const village = (g, more = {}) => paintVillage(g, 100, 80, 40, { ...VILLAGE_OPTS, ...more });
const fortress = (g, more = {}) => paintFortress(g, 100, 80, 40, { faction: 4, mine: true, ...more });
/** The people's painter with one building at the village of `villageTile(0, 0)`, its scaffold placed by the map. */
const building = (g, { queued = false, share = 0.3, scale = 1, alpha = 1, t = 12.5 } = {}) => paintPeople(g, { tiles: [villageTile(0, 0)], zoom: 1.2, t, ring: false, scaffoldAt: () => ({ x: 70, y: 95, scale, alpha }), constructions: [{ p: 1, q: 0, site: 2, share, queued, label: 'farm' }] });
/** The calls that are not the marker a stand-in painter leaves (a square of 3 at the origin). */
const MARK = [0, 0, 3, 3], mark = g => g.fillRect(...MARK);
const isMark = c => c[0] === 'fillRect' && MARK.every((v, i) => c[i + 1] === v);
const unmarked = calls => calls.filter(c => !isMark(c));
const marks = calls => calls.filter(isMark).length;
const near = (a, b) => Math.abs(a - b) < 1e-9;

test('THE DEFAULTS: each seam that can be asked is off as its module loads — the scaffold\'s stages, the village\'s detail, the characters\' and the marchers\' size, the smoke\'s rule, a keep\'s look, the stage\'s recruits', () => {
  assert.equal(AT_LOAD.stages, false, 'the scaffold\'s stages');
  assert.equal(AT_LOAD.recruits, false, 'the stage\'s: the recruits of an order to train are its own');
  assert.equal(AT_LOAD.stamp, 0, 'no detail was ever set over the village\'s kit');
  assert.equal(AT_LOAD.share, 1, 'the characters\' share'); assert.equal(AT_LOAD.own, 1, 'the viewer\'s own character');
  assert.equal(AT_LOAD.other, VILLAGE_SCALE / HERO.scale, 'another\'s character: in the proportion of its village to the viewer\'s');
  // (the marching figure at a zoom where its least size on the screen does not decide: its unit, whole…
  assert.equal(AT_LOAD.marcher, MARCHER.unit, 'the marching character\'s unit');
  // …and far out, where it does: MARCHER.minPx tall on the screen, no more and no less)
  for (const zoom of [0.02, 0.1]) assert.ok(near(marcherTop(zoom, true) * zoom, MARCHER.minPx), `the marching character at zoom ${zoom}: its least size on the screen`);
  // the smoke's rule: none — every village in view that is held smokes (decoration, as before the living map)
  const smoke = recorder();
  assert.equal(paintSmoke(smoke, frame(TILES)), 3, 'the three held villages in sight');
  assert.ok(smoke.calls.length > 0, 'smoke is drawn');
  // a keep's look: nothing says one — 0, and nothing is asked
  const keeps = new KeepBoard();
  assert.equal(keeps.fortLook, null, 'no keep\'s look is said');
  assert.equal(keeps.lookOf({ key: '4,-1', p: 4, q: -1 }), 0, 'a keep\'s look with nothing to say one');
});

test('THE DEFAULTS, drawn: a painter that takes an option draws with its neutral word said what it draws with nothing said — and the default itself is the one of old where that can be told', () => standIns(async () => {
  // ---- a village, a fortress, a keep's fortress: `look` (0), and any look while no detail is set
  const villageOfOld = drawn(village), fortressOfOld = drawn(fortress);
  for (const look of [0, 1, 5]) { assert.deepEqual(drawn(g => village(g, { look })), villageOfOld, `a village asked for look ${look}`); assert.deepEqual(drawn(g => fortress(g, { look })), fortressOfOld, `a fortress asked for look ${look}`); }
  const keepOfOld = drawn(g => paintKeepFortress(g, 100, 80, 40, { faction: 1, mine: true, zoom: 1.15, dpr: 2 }));
  assert.ok(keepOfOld.some(c => c[0] === 'drawImage' && c[1]?.spare), 'a keep\'s fortress is drawn from its kept picture');
  for (const look of [0, 2]) assert.deepEqual(drawn(g => paintKeepFortress(g, 100, 80, 40, { faction: 1, mine: true, zoom: 1.15, dpr: 2, look })), keepOfOld, `a keep's fortress asked for look ${look}`);
  // (a kept picture is kept under a look only while a detail is set: the one picture, whatever look is asked for)
  assert.ok(villageSprite(61, { tier: 1, faction: 2, look: 2 }) === villageSprite(61, { tier: 1, faction: 2 }), 'with no detail, a village asked for a look is served the one kept picture');
  assert.ok(fortressSprite(61, { faction: 4, mine: true, look: 2 }) === fortressSprite(61, { faction: 4, mine: true }), 'with no detail, a fortress asked for a look is served the one kept picture');
  // …the viewer's own keep is gilded in its kept picture too (`mine` is handed on beside the look)
  assert.notEqual(picture(fortressSprite(61, { faction: 4, mine: true })), picture(fortressSprite(61, { faction: 4, mine: false })), 'the kept picture of the viewer\'s own keep is not another\'s');
  assert.notDeepEqual(drawn(g => paintKeepFortress(g, 100, 80, 40, { faction: 1, mine: false, zoom: 1.15, dpr: 2 })), keepOfOld, 'another\'s keep is not drawn as the viewer\'s own');
  // ---- the kit with no detail: a detail that changes nothing is the kit of old (its pieces are drawn from the
  // options as given)
  setVillageDetail({ shape: (kind, o) => o });
  try { assert.deepEqual(drawn(village), villageOfOld, 'a `shape` that gives the options back'); assert.deepEqual(drawn(fortress), fortressOfOld, 'a `shape` that gives the options back, of a fortress'); } finally { setVillageDetail(null); }
  setVillageDetail({ shape: () => undefined });
  try { assert.deepEqual(drawn(village), villageOfOld, 'a `shape` that says nothing'); } finally { setVillageDetail(null); }
  // ---- where the workshop stands with no place given: its place among the annexes, by the village's ring
  for (const tier of [0, 1, 2, 3]) {
    const k = VILLAGE.ring[tier] / 0.78, foot = workshopSpots(tier).foot;
    assert.ok(near(foot[0], ANNEX_AT[6][0] * k) && near(foot[1], ANNEX_AT[6][1] * k * VILLAGE_PALETTE.F), `the workshop of a village of tier ${tier}: at its place among the annexes`);
  }
  // ---- a tag (map/hostmarks.mjs): centred on its place, `start: false` or nothing said
  const tagAt = (more = {}) => { let box; const calls = drawn(g => { box = paintBellTag(g, 100, 80, 'turn 44', { zoom: 1, place: 'below', size: 12, ...more }); }); return { calls, box }; };
  const tagOfOld = tagAt();
  assert.deepEqual(tagAt({ start: false }), tagOfOld, 'a tag with `start: false` said');
  assert.ok(near(tagOfOld.box.x + tagOfOld.box.w / 2, 100), 'a tag is centred on its place');
  // ---- the scaffold (people/units.mjs, people/crowds.mjs): off, a share handed to it says nothing; an item that
  // waits is drawn smaller and fainter, as the map places it
  const frameOfOld = drawn(g => scaffold(g, 100, 80, 30, 0.4));
  assert.ok(frameOfOld.length > 0, 'a scaffold is drawn');
  for (const share of [null, 0, 0.5, 1]) assert.deepEqual(drawn(g => scaffold(g, 100, 80, 30, 0.4, share)), frameOfOld, `off: the scaffold it always was, handed the share ${share}`);
  const waiting = drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78 }));
  assert.ok(waiting.length > 0, 'a waiting item\'s scaffold is drawn');
  assert.deepEqual(drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78, share: 0.9 })), waiting, 'off: whatever share the item has');
  assert.notDeepEqual(drawn(g => building(g, { queued: true, scale: 0.86, alpha: 0.78 })), waiting, 'the smaller size the map gives a waiting item is taken');
  assert.notDeepEqual(drawn(g => building(g, { queued: true, scale: 0.74, alpha: 1 })), waiting, 'the faintness the map gives a waiting item is taken');
  // ---- the mountains and the trees (map/relief.mjs): a kept picture of each of the three kinds, its variants
  // different pictures; of a kind nobody knows, none (that a peak has its grain's lines is seen where they are taken
  // away, below)
  for (const kind of ['mountain', 'fir', 'leaf']) {
    const kept = [0, 1, 2].map(v => reliefSprite(kind, 40, v));
    assert.ok(kept.every(s => s?.cv), `${kind}: its kept pictures are made`);
    assert.equal(new Set(kept.map(picture)).size, 3, `${kind}: each variant its own picture`);
  }
  assert.ok(reliefSprite('reed', 40, 0) === null, 'a kind nobody knows has no picture');
  // ---- where a character stands (people/onboard.mjs): at the first of its usual places, nothing asked — and, with
  // no open ground about its village, at the last of them: on the village's own tile, told as `home`
  const centre = { x: 300, y: 200 };
  for (const own of [true, false]) for (const tier of [0, 2]) {
    const usual = characterSpots(own, tier), spot = characterSpot(centre, own, [], tier), last = usual[usual.length - 1];
    assert.ok(near(spot.x, centre.x + usual[0][0] * RADIUS) && near(spot.y, centre.y + usual[0][1] * RADIUS), `own ${own} tier ${tier}: the first place`);
    assert.equal('asked' in spot, false, `own ${own} tier ${tier}: no place was asked for`);
    assert.equal(spot.home, false, `own ${own} tier ${tier}: the first place is not on the village's own tile`);
    const shut = characterSpot(centre, own, [], tier, { open: () => false });
    assert.ok(near(shut.x, centre.x + last[0] * RADIUS) && near(shut.y, centre.y + last[1] * RADIUS), `own ${own} tier ${tier}: with no open ground, the last place`);
    assert.equal(shut.home, true, `own ${own} tier ${tier}: the last place is on the village's own tile`);
  }
}));

test('SET AND GIVEN BACK: a seam that is set changes what its painter says or draws, and its neutral word gives back what was there before — the scaffold, the smoke, the two sizes, the village\'s detail and its looks, the workshop\'s place, the relief\'s detail and kinds, a keep\'s look, where a tag begins, where a character stands', () => standIns(async () => {
  // ---- the scaffold's stages (people/units.mjs), and the people's painter with them (people/crowds.mjs)
  const frameOfOld = drawn(g => scaffold(g, 100, 80, 30, 0.4));
  const waitingOfOld = drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78 }));
  setScaffoldStages(true);
  try {
    assert.equal(scaffoldStages(), true, 'the stages are on');
    const stages = [0, 0.3, 0.6, 0.9].map(share => drawn(g => scaffold(g, 100, 80, 30, 0.4, share)));
    for (const s of stages) assert.notDeepEqual(s, frameOfOld, 'on, with a share: the building as far along as it is');
    assert.equal(new Set(stages.map(s => JSON.stringify(s))).size, 4, 'four states, each its own picture');
    assert.deepEqual(drawn(g => scaffold(g, 100, 80, 30, 0.4)), frameOfOld, 'on, with no share handed: the scaffold of old all the same');
    // an item that waits is one picture whatever its share — at full strength, and never under 0.86 of its size —,
    // and none of the pictures of a building under way: the one being built begins a stage on (BUILDING_FROM), and
    // is never taken for one that waits
    const waits = drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78, t: 0 }));
    assert.notDeepEqual(waits, waitingOfOld, 'on: a waiting item is not the faint scaffold of old');
    assert.deepEqual(drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78, t: 0, share: 0.9 })), waits, 'on: a waiting item is one picture whatever its share');
    assert.deepEqual(drawn(g => building(g, { queued: true, scale: 0.86, alpha: 1, t: 0 })), waits, 'on: a waiting item at full strength, and no smaller than 0.86');
    assert.notDeepEqual(drawn(g => building(g, { queued: true, scale: 1, alpha: 1, t: 0 })), waits, 'on: a waiting item at the size the map gives it above 0.86');
    const underWay = [0, 0.3, 0.6, 0.95].map(share => drawn(g => building(g, { queued: false, scale: 0.86, alpha: 1, t: 0, share })));
    for (const [i, p] of underWay.entries()) assert.notDeepEqual(p, waits, `on: a building under way (${i + 1} of 4) is never the picture of one that waits`);
    assert.ok(new Set(underWay.map(p => JSON.stringify(p))).size >= 3, 'on: a building under way is drawn further along as its share grows');
    assert.equal(scaffoldStage(BUILDING_FROM), 1, 'a building under way begins at the second of the four states');
  } finally { setScaffoldStages(false); }
  assert.equal(scaffoldStages(), false, 'the stages are off again');
  assert.deepEqual(drawn(g => scaffold(g, 100, 80, 30, 0.4, 0.5)), frameOfOld, 'the scaffold, given back');
  assert.deepEqual(drawn(g => building(g, { queued: true, scale: 0.74, alpha: 0.78 })), waitingOfOld, 'a waiting item\'s scaffold, given back');
  // (the four states by the share of the time gone; what is no share is the first)
  assert.deepEqual([0, 0.24, 0.25, 0.49, 0.5, 0.74, 0.75, 1, 7, -1, 'x', null].map(scaffoldStage), [0, 0, 1, 1, 2, 2, 3, 3, 3, 0, 0, 0], 'which state a share is');

  // ---- the smoke's rule (fx/idle.mjs): of three held villages in sight, two are the viewer's own
  const smokeOfOld = drawn(g => paintSmoke(g, frame(TILES)));
  setSmokeRule(tile => tile.hero);
  try {
    assert.equal(paintSmoke(recorder(), frame(TILES)), 2, 'a rule: only the villages it says');
    setSmokeRule(tile => !tile.hero);
    assert.equal(paintSmoke(recorder(), frame(TILES)), 1, 'another rule: the others');
    setSmokeRule(() => false);
    assert.equal(paintSmoke(recorder(), frame(TILES)), 0, 'a rule that says none');
    // (what is no function is no rule)
    setSmokeRule('all');
    assert.equal(paintSmoke(recorder(), frame(TILES)), 3, 'what is no function is no rule');
    setSmokeRule(() => false);
  } finally { setSmokeRule(null); }
  assert.deepEqual(drawn(g => paintSmoke(g, frame(TILES))), smokeOfOld, 'the smoke, given back');

  // ---- how large the characters stand, and march (people/onboard.mjs, map/marcher.mjs)
  const otherShare = villageShare(false);
  setCharacterShare(0.6);
  try {
    assert.equal(characterShare(), 0.6, 'the characters\' share, set');
    assert.equal(villageShare(true), 0.6, 'the viewer\'s own character at that share');
    assert.ok(near(villageShare(false), otherShare * 0.6), 'another\'s character keeps its proportion to the viewer\'s');
    // (what is no size is the one size)
    for (const no of [0, -1, NaN, Infinity, '0.5', null, undefined]) { setCharacterShare(0.6); setCharacterShare(no); assert.equal(characterShare(), 1, `what is no size (${String(no)}) is the one size`); }
    setCharacterShare(0.6);
  } finally { setCharacterShare(1); }
  assert.deepEqual([characterShare(), villageShare(true), villageShare(false)], [1, 1, otherShare], 'the characters\' share, given back');
  setMarcherShare(0.6);
  try {
    assert.ok(near(marcherUnit(1e9), MARCHER.unit * 0.6), 'the marching character at that share');
    // (far out, its least size on the screen is that share of the least size too)
    assert.ok(near(marcherTop(0.02, true) * 0.02, MARCHER.minPx * 0.6), 'the marching character\'s least size at that share');
    for (const no of [0, -1, NaN, Infinity, '0.5', null, undefined]) { setMarcherShare(0.6); setMarcherShare(no); assert.equal(marcherUnit(1e9), MARCHER.unit, `what is no size (${String(no)}) is the one size`); }
    setMarcherShare(0.6);
  } finally { setMarcherShare(1); }
  assert.equal(marcherUnit(1e9), MARCHER.unit, 'the marching character\'s share, given back');

  // ---- what is drawn over the village's kit (map/village.mjs): its painters are called by the kit, each after the
  // thing it names; taken away, the village of old. The stamp only ever goes on.
  const villageOfOld = drawn(village), fortressOfOld = drawn(fortress), towerOfOld = drawn(g => paintTowerArt(g, 100, 80, 40, { faction: 0 })), stamp = villageDetailStamp();
  const keptOfOld = villageSprite(100, VILLAGE_OPTS), keptFortOfOld = fortressSprite(61, { faction: 4, mine: true }), widestOfOld = villageSprite(4000, { tier: 1, faction: 2 }).cv.width;
  const seen = new Set();
  /** A detail that marks every piece it is called for (the last thing set before the detail is taken away: what is kept with it shows it). */
  const MARKING = { house: mark, tower: mark, keep: mark, ring: mark };
  let keptWith = null, keptFortWith = null, stampWith = null;
  setVillageDetail({
    house: g => { seen.add('house'); mark(g); }, tower: () => { seen.add('tower'); }, keep: () => { seen.add('keep'); }, ring: () => { seen.add('ring'); }, annex: i => { seen.add(`annex ${i}`); },
    village: o => { seen.add(`village tier ${o.tier}`); }, begin: o => { seen.add(o.fortress ? 'begin a fortress' : `begin tier ${o.tier}`); }, end: () => { seen.add('end'); },
  });
  try {
    assert.equal(villageDetailStamp(), stamp + 1, 'the stamp goes on when a detail is set');
    const withDetail = drawn(village);
    drawn(fortress);
    assert.deepEqual([...seen].sort(), ['annex 0', 'annex 1', 'annex 2', 'annex 3', 'annex 4', 'annex 5', 'annex 6', 'begin a fortress', 'begin tier 2', 'end', 'house', 'keep', 'ring', 'tower', 'village tier 2'], 'the detail\'s painters the kit calls for a village with every annex, and a fortress');
    // (the detail's own calls come on top: without them, the village of old — nothing of the kit's own is drawn otherwise)
    assert.ok(marks(withDetail) > 0, 'the detail\'s own drawing is in the picture');
    assert.deepEqual(unmarked(withDetail), villageOfOld, 'the kit\'s own drawing is as it was, under the detail\'s');
    // the S1 structures that draw with the kit hand their own pieces to the detail's `structure`
    for (const [kind, paint] of [['tower', paintTowerArt], ['palisade', paintPalisadeArt], ['fort', paintFortArt]]) {
      const plainly = (setVillageDetail(null), drawn(g => paint(g, 100, 80, 40, { faction: 0 })));
      const asked = [];
      setVillageDetail({ structure: (k, g) => { asked.push(k); mark(g); } });
      const fine = drawn(g => paint(g, 100, 80, 40, { faction: 0 }));
      assert.deepEqual(asked, [kind], `the ${kind}: the detail's \`structure\` is asked once, by its kind`);
      assert.equal(marks(fine), 1, `the ${kind}: what it draws is in the picture`); assert.deepEqual(unmarked(fine), plainly, `the ${kind}: the structure's own drawing is as it was`);
    }
    // a `shape` that changes a house's measures changes the houses (its answer is what the kit draws from)
    setVillageDetail({ shape: (kind, o) => (kind === 'house' ? { ...o, h: (o.h ?? 0.11) * 1.5 } : o) });
    assert.notDeepEqual(drawn(village), villageOfOld, 'a `shape` that makes the houses taller');
    // the looks: handed to `begin` — a village's, a fortress's, a keep's by way of its fortress — and a kept picture
    // under each (made anew when the detail was set: finer, and not the picture of old)
    const looks = [];
    setVillageDetail({ begin: o => { looks.push([o.fortress ? 'fortress' : 'village', o.look]); } });
    village(recorder(), { look: 3 }); fortress(recorder(), { look: 2 });
    paintKeepFortress(recorder(), 100, 80, 40, { faction: 1, mine: true, zoom: 1.15, dpr: 2, look: 4 });
    assert.deepEqual(looks, [['village', 3], ['fortress', 2], ['fortress', 4]], 'the looks handed to `begin`');
    const kept = villageSprite(100, VILLAGE_OPTS);
    assert.ok(kept !== keptOfOld, 'a village\'s picture kept without the detail is not served with it');
    assert.ok(villageSprite(100, { ...VILLAGE_OPTS, look: 2 }) !== kept, 'with a detail, a village has a kept picture of its own under a look');
    assert.ok(fortressSprite(61, { faction: 4, mine: true }) !== keptFortOfOld, 'a fortress\'s picture kept without the detail is not served with it');
    assert.ok(fortressSprite(61, { faction: 4, mine: true, look: 2 }) !== fortressSprite(61, { faction: 4, mine: true }), 'with a detail, a fortress has a kept picture of its own under a look');
    assert.ok(villageSprite(4000, { tier: 1, faction: 2 }).cv.width > widestOfOld, 'with a detail, the largest kept picture is made finer than without');
    // (what is no set of painters is none: a detail that marks is taken away by it)
    setVillageDetail(MARKING);
    assert.ok(marks(drawn(village)) > 0, 'the marking detail marks what is drawn');
    setVillageDetail('fine');
    assert.deepEqual(drawn(village), villageOfOld, 'what is no set of painters takes the detail away');
    // (the marking detail, last: what is kept with it carries its marks — and is the last thing kept before the
    // detail is taken away)
    setVillageDetail(MARKING);
    keptWith = villageSprite(100, VILLAGE_OPTS); keptFortWith = fortressSprite(61, { faction: 4, mine: true });
    assert.ok(keptWith.cv.g.calls.some(isMark) && keptFortWith.cv.g.calls.some(isMark), 'the marking detail marks what is kept');
    stampWith = villageDetailStamp();
  } finally { setVillageDetail(null); }
  assert.equal(villageDetailStamp(), stampWith + 1, 'the stamp goes on by one when the detail is taken away too: a picture kept elsewhere with it is not shown without it');
  assert.deepEqual(drawn(village), villageOfOld, 'the village, given back');
  assert.deepEqual(drawn(fortress), fortressOfOld, 'the fortress, given back');
  assert.deepEqual(drawn(g => paintTowerArt(g, 100, 80, 40, { faction: 0 })), towerOfOld, 'the tower, given back');
  assert.ok(villageSprite(100, VILLAGE_OPTS) !== keptWith, 'a village\'s picture kept with the detail is not served after it');
  assert.equal(picture(villageSprite(100, VILLAGE_OPTS)), picture(keptOfOld), 'the village\'s kept picture of old, made anew');
  assert.ok(fortressSprite(61, { faction: 4, mine: true }) !== keptFortWith, 'a fortress\'s picture kept with the detail is not served after it');
  assert.equal(picture(fortressSprite(61, { faction: 4, mine: true })), picture(keptFortOfOld), 'the fortress\'s kept picture of old, made anew');
  assert.equal(villageSprite(4000, { tier: 1, faction: 2 }).cv.width, widestOfOld, 'the largest kept picture is as fine as it was');

  // ---- where the workshop stands in a village's picture (map/village.mjs)
  const spots = [0, 1, 2, 3].map(workshopSpots);
  for (const s of spots) { assert.equal(s.chimney.length, 2, 'the chimney\'s mouth is a point'); assert.equal(s.door.length, 4, 'the hearth\'s door has four corners'); assert.equal(s.foot.length, 2, 'the forge\'s foot is a point'); }
  // (a village with a school and no workshop: the workshop's place is not its concern)
  const school = g => village(g, { annex: [0, 0, 0, 0, 0, 1, 0] }), schoolOfOld = drawn(school), keptBefore = villageSprite(100, VILLAGE_OPTS);
  let keptMoved = null;
  setWorkshopPlace([0.2, 0.3]);
  try {
    // (a place given is the same for every tier, as the standard's is: the foot there, the chimney and the door with it)
    for (const tier of [0, 1, 2, 3]) {
      const s = workshopSpots(tier);
      assert.ok(near(s.foot[0], 0.2) && near(s.foot[1], 0.3 * VILLAGE_PALETTE.F), `tier ${tier}: the forge's foot at the place given`);
      assert.ok(near(s.chimney[0] - s.foot[0], spots[tier].chimney[0] - spots[tier].foot[0]) && near(s.chimney[1] - s.foot[1], spots[tier].chimney[1] - spots[tier].foot[1]), `tier ${tier}: the chimney moves with it`);
    }
    assert.notDeepEqual(drawn(village), villageOfOld, 'the forge of a village that has one is drawn at the place given');
    assert.deepEqual(drawn(school), schoolOfOld, 'no other building moves with the workshop');
    // (what is no place is none)
    for (const no of [[0.2], [0.2, NaN], '0.2,0.3', {}]) { setWorkshopPlace([0.2, 0.3]); setWorkshopPlace(no); assert.deepEqual(workshopSpots(2), spots[2], `what is no place (${JSON.stringify(no)}) is none`); }
    setWorkshopPlace([0.2, 0.3]);
    keptMoved = villageSprite(100, VILLAGE_OPTS);
    assert.ok(keptMoved !== keptBefore, 'a picture kept with the forge elsewhere is not served');
    assert.notEqual(picture(keptMoved), picture(keptBefore), 'the kept picture has the forge at the place given');
  } finally { setWorkshopPlace(null); }
  assert.deepEqual([0, 1, 2, 3].map(workshopSpots), spots, 'the workshop\'s spots, given back');
  assert.deepEqual(drawn(village), villageOfOld, 'the village with its forge, given back');
  assert.ok(villageSprite(100, VILLAGE_OPTS) !== keptMoved, 'a picture kept with the forge at the place given is not served after it');
  assert.equal(picture(villageSprite(100, VILLAGE_OPTS)), picture(keptBefore), 'the kept picture of old, made anew');

  // ---- what draws the mountains and the trees more finely, and kinds of its own (map/relief.mjs)
  const peak = g => paintMountain(g, 100, 80, 40, { variant: 1 }), peakOfOld = drawn(peak), keptPeak = reliefSprite('mountain', 40, 1);
  const strokes = calls => calls.filter(c => c[0] === 'stroke').length;
  let keptFine = null;
  const seenPeaks = [];
  setReliefDetail({ grain: false, peak: (g, o) => { seenPeaks.push(o.u); mark(g); } });
  try {
    const fine = drawn(peak);
    assert.ok(seenPeaks.length > 0 && marks(fine) === seenPeaks.length, 'the detail\'s `peak` is called for every peak');
    assert.ok(strokes(fine) < strokes(peakOfOld), 'with `grain: false` the peaks\' own thin lines are left out');
    // (`grain` may be a function of the peak's size; saying nothing of it leaves the lines)
    setReliefDetail({ grain: () => false });
    assert.equal(strokes(drawn(peak)), strokes(fine), 'a `grain` that is a function saying false');
    setReliefDetail({});
    assert.deepEqual(drawn(peak), peakOfOld, 'a detail that says nothing of the grain leaves the lines');
    // (a detail that marks, last: what is drawn and kept with it carries its marks)
    setReliefDetail({ peak: mark });
    keptFine = reliefSprite('mountain', 40, 1);
    assert.ok(keptFine !== keptPeak && keptFine.cv.g.calls.some(isMark), 'a mountain\'s picture kept without the detail is not served with it');
  } finally { setReliefDetail(null); }
  assert.deepEqual(drawn(peak), peakOfOld, 'the mountain, given back');
  assert.ok(reliefSprite('mountain', 40, 1) !== keptFine, 'a mountain\'s picture kept with the detail is not served after it');
  assert.equal(picture(reliefSprite('mountain', 40, 1)), picture(keptPeak), 'the mountain\'s kept picture of old, made anew');
  const reeds = [];
  setReliefKinds({ reed: { paint: (g, x, y, u, o) => { reeds.push(o.variant); mark(g); }, box: { left: 0.5, right: 0.5, top: 1, bottom: 0.25 }, variants: 2 }, fir: { paint: () => { throw new Error('a name of the board\'s own is never taken from outside'); }, box: { left: 1, right: 1, top: 1, bottom: 1 }, variants: 1 } });
  try {
    const reed = reliefSprite('reed', 40, 0);
    assert.ok(reed?.cv, 'a kind that was set has its kept picture');
    assert.deepEqual([reed.ox, reed.oy, reed.w, reed.h], [0.5, 1, 1, 1.25], 'a kind that was set: in its own box');
    assert.ok(reliefSprite('reed', 40, 2) === reed, 'a kind that was set: of its own number of variants (the third is the first of two)');
    assert.ok(reliefSprite('reed', 40, 1) !== reed, 'a kind that was set: its second variant is another picture');
    assert.deepEqual(reeds, [0, 1], 'a kind that was set: its painter is handed the variant');
    assert.ok(reliefSprite('fir', 40, 0)?.cv, 'the board\'s own fir, whatever is set under its name');
    assert.ok(reliefSprite('rush', 40, 0) === null, 'a kind nobody set has no picture');
  } finally { setReliefKinds(null); }
  assert.ok(reliefSprite('reed', 40, 0) === null, 'the kinds, given back');

  // ---- a keep's look (map/keeps.mjs): what `fortLook` says of a row, when it says a whole number above 0
  const keeps = new KeepBoard(), row = { key: '4,-1', p: 4, q: -1 };
  keeps.fortLook = r => (r === row ? 3 : 0);
  assert.equal(keeps.lookOf(row), 3, 'a keep\'s look, said');
  for (const no of [0, -2, 1.5, NaN, '2', null, undefined]) { keeps.fortLook = () => no; assert.equal(keeps.lookOf(row), 0, `what is no look (${String(no)}) is none`); }
  keeps.fortLook = 'all'; assert.equal(keeps.lookOf(row), 0, 'what is no function says no look');
  keeps.fortLook = null; assert.equal(keeps.lookOf(row), 0, 'a keep\'s look, given back');

  // ---- where a tag begins (map/hostmarks.mjs): `start` — at its place, running to the right
  const tag = (more = {}) => paintBellTag(recorder(), 100, 80, 'turn 44', { zoom: 1, place: 'below', size: 12, ...more });
  const centred = tag(), begun = tag({ start: true });
  assert.ok(near(begun.x, 100), 'a tag asked to begin at its place begins there');
  assert.ok(near(begun.w, centred.w) && near(begun.x - centred.x, centred.w / 2), 'a tag asked to begin at its place: the same tag, half its width to the right');

  // ---- where a character stands (people/onboard.mjs characterSpot `beyond`; setCharacterBeside for the viewer's own)
  const centre = { x: 300, y: 200 }, usual = characterSpots(true, 2), body = characterBody(villageShare(true));
  const at = i => ({ x: centre.x + usual[i][0] * RADIUS, y: centre.y + usual[i][1] * RADIUS });
  const stands = (spot, p, what) => assert.ok(near(spot.x, p.x) && near(spot.y, p.y), what);
  // (something stands at the first place: a body clear of its far side, level with where it was)
  const past = characterSpot(centre, true, [], 2, { beyond: { x: centre.x + 50, half: 10 } });
  stands(past, { x: centre.x + 60 + (CHARACTER_OUT.gap + body.half) * RADIUS, y: at(0).y }, 'beyond what stands at the first place');
  assert.equal('asked' in past, false, 'beyond what stands there: the places were not asked for in another order');
  // (the places in another order of preference — the last, on the village's own tile, stays last whatever is asked)
  const second = characterSpot(centre, true, [], 2, { beyond: { x: NaN, half: 0, order: [1, 0] } });
  stands(second, at(1), 'the second place asked for first'); assert.equal(second.asked, true, 'the second place asked for first: told as asked');
  const lastAsked = characterSpot(centre, true, [], 2, { beyond: { x: NaN, half: 0, order: [usual.length - 1] } });
  stands(lastAsked, at(0), 'the last place is not to be asked for first'); assert.equal('asked' in lastAsked, false, 'the last place asked for first: nothing was asked');
  // (places of the asker's own are tried before the usual ones)
  const own = characterSpot(centre, true, [], 2, { beyond: { x: NaN, half: 0, places: [[0.5, 0.25]] } });
  stands(own, { x: centre.x + 0.5 * RADIUS, y: centre.y + 0.25 * RADIUS }, 'a place of the asker\'s own'); assert.equal(own.asked, true, 'a place of the asker\'s own: told as asked');
  // on the board: `setCharacterBeside` is asked for the viewer's own village — its middle, its tier, the hosts' unit
  const hex = tileHex(1, 0, 30), middle = project(hex.q, hex.r);
  setBoardCharacters([{ p: 1, q: 0, tile: 30, faction: 0, own: true, tier: 2 }, { p: 1, q: 0, tile: 3, faction: 2, own: false, tier: 1 }]);
  try {
    const tokensNow = () => characterTokens({ p: 1, q: 0, tokens: [], villages: new Set([3]), heroTiles: new Set([30]), now: 1000, level: 'reduced' });
    const tokensOfOld = tokensNow(), mine = t => t.find(x => x.character.own);
    assert.equal(tokensOfOld.length, 2, 'the two characters stand on the board');
    stands(mine(tokensOfOld), { x: middle.x + usual[0][0] * RADIUS, y: middle.y + usual[0][1] * RADIUS }, 'the viewer\'s own, at its first place');
    assert.equal('asked' in mine(tokensOfOld).character, false, 'the viewer\'s own: no place was asked for');
    const besideAsked = [];
    setCharacterBeside((c, o) => { besideAsked.push([c.x, c.y, o.tier, typeof o.unit]); return { x: c.x + 50, half: 10 }; });
    try {
      const moved = tokensNow();
      assert.deepEqual(besideAsked, [[middle.x, middle.y, 2, 'number']], '`beside` is asked once, for the viewer\'s own village');
      stands(mine(moved), { x: middle.x + 60 + (CHARACTER_OUT.gap + body.half) * RADIUS, y: middle.y + usual[0][1] * RADIUS }, 'the viewer\'s own, beyond what stands at its first place');
      assert.deepEqual(moved.find(x => !x.character.own), tokensOfOld.find(x => !x.character.own), 'another\'s character stands where it stood');
      // (what is no function is nothing: what was set is taken away by it)
      setCharacterBeside('forge');
      assert.deepEqual(tokensNow(), tokensOfOld, 'what is no function takes `beside` away');
      setCharacterBeside(c => ({ x: c.x + 50, half: 10 }));
    } finally { setCharacterBeside(null); }
    assert.deepEqual(tokensNow(), tokensOfOld, 'where the characters stand, given back');
  } finally { setBoardCharacters([]); }
}));

test('THE FIGURE: what lies under a character and the edge about its figure — by default its shadow and its ring, and no edge; set, each is asked once and the figure is the same; given back, the picture of old (standing, marching, and the figure\'s own painter)', () => standIns(async () => {
  setBoardCharacters([{ p: 1, q: 0, tile: 30, faction: 0, own: true, tier: 2 }]);
  try {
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
    for (const [k, p] of Object.entries(ofOld)) { assert.equal(p.back, true, `${k}: the figure is drawn`); assert.ok(p.calls.some(c => c[0] === 'drawImage'), `${k}: from its sheet`); }
    // ---- the figure's own painter: `edge: null`, or nothing said
    assert.deepEqual(drawn(g => figure(g, { edge: null })), ofOld.figure.calls, 'the figure with `edge: null` said');
    const laid = [];
    const edged = drawn(g => figure(g, { edge: (ctx, image, sx, cell, x, y, width, devicePx) => { laid.push([typeof image, sx, cell, x < 0, y < 0, width > 0, devicePx > 0]); mark(ctx); } }));
    assert.equal(laid.length, 1, 'an edge handed to the figure\'s painter is asked once');
    assert.deepEqual(laid[0].slice(3), [true, true, true, true], 'the edge is told where the frame is about to be drawn, and how wide');
    assert.deepEqual(unmarked(edged), ofOld.figure.calls, 'with an edge, the frame is drawn as it is');
    assert.ok(edged.findIndex(isMark) < edged.findIndex(c => c[0] === 'drawImage'), 'the edge is laid under the frame: before it');
    // ---- the ground under a standing character. By default: its soft shadow, then its ring, then the figure. A hook
    // that says it has not drawn it leaves them; one that says `true` takes their place.
    const where = [];
    setCharacterGround((ctx, x, y, u, o) => { where.push([x, y, u, o.own, o.alpha]); mark(ctx); return false; });
    try {
      const told = drawn(standing);
      assert.equal(where.length, 1, 'the ground hook is asked once');
      const [x, y, u, own, alpha] = where[0];
      assert.deepEqual([typeof x, typeof y, u > 0, own, alpha], ['number', 'number', true, true, 1], 'the ground hook is told where the character stands, whose it is and how strong');
      assert.deepEqual(unmarked(told), ofOld.standing.calls, 'a ground hook that says it has not drawn it: the shadow and the ring as they are');
      const ground = drawn(g => { paintContactShadow(g, x, y, u, alpha); paintYoursRing(g, x, y, u, alpha, own); });
      assert.ok(ground.length > 0, 'the shadow and the ring are drawn by their own painters');
      assert.deepEqual(ofOld.standing.calls.slice(0, ground.length), ground, 'by default: the soft shadow, then the ring, under the figure');
      setCharacterGround(ctx => { mark(ctx); return true; });
      const taken = drawn(standing);
      assert.equal(marks(taken), 1, 'a ground hook that says it has drawn it is asked once');
      assert.deepEqual(unmarked(taken), ofOld.standing.calls.slice(ground.length), 'a ground hook that says it has drawn it: no shadow, no ring, the figure all the same');
      setCharacterGround('plinth');
      assert.deepEqual(drawn(standing), ofOld.standing.calls, 'what is no function takes the ground hook away');
      setCharacterGround(ctx => { mark(ctx); return true; });
    } finally { setCharacterGround(null); }
    assert.deepEqual(drawn(standing), ofOld.standing.calls, 'the ground under the character, given back');
    // ---- the edge about the figure, standing and marching: each set by its own setter
    for (const [what, set, paint, old] of [['standing', setCharacterEdge, standing, ofOld.standing.calls], ['marching', setMarcherEdge, lead, ofOld.leading.calls]]) {
      let asked = 0;
      set(ctx => { asked++; mark(ctx); });
      try {
        const fine = drawn(paint);
        assert.equal(asked, 1, `${what}: its edge is asked once`);
        assert.equal(marks(fine), 1, `${what}: the edge is laid`); assert.deepEqual(unmarked(fine), old, `${what}: the picture of old besides`);
        set('dark');
        assert.deepEqual(drawn(paint), old, `${what}: what is no function takes the edge away`);
        set(mark);
      } finally { set(null); }
      assert.deepEqual(drawn(paint), old, `${what}: the edge, given back`);
    }
    // (each setter its own figure: the standing character's edge is not the marching one's)
    setCharacterEdge(mark);
    try { assert.deepEqual(drawn(lead), ofOld.leading.calls, 'the standing character\'s edge is not the marching one\'s'); } finally { setCharacterEdge(null); }
    setMarcherEdge(mark);
    try { assert.deepEqual(drawn(standing), ofOld.standing.calls, 'the marching character\'s edge is not the standing one\'s'); } finally { setMarcherEdge(null); }
  } finally { setBoardCharacters([]); }
}));

/**
 * The page's stage on the effects engine, with its own bus, mounted on a page just large enough for both — elements
 * with a style, classes, a dataset, children and a context that keeps its calls — and frames stepped by hand (the
 * main line's own test of the set pieces makes the same: web-frontier-setpieces.test.mjs). `played()`: the names of
 * what plays or is still to start; `heard`: every sound asked for, by name; `rest()`: time goes by until nothing plays.
 */
function staged() {
  const made = [], doc = { head: null, body: null, defaultView: null };
  const el = tag => {
    const classes = new Set(), e = {
      tag, id: '', hidden: false, dataset: {}, children: [], parent: null, textContent: '', ownerDocument: doc,
      get className() { return [...classes].join(' '); }, set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
      classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)), contains: c => classes.has(c) },
      style: { setProperty() {}, getPropertyValue: () => '', removeProperty() {} }, setAttribute() {}, getAttribute: () => null,
      append(...kids) { for (const k of kids) { k.parent = e; e.children.push(k); } },
      replaceChildren(...kids) { e.children.length = 0; e.append(...kids); },
      after(k) { k.parent = e.parent; const list = e.parent?.children ?? []; list.splice(list.indexOf(e) + 1, 0, k); },
      remove() { const list = e.parent?.children ?? []; const i = list.indexOf(e); if (i >= 0) list.splice(i, 1); e.parent = null; },
      getBoundingClientRect: () => ({ left: 280, top: 52, width: 800, height: 848 }),
      offsetLeft: 280, offsetTop: 52, clientWidth: 800, clientHeight: 848, width: 0, height: 0,
      getContext: () => (e.ctx ??= recorder()), querySelector: () => null,
    };
    made.push(e);
    return e;
  };
  Object.assign(doc, { createElement: el, createElementNS: (_, t) => el(t), getElementById: id => made.find(e => e.id === id && e.parent) ?? null, querySelector: sel => (sel.startsWith('#') ? doc.getElementById(sel.slice(1)) : null) });
  doc.head = el('head'); doc.body = el('body');
  const main = el('main'); doc.body.append(main);
  const canvas = el('canvas'); canvas.id = 'frontier-map'; main.append(canvas);
  const queue = [], raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame, docWas = globalThis.document;
  globalThis.requestAnimationFrame = fn => { queue.push(fn); return queue.length; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.document = doc;
  let ms = 1000;
  const clock = createClock({ now: () => ms });
  clock.now();
  const bus = createBus(), heard = [];
  const fx = installEffects(createEngine({ clock, motion: () => 'full', bus, audio: () => ({ play: name => { heard.push(name); return true; } }) }));
  const stage = installStage(fx, { bus });
  fx.mount({ map: { view: { x: 0, y: 0, zoom: 1.3 }, lod: 'tile', art: {}, size: () => ({ width: 800, height: 848 }), invalidate() {} }, canvas });
  return { bus, heard, played: () => fx.playing(),
    rest() { for (let i = 0; i < 400 && fx.playing().length; i++) { ms += 50; if (queue.length) queue.shift()(0); } return fx.playing().length === 0; },
    done() { fx.unmount(); stage.off(); globalThis.requestAnimationFrame = raf; globalThis.cancelAnimationFrame = caf; if (docWas === undefined) delete globalThis.document; else globalThis.document = docWas; } };
}

test('THE STAGE\'S SEAM: an order to train that lands has its recruits walked in by the stage — a file up the gate road, their line, a drum — unless something says they are walked in elsewhere: then the landing plays all the same, and nothing of the recruits. It is asked of an order to train alone, once as it lands, with what the order said as it was set out, overlaid by what it said as it landed; only a plain `true` says so, and a word that throws says nothing; `null` gives every order\'s recruits back to the stage', () => {
  const s = staged(), asked = [];
  try {
    /** An order set out and landed: what plays from its landing on, and what is heard; then time goes by until nothing plays. */
    const land = (a = TRAIN) => {
      s.bus.emit('action:busy', a);
      const from = s.heard.length;
      s.bus.emit('action:landed', { id: a.id, name: a.name, faction: a.faction, tile: a.tile });
      const out = { played: s.played(), heard: s.heard.slice(from) };
      assert.ok(s.rest(), 'everything that played has ended');
      return out;
    };
    // (what the stage's recruits are: the file, its line — the landing itself has none —, and the drum)
    const RECRUITS = ['walker', 'tag'];
    const own = land();
    for (const n of ['flash', 'mark', 'burst', 'pip', ...RECRUITS]) assert.ok(own.played.includes(n), `nothing set — the stage's: ${n} (${own.played})`);
    assert.deepEqual([...own.heard].sort(), ['confirm', 'drum'], 'nothing set: the landing\'s sound and the recruits\' drum');
    // set: the landing alone
    setRecruitsElsewhere(o => { asked.push(o); return true; });
    const elsewhere = land();
    assert.deepEqual(elsewhere.played, own.played.filter(n => !RECRUITS.includes(n)), 'set: the landing, and nothing of the recruits');
    assert.deepEqual(elsewhere.heard, ['confirm'], 'set: the landing\'s sound alone');
    assert.deepEqual(asked, [{ ...TRAIN }], 'asked once, of the order as it landed with what it said as it was set out');
    assert.equal(recruitsElsewhere(TRAIN), true);
    // …what it said as it was set out, overlaid by what it said as it landed: a value the landing says otherwise is
    // the landing's, and a word only the landing says is kept. (The page says the same words of an order from its
    // setting out to its landing — frontier/controller.mjs, its `fxa` —: they differ here only to tell the two apart.
    // Until the second round of unit 6's check the landing here said nothing the setting out had not, and a stage that
    // asked with what the order said as it was set out alone passed)
    asked.length = 0;
    s.bus.emit('action:busy', { ...TRAIN, id: 'Train#4' });
    s.bus.emit('action:landed', { id: 'Train#4', name: 'Train', faction: TRAIN.faction, tile: TRAIN.tile, n: 200, said: 'landed' });
    assert.ok(s.rest());
    assert.deepEqual(asked, [{ ...TRAIN, id: 'Train#4', n: 200, said: 'landed' }], 'asked of what the order said as it was set out, overlaid by what it said as it landed');
    // an order of another kind that lands, an order to train that is refused: nothing is asked
    asked.length = 0;
    land({ ...TRAIN, id: 'Build#2', name: 'Build' });
    s.bus.emit('action:busy', { ...TRAIN, id: 'Train#3' }); s.bus.emit('action:refused', { ...TRAIN, id: 'Train#3' });
    assert.ok(s.rest());
    assert.deepEqual(asked, [], 'a building that lands, an order to train that is refused: nothing asked');
    // only a plain `true` says so; a word that throws says nothing; what is no function sets nothing — each set over a
    // word that says so, which it takes away. (Until the third round of unit 6's check what is no function was set
    // right after the word that throws: a stage that left what was set before it in place passed every test)
    for (const [say, fn] of [['1', () => 1], ['"yes"', () => 'yes'], ['an object', () => ({})], ['a throw', () => { throw new Error('no'); }], ['no function', 'yes']]) {
      setRecruitsElsewhere(() => true);
      setRecruitsElsewhere(fn);
      assert.equal(recruitsElsewhere(TRAIN), false, `${say}: not elsewhere`);
      assert.deepEqual(land(), own, `${say}: the stage's`);
    }
    // given back: the stage's
    setRecruitsElsewhere(() => true);
    setRecruitsElsewhere(null);
    assert.equal(recruitsElsewhere(TRAIN), false);
    assert.deepEqual(land(), own, 'given back: the stage\'s again');
  } finally { setRecruitsElsewhere(null); s.done(); }
});
