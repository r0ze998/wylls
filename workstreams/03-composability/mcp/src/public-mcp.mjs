// (2026-11-20, ③ public exposure) The PUBLIC read-only MCP endpoint: `POST /public/mcp`, Streamable HTTP (one JSON-RPC
// message, a JSON answer), tools = src/public-tools.mjs only. A separate server process (bin/wylls-mcp-public.mjs)
// from the owner server: it has no authorization server, no store, no relay, no capability and no write path, so
// exposing it can never expose an owner's authority. Off unless started; loopback-only unless the operator opts in
// (bin/public-settings.mjs, the same rule as the owner server).
//
// Order of checks for every request (each refusal happens before anything later runs):
//   1. Host allow-list (DNS rebinding) → 403          (src/exposure.mjs, as the owner server)
//   2. Origin allow-list (browser pages) → 403
//   3. who: a public API key (`Authorization: Bearer wylls_pk_…`, src/api-keys.mjs) or, only when the operator allowed
//      it, an anonymous caller keyed by its address; anything else → 401. An owner-link token (or any other bearer) is
//      refused: it was issued for another resource (MCP authorization, token audience / no token passthrough).
//   4. the caller's bucket (burst) → 429. A caller without a key counts by its address, and an IPv6 one also by the /48
//      around it (`anonWideFactor` times as large). An address the operator listed as SHARED (src/shared-ranges.mjs: a hosted
//      AI connector, whose one address is many people) gets the larger `sharedRate` / `sharedPerDay`, and each of its
//      sessions the allowance of one anonymous caller
//   5. the global bucket (protects the herald; spent only by a caller steps 3 and 4 let in, so neither a keyless
//      flood nor one key over its own rate can starve key holders; security audit M-5) → 429. Callers without a key leave
//      the last quarter of it to key holders (2026-12-25)
//      4 and 5 let the three messages of a CONNECTION pass on a small allowance of its own (`connectRate`, `connectAllRate`):
//      a client that is refused one of them has no tools for as long as it runs, however short the wait would have been
//   6. the body (≤ 16 KB, one message, no batch) → JSON-RPC errors; a larger one → 413, and its connection ends with it
//   7. tools/call: the tool exists and the key may call it (the key's `tools` list) → -32602; the caller holds the
//      tool's scopes → 403 insufficient_scope with a `WWW-Authenticate … scope=` challenge (MCP 2025-11-25 step-up);
//      the tool's extra cost against the bucket and the daily quota → 429; the arguments → -32602.
// Then the tool runs: one public herald GET. Its answer is plain JSON, ≤ MAX_RESULT_BYTES.
//
// (2026-12-23, p1-mcp-world4-public) With the operator's WYLLS_MCP_PUBLIC_PLAY=dry-run|on the server also lists the PLAY
// tools of src/public-play.mjs: typed forwards of transactions the PLAYER's own key already signed to the gateway's
// sponsored routes, behind that module's gate (sessions, rates, day caps, halt file). The server still holds no key and
// signs nothing. Unset / off: no play tool exists, and everything above is exactly as before (read-only).
import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { PROTOCOL_VERSIONS } from './protocol.mjs';
import { toolNamed, unknownToolText } from './dispatch.mjs';
import { PUBLIC_TOOLS, publicInstructions, PUBLIC_NOTICE, MAX_RESULT_BYTES, PublicError, argsError } from './public-tools.mjs';
import { PUBLIC_SCOPE, TOKEN } from './api-keys.mjs';
import { hostChecker, originChecker } from './exposure.mjs';
import { audited, clientAddress, clientBucket } from './audit.mjs';
import { TokenBuckets, DailyQuota, wideNetwork } from './rate-limit.mjs';

export const PUBLIC_PATH = '/public/mcp';
// (v1-devnet-notice) `description`: the MCP 2025-11-25 Implementation field; older clients ignore it, the instructions say it too
export const PUBLIC_SERVER_INFO = Object.freeze({ name: 'wylls-mcp-public', title: 'Wylls public world data (read-only)', version: '0.1.0', description: PUBLIC_NOTICE });
export const PUBLIC_PLAY_TITLE = 'Wylls public world data and sponsored play (test network)';
const MAX_BODY = 16 * 1024;
/** What a limited caller is told, by the reason of the refusal. An AI reads this sentence; the `Retry-After` header stays with its client. */
const LIMITED = {
  rate: secs => `rate limited: wait ${secs} s, then ask again`,
  global: secs => `the server is busy: wait ${secs} s, then ask again`,
  quota: () => 'daily quota used up: the next day starts at 00:00 UTC',
};
/** How long the rest of a body that is too large is still read, and thrown away, once its answer is written. */
const REST_MS = 2_000;
/** The messages of a connection; none of them reaches the herald. (Claude Code 2.1.333, refused here with a 429, went on without any tool.) */
const CONNECTING = new Set(['initialize', 'notifications/initialized', 'tools/list']);
/** How many requests that are over an allowance have their body read at the same time (somebody could send it very slowly): in all, of one
 *  caller, of one listed shared address. */
const LOOKS = { all: 256, caller: 8, shared: 64 };
export const PUBLIC_DEFAULTS = Object.freeze({
  keyRate: { burst: 30, everySecs: 1 }, keyPerDay: 5_000,
  anonRate: { burst: 10, everySecs: 3 }, anonPerDay: 500, anonWideFactor: 3,
  // per listed shared address (src/shared-ranges.mjs); each of its sessions has anonRate and anonPerDay
  sharedRate: { burst: 60, everySecs: 0.1 }, sharedPerDay: 50_000,
  globalRate: { burst: 200, everySecs: 0.02 },
  // connecting while the allowances above are used up: per key, address or IPv6 /48 (five clients at once), and for everybody
  connectRate: { burst: 15, everySecs: 2 }, connectAllRate: { burst: 150, everySecs: 0.05 },
  // (2026-12-26) a caller without a key that has used more than half of this leaves a quarter of the server's bucket to the
  // others. Half, not all: one that asks without pause never gets back there, so a crowd does not get through in waves
  lightRate: { burst: 80, everySecs: 20 },
});

const text = o => [{ type: 'text', text: JSON.stringify(o) }];
const ok = o => ({ content: text(o), structuredContent: o, isError: false });
/** The way on from an answer that is too large: fewer rows (a tenth less than would just fit: they are not all of one length), or the short form. */
const askForLess = (tool, args, out, bytes) => (tool.inputSchema?.properties?.limit && Array.isArray(out.events) ? `; ask for fewer: "limit" ${Math.max(1, Math.floor(out.events.length * 0.9 * MAX_RESULT_BYTES / bytes))} or less`
  : args.detail === 'full' ? '; ask without "detail": "full"' : '');
const fail = (code, message, extra = {}) => { const e = { ok: false, error: { code, message, ...extra } }; return { content: text(e), structuredContent: e, isError: true }; };

/**
 * The JSON-RPC side (transport-free). `principal` = {kind: 'key'|'anonymous', id?, scopes, tools: null | string[]}.
 * `charge(principal, tool)` spends the tool's extra cost and the daily quota: null, or a refusal {status, reason, retryAfterSecs}.
 */
export function createPublicMcp({ reader, tools: readTools = PUBLIC_TOOLS, play = null, log = () => {} }) {
  // (p1-mcp-world4-public) `play`: src/public-play.mjs createPlay(...) when the operator turned the play tools on
  // (dry-run or on); null = the read tools only, exactly as before. A play tool runs with the request's context.
  const playNames = new Set(play ? play.tools.map(t => t.name) : []);
  const tools = play ? [...readTools, ...play.tools] : readTools;
  const byName = Object.fromEntries(tools.map(t => [t.name, t]));
  const listedFor = p => tools.filter(t => !p.tools || p.tools.includes(t.name)).map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }));
  const runners = Object.fromEntries(tools.map(t => [t.name, playNames.has(t.name) ? (args, ctx) => play.runners[t.name](args, ctx)
    // (2026-12-25, launch) every world answer says how old it is (`asOf`): added here, the reader's own methods stay as they are
    : async args => { const out = await reader[t.name](args); return typeof reader.dated === 'function' ? reader.dated(t.name, out) : out; }]));
  const serverInfo = play ? { ...PUBLIC_SERVER_INFO, title: PUBLIC_PLAY_TITLE } : PUBLIC_SERVER_INFO;
  const instructions = publicInstructions({ world: readTools.some(t => t.name === 'get_world_guide'), play: play?.instructions ?? null });

  /** @returns {Promise<{rpc: object|null, challenge?: {scopes: string[]}, refusal?: object}>} */
  async function handle(msg, principal, { charge = () => null, ctx = {} } = {}) {
    const badId = msg !== null && typeof msg === 'object' && msg.id !== undefined && typeof msg.id !== 'string' && !Number.isInteger(msg.id);
    if (badId) return { rpc: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request: id must be a string or an integer' } } };
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return { rpc: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request' } } };
    const notification = msg.id === undefined;
    const reply = result => ({ rpc: notification ? null : { jsonrpc: '2.0', id: msg.id, result } });
    const error = (code, message) => ({ rpc: notification ? null : { jsonrpc: '2.0', id: msg.id, error: { code, message } } });
    switch (msg.method) {
      case 'initialize': {
        const p = msg.params;
        const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
        if (!isObj(p) || typeof p.protocolVersion !== 'string' || !isObj(p.capabilities) || !isObj(p.clientInfo)) return error(-32602, 'invalid params: initialize needs protocolVersion, capabilities and clientInfo');
        return reply({ protocolVersion: PROTOCOL_VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : PROTOCOL_VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo, instructions });
      }
      case 'notifications/initialized': case 'notifications/cancelled': return { rpc: null };
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: listedFor(principal) });
      case 'tools/call': {
        const name = msg.params?.name;
        const run = toolNamed(runners, name);
        // a tool outside the key's own list is unknown to this caller, exactly as one that does not exist
        if (!run || (principal.tools && !principal.tools.includes(name))) return error(-32602, unknownToolText(name));
        const tool = byName[name];
        const missing = tool.scopes.filter(s => !principal.scopes.includes(s));
        if (missing.length) return { ...error(-32001, `insufficient scope: ${tool.scopes.join(' ')}`), challenge: { scopes: tool.scopes } };
        const bad = (playNames.has(name) ? play.argsError : argsError)(tool, msg.params?.arguments);
        if (bad) return error(-32602, `invalid arguments: ${bad}`);
        const refusal = charge(principal, tool);
        if (refusal) return { ...error(-32000, LIMITED[refusal.reason](refusal.retryAfterSecs)), refusal };
        let out;
        try { out = await run(msg.params?.arguments ?? {}, { ...ctx, principal }); } catch (e) {
          if (e instanceof PublicError) return { ...reply(fail(e.code, e.message, e.extra)), outcome: e.code, full: play?.counted(name, null, e) === true };
          log(`public-mcp: ${name} threw ${String(e?.message ?? e).slice(0, 120)}`);
          // (a write that failed here may have left before it did)
          return { ...reply(fail('InternalError', 'internal error', play?.writes(name) ? { sent: null } : {})), outcome: 'InternalError' };
        }
        const r = ok(out), bytes = Buffer.byteLength(JSON.stringify(r));
        if (bytes > MAX_RESULT_BYTES) return { ...reply(fail('ResultTooLarge', `the answer is over ${MAX_RESULT_BYTES} bytes, and it is not cut${askForLess(tool, msg.params?.arguments ?? {}, out, bytes)}`)), outcome: 'ResultTooLarge' };
        return { ...reply(r), outcome: 'ok', full: play?.counted(name, out) === true };
      }
      default: return error(-32601, `method not found: ${msg.method.slice(0, 40)}`);
    }
  }

  return { handle, tools: tools.map(t => t.name), play };
}

/**
 * The HTTP handler of the public endpoint.
 * @param {object} o
 * @param {object} o.mcp            createPublicMcp(...)
 * @param {KeyRing|null} o.keys     the public API keys (null: no key is accepted)
 * @param {boolean} [o.anonymous]   accept callers without a key (keyed by address; stricter limits)
 * @param {string[]|null} o.allowedHosts  Host names (bin/public-settings.mjs); null = not checked (tests only)
 * @param {(ip: string) => boolean} [o.shared]  is this address one that many people share (src/shared-ranges.mjs)
 * @param {string[]} [o.origins]    browser Origins allowed besides the server's own `origin`
 */
export function createPublicHandler({ mcp, keys = null, anonymous = false, allowedHosts = null, origin = null, origins = [], now = Date.now, log = () => {},
  limits = {}, audit = null, trustProxy = false, shared = () => false }) {
  const L = { ...PUBLIC_DEFAULTS, ...limits };
  const hostOk = hostChecker(allowedHosts);
  const originOk = originChecker(new Set([...(origin ? [origin] : []), ...origins]));
  const global = new TokenBuckets({ ...L.globalRate, now, maxKeys: 1 });
  const keyBuckets = new TokenBuckets({ ...L.keyRate, now });
  const perKeyBuckets = new Map(); // keys with their own `rate`
  // callers without a key: per address, per IPv6 /48, per listed shared address, per session of one
  const anonBuckets = new TokenBuckets({ ...L.anonRate, now });
  const wideBuckets = new TokenBuckets({ burst: L.anonRate.burst * L.anonWideFactor, everySecs: L.anonRate.everySecs / L.anonWideFactor, now });
  const sharedBuckets = new TokenBuckets({ ...L.sharedRate, now });
  const sharedSessions = new TokenBuckets({ ...L.anonRate, now });
  // connecting: a listed shared address, which is many people, has four times the burst and ten times the rate
  const connects = new TokenBuckets({ ...L.connectRate, now }), allConnects = new TokenBuckets({ ...L.connectAllRate, now, maxKeys: 1 });
  const sharedConnects = new TokenBuckets({ burst: L.connectRate.burst * 4, everySecs: L.connectRate.everySecs / 10, now });
  // (audit L-10) two tables: a crowd of addresses cannot push a key's count out of the other one
  const keyQuota = new DailyQuota({ perDay: L.keyPerDay, now }), anonQuota = new DailyQuota({ perDay: L.anonPerDay, now });
  const forKeys = keys ? Math.floor(L.globalRate.burst / 4) : 0, forLight = Math.floor(L.globalRate.burst / 4);
  const light = new TokenBuckets({ ...L.lightRate, now });
  const challenge = (error, extra = '') => `Bearer realm="wylls-public"${error ? `, error="${error}"` : ''}${extra}`;
  const send = (res, status, obj, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
    res.end(obj === null ? '' : JSON.stringify(obj));
  };
  const note = (req, o) => { if (req.wyllsAudit) Object.assign(req.wyllsAudit, o); };
  const ended = new WeakSet(); // the connections that `sendLast` ends
  /**
   * `send`, to a request whose body is not read to its end. Its connection ends with this answer: the next request on it would wait
   * behind the rest, and be told 408. The answer goes first and whole; then the rest flows away for a moment (`body` keeps nothing of it),
   * because a connection that is closed with something unread is reset, and its caller, who may still be writing, loses the answer.
   */
  async function sendLast(req, res, status, obj, headers = {}) {
    const text = JSON.stringify(obj), bytes = Buffer.byteLength(text);
    ended.add(req.socket);
    note(req, { bytes });
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers, 'content-length': bytes, connection: 'close' });
    res.write(text);
    // (`close`: the body has come to its end, or its caller has hung up)
    await new Promise(r => { const over = setTimeout(r, REST_MS); req.once('close', () => { clearTimeout(over); r(); }); });
    res.end();
  }
  const keyBucket = p => {
    if (!p.rate) return keyBuckets;
    let b = perKeyBuckets.get(p.id);
    if (!b || b.burst !== p.rate.burst || b.everySecs !== p.rate.everySecs) { b = new TokenBuckets({ ...p.rate, now, maxKeys: 1 }); perKeyBuckets.set(p.id, b); }
    return b;
  };
  /** Every allowance a caller spends from, the narrowest first (one it is over spends nothing of a wider one). */
  const allowances = p => {
    if (p.kind !== 'anonymous') return [{ bucket: keyBucket(p), quota: keyQuota, key: `k:${p.id}`, perDay: p.perDay ?? L.keyPerDay }];
    if (p.shared) {
      return [...(p.session ? [{ bucket: sharedSessions, quota: anonQuota, key: `s:${p.addr}:${p.session}`, perDay: L.anonPerDay }] : []),
        { bucket: sharedBuckets, quota: anonQuota, key: `a:${p.addr}`, perDay: L.sharedPerDay }];
    }
    const net = wideNetwork(p.addr);
    return [{ bucket: anonBuckets, quota: anonQuota, key: `a:${p.addr}`, perDay: L.anonPerDay },
      ...(net === p.addr ? [] : [{ bucket: wideBuckets, quota: anonQuota, key: `n:${net}`, perDay: L.anonPerDay * L.anonWideFactor }])];
  };
  const spend = (p, cost) => { for (const a of allowances(p)) { const r = a.bucket.take(a.key, cost); if (!r.ok) return r; } return { ok: true }; };
  /** The seconds until `cost` can be spent at once from every allowance (at least 1: something was refused just now). */
  const waitFor = (p, cost) => Math.max(1, ...allowances(p).map(a => a.bucket.wait(a.key, cost)));
  /** The connection allowances of a caller, `{bucket, key, most}`, the narrowest first; `most`: how many bodies of it are read at once. */
  const connecting = p => {
    if (p.kind !== 'anonymous') return [{ bucket: connects, key: `k:${p.id}`, most: LOOKS.caller }];
    if (!p.shared) return [{ bucket: connects, key: `n:${wideNetwork(p.addr)}`, most: LOOKS.caller }];
    return [...(p.session ? [{ bucket: connects, key: `s:${p.addr}:${p.session}`, most: LOOKS.caller }] : []), { bucket: sharedConnects, key: `a:${p.addr}`, most: LOOKS.shared }];
  };
  let looking = 0;
  const lookingAt = new Map(); // allowance key → bodies being read now
  /** The body of a request that is over, while there is room to connect; else null. */
  async function look(req, mine) {
    if (looking >= LOOKS.all || allConnects.wait('all') || mine.some(a => a.bucket.wait(a.key) || (lookingAt.get(a.key) ?? 0) >= a.most)) return null;
    const count = d => { looking += d; for (const { key } of mine) { const n = (lookingAt.get(key) ?? 0) + d; if (n) lookingAt.set(key, n); else lookingAt.delete(key); } };
    count(1);
    try { return await body(req); } catch { return null; } finally { count(-1); }
  }
  const spendDay = (p, cost) => { for (const a of allowances(p)) { const r = a.quota.take(a.key, cost, a.perDay); if (!r.ok) return r; } return { ok: true }; };

  // (only from a listed shared address, whose requests the provider's own client writes; elsewhere a caller could make up ids)
  const sessionOf = req => { const s = req.headers['mcp-session-id']; return typeof s === 'string' && /^[0-9a-f]{32}$/.test(s) ? s : null; };

  function who(req) {
    const h = req.headers.authorization;
    if (h === undefined) return anonymous ? { principal: { kind: 'anonymous', addr: clientBucket(req, trustProxy), ...(shared(clientAddress(req, trustProxy)) ? { shared: true, session: sessionOf(req) } : {}), scopes: [PUBLIC_SCOPE], tools: null } } : { error: null, message: 'a Wylls public key is required (Authorization: Bearer wylls_pk_…)' };
    const m = /^Bearer (\S{1,300})$/.exec(String(h));
    if (!m) return { error: 'invalid_request', message: 'Authorization: Bearer <key> expected' };
    if (!TOKEN.test(m[1])) return { error: 'invalid_token', message: 'not a Wylls public key: this endpoint accepts no other token (an owner connection belongs to the owner server)' };
    if (!keys) return { error: 'invalid_token', message: 'this server accepts no keys' };
    const v = keys.verify(m[1]);
    if (v.error) return { error: v.error, message: v.message };
    return { principal: { kind: 'key', id: v.key.id, scopes: [...v.key.scopes], tools: v.key.tools, rate: v.key.rate, perDay: v.key.perDay } };
  }

  /**
   * `{msg}`, or why there is none: `{parse}` no JSON, `{gone}` nobody is there any more, `{rest}` too large (`sendLast`): from there on
   * every piece is dropped as it comes. One buffer for all of it, and nothing for each piece: a body may come in pieces of one byte, and
   * each piece that is kept costs about two hundred.
   */
  const body = req => new Promise(done => {
    let whole = Buffer.allocUnsafe(MAX_BODY), n = 0;
    req.on('data', c => {
      if (whole === null) return;
      if (n + c.length <= MAX_BODY) n += c.copy(whole, n);
      else { whole = null; done({ rest: true }); }
    });
    req.on('end', () => { if (whole !== null) try { done({ msg: JSON.parse(whole.toString('utf8', 0, n)) }); } catch { done({ parse: true }); } });
    req.on('error', () => { /* `close` comes behind it */ });
    req.on('close', () => done({ gone: true }));   // (behind `end` it says nothing new)
  });

  async function handler(req, res) {
    // Behind an answer that ends the connection nothing is carried out any more (RFC 9112, 9.6): its caller would never hear of it. It
    // never hears this answer either; but Node reads no further while enough answers wait, and without one such requests pile up in memory.
    if (ended.has(req.socket)) { note(req, { outcome: 'AfterClose' }); return send(res, 400, null); }
    let url;
    try { url = new URL(req.url, 'http://public.invalid'); } catch { return send(res, 400, { error: 'invalid_request' }); }
    try {
      if (!hostOk(req)) return send(res, 403, { error: 'forbidden', error_description: 'host not allowed' });
      if (!originOk(req)) return send(res, 403, { error: 'forbidden', error_description: 'origin not allowed' });
      if (url.pathname !== PUBLIC_PATH) return send(res, 404, { error: 'not_found' });
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); return res.end(); }
      const w = who(req);
      if (!w.principal) {
        note(req, { outcome: 'Unauthenticated' });
        return send(res, 401, { jsonrpc: '2.0', id: null, error: { code: -32001, message: w.message } }, { 'www-authenticate': challenge(w.error) });
      }
      const p = w.principal;
      note(req, { who: { kind: p.kind, ...(p.kind === 'key' ? { id: p.id } : {}) }, ...(p.session ? { part: p.session } : {}) });
      // (2026-11-20, verify-pr114) The global bucket is spent by authenticated (or allowed anonymous) callers only:
      // charged before `who`, a keyless flood of 401s emptied it and every key holder got 429 (only a tool call
      // reaches the herald, and an unauthenticated request never does).
      // (security-audit) The caller's own bucket first: a request it refuses spends no global token, so one key (or
      // address) flooding past its own rate can no longer empty the global bucket and lock every other key out.
      const b = spend(p, 1);
      // (a listed shared address is many people, and has an end of its own)
      const net = p.kind === 'anonymous' && !p.shared ? wideNetwork(p.addr) : null;
      const heavy = net !== null && light.left(net) <= L.lightRate.burst / 2;
      if (b.ok && net !== null) light.take(net);
      const leave = p.kind !== 'anonymous' ? 0 : forKeys + (heavy ? forLight : 0);
      const reserved = b.ok && leave ? global.wait('all', leave + 1) : 0;
      const g = !b.ok ? null : reserved ? { ok: false, retryAfterSecs: reserved } : global.take('all', 1);
      const over = !b.ok ? { reason: 'rate', secs: b.retryAfterSecs } : !g.ok ? { reason: 'global', secs: g.retryAfterSecs } : null;
      let r = null;
      if (over) {
        // (the body is read only while there is room to connect; every other message of a caller that is over stays refused)
        const mine = connecting(p);
        r = await look(req, mine);
        if (!(CONNECTING.has(r?.msg?.method) && mine.every(a => a.bucket.take(a.key).ok) && allConnects.take('all').ok)) {
          note(req, { outcome: over.reason === 'rate' ? 'RateLimited' : 'GlobalLimit' });
          const says = [429, { jsonrpc: '2.0', id: null, error: { code: -32000, message: LIMITED[over.reason](over.secs), data: { reason: over.reason } } }, { 'retry-after': String(over.secs) }];
          return r?.rest ? await sendLast(req, res, ...says) : send(res, ...says);
        }
      }
      const v = req.headers['mcp-protocol-version'];
      if (v && !PROTOCOL_VERSIONS.includes(v)) return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: `unsupported MCP-Protocol-Version ${String(v).slice(0, 20)}` } });
      r ??= await body(req);
      // (the caller hung up, or its time was over: its audit line says so; there is nobody to answer and nothing for the log)
      if (r.gone) { note(req, { outcome: 'ClientGone' }); return send(res, 400, null); }
      if (r.rest) return await sendLast(req, res, 413, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'the request body is too large' } });
      if (r.parse) return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error: the body is not JSON' } });
      const msg = r.msg;
      if (!msg || typeof msg !== 'object') return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'a JSON-RPC message is required' } });
      if (Array.isArray(msg)) return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'batches are not supported' } });
      note(req, { rpc: typeof msg.method === 'string' ? msg.method : undefined, tool: msg.method === 'tools/call' && msg.params?.name !== undefined ? (mcp.tools.includes(msg.params.name) ? msg.params.name : '(unknown)') : undefined });
      // the tool's cost beyond the 1 already spent, and the daily quota (the whole cost)
      const charge = (pr, tool) => {
        // (the 1 is gone when the rest is refused, and the next try needs the whole cost again: the wait is for all of it. For
        //  the rest alone, a caller that waited as told was refused each time, for as long as it kept trying)
        if (tool.cost > 1 && !spend(pr, tool.cost - 1).ok) return { status: 429, reason: 'rate', retryAfterSecs: waitFor(pr, tool.cost) };
        const q = spendDay(pr, tool.cost);
        return q.ok ? null : { status: 429, reason: 'quota', retryAfterSecs: q.retryAfterSecs, resetAt: q.resetAt };
      };
      // (p1-mcp-world4-public) the play tools' context: the session this server issued, the caller's limit bucket, and its
      // address for the gateway's own per-network sponsor limits (X-Forwarded-For; only an IP address is ever forwarded)
      const sid = req.headers['mcp-session-id'];
      const from = clientAddress(req, trustProxy);
      const ctx = { sessionId: typeof sid === 'string' ? sid : null, addr: clientBucket(req, trustProxy), forward: isIP(from) ? from : null };
      const out = await mcp.handle(msg, p, { charge, ctx });
      if (out.challenge) {
        note(req, { outcome: 'InsufficientScope' });
        return send(res, 403, out.rpc, { 'www-authenticate': challenge('insufficient_scope', `, scope="${out.challenge.scopes.join(' ')}"`) });
      }
      if (out.refusal) {
        note(req, { outcome: out.refusal.reason === 'quota' ? 'QuotaExceeded' : 'RateLimited' });
        const rpc = out.rpc && { ...out.rpc, error: { ...out.rpc.error, data: { reason: out.refusal.reason, ...(out.refusal.resetAt ? { resetAt: out.refusal.resetAt } : {}) } } };
        return send(res, out.refusal.status, rpc, { 'retry-after': String(out.refusal.retryAfterSecs) });
      }
      note(req, { ...(out.full ? { full: true } : {}), outcome: out.outcome ?? (out.rpc?.error ? `rpc${-out.rpc.error.code}` : 'ok') });
      if (out.rpc === null) { res.writeHead(202); return res.end(); }
      const headers = msg.method === 'initialize' && out.rpc.result !== undefined ? { 'mcp-session-id': mcp.play ? mcp.play.gate.open(clientBucket(req, trustProxy)) : randomBytes(16).toString('hex') } : {};
      return send(res, 200, out.rpc, headers);
    } catch (e) {
      log(`public-mcp: ${req.method} ${url.pathname} failed: ${String(e?.message ?? e).slice(0, 200)}`);
      return send(res, 500, { error: 'server_error' });
    }
  }

  /**
   * `handler`; what an early answer leaves unread of its request's body flows away. (Node keeps it for as long as that answer waits behind
   * another one. A listener makes it flow, as `resume()` does, and costs less: without one, each piece goes through Node's buffer first.)
   */
  async function answer(req, res) { try { return await handler(req, res); } finally { req.on?.('data', () => {}); } }

  return audited(answer, audit, { addressOf: req => clientAddress(req, trustProxy), now, paths: [PUBLIC_PATH] });
}
