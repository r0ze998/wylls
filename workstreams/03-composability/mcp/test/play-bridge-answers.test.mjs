// (2026-12-26, launch) What a player who plays through the local bridge hears when an order does NOT simply land, for an entry,
// a first village and a village act: the REAL bridge, the REAL public server on a loopback port, and behind them the simulated World 4
// (e2e/march-world.mjs). KEY-FREE: nobody has a key, nothing signs. An entry that lands is not here: the player's client accepts
// only the relay's real signature on it (play-bridge-e2e.test.mjs has that; it makes keys and is not in the ordinary run).
//   A1 a dry run is a rehearsal that worked, nowhere told as a refusal, and it goes at once when the operator switches play on
//   A2 the server's day is used up: its own word, nothing left, the player waits     A3 the operator's own cap keeps its own word
//   A3b the operator's places for this network are used up: when there is room again, and half an hour's rest at most     A3c a limit of the caller's own holds in a dry run too
//   A4 an answer that does not say whether the order left: not known, and never sent twice
//   A4b the world's gateway is away for a moment: nothing left, and half a minute later the order may be tried again
//   A5 a HALT file is said before an order is tried, and stops it     A6 a client that starts again for every order keeps one place
//   A7 two clients of one player on one computer (every window of an AI program starts a bridge of its own over the same folder): one player     A8 at the same moment too
//   A9 to look costs the other client nothing     A10 a HALT file, and a client that gives the call up, stop an order until it leaves
//   A11 a client that stood still until another one went on sends nothing more; it says so, or that its order may have left     A12 so does one that cannot write any more; before the order is signed, the turn stays free
//   A12c an order leaves only once it is written down as signed: no room on the disk at any one write of the journal
//   A13 a call that waited behind another one of its own client has waited: it does not begin its 30 seconds anew     A14 the world, or the server, does not answer, or the world's address only sends visitors on: every play tool says so
//   A15 the call after one that was given up waits for room at the server as ever     A16 a player never runs out of calls     A17 the day whose orders are counted is the operator's
//   A18 a call that is given up, or halted, while its bridge still connects or waits for room at the server, waits no longer
//   A19 the server fails after it passed an order on: not known     A20 play_status finds out what became of an order
//   A21, A22 an order that got too old on its way, or while it waited for room, is signed anew; what is said to that one counts     A23 no new session: not sent     A24 the gateway's own "not yet"
//   A25 what is asked for before an order is signed does not come: nothing left, nothing is held back
//   A26 an entry or a first village that landed and that the world does not show yet is not asked for again     A27 the operator's word that a player had its entry of the day stops it for minutes
//   A28 tries that never left use up nothing     A29 what nobody could look for is told as that     A30 an entry and a first village whose answers were lost: the world shows them, and the turn is used well
//   A31 a new world: what the player's files hold of the old one counts no more     A32 the world moves, or is another one, while a client is open
//   A33 the 30 days of the key that signs a player's orders: it gets a later end by itself     A34 or it does not     A35 not in a dry run     A36 nor for a call that was given up
//   A37 the words of the answers: an order by its transaction's name and no other, a building by its name, whose plan it is, whose money the limits count
//   A38 the bridge's own limit of the day counts what the next order costs     A39 an entry and a first village need no session key
//   A40 what did not leave for a reason that passes: when it may be asked for again     A41 a first village whose place another player took a moment ago
//   A42 each newcomer is offered the places that the page would offer to it     A43 a first village that failed on the chain, and what the operator's book makes of it
//   A44 what a failed order holds back counts from its own turn     A45 a player with no village hears when to ask again over a turn's end too     A46 the address shows another world than the server's
//   A47 what never landed is given back to the bridge's own limit     A48 the chain's word is kept; its silence is none     A50 places that could not be read     A51, A52 waits: the gap, and a header
//   A53 a write of the journal that a slow disk holds up over the end of the turn, while another window goes on     A54 an id that is not on offer     A55 what a read tool is asked for
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { HOST } from '../../../../permutation-gateway/screens/w4/operator.mjs';
import { GENESIS_TS } from '../../../../permutation-gateway/screens/w4/world.mjs';
import { seasonAddresses } from '../../../../permutation-server/web/frontier/faddr.mjs';
import { createHerald } from '../../../../permutation-server/web/frontier/herald.mjs';
import { planHomes, seasonPlace } from '../../../../permutation-server/web/frontier/home.mjs';
import { ringOf } from '../../../../permutation-server/web/frontier/fgeo.mjs';
import { freshState } from '../../../13-citizens/resident/local/journal.mjs';
import { operatorDay } from '../../../13-citizens/resident/devnet/transport.mjs';
import { publicHomes } from '../examples/external-resident/public.mjs';
import { marchWorld, SENDS_ON } from '../e2e/march-world.mjs';
import { createStdioHandler, BRIDGE_TOOLS, entryNext, asItIs, placeGone } from '../src/play-bridge.mjs';
import { DRY_RUN_AHEAD } from '../src/play-remote.mjs';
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

test('A3c a dry run too: a limit of this caller\'s own refuses it; until there is room again nothing more is asked of the server, and the order is not held back as refused', () => run({ mode: 'dry-run', limits: { addressEntriesPerDay: 1 } }, async g => {
  g.bridge(g.newcomer('a')); assert.equal((await g.ask('play_act', { choice: 'join' })).outcome, 'dry-run');
  g.bridge(g.newcomer('b')); const asked = counted(), entries = () => asked.filter(x => x === 'submit_signed_entry').length;
  const r = await g.ask('play_act', { choice: 'join' }); assert.deepEqual([said(r), r.dryRun, entries()], [['act', 'not-sent', false, 'PlayDailyCap'], undefined, 1], JSON.stringify(r)); assert.match(r.detail, /1 entries came from this network today/);
  const o = await g.ask('play_options'), again = await g.ask('play_act', { choice: 'join' });
  assert.deepEqual([o.canActNow, o.options[0].held, again.did, again.sent, again.until, entries()], [false, undefined, 'wait', false, o.myLimit?.until, 1], JSON.stringify([o, again])); assert.match(again.why, /^not sent: this bridge waits \(/);
  g.clock.t = Date.parse(o.myLimit.until) / 1000 + 1; g.w.settle(); await g.ask('play_act', { choice: 'join' }); assert.equal(entries(), 2);
}));

for (const [what, begin, route, cap] of ORDERS) {
  test(`A1 ${what} in a dry run: a rehearsal that worked, and nothing reaches the gateway`, () => run({ mode: 'dry-run' }, async g => {
    const choice = await begin(g), r = await g.ask('play_act', { choice });
    assert.deepEqual([...said(r), r.dryRun], ['act', 'dry-run', false, null, true], JSON.stringify(r)); assert.match(r.detail, /McpDryRun/);
    assert.deepEqual(g.handed, []);
    const s = await g.ask('play_status');
    assert.deepEqual([s.server.mode, s.dryRun, s.dryRunsSeen, s.you.entered], ['dry-run', DRY_RUN_AHEAD, 1, what !== 'an entry']);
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
    assert.deepEqual([s.server.today.writesLeft, s.server.note, s.dryRun], [0, undefined, undefined], 'here the number does stop everybody, and nothing is a rehearsal');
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

  for (const [how, answer] of [['an uncoded 500', () => new Response('<html>error</html>', { status: 500, headers: { 'content-type': 'text/html' } })], ['a 504', () => json(504, { error: 'gateway timeout' })],
    ['the gateway\'s own 500', () => json(500, { error: 'boom' })], ['a 502 that says the send was refused', () => json(502, { code: 'LocalActSendRefused', error: 'x' })], ['a 503 without a code', () => json(503, { error: 'x' })],
    ['a 504 that names another transaction', () => json(504, { code: 'RelayOutcomeUnknown', error: 'its outcome is not known yet', signature: 'S'.repeat(88) })]]) {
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
  const p = g.player('a'); g.bridge(p, { limits: { maxSendsDay: 1 } });
  assert.equal((await g.ask('play_act', { choice: await act(g) })).outcome, 'dry-run'); assert.equal(JSON.parse(readFileSync(path.join(p.dir, 'state.json'), 'utf8')).day.acts, 0);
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
  assert.match(BRIDGE_TOOLS.find(t => t.name === 'play_status').description, /`lastOrders`: [^)]*`expired-unknown`: nobody saw it land, and it cannot land any more: its `says` tells whether anybody could look; one that you did not give was given earlier, or in another window of your AI program/);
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

/** What the bridges started after this ask of the server, in order: the tools' names; and `/h/season` each time one begins with its world. */
const counted = () => {
  const inner = globalThis.fetch, asked = [];
  globalThis.fetch = (url, init) => { const at = new URL(String(url)).pathname, m = at === '/public/mcp' ? JSON.parse(init.body) : null; if (m?.method === 'tools/call') asked.push(m.params.name); else if (at === '/h/season') asked.push(at); return inner(url, init); };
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

/** `then` is run once, when the world is asked for something that is `at`: its path, and the body behind it (the answer comes after it). */
const when = (g, at, then) => { const was = g.op.fetch; g.op.fetch = async (url, init) => { if (at.test(`${new URL(String(url)).pathname} ${init?.body ?? ''}`)) { g.op.fetch = was; await then(); } return was(url, init); }; };
/** What an act is made of, asked for its player (without one the gateway says what it is). */
const OF_AN_ACT = /\/context .*"wallet"/;
/** The server has no room for a write until a second has passed. */
const full = g => g.server.gate.globalBucket.drain('all', 1_000);
/** [when it is stopped, how many of the player's sends of the day it counts as, how long its own gap to the next one is, the order with a stop then]. */
const MOMENTS = [
  ['while it waits for its turn', 0, 0, async (g, p, stop, ask) => { let end; const other = playerTurn(p.dir).alone(() => new Promise(r => { end = r; })), r = ask(); await new Promise(r => setTimeout(r, 50)); await stop(); const at = performance.now(), said = await r; assert.ok(performance.now() - at < 15_000, 'it waits no longer: the 30 seconds are not waited out'); end(); await other; return said; }],
  ['while the world is looked at', 0, 0, (g, _p, stop, ask) => { when(g, /^\/h\//, stop); return ask(); }],
  // (stopped that late, it counts as a try: one of the player's own sends of the day, and the gap between two of them)
  ['while the operator is asked for what is to be signed', 1, 30, (g, _p, stop, ask) => { when(g, OF_AN_ACT, stop); return ask(); }],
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
    // (once it has begun, an order has its line, which says that nothing left, and who stopped it)
    const lines = async () => (await tell(b, 'play_status')).lastOrders.map(o => [o.state, o.code]), stoppedBy = code => (gap ? [['not-sent', code]] : []);
    rmSync(halt); assert.deepEqual([(await tell(b, 'play_status')).mySendsToday.sends, await lines()], [sends, stoppedBy('Halted')]); g.clock.t += gap;
    const given = await begin(g, p, () => say('{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":2,"reason":"stopped"}}'), () => order(2));
    assert.deepEqual([given, g.handed], [null, []], 'no answer, and nothing left'); g.clock.t += gap;
    assert.deepEqual(await lines(), stoppedBy('Cancelled'));   // (where the tool's text sends a client that got no answer)
    const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.outcome, g.handed.length], ['landed', 1], JSON.stringify(r));
  }));
}

for (const [what, begin, route] of ORDERS) {
  test(`A10 ${what} that a HALT file stops right before it is signed: nothing is sent, and it is not held back afterwards`, () => run({}, async g => {
    const choice = await begin(g); await g.ask('play_options');
    const halt = path.join(g.newcomer('a').dir, 'HALT'), put = () => writeFileSync(halt, ''), next = g.op.nextHash, ask = g.op.fetch;
    when(g, OF_AN_ACT, put); g.op.nextHash = () => { put(); return next(); };   // (what an act is made of, and an entry or a village)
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

test('A11 a client that stood still until another one went on: it says that nothing left, or that its order may have; what the other one wrote stays', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), choice = await act(g), [turn, state] = ['bridge.turn', 'state.json'].map(f => path.join(p.dir, f));
  const others = () => { writeFileSync(turn, '1 another-client at-work 1'); }, lost = async () => { const r = await tell(b, 'play_act', { choice }); rmSync(turn); return r.error; };
  const before = readFileSync(state, 'utf8'); when(g, /^\/h\//, others);
  const e = await lost(); assert.deepEqual([e.code, e.sent, g.handed, readFileSync(state, 'utf8')], ['TurnLost', false, [], before]); assert.match(e.message, /another client of this player went on meanwhile \(play_status shows what it did\)$/);
  // the order had left when it stood still: that is in the files, so it is followed and never sent again
  g.says = async () => { others(); return null; };
  const late = await lost(); assert.deepEqual([late.code, late.sent, g.handed.length], ['TurnLost', null, 1]); assert.match(late.message, /may have left: play_status shows what was sent/); g.says = null;
  assert.deepEqual((await tell(b, 'play_status')).lastOrders.map(o => o.state), ['landed']);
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
  assert.deepEqual([error?.code, error?.sent, g.handed], ['TurnLost', false, []]);
}));

test('A12 the player\'s files cannot be written any more once an order has left (a full disk): it is told as not known, then followed, and never sent again', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), choice = await act(g), state = path.join(p.dir, 'state.json'), kept = `${state}.kept`;
  g.says = async () => { renameSync(state, kept); mkdirSync(state); return null; };
  const { error } = await tell(b, 'play_act', { choice }); g.says = null; rmdirSync(state); renameSync(kept, state);
  assert.deepEqual([error.code, error.sent, g.handed.length], ['EISDIR', null, 1], JSON.stringify(error)); assert.match(error.message, /may have left: play_status shows what was sent/);
  assert.match((await tell(b, 'play_act', { choice })).why, /one action per turn/); assert.equal((await tell(b, 'play_status')).lastOrders[0].state, 'landed'); assert.equal(g.handed.length, 1);
}));

test('A12b the player\'s files cannot be written before its order is signed (a full disk): it hears that nothing was sent, and the same turn can be used once there is room', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), choice = await act(g), inTheWay = path.join(p.dir, 'devnet-budget.json.tmp');
  mkdirSync(inTheWay); const { error } = await tell(b, 'play_act', { choice }); rmdirSync(inTheWay);
  assert.deepEqual([error.code, error.sent, g.handed], ['EISDIR', false, []], JSON.stringify(error));
  assert.deepEqual(said(await tell(b, 'play_act', { choice })), ['act', 'landed', true, null]);
}));

/** The `n`th write of a player's journal from here on is half done when `then` runs (what it throws, the write fails with). → what ends that, and tells whether there was such a write. */
const inWrite = (n, then) => {
  let i = 0; Object.defineProperty(Object.prototype, 'toJSON', { configurable: true, value() { if (Object.hasOwn(this, 'journal') && ++i === n) then(); return this; } });
  return () => { delete Object.prototype.toJSON; return i >= n; };
};
for (const [what, begin, route] of ORDERS) test(`A12c ${what}: no room on the disk at any one write of the journal: it leaves only once it is written down as signed, and not a second time`, async () => {
  const heard = [];
  for (let n = 1, more = true; more; n++) await run({}, async g => {
    const choice = await begin(g), end = inWrite(n, () => { throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }); });
    g.says = () => json(504, { error: 'gateway timeout' });   // (nobody hears what becomes of it)
    const r = await g.ask('play_act', { choice }); more = end(); if (!more) return;
    heard.push([r.error?.code, r.error?.sent, g.handed.length]); g.clock.t += 30;
    await g.ask('play_act', { choice }); assert.deepEqual(g.handed, [route], `write ${n}: once there is room it goes, or it had left before`);
  });
  // (a newcomer's first file;) the decision; the order as it is meant; the same as signed, and only then it leaves; what became of it
  assert.deepEqual(heard, [...Array(what === 'an entry' ? 4 : 3).fill(['ENOSPC', false, 0]), ['ENOSPC', null, 1]]);
});

test('A13 a call that waited behind another one of its own client, and then finds another client at work: its 30 seconds count from when it came', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), turn = path.join(p.dir, 'bridge.turn'), now = Date.now; let later = 0, second; await tell(b, 'play_status');
  when(g, /^\/h\//, async () => { second = tell(b, 'play_status'); await new Promise(r => setTimeout(r, 5)); later = 31_000; writeFileSync(turn, '1 another-client at-work 1'); });
  Date.now = () => now() + later;
  try { await tell(b, 'play_status'); assert.equal((await second).error?.code, 'PlayerBusy'); } finally { Date.now = now; rmSync(turn, { force: true }); }
}));

/** The next call of the server's tool `name` is answered by `then(go, id)` (`go()`: the server's own answer; `id`: the call's), once. */
const nextCall = (name, then) => {
  const inner = globalThis.fetch; let done = false;
  globalThis.fetch = async (url, init) => {
    const m = !done && new URL(String(url)).pathname === '/public/mcp' ? JSON.parse(init.body) : null;
    if (m?.params?.name !== name) return inner(url, init);
    done = true; return then(() => inner(url, init), m.id);
  };
};
/** No room at the server for the next `secs` seconds. */
const noRoom = secs => new Response('{"error":{"code":-32000,"message":"rate limited","data":{"reason":"rate"}}}', { status: 429, headers: { 'retry-after': String(secs) } });
/** A tool's error as the server writes one. */
const toolError = (id, error) => json(200, { jsonrpc: '2.0', id, result: { isError: true, structuredContent: { ok: false, error: { message: 'why', ...error } } } });
/** The signed bytes that the bridge hands to the server from now on. */
const signedBytes = () => { const inner = globalThis.fetch, seen = []; globalThis.fetch = (url, init) => { const a = new URL(String(url)).pathname === '/public/mcp' ? JSON.parse(init.body).params?.arguments : null, tx = a?.tx ?? a?.transaction_b64; if (tx) seen.push(tx); return inner(url, init); }; return seen; };

test('A14 the world does not answer just then: each play tool says so and that nothing was sent, an order too; a moment later it goes', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g), fetch = g.op.fetch;
  g.op.fetch = async (url, init) => { if (new URL(String(url)).pathname === '/h/status') throw new TypeError('fetch failed'); return fetch(url, init); };
  for (const [name, args] of [['play_status'], ['play_options'], ['play_act', { choice }]]) {
    const { error, ...rest } = await tell(b, name, args); assert.deepEqual([error?.code, error?.sent, rest], ['WorldUnreadable', false, { ok: false }], name);
    assert.match(error.message, /^the world could not be read now \(.*fetch failed.*\): nothing was sent, ask again in a moment$/, name);
  }
  assert.deepEqual(g.handed, []); g.op.fetch = fetch; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
}));

test('A14c the world\'s address only sends visitors on: each play tool says so, where to, and what to start the bridge with; also where the server named it', async () => {
  for (const named of [false, true]) await run(named ? { worldUrl: SENDS_ON } : {}, async g => {
    const p = g.player('a', RICH), b = g.bridge(p, named ? {} : { herald: SENDS_ON });
    for (const [name, args] of [['play_status'], ['play_options'], ['play_act', { choice: 'suggested' }]]) {
      const { error } = await tell(b, name, args); assert.deepEqual([error?.code, error?.sent], ['WrongWorldAddress', false], name);
      assert.match(error.message, /https:\/\/world\.example,? only sends its visitors on, to https:\/\/w4\.example, and this bridge follows no redirect: nothing was sent\. .*World 4 at world4\.….*\(--herald\)$/, name);
      assert.equal(/that the MCP server names/.test(error.message), named); assert.equal(/tell the server's operator/.test(error.message), named);
    }
    assert.deepEqual(g.handed, []); const own = g.bridge(p, { herald: HOST });
    assert.deepEqual([(await tell(own, 'play_status')).world.address, (await tell(own, 'play_act', { choice: await act(g) })).outcome], [HOST, 'landed']);
  });
});

test('A14b the public server itself does not answer when a client starts: each play tool says that it was the server, and that nothing was sent', () => run({}, async g => {
  const p = g.player('a', RICH); g.bridge(p); const choice = await act(g), b = g.bridge(p), inner = globalThis.fetch;
  globalThis.fetch = async (url, init) => (new URL(String(url)).pathname === '/public/mcp' ? new Response('', { status: 503 }) : inner(url, init));
  for (const [name, args] of [['play_status'], ['play_options'], ['play_act', { choice }], ['get_world_status']]) { const { error } = await tell(b, name, args); assert.deepEqual([name, error?.code, error?.sent], [name, 'ServerUnavailable', false]); }
  globalThis.fetch = inner; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
}));

test('A15 the call after an order that was given up is not stopped with it: it waits for room at the server as ever', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g), stop = new AbortController(); let waited = 0;
  when(g, OF_AN_ACT, () => stop.abort());
  assert.equal((await b.callTool('play_act', { choice }, { signal: stop.signal })).structuredContent.error.code, 'Cancelled');
  nextCall('get_play_info', () => noRoom(3)); g.waited = async ms => { waited += ms; g.clock.t += ms / 1000; };
  const s = await tell(b, 'play_status'); assert.deepEqual([s.you?.entered, s.server?.mode, waited], [true, 'on', 3000], JSON.stringify(s));
}));

test('A15b who the server is, is asked once when a client starts, and once more for each look: each request counts for the player\'s day', () => run({}, async g => {
  const p = g.player('a', RICH); g.bridge(p); const choice = await act(g), inner = globalThis.fetch; let asked = 0;
  globalThis.fetch = (url, init) => { if (new URL(String(url)).pathname === '/public/mcp' && JSON.parse(init.body).params?.name === 'get_play_info') asked += 1; return inner(url, init); };
  const count = async (name, args) => { const was = asked, r = await g.ask(name, args); assert.equal(r.ok, undefined, JSON.stringify(r)); return asked - was; };
  g.bridge(p); assert.deepEqual([await count('play_act', { choice }), await count('play_options'), await count('play_status')], [1, 1, 1]);
}));

test('A16 a player never runs out of calls: after thousands of them play_act still acts', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), choice = await act(g), state = path.join(p.dir, 'state.json');
  writeFileSync(state, JSON.stringify({ ...JSON.parse(readFileSync(state, 'utf8')), decisions: 5_000 }));
  const r = await tell(b, 'play_act', { choice }); assert.equal(r.outcome, 'landed', JSON.stringify(r));
}));

test('A17 the day whose orders are counted is the operator\'s: used up, that is told with its end; from then on the next order goes', () => run({ turn: 88 }, async g => {
  const b = g.bridge(g.player('a', RICH), { limits: { maxSendsDay: 2 } });
  for (let i = 0; i < 2; i++) { g.pass(i * 600); assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed'); }
  g.clock.t += 60; const { myLimit } = await tell(b, 'play_options'); assert.match(myLimit.why, /^my own limit of 2 /);
  // (in the middle of this world's own day of 144 turns)
  g.pass(); assert.ok(g.clock.t * 1000 >= Date.parse(myLimit.until) && Math.floor(g.w.turn() / 144) === 0);
  const r = await tell(b, 'play_act', { choice: await act(g) }); assert.equal(r.outcome, 'landed', JSON.stringify(r));
}));

for (const [client, known] of [['a client that has still to connect', false], ['a client at work', true]]) {
  for (const [name, args] of [['play_status', {}], ['play_options', {}], ['play_act', { choice: 'suggested' }], ['get_world_status', {}]]) {
    test(`A18 ${name} of ${client} is given up while the server has no room: it waits no longer, and keeps no other client waiting`, () => run({}, async g => {
      const p = g.player('a', RICH), b = g.bridge(p), stop = new AbortController(), inner = globalThis.fetch; let waits = 0;
      if (known) await tell(b, 'play_options');
      globalThis.fetch = async (url, init) => (new URL(String(url)).pathname === '/public/mcp' ? noRoom(5) : inner(url, init));
      g.waited = async () => { waits += 1; if (waits === 2) stop.abort(); };
      await b.callTool(name, args, { signal: stop.signal }); globalThis.fetch = inner;
      assert.deepEqual([waits, g.handed], [2, []]);
    }));
  }
}

test('A18b a HALT file that is put there while play_act still connects: told as that, and nothing is waited for any more', () => run({}, async g => {
  const p = g.player('a', RICH); g.bridge(p); const choice = await act(g), b = g.bridge(p), halt = path.join(p.dir, 'HALT'), inner = globalThis.fetch; let waits = 0;   // (started again)
  globalThis.fetch = async (url, init) => (new URL(String(url)).pathname === '/public/mcp' ? noRoom(5) : inner(url, init));
  g.waited = async () => { waits += 1; if (waits === 2) writeFileSync(halt, ''); };
  const { error } = await tell(b, 'play_act', { choice }); globalThis.fetch = inner; assert.deepEqual([error.code, error.sent, waits], ['Halted', false, 2]);
  rmSync(halt); g.waited = null; g.clock.t += 20; const r = await tell(b, 'play_act', { choice }); assert.equal(r.outcome, 'landed', JSON.stringify(r));
}));

for (const [how, answer] of [['an HTTP 500 of its own', () => json(500, { error: 'server_error' })], ['a tool error that says nothing of it', id => toolError(id, { code: 'InternalError' })]]) {
  test(`A19 the server fails after it passed an order on, with ${how}: not known, never told as "not sent", and not sent again`, () => run({}, async g => {
    const b = g.bridge(g.player('a', RICH)), choice = await act(g);
    nextCall('submit_signed_act', async (go, id) => { await (await go()).text(); return answer(id); });
    const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.outcome, r.sent, g.handed.length], ['act', 'unknown', null, 1], JSON.stringify(r));
    g.clock.t += 20; assert.match((await tell(b, 'play_act', { choice })).why, /^an earlier order is not settled yet/); assert.equal(g.handed.length, 1);
  }));
}

test('A15c an order right after a look asks the server nothing more of itself; one that comes long after it does, once', () => run({}, async g => {
  const asked = counted(), b = g.bridge(g.player('a', RICH)), choice = await act(g), info = async o => { asked.length = 0; await tell(b, 'play_act', { choice: o }); return asked.filter(x => x === 'get_play_info').length; };
  assert.equal(await info(choice), 0); g.pass(); assert.equal(await info('suggested'), 1);
  // (a client that has just been started has just asked)
  for (const [tool, args] of [['play_status', {}], ['play_options', {}], ['play_act', { choice: 'wait' }]]) { const fresh = g.bridge(); asked.length = 0; await tell(fresh, tool, args); assert.equal(asked.filter(x => x === 'get_play_info').length, 1, tool); }
}));

test('A20 what became of an order is told by play_status, without another order: landed, or known by nobody for good; to look writes nothing', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), state = path.join(p.dir, 'state.json'), last = async () => { const was = readFileSync(state, 'utf8'), [l] = (await tell(b, 'play_status')).lastOrders; assert.equal(readFileSync(state, 'utf8'), was); return [l.state, l.code]; };
  // (the gateway sent it, and then had a failure: its answer names the transaction)
  nextCall('submit_signed_act', async (go, id) => { const { signature } = (await (await go()).json()).result.structuredContent.body; return json(200, { jsonrpc: '2.0', id, result: { isError: false, structuredContent: { status: 500, body: { error: 'x', code: 'LocalActFailed', detail: { signature } } } } }); });
  g.quiet = true; assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'unknown'); assert.deepEqual(await last(), ['unknown', 'LocalActFailed']);
  g.quiet = false; assert.deepEqual(await last(), ['landed', null]);
  // (the answer was lost, so nobody can name its transaction: it cannot land any more when its blockhash is over)
  g.pass(); g.says = () => new Response('<html>error</html>', { status: 500, headers: { 'content-type': 'text/html' } });
  const r = await tell(b, 'play_act', { choice: await act(g) }); assert.equal(r.outcome, 'unknown'); assert.equal((await last())[0], 'unknown');
  // (what the looks found out is written down, and into the log, by the order after them)
  assert.deepEqual(r.log.filter(l => l.step === 'reconcile').map(l => l.outcome), ['landed'], JSON.stringify(r.log));
  g.clock.t += 121; assert.equal((await last())[0], 'expired-unknown');
}));
test('A20b an order that failed in the world after its answer was lost: from then on play_options holds it back as play_act does', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g); g.quiet = true; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'unknown'); g.quiet = 'failed'; g.pass();
  assert.deepEqual((await tell(b, 'play_status')).lastOrders.map(l => l.state), ['failed']);
  const held = (await tell(b, 'play_options')).options.find(o => o.id === choice)?.held?.join(), r = await tell(b, 'play_act', { choice }); assert.match(held ?? '', /held after 1 refusal/); assert.ok(r.why.endsWith(held), JSON.stringify([held, r]));
}));

/** What the world's gateway says to an order whose blockhash is over: nothing was sent, sign it anew. */
const tooOld = route => (route === '/f/devnet-play/act/sponsored' ? json(422, { code: 'LocalActRejected', error: 'LocalActRejected', detail: { err: 'BlockhashNotFound', logs: [] } })
  : json(409, { code: 'BlockhashExpired', error: 'the transaction\'s blockhash is too old, or not one this relay gave out (GET /f/relay); nothing was sent, build it again with a fresh one' }));
for (const [what, begin, route] of ORDERS) {
  test(`A21 ${what} that got too old on its way: signed anew, in the same call; too old once more, it is told so and nothing is held back`, () => run({}, async g => {
    const choice = await begin(g), bytes = signedBytes(); let old = 1;
    g.says = async at => (old-- > 0 ? tooOld(at) : null);
    const r = await g.ask('play_act', { choice }); assert.deepEqual([g.handed, new Set(bytes).size], [[route, route], 2], JSON.stringify(r));
    if (what === 'a village act') { assert.deepEqual([r.outcome, (await g.ask('play_status')).mySendsToday.sends], ['landed', 1]); g.pass(); } else rmSync(path.join(g.newcomer('a').dir, 'state.json'));
    old = 9; g.clock.t += 60; g.handed.length = 0; const again = what === 'a village act' ? await act(g) : choice, t = await g.ask('play_act', { choice: again });
    assert.deepEqual([said(t), g.handed], [['act', 'not-sent', false, 'BlockhashExpired'], [route, route]], JSON.stringify(t));
    const [l] = (await g.ask('play_status')).lastOrders; assert.deepEqual([l.state, l.code], ['not-sent', 'BlockhashExpired']);
    g.clock.t += 20; const o = await g.ask('play_options'); assert.deepEqual([o.canActNow, o.options.find(x => x.id === again)?.held], [true, undefined], JSON.stringify(o));
  }));

  test(`A22 ${what} that waited long for room at the server is signed anew after the wait`, () => run({}, async g => {
    const choice = await begin(g), made = [], went = [], { nextHash, fetch } = g.op, tool = { '/f/join': 'submit_signed_entry', '/f/relay': 'submit_signed_village' }[route] ?? 'submit_signed_act';
    // (when the blockhash of an entry or a village is given out, and that of an act)
    g.op.nextHash = () => { made.push(g.clock.t); return nextHash(); }; g.op.fetch = (url, init) => { if (/sponsored-context/.test(init?.body)) made.push(g.clock.t); return fetch(url, init); };
    g.waited = async ms => { g.clock.t += ms / 1000; }; g.says = async () => { went.push(g.clock.t); return null; };
    nextCall(tool, (_go, id) => toolError(id, { code: 'PlayRateLimited', sent: false, retryAfterSecs: 25 })); const bytes = signedBytes();
    await g.ask('play_act', { choice }); assert.deepEqual([g.handed, new Set(bytes).size, made.length, went[0] - made[0], went[0] - made[1]], [[route], 2, 2, 25, 0]);
  }));
}

test('A21b signed anew, and refused then for another reason: that is what the player is told', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g), retryAt = Math.floor(g.clock.t) + 3600; let n = 0;
  g.says = async at => (n++ === 0 ? tooOld(at) : json(429, { code: 'SponsorActDailyCount', error: 'used up', retryAt }));
  const r = await tell(b, 'play_act', { choice }); assert.deepEqual([said(r), g.handed.length], [['act', 'not-sent', false, 'SponsorActDailyCount'], 2], JSON.stringify(r));
  assert.deepEqual((await tell(b, 'play_options')).myLimit, { why: "the operator's cap: SponsorActDailyCount", until: new Date(retryAt * 1000).toISOString() });
}));

test('A22b a wait of a few seconds: the same signed order goes', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g); g.waited = async ms => { g.clock.t += ms / 1000; };
  nextCall('submit_signed_act', (_go, id) => toolError(id, { code: 'PlayRateLimited', sent: false, retryAfterSecs: 10 })); const bytes = signedBytes();
  assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed'); assert.deepEqual([bytes.length, new Set(bytes).size], [2, 1]);
}));

test('A23 the server knows the session no more, and opens no new one: the order did not leave, is not held back, and goes a moment later', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g), at = g.clock.t;
  nextCall('submit_signed_act', (_go, id) => { const inner = globalThis.fetch; globalThis.fetch = async (url, init) => { if (new URL(String(url)).pathname !== '/public/mcp') return inner(url, init); globalThis.fetch = inner; return new Response('', { status: 503 }); }; return toolError(id, { code: 'SessionUnknown', sent: false }); });
  const r = await tell(b, 'play_act', { choice }); assert.deepEqual([said(r), g.handed], [['act', 'not-sent', false, 'ServerUnavailable'], []], JSON.stringify(r));
  const { myLimit } = await tell(b, 'play_options'); assert.ok(Date.parse(myLimit.until) <= (at + 30) * 1000, JSON.stringify(myLimit));
  g.clock.t += 30; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
}));

for (const [moment, code, error, more, secs] of [
  ['before the world\'s gateway has seen the entry', 'Unavailable', 'the player\'s record is not there yet (a village comes after the Join); nothing was sent, try again shortly', { retryIn: 5 }, 20],   // (five seconds by the gateway, and the bridge's own gap after a send)
  ['while the gateway finds no world to serve', 'WorldUnavailable', 'season 4 is not there yet', {}, 30]]) {
  test(`A24 a first village asked for ${moment}: not sent, and seconds later the same place can be asked for again in the same turn`, () => run({}, async g => {
    const choice = await ORDERS[1][1](g), at = g.clock.t; g.says = () => json(503, { code, error, ...more });
    const r = await g.ask('play_act', { choice }); assert.deepEqual([said(r), g.handed], [['act', 'not-sent', false, code], ['/f/relay']], JSON.stringify(r)); assert.match(r.detail, /is not there yet/);
    assert.deepEqual((await g.ask('play_options')).myLimit?.until, iso(at + secs));
    g.clock.t += secs; const o = await g.ask('play_options'); assert.deepEqual([o.canActNow, o.options.find(x => x.id === choice)?.held], [true, undefined], JSON.stringify(o));
  }));
}

for (const [what, begin, route] of ORDERS) {
  for (const [how, answer] of [['no answer', () => { throw new TypeError('fetch failed'); }], ['an HTTP 500', () => json(500, { error: 'server_error' })], ['an HTTP 500 of the world\'s gateway', (_go, id) => json(200, { jsonrpc: '2.0', id, result: { isError: false, structuredContent: { status: 500, body: { error: 'internal error', code: null } } } })], ['a tool error', (_go, id) => toolError(id, { code: 'HeraldUnavailable', retryable: true })]]) {
    test(`A25 ${what}: the server gives ${how} when it is asked what is to be signed: nothing left, nothing is held back, and within half a minute it goes`, () => run({}, async g => {
      const choice = await begin(g), at = g.clock.t; nextCall(route === '/f/devnet-play/act/sponsored' ? 'get_play_act_context' : 'get_play_relay', answer);
      const r = await g.ask('play_act', { choice }); assert.deepEqual([said(r).slice(0, 3), g.handed], [['act', 'not-sent', false], []], JSON.stringify(r)); assert.match(r.code, /^(Server|Herald|Gateway)Unavailable$/);
      const { myLimit } = await g.ask('play_options'); assert.ok(Date.parse(myLimit.until) <= (at + 30) * 1000, JSON.stringify(myLimit));
      g.clock.t += 30; const o = await g.ask('play_options'); assert.deepEqual([o.canActNow, o.options.find(x => x.id === choice)?.held], [true, undefined], JSON.stringify(o));
      await g.ask('play_act', { choice }); assert.deepEqual(g.handed, [route]);
    }));
  }
}

/** The player's folder as its last client left it: its orders (`lines`: the journal's), which transaction each of them became (`names`), and more of its state. */
const left = (g, p, lines, { names = {}, ...more } = {}) => {
  mkdirSync(p.dir, { recursive: true });
  writeFileSync(path.join(p.dir, 'state.json'), JSON.stringify({ ...freshState({ wallet: p.keys.wallet.address, goal: 'village-first', nation: p.nation }), world: `${g.w.seasonId}:${GENESIS_TS}`, journal: lines, ...more }));
  writeFileSync(path.join(p.dir, 'devnet-sigs.json'), JSON.stringify({ schema: 'ws13-devnet-sigs-v1', map: names }));
};
const line = (g, kind, order, fields, state, turn = g.w.turn()) => ({ bell: turn, id: kind, kind, order, fields, state, at: g.clock.t * 1000, attempts: 1, signature: `own ${kind}`, signedAtMs: g.clock.t * 1000 });
const entry = (g, state, turn = g.w.turn()) => ({ [`b${turn}:join`]: line(g, 'join', 'Join', { faction: 2, session_expiry: Math.floor(g.clock.t) + 2_591_400 }, state, turn) });

test('A26 an entry that landed, and that the world does not show yet: it is not asked for again, the player hears why, and its first village goes in the same turn', () => run({}, async g => {
  const p = g.newcomer('a'); left(g, p, entry(g, 'landed')); const b = g.bridge(p), o = await tell(b, 'play_options');
  assert.deepEqual([o.options.map(x => x.id), o.suggested, o.askAgainInSecs], [['join'], 'wait', 30], JSON.stringify(o)); assert.match(o.options[0].held?.join() ?? '', /^your entry landed in turn \d+; the world's record does not show it yet/); assert.equal(o.suggestedWhy, o.options[0].held[0]);
  for (const choice of ['join', 'suggested']) { const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.sent, r.askAgainInSecs], ['wait', false, 30], JSON.stringify(r)); assert.match(r.why, /your entry landed in turn \d+; the world's record does not show it yet/); }
  const { you } = await tell(b, 'play_status'); assert.equal(you.entered, false); assert.equal(you.note, o.options[0].held[0]); assert.deepEqual(g.handed, []);
  g.enter(p); const home = (await tell(b, 'play_options')).options.find(x => !x.held)?.id; await tell(b, 'play_act', { choice: home }); assert.deepEqual(g.handed, ['/f/relay'], home); assert.equal((await tell(b, 'play_status')).you.note, undefined);
}));

test('A26b the same of a first village, from the turn after it; and a record that is two turns old is told as it stands', () => run({}, async g => {
  const p = g.citizen('a'), last = g.w.turn() - 1; left(g, p, { [`b${last}`]: line(g, 'home', 'PlaceHome', { p: 0, q: 2, site: 1 }, 'landed', last) }, { lastActBell: last }); const b = g.bridge(p), o = await tell(b, 'play_options');
  assert.deepEqual([o.options.length > 0, o.options.every(x => /^your first village was founded in turn \d+; the world's record does not show it yet/.test(x.held?.[0])), o.suggested], [true, true, 'wait'], JSON.stringify(o));
  assert.deepEqual([(await tell(b, 'play_act', { choice: o.options[0].id })).sent, g.handed], [false, []]);
  g.pass(); const later = await tell(b, 'play_options'); assert.deepEqual([later.canActNow, later.options.some(x => !x.held), later.askAgainInSecs], [true, true, undefined], JSON.stringify(later));
}));

/** From now on the chain says `state` (or what that gives; null: it does not answer) of every transaction it is asked for. → the names it was asked for. */
const chainSays = state => {
  const inner = globalThis.fetch, asked = [];
  globalThis.fetch = async (url, init) => {
    const m = new URL(String(url)).pathname === '/public/mcp' ? JSON.parse(init.body) : null;
    if (m?.params?.name !== 'get_play_transaction') return inner(url, init);
    asked.push(m.params.arguments.signature); const word = typeof state === 'function' ? state() : state;
    if (word?.code) return toolError(m.id, word);   // (the server itself says no)
    return json(200, { jsonrpc: '2.0', id: m.id, result: { isError: false, structuredContent: word === null ? { status: 503, body: { code: 'WorldUnavailable', error: 'the node did not answer' } } : { status: 200, body: { state: word, slot: 9 } } } });
  };
  return asked;
};
for (const [what, who, kind, order, fields] of [['an entry', 'newcomer', 'join', 'Join', g => ({ faction: 2, session_expiry: Math.floor(g.clock.t) + 2_591_400 })], ['a first village', 'citizen', 'home', 'PlaceHome', () => ({ p: 0, q: 2, site: 1 })]]) {
  test(`A26c ${what} of the turn before, whose answer was lost: the chain says now that it landed, and the world's record is late; an order straight away does not ask for it again`, () => run({}, async g => {
    const p = g[who]('a'), last = g.w.turn() - 1, key = `b${last}${kind === 'join' ? ':join' : ''}`, choice = kind === 'join' ? 'join' : (g.bridge(p), (await g.ask('play_options')).options.at(-1).id);
    left(g, p, { [key]: line(g, kind, order, fields(g), 'unknown', last) }, { names: { [`own ${kind}`]: '3'.repeat(88) }, lastActBell: last }); const asked = chainSays('landed'), b = g.bridge(p);
    for (const c of [choice, 'suggested']) { const r = await tell(b, 'play_act', { choice: c }); assert.deepEqual([r.did, r.sent, r.askAgainInSecs, g.handed], ['wait', false, 30, []], JSON.stringify(r)); assert.match(r.why, /the world's record does not show it yet/); }
    assert.ok(asked.length > 0 && asked.every(x => x === '3'.repeat(88)), JSON.stringify(asked));
  }));
}

test('A26d an order from the last seconds of a turn, whose answer was lost and that the chain says now landed: the next one keeps the bridge\'s own gap, and is not held back as refused', () => run({ into: 590 }, async g => {
  const b = g.bridge(g.player('a', RICH)), first = await act(g); g.quiet = true; assert.equal((await tell(b, 'play_act', { choice: first })).outcome, 'unknown');
  g.quiet = false; g.clock.t += 12; g.w.settle(); const o = await tell(b, 'play_options'), choice = o.options.find(x => !x.held && x.kind !== 'muster').id; assert.deepEqual([o.turn, o.blocked, o.canActNow, g.handed.length], [32, undefined, false, 1], JSON.stringify(o));
  const asked = counted(), r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.sent, r.until, g.handed.length], ['wait', false, o.myLimit.until, 1], JSON.stringify(r));
  g.clock.t = Date.parse(r.until) / 1000; assert.equal((await tell(b, 'play_options')).options.find(x => x.id === choice).held, undefined); asked.length = 0; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
  assert.equal(asked.filter(x => x === 'get_play_transaction').length, 1, 'the chain is asked for the new order alone: its word on the old one is known since the look');
}));

test('A27 the operator says that this player had its entry of the day (the last one may still show, or be proven lost): the player hears until when at most, and may ask again minutes later', () => run({}, async g => {
  const p = g.newcomer('a'), b = g.bridge(p), at = Math.floor(g.clock.t), retryAt = at + 9 * 3600; g.says = () => json(429, { code: 'SponsorWalletLimit', error: 'join refused: this wallet already had 1 free Join(s) today', retryAt });
  const r = await tell(b, 'play_act', { choice: 'join' }); assert.deepEqual(said(r), ['act', 'not-sent', false, 'SponsorWalletLimit'], JSON.stringify(r)); assert.ok(r.detail.endsWith(`there is room again from ${new Date(retryAt * 1000).toISOString()} at the latest`), r.detail);
  const { myLimit } = await tell(b, 'play_options'); assert.ok(Date.parse(myLimit.until) <= (at + 120) * 1000, JSON.stringify(myLimit)); assert.match(myLimit.why, /at the latest$/);
  // (it had landed: the world shows it, and the first village goes while its place is kept)
  g.says = null; g.enter(p); g.clock.t += 121; const home = (await tell(b, 'play_options')).options.find(x => !x.held).id; await tell(b, 'play_act', { choice: home }); assert.deepEqual(g.handed, ['/f/join', '/f/relay']);
}));

for (const [what, begin, route] of ORDERS) {
  test(`A28 ${what} that did not leave, again and again in one turn: each try is told so, uses up nothing, and the fifth goes`, () => run({ into: 5 }, async g => {
    const choice = await begin(g); g.says = () => json(503, { code: 'WorldUnavailable', error: 'the world cannot be read just now; nothing was sent', retryIn: 5 });
    for (let i = 1; i <= 4; i++) {
      const r = await g.ask('play_act', { choice }); assert.deepEqual([said(r), g.handed.length], [['act', 'not-sent', false, 'WorldUnavailable'], i], JSON.stringify(r));
      g.clock.t += 20; const o = await g.ask('play_options'); assert.deepEqual([o.canActNow, o.options.find(x => x.id === choice)?.held], [true, undefined], `${i}: ${JSON.stringify(o)}`);
    }
    g.says = null; await g.ask('play_act', { choice }); assert.deepEqual([g.handed.length, g.handed.at(-1), g.w.turn()], [5, route, 31]);
  }));
}

test('A29 an order that nobody saw land, once it cannot land any more: whether anybody could look for it is said; the village shows the rest', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), last = async () => (await tell(b, 'play_status')).lastOrders[0];
  // (its transaction has a name, and the chain never confirms it)
  g.quiet = true; assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'unknown'); g.clock.t += 121; const seen = await last(); assert.equal(seen.state, 'expired-unknown'); assert.match(seen.says, /^no landing was seen/); assert.doesNotMatch(seen.says, /nobody could look/);
  g.quiet = false; g.pass(); g.says = () => new Response('<html>error</html>', { status: 500, headers: { 'content-type': 'text/html' } });
  assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'unknown'); assert.equal((await last()).says, undefined); g.clock.t += 121;
  const lost = await last(); assert.equal(lost.state, 'expired-unknown'); assert.match(lost.says, /^its answer was lost.*nobody could look.*it may have landed: your village and its stores show it$/);
  // (the next order writes it down: told in the same words from then on)
  g.says = null; g.pass(); await tell(b, 'play_act', { choice: await act(g) }); const [, then] = (await tell(b, 'play_status')).lastOrders; assert.deepEqual([then.state, then.says], [lost.state, lost.says]);
}));

/** The relay's word on an order that it sent, and that it cannot name an end of. */
const sentSomewhere = () => json(504, { code: 'RelayOutcomeUnknown', error: 'relay send outcome is unknown; inspect the signed signature before another write', signature: 'S'.repeat(88) });
test('A30 an entry and a first village whose answers were lost, and which the world shows a moment later: told as landed; the village goes in the turn of the entry, and nothing more in that turn', () => run({}, async g => {
  const p = g.newcomer('a'), b = g.bridge(p), turn = g.w.turn();
  g.says = at => { if (at === '/f/join') g.enter(p); return sentSomewhere(); };
  const r = await tell(b, 'play_act', { choice: 'join' }); assert.deepEqual(said(r), ['act', 'unknown', null, 'RelayOutcomeUnknown'], JSON.stringify(r)); assert.match(r.next, /first village can go in this same turn/); assert.equal(r.askAgainInSecs, 30);
  g.clock.t += 30; const s = await tell(b, 'play_status'), o = await tell(b, 'play_options'); assert.deepEqual([s.you.entered, s.lastOrders.map(l => [l.order, l.state]), o.canActNow], [true, [['Join', 'landed']], true], JSON.stringify([s.lastOrders, o]));
  const home = o.options.find(x => !x.held), { p: x, q: y, site } = home.fields; g.says = () => { g.w.found({ wallet: p.keys.wallet.address, p: x, q: y, site }); return sentSomewhere(); };
  assert.deepEqual(said(await tell(b, 'play_act', { choice: home.id })), ['act', 'unknown', null, 'RelayOutcomeUnknown']); g.clock.t += 30;
  const then = await tell(b, 'play_status'), more = await tell(b, 'play_options'); assert.deepEqual([then.you.village?.site, then.lastOrders.map(l => [l.order, l.state])], [site, [['PlaceHome', 'landed'], ['Join', 'landed']]]);
  assert.deepEqual([g.w.turn(), more.canActNow], [turn, false]); assert.match(more.blocked, /already acted in turn/);
  g.says = null; assert.equal((await tell(b, 'play_act', { choice: 'suggested' })).sent, false); assert.deepEqual(g.handed, ['/f/join', '/f/relay']);
  g.pass(); assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed');
}));

test('A30b an entry whose answer was lost, and that the world shows only after it was given up: from then on it is told as landed, and it has used up no turn', () => run({}, async g => {
  const p = g.newcomer('a'), b = g.bridge(p); g.says = sentSomewhere; await tell(b, 'play_act', { choice: 'join' });
  const o1 = await tell(b, 'play_options'); assert.deepEqual([o1.canActNow, o1.askAgainInSecs], [false, 30], JSON.stringify(o1)); assert.match(o1.blocked, /not settled yet/); g.clock.t += 121;
  const [lost] = (await tell(b, 'play_status')).lastOrders; assert.equal(lost.state, 'expired-unknown'); assert.match(lost.says, /it may have landed: "entered" shows it$/);
  assert.deepEqual([(await tell(b, 'play_act', { choice: 'join' })).sent, g.handed.length], [false, 1], 'the turn is over for another entry');
  g.enter(p); const [l] = (await tell(b, 'play_status')).lastOrders, o = await tell(b, 'play_options'); assert.deepEqual([l.state, l.says, o.canActNow], ['landed', undefined, true], JSON.stringify([l, o]));
  await tell(b, 'play_act', { choice: o.options.find(x => !x.held).id }); assert.deepEqual(g.handed, ['/f/join', '/f/relay']);
}));

test('A30d of several entries whose answers were lost the world shows one: the last one, unless another is known to have landed, or may still; a first village is known by its place', () => {
  const obs = { seasonId: '4', genesisTs: 1, bell: 9, joined: true, holding: { p: 1, q: 0, site: 3 } }, at = (bell, kind, state, fields = {}) => [`b${bell}${kind === 'join' ? ':join' : ''}`, { bell, kind, order: kind === 'join' ? 'Join' : 'PlaceHome', state, fields }];
  const told = (...lines) => Object.values(asItIs({ world: '4:1', journal: Object.fromEntries(lines), lastActBell: 9 }, obs).journal).map(l => l.state), lost = 'expired-unknown';
  assert.deepEqual(told(at(5, 'join', lost), at(6, 'join', lost)), [lost, 'landed']);
  for (const other of ['landed', 'signed', 'unknown']) assert.deepEqual(told(at(5, 'join', lost), at(6, 'join', other)), [lost, other]);
  assert.deepEqual(told(at(5, 'join', 'refused'), at(6, 'join', 'not-sent')), ['refused', 'not-sent']);
  const here = { p: 1, q: 0, site: 3 }, there = { p: 1, q: 0, site: 4 }; assert.deepEqual(told(at(5, 'join', 'landed'), at(6, 'home', lost, here), at(7, 'home', lost, there)), ['landed', 'landed', lost]);
});

test('A30c what an entry is told to do next: the first village, in the same turn; nothing after one that did not leave', () => {
  for (const [outcome, taken, says] of [['landed', false, /^You are in\. Your first village can go in this same turn/], ['unknown', true, /^The operator's relay took your entry.*"entered": true.*in this same turn/], ['unknown', false, /^Whether your entry left is not known yet.*"entered": true.*in this same turn/]]) {
    const r = entryNext(outcome, taken); assert.match(r.next, says); assert.equal(r.askAgainInSecs, 30);
  }
  for (const outcome of ['not-sent', 'refused', 'failed', 'dry-run', undefined]) assert.deepEqual(entryNext(outcome), {}, outcome);
});

test('A31 the world started anew since this player\'s last order: what its files hold of the old one counts no more, before its first order too', () => run({}, async g => {
  const p = g.player('a', RICH); left(g, p, { b5000: line(g, 'harvest', 'Harvest', {}, 'landed', 5000) }, { world: 'another:1', lastActBell: 5000, failures: { Harvest: { count: 3, until: 5032, code: 'LocalActRejected' } } });
  const b = g.bridge(p), o = await tell(b, 'play_options'); assert.equal(o.canActNow, true, o.blocked); assert.ok(o.options.every(x => !/refusal/.test(x.held?.join() ?? '')), JSON.stringify(o.options)); assert.deepEqual((await tell(b, 'play_status')).lastOrders, []);
  assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed'); g.pass(); await tell(b, 'play_act', { choice: await act(g) });
  const world = readFileSync(path.join(p.dir, 'decisions.jsonl'), 'utf8').trim().split('\n').map(x => JSON.parse(x)).filter(l => l.step === 'world'); assert.deepEqual(world.map(l => [l.outcome, l.world !== 'another:1']), [['entered', true]], 'its log says so, once');
}));
test('A31b a player that entered an earlier world is asked anew, in a new one, which nation it wants', () => run({}, async g => {
  const p = g.newcomer('a'), old = { 'b5:join': line(g, 'join', 'Join', { faction: 2 }, 'landed', 5) };
  left(g, p, old); await assert.rejects(tell(g.bridge({ ...p, nation: 4 }), 'play_status').then(r => { if (r.error) throw Object.assign(new Error(r.error.message), r.error); }), { code: 'NationFixed' });
  left(g, p, old, { world: 'another:1' }); assert.equal((await tell(g.bridge({ ...p, nation: 4 }), 'play_status')).you.nation, 4);
}));

/** What the server says of itself is changed on its way by `change(value)`, for as long as `on()`. */
const infoSays = (on, change) => {
  const inner = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const r = await inner(url, init); if (!on() || new URL(String(url)).pathname !== '/public/mcp' || JSON.parse(init.body).params?.name !== 'get_play_info') return r;
    const j = await r.json(); change(j.result.structuredContent); return json(200, j);
  };
};
for (const [name, args] of [['play_status', {}], ['play_options', {}], ['play_act', { choice: 'suggested' }]]) {
  test(`A32 the world moves to another address while a client is open: ${name} finds it there by itself`, () => run({}, async g => {
    const OLD = 'https://old.example', p = g.player('a', RICH), inner = globalThis.fetch; let moved = false;
    globalThis.fetch = async (url, init) => { const u = new URL(String(url)); if (u.origin !== OLD) return inner(url, init); if (moved) throw new TypeError('fetch failed'); return g.op.fetch(`${HOST}${u.pathname}${u.search}`, init); };
    infoSays(() => !moved, v => { v.worldUrl = OLD; }); const b = g.bridge(p); assert.equal((await tell(b, 'play_status')).world.address, OLD);
    moved = true; const r = await tell(b, name, args); assert.equal(r.error, undefined, JSON.stringify(r)); if (name === 'play_act') assert.equal(r.outcome, 'landed', JSON.stringify(r));
    assert.equal((await tell(b, 'play_status')).world.address, HOST);
  }));
}
test('A32d the server names another address of the world each time it is asked: one look begins anew once, and ends', () => run({}, async g => {
  const TWO = ['https://one.example', 'https://two.example'], inner = globalThis.fetch, asked = []; let on = true;
  globalThis.fetch = async (url, init) => { const u = new URL(String(url)); return TWO.includes(u.origin) ? g.op.fetch(`${HOST}${u.pathname}${u.search}`, init) : inner(url, init); };
  let n = 0; infoSays(() => on, v => { asked.push(v.worldUrl = TWO[n++ % 2]); if (asked.length > 40) throw new Error('and again'); });
  const b = g.bridge(g.player('a', RICH)); await tell(b, 'play_status'); asked.length = 0;
  for (const name of ['play_status', 'play_options']) { const r = await tell(b, name); assert.deepEqual([r.error, asked.splice(0).length], [undefined, 2], `${name}: heard of the new address, and began there`); }
  on = false; assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed');
}));

/** A season's record as if it were that of season `id` (its number stands in the account's header, too). */
const asSeason = (rec, id) => { const b = Buffer.from(rec.bytes_b64, 'base64'); b.writeBigUInt64LE(BigInt(id), 8); return { ...rec, season: id, bytes_b64: b.toString('base64') }; };
test('A32b the server serves another world than the one this client began with: the next look finds out, and the next order is one of that world', () => run({}, async g => {
  const p = g.player('a', RICH), season = seasonAddresses(g.w.program, '999').season; let before = true;
  infoSays(() => before, v => { for (const x of [v.world, v.gatewayInfo]) Object.assign(x, { season, season_id: '999' }); });
  const inner = globalThis.fetch; globalThis.fetch = async (url, init) => { const r = await inner(url, init); return before && new URL(String(url)).pathname === '/h/season' ? json(200, asSeason(await r.json(), '999')) : r; };   // (its address shows that one, too)
  const b = g.bridge(p); assert.notEqual((await tell(b, 'play_status')).error?.code, 'WrongWorldAddress');
  before = false; assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed');
}));

test('A32c the operator pays for no order any more while a client is open, so nothing could begin: the player still sees its village, and what is paid', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p); let off = false; infoSays(() => off, v => { v.operatorPays.acts = false; v.gatewayInfo.actions = { sponsored: false, route: 'act', commands: [] }; });
  await tell(b, 'play_status'); off = true; for (let i = 0; i < 2; i++) { const s = await tell(b, 'play_status'); assert.deepEqual([s.you?.village?.site, s.operatorPays?.acts], [p.home.site, false], JSON.stringify(s)); }
  off = false; assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed');
}));

const DAY = 86_400, LIFE = 30 * DAY - 600, endOf = (g, p) => g.w.player(p.keys.wallet.address).sessionExpiry, iso = secs => new Date(secs * 1000).toISOString();
for (const [when, ends] of [['in the last week before it ends', 3 * DAY], ['days after it ended', -10 * DAY]]) {
  test(`A33 the key that signs a player's orders, ${when}: the next order gives it a later end first, and goes in the same call; a look sends nothing`, () => run({}, async g => {
    const p = g.player('a', { ...RICH, keyEnds: ends }), b = g.bridge(p), choice = await act(g); assert.equal((await tell(b, 'play_status')).you.sessionKeyEnds, iso(endOf(g, p))); assert.deepEqual(g.handed, []);
    const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.outcome, g.handed], ['landed', ['/f/relay', '/f/devnet-play/act/sponsored']], JSON.stringify(r));
    assert.equal((await tell(b, 'play_options')).myLimit?.until, iso(g.clock.t + 20), 'the gap to the next call is there as ever');
    assert.equal(endOf(g, p), Math.floor(g.clock.t) + LIFE); const s = await tell(b, 'play_status'); assert.deepEqual([s.you.sessionKeyEnds, s.mySendsToday.sends], [iso(endOf(g, p)), 2]);
    g.pass(); assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed'); assert.equal(g.handed.length, 3, 'once');
  }));
}
test('A33b a client that is started for one order alone, after the key has ended: the same', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }); g.bridge(p); const choice = await act(g), b = g.bridge(p); assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed'); assert.deepEqual(g.handed, ['/f/relay', '/f/devnet-play/act/sponsored']);
}));

test('A33c a later end that got too old on its way is signed anew at once, as an order is', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), choice = await act(g); let old = 1; g.says = at => (at === '/f/relay' && old-- > 0 ? json(409, { code: 'BlockhashExpired', error: 'relay refused: blockhash expired' }) : null);
  assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed'); assert.deepEqual(g.handed, ['/f/relay', '/f/relay', '/f/devnet-play/act/sponsored']);
}));
test('A33e a later end that is too old each time: twice in one call, not more; the player hears why, and no order goes with a key that has ended', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), choice = await act(g); g.says = at => (at === '/f/relay' ? json(409, { code: 'BlockhashExpired', error: 'relay refused: blockhash expired' }) : null);
  const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.sent, g.handed], ['wait', false, ['/f/relay', '/f/relay']], JSON.stringify(r)); assert.match(r.why, /could not be given a later end now \(BlockhashExpired/);
}));
test('A33d to wait sends nothing for the key either; and a village that another key moves by now is never taken back', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: DAY }), b = g.bridge(p); assert.equal((await tell(b, 'play_act', { choice: 'wait' })).sent, false); assert.deepEqual(g.handed, []);
  const q = g.newcomer('b'); g.w.join({ wallet: q.keys.wallet.address, session: g.newcomer('c').keys.session.address, nation: q.nation, sessionExpiry: Math.floor(g.clock.t) + DAY });
  const other = g.bridge(q), s = await tell(other, 'play_status'); assert.deepEqual([s.you.entered, s.you.sessionKeyEnds], [true, null]);
  await tell(other, 'play_act', { choice: (await tell(other, 'play_options')).options[0].id }); assert.equal(g.w.player(q.keys.wallet.address).session, g.newcomer('c').keys.session.address);
}));

test('A34 the operator does not take the later end: an order goes while the key still signs; after its end none is signed, the player hears why, and it is asked for again minutes later', () => run({}, async g => {
  const no = at => (at === '/f/relay' ? json(403, { code: 'RelayRejected', error: 'relay refused: not now' }) : null); g.says = no;
  const early = g.player('a', { ...RICH, keyEnds: 3 * DAY }); let b = g.bridge(early); assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed'); assert.deepEqual(g.handed, ['/f/relay', '/f/devnet-play/act/sponsored']);
  const late = g.player('b', { ...RICH, keyEnds: -5 }); b = g.bridge(late); g.handed.length = 0; const choice = await act(g), r = await tell(b, 'play_act', { choice });
  assert.deepEqual([r.did, r.sent, g.handed], ['wait', false, ['/f/relay']], JSON.stringify(r)); assert.match(r.why, /^not sent: this bridge waits \(the key that signs your orders ended at .*Z, and it could not be given a later end now \(RelayRejected: relay refused: not now\)\); ask again after/);
  const o = await tell(b, 'play_options'); assert.deepEqual([o.canActNow, o.myLimit?.until], [false, r.until], JSON.stringify(o.myLimit));
  g.clock.t += 60; assert.equal((await tell(b, 'play_act', { choice })).sent, false); assert.equal(g.handed.length, 1, 'not asked again at once');
  g.says = null; g.clock.t += 600; assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed'); assert.deepEqual(g.handed, ['/f/relay', '/f/relay', '/f/devnet-play/act/sponsored']);
}));

test('A34c the refusal of a later end names a time that is over already: nothing is signed with a key that has ended, and half a minute later it is asked for again', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), choice = await act(g); g.says = at => (at === '/f/relay' ? json(429, { code: 'RateLimited', error: 'slow down', retryAt: Math.floor(g.clock.t) - 5 }) : null);
  const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.sent, r.until, g.handed], [false, iso(g.clock.t + 30), ['/f/relay']], JSON.stringify(r)); g.says = null; g.clock.t += 31; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
}));

test('A34b the operator\'s day is used up when the later end is asked for: that is what the player hears, and the order is not held back for it', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: 3 * DAY }), b = g.bridge(p), choice = await act(g), retryAt = Math.floor(g.clock.t) + 3600; g.says = () => json(429, { code: 'SponsorActDailyCount', error: 'used up', retryAt });
  const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.sent, r.until, g.handed], ['wait', false, iso(retryAt), ['/f/relay']], JSON.stringify(r)); assert.match(r.why, /SponsorActDailyCount/);
  g.says = null; g.clock.t += 3600; const o = await tell(b, 'play_options'); assert.equal(o.options.find(x => x.id === choice)?.held, undefined); assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
}));

test('A34e in the very second in which a refused later end may be asked for again: no order goes with the key that has ended', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), choice = await act(g); g.clock.t = Math.floor(g.clock.t) + 0.5; g.says = at => (at === '/f/relay' ? json(403, { code: 'RelayRejected', error: 'not now', retryIn: 40 }) : null);
  assert.equal((await tell(b, 'play_act', { choice })).until, iso(g.clock.t + 40)); g.says = null;
  g.clock.t += 40.2; const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.sent, g.handed], ['wait', false, ['/f/relay']], JSON.stringify(r)); assert.match(r.why, /the key that signs your orders ended/);
  g.clock.t += 1; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
}));

test('A34f the refusal of a later end says by the clock when it may be asked for again: until then nothing is asked, then it is', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), choice = await act(g), retryAt = Math.floor(g.clock.t) + 400; g.says = at => (at === '/f/relay' ? json(403, { code: 'RelayRejected', error: 'not now', retryAt }) : null);
  for (const late of [0, 200, 398]) { g.clock.t = retryAt - 400 + late; const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.sent, r.until, g.handed], ['wait', false, iso(retryAt), ['/f/relay']], JSON.stringify(r)); }
  g.says = null; g.clock.t = retryAt + 1; g.w.settle(); assert.equal((await tell(b, 'play_act', { choice: await act(g) })).outcome, 'landed');
}));

test('A34d the later end cannot be written down here (a full disk, for instance), so it is not asked for: no order goes with a key that has ended, and the player hears why', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), choice = await act(g); mkdirSync(path.join(p.dir, 'devnet-budget.json.tmp'));
  const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.sent, g.handed], ['wait', false, []], JSON.stringify(r)); assert.match(r.why ?? '', /^not sent: this bridge waits \(the key that signs your orders ended at .*Z, and it could not be given a later end now \(EISDIR/);
}));

test('A35 in a dry run the key gets no later end: nothing is asked, and the order is rehearsed as ever', () => run({ mode: 'dry-run' }, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), r = await tell(b, 'play_act', { choice: await act(g) }); assert.deepEqual([r.outcome, r.dryRun, g.handed, (await tell(b, 'play_status')).dryRunsSeen], ['dry-run', true, [], 1], JSON.stringify(r));
}));

test('A36b an order that is stopped while the world is looked at: the key gets no later end for it either', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), choice = await act(g), halt = path.join(p.dir, 'HALT'); when(g, /^\/h\//, () => writeFileSync(halt, ''));
  const { error } = await tell(b, 'play_act', { choice }); assert.deepEqual([error?.code, error?.sent, g.handed], ['Halted', false, []], JSON.stringify(error)); rmSync(halt);
  assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed', 'and nothing has to be waited for');
}));
test('A36c an order that is given up while its key\'s later end waits for room at the server: the next one asks for it anew, and has not minutes to wait', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), choice = await act(g), c = new AbortController(); nextCall('get_play_relay', () => noRoom(5)); g.waited = async () => { g.waited = null; c.abort(); g.clock.t += 1; };
  const { error } = (await b.callTool('play_act', { choice }, { signal: c.signal })).structuredContent; assert.deepEqual([error?.code, error?.sent, g.handed], ['Cancelled', false, []], JSON.stringify(error));
  g.clock.t += 20; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
}));
test('A36d the world cannot be read right after the key got its later end, because its address only sends visitors on by now: told as that; the order did not go, and goes later', () => run({}, async g => {
  const p = g.player('a', { ...RICH, keyEnds: -5 }), b = g.bridge(p), choice = await act(g), was = g.op.fetch; let on = false;
  g.op.fetch = async (url, init) => { const u = new URL(String(url)); return on && u.pathname.startsWith('/h/') ? new Response(null, { status: 301, headers: { location: `https://new.example${u.pathname}` } }) : was(url, init); }; g.says = at => { on = at === '/f/relay'; return null; };
  const { error } = await tell(b, 'play_act', { choice }); assert.deepEqual([error?.code, error?.sent, g.handed], ['WrongWorldAddress', false, ['/f/relay']], JSON.stringify(error)); assert.match(error.message, /new\.example/);
  on = false; g.says = null; g.clock.t += 20; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed'); assert.equal(g.handed.length, 2);
}));
test('A20c a caravan whose answer was lost and that the chain says left: the built-in plan knows of it, as of any order that landed at once', () => run({}, async g => {
  const p = g.player('a', RICH), last = g.w.turn() - 1; left(g, p, { [`b${last}`]: { ...line(g, 'caravan', 'SendCaravan', {}, 'unknown', last), meta: { seq: 3 } } }, { names: { 'own caravan': '3'.repeat(88) }, lastActBell: last }); chainSays('landed');
  await tell(g.bridge(p), 'play_act', { choice: 'wait' }); const { caravans, journal } = JSON.parse(readFileSync(path.join(p.dir, 'state.json'), 'utf8')); assert.deepEqual([journal[`b${last}`].state, caravans?.sent], ['landed', { seq: 3, bell: g.w.turn() }]);
}));

for (const [how, stop] of [['a HALT file', (p, _c) => writeFileSync(path.join(p.dir, 'HALT'), '')], ['its client', (_p, c) => c.abort()]]) {
  test(`A36 an order that ${how} stops while the key gets its later end does not go`, () => run({}, async g => {
    const p = g.player('a', { ...RICH, keyEnds: 3 * DAY }), b = g.bridge(p), choice = await act(g), c = new AbortController(); g.says = at => { if (at === '/f/relay') stop(p, c); return null; };
    const { error } = (await b.callTool('play_act', { choice }, { signal: c.signal })).structuredContent; assert.deepEqual([error?.sent, g.handed], [false, ['/f/relay']], JSON.stringify(error));
    rmSync(path.join(p.dir, 'HALT'), { force: true }); g.says = null; g.clock.t += 30; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed'); assert.equal(g.handed.length, 2);
  }));
}

test('A37 what an answer calls things: an order by its transaction\'s name on the chain and by no other; a building by its name; the plan as the built-in rule\'s; and the limits as the bridge\'s own, over the operator\'s money', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), o = await tell(b, 'play_options'), builds = o.options.filter(x => x.kind === 'build'), { myLimits } = await tell(b, 'play_status');
  assert.deepEqual(builds.map(x => [x.fields.item, x.what]), [[0, 'Farm'], [1, 'Lumber camp'], [2, 'Quarry'], [3, 'Mine'], [4, 'Mint']]);
  assert.ok(builds.some(x => /the next of the built-in plan/.test(x.why)) && !/\bmy plan\b/.test(JSON.stringify(o)), JSON.stringify(builds)); assert.equal(o.suggestedWhy, o.options.find(x => x.id === o.suggested)?.why);
  assert.match(myLimits.note, /this bridge's own limits.*the operator, who pays them/);
  // (landed; then taken by the relay and not seen yet; then sent before the gateway failed, which names it; then never answered: no name)
  let name = null; const named = then => nextCall('submit_signed_act', async (go, id) => { name = (await (await go()).json()).result.structuredContent.body.signature; return then(id); });
  const ids = r => JSON.stringify(r).match(/[1-9A-HJ-NP-Za-km-z]{64,90}/g) ?? [], order = async () => { const r = await tell(b, 'play_act', { choice: await act(g) }); g.pass(); return r; };
  const seen = signedBytes(); let r = await order(); assert.deepEqual([r.outcome, r.sent, r.detail, new Set(ids(r)).size, ids(r)[0]], ['landed', true, null, 1, r.transaction], JSON.stringify(r)); assert.equal(seen.length, 1);
  named(id => json(200, { jsonrpc: '2.0', id, result: { isError: false, structuredContent: { status: 500, body: { error: 'x', code: 'LocalActFailed', detail: { signature: name } } } } })); g.quiet = true;
  r = await order(); assert.deepEqual([r.outcome, r.sent, r.transaction, r.detail], ['unknown', null, name, 'x'], JSON.stringify(r)); g.quiet = false;
  g.says = () => new Response('<html>error</html>', { status: 500, headers: { 'content-type': 'text/html' } }); r = await order(); assert.deepEqual([r.outcome, r.sent, r.transaction, ids({ ...r, log: r.log.filter(l => l.step === 'act') })], ['unknown', null, undefined, []], JSON.stringify(r));
}));

test('A38 an entry and a first village cost the operator more than an act: where the next one does not fit into the bridge\'s own limit of the day, that is told with its end before it is tried, and none is held back as refused', () => run({ into: 5 }, async g => {
  g.bridge(g.newcomer('b'), { limits: { maxLamportsDay: 3_000_000 } }); assert.equal((await g.ask('play_options')).canActNow, true); g.bridge(g.newcomer('b'), { limits: { maxLamportsDay: 2_000_000 } });
  const e = await g.ask('play_options'); assert.deepEqual([e.canActNow, (await g.ask('play_act', { choice: 'join' })).until, g.handed], [false, e.myLimit?.until, []], JSON.stringify(e));
  const p = g.citizen('a'); mkdirSync(p.dir, { recursive: true }); writeFileSync(path.join(p.dir, 'devnet-budget.json'), JSON.stringify({ schema: 'ws13-devnet-budget-v1', day: operatorDay(g.clock.t * 1000).day, sends: 1, lamports: 5_000_000, lastSendMs: 0, pausedUntilMs: 0, why: null }));
  const b = g.bridge(p, { limits: { maxLamportsDay: 10_000_000 } }), o = await tell(b, 'play_options'), free = o.options.find(x => !x.held).id;
  assert.deepEqual([o.canActNow, o.blocked], [false, undefined], JSON.stringify(o)); assert.match(o.myLimit.why, /^my own limit of 10000000 lamports of operator money today would be passed$/);
  const r = await tell(b, 'play_act', { choice: free }); assert.deepEqual([r.did, r.sent, r.until, r.askAgainInSecs, g.handed], ['wait', false, o.myLimit.until, undefined, []], JSON.stringify(r)); assert.equal((await tell(b, 'play_options')).options.find(x => x.id === free).held, undefined);
  g.clock.t = Date.parse(r.until) / 1000 + 1; g.w.settle(); g.says = sentSomewhere; await tell(b, 'play_act', { choice: (await tell(b, 'play_options')).options.find(x => !x.held).id }); assert.deepEqual(g.handed, ['/f/relay']);
}));

test('A39 a player that entered long ago and has no village yet: its first one is signed by its own key, so it goes at once, though the session key has ended', () => run({}, async g => {
  const p = g.enter(g.newcomer('a'), -5), b = g.bridge(p), choice = (await tell(b, 'play_options')).options[0].id;
  g.says = () => json(503, { code: 'WorldUnavailable', error: 'the world cannot be read just now; nothing was sent', retryIn: 5 }); const r = await tell(b, 'play_act', { choice });
  assert.deepEqual([r.did, r.order, r.code, g.handed], ['act', 'PlaceHome', 'WorldUnavailable', ['/f/relay']], JSON.stringify(r));
}));

for (const [what, begin, route, cap] of ORDERS) {
  test(`A40 ${what} that did not leave for a reason that passes: the answer says from when on it can go, and in how many seconds where that is still in this turn; what the world refused is not asked for again`, () => run({ into: 5 }, async g => {
    const choice = await begin(g), at = () => g.clock.t, order = async says => { g.says = says; return g.ask('play_act', { choice }); }, again = r => [r.outcome, r.sent, r.until, r.askAgainInSecs];
    let r = await order(() => json(503, { code: 'WorldUnavailable', error: 'the world cannot be read just now; nothing was sent', retryIn: 45 })); assert.deepEqual(again(r), ['not-sent', false, iso(at() + 45), 45], JSON.stringify(r));
    // (asked for too early: the same)
    const looks = async (until, secs) => { const o = await g.ask('play_options'); assert.deepEqual([o.canActNow, o.blocked, o.myLimit?.until, o.askAgainInSecs], [until === undefined, undefined, until, secs], JSON.stringify(o)); };
    g.clock.t += 5; r = await g.ask('play_act', { choice }); assert.deepEqual([r.did, r.sent, r.until, r.askAgainInSecs, g.handed.length], ['wait', false, iso(at() + 40), 40, 1], JSON.stringify(r)); await looks(iso(at() + 40), 40);
    g.clock.t += 40; await looks(); r = await order(() => json(429, { code: cap, error: 'x', retryAt: Math.floor(at()) + 1_200 })); assert.deepEqual(again(r), ['not-sent', false, iso(Math.floor(at()) + 1_200), undefined], JSON.stringify(r)); await looks(iso(Math.floor(at()) + 1_200));
    g.clock.t += 1_201; g.w.settle(); r = await order(() => json(422, { code: 'LocalActRejected', error: 'x' })); assert.deepEqual([r.did, r.sent, r.until, r.askAgainInSecs], ['act', false, undefined, undefined], JSON.stringify(r)); assert.ok(g.handed.every(x => x === route));
  }));
}

for (const [into, soon] of [[575, 10], [580, undefined]]) {
  test(`A40b a refusal that takes 12.3 seconds to come, ${600 - into} seconds before the turn's end, and is over 10 seconds later: ${soon ? 'still in this turn' : 'in the next turn, and not told as still in this one'}`, () => run({ into }, async g => {
    const b = g.bridge(g.player('a', RICH)), choice = await act(g); g.says = () => { g.clock.t += 12.3; return json(503, { code: 'WorldUnavailable', error: 'x', retryIn: 10 }); };
    const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.outcome, r.sent, r.until, r.askAgainInSecs], ['not-sent', false, iso(g.clock.t + 10), soon], JSON.stringify(r));
  }));
}

/** The gateway's word on a first village whose place is not free any more: the program refuses it in the simulation, so nothing is sent (permutation-gateway chain.mjs frontierRefusal). */
const placeTaken = () => json(409, { error: 'the transaction would fail: TicketState (45)', code: 'TicketState', programCode: 45 });
test('A41 a first village whose place another player took a moment ago: nothing is used up, and the next free place can go in the same turn; another refusal is held back as ever', () => run({ into: 30 }, async g => {
  const p = g.citizen('a'), turn = g.w.turn(), tried = []; let b = g.bridge(p);
  for (let n = 0; n < 5; n++) {
    if (n === 3) { b.close(); b = g.bridge(p); }   // (also for a client that starts again)
    const o = await tell(b, 'play_options'), at = g.clock.t; assert.deepEqual([o.turn, o.canActNow, o.options.some(x => x.held), tried.includes(o.suggested)], [turn, true, false, false], JSON.stringify(o)); tried.push(o.suggested);
    g.says = placeTaken; const r = await tell(b, 'play_act', { choice: 'suggested' });
    assert.deepEqual([r.order, r.outcome, r.sent, r.code, r.until, r.askAgainInSecs], ['PlaceHome', 'refused', false, 'TicketState', iso(at + 20), 20], JSON.stringify(r)); assert.match(r.next, /not free any more: another village took it.*in this same turn/i);
    assert.equal((await tell(b, 'play_status')).lastOrders[0].state, 'not-sent'); g.clock.t += 20;
  }
  g.says = sentSomewhere; const next = (await tell(b, 'play_options')).suggested; assert.ok(!tried.includes(next)); assert.equal((await tell(b, 'play_act', { choice: next })).outcome, 'unknown'); assert.equal(g.handed.length, 6);
  const c = g.bridge(g.citizen('c')); g.says = () => json(403, { error: 'the transaction would fail: JoinGate (39)', code: 'JoinGate', programCode: 39 }); const no = await tell(c, 'play_act', { choice: 'suggested' });
  assert.deepEqual([no.outcome, no.sent, no.next, no.until], ['refused', false, undefined, undefined], JSON.stringify(no)); assert.equal((await tell(c, 'play_options')).canActNow, false);
}));

test('A41b ... and when both orders left in the same second, one of them fails on the chain: the next free place can go in the next turn, after a second failure too (how many the operator pays for, it says itself)', () => {
  const at = (outcome, count, order = 'PlaceHome') => { const st = { lastActBell: 40, day: { acts: 1 }, failures: { [order]: { count, until: 40 + 2 ** (count + 1), code: null } }, journal: { b40: { bell: 40, kind: 'home', order, state: outcome, attempts: 1 } } };
    const told = placeGone(st, { order, outcome, bell: 40 }, null, 39); return [told && /in the next turn/.test(told.next), st.failures[order].until, st.lastActBell, st.journal.b40.state]; };
  assert.deepEqual(at('failed', 1), [true, 40, 40, 'failed']); assert.deepEqual(at('failed', 2), [true, 40, 40, 'failed']);
  assert.deepEqual(at('refused', 1), [null, 44, 40, 'refused']); assert.deepEqual(at('unknown', 1), [null, 44, 40, 'unknown']); assert.deepEqual(at('failed', 1, 'Build:1'), [null, 44, 40, 'failed']);
});

/** The first three places that the page would offer to `who`, a citizen of `nation`, in its order (home.mjs planHomes). */
const pageHomes = async (nation, who) => {
  const h = createHerald({ base: HOST, fetch: (...a) => globalThis.fetch(...a) }), { season } = await h.season(), overviews = new Map();
  for (const d of [2, 3]) overviews.set(d, await h.overview(d));
  return (await planHomes({ overviews, faction: nation, place: seasonPlace(season), seed: who, read: async (p, q) => (await h.province(p, q)).province ?? null })).candidates.map(x => `home:${x.p},${x.q},${x.site}`);
};
test('A42 newcomers of one nation are not all shown the same first place: each is offered what the page would offer to its address, the same at every look', () => run({}, async g => {
  const first = [];
  for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) {
    const p = g.citizen(name), b = g.bridge(p), o = await tell(b, 'play_options'), ids = o.options.map(x => x.id);
    assert.deepEqual(ids, await pageHomes(2, p.keys.wallet.address), name); assert.deepEqual([(await tell(b, 'play_options')).options.map(x => x.id), o.suggested], [ids, ids[0]]); first.push(ids[0]);
  }
  assert.ok(new Set(first).size >= 3, first.join(' '));
}));

test('A42b the places of a nation: all of them whatever the order; without a player\'s address the order is the old one; what could not be read is told', () => run({}, async g => {
  const key = x => `${x.p},${x.q},${x.site}`, plain = await publicHomes(HOST, 2, { max: 999 }), mine = await publicHomes(HOST, 2, { max: 999, seed: 'somebody' });
  assert.deepEqual(plain.map(key), [...plain].sort((a, b) => ringOf(a.p, a.q) - ringOf(b.p, b.q) || a.p - b.p || a.q - b.q || a.site - b.site).map(key));
  assert.notDeepEqual(mine.map(key), plain.map(key)); assert.deepEqual(mine.map(key).sort(), plain.map(key).sort()); assert.deepEqual((await publicHomes(HOST, 2, { seed: 'somebody' })).map(key).slice(0, 3), mine.slice(0, 3).map(key));
  const inner = globalThis.fetch, missing = []; let down = /\/h\/province\//; globalThis.fetch = async (url, init) => (down.test(String(url)) ? new Response('busy', { status: 503 }) : inner(url, init));
  assert.deepEqual([await publicHomes(HOST, 2, { onUnread: x => missing.push(x) }), missing.length > 1], [[], true]);
  missing.length = 0; down = /\/h\/season/; assert.deepEqual([await publicHomes(HOST, 2, { onUnread: x => missing.push(x) }), missing.length], [[], 1]);
}));

test('A43 a first village that left and failed on the chain: its place is not offered again and another one can go in the next turn; where the operator pays for no more of this player, that is said, and what it means', () => run({}, async g => {
  const p = g.citizen('a'), last = g.w.turn() - 1, gone = (await tell(g.bridge(p), 'play_options')).suggested, [x, y, site] = gone.slice(5).split(',').map(Number);
  left(g, p, { [`b${last}`]: line(g, 'home', 'PlaceHome', { p: x, q: y, site }, 'unknown', last) }, { names: { 'own home': '3'.repeat(88) }, lastActBell: last }); chainSays('failed');
  const b = g.bridge(p), o = await tell(b, 'play_options'); assert.deepEqual([o.canActNow, o.options.some(c => c.held || c.id === gone), o.options.length], [true, false, 3], JSON.stringify(o));
  g.says = () => json(429, { code: 'SponsorVillageUsed', error: 'first village refused: this wallet already had its one operator-paid first village' });
  const r = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([said(r), g.handed], [['act', 'refused', false, 'SponsorVillageUsed'], ['/f/relay']], JSON.stringify(r)); assert.match(r.next ?? '', /no more first villages of this player.*--dir/);
  const [q, s] = [await tell(b, 'play_options'), await tell(b, 'play_status')]; assert.ok(q.notes.includes(r.next), JSON.stringify(q)); assert.equal(s.you.note, r.next);
  // (it did stand, and only the record was late)
  g.w.found({ wallet: p.keys.wallet.address, p: x, q: y, site }); const [then, now] = [await tell(b, 'play_options'), await tell(b, 'play_status')]; assert.deepEqual([then.notes.includes(r.next), now.you.note, now.you.village?.site], [false, undefined, site]);
}));

test('A44 an entry whose answer was lost and that failed on the chain is held for some turns from its own on, however often the player looks, and goes after them', () => run({}, async g => {
  const p = g.newcomer('a'), from = g.w.turn(); left(g, p, entry(g, 'unknown', from - 1), { names: { 'own join': '3'.repeat(88) } }); chainSays('failed'); const b = g.bridge(p); let o = await tell(b, 'play_options');
  assert.match(o.options[0].held?.[0] ?? '', /^held after 1 refusal/, JSON.stringify(o));
  while (o.options[0].held && g.w.turn() < from + 9) { g.pass(); o = await tell(b, 'play_options'); }
  assert.deepEqual([g.w.turn() <= from + 4, o.options[0].held, o.suggested], [true, undefined, 'join'], JSON.stringify(o)); await tell(b, 'play_act', { choice: 'join' }); assert.deepEqual(g.handed, ['/f/join']);
}));

test('A45 a player with no village yet hears in how many seconds to ask again over a turn\'s end too: its place is kept for ten minutes only', async () => {
  await run({ into: 585 }, async g => {
    const b = g.bridge(g.citizen('a')), at = () => g.clock.t, choice = (await tell(b, 'play_options')).suggested;
    g.says = () => json(503, { code: 'WorldUnavailable', error: 'x', retryIn: 45 }); let r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.outcome, r.until, r.askAgainInSecs], ['not-sent', iso(at() + 45), 45], JSON.stringify(r));
    let o = await tell(b, 'play_options'); assert.deepEqual([o.canActNow, o.askAgainInSecs], [false, 45], JSON.stringify(o)); r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.askAgainInSecs], ['wait', 45], JSON.stringify(r));
    // (an answer that took longer than the bridge's own gap between two sends: nothing is left to wait for, and that is said)
    g.clock.t += 45; g.w.settle(); g.says = () => { g.clock.t += 25; return placeTaken(); }; r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.outcome, r.sent, r.until, r.askAgainInSecs], ['refused', false, undefined, 1], JSON.stringify(r));
    // (it may have left: looked for again in half a minute, not in the next turn)
    g.says = sentSomewhere; o = await tell(b, 'play_options'); r = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([r.outcome, r.askAgainInSecs], ['unknown', 30], JSON.stringify(r)); assert.match(r.next, /play_status/); o = await tell(b, 'play_options'); assert.deepEqual([o.canActNow, o.askAgainInSecs], [false, 30], JSON.stringify(o));
  });
  await run({ into: 300 }, async g => {
    const p = g.citizen('a'), turn = g.w.turn(); left(g, p, { [`b${turn}`]: line(g, 'home', 'PlaceHome', { p: 0, q: 2, site: 1 }, 'unknown', turn) }, { names: { 'own home': '3'.repeat(88) }, lastActBell: turn }); chainSays('failed'); const b = g.bridge(p);
    // (its order of this turn is used: the seconds until the next one)
    const o = await tell(b, 'play_options'), r = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([o.canActNow, o.askAgainInSecs, r.did, r.sent, r.askAgainInSecs], [false, 300, 'blocked', false, 300], JSON.stringify([o, r]));
    g.clock.t += 300; g.w.settle(); assert.equal((await tell(b, 'play_options')).canActNow, true);
  });
  // (what it can ask for is held back for longer than that: no look of the next minutes finds anything new)
  await run({ into: 300 }, async g => {
    const p = g.newcomer('a'), turn = g.w.turn(); left(g, p, entry(g, 'refused'), { lastActBell: turn, failures: { Join: { count: 1, until: turn + 4, code: 'SponsorJoinOff' } } }); const b = g.bridge(p);
    const o = await tell(b, 'play_options'), r = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([o.canActNow, o.askAgainInSecs, r.did, r.sent, r.askAgainInSecs], [false, undefined, 'blocked', false, undefined], JSON.stringify([o, r]));
  });
});

/** From now on the server says that it, and its operator, play in the season `me.id` (null: in the one they do). */
const playsIn = g => {
  const inner = globalThis.fetch, me = { id: null };
  globalThis.fetch = async (url, init) => {
    const r = await inner(url, init); if (me.id === null || new URL(String(url)).pathname !== '/public/mcp' || JSON.parse(init.body).params?.name !== 'get_play_info') return r;
    const j = await r.json(), v = j.result.structuredContent; for (const x of [v.world, v.gatewayInfo]) Object.assign(x, { season: seasonAddresses(g.w.program, me.id).season, season_id: me.id });
    return json(200, j);
  };
  return me;
};
for (const [what, herald] of [['--herald names it', HOST], ['the server itself still names it', null]]) {
  test(`A46 the address of the world shows another season than the one the server plays in (${what}): said so, nothing is sent and nothing told as if it were this player's; it goes on once both are the same`, () => run({}, async g => {
    const plays = playsIn(g); plays.id = '999'; const b = g.bridge(g.player('a', RICH), { herald });
    for (const [name, args] of [['play_status', {}], ['play_options', {}], ['play_act', { choice: 'suggested' }]]) {
      const r = await tell(b, name, args); assert.deepEqual([r.ok, r.error?.code, r.error?.sent], [false, 'WrongWorldAddress', false], `${name}: ${JSON.stringify(r)}`);
      assert.ok(r.error.message.includes('season 999') && r.error.message.includes(`season ${g.w.seasonId}`) && r.error.message.includes(HOST), r.error.message); assert.equal(/--herald/.test(r.error.message), herald !== null, r.error.message);
    }
    // (also when an order is the first thing asked for)
    assert.deepEqual(g.handed, []); plays.id = null; const r = await tell(b, 'play_act', { choice: 'suggested' }); assert.equal(r.outcome, 'landed', JSON.stringify(r)); g.pass(); assert.equal((await tell(b, 'play_options')).canActNow, true);
  }));
}

const budgetOf = p => JSON.parse(readFileSync(path.join(p.dir, 'devnet-budget.json'), 'utf8'));
/** So much of the operator's money the player's bridge has counted today. */
const spent = (g, p, lamports, sends = 2) => writeFileSync(path.join(p.dir, 'devnet-budget.json'), JSON.stringify({ schema: 'ws13-devnet-budget-v1', day: operatorDay(g.clock.t * 1000).day, sends, lamports, lastSendMs: 0, pausedUntilMs: 0, why: null }));
test('A47 first villages whose orders never arrived: what they could have cost is given back to the bridge\'s own limit of the day once they cannot land any more, so that a later one goes', async () => {
  const VILLAGE = 7_162_640;
  await run({ into: 5 }, async g => {
    const p = g.citizen('a'), b = g.bridge(p); let broken = true; const inner = globalThis.fetch;
    globalThis.fetch = async (url, init) => { if (broken && init?.body && JSON.parse(init.body).params?.name === 'submit_signed_village') throw new TypeError('fetch failed'); return inner(url, init); };
    for (let n = 0; n < 4; n++) { const r = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([r.did, r.outcome], ['act', 'unknown'], `${n}: ${JSON.stringify(r)}`); assert.deepEqual([budgetOf(p).sends, budgetOf(p).lamports], [1, VILLAGE], `${n}`); g.pass(); }
    const o = await tell(b, 'play_options'); assert.deepEqual([o.canActNow, o.myLimit], [true, undefined], JSON.stringify(o));
    // (given back once, also when the bridge starts again right after)
    writeFileSync(path.join(p.dir, 'devnet-budget.json'), JSON.stringify({ ...budgetOf(p), lamports: 2 * VILLAGE, lastSendMs: g.clock.t * 1000 }));
    for (const again of [b, g.bridge(p)]) { assert.equal((await tell(again, 'play_act', { choice: 'suggested' })).sent, false); assert.equal(budgetOf(p).lamports, VILLAGE); }
    g.clock.t += 20; broken = false; g.says = sentSomewhere; assert.equal((await tell(g.bridge(p), 'play_act', { choice: 'suggested' })).outcome, 'unknown'); assert.deepEqual([g.handed, budgetOf(p).lamports], [['/f/relay'], 2 * VILLAGE]);
  });
  // (a look says so too, before an order has written it down; and one of the operator's day before gives nothing back to this day)
  for (const [day, turn, into, counted, then] of [['the same day', 60, 200, 2 * VILLAGE, 2 * VILLAGE], ['the day before', 90, 30, 10_000, 10_000 + VILLAGE]]) await run({ turn, into }, async g => {
    const p = g.citizen('a'), last = turn - 1, ago = { ...line(g, 'home', 'PlaceHome', { p: 0, q: 2, site: 1 }, 'unknown', last), signedAtMs: (g.clock.t - 130) * 1000 }; left(g, p, { [`b${last}`]: ago }, { lastActBell: last });
    spent(g, p, counted); const b = g.bridge(p), o = await tell(b, 'play_options'); assert.deepEqual([o.canActNow, budgetOf(p).lamports], [true, counted], `${day}: ${JSON.stringify(o)}`);
    g.says = sentSomewhere; assert.equal((await tell(b, 'play_act', { choice: 'suggested' })).did, 'act', day); assert.equal(budgetOf(p).lamports, then, day);
  });
});

/** An entry and a first village: who gives the order, its line's kind, its name and its fields. */
const FIRST = [['an entry', 'newcomer', 'join', 'Join', g => ({ faction: 2, session_expiry: Math.floor(g.clock.t) + 2_591_400 })], ['a first village', 'citizen', 'home', 'PlaceHome', () => ({ p: 0, q: 2, site: 1 })]];
for (const [what, who, kind, order, fields] of FIRST) {
  const begins = (g, ago) => { const p = g[who]('a'), last = g.w.turn() - 1; left(g, p, { [`b${last}${kind === 'join' ? ':join' : ''}`]: { ...line(g, kind, order, fields(g), 'unknown', last), signedAtMs: (g.clock.t - ago) * 1000 } }, { names: { [`own ${kind}`]: '3'.repeat(88) }, lastActBell: last }); return p; };
  test(`A48 ${what} that landed by the chain's word at a look, when the chain does not answer at the order right after: the word is kept, and nothing is asked for a second time`, () => run({ into: 60 }, async g => {
    const p = begins(g, 130); let word = 'landed'; chainSays(() => word); spent(g, p, 8_000_000); const b = g.bridge(p); assert.equal((await tell(b, 'play_status')).lastOrders[0].state, 'landed'); word = null;
    const r = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([r.did, r.sent, r.askAgainInSecs, g.handed], ['wait', false, 30, []], JSON.stringify(r)); assert.match(r.why, /the world's record does not show it yet/);
    assert.equal(budgetOf(p).lamports, 8_000_000, 'what landed has cost what it cost');
  }));
  test(`A48b ${what} that the chain could not be asked about is not taken for lost: nothing goes for some minutes, and that is said; it goes on by the chain's word, or after ten minutes without one`, async () => {
    for (const end of ['the chain says that it does not know it', 'no word for ten minutes']) await run({ into: 60 }, async g => {
      const p = begins(g, 130); let word = end.startsWith('no word') ? { code: 'PlayOff' } : null; chainSays(() => word); const b = g.bridge(p), s = await tell(b, 'play_status'), o = await tell(b, 'play_options'), r = await tell(b, 'play_act', { choice: 'suggested' });
      assert.deepEqual([s.lastOrders[0].state, o.canActNow, o.askAgainInSecs, r.did, r.sent, r.askAgainInSecs, g.handed], ['unknown', false, 30, 'wait', false, 30, []], JSON.stringify([s.lastOrders, o, r]));
      for (const why of [o.blocked, r.why]) assert.match(why, /could not be asked/);
      if (end.startsWith('no word')) { g.clock.t += 480; g.w.settle(); } else word = 'unknown';
      const [lost] = (await tell(b, 'play_status')).lastOrders; assert.equal(lost.state, 'expired-unknown', end); assert[end.startsWith('no word') ? 'match' : 'doesNotMatch'](JSON.stringify(lost), /the chain did not answer when it was asked about it/); const then = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([then.did, g.handed.length], ['act', 1], `${end}: ${JSON.stringify(then)}`);
    });
  });
}
test('A48c an order of the village waits two minutes for the chain\'s word, answered or not: the next one can do no harm', () => run({}, async g => {
  const p = g.player('a', RICH), b = g.bridge(p), first = await act(g); let word = 'pending'; chainSays(() => word); assert.equal((await tell(b, 'play_act', { choice: first })).outcome, 'unknown'); word = null;
  g.clock.t += 100; assert.equal((await tell(b, 'play_options')).canActNow, false);
  const asked = counted(), r = await tell(b, 'play_act', { choice: first }); assert.deepEqual([r.sent, asked.filter(x => x === 'get_play_transaction').length], [false, 1], `asked about it once in a call: ${JSON.stringify(r)}`); g.clock.t += 21; assert.equal((await tell(b, 'play_status')).lastOrders[0].state, 'expired-unknown');
  g.pass(500); const o = await tell(b, 'play_options'); assert.deepEqual([o.canActNow, (await tell(b, 'play_act', { choice: o.options.find(x => !x.held && x.kind !== 'muster').id })).did], [true, 'act'], JSON.stringify(o)); assert.equal(budgetOf(p).lamports, 20_000);
}));

test('A50 the places of the player\'s nation cannot be read just now: that is said, and in half a minute they are asked for again; it is no word on whether one is free', () => run({}, async g => {
  const b = g.bridge(g.citizen('a')), all = (await tell(b, 'play_options')).options.map(x => x.id), inner = globalThis.fetch; let down = () => true;
  globalThis.fetch = async (url, init) => (/\/h\/province\//.test(String(url)) && down(String(url)) ? new Response('busy', { status: 503 }) : inner(url, init));
  const o = await tell(b, 'play_options'); assert.deepEqual([o.options, o.suggested, o.askAgainInSecs], [[], 'wait', 30], JSON.stringify(o)); assert.match(o.suggestedWhy, /could not be read/); assert.ok(!o.notes.some(n => /no untried/.test(n)), JSON.stringify(o.notes));
  for (const choice of ['suggested', all[0]]) { const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.did, r.sent, r.askAgainInSecs], ['wait', false, 30], JSON.stringify(r)); assert.match(r.why, /could not be read/); }
  // (some of them: the places of the others are offered)
  const [, at] = /^home:(-?\d+,-?\d+),/.exec(all[0]); down = url => url.includes(`/h/province/${at}/`); const some = await tell(b, 'play_options'); assert.ok(some.options.length > 0 && !some.options.some(x => x.id.startsWith(`home:${at},`)), JSON.stringify(some)); assert.deepEqual([some.suggested, some.askAgainInSecs], [some.options[0].id, undefined]);
  down = () => false; assert.deepEqual((await tell(b, 'play_options')).options.map(x => x.id), all); assert.deepEqual(g.handed, []);
}));

test('A51 a wait that is shorter than the bridge\'s own gap between two sends: the seconds told are those after which an order does go', () => run({ into: 5 }, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g), at = g.clock.t; g.says = () => json(503, { code: 'WorldUnavailable', error: 'x', retryIn: 5 });
  const r = await tell(b, 'play_act', { choice }), o = await tell(b, 'play_options'); assert.deepEqual([r.until, r.askAgainInSecs, o.myLimit?.until, o.askAgainInSecs], [iso(at + 20), 20, iso(at + 20), 20], JSON.stringify([r, o]));
  g.says = null; g.clock.t += 20; assert.equal((await tell(b, 'play_act', { choice })).outcome, 'landed');
}));

test('A52 the world\'s gateway names a wait in the header of its answer only (its limit for one network): the bridge rests so long, not for half an hour', () => run({ into: 5 }, async g => {
  const b = g.bridge(g.player('a', RICH)), choice = await act(g), limited = more => new Response(JSON.stringify({ code: 'RateLimited', error: 'too many requests from this address; slow down', ...more }), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '40' } });
  g.says = () => limited(); let r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.outcome, r.sent, r.askAgainInSecs], ['not-sent', false, 40], JSON.stringify(r));
  g.clock.t += 40; g.says = () => limited({ retryIn: 50 }); r = await tell(b, 'play_act', { choice }); assert.equal(r.askAgainInSecs, 50, 'its own word, where it has one');
}));

test('A53 a write of the journal that a slow disk holds up over the end of the turn, while another window goes on: that one\'s order stays in it, and nobody orders twice in a turn', async () => {
  const heard = [];
  for (let n = 1, more = true; more; n++) await run({}, async g => {
    const p = g.player('a', RICH), one = g.bridge(p), choice = await act(g), two = g.bridge(p), state = path.join(p.dir, 'state.json'), others = []; await tell(two, 'play_status');
    // (in the middle of that write the turn ends, and another client finds the first one's turn left behind, takes it, and gives an order: all that before the write goes on)
    const its = () => { g.pass(); const s = JSON.parse(readFileSync(state, 'utf8')), turn = g.w.turn(); writeFileSync(state, JSON.stringify({ ...s, world: `${g.w.seasonId}:${GENESIS_TS}`, lastActBell: turn, journal: { ...s.journal, [`b${turn}`]: line(g, 'build', 'Build', {}, 'landed', turn) } })); };
    const end = inWrite(n, () => { for (const fn of [() => {}, its]) others.push(playerTurn(p.dir, { alive: () => false, everyMs: 1 }).alone(async () => fn())); });
    const r = await tell(one, 'play_act', { choice }); more = end(); if (!more) return;
    await Promise.all(others); heard.push([r.error?.code, r.error?.sent, g.handed.length]);
    for (const b of [two, one]) { const again = await tell(b, 'play_act', { choice: 'suggested' }); assert.equal(again.sent, false, `write ${n}: ${JSON.stringify(again)}`); assert.match(again.why, /^already acted in turn \d+/); }
    assert.equal(g.handed.length, heard.at(-1)[2]); g.pass(); assert.equal((await tell(two, 'play_act', { choice: await act(g) })).outcome, 'landed', 'the next turn is anybody\'s');
  });
  assert.deepEqual(heard, [...Array(3).fill(['TurnLost', false, 0]), ['TurnLost', null, 1]]);
});

test('A54 an id that is not on offer: the player hears what is; one that is on offer and held back is told why, without a list', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), o = await tell(b, 'play_options'), ids = o.options.map(x => x.id), no = await tell(b, 'play_act', { choice: 'build:nothing' });
  assert.deepEqual([no.did, no.sent, no.offered, g.handed], ['wait', false, ids, []], JSON.stringify(no));
  const held = o.options.find(x => x.held), why = await tell(b, 'play_act', { choice: held.id }); assert.deepEqual([why.did, why.sent, why.offered, g.handed], ['wait', false, undefined, []], JSON.stringify(why)); assert.match(why.why, /^not sent: /);
}));

test('A55 a read tool that is asked through the bridge: the server is asked for exactly what the client asked for', () => run({}, async g => {
  const b = g.bridge(g.player('a', RICH)), inner = globalThis.fetch, asked = []; await b.listTools();
  globalThis.fetch = (url, init) => { const m = new URL(String(url)).pathname === '/public/mcp' ? JSON.parse(init.body) : null; if (m?.method === 'tools/call') asked.push(m.params); return inner(url, init); };
  const guide = await b.callTool('get_world_guide', { topic: 'rules' }); await b.callTool('get_map_view', { p: 1, q: -1 }); await b.callTool('get_world_guide');
  assert.deepEqual(asked, [{ name: 'get_world_guide', arguments: { topic: 'rules' } }, { name: 'get_map_view', arguments: { p: 1, q: -1 } }, { name: 'get_world_guide', arguments: {} }]); assert.equal(guide.isError, false, JSON.stringify(guide).slice(0, 300));
}));
