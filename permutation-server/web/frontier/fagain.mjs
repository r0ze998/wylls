// WHEN A REFUSED REQUEST CAN BE MADE AGAIN (launch-lane3, 2026-12-26). The gateway names it, and the page says it in the
// player's own clock: `retryAt` (unix seconds: permutation-gateway join-sponsor.mjs, quota.mjs), `retryIn` (seconds:
// devnet-play-act.mjs, routes/relay.mjs), or only the header `Retry-After` (guards.mjs; the front server passes it on).
// A refusal can come long before a day's limit is reached — the gateway shares the last places out —, so the time is
// always the gateway's own word: the page never makes one up from "today" or "midnight".
// The sentences themselves are in fagain-text.mjs, which comes later (fagain-load.mjs): the first load holds what decides, not
// what is said. No import here: the walletless demo's world reads this file too (through fi18n.mjs).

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

/** The longest pause between two questions that got no answer (ms), and after how long without one the page says so. */
const PAUSE_MS = 30_000, LONG_MS = 50_000;
/**
 * ASKED UNTIL IT IS ANSWERED (launch-lane3, 2026-12-27; found by the lane's checker). The page asks its gateway once, at its
 * start, what it carries in this world; when that one answer was lost — a gateway that starts anew, a weak phone network, a
 * hall full of people behind one address (429) — it told every visitor for good that they need a wallet. `ask()`: the
 * question → true once it is answered (a clear "no" too), else what came in its place, which may name a wait (againOf).
 * Asked again soon at first, then about every half minute, each page at a moment of its own; never before the wait that was
 * named, never two at a time, not while nobody looks at the page (`hidden`).
 * → `now()`: ask at once (the start, or a press: soon again after it, too); `open()`: no answer yet; `long()`: for about a minute.
 */
export function askUntil(ask, { hidden = () => !!globalThis.document?.hidden, random = Math.random, timer = (f, ms) => setTimeout(f, ms) } = {}) {
  let pause = 0, turn = 0, asking = false, open = true, first = 0, from = 0;
  const later = ms => { const mine = ++turn; timer(() => { if (mine === turn) hidden() ? later(2_000) : one(); }, ms); };
  async function one() {
    const t = Date.now();
    if (!open || asking || t < from) return;
    asking = true; turn++; first ||= t;
    let r = null; try { r = await ask(); } catch (e) { console.error('frontier gateway:', e); }
    asking = false; open = r !== true;
    if (!open) return r;
    const some = random(), named = r?.retryIn ? r.retryIn * 1000 : Math.max(0, (againAt(r) ?? 0) * 1000 - Date.now());
    from = Date.now() + named; pause = Math.min(PAUSE_MS, pause * 2 || 2_000);
    later(Math.max(named * (1 + some / 4), pause * (0.75 + some / 2)));
    return r;
  }
  return { now: () => { pause = 0; return one(); }, open: () => open, long: () => open && first > 0 && Date.now() - first > LONG_MS };
}

/** What fagain-text.mjs says, once it is here (fagain-load.mjs); until then every text is the one the code had before. (And `pays`, from controller.mjs, for it.) */
export const againTexts = {};
