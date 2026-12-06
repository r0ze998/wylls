// Where the player's figure stands and what is kept off it, with the living map's detail (permutation-server/web/
// frontier/living/detail/figure.mjs through the seams in people/onboard.mjs, map/hostmarks.mjs and living/paint.mjs).
// The rules held here: unasked, the character's places are as they were; the words the map lays by the player's
// figure are never laid over it.
// (This file reads living/paint.mjs, whose imports reach modules that name key APIs — the page's wallet and signing
// modules through hud/hud.mjs, fx/rand.mjs, map/tilt.mjs, and the vendored curves the page's seal.mjs loads on demand
// —, and people/onboard.mjs, whose imports reach two of them: map/tilt.mjs, and the curves through map/board.mjs
// (until 2026-12-06 this said map/tilt.mjs alone: the independent review). The key-free CI job,
// scripts/ci/node-keyfree.sh, runs it with its guard where scripts/ci/node-key-reviewed.txt has a row for it, and
// leaves it out where scripts/ci/node-key-tests.txt lists it instead; alone, run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-figure-place.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS } from '../../permutation-server/web/map.mjs';
import { FIGURE, FIGURE_PLACES } from '../../permutation-server/web/frontier/living/detail/figure.mjs';
import { characterBody, characterSpot, characterSpots } from '../../permutation-server/web/frontier/people/onboard.mjs';
import { figureBoxes } from '../../permutation-server/web/frontier/living/paint.mjs';
import { paintBellTag } from '../../permutation-server/web/frontier/map/hostmarks.mjs';

/** A context that takes any call; gradients are things that take stops. */
function recorder() {
  const stops = { addColorStop() {} };
  return new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : typeof k !== 'string' ? undefined : k.startsWith('create') ? () => stops : k === 'getTransform' || k === 'measureText' ? undefined : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
}

test('the figure\'s places: asked for in another order, the spot says so and is the place asked for; unasked, nothing changes', () => {
  const centre = { x: 500, y: 300 }, usual = characterSpots(true, 1);
  const first = characterSpot(centre, true, [], 1);
  assert.equal(first.asked, undefined);
  assert.ok(Math.abs(first.x - (centre.x + usual[0][0] * RADIUS)) < 1e-9 && Math.abs(first.y - (centre.y + usual[0][1] * RADIUS)) < 1e-9);
  const asked = characterSpot(centre, true, [], 1, { beyond: { order: [...FIGURE_PLACES] } });
  assert.equal(asked.asked, true);
  assert.ok(Math.abs(asked.x - (centre.x + usual[FIGURE_PLACES[0]][0] * RADIUS)) < 1e-9 && Math.abs(asked.y - (centre.y + usual[FIGURE_PLACES[0]][1] * RADIUS)) < 1e-9);
  // an order that names nothing it may: the usual order, unasked
  assert.equal(characterSpot(centre, true, [], 1, { beyond: { order: [9, -1, 'x'] } }).asked, undefined);
  // before the town at its right-hand corner: to the right of the tile's middle and below it
  assert.ok(asked.x > centre.x + RADIUS && asked.y > centre.y + RADIUS * 0.5);
});

test('places of the asker\'s own are tried before the usual ones, held to the same rules, and the spot says it was asked', () => {
  const centre = { x: 500, y: 300 }, mine = [[1.6, 1.4], [-1.6, 1.4]];
  const first = characterSpot(centre, true, [], 1, { beyond: { order: [...FIGURE_PLACES], places: mine } });
  assert.equal(first.asked, true);
  assert.ok(Math.abs(first.x - (centre.x + 1.6 * RADIUS)) < 1e-9 && Math.abs(first.y - (centre.y + 1.4 * RADIUS)) < 1e-9);
  // ground a character cannot stand on there: the next of the asker's places; none of them open: the order asked for
  const hexOf = p => first.hex.q === p.q && first.hex.r === p.r;
  const second = characterSpot(centre, true, [], 1, { open: (q, r) => !hexOf({ q, r }), beyond: { order: [...FIGURE_PLACES], places: mine } });
  assert.ok(Math.abs(second.x - (centre.x - 1.6 * RADIUS)) < 1e-9 && second.asked === true);
  const usual = characterSpots(true, 1), byOrder = characterSpot(centre, true, [], 1, { beyond: { order: [...FIGURE_PLACES] } });
  assert.ok(Math.abs(byOrder.x - (centre.x + usual[FIGURE_PLACES[0]][0] * RADIUS)) < 1e-9);
  // places that are no places are left out; with none left the spot is the one the order alone gives
  const none = characterSpot(centre, true, [], 1, { beyond: { order: [...FIGURE_PLACES], places: [[NaN, 1], 'x', [1]] } });
  assert.deepEqual([none.x, none.y, none.asked], [byOrder.x, byOrder.y, true]);
  // the asker's places alone (no order) are asked for too; unasked, nothing changes
  assert.equal(characterSpot(centre, true, [], 1, { beyond: { places: mine } }).asked, true);
  assert.equal(characterSpot(centre, true, [], 1, { beyond: { places: [] } }).asked, undefined);
});

test('no line of the living map is laid over a player\'s figure: its box reaches from its toes to its head', () => {
  const b = characterBody(FIGURE.share), tok = { x: 400, y: 200, alpha: 1, character: { share: FIGURE.share, own: true } };
  const boxes = figureBoxes([], { tokens: [tok, { x: 10, y: 10 }], zoom: 1.15 });
  assert.equal(boxes.length, 1, 'only the character: a host has its own way of keeping clear');
  const [box] = boxes;
  assert.ok(Math.abs(box.y - (tok.y - b.up * RADIUS)) < 1e-6, 'its head');
  assert.ok(Math.abs(box.y + box.h - (tok.y + b.down * RADIUS)) < 1e-6, 'its toes');
  assert.ok(box.x < tok.x - b.half * RADIUS && box.x + box.w > tok.x + b.half * RADIUS, 'its width, and a little more');
  // one that has given way to a scene, or is not seen, takes no room
  assert.equal(figureBoxes([], { tokens: [{ ...tok, character: { ...tok.character, taken: true } }], zoom: 1.15 }).length, 0);
  assert.equal(figureBoxes([], { tokens: [{ ...tok, alpha: 0 }], zoom: 1.15 }).length, 0);
  // from afar there are no figures, and no boxes
  assert.equal(figureBoxes([], { tokens: [tok], zoom: 0.1 }).length, 0);
});

test('a tag that begins at a place runs to the right from there; one that is centred is as it was', () => {
  const g = recorder();
  const centred = paintBellTag(g, 100, 50, 'abcdef', { zoom: 1, place: 'below', gap: 4, size: 12 });
  const begun = paintBellTag(g, 100, 50, 'abcdef', { zoom: 1, place: 'below', gap: 4, size: 12, start: true });
  assert.ok(Math.abs(centred.x + centred.w / 2 - 100) < 1e-9);
  assert.ok(Math.abs(begun.x - 100) < 1e-9);
  assert.equal(begun.w, centred.w); assert.equal(begun.y, centred.y);
});
