// The bell clock (contract §5.1; web design §6). Rule times come from the
// chain's Clock as the herald last saw it, extrapolated by the local clock
// — never from the local clock alone. Reveal windows are anchored: before
// THE anchor exists there is no countdown, only "waiting for the beacon".
//
// The round and bell arithmetic transcribes permutation-rules
// `frontier::beacon` (first round at or after x) and is pinned by
// web-frontier-clock.test.mjs against clock-vectors-v1.json.
import { windowAt } from './fcodec.mjs';

export const BELL_SECS = 600;
export const BELLS_PER_DAY = 144;

// ------------------------------------------------------------------ beacon arithmetic
/** Scheduled time of drand round r (r ≥ 1; round 0 reads as 1; a period of 0 as 1). */
export const roundTime = (genesis, period, r) => genesis + (Math.max(Number(r), 1) - 1) * Math.max(period, 1);
/** The first round scheduled at or after t (1 at or before genesis). */
export function firstRoundFrom(genesis, period, t) {
  if (t <= genesis) return 1;
  const p = Math.max(period, 1);
  return Math.ceil((t - genesis) / p) + 1;
}
export const bellStart = (genesisTs, b) => genesisTs + BELL_SECS * b;
export const bellEnd = (genesisTs, b) => genesisTs + BELL_SECS * (b + 1);
/** The bell containing t, or null before genesis. */
export const bellAt = (genesisTs, t) => (t < genesisTs ? null : Math.floor((t - genesisTs) / BELL_SECS));
export const dayOf = b => Math.floor(b / BELLS_PER_DAY);
/** The AnchorArchive part of a bell (v1.3: one archive per region and half day). */
export const archivePartOf = b => Math.floor(b / 72);
/** T(b): the round a march arriving at bell b is sealed to. */
export const tlockRound = (drand, genesisTs, b) => firstRoundFrom(drand.genesis, drand.period, bellEnd(genesisTs, b));
export const revealClose = (a, w) => a + w;
/** S(b, r) = first round at or after A + W + Δ. */
export const seedRound = (drand, close, margin) => firstRoundFrom(drand.genesis, drand.period, close + margin);

/**
 * A continuous world is shown only when its chain-derived flag and end bell
 * agree. A missing field or an inconsistent record must not imply that a
 * season can no longer end. War-period rules remain undecided.
 */
/** The program's "no end" turn (u32::MAX); seasonterms.mjs reads it too. */
export const NO_END_BELL = 4294967295;
export const worldContinues = season => Number(season?.endBell) === NO_END_BELL
  && (Number(season?.conquestParams?.continuous ?? 0) === 1 || season?.continuous === true);

/** The clock parameters of a decoded Season (numbers, not BigInts). */
export function seasonClock(season) {
  return {
    genesisTs: Number(season.genesisTs),
    drand: { genesis: Number(season.drandGenesis), period: Number(season.drandPeriod) },
    margin: Number(season.seedMargin),
    window: b => Number(windowAt(season, b)),
    endBell: Number(season.endBell),
    continuous: worldContinues(season),
  };
}

// ------------------------------------------------------------------ the chain clock
/**
 * A herald sample field as a finite number, or null: a finite number, a BigInt, or a non-blank numeric string
 * (as `Number` reads it). Anything else — missing, null, a boolean, an object or array (never coerced, so no
 * valueOf / toString runs), a symbol, or a value that reads as NaN or ±Infinity — is null.
 */
function sampleNumber(v) {
  let x;
  if (typeof v === 'number') x = v;
  else if (typeof v === 'bigint') x = Number(v);
  else if (typeof v === 'string' && v.trim() !== '') x = Number(v);
  else return null;
  return Number.isFinite(x) ? x : null;
}

/** The wall time an accelerated clock's rate is estimated over (ChainClock.observe). */
export const RATE_SPAN_MS = 60_000;
/** How long the chain time may stand (wall ms) before the estimate starts again from the standing sample: an answer
 *  repeated between the herald's reads is shorter; a world paused is longer. */
export const RATE_STAND_MS = 15_000;

/**
 * "Now" on the chain: the herald's latest (slot, unix) sample, advanced by
 * local elapsed time. The rate is **1** unless the clock is `accelerated`
 * (the pinned cluster is `localnet`, whose Clock runs at the stack's
 * scale): only then is the rate estimated, from two samples at least 2 s
 * apart in which the chain time advanced, and never below 1. A herald that
 * lags and catches up, or stops, can therefore neither run a real
 * cluster's clock fast nor freeze it (integ-W2 review of W2-E: revealStep
 * uses this `now`, and must never post before the arrival bell starts).
 * Monotone: it never goes back.
 */
export class ChainClock {
  constructor({ wall = () => Date.now(), accelerated = false } = {}) {
    this.wall = wall;
    this.accelerated = accelerated;
    this.last = null;
    this.prev = null;
    this.rate = 1;
    /** The rate the stack itself declares (`declare`), or null: then it is estimated from two samples. */
    this.declared = null;
    /** Whether the rate of an accelerated clock is known (declared, or estimated once): until then `rate` is 1 as a placeholder. */
    this.rateKnown = !accelerated;
    /** The samples the estimate is taken over (oldest first, at most about RATE_SPAN_MS apart): see `observe`. */
    this.span = [];
    this.floor = -Infinity;
    /** min over samples of (wall − chain) seconds: the freshest sample's offset. */
    this.minOffset = Infinity;
    /** Wall ms at which the herald's chain time last moved forward. */
    this.advancedAt = null;
    /** Whether the world this clock is of was CONFIRMED ended (`halt`): then it stands at the last sample for good. */
    this.halted = false;
  }

  /**
   * The world of this clock has ended, and that was confirmed by the service that ran it (local play only:
   * flocalplay-ended.mjs — a launcher world its launcher no longer runs). From now on `now()` is the chain time of the
   * LAST SAMPLE the herald gave, not a second more: what the local clock added after that sample never happened in a
   * world that was already gone (the loop-play report B5: a world stopped on turn 8 read "Turn 19" and a host "arrived
   * on turn 10"). This is the one place the clock goes back, and it is never undone: later samples are ignored (a
   * world that ended does not go on; another world gets a new clock), and nothing is behind any more.
   * Nothing but a confirmed end calls this: a herald that only lags or cannot be reached keeps the clock running.
   */
  halt() { this.halted = true; if (this.last) this.floor = this.last.unix; }

  /**
   * The chain time the herald itself last reported (the latest sample's, never extrapolated), or null before any
   * sample: what a statement about something that HAS happened is judged by (the away tag's "arrived").
   */
  seen() { return this.last ? this.last.unix : null; }

  /** Mark the clock accelerated (localnet) or not; a real cluster resets the rate to 1. */
  setAccelerated(on) {
    const was = this.accelerated;
    this.accelerated = !!on;
    if (!this.accelerated) { this.rate = 1; this.declared = null; this.rateKnown = true; this.span = []; }
    else if (!was) this.rateKnown = this.declared !== null;
  }

  /**
   * The rate a localnet stack declares for its own Clock: chain seconds per wall second (the sample world's season
   * record carries it as `sample.rate`: UX design 14.5; 0 while that world stands still). Taken ONLY by an
   * accelerated clock, which then no longer waits for a second sample to learn it; a real cluster's rate stays 1
   * whatever a record says. Anything but a finite rate of 0 or more gives the estimate back.
   */
  declare(rate) {
    if (!this.accelerated || typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0) { this.declared = null; return false; }
    this.declared = Math.min(5000, rate);
    this.rateKnown = true;
    this.rate = this.declared;
    return true;
  }

  /**
   * A herald sample: the Clock sysvar's unix time at a slot. A sample whose unix time or slot is not a finite
   * number (a number, a numeric string or a BigInt) is ignored whole: it changes nothing, so one bad record can
   * never leave the clock NaN for every later sample.
   */
  observe(unix, slot) {
    const u = sampleNumber(unix), n = sampleNumber(slot);
    if (u === null || n === null || this.halted) return;
    const s = { unix: u, slot: n, at: this.wall() };
    if (this.last && s.slot < this.last.slot) return; // an older answer arriving late
    // (fix-loop8, LP8-10 / LP6-16: the estimate was taken over the last two samples only. A sample's wall time is when
    // the answer came, not when the herald took it, and the herald answers the same sample again between its reads, so
    // one pair read half or twice the world's pace: at ×60 the join line flipped 「あと約 2 時間」 → 「約 69 分」 → 「約 3
    // 時間」 within a minute, and the turn dial ran with it. It is now taken over the samples of about the last
    // RATE_SPAN_MS (at least 2 s): the same pace for the dial and for every "how long" the page says. A sample that
    // repeats the chain time is not part of it; a chain that stood still for RATE_STAND_MS or more starts it again at
    // its first sample that moves, so a world paused and resumed is not read as slow — as before, a standing herald never drives the rate down.)
    if (this.accelerated && this.declared === null) {
      // (`span` null: the chain stood; the estimate starts again at the first sample that moves — a standing sample's
      //  wall time is not when its chain time was, so it would read the restart as fast)
      if (this.last && s.unix <= this.last.unix) { if (s.at - (this.advancedAt ?? s.at) >= RATE_STAND_MS) this.span = null; }
      else {
        if (this.span === null) this.span = [];
        else if (!this.span.length && this.last) this.span = [this.last];
        this.span.push(s);
        while (this.span.length > 2 && s.at - this.span[1].at >= RATE_SPAN_MS) this.span.shift();
        const a = this.span[0];
        if (a !== s && s.at - a.at >= 2000 && s.unix > a.unix) {
          this.rate = Math.min(5000, Math.max(1, (s.unix - a.unix) / ((s.at - a.at) / 1000)));
          this.rateKnown = true;
        }
      }
    }
    if (!this.last || s.unix > this.last.unix) this.advancedAt = s.at;
    this.minOffset = Math.min(this.minOffset, s.at / 1000 - s.unix);
    this.prev = this.last;
    this.last = s;
  }

  /** Chain seconds now (fractional), or null before any sample. */
  now() {
    if (!this.last) return null;
    if (this.halted) return this.floor;
    const t = this.last.unix + ((this.wall() - this.last.at) / 1000) * this.rate;
    this.floor = Math.max(this.floor, t);
    return this.floor;
  }

  /** Seconds since the last sample (the "as of … N s ago" line). */
  age() { return this.last ? (this.wall() - this.last.at) / 1000 : null; }

  /**
   * How far the herald's latest chain time is behind, in seconds, measured
   * independently of the herald-derived estimate: on a real cluster the
   * local wall clock minus the freshest sample's offset; on an accelerated
   * localnet the wall seconds since the herald's chain time last advanced.
   * null before any sample.
   */
  behind() {
    if (!this.last) return null;
    // (a world confirmed ended is not behind: there is nothing later to read)
    if (this.halted) return 0;
    // (a world that declares it stands still is not behind: nothing is passing there)
    if (this.accelerated && this.declared === 0) return 0;
    if (this.accelerated) return Math.max(0, (this.wall() - this.advancedAt) / 1000);
    return Math.max(0, this.wall() / 1000 - this.minOffset - this.last.unix);
  }

  /** Local clock minus chain clock, seconds (shown when |offset| > 2 s on a real cluster). */
  offset() {
    if (!this.last || this.rate !== 1) return 0;
    return this.wall() / 1000 - this.now();
  }
}

/**
 * The longest a poll may wait, in wall seconds, on a clock that runs fast: a quarter of a turn (600 chain seconds),
 * never under 2 s. Infinity on a real cluster and on a localnet at the real pace: the usual 10 / 30 s stand.
 * (The polls were set for ten-minute turns; a local stack or the sample world turns in seconds.)
 */
export function pollCap(chain) {
  // (a world confirmed ended: nothing passes there, the usual polls stand)
  if (chain?.halted) return Infinity;
  const r = chain?.accelerated ? Number(chain.rate) : 1;
  // (a declared rate of 0: a sample world that stands still and is stepped from outside; it is read every 2 s)
  if (chain?.accelerated && chain.declared === 0) return 2;
  // (fix-loop8, LP8-10: a fast clock whose pace is not known yet is read every 2 s until it is: at the usual 10–30 s
  //  the title said 「10 分ごとにターンが変わり」 at ×60 for the first half minute)
  if (chain?.accelerated && chain.rateKnown === false) return 2;
  return r > 1 ? Math.max(2, 150 / r) : Infinity;
}

// ------------------------------------------------------------------ the bell chip
/** `{bell, secondsLeft, beforeGenesis, ended}` at chain time `now`. */
export function bellChip(clock, now) {
  if (now === null || now === undefined) return { bell: null, secondsLeft: null, beforeGenesis: false, ended: false };
  const b = bellAt(clock.genesisTs, now);
  if (b === null) return { bell: null, secondsLeft: Math.ceil(clock.genesisTs - now), beforeGenesis: true, ended: false };
  return { bell: b, secondsLeft: Math.ceil(bellEnd(clock.genesisTs, b) - now), beforeGenesis: false, ended: !clock.continuous && b >= clock.endBell };
}

// ------------------------------------------------------------------ the bell pipeline (§6.2)
export const PIPELINE = Object.freeze(['open', 'awaitingBeacon', 'revealing', 'awaitingSeed', 'resolving', 'resolved']);

/**
 * The state of bell `b` in one region (and one province, when
 * `resolvedNext` is given) from herald facts:
 *   anchor   {a} — THE BellAnchor's A, or null when absent
 *   archive  {tombstoned, archived, aOff?, seed?} for the region-day, or null
 *   seed     true once a SeedCache of THE anchor exists (or the archive has the seed)
 *   latestRound  the region's BeaconLog round (closes the window at S)
 * Answer: {state, until (chain seconds or null), close, seedRound, archived}.
 * No countdown before THE anchor exists.
 */
export function pipeline(clock, b, { now, anchor = null, archive = null, seed = false, latestRound = 0, resolvedNext = null } = {}) {
  const out = { state: 'open', until: bellEnd(clock.genesisTs, b), close: null, seedRound: null, archived: !!archive?.archived };
  if (resolvedNext !== null && resolvedNext > b) return { ...out, state: 'resolved', until: null };
  if (now < bellEnd(clock.genesisTs, b)) return out;
  let a = anchor?.a ?? null;
  if (a === null && archive?.archived && archive.aOff !== undefined) a = bellEnd(clock.genesisTs, b) + archive.aOff;
  if (a === null) return { ...out, state: archive?.tombstoned ? 'resolving' : 'awaitingBeacon', until: null };
  const close = revealClose(a, clock.window(b));
  const s = seedRound(clock.drand, close, clock.margin);
  const base = { ...out, close, seedRound: s };
  if (now < close && latestRound < s) return { ...base, state: 'revealing', until: close };
  if (!seed && !archive?.seed) return { ...base, state: 'awaitingSeed', until: roundTime(clock.drand.genesis, clock.drand.period, s) };
  return { ...base, state: 'resolving', until: null };
}

/**
 * (live-playtest-1215, owner Q-LPT-7 (a), r0ze 2026-12-15 19:34) TURN TERMS: in the walletless demo's War the numbers a
 * player decides by are said in turns (a build "3 turns", a wait "in 2 turns", the shield "Shielded until the war ends"); the game's clock
 * stays on the turn dial only (`countdown`, unchanged). Off everywhere else — app.mjs asks the page's world: the War of the
 * walletless demo (FS.sample.demo.war).
 */
let turnTerms = () => false;
let warLeft = () => null;
export function setTurnTerms(on) { turnTerms = typeof on === 'function' ? on : () => !!on; }
/**
 * (vln-followups, owner Q-VLN-4 (a)) `left`: a function → the turns the war has left (a whole number ≥ 0), or null when
 * not known; app.mjs reads the page's match (matchturn.mjs warTurnsLeftOf). Anything else: not known.
 */
export function setWarLeft(left) { warLeft = typeof left === 'function' ? left : () => null; }
export const turnTermsOn = () => { try { return turnTerms() === true; } catch { return false; } };
/** Whole turns a length of game time takes (at least 1): what a turn-terms line says. */
export const turnsFor = secs => Math.max(1, Math.ceil(Math.max(0, Number(secs) || 0) / BELL_SECS));
/**
 * (war-per-turn-rates, owner Q-LPT-8 (a), r0ze 2026-12-17 09:27 — slice 2 of Q-LPT-7) A rate the game keeps by the hour
 * (production, upkeep, science), as the War says it: per turn — ÷ 6, a turn being 600 s of the game's clock — to one
 * decimal (Q-PTR-1 ★, goalhud perTurnOf's rule: "+5 an hour" → "+0.8"), or `digits` decimals for a figure small by nature
 * (land upkeep: Q-PTR-2 ★, 3 as its hourly words have). Display only: the economy keeps its hourly numbers.
 */
export const perTurnRate = (perHour, digits = 1) => {
  const v = Number(perHour) || 0, k = 10 ** digits, r = Math.round((Math.abs(v) * BELL_SECS / 3600) * k) / k;
  return v < 0 && r > 0 ? -r : r;
};
/** A rate as the page says it: per turn under turn terms (the War, perTurnRate), else the hourly figure as it is. */
export const rateShown = (perHour, digits = 1) => (turnTermsOn() ? perTurnRate(perHour, digits) : perHour);
/** The turns the war has left (turn terms on and the page knows its match), else null. */
export function warTurnsLeft() {
  if (!turnTermsOn()) return null;
  try { const n = warLeft(); return Number.isInteger(n) && n >= 0 ? n : null; } catch { return null; }
}
/**
 * (vln-followups, owner r0ze 2026-12-16 10:42 Q-VLN-4 (a)) Whether a length of game time, said in turns, is longer than the
 * war has left — "Shielded for 288 turns", "Full in 273 turns" in a 75-turn war. Such a label says words instead of the
 * number (「この戦争では満杯になりません」; the shield: shieldPastWar below); a number that fits inside the war stays a number.
 * False outside turn terms and while the war's length is not known.
 * (goal-countdown-words) `left`: the turns left as a record of the same moment says them (default: the page's own).
 */
export function pastWar(secs, left = warTurnsLeft()) {
  return left !== null && turnsFor(secs) > left;
}
/**
 * (war-shield-label, owner r0ze 2026-12-17 09:27 Q-LPT-9 (a)) Whether a village's shield, `secs` of game time left, is
 * said "Shielded until the war ends" / 「戦争の終わりまで守られています」: in the War, while the war still has turns left and
 * the shield outlasts them (the founding shield is 288 turns, the war 75 — RULE UNCHANGED, words only). A shield that ends
 * inside the war keeps its count; so does every shield once the war is over (time-up: 0 turns left — "until the war
 * ends" would no longer be true) and while the war's length is not read yet. False outside turn terms.
 */
export function shieldPastWar(secs, left = warTurnsLeft()) {
  return turnTermsOn() && !warIsOver() && Number.isInteger(left) && left > 0 && pastWar(secs, left);
}
/**
 * (verify-pr788, D-verify-pr788-1) Whether the War has its result already — "Game Over" on the dial before the 75th turn
 * (a nation won, or the player lost): the war has ended, so the shield is not said "until the war ends" either; its count
 * stays, as after time-up. app.mjs tells it (onboarding.mjs demoEnded); false when not told.
 */
let warOver = () => false;
export function setWarOver(over) { warOver = typeof over === 'function' ? over : () => false; }
const warIsOver = () => { try { return warOver() === true; } catch { return false; } };
/**
 * (shield-after-war, owner r0ze 2026-12-17 12:35 Q-DM1217-2 (a)) Whether the War is over — its result (Game Over before
 * the 75th turn) or time-up (0 turns left). The map's tip and the inspector then say a shield's turns left
 * (「守られています（あと N ターン攻撃されません）」, people/activity.mjs) rather than a turn the war never reached.
 * False outside turn terms. While the war's length is not read yet, only a result makes it true (time-up needs the
 * length; small-fixes-1217, D-verify-pr793-1: this comment said false then, the code has always let a result through).
 * Display only.
 */
export const warEnded = () => turnTermsOn() && (warIsOver() || warTurnsLeft() === 0);
/**
 * (goal-countdown-words, owner r0ze 2026-12-16 12:40 Q-V773-1 (a)) pastWar for a count already in whole turns — a rival's
 * "wins in 9 turns" on the War's goal card (demo/src/goalhud.mjs). `left`: the war's turns left from the same record as
 * the count (the goal record's `war.left`: the page's own clock can run a turn or more behind the record while turns
 * pass fast); without one, the page's. False outside turn terms (the War), for 0, a non-whole number or null.
 */
export const pastWarTurns = (n, left = null) => turnTermsOn() && Number.isInteger(n) && n > 0
  && pastWar(n * BELL_SECS, Number.isInteger(left) && left >= 0 ? left : warTurnsLeft());

/** mm:ss (or h:mm:ss) for a countdown; '0:00' when past. */
export function countdown(secs) {
  const s = Math.max(0, Math.ceil(secs));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
