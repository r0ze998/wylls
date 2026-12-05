// The living map's ways of building (permutation-server/web/frontier/living/detail/styles.mjs, through the seams in
// map/village.mjs): six nations build one civilization's towns in six ways, and a town's houses are not one house.
// The rules held here: a village's picture still says only its tier and its nation (nothing is re-shaped outside a
// village; a province's keep is one building whoever holds it; the hall keeps the measures the map places its banner
// by); no top is a dome or a stack of eaves, no tower flies a flag of its own (the fourth independent check of the
// photographs: a silo, a temple, a pagoda, extra flags); without a detail the village painter draws what it always
// drew; and a village is the same every time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRICK_HEAD, FORTS, HOUSES, STEPS, STYLES, begin, drumWash, end, gateSpan, gateTowers, hasLeanTo, hipHouse, houseOf, keepTop, leanTo, plainStack, ringWash, shape, stepGable, stepHouse, styleNow, toned, towerTop } from '../../permutation-server/web/frontier/living/detail/styles.mjs';
import { TOWN_DETAIL } from '../../permutation-server/web/frontier/living/detail/town.mjs';
import { VILLAGE, VILLAGE_PALETTE, paintFortress, paintVillage, setVillageDetail } from '../../permutation-server/web/frontier/map/village.mjs';
import { paintFortArt, paintTowerArt, paintVaultArt } from '../../permutation-server/web/frontier/map/structures.mjs';
import { NATION_FILL, NATION_LAND } from '../../permutation-server/web/frontier/palette.mjs';

/** A context that takes any call and remembers its name; gradients are things that take stops. */
function recorder() {
  const calls = [], stops = { addColorStop() {} };
  return new Proxy({ calls }, {
    get: (t, k) => (k in t ? t[k] : typeof k !== 'string' ? undefined : k.startsWith('create') ? () => stops : k === 'getTransform' || k === 'measureText' ? () => undefined : (...a) => { calls.push(k); }),
    set: (t, k, v) => { t[k] = v; return true; },
  });
}
const draw = (fn) => { const g = recorder(); fn(g); return g.calls; };
const roof = VILLAGE_PALETTE.roofOf(0);
const q = (a, b, z = 0) => [100 + (a - b) * 50, 100 + (a + b) * 30 - z * 100];
const TOPS = ['collar', 'needle', 'flat', 'hoard', 'band', 'timber'];
/** A plain colour's three parts (`#rrggbb` or `rgb(r,g,b)`). */
const parts = (c) => { const s = String(c), m = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(s); return m ? m.slice(1).map(Number) : [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); };
const lightOf = (c) => { const [r, g, b] = parts(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

test('six ways of building: each nation tops its towers its own way, no two are alike, and every top is a tower\'s', () => {
  assert.equal(STYLES.length, 6);
  assert.equal(new Set(STYLES.map(s => s.name)).size, 6);
  assert.deepEqual(STYLES.map(s => s.tower.style), TOPS, 'a tower\'s top tells the nation');
  // (what was drawn first and read as other buildings, or as other cultures' — a dome, a second eave, a spire with a
  // pole; a little house on a tower's head, a dovecote to the fifth check — is no style of any nation's tower)
  for (const s of STYLES) for (const style of [s.tower.style, s.keep.style]) assert.ok(!['dome', 'eave', 'spire', 'onion', 'pagoda'].includes(style), `${s.name}: ${style}`);
  // (nor what Ember's were, three times: a cone within a ring of battlements — a pencil, to two checks — and a great
  // gabled roof on a keep — a church, to two)
  for (const s of STYLES) for (const style of [s.tower.style, s.keep.style]) assert.ok(!['saddle', 'crown'].includes(style), `${s.name}: ${style}`);
  for (const s of STYLES) {
    const H = s.house;
    assert.ok(H.pitch >= 0.7 && H.pitch <= 1.5 && H.wall >= 0.8 && H.wall <= 1.1 && H.long >= 0.9 && H.long <= 1.12 && H.tall >= 0 && H.tall <= 0.5 && H.hip >= 0 && H.hip <= 0.8 && H.frame >= 0 && H.frame <= 1, s.name);
    assert.ok((H.step ?? 0) >= 0 && (H.step ?? 0) <= 1 && (H.chimney ?? HOUSES.chimney) > 0 && (H.chimney ?? HOUSES.chimney) <= 1 && !(H.step && H.hip), `${s.name}: a house is hipped or stepped, not both`);
    assert.ok(s.tower.r >= 0.8 && s.tower.r <= 1.2 && s.tower.h >= 0.85 && s.tower.h <= 1.2 && s.tower.cone >= 0 && s.tower.cone <= 1.75, s.name);
    // no keep with its banner may stand so tall that it leaves the box a village's picture is kept in (a stronghold's
    // keep stands 0.2 behind the middle, 0.56 high under a cap of 0.3, and its banner is 0.276 tall)
    const up = 0.2 * VILLAGE_PALETTE.F + 0.56 * s.keep.h + 0.05 + 0.3 * s.keep.cap + 0.24 * 1.15 + 0.04;
    assert.ok(up < VILLAGE.box.top, `${s.name}: its keep and banner stand ${up.toFixed(2)} of ${VILLAGE.box.top}`);
    // nor its tallest tower (a stronghold's inner towers: 0.38 behind the middle, 0.5 high under a cone of 0.2)
    assert.ok(0.38 * VILLAGE_PALETTE.F + 0.5 * s.tower.h + Math.max(0.2 * s.tower.cone, 0.2) + 0.04 < VILLAGE.box.top, s.name);
  }
  // steep and low roofs, light and dark walls, slim and broad towers: told apart without colour
  assert.ok(Math.max(...STYLES.map(s => s.house.pitch)) / Math.min(...STYLES.map(s => s.house.pitch)) > 1.7);
  assert.ok(new Set(STYLES.map(s => s.of)).size >= 5);
  assert.ok(Math.max(...STYLES.map(s => s.tower.r)) / Math.min(...STYLES.map(s => s.tower.r)) > 1.3);
  // the keeps: two under the kit's own cap are told apart by their measures
  assert.equal(new Set(STYLES.map(s => `${s.keep.style}|${s.keep.cap}|${s.keep.a}|${s.keep.h}`)).size, 6);
});

test('outside a village nothing is re-shaped; inside, a house is its own, the hall keeps its measures, a footing stays a footing', () => {
  end();
  assert.equal(styleNow(), null);
  const house = { gx: 0.36, gy: 0.04, ha: 0.12, hb: 0.1, h: 0.1, rh: 0.1, along: 'b', roof, chimney: true };
  for (const kind of ['house', 'tower', 'keep', 'ring']) assert.equal(shape(kind, house), house, `${kind}: as asked`);
  assert.equal(hasLeanTo(house), false);
  for (let f = 0; f < 6; f++) {
    begin({ tier: 1, faction: f, variant: 0, look: 1, walls: false });
    try {
      const S = STYLES[f];
      assert.equal(styleNow(), S);
      const a = shape('house', house), b = shape('house', house), own = houseOf(house);
      assert.deepEqual(a, b, 'the same house twice');
      assert.deepEqual(houseOf(house), own);
      assert.ok(Math.abs(a.ha - house.ha * S.house.long) < 1e-9, 'as long as its nation builds');
      assert.equal(a.hb, house.hb); assert.equal(a.gx, house.gx); assert.equal(a.gy, house.gy);
      assert.ok(a.rh >= house.rh * S.house.pitch * HOUSES.pitch[0] - 1e-9 && a.rh <= house.rh * S.house.pitch * HOUSES.pitch[1] + 1e-9, `nation ${f}: its pitch`);
      assert.ok(Math.abs(a.h - house.h * S.house.wall * (own.tall ? 1.4 : 1)) < 1e-9, 'one storey, or two');
      assert.equal(a.form, own.hip ? 'hip' : own.step ? 'step' : null);
      if (!S.house.hip && !S.house.step) assert.equal(a.form, null);
      // (where a nation builds stepped gables, only its stepped houses carry a stack — the form's own, of the house's
      // brick: a plain house's would be the kit's, of pale stone)
      assert.equal(a.chimney, S.house.step ? own.step && own.chimney : own.chimney);
      // its roof is its nation's, a step of tone off at most: the same keys, plain colours
      assert.deepEqual(Object.keys(a.roof).sort(), Object.keys(roof).sort());
      for (const c of Object.values(a.roof)) assert.match(String(c), /^(#[0-9a-f]{6}|rgb\(\d+,\d+,\d+\))$/i);
      // the hall (the house the kit frames in timber): its footprint, its walls and its chimney as asked; its form the
      // kit's own — or stepped, where its nation builds stepped gables —; its roof the nation's colour as it is
      const hall = { gx: -0.08, gy: -0.36, ha: 0.3, hb: 0.16, h: 0.17, rh: 0.17, along: 'a', roof, chimney: true, timber: true };
      const h2 = shape('house', hall);
      assert.deepEqual([h2.ha, h2.hb, h2.h, h2.chimney, h2.timber, h2.form], [0.3, 0.16, 0.17, true, true, S.house.step ? 'step' : null]);
      assert.equal(h2.roof, roof);
      assert.ok(h2.rh >= hall.rh * HOUSES.hall[0] - 1e-9 && h2.rh <= hall.rh * HOUSES.hall[1] + 1e-9, 'a little of its nation\'s pitch, no more');
      assert.equal(hasLeanTo(hall), false);
      // a tower: its nation's top, girth and height; a drum without a roof is a footing and is left alone
      const t = shape('tower', { gx: 0.4, gy: -0.4, r: 0.085, h: 0.44, cone: 0.22, roof });
      assert.equal(t.style, S.tower.style);
      assert.ok(Math.abs(t.cone - 0.22 * S.tower.cone) < 1e-9 && Math.abs(t.r - 0.085 * S.tower.r) < 1e-9 && Math.abs(t.h - 0.44 * S.tower.h) < 1e-9);
      const drum = { gx: 0, gy: 0, r: 0.13, h: 0.1, cone: 0, roof };
      assert.equal(shape('tower', drum), drum);
      // a keep: its nation's top and measures, in its nation's stone
      const k = shape('keep', { gx: 0, gy: 0, a: 0.2, h: 0.46, cap: 0.26, roof });
      assert.equal(k.style, S.keep.style);
      assert.ok(Math.abs(k.cap - 0.26 * S.keep.cap) < 1e-9 && Math.abs(k.a - 0.2 * S.keep.a) < 1e-9 && Math.abs(k.h - 0.46 * S.keep.h) < 1e-9);
      assert.equal(!!k.stone, !!S.stone);
      // a ring: a wall of stone in its nation's stone; a palisade as asked (stone or stakes is the record's: walls built)
      const stakes = { r: 0.78, h: 0.1, back: true, stone: false };
      assert.equal(shape('ring', stakes), stakes);
      assert.equal(shape('ring', { r: 0.9, h: 0.16, back: true, stone: true }).stone, true);
      assert.equal(shape('ring', { r: 0.9, h: 0.16, back: true, stone: true }).style ?? null, S.stone);
    } finally { end(); }
  }
  // a village's own number makes its houses its own
  const looks = [1, 2, 3].map(look => { begin({ tier: 1, faction: 0, look }); try { return JSON.stringify([0.1, 0.2, 0.3, 0.4, 0.5].map(gx => { const o = shape('house', { ...house, gx }); return [o.rh.toFixed(4), o.h.toFixed(4), o.chimney, o.form]; })); } finally { end(); } });
  assert.ok(new Set(looks).size >= 2, 'two villages of one tier and one nation are not one picture');
  // a lean-to stands only against a house toward the village's east side (clear of its market)
  begin({ tier: 1, faction: 0, look: 1 });
  try {
    for (let i = 0; i < 40; i++) { const gx = -0.7 + i * 0.035, o = { ...house, gx, gy: 0.1 }; if (hasLeanTo(o)) assert.ok(gx >= HOUSES.shedFrom, `a lean-to at gx ${gx.toFixed(2)}`); }
    assert.ok([0.3, 0.36, 0.44, 0.5, 0.56, 0.62, 0.7].some(gx => hasLeanTo({ ...house, gx, gy: 0.1 })), 'some house has one');
  } finally { end(); }
  // a house's roof is a step of half HOUSES.tone off its nation's, its wall a step of a quarter the other way, each
  // toned by its own share whichever house asked first — a palette given as a roof and as a wall too
  begin({ tier: 1, faction: 0, look: 1, walls: false });
  try {
    const P = Object.freeze({ mid: '#806040', lit: '#c0a070', line: '#302010' }), steps = new Set();
    for (let i = 0; i < 60; i++) {
      const o = { ...house, gx: -0.6 + i * 0.02, roof: P, wall: P }, a = shape('house', o), s = Math.max(-2, Math.min(2, Math.round(houseOf(o).tone * 2)));
      steps.add(s);
      for (const [key, c] of Object.entries(P)) {
        const f = key === 'line' ? 0.4 : 1;
        assert.equal(a.roof[key], s ? toned(c, (HOUSES.tone / 2) * s * f) : c, `the roof's ${key}, a step of ${s}`);
        assert.equal(a.wall[key], s ? toned(c, (HOUSES.tone / 4) * -s * f) : c, `the wall's ${key}, a step of ${s}`);
      }
    }
    assert.ok(steps.has(1) && steps.has(-1), `steps ${[...steps]}`);
  } finally { end(); }
  // a province's keep is one building whoever holds it: the kit's own fortress (number 0) is not re-shaped at all, for
  // nobody and for a nation; a keep's own number gives it one of the builds — the same for every holder —, its
  // measures the kit's (the board plants the standard on the great tower's flat head: its height and its cap stay)
  const ft = { gx: 0, gy: 0, r: 0.1, h: 0.36, cone: 0.24, roof }, fk = { gx: 0, gy: -0.1, a: 0.25, h: 0.5, cap: 0, roof }, fr = { r: 0.6, h: 0.2, back: true, stone: true };
  for (const faction of [null, 0, 4]) {
    begin({ fortress: true, faction, tier: 3, look: 0 });
    try {
      assert.equal(styleNow(), null);
      for (const [kind, o] of [['tower', ft], ['keep', fk], ['ring', fr], ['house', house]]) assert.equal(shape(kind, o), o, `${kind}, held by ${faction}`);
      assert.equal(hasLeanTo({ ...house, gx: 0.5 }), false);
    } finally { end(); }
  }
  assert.equal(FORTS.length, 3);
  assert.equal(FORTS[0], null);
  for (let look = 1; look < FORTS.length; look++) {
    const B = FORTS[look], made = [null, 0, 4].map(faction => { begin({ fortress: true, faction, tier: 3, look }); try { assert.equal(styleNow(), null); return JSON.stringify([shape('tower', ft), shape('keep', fk), shape('ring', fr)].map(o => ({ ...o, roof: undefined }))); } finally { end(); } });
    assert.equal(new Set(made).size, 1, `build ${look}: the same whoever holds the keep`);
    begin({ fortress: true, faction: 2, tier: 3, look });
    try {
      const t = shape('tower', ft), k = shape('keep', fk);
      assert.equal(t.style, B.tower.style); assert.equal(t.r, ft.r); assert.equal(t.h, ft.h);
      assert.equal(k.style, B.keep); assert.deepEqual([k.a, k.h, k.cap], [fk.a, fk.h, 0], 'the great tower\'s measures and its flat head');
      assert.equal(shape('ring', fr), fr);
      // (a footing is a footing in a fortress too)
      const drum = { gx: 0, gy: 0, r: 0.13, h: 0.1, cone: 0, roof };
      assert.equal(shape('tower', drum), drum);
    } finally { end(); }
    // every build keeps a roof on its towers: the roofs' colour says who holds the keep
    assert.ok(['collar', 'hoard'].includes(B.tower.style), B.name);
  }
});

test('Ember builds with what a kiln makes: houses of dark burnt brick under white roofs, their gables in steps — and its great masses of the kit\'s own pale stone, no gable on its keep', () => {
  const S = STYLES[4], white = VILLAGE_PALETTE.roofOf(4);
  // (its keep is the kit's own under the kit's own cap: the greatest mass of a town carries no colour of its own —
  // a storey of brick on it was "the dark red-brown one, about half back" for a city: the tenth check)
  assert.deepEqual([S.name, S.of, S.stone, S.tower.style, S.keep.style, S.gate], ['kiln', 'kiln', null, 'band', 'cap', 'steps']);
  // (the other five build no stepped gable and no stepped gate: it is what Ember's towns are told by)
  for (let f = 0; f < 6; f++) if (f !== 4) { assert.ok(!STYLES[f].house.step, STYLES[f].name); assert.notEqual(STYLES[f].gate, 'steps'); }
  // most houses stepped, not every one (every cottage of a hamlet with two raised gables looked "more town than
  // hamlet", and every roof carried "two or three dark teeth": the ninth check); a chimney on most of those, not on
  // every one (a stack on every roof of a city was a mill town's bristle: the eighth)
  assert.ok(S.house.step >= 0.5 && S.house.step < 1 && S.house.chimney > HOUSES.chimney && S.house.chimney < 1 && S.house.hip === 0 && S.house.frame === 0);
  // its towers carry the kit's own cone (a roof in the nation's colour) and its keep the kit's own cap
  assert.ok(S.tower.cone >= 1 && S.keep.cap > 0.5);
  begin({ tier: 2, faction: 4, look: 1 });
  try {
    const hall = shape('house', { gx: -0.08, gy: -0.36, ha: 0.3, hb: 0.16, h: 0.17, rh: 0.17, along: 'a', roof: white, chimney: true, timber: true });
    const far = (c0, c1) => Math.hypot(...parts(c0).map((v, i) => v - parts(c1)[i]));
    for (const [what, c] of [['a wall in the light', hall.wall.lit], ['a wall', hall.wall.mid]]) {
      const [r, g, b] = parts(c);
      // far darker than the roof over it (walls of white under roofs of white were an unpainted model: the fifth check)
      assert.ok(lightOf(white.mid) - lightOf(c) >= 100, `${what}: ${c} under a roof of ${white.mid}`);
      // a warm brick: red over green over blue (a slate blue-grey was "the blue one" and an ice castle: the eighth
      // check; a grey of no hue was the mountain's: the seventh) — but dark and dull, no salmon (the sixth check's
      // brick stood between one neighbour's red and another's orange): no part brighter than 165, and far from every
      // nation's own colour
      assert.ok(r > g && g > b && r - b >= 30 && r <= 165, `${what}: ${c} is a dark red-brown`);
      for (let f = 0; f < 6; f++) assert.ok(far(c, NATION_FILL[f]) >= 80, `${what}: ${c} is not nation ${f}'s colour ${NATION_FILL[f]}`);
    }
    // its great masses — a town's wall, its towers, its keep — are of the kit's own pale stone, as asked: whatever
    // colour they had was read as the nation's, before its white roofs (salmon, grey, slate: three checks)
    const asked = { gx: 0, gy: 0, a: 0.2, h: 0.46, cap: 0.26, roof: white };
    assert.equal(shape('keep', asked).stone, undefined, 'a keep in the kit\'s stone');
    assert.equal(shape('ring', { r: 0.9, h: 0.16, back: true, stone: true }).style ?? null, null, 'a wall in the kit\'s stone');
    const tower = { u: 200, lw: 2, bx: 100, by: 200, rr: 16, ry: 9.7, top: 110, er: 19.5, h: 0.44, cone: 0.24, roof: white, style: 'band' };
    assert.equal(draw(c => drumWash(c, tower)).length, 0, 'a tower\'s drum in the kit\'s stone');
    // …but for the storey a tower's white roof stands on: a part of a tower, and the smaller part (a white roof on
    // pale stone alone was a stronghold "with the colour left out": the ninth check)
    assert.ok(BRICK_HEAD >= 0.2 && BRICK_HEAD <= 0.34, `the brick head is ${BRICK_HEAD} of a tower`);
    // a stack of the house's brick on a plain house as on a stepped one, by the same number of the house's own (on
    // the stepped houses alone, stacks told two classes of house apart: the tenth check). The kit is asked for none
    // on a plain house — its own is of pale stone —, and the stack is drawn after it; never on the hall
    const plain = { u: 200, lw: 2, q, ha: 0.12, hb: 0.1, h: 0.11, rh: 0.1, along: 'a', roof: white, wall: hall.wall, door: true, eave: 0.028 };
    let stacks = 0, plains = 0;
    for (let i = 0; i < 60; i++) {
      const at = { gx: -0.7 + i * 0.023, gy: 0.1 }, own = houseOf(at), made = shape('house', { ...at, ha: 0.12, hb: 0.1, h: 0.11, rh: 0.1, along: 'a', roof: white });
      if (own.step) { assert.equal(made.form, 'step'); assert.equal(made.chimney, own.chimney); assert.equal(plainStack(recorder(), { ...plain, ...at, form: 'step' }), false, 'a stepped house\'s stack is its form\'s own'); continue; }
      plains++;
      assert.equal(made.form, null); assert.equal(made.chimney, false, 'the kit is asked for no stack on a plain house');
      const calls = draw(c => plainStack(c, { ...plain, ...at, form: null }));
      assert.equal(calls.filter(k => k === 'fill').length, own.chimney ? 3 : 0, 'a brick stack by the house\'s own number');
      if (own.chimney) stacks++;
    }
    assert.ok(plains >= 12 && stacks >= 6 && stacks < plains, `${stacks} of ${plains} plain houses carry a stack`);
    assert.equal(plainStack(recorder(), { ...plain, gx: -0.08, gy: -0.36, timber: true, form: null }), false, 'no stack on the hall');
    // …and the game's own dark for the white nation (a slate blue-grey) is on none of its walls
    assert.ok(far(hall.wall.mid, NATION_LAND[4]) >= 60);
  } finally { end(); }
});

test('a house with stepped gables: its far gable, its roof and its walls; then its stack and its near gable — steps by the size it is drawn at', () => {
  const house = { u: 200, lw: 2, q, gx: 0, gy: 0, ha: 0.13, hb: 0.1, h: 0.11, rh: 0.1, roof, wall: VILLAGE_PALETTE.WALL, door: true, chimney: true, eave: 0.028, ez: 0.012 };
  const count = (calls, k) => calls.filter(c => c === k).length;
  for (const along of ['a', 'b']) {
    const g = recorder(), made = stepHouse(g, { ...house, along });
    assert.equal(made.near.length, 4);
    assert.ok(count(g.calls, 'fill') >= 7, 'the far gable, the far slope, two walls, a door, a window, the near slope');
    assert.equal(count(g.calls, 'save'), count(g.calls, 'restore'));
    assert.deepEqual(draw(c => stepHouse(c, { ...house, along })), g.calls, 'the same twice');
    const top = draw(c => stepGable(c, { ...house, along })), bare = draw(c => stepGable(c, { ...house, along, chimney: false }));
    assert.equal(count(top, 'save'), count(top, 'restore'));
    assert.equal(count(top, 'fill') - count(bare, 'fill'), 3, 'the stack: its two faces and its rim');
    assert.equal(count(bare, 'fill'), 1, 'the near gable over the roof, one face with the wall under it');
    // the steps are the wall's own brick and nothing more: their outline, and no coping laid on them (a coping of
    // white stone on every step was icing, and made every cottage a dressed house: the eighth check)
    assert.equal(count(bare, 'stroke'), 1);
  }
  // two steps a side on a house drawn small (a step under two px is no step), one more on a hall drawn large:
  // counted by the corners of the piece over the roof and of its outline (4n + 5 and 4n + 4 for n steps a side)
  const corners = (o) => { const calls = draw(c => stepGable(c, { ...house, along: 'a', chimney: false, ...o })); return count(calls, 'moveTo') + count(calls, 'lineTo'); };
  assert.equal(corners({ u: 24 }), 8 * 2 + 9);
  assert.equal(corners({ u: 400 }), 8 * STEPS.most + 9);
  assert.equal(corners({ u: 400, timber: true }), 8 * STEPS.hall + 9);
  // every step stands over the roof under it: the steps' outline never dips under the roof's line
  // (`q` here: across the gable to the right, up the picture as z grows — so a point's height is read back from it)
  for (const u of [24, 200, 400]) {
    const seen = [];
    const g = new Proxy({}, { get: (t, k) => (k === 'moveTo' || k === 'lineTo' ? (x, y) => seen.push([x, y]) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : typeof k === 'string' ? () => {} : undefined), set: () => true });
    stepGable(g, { ...house, u, along: 'a', chimney: false, q: (a, b, z = 0) => [b * 1000, -z * 1000] });
    // (the near gable's own piece: its outline's points over the roof's line at their place across the gable)
    for (const [x, y] of seen) { const b = x / 1000, z = -y / 1000; if (Math.abs(b) <= house.hb + 1e-9 && z > house.h + 0.012) assert.ok(z >= house.h + house.rh * (1 - Math.abs(b) / house.hb) - 0.012, `u ${u}: a point at ${b.toFixed(3)} stands ${z.toFixed(3)}`); }
  }
  // the detail finishes a stepped house as it finishes every house
  assert.equal(TOWN_DETAIL.forms.house(recorder(), { ...house, along: 'a', form: 'step' }), true);
  assert.equal(TOWN_DETAIL.forms.house(recorder(), { ...house, along: 'b', form: 'step', timber: true }), true);
  // a stepped gable over a town's gate, where the nation builds them: more is drawn there than a wall's merlons
  // (both in the kit's own stone: Ember's gate, and Aster's)
  const gate = { u: 200, lw: 2, x: 100, y: 100, rx: 150, ry: 90, hh: 20, gate: 0.2, stone: true };
  begin({ tier: 2, faction: 4, look: 1 });
  let stepped; try { stepped = draw(c => gateSpan(c, gate)); } finally { end(); }
  begin({ tier: 2, faction: 0, look: 1 });
  let plain; try { plain = draw(c => gateSpan(c, gate)); } finally { end(); }
  assert.ok(count(stepped, 'stroke') > count(plain, 'stroke') && count(stepped, 'fill') < count(plain, 'fill'), 'one gable with a course of brick under each of its seven steps, where the other has four merlons');
  // …over a city's gate and a stronghold's, which stands between two towers: a walled town's has none, and a stepped
  // front with one arch standing alone was "the nearest thing to a chapel front" (the ninth check) — its gate is the
  // wall's own, with merlons
  begin({ tier: 1, faction: 4, look: 1, walls: true });
  try { assert.deepEqual(draw(c => gateSpan(c, gate)), plain, 'a walled town\'s gate: as every nation\'s'); } finally { end(); }
  // the hall, on whose ridge the banner stands, has no stack (beside the pole it was a stub "strapped to it")
  assert.equal(count(draw(c => stepGable(c, { ...house, along: 'a', timber: true })), 'fill'), 1, 'the hall: its near gable and nothing more');
  // a stack stands toward the near gable (toward the far one it made, with that gable's top piece, a pair of stubs
  // beside the hall's banner): its place on a house with its ridge along `a`, read back from where it is drawn
  const at = [];
  const g2 = new Proxy({}, { get: (t, k) => (k === 'moveTo' ? (x, y) => at.push([x, y]) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : typeof k === 'string' ? () => {} : undefined), set: () => true });
  stepGable(g2, { ...house, along: 'a', q: (a, b, z = 0) => [a * 1000, -z * 1000] });
  assert.ok(at[0][0] > 0, `the stack's foot at ${(at[0][0] / 1000).toFixed(3)} along the ridge: on the near gable's side`);
});

test('tones: lighter and darker of a plain colour; anything else is left', () => {
  assert.equal(toned('#808080', 0), '#808080');
  const light = toned('#808080', 0.2), dark = toned('rgb(128,128,128)', -0.2);
  const sum = c => /rgb\((\d+),(\d+),(\d+)\)/.exec(c).slice(1).reduce((n, v) => n + Number(v), 0);
  assert.ok(sum(light) > 384 && sum(dark) < 384);
  assert.equal(toned('rgba(10,10,10,.5)', 0.3), 'rgba(10,10,10,.5)');
  assert.equal(toned('red', 0.3), 'red');
});

test('a house under a hipped roof, a lean-to, a tower\'s and a keep\'s top, a wall\'s wash, a gate: drawn, the same every time, every save restored', () => {
  const house = { u: 200, lw: 2, q, gx: 0, gy: 0, ha: 0.13, hb: 0.1, h: 0.11, rh: 0.1, roof, wall: VILLAGE_PALETTE.WALL, door: true, chimney: true, eave: 0.028, ez: 0.012 };
  for (const along of ['a', 'b']) {
    const g = recorder(), made = hipHouse(g, { ...house, along });
    assert.equal(made.near.length, 4); assert.equal(made.hip.length, 3);
    assert.ok(g.calls.filter(k => k === 'fill').length >= 7, 'walls, a door, a window, four slopes, a chimney');
    assert.deepEqual(draw(c => hipHouse(c, { ...house, along })), g.calls);
  }
  assert.equal(leanTo(recorder(), { ...house, along: 'a' }).length, 4);
  // the detail finishes a hipped house as it finishes every house, and paints none of another form
  assert.equal(TOWN_DETAIL.forms.house(recorder(), { ...house, along: 'a', form: 'hip' }), true);
  assert.equal(TOWN_DETAIL.forms.house(recorder(), { ...house, along: 'a', form: null }), false);
  const tower = { u: 200, lw: 2, bx: 100, by: 200, rr: 16, ry: 9.7, top: 110, er: 19.5, h: 0.44, cone: 0.24, roof };
  // (the kit's own cone, and a needle of it, are the kit's to draw)
  for (const style of ['cone', 'needle', null]) assert.equal(draw(c => towerTop(c, { ...tower, style }, 3)).filter(k => k === 'fill').length, 0, `${style}: the kit's own cone and nothing more`);
  for (const style of ['collar', 'flat', 'hoard', 'band', 'timber']) for (const tier of [0, 3]) {
    const o = { ...tower, style, cone: style === 'collar' || style === 'timber' || style === 'band' ? 0.24 : 0 };
    const calls = draw(c => towerTop(c, o, tier));
    // (a course of brick under the kit's own cone is two things drawn — one course, at every size: a second half way
    // down made a striped tower)
    assert.ok(calls.filter(k => k === 'fill').length >= (style === 'band' ? 2 : 3), style);
    if (style === 'band') assert.equal(calls.filter(k => k === 'fill').length, 2);
    assert.equal(calls.filter(k => k === 'save').length, calls.filter(k => k === 'restore').length, style);
    assert.deepEqual(draw(c => towerTop(c, o, tier)), calls);
  }
  const keep = { u: 200, lw: 2, q, a: 0.2, h: 0.46, cap: 0.2, roof, hb: 0.05 };
  for (const style of ['cap', null]) assert.equal(draw(c => keepTop(c, { ...keep, style })).length, 0);
  for (const style of ['hoard', 'turrets', 'timber']) {
    const calls = draw(c => keepTop(c, { ...keep, style }));
    assert.ok(calls.includes('fill'), style);
    assert.equal(calls.filter(k => k === 'save').length, calls.filter(k => k === 'restore').length, style);
  }
  // (a gabled roof on a keep is no style any more, nor a storey of brick on one: asked for, nothing is drawn)
  for (const style of ['saddle', 'band']) assert.equal(draw(c => keepTop(c, { ...keep, style })).filter(k => k === 'fill').length, 0, style);
  assert.equal(draw(c => towerTop(c, { ...tower, style: 'crown' }, 3)).filter(k => k === 'fill').length, 0);
  // a wash is a nation's stone over the kit's: only within a village of a nation whose stone is its own
  assert.equal(draw(c => drumWash(c, { ...tower, style: 'flat' })).length, 0, 'outside a village');
  begin({ tier: 2, faction: 2, look: 1 });
  try { assert.ok(draw(c => drumWash(c, { ...tower, style: 'flat' })).includes('fill')); } finally { end(); }
  begin({ tier: 2, faction: 0, look: 1 });
  try { assert.equal(draw(c => drumWash(c, { ...tower, style: 'collar' })).length, 0, 'Aster builds in the kit\'s own stone'); } finally { end(); }
  const arc = { x: 100, y: 100, rx: 150, ry: 90, hh: 20, s: 0, e: 1 };
  assert.ok(draw(c => ringWash(c, { ...arc, stone: true, style: 'sand' })).includes('fill'));
  assert.equal(draw(c => ringWash(c, { ...arc, stone: false, style: 'sand' })).length, 0, 'a palisade is timber');
  assert.equal(draw(c => ringWash(c, { ...arc, stone: true, style: null })).length, 0);
  // a gate: a stone wall's is a gatehouse wall with its arch; a palisade's is its two posts and nothing more
  const gate = { u: 200, lw: 2, x: 100, y: 100, rx: 150, ry: 90, hh: 20, gate: 0.26 };
  assert.equal(draw(c => gateSpan(c, { ...gate, stone: false })).length, 0, 'nothing across a palisade\'s gate');
  assert.ok(draw(c => gateSpan(c, { ...gate, stone: true })).includes('fill'));
  assert.ok(draw(c => gateSpan(c, { ...gate, stone: true, style: 'sand' })).filter(k => k === 'fill').length > draw(c => gateSpan(c, { ...gate, stone: true })).filter(k => k === 'fill').length, 'its posts in the nation\'s stone');
  for (const style of [null, 'sand']) { const calls = draw(c => gateSpan(c, { ...gate, stone: true, style })); assert.equal(calls.filter(k => k === 'save').length, calls.filter(k => k === 'restore').length, `a gate${style ? ` of ${style}` : ''}: every save restored`); }
  assert.equal(draw(c => gateSpan(c, { ...gate, stone: true, u: 30 })).length, 0, 'none on a village drawn small');
  // a walled town's gate stands between two towers; a hamlet's and a town's palisade has none
  for (const tier of [0, 1, 2, 3]) { const added = []; assert.equal(gateTowers({ K: { tower() {} }, add: (gy, fn) => added.push(gy), tier, r: 0.9, roof }), tier >= 2 ? 2 : 0); assert.equal(added.length, tier >= 2 ? 2 : 0); }
});

test('without a detail the village painter draws what it always drew; with the living map\'s, each nation\'s village is its own and the same every time', () => {
  try {
    for (const tier of [0, 1, 2, 3]) {
      setVillageDetail(null);
      const bare = draw(g => paintVillage(g, 300, 300, 160, { tier, faction: 2 }));
      assert.deepEqual(draw(g => paintVillage(g, 300, 300, 160, { tier, faction: 2, look: 3 })), bare, 'a look does nothing by itself');
      // (hooks that change nothing and draw nothing: the kit's own calls, call for call)
      const seen = [];
      setVillageDetail({ begin: (w) => seen.push(['begin', w.tier, w.faction, w.look]), end: () => seen.push(['end']), shape: (kind, o) => o, forms: { house: () => false } });
      assert.deepEqual(draw(g => paintVillage(g, 300, 300, 160, { tier, faction: 2, look: 3 })), bare, `tier ${tier}`);
      assert.deepEqual(seen, [['begin', tier, 2, 3], ['end']], 'begun once and ended once');
      setVillageDetail(TOWN_DETAIL);
      const pics = [0, 1, 2, 3, 4, 5].map(f => draw(g => paintVillage(g, 300, 300, 160, { tier, faction: f, look: 1 })));
      for (let f = 0; f < 6; f++) assert.deepEqual(draw(g => paintVillage(g, 300, 300, 160, { tier, faction: f, look: 1 })), pics[f], `tier ${tier}, nation ${f}: the same twice`);
      assert.ok(new Set(pics.map(p => p.length)).size >= 4, `tier ${tier}: the nations' villages are different pictures`);
      assert.equal(styleNow(), null, 'ended');
    }
    // a province's keep: with the living map's detail it has the detail's joints and rows on the kit's own forms —
    // and the same forms whoever holds it (the holder is told by the roofs' colour and by the standard the board flies)
    setVillageDetail(null);
    const plain = draw(g => paintFortress(g, 300, 300, 160, { faction: null }));
    setVillageDetail(TOWN_DETAIL);
    const none = draw(g => paintFortress(g, 300, 300, 160, { faction: null }));
    assert.ok(none.length >= plain.length, 'the detail\'s joints and rows, on the kit\'s own forms');
    for (let f = 0; f < 6; f++) assert.deepEqual(draw(g => paintFortress(g, 300, 300, 160, { faction: f })), none, `held by nation ${f}: the same building`);
    assert.equal(styleNow(), null);
    // a keep's own number: another build, the same whoever holds it; without a detail a number does nothing
    const builds = [0, 1, 2].map(look => draw(g => paintFortress(g, 300, 300, 160, { faction: null, look })));
    assert.deepEqual(builds[0], none);
    assert.equal(new Set(builds.map(b => b.length)).size, 3, 'three builds, three pictures');
    for (const look of [1, 2]) for (let f = 0; f < 6; f++) assert.deepEqual(draw(g => paintFortress(g, 300, 300, 160, { faction: f, look })), builds[look], `build ${look}, held by nation ${f}`);
    setVillageDetail(null);
    for (const look of [1, 2]) assert.deepEqual(draw(g => paintFortress(g, 300, 300, 160, { faction: null, look })), plain, 'a number does nothing by itself');
    setVillageDetail(TOWN_DETAIL);
    // the things of the first stage are drawn outside a village: their forms are the kit's own whatever village was drawn last
    paintVillage(recorder(), 0, 0, 160, { tier: 2, faction: 1, look: 2 });
    const store = draw(g => paintVaultArt(g, 0, 0, 160, { faction: 1 })), watch = draw(g => paintTowerArt(g, 0, 0, 160, { faction: 1 })), fort = draw(g => paintFortArt(g, 0, 0, 160, { faction: 1 }));
    paintVillage(recorder(), 0, 0, 160, { tier: 2, faction: 4, look: 1 });
    assert.deepEqual(draw(g => paintVaultArt(g, 0, 0, 160, { faction: 1 })), store);
    assert.deepEqual(draw(g => paintTowerArt(g, 0, 0, 160, { faction: 1 })), watch);
    assert.deepEqual(draw(g => paintFortArt(g, 0, 0, 160, { faction: 1 })), fort);
  } finally { setVillageDetail(null); end(); }
});
