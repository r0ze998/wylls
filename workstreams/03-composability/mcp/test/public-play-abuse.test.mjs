// (2026-12-25, launch) Junk callers next to honest ones at the PLAY tools (src/public-play.mjs PlayGate), in virtual time
// (test/junk-sim.mjs). KEY-FREE: "signed" transactions are fixed bytes with a filled slot; the simulated gateway takes the
// honest players' and refuses every other one before it sends anything, as the real one does (400 BadSignature).
//   J1 playing places: hundreds of refused tries hold none; an honest newcomer plays at once
//   J2 one network: junk neighbours behind the same address take neither a player's places nor its rate, and one client
//      that repeats a refused write for ever does not keep a newcomer of that network out
//   J3 the server-wide rate: refused tries, and tries over a day cap, spend none of it; a playing AI never waits
//   J4 newcomers keep coming in while a hundred junk networks try without pause
//   J5 the day's caps: a try in flight is not "used up": nobody is sent away until midnight because of junk
//   J6 one IPv6 holder with a thousand /64 networks is one neighbour, not a thousand
//   J7 a flood of `initialize` does not push out a session that was opened before it
//   J8 what a gateway answer means: refused before the send, or perhaps sent (504, a coded 502)
//   J9 refusals that are nobody's fault (busy, duplicate, too old, the operator's cap) are not held against an honest AI
//   J10 the gate alone: what a refusal gives back, and midnight
//   J11 bytes that are no act (409 LocalActMessageMismatch) count as refused tries like a bad signature
//   J12 thousands of junk networks together reach the gateway a few times a second, and a playing AI never waits
//   J13 the whole server's day count outlives a crowd of networks
//   J14 a book full of sessions that ended long ago costs no live session
//   J19 an address the operator listed as shared (src/shared-ranges.mjs) has no more room to play than any other
//   J18 a network whose player got in is no longer counted among the strangers
//   J17 a client that starts again takes its own earlier place; a full network is told when a place is free
//   J16 a slow gateway: strangers whose tries were refused do not keep newcomers out, and few of their tries reach it
//   J20 refused once or twice: such a newcomer, and its house, does not wait behind strangers that are refused again and again
//   J21 the gate alone: how much of the newcomers' room a network gets, by how often it was refused, and for how long
//   J22 the gate alone: how much of the tries that may reach the gateway newcomers leave to those who play
//   J23 the gate alone: newcomers wait when the tries in flight fill the server, or their network, or its IPv6 /48: each of these is enough
//   J24 the gate alone: a player that got in counts for its IPv6 /48 too
//   J15 dry run: strangers can use up neither the whole server's day nor its playing places, and each caller's own limits hold
import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayGate, PLAY_TOOLS, PLAY_DEFAULTS, callersFault } from '../src/public-play.mjs';
import { encode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { publicSettings } from '../bin/public-settings.mjs';
import { virtualTime, socketlessServer, judgingGateway, honestWrite } from './junk-sim.mjs';
import { lookSigned, SESSION } from './play-fixture.mjs';

const MIN = 60_000;
/** The n-th 32-byte address of a kind (not a key: nothing can sign for it here). */
const who = (kind, n) => { const b = new Uint8Array(32).fill(kind); b[1] = n & 255; b[2] = n >> 8; return encode(b); };
const HONEST = lookSigned({ signer: SESSION }), JUNK = lookSigned({ signer: who(99, 1) });
const act = (wallet, tx = HONEST) => ({ wallet, name: 'Harvest', subject: { holding: { p: 2, q: 0, site: 3 } }, fields: {}, transaction_b64: tx });
const good = tx => tx === HONEST;
/** n unrelated IPv4 networks. */
const net = n => `198.${18 + (n >> 8)}.${n & 255}.7`;
/** The reads of these tests are not the subject: the per-address and global read limits are wide. */
const READS = { anonRate: { burst: 100_000, everySecs: 0.001 }, anonPerDay: 100_000_000, globalRate: { burst: 100_000, everySecs: 0.001 } };

function stage({ latencyMs = 200, limits = {}, mode = 'on', more = {} } = {}) {
  const time = virtualTime(), gw = judgingGateway({ time, good, latencyMs });
  const gate = new PlayGate({ mode, limits, now: time.now, anonymousWrites: true });
  return { time, gw, gate, ...socketlessServer({ time, gate, gatewayFetch: gw.fetch, limits: READS, more }) };
}
/** One junk caller: a new session whenever told to, one fake transaction every `everyMs`, for as long as the test runs. */
function junk(s, address, { everyMs = 5_000, startMs = 0, player = 0, tool = 'submit_signed_act', args = null, max = Infinity, sessions = 1 } = {}) {
  const callers = Array.from({ length: sessions }, () => s.from(address));
  const codes = {};
  (async () => {
    await s.time.sleep(startMs);
    for (const c of callers) await c.open();
    for (let i = 0; i < max; i++) {
      const c = callers[i % sessions];
      const r = await c.tool(tool, args ?? act(who(77, player * 8 + (i % sessions)), JUNK));
      const code = r.code ?? r.out?.body?.code ?? `HTTP ${r.status}`;
      codes[code] = (codes[code] ?? 0) + 1;
      await s.time.sleep(everyMs);
    }
  })();
  return codes;
}
/** Runs `p` while the clock moves (at most `ms`), and gives its result. */
async function during(s, ms, p) { let v, done = false; p.then(x => { v = x; done = true; }); for (let t = 0; t < ms && !done; t += 1_000) await s.time.run(1_000); assert.ok(done, `not finished in ${ms} ms`); return v; }

test('J1 playing places: 210 sessions whose one try was refused hold none; an honest newcomer plays at once', async () => {
  // (without the limit on what known networks may bring to the gateway together, J16: all 210 are to be refused there)
  const s = stage({ limits: { knownRate: { burst: 1_000, everySecs: 0.001 } } });
  for (let n = 0; n < 70; n++) junk(s, net(n), { sessions: 3, everyMs: 1_000, startMs: n * 2_500, player: n, max: 6 });
  await s.time.run(10 * MIN);
  const r = await during(s, MIN, honestWrite(s.time, s.from('203.0.113.5'), 'submit_signed_act', act(who(1, 1))));
  assert.deepEqual([r.ok, r.code, r.tries], [true, null, 1], `${r.message} (after ${s.gw.counts.refused} refused junk tries)`);
  assert.ok(s.gw.counts.refused >= 210, `the gateway refused ${s.gw.counts.refused} junk tries`);
  assert.equal(s.gate.view().sessions.playing, 1, 'only the one that plays holds a place');
});

test('J2 one network: junk neighbours behind the same address take neither a player\'s places nor its rate', async () => {
  const s = stage(), home = '203.0.113.9';
  const player = s.from(home);
  assert.equal((await during(s, MIN, honestWrite(s.time, player, 'submit_signed_act', act(who(1, 2))))).ok, true);
  const codes = junk(s, home, { sessions: 6, everyMs: 1_000, player: 1 });
  const results = [];
  for (let i = 0; i < 30; i++) { await s.time.run(MIN); results.push(await during(s, MIN, honestWrite(s.time, player, 'submit_signed_act', act(who(1, 2))))); }
  assert.deepEqual(results.filter(r => !r.ok || r.tries > 1).map(r => `${r.code} after ${r.tries} tries: ${r.message}`), []);
  assert.ok(s.gw.counts.refused < 80, `the neighbours' junk reached the gateway ${s.gw.counts.refused} times in half an hour`);
  assert.ok(codes.PlayRateLimited > 1_000, 'and they were told to wait the rest of the time');

  // (b) one client of the network repeats its refused write once a second, for ever; a newcomer of that network still gets in
  const b = stage();
  junk(b, home, { everyMs: 1_000, player: 1 });
  await b.time.run(20 * MIN);
  const r = await during(b, MIN, honestWrite(b.time, b.from(home), 'submit_signed_act', act(who(1, 3))));
  assert.deepEqual([r.ok, r.code, r.tries], [true, null, 1], r.message);
});

test('J3 the server-wide rate: refused tries spend none of it; a playing AI never waits', async () => {
  const s = stage();
  const player = s.from('203.0.113.5');
  assert.equal((await during(s, MIN, honestWrite(s.time, player, 'submit_signed_act', act(who(1, 3))))).ok, true);
  for (let n = 0; n < 60; n++) junk(s, net(n), { everyMs: 5_000, startMs: n * 80, player: n });
  const results = [];
  for (let i = 0; i < 30; i++) { await s.time.run(15_000); results.push(await during(s, MIN, honestWrite(s.time, player, 'submit_signed_act', act(who(1, 3))))); }
  assert.deepEqual(results.filter(r => !r.ok || r.tries > 1).map(r => `${r.code} after ${r.tries} tries: ${r.message}`), []);

  // (b) twenty players that have used up their own day go on asking: that spends nothing of the server's rate either
  const d = stage({ limits: { addressWritesPerDay: 2, globalRate: { burst: 5, everySecs: 1 } } });
  for (let n = 0; n < 20; n++) junk(d, net(n), { everyMs: 2_000, startMs: n * 90, args: act(who(55, n)) });
  await d.time.run(5 * MIN);
  const other = d.from('203.0.113.5'), late = [];
  for (let i = 0; i < 2; i++) { late.push(await during(d, MIN, honestWrite(d.time, other, 'submit_signed_act', act(who(1, 4))))); await d.time.run(MIN); }
  assert.deepEqual(late.map(r => [r.ok, r.tries]), [[true, 1], [true, 1]], JSON.stringify(late));
});

test('J4 newcomers keep coming in while a hundred junk networks try without pause', async () => {
  const s = stage({ latencyMs: 1_000 });
  for (let n = 0; n < 100; n++) junk(s, net(n), { sessions: 3, everyMs: 2_000, startMs: n * 17, player: n });
  const results = [];
  for (let i = 0; i < 30; i++) {
    await s.time.run(15_000);
    results.push(await during(s, MIN, honestWrite(s.time, s.from(`203.0.113.${10 + i}`), 'submit_signed_act', act(who(2, i)))));
  }
  assert.deepEqual(results.filter(r => !r.ok).map(r => `${r.code}: ${r.message}`), [], `${results.filter(r => r.ok).length} of 30 newcomers could play`);
  assert.equal(s.gate.view().sessions.playing, 30);
  assert.ok(s.gw.counts.most <= 20, `at most ${s.gw.counts.most} writes were at the gateway at once`);
});

test('J5 the day\'s caps: a try in flight has used up nothing: no honest newcomer is sent away until midnight', async () => {
  // a slow gateway (5 s an answer); ten junk networks each keep two entries in flight; the day has room for 20
  const s = stage({ latencyMs: 5_000 });
  const entry = { tx: JUNK };
  for (let n = 0; n < 10; n++) for (const k of [0, 1]) junk(s, net(n), { tool: 'submit_signed_entry', args: entry, everyMs: 100, startMs: k * 10, player: n * 2 + k });
  await s.time.run(2_000);
  const early = s.from('203.0.113.6');
  await early.open();
  const first = await during(s, MIN, early.tool('submit_signed_entry', { tx: HONEST }));
  assert.notEqual(first.code, 'PlayDailyCap', 'junk in flight is not a used-up day');
  const r = await during(s, 2 * MIN, honestWrite(s.time, s.from('203.0.113.7'), 'submit_signed_entry', { tx: HONEST }));
  assert.deepEqual([r.ok, r.code], [true, null], r.message);
  assert.ok(r.waitedMs <= 30_000, `waited ${r.waitedMs} ms`);
});

test('J6 one IPv6 holder with a thousand /64 networks is one neighbour, not a thousand', async () => {
  const s = stage();
  let entered = 0;
  const codes = {};
  for (let n = 0; n < 300; n++) {
    const c = s.from(`2001:db8:5:${n.toString(16)}::1`);
    s.time.at(n * 700, async () => { await c.open(); const r = await c.tool('submit_signed_entry', { tx: HONEST }); if (r.out?.status === 200) entered++; else codes[r.code] = (codes[r.code] ?? 0) + 1; });
  }
  await s.time.run(10 * MIN);
  assert.ok(entered >= 2 && entered <= 6, `one /48 took ${entered} of the day's 20 entries (${JSON.stringify(codes)})`);
  assert.ok(s.gate.view().sessions.playing <= 9);
  const r = await during(s, MIN, honestWrite(s.time, s.from('2001:db8:77:1::9'), 'submit_signed_entry', { tx: HONEST }));
  assert.deepEqual([r.ok, r.code], [true, null], r.message);
  // the factor is the operator's to choose (WYLLS_MCP_PUBLIC_PLAY_WIDE_FACTOR): providers that put many customers in one /48
  const env = { WYLLS_MCP_PUBLIC_HERALD: 'http://127.0.0.1:9', WYLLS_MCP_PUBLIC_ANONYMOUS: '1', WYLLS_MCP_PUBLIC_PLAY: 'dry-run', WYLLS_MCP_PUBLIC_GATEWAY: 'http://127.0.0.1:8',
    WYLLS_MCP_PUBLIC_EXPECT_PROGRAM: who(3, 3), WYLLS_MCP_PUBLIC_EXPECT_CLUSTER: 'devnet' };
  assert.equal(publicSettings(env).play.limits.wideFactor, 3);
  const wide = stage({ limits: publicSettings({ ...env, WYLLS_MCP_PUBLIC_PLAY_WIDE_FACTOR: '8' }).play.limits });
  let ten = 0;
  for (let n = 0; n < 10; n++) if ((await during(wide, MIN, honestWrite(wide.time, wide.from(`2001:db8:5:${n}::1`), 'submit_signed_entry', { tx: HONEST }))).ok) ten++;
  assert.equal(ten, 10, 'ten customers of one /48');
});

test('J7 a flood of `initialize` does not push out a session that was opened before it', async () => {
  const s = stage();
  const early = s.from('203.0.113.5');
  await early.open();
  for (let n = 0; n < 40; n++) for (let i = 0; i < 300; i++) await s.from(net(n)).open();
  assert.ok(s.gate.issued.size <= 10_000, 'the book stays bounded');
  const r = await during(s, MIN, early.tool('submit_signed_act', act(who(1, 5))));
  assert.equal(r.out?.status, 200, `the session of before the flood still plays: ${r.code}`);
});

test('J14 a book full of sessions that ended long ago costs no live session', async () => {
  let t = Date.UTC(2026, 11, 25, 3);
  const g = new PlayGate({ mode: 'on', now: () => t, anonymousWrites: true });
  for (let n = 0; n < 10_000; n++) g.open(`10.${n >> 8}.${n & 255}.1`);
  t += (PLAY_DEFAULTS.sessionTtlSecs + 60) * 1000;
  const office = Array.from({ length: 5 }, () => g.open('203.0.113.5'));
  assert.deepEqual(office.map(id => g.issued.has(id)), [true, true, true, true, true]);
  // ... nor when the book is full of young ones, one from each network
  for (let n = 0; n < 9_995; n++) g.open(`11.${n >> 8}.${n & 255}.1`);
  assert.deepEqual([g.issued.size, ...office.map(id => g.issued.has(id))], [10_000, true, true, true, true, true]);
  const pair = [g.open('203.0.113.6'), g.open('203.0.113.6')];
  assert.deepEqual(pair.map(id => g.issued.has(id)), [true, true]);
});

test('J8 what the gateway\'s answer means: refused before its send, or perhaps sent; every wait is one the bridge waits out', async () => {
  // (permutation-gateway routes/relay.mjs: 504 RelayOutcomeUnknown once the bytes may have left; devnet-play-act.mjs: 502
  //  LocalActSendRefused after its send was called; every coded 4xx and 503 comes before the send)
  for (const [status, code, counted] of [[504, 'RelayOutcomeUnknown', 1], [502, 'LocalActSendRefused', 1], [500, undefined, 1], [503, 'RelayPending', 0], [503, 'OperatorLowFunds', 0], [409, 'Duplicate', 0], [429, 'SponsorActDailyCount', 0], [400, 'BadSignature', 0], [422, 'LocalActRejected', 0]]) {
    const s = stage();
    s.gw.o.answer = () => ({ status, body: { error: 'x', ...(code ? { code } : {}) } });
    const c = s.from('203.0.113.5');
    await c.open();
    const r = await during(s, MIN, c.tool('submit_signed_entry', { tx: HONEST }));
    assert.equal(r.out.status, status, 'the gateway\'s own answer is passed on');
    assert.deepEqual([s.gate.day.used('w:all'), s.gate.day.used('e:all'), s.gate.view().sessions.playing], [counted, counted, counted], `${status} ${code}`);
  }
  // (src/play-remote.mjs gatewayShim: 30 s at most; a longer wait makes its transport pause for half an hour)
  assert.ok(PLAY_DEFAULTS.refusedPerSession.everySecs <= 30 && PLAY_DEFAULTS.refusedPerAddress.everySecs <= 30);
});

test('J9 refusals that are nobody\'s fault are not held against an honest AI', async () => {
  const old = { err: 'BlockhashNotFound', logs: [] };
  for (const [status, code, detail] of [[503, 'RelayPending'], [409, 'Duplicate'], [429, 'SponsorActDailyCount'], [409, 'BlockhashExpired'], [409, 'UseFileTicket'], [422, 'LocalActRejected', old]]) {
    const s = stage(), c = s.from('203.0.113.5');
    s.gw.o.answer = () => ({ status, body: { error: 'x', code, ...(detail ? { detail } : {}) } });
    await c.open();
    // forty turns of "not now" (one try a minute), then the gateway has room again
    for (let i = 0; i < 40; i++) { const r = await during(s, MIN, c.tool('submit_signed_act', act(who(1, 6)))); assert.equal(r.out.status, status, `try ${i}: ${r.code}`); await s.time.run(20_000); }
    s.gw.o.answer = null;
    const r = await during(s, MIN, honestWrite(s.time, c, 'submit_signed_act', act(who(1, 6))));
    assert.deepEqual([r.ok, r.tries], [true, 1], `${code}: ${r.message}`);
  }
  // (an act that the world itself refuses is its sender's)
  assert.deepEqual([callersFault({ status: 422, body: { code: 'LocalActRejected', detail: { err: { InstructionError: [1, { Custom: 6001 }] } } } }), callersFault({ status: 422, body: { code: 'LocalActRejected' } })], [true, true]);
});

test('J10 the gate alone: a refused try gives the place, the day\'s units and the server\'s token back; its own pace it keeps', () => {
  let t = Date.UTC(2026, 11, 25, 23, 59, 50);
  const g = new PlayGate({ mode: 'on', now: () => t, anonymousWrites: true, limits: { globalRate: { burst: 3, everySecs: 3600 }, sessionRate: { burst: 3, everySecs: 3600 } } });
  const tool = PLAY_TOOLS.find(x => x.name === 'submit_signed_entry'), key = { kind: 'key' };
  const id = g.open('192.0.2.1');
  const go = (o = {}) => g.admit({ sessionId: id, addr: '192.0.2.1', tool, player: who(1, 7), principal: key, ...o });
  for (let i = 0; i < 2; i++) {
    const ticket = go();
    assert.equal(g.day.used('e:all'), 1, 'held while the try is in flight');
    ticket.refused(); ticket.refused(); ticket.accepted();   // (a ticket ends once)
    assert.deepEqual([g.day.used('e:all'), g.day.used('w:all'), g.writers.size, g.metrics.accepted], [0, 0, 0, 0]);
  }
  // the server's three tokens an hour are still there for others; this session has one of its own three left
  const other = g.open('192.0.2.2');
  g.admit({ sessionId: other, addr: '192.0.2.2', tool, player: who(1, 8), principal: key }).accepted();
  const mine = go();
  assert.throws(() => go(), e => e.code === 'PlayRateLimited' && /this session writes too fast/.test(e.message));
  // a try that ends after midnight belongs to the day it began on
  t += 20_000;
  assert.equal(g.day.used('e:all'), 0, 'a new UTC day');
  g.admit({ sessionId: g.open('192.0.2.3'), addr: '192.0.2.3', tool, player: who(1, 9), principal: key });
  mine.refused();
  assert.equal(g.day.used('e:all'), 1, 'yesterday\'s refusal gives nothing back today');
});

test('J11 bytes that are no act count as refused tries, like a bad signature', async () => {
  const s = stage(), home = '203.0.113.9';
  s.gw.o.answer = ({ body }) => (good(body.transaction_b64) ? null : { status: 409, body: { error: 'the signed message is not the stated command', code: 'LocalActMessageMismatch' } });
  let reached = 0;
  const inner = s.gw.o.answer;
  s.gw.o.answer = x => { const a = inner(x); if (a) reached++; return a; };
  const codes = junk(s, home, { sessions: 6, everyMs: 1_000 });
  await s.time.run(30 * MIN);
  assert.ok(reached < 80, `the junk reached the gateway ${reached} times in half an hour (${JSON.stringify(codes)})`);
});

test('J12 thousands of junk networks reach the gateway a few times a second in all; a playing AI never waits', async () => {
  const s = stage({ latencyMs: 5 });   // (a bad signature is refused at once: places in flight alone hold nobody back)
  const player = s.from('203.0.113.5');
  assert.equal((await during(s, MIN, honestWrite(s.time, player, 'submit_signed_act', act(who(1, 1))))).ok, true);
  for (let n = 0; n < 3_000; n++) junk(s, `10.${n >> 8}.${n & 255}.7`, { everyMs: 1_000, startMs: n * 15, player: n % 4_000, max: 5 });
  const results = [];
  let before = s.gw.counts.refused;
  for (let i = 0; i < 4; i++) {
    await s.time.run(10_000);
    results.push(await during(s, MIN, honestWrite(s.time, player, 'submit_signed_act', act(who(1, 1)))));
  }
  assert.deepEqual(results.filter(r => !r.ok || r.tries > 1).map(r => `${r.code} after ${r.tries} tries: ${r.message}`), [], 'the playing AI');
  const reached = s.gw.counts.refused - before;
  assert.ok(reached <= 60 + 5 * 50, `${reached} junk writes reached the gateway in under 50 s`);
});

test('J13 the whole server\'s day count outlives a crowd of networks', () => {
  const d = new PlayGate({ mode: 'on', now: () => Date.UTC(2026, 11, 25, 3), anonymousWrites: true }).day;
  for (let i = 0; i < 20; i++) assert.equal(d.hold('e:all', 20).ok, true);
  for (let n = 0; n < 11_000; n++) d.hold(`w:a:n${n}`, 150).drop();
  assert.deepEqual([d.hold('e:all', 20).ok, d.used('e:all')], [false, 20]);
  assert.ok(d.m.size <= 10_000, 'the networks\' counts stay bounded');
});

test('J15 dry run: nothing is forwarded, so nobody can use up the server for the others; a caller\'s own limits hold', async () => {
  // (a) ten strangers with two made-up entries each, the whole day's 20; then an honest entry
  const s = stage({ mode: 'dry-run' });
  for (let n = 0; n < 10; n++) junk(s, net(n), { tool: 'submit_signed_entry', args: { tx: JUNK }, max: 2, everyMs: 20_000, player: n });
  await s.time.run(5 * MIN);
  assert.equal(s.gate.view().today.entriesLeft, 0, 'they are counted');
  assert.match(s.gate.view().note, /^dry run: .* stops nobody, also at 0 left/, 'and whoever reads that number is told so');
  assert.equal(new PlayGate({ mode: 'on' }).view().note, undefined);
  const c = s.from('203.0.113.7'); await c.open();
  const r = await c.tool('submit_signed_entry', { tx: HONEST });
  assert.deepEqual([r.code, r.out?.dryRun, r.out?.sent], [null, true, false], r.out?.error?.message);
  // (its own two entries a day hold as before)
  await s.time.run(MIN); assert.equal((await c.tool('submit_signed_entry', { tx: HONEST })).out.dryRun, true);
  await s.time.run(MIN); assert.equal((await c.tool('submit_signed_entry', { tx: HONEST })).code, 'PlayDailyCap');

  // (b) 80 networks with three rehearsing sessions each: more than the 200 places there are
  const p = stage({ mode: 'dry-run' });
  const early = p.from('203.0.113.8'); await early.open();
  assert.equal((await early.tool('submit_signed_act', act(who(1, 5)))).out.dryRun, true);
  for (let n = 0; n < 80; n++) junk(p, net(n), { sessions: 3, everyMs: 1_000, startMs: n * 100, player: n, max: 3 });
  await p.time.run(MIN);
  assert.ok(p.gate.view().sessions.playing <= PLAY_DEFAULTS.maxSessions, 'the book does not grow past its size');
  for (const x of [early, p.from('203.0.113.9')]) { if (!x.session) await x.open(); const y = await x.tool('submit_signed_act', act(who(1, x === early ? 5 : 6))); assert.equal(y.out?.dryRun, true, JSON.stringify(y.out)); }
  // (three sessions of one address stay the most, and one session stays one player's)
  const home = Array.from({ length: 4 }, () => p.from('203.0.113.20')), got = [];
  for (const [i, x] of home.entries()) { await x.open(); got.push((await x.tool('submit_signed_act', act(who(3, i)))).code); }
  assert.deepEqual(got, [null, null, null, 'TooManySessions']);

  // (c) three hundred strangers, an order every ten seconds each: the server's rate is not theirs to use up either
  const f = stage({ mode: 'dry-run' });
  for (let n = 0; n < 300; n++) junk(f, net(n), { everyMs: 10_000, startMs: n * 33, player: n });
  await f.time.run(3 * MIN);
  for (let i = 0; i < 5; i++) { const x = f.from(`203.0.113.${30 + i}`); await x.open(); assert.equal((await x.tool('submit_signed_act', act(who(4, i)))).out?.dryRun, true); await f.time.run(7_000); }
  assert.equal(f.gw.counts.taken + f.gw.counts.refused + s.gw.counts.taken + p.gw.counts.refused, 0, 'and nothing was forwarded');
});

test('J16 a gateway that needs seconds to refuse: strangers do not keep newcomers out, and few of their tries reach it', async () => {
  for (const [strangers, latencyMs] of [[40, 8_000], [100, 4_000], [300, 1_000]]) {
    const s = stage({ latencyMs });
    for (let n = 0; n < strangers; n++) junk(s, net(n), { sessions: 3, everyMs: 3_000, startMs: n * 41, player: n });
    // (the first minutes, while nothing is known about any of them, are theirs)
    await s.time.run(5 * MIN);
    const results = [], from = s.gw.counts.refused;
    for (let i = 0; i < 20; i++) { await s.time.run(30_000); results.push(await during(s, 2 * MIN, honestWrite(s.time, s.from(`203.0.113.${10 + i}`), 'submit_signed_act', act(who(2, i))))); }
    assert.deepEqual(results.filter(r => !r.ok).map(r => `${r.code}: ${r.message}`), [], `${strangers} strangers, ${latencyMs} ms`);
    const perMinute = (s.gw.counts.refused - from) / ((s.time.now() - Date.UTC(2026, 11, 25, 3, 5, 0)) / MIN);
    assert.ok(perMinute <= 40, `${strangers} strangers, ${latencyMs} ms: ${Math.round(perMinute)} of their tries a minute reached the gateway`);
  }
});

test('J17 a client that starts again takes its own earlier place; a full network is told how long it waits', async () => {
  const s = stage(), home = '203.0.113.5';
  const start = async wallet => { const c = s.from(home); await c.open(); return during(s, 5 * MIN, c.tool('submit_signed_act', act(wallet))); };
  // the same player, six starts of its client within an hour's third: each one plays
  for (let i = 0; i < 6; i++) { const r = await start(who(2, 1)); assert.equal(r.out?.status, 200, `start ${i + 1}: ${r.code}`); await s.time.run(3 * MIN); }
  assert.equal(s.gate.view().sessions.playing, 1);
  // two others of the house, then a fourth person: the network is full, and the wait is named
  for (const n of [2, 3]) assert.equal((await start(who(2, n))).out?.status, 200);
  const full = await start(who(2, 4));
  assert.equal(full.code, 'TooManySessions');
  const e = full.out.error;
  assert.ok(e.retryAfterSecs > 0 && e.retryAfterSecs <= 1_800, JSON.stringify(e));
  assert.match(e.message, new RegExp(`${Math.ceil(e.retryAfterSecs / 60)} minutes`));
  await s.time.run(e.retryAfterSecs * 1000 + 1_000);
  assert.equal((await start(who(2, 4))).out?.status, 200, 'after that wait it plays');
  // a stranger that names somebody else's address does not take that player's place: the gateway refuses its signature
  const before = s.gate.view().sessions.playing, j = s.from(home); await j.open();
  await during(s, 5 * MIN, j.tool('submit_signed_act', act(who(2, 4), JUNK)));
  assert.equal(s.gate.view().sessions.playing, before);
});

test('J18 a network whose player got in is no longer counted among the strangers', async () => {
  const s = stage({ latencyMs: 1_000 }), home = '203.0.113.5';
  const c = s.from(home); await c.open();
  assert.equal((await during(s, 5 * MIN, c.tool('submit_signed_act', act(who(2, 1), JUNK)))).out?.status, 400, 'its first try is refused');
  await s.time.run(MIN);
  assert.equal((await during(s, 5 * MIN, c.tool('submit_signed_act', act(who(2, 1))))).out?.status, 200, 'its second is taken');
  for (let n = 0; n < 300; n++) junk(s, net(n), { sessions: 3, everyMs: 3_000, startMs: n * 41, player: n });
  await s.time.run(5 * MIN);
  // others of the same house, while the strangers go on
  const r = [];
  for (const n of [2, 3]) { r.push(await during(s, 2 * MIN, honestWrite(s.time, s.from(home), 'submit_signed_act', act(who(2, n))))); await s.time.run(30_000); }
  assert.deepEqual(r.filter(x => !x.ok).map(x => `${x.code}: ${x.message}`), []);
});

test('J19 an address the operator listed as shared has no more room to play than any other: the list is about reads', async () => {
  for (const shared of [undefined, () => true]) {
    const s = stage({ more: { shared } }), office = '203.0.113.7', said = shared ? 'listed' : 'not listed';
    const write = async (tool, args) => { const c = s.from(office); await c.open(); const r = await during(s, 5 * MIN, c.tool(tool, args)); await s.time.run(MIN); return r.code ?? r.out?.status; };
    const entries = [], players = [];
    for (let i = 0; i < 3; i++) entries.push(await write('submit_signed_entry', { tx: HONEST }));
    assert.deepEqual(entries, [200, 200, 'PlayDailyCap'], `${said}: two newcomers a day`);
    await s.time.run(24 * 60 * MIN);
    for (let i = 0; i < 4; i++) players.push(await write('submit_signed_act', act(who(6, i))));
    assert.deepEqual(players, [200, 200, 200, 'TooManySessions'], `${said}: three at once`);
  }
});

test('J20 refused once or twice: such a newcomer, and others of its house, do not wait behind strangers that are refused again and again', async () => {
  for (const [strangers, latencyMs] of [[16, 300], [100, 300], [40, 8_000]]) {
    const s = stage({ latencyMs });
    for (let n = 0; n < strangers; n++) junk(s, net(n), { sessions: 3, everyMs: 2_000, startMs: n * 300, player: n });
    await s.time.run(10 * MIN);
    const results = [];
    for (let i = 0; i < 16; i++) {
      const home = `203.0.113.${10 + i}`, first = s.from(home); await first.open();
      // the world refuses its first try, or its first two (a village site just taken); then it, or somebody else of its house, tries again
      for (let k = 0; k <= i % 2; k++) { assert.equal((await during(s, 2 * MIN, honestWrite(s.time, first, 'submit_signed_act', act(who(2, i), JUNK)))).code, 'BadSignature'); await s.time.run(20_000); }
      results.push(await during(s, 2 * MIN, honestWrite(s.time, i % 4 < 2 ? first : s.from(home), 'submit_signed_act', act(who(2, i)))));
      await s.time.run(30_000);
    }
    assert.deepEqual(results.filter(r => !r.ok).map(r => `${r.code}: ${r.message}`), [], `${strangers} strangers, ${latencyMs} ms: ${results.filter(r => r.ok).length} of 16`);
  }
});

test('J21 the gate alone: how much of the newcomers\' room a network gets, by how often it was refused lately', () => {
  let t = Date.UTC(2026, 11, 25, 3), n = 0;
  const fast = { burst: 1_000, everySecs: 0.001 }, tool = PLAY_TOOLS.find(x => x.name === 'submit_signed_act');
  const g = new PlayGate({ mode: 'on', now: () => t, anonymousWrites: true, limits: { sessionRate: fast, addressRate: fast, globalRate: fast } });
  const start = addr => g.admit({ sessionId: g.open(addr), addr, tool, player: who(4, ++n), principal: { kind: 'key' } });
  const refused = (addr, times = 1) => { for (let i = 0; i < times; i++) { start(addr).refused({ fault: true }); t += 1_000; } };
  /** How many tries of others may be in flight while this network can still start one? */
  const room = addr => {
    const held = [];
    try { for (;;) { start(addr).refused(); held.push(start(`198.51.100.${held.length + 1}`)); } } catch (e) { assert.match(e.message, /still being checked/); return held.length; } finally { for (const h of held) h.refused(); t += 60_000; }
  };
  const a = '203.0.113.1', b = '203.0.113.2', c = '203.0.113.3', seen = [room(a)];
  for (let i = 0; i < 4; i++) { refused(a); seen.push(room(a)); }
  assert.deepEqual(seen, [8, 4, 4, 2, 2], 'never refused, once, twice, three times, four times');
  t += 20 * MIN; assert.equal(room(a), 4, 'twenty minutes later'); t += 40 * MIN; assert.equal(room(a), 8, 'an hour later');
  // whoever goes on gets nothing back meanwhile
  refused(b, 3); for (let i = 1; i < 12; i++) { t += 10 * MIN; assert.equal(room(b), 2, `refused every ten minutes, ${i * 10} minutes`); refused(b); }
  // a player got in there: all of it is forgotten
  refused(c, 3); assert.equal(room(c), 2); start(c).accepted(); assert.equal(room(c), 8);
  // a whole IPv6 /48 stands together, with three times as much of everything
  const home = i => `2001:db8:5:${i.toString(16)}::/64`, wide = [];
  for (const times of [2, 1, 5, 1]) { for (let i = 0; i < times; i++) refused(home(++n)); wide.push(room(home(++n))); }
  assert.deepEqual(wide, [8, 4, 4, 2], 'after 2, 3, 8 and 9 refused tries from as many /64 networks');
  assert.equal(room('2001:db8:6:1::/64'), 8, 'another /48');
});

test('J22 the gate alone: of the tries that may reach the gateway newcomers leave a quarter to those who play, refused networks a half', () => {
  const fast = { burst: 1_000, everySecs: 0.001 }, tool = PLAY_TOOLS.find(x => x.name === 'submit_signed_act'), key = { kind: 'key' };
  /** 12 tries for the whole server: how many are gone when a newcomer of a network with so many refused tries is told to wait? */
  const gone = refused => {
    const g = new PlayGate({ mode: 'on', now: () => Date.UTC(2026, 11, 25, 3), anonymousWrites: true, limits: { sessionRate: fast, addressRate: fast, globalRate: { burst: 4, everySecs: 3600 } } });
    const id = g.open('203.0.113.9'), play = () => g.admit({ sessionId: id, addr: '203.0.113.9', tool, player: who(5, 1), principal: key }).accepted();
    const start = () => g.admit({ sessionId: g.open('203.0.113.1'), addr: '203.0.113.1', tool, player: who(5, 2), principal: key });
    play(); let n = 1;
    for (; n <= refused; n++) start().refused({ fault: true });
    try { for (;; n++) start().refused(); } catch (e) { assert.match(e.message, /^the server is busy with play writes/); }
    play();   // (whoever plays goes on)
    return n;
  };
  assert.deepEqual([0, 1, 3].map(gone), [9, 6, 6]);
});

/** A gate at one moment, without the paces (they are not the subject). → `start(addr)`: the first try of a new player of that network, its ticket. */
const doors = limits => {
  const fast = { burst: 1_000, everySecs: 0.001 }, tool = PLAY_TOOLS.find(x => x.name === 'submit_signed_act'); let n = 0;
  const g = new PlayGate({ mode: 'on', now: () => Date.UTC(2026, 11, 25, 3), anonymousWrites: true, limits: { sessionRate: fast, addressRate: fast, globalRate: fast, refusedPerAddress: fast, ...limits } });
  return addr => g.admit({ sessionId: g.open(addr), addr, tool, player: who(6, ++n), principal: { kind: 'key' } });
};
const checked = { code: 'PlayRateLimited', message: /^other first tries are still being checked/ };
test('J23 the gate alone: a newcomer waits when the places are full with tries in flight: the server\'s, its own network\'s, or its IPv6 /48\'s; each alone is enough', () => {
  const home = (i, wide = 5) => `2001:db8:${wide}:${i}::/64`;
  /** While tries of `held` are in flight `next` has to wait; `other` does not, nor does `next` once one of them is over. */
  const waits = (what, start, held, next, other) => {
    const tickets = held.map(start);
    assert.throws(() => start(next), checked, what); if (other) start(other).refused();
    tickets.at(-1).refused(); start(next).refused();
  };
  const small = doors({ maxSessions: 3 }); for (const a of ['198.51.100.1', '198.51.100.2']) small(a).accepted();
  waits('two play, and one try holds the last place of the server', small, ['198.51.100.3'], '198.51.100.4', null);
  waits('two tries of one /64, in a /48 that has room', doors(), [home(1), home(1)], home(1), home(2));
  waits('six tries of one /48, none of whose /64 is full', doors(), [1, 2, 3, 4, 5, 6].map(i => home(i)), home(7), home(1, 6));
});

test('J24 the gate alone: once a player of an IPv6 /48 got in, a third of the refused tries of that /48 are forgotten, as all of its own network\'s are', () => {
  const start = doors(), home = i => `2001:db8:7:${i.toString(16)}::/64`; let n = 0;
  /** How many tries of others may be in flight while a newcomer of this network can still start one? */
  const room = addr => { const held = []; try { for (;;) { start(addr).refused(); held.push(start(`198.51.100.${held.length + 1}`)); } } catch (e) { assert.match(e.message, checked.message); return held.length; } finally { for (const h of held) h.refused(); } };
  for (let i = 0; i < 9; i++) start(home(++n)).refused({ fault: true });
  const before = room(home(++n)); start(home(++n)).accepted();
  assert.deepEqual([before, room(home(++n))], [2, 4]);
});
