import { profileForSeason } from '../../../client/src/frontier/profile.mjs';
// Sponsored player transactions (contract §8.3, §9.4):
//
//   GET  /f/relay [?citizen=]  {feePayer, blockhash, lastValidBlockHeight, programId, quota: {left, resetsAt}}
//   POST /f/relay {tx, requester?, requesterSig?, citizen?}   one player shape (not Join) or one settle shape → {ok, signature}
//                   (item25-actions: on a live cluster's public listener only with --sponsor-acts, fee only, inside the
//                   operator's book: withActSponsor)
//                   (a settle is charged to `citizen` when `requester` signed the message and is, on chain,
//                   that Citizen's wallet or unexpired session key; else to the client-address bucket)
//   POST /f/join  {tx, invite?, guest?, guestSig?}  the wallet-signed Join → {ok, signature}
//                   (item25-1: with --sponsor-join, inside the operator's daily caps and per-wallet / per-address /
//                   per-guest-key limits, join-sponsor.mjs; without it a live cluster's public listener pays for none)
//   GET  /f/sponsor/join                            {on, day, resetsAt, available, retryAt?, requireGuest, firstVillage?} | {on: false}
//   (item25-1-village: with --sponsor-first-village too, POST /f/relay's PlaceHome / FileTicket of a Citizen that has no
//    holding yet — the player's FIRST village — goes through the same book, in the same daily caps, until the wallet has
//    had one; body {tx, guest?, guestSig?}. Who holds nothing of what was asked for (a lost draw, a failed request) may ask
//    again, a few times in all: reserveVillage. Any other village keeps the ordinary path, as before.)
//
// Order of checks (each refusal costs nobody anything): exact parse → shape
// allowlist (sdk shapes.mjs: prefix, CU price 0, L(kind), accounts, signers;
// a Reveal is 400 UseRevealRoute) → the fee payer is the pool's and the
// season is this one → the authority's signature → replay and the signer's
// rate limit → the quota (checked, not spent) → co-sign → simulate with
// signatures, reading the fee payer's post-balance → the drain guard →
// charge the quota → durably record the signed attempt → send. With
// `ctx.residents` (NFT-bound residents), the signing key must act for the
// resident's current holder, checked after the replay claim and again right
// before the send. A failed simulation charges nothing and sends nothing.
// Once sendRawTransaction is called, an RPC error does not prove that nothing
// landed; the charged quota and signed signature remain for reconciliation.
// GET /f/tx/{signature} reports the chain status.
// fix-relay-403: with --sponsor-join on a live cluster, the public POST /f/relay answers 403 SponsorActOff outside the
// operator's caps (refusePublicRelayOutsideCap). What the operator does pay for there needs a blockhash from GET /f/relay
// that is still fresh, else 409 BlockhashExpired and nothing is sent (requireFreshBlockhash).
import { createHash } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { encode as base58 } from '../../../client/src/base58.mjs';
import { fromBase64 } from '../../../client/src/bytes.mjs';
import { classify, FILE_TICKET_TAG, JOIN_TAG, PLACE_HOME_TAG, relayLoadedLimit } from '../../../client/src/frontier/shapes.mjs';
import { pubkeyBytes, wireTransaction } from '../../../client/src/solana-tx.mjs';
import { signTalk as signEd25519, verifyTalk as verifyEd25519 } from '../../../client/src/talk-node.mjs';
import { parseWire, signatureOf, signedBy } from '../../cosign.mjs';
import { RouteError } from '../../routes/errors.mjs';
import { simulateWatching } from '../chain.mjs';
import { markOperatorMember } from './prize.mjs';
import { addressBucket } from '../../guards.mjs';
import { chargedTo, dailyTxs, dayEnd, gameDay } from '../quota.mjs';
import { allowanceFor, checkRelayShape, CITIZEN_RENT, drainGuard, feeOf, HOLDING_RENT, lamportsPerDay, quotaKeyOf } from '../shapes.mjs';
import { decodeAccount, layoutOf } from '../../../client/src/frontier/codec.mjs';
import { bellAt, residentTurnOf, ResidentTurnError, RESIDENT_ALREADY_ACTED } from '../resident-turns.mjs';
import { fateOf, slotFloorOf } from '../agent/fate.mjs';
import { RELAY_OUTCOMES, TX_LIFETIME_BLOCKS, busyPayers, isOldVillage, isOpen, isPaidVillage, isVillage, landingFloor, openAttempts, pruneClosed } from '../relay-attempts.mjs';
import { measureOrder } from '../payer-measure.mjs';
import { giveBack, giveOldVillageBack } from '../join-sponsor.mjs';
export { residentTurnOf };

/** Per-signer limits (on top of the per-address ones and the quotas). */
export const FRONTIER_SIGNER_LIMITS = Object.freeze({ relay: { burst: 24, perSecond: 1 }, join: { burst: 4, perSecond: 0.05 } });

/** `tx` (parsed) with `keypairs` (web3.js) signing in their signer positions; the wire bytes. */
export function signAs(tx, keypairs) {
  const sigs = [...tx.signatures];
  for (const kp of keypairs) {
    const i = tx.signers.indexOf(kp.publicKey.toBase58());
    if (i < 0) throw new Error(`${kp.publicKey.toBase58()} is not a signer of this transaction`);
    sigs[i] = signEd25519(tx.message, kp);
  }
  return wireTransaction(tx.message, sigs);
}

/** A settle request's requester: its key if it signed the transaction's message with it, else null (anonymous). */
function requesterOf(tx, b) {
  if (b.requester === undefined && b.requesterSig === undefined) return null;
  let ok = false;
  try {
    const sig = fromBase64(String(b.requesterSig ?? ''));
    ok = sig.length === 64 && verifyEd25519(tx.message, sig, pubkeyBytes(b.requester));
  } catch { ok = false; }
  if (!ok) throw new RouteError(400, 'requesterSig must be the requester\'s ed25519 signature of the transaction message', 'BadSignature');
  return String(b.requester);
}

/**
 * fix-relay-403 (r0ze Q-I25-1V-1 (a), 2026-12-07): with --sponsor-join on a live cluster the relay's pool is funded for the
 * operator's capped Joins, so the PUBLIC POST /f/relay pays for nothing outside those caps — 403 SponsorActOff for every
 * player and settle shape that does not go through the operator's book (item25-1-village's sponsored first village is
 * checked before this; item25-actions' --sponsor-acts routes the rest through the book and lifts this). Before, a funded
 * pool paid any shape within the per-Citizen quota, outside the daily caps (reports/verify-pr554.md). Localnet, the
 * operator listener and a gateway without --sponsor-join: as before.
 */
export function refusePublicRelayOutsideCap(ctx, req) {
  const cfg = ctx.cfg ?? {};
  if (req.surface !== 'public' || cfg.cluster === 'localnet' || cfg.sponsorJoin !== true || cfg.sponsorActs === true) return;
  throw new RouteError(403, 'relay refused: this relay pays only for the operator\'s capped sponsored Joins on this cluster (--sponsor-join); other commands are wallet-paid', 'SponsorActOff');
}

/**
 * The Citizen a verified requester acts for: `citizenAddr` (from the body)
 * is this season's canonical Citizen of its stored wallet, and the
 * requester is that wallet or its unexpired session key. Anything else is
 * null: the request is then anonymous (the client-address bucket), never a
 * bucket of the requester's own (integ-W2 review of W2-D).
 */
async function requesterCitizen(ctx, requester, citizenAddr) {
  if (!requester || typeof citizenAddr !== 'string') return null;
  let c;
  try { c = await ctx.chain.citizen(citizenAddr); } catch { return null; }
  if (!c) return null;
  const wallet = base58(c.WALLET);
  if (ctx.addresses.citizen(wallet) !== citizenAddr) return null;
  // A resident's Citizen counts only for its current holder or that holder's current session.
  if (await residentRefusal(ctx, citizenAddr, requester)) return null;
  if (wallet === requester) return citizenAddr;
  const clock = await ctx.chain.clock();
  const sessionLive = base58(c.SESSION) === requester && BigInt(c.SESSION_EXPIRY) > BigInt(clock.unixTimestamp);
  return sessionLive ? citizenAddr : null;
}

/**
 * NFT-bound residents (optional `ctx.residents`, permutation-nft-resident-spike
 * src/resident-gate.mjs): the refusal code when `actor` may not act for
 * `citizen` now, else null. Without `ctx.residents`, or for a Citizen that is
 * no resident, nothing changes. The gate reads the chain on every call; a
 * gate that fails is a refusal (ResidentUnverified), never a pass.
 */
export async function residentRefusal(ctx, citizen, actor) {
  if (!ctx.residents || !citizen || !actor) return null;
  try {
    const r = ctx.residents.check ? await ctx.residents.check({ citizen, actor }) : { ok: await ctx.residents.mayAct({ citizen, actor }) };
    return r.ok ? null : (r.code ?? 'ResidentHolderChanged');
  } catch {
    return 'ResidentUnverified';
  }
}

const residentRouteError = code => new RouteError(403, `relay refused: this key does not act for the resident's current holder now (${code})`, code);

/** A Citizen's sponsored transactions left today (`{left, resetsAt}`): the agent wallet reads it before a paid model call. */
export async function citizenQuota(ctx, citizen) {
  const frame = await quotaFrame(ctx);
  const { left, resetsAt } = ctx.quota.status(`citizen:${citizen}`, frame);
  return { left, resetsAt };
}

const residentTurnRouteError = e => (e instanceof ResidentTurnError
  ? new RouteError(e.code === RESIDENT_ALREADY_ACTED ? 409 : 503, `relay refused: ${e.message}`, e.code, e.extra)
  : e);

// (Q-RPB-1 ★(c)) scope pending-finality blocking per fee payer; legacy persisted entries without feePayer block any payer.
const attemptMatchesPayer = (attempt, feePayer) => !attempt.feePayer || !feePayer || attempt.feePayer === feePayer;

/**
 * Close each `[attempt, outcome, place]` with its final outcome, in one save; a save that fails leaves all of them open. A
 * free Join or first village that never landed (`expired`: proven, Q-RPB-2 ★(a)) gives its place back in the same save, so
 * once: its receipt leaves the record with it, and `gaveBack` stays. `place`: what `placeFree` said about it.
 */
function closeAttempts(ctx, closed) {
  const undo = [], returned = [], { state } = ctx.store;
  for (const [attempt, outcome, place = null] of closed) {
    const before = { ...attempt };
    undo.push(() => { for (const k of Object.keys(attempt)) delete attempt[k]; Object.assign(attempt, before); });
    if (outcome === 'expired' && (attempt.sponsored || isOldVillage(attempt))) {
      const back = place && (attempt.sponsored ? giveBack(state, attempt.sponsored, { most: returnsOf(ctx) }) : giveOldVillageBack(state, place.wallet));
      attempt.gaveBack = Boolean(back);
      if (back) { undo.push(back); returned.push(attempt); }
    }
    attempt.status = 'finalized'; attempt.outcome = outcome;
    delete attempt.sponsored;
  }
  try { ctx.store.save(); } catch (e) { undo.reverse().forEach(f => f()); throw e; }
  for (const a of returned) ctx.log?.(`f/relay: the operator-paid ${a.kind} ${a.signature} never landed (proven); its place is free again`);
}

/** How many places one network gets back a day: as many again as it has (its Joins and its first villages). */
const returnsOf = ctx => 2 * (ctx.joinSponsor?.limits.perIp ?? 0);
/** Whether `attempt` was counted as a free Join or first village: by its receipt, or as an old gateway's village (if any was ever counted). */
const owesPlace = (ctx, attempt) => attempt.sponsored !== undefined || (isOldVillage(attempt) && Boolean(ctx.store.state.sponsorVillageDone));
/** A Citizen's `TICKET_BELL` without a ticket, and the `FLAGS` of one that has a village or ever had one (frontier-abi player.rs:
 * FIRST_HOLDING_FINAL, PROVISIONAL, REFUGEE and HOME_GRANTED). The program leaves one of them when a village is lost, so that is seen too;
 * only one that a better request pushes out within its own draw leaves none: its place was never decided, and its rent is back. */
const NO_TICKET = 0xffff_ffff, HAD_VILLAGE = 4 | 8 | 16 | 32;
/** What a player's own record says about the one village the operator pays for: 'had' (one now, or ever), 'asked' (a request waits for its draw) or 'none'. */
const villageOf = c => (Number(c.HOLDINGS_N) !== 0 || Number(c.FLAGS) & HAD_VILLAGE ? 'had' : Number(c.TICKET_BELL) !== NO_TICKET ? 'asked' : 'none');
/** Whether the rent that this relay paid with a request lies in the record. A lost draw leaves it there: the next request uses it (FileTicket), nothing else does. */
const rentThere = (ctx, c) => BigInt(c.TICKET_ESCROW) > 0n && ctx.pool.has(base58(c.TICKET_FUNDER));

/**
 * The Citizen at `address` as it stands for good (finalized), or null when there is none, from a node that is at least at a
 * slot whose block is past `past`. Behind one RPC address there may be several nodes, and one that is behind does not know
 * what did land: a node that is not there yet answers with an error, and an error proves nothing. Throws when it cannot be read.
 */
async function finalCitizen({ connection, addresses }, address, past) {
  const { absoluteSlot: slot, blockHeight } = await connection.getEpochInfo('finalized');
  if (!(blockHeight > past)) throw new Error('the node is behind');
  const { context, value } = await connection.getAccountInfoAndContext(new PublicKey(address), { commitment: 'finalized', minContextSlot: slot });
  if (!(context.slot >= slot) || value === undefined) throw new Error('the node is behind');
  return value === null ? null : decodeAccount('Citizen', value.data, { seasonId: addresses.seasonId });
}

/**
 * The second half of the proof, before a place is given back (r0ze 2026-12-25: a free first village whose send provably never
 * landed is given back). `fateOf` looks for the transaction; the wallet's own record is read too (`finalCitizen`), past the
 * last block the send could land in. A Join: there is no Citizen. A village: the Citizen itself says that it never had one.
 * → the place (`{wallet}`), or null: the wallet has what was paid for, however it came by it, and its place stays used.
 * Throws when it cannot be read.
 */
async function placeFree(ctx, attempt) {
  const { sponsored: receipt, quotaKey } = attempt;
  // (the Citizen the transaction itself names: an NFT resident's is not the one of its owner's wallet)
  const address = quotaKey.slice('citizen:'.length), c = await finalCitizen(ctx, address, attempt.lastValidBlockHeight);
  if (receipt?.kind === 'join') return c ? null : { wallet: receipt.wallet };
  if (!c) throw new Error('its Citizen is not there');
  // a village now or ever, a ticket for one, or the rent this request paid for: that is what the operator pays for once (a
  // request that had no rent to pay found the one of an earlier request there)
  if (villageOf(c) !== 'none' || (attempt.moved !== '0' && rentThere(ctx, c))) return null;
  if (receipt) return { wallet: receipt.wallet };
  // (an old gateway's village: its wallet is in the Citizen, and no other village of that Citizen may have gone out)
  const wallet = base58(c.WALLET);
  const other = Object.values(ctx.store.state.relayPending).some(a => a !== attempt && isPaidVillage(a) && a.quotaKey === quotaKey && a.outcome !== 'expired');
  return !other && ctx.addresses.citizen(wallet) === address ? { wallet } : null;
}

/** What became of `attempt` (`fateOf`); for a free Join or first village that never landed also its `place`, and "unknown" while that cannot be read. */
async function attemptFate(ctx, attempt) {
  // (an old gateway's village, closed as never landed by the same proof: only its place is still to be looked at)
  const answer = !isOpen(attempt) ? { fate: attempt.outcome } : await fateOf(ctx.connection, {
    signature: attempt.signature,
    lastValidBlockHeight: attempt.lastValidBlockHeight,
    slotFloor: landingFloor(attempt),
  }, { fullHistory: Boolean(ctx.fullHistory) });
  if (answer.fate !== 'expired' || !owesPlace(ctx, attempt)) return answer;
  try { return { ...answer, place: await placeFree(ctx, attempt) }; }
  catch (e) { return { fate: 'unknown', why: `what its wallet has could not be read: ${e.message}`, commitment: null, queryFailed: true }; }
}

/** Ask the chain about each of `attempts` and close it with its final outcome; no outcome yet: `undecided` says what then. → is any of them final now? */
async function settleEach(ctx, attempts, undecided) {
  let final = false;
  for (const attempt of attempts) {
    const open = isOpen(attempt), answer = await attemptFate(ctx, attempt);
    if (open ? !isOpen(attempt) : !isOldVillage(attempt)) { final = true; continue; }   // (another request, or settleOpenSends, closed it meanwhile)
    if (!RELAY_OUTCOMES.includes(answer.fate)) { undecided(attempt, answer); continue; }
    try { closeAttempts(ctx, [[attempt, answer.fate, answer.place]]); } catch {
      throw new RouteError(503, 'cannot durably record the final relay outcome', 'RelayPending', { signature: attempt.signature });
    }
    final = true;
  }
  return final;
}

/** RPC acknowledgement is submission, not finality. Block another sponsor
 * write on the same fee payer until its signed attempts have a finalized or
 * proven-expired chain outcome (Q-RPB-1 ★(c), Q-RPB-2 ★(a)). */
const requireNoUnfinalizedRelaySend = (ctx, feePayer = null) => settleEach(ctx, openAttempts(ctx.store.state.relayPending ??= {}).filter(a => attemptMatchesPayer(a, feePayer)), attempt => {
  throw new RouteError(503, 'a prior relay send has no finalized outcome; new writes are paused', 'RelayPending', { signature: attempt.signature });
});

/** About the time from a block to its finality (32 slots): when asking again is worth it. */
const OWN_SEND_RETRY_SECS = 15;
/** Reads that fail this often in a row, over at least this long, are no passing trouble: "wait" would then never end. */
export const UNREAD_TRIES = 5, UNREAD_MS = 300_000;
/** Open send → since when, and how often, the chain could not be asked about it (this process only). */
const unread = new WeakMap();
/** Not refused: what this player asked for before is not decided. Nothing is held or sent, and the answer says when to ask again. */
const notYet = (what, secs = OWN_SEND_RETRY_SECS, extra = {}) => Object.assign(new RouteError(503, `${what}; nothing was sent now, try again shortly`, 'RelayPending', { ...extra, retryIn: secs }),
  { headers: { 'Retry-After': String(secs) } });
/** The free Joins or first villages that this wallet (or device) sent before and whose place may still come back. */
const ownSends = (ctx, { kind, wallet, guest }) => Object.values(ctx.store.state.relayPending ??= {}).filter(attempt => {
  const s = attempt.sponsored;
  if (s) return s.kind === kind && (s.wallet === wallet || (guest !== null && s.guest === guest));
  return kind === 'village' && isOldVillage(attempt) && attempt.quotaKey === `citizen:${ctx.addresses.citizen(wallet)}`;
});
/**
 * What became of the free Join or first village this wallet (or device) sent before, if that is still open? Not decided yet:
 * "wait", because "already used" sends a player without SOL away for good. Past its lifetime with a node that cannot show
 * what became of it, or that keeps failing to answer: waiting for it may never help, so it is decided without it (a Join: by
 * the book's own answer; a first village: by the wallet's record, `reserveVillage`). → is any of them final now?
 */
const settleOwnSend = (ctx, order) => settleEach(ctx, ownSends(ctx, order), (attempt, { fate, queryFailed }) => {
  if (queryFailed) {
    const now = ctx.joinSponsor.now(), u = unread.get(attempt) ?? { since: now, tries: 0 };
    unread.set(attempt, { since: u.since, tries: u.tries + 1 });
    if (u.tries + 1 >= UNREAD_TRIES && now - u.since >= UNREAD_MS) return;
  } else {
    unread.delete(attempt);
    if (fate === 'unknown') return;
  }
  throw notYet('the one sent before has no final outcome yet', OWN_SEND_RETRY_SECS, { signature: attempt.signature });
});
/**
 * The book's reservation for a free Join. Only when a limit refuses it is the chain asked about the one sent before: a place
 * that is free is never made to wait. Landed or failed: that one stays counted, and the refusal stands. Never landed: its
 * place is free again, and this one may take it. (Such a first refusal is in the book's counters too.)
 */
async function reserveFree(ctx, order) {
  try { return ctx.joinSponsor.reserve(order); } catch (e) {
    if (!(e instanceof RouteError && e.status === 429 && await settleOwnSend(ctx, order))) throw e;
  }
  return ctx.joinSponsor.reserve(order);
}

/** When it is worth asking again while a request waits for its draw (the turn's end, and what settles it after that). */
const DRAW_RETRY_SECS = 60;
/**
 * The record at `address` as it stands for good, once every request for its village that this relay sent has landed or never
 * will: past the last block of each by its own record, and where those are gone (`pruneClosed`, about a day later) as far as
 * every node that keeps up is. (One that is final as failed changed nothing, and nobody waits for it.) Null: it cannot be read now.
 */
async function citizenForGood(ctx, address) {
  try {
    const newest = (await ctx.blockhashes.latest()).lastValidBlockHeight;
    const sent = Object.values(ctx.store.state.relayPending).filter(a => isVillage(a) && a.quotaKey === `citizen:${address}` && a.outcome !== 'failed');
    return await finalCitizen(ctx, address, Math.max(newest - 2 * TX_LIFETIME_BLOCKS, ...sent.map(a => a.lastValidBlockHeight)));
  } catch { return null; }   // (an RPC that fails or is behind)
}
/**
 * The same for a first village. The operator pays for ONE of a wallet, and it is used when the wallet HAS a village or had one,
 * by the chain's own record; not when it asked for one. Newcomers of one nation who ask in the same turn are drawn for their
 * places, and who lost held nothing, with its one village counted: out for good in the first minutes. So, for a wallet that has
 * asked before: what the relay sent is settled first, and then its Citizen decides. A village now or ever: used, the book says
 * so. A draw still to come, or a record that cannot be read for good (`citizenForGood`): it waits; never "used", which sends a
 * player without SOL away, and never a second village on a guess. Nothing there: it may ask again, `villageTries` times in all,
 * inside the day's limits like everybody. None left, but nobody can tell yet what became of one sent today: it waits as well, for if
 * that one never landed it is there again (not for ever: from the next day on the book's word stands until there is a proof).
 * `citizen`: that record as the relay read it a moment ago (firstVillageOf), from a node that may be behind; so what `refuse`
 * refuses by it is looked at in the final one too.
 */
async function reserveVillage(ctx, order, citizen, refuse) {
  const book = ctx.joinSponsor, seen = villageOf(citizen);
  let paid = book.villagesPaid(order), again;
  if ((paid.wallet || paid.guest) && await settleOwnSend(ctx, order)) paid = book.villagesPaid(order);
  // (not before that: a request that never landed is none. Who has none left is not told how to send one; the book says "used")
  if (paid.wallet < book.villageTries) refuse(citizen);
  if (paid.wallet && seen !== 'had') {
    if (seen === 'asked') throw notYet('the request sent before waits for its draw', DRAW_RETRY_SECS);
    if (paid.wallet < book.villageTries) {
      const last = await citizenForGood(ctx, ctx.addresses.citizen(order.wallet));
      if (!last || villageOf(last) !== 'none') throw notYet('what became of the one sent before cannot be read for good yet');
      refuse(last);
    }
    again = paid.wallet;
  }
  // (nothing is awaited from here to the reservation: of presses that come together one goes, and it is not decided yet for the others)
  const now = book.villagesPaid(order);
  if (now.open || now.wallet !== paid.wallet) throw notYet('another request of this player is on its way');
  try { return book.reserve({ ...order, again }); } catch (e) {
    const { day } = book.ledger().L, used = seen !== 'had' && /^SponsorVillage(Guest)?Used$/.test(e.code);
    if (!used || !ownSends(ctx, order).some(a => a.sponsored?.day === day)) throw e;   // (a record has its receipt while it is open)
    throw notYet('what became of a request sent today cannot be told yet', SETTLE_ASK_AGAIN_MS / 1000);
  }
}

/** How often the open sends are looked at together, and when one the chain does not know is asked about in full. */
export const SETTLE_EVERY_MS = 10_000, SETTLE_ASK_AFTER_MS = 90_000, SETTLE_ASK_AGAIN_MS = 600_000;
/**
 * Close the open sends the chain has an answer for, all with ONE status read. Before, only the next transaction with the
 * same payer did that, so a payer kept its open send until a player drew it and was refused. A send the chain does not
 * know is given to `fateOf` (one per round, after its lifetime): it is closed only on proof, never on time alone. A round
 * with no such send looks at one first village an old gateway lost instead.
 * Started by GET /f/relay and not waited for; at most one at a time. → how many were closed.
 */
export async function settleOpenSends(ctx, now = Date.now()) {
  const w = ctx.relaySettle ??= { at: -Infinity, running: false, ask: new Map() };
  if (w.running || now - w.at < SETTLE_EVERY_MS) return 0;
  const open = openAttempts(ctx.store.state.relayPending).slice(0, 256);   // (the status read's own limit)
  const old = Object.values(ctx.store.state.relayPending ?? {}).filter(a => !isOpen(a) && isOldVillage(a) && owesPlace(ctx, a) && !(w.ask.get(a.signature) > now));
  if (!open.length && !old.length) return 0;
  w.running = true; w.at = now;
  try {
    const rows = !open.length ? [] : (await ctx.connection.getSignatureStatuses(open.map(a => a.signature), { searchTransactionHistory: true }))?.value ?? [];
    const closed = [], silent = [];
    open.forEach((a, i) => {
      if (rows[i]?.confirmationStatus === 'finalized') closed.push([a, rows[i].err ? 'failed' : 'landed']);
      else if (!rows[i]) { if (!w.ask.has(a.signature)) w.ask.set(a.signature, now + SETTLE_ASK_AFTER_MS); silent.push(a); }
    });
    const due = silent.filter(a => w.ask.get(a.signature) <= now).sort((a, b) => w.ask.get(a.signature) - w.ask.get(b.signature))[0] ?? old[0];
    if (due) {
      w.ask.set(due.signature, now + SETTLE_ASK_AGAIN_MS);
      const { fate, why, place } = await attemptFate(ctx, due);
      if (RELAY_OUTCOMES.includes(fate)) closed.push([due, fate, place]);
      else if (fate === 'unknown') ctx.log?.(`f/relay: the outcome of ${due.kind} ${due.signature} stays unknown (${why}); ${!isOpen(due) ? 'its place stays used' : due.feePayer ? `payer ${due.feePayer} is held back` : 'it names no payer, so ALL payers are held back'}`);
    }
    const still = closed.filter(([a]) => isOpen(a) || isOldVillage(a));
    if (still.length) closeAttempts(ctx, still);
    for (const [a] of closed) w.ask.delete(a.signature);
    return still.length;
  } finally { w.running = false; }
}

function unfinalizedRelaySend(attempts, feePayer = null) {
  return openAttempts(attempts).find(attempt => attemptMatchesPayer(attempt, feePayer)) ?? null;
}

/** The game day and the lamport cap for quotas, from the chain. */
async function quotaFrame(ctx) {
  const season = await ctx.chain.season();
  const clock = await ctx.chain.clock();
  return { season, genesisTs: Number(season.GENESIS_TS), unixTimestamp: Number(clock.unixTimestamp), day: gameDay(clock.unixTimestamp, season.GENESIS_TS), lamportsCap: lamportsPerDay(season) };
}

/** What an order hears when it cannot be written down: the page's texts for "nothing was sent, press again". */
const unsavedCode = kind => ({ join: 'SponsorBookUnavailable', village: 'SponsorVillageBookUnavailable' })[kind] ?? 'SponsorActBookUnavailable';

/**
 * The common sponsoring path of POST /f/relay and POST /f/join, from the
 * classified `shape` on: returns the answer body. `extraSigners`: relay
 * keys that sign besides the fee payer (the join gate); `onSent({signature, moved})`:
 * after the RPC acknowledges submission; `extraAllowance`: lamports the fee payer
 * may move beyond the kind's own (a paid Join: the prize Entry's rent);
 * `beforeSend({signature, lastValidBlockHeight})`: a synchronous last check
 * right before the bytes leave (the agent wallet re-checks its mode and
 * records the signature) whose throw refuses the transaction, charging
 * nothing. The send's record stands in the state by then: a callback that
 * saves the state file (the operator's book, with its count) returns it as
 * `saved`, and both are on file in one write. Without a callback the record is
 * written alone; when that fails, nothing leaves and nothing stays held or used.
 * `invite` (a gated Join's, its nonce): used in that same write, so not when it
 * fails; it remains used if the RPC outcome is ambiguous.
 * `sponsored`: the receipt of a free Join or first village
 * (join-sponsor.mjs); it stays in the record until that is closed.
 * `viaAgent`: the agent gateway's own path (see AgentKeyDirect).
 * `feeOnly` (item25-actions): the fee payer may lose the fee and nothing more (the drain guard's allowance is 0).
 * `sign`: puts the relay keys' signatures on the message (a test that may use no key passes its own; no route does).
 */
export async function sponsor(ctx, req, { tx, wire, shape, requester = null, requesterCitizenAddr = null, extraSigners = [], limitKind = 'relay', onSent, beforeSend, invite = null, sponsored = null, extraAllowance = 0n, viaAgent = false, turnSource = null, feeOnly = false, sign = signAs }) {
  const { pool, connection, chain, quota, relayed, limiter, blockhashes } = ctx;
  checkRelayShape(shape, { pool, addresses: ctx.addresses });
  // An operator-run agent's key acts only through the agent wallet (its policy and budget), never around it.
  if (!viaAgent && shape.authority && ctx.agents?.isAgentKey(shape.authority)) {
    throw new RouteError(403, 'relay refused: this key is an operator-run agent\'s; its actions go through the agent wallet (POST /f/agent/action)', 'AgentKeyDirect');
  }
  // Signature first: a forged transaction naming someone's key costs that key nothing.
  if (shape.authority && !signedBy(tx, shape.authority)) throw new RouteError(400, 'the authority\'s signature is missing or invalid', 'BadSignature');
  const replayKey = replayKeyOf(tx, shape);
  await requireNoUnfinalizedRelaySend(ctx, shape.feePayer);
  const attempts = ctx.store.state.relayPending;
  if (Object.hasOwn(attempts, replayKey)) {
    throw new RouteError(409, 'this exact transaction was already submitted or remains unresolved', 'Duplicate', { signature: attempts[replayKey].signature });
  }
  // Claimed before any await: identical concurrent submissions cannot all
  // pass (integ-W2 review of W2-D); released on every refusal below.
  relayed.refuseRepeat(replayKey);
  relayed.add(replayKey);
  // The resident's turn lease (residentTurnOf), when this write takes one: given back with everything else on every
  // refusal before the bytes leave; kept once they may have left.
  let turn = null;
  const release = () => { relayed.seen.delete(replayKey); turn?.release(); }; // guards.mjs ReplayCache keeps its keys in `seen`
  const unsaved = e => {
    ctx.log?.(`f/relay: the state file cannot be written: ${e.message}`);
    return new RouteError(503, 'relay refused: the relay cannot record this transaction; nothing was sent', unsavedCode(sponsored?.kind ?? limitKind));
  };
  const turnCitizen = residentTurnOf(ctx, shape, { viaAgent, limitKind });
  let frame;
  let key;
  let allowance;
  // NFT-bound residents: the key that signs for a Citizen must act for its resident's holder now.
  const residentCitizen = shape.authority ? shape.accounts?.citizen ?? null : null;
  try {
    const refusal = await residentRefusal(ctx, residentCitizen, shape.authority);
    if (refusal) throw residentRouteError(refusal);
    // A settle's requester counts only once verified on chain (its citizen).
    const settleCitizen = shape.kind === 'settle' ? await requesterCitizen(ctx, requester, requesterCitizenAddr) : null;
    const signerKey = shape.authority ?? (settleCitizen ? `citizen:${settleCitizen}` : null);
    if (signerKey) limiter.check(`f-${limitKind}:${signerKey}`, FRONTIER_SIGNER_LIMITS[limitKind], 'relays for this key');
    frame = await quotaFrame(ctx);
    const citizen = ['FileTicket','FileOutpost'].includes(shape.name) ? await chain.citizen(shape.accounts.citizen) : null;
    // (item25-actions `feeOnly`: an act whose fee the operator's book pays may move nothing beyond the fee — no rent)
    allowance = feeOnly ? 0n : allowanceFor(shape, { season: frame.season, citizen }) + BigInt(extraAllowance);
    key = quotaKeyOf(shape, { requesterCitizen: settleCitizen }) ?? quota.addressKey(addressBucket(req.ip), frame.day);
    quota.check(key, { day: frame.day, lamports: allowance, lamportsCap: frame.lamportsCap, genesisTs: frame.genesisTs });
    // One action per resident per bell: the chain's bell of the chain's clock (the same reads as the quota day). Claimed
    // synchronously after the last await above, so concurrent writers for one resident cannot both pass.
    if (turnCitizen !== null) {
      const bell = bellAt(frame.genesisTs, frame.unixTimestamp);
      if (bell !== null) {
        try { turn = ctx.residentTurns.claim({ citizen: turnCitizen, bell, source: turnSource ?? (viaAgent ? 'agent' : 'wallet') }); }
        catch (e) { throw residentTurnRouteError(e); }
      }
    }
  } catch (e) {
    release();
    throw e;
  }
  // Held while in flight (so concurrent requests cannot both pass the last
  // unit of a quota), given back in full when anything below refuses: a
  // refused transaction is never charged.
  try { quota.charge(key, { day: frame.day, lamports: allowance }); } catch (e) {
    release();
    throw unsaved(e);
  }
  let moved;
  let post;
  let signed;
  try {
    signed = sign(tx, [pool.keypair(shape.feePayer), ...extraSigners]);
    // The fee payer's balance around the simulation: the larger reading, so a
    // top-up landing in between can never hide a drain (it can only refuse).
    const balance = async () => BigInt(await connection.getBalance(new PublicKey(shape.feePayer), 'confirmed'));
    const m = await measureOrder(async () => {
      const before = await balance();
      const sim = await simulateWatching(connection, signed, [shape.feePayer], ctx.programId);
      const after = await balance();
      return { pre: before > after ? before : after, post: sim.post[0] };
    }, feeOf(shape) + allowance);
    post = m.post;
    moved = drainGuard({ pre: m.pre, post, fee: feeOf(shape), allowance });
  } catch (e) {
    quota.refund(key, { day: frame.day, lamports: allowance });
    release();
    throw e;
  }
  // Charged: the transaction and the lamports it really moves.
  quota.refund(key, { day: frame.day, lamports: allowance - moved, txs: 0 });
  if (post !== null) pool.note(shape.feePayer, post);
  let expiry, mine = null, onFile = false;
  const signedSignature = signatureOf(signed);
  try {
    // Read again right before the bytes leave: a transfer that landed while this request was simulated refuses it.
    const late = await residentRefusal(ctx, residentCitizen, shape.authority);
    if (late) throw residentRouteError(late);
    // (without the client's own `lastValidBlockHeight`: a too low one would let this send count as expired while it can
    //  still land. For a blockhash this relay does not know, the latest one's bound is never too low.)
    expiry = await blockhashes.expiryOf(tx.recentBlockhash);
    // Read finalized slot floor before RPC so fateOf can later prove expiry if dropped (Q-RPB-2 ★(a)).
    const slotFloor = await slotFloorOf(connection);
    // Another request may have reached sendRawTransaction while this one
    // simulated. Check again immediately before the durable attempt write.
    const pending = unfinalizedRelaySend(attempts, shape.feePayer);
    if (pending) throw new RouteError(503, 'a prior relay send has no finalized outcome; new writes are paused', 'RelayPending', { signature: pending.signature });
    // (closed records whose bytes the chain itself refuses by now make room for the new one)
    pruneClosed(attempts, expiry);
    // The record comes first and the operator's count with it, nothing awaited, in ONE write: a gateway that died between two
    // would keep a place as used, with no record to prove by that nothing left.
    // (a send charged to an address says only that: neither the record nor the log says which, or has its tag)
    mine = attempts[replayKey] = { status: 'unknown', signature: signedSignature, lastValidBlockHeight: expiry,
      feePayer: shape.feePayer, slotFloor, kind: shape.name, quotaKey: chargedTo(key), day: frame.day, moved: String(moved), ...(sponsored ? { sponsored } : {}) };
    if (isOldVillage(mine)) mine.gaveBack = false;   // (a village that is not counted as anybody's first has nothing to give back)
    if (invite) ctx.store.state.invitesUsed[invite] = ctx.invites.now();
    if (beforeSend) onFile = beforeSend({ signature: signedSignature, lastValidBlockHeight: expiry })?.saved === ctx.store;
    else {
      // (no signature in the answer to this one: with the payer's, its sender could land these bytes without the relay)
      try { ctx.store.save(); onFile = true; } catch (e) { throw unsaved(e); }
    }
  } catch (e) {
    // Every failure above is before the RPC call; these bytes were not sent.
    if (mine) { delete attempts[replayKey]; if (invite) delete ctx.store.state.invitesUsed[invite]; }
    quota.refund(key, { day: frame.day, lamports: moved });
    release();
    throw e;
  }
  // Store the signed signature before RPC. A timeout cannot establish that
  // the transaction was not sent; the quota and replay lock remain held.
  // They do so when this write fails, too: the callback has the signature in
  // a book of its own by now, as the agent wallet has, and follows it until
  // the chain's proof; the same bytes must not leave for a second entry there.
  if (!onFile) {
    try { ctx.store.save(); } catch {
      throw new RouteError(503, 'cannot durably record a signed relay attempt', 'RelayPending', { signature: signedSignature });
    }
  }
  ctx.sent.set(signedSignature, { lastValidBlockHeight: expiry, kind: shape.name });
  turn?.sent(signedSignature);   // (from here the bytes may leave: the resident's turn is spent)
  let signature;
  try {
    signature = await connection.sendRawTransaction(signed, { skipPreflight: true, maxRetries: 5 });
  } catch {
    throw new RouteError(504, 'relay send outcome is unknown; inspect the signed signature before another write', 'RelayOutcomeUnknown', { signature: signedSignature });
  }
  if (signature !== signedSignature) {
    throw new RouteError(504, 'RPC returned a different signature; relay send outcome is unknown', 'RelayOutcomeUnknown', { signature: signedSignature });
  }
  // (its outcome may be known already, when this answer was slow: a closed record stays closed, on file or gone by now)
  if (mine.status !== 'finalized') mine.status = 'submitted';
  try { ctx.store.save(); } catch {
    if (mine.status === 'submitted') mine.status = 'unknown';
    throw new RouteError(503, 'cannot durably record relay submission', 'RelayPending', { signature: signedSignature });
  }
  onSent?.({ signature, moved });
  ctx.log?.(`f/relay ${shape.name} ${signature} (fee payer ${shape.feePayer}, quota ${chargedTo(key)}, moved ${moved})`);
  return { ok: true, signature };
}

// devnet-relay-loaded-limit: on devnet every relayed shape carries SetLoadedAccountsDataSizeLimit = LOADED_MAX (64 MiB,
// relayLoadedLimit) — the page and the ⑬ residents build exactly that; any other cluster checks the release table's L(kind).
export async function parseAndClassify(ctx, b) {
  const { wire, tx } = parseWire(b.tx);
  const shape = classify(tx, { programId: ctx.programId, wireBytes: wire.length, profile: profileForSeason(await ctx.chain.season()),
    loadedLimit: relayLoadedLimit(ctx.cfg?.cluster) });
  if (!shape.ok) throw new RouteError(400, `relay refused: ${shape.problem}`, shape.code);
  return { wire, tx, shape };
}

/**
 * A device guest key's proof (item25-1, optional): `guest` (base58 public key) and `guestSig` (base64 ed25519 signature
 * of THIS transaction's message), so a proof cannot be moved to another Join. The page's demo guest key (item 25-2) or a
 * walletless page's own key; it may equal the Join's authority. Absent → null; present and wrong → 400 SponsorGuestProof.
 */
export function guestOf(tx, b) {
  if (b.guest === undefined && b.guestSig === undefined) return null;
  let ok = false;
  try {
    const sig = fromBase64(String(b.guestSig ?? ''));
    ok = typeof b.guest === 'string' && sig.length === 64 && verifyEd25519(tx.message, sig, pubkeyBytes(b.guest));
  } catch { ok = false; }
  if (!ok) throw new RouteError(400, 'join refused: guestSig must be the guest key\'s ed25519 signature of this transaction\'s message', 'SponsorGuestProof');
  return String(b.guest);
}

/**
 * The operator's money limits around one sponsored Join (join-sponsor.mjs). Without the book (no --sponsor-join): on a
 * live cluster's PUBLIC listener the relay pays for no Join (403 SponsorJoinOff — before item25-1 any funded devnet pool
 * would have paid for every Join within the per-citizen quota); on localnet, or the operator listener, as before.
 * With it: the authority's signature first (a forged Join naming someone's wallet spends nothing of theirs), the guest
 * proof, then one reservation at the worst case (fee + allowance), committed in `beforeSend`, settled to what the
 * simulation really moved in `onSent`, released on any refusal before the commit.
 */
const CITIZEN_BYTES = layoutOf('Citizen').size;
const HOLDING_BYTES = layoutOf('Holding').size;
/** How much the cluster's rent of `bytes` exceeds the model's `model` (0n when it does not); read at most every 10 min per size, or 10 s after a read that failed. */
async function clusterRentExtra(ctx, bytes, model) {
  const now = Date.now();
  const cache = ctx.clusterRentCache ??= new Map();
  const c = cache.get(bytes);
  if (c && now - c.at < 600_000) return c.extra;
  let extra = c?.extra ?? 0n, at = now;
  try {
    const r = await ctx.connection.getMinimumBalanceForRentExemption?.(bytes, 'confirmed');
    extra = Number.isSafeInteger(r) && r > 0 && BigInt(r) > model ? BigInt(r) - model : 0n;
  } catch { at = now - 590_000; /* the last figure read, or the model's, stands: a too-small allowance can only refuse, never overpay */ }
  cache.set(bytes, { at, extra });
  return extra;
}
/** How much the cluster's rent of a Citizen exceeds the model's. */
export const clusterCitizenRentExtra = ctx => clusterRentExtra(ctx, CITIZEN_BYTES, CITIZEN_RENT);
/** item25-1-village: the same for a Holding (the first village's record, or the FileTicket escrow that pays for it). */
export const clusterHoldingRentExtra = ctx => clusterRentExtra(ctx, HOLDING_BYTES, HOLDING_RENT);

/** What names a transaction in the records: its authority's signature, or (nobody signs a settle) its message. */
const replayKeyOf = (tx, shape) => (shape.authority ? `sig:${base58(tx.signatures[tx.signers.indexOf(shape.authority)])}` : `msg:${createHash('sha256').update(tx.message).digest('hex')}`);

/** A copy of a transaction already sent is answered as one (409 Duplicate), before any sponsor limit is looked at. */
function refuseKnownCopy(ctx, tx, shape) {
  const replayKey = replayKeyOf(tx, shape);
  const pending = ctx.store.state.relayPending?.[replayKey];
  if (pending || ctx.relayed.has(replayKey)) {
    throw new RouteError(409, 'this exact transaction was already submitted or remains unresolved', 'Duplicate', pending ? { signature: pending.signature } : {});
  }
}

/** A send the operator pays for leaves only with this many blocks of its life left: enough for the first leaders and a retry or two. */
export const LEAST_BLOCKS = 30;
/**
 * What the public listener of a live cluster sends at the operator's cost must be able to land: its blockhash is one this
 * relay gave out (GET /f/relay, as the page and the MCP server use it), with LEAST_BLOCKS left. With an old one of the
 * sender's own choice a send could be made to expire on purpose, which holds a payer, and a place of the day, until that is
 * proven. For a player whose wallet took too long this answer is quicker than a send that is lost. (Localnet and the operator
 * listener: as before.)
 */
async function requireFreshBlockhash(ctx, req, tx) {
  if (req.surface !== 'public' || ctx.cfg.cluster === 'localnet') return;
  const newest = (await ctx.blockhashes.latest()).lastValidBlockHeight, last = ctx.blockhashes.known.get(tx.recentBlockhash);
  if (last !== undefined && last - (newest - TX_LIFETIME_BLOCKS) >= LEAST_BLOCKS) return;
  throw new RouteError(409, 'the transaction\'s blockhash is too old, or not one this relay gave out (GET /f/relay); nothing was sent, build it again with a fresh one', 'BlockhashExpired');
}

export async function withJoinSponsor(ctx, req, { b, tx, shape, season }, run) {
  const book = ctx.joinSponsor;
  if (!book) {
    if (req.surface === 'public' && ctx.cfg.cluster !== 'localnet') {
      throw new RouteError(403, 'join refused: this relay does not pay for Joins on this cluster (the operator has not turned on --sponsor-join)', 'SponsorJoinOff');
    }
    return run({});
  }
  if (!signedBy(tx, shape.authority)) throw new RouteError(400, 'the wallet\'s signature is missing or invalid', 'BadSignature');
  // Replay first, so a copy of a Join already sent is answered as one (409 Duplicate), not as a used-up wallet; the
  // sponsor path's own claim below stays the barrier for copies that arrive together.
  refuseKnownCopy(ctx, tx, shape);
  await requireFreshBlockhash(ctx, req, tx);
  const guest = guestOf(tx, b);
  const fee = feeOf(shape);
  // The drain guard's Join allowance is the MODEL rent of a Citizen (fees.mjs, 5,080 lamports a byte); a cluster whose
  // rent is higher (devnet's rate moves in steps, SIMD-0437) would refuse every sponsored Join. The cluster's own
  // figure, when larger, is allowed on top (and counted against the operator's cap like the rest).
  const extraAllowance = await clusterCitizenRentExtra(ctx);
  const worst = fee + allowanceFor(shape, { season }) + extraAllowance;
  const ticket = await reserveFree(ctx, { kind: 'join', wallet: shape.authority, ip: req.surface === 'public' ? req.ip : null, guest, worstLamports: worst });
  try {
    return await run({ extraAllowance, sponsored: ticket.receipt, beforeSend: () => ticket.commit(), onSent: ({ moved }) => ticket.settle(fee + BigInt(moved)) });
  } finally {
    ticket.release();   // (a no-op once committed: a Join whose bytes may have left stays counted until the chain proves it never landed)
  }
}

/**
 * item25-actions (r0ze Q-I25-3-3 (a): the operator relay pays in-game act fees under the same daily cap): on a live
 * cluster's PUBLIC listener every POST /f/relay goes through the operator's book like the devnet page's fee-paid act —
 * without --sponsor-acts 403 SponsorActOff (before, a funded devnet pool would have paid any player or settle shape within
 * the per-Citizen quota, outside the operator's caps: the pool is funded for the sponsored Join, Q-I25-1-1); with it one
 * act is reserved (the per-wallet limit keyed by the signing key; a settle shape by its client network only), FEE ONLY
 * (no rent), committed before the bytes leave, settled to what the simulation moved. Localnet and the operator listener:
 * as before.
 */
export async function withActSponsor(ctx, req, { tx, shape }, run) {
  if (req.surface !== 'public' || ctx.cfg.cluster === 'localnet') return run({});
  const book = ctx.joinSponsor;
  if (!book?.limits?.acts) {
    throw new RouteError(403, 'relay refused: this relay does not pay act fees on this cluster (the operator has not turned on --sponsor-acts)', 'SponsorActOff');
  }
  if (shape.authority && !signedBy(tx, shape.authority)) throw new RouteError(400, 'the authority\'s signature is missing or invalid', 'BadSignature');
  refuseKnownCopy(ctx, tx, shape);
  await requireFreshBlockhash(ctx, req, tx);
  const fee = feeOf(shape);
  const ticket = book.reserveAct({ wallet: shape.authority ?? 'settle', ip: req.ip ?? null, worstLamports: fee });
  try {
    return await run({ feeOnly: true, beforeSend: () => ticket.commit(), onSent: ({ moved }) => ticket.settle(fee + BigInt(moved)) });
  } finally {
    ticket.release();   // (a no-op once committed)
  }
}

/** When to ask again for a player whose record this relay could not see. */
const RECORD_RETRY_SECS = 5;
/**
 * item25-1-village: the player's FIRST village, when this relay sponsors it — `{citizen, wallet}` for a PlaceHome or
 * FileTicket (not wrapped: an NFT resident's keeps the ordinary path) whose Citizen is this season's canonical Citizen of
 * its stored wallet and holds no village yet (HOLDINGS_N 0); else null (the ordinary path, as before). The wallet read
 * from the chain — not the signing key, which may be a session key — is the one whose village and requests are counted.
 * A record that could not be read, or is not there yet (a node that has not seen the Join), says neither: the ordinary path
 * pays no rent and would refuse an honest newcomer for good, as a wrong transaction. So "try again"; nothing is held or sent.
 */
export async function firstVillageOf(ctx, shape) {
  if (!ctx.joinSponsor?.limits?.firstVillage || shape.wrapper) return null;
  if (shape.tag !== PLACE_HOME_TAG && shape.tag !== FILE_TICKET_TAG) return null;
  const addr = shape.accounts?.citizen;
  if (typeof addr !== 'string') return null;
  let c = null, why = 'is not there yet (a village comes after the Join)';
  try { c = await ctx.chain.citizen(addr); } catch { why = 'could not be read'; }
  if (!c) {
    throw Object.assign(new RouteError(503, `the player's record ${why}; nothing was sent, try again shortly`, 'Unavailable', { retryIn: RECORD_RETRY_SECS }),
      { headers: { 'Retry-After': String(RECORD_RETRY_SECS) } });
  }
  const wallet = base58(c.WALLET);
  if (ctx.addresses.citizen(wallet) !== addr) return null;
  if (Number(c.HOLDINGS_N) !== 0) return null;
  return { citizen: c, wallet };
}

/**
 * item25-1-village: the operator's limits around one sponsored first village (join-sponsor.mjs, kind 'village'): the
 * authority's signature first, a copy already sent answered as such, the guest proof, the cluster's Holding rent when
 * above the model, then one reservation at the worst case — committed in `beforeSend`, settled in `onSent`, released on
 * any refusal before the commit (as withJoinSponsor).
 */
export async function withVillageSponsor(ctx, req, { b, tx, shape, first }, run) {
  if (!signedBy(tx, shape.authority)) throw new RouteError(400, 'the authority\'s signature is missing or invalid', 'BadSignature');
  refuseKnownCopy(ctx, tx, shape);
  await requireFreshBlockhash(ctx, req, tx);
  const guest = guestOf(tx, b);
  // (the rent is paid once: while that of a lost draw lies in the player's record, a PlaceHome would pay a second one beside it)
  const refuseSecondRent = c => {
    if (shape.tag !== PLACE_HOME_TAG || villageOf(c) !== 'none' || !rentThere(ctx, c)) return;
    throw new RouteError(409, 'first village refused: the rent this relay paid for an earlier request lies in the player\'s record, and only a request (FileTicket) can use it; nothing was sent', 'UseFileTicket');
  };
  const season = await ctx.chain.season();
  const fee = feeOf(shape);
  // The drain guard's allowance is the MODEL rent of a Holding (PlaceHome), or its shortfall over the Citizen's ticket
  // escrow (FileTicket); a cluster whose rent is higher is allowed the difference, counted against the cap like the rest.
  const holdingExtra = await clusterHoldingRentExtra(ctx);
  const model = allowanceFor(shape, { season, citizen: first.citizen });
  const extraAllowance = shape.tag === PLACE_HOME_TAG ? holdingExtra : (() => {
    const escrow = BigInt(first.citizen.TICKET_ESCROW);
    const cluster = HOLDING_RENT + holdingExtra;
    return (cluster > escrow ? cluster - escrow : 0n) - model;
  })();
  const worst = fee + model + extraAllowance;
  const ticket = await reserveVillage(ctx, { kind: 'village', wallet: first.wallet, ip: req.surface === 'public' ? req.ip : null, guest, worstLamports: worst }, first.citizen, refuseSecondRent);
  try {
    return await run({ extraAllowance, sponsored: ticket.receipt, beforeSend: () => ticket.commit(), onSent: ({ moved }) => ticket.settle(fee + BigInt(moved)) });
  } finally {
    ticket.release();   // (a no-op once committed)
  }
}

export const relayRoutes = {
  'GET /f/relay': async (ctx, req) => {
    const { blockhash, lastValidBlockHeight } = await ctx.blockhashes.latest();
    const citizen = req.url.searchParams.get('citizen');
    let quotaView = null;
    try {
      const frame = await quotaFrame(ctx);
      quotaView = citizen ? (({ left, resetsAt }) => ({ left, resetsAt }))(ctx.quota.status(`citizen:${citizen}`, frame))
        : { left: dailyTxs(frame.day), resetsAt: dayEnd(frame.day, frame.genesisTs) };
    } catch (e) {
      if (!(e instanceof RouteError)) throw e;
    }
    settleOpenSends(ctx).catch(e => ctx.log?.(`f/relay: the open sends could not be settled: ${e.message}`));
    return { body: { feePayer: ctx.pool.draw({ avoid: busyPayers(ctx.store?.state?.relayPending) }).publicKey.toBase58(), blockhash, lastValidBlockHeight, programId: ctx.programId, quota: quotaView } };
  },

  'GET /f/sponsor/join': async ctx => ({ body: ctx.joinSponsor ? ctx.joinSponsor.publicView() : { on: false } }),

  'POST /f/relay': async (ctx, req) => {
    const b = await req.json();
    const { wire, tx, shape } = await parseAndClassify(ctx, b);
    if (shape.tag === JOIN_TAG || shape.wrapper === 'JoinResident') throw new RouteError(400, 'relay refused: a Join goes through POST /f/join', 'RelayRejected');
    // item25-1-village: the player's first village, when the operator pays for it (else the ordinary path, unchanged)
    // (whose record cannot be read now; one that was already sent is still answered as such, not "nothing was sent")
    const first = await firstVillageOf(ctx, shape).catch(e => { refuseKnownCopy(ctx, tx, shape); throw e; });
    if (first) {
      return { body: await withVillageSponsor(ctx, req, { b, tx, shape, first }, hooks => sponsor(ctx, req, { tx, wire, shape, ...hooks })) };
    }
    refusePublicRelayOutsideCap(ctx, req);
    const requester = shape.kind === 'settle' ? requesterOf(tx, b) : null;
    return { body: await withActSponsor(ctx, req, { tx, shape }, hooks => sponsor(ctx, req, { tx, wire, shape, requester, requesterCitizenAddr: b.citizen ?? null, ...hooks })) };
  },

  'POST /f/join': async (ctx, req) => {
    const b = await req.json();
    const { wire, tx, shape } = await parseAndClassify(ctx, b);
    // ⑳ (provisional): an NFT resident's first login (JoinResident) is a Join
    // too: same season gate, same join limits.
    if (shape.tag !== JOIN_TAG && shape.wrapper !== 'JoinResident') throw new RouteError(400, 'relay refused: POST /f/join takes a Join only', 'RelayRejected');
    const season = await ctx.chain.season();
    const gate = base58(season.JOIN_GATE);
    const gated = season.JOIN_GATE.some(x => x !== 0);
    const named = shape.accounts.join_gate;
    if (!gated) {
      if (named !== undefined) throw new RouteError(400, 'relay refused: this season has no join gate; leave the gate account out', 'RelayRejected');
      return { body: await withJoinSponsor(ctx, req, { b, tx, shape, season }, hooks => sponsor(ctx, req, { tx, wire, shape, limitKind: 'join', ...hooks })) };
    }
    if (named !== gate) throw new RouteError(400, 'relay refused: the Join must name the season\'s join gate as its last account (GET /f/season)', 'RelayRejected');
    if (!ctx.gateKey || ctx.gateKey.publicKey.toBase58() !== gate) throw new RouteError(503, 'this relay does not hold the season\'s join-gate key', 'GateUnavailable');
    // The wallet's signature before the invite is looked at: a forged Join spends no invite.
    if (!signedBy(tx, shape.authority)) throw new RouteError(400, 'the wallet\'s signature is missing or invalid', 'BadSignature');
    const nonce = ctx.invites?.reserve(b.invite);
    if (!nonce) throw new RouteError(403, 'this season needs a valid, unused invite to join', 'InviteRequired');
    try {
      // ⑰ no AI residents in paid periods: an invite admits an operator member, marked on chain first.
      await markOperatorMember(ctx, shape.authority);
      return { body: await withJoinSponsor(ctx, req, { b, tx, shape, season }, hooks => sponsor(ctx, req, { tx, wire, shape, extraSigners: [ctx.gateKey], limitKind: 'join', invite: nonce, ...hooks })) };
    } finally {
      ctx.invites.release(nonce);
    }
  },
};
