// item22-measure (r0ze 12/18 item 1, Q-I22-3): `--provider claude-code` — the model's prompt through the `claude` CLI on
// the owner's own Claude Code login. Every test here runs a FAKE `claude` (a node script in a temp dir, put on PATH);
// no real CLI, no network, no key, no charge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { claudeCodeComplete, claudeArgs, childEnv, parseCliResult, STRIPPED_ENV } from '../resident/local/claude-code.mjs';
import { modelProvider, ANSWER_SCHEMA, SYSTEM } from '../resident/local/model.mjs';

const CANDS = [{ id: 'build:3', score: 1.1 }, { id: 'train:0', score: 0.1, held: ['reserve full'] }];
const OBS = { bell: 12, joined: true, faction: 3, stores: [] };

/** A fake `claude` in a fresh dir: records argv, stdin and whether ANTHROPIC_API_KEY was set, then prints `reply`. */
function fakeClaude(reply, { code = 0, stderr = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i22cc-'));
  const rec = path.join(dir, 'rec.json'), bin = path.join(dir, 'claude');
  fs.writeFileSync(bin, `#!${process.execPath}
const fs = require('fs'); let input = '';
process.stdin.on('data', d => { input += d; });
process.stdin.on('end', () => {
  fs.writeFileSync(${JSON.stringify(rec)}, JSON.stringify({ argv: process.argv.slice(2), input, key: 'ANTHROPIC_API_KEY' in process.env, token: 'ANTHROPIC_AUTH_TOKEN' in process.env }));
  process.stdout.write(${JSON.stringify(typeof reply === 'string' ? reply : JSON.stringify(reply))});
  process.stderr.write(${JSON.stringify(stderr)});
  process.exit(${code});
});
`, { mode: 0o755 });
  return { bin, rec: () => JSON.parse(fs.readFileSync(rec, 'utf8')), done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const OK = { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, duration_ms: 900, total_cost_usd: 0.0123,
  result: '{"choice":"build:3","why":"ore first","commit":[{"order":"Build","item":3,"dueTurn":20}],"drop":[]}',
  structured_output: { choice: 'build:3', why: 'ore first', commit: [{ order: 'Build', item: 3, dueTurn: 20 }], drop: [] },
  usage: { input_tokens: 700, output_tokens: 90, cache_read_input_tokens: 10, cache_creation_input_tokens: 1200, output_tokens_details: { thinking_tokens: 40 } } };

test('CC1 the argv: print mode, model + effort, JSON output, NO tools, safe mode, no session, the SAME system prompt and answer schema; no permission bypass', () => {
  const a = claudeArgs({ model: 'claude-opus-5-5', effort: 'low', system: SYSTEM, schema: ANSWER_SCHEMA });
  const at = f => a[a.indexOf(f) + 1];
  assert.equal(a[0], '-p');
  assert.deepEqual([at('--model'), at('--effort'), at('--output-format'), at('--tools'), at('--system-prompt')], ['claude-opus-5-5', 'low', 'json', '', SYSTEM]);
  assert.deepEqual(JSON.parse(at('--json-schema')), ANSWER_SCHEMA);
  for (const f of ['--safe-mode', '--no-session-persistence', '--disable-slash-commands']) assert.ok(a.includes(f), f);
  for (const f of ['--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', '--permission-mode', '--bare', '--allowedTools', '--mcp-config']) assert.ok(!a.includes(f), f);
});

test('CC2 the child env drops ANTHROPIC_API_KEY and ANTHROPIC_AUTH_TOKEN (never billed per call), keeps the rest', () => {
  const e = childEnv({ ANTHROPIC_API_KEY: 'sk-test', ANTHROPIC_AUTH_TOKEN: 't', PATH: '/bin', HOME: '/h' });
  assert.deepEqual(e, { PATH: '/bin', HOME: '/h' });
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) assert.ok(STRIPPED_ENV.includes(k), k);
  // (verify-pr798) the switches that would move the CLI off the subscription login onto a per-call account go too
  const billed = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_CUSTOM_HEADERS', 'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_AWS_API_KEY', 'ANTHROPIC_BEDROCK_BASE_URL', 'ANTHROPIC_VERTEX_PROJECT_ID', 'AWS_BEARER_TOKEN_BEDROCK', 'CLAUDE_CODE_API_KEY_HELPER',
    'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY', 'CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_ANTHROPIC_AWS', 'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD', 'CLAUDE_CODE_USE_GATEWAY'];
  const kept = { PATH: '/bin', HOME: '/h', CLAUDE_CONFIG_DIR: '/h/.claude-2', CLAUDE_CODE_OAUTH_TOKEN: 'subscription-login' };
  assert.deepEqual(childEnv({ ...Object.fromEntries(billed.map(k => [k, '1'])), ...kept }), kept);
});

test('CC2b (verify-pr798) the limit sentence in a result the CLI did not mark as an error is still a limit, not an answer', () => {
  const msg = "You've hit your limit \u00b7 resets 3am (Asia/Tokyo)";
  assert.deepEqual(parseCliResult({ stdout: JSON.stringify({ is_error: false, result: msg, usage: {} }), code: 0 }, 'm'), { limit: msg });
  assert.equal(parseCliResult({ stdout: JSON.stringify({ is_error: false, result: 'Claude AI usage limit reached|1766100000' }), code: 0 }, 'm').limit, 'Claude AI usage limit reached|1766100000');
  // a real answer that only talks about a limit is an answer
  const t = parseCliResult({ stdout: JSON.stringify({ ...OK, why: 'x', structured_output: { choice: 'wait', why: 'we hit the storage limit', commit: [], drop: [] } }) }, 'm');
  assert.equal(JSON.parse(t.text).choice, 'wait');
  assert.equal(JSON.parse(parseCliResult({ stdout: JSON.stringify({ ...OK, structured_output: undefined }) }, 'm').text).choice, 'build:3');
});

test('CC3 a fake claude on PATH: the user prompt goes on stdin, the key never reaches the child, the answer is parsed like the SDK path, the CLI usage is kept', async () => {
  const f = fakeClaude(OK);
  try {
    const complete = claudeCodeComplete({ model: 'claude-opus-5-5', effort: 'low', bin: f.bin, env: { ...process.env, ANTHROPIC_API_KEY: 'sk-test-not-real', ANTHROPIC_AUTH_TOKEN: 'x' } });
    const p = modelProvider({ complete, name: 'cc', charges: true, maxCalls: 5 });
    const a = await p.ask({ candidates: CANDS, obs: OBS });
    const r = f.rec();
    assert.equal(r.key, false); assert.equal(r.token, false);
    assert.match(r.input, /CANDIDATES/); assert.match(r.input, /build:3/);
    assert.equal(r.argv[r.argv.indexOf('--system-prompt') + 1], SYSTEM);
    assert.equal(a.choice, 'build:3'); assert.equal(a.why, 'ore first');
    assert.deepEqual(a.commit, [{ order: 'Build', dueTurn: 20, target: { item: 3 } }]);
    assert.deepEqual([a.usage.via, a.usage.inputTokens, a.usage.outputTokens, a.usage.cacheReadTokens, a.usage.cacheWriteTokens, a.usage.thinkingTokens, a.usage.cliCostUsd, a.usage.cost],
      ['claude-code', 700, 90, 10, 1200, 40, 0.0123, 'subscription, not billed per call']);
    assert.deepEqual(p.calls(), { calls: 1, inputTokens: 700, outputTokens: 90, cacheReadTokens: 10, cacheWriteTokens: 1200 });
  } finally { f.done(); }
});

test('CC4 a usage limit (is_error result) → the exact message kept, wait, and NO further call in this process', async () => {
  const msg = "You've hit your limit · resets 3am (Asia/Tokyo)";
  const f = fakeClaude({ type: 'result', subtype: 'success', is_error: true, result: msg, usage: {} }, { code: 1 });
  try {
    const p = modelProvider({ complete: claudeCodeComplete({ bin: f.bin }), name: 'cc', charges: true, maxCalls: 5 });
    const a = await p.ask({ candidates: CANDS, obs: OBS });
    assert.equal(a.choice, 'wait'); assert.equal(a.usage.limit, msg); assert.equal(p.limited(), msg);
    fs.rmSync(f.bin);
    const b = await p.ask({ candidates: CANDS, obs: OBS });
    assert.equal(b.choice, 'wait'); assert.match(b.why, /usage limit/); assert.equal(p.calls().calls, 1);
  } finally { f.done(); }
});

test('CC5 failures never throw: not JSON, a non-limit error, a missing binary, a refusal, a text-only result', async () => {
  assert.deepEqual(parseCliResult({ stdout: 'garbage', code: 0 }, 'm'), { error: 'garbage' });
  assert.match(parseCliResult({ stdout: '', stderr: 'Claude usage limit reached', code: 1 }, 'm').limit, /usage limit reached/);
  assert.ok(parseCliResult({ stdout: JSON.stringify({ is_error: true, result: 'API Error: 500' }), code: 1 }, 'm').error);
  assert.equal(parseCliResult({ stdout: JSON.stringify({ ...OK, stop_reason: 'refusal' }) }, 'm').refused, 'refusal');
  const t = parseCliResult({ stdout: JSON.stringify({ ...OK, structured_output: undefined }) }, 'm');
  assert.equal(JSON.parse(t.text).choice, 'build:3');
  const p = modelProvider({ complete: claudeCodeComplete({ bin: path.join(os.tmpdir(), 'no-such-claude-i22') }), name: 'cc', maxCalls: 2 });
  const a = await p.ask({ candidates: CANDS, obs: OBS });
  assert.equal(a.choice, 'wait'); assert.ok(a.usage.error); assert.equal(p.limited(), null);
});

test('CC6 --max-calls still caps the CLI transport', async () => {
  const f = fakeClaude(OK);
  try {
    const p = modelProvider({ complete: claudeCodeComplete({ bin: f.bin }), name: 'cc', maxCalls: 1 });
    assert.equal((await p.ask({ candidates: CANDS, obs: OBS })).choice, 'build:3');
    const b = await p.ask({ candidates: CANDS, obs: OBS });
    assert.equal(b.choice, 'wait'); assert.match(b.why, /call cap 1/);
  } finally { f.done(); }
});
