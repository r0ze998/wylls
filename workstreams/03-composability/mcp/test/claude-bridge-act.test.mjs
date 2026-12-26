// mcp-claude-local: the two helpers that let Claude (or any desktop MCP client) be an external resident's mind —
// examples/external-resident/claude-bridge.mjs (stdio bridge to the read-only server) and act.mjs (one order) —
// refuse what they must before anything is read or sent. Argument checks only (pure; no world, no key file read).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs as bridgeArgs } from '../examples/external-resident/claude-bridge.mjs';
import { parseArgs as actArgs } from '../examples/external-resident/act.mjs';

test('CB1 bridge: a loopback /mcp URL and a key file, nothing else', () => {
  assert.deepEqual(bridgeArgs(['--mcp', 'http://127.0.0.1:41640/mcp', '--key', 'k.json']), { mcp: 'http://127.0.0.1:41640/mcp', key: 'k.json' });
  assert.throws(() => bridgeArgs(['--mcp', 'https://example.com/mcp', '--key', 'k.json']), /this machine/);
  assert.throws(() => bridgeArgs(['--mcp', 'http://127.0.0.1:41640/other', '--key', 'k.json']), /this machine/);
  assert.throws(() => bridgeArgs(['--mcp', 'http://127.0.0.1:41640/mcp']), /--key/);
  assert.throws(() => bridgeArgs(['--mcp', 'http://127.0.0.1:41640/mcp', '--key', 'a', '--key', 'b']), /bad argument/);
  assert.throws(() => bridgeArgs(['--scope', 'wylls.caravan', '--mcp', 'http://127.0.0.1:41640/mcp', '--key', 'k']), /bad argument/);
});

test('CB2 act: one order of the page\'s six (or look), with the fields it needs', () => {
  const base = ['--launcher', 'http://localhost:41610', '--key', 'k.json'];
  assert.equal(actArgs([...base, 'look']).order, 'look');
  assert.deepEqual(actArgs([...base, 'Join', '--nation', '3']).nation, 3);
  assert.deepEqual(actArgs([...base, 'PlaceHome', '--site', '-1,2,0']).site, { p: -1, q: 2, site: 0 });
  const t = actArgs([...base, 'Train', '--unit', '0', '--n', '100']);
  assert.equal(t.unit, 0); assert.equal(t.n, 100);
  assert.throws(() => actArgs([...base, 'Join']), /needs --nation/);
  assert.throws(() => actArgs([...base, 'Join', '--nation', '6']), /0-5/);
  assert.throws(() => actArgs([...base, 'Muster', '--unit', '0']), /needs --troops/);
  assert.throws(() => actArgs([...base, 'SendCaravan']), /one order/);
  assert.throws(() => actArgs([...base, 'Harvest', 'Build']), /one order/);
  assert.throws(() => actArgs(['--launcher', 'http://example.com', '--key', 'k', 'look']), /loopback/);
  assert.throws(() => actArgs(['--launcher', 'http://localhost:41610/x', '--key', 'k', 'look']), /loopback/);
  assert.throws(() => actArgs(['--launcher', 'http://localhost:41610', 'look']), /--key/);
  assert.throws(() => actArgs([...base, 'Build', '--item', '-1']), /bad argument|whole number/);
});
