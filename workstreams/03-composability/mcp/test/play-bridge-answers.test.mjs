// (2026-12-26, launch) What a player who plays through the local bridge hears when an order does NOT simply land, for an entry,
// a first village and a village act: the REAL bridge, the REAL public server on a loopback port, and behind them the simulated World 4
// (e2e/march-world.mjs). KEY-FREE: nobody has a key, nothing signs. An entry that lands is not here: the player's client accepts
// only the relay's real signature on it (play-bridge-e2e.test.mjs has that; it makes keys and is not in the ordinary run).
//   A1 a dry run is a rehearsal that worked, nowhere told as a refusal, and it goes at once when the operator switches play on
//   A2 the server's day is used up: its own word, nothing left, the player waits     A3 the operator's own cap keeps its own word
//   A4 an answer that does not say whether the order left: not known, and never sent twice
//   A4b the world's gateway is away for a moment: nothing left, and half a minute later the order may be tried again
//   A5 a HALT file is said before an order is tried, and stops it     A6 a client that starts again for every order keeps one place
//   A7 two clients of one player on one computer (every window of an AI program starts a bridge of its own over the same folder): one player     A8 at the same moment too
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { marchWorld } from '../e2e/march-world.mjs';
import { createStdioHandler } from '../src/play-bridge.mjs';
import { NEVER_OFFERED } from '../src/play-march.mjs';

const run = async (o, play) => { const g = await marchWorld(o); try { await play(g); } finally { await g.close(); } };
const said = r => [r.did, r.outcome ?? null, r.sent, r.code ?? null];
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** The best order of the village that may go now (no army). */
const act = async g => (await g.until(r => r.canActNow && r.options.some(o => !o.held && o.kind !== 'muster'), { turns: 3 })).options.find(o => !o.held && o.kind !== 'muster').id;
/** The three kinds of order: the start of a player whose next order it is → its choice. */
const ORDERS = [
  ['an entry', async g => { g.bridge(g.newcomer('a')); return 'join'; }, '/f/join', 'SponsorDailyCount'],
  ['a first village', async g => { g.bridge(g.citizen('a')); return (await g.ask('play_options')).options[0].id; }, '/f/relay', 'SponsorVillageDailyCount'],
  ['a village act', async g => { g.bridge(g.player('a')); return act(g); }, '/f/devnet-play/act/sponsored', 'SponsorActDailyCount'],
];

for (const [what, begin, route, cap] of ORDERS) {
  test(`A1 ${what} in a dry run: a rehearsal that worked, and nothing reaches the gateway`, () => run({ mode: 'dry-run' }, async g => {
    const choice = await begin(g), r = await g.ask('play_act', { choice });
    assert.deepEqual([...said(r), r.dryRun], ['act', 'dry-run', false, null, true], JSON.stringify(r)); assert.match(r.detail, /McpDryRun/);
    assert.deepEqual(g.handed, []);
    const s = await g.ask('play_status');
    assert.deepEqual([s.server.mode, s.dryRunsSeen, s.you.entered], ['dry-run', 1, what !== 'an entry']);
    // (the numbers all players share go down in a rehearsal too; the server's own note says that they stop nobody)
    assert.match(s.server.note, /^dry run: .* only counted and stops nobody, also at 0 left/);
    // nowhere is it told as a refusal: not in the answer's own lines, not in the last orders, not in why it is not offered again at once
    assert.deepEqual([r.log.at(-1).step, r.log.at(-1).outcome, r.log.at(-1).code], ['act', 'dry-run', null]);
    assert.deepEqual([s.lastOrders[0].state, s.lastOrders[0].code], ['dry-run', null]);
    g.pass();
    const o = await g.ask('play_options'), again = await g.ask('play_act', { choice });
    assert.match(o.options.find(x => x.id === choice).held.join(' | '), /^an order like this was rehearsed in this dry run and was in order: offered again in turn \d+$/);
    assert.deepEqual([again.did, again.sent], ['wait', false]); assert.match(again.why, /^not sent: this order is held back now: an order like this was rehearsed/);
    assert.doesNotMatch(JSON.stringify([r, s, o, again]), /refus|BadRequest/);
  }));

  test(`A1b ${what} that was rehearsed again and again: held for the same few turns each time, and for none once the operator switches play on`, () => run({ mode: 'dry-run', limits: { addressEntriesPerDay: 9 } }, async g => {
    const choice = await begin(g), waits = [], free = o => o.canActNow && !o.options.find(x => x.id === choice)?.held;
    for (let i = 0; i < 3; i++) {
      const at = g.w.turn();
      assert.equal((await g.ask('play_act', { choice })).outcome, 'dry-run');
      assert.ok(await g.until(free, { turns: 8, every: 200 }), `rehearsal ${i + 1}`); waits.push(g.w.turn() - at);
    }
    assert.deepEqual(waits, [4, 4, 4]);
    await g.ask('play_act', { choice }); g.server.gate.mode = 'on'; g.pass();
    assert.ok(free(await g.ask('play_options')), 'one turn after its last rehearsal');
    await g.ask('play_act', { choice });
    assert.deepEqual(g.handed, [route]);
  }));

  test(`A2 ${what} when the server's day is used up: its own word, nothing left, and the player waits before it asks again`, () => run({}, async g => {
    const choice = await begin(g);
    g.server.gate.day.take('w:all', Infinity, 700);
    const r = await g.ask('play_act', { choice });
    assert.deepEqual(said(r), ['act', 'not-sent', false, 'PlayDailyCap'], JSON.stringify(r)); assert.match(r.detail, /PlayDailyCap/);
    const s = await g.ask('play_status');
    assert.deepEqual([s.mySendsToday.sends, s.mySendsToday.pausedUntilMs > g.clock.t * 1000, g.handed], [0, true, []], 'not counted against the player, and not asked again at once');
    assert.deepEqual([s.server.today.writesLeft, s.server.note], [0, undefined], 'here the number does stop everybody');
    const o = await g.ask('play_options');
    assert.deepEqual([o.canActNow, o.myLimit?.until], [false, new Date(s.mySendsToday.pausedUntilMs).toISOString()], JSON.stringify(o.myLimit));
    // why it waits is told in the server's words, with the time there is room again; a client that starts again hears it too
    const why = 'the last order was refused: PlayDailyCap: this server\'s play writes for today (UTC) are used up; the next one can go from 00:00 UTC';
    assert.equal(o.myLimit.why, why);
    g.bridge(); assert.equal((await g.ask('play_options')).myLimit?.why, why);
  }));

  test(`A3 ${what} that the operator's own cap refuses: the operator's word; meanwhile an order is a wait with its end`, () => run({}, async g => {
    const choice = await begin(g), retryAt = Math.floor(g.clock.t) + 3600;
    g.says = () => json(429, { code: cap, error: 'refused: today\'s operator-paid transactions are used up', retryAt });
    const r = await g.ask('play_act', { choice });
    assert.deepEqual([said(r), g.handed], [['act', 'not-sent', false, cap], [route]], JSON.stringify(r));
    const again = await g.ask('play_act', { choice });
    assert.deepEqual([again.did, again.sent, again.until, g.handed.length], ['wait', false, new Date(retryAt * 1000).toISOString(), 1], JSON.stringify(again));
    assert.equal((await g.ask('play_options')).myLimit?.why, `the operator's cap: ${cap}`);
  }));

  test(`A4b ${what} while the world's gateway starts again (a proxy's 502 page): nothing left, and half a minute later it goes`, () => run({}, async g => {
    const choice = await begin(g);
    g.says = () => new Response('<html>bad gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } });
    const at = g.clock.t, r = await g.ask('play_act', { choice });
    assert.deepEqual([said(r), g.handed], [['act', 'not-sent', false, 'GatewayUnavailable'], [route]], JSON.stringify(r));
    const o = await g.ask('play_options');
    assert.deepEqual([o.canActNow, o.myLimit?.until], [false, new Date((at + 30) * 1000).toISOString()], JSON.stringify(o.myLimit));
    g.says = null; g.clock.t += 31;
    await g.ask('play_act', { choice });
    assert.deepEqual(g.handed, [route, route], 'asked again, and not held as refused');
  }));

  for (const [how, answer] of [['an uncoded 500', () => new Response('<html>error</html>', { status: 500, headers: { 'content-type': 'text/html' } })], ['a 504', () => json(504, { error: 'gateway timeout' })]]) {
    test(`A4 ${what} answered by ${how}: not known, never told as "not sent", and not sent a second time`, () => run({}, async g => {
      const choice = await begin(g);
      g.says = answer;
      const r = await g.ask('play_act', { choice });
      assert.deepEqual([r.did, r.outcome, r.sent, g.handed], ['act', 'unknown', null, [route]], JSON.stringify(r));
      g.clock.t += 20;   // (past the bridge's own gap between two sends)
      const again = await g.ask('play_act', { choice });
      assert.deepEqual([again.sent, g.handed.length], [false, 1], JSON.stringify(again));
    }));
  }
}

test('A1c what was only rehearsed is none of this player\'s orders of the day', () => run({ mode: 'dry-run' }, async g => {
  g.bridge(g.player('a'), { limits: { maxSendsDay: 1 } });
  assert.equal((await g.ask('play_act', { choice: await act(g) })).outcome, 'dry-run');
  g.pass(); g.server.gate.mode = 'on';
  assert.equal((await g.ask('play_act', { choice: await act(g) })).outcome, 'landed');
}));

test('A5 a HALT file in the player\'s folder is said before an order is tried, and stops it', () => run({}, async g => {
  const p = g.player('a'), say = createStdioHandler(g.bridge(p)), choice = await act(g);
  writeFileSync(path.join(p.dir, 'HALT'), '');   // (the bridge is running)
  const o = await g.ask('play_options');
  assert.equal(o.canActNow, false); assert.match(o.blocked, /HALT/);
  assert.ok(o.notes.includes(NEVER_OFFERED), 'and what is never offered stands beside the options');
  const { result } = JSON.parse(await say(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'play_act', arguments: { choice } } })));
  assert.deepEqual([result.isError, JSON.parse(result.content[0].text).error.code, g.handed], [true, 'Halted', []]);
}));

test('A6 a client that starts again for every order keeps one place, and is never locked out', () => run({}, async g => {
  const p = g.player('a', { village: { stores: Array(6).fill(1500) } }), outcomes = [];
  for (let i = 0; i < 5; i++) { g.bridge(p); outcomes.push((await g.ask('play_act', { choice: await act(g) })).outcome); g.pass(); }
  assert.deepEqual(outcomes, Array(5).fill('landed'));
  assert.equal([...g.server.gate.writers.values()].filter(w => w.accepted).length, 1);
}));

const tell = async (bridge, name, args = {}) => (await bridge.callTool(name, args)).structuredContent;
const RICH = { village: { stores: Array(6).fill(1500) } };

test('A7 two clients of one player on one computer: each knows what the other did, with one order a turn and one day\'s limit for both', () => run({}, async g => {
  const p = g.player('a', RICH), limits = { maxSendsDay: 3 }, one = g.bridge(p, { limits });
  await tell(one, 'play_options');
  const two = g.bridge(p, { limits });   // (a second window: what the first one has in its memory stays there)
  assert.equal((await tell(two, 'play_act', { choice: await act(g) })).outcome, 'landed');
  const o = await tell(one, 'play_options'), r = await tell(one, 'play_act', { choice: 'suggested' });
  assert.deepEqual([o.canActNow, r.sent, g.handed.length], [false, false, 1]); assert.match(o.blocked, /^already acted in turn \d+/);
  for (let i = 0; i < 4; i++) {
    g.pass();
    for (const window of [one, two]) { const { canActNow, options } = await tell(window, 'play_options'), free = options.find(x => !x.held && x.kind !== 'muster'); if (canActNow && free) await tell(window, 'play_act', { choice: free.id }); }
  }
  assert.deepEqual(g.acts.map(a => a.turn), [0, 1, 2].map(i => g.acts[0].turn + i), 'one a turn, and three in the day');
  const [a, b] = [await tell(one, 'play_status'), await tell(two, 'play_status')];
  assert.deepEqual([a.mySendsToday.sends, a.lastOrders.length, a.lastOrders], [3, 3, b.lastOrders]);
}));

test('A8 two clients of one player at the same moment: one order goes, and the other client is told why its own does not', () => run({}, async g => {
  const p = g.player('a', RICH), one = g.bridge(p); await tell(one, 'play_options');
  const two = g.bridge(p); await tell(two, 'play_options');
  // (the order is under way for longer than the other client waits between two looks at the turn)
  g.says = () => new Promise(r => setTimeout(r, 700, null));
  const said = await Promise.all([one, two].map(b => tell(b, 'play_act', { choice: 'suggested' })));
  assert.deepEqual([g.handed.length, said.filter(r => r.outcome === 'landed').length], [1, 1], JSON.stringify(said));
  assert.match(said.find(r => r.outcome !== 'landed').why, /^already acted in turn \d+/);
}));
