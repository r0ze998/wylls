// WHEN A REFUSED REQUEST CAN BE MADE AGAIN (launch-lane3, 2026-12-26). The gateway names it, and the page says it in the
// player's own clock: `retryAt` (unix seconds: permutation-gateway join-sponsor.mjs, quota.mjs), `retryIn` (seconds:
// devnet-play-act.mjs, routes/relay.mjs), or only the header `Retry-After` (guards.mjs; the front server passes it on).
// A refusal can come long before a day's limit is reached — the gateway shares the last places out —, so the time is
// always the gateway's own word: the page never makes one up from "today" or "midnight".
import { L, fmtDateTime, fmtNum } from '../lang.mjs';

/** A shorter wait is said in seconds, a longer one by the clock. */
const SOON_S = 60;
/** The operator's limits are over within a day: a "time" further away than this is none. */
const FAR_S = 3 * 86_400;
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

/** `at` (unix seconds) on the player's clock, with the day when it is not today; the next full minute, never one too early. */
export function clockText(at, now = Date.now()) {
  const d = new Date(Math.ceil(at / 60) * 60_000), today = d.toDateString() === new Date(now).toDateString();
  return fmtDateTime(d, { ...(today ? {} : { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit' });
}
/** The moment a refusal names (unix seconds) when it is a believable one, else null. */
export const againAt = (r, now = Date.now()) => (whole(r?.retryAt) !== null && Math.abs(r.retryAt - now / 1000) < FAR_S ? r.retryAt : null);
/** What to do about a refusal that names its wait, in one sentence; '' when it names none. A moment goes before a wait. */
export function againText(r, now = Date.now()) {
  const at = againAt(r, now), s = whole(r?.retryIn) ?? 0;
  if (at !== null) return L`${clockText(at, now)} を過ぎたら、もう一度押してください。`;
  return s > 0 && s <= FAR_S ? L`${fmtNum(Math.max(2, s))} 秒ほど待ってから、もう一度押してください。` : '';
}
