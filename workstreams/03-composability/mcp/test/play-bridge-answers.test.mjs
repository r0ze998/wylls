// (2026-12-26, launch) What a player who plays through the local bridge hears when an order does NOT simply land, for an entry,
// a first village and a village act: the REAL bridge, the REAL public server on a loopback port, and behind them the simulated World 4
// (e2e/march-world.mjs). KEY-FREE: nobody has a key, nothing signs. An entry that lands is not here: the player's client accepts
// only the relay's real signature on it (play-bridge-e2e.test.mjs has that; it makes keys and is not in the ordinary run).
//   A1 a dry run is a rehearsal that worked, nowhere told as a refusal, and it goes at once when the operator switches play on
//   A2 the server's day is used up: its own word, nothing left, the player waits     A3 the operator's own cap keeps its own word
//   A3b the operator's places for this network are used up: when there is room again, and half an hour's rest at most
//   A4 an answer that does not say whether the order left: not known, and never sent twice
//   A4b the world's gateway is away for a moment: nothing left, and half a minute later the order may be tried again
//   A5 a HALT file is said before an order is tried, and stops it     A6 a client that starts again for every order keeps one place
//   A7 two clients of one player on one computer (every window of an AI program starts a bridge of its own over the same folder): one player     A8 at the same moment too
//   A9 to look costs the other client nothing     A10 a HALT file, and a client that gives the call up, stop an order until it leaves
//   A11 a client that stood still until another one went on sends nothing more, or says that it does not know     A12 so does one that cannot write any more
//   A13 a call that waited behind another one of its own client has waited: it does not begin its 30 seconds anew     A14 the world does not answer: every play tool says so
//   A15 the call after one that was given up waits for room at the server as ever
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { marchWorld } from '../e2e/march-world.mjs';
import { createStdioHandler, BRIDGE_TOOLS } from '../src/play-bridge.mjs';
import { NEVER_OFFERED } from '../src/play-march.mjs';
import { playerTurn } from '../src/player-turn.mjs';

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
    assert.deepEqual(JSON.parse(readFileSync(path.join(g.newcomer('a').dir, 'state.json'), 'utf8')).failures, {}, 'and for every other client of this player');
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

  test(`A3b ${what} when the operator's places for this network are used up: the player hears when there is room, and half an hour later (on another network, perhaps) it may try again`, () => run({}, async g => {
    const choice = await begin(g), code = cap.replace(/DailyCount$/, 'IpLimit'), at = Math.floor(g.clock.t), retryAt = at + 5 * 3600, room = `there is room again from ${new Date(retryAt * 1000).toISOString()}`;
    g.says = () => json(429, { code, error: 'refused: as many as may came from this network today', retryAt });
    const r = await g.ask('play_act', { choice });
    assert.deepEqual([said(r), g.handed], [['act', 'not-sent', false, code], [route]], JSON.stringify(r)); assert.ok(r.detail.endsWith(`today; ${room}`), r.detail);
    const { myLimit } = await g.ask('play_options');
    assert.deepEqual([myLimit.until, myLimit.why], [new Date((at + 1800) * 1000).toISOString(), `the last order was refused: ${code}: ${r.detail}`]);
    g.says = null; g.clock.t += 1801; await g.ask('play_act', { choice }); assert.deepEqual(g.handed, [route, route]);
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
  // (an AI that finds orders it did not give is told where they come from)
  assert.match(BRIDGE_TOOLS.find(t => t.name === 'play_status').description, /`lastOrders`: [^)]*one that you did not give was given in another window of your AI program/);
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

/** What the bridges started after this ask of the server: the tools' names, in order. */
const counted = () => {
  const inner = globalThis.fetch, asked = [];
  globalThis.fetch = (url, init) => { const m = new URL(String(url)).pathname === '/public/mcp' ? JSON.parse(init.body) : null; if (m?.method === 'tools/call') asked.push(m.params.name); return inner(url, init); };
  return asked;
};
test('A9 two clients of one player that only look: neither has to read the player\'s files, or the world\'s address, again', () => run({}, async g => {
  const asked = counted(), p = g.player('a', RICH), looks = async (b, name) => { asked.length = 0; await tell(b, name); return [...asked]; };
  const one = g.bridge(p); await tell(one, 'play_options');
  const alone = await looks(one, 'play_options'), two = g.bridge(p); await tell(two, 'play_status');
  for (let i = 0; i < 3; i++) for (const b of [one, two]) assert.deepEqual(await looks(b, 'play_options'), alone);
  // (after an order of the other one it does, once)
  assert.equal((await tell(two, 'play_act', { choice: await act(g) })).outcome, 'landed');
  assert.ok((await looks(one, 'play_options')).length > alone.length); assert.deepEqual(await looks(one, 'play_options'), alone);
}));

/** `then` is run once, when the world is asked for something whose path is `at` (the answer comes after it). */
const when = (g, at, then) => { const was = g.op.fetch; g.op.fetch = async (url, init) => { if (at.test(new URL(String(url)).pathname)) { g.op.fetch = was; await then(); } return was(url, init); }; };
/** The server has no room for a write until a second has passed. */
const full = g => g.server.gate.globalBucket.drain('all', 1_000);
/** [when it is stopped, how many of the player's sends of the day it counts as, how long its own gap to the next one is, the order with a stop then]. */
const MOMENTS = [
  ['while it waits for its turn', 0, 0, async (g, p, stop, ask) => { let end; const other = playerTurn(p.dir).alone(() => new Promise(r => { end = r; })), r = ask(); await new Promise(r => setTimeout(r, 50)); await stop(); const said = await r; end(); await other; return said; }],
  ['while the world is looked at', 0, 0, (g, _p, stop, ask) => { when(g, /^\/h\//, stop); return ask(); }],
  // (stopped that late, it counts as a try: one of the player's own sends of the day, and the gap between two of them)
  ['while the operator is asked for what is to be signed', 1, 30, (g, _p, stop, ask) => { when(g, /\/context$/, stop); return ask(); }],
  // (it is signed by then; the server's own refusal says that it did not leave)
  ['while it waits for room at the server', 0, 30, (g, _p, stop, ask) => { full(g); g.waited = async () => { g.waited = null; await stop(); g.clock.t += 1; }; return ask(); }],
  // (the server was started again: it does not know the session any more, and the order goes to it once more in a new one)
  ['while the connection to the server is made anew', 0, 30, (g, _p, stop, ask) => {
    const inner = globalThis.fetch; let gone = false;
    globalThis.fetch = async (url, init) => {
      const m = new URL(String(url)).pathname === '/public/mcp' ? JSON.parse(init.body) : null;
      if (m?.params?.name === 'submit_signed_act' && !gone) { gone = true; return json(200, { jsonrpc: '2.0', id: m.id, result: { isError: true, structuredContent: { ok: false, error: { code: 'SessionUnknown', message: 'open a new one' } } } }); }
      if (gone && m?.method === 'initialize') { globalThis.fetch = inner; await stop(); }
      return inner(url, init);
    };
    return ask();
  }],
];
for (const [moment, sends, gap, begin] of MOMENTS) {
  test(`A10 an order stops, ${moment}: by a HALT file, or when the client gives the call up; the same turn can still be used`, () => run({}, async g => {
    const p = g.player('a', RICH), b = g.bridge(p), say = createStdioHandler(b), choice = await act(g), halt = path.join(p.dir, 'HALT');
    const order = id => say(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'play_act', arguments: { choice } } }));
    const halted = JSON.parse(await begin(g, p, async () => writeFileSync(halt, ''), () => order(1))).result;
    assert.equal(halted.isError, true); const { error } = JSON.parse(halted.content[0].text);
    assert.deepEqual([error.code, error.sent, g.handed], ['Halted', false, []]); assert.match(error.message, /until it is removed$/);
    rmSync(halt); const now = await tell(b, 'play_status'), late = gap > 0 && sends === 0;   // (signed by then: its line says who stopped it)
    assert.deepEqual([now.mySendsToday.sends, late ? now.lastOrders[0].code : null], [sends, late ? 'Halted' : null]); g.clock.t += gap;
    const given = await begin(g, p, () => say('{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":2,"reason":"stopped"}}'), () => order(2));
    assert.deepEqual([given, g.handed], [null, []], 'no answer, and nothing left'); g.clock.t += gap;
    const { lastOrders } = await tell(b, 'play_status'); assert.ok(lastOrders.every(o => o.state === 'not-sent'), JSON.stringify(lastOrders));   // (where the tool's text sends a client that got no answer)
    if (late) assert.equal(lastOrders[0].code, 'Cancelled');
    const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.outcome, g.handed.length], ['landed', 1], JSON.stringify(r));
  }));
}

for (const [what, begin, route] of ORDERS) {
  test(`A10 ${what} that a HALT file stops right before it is signed: nothing is sent, and it is not held back afterwards`, () => run({}, async g => {
    const choice = await begin(g); await g.ask('play_options');
    const halt = path.join(g.newcomer('a').dir, 'HALT'), put = () => writeFileSync(halt, ''), next = g.op.nextHash, ask = g.op.fetch;
    when(g, /\/context$/, put); g.op.nextHash = () => { put(); return next(); };   // (what an act is made of, and an entry or a village)
    const { error } = await g.ask('play_act', { choice }); assert.deepEqual([error.code, error.sent, g.handed], ['Halted', false, []]);
    g.op.fetch = ask; g.op.nextHash = next; rmSync(halt); g.clock.t += 30;
    const o = await g.ask('play_options'); assert.deepEqual([o.canActNow, o.options.find(x => x.id === choice).held], [true, undefined]);
    // (nor one that is signed already, and waits for room at the server)
    full(g); g.waited = async () => { g.waited = null; put(); g.clock.t += 1; };
    const late = (await g.ask('play_act', { choice })).error; assert.deepEqual([late?.code, late?.sent, g.handed], ['Halted', false, []]);
    rmSync(halt); g.clock.t += 30; const again = await g.ask('play_options'); assert.deepEqual([again.canActNow, again.options.find(x => x.id === choice).held], [true, undefined]);
    await g.ask('play_act', { choice }); assert.deepEqual(g.handed, [route]);
  }));
}

test('A11 a client that stood still until another one went on: it sends nothing more, or does not know; what the other one wrote stays', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), choice = await act(g), [turn, state] = ['bridge.turn', 'state.json'].map(f => path.join(p.dir, f));
  const others = () => { writeFileSync(turn, '1 another-client at-work 1'); }, lost = async () => { const r = await tell(b, 'play_act', { choice }); rmSync(turn); return r.error; };
  const before = readFileSync(state, 'utf8'); when(g, /^\/h\//, others);
  const e = await lost(); assert.deepEqual([e.code, e.sent, g.handed, readFileSync(state, 'utf8')], ['TurnLost', null, [], before]); assert.match(e.message, /play_status shows what was sent/);
  // the order had left when it stood still: that is in the files, so it is followed and never sent again
  g.says = async () => { others(); return null; };
  assert.deepEqual([(await lost()).code, g.handed.length], ['TurnLost', 1]); g.says = null;
  assert.deepEqual((await tell(b, 'play_status')).lastOrders.map(o => o.state), ['signed']);
  assert.match((await tell(b, 'play_act', { choice })).why, /one action per turn/); assert.equal((await tell(b, 'play_status')).lastOrders[0].state, 'landed'); assert.equal(g.handed.length, 1);
}));

test('A11b what a client that stood still writes after all goes into the other one\'s files, not over them: the day\'s sends, and which transaction an order became', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), files = ['devnet-budget.json', 'devnet-sigs.json'].map(f => path.join(p.dir, f)), [day, sigs] = files, read = f => JSON.parse(readFileSync(f, 'utf8')), turn = path.join(p.dir, 'bridge.turn');
  /** Another client at work since the order left: five sends more, and an order of its own. */
  const others = () => { writeFileSync(turn, '1 another-client at-work 1'); const d = read(day); writeFileSync(day, JSON.stringify({ ...d, sends: d.sends + 5 })); writeFileSync(sigs, JSON.stringify({ schema: 'ws13-devnet-sigs-v1', map: { ours: 'theirs' } })); };
  const order = async (g_says, choice) => { g.says = async () => { others(); return g_says; }; const { error } = await tell(b, 'play_act', { choice }); g.says = null; rmSync(turn); return error?.code; };
  assert.equal(await order(null, await act(g)), 'TurnLost'); assert.equal(read(day).sends, 1 + 5);
  assert.deepEqual([Object.keys(read(sigs).map).length, read(sigs).map.ours], [2, 'theirs'], 'its own transaction beside the other one\'s');
  // (a send that the operator refused is given back: one less than there are by now)
  g.pass(); g.clock.t += 120;
  assert.equal(await order(json(429, { code: 'SponsorActDailyCount', error: 'used up', retryAt: Math.floor(g.clock.t) + 60 }), await act(g)), 'TurnLost'); assert.equal(read(day).sends, 6 + 5);
}));

test('A11c one that stood still while its signed order waited for room at the server: the order does not go any more', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), choice = await act(g), turn = path.join(p.dir, 'bridge.turn');
  full(g); g.waited = async () => { g.waited = null; g.clock.t += 5; writeFileSync(turn, '1 another-client at-work 1'); };
  const { error } = await tell(b, 'play_act', { choice }); rmSync(turn);
  assert.deepEqual([error?.code, error?.sent, g.handed], ['TurnLost', null, []]);
}));

test('A12 the player\'s files cannot be written any more once an order has left (a full disk): it is told as not known, then followed, and never sent again', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), choice = await act(g), state = path.join(p.dir, 'state.json'), kept = `${state}.kept`;
  g.says = async () => { renameSync(state, kept); mkdirSync(state); return null; };
  const { error } = await tell(b, 'play_act', { choice }); g.says = null; rmdirSync(state); renameSync(kept, state);
  assert.deepEqual([error.code, error.sent, g.handed.length], ['EISDIR', null, 1], JSON.stringify(error)); assert.match(error.message, /may have left: play_status shows what was sent/);
  assert.match((await tell(b, 'play_act', { choice })).why, /one action per turn/); assert.equal((await tell(b, 'play_status')).lastOrders[0].state, 'landed'); assert.equal(g.handed.length, 1);
}));

test('A13 a call that waited behind another one of its own client, and then finds another client at work: its 30 seconds count from when it came', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), turn = path.join(p.dir, 'bridge.turn'), now = Date.now; let later = 0, second; await tell(b, 'play_status');
  when(g, /^\/h\//, async () => { second = tell(b, 'play_status'); await new Promise(r => setTimeout(r, 5)); later = 31_000; writeFileSync(turn, '1 another-client at-work 1'); });
  Date.now = () => now() + later;
  try { await tell(b, 'play_status'); assert.equal((await second).error?.code, 'PlayerBusy'); } finally { Date.now = now; rmSync(turn, { force: true }); }
}));

test('A14 the world does not answer just then: each play tool says so and that nothing was sent, an order too; a moment later it goes', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g), fetch = g.op.fetch;
  g.op.fetch = async (url, init) => { if (new URL(String(url)).pathname === '/h/status') throw new TypeError('fetch failed'); return fetch(url, init); };
  for (const [name, args] of [['play_status'], ['play_options'], ['play_act', { choice }]]) {
    const { error, ...rest } = await tell(b, name, args); assert.deepEqual([error?.code, error?.sent, rest], ['WorldUnreadable', false, { ok: false }], name);
    assert.match(error.message, /^the world could not be read now \(.*fetch failed.*\): nothing was sent, ask again in a moment$/, name);
  }
  assert.deepEqual(g.handed, []); g.op.fetch = fetch; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
}));

test('A15 the call after an order that was given up is not stopped with it: it waits for room at the server as ever', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g), stop = new AbortController(), reads = g.server.gate.readBuckets; let waited = 0;
  when(g, /\/context$/, () => stop.abort());
  assert.equal((await b.callTool('play_act', { choice }, { signal: stop.signal })).structuredContent.error.code, 'Cancelled');
  for (const k of [...reads.keys.m.keys()]) reads.drain(k, 1_000);
  g.waited = async ms => { waited += ms; g.clock.t += ms / 1000; };
  const s = await tell(b, 'play_status'); assert.equal(s.you?.entered, true, JSON.stringify(s)); assert.ok(waited >= 1000, `${waited} ms`);
}));
