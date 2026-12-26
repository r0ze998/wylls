// (p2-mcp-starter-bot-e2e-1223) The external-agent onboarding loop, end to end: the REAL starter bot (bot.mjs,
// mcp-client.mjs, strategy.mjs) against the REAL World 4 public MCP server (workstreams/03-composability/mcp:
// createPublicHandler + PlayGate + the play tools), over a loopback fixture that answers as the world's herald and
// gateway. The wiring is test/e2e-harness.mjs; read its header for what is real and what is a stand-in.
//
// KEY-FREE, no network beyond 127.0.0.1 (ephemeral ports), no devnet, no model call, no npm package: it runs in a
// checkout with no node_modules. The clock of every limit is the test's own, so nothing here depends on timing.
//   node --test examples/external-ai-starter-bot/test/mcp-starter-bot-e2e.test.mjs
//
//   E1 read, no key: the bot's CLI as its own process; discovery and the world / nation / map reads
//   E2 advisor mode over three turns: the turn moves, the advice names the contested keep
//   E3 play mode without a bridge: the server only forwards, so the bot advises; --dry-run asks for nothing
//   E4 sponsored play over six turns: entry, first village, then one order per turn; the world's public record follows
//   E5 the session cap: refused with a code, nothing sent, no repeat; a new session plays on
//   E6 the play rate and the day's cap: the same, by their own codes
//   E7 the endpoint's own rate, daily quota and key rule: bounded waits, a clean stop, no crash
//   E8 shutdown: servers closed, no handle left, nothing ever left this machine; the smoke script ends by itself
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMcpClient, McpError } from '../mcp-client.mjs';
import { capabilities, BASE_READS, WORLD_READS } from '../strategy.mjs';
import { main, tick, render, DEFAULT_INTERVAL_MS } from '../bot.mjs';
import { startStack, isReservedPort, PLAYER, HOME } from './e2e-harness.mjs';

const BOT = fileURLToPath(new URL('../bot.mjs', import.meta.url));
const SMOKE = fileURLToPath(new URL('../../../scripts/devnet/mcp-starter-bot-e2e-smoke.mjs', import.meta.url));
/** A child `node` with no setting of the parent: no key variable, no preload. → `{code, stdout, stderr}`. */
const node = args => new Promise(resolve => execFile(process.execPath, args, { env: { PATH: process.env.PATH ?? '' }, timeout: 60_000 },
  (e, stdout, stderr) => resolve({ code: e ? (typeof e.code === 'number' ? e.code : -1) : 0, stdout, stderr })));
/** The bot's own CLI entry in this process: `--json` lines parsed. The wait between two ticks moves the world one turn. */
async function bot(s, args, { fetch = s.fetch } = {}) {
  const out = [], err = [];
  const code = await main(['--url', s.mcp.origin, ...args, '--json'], { out: l => out.push(l), err: l => err.push(l), env: {}, fetch, sleep: s.sleep });
  return { code, err, ticks: out.map(l => JSON.parse(l)) };
}
/** Closes the stack and checks what every test must leave behind: nothing listening, nothing asked outside this machine. */
async function finish(s) {
  await s.close();
  assert.equal(s.mcp.srv.listening, false); assert.equal(s.world.srv.listening, false);
  const ports = new Set([s.world.port, s.mcp.port]);
  assert.deepEqual(s.net.external(), [], 'a connection left this machine');
  assert.ok(s.net.seen.length > 0 && s.net.seen.every(c => ports.has(c.port)), 'every connection went to one of the two servers of this test');
  assert.ok(![...ports].some(isReservedPort), 'no port of a running world');
  assert.ok(s.fetched.every(u => u.startsWith(`${s.world.origin}/`) || u.startsWith(`${s.mcp.origin}/`)), 'every request went to the fixture or the server');
}
const play = t => t.play ?? {};
const nation2 = t => t.ranking.find(r => r.nation === 2);

test('E1 read, no key: the bot\'s CLI reads the world in its own process; discovery and the world, nation and map reads', async () => {
  const s = await startStack({ play: 'off' });
  try {
    const run = await node([BOT, '--url', s.mcp.origin, '--once', '--json']);
    assert.deepEqual([run.code, run.stderr], [0, ''], run.stderr);
    const r = JSON.parse(run.stdout.trim());
    assert.deepEqual([r.tick, r.ok, r.mode.ran, r.missing], [1, true, 'observe', []]);
    assert.deepEqual(r.world, { id: '4', cluster: 'devnet', turn: 30, turnSecs: 600, nextTurnAt: 1_800_018_600, closed: null });
    assert.deepEqual(r.ranking.map(x => x.nation), [4, 0, 1, 3, 2, 5]);
    assert.deepEqual([r.wars, r.alliances, r.sieges.length, r.keeps.length], [[{ a: 0, b: 2 }, { a: 2, b: 5 }], [{ a: 2, b: 4 }], 1, 1]);
    // initialize, initialized, tools/list, four reads: no credential, and nothing but GETs of the herald behind them
    assert.equal(s.mcp.requests.length, 7);
    assert.ok(s.mcp.requests.every(q => !q.authorization));
    assert.ok(s.world.seen.every(q => q.method === 'GET' && q.path.startsWith('/h/')), JSON.stringify(s.world.seen));

    // discovery: the fifteen read tools, all read-only; no play tool while the operator's switch is off
    const c = createMcpClient({ url: s.mcp.url, fetch: s.fetch });
    const opened = await c.initialize();
    assert.equal(opened.serverInfo.name, 'wylls-mcp-public'); assert.match(opened.instructions, /read-only/);
    const tools = await c.listTools();
    assert.deepEqual(tools.map(t => t.name), [...BASE_READS, ...WORLD_READS]);
    assert.ok(tools.every(t => t.annotations.readOnlyHint === true && t.annotations.destructiveHint === false));
    assert.equal(capabilities(tools).play, 'none');
    // the world, a nation table, the map (a wide place, a keep), and two clean "not there" answers
    assert.equal((await c.callTool('get_world_season')).value.season, '4');
    assert.deepEqual((await c.callTool('get_world_status')).value.clock.turn, 30);
    assert.equal((await c.callTool('get_nations')).value.nations.stances[2][5], 0);
    const war = (await c.callTool('get_war_report')).value;
    assert.deepEqual([war.wars.length, war.alliances, war.contestedKeeps.length, war.unavailable], [2, [{ a: 2, b: 4 }], 1, []]);
    const wide = (await c.callTool('get_map_view', { p: 130, q: 0 })).value;
    assert.deepEqual([wide.kind, wide.ring, wide.place.route[0].capture.keepHolder], ['wide', 130, 2]);
    assert.equal((await c.callTool('get_keep_history', { p: 2, q: 0 })).value.keep.holder, 2);
    for (const [name, args] of [['get_map_view', { p: 1, q: 0 }], ['get_season_final', {}], ['get_world_goals', {}]]) {
      const miss = await c.callTool(name, args);
      assert.deepEqual([miss.ok, miss.error.code], [false, 'NotFound'], name);
    }
    await assert.rejects(c.callTool('submit_signed_entry', { tx: 'A'.repeat(120) }), e => e instanceof McpError && e.code === 'RpcError' && e.rpcCode === -32602);
    assert.equal(s.world.toGateway().length, 0, 'a read-only server asks the gateway nothing');
  } finally { await finish(s); }
});

test('E2 advisor mode over three turns: the turn moves on, the advice names the contested keep and looks at it', async () => {
  const s = await startStack({ play: 'off' });
  try {
    const run = await bot(s, ['--mode', 'advisor', '--nation', '2', '--max-ticks', '3']);
    assert.deepEqual([run.code, run.err], [0, []]);
    assert.deepEqual(run.ticks.map(t => [t.tick, t.ok, t.world.turn]), [[1, true, 30], [2, true, 31], [3, true, 32]]);
    assert.deepEqual(s.slept, [DEFAULT_INTERVAL_MS, DEFAULT_INTERVAL_MS], 'one turn between two ticks, and none after the last');
    for (const t of run.ticks) {
      assert.deepEqual([t.advice.nation, t.advice.priorities[0].action, t.advice.priorities[0].target], [2, 'defend-keep', '2,0']);
      assert.deepEqual(t.advice.inspections.map(i => [i.tool, i.found ?? i.code]), [['get_keep_history', { holder: 2 }], ['get_public_holding', 'NotFound']]);
    }
  } finally { await finish(s); }
});

test('E3 play mode without a bridge: the server only forwards player-made transactions, so the bot advises; --dry-run asks for nothing', async () => {
  const s = await startStack();
  try {
    const alone = await bot(s, ['--mode', 'play', '--once']);
    assert.equal(alone.code, 0);
    assert.deepEqual([alone.ticks[0].mode.asked, alone.ticks[0].mode.ran, alone.ticks[0].play], ['play', 'advisor', undefined]);
    assert.match(alone.ticks[0].mode.why, /only forwards orders already made by a player's own key/);
    const dry = await bot(s, ['--mode', 'play', '--dry-run', '--once'], { fetch: s.shim });
    assert.deepEqual([dry.code, play(dry.ticks[0]).dryRun, play(dry.ticks[0]).sent, play(dry.ticks[0]).wouldAsk], [0, true, false, { tool: 'play_act', arguments: { choice: 'join' } }]);
    assert.deepEqual(s.world.posts(), [], 'nothing reached the gateway');
    assert.deepEqual([s.mcp.gate.metrics.accepted, s.mcp.gate.metrics.writers, s.world.state.players.size], [0, 0, 0]);
  } finally { await finish(s); }
});

test('E4 sponsored play over six turns: entry, first village, then one order per turn through the server\'s play tools; the public record follows', async () => {
  const s = await startStack();
  try {
    const run = await bot(s, ['--mode', 'play', '--max-ticks', '6'], { fetch: s.shim });
    assert.deepEqual([run.code, run.err], [0, []]);
    const T = run.ticks;
    assert.deepEqual(T.map(t => [t.world.turn, t.ok, t.mode.ran]), [30, 31, 32, 33, 34, 35].map(n => [n, true, 'play']));
    assert.deepEqual(T.map(t => play(t).choice), ['join', `home:${HOME.p},${HOME.q},${HOME.site}`, 'train:1', 'harvest', 'train:1', 'harvest']);
    assert.deepEqual(T.map(t => [play(t).sent, play(t).did, play(t).outcome]), Array(6).fill([true, 'act', 'landed']));
    assert.deepEqual(T.map(t => play(t).why), ['join comes before anything else', 'home comes before anything else', 'defend-keep: train first', 'the server\'s suggested order', 'defend-keep: train first', 'the server\'s suggested order']);
    // (what the bot saw of itself before each order, and the order held back on turn 33)
    assert.deepEqual(T.map(t => [play(t).you.entered, play(t).you.village]), [[false, false], [true, false], [true, true], [true, true], [true, true], [true, true]]);
    assert.deepEqual(play(T[3]).offered.find(o => o.kind === 'train'), { id: 'train:1', kind: 'train', held: true });
    // the public record the bot READS moves with what it did: a member, a village, then the index
    assert.deepEqual(T.map(t => [nation2(t).members, nation2(t).holdings, nation2(t).index]), [[1, 1, 543], [2, 1, 543], [2, 2, 543], [2, 2, 544], [2, 2, 545], [2, 2, 546]]);

    // the world: one player, one village, four acts, one per turn
    assert.deepEqual([...s.world.state.players.keys()], [PLAYER]);
    assert.deepEqual(s.world.state.players.get(PLAYER).village, { ...HOME });
    assert.deepEqual(s.world.state.acts.map(a => [a.turn, a.name, a.wallet]), [[32, 'Train', PLAYER], [33, 'Harvest', PLAYER], [34, 'Train', PLAYER], [35, 'Harvest', PLAYER]]);
    assert.deepEqual(s.world.posts(), ['/f/join', '/f/relay', ...Array(4).fill('/f/devnet-play/act/sponsored')]);
    // the server: six writes through its three write tools, one session, one player, nothing refused
    assert.deepEqual(s.shim.calls.filter(c => c.tool.startsWith('submit_signed_')).map(c => [c.tool, c.status, c.code]),
      [['submit_signed_entry', 200, null], ['submit_signed_village', 200, null], ...Array(4).fill(['submit_signed_act', 200, null])]);
    const m = s.mcp.gate.metrics;
    assert.deepEqual([m.issued, m.writers, m.accepted, m.refusedHere, m.refusedByGateway, m.unknown], [1, 1, 6, {}, 0, 0]);
    assert.equal(s.mcp.gate.view().sessions.playing, 1);
    // no credential anywhere; the gateway saw the caller's address as one forwarded value
    assert.ok(s.mcp.requests.every(q => !q.authorization) && s.mcp.requests.slice(1).every(q => q.session));
    assert.ok(s.world.toGateway().length > 6 && s.world.toGateway().every(q => q.forwardedFor === '127.0.0.1' && !q.authorization));
  } finally { await finish(s); }
});

test('E5 the session cap: the order over it is refused with a code, nothing is sent and nothing is repeated; a new session plays on', async () => {
  const s = await startStack({ limits: { sessionWrites: 3 } });
  try {
    const run = await bot(s, ['--mode', 'play', '--max-ticks', '6'], { fetch: s.shim });
    assert.deepEqual([run.code, run.err], [0, []], 'the bot neither crashed nor stopped');
    assert.deepEqual(run.ticks.map(t => [t.ok, play(t).sent, play(t).outcome]), [[true, true, 'landed'], [true, true, 'landed'], [true, true, 'landed'], [true, false, 'not-sent'], [true, false, 'not-sent'], [true, false, 'not-sent']]);
    for (const t of run.ticks.slice(3)) assert.match(play(t).result, /^SessionCap: this session has used its 3 writes/);
    // (the bot's text names the code of the refusal, not the server's sentence)
    assert.equal(render(run.ticks[3]).at(-1), '  play: asked for harvest — not sent (not-sent) — SessionCap');
    assert.equal(render(run.ticks[2]).at(-1), '  play: asked for train:1 — sent (landed)');
    // one try per turn: the refused order was asked once on each of the three turns, never again inside a turn
    const acts = s.shim.calls.filter(c => c.tool === 'submit_signed_act');
    assert.deepEqual(acts.map(c => [c.status, c.code]), [[200, null], [200, 'SessionCap'], [200, 'SessionCap'], [200, 'SessionCap']]);
    assert.deepEqual(s.mcp.gate.metrics.refusedHere, { SessionCap: 3 });
    assert.deepEqual([s.world.posts().length, s.world.state.acts.length, s.mcp.gate.metrics.accepted], [3, 1, 3], 'the gateway saw the three accepted writes and nothing of the refused ones');
    // the server's own advice (`initialize` a new session) works: a second run of the bot is a second session, and it takes
    // the playing place of the first one (the same player from the same address: a client that started again)
    const again = await bot(s, ['--mode', 'play', '--once'], { fetch: s.shim });
    assert.deepEqual([again.code, play(again.ticks[0]).sent, play(again.ticks[0]).outcome], [0, true, 'landed']);
    assert.deepEqual([s.mcp.gate.view().sessions.playing, s.world.state.acts.length], [1, 2]);
  } finally { await finish(s); }
});

test('E6 the play rate and the day\'s cap: each refused by its own code before the gateway, and the bot carries on', async () => {
  // two writes at once, then one an hour: the entry and the village pass, every act after them is over the rate
  const s = await startStack({ limits: { sessionRate: { burst: 2, everySecs: 3600 } } });
  try {
    const run = await bot(s, ['--mode', 'play', '--max-ticks', '5'], { fetch: s.shim });
    assert.deepEqual([run.code, run.err], [0, []]);
    assert.deepEqual(run.ticks.map(t => [t.ok, play(t).sent]), [[true, true], [true, true], [true, false], [true, false], [true, false]]);
    for (const t of run.ticks.slice(2)) assert.match(play(t).result, /^PlayRateLimited: this session writes too fast/);
    assert.deepEqual([s.mcp.gate.metrics.refusedHere, s.mcp.gate.metrics.accepted, s.world.posts(), s.world.state.acts], [{ PlayRateLimited: 3 }, 2, ['/f/join', '/f/relay'], []]);
    assert.deepEqual(s.shim.calls.filter(c => c.code).map(c => [c.tool, c.status, c.code]), Array(3).fill(['submit_signed_act', 200, 'PlayRateLimited']));
  } finally { await finish(s); }
  // the day's entries are used up: the entry itself is refused, on every turn, and nobody entered
  const d = await startStack({ limits: { globalEntriesPerDay: 1 } });
  try {
    d.mcp.gate.day.take('e:all', 1);   // (another caller took today's one entry)
    const run = await bot(d, ['--mode', 'play', '--max-ticks', '3'], { fetch: d.shim });
    assert.deepEqual([run.code, run.err], [0, []]);
    assert.deepEqual(run.ticks.map(t => [t.ok, play(t).choice, play(t).sent, play(t).outcome]), Array(3).fill([true, 'join', false, 'not-sent']));
    for (const t of run.ticks) assert.match(play(t).result, /^PlayDailyCap: this server's entries for today/);
    assert.deepEqual([d.mcp.gate.metrics.refusedHere, d.world.posts(), d.world.state.players.size], [{ PlayDailyCap: 3 }, [], 0]);
    assert.equal(d.mcp.gate.day.used('w:all'), 0, 'the refused entries hold no unit of the day\'s writes');
  } finally { await finish(d); }
});

test('E7 the endpoint\'s own limits: a rate the bot cannot wait out, a wait it can, the daily quota, and a server that wants a key', async () => {
  // (a) 12 requests, then one an hour: the first tick fits (3 to open + 7 units of reads); the server's Retry-After is
  //     longer than the client accepts to wait, so each refused read is reported at once, not repeated
  const a = await startStack({ play: 'off', publicLimits: { anonRate: { burst: 12, everySecs: 3600 } } });
  try {
    const run = await bot(a, ['--max-ticks', '3']);
    assert.deepEqual(run.ticks.map(t => [t.ok, t.missing.map(m => `${m.read}:${m.code}`)]), [[true, []], [true, ['standings:RateLimited', 'nations:RateLimited', 'sieges:RateLimited']], [false, ['status:RateLimited', 'standings:RateLimited', 'nations:RateLimited', 'sieges:RateLimited']]]);
    assert.deepEqual([run.code, run.ticks[2].error.code, run.ticks[2].error.retryAfterSecs > 20], [1, 'RateLimited', true]);
    assert.equal(a.mcp.requests.length, 3 + 4 + 4 + 4, 'every read was asked exactly once: no retry');
    assert.deepEqual(a.slept, [DEFAULT_INTERVAL_MS, DEFAULT_INTERVAL_MS], 'the bot waited between ticks only');
  } finally { await finish(a); }

  // (b) 3 requests, then one every 2 s: the client waits what the server says (twice it) and asks again; one wait per read
  const b = await startStack({ play: 'off', publicLimits: { anonRate: { burst: 3, everySecs: 2 } } });
  try {
    const waits = [];
    const client = createMcpClient({ url: b.mcp.url, fetch: b.fetch, sleep: async ms => { waits.push(ms); b.mcp.clock.t += ms; } });
    const caps = capabilities(await client.listTools());
    const r = await tick({ client, caps, opts: { mode: 'observe', nation: null, dryRun: false } });
    assert.deepEqual([r.ok, r.missing, r.world.turn, r.ranking.length], [true, [], 30, 6]);
    // (the clock costs 1 unit, 2 s; the others 2 units: since 2026-12-25 the server names the wait for the whole cost, 4 s)
    assert.deepEqual(waits, [4000, 8000, 8000, 8000], 'bounded: one wait of twice the Retry-After per read');
  } finally { await finish(b); }

  // (c) 10 units a day: the quota runs out inside the second tick; the bot skips what would fail the same way and stops itself
  const c = await startStack({ play: 'off', publicLimits: { anonPerDay: 10 } });
  try {
    const run = await bot(c, ['--max-ticks', '10']);
    assert.equal(run.ticks.length, 3, 'stopped by itself, seven ticks early');
    assert.deepEqual(run.ticks.map(t => [t.ok, t.missing.map(m => `${m.read}:${m.code}`)]), [[true, []], [true, ['nations:QuotaExceeded', 'sieges:Skipped']], [false, ['status:QuotaExceeded', 'standings:Skipped', 'nations:Skipped', 'sieges:Skipped']]]);
    assert.equal(run.code, 1);
    assert.match(run.err.join('\n'), /^stopping: QuotaExceeded — the daily quota of this caller is used up$/);
    assert.equal(c.mcp.requests.length, 3 + 4 + 3 + 1, 'after the quota answer nothing more was asked in that tick');
  } finally { await finish(c); }

  // (d) a server that takes no caller without a key: one request, one clear line, exit 1
  const d = await startStack({ play: 'off', anonymous: false });
  try {
    const run = await bot(d, ['--once']);
    assert.deepEqual([run.code, run.ticks, d.mcp.requests.length], [1, [], 1]);
    assert.match(run.err[0], /^could not open the MCP session at http:\/\/127\.0\.0\.1:\d+\/public\/mcp: NotAllowed — a Wylls public key is required/);
  } finally { await finish(d); }
});

test('E8 shutdown: both servers closed, no handle left, a bot facing the closed server gives up after its bounded tries; the smoke script ends by itself', async () => {
  const before = process.getActiveResourcesInfo();
  const s = await startStack();
  const run = await bot(s, ['--mode', 'play', '--max-ticks', '2'], { fetch: s.shim });
  assert.equal(run.code, 0);
  await finish(s);
  await s.close();   // (a second close is harmless)
  // the server is gone: three more tries with a growing wait, then one clear failure (no crash, no endless loop)
  const waits = [];
  const client = createMcpClient({ url: s.mcp.url, sleep: async ms => { waits.push(ms); } });
  await assert.rejects(client.initialize(), e => e instanceof McpError && e.code === 'Network' && e.retryable === true);
  assert.deepEqual(waits, [250, 500, 1000]);
  // nothing of the stack keeps this process alive: no listening socket, no open connection, no timer beyond the start's
  let left = [];
  for (let i = 0; i < 50; i++) {
    left = process.getActiveResourcesInfo();
    if (!left.some(x => x === 'TCPServerWrap' || x === 'TCPSocketWrap')) break;
    await new Promise(r => setImmediate(r));
  }
  const count = (list, kind) => list.filter(x => x === kind).length;
  assert.deepEqual([count(left, 'TCPServerWrap'), count(left, 'TCPSocketWrap')], [0, 0], left.join(','));
  assert.ok(count(left, 'Timeout') <= count(before, 'Timeout'), left.join(','));

  // the whole loop as one command, in its own process: it must end by itself (a leaked handle would hang it) with exit 0
  const smoke = await node([SMOKE]);
  assert.deepEqual([smoke.code, smoke.stderr], [0, ''], smoke.stdout + smoke.stderr);
  assert.match(smoke.stdout, /PASS: 9 checks\n$/);
  assert.doesNotMatch(smoke.stdout, /FAIL/);
  assert.equal((await node([SMOKE, '--ticks', '2'])).code, 2, 'a bad argument is a usage error, and nothing starts');
});
