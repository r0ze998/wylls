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
// nothing is counted. After the commit nothing is given back — an ambiguous RPC outcome stays counted (it may have
// landed), the safe direction for money.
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
/** The refusal codes of this book (the page has a text for each: web/frontier/fi18n.mjs). */
export const SPONSOR_CODES = Object.freeze(['SponsorJoinOff', 'SponsorDailyCount', 'SponsorDailySol', 'SponsorWalletLimit', 'SponsorIpLimit',
  'SponsorGuestLimit', 'SponsorGuestRequired', 'SponsorGuestProof', 'SponsorBookUnavailable']);

const posInt = v => Number.isSafeInteger(v) && v > 0;

/** Problems with the sponsor options of a relay configuration (empty when it may run; config.mjs checkFrontierConfig). */
export function sponsorJoinConfigProblems(cfg) {
  if (!cfg.sponsorJoin) {
    const stray = ['sponsorJoinDailyCount', 'sponsorJoinDailySol', 'sponsorJoinPerWallet', 'sponsorJoinPerIp', 'sponsorJoinPerGuest'].filter(k => cfg[k] !== null && cfg[k] !== undefined);
    return stray.length || cfg.sponsorJoinRequireGuest ? ['--sponsor-join-* options need --sponsor-join'] : [];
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
  return out;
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
  });
}

/** The operator day of wall-clock `ms` (`YYYY-MM-DD` in UTC + offset) and when it ends (unix seconds). */
export function operatorDay(ms, offsetMinutes) {
  const shifted = ms + offsetMinutes * 60_000;
  const day = new Date(shifted).toISOString().slice(0, 10);
  const end = (Math.floor(shifted / 86_400_000) + 1) * 86_400_000 - offsetMinutes * 60_000;
  return { day, endsAt: Math.floor(end / 1000) };
}

/** The stored tag of a client address for `day`: never the address itself. */
export const ipTag = (day, ip) => createHash('sha256').update('wylls-sponsor-join-ip-v1').update('\0').update(day).update('\0').update(addressBucket(String(ip))).digest('hex').slice(0, 16);
const short = k => (typeof k === 'string' && k.length > 12 ? `${k.slice(0, 4)}…${k.slice(-4)}` : String(k));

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
    this.held = { count: 0, lamports: 0, wallets: new Map(), ips: new Map(), guests: new Map(), day: null };
    /** Counters since start (metrics): refusals by code, reservations, commits, settles. */
    this.metrics = { reserved: 0, committed: 0, settled: 0, released: 0, refused: {} };
    this.lastRefusalLog = new Map();
  }

  /** The stored ledger for the current operator day (a new day starts empty). */
  ledger() {
    const { day, endsAt } = operatorDay(this.now(), this.limits.dayOffsetMinutes);
    const s = this.store.state ??= {};
    if (!s.sponsorJoin || s.sponsorJoin.day !== day) s.sponsorJoin = { day, count: 0, lamports: 0, wallets: {}, ips: {}, guests: {} };
    if (this.held.day !== day) this.held = { count: 0, lamports: 0, wallets: new Map(), ips: new Map(), guests: new Map(), day };
    return { L: s.sponsorJoin, endsAt };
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
   * returns the ticket `{commit(), settle(lamports), release(), committed}`.
   */
  reserve({ wallet, ip = null, guest = null, worstLamports }) {
    const { L, endsAt } = this.ledger();
    const lim = this.limits, h = this.held;
    const tag = ip === null ? null : ipTag(L.day, ip);
    const who = { wallet, ip: tag, guest };
    const retry = { retryAt: endsAt };
    const worst = Number(worstLamports);
    if (!Number.isSafeInteger(worst) || worst < 0) throw new Error('worstLamports must be a non-negative safe integer');
    if (lim.requireGuest && !guest) throw this.refuse(403, 'SponsorGuestRequired', 'join refused: this relay pays for a Join only with the page\'s guest-key proof (guest, guestSig)', {}, who);
    if (L.count + h.count + 1 > lim.dailyCount) {
      throw this.refuse(429, 'SponsorDailyCount', `join refused: today's free Joins (${lim.dailyCount}) are used up; they reset at the operator's midnight`, retry, who);
    }
    if (L.lamports + h.lamports + worst > lim.dailyLamports) {
      throw this.refuse(429, 'SponsorDailySol', 'join refused: today\'s budget for free Joins is used up; it resets at the operator\'s midnight', retry, who);
    }
    const n = (stored, mem, k) => (stored[k] ?? 0) + (mem.get(k) ?? 0);
    if (n(L.wallets, h.wallets, wallet) + 1 > lim.perWallet) {
      throw this.refuse(429, 'SponsorWalletLimit', `join refused: this wallet already had ${lim.perWallet} free Join(s) today`, retry, who);
    }
    if (tag !== null && n(L.ips, h.ips, tag) + 1 > lim.perIp) {
      throw this.refuse(429, 'SponsorIpLimit', `join refused: ${lim.perIp} free Joins came from this network today`, retry, who);
    }
    if (guest && n(L.guests, h.guests, guest) + 1 > lim.perGuest) {
      throw this.refuse(429, 'SponsorGuestLimit', `join refused: this device already had ${lim.perGuest} free Join(s) today`, retry, who);
    }
    const bump = (m, k, d) => { if (k === null || k === undefined) return; const v = (m.get(k) ?? 0) + d; if (v > 0) m.set(k, v); else m.delete(k); };
    const hold = d => { h.count += d; h.lamports += d * worst; bump(h.wallets, wallet, d); bump(h.ips, tag, d); bump(h.guests, guest, d); };
    hold(1);
    this.metrics.reserved++;
    const day = L.day, book = this;
    let state = 'held';
    let committedLamports = 0;
    return {
      get committed() { return state === 'committed'; },
      /** Count the Join durably (before its bytes leave). Throws 503 SponsorBookUnavailable (still held) when the write fails. */
      commit() {
        if (state !== 'held') throw new Error(`sponsor ticket is ${state}`);
        const { L: now } = book.ledger();
        if (now.day !== day) throw book.refuse(503, 'SponsorBookUnavailable', 'join refused: the operator day changed while this Join was checked; send it again', {}, who);
        const before = JSON.stringify(now);
        now.count += 1;
        now.lamports += worst;
        now.wallets[wallet] = (now.wallets[wallet] ?? 0) + 1;
        if (tag !== null) now.ips[tag] = (now.ips[tag] ?? 0) + 1;
        if (guest) now.guests[guest] = (now.guests[guest] ?? 0) + 1;
        try { book.store.save(); } catch {
          book.store.state.sponsorJoin = JSON.parse(before);
          throw book.refuse(503, 'SponsorBookUnavailable', 'join refused: the relay cannot record the free Join; nothing was sent', {}, who);
        }
        hold(-1);
        state = 'committed';
        committedLamports = worst;
        book.metrics.committed++;
      },
      /** After the RPC accepted it: what the Join really cost (fee + lamports moved), never above the reserved worst case. */
      settle(actual) {
        if (state !== 'committed') return;
        const a = Math.min(Math.max(0, Number(actual)), committedLamports);
        const { L: now } = book.ledger();
        if (now.day === day) {
          now.lamports = Math.max(0, now.lamports - (committedLamports - a));
          try { book.store.save(); } catch { /* the larger figure stays counted: the safe direction */ }
        }
        committedLamports = a;
        state = 'settled';
        book.metrics.settled++;
        book.log(`f/join sponsored (wallet ${short(wallet)}; day ${day} ${now.count}/${lim.dailyCount} Joins, ${now.lamports}/${lim.dailyLamports} lamports)`);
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
    const { L, endsAt } = this.ledger();
    return {
      on: true, day: L.day, resetsAt: endsAt,
      limits: { ...this.limits },
      used: { count: L.count, lamports: L.lamports, wallets: Object.keys(L.wallets).length, networks: Object.keys(L.ips).length, guests: Object.keys(L.guests).length },
      inFlight: { count: this.held.count, lamports: this.held.lamports },
      left: { count: Math.max(0, this.limits.dailyCount - L.count - this.held.count), lamports: Math.max(0, this.limits.dailyLamports - L.lamports - this.held.lamports) },
      sinceStart: { ...this.metrics, refused: { ...this.metrics.refused } },
    };
  }

  /** What a page may know (GET /f/sponsor/join on the public listener): whether a free Join is likely now. */
  publicView() {
    const s = this.snapshot();
    return { on: true, day: s.day, resetsAt: s.resetsAt, available: s.left.count > 0 && s.left.lamports > 0, requireGuest: this.limits.requireGuest };
  }
}
