// bot-standard-move (owner r0ze 2026-12-14 20:57 Q-BOT-4 (a), inbox 2026-12-14-2057-r0ze-Q-BOT-approved.md): when one of
// the viewer's own buildings stands on the standard's tile, the standard moves to the village's other side (up-left);
// the name plate stays (permutation-server/web/frontier/map/ownland.mjs STANDARD_SIDES / standardSide / standardMoveAt,
// map/fmap.mjs standardSpot). What every test here leans on:
//   · the right-hand side is the standard's old place (= map/plates.mjs HERO.standard, which the plate and the
//     player's character are laid out against: they are not moved);
//   · the side is read from the record only (the hexes the viewer's buildings stand on), deterministically;
//   · on the left the pennon flies away from the village, and the foot keeps clear of the queue's scaffolds;
//   · both up tiles (NE and NW) built: the top spot behind the village, its pole tall enough that the pennon flies
//     above the plate, which stays (owner Q-BSM-1 (c) / Q-BSM-2 (a), r0ze 2026-12-14 22:05);
//   · the move is an arc over STANDARD_MOVE_MS; reduced motion / first sight: at once; the landing uses the same spot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STANDARD_AT, STANDARD_MOVE_MS, STANDARD_ORDER, STANDARD_POLE, STANDARD_SIDES, STANDARD_UNIT, paintStandard, standardMoveAt, standardPole, standardSide } from '../../permutation-server/web/frontier/map/ownland.mjs';
import { HERO, plateAnchor, plateRise } from '../../permutation-server/web/frontier/map/plates.mjs';
import { SCAFFOLD_SLOTS } from '../../permutation-server/web/frontier/map/villagework.mjs';
import { characterSpots } from '../../permutation-server/web/frontier/people/onboard.mjs';
import { FrontierMap } from '../../permutation-server/web/frontier/map/fmap.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { RADIUS } from '../../permutation-server/web/map.mjs';

const V = { q: 5, r: -3 };
const at = (dq, dr) => ({ q: V.q + dq, r: V.r + dr });

test('the right-hand side is the standard\'s old place; the plate and the character are laid out against it as before', () => {
  assert.deepEqual({ x: STANDARD_SIDES.right.x, y: STANDARD_SIDES.right.y }, { ...STANDARD_AT });
  assert.deepEqual({ ...STANDARD_AT }, { ...HERO.standard }, 'one place for the right-hand standard');
  assert.deepEqual(STANDARD_ORDER, ['right', 'left']);
  assert.equal(STANDARD_SIDES.right.fly, 1);
  // (the plate reads HERO.standard only: nothing of the side reaches it — the owner's "the name plate stays")
  assert.deepEqual(plateAnchor({ x: 0, y: 0, hero: true, tier: 1 }, { w: 120 }, 1), plateAnchor({ x: 0, y: 0, hero: true, tier: 1 }, { w: 120 }, 1));
  const src = readFileSync(new URL('../../permutation-server/web/frontier/map/plates.mjs', import.meta.url), 'utf8');
  assert.match(src, /const pole = u\.hero \? u\.x \+ HERO\.standard\.x - 8 \* k : Infinity;/, 'the plate keeps its own layout');
  assert.ok(characterSpots(true, 1)[0][0] > STANDARD_AT.x / RADIUS, 'the character stands where it stood (right of the right-hand spot)');
});

test('the side is read from the record: the first side whose tiles hold none of the viewer\'s buildings', () => {
  assert.equal(standardSide(V, []), 'right', 'no building: right');
  assert.equal(standardSide(V, null), 'right');
  assert.equal(standardSide(null, [at(1, -1)]), 'right');
  assert.equal(standardSide(V, [at(1, -1)]), 'left', 'a Farm on the NE tile (the default map\'s first one): up-left');
  assert.equal(standardSide(V, [at(1, 0)]), 'left', 'one on the tile its foot stands on: up-left');
  assert.equal(standardSide(V, [at(0, 0)]), 'right', 'the village\'s own tile (its annex) moves nothing');
  for (const d of [[0, -1], [-1, 0], [-1, 1], [0, 1], [2, -1], [3, 3]]) assert.equal(standardSide(V, [at(...d)]), 'right', `a building at ${d} leaves it on the right`);
  // both sides hold one: the side whose cloth covers none (the cloth hides more than a foot); both cloths' tiles built:
  // the top spot (owner Q-BSM-1 (c)); only the feet's tiles: a tie, the right
  assert.equal(standardSide(V, [at(1, -1), at(-1, 0)]), 'left', 'NE + W: the left cloth covers nothing');
  assert.equal(standardSide(V, [at(1, 0), at(0, -1)]), 'right', 'E + NW: the right cloth covers nothing');
  assert.equal(standardSide(V, [at(1, 0), at(-1, 0)]), 'right', 'E + W: no cloth covers a building: the right');
  assert.equal(standardSide(V, [at(1, -1), at(0, -1)]), 'top', 'NE + NW: the top spot behind the village');
  assert.equal(standardSide(V, [at(1, -1), at(0, -1), at(1, 0)]), 'top');
  assert.equal(standardSide(V, [at(1, -1), at(1, 0), at(0, -1), at(-1, 0), at(0, 0), at(0, 1)]), 'top', 'every tile (the demo\'s six buildings): the top spot');
  // deterministic and pure: the order of the list does not matter, nothing is written
  const list = [at(-1, 0), at(1, -1)], copy = JSON.stringify(list);
  assert.equal(standardSide(V, list), standardSide(V, [...list].reverse()));
  assert.equal(JSON.stringify(list), copy);
});

test('on the left: up-left of the village, its pennon flying away from the houses, clear of the queue\'s scaffolds', () => {
  const L = STANDARD_SIDES.left, R = STANDARD_SIDES.right;
  assert.ok(L.x < 0 && L.y < R.y, 'up-left: to the left and higher than the right-hand foot');
  assert.ok(Math.abs(L.x) >= RADIUS * 1.1, 'beside the houses (outside the palisade), not among them');
  assert.equal(L.fly, -1, 'the pennon flies to the left, out over the tiles there (not over the plate and the houses)');
  assert.deepEqual([...L.over], [0, -1]); assert.deepEqual([...L.foot], [-1, 0]);
  assert.deepEqual([...R.over], [1, -1]); assert.deepEqual([...R.foot], [1, 0]);
  for (const s of SCAFFOLD_SLOTS) assert.ok(Math.hypot(L.x - s.x, L.y - s.y) > RADIUS * 0.4, `a body clear of the scaffold at ${s.x / RADIUS},${s.y / RADIUS}`);
  // the painter mirrors the cloth: every point of the pennon is left of the pole with fly -1, right of it with fly +1
  const pts = fly => {
    const xs = [];
    const g = new Proxy({}, { get: (_, k) => (k === 'save' || k === 'restore' || k === 'beginPath' || k === 'closePath' || k === 'fill' || k === 'stroke' || k === 'clip' || k === 'translate' || k === 'arc' || k === 'ellipse') ? () => {} : (k === 'moveTo' || k === 'lineTo') ? (x) => xs.push(x) : undefined, set: () => true });
    paintStandard(g, 100, 100, { u: 50, still: true, fly });
    return xs;
  };
  const right = pts(1), left = pts(-1);
  assert.ok(Math.max(...right) > 140 && Math.min(...right) >= 100 - 50 * 0.15, 'fly +1: the cloth to the right of the pole');
  assert.ok(Math.min(...left) < 60 && Math.max(...left) <= 100 + 50 * 0.15, 'fly -1: the cloth to the left of the pole');
});

test('the move: an arc over STANDARD_MOVE_MS, the pennon turning at its top; standing still once it is over', () => {
  assert.ok(STANDARD_MOVE_MS >= 400 && STANDARD_MOVE_MS <= 1200, `${STANDARD_MOVE_MS} ms`);
  const R = STANDARD_SIDES.right, L = STANDARD_SIDES.left;
  assert.deepEqual(standardMoveAt('right', 'left', 0), { x: R.x, y: R.y, lift: 0, fly: 1, mix: 0 });
  assert.deepEqual(standardMoveAt('right', 'left', 1), { x: L.x, y: L.y, lift: 0, fly: -1, mix: 1 });
  assert.deepEqual(standardMoveAt(null, 'left', 0), { x: L.x, y: L.y, lift: 0, fly: -1, mix: 1 }, 'no move: standing');
  const mid = standardMoveAt('right', 'left', 0.5);
  assert.ok(mid.lift > 0.2 && mid.x < R.x && mid.x > L.x, 'half way: up in the air over the village');
  assert.equal(standardMoveAt('right', 'left', 0.49).fly, 1); assert.equal(standardMoveAt('right', 'left', 0.51).fly, -1);
  assert.deepEqual(standardMoveAt('left', 'right', 2), { x: R.x, y: R.y, lift: 0, fly: 1, mix: 1 });
  const T = STANDARD_SIDES.top, up = standardMoveAt('left', 'top', 0.5);
  assert.ok(up.mix > 0.4 && up.mix < 0.6 && up.x > L.x && up.x < T.x, 'to the top spot: half way, the pole half grown');
});

test('the map: each village\'s side from the board record, moved over in an arc, at once when still or first seen', () => {
  const m = Object.create(FrontierMap.prototype);
  const v = { p: 0, q: 0, tile: 0 }, h = tileHex(0, 0, 0);
  // plots on the village's NE / NW neighbours (any province: hexes are the world's): find their (p, q, tile)
  const find = (dq, dr) => { for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (let t = 0; t < 400; t++) { const x = tileHex(p, q, t); if (x && x.q === h.q + dq && x.r === h.r + dr) return { p, q, tile: t }; } return null; };
  const ne = find(1, -1), nw = find(0, -1);
  assert.ok(ne && nw, 'the NE and NW neighbours have tiles');
  const survey = plots => ({ board: { work: { ...v, plots } } });
  const S = (to, from = null, k = 1) => ({ ...standardMoveAt(from, to, k), side: to, from: k < 1 && from ? from : to });
  const NE = [{ ...ne, item: 0, copies: [5] }], BOTH = [...NE, { ...nw, item: 2, copies: [5] }];
  assert.deepEqual(m.standardSpot(v, survey([]), 0), S('right'), 'first seen, nothing built: right, at once');
  assert.deepEqual(m.standardSpot(v, survey([{ ...ne, item: 0, copies: [] }]), 10), S('right'), 'a plot with no copy is no building');
  assert.deepEqual(m.standardSpot(v, survey(NE), 1000), S('left', 'right', 0), 'a building on NE: the move begins');
  assert.equal(m.standardSpot(v, survey(NE), 1000 + STANDARD_MOVE_MS / 2).lift > 0, true, 'in the air half way');
  assert.deepEqual(m.standardSpot(v, survey(NE), 1000 + STANDARD_MOVE_MS), S('left'), 'planted up-left');
  // NE and NW built: on to the top spot (Q-BSM-1 (c)), in an arc
  assert.deepEqual(m.standardSpot(v, survey(BOTH), 3000), S('top', 'left', 0), 'NE + NW: the move to the top begins');
  assert.deepEqual(m.standardSpot(v, survey(BOTH), 3000 + STANDARD_MOVE_MS), S('top'), 'planted behind the village');
  // reduced motion: at once, every way
  assert.deepEqual(m.standardSpot(v, survey([]), 5000, true), S('right'));
  assert.deepEqual(m.standardSpot(v, survey(NE), 5100, true), S('left'));
  assert.deepEqual(m.standardSpot(v, survey(BOTH), 5200, true), S('top'));
  // no record (the real client without plots, the wait): right
  const m2 = Object.create(FrontierMap.prototype);
  assert.deepEqual(m2.standardSpot(v, null, 0), S('right'));
  assert.deepEqual(m2.standardSpot(null, null, 0), S('right'));
});

test('the top spot (Q-BSM-1 (c)): behind the village, its pennon above the plate, which keeps its place (Q-BSM-2 (a))', () => {
  const T = STANDARD_SIDES.top;
  assert.ok(Math.abs(T.x) < RADIUS * 0.6 && T.y < STANDARD_SIDES.left.y, 'straight up: over the village\'s middle, behind the back palisade');
  assert.ok(T.x > 0, 'a little right of the plate\'s leader line (the plate hangs from the village\'s middle)');
  assert.equal(T.fly, 1);
  assert.equal(standardPole('right', 999, STANDARD_UNIT), STANDARD_POLE, 'the sides keep their pole');
  assert.equal(standardPole('left', 999, STANDARD_UNIT), STANDARD_POLE);
  assert.equal(standardPole('top', 0, STANDARD_UNIT), STANDARD_POLE, 'never shorter than a side\'s');
  // at every zoom the page has, every tier: the pennon's lower edge stands above the plate's top
  for (const zoom of [0.6, 1, 1.4, 2.2, 3, 4]) for (const tier of [0, 1, 2, 3]) {
    const u = Math.max(STANDARD_UNIT, 24 / zoom), k = u / STANDARD_UNIT, plateTop = plateRise({ hero: true, tier }, zoom) / zoom;
    const pole = standardPole('top', plateTop, u), footY = T.y * k, H = u * pole;
    const pennonBottom = footY - H + u * 0.1 + u * 0.46;
    assert.ok(pennonBottom < -plateTop, `zoom ${zoom} tier ${tier}: pennon ${(pennonBottom / RADIUS).toFixed(2)}R above the plate's top ${(-plateTop / RADIUS).toFixed(2)}R`);
    assert.ok(pennonBottom > -plateTop - u * 0.6, `zoom ${zoom} tier ${tier}: just above, not far off`);
  }
  // the plate's layout does not read the side: the same anchor whatever the standard does
  const src = readFileSync(new URL('../../permutation-server/web/frontier/map/plates.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /standardSide|STANDARD_SIDES|standardPole/, 'the plate stays exactly where it was');
  // the painter draws the pole as tall as asked
  const ys = [];
  const g = new Proxy({}, { get: (_, key) => (key === 'moveTo' || key === 'lineTo') ? (x, y) => ys.push(y) : typeof key === 'string' && !['measureText'].includes(key) ? () => {} : undefined, set: () => true });
  paintStandard(g, 0, 0, { u: 50, still: true, pole: 3 });
  assert.ok(Math.min(...ys) <= -150, 'a pole of 3 units reaches 150 px up');
});

test('the map paints the standard and tells the landing\'s dust where the side puts it (source lines)', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/map/fmap.mjs', import.meta.url), 'utf8');
  assert.match(src, /const at = this\.standardSpot\(v, F\.survey, fx, still\), plateTop = /);
  assert.match(src, /paintStandard\(ctx, sx, sy, \{ [^}]*lift: Math\.max\(flood\?\.standard\.lift \?\? 0, at\.lift\)[^}]*fly: at\.fly, pole \}\)/);
  assert.match(src, /plateTop = plateRise\(\{ hero: true, tier: v\.tier \?\? 1 \}, z\) \/ z;/, 'the top pole measured against the plate as the label pass lays it');
  assert.match(src, /const pole = standardPole\(at\.from, plateTop, u\) \+ \(standardPole\(at\.side, plateTop, u\) - standardPole\(at\.from, plateTop, u\)\) \* at\.mix;/);
  assert.match(src, /sAt = this\.standardSpot\(at, src\.survey, fxNow\(\), true\);/);
  assert.match(src, /standard: \{ x: c\.x \+ sAt\.x \* u, y: c\.y \+ sAt\.y \* u \} \}\);/);
  assert.doesNotMatch(src, /STANDARD_AT/, 'no second place for the standard in the map');
});
