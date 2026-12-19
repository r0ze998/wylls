// AI General arena, Phase 1: agent-mcp.mjs's optional `fairPlay` (off by default) — for an agent that plays as an AI
// General through the agent wallet's MCP (the Phase 2 派遣 path): agent_act within the timeout of the last agent_view,
// a person's daily allowance, refused before the relay is asked. A stand-in relay over `fetch`; no port, no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgentMcp } from '../mcp/agent-mcp.mjs';
import { ARENA_FAIRPLAY } from '../src/frontier/arena/fairplay.mjs';

const T0 = Date.UTC(2026, 11, 11, 3);
function relay() {
  const actions = [];
  const fetch = async (url, init = {}) => {
    const reply = v => ({ status: 200, json: async () => v });
    if (url.includes('/f/agent/action')) { actions.push(JSON.parse(init.body).request); return reply({ ok: true, status: 'submitted' }); }
    return reply({ village: { p: 1, q: 2, site: 3 }, policyVersion: 1, modeEpoch: 0 });
  };
  return { actions, fetch };
}
const call = async (s, name, args = {}) => (await s.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
const act = (s, n) => call(s, 'agent_act', { requestId: `req-${String(n).padStart(4, '0')}`, policyVersion: 1, modeEpoch: 0, action: { name: 'Harvest' } });

test('agent-mcp fairPlay: view first, act within the timeout, one act per view, a person\'s daily allowance; off by default', async () => {
  let t = T0;
  const r = relay();
  const s = createAgentMcp({ relay: 'http://relay', agentId: 'ag-1', capability: 'cap-secret-0001', fetch: r.fetch, fairPlay: { actionTimeoutMs: ARENA_FAIRPLAY.actionTimeoutMs, actsPerDay: 2, now: () => t } });
  assert.equal((await act(s, 1)).structuredContent.error.code, 'ArenaViewFirst');
  await call(s, 'agent_view'); t += ARENA_FAIRPLAY.actionTimeoutMs;
  assert.equal((await act(s, 2)).isError, false);
  assert.equal((await act(s, 3)).structuredContent.error.code, 'ArenaViewFirst', 'one act per view');
  await call(s, 'agent_view'); t += ARENA_FAIRPLAY.actionTimeoutMs + 1;
  assert.equal((await act(s, 4)).structuredContent.error.code, 'ArenaActionTimeout');
  await call(s, 'agent_view'); assert.equal((await act(s, 5)).isError, false);
  await call(s, 'agent_view');
  const capped = (await act(s, 6)).structuredContent.error;
  assert.deepEqual([capped.code, capped.retryAt], ['ArenaDailyCap', (Math.floor(t / 86_400_000) + 1) * 86_400_000]);
  assert.equal(r.actions.length, 2, 'only the passed acts reached the relay');
  assert.throws(() => createAgentMcp({ relay: 'http://relay', agentId: 'a', capability: 'c', fairPlay: { actionTimeoutMs: 0, actsPerDay: 1 } }), /fairPlay/);
  // without fairPlay: unchanged (no view needed, no cap)
  const plain = createAgentMcp({ relay: 'http://relay', agentId: 'ag-1', capability: 'cap-secret-0001', fetch: relay().fetch });
  for (let i = 0; i < 3; i++) assert.equal((await act(plain, 10 + i)).isError, false);
});
