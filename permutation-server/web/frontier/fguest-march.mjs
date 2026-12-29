// DEVNET PLAY, a player who started with the BROWSER KEY (fbrowserkey.mjs) — THE MARCH (launch-lane3 2026-12-25).
//
// The ordinary sealed march (Depart) of a player who holds no SOL: the operator pays its fee and its escrow behind its
// own switch (item25-depart, r0ze Q-I25-A-4 (a), Q-I25-D-1 (a): `--sponsor-marches`, off by default; gateway
// devnet-play-act.mjs `sponsoredMarchSubmit`). The page's march flow is unchanged (fmarch.mjs `sendMarch`: check, seal
// once, KEEP, send, follow); only its transport is this one, in the fee-paid act's two-signer form (fguest-act.mjs):
//
//   * the SESSION key signs as the actor; the browser's own key signs nothing, and nobody is asked for anything
//   * ONE POST for one press, never repeated by the page — not after a refusal, not after a silence
//   * the transaction's name on the chain is the PAYER's signature, so it is not known before the relay answers. The
//     sealed march is therefore marked `sent` in the encrypted book BEFORE the POST, with `posted` (this page's own
//     signature as its name there, when, and until which block it can land) and no `signature` yet: a lost answer, a
//     closed tab or a reload never loses it, and no new seal takes its place (marchbook.mjs addSealed)
//   * no believable answer: the army is HELD (sent, or perhaps sent) and `look` finds out with reads only — the herald
//     shows the army on its way under this very seal, or the message's blockhash is over and the herald, having read the
//     chain past that moment, shows no such march: then it never left, and the player may press again. The relay's own
//     "expired" is not enough for that: behind it stand two nodes that may not have read equally far
// The program lets an army leave once (host.rs `depart_as`), so even a wrong guess here could not send two.
// The boundary departure (ExpeditionDepart, from ring 128 outward) is not sent from here: it also costs a record's rent.
//
// Loaded by controller.mjs only for such a player in a world whose gateway pays marches: no other page asks for this file. What
// it uses of the page is handed to it (`use`; flate.mjs says why); its English (lang/en-frontier-march.mjs) comes beside it.
// Below the sender: what the page SAYS about it (`guestMarchText`, `guestLookNotice`, `guestOrderCard`), in the words of a
// player who has no wallet and was never told of one.
import { L, lang } from '../lang.mjs';

/** What this file uses of the first load: fguest-act.mjs `SPONSORED_MARCH_PARTS`, handed over once, before anything else here is called. */
let loadBook, saveBook, mark, sameEntry, failureText, TRANSIT_OUTCOME_TEXT, TRANSIT_OUTCOMES, againPart, againTexts, esc, wireTransaction, decode, encode, toBase64, parts;
export function use(kit) {
  parts = kit;
  ({ loadBook, saveBook, mark, sameEntry, failureText, TRANSIT_OUTCOME_TEXT, TRANSIT_OUTCOMES, againPart, againTexts, esc, wireTransaction, decode, encode, toBase64 } = kit);
}

const refusal = code => Object.assign(new Error(code), { code });
const fail = code => { throw refusal(code); };
const check = (ok, code) => { if (!ok) fail(code); };
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const address = v => { try { const b = decode(v); return typeof v === 'string' && v.length <= 44 && b.length === 32 && encode(b) === v; } catch { return false; } };
const signatureText = v => { try { return typeof v === 'string' && v.length <= 90 && decode(v).length === 64; } catch { return false; } };
const uintText = v => typeof v === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(v);
const codeOf = (e, fallback) => (typeof e?.code === 'string' && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(e.code) ? e.code : fallback);

/**
 * The march route's refusals made BEFORE its one send: nothing reached the chain. Two are the ACT's names on this route
 * (`LocalActRejected`, `LocalActRpcUnavailable`: the shared last part of the send). Every other answer — a code not named
 * here, or none — is "perhaps sent".
 */
export const SPONSORED_MARCH_NOT_SENT = Object.freeze(['NotFound', 'RateLimited', 'OperatorLowFunds', 'SponsorActOff', 'SponsorMarchOff',
  'LocalMarchInvalid', 'LocalMarchNotAllowed', 'LocalMarchWideHolding', 'LocalMarchNotYourHost', 'LocalMarchSeal', 'LocalMarchSigner', 'LocalMarchMessageMismatch',
  'LocalMarchCitizen', 'LocalMarchHolding', 'LocalMarchProvince', 'LocalMarchRpcUnavailable', 'LocalActRejected', 'LocalActRpcUnavailable',
  'SponsorActPayer', 'SponsorActNotSession', 'SponsorActSessionExpired', 'SponsorMarchTip', 'SponsorMarchOverCost', 'SponsorActBookUnavailable',
  'SponsorActDailyCount', 'SponsorActDailySol', 'SponsorActWalletLimit', 'SponsorActIpLimit', 'SponsorMarchDailyCount', 'SponsorMarchWalletLimit']);

/** A blockhash is valid for this many blocks: `last_valid_block_height` = the height of the block it names + 150. */
const BLOCKHASH_BLOCKS = 150n;
/** `look`: the least time between two looks; from when a silent send is asked about by its blockhash (one younger than that is not over yet, whatever is said); and how long after its end the herald's silence is believed though its record names no later slot. */
export const GUEST_LOOK_EVERY_MS = 5_000, GUEST_OVER_FROM_MS = 45_000, GUEST_UNSEEN_MS = 90_000;
const WIRE_MAX = 1232, B64_MAX = 1700;

const custom = err => { const c = Array.isArray(err?.InstructionError) ? err.InstructionError[1]?.Custom : undefined; return Number.isInteger(c) && c >= 0 && c <= 0xffffffff ? c : null; };
/** What a refusal carries beside its code: the program's own number (from the send, or read from the simulation's error), when to ask again (fagain.mjs), and `tooOld`: it waited longer than its blockhash lives. */
const extrasOf = e => {
  const d = e?.detail, pc = Number.isInteger(d?.program_code) && d.program_code >= 0 && d.program_code <= 0xffffffff ? d.program_code : custom(d?.err);
  return { ...(pc !== null ? { programCode: pc } : {}), ...(d?.err === 'BlockhashNotFound' ? { tooOld: true } : {}), ...againPart(e), ...(e?.refused === true && Number.isInteger(e.status) ? { httpStatus: e.status } : {}) };
};
/** The relay's status answer → `'landed' | 'failed' | 'expired' | 'pending'`, or null for one that is not of its form. */
function statusWord(v, signature) {
  if (!object(v) || v.signature !== signature) return null;
  if (v.status === 'confirmed' || v.status === 'finalized') return 'landed';
  return ['failed', 'expired'].includes(v.status) ? v.status : ['pending', 'processed'].includes(v.status) ? 'pending' : null;
}
/** An entry whose march left this page, or may have, and is not answered yet; its name: the relay's, else this page's own. */
const isHeld = e => e.state === 'sent';
const ON_ITS_WAY = ['landed', 'revealing', 'revealed', 'settled'];
const nameOf = e => (typeof e.signature === 'string' ? e.signature : e.posted?.by ?? '');
const rowsOf = v => (Array.isArray(v) ? v.filter(object) : []);
/**
 * How the army's march ended, by the player's record (`seals`: each army's last one, with the turn it was finished in): its
 * outcome (flog.mjs TRANSIT_OUTCOMES, from 1), or null. An army leaves again only once its march before is over, so an end
 * at or after this one's arrival turn is never an older march's.
 */
const endOf = (record, e) => rowsOf(record?.seals).find(s => String(s.host) === e.host && Number.isInteger(s.bell) && s.bell >= e.arriveBell && Number.isInteger(s.outcome))?.outcome ?? null;
/** Where the army stands, by the same record: `{p, q, tile}`, null when it is in no list any more, undefined when the record lists no armies. */
const standsOf = (record, e) => {
  if (!Array.isArray(record?.hosts)) return undefined;
  const h = rowsOf(record.hosts).find(x => String(x.id) === e.host);
  return h && Array.isArray(h.province) ? { p: h.province[0], q: h.province[1], tile: h.tile } : null;
};
/** What the book says of a march that was held here before (another tab of this browser has found it out): `look`'s word for it, or null for one that has no answer to tell. */
const FOUND = { TransactionFailed: 'failed', SponsoredMarchNever: 'never', SponsoredMarchPast: 'past' };
const answerIn = (e, end) => (ON_ITS_WAY.includes(e?.state) ? (e.state === 'settled' || end !== null ? 'arrived' : 'landed') : e?.state === 'failed' ? (e.mismatch ? 'other' : FOUND[e.failure] ?? null) : null);

/**
 * THE WAY BACK of one press (launch-lane3 2026-12-26; found by the lane's checker: 「やめる」 put the card away, and the army left
 * all the same). Between the press and the signature the relay is asked what the order must name, seconds on a busy world:
 * `putAway()` — the card's own 「やめる」 — in that time takes the order back at once: nothing is signed, nothing leaves. From the
 * signature on (`leave()`, asked right before it with nothing awaited in between) it cannot be taken back: `left` is the
 * card, so that it no longer offers that, and putting it away says that the order is on its way. `c`: the card being sent
 * (`FS.compose`); `tell`: the page's notice, which also draws the card again. Another army's card, opened meanwhile, has no say.
 */
export function guestSend(c, FS, tell) {
  const stop = new AbortController(), stopped = () => refusal('MarchStopped');
  let left = null;
  return Object.freeze({
    get left() { return left; },
    leave() { if (stop.signal.aborted) return false; left = c; tell(FS.notice); return true; },
    putAway() { if (FS.compose !== c) return; if (left) tell({ busy: true, text: SAY.leaving }); else stop.abort(); },
    /** What `ask()` answers, or a refusal the moment the card is put away (then it is not even asked). */
    until: ask => (stop.signal.aborted ? Promise.reject(stopped()) : Promise.race([ask(), new Promise((_, no) => stop.signal.addEventListener('abort', () => no(stopped()), { once: true }))])),
  });
}
/** A send without a card (tests): nothing takes it back. */
const NO_WAY_BACK = Object.freeze({ leave: () => true, until: ask => ask() });

/**
 * The browser key's march sender, in the shape of flocalplay-march.mjs `createLocalMarchSender` as far as the march flow
 * uses it (`{storage, bookKey, held(host), depsFor({holding, province, send}) → {storage, bookKey, submit, track}}`), with
 * `look(record, …)` where that one has `ask(signature)`: here a march may be held without its name on the chain. `deps`:
 *   allowed()      the devnet gate `{ok, relay}`;  on() whether the gateway pays marches now
 *   identity(), rulesetHash(), signer(), session(), lane (devnetMarchLane)   as the fee-paid act's
 *   storage, bookKey, flush()   the encrypted march book; `flush` resolves once every write so far is kept
 *   post, postMarch, wait, tries, every, now   (tests) the reads, the one POST, the clock
 * Constructing it sends nothing. A march sealed here and not marked `sent` (the tab closed in between) never left: it is
 * let go now, so it does not stand among the marches for good.
 */
export function createSponsoredMarchSender({ allowed, on, identity, rulesetHash, signer, session, lane, storage, bookKey, flush = async () => {},
  post = parts.postLocalMarch, postMarch = parts.postSponsoredMarch, wait = ms => new Promise(r => setTimeout(r, ms)), tries = 60, every = 1500, now = () => Date.now() } = {}) {
  const read = () => loadBook(storage, bookKey);
  const patch = (e, p) => saveBook(storage, bookKey, mark(read(), e, p));
  const relayNow = () => { const a = allowed(); if (!a?.ok) fail(a?.code ?? 'LocalMarchGate'); return a.relay; };
  const statusOf = async (relay, signature) => statusWord(await post(relay, lane.status, { schema: lane.statusSchema, signature }), signature);
  /** A fresh blockhash and a pool payer (a read; the relay sends nothing for it). */
  const contextOf = async (relay, wallet) => {
    const c = await post(relay, lane.context, { schema: parts.contextSchema, wallet });
    check(object(c) && c.wallet === wallet && object(c.blockhash) && address(c.blockhash.hash) && uintText(c.blockhash.last_valid_block_height) && address(c.fee_payer), 'BadLocalMarchContext');
    return c;
  };
  for (const e of read()) if (e.state === 'sealed') patch(e, { state: 'failed', failure: 'NotSent' });
  /** Marches being sent or followed by `sendMarch` right now, by name: that flow tells the player how it went, a look only writes the book. */
  const inHand = new Set();
  /** Marches this page has seen, or called, "not known yet", by their seal: each gets its answer here, also when another tab found it. */
  const untold = new Map();

  const held = host => read().filter(e => isHeld(e) && (host === null || host === undefined || e.host === String(host))).map(nameOf);
  let looking = false, lookedAt = -Infinity;

  return Object.freeze({
    storage, bookKey, held,
    depsFor({ holding, province, send = NO_WAY_BACK }) {
      return {
        storage, bookKey,
        async submit(req) {
          const no = (code, extra = {}) => ({ ok: false, code, error: code, ...extra });
          let at = null, posted = null;
          try {
            check(req?.name === 'Depart', 'LocalMarchNotAllowed');
            const gate = () => { const relay = relayNow(); if (on() !== true) fail('SponsorMarchOff'); return relay; };
            const origin = gate(), i = identity(), w = signer(), s = session();
            check(object(i) && address(i.address) && address(i.programId) && address(i.seasonAddress) && i.cluster === 'devnet' && lane?.kind === 'devnet', 'LocalMarchIdentity');
            check(!!w && w.destroyed === false && w.address === i.address, 'LocalMarchSigner');
            check(object(s) && address(s.address) && s.address !== i.address && typeof s.sign === 'function', 'SponsorActNotSession');
            const hash = rulesetHash(); check(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), 'LocalMarchIdentity');
            const intent = parts.localMarchIntentOf(req.fields, holding, province), f = intent.fields, binding = parts.localMarchBinding(intent);
            at = { host: f.host_id, transitSlot: f.transit_slot, arriveBell: f.arrive_bell, sealRoot_hex: binding.seal_root };
            check(held(at.host).length === 0, 'LocalMarchHeld');
            const ctx = await send.until(() => contextOf(origin, i.address)), payer = ctx.fee_payer;
            check(payer !== i.address && payer !== s.address, 'BadLocalMarchContext');
            const walletMessage = parts.localMarchMessageOf(intent, i, hash, ctx.blockhash.hash, lane.seasonId);
            let message; try { message = parts.sponsoredActMessage(walletMessage, { programId: i.programId, wallet: i.address, session: s.address, feePayer: payer }); } catch { fail('SponsorActNotSession'); }
            // (asked again after every wait, and once more right before the POST: the page, the identity and the key are still these)
            const still = () => check(gate() === origin && signer() === w && w.destroyed === false && identity() === i && session() === s, 'LocalMarchChanged');
            still();
            check(send.leave(), 'MarchStopped');   // (the card was put away: up to here nothing is signed)
            const sig = Uint8Array.from(await s.sign(message));
            check(sig.length === 64, 'LocalMarchSigner');
            // the payer's slot (the first signer) stays empty: the relay fills it
            const wire = wireTransaction(message, { [s.address]: sig }), transaction_b64 = toBase64(wire);
            check(wire.length <= WIRE_MAX && transaction_b64.length <= B64_MAX, 'LocalMarchTooLarge');
            check(patch(at, { state: 'sent', failure: undefined, posted: { by: encode(sig), at: now(), height: ctx.blockhash.last_valid_block_height } }), 'NotSaved');
            posted = encode(sig); inHand.add(posted);
            // (`flush` also takes in what another tab of this browser kept meanwhile: the same army sent from there is found
            //  here, by whichever of the two wrote second — so two presses in two tabs never become two POSTs)
            try { await flush(); still(); check(held(at.host).length === 1, 'LocalMarchHeld'); } catch (e) { patch(at, { state: 'sealed', posted: undefined }); inHand.delete(posted); posted = null; fail(codeOf(e, 'NoIndexedDB')); }
            // from here the transaction may reach the chain: ONE POST
            const answer = await postMarch(origin, { schema: parts.submitSchema, wallet: i.address, name: intent.name, subject: intent.subject, fields: f, transaction_b64 });
            check(object(answer) && ['submitted', 'unknown'].includes(answer.status) && signatureText(answer.signature) && answer.name === 'Depart'
              && answer.ct_hash === binding.ct_hash && answer.seal_root === binding.seal_root, 'SponsoredMarchNoAnswer');
            inHand.add(answer.signature);   // (until `track` has its answer)
            return { ok: true, signature: answer.signature, ...(answer.status === 'unknown' ? { outcome: 'unknown' } : {}) };
          } catch (e) {
            const code = codeOf(e, 'LocalMarchFailed');
            if (posted === null) return no(code, extrasOf(e));
            if (e?.refused === true && SPONSORED_MARCH_NOT_SENT.includes(code)) { patch(at, { state: 'sealed', posted: undefined }); return no(code, extrasOf(e)); }
            // the relay named the transaction with its refusal — of the send, or of the same bytes posted twice (a proxy may
            // repeat a POST; with `sent: false` the first one still waits in the relay's line) —: followed by that name
            if (signatureText(e?.detail?.signature)) { inHand.add(e.detail.signature); return { ok: true, signature: e.detail.signature, outcome: 'unknown', relayCode: code }; }
            // nobody knows: the entry stays `sent` with no name on the chain — held, and looked for. ('network' is fmarch.mjs
            // sendMarch's own word for that: with any other code it would let the entry go)
            // (unless the herald showed the army on its way while this answer was awaited — `look` wrote it in the book and
            //  left the telling to this send —: `landed`)
            const there = read().find(x => sameEntry(x, at));
            if (there && !isHeld(there)) return no('network', { sent: true, held: posted, relayCode: code, landed: ON_ITS_WAY.includes(there.state) ? 'landed' : 'other', ...(Number.isInteger(there.outcome) ? { outcome: there.outcome } : {}) });
            untold.set(at.sealRoot_hex, at);
            return no('network', { sent: true, held: posted, relayCode: code });
          } finally { inHand.delete(posted); }
        },
        /**
         * The march followed to its landing: the relay's word on it, or the herald's — the page's own reading of its marches
         * marks this entry `landed` in the book the moment the herald shows the army on its way (`look`, marchbook.mjs
         * reconcile). Either is enough, so a relay that does not know the name any more does not leave it unanswered.
         * "expired" only ends the following, once the message is old enough for it: the march stays held, and `look` says
         * what became of it.
         */
        async track(signature) {
          const entry = () => read().find(e => e.signature === signature), landed = () => ON_ITS_WAY.includes(entry()?.state);
          try {
            for (let n = 0; n < tries; n++) {
              let s = null;
              try { s = await statusOf(relayNow(), signature); } catch { s = null; }
              if (s === 'landed' || landed()) return { ok: true, slot: null };
              if (s === 'failed') return { ok: false, state: 'failed', code: 'TransactionFailed' };
              if (s === 'expired' && now() - (entry()?.posted?.at ?? 0) >= GUEST_OVER_FROM_MS) break;
              if (n + 1 < tries) await wait(every);
            }
            if (landed()) return { ok: true, slot: null };
            if (entry()) untold.set(entry().sealRoot_hex, entry());
            return { ok: false, state: 'unconfirmed', code: 'Unconfirmed' };
          } finally { inHand.delete(signature); }
        },
      };
    },
    /**
     * ONE look at every march held here, reads only. `record`: the herald's own answer for this player, just read
     * (`/h/me`: `transits`, each army on its way with its seal root; `seals`, how each army's last march ended; `hosts`,
     * where each army stands; `latestSlot`, the last slot the herald holds);
     * `nowBell` the turn now; `behind`: this page knows the herald is behind the chain (then its silence proves nothing).
     * → `[{name, host, state}]` of those that are answered now, each let go in the book (and of those another tab of this
     * browser has answered there since: this page called them "not known", so it says what became of them too):
     *   'landed'            the army is on its way (`late`: its arrival turn is over, its result is not out yet)
     *   'arrived'           the army's march is over (`outcome`, or null; `stands`: where the army is). Said of the army: the
     *                       record of an end names no seal, so whose order it was — two tabs — is not in it
     *   'other'             the army is on its way under ANOTHER order's seal (another tab): this march never can be
     *   'failed'            the chain ran the march and refused it
     *   'never'             it was never recorded and never will be: the army is where it was
     *   'past'              its arrival turn is over and nothing of it is left to see: not known, and nothing to wait for (`stands`)
     * What the record itself shows is taken AT ONCE (before this returns its promise) and at every call: it costs no read,
     * and the caller's next step — the page's list of marches — takes the same answer without telling anybody. The relay is
     * asked at most every GUEST_LOOK_EVERY_MS, by one look at a time.
     */
    async look(record, { nowBell = null, behind = false } = {}) {
      const out = [], transits = object(record) && Array.isArray(record.transits) ? record.transits : null;
      // (the entry as the book holds it now: another look, or the page's list, may have answered it while this one waited)
      const still = e => read().some(x => sameEntry(x, e) && isHeld(x));
      const isPast = e => Number.isInteger(nowBell) && nowBell > e.arriveBell;
      const told = (e, state, outcome = null) => ({ name: nameOf(e), host: e.host, state, ...(state === 'arrived' ? { outcome } : {}),
        ...(state === 'arrived' || state === 'past' ? { stands: standsOf(record, e) } : {}), ...(state === 'landed' && isPast(e) ? { late: true } : {}) });
      const settle = (e, state, p) => { if (!still(e)) return; patch(e, p); if (!inHand.has(nameOf(e))) { untold.delete(e.sealRoot_hex); out.push(told(e, state, p.outcome)); } };
      const waiting = () => read().filter(e => isHeld(e) && !inHand.has(nameOf(e)));
      // (answered in the book since this page last looked: another tab found it out, and this page still says "not known")
      for (const [root, e] of [...untold]) {
        const kept = read().find(x => sameEntry(x, e)), end = kept?.outcome ?? endOf(record, e), state = answerIn(kept, end);
        if (kept && isHeld(kept)) continue;
        untold.delete(root);
        if (state) out.push(told(kept, state, end));
      }
      for (const e of waiting()) untold.set(e.sealRoot_hex, e);
      for (const e of transits ? read().filter(isHeld) : []) {
        const t = transits.find(x => String(x?.host) === e.host);
        const own = !!t && String(t.sealRoot).toLowerCase() === e.sealRoot_hex;
        if (t) settle(e, own ? 'landed' : 'other', own ? { state: 'landed' } : { state: 'failed', mismatch: true });
        // (the page was away until after the arrival: the march is over, and its end is in the record for good — asked
        //  first, for by then neither the relay nor the list of armies on their way knows anything of it)
        else { const outcome = endOf(record, e); if (outcome !== null) settle(e, 'arrived', { state: 'settled', outcome }); }
      }
      if (looking || now() - lookedAt < GUEST_LOOK_EVERY_MS || !waiting().length) return out;
      looking = true; lookedAt = now();
      try {
        const relay = relayNow(), wallet = identity()?.address;
        let ctx;
        for (const e of waiting()) {
          if (typeof e.signature === 'string') {
            // (a relay started again since the send does not know the name any more, and its "expired" may be two nodes that
            //  have not read equally far: neither is an answer, the blockhash and the herald decide below)
            const s = await statusOf(relay, e.signature).catch(() => null);
            if (s === 'landed') { settle(e, 'landed', { state: 'landed' }); continue; }
            if (s === 'failed') { settle(e, 'failed', { state: 'failed', failure: 'TransactionFailed' }); continue; }
          }
          const p = object(e.posted) && uintText(e.posted.height) ? e.posted : null;
          if (!p?.over) {
            if (p && now() - p.at < GUEST_OVER_FROM_MS) continue;
            ctx ??= await contextOf(relay, wallet).catch(() => false);
            if (!ctx || !still(e)) continue;
            // (an entry that does not say until which block it can land — kept by an older page —: no later than a blockhash of now)
            if (!p) patch(e, { posted: { by: nameOf(e), at: now(), height: ctx.blockhash.last_valid_block_height } });
            else if (BigInt(ctx.blockhash.last_valid_block_height) - BLOCKHASH_BLOCKS > BigInt(p.height)) patch(e, { posted: { ...p, over: { at: now(), slot: Number(ctx.blockhash.context_slot) } } });
            continue;   // (the herald is believed from the NEXT look on: a record read after this moment)
          }
          if (behind || !transits) continue;
          if (!((Number.isSafeInteger(p.over.slot) && record.latestSlot >= p.over.slot) || now() - p.over.at >= GUEST_UNSEEN_MS)) continue;
          const past = isPast(e);
          settle(e, past ? 'past' : 'never', { state: 'failed', failure: past ? 'SponsoredMarchPast' : 'SponsoredMarchNever' });
        }
      } catch { /* the gate closed meanwhile: nothing is known, the next look asks again */ } finally { looking = false; }
      return out;
    },
  });
}

// ================================================================== WHAT THE PAGE SAYS
// The toast already says that the march was not sent and where the host stands (hud/status.mjs UNSENT['march-send']), so
// a refusal's own line is only why, and what to do. No word of a wallet, a signature or a chain: this player has none.

const SAY = {
  // (the words of fguest-act.mjs guestMarchClosedText; that file is not imported here: see SPONSORED_MARCH_PARTS there)
  closed: () => againTexts.marchShut?.() ?? L`いまは送れませんでした。`,
  // (what every order of this player can be refused with — nothing paid at all, whose limit it is and until when, the key, the costs: fagain-text.mjs)
  limit: r => failureText({ ...r, guest: true }),
  later: r => { const again = againTexts.againText?.(r); return again ? L`いまは送れませんでした。${again}` : L`いまは送れませんでした。少し待ってから、もう一度押してください。`; },
  village: () => L`村の記録が、このページの表示と合いませんでした。少し待ってから、もう一度確かめてください。`,
  reload: () => L`このページが古くなっているようです。読み込み直してから、もう一度送ってください。`,
  keep: () => L`このブラウザに進軍の控えを残せなかったので、送りませんでした。読み込み直してから、もう一度押してください。`,
  held: () => L`この軍勢に出した前の進軍の命令が、世界に届いたかどうかを確かめています。わかるまで、この軍勢の進軍は出せません。`,
  // (the card put away while it was being sent, guestSend: before the signature, and after it)
  stopped: () => L`進軍をやめました。命令は送っていません。軍勢は動いていません。`,
  leaving: () => L`進軍の命令は、もう送っています。取り消せません。結果がわかりしだい、ここでお知らせします。`,
};
const GROUPS = Object.freeze({
  closed: ['SponsorMarchOff', 'NotFound'],
  limit: ['SponsorActOff', 'SponsorMarchDailyCount', 'SponsorActDailyCount', 'SponsorActDailySol', 'SponsorMarchWalletLimit', 'SponsorActWalletLimit', 'SponsorActIpLimit', 'SponsorActNotSession', 'SponsorActSessionExpired', 'SponsorMarchOverCost'],
  later: ['RateLimited', 'OperatorLowFunds', 'LocalMarchRpcUnavailable', 'LocalActRpcUnavailable', 'SponsorActBookUnavailable', 'SponsorActPayer', 'BadLocalMarchContext',
    'LocalMarchNoAnswer', 'LocalActNoAnswer', 'LocalMarchChanged', 'LocalMarchRefused', 'LocalMarchFailed'],
  village: ['LocalMarchCitizen', 'LocalMarchHolding', 'LocalMarchProvince', 'LocalMarchNotYourHost', 'LocalMarchWideHolding'],
  reload: ['LocalMarchInvalid', 'LocalMarchNotAllowed', 'LocalMarchSeal', 'LocalMarchSigner', 'LocalMarchMessageMismatch', 'LocalMarchIdentity', 'LocalMarchShape', 'LocalMarchTooLarge',
    'LocalMarchGate', 'SponsorMarchTip', 'NoWallet', 'DevnetPlayOff', 'DevnetPlayResident'],
  keep: ['NoIndexedDB', 'NotSaved'],
  held: ['LocalMarchHeld', 'AlreadySent'],
  stopped: ['MarchStopped'],
});
const GROUP_OF = Object.freeze(Object.fromEntries(Object.entries(GROUPS).flatMap(([g, codes]) => codes.map(c => [c, g]))));

/** The refusals that say the world pays no march now — or nothing at all —: the page asks its switch again. */
export const GUEST_MARCH_CLOSED = Object.freeze([...GROUPS.closed, 'SponsorActOff']);

/**
 * Why a march was not sent, as a function of the language (a notice's `text`), or null for a reason that is not this
 * transport's — the page's own checks (fmarch.mjs checkMarch: too soon, no road, …) already have their words. `r`:
 * `sendMarch`'s refusal with what the submit said beside its code (`programCode`, `retryAt`, `retryIn`).
 */
export function guestMarchText(r) {
  const code = r?.code ?? null;
  if (code === 'LocalActRejected') {
    if (r.programCode === 26) return () => L`送るあいだにターンが変わり、出発する州の前のターンの決着がまだでした。`;
    if (r.programCode === 31) return () => L`送るあいだにターンが変わり、この到着ターンには着けなくなりました。`;
    return Number.isInteger(r.programCode) ? () => failureText({ programCode: r.programCode }) : () => SAY.later(r);
  }
  const g = GROUP_OF[code];
  return g ? () => SAY[g](r) : null;
}
/** The march was taken back before anything was sent (controller.mjs marchKeyEnded). */
export const guestStoppedText = SAY.stopped;
/** Sent, perhaps sent, or still in the relay's line — not known which —: it is looked for on its own; nothing to press. */
export const guestHeldText = () => L`進軍の命令が世界に届いたかどうかを、まだ確かめられていません。自動で確かめています。送り直す必要はありません。`;

const LOOK_SAY = {
  landed: x => (x?.late ? L`送信済みだった進軍は記録されました。着くターンは過ぎ、いまは決着を待っています。` : L`送信済みだった進軍は記録されました。軍勢は進軍中です。`),
  arrived: x => { const end = TRANSIT_OUTCOME_TEXT[TRANSIT_OUTCOMES[x?.outcome - 1]]; return end ? L`この軍勢の進軍は終わりました。結果：${end}。` : L`この軍勢の進軍は終わりました。`; },
  other: () => L`この軍勢は、別の命令でもう進軍しています。`,
  failed: () => L`送った進軍の命令は、受け付けられませんでした。軍勢は動いていません。もう一度送れます。`,
  never: () => L`さきほどの進軍の命令は、世界に届いていませんでした。軍勢は動いていません。もう一度送れます。`,
  past: () => L`さきほどの進軍がどうなったかは、もう確かめられません。`,
};
/** What a look found (`look`'s `state`), as a function of the language. */
export const guestLookText = state => LOOK_SAY[state] ?? null;
/** Where the army is now, when a look says so (`stands`): for a march that is over, and for one nobody can say anything of any more. */
const standsText = ({ state, stands: s }, FS) => (s ? (FS?.holdings ?? []).some(h => h.p === s.p && h.q === s.q && h.tile === s.tile) ? L`軍勢はいま、村にいます。` : L`軍勢はいま、州 ${s.p},${s.q} にいます。`
  : s === null && state === 'past' ? L`この軍勢は、いま見あたりません。` : '');
/**
 * The page's notice (hud/status.mjs) of what a look found, or null. The headline "that did not work" is for an order that
 * did not go through; an army that came home beaten is told as what happened, and stays until it is put away.
 */
export function guestLookNotice(x, FS = null) {
  const say = LOOK_SAY[x.state], text = () => [say(x), standsText(x, FS)].filter(Boolean).join(lang() === 'en' ? ' ' : '');
  if (!say) return null;
  if (x.state === 'landed' || (x.state === 'arrived' && [null, undefined, 1].includes(x.outcome))) return { ok: true, text };
  if (x.state === 'arrived') return { ok: false, loss: true, retry: false, text };
  return { ok: false, busy: false, text, unsent: 'march-held', retry: false, ...(x.state === 'past' ? { code: 'LocalActUnconfirmed' } : {}) };
}
/** The same for the order's own record (villageorders.mjs heldMarchAnswer): an order that was never recorded, or that another one overtook, is answered as an expired one — sent, and it never will be. */
export const guestLookAnswer = state => (state === 'landed' || state === 'arrived' ? 'landed' : state === 'failed' ? 'failed' : 'expired');
/** Whether the order card `c` of that army is out of date: it has left, or it is not where the card has it. */
export const guestLookGone = ({ state, stands: s }, c) => ['landed', 'arrived', 'other'].includes(state) || (state === 'past' && !(s && c?.origin?.p === s.p && c.origin.q === s.q && c.host?.tile === s.tile));

/**
 * `sendMarch`'s answer `r` as the page tells it, with what the submit `said` beside its code (sendMarch passes on the
 * code alone): `ok` also when the herald showed the army on its way while the answer was lost; a march that was sent, or
 * perhaps was, carries its name here as `signature` (the relay's, else this page's own); `text` for everything but a
 * success and the page's own checks; `back`: a success told only when the march was over already, for guestLookNotice.
 */
export function guestMarchAnswer(r, said = null) {
  const end = r.entry?.outcome ?? said?.outcome, back = Number.isInteger(end) ? { back: { state: 'arrived', outcome: end } } : {};
  if (r.ok) return { ...r, ...back };
  if (r.step === 'sent' && r.code === 'network') {
    if (said?.landed === 'landed') return { ...r, ok: true, step: 'onChain', ...back };
    if (said?.landed === 'other') return { ...r, code: 'LocalMarchHeld', text: LOOK_SAY.other };
    return { ...r, code: 'LocalActUnconfirmed', signature: said?.held, text: guestHeldText };
  }
  if (typeof r.signature === 'string') return { ...r, text: r.code === 'TransactionFailed' ? LOOK_SAY.failed : guestHeldText };
  const more = r.step === 'sent' ? { ...(Number.isInteger(said?.programCode) ? { programCode: said.programCode } : {}), ...againPart(said) } : {};
  return { ...r, ...more, text: guestMarchText({ ...r, ...more }) };
}

/**
 * What stands beside the button of an order that can be sent, waits or is being sent: the order in one line out of the card's
 * own markup (its parts are escaped there) — where to, the arrival turn, the odds of a fight where the defenders are known —, and before
 * it what a press does: sends it for good, or (`lags`) waits for the province's turn first. (The other way round, on a phone held sideways,
 * "Once sent, an order cannot be taken back" began on the line that lay behind the key: 2026-12-29.)
 */
function orderInShort(text, lags) {
  const [, to, parts] = /<strong class="os-dest">([^<]*)<\/strong>([\s\S]*?)<\/button>/.exec(text) ?? [], turn = /\d[\d,]*/.exec((parts ?? '').replace(/<[^>]*>/g, ' '))?.[0], odds = /mc-odds-(?!free)[a-z]+">\s*<p class="mc-odds-head"><strong>([^<]*)</.exec(text)?.[1];
  const order = !to || !turn ? null : odds ? L`${to}へ、ターン ${turn} に到着（見込み：${odds}）。` : L`${to}へ、ターン ${turn} に到着。`;
  const press = /class="order-pending"/.test(text) ? L`州のターンの決着を待っています。整いしだい、1回だけ送ります。`
    : lags ? L`押すと、州のターンの決着を待ってから1回だけ送ります。送った命令は取り消せません。` : L`送った命令は取り消せません。`;
  return order ? `${esc(press)}${lang() === 'ja' ? '' : ' '}${order}` : esc(press);
}

/**
 * The order card (hud/marchcard.mjs, written for every devnet page) as this player reads it: its one sentence about a
 * wallet replaced — by the order in short, by what a press waits for while the province is behind, or by the reason when
 * the order cannot be sent as it stands —, and only the tip the operator pays — the Season's minimum, "Standard" — left to
 * choose; once its order is signed (`left`), a card that says so and offers to close, not to cancel. The long rule of what
 * a press does goes from over the keys to the end of the order: over them, the two sentences left 4 to 18 px of a phone's
 * card for the order, and a player pressed without having seen the place, the turn or the odds (seen on the five sizes of
 * 2026-12-26). `card`: the card's markup as a string; anything it does not know is left as it was. `busy`: it is being sent.
 */
export function guestOrderCard(card, { tip, left = false, busy = false } = {}) {
  const text = String(card), grey = /data-act="march-send-wait" disabled/.test(text), listed = /<ul class="problems"><li>([^<]+)</.exec(text)?.[1], long = /<p class="order-irrev order-local-rule">[\s\S]*?<\/p>/.exec(text)?.[0] ?? '';
  // (a main button that cannot be pressed: beside it the first reason of the card's own list, which stands far up in the
  //  scrolled part; while the way is still looked for that list has "no way there" already, so not then. Not while the
  //  order waits for its turn or is being sent; the steps of a send that failed stay on the card and are no such sign)
  const looking = L`道のりを探しています…`, why = !left && !busy && grey && !/class="order-pending"/.test(text) ? (text.includes(`<span class="mc-route">${looking}`) ? looking : listed) : null;
  const rule = why ?? (left ? esc(L`命令を送っています。もう取り消せません。このカードを閉じても、軍勢は出発します。`) : orderInShort(text, !grey && !!listed));
  return text.replace(long, '').replace(/<\/div>(\s*<footer class="order-foot">)/, (_, foot) => `${long}</div>${foot}`)
    .replace(/(<p class="order-irrev order-devnet-rule">[\s\S]*?<span>)[^<]*(<\/span><\/p>)/, (_, a, b) => `${a}${rule}${b}`)
    .replace(/<input type="radio" name="tip" data-bind="tip" value="(\d+)"/g, (all, v) => (v === String(tip) ? all : `${all} disabled`))
    .replace(/(<button [^>]*data-act="compose-close">)[^<]*(?=<\/button>)/g, (all, a) => (left ? `${a}${esc(L`閉じる`)}` : all));
}
