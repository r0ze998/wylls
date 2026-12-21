// Optional Langfuse tracing for Wylls LLM calls and MCP/agent turns.
// No-op unless LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are both set.
// LANGFUSE_BASE_URL defaults to https://cloud.langfuse.com (Cloud free tier).
// Never throws into the caller: a tracing failure is swallowed so play, tests
// and local residents keep their existing behaviour.
//
// Captures turn metadata, agent/archetype id, tool name, latency, and token
// usage. Prompt text is not sent (citizens/mind/llm.mjs never logs prompts).

const DEFAULT_BASE = 'https://cloud.langfuse.com';

export function langfuseConfigured(env = process.env) {
  return Boolean(env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY);
}

function baseUrl(env = process.env) {
  return String(env.LANGFUSE_BASE_URL || DEFAULT_BASE).replace(/\/+$/, '');
}

function usageFields(usage) {
  if (!usage || typeof usage !== 'object') return undefined;
  const input = usage.prompt_tokens ?? usage.inputTokens ?? usage.input ?? usage.prompt ?? null;
  const output = usage.completion_tokens ?? usage.outputTokens ?? usage.output ?? usage.completion ?? null;
  const total = usage.total_tokens ?? usage.total ?? (Number.isFinite(input) && Number.isFinite(output) ? input + output : null);
  const cacheRead = usage.cacheReadTokens ?? usage.prompt_tokens_details?.cached_tokens ?? usage.cache_read_input_tokens ?? null;
  const cacheWrite = usage.cacheWriteTokens ?? usage.cache_creation_input_tokens ?? null;
  const cost = usage.cost ?? usage.cliCostUsd ?? usage.totalCost ?? null;
  return {
    input: Number.isFinite(input) ? input : undefined,
    output: Number.isFinite(output) ? output : undefined,
    total: Number.isFinite(total) ? total : undefined,
    unit: 'TOKENS',
    ...(Number.isFinite(cacheRead) ? { inputCached: cacheRead } : {}),
    ...(Number.isFinite(cacheWrite) ? { outputCached: cacheWrite } : {}),
    ...(Number.isFinite(cost) ? { totalCost: cost } : {}),
  };
}

async function ingest(batch, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  if (!langfuseConfigured(env) || !batch.length) return { ok: true, skipped: true };
  const auth = Buffer.from(`${env.LANGFUSE_PUBLIC_KEY}:${env.LANGFUSE_SECRET_KEY}`).toString('base64');
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 2500);
  try {
    const res = await fetchImpl(`${baseUrl(env)}/api/public/ingestion`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Basic ${auth}` },
      body: JSON.stringify({ batch }),
      signal: ac.signal,
    });
    return { ok: res.ok, status: res.status, skipped: false };
  } catch (e) {
    return { ok: false, skipped: false, error: String(e?.message ?? e).slice(0, 120) };
  } finally {
    clearTimeout(timer);
  }
}

function ids() {
  const traceId = `wylls-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return { traceId, eventId: `${traceId}-e` };
}

/** Trace one LLM completion. Safe to call without await (`void traceLlmCall(...)`). */
export async function traceLlmCall({
  name = 'llm.complete',
  model = null,
  usage = null,
  latencyMs = null,
  metadata = {},
  error = null,
  env = process.env,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!langfuseConfigured(env)) return { ok: true, skipped: true };
  const { traceId, eventId } = ids();
  const now = new Date().toISOString();
  const agentId = metadata.agentId ?? metadata.archetype ?? metadata.alias ?? null;
  const batch = [
    {
      id: `${eventId}-trace`,
      type: 'trace-create',
      timestamp: now,
      body: {
        id: traceId,
        name,
        timestamp: now,
        metadata: { ...metadata, agentId, latencyMs, error: error ? String(error).slice(0, 200) : null },
        tags: ['wylls', 'llm'],
      },
    },
    {
      id: `${eventId}-gen`,
      type: 'generation-create',
      timestamp: now,
      body: {
        id: `${traceId}-gen`,
        traceId,
        name,
        model: model ?? undefined,
        startTime: now,
        endTime: now,
        usage: usageFields(usage),
        metadata: { latencyMs, agentId },
        level: error ? 'ERROR' : 'DEFAULT',
        statusMessage: error ? String(error).slice(0, 200) : undefined,
      },
    },
  ];
  try {
    return await ingest(batch, { env, fetchImpl });
  } catch {
    return { ok: false, skipped: false };
  }
}

/** Trace one MCP / agent tool turn. */
export async function traceMcpTurn({
  server = 'mcp',
  tool = null,
  turn = null,
  latencyMs = null,
  metadata = {},
  ok = null,
  error = null,
  env = process.env,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!langfuseConfigured(env)) return { ok: true, skipped: true };
  const { traceId, eventId } = ids();
  const now = new Date().toISOString();
  const agentId = metadata.agentId ?? metadata.nation ?? metadata.archetype ?? null;
  const batch = [
    {
      id: `${eventId}-trace`,
      type: 'trace-create',
      timestamp: now,
      body: {
        id: traceId,
        name: `${server}.${tool ?? 'turn'}`,
        timestamp: now,
        metadata: { ...metadata, agentId, tool, turn, latencyMs, ok, error: error ? String(error).slice(0, 200) : null },
        tags: ['wylls', 'mcp'],
      },
    },
    {
      id: `${eventId}-span`,
      type: 'span-create',
      timestamp: now,
      body: {
        id: `${traceId}-span`,
        traceId,
        name: tool ?? 'turn',
        startTime: now,
        endTime: now,
        metadata: { latencyMs, turn, ok },
      },
    },
  ];
  try {
    return await ingest(batch, { env, fetchImpl });
  } catch {
    return { ok: false, skipped: false };
  }
}
