// (2026-12-23, p1-mcp-world4-public) The PLAY tools of the public MCP server (src/public-play.mjs): forwards of
// player-signed transactions to the gateway's sponsored routes, behind sessions, rates, day caps, a halt file and a
// dry-run mode. KEY-FREE: no key is made or used; the "signed" transactions are fixed bytes with a filled slot
// (test/play-fixture.mjs); the gateway is scripted; real loopback sockets for the server only.
//   W1 off by default: no play tool is listed or callable, the settings refuse stray play settings
//   W2 on: the tools are listed with honest annotations; reads and writes reach ONLY the allow-listed gateway routes,
//      with the caller's address as the single X-Forwarded-For
//   W3 input: closed schemas, a transaction must parse, carry a player's filled slot and an empty fee-payer slot
//   W4 sessions: a write needs this server's Mcp-Session-Id; one session, one player; the session cap; sessions per network
//   W5 rates and day caps; a gateway refusal gives the day caps back, a lost answer does not; when an error page says that nobody took the order
//   W6 dry-run forwards nothing; the halt file pauses writes without a restart; anonymous writes need the operator's switch
//   W7 the world: a gateway that serves another program / cluster / world id is refused before any write; no error leaves open whether an order left when that is known
//   W8 the audit line of a write holds no transaction, argument or address; outcomes are named
//   W9 the module holds no key path: no key API, no signing, schema names equal the gateway's own
//   W10 marches: no tool without the operator's number of them, no request in a world whose operator pays none
//   W11 marches: their own day caps inside the writes; every other order goes on
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PlayGate, DayCounts, PLAY_TOOLS, PLAY_WRITE_TOOLS, PLAY_DEFAULTS, GATEWAY_SCHEMAS, GATEWAY_ROUTES, readSigned, playArgsError, haltFile, createGatewayClient } from '../src/public-play.mjs';
import { publicSettings } from '../bin/public-settings.mjs';
import { createAudit } from '../src/audit.mjs';
import { DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA, DEVNET_SPONSORED_ACT_ROUTE, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA, DEVNET_SPONSORED_MARCH_ROUTE } from '../../../../permutation-server/web/frontier/fsponsored-act.mjs';
import { scriptedGateway, playServer, lookSigned, gatewayInfo, worldRecord, PROGRAM, GATEWAY, POOL, PLAYER, SESSION, OTHER_PLAYER, addr } from './play-fixture.mjs';

const BASE = { WYLLS_MCP_PUBLIC_HERALD: 'http://127.0.0.1:41240', WYLLS_MCP_PUBLIC_ANONYMOUS: '1' };
const PIN = { WYLLS_MCP_PUBLIC_EXPECT_PROGRAM: PROGRAM, WYLLS_MCP_PUBLIC_EXPECT_CLUSTER: 'devnet', WYLLS_MCP_PUBLIC_EXPECT_WORLD: '4' };
const act = (over = {}) => ({ wallet: PLAYER, name: 'Harvest', subject: { holding: { p: 2, q: 0, site: 3 } }, fields: {}, transaction_b64: lookSigned({ signer: SESSION }), ...over });

test('W1 off by default: no play tool exists; stray play settings are refused; play needs the pin, a devnet/localnet cluster and a gateway', async () => {
  const s = publicSettings(BASE);
  assert.deepEqual(s.play, { mode: 'off', gateway: null, anonymous: false, halt: null, limits: {} });
  assert.equal(s.worldTools, false);
  assert.match(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_PLAY_PER_DAY: '9' }).error, /^WYLLS_MCP_PUBLIC_PLAY_PER_DAY: the play settings need WYLLS_MCP_PUBLIC_PLAY/);
  assert.match(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_GATEWAY: GATEWAY }).error, /^WYLLS_MCP_PUBLIC_GATEWAY: only with/);
  assert.match(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_PLAY: 'yes' }).error, /off, dry-run or on/);
  assert.match(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_PLAY: 'on', WYLLS_MCP_PUBLIC_GATEWAY: GATEWAY }).error, /the world pin is required/);
  assert.match(publicSettings({ ...BASE, ...PIN, WYLLS_MCP_PUBLIC_EXPECT_CLUSTER: 'mainnet-beta', WYLLS_MCP_PUBLIC_PLAY: 'on', WYLLS_MCP_PUBLIC_GATEWAY: GATEWAY }).error, /devnet or localnet only/);
  assert.match(publicSettings({ ...BASE, ...PIN, WYLLS_MCP_PUBLIC_PLAY: 'on' }).error, /^WYLLS_MCP_PUBLIC_GATEWAY: the gateway's public listener is required/);
  for (const bad of ['http://example.com:41233', 'ftp://127.0.0.1', 'https://u:p@h.example', 'http://127.0.0.1:41233/?x=1', 'nope']) {
    const e = publicSettings({ ...BASE, ...PIN, WYLLS_MCP_PUBLIC_PLAY: 'on', WYLLS_MCP_PUBLIC_GATEWAY: bad }).error;
    assert.match(e, /^WYLLS_MCP_PUBLIC_GATEWAY: an https URL/, bad); assert.ok(!e.includes(bad), 'the value is not echoed');
  }
  assert.match(publicSettings({ ...BASE, ...PIN, WYLLS_MCP_PUBLIC_ANONYMOUS: '', WYLLS_MCP_PUBLIC_KEYS: '/k', WYLLS_MCP_PUBLIC_PLAY: 'on', WYLLS_MCP_PUBLIC_GATEWAY: GATEWAY, WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS: '1' }).error, /needs WYLLS_MCP_PUBLIC_ANONYMOUS=1/);
  assert.match(publicSettings({ ...BASE, ...PIN, WYLLS_MCP_PUBLIC_PLAY: 'on', WYLLS_MCP_PUBLIC_GATEWAY: GATEWAY, WYLLS_MCP_PUBLIC_PLAY_TYPO: '1' }).error, /^WYLLS_MCP_PUBLIC_PLAY_TYPO: not a play setting/);
  assert.match(publicSettings({ ...BASE, ...PIN, WYLLS_MCP_PUBLIC_PLAY: 'on', WYLLS_MCP_PUBLIC_GATEWAY: GATEWAY, WYLLS_MCP_PUBLIC_PLAY_HALT: 'relative' }).error, /an absolute file path/);
  assert.match(publicSettings({ ...BASE, ...PIN, WYLLS_MCP_PUBLIC_PLAY: 'on', WYLLS_MCP_PUBLIC_GATEWAY: GATEWAY, WYLLS_MCP_PUBLIC_PLAY_PER_DAY: '0' }).error, /a whole number from 1/);
  const on = publicSettings({ ...BASE, ...PIN, WYLLS_MCP_PUBLIC_PLAY: 'dry-run', WYLLS_MCP_PUBLIC_GATEWAY: `${GATEWAY}/`, WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS: '1', WYLLS_MCP_PUBLIC_PLAY_HALT: '/tmp/HALT',
    WYLLS_MCP_PUBLIC_PLAY_SESSION_WRITES: '10', WYLLS_MCP_PUBLIC_PLAY_SESSION_RATE: '2/30', WYLLS_MCP_PUBLIC_WORLD_TOOLS: '1', WYLLS_MCP_PUBLIC_WORLD_URL: 'https://world4.example' });
  assert.equal(on.error, undefined);
  assert.deepEqual([on.play.mode, on.play.gateway, on.play.anonymous, on.play.halt, on.play.limits.sessionWrites, on.play.limits.sessionAttempts, on.play.limits.sessionRate, on.play.limits.globalWritesPerDay, on.worldTools, on.worldUrl],
    ['dry-run', GATEWAY, true, '/tmp/HALT', 10, 40, { burst: 2, everySecs: 30 }, PLAY_DEFAULTS.globalWritesPerDay, true, 'https://world4.example']);
  assert.match(publicSettings({ ...BASE, WYLLS_MCP_PUBLIC_WORLD_URL: 'http://world4.example' }).error, /^WYLLS_MCP_PUBLIC_WORLD_URL: an https origin/);

  const gw = scriptedGateway();
  const s0 = await playServer(gw, { mode: 'off', worldTools: false });
  try {
    const list = (await s0.call('tools/list')).body.result.tools.map(t => t.name);
    assert.deepEqual(list, ['get_world_season', 'get_standings', 'get_nations', 'get_sieges', 'get_season_final', 'get_public_holding'], 'exactly the six read tools, as before');
    for (const t of PLAY_TOOLS) assert.equal((await s0.tool(t.name, {})).body.error.code, -32602, `${t.name} is an unknown tool when play is off`);
    const init = await s0.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.match(init.body.result.serverInfo.title, /read-only/);
    assert.ok(!/Play tools/.test(init.body.result.instructions), 'the instructions are the read-only ones');
    assert.equal(gw.toGateway().length, 0, 'a read-only server asks the gateway nothing');
  } finally { await s0.close(); }
});

test('W2 on: listed with honest annotations; only allow-listed routes are reached; the caller is the single X-Forwarded-For', async () => {
  const gw = scriptedGateway();
  const s = await playServer(gw, { trustProxy: true, worldUrl: 'https://world4.example' });
  try {
    const init = await s.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.doesNotMatch(init.body.result.serverInfo.title, /read-only/);
    assert.match(init.body.result.instructions, /never asks for, holds or returns a secret/);
    assert.match(init.body.result.instructions, /no money value, no prizes/);
    const list = (await s.call('tools/list')).body.result.tools;
    const plays = list.filter(t => PLAY_TOOLS.some(p => p.name === t.name));
    assert.deepEqual(plays.map(t => t.name), ['get_play_info', 'get_play_relay', 'get_play_act_context', 'get_play_transaction', 'submit_signed_entry', 'submit_signed_village', 'submit_signed_act']);
    for (const t of plays) {
      assert.equal(t.annotations.readOnlyHint, !PLAY_WRITE_TOOLS.includes(t.name), t.name);
      assert.equal(t.annotations.destructiveHint, false);
      assert.ok(!('kind' in t) && !('cost' in t) && !('scopes' in t) && !('entry' in t), 'internal fields are not listed');
      assert.doesNotMatch(JSON.stringify(t), /private key|seed phrase|secret key/i, 'no tool asks for a secret');
    }
    const session = init.headers.get('mcp-session-id');
    const xff = { 'x-forwarded-for': '198.51.100.9, 203.0.113.5' };   // (the right-most entry is the proxy's word)
    const info = await s.tool('get_play_info', {}, { session, headers: xff });
    assert.deepEqual(info.out.operatorPays, { entry: true, firstVillage: true, acts: true, actCommands: ['Harvest', 'Build', 'Train', 'Muster', 'TerritoryClaim'], fee: '10000', marches: false });
    assert.equal(info.out.server.mode, 'on'); assert.equal(info.out.worldUrl, 'https://world4.example'); assert.equal(info.out.sponsorToday.available, true);
    assert.equal((await s.tool('get_play_relay', {}, { session, headers: xff })).out.body.feePayer, POOL);
    assert.equal((await s.tool('get_play_act_context', { wallet: PLAYER }, { session, headers: xff })).out.body.fee_payer, POOL);
    assert.equal((await s.tool('get_play_transaction', { signature: 'S'.repeat(88) }, { session, headers: xff })).out.body.state, 'landed');
    const e = await s.tool('submit_signed_entry', { tx: lookSigned(), lastValidBlockHeight: 100 }, { session, headers: xff });
    assert.deepEqual(e.out, { status: 200, body: { ok: true, signature: 'S'.repeat(88) } });
    const v = await s.tool('submit_signed_village', { tx: lookSigned() }, { session, headers: xff });
    assert.equal(v.out.status, 200);
    const a = await s.tool('submit_signed_act', act(), { session, headers: xff });
    assert.equal(a.out.body.status, 'submitted');
    const allowed = Object.values(GATEWAY_ROUTES);
    for (const r of gw.toGateway()) {
      assert.equal(r.origin, GATEWAY);
      assert.ok(allowed.some(x => `${r.method} ${r.path}`.startsWith(x)), `${r.method} ${r.path}`);
      assert.equal(r.headers['x-forwarded-for'], '203.0.113.5', 'the proxy-appended address only: one value, nothing a client wrote');
      assert.ok(!('authorization' in r.headers) && !('cookie' in r.headers), 'no credential is ever sent to the gateway');
    }
    const posts = gw.posts();
    assert.deepEqual(posts.map(x => x.path), ['/f/join', '/f/relay', '/f/devnet-play/act/sponsored']);
    assert.deepEqual(Object.keys(posts[0].body).sort(), ['lastValidBlockHeight', 'tx']);
    assert.deepEqual(Object.keys(posts[2].body).sort(), ['fields', 'name', 'schema', 'subject', 'transaction_b64', 'wallet'], 'exactly the keys the gateway accepts');
    assert.equal(posts[2].body.schema, GATEWAY_SCHEMAS.actSubmit);
  } finally { await s.close(); }
});

test('W3 input is checked before anything is forwarded', async () => {
  assert.equal(readSigned(lookSigned()).player, PLAYER);
  assert.equal(readSigned(lookSigned()).feePayer, POOL);
  for (const [why, tx] of [['no player slot filled', lookSigned({ filled: false })], ['the fee payer slot is filled', lookSigned({ payerFilled: true })], ['too many signers', lookSigned({ extra: [addr(21), addr(22)] })],
    ['not a transaction', Buffer.alloc(200, 1).toString('base64')], ['too short', Buffer.alloc(20, 1).toString('base64')], ['too long', Buffer.alloc(1300, 1).toString('base64')]]) {
    assert.throws(() => readSigned(tx), e => e.code === 'BadTransaction' && e.extra.sent === false, why);
  }
  const [entry, , actTool] = PLAY_TOOLS.filter(t => t.kind === 'write');
  assert.equal(playArgsError(entry, { tx: lookSigned() }), null);
  assert.match(playArgsError(entry, { tx: lookSigned(), invite: 'x' }), /unknown argument invite/);
  assert.match(playArgsError(entry, {}), /tx is required/);
  assert.match(playArgsError(entry, { tx: 'not base64 !!'.repeat(20) }), /wrong form/);
  assert.match(playArgsError(entry, { tx: 'A'.repeat(4000) }), /too long/);
  assert.match(playArgsError(entry, { tx: lookSigned(), lastValidBlockHeight: -1 }), /must be an integer/);
  assert.match(playArgsError(actTool, act({ wallet: 'not-an-address' })), /wallet has a wrong form/);
  assert.match(playArgsError(actTool, act({ name: 'Harvest; DROP' })), /name has a wrong form/);
  assert.match(playArgsError(actTool, act({ fields: { x: 'y'.repeat(3000) } })), /fields is too large/);
  assert.match(playArgsError(actTool, act({ subject: JSON.parse('{"__proto__": {"a": 1}}') })), /reserved key/);
  assert.match(playArgsError(actTool, act({ fields: [] })), /must be an object/);
  const gw = scriptedGateway();
  const s = await playServer(gw);
  try {
    const session = await s.init();
    assert.equal((await s.tool('submit_signed_entry', { tx: lookSigned(), secret: 'x' }, { session })).body.error.code, -32602);
    const bad = await s.tool('submit_signed_entry', { tx: lookSigned({ filled: false }) }, { session });
    assert.equal(bad.isError, true); assert.equal(bad.out.error.code, 'BadTransaction'); assert.equal(bad.out.error.sent, false);
    const self = await s.tool('submit_signed_act', act({ wallet: POOL, transaction_b64: lookSigned({ signer: SESSION }) }), { session });
    assert.equal(self.out.error.code, 'BadTransaction');
    assert.equal(gw.toGateway().length, 0, 'nothing reached the gateway');
  } finally { await s.close(); }
});

test('W4 sessions: required, issued by this server, one player each, capped, limited per network', async () => {
  const gw = scriptedGateway();
  const s = await playServer(gw, { limits: { sessionWrites: 3, sessionAttempts: 12, sessionsPerAddress: 2, sessionRate: { burst: 100, everySecs: 0.001 }, addressRate: { burst: 100, everySecs: 0.001 } } });
  try {
    const no = await s.tool('submit_signed_act', act());
    assert.equal(no.out.error.code, 'SessionRequired');
    assert.equal((await s.tool('submit_signed_act', act(), { session: 'f'.repeat(32) })).out.error.code, 'SessionUnknown', 'a made-up id is not a session');
    assert.equal((await s.tool('submit_signed_act', act(), { session: 'zz' })).out.error.code, 'SessionRequired');
    assert.equal(gw.posts().length, 0);
    const a = await s.init();
    assert.equal((await s.tool('submit_signed_act', act(), { session: a })).out.status, 200);
    const other = await s.tool('submit_signed_act', act({ wallet: OTHER_PLAYER }), { session: a });
    assert.equal(other.out.error.code, 'SessionPlayer', 'one session plays for one address');
    assert.equal((await s.tool('submit_signed_act', act(), { session: a })).out.status, 200);
    assert.equal((await s.tool('submit_signed_act', act(), { session: a })).out.status, 200);
    const capped = await s.tool('submit_signed_act', act(), { session: a });
    assert.equal(capped.out.error.code, 'SessionCap'); assert.equal(capped.out.error.sent, false);
    assert.equal(gw.posts().length, 3, 'the cap stopped the fourth before the gateway');
    const b = await s.init();
    assert.equal((await s.tool('submit_signed_act', act({ wallet: OTHER_PLAYER }), { session: b })).out.status, 200, 'a second session of this network');
    const c = await s.init();
    // (a THIRD player: the first one's own new session would take the place of its old one, public-play-abuse J17)
    assert.equal((await s.tool('submit_signed_act', act({ wallet: addr(77) }), { session: c })).out.error.code, 'TooManySessions', 'the third playing session of one network');
    // an idle session ends and frees its place; its id is then unknown
    s.clock.t += (PLAY_DEFAULTS.sessionIdleSecs + 1) * 1000;
    assert.equal((await s.tool('submit_signed_act', act(), { session: c })).out.status, 200);
    assert.equal((await s.tool('submit_signed_act', act(), { session: a })).out.error.code, 'SessionUnknown');
    assert.equal(s.gate.view().sessions.playing, 1);
  } finally { await s.close(); }
});

test('W5 rates and day caps; a gateway refusal gives the day caps back, a lost answer does not', async () => {
  // pure: the gate alone, with its own clock
  let t = Date.UTC(2026, 11, 23, 6);
  const g = new PlayGate({ mode: 'on', now: () => t, anonymousWrites: true, limits: { sessionRate: { burst: 2, everySecs: 10 }, addressRate: { burst: 100, everySecs: 1 }, globalRate: { burst: 100, everySecs: 1 },
    addressWritesPerDay: 5, globalWritesPerDay: 6, addressEntriesPerDay: 1, globalEntriesPerDay: 2, sessionWrites: 100, sessionAttempts: 100, sessionsPerAddress: 10 } });
  const [entryTool, , actTool] = PLAY_TOOLS.filter(x => x.kind === 'write');
  const sid = g.open('10.0.0.1');
  const admit = (o = {}) => g.admit({ sessionId: sid, addr: '10.0.0.1', tool: actTool, player: PLAYER, principal: { kind: 'anonymous' }, ...o });
  admit().accepted(); admit().accepted();
  assert.throws(() => admit(), e => e.code === 'PlayRateLimited' && e.extra.retryAfterSecs >= 1 && e.extra.sent === false, 'the session bucket');
  t += 60_000;
  // a refusal by the gateway gives the day units back (the session's tries stay counted)
  for (let i = 0; i < 4; i++) { admit().refused(); t += 20_000; }
  assert.equal(g.day.used('w:a:10.0.0.1'), 2);
  admit().accepted(); t += 20_000; admit().unknown(); t += 20_000; admit().accepted(); t += 20_000;
  assert.throws(() => admit(), e => e.code === 'PlayDailyCap' && Number.isSafeInteger(e.extra.retryAt), 'this network\'s writes today');
  assert.equal(g.day.used('w:all'), 5, 'the refused sixth reserved nothing of the whole server\'s cap');
  // entries: one a day per network, two for the whole server
  const s2 = g.open('10.0.0.2'), s3 = g.open('10.0.0.3'), s4 = g.open('10.0.0.4');
  g.admit({ sessionId: s2, addr: '10.0.0.2', tool: entryTool, player: PLAYER, principal: { kind: 'key' } }).accepted();
  t += 20_000;
  assert.throws(() => g.admit({ sessionId: s2, addr: '10.0.0.2', tool: entryTool, player: PLAYER, principal: { kind: 'key' } }), e => e.code === 'PlayDailyCap');
  assert.throws(() => g.admit({ sessionId: s3, addr: '10.0.0.3', tool: entryTool, player: OTHER_PLAYER, principal: { kind: 'key' } }), e => e.code === 'PlayDailyCap', 'the whole server\'s writes today are used (6)');
  assert.equal(g.day.used('e:all'), 1);
  // the next UTC day starts again
  t += 86_400_000;
  g.admit({ sessionId: g.open('10.0.0.3'), addr: '10.0.0.3', tool: entryTool, player: OTHER_PLAYER, principal: { kind: 'key' } }).accepted();
  assert.equal(g.view().today.entriesLeft, 1);
  void s4;
  // DayCounts
  const d = new DayCounts({ now: () => t, maxKeys: 2 });
  assert.ok(d.take('a', 2)); assert.ok(d.take('a', 2)); assert.ok(!d.take('a', 2)); d.giveBack('a'); assert.ok(d.take('a', 2));
  d.take('b', 1); d.take('c', 1); assert.equal(d.used('a'), 0, 'least recently used forgotten, never the whole table');

  // over HTTP: the gateway's own cap answer is passed on as an answer and costs no day unit
  const gw = scriptedGateway({ act: { status: 429, body: { code: 'SponsorActDailyCount', error: 'act refused: today\'s fee-paid acts (2000) are used up', retryAt: 1_800_100_000 } } });
  const s = await playServer(gw, { limits: { sessionRate: { burst: 100, everySecs: 0.001 } } });
  try {
    const session = await s.init();
    const r = await s.tool('submit_signed_act', act(), { session });
    assert.equal(r.isError, false, 'a refusal by the gateway is an answer');
    assert.deepEqual([r.out.status, r.out.body.code, r.out.body.retryAt], [429, 'SponsorActDailyCount', 1_800_100_000]);
    assert.equal(s.gate.day.used('w:all'), 0);
    gw.o.act = { html: true };
    const bad = await s.tool('submit_signed_act', act(), { session });
    assert.equal(bad.out.error.code, 'GatewayUnavailable'); assert.equal(bad.out.error.sent, false, 'a 502 page: the gateway never saw it');
    assert.equal(s.gate.day.used('w:all'), 0);
    gw.o.act = { status: 500, body: { error: 'boom' } };
    assert.equal((await s.tool('submit_signed_act', act(), { session })).out.status, 500);
    assert.equal(s.gate.day.used('w:all'), 1, 'a 5xx without the gateway\'s own code may have left: it stays counted');
    gw.o.hang = true;
    const lost = await s.tool('submit_signed_act', act(), { session });
    assert.equal(lost.out.error.code, 'GatewayUnavailable'); assert.equal(lost.out.error.sent, null, 'not known');
    assert.equal(s.gate.day.used('w:all'), 2);
    assert.deepEqual([s.gate.metrics.refusedByGateway, s.gate.metrics.unknown], [2, 2]);
  } finally { await s.close(); }
});

test('W5b an error page in place of the gateway\'s own answer to an order: a 502 says that nobody took it only where the gateway is on this machine; a proxy elsewhere may have passed it on', async () => {
  const told = async (base, status, ask = g => g.act({})) => ask(createGatewayClient({ base, fetch: async () => new Response('<html>error</html>', { status, headers: { 'content-type': 'text/html' } }) })).then(() => 'an answer', e => [e.code, e.extra.sent]);
  for (const near of [GATEWAY, 'http://localhost:4000', 'http://[::1]:4000']) assert.deepEqual(await told(near, 502), ['GatewayUnavailable', false], near);
  const far = 'https://gateway.example/gw';
  for (const ask of [g => g.entry({}), g => g.village({}), g => g.act({}), g => g.march({})]) assert.deepEqual(await told(far, 502, ask), ['GatewayUnavailable', null], String(ask));
  // (a route that is not there was not taken by anybody, and a read sends nothing)
  assert.deepEqual([await told(far, 404), await told(far, 502, g => g.relay()), await told(GATEWAY, 500)], [['GatewayUnavailable', false], ['GatewayUnavailable', false], ['GatewayUnavailable', null]]);
});

test('W6 dry-run forwards nothing; the halt file pauses writes; a caller without a key writes only when the operator allows it', async () => {
  const gw = scriptedGateway();
  const dry = await playServer(gw, { mode: 'dry-run', limits: { sessionRate: { burst: 100, everySecs: 0.001 } } });
  try {
    const session = await dry.init();
    assert.equal((await dry.tool('get_play_info', {}, { session })).out.server.mode, 'dry-run');
    for (const [name, args, route] of [['submit_signed_entry', { tx: lookSigned() }, 'POST /f/join'], ['submit_signed_village', { tx: lookSigned() }, 'POST /f/relay'], ['submit_signed_act', act(), 'POST /f/devnet-play/act/sponsored']]) {
      const r = await dry.tool(name, args, { session });
      assert.equal(r.isError, false); assert.equal(r.out.dryRun, true); assert.equal(r.out.sent, false); assert.equal(r.out.wouldForward.route, route);
    }
    assert.equal(gw.posts().length, 0, 'dry-run: no POST of a transaction left the server');
    assert.equal(dry.gate.day.used('w:all'), 3, 'dry-run is counted like the real thing');
    assert.equal((await dry.tool('submit_signed_entry', { tx: lookSigned({ filled: false }) }, { session })).out.error.code, 'BadTransaction', 'and checked like the real thing');
  } finally { await dry.close(); }

  let halted = false;
  const s = await playServer(gw, { halted: () => halted, limits: { sessionRate: { burst: 100, everySecs: 0.001 } } });
  try {
    const session = await s.init();
    assert.equal((await s.tool('submit_signed_act', act(), { session })).out.status, 200);
    halted = true;
    const p = await s.tool('submit_signed_act', act(), { session });
    assert.equal(p.out.error.code, 'WritesPaused'); assert.equal(p.out.error.sent, false);
    assert.equal((await s.tool('get_play_info', {}, { session })).out.server.paused, true, 'reads still work and say so');
    halted = false;
    assert.equal((await s.tool('submit_signed_act', act(), { session })).out.status, 200);
  } finally { await s.close(); }
  assert.equal(haltFile(null)(), false);
  assert.equal(haltFile(new URL(import.meta.url).pathname)(), true);
  assert.equal(haltFile('/nonexistent/wylls/HALT')(), false);

  const before = gw.posts().length;
  const k = await playServer(gw, { anonymousWrites: false });
  try {
    const session = await k.init();
    assert.equal((await k.tool('get_play_relay', {}, { session })).out.status, 200, 'play reads need no key');
    const r = await k.tool('submit_signed_act', act(), { session });
    assert.equal(r.out.error.code, 'KeyRequired'); assert.equal(gw.posts().length, before);
  } finally { await k.close(); }
});

test('W7 the gateway must serve the world this server reads', async () => {
  for (const [what, info, record] of [['program', gatewayInfo({ program: addr(40) }), worldRecord()], ['cluster', gatewayInfo({ cluster: 'localnet' }), worldRecord()],
    ['world id', gatewayInfo({ season_id: '3' }), worldRecord()], ['the herald moved', gatewayInfo(), worldRecord({ season: 5n })]]) {
    const gw = scriptedGateway({ info });
    const s = await playServer(gw, { state: { record } });
    try {
      const session = await s.init();
      const r = await s.tool('submit_signed_act', act(), { session });
      assert.equal(r.out.error.code, 'WrongWorld', what); assert.equal(r.out.error.sent, false);
      assert.equal((await s.tool('get_play_relay', {}, { session })).out.error.code, 'WrongWorld', what);
      assert.equal(gw.posts().length, 0, what);
      assert.equal(s.gate.day.used('w:all'), 0, 'nothing counted for a write that could not go');
    } finally { await s.close(); }
  }
  const gw = scriptedGateway({ info: { error: 'not found', code: 'NotFound' } });
  const s = await playServer(gw);
  try { assert.equal((await s.tool('get_play_info', {}, { session: await s.init() })).out.error.code, 'PlayUnavailable'); } finally { await s.close(); }
  const down = scriptedGateway({ down: true });
  const d = await playServer(down);
  try {
    const session = await d.init();
    for (const [name, args] of [['submit_signed_act', act()], ['get_play_info', {}], ['get_play_act_context', { wallet: act().wallet }]]) {
      const { error } = (await d.tool(name, args, { session })).out;
      assert.deepEqual([error.code, error.sent, error.retryable], ['GatewayUnavailable', false, true], `${name}: the server was still asking which world the gateway serves: no order left`);
    }
    assert.equal(d.gate.day.used('w:all'), 0);
  } finally { await d.close(); }
  // the herald is asked first: when that does not answer, no order left either
  const far = await playServer(scriptedGateway(), { state: { down: true } });
  try { const { error } = (await far.tool('submit_signed_act', act(), { session: await far.init() })).out; assert.deepEqual([error.code, error.sent, error.retryable], ['HeraldUnavailable', false, true]); } finally { await far.close(); }
  // a mistake of the server's own: after an order it cannot say; a read sends nothing, and says nothing of it
  const odd = await playServer(scriptedGateway(), { halted: () => { throw new RangeError('a mistake'); } });
  try {
    const session = await odd.init();
    for (const [name, args, sent] of [['submit_signed_act', act(), null], ['get_play_info', {}, undefined]]) { const { error } = (await odd.tool(name, args, { session })).out; assert.deepEqual([name, error.code, error.sent], [name, 'InternalError', sent]); }
  } finally { await odd.close(); }
});

test('W8 the audit line of a write: tool and outcome, never the transaction, the player, an argument or the address', async () => {
  const lines = [];
  const audit = createAudit({ write: l => lines.push(l), server: 'public', salt: 'test-salt' });
  const gw = scriptedGateway();
  const s = await playServer(gw, { audit, limits: { sessionWrites: 1 } });
  try {
    const session = await s.init();
    const tx = lookSigned({ signer: SESSION });
    await s.tool('submit_signed_act', act({ transaction_b64: tx }), { session });
    await s.tool('submit_signed_act', act({ transaction_b64: tx }), { session });
    await new Promise(r => setTimeout(r, 20));
    const text = lines.map(l => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n');
    assert.match(text, /"tool":"submit_signed_act"/);
    assert.match(text, /"outcome":"ok"/); assert.match(text, /"outcome":"SessionCap"/);
    for (const secretish of [tx, tx.slice(0, 40), PLAYER, SESSION, session, '127.0.0.1', 'Harvest']) assert.ok(!text.includes(secretish), `the audit holds no ${secretish.slice(0, 12)}…`);
  } finally { await s.close(); }
});

test('W9 the play module holds no key path, and speaks the gateway\'s own names', () => {
  const src = readFileSync(new URL('../src/public-play.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  // (that its source names no key API at all is asserted where such names may be written: test/play-bridge-e2e.test.mjs B6)
  const imports = [...src.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]);
  assert.deepEqual(imports.sort(), ['../../../../permutation-server/web/sdk/solana-tx.mjs', './api-keys.mjs', './public-tools.mjs', './rate-limit.mjs', 'node:crypto', 'node:fs']);
  assert.match(src, /import \{ randomBytes \} from 'node:crypto'/, 'node:crypto gives random session ids only');
  assert.equal(GATEWAY_SCHEMAS.actContext, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA);
  assert.equal(GATEWAY_SCHEMAS.actSubmit, DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA);
  assert.equal(GATEWAY_ROUTES.act, DEVNET_SPONSORED_ACT_ROUTE);
  assert.deepEqual([GATEWAY_SCHEMAS.marchSubmit, GATEWAY_ROUTES.march], [DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA, DEVNET_SPONSORED_MARCH_ROUTE]);
  // no play tool takes or names a secret; every write says who signs
  for (const t of PLAY_TOOLS) {
    assert.doesNotMatch(Object.keys(t.inputSchema.properties ?? {}).join(' '), /key|secret|seed|password|token/i, t.name);
    if (t.kind === 'write') assert.match(t.description, /player's own (session )?key/);
  }
  // the server binary wires play only from settings, and still imports no send path of its own
  const bin = readFileSync(new URL('../bin/wylls-mcp-public.mjs', import.meta.url), 'utf8');
  assert.match(bin, /if \(s\.play\.mode !== 'off'\)/);
});

const march = (over = {}) => ({ wallet: PLAYER, name: 'Depart', subject: { holding: { p: 2, q: 0, site: 3 } }, fields: { host_id: '7', arrive_bell: 90 }, transaction_b64: lookSigned({ signer: SESSION }), ...over });
/** A world whose operator pays marches. */
const pays = () => gatewayInfo({ marches: { sponsored: true, route: 'POST /f/devnet-play/march/sponsored', commands: ['Depart'] } });
const QUICK = { sessionRate: { burst: 100, everySecs: 0.001 }, addressRate: { burst: 100, everySecs: 0.001 } };

test('W10 marches: no tool without the operator\'s number; with it one tool, one route, the exact body; a world that pays none is asked nothing', async () => {
  const on = { ...BASE, ...PIN, WYLLS_MCP_PUBLIC_PLAY: 'on', WYLLS_MCP_PUBLIC_GATEWAY: GATEWAY }, N = 'WYLLS_MCP_PUBLIC_PLAY_MARCHES_PER_DAY', A = 'WYLLS_MCP_PUBLIC_PLAY_ADDRESS_MARCHES_PER_DAY';
  const of = o => { const s = publicSettings({ ...on, ...o }); return s.error ?? [s.play.limits.globalMarchesPerDay, s.play.limits.addressMarchesPerDay]; };
  assert.deepEqual([of({}), of({ [N]: '60' }), of({ [N]: '60', [A]: '4' })], [[0, 12], [60, 12], [60, 4]]);
  assert.match(of({ [A]: '4' }), /needs WYLLS_MCP_PUBLIC_PLAY_MARCHES_PER_DAY/);
  for (const bad of ['0', '-1', '10001', '1.5', 'many']) assert.match(of({ [N]: bad }), /^WYLLS_MCP_PUBLIC_PLAY_MARCHES_PER_DAY: a whole number from 1/, bad);

  // (the number of the operator of THIS server is not given: no tool, whatever the world pays)
  const gw = scriptedGateway({ info: pays() });
  const none = await playServer(gw);
  try {
    const session = await none.init(), info = (await none.tool('get_play_info', {}, { session })).out;
    assert.ok(!(await none.call('tools/list')).body.result.tools.some(t => t.name === 'submit_signed_march'));
    assert.equal((await none.tool('submit_signed_march', march(), { session })).body.error.code, -32602);
    assert.deepEqual([info.operatorPays.marches, 'globalMarchesPerDay' in info.server.limits, 'marchesLeft' in info.server.today], [false, false, false]);
  } finally { await none.close(); }

  const s = await playServer(gw, { limits: { ...QUICK, globalMarchesPerDay: 60 } });
  try {
    const session = await s.init(), list = (await s.call('tools/list')).body.result.tools, t = list.at(-1);
    assert.deepEqual([t.name, t.annotations.readOnlyHint, 'march' in t, 'cost' in t], ['submit_signed_march', false, false, false]);
    const r = await s.tool('submit_signed_march', march(), { session }), [post] = gw.posts();
    assert.deepEqual([r.isError, r.out.status, r.out.body.status, gw.posts().length], [false, 200, 'submitted', 1]);
    assert.deepEqual([post.path, Object.keys(post.body).sort(), post.body.schema], ['/f/devnet-play/march/sponsored', ['fields', 'name', 'schema', 'subject', 'transaction_b64', 'wallet'], GATEWAY_SCHEMAS.marchSubmit]);
    const info = (await s.tool('get_play_info', {}, { session })).out;
    assert.deepEqual([info.operatorPays.marches, info.server.limits.globalMarchesPerDay, info.server.limits.addressMarchesPerDay, info.server.today.marchesLeft, info.server.today.writesLeft], [true, 60, 12, 59, 599]);
    // only the ordinary march, and never one the player pays
    assert.equal((await s.tool('submit_signed_march', march({ name: 'ExpeditionDepart' }), { session })).body.error.code, -32602);
    assert.equal((await s.tool('submit_signed_march', march({ transaction_b64: lookSigned({ feePayer: PLAYER, signer: PLAYER, payerFilled: true }) }), { session })).out.error.code, 'BadTransaction');
    assert.equal(gw.posts().length, 1);
  } finally { await s.close(); }

  // (a world whose operator pays none, or whose gateway is older than marches)
  for (const marches of [undefined, { sponsored: false, commands: [] }, { sponsored: true, commands: ['ExpeditionDepart'] }]) {
    const g2 = scriptedGateway({ info: gatewayInfo(marches ? { marches } : {}) }), shut = await playServer(g2, { limits: { ...QUICK, globalMarchesPerDay: 60 } });
    try {
      const session = await shut.init(), r = await shut.tool('submit_signed_march', march(), { session });
      assert.deepEqual([r.out.error.code, r.out.error.sent, g2.posts().length, shut.gate.day.used('m:all'), shut.gate.day.used('w:all')], ['SponsorMarchOff', false, 0, 0, 0], JSON.stringify(marches));
      assert.equal((await shut.tool('get_play_info', {}, { session })).out.operatorPays.marches, false);
      assert.equal((await shut.tool('submit_signed_act', act(), { session })).out.status, 200, 'every other order goes on');
    } finally { await shut.close(); }
  }
});

test('W11 marches have day caps of their own inside the writes; a refused one is given back, a lost one is not; every other order goes on', async () => {
  const gw = scriptedGateway({ info: pays() });
  const s = await playServer(gw, { trustProxy: true, limits: { ...QUICK, globalMarchesPerDay: 3, addressMarchesPerDay: 2 } });
  const at = async ip => { const headers = { 'x-forwarded-for': ip }, session = await s.init({ headers }); return (name, a) => s.tool(name, a, { session, headers }); };
  try {
    const one = await at('203.0.113.5'), two = await at('198.51.100.7'), used = () => [s.gate.day.used('m:all'), s.gate.day.used('w:all')];
    // refused by the world's gateway before anything was sent: given back
    gw.o.march = { status: 429, body: { code: 'SponsorMarchWalletLimit', error: 'x', retryAt: 1_800_100_000 } };
    assert.deepEqual([(await one('submit_signed_march', march())).out.body.code, ...used()], ['SponsorMarchWalletLimit', 0, 0]);
    // sent, as far as anybody knows: counted, as a march and as a write
    gw.o.march = { status: 504, body: { code: 'RelayOutcomeUnknown', error: 'x' } };
    assert.deepEqual([(await one('submit_signed_march', march())).out.status, ...used()], [504, 1, 1]);
    gw.o.march = undefined;
    assert.deepEqual([(await one('submit_signed_march', march())).out.status, ...used()], [200, 2, 2]);
    const full = await one('submit_signed_march', march());
    assert.deepEqual([full.out.error.code, full.out.error.sent, full.out.error.retryAt], ['PlayMarchCap', false, Date.UTC(2026, 11, 24) / 1000]);
    assert.match(full.out.error.message, /^2 marches came from this network today \(UTC\); the next one can go from 00:00 UTC, every other order goes on now$/);
    assert.equal((await one('submit_signed_act', act())).out.status, 200);
    // another network has its own two, inside the three of the whole server
    assert.equal((await two('submit_signed_march', march({ wallet: OTHER_PLAYER }))).out.status, 200);
    assert.match((await two('submit_signed_march', march({ wallet: OTHER_PLAYER }))).out.error.message, /^this server's marches for today \(UTC\) are used up; the next one can go from 00:00 UTC, every other order goes on now$/);
    assert.equal((await two('submit_signed_act', act({ wallet: OTHER_PLAYER }))).out.status, 200);
    assert.deepEqual(used(), [3, 5]);
  } finally { await s.close(); }

  // a rehearsal is checked and counted for its caller, sends nothing, and is refused where a real one would be
  const dry = await playServer(gw, { mode: 'dry-run', limits: { ...QUICK, globalMarchesPerDay: 1, addressMarchesPerDay: 2 } }), before = gw.posts().length;
  try {
    const session = await dry.init(), go = () => dry.tool('submit_signed_march', march(), { session });
    for (let i = 0; i < 2; i++) { const { out } = await go(); assert.deepEqual([out.dryRun, out.sent, out.wouldForward.route], [true, false, 'POST /f/devnet-play/march/sponsored'], `${i}: one caller's rehearsals use up nobody else's day`); }
    assert.equal((await go()).out.error.code, 'PlayMarchCap');
    assert.equal(gw.posts().length, before);
  } finally { await dry.close(); }
  const shut = await playServer(scriptedGateway(), { mode: 'dry-run', limits: { ...QUICK, globalMarchesPerDay: 1 } });
  try { assert.equal((await shut.tool('submit_signed_march', march(), { session: await shut.init() })).out.error.code, 'SponsorMarchOff'); } finally { await shut.close(); }
});
