// The WAR's DEMO USDC POT (Pot PR 1, owner r0ze 2026-12-13 18:09 JST — specs "Wylls ゲーム仕様【確定版】" ch.0 「賞金戦（メイン
// モード）の組み立て」 and ch.6 「12/13追加：Demo USDCのポットと仮面の正体開示」 PR 1): every one of the six seats puts in 10 Demo
// USDC and the operator adds a bonus of 40 — POT 100 — and the winner takes all. Demo USDC is practice money: no value, no
// wallet, nothing leaves the page; the amounts and rules are the real table's one to one (spec ch.6), so the amounts are
// kept in USDC's own base units (6 decimals) and every number here is a whole number.
//
// The pot NEVER decides anything: it is read from the world's result (liveworld.mjs goalRecord `pot`), after the result is
// judged; nothing of the world reads it back. So it is as deterministic as the result itself (no draw at all: the same seed
// and inputs give the same pot), it survives a save's replay (save.mjs replays the inputs; the pot follows the result),
// and the war's outcomes are unchanged (goal-playtest.mjs --war gives the same results with and without it).
//
// A shared first place (a same-turn tie of a win path, demowin.mjs firstWin; the time-up ranking's shared rank 1,
// demowar.mjs timeoutResult — Q-SW1-3 ★: the time-up's first place won) splits the pot equally; Q-POT1-1 ★: the base
// units left over go to the lowest nation index among the winners.
//
// Pot PR 2's hook: `shares` — the alliances' share promises (20 / 35 / 50 %, spec ch.3 1×3) the world will hand in once
// they exist: `[{from, to, pct}]`, a winner `from` passing `pct` % of its own payout to its ally `to`. Pot PR 1 has no
// promises (no UI, the world passes none); the function is there so PR 2 only has to fill the list.
//
// Pure: no world, no clock, no DOM, no Math.random.

/** USDC's base units in one (Demo) USDC: its 6 decimals, as the real table's. */
export const USDC_UNIT = 1_000_000;

/** The pot's numbers (whole Demo USDC): seats × entry + the operator's bonus. THE one place these values live. */
export const DEMO_POT = Object.freeze({
  /** The seats at the table (the war's six nations: the player and five AI). */
  seats: 6,
  /** Each seat's entry. */
  entry: 10,
  /** The operator's bonus added to every table. */
  bonus: 40,
});

/** The share percentages Pot PR 2's alliances may promise (spec ch.3 1×3: 20 / 35 / 50; the old fixed 25 % is gone). */
export const SHARE_PCTS = Object.freeze([20, 35, 50]);

const whole = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

/** The pot's rules with `over` (an object: some of DEMO_POT's keys) laid over DEMO_POT; a bad value keeps DEMO_POT's. */
export function potRules(over = null) {
  const o = over && typeof over === 'object' ? over : {};
  const out = { ...DEMO_POT };
  if (whole(o.seats, 1, 6)) out.seats = o.seats;
  if (whole(o.entry, 0, 1_000_000)) out.entry = o.entry;
  if (whole(o.bonus, 0, 1_000_000)) out.bonus = o.bonus;
  return Object.freeze(out);
}

/** The pot in base units: seats × entry + bonus. */
export const potTotal = (rules = DEMO_POT) => (rules.seats * rules.entry + rules.bonus) * USDC_UNIT;

/**
 * The winners' equal split of `total` base units: `paid[n]` for n = 0 … seats − 1. The base units left over (fewer than
 * the winners) go to the lowest nation index among them (Q-POT1-1 ★). No winners → nobody is paid (all zero).
 */
export function splitPot(total, winners, seats = DEMO_POT.seats) {
  const paid = new Array(seats).fill(0);
  const ws = [...new Set((winners ?? []).filter(n => whole(n, 0, seats - 1)))].sort((a, b) => a - b);
  if (!ws.length) return paid;
  const each = Math.floor(total / ws.length), rest = total - each * ws.length;
  for (const n of ws) paid[n] = each;
  paid[ws[0]] += rest;
  return paid;
}

/**
 * (Pot PR 2's hook) The share promises applied to the winners' payouts: each promise `{from, to, pct}` whose `from` was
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
 * The pot's record (goalRecord `pot`): the rules, the total, each seat's stake and, once the match has a result, who was
 * paid what. `result`: the goal record's result (null while the match runs). → `{v, currency, unit, seats, entry, bonus,
 * total, stakes, state, winners, paid, net, shares, timeout}` — amounts in base units; state 'open' (no result yet) or
 * 'paid'; `net[n]` = paid − stake; `shares`: the promises applied (Pot PR 2; [] now).
 */
export function potRecord(rules = DEMO_POT, result = null, { shares = [] } = {}) {
  const stake = rules.entry * USDC_UNIT, total = potTotal(rules);
  const stakes = new Array(rules.seats).fill(stake);
  const winners = result && Array.isArray(result.nations) ? [...new Set(result.nations.filter(n => whole(n, 0, rules.seats - 1)))].sort((a, b) => a - b) : [];
  const paid = result && winners.length ? applyShares(splitPot(total, winners, rules.seats), shares) : new Array(rules.seats).fill(0);
  const state = result && winners.length ? 'paid' : 'open';
  return {
    v: 1, currency: 'Demo USDC', unit: USDC_UNIT, seats: rules.seats, entry: rules.entry, bonus: rules.bonus, total, stakes,
    state, winners: state === 'paid' ? winners : [], paid, net: paid.map((x, n) => (state === 'paid' ? x - stakes[n] : 0)),
    shares: state === 'paid' ? (shares ?? []).map(s => ({ ...s })) : [], timeout: !!(result && result.timeout),
  };
}
