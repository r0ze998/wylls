// The agent wallet's MCP server (mcp/agent-mcp.mjs) when the relay or the herald answers HTTP 200 without a JSON object: a
// proxy's HTML page, an empty body, `null`. Such an answer is an error for every tool, never a successful `null`; for
// agent_act it also says that the same requestId must be used again, because the action may have reached the relay.
// Keyless: a fake fetch answers, nothing is sent anywhere, and the only import is mcp/agent-mcp.mjs (node builtins).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAgentMcp } from '../mcp/agent-mcp.mjs';

const CAP = 'capability-of-this-test-only', VIEW = '{"agentId":"agent-1","village":[1,0,2]}';
const NOT_OBJECTS = ['<html>proxy</html>', '', 'null', '[]', '"text"', '7'];
const ACT = { requestId: 'decision-0001', policyVersion: 1, modeEpoch: 0, action: { name: 'Harvest' } };
/** The server over a fetch whose every answer is HTTP 200 with the next of `bodies` (the last one again and again). */
function serverOf(...bodies) {
  const asked = [];
  const fetch = async (url, init = {}) => {
    const body = bodies[Math.min(asked.length, bodies.length - 1)];
    asked.push(`${init.method ?? 'GET'} ${String(url).replace(/^http:\/\/(relay|herald)\.test/, '$1')}`);
    return { status: 200, json: async () => JSON.parse(body) };
  };
  const s = createAgentMcp({ relay: 'http://relay.test', agentId: 'agent-1', capability: CAP, herald: 'http://herald.test', fetch });
  return { asked, call: async (name, args = {}) => (await s.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result };
}
const READS = [['agent_view', {}, 'RelayError'], ['agent_terms', {}, 'RelayError'], ['agent_whoami', {}, 'RelayError'], ['world_read', { what: 'season' }, 'HeraldError'], ['world_read', { what: 'province', p: 1, q: 0 }, 'HeraldError']];

test('a read that answers 200 without a JSON object is an error, never a successful null', async () => {
  for (const body of NOT_OBJECTS) {
    const { asked, call } = serverOf(body);
    for (const [name, args, code] of READS) {
      const r = await call(name, args), what = `${name} ${JSON.stringify(body)}`;
      assert.equal(r.isError, true, what); assert.equal(r.structuredContent.error.code, code, what);
      assert.ok(!JSON.stringify(r).includes(CAP), 'the capability never comes back');
    }
    assert.deepEqual(asked, ['GET relay/f/agent?id=agent-1', 'GET relay/f/agent/terms', 'POST relay/f/agent/whoami', 'GET herald/h/season', 'GET herald/h/province/1,0/latest'], 'each asked once, as before');
  }
});

test('a read that answers 200 with a JSON object is passed on unchanged', async () => {
  const { call } = serverOf(VIEW);
  for (const [name, args] of READS) { const r = await call(name, args); assert.equal(r.isError, false, name); assert.deepEqual(r.structuredContent, JSON.parse(VIEW)); }
});

test('agent_act: an unreadable view sends no action; an unreadable answer to the action asks for the same requestId again', async () => {
  for (const body of NOT_OBJECTS) {
    const first = serverOf(body), a = await first.call('agent_act', ACT);
    assert.deepEqual([a.isError, a.structuredContent.error.code], [true, 'RelayError'], JSON.stringify(body));
    assert.deepEqual(first.asked, ['GET relay/f/agent?id=agent-1'], 'nothing was sent');
    const second = serverOf(VIEW, body), b = await second.call('agent_act', ACT);
    assert.deepEqual([b.isError, b.structuredContent.error.code, b.structuredContent.error.retrySameRequestId], [true, 'RelayError', true], JSON.stringify(body));
    assert.deepEqual(second.asked, ['GET relay/f/agent?id=agent-1', 'POST relay/f/agent/action']);
    assert.ok(!JSON.stringify([a, b]).includes(CAP));
  }
});

test('agent_act: a readable answer is passed on as before, done or refused', async () => {
  for (const [res, isError] of [[{ ok: true, status: 'confirmed' }, false], [{ ok: false, status: 'refused', error: { code: 'PolicyDenied' } }, true]]) {
    const r = await serverOf(VIEW, JSON.stringify(res)).call('agent_act', ACT);
    assert.equal(r.isError, isError); assert.deepEqual(r.structuredContent, res);
  }
});
