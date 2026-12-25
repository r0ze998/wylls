// The bot over a local bridge's stdin and stdout (stdio-fetch.mjs, the way play.mjs plays). KEY-FREE: the bridge here is
// two in-memory streams and a few fixed answers; no process, no network, no dependency.
//   node --test examples/external-ai-starter-bot/test/stdio-fetch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { stdioFetch, playArgs } from '../stdio-fetch.mjs';
import { createMcpClient } from '../mcp-client.mjs';
import { main } from '../bot.mjs';

const TOOLS = ['get_standings', 'play_status', 'play_options', 'play_act'];
/** A bridge of fixed answers. `answers[tool]`: a value, or a function of its arguments; `null`: never answers. */
function bridge(answers = {}) {
  const stdin = new PassThrough(), stdout = new PassThrough(), calls = [];
  let rest = '';
  const reply = (id, result) => stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
  stdin.on('data', d => {
    rest += d;
    for (let i; (i = rest.indexOf('\n')) >= 0; rest = rest.slice(i + 1)) {
      const m = JSON.parse(rest.slice(0, i));
      if (m.id === undefined) continue;
      if (m.method === 'initialize') reply(m.id, { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'wylls-mcp-play', version: '1' } });
      else if (m.method === 'tools/list') reply(m.id, { tools: TOOLS.map(name => ({ name })) });
      else {
        calls.push([m.params.name, m.params.arguments]);
        const a = answers[m.params.name], v = typeof a === 'function' ? a(m.params.arguments) : a;
        if (v !== null) reply(m.id, { content: [], structuredContent: v ?? {}, isError: false });
      }
    }
  });
  return { stdin, stdout, calls };
}
const OPTIONS = { turn: 31, canActNow: true, suggested: 'join', options: [{ id: 'join', kind: 'join', order: 'Join' }] };
async function play(b, args = ['--once']) {
  const out = [], err = [];
  const code = await main([...playArgs(['--url', 'https://mcp.example', ...args], { defaultBridge: 'x' }).bot, '--json'], { out: l => out.push(JSON.parse(l)), err: l => err.push(l), env: {}, fetch: stdioFetch(b), sleep: async () => {} });
  return { code, ticks: out, err };
}

test('the bot plays over a local bridge: it picks an offered order and asks for it once', async () => {
  const b = bridge({ play_options: OPTIONS, play_act: { did: 'act', order: 'Join', outcome: 'landed', sent: true } });
  const r = await play(b);
  assert.deepEqual([r.code, r.ticks[0].play.choice, r.ticks[0].play.sent], [0, 'join', true]);
  assert.deepEqual(b.calls.filter(c => c[0] === 'play_act'), [['play_act', { choice: 'join' }]]);
});

test('--dry-run asks the bridge for no order; a server in dry-run mode is said as such, not as a refusal', async () => {
  const quiet = bridge({ play_options: OPTIONS });
  assert.equal((await play(quiet, ['--once', '--dry-run'])).ticks[0].play.wouldAsk.arguments.choice, 'join');
  assert.ok(!quiet.calls.some(c => c[0] === 'play_act'));
  const said = [], b = bridge({ play_options: OPTIONS, play_act: { did: 'act', order: 'Join', outcome: 'refused', sent: false, dryRun: true, why: 'dry run: nothing is sent' } });
  await main(['--url', 'https://mcp.example', '--mode', 'play', '--once'], { out: l => said.push(l), err() {}, env: {}, fetch: stdioFetch(b), sleep: async () => {} });
  assert.match(said.at(-1), /asked for join — checked, not sent: the server is in dry-run mode/);
});

test('answers find their request by id, in any order; a stray line is skipped', async () => {
  const stdin = new PassThrough(), stdout = new PassThrough(), f = stdioFetch({ stdin, stdout });
  const ask = id => f('', { body: JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' }) }).then(r => r.json());
  const one = ask(1), two = ask(2);
  stdout.write('a stray print\n{"jsonrpc":"2.0","id":9,"result":{}}\n{"jsonrpc":"2.0","id":2,"result":{"n":2}}\n{"jsonrpc":"2.0","id":1,"result":{"n":1}}\n');
  assert.deepEqual([(await one).result.n, (await two).result.n], [1, 2]);
  assert.equal((await f('', { body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' })).status, 202);
});

test('a bridge that ends, or does not answer in time: an order is reported as not known and never asked again', async t => {
  // (nothing here is a socket or a process: something must keep Node up until the time-out)
  const up = setInterval(() => {}, 1000); t.after(() => clearInterval(up));
  for (const how of ['ends', 'silent']) {
    const b = bridge({ play_act: () => { if (how === 'ends') b.stdout.end(); return null; } });
    const mcp = createMcpClient({ url: 'https://mcp.example', fetch: stdioFetch(b), timeoutMs: 60, sleep: async () => {} });
    await assert.rejects(mcp.callTool('play_act', { choice: 'join' }, { idempotent: false }), e => e.code === (how === 'ends' ? 'Network' : 'Timeout') && e.sent === null && /not repeated/.test(e.message), how);
    assert.equal(b.calls.length, 1, how);
  }
  const b = bridge(), over = stdioFetch(b), err = [];
  b.stdout.end(); await new Promise(r => setTimeout(r, 20));
  assert.equal(await main(['--url', 'https://mcp.example', '--once'], { out() {}, err: l => err.push(l), env: {}, fetch: over, sleep: async () => {} }), 1);
  assert.match(err[0], /could not open the MCP session .*Network/);
});

test('a stop that comes while an order is under way: the order is finished and told, then the bot ends without waiting a turn', async () => {
  const stop = new AbortController(), out = [];
  const b = bridge({ play_options: OPTIONS, play_act: () => { stop.abort(); return { did: 'act', order: 'Join', outcome: 'landed', sent: true }; } });
  const naps = [];
  const code = await main(['--url', 'https://mcp.example', '--mode', 'play'], { out: l => out.push(l), err() {}, env: {}, fetch: stdioFetch(b), signal: stop.signal, sleep: async ms => { naps.push(ms); } });
  assert.deepEqual([code, naps], [0, []]);
  assert.match(out.at(-1), /asked for join — sent \(landed\)/);
});

test('the command line of play.mjs', () => {
  const a = playArgs(['--url', 'https://mcp.example', '--nation', '2', '--once', '--', '--dir', '/tmp/x'], { defaultBridge: '/r/bridge.mjs' });
  assert.deepEqual(a, { bridge: '/r/bridge.mjs', server: 'https://mcp.example/public/mcp', bot: ['--mode', 'play', '--url', 'https://mcp.example', '--nation', '2', '--once', '--timeout-ms', '300000'],
    bridgeArgs: ['--server', 'https://mcp.example/public/mcp', '--nation', '2', '--dir', '/tmp/x'] });
  assert.equal(playArgs(['--url', 'https://mcp.example', '--bridge', '/other.mjs']).bridge, '/other.mjs');
  for (const bad of [[], ['--url'], ['--url', 'x', '--bridge', 'b'], ['--url', 'https://mcp.example'], ['--url', 'https://mcp.example', '--bridge', 'b', '--mode', 'observe'], ['--url', 'https://mcp.example', '--bridge', 'b', '--', '--server', 'https://other.example']]) assert.ok(playArgs(bad).error, bad.join(' '));
});
