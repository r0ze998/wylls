// (p1-mcp-world4-public) KEY-FREE helpers of the public play tests: a fake herald client, a scripted gateway (a `fetch`
// that answers the allow-listed routes and records every request), transactions that LOOK signed (a filled
// 64-byte slot, made of fixed bytes: nothing here is a key or a signature of anything), and a real loopback public
// server (createPublicHandler) with the play tools. No chain, no network beyond 127.0.0.1, no key.
import { compileMessage, wireTransaction } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { encode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { PublicReader, PUBLIC_TOOLS, WORLD_TOOLS } from '../src/public-tools.mjs';
import { createPublicMcp, createPublicHandler, PUBLIC_PATH } from '../src/public-mcp.mjs';
import { PlayGate, createPlay, createGatewayClient, GATEWAY_SCHEMAS } from '../src/public-play.mjs';
import { listen } from '../src/listen.mjs';

export const PROGRAM = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes';
export const SEASON_ADDRESS = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
export const RULESET = 'e9059c9307189f337b00a4b2166b72a46e1cbbf888068ed1057067546d89de70';
export const BLOCKHASH = 'Fqn5ZhFxG2qqm27oiyzaPbeFX8PkR5egY74dQyTJb7mC';
export const GATEWAY = 'http://127.0.0.1:41233';
export const HERALD = 'http://herald.test';
/** A 32-byte address made of one repeated byte (not a key: nothing can sign for it here). */
export const addr = n => encode(new Uint8Array(32).fill(n));
export const POOL = addr(7), PLAYER = addr(11), SESSION = addr(13), OTHER_PLAYER = addr(17);

/** A wire transaction with `feePayer` first (slot empty) and `signer`'s slot filled with fixed bytes. */
export function lookSigned({ feePayer = POOL, signer = PLAYER, filled = true, payerFilled = false, extra = [] } = {}) {
  const message = compileMessage({ feePayer, recentBlockhash: BLOCKHASH, instructions: [{ programId: PROGRAM,
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }, { pubkey: feePayer, isSigner: true, isWritable: true }, ...extra.map(k => ({ pubkey: k, isSigner: true, isWritable: false }))],
    data: new Uint8Array(40).fill(3) }] });
  const wire = wireTransaction(message, { ...(filled ? { [signer]: new Uint8Array(64).fill(9) } : {}), ...(payerFilled ? { [feePayer]: new Uint8Array(64).fill(5) } : {}) });
  return Buffer.from(wire).toString('base64');
}

export const worldRecord = (over = {}) => ({ programId: PROGRAM, cluster: 'devnet', season: 4n, seasonAddress: SEASON_ADDRESS, genesisTs: 1_800_000_000, bellSecs: 600, continuous: true, statusName: 'open', ...over });
/** A fake herald client (decoded answers as herald.mjs gives them); `state` is live. */
export function fakeHerald(state) {
  const maybe = (k, wrap) => async () => (state[k] === undefined ? { ok: false, code: 'NotFound', httpStatus: 404 } : { ok: true, ...wrap(state[k]) });
  return {
    pin: () => {}, season: async () => (state.down ? { ok: false, code: 'network' } : { ok: true, record: state.record, season: {} }),
    standings: maybe('standings', v => ({ standings: v })), nations: maybe('nations', v => ({ nations: v })), sieges: maybe('sieges', v => ({ sieges: v })),
    final: async () => ({ ok: false, code: 'NotFound', httpStatus: 404 }), holding: async () => ({ ok: false, code: 'NotFound', httpStatus: 404 }),
    province: async (p, q) => (state.provinces?.[`${p},${q}`] ? { ok: true, bell: 30, slot: 1n, province: state.provinces[`${p},${q}`] } : { ok: false, code: 'NotFound', httpStatus: 404 }),
    // (as herald.mjs wideRoute: a place is two canonical decimal strings; anything else is refused before any request)
    wideRoute: async ({ places }) => (!places.every(x => typeof x.p === 'string' && typeof x.q === 'string' && /^(0|-?[1-9][0-9]*)$/.test(x.p) && /^(0|-?[1-9][0-9]*)$/.test(x.q)) ? { ok: false, code: 'RoutePlaces' }
      : state.wide ? { ok: true, json: { route: places.map(x => ({ p: Number(x.p), q: Number(x.q), state: 'settled', capture: { bytes_b64: 'AAAA', keepHolder: 2 } })) } } : { ok: false, code: 'WideWorldUnavailable' }),
    overview2: async ring => (state.rings?.[ring] ? { ok: true, ring, n: state.rings[ring].length, bell: 30, provinces: state.rings[ring] } : { ok: false, code: 'NotFound', httpStatus: 404 }),
    overview: async () => ({ ok: false, code: 'NotFound', httpStatus: 404 }),
    keep: async (p, q) => (state.keeps?.[`${p},${q}`] ? { ok: true, keep: state.keeps[`${p},${q}`] } : { ok: false, code: 'NotFound', httpStatus: 404 }),
    conquestDay: async day => (state.days?.[day] ? { ok: true, day: { v: 1, day, events: state.days[day] } } : { ok: false, code: 'NotFound', httpStatus: 404 }),
    events: async after => (state.eventsDown ? { ok: false, code: 'NoIndex', httpStatus: 503 } : { ok: true, events: (state.events ?? []).filter(e => BigInt(e.seq) > BigInt(after)), next: '0', full: state.eventsFull === true }),
  };
}

export const gatewayInfo = (over = {}) => ({ schema: GATEWAY_SCHEMAS.info, cluster: 'devnet', program: PROGRAM, season: SEASON_ADDRESS, season_id: '4', ruleset_hash: RULESET,
  commands: ['Join', 'PlaceHome', 'Harvest', 'Build', 'Train', 'Muster', 'FileTicket'],
  join: { sponsored: true, route: 'POST /f/join' }, first_village: { sponsored: true, route: 'POST /f/relay' },
  actions: { sponsored: true, route: 'POST /f/devnet-play/act/sponsored', commands: ['Harvest', 'Build', 'Train', 'Muster', 'TerritoryClaim'], fee: '10000' }, ...over });

/**
 * The scripted gateway and herald raw reads as ONE `fetch`: `seen` = every request (`{method, url, path, headers, body}`);
 * `o` = its switches (info, entry / village / act: `{status, body}` answers to give, `hang`: never answer a POST, `down`).
 */
export function scriptedGateway(opts = {}) {
  const seen = [];
  const o = { info: gatewayInfo(), status: { live: [1, 1_800_018_100], provinces: 7, events: 3 }, goals: undefined, ...opts };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    seen.push({ method, url: String(url), origin: u.origin, path: u.pathname, headers: init.headers ?? {}, body });
    if (u.origin === HERALD) {
      if (u.pathname === '/h/status') return o.status ? json(200, o.status) : json(404, {});
      if (u.pathname === '/gw/f/goals/state') return o.goals === undefined ? json(404, { code: 'NotFound' }) : json(o.goalsStatus ?? 200, o.goals);
      return json(404, { code: 'NotFound' });
    }
    if (o.down) throw new TypeError('fetch failed');
    const p = u.pathname;
    if (method === 'POST' && o.hang) throw new TypeError('timeout');
    if (p === '/f/devnet-play/act/context' && body?.schema === GATEWAY_SCHEMAS.info) return json(200, o.info);
    if (p === '/f/devnet-play/act/context' && body?.schema === GATEWAY_SCHEMAS.actContext) return json(200, { wallet: body.wallet, blockhash: { hash: BLOCKHASH, last_valid_block_height: '100', context_slot: '5' }, fee_payer: POOL, fee: '10000' });
    if (p === '/f/sponsor/join') return json(200, { on: true, day: '2026-12-23', resetsAt: 1_800_100_000, available: true, requireGuest: false, acts: { on: true, available: true }, firstVillage: { on: true, available: true } });
    if (p === '/f/relay' && method === 'GET') return json(200, { feePayer: POOL, blockhash: BLOCKHASH, lastValidBlockHeight: 100, programId: PROGRAM, quota: { left: 20 } });
    if (p === '/f/join' && method === 'POST') return o.entry ? json(o.entry.status, o.entry.body) : json(200, { ok: true, signature: 'S'.repeat(88) });
    if (p === '/f/relay' && method === 'POST') return o.village ? json(o.village.status, o.village.body) : json(200, { ok: true, signature: 'V'.repeat(88) });
    if (p === '/f/devnet-play/march/sponsored') return o.march ? json(o.march.status, o.march.body) : json(200, { status: 'submitted', name: body.name, signature: 'M'.repeat(88), sponsored: true, ct_hash: '1'.repeat(64), seal_root: '2'.repeat(64) });
    if (p === '/f/devnet-play/act/sponsored') return o.act ? (o.act.html ? new Response('<html>bad gateway</html>', { status: 502 }) : json(o.act.status, o.act.body)) : json(200, { status: 'submitted', name: body.name, signature: 'A'.repeat(88), sponsored: true });
    if (p.startsWith('/f/tx/')) return json(200, { state: 'landed', slot: 9 });
    return json(404, { code: 'NotFound', error: p });
  };
  return { fetch, seen, o, posts: () => seen.filter(x => x.origin !== HERALD && x.method === 'POST' && !(x.path === '/f/devnet-play/act/context')), toGateway: () => seen.filter(x => x.origin !== HERALD) };
}

/**
 * A real loopback public server with the world and play tools over `gw.fetch`. → `{call, tool, init, clock, gate, state, close}`.
 * `init()` → a session id; `tool(name, args, {session, token, headers})`. `program`, `clock` (`{t}`, milliseconds) and
 * `herald` (a herald client): of another world than the scripted one (e2e/march-world.mjs).
 */
export async function playServer(gw, { mode = 'on', limits = {}, anonymous = true, anonymousWrites = true, halted = () => false, publicLimits = {}, keys = null, trustProxy = false, audit = null, worldTools = true, state = { record: worldRecord() }, worldUrl = null,
  program = PROGRAM, clock = { t: Date.UTC(2026, 11, 23, 6, 0, 0) }, herald = fakeHerald(state) } = {}) {
  const now = () => clock.t;
  const reader = new PublicReader({ herald, base: HERALD, fetch: gw.fetch, now, expect: { programId: program, cluster: 'devnet' } });
  const gate = mode === 'off' ? null : new PlayGate({ mode, limits, now, halted, anonymousWrites });
  const play = gate ? createPlay({ reader, gate, gateway: createGatewayClient({ base: GATEWAY, fetch: gw.fetch }), now, worldUrl }) : null;
  const mcp = createPublicMcp({ reader, tools: worldTools ? [...PUBLIC_TOOLS, ...WORLD_TOOLS] : PUBLIC_TOOLS, play });
  let handler;
  const srv = await listen((req, res) => handler(req, res));
  const origin = `http://127.0.0.1:${srv.address().port}`;
  handler = createPublicHandler({ mcp, keys, anonymous, allowedHosts: ['127.0.0.1', 'localhost'], origin, now, audit, trustProxy,
    limits: { anonRate: { burst: 10_000, everySecs: 0.001 }, keyRate: { burst: 10_000, everySecs: 0.001 }, anonPerDay: 1_000_000, keyPerDay: 1_000_000, ...publicLimits } });
  let id = 0;
  const call = async (method, params, { token, headers = {}, session } = {}) => {
    const r = await fetch(`${origin}${PUBLIC_PATH}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(session ? { 'mcp-session-id': session } : {}), ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, ...(params ? { params } : {}) }) });
    const t = await r.text();
    return { status: r.status, headers: r.headers, body: t ? JSON.parse(t) : null };
  };
  const init = async o => (await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }, o)).headers.get('mcp-session-id');
  const tool = async (name, args, o) => { const r = await call('tools/call', { name, arguments: args }, o); return { ...r, out: r.body?.result?.structuredContent ?? null, isError: r.body?.result?.isError ?? null }; };
  return { srv, origin, url: `${origin}${PUBLIC_PATH}`, clock, gate, state, call, init, tool, close: () => new Promise(r => srv.close(r)) };
}
