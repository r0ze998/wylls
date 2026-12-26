//! loud-keeper: whether a world's turns are being settled.
//!
//! Every Province settles its turns one by one; its `resolved_next` is the
//! first one it has not. In a devnet world that number stood still for days
//! while the clock went on, and neither the keeper's log nor the herald nor
//! the page said so. This is the one definition of *late*, *behind* and
//! *stopped* the keeper ([`SettleLog::note`] over the Provinces it reads)
//! and the herald ([`SettleLog::advanced`] from the records it folds) share.
//! No I/O, no clock of its own.

use std::collections::{BTreeMap, VecDeque};

use crate::abi::BELL_SECS;

/// A Province with a lag above this is late. The lag is the turn the clock
/// is in less the first unsettled turn: 1 is the best there is (the running
/// turn cannot be settled), 2 is ordinary while a turn's writes land.
pub const LATE_TURNS: u32 = 3;
/// No Province advanced for this many turns: settling has stopped.
pub const STOPPED_TURNS: i64 = 3;
/// The pace is counted over the last hour of the chain's clock (six turns).
pub const PACE_SECS: i64 = 3_600;

/// How settling stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pace {
    Ok,
    /// The middle Province's lag is above [`LATE_TURNS`].
    Behind,
    /// Behind, and no Province advanced for [`STOPPED_TURNS`] turns.
    Stopped,
}

impl Pace {
    pub fn label(self) -> &'static str {
        match self {
            Pace::Ok => "ok",
            Pace::Behind => "behind",
            Pace::Stopped => "stopped",
        }
    }
}

/// A Province with a turn cursor: on the rings, or in the wide world.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Place {
    pub wide: bool,
    pub p: i64,
    pub q: i64,
}

impl std::fmt::Display for Place {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let wide = if self.wide { "wide " } else { "" };
        write!(f, "{wide}({},{})", self.p, self.q)
    }
}

/// The settled turns of a world at one moment.
#[derive(Clone, Debug, PartialEq)]
pub struct Settling {
    pub pace: Pace,
    /// The turn the clock is in.
    pub turn: u32,
    /// The first turn that is not over or not in the season: a Province
    /// there has nothing to settle.
    pub due: u32,
    /// The first unsettled turn of the middle Province.
    pub next: u32,
    pub provinces: usize,
    /// Provinces with a lag above [`LATE_TURNS`].
    pub late: usize,
    /// The furthest behind, and its first unsettled turn.
    pub worst: (Place, u32),
    /// Turns settled per Province in the last hour of the chain's clock
    /// (the clock makes six), `None` until an hour has been watched.
    pub per_hour: Option<f64>,
    /// Chain time of the last advance seen.
    pub last: Option<i64>,
}

impl Settling {
    /// The middle Province's lag (1 at best while the season runs).
    pub fn lag(&self) -> u32 {
        self.due.saturating_sub(self.next)
    }

    /// The last turn the middle Province has settled (−1: none yet).
    pub fn through(&self) -> i64 {
        i64::from(self.next) - 1
    }

    /// One line of a log.
    pub fn words(&self) -> String {
        let mut s = format!(
            "turn {}: settled through {}, lag {}, {} provinces",
            self.turn,
            self.through(),
            self.lag(),
            self.provinces
        );
        if self.late > 0 {
            s.push_str(&format!(
                " ({} late, the last {} through {})",
                self.late,
                self.worst.0,
                i64::from(self.worst.1) - 1
            ));
        }
        if let Some(h) = self.per_hour {
            s.push_str(&format!(", {h:.1} turns an hour (the clock: 6)"));
        }
        if self.pace == Pace::Stopped {
            s.push_str(", SETTLING HAS STOPPED");
        }
        s
    }
}

/// Watches the Provinces' first unsettled turns advance.
#[derive(Clone, Debug, Default)]
pub struct SettleLog {
    /// The Provinces as last noted ([`Self::note`] only).
    seen: BTreeMap<Place, u32>,
    /// `(chain time, turns settled then)`, a little over the last hour.
    steps: VecDeque<(i64, u64)>,
    first: Option<i64>,
    last: Option<i64>,
    /// Turns of the whole world ([`Self::note`] only).
    turns: f64,
}

impl SettleLog {
    /// The watch is on since `at` at the latest.
    pub fn watching(&mut self, at: i64) {
        self.first = Some(self.first.map_or(at, |f| f.min(at)));
    }

    /// `turns` turns were settled at chain time `at`.
    pub fn advanced(&mut self, at: i64, turns: u64) {
        self.watching(at);
        if turns == 0 {
            return;
        }
        self.last = Some(self.last.map_or(at, |l| l.max(at)));
        match self.steps.back_mut() {
            Some(s) if s.0 >= at => s.1 += turns,
            _ => self.steps.push_back((at, turns)),
        }
        while self.steps.front().is_some_and(|s| s.0 <= at - PACE_SECS) {
            self.steps.pop_front();
        }
    }

    /// Takes in every Province's first unsettled turn as read at `now`.
    pub fn note(&mut self, now: i64, provinces: &[(Place, u32)]) {
        let mut turns = 0u64;
        for &(at, rn) in provinces {
            let o = self.seen.entry(at).or_insert(rn);
            // An older read never counts a turn twice.
            turns += u64::from(rn.saturating_sub(*o));
            *o = rn.max(*o);
        }
        self.turns += turns as f64 / provinces.len().max(1) as f64;
        self.advanced(now, turns);
    }

    /// Turns of the whole world settled since the watch began (one settled
    /// in half of its Provinces counts half).
    pub fn turns(&self) -> f64 {
        self.turns
    }

    /// How the world stands at `now` in turn `turn` of a season that ends
    /// at turn `end`; `None` without a Province.
    pub fn settling(
        &self,
        now: i64,
        turn: u32,
        end: Option<u32>,
        provinces: &[(Place, u32)],
    ) -> Option<Settling> {
        let mut next: Vec<(u32, Place)> = provinces.iter().map(|&(at, rn)| (rn, at)).collect();
        next.sort_unstable();
        let middle = next.get(next.len() / 2)?.0;
        let due = turn.min(end.unwrap_or(u32::MAX));
        let lag = |rn: u32| due.saturating_sub(rn);
        let since = self.last.or(self.first).unwrap_or(now);
        let pace = if lag(middle) <= LATE_TURNS {
            Pace::Ok
        } else if now - since >= STOPPED_TURNS * BELL_SECS {
            Pace::Stopped
        } else {
            Pace::Behind
        };
        let turns: u64 = self
            .steps
            .iter()
            .filter(|s| s.0 > now - PACE_SECS)
            .map(|s| s.1)
            .sum();
        Some(Settling {
            pace,
            turn,
            due,
            next: middle,
            provinces: next.len(),
            late: next.iter().filter(|x| lag(x.0) > LATE_TURNS).count(),
            worst: (next[0].1, next[0].0),
            per_hour: self
                .first
                .is_some_and(|f| now - f >= PACE_SECS)
                .then(|| turns as f64 / next.len() as f64),
            last: self.last,
        })
    }
}

#[cfg(test)]
mod tests {
    //! Numbers only: no key, no chain.
    use super::*;

    fn provinces(rn: &[u32]) -> Vec<(Place, u32)> {
        let at = |i: usize| Place {
            wide: false,
            p: i as i64,
            q: 0,
        };
        rn.iter().enumerate().map(|(i, &r)| (at(i), r)).collect()
    }

    /// One read of the Provinces at `now` in turn `turn`.
    fn read(l: &mut SettleLog, now: i64, turn: u32, end: Option<u32>, rn: &[u32]) -> Settling {
        let all = provinces(rn);
        l.note(now, &all);
        l.settling(now, turn, end, &all).unwrap()
    }

    #[test]
    fn says_the_last_settled_turn_the_lag_and_a_stop() {
        let mut l = SettleLog::default();
        assert!(l.settling(0, 5, None, &[]).is_none());
        let s = read(&mut l, 6_000, 10, None, &[9, 9, 9, 8]);
        assert_eq!((s.pace, s.lag(), s.late), (Pace::Ok, 1, 0));
        assert_eq!((s.through(), s.last), (8, None));
        // Four turns on, one Province left where it was.
        let some = [13, 12, 12, 8];
        let s = read(&mut l, 8_400, 14, None, &some);
        assert_eq!((s.pace, s.lag(), s.late), (Pace::Ok, 2, 1));
        assert_eq!((s.worst.0.to_string().as_str(), s.worst.1), ("(3,0)", 8));
        assert_eq!(s.per_hour, None, "an hour has not been watched");
        // Nobody moves: behind, then stopped.
        let s = read(&mut l, 9_600, 16, None, &some);
        assert_eq!((s.pace, s.lag()), (Pace::Behind, 4));
        // 4 + 3 + 3 + 0 turns of four Provinces in the last hour.
        assert_eq!(s.per_hour, Some(10.0 / 4.0));
        let s = read(&mut l, 10_200, 17, None, &some);
        assert_eq!((s.pace, s.last), (Pace::Stopped, Some(8_400)));
        assert!(s.words().contains("SETTLING HAS STOPPED"), "{}", s.words());
        // One Province moves on: behind, not stopped.
        let s = read(&mut l, 10_300, 17, None, &[14, 12, 12, 8]);
        assert_eq!(s.pace, Pace::Behind);
        // An older read of a Province counts nothing twice.
        read(&mut l, 10_310, 17, None, &some);
        let s = read(&mut l, 10_320, 17, None, &[14, 12, 12, 8]);
        assert_eq!(s.per_hour, Some(11.0 / 4.0));
        // An hour later the old steps no longer count.
        let s = read(&mut l, 14_000, 23, None, &[14, 12, 12, 8]);
        assert_eq!((s.pace, s.per_hour), (Pace::Stopped, Some(0.0)));
    }

    #[test]
    fn a_season_that_is_over_has_nothing_to_settle() {
        let mut l = SettleLog::default();
        for (now, turn) in [(99 * 600, 99), (500 * 600, 500)] {
            let s = read(&mut l, now, turn, Some(100), &[100, 100, 100]);
            assert_eq!((s.pace, s.lag(), s.late), (Pace::Ok, 0, 0));
        }
        // Left behind at its end it is.
        let s = read(
            &mut SettleLog::default(),
            500 * 600,
            500,
            Some(100),
            &[100, 90, 90],
        );
        assert_eq!((s.pace, s.lag(), s.late), (Pace::Behind, 10, 2));
    }

    /// The keeper prices a turn of the whole world by this count.
    #[test]
    fn counts_the_turns_of_the_whole_world() {
        let mut l = SettleLog::default();
        // The first read is where the count begins.
        l.note(0, &provinces(&[100, 100]));
        assert_eq!(l.turns(), 0.0);
        l.note(600, &provinces(&[103, 100]));
        assert_eq!(l.turns(), 1.5);
        // Neither an older read nor a new Province settles a turn.
        l.note(1_200, &provinces(&[101, 102, 900]));
        assert!((l.turns() - 1.5 - 2.0 / 3.0).abs() < 1e-9, "{}", l.turns());
    }

    /// The herald's use: advances from folded records, no reads.
    #[test]
    fn advances_alone_give_the_pace_and_the_last_time() {
        let mut l = SettleLog::default();
        l.watching(1_000);
        for t in 0..12 {
            l.advanced(1_000 + t * 600, 2);
        }
        l.advanced(1_000 + 11 * 600, 1); // a second transaction of a block
        let now = 1_000 + 11 * 600 + 5;
        let s = l.settling(now, 100, None, &provinces(&[90, 90])).unwrap();
        // Six ten-minute steps of 2 in the hour, and the 1.
        assert_eq!(s.per_hour, Some(13.0 / 2.0));
        assert_eq!((s.pace, s.last), (Pace::Behind, Some(1_000 + 11 * 600)));
        // Three turns without one: stopped.
        let s = l
            .settling(now + 1_800, 103, None, &provinces(&[90, 90]))
            .unwrap();
        assert_eq!(s.pace, Pace::Stopped);
        // Nothing seen yet, watched for three turns: stopped as well.
        let mut l = SettleLog::default();
        l.watching(0);
        let one = provinces(&[5]);
        assert_eq!(
            l.settling(1_799, 20, None, &one).unwrap().pace,
            Pace::Behind
        );
        assert_eq!(
            l.settling(1_800, 20, None, &one).unwrap().pace,
            Pace::Stopped
        );
    }
}
