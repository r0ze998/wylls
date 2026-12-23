// The end-to-end smoke harness of the starter bot (p2-mcp-starter-bot-e2e-1223): everything an external AI agent meets
// on its first day, on this machine only.
//
//   bot.mjs ─▶ [playShim: a KEY-FREE stand-in for the player's local bridge] ─▶ the REAL public MCP server
//                                                                               (createPublicHandler + PlayGate + the play tools)
//                                                                                 │ real herald client, real gateway client
//                                                                                 ▼
//                                                                        startWorld(): ONE loopback fixture that answers
//                                                                        as the herald (/h/*) and as the gateway (/f/*)
//
// - The fixture and the server listen on 127.0.0.1 port 0 (an ephemeral port; a port of a running world is never kept).
// - No key exists here. The transactions the shim hands to `submit_signed_*` only LOOK filled in (fixed bytes from the
//   public server's own test fixture); the fixture gateway reads who they name and checks nothing else. The real
//   bridge (workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs) builds and authorizes them with the player's own
//   test keys; that path has its own test (play-bridge-e2e.test.mjs, a key test).
// - The world's record itself (`/h/season` carries account bytes) is handed in decoded; every other herald read the
//   bot makes goes over HTTP through the real herald client and its own checks.
// - Node built-ins only: this file must load in a checkout with no node_modules.
import net from 'node:net';
import { createHerald } from '../../../permutation-server/web/frontier/herald.mjs';
import { parseTransaction } from '../../../permutation-server/web/sdk/solana-tx.mjs';
import { PublicReader, PUBLIC_TOOLS, WORLD_TOOLS } from '../../../workstreams/03-composability/mcp/src/public-tools.mjs';
import { createPublicMcp, createPublicHandler, PUBLIC_PATH } from '../../../workstreams/03-composability/mcp/src/public-mcp.mjs';
import { PlayGate, createPlay, createGatewayClient, GATEWAY_SCHEMAS } from '../../../workstreams/03-composability/mcp/src/public-play.mjs';
import { createPublicServer } from '../../../workstreams/03-composability/mcp/src/public-timeouts.mjs';
import { listen } from '../../../workstreams/03-composability/mcp/src/listen.mjs';
import { worldRecord, gatewayInfo, lookSigned, addr, PROGRAM, BLOCKHASH } from '../../../workstreams/03-composability/mcp/test/play-fixture.mjs';

/** Ports this harness never keeps: the loop-play worlds (41920–41989) and the live World 4 services. */
export const isReservedPort = p => (p >= 41920 && p <= 41989) || p === 41230 || p === 41240 || p === 41250;
export const POOL = addr(7), PLAYER = addr(11), SESSION = addr(13);
export const PLAYER_NATION = 2;
export const HOME = Object.freeze({ p: 2, q: 0, site: 3 });
export const TURN_SECS = 600;
export const LOOP_TOOLS = Object.freeze(['play_status', 'play_options', 'play_act']);

/** Listens on an ephemeral loopback port; in the unlikely case the system hands out a reserved one, asks again. */
async function listenClear(handler, createServer) {
  for (let i = 0; i < 20; i++) {
    const srv = await listen(handler, { port: 0, host: '127.0.0.1', ...(createServer ? { createServer } : {}) });
    if (!isReservedPort(srv.address().port)) return srv;
    await new Promise(r => srv.close(r));
  }
  throw new Error('no free port outside the reserved ranges');
}
const closeServer = srv => new Promise(r => { srv.close(() => r()); srv.closeAllConnections?.(); });

/**
 * Records every outgoing TCP connection of this process (`seen`: `{host, port}`), so a run can prove that nothing left
 * the machine. `restore()` puts the original back.
 */
export function netGuard() {
  const seen = [];
  const real = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function connect(...args) {
    const a = Array.isArray(args[0]) ? args[0][0] : args[0];
    if (a && typeof a === 'object') seen.push({ host: String(a.host ?? 'localhost'), port: Number(a.port ?? 0), ...(a.path ? { path: String(a.path) } : {}) });
    else seen.push({ host: typeof args[1] === 'string' ? args[1] : 'localhost', port: Number(a) });
    return real.apply(this, args);
  };
  return { seen, external: () => seen.filter(x => x.host !== '127.0.0.1'), restore() { net.Socket.prototype.connect = real; } };
}

// ------------------------------------------------------------------ the loopback world: herald + gateway in one
const row = (n, provinces, index) => ({ faction: n, provinces, banners: 0, keepsTaken: 0, keepsLost: 0, dominionBells: index, captures: 0, dominion: index,
  territoryBells: index, territoryHours: index / 6, occupationsActive: 0, siegesWon: 0, siegesLost: 0, liberations: 0, holdings: 1, membersActive: 1, members: 1, index });
const BASE_ROWS = Object.freeze([[0, 11, 590], [1, 11, 590], [2, 9, 543], [3, 10, 576], [4, 13, 703], [5, 4, 120]]);
/** stances[a][b]: 0 war, 1 pass, 2 ally. Nation 2 is at war with nation 5 and allied with nation 4; 0 declared on 2. */
const STANCES = Object.freeze([[1, 1, 0, 1, 1, 1], [1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 2, 0], [1, 1, 1, 1, 1, 1], [1, 1, 2, 1, 1, 1], [1, 1, 0, 1, 1, 1]]);
const sigOf = (lead, n) => [...String(n)].map(d => 'abcdefghij'[Number(d)]).join('').padStart(88, lead);

/**
 * The stateful fixture. `turn` moves only when the caller says so (`advance()`); players join, place one village and
 * act once per turn, and the public standings follow them. `seen`: every request (`{method, path, forwardedFor,
 * authorization}`); `posts()`: the gateway writes, in order. → `{origin, port, state, seen, posts, advance, close}`.
 */
export async function startWorld({ turn = 30 } = {}) {
  const record = worldRecord();
  const state = { turn, players: new Map(), acts: [], sent: 0 };
  const seen = [];
  const chainTime = () => record.genesisTs + state.turn * TURN_SECS + 100;
  const count = f => [...state.players.values()].filter(f).length;
  const files = {
    '/h/status': () => ({ live: [1000 + state.turn, chainTime()], provinces: 7, events: state.sent }),
    '/h/standings/latest.json': () => ({ v: 1, official: false, scoring: 'territory-time', bell: state.turn, hour: Math.floor(state.turn / 6),
      factions: BASE_ROWS.map(([n, provinces, index]) => (n === PLAYER_NATION
        ? { ...row(n, provinces, index + state.acts.length), members: 1 + state.players.size, membersActive: 1 + state.players.size, holdings: 1 + count(p => p.village) }
        : row(n, provinces, index))) }),
    '/h/nations.json': () => ({ v: 1, stances: STANCES, proposals: [], expelled: [], domesticRaids: [] }),
    '/h/sieges/latest.json': () => ({ v: 1, bell: state.turn,
      sieges: [{ key: 'sg:1,-1,3,20', p: 1, q: -1, site: 3, kind: 'other', owner: '00000000000000ab', ownerFaction: 3, attacker: '00000000000000cd', attackerFaction: 0,
        declared: 20, required: 10, progress: 4, status: 'progressing', pauseReason: null, etaBell: 40 }],
      keeps: [{ p: 2, q: 0, holder: PLAYER_NATION, contender: 5, progress: 9, required: 12, since: 20, etaBell: 40 }] }),
    '/h/keep/2,0.json': () => ({ p: 2, q: 0, tile: 30, holder: PLAYER_NATION, since: 12, troops: 300, holders: [[1, 0], [PLAYER_NATION, 12]], contests: 1, captures: 1 }),
    '/h/world/wide/route': () => ({ route: [{ p: 130, q: 0, state: 'settled', capture: { keepHolder: PLAYER_NATION } }] }),
  };
  const info = () => gatewayInfo({ season: record.seasonAddress });
  const body = async req => { const c = []; for await (const x of req) c.push(x); try { return JSON.parse(Buffer.concat(c).toString('utf8') || 'null'); } catch { return null; } };
  /** Who a forwarded transaction names: its fee payer and the first other address (nothing is verified: there is no key). */
  const named = b64 => { try { const t = parseTransaction(Buffer.from(String(b64), 'base64')); return { payer: t.signers[0], who: t.signers[1] ?? null }; } catch { return null; } };

  const handler = async (req, res) => {
    const u = new URL(req.url, 'http://fixture.invalid'), p = u.pathname, method = req.method;
    const send = (status, o) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
    seen.push({ method, path: p, forwardedFor: req.headers['x-forwarded-for'] ?? null, authorization: req.headers.authorization !== undefined });
    // ---- the herald's public files
    if (method === 'GET' && Object.hasOwn(files, p)) return send(200, files[p]());
    // (fixture only: what a player's own machine reads about itself — joined, village, the turn of its last act)
    const own = /^\/h\/own\/([1-9A-HJ-NP-Za-km-z]{32,44})\.json$/.exec(p);
    if (method === 'GET' && own) { const me = state.players.get(own[1]); return send(200, { v: 1, turn: state.turn, joined: !!me, nation: me ? me.nation : null, village: me?.village ?? null, lastActTurn: me?.lastActTurn ?? null, lastAct: me?.lastAct ?? null }); }
    if (p.startsWith('/h/') || p.startsWith('/gw/')) return send(404, { code: 'NotFound' });
    // ---- the gateway's sponsored routes (the eight a play tool may reach)
    const b = method === 'POST' ? await body(req) : null;
    if (method === 'POST' && p === '/f/devnet-play/act/context' && b?.schema === GATEWAY_SCHEMAS.info) return send(200, info());
    if (method === 'POST' && p === '/f/devnet-play/act/context' && b?.schema === GATEWAY_SCHEMAS.actContext) return send(200, { wallet: b.wallet, blockhash: { hash: BLOCKHASH, last_valid_block_height: '100', context_slot: '5' }, fee_payer: POOL, fee: '10000' });
    if (method === 'GET' && p === '/f/sponsor/join') return send(200, { on: true, day: '2026-12-23', resetsAt: 1_800_100_000, available: true, requireGuest: false, acts: { on: true, available: true }, firstVillage: { on: true, available: true } });
    if (method === 'GET' && p === '/f/relay') return send(200, { feePayer: POOL, blockhash: BLOCKHASH, lastValidBlockHeight: 100, programId: PROGRAM, quota: { left: 20 } });
    if (method === 'GET' && p.startsWith('/f/tx/')) return send(200, { state: 'landed', slot: 1000 + state.turn });
    if (method === 'POST' && (p === '/f/join' || p === '/f/relay')) {
      const t = named(b?.tx);
      if (!t || t.payer !== POOL || !t.who) return send(400, { code: 'BadTransaction', error: 'not a transaction this relay pays for' });
      const me = state.players.get(t.who);
      if (p === '/f/join') {
        if (me) return send(409, { code: 'AlreadyJoined', error: 'this address has already entered the world' });
        state.players.set(t.who, { nation: PLAYER_NATION, joinedTurn: state.turn, village: null, lastActTurn: null, lastAct: null });
        return send(200, { ok: true, signature: sigOf('J', ++state.sent) });
      }
      if (!me) return send(409, { code: 'NotJoined', error: 'enter the world first' });
      if (me.village) return send(409, { code: 'VillageExists', error: 'the first village is already placed' });
      me.village = { ...HOME };
      return send(200, { ok: true, signature: sigOf('V', ++state.sent) });
    }
    if (method === 'POST' && p === '/f/devnet-play/act/sponsored') {
      const me = state.players.get(b?.wallet), t = named(b?.transaction_b64);
      if (b?.schema !== GATEWAY_SCHEMAS.actSubmit || !t || t.payer !== POOL) return send(400, { code: 'BadRequest', error: 'not a sponsored act' });
      if (!info().actions.commands.includes(b.name)) return send(400, { code: 'CommandNotSponsored', error: 'the operator does not pay for this command' });
      if (!me?.village) return send(409, { code: 'NoVillage', error: 'place the first village first' });
      if (me.lastActTurn === state.turn) return send(429, { code: 'OneActPerTurn', error: 'one act per turn' });
      me.lastActTurn = state.turn; me.lastAct = b.name;
      state.acts.push({ turn: state.turn, wallet: b.wallet, name: b.name });
      return send(200, { status: 'submitted', name: b.name, signature: sigOf('A', ++state.sent), sponsored: true });
    }
    return send(404, { code: 'NotFound', error: p });
  };
  const srv = await listenClear(handler);
  const port = srv.address().port;
  return { srv, port, origin: `http://127.0.0.1:${port}`, record, state, seen,
    posts: () => seen.filter(x => x.method === 'POST' && x.path !== '/f/devnet-play/act/context').map(x => x.path),
    toGateway: () => seen.filter(x => x.path.startsWith('/f/')),
    advance: (n = 1) => { state.turn += n; },
    close: () => closeServer(srv) };
}

// ------------------------------------------------------------------ the real public MCP server over that world
/**
 * Wires the public server as bin/wylls-mcp-public.mjs does (reader → play gate → MCP → HTTP handler → the public
 * server's own http.Server), pinned to the fixture's world. `play`: 'off' | 'dry-run' | 'on'. `limits`: PlayGate limits
 * (default: wide enough not to matter). `publicLimits`: the endpoint's own rates and daily quotas. The clock is the
 * caller's (`clock.t`, ms): no limit here depends on how fast the test machine is.
 * → `{url, origin, port, gate, clock, requests, close}` (`requests`: `{authorization, session}` of every request).
 */
export async function startPublicMcp({ world, clock = { t: Date.UTC(2026, 11, 23, 6, 0, 0) }, play = 'on', limits = {}, publicLimits = {}, anonymous = true, anonymousWrites = true, fetch: f = (...a) => globalThis.fetch(...a) }) {
  const now = () => clock.t;
  const herald = { ...createHerald({ base: world.origin, fetch: f }), season: async () => ({ ok: true, record: world.record, season: {} }) };
  const reader = new PublicReader({ herald, base: world.origin, fetch: f, now, expect: { programId: PROGRAM, cluster: 'devnet' } });
  const gate = play === 'off' ? null : new PlayGate({ mode: play, now, anonymousWrites,
    limits: { sessionRate: { burst: 1000, everySecs: 0.001 }, addressRate: { burst: 1000, everySecs: 0.001 }, globalRate: { burst: 1000, everySecs: 0.001 }, readRate: { burst: 1000, everySecs: 0.001 }, ...limits } });
  const tools = gate ? createPlay({ reader, gate, gateway: createGatewayClient({ base: world.origin, fetch: f }), now, worldUrl: world.origin }) : null;
  const mcp = createPublicMcp({ reader, tools: [...PUBLIC_TOOLS, ...WORLD_TOOLS], play: tools });
  const requests = [];
  let handler = null;
  const srv = await listenClear((req, res) => { requests.push({ authorization: req.headers.authorization !== undefined, session: typeof req.headers['mcp-session-id'] === 'string' }); return handler(req, res); }, createPublicServer);
  const port = srv.address().port, origin = `http://127.0.0.1:${port}`;
  handler = createPublicHandler({ mcp, keys: null, anonymous, allowedHosts: ['127.0.0.1', 'localhost'], origin, now,
    limits: { anonRate: { burst: 100_000, everySecs: 0.001 }, keyRate: { burst: 100_000, everySecs: 0.001 }, anonPerDay: 1_000_000, keyPerDay: 1_000_000, ...publicLimits } });
  return { srv, port, origin, url: `${origin}${PUBLIC_PATH}`, gate, clock, requests, toolNames: mcp.tools, close: () => closeServer(srv) };
}

// ------------------------------------------------------------------ the key-free stand-in for the player's bridge
const LOOP_LISTED = Object.freeze([
  { name: 'play_status', title: 'Play: you and the world', description: 'Who you are in this world and what the operator pays today.' },
  { name: 'play_options', title: 'Play: the orders offered now', description: 'The orders you may ask for this turn. One order per turn.' },
  { name: 'play_act', title: 'Play: ask for one order', description: 'Asks for one of the offered orders by its id.', inputSchema: { type: 'object', additionalProperties: false, required: ['choice'], properties: { choice: { type: 'string' } } } },
].map(t => ({ inputSchema: { type: 'object', properties: {}, additionalProperties: false }, ...t })));
const ACTS = Object.freeze({ harvest: 'Harvest', build: 'Build', train: 'Train' });

/**
 * A `fetch` for the bot's MCP client that does what the player's local bridge does, without a key: it adds the turn
 * loop (`play_status` / `play_options` / `play_act`) to the server's tool list and turns each `play_act` into the
 * REAL public server's play tools (`get_play_relay` / `get_play_act_context`, then `submit_signed_entry` /
 * `submit_signed_village` / `submit_signed_act`) with the bot's own headers — so the session the server issued to the
 * bot is the one its caps count. Every other request goes to the server untouched. A server-side refusal comes back
 * as the bridge words it: `{did: 'act', outcome: 'not-sent', sent: false, code, why}`.
 * → the fetch; `.calls` = every play tool it asked the server for (`{tool, status, code}`).
 */
export function playShim({ worldOrigin, fetch: f = (...a) => globalThis.fetch(...a), player = PLAYER, session = SESSION }) {
  const calls = [];
  let n = 0;
  const answer = (id, o, isError = false) => new Response(JSON.stringify({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(o) }], structuredContent: o, isError } }), { status: 200, headers: { 'content-type': 'application/json' } });
  /** An HTTP-level refusal of the server (429, 401, …) handed back to the bot's client as it came. */
  class Passed { constructor(res, text) { this.response = new Response(text, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json', ...(res.headers.get('retry-after') ? { 'retry-after': res.headers.get('retry-after') } : {}) } }); } }
  class Refused { constructor(e) { this.error = e; } }

  const shim = async (url, init = {}) => {
    let msg = null;
    try { msg = JSON.parse(init.body); } catch { /* not ours */ }
    if (msg?.method === 'tools/list') {
      const res = await f(url, init), text = await res.text();
      let j = null;
      try { j = JSON.parse(text); } catch { /* passed on as it is */ }
      if (res.status === 200 && Array.isArray(j?.result?.tools)) j.result.tools = [...LOOP_LISTED, ...j.result.tools.filter(t => !/^(submit_signed_|get_play_)/.test(t.name))];
      return new Response(j ? JSON.stringify(j) : text, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json', ...(res.headers.get('retry-after') ? { 'retry-after': res.headers.get('retry-after') } : {}) } });
    }
    if (msg?.method !== 'tools/call' || !LOOP_TOOLS.includes(msg.params?.name)) return f(url, init);

    /** One play tool of the real server, with the bot's own headers. → its answer; throws Passed | Refused. */
    const server = async (tool, args = {}) => {
      const res = await f(url, { ...init, body: JSON.stringify({ jsonrpc: '2.0', id: `shim-${++n}`, method: 'tools/call', params: { name: tool, arguments: args } }) });
      const text = await res.text();
      let j = null;
      try { j = JSON.parse(text); } catch { /* answered below */ }
      const out = j?.result?.structuredContent ?? null;
      calls.push({ tool, status: res.status, code: j?.error ? 'RpcError' : j?.result?.isError ? out?.error?.code ?? 'ToolError' : null });
      if (res.status !== 200) throw new Passed(res, text);
      if (j?.error || !out) throw new Refused({ code: 'BadRequest', message: String(j?.error?.message ?? 'no answer').slice(0, 200) });
      if (j.result.isError) throw new Refused(out.error ?? { code: 'ToolError', message: 'the tool refused' });
      return out;
    };
    const own = async () => (await f(`${worldOrigin}/h/own/${player}.json`)).json();
    const offered = me => {
      if (!me.joined) return { options: [{ id: 'join', kind: 'join', order: 'Join' }], suggested: 'join' };
      if (!me.village) return { options: [{ id: `home:${HOME.p},${HOME.q},${HOME.site}`, kind: 'home', order: 'PlaceHome' }], suggested: `home:${HOME.p},${HOME.q},${HOME.site}` };
      return { suggested: 'harvest', options: [{ id: 'harvest', kind: 'harvest', order: 'Harvest' }, { id: 'build:1', kind: 'build', order: 'Build' },
        { id: 'train:1', kind: 'train', order: 'Train', ...(me.lastAct === 'Train' ? { held: 'the last recruits are still in training' } : {}) }] };
    };

    try {
      const me = await own(), blocked = me.village && me.lastActTurn === me.turn;
      if (msg.params.name === 'play_status') {
        const i = await server('get_play_info');
        return answer(msg.id, { you: { address: player, sessionAddress: session, nation: me.nation ?? PLAYER_NATION, entered: me.joined, village: me.village }, world: { cluster: 'devnet', turn: me.turn, turnSecs: TURN_SECS },
          operatorPays: i.operatorPays, server: { mode: i.server.mode, paused: i.server.paused, today: i.server.today }, notice: 'Test network (devnet): no money value.' });
      }
      const o = offered(me);
      if (msg.params.name === 'play_options') return answer(msg.id, { turn: me.turn, canActNow: !blocked, ...(blocked ? { blocked: 'one action per turn' } : {}), ...o, oneOrderPerTurn: true });
      // ---- play_act
      const choice = msg.params.arguments?.choice;
      if (typeof choice !== 'string' || !/^[A-Za-z0-9:._,-]{1,64}$/.test(choice)) return answer(msg.id, { ok: false, error: { code: 'BadRequest', message: 'choice: an id from play_options', sent: false } }, true);
      const pick = o.options.find(x => x.id === choice);
      if (!pick || pick.held) return answer(msg.id, { did: 'wait', turn: me.turn, sent: false, why: pick ? `not sent: held (${pick.held})` : 'not sent: not offered', offered: o.options.map(x => x.id) });
      if (blocked) return answer(msg.id, { did: 'blocked', turn: me.turn, sent: false, why: 'one action per turn' });
      let r;
      try {
        if (pick.kind === 'join' || pick.kind === 'home') {
          const relay = await server('get_play_relay');
          r = await server(pick.kind === 'join' ? 'submit_signed_entry' : 'submit_signed_village', { tx: lookSigned({ feePayer: relay.body.feePayer, signer: player }), lastValidBlockHeight: relay.body.lastValidBlockHeight });
        } else {
          const ctx = await server('get_play_act_context', { wallet: player });
          r = await server('submit_signed_act', { wallet: player, name: ACTS[pick.kind], subject: { ...me.village }, fields: {}, transaction_b64: lookSigned({ feePayer: ctx.body.fee_payer, signer: session }) });
        }
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        return answer(msg.id, { did: 'act', turn: me.turn, order: pick.order, outcome: 'not-sent', sent: false, code: e.error.code, why: `${e.error.code}: ${String(e.error.message).slice(0, 160)}`, ...(e.error.retryAfterSecs ? { retryAfterSecs: e.error.retryAfterSecs } : {}) });
      }
      if (r.dryRun) return answer(msg.id, { did: 'act', turn: me.turn, order: pick.order, outcome: 'refused', sent: false, code: 'McpDryRun', why: 'McpDryRun: the server checked and counted it, and forwarded nothing' });
      const landed = r.status >= 200 && r.status < 300;
      return answer(msg.id, { did: 'act', turn: me.turn, order: pick.order, outcome: landed ? 'landed' : 'refused', sent: landed, code: landed ? null : r.body?.code ?? `HTTP${r.status}`, ...(landed ? { signature: r.body.signature } : { why: `${r.body?.code ?? r.status}: ${String(r.body?.error ?? '').slice(0, 160)}` }) });
    } catch (e) {
      if (e instanceof Passed) return e.response;
      if (e instanceof Refused) return answer(msg.id, { ok: false, error: { sent: false, ...e.error } }, true);
      throw e;
    }
  };
  shim.calls = calls;
  return shim;
}

// ------------------------------------------------------------------ the whole stack
/**
 * The fixture world + the public MCP server + the shim, with one clock. `sleep` is what the bot is given between two
 * ticks: instead of waiting it moves the world one turn on (and the server's clock by the same 10 minutes).
 * `fetch`: a recording pass-through of the real fetch (`fetched`: every URL asked); `net`: netGuard().
 * → `{world, mcp, shim, fetch, fetched, net, sleep, slept, nextTurn, close}`.
 */
export async function startStack({ turn = 30, play = 'on', limits = {}, publicLimits = {}, anonymous = true } = {}) {
  const guard = netGuard();
  const fetched = [];
  const f = (url, init) => { fetched.push(String(url)); return globalThis.fetch(url, init); };
  const world = await startWorld({ turn });
  let mcp;
  try { mcp = await startPublicMcp({ world, play, limits, publicLimits, anonymous, fetch: f }); } catch (e) { await world.close(); guard.restore(); throw e; }
  const nextTurn = (n = 1) => { world.advance(n); mcp.clock.t += n * TURN_SECS * 1000; };
  const slept = [];
  const sleep = async ms => { slept.push(ms); nextTurn(); };
  let closed = false;
  return { world, mcp, shim: playShim({ worldOrigin: world.origin, fetch: f }), fetch: f, fetched, net: guard, sleep, slept, nextTurn,
    async close() { if (closed) return; closed = true; await mcp.close(); await world.close(); guard.restore(); } };
}
