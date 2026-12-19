// fix-503-btn4 (owner Q-503T-1 (a), r0ze 2026-12-09 18:05; Q-503B3-1 (a)): the goal-card nudge also looks at the LANDING after
// joining. While a flight of the page's own is under way (the landing, its ease back out, the opening, a nudge) clearCard asks
// the redraw loop to look again shortly, so it looks once the camera has arrived; after a player's drag, pinch or a touch that
// halted a flight it never looks again at that place (cam.userMoved), and the 2-nudge cap / unfolded-card rules are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardLook, CARD_WAIT_MS } from '../demo/src/travelhud.mjs';
import { Camera, EASE } from '../../permutation-server/web/frontier/map/camera.mjs';

const HUD = readFileSync(new URL('../demo/src/travelhud.mjs', import.meta.url), 'utf8');
const line = start => { const i = HUD.indexOf(start); assert.ok(i > 0, `travelhud has: ${start}`); return HUD.slice(i, HUD.indexOf('\n', i)); };
// clearCard's own first gate, run as written: it returns 'waited' when it asked the loop to look again, 'on' when it went on
const WAIT = line("if (innerWidth < 760 && cardLook(cam) === 'wait')");
const gate = new Function('innerWidth', 'cam', 'loop', 'cardLook', 'CARD_WAIT_MS', `${WAIT.replace('return;', "return 'waited';")}\nreturn 'on';`);
const stubLoop = () => { const asks = []; return { asks, wakeIn: ms => asks.push(ms) }; };
const still = () => new Camera({ view: { x: 785, y: -213, zoom: 0.5 }, reduced: () => false });
// the landing after joining as the page flies it (fmap flyTo → setView auto: no userMoved), stepped frame by frame
const land = cam => cam.set({ x: 267, y: 1032, zoom: 0.725 }, { ms: 720, kind: 'fly', ease: EASE.inOutCubic });

test('the landing after joining: clearCard waits while it flies and looks once it has arrived', () => {
  const cam = still(), loop = stubLoop();
  assert.equal(cardLook(cam), 'look', 'at rest where the page put it');
  assert.equal(gate(390, cam, loop, cardLook, CARD_WAIT_MS), 'on');
  land(cam);
  assert.equal(cam.moving, true);
  let frames = 0;
  for (let t = 0; cam.moving && frames < 200; t += 16, frames++) {
    assert.equal(cardLook(cam), 'wait', `frame ${frames}: the page's own flight`);
    assert.equal(gate(390, cam, loop, cardLook, CARD_WAIT_MS), 'waited');
    cam.step(t);
  }
  assert.equal(cam.moving, false, 'the landing arrives');
  assert.equal(loop.asks.length, frames, 'a look again asked at every look during the flight');
  assert.ok(loop.asks.every(ms => ms === CARD_WAIT_MS && ms > 0 && ms <= 250), 'soon, not every frame on its own');
  // the wake after arrival: the camera rests where the page put it → clearCard goes on to its look (a new place: nudges from 0)
  assert.equal(cardLook(cam), 'look');
  assert.equal(gate(390, cam, loop, cardLook, CARD_WAIT_MS), 'on');
  assert.equal(loop.asks.length, frames, 'no more asks at rest (nothing runs on a resting page)');
  // and the ease back out after the landing's hold (fmap landingBack, auto) is waited for the same way
  cam.set({ x: 300, y: 1100, zoom: 0.5 }, { ms: 1100, kind: 'fly' });
  assert.equal(gate(390, cam, loop, cardLook, CARD_WAIT_MS), 'waited');
});

test('a player drag, pinch or a touch that halts the landing: no look again, never at that place', () => {
  // a drag: fmap setView without auto marks the camera as the player's
  const drag = still(), l1 = stubLoop();
  drag.userMoved = true; drag.set({ x: 700, y: -150 }, { ms: 150 });
  assert.equal(cardLook(drag), 'skip');
  assert.equal(gate(390, drag, l1, cardLook, CARD_WAIT_MS), 'on', 'goes on only to the old gate, which returns on userMoved');
  assert.equal(l1.asks.length, 0, 'no look again asked');
  for (let t = 0; drag.moving; t += 16) drag.step(t);
  assert.equal(cardLook(drag), 'skip', 'and not once it has stopped either');
  // a finger on the map during the landing: fmap halts the flight and marks userMoved (touch handler)
  const touch = still(), l2 = stubLoop();
  land(touch); touch.step(0); touch.step(16);
  assert.equal(gate(390, touch, l2, cardLook, CARD_WAIT_MS), 'waited');
  assert.ok(touch.halt()); touch.userMoved = true;
  assert.equal(cardLook(touch), 'skip');
  assert.equal(gate(390, touch, l2, cardLook, CARD_WAIT_MS), 'on');
  assert.equal(l2.asks.length, 1, 'only the ask from before the touch');
  // desktop / a phone held sideways (≥ 760 px): the nudge is off, nothing asked
  const desk = still(), l3 = stubLoop();
  land(desk);
  assert.equal(gate(1440, desk, l3, cardLook, CARD_WAIT_MS), 'on');
  assert.equal(l3.asks.length, 0);
  assert.equal(cardLook(null), 'skip');
  assert.equal(cardLook({}), 'skip');
});

test('the page: the wait comes first in clearCard, the old rules (player move, 2 nudges, unfolded card) stay as they were', () => {
  const at = HUD.indexOf('function clearCard()'), body = HUD.slice(at, HUD.indexOf('\n  }\n', at));
  const w = body.indexOf(WAIT), old = body.indexOf('if (innerWidth >= 760 || !cam?.view || cam.userMoved || cam.moving ');
  assert.ok(w > 0 && old > w, 'the wait sits right before the old gate in clearCard');
  assert.ok(body.indexOf('const cam = map?.cam;') < w);
  assert.match(WAIT, /\{ loop\.wakeIn\(CARD_WAIT_MS\); return; \}$/);
  assert.match(body, /if \(cardPans >= 2\) \{ marks\.dataset\.clear = `\$\{cardPans\}:full`; return; \}/, 'at most 2 nudges per placement');
  assert.match(body, /if \(at !== cardMine\) cardPans = 0;/, 'a new place the page put the camera (the landing) starts from 0');
  assert.match(body, /if \(!card\.classList\.contains\('folded'\)\) \{ marks\.dataset\.clear = 'unfolded'; return; \}/, 'none with the card unfolded');
  assert.match(body, /cardPans\+\+;\n    const w = cam\.view; cardMine = `\$\{w\.x\}\|\$\{w\.y\}\|\$\{w\.zoom\}`;\n(?:    \/\/[^\n]*\n)*    cardKey = '';\n    loop\.wake\(\);/, 'after a nudge the old key is forgotten: the page putting the camera back where it was before the nudge is looked at again');
  assert.match(body, /map\.setView\(\{ x: v\.x \+ b\.x - a\.x, y: v\.y \+ b\.y - a\.y, zoom: v\.zoom \}, \{ auto: true, /, 'the nudge itself is the page\'s (auto)');
});
