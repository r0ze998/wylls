// The WAR's PRIZE FROM WYLLS (owner r0ze 2026-12-15 22:39 JST, inbox 2026-12-15-2239 「Potは「Wyllsが出す賞金」の表示に変えて、
// 参加費はなしにする」 — supersedes Pot PR 1's pooled table of 2026-12-13): Wylls puts up a fixed prize of 100 Demo USDC for
// each war and the result's winner receives it. NOBODY PAYS ANYTHING: there is no entry, no stake and no escrow; no seat
// puts anything in, nothing is ever deducted from a player, and no amount here ever goes below zero. Demo USDC is practice
// money with no value: no wallet, nothing leaves the page. (The amount, 100, is the same total the pooled table showed
// before — 6 seats x 10 + a 40 bonus — so every number a player sees stays where it was; only who pays changed: Wylls
// alone.) Amounts are kept in USDC's own base units (6 decimals), every number a whole number.
//
// The prize NEVER decides anything: it is read from the world's result (liveworld.mjs goalRecord `prize`), after the
// result is judged; nothing of the world reads it back. So it is as deterministic as the result itself (no draw at all:
// the same seed and inputs give the same prize), it survives a save's replay (save.mjs replays the inputs; the prize
// follows the result), and the war's outcomes are unchanged (goal-playtest.mjs --war gives the same results with it).
//
// A shared first place (a same-turn tie of a win path, demowin.mjs firstWin; the time-up ranking's shared rank 1,
// demowar.mjs timeoutResult — Q-SW1-3 ★: the time-up's first place won) splits the prize equally; Q-POT1-1 ★: the base
// units left over go to the lowest nation index among the winners.
//
// `shares` — the alliances' share promises (20 / 35 / 50 %, spec ch.3 1x3; Pot PR 2; owner r0ze 2026-12-15 22:48, Q-OM-1 (a): kept as "the winner shares
// the Wylls prize with its allies as promised"): `[{from, to, pct}]`, a winner `from` passing `pct` % of its part of the
// prize to its ally `to`. A share only divides the prize: nobody is debited, and the amounts still add up to the prize.
//
// (File and function-group name `demopot` kept: it is imported by many modules and tests; every player-visible word says
//  prize. The records' key is `prize`.)
//
// Pure: no world, no clock, no DOM, no Math.random.

/** USDC's base units in one (Demo) USDC: its 6 decimals. */
export const USDC_UNIT = 1_000_000;

/** The prize (whole Demo USDC) Wylls puts up for each war, and the seats it is judged over. THE one place these values live. */
export const DEMO_PRIZE = Object.freeze({
  /** The seats (the war's six nations). Nobody pays for a seat. */
  seats: 6,
  /** The prize from Wylls: 100 — the earlier table's total (6 x 10 + 40), now paid by Wylls alone. */
  amount: 100,
});

/** The share percentages Pot PR 2's alliances may promise (spec ch.3 1×3: 20 / 35 / 50; the old fixed 25 % is gone). */
export const SHARE_PCTS = Object.freeze([20, 35, 50]);

const whole = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

/** The prize's rules with `over` (an object: some of DEMO_PRIZE's keys) laid over DEMO_PRIZE; a bad value keeps DEMO_PRIZE's. */
export function prizeRules(over = null) {
  const o = over && typeof over === 'object' ? over : {};
  const out = { ...DEMO_PRIZE };
  if (whole(o.seats, 1, 6)) out.seats = o.seats;
  if (whole(o.amount, 0, 1_000_000)) out.amount = o.amount;
  return Object.freeze(out);
}

/** The prize in base units. */
export const prizeTotal = (rules = DEMO_PRIZE) => rules.amount * USDC_UNIT;

/**
 * The winners' equal split of `total` base units: `paid[n]` for n = 0 … seats − 1. The base units left over (fewer than
 * the winners) go to the lowest nation index among them (Q-POT1-1 ★). No winners → nobody is paid (all zero).
 */
export function splitPrize(total, winners, seats = DEMO_PRIZE.seats) {
  const paid = new Array(seats).fill(0);
  const ws = [...new Set((winners ?? []).filter(n => whole(n, 0, seats - 1)))].sort((a, b) => a - b);
  if (!ws.length) return paid;
  const each = Math.floor(total / ws.length), rest = total - each * ws.length;
  for (const n of ws) paid[n] = each;
  paid[ws[0]] += rest;
  return paid;
}

/**
 * The share promises applied to the winners' parts of the prize: each promise `{from, to, pct}` whose `from` was
 * paid and whose pct is one of SHARE_PCTS moves floor(pct % of `from`'s split payout) to `to`. Promises are applied in
 * their order, each on the payout `from` had from the split (not on what an earlier promise moved), so their order does
 * not change the amounts. → a new array; the total is unchanged.
 * (Pot PR 2, Q-POT2-1 ★) A winner whose promises add up to MORE than 100 % (several alliances: 50 + 35 + 20) pays each of
 * them scaled by 100 / that total — floor(payout × pct / total) — so it never pays out more than its payout (no negative
 * amount), and the order still does not matter.
 */
export function applyShares(paid, shares = []) {
  const out = [...paid], base = [...paid];
  const ok = s => s && whole(s.from, 0, out.length - 1) && whole(s.to, 0, out.length - 1) && s.from !== s.to && SHARE_PCTS.includes(s.pct);
  const owed = new Array(out.length).fill(0);
  for (const s of shares ?? []) if (ok(s)) owed[s.from] += s.pct;
  for (const s of shares ?? []) {
    if (!ok(s)) continue;
    const move = Math.floor(base[s.from] * s.pct / Math.max(100, owed[s.from]));
    if (move <= 0) continue;
    out[s.from] -= move;
    out[s.to] += move;
  }
  return out;
}

/**
 * The prize's record (goalRecord `prize`): the prize and, once the match has a result, who received what. `result`: the
 * goal record's result (null while the match runs). → `{v, from, currency, unit, seats, total, state, winners, paid,
 * shares, timeout}` — amounts in base units; `from` 'wylls' (who puts it up); state 'open' (no result yet) or 'paid';
 * `paid[n]` ≥ 0 and the paid amounts add up to `total` once paid (0 everywhere while open). There is no entry, stake or
 * net: nobody pays anything in.
 */
export function prizeRecord(rules = DEMO_PRIZE, result = null, { shares = [] } = {}) {
  const total = prizeTotal(rules);
  const winners = result && Array.isArray(result.nations) ? [...new Set(result.nations.filter(n => whole(n, 0, rules.seats - 1)))].sort((a, b) => a - b) : [];
  const paid = result && winners.length ? applyShares(splitPrize(total, winners, rules.seats), shares) : new Array(rules.seats).fill(0);
  const state = result && winners.length ? 'paid' : 'open';
  return {
    v: 2, from: 'wylls', currency: 'Demo USDC', unit: USDC_UNIT, seats: rules.seats, total,
    state, winners: state === 'paid' ? winners : [], paid,
    shares: state === 'paid' ? (shares ?? []).map(s => ({ ...s })) : [], timeout: !!(result && result.timeout),
  };
}
