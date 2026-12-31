// DEVNET PLAY, a player who started with the BROWSER KEY (fbrowserkey.mjs; p2-w4-guest-join-jp-audit, r0ze 2026-12-24
// Q-P2F5-1 (a)) — the page's side of the FEE-PAID act (item25-actions; permutation-gateway devnet-play-act.mjs
// `sponsoredContext` / `sponsoredSubmit`). The browser key holds no SOL, so its village's acts cannot be the wallet-paid
// ones of flocalplay-act.mjs `submitLocalAct`; the acts the operator lists (the gateway's info `actions.commands`) go here:
//
//   context  POST /gw/f/devnet-play/act/context    {schema: …-act-sponsored-context-v1, wallet} → a blockhash and one of
//            the relay's pool payers to build on
//   build    the wallet-paid message of the game's OWN builder (flocalplay-act.mjs `localActMessage`, exactly what the
//            gateway rebuilds), turned into its two-signer form by the shared `sponsoredActMessage`: actor = the
//            Citizen's session key, payer and fee payer = the pool payer. No command, account or field is changed.
//   sign     the browser key's SESSION key signs that message (the second signature slot; the payer's stays empty)
//   submit   POST /gw/f/devnet-play/act/sponsored  ONE POST, the intent stated beside the transaction. The relay checks
//            everything again, co-signs as payer, simulates (the payer may lose the fee and nothing more) and sends once.
// The transaction's signature is the PAYER's, so it is known only from the relay's answer: it is then followed by the
// ordinary devnet act status route. When the POST gets no answer at all there is nothing to follow — that is said as
// such (`SponsoredActNoAnswer`), never as "not sent".
import { localActIntentOf, localActMessage, postLocalAct, DEVNET_ACT_CONTEXT_PATH, LOCAL_ACT_PRESEND_REFUSALS, LOCAL_ACT_REJECTED } from './flocalplay-act.mjs';
import { DEVNET_SPONSORED_MARCH_PATH, DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA, DEVNET_SPONSORED_ACT_PATH, DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA, DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, DEVNET_SPONSORED_ACT_COMMANDS, sponsoredActMessage } from './fsponsored-act.mjs';
import { localMarchIntentOf, localMarchMessageOf, localMarchBinding, postLocalMarch } from './flocalplay-march.mjs';
import { loadBook, saveBook, mark, sameEntry } from './marchbook.mjs';
import { failureText, TRANSIT_OUTCOME_TEXT } from './fi18n.mjs';
import { TRANSIT_OUTCOMES } from './flog.mjs';
import { wireTransaction } from '../sdk/solana-tx.mjs';
import { decode, encode } from '../sdk/base58.mjs';
import { toBase64 } from '../sdk/bytes.mjs';
import { esc } from '../util.mjs';
import { L } from '../lang.mjs';
import { againOf, againPart, againTexts } from './fagain.mjs';

export const SPONSORED_ACT_MAX_BYTES = 16 * 1024;
export const SPONSORED_ACT_TIMEOUT_MS = 30_000;

const fail = code => { throw Object.assign(new Error(code), { code }); };
const check = (ok, code) => { if (!ok) fail(code); };
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const address = v => { try { const b = decode(v); return typeof v === 'string' && v.length <= 44 && b.length === 32 && encode(b) === v; } catch { return false; } };
const signatureText = v => { try { return typeof v === 'string' && v.length <= 90 && decode(v).length === 64; } catch { return false; } };
const uintText = v => typeof v === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(v);
const codeOf = (e, fallback) => (typeof e?.code === 'string' && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(e.code) ? e.code : fallback);

/** The acts of `listed` (the gateway's `actions.commands`) this page can send fee-paid: those the shared list names too. */
export const sponsoredActNames = listed => Object.freeze((Array.isArray(listed) ? listed : []).filter(n => typeof n === 'string' && DEVNET_SPONSORED_ACT_COMMANDS.includes(n)));

/** The world does not pay marches (yet) — or, `none`, no order at all —, in fagain-text.mjs's words; without them only that it was not sent, which is as true. */
export const guestMarchClosedText = (none = false) => againTexts.marchShut?.(none) ?? L`いまは送れませんでした。`;

/** One bounded POST of JSON to the fee-paid act route; never a retry, never credentials. A refusal throws its code with `refused: true` and, where the relay names one, when to ask again (fagain.mjs). */
export const postSponsoredAct = (origin, body, opts = {}) => postSponsored(origin, DEVNET_SPONSORED_ACT_PATH, body, opts);
/** The same POST to `path` (the fee-paid march's route: fguest-march.mjs). */
export async function postSponsored(origin, path, body, { fetch: fetcher = (...a) => globalThis.fetch(...a), timeoutMs = SPONSORED_ACT_TIMEOUT_MS } = {}) {
  const text = JSON.stringify(body); check(text.length <= SPONSORED_ACT_MAX_BYTES, 'LocalActTooLarge');
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), timeoutMs);
  let res, raw;
  try {
    res = await fetcher(`${origin}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: text, credentials: 'omit', cache: 'no-store', redirect: 'error', signal: abort.signal });
    raw = await res.text();
  } catch { fail('LocalActNoAnswer'); } finally { clearTimeout(timer); }
  check(typeof raw === 'string' && raw.length <= SPONSORED_ACT_MAX_BYTES, 'LocalActTooLarge');
  let value; try { value = JSON.parse(raw); } catch { fail('LocalActNoAnswer'); }
  if (!res.ok) throw Object.assign(new Error('refused'), { code: codeOf(value, 'LocalActRefused'), refused: true, status: res.status, detail: value?.detail, ...againOf(value, res.headers) });
  return value;
}

/**
 * (launch-lane3, 2026-12-31) The refusals of such an order that the relay makes BEFORE its one send, and its runner's definite "not taken". A closed list, as for every other sender of this page (flocalplay-act.mjs, fguest-march.mjs):
 * after any other answer the order may be out. `LocalActMessageUsed`: the relay has these very bytes already (a browser posts them again by itself when the connection broke before the answer); `LocalActSendRefused`: its send was
 * attempted; the herald's `RelayUnavailable` and `RelayTimeout`: it lost its line to the relay. Taken for "not sent", such an order was called failed, and the player's next press paid for it a second time.
 */
const NOT_SENT = [...LOCAL_ACT_PRESEND_REFUSALS, ...LOCAL_ACT_REJECTED, 'NotFound', 'RateLimited', 'OperatorLowFunds', 'SponsorActOff', 'SponsorActNotAllowed', 'SponsorActPaysRent', 'SponsorActPayer', 'SponsorActNotSession',
  'SponsorActSessionExpired', 'SponsorActBookUnavailable', 'SponsorActDailyCount', 'SponsorActDailySol', 'SponsorActWalletLimit', 'SponsorActIpLimit'];

/**
 * Send one fee-paid act, answering as flocalplay-act.mjs `submitLocalAct`: `{ok: true, signature, message, feePayer,
 * lastValidBlockHeight, bytes}` once the relay named the transaction's signature, or `{ok: false, code, error}`.
 * `deps`: `allowed()` → the devnet gate (`{ok, relay}`), `identity()` → the wallet's devnet identity, `rulesetHash()`,
 * `signer()` → the connected key's handle (`{address, destroyed: false}`), `lane` (devnetLane), `session` →
 * `{address, sign(bytes) → 64 bytes}` (the browser key's session key), `names` (what the gateway lists), `post` /
 * `postSubmit` (tests).
 */
export async function submitSponsoredAct({ name, v, fields }, { allowed, identity, rulesetHash, signer, lane, session, names = DEVNET_SPONSORED_ACT_COMMANDS, post = postLocalAct, postSubmit = postSponsoredAct } = {}) {
  const no = (code, extra = {}) => ({ ok: false, code, error: code, ...extra });
  const statusOf = e => (e?.refused === true && Number.isInteger(e.status) ? { httpStatus: e.status } : codeOf(e, '') === 'LocalActNoAnswer' ? { httpStatus: 503 } : {});
  let attempted = false;
  try {
    const gate = () => { const a = allowed(); if (!a?.ok) fail(a?.code ?? 'LocalActNotAllowed'); return a.relay; };
    const origin = gate();
    const i = identity(), w = signer(), s = typeof session === 'function' ? session() : session;
    check(object(i) && address(i.address) && address(i.programId) && address(i.seasonAddress) && i.cluster === 'devnet' && lane?.kind === 'devnet', 'LocalActIdentity');
    check(DEVNET_SPONSORED_ACT_COMMANDS.includes(name) && names.includes(name) && lane.names.includes(name), 'SponsorActNotAllowed');
    check(!!w && w.destroyed === false && w.address === i.address, 'LocalActSigner');
    check(object(s) && address(s.address) && s.address !== i.address && typeof s.sign === 'function', 'SponsorActNotSession');
    const wallet = i.address;
    const hash = rulesetHash(); check(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), 'LocalActIdentity');
    const intent = localActIntentOf(name, v, fields, wallet);
    const ctx = await post(origin, DEVNET_ACT_CONTEXT_PATH, { schema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, wallet });
    check(object(ctx) && ctx.wallet === wallet && object(ctx.blockhash) && address(ctx.blockhash.hash) && uintText(ctx.blockhash.last_valid_block_height)
      && address(ctx.fee_payer) && ctx.fee_payer !== wallet && ctx.fee_payer !== s.address, 'BadLocalActContext');
    const walletMessage = localActMessage(intent, i, hash, ctx.blockhash.hash, lane);
    let message; try { message = sponsoredActMessage(walletMessage, { programId: i.programId, wallet, session: s.address, feePayer: ctx.fee_payer }); } catch { fail('SponsorActNotSession'); }
    const height = Number(ctx.blockhash.last_valid_block_height);
    // (the context was awaited: the page, the identity and the key are asked again before anything is signed)
    check(gate() === origin && signer() === w && identity() === i, 'LocalActChanged');
    const sig = Uint8Array.from(await s.sign(message));
    check(sig.length === 64, 'LocalActSigner');
    // the payer's slot (the first signer) stays empty: the relay fills it
    const wire = wireTransaction(message, { [s.address]: sig });
    check(gate() === origin && signer() === w && identity() === i, 'LocalActChanged');
    // from here the transaction may reach the chain: ONE POST
    attempted = true;
    const answer = await postSubmit(origin, { schema: DEVNET_SPONSORED_ACT_SUBMIT_SCHEMA, wallet, name: intent.name, subject: intent.subject, fields: intent.fields, transaction_b64: toBase64(wire) });
    check(object(answer) && ['submitted', 'unknown'].includes(answer.status) && signatureText(answer.signature) && answer.name === intent.name, 'SponsoredActNoAnswer');
    return { ok: true, signature: answer.signature, message, feePayer: ctx.fee_payer, lastValidBlockHeight: height, bytes: wire.length, sponsored: true };
  } catch (e) {
    const code = codeOf(e, 'LocalActFailed');
    if (!attempted) return no(code, { ...statusOf(e), ...againPart(e) });
    // A refusal the relay states before its one send (the validation, the caps, the simulation, the book): not sent. The
    // runner's definite "not taken" carries the program's code.
    if (e?.refused === true && NOT_SENT.includes(code)) {
      const pc = e.detail?.program_code;
      return no(code, { ...statusOf(e), ...againPart(e), ...(Number.isInteger(pc) && pc >= 0 && pc <= 0xffffffff ? { programCode: pc } : {}) });
    }
    // It may be out — the relay has it already, its send was attempted, or no believable answer came —: with the relay's
    // signature the act is followed, without it nothing can be asked — said as that, and never built again by this call.
    const known = e?.detail?.signature;
    if (signatureText(known)) return { ok: true, signature: known, message: null, feePayer: null, lastValidBlockHeight: null, bytes: 0, outcome: 'unknown', relayCode: code, sponsored: true };
    return no('SponsoredActNoAnswer', { sent: true });
  }
}

/**
 * (launch-lane3) What fguest-march.mjs uses of the files above, handed to it (its `use`): it comes after the first load, and
 * importing them itself would cut the page's one big file into pieces, for every visitor (flate.mjs).
 * `postSponsoredMarch`: one bounded POST to the fee-paid march route (never a retry, never credentials).
 */
export const SPONSORED_MARCH_PARTS = Object.freeze({ loadBook, saveBook, mark, sameEntry, failureText, TRANSIT_OUTCOME_TEXT, TRANSIT_OUTCOMES, againPart, againTexts, esc, wireTransaction, decode, encode, toBase64,
  contextSchema: DEVNET_SPONSORED_ACT_CONTEXT_SCHEMA, submitSchema: DEVNET_SPONSORED_MARCH_SUBMIT_SCHEMA,
  sponsoredActMessage, localMarchIntentOf, localMarchMessageOf, localMarchBinding, postLocalMarch,
  postSponsoredMarch: (origin, body, opts = {}) => postSponsored(origin, DEVNET_SPONSORED_MARCH_PATH, body, opts) });
