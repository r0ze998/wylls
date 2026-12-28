// Langfuse hooks: unconfigured env is a no-op (no fetch); configured env posts
// an ingestion batch and still swallows network errors.
import test from 'node:test';
import assert from 'node:assert/strict';
import { langfuseConfigured, traceLlmCall, traceMcpTurn } from '../../scripts/observability/langfuse.mjs';

test('absent keys: not configured, no fetch', async () => {
  const env = {};
  assert.equal(langfuseConfigured(env), false);
  let fetches = 0;
  const fetchImpl = async () => { fetches += 1; throw new Error('should not fetch'); };
  const a = await traceLlmCall({ name: 't', env, fetchImpl, latencyMs: 3, usage: { inputTokens: 1, outputTokens: 2 } });
  const b = await traceMcpTurn({ tool: 'submit_orders', env, fetchImpl, latencyMs: 4, turn: 1 });
  assert.equal(a.skipped, true);
  assert.equal(b.skipped, true);
  assert.equal(fetches, 0);
});

test('partial keys stay a no-op', async () => {
  let fetches = 0;
  const fetchImpl = async () => { fetches += 1; return { ok: true, status: 200 }; };
  const onlyPublic = await traceLlmCall({ env: { LANGFUSE_PUBLIC_KEY: 'pk' }, fetchImpl });
  const onlySecret = await traceMcpTurn({ env: { LANGFUSE_SECRET_KEY: 'x' }, fetchImpl });
  assert.equal(onlyPublic.skipped, true);
  assert.equal(onlySecret.skipped, true);
  assert.equal(fetches, 0);
});

test('configured keys post ingestion with token and latency fields', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 207 };
  };
  const env = { LANGFUSE_PUBLIC_KEY: 'pk-test', LANGFUSE_SECRET_KEY: 'not-a-real-value', LANGFUSE_BASE_URL: 'https://cloud.langfuse.com' };
  const r = await traceLlmCall({
    name: 'citizens.llm.complete',
    model: 'gemma-4-26b-a4b-it',
    usage: { prompt_tokens: 11, completion_tokens: 7 },
    latencyMs: 42,
    metadata: { alias: 'gemma-4-26b-a4b-it', archetype: 'citizen' },
    env,
    fetchImpl,
  });
  assert.equal(r.skipped, false);
  assert.equal(r.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://cloud.langfuse.com/api/public/ingestion');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.batch[0].type, 'trace-create');
  assert.equal(body.batch[1].type, 'generation-create');
  assert.equal(body.batch[1].body.usage.input, 11);
  assert.equal(body.batch[1].body.usage.output, 7);
  assert.equal(body.batch[0].body.metadata.latencyMs, 42);
});

test('a tracing network error does not throw', async () => {
  const env = { LANGFUSE_PUBLIC_KEY: 'pk-test', LANGFUSE_SECRET_KEY: 'not-a-real-value' };
  const r = await traceMcpTurn({
    tool: 'send_diplomacy',
    env,
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(r.ok, false);
  assert.equal(r.skipped, false);
});
