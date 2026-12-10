// prep-503hit (★ answers to Q-503HIT-1..3, awaiting r0ze): nothing moves after the walletless demo's load cover lifts.
//  - cardWhen: the goal-card nudge corrects the page's own flight under the cover ('aim'), is instant at rest there
//    ('look' while covered), never runs after the lift before joining ('off'), and waits for the landing after joining ('wait').
//  - liftHover: the browser's own pointerover / mouseover when the cover vanishes under a resting mouse is not a hover
//    (it flew the map to a nation and moved the Travelers button: test-gaps-25-cover C); a real move, press or key ends it.
//  - topUnderLayers: a camp tent's hit test looks through the travelers' markers (smoke-steady S0: a tent popped in 2.3 s after
//    the lift when the traveler standing on it walked off).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardWhen } from '../demo/src/travelhud.mjs';
import { liftHover, topUnderLayers, COVER_ID } from '../demo/src/loadcover.mjs';
import { Camera, EASE } from '../../permutation-server/web/frontier/map/camera.mjs';

const still = () => new Camera({ view: { x: 0, y: 900, zoom: 0.1 }, reduced: () => false });

test('cardWhen: under the cover aim/look, after the lift off before joining, wait/look after joining', () => {
  const cam = still();
  assert.equal(cardWhen(cam, true, false), 'look', 'at rest under the cover: the (instant) nudge');
  assert.equal(cardWhen(cam, false, false), 'off', 'after the lift, before joining: never');
  assert.equal(cardWhen(cam, false, true), 'look', 'after joining, at rest (the landing has arrived)');
  cam.set({ x: 10, y: 1200, zoom: 0.12 }, { ms: 600, kind: 'fly', ease: EASE.outCubic });
  assert.equal(cam.moving, true);
  assert.equal(cardWhen(cam, true, false), 'aim', 'the opening flight under the cover: its target is corrected');
  assert.equal(cardWhen(cam, false, true), 'wait', 'the landing after joining: looked at once it arrives (Q-503B3-1 (a))');
  assert.equal(cardWhen(cam, false, false), 'off');
  cam.userMoved = true;
  for (const c of [true, false]) for (const j of [true, false]) assert.equal(cardWhen(cam, c, j), 'skip', 'a player move: never');
  assert.equal(cardWhen(null, true, true), 'skip');
});

test('cardWhen in the page: the aim retargets the flight (no new flight), the instant nudge under the cover, the old rules kept', () => {
  const HUD = readFileSync(new URL('../demo/src/travelhud.mjs', import.meta.url), 'utf8');
  const at = HUD.indexOf('function aimCard(cam)'), body = HUD.slice(at, HUD.indexOf('\n  }\n', at));
  assert.ok(at > 0);
  assert.match(body, /cam\.retarget\(\{ x: v\.x \+ b\.x - a\.x, y: v\.y \+ b\.y - a\.y, zoom: v\.zoom \}\);/, 'the same flight, a new end');
  assert.doesNotMatch(body, /setView\(/, 'no second flight');
  assert.match(body, /if \(cardPans >= 2\) return;/, 'at most 2 nudges per place');
  assert.match(body, /!card\.classList\.contains\('folded'\)\) return;/, 'none with the card unfolded');
  assert.match(body, /cam\.userMoved/, 'never after a player move');
  assert.match(HUD, /const calm = covered\(\) \|\| globalThis\.matchMedia/, 'at rest under the cover the nudge is instant');
  assert.match(HUD, /if \(when === 'off'\) return;\n    if \(when === 'aim'\) \{ aimCard\(cam\); loop\.wakeIn\(CARD_WAIT_MS\); return; \}/);
});

test('liftHover: the boundary events of the lift stop; a real move, press or key ends the guard', () => {
  let s = { gone: false, at: null, armed: false };
  const ev = (type, x, y, cover) => { const r = liftHover(s, { type, x, y, cover }); s = r.state; return r.stop; };
  assert.equal(ev('pointermove', 275, 472, true), false, 'under the cover: only remembered');
  assert.equal(ev('pointerover', 275, 472, false), true, 'the cover went, the mouse did not move: not a hover');
  assert.equal(ev('mouseover', 275, 472, false), true);
  assert.equal(ev('pointermove', 275, 472, false), false, 'a move to the same point (the browser\'s own) keeps the guard');
  assert.equal(s.armed, true);
  assert.equal(ev('pointerover', 275, 472, false), true);
  assert.equal(ev('pointermove', 280, 470, false), false, 'a real move');
  assert.equal(s.armed, false);
  assert.equal(ev('pointerover', 280, 470, false), false, 'then a hover is a hover');
  for (const press of ['pointerdown', 'touchstart', 'wheel', 'keydown']) {
    let t = { gone: false, at: null, armed: false };
    t = liftHover(t, { type: 'pointerover', x: 1, y: 1, cover: false }).state;
    assert.equal(t.armed, true);
    const r = liftHover(t, { type: press, x: 1, y: 1, cover: false });
    assert.equal(r.stop, false); assert.equal(r.state.armed, false, `${press} ends it`);
  }
  // no pointer ever seen under the cover: the first over after the lift is still the lift's
  let u = liftHover({ gone: false, at: null, armed: false }, { type: 'pointerover', x: 5, y: 5, cover: false });
  assert.equal(u.stop, true);
});

test('topUnderLayers: a tent under a traveler\'s marker is on the map; under a card it is not', () => {
  const el = (id, layer) => ({ id, closest: q => (q === layer ? {} : q === `#${COVER_ID}` ? null : null) });
  const cover = { id: COVER_ID, closest: q => (q === `#${COVER_ID}` ? cover : null) };
  const trav = el('t', '#demo-travelers'), canvas = el('canvas', null), card = el('demo-goal', null);
  const doc = stack => ({ elementsFromPoint: () => stack, elementFromPoint: () => stack[0] ?? null });
  assert.equal(topUnderLayers(doc([trav, canvas]), 1, 1, '#demo-travelers'), canvas);
  assert.equal(topUnderLayers(doc([cover, trav, canvas]), 1, 1, '#demo-travelers'), canvas, 'under the cover too');
  assert.equal(topUnderLayers(doc([card, canvas]), 1, 1, '#demo-travelers'), card, 'a card still hides it');
  assert.equal(topUnderLayers(doc([trav, card, canvas]), 1, 1, '#demo-travelers'), card);
  assert.equal(topUnderLayers(doc([canvas]), 1, 1, '#demo-travelers'), canvas);
});
