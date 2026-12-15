// seat-carve (carved from #745 by the Cursor agent; the Demo USDC pot untouched): a rival seat held for a ruler brought in
// through the local bridge (mcp/tab-mcp.mjs). In the world: POST /gw/f/sample/pact {op:'hold'} stops that seat's persona,
// {op:'seat'} queues its orders for the next turn step; the record names the rulers only at the end and only when a seat
// was held. On the result screen: the Mask-Off card says "Outside AI". A match with no hold is the match it always was.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as GP from '../demo/src/guesspin.mjs';
import * as WR from '../demo/src/warresult.mjs';
import { bridgePort } from '../demo/src/seatbridge.mjs';

const TURN = 12;
async function world({ nation = 0, seed = 1 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    seed, war: true, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null)?.ok);
  return { live, step, end: () => { while (!live.goal().result) step(TURN * 1000); } };
}
const post = (w, body) => w.live.relay('POST', '/gw/f/sample/pact', body).then(r => r.body);

test('a held rival seat is unnamed during the match; its persona stops; its queued orders land on a turn step; the Mask-Off says Outside AI', async () => {
  const w = await world();
  assert.equal(w.live.goal().pact.rulers, undefined, 'no ruler list while the match is open');
  assert.equal((await post(w, { op: 'hold', nation: 0 })).ok, false, 'the player\'s own seat cannot be held');
  assert.equal((await post(w, { op: 'hold', nation: 9 })).ok, false);
  assert.equal((await post(w, { op: 'seat', nation: 2, do: 'say', phrase: 1 })).ok, false, 'a seat not held takes no order');
  assert.equal((await post(w, { op: 'hold', nation: 1 })).ok, true);
  assert.equal((await post(w, { op: 'hold', nation: 1 })).ok, true, 'holding again changes nothing');
  const castle = w.live.goal().castles.find(c => c.nation === 3);
  // (seat-pace, Q-V753-1 b: the built-in rulers' pace) a march before turn 8 is refused; the diplomacy below is not paced
  const early = await post(w, { op: 'seat', nation: 1, do: 'march', p: castle.p, q: castle.q, tile: castle.tile });
  assert.deepEqual([early.ok, early.code, early.nextMarchTurn], [false, 'TooEarly', 8]);
  assert.equal((await post(w, { op: 'seat', nation: 1, do: 'offer', to: 2, kind: 'ally' })).ok, false, 'an alliance offer without a share is refused');
  assert.equal((await post(w, { op: 'seat', nation: 1, do: 'offer', to: 2, kind: 'ally', share_pct: 35 })).queued, true);
  assert.equal((await post(w, { op: 'seat', nation: 1, do: 'say', phrase: 1, text: 'free text' })).queued, true, 'extra fields are dropped, not carried');
  assert.equal((await post(w, { op: 'seat', nation: 1, do: 'chat', text: 'hi' })).ok, false, 'no free-text order');
  assert.equal(w.live.goal().pact.rulers, undefined, 'still unnamed after the orders');
  const turn = () => w.live.goal().turn - w.live.goal().posted;
  while (turn() < 8) w.step(TURN * 1000);
  assert.equal((await post(w, { op: 'seat', nation: 1, do: 'march', p: castle.p, q: castle.q, tile: castle.tile })).queued, true);
  w.step(TURN * 1000);
  w.end();
  const g = w.live.goal();
  assert.deepEqual(g.pact.rulers, ['human', 'agent', 'builtin', 'builtin', 'builtin', 'builtin']);
  const dbg = w.live.war.personas();
  assert.deepEqual(dbg.held, [1]);
  assert.ok(!dbg.log.some(x => x.nation === 1 && x.what !== 'seat'), 'the dealt persona did not act for the held seat');
  assert.ok(dbg.log.some(x => x.nation === 1 && x.what === 'seat'), 'the held seat\'s own march was applied on a turn step');
  assert.ok(g.pot, 'the pot is still in the record (seat-carve keeps the Demo USDC pot)');
  const personas = [0, 1, 2, 3, 4, 5].map(n => w.live.persona(n));
  const m = WR.revealModel({ me: 0, personas, rulers: g.pact.rulers, guess: GP.setPin(GP.createGuess(), 1, 'opportunist', 1), log: w.live.pactLog() });
  const card = m.cards.find(c => c.nation === 1);
  assert.equal(card.kind, 'agent');
  assert.equal(card.persona, null);
  assert.equal(card.hit, null, 'a personality pin on a brought-in seat is neither right nor wrong');
  assert.equal(m.score.of, 4, 'a brought-in seat is not one of the personality pins');
  assert.ok(m.cards.filter(c => !c.you && c.nation !== 1).every(c => c.kind === undefined));
  const html = WR.revealHtml(m, 'en', { name: n => `N${n}` });
  assert.match(html, /N1 — Outside AI/);
  assert.equal((html.match(/data-dw-kind="agent"/g) ?? []).length, 1);
  assert.match(html, /AI “The /);
  assert.match(WR.revealHtml(m, 'ja', { name: n => `国${n}` }), /国1 — 外部のAI/);
  assert.ok(!/wallet|connect|sign.?up|USDC|token/i.test(html), 'no wallet / connect / sign-up word on the card');
});

test('no hold: the record has no ruler list and the Mask-Off model is the one it always was (no kind field, no Outside AI)', async () => {
  const w = await world({ seed: 3 });
  w.end();
  const g = w.live.goal();
  assert.equal(g.pact.rulers, undefined);
  assert.equal(w.live.war.personas().held, undefined);
  const personas = [0, 1, 2, 3, 4, 5].map(n => w.live.persona(n));
  const a = WR.revealModel({ me: 0, personas, guess: GP.createGuess(), log: w.live.pactLog() });
  const b = WR.revealModel({ me: 0, personas, rulers: g.pact.rulers ?? null, guess: GP.createGuess(), log: w.live.pactLog() });
  assert.deepEqual(b, a);
  assert.doesNotMatch(WR.revealHtml(b, 'en'), /Outside AI|data-dw-kind/);
});

test('the button\'s port: default 17331, ?bridge=N, ?bridge=0 hides it, filming mode (?film=1) hides it', () => {
  assert.equal(bridgePort(''), 17331);
  assert.equal(bridgePort('?war=1&bridge=41881'), 41881);
  assert.equal(bridgePort('?bridge=0'), 0);
  assert.equal(bridgePort('?bridge=nope'), 17331);
  assert.equal(bridgePort('?war=1&film=1'), 0);
});
