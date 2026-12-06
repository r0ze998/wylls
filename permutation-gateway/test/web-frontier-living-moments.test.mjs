// The living map's moments (permutation-server/web/frontier/living/moments.mjs): what happens ONCE because a record
// arrived, played by the page's effects engine. The plan's rules, that what moves is a fact on record and that a
// record has one figure, are held here for four of them (the fifth, a seal's opening, is
// web-frontier-living-opening.test.mjs's):
//   - a training: ONE figure of the unit trained in ONE effect of a few seconds — never a column, never a loop — that
//     walks up the gate road and goes in at the village's gate, there for its moment and gone; with motion reduced it
//     stands at the gate for its moment and does not walk; nothing for a nation that is not one of the six;
//   - the turn's making: a plate a store, each with the store's own picture and the number given — as given, one
//     after the other —, under the turn's own heading (none without a turn); the building that made a store glints
//     once as its number comes, and only a building the village's picture has: on the viewer's own, larger picture,
//     where the village has built it (map/village.mjs); the glint is drawn only with motion full; nothing is carried
//     anywhere — no particle, no caption, no sound —; the village's own labels make way for the block, once; with
//     effects off nothing is said of it;
//   - where a building that makes a store stands: in the village's picture where the map draws it (map/village.mjs
//     ANNEX_AT, at the village's size and with its flattening; the forge where living/forge.mjs paints it), mirrored
//     as that picture is, upright under the tilt about the village's middle;
//   - a building done: the yard's dust and — only where the village's picture has that building — a light from the
//     yard to it that shines there once; with motion reduced nothing (the page's own caption says it);
//   - a caravan's arrival: one line where its road ended, naming what it carried most of (the first of equals) or
//     only that it arrived; over the village it arrived at where it names one; heard once;
//   - each piece these moments draw — a training's figure, a building's glint, a building done —, drawn as the
//     effects engine draws it (inside a save and a restore of the engine's own), gives the context it was lent back
//     as it was: it restores as often as it saves — through its seconds, at each motion level, at three distances
//     the village is drawn at (the page plays these moments only then), on the flat map and the tilted one
//     (2026-12-06: a `save` or a `restore` taken out of them was noticed by no test).
// (The file reads living/moments.mjs, whose imports reach modules that name key APIs — fx/rand.mjs, map/tilt.mjs, and
// the vendored curves the page's seal.mjs loads on demand —: where the key-free CI job leaves it out —
// scripts/ci/node-key-tests.txt lists it —, run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-moments.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS } from '../../permutation-server/web/map.mjs';
import { RESOURCE_ORDER } from '../../permutation-server/web/frontier/fi18n.mjs';
import { RESOURCE_ICON, resourceIcon } from '../../permutation-server/web/frontier/hud/icons.mjs';
import { villagePlace } from '../../permutation-server/web/frontier/map/plates.mjs';
import { ANNEX_AT, VILLAGE, VILLAGE_PALETTE, setWorkshopPlace } from '../../permutation-server/web/frontier/map/village.mjs';
import { FORGE_PLACE, forgeAt } from '../../permutation-server/web/frontier/living/forge.mjs';
import { chipWidth } from '../../permutation-server/web/frontier/living/room.mjs';
import { LEDGER, MAKER_OF, RAISED, TRAIN_ENTRY, gateOf, ledgerWords, makerSpot, playArrival, playLedger, playRaised, playTraining, trainEntryAt } from '../../permutation-server/web/frontier/living/moments.mjs';
import { given, lent } from './living-context-fixtures.mjs';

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
/** A document that keeps the elements made of it (enough for the plates of the effects' HUD layer: fx/effects.mjs node). */
const doc = {
  createElement(tag) {
    return { tag, className: '', textContent: '', dataset: {}, style: {}, children: [], html: null,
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

test('a building done: the yard\'s dust and — only where the village\'s picture has that building — a light from the yard to it that shines there; with motion reduced nothing', () => {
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
    if (to?.at === 'building') {
      assert.ok(light > 0, 'the light');
      assert.ok(shine.length > 0 && near(shine[0].a[0], spot.x) && near(shine[0].a[1], spot.y - RADIUS * 0.34), 'it shines over the building');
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

test('each piece of these moments — a training\'s figure, a building\'s glint, a building done —, drawn as the effects engine draws it, gives the context back as it was lent: through its seconds, at each motion level, at three distances the village is drawn at, on the flat map and the tilted one', () => {
  // (2026-12-06: the rewriting tool — permutation-gateway/screens/livingmap/part-mutants.mjs — took out one `save` or
  // one `restore` at a time in living/moments.mjs: of the glint of light, and of the dust, the light and the shine of
  // a building done; no test noticed any of them)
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
        const marks = given(lent(m), asEngine(g => piece.draw(g, s)), `${piece.name}, motion ${mode}, at zoom ${zoom} @${t.toFixed(3)}, ${m[2] ? 'tilted' : 'flat'}${standAt(0, 0) ? ', standing on the tilt' : ''}`);
        if (marks.length) drew.add(`${piece.name} ${mode}`);
      }
    }
  }
  // (and each piece that paints had something to paint through the context it was lent: with motion full the glint
  // and a building done — with motion reduced neither paints —; a training's figure is not among them: Node has no
  // images, and a figure whose sheet is not at hand is not drawn)
  assert.deepEqual([...drew].sort(), ['living:glint full', 'living:raised full']);
});
