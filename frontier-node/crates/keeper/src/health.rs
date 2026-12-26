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
//! - why nothing goes out ([`Health::trouble`]), and the marches that were
//!   not revealed in time or that the program refused ([`Lost`]);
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

use crate::beacon::SCAN_BELLS;
use crate::clock::{now as mono, Instant};
use crate::engine::{Stuck, PAYER_CARE_KIND};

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
/// Unless transfers between the keeper's own wallets land: then these are being
/// filled. Which of them can pay again is known when their balances are read,
/// after the last of the transfers and up to a pass later (seven minutes in a
/// catch-up on a public node).
const FILLED_FOR: i64 = 600;
/// All that takes minutes. A write that waits for longer is stuck, whatever
/// lands.
const FILLING_AT_MOST: i64 = 1_800;
/// A critical keeper repeats its warning after this long.
pub const WARN_EVERY: Duration = Duration::from_secs(300);
/// Nothing was sent, or no pass ended well, in so many tries over this long:
/// said. (After a failed send a quiet world may have nothing else to send for
/// minutes.)
pub const STUCK_AFTER: Duration = Duration::from_secs(60);
const STUCK_TIMES: u64 = 3;
/// Marches that can have no Reveal are said from this many on.
pub const REFUSED_FEW: usize = 3;
/// One counts for this long (chain seconds), and longer while no march has
/// been revealed since: in a quiet world a keeper that does not fit the program
/// is refused only now and then.
const REFUSED_FOR: i64 = 3_600;
/// The writes that reveal a march (within the rings; between them and the wide
/// world).
const REVEALS: [&str; 2] = ["reveal", "exp-reveal"];
/// The journal cursor for [`Health::judged_to`].
pub const JUDGED_CURSOR: &str = "marches_judged";
/// The health file is rewritten at most this often (at once on a change).
pub const FILE_EVERY: Duration = Duration::from_secs(5);

/// Balance samples: one per turn, a day's worth of them (a keeper that stood
/// still for days still knows what its turns cost).
pub const SAMPLE_EVERY_SECS: i64 = 600;
pub const SAMPLES: usize = (DAY / SAMPLE_EVERY_SECS) as usize + 1;
/// The measured spending is used once the samples span this many settled
/// turns (two hours at the clock's pace).
pub const MEASURED_AFTER_TURNS: u64 = 12;
/// A sample this much older than the last one comes from another node of the
/// same chain (a balanced RPC answers from nodes some slots apart) and is
/// left out; an older one still is another chain's.
pub const CLOCK_SKEW_SECS: i64 = 3_600;
/// The sum may fall by this much between two samples without a landed write
/// to explain it: fees, and writes that landed but were not seen yet. What
/// fell more was taken out by somebody.
pub const UNSEEN: u64 = 1_000_000_000;
/// The same across a restart, where nobody counted the writes between the
/// last sample of one process and the first of the next (a catch-up takes
/// about 1.3 SOL an hour).
pub const UNCOUNTED: u64 = 5_000_000_000;
/// The journal cursor the samples persist in.
pub const SAMPLES_CURSOR: &str = "money_samples";

/// Fees a world costs, from a devnet keeper's journal (37–67 provinces,
/// 85 turns): anchors, seed caches and beacon logs per region and turn,
/// and skips per Province and turn.
const FEES_PER_REGION_TURN: u64 = 220_000;
const FEES_PER_PROVINCE_TURN: u64 = 22_000;
/// Fees of a turn that is settled long after its end if nothing happened in
/// it: its anchors in three transactions, a skip of many turns for each
/// Province, no seeds and no beacon logs. (The model and the rehearsal on a
/// live world's records take 400,000 to 900,000.)
const FEES_PER_LATE_TURN: u64 = 1_500_000;
/// Provinces of the genesis rings (0..=3), for a keeper that has read none.
const GENESIS_PROVINCES: u64 = 37;
/// Turns until an anchor can be archived, before the Season is read (48 h).
pub const ARCHIVE_TURNS: u32 = 288;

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
    /// The rent of the anchors, seed caches and archives it has posted so
    /// far, and what the turns it archived gave back; likewise.
    pub posted: u64,
    pub gave: u64,
    /// Turns of the whole world it saw settled so far, in thousandths;
    /// likewise.
    pub turns: u64,
    /// The process that took it (its first sample's time).
    pub run: i64,
}

impl Sample {
    /// What the sum fell by from `self` to `b` (negative: rose), and
    /// whether the keeper's own writes explain it.
    fn fell(&self, b: &Sample) -> (i128, bool) {
        let fell = self.total as i128 - b.total as i128;
        let (back, taken) = if self.run == b.run {
            let taken = b.taken.saturating_sub(self.taken);
            (
                b.back.saturating_sub(self.back),
                taken.saturating_add(UNSEEN),
            )
        } else {
            (0, UNCOUNTED)
        };
        let own = -(back as i128)..=taken as i128;
        (fell, own.contains(&fell))
    }
}

/// The last [`SAMPLES`] samples.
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
        if self.samples.len() > SAMPLES {
            self.samples.pop_front();
        }
        true
    }

    /// Lamports of fees a settled turn cost, as the balances fell; `None`
    /// until the samples span [`MEASURED_AFTER_TURNS`] settled turns.
    ///
    /// By turns, not by hours: a keeper that stood still (or whose computer
    /// slept) spent nothing in that time, and what it has still to settle is
    /// no cheaper for it. By hours, two hours into the catch-up of five days
    /// the money looked good for two years.
    ///
    /// Money that others move does not count: a rise larger than the
    /// process's own closes explain is a deposit, a fall larger than its
    /// writes explain was taken out, and that interval is left out. So is one
    /// across a restart, whose turns nobody counted.
    ///
    /// The rent of the turns is no fee: what was posted is not gone, and what
    /// archived turns gave back was not earned. Both are counted as they
    /// happen, not by the settled turns, which they need not go along with. A
    /// catch-up posts anchors up to [`crate::beacon::BACKFILL_AHEAD`] turns
    /// ahead of those it settles: taken for the price of the few turns settled
    /// so far, they made money for seven days look like money for less than
    /// one. And two days later it pays for the archives of all of them in a
    /// few hours.
    pub fn per_turn(&self) -> Option<u64> {
        let (mut spent, mut turns) = (0i128, 0u64);
        for (a, b) in self.samples.iter().zip(self.samples.iter().skip(1)) {
            let (fell, own) = a.fell(b);
            if a.run == b.run && own {
                spent += fell - i128::from(b.posted.saturating_sub(a.posted));
                spent += i128::from(b.gave.saturating_sub(a.gave));
                turns += b.turns.saturating_sub(a.turns);
            }
        }
        if turns < MEASURED_AFTER_TURNS * 1_000 {
            return None;
        }
        let gone = (spent * 1_000).max(0) / i128::from(turns);
        Some(u64::try_from(gone).unwrap_or(u64::MAX))
    }

    /// What left the wallets between the last two samples, if no write of
    /// the keeper's explains it.
    pub fn taken_out(&self) -> Option<u64> {
        let mut last = self.samples.iter().rev();
        let (b, a) = (last.next()?, last.next()?);
        let (fell, own) = a.fell(b);
        (fell > 0 && !own).then_some(fell as u64)
    }

    /// The most the sum fell by between two samples of one process beyond
    /// what its own writes can have taken.
    #[cfg(test)]
    pub fn unexplained(&self) -> i128 {
        let pairs = self.samples.iter().zip(self.samples.iter().skip(1));
        let same = pairs.filter(|(a, b)| a.run == b.run);
        let odd = same.map(|(a, b)| a.fell(b).0 - i128::from(b.taken.saturating_sub(a.taken)));
        odd.max().unwrap_or(0)
    }

    /// `at:total:back:taken:posted:gave:turns:run,…` (the journal cursor).
    pub fn encode(&self) -> String {
        self.samples
            .iter()
            .map(|s| {
                format!(
                    "{}:{}:{}:{}:{}:{}:{}:{}",
                    s.at, s.total, s.back, s.taken, s.posted, s.gave, s.turns, s.run
                )
            })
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
                posted: f.next()?.parse().ok()?,
                gave: f.next()?.parse().ok()?,
                turns: f.next()?.parse().ok()?,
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

/// What a turn of the whole world costs by the rent and the fees above, in
/// lamports.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct TurnCost {
    /// Gone for good: the fees, and the turn's part of the anchor archives
    /// (their rent is held until the season is closed).
    pub good: u64,
    /// That part of `good`. It is paid when the turn is archived.
    pub archives: u64,
    /// Held until the turn is archived, then back: its anchors and seed
    /// caches.
    pub held: u64,
    /// The anchors' half of `held`. keeper-rent: a turn that is settled more
    /// than [`SCAN_BELLS`] turns late holds no more than this. Its seeds are
    /// posted when it can be archived and closed right after; before that
    /// only where marches arrived.
    pub anchors: u64,
}

impl TurnCost {
    /// What the turn takes when it is settled in its time.
    fn at_once(&self) -> u64 {
        (self.good - self.archives).saturating_add(self.held)
    }
}

/// The part of a region's anchor archives that one turn takes, in lamports
/// (two archives a day).
fn archive_share(per_byte: u64) -> u64 {
    let bytes = fclient::abi::size::ANCHOR_ARCHIVE as u64 + fclient::rent::ACCOUNT_STORAGE_OVERHEAD;
    2 * bytes * per_byte / TURNS_PER_DAY
}

pub fn turn_cost(regions: u64, provinces: u64, per_byte: u64) -> TurnCost {
    use fclient::abi::size;
    let of = |data: usize| data as u64 + fclient::rent::ACCOUNT_STORAGE_OVERHEAD;
    let provinces = if provinces == 0 {
        GENESIS_PROVINCES
    } else {
        provinces
    };
    let fees = regions * FEES_PER_REGION_TURN + provinces * FEES_PER_PROVINCE_TURN;
    let archives = regions * archive_share(per_byte);
    let anchors = regions * of(size::BELL_ANCHOR) * per_byte;
    TurnCost {
        good: fees + archives,
        archives,
        held: anchors + regions * of(size::SEED_CACHE) * per_byte,
        anchors,
    }
}

/// How many turns `money` lasts, and the most that is locked on the way on
/// top of what has come back. `back` is what comes back, turn by turn, of the
/// rent that is out now, less what its archives take; after the last of these
/// turns each one gives that much back of what it takes and so costs
/// `cost.good`, and `later` comes back, too.
fn lasts(money: u64, cost: TurnCost, back: &[u64], later: u64) -> (f64, u64) {
    let (mut left, mut locked, mut most) = (i128::from(money), 0, 0);
    let mut ends = None;
    for (k, &b) in back.iter().enumerate() {
        let takes = i128::from(cost.at_once()) - i128::from(b);
        if ends.is_none() && left < takes {
            ends = Some(k as f64 + left as f64 / takes as f64);
        }
        left -= takes;
        locked += takes - i128::from(cost.good);
        most = most.max(locked);
    }
    let rest = (left + i128::from(later)) as f64 / cost.good.max(1) as f64;
    (ends.unwrap_or(back.len() as f64 + rest), most as u64)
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
    /// What a day of turns costs for good: the keeper's own measured
    /// spending, and never less than [`turn_cost`] says.
    pub per_day: u64,
    /// `per_day` was measured.
    pub measured: bool,
    /// The most the next two days lock on top of what they have given back by
    /// then: nothing in a world that settled each turn of the last two in its
    /// time, as much as in a new one after a catch-up (what that took comes
    /// back two days later, all at once).
    pub float: u64,
    /// Turns that are over and not settled (the last one apart, which is
    /// being settled; `None`: no Province is known yet), what they cost
    /// before the days below begin, and how much of that comes back once
    /// they are archived. `gap_seeds` is out until then, too, if marches
    /// arrived in every region in each of them: nobody has read them yet.
    pub behind: Option<u32>,
    pub gap: u64,
    pub gap_back: u64,
    pub gap_seeds: u64,
    /// 0 when the money ends before those turns are settled.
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
            "turns_behind": self.behind,
            "sol_turns_behind": sol(self.gap),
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
        if self.gap > 0 {
            v.push(self.gap_words());
        }
        v.push(format!(
            "enough for about {} days at {} SOL a day ({}{}): {}",
            round1(self.days_left),
            sol(self.per_day),
            if self.measured {
                "measured"
            } else {
                "an estimate"
            },
            if self.float > 0 {
                format!(
                    ", and {} SOL more locked over the next two days that comes back later",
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
        (m.reveal.wants + self.per_day.saturating_mul(days) + self.float + self.gap)
            .saturating_sub(have)
    }

    /// `the 760 turns behind cost about 12.3 SOL first (…)`
    fn gap_words(&self) -> String {
        let more = match self.gap_seeds {
            0 => String::new(),
            n => format!(
                "; up to {} more is out until then if marches arrived in them",
                sol(n)
            ),
        };
        format!(
            "the {} turns behind cost about {} SOL first ({} of it comes back once they are archived{more})",
            self.behind.unwrap_or(0),
            sol(self.gap),
            sol(self.gap_back),
        )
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
            // (else no top-up can come, or none does)
            if self.level != Level::Empty {
                s.push_str(": the funders are filling the wallets");
            }
        }
        match self.behind {
            Some(b) if b > fclient::settling::LATE_TURNS => {
                s.push_str(&format!("; {}", self.gap_words()));
            }
            None => s.push_str("; no Province is known yet: turns behind are not in this"),
            _ => {}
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
    /// Turns until an anchor can be archived.
    pub archive_turns: u32,
    /// What the anchors that are on chain and not archived give back, with
    /// their seed caches, by the turn from which on they can be: it is out
    /// until then ([`Self::holds`]). In lamports.
    pub back: BTreeMap<u32, u64>,
    /// Ended turns of the last two days that nobody has looked at yet
    /// ([`crate::beacon::BeaconDuty::unread`]): a keeper posts the anchors of
    /// every turn as it ends, so those that are settled hold their rent, too.
    pub unread: std::ops::Range<u32>,
    /// The rent that the turns this process archived gave back, in lamports.
    pub gave: u64,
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

    /// Anchors were posted at chain time `at` and are not archived yet; when
    /// they are, `rent` comes back.
    pub fn holds(&mut self, at: i64, rent: u64) {
        let from = self.turn(at).unwrap_or(0) + self.archive_turns;
        *self.back.entry(from).or_default() += rent;
    }

    /// The rent of an anchor of one region, and of its `cache` if there is one
    /// on chain.
    pub fn rent(&self, cache: bool) -> u64 {
        use fclient::abi::size;
        let of = |data: usize| data as u64 + fclient::rent::ACCOUNT_STORAGE_OVERHEAD;
        let cache = if cache { of(size::SEED_CACHE) } else { 0 };
        (of(size::BELL_ANCHOR) + cache) * self.per_byte
    }

    /// keeper-rent: what is left of it when the anchor is archived: its part
    /// of the archive's own rent is paid then.
    pub fn gives_back(&self, cache: bool) -> u64 {
        self.rent(cache) - archive_share(self.per_byte)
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
    /// Landed writes by kind (the engine's counters), with those whose work
    /// was seen on chain before their status was.
    pub landed: Vec<(&'a str, u64)>,
    /// The rent of the anchors, seed caches and archives among them.
    pub posted: u64,
}

/// Marches whose window closed before their Reveal had landed, and those that
/// can have none.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Lost {
    /// (these lose half their troops)
    pub ordinary: u64,
    /// Between the rings and the wide world: lost whole, and the village
    /// keeps no place for another.
    pub wide: u64,
    /// When the last of these windows closed.
    pub last_at: Option<i64>,
    /// The program refused their Reveal for good, or none can be made of what
    /// the player sealed. They lose as much as the others. One now and then is
    /// a march that breaks the rules, and only counted. Every march of a turn:
    /// this keeper does not fit the program, and nothing else would say it (it
    /// settles turns and pays). From [`REFUSED_FEW`] on it is said.
    pub refused: u64,
}

impl Lost {
    fn all(&self) -> u64 {
        self.ordinary + self.wide
    }

    pub fn json(&self) -> Value {
        json!({
            "ordinary": self.ordinary,
            "wide": self.wide,
            "last_at": self.last_at,
            "refused": self.refused,
        })
    }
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
    /// The history cannot be followed ([`crate::feedguard::FeedBlock`]).
    feed: Option<Stuck>,
    /// Sends that fail ([`crate::engine::Engine::stuck`]), and passes that
    /// end in an error.
    sends: Option<Stuck>,
    passes: Option<Stuck>,
    said_trouble: Option<(&'static str, Instant)>,
    pub lost: Lost,
    said_lost: u64,
    /// When those were refused that are not said yet.
    refusals: Vec<i64>,
    /// Why the last one was refused.
    refusal: String,
    /// The Reveals that have landed, and when the last of them was counted.
    revealed: (u64, i64),
    /// The same of the transfers between the keeper's wallets.
    filled: (u64, i64),
    /// Up to this chain time every closed window has been looked at: by the
    /// keeper before this one (its last lost marches are not said again), and
    /// by this one.
    pub judged: Option<i64>,
    pub judged_to: Option<i64>,
    /// The first window that is closed and whose Reveal can still turn out to
    /// have landed: that march is not judged.
    pub undecided: Option<i64>,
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
            feed: None,
            sends: None,
            passes: None,
            said_trouble: None,
            lost: Lost::default(),
            said_lost: 0,
            refusals: vec![],
            refusal: String::new(),
            revealed: (0, i64::MIN),
            filled: (0, i64::MIN),
            judged: None,
            judged_to: None,
            undecided: None,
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
        self.sends = engine.stuck.clone();
        self.feed = engine.feed_block().map(|b| {
            let why = || format!("{} (transaction {})", b.reason, b.signature);
            self.feed.take().unwrap_or_else(|| Stuck::new(&why()))
        });
        let more_lost = self.lost.all() > self.said_lost;
        let posts = crate::BEACON_KINDS.iter().chain(&["archive"]);
        let posts = posts.filter_map(|k| engine.stats.get(*k));
        let kept = self.beat(Reading {
            now,
            money: payers.money(&engine.wallet_needs()),
            fresh,
            unpaid: engine.unpaid(),
            landed: engine
                .stats
                .iter()
                .map(|(k, s)| (k.as_str(), s.landed + s.seen))
                .collect(),
            posted: posts.map(|s| s.rent).sum(),
        });
        if let (true, Some(j)) = (kept, journal) {
            // A failed write costs the next process its measured spending,
            // nothing else.
            let _ = j.set_cursor(SAMPLES_CURSOR, &self.money_log.encode());
        }
        if let (true, Some(j), Some(at)) = (kept || more_lost, journal, self.judged_to) {
            // What has been counted is not counted again. What is not decided
            // is: better two times than never.
            let at = at.max(self.lost.last_at.unwrap_or(at));
            let at = at.min(self.undecided.map_or(at, |c| c - 1));
            // (one that fails: the next process says the same losses again)
            let _ = j.set_cursor(JUDGED_CURSOR, &at.to_string());
        }
    }

    /// A pass ended well, or in the error `why`.
    pub fn saw_pass(&mut self, why: Option<&str>) {
        match why {
            None => self.passes = None,
            Some(why) => Stuck::again(&mut self.passes, why),
        }
    }

    /// The window of a march closed at `closed` (`None`: just now) and its
    /// Reveal had not landed.
    pub fn march_lost(&mut self, closed: Option<i64>, wide: bool) {
        let Some(at) = closed.or(self.now()) else {
            return;
        };
        if self.judged.or(self.run).is_some_and(|to| at <= to) {
            return;
        }
        let n = if wide {
            &mut self.lost.wide
        } else {
            &mut self.lost.ordinary
        };
        *n += 1;
        self.lost.last_at = self.lost.last_at.max(Some(at));
    }

    /// The Reveal of a march is refused for good, or cannot be made.
    pub fn march_refused(&mut self, why: String) {
        self.lost.refused += 1;
        self.refusals.extend(self.now());
        self.refusal = why;
    }

    /// What keeps the keeper from its work: a word, a sentence, and since
    /// when. A history it cannot follow counts at once (only another program
    /// can go on), and so do the journal's errors (nothing is ever sent that
    /// is not written down first), the others once they have gone on for
    /// [`STUCK_AFTER`].
    fn trouble(&self) -> Option<(&'static str, &'static str, &Stuck)> {
        let lasts =
            |s: &&Stuck| s.times >= STUCK_TIMES && s.last.duration_since(s.since) >= STUCK_AFTER;
        if let Some(s) = &self.feed {
            let words = "no turn is settled and no march is revealed until this program is updated: the history holds a record it does not know";
            return Some(("feed", words, s));
        }
        let sends = self.sends.as_ref();
        if let Some(s) = sends.filter(|s| s.why.starts_with("journal")) {
            let words =
                "nothing is sent, because the journal cannot be written (is the disk full?)";
            return Some(("journal", words, s));
        }
        if let Some(s) = self.passes.as_ref().filter(lasts) {
            return Some(("pass", "every pass fails", s));
        }
        let s = sends.filter(lasts)?;
        let node = s.why.starts_with("blockhash") || s.why.starts_with("send outcome");
        let (by, words) = if node {
            ("node", "nothing is sent: the node takes no transaction")
        } else {
            ("write", "nothing is sent: no transaction can be made")
        };
        Some((by, words, s))
    }

    /// [`Self::trouble`] in the status and the health file (the error itself
    /// is for the log only: it can name a path or a node).
    pub fn stuck_json(&self) -> Value {
        self.trouble().map_or(
            Value::Null,
            |(by, _, s)| json!({"by": by, "secs": s.since.elapsed().as_secs(), "times": s.times}),
        )
    }

    fn say_trouble(&mut self) {
        let Some((by, words, s)) = self.trouble() else {
            if self.said_trouble.take().is_some() {
                self.say("it works again".into());
                self.filed = None;
            }
            return;
        };
        let secs = s.since.elapsed().as_secs();
        let line = format!(
            "WARNING: {words}. For {secs} s, {} times: {}",
            s.times, s.why
        );
        let said = |(was, at): (&str, Instant)| was == by && at.elapsed() < WARN_EVERY;
        if !self.said_trouble.is_some_and(said) {
            self.say(line);
            self.said_trouble = Some((by, mono()));
            self.filed = None;
        }
    }

    fn say_lost(&mut self, r: &Reading<'_>) {
        let new = self.lost.all() - self.said_lost;
        if new > 0 {
            self.say(format!(
                "WARNING: marches not revealed before their window closed: {new}. Since the keeper started: {} that lose half their troops, {} between the rings and the wide world that are lost whole",
                self.lost.ordinary, self.lost.wide
            ));
            self.said_lost = self.lost.all();
            self.filed = None;
        }
        let reveals = r.landed.iter().filter(|x| REVEALS.contains(&x.0));
        let reveals: u64 = reveals.map(|x| x.1).sum();
        if reveals > self.revealed.0 {
            self.revealed = (reveals, r.now);
        }
        let last = self.revealed.1;
        self.refusals
            .retain(|at| *at > last || r.now - at < REFUSED_FOR);
        let new = self.refusals.len();
        if new >= REFUSED_FEW {
            self.say(format!(
                "WARNING: marches that cannot be revealed: {new}, the last one because of: {}. Since the keeper started: {}. A few break the rules; if it is every march, this keeper does not fit the program",
                self.refusal, self.lost.refused
            ));
            self.refusals.clear();
            self.filed = None;
        }
    }

    /// Computes the money and the pace, says what is new and writes the
    /// file. True when a balance sample was kept (the caller persists
    /// [`MoneyLog::encode`]).
    pub fn beat(&mut self, r: Reading<'_>) -> bool {
        let run = *self.run.get_or_insert(r.now);
        if let Some(t) = self.world.turn(r.now) {
            self.settle_log.note(r.now, &self.world.provinces);
            let s = self
                .settle_log
                .settling(r.now, t, self.world.end, &self.world.provinces);
            self.settling = s.or(self.settling.take());
        }
        let kept = r.fresh
            && self.money_log.note(Sample {
                at: r.now,
                total: r.money.total(),
                back: rent_back(r.landed.iter().copied(), self.world.per_byte),
                taken: rent_taken(r.landed.iter().copied(), self.world.per_byte),
                posted: r.posted,
                gave: self.world.gave,
                turns: (self.settle_log.turns() * 1_000.0).round() as u64,
                run,
            });
        if let (true, Some(out)) = (kept, self.money_log.taken_out()) {
            self.say(format!(
                "WARNING: {} SOL left the keeper's wallets since the last reading, and none of its writes explains it (if you did not take it out, somebody else has the keys)",
                sol(out)
            ));
        }
        let fills = r.landed.iter().filter(|x| x.0 == PAYER_CARE_KIND);
        let fills: u64 = fills.map(|x| x.1).sum();
        if fills > self.filled.0 {
            self.filled = (fills, r.now);
        }
        let funding = self.funding_of(&r);
        self.say_what_is_new(r.now, &funding);
        self.say_trouble();
        self.say_lost(&r);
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
        let w = &self.world;
        let cost = turn_cost(w.regions, w.provinces.len() as u64, w.per_byte);
        let fees = self.money_log.per_turn();
        let seen = fees.map(|m| m.saturating_add(cost.archives));
        let measured = seen.is_some_and(|m| m > cost.good);
        // (never less than the estimate: a day whose fees it has not seen,
        // or rent it cannot place, must not make the money look good)
        let good = seen.map_or(cost.good, |m| m.max(cost.good));
        let per_day = TURNS_PER_DAY.saturating_mul(good);
        let turn = w.turn(r.now).unwrap_or(0);
        let mut back = vec![0; w.archive_turns as usize];
        // (a turn that is not settled has no anchor, as a rule)
        let settled = self
            .settling
            .as_ref()
            .map_or(u32::MAX, |s| s.turn - s.lag());
        let unread = w.unread.start..w.unread.end.min(settled);
        let unread = unread.map(|b| (b + 1 + w.archive_turns, cost.held - cost.archives));
        for (from, rent) in w.back.iter().map(|(b, n)| (*b, *n)).chain(unread) {
            if let Some(b) = back.get_mut(from.saturating_sub(turn + 1) as usize) {
                *b += rent;
            }
        }
        let behind = match &self.settling {
            Some(s) => Some(s.lag().saturating_sub(1)),
            // (a season that has not begun has none)
            None => w.genesis.is_some_and(|g| r.now < g).then_some(0),
        };
        // The turns behind take the fees of late turns and the rent of their
        // anchors now, and pay for their archives in two days. (As dear as
        // turns that are settled in their time they made 24 SOL "critical" for
        // eight hours of a catch-up that took 14.) If the last day's turns
        // cost more, so do these: there was much to settle.
        let turns = u64::from(behind.unwrap_or(0));
        let late = fees.unwrap_or(0).max(FEES_PER_LATE_TURN);
        let seeds = cost.held - cost.anchors;
        let seeded = turns.min(SCAN_BELLS.into());
        let gap = turns.saturating_mul(late.saturating_add(cost.anchors));
        let gap = gap.saturating_add(seeded * seeds);
        let gap_back = turns * (cost.anchors - cost.archives) + seeded * seeds;
        let gap_seeds = (turns - seeded) * seeds;
        let rest = r.money.usable().checked_sub(gap);
        let cost = TurnCost { good, ..cost };
        let (turns, float) = lasts(rest.unwrap_or(0), cost, &back, gap_back);
        let days_left = rest.map_or(0.0, |_| turns / TURNS_PER_DAY as f64);
        let short = r.money.short_by() > 0;
        let waited = unpaid_since.map_or(0, |s| r.now - s);
        let filling = r.now < self.filled.1.saturating_add(FILLED_FOR);
        let stuck = waited >= UNPAID_GRACE_SECS && (!filling || waited >= FILLING_AT_MOST);
        // Money that lasts to the season's end is enough.
        let to_end = w.days_to_end(r.now).unwrap_or(f64::INFINITY);
        let level = if unpaid_total > 0 && (short || stuck) {
            Level::Empty
        } else if short || rest.is_none() || days_left < CRITICAL_DAYS.min(to_end) {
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
            measured,
            float,
            behind,
            gap,
            gap_back,
            gap_seeds,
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
            "stuck": self.stuck_json(),
            "lost": self.lost.json(),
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

    /// A sample of a world at the clock's pace: every turn one is settled
    /// and one, two days old, is archived, which gives back what the other
    /// takes.
    fn sample(at: i64, total: u64, back: u64, taken: u64, run: i64) -> Sample {
        let turns = at as u64 * 1_000 / 600;
        Sample {
            at,
            total,
            back,
            taken,
            posted: 0,
            gave: 0,
            turns,
            run,
        }
    }

    fn log(points: &[(i64, u64, u64, i64)]) -> MoneyLog {
        let mut l = MoneyLog::default();
        for &(at, total, back, run) in points {
            assert!(l.note(sample(at, total, back, 0, run)));
        }
        l
    }

    /// What a day of such turns costs.
    fn a_day(l: &MoneyLog) -> Option<u64> {
        l.per_turn().map(|t| t * 144)
    }

    #[test]
    fn fkc_health_spending_is_what_the_balances_fell_by() {
        // 0.1 SOL every 10 minutes for 3 hours = 14.4 SOL a day.
        let pts: Vec<_> = (0..=18)
            .map(|i| (i * 600, 10 * S - i as u64 * S / 10, 0, 0))
            .collect();
        assert_eq!(a_day(&log(&pts)), Some(144 * S / 10));
        // Two hours must have been seen.
        assert_eq!(a_day(&log(&pts[..12])), None);
        assert!(a_day(&log(&pts[..13])).is_some());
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
        assert_eq!(a_day(&log(&pts)), Some(144 * S / 10));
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
        assert_eq!(a_day(&log(&pts)), Some(0));
        // The same rises without a close to explain them are deposits (the
        // other half of the six hours still spans enough to measure).
        let pts: Vec<_> = pts.iter().map(|p| (p.0, p.1, 0, 0)).collect();
        assert_eq!(a_day(&log(&pts)), Some(144 * S / 10));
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
            l.note(sample(i * 600, total, 0, i as u64 * one, run));
            // (the second time the keeper is started again in between)
            assert_eq!(
                l.taken_out(),
                [None, Some(50 * S + S / 10)][usize::from(i == 10 || i == 25)]
            );
            total -= S / 10 + if i == 9 || i == 24 { 50 * S } else { 0 };
        }
        assert_eq!(a_day(&l), Some(144 * S / 10));
        // What its own writes explain is spent, however much it is.
        let pts = |taken: u64| {
            let mut l = MoneyLog::default();
            for i in 0..=18i64 {
                let n = i as u64;
                l.note(sample(i * 600, 100 * S - n * 3 * S, 0, n * taken, 0));
            }
            (a_day(&l), l.taken_out())
        };
        assert_eq!(pts(2 * S), (Some(432 * S), None));
        assert_eq!(pts(S), (None, Some(3 * S)));
    }

    #[test]
    fn fkc_health_samples_keep_a_day_and_survive_a_restart() {
        let mut l = MoneyLog::default();
        for i in 0..400i64 {
            l.note(sample(i * 600, 100 * S, 0, 0, 0));
            assert!(!l.note(sample(i * 600 + 599, 1, 0, 0, 0)));
        }
        assert_eq!(l.len(), 145, "a day of 10-minute samples");
        assert_eq!(MoneyLog::decode(&l.encode()), l);
        assert!(MoneyLog::decode("").is_empty());
        assert_eq!(MoneyLog::decode("1:2:3:4:5:6:7:8").len(), 1);
        assert!(MoneyLog::decode("1:2:3:4:5:6:7").is_empty());
        assert!(MoneyLog::decode("1:2:3:4:5:6:7:8:9").is_empty());
        assert!(MoneyLog::decode("no").is_empty());
        // A clock that went back is another chain: start over.
        assert!(l.note(sample(5, 1, 0, 0, 5)));
        assert_eq!(l.len(), 1);
    }

    /// Three hours of work, twenty hours down, a restart: what a turn costs
    /// comes from the turns the keeper settled, whatever the clock did.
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
        assert_eq!(a_day(&log(&pts)), Some(144 * S / 10));
        // Nor does a restart of a few minutes hide anything.
        let mut pts = work(0, 10 * S, 0);
        pts.extend(work(19 * 600, 10 * S - 19 * S / 10, 19 * 600));
        assert_eq!(a_day(&log(&pts)), Some(144 * S / 10));
        // The same process, its computer asleep for those hours.
        let mut l = log(&work(0, 10 * S, 0));
        let mut s = sample(18 * 600, 10 * S - 18 * S / 10, 0, 0, 0);
        for _ in 0..3 {
            s.at += 20 * 3_600;
            assert!(l.note(s));
            assert_eq!(a_day(&l), Some(144 * S / 10));
            s.at += 600;
            s.total -= S / 10;
            s.turns += 1_000;
            l.note(s);
        }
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
            assert!(!l.note(sample(18 * 600 - behind, 8 * S, 0, 0, 7)));
        }
        assert_eq!(l, had);
        assert_eq!(a_day(&l), Some(144 * S / 10));
    }

    #[test]
    fn fkc_health_days_left_count_the_rent_a_young_world_still_locks() {
        // 2 a turn for good, and 6 that come back four turns later.
        let cost = TurnCost {
            good: 2,
            held: 6,
            ..TurnCost::default()
        };
        let of = |money, back: [u64; 4], later| lasts(money, cost, &back, later);
        // Nothing is out: the first four turns lock 6 each.
        assert_eq!(of(4, [0; 4], 0), (0.5, 24));
        assert_eq!(of(28, [0; 4], 0), (3.5, 24));
        assert_eq!(of(40, [0; 4], 0), (8.0, 24));
        // As much is out as four turns lock: each gives one back.
        assert_eq!(of(4, [6; 4], 0), (2.0, 0));
        // It went out in one turn, after a stop: it comes back in one, and the
        // turns until then have to be paid without it.
        assert_eq!(of(4, [0, 0, 0, 24], 0), (0.5, 18));
        assert_eq!(of(24, [0, 0, 0, 24], 0), (12.0, 18));
        // What is overdue comes back first.
        assert_eq!(of(4, [12, 6, 0, 0], 0), (2.75, 6));
        // What the turns behind take comes back after that.
        assert_eq!(of(28, [0; 4], 6), (3.5, 24));
        assert_eq!(of(32, [0; 4], 6), (7.0, 24));
        // (a season without a delay, and a keeper that posts nothing)
        assert_eq!(lasts(10, cost, &[], 0), (5.0, 0));
        assert_eq!(lasts(0, TurnCost::default(), &[0; 4], 0), (4.0, 0));
        // 1 of the 2 is paid when the turn is archived: the first four turns
        // take 7 each, and what is out gives back 5.
        let cost = TurnCost {
            archives: 1,
            ..cost
        };
        assert_eq!(lasts(7, cost, &[0; 4], 0), (1.0, 20));
        assert_eq!(lasts(8, cost, &[5; 4], 0), (4.0, 0));
        assert_eq!(lasts(10, cost, &[5; 4], 0), (5.0, 0));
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
            posted: 0,
        }
    }

    /// A keeper of all 16 regions in a season without an end, genesis 0.
    fn health() -> Health {
        let mut h = Health::new(WARN_DAYS_DEFAULT);
        h.world = World {
            genesis: Some(0),
            archive_turns: ARCHIVE_TURNS,
            regions: 16,
            per_byte: 2_575,
            ..World::default()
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
        let cost = turn_cost(16, 0, 2_575);
        let (per_day, float) = (144 * cost.good, 288 * (cost.held - cost.archives));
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
        // Transfers between its wallets land: these are being filled. Not
        // when none has landed for ten minutes, nor for longer than half an
        // hour.
        let empty_after = |lands: fn(i64) -> bool| {
            let (mut h, mut landed) = (health(), 0);
            let empty = (0..3_600).step_by(50).find(|&at| {
                landed += u64::from(lands(at));
                let mut f = facts(drained(100 * S), at);
                f.unpaid = unpaid.clone();
                f.landed = vec![(PAYER_CARE_KIND, landed)];
                h.beat(f);
                h.funding.as_ref().unwrap().level == Level::Empty
            });
            let filling = |l: &String| l.contains("the funders are filling the wallets");
            (empty, h.lines.iter().map(filling).collect::<Vec<_>>())
        };
        assert_eq!(empty_after(|_| false), (Some(300), vec![true, false]));
        assert_eq!(empty_after(|at| at == 250), (Some(850), vec![true, false]));
        assert_eq!(empty_after(|at| at % 250 == 0).0, Some(1_800));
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
        // It is over, and 300 turns of it are not settled: about 9 SOL.
        for (each, want) in [(S, Level::Critical), (3 * S, Level::Ok)] {
            let mut h = health();
            h.world.end = Some(1_000);
            h.world.provinces = provinces(&[700; 3]);
            let mut f = facts(money, 1_100 * 600);
            f.money.funders = pool(4, each, 0, reserve);
            h.beat(f);
            let f = h.funding.as_ref().unwrap();
            assert_eq!((f.behind, f.level), (Some(299), want), "{f:?}");
        }
    }

    /// A world's real money: a turn costs its fees when it is settled, holds
    /// its rent until it is archived two days later, and pays for its part of
    /// the archive then.
    struct Purse {
        h: Health,
        good: u64,
        /// The fees of a turn that is not settled right after its end.
        late: u64,
        total: u64,
        /// The first unsettled turn.
        next: u32,
        /// The first turn without anchors, and how many turns ahead of those
        /// it settles the keeper posts them.
        bare: u32,
        ahead: u32,
        /// When the anchors of each turn that still holds its rent were
        /// posted, and that rent.
        out: VecDeque<(u32, u64)>,
        /// Turns posted and archived by this process, and the rent of both.
        did: (u64, u64),
        rent: (u64, u64),
        /// Whether the balances are read.
        reads: bool,
    }

    /// 16 regions, 67 Provinces, 2,575 lamports a byte.
    fn cost() -> TurnCost {
        turn_cost(16, 67, 2_575)
    }

    impl Purse {
        /// A world that is settled up to turn `next`, on time until now.
        fn new(total: u64, good: u64, next: u32) -> Purse {
            let last = next.saturating_sub(ARCHIVE_TURNS)..next;
            Purse {
                h: health(),
                good,
                late: FEES_PER_LATE_TURN,
                total,
                next,
                bare: next,
                ahead: 0,
                out: last.map(|t| (t, cost().held)).collect(),
                did: (0, 0),
                rent: (0, 0),
                reads: true,
            }
        }

        /// One turn of the clock, in which the keeper settles up to `pace`
        /// turns; false when the money is gone.
        fn turn(&mut self, turn: u32, pace: u32) -> bool {
            let TurnCost { archives, held, .. } = cost();
            while let Some((t, rent)) = self.out.front().copied() {
                if t + ARCHIVE_TURNS > turn {
                    break;
                }
                self.out.pop_front();
                self.total += rent - archives;
                self.did.1 += 1;
                self.rent.0 += archives;
                self.rent.1 += rent;
            }
            let to = turn.min(self.next + pace);
            for t in self.bare..turn.min(to + self.ahead) {
                let seeds = t + 1 + SCAN_BELLS >= turn;
                let rent = if seeds { held } else { cost().anchors };
                let Some(rest) = self.total.checked_sub(rent) else {
                    return false;
                };
                self.total = rest;
                self.out.push_back((turn, rent));
                self.bare += 1;
                self.did.0 += 1;
                self.rent.0 += rent;
            }
            for t in self.next..to {
                let late = t + 1 < turn;
                let fees = if late {
                    self.late
                } else {
                    self.good - archives
                };
                let Some(rest) = self.total.checked_sub(fees) else {
                    return false;
                };
                self.total = rest;
                self.next += 1;
            }
            let reserve = 329_600;
            let money = Money {
                reveal: pool(150, 6_000_000, 4_000_000, reserve),
                delay: pool(32, reserve, 0, reserve),
                funders: pool(4, self.total / 4 + reserve, 0, reserve),
            };
            let w = &mut self.h.world;
            w.provinces = provinces(&[self.next; 67]);
            w.back.clear();
            for &(t, rent) in &self.out {
                w.holds(i64::from(t) * 600 + 40, rent - archives);
            }
            w.gave = self.rent.1;
            let mut r = facts(money, i64::from(turn) * 600 + 300);
            r.fresh = self.reads;
            r.landed = vec![
                ("anchor-multi", 3 * self.did.0),
                ("seed", 16 * self.did.0),
                ("archive", 2 * self.did.1),
                ("close-seed", 16 * self.did.1),
            ];
            r.posted = self.rent.0;
            self.h.beat(r);
            true
        }

        /// Goes on from `turn` until the money is gone: that turn, and what
        /// the keeper said in every turn before it.
        fn until_empty(&mut self, mut turn: u32, pace: u32) -> (u32, Vec<(u32, Funding)>) {
            let mut said = vec![];
            while self.turn(turn, pace) {
                said.push((turn, self.h.funding.clone().unwrap()));
                turn += 1;
            }
            (turn, said)
        }

        /// The process ends and another one starts.
        fn start_again(&mut self) {
            let log = self.h.money_log.encode();
            self.h = health();
            self.h.money_log = MoneyLog::decode(&log);
            (self.did, self.rent) = ((0, 0), (0, 0));
        }
    }

    /// A new world's keeper is asked in every turn until its money is gone:
    /// each time it said how long that took.
    #[test]
    fn fkc_health_the_days_left_are_the_days_that_are_left() {
        let est = cost().good;
        // (what turns that cost more than the estimate cost is known once
        // twelve have been seen)
        for (good, from, sol) in [(est, 1, 30), (2 * est, 13, 30), (2 * est, 13, 7)] {
            let mut p = Purse::new(sol * S, good, 0);
            let (end, said) = p.until_empty(1, 1);
            assert!(end > 150, "{end}");
            for (turn, f) in said.into_iter().filter(|s| s.0 >= from) {
                let left = f64::from(end - turn) / 144.0;
                assert!(
                    (f.days_left - left).abs() <= 0.02 * left + 0.01,
                    "in turn {turn} of {end}: {} days, really {left}",
                    f.days_left
                );
                assert_eq!(f.measured, good > est);
            }
        }
    }

    /// After a stop a keeper has caught up, and all the rent that took comes
    /// back at about one time, two days later. Until then the turns need
    /// money of their own; counted as if some of it came back every turn, it
    /// said four days and stood still after one and a half.
    #[test]
    fn fkc_health_after_a_catch_up_the_days_count_until_the_rent_is_back() {
        let c = cost();
        let (good, late) = (c.good, FEES_PER_LATE_TURN + c.anchors);
        let mut short = 0;
        for stop in [20, 100, 200, 288, 760] {
            for left in [3, 4, 5, 6, 8] {
                // (what the turns before the stop give back until its end)
                let had = u64::from(stop.min(ARCHIVE_TURNS)) * (c.held - c.archives);
                let seeds = u64::from(stop.min(SCAN_BELLS)) * (c.held - c.anchors);
                let sol = left * S + u64::from(stop) * late + seeds - had;
                let mut p = Purse::new(sol, good, 1_000);
                let (end, said) = p.until_empty(1_000 + stop, 12);
                for (turn, f) in &said {
                    let left = f64::from(end - turn) / 144.0;
                    // (Never more. Fewer while it catches up: turns that are
                    // still to settle grow older than those that get seeds.)
                    let fewer = 0.01 + 0.0003 * f64::from(f.behind.unwrap());
                    assert!(
                        (-fewer..0.01).contains(&(f.days_left - left)),
                        "after {stop} turns, in {turn} of {end}: {} days, really {left}",
                        f.days_left
                    );
                }
                let caught_up = said.iter().find(|s| s.1.behind == Some(0)).unwrap();
                short += u32::from(caught_up.1.days_left < 2.0);
            }
        }
        assert!(short >= 5, "{short}");
    }

    /// keeper-silent: a stop is caught up with as much money as the line asks
    /// for before the first turn is settled, and no more. The anchors are
    /// posted up to 24 turns ahead of the turns that are settled. Taken for the
    /// price of the few turns settled by then, their rent made the money
    /// critical an hour after every healthy start.
    #[test]
    fn fkc_health_anchors_posted_ahead_are_not_what_a_turn_costs() {
        let good = cost().good;
        for (stop, pace) in [(100, 12), (1_049, 18), (1_049, 64)] {
            let start = |sol: u64| {
                let mut p = Purse::new(sol * S / 2, good, 1_000);
                p.reads = false; // (it only asks)
                p.turn(1_000 + stop, 0).then_some(p)
            };
            let level = |p: &Purse| p.h.funding.as_ref().unwrap().level;
            let enough = |sol: &u64| start(*sol).is_some_and(|p| level(&p) == Level::Ok);
            let sol = (1..200).find(enough).expect("a purse that is large enough");
            // (and half a SOL: the anchors that are posted ahead count twice)
            let mut p = start(sol + 1).unwrap();
            (p.reads, p.ahead) = (true, 24);
            for turn in 1_000 + stop.. {
                assert!(p.turn(turn, pace));
                let f = p.h.funding.as_ref().unwrap();
                assert!(level(&p) < Level::Critical, "in turn {turn}: {f:?}");
                assert!(f.days_left > 2.4 && !f.measured, "in turn {turn}: {f:?}");
                if f.behind == Some(0) {
                    break;
                }
            }
            // A turn that really costs twice as much is seen all the same.
            let mut p = Purse::new(200 * S, 2 * good, 1_000);
            (p.ahead, p.late) = (24, 2 * good - cost().archives);
            for turn in (1_000 + stop..).take(12) {
                assert!(p.turn(turn, pace));
            }
            let f = p.h.funding.as_ref().unwrap();
            let seen = f.per_day as f64 / (144 * 2 * good) as f64;
            assert!(f.measured && (0.9..1.1).contains(&seen), "{seen}: {f:?}");
            // And the turns still behind are reckoned as dear as those.
            let one = (2 * good - cost().archives) * 9 / 10 + cost().anchors;
            assert!(f.gap >= u64::from(f.behind.unwrap()) * one, "{f:?}");
        }
    }

    /// A new process has not looked at the anchors of the last two days yet.
    /// Those of settled turns hold their rent, and it knows when that comes
    /// back; the turns the world is behind never had any.
    #[test]
    fn fkc_health_turns_nobody_has_looked_at_hold_their_rent_if_settled() {
        let mut p = Purse::new(30 * S, cost().good, 1_000);
        for turn in 1_001..=1_300 {
            assert!(p.turn(turn, 1));
        }
        for turn in [1_300, 1_500] {
            assert!(p.turn(turn, 0));
            let known = p.h.funding.clone().unwrap();
            p.h.world.back.clear();
            p.h.world.unread = turn - ARCHIVE_TURNS..turn;
            let mut r = facts(known.money, i64::from(turn) * 600 + 300);
            r.fresh = false;
            p.h.beat(r);
            p.h.world.unread = 0..0;
            assert_eq!(p.h.funding.as_ref(), Some(&known), "in turn {turn}");
        }
    }

    /// keeper-rent: what is on chain comes back: an anchor, and its seed cache
    /// if it has one. The archive takes a third of the anchor's rent then.
    #[test]
    fn fkc_health_what_an_anchor_gives_back() {
        let w = World {
            archive_turns: ARCHIVE_TURNS,
            per_byte: 2_575,
            ..World::default()
        };
        let c = cost();
        assert_eq!((w.rent(false), w.rent(true)), (700_400, 1_400_800));
        assert_eq!(w.gives_back(false), 700_400 - 224_311);
        assert_eq!(w.gives_back(true), 1_400_800 - 224_311);
        assert_eq!(16 * w.rent(true), c.held);
        assert_eq!(16 * w.gives_back(false), c.anchors - c.archives);
    }

    /// Five days behind (the computer slept), then twelve turns settled in
    /// the time of one. Measured by the hour the money looked good for years;
    /// the turns behind come first, and what is left is counted then.
    #[test]
    fn fkc_health_a_catch_up_does_not_look_cheap() {
        let good = cost().good * 5 / 4;
        for restart in [false, true] {
            let mut p = Purse::new(60 * S, good, 1_000);
            p.late = good - cost().archives; // (much to settle in each turn)
            for t in 1_001..1_050 {
                assert!(p.turn(t, 1));
            }
            // It works for an hour without a look at its wallets, and is
            // started again in the middle of it.
            for t in 1_811..1_840 {
                p.reads = !restart || !(1_820..1_826).contains(&t);
                if restart && t == 1_825 {
                    p.start_again();
                }
                assert!(p.turn(t, 12));
                assert!(p.h.funding.as_ref().unwrap().behind > Some(300));
                // (the last 64 lines are kept)
                let left = |l: &&String| l.contains("left the keeper's wallets");
                assert_eq!(p.h.lines.iter().find(left), None, "in turn {t}");
            }
            let (end, said) = p.until_empty(1_840, 12);
            assert_eq!(said.last().unwrap().1.behind, Some(0));
            for (turn, f) in said {
                let left = f64::from(end - turn) / 144.0;
                assert!(
                    (f.days_left - left).abs() <= 0.05 * left + 0.1,
                    "in turn {turn} of {end}, {:?} behind: {} days, really {left}",
                    f.behind,
                    f.days_left
                );
                assert!(f.measured, "in turn {turn}");
            }
        }
    }

    /// Five days behind and not enough for them: the keeper that starts then
    /// says so before the first of them is settled, and what is missing.
    #[test]
    fn fkc_health_the_turns_behind_are_paid_first() {
        let mut p = Purse::new(4 * S, cost().good, 1_000);
        assert!(p.turn(1_761, 0));
        let f = p.h.funding.clone().unwrap();
        assert_eq!((f.level, f.behind), (Level::Critical, Some(760)));
        assert_eq!(f.days_left, 0.0);
        let line = p.h.lines.back().unwrap();
        let gap = "the 760 turns behind cost about 12.526 SOL first (8.658 of it comes back once they are archived; up to 5.648 more is out until then if marches arrived in them)";
        assert!(line.contains(gap), "{line}");
        assert!(f.table().contains(&gap.to_string()), "{:?}", f.table());
        assert_eq!(f.json()["turns_behind"], 760);
        assert_eq!(f.json()["sol_turns_behind"], 12.525702);
        // With the sum it asks for it catches up and has those days left.
        let more = f.to_add(7);
        let mut rich = Purse::new(4 * S + more, cost().good, 1_000);
        let (end, said) = rich.until_empty(1_761, 12);
        let low = said.iter().find(|s| s.1.level > Level::Ok).unwrap();
        assert!(end - 1_761 >= 7 * 144, "gone after {} turns", end - 1_761);
        assert!(low.0 - 1_761 >= 4 * 144, "low after {}", low.0 - 1_761);
        // Without it the turns stop before they have caught up.
        let (end, _) = p.until_empty(1_762, 12);
        assert!(end - p.next > 100, "{} behind at the end", end - p.next);
        // A keeper that knows no Province yet does not say "0 behind", ...
        let mut h = health();
        h.beat(facts(Money::default(), 5));
        let v = h.funding.as_ref().unwrap().json();
        assert!(v["turns_behind"].is_null(), "{v}");
        let line = h.lines.back().unwrap();
        assert!(line.contains("no Province is known yet"), "{line}");
        // ... but a season that has not begun has none.
        h.world.genesis = Some(600);
        h.beat(facts(Money::default(), 10));
        assert_eq!(h.funding.as_ref().unwrap().behind, Some(0));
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

    /// keeper-silent: a journal that cannot be written, a node that takes
    /// nothing, passes that all fail: the reason was never said.
    #[tokio::test(start_paused = true)]
    async fn fkc_health_a_keeper_that_gets_nothing_done_says_why() {
        let money = Money {
            funders: pool(4, 100 * S, 0, 0),
            ..Money::default()
        };
        let mut h = health();
        let said = |h: &Health, w: &str| h.lines.iter().filter(|l| l.contains(w)).count();
        // The journal: at once, and again every five minutes. A pass that
        // failed meanwhile is another matter.
        h.sends = Some(Stuck::new(
            "journal before send: database or disk is full in /a/secret/path",
        ));
        for (secs, times) in [(0, 1), (10, 1), (300, 2)] {
            tokio::time::advance(Duration::from_secs(secs)).await;
            h.beat(facts(money, 0));
            assert_eq!(said(&h, "the journal cannot be written"), times, "{secs}");
            h.saw_pass(Some("Io(\"timeout\")"));
        }
        h.beat(facts(money, 0));
        let v = h.json(0)["stuck"].clone();
        assert_eq!(v, json!({"by": "journal", "secs": 310, "times": 1}));
        assert_eq!(said(&h, "it works again"), 0);
        h.sends = None;
        h.saw_pass(None);
        h.beat(facts(money, 0));
        h.beat(facts(money, 0));
        assert_eq!(said(&h, "it works again"), 1);
        assert!(h.json(0)["stuck"].is_null());
        // The others are said once they have gone on for a minute: not when
        // three fail in one moment and nothing is tried after that.
        for by in ["node", "write", "pass"] {
            let fails = |h: &mut Health| match by {
                "node" => Stuck::again(&mut h.sends, "send outcome unknown: Io(\"timeout\")"),
                "write" => Stuck::again(&mut h.sends, "no keypair for fixed payer"),
                _ => h.saw_pass(Some("Io(\"timeout\")")),
            };
            for (secs, stuck) in [(0, false), (0, false), (0, false), (600, false), (0, true)] {
                tokio::time::advance(Duration::from_secs(secs)).await;
                h.beat(facts(money, 0));
                assert_eq!(h.json(0)["stuck"]["by"] == by, stuck, "{by} {secs}");
                fails(&mut h);
            }
            let line = h.lines.back().unwrap();
            assert!(line.starts_with("WARNING: "), "{line}");
            (h.sends, h.passes) = (None, None);
        }
        // A history that holds a record this program does not know.
        h.feed = Some(Stuck::new("unsupported kind 99 (transaction 5x)"));
        h.saw_pass(Some("keeper feed blocked"));
        h.beat(facts(money, 0));
        assert_eq!(h.json(0)["stuck"]["by"], "feed");
        assert_eq!(said(&h, "until this program is updated"), 1);
    }

    /// keeper-silent: a march nobody revealed in time was a counter. It is
    /// said once, also when the keeper starts again.
    #[test]
    fn fkc_health_a_lost_march_is_said_once() {
        let mut h = health();
        h.saw_clock(1_000);
        h.beat(facts(Money::default(), 1_000));
        let said = |h: &Health| {
            h.lines
                .iter()
                .filter(|l| l.contains("not revealed"))
                .count()
        };
        h.march_lost(Some(1_000), false); // before this keeper began
        assert_eq!(h.lost, Lost::default());
        h.march_lost(Some(1_200), false);
        h.march_lost(Some(1_100), true);
        h.saw_clock(1_250);
        h.march_lost(None, true); // just now
        for _ in 0..2 {
            h.beat(facts(Money::default(), 1_300));
            assert_eq!(said(&h), 1);
        }
        let line = h.lines.back().unwrap();
        assert!(line.contains("window closed: 3."), "{line}");
        let v = json!({"ordinary": 1, "wide": 2, "last_at": 1_250, "refused": 0});
        assert_eq!(h.json(1_300)["lost"], v);
        // And three that can have no Reveal.
        for why in ["Path", "Shielded", "error 6999"] {
            h.march_refused(why.into());
        }
        for _ in 0..2 {
            h.beat(facts(Money::default(), 1_310));
        }
        let lines = h.lines.iter().filter(|l| l.contains("cannot be revealed"));
        let lines: Vec<&String> = lines.collect();
        assert_eq!(lines.len(), 1);
        let want = "revealed: 3, the last one because of: error 6999. Since the keeper started: 3.";
        assert!(lines[0].contains(want), "{lines:?}");
        assert_eq!(h.json(1_310)["lost"]["refused"], 3);
        // The next process knows up to when this one had looked.
        let mut next = health();
        next.judged = Some(1_150);
        next.saw_clock(2_000);
        next.beat(facts(Money::default(), 2_000));
        next.march_lost(Some(1_100), true);
        next.march_lost(Some(1_200), false);
        assert_eq!((next.lost.ordinary, next.lost.wide), (1, 0));
    }

    /// keeper-silent: a march that breaks the rules is counted and alarms
    /// nobody, as long as the others are revealed. Three within an hour are
    /// said. Where none is revealed (turns are settled all the same), three are
    /// said however long they take.
    #[test]
    fn fkc_health_one_march_that_breaks_the_rules_alarms_nobody() {
        for (apart, lands, lines) in [
            (1_000, "reveal", 3),
            (3_000, "reveal", 0),
            (3_000, "exp-reveal", 0),
            (3_000, "resolve", 3),
        ] {
            let mut h = health();
            for i in 1..=9u32 {
                let now = i64::from(i) * apart;
                h.saw_clock(now);
                h.march_refused("Path".into());
                let mut r = facts(Money::default(), now);
                r.landed = vec![(lands, i.into())];
                h.beat(r);
            }
            let said = h.lines.iter().filter(|l| l.contains("cannot be revealed"));
            assert_eq!(said.count(), lines, "{apart} {lands}: {:?}", h.lines);
            assert_eq!(h.json(0)["lost"]["refused"], 9);
        }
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
