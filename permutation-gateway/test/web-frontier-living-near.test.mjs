// The near painters of the living map beside a village (permutation-server/web/frontier/living/paint.mjs): the worker at
// a scaffold, the reserve before the gate, a caravan and its driver on its road, a threat at the gates — whether each is
// shown, whose it is and where it stands — and the lines said of them. What web-frontier-living-opening.test.mjs holds
// of the same painters is not held again here: every figure's box, the seals' lines and boxes, the line under the
// viewer's own host that waits, and the order of the lines of those kinds. The rules held here:
//   - another nation's building going up is shown — its worker, his box and its line — only where the viewer sees
//     that village, asked as the map's own idle life asks it (fx/idle.mjs: the survey's level 3 and no cloud, no
//     "unopened", no "distant"; a tile that says nothing of the fog is seen); the viewer's own whatever the fog;
//   - whose a figure is: the worker and the reserve are of the nation the viewer's own record names, else of the
//     village's owner — another nation's worker is of the village's owner whatever its record says —; the driver of
//     a caravan is of the caravan's nation; a figure of no nation is not painted (a cart of none is, without him);
//   - where they stand: the worker beside his scaffold, on its outer side, nearer it than any other scaffold of the
//     village, turned to it and a little in front of it; the reserve in a level row to the left of the gate road and in
//     front of the gate, the largest kind nearest the road (of equals, the first unit), a step nearer the viewer only
//     for a host of the village's own that stands at the row's head; a caravan's road begins and ends before the gate
//     of a village at either end, and runs through the middle of every other tile; the driver walks a step behind his
//     cart, on the side it comes from; each figure is as large as the map's crowds are at that zoom;
//   - the lines: a building's name and the turn it is done in, over the ring over its scaffold (in that turn itself,
//     and where the turn now is not known, the time left); the item next in the queue under its staked plot, from close
//     only — the one after it never, one with no name never —; the reserve's whole count under the middle of its row,
//     each kind from close; a threat's 来襲の恐れ, who and how many, beside the largest host that threatens and beyond
//     its warning sign (else on that host's other side, else under the gate; with no host on the board, under the
//     gate); a caravan's load, where it goes and when, over the cart — the word for what it is from close only —; who
//     marches, over the viewer's own column and at the end of its ribbon once it has arrived, never another nation's.
//     A threat's line stands first; the building's, and the reserve's from close, are never left out; the rest yield.
//     None of them is said from farther out than a hex radius of 34 screen px;
//   - a figure is asked of the tilt where it stands, once (map.standAt, before it is painted): nothing is painted from
//     farther out than a hex radius of 22 screen px, nor out of the picture; on the ground, the yard under the reserve
//     is painted and not counted, a threat is counted once whether or not a host of it is in the picture, a caravan's
//     road is counted with its steps and its turns.
// (Node has no images: no sheet of the miniatures is ever at hand here, and a figure asked of the tilt is one the painter
// set out to draw. The file reads living/paint.mjs, whose imports reach modules that name key APIs — map/tilt.mjs,
// fx/rand.mjs, and the vendored curves the page's seal.mjs loads on demand —: where the key-free CI job leaves it out —
// scripts/ci/node-key-tests.txt lists it —, run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-near.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS, project } from '../../permutation-server/web/map.mjs';
import { scaffoldAt, villageName } from '../../permutation-server/web/frontier/map/plates.mjs';
import { FOG_OF_LEVEL, L3 } from '../../permutation-server/web/frontier/map/survey.mjs';
import { PEOPLE_FULL_R, PEOPLE_MIN_R, zoomBoost } from '../../permutation-server/web/frontier/people/crowds.mjs';
import { pointOn } from '../../permutation-server/web/frontier/living/carts.mjs';
import { gateOf } from '../../permutation-server/web/frontier/living/moments.mjs';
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
/** The viewer's own caravan, from its village to the storehouse, half way along its first step. */
const CART = Object.freeze({ id: 'cart:9:1', kind: 'cart', own: true, faction: 0, cargo: [0, 0, 200, 0], hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }], k: 0, f: 0.5, marks: [], arriveBell: 47, to: { kind: 'vault' } });
/** Two hosts of nations at war by the viewer's own village, the larger listed second. */
const THREAT = Object.freeze({ id: 'threat:0,0,0', kind: 'threat', own: true, faction: 0, place: at(MINE), factions: [2, 3], troops: 1000, at: [{ x: -70, y: 80, faction: 3, troops: 100 }, { x: 60, y: 30, faction: 2, troops: 900 }] });
/** The viewer's own march on the road, and one that has arrived and is still sealed. */
const MARCH = Object.freeze({ id: 'march:77', kind: 'march', own: true, faction: 0, unit: 0, troops: 300, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], share: 0.5, departBell: 45, arriveBell: 47 });
const AWAITS = Object.freeze({ id: 'await:78', kind: 'await', own: true, faction: 0, unit: 2, troops: 120, hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], place: at(MINE), arriveBell: 46 });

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
});

test('on the ground: the yard under the reserve is painted and not counted; a threat is counted once, whether or not a host of it is in the picture; a caravan\'s road is counted with its steps and the turns marked on it', () => {
  const ground = (cast, tiles = [MINE], view = { x: 150, y: 0 }) => { const drawn = [], g = recorder(); const n = PAINT.paintGroundMarks(g, stOf(tiles, { view }), cast, { drawn }); return { n, drawn, calls: g.calls.length }; };
  const yard = ground([YARD]);
  assert.deepEqual([yard.n, yard.drawn, yard.calls > 0, ground([YARD], []).calls], [0, [], true, 0]);
  assert.deepEqual(ground([THREAT]).drawn, [{ id: THREAT.id, part: 'threat', hosts: 2, troops: 1000 }]);
  const gone = ground([THREAT], [MINE], { x: 9000, y: 9000 });
  assert.deepEqual([gone.n, gone.drawn.length, gone.calls], [1, 1, 0]);
  const marked = { ...CART, marks: [{ bell: 44, k: 0, f: 0.7 }, { bell: 45, k: 1, f: 0.4 }] };
  assert.deepEqual([ground([marked]).n, ground([marked]).drawn], [1, [{ id: CART.id, part: 'road', steps: 2, turns: 2 }]]);
  assert.deepEqual(ground([{ ...CART, hexes: [{ q: 0, r: 0 }] }]), { n: 0, drawn: [], calls: 0 });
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
  const [lone] = lines([{ ...THREAT, at: [] }], OPEN);
  assert.deepEqual([lone.x, lone.y > gate.y, lone.place, lone.anchor, 'alts' in lone, lone.stay], [gate.x, true, 'below', { x: MINE.x, y: MINE.y }, false, true]);
  assert.deepEqual(PAINT.tagsOf([THREAT], { tiles: [], zoom: OPEN }), [], 'none for a village the board does not have');
  // ---- a caravan: over the cart, for the cart; it yields. Its load (what it carries most of, the first of equals),
  // where it goes — a village by its name, a storehouse as one — and when; the word for what it is from close only, or
  // where there is nothing else to say
  const c = pointOn(PAINT.cartRoute(CART, [MINE]), CART), [far] = lines([CART], OPEN), [nigh] = lines([CART], CLOSE);
  assert.deepEqual([far.text, nigh.text], ['石材 200 → 貯蔵庫 · ターン 47 に到着', '隊商 · 石材 200 → 貯蔵庫 · ターン 47 に到着']);
  for (const t of [far, nigh]) assert.ok(t.x === c.x && t.y < c.y && t.anchor.x === c.x && t.anchor.y === c.y && t.place === 'above' && t.yields === true);
  const named = villageName({ p: 0, q: 0, site: 0 });
  assert.ok(named.length > 0);
  assert.deepEqual([
    PAINT.cartText({ cargo: [0, 300, 300, 0], to: { kind: 'village', p: 0, q: 0, site: 0 }, arriveBell: 47 }, { named: false }),
    PAINT.cartText({ cargo: [0, 0, 0, 0], to: { kind: 'village' }, arriveBell: 47 }, { named: false }),
    PAINT.cartText({ cargo: [0, 0, 0, 0], arriveBell: 47 }, { named: false }),
    PAINT.cartText({ cargo: [] }, { named: false }),
  ], [`木材 300 → ${named} · ターン 47 に到着`, '→ 村 · ターン 47 に到着', 'ターン 47 に到着', '隊商']);
  // ---- who marches: over the viewer's own column — 「槍兵 300」, the unit's name alone where no count is said —, and,
  // once it has arrived and is still sealed, over the end of its ribbon; never another nation's
  const col = PAINT.marchPoint(MARCH), [m] = lines([MARCH], OPEN);
  assert.deepEqual([m.text, m.anchor, m.x, m.y < col.y, m.place, m.yields, m.gap, m.reach], ['槍兵 300', { x: col.x, y: col.y }, col.x, true, 'above', true, PAINT.MARCH_TAG_OVER, PAINT.MARCH_TAG_REACH]);
  assert.equal(lines([{ ...MARCH, troops: 0 }], OPEN)[0].text, '槍兵');
  const end = PAINT.marchPoint({ hexes: AWAITS.hexes, share: 1 }), [aw] = lines([AWAITS], OPEN);
  assert.deepEqual([aw.text, aw.anchor], ['騎兵 120', { x: end.x, y: end.y }]);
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
});
