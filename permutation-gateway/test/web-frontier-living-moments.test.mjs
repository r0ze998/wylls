// The living map's moments (permutation-server/web/frontier/living/moments.mjs): what happens ONCE because a record
// arrived, played by the page's effects engine. The plan's rules, that what moves is a fact on record and that a
// record has one figure, are held here for four of them (the fifth, a seal's opening, is
// web-frontier-living-opening.test.mjs's):
//   - a training: ONE figure of the unit trained in ONE effect of a few seconds — never a column, never a loop — that
//     walks up the gate road and goes in at the village's gate, there for its moment and gone; with motion reduced it
//     stands at the gate for its moment and does not walk; nothing for a nation that is not one of the six; it is
//     painted from its nation's own sheet, as the unit trained, facing the gate; it sets out where it is told — to
//     the left of the gate road, to the right of it, mirrored and turned the way it goes, or at the road's foot: where
//     the land allows, living/paint.mjs entryFrom says (938, unit 5) —, and told nothing it can use, at the left;
//   - the turn's making: a plate a store, each with the store's own picture and the number given — as given, one
//     after the other —, under the turn's own heading (none without a turn); the building that made a store glints
//     once as its number comes, and only a building the village's picture has: on the viewer's own, larger picture,
//     where the village has built it (map/village.mjs); the glint is drawn only with motion full; nothing is carried
//     anywhere — no particle, no caption, no sound —; the village's own labels make way for the block, once; with
//     effects off nothing is said of it; the block stands over the village's own label pile, where its name plate
//     stood — its lowest row there, the rows above it, the heading over them for as long as any of them stands, the
//     plates of a row side by side about the village's middle —, moved only as the page leaves room, there for its
//     moment; it climbs a little as it comes in full motion and stands still with motion reduced; it is not shown while
//     its village is out of the picture or the map is covered;
//   - which building makes a store: the one of the build catalog that produces it (fland.mjs BUILD_ITEMS), the
//     workshop for the arms an S1 season keeps in the Horses slot (fs1.mjs WORKSHOP), none for a store no building
//     makes; where it stands: in the village's picture where the map draws it (map/village.mjs ANNEX_AT, at the
//     village's size and with its flattening; the forge where living/forge.mjs paints it), mirrored as that picture
//     is, upright under the tilt about the village's middle;
//   - a building done: a moment after the page's own flash the yard's dust, then — only where the village's picture
//     has that building — a light from over the yard to it that shines there once; with motion reduced nothing (the
//     page's own caption says it);
//   - a caravan's arrival: one line where its road ended, naming what it carried most of (the first of equals) or
//     only that it arrived; over the village it arrived at where it names one; heard once;
//   - each piece these moments draw — a training's figure, a building's glint, a building done —, drawn as the
//     effects engine draws it (inside a save and a restore of the engine's own), gives the context it was lent back
//     as it was: it restores as often as it saves — through its seconds, at each motion level, at three distances
//     the village is drawn at (the page plays these moments only then), on the flat map and the tilted one
//     (2026-12-06: a `save` or a `restore` taken out of them was noticed by no test); and each begins its own path,
//     whatever path an earlier painter left (a path is no part of what `save` and `restore` keep): over such a path
//     it draws what it draws on a fresh canvas (2026-12-06: the first fresh path of the glint, of the dust or of the
//     shine taken out was noticed by no test); each of its shapes is on a fresh path of its own and painted
//     (2026-12-06: a later fresh path, or a fill or a stroke, taken out — of the glint, the dust, the light that
//     flies, the shine — was noticed by no test); it paints no path with no shape on it (2026-12-06: the points of
//     the glint, the dust or its shade, the head and the tail of the light that flies, or the ring at the building's
//     foot, taken out was noticed by no test: the fill or the stroke after it painted nothing), nor fills one with
//     nothing inside it (2026-12-06: the glint's points set along one line through its middle — the angle of each
//     reckoned wrong — was noticed by no test: its fill filled nothing); and it draws — and the trained figure,
//     with its sheets at hand, is drawn — only with what a browser takes: finite numbers, no
//     negative radius or dash, colours a browser reads (2026-12-06: a figure of no height, or at no point as it sets
//     off, dust at no point or of a negative size, a glint of no size as it begins, a light that flies through no
//     point, and a tail and a shine of a negative size were noticed by no test).
// (Node has no images: a figure's sheet is at hand only in the one test that stands an image in for Node —
// `withSheets`, which loads each sheet of the art pack's folder at once and is taken off after. The file reads
// living/moments.mjs, whose imports reach modules that name key APIs — fx/rand.mjs, map/tilt.mjs, and the vendored
// curves the page's seal.mjs loads on demand —. The key-free CI job, scripts/ci/node-keyfree.sh, runs it with its
// guard where scripts/ci/node-key-reviewed.txt has a row for it, and leaves it out where
// scripts/ci/node-key-tests.txt lists it instead; alone, run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-moments.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS } from '../../permutation-server/web/map.mjs';
import { RESOURCE_ORDER } from '../../permutation-server/web/frontier/fi18n.mjs';
import { BUILD_ITEMS, UNIT_ORDER, WORKSHOP } from '../../permutation-server/web/frontier/fland.mjs';
import { forceArtPack } from '../../permutation-server/web/frontier/art/pack.mjs';
import { RESOURCE_ICON, resourceIcon } from '../../permutation-server/web/frontier/hud/icons.mjs';
import { villagePlace } from '../../permutation-server/web/frontier/map/plates.mjs';
import { ANNEX_AT, VILLAGE, VILLAGE_PALETTE, setWorkshopPlace } from '../../permutation-server/web/frontier/map/village.mjs';
import { MINI_KINDS, preloadMinis } from '../../permutation-server/web/frontier/people/minis.mjs';
import { FORGE_PLACE, forgeAt } from '../../permutation-server/web/frontier/living/forge.mjs';
import { blockSlots, chipWidth } from '../../permutation-server/web/frontier/living/room.mjs';
import { LEDGER, MAKER_OF, RAISED, TRAIN_ENTRY, gateOf, ledgerBase, ledgerWords, makerSpot, playArrival, playLedger, playRaised, playTraining, trainEntryAt } from '../../permutation-server/web/frontier/living/moments.mjs';
import { given, lent, markKey } from './living-context-fixtures.mjs';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
/** The zoom the page opens at (map/fmap.mjs HOME_ZOOM, a number held here: that module is not read). */
const OPENS = 1.15;

/**
 * Two villages of the viewer's own, drawn as its larger picture (`hero`); the map's picture of the second is mirrored
 * (map/sprites.mjs draws a village with `variant` (q·7 + r·13) & 1, a number held here).
 */
const HOME = Object.freeze({ x: 520, y: 340, q: 2, r: 0, tier: 2, hero: true, p: 1, pq: 0, site: 4, idx: 7, state: 1, owner: 1 });
const MIRRORED = Object.freeze({ x: -260, y: 90, q: 2, r: -1, tier: 1, hero: true, p: 1, pq: 0, site: 5, idx: 8, state: 1, owner: 1 });
const flipOf = u => ((u.q * 7 + u.r * 13) & 1 ? -1 : 1);
/** More places for the mirror: odd columns of both signs, rows of both signs (by the rule above, (3,0) and (-1,2) mirrored, (3,1) and (-3,-1) not). */
const PLACES = Object.freeze([HOME, MIRRORED, { ...HOME, q: 3, r: 0 }, { ...HOME, q: 3, r: 1 }, { ...HOME, q: -1, r: 2 }, { ...HOME, q: -3, r: -1 }]);
const middleOf = u => { const pl = villagePlace(u); return { x: u.x + pl.x, y: u.y + pl.y }; };

/** An effects engine that keeps what it is asked for: `level` its motion level; with 'off' it adds nothing (fx/engine.mjs add). */
function engineOf(level = 'full') {
  const added = [], played = [], emitted = [], hushed = [], sounds = [];
  return {
    added, played, emitted, hushed, sounds,
    motionLevel: () => level,
    add(spec) { added.push(spec); return level === 'off' ? null : { id: added.length, cancel() {} }; },
    play(name, args) { played.push({ name, ...args }); return []; },
    emit(kind, o = {}) { emitted.push({ kind, ...o }); return 0; },
    hush(at, dur, delay) { hushed.push({ at, dur, delay }); },
    sound(name, o = {}) { sounds.push({ name, ...o }); return true; },
  };
}
/** A context that keeps every call made of it, by name and with what it was made with (`calls`); what is set is kept as `=name`. */
function recorder() {
  const calls = [], s = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1 };
  return new Proxy({}, {
    get(_, k) {
      if (k === 'calls') return calls;
      if (Object.hasOwn(s, k)) return s[k];
      return typeof k === 'string' ? (...a) => { calls.push({ op: k, a }); } : undefined;
    },
    set(_, k, v) { s[k] = v; calls.push({ op: `=${String(k)}`, v }); return true; },
  });
}
const ops = (g, op) => g.calls.filter(c => c.op === op);
/** Which numbers of a call of the canvas are radii, by the call's name: a browser throws at a negative one. */
const RADII = Object.freeze({ arc: [2], arcTo: [4], ellipse: [2, 3], createRadialGradient: [2, 5] });
/** A colour that names a number that is not one: a browser keeps the paint it had, and throws at a gradient stop in it. */
const BAD_COLOUR = /NaN|Infinity|undefined/;
/**
 * Whether a browser takes all that `recorder` `g` was handed: every number finite — a point, a size, a turn, a
 * transform's, a dash's, a width or an alpha set (a browser draws nothing of such a path, image or text, takes no such
 * transform, width, alpha or dash, and throws at such a gradient) —, no negative radius or dash (a browser throws at
 * the radius, and takes no such dash), no colour set that names a number that is not one. A stand-in of a test takes
 * any of them.
 */
const drawable = g => g.calls.every(c => {
  const nums = [...(c.a ?? []).flatMap(x => (Array.isArray(x) ? x : [x])), c.v].filter(x => typeof x === 'number');
  return nums.every(Number.isFinite) && !(RADII[c.op] ?? []).some(i => c.a[i] < 0) && !(c.op === 'setLineDash' && nums.some(x => x < 0)) && !(typeof c.v === 'string' && BAD_COLOUR.test(c.v));
});
/**
 * The figures' painter with its sheets at hand, as in a browser once they have loaded (Node has no images): while `fn`
 * runs, an image stand-in takes each sheet people/minis.mjs asks for and has it loaded at once, of the layout's own
 * size (six columns, a row a kind: cells of 160 px at @1x, of 320 at @2x). The sheets asked for are the art pack's
 * folder's — art/pack.mjs's switch held on —, so the ones loaded here are none of those the rest of this file asks
 * for (the switch is off there, and there is no image to load them with). The stand-in is taken off, and the switch
 * given back to the season, after.
 */
function withSheets(fn) {
  const had = Object.hasOwn(globalThis, 'Image'), was = globalThis.Image;
  globalThis.Image = class {
    set src(v) { this.url = v; const cell = v.includes('/@2x/') ? 320 : 160; this.width = cell * 6; this.height = cell * MINI_KINDS.length; this.onload?.(); }
    get src() { return this.url; }
  };
  forceArtPack(true);
  try { for (let f = 0; f < 6; f++) preloadMinis(f); return fn(); } finally { forceArtPack(null); if (had) globalThis.Image = was; else delete globalThis.Image; }
}
/** What was drawn of the sheets: each figure's nation (its sheet's: art/units/…/units_<nation>.webp), its kind (its cell's row) and its cell's column (the facing and the step). */
const sheetFigures = g => ops(g, 'drawImage').filter(c => typeof c.a[0]?.src === 'string').map(({ a: [img, sx, sy] }) => ({ nation: Number(img.src.match(/units_(\d+)\.webp$/)?.[1]), kind: MINI_KINDS[sy / (img.width / 6)], col: sx / (img.width / 6) }));
/** A document that keeps the elements made of it (enough for the plates of the effects' HUD layer: fx/effects.mjs node, and the variables set on them, setVars). */
const doc = {
  createElement(tag) {
    return { tag, className: '', textContent: '', dataset: {}, style: { setProperty(k, v) { this[k] = v; } }, children: [], html: null,
      append(...c) { this.children.push(...c); }, insertAdjacentHTML(at, html) { this.html = html; }, get firstElementChild() { return null; } };
  },
};
/** What a plate of the HUD layer says: its picture's markup and its words. */
const plateOf = spec => { const el = spec.dom.make(doc), plate = el.children[0]; return { tone: el.dataset.tone, icon: plate.html, text: plate.children.find(c => c.className === 'fx-tag-text')?.textContent ?? null }; };

test('a training: one effect of a few seconds — never a loop —, one figure in it at every moment, and nothing for a nation that is not one of the six', () => {
  const asked = [], e = engineOf();
  assert.ok(playTraining(e, { tile: HOME, unit: 0, faction: 1, seed: 3, standAt: (x, y) => { asked.push({ x, y }); return null; } }));
  assert.equal(e.added.length, 1);
  const [spec] = e.added;
  assert.deepEqual(Object.keys(spec).sort(), ['draw', 'dur', 'layer', 'name', 'seed'], 'no repeat, no delay, nothing more');
  assert.equal(spec.name, 'living:train');
  assert.equal(spec.layer, 'top');
  assert.equal(spec.dur, TRAIN_ENTRY.dur);
  assert.ok(spec.dur > 1 && spec.dur < 5, 'a moment');
  for (const mode of ['full', 'reduced']) for (let i = 0; i <= 20; i++) {
    asked.length = 0;
    spec.draw(recorder(), { mode, k: i / 20, t: (i / 20) * spec.dur, zoom: OPENS });
    assert.equal(asked.length, 1, `one figure: ${mode} ${i / 20}`);
  }
  assert.deepEqual(e.played, []);
  assert.deepEqual(e.emitted, []);
  for (const [what, engine, o] of [
    ['no engine', null, { tile: HOME, faction: 1 }],
    ['an engine that cannot add', { play() {} }, { tile: HOME, faction: 1 }],
    ['no village', engineOf(), { faction: 1 }],
    ['nation 6', engineOf(), { tile: HOME, faction: 6 }],
    ['nation -1', engineOf(), { tile: HOME, faction: -1 }],
    // (a record that names no nation: `null >= 0` is true, and until 2026-12-06 such a record had its figure painted
    // — the figure's painter went after a sheet of nation "null", which does not exist —, as had one of nation 1.5)
    ['no nation', engineOf(), { tile: HOME, faction: null }],
    ['nation 1.5', engineOf(), { tile: HOME, faction: 1.5 }],
    ['nation "2"', engineOf(), { tile: HOME, faction: '2' }],
    ['nation NaN', engineOf(), { tile: HOME, faction: NaN }],
  ]) {
    assert.equal(playTraining(engine, o), null, what);
    if (engine?.added) assert.equal(engine.added.length, 0, what);
  }
  assert.equal(playTraining(engineOf('off'), { tile: HOME, faction: 1 }), null, 'effects off');
  // every one of the six nations has its figure — the first of them too (a check of `> 0` for `>= 0` passed until
  // 2026-12-06: no test trained nation 0)
  for (const faction of [0, 1, 2, 3, 4, 5]) { const one = engineOf(); assert.ok(playTraining(one, { tile: HOME, unit: 2, faction }), `nation ${faction}`); assert.equal(one.added.length, 1, `nation ${faction}`); }
  // whose and which the figure is: painted from its nation's own sheet, as the unit the record trained (fland.mjs
  // UNIT_ORDER, the rules' order of the units), facing the gate (the first column: facing right, standing with motion
  // reduced) — with its sheets at hand, as in a browser once they have loaded. (Until 2026-12-06 no test had a sheet at
  // hand: a figure painted from nation 0's sheet whatever the record's nation passed. And a figure whose height, taken
  // out of TRAIN_ENTRY, was not a number passed: a browser draws no image of such a size; all it is drawn with must
  // now be what a browser takes)
  for (const [faction, unit] of [[3, 2], [5, 0], [1, 5], [0, 4]]) {
    const one = engineOf();
    playTraining(one, { tile: HOME, unit, faction });
    const drawn = withSheets(() => { const g = recorder(); one.added[0].draw(g, { mode: 'reduced', k: 0.5, t: 1.2, zoom: OPENS }); assert.ok(drawable(g), `a browser takes all it is drawn with: nation ${faction}, unit ${unit}`); return sheetFigures(g); });
    assert.deepEqual(drawn, [{ nation: faction, kind: UNIT_ORDER[unit].toLowerCase(), col: 0 }], `nation ${faction}, unit ${unit}`);
  }
  // and it walks: in full motion, over its way up the road, the two steps of its sheet's walk (columns 1 and 2, facing
  // right); with motion reduced it stands, at every moment (column 0). (2026-12-06: until then a figure that went up
  // the road without a step passed; so did one that set off from no point — its way divided by how far it had gone,
  // nothing at the start —, where a browser draws nothing)
  const walker = engineOf();
  playTraining(walker, { tile: HOME, unit: 0, faction: 1 });
  const cols = mode => withSheets(() => [...new Set(Array.from({ length: 11 }, (_, i) => { const g = recorder(), k = (i / 10) * TRAIN_ENTRY.walk; walker.added[0].draw(g, { mode, k, t: k * TRAIN_ENTRY.dur, zoom: OPENS }); assert.ok(drawable(g), `a browser takes all it is drawn with: ${mode} @${k}`); return sheetFigures(g).map(f => f.col); }).flat())].sort());
  assert.deepEqual([cols('full'), cols('reduced')], [[1, 2], [0]]);
});

test('the trained figure walks up the gate road and goes in at the village\'s gate, there for its moment and gone; with motion reduced it stands at the gate and does not walk', () => {
  for (const tile of [HOME, MIRRORED]) for (const tier of [0, 1, 2, 3]) {
    const u = { ...tile, tier }, gate = gateOf(u), pl = villagePlace(u), asked = [], e = engineOf(), at0 = `${u.q},${u.r} tier ${tier}`;
    // (the gate: the near middle of the village's ring, as the map draws it — its ring by tier, with its flattening)
    assert.ok(near(gate.x, u.x + pl.x) && near(gate.y, u.y + pl.y + VILLAGE.ring[tier] * VILLAGE_PALETTE.F * RADIUS * pl.scale), `the gate: ${at0}`);
    playTraining(e, { tile: u, unit: 3, faction: 2, standAt: (x, y) => { asked.push({ x, y }); return null; } });
    const { draw } = e.added[0];
    const where = (k, mode) => { asked.length = 0; draw(recorder(), { mode, k, t: k * TRAIN_ENTRY.dur, zoom: OPENS }); return asked[0]; };
    const start = where(0, 'full'), inside = where(TRAIN_ENTRY.walk, 'full');
    assert.ok(start.y > gate.y + RADIUS * 0.5 && Math.abs(start.x - gate.x) > RADIUS * 0.5, `it starts down the gate road: ${at0}`);
    assert.ok(near(inside.x, gate.x) && inside.y < gate.y && inside.y > gate.y - RADIUS * 0.3, `it goes in at the gate: ${at0}`);
    assert.deepEqual(where(1, 'full'), inside, `and stays in as it goes: ${at0}`);
    let last = start;
    for (let i = 1; i <= 12; i++) {
      const p = where((i / 12) * TRAIN_ENTRY.walk, 'full');
      assert.ok(p.y <= last.y + 1e-9 && Math.abs(p.x - gate.x) <= Math.abs(last.x - gate.x) + 1e-9, `up the road, toward the gate: ${at0} ${i}`);
      last = p;
    }
    const still = where(0, 'reduced');
    assert.ok(near(still.x, gate.x) && Math.abs(still.y - gate.y) < RADIUS * 0.2, `motion reduced: at the gate: ${at0}`);
    for (const k of [0.1, 0.5, 0.76, 0.95, 1]) assert.deepEqual(where(k, 'reduced'), still, `motion reduced: it does not walk (${k}): ${at0}`);
  }
  const g = gateOf(HOME);
  assert.equal(trainEntryAt(g, 0).alpha, 0, 'it comes into sight');
  assert.equal(trainEntryAt(g, 0.5).alpha, 1);
  assert.equal(trainEntryAt(g, 1).alpha, 0, 'and is gone');
  for (let i = 0; i <= 40; i++) { const a = trainEntryAt(g, i / 40).alpha; assert.ok(a >= 0 && a <= 1); }
});

// (unit 5, 2026-12-08: until then the recruit set out to the left of the gate road whatever lay there — by a village
// with a lake there, over the water: 938. Where it sets out is living/paint.mjs entryFrom's, by the land; the living
// map hands it on: living/index.mjs trainings)
test('a training\'s recruit sets out where it is told — to the right of the gate road it walks up mirrored, turned the way it goes; from the foot of the road, straight up it —, and goes in at the gate all the same; told nothing it can use, from where it set out before. With motion reduced it stands at the gate wherever it would have set out', () => {
  const right = { x: -TRAIN_ENTRY.from.x, y: TRAIN_ENTRY.from.y }, foot = { x: 0, y: TRAIN_ENTRY.foot };
  for (const tile of [HOME, MIRRORED]) for (const tier of [0, 1, 2, 3]) {
    const u = { ...tile, tier }, g = gateOf(u), at0 = `${u.q},${u.r} tier ${tier}`;
    for (let i = 0; i <= 20; i++) {
      const k = i / 20, l = trainEntryAt(g, k), r = trainEntryAt(g, k, right), f = trainEntryAt(g, k, foot);
      assert.ok(near(r.x - g.x, g.x - l.x) && near(r.y, l.y) && r.alpha === l.alpha, `to the right of the road: mirrored about it (${k}): ${at0}`);
      assert.ok(f.x === g.x && f.y <= g.y + RADIUS * TRAIN_ENTRY.foot + 1e-9 && f.alpha === l.alpha, `from its foot: straight up the road (${k}): ${at0}`);
    }
    // (the foot of the road: 0.12 of a hex radius before the gate, to the last bit — where the figure stood with
    // motion reduced before unit 5, a number there and then. Unit 5's second review: 0.19, or 0, passed every test —
    // the tests worked the point out from TRAIN_ENTRY.foot itself)
    assert.deepEqual([trainEntryAt(g, 0, right), trainEntryAt(g, 0, foot)], [{ x: g.x + RADIUS * right.x, y: g.y + RADIUS * right.y, alpha: 0 }, { x: g.x, y: g.y + RADIUS * 0.12, alpha: 0 }], `where it sets out: ${at0}`);
    for (const from of [right, foot]) { const p = trainEntryAt(g, TRAIN_ENTRY.walk, from); assert.ok(near(p.x, g.x) && near(p.y, g.y - RADIUS * TRAIN_ENTRY.into), `in at the gate: ${at0}`); }
  }
  // told nothing it can use — no start, a start without its numbers or of no number, a word —: from where it set out before
  const g = gateOf(HOME);
  for (const bad of [undefined, null, {}, { x: 0.72 }, { x: NaN, y: 0.82 }, { x: 0.72, y: Infinity }, 'right', 1]) for (const k of [0, 0.3, TRAIN_ENTRY.walk]) assert.deepEqual(trainEntryAt(g, k, bad), trainEntryAt(g, k), `${String(JSON.stringify(bad))} at ${k}`);
  // the effect: where its figure is asked of the tilt — where it sets out, and in at the gate —, turned the way it
  // goes (from the left of the road and from its foot facing right: the sheet's first columns; from the right, the
  // other facing's), walking in full motion; with motion reduced it stands at the gate, turned as it would have gone
  for (const [say, from, cols] of [['the left', TRAIN_ENTRY.from, [[1, 2], [0]]], ['the right', right, [[4, 5], [3]]], ['the foot', foot, [[1, 2], [0]]], ['nothing it can use', { x: NaN, y: 0 }, [[1, 2], [0]]]]) {
    const e = engineOf(), asked = [];
    playTraining(e, { tile: HOME, unit: 0, faction: 1, from, standAt: (x, y) => { asked.push({ x, y }); return null; } });
    const { draw } = e.added[0], go = Number.isFinite(from.x) ? from : TRAIN_ENTRY.from;
    const where = (k, mode) => { asked.length = 0; draw(recorder(), { mode, k, t: k * TRAIN_ENTRY.dur, zoom: OPENS }); return asked[0]; };
    assert.deepEqual(where(0, 'full'), { x: g.x + RADIUS * go.x, y: g.y + RADIUS * go.y }, `${say}: where it sets out`);
    const inside = where(TRAIN_ENTRY.walk, 'full');
    assert.ok(near(inside.x, g.x) && near(inside.y, g.y - RADIUS * TRAIN_ENTRY.into), `${say}: in at the gate`);
    for (const k of [0, 0.5, 1]) assert.deepEqual(where(k, 'reduced'), { x: g.x, y: g.y + RADIUS * 0.12 }, `${say}: motion reduced, at the gate (${k})`);
    const colsOf = mode => withSheets(() => [...new Set(Array.from({ length: 11 }, (_, i) => { const c = recorder(), k = (i / 10) * TRAIN_ENTRY.walk; draw(c, { mode, k, t: k * TRAIN_ENTRY.dur, zoom: OPENS }); assert.ok(drawable(c), `${say}: a browser takes all it is drawn with: ${mode} @${k}`); return sheetFigures(c).map(f => f.col); }).flat())].sort());
    assert.deepEqual([colsOf('full'), colsOf('reduced')], cols, `${say}: turned the way it goes`);
  }
});

test('where what a village makes is made: the building that makes it, where the village\'s picture draws it, mirrored as it is — only where the village has built it, on the picture that shows what is built', () => {
  const built = [1, 2, 1, 1, 1, 1, 3];
  // (on villages of odd columns and of rows of both signs too: until 2026-12-06 only two villages of column 2 were
  // tried, and a mirror asked by the row alone passed)
  for (const tile of PLACES) for (const tier of [0, 1, 2, 3]) {
    const u = { ...tile, tier }, pl = villagePlace(u), U = RADIUS * pl.scale, { x: cx, y: cy } = middleOf(u), k = VILLAGE.ring[tier] / 0.78, flip = flipOf(u);
    for (let i = 0; i < 7; i++) {
      const m = MAKER_OF[i], s = makerSpot(u, i, built), at = `${u.q},${u.r} tier ${tier} store ${RESOURCE_ORDER[i]}`;
      assert.equal(s.at, 'building', at);
      if (m === 6) { const f = forgeAt(u).foot; assert.ok(near(s.x, f.x) && near(s.y, f.y), `the forge's foot: ${at}`); }
      else assert.ok(near(s.x, cx + flip * ANNEX_AT[m][0] * k * U) && near(s.y, cy + ANNEX_AT[m][1] * k * VILLAGE_PALETTE.F * U), at);
    }
  }
  assert.deepEqual(PLACES.map(flipOf), [1, -1, -1, 1, -1, 1], 'both ways, on both kinds of column');
  // the forge where the living map has moved it, beside the standard (living/forge.mjs FORGE_PLACE): the arms are made
  // there, not where the annexes' table puts it — which is where the forge stands only while it is not moved, so a
  // spot asked of that table passed until 2026-12-06
  try {
    setWorkshopPlace(FORGE_PLACE);
    for (const tile of PLACES) for (const tier of [0, 1, 2, 3]) {
      const u = { ...tile, tier }, s = makerSpot(u, RESOURCE_ORDER.indexOf('Horses'), built), f = forgeAt(u).foot, at = `${u.q},${u.r} tier ${tier}`;
      assert.ok(near(s.x, f.x) && near(s.y, f.y), `the moved forge's foot: ${at}`);
      assert.ok(Math.hypot(s.x - (middleOf(u).x + flipOf(u) * ANNEX_AT[6][0] * (VILLAGE.ring[tier] / 0.78) * RADIUS * villagePlace(u).scale), s.y - (middleOf(u).y + ANNEX_AT[6][1] * (VILLAGE.ring[tier] / 0.78) * VILLAGE_PALETTE.F * RADIUS * villagePlace(u).scale)) > 1, `and not where the table put it: ${at}`);
    }
  } finally { setWorkshopPlace(null); }
  // which building makes each store: the one of the build catalog that produces it (fland.mjs BUILD_ITEMS, items 0–5,
  // whose index is that of the village's picture's addition for it: map/village.mjs ANNEX_AT), and the workshop — the
  // seventh, where map/board.mjs buildingsOf counts it and the picture draws the forge — for the arms an S1 season keeps
  // in the Horses slot (fs1.mjs WORKSHOP); none for a store no building makes. (Until 2026-12-06 only the forge's was
  // held: the six others could be swapped among themselves, and no test said so)
  const makes = RESOURCE_ORDER.map(r => (r === WORKSHOP.resource ? 6 : BUILD_ITEMS.find(b => b.resource === r && b.perHour > 0)?.item));
  assert.deepEqual({ ...MAKER_OF }, Object.fromEntries(makes.flatMap((m, i) => (m === undefined ? [] : [[i, m]]))));
  assert.equal(MAKER_OF[RESOURCE_ORDER.indexOf('Horses')], 6, 'arms are made at the forge');
  for (const [what, u, i, b] of [
    ['not built', HOME, 0, [0, 1, 1, 1, 1, 1, 1]],
    ['the forge not built', HOME, 4, [1, 1, 1, 1, 1, 1, 0]],
    ['no counts', HOME, 3, null],
    ['the smaller picture, which shows no building', { ...HOME, hero: false }, 0, built],
    ['a store no building makes', HOME, 7, built],
  ]) assert.deepEqual(makerSpot(u, i, b), { ...middleOf(u), at: 'village' }, what);
  // (upright under the tilt, about the village's middle, as the village's own picture stands)
  const m = { sh: 0.3, vs: 0.6 }, { x: cx, y: cy } = middleOf(HOME), plain = makerSpot(HOME, 1, built);
  const asked = [], stood = makerSpot(HOME, 1, built, (x, y) => { asked.push({ x, y }); return m; });
  assert.deepEqual(asked, [{ x: cx, y: cy }]);
  assert.ok(near(stood.x, plain.x + m.sh * (plain.y - cy)) && near(stood.y, cy + m.vs * (plain.y - cy)));
  assert.equal(stood.at, 'building');
});

const LINES = Object.freeze([{ store: 0, resource: 'Food', n: 12 }, { store: 3, resource: 'Ore', n: 3.46 }, { store: 4, resource: 'Horses', n: 0.5 }]);

test('the turn\'s making: a plate a store with its picture and the number given, one after the other under the turn\'s heading; the village\'s labels make way; nothing carried anywhere', () => {
  const e = engineOf(), spots = { 0: { x: 610, y: 280, at: 'building' }, 3: { x: 540, y: 300, at: 'village' }, 4: null };
  assert.equal(playLedger(e, LINES, { u: HOME, turn: 44, spotOf: s => spots[s], seed: 9 }), 3);
  const made = e.added.filter(a => a.name === 'living:made');
  assert.equal(made.length, 4, 'the heading and three plates');
  assert.ok(made.every(a => a.layer === 'hud'));
  assert.deepEqual(plateOf(made[0]), { tone: 'ivory', icon: null, text: 'ターン 44' });
  assert.ok(made[0].delay < made[1].delay, 'the heading first');
  assert.deepEqual(made.slice(1).map(plateOf), [
    { tone: 'gold', icon: String(resourceIcon('Food', 'fx-tag-ic')), text: '+12' },
    { tone: 'gold', icon: String(resourceIcon('Ore', 'fx-tag-ic')), text: '+3.5' },
    { tone: 'gold', icon: String(resourceIcon('Horses', 'fx-tag-ic')), text: '+0.5' },
  ]);
  assert.deepEqual(ledgerWords(LINES).texts, ['+12', '+3.5', '+0.5']);
  // two plates of a row stand the widest plate and the room between apart — never on each other (a pitch of the
  // narrowest, or of none, passed until 2026-12-06)
  assert.equal(ledgerWords(LINES).pitch, Math.max(...['+12', '+3.5', '+0.5'].map(chipWidth)) + LEDGER.room);
  assert.ok(chipWidth('+3.5') > chipWidth('+12'), 'the widest is not the first');
  assert.equal(ledgerWords([]).pitch, 0);
  assert.deepEqual(made.slice(1).map(a => a.delay), LINES.map((_, i) => LEDGER.at + i * LEDGER.gap), 'one after the other');
  assert.ok(made.slice(1).every(a => a.dur === LEDGER.dur));
  // the building that made the food glints, once, as its number comes; the ore's maker is not in the picture, the arms' has no spot
  const glints = e.added.filter(a => a.name === 'living:glint');
  assert.equal(glints.length, 1);
  assert.equal(glints[0].delay, LEDGER.at);
  assert.equal(glints[0].dur, LEDGER.glint);
  assert.equal(glints[0].layer, 'top');
  const g = recorder();
  glints[0].draw(g, { mode: 'full', k: 0.3 });
  assert.ok(ops(g, 'arc').length > 0 && near(ops(g, 'arc')[0].a[0], spots[0].x) && near(ops(g, 'arc')[0].a[1], spots[0].y - RADIUS * 0.34), 'over the building');
  for (const k of [0, 0.3, 0.7, 1]) { const r = recorder(); glints[0].draw(r, { mode: 'reduced', k }); assert.deepEqual(r.calls, [], `motion reduced: no glint (${k})`); }
  assert.deepEqual(e.added.map(a => a.name).sort(), ['living:glint', 'living:made', 'living:made', 'living:made', 'living:made']);
  assert.deepEqual(e.emitted, [], 'nothing flies');
  assert.deepEqual(e.played, [], 'no caption');
  assert.deepEqual(e.sounds, [], 'no sound');
  assert.deepEqual(e.hushed, [{ at: { p: 1, q: 0, tile: 7 }, dur: LEDGER.dur + 2 * LEDGER.gap + 0.25, delay: LEDGER.at - 0.3 }], 'the village\'s labels make way, once');
});

test('the turn\'s making says nothing without its lines, its village or an engine that adds; no heading without a turn; with effects off nothing is said', () => {
  for (const turn of [undefined, null, 44.5, '44']) {
    const e = engineOf();
    assert.equal(playLedger(e, LINES, { u: HOME, turn, spotOf: () => null }), 3);
    assert.deepEqual(e.added.map(plateOf).map(p => p.text), ['+12', '+3.5', '+0.5'], `no heading: ${turn}`);
  }
  for (const [what, engine, lines, u] of [
    ['no engine', null, LINES, HOME],
    ['an engine that cannot add', { play() {} }, LINES, HOME],
    ['no lines', engineOf(), [], HOME],
    ['lines that are none', engineOf(), null, HOME],
    ['no village', engineOf(), LINES, null],
  ]) {
    assert.equal(playLedger(engine, lines, { u, turn: 44, spotOf: () => ({ x: 0, y: 0, at: 'building' }) }), 0, what);
    if (engine?.added) assert.deepEqual(engine.added, [], what);
    if (engine?.hushed) assert.deepEqual(engine.hushed, [], what);
  }
  const off = engineOf('off');
  assert.equal(playLedger(off, LINES, { u: HOME, turn: 44, spotOf: () => ({ x: 0, y: 0, at: 'building' }) }), 0);
  assert.deepEqual(off.added.map(a => a.name).filter(n => n !== 'living:made'), [], 'effects off: no glint is asked for');
  assert.deepEqual(off.hushed, [], 'effects off: nothing makes way');
});

// (2026-12-06: until then no test stood a plate of the block anywhere — they were made, and never placed: a block that
// climbed with motion reduced and stood still in full motion passed, as did one standing anywhere, one whose heading
// went before its last plate, and one shown while its village was out of the picture or the map was covered)
test('the turn\'s making, where it stands: over the village\'s own label pile — its lowest row where the village\'s name plate stood, the rows above it, the heading over them while any of them stands, the plates of a row side by side about the village\'s middle —, moved only as the page leaves room; there for its moment; it climbs a little as it comes in full motion and stands still with motion reduced; not shown while its village is out of the picture or the map is covered', () => {
  const lines = [...LINES, { store: 1, resource: 'Wood', n: 7 }], e = engineOf();
  playLedger(e, lines, { u: HOME, turn: 44 });
  const [head, ...plates] = e.added.filter(a => a.name === 'living:made'), { pitch } = ledgerWords(lines), last = plates[plates.length - 1];
  assert.deepEqual(blockSlots(lines.length).map(s => [s.col, s.row]), [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]], 'four numbers: two rows of two');
  assert.ok(head.delay < plates[0].delay && near(head.delay + head.dur, last.delay + last.dur), 'the heading comes first and goes with the last plate');
  // one frame of a plate, as the effects engine gives it (fx/engine.mjs stateOf): the map's box in the page (`stage`),
  // the village's middle as it is seen there (`anchor`), the village's label pile (`pileRise`), and what the page
  // leaves free (fx/safe.mjs: `covered`, and `place`, which here moves a plate a little)
  const STAGE = Object.freeze({ left: 100, top: 50, width: 1200, height: 800 }), IN = Object.freeze({ x: 700, y: 400 });
  const frame = (spec, { el = spec.dom.make(doc), A = IN, t = 1, mode = 'reduced', covered = false, pile = 80, zoom = OPENS } = {}) => {
    const anchored = [], piles = [], asked = [];
    spec.dom.update(el, { t, dur: spec.dur, mode, zoom, stage: STAGE,
      anchor: (x, y) => { anchored.push({ x, y }); return A; },
      pileRise: at => { piles.push(at); return pile; },
      free: { covered, place: (x, y, w, h) => { asked.push({ x, y, w, h }); return { x: x + 3, y: y - 5 }; } } });
    return { el, anchored, piles, asked, at: asked[0], vars: el.style };
  };
  // of the village it speaks of: its middle, and the label pile of its own place
  for (const spec of [head, ...plates]) assert.deepEqual((({ anchored, piles }) => ({ anchored, piles }))(frame(spec)), { anchored: [middleOf(HOME)], piles: [{ p: 1, q: 0, tile: 7 }] });
  // the lowest row where the village's name plate stood (ledgerBase of the pile), the other a row above it, the
  // plates of a row a pitch apart about the village's middle; the heading over the top row, in the middle
  const base = IN.y - ledgerBase(80, OPENS), [a, b, c, d] = plates.map(p => frame(p).at), h = frame(head).at;
  assert.deepEqual([[a.x, a.y], [b.x, b.y], [c.x, c.y], [d.x, d.y], [h.x, h.y]], [[IN.x - pitch / 2, base - LEDGER.row], [IN.x + pitch / 2, base - LEDGER.row], [IN.x - pitch / 2, base], [IN.x + pitch / 2, base], [IN.x, base - 2 * LEDGER.row]]);
  // the higher the pile, the higher the block, by as much; with none — the map does not say it —, over the roofs,
  // the higher as the map draws them larger
  assert.equal(frame(plates[2], { pile: 120 }).at.y, c.y - 40);
  const roofs = zoom => frame(plates[2], { pile: null, zoom }).at.y;
  assert.ok(roofs(2) < roofs(OPENS) && roofs(OPENS) < IN.y);
  // a village whose place is not whole has no pile to ask (its plates stand over its roofs), and nothing makes way
  const e2 = engineOf();
  playLedger(e2, LINES, { u: { ...HOME, idx: undefined }, turn: 44 });
  assert.deepEqual([frame(e2.added[1]).piles, frame(e2.added[1]).at.y, e2.hushed], [[], IN.y - ledgerBase(null, OPENS), []]);
  // moved only as the page leaves room: it stands where the page put it, and asks room as large as its plate — as its
  // words make it before the page has laid it out
  const f = frame(plates[0]);
  assert.ok(near(parseFloat(f.vars['--fx-x']), a.x + 3, 0.051) && near(parseFloat(f.vars['--fx-y']), a.y - 5, 0.051), 'where the page put it');
  assert.ok([f.vars['--fx-x'], f.vars['--fx-y']].every(v => /^-?\d+(\.\d+)?px$/.test(v)), 'in px');
  assert.ok(f.at.w === chipWidth('+12') && f.at.h > 0, 'before the page has laid it out');
  const laid = plates[0].dom.make(doc);
  Object.assign(laid.plate, { offsetWidth: 64, offsetHeight: 22 });
  assert.deepEqual((({ w, h: high }) => [w, high])(frame(plates[0], { el: laid }).at), [64, 22], 'laid out: its own size');
  // there for its moment, at either motion level: whole in the middle of it, gone at its end
  for (const mode of ['full', 'reduced']) assert.deepEqual([1, LEDGER.dur].map(t => Number(frame(plates[0], { mode, t }).vars['--fx-o'])), [1, 0], `${mode}: there for its moment`);
  // motion reduced: every plate stands still where it stands, at its own size
  for (const spec of [head, ...plates]) {
    const seen = [0.1, 0.5, 1, 2, 2.6].map(t => { const g = frame(spec, { t }); return [g.at, g.vars['--fx-x'], g.vars['--fx-y'], Number(g.vars['--fx-s']), Number(g.vars['--fx-po'])]; });
    for (const s of seen) assert.deepEqual(s, seen[0], 'motion reduced: it stands still');
    assert.deepEqual(seen[0].slice(3), [1, 1], 'motion reduced: it does not grow');
  }
  // full motion: it comes where it stands with motion reduced and climbs, as far as the block climbs, and stands there;
  // larger as it comes, its own size soon after
  const y = t => frame(plates[0], { t, mode: 'full' }).at.y, grow = t => Number(frame(plates[0], { t, mode: 'full' }).vars['--fx-s']);
  assert.ok(near(y(0), a.y) && y(0.5) < y(0), 'full motion: it climbs');
  assert.ok(near(y(LEDGER.dur * 0.7), a.y - LEDGER.rise) && near(y(LEDGER.dur), a.y - LEDGER.rise), 'full motion: as far as the block climbs, and stands there');
  assert.ok(grow(0) > 1 && grow(1) === 1, 'full motion: larger as it comes');
  // not shown while its village is out of the picture — on any side — or the map is covered; no room is asked for it
  // then, and it is shown again once its village is back in sight
  for (const [what, A, covered] of [['left of the picture', { x: STAGE.left - 40, y: IN.y }], ['right of it', { x: STAGE.left + STAGE.width + 40, y: IN.y }], ['above it', { x: IN.x, y: STAGE.top - 40 }], ['below it', { x: IN.x, y: STAGE.top + STAGE.height + 40 }], ['the map covered', IN, true]]) {
    const el = plates[0].dom.make(doc);
    assert.equal(frame(plates[0], { el }).el.hidden, false, `${what}: shown while it is in sight`);
    const out = frame(plates[0], { el, A, covered });
    assert.deepEqual([out.el.hidden, Number(out.vars['--fx-o']), out.asked], [true, 0, []], `${what}: not shown`);
    assert.equal(frame(plates[0], { el }).el.hidden, false, `${what}: shown again once it is back`);
  }
});

test('a building done: a moment after the page\'s own flash the yard\'s dust, then — only where the village\'s picture has that building — a light from over the yard to it that shines there; with motion reduced nothing', () => {
  const plot = { x: 300, y: 200, s: 26 }, spot = { x: 340, y: 170, at: 'building' };
  for (const [what, to] of [['to the building', spot], ['a building the picture does not have', { ...spot, at: 'village' }], ['no spot', null]]) {
    const e = engineOf();
    assert.ok(playRaised(e, { plot, spot: to, seed: 4 }), what);
    assert.equal(e.added.length, 1, what);
    const [spec] = e.added;
    assert.equal(spec.name, 'living:raised');
    assert.equal(spec.layer, 'top');
    assert.equal(spec.dur, RAISED.dur);
    assert.deepEqual(Object.keys(spec).sort(), ['draw', 'dur', 'layer', 'name', 'seed'], 'no repeat, no delay');
    for (let i = 0; i <= 20; i++) { const g = recorder(); spec.draw(g, { mode: 'reduced', k: i / 20, px: 1 }); assert.deepEqual(g.calls, [], `${what}: motion reduced (${i / 20})`); }
    let dust = 0, light = 0, shine = null;
    for (let i = 0; i <= 50; i++) {
      const g = recorder();
      spec.draw(g, { mode: 'full', k: i / 50, px: 1 });
      dust += ops(g, 'ellipse').length;
      light += ops(g, 'arc').length;
      if (i === 45) shine = ops(g, 'arc');
    }
    assert.ok(dust > 0, `${what}: the yard's dust`);
    // first nothing (the page's own flash is there), then the dust alone, and only then the light (2026-12-06: until
    // then a dust and a light drawn out of their times passed, and so did a light from anywhere)
    const seen = k => { const g = recorder(); spec.draw(g, { mode: 'full', k, px: 1 }); return [ops(g, 'ellipse').length > 0, ops(g, 'arc').length > 0]; };
    assert.deepEqual([seen(RAISED.dust[0] / 2), seen((RAISED.dust[0] + RAISED.fly[0]) / 2)], [[false, false], [true, false]], `${what}: nothing at first, then the dust alone`);
    if (to?.at === 'building') {
      assert.ok(light > 0, 'the light');
      assert.ok(shine.length > 0 && near(shine[0].a[0], spot.x) && near(shine[0].a[1], spot.y - RADIUS * 0.34), 'it shines over the building');
      // its way: it leaves from over the yard — over its middle, within the scaffold's height — and comes to where it
      // shines
      const head = k => { const g = recorder(); spec.draw(g, { mode: 'full', k, px: 1 }); return ops(g, 'arc')[0]?.a; };
      const way = q => RAISED.fly[0] + (RAISED.fly[1] - RAISED.fly[0]) * q;
      const [x0, y0] = head(way(0.01)), [x1, y1] = head(way(0.99));
      assert.ok(near(x0, plot.x, 0.01) && y0 < plot.y && y0 > plot.y - plot.s, 'it leaves from over the yard');
      assert.ok(near(x1, spot.x, 0.01) && near(y1, spot.y - RADIUS * 0.34, 0.01), 'and comes to where it shines');
    } else assert.equal(light, 0, `${what}: no light goes anywhere`);
    assert.deepEqual(e.played, [], what);
    assert.deepEqual(e.emitted, [], what);
  }
  for (const [what, engine, o] of [
    ['no engine', null, { plot }],
    ['no plot', engineOf(), {}],
    ['a plot that is no point', engineOf(), { plot: { x: NaN, y: 3, s: 10 } }],
  ]) {
    assert.equal(playRaised(engine, o), null, what);
    if (engine?.added) assert.deepEqual(engine.added, [], what);
  }
});

test('a caravan\'s arrival: one line where its road ended, naming what it carried most of — the first of equals — or only that it arrived; over the village it arrived at; heard once', () => {
  const said = (o, e = engineOf()) => { assert.equal(playArrival(e, { seed: 2, order: RESOURCE_ORDER, ...o }), true); assert.equal(e.played.length, 1); assert.equal(e.sounds.length, 1); return e.played[0]; };
  const most = said({ x: 10, y: 20, cargo: [0, 50, 0, 200, 0, 0, 0, 0] });
  assert.equal(most.name, 'tag');
  assert.equal(most.text, '到着 · 鉱石 200');
  assert.equal(most.icon, RESOURCE_ICON.Ore);
  assert.equal(most.x, 10);
  assert.equal(most.y, 20);
  const tie = said({ x: 10, y: 20, cargo: [0, 200, 0, 200, 0, 0, 0, 0] });
  assert.equal(tie.text, '到着 · 木材 200');
  assert.equal(tie.icon, RESOURCE_ICON.Wood);
  for (const cargo of [[], [0, 0, 0, 0, 0, 0, 0, 0], undefined]) {
    const none = said({ x: 10, y: 20, cargo });
    assert.equal(none.text, '到着', JSON.stringify(cargo));
    assert.equal(none.icon, null);
  }
  const over = said({ x: 10, y: 20, cargo: [5, 0, 0, 0, 0, 0, 0, 0], village: { p: 1, q: 0, tile: 7 } });
  assert.equal(over.text, '到着 · 食料 5');
  assert.equal(over.icon, RESOURCE_ICON.Food, 'the first store has its picture too');
  assert.deepEqual([over.p, over.q, over.tile, over.x, over.y], [1, 0, 7, undefined, undefined], 'over the village it arrived at');
  // most of: the largest wherever it stands — the first store too, before a smaller one —, and a load of one is a load
  // (until 2026-12-06 the largest stood after the smaller in every cargo tried: a choice of the LAST store carried passed)
  const first = said({ x: 10, y: 20, cargo: [100, 50, 0, 0, 0, 0, 0, 0] });
  assert.deepEqual([first.text, first.icon], ['到着 · 食料 100', RESOURCE_ICON.Food]);
  assert.equal(said({ x: 10, y: 20, cargo: [0, 0, 0, 1, 0, 0, 0, 0] }).text, '到着 · 鉱石 1');
  for (const [what, engine, o] of [
    ['no engine', null, { x: 1, y: 2 }],
    ['an engine that cannot play', { add() {} }, { x: 1, y: 2 }],
    ['no place', engineOf(), { x: NaN, y: 2 }],
  ]) {
    assert.equal(playArrival(engine, { cargo: [1], order: RESOURCE_ORDER, ...o }), false, what);
    if (engine?.played) assert.deepEqual(engine.played, [], what);
  }
});

/**
 * A piece drawn as the effects engine draws it (fx/engine.mjs drawLayer): inside a save and a restore of the engine's
 * own, which undo whatever it sets. What it can still leave is an odd save or restore of its own: one restore more
 * than it saves takes the engine's save, and the engine's restore then takes the map's own — the rest of the picture
 * is drawn through a state that is not the map's; one save more leaves a level on the context, frame after frame.
 */
const asEngine = draw => g => { g.save(); try { draw(g); } finally { g.restore(); } };
/**
 * `g` with a path an earlier painter of the canvas left on it, far across the picture and beyond it: a path is no
 * part of what `save` and `restore` keep, so the engine's own save and restore do not take it away.
 */
const leftWith = g => { g.moveTo(-4000, -3000); g.lineTo(5200, 4100); return g; };
/** The calls of the canvas that add to the path being built, and those that paint it (or clip by it). */
const BUILDS = new Set(['moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'quadraticCurveTo', 'bezierCurveTo', 'closePath']);
const PAINTS = new Set(['fill', 'stroke', 'clip']);
/**
 * The path being built, as the calls that build it say: `add(op, a)` takes a call that adds to it; `shape` is whether
 * a shape a paint draws is on it — an arc, an ellipse, a rectangle or a curve, or a line from a point already on the
 * path (on an empty path a line only puts its point there; a point moved to, or a path closed, is no shape) —; and
 * `inside()` whether it holds anything a fill fills: an arc, an ellipse, a rectangle or a curve — of whatever size:
 * one that grows from nothing is drawn so (fx/draw.mjs farPip) —, or a run of lines round some area, or of no size
 * at all (all its points at one: a shape that grows from nothing, as such an arc). A fill closes each run; lines that
 * run along one line hold nothing — a point of the shape was left out, or two set on one.
 */
const trace = () => {
  let point = false, shape = false, inside = false, run = [];
  const area = pts => Math.abs(pts.reduce((s, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return s + x * v - u * y; }, 0)) / 2;
  const close = () => {
    if (run.length < 2) return;
    const [x0, y0] = run[0];
    if (area(run) > 1e-9 || run.every(([x, y]) => Math.abs(x - x0) < 1e-9 && Math.abs(y - y0) < 1e-9)) inside = true;
  };
  return {
    add(op, a) {
      if (op === 'moveTo') { close(); run = [[a[0], a[1]]]; point = true; return; }
      if (op === 'lineTo') { if (point) shape = true; run.push([a[0], a[1]]); point = true; return; }
      if (op === 'closePath') { close(); run = run.slice(0, 1); return; }
      if (op === 'arcTo') { if (point) shape = true; point = true; return; }
      shape = point = inside = true;
      // (the lines after it are a run of their own, for what they hold: what the arc holds is said above)
      run = [];
    },
    get shape() { return shape; },
    inside() { close(); return inside; },
  };
};
/** What `refusing` is asked to say whether the last shape built is still not painted. */
const UNPAINTED = Symbol('the last shape built, not painted');
/**
 * `g` taking what it is handed as a browser takes it, or throwing here where a browser would not: a call made with a
 * number that is not finite, or a width or an alpha set to one; a negative radius or dash (as `drawable` says of a
 * `recorder`). A piece that throws in a browser is not drawn again (fx/engine.mjs drawLayer). It throws, too, where a
 * shape is not on a path of its own or not painted — a browser takes both, and draws what was not meant —: a shape
 * added to a path already painted (no fresh path was begun: the next fill or stroke paints what was painted again,
 * in its own paint), a fresh path begun over a shape built and never painted (its fill or its stroke left out;
 * `strictly` asks the same of the last shape), a fill, a stroke or a clip of a path with no shape on it (a shape's
 * own call left out — its arc, its ellipse, a line of it —: a browser paints nothing there, and a clip by it leaves
 * nothing to draw on), and a fill or a clip of a path with nothing inside it (a point of a shape left out, or two
 * set on one: its lines then run along one line, and a browser fills nothing there). The context the fixtures lend
 * takes any of them.
 */
const refusing = g => {
  // (the path being built — `trace` —, whether anything is on it yet, and whether it was painted since it was begun)
  let built = false, path = trace(), painted = false;
  return new Proxy(g, {
    get(t, k) {
      if (k === UNPAINTED) return built && !painted;
      const v = t[k];
      if (typeof v !== 'function') return v;
      return (...a) => {
        const nums = a.flatMap(x => (Array.isArray(x) ? x : [x])).filter(x => typeof x === 'number');
        if (!nums.every(Number.isFinite)) throw new RangeError(`${String(k)}(${a.join(', ')}): a number that is not finite, which a browser does not draw with`);
        if ((RADII[k] ?? []).some(i => a[i] < 0) || (k === 'setLineDash' && nums.some(x => x < 0))) throw new RangeError(`${String(k)}(${a.join(', ')}): a negative radius or dash, which a browser does not take`);
        if (k === 'beginPath') {
          if (built && !painted) throw new RangeError('beginPath(): the shape built before it was never painted — its fill or its stroke was left out');
          built = painted = false;
          path = trace();
        } else if (BUILDS.has(k)) {
          if (painted) throw new RangeError(`${String(k)}(${a.join(', ')}): added to a shape already painted — no fresh path was begun, and the next fill or stroke paints that shape again`);
          built = true;
          path.add(k, a);
        } else if (PAINTS.has(k)) {
          if (!path.shape) throw new RangeError(`${String(k)}(): a path with no shape on it — a shape's own call (its arc, its ellipse, a line of it) was left out, and a browser paints nothing there`);
          if (k !== 'stroke' && !path.inside()) throw new RangeError(`${String(k)}(): a path with nothing inside it — its lines run along one line, with no arc, ellipse or rectangle of any size on it (a point of a shape left out, or two set on one?), and a browser fills nothing there`);
          painted = true;
        }
        return v.apply(t, a);
      };
    },
    set(t, k, v) {
      if (typeof v === 'number' && !Number.isFinite(v)) throw new RangeError(`${String(k)} = ${v}: a number that is not finite, which a browser does not take`);
      t[k] = v;
      return true;
    },
  });
};
/** What `draw` makes of `g` taken as `refusing` takes it — and the last shape it built painted too. */
const strictly = (g, draw) => {
  const r = refusing(g), out = draw(r);
  if (r[UNPAINTED]) throw new RangeError('the last shape built was never painted — its fill or its stroke was left out');
  return out;
};
/** Whether a browser takes the paints the marks were made in: no colour, and no gradient stop, as `drawable` says. */
const paintsTaken = marks => marks.every(({ style: p }) => (typeof p === 'string' ? !BAD_COLOUR.test(p) : !p || typeof p !== 'object' || (p.stops ?? []).every(([at, c]) => Number.isFinite(at) && at >= 0 && at <= 1 && !BAD_COLOUR.test(String(c)))));

test('each piece of these moments — a training\'s figure, a building\'s glint, a building done —, drawn as the effects engine draws it, gives the context back as it was lent, begins a fresh path for each shape it draws, paints each shape it builds and no path with no shape on it, fills no path with nothing inside it, and draws only with what a browser takes: through its seconds, at each motion level, at three distances the village is drawn at, on the flat map and the tilted one', () => {
  // (2026-12-06: with one `save` or one `restore` taken out at a time in living/moments.mjs — of the glint of light,
  // and of the dust, the light and the shine of a building done — every test still passed. Nor did any see the first
  // fresh path of the glint, of the dust or of the shine taken away: each then inked over again, in its own colours,
  // whatever path an earlier painter had left — now each piece is drawn over such a path too, and must draw there
  // what it draws on a fresh canvas. Nor did any see the return of the dust's own spread taken away: each puff then
  // stood at a point that is not a number, where a browser draws nothing, and the context the fixtures lend took it
  // — now all a piece draws with must be what a browser takes. Nor did any see a later fresh path taken away — of the
  // glint's points, of a puff of dust, of the head or the tail of the light that flies —, or the fill or the stroke
  // of the glint, the dust, the light or the shine: the shape painted before was then painted again in the next
  // one's paint, or the shape built was not painted at all — the dust and the light the order of a building done
  // speaks of. Now a shape added to a path already painted, and a shape built and never painted, throw here too. Nor
  // did any see the points of the glint taken away, or the ellipse of the dust or of its shade, the arc of the head
  // and the tail of the light that flies, or the ellipse of the ring at the building's foot: the path was then empty,
  // and the fill or the stroke after it painted nothing. Now a path with no shape on it, painted, throws here too. Nor
  // did any see the angle of the glint's points reckoned wrong — a `/` made `*` in it, or in the quarter turn of
  // either of its two coordinates —: its points then stood along one line through its middle, which holds nothing,
  // and its fill filled nothing. Now a fill or a clip of a path with nothing inside it throws here too)
  // the map's world space as the tile painter lends it, flat and tilted (map/tilt.mjs); and what the tilt says of a
  // figure that stands there: nothing, or the slant it stands with
  const LENT = [[1.15, 0, 0, 1.15, 120, 60], [1.15, 0, 0.33, 0.8, 100, 40]], TILTS = [() => null, () => ({ sh: 0.25, vs: 0.7 })];
  const drew = new Set();
  for (const standAt of TILTS) {
    const e = engineOf();
    playTraining(e, { tile: HOME, unit: 2, faction: 1, standAt, seed: 3 });
    // (each store's maker a building the village's picture has: each number glints)
    playLedger(e, LINES, { u: HOME, turn: 44, spotOf: store => makerSpot(HOME, store, [1, 1, 1, 1, 1, 1, 1], standAt), standAt, seed: 5 });
    playRaised(e, { plot: { x: 470, y: 380, s: 26 }, spot: makerSpot(HOME, 0, [1], standAt), standAt, seed: 4 });
    const pieces = e.added.filter(a => typeof a.draw === 'function');
    assert.deepEqual([...new Set(pieces.map(a => a.name))].sort(), ['living:glint', 'living:raised', 'living:train']);
    for (const piece of pieces) for (const mode of ['full', 'reduced']) for (const zoom of [0.5, OPENS, 2.3]) for (const m of LENT) {
      for (const t of [0, ...Array.from({ length: 24 }, (_, i) => (piece.dur * (i + 0.5)) / 24)]) {
        const s = { t, k: piece.dur > 0 ? t / piece.dur : 1, dur: piece.dur, px: 1 / zoom, zoom, mode };
        const say = `${piece.name}, motion ${mode}, at zoom ${zoom} @${t.toFixed(3)}, ${m[2] ? 'tilted' : 'flat'}${standAt(0, 0) ? ', standing on the tilt' : ''}`;
        const marks = strictly(lent(m), g => given(g, asEngine(h => piece.draw(h, s)), say));
        if (marks.length) drew.add(`${piece.name} ${mode}`);
        assert.ok(paintsTaken(marks), `${say}: in paints a browser takes`);
        const over = given(leftWith(lent(m)), asEngine(g => piece.draw(g, s)), `${say}, over a path an earlier painter left`);
        assert.deepEqual(over.map(markKey), marks.map(markKey), `${say}: drawn over a path an earlier painter left, as on a fresh canvas`);
      }
    }
  }
  // (and each piece that paints had something to paint through the context it was lent: with motion full the glint
  // and a building done — with motion reduced neither paints —; a training's figure is not among them: Node has no
  // images, and a figure whose sheet is not at hand is not drawn)
  assert.deepEqual([...drew].sort(), ['living:glint full', 'living:raised full']);
});
