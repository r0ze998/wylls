// ⑬ RESIDENT on DEVNET, operator-paid (r0ze 2026-12-07 18:55: "item 13 devnet external residents: operator-funded on
// devnet within item-25 style daily caps"). The write path of a ⑬ external resident when its world is devnet World 3:
// the resident's own wallet holds NO SOL and is never asked for any. Every transaction it sends is paid by the world's
// operator through the gateway's item-25 sponsored routes, inside the operator's daily caps:
//
//   Join           POST /f/join (GET /f/relay first)        item25-1 (#554): the pool payer pays fee + Citizen rent;
//                                                            the wallet signs as Join authority; the SESSION in the
//                                                            Join's data is the resident's own second key (I-40)
//   first village  POST /f/relay, PlaceHome (or FileTicket)  item25-1-village (#562): once per wallet, same daily caps;
//                                                            the wallet signs as actor
//   village acts   POST /f/devnet-play/act/sponsored         item25-actions (#561): Harvest / Build / Train / Muster and
//                  (context: …-act-sponsored-context-v1)     the wide-village acts and TerritoryClaim, the session key
//                                                            signs as actor, a pool payer pays the fee only
//   a march        POST /f/devnet-play/march/sponsored      item25-depart (Q-I25-D-1 (a)), ONLY with `marches` (march.mjs,
//                  (context: as an act's)                    the client's `--marches`) and while the operator pays marches:
//                                                            the session key signs, a pool payer pays the fee and the escrow
//   the key's end  POST /f/relay, SetSession                 item25-actions: the wallet names the SAME session key again with a
//                                                            later end (`renewKey`, orderkey.mjs: the Join's are 30 days at
//                                                            most); a pool payer pays the fee only, counted as an act
//   follow         GET /f/tx/{signature}                    the chain's word (finalized), for every route above
//
// Anything else (WideClaim, outposts, a SetSession for another key — and marches without `marches`) is NOT operator-paid for a resident:
// it is refused HERE before anything is built or signed (`ResidentNotOperatorPaid`), never sent wallet-paid. A gateway
// that does not sponsor Joins, acts and first villages is refused at discovery.
//
// The bytes are the page's own: fplay.mjs `submit` (relay path: message checks, wallet signature, the relay's
// co-signature verified) for the Join and the first village; flocalplay-act.mjs `localActIntentOf` / `localActMessage`
// (the game's builder, as the devnet page) turned into the two-signer form by fsponsored-act.mjs `sponsoredActMessage`
// (the same function the gateway rebuilds and compares with) for the acts.
//
// The transaction's id is the POOL payer's signature, known only from the gateway's answer. The runner journals a
// signature BEFORE the submit (restart safety), so `send` hands it the resident's OWN signature of the message first
// (a provisional id) and this module keeps `provisional → transaction signature` in `<dir>/devnet-sigs.json`; `follow`
// reads through it. A crash between the POST and its answer leaves an id with no transaction signature: the runner
// expires that line ("expired-unknown", never sent again), the safe direction.
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import path from 'node:path';
import * as io from '../../../../permutation-server/web/frontier/fchainio.mjs';
import { submit, accountsFor, track } from '../../../../permutation-server/web/frontier/fplay.mjs';
import { seasonAddresses } from '../../../../permutation-server/web/frontier/faddr.mjs';
import { localActIntentOf, localActMessage, devnetLane } from '../../../../permutation-server/web/frontier/flocalplay-act.mjs';
import { sponsoredActMessage, DEVNET_SPONSORED_ACT_COMMANDS, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA, SPONSORED_ACT_FEE } from '../../../../permutation-server/web/frontier/fsponsored-act.mjs';
import { wireTransaction, parseMessage } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { verify } from '../../../../permutation-server/web/session.mjs';
import { encode, decode } from '../../../../permutation-server/web/sdk/base58.mjs';
import { toBase64 } from '../../../../permutation-server/web/sdk/bytes.mjs';
import { againOf, againPart } from '../../../../permutation-server/web/frontier/fagain.mjs';
import { MARCH_ORDER } from '../local/war.mjs';

export const DEVNET_INFO_SCHEMA = 'frontier-devnet-play-act-info-v1';
/** The gateway paths (under the gateway base: `https://<host>/gw` through the herald, or a gateway's own origin). */
export const PATHS = Object.freeze({ context: '/f/devnet-play/act/context', sponsored: '/f/devnet-play/act/sponsored', sponsorView: '/f/sponsor/join', tx: '/f/tx/' });
/** Orders whose transaction the operator pays on devnet (beside the Join and the first village). */
export const OPERATOR_PAID_ACTS = DEVNET_SPONSORED_ACT_COMMANDS;
/** The first village (`kind: 'home'`): PlaceHome in the heartland, FileTicket for a rim site (#562 `firstVillageOf`). */
export const FIRST_VILLAGE_ORDERS = Object.freeze(['PlaceHome', 'FileTicket']);
/**
 * The worst-case cost the operator counts for each send (join-sponsor.mjs DEVNET_WORST at devnet's 5,080 lamports a byte;
 * an act is its two signatures): the resident's OWN daily budget counts these, so it stops before the operator's cap
 * would refuse it, and never relies on the operator's cap alone.
 */
export const WORST_LAMPORTS = Object.freeze({ Join: 2_610_960, village: 7_162_640, act: SPONSORED_ACT_FEE });
/** Refusal codes after which the resident waits for the operator's next day (the caps), not the next turn. */
export const DAILY_CAP_CODES = Object.freeze(['SponsorDailyCount', 'SponsorDailySol', 'SponsorWalletLimit', 'SponsorIpLimit', 'SponsorGuestLimit',
  'SponsorActDailyCount', 'SponsorActDailySol', 'SponsorActWalletLimit', 'SponsorActIpLimit', 'SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit']);
/** The operator's limits for MARCHES alone: they stop this resident's marches until the operator's next day, and nothing else it does. */
export const MARCH_CAP_CODES = Object.freeze(['SponsorMarchDailyCount', 'SponsorMarchWalletLimit']);
/** Refusal codes that mean "the operator will not pay this, ever, for this wallet": the resident stops (it never pays itself). */
export const NEVER_PAID_CODES = Object.freeze(['SponsorJoinOff', 'SponsorActOff', 'SponsorVillageUsed', 'SponsorVillageGuestUsed', 'SponsorGuestRequired',
  'SponsorVillageGuestRequired', 'SponsorActNotSession', 'SponsorActSessionExpired']);
/** The operator's relay is out of money or busy: nothing was sent; the resident waits as long as the answer says, else `OPERATOR_WAIT_MS`, before its next send. */
export const OPERATOR_WAIT_CODES = Object.freeze(['OperatorLowFunds', 'RateLimited', 'SponsorBookUnavailable', 'SponsorActBookUnavailable', 'SponsorVillageBookUnavailable']);
export const OPERATOR_WAIT_MS = 30 * 60_000;
/**
 * The gateway had no answer from its own chain node (a provider that limits it: the answer then says for how long, up to
 * ten minutes): nothing was sent, and it is no word on the order. Asked again, as a new transaction, after that wait, else
 * after `NODE_BUSY_WAIT_MS`.
 */
export const NODE_BUSY_CODES = Object.freeze(['LocalActRpcUnavailable', 'LocalMarchRpcUnavailable', 'Unavailable']);
export const NODE_BUSY_WAIT_MS = 10_000;
/** The order waited longer than its blockhash lives: the gateway says so before it sends (#1038). No word on the order: it is made anew in the same turn. */
const tooOld = r => r.code === 'BlockhashExpired' || (r.code === 'LocalActRejected' && r.detail?.err === 'BlockhashNotFound');
/** Whether a refusal says something about the operator (its money, its limits, its node) and nothing about the order: the same order may be asked again. */
export const operatorsReason = code => [NODE_BUSY_CODES, OPERATOR_WAIT_CODES, DAILY_CAP_CODES, MARCH_CAP_CODES].some(l => l.includes(code));
/**
 * relay-pending-backoff: 503 RelayPending (permutation-gateway routes/relay.mjs requireNoUnfinalizedRelaySend) pauses
 * EVERY sponsored relay write while any earlier one has no finalized outcome — usually another resident's or player's Join a
 * few seconds old. When the signature it names is NOT the fee payer's signature of this resident's own message, nothing of
 * this resident's was sent: no refusal, no hold; the next send waits `RELAY_PENDING_WAIT_MS` (a finality is ~15–30 s on
 * devnet) and the order is asked again. When it IS ours (the gateway could not record its own submission, relay.mjs after
 * sendRawTransaction), the transaction may be on its way: `unknown`, followed by that signature, never re-sent. One that names no
 * signature but says when to ask again is about this resident's own first village: its request before waits for the draw, or what
 * became of it is not known for good yet. Nothing was sent now: no hold either, and that wait.
 */
export const RELAY_PENDING_WAIT_MS = 30_000;
/** Whether `signature` (base58) is the fee payer's (the message's first key) signature of `message`. */
export async function feePayerSigned(message, signature) {
  try { const sig = decode(String(signature)); return sig.length === 64 && await verify(parseMessage(message).accountKeys[0], message, sig); } catch { return false; }
}
/** The JST operator day of the gateway's book (join-sponsor.mjs `operatorDay`, default offset +540 min). */
export const DAY_OFFSET_MINUTES = 540;
export function operatorDay(ms, offsetMinutes = DAY_OFFSET_MINUTES) {
  const shifted = ms + offsetMinutes * 60_000;
  return { day: new Date(shifted).toISOString().slice(0, 10), endsAtMs: (Math.floor(shifted / 86_400_000) + 1) * 86_400_000 - offsetMinutes * 60_000 };
}

const isAddress = s => typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const isSignature = s => { try { return typeof s === 'string' && s.length <= 88 && decode(s).length === 64; } catch { return false; } };
const err = (code, message = code, extra = {}) => Object.assign(new Error(message), { code, ...extra });

/**
 * The herald's public reads for a devnet resident (observe.mjs `deps.getJson`): only under the ONE herald base it was
 * given (https, or loopback http), no redirects, bounded. The ③ helper (public.mjs `getJson`) stays loopback-only for
 * local worlds.
 */
export function heraldGetJson(base, { fetch: f = (...a) => globalThis.fetch(...a), ms = 10_000 } = {}) {
  const root = String(base).replace(/\/+$/, '');
  return async (url, opts = {}) => {
    if (typeof url !== 'string' || !(url === root || url.startsWith(`${root}/`))) throw new Error('not this resident\'s herald');
    const r = await (opts.fetch ?? f)(url, { signal: AbortSignal.timeout(opts.ms ?? ms), redirect: 'error', credentials: 'omit' });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    return r.json();
  };
}

/** One bounded JSON request to the gateway (no credentials, no redirects); a refusal throws `{code, status, refused, detail}` and the wait it names, `retryAt` or `retryIn` (fagain.mjs). */
export async function gatewayJson(base, p, { method = 'GET', body, fetch: f = (...a) => globalThis.fetch(...a), timeoutMs = 30_000, now = () => Date.now() } = {}) {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), timeoutMs);
  let res, raw;
  try {
    res = await f(`${base}${p}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: abort.signal });
    raw = await res.text();
  } catch { throw err('GatewayNoAnswer', 'the gateway did not answer'); } finally { clearTimeout(timer); }
  if (typeof raw !== 'string' || raw.length > 64 * 1024) throw err('GatewayNoAnswer', 'the gateway answer is too large');
  let v; try { v = JSON.parse(raw); } catch { throw err('GatewayNoAnswer', 'the gateway answer is not JSON'); }
  if (!res.ok) throw err(typeof v?.code === 'string' ? v.code.slice(0, 64) : 'GatewayRefused', typeof v?.error === 'string' ? v.error.slice(0, 300) : `HTTP ${res.status}`,
    { refused: true, status: res.status, ...againOf(v, res.headers, now()), detail: v?.detail ?? null });
  return v;
}

/**
 * The world as the devnet gateway says it serves it, and whether its operator pays for a resident's whole start:
 * → `{identity, rulesetHash, lane, info, sponsorView}`; throws `{code: 'DevnetNotOperatorPaid' | 'DevnetGatewayWrong', why}`.
 * `expect` (optional): `{program, season}` pins from the operator's runbook — another program or Season is refused.
 */
export async function discoverDevnet({ gateway, wallet, expect = null, fetch: f } = {}) {
  const info = await gatewayJson(gateway, PATHS.context, { method: 'POST', body: { schema: DEVNET_INFO_SCHEMA }, fetch: f });
  if (info?.schema !== DEVNET_INFO_SCHEMA || info.cluster !== 'devnet' || !isAddress(info.program) || !isAddress(info.season) || typeof info.season_id !== 'string'
      || typeof info.ruleset_hash !== 'string' || !/^[0-9a-f]{64}$/.test(info.ruleset_hash)) throw err('DevnetGatewayWrong', 'the gateway does not serve a devnet play lane');
  if (expect?.program && expect.program !== info.program) throw err('DevnetGatewayWrong', `the gateway serves program ${info.program}, not the expected ${expect.program}`);
  if (expect?.season && expect.season !== info.season) throw err('DevnetGatewayWrong', `the gateway serves Season ${info.season}, not the expected ${expect.season}`);
  if (seasonAddresses(info.program, info.season_id).season !== info.season) throw err('DevnetGatewayWrong', 'the Season address does not derive from the program and Season id');
  const missing = [];
  if (info.join?.sponsored !== true) missing.push('Join (--sponsor-join)');
  if (info.first_village?.sponsored !== true) missing.push('the first village (--sponsor-first-village)');
  if (info.actions?.sponsored !== true) missing.push('village acts (--sponsor-acts)');
  if (missing.length) throw err('DevnetNotOperatorPaid', `this gateway's operator does not pay for ${missing.join(', ')}: a devnet resident never pays from its own wallet, so it does not start`);
  const sponsorView = await gatewayJson(gateway, PATHS.sponsorView, { fetch: f }).catch(() => null);
  const identity = Object.freeze({ address: wallet, programId: info.program, seasonAddress: info.season, cluster: 'devnet' });
  const extra = Array.isArray(info.commands) ? info.commands : [];
  return { identity, rulesetHash: info.ruleset_hash, lane: devnetLane(info.season_id, { extra }), info, sponsorView, acts: Object.freeze([...(info.actions.commands ?? [])]) };
}

/** `<dir>/devnet-sigs.json`: provisional id (the resident's own signature) → the transaction's signature. Written atomically. */
export function createSigMap(dir) {
  const file = path.join(dir, 'devnet-sigs.json');
  let map = {};
  if (existsSync(file)) { const j = JSON.parse(readFileSync(file, 'utf8')); if (j?.schema !== 'ws13-devnet-sigs-v1' || typeof j.map !== 'object') throw new Error('devnet-sigs.json: not a ws13-devnet-sigs-v1 file'); map = j.map; }
  const save = () => { const tmp = `${file}.tmp`; writeFileSync(tmp, `${JSON.stringify({ schema: 'ws13-devnet-sigs-v1', map })}\n`, { mode: 0o600 }); renameSync(tmp, file); };
  return { get: k => map[k] ?? null, set: (k, v) => { map[k] = v; const ks = Object.keys(map); if (ks.length > 4096) for (const x of ks.slice(0, ks.length - 4096)) delete map[x]; save(); }, file };
}

/**
 * The resident's OWN daily limits (its choice, on top of the operator's caps): at most `maxSends` operator-paid sends and
 * `maxLamports` (counted at the worst case, WORST_LAMPORTS) per operator day, and `minGapMs` between two sends. Kept in
 * `<dir>/devnet-budget.json` (a restart does not reset the day). `pausedUntilMs`: an operator cap said "used up today"
 * (its retryAt), or the resident's own limits are spent — nothing is sent before then.
 */
export function createBudget({ dir, maxSends = 48, maxLamports = 20_000_000, minGapMs = 20_000, now = () => Date.now() }) {
  const file = dir ? path.join(dir, 'devnet-budget.json') : null;
  let s = null;
  if (file && existsSync(file)) { const j = JSON.parse(readFileSync(file, 'utf8')); if (j?.schema === 'ws13-devnet-budget-v1') s = j; }
  const save = () => { if (!file) return; const tmp = `${file}.tmp`; writeFileSync(tmp, `${JSON.stringify(s)}\n`, { mode: 0o600 }); renameSync(tmp, file); };
  const today = () => {
    const { day, endsAtMs } = operatorDay(now());
    if (!s || s.day !== day) { s = { schema: 'ws13-devnet-budget-v1', day, sends: 0, lamports: 0, lastSendMs: s?.lastSendMs ?? 0, pausedUntilMs: Math.max(0, s?.pausedUntilMs ?? 0), why: s?.why ?? null }; save(); }
    return endsAtMs;
  };
  return {
    limits: Object.freeze({ maxSends, maxLamports, minGapMs }),
    /** null when one send of `worst` lamports may go now; else `{untilMs, why}`. */
    check(worst) {
      const endsAtMs = today(), t = now();
      if (s.pausedUntilMs > t) return { untilMs: s.pausedUntilMs, why: s.why ?? 'paused' };
      if (s.sends + 1 > maxSends) return { untilMs: endsAtMs, why: `my own limit of ${maxSends} operator-paid sends today is used` };
      if (s.lamports + worst > maxLamports) return { untilMs: endsAtMs, why: `my own limit of ${maxLamports} lamports of operator money today would be passed` };
      if (t - s.lastSendMs < minGapMs) return { untilMs: s.lastSendMs + minGapMs, why: `my own gap of ${minGapMs} ms between sends` };
      return null;
    },
    /** Count one send (before its bytes leave: a crash after this over-counts, the safe direction). */
    spend(worst) { today(); s.sends += 1; s.lamports += worst; s.lastSendMs = now(); save(); },
    /** Give one send back: the gateway answered a refusal BEFORE sending anything (the gap stays: no hammering). */
    refund(worst) { today(); s.sends = Math.max(0, s.sends - 1); s.lamports = Math.max(0, s.lamports - worst); save(); },
    pause(untilMs, why) { today(); s.pausedUntilMs = Math.max(s.pausedUntilMs, untilMs); s.why = why; save(); },
    view() { today(); return { day: s.day, sends: s.sends, lamports: s.lamports, pausedUntilMs: s.pausedUntilMs, why: s.pausedUntilMs > now() ? s.why : null }; },
  };
}

/** The chain's word on a transaction (`GET /f/tx/`, asked once): `'landed' | 'failed' | null` (pending, or not known). */
export async function txWord(signature) {
  const r = await track(signature, { tries: 1, every: 0, read: s => io.txStatus(s) });
  return r.ok && r.state === 'landed' ? 'landed' : r.state === 'failed' ? 'failed' : null;
}

/**
 * The worst-case lamports the operator counts for `order` (null: not an operator-paid order of a resident; a march's: march.mjs `worst`).
 * `rent`: that of a request which ended without a village lies in the resident's record; the next request uses it and costs the fee alone.
 */
export function worstOf(order, { holding = false, rent = false } = {}) {
  if (order.name === 'Join') return WORST_LAMPORTS.Join;
  if (FIRST_VILLAGE_ORDERS.includes(order.name)) return holding ? null : rent && order.name === 'FileTicket' ? WORST_LAMPORTS.act : WORST_LAMPORTS.village;
  if (OPERATOR_PAID_ACTS.includes(order.name)) return WORST_LAMPORTS.act;
  return null;
}

/**
 * The devnet write path for ONE resident: `{send, follow}` in the runner's contract (runner.mjs `localStep`).
 * `wallet`: `{address, signMessage}` (the Join authority and first village's actor; holds no SOL);
 * `session`: `{address, signMessage}` (the session key the Join names; signs every act).
 * `world`: discoverDevnet's answer. `hasHolding()`: whether the resident holds a village now (its first is sponsored once); `hasRent()`: `worstOf`'s `rent`.
 * `marches`: the march port (march.mjs createDevnetMarches), or null (the default): then a march is refused here.
 */
export function createDevnetTransport({ gateway, world, wallet, session, budget, sigs, hasHolding = () => false, hasRent = () => false, marches = null, log = () => {}, followTries = 12, followEveryMs = 2500, relayPendingWaitMs = RELAY_PENDING_WAIT_MS, now = () => Date.now(), fetch: f = (...a) => globalThis.fetch(...a) }) {
  if (wallet.address === session.address) throw new Error('the session key must not be the wallet (a sponsored act is signed by the session key)');
  const { identity, rulesetHash, lane } = world;
  io.setRelay(gateway);
  const pin = io.setPin({ programId: identity.programId, cluster: 'devnet', seasonId: lane.seasonId, seasonAddress: identity.seasonAddress, rulesetHash });
  const A = pin.addresses;
  const keyed = k => ({ publicKey: k.address, sign: async m => k.signMessage(m) });
  const no = (code, detail = null, extra = {}) => ({ outcome: 'refused', code, signature: null, detail, holdNotSent: true, ...extra });

  /** The relay path (fplay.mjs `submit`): Join, first village. `onSigned` gets the wallet's signature first. */
  const viaRelay = async (order, onSigned) => {
    let provisional = null, signedMessage = null;
    const signer = { session: { publicKey: wallet.address, sign: async m => { const s = wallet.signMessage(m); signedMessage = m; provisional = encode(s); await onSigned(provisional); return s; } } };
    let req;
    if (order.name === 'Join') {
      const faction = order.fields.faction;
      req = { name: 'Join', accounts: accountsFor('Join', { addresses: A, wallet: wallet.address, faction, profile: pin.profile }),
        fields: { faction, session: Uint8Array.from(decode(session.address)), session_expiry: BigInt(order.fields.session_expiry) }, signer };
    } else if (order.name === 'PlaceHome') {
      const h = order.v.holding;
      req = { name: 'PlaceHome', accounts: accountsFor('PlaceHome', { addresses: A, wallet: wallet.address, actor: wallet.address, holding: h, faction: order.v.faction, profile: pin.profile }),
        fields: { p: h.p, q: h.q, site: h.site }, signer };
    } else if (order.name === 'SetSession') {
      req = { name: 'SetSession', accounts: accountsFor('SetSession', { addresses: A, wallet: wallet.address }), fields: { session: Uint8Array.from(decode(session.address)), expiry: BigInt(order.fields.expiry) }, signer };
    } else {
      req = { name: 'FileTicket', accounts: accountsFor('FileTicket', { addresses: A, wallet: wallet.address, actor: wallet.address, sites: order.v.sites, profile: pin.profile }),
        fields: order.fields, signer };
    }
    const r = await submit(req);
    if (!r.ok) {
      // (relay-pending-backoff: another send's finality pauses the relay — ours was not sent, ask again soon; or the
      //  gateway names OUR transaction — it may have left: unknown, followed by it; a RelayPending naming nothing: as before)
      if (r.code === 'RelayPending' && provisional && signedMessage && typeof r.signature === 'string') {
        if (await feePayerSigned(signedMessage, r.signature)) {
          sigs.set(provisional, r.signature);
          return { outcome: 'unknown', code: 'RelayPending', signature: provisional, txSignature: r.signature, detail: r.error ? String(r.error).slice(0, 300) : null };
        }
        return { outcome: 'refused', code: 'RelayPending', signature: provisional, notSent: true, passing: true, waitMs: relayPendingWaitMs,
          detail: `another relay send (${String(r.signature).slice(0, 100)}) has no finalized outcome yet: nothing of mine was sent` };
      }
      // (a refusal the relay answered before sending: nothing reached the chain; a signature made and no answer: unknown.
      //  launch-lane3, 2026-12-26: and so is a server error. The relay says 504 RelayOutcomeUnknown once the bytes may have
      //  left, and names the transaction; a server in between gives up without a code. Only the relay's own coded 503 comes
      //  before its send — `Unavailable` is the relay's own when it has its reason and a wait with it: a first village asked
      //  for before its node has seen the Join. A name that is not the payer's signature of this very message is not followed.)
      const relaysOwn = r.httpStatus === 503 && (r.code !== 'Unavailable' || (Number.isSafeInteger(r.retryIn) && r.error !== 'HTTP 503'));
      const mayHaveLeft = r.httpStatus ? r.httpStatus >= 500 && !relaysOwn : !['MessageRefused', 'BuildFailed', 'TooLarge', 'NoPin'].includes(r.code);
      if (provisional && mayHaveLeft) {
        const tx = typeof r.signature === 'string' && await feePayerSigned(signedMessage, r.signature) ? r.signature : null;
        if (tx) sigs.set(provisional, tx);
        return { outcome: 'unknown', code: r.code ?? 'RelayNoAnswer', signature: provisional, ...(tx ? { txSignature: tx } : {}), detail: r.error ? String(r.error).slice(0, 300) : null };
      }
      const again = againPart(r), notYet = r.code === 'RelayPending' && Object.keys(again).length > 0;
      return { outcome: 'refused', code: r.code ?? 'RelayRefused', signature: provisional, detail: r.error ? String(r.error).slice(0, 300) : null, holdNotSent: !provisional && !operatorsReason(r.code), notSent: true, ...(tooOld(r) || notYet ? { passing: true } : {}), ...(r.tries > 1 ? { tries: r.tries } : {}), ...again };
    }
    sigs.set(provisional, r.signature);
    return { outcome: 'sent', code: null, signature: provisional, txSignature: r.signature, detail: null };
  };

  /** The two-signer act (#561): context → the game's wallet-paid message → its sponsored form → the session's signature → ONE POST. */
  const viaSponsoredAct = async (order, onSigned) => {
    let intent, ctx, message;
    try {
      intent = localActIntentOf(order.name, order.v, order.fields, wallet.address);
      ctx = await gatewayJson(gateway, PATHS.context, { method: 'POST', body: { schema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet: wallet.address }, fetch: f, now });
      if (ctx?.wallet !== wallet.address || !isAddress(ctx.fee_payer) || !isAddress(ctx.blockhash?.hash)) throw err('BadSponsoredContext');
      if (ctx.fee !== undefined && Number(ctx.fee) > WORST_LAMPORTS.act) throw err('BadSponsoredContext', `the gateway names a fee of ${ctx.fee} lamports`);
      const walletMessage = localActMessage(intent, identity, rulesetHash, ctx.blockhash.hash, lane);
      message = sponsoredActMessage(walletMessage, { programId: identity.programId, wallet: wallet.address, session: session.address, feePayer: ctx.fee_payer });
    } catch (e) { return no(e.code ?? 'SponsoredActBuildFailed', String(e.message ?? e).slice(0, 300), { notSent: true, holdNotSent: !operatorsReason(e.code), ...againPart(e) }); }
    const sig = session.signMessage(message), provisional = encode(sig);
    await onSigned(provisional);   // (a throw: nothing is submitted)
    const wire = wireTransaction(message, { [session.address]: sig });
    try {
      const a = await gatewayJson(gateway, PATHS.sponsored, { method: 'POST', fetch: f, now,
        body: { schema: DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA, wallet: wallet.address, name: intent.name, subject: intent.subject, fields: intent.fields, transaction_b64: toBase64(wire) } });
      if (!isAddress(a?.signature) && !(typeof a?.signature === 'string' && a.signature.length >= 64 && a.signature.length <= 100)) throw err('BadSponsoredSubmitted');
      sigs.set(provisional, a.signature);
      return { outcome: 'sent', code: null, signature: provisional, txSignature: a.signature, detail: null };
    } catch (e) {
      // (the gateway's refusals before its send cost nobody anything — every Sponsor* code, the shape and session checks,
      //  a failed simulation, a node of its own that did not answer; anything else after the POST began may have reached
      //  the chain, and so have bytes it knows from before (LocalActMessageUsed): unknown, never re-sent, and followed by
      //  the transaction's signature where the answer names it)
      const before = e.refused === true && (String(e.code).startsWith('Sponsor') || ['LocalActInvalid', 'LocalActSigner', 'LocalActMessageMismatch', 'LocalActRejected',
        'LocalActRpcUnavailable', 'LocalActNotAllowed', 'LocalActShape', 'LocalActCitizen', 'LocalActHolding', 'LocalActWideHolding', 'LocalActNotYourVillage', 'LocalActProvinceAbsent',
        'BadRequest', 'RateLimited', 'OperatorLowFunds', 'NotFound'].includes(e.code));
      if (before) return { outcome: 'refused', code: e.code, signature: provisional, notSent: true, detail: String(e.message ?? '').slice(0, 300), ...againPart(e), ...(tooOld(e) ? { passing: true } : {}),
        ...(e.code === 'LocalActRejected' && e.detail ? { detail: JSON.stringify(e.detail).slice(0, 300) } : {}) };
      const tx = isSignature(e.detail?.signature) ? e.detail.signature : null;
      if (tx) sigs.set(provisional, tx);
      return { outcome: 'unknown', code: e.code ?? 'GatewayNoAnswer', signature: provisional, ...(tx ? { txSignature: tx } : {}), detail: String(e.message ?? '').slice(0, 300) };
    }
  };

  /** Follow by the chain's word: `'landed' | 'failed' | null` (pending, unknown, or no transaction signature known). */
  //  (a march: by its book and the herald too, march.mjs — its answer may be lost while the army is on its way)
  const follow = async (provisional, name = null) => {
    if (name === MARCH_ORDER && marches) return marches.follow(provisional);
    const tx = sigs.get(provisional);
    return tx ? txWord(tx) : null;
  };

  /**
   * ONE order in the runner's contract → `{outcome: 'landed'|'failed'|'refused'|'unknown', code, signature, detail, holdNotSent?}`.
   * The resident's budget is asked first; a send is counted before its bytes leave.
   */
  const send = async (order, { onSigned }) => {
    const march = order.name === MARCH_ORDER && marches !== null;
    const worst = march ? marches.worst() : worstOf(order, { holding: hasHolding(), rent: hasRent() });
    if (worst === null) return no('ResidentNotOperatorPaid', march ? 'the operator pays no march of mine now' : `${order.name} is not operator-paid on devnet (Join, the first village and ${OPERATOR_PAID_ACTS.join(' / ')} are): a devnet resident never sends it from its own wallet`);
    if (!march && !FIRST_VILLAGE_ORDERS.includes(order.name) && order.name !== 'Join' && !world.acts.includes(order.name)) return no('ResidentNotOperatorPaid', `this gateway pays no fee for ${order.name}`);
    return paid(worst, march ? marches.check : null, () => (march ? marches.send(order, { onSigned, onSent: (own, tx) => sigs.set(own, tx) })
      : order.name === 'Join' || FIRST_VILLAGE_ORDERS.includes(order.name) ? viaRelay(order, onSigned) : viaSponsoredAct(order, onSigned)));
  };
  /**
   * launch-lane3 (2026-12-26): the session key gets a later end, `end` (unix seconds): this wallet's SetSession for the same
   * key, one operator-paid send of this resident's day → as `send` answers. No decision of the brain's, and in no journal:
   * asked again it sets the same key once more, which changes nothing but the end.
   */
  const renewKey = end => paid(WORST_LAMPORTS.act, null, () => viaRelay({ name: 'SetSession', fields: { expiry: end } }, async () => {}));

  /** One operator-paid send, `go()`: the budget before it, what its refusal asks for after it, and its end on the chain. */
  const paid = async (worst, check, go) => {
    const wait = budget.check(worst) ?? check?.() ?? null;
    if (wait) return no('ResidentBudget', wait.why, { untilMs: wait.untilMs });
    budget.spend(worst);
    const r = await go();
    /** Until when a refusal says to wait (ms); null when it names no wait. */
    const named = Number.isSafeInteger(r.retryAt) ? r.retryAt * 1000 : Number.isSafeInteger(r.retryIn) ? now() + r.retryIn * 1000 : null;
    if (r.outcome === 'refused' && MARCH_CAP_CODES.includes(r.code)) {
      const until = named ?? operatorDay(now()).endsAtMs;
      marches?.pause(until, `the operator's limit on marches: ${r.code}`);
      r.passing = true;
      log('budget', { what: 'marches-paused', code: r.code, until: new Date(until).toISOString(), why: 'the operator\'s limit on marches answered: no march is sent before it resets; everything else goes on' });
    }
    if (r.outcome === 'refused' && DAILY_CAP_CODES.includes(r.code)) {
      const until = named ?? operatorDay(now()).endsAtMs;
      budget.pause(until, `the operator's cap: ${r.code}`);
      r.passing = true;
      log('budget', { what: 'paused', code: r.code, until: new Date(until).toISOString(), why: 'the operator\'s daily cap answered: nothing is sent before it resets' });
    }
    if (r.notSent) budget.refund(worst);
    if (r.outcome === 'refused' && OPERATOR_WAIT_CODES.includes(r.code)) {
      const until = named ?? now() + OPERATOR_WAIT_MS;
      budget.pause(until, `the operator's relay: ${r.code}`);
      r.passing = true;
      log('budget', { what: 'paused', code: r.code, until: new Date(until).toISOString(), why: 'the operator\'s relay cannot pay now (nothing was sent): the next send waits' });
    }
    if (r.outcome === 'refused' && NODE_BUSY_CODES.includes(r.code)) {
      const until = named ?? now() + NODE_BUSY_WAIT_MS;
      budget.pause(until, `the gateway's own node is busy: ${r.code}`);
      r.passing = true;
      log('budget', { what: 'paused', code: r.code, until: new Date(until).toISOString(), why: 'the gateway\'s own node did not answer it (nothing was sent): the order is asked again after this wait, no hold' });
    }
    const until = Number.isSafeInteger(r.waitMs) ? now() + r.waitMs : r.code === 'RelayPending' ? named : null;
    if (r.outcome === 'refused' && r.passing === true && until !== null) {
      budget.pause(until, `the operator's relay waits for an earlier send's end: ${r.code}`);
      log('budget', { what: 'paused', code: r.code, until: new Date(until).toISOString(), why: 'what became of an earlier send is not known for good yet (nothing of mine was sent now): the order is asked again after this short wait, no hold' });
    }
    if (r.outcome === 'refused' && NEVER_PAID_CODES.includes(r.code)) r.stop = `the operator does not pay this for my wallet (${r.code}${r.tries ? `, all ${r.tries} requests for a first village are used` : ''}); a devnet resident never pays from its own wallet`;
    if (r.outcome !== 'sent') return r;
    let st = null;
    for (let i = 0; i < followTries && st === null; i++) { if (i) await new Promise(res => setTimeout(res, followEveryMs)); st = await follow(r.signature).catch(() => null); }
    return { outcome: st ?? 'unknown', code: st === 'failed' ? 'TransactionFailed' : null, signature: r.signature, detail: `transaction ${r.txSignature}` };
  };

  return { send, renewKey, follow, pin };
}
