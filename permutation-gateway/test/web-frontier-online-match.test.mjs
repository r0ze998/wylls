// Online match: several people, one war. Each browser calls its own nation "you". The villages are the
// same on every browser. The same orders at the same moment make the same castles. Until the end the
// record does not say who is a person. At the end the Mask-Off does.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as GP from '../demo/src/guesspin.mjs';
import * as WR from '../demo/src/warresult.mjs';
import { assignSeats, lobbyView, onlineCopy, LEAK, roomCode, validCode } from '../demo/src/matchroom.mjs';
import { beginMatch, applyOrder, snapshot, sameWorld, presentGoal, orderAllowed, asOrder } from '../demo/src/matchsync.mjs';

const TURN = 12;
async function make({ seed = 4, bells = 10 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, seed, war: { matchBells: bells }, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  return { live, step };
}

test('seats: a preference that is free is kept, a clash takes the lowest free nation, the lobby shows a count only', () => {
  const seats = assignSeats([
    { id: 'a', pref: 2, at: 1 },
    { id: 'b', pref: 2, at: 2 },
    { id: 'c', pref: null, at: 3 },
  ]);
  assert.deepEqual(seats, [{ id: 'a', nation: 2 }, { id: 'b', nation: 0 }, { id: 'c', nation: 1 }]);
  assert.equal(assignSeats(Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, pref: null, at: i }))).length, 6);
  const view = lobbyView({ phase: 'lobby', seated: 2, leftMs: 3500 });
  assert.deepEqual(view, { phase: 'lobby', seated: 2, capacity: 6, leftMs: 4 });
  assert.equal(JSON.stringify(view).includes('nation'), false);
  for (const lang of ['en', 'ja']) {
    const t = onlineCopy(lang);
    const text = [t.title, t.hint, t.seats(2, 6), t.soon(4), t.you('Borealis'), t.open, t.orders].join('\n');
    assert.equal(LEAK.test(text), false, text);
  }
  assert.equal(validCode(roomCode(() => 1)), true);
  assert.equal(orderAllowed({ op: 'for', nation: 2, do: 'offer', to: 0, kind: 'ally', share_pct: 35 }, { nation: 2, humans: [0, 2] }), true);
  assert.equal(orderAllowed({ op: 'live', nation: 2, do: 'build', item: 0 }, { nation: 2, humans: [0, 2] }), true);
  assert.equal(orderAllowed({ op: 'live', nation: 0, do: 'build', item: 0 }, { nation: 2, humans: [0, 2] }), false);
  assert.equal(orderAllowed({ op: 'hold', nation: 4 }, { nation: 2, humans: [0, 2] }), true);
  assert.equal(orderAllowed({ op: 'hold', nation: 2, kind: 'human' }, { nation: 2, humans: [0, 2] }), false);
  assert.deepEqual(asOrder({ op: 'offer', to: 3, kind: 'ally', share_pct: 20 }, 2), { op: 'for', nation: 2, do: 'offer', to: 3, kind: 'ally', share_pct: 20 });
});

test('two browsers, one war: the same orders make the same castles, a person who leaves is still a person at the Mask-Off', async () => {
  const a = await make({ seed: 9, bells: 8 });
  const b = await make({ seed: 9, bells: 8 });
  const humans = [0, 3];
  assert.equal((await beginMatch(a.live, { view: 0, humans })).ok, true);
  assert.equal((await beginMatch(b.live, { view: 3, humans })).ok, true);
  assert.equal(a.live.goal().player, 0);
  assert.equal(b.live.goal().player, 3);
  assert.equal(a.live.summary().me.nation, 0);
  assert.equal(b.live.summary().me.nation, 3);
  assert.deepEqual(a.live.testPlay.seats().map(s => s.village), b.live.testPlay.seats().map(s => s.village));
  assert.notDeepEqual(a.live.testPlay.seats()[0].village, a.live.testPlay.seats()[1].village);
  assert.equal(a.live.goal().pact?.rulers, undefined, 'no ruler list while the match is open');
  const castle = a.live.goal().castles.find(c => c.nation === 1);
  const other = a.live.goal().castles.find(c => c.nation === 2);
  const march = (nation, c) => ({ op: 'for', nation, do: 'march', p: c.p, q: c.q, tile: c.tile });
  const build = nation => ({ op: 'live', nation, do: 'build', item: 0 });
  for (const live of [a.live, b.live]) {
    assert.equal((await applyOrder(live, build(0))).ok, true);
    assert.equal((await applyOrder(live, build(3))).ok, true);
    assert.equal((await applyOrder(live, march(0, castle))).ok, true);
    assert.equal((await applyOrder(live, march(3, other))).ok, true);
  }
  for (let i = 0; i < 4; i++) { a.step(TURN * 1000); b.step(TURN * 1000); }
  assert.equal(sameWorld(a.live.goal(), b.live.goal()), true, JSON.stringify(snapshot(a.live.goal())) + ' vs ' + JSON.stringify(snapshot(b.live.goal())));
  assert.deepEqual(a.live.testPlay.seats(), b.live.testPlay.seats());
  for (const n of [0, 3]) {
    const seat = a.live.testPlay.seats().find(s => s.nation === n);
    assert.ok(seat.plots.length + seat.queue.length > 0, `nation ${n} built on both worlds`);
    assert.ok(seat.marches > 0, `nation ${n} marched on both worlds`);
  }
  assert.equal((await applyOrder(a.live, { op: 'release', nation: 3 })).ok, true);
  assert.equal((await applyOrder(b.live, { op: 'release', nation: 3 })).ok, true);
  for (let i = 0; i < 8; i++) { a.step(TURN * 1000); b.step(TURN * 1000); }
  const ga = a.live.goal(), gb = b.live.goal();
  assert.equal(sameWorld(ga, gb), true);
  assert.ok(ga.result, 'the short match ended');
  assert.deepEqual(ga.pact.rulers, gb.pact.rulers);
  assert.equal(ga.pact.rulers[0], 'human');
  assert.equal(ga.pact.rulers[3], 'human', 'a person who left is still named a person');
  assert.equal(ga.pact.rulers.filter(x => x === 'builtin').length, 4);
  assert.equal(ga.pact.rulers.includes('agent'), false);
  const shown = presentGoal(ga, 3);
  assert.equal(shown.player, 3);
  assert.equal(shown.pact.rulers, ga.pact.rulers);
  const personas = [0, 1, 2, 3, 4, 5].map(n => a.live.persona(n));
  const model = WR.revealModel({ me: 3, personas, rulers: ga.pact.rulers, guess: GP.createGuess(), log: a.live.pactLog() });
  const html = WR.revealHtml(model, 'en', { name: n => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][n] });
  assert.match(html, /Aster — Human/);
  assert.match(html, /data-dw-kind="human"/);
  assert.match(html, /AI “/);
  assert.equal(html.includes('Outside AI'), false);
  const card = model.cards.find(c => c.nation === 0);
  assert.equal(card.kind, 'human');
  assert.equal(card.persona, null);
});
