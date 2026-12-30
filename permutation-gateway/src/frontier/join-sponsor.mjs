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
//     `perIp` per client address bucket (IPv4 address / IPv6 /64, guards.mjs addressBucket; public listener only),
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
// `expired`, never time alone, and the wallet's own record on the chain, routes/relay.mjs `placeFree`): the operator paid
// nothing for it, and without that a player whose first village was dropped had their one free village paid zero times, for
// good (r0ze 2026-12-25). What was counted is in the ticket's `receipt`; it is kept in the send's own record
// (routes/relay.mjs), so this works after a restart too. The fee-paid acts below have none.
// Letting sends expire on purpose gains nothing: a place comes back only after its payer is free again, so a network never
// has more places or payers at a time than its share; it gets no more places a day back than it has; and a send leaves only
// with a blockhash that has time left to land (routes/relay.mjs `requireFreshBlockhash`).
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
//   * ONE VILLAGE per wallet and per device guest key, ever (not per day): `state.sponsorVillageDone` keeps the wallet and the
//     guest key with the day it was asked for; a wallet whose village was lost later places the next one wallet-paid. It is
//     used when the wallet HAS a village or had one, not when it asked for one (launch lane 2, 2026-12-27): who holds nothing
//     by the chain's own record, because its draw was lost or its request failed, may ask again, `villageTries` requests in
//     all (routes/relay.mjs `reserveVillage`). From the second one on their number stands in `state.sponsorVillageTries`;
//   * per day at most `perIp` first villages per client network (its own count, beside the Joins').
//
// launch lane 2 (2026-12-25): FAIR SHARES (`limits.shares`; on in the relay's configuration, --sponsor-fair-shares off = the caps
// alone, exactly as before them). The operator's numbers stay the caps; the shares only decide who gets the last of a day:
//
//   * While the day's places do not go faster than the day itself, nothing is different (`roomy`): `from` % of them are for
//     anybody at the operator's midnight, and what is kept of the rest shrinks evenly to nothing at the next one. A flood
//     meets the shares at once, an ordinary day does not, and nothing stays unused at its end.
//   * When they do go faster, a network that already had `perNetwork` starts today waits (`networkOf`: an IPv4 address, or a
//     whole IPv6 /48), and so does a provider (`groupOf`: IPv4 /16, IPv6 /32) that already had more than what is left. Who
//     has had nothing passes for as long as anything is left. The same rule for acts and for the marches' money.
//   * A Join is taken only with room for its first village too (count and SOL). The room is that player's for ten minutes
//     (`VILLAGE_ROOM_SECS`), then anybody's again: joining and doing nothing costs the others one place, as without the shares.
//     A player who takes longer still places it while any place is free, whatever the shares.
//
// What is stored (state.sponsorJoin): the day, the two totals, and per-key counts for that day only. Client addresses are
// never stored or logged: they are counted under tags keyed with a secret that goes with the day's record (`ipTag`,
// address-tags.mjs), and no tag stands beside a player's keys, in the file or in the log. Wallet and guest keys are public
// keys (a wallet is on chain anyway); logs show them shortened.
import { createHash } from 'node:crypto';
import { isSecret, newSecret, put, sortKeys, tagOf } from './address-tags.mjs';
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
/** launch lane 2: when the shares begin (% of the day's places gone at the operator's midnight) and a network's starts from then on. */
export const SPONSOR_SHARES_DEFAULTS = Object.freeze({ from: 50, perNetwork: 1 });
/** launch lane 2: how many requests for its one first village the operator pays for, a wallet and a device, when no number is stated. */
export const SPONSOR_VILLAGE_TRIES = 3;
/** How long the place for its first village is kept for someone who has just joined (seconds). */
export const VILLAGE_ROOM_SECS = 600;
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
    const given = k => cfg[k] !== null && cfg[k] !== undefined;
    const stray = ['sponsorJoinDailyCount', 'sponsorJoinDailySol', 'sponsorJoinPerWallet', 'sponsorJoinPerIp', 'sponsorJoinPerGuest', 'sponsorJoinReleases'].filter(given);
    const out = stray.length || cfg.sponsorJoinRequireGuest ? ['--sponsor-join-* options need --sponsor-join'] : [];
    if (given('sponsorSharesFrom') || given('sponsorSharesPerNetwork')) out.push('--sponsor-shares-* options need --sponsor-join');
    if (cfg.sponsorFirstVillage) out.push('--sponsor-first-village needs --sponsor-join (the first village is counted in the same daily caps)');
    if (given('sponsorVillageTries')) out.push('--sponsor-village-tries needs --sponsor-join and --sponsor-first-village');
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
  if (cfg.sponsorVillageTries !== null && cfg.sponsorVillageTries !== undefined) {
    if (!cfg.sponsorFirstVillage) out.push('--sponsor-village-tries needs --sponsor-first-village');
    else if (!posInt(cfg.sponsorVillageTries) || cfg.sponsorVillageTries > 10) out.push('--sponsor-village-tries must be an integer in [1, 10] (1: the first request is the only one)');
  }
  if (cfg.sponsorJoinDayOffsetMinutes !== null && cfg.sponsorJoinDayOffsetMinutes !== undefined
      && !(Number.isInteger(cfg.sponsorJoinDayOffsetMinutes) && Math.abs(cfg.sponsorJoinDayOffsetMinutes) <= 14 * 60)) {
    out.push('--sponsor-join-day-offset-min must be an integer in [-840, 840]');
  }
  if (cfg.sponsorJoinReleases !== null && cfg.sponsorJoinReleases !== undefined && !(Number.isInteger(cfg.sponsorJoinReleases) && cfg.sponsorJoinReleases >= 2 && cfg.sponsorJoinReleases <= 24)) {
    out.push('--sponsor-join-releases must be an integer in [2, 24] (steps in which the day\'s Joins are released)');
  }
  const given = k => cfg[k] !== null && cfg[k] !== undefined;
  if (given('sponsorSharesFrom') && !(posInt(cfg.sponsorSharesFrom) && cfg.sponsorSharesFrom <= 99)) out.push('--sponsor-shares-from must be an integer in [1, 99] (percent of the day\'s places)');
  if (given('sponsorSharesPerNetwork') && !posInt(cfg.sponsorSharesPerNetwork)) out.push('--sponsor-shares-per-network must be a positive integer');
  if (cfg.sponsorFairShares === false && (given('sponsorSharesFrom') || given('sponsorSharesPerNetwork'))) out.push('--sponsor-shares-* options need --sponsor-fair-shares on');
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
    // item25-1-village: the first village too, in the same daily caps, until the wallet has had one: `villageTries` requests for it in all (absent when off)
    ...(cfg.sponsorFirstVillage ? { firstVillage: true, villageTries: cfg.sponsorVillageTries ?? SPONSOR_VILLAGE_TRIES } : {}),
    // launch lane 2: on in the relay's own configuration (config.mjs), absent for a caller that does not ask for them
    ...(cfg.sponsorFairShares ? { shares: Object.freeze({ from: cfg.sponsorSharesFrom ?? SPONSOR_SHARES_DEFAULTS.from, perNetwork: cfg.sponsorSharesPerNetwork ?? SPONSOR_SHARES_DEFAULTS.perNetwork }) } : {}),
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

/** What an older gateway stored of an address: a hash anybody can compute. Now only the inner half of a tag, so that the counts in such a file go on (`rekey`). */
const plainHash = (domain, day, what) => createHash('sha256').update(domain).update('\0').update(day).update('\0').update(what).digest('hex').slice(0, 16);
/** The tag a client address is counted under in the day's record `L` (state.sponsorJoin): never the address itself. */
export const ipTag = (L, ip) => tagOf(L.secret, plainHash('wylls-sponsor-join-ip-v1', L.day, addressBucket(String(ip))));
/** Every count by address in a day's record. */
const addressCounts = L => [L.ips, L.villages?.ips, L.groups, L.returns, L.acts?.ips, L.acts?.groups].filter(Boolean);
/** Gives a day's record its secret. The counts an older gateway left under plain hashes go on under tags: no limit begins again on the day of an update, and the hashes are gone with the next save. */
function rekey(L) {
  if (!isSecret(L.secret)) L.secret = newSecret();
  for (const counts of addressCounts(L)) {
    const old = Object.entries(counts).filter(([k]) => /^[0-9a-f]{16}$/.test(k));
    for (const [k, n] of old) { const tag = tagOf(L.secret, k); delete counts[k]; counts[tag] = (counts[tag] ?? 0) + n; }
    if (old.length) sortKeys(counts);
  }
}
/** A gateway without the book counts nobody by address: what an earlier start left of that goes (the day's other counts stay, for the book's next start). */
export function forgetAddresses(state) {
  const L = state?.sponsorJoin;
  if (!L) return;
  for (const counts of addressCounts(L)) for (const k of Object.keys(counts)) delete counts[k];
  delete L.secret;
}

// ---- fair shares (see the head of this file)
const wider = (ip, v4, v6) => {
  const b = addressBucket(String(ip));
  if (b.endsWith('::/64')) return `${b.slice(0, -5).split(':').slice(0, v6).join(':')}::/${v6 * 16}`;
  return v4 === 32 || !/^\d+\.\d+\.\d+\.\d+$/.test(b) ? b : `${b.split('.').slice(0, 2).join('.')}.0.0/16`;
};
/** One site: an IPv4 address or an IPv6 /48 (a home or a server is commonly given a /56 or a /48: up to 65,536 of the limits' /64). */
export const networkOf = ip => wider(ip, 32, 3);
/** The provider a network belongs to: an IPv4 /16, or an IPv6 /32 (what one provider is given). */
export const groupOf = ip => wider(ip, 16, 2);
/** What the shares count a request of `kind` under: its network (starts, villages and acts apart) and its provider (all of them). */
const shareTags = (L, kind, ip) => (ip === null ? [] : [`${kind} ${networkOf(ip)}`, groupOf(ip)].map(what => tagOf(L.secret, plainHash('wylls-sponsor-share-v1', L.day, what))));
/**
 * Which tags a free start was counted under (by its receipt), and which provider a kept room belongs to (by the room): in this
 * process only. Receipts and rooms are saved beside the player's account, and the file does not say from which network an
 * account came. So a start that is given back after a restart leaves its network's own counts as they are until midnight (the
 * day, the player and the device get theirs back all the same), and a room kept before a restart is no provider's for the
 * minutes it has left.
 */
const tagsOf = new WeakMap();

const DAY_SECS = 86_400;
/**
 * Whether, at the unix second `s`, a request for `units` leaves at least what is kept for the rest of the operator's day:
 * (100 − from) % of `cap` at its start, evenly down to nothing at `endsAt` (whole places, rounded down: so the last ones are
 * anybody's before the day is over).
 */
export const roomy = ({ units, free, cap, from, s, endsAt }) => (free - units + 1) * 100 * DAY_SECS > cap * (100 - from) * (endsAt - s);
/** Paced release (option, off by default): how many of `cap` are out at the unix second `s`, in `releases` equal steps. */
export const releasedNow = ({ cap, releases, s, endsAt }) => Math.ceil(cap * Math.min(releases, Math.floor((s - (endsAt - DAY_SECS)) * releases / DAY_SECS) + 1) / releases);
/** The first second after `s` at which `passes` says yes; time only ever opens these limits, so halving finds it. At most `endsAt`. */
const firstYes = (passes, s, endsAt) => { let no = s, yes = endsAt; while (yes - no > 1) { const mid = Math.floor((no + yes) / 2); if (passes(mid)) yes = mid; else no = mid; } return yes; };
/**
 * How many requests for a first village of `k` (`of` the wallets, or the devices' guest keys) the operator has paid for: sent,
 * and not proven to have never landed. The first one is its day's mark alone, as every gateway has written it. From the second
 * on their number stands beside the mark, where an older gateway keeps it and does not read it; that one says "used" after the
 * first request, and when it gives one back it takes the mark and leaves the number: then the number counts.
 */
const paidFor = ({ sponsorVillageDone: days, sponsorVillageTries: tries }, of, k) => Math.max(Object.hasOwn(days?.[of] ?? {}, k) ? 1 : 0, Object.hasOwn(tries?.[of] ?? {}, k) ? tries[of][k] : 0);
/** Count one such request of `day` (`d` = 1) or take it back (−1): the last one with its mark. (The one mark of another day belongs to another request.) */
function payFor(state, of, k, day, d) {
  const days = state.sponsorVillageDone?.[of], n = paidFor(state, of, k) + d;
  if (k === undefined || !days || (n < 1 && days[k] !== day)) return;
  if (n < 1) delete days[k]; else if (d > 0 || days[k] === undefined) days[k] = day;
  if (n > 1) (state.sponsorVillageTries ??= { wallets: {}, guests: {} })[of][k] = n; else if (state.sponsorVillageTries) delete state.sponsorVillageTries[of][k];
}
/**
 * Count one sponsored Join or first village (`d` = 1), or take it back (−1), in every place it stands: the day's totals,
 * its wallet, network and device, the fair shares, and for a first village the wallets and devices that ever asked. One
 * function for both ways, so what is given back is exactly what was taken. `r`: the ticket's receipt. `day` false: only
 * what stands for good, not the day's counts.
 */
function tally(state, r, d, day = true) {
  const L = state.sponsorJoin, village = r.kind === 'village', { network, shares = [] } = tagsOf.get(r) ?? {};
  const step = (counts, k) => { if (k === undefined) return; const n = (counts[k] ?? 0) + d; if (n > 0) put(counts, k, n); else delete counts[k]; };
  if (village) { payFor(state, 'wallets', r.wallet, r.day, d); payFor(state, 'guests', r.guest, r.day, d); }
  if (!day || L?.day !== r.day) return;   // (its day is over, and the day's counts with it)
  L.count = Math.max(0, L.count + d);
  L.lamports = Math.max(0, L.lamports + d * r.lamports);
  for (const tag of shares) step(L.groups ??= {}, tag);
  // (the room for a village: there from its Join on, used up by the village, there again when that is given back; never for a
  //  wallet whose Join does not count any more)
  const opens = village ? d < 0 && Object.hasOwn(L.wallets, r.wallet) : d > 0;
  if (r.room && opens) (L.rooms ??= {})[r.wallet] = r.room; else if (L.rooms) delete L.rooms[r.wallet];
  if (village) { L.villages.count = Math.max(0, L.villages.count + d); step(L.villages.ips, network); }
  else { step(L.wallets, r.wallet); step(L.ips, network); step(L.guests, r.guest); }
}
/**
 * Take back what the send with receipt `r` was counted as, in the relay's `state` (not saved here: routes/relay.mjs
 * `closeAttempts` writes it together with the closed record, so it happens once or not at all). Sends that are left to
 * expire on purpose must not go round for ever: one network gets at most `most` places of a day back; after that the day
 * keeps its count, and only the first village itself is there again. → undo(), or null when nothing came back.
 */
export function giveBack(state, r, { most = Infinity } = {}) {
  const undo = remembered(state), lamports = r.lamports, L = state.sponsorJoin, network = tagsOf.get(r)?.network;
  // (a network that is not known any more, after a restart, keeps its count: nothing goes round with it)
  const had = network === undefined || L?.day !== r.day ? null : L.returns?.[network] ?? 0, day = had === null || had < most;
  if (!day && r.kind !== 'village') return null;
  tally(state, r, -1, day);
  if (day && had !== null) put(L.returns ??= {}, network, had + 1);
  r.lamports = 0;   // (an RPC answer that comes after this has nothing left to lower: `settle`)
  return () => { undo(); r.lamports = lamports; };
}
/**
 * The same for a first village sent before receipts were kept (relay-attempts.mjs `isOldVillage`): only what is certain, that
 * `wallet` had its one village counted, and its own key as the device's (that is how a player without a wallet app plays).
 * → undo(), or null when nothing was counted.
 */
export function giveOldVillageBack(state, wallet) {
  const ever = state.sponsorVillageDone, day = ever?.wallets?.[wallet];
  if (day === undefined) return null;
  const undo = remembered(state);
  tally(state, { kind: 'village', day, wallet, ...(ever.guests?.[wallet] === day ? { guest: wallet } : {}) }, -1, false);
  return undo;
}
/** → puts the book in `state` back to what it is now. */
function remembered(state) {
  const parts = ['sponsorJoin', 'sponsorVillageDone', 'sponsorVillageTries'], before = JSON.stringify(parts.map(k => state[k] ?? null));
  return () => JSON.parse(before).forEach((was, i) => { if (was) state[parts[i]] = was; else delete state[parts[i]]; });
}

const short = k => (typeof k === 'string' && k.length > 12 ? `${k.slice(0, 4)}…${k.slice(-4)}` : String(k));
/** In flight, per kind: the Joins' per-key maps, and the first villages' (wallets / guests: one at a time; ips: per day). */
const emptyHeld = day => ({ count: 0, lamports: 0, wallets: new Map(), ips: new Map(), guests: new Map(),
  village: { wallets: new Map(), ips: new Map(), guests: new Map() }, groups: new Map(), rooms: new Map(), day });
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
    released: ['SponsorDailyCount', 'join refused: the free Joins released so far today are used up; more are released later today'],
    kept: ['SponsorDailyCount', 'join refused: the last free places are kept for players who have just joined; what they do not use opens again (retryAt)'],
    network: ['SponsorIpLimit', 'join refused: today\'s free places are going fast, and this network already had one; it may have the next from retryAt'],
    provider: ['SponsorIpLimit', 'join refused: today\'s free places are going fast, and the rest is kept for other networks until retryAt'],
  },
  village: {
    guestRequired: ['SponsorVillageGuestRequired', 'first village refused: this relay pays for a first village only with the page\'s guest-key proof (guest, guestSig)'],
    dailyCount: ['SponsorVillageDailyCount', n => `first village refused: today's operator-paid transactions (${n}, Joins and first villages) are used up; they reset at the operator's midnight`],
    dailySol: ['SponsorVillageDailySol', 'first village refused: today\'s operator budget (Joins and first villages) is used up; it resets at the operator\'s midnight'],
    wallet: ['SponsorVillageUsed', () => 'first village refused: this wallet already had its one operator-paid first village'],
    tries: ['SponsorVillageUsed', n => `first village refused: this relay has paid for ${n} request(s) of this wallet for its first village, and pays for no more`],
    ip: ['SponsorVillageIpLimit', n => `first village refused: ${n} operator-paid first villages came from this network today`],
    guest: ['SponsorVillageGuestUsed', () => 'first village refused: this device already had its one operator-paid first village'],
    dayChanged: ['SponsorVillageBookUnavailable', 'first village refused: the operator day changed while it was checked; send it again'],
    unsaved: ['SponsorVillageBookUnavailable', 'first village refused: the relay cannot record the operator-paid village; nothing was sent'],
    kept: ['SponsorVillageDailyCount', 'first village refused: the last operator-paid places are kept for players who have just joined; what they do not use opens again (retryAt)'],
    network: ['SponsorVillageIpLimit', 'first village refused: today\'s operator-paid places are going fast, and this network already had one; it may have the next from retryAt'],
    provider: ['SponsorVillageIpLimit', 'first village refused: today\'s operator-paid places are going fast, and the rest is kept for other networks until retryAt'],
  },
};

/** The same for a fee-paid act (`n`: the book's act limits). */
const ACT_REFUSAL = {
  dailyCount: ['SponsorActDailyCount', n => `act refused: today's fee-paid acts (${n.dailyCount}) are used up; they reset at the operator's midnight`],
  dailySol: ['SponsorActDailySol', () => 'act refused: today\'s budget for fees (Joins and acts) is used up; it resets at the operator\'s midnight'],
  kept: ['SponsorActDailySol', () => 'act refused: the last of today\'s budget is kept for the first villages of players who have just joined; what they do not use opens again (retryAt)'],
  wallet: ['SponsorActWalletLimit', n => `act refused: this player already had ${n.perWallet} fee-paid acts today`],
  ip: ['SponsorActIpLimit', n => `act refused: ${n.perIp} fee-paid acts came from this network today`],
  player: ['SponsorActWalletLimit', () => 'act refused: few of today\'s fee-paid acts are left, and until retryAt they are kept for players who had fewer'],
  network: ['SponsorActIpLimit', n => `act refused: today's fee-paid acts are going fast, and this network already had ${n.perIp}; it may have more from retryAt`],
  provider: ['SponsorActIpLimit', () => 'act refused: today\'s fee-paid acts are going fast, and the rest is kept for other networks until retryAt'],
  marchSol: ['SponsorActDailySol', () => 'march refused: the marches\' share of today\'s budget is used; the rest is kept for new players and other acts until retryAt'],
  marchCount: ['SponsorMarchDailyCount', n => `march refused: today's operator-paid marches (${n.marches.dailyCount}) are used up; they reset at the operator's midnight`],
  marchWallet: ['SponsorMarchWalletLimit', n => `march refused: this player already had ${n.marches.perWallet} operator-paid marches today`],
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
    /** The day's record this process works with. */
    this.record = null;
    if (store?.state?.sponsorJoin) this.ledger();   // (what an older gateway saved of addresses goes with the next save, whoever makes it)
  }

  /** The stored ledger for the current operator day (a new day starts empty). */
  ledger() {
    const { day, endsAt } = operatorDay(this.now(), this.limits.dayOffsetMinutes);
    const s = this.store.state ??= {};
    if (!s.sponsorJoin || s.sponsorJoin.day !== day) s.sponsorJoin = { day, count: 0, lamports: 0, wallets: {}, ips: {}, guests: {} };
    if (this.record !== s.sponsorJoin) rekey(this.record = s.sponsorJoin);
    if (this.held.day !== day) this.held = emptyHeld(day);
    if (this.heldActs.day !== day) this.heldActs = emptyHeldActs(day);
    // (item25-1-village: the first villages of the day, and the wallets / guest keys that ever had one sponsored)
    s.sponsorJoin.villages ??= { count: 0, ips: {} };
    s.sponsorVillageDone ??= { wallets: {}, guests: {} };
    return { L: s.sponsorJoin, endsAt, done: s.sponsorVillageDone };
  }

  /** item25-actions: today's act record inside the day ledger (absent until the first act: a Join-only file is unchanged). */
  static actsOf(L) { return L.acts ?? { count: 0, lamports: 0, wallets: {}, ips: {} }; }

  /** The requests for a first village the operator pays for in all, a wallet and a device. */
  get villageTries() { return this.limits.villageTries ?? SPONSOR_VILLAGE_TRIES; }

  /** How many of them this wallet, and this device, have had (`paidFor`); `open`: one is on its way out at this moment. */
  villagesPaid({ wallet, guest = null }) {
    this.ledger();
    const { state } = this.store, { wallets, guests } = this.held.village;
    return { wallet: paidFor(state, 'wallets', wallet), guest: paidFor(state, 'guests', guest), open: wallets.has(wallet) || guests.has(guest) };
  }

  /** Lamports counted against the shared daily SOL cap: Joins and acts, stored and in flight. */
  spent(L) { return L.lamports + JoinSponsorBook.actsOf(L).lamports + this.held.lamports + this.heldActs.lamports; }

  /** Fair shares: the rooms kept at the unix second `s` for the first villages of players who have just joined (or are joining). */
  rooms(L, done, s) {
    if (!this.limits.shares) return [];
    return [...Object.entries(L.rooms ?? {}), ...this.held.rooms]
      .filter(([w, r]) => r.until > s && !Object.hasOwn(done.wallets, w) && !this.held.village.wallets.has(w)).map(([wallet, r]) => ({ wallet, group: tagsOf.get(r)?.provider, network: tagsOf.get(r)?.network }));
  }

  refuse(status, code, message, extra = {}, who = {}) {
    this.metrics.refused[code] = (this.metrics.refused[code] ?? 0) + 1;
    const t = this.now(), last = this.lastRefusalLog.get(code) ?? 0;
    if (t - last >= 60_000) {
      this.lastRefusalLog.set(code, t);
      this.log(`f/join sponsor refused ${code} (wallet ${short(who.wallet)}${who.guest ? `, guest ${short(who.guest)}` : ''}; refused so far ${this.metrics.refused[code]})`);
    }
    return new RouteError(status, message, code, extra);
  }

  /**
   * Why a Join or first village would be refused at the unix second `s` if nothing else changed until then: a key of REFUSAL,
   * or null when it passes. Reads only. `tag` (ipTag) and `shares` (shareTags): null and [] without a client address.
   * `again`: the wallet was shown to hold nothing when it had had so many requests for its first village (`reserve`).
   */
  whyNot({ kind, wallet, tag, shares, guest, worst, again }, s) {
    const { L, endsAt, done } = this.ledger();
    const lim = this.limits, h = this.held, V = kind === 'village', hv = h.village;
    if (lim.requireGuest && !guest) return 'guestRequired';
    // (a first village: the wallet and the device never asked for one; or the wallet holds nothing of all it asked for, and
    //  neither has asked as often as the operator pays for. Before the day's limits: those name the time when the operator pays
    //  again, and for whoever is refused here there is none)
    const paid = V ? this.villagesPaid({ wallet, guest }) : null, proven = V && paid.wallet > 0 && again === paid.wallet, most = proven ? this.villageTries : 1;
    if (V && paid.wallet >= most) return proven ? 'tries' : 'wallet';
    if (V && paid.guest >= most) return 'guest';
    // the SAME daily caps for both kinds: a first village is one more unit of the count and its lamports. Fair shares: a
    // Join also needs the room for its village; a village with a room of its own meets only the caps themselves (when more
    // was promised than fits, because the cluster's rent rose, the first to come still get theirs).
    const rooms = this.rooms(L, done, s), own = V && rooms.some(r => r.wallet === wallet), kept = own ? 0 : rooms.length;
    const units = !V && lim.shares && lim.firstVillage ? 2 : 1;
    const used = L.count + h.count, spent = this.spent(L), later = n => n * this.villageWorst;
    if (used + units > lim.dailyCount) return 'dailyCount';
    if (spent + worst + later(units - 1) > lim.dailyLamports) return 'dailySol';
    if (used + kept + units > lim.dailyCount || spent + worst + later(kept + units - 1) > lim.dailyLamports) return 'kept';
    if (!V && lim.releases && used + kept + units > Math.max(units, releasedNow({ cap: lim.dailyCount, releases: lim.releases, s, endsAt }))) return 'released';
    const n = (stored, mem, k) => (stored[k] ?? 0) + (mem.get(k) ?? 0);
    // (a first village: one of its own, or of its device, is on its way out)
    if (V ? hv.wallets.has(wallet) : n(L.wallets, h.wallets, wallet) + 1 > lim.perWallet) return 'wallet';
    // (a further request leaves the network's villages of the day to those behind the same address who have just joined and
    //  have not asked yet: for as long as their room is kept)
    const awaited = proven ? rooms.filter(r => r.network === tag).length : 0;
    if (tag !== null && (V ? n(L.villages.ips, hv.ips, tag) + awaited : n(L.ips, h.ips, tag)) + 1 > lim.perIp) return 'ip';
    if (guest && (V ? hv.guests.has(guest) : n(L.guests, h.guests, guest) + 1 > lim.perGuest)) return 'guest';
    // (whoever was let in to join today is let in for the village too, also after its ten minutes: that Join was asked for both)
    if (!lim.shares || !shares.length || own || (V && Object.hasOwn(L.wallets, wallet))) return null;
    // (the day and what is left of it, in places: as many as the count says, or fewer when the money ends first)
    const places = (count, lamports) => Math.min(count, Math.floor(lamports * 2 / DEVNET_WORST.onboarding));
    const free = places(lim.dailyCount - used - kept, lim.dailyLamports - spent - later(kept));
    if (roomy({ units, free, cap: places(lim.dailyCount, lim.dailyLamports), from: lim.shares.from, s, endsAt })) return null;
    const [network, provider] = shares, groups = L.groups ?? {};
    if (n(groups, h.groups, network) + 1 > lim.shares.perNetwork) return 'network';
    return n(groups, h.groups, provider) + rooms.filter(r => r.group === provider).length + units > free ? 'provider' : null;
  }

  /**
   * Hold one Join of `wallet` from `ip` (null: not limited by address — the operator listener) with optional verified
   * `guest` key, costing at most `worstLamports` (fee + allowance). Throws a 429/403 RouteError naming the limit; else
   * returns the ticket `{receipt, commit(), settle(lamports), release(), committed}`. `receipt`: what `commit()` will count,
   * for the send's own record: `giveBack` takes it when that send is proven to have never landed. That record is put into the
   * state first, so `commit()` writes both in one go; it returns the store it wrote, `{saved}`.
   * `again` (a first village): how many requests the wallet had had (`villagesPaid`) when the chain's own record showed that it
   * holds nothing of them. One more since then, and the proof is none. Without it a second request is always refused.
   */
  reserve({ kind = 'join', wallet, ip = null, guest = null, worstLamports, again }) {
    if (kind !== 'join' && kind !== 'village') throw new Error(`unknown sponsor kind ${kind}`);
    if (kind === 'village' && !this.limits.firstVillage) throw new Error('first villages are not sponsored (--sponsor-first-village)');
    const { L, endsAt } = this.ledger();
    const lim = this.limits, h = this.held, V = kind === 'village';
    const R = REFUSAL[kind];
    const tag = ip === null ? null : ipTag(L, ip);
    const who = { wallet, guest, kind };
    const worst = Number(worstLamports);
    if (!Number.isSafeInteger(worst) || worst < 0) throw new Error('worstLamports must be a non-negative safe integer');
    const say = (r, n) => (typeof r[1] === 'function' ? r[1](n) : r[1]);
    if (V) this.villageWorst = Math.max(this.villageWorst, worst);
    const shares = lim.shares ? shareTags(L, kind, ip) : [], s = Math.floor(this.now() / 1000), asked = { kind, wallet, tag, shares, guest, worst, again };
    const why = this.whyNot(asked, s), tries = this.villageTries;
    if (why) {
      const forGood = why === 'guestRequired' || (V && (why === 'wallet' || why === 'guest')) ? {} : why === 'tries' ? { tries } : null;
      throw this.refuse(why === 'guestRequired' ? 403 : 429, R[why][0], say(R[why], { dailyCount: lim.dailyCount, wallet: lim.perWallet, ip: lim.perIp, guest: lim.perGuest, tries }[why]),
        forGood ?? { retryAt: firstYes(x => this.whyNot(asked, x) === null, s, endsAt) }, who);
    }
    // (the room for its village: a Join makes one, a first village uses its wallet's up)
    const room = !lim.shares || !lim.firstVillage ? undefined : V ? L.rooms?.[wallet] : { until: s + VILLAGE_ROOM_SECS };
    if (!V && room) tagsOf.set(room, { provider: shares[1], network: tag ?? undefined });
    const maps = V ? h.village : h;
    const hold = d => {
      h.count += d; h.lamports += d * worst; bump(maps.wallets, wallet, d); bump(maps.ips, tag, d); bump(maps.guests, guest, d); for (const x of shares) bump(h.groups, x, d);
      if (!V && room) { if (d > 0) h.rooms.set(wallet, room); else h.rooms.delete(wallet); }
    };
    hold(1);
    this.metrics.reserved++;
    const day = L.day, book = this;
    const receipt = { kind, day, wallet, ...(guest ? { guest } : {}), ...(room ? { room } : {}), lamports: worst };
    tagsOf.set(receipt, { network: tag ?? undefined, shares });
    let state = 'held';
    return {
      kind, receipt,
      get committed() { return state === 'committed'; },
      /** Count it durably (before its bytes leave). Throws 503 Sponsor(Village)BookUnavailable (still held) when the write fails. */
      commit() {
        if (state !== 'held') throw new Error(`sponsor ticket is ${state}`);
        if (book.ledger().L.day !== day) throw book.refuse(503, R.dayChanged[0], say(R.dayChanged), {}, who);
        const undo = remembered(book.store.state);
        tally(book.store.state, receipt, 1);
        try { book.store.save(); } catch {
          undo();
          throw book.refuse(503, R.unsaved[0], say(R.unsaved), {}, who);
        }
        hold(-1);
        state = 'committed';
        book.metrics.committed++;
        if (V) book.metrics.villages = (book.metrics.villages ?? 0) + 1;
        return { saved: book.store };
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
        const times = V ? paidFor(book.store.state, 'wallets', wallet) : 0;
        book.log(`${V ? 'f/relay first village' : 'f/join'} sponsored (wallet ${short(wallet)}${times > 1 ? `, request ${times} of ${tries}` : ''}; day ${day} ${now.count}/${lim.dailyCount} sponsored, ${now.villages?.count ?? 0} first villages, ${now.lamports}/${lim.dailyLamports} lamports)`);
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
        // (item25-1-village: of `count`, how many were first villages today; and how many wallets ever asked for one, and more than once)
        villages: L.villages.count, villageNetworks: Object.keys(L.villages.ips).length, villageWalletsEver: Object.keys(done.wallets).length,
        villageWalletsAgain: Object.keys(this.store.state.sponsorVillageTries?.wallets ?? {}).length },
      inFlight: { count: this.held.count, lamports: this.held.lamports },
      left: { count: Math.max(0, this.limits.dailyCount - L.count - this.held.count), lamports: Math.max(0, this.limits.dailyLamports - this.spent(L)) },
      // (fair shares: of `left`, what is kept for the first villages of players who have just joined)
      ...(this.limits.shares ? { kept: (k => ({ count: k, lamports: k * this.villageWorst }))(this.rooms(L, done, Math.floor(this.now() / 1000)).length) } : {}),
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

  /**
   * What a page may know (GET /f/sponsor/join on the public listener): whether a free Join is likely now; while it is not,
   * `retryAt`, the first second at which somebody new would be let in (the time the refusal of their Join names).
   */
  publicView() {
    const s = this.snapshot();
    const left = s.left.count > 0 && s.left.lamports > 0;
    // (for someone who has had nothing today: with the shares a Join needs the room for its village too)
    const at = Math.floor(this.now() / 1000), act = o => this.whyNotAct({ wallet: null, tag: null, shares: [], worst: 1, ...o }, at) === null;
    const newcomer = x => (this.limits.shares || this.limits.releases ? this.whyNot({ kind: 'join', wallet: null, tag: null, shares: [], guest: this.limits.requireGuest, worst: DEVNET_WORST.join }, x) === null : left);
    const available = newcomer(at);
    return { on: true, day: s.day, resetsAt: s.resetsAt, available, ...(available ? {} : { retryAt: firstYes(newcomer, at, s.resetsAt) }), requireGuest: this.limits.requireGuest,
      ...(s.acts ? { acts: { on: true, available: act({}) } } : {}),
      // (launch lane 2: the operator-paid marches, beside the acts they are counted in; absent without --sponsor-marches)
      ...(s.acts?.marches ? { marches: { on: true, available: act({ march: true }) } } : {}),
      // item25-1-village: the first village is sponsored too (same caps, so the same availability); absent when off
      ...(this.limits.firstVillage ? { firstVillage: { on: true, available: left } } : {}) };
  }

  /** `whyNot` for a fee-paid act (`march`: an operator-paid march): a key of ACT_REFUSAL, or null when it passes. Reads only. */
  whyNotAct({ wallet, tag, shares, worst, march = false }, s) {
    const { L, endsAt, done } = this.ledger();
    const lim = this.limits, acts = lim.acts, A = JoinSponsorBook.actsOf(L), h = this.heldActs;
    const left = acts.dailyCount - A.count - h.count, money = lim.dailyLamports - this.spent(L);
    // (fair shares: the SOL kept for first villages is not the acts' to spend)
    const free = money - this.rooms(L, done, s).length * this.villageWorst;
    if (left < 1) return 'dailyCount';
    if (worst > money) return 'dailySol';
    if (worst > free) return 'kept';
    const n = (stored, mem, k) => (stored[k] ?? 0) + (mem.get(k) ?? 0);
    const mine = n(A.wallets, h.wallets, wallet);
    if (mine + 1 > acts.perWallet) return 'wallet';
    if (tag !== null && n(A.ips, h.ips, tag) + 1 > acts.perIp) return 'ip';
    const low = o => !!lim.shares && !roomy({ from: lim.shares.from, s, endsAt, ...o });
    if (low({ units: 1, free: left, cap: acts.dailyCount })) {
      // Acts go faster than the day: a player's give way to those who had fewer, a provider's to other networks.
      if (mine + 1 > left) return 'player';
      const [network, provider] = shares, groups = A.groups ?? {};
      if (network && n(groups, h.groups, network) + 1 > acts.perIp) return 'network';
      if (provider && n(groups, h.groups, provider) + 1 > left) return 'provider';
    }
    if (!march) return null;
    // A march also funds its escrow and can cost hundreds of times an act's fee: when the money goes fast, the marches together take no more of it than they leave.
    const M = A.marches ?? { count: 0, wallets: {} };
    if (low({ units: worst, free, cap: lim.dailyLamports }) && (M.lamports ?? 0) + h.marchLamports + worst > free) return 'marchSol';
    if (M.count + h.marches + 1 > acts.marches.dailyCount) return 'marchCount';
    return n(M.wallets, h.marchWallets, wallet) + 1 > acts.marches.perWallet ? 'marchWallet' : null;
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
        this.log(`f/act sponsor refused ${code} (wallet ${short(wallet)}; refused so far ${this.actMetrics.refused[code]})`);
      }
      return new RouteError(status, message, code, extra);
    };
    if (!acts) throw refused(403, 'SponsorActOff', 'act refused: this relay does not pay act fees (the operator has not turned on --sponsor-acts)');
    if (march && !acts.marches) throw refused(403, 'SponsorMarchOff', 'march refused: this relay does not fund marches (the operator has not turned on --sponsor-marches)');
    const { L, endsAt } = this.ledger();
    const h = this.heldActs, fair = !!this.limits.shares;
    const tag = ip === null ? null : ipTag(L, ip);
    const worst = Number(worstLamports);
    if (!Number.isSafeInteger(worst) || worst < 0) throw new Error('worstLamports must be a non-negative safe integer');
    const shares = fair ? shareTags(L, 'act', ip) : [], s = Math.floor(this.now() / 1000), asked = { wallet, tag, shares, worst, march };
    const why = this.whyNotAct(asked, s);
    if (why) throw refused(429, ACT_REFUSAL[why][0], ACT_REFUSAL[why][1](acts), { retryAt: firstYes(x => this.whyNotAct(asked, x) === null, s, endsAt) });
    const hold = d => {
      h.count += d; h.lamports += d * worst; bump(h.wallets, wallet, d); bump(h.ips, tag, d); for (const x of shares) bump(h.groups, x, d);
      if (march) { h.marches += d; h.marchLamports += d * worst; bump(h.marchWallets, wallet, d); }
    };
    hold(1);
    this.actMetrics.reserved++;
    const day = L.day, book = this;
    let state = 'held';
    let committedLamports = 0, renewed = null;
    return {
      get committed() { return state === 'committed'; },
      /** Count the act durably (before its bytes leave). Throws 503 SponsorActBookUnavailable (still held) when the write fails. */
      commit() {
        if (state !== 'held') throw new Error(`sponsor act ticket is ${state}`);
        const { L: now } = book.ledger();
        if (now.day !== day) {
          // (it waited for the RPC across the operator's midnight: it is one of the new day's acts then, inside that day's limits)
          renewed = book.reserveAct({ wallet, ip, worstLamports, march });
          try { renewed.commit(); } catch (e) { renewed.release(); throw e; }
          state = 'committed';
          return { saved: book.store };
        }
        const before = JSON.stringify(now);
        const a = now.acts ??= { count: 0, lamports: 0, wallets: {}, ips: {} };
        a.count += 1;
        a.lamports += worst;
        a.wallets[wallet] = (a.wallets[wallet] ?? 0) + 1;
        if (tag !== null) put(a.ips, tag, (a.ips[tag] ?? 0) + 1);
        for (const x of shares) put(a.groups ??= {}, x, (a.groups[x] ?? 0) + 1);
        if (march) { const m = a.marches ??= { count: 0, wallets: {} }; m.count += 1; m.wallets[wallet] = (m.wallets[wallet] ?? 0) + 1; if (fair) m.lamports = (m.lamports ?? 0) + worst; }
        try { book.store.save(); } catch {
          book.store.state.sponsorJoin = JSON.parse(before);
          throw refused(503, 'SponsorActBookUnavailable', 'act refused: the relay cannot record the fee-paid act; nothing was sent');
        }
        hold(-1);
        state = 'committed';
        committedLamports = worst;
        book.actMetrics.committed++;
        return { saved: book.store };
      },
      /** After the RPC accepted it: what the act really cost, never above the reserved worst case. */
      settle(actual) {
        if (state !== 'committed') return;
        if (renewed) return renewed.settle(actual);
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
