// item ㉒ (#376) and verify-pr376: the client's half of the paid-model gate — parseArgs (P4 of local-item22.test.mjs) and
// main's exit 64 before any read (V3 of local-item22-verify.test.mjs). Split out by test-gaps-20 so that the two files
// it came from no longer import resident/local/client.mjs (its closure starts ④'s runexec via node:child_process and
// loads ③'s MCP client), and can run in the key-free CI; this file stays in the manual key-tests job (node-key-tests.txt).
// No network, no key, no charge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, main } from '../resident/local/client.mjs';

const LAUNCH = ['--launcher', 'http://localhost:41700', '--key', '/tmp/k', '--dir', '/tmp/d'];

test('P4 the client flags: claude only with --allow-paid-model; dry-model needs nothing; --model/--effort only with a model provider', () => {
  assert.throws(() => parseArgs([...LAUNCH, '--provider', 'claude']), /needs --allow-paid-model/);
  assert.throws(() => parseArgs([...LAUNCH, '--allow-paid-model']), /goes with --provider claude/);
  assert.throws(() => parseArgs([...LAUNCH, '--model', 'claude-opus-5-5']), /go with --provider dry-model \| mock \| claude \| claude-code \| openai-compat/);
  assert.throws(() => parseArgs([...LAUNCH, '--provider', 'dry-model', '--effort', 'huge']), /--effort/);
  const dry = parseArgs([...LAUNCH, '--provider', 'dry-model']);
  assert.deepEqual([dry.provider, dry.model, dry.effort, dry.maxCalls, dry.allowPaidModel], ['dry-model', 'claude-opus-5-5', 'low', 150, undefined]);
  const paid = parseArgs([...LAUNCH, '--goals', '--provider', 'claude', '--allow-paid-model', '--max-calls', '120']);
  assert.deepEqual([paid.allowPaidModel, paid.maxCalls], [true, 120]);
  assert.throws(() => parseArgs([...LAUNCH, '--provider', 'claude-code']), /needs --allow-subscription-model/);
  assert.throws(() => parseArgs([...LAUNCH, '--provider', 'claude', '--allow-subscription-model']), /needs --allow-paid-model/);
  assert.throws(() => parseArgs([...LAUNCH, '--provider', 'claude-code', '--allow-paid-model']), /--allow-paid-model goes with --provider claude/);
  assert.throws(() => parseArgs([...LAUNCH, '--provider', 'claude-code', '--allow-subscription-model', '--allow-paid-model']), /--allow-paid-model goes with --provider claude/);
  const cc = parseArgs([...LAUNCH, '--goals', '--provider', 'claude-code', '--allow-subscription-model', '--max-calls', '150', '--effort', 'low']);
  assert.deepEqual([cc.provider, cc.model, cc.effort, cc.maxCalls, cc.allowSubscriptionModel, cc.allowPaidModel], ['claude-code', 'claude-opus-5-5', 'low', 150, true, undefined]);
  const off = parseArgs(LAUNCH);
  assert.ok(!('model' in off) && !('allowPaidModel' in off) && !('provider' in off), 'flag-off parse has no new keys');
});

test('V3 the client: --provider claude without --allow-paid-model exits 64 before any read or file; every other spelling too', async () => {
  const real = globalThis.fetch; let fetched = 0;
  globalThis.fetch = async () => { fetched++; throw new Error('no network in this test'); };
  const err = process.stderr.write; const said = []; process.stderr.write = s => { said.push(String(s)); return true; };
  try {
    const base = ['--launcher', 'http://127.0.0.1:41601', '--key', '/nonexistent/vpr376/k', '--dir', '/nonexistent/vpr376/d'];
    for (const extra of [['--provider', 'claude'], ['--provider', 'claude', '--model', 'claude-opus-5-5'], ['--provider', 'claude', '--commit-log'], ['--provider', 'Claude', '--allow-paid-model'], ['--provider', 'dry-model', '--allow-paid-model'], ['--allow-paid-model'], ['--allow-paid-model=1', '--provider', 'claude'], ['--provider', 'claude-code'], ['--allow-subscription-model'], ['--provider', 'dry-model', '--allow-subscription-model']]) {
      assert.equal(await main([...base, ...extra], { print: () => {} }), 64, extra.join(' '));
    }
  } finally { globalThis.fetch = real; process.stderr.write = err; }
  assert.equal(fetched, 0);
  assert.ok(said.length >= 7, said.join(''));
});
