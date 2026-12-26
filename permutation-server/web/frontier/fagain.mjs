// WHEN A REFUSED REQUEST CAN BE MADE AGAIN (launch-lane3, 2026-12-26). The gateway names it, and the page says it in the
// player's own clock: `retryAt` (unix seconds: permutation-gateway join-sponsor.mjs, quota.mjs), `retryIn` (seconds:
// devnet-play-act.mjs, routes/relay.mjs), or only the header `Retry-After` (guards.mjs; the front server passes it on).
// A refusal can come long before a day's limit is reached — the gateway shares the last places out —, so the time is
// always the gateway's own word: the page never makes one up from "today" or "midnight".
// The sentences themselves are in fagain-text.mjs, which comes later (loadAgainTexts): the first load holds what decides,
// not what is said.
import { latePart } from './flate.mjs';

/** A shorter wait is said in seconds, a longer one by the clock. */
const SOON_S = 60;
/** The operator's limits are over within a day: a "time" further away than this is none. */
export const FAR_S = 3 * 86_400;
const whole = v => (Number.isSafeInteger(v) ? v : null);

/**
 * The wait an answer names, as the page keeps it beside the refusal's code: `{retryAt}` (unix seconds), or `{retryIn}`
 * (seconds) when it is a short one; `{}` when it names none. `headers`: the answer's own (a fetch `Headers`).
 */
export function againOf(body, headers = null, now = Date.now()) {
  if (whole(body?.retryAt) !== null) return { retryAt: body.retryAt };
  const h = headers?.get?.('retry-after') ?? '', s = whole(body?.retryIn) ?? (/^\d{1,6}$/.test(h) ? Number(h) : 0);
  if (s <= 0 || s > FAR_S) return {};
  return s < SOON_S ? { retryIn: s } : { retryAt: Math.ceil(now / 1000) + s };
}
/** Of a refusal `r` (an answer, an error, a notice): only the wait it names, to pass on beside another code. */
export const againPart = r => ({ ...(whole(r?.retryAt) !== null ? { retryAt: r.retryAt } : {}), ...(whole(r?.retryIn) !== null ? { retryIn: r.retryIn } : {}) });
/** What a card keeps of the refusal its notice shows, so that fi18n.mjs `failureText` says the same there. */
export const keptRefusal = r => ({ code: r?.code ?? 'Error', ...againPart(r), ...(r?.guest ? { guest: true } : {}) });

/** The moment a refusal names (unix seconds) when it is a believable one, else null. */
export const againAt = (r, now = Date.now()) => (whole(r?.retryAt) !== null && Math.abs(r.retryAt - now / 1000) < FAR_S ? r.retryAt : null);
/** Whether a refusal names when to ask again at all. */
export const waitNamed = r => againAt(r) !== null || (whole(r?.retryIn) ?? 0) > 0 && r.retryIn <= FAR_S;

/** What fagain-text.mjs says, once it is here (it writes itself in); until then every text is the one the code had before. */
export const againTexts = {};
const texts = latePart('what a refusal says of the time', () => import('./fagain-text.mjs'), () => import('./fagain-text.mjs?retry=1'), () => import('./fagain-text.mjs?retry=2'));
/** Bring the sentences: at the start of a real world's page, and again at a refusal if that failed. Never in the walletless demo, which meets no operator. `then`: draw again. */
export const loadAgainTexts = (then = null) => (globalThis.__wyllsDemo || againTexts.refusedNow ? null : texts(then));
