// (recs-res2-mcp2, owner 2026-12-02 "every open question = its recommended option": Q-MCP2-4 b, -5 b, -6 b, -8 b, -9 b)
// The READ-ONLY local-play MCP server after item3-mcp-local's questions:
//   M5  no operation tools and no agent wallet blocks there (the owner server keeps both)
//   M6  get_village_status lists every heartland village (`villages`); the first village's fields stay
//   M8  `netFoodPerHour` = the first home's Food perHour minus its land's upkeep; not read = null, never 0
//   M4  get_relations: the owner's nation's stances (nations feed) and its villages' ally / hostile marks (Province bits)
//   M9  get_cooperation_status when — and only when — the co-op board read is configured
// Over fixture.mjs's test world (real account bytes; a scripted relay the read-only game never asks to send).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, server as ownerServer, connect, client, RELAY, HERALD, VILLAGE_TILE, NOW, fx } from './fixture.mjs';
import { decode as fromBase58 } from '../../../../permutation-gateway/client/src/base58.mjs';
import { encodeAccount } from '../../../../permutation-gateway/client/src/frontier/codec.mjs';
import { seasonAddresses } from '../../../../permutation-server/web/frontier/faddr.mjs';
import { territoryPlayerAddress, citizenTagOf, decodeTerritoryPlayer } from '../../../../permutation-server/web/frontier/flocalplay-territory.mjs';
import { JsonStore } from '../src/store.mjs';
import { Sealer } from '../src/seal.mjs';
import { Auth } from '../src/auth.mjs';
import { createWyllsMcp } from '../src/server.mjs';
import { createHandler, listen } from '../src/http.mjs';
import { LocalPlayGame } from '../src/local-play-game.mjs';
import { createCoopReadAdapter } from '../src/coop-read-adapter.mjs';
import { TOOLS, COOP_TOOL, RELATIONS_TOOL, READ_ONLY_HIDDEN, READ_ONLY_DESCRIPTIONS, READ_ONLY_INSTRUCTIONS } from '../src/tools.mjs';
import { localPlaySettings } from '../bin/local-play-settings.mjs';
import { playerRecord } from './territory-fixture.mjs';

const PAGE = 'http://localhost:41740';
const W = seasonAddresses(fx.PROGRAM, fx.SEASON_ID);
const b64 = u => Buffer.from(u).toString('base64');
const keyBytes = k => Uint8Array.from(fromBase58(k));
const v2 = (kind, values) => encodeAccount(kind, { SEASON_ID: fx.SEASON_ID, LAYOUT_VERSION: 2, ...values }, { profile: 2 });
const json = data => ({ status: 200, ok: true, json: async () => data });

/** The read-only server over `w`; `routes(u, init)` answers a request first (herald or relay), else the fixture does. */
async function readOnlyServer(w, { pageOrigin = null, coopRead = null, routes = () => null } = {}) {
  const sent = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    sent.push(`${init.method ?? 'GET'} ${u.pathname}`);
    const own = await routes(u, init);
    if (own) return own;
    if (u.origin === RELAY && u.pathname === '/gw/f/local-play/info') return json({ localPlay: true, cluster: 'localnet', program: fx.PROGRAM, season: W.season, wallet: w.o });
    if (u.origin === RELAY) return { status: 404, ok: false, json: async () => ({ error: 'not a local-play route' }) };
    return w.fetch(url, init);
  };
  const clock = { t: Date.now() };
  const store = new JsonStore(null);
  const game = new LocalPlayGame({ relay: `${RELAY}/gw`, herald: HERALD, fetch, contextTtlMs: 0, ...(pageOrigin ? { pageOrigin } : {}) });
  let handler;
  const srv = await listen(async (req, res) => handler(req, res));
  const issuer = `http://127.0.0.1:${srv.address().port}`;
  const auth = new Auth({ issuer, resource: `${issuer}/mcp`, store, sealer: new Sealer(null), game, now: () => clock.t, redirectProfiles: ['loopback'], readOnly: true });
  const mcp = createWyllsMcp({ auth, game, store, now: () => clock.t, readOnly: true, coopRead: typeof coopRead === 'function' ? coopRead(fetch) : coopRead });
  handler = createHandler({ auth, mcp, rateLimit: { burst: 10_000, everySecs: 2 } });
  const s = { srv, issuer, auth, mcp, game, clock, sent, close: () => new Promise(r => srv.close(r)) };
  const tok = await connect(s, w, { scopes: ['wylls.read'], grant: null, agentId: w.o });
  s.c = client(s, tok.access_token);
  return s;
}

/** The owner's /h/me with TWO heartland villages (the fixture's, and one next door), Food at +40/h and +12/h. */
function twoVillages(w) {
  const rate = perHour => [500, 500, 50, 500, 0, 100, 0, 0].map((v, i) => ({ VALUE: BigInt(v * 1000), RATE: i === 0 ? BigInt(perHour * 1000) : 0n, CAP: 2_000_000_000n, T0: BigInt(NOW - 10), FRAC: 0n }));
  const second = { P: w.P + 1, Q: w.Q, SITE: 3 };
  const holding = (at, perHour, order) => ({ bytes_b64: b64(v2('Holding', { ...at, GEN: 1, TILE: VILLAGE_TILE, STATE: 2, OWNER_CITIZEN: keyBytes(w.citizen), FACTION: 2, ORDER: order, STORES: rate(perHour) })) });
  return { second, me: { v: 1, wallet: w.o, hosts: [], transits: [], slots: [], seals: [], quota: null, latestSlot: 1,
    citizen: { bytes_b64: b64(v2('Citizen', { WALLET: keyBytes(w.o), FACTION: 2, HOLDINGS_N: 2, CARAVANS: 0, CITIZEN_TAG: w.tag,
      HOLDING: [{ P: w.P, Q: w.Q, SITE: w.SITE, GEN: 1 }, { ...second, GEN: 1 }, { P: 0, Q: 0, SITE: 0, GEN: 255 }] })) },
    holdings: [holding({ P: w.P, Q: w.Q, SITE: w.SITE }, 40, 1), holding(second, 12, 2)] } };
}
/** The herald's `/h/world/wide/territory/player/<citizen>` answer (herald wide_territory.rs player_json) over `bytes`. */
function heraldPlayer(w, bytes) {
  const address = territoryPlayerAddress(W.season, fx.PROGRAM, w.citizen), r = bytes ? decodeTerritoryPlayer(bytes) : null;
  return { v: 1, readOnly: true, verification: 'captured-unverified', season: String(fx.SEASON_ID), program: fx.PROGRAM, seasonAddress: W.season, citizen: w.citizen, address,
    player: r ? { citizenTag: r.citizenTag, tiles: r.tiles, unpaid: r.unpaid, unpaidSince: r.unpaidSince, excessSum: String(r.excessSum), bytes_b64: b64(bytes) } : null };
}
const PLAYER_ROUTE = /^\/h\/world\/wide\/territory\/player\//;

test('M5 (Q-MCP2-5) the read-only server has no operation tools and no agent wallet blocks; the owner server keeps both', async () => {
  const w = await world();
  const s = await readOnlyServer(w), o = await ownerServer(w);
  try {
    const list = (await s.c.rpc('tools/list', {})).json.result.tools;
    assert.deepEqual(list.map(t => t.name), ['get_connection', 'get_village_status', 'check_resource_shortfall', 'get_relations']);
    assert.deepEqual([...READ_ONLY_HIDDEN], ['get_operation_status', 'get_run_status', 'list_operations']);
    for (const [name, args] of [['get_operation_status', { requestId: 'req-00000001' }], ['get_run_status', { runId: 'run-00000001' }], ['list_operations', {}]]) {
      assert.equal((await s.c.rpc('tools/call', { name, arguments: args })).json.error?.code, -32602, `${name} is not a tool on the read-only server`);
      assert.ok(!s.mcp.tools.includes(name), name);
    }
    const st = await s.c.tool('get_village_status');
    assert.equal(st.isError, false, JSON.stringify(st.structuredContent));
    for (const k of ['agent', 'budget', 'recentAgentHistory']) assert.ok(!Object.hasOwn(st.structuredContent, k), `${k} is the agent wallet's: not answered here`);
    assert.ok(!/agent wallet|GET \/f\/agent/.test(JSON.stringify(st.structuredContent)), 'nothing speaks of an agent wallet');
    // (the first village, its storehouses and caravans are told as before)
    assert.deepEqual([st.structuredContent.owner, st.structuredContent.village.p, st.structuredContent.village.q, st.structuredContent.village.site], [w.o, w.P, w.Q, w.SITE]);
    assert.equal(st.structuredContent.storehouses.length, 1);
    assert.equal(st.structuredContent.caravanFeed, 'ok');
    // (its tool texts are its own: no agent wallet, no write tool named; the instructions still fit the protocol's limit)
    const text = n => list.find(t => t.name === n).description;
    assert.equal(text('get_village_status'), READ_ONLY_DESCRIPTIONS.get_village_status);
    assert.equal(text('get_connection'), READ_ONLY_DESCRIPTIONS.get_connection);
    assert.ok(!list.some(t => /prepare_caravan|send_caravan|agent wallet|budget|delegation/.test(t.description)), 'no read-only tool text names a write tool or the agent wallet');
    assert.ok(READ_ONLY_INSTRUCTIONS.length <= 512);
    // the owner (acting) server: unchanged — the three tools are listed and callable, and the status carries the blocks
    const tok = await connect(o, w);
    const oc = client(o, tok.access_token);
    const olist = (await oc.rpc('tools/list', {})).json.result.tools;
    assert.deepEqual(olist.map(t => t.name), TOOLS.map(t => t.name));
    assert.equal(olist.find(t => t.name === 'get_village_status').description, TOOLS.find(t => t.name === 'get_village_status').description);
    assert.equal((await oc.tool('list_operations')).isError, false);
    const ost = (await oc.tool('get_village_status')).structuredContent;
    for (const k of ['agent', 'budget', 'recentAgentHistory']) assert.ok(Object.hasOwn(ost, k), `the owner server answers ${k}`);
    for (const k of ['villages', 'netFoodPerHour', 'tileUpkeep']) assert.ok(!Object.hasOwn(ost, k), `the owner server has no ${k}`);
    assert.ok(!olist.some(t => t.name === 'get_relations') && (await oc.rpc('tools/call', { name: 'get_relations', arguments: {} })).json.error?.code === -32602, 'get_relations is the read-only server\'s');
  } finally { await s.close(); await o.close(); }
});

test('M6 (Q-MCP2-6) get_village_status lists every heartland village of the wallet; the top-level fields stay the first village', async () => {
  const w = await world();
  const two = twoVillages(w);
  const s = await readOnlyServer(w, { routes: u => (u.pathname === `/h/me/${w.o}` ? json(two.me) : null) });
  try {
    const st = (await s.c.tool('get_village_status')).structuredContent;
    assert.deepEqual([st.village.p, st.village.q, st.village.site], [w.P, w.Q, w.SITE], 'the first village, as before');
    assert.equal(st.village.placeId, `village:${w.P},${w.Q},${w.SITE}`);
    assert.equal(st.villages.length, 2);
    assert.deepEqual(st.villages.map(v => [v.placeId, v.p, v.q, v.site, v.firstHome]), [[`village:${w.P},${w.Q},${w.SITE}`, w.P, w.Q, w.SITE, true], [`village:${two.second.P},${two.second.Q},${two.second.SITE}`, two.second.P, two.second.Q, two.second.SITE, false]]);
    const food = v => v.stores.find(x => x.resource === 'Food');
    assert.deepEqual([food(st.villages[0]).perHour, food(st.villages[1]).perHour], [40, 12]);
    assert.deepEqual(st.villages[0].stores, st.village.stores, 'the first entry is the top-level village\'s stores');
    assert.deepEqual(st.villages[1].stores.map(x => x.resource), st.village.stores.map(x => x.resource));
    assert.ok(st.villages[1].stores.every(x => Number.isFinite(x.have) && Number.isFinite(x.perHour) && Number.isFinite(x.cap)));
    // one village: a list of one
    const one = await readOnlyServer(w);
    try { const v = (await one.c.tool('get_village_status')).structuredContent.villages; assert.equal(v.length, 1); assert.equal(v[0].firstHome, true); } finally { await one.close(); }
  } finally { await s.close(); }
});

test('M8 (Q-MCP2-8) netFoodPerHour = the first home\'s Food perHour minus its land\'s upkeep; perHour unchanged; not read = null', async () => {
  const w = await world();
  const two = twoVillages(w);
  const rec = playerRecord({ tag: citizenTagOf(w.citizen), tiles: 2 }), upkeep = decodeTerritoryPlayer(rec).upkeepMilliPerHour / 1000;
  assert.ok(upkeep > 0 && upkeep < 40, `two tiles cost ${upkeep} food an hour`);
  const me = u => (u.pathname === `/h/me/${w.o}` ? json(two.me) : null);
  // (a) the herald's own summary route (the page's read): no POST leaves the server
  const a = await readOnlyServer(w, { routes: u => me(u) ?? (PLAYER_ROUTE.test(u.pathname) ? json(heraldPlayer(w, rec)) : null) });
  try {
    const st = (await a.c.tool('get_village_status')).structuredContent;
    assert.equal(st.village.stores[0].perHour, 40, 'perHour is as before: production, upkeep not counted');
    assert.equal(st.netFoodPerHour, 40 - upkeep);
    assert.deepEqual(st.tileUpkeep, { known: true, tiles: 2, foodPerHour: upkeep, unpaid: false, paidBy: `village:${w.P},${w.Q},${w.SITE}` });
    assert.ok(a.sent.every(x => x.startsWith('GET ')), a.sent.join('\n'));
    assert.ok(a.sent.some(x => x === `GET /h/world/wide/territory/player/${w.citizen}`), 'the owner\'s own Citizen, nobody else\'s');
  } finally { await a.close(); }
  // (b) no land record at all (the herald says so): no tile, upkeep 0, net = perHour
  const b = await readOnlyServer(w, { routes: u => me(u) ?? (PLAYER_ROUTE.test(u.pathname) ? json(heraldPlayer(w, null)) : null) });
  try {
    const st = (await b.c.tool('get_village_status')).structuredContent;
    assert.deepEqual([st.netFoodPerHour, st.tileUpkeep.known, st.tileUpkeep.tiles, st.tileUpkeep.foodPerHour], [40, true, 0, 0]);
  } finally { await b.close(); }
  // (c) unpaid upkeep is told (the number is still the upkeep due)
  const unpaid = playerRecord({ tag: citizenTagOf(w.citizen), tiles: 3, unpaidSince: 7 });
  const c = await readOnlyServer(w, { routes: u => me(u) ?? (PLAYER_ROUTE.test(u.pathname) ? json(heraldPlayer(w, unpaid)) : null) });
  try {
    const st = (await c.c.tool('get_village_status')).structuredContent;
    assert.deepEqual([st.netFoodPerHour, st.tileUpkeep.tiles, st.tileUpkeep.unpaid], [40 - decodeTerritoryPlayer(unpaid).upkeepMilliPerHour / 1000, 3, true]);
  } finally { await c.close(); }
  // (d) a herald that does not answer the summary (no such route; or another Citizen's record; with or without the page
  //     origin): not read — null and said, never 0 or the gross number; the answer itself does not fail; GETs only
  const other = playerRecord({ tag: '12345', tiles: 9 });
  for (const [pageOrigin, routes] of [[null, me], [PAGE, me], [PAGE, u => me(u) ?? (PLAYER_ROUTE.test(u.pathname) ? json(heraldPlayer(w, other)) : null)]]) {
    const d = await readOnlyServer(w, { pageOrigin, routes });
    try {
      const r = await d.c.tool('get_village_status');
      assert.equal(r.isError, false);
      const st = r.structuredContent;
      assert.deepEqual([st.netFoodPerHour, st.tileUpkeep.known, st.villages.length, st.village.stores[0].perHour], [null, false, 2, 40]);
      assert.match(st.tileUpkeep.why, /territory summary/);
      assert.ok(d.sent.every(x => x.startsWith('GET ')), 'get_village_status makes GETs only, with the page origin too');
    } finally { await d.close(); }
  }
});

test('M4 (Q-MCP2-4) get_relations: the owner\'s nation\'s stances and its villages\' ally / hostile marks, read only', async () => {
  const w = await world();   // the fixture's owner is of nation 2
  const stances = Array.from({ length: 6 }, () => Array(6).fill(0));
  stances[2][4] = 2; stances[4][2] = 1; stances[2][0] = 1;                    // 2 → 4 ally, 4 → 2 pass, 2 → 0 pass
  const feed = { v: 1, stances, proposals: [], expelled: [], domesticRaids: [] };
  const bits = (1n << BigInt(2 * 8 + 4)) | (1n << BigInt(4 * 8 + 2));          // Province: nations 2 and 4 do not fight here
  const province = (p, q) => json({ v: 1, key: `pv:${p},${q}`, bell: 30, slot: 1, seq: '1', slots: [],
    bytes: b64(v2('Province', { P: p, Q: q, SITES: [0, 5, 10, 15, 40, 45, 50, 55, 60, 2, 4, 6], SITE_COUNT: 12, PASSABLE_MASK: (1n << 61n) - 1n, RELATIONS: bits })) });
  let feedUp = true;
  const s = await readOnlyServer(w, { routes: u => {
    if (u.pathname === '/h/nations.json') return feedUp ? json(feed) : { status: 404, ok: false, json: async () => ({ error: 'NotFound' }) };
    const m = /^\/h\/province\/(-?\d+),(-?\d+)\/latest$/.exec(u.pathname);
    return m ? province(+m[1], +m[2]) : null;
  } });
  try {
    const list = (await s.c.rpc('tools/list', {})).json.result.tools;
    const tool = list.find(t => t.name === 'get_relations');
    assert.deepEqual(tool, JSON.parse(JSON.stringify(RELATIONS_TOOL)));
    assert.deepEqual([tool.annotations.readOnlyHint, tool.annotations.destructiveHint, tool.inputSchema.properties], [true, false, {}]);
    assert.ok(!TOOLS.some(t => t.name === 'get_relations'), 'not a tool of the owner server');
    const bad = await s.c.tool('get_relations', { nation: 3 });
    assert.equal(bad.structuredContent.error.code, 'BadRequest', 'no nation can be chosen: the view is the owner\'s own nation\'s');
    const r = await s.c.tool('get_relations');
    assert.equal(r.isError, false, JSON.stringify(r.structuredContent));
    const x = r.structuredContent;
    assert.deepEqual([x.owner, x.nation, x.stances], [w.o, 2, 'ok']);
    assert.deepEqual(x.nations, [
      { nation: 0, stance: 'pass', theirStance: 'war' }, { nation: 1, stance: 'war', theirStance: 'war' }, { nation: 3, stance: 'war', theirStance: 'war' },
      { nation: 4, stance: 'ally', theirStance: 'pass' }, { nation: 5, stance: 'war', theirStance: 'war' }]);
    assert.equal(x.villages.length, 1);
    assert.deepEqual([x.villages[0].placeId, x.villages[0].p, x.villages[0].q, x.villages[0].site], [`village:${w.P},${w.Q},${w.SITE}`, w.P, w.Q, w.SITE]);
    assert.deepEqual(x.villages[0].relations, [{ nation: 0, relation: 'hostile' }, { nation: 1, relation: 'hostile' }, { nation: 3, relation: 'hostile' }, { nation: 4, relation: 'ally' }, { nation: 5, relation: 'hostile' }]);
    // reads only, and only public herald reads (the nations feed, the owner's own record, its village's Province)
    assert.ok(s.sent.every(q => q.startsWith('GET ')), s.sent.join('\n'));
    assert.ok(s.sent.includes('GET /h/nations.json') && s.sent.includes(`GET /h/province/${w.P},${w.Q}/latest`));
    assert.ok(!s.sent.some(q => /\/h\/me\//.test(q) && q !== `GET /h/me/${w.o}`), 'never another wallet\'s record');
    // the feed not read: said as not known — never as war
    feedUp = false;
    const y = (await s.c.tool('get_relations')).structuredContent;
    assert.equal(y.stances, 'unavailable');
    assert.match(y.stancesWhy, /nations feed/);
    assert.ok(y.nations.every(n => n.stance === null && n.theirStance === null));
    assert.equal(y.villages[0].relations.find(n => n.nation === 4).relation, 'ally', 'the Province\'s own marks are still told');
  } finally { await s.close(); }
});

// ------------------------------------------------------------------ Q-MCP2-9: the co-op board read on the local-play server
const BOARD = `${PAGE}/coop-world/41746`;
const OTHER = 'Gk3pZ8wR2nTq5vYc7bMd9fHs4jKe6gAu1xWr2tNmPz';
const enc = new TextEncoder();
const bodyOf = doc => { const bytes = enc.encode(JSON.stringify(doc)); let done = false; return { getReader: () => ({ read: async () => (done ? { done: true, value: undefined } : (done = true, { done: false, value: bytes })), cancel: async () => {} }) }; };
const boardAnswer = (doc, status = 200) => ({ status, redirected: false, type: 'basic', url: '', headers: { get: () => null }, body: bodyOf(doc) });
const boardCtx = () => ({ programId: fx.PROGRAM, seasonId: String(fx.SEASON_ID) });
const boardConfig = () => ({ season: boardCtx(), contexts: [boardCtx()], cluster: 'localnet', page: '/ws01/repo/coop/index.html', goals: {}, judges: [], judge: 'arrivals', herald: 'http://127.0.0.1:41746', chain: true, damaged: [], relay: null, rpcProxy: false, store: { segments: [], problems: [] } });
function boardView(owner) {
  const req = { id: 'req-000001', goalId: 'g-vault', requester: owner, need: { stone: 300 }, responses: { [OTHER]: { id: 'resp-0001' } }, stateNow: 'open', arrivals: [{ responder: OTHER, state: 'delivered', counted: { stone: 120 } }], fulfilment: { status: 'undetermined' } };
  return { requests: [req], arrivals: [], joint: [], nation: { nation: 2, note: 'n', requests: 4, deliveredFromNation: 7 },
    personal: { viewer: owner, nation: 2, nationWhy: null, myRequests: [{ id: req.id, state: 'open', need: req.need, responses: req.responses, arrivals: req.arrivals, fulfilment: req.fulfilment }], myResponses: [], myVerified: {}, left: [] },
    rejected: [], judges: [], heraldFeed: { moving: 0, ended: 0 }, chain: true, damaged: [], contexts: [boardCtx()], store: { segments: 0, problems: [] } };
}

test('M9 (Q-MCP2-9) get_cooperation_status on the read-only server: listed and answered only when the board read is configured', async () => {
  const w = await world();
  const asked = [];
  const board = (url, init) => {
    const u = new URL(url); asked.push({ method: init?.method ?? 'GET', href: u.href });
    if (u.origin + u.pathname === `${BOARD}/coop/config`) return Promise.resolve(boardAnswer(boardConfig()));
    if (u.origin + u.pathname === `${BOARD}/coop/view`) return Promise.resolve(boardAnswer(boardView(w.o)));
    return Promise.resolve(boardAnswer({ error: 'NotFound' }, 404));
  };
  const on = await readOnlyServer(w, { coopRead: { adapter: createCoopReadAdapter({ publicViewConfirmed: true, baseUrl: BOARD, fetch: board }), cluster: 'localnet' } });
  const off = await readOnlyServer(w);
  try {
    const names = async s => (await s.c.rpc('tools/list', {})).json.result.tools.map(t => t.name);
    assert.deepEqual(await names(on), ['get_connection', 'get_village_status', 'check_resource_shortfall', 'get_relations', 'get_cooperation_status']);
    assert.ok(!(await names(off)).includes('get_cooperation_status'));
    assert.equal((await off.c.rpc('tools/call', { name: 'get_cooperation_status', arguments: {} })).json.error?.code, -32602, 'not a tool without the board read');
    const tool = (await on.c.rpc('tools/list', {})).json.result.tools.find(t => t.name === 'get_cooperation_status');
    assert.equal(tool.description, READ_ONLY_DESCRIPTIONS.get_cooperation_status);
    assert.ok(!/send_caravan/.test(tool.description) && /send_caravan/.test(COOP_TOOL.description), 'worded for a server without write tools');
    const r = await on.c.tool('get_cooperation_status');
    assert.equal(r.isError, false, JSON.stringify(r.structuredContent));
    const x = r.structuredContent;
    assert.deepEqual([x.ok, x.status, x.owner, x.world], [true, 'ok', w.o, { programId: fx.PROGRAM, seasonId: String(fx.SEASON_ID), cluster: 'localnet' }]);
    assert.deepEqual([x.nation.status, x.nation.nation, x.nation.requests, x.nation.deliveredFromNation], ['verified', 2, 4, 7]);
    assert.equal(x.mine.requests.length, 1);
    // the board was asked by GET only, under the launcher's mount, for the connection's own wallet
    assert.ok(asked.length === 3 && asked.every(a => a.method === 'GET' && a.href.startsWith(`${BOARD}/coop/`)), JSON.stringify(asked));
    assert.equal(new URL(asked.find(a => a.href.includes('/coop/view')).href).searchParams.get('viewer'), w.o);
    assert.ok(on.sent.every(q => q.startsWith('GET ')), 'the server itself made GETs only');
    assert.equal((await on.c.tool('get_cooperation_status', { viewer: OTHER })).structuredContent.error.code, 'BadRequest', 'no viewer can be chosen');
  } finally { await on.close(); await off.close(); }
});

test('M9b the read-only server\'s settings take the co-op board read: a loopback board of a localnet world, or nothing', () => {
  const base = { WYLLS_MCP_TEST_AS: '1', WYLLS_MCP_HERALD: 'http://localhost:41742', WYLLS_MCP_RELAY: 'http://localhost:41742/gw' };
  assert.equal(localPlaySettings(base).coopRead, undefined, 'off by default');
  const on = localPlaySettings({ ...base, WYLLS_MCP_COOP_PUBLIC_BOARD: '1', WYLLS_MCP_COOP_BOARD: BOARD, WYLLS_MCP_COOP_CLUSTER: 'localnet' });
  assert.deepEqual(on.coopRead, { baseUrl: BOARD, origin: PAGE, cluster: 'localnet' });
  for (const bad of [{ WYLLS_MCP_COOP_BOARD: BOARD }, { WYLLS_MCP_COOP_PUBLIC_BOARD: '1', WYLLS_MCP_COOP_BOARD: BOARD },
    { WYLLS_MCP_COOP_PUBLIC_BOARD: '1', WYLLS_MCP_COOP_BOARD: 'https://board.example/coop-world/41746', WYLLS_MCP_COOP_CLUSTER: 'localnet' },
    { WYLLS_MCP_COOP_PUBLIC_BOARD: '1', WYLLS_MCP_COOP_BOARD: 'http://10.0.0.2:41740/coop-world/41746', WYLLS_MCP_COOP_CLUSTER: 'localnet' },
    { WYLLS_MCP_COOP_PUBLIC_BOARD: '1', WYLLS_MCP_COOP_BOARD: BOARD, WYLLS_MCP_COOP_CLUSTER: 'devnet' }]) {
    assert.match(localPlaySettings({ ...base, ...bad }).error ?? '', /WYLLS_MCP_COOP/, JSON.stringify(bad));
  }
});

// (verify-pr428, found against a real server process: the new upkeep read went through Game.json, which has no time
//  limit — a herald that took the GET and never answered left get_village_status with no answer at all, where every other
//  herald read of the tool gives up after 12 s)
test('M8, verify-pr428: a herald that never answers the land summary — get_village_status still answers, upkeep "not known" (never 0), within the limit', async () => {
  const w = await world();
  const two = twoVillages(w);
  let hung = 0;
  const routes = (u, init) => {
    if (u.pathname === `/h/me/${w.o}`) return json(two.me);
    if (!PLAYER_ROUTE.test(u.pathname)) return null;
    hung++;
    // (never answers; ends only when the caller's own signal gives up, as a real fetch does)
    return new Promise((_, reject) => { init.signal?.addEventListener('abort', () => reject(init.signal.reason ?? new Error('aborted')), { once: true }); });
  };
  const d = await readOnlyServer(w, { routes });
  try {
    d.game.upkeepTimeoutMs = 150;
    const t0 = Date.now();
    const r = await Promise.race([d.c.tool('get_village_status'), new Promise(res => setTimeout(() => res('NO ANSWER'), 5000))]);
    assert.notEqual(r, 'NO ANSWER', 'the tool call answers');
    assert.ok(Date.now() - t0 < 4000);
    assert.equal(hung, 1);
    assert.equal(r.isError, false);
    const st = r.structuredContent;
    assert.deepEqual([st.netFoodPerHour, st.tileUpkeep.known, st.villages.length, st.village.stores[0].perHour], [null, false, 2, 40]);
    assert.match(st.tileUpkeep.why, /territory summary \(network\)/);
  } finally { d.srv.closeAllConnections?.(); await d.close(); }   // (a call left with no answer would hold the close)
});
