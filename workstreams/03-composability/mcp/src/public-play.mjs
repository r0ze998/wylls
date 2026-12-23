// (2026-12-23, p1-mcp-world4-public, Phase 1 pillar 1) The PLAY tools of the public MCP server: how an external AI agent
// joins and plays a devnet world (World 4) through the operator's SPONSORED boundary, without this server ever holding,
// seeing or making a key.
//
// What a play tool is: a narrow, typed FORWARD of one request to one allow-listed route of the world's gateway (the
// relay's public listener, permutation-gateway/src/frontier/routes/relay.mjs and routes/devnet-play.mjs):
//
//   get_play_info          POST /f/devnet-play/act/context {info}   + GET /f/sponsor/join     what the operator pays today
//   get_play_relay         GET  /f/relay                                                      a pool fee payer + blockhash
//   get_play_act_context   POST /f/devnet-play/act/context {sponsored context, wallet}        fee payer + blockhash of one act
//   get_play_transaction   GET  /f/tx/{signature}                                             the chain's word on a send
//   submit_signed_entry    POST /f/join       a Join the PLAYER's own key signed              --sponsor-join
//   submit_signed_village  POST /f/relay      the first village the PLAYER's own key signed   --sponsor-first-village
//   submit_signed_act      POST /f/devnet-play/act/sponsored   an act the PLAYER's session key signed   --sponsor-acts
//
// The three `submit_signed_*` tools carry a transaction that the player's own key already signed on the player's own
// machine (bin/wylls-mcp-play.mjs, or any client that builds the same bytes). This server adds nothing to it and signs
// nothing: the gateway checks the shape, the player's signature, the replay barrier and the operator's daily caps
// (join-sponsor.mjs), and only then co-signs with a pool payer. A key of this server does not exist; `NEVER_DELEGATED`
// (Join, PlaceHome, FileTicket, …) still holds — nothing is delegated, the player signs.
//
// What this module adds IN FRONT of the gateway's own caps (PlayGate, pure: the clock and the halt check are injected):
//   mode            off (default: no play tool is listed or callable) | dry-run (everything is checked and counted, nothing
//                   is forwarded) | on
//   halt            a file the operator touches: every write answers WritesPaused until it is removed (no restart)
//   sessions        a write needs the Mcp-Session-Id this server issued at `initialize`; a session writes for ONE player
//                   address, at most `sessionWrites` accepted writes and `sessionAttempts` tries, for `sessionTtlSecs`
//                   (idle `sessionIdleSecs`); at most `sessionsPerAddress` writing sessions per client address and
//                   `maxSessions` in all
//   rates           per session, per client address and the whole server (token buckets; never given back)
//   day caps        per client address and the whole server, writes and entries (Joins) apart; given back only when the
//                   gateway answered a refusal before it sent anything
//   input           closed schemas; a transaction is ≤ 1,232 bytes of base64, parses as a legacy transaction, is signed by
//                   more than its fee payer, and (acts) the declared player is not its fee payer
//   world           the gateway must serve the same program / cluster / world id as the herald this server is pinned to
// Every refusal here happens before anything reaches the gateway, and says so (`sent: false`).
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { parseTransaction, PACKET_BYTES } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { PUBLIC_SCOPE } from './api-keys.mjs';
import { PublicError } from './public-tools.mjs';
import { TokenBuckets } from './rate-limit.mjs';

export const PLAY_MODES = Object.freeze(['off', 'dry-run', 'on']);
/** The gateway's own schema names (permutation-server/web/frontier/fsponsored-act.mjs, devnet-play-act.mjs; pinned by test W9). */
export const GATEWAY_SCHEMAS = Object.freeze({
  info: 'frontier-devnet-play-act-info-v1',
  actContext: 'frontier-devnet-play-act-sponsored-context-v1',
  actSubmit: 'frontier-devnet-play-act-sponsored-submit-v1',
});
/** Every gateway route a play tool may reach. Nothing else is ever requested (test W2). */
export const GATEWAY_ROUTES = Object.freeze({
  info: 'POST /f/devnet-play/act/context', sponsorView: 'GET /f/sponsor/join', relay: 'GET /f/relay', actContext: 'POST /f/devnet-play/act/context',
  tx: 'GET /f/tx/', entry: 'POST /f/join', village: 'POST /f/relay', act: 'POST /f/devnet-play/act/sponsored',
});
export const PLAY_DEFAULTS = Object.freeze({
  sessionTtlSecs: 6 * 3600, sessionIdleSecs: 30 * 60, maxSessions: 200, sessionsPerAddress: 3,
  sessionWrites: 100, sessionAttempts: 400,
  sessionRate: Object.freeze({ burst: 4, everySecs: 10 }),
  addressRate: Object.freeze({ burst: 8, everySecs: 5 }),
  globalRate: Object.freeze({ burst: 20, everySecs: 1 }),
  addressWritesPerDay: 150, addressEntriesPerDay: 2,
  globalWritesPerDay: 600, globalEntriesPerDay: 20,
  // the play READS (context, status): cheap for the gateway but not free — per session, never given back
  readRate: Object.freeze({ burst: 20, everySecs: 1 }),
});
export const MAX_GATEWAY_ANSWER = 64 * 1024;
const TX_B64_MAX = Math.ceil(PACKET_BYTES / 3) * 4;
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,100}$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const DAY_MS = 86_400_000;

const address = { type: 'string', pattern: ADDRESS.source, description: 'a base58 public address (never a secret)' };
const txB64 = what => ({ type: 'string', minLength: 100, maxLength: TX_B64_MAX, pattern: B64.source, description: `${what}, base64 of the wire transaction (≤ ${PACKET_BYTES} bytes), signed by the player's own key; this server signs nothing` });
const NOTE = 'Test network only (devnet): no money value. The operator pays the fee inside daily caps; a refusal means nothing was sent.';
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

/**
 * The play tools. `kind`: 'read' (a gateway read, the play read bucket) | 'write' (the whole PlayGate). `cost`: quota
 * units of the caller's key / address, as the read tools (public-mcp.mjs `charge`).
 */
export const PLAY_TOOLS = Object.freeze([
  { name: 'get_play_info', kind: 'read', cost: 1, title: 'Play: what the operator pays',
    description: `Whether this world's operator pays for an entry (Join), a first village and village acts today, the act commands it pays for, and this server's play mode and limits. Read it first. ${NOTE}`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_play_relay', kind: 'read', cost: 1, title: 'Play: fee payer and blockhash',
    description: `A pool fee payer and a recent blockhash for an entry or a first village (the gateway's GET /f/relay). The transaction built from them must be signed by the player's own key. ${NOTE}`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_play_act_context', kind: 'read', cost: 1, title: 'Play: context of one act',
    description: `The fee payer and blockhash of one operator-paid act of the player \`wallet\` (its public address). ${NOTE}`,
    inputSchema: { type: 'object', additionalProperties: false, required: ['wallet'], properties: { wallet: address } } },
  { name: 'get_play_transaction', kind: 'read', cost: 1, title: 'Play: status of a sent transaction',
    description: `The chain's word on a transaction this world's relay sent (landed, failed, expired, or not final yet), by its signature. ${NOTE}`,
    inputSchema: { type: 'object', additionalProperties: false, required: ['signature'], properties: { signature: { type: 'string', pattern: SIGNATURE.source, description: 'a base58 transaction signature' } } } },
  { name: 'submit_signed_entry', kind: 'write', entry: true, cost: 2, title: 'Play: send a signed entry',
    description: `Forwards an entry (the world's Join) that the player's own key already signed to the operator's sponsored relay. Needs this server's Mcp-Session-Id. ${NOTE}`,
    inputSchema: { type: 'object', additionalProperties: false, required: ['tx'], properties: {
      tx: txB64('the entry transaction'), lastValidBlockHeight: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER } } } },
  { name: 'submit_signed_village', kind: 'write', cost: 2, title: 'Play: send a signed first village',
    description: `Forwards the player's first village (signed by the player's own key) to the operator's sponsored relay: once per player, inside the operator's daily caps. Needs this server's Mcp-Session-Id. ${NOTE}`,
    inputSchema: { type: 'object', additionalProperties: false, required: ['tx'], properties: {
      tx: txB64('the first-village transaction'), lastValidBlockHeight: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER } } } },
  { name: 'submit_signed_act', kind: 'write', cost: 2, title: 'Play: send a signed act',
    description: `Forwards one village act (signed by the player's own session key; the operator's pool pays the fee only) to the sponsored act route. \`name\`, \`subject\` and \`fields\` are the act as the gateway rebuilds it. Needs this server's Mcp-Session-Id. ${NOTE}`,
    inputSchema: { type: 'object', additionalProperties: false, required: ['wallet', 'name', 'transaction_b64'], properties: {
      wallet: address, name: { type: 'string', pattern: '^[A-Za-z]{2,32}$' },
      subject: { type: 'object', description: 'the act\'s subject as the gateway reads it (small JSON)' },
      fields: { type: 'object', description: 'the act\'s fields as the gateway reads them (small JSON)' },
      transaction_b64: txB64('the act transaction') } } },
].map(t => Object.freeze({ ...t, annotations: Object.freeze({ ...(t.kind === 'write' ? write : read), title: t.title }), scopes: Object.freeze([PUBLIC_SCOPE]) })));

export const PLAY_WRITE_TOOLS = Object.freeze(PLAY_TOOLS.filter(t => t.kind === 'write').map(t => t.name));
export const PLAY_INSTRUCTIONS = 'Play tools (when listed): an agent that holds its OWN test key on its own machine may enter this devnet world and play; this server only forwards transactions that key already signed to the operator\'s sponsored relay, inside daily caps, and never asks for, holds or returns a secret. Never paste a private key or seed phrase into any tool. Use the local bridge (bin/wylls-mcp-play.mjs) to build and sign.';

const fail = (code, message, extra = {}) => new PublicError(code, message, { sent: false, ...extra });

/** A flat check of a play tool's arguments (own keys, required, strings by pattern/length, integers in range, small objects). */
export function playArgsError(tool, args) {
  if (args === undefined) args = {};
  if (!args || typeof args !== 'object' || Array.isArray(args)) return 'arguments must be an object';
  const props = tool.inputSchema.properties ?? {};
  for (const k of Object.keys(args)) if (!Object.hasOwn(props, k)) return `unknown argument ${k.slice(0, 40)}`;
  for (const k of tool.inputSchema.required ?? []) if (!Object.hasOwn(args, k)) return `${k} is required`;
  for (const [k, s] of Object.entries(props)) {
    if (!Object.hasOwn(args, k)) continue;
    const v = args[k];
    if (s.type === 'string') {
      if (typeof v !== 'string') return `${k} must be a string`;
      if (s.minLength !== undefined && v.length < s.minLength) return `${k} is too short`;
      if (s.maxLength !== undefined && v.length > s.maxLength) return `${k} is too long`;
      if (v.length > 4096 || (s.pattern && !new RegExp(s.pattern).test(v))) return `${k} has a wrong form`;
    } else if (s.type === 'integer') {
      if (!(Number.isSafeInteger(v) && v >= s.minimum && v <= s.maximum)) return `${k} must be an integer from ${s.minimum} to ${s.maximum}`;
    } else if (s.type === 'object') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return `${k} must be an object`;
      let text; try { text = JSON.stringify(v); } catch { return `${k} is not plain JSON`; }
      if (text.length > 2048) return `${k} is too large`;
      if (Object.keys(v).some(x => x === '__proto__' || x === 'constructor' || x === 'prototype')) return `${k} has a reserved key`;
    }
  }
  return null;
}

/**
 * What a signed transaction says, without verifying any signature (the gateway verifies before it pays):
 * `{feePayer, player, signers, bytes}`. `player`: the first signer that is not the fee payer (the Join authority, the
 * first village's actor, the act's session key). Throws PublicError BadTransaction (nothing was sent).
 */
export function readSigned(b64) {
  let wire;
  try { wire = Buffer.from(b64, 'base64'); } catch { throw fail('BadTransaction', 'the transaction is not base64'); }
  if (wire.length < 100 || wire.length > PACKET_BYTES) throw fail('BadTransaction', `the transaction must be 100 to ${PACKET_BYTES} bytes`);
  let t;
  try { t = parseTransaction(wire); } catch (e) { throw fail('BadTransaction', `not a legacy transaction: ${String(e?.message ?? e).slice(0, 80)}`); }
  if (t.signers.length < 2) throw fail('BadTransaction', 'the transaction names no signer besides its fee payer: the player\'s own key must sign');
  if (t.signers.length > 3) throw fail('BadTransaction', 'the transaction names more signers than an entry, a village or an act has');
  const signed = sig => sig.some(x => x !== 0);
  if (signed(t.signatures[0])) throw fail('BadTransaction', 'the fee payer\'s signature must be empty: the operator\'s relay signs it');
  const who = t.signers.findIndex((k, i) => i > 0 && signed(t.signatures[i]));
  if (who < 0) throw fail('BadTransaction', 'no player signature in the transaction: sign it with the player\'s own key first');
  return { feePayer: t.signers[0], player: t.signers[who], signers: t.signers, bytes: wire.length };
}

/** A per-UTC-day counter with a way back (a reservation refunded when the gateway sent nothing). Bounded, LRU. */
export class DayCounts {
  constructor({ now = Date.now, maxKeys = 10_000 } = {}) { this.now = now; this.max = maxKeys; this.m = new Map(); }
  #slot(key) {
    const day = Math.floor(this.now() / DAY_MS);
    let s = this.m.get(key);
    if (!s || s.day !== day) s = { day, used: 0 };
    this.m.delete(key); this.m.set(key, s);
    while (this.m.size > this.max) this.m.delete(this.m.keys().next().value);
    return s;
  }
  used(key) { return this.#slot(key).used; }
  take(key, cap, n = 1) { const s = this.#slot(key); if (s.used + n > cap) return false; s.used += n; return true; }
  giveBack(key, n = 1) { const s = this.#slot(key); s.used = Math.max(0, s.used - n); }
  resetAt() { return (Math.floor(this.now() / DAY_MS) + 1) * DAY_MS; }
}

/**
 * The gate in front of every play write (and the session book). Pure but for `halted()`.
 * `admit({sessionId, addr, tool, player})` → a ticket `{accepted(), refused(), unknown()}`, or throws PublicError
 * (`sent: false`). The ticket's three ends: the gateway accepted (counted), refused before sending (the day caps are given
 * back; the tries and the rate tokens are not), or did not answer (it may have sent: everything stays counted).
 */
export class PlayGate {
  constructor({ mode = 'off', limits = {}, now = Date.now, halted = () => false, anonymousWrites = false } = {}) {
    if (!PLAY_MODES.includes(mode)) throw new Error('PlayGate: mode off, dry-run or on');
    this.mode = mode; this.L = Object.freeze({ ...PLAY_DEFAULTS, ...limits }); this.now = now; this.halted = halted; this.anonymousWrites = anonymousWrites;
    /** issued at initialize, not yet writing: id → {addr, at}; least recently issued forgotten past 10,000 */
    this.issued = new Map();
    /** writing sessions: id → {addr, player, accepted, attempts, firstAt, lastAt} */
    this.writers = new Map();
    this.sessionBuckets = new TokenBuckets({ ...this.L.sessionRate, now });
    this.addressBuckets = new TokenBuckets({ ...this.L.addressRate, now });
    this.globalBucket = new TokenBuckets({ ...this.L.globalRate, now, maxKeys: 1 });
    this.readBuckets = new TokenBuckets({ ...this.L.readRate, now });
    this.day = new DayCounts({ now });
    this.metrics = { issued: 0, writers: 0, accepted: 0, refusedHere: {}, refusedByGateway: 0, unknown: 0, dryRun: 0 };
  }

  get on() { return this.mode !== 'off'; }

  /** A new session id for `initialize` (always issued; a write later needs it). */
  open(addr) {
    const id = randomBytes(16).toString('hex');
    this.issued.set(id, { addr, at: this.now() });
    while (this.issued.size > 10_000) this.issued.delete(this.issued.keys().next().value);
    this.metrics.issued++;
    return id;
  }

  #sweep() {
    const t = this.now();
    for (const [id, w] of this.writers) if (t - w.lastAt > this.L.sessionIdleSecs * 1000 || t - w.firstAt > this.L.sessionTtlSecs * 1000) this.writers.delete(id);
  }

  #no(code, message, extra = {}) {
    this.metrics.refusedHere[code] = (this.metrics.refusedHere[code] ?? 0) + 1;
    return fail(code, message, extra);
  }

  /** A play READ of the gateway: the play read bucket of the session (or the address when no session was sent). */
  admitRead({ sessionId = null, addr }) {
    const r = this.readBuckets.take(sessionId && (this.issued.has(sessionId) || this.writers.has(sessionId)) ? `s:${sessionId}` : `a:${addr}`, 1);
    if (!r.ok) throw this.#no('PlayRateLimited', 'too many play reads; slow down', { retryAfterSecs: r.retryAfterSecs, retryable: true });
  }

  admit({ sessionId, addr, tool, player, principal = { kind: 'key' } }) {
    const L = this.L, t = this.now();
    if (this.mode === 'off') throw this.#no('PlayOff', 'this server forwards no play transaction (read-only)');
    if (this.halted()) throw this.#no('WritesPaused', 'the operator has paused play writes on this server; reads still work', { retryable: true });
    if (principal.kind === 'anonymous' && !this.anonymousWrites) throw this.#no('KeyRequired', 'a play write needs a Wylls public key on this server (Authorization: Bearer wylls_pk_…); reads do not');
    if (typeof sessionId !== 'string' || !/^[0-9a-f]{32}$/.test(sessionId)) throw this.#no('SessionRequired', 'a play write needs the Mcp-Session-Id this server answered to `initialize`');
    this.#sweep();
    let w = this.writers.get(sessionId);
    if (!w) {
      if (!this.issued.has(sessionId)) throw this.#no('SessionUnknown', 'this session is not known or has ended: `initialize` again and use the new Mcp-Session-Id');
      if (this.writers.size >= L.maxSessions) throw this.#no('TooManySessions', 'this server\'s playing sessions are all in use; try later', { retryable: true });
      let mine = 0;
      for (const x of this.writers.values()) if (x.addr === addr) mine++;
      if (mine >= L.sessionsPerAddress) throw this.#no('TooManySessions', `${L.sessionsPerAddress} playing sessions are already open from this network`, { retryable: true });
    } else {
      if (w.player !== player) throw this.#no('SessionPlayer', 'this session already plays for another address: one session, one player');
      if (w.accepted >= L.sessionWrites) throw this.#no('SessionCap', `this session has used its ${L.sessionWrites} writes; \`initialize\` a new session later`, { retryable: true });
      if (w.attempts >= L.sessionAttempts) throw this.#no('SessionCap', `this session has used its ${L.sessionAttempts} tries`, { retryable: true });
    }
    // rates (never given back): session, then address, then the whole server — a caller over its own rate spends nothing wider
    const rs = this.sessionBuckets.take(sessionId, 1);
    if (!rs.ok) throw this.#no('PlayRateLimited', 'this session writes too fast', { retryAfterSecs: rs.retryAfterSecs, retryable: true });
    const ra = this.addressBuckets.take(addr, 1);
    if (!ra.ok) throw this.#no('PlayRateLimited', 'too many play writes from this network', { retryAfterSecs: ra.retryAfterSecs, retryable: true });
    const rg = this.globalBucket.take('all', 1);
    if (!rg.ok) throw this.#no('PlayRateLimited', 'the server is busy with play writes', { retryAfterSecs: rg.retryAfterSecs, retryable: true });
    // day caps (reserved now; given back when the gateway refused before sending)
    const taken = [];
    const take = (key, cap, code, message) => {
      if (!this.day.take(key, cap)) { for (const k of taken) this.day.giveBack(k); throw this.#no(code, message, { retryAt: Math.floor(this.day.resetAt() / 1000), retryable: true }); }
      taken.push(key);
    };
    take(`w:a:${addr}`, L.addressWritesPerDay, 'PlayDailyCap', `${L.addressWritesPerDay} play writes came from this network today (UTC)`);
    take('w:all', L.globalWritesPerDay, 'PlayDailyCap', 'this server\'s play writes for today (UTC) are used up');
    if (tool.entry) {
      take(`e:a:${addr}`, L.addressEntriesPerDay, 'PlayDailyCap', `${L.addressEntriesPerDay} entries came from this network today (UTC)`);
      take('e:all', L.globalEntriesPerDay, 'PlayDailyCap', 'this server\'s entries for today (UTC) are used up');
    }
    if (!w) {
      this.issued.delete(sessionId);
      w = { addr, player, accepted: 0, attempts: 0, firstAt: t, lastAt: t };
      this.writers.set(sessionId, w);
      this.metrics.writers++;
    }
    w.attempts++; w.lastAt = t;
    let done = false;
    const end = f => () => { if (done) return; done = true; f(); };
    return {
      session: w,
      accepted: end(() => { w.accepted++; this.metrics.accepted++; }),
      refused: end(() => { for (const k of taken) this.day.giveBack(k); this.metrics.refusedByGateway++; }),
      unknown: end(() => { w.accepted++; this.metrics.unknown++; }),
      dryRun: end(() => { w.accepted++; this.metrics.dryRun++; }),
    };
  }

  /** What a caller may know of this gate (no address, no session id, no player). */
  view() {
    this.#sweep();
    const L = this.L;
    return { mode: this.mode, paused: this.mode !== 'off' && this.halted(), anonymousWrites: this.anonymousWrites,
      limits: { sessionWrites: L.sessionWrites, sessionTtlSecs: L.sessionTtlSecs, sessionIdleSecs: L.sessionIdleSecs, sessionsPerAddress: L.sessionsPerAddress,
        sessionRate: L.sessionRate, addressWritesPerDay: L.addressWritesPerDay, addressEntriesPerDay: L.addressEntriesPerDay,
        globalWritesPerDay: L.globalWritesPerDay, globalEntriesPerDay: L.globalEntriesPerDay },
      today: { writesLeft: Math.max(0, L.globalWritesPerDay - this.day.used('w:all')), entriesLeft: Math.max(0, L.globalEntriesPerDay - this.day.used('e:all')), resetsAt: Math.floor(this.day.resetAt() / 1000) },
      sessions: { playing: this.writers.size, max: L.maxSessions } };
  }
}

/** `halted()` from a file path (null: never halted). The file's presence is the switch; its content is not read. */
export const haltFile = file => (file ? () => { try { return existsSync(file); } catch { return true; } } : () => false);

/**
 * The gateway client of the play tools: ONLY the routes of GATEWAY_ROUTES, under one base (loopback http, or https), no
 * redirect, bounded answer, JSON only. `xff`: the caller's address, sent as X-Forwarded-For so that the gateway's
 * per-network sponsor limits count the real caller (the gateway trusts it from its herald peer, loopback: --public-proxy xff).
 * → `{status, body}` for every HTTP answer (a refusal is an answer); throws PublicError GatewayUnavailable when none came
 * (`sent`: false for a GET, null — not known — for a POST whose bytes may have left).
 */
export function createGatewayClient({ base, fetch: f = (...a) => globalThis.fetch(...a), timeoutMs = 30_000 }) {
  const root = String(base).replace(/\/+$/, '');
  async function call(method, path, { body, xff = null } = {}) {
    const headers = { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(xff ? { 'x-forwarded-for': xff } : {}) };
    let res, raw;
    try {
      res = await f(`${root}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
      raw = await res.text();
    } catch { throw new PublicError('GatewayUnavailable', 'the world\'s gateway did not answer', { sent: method === 'GET' ? false : null, retryable: method === 'GET' }); }
    if (raw.length > MAX_GATEWAY_ANSWER) throw new PublicError('GatewayUnavailable', 'the gateway\'s answer is too large', { sent: method === 'GET' ? false : null, retryable: false });
    let v = null;
    try { v = JSON.parse(raw); } catch { /* answered below */ }
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      // (a proxy's HTML error page, an empty 502: the gateway itself always answers JSON)
      throw new PublicError('GatewayUnavailable', `the gateway answered HTTP ${res.status} without JSON`, { sent: method === 'GET' || res.status === 404 || res.status === 502 ? false : null, retryable: true });
    }
    return { status: res.status, body: v };
  }
  return {
    info: o => call('POST', '/f/devnet-play/act/context', { ...o, body: { schema: GATEWAY_SCHEMAS.info } }),
    sponsorView: o => call('GET', '/f/sponsor/join', o),
    relay: o => call('GET', '/f/relay', o),
    actContext: (wallet, o) => call('POST', '/f/devnet-play/act/context', { ...o, body: { schema: GATEWAY_SCHEMAS.actContext, wallet } }),
    tx: (signature, o) => call('GET', `/f/tx/${encodeURIComponent(signature)}`, o),
    entry: (b, o) => call('POST', '/f/join', { ...o, body: b }),
    village: (b, o) => call('POST', '/f/relay', { ...o, body: b }),
    act: (b, o) => call('POST', '/f/devnet-play/act/sponsored', { ...o, body: b }),
  };
}

/**
 * The runners of the play tools. `reader`: the server's PublicReader (the pinned world); `gateway`: createGatewayClient;
 * `gate`: PlayGate. Each runner takes `(args, ctx)` with `ctx = {sessionId, addr, forward, principal}` (`addr`: the
 * limit bucket of the caller; `forward`: its address for X-Forwarded-For, or null) and answers plain JSON
 * `{status, body}` — the gateway's own answer — or `{dryRun: true, …}`.
 */
export function createPlay({ reader, gateway, gate, worldTtlMs = 15_000, now = Date.now, worldUrl = null }) {
  const byName = Object.fromEntries(PLAY_TOOLS.map(t => [t.name, t]));
  let world = null, worldAt = -Infinity;
  /** The gateway must serve the herald's (pinned) world: same program, cluster and world id. Cached `worldTtlMs`. */
  async function sameWorld(ctx) {
    if (world && now() - worldAt < worldTtlMs) return world;
    const pin = await reader.pin();
    const r = await gateway.info({ xff: ctx.forward });
    const i = r.body;
    if (r.status !== 200 || i?.schema !== GATEWAY_SCHEMAS.info) throw new PublicError('PlayUnavailable', 'the world\'s gateway serves no devnet play lane', { sent: false, retryable: true });
    const off = [['programId', i.program], ['cluster', i.cluster], ['season', i.season_id]].filter(([k, v]) => String(pin.record?.[k] ?? '') !== String(v ?? '')).map(([k]) => k);
    if (off.length) throw new PublicError('WrongWorld', `the gateway serves another world than this server reads (${off.join(', ')} differ)`, { sent: false, retryable: false });
    world = { info: i }; worldAt = now();
    return world;
  }
  const o = ctx => ({ xff: ctx.forward });
  const answer = r => ({ status: r.status, body: r.body });

  async function forwardWrite(name, args, ctx, { player, send, would }) {
    const tool = byName[name];
    // the gate first (it refuses without any gateway request), then the world check, then the one POST
    const ticket = gate.admit({ sessionId: ctx.sessionId, addr: ctx.addr, tool, player, principal: ctx.principal });
    try { await sameWorld(ctx); } catch (e) { ticket.refused(); throw e; }
    if (gate.mode === 'dry-run') { ticket.dryRun(); return { dryRun: true, sent: false, wouldForward: { route: would, player, bytes: args.bytes }, note: 'dry-run: checked and counted, nothing was forwarded' }; }
    let r;
    try { r = await send(); } catch (e) { if (e instanceof PublicError && e.extra?.sent === false) ticket.refused(); else ticket.unknown(); throw e; }
    // (2xx: the relay took it and co-signed; anything else is the gateway's refusal BEFORE its send — except a 5xx that is
    //  not its own coded refusal, which may have left)
    if (r.status >= 200 && r.status < 300) ticket.accepted();
    else if (r.status < 500 || typeof r.body?.code === 'string') ticket.refused();
    else ticket.unknown();
    return answer(r);
  }

  return {
    tools: PLAY_TOOLS, gate, argsError: playArgsError, instructions: PLAY_INSTRUCTIONS,
    runners: {
      async get_play_info(_a, ctx) {
        gate.admitRead(ctx);
        const w = await sameWorld(ctx);
        const sv = await gateway.sponsorView(o(ctx)).catch(() => null);
        const i = w.info;
        return { world: { program: i.program, cluster: i.cluster, season: i.season, season_id: i.season_id, ruleset_hash: i.ruleset_hash },
          operatorPays: { entry: i.join?.sponsored === true, firstVillage: i.first_village?.sponsored === true, acts: i.actions?.sponsored === true, actCommands: Array.isArray(i.actions?.commands) ? i.actions.commands.slice(0, 64) : [], fee: i.actions?.fee ?? null },
          sponsorToday: sv?.status === 200 ? sv.body : null, gatewayInfo: i, worldUrl, server: gate.view() };
      },
      async get_play_relay(_a, ctx) { gate.admitRead(ctx); await sameWorld(ctx); return answer(await gateway.relay(o(ctx))); },
      async get_play_act_context(a, ctx) { gate.admitRead(ctx); await sameWorld(ctx); return answer(await gateway.actContext(a.wallet, o(ctx))); },
      async get_play_transaction(a, ctx) { gate.admitRead(ctx); return answer(await gateway.tx(a.signature, o(ctx))); },
      async submit_signed_entry(a, ctx) {
        const t = readSigned(a.tx);
        return forwardWrite('submit_signed_entry', { bytes: t.bytes }, ctx, { player: t.player, would: GATEWAY_ROUTES.entry,
          send: () => gateway.entry({ tx: a.tx, ...(a.lastValidBlockHeight !== undefined ? { lastValidBlockHeight: a.lastValidBlockHeight } : {}) }, o(ctx)) });
      },
      async submit_signed_village(a, ctx) {
        const t = readSigned(a.tx);
        return forwardWrite('submit_signed_village', { bytes: t.bytes }, ctx, { player: t.player, would: GATEWAY_ROUTES.village,
          send: () => gateway.village({ tx: a.tx, ...(a.lastValidBlockHeight !== undefined ? { lastValidBlockHeight: a.lastValidBlockHeight } : {}) }, o(ctx)) });
      },
      async submit_signed_act(a, ctx) {
        const t = readSigned(a.transaction_b64);
        if (t.feePayer === a.wallet) throw fail('BadTransaction', 'the player is the fee payer: an operator-paid act is paid by the relay\'s pool');
        // the session is bound to the PLAYER (the declared wallet), which the gateway checks against the session key's Citizen
        return forwardWrite('submit_signed_act', { bytes: t.bytes }, ctx, { player: a.wallet, would: GATEWAY_ROUTES.act,
          send: () => gateway.act({ schema: GATEWAY_SCHEMAS.actSubmit, wallet: a.wallet, name: a.name, subject: a.subject ?? {}, fields: a.fields ?? {}, transaction_b64: a.transaction_b64 }, o(ctx)) });
      },
    },
  };
}
