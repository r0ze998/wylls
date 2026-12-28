// The Frontier relay's HTTP application (contract §8.3): routes over one
// context, served on two loopback listeners, as the v9 gateway's app.mjs.
//
// * Operator listener (41030): every route; the operator routes need the
//   operator token.
// * Public listener (41033, 127.0.0.1 only): FRONTIER_PUBLIC_ROUTES; the
//   herald proxies them as `/gw/*`. Per-address rate limits (FRONTIER_IP_LIMITS);
//   loopback clients (bots) are exempt from those, never from the quotas.
//
// The client address (I-51): the TCP peer, unless the peer is the herald's
// loopback address (`heraldPeer`), whose request carries the client in the
// last X-Forwarded-For entry (the one the herald added). Nobody else's
// X-Forwarded-For is read.
//
// fix-gw-highs (audit M-2): a herald-forwarded request whose client address
// is loopback means the TLS proxy in front of the herald sent no
// X-Forwarded-For (everyone would be "loopback" and exempt). When the relay
// is told it runs behind such a proxy (`--public-proxy`, required on a
// non-localnet cluster without --dev, config.mjs), those requests are NOT
// exempt: they share one bucket (`unattributed`), counted and logged, so a
// misconfigured proxy shows up as throttling instead of switching every
// per-address limit off. Direct loopback clients (bots on the public port)
// stay exempt. Keeper A's routes also pass a global bucket and a dedupe
// cache (keeper-guard.mjs).
//
// A route is `async (ctx, req) => ({status = 200, body})` where `req` is
// `{method, url, headers, surface, ip, json()}`; it throws a RouteError to
// fail. `createFrontierHandler` returns a plain Node request handler, so it
// is testable without a socket.
import { isIP } from 'node:net';
import { toJson } from '../../client/src/bytes.mjs';
import { FrontierAddresses } from '../../client/src/frontier/addresses.mjs';
import { prizeAddresses } from '../../client/src/frontier/prize.mjs';
import { addressBucket, FundsGuard, RateLimiter, ReplayCache } from '../guards.mjs';
import { errorResponse, RouteError } from '../routes/errors.mjs';
import { BlockhashBook } from '../send.mjs';
import { ChainView } from './chain.mjs';
import { newSecret, tagOf } from './address-tags.mjs';
import { QuotaBook } from './quota.mjs';
import { forgetAddresses, JoinSponsorBook, sponsorJoinLimits } from './join-sponsor.mjs';
import { DEVNET_SPONSORED_ACT_ROUTE, DEVNET_SPONSORED_MARCH_ROUTE } from '../../../permutation-server/web/frontier/fsponsored-act.mjs';
import { signTalk as signEd25519 } from '../../client/src/talk-node.mjs';
import { keeperRoutes } from './routes/keeper.mjs';
import { KeeperGuard } from './keeper-guard.mjs';
import { operatorRoutes } from './routes/operator.mjs';
import { prizeRoutes } from './routes/prize.mjs';
import { agentRoutes } from './routes/agent.mjs';
import { relayRoutes } from './routes/relay.mjs';
import { seasonRoutes } from './routes/season.mjs';
import { residentRoutes } from './routes/residents.mjs';
import { createExpeditionPreview, EXPEDITION_MAX_REQUEST_BYTES, EXPEDITION_PREVIEW_ROUTE, EXPEDITION_TIMEOUT_MS } from './expedition-preview.mjs';
import { expeditionPreviewRoutes } from './routes/expedition-preview.mjs';
import { createExpeditionPrepare, EXPEDITION_PREPARE_ROUTE, PREPARE_MAX_REQUEST_BYTES, PREPARE_TIMEOUT_MS } from './expedition-prepare.mjs';
import { expeditionPrepareRoutes } from './routes/expedition-prepare.mjs';
import { createExpeditionDepartPrepare, EXPEDITION_DEPART_PREPARE_ROUTE, DEPART_PREPARE_MAX_REQUEST_BYTES, DEPART_PREPARE_TIMEOUT_MS } from './expedition-depart-prepare.mjs';
import { expeditionDepartPrepareRoutes } from './routes/expedition-depart-prepare.mjs';
import { createDevnetPlayAct } from './devnet-play-act.mjs';
import { fetchRpc } from './local-play-relay.mjs';
import { fallbackLogger, readFallbackRpc, rpcHealthOf } from './rpc-fallback.mjs';
import { devnetPlayRoutes, DEVNET_PLAY_PUBLIC_ROUTES, DEVNET_PLAY_IP_LIMITS } from './routes/devnet-play.mjs';
import { WORLD_GOALS_ROUTE } from './routes/world-goals.mjs';

export const FRONTIER_ROUTES = Object.freeze({ ...seasonRoutes, ...relayRoutes, ...keeperRoutes, ...operatorRoutes, ...prizeRoutes, ...agentRoutes, ...residentRoutes, ...expeditionPreviewRoutes, ...expeditionPrepareRoutes, ...expeditionDepartPrepareRoutes, ...devnetPlayRoutes });

/** What the public listener serves ('GET /f/tx/' is a prefix: /f/tx/{signature}). */
export const FRONTIER_PUBLIC_ROUTES = Object.freeze([
  'GET /f/season', 'GET /f/relay', 'GET /f/quota', 'GET /f/tx/',
  // (item25-1: whether a free Join is likely now — no counts, addresses or keys)
  'GET /f/sponsor/join',
  'POST /f/relay', 'POST /f/join', 'POST /f/reveal', 'POST /f/nudge',
  'GET /f/prize', 'GET /f/prize/ledger', 'POST /f/faucet', 'POST /f/x402/join', 'POST /f/prize/claim',
  // The agent wallet (404 AgentWalletDisabled unless --agent-wallet); the operator's reconcile is not public.
  'GET /f/agent', 'GET /f/agent/terms', 'GET /f/agent/session-terms', 'GET /f/agent/fate', 'GET /f/agent/by-owner', 'POST /f/agent/command', 'POST /f/agent/deposit', 'POST /f/agent/action', 'POST /f/agent/whoami',
  // ⑳ (provisional): the NFT choice of the first login.
  'GET /f/residents',
  // Inspection only, disabled unless the operator supplies the separate keyless CLI and deployment pins.
  EXPEDITION_PREVIEW_ROUTE,
  EXPEDITION_PREPARE_ROUTE,
  // Unsigned original-host Depart preparation: its own opt-in adapter (503 ExpeditionDepartPrepareDisabled without it); never signs or sends.
  EXPEDITION_DEPART_PREPARE_ROUTE,
  // (devnet gap P1: 404 unless the gateway runs with --devnet-play; wallet-paid, so not a funded route)
  ...DEVNET_PLAY_PUBLIC_ROUTES,
  // (pt-world-goals-devnet: the off-chain world-goals judge's answer, read only; 404 without --world-goals-file)
  WORLD_GOALS_ROUTE,
]);

/** Routes that make the relay pool pay: paused (503 OperatorLowFunds) while the pool is below its minimum. */
// (item25-actions: and the devnet page's fee-paid act)
export const FRONTIER_FUNDED_ROUTES = Object.freeze(['POST /f/relay', 'POST /f/join', 'POST /f/x402/join', 'POST /f/faucet', 'POST /f/prize/claim', 'POST /f/agent/command', 'POST /f/agent/action', 'POST /f/agent/deposit', DEVNET_SPONSORED_ACT_ROUTE, DEVNET_SPONSORED_MARCH_ROUTE]);

/** Per client address on the public listener (burst, then a steady rate; §8.3). */
export const FRONTIER_IP_LIMITS = Object.freeze({
  [EXPEDITION_PREVIEW_ROUTE]: { burst: 4, perSecond: 0.2 },
  [EXPEDITION_PREPARE_ROUTE]: { burst: 4, perSecond: 0.2 },
  [EXPEDITION_DEPART_PREPARE_ROUTE]: { burst: 4, perSecond: 0.2 },
  ...DEVNET_PLAY_IP_LIMITS,
  // (a page reads it once a minute; the answer is a file the judge rewrites at most once a read)
  [WORLD_GOALS_ROUTE]: { burst: 20, perSecond: 1 },
  'POST /f/relay': { burst: 40, perSecond: 2 },
  'POST /f/join': { burst: 10, perSecond: 0.2 },
  'GET /f/sponsor/join': { burst: 20, perSecond: 1 },
  // fix-gw-highs: a page reveals a march once (again after 60 s at most ten times) and nudges once a bell.
  'POST /f/reveal': { burst: 12, perSecond: 0.5 },
  'POST /f/nudge': { burst: 10, perSecond: 0.5 },
  'GET /f/relay': { burst: 40, perSecond: 3 },
  'GET /f/season': { burst: 20, perSecond: 2 },
  'GET /f/quota': { burst: 20, perSecond: 2 },
  'GET /f/tx/': { burst: 40, perSecond: 4 },
  // ⑳: one getProgramAccounts per call.
  'GET /f/residents': { burst: 5, perSecond: 0.2 },
  'GET /f/prize': { burst: 20, perSecond: 2 },
  'GET /f/prize/ledger': { burst: 10, perSecond: 1 },
  'POST /f/faucet': { burst: 5, perSecond: 0.1 },
  'POST /f/x402/join': { burst: 10, perSecond: 0.2 },
  'POST /f/prize/claim': { burst: 5, perSecond: 0.2 },
  'POST /f/agent/command': { burst: 20, perSecond: 0.5 },
  'POST /f/agent/deposit': { burst: 10, perSecond: 0.2 },
  'POST /f/agent/action': { burst: 40, perSecond: 2 },
  'POST /f/agent/whoami': { burst: 20, perSecond: 1 },
  'GET /f/agent': { burst: 40, perSecond: 3 },
  'GET /f/agent/terms': { burst: 20, perSecond: 2 },
  'GET /f/agent/session-terms': { burst: 20, perSecond: 2 },
  'GET /f/agent/fate': { burst: 20, perSecond: 2 },
  'GET /f/agent/by-owner': { burst: 20, perSecond: 2 },
});

export const FRONTIER_MAX_BODY_BYTES = 64 << 10;

const unmap = a => (typeof a === 'string' && a.startsWith('::ffff:') ? a.slice(7) : a);
export const isLoopback = a => { const x = unmap(String(a)); return x === '::1' || x.startsWith('127.'); };

/**
 * The client's address (I-51): the TCP peer, or — only when the peer is the
 * herald (`heraldPeer`) — the last X-Forwarded-For entry.
 */
export function clientAddress(req, { heraldPeer }) {
  const peer = req.socket?.remoteAddress ?? 'unknown';
  if (unmap(peer) !== unmap(heraldPeer)) return peer;
  const header = req.headers?.['x-forwarded-for'];
  if (header === undefined) return peer;
  const last = String(Array.isArray(header) ? header.at(-1) : header).split(',').at(-1).trim();
  return isIP(last) ? last : peer;
}

/**
 * The client's address and how it is attributed: `viaHerald` when the herald
 * forwarded it (its X-Forwarded-For), `exempt` when per-address limits do not
 * apply (a loopback client — but in strict mode only one that talks to the
 * public listener directly, not a herald-forwarded loopback address).
 */
export function clientOf(req, cfg) {
  const ip = clientAddress(req, { heraldPeer: cfg.heraldPeer });
  const peer = req.socket?.remoteAddress ?? 'unknown';
  const viaHerald = unmap(peer) === unmap(cfg.heraldPeer) && req.headers?.['x-forwarded-for'] !== undefined;
  const strict = strictClients(cfg);
  const unattributed = strict && viaHerald && isLoopback(ip);
  return { ip, viaHerald, unattributed, exempt: isLoopback(ip) && !unattributed };
}

/** Herald-forwarded loopback clients are limited (the relay runs behind a public proxy, or on a live cluster). */
export const strictClients = cfg => !!cfg.publicProxy || (cfg.cluster !== 'localnet' && !cfg.dev);

function readJson(req, limit, signal) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    const cancel = () => reject(['ExpeditionPreviewTimeout', 'ExpeditionPrepareTimeout', 'ExpeditionDepartPrepareTimeout'].includes(signal?.reason)
      ? new RouteError(504, 'request timed out', 'RequestTimeout') : new RouteError(499, 'request cancelled', 'RequestAborted'));
    const cleanup = () => signal?.removeEventListener('abort', cancel);
    if (signal?.aborted) { cancel(); return; }
    signal?.addEventListener('abort', cancel, { once: true });
    if (/^\d+$/.test(req.headers?.['content-length'] ?? '') && BigInt(req.headers['content-length']) > BigInt(limit)) {
      cleanup(); reject(new RouteError(413, 'request body too large', 'BodyTooLarge')); return;
    }
    req.on('data', c => {
      if (size > limit || signal?.aborted) return;
      size += c.length;
      if (size > limit) { cleanup(); reject(new RouteError(413, 'request body too large', 'BodyTooLarge')); return; }
      chunks.push(c);
    });
    req.on('error', error => { cleanup(); reject(error); });
    req.on('aborted', () => { cleanup(); cancel(); });
    req.on('end', () => {
      cleanup();
      const text = Buffer.concat(chunks).toString('utf8');
      try {
        const v = text ? JSON.parse(text) : {};
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
        resolve(v);
      } catch { reject(new RouteError(400, 'the request body is not a JSON object', 'InvalidJson')); }
    });
  });
}

/**
 * The routes' shared context (both listeners share its limits, caches,
 * quota book and pool).
 * @param {object} o
 * @param {object} o.cfg         loadFrontierConfig()
 * @param {object} o.connection  web3.js Connection to the chain (localnet)
 * @param {object} o.pool        PayerPool (relay)
 * @param {object} [o.keeper]    KeeperLink
 * @param {object} [o.invites]   InviteBook (gated seasons)
 * @param {object} [o.gateKey]   the join-gate Keypair (gated seasons)
 * @param {object} [o.faucetKey] the test mint's authority (prize pool, localnet)
 * @param {object} [o.store]     `{state, save()}` for quotas and used invites
 */
export function createFrontierContext({ cfg, connection, pool, keeper = null, invites = null, gateKey = null, faucetKey = null, store = { state: {}, save() {} }, now = Date.now,
  log = console.log, limiter, funds, blockhashes, expeditionPreview, expeditionPrepare, expeditionDepartPrepare, devnetPlay, joinSponsor }) {
  const addresses = new FrontierAddresses({ programId: cfg.programId, seasonId: BigInt(cfg.seasonId) });
  const sponsorBook = joinSponsor !== undefined ? joinSponsor : (lim => (lim ? new JoinSponsorBook({ limits: lim, store, now, log }) : null))(sponsorJoinLimits(cfg));
  if (!sponsorBook) forgetAddresses(store.state);
  return {
    cfg, connection, pool, keeper, invites, gateKey, faucetKey, store, log, now, addresses,
    expeditionPreview: expeditionPreview === undefined ? createExpeditionPreview({ cfg, season: addresses.season }) : expeditionPreview,
    expeditionPrepare: expeditionPrepare === undefined ? createExpeditionPrepare({ cfg, season: addresses.season }) : expeditionPrepare,
    expeditionDepartPrepare: expeditionDepartPrepare === undefined ? createExpeditionDepartPrepare({ cfg, season: addresses.season }) : expeditionDepartPrepare,
    /** The season's prize pool `{program, pool, vault, mint}`, or null (no pool configured). */
    prize: cfg.prizeProgram ? prizeAddresses({ prizeProgram: cfg.prizeProgram, gameProgram: addresses.programId, seasonId: BigInt(cfg.seasonId), mint: cfg.prizeMint, epoch: cfg.prizeEpoch ?? null }) : null,
    programId: addresses.programId,
    chain: new ChainView({ connection, addresses, now }),
    quota: new QuotaBook({ store, now }),
    /** item25-1: the operator's daily caps and per-key limits of sponsored Joins (join-sponsor.mjs), or null (no --sponsor-join). */
    joinSponsor: sponsorBook,
    limiter: limiter ??= new RateLimiter({ now }),
    /** fix-gw-highs: global buckets, dedupe and refusal counters of keeper A's public routes. */
    keeperGuard: new KeeperGuard({ limiter, now, log }),
    relayed: new ReplayCache({ now }),
    blockhashes: blockhashes ?? new BlockhashBook(connection, { now }),
    funds: funds ?? FundsGuard.forSol({ read: () => pool.refresh(connection), minSol: cfg.minPoolSol, now, log }),
    /** Devnet gap P1: the wallet-paid devnet play flow (devnet-play-act.mjs), or null (no --devnet-play). */
    // (item25-actions: with --sponsor-acts it also takes the fee-paid act — the book above and the relay pool's payers;
    //  the pool's keys stay here: the flow sees only `sign(address, message)`)
    devnetPlay: devnetPlay !== undefined ? devnetPlay : cfg.devnetPlay ? createDevnetPlayAct({ cfg, store, log, sponsor: sponsorOf(cfg, sponsorBook, pool), ...devnetPlayRpc(cfg, log) }) : null,
    /** Signatures this relay sent → {lastValidBlockHeight, kind}; the oldest forgotten past 10,000. */
    sent: boundedMap(10_000),
  };
}

/**
 * (G-2) The devnet play routes' rpc with --rpc-fallback: reads may go to the next URL on a transport failure, every
 * send — and every read that settles one (getSignatureStatuses, getLatestBlockhash, … PRIMARY_ONLY_READS) — goes to
 * cfg.rpc only. Without a fallback: nothing (createDevnetPlayAct keeps its own default, fetchRpc(cfg.rpc)).
 */
export function devnetPlayRpc(cfg, log = () => {}) {
  if (!cfg.rpcFallback?.length) return {};
  return { rpc: readFallbackRpc({ urls: [cfg.rpc, ...cfg.rpcFallback], call: fetchRpc, onFallback: fallbackLogger(log), health: rpcHealthOf(cfg, { log }) }) };
}

/** item25-actions: the fee-paid act's sponsor `{book, payers}` (devnet-play-act.mjs), or null without --sponsor-acts. */
export function sponsorOf(cfg, book, pool) {
  if (!cfg.sponsorActs || !book?.limits?.acts || !pool) return null;
  return Object.freeze({ book, payers: Object.freeze({
    draw: () => pool.draw().publicKey.toBase58(),
    has: a => pool.has(a),
    cosign: (a, message) => { const kp = pool.keypair(a); if (!kp) throw new Error('not a pool payer'); return signEd25519(message, kp); },
  }) });
}

/**
 * → what the gateway does every minute (server.mjs), also when nobody plays: the counts by address of a day that is over go,
 * from the saved file too, with the secret they were tagged with; and the request limits forget who has been quiet. The first
 * time it writes the file in any case (an older gateway's names the addresses themselves). A write that fails throws, and is
 * tried again the next time. Before the first write the copies go that a killed gateway left beside the file: they hold the
 * same secret and counts.
 */
export function everyMinute({ store, joinSponsor, quota, limiter }) {
  let onFile = null;
  return () => {
    if (onFile === null) store.dropLeftCopies?.();
    joinSponsor?.ledger();
    quota.forgetAddresses();
    limiter.prune();
    const days = `${store.state.sponsorJoin?.day} ${store.state.quotaSecret?.at}`;
    if (days === onFile) return;
    store.save();
    onFile = days;
  };
}

/** The request limits' names for addresses: tags too, of this process (their counts are in memory only, for minutes). */
const LIMITER_SECRET = newSecret();

function boundedMap(max) {
  const m = new Map();
  const set = m.set.bind(m);
  m.set = (k, v) => { set(k, v); if (m.size > max) m.delete(m.keys().next().value); return m; };
  return m;
}

/** The route for `method path` (exact, or a prefix route such as 'GET /f/tx/'), with its table key. */
function findRoute(routes, method, pathname) {
  const exact = `${method} ${pathname}`;
  if (routes[exact]) return [exact, routes[exact]];
  for (const k of Object.keys(routes)) if (k.endsWith('/') && exact.startsWith(k) && exact.length > k.length) return [k, routes[k]];
  return [exact, null];
}

/** A Node request handler over `ctx` for one listener: 'operator' (every route) or 'public'. */
export function createFrontierHandler(ctx, { surface = 'operator', routes = FRONTIER_ROUTES } = {}) {
  const pub = surface === 'public';
  const allowed = new Set(FRONTIER_PUBLIC_ROUTES);
  const funded = new Set(FRONTIER_FUNDED_ROUTES);
  return async function handle(req, res) {
    let url;
    try {
      url = new URL(req.url, 'http://relay');
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(toJson({ error: 'bad request URL', code: 'BadRequest' }));
    }
    const who = clientOf(req, ctx.cfg);
    const ip = who.ip;
    const preview = `${req.method} ${url.pathname}` === EXPEDITION_PREVIEW_ROUTE;
    const prepare = `${req.method} ${url.pathname}` === EXPEDITION_PREPARE_ROUTE;
    const departPrepare = `${req.method} ${url.pathname}` === EXPEDITION_DEPART_PREPARE_ROUTE;
    const bounded = preview || prepare || departPrepare;
    const controller = bounded ? new AbortController() : null;
    const abort = () => controller?.abort();
    const disconnect = () => { if (!res.writableEnded) abort(); };
    if (bounded) { req.once('aborted', abort); res.once('close', disconnect); }
    const deadline = bounded ? setTimeout(() => controller.abort(departPrepare ? 'ExpeditionDepartPrepareTimeout' : prepare ? 'ExpeditionPrepareTimeout' : 'ExpeditionPreviewTimeout'), departPrepare ? DEPART_PREPARE_TIMEOUT_MS : prepare ? PREPARE_TIMEOUT_MS : EXPEDITION_TIMEOUT_MS) : null;
    let body;
    const request = { method: req.method, url, headers: req.headers, surface, ip, signal: controller?.signal,
      json: () => (body ??= readJson(req, departPrepare ? DEPART_PREPARE_MAX_REQUEST_BYTES : prepare ? PREPARE_MAX_REQUEST_BYTES : preview ? EXPEDITION_MAX_REQUEST_BYTES : FRONTIER_MAX_BODY_BYTES, controller?.signal)) };
    let out;
    try {
      const [key, route] = findRoute(routes, req.method, url.pathname);
      if (!route || (pub && !allowed.has(key))) throw new RouteError(404, 'not found', 'NotFound');
      if (pub && who.unattributed) ctx.keeperGuard.count('unattributed_client', true);
      if (pub && FRONTIER_IP_LIMITS[key] && !who.exempt) {
        try {
          ctx.limiter.check(`f-ip:${key}:${who.unattributed ? 'unattributed' : tagOf(LIMITER_SECRET, addressBucket(ip))}`, FRONTIER_IP_LIMITS[key]);
        } catch (e) {
          if (key === 'POST /f/reveal' || key === 'POST /f/nudge') ctx.keeperGuard.count(`${key.split('/').at(-1)}_limited_ip`, true);
          throw e;
        }
      }
      if (funded.has(key)) await ctx.funds.check();
      out = await route(ctx, request);
    } catch (e) {
      const r = errorResponse(e);
      if (r.log) ctx.log(`${req.method} ${url.pathname}: ${e.message}`);
      out = r;
    } finally {
      if (bounded) { clearTimeout(deadline); req.off('aborted', abort); res.off('close', disconnect); }
    }
    if (bounded && (res.destroyed || req.aborted)) return;
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(pub ? { 'X-Content-Type-Options': 'nosniff' } : {}), ...(out.headers ?? {}) };
    res.writeHead(out.status ?? 200, headers);
    res.end(toJson(out.body));
  };
}

/** Both listeners' handlers over one context: `{ctx, operator, public}`. */
export function createFrontierApps(o) {
  const ctx = createFrontierContext(o);
  return { ctx, operator: createFrontierHandler(ctx), public: createFrontierHandler(ctx, { surface: 'public' }) };
}
