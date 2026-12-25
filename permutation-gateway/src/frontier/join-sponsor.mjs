// Operator-paid Join with a per-day cap and abuse limits (item 25 slice 1; r0ze 2026-12-07 Q1 b: "the operator pays
// devnet fees for Join, with a per-day cap — wire the existing relay path into the devnet entry").
//
// The relay's POST /f/join (routes/relay.mjs `sponsor`) already co-signs a wallet-signed Join with a pool payer, after
// the shape allowlist, the authority's signature, the replay barrier (durable `relayPending` + the in-memory claim), the
// per-signer / per-address rate limits and the per-citizen quota, and a simulation whose drain guard bounds what the
// payer may lose (fee + rent(Citizen)). This book adds the operator's OWN money limits on top, for Joins only:
//
//   * a daily cap on the number of sponsored Joins (`dailyCount`) and on the lamports they may cost (`dailyLamports`,
//     counted as fee + rent the simulation really moved; reserved at the worst case while a Join is checked);
//   * per day: at most `perWallet` Joins per Join authority (the wallet, or a walletless guest key acting as one),
//     `perIp` per client network (`networkOf`: IPv4 address / IPv6 /48; public listener only),
//     `perGuest` per device guest key (optional proof in the request; required with `requireGuest`).
//
// The day is the OPERATOR's day (wall clock, UTC shifted by `dayOffsetMinutes`, default +540 = JST midnight), not the
// game day: these are money limits, and they reset when the operator's budget does.
//
// Life of one Join: `reserve()` (synchronous: concurrent Joins cannot both pass the last unit) → the relay's checks and
// simulation → `ticket.commit()` from `sponsor`'s `beforeSend` (synchronous, written to the state store BEFORE the bytes
// leave; a failed write refuses the Join: fail closed) → `ticket.settle(actual)` after the RPC accepted it (lowers the
// lamports from the reserved worst case to fee + moved). A refusal anywhere before the commit calls `ticket.release()`:
// nothing is counted. After the commit an ambiguous RPC outcome stays counted (it may have landed), the safe direction for
// money. Only a send that is PROVEN to have never landed gives its place back (`giveBack`; the proof is agent/fate.mjs
// `expired`, never time alone): the operator paid nothing for it, and without that a player whose first village was
// dropped had their one free village paid zero times, for good. What was counted is in the receipt `commit()` returns; it
// is kept in the send's own record (routes/relay.mjs), so this works after a restart too. The fee-paid acts below have none.
//
// item25-actions (r0ze Q-I25-3-3 (a), 2026-12-07 15:05: "the operator relay also pays in-game action fees under the SAME
// daily cap"): with `--sponsor-acts` the same book also holds the fee-paid ACTS (devnet-play-act.mjs `sponsoredSubmit`
// and, on a live cluster's public listener, POST /f/relay's player shapes). They share the daily SOL cap with the Joins
// (`dailyLamports`: Joins' lamports + acts' lamports ≤ the cap); the act count cap and the per-wallet / per-address act
// limits are their own (`acts`), because one player sends many acts a day and only one Join. `reserveAct` has the same
// life (reserve → commit before the bytes leave, fail closed → settle → release before the commit).
// item25-1-village (r0ze 2026-12-07 Q-I25-1-2 = b): the player's FIRST village is sponsored once too, by the same book
// (`kind: 'village'`, POST /f/relay's PlaceHome / FileTicket of a Citizen with no holding; routes/relay.mjs
// withVillageSponsor), with `--sponsor-first-village` on top of `--sponsor-join`:
//
//   * it is counted in the SAME daily caps: one unit of `dailyCount` and its lamports in `dailyLamports` (a player's
//     onboarding is then two units: the Join and the first village);
//   * ONCE per wallet and once per device guest key, ever (not per day): `state.sponsorVillageDone` keeps the wallet and
//     the guest key with the day it was used; a wallet whose village was lost later places the next one wallet-paid;
//   * per day at most `perIp` first villages per client network (its own count, beside the Joins').
//
// launch lane 2 (2026-12-25): FAIR SHARES (`limits.fairShares`; the relay's configuration turns them on, --sponsor-fair-shares
// off turns them off). The operator's numbers stay the caps; the shares only decide who gets the last of them. One rule,
// used for a wider network group, for a player's acts and for the marches' money:
//
//   * nobody may have taken more than what is still left (`shareWait`). One group alone gets half of the day, two get a
//     third each, and so on: someone who has had nothing yet passes for as long as anything is left. In the last quarter
//     of the operator's day the room kept for others is let go, so nothing is left unused at midnight;
//   * a Join is taken only with room for its first village too (count and SOL), and that room is kept for the player.
//
// What is stored (state.sponsorJoin): the day, the two totals, and per-key counts for that day only. Client addresses
// are never stored or logged as such: only `ipTag` (sha256 of a fixed domain, the day and the bucket, 16 hex). Wallet and
// guest keys are public keys (a wallet is on chain anyway); logs show them shortened.
import { createHash } from 'node:crypto';
import { addressBucket } from '../guards.mjs';
import { RouteError } from '../routes/errors.mjs';

export const LAMPORTS_PER_SOL = 1_000_000_000;
/** A typo guard, not a policy: a daily SOL cap above this is refused at start (devnet test SOL only). */
export const SPONSOR_JOIN_MAX_DAILY_SOL = 10;
export const SPONSOR_JOIN_DEFAULTS = Object.freeze({ perWallet: 1, perIp: 3, perGuest: 1, requireGuest: false, dayOffsetMinutes: 540 });
/** item25-actions: the act limits when the operator states none (a day's acts of ~100 players; the SOL cap is shared). */
export const SPONSOR_ACTS_DEFAULTS = Object.freeze({ dailyCount: 2000, perWallet: 200, perIp: 400 });
/** item25-depart: the march limits when the operator states none (inside the act limits and the shared SOL cap; Q-I25-D-1). */
export const SPONSOR_MARCHES_DEFAULTS = Object.freeze({ dailyCount: 200, perWallet: 20 });
/** The refusal codes of this book (the page has a text for each: web/frontier/fi18n.mjs). */
export const SPONSOR_CODES = Object.freeze(['SponsorJoinOff', 'SponsorDailyCount', 'SponsorDailySol', 'SponsorWalletLimit', 'SponsorIpLimit',
  'SponsorGuestLimit', 'SponsorGuestRequired', 'SponsorGuestProof', 'SponsorBookUnavailable']);
/** item25-actions: the refusal codes of the fee-paid acts (the book's and devnet-play-act.mjs `sponsoredSubmit`'s). */
export const SPONSOR_ACT_CODES = Object.freeze(['SponsorActOff', 'SponsorActDailyCount', 'SponsorActDailySol', 'SponsorActWalletLimit', 'SponsorActIpLimit',
  'SponsorActNotAllowed', 'SponsorActPaysRent', 'SponsorActPayer', 'SponsorActNotSession', 'SponsorActSessionExpired', 'SponsorActBookUnavailable']);
/** item25-depart: the refusal codes of the operator-paid marches (the book's and devnet-play-act.mjs `sponsoredMarchSubmit`'s). */
export const SPONSOR_MARCH_CODES = Object.freeze(['SponsorMarchOff', 'SponsorMarchDailyCount', 'SponsorMarchWalletLimit', 'SponsorMarchTip', 'SponsorMarchOverCost']);
/** item25-1-village: the first village's own refusal codes (the page has a text for each; nothing was sent with any of them). */
export const SPONSOR_VILLAGE_CODES = Object.freeze(['SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageUsed', 'SponsorVillageGuestUsed',
  'SponsorVillageIpLimit', 'SponsorVillageGuestRequired', 'SponsorVillageBookUnavailable']);
/** The worst-case cost (two signatures + rent) of one Join, one first village and so one player's onboarding, at devnet's
 *  rent rate today (5,080 lamports a byte, SIMD-0437-2; DEVNET-DEPLOY-RUNBOOK.md) and at the old 6,960 (SIMD-0438):
 *  what the proposed daily SOL cap is sized from (docs/frontier/devnet/SPONSORED-JOIN-RUNBOOK.md §2a). */
export const DEVNET_WORST = Object.freeze({ join: 2_610_960, village: 7_162_640, onboarding: 9_773_600,
  at6960: Object.freeze({ join: 3_573_520, village: 9_809_680, onboarding: 13_383_200 }) });

const posInt = v => Number.isSafeInteger(v) && v > 0;

/** Problems with the sponsor options of a relay configuration (empty when it may run; config.mjs checkFrontierConfig). */
export function sponsorJoinConfigProblems(cfg) {
  const acts = sponsorActsConfigProblems(cfg);
  if (!cfg.sponsorJoin) {
    if (acts.length) return acts;
    const stray = ['sponsorJoinDailyCount', 'sponsorJoinDailySol', 'sponsorJoinPerWallet', 'sponsorJoinPerIp', 'sponsorJoinPerGuest', 'sponsorJoinReleases'].filter(k => cfg[k] !== null && cfg[k] !== undefined);
    const out = stray.length || cfg.sponsorJoinRequireGuest ? ['--sponsor-join-* options need --sponsor-join'] : [];
    if (cfg.sponsorFirstVillage) out.push('--sponsor-first-village needs --sponsor-join (the first village is counted in the same daily caps)');
    return out;
  }
  const out = [];
  if (!['localnet', 'devnet'].includes(cfg.cluster)) out.push(`--sponsor-join: localnet or devnet only (cluster ${cfg.cluster}); no mainnet/testnet`);
  // On a live cluster the operator states both caps; localnet tests may rely on the small built-in ones.
  const live = cfg.cluster !== 'localnet';
  if (cfg.sponsorJoinDailyCount === null || cfg.sponsorJoinDailyCount === undefined) { if (live) out.push('--sponsor-join-daily-count is required off localnet'); }
  else if (!posInt(cfg.sponsorJoinDailyCount)) out.push('--sponsor-join-daily-count must be a positive integer');
  if (cfg.sponsorJoinDailySol === null || cfg.sponsorJoinDailySol === undefined) { if (live) out.push('--sponsor-join-daily-sol is required off localnet'); }
  else if (!(Number.isFinite(cfg.sponsorJoinDailySol) && cfg.sponsorJoinDailySol > 0 && cfg.sponsorJoinDailySol <= SPONSOR_JOIN_MAX_DAILY_SOL)) {
    out.push(`--sponsor-join-daily-sol must be > 0 and ≤ ${SPONSOR_JOIN_MAX_DAILY_SOL}`);
  }
  for (const [k, flag] of [['sponsorJoinPerWallet', 'per-wallet'], ['sponsorJoinPerIp', 'per-ip'], ['sponsorJoinPerGuest', 'per-guest']]) {
    if (cfg[k] !== null && cfg[k] !== undefined && !posInt(cfg[k])) out.push(`--sponsor-join-${flag} must be a positive integer`);
  }
  if (cfg.sponsorJoinDayOffsetMinutes !== null && cfg.sponsorJoinDayOffsetMinutes !== undefined
      && !(Number.isInteger(cfg.sponsorJoinDayOffsetMinutes) && Math.abs(cfg.sponsorJoinDayOffsetMinutes) <= 14 * 60)) {
    out.push('--sponsor-join-day-offset-min must be an integer in [-840, 840]');
  }
  if (cfg.sponsorJoinReleases !== null && cfg.sponsorJoinReleases !== undefined && !(Number.isInteger(cfg.sponsorJoinReleases) && cfg.sponsorJoinReleases >= 2 && cfg.sponsorJoinReleases <= 24)) {
    out.push('--sponsor-join-releases must be an integer in [2, 24] (steps in which the day\'s Joins are released)');
  }
  return [...out, ...acts];
}

/** item25-actions: problems with the `--sponsor-acts*` options (they ride on --sponsor-join: same book, same SOL cap). */
export function sponsorActsConfigProblems(cfg) {
  const keys = [['sponsorActsDailyCount', 'daily-count'], ['sponsorActsPerWallet', 'per-wallet'], ['sponsorActsPerIp', 'per-ip']];
  const marches = [['sponsorMarchesDailyCount', 'daily-count'], ['sponsorMarchesPerWallet', 'per-wallet']];
  const strayMarch = !cfg.sponsorMarches && marches.some(([k]) => cfg[k] !== null && cfg[k] !== undefined) ? ['--sponsor-marches-* options need --sponsor-marches'] : [];
  if (!cfg.sponsorActs) {
    const out = keys.some(([k]) => cfg[k] !== null && cfg[k] !== undefined) ? ['--sponsor-acts-* options need --sponsor-acts'] : [];
    return [...out, ...(cfg.sponsorMarches ? ['--sponsor-marches needs --sponsor-acts (a march is a fee-paid act that also funds its escrow)'] : strayMarch)];
  }
  const out = [];
  if (!cfg.sponsorJoin) out.push('--sponsor-acts needs --sponsor-join (the acts share its daily SOL cap and its book)');
  for (const [k, flag] of keys) if (cfg[k] !== null && cfg[k] !== undefined && !posInt(cfg[k])) out.push(`--sponsor-acts-${flag} must be a positive integer`);
  // (item25-depart: the operator-paid march, its own switch — it funds the march's escrow too, not only the fee)
  for (const [k, flag] of marches) if (cfg.sponsorMarches && cfg[k] !== null && cfg[k] !== undefined && !posInt(cfg[k])) out.push(`--sponsor-marches-${flag} must be a positive integer`);
  return [...out, ...strayMarch];
}

/** The book's limits from a configuration (null when --sponsor-join is off). Localnet without caps: 20 Joins, 0.1 SOL. */
export function sponsorJoinLimits(cfg) {
  if (!cfg.sponsorJoin) return null;
  const d = SPONSOR_JOIN_DEFAULTS;
  return Object.freeze({
    dailyCount: cfg.sponsorJoinDailyCount ?? 20,
    dailyLamports: Math.round((cfg.sponsorJoinDailySol ?? 0.1) * LAMPORTS_PER_SOL),
    perWallet: cfg.sponsorJoinPerWallet ?? d.perWallet,
    perIp: cfg.sponsorJoinPerIp ?? d.perIp,
    perGuest: cfg.sponsorJoinPerGuest ?? d.perGuest,
    requireGuest: !!cfg.sponsorJoinRequireGuest,
    dayOffsetMinutes: cfg.sponsorJoinDayOffsetMinutes ?? d.dayOffsetMinutes,
    // (item25-actions) present only with --sponsor-acts: the relay pays no act fee without it
    ...(cfg.sponsorActs ? { acts: Object.freeze({
      dailyCount: cfg.sponsorActsDailyCount ?? SPONSOR_ACTS_DEFAULTS.dailyCount,
      perWallet: cfg.sponsorActsPerWallet ?? SPONSOR_ACTS_DEFAULTS.perWallet,
      perIp: cfg.sponsorActsPerIp ?? SPONSOR_ACTS_DEFAULTS.perIp,
      // (item25-depart) present only with --sponsor-marches: the relay funds no march without it
      ...(cfg.sponsorMarches ? { marches: Object.freeze({
        dailyCount: cfg.sponsorMarchesDailyCount ?? SPONSOR_MARCHES_DEFAULTS.dailyCount,
        perWallet: cfg.sponsorMarchesPerWallet ?? SPONSOR_MARCHES_DEFAULTS.perWallet,
      }) } : {}),
    }) } : {}),
    // item25-1-village: the first village too, once per wallet / guest key, in the same daily caps (absent when off)
    ...(cfg.sponsorFirstVillage ? { firstVillage: true } : {}),
    // launch lane 2: on in the relay's own configuration (config.mjs), absent for a caller that does not ask for them
    ...(cfg.sponsorFairShares ? { fairShares: true } : {}),
    ...(cfg.sponsorJoinReleases ? { releases: cfg.sponsorJoinReleases } : {}),
  });
}

/** The operator day of wall-clock `ms` (`YYYY-MM-DD` in UTC + offset) and when it ends (unix seconds). */
export function operatorDay(ms, offsetMinutes) {
  const shifted = ms + offsetMinutes * 60_000;
  const day = new Date(shifted).toISOString().slice(0, 10);
  const end = (Math.floor(shifted / 86_400_000) + 1) * 86_400_000 - offsetMinutes * 60_000;
  return { day, endsAt: Math.floor(end / 1000) };
}

/**
 * The client network the money limits count: an IPv4 address, or an IPv6 /48. A home or a server is commonly given a /56
 * or a /48, so the rate limits' /64 (guards.mjs) would be up to 65,536 networks for one of them.
 */
export function networkOf(ip) {
  const b = addressBucket(String(ip));
  return b.endsWith('::/64') ? `${b.slice(0, -5).split(':').slice(0, 3).join(':')}::/48` : b;
}
/** The wider group a network belongs to, for the fair shares only: an IPv4 /16, or an IPv6 /32 (what one provider is given). */
export function groupOf(ip) {
  const b = addressBucket(String(ip));
  if (b.endsWith('::/64')) return `${b.slice(0, -5).split(':').slice(0, 2).join(':')}::/32`;
  const v4 = /^(\d+\.\d+)\.\d+\.\d+$/.exec(b);
  return v4 ? `${v4[1]}.0.0/16` : b;
}
const tagOf = (domain, day, what) => createHash('sha256').update(domain).update('\0').update(day).update('\0').update(what).digest('hex').slice(0, 16);
/** The stored tag of a client's network / group for `day`: never the address itself. */
export const ipTag = (day, ip) => tagOf('wylls-sponsor-join-ip-v1', day, networkOf(ip));
export const groupTag = (day, ip) => tagOf('wylls-sponsor-group-v1', day, groupOf(ip));

const DAY_SECS = 86_400;
/** The part of the operator's day after which the room kept for others is let go, evenly until midnight. */
export const SHARE_LET_GO_FROM = 0.75;
/**
 * The fair share: may someone who already took `mine` of `cap` take `units` more while `free` are left? null = yes; else
 * the unix second from which the answer is yes if nothing else changes (at most the operator's midnight).
 */
export function shareWait({ mine, units, free, cap, nowMs, endsAt }) {
  const over = mine + units - free;
  if (over <= 0) return null;
  const start = endsAt - DAY_SECS;
  const gone = (nowMs / 1000 - start) / DAY_SECS;
  if (over <= cap * Math.max(0, (gone - SHARE_LET_GO_FROM) / (1 - SHARE_LET_GO_FROM))) return null;
  return Math.min(endsAt, Math.ceil(start + DAY_SECS * (SHARE_LET_GO_FROM + (1 - SHARE_LET_GO_FROM) * Math.min(1, over / cap))));
}
/** Paced release (option, off by default): how many of `cap` are out by now in `releases` equal steps, and when more come. */
export function releasedNow({ cap, releases, nowMs, endsAt }) {
  const step = DAY_SECS / releases;
  const k = Math.min(releases, Math.floor((nowMs / 1000 - (endsAt - DAY_SECS)) / step) + 1);
  return { units: Math.ceil(cap * k / releases), nextAt: Math.ceil(endsAt - DAY_SECS + k * step) };
}
/**
 * Count one sponsored Join or first village (`d` = 1), or take it back (−1), in every place it stands: the day's totals,
 * its wallet, network, network group and device, and for a first village the wallets and devices that ever had one. One
 * function for both ways, so what is given back is exactly what was taken. `r`: the ticket's receipt.
 */
function tally(state, r, d) {
  const L = state.sponsorJoin, ever = state.sponsorVillageDone, village = r.kind === 'village';
  const step = (counts, k, units = 1) => { if (k === undefined) return; const n = (counts[k] ?? 0) + d * units; if (n > 0) counts[k] = n; else delete counts[k]; };
  const mark = (days, k) => { if (k === undefined || !days) return; if (d > 0) days[k] = r.day; else if (days[k] === r.day) delete days[k]; };
  if (village) { mark(ever?.wallets, r.wallet); mark(ever?.guests, r.guest); }
  if (L?.day !== r.day) return;   // (its day is over, and the day's counts with it)
  L.count = Math.max(0, L.count + d);
  L.lamports = Math.max(0, L.lamports + d * r.lamports);
  if (r.group !== undefined) step(L.groups ??= {}, r.group, r.groupUnits);
  if (village) { L.villages.count = Math.max(0, L.villages.count + d); step(L.villages.ips, r.network); }
  else { step(L.wallets, r.wallet); step(L.ips, r.network); step(L.guests, r.guest); }
}
/**
 * Take back what the send with receipt `r` was counted as, in the relay's `state` (not saved here: routes/relay.mjs
 * `closeAttempts` writes it together with the closed record, so it happens once or not at all). → undo().
 */
export function giveBack(state, r) {
  const before = JSON.stringify([state.sponsorJoin ?? null, state.sponsorVillageDone ?? null]), lamports = r.lamports;
  tally(state, r, -1);
  r.lamports = 0;   // (an RPC answer that comes after this has nothing left to lower: `settle`)
  return () => {
    const [day, ever] = JSON.parse(before);
    if (day) state.sponsorJoin = day;
    if (ever) state.sponsorVillageDone = ever;
    r.lamports = lamports;
  };
}

const short = k => (typeof k === 'string' && k.length > 12 ? `${k.slice(0, 4)}…${k.slice(-4)}` : String(k));
/** In flight, per kind: the Joins' per-key maps, and the first villages' (wallets / guests: once ever; ips: per day). */
const emptyHeld = day => ({ count: 0, lamports: 0, wallets: new Map(), ips: new Map(), guests: new Map(),
  village: { wallets: new Map(), ips: new Map(), guests: new Map() }, groups: new Map(), day });
const emptyHeldActs = day => ({ count: 0, lamports: 0, wallets: new Map(), ips: new Map(), groups: new Map(), day, marches: 0, marchLamports: 0, marchWallets: new Map() });
const bump = (m, k, d) => { if (k === null || k === undefined || d === 0) return; const v = (m.get(k) ?? 0) + d; if (v > 0) m.set(k, v); else m.delete(k); };
/** The refusal codes and texts of each kind (the village's name the first village, so the page can say what it may do next). */
const REFUSAL = {
  join: {
    guestRequired: ['SponsorGuestRequired', 'join refused: this relay pays for a Join only with the page\'s guest-key proof (guest, guestSig)'],
    dailyCount: ['SponsorDailyCount', n => `join refused: today's free Joins (${n}) are used up; they reset at the operator's midnight`],
    dailySol: ['SponsorDailySol', 'join refused: today\'s budget for free Joins is used up; it resets at the operator\'s midnight'],
    wallet: ['SponsorWalletLimit', n => `join refused: this wallet already had ${n} free Join(s) today`],
    ip: ['SponsorIpLimit', n => `join refused: ${n} free Joins came from this network today`],
    guest: ['SponsorGuestLimit', n => `join refused: this device already had ${n} free Join(s) today`],
    dayChanged: ['SponsorBookUnavailable', 'join refused: the operator day changed while this Join was checked; send it again'],
    unsaved: ['SponsorBookUnavailable', 'join refused: the relay cannot record the free Join; nothing was sent'],
  },
  village: {
    guestRequired: ['SponsorVillageGuestRequired', 'first village refused: this relay pays for a first village only with the page\'s guest-key proof (guest, guestSig)'],
    dailyCount: ['SponsorVillageDailyCount', n => `first village refused: today's operator-paid transactions (${n}, Joins and first villages) are used up; they reset at the operator's midnight`],
    dailySol: ['SponsorVillageDailySol', 'first village refused: today\'s operator budget (Joins and first villages) is used up; it resets at the operator\'s midnight'],
    wallet: ['SponsorVillageUsed', () => 'first village refused: this wallet already had its one operator-paid first village'],
    ip: ['SponsorVillageIpLimit', n => `first village refused: ${n} operator-paid first villages came from this network today`],
    guest: ['SponsorVillageGuestUsed', () => 'first village refused: this device already had its one operator-paid first village'],
    dayChanged: ['SponsorVillageBookUnavailable', 'first village refused: the operator day changed while it was checked; send it again'],
    unsaved: ['SponsorVillageBookUnavailable', 'first village refused: the relay cannot record the operator-paid village; nothing was sent'],
  },
};

export class JoinSponsorBook {
  /**
   * @param {object} o
   * @param {object} o.limits  sponsorJoinLimits(cfg)
   * @param {object} o.store   `{state, save()}` (the relay's state store: save() is synchronous and atomic)
   * @param {Function} [o.now] wall clock in ms
   * @param {Function} [o.log]
   */
  constructor({ limits, store, now = Date.now, log = console.log }) {
    if (!limits) throw new Error('JoinSponsorBook needs limits');
    this.limits = limits;
    this.store = store;
    this.now = now;
    this.log = log;
    /** In flight (reserved, not committed): process memory only — a restart drops them, nothing of theirs was sent. */
    this.held = emptyHeld(null);
    /** item25-actions: the acts in flight (same rules as `held`). */
    this.heldActs = emptyHeldActs(null);
    /** The first village's highest worst case so far (the cluster's rent may be above the model): what a Join keeps for it. */
    this.villageWorst = DEVNET_WORST.village;
    /** Counters since start (metrics): refusals by code, reservations, commits, settles. */
    this.metrics = { reserved: 0, committed: 0, settled: 0, released: 0, refused: {} };
    this.actMetrics = { reserved: 0, committed: 0, settled: 0, released: 0, refused: {} };
    this.lastRefusalLog = new Map();
  }

  /** The stored ledger for the current operator day (a new day starts empty). */
  ledger() {
    const { day, endsAt } = operatorDay(this.now(), this.limits.dayOffsetMinutes);
    const s = this.store.state ??= {};
    if (!s.sponsorJoin || s.sponsorJoin.day !== day) s.sponsorJoin = { day, count: 0, lamports: 0, wallets: {}, ips: {}, guests: {} };
    if (this.held.day !== day) this.held = emptyHeld(day);
    if (this.heldActs.day !== day) this.heldActs = emptyHeldActs(day);
    // (item25-1-village: the first villages of the day, and the wallets / guest keys that ever had one sponsored)
    s.sponsorJoin.villages ??= { count: 0, ips: {} };
    s.sponsorVillageDone ??= { wallets: {}, guests: {} };
    return { L: s.sponsorJoin, endsAt, done: s.sponsorVillageDone };
  }

  /** item25-actions: today's act record inside the day ledger (absent until the first act: a Join-only file is unchanged). */
  static actsOf(L) { return L.acts ?? { count: 0, lamports: 0, wallets: {}, ips: {} }; }

  /** Lamports counted against the shared daily SOL cap: Joins and acts, stored and in flight. */
  spent(L) { return L.lamports + JoinSponsorBook.actsOf(L).lamports + this.held.lamports + this.heldActs.lamports; }

  /** Fair shares: the wallets that joined today (or are joining) and have not placed their first village: one unit each is kept. */
  promised(L, done) {
    const out = new Set();
    if (!this.limits.fairShares || !this.limits.firstVillage) return out;
    for (const w of [...Object.keys(L.wallets), ...this.held.wallets.keys()]) if (!Object.hasOwn(done.wallets, w) && !this.held.village.wallets.has(w)) out.add(w);
    return out;
  }

  refuse(status, code, message, extra = {}, who = {}) {
    this.metrics.refused[code] = (this.metrics.refused[code] ?? 0) + 1;
    const t = this.now(), last = this.lastRefusalLog.get(code) ?? 0;
    if (t - last >= 60_000) {
      this.lastRefusalLog.set(code, t);
      this.log(`f/join sponsor refused ${code} (wallet ${short(who.wallet)}${who.ip ? `, ip#${who.ip}` : ''}${who.guest ? `, guest ${short(who.guest)}` : ''}; refused so far ${this.metrics.refused[code]})`);
    }
    return new RouteError(status, message, code, extra);
  }

  /**
   * Hold one Join of `wallet` from `ip` (null: not limited by address — the operator listener) with optional verified
   * `guest` key, costing at most `worstLamports` (fee + allowance). Throws a 429/403 RouteError naming the limit; else
   * returns the ticket `{commit(), settle(lamports), release(), committed}`. `commit()` returns `{sponsored}`, the receipt of
   * what it counted, for the send's own record: `giveBack` takes it when that send is proven to have never landed.
   */
  reserve({ kind = 'join', wallet, ip = null, guest = null, worstLamports }) {
    if (kind !== 'join' && kind !== 'village') throw new Error(`unknown sponsor kind ${kind}`);
    if (kind === 'village' && !this.limits.firstVillage) throw new Error('first villages are not sponsored (--sponsor-first-village)');
    const { L, endsAt, done } = this.ledger();
    const lim = this.limits, h = this.held, V = kind === 'village';
    const R = REFUSAL[kind];
    const tag = ip === null ? null : ipTag(L.day, ip);
    const who = { wallet, ip: tag, guest, kind };
    const retry = { retryAt: endsAt };
    const worst = Number(worstLamports);
    if (!Number.isSafeInteger(worst) || worst < 0) throw new Error('worstLamports must be a non-negative safe integer');
    const say = (r, n) => (typeof r[1] === 'function' ? r[1](n) : r[1]);
    if (lim.requireGuest && !guest) throw this.refuse(403, R.guestRequired[0], say(R.guestRequired), {}, who);
    // Fair shares: what is kept for the first villages of today's Joins, and what this one needs: a Join also the room for
    // its village. A village whose place was kept meets only the caps themselves: when more was promised than fits (the
    // shares were turned on during the day, or the cluster's rent rose), the first to come still get theirs.
    const promised = this.promised(L, done);
    const own = V && promised.has(wallet);
    const kept = own ? 0 : promised.size;
    if (V) this.villageWorst = Math.max(this.villageWorst, worst);
    const withVillage = !V && !!lim.fairShares && !!lim.firstVillage;
    const units = withVillage ? 2 : 1;
    const used = L.count + h.count + kept;
    // the SAME daily caps for both kinds: a first village is one more unit of the count and its lamports
    if (used + units > lim.dailyCount) throw this.refuse(429, R.dailyCount[0], say(R.dailyCount, lim.dailyCount), retry, who);
    if (this.spent(L) + worst + (kept + units - 1) * this.villageWorst > lim.dailyLamports) throw this.refuse(429, R.dailySol[0], say(R.dailySol), retry, who);
    if (!V && lim.releases) {
      const r = releasedNow({ cap: lim.dailyCount, releases: lim.releases, nowMs: this.now(), endsAt });
      if (used + units > Math.max(units, r.units)) throw this.refuse(429, R.dailyCount[0], 'join refused: the free Joins released so far today are used up; more are released later today', { retryAt: r.nextAt }, who);
    }
    const n = (stored, mem, k) => (stored[k] ?? 0) + (mem.get(k) ?? 0);
    const once = (stored, mem, k) => (Object.hasOwn(stored, k) ? 1 : 0) + (mem.get(k) ?? 0);
    const hv = h.village;
    if (V ? once(done.wallets, hv.wallets, wallet) + 1 > 1 : n(L.wallets, h.wallets, wallet) + 1 > lim.perWallet) {
      throw this.refuse(429, R.wallet[0], say(R.wallet, lim.perWallet), V ? {} : retry, who);
    }
    if (tag !== null && (V ? n(L.villages.ips, hv.ips, tag) : n(L.ips, h.ips, tag)) + 1 > lim.perIp) {
      throw this.refuse(429, R.ip[0], say(R.ip, lim.perIp), retry, who);
    }
    if (guest && (V ? once(done.guests, hv.guests, guest) + 1 > 1 : n(L.guests, h.guests, guest) + 1 > lim.perGuest)) {
      throw this.refuse(429, R.guest[0], say(R.guest, lim.perGuest), V ? {} : retry, who);
    }
    // The network's wider group: a village whose room was kept is never refused for it (it was counted with the Join).
    const group = lim.fairShares && ip !== null ? groupTag(L.day, ip) : null;
    const groupUnits = own ? 0 : units;
    if (group !== null && !own) {
      const at = shareWait({ mine: n(L.groups ?? {}, h.groups, group), units, free: lim.dailyCount - used, cap: lim.dailyCount, nowMs: this.now(), endsAt });
      if (at !== null) throw this.refuse(429, R.ip[0], `${V ? 'first village' : 'join'} refused: this network's share of today's operator-paid transactions is used; the rest is kept for others`, { retryAt: at }, who);
    }
    const maps = V ? hv : h;
    const hold = d => { h.count += d; h.lamports += d * worst; bump(maps.wallets, wallet, d); bump(maps.ips, tag, d); bump(maps.guests, guest, d); bump(h.groups, group, d * groupUnits); };
    hold(1);
    this.metrics.reserved++;
    const day = L.day, book = this;
    const receipt = { kind, day, wallet, ...(tag === null ? {} : { network: tag }), ...(guest ? { guest } : {}),
      ...(group !== null && groupUnits > 0 ? { group, groupUnits } : {}), lamports: worst };
    let state = 'held';
    return {
      kind,
      get committed() { return state === 'committed'; },
      /** Count it durably (before its bytes leave). Throws 503 Sponsor(Village)BookUnavailable (still held) when the write fails. */
      commit() {
        if (state !== 'held') throw new Error(`sponsor ticket is ${state}`);
        const { L: now, done: ever } = book.ledger();
        if (now.day !== day) throw book.refuse(503, R.dayChanged[0], say(R.dayChanged), {}, who);
        const before = JSON.stringify(now), beforeDone = JSON.stringify(ever);
        tally(book.store.state, receipt, 1);
        try { book.store.save(); } catch {
          book.store.state.sponsorJoin = JSON.parse(before);
          book.store.state.sponsorVillageDone = JSON.parse(beforeDone);
          throw book.refuse(503, R.unsaved[0], say(R.unsaved), {}, who);
        }
        hold(-1);
        state = 'committed';
        book.metrics.committed++;
        if (V) book.metrics.villages = (book.metrics.villages ?? 0) + 1;
        return { sponsored: receipt };
      },
      /** After the RPC accepted it: what it really cost (fee + lamports moved), never above the reserved worst case. */
      settle(actual) {
        if (state !== 'committed') return;
        const a = Math.min(Math.max(0, Number(actual)), receipt.lamports), over = receipt.lamports - a;
        const { L: now } = book.ledger();
        receipt.lamports = a;   // (what would be given back is what is counted, saved in the same write)
        if (now.day === day) {
          now.lamports = Math.max(0, now.lamports - over);
          try { book.store.save(); } catch { /* the larger figure stays counted: the safe direction */ }
        }
        state = 'settled';
        book.metrics.settled++;
        book.log(`${V ? 'f/relay first village' : 'f/join'} sponsored (wallet ${short(wallet)}; day ${day} ${now.count}/${lim.dailyCount} sponsored, ${now.villages?.count ?? 0} first villages, ${now.lamports}/${lim.dailyLamports} lamports)`);
      },
      /** A refusal before commit: nothing counted. A no-op once committed. */
      release() {
        if (state !== 'held') return;
        if (book.held.day === day) hold(-1);
        state = 'released';
        book.metrics.released++;
      },
    };
  }

  /** Operator metrics: no addresses, no keys. */
  snapshot() {
    const { L, endsAt, done } = this.ledger();
    return {
      on: true, day: L.day, resetsAt: endsAt,
      limits: { ...this.limits },
      used: { count: L.count, lamports: L.lamports, wallets: Object.keys(L.wallets).length, networks: Object.keys(L.ips).length, guests: Object.keys(L.guests).length,
        // (item25-1-village: of `count`, how many were first villages today; and how many wallets ever had one)
        villages: L.villages.count, villageNetworks: Object.keys(L.villages.ips).length, villageWalletsEver: Object.keys(done.wallets).length },
      inFlight: { count: this.held.count, lamports: this.held.lamports },
      left: { count: Math.max(0, this.limits.dailyCount - L.count - this.held.count), lamports: Math.max(0, this.limits.dailyLamports - this.spent(L)) },
      // (fair shares: of `left`, what is kept for the first villages of today's Joins)
      ...(this.limits.fairShares ? { kept: (k => ({ count: k, lamports: k * this.villageWorst }))(this.promised(L, done).size) } : {}),
      sinceStart: { ...this.metrics, refused: { ...this.metrics.refused } },
      // (item25-actions, only with --sponsor-acts: the fee-paid acts — counts only; `used.lamports` above is the Joins'
      //  share, `left.lamports` the shared cap's)
      ...(this.limits.acts ? { acts: (A => ({
        on: true, limits: { ...this.limits.acts },
        used: { count: A.count, lamports: A.lamports, wallets: Object.keys(A.wallets).length, networks: Object.keys(A.ips).length },
        inFlight: { count: this.heldActs.count, lamports: this.heldActs.lamports },
        left: { count: Math.max(0, this.limits.acts.dailyCount - A.count - this.heldActs.count) },
        // (item25-depart, only with --sponsor-marches: the operator-paid marches among them)
        ...(this.limits.acts.marches ? { marches: { used: A.marches?.count ?? 0, inFlight: this.heldActs.marches,
          left: Math.max(0, this.limits.acts.marches.dailyCount - (A.marches?.count ?? 0) - this.heldActs.marches) } } : {}),
        sinceStart: { ...this.actMetrics, refused: { ...this.actMetrics.refused } },
      }))(JoinSponsorBook.actsOf(L)) } : {}),
    };
  }

  /** What a page may know (GET /f/sponsor/join on the public listener): whether a free Join is likely now. */
  publicView() {
    const s = this.snapshot();
    const left = s.left.count > 0 && s.left.lamports > 0;
    // (what reserveAct may spend: not the SOL kept for first villages; the marches also have their share)
    const free = s.left.lamports - (s.kept?.lamports ?? 0);
    const marchShare = () => !this.limits.fairShares || shareWait({ mine: (this.ledger().L.acts?.marches?.lamports ?? 0) + this.heldActs.marchLamports, units: 1, free,
      cap: this.limits.dailyLamports, nowMs: this.now(), endsAt: s.resetsAt }) === null;
    return { on: true, day: s.day, resetsAt: s.resetsAt, available: this.limits.fairShares || this.limits.releases ? this.roomForNewcomer() : left, requireGuest: this.limits.requireGuest,
      ...(s.acts ? { acts: { on: true, available: s.acts.left.count > 0 && free > 0 } } : {}),
      // (launch lane 2: the operator-paid marches, beside the acts they are counted in; absent without --sponsor-marches)
      ...(s.acts?.marches ? { marches: { on: true, available: s.acts.left.count > 0 && s.acts.marches.left > 0 && free > 0 && marchShare() } } : {}),
      // item25-1-village: the first village is sponsored too (same caps, so the same availability); absent when off
      ...(this.limits.firstVillage ? { firstVillage: { on: true, available: left } } : {}) };
  }

  /** Whether someone who has had nothing today could join now (and, with first villages, place one). */
  roomForNewcomer() {
    const { L, endsAt, done } = this.ledger();
    const lim = this.limits, kept = this.promised(L, done).size, units = lim.fairShares && lim.firstVillage ? 2 : 1;
    const used = L.count + this.held.count + kept;
    const cap = lim.releases ? Math.min(lim.dailyCount, Math.max(units, releasedNow({ cap: lim.dailyCount, releases: lim.releases, nowMs: this.now(), endsAt }).units)) : lim.dailyCount;
    return used + units <= cap && this.spent(L) + DEVNET_WORST.join + (kept + units - 1) * this.villageWorst <= lim.dailyLamports;
  }

  /**
   * item25-actions: hold one fee-paid act of the Citizen of `wallet` from `ip` (null: the operator listener), costing at
   * most `worstLamports` (the fee). Throws a 403/429 RouteError naming the limit; else the ticket
   * `{commit(), settle(lamports), release(), committed}` with the same rules as `reserve`.
   */
  // (item25-depart: `march` — an operator-paid march, also inside the march limits; `worstLamports` its fee AND escrow)
  reserveAct({ wallet, ip = null, worstLamports, march = false }) {
    const acts = this.limits.acts;
    const refused = (status, code, message, extra = {}) => {
      this.actMetrics.refused[code] = (this.actMetrics.refused[code] ?? 0) + 1;
      const t = this.now(), last = this.lastRefusalLog.get(code) ?? 0;
      if (t - last >= 60_000) {
        this.lastRefusalLog.set(code, t);
        this.log(`f/act sponsor refused ${code} (wallet ${short(wallet)}${tag ? `, ip#${tag}` : ''}; refused so far ${this.actMetrics.refused[code]})`);
      }
      return new RouteError(status, message, code, extra);
    };
    let tag = null;
    if (!acts) throw refused(403, 'SponsorActOff', 'act refused: this relay does not pay act fees (the operator has not turned on --sponsor-acts)');
    if (march && !acts.marches) throw refused(403, 'SponsorMarchOff', 'march refused: this relay does not fund marches (the operator has not turned on --sponsor-marches)');
    const { L, endsAt, done } = this.ledger();
    const A = JoinSponsorBook.actsOf(L), h = this.heldActs;
    tag = ip === null ? null : ipTag(L.day, ip);
    const retry = { retryAt: endsAt };
    const worst = Number(worstLamports);
    if (!Number.isSafeInteger(worst) || worst < 0) throw new Error('worstLamports must be a non-negative safe integer');
    if (A.count + h.count + 1 > acts.dailyCount) {
      throw refused(429, 'SponsorActDailyCount', `act refused: today's fee-paid acts (${acts.dailyCount}) are used up; they reset at the operator's midnight`, retry);
    }
    const fair = !!this.limits.fairShares, nowMs = this.now();
    // (fair shares: the SOL kept for the first villages of today's Joins is not the acts' to spend)
    const spent = this.spent(L) + this.promised(L, done).size * this.villageWorst;
    if (spent + worst > this.limits.dailyLamports) {
      throw refused(429, 'SponsorActDailySol', 'act refused: today\'s budget for fees (Joins and acts) is used up; it resets at the operator\'s midnight', retry);
    }
    const n = (stored, mem, k) => (stored[k] ?? 0) + (mem.get(k) ?? 0);
    if (n(A.wallets, h.wallets, wallet) + 1 > acts.perWallet) {
      throw refused(429, 'SponsorActWalletLimit', `act refused: this player already had ${acts.perWallet} fee-paid acts today`, retry);
    }
    if (tag !== null && n(A.ips, h.ips, tag) + 1 > acts.perIp) {
      throw refused(429, 'SponsorActIpLimit', `act refused: ${acts.perIp} fee-paid acts came from this network today`, retry);
    }
    // Fair shares, the same rule twice: a player's acts give way to those who acted less, a network group's to other networks.
    const group = fair && ip !== null ? groupTag(L.day, ip) : null;
    if (fair) {
      const share = mine => shareWait({ mine, units: 1, free: acts.dailyCount - A.count - h.count, cap: acts.dailyCount, nowMs, endsAt });
      const w = share(n(A.wallets, h.wallets, wallet));
      if (w !== null) throw refused(429, 'SponsorActWalletLimit', 'act refused: few of today\'s fee-paid acts are left, and they are kept for players who had fewer', { retryAt: w });
      const g = group === null ? null : share(n(A.groups ?? {}, h.groups, group));
      if (g !== null) throw refused(429, 'SponsorActIpLimit', 'act refused: this network\'s share of today\'s fee-paid acts is used; the rest is kept for others', { retryAt: g });
    }
    if (march) {
      const M = A.marches ?? { count: 0, wallets: {} };
      // A march also funds its escrow and can cost hundreds of times an act's fee: together the marches take no more SOL than they leave.
      const at = fair ? shareWait({ mine: (M.lamports ?? 0) + h.marchLamports, units: worst, free: this.limits.dailyLamports - spent, cap: this.limits.dailyLamports, nowMs, endsAt }) : null;
      if (at !== null) throw refused(429, 'SponsorActDailySol', 'march refused: the marches\' share of today\'s budget is used; the rest is kept for new players and other acts', { retryAt: at });
      if (M.count + h.marches + 1 > acts.marches.dailyCount) {
        throw refused(429, 'SponsorMarchDailyCount', `march refused: today's operator-paid marches (${acts.marches.dailyCount}) are used up; they reset at the operator's midnight`, retry);
      }
      if (n(M.wallets, h.marchWallets, wallet) + 1 > acts.marches.perWallet) {
        throw refused(429, 'SponsorMarchWalletLimit', `march refused: this player already had ${acts.marches.perWallet} operator-paid marches today`, retry);
      }
    }
    const hold = d => {
      h.count += d; h.lamports += d * worst; bump(h.wallets, wallet, d); bump(h.ips, tag, d); bump(h.groups, group, d);
      if (march) { h.marches += d; h.marchLamports += d * worst; bump(h.marchWallets, wallet, d); }
    };
    hold(1);
    this.actMetrics.reserved++;
    const day = L.day, book = this;
    let state = 'held';
    let committedLamports = 0;
    return {
      get committed() { return state === 'committed'; },
      /** Count the act durably (before its bytes leave). Throws 503 SponsorActBookUnavailable (still held) when the write fails. */
      commit() {
        if (state !== 'held') throw new Error(`sponsor act ticket is ${state}`);
        const { L: now } = book.ledger();
        if (now.day !== day) throw refused(503, 'SponsorActBookUnavailable', 'act refused: the operator day changed while this act was checked; send it again');
        const before = JSON.stringify(now);
        const a = now.acts ??= { count: 0, lamports: 0, wallets: {}, ips: {} };
        a.count += 1;
        a.lamports += worst;
        a.wallets[wallet] = (a.wallets[wallet] ?? 0) + 1;
        if (tag !== null) a.ips[tag] = (a.ips[tag] ?? 0) + 1;
        if (group !== null) { const g = a.groups ??= {}; g[group] = (g[group] ?? 0) + 1; }
        if (march) { const m = a.marches ??= { count: 0, wallets: {} }; m.count += 1; m.wallets[wallet] = (m.wallets[wallet] ?? 0) + 1; if (fair) m.lamports = (m.lamports ?? 0) + worst; }
        try { book.store.save(); } catch {
          book.store.state.sponsorJoin = JSON.parse(before);
          throw refused(503, 'SponsorActBookUnavailable', 'act refused: the relay cannot record the fee-paid act; nothing was sent');
        }
        hold(-1);
        state = 'committed';
        committedLamports = worst;
        book.actMetrics.committed++;
      },
      /** After the RPC accepted it: what the act really cost, never above the reserved worst case. */
      settle(actual) {
        if (state !== 'committed') return;
        const v = Math.min(Math.max(0, Number(actual)), committedLamports);
        const { L: now } = book.ledger();
        if (now.day === day && now.acts) {
          now.acts.lamports = Math.max(0, now.acts.lamports - (committedLamports - v));
          if (march && now.acts.marches?.lamports !== undefined) now.acts.marches.lamports = Math.max(0, now.acts.marches.lamports - (committedLamports - v));
          try { book.store.save(); } catch { /* the larger figure stays counted: the safe direction */ }
        }
        committedLamports = v;
        state = 'settled';
        book.actMetrics.settled++;
      },
      /** A refusal before commit: nothing counted. A no-op once committed. */
      release() {
        if (state !== 'held') return;
        if (book.heldActs.day === day) hold(-1);
        state = 'released';
        book.actMetrics.released++;
      },
    };
  }
}
