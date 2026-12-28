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
//                                             (and a later end for its session key            --sponsor-acts)
//   submit_signed_act      POST /f/devnet-play/act/sponsored   an act the PLAYER's session key signed   --sponsor-acts
//   submit_signed_march    POST /f/devnet-play/march/sponsored a sealed march the PLAYER's session key signed   --sponsor-marches
//                          (2026-12-26; listed only when the operator gave this server a number of marches a day)
//
// The `submit_signed_*` tools carry a transaction that the player's own key already signed on the player's own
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
//                   (idle `sessionIdleSecs`); at most `sessionsPerAddress` playing sessions per client address and
//                   `maxSessions` in all. A session holds a playing place once a write of it was taken, and before that
//                   only while its try is in flight: a refused try keeps none
//   newcomers       (2026-12-25, launch) sessions that have not played yet, an honest AI's first write or a stranger's junk:
//                   a small room of their own (`newcomerTries` in flight, `newcomerTriesPerAddress` of one address), and a
//                   wait after refused tries (`refusedPerSession`, `refusedPerAddress`). A session that plays is never
//                   held back by them
//   rates           per session, per client address (never given back) and the whole server (taken last; given back when
//                   the write was refused before anything was sent). What may reach the gateway in all, refused tries
//                   included, has its own wider bucket (`triesFactor`): newcomers leave the last quarter of it to sessions
//                   that play, networks with refused tries behind them the last half
//   day caps        per client address and the whole server, writes and entries (Joins) apart; held while a try is in
//                   flight, counted once the gateway took it or may have, given back when it refused before sending
//   marches         (2026-12-26) `globalMarchesPerDay` is 0 unless the operator sets it: then there is no march tool. The
//                   world's operator pays a fixed number of marches a day for everybody (200), the players of the page
//                   included: this server's own number is the part of them that may come through here, with one per
//                   client address inside it. A march is a write too, and counts as one
//   wider networks  everything per client address (an IPv6 one counts by its /64) also holds for the IPv6 /48 around it,
//                   `wideFactor` times as large: one holder of a /48 is not 65,536 callers. (Some providers put many
//                   customers in one /48, and those share it: the factor is a setting)
//   input           closed schemas; a transaction is ≤ 1,232 bytes of base64, parses as a legacy transaction, is signed by
//                   more than its fee payer, and (acts) the declared player is not its fee payer
//   dry-run         (2026-12-26) nothing is forwarded, so nothing tells a stranger's made-up write from an honest rehearsal, and
//                   nothing is spent: the limits that belong to everybody together (the day of the whole server, its rate, its
//                   playing places) are counted and shown, and stop nobody. Each caller's own limits hold as in `on`
//   world           the gateway must serve the same program / cluster / world id as the herald this server is pinned to
// Every refusal here happens before anything reaches the gateway, and says so (`sent: false`).
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { parseTransaction, PACKET_BYTES } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { PUBLIC_SCOPE } from './api-keys.mjs';
import { PublicError } from './public-tools.mjs';
import { TokenBuckets, wideNetwork } from './rate-limit.mjs';

export const PLAY_MODES = Object.freeze(['off', 'dry-run', 'on']);
/** The gateway's own schema names (permutation-server/web/frontier/fsponsored-act.mjs, devnet-play-act.mjs; pinned by test W9). */
export const GATEWAY_SCHEMAS = Object.freeze({
  info: 'frontier-devnet-play-act-info-v1',
  actContext: 'frontier-devnet-play-act-sponsored-context-v1',
  actSubmit: 'frontier-devnet-play-act-sponsored-submit-v1',
  marchSubmit: 'frontier-devnet-play-march-sponsored-submit-v1',
});
/** Every gateway route a play tool may reach. Nothing else is ever requested (test W2). */
export const GATEWAY_ROUTES = Object.freeze({
  info: 'POST /f/devnet-play/act/context', sponsorView: 'GET /f/sponsor/join', relay: 'GET /f/relay', actContext: 'POST /f/devnet-play/act/context',
  tx: 'GET /f/tx/', entry: 'POST /f/join', village: 'POST /f/relay', act: 'POST /f/devnet-play/act/sponsored',
  march: 'POST /f/devnet-play/march/sponsored',
});
export const PLAY_DEFAULTS = Object.freeze({
  sessionTtlSecs: 6 * 3600, sessionIdleSecs: 30 * 60, maxSessions: 200, sessionsPerAddress: 3,
  sessionWrites: 100, sessionAttempts: 400,
  sessionRate: Object.freeze({ burst: 4, everySecs: 10 }),
  addressRate: Object.freeze({ burst: 8, everySecs: 5 }),
  globalRate: Object.freeze({ burst: 20, everySecs: 1 }),
  addressWritesPerDay: 150, addressEntriesPerDay: 2,
  globalWritesPerDay: 600, globalEntriesPerDay: 20,
  // (marches: 0 = this server forwards none; per address three AIs with the four a day each that the local bridge gives itself)
  globalMarchesPerDay: 0, addressMarchesPerDay: 12,
  // the play READS (context, status): cheap for the gateway but not free — per session, never given back
  readRate: Object.freeze({ burst: 20, everySecs: 1 }),
  // (2026-12-25, launch) NEWCOMERS, sessions no write of which was taken yet (a stranger's junk looks the same): their tries
  // in flight at once, in all and per client address; their refused tries, per session and per client address (a wait of 30 s
  // at most: the local bridge waits that out, src/play-remote.mjs; a longer one is told to the player, with its end)
  newcomerTries: 8, newcomerTriesPerAddress: 2,
  refusedPerSession: Object.freeze({ burst: 3, everySecs: 30 }),
  refusedPerAddress: Object.freeze({ burst: 10, everySecs: 30 }),
  // (2026-12-26) the refused tries of a network's newcomers are remembered: `knownTries` of them for `knownSecs`, one for a third of that, or until one
  // there gets in. With one or two behind them its newcomers get half of the room. With more, as most strangers have, a quarter, and all such networks
  // together this rate, so that a slow gateway is not kept busy by strangers
  knownSecs: 3600, knownTries: 3, knownRate: Object.freeze({ burst: 8, everySecs: 2 }),
  // everything "per client address" also holds for the IPv6 /48 around it, this many times as large
  wideFactor: 3,
  // every write that goes to the gateway, refused or not: this many times `globalRate`, at once and per second (never given back)
  triesFactor: Object.freeze({ burst: 3, rate: 5 }),
});
/** What a caller is told to wait when only writes still in flight are in its way (the gateway answers within 30 s). */
const BUSY_SECS = 10;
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
    description: `Whether this world's operator pays for an entry (Join), a first village, village acts and marches today, the act commands it pays for, and this server's play mode and limits. Read it first. ${NOTE}`,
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
    description: `Forwards the player's first village (signed by the player's own key) to the operator's sponsored relay: once per player, inside the operator's daily caps. The same way goes a later end for the player's own session key (SetSession, signed by the player's own key too). Needs this server's Mcp-Session-Id. ${NOTE}`,
    inputSchema: { type: 'object', additionalProperties: false, required: ['tx'], properties: {
      tx: txB64('the first-village transaction'), lastValidBlockHeight: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER } } } },
  { name: 'submit_signed_act', kind: 'write', cost: 2, title: 'Play: send a signed act',
    description: `Forwards one village act (signed by the player's own session key; the operator's pool pays the fee only) to the sponsored act route. \`name\`, \`subject\` and \`fields\` are the act as the gateway rebuilds it. Needs this server's Mcp-Session-Id. ${NOTE}`,
    inputSchema: { type: 'object', additionalProperties: false, required: ['wallet', 'name', 'transaction_b64'], properties: {
      wallet: address, name: { type: 'string', pattern: '^[A-Za-z]{2,32}$' },
      subject: { type: 'object', description: 'the act\'s subject as the gateway reads it (small JSON)' },
      fields: { type: 'object', description: 'the act\'s fields as the gateway reads them (small JSON)' },
      transaction_b64: txB64('the act transaction') } } },
  { name: 'submit_signed_march', kind: 'write', march: true, cost: 2, title: 'Play: send a signed march',
    description: `Forwards one sealed march (Depart) of the player's own army, signed by the player's own session key, to the sponsored march route: only while \`get_play_info\` says \`operatorPays.marches\`. \`subject\` and \`fields\` are the march as the gateway rebuilds it; where the army goes stays sealed until it arrives. Needs this server's Mcp-Session-Id. ${NOTE}`,
    inputSchema: { type: 'object', additionalProperties: false, required: ['wallet', 'name', 'subject', 'fields', 'transaction_b64'], properties: {
      wallet: address, name: { type: 'string', pattern: '^Depart$', description: 'Depart, the ordinary march; no other march is forwarded here' },
      subject: { type: 'object', description: 'the village and the province the army leaves from, as the gateway reads them (small JSON)' },
      fields: { type: 'object', description: 'the sealed march as the gateway reads it: host_id, commit, seal, arrive_bell, tip, transit_slot (small JSON)' },
      transaction_b64: txB64('the march transaction') } } },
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
 * first village's actor, the act's or the march's session key). Throws PublicError BadTransaction (nothing was sent).
 */
export function readSigned(b64) {
  let wire;
  try { wire = Buffer.from(b64, 'base64'); } catch { throw fail('BadTransaction', 'the transaction is not base64'); }
  if (wire.length < 100 || wire.length > PACKET_BYTES) throw fail('BadTransaction', `the transaction must be 100 to ${PACKET_BYTES} bytes`);
  let t;
  try { t = parseTransaction(wire); } catch (e) { throw fail('BadTransaction', `not a legacy transaction: ${String(e?.message ?? e).slice(0, 80)}`); }
  if (t.signers.length < 2) throw fail('BadTransaction', 'the transaction names no signer besides its fee payer: the player\'s own key must sign');
  if (t.signers.length > 3) throw fail('BadTransaction', 'the transaction names more signers than an entry, a village, an act or a march has');
  const signed = sig => sig.some(x => x !== 0);
  if (signed(t.signatures[0])) throw fail('BadTransaction', 'the fee payer\'s signature must be empty: the operator\'s relay signs it');
  const who = t.signers.findIndex((k, i) => i > 0 && signed(t.signatures[i]));
  if (who < 0) throw fail('BadTransaction', 'no player signature in the transaction: sign it with the player\'s own key first');
  return { feePayer: t.signers[0], player: t.signers[who], signers: t.signers, bytes: wire.length };
}

/** A per-UTC-day counter with a way back, and units held for a try in flight. Bounded, LRU. */
export class DayCounts {
  /** `pinned`: keys never forgotten (the whole server's own counts: a crowd of networks must not start its day again). */
  constructor({ now = Date.now, maxKeys = 10_000, pinned = [] } = {}) { this.now = now; this.max = maxKeys; this.m = new Map(); this.pinned = new Map(pinned.map(k => [k, null])); }
  #slot(key) {
    const day = Math.floor(this.now() / DAY_MS), m = this.pinned.has(key) ? this.pinned : this.m;
    let s = m.get(key);
    if (!s || s.day !== day) s = { day, used: 0, held: 0 };
    m.delete(key); m.set(key, s);
    while (this.m.size > this.max) this.m.delete(this.m.keys().next().value);
    return s;
  }
  /** Counted today, and held by a try in flight. */
  used(key) { const s = this.#slot(key); return s.used + s.held; }
  take(key, cap, n = 1) { const s = this.#slot(key); if (s.used + s.held + n > cap) return false; s.used += n; return true; }
  giveBack(key, n = 1) { const s = this.#slot(key); s.used = Math.max(0, s.used - n); }
  /**
   * One unit for a try in flight: `{ok: true, keep(), drop()}`, or `{ok: false, full}` — `full`: today's units are used up
   * (until midnight UTC); not full: only tries in flight hold the rest. A hold ends on the day it began.
   */
  hold(key, cap) {
    const s = this.#slot(key);
    if (s.used + s.held >= cap) return { ok: false, full: s.used >= cap };
    s.held++;
    return { ok: true, keep() { s.held--; s.used++; }, drop() { s.held--; } };
  }
  resetAt() { return (Math.floor(this.now() / DAY_MS) + 1) * DAY_MS; }
}

/**
 * The sessions that hold no playing place: given out at `initialize`, or back from a refused first try. Bounded: past `max`
 * the oldest goes when it is older than a session may be; else the network that holds the most, if that is more than `few`,
 * loses its oldest (a flood of `initialize` pushes out its own and nobody else's); else the oldest of all.
 */
class OpenSessions {
  constructor({ now, ttlMs, max = 10_000, few = 20 }) { this.now = now; this.ttlMs = ttlMs; this.max = max; this.few = few; this.ids = new Map(); this.nets = new Map(); }
  get size() { return this.ids.size; }
  has(id) { return this.ids.has(id); }
  get(id) { return this.ids.get(id); }
  set(id, s) {
    this.delete(id);
    this.ids.set(id, { ...s, at: this.now() });
    if (!this.nets.has(s.net)) this.nets.set(s.net, new Set());
    this.nets.get(s.net).add(id);
    if (this.ids.size <= this.max) return;
    const [oldest, o] = this.ids.entries().next().value;
    if (this.now() - o.at > this.ttlMs) { this.delete(oldest); return; }
    let most = null;
    for (const ids of this.nets.values()) if (!most || ids.size > most.size) most = ids;
    this.delete(most.size > this.few ? most.values().next().value : oldest);
  }
  delete(id) {
    const s = this.ids.get(id);
    if (!s) return;
    this.ids.delete(id);
    const ids = this.nets.get(s.net);
    ids.delete(id);
    if (!ids.size) this.nets.delete(s.net);
  }
}

/**
 * The gate in front of every play write (and the session book). Pure but for `halted()`.
 * `admit({sessionId, addr, tool, player})` → a ticket `{accepted(), refused({fault}), unknown(), dryRun()}`, or throws
 * PublicError (`sent: false`). The ticket's ends: the gateway accepted (counted); refused before sending (the place, the
 * day's units and the server-wide token are given back; the session's and the address's own tokens and tries are not;
 * `fault`: the caller's own mistake, which a newcomer can make only so often); did not answer (it may have sent: everything
 * stays counted); dry-run (counted like an accepted one).
 */
export class PlayGate {
  constructor({ mode = 'off', limits = {}, now = Date.now, halted = () => false, anonymousWrites = false } = {}) {
    if (!PLAY_MODES.includes(mode)) throw new Error('PlayGate: mode off, dry-run or on');
    this.mode = mode; this.L = Object.freeze({ ...PLAY_DEFAULTS, ...limits }); this.now = now; this.halted = halted; this.anonymousWrites = anonymousWrites;
    /** sessions without a playing place: id → {addr, net, accepted: 0, attempts} */
    this.issued = new OpenSessions({ now, ttlMs: this.L.sessionTtlSecs * 1000 });
    /** sessions with one: those that play (`accepted` > 0), and a newcomer while its try is in flight */
    this.writers = new Map();
    const L = this.L, wide = r => ({ burst: r.burst * L.wideFactor, everySecs: r.everySecs / L.wideFactor });
    const buckets = (r, o = {}) => new TokenBuckets({ ...r, now, ...o });
    this.sessionBuckets = buckets(L.sessionRate);
    this.addressBuckets = buckets(L.addressRate);
    this.wideBuckets = buckets(wide(L.addressRate));
    this.globalBucket = buckets(L.globalRate, { maxKeys: 1 });
    this.triesBucket = buckets({ burst: L.globalRate.burst * L.triesFactor.burst, everySecs: L.globalRate.everySecs / L.triesFactor.rate }, { maxKeys: 1 });
    this.readBuckets = buckets(L.readRate);
    this.refusedTries = { session: buckets(L.refusedPerSession), address: buckets(L.refusedPerAddress), wide: buckets(wide(L.refusedPerAddress)) };
    /** The newcomers' refused tries of each network, lately (`#refusedBefore`); and the tries of all networks that have used that up. */
    const known = { burst: L.knownTries, everySecs: L.knownSecs / L.knownTries };
    this.known = { address: buckets(known), wide: buckets(wide(known)) };
    this.knownBucket = buckets(L.knownRate, { maxKeys: 1 });
    this.day = new DayCounts({ now, pinned: ['w:all', 'e:all', 'm:all'] });
    this.metrics = { issued: 0, writers: 0, accepted: 0, refusedHere: {}, refusedByGateway: 0, unknown: 0, dryRun: 0 };
  }

  get on() { return this.mode !== 'off'; }
  /** Whether this server forwards marches at all. */
  get marches() { return this.L.globalMarchesPerDay > 0; }
  /** Nothing is forwarded: what is shared by all callers is counted, never refused. */
  get rehearsal() { return this.mode === 'dry-run'; }

  /** A new session id for `initialize` (always issued; a write later needs it). */
  open(addr) {
    const id = randomBytes(16).toString('hex');
    this.issued.set(id, { addr, net: wideNetwork(addr), accepted: 0, attempts: 0 });
    this.metrics.issued++;
    return id;
  }

  #sweep() {
    const t = this.now();
    for (const [id, w] of this.writers) if (!w.inFlight && (t - w.lastAt > this.L.sessionIdleSecs * 1000 || t - w.firstAt > this.L.sessionTtlSecs * 1000)) this.writers.delete(id);
  }

  /** The rehearsing session that has been quiet for the longest gives its place back (it stays open, and may go on). */
  #rest() {
    let id = null, quiet = null;
    for (const [k, w] of this.writers) if (!w.inFlight && (!quiet || w.lastAt < quiet.lastAt)) { id = k; quiet = w; }
    if (!quiet) return;
    this.writers.delete(id);
    this.issued.set(id, { addr: quiet.addr, net: quiet.net, accepted: 0, attempts: quiet.attempts });
  }

  #no(code, message, extra = {}) {
    this.metrics.refusedHere[code] = (this.metrics.refusedHere[code] ?? 0) + 1;
    return fail(code, message, extra);
  }
  #wait(message, retryAfterSecs) { return this.#no('PlayRateLimited', message, { retryAfterSecs, retryable: true }); }

  /** Another session of the same player from the same address, with nothing in flight. */
  #earlier(w, player, addr) { return w.accepted > 0 && !w.inFlight && w.player === player && w.addr === addr; }

  /** A play READ of the gateway: the play read bucket of the session (or the address when no session was sent). */
  admitRead({ sessionId = null, addr }) {
    const r = this.readBuckets.take(sessionId && (this.issued.has(sessionId) || this.writers.has(sessionId)) ? `s:${sessionId}` : `a:${addr}`, 1);
    if (!r.ok) throw this.#wait('too many play reads; slow down', r.retryAfterSecs);
  }

  /** How often newcomers of this network were refused lately: 0 not at all, 1 once or twice, 2 more often (an IPv6 /48: three times as often). */
  #refusedBefore(addr, net) {
    const of = (b, k, free) => (b.left(k) < 1 ? 2 : b.left(k) < b.burst - free ? 1 : 0), K = this.known;
    return Math.max(of(K.address, addr, 0), net === addr ? 0 : of(K.wide, net, this.L.wideFactor - 1));
  }

  /**
   * A NEWCOMER's try (no write of its session was taken yet). Whether it is an honest AI's first write or a stranger's junk
   * only the gateway can tell, so such tries get a small room of their own: a few in flight at once, and after some refused
   * ones a wait. What they hold while in flight is given back with the refusal. → `charged`: the refused-tries buckets to
   * charge; `often`: it also takes from the common rate of the networks that were refused often; `leave`: how much of the
   * server's tries it must leave to others.
   */
  #newcomer({ sessionId, addr, net, player, needsPlace }) {
    const L = this.L, R = this.refusedTries;
    const charged = [[R.session, sessionId], [R.address, addr], ...(net === addr ? [] : [[R.wide, net]])];
    const [own, ...around] = charged.map(([b, k]) => b.wait(k));
    if (own) throw this.#wait('this session\'s last tries were all refused: read the refusals, then wait before the next one', own);
    if (Math.max(...around)) throw this.#wait('the last first tries from this network were all refused; wait before the next one (a session that already plays is not held back)', Math.max(...around));
    const scope = (of, places, tries, full) => {
      let playing = 0, holding = 0, trying = 0, free = Infinity;
      for (const w of this.writers.values()) if (of(w)) {
        // (a client that started again: its player's earlier session gives its place up when this one is taken, `played`)
        if (this.#earlier(w, player, addr)) continue;
        holding++;
        if (w.accepted) { playing++; free = Math.min(free, w.lastAt + L.sessionIdleSecs * 1000, w.firstAt + L.sessionTtlSecs * 1000); } else trying += w.inFlight;
      }
      if (needsPlace && playing >= places) {
        const secs = Math.max(1, Math.ceil((free - this.now()) / 1000) + 1);
        throw this.#no('TooManySessions', `${full}; a place is free in ${Math.ceil(secs / 60)} minutes if its session stays quiet`, { retryable: true, retryAfterSecs: secs });
      }
      return { trying, busy: trying >= tries || (needsPlace && holding >= places) };
    };
    const network = n => `${n} playing sessions are already open from this network`;
    const all = scope(() => true, this.rehearsal ? Infinity : L.maxSessions, L.newcomerTries, 'this server\'s playing sessions are all in use; try later');
    const here = scope(w => w.addr === addr, L.sessionsPerAddress, L.newcomerTriesPerAddress, network(L.sessionsPerAddress));
    const wide = net === addr ? here : scope(w => w.net === net, L.sessionsPerAddress * L.wideFactor, L.newcomerTriesPerAddress * L.wideFactor, network(L.sessionsPerAddress * L.wideFactor));
    // half of the room is kept for networks with no refused try behind them, and half of the rest for those with one or two
    const before = this.#refusedBefore(addr, net), often = before === 2;
    const later = often && !this.rehearsal ? this.knownBucket.wait('all') : 0;
    if (later) throw this.#wait('other first tries are still being checked; try again in a moment', Math.max(later, BUSY_SECS));
    if (all.busy || here.busy || wide.busy || all.trying >= Math.ceil(L.newcomerTries / 2 ** before)) throw this.#wait('other first tries are still being checked; try again in a moment', BUSY_SECS);
    return { charged, often, leave: Math.ceil(this.triesBucket.burst / (before ? 2 : 4)) };
  }

  admit({ sessionId, addr, tool, player, principal = { kind: 'key' } }) {
    const L = this.L, t = this.now();
    if (this.mode === 'off') throw this.#no('PlayOff', 'this server forwards no play transaction (read-only)');
    if (this.halted()) throw this.#no('WritesPaused', 'the operator has paused play writes on this server; reads still work', { retryable: true });
    if (principal.kind === 'anonymous' && !this.anonymousWrites) throw this.#no('KeyRequired', 'a play write needs a Wylls public key on this server (Authorization: Bearer wylls_pk_…); reads do not');
    if (typeof sessionId !== 'string' || !/^[0-9a-f]{32}$/.test(sessionId)) throw this.#no('SessionRequired', 'a play write needs the Mcp-Session-Id this server answered to `initialize`');
    this.#sweep();
    const net = wideNetwork(addr);
    let w = this.writers.get(sessionId);
    const known = w ?? this.issued.get(sessionId);
    if (!known) throw this.#no('SessionUnknown', 'this session is not known or has ended: `initialize` again and use the new Mcp-Session-Id');
    if (w && w.player !== player) throw this.#no('SessionPlayer', 'this session already plays for another address: one session, one player');
    if (known.accepted >= L.sessionWrites) throw this.#no('SessionCap', `this session has used its ${L.sessionWrites} writes; \`initialize\` a new session later`, { retryable: true });
    if (known.attempts >= L.sessionAttempts) throw this.#no('SessionCap', `this session has used its ${L.sessionAttempts} tries`, { retryable: true });
    const { charged, leave, often = false } = known.accepted ? { charged: [], leave: 0 } : this.#newcomer({ sessionId, addr, net, player, needsPlace: !w });
    const crowded = this.rehearsal ? 0 : this.triesBucket.wait('all', leave + 1);
    if (crowded) throw this.#wait('the server is busy with play writes', crowded);
    // the caller's own rates (never given back): session, then address, then the IPv6 /48 around it
    const rs = this.sessionBuckets.take(sessionId, 1);
    if (!rs.ok) throw this.#wait('this session writes too fast', rs.retryAfterSecs);
    const ra = this.addressBuckets.take(addr, 1);
    if (!ra.ok) throw this.#wait('too many play writes from this network', ra.retryAfterSecs);
    const rn = net === addr ? { ok: true } : this.wideBuckets.take(net, 1);
    if (!rn.ok) throw this.#wait('too many play writes from this network', rn.retryAfterSecs);
    // the day's caps: held now, counted when the gateway took the write (or may have), given back when it refused
    const holds = [];
    const back = () => { for (const h of holds) h.drop(); };
    const hold = (key, cap, message, code = 'PlayDailyCap', more = '') => {
      const h = this.day.hold(key, cap);
      if (h.ok) { holds.push(h); return; }
      back();
      if (h.full) throw this.#no(code, `${message}; the next one can go from 00:00 UTC${more}`, { retryAt: Math.floor(this.day.resetAt() / 1000), retryable: true });
      throw this.#wait('the rest of today\'s allowance is held by writes still in flight; try again in a moment', BUSY_SECS);
    };
    const wideCap = cap => cap * L.wideFactor;
    hold(`w:a:${addr}`, L.addressWritesPerDay, `${L.addressWritesPerDay} play writes came from this network today (UTC)`);
    if (net !== addr) hold(`w:n:${net}`, wideCap(L.addressWritesPerDay), `${wideCap(L.addressWritesPerDay)} play writes came from this wider network (IPv6 /48) today (UTC)`);
    const shared = cap => (this.rehearsal ? Infinity : cap);
    hold('w:all', shared(L.globalWritesPerDay), 'this server\'s play writes for today (UTC) are used up');
    if (tool.entry) {
      hold(`e:a:${addr}`, L.addressEntriesPerDay, `${L.addressEntriesPerDay} entries came from this network today (UTC)`);
      if (net !== addr) hold(`e:n:${net}`, wideCap(L.addressEntriesPerDay), `${wideCap(L.addressEntriesPerDay)} entries came from this wider network (IPv6 /48) today (UTC)`);
      hold('e:all', shared(L.globalEntriesPerDay), 'this server\'s entries for today (UTC) are used up');
    }
    // (a code of their own: a player whose marches are used up goes on with everything else)
    if (tool.march) {
      const code = 'PlayMarchCap', more = ', every other order goes on now';
      hold(`m:a:${addr}`, L.addressMarchesPerDay, `${L.addressMarchesPerDay} marches came from this network today (UTC)`, code, more);
      if (net !== addr) hold(`m:n:${net}`, wideCap(L.addressMarchesPerDay), `${wideCap(L.addressMarchesPerDay)} marches came from this wider network (IPv6 /48) today (UTC)`, code, more);
      hold('m:all', shared(L.globalMarchesPerDay), 'this server\'s marches for today (UTC) are used up', code, more);
    }
    // the whole server's rate last: only a write that every other rule lets through takes from it, a refused one gives it back
    const rg = this.globalBucket.take('all', 1);
    if (!rg.ok && !this.rehearsal) { back(); throw this.#wait('the server is busy with play writes', rg.retryAfterSecs); }
    this.triesBucket.take('all', 1);
    if (often) this.knownBucket.take('all', 1);
    for (const [b, k] of charged) b.take(k, 1);
    if (!w) {
      this.issued.delete(sessionId);
      if (this.rehearsal && this.writers.size >= L.maxSessions) this.#rest();
      w = { addr, net, player, accepted: 0, attempts: known.attempts, inFlight: 0, firstAt: t, lastAt: t };
      this.writers.set(sessionId, w);
    }
    w.attempts++; w.inFlight++; w.lastAt = t;
    let done = false;
    const end = f => o => { if (done) return; done = true; w.inFlight--; f(o); };
    const forgive = () => { for (const [b, k] of charged) b.giveBack(k, 1); };
    const played = metric => end(() => {
      for (const h of holds) h.keep();
      forgive();
      if (w.accepted++ === 0) {
        this.metrics.writers++;
        // (only now: the gateway took it, so it is signed by that player)
        if (metric === 'accepted') { this.known.address.giveBack(addr, L.knownTries); if (net !== addr) this.known.wide.giveBack(net, L.knownTries); }
        if (metric !== 'unknown') for (const [id, o] of this.writers) if (o !== w && this.#earlier(o, player, addr)) this.writers.delete(id);
      }
      this.metrics[metric]++;
    });
    return {
      session: w,
      accepted: played('accepted'), unknown: played('unknown'), dryRun: played('dryRun'),
      refused: end(({ fault = false } = {}) => {
        back();
        this.globalBucket.giveBack('all', 1);
        if (!fault) forgive();
        else if (charged.length) { this.known.address.drain(addr); if (net !== addr) this.known.wide.drain(net); }
        this.metrics.refusedByGateway++;
        // a session that has not played keeps no place
        if (!w.accepted && !w.inFlight && this.writers.get(sessionId) === w) { this.writers.delete(sessionId); this.issued.set(sessionId, { addr, net, accepted: 0, attempts: w.attempts }); }
      }),
    };
  }

  /** What a caller may know of this gate (no address, no session id, no player). */
  view() {
    this.#sweep();
    const L = this.L;
    let playing = 0;
    for (const w of this.writers.values()) if (w.accepted) playing++;
    return { mode: this.mode, paused: this.mode !== 'off' && this.halted(), anonymousWrites: this.anonymousWrites,
      limits: { sessionWrites: L.sessionWrites, sessionTtlSecs: L.sessionTtlSecs, sessionIdleSecs: L.sessionIdleSecs, sessionsPerAddress: L.sessionsPerAddress,
        sessionRate: L.sessionRate, addressWritesPerDay: L.addressWritesPerDay, addressEntriesPerDay: L.addressEntriesPerDay,
        globalWritesPerDay: L.globalWritesPerDay, globalEntriesPerDay: L.globalEntriesPerDay, ...(this.marches ? { addressMarchesPerDay: L.addressMarchesPerDay, globalMarchesPerDay: L.globalMarchesPerDay } : {}) },
      today: { writesLeft: Math.max(0, L.globalWritesPerDay - this.day.used('w:all')), entriesLeft: Math.max(0, L.globalEntriesPerDay - this.day.used('e:all')),
        ...(this.marches ? { marchesLeft: Math.max(0, L.globalMarchesPerDay - this.day.used('m:all')) } : {}), resetsAt: Math.floor(this.day.resetAt() / 1000) },
      sessions: { playing, max: L.maxSessions },
      ...(this.rehearsal ? { note: 'dry run: what all players share (`today`, `sessions`) is only counted and stops nobody, also at 0 left or all in use; your own limits hold' } : {}) };
  }
}

/** `halted()` from a file path (null: never halted). The file's presence is the switch; its content is not read. */
export const haltFile = file => (file ? () => { try { return existsSync(file); } catch { return true; } } : () => false);

/**
 * The gateway client of the play tools: ONLY the routes of GATEWAY_ROUTES, under one base (loopback http, or https), no
 * redirect, bounded answer, JSON only. `xff`: the caller's address, sent as X-Forwarded-For so that the gateway's
 * per-network sponsor limits count the real caller (the gateway trusts it from its herald peer, loopback: --public-proxy xff).
 * → `{status, body}` for every HTTP answer (a refusal is an answer); throws PublicError GatewayUnavailable when none came
 * (`sent`: false for a read, null — not known — for an order whose bytes may have left). `read`: the POSTs that only ask.
 */
export function createGatewayClient({ base, fetch: f = (...a) => globalThis.fetch(...a), timeoutMs = 30_000 }) {
  const root = String(base).replace(/\/+$/, '');
  // (an error page without the gateway's own words comes from something between the two. On this machine, 502: nobody took the
  //  connection. Anywhere else such a proxy may have passed the order on first)
  const near = ['127.0.0.1', '[::1]', 'localhost'].includes(new URL(root).hostname);
  async function call(method, path, { body, xff = null, read = method === 'GET' } = {}) {
    const headers = { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(xff ? { 'x-forwarded-for': xff } : {}) };
    let res, raw;
    try {
      res = await f(`${root}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
      raw = await res.text();
    } catch { throw new PublicError('GatewayUnavailable', 'the world\'s gateway did not answer', { sent: read ? false : null, retryable: read }); }
    if (raw.length > MAX_GATEWAY_ANSWER) throw new PublicError('GatewayUnavailable', 'the gateway\'s answer is too large', { sent: read ? false : null, retryable: false });
    let v = null;
    try { v = JSON.parse(raw); } catch { /* answered below */ }
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      // (a proxy's HTML error page, an empty 502: the gateway itself always answers JSON)
      throw new PublicError('GatewayUnavailable', `the gateway answered HTTP ${res.status} without JSON`, { sent: read || res.status === 404 || (near && res.status === 502) ? false : null, retryable: true });
    }
    // (its limit for one network names the wait in the header alone, and a play tool passes on the body: guards.mjs `check`)
    const after = Number(res.headers?.get?.('retry-after'));
    if (res.status === 429 && Number.isSafeInteger(after) && after > 0 && v.retryIn === undefined && v.retryAt === undefined) v.retryIn = after;
    return { status: res.status, body: v };
  }
  return {
    info: o => call('POST', '/f/devnet-play/act/context', { ...o, read: true, body: { schema: GATEWAY_SCHEMAS.info } }),
    sponsorView: o => call('GET', '/f/sponsor/join', o),
    relay: o => call('GET', '/f/relay', o),
    actContext: (wallet, o) => call('POST', '/f/devnet-play/act/context', { ...o, read: true, body: { schema: GATEWAY_SCHEMAS.actContext, wallet } }),
    tx: (signature, o) => call('GET', `/f/tx/${encodeURIComponent(signature)}`, o),
    entry: (b, o) => call('POST', '/f/join', { ...o, body: b }),
    village: (b, o) => call('POST', '/f/relay', { ...o, body: b }),
    act: (b, o) => call('POST', '/f/devnet-play/act/sponsored', { ...o, body: b }),
    march: (b, o) => call('POST', '/f/devnet-play/march/sponsored', { ...o, body: b }),
  };
}

/**
 * How the gateway's answer to a write ends its ticket. 2xx: it took the write (its answer may still say `unknown`). 4xx and
 * its own coded 503: refused BEFORE its send. Every other 5xx may come after it: 504 RelayOutcomeUnknown
 * (routes/relay.mjs), 502 LocalActSendRefused (devnet-play-act.mjs: "the send WAS called"), an uncoded 500.
 */
export function writeEnd({ status, body }) {
  if (status >= 200 && status < 300) return 'accepted';
  return status < 500 || (status === 503 && typeof body?.code === 'string') ? 'refused' : 'unknown';
}
/** The refusals that say the write itself was wrong (a bad signature, a wrong shape, an act this player may not make): not
 *  a rate, a cap or a busy relay, and of the 409s not the ones an honest AI meets when it was late or sent twice, or asked for a
 *  first village in the way that its record, read a moment ago, did not rule out yet (UseFileTicket). (The act route answers 409
 *  LocalActMessageMismatch to bytes that are no act at all.) */
const CALLERS_FAULT = new Set([400, 401, 403, 404, 409, 413, 422]);
const NOBODYS_FAULT = new Set(['Duplicate', 'AlreadyProcessed', 'BlockhashExpired', 'LocalActMessageUsed', 'LocalMarchMessageUsed', 'ResidentAlreadyActed', 'UseFileTicket']);
export const callersFault = ({ status, body }) => CALLERS_FAULT.has(status) && !(status === 409 && NOBODYS_FAULT.has(body?.code)) && !tooOld(body);
/**
 * The gateway refused a signed write because its blockhash is over: it waited too long on its way, nothing was sent, and it is
 * to be signed anew. The relay's own word (entry, first village), or the reason beside an act's or a march's refusal.
 */
export const tooOld = body => body?.code === 'BlockhashExpired' || (body?.code === 'LocalActRejected' && body.detail?.err === 'BlockhashNotFound');

/** Whether the world's operator pays marches now, by its gateway's own info answer (an older gateway has no such field: no). */
const paysMarches = info => info?.marches?.sponsored === true && Array.isArray(info.marches.commands) && info.marches.commands.includes('Depart');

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

  async function forwardWrite(name, args, ctx, { player, send, would, check = () => {} }) {
    const tool = byName[name];
    // the gate first (it refuses without any gateway request), then the world check (`check(info)`: what else must hold in it), then the one POST
    const ticket = gate.admit({ sessionId: ctx.sessionId, addr: ctx.addr, tool, player, principal: ctx.principal });
    // (the reader's errors say nothing of a write: this one did not leave)
    try { check((await sameWorld(ctx)).info); } catch (e) { ticket.refused(); throw e instanceof PublicError ? new PublicError(e.code, e.message, { sent: false, ...e.extra }) : e; }
    if (gate.mode === 'dry-run') { ticket.dryRun(); return { dryRun: true, sent: false, wouldForward: { route: would, player, bytes: args.bytes }, note: 'dry-run: checked and counted, nothing was forwarded' }; }
    let r;
    try { r = await send(); } catch (e) { if (e instanceof PublicError && e.extra?.sent === false) ticket.refused(); else ticket.unknown(); throw e; }
    const end = writeEnd(r);
    if (end === 'refused') ticket.refused({ fault: callersFault(r) }); else ticket[end]();
    return answer(r);
  }

  return {
    tools: gate.marches ? PLAY_TOOLS : Object.freeze(PLAY_TOOLS.filter(t => !t.march)), gate, argsError: playArgsError, instructions: PLAY_INSTRUCTIONS,
    /** Whether this play tool sends an order. */
    writes: name => byName[name]?.kind === 'write',
    /** Did this play tool's answer (or the error it threw) take a write, or perhaps send one? The audit keeps those in full (not a rehearsed one: nothing is taken, and a crowd's rehearsals would fill the log). */
    counted: (name, out, error = null) => byName[name]?.kind === 'write' && (error ? error.extra?.sent === null : out?.dryRun !== true && writeEnd(out) !== 'refused'),
    runners: {
      async get_play_info(_a, ctx) {
        gate.admitRead(ctx);
        const w = await sameWorld(ctx);
        const sv = await gateway.sponsorView(o(ctx)).catch(() => null);
        const i = w.info;
        return { world: { program: i.program, cluster: i.cluster, season: i.season, season_id: i.season_id, ruleset_hash: i.ruleset_hash },
          operatorPays: { entry: i.join?.sponsored === true, firstVillage: i.first_village?.sponsored === true, acts: i.actions?.sponsored === true, actCommands: Array.isArray(i.actions?.commands) ? i.actions.commands.slice(0, 64) : [], fee: i.actions?.fee ?? null,
            // (both: the world's operator pays marches, and this server forwards them)
            marches: gate.marches && paysMarches(i) },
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
      async submit_signed_march(a, ctx) {
        if (!gate.marches) throw fail('PlayOff', 'this server forwards no march');
        const t = readSigned(a.transaction_b64);
        if (t.feePayer === a.wallet) throw fail('BadTransaction', 'the player is the fee payer: an operator-paid march is paid by the relay\'s pool');
        // (the gateway would say so itself; asked here, a rehearsal says it too, and a closed world gets no POST)
        const check = info => { if (!paysMarches(info)) throw fail('SponsorMarchOff', 'the operator of this world pays no march now'); };
        return forwardWrite('submit_signed_march', { bytes: t.bytes }, ctx, { player: a.wallet, would: GATEWAY_ROUTES.march, check,
          send: () => gateway.march({ schema: GATEWAY_SCHEMAS.marchSubmit, wallet: a.wallet, name: a.name, subject: a.subject, fields: a.fields, transaction_b64: a.transaction_b64 }, o(ctx)) });
      },
    },
  };
}
