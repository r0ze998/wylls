// item ㉒ measurement (r0ze 12/18 item 1; Q-I22-3 12/07: "use r0ze's own Claude Code accounts only; no new paid
// services"): the model's transport through the `claude` CLI of this machine (Claude Code `-p`, the logged-in
// subscription). It sends the SAME system + user prompt as model.mjs `anthropicComplete` and returns the same
// {text, usage} | {refused} | {limit} shape, so modelProvider parses the answer exactly like the SDK path.
//
// MONEY RULE: no API key. The child gets the parent's environment WITHOUT ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN (the
// CLI then uses the subscription login, never per-call API billing), no tools (`--tools ""`), no customizations
// (`--safe-mode`: no CLAUDE.md, hooks, plugins, MCP servers), no slash commands, no session saved, no permission
// bypass. The CLI's own `total_cost_usd` is recorded as `cliCostUsd` = the list-price equivalent the CLI prints;
// on a subscription it is NOT billed per call.
//
// A usage-limit message (the CLI's `is_error` result or its stderr saying "... limit ...") comes back as
// {limit: <exact text>}; modelProvider then stops calling for the rest of the process (owner t369u: stop, no retry).
import { spawn } from 'node:child_process';

export const STRIPPED_ENV = Object.freeze(['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']);
/** The child's environment: the parent's minus every credential that would make the CLI bill per call. */
export function childEnv(env = process.env) {
  const out = { ...env };
  for (const k of STRIPPED_ENV) delete out[k];
  return out;
}

/** The argv of one call (the user prompt goes on stdin, not argv). */
export function claudeArgs({ model, effort, system, schema }) {
  return ['-p', '--model', model, ...(effort ? ['--effort', effort] : []), '--output-format', 'json',
    '--tools', '', '--safe-mode', '--disable-slash-commands', '--no-session-persistence',
    '--system-prompt', system, '--json-schema', JSON.stringify(schema)];
}

const LIMIT_RE = /\b(usage|rate|session|weekly|daily|opus|5-hour)?\s*limit\b/i;

/** The CLI's stdout/stderr/exit → {text, usage} | {refused, usage} | {limit} | {error}. Never throws. */
export function parseCliResult({ stdout = '', stderr = '', code = 0 }, model) {
  let j = null;
  try { j = JSON.parse(String(stdout).trim().split('\n').filter(Boolean).pop() ?? ''); } catch { j = null; }
  const said = [j?.result, stderr, j ? '' : stdout].filter(s => typeof s === 'string' && s.trim()).join(' | ').trim();
  if (!j || typeof j !== 'object' || j.is_error === true || code !== 0) {
    if (LIMIT_RE.test(said)) return { limit: said.slice(0, 1000) };
    return { error: (said || `claude exited ${code}`).slice(0, 1000) };
  }
  const u = j.usage ?? {};
  const usage = { model, via: 'claude-code', inputTokens: u.input_tokens ?? 0, outputTokens: u.output_tokens ?? 0,
    cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    ...(Number.isFinite(u.output_tokens_details?.thinking_tokens) ? { thinkingTokens: u.output_tokens_details.thinking_tokens } : {}),
    ...(Number.isFinite(j.total_cost_usd) ? { cliCostUsd: j.total_cost_usd, cost: 'subscription, not billed per call' } : {}),
    ...(Number.isFinite(j.num_turns) ? { turns: j.num_turns } : {}), stop: j.stop_reason ?? null,
    ...(Number.isFinite(j.duration_ms) ? { ms: j.duration_ms } : {}) };
  if (j.stop_reason === 'refusal') return { refused: 'refusal', usage };
  const text = j.structured_output && typeof j.structured_output === 'object' ? JSON.stringify(j.structured_output) : String(j.result ?? '');
  return { text, usage };
}

/**
 * → `complete({system, user, schema})` for modelProvider. `bin` (default `claude` on PATH), `run` (tests: a fake
 * spawner), `timeoutMs` per call. Every failure is a {error} (modelProvider's parseAnswer then waits) — never thrown.
 */
export function claudeCodeComplete({ model = 'claude-opus-5-5', effort = 'low', bin = 'claude', timeoutMs = 300_000, env = process.env, cwd } = {}) {
  const cenv = childEnv(env);
  return async ({ system, user, schema }) => new Promise(resolve => {
    let stdout = '', stderr = '', done = false;
    const finish = r => { if (!done) { done = true; clearTimeout(t); resolve(r); } };
    let child;
    try { child = spawn(bin, claudeArgs({ model, effort, system, schema }), { env: cenv, stdio: ['pipe', 'pipe', 'pipe'], ...(cwd ? { cwd } : {}) }); } catch (e) { return finish({ error: String(e?.message ?? e) }); }
    const t = setTimeout(() => { try { child.kill('SIGTERM'); } catch {} finish({ error: `claude took over ${timeoutMs} ms` }); }, timeoutMs);
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('error', e => finish({ error: String(e?.message ?? e) }));
    child.on('close', code => finish(parseCliResult({ stdout, stderr, code }, model)));
    child.stdin.on('error', () => {});
    child.stdin.end(user);
  });
}
