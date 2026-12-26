// Sponsorship quotas (contract §8.3, D4): per citizen and game day,
//
//   transactions  40 a day on game days 0–6, then 20; unused allowance carries over up to a burst of 60
//   lamports      ≤ 24 Depart escrows at the largest tip preset + the Citizen's rent (Join) + the
//                 Holding's rent escrow (FileTicket, I-47)
//
// A settle shape is charged to its requester's citizen (the requester signed
// the request and is that citizen's wallet or unexpired session key, checked
// on chain), else to the client's address, never to the citizen the
// transaction names (I-51; v1.3: an unverified key gets no bucket of its own). An address is counted under a tag of the
// game day (address-tags.mjs), so its count ends with that day: nothing of it carries over. Nothing is charged for a transaction whose simulation failed: the
// routes hold one transaction and the kind's allowance while they check,
// give it all back on a refusal, and keep only what they send (the lamports
// the simulation really moved). A key's record never goes back a day, whatever is charged or given back late around the
// game midnight: set back, it would be filled up a second time. The game
// day is the Clock's (`day = ⌊(now − genesis_ts) / 86,400⌋`), never the
// wall clock; it resets at the game midnight.
import { RouteError } from '../routes/errors.mjs';
import { isSecret, isTag, newSecret, put, sortKeys, tagOf } from './address-tags.mjs';

// A local script-bot fleet (frontier-stack runs) sends more than a person's
// allowance: FRONTIER_RELAY_TXS_PER_DAY raises the daily transactions of
// both periods for this process only (the burst follows). Never set it on
// a public relay: the contract's D4 allowance is 40 and 20 a day.
const perDayOverride = Number(process.env.FRONTIER_RELAY_TXS_PER_DAY) || 0;
export const QUOTA = Object.freeze(perDayOverride > 0
  ? { earlyPerDay: perDayOverride, latePerDay: perDayOverride, earlyDays: 7, burst: Math.max(60, perDayOverride * 2), departsPerDay: 24 }
  : { earlyPerDay: 40, latePerDay: 20, earlyDays: 7, burst: 60, departsPerDay: 24 });
export const GAME_DAY_SECS = 86_400;

/** Sponsored transactions a key gets on game day `day`. */
export const dailyTxs = day => (day < QUOTA.earlyDays ? QUOTA.earlyPerDay : QUOTA.latePerDay);

/** The game day of Clock time `now` for a season that started at `genesisTs` (0 before genesis). */
export const gameDay = (now, genesisTs) => (Number(now) <= Number(genesisTs) ? 0 : Math.floor((Number(now) - Number(genesisTs)) / GAME_DAY_SECS));

/** When game day `day` ends (Clock seconds). */
export const dayEnd = (day, genesisTs) => Number(genesisTs) + (day + 1) * GAME_DAY_SECS;

const ADDRESS = 'addr:', ofAddress = key => key.startsWith(ADDRESS);
/** What a send's record and the log say of who was charged: the citizen's key, or only that it was an address. */
export const chargedTo = key => (String(key).startsWith('citizen:') ? key : 'address');

export class QuotaBook {
  /**
   * `store`: `{state, save()}` (config.mjs createStateStore, or an object
   * in memory); its `state.quota` holds key → {day, left, lamports}, and its
   * `state.quotaSecret` {day, at, secret} what the addresses of that game day
   * are tagged with (`at`: wall clock).
   */
  constructor({ store = { state: {}, save() {} }, now = Date.now } = {}) {
    this.store = store;
    this.now = now;
    this.store.state ??= {};
    this.store.state.quota ??= {};
    if (!isSecret(this.store.state.quotaSecret?.secret)) delete this.store.state.quotaSecret;
    // (an older gateway wrote the addresses themselves down: the newest day's counts go on under tags, and what it wrote is
    //  gone with the next save, whoever makes it)
    const old = Object.entries(this.entries).filter(([k]) => ofAddress(k) && !isTag(k.slice(ADDRESS.length))), day = old.reduce((d, [, e]) => Math.max(d, e.day), 0);
    for (const [k, e] of old) {
      delete this.entries[k];
      if (e.day !== day) continue;
      const key = this.addressKey(k.slice(ADDRESS.length), day);
      this.entries[key] = { ...e, left: Math.min(e.left, this.view(key, day).left) };
    }
    if (old.length) sortKeys(this.entries);
    for (const a of Object.values(this.store.state.relayPending ?? {})) a.quotaKey = chargedTo(a.quotaKey);
  }

  get entries() { return this.store.state.quota; }

  /** The key that the address in `bucket` (guards.mjs `addressBucket`) is charged under on game day `day`. */
  addressKey(bucket, day) {
    this.forgetAddresses(day);
    const s = this.store.state.quotaSecret ??= { day, at: this.now(), secret: newSecret() };
    return `${ADDRESS}${tagOf(s.secret, bucket)}`;
  }

  /** Drops what was counted by address before game day `day`, and the secret with it; without a `day`, what is a day old by the wall clock (nobody has played since: the chain's clock was not read). */
  forgetAddresses(day = -1) {
    const s = this.store.state.quotaSecret;
    if (s && s.day >= day && this.now() - s.at < GAME_DAY_SECS * 1000) return;
    delete this.store.state.quotaSecret;
    for (const k of Object.keys(this.entries)) if (ofAddress(k)) delete this.entries[k];
  }

  /** The key's entry as of `day` (not stored). */
  view(key, day) {
    const e = this.entries[key];
    if (!e) return { day, left: dailyTxs(day), lamports: 0 };
    if (e.day >= day) return { ...e };
    let left = e.left;
    for (let d = e.day + 1; d <= day && left < QUOTA.burst; d++) left = Math.min(QUOTA.burst, left + dailyTxs(d));
    return { day, left, lamports: 0 };
  }

  /** `{left, lamportsLeft, resetsAt}` for GET /f/quota and GET /f/relay. */
  status(key, { day, lamportsCap, genesisTs }) {
    const v = this.view(key, day);
    return { left: v.left, lamportsLeft: String(Math.max(0, Number(lamportsCap) - v.lamports)), resetsAt: dayEnd(day, genesisTs) };
  }

  /** Throws 429 QuotaExceeded {retryAt} unless one more transaction moving `lamports` fits. */
  check(key, { day, lamports = 0, lamportsCap, genesisTs }) {
    const v = this.view(key, day);
    const retryAt = dayEnd(day, genesisTs);
    if (v.left < 1) throw new RouteError(429, 'the sponsored-transaction quota for this game day is used up', 'QuotaExceeded', { retryAt });
    if (lamportsCap !== undefined && v.lamports + Number(lamports) > Number(lamportsCap)) {
      throw new RouteError(429, 'the sponsored-lamport quota for this game day is used up', 'QuotaExceeded', { retryAt });
    }
  }

  /**
   * Spend one transaction and `lamports` of the key's quota (held while a transaction is checked; `refund` gives it back).
   * One that was looked at before midnight counts on the new day when that has begun for this key. When it cannot be saved,
   * this throws and nothing is spent.
   */
  charge(key, { day, lamports = 0 }) {
    const v = this.view(key, day), before = this.entries[key];
    put(this.entries, key, { day: v.day, left: v.left - 1, lamports: v.lamports + Number(lamports) });
    this.prune(v.day);
    try { this.store.save?.(); } catch (e) {
      if (before) put(this.entries, key, before); else delete this.entries[key];
      throw e;
    }
  }

  /**
   * Give back `txs` transactions and `lamports` held by `charge` on `day` (a refused transaction, or the unused part of an
   * allowance). After midnight the transactions carry over as unused ones do, up to the burst; the lamports were the old
   * day's and leave the new day's alone. It counts at once; when it cannot be saved, the next save has it (never a reason to
   * fail: whoever gives back has an answer of its own to give, or a write to come that must succeed before anything leaves).
   */
  refund(key, { day, lamports = 0, txs = 1 }) {
    if (!Object.hasOwn(this.entries, key)) return;   // (`prune` forgot it since: a new day gives this key all it can have)
    const v = this.view(key, day);
    const l = v.day > day ? BigInt(v.lamports) : BigInt(v.lamports) - BigInt(lamports);
    this.entries[key] = { day: v.day, left: Math.min(QUOTA.burst, v.left + txs), lamports: Number(l > 0n ? l : 0n) };
    try { this.store.save?.(); } catch { /* see above */ }
  }

  /**
   * Forget entries whose view equals a missing entry's (`dailyTxs(day)`
   * left, no lamports): forgetting one never changes what its key gets. An
   * idle key refilled to the burst (60) is kept, since a missing entry
   * would give it only the day's 40 (integ-W2 review of W2-D).
   */
  prune(day) {
    this.forgetAddresses(day);
    for (const [k, e] of Object.entries(this.entries)) {
      if (e.day >= day) continue;
      const v = this.view(k, day);
      if (v.left === dailyTxs(day) && v.lamports === 0) delete this.entries[k];
    }
  }
}
