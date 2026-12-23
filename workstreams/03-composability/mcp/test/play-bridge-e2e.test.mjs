// (2026-12-23, p1-mcp-world4-public) The whole play path, end to end, with throwaway TEST keys made in a temp directory:
//
//   the MCP client's lines ─▶ the stdio handler ─▶ the bridge (signs with its own two keys) ─▶ a REAL loopback public MCP
//   server (createPublicHandler + the play tools + PlayGate) ─▶ a scripted gateway that checks every transaction the way
//   the real one does (the wallet's / the session key's signature verified; the sponsored act REBUILT with the gateway's
//   own builder and compared byte for byte) and co-signs with a pool key of its own.
//
// No chain, no network beyond 127.0.0.1, no SOL, no devnet. This file makes and uses keys (its own test keys and the
// scripted pool's): it is a KEY test (scripts/ci/node-key-tests.txt), run locally, not in the key-free CI job.
//   B1 enter the world, place the first village, build: three orders through three play tools, each signed locally
//   B2 a choice that was not offered, or is held, is not sent; one order per turn
//   B3 the server's caps reach the player as a refusal with nothing sent; the journal never sends twice
//   B4 dry-run: everything is built, signed and checked; nothing reaches the gateway; the bridge says so
//   B5 no key bytes leave: not in any request, any answer, the log or the state
//   B6 the SERVER's modules name no key API at all (the key-free tests cannot write those names: the key-test scan reads them)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { generateKeyPairSync, createPublicKey, sign as edSign, verify as edVerify } from 'node:crypto';
import { encode, decode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { parseTransaction } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { seasonAddresses } from '../../../../permutation-server/web/frontier/faddr.mjs';
import { sponsoredActMessage } from '../../../../permutation-server/web/frontier/fsponsored-act.mjs';
import { RESOURCE_ORDER } from '../../../../permutation-server/web/frontier/resources.mjs';
import { localActIntent, localActMessage } from '../../../../permutation-gateway/src/frontier/local-play-act.mjs';
import { settled, storesAt } from '../../../13-citizens/resident/local/brain.mjs';
import { createKeyFile, loadKeyFile } from '../examples/external-resident/key.mjs';
import { createRemote, createBridge, createStdioHandler } from '../src/play-bridge.mjs';
import { GATEWAY_SCHEMAS } from '../src/public-play.mjs';
import { playServer, worldRecord, gatewayInfo, lookSigned, PROGRAM, RULESET, BLOCKHASH, GATEWAY, HERALD } from './play-fixture.mjs';

const SEASON_ID = '4';
const SEASON = seasonAddresses(PROGRAM, SEASON_ID).season;
const NOW = 1_800_000_000;

function poolKey() {
  const { privateKey } = generateKeyPairSync('ed25519');
  const address = encode(createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).subarray(12));
  return { address, signMessage: m => new Uint8Array(edSign(null, Buffer.from(m), privateKey)) };
}
const verifies = (address, msg, sig) => edVerify(null, Buffer.from(msg), { key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(decode(address))]), format: 'der', type: 'spki' }, Buffer.from(sig));

/** The scripted gateway behind the public server: checks as the real one does, co-signs with its own pool keys. */
function checkingGateway(opts = {}) {
  const pool = poolKey(), payer2 = poolKey();
  const seen = [], joins = [], villages = [], acts = [];
  const o = { ...opts };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const cosign = (wire, payer) => encode(payer.signMessage(parseTransaction(wire).message));
  const fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET', p = u.pathname;
    const body = init.body ? JSON.parse(init.body) : null;
    seen.push({ method, origin: u.origin, path: p, headers: init.headers ?? {}, body, raw: init.body ?? '' });
    if (u.origin === HERALD) return json(404, { code: 'NotFound' });
    if (p === '/f/devnet-play/act/context' && body?.schema === GATEWAY_SCHEMAS.info) return json(200, gatewayInfo({ season: SEASON }));
    if (p === '/f/devnet-play/act/context' && body?.schema === GATEWAY_SCHEMAS.actContext) return json(200, { wallet: body.wallet, blockhash: { hash: BLOCKHASH, last_valid_block_height: '100', context_slot: '5' }, fee_payer: payer2.address, fee: '10000' });
    if (p === '/f/sponsor/join') return json(200, { on: true, day: '2026-12-23', resetsAt: 1, available: true, requireGuest: false });
    if (p === '/f/relay' && method === 'GET') return json(200, { feePayer: pool.address, blockhash: BLOCKHASH, lastValidBlockHeight: 100, programId: PROGRAM, quota: { left: 20 } });
    if ((p === '/f/join' || p === '/f/relay') && method === 'POST') {
      if (o.refuse) return json(o.refuse.status, o.refuse.body);
      const wire = Buffer.from(body.tx, 'base64'), t = parseTransaction(wire);
      const who = t.signers.findIndex((k, i) => i > 0 && t.signatures[i].some(x => x !== 0));
      if (t.signers[0] !== pool.address) return json(409, { code: 'PayerUnknown', error: 'not a pool payer' });
      if (!(who > 0 && verifies(t.signers[who], t.message, t.signatures[who]))) return json(403, { code: 'BadSignature', error: 'the authority did not sign this message' });
      (p === '/f/join' ? joins : villages).push({ t, player: t.signers[who] });
      return json(200, { ok: true, signature: cosign(wire, pool) });
    }
    if (p === '/f/devnet-play/act/sponsored') {
      const wire = Buffer.from(body.transaction_b64, 'base64'), t = parseTransaction(wire);
      assert.equal(t.signers.length, 2); assert.equal(t.signers[0], payer2.address); assert.notEqual(t.signers[1], body.wallet);
      const pins = { program: PROGRAM, season: SEASON, seasonId: SEASON_ID, wallet: body.wallet, rulesetHash: RULESET };
      const intent = localActIntent({ name: body.name, subject: body.subject, fields: body.fields }, { wallet: body.wallet, outpost: false, wideVillage: true });
      const expected = sponsoredActMessage(localActMessage(intent, pins, t.recentBlockhash).message, { programId: PROGRAM, wallet: body.wallet, session: t.signers[1], feePayer: payer2.address });
      assert.deepEqual(Buffer.from(t.message), Buffer.from(expected), 'the act is the gateway\'s own rebuild, byte for byte');
      assert.ok(verifies(t.signers[1], t.message, t.signatures[1]), 'the session key signed');
      acts.push({ t, body });
      return json(200, { status: 'submitted', name: body.name, signature: cosign(wire, payer2), sponsored: true });
    }
    if (p.startsWith('/f/tx/')) return json(200, { state: 'landed', slot: 9 });
    return json(404, { code: 'NotFound', error: p });
  };
  return { fetch, seen, joins, villages, acts, o, pool, payer2, posts: () => seen.filter(x => x.origin === GATEWAY && x.method === 'POST' && x.path !== '/f/devnet-play/act/context') };
}

/** A player: a temp directory with two TEST key files, a scripted view of the world that follows what the gateway saw. */
async function player(gw, server, { limits = {}, token = null } = {}) {
  const d = mkdtempSync(path.join(os.tmpdir(), 'wylls-mcp-play-'));
  const keys = { wallet: createKeyFile(path.join(d, 'player.key.json')), session: createKeyFile(path.join(d, 'session.key.json')) };
  const world = { bell: 10 };
  const village = () => ({ p: 2, q: 0, site: 3, tile: 7 });
  const PROD = [40, 30, 20, 15, 0, 15, 5, 0];
  const raw = { p: 2, q: 0, site: 3, tile: 7, tier: 0, flags: 0, walls: 0, hostSeq: 0, lastOwnerAction: NOW,
    stores: [500, 500, 300, 200, 0, 200, 0, 0].map((v, i) => ({ value: BigInt(v * 1000), rate: BigInt(PROD[i] * 1000), cap: 2_000_000n, t0: BigInt(NOW), frac: 0n })),
    production: PROD.map(x => BigInt(x * 1000)), upkeep: Array(8).fill(0n), queue: [], reserve: [0, 0, 0, 0, 0, 0, 0, 0], transit: [] };
  const createObserver = () => async () => {
    const joined = gw.joins.some(j => j.player === keys.wallet.address), holding = gw.villages.some(v => v.player === keys.wallet.address);
    return { bell: world.bell, nowSecs: NOW, genesisTs: NOW - 10 * 600 - 5, seasonId: SEASON_ID, programVersion: 3, joined, faction: joined ? 2 : null,
      ...(joined && !holding ? { homes: [village()] } : {}),
      ...(holding ? { holding: village(), province: { resolvedNext: world.bell - 1 }, settled: settled(raw, NOW), stores: storesAt(raw, NOW, RESOURCE_ORDER).map(x => ({ resource: x.resource, value: x.value, perHour: x.perHour, cap: x.cap })) } : {}) };
  };
  let t = Date.now();
  const remote = createRemote({ url: server.url, token, wait: async () => {} });
  const bridge = createBridge({ remote, keys, dir: d, herald: HERALD, nation: 2, limits: { minGapMs: 5_000, ...limits }, now: () => (t += 10_000),
    deps: { createObserver, getJson: async () => ({ live: [1, NOW] }), followTries: 1, relayPendingWaitMs: 100 } });
  const handle = createStdioHandler(bridge);
  let id = 0;
  const rpc = async (method, params) => JSON.parse(await handle(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, ...(params ? { params } : {}) })));
  const tool = async (name, args = {}) => { const r = await rpc('tools/call', { name, arguments: args }); return { ...r.result, out: r.result.structuredContent }; };
  return { d, keys, world, bridge, rpc, tool, done: () => { bridge.close(); rmSync(d, { recursive: true, force: true }); } };
}
const serverFor = (gw, o = {}) => playServer(gw, { state: { record: worldRecord() }, limits: { sessionRate: { burst: 100, everySecs: 0.001 }, addressRate: { burst: 100, everySecs: 0.001 }, ...(o.limits ?? {}) }, ...o, ...(o.limits ? { limits: { sessionRate: { burst: 100, everySecs: 0.001 }, addressRate: { burst: 100, everySecs: 0.001 }, ...o.limits } } : {}) });

test('B1 an MCP client enters the world, places its first village and builds: three orders, each signed on its own machine, each through one play tool', async () => {
  const gw = checkingGateway();
  const s = await serverFor(gw, { worldUrl: 'https://world.example' });
  const p = await player(gw, s);
  try {
    const init = await p.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-desktop', version: '1' } });
    assert.equal(init.result.serverInfo.name, 'wylls-mcp-play');
    assert.match(init.result.instructions, /no money value/);
    const names = (await p.rpc('tools/list')).result.tools.map(t => t.name);
    assert.deepEqual(names.slice(0, 3), ['play_status', 'play_options', 'play_act']);
    assert.ok(names.includes('get_world_status') && names.includes('get_war_report') && names.includes('get_world_goals'), 'the server\'s read tools are passed on');
    assert.ok(!names.some(n => n.startsWith('submit_signed_') || n.startsWith('get_play_')), 'the raw play tools are the bridge\'s own business');

    const st = (await p.tool('play_status')).out;
    assert.deepEqual([st.you.address, st.you.entered, st.you.village, st.world.turn, st.operatorPays.entry, st.server.mode], [p.keys.wallet.address, false, null, 10, true, 'on']);
    let opt = (await p.tool('play_options')).out;
    assert.deepEqual([opt.options.map(o => o.id), opt.suggested, opt.canActNow], [['join'], 'join', true]);
    const j = (await p.tool('play_act', { choice: 'join' })).out;
    assert.deepEqual([j.did, j.order, j.outcome, j.sent], ['act', 'Join', 'landed', true], JSON.stringify(j));
    assert.equal(gw.joins.length, 1);
    assert.ok(Buffer.from(gw.joins[0].t.message).includes(Buffer.from(decode(p.keys.session.address))), 'the entry names the player\'s own session key');

    opt = (await p.tool('play_options')).out;
    const home = opt.options.find(o => o.kind === 'home');
    assert.ok(home, JSON.stringify(opt.options));
    const v = (await p.tool('play_act', { choice: home.id })).out;
    assert.deepEqual([v.order, v.outcome], ['PlaceHome', 'landed'], JSON.stringify(v));
    assert.equal(gw.villages.length, 1);

    p.world.bell += 1;
    opt = (await p.tool('play_options')).out;
    // (a harvest right after the village was placed is HELD by the resident's own pacing: offered with its reason, not sent)
    const held = opt.options.find(o => o.id === 'harvest');
    assert.ok(held?.held?.length, JSON.stringify(opt.options.map(o => o.id)));
    const hh = (await p.tool('play_act', { choice: 'harvest' })).out;
    assert.deepEqual([hh.did, hh.sent], ['wait', false]); assert.match(hh.why, /held/);
    assert.equal(gw.acts.length, 0);
    const free = opt.options.find(o => !o.held && o.kind === 'build');
    assert.ok(free, JSON.stringify(opt.options));
    const h = (await p.tool('play_act', { choice: free.id })).out;
    assert.deepEqual([h.order, h.outcome], ['Build', 'landed'], JSON.stringify(h));
    assert.equal(gw.acts.length, 1);
    assert.equal(gw.acts[0].body.name, 'Build');
    assert.equal(gw.acts[0].body.wallet, p.keys.wallet.address);
    assert.equal(gw.acts[0].t.signers[1], p.keys.session.address, 'the session key signs the act, the pool pays');

    // every transaction went through the public server's three write tools, with one session
    assert.deepEqual(gw.posts().map(x => x.path), ['/f/join', '/f/relay', '/f/devnet-play/act/sponsored']);
    assert.equal(s.gate.metrics.accepted, 3); assert.equal(s.gate.view().sessions.playing, 1);
    const after = (await p.tool('play_status')).out;
    assert.deepEqual([after.you.entered, after.you.village.p, after.mySendsToday.sends, after.lastOrders.map(l => `${l.order}:${l.state}`).sort()], [true, 2, 3, ['Build:landed', 'Join:landed', 'PlaceHome:landed']]);
    // a read tool passes through unchanged
    const ws = await p.tool('get_world_season');
    assert.equal(ws.out.season, '4');
  } finally { p.done(); await s.close(); }
});

test('B2 what was not offered or is held is not sent; one order per turn', async () => {
  const gw = checkingGateway();
  const s = await serverFor(gw);
  const p = await player(gw, s);
  try {
    const no = (await p.tool('play_act', { choice: 'depart:99' })).out;
    assert.deepEqual([no.did, no.sent], ['wait', false]); assert.match(no.why, /not offered/); assert.deepEqual(no.offered, ['join']);
    for (const bad of [{}, { choice: '' }, { choice: 'a b' }, { choice: 'x'.repeat(65) }, { choice: 5 }]) assert.equal((await p.tool('play_act', bad)).out.error.code, 'BadRequest', JSON.stringify(bad));
    assert.equal((await p.tool('submit_signed_entry', { tx: 'AAAA' })).out.error.code, 'BadRequest', 'the raw tools are not the client\'s to call');
    assert.equal(gw.posts().length, 0, 'nothing was sent for any of these');
    assert.equal((await p.tool('play_act', { choice: 'suggested' })).out.order, 'Join');
    const home = (await p.tool('play_options')).out.options.find(o => o.kind === 'home');
    assert.equal((await p.tool('play_act', { choice: home.id })).out.outcome, 'landed');
    // the same turn: the village's first act waits for the next turn
    const again = (await p.tool('play_act', { choice: 'harvest' })).out;
    assert.equal(again.sent, false); assert.equal(again.did, 'blocked'); assert.match(again.why, /one action per turn/);
    assert.equal((await p.tool('play_options')).out.canActNow, false);
    assert.equal(gw.acts.length, 0);
  } finally { p.done(); await s.close(); }
});

test('B3 the server\'s cap reaches the player as "nothing was sent"; the operator\'s cap too; a HALT file stops every send', async () => {
  const gw = checkingGateway();
  const s = await serverFor(gw, { limits: { globalEntriesPerDay: 1, addressEntriesPerDay: 1 } });
  const b = await player(gw, s);
  let a = null;
  try {
    // a filled slot that is no signature passes this server's shape check and is refused by the gateway, which verifies:
    // the answer is the gateway's, and the day unit is given back
    const forged = await s.tool('submit_signed_entry', { tx: lookSigned({ feePayer: gw.pool.address }) }, { session: await s.init() });
    assert.deepEqual([forged.isError, forged.out.status, forged.out.body.code], [false, 403, 'BadSignature']);
    assert.equal(s.gate.day.used('e:all'), 0);
    // (another caller has taken the day's one entry)
    s.gate.day.take('e:all', 1); s.gate.day.take('e:a:127.0.0.1', 1);
    const capped = (await b.tool('play_act', { choice: 'join' })).out;
    assert.deepEqual([capped.did, capped.outcome, capped.sent, capped.code], ['act', 'not-sent', false, 'RateLimited'], JSON.stringify(capped));
    assert.match(capped.detail, /PlayDailyCap/);
    assert.equal(gw.joins.length, 0, 'the entry never reached the gateway');
    const st = (await b.tool('play_status')).out;
    assert.ok(st.mySendsToday.pausedUntilMs > 0, 'the player waits instead of asking again at once');
    assert.equal(st.mySendsToday.sends, 0, 'a send that did not leave is not counted against the player');
    // the operator's own cap, as the gateway words it (a new day for the server's own caps; a second player, the first one closed)
    b.done();
    s.clock.t += 86_400_000;
    a = await player(gw, s);
    assert.equal((await a.tool('play_act', { choice: 'join' })).out.outcome, 'landed');
    gw.o.refuse = { status: 429, body: { code: 'SponsorVillageDailyCount', error: 'first village refused: today\'s operator-paid transactions (60) are used up', retryAt: 1_900_000_000 } };
    const home = (await a.tool('play_options')).out.options.find(o => o.kind === 'home');
    const r = (await a.tool('play_act', { choice: home.id })).out;
    assert.deepEqual([r.outcome, r.sent, r.code], ['not-sent', false, 'SponsorVillageDailyCount'], JSON.stringify(r));
    assert.equal(s.gate.day.used('w:all'), 1, 'the server gave the day unit back: the gateway sent nothing (1 = the entry)');
    writeFileSync(path.join(a.d, 'HALT'), '');
    const halted = await a.tool('play_act', { choice: 'harvest' });
    assert.equal(halted.isError, true); assert.match(halted.content[0].text, /Halted/);
  } finally { a?.done(); b.done(); await s.close(); }
});

test('B4 dry-run: built, signed and checked, but nothing reaches the gateway, and the player is told', async () => {
  const gw = checkingGateway();
  const s = await serverFor(gw, { mode: 'dry-run' });
  const p = await player(gw, s);
  try {
    assert.equal((await p.tool('play_status')).out.server.mode, 'dry-run');
    const r = (await p.tool('play_act', { choice: 'join' })).out;
    assert.deepEqual([r.did, r.outcome, r.sent, r.code], ['act', 'refused', false, 'BadRequest'], JSON.stringify(r));
    assert.match(r.detail, /McpDryRun/);
    assert.equal(gw.posts().length, 0);
    assert.equal(s.gate.metrics.dryRun, 1);
    assert.equal((await p.tool('play_status')).out.dryRunsSeen, 1);
  } finally { p.done(); await s.close(); }
});

test('B5 no key bytes leave the player\'s machine: not in a request, an answer, the log or the state', async () => {
  const gw = checkingGateway();
  const s = await serverFor(gw);
  const p = await player(gw, s);
  try {
    const answers = [];
    answers.push(await p.tool('play_status'), await p.tool('play_act', { choice: 'join' }));
    const home = (await p.tool('play_options')).out.options.find(o => o.kind === 'home');
    answers.push(await p.tool('play_act', { choice: home.id }));
    p.world.bell += 1;
    answers.push(await p.tool('play_act', { choice: (await p.tool('play_options')).out.options.find(o => !o.held && o.kind === 'build').id }), await p.tool('play_status'));
    assert.equal(gw.acts.length, 1);
    const secrets = ['player.key.json', 'session.key.json'].map(f => JSON.parse(readFileSync(path.join(p.d, f), 'utf8')).pkcs8_b64);
    const seeds = secrets.map(x => Buffer.from(x, 'base64').subarray(-32));
    const leaks = text => secrets.some(x => text.includes(x)) || seeds.some(x => text.includes(x.toString('base64')) || text.includes(x.toString('hex')) || text.includes(encode(x)));
    for (const x of gw.seen) assert.ok(!leaks(x.raw) && !leaks(JSON.stringify(x.headers)), `${x.method} ${x.path}`);
    assert.ok(!leaks(JSON.stringify(answers)));
    for (const f of readdirSync(p.d)) {
      if (f.endsWith('.key.json')) { assert.equal(statSync(path.join(p.d, f)).mode & 0o077, 0, `${f} is the owner's only`); assert.equal(JSON.parse(readFileSync(path.join(p.d, f), 'utf8')).test_only, true); continue; }
      assert.ok(!leaks(readFileSync(path.join(p.d, f), 'utf8')), f);
    }
    assert.equal(loadKeyFile(path.join(p.d, 'player.key.json')).address, p.keys.wallet.address);
    // the gateway saw the caller's address as one forwarded value, and no credential
    for (const x of gw.seen.filter(y => y.origin === GATEWAY)) { assert.equal(x.headers['x-forwarded-for'], '127.0.0.1'); assert.ok(!('authorization' in x.headers)); }
  } finally { p.done(); await s.close(); }
});

test('B6 the public server\'s modules name no key API: nothing there can make, read or use a key', () => {
  for (const f of ['src/public-play.mjs', 'src/public-mcp.mjs', 'src/public-tools.mjs', 'src/public-world.mjs', 'src/rate-limit.mjs', 'bin/wylls-mcp-public.mjs', 'bin/public-settings.mjs']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(src, /generateKey|createPrivateKey|createSign|\bsign\(|signMessage|signTransaction|secretKey|privateKey|Keypair|subtle\./, f);
  }
  // the bridge module itself is key-free too: its keys are objects its caller hands in (bin: key files)
  const bridge = readFileSync(new URL('../src/play-bridge.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(bridge, /generateKey|createPrivateKey|createSign|secretKey|privateKey|Keypair|subtle\./);
});
