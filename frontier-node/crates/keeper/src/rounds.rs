//! Verified drand rounds with their hints (offchain design §6.4).
//!
//! Each round is verified off chain against the season's pinned key before
//! any transaction carries it, so a bad beacon never costs a 345k-CU
//! transaction; its hash-to-curve hints (2 × 145 B, SP-V2) are computed once
//! and cached. A round the drand port does not serve yet is asked again at
//! most once per slot by the tick, and again on the keeper's idle ticks
//! inside that slot ([`Rounds::take_missed`], W6T-2): the round is public
//! from its time, not from the next slot (drand-replay answers 425 until it
//! has polled the chain's Clock, and a real drand publishes with no regard
//! to slot boundaries).

use std::collections::{BTreeMap, HashMap};

use fclient::beacon;
use fclient::ix::BeaconArg;
use fclient::ports::{Beacon, DrandPort};

pub struct Rounds {
    pub pk96: [u8; 96],
    cache: BTreeMap<u64, BeaconArg>,
    asked: HashMap<u64, u64>,
    /// Rounds a port served that did not verify (never used).
    pub bad: u64,
    /// Rounds served and verified.
    pub fetched: u64,
    keep: usize,
    /// keeper-pace (tests only): take every served round as verified, with
    /// empty hints. A key-free test of thousands of turns has no beacon
    /// anybody signed; nothing in it checks one.
    #[cfg(test)]
    pub(crate) unchecked: bool,
}

impl Rounds {
    pub fn new(pk96: [u8; 96]) -> Rounds {
        Rounds {
            pk96,
            cache: BTreeMap::new(),
            asked: HashMap::new(),
            bad: 0,
            fetched: 0,
            keep: 4_096,
            #[cfg(test)]
            unchecked: false,
        }
    }

    /// `QUICKNET_PK_HASH` of the key in use (the season pins it).
    pub fn pk_hash(&self) -> [u8; 32] {
        beacon::pk_hash(&self.pk96)
    }

    /// Whether a round asked for in `slot` was not served; the asks of that
    /// slot are forgotten, so the idle ticks of the same slot ask again.
    pub fn take_missed(&mut self, slot: u64) -> bool {
        let n = self.asked.len();
        self.asked.retain(|_, s| *s != slot);
        self.asked.len() != n
    }

    /// fix-ci-keeper-filter (tests only): put `arg` in the cache as if
    /// served and verified, so a key-free test (no drand test key) can plan
    /// the writes that carry a round. Nothing verifies it: only for tests
    /// that read the planned accounts, never a signature.
    #[cfg(test)]
    pub(crate) fn insert_unverified(&mut self, arg: BeaconArg) {
        self.cache.insert(arg.round, arg);
    }

    /// The served round `b` as an instruction carries it, if it is round
    /// `r` and verifies.
    fn verified(&self, r: u64, b: &Beacon) -> Option<BeaconArg> {
        #[cfg(test)]
        if self.unchecked {
            return Some(BeaconArg {
                round: r,
                sig48: b.sig48,
                hints: vec![0; fclient::ix::HINTS_LEN],
            });
        }
        (b.round == r && beacon::verify(r, &b.sig48, &self.pk96)).then(|| beacon::beacon_arg(b))
    }

    /// The verified round `r`, if published.
    pub async fn get<D: DrandPort>(&mut self, drand: &D, r: u64, slot: u64) -> Option<BeaconArg> {
        if let Some(a) = self.cache.get(&r) {
            return Some(a.clone());
        }
        if self.asked.get(&r) == Some(&slot) {
            return None;
        }
        self.asked.insert(r, slot);
        let b = drand.round(r).await.ok().flatten()?;
        let Some(arg) = self.verified(r, &b) else {
            self.bad += 1;
            return None;
        };
        self.fetched += 1;
        self.asked.remove(&r);
        self.cache.insert(r, arg.clone());
        while self.cache.len() > self.keep {
            let first = *self.cache.keys().next().expect("non-empty");
            self.cache.remove(&first);
        }
        if self.asked.len() > self.keep {
            self.asked.clear();
        }
        Some(arg)
    }
}
