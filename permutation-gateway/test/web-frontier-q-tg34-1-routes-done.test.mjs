// Q-TG34-1 (a) (owner r0ze 2026-12-04 09:02: all remaining questions = the recommended option; inbox
// 2026-12-03-0209-test-gaps-34-questions.md). After the game ended by ANOTHER path (idle Dunmar, Fjordal's castles), the
// demo's council routes still took a pledge and an aid: 80 Food left the village as a caravan that never arrived (the
// world stops judging the council with the result). Now the three routes answer `Done` once any result is in — the same
// answer as after an election (test-gaps-34 C3/C4) — and nothing leaves the village. Only direct route calls reach this:
// the card has no aid / vote button after a result. Key-free: the keyless headless game, no socket, nothing signed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { game } from '../demo/goal-playtest.mjs';

const ALL = { science: true, economy: true, exploration: true, diplomacy: true };

test('Q-TG34-1 (a): a game lost to the castles — after the result the council, aid and mediation routes answer Done and the village keeps its goods', async () => {
  const asks = []; let end = null, before = null, after = null, req = null;
  const r = await game({ nation: 3, strategy: 'idle', ...ALL, turns: 400, after: 12, onLook: live => {
    const g = live.goal();
    if (!g.result) { const open = (g.diplomacy?.requests ?? []).find(x => x.lack > 0); if (open) req = open.id; return; }
    end ??= g.result;
    if (!asks.length && g.turn - g.result.bell >= 3) {
      before = structuredClone(g.diplomacy.village);
      const open = (g.diplomacy?.requests ?? []).find(x => x.lack > 0);
      for (const [path, body] of [['/gw/f/sample/council', { vote: 1, buy: 1 }], ['/gw/f/sample/aid', { request: open?.id ?? req ?? 1 }], ['/gw/f/sample/mediate', { a: 1, b: 2 }]]) asks.push(live.relay('POST', path, body));
    } else if (asks.length && !after) after = 'next';
    else if (after === 'next') after = structuredClone(g.diplomacy.village);
  } });
  const said = (await Promise.all(asks)).map(x => x?.body ?? x);
  assert.equal(r.paths, 'territory'); assert.ok(end && !end.nations.includes(3), JSON.stringify(end));
  assert.equal(said.length, 3, 'the three routes were asked after the result');
  assert.deepEqual(said.map(x => [x.ok, x.code]), [[false, 'Done'], [false, 'Done'], [false, 'Done']], JSON.stringify(said));
  assert.ok(said.every(x => Number.isInteger(x.turn)), 'the answer names the turn, as every refusal does');
  assert.ok(Array.isArray(after), 'a look after the asks');
  // the village's stores only grow (nothing left as a caravan): no material is lower than before the asks
  after.forEach((v, i) => assert.ok(v >= before[i], `material ${i}: ${before[i]} → ${v}`));
  assert.ok(!r.dip.log.some(x => x.bell > end.bell && x.from === 3), 'no council line of the player after the result');
});
