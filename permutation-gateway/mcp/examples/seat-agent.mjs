// A small rule-based ruler for one seat of an open Wylls tab. No model and no free text: it reads get_match_state
// and sends marches and the fixed diplomacy. The test permutation-gateway/test/tab-mcp.test.mjs runs this function
// through the bridge for a whole match. Pointing a real MCP client at mcp/tab-mcp.mjs is the same six tools.
//
//   node permutation-gateway/mcp/examples/seat-agent.mjs --cmd "node permutation-gateway/mcp/tab-mcp.mjs --nation 1"
// The demo tab has to be open and its "Open a seat" button pressed (or the test's stand-in page connected).

const RID = /^[A-Za-z0-9._:-]{8,100}$/;

/**
 * Play until the match ends. `call(name, args)` is tools/call and returns `{out, isError}`.
 * One march a turn at a castle the seat does not hold, one alliance offer (share 35) from turn 10,
 * one betrayal from turn 40 if an alliance is standing, then commit. → `{result, acts}`.
 */
export async function playSeat(call, { maxTurns = 90 } = {}) {
  let n = 0, offered = false, betrayed = false, acts = 0;
  const rid = tag => { const id = `${tag}-${String(++n).padStart(6, '0')}`; if (!RID.test(id)) throw new Error('request id'); return id; };
  for (let i = 0; i < maxTurns; i++) {
    const { out: s } = await call('get_match_state', {});
    if (!s?.match) return { result: s, acts };
    if (s.match.phase === 'ended' || s.result) break;
    const me = s.you.nation, turn = s.match.turn;
    const castle = (s.castles ?? []).find(c => c.holder !== me);
    if (castle) {
      acts++;
      await call('submit_orders', { requestId: rid('march'), turn, orders: [{ kind: 'march', p: castle.p, q: castle.q, tile: castle.tile }] });
    }
    if (!offered && turn >= 10) {
      const to = [0, 1, 2, 3, 4, 5].find(x => x !== me);
      acts++;
      await call('send_diplomacy', { requestId: rid('offer'), turn, action: { op: 'offer', to, kind: 'ally', share_pct: 35 } });
      offered = true;
    }
    if (!betrayed && turn >= 40) {
      const p = (s.diplomacy?.pacts ?? []).find(x => x.kind === 'ally' && (x.a === me || x.b === me));
      if (p) {
        acts++;
        await call('send_diplomacy', { requestId: rid('betray'), turn, action: { op: 'betray', to: p.a === me ? p.b : p.a } });
        betrayed = true;
      }
    }
    if (turn >= 65 && i % 7 === 0) await call('place_deduction_pin', { requestId: rid('pin'), turn, nation: (me + 1) % 6 === me ? 0 : (me + 1) % 6, guess: 'opportunist' });
    await call('submit_orders', { requestId: rid('commit'), turn, orders: [], commit: true });
  }
  const { out: result } = await call('get_match_result', {});
  return { result, acts };
}
