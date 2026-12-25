//! loud-keeper: what the keeper says about its own money and its own pace.
//!
//! A devnet world's keeper ran out of money and stopped settling turns, and
//! nobody noticed for days: its log had not one line about money (every
//! turn's `reveal-pool-low` alert went to the journal only), the number of
//! writes it could not pay for was a counter behind the API's token, and
//! nothing anywhere said how far the settled turns were behind the clock.
//!
//! This module turns two things the keeper already knows — its wallets'
//! last read balances and every Province's first unsettled turn — into
//!
//! - [`Funding`]: SOL per pool, the writes no wallet could pay for, what is
//!   left to spend, the spending per day and the days left, with a
//!   [`Level`] that warns well before the money is gone;
//! - [`Settling`]: the last settled turn, how many turns are over and not
//!   settled, the worst Province, and the pace per hour;
//!
//! and says them where an operator looks: one log line per turn, a line at
//! once when the level changes, a repeated line while it is critical
//! ([`Health::beat`]); `/v1/status` and `/metrics`; and a small file
//! ([`Health::file`], `keeper.toml` `health_file`) with **no address, key,
//! token or path in it**, which the herald serves in `/h/status`.
//!
//! It only reads and reports: no transfer, no write, no RPC call of its own.

use std::collections::{BTreeMap, VecDeque};
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::{json, Value};

pub use fclient::settling::{Pace, Place, SettleLog, Settling};

use crate::clock::{now as mono, Instant};

const SOL: f64 = 1e9;
/// Seconds of the chain's clock in a day.
const DAY: i64 = 86_400;
/// Turns (bells) in a day.
const TURNS_PER_DAY: u64 = fclient::abi::BELLS_PER_DAY as u64;

/// Below this many days of money the keeper is [`Level::Critical`].
pub const CRITICAL_DAYS: f64 = 1.0;
/// `keeper.toml` `funding_warn_days`: below this many days it is
/// [`Level::Low`].
pub const WARN_DAYS_DEFAULT: u64 = 3;
/// Unpaid writes older than this (chain seconds) mean the money is not
/// coming by itself, whatever the funders hold: top-ups are stuck.
pub const UNPAID_GRACE_SECS: i64 = 300;
/// A critical keeper repeats its warning after this long.
pub const WARN_EVERY: Duration = Duration::from_secs(300);
/// The health file is rewritten at most this often (at once on a change).
pub const FILE_EVERY: Duration = Duration::from_secs(5);

/// Balance samples: one per turn, a day of them.
pub const SAMPLE_EVERY_SECS: i64 = 600;
pub const SAMPLE_WINDOW_SECS: i64 = DAY;
/// The measured spending is used once the samples span this long.
pub const MEASURED_AFTER_SECS: i64 = 2 * 3_600;
/// A sample this much older than the last one comes from another node of the
/// same chain (a balanced RPC answers from nodes some slots apart) and is
/// left out; an older one still is another chain's.
pub const CLOCK_SKEW_SECS: i64 = 3_600;
/// Two samples further apart than this with a restart between them: the
/// keeper was down, and what it spent in that time says nothing.
pub const DOWN_AFTER_SECS: i64 = 3 * SAMPLE_EVERY_SECS;
/// The sum may fall by this much between two samples without a landed write
/// to explain it: fees, and writes that landed but were not seen yet. What
/// fell more was taken out by somebody.
pub const UNSEEN: u64 = 1_000_000_000;
/// The journal cursor the samples persist in.
pub const SAMPLES_CURSOR: &str = "money_samples";

/// Fees a world costs, from a devnet keeper's journal (37–67 provinces,
/// 85 turns): anchors, seed caches and beacon logs per region and turn,
/// and skips per Province and turn. Used only until the keeper has seen
/// two hours of its own spending.
const FEES_PER_REGION_TURN: u64 = 220_000;
const FEES_PER_PROVINCE_TURN: u64 = 22_000;
/// Provinces of the genesis rings (0..=3), for a keeper that has read none.
const GENESIS_PROVINCES: u64 = 37;

/// How the money stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Level {
    Ok,
    /// Fewer than `funding_warn_days` left.
    Low,
    /// Less than [`CRITICAL_DAYS`] left, or the funders cannot fill the
    /// wallets that are below their floor.
    Critical,
    /// Writes are waiting that no wallet can pay for.
    Empty,
}

impl Level {
    pub fn label(self) -> &'static str {
        match self {
            Level::Ok => "ok",
            Level::Low => "low",
            Level::Critical => "critical",
            Level::Empty => "empty",
        }
    }
}

/// One pool's money at the last balance read.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PoolMoney {
    pub wallets: usize,
    /// Wallets that can pay for any write of their pool.
    pub can_pay: usize,
    pub lamports: u64,
    /// What the wallets hold above the reserve no write goes below.
    pub spendable: u64,
    /// What payer care wants to move in: every wallet below the floor, up
    /// to the top-up level.
    pub wants: u64,
    /// What payer care will sweep back: every wallet above the ceiling,
    /// down to the top-up level.
    pub surplus: u64,
    /// The level a top-up fills one wallet to (`None`: the funders).
    pub filled: Option<u64>,
}

/// The keeper's money, by pool.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Money {
    pub reveal: PoolMoney,
    pub delay: PoolMoney,
    pub funders: PoolMoney,
}

impl Money {
    pub fn total(&self) -> u64 {
        self.reveal.lamports + self.delay.lamports + self.funders.lamports
    }

    /// What still pays for turns: the funders' and the delay wallets' money
    /// and what the march wallets hold too much of, less what the march
    /// wallets will still take out of the funders and keep.
    pub fn usable(&self) -> u64 {
        (self.funders.spendable + self.delay.spendable + self.reveal.surplus)
            .saturating_sub(self.reveal.wants)
    }

    /// How much more the wallets below their floor need than the funders
    /// (and the wallets above their ceiling) can give.
    pub fn short_by(&self) -> u64 {
        (self.reveal.wants + self.delay.wants)
            .saturating_sub(self.funders.spendable + self.reveal.surplus + self.delay.surplus)
    }
}

/// One reading of the whole sum.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Sample {
    /// Chain time.
    pub at: i64,
    pub total: u64,
    /// The most rent this process's landed closes can have given back so
    /// far ([`rent_back`]); comparable inside one `run` only.
    pub back: u64,
    /// The most rent its landed writes can have taken so far
    /// ([`rent_taken`]); likewise.
    pub taken: u64,
    /// The process that took it (its first sample's time).
    pub run: i64,
}

impl Sample {
    /// What the sum fell by from `self` to `b` (negative: rose), and
    /// whether the keeper's own writes explain it.
    fn fell(&self, b: &Sample) -> (i128, bool) {
        let fell = self.total as i128 - b.total as i128;
        let (back, taken) = if self.run == b.run {
            (
                b.back.saturating_sub(self.back),
                b.taken.saturating_sub(self.taken),
            )
        } else {
            (0, 0)
        };
        let own = -(back as i128)..=taken.saturating_add(UNSEEN) as i128;
        (fell, own.contains(&fell))
    }
}

/// The samples of the last day.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct MoneyLog {
    samples: VecDeque<Sample>,
}

impl MoneyLog {
    /// Keeps `s` unless the last sample is younger than
    /// [`SAMPLE_EVERY_SECS`]; true when kept (persist then).
    pub fn note(&mut self, s: Sample) -> bool {
        if let Some(l) = self.samples.back() {
            if s.at < l.at - CLOCK_SKEW_SECS {
                self.samples.clear(); // another chain's clock
            } else if s.at < l.at + SAMPLE_EVERY_SECS {
                return false;
            }
        }
        self.samples.push_back(s);
        while self.samples.len() > 2 && self.samples[1].at <= s.at - SAMPLE_WINDOW_SECS {
            self.samples.pop_front();
        }
        true
    }

    /// Lamports spent per day as the balances fell, `None` until the
    /// samples span [`MEASURED_AFTER_SECS`].
    ///
    /// Rent coming back (archived anchors, closed caches) lowers it; money
    /// that others move does not count: a rise larger than the process's own
    /// closes explain is a deposit, a fall larger than its writes explain was
    /// taken out, and that interval is left out. (Counted, 50 SOL taken out
    /// once would make the rest look good for minutes, for a whole day.) So
    /// is the time the keeper was down ([`DOWN_AFTER_SECS`]): counted, a day
    /// with twenty hours of it would make the money look good for six times
    /// as long as it is.
    pub fn per_day(&self) -> Option<u64> {
        let (mut spent, mut secs) = (0i128, 0i64);
        for (a, b) in self.samples.iter().zip(self.samples.iter().skip(1)) {
            let (fell, own) = a.fell(b);
            let down = a.run != b.run && b.at - a.at > DOWN_AFTER_SECS;
            if down || !own {
                continue;
            }
            spent += fell;
            secs += b.at - a.at;
        }
        (secs >= MEASURED_AFTER_SECS)
            .then(|| (spent.max(0) * DAY as i128 / secs as i128).min(u64::MAX as i128) as u64)
    }

    /// What left the wallets between the last two samples, if no write of
    /// the keeper's explains it.
    pub fn taken_out(&self) -> Option<u64> {
        let mut last = self.samples.iter().rev();
        let (b, a) = (last.next()?, last.next()?);
        let (fell, own) = a.fell(b);
        (fell > 0 && !own).then_some(fell as u64)
    }

    /// `at:total:back:taken:run,…` (the journal cursor).
    pub fn encode(&self) -> String {
        self.samples
            .iter()
            .map(|s| format!("{}:{}:{}:{}:{}", s.at, s.total, s.back, s.taken, s.run))
            .collect::<Vec<_>>()
            .join(",")
    }

    /// Reads [`Self::encode`]; anything unreadable gives an empty log.
    pub fn decode(text: &str) -> MoneyLog {
        let one = |x: &str| {
            let mut f = x.split(':');
            let s = Sample {
                at: f.next()?.parse().ok()?,
                total: f.next()?.parse().ok()?,
                back: f.next()?.parse().ok()?,
                taken: f.next()?.parse().ok()?,
                run: f.next()?.parse().ok()?,
            };
            f.next().is_none().then_some(s)
        };
        let samples: Option<VecDeque<Sample>> =
            text.split(',').filter(|x| !x.is_empty()).map(one).collect();
        MoneyLog {
            samples: samples.unwrap_or_default(),
        }
    }

    pub fn len(&self) -> usize {
        self.samples.len()
    }

    pub fn is_empty(&self) -> bool {
        self.samples.is_empty()
    }
}

/// The most rent `n` landed writes of `kind` give back to the keeper's
/// wallets, in account bytes (data + the runtime's 128 each).
fn bytes_back(kind: &str, n: u64) -> u64 {
    use fclient::abi::size;
    let of = |data: usize| data as u64 + fclient::rent::ACCOUNT_STORAGE_OVERHEAD;
    n * match kind {
        // ArchiveAnchors closes at most 8 anchors.
        "archive" => 8 * of(size::BELL_ANCHOR),
        "close-seed" => crate::archive::CLOSE_BATCH as u64 * of(size::SEED_CACHE),
        // CloseClashInputs is the largest of the three closes.
        "close" => of(size::CLASH_INPUTS),
        "settle-transit" | "exp-settle" | "wide-settle-transit" => of(size::ARRIVAL_SLOT),
        _ => 0,
    }
}

/// [`bytes_back`] over `(kind, landed)` counts, in lamports.
pub fn rent_back<'a>(landed: impl Iterator<Item = (&'a str, u64)>, per_byte: u64) -> u64 {
    landed
        .map(|(k, n)| bytes_back(k, n))
        .sum::<u64>()
        .saturating_mul(per_byte)
}

/// The most rent `(kind, landed)` writes can have taken from the keeper's
/// wallets, in lamports ([`crate::front`]).
pub fn rent_taken<'a>(landed: impl Iterator<Item = (&'a str, u64)>, per_byte: u64) -> u64 {
    let of = |data: &usize| *data as u64 + fclient::rent::ACCOUNT_STORAGE_OVERHEAD;
    let one = |kind| -> u64 {
        let sizes = crate::front::creates(kind).unwrap_or(&[]);
        sizes.iter().map(of).sum()
    };
    landed
        .map(|(kind, n)| n * one(kind))
        .sum::<u64>()
        .saturating_mul(per_byte)
}

/// What a world costs until the keeper has measured its own spending:
/// `(per day for good, locked on the way to the steady state)`. For good:
/// the fees, and the anchor archives (rent held until the season is
/// closed). Locked: the anchors and seed caches of the two days before
/// they are archived, whose rent comes back after that.
pub fn estimate(regions: u64, provinces: u64, per_byte: u64) -> (u64, u64) {
    use fclient::abi::size;
    let of = |data: usize| data as u64 + fclient::rent::ACCOUNT_STORAGE_OVERHEAD;
    let provinces = if provinces == 0 {
        GENESIS_PROVINCES
    } else {
        provinces
    };
    let fees =
        TURNS_PER_DAY * (regions * FEES_PER_REGION_TURN + provinces * FEES_PER_PROVINCE_TURN);
    let archives = 2 * regions * of(size::ANCHOR_ARCHIVE) * per_byte;
    let float =
        2 * TURNS_PER_DAY * regions * (of(size::BELL_ANCHOR) + of(size::SEED_CACHE)) * per_byte;
    (fees + archives, float)
}

/// Days `usable` lasts at `per_day`, with `float` more going out evenly
/// over the first two days.
fn days(usable: u64, per_day: u64, float: u64) -> f64 {
    let (u, p, f) = (usable as f64, per_day.max(1) as f64, float as f64);
    let first = p + f / 2.0;
    if u <= 2.0 * first {
        u / first
    } else {
        2.0 + (u - 2.0 * first) / p
    }
}

/// The money as last computed.
#[derive(Clone, Debug, PartialEq)]
pub struct Funding {
    pub level: Level,
    pub money: Money,
    /// Pending writes no wallet could pay for, by kind.
    pub unpaid: BTreeMap<&'static str, usize>,
    /// Chain time since when there have been some.
    pub unpaid_since: Option<i64>,
    pub per_day: u64,
    /// `per_day` is the keeper's own measured spending (else [`estimate`]).
    pub measured: bool,
    /// Rent still to be locked on the way to the steady state (0 once the
    /// spending is measured: it is in it).
    pub float: u64,
    pub days_left: f64,
}

impl Funding {
    pub fn unpaid_total(&self) -> usize {
        self.unpaid.values().sum()
    }

    pub fn json(&self) -> Value {
        let m = &self.money;
        let sol = |l: u64| json!((l as f64 / SOL * 1e6).round() / 1e6);
        json!({
            "level": self.level.label(),
            "unpaid_writes": self.unpaid_total(),
            "unpaid_kinds": self.unpaid,
            "unpaid_since": self.unpaid_since,
            "days_left": round1(self.days_left),
            "sol_per_day": sol(self.per_day),
            "basis": if self.measured { "measured" } else { "estimate" },
            "sol_usable": sol(m.usable()),
            "sol_short": sol(m.short_by()),
            "sol": {
                "funders": sol(m.funders.lamports),
                "delay": sol(m.delay.lamports),
                "reveal": sol(m.reveal.lamports),
            },
            "wallets": {
                "funders": m.funders.wallets,
                "delay": m.delay.wallets, "delay_can_pay": m.delay.can_pay,
                "reveal": m.reveal.wallets, "reveal_can_pay": m.reveal.can_pay,
            },
        })
    }

    /// `--check-funding`'s lines: pool by pool, then what to add.
    pub fn table(&self) -> Vec<String> {
        let m = &self.money;
        let mut v = vec![format!(
            "{:<14}{:>8}{:>9}{:>12}{:>12}{:>12}",
            "wallets", "number", "can pay", "SOL now", "SOL filled", "SOL missing"
        )];
        for (name, p) in [
            ("funders", &m.funders),
            ("turn wallets", &m.delay),
            ("march wallets", &m.reveal),
        ] {
            let filled = p
                .filled
                .map_or("-".to_string(), |f| sol(f * p.wallets as u64));
            v.push(format!(
                "{name:<14}{:>8}{:>9}{:>12}{filled:>12}{:>12}",
                p.wallets,
                p.can_pay,
                sol(p.lamports),
                sol(p.wants)
            ));
        }
        v.push(format!(
            "enough for about {} days at {} SOL a day ({}{}): {}",
            round1(self.days_left),
            sol(self.per_day),
            if self.measured {
                "measured"
            } else {
                "an estimate until the keeper has run for two hours"
            },
            if self.float > 0 {
                format!(
                    ", and {} SOL more locked over the first two days that comes back later",
                    sol(self.float)
                )
            } else {
                String::new()
            },
            self.level.label()
        ));
        for d in [7u64, 30] {
            v.push(format!(
                "for {d} days: {} SOL more into the funders",
                sol(self.to_add(d))
            ));
        }
        v
    }

    /// What to add to the funders so that the money lasts `days` (≥ 2).
    pub fn to_add(&self, days: u64) -> u64 {
        let m = &self.money;
        let have = m.funders.spendable + m.delay.spendable + m.reveal.surplus;
        (m.reveal.wants + self.per_day.saturating_mul(days) + self.float).saturating_sub(have)
    }

    /// `money critical: about 0.4 days left …`
    pub fn words(&self, now: i64) -> String {
        let m = &self.money;
        let mut s = format!(
            "money {}: about {} days left at {} SOL a day ({}); SOL: funders {}, turn wallets {} ({} of {} can pay), march wallets {} ({} of {} can pay)",
            self.level.label(),
            round1(self.days_left),
            sol(self.per_day),
            if self.measured { "measured" } else { "estimate" },
            sol(m.funders.lamports),
            sol(m.delay.lamports), m.delay.can_pay, m.delay.wallets,
            sol(m.reveal.lamports), m.reveal.can_pay, m.reveal.wallets,
        );
        if self.unpaid_total() > 0 {
            let kinds: Vec<String> = self
                .unpaid
                .iter()
                .map(|(k, n)| format!("{k} {n}"))
                .collect();
            s.push_str(&format!(
                "; UNPAID: {} writes no wallet could pay for ({}), for {} min",
                self.unpaid_total(),
                kinds.join(", "),
                (now - self.unpaid_since.unwrap_or(now)).max(0) / 60,
            ));
        }
        if m.short_by() > 0 {
            s.push_str(&format!(
                "; the wallets below their floor need {} SOL and the funders are {} SOL short",
                sol(m.reveal.wants + m.delay.wants),
                sol(m.short_by()),
            ));
        }
        s
    }
}

fn round1(x: f64) -> f64 {
    (x.min(9_999.0) * 10.0).round() / 10.0
}

/// Lamports as SOL with three decimals.
pub fn sol(lamports: u64) -> String {
    format!("{:.3}", lamports as f64 / SOL)
}

/// What the keeper last read of the world. It stays in [`Health::world`]
/// between beats, so a care step beside a chain read of many minutes (a
/// first tick re-reading the history) can beat too.
#[derive(Clone, Debug, Default)]
pub struct World {
    /// The Season's genesis (`None`: not read yet).
    pub genesis: Option<i64>,
    /// The turn the season ends at (`None`: it has no end).
    pub end: Option<u32>,
    /// Regions this keeper posts beacons for.
    pub regions: u64,
    /// The cluster's rent, lamports per byte.
    pub per_byte: u64,
    /// Every Province with a turn cursor: its first unsettled turn.
    pub provinces: Vec<(Place, u32)>,
}

impl World {
    pub fn turn(&self, now: i64) -> Option<u32> {
        self.genesis.and_then(|g| fclient::clock::bell_at(g, now))
    }

    /// Days until the season ends (`None`: it has no end).
    fn days_to_end(&self, now: i64) -> Option<f64> {
        let end = self.genesis? + i64::from(self.end?) * fclient::abi::BELL_SECS;
        Some((end - now).max(0) as f64 / DAY as f64)
    }
}

/// [`Settling`] in the status and the health file.
pub fn settling_json(s: &Settling) -> Value {
    json!({
        "state": s.pace.label(),
        "turn": s.turn,
        "settled_through": s.through(),
        "lag_turns": s.lag(),
        "provinces": s.provinces,
        "late_provinces": s.late,
        "worst": {
            "province": s.worst.0.to_string(),
            "settled_through": i64::from(s.worst.1) - 1,
        },
        "turns_per_hour": s.per_hour.map(round1),
    })
}

/// What one beat is computed from, besides [`World`].
pub struct Reading<'a> {
    /// Chain time.
    pub now: i64,
    pub money: Money,
    /// Whether `money` was just read from the chain (a sample may be kept).
    pub fresh: bool,
    pub unpaid: BTreeMap<&'static str, usize>,
    /// Landed writes by kind (the engine's counters).
    pub landed: Vec<(&'a str, u64)>,
}

/// The keeper's self-report (see the module docs).
pub struct Health {
    pub warn_days: u64,
    /// Where the health file goes (`None`: nowhere).
    pub file: Option<PathBuf>,
    pub world: World,
    pub money_log: MoneyLog,
    settle_log: SettleLog,
    pub funding: Option<Funding>,
    pub settling: Option<Settling>,
    /// The last lines said (the log is stderr; this is for tests).
    pub lines: VecDeque<String>,
    /// The first beat's chain time.
    run: Option<i64>,
    /// The chain's time as last read, and when that was.
    clock: Option<(i64, Instant)>,
    said_level: Option<Level>,
    said_pace: Option<Pace>,
    said_turn: Option<u32>,
    /// The last line named unpaid writes.
    said_unpaid: bool,
    warned: Option<Instant>,
    filed: Option<Instant>,
    /// Why the file could not be written (said once).
    pub file_error: Option<String>,
}

impl Health {
    pub fn new(warn_days: u64) -> Health {
        Health {
            warn_days,
            file: None,
            world: World::default(),
            money_log: MoneyLog::default(),
            settle_log: SettleLog::default(),
            funding: None,
            settling: None,
            lines: VecDeque::new(),
            run: None,
            clock: None,
            said_level: None,
            said_pace: None,
            said_turn: None,
            said_unpaid: false,
            warned: None,
            filed: None,
            file_error: None,
        }
    }

    /// The chain's time, just read. Only a read sets it: a beat at the end
    /// of a tick of an hour must not go back to the tick's beginning.
    pub fn saw_clock(&mut self, now: i64) {
        self.clock = Some((now, mono()));
    }

    /// The chain's time by the last read plus the time since (no RPC call).
    pub fn now(&self) -> Option<i64> {
        self.clock
            .map(|(at, since)| at + since.elapsed().as_secs() as i64)
    }

    /// The keeper's parts → one beat, at [`Self::now`].
    pub fn beat_from<K: crate::pools::PayerKey>(
        &mut self,
        fresh: bool,
        engine: &crate::engine::Engine,
        payers: &crate::pools::Payers<K>,
        journal: Option<&crate::journal::Journal>,
    ) {
        let Some(now) = self.now() else {
            return;
        };
        let kept = self.beat(Reading {
            now,
            money: payers.money(&engine.wallet_needs()),
            fresh,
            unpaid: engine.unpaid(),
            landed: engine
                .stats
                .iter()
                .map(|(k, s)| (k.as_str(), s.landed))
                .collect(),
        });
        if let (true, Some(j)) = (kept, journal) {
            // A failed write costs the next process its measured spending,
            // nothing else.
            let _ = j.set_cursor(SAMPLES_CURSOR, &self.money_log.encode());
        }
    }

    /// Computes the money and the pace, says what is new and writes the
    /// file. True when a balance sample was kept (the caller persists
    /// [`MoneyLog::encode`]).
    pub fn beat(&mut self, r: Reading<'_>) -> bool {
        let run = *self.run.get_or_insert(r.now);
        let kept = r.fresh
            && self.money_log.note(Sample {
                at: r.now,
                total: r.money.total(),
                back: rent_back(r.landed.iter().copied(), self.world.per_byte),
                taken: rent_taken(r.landed.iter().copied(), self.world.per_byte),
                run,
            });
        if let (true, Some(out)) = (kept, self.money_log.taken_out()) {
            self.say(format!(
                "WARNING: {} SOL left the keeper's wallets since the last reading, and none of its writes explains it (if you did not take it out, somebody else has the keys)",
                sol(out)
            ));
        }
        let turn = self.world.turn(r.now);
        let funding = self.funding_of(&r);
        if let Some(t) = turn {
            self.settle_log.note(r.now, &self.world.provinces);
            let s = self
                .settle_log
                .settling(r.now, t, self.world.end, &self.world.provinces);
            self.settling = s.or(self.settling.take());
        }
        self.say_what_is_new(r.now, &funding);
        self.funding = Some(funding);
        self.write_file(r.now);
        kept
    }

    fn funding_of(&self, r: &Reading<'_>) -> Funding {
        let unpaid_total: usize = r.unpaid.values().sum();
        let unpaid_since = (unpaid_total > 0).then(|| {
            self.funding
                .as_ref()
                .and_then(|x| x.unpaid_since)
                .unwrap_or(r.now)
        });
        let measured = self.money_log.per_day();
        let w = &self.world;
        let (est, float) = estimate(w.regions, w.provinces.len() as u64, w.per_byte);
        let (per_day, float) = match measured {
            Some(p) => (p, 0),
            None => (est, float),
        };
        let days_left = days(r.money.usable(), per_day, float);
        let short = r.money.short_by() > 0;
        let stuck = unpaid_since.is_some_and(|s| r.now - s >= UNPAID_GRACE_SECS);
        // Money that lasts to the season's end is enough.
        let to_end = w.days_to_end(r.now).unwrap_or(f64::INFINITY);
        let level = if unpaid_total > 0 && (short || stuck) {
            Level::Empty
        } else if short || days_left < CRITICAL_DAYS.min(to_end) {
            Level::Critical
        } else if days_left < (self.warn_days as f64).min(to_end + 1.0) {
            Level::Low
        } else {
            Level::Ok
        };
        Funding {
            level,
            money: r.money,
            unpaid: r.unpaid.clone(),
            unpaid_since,
            per_day,
            measured: measured.is_some(),
            float,
            days_left,
        }
    }

    fn say_what_is_new(&mut self, now: i64, funding: &Funding) {
        let settling = self.settling.as_ref();
        let pace = settling.map_or(Pace::Ok, |s| s.pace);
        let turn = settling.map(|s| s.turn);
        let warn_again = funding.level >= Level::Critical
            && self.warned.is_none_or(|t| t.elapsed() >= WARN_EVERY);
        // (money comes before the writes that wait for it go out)
        let unpaid = funding.unpaid_total() > 0;
        let paid_again = self.said_unpaid && !unpaid;
        if self.said_level == Some(funding.level)
            && self.said_pace.unwrap_or(Pace::Ok) == pace
            && self.said_turn == turn
            && !warn_again
            && !paid_again
        {
            return;
        }
        let late = settling.is_some_and(|s| s.late > 0);
        let mut s = String::new();
        if funding.level >= Level::Low || pace != Pace::Ok || late {
            s.push_str("WARNING: ");
        }
        if let Some(x) = settling {
            s.push_str(&x.words());
            s.push_str(" | ");
        }
        s.push_str(&funding.words(now));
        self.say(s);
        self.said_level = Some(funding.level);
        self.said_pace = Some(pace);
        self.said_turn = turn;
        self.said_unpaid = unpaid;
        if funding.level >= Level::Critical {
            self.warned = Some(mono());
        }
        self.filed = None; // the file follows a change at once
    }

    /// One log line (stderr), also kept in [`Self::lines`].
    pub fn say(&mut self, line: String) {
        eprintln!("frontier-keeper: {line}");
        if self.lines.len() >= 64 {
            self.lines.pop_front();
        }
        self.lines.push_back(line);
    }

    /// The file's JSON: numbers and words only, no address, key or path.
    pub fn json(&self, now: i64) -> Value {
        json!({
            "v": 1,
            "at": now,
            "turn": self.world.turn(now),
            "funding": self.funding.as_ref().map(Funding::json),
            "settling": self.settling.as_ref().map(settling_json),
        })
    }

    fn write_file(&mut self, now: i64) {
        let Some(path) = self.file.clone() else {
            return;
        };
        if self.filed.is_some_and(|t| t.elapsed() < FILE_EVERY) {
            return;
        }
        self.filed = Some(mono());
        match put_file(&path, &self.json(now)) {
            Ok(()) => self.file_error = None,
            Err(e) => {
                if self.file_error.is_none() {
                    self.say(format!("WARNING: the health file cannot be written: {e}"));
                }
                self.file_error = Some(e);
            }
        }
    }
}

/// Writes `v` beside `path` and renames it over: a reader never sees half.
/// The herald that serves it may run as another user, and a service often
/// writes private files (`UMask=0077`): this one is for everybody.
fn put_file(path: &Path, v: &Value) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".new");
    let tmp = PathBuf::from(tmp);
    std::fs::write(&tmp, format!("{v}\n"))
        .and_then(|()| std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o644)))
        .and_then(|()| std::fs::rename(&tmp, path))
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    //! Numbers only: no key, no chain, no file outside the temp directory
    //! (the `fkc_` prefix: PR CI's key-free filter, `tests/key_free_send_pass.rs`).
    use super::*;

    const S: u64 = 1_000_000_000;

    fn log(points: &[(i64, u64, u64, i64)]) -> MoneyLog {
        let mut l = MoneyLog::default();
        for &(at, total, back, run) in points {
            assert!(l.note(Sample {
                at,
                total,
                back,
                taken: 0,
                run
            }));
        }
        l
    }

    #[test]
    fn fkc_health_spending_is_what_the_balances_fell_by() {
        // 0.1 SOL every 10 minutes for 3 hours = 14.4 SOL a day.
        let pts: Vec<_> = (0..=18)
            .map(|i| (i * 600, 10 * S - i as u64 * S / 10, 0, 0))
            .collect();
        assert_eq!(log(&pts).per_day(), Some(144 * S / 10));
        // Two hours must have been seen.
        assert_eq!(log(&pts[..12]).per_day(), None);
        assert!(log(&pts[..13]).per_day().is_some());
    }

    #[test]
    fn fkc_health_a_deposit_does_not_hide_the_spending_and_returned_rent_lowers_it() {
        // Falls 0.1 per step; 5 SOL arrive at step 6; no close landed.
        let mut total = 10 * S;
        let mut pts = vec![];
        for i in 0..=18i64 {
            pts.push((i * 600, total, 0, 0));
            total -= S / 10;
            if i == 6 {
                total += 5 * S;
            }
        }
        assert_eq!(log(&pts).per_day(), Some(144 * S / 10));
        // Steps up and down by the same 0.1 SOL with the closes to explain
        // the rises: nothing is spent on balance.
        let pts: Vec<_> = (0..=36i64)
            .map(|i| {
                (
                    i * 600,
                    10 * S - (i as u64 % 2) * S / 10,
                    i as u64 * S / 10,
                    0,
                )
            })
            .collect();
        assert_eq!(log(&pts).per_day(), Some(0));
        // The same rises without a close to explain them are deposits (the
        // other half of the six hours still spans enough to measure).
        let pts: Vec<_> = pts.iter().map(|p| (p.0, p.1, 0, 0)).collect();
        assert_eq!(log(&pts).per_day(), Some(144 * S / 10));
    }

    /// Money somebody takes out is not spent. The owner moves 50 SOL out of
    /// the funders: the keeper says so once, and goes on saying how long the
    /// rest lasts at what it really spends.
    #[test]
    fn fkc_reserve_money_taken_out_is_not_money_spent() {
        let per_byte = 2_575;
        // An hour's anchors, seed caches and one archive, and a catch-up's.
        let hour = [("anchor-multi", 18), ("seed", 96), ("archive", 1)];
        let one = rent_taken(hour.into_iter(), per_byte);
        assert!((S / 10..S / 3).contains(&one), "{one}");
        assert_eq!(
            rent_taken([("skip", 500), ("payer-care", 48)].into_iter(), per_byte),
            0
        );
        let mut l = MoneyLog::default();
        let mut total = 200 * S;
        for i in 0..=30i64 {
            let run = i64::from(i >= 25) * 25 * 600;
            l.note(Sample {
                at: i * 600,
                total,
                back: 0,
                taken: i as u64 * one,
                run,
            });
            // (the second time the keeper is started again in between)
            assert_eq!(
                l.taken_out(),
                [None, Some(50 * S + S / 10)][usize::from(i == 10 || i == 25)]
            );
            total -= S / 10 + if i == 9 || i == 24 { 50 * S } else { 0 };
        }
        assert_eq!(l.per_day(), Some(144 * S / 10));
        // What its own writes explain is spent, however much it is.
        let pts = |taken: u64| {
            let mut l = MoneyLog::default();
            for i in 0..=18i64 {
                let (n, run) = (i as u64, 0);
                l.note(Sample {
                    at: i * 600,
                    total: 100 * S - n * 3 * S,
                    back: 0,
                    taken: n * taken,
                    run,
                });
            }
            (l.per_day(), l.taken_out())
        };
        assert_eq!(pts(2 * S), (Some(432 * S), None));
        assert_eq!(pts(S), (None, Some(3 * S)));
    }

    #[test]
    fn fkc_health_samples_keep_a_day_and_survive_a_restart() {
        let mut l = MoneyLog::default();
        for i in 0..400i64 {
            l.note(Sample {
                at: i * 600,
                total: 100 * S,
                back: 0,
                taken: 0,
                run: 0,
            });
            assert!(!l.note(Sample {
                at: i * 600 + 599,
                total: 1,
                back: 0,
                taken: 0,
                run: 0
            }));
        }
        assert_eq!(l.len(), 145, "a day of 10-minute samples");
        assert_eq!(MoneyLog::decode(&l.encode()), l);
        assert!(MoneyLog::decode("").is_empty());
        assert!(MoneyLog::decode("1:2:3:4").is_empty());
        assert!(MoneyLog::decode("1:2:3:4:5:6").is_empty());
        assert!(MoneyLog::decode("no").is_empty());
        // A clock that went back is another chain: start over.
        assert!(l.note(Sample {
            at: 5,
            total: 1,
            back: 0,
            taken: 0,
            run: 5
        }));
        assert_eq!(l.len(), 1);
    }

    /// Three hours of work, twenty hours down, a restart: the days the
    /// money lasts come from the hours the keeper worked.
    #[test]
    fn fkc_health_time_the_keeper_was_down_is_not_time_it_spent_little() {
        let work = |from: i64, total: u64, run: i64| -> Vec<(i64, u64, u64, i64)> {
            (0..=18)
                .map(|i| (from + i * 600, total - i as u64 * S / 10, 0, run))
                .collect()
        };
        let mut pts = work(0, 10 * S, 0);
        let back = 18 * 600 + 20 * 3_600;
        pts.push((back, 10 * S - 18 * S / 10, 0, back));
        assert_eq!(log(&pts).per_day(), Some(144 * S / 10));
        // A restart of a few minutes hides nothing: its spending counts.
        let mut pts = work(0, 10 * S, 0);
        pts.extend(work(19 * 600, 10 * S - 19 * S / 10, 19 * 600));
        assert_eq!(log(&pts).per_day(), Some(144 * S / 10));
    }

    /// The next balance read answered by a node a second behind the last.
    #[test]
    fn fkc_health_a_node_a_little_behind_does_not_wipe_the_samples() {
        let pts: Vec<_> = (0..=18)
            .map(|i| (i * 600, 10 * S - i as u64 * S / 10, 0, 0))
            .collect();
        let mut l = log(&pts);
        let had = l.clone();
        for behind in [1, 60, CLOCK_SKEW_SECS] {
            assert!(!l.note(Sample {
                at: 18 * 600 - behind,
                total: 8 * S,
                back: 0,
                taken: 0,
                run: 7
            }));
        }
        assert_eq!(l, had);
        assert_eq!(l.per_day(), Some(144 * S / 10));
    }

    #[test]
    fn fkc_health_days_left_count_the_rent_a_young_world_still_locks() {
        // 2 SOL a day for good and 6 more over the first two days.
        assert_eq!(days(5 * S, 2 * S, 6 * S), 1.0);
        assert_eq!(days(10 * S, 2 * S, 6 * S), 2.0);
        assert_eq!(days(14 * S, 2 * S, 6 * S), 4.0);
        assert_eq!(days(10 * S, 2 * S, 0), 5.0);
        assert_eq!(days(0, 0, 0), 0.0);
    }

    /// `floor` 0: the funders.
    fn pool(wallets: usize, each: u64, floor: u64, reserve: u64) -> PoolMoney {
        let levels = (floor > 0).then_some((floor, 2 * floor));
        let need = reserve + fclient::fees::LAMPORTS_PER_SIGNATURE;
        crate::pools::pool_money(&vec![each; wallets], levels, reserve, need)
    }

    fn facts(money: Money, now: i64) -> Reading<'static> {
        Reading {
            now,
            money,
            fresh: true,
            unpaid: BTreeMap::new(),
            landed: vec![],
        }
    }

    /// A keeper of all 16 regions in a season without an end, genesis 0.
    fn health() -> Health {
        let mut h = Health::new(WARN_DAYS_DEFAULT);
        h.world = World {
            genesis: Some(0),
            end: None,
            regions: 16,
            per_byte: 2_575,
            provinces: vec![],
        };
        h
    }

    /// The wallets' floors ask for more than the funders hold: critical
    /// before the first turn.
    #[test]
    fn fkc_health_a_world_whose_floors_ask_for_more_than_it_has_is_critical_at_once() {
        let spare = 31_861_760 + 329_600;
        let money = Money {
            reveal: pool(150, 0, 36_000_000, spare),
            delay: pool(32, 0, 50_000_000, spare),
            funders: pool(4, 2_500_000_000, 0, spare),
        };
        assert_eq!(money.reveal.wants, 150 * 54_000_000);
        assert_eq!(money.delay.wants, 32 * 75_000_000);
        assert!(money.short_by() > 0);
        let mut h = health();
        h.beat(facts(money, 0));
        let f = h.funding.as_ref().unwrap();
        assert_eq!(f.level, Level::Critical);
        assert!(f.days_left < 1.0, "{}", f.days_left);
        assert!(!f.measured);
        let line = h.lines.back().unwrap();
        assert!(line.starts_with("WARNING: money critical:"), "{line}");
        assert!(line.contains("SOL short"), "{line}");
    }

    #[test]
    fn fkc_health_levels_warn_well_before_the_money_is_gone() {
        let reserve = 329_600;
        let (per_day, float) = estimate(16, 0, 2_575);
        // What the first two days take, then days more at the steady cost.
        let two_days = 2 * per_day + float;
        for (days_more, want) in [(9.0, Level::Ok), (0.5, Level::Low)] {
            let usable = two_days + (days_more * per_day as f64) as u64;
            let money = Money {
                reveal: pool(150, 6_000_000, 4_000_000, reserve),
                delay: pool(32, 75_000_000, 50_000_000, reserve),
                funders: pool(
                    4,
                    (usable - 32 * (75_000_000 - reserve)) / 4 + reserve,
                    0,
                    reserve,
                ),
            };
            assert!(money.usable().abs_diff(usable) < 8, "{money:?}");
            let mut h = health();
            h.beat(facts(money, 0));
            assert_eq!(h.funding.as_ref().unwrap().level, want);
        }
        // Nothing left in the funders, the turn wallets still full.
        let money = Money {
            reveal: pool(150, 6_000_000, 4_000_000, reserve),
            delay: pool(32, 75_000_000, 50_000_000, reserve),
            funders: pool(4, reserve, 0, reserve),
        };
        let mut h = health();
        h.beat(facts(money, 0));
        assert_eq!(h.funding.as_ref().unwrap().level, Level::Critical);
    }

    #[test]
    fn fkc_health_unpaid_writes_are_empty_when_no_top_up_can_come_or_none_came() {
        let reserve = 329_600;
        let drained = |funder: u64| Money {
            reveal: pool(150, 6_000_000, 4_000_000, reserve),
            delay: pool(32, reserve, 50_000_000, reserve),
            funders: pool(4, funder, 0, reserve),
        };
        let unpaid = BTreeMap::from([("skip", 3usize), ("seed", 2)]);
        // The funders are empty too: at once.
        let mut h = health();
        let mut f = facts(drained(reserve), 0);
        f.unpaid = unpaid.clone();
        h.beat(f);
        assert_eq!(h.funding.as_ref().unwrap().level, Level::Empty);
        let line = h.lines.back().unwrap();
        assert!(
            line.contains("UNPAID: 5 writes no wallet could pay for (seed 2, skip 3)"),
            "{line}"
        );
        // Rich funders: the top-up is on its way; five minutes later it is
        // stuck.
        let mut h = health();
        for (at, want) in [(0, Level::Ok), (299, Level::Ok), (300, Level::Empty)] {
            let mut f = facts(drained(100 * S), at);
            f.unpaid = unpaid.clone();
            h.beat(f);
            assert_eq!(h.funding.as_ref().unwrap().level, want, "at {at}");
        }
        // Paid again: the age starts over.
        h.beat(facts(drained(100 * S), 301));
        assert_eq!(h.funding.as_ref().unwrap().level, Level::Ok);
        assert_eq!(h.funding.as_ref().unwrap().unpaid_since, None);
        // The money comes a moment before the writes go out: the log's last
        // word is not UNPAID.
        let mut h = health();
        for (at, funder, waiting) in [
            (0, reserve, true),
            (60, 100 * S, true),
            (61, 100 * S, false),
            (62, 100 * S, false),
        ] {
            let mut f = facts(drained(funder), at);
            if waiting {
                f.unpaid = unpaid.clone();
            }
            h.beat(f);
        }
        let named: Vec<bool> = h.lines.iter().map(|l| l.contains("UNPAID")).collect();
        assert_eq!(named, [true, true, false], "{:?}", h.lines);
    }

    fn provinces(rn: &[u32]) -> Vec<(Place, u32)> {
        let at = |i: usize| Place {
            wide: false,
            p: i as i64,
            q: 0,
        };
        rn.iter().enumerate().map(|(i, &r)| (at(i), r)).collect()
    }

    #[test]
    fn fkc_health_one_line_a_turn_and_one_at_every_change() {
        let reserve = 329_600;
        let money = Money {
            reveal: pool(150, 6_000_000, 4_000_000, reserve),
            delay: pool(32, 75_000_000, 50_000_000, reserve),
            funders: pool(4, 100 * S, 0, reserve),
        };
        let mut h = health();
        h.world.provinces = provinces(&[9, 9, 9]);
        h.beat(facts(money, 6_000));
        h.beat(facts(money, 6_100));
        assert_eq!(h.lines.len(), 1, "{:?}", h.lines);
        assert!(h.lines[0]
            .starts_with("turn 10: settled through 8, lag 1, 3 provinces | money ok: about"));
        h.world.provinces = provinces(&[10, 10, 10]);
        h.beat(facts(money, 6_600));
        assert_eq!(h.lines.len(), 2);
        // The funders are emptied in the middle of a turn: said at once.
        let mut f = facts(money, 6_700);
        f.money.funders = pool(4, reserve, 0, reserve);
        h.beat(f);
        assert_eq!(h.lines.len(), 3);
        assert!(h.lines[2].starts_with("WARNING: "), "{}", h.lines[2]);
        // One Province left behind marks the line, whatever the money.
        h.world.provinces = provinces(&[14, 14, 10]);
        h.beat(facts(money, 9_000));
        assert!(h.lines[3].starts_with("WARNING: turn 15:"), "{:?}", h.lines);
        assert!(
            h.lines[3].contains("(1 late, the last (2,0) through 9)"),
            "{:?}",
            h.lines
        );
    }

    /// Money that lasts to the season's end is enough, whatever the days.
    #[test]
    fn fkc_health_the_seasons_end_counts() {
        let reserve = 329_600;
        let money = Money {
            reveal: pool(150, 6_000_000, 4_000_000, reserve),
            delay: pool(32, 75_000_000, 50_000_000, reserve),
            funders: pool(4, S, 0, reserve),
        };
        let mut h = health();
        h.beat(facts(money, 0));
        let f = h.funding.clone().unwrap();
        assert!((1.0..2.0).contains(&f.days_left), "{}", f.days_left);
        assert_eq!(f.level, Level::Low);
        for (end_day, want) in [(0.2, Level::Ok), (1.0, Level::Low), (30.0, Level::Low)] {
            h.world.end = Some((end_day * 144.0) as u32);
            h.beat(facts(money, 1));
            assert_eq!(h.funding.as_ref().unwrap().level, want, "end {end_day}");
        }
    }

    /// The herald reads it as another user, whatever the keeper's umask is.
    #[test]
    fn fkc_health_another_user_can_read_the_file() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("keeper-health-mode-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("h.json");
        // What a strict umask leaves (the umask itself is the whole process's).
        let new = dir.join("h.json.new");
        std::fs::write(&new, "").unwrap();
        std::fs::set_permissions(&new, std::fs::Permissions::from_mode(0o600)).unwrap();
        put_file(&path, &json!({"v": 1})).unwrap();
        let mode = std::fs::metadata(&path).unwrap().permissions().mode();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(mode & 0o777, 0o644);
    }

    #[test]
    fn fkc_health_the_file_is_whole_and_names_no_wallet() {
        let dir = std::env::temp_dir().join(format!("keeper-health-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("h.json");
        let mut h = health();
        h.file = Some(path.clone());
        let reserve = 329_600;
        let money = Money {
            reveal: pool(150, 6_000_000, 4_000_000, reserve),
            delay: pool(32, 75_000_000, 50_000_000, reserve),
            funders: pool(4, S, 0, reserve),
        };
        h.world.provinces = provinces(&[9, 9, 7]);
        h.beat(facts(money, 6_000));
        let v: Value = serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
        // Exactly this (the herald's tests read the same file): numbers and
        // words, nothing that names a wallet, a key or a path.
        let want: Value =
            serde_json::from_slice(include_bytes!("../../../fixtures/keeper-health.json")).unwrap();
        assert_eq!(v, want);
        assert!(!dir.join("h.json.new").exists());
        // A place it cannot write is said once and stops nothing.
        h.file = Some(dir.join("absent/h.json"));
        h.filed = None;
        let n = h.lines.len();
        h.beat(facts(money, 6_001));
        h.filed = None;
        h.beat(facts(money, 6_002));
        assert_eq!(
            h.lines
                .iter()
                .skip(n)
                .filter(|l| l.contains("health file"))
                .count(),
            1
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
