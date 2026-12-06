// The living map's forge (permutation-server/web/frontier/living/forge.mjs), as living/paint.mjs paints it among the
// figures (paintStanding) and tells it on the label canvas (tagsOf, workshopText). What it says is the state of the
// viewer's own workshops as living/workshop.mjs reads it from the Holding — 'full'; 'short', running at a share of
// full speed given in basis points; 'cold' — and nothing else: the plan's first rule, that what moves on the map is a
// fact on record, here no fire, smoke or spark that says the workshops make what they do not. Held here:
//   - cold: nothing burns, smokes or throws a spark, at either motion level, at any moment and whatever else the
//     actor carries (a share, a rate); the hearth's door is painted dark, over the map's own picture where that
//     picture has it, and a red sign stands over the forge; its line says which input it has none of and that it
//     has stopped, names no rate, is said from the distance the page opens at and never gives way, edged in red;
//   - short: a fire lower than the full fire and smoke thinner, both growing with the share; no spark at any moment;
//     a dull red door; an amber sign; its line says which input it is short of and how fast it still runs, in amber;
//   - full: a white-hot door, ten puffs of smoke, sparks that fly from the hammer's blows — a little after a blow
//     every spark of it is in the air, just before the next none —; no sign; its line says what it makes an hour,
//     and only from close (its fire says that much from afar);
//   - a state that is none of the three burns nothing;
//   - with motion reduced nothing flies and the picture stands still: the same at every moment, in every state;
//   - the forge is painted where the map's own picture has it (map/village.mjs workshopSpots — also where the living
//     map moves it, FORGE_PLACE), mirrored as that picture is, at every tier (a tile that carries none as tier 0, as
//     the map draws it) — its fire in the hearth's door, a path of its own —, and
//     stands upright under the tilt about the village's middle, as that picture does; among the figures, on the
//     viewer's own village only (its larger picture, the one that shows what a village has built), and only in the
//     picture; its line stands a little under the forge's foot, tied to the village's middle — under the tilt, where
//     the tilt stands that point, asked about the forge's middle as the forge itself is —;
//   - it gives the context it is handed back as it found it: every `save` has its `restore`, and nothing is set,
//     moved or turned of the context outside them — in every state, at both motion levels, under the tilt or not;
//     and it begins its own path, whatever path an earlier painter left (a path is no part of what `save` and
//     `restore` keep): over such a path it draws what it draws on a fresh canvas — and so does its sign alone, as a
//     threat's sign is drawn; each of its shapes is on a fresh path of its own and painted (2026-12-06: a later fresh
//     path, or a fill, taken out — of the halo, a spark, the smoke — was noticed by no test: the shape painted before
//     was painted again, or the smoke and the sparks the forge counts were not painted at all); it paints no path with
//     no shape on it (2026-12-06: the arc of the light it throws, of the halo, of a spark, of the smoke's root, of a
//     puff or of its shade, or of the dot of its sign's mark, taken out was noticed by no test: the fill after it
//     painted nothing — the sparks and the smoke the forge counts not drawn at all), nor fills one with nothing
//     inside it (2026-12-06: a corner of its sign's triangle taken out, or two of its corners set on one, was
//     noticed by no test: the triangle was then a line, and the red or the amber it is filled with filled
//     nothing); and it hands the canvas only what a browser takes — finite numbers, no negative radius or dash,
//     colours a browser reads, gradient stops at 0…1 — (2026-12-06: smoke at no point — its drift taken out of
//     the table, or a puff's course outside 0…1 —, a puff of a negative size, a fire or a halo that flickers to no
//     number, and stops of its light and its smoke set past 1 were noticed by no test);
//   - in English the lines say the same (three of the entries unit 3c adds to the English dictionary).
// (The file reads living/paint.mjs, whose imports reach the page's wallet modules. The key-free CI job,
// scripts/ci/node-keyfree.sh, runs it with its guard where scripts/ci/node-key-reviewed.txt has a row for it, and
// leaves it out where scripts/ci/node-key-tests.txt lists it instead; alone, run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-forge.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS } from '../../permutation-server/web/map.mjs';
import { lang, setLang } from '../../permutation-server/web/lang.mjs';
import { setS1 } from '../../permutation-server/web/frontier/fs1.mjs';
import { villagePlace } from '../../permutation-server/web/frontier/map/plates.mjs';
import { setWorkshopPlace, workshopSpots } from '../../permutation-server/web/frontier/map/village.mjs';
import { PEOPLE_FULL_R } from '../../permutation-server/web/frontier/people/crowds.mjs';
import { FORGE, FORGE_PLACE, FORGE_WARN, HAMMER_BEAT, forgeAt, forgeLook, hammerPhase, paintForge, warnSign } from '../../permutation-server/web/frontier/living/forge.mjs';
import { DETAIL_R, paintStanding, tagsOf, workshopText } from '../../permutation-server/web/frontier/living/paint.mjs';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
/** The zoom the page opens at (map/fmap.mjs HOME_ZOOM, a number held here: that module is not read). */
const OPENS = 1.15;
/** A zoom close enough for the lesser lines (living/paint.mjs DETAIL_R). */
const CLOSE = (DETAIL_R / RADIUS) * 1.05;

/**
 * Two villages of the viewer's own, drawn as its larger picture (`hero`); the map's picture of the second is mirrored
 * (map/sprites.mjs draws a village with `variant` (q·7 + r·13) & 1, a number held here).
 */
const HOME = Object.freeze({ x: 520, y: 340, q: 2, r: 0, tier: 2, hero: true, p: 1, pq: 0, site: 4, idx: 7, state: 1, owner: 1 });
const MIRRORED = Object.freeze({ x: -260, y: 90, q: 2, r: -1, tier: 1, hero: true, p: 1, pq: 0, site: 5, idx: 8, state: 1, owner: 1 });
const flipOf = u => ((u.q * 7 + u.r * 13) & 1 ? -1 : 1);
/** More places for the mirror: odd columns of both signs, rows of both signs (by the rule above, (3,0) and (-1,2) mirrored, (3,1) and (-3,-1) not). */
const PLACES = Object.freeze([HOME, MIRRORED, { ...HOME, q: 3, r: 0 }, { ...HOME, q: 3, r: 1 }, { ...HOME, q: -1, r: 2 }, { ...HOME, q: -3, r: -1 }]);
/** The workshops of HOME as living/actors.mjs makes their actor (from living/workshop.mjs workshopAt). */
const workshop = (state, more = {}) => ({
  id: 'workshop:1,0,4', kind: 'workshop', own: true, faction: 1, place: { p: 1, q: 0, site: 4, tile: 7 },
  copies: 2, bps: state === 'full' ? 10000 : state === 'short' ? 4200 : 0, state, lacking: state === 'full' ? [] : ['Ore'],
  perHour: state === 'full' ? 12500 : state === 'short' ? 5250 : 0, dormant: false, ...more,
});

/**
 * A context that keeps what is painted: every call by name with what it was made with, in order, with what was set
 * between them (`calls`); every `fill` and `stroke` with the calls of the path it painted and the paint set at that
 * moment (`inked`: a colour, or `gradient N`, the Nth gradient made); every gradient made, with its stops
 * (`gradients`). Whatever else is asked of it is a call, kept when it is made. `left`: a path an earlier painter of
 * the canvas left, as calls (a path is no part of what `save` and `restore` keep).
 */
function recorder(left = []) {
  const calls = [], inked = [], gradients = [], stack = [];
  let s = { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, lineJoin: 'miter', lineCap: 'butt' }, path = [...left];
  const paint = v => (v && typeof v === 'object' ? `gradient ${gradients.indexOf(v)}` : v);
  const own = {
    calls, inked, gradients,
    save() { calls.push({ op: 'save' }); stack.push({ ...s }); },
    restore() { calls.push({ op: 'restore' }); if (stack.length) s = stack.pop(); },
    beginPath() { calls.push({ op: 'beginPath' }); path = []; },
    createRadialGradient(...a) { const g = { a, stops: [], addColorStop(at, colour) { this.stops.push([at, colour]); } }; gradients.push(g); calls.push({ op: 'createRadialGradient', a }); return g; },
    fill() { const c = { op: 'fill', path: [...path], paint: paint(s.fillStyle), alpha: s.globalAlpha }; calls.push(c); inked.push(c); },
    stroke() { const c = { op: 'stroke', path: [...path], paint: paint(s.strokeStyle), width: s.lineWidth, alpha: s.globalAlpha }; calls.push(c); inked.push(c); },
  };
  const handed = k => (...a) => { const c = { op: k, a }; calls.push(c); path.push(c); };
  return new Proxy({}, {
    get(_, k) {
      if (Object.hasOwn(own, k)) return own[k];
      if (Object.hasOwn(s, k)) return s[k];
      return typeof k === 'string' ? handed(k) : undefined;
    },
    set(_, k, v) { s[k] = v; calls.push({ op: `=${String(k)}`, v: paint(v) }); return true; },
  });
}
/** A path an earlier painter of the canvas left, far across the picture and beyond it (`recorder(LEFT)`). */
const LEFT = Object.freeze([{ op: 'moveTo', a: [-4000, -3000] }, { op: 'lineTo', a: [5200, 4100] }]);
/** Which numbers of a call of the canvas are radii, by the call's name: a browser throws at a negative one. */
const RADII = Object.freeze({ arc: [2], arcTo: [4], ellipse: [2, 3], createRadialGradient: [2, 5] });
/** A colour that names a number that is not one: a browser keeps the paint it had, and throws at a gradient stop in it. */
const BAD_COLOUR = /NaN|Infinity|undefined/;
/**
 * Whether a browser takes all that recorder `g` was handed: every number finite — a point, a size, a turn, a
 * transform's, a dash's, a width or an alpha set (a browser draws nothing of such a path, takes no such transform,
 * width, alpha or dash, and throws at such a gradient) —, no negative radius or dash (a browser throws at the radius,
 * and takes no such dash), no colour set that names a number that is not one, and each gradient's stops at 0…1 in
 * colours a browser reads (it throws at another). A forge that throws stops the figures' painter for the frame
 * (fx/engine.mjs runPainters). This recorder takes any of them.
 */
const drawable = g => g.calls.every(c => {
  const nums = [...(c.a ?? []).flatMap(x => (Array.isArray(x) ? x : [x])), c.v].filter(x => typeof x === 'number');
  return nums.every(Number.isFinite) && !(RADII[c.op] ?? []).some(i => c.a[i] < 0) && !(c.op === 'setLineDash' && nums.some(x => x < 0)) && !(typeof c.v === 'string' && BAD_COLOUR.test(c.v));
}) && g.gradients.every(x => x.stops.every(([at, colour]) => Number.isFinite(at) && at >= 0 && at <= 1 && !BAD_COLOUR.test(String(colour))));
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
/**
 * What is wrong with the shapes recorder `g` was handed, or null when nothing is: a shape added to a path already
 * painted (no fresh path was begun: the next fill or stroke paints what was painted again, in its own paint), a
 * shape built and never painted (its fill or its stroke left out) before a fresh path is begun or the calls end, a
 * fill, a stroke or a clip of a path with no shape on it (a shape's own call left out — its arc, a line of it —: a
 * browser paints nothing there), or a fill or a clip of a path with nothing inside it (a point of a shape left out,
 * or two set on one: its lines then run along one line, and a browser fills nothing there). A browser takes all
 * four, and draws what was not meant; so does this recorder.
 */
const pathFault = g => {
  // (the path being built — `trace` —, whether anything is on it yet, and whether it was painted since it was begun)
  let built = false, path = trace(), painted = false;
  for (const [i, c] of g.calls.entries()) {
    if (c.op === 'beginPath') {
      if (built && !painted) return `call ${i}: the shape built before it was never painted`;
      built = painted = false;
      path = trace();
    } else if (BUILDS.has(c.op)) {
      if (painted) return `call ${i}, ${c.op}: added to a shape already painted`;
      built = true;
      path.add(c.op, c.a ?? []);
    } else if (PAINTS.has(c.op)) {
      if (!path.shape) return `call ${i}, ${c.op}: a path with no shape on it is painted`;
      if (c.op !== 'stroke' && !path.inside()) return `call ${i}, ${c.op}: a path with nothing inside it is filled`;
      painted = true;
    }
  }
  return built && !painted ? 'the last shape built was never painted' : null;
};
/** The paints of a picture's fills, in order. */
const fills = g => g.inked.filter(i => i.op === 'fill').map(i => i.paint);
const starts = (list, head) => list.some(p => typeof p === 'string' && p.startsWith(head));
/** The fill of a picture whose paint begins with `head` is the hearth's door of village `u`: its four corners, closed. */
function doorIs(g, head, u, at) {
  const f = g.inked.filter(i => i.op === 'fill' && typeof i.paint === 'string' && i.paint.startsWith(head));
  assert.equal(f.length, 1, `one door: ${at}`);
  assert.deepEqual(f[0].path.map(c => c.op), ['moveTo', 'lineTo', 'lineTo', 'lineTo', 'closePath'], at);
  const door = forgeAt(u).door;
  f[0].path.slice(0, 4).forEach((c, i) => assert.ok(near(c.a[0], door[i].x) && near(c.a[1], door[i].y), `door corner ${i}: ${at}`));
}
/**
 * That a picture gave its context back as it found it: every `save` has its `restore` (and no `restore` comes before
 * its `save`), and nothing is set, moved, turned or clipped of the context but between them.
 */
const KEPT = Object.freeze(['translate', 'scale', 'rotate', 'transform', 'setTransform', 'resetTransform', 'clip', 'setLineDash']);
function givenBack(g, at) {
  let depth = 0;
  for (const c of g.calls) {
    if (c.op === 'save') depth++;
    else if (c.op === 'restore') { depth--; assert.ok(depth >= 0, `a restore with no save: ${at}`); }
    else if (c.op.startsWith('=') || KEPT.includes(c.op)) assert.ok(depth > 0, `${c.op} outside a save: ${at}`);
  }
  assert.equal(depth, 0, `every save has its restore: ${at}`);
}
/** Where in a picture's calls the `restore` stands that answers its first call, a `save` (−1: none does). */
function answered(g) {
  let depth = 0;
  for (let i = 0; i < g.calls.length; i++) {
    if (g.calls[i].op === 'save') depth++;
    else if (g.calls[i].op === 'restore' && --depth === 0) return i;
  }
  return -1;
}
/** The door's paint: dark when cold, a dull red when the fire is low, white-hot at full speed. */
const DARK = '#2a2521', DULL = 'rgba(204,78,30,', HOT = 'rgba(255,240,186,';
/** The painter state of the effects engine at the default view over HOME. */
const st = (more = {}) => ({ t: 0.7, zoom: OPENS, px: 1 / OPENS, tiles: [HOME, MIRRORED], mode: 'full', view: { x: HOME.x, y: HOME.y }, size: { width: 1440, height: 900 }, ...more });

test('forgeLook: the full and the cold look are its table\'s; any other state is cold; a short fire grows with its share and stays below the full one, and its smoke is seen and thinner', () => {
  assert.equal(forgeLook({ state: 'full' }), FORGE.full);
  assert.equal(forgeLook({ state: 'cold' }), FORGE.cold);
  for (const k of ['fire', 'sparks', 'puffs', 'pace', 'rise', 'drift', 'r0', 'r1', 'dense']) assert.equal(FORGE.cold[k], 0, k);
  for (const a of [null, undefined, {}, { state: 'idle' }, { state: 'FULL' }, { state: '' }]) assert.equal(forgeLook(a), FORGE.cold, JSON.stringify(a));
  // (cold is cold, whatever share or rate the actor carries besides)
  assert.equal(forgeLook({ state: 'cold', bps: 10000, perHour: 12500 }), FORGE.cold);
  let last = null;
  for (const bps of [1, 100, 2500, 4200, 5000, 7500, 9999, 10000]) {
    const l = forgeLook({ state: 'short', bps });
    assert.equal(l.sparks, 0, `no spark at ${bps}`);
    assert.ok(l.fire > 0 && l.fire < FORGE.full.fire, `fire at ${bps}`);
    assert.ok(l.puffs >= 2 && l.puffs < FORGE.full.puffs, `puffs at ${bps}`);
    // (its smoke is seen, and thinner: puffs of a size, smaller than the full forge's — 2026-12-06: until then a short
    // forge whose puffs had no size, which reads as no smoke at all, passed)
    for (const k of ['pace', 'rise', 'dense', 'r0', 'r1']) assert.ok(l[k] > 0 && l[k] < FORGE.full[k], `${k} at ${bps}`);
    if (last) {
      for (const k of ['fire', 'pace', 'rise', 'dense']) assert.ok(l[k] > last[k], `${k} grows with the share (${bps})`);
      assert.ok(l.puffs >= last.puffs, `puffs grow with the share (${bps})`);
    }
    last = l;
  }
  // (a share outside 0..10000 is held to it)
  assert.deepEqual(forgeLook({ state: 'short', bps: 20000 }), forgeLook({ state: 'short', bps: 10000 }));
  assert.deepEqual(forgeLook({ state: 'short', bps: -40 }), forgeLook({ state: 'short', bps: 0 }));
  assert.deepEqual(forgeLook({ state: 'short' }), forgeLook({ state: 'short', bps: 0 }));
});

test('a cold forge: its door dark where the map\'s picture has it, a red sign, and nothing that burns, smokes or flies — at either motion level, at any moment', () => {
  for (const u of [HOME, MIRRORED]) for (const mode of ['full', 'reduced']) for (const t of [0, 0.31, 1.2, 4.75]) {
    for (const a of [workshop('cold'), workshop('cold', { bps: 10000, perHour: 12500, lacking: [] })]) {
      const g = recorder(), at = `${u.q},${u.r} ${mode} t=${t} bps=${a.bps}`;
      // (a path left open by what was painted before it: the door is a path of its own all the same)
      g.moveTo(-7, -7); g.lineTo(-9, -9);
      const out = paintForge(g, { t, mode }, a, u);
      assert.deepEqual(out, { fire: false, sparks: 0, puffs: 0, warn: 'cold' }, at);
      assert.equal(g.gradients.length, 0, `no glow, no smoke: ${at}`);
      const f = g.inked.filter(i => i.op === 'fill');
      assert.deepEqual(f.map(i => i.paint), [DARK, FORGE_WARN.cold, '#1c150c'], `the dark door, the sign and the mark on it: ${at}`);
      doorIs(g, DARK, u, at);
    }
  }
});

test('a short forge: a low fire and a dull red door, puffs that grow with its share, an amber sign, and never a spark', () => {
  for (const bps of [600, 4200, 9000]) {
    const a = workshop('short', { bps }), look = forgeLook(a);
    for (const mode of ['full', 'reduced']) for (let i = 0; i < 52; i++) {
      const t = i * 0.05, g = recorder(), out = paintForge(g, { t, mode }, a, HOME), at = `${bps} ${mode} t=${t.toFixed(2)}`;
      assert.deepEqual(out, { fire: true, sparks: 0, puffs: look.puffs, warn: 'short' }, at);
      const f = fills(g);
      doorIs(g, DULL, HOME, `a dull red door: ${at}`);
      assert.ok(!starts(f, HOT) && !f.includes(DARK), `neither white-hot nor dark: ${at}`);
      assert.equal(f.filter(p => p === FORGE_WARN.short).length, 1, `one amber sign: ${at}`);
      assert.ok(!f.includes(FORGE_WARN.cold), at);
    }
  }
  const puffs = bps => paintForge(recorder(), { t: 1, mode: 'full' }, workshop('short', { bps }), HOME).puffs;
  assert.ok(puffs(600) < puffs(9000), 'the shorter it runs, the fewer its puffs');
});

test('a forge at full speed: a white-hot door, its ten puffs, sparks that fly from the hammer\'s blows (a little after a blow all of them, just before the next none), no sign', () => {
  const a = workshop('full');
  let sparks = 0, without = 0;
  for (let i = 0; i < 125; i++) {
    const t = i * 0.02, g = recorder(), out = paintForge(g, { t, mode: 'full' }, a, MIRRORED), at = `t=${t.toFixed(2)}`;
    assert.equal(out.fire, true, at);
    assert.equal(out.warn, null, at);
    assert.equal(out.puffs, FORGE.full.puffs, at);
    assert.ok(out.sparks >= 0 && out.sparks <= FORGE.full.sparks, at);
    sparks += out.sparks;
    if (!out.sparks) without++;
    const f = fills(g);
    doorIs(g, HOT, MIRRORED, `white-hot: ${at}`);
    assert.ok(!f.includes(FORGE_WARN.short) && !f.includes(FORGE_WARN.cold) && !f.includes(DARK), `no sign, no dark door: ${at}`);
  }
  assert.ok(sparks > 0, 'sparks fly');
  assert.ok(without > 0, 'and not at every moment: at the blows');
  // (2026-12-06: they fly FROM a blow. Until then this test asked only that some moments have sparks and some do not;
  // the rewriting tool turned the forge's choice of which sparks are in the air — it then threw them just before a
  // blow and none after it — and let them fly on past their fall, with no check here seeing it. `beat`: how far the
  // hammer is from its last blow to its next, 0..1, as the forge counts it)
  const when = beat => ((((beat - hammerPhase(0, MIRRORED)) % 1) + 1) % 1) / HAMMER_BEAT;
  assert.equal(paintForge(recorder(), { t: when(0.3), mode: 'full' }, a, MIRRORED).sparks, FORGE.full.sparks, 'a little after a blow: every spark of it in the air');
  assert.equal(paintForge(recorder(), { t: when(0.99), mode: 'full' }, a, MIRRORED).sparks, 0, 'just before the next blow: none');
});

test('with motion reduced nothing flies from a forge and its picture stands still — the same at every moment, in every state; with things moving it does not', () => {
  for (const a of [workshop('full'), workshop('short', { bps: 4200 }), workshop('cold')]) {
    const pic = (t, mode = 'reduced') => { const g = recorder(), out = paintForge(g, { t, mode }, a, HOME); return { out, calls: g.calls, stops: g.gradients.map(x => x.stops) }; };
    const first = pic(0);
    assert.equal(first.out.sparks, 0, a.state);
    for (const t of [0.37, 1.1, 2.9, 61.4]) assert.deepEqual(pic(t), first, `${a.state} at ${t}`);
    assert.notDeepEqual(pic(0.37, 'full').calls, pic(0, 'full').calls, `${a.state}: with things moving the picture moves`);
  }
});

test('the forge is painted where the map\'s own picture has it — mirrored as that picture is, at every tier, and where the living map moves it', () => {
  try {
    for (const place of [null, FORGE_PLACE]) {
      setWorkshopPlace(place);
      for (const base of [...PLACES, { ...HOME, hero: false }]) for (const tier of [0, 1, 2, 3]) {
        const u = { ...base, tier }, f = forgeAt(u), S = workshopSpots(tier), pl = villagePlace(u), U = RADIUS * pl.scale;
        const cx = u.x + pl.x, cy = u.y + pl.y, flip = flipOf(u), on = ([x, y]) => ({ x: cx + flip * x * U, y: cy + y * U });
        const at = `${place ? 'moved' : 'among the annexes'} ${u.q},${u.r} hero ${u.hero} tier ${tier}`;
        const same = (p, q, what) => assert.ok(near(p.x, q.x) && near(p.y, q.y), `${what}: ${at}`);
        assert.equal(f.flip, flip, at);
        same({ x: f.cx, y: f.cy }, { x: cx, y: cy }, 'the picture\'s middle');
        assert.ok(near(f.U, U), `the picture's size: ${at}`);
        same(f.chimney, on(S.chimney), 'chimney');
        same(f.foot, on(S.foot), 'foot');
        S.door.forEach((d, i) => same(f.door[i], on(d), `door ${i}`));
        same(f.mouth, { x: f.door.reduce((s, p) => s + p.x, 0) / 4, y: f.door.reduce((s, p) => s + p.y, 0) / 4 }, 'mouth');
      }
    }
    setWorkshopPlace(null);
    // (a tile that carries no tier is drawn by the map as tier 0 — map/sprites.mjs, `t.tier ?? 0` — and so is its forge)
    assert.deepEqual(forgeAt({ ...HOME, tier: undefined }), forgeAt({ ...HOME, tier: 0 }), 'no tier: as the map draws it');
    assert.notDeepEqual(forgeAt({ ...HOME, tier: 0 }), forgeAt({ ...HOME, tier: 1 }), 'and the tiers differ');
    const a0 = forgeAt(HOME).foot;
    setWorkshopPlace(FORGE_PLACE);
    const a1 = forgeAt(HOME).foot;
    assert.ok(Math.hypot(a1.x - a0.x, a1.y - a0.y) > RADIUS * 0.1, 'moved, it stands elsewhere');
  } finally {
    setWorkshopPlace(null);
  }
});

test('a forge gives the context it is handed back as it found it, begins a fresh path for each shape it draws, paints each shape it builds and no path with no shape on it, fills no path with nothing inside it, and hands the canvas only what a browser takes, in every state, at both motion levels, tilted or not; under the tilt it stands upright about the village\'s middle, as the map\'s picture does', () => {
  // (2026-12-06: a path is no part of what save and restore keep, and a forge is painted among the figures, after
  // whatever was painted before it. The rewriting tool took away the fresh path of the light a burning forge throws
  // on the ground — the first thing it draws — and that of its sign, which is also the sign of a threat and can be the
  // first thing drawn among the figures, with no check seeing it: each then inked over again, in its own colours,
  // whatever path an earlier painter had left. Now each is drawn over such a path too, and must draw there what it
  // draws on a fresh canvas. It also took the drift out of the full and the short look of the table, FORGE, with no
  // check seeing it: each puff of smoke then stood at a point that is not a number, a browser throws at the gradient
  // made there, and the recorder took it. Now all a forge hands the canvas must be what a browser takes. And it took
  // away a later fresh path — of the halo at the hearth's mouth, of a spark, of the smoke's root, of a puff or of its
  // shade, of the dot of the sign —, or the fill of the light, the halo, a spark, the root, a puff or its shade, with
  // no check seeing it: the shape painted before was then painted again in the next one's paint, or the shape was
  // not painted at all while the forge still counted its puffs and its sparks. Now each shape must be on a fresh path
  // of its own and painted. And it took away the arc of the light, of the halo, of a spark, of the root, of a puff or
  // of its shade, or of the sign's dot, with no check seeing it: the path was then empty, and the fill after it
  // painted nothing — the sparks and the smoke the forge counts were not drawn. Now no path with no shape on it may be
  // painted. And it took a corner of the sign's triangle away — its first point, or one of its two lines —, or set
  // its left corner on its right one, with no check seeing it: the triangle was then a line, which holds nothing,
  // and the red or the amber it is filled with filled nothing, while the test's words spoke of a red sign and an
  // amber one. Now no path with nothing inside it may be filled)
  const m = Object.freeze({ sh: 0.25, vs: 0.7 });
  for (const u of PLACES) {
    const pl = villagePlace(u), cx = u.x + pl.x, cy = u.y + pl.y;
    for (const a of [workshop('full'), workshop('short', { bps: 4200 }), workshop('cold')]) for (const mode of ['full', 'reduced']) for (const t of [0, 0.31, 1.2, 4.75]) {
      for (const tilted of [false, true]) {
        const asked = [], g = recorder(), at = `${u.q},${u.r} ${a.state} ${mode} t=${t}${tilted ? ' tilted' : ''}`;
        paintForge(g, { t, mode }, a, u, tilted ? { standAt: (x, y) => { asked.push({ x, y }); return m; } } : {});
        givenBack(g, at);
        assert.ok(drawable(g), `a browser takes all it is drawn with: ${at}`);
        assert.equal(pathFault(g), null, `each shape on a fresh path, and painted; no path with no shape on it painted, none with nothing inside it filled: ${at}`);
        const over = recorder(LEFT);
        paintForge(over, { t, mode }, a, u, tilted ? { standAt: () => m } : {});
        assert.ok(g.inked.length > 0, `drawn: ${at}`);
        assert.deepEqual(over.inked, g.inked, `drawn over a path an earlier painter left, as on a fresh canvas: ${at}`);
        const turned = g.calls.filter(c => c.op === 'transform');
        if (!tilted) { assert.deepEqual(turned, [], `not tilted, not turned: ${at}`); continue; }
        assert.equal(asked.length, 1, `the tilt is asked once: ${at}`);
        assert.ok(near(asked[0].x, cx) && near(asked[0].y, cy), `about the village's middle: ${at}`);
        assert.equal(turned.length, 1, at);
        const want = [1, 0, m.sh, m.vs, -m.sh * cy, cy * (1 - m.vs)];
        assert.equal(turned[0].a.length, want.length, at);
        turned[0].a.forEach((v, i) => assert.ok(near(v, want[i]), `the tilt's term ${i}: ${at}`));
        // (all of the forge stands under it: the context is kept, then turned, and given back by the last call)
        assert.deepEqual(g.calls.slice(0, 2).map(c => c.op), ['save', 'transform'], at);
        assert.equal(answered(g), g.calls.length - 1, `given back last: ${at}`);
      }
    }
  }
  // the sign alone, as a threat's is drawn (living/paint.mjs): over a path an earlier painter left, as on a fresh canvas
  for (const colour of [FORGE_WARN.short, FORGE_WARN.cold]) for (const still of [false, true]) {
    const fresh = recorder(), over = recorder(LEFT), at = `the sign in ${colour}${still ? ', still' : ''}`;
    for (const g of [fresh, over]) warnSign(g, 300, 200, 9, colour, 0.4, still);
    assert.ok(fresh.inked.length > 0, `drawn: ${at}`);
    assert.ok(drawable(fresh), `a browser takes all it is drawn with: ${at}`);
    assert.equal(pathFault(fresh), null, `each shape on a fresh path, and painted; no path with no shape on it painted, none with nothing inside it filled: ${at}`);
    assert.deepEqual(over.inked, fresh.inked, `drawn over a path an earlier painter left, as on a fresh canvas: ${at}`);
  }
});

test('among the figures: the forge of a workshop on the viewer\'s own village in the picture, as paintForge draws it — and none elsewhere', () => {
  for (const mode of ['full', 'reduced']) for (const a of [workshop('full'), workshop('short', { bps: 4200 }), workshop('cold')]) {
    const drawn = [], n = paintStanding(recorder(), st({ mode }), [a], { drawn }), at = `${a.state} ${mode}`;
    const forge = drawn.filter(d => d.part === 'forge');
    assert.equal(forge.length, 1, at);
    const { fire, sparks, puffs, warn, state } = forge[0];
    assert.deepEqual({ fire, sparks, puffs, warn, state }, { ...paintForge(recorder(), st({ mode }), a, HOME), state: a.state }, at);
    assert.equal(n, 1, `a fire, or the sign over one held back: ${at}`);
  }
  // (not on the smaller picture of a village — it has no forge drawn —, not out of the picture, not on a place the
  // board does not have)
  for (const [what, tiles, view] of [
    ['the smaller picture', [{ ...HOME, hero: false }], HOME],
    ['out of the picture', [HOME], { x: HOME.x + 5000, y: HOME.y }],
    ['a place the board does not have', [{ ...HOME, site: 9 }], HOME],
  ]) {
    const drawn = [], n = paintStanding(recorder(), st({ tiles, view: { x: view.x, y: view.y } }), [workshop('full')], { drawn });
    assert.deepEqual(drawn.filter(d => d.part === 'forge'), [], what);
    assert.equal(n, 0, what);
  }
});

test('the forge\'s line: what holds it back, from the distance the page opens at, never giving way, in its sign\'s colour; what it makes, only from close; under the forge\'s foot, standing as the forge stands under the tilt', () => {
  assert.ok(RADIUS * OPENS >= PEOPLE_FULL_R && RADIUS * OPENS < DETAIL_R && RADIUS * CLOSE >= DETAIL_R, 'the two zooms are what they are said to be');
  const line = (a, zoom, tiles = [HOME]) => tagsOf([a], { tiles, zoom }).filter(t => t.id === a.id);
  for (const a of [workshop('short', { bps: 4200 }), workshop('cold')]) for (const zoom of [OPENS, CLOSE]) {
    const l = line(a, zoom), at = `${a.state} at ${zoom}`;
    assert.equal(l.length, 1, at);
    assert.equal(l[0].text, workshopText(a), at);
    assert.equal(l[0].accent, FORGE_WARN[a.state], at);
    assert.ok(!l[0].yields, `it does not give way: ${at}`);
  }
  assert.deepEqual(line(workshop('full'), OPENS), [], 'at full speed nothing is said from the distance the page opens at');
  const full = line(workshop('full'), CLOSE);
  assert.equal(full.length, 1);
  assert.equal(full[0].text, workshopText(workshop('full')));
  assert.equal(full[0].accent, undefined);
  assert.equal(full[0].yields, true);
  for (const a of [workshop('cold'), workshop('full')]) assert.deepEqual(line(a, CLOSE, [{ ...HOME, hero: false }]), [], `none on the smaller picture: ${a.state}`);
  // (2026-12-06: until then where the line stands was asked of no test) where it stands: a little under the forge's
  // foot — a point of the village's own upright picture —, tied to the village's middle, the line under its point;
  // under the tilt, where the tilt stands that point, asked about the forge's middle as the forge itself is
  const f = forgeAt(HOME), m = Object.freeze({ sh: 0.25, vs: 0.7 });
  for (const a of [workshop('cold'), workshop('full')]) {
    const [l] = line(a, CLOSE), asked = [];
    assert.deepEqual([l.x, l.y > f.foot.y && l.y < f.foot.y + f.U * 0.25, l.anchor, l.place], [f.foot.x, true, { x: HOME.x, y: HOME.y }, 'below'], a.state);
    const [t] = tagsOf([a], { tiles: [HOME], zoom: CLOSE, standAt: (x, y) => { asked.push({ x, y }); return m; } }).filter(x => x.id === a.id);
    assert.deepEqual(asked, [{ x: f.cx, y: f.cy }], `${a.state}: the tilt is asked about the forge's middle, once`);
    assert.ok(near(t.x, l.x + m.sh * (l.y - f.cy)) && near(t.y, f.cy + m.vs * (l.y - f.cy)), `${a.state}: where the tilt stands that point`);
  }
});

test('the forge\'s line says the state and nothing more — at full speed what it makes an hour; short, of what and how fast; cold, of what it has none and that it stopped — in Japanese and in English', () => {
  const was = lang();
  setS1({ layoutVersion: 2, programVersion: 4 });
  try {
    const SAID = {
      ja: ['工房 · 兵器 +12.5/時', '工房 · 鉱石不足で速さ 42%', '工房 · 木材不足で速さ 43%', '工房 · 鉱石がなく停止中', '工房 · 鉱石と木材がなく停止中'],
      en: ['Workshop · Arms +12.5/h', 'Workshop · short of Ore: 42% speed', 'Workshop · short of Wood: 43% speed', 'Workshop · no Ore: stopped', 'Workshop · no Ore and Wood: stopped'],
    };
    for (const l of ['ja', 'en']) {
      setLang(l);
      assert.deepEqual([
        workshopText(workshop('full', { perHour: 12500 })),
        workshopText(workshop('short', { bps: 4200, lacking: ['Ore'] })),
        workshopText(workshop('short', { bps: 4250, lacking: ['Wood'] })),
        workshopText(workshop('cold', { lacking: ['Ore'] })),
        workshopText(workshop('cold', { lacking: ['Ore', 'Wood'] })),
      ], SAID[l], l);
      // (held back, it names no rate, whatever rate the actor carries)
      for (const a of [workshop('cold', { perHour: 12500 }), workshop('short', { perHour: 12500 })]) assert.doesNotMatch(workshopText(a), /\+|\/時|\/h\b/, `${l} ${a.state}`);
    }
  } finally {
    setLang(was);
    setS1(null);
  }
});
