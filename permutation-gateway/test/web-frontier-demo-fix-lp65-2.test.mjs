// fix-lp65-2 (reports/loop-play65.md BREAK-2; owner Q-FLP652-1 (a), inbox 2026-12-06-0730): a castle the player counts is
// taken by a rival host that arrived on turn N, but the battle is resolved only at N+2 (+64 game s: the program's reveal
// window — one whole turn — and the seed; liveworld.mjs resolveAt). Loop-play65 j3/p7: Ember reached Borealis's castle at
// 143; t144 read "You: hold 3/3 flag castles, about 1 turn", t145 "being confirmed", then "flag castles 2/3 held long".
// The timing is kept (moving the resolve changes the game: reports/fix-lp65-2.md). While a REVEALED rival arrival stands
// on a castle the player counts and its turn is not resolved yet, the player's half shows the count only (the fix-lp63
// form: no "about N turns", no "being confirmed"). No new text.
// The seeded game: the walletless demo as boot.mjs makes it, the player Fjordal; at turn 101 a 160-troop host of the
// player stands on each foreign castle (testPlay.placeHost, the premise of a castles player). Borealis's host arrives on
// Borealis's castle (0,1) at 118 — revealed at 119 +2 s, resolved at 120 +64 s, the castle Borealis's since 118.
// Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as H from '../demo/src/goalhud.mjs';

const ME = 5;
const own = (g, t) => H.raceLine(H.raceModel(g), t).split(' · ').pop();
async function game() {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true,
    goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen(); real += 4000; live.clock();
  assert.equal(live.testPlay.join(ME).ok, true);
  real += 6000; live.clock();
  const looks = [];
  let placed = false, g;
  for (let i = 0; i < 2000; i++) {
    real += 1200; live.clock();   // a tenth of a turn: the page polls about every second
    g = live.goal();
    if (!placed && g.turn >= 101) { placed = true; for (const c of g.castles.filter(c => c.nation !== ME)) assert.equal(live.testPlay.placeHost({ p: c.p, q: c.q, tile: c.tile }, 160).ok, true); }
    looks.push({ into: live.summary().into, g });
    if (g.result) break;
  }
  return { looks, g };
}
const G = await game();
const isB = c => c.p === 0 && c.q === 1;   // Borealis's castle

test('the seeded game: Borealis\'s arrival at 118 takes the castle the player held since 101; resolved at 120, stamped 118', () => {
  const first = G.looks.find(x => (x.g.arriving ?? []).some(a => isB(a) && a.bell === 118 && a.nation === 1));
  assert.ok(first, 'the arrival is in the goal record once revealed');
  assert.equal(first.g.turn, 119, 'revealed in the turn after its arrival');
  const before = G.looks.filter(x => x.g.turn === 119 || (x.g.turn === 120 && x.g.castles.find(isB).holder === ME));
  assert.ok(before.length > 10);
  for (const x of before) assert.equal(x.g.castles.find(isB).holder, ME);
  const after = G.looks.find(x => x.g.turn >= 119 && x.g.castles.find(isB).holder === 1);
  assert.deepEqual([after.g.turn, after.g.castles.find(isB).since], [120, 118], 'the battle comes two turns later, stamped with its turn');
  assert.deepEqual(after.g.arriving, []);
  assert.deepEqual([G.g.result.state, G.g.result.bell, G.g.result.nations], ['lost', 151, [1, 4]]);
});

test('BREAK-2 / Q-FLP652-1 (a): while the revealed arrival is unresolved the player\'s half is the count only (EN + JA)', () => {
  const pending = G.looks.filter(x => x.g.turn >= 119 && x.g.castles.find(isB).holder === ME && x.g.turn <= 120);
  assert.ok(pending.length > 10);
  for (const x of pending) {
    assert.equal(own(x.g, H.TEXT.en), 'You: hold 3/3 flag castles', `t${x.g.turn}+${x.into}`);
    const ja = own(x.g, H.TEXT.ja);
    assert.match(ja, /^あなた：/);
    assert.doesNotMatch(ja, /確かめています|約|ターン/, `t${x.g.turn}+${x.into}: ${ja}`);
  }
  // what the line said before (loop-play65: "about 1 turn", then "being confirmed"): the same look without the arrival
  const t119 = pending[0].g, t120 = pending.find(x => x.g.turn === 120).g;
  assert.equal(own({ ...t119, arriving: [] }, H.TEXT.en), 'You: hold 3/3 flag castles, about 2 turns');
  assert.equal(own({ ...t120, arriving: [] }, H.TEXT.en), 'You: hold 3/3 flag castles, about 1 turn');
});

test('the countdown is shown again outside the window; no new text', () => {
  const t118 = G.looks.filter(x => x.g.turn === 118).at(-1).g;
  assert.equal(own(t118, H.TEXT.en), 'You: hold 3/3 flag castles, about 3 turns');
  // every own half of the game is one the old line could say too (count-only is the fix-lp63 form)
  for (const x of G.looks) {
    const r = H.raceModel(x.g);
    if (!r?.you?.late) continue;
    assert.equal(own(x.g, H.TEXT.en), H.TEXT.en.raceYou(H.raceWords(r.you, H.TEXT.en, true), null));
  }
});

test('only a rival\'s arrival on a castle the player counts: the record\'s other arrivals change nothing', () => {
  const g = G.looks.find(x => x.g.turn === 119).g, a = g.arriving.find(isB);
  assert.equal(H.castleUnderArrival(g), true);
  assert.equal(H.castleUnderArrival({ ...g, arriving: [{ ...a, nation: ME }] }), false, 'the player\'s own host');
  const notMine = g.castles.find(c => c.holder !== ME);
  assert.equal(H.castleUnderArrival({ ...g, arriving: [{ p: notMine.p, q: notMine.q, tile: notMine.tile, bell: a.bell, nation: 2 }] }), false, 'a castle the player does not hold');
  assert.equal(H.castleUnderArrival({ ...g, arriving: undefined }), false, 'an older record');
  assert.equal(own({ ...g, arriving: [{ ...a, nation: ME }] }, H.TEXT.en), 'You: hold 3/3 flag castles, about 2 turns');
});
