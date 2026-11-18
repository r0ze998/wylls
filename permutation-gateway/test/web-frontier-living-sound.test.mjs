// What is heard of the living map (permutation-server/web/frontier/living/sound.mjs): only what the last picture
// drew, only in the near view, louder toward the middle of the picture — and nothing before the page's own audio
// is unlocked by a first press.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOUND, zoomLevel, heardAt, sceneOf, createAmbience, KNOCK_EVERY, CREAK_EVERY } from '../../permutation-server/web/frontier/living/sound.mjs';

const size = { width: 1440, height: 900 };
const view = { x: 1000, y: -300, zoom: 1.5 };

test('from afar the board is silent; from close it is heard in full', () => {
  assert.equal(zoomLevel(SOUND.from), 0);
  assert.equal(zoomLevel(0.3), 0);
  assert.equal(zoomLevel(SOUND.full), 1);
  assert.equal(zoomLevel(2.2), 1);
  assert.ok(zoomLevel(1.15) > 0.4 && zoomLevel(1.15) < 0.6);
});

test('a thing in the middle of the picture is loudest and in the middle; toward an edge it is quieter and to that side; beyond it, silent', () => {
  const mid = heardAt(view.x, view.y, view, size);
  assert.deepEqual(mid, { level: 1, pan: 0 });
  const right = heardAt(view.x + 300, view.y, view, size), left = heardAt(view.x - 300, view.y, view, size);
  assert.ok(right.level < mid.level && right.level > 0);
  assert.ok(right.pan > 0 && left.pan < 0);
  assert.equal(right.level, left.level);
  assert.ok(Math.abs(right.pan) <= SOUND.pan);
  assert.equal(heardAt(view.x + 2000, view.y, view, size).level, 0, 'out of the picture');
  // the same place from farther away is quieter, and from afar it is not heard at all
  assert.ok(heardAt(view.x, view.y, { ...view, zoom: 1.1 }, size).level < 1);
  assert.equal(heardAt(view.x, view.y, { ...view, zoom: 0.6 }, size).level, 0);
});

test('what is heard is what the picture drew: a forge that burns, a worker at a scaffold, a cart — the loudest of each', () => {
  const drawn = [
    { part: 'forge', state: 'full', fire: true, x: view.x + 40, y: view.y - 20, q: 3, r: 1 },
    { part: 'worker', x: view.x - 60, y: view.y },
    { part: 'worker', x: view.x - 420, y: view.y },
    { part: 'cart', x: view.x + 200, y: view.y + 100 },
    { part: 'tag', text: '農場 · ターン 44 に完成' },
    { part: 'reserve', x: view.x, y: view.y },
  ];
  const s = sceneOf(drawn, view, size, { phaseOf: d => (d.q === 3 ? 0.25 : 0.9) });
  assert.ok(s.forge.level > 0.8); assert.equal(s.forge.hammer, true); assert.equal(s.forge.phase, 0.25);
  assert.ok(s.forge.pan > 0);
  assert.ok(s.build.level > 0.8 && s.build.pan < 0, 'the nearer of the two scaffolds');
  assert.ok(s.cart.level > 0 && s.cart.pan > 0);
  // the reserve stands silent, and a tag is not a sound
  assert.deepEqual(Object.keys(s), ['forge', 'build', 'cart']);
});

test('a forge short of an input has a fire but no hammer; a cold forge is not heard at all', () => {
  const short = sceneOf([{ part: 'forge', state: 'short', fire: true, x: view.x, y: view.y }], view, size);
  assert.equal(short.forge.hammer, false);
  assert.ok(short.forge.level > 0);
  assert.equal(sceneOf([{ part: 'forge', state: 'cold', fire: false, x: view.x, y: view.y }], view, size).forge, null);
});

test('nothing is heard from the far views, of nothing drawn, or of a thing out of the picture', () => {
  const drawn = [{ part: 'far:cart', x: view.x, y: view.y }, { part: 'cart', x: view.x, y: view.y }];
  assert.deepEqual(sceneOf(drawn, view, size, { lod: 'province' }), { forge: null, build: null, cart: null });
  assert.deepEqual(sceneOf(drawn, view, size, { lod: 'world' }), { forge: null, build: null, cart: null });
  assert.deepEqual(sceneOf([], view, size), { forge: null, build: null, cart: null });
  assert.deepEqual(sceneOf(null, view, size), { forge: null, build: null, cart: null });
  assert.deepEqual(sceneOf(drawn, null, null), { forge: null, build: null, cart: null });
  assert.equal(sceneOf([{ part: 'cart', x: view.x + 5000, y: view.y }], view, size).cart, null);
  // (a far mark is not a near one: only `cart` is heard, and only in the near view)
  assert.ok(sceneOf(drawn, view, size).cart.level > 0);
});

test('the mallet and the axle keep an uneven time, within their bounds', () => {
  for (const r of [0, 0.5, 0.999]) {
    assert.ok(KNOCK_EVERY(r) >= 0.7 && KNOCK_EVERY(r) < 1.6);
    assert.ok(CREAK_EVERY(r) >= 2.4 && CREAK_EVERY(r) < 5);
  }
});

test('before the page\'s audio is unlocked by a first press nothing is made and nothing sounds', () => {
  const a = createAmbience({ pageAudio: { muted: false, ready: false, onChange: () => () => {} } });
  assert.equal(a.update({ forge: { level: 1, pan: 0, hammer: true, phase: 0.1 }, build: null, cart: null }, { now: 1 }), false);
  assert.deepEqual(a.state(), { on: false, context: null, muted: false, played: { clink: 0, knock: 0, creak: 0 } });
  a.stop();
  assert.equal(a.update(null, { now: 2 }), false, 'stopped stays stopped');
  // (without the page's audio at all it is the same)
  assert.equal(createAmbience().update(null), false);
});
