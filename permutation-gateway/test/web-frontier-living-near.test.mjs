// The near painters of the living map beside a village (permutation-server/web/frontier/living/paint.mjs): the worker at
// a scaffold, the reserve before the gate, a caravan and its driver on its road, a threat at the gates — whether each is
// shown, whose it is and where it stands —, what lies on the ground under them, how they move, and the lines said of
// them. What web-frontier-living-opening.test.mjs holds
// of the same painters is not held again here: every figure's box, the seals' lines and boxes, the line under the
// viewer's own host that waits, and the order of the lines of those kinds. The rules held here:
//   - another nation's building going up is shown — its worker, his box and its line — only where the viewer sees
//     that village, asked as the map's own idle life asks it (fx/idle.mjs: the survey's level 3 and no cloud, no
//     "unopened", no "distant"; a tile that says nothing of the fog is seen); the viewer's own whatever the fog;
//   - whose a figure is: the worker and the reserve are of the nation the viewer's own record names, else of the
//     village's owner — another nation's worker is of the village's owner whatever its record says —; the driver of
//     a caravan is of the caravan's nation; a figure of no nation is not painted (a cart of none is, without him);
//     each is painted from its own nation's sheet and as what it is — the worker and the driver as the Settler, each
//     of the reserve as its unit —, turned as it stands (the worker to his scaffold, the driver the way his cart
//     goes); a cart is the map's own picture of one, for its caravan: its nation's pennon — a cart of none flies the
//     pennon of none, no nation's —, the viewer's gold ring at the foot of the viewer's own, what it carries, turned
//     the way it goes; a threat's toothed ring under each of its hosts is in that host's nation's colour, and a
//     caravan's road ahead — dashed — and its end are in its owner's colour, the viewer's gold for the viewer's own;
//   - where they stand: the worker beside his scaffold, on its outer side, nearer it than any other scaffold of the
//     village, turned to it and a little in front of it — the yard the building goes up in (where its completion is
//     played) is that scaffold's foot, as large as the map draws the scaffold, smaller for an item that waits its
//     turn —; the reserve in a level row in front of the gate beside the gate road, the largest kind nearest the
//     road (of equals, the first unit), a step nearer the viewer only for a host of the village's own that stands at
//     the row's head: to the left of the road where the land there takes every figure of the row, else to its right
//     — the row mirrored and turned to the road —, else on the side where more of its figures may stand, counted from
//     the road (the left of two as many), those only, else its largest kind alone in the gateway; never on land the
//     map's own rule keeps a player's character off — water, a wood, a mountain, a village's or a camp's tile, land
//     under cloud or not yet surveyed, the middle tile of a province of the first ring (a Seat's camp) —, nor where a
//     player's character stands over it, one the map draws at that zoom or one a battle scene has taken for its while
//     — one the map does not draw at that zoom moves nothing, nor does a hex the board does not have (938, unit 5) —,
//     asked of the figure as large as it is drawn from the opening view out at every zoom: closer in it is drawn
//     larger, and that moves no row — where the map stands a character further out from close, the row stands as it
//     may by it —; the row on the left stands where it stood before unit 5, to the last bit; a
//     caravan's road begins and ends before the gate of a village at either end, and runs through the middle of every
//     other tile; the driver walks a step behind his cart, on the side it comes from; each figure is as large as the
//     map's crowds are at that zoom;
//   - on the ground: under the reserve, its yard; under each host of a threat, its toothed ring; round the token of a
//     host that is forming, its ring — the whole turn a faint dashed track, the part of it gone a solid arc from the
//     ring's top, as far round as its share of the turn —; a caravan's road — the way it has come in ink, from the
//     road's start to the cart; the way ahead from the cart along the road to its end, in ink and over that dashed; its
//     end a point; a bar across the road where the cart stands as each turn begins, across the step it is on, whole,
//     each a line of its own —, only the way ahead dashed whatever dash an earlier painter left set. Each mark begins
//     its own path, whatever path an earlier painter left. A caravan of two tiles has its road, its cart and driver,
//     its line and its box, as one of more has; one of a single tile none;
//   - the lines: a building's name and the turn it is done in, over the ring over its scaffold (in that turn itself,
//     and where the turn now is not known, the time left); the item next in the queue under its staked plot, from close
//     only — the one after it never, one with no name never —; the reserve's whole count under the middle of its row,
//     from close each kind that stands there and the rest as one number — where none stands, for a player's
//     character over the gateway, the whole count alone at the gateway, from close too, and from as far out as the
//     figures are drawn —; a threat's 来襲の恐れ, who —
//     a nation of the six, none else named — and how many, beside
//     the largest host that threatens and beyond its warning sign (else on that host's other side, else under the
//     gate; with no host on the board, under the gate); a caravan's load — what it carries most of, the first of
//     equals —, where it goes — a village by that village's own name — and when, over the cart — the word for what
//     it is from close only —; who marches, over the viewer's own column (the point of its road the map's own marker
//     of it stands on) and at the end of its ribbon once it has arrived — the unit's name alone where no count is
//     said —, never another nation's. None is said of a village the board does not have. A threat's line stands
//     first; the building's, and the reserve's from close, are never left out; the rest yield. None of them is said
//     from farther out than a hex radius of 34 screen px, but the reserve's line alone at the gateway, which is said
//     from as far out as the figures are drawn (22 px) — the forge's and an arrived march's are asked too (unit 5's
//     third review);
//   - a figure is asked of the tilt where it stands, once (map.standAt, before it is painted): nothing is painted from
//     farther out than a hex radius of 22 screen px, nor out of the picture — a figure whose foot is in it is, to the
//     picture's very edge —; what is painted is recorded as drawn, and what moves is counted (the page asks for frames
//     for it: the worker, a cart, the warning sign beside each host of a threat; the reserve stands), and a figure
//     whose sheet is not at hand yet is neither; on the ground, the yard under the reserve is painted and not counted,
//     a threat is counted once whether or not a host of it is in the picture, a forming host's ring where it is drawn
//     (none where its token is not in the picture), a caravan's road with its steps and its turns;
//   - with motion reduced, or off, nothing of them moves: two moments paint the same. In full motion what is counted
//     moves — the worker and the driver walk (the two steps of their sheet's walk), the cart rocks on its road, the
//     warning sign bobs, a threat's ring beats —, and the reserve stands.
// (Node has no images: no sheet of the miniatures is at hand here but in the one test that stands an image in for
// Node — `withSheets`, which loads each sheet of the art pack's folder at once and is taken off after —, and a figure
// asked of the tilt is one the painter set out to draw. The file reads living/paint.mjs, whose imports reach modules
// that name key APIs — the page's wallet and signing modules through hud/hud.mjs, map/tilt.mjs, fx/rand.mjs, and the
// vendored curves the page's seal.mjs loads on demand —. The key-free CI job, scripts/ci/node-keyfree.sh, runs it
// with its guard where scripts/ci/node-key-reviewed.txt has a row for it, and leaves it out where
// scripts/ci/node-key-tests.txt lists it instead; alone, run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-near.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { FLATTEN, RADIUS, project } from '../../permutation-server/web/map.mjs';
import { FACTION_COLORS } from '../../permutation-server/web/frontier/fi18n.mjs';
import { UNIT_ORDER } from '../../permutation-server/web/frontier/fland.mjs';
import { forceArtPack } from '../../permutation-server/web/frontier/art/pack.mjs';
import { YOURS } from '../../permutation-server/web/frontier/map/chart.mjs';
import { paintSealedMarch } from '../../permutation-server/web/frontier/map/hostmarks.mjs';
import { HERO as HERO_ART, scaffoldAt, villageName, villagePlace } from '../../permutation-server/web/frontier/map/plates.mjs';
import { paintCartArt } from '../../permutation-server/web/frontier/map/structures.mjs';
import { FOG_OF_LEVEL, L2, L3 } from '../../permutation-server/web/frontier/map/survey.mjs';
import { fieldSpots } from '../../permutation-server/web/frontier/map/villagework.mjs';
import { PEOPLE_FULL_R, PEOPLE_MIN_R, zoomBoost } from '../../permutation-server/web/frontier/people/crowds.mjs';
import { MINI_KINDS, preloadMinis } from '../../permutation-server/web/frontier/people/minis.mjs';
import { characterBody, characterShare, characterSpot, characterSpots, hexAt, setCharacterShare, villageShare } from '../../permutation-server/web/frontier/people/onboard.mjs';
import { FIGURE, FIGURE_PLACES, figurePlaces } from '../../permutation-server/web/frontier/living/detail/figure.mjs';
import { pointOn } from '../../permutation-server/web/frontier/living/carts.mjs';
import { TRAIN_ENTRY, gateOf } from '../../permutation-server/web/frontier/living/moments.mjs';
import * as PAINT from '../../permutation-server/web/frontier/living/paint.mjs';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
/** Two zooms: the view the page opens at (a hex radius of 48.4 screen px) and one from close (96.8 px). */
const OPEN = 1.1, CLOSE = 2.2;

/** Two villages as the map's art model has them (map/sprites.mjs: each tile where `project` puts it): the viewer's own (nation 0) and one of nation 2. */
const MINE = Object.freeze({ p: 0, pq: 0, idx: 0, site: 0, state: 1, tier: 1, owner: 0, q: 0, r: 0, ...project(0, 0) });
const THEIRS = Object.freeze({ p: 0, pq: 0, idx: 5, site: 1, state: 1, tier: 1, owner: 2, q: 4, r: 0, ...project(4, 0) });
/** The viewer's own village drawn as its larger picture, where every item of the queue has its scaffold (map/villagework.mjs SCAFFOLD_SLOTS). */
const HERO = Object.freeze({ ...MINE, hero: true });
const at = u => ({ p: u.p, q: u.pq, site: u.site, tile: u.idx });
/** A farm going up in the viewer's own village, done in turn 44; the next two items of the queue; the same farm going up in the village of nation 2 (its record naming nation 4). */
const BUILD = Object.freeze({ id: 'build:0,0,0:0', kind: 'build', own: true, faction: 0, place: at(MINE), slot: 0, item: 0, queued: false, share: 0.5, stage: 2, worker: true, doneAt: 9e9, doneBell: 44, left: 600 });
const NEXT = Object.freeze({ ...BUILD, id: 'build:0,0,0:1', slot: 1, item: 1, queued: true, worker: false, order: 1 });
const AFTER = Object.freeze({ ...BUILD, id: 'build:0,0,0:2', slot: 2, item: 2, queued: true, worker: false, order: 2 });
const THEIR_BUILD = Object.freeze({ ...BUILD, id: 'build:0,0,1:0', own: false, faction: 4, place: at(THEIRS) });
/** The viewer's own reserve: four kinds of troops, 505 in all. */
const YARD = Object.freeze({ id: 'reserve:0,0,0', kind: 'reserve', own: true, faction: 0, place: at(MINE), units: [{ unit: 0, n: 300 }, { unit: 2, n: 120 }, { unit: 1, n: 80 }, { unit: 3, n: 5 }], total: 505 });
/** The viewer's own caravan, from its village to the storehouse, half way along its first step; its cargo the feed's eight amounts (herald.mjs parseCaravans: until 2026-12-06 four stood here, which the map's cart reads as nothing said of its load). */
const CART = Object.freeze({ id: 'cart:9:1', kind: 'cart', own: true, faction: 0, cargo: [0, 0, 200, 0, 0, 0, 0, 0], hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }], k: 0, f: 0.5, marks: [], arriveBell: 47, to: { kind: 'vault' } });
/** Two hosts of nations at war by the viewer's own village, the larger listed second. */
const THREAT = Object.freeze({ id: 'threat:0,0,0', kind: 'threat', own: true, faction: 0, place: at(MINE), factions: [2, 3], troops: 1000, at: [{ x: -70, y: 80, faction: 3, troops: 100 }, { x: 60, y: 30, faction: 2, troops: 900 }] });
/** The viewer's own march on the road, and one that has arrived and is still sealed. */
const MARCH = Object.freeze({ id: 'march:77', kind: 'march', own: true, faction: 0, unit: 0, troops: 300, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], share: 0.5, departBell: 45, arriveBell: 47 });
const AWAITS = Object.freeze({ id: 'await:78', kind: 'await', own: true, faction: 0, unit: 2, troops: 120, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], place: at(MINE), arriveBell: 46 });
/** The viewer's own host forming by the village, 0.6 of its turn gone, and the map's token of it (map.art.tokens: the hosts it stands for, where, how large). */
const FORMING = Object.freeze({ id: 'forming:79', kind: 'forming', own: true, faction: 0, place: at(MINE), unit: 0, troops: 300, fromBell: 47, turnsLeft: 1, share: 0.6 });
const TOKEN = Object.freeze({ hosts: ['79'], x: 30, y: 40, size: 29 });

/** A canvas that takes every call. */
function recorder() {
  const calls = [];
  return new Proxy({ calls, globalAlpha: 1 }, {
    get(t, k) { if (k in t) return t[k]; return typeof k === 'string' ? (...a) => { calls.push([k, ...a]); } : undefined; },
    set(t, k, v) { t[k] = v; return true; },
  });
}
/** The effects engine's painter state over the two villages (`view`: the picture's middle, world px). */
const stOf = (tiles, { zoom = OPEN, view = { x: 150, y: 0 }, mode = 'full' } = {}) => ({ t: 0.4, zoom, tiles, mode, view, size: { width: 1440, height: 900 }, px: 1 / zoom });
/** The figures (paintStanding): where each was asked of the tilt, what was recorded as drawn, and the count. */
function figures(cast, tiles, look = {}) {
  const asked = [], drawn = [];
  const n = PAINT.paintStanding(recorder(), stOf(tiles, look), cast, { standAt: (x, y) => { asked.push({ x, y }); return null; }, drawn });
  return { n, asked, drawn };
}
const lines = (cast, zoom, more = {}) => PAINT.tagsOf(cast, { tiles: [MINE], zoom, bell: 43, ...more });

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
const sheetFigures = calls => calls.filter(c => c[0] === 'drawImage' && typeof c[1]?.src === 'string').map(([, img, sx, sy]) => ({ nation: Number(img.src.match(/units_(\d+)\.webp$/)?.[1]), kind: MINI_KINDS[sy / (img.width / 6)], col: sx / (img.width / 6) }));
/** The figures painted with their sheets at hand and motion reduced (each in its first frame): what was drawn of the sheets, what was recorded as drawn, and the count. */
const sheeted = (cast, tiles) => withSheets(() => { const g = recorder(), drawn = []; const n = PAINT.paintStanding(g, stOf(tiles, { mode: 'reduced' }), cast, { drawn }); return { n, drawn, figures: sheetFigures(g.calls) }; });

/**
 * A canvas that keeps each fill and stroke with the colour it is made in (a gradient as such), the pieces of its path
 * and, for a stroke, whether it is dashed; and each scale it is drawn under (a picture turned the other way). It gives
 * gradients, so the map's pictures in the villages' hand paint on it (map/structures.mjs paints on no canvas without).
 */
function inks() {
  const marks = [], s = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1 };
  const PATH = new Set(['moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'bezierCurveTo', 'quadraticCurveTo']);
  const colour = c => (typeof c === 'string' ? c : 'a gradient');
  let parts = 0, dashed = false;
  return new Proxy(s, {
    get(t, k) {
      if (k === 'marks') return marks;
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k === 'beginPath') return () => { parts = 0; };
      if (PATH.has(k)) return () => { parts++; };
      if (k === 'setLineDash') return d => { dashed = d.length > 0; };
      if (k === 'fill') return () => { marks.push({ op: 'fill', colour: colour(t.fillStyle), parts }); };
      if (k === 'stroke') return () => { marks.push({ op: 'stroke', colour: colour(t.strokeStyle), parts, dashed }); };
      if (k === 'scale') return (x, y) => { marks.push({ op: 'scale', x, y }); };
      return typeof k === 'string' ? () => {} : undefined;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
/**
 * A canvas that keeps each fill and stroke with its colour, its alpha, whether it is dashed, and its path as it was
 * asked — each point moved and drawn to (`['moveTo'|'lineTo', x, y]`), each arc and ellipse with what it was given
 * (`['arc', x, y, r, from, to]`, `['ellipse', x, y, rx, ry, turn, from, to]`) —, its state kept and given back by
 * `save` and `restore` as a canvas keeps it: what the marks on the ground are made of — where a road runs, how far
 * round a ring goes. A gradient is one stand-in, whatever it is asked for, so that what two moments paint compares.
 * `left`: a path an earlier painter of the canvas left (a path is no part of what `save` and `restore` keep).
 */
const GRADIENT = Object.freeze({ addColorStop() {} });
function pen(left = []) {
  const marks = [], kept = [], s = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1 };
  let path = [...left], dash = [];
  return new Proxy(s, {
    get(t, k) {
      if (k === 'marks') return marks;
      if (k in t) return t[k];
      if (k === 'save') return () => { kept.push({ state: { ...t }, dash }); };
      if (k === 'restore') return () => { const was = kept.pop(); if (was) { Object.assign(t, was.state); dash = was.dash; } };
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => GRADIENT;
      if (k === 'beginPath') return () => { path = []; };
      if (k === 'moveTo' || k === 'lineTo') return (x, y) => { path.push([k, x, y]); };
      if (k === 'arc' || k === 'ellipse') return (...a) => { path.push([k, ...a]); };
      if (k === 'setLineDash') return d => { dash = [...d]; };
      if (k === 'fill' || k === 'stroke') return () => { marks.push({ op: k, colour: k === 'fill' ? t.fillStyle : t.strokeStyle, alpha: t.globalAlpha, dashed: k === 'stroke' && dash.length > 0, path: [...path] }); };
      return typeof k === 'string' ? () => {} : undefined;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

test('another nation\'s building going up — its worker, his box and its line — is shown only where the viewer sees that village, asked as the map\'s own idle life asks it; the viewer\'s own whatever the fog', () => {
  const SEEN = [
    ['a tile that says nothing of the fog', {}],
    ['the survey\'s level 3: in sight', { fog: FOG_OF_LEVEL[L3], lv: L3 }],
    // (a page with no survey — map/sprites.mjs: every tile at level 3, its fog its province's, map/layers.mjs fogLevel)
    ['no survey: a province in sight', { fog: 'sight', lv: L3 }],
    ['no survey: a province surveyed before', { fog: 'known', lv: L3 }],
    ['a page that shows the whole world', { fog: 'clear', lv: L3 }],
  ];
  const UNSEEN = [
    ['under the cloud', { cloud: true, fog: 'unopened', lv: 0 }],
    ...[0, 1, 2].map(lv => [`the survey's level ${lv} (${FOG_OF_LEVEL[lv]})`, { fog: FOG_OF_LEVEL[lv], lv }]),
    ['no survey: a province on the chart only', { fog: 'distant', lv: L3 }],
    ['a level under 3, with no word of the fog', { lv: 2 }],
    // (2026-12-06: "unopened" on its own, with no cloud and at level 3. The map makes no such tile — one it says is
    // unopened is under the cloud at level 0 —, but the rule is the idle life's, and until then "unopened" stood here
    // only beside the cloud and level 0: the rewriting tool made the painters blind to the word, with no check here
    // seeing it)
    ['unopened, with nothing else said of it', { fog: 'unopened', lv: L3 }],
  ];
  const shown = (tile, a = THEIR_BUILD, others = [MINE]) => {
    const tiles = [...others, tile];
    return { spot: PAINT.workerSpot(tiles, a, OPEN) !== null, boxes: PAINT.figureBoxes([a], { tiles, zoom: OPEN }).length, lines: PAINT.tagsOf([a], { tiles, zoom: OPEN, bell: 43 }).map(t => t.text), figures: figures([a], tiles).asked.length };
  };
  const SHOWN = { spot: true, boxes: 1, lines: ['農場 · ターン 44 に完成'], figures: 1 }, NONE = { spot: false, boxes: 0, lines: [], figures: 0 };
  for (const [say, fog] of SEEN) assert.deepEqual(shown({ ...THEIRS, ...fog }), SHOWN, say);
  for (const [say, fog] of UNSEEN) assert.deepEqual(shown({ ...THEIRS, ...fog }), NONE, say);
  // the viewer's own, whatever the fog says of its village's tile
  for (const [say, fog] of [...SEEN, ...UNSEEN]) assert.deepEqual(shown({ ...MINE, ...fog }, BUILD, []), SHOWN, `the viewer's own: ${say}`);
  // and nothing of a village the board does not have: no tile for its place, a site there that is no village (a camp)
  for (const tiles of [[MINE], [MINE, { ...THEIRS, state: 5 }]]) {
    assert.equal(PAINT.workerSpot(tiles, THEIR_BUILD, OPEN), null);
    assert.deepEqual([PAINT.figureBoxes([THEIR_BUILD], { tiles, zoom: OPEN }), PAINT.tagsOf([THEIR_BUILD], { tiles, zoom: OPEN, bell: 43 }), figures([THEIR_BUILD], tiles).asked], [[], [], []]);
  }
  assert.equal(PAINT.workerSpot([], BUILD, OPEN), null, 'the viewer\'s own too');
});

test('whose a figure is: the worker and the reserve are of the nation the viewer\'s own record names, else of the village\'s owner — another nation\'s worker always of the village\'s owner —; the driver is of the caravan\'s nation; a figure of no nation is not painted, and a cart of none is, without its driver', () => {
  const worker = (tiles, a) => PAINT.workerSpot(tiles, a, OPEN).faction;
  assert.deepEqual([
    worker([MINE], { ...BUILD, faction: 3 }), worker([MINE], { ...BUILD, faction: null }), worker([MINE], { ...BUILD, faction: undefined }),
    worker([MINE, THEIRS], THEIR_BUILD), worker([MINE, THEIRS], { ...THEIR_BUILD, faction: null }), worker([MINE, { ...THEIRS, owner: 5 }], THEIR_BUILD),
  ], [3, 0, 0, 2, 2, 5]);
  const reserve = (tiles, a) => [...new Set(PAINT.reserveSpots(tiles, a, OPEN).map(s => s.faction))];
  assert.deepEqual([reserve([MINE], { ...YARD, faction: 5 }), reserve([MINE], { ...YARD, faction: null }), reserve([MINE], { ...YARD, faction: undefined })], [[5], [0], [0]]);
  // what is painted: one figure a worker, one a kind of the reserve (three at most), the cart and its driver
  const CASES = [
    ['the viewer\'s own worker, its record naming no nation: of the village\'s owner', [{ ...BUILD, faction: null }], [MINE], 1],
    ['… its record naming what is no nation', [{ ...BUILD, faction: 1.5 }], [MINE], 0],
    ['… naming none, in a village of no owner', [{ ...BUILD, faction: null }], [{ ...MINE, owner: null }], 0],
    ['another nation\'s worker, in a village of no owner', [THEIR_BUILD], [MINE, { ...THEIRS, owner: null }], 0],
    ['… in a village of nation 6, which is none', [THEIR_BUILD], [MINE, { ...THEIRS, owner: 6 }], 0],
    ['an item that waits: nobody at its plot', [NEXT], [HERO], 0],
    ['the reserve of nation 0', [YARD], [MINE], 3],
    ['… naming none, in a village of no owner', [{ ...YARD, faction: null }], [{ ...MINE, owner: null }], 0],
    ['… of nation 6', [{ ...YARD, faction: 6 }], [MINE], 0],
    ['… of nation -1', [{ ...YARD, faction: -1 }], [MINE], 0],
    ['a reserve of no troops', [{ ...YARD, units: [], total: 0 }], [MINE], 0],
    ['a caravan of nation 0: the cart and its driver', [CART], [MINE], 2],
    ['a caravan of no nation: the cart alone', [{ ...CART, faction: null }], [MINE], 1],
    ['… of nation 6', [{ ...CART, faction: 6 }], [MINE], 1],
    ['a caravan without a road: nothing', [{ ...CART, hexes: [{ q: 0, r: 0 }] }], [MINE], 0],
  ];
  for (const [say, cast, tiles, n] of CASES) assert.equal(figures(cast, tiles).asked.length, n, say);
  // the cart itself is the same, and recorded as drawn, with its driver or without him
  const both = figures([CART], [MINE]), alone = figures([{ ...CART, faction: null }], [MINE]);
  assert.deepEqual(alone.asked[0], both.asked[0]);
  assert.deepEqual([both.drawn, alone.drawn, both.n, alone.n], [[{ id: CART.id, part: 'cart', x: both.asked[0].x, y: both.asked[0].y, k: 0, f: 0.5 }], [{ id: CART.id, part: 'cart', x: both.asked[0].x, y: both.asked[0].y, k: 0, f: 0.5 }], 1, 1]);
});

// (2026-12-06: until then no test had a sheet at hand, and which nation's sheet a figure was painted from, as what, was
// asked of no test — a figure painted from nation 0's sheet whatever its nation, or the worker as a spearman, passed)
test('with the figures\' sheets at hand, as in a browser once they have loaded: each figure is painted from its own nation\'s sheet and as what it is — the worker and the driver as the Settler, each of the reserve as its unit —, turned as it stands; what is painted is recorded as drawn and what moves is counted, and a figure whose sheet is not at hand yet is neither', () => {
  // the worker: of the nation the viewer's own record names; another nation's, of the village's owner (nation 2; its
  // record names nation 4); turned to his scaffold (the first column: facing right, standing)
  const mine = { ...BUILD, faction: 3 }, w = PAINT.workerSpot([MINE], mine, OPEN);
  assert.deepEqual(sheeted([mine], [MINE]), { n: 1, drawn: [{ id: mine.id, part: 'worker', x: w.x, y: w.y }], figures: [{ nation: 3, kind: 'settler', col: 0 }] });
  assert.deepEqual(sheeted([THEIR_BUILD], [MINE, THEIRS]).figures, [{ nation: 2, kind: 'settler', col: 0 }]);
  // the reserve: of its nation, one figure a kind — the three largest: 槍兵 300, 騎兵 120, 弓兵 80 —, each as its unit
  // (fland.mjs UNIT_ORDER, the rules' order of the units), facing right; each recorded as drawn, none counted (they stand)
  const yard = { ...YARD, faction: 5 }, row = PAINT.reserveSpots([MINE], yard, OPEN);
  assert.deepEqual(row.map(s => UNIT_ORDER[s.unit]), ['Spearman', 'Horseman', 'Archer']);
  assert.deepEqual(sheeted([yard], [MINE]), { n: 0, drawn: row.map(s => ({ id: yard.id, part: 'reserve', unit: s.unit, n: s.n, x: s.x, y: s.y, yard: -1 })), figures: row.map(s => ({ nation: 5, kind: UNIT_ORDER[s.unit].toLowerCase(), col: 0 })) });
  // (to the right of the gate road — the land on its left water: 938 —, each turned to the road: the column of the
  // other facing)
  const lake = [MINE, { q: -1, r: 1, ...project(-1, 1), name: 'water', lv: L3 }], right = PAINT.reserveSpots(lake, yard, OPEN);
  assert.deepEqual(sheeted([yard], lake), { n: 0, drawn: right.map(s => ({ id: yard.id, part: 'reserve', unit: s.unit, n: s.n, x: s.x, y: s.y, yard: 1 })), figures: right.map(s => ({ nation: 5, kind: UNIT_ORDER[s.unit].toLowerCase(), col: 3 })) });
  // the driver: of the caravan's nation, turned the way his cart goes (going west, the column of the other facing)
  for (const [say, cart, col] of [['going east', { ...CART, own: false, faction: 4 }, 0], ['going west', { ...CART, own: false, faction: 4, hexes: [...CART.hexes].reverse() }, 3]]) {
    const c = pointOn(PAINT.cartRoute(cart, [MINE]), cart);
    assert.deepEqual(sheeted([cart], [MINE]), { n: 1, drawn: [{ id: cart.id, part: 'cart', x: c.x, y: c.y, k: 0, f: 0.5 }], figures: [{ nation: 4, kind: 'settler', col }] }, say);
  }
  // counted with no sheet at all: the warning sign beside each of a threat's two hosts (it beats)
  assert.equal(figures([THREAT], [MINE]).n, 2);
  // a figure whose sheet is not at hand yet (on its way: the map draws again when it is here) is neither recorded as
  // drawn nor counted
  for (const a of [mine, yard]) assert.deepEqual((({ n, drawn }) => ({ n, drawn }))(figures([a], [MINE])), { n: 0, drawn: [] }, a.kind);
});

// (2026-12-06: until then no test asked whether what is counted moves, or whether anything moves with motion reduced —
// a worker who stood still in full motion, or walked with motion reduced, passed; so did a threat's ring that beat
// with motion reduced)
test('in full motion what is counted moves — the worker and the driver walk, the cart rocks on its road, the warning sign bobs, a threat\'s ring beats —, and the reserve stands; with motion reduced, or off, two moments paint the same', () => {
  // (eleven moments a tenth of a second apart, each figure painted with its sheet at hand, as in a browser)
  const T = Array.from({ length: 11 }, (_, i) => i / 10);
  const calls = (a, mode, t) => withSheets(() => { const g = recorder(); PAINT.paintStanding(g, { ...stOf([MINE], { mode }), t }, [a]); return g.calls; });
  const ring = (mode, t) => { const g = pen(); PAINT.paintGroundMarks(g, { ...stOf([MINE], { mode }), t }, [THREAT]); return g.marks; };
  const stands = (paint, mode) => T.every(t => isDeepStrictEqual(paint(mode, t), paint(mode, T[0])));
  for (const a of [BUILD, YARD, CART, THREAT]) {
    const paint = (mode, t) => calls(a, mode, t);
    for (const mode of ['reduced', 'off']) assert.ok(stands(paint, mode), `${a.kind}, motion ${mode}: it stands`);
    assert.equal(stands(paint, 'full'), a === YARD, `${a.kind}, full motion: ${a === YARD ? 'it stands' : 'it moves'}`);
  }
  for (const mode of ['reduced', 'off']) assert.ok(stands(ring, mode), `a threat's ring, motion ${mode}: it stands`);
  assert.equal(stands(ring, 'full'), false, 'a threat\'s ring, full motion: it beats');
  // the cart itself rocks: its picture is drawn where a context can paint it (`pen`; its driver's sheet is not at hand
  // there, so what moves is the cart alone). (2026-12-06: until then the driver's walk was all that moved the caravan
  // here — a cart that rocked with motion reduced and stood still in full motion passed)
  const cart = (mode, t) => { const g = pen(); PAINT.paintStanding(g, { ...stOf([MINE], { mode }), t }, [CART]); return g.marks; };
  assert.ok(cart('full', 0).length > 0, 'the cart is drawn');
  for (const mode of ['reduced', 'off']) assert.ok(stands(cart, mode), `the cart, motion ${mode}: it stands`);
  assert.equal(stands(cart, 'full'), false, 'the cart, full motion: it rocks');
  // the worker and the driver walk: over a second, the two steps of their sheet's walk, facing as they face (the
  // sheet's columns 1 and 2); with motion reduced, the frame they stand in (its column 0)
  const steps = (a, mode) => [...new Set(T.flatMap(t => sheetFigures(calls(a, mode, t)).filter(f => f.kind === 'settler').map(f => f.col)))].sort();
  assert.deepEqual([steps(BUILD, 'full'), steps(BUILD, 'reduced'), steps(CART, 'full'), steps(CART, 'reduced')], [[1, 2], [0], [1, 2], [0]]);
});

test('where they stand: the worker by his scaffold on its outer side, turned to it; the reserve in a row left of the gate road, in front of the gate; a caravan\'s road from and to the ground before a village\'s gate; the driver a step behind his cart — each asked of the tilt where it stands, once, and as large as the map\'s crowds', () => {
  // ---- the worker: at the one scaffold of the smaller picture, and at each of the four of the larger one
  const scaffolds = [0, 1, 2, 3].map(slot => scaffoldAt(HERO, { slot }));
  for (const [u, a] of [[MINE, BUILD], ...[0, 1, 2, 3].map(slot => [HERO, { ...BUILD, slot }])]) {
    const w = PAINT.workerSpot([u], a, OPEN), sc = scaffoldAt(u, { slot: a.slot, queued: a.queued }), say = `${u.hero ? 'larger' : 'smaller'} picture, slot ${a.slot}`;
    assert.deepEqual(w.scaffold, sc, say);
    assert.ok(sc.x < u.x, `${say}: the scaffold stands left of the village's middle`);
    assert.ok(w.x < sc.x && w.face === 1, `${say}: the worker on its outer side, away from the houses, turned to it`);
    assert.ok(w.y > sc.y, `${say}: a little in front of it`);
    // (nearer his own scaffold than any other of the village: at 0.6 of the scaffold's size from it he stood where the
    // next plot of the queue is staked — the third critique round)
    if (u.hero) {
      const far = s => Math.hypot(w.x - s.x, w.y - s.y), own = far(sc);
      assert.ok(scaffolds.every((s, i) => i === a.slot || far(s) > own), `${say}: by his own scaffold`);
    }
    assert.deepEqual(figures([a], [u]).asked, [{ x: w.x, y: w.y }], `${say}: painted there`);
  }
  // (2026-12-06: until then the yard was asked of no test) the yard the building goes up in — where its completion is
  // played (living/moments.mjs playRaised) —: its scaffold's foot, as large as the map draws that scaffold
  // (people/crowds.mjs paintPeople: a figure a hex radius × 0.66, grown as the crowds are, the scaffold 0.9 of that —
  // numbers held here —, and smaller for an item that waits its turn: map/plates.mjs scaffoldAt `scale`); none where
  // the worker is not
  assert.ok(scaffoldAt(HERO, { slot: 3, queued: true }).scale < 1, 'the scaffold of an item that waits is drawn smaller');
  for (const zoom of [OPEN, CLOSE]) for (const [u, a] of [[MINE, BUILD], [HERO, { ...BUILD, slot: 2 }], [HERO, { ...BUILD, slot: 3, queued: true }]]) {
    const sc = scaffoldAt(u, { slot: a.slot, queued: a.queued }), plot = PAINT.plotOf([u], a, zoom), say = `zoom ${zoom}, ${u.hero ? 'larger' : 'smaller'} picture, slot ${a.slot}${a.queued ? ', waiting its turn' : ''}`;
    assert.deepEqual({ ...plot, s: 0 }, { x: sc.x, y: sc.y, s: 0, tile: u }, say);
    assert.ok(near(plot.s, RADIUS * 0.66 * zoomBoost(RADIUS * zoom) * 0.9 * sc.scale), `${say}: as large as the scaffold`);
  }
  assert.deepEqual([PAINT.plotOf([MINE], THEIR_BUILD, OPEN), PAINT.plotOf([MINE, { ...THEIRS, lv: 2 }], THEIR_BUILD, OPEN), PAINT.plotOf([], BUILD, OPEN)], [null, null, null]);
  // as large as the map's crowds at that zoom (people/crowds.mjs zoomBoost), whatever the motion level
  const grow = zoomBoost(RADIUS * CLOSE) / zoomBoost(RADIUS * OPEN);
  assert.ok(grow > 1.2);
  assert.ok(near(PAINT.workerSpot([MINE], BUILD, CLOSE).h / PAINT.workerSpot([MINE], BUILD, OPEN).h, grow));
  assert.ok(near(PAINT.reserveSpots([MINE], YARD, CLOSE)[0].h / PAINT.reserveSpots([MINE], YARD, OPEN)[0].h, grow));
  assert.deepEqual(figures([BUILD, YARD, CART], [MINE], { mode: 'reduced' }).asked, figures([BUILD, YARD, CART], [MINE]).asked);
  // ---- the reserve: a level row left of the gate road and in front of the gate, the largest kind nearest the road
  const gate = gateOf(MINE), row = PAINT.reserveSpots([MINE], YARD, OPEN);
  assert.ok(row.every(s => s.x < gate.x && s.y > gate.y && s.y === row[0].y), 'left of the gate road, in front of the gate, level');
  assert.ok(row.every((s, i) => i === 0 || (s.x < row[i - 1].x && s.n < row[i - 1].n)), 'the largest nearest the road');
  assert.deepEqual(PAINT.reserveSpots([MINE], { ...YARD, units: [{ unit: 2, n: 50 }, { unit: 1, n: 50 }] }, OPEN).map(s => s.unit), [1, 2], 'of equals, the first unit first');
  assert.deepEqual(figures([YARD], [MINE]).asked, row.map(s => ({ x: s.x, y: s.y })));
  // (a step nearer the viewer for a host of the village's own at the row's head — within half a hex radius of it —, and for no other host there)
  const head = row[0];
  for (const [say, tok, moved] of [
    ['a host of the village\'s own at the row\'s head', { onVillage: true, x: head.x, y: head.y }, true],
    ['… just within half a hex radius of it', { onVillage: true, x: head.x + RADIUS * 0.49, y: head.y }, true],
    ['… a little more than half a hex radius from it', { onVillage: true, x: head.x + RADIUS * 0.51, y: head.y }, false],
    ['a host that is not the village\'s own, at the row\'s head', { onVillage: false, x: head.x, y: head.y }, false],
  ]) assert.equal(PAINT.reserveSpots([MINE], YARD, OPEN, [tok])[0].y > head.y, moved, say);
  // ---- a caravan's road: from the ground before the gate of the village it leaves (never the hall's roof in the
  // middle of the tile), through the middle of every other tile, to the ground before the gate of a village it goes to
  const before = (pt, u) => { const g = gateOf(u); return pt.y > g.y && Math.hypot(pt.x - g.x, pt.y - g.y) < RADIUS * 0.3; };
  const road = PAINT.cartRoute(CART, [MINE]), mid = h => project(h.q, h.r);
  assert.ok(before(road[0], MINE) && Math.hypot(road[0].x - MINE.x, road[0].y - MINE.y) > RADIUS * 0.3, 'from before the gate of the village it leaves');
  assert.deepEqual(road.slice(1), CART.hexes.slice(1).map(mid));
  const both = PAINT.cartRoute({ ...CART, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 4, r: 0 }] }, [MINE, THEIRS]);
  assert.ok(before(both[0], MINE) && before(both[2], THEIRS), 'to before the gate of the village it goes to');
  assert.deepEqual(both[1], mid({ q: 1, r: 0 }));
  // (the ends that are no village: land, and a camp; a village in the middle of the road is passed through its middle)
  assert.deepEqual(PAINT.cartRoute(CART, []), CART.hexes.map(mid));
  assert.deepEqual(PAINT.cartRoute(CART, [{ ...MINE, state: 5 }]), CART.hexes.map(mid));
  assert.deepEqual(PAINT.cartRoute({ ...CART, hexes: [{ q: 2, r: 0 }, { q: 0, r: 0 }, { q: 1, r: 0 }] }, [MINE])[1], mid({ q: 0, r: 0 }));
  // ---- the cart where its walk has it on that road, its driver a step behind it — on the side it comes from — and nearer the viewer
  for (const [say, cart] of [['going east', CART], ['going west', { ...CART, hexes: [...CART.hexes].reverse() }]]) {
    const c = pointOn(PAINT.cartRoute(cart, [MINE]), cart), [it, him] = figures([cart], [MINE]).asked;
    assert.deepEqual(it, { x: c.x, y: c.y }, say);
    assert.ok((him.x - it.x) * c.dir < 0 && him.y > it.y, `${say}: the driver behind, on the side it comes from`);
  }
  // ---- nothing from farther out than the figures are painted at, nor out of the picture (at the farthest view they
  // are painted at: the worker, three of the reserve, the cart and its driver, the sign beside each of two hosts)
  const cast = [BUILD, YARD, CART, THREAT];
  assert.deepEqual([figures(cast, [MINE], { zoom: (PEOPLE_MIN_R / RADIUS) * 0.999 }).asked.length, figures(cast, [MINE], { zoom: PEOPLE_MIN_R / RADIUS }).asked.length], [0, 8]);
  assert.deepEqual(figures(cast, [MINE], { view: { x: 9000, y: 9000 } }), { n: 0, asked: [], drawn: [] });
  // (and a figure whose foot is in the picture is painted, to its very edge: the worker a world px inside the
  // picture's right edge, and inside its bottom edge. 2026-12-06: until then a picture a third as wide passed)
  const w = PAINT.workerSpot([MINE], BUILD, OPEN), { size } = stOf([MINE]), half = { x: size.width / 2 / OPEN, y: size.height / 2 / OPEN };
  for (const view of [{ x: w.x - half.x + 1, y: w.y }, { x: w.x, y: w.y - half.y + 1 }]) assert.deepEqual(figures([BUILD], [MINE], { view }).asked, [{ x: w.x, y: w.y }], `the picture's middle at ${view.x}, ${view.y}`);
});

// (unit 5, 2026-12-08: until then the reserve stood to the left of the gate road whatever lay there — by a village
// with a lake there it stood on the water, seen on the demo: 938 —, and where a player's character stood at that
// corner the two stood one on the other — read in the code. A training's recruit set out from the same corner)
test('where the land allows (938): the reserve stands left of the gate road where the land there takes its whole row; else right of it, mirrored and turned to the road; else on the side where more of its figures may stand, counted from the road, those only; else its largest kind alone in the gateway; else none, and its line alone there — never on land the map keeps a player\'s character off, nor under a character the map draws; a hex the board does not have moves nothing. A training\'s recruit sets out from where the land allows', () => {
  // ---- the land a figure may stand on: the map's own rule for a player's character beside its village
  // (map/sprites.mjs openGround, which people/onboard.mjs characterSpot asks), row by row
  const land = (q, r, more = {}) => ({ q, r, ...project(q, r), name: 'grassland', lv: L2, ...more });
  for (const [say, t, open] of [
    ['grassland the viewer has surveyed', land(0, 1), true],
    ['plains', land(0, 1, { name: 'plains' }), true],
    ['hills', land(0, 1, { name: 'hills' }), true],
    ['seen from close', land(0, 1, { lv: L3 }), true],
    ['water', land(0, 1, { name: 'water' }), false],
    ['a wood', land(0, 1, { name: 'forest' }), false],
    ['a mountain', land(0, 1, { name: 'mountain' }), false],
    ['land of no kind', land(0, 1, { name: undefined }), false],
    ['surveyed less', land(0, 1, { lv: L2 - 1 }), false],
    ['no survey', land(0, 1, { lv: undefined }), false],
    ['under cloud', land(0, 1, { cloud: true }), false],
    ['a site — the first of a province\'s too', land(0, 1, { site: 0 }), false],
    ['a site', land(0, 1, { site: 7 }), false],
    ['a camp', land(0, 1, { camp: true }), false],
    ['the middle tile of a province of the first ring: a Seat\'s camp', land(0, 1, { centre: true, ring: 1 }), false],
    ['the middle tile of one of the second ring', land(0, 1, { centre: true, ring: 2 }), true],
    // (unit 5's second review: the copy with `ring <= 1` passed every test. The middle of the board — province (0, 0),
    // ring 0 — has been land like any other since 2026-11-18, and the map's rule keeps off its middle tile no more
    // than off any other land)
    ['the middle tile of the board\'s own province, (0, 0)', land(0, 1, { centre: true, ring: 0 }), true],
    ['a first ring of no middle', land(0, 1, { ring: 1 }), true],
    ['no tile', null, false],
  ]) assert.equal(PAINT.openLand(t), open, say);
  // (the map keeps its rule to itself — a closure in map/sprites.mjs —: the copy is held to the rule's text, so that
  // the two are changed together)
  const sprites = readFileSync(new URL('../../permutation-server/web/frontier/map/sprites.mjs', import.meta.url), 'utf8');
  assert.ok(sprites.includes(`const openGround = (hq, hr) => { const u = byHex.get(keyOf(hq, hr)); return !!u && !u.cloud && u.lv >= L2 && LOW_PROPS.has(u.name) && u.name !== 'water' && u.site === undefined && !u.camp && !(u.centre && u.ring === 1); };`), 'map/sprites.mjs openGround, as it was copied');
  assert.ok(sprites.includes(`const LOW_PROPS = new Set(['grassland', 'plains', 'hills', 'water']);`), 'map/sprites.mjs LOW_PROPS, as it was copied');
  // (and so is the map's rule for when it draws a player's character: map/sprites.mjs, the painter of the board's
  // figures — every character where the hosts are figures; farther out, one still that large at its share of its
  // size —, held the same way, and row by row. Unit 5's review: the reserve kept clear of a character the map did not
  // draw. The living map's own character, as large as the map draws it there — FIGURE.share — is not drawn short of
  // the hosts' edge at all)
  const { hosts: HOSTS_R, character: CHARACTER_R } = PAINT.CHARACTER_DRAWN;
  for (const line of [`export const HOST_FIGURE_MIN_R = ${HOSTS_R};`, `export const CHARACTER_FIGURE_MIN_R = ${CHARACTER_R};`, 'const figures = RADIUS * zoom >= HOST_FIGURE_MIN_R;',
    'if (figures || (RADIUS * zoom >= CHARACTER_FIGURE_MIN_R && tokens.some(tok => tok.character))) {',
    'if (!figures && !(tok.character && RADIUS * zoom * (tok.character.share ?? 1) >= CHARACTER_FIGURE_MIN_R)) continue;']) assert.ok(sprites.includes(line), `map/sprites.mjs, as it was copied: ${line}`);
  // (each a hex radius of `r` screen px: a zoom of r / RADIUS, which gives r back to the last bit)
  const drawnAt = (r, share) => PAINT.characterDrawn({ character: { share } }, r / RADIUS);
  for (const [say, r, share, drawn] of [
    ['where the hosts are figures, from their very edge: the smallest', 35, 0.01, true],
    ['… just short of it: the living map\'s own', 34.8, FIGURE.share, false],
    ['… one just as large as the characters\' edge, at its share', 32, 0.625, true],
    ['… one a hair smaller', 32, 0.62, false],
    ['… one as large as the page draws it, at the characters\' very edge', 20, 1, true],
    ['… one whose size is not said: as large as that', 20, undefined, true],
    ['… one a little smaller, a little nearer', 22, 0.9, false],
    ['beyond the characters\' edge, the largest', 19.8, 2, false],
  ]) assert.equal(drawnAt(r, share), drawn, `${say} (${r} px, ${share})`);
  assert.ok(FIGURE.share * HOSTS_R < CHARACTER_R, 'the living map\'s own character: drawn only where the hosts are figures');

  // ---- where a figure may stand beside the village: on its own tile whatever that is (a site), on open land, on a
  // hex the board does not have — nothing is known of it —; never where a player's character stands over it (its
  // body's box and the figure's, as a character keeps clear of a host's figure: people/onboard.mjs coversHost)
  const left = PAINT.reserveSpots([MINE], YARD, OPEN), h = left[0].h, lf = project(-1, 1), home = { x: MINE.x, y: MINE.y + RADIUS * 0.3 };
  const may = (tiles, tokens = []) => PAINT.mayStand(tiles, MINE, tokens, h);
  assert.deepEqual([may([MINE])(home.x, home.y), may([MINE])(lf.x, lf.y), may([MINE, land(-1, 1)])(lf.x, lf.y)], [true, true, true], 'its own tile, a site; a hex the board does not have; open land');
  const closed = [['water', { name: 'water' }], ['a wood', { name: 'forest' }], ['a mountain', { name: 'mountain' }], ['surveyed less', { lv: L2 - 1 }], ['under cloud', { cloud: true }], ['a village', { site: 3 }], ['a camp', { camp: true }], ['a Seat\'s camp', { centre: true, ring: 1 }]];
  for (const [say, more] of closed) assert.deepEqual([may([MINE, land(-1, 1, more)])(lf.x, lf.y), may([MINE, land(-1, 1, more)])(home.x, home.y)], [false, true], `${say}: not there; on the village's own tile all the same`);
  // (`char`: a token of a player's character as the map's has it — people/onboard.mjs characterTokens; whose it is,
  // `character.own`, changes nothing: these are another player's, and the ones placed as the page places them, below,
  // are the viewer's own. Unit 5's second review: no character here said whose it was, and a reserve that counted no
  // character of the viewer's own passed every test)
  const B = characterBody(1), reach = B.half * RADIUS + h * 0.62, char = (x, y, character = { share: 1, own: false }) => ({ x, y, kind: 'character', hosts: [], character });
  const reachOf = share => characterBody(share).half * RADIUS + h * 0.62, small = 0.63;
  assert.ok(reachOf(small) < reach - 1, 'a character beside a smaller village is smaller');
  for (const [say, tok, ok] of [
    ['a player\'s character standing there', char(lf.x, lf.y), false],
    ['… just within its reach, to the side', char(lf.x - reach + 0.01, lf.y), false],
    ['… just beyond it', char(lf.x - reach - 0.01, lf.y), true],
    ['… its feet in front of the figure\'s, its head below them', char(lf.x, lf.y + B.up * RADIUS + h * 0.22 + 0.01), true],
    ['… its head over them', char(lf.x, lf.y + B.up * RADIUS + h * 0.22 - 0.01), false],
    ['… behind the figure, its feet above the figure\'s head', char(lf.x, lf.y - B.down * RADIUS - h * 1.17 - 0.01), true],
    ['a smaller one, just beyond its own reach', char(lf.x - reachOf(small) - 0.01, lf.y, { share: small }), true],
    ['… one whose size is not said is as large as the one by the viewer\'s own village', char(lf.x - reachOf(small) - 0.01, lf.y, {}), false],
    ['… and no larger: just beyond that one\'s reach', char(lf.x - reach - 0.01, lf.y, {}), true],
    ['a host\'s figure there (the map\'s token of it)', { x: lf.x, y: lf.y, hosts: ['7'], onVillage: true }, true],
    ['a character of no place', char(NaN, lf.y), true],
    ['the viewer\'s own character standing there', char(lf.x, lf.y, { share: 1, own: true }), false],
    // (one a battle scene has taken for its while: the map does not draw it — its token's alpha 0 —, and it comes back
    // where it stood when the scene leaves. It is counted all the same: nothing changes sides for a scene's while.
    // Unit 5's second review asked for this to be decided; until then no test said either way)
    ['… one a battle scene has taken for its while, standing there: counted all the same', { ...char(lf.x, lf.y, { share: 1, own: true, taken: true }), alpha: 0 }, false],
    ['… another player\'s, so taken', { ...char(lf.x, lf.y, { share: 1, own: false, taken: true }), alpha: 0 }, false],
  ]) assert.equal(may([MINE, land(-1, 1)], [tok])(lf.x, lf.y), ok, say);
  // (a character the map does not draw at the zoom asked moves nothing — the living map's own, standing there: not
  // drawn short of the hosts' edge —; with no zoom asked, every one is counted)
  const ours = char(lf.x, lf.y, { share: FIGURE.share, own: true });
  assert.deepEqual([undefined, 0.6, 34.8 / RADIUS, 35 / RADIUS, 0.8].map(zoom => PAINT.mayStand([MINE, land(-1, 1)], MINE, [ours], h, zoom)(lf.x, lf.y)), [false, true, true, false, false], 'the living map\'s own character: counted where the map draws it');

  // ---- the reserve's row: to the left of the gate road where the land there takes it, as it stood from the first —
  // on the tile at the village's left front, whichever picture and rank —, turned to the road (to the right)
  for (const u of [MINE, HERO]) for (const tier of [0, 1, 2, 3]) for (const s of PAINT.reserveSpots([{ ...u, tier }], YARD, OPEN)) assert.deepEqual(hexAt(s.x, s.y), { q: -1, r: 1 }, `${u.hero ? 'larger' : 'smaller'} picture, rank ${tier}`);
  assert.ok(left.every(s => s.yard === -1 && s.face === 1));
  assert.deepEqual(PAINT.reserveSpots([MINE, land(-1, 1), land(0, 1)], YARD, OPEN), left, 'open land on either side: as it stood');
  // (where it stood before unit 5, to the last bit — in unit 4's own words: `x0 = g.x - RADIUS * 0.44 * pl.scale`,
  // `y = g.y + RADIUS * 0.3 * pl.scale`, a step nearer the viewer `y += RADIUS * 0.4`, each figure at `x0 - i * RADIUS
  // * 0.42` —, at either picture and rank, with a host of the village's own at its head and without. Unit 5's
  // review: a row moved by a hundredth of a hex radius passed every test)
  for (const u of [MINE, HERO]) for (const tier of [0, 1, 2, 3]) for (const headed of [false, true]) {
    const v = { ...u, tier }, g = gateOf(v), pl = villagePlace(v), x0 = g.x - RADIUS * 0.44 * pl.scale, say = `${u.hero ? 'larger' : 'smaller'} picture, rank ${tier}${headed ? ', a host at its head' : ''}`;
    let y = g.y + RADIUS * 0.3 * pl.scale;
    const tokens = headed ? [{ onVillage: true, x: x0, y, hosts: ['9'] }] : [];
    if (headed) y += RADIUS * 0.4;
    const row = PAINT.reserveSpots([v], YARD, OPEN, tokens);
    assert.equal(row.length, 3, say);
    row.forEach((s, i) => assert.ok(Object.is(s.x, x0 - i * RADIUS * 0.42) && Object.is(s.y, y), `${say}: ${i}`));
  }
  // to the right of it where the land on the left does not take the row, whatever closes it: mirrored about the road,
  // on the tile at the village's right front, turned to the road (to the left)
  const water = land(-1, 1, { name: 'water' });
  for (const u of [MINE, HERO]) for (const tier of [0, 1, 2, 3]) {
    const v = { ...u, tier }, g = gateOf(v), was = PAINT.reserveSpots([v], YARD, OPEN), row = PAINT.reserveSpots([v, water, land(0, 1)], YARD, OPEN), say = `${u.hero ? 'larger' : 'smaller'} picture, rank ${tier}`;
    assert.equal(row.length, was.length, say);
    row.forEach((s, i) => {
      assert.ok(near(s.x - g.x, g.x - was[i].x) && s.y === was[i].y, `${say}: ${i}, mirrored`);
      assert.deepEqual({ ...s, x: 0, y: 0, yard: 0, face: 0 }, { ...was[i], x: 0, y: 0, yard: 0, face: 0 }, `${say}: ${i}, the same figure`);
      assert.deepEqual([s.yard, s.face, hexAt(s.x, s.y)], [1, -1, { q: 0, r: 1 }], `${say}: ${i}`);
    });
  }
  const right = PAINT.reserveSpots([MINE, water], YARD, OPEN);
  for (const [say, more] of closed) assert.deepEqual(PAINT.reserveSpots([MINE, land(-1, 1, more), land(0, 1)], YARD, OPEN), right, say);

  // ---- where neither side takes the whole row: the side where more of its figures may stand, counted from the road
  // — of two as many, the left —, with those figures only; where neither has room for one, its largest kind alone in
  // the gateway, on the village's own picture whatever tile lies under it, where no character stands over it; else
  // none. (A player's character here stands beyond the outermost figure of a row, within its reach; or beyond the
  // middle one, within its reach of the outer two — a body as wide as a character's reaches no further)
  assert.ok(reach > RADIUS * 0.21 + 1, 'beyond the middle figure, within its reach, a character stands over the outer one too');
  const outer = (row, i) => char(row[i].x + row[i].yard * (reach - 1), row[i].y);
  // (and one on the road's side of a row's first figure, within its reach of that figure alone — and of the gateway)
  const inner = (row, i) => char(row[i].x - row[i].yard * (reach - 1), row[i].y);
  const lake = [MINE, water], shut = [MINE, water, land(0, 1, { name: 'water' })], gy = gateOf(MINE).y + RADIUS * PAINT.RESERVE_GATE.dy * villagePlace(MINE).scale;
  const gateway = [{ unit: 0, n: 300, x: gateOf(MINE).x, y: gy, h, faction: 0, yard: 0, face: 1 }];
  assert.deepEqual([...left, gateway[0]].map(s => may([MINE, land(-1, 1)], [inner(left, 0)])(s.x, s.y)), [false, true, true, false], 'over the left row\'s first figure alone, and over the gateway');
  for (const [say, tiles, tokens, want] of [
    ['a character over the left row\'s outermost figure: the right row, whole', [MINE], [outer(left, 2)], right],
    ['… and one over the right row\'s: two on the left, of two as many', [MINE], [outer(left, 2), outer(right, 2)], left.slice(0, 2)],
    ['over the left row\'s two outer figures and the right row\'s outermost: two on the right', [MINE], [outer(left, 1), outer(right, 2)], right.slice(0, 2)],
    ['over the left row\'s outermost and the right row\'s two outer ones: two on the left', [MINE], [outer(left, 2), outer(right, 1)], left.slice(0, 2)],
    ['water on the left, a character over the right row\'s two outer figures: its largest kind on the right', lake, [outer(right, 1)], right.slice(0, 1)],
    ['water on either side: its largest kind alone in the gateway', shut, [], gateway],
    ['… characters away from the gateway', shut, [outer(left, 2), outer(right, 2)], gateway],
    ['… a character over the gateway — its last place, the foot of the gate road —: none', shut, [char(gateway[0].x, gateway[0].y + 1)], []],
    // (counted from the road: the two beyond a first figure that may not stand are not a row. Unit 5's review: a row
    // of whichever figures might stand, wherever they stood, passed every test)
    ['a character over the left row\'s first figure alone — the two beyond it free —, water on the right: none on the left, counted from the road; and it stands over the gateway: none', [MINE, land(-1, 1), land(0, 1, { name: 'water' })], [inner(left, 0)], []],
  ]) assert.deepEqual(PAINT.reserveSpots(tiles, YARD, OPEN, tokens), want, say);
  // (in the gateway, whichever picture and rank: on the gate road's line, before the gate's middle and nearer it than
  // the row stands — not out on the land before the village —; 0.04 of a hex radius of the village's picture before
  // the gate's middle, to the last bit. Unit 5's second review: 0.2 there passed every test — the tests asked a range,
  // or worked the place out from RESERVE_GATE itself)
  for (const u of [MINE, HERO]) for (const tier of [0, 1, 2, 3]) {
    const v = { ...u, tier }, g = gateOf(v), [s, ...more] = PAINT.reserveSpots([v, water, land(0, 1, { name: 'water' })], YARD, OPEN);
    assert.ok(s && !more.length && s.yard === 0 && s.x === g.x && s.y > g.y && s.y < g.y + RADIUS * 0.3 * villagePlace(v).scale, `${u.hero ? 'larger' : 'smaller'} picture, rank ${tier}: in the gateway`);
    assert.ok(Object.is(s.y, g.y + RADIUS * 0.04 * villagePlace(v).scale), `${u.hero ? 'larger' : 'smaller'} picture, rank ${tier}: 0.04 before the gate's middle`);
  }
  // (counted from the road, whatever stands beyond: with a host of the village's own at its head the row stands a
  // step nearer the viewer, where at the larger picture's ranks 2 and 3 its outermost figure is a tile further out.
  // Water under its first two there and grass under the third: the left counts none, and the reserve's largest kind
  // stands alone in the gateway, its line naming that kind from close. Unit 5's review: the third alone, out on the
  // grass, passed every test — and its line named the largest kind under it)
  for (const tier of [2, 3]) {
    const v = { ...HERO, tier }, head = PAINT.reserveSpots([v], YARD, OPEN)[0], first = { onVillage: true, x: head.x, y: head.y, hosts: ['9'] };
    const tiles = [v, ...[[-1, 1], [0, 1], [0, 2], [-1, 2]].map(([q, r]) => land(q, r, { name: 'water' })), land(-2, 2)];
    assert.deepEqual(PAINT.reserveSpots([v], YARD, OPEN, [first]).map(s => hexAt(s.x, s.y)), [{ q: -1, r: 1 }, { q: -1, r: 1 }, { q: -2, r: 2 }], `rank ${tier}: a step nearer the viewer`);
    assert.deepEqual(PAINT.reserveSpots(tiles, YARD, OPEN, [first]).map(s => [s.yard, s.unit]), [[0, 0]], `rank ${tier}: its largest kind, in the gateway`);
    assert.deepEqual([OPEN, CLOSE].map(zoom => lines([YARD], zoom, { tiles, tokens: [first] })[0].text), ['控え 505', '控え 槍兵 300・ほか 205'], `rank ${tier}: its line`);
  }
  // (the figures are drawn taller from close — people/crowds.mjs zoomBoost —, and where they may stand is asked of
  // them as tall as they are drawn from the opening view, at every zoom: a character beyond its reach over the figure
  // as tall as that — and within it over the figure as drawn from close — moves none of the row, from close as from
  // the opening view; one within it moves the row from close too. Unit 5's own look at the demo after its first
  // review: asked of the figure as drawn at the zoom, the row by the demo's village left its place from close — below)
  const rowH = zoom => PAINT.reserveSpots([MINE], YARD, zoom)[0].h, reachAt = zoom => B.half * RADIUS + rowH(zoom) * 0.62;
  assert.ok(rowH(CLOSE) > rowH(OPEN) + 1, 'from close the figures are drawn taller');
  const between = char(left[2].x - (reachAt(OPEN) + reachAt(CLOSE)) / 2, left[2].y), beyond = char(left[2].x - (reachAt(OPEN) + 0.01), left[2].y), within = char(left[2].x - (reachAt(OPEN) - 0.01), left[2].y);
  for (const [say, tok, yard] of [['between the reach from the opening view and the reach over the figure as drawn from close', between, -1], ['just beyond the reach from the opening view', beyond, -1], ['just within it', within, 1]]) {
    assert.deepEqual([OPEN, CLOSE].map(zoom => PAINT.reserveSpots([MINE], YARD, zoom, [tok]).map(s => s.yard)), [[yard, yard, yard], [yard, yard, yard]], `a character ${say}: the row on the ${yard < 0 ? 'left' : 'right'}, from close too`);
  }
  // (the gateway the same: a character beside it, between the two reaches, leaves its figure standing from close too)
  const aside = char(gateway[0].x + (reachAt(OPEN) + reachAt(CLOSE)) / 2, gateway[0].y);
  assert.deepEqual([OPEN, CLOSE].map(zoom => PAINT.reserveSpots(shut, YARD, zoom, [aside]).map(s => s.yard)), [[0], [0]], 'the gateway, a character beside it: its largest kind stands there, from close too');
  // (and a character the map does not draw at the zoom moves nothing: the living map's own, as large as the map
  // draws it there, over the left row's outermost figure — from a zoom of 0.6, where the map does not draw it, and
  // from 0.8, where it does; the figures as tall at either)
  const ownReach = characterBody(FIGURE.share).half * RADIUS + rowH(0.6) * 0.62, unseen = char(left[2].x - (ownReach - 1), left[2].y, { share: FIGURE.share, own: true });
  assert.equal(rowH(0.6), rowH(0.8));
  assert.deepEqual([0.6, 0.8].map(zoom => PAINT.reserveSpots([MINE], YARD, zoom, [unseen]).map(s => s.yard)), [[-1, -1, -1], [1, 1, 1]]);
  // (a player's character placed as the page places it by the viewer's own village with the living map on, its
  // detail on: people/onboard.mjs characterSpot, asked first the places living/detail/figure.mjs figurePlaces makes of
  // the usual ones and the fields of the town's own, then the usual ones in FIGURE_PLACES' order, the last place last
  // — as living/index.mjs asks them —, on land the map's own rule lets it stand on — a hex the board does not have
  // is not —, as large as `share` makes it, at `zoom`: with the hosts' token unit there, 0.66 × zoomBoost, as
  // map/sprites.mjs hands it on — from ZOOM_BOOST_FROM px of hex radius it grows, and the places outside the hosts'
  // figures with it (unit 5's second review: until then they were asked here as from the opening view at every
  // zoom). The token — the viewer's own, as the page's says (people/onboard.mjs characterTokens) —, and where
  // characterSpot put it)
  const placed = (v, tiles, share, zoom = OPEN) => {
    const was = characterShare();
    setCharacterShare(share);
    try {
      const unit = 0.66 * zoomBoost(RADIUS * zoom), F = FLATTEN * 0.8, side = ((v.q * 7 + v.r * 13) & 1) ? -1 : 1;
      const fields = fieldSpots(v.tier, { farm: true }).map(([gx, gy, w]) => [(HERO_ART.at.x / RADIUS) + side * gx * HERO_ART.scale, (HERO_ART.at.y / RADIUS) + gy * F * HERO_ART.scale, w * HERO_ART.scale]);
      const places = figurePlaces(characterSpots(true, v.tier, unit), fields, characterBody(villageShare(true)), HERO_ART.scale);
      const open = (q, r) => PAINT.openLand(tiles.find(t => t.q === q && t.r === r) ?? null);
      const c = characterSpot({ x: v.x, y: v.y }, true, [], v.tier, { unit, open, beyond: { order: [...FIGURE_PLACES], places } });
      return [char(c.x, c.y, { share: villageShare(true), own: true }), c];
    } finally { setCharacterShare(was); }
  };
  assert.equal(zoomBoost(RADIUS * OPEN), 1, 'from the opening view the hosts\' token unit is as it is from farther out');
  // (the demo's village of 938: the viewer's own, its larger picture at the first rank, a lake at its left front, and
  // its player's character at its first place with the living map on — before the town at its right-hand corner,
  // level with the hosts and outside the right-hand one, below the sheaves of the town's field behind it —, as large
  // as the living map draws it (FIGURE.share, which living/index.mjs sets): the character stands over the two outer
  // figures of the row on the right, and the reserve's largest kind stands there alone, nearest the road. A character
  // as large as the page draws it without the living map — `?figure=1` — stands further out, and over the same two)
  const demo = { ...HERO, tier: 0 }, demoLand = [demo, water, land(0, 1), land(1, 1)], them = (share, hex) => {
    const [by] = placed(demo, demoLand, share);
    assert.deepEqual(hexAt(by.x, by.y), hex, `share ${share}: where the character stands`);
    return PAINT.reserveSpots(demoLand, YARD, OPEN, [by]).map(s => [s.yard, s.unit, s.n]);
  };
  assert.deepEqual([them(FIGURE.share, { q: 0, r: 1 }), them(1, { q: 1, r: 1 })], [[[1, 0, 300]], [[1, 0, 300]]]);
  // (unit 5's review: a village whose four tiles round its front — at its left and right, and at its left and right
  // front — are closed to a character. Its player's character, placed as the page places it, stands at its last place
  // at the foot of the gate road, over the gateway, at every rank: no figure of the reserve stands, from the opening
  // view or from close, and its line stands alone at the gateway, its whole count. Until the review nothing of the
  // reserve was on the board there at all. From farther out, where the map does not draw the character — a zoom of
  // 0.6 —, the reserve's largest kind stands in the gateway, and no line is said from there)
  for (const [tier, more] of [[0, { name: 'water' }], [1, { name: 'forest' }], [2, { name: 'mountain' }], [3, { site: 3 }]]) {
    const v = { ...HERO, tier }, tiles = [v, ...[[-1, 1], [0, 1], [-1, 0], [1, 0]].map(([q, r]) => land(q, r, more))];
    const g = gateOf(v), at = { x: g.x, y: g.y + RADIUS * PAINT.RESERVE_GATE.dy * villagePlace(v).scale };
    for (const zoom of [OPEN, CLOSE]) {
      const [by, c] = placed(v, tiles, FIGURE.share, zoom);
      assert.ok(c.home && c.x === v.x + 0.03 * RADIUS, `rank ${tier}, zoom ${zoom}: the character at its last place`);
      assert.deepEqual(PAINT.reserveSpots(tiles, YARD, zoom, [by]), [], `rank ${tier}, zoom ${zoom}: no figure`);
      assert.deepEqual(lines([YARD], zoom, { tiles, tokens: [by] }).map(t => [t.text, t.anchor]), [['控え 505', at]], `rank ${tier}, zoom ${zoom}: the line alone at the gateway`);
    }
    const [by] = placed(v, tiles, FIGURE.share, 0.6);
    assert.deepEqual(PAINT.reserveSpots(tiles, YARD, 0.6, [by]).map(s => [s.yard, s.unit, s.x, s.y]), [[0, 0, at.x, at.y]], `rank ${tier}, zoom 0.6: in the gateway`);
    assert.deepEqual(lines([YARD], 0.6, { tiles, tokens: [by] }), [], `rank ${tier}, zoom 0.6: no line`);
  }
  // (unit 5's second review: the map draws a character short of the hosts' edge where it is drawn larger than the
  // living map's own — `?figure=1`, the size of 2026-10-10 — from 20 px of hex radius; at its last place over the
  // gateway it stood the reserve's figure off from where the figures are drawn, PEOPLE_MIN_R, and no line was said
  // short of PEOPLE_FULL_R: there nothing of the reserve was on the board. Its line alone at the gateway is said from
  // where the figures are drawn, and from no farther out. The living map's own character, not drawn there, leaves the
  // reserve's largest kind in the gateway, and no line is said)
  {
    const v = { ...HERO, tier: 0 }, tiles = [v, ...[[-1, 1], [0, 1], [-1, 0], [1, 0]].map(([q, r]) => land(q, r, { name: 'water' }))];
    const g = gateOf(v), at = { x: g.x, y: g.y + RADIUS * 0.04 * villagePlace(v).scale };
    for (const r of [PEOPLE_MIN_R, 28, PEOPLE_FULL_R - 0.1]) {
      const zoom = r / RADIUS, [big, c] = placed(v, tiles, 1, zoom), [ours] = placed(v, tiles, FIGURE.share, zoom);
      assert.deepEqual([c.home, PAINT.characterDrawn(big, zoom), PAINT.characterDrawn(ours, zoom)], [true, true, false], `${r} px: the larger character at its last place, drawn; the living map's own not drawn`);
      assert.deepEqual(PAINT.reserveSpots(tiles, YARD, zoom, [big]), [], `${r} px, the larger character over the gateway: no figure`);
      assert.deepEqual(lines([YARD], zoom, { tiles, tokens: [big] }).map(t => [t.text, t.anchor, t.yields]), [['控え 505', at, true]], `${r} px: the line alone at the gateway`);
      assert.deepEqual(PAINT.reserveSpots(tiles, YARD, zoom, [ours]).map(s => [s.yard, s.unit]), [[0, 0]], `${r} px, the living map's own: its largest kind in the gateway`);
      assert.deepEqual(lines([YARD], zoom, { tiles, tokens: [ours] }), [], `${r} px, the living map's own: no line`);
    }
    const far = (PEOPLE_MIN_R - 0.1) / RADIUS, [big] = placed(v, tiles, 1, far);
    assert.deepEqual(lines([YARD], far, { tiles, tokens: [big] }), [], 'short of where the figures are drawn: no line');
  }
  // (unit 5's second review: from ZOOM_BOOST_FROM px of hex radius the map stands a character that stands outside the
  // hosts' figures a little further out, as those grow — and where that takes one off land it may stand on, at its last
  // place. The row stands as it may by the character where the map stands it: which side, or none, may then differ
  // from one zoom to another. The viewer's own village of the larger picture at rank 3, mountains at its right and its
  // right front, a wood at its left: its character as large as `?figure=1` draws it stands outside the left-hand host
  // from the opening view, over the left row — the row on the right, whole —, and from close, that place taken further
  // out off the land it may stand on, at its last place, over the gateway and the first figure of each row: no
  // figure, and the line alone at the gateway. As large as the living map draws it, the character stands at the
  // village's right front at either zoom, and the row on the left at either)
  {
    const v = { ...HERO, tier: 3 }, tiles = [v, ...[[1, 0], [1, 1], [-2, 1], [2, 0]].map(([q, r]) => land(q, r, { name: 'mountain' })), ...[[-1, 0], [1, -1]].map(([q, r]) => land(q, r, { name: 'forest' })),
      ...[[-1, 1], [0, 1], [-2, 2], [-1, 2], [0, 2], [0, -1], [-1, -1], [2, -1], [1, 2], [-2, 0]].map(([q, r]) => land(q, r))];
    const g = gateOf(v), gateway = { x: g.x, y: g.y + RADIUS * 0.04 * villagePlace(v).scale };
    const [open, o] = placed(v, tiles, 1, OPEN), [close, c] = placed(v, tiles, 1, CLOSE);
    assert.deepEqual([o.home, o.hex, c.home], [false, { q: -2, r: 2 }, true], 'the larger character: outside the left-hand host from the opening view; at its last place from close');
    assert.deepEqual(PAINT.reserveSpots(tiles, YARD, OPEN, [open]).map(s => [s.yard, s.unit]), [[1, 0], [1, 2], [1, 1]], 'from the opening view: the row on the right, whole');
    assert.deepEqual(PAINT.reserveSpots(tiles, YARD, CLOSE, [close]), [], 'from close: no figure');
    assert.deepEqual(lines([YARD], CLOSE, { tiles, tokens: [close] }).map(t => [t.text, t.anchor]), [['控え 505', gateway]], 'from close: the line alone at the gateway');
    for (const zoom of [OPEN, CLOSE]) {
      const [ours, at] = placed(v, tiles, FIGURE.share, zoom);
      assert.deepEqual(at.hex, { q: 0, r: 1 }, `zoom ${zoom}: the living map's own character at the village's right front`);
      assert.deepEqual(PAINT.reserveSpots(tiles, YARD, zoom, [ours]).map(s => [s.yard, s.unit]), [[-1, 0], [-1, 2], [-1, 1]], `zoom ${zoom}: the row on the left, whole`);
    }
  }
  // (the demo's village as the demo showed it after unit 5's first review: its player's character at its last place,
  // the foot of the gate road — the page stood it there, the viewer's own hosts standing on its other places —, a lake
  // at its left front, the land at its right front open. The row stands whole on the right, from the opening view and
  // from close alike, and its line from close names the three kinds that stand. Asked of the figures as drawn at the
  // zoom, none of the row stood there from close — on the demo, from a zoom of 1.9: the character's reach over the
  // row's first figure grew with the figure —, and its line stood alone at the gateway)
  const [last] = placed(demo, [demo, ...[[-1, 1], [0, 1], [-1, 0], [1, 0]].map(([q, r]) => land(q, r, { name: 'water' }))], FIGURE.share);
  assert.deepEqual([OPEN, CLOSE].map(zoom => PAINT.reserveSpots(demoLand, YARD, zoom, [last]).map(s => [s.yard, s.unit])), [OPEN, CLOSE].map(() => [[1, 0], [1, 2], [1, 1]]), 'the demo\'s village, its character at its last place: the row on the right, whole');
  assert.deepEqual(lines([YARD], CLOSE, { tiles: demoLand, tokens: [last] }).map(t => t.text), ['控え 槍兵 300・騎兵 120・弓兵 80・ほか 5'], 'its line from close');
  // ---- a step nearer the viewer for a host of the village's own at the head of the row that stands, and for none at
  // the head of the other side's
  const host = s => ({ onVillage: true, x: s.x, y: s.y, hosts: ['9'] });
  assert.ok(PAINT.reserveSpots(lake, YARD, OPEN, [host(right[0])]).every(s => s.y === right[0].y + RADIUS * 0.4 && s.yard === 1), 'a host at the head of the right row, which stands: a step nearer');
  assert.deepEqual(PAINT.reserveSpots(lake, YARD, OPEN, [host(left[0])]), right, 'a host at the head of the left row: the right row as it was');
  assert.deepEqual(PAINT.reserveSpots([MINE], YARD, OPEN, [host(right[0])]), left, 'a host at the head of the right row: the left row as it was');
  // ---- the line under the row names the figures that stand from close, and says the others as one number; from
  // the opening view the whole count, as ever; where no figure stands, alone at the gateway
  const said = (tiles, tokens, zoom) => lines([YARD], zoom, { tiles, tokens })[0]?.text ?? null;
  for (const [say, tiles, tokens, close] of [
    ['three on the left', [MINE], [], '控え 槍兵 300・騎兵 120・弓兵 80・ほか 5'],
    ['three on the right', lake, [], '控え 槍兵 300・騎兵 120・弓兵 80・ほか 5'],
    ['two', [MINE], [outer(left, 2), outer(right, 2)], '控え 槍兵 300・騎兵 120・ほか 85'],
    ['one', lake, [outer(right, 1)], '控え 槍兵 300・ほか 205'],
    ['one, in the gateway', shut, [], '控え 槍兵 300・ほか 205'],
  ]) assert.deepEqual([said(tiles, tokens, OPEN), said(tiles, tokens, CLOSE)], ['控え 505', close], say);
  // (no figure — a character over the gateway —: the line stands alone at the gateway, and says what it says from the
  // opening view, from close too — no kind named as if it stood there —; a reserve of one kind by that kind's name.
  // Unit 5's review: until then no line was said there either)
  const over = [char(gateway[0].x, gateway[0].y + 1)];
  for (const zoom of [OPEN, CLOSE]) {
    assert.deepEqual(lines([YARD], zoom, { tiles: shut, tokens: over }), [{ id: YARD.id, x: gateway[0].x, y: gy + RADIUS * 0.05, text: '控え 505', anchor: { x: gateway[0].x, y: gy }, gap: 2, place: 'below', size: 10.5, ...(zoom === OPEN ? { yields: true } : {}) }], `zoom ${zoom}`);
    assert.deepEqual(lines([{ ...YARD, units: [{ unit: 2, n: 120 }], total: 120 }], zoom, { tiles: shut, tokens: over }).map(t => t.text), ['控え 騎兵 120'], `zoom ${zoom}: a reserve of one kind`);
  }
  // (and a village the board does not draw has no line, of none: nothing is said of it)
  assert.deepEqual([OPEN, CLOSE].map(zoom => lines([YARD], zoom, { tiles: [], tokens: over })), [[], []]);

  // ---- a training's recruit sets out from where it set out from the first — before the palisade, to the left of the
  // gate road, on the tile at the village's left front — where a figure may stand there (as the row: the land, and a
  // player's character over it, the figure as tall as the moment paints it from the opening view — living/moments.mjs
  // playTraining; from close it paints it taller, grown as the crowds are, and where it sets out does not move); else
  // from the same to the right of the road; else from the foot of the road
  const startAt = (from, u = MINE) => { const g = gateOf(u); return { x: g.x + RADIUS * from.x, y: g.y + RADIUS * from.y }; };
  const toRight = { x: -TRAIN_ENTRY.from.x, y: TRAIN_ENTRY.from.y }, toFoot = { x: 0, y: TRAIN_ENTRY.foot };
  for (const u of [MINE, HERO]) for (const tier of [0, 1, 2, 3]) {
    const v = { ...u, tier }, say = `${u.hero ? 'larger' : 'smaller'} picture, rank ${tier}`, [l0, r0] = [TRAIN_ENTRY.from, toRight].map(f => startAt(f, v));
    assert.deepEqual([hexAt(l0.x, l0.y), hexAt(r0.x, r0.y)], [{ q: -1, r: 1 }, { q: 0, r: 1 }], `${say}: on the tiles at its left and right front`);
    assert.deepEqual([[v], [v, land(-1, 1), land(0, 1)], [v, water, land(0, 1)], [v, water], [v, water, land(0, 1, { name: 'forest' })]].map(tiles => PAINT.entryFrom(tiles, v, OPEN)), [TRAIN_ENTRY.from, TRAIN_ENTRY.from, toRight, toRight, toFoot], say);
  }
  const entryH = zoom => RADIUS * 0.66 * zoomBoost(RADIUS * zoom) * TRAIN_ENTRY.height, entryReach = zoom => B.half * RADIUS + entryH(zoom) * 0.62;
  assert.ok(entryReach(CLOSE) > entryReach(OPEN) + 1, 'a taller figure from close');
  const l0 = startAt(TRAIN_ENTRY.from), r0 = startAt(toRight), beside = char(l0.x - (entryReach(OPEN) + entryReach(CLOSE)) / 2, l0.y), inside = char(l0.x - (entryReach(OPEN) - 0.01), l0.y), outside = char(l0.x - (entryReach(OPEN) + 0.01), l0.y);
  for (const [say, tokens, zoom, want] of [
    ['a character standing where it sets out: from the right', [char(l0.x, l0.y)], OPEN, toRight],
    ['… and one where it would set out on the right: from the foot of the road', [char(l0.x, l0.y), char(r0.x, r0.y)], OPEN, toFoot],
    ['a character beside where it sets out, beyond the reach of its body over the figure as tall as it is at the opening view', [beside], OPEN, TRAIN_ENTRY.from],
    ['… from close too, within its reach over the figure as tall as the moment paints it there: from where it set out from the first', [beside], CLOSE, TRAIN_ENTRY.from],
    ['a character just within the reach from the opening view: from the right, from close too', [inside], CLOSE, toRight],
    ['… just beyond it: from where it set out from the first, from close too', [outside], CLOSE, TRAIN_ENTRY.from],
    ['a host\'s figure there', [{ onVillage: true, x: l0.x, y: l0.y, hosts: ['9'] }], OPEN, TRAIN_ENTRY.from],
    ['the living map\'s own character standing there, from a zoom where the map does not draw it: from where it set out from the first', [char(l0.x, l0.y, { share: FIGURE.share, own: true })], 0.6, TRAIN_ENTRY.from],
    ['… from one where it does: from the right', [char(l0.x, l0.y, { share: FIGURE.share, own: true })], 0.8, toRight],
    ['… with no zoom said: every character is counted — from the right', [char(l0.x, l0.y, { share: FIGURE.share, own: true })], undefined, toRight],
    ['a character a battle scene has taken for its while, standing there: counted all the same — from the right', [{ ...char(l0.x, l0.y, { share: 1, own: true, taken: true }), alpha: 0 }], OPEN, toRight],
  ]) assert.deepEqual(PAINT.entryFrom([MINE], MINE, zoom, tokens), want, say);
  // (asked where it sets out, to the last bit, of the figure as tall as the moment paints it from the opening view —
  // 0.66 × 0.86 of a hex radius: living/moments.mjs TRAIN_ENTRY.height —: a character in front of that point whose head
  // is just over the figure's feet there sends it to the right; one whose head is just under them does not. Unit 5's
  // second review: asked a tenth of the way nearer the gate, or of a figure 0.9 tall, it passed every test)
  const eh = RADIUS * 0.66 * 0.86, headOver = char(l0.x, l0.y + B.up * RADIUS + eh * 0.22 - 0.01), headUnder = char(l0.x, l0.y + B.up * RADIUS + eh * 0.22 + 0.01);
  assert.deepEqual([[headOver], [headUnder]].map(tokens => PAINT.entryFrom([MINE], MINE, OPEN, tokens)), [toRight, TRAIN_ENTRY.from], 'asked where it sets out, of the figure as tall as the moment paints it');
});

test('on the ground: the yard under the reserve is painted and not counted; a threat is counted once, whether or not a host of it is in the picture; a caravan\'s road is counted with its steps and the turns marked on it; each mark begins its own path, whatever path an earlier painter left', () => {
  const ground = (cast, tiles = [MINE], view = { x: 150, y: 0 }) => { const drawn = [], g = recorder(); const n = PAINT.paintGroundMarks(g, stOf(tiles, { view }), cast, { drawn }); return { n, drawn, calls: g.calls.length }; };
  const yard = ground([YARD]);
  assert.deepEqual([yard.n, yard.drawn, yard.calls > 0, ground([YARD], []).calls], [0, [], true, 0]);
  assert.deepEqual(ground([THREAT]).drawn, [{ id: THREAT.id, part: 'threat', hosts: 2, troops: 1000 }]);
  const gone = ground([THREAT], [MINE], { x: 9000, y: 9000 });
  assert.deepEqual([gone.n, gone.drawn.length, gone.calls], [1, 1, 0]);
  const marked = { ...CART, marks: [{ bell: 44, k: 0, f: 0.7 }, { bell: 45, k: 1, f: 0.4 }] };
  assert.deepEqual([ground([marked]).n, ground([marked]).drawn], [1, [{ id: CART.id, part: 'road', steps: 2, turns: 2 }]]);
  assert.deepEqual(ground([{ ...CART, hexes: [{ q: 0, r: 0 }] }]), { n: 0, drawn: [], calls: 0 });
  // (2026-12-06: each mark begins its own path. A path is no part of what save and restore keep, and the ground's
  // marks are painted on the context the map's own ground is painted on, right after it (map/fmap.mjs): what that
  // painter drew last is still the path. The rewriting tool took away the fresh paths of the yard, of a threat's ring
  // and of a forming host's ring, with no check here seeing it: each then inked what was drawn before it over again.
  // Each is drawn alone here, so that it is the first thing drawn over what was left)
  for (const a of [YARD, THREAT, FORMING, marked]) {
    const fresh = pen(), left = pen([['moveTo', -400, -300], ['lineTo', 400, 300]]);
    for (const g of [fresh, left]) PAINT.paintGroundMarks(g, stOf([MINE]), [a], { tokens: [TOKEN] });
    assert.ok(fresh.marks.length > 0, `${a.kind}: drawn`);
    assert.deepEqual(left.marks, fresh.marks, `${a.kind}: drawn over a path an earlier painter left, as on a fresh canvas`);
  }
});

// (2026-12-06: until then no test drew the ring of a host that is forming — gone, or filling the wrong way round, it
// passed)
test('round a host that is forming, the ring of its turn: the whole turn a faint dashed track, the part of it gone a solid arc from the ring\'s top, as far round as its share of the turn — about its token\'s foot, flat on the ground; none where its token is not in the picture; counted where it is drawn', () => {
  const ground = (cast, { tokens = [TOKEN], view } = {}) => { const g = pen(), drawn = []; const n = PAINT.paintGroundMarks(g, stOf([MINE], view ? { view } : {}), cast, { tokens, drawn }); return { n, drawn, marks: g.marks }; };
  const TOP = -Math.PI / 2;
  for (const share of [0.6, 0.25, 1]) {
    const { n, drawn, marks } = ground([{ ...FORMING, share }]), say = `share ${share}`;
    assert.deepEqual([n, drawn], [1, [{ id: FORMING.id, part: 'ring', share }]], say);
    // the track, and the part gone on its dark keyline: three strokes, each one ellipse
    assert.deepEqual(marks.map(m => [m.op, m.dashed, m.path.map(p => p[0])]), [['stroke', true, ['ellipse']], ['stroke', false, ['ellipse']], ['stroke', false, ['ellipse']]], say);
    const [track, key, gone] = marks.map(m => m.path[0]);
    // (['ellipse', x, y, rx, ry, turn, from, to]: about the token's foot, wider than high, one ring for the three)
    assert.ok(track[1] === TOKEN.x && Math.abs(track[2] - TOKEN.y) < RADIUS * 0.05 && track[4] > 0 && track[4] < track[3], `${say}: about the token's foot, flat on the ground`);
    assert.deepEqual([key.slice(1, 6), gone.slice(1, 6)], [track.slice(1, 6), track.slice(1, 6)], `${say}: one ring`);
    assert.ok(near(track[6], 0) && near(track[7], Math.PI * 2), `${say}: the track the whole way round`);
    for (const arc of [key, gone]) assert.ok(near(arc[6], TOP) && near(arc[7], TOP + Math.PI * 2 * share), `${say}: from the ring's top, as far round as the share`);
  }
  // nothing of the turn gone yet: the track alone
  assert.deepEqual(ground([{ ...FORMING, share: 0 }]).marks.map(m => [m.op, m.dashed]), [['stroke', true]]);
  // none where its token is not in the picture: no token of it, a token of another host, its token out of the picture
  for (const [say, tokens, view] of [['no token', []], ['another host\'s token', [{ ...TOKEN, hosts: ['80'] }]], ['its token out of the picture', [TOKEN], { x: 9000, y: 9000 }]]) {
    assert.deepEqual(ground([FORMING], { tokens, view }), { n: 0, drawn: [], marks: [] }, say);
  }
});

// (2026-12-06: until then whose colours these were drawn in was asked of no test — a cart of any nation with nation 0's
// pennon, a threat's rings in the dark of the ring under them, a road ahead in ink passed. And a cart whose record
// names no nation still flew nation 0's pennon, which no test asked: the independent review of the same day)
test('in whose colours: a cart is the map\'s own picture of one, for its caravan — its nation\'s pennon (a caravan of no nation\'s, the pennon of none), the viewer\'s gold ring at the foot of the viewer\'s own, what it carries, turned the way it goes —; a threat\'s ring under each of its hosts is in that host\'s nation\'s colour; a caravan\'s road ahead, dashed, and its end are in its owner\'s colour — the viewer\'s gold for the viewer\'s own', () => {
  // ---- the cart: drawn as map/structures.mjs paintCartArt draws one for the caravan's nation, its being the viewer's
  // own, its load and its way — step for step, in the same colours (where it stands and how large: the tests above)
  const painted = a => { const g = inks(); PAINT.paintStanding(g, stOf([MINE], { mode: 'reduced' }), [a]); return g.marks; };
  const art = o => { const g = inks(); paintCartArt(g, 0, 0, RADIUS, o); return g.marks; };
  for (const [say, a, o] of [
    ['another nation\'s, going east with stone', { ...CART, own: false, faction: 4 }, { faction: 4, own: false, load: 'stone', dir: 1 }],
    ['the viewer\'s own, of nation 3, going west', { ...CART, faction: 3, hexes: [...CART.hexes].reverse() }, { faction: 3, own: true, load: 'stone', dir: -1 }],
    ['… with ore', { ...CART, faction: 3, cargo: [0, 0, 0, 90, 0, 0, 0, 0] }, { faction: 3, own: true, load: 'ore', dir: 1 }],
  ]) {
    const marks = painted(a);
    assert.ok(marks.filter(m => m.op === 'fill').length > 10, `${say}: a picture`);
    assert.deepEqual(marks, art(o), say);
  }
  // a caravan whose record names no nation of the six — none at all, or a value that is none of them —: the picture of
  // a cart of none, its pennon in no nation's colour (not nation 0's, which paintCartArt takes a nation left out for)
  const none = { faction: null, own: false, load: 'stone', dir: 1 };
  for (const f of [null, undefined, 6, -1, 2.5, '3']) assert.deepEqual(painted({ ...CART, own: false, faction: f }), art(none), `a caravan of ${String(f)}`);
  for (const f of [0, 1, 2, 3, 4, 5]) assert.notDeepEqual(art(none), art({ ...none, faction: f }), `not nation ${f}'s pennon`);
  // (and the picture tells each of those apart: of nation 0, not the viewer's, with nothing said of its load, turned)
  const own = { faction: 3, own: true, load: 'stone', dir: -1 };
  for (const other of [{ faction: 0 }, { own: false }, { load: null }, { dir: 1 }]) assert.notDeepEqual(art({ ...own, ...other }), art(own), JSON.stringify(other));
  // ---- a threat at the gates: under each of its hosts in the picture, a toothed ring in that host's nation's colour
  // (nation 3's host, then nation 2's), over a dark one
  const ground = cast => { const g = inks(); PAINT.paintGroundMarks(g, stOf([MINE]), cast); return g.marks.filter(m => m.parts > 0); };
  assert.deepEqual(ground([THREAT]).filter(m => FACTION_COLORS.includes(m.colour)).map(m => [m.op, m.colour]), [['stroke', FACTION_COLORS[3]], ['stroke', FACTION_COLORS[2]]]);
  // ---- a caravan's road: the way ahead dashed in its owner's colour and its end a point in it — the viewer's gold for
  // the viewer's own —, and nothing in another nation's colour
  for (const [say, a, colour] of [['another nation\'s, of nation 4', { ...CART, own: false, faction: 4 }, FACTION_COLORS[4]], ['the viewer\'s own, of nation 3', { ...CART, faction: 3 }, YOURS.gold]]) {
    const marks = ground([a]);
    assert.deepEqual(marks.filter(m => m.colour === colour).map(m => (m.op === 'stroke' ? (m.dashed ? 'dashed line' : 'line') : 'filled')), ['dashed line', 'filled'], say);
    assert.deepEqual(marks.filter(m => FACTION_COLORS.includes(m.colour) && m.colour !== colour), [], `${say}: no other nation's colour`);
  }
});

// (2026-12-06: until then where each part of a road runs was asked of no test — the way ahead drawn from the road's
// start, cut straight across the road's turn, or ending a step short, and the bars of the turns anywhere along it or
// dashed, passed; and a caravan of two tiles had no test at all)
test('a caravan\'s road, where each part runs: the way it has come in ink, from the road\'s start to the cart; the way ahead from the cart along the road to its end, in ink and over that dashed in its owner\'s colour; its end a point; a bar across the road where the cart stood as each turn began, across the step it stood on — drawn while any of it is in the picture, only the way ahead dashed whatever dash was left set; and a caravan of two tiles has all of it', () => {
  const road = (a, view) => { const g = pen(); PAINT.paintGroundMarks(g, stOf([MINE], view ? { view } : {}), [a]); return g.marks; };
  const xy = p => [p.x, p.y];
  // a road that turns — from before the village's gate east, then on to the south-east —, the cart a quarter of the
  // way along its second step, the turns begun on each of the two steps
  const bent = { ...CART, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 1, r: 1 }], k: 1, f: 0.25, marks: [{ bell: 44, k: 0, f: 0.75 }, { bell: 45, k: 1, f: 0.5 }] };
  const pts = PAINT.cartRoute(bent, [MINE]), c = pointOn(pts, bent), marks = road(bent);
  const step = i => ({ x: pts[i + 1].x - pts[i].x, y: pts[i + 1].y - pts[i].y });
  assert.ok(Math.abs(step(0).x * step(1).y - step(0).y * step(1).x) > 1, 'the road turns (the bars of its two steps lie two ways)');
  const strokes = marks.filter(m => m.op === 'stroke'), [behind, under, ahead] = strokes;
  assert.deepEqual(behind.path, [['moveTo', ...xy(pts[0])], ['lineTo', ...xy(pts[1])], ['lineTo', ...xy(c)]], 'the way it has come: from the start, through the tile it has passed, to the cart');
  assert.deepEqual([under.path, ahead.path], [[['moveTo', ...xy(c)], ['lineTo', ...xy(pts[2])]], [['moveTo', ...xy(c)], ['lineTo', ...xy(pts[2])]]], 'the way ahead: from the cart to the end, in ink and over that');
  assert.deepEqual([behind.dashed, under.dashed, ahead.dashed, ahead.colour], [false, false, true, YOURS.gold]);
  assert.ok(![behind.colour, under.colour].includes(YOURS.gold), 'the ink is not the owner\'s colour');
  // its end: a point of ink, and one of the owner's colour on it
  const dots = marks.filter(m => m.op === 'fill');
  assert.deepEqual(dots.map(m => m.path.map(p => p.slice(0, 3))), [[['arc', ...xy(pts[2])]], [['arc', ...xy(pts[2])]]]);
  assert.equal(dots[1].colour, YOURS.gold);
  // each turn begun on the road: two bars, one over the other, through where the cart stood then, across the step
  // it stood on, short
  const bars = strokes.slice(3);
  assert.equal(bars.length, bent.marks.length * 2);
  bent.marks.forEach((m, i) => {
    const p = pointOn(pts, m), s = step(m.k), len = Math.hypot(s.x, s.y);
    for (const bar of bars.slice(i * 2, i * 2 + 2)) {
      const [[, x0, y0], [, x1, y1]] = bar.path, half = Math.hypot(x1 - x0, y1 - y0) / 2;
      assert.ok(near((x0 + x1) / 2, p.x, 1e-6) && near((y0 + y1) / 2, p.y, 1e-6), `turn ${m.bell}: through where the cart stood`);
      assert.ok(near(((x1 - x0) * s.x + (y1 - y0) * s.y) / len, 0, 1e-6), `turn ${m.bell}: across its step`);
      assert.ok(half > 0 && half < RADIUS * 0.2, `turn ${m.bell}: a short bar`);
    }
  });
  assert.ok(bars.every(b => !b.dashed), 'the bars are whole, not dashed as the way ahead is');
  // (2026-12-06: each bar is its own line — the one over it is not drawn along the one under it too, which the
  // rewriting tool's taking away of the upper bar's fresh path did, with no check here seeing it)
  assert.ok(bars.every(b => b.path.length === 2), 'each bar a line of its own');
  // (2026-12-06: whatever dash an earlier painter of the canvas left set. The ground's marks are painted on the
  // context the map's own ground is painted on, right after it (map/fmap.mjs); every road above was drawn on a canvas
  // as a fresh one is, with no dash set, and the rewriting tool took away the road's own undoing of a dash left set
  // with no check here seeing it)
  const leftDashed = pen();
  leftDashed.setLineDash([3, 3]);
  PAINT.paintGroundMarks(leftDashed, stOf([MINE]), [bent]);
  assert.deepEqual(leftDashed.marks.filter(m => m.op === 'stroke').map(m => m.dashed), strokes.map(m => m.dashed), 'a dash left set dashes none of it but the way ahead');
  // the cart still on the road's first step: the way it has come is that step's start to the cart; the way ahead turns
  // as the road does — through the tile where it turns — to the end
  const early = { ...bent, k: 0, f: 0.5, marks: [] }, c0 = pointOn(pts, early), [b0, u0, a0] = road(early).filter(m => m.op === 'stroke');
  const along = [['moveTo', ...xy(c0)], ['lineTo', ...xy(pts[1])], ['lineTo', ...xy(pts[2])]];
  assert.deepEqual([b0.path, u0.path, a0.path], [[['moveTo', ...xy(pts[0])], ['lineTo', ...xy(c0)]], along, along], 'the way ahead turns as the road does');
  // drawn while any of it is in the picture: a road of five steps whose start is just inside the picture's right edge
  const long = { ...CART, hexes: [0, 1, 2, 3, 4, 5].map(q => ({ q, r: 0 })) }, first = PAINT.cartRoute(long, [MINE])[0], { size } = stOf([MINE]);
  assert.ok(road(long, { x: first.x - size.width / 2 / OPEN + 1, y: first.y }).some(m => m.dashed), 'its start in the picture, its end far out of it');
  // a caravan of two tiles — to the next tile — has all of it: its road, its cart and driver, its line and its box;
  // one of a single tile, none of them
  const two = { ...CART, hexes: CART.hexes.slice(0, 2) }, one = { ...CART, hexes: CART.hexes.slice(0, 1) };
  const all = a => [road(a).filter(m => m.dashed).length, figures([a], [MINE]).asked.length, lines([a], OPEN).length, PAINT.figureBoxes([a], { tiles: [MINE], zoom: OPEN }).length];
  assert.deepEqual([all(two), all(one)], [[1, 2, 1, 1], [0, 0, 0, 0]]);
});

test('the lines beside a village: a building going up and the item next in its queue, the reserve, a threat at the gates, a caravan, the viewer\'s own march — what each says, where it stands, which yield, and their order', () => {
  // ---- a building going up: its name and the turn it is done in, over the ring that floats over its scaffold; it
  // belongs to the village and is never left out. In that turn itself — and where the turn now is not known — the time left
  const w = PAINT.workerSpot([MINE], BUILD, OPEN);
  assert.deepEqual(lines([BUILD], OPEN), [{ id: BUILD.id, x: w.scaffold.ring.x, y: w.scaffold.ring.y, text: '農場 · ターン 44 に完成', anchor: { x: MINE.x, y: MINE.y }, gap: 17, place: 'above' }]);
  assert.deepEqual([43, 44, 45, null].map(bell => PAINT.buildText(BUILD, bell)), ['農場 · ターン 44 に完成', '農場 10:00', '農場 10:00', '農場 10:00']);
  assert.deepEqual([PAINT.buildName({ item: 99 }), PAINT.buildText({ ...BUILD, item: 99 }, 43)], ['', '10:00'], 'a building with no name of its own: the time left');
  // ---- the item next in the queue: from close only, under its staked plot, smaller, and it yields; the one after it
  // never (the queue is the village panel's to list); one with no name of its own never
  const plot = scaffoldAt(HERO, { slot: 1, queued: true }), heroLines = (cast, zoom) => PAINT.tagsOf(cast, { tiles: [HERO], zoom, bell: 43 });
  assert.deepEqual(heroLines([NEXT], OPEN), []);
  const [next] = heroLines([NEXT], CLOSE);
  assert.deepEqual([next.text, next.x, next.anchor, next.place, next.size, next.yields], ['次：伐採場', plot.x, { x: HERO.x, y: HERO.y }, 'below', 10.5, true]);
  assert.ok(next.y > plot.y && next.y < plot.y + RADIUS * 0.25, 'just under the foot of its plot');
  assert.deepEqual([heroLines([AFTER], CLOSE), heroLines([{ ...NEXT, item: 99 }], CLOSE)], [[], []]);
  // (「N 番目」 is the line maker's own; the board asks it of the next item only)
  assert.deepEqual([PAINT.queuedText(NEXT), PAINT.queuedText(AFTER), PAINT.queuedText({ ...NEXT, item: 99 })], ['次：伐採場', '3 番目：石切り場', '']);
  // (from close: from a hex radius of DETAIL_R screen px)
  const DETAIL = PAINT.DETAIL_R / RADIUS;
  assert.deepEqual([heroLines([NEXT], DETAIL * 0.999).length, heroLines([NEXT], DETAIL).length], [0, 1]);
  // ---- the reserve: one line under the middle of its row — the whole count from the opening view, where it yields;
  // each kind from close, where it is never left out. A reserve of one kind is named from the opening view too
  const row = PAINT.reserveSpots([MINE], YARD, OPEN), middle = (row[0].x + row[row.length - 1].x) / 2;
  const [afar] = lines([YARD], OPEN), [close] = lines([YARD], CLOSE);
  assert.deepEqual([afar.text, afar.yields, close.text, 'yields' in close], ['控え 505', true, '控え 槍兵 300・騎兵 120・弓兵 80・ほか 5', false]);
  for (const t of [afar, close]) assert.ok(near(t.x, middle) && t.y > row[0].y && t.y < row[0].y + RADIUS * 0.2 && near(t.anchor.x, middle) && t.anchor.y === row[0].y && t.place === 'below' && t.size === 10.5);
  assert.deepEqual([OPEN, CLOSE].map(zoom => lines([{ ...YARD, units: [{ unit: 0, n: 300 }], total: 300 }], zoom)[0].text), ['控え 槍兵 300', '控え 槍兵 300']);
  assert.deepEqual(lines([{ ...YARD, units: [], total: 0 }], CLOSE), []);
  assert.deepEqual(PAINT.tagsOf([YARD], { tiles: [], zoom: CLOSE }), [], 'none for a village the board does not have');
  // ---- a threat at the gates: 来襲の恐れ, who and how many, beside the largest host that threatens, right of — and
  // beyond — its warning sign and level with it; else on that host's other side, else under the gate. With no host on
  // the board, under the gate, for the village. In the colour of the alarm; it stands first
  const gate = gateOf(MINE), by = THREAT.at[1], sign = PAINT.THREAT_SIGN;
  const [th] = lines([THREAT], OPEN);
  assert.deepEqual([th.text, th.anchor, th.side, th.accent, th.stay], ['来襲の恐れ · シンダーとダンマール 1,000', { x: by.x, y: by.y }, 1, PAINT.THREAT_COLOUR, true]);
  assert.ok(th.x - by.x >= RADIUS * (sign.dx + sign.r) && th.x - by.x < RADIUS, 'right of its warning sign, beyond it');
  assert.equal(th.y, by.y - RADIUS * sign.dy, 'level with the sign\'s middle');
  assert.deepEqual([th.alts.length, th.alts[0].side, th.alts[0].x < by.x, th.alts[0].y, th.alts[1].x, th.alts[1].y > gate.y, th.alts[1].place], [2, -1, true, th.y, gate.x, true, 'below']);
  assert.equal(lines([{ ...THREAT, factions: [2], troops: 900, at: [by] }], OPEN)[0].text, '来襲の恐れ · シンダー 900');
  // (only a nation of the six is named — of a host of none the line said "#null" until 2026-12-06: the independent
  // review —; with none named, how many alone)
  assert.deepEqual([[null, 2], [undefined], [6, 3, -1]].map(factions => lines([{ ...THREAT, factions, troops: 900, at: [by] }], OPEN)[0].text),
    ['来襲の恐れ · シンダー 900', '来襲の恐れ · 900', '来襲の恐れ · ダンマール 900']);
  const [lone] = lines([{ ...THREAT, at: [] }], OPEN);
  assert.deepEqual([lone.id, lone.text, lone.accent, lone.x, lone.y > gate.y, lone.place, lone.anchor, 'alts' in lone, lone.stay], [THREAT.id, th.text, PAINT.THREAT_COLOUR, gate.x, true, 'below', { x: MINE.x, y: MINE.y }, false, true]);
  assert.deepEqual(PAINT.tagsOf([THREAT], { tiles: [], zoom: OPEN }), [], 'none for a village the board does not have');
  // ---- a caravan: over the cart, for the cart; it yields. Its load (what it carries most of, the first of equals),
  // where it goes — a village by its name, a storehouse as one — and when; the word for what it is from close only, or
  // where there is nothing else to say
  const c = pointOn(PAINT.cartRoute(CART, [MINE]), CART), [far] = lines([CART], OPEN), [nigh] = lines([CART], CLOSE);
  assert.deepEqual([far.text, nigh.text], ['石材 200 → 貯蔵庫 · ターン 47 に到着', '隊商 · 石材 200 → 貯蔵庫 · ターン 47 に到着']);
  for (const t of [far, nigh]) assert.ok(t.x === c.x && t.y < c.y && t.anchor.x === c.x && t.anchor.y === c.y && t.place === 'above' && t.yields === true);
  const named = villageName({ p: 0, q: 0, site: 0 }), other = villageName({ p: 0, q: 0, site: 1 });
  assert.ok(named.length > 0 && other.length > 0 && other !== named && other !== villageName({ p: 0, q: 0 }), 'the second village of the province has a name of its own');
  assert.deepEqual([
    PAINT.cartText({ cargo: [0, 300, 300, 0], to: { kind: 'village', p: 0, q: 0, site: 0 }, arriveBell: 47 }, { named: false }),
    // (2026-12-06: until then the most of a load was never the first store, and the village gone to was the first of
    // its province — the load of a cart that carried most food, and the name of any village but the first, passed)
    PAINT.cartText({ cargo: [300, 200, 0, 0, 0, 0, 0, 0], to: { kind: 'village', p: 0, q: 0, site: 1 }, arriveBell: 47 }, { named: false }),
    PAINT.cartText({ cargo: [0, 0, 0, 0], to: { kind: 'village' }, arriveBell: 47 }, { named: false }),
    PAINT.cartText({ cargo: [0, 0, 0, 0], arriveBell: 47 }, { named: false }),
    PAINT.cartText({ cargo: [] }, { named: false }),
  ], [`木材 300 → ${named} · ターン 47 に到着`, `食料 300 → ${other} · ターン 47 に到着`, '→ 村 · ターン 47 に到着', 'ターン 47 に到着', '隊商']);
  // ---- who marches: over the viewer's own column — 「槍兵 300」, the unit's name alone where no count is said —, and,
  // once it has arrived and is still sealed, over the end of its ribbon; never another nation's
  const col = PAINT.marchPoint(MARCH), [m] = lines([MARCH], OPEN);
  assert.deepEqual([m.text, m.anchor, m.x, m.y < col.y, m.place, m.yields, m.gap, m.reach], ['槍兵 300', { x: col.x, y: col.y }, col.x, true, 'above', true, PAINT.MARCH_TAG_OVER, PAINT.MARCH_TAG_REACH]);
  assert.equal(lines([{ ...MARCH, troops: 0 }], OPEN)[0].text, '槍兵');
  // (the column's point is the one the map's own marker of the march stands on — map/hostmarks.mjs paintSealedMarch,
  // given its road and how far along it is —: never on the seal at its end, never before its first step. 2026-12-06:
  // until then a point past the seal, or before the road, passed)
  const bentMarch = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 1, r: 1 }];
  for (const share of [0, 0.01, 0.3, 0.97, 1]) {
    const marker = paintSealedMarch(inks(), bentMarch, { share }), p = PAINT.marchPoint({ hexes: bentMarch, share });
    assert.ok(near(p.x, marker.x) && near(p.y, marker.y), `share ${share}: where the map's marker stands`);
  }
  const end = PAINT.marchPoint({ hexes: AWAITS.hexes, share: 1 }), [aw] = lines([AWAITS], OPEN);
  // (arrived: over the end of its ribbon as it stood on the road — the same line, yielding as far. 2026-12-06: until
  // then only its words and the point it is tied to were asked)
  assert.deepEqual([aw.id, aw.text, aw.anchor, aw.x, aw.y < end.y, aw.place, aw.yields, aw.gap, aw.reach], [AWAITS.id, '騎兵 120', { x: end.x, y: end.y }, end.x, true, 'above', true, PAINT.MARCH_TAG_OVER, PAINT.MARCH_TAG_REACH]);
  assert.equal(lines([{ ...AWAITS, troops: 0 }], OPEN)[0].text, '騎兵');
  assert.deepEqual([lines([{ ...MARCH, own: false, faction: 2 }], OPEN), lines([{ ...AWAITS, own: false, faction: 2 }], OPEN)], [[], []]);
  // ---- the order: the threat first, then the lines never left out (the building's; the reserve's from close), then
  // the ones that yield, each in the cast's order — whatever that is
  const cast = [BUILD, NEXT, AFTER, YARD, THREAT, CART, MARCH], ids = (list, zoom) => PAINT.tagsOf(list, { tiles: [HERO], zoom, bell: 43 }).map(t => t.id);
  assert.deepEqual(ids(cast, OPEN), [THREAT.id, BUILD.id, YARD.id, CART.id, MARCH.id]);
  assert.deepEqual(ids(cast, CLOSE), [THREAT.id, BUILD.id, YARD.id, NEXT.id, CART.id, MARCH.id]);
  assert.deepEqual(ids([...cast].reverse(), OPEN), [THREAT.id, BUILD.id, MARCH.id, CART.id, YARD.id]);
  assert.deepEqual(ids([...cast].reverse(), CLOSE), [THREAT.id, YARD.id, BUILD.id, MARCH.id, CART.id, NEXT.id]);
  // ---- none of them from farther out than a hex radius of 34 screen px; from there, the same as from the opening view
  const NAMED = PEOPLE_FULL_R / RADIUS;
  assert.deepEqual(ids(cast, NAMED * 0.999), []);
  assert.deepEqual(ids(cast, NAMED), ids(cast, OPEN));
  // (nor the lines of two kinds the cast above does not hold: the forge's — a cold one, whose line is said from the
  // opening view — and that of an arrived march that waits for its seal. Unit 5's third review, 2026-12-09: since the
  // mending of its second review a line short of 34 px is let through by its kind, and a living map that let either
  // of these two through with the reserve's passed every test)
  const FORGE = { id: 'workshop:0,0,0', kind: 'workshop', own: true, faction: 0, place: at(MINE), copies: 2, bps: 0, state: 'cold', lacking: ['Ore'], perHour: 0, dormant: false };
  assert.deepEqual([NAMED * 0.999, NAMED].map(zoom => ids([FORGE, AWAITS], zoom)), [[], [FORGE.id, AWAITS.id]]);
  // (but the reserve's line where no figure of it stands — the land round the village's front closed, a character
  // over the gateway —: from as far out as the figures are drawn, 22 px, the one line said; short of that, none. Unit
  // 5's second review: short of 34 px nothing of such a reserve was on the board)
  const shutHero = [HERO, ...[[-1, 1], [0, 1], [-1, 0], [1, 0]].map(([q, r]) => ({ q, r, ...project(q, r), name: 'water', lv: L2 }))], gw = gateOf(HERO);
  const overGate = [{ x: gw.x, y: gw.y + RADIUS * 0.04 * villagePlace(HERO).scale + 1, kind: 'character', hosts: [], character: { share: 1, own: true } }];
  const loneIds = zoom => PAINT.tagsOf(cast, { tiles: shutHero, zoom, bell: 43, tokens: overGate }).map(t => t.id);
  assert.deepEqual([NAMED * 0.999, PEOPLE_MIN_R / RADIUS, (PEOPLE_MIN_R - 0.1) / RADIUS].map(loneIds), [[YARD.id], [YARD.id], []]);
});
