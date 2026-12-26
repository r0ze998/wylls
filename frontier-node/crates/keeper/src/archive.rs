//! Archive duty (M1 contract §5.8, §8.2 "Archive"; I-44, I-49).
//!
//! 48 h after an anchor landed (`A + archive_after`), `ArchiveAnchors`
//! moves up to 8 bells of one region-half-day into its AnchorArchive (v1.3:
//! one archive per region and `part = bell / 72`) — the program sets the tombstone and archived bits first,
//! stores `{a_off, seed, sig}`, then closes each anchor **to its `rent_to`**,
//! the keeper payer that created it (I-49: the pool refills). Once a bell is
//! archived its seed caches close to their own `rent_to` (`CloseSeedCache`,
//! class N). The instructions are W4-B's; against a program that answers
//! `NotImplemented` the duty stops and reports it.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use solana_address::Address;

use fclient::abi::{tag, Class};
use fclient::addr::archive_part;
use fclient::ix::{self, ArchiveItem};

use fclient::addr::Addresses;
use fclient::decode::SeedCache;
use fclient::ports::{ChainPort, PortResult};

use crate::beacon::{AnchorInfo, BeaconDuty};
use crate::engine::{BuildCtx, Engine, WriteSpec};
use crate::journal::Journal;
use crate::Tick;

/// Bells per ArchiveAnchors transaction (§5.8).
pub const ARCHIVE_BATCH: usize = 8;
/// Archives read in one request ([`ArchiveDuty::look_for_archives`]; 6 KiB
/// each): those of all regions in two half days.
const ARCHIVES_PER_LOOK: usize = 32;

/// One ArchiveAnchors transaction to send.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ArchiveBatch {
    pub region: u8,
    /// The archive part (half day, `bell / 72`, v1.3).
    pub part: u32,
    pub items: Vec<ArchiveItem>,
}

/// Groups every archivable anchor (`now ≥ A + archive_after`, its seed cache
/// known, not archived yet) by region and archive part, in bell order, ≤ 8
/// per batch.
pub fn plan_archive(
    anchors: &BTreeMap<(u32, u8), AnchorInfo>,
    now: i64,
    archive_after: u32,
) -> Vec<ArchiveBatch> {
    let mut by: BTreeMap<(u8, u32), Vec<ArchiveItem>> = BTreeMap::new();
    for (&(b, r), a) in anchors {
        if a.archived || a.a + archive_after as i64 > now {
            continue;
        }
        let Some(c) = a.cache else { continue };
        by.entry((r, archive_part(b)))
            .or_default()
            .push(ArchiveItem {
                bell: b,
                cache_nonce: c.nonce,
                anchor_rent_to: a.rent_to,
            });
    }
    let mut out = vec![];
    for ((region, part), mut items) in by {
        items.sort_by_key(|i| i.bell);
        for chunk in items.chunks(ARCHIVE_BATCH) {
            out.push(ArchiveBatch {
                region,
                part,
                items: chunk.to_vec(),
            });
        }
    }
    out
}

pub fn batch_key(b: &ArchiveBatch) -> String {
    format!(
        "archive:{}:{}:{}",
        b.region,
        b.part,
        b.items.first().map_or(0, |i| i.bell)
    )
}

#[derive(Default)]
pub struct ArchiveDuty {
    /// The program has no ArchiveAnchors yet (99).
    pub unsupported: bool,
    /// Bells archived by a landed batch, per region: `(bell, cache nonce, cache rent_to)`.
    pub to_close: Vec<(u32, u8, u8, Address)>,
    pub archived_bells: u64,
    pub caches_closed: u64,
    /// The bells of every batch sent, by write key.
    batches: std::collections::HashMap<String, (u8, Vec<u32>)>,
    /// verify-pr333: `(bell, region)` of batches the program refused with
    /// `NoAnchor`, to read again: an anchor of theirs is gone, archived by
    /// a batch this process does not track (one a previous process sent
    /// that landed after the restart's first read, or another keeper's).
    pub recheck: Vec<(u32, u8)>,
    /// fix-fkfs2: `(bell, region, nonce of the archived cache)` archived
    /// this process, whose other caches (a nonce switch that landed twice)
    /// are to be looked for once ([`crate::beacon::BeaconDuty::dup_suspects`]).
    pub dup_check: Vec<(u32, u8, u8)>,
    /// Second caches found and queued to close (metrics, tests).
    pub dup_caches: u64,
    /// `getMultipleAccounts` requests (≤ 100 keys) spent looking for them.
    pub dup_requests: u64,
    /// keeper-reserve: the archives, `(region, part)`, known to be on chain.
    /// A batch into one of them creates no account.
    there: BTreeSet<(u8, u32)>,
    /// The archives looked for once ([`Self::look_for_archives`]).
    looked: BTreeSet<(u8, u32)>,
}

impl ArchiveDuty {
    /// Remembers which bells the batch sent under its key carries.
    pub fn track(&mut self, b: &ArchiveBatch) {
        self.batches.insert(
            batch_key(b),
            (b.region, b.items.iter().map(|i| i.bell).collect()),
        );
    }

    pub fn plan(
        &mut self,
        t: &Tick<'_>,
        anchors: &BTreeMap<(u32, u8), AnchorInfo>,
        engine: &mut Engine,
    ) {
        if self.unsupported || !t.cfg.has_role("archive") {
            return;
        }
        for batch in plan_archive(anchors, t.now, t.clock.archive_after) {
            let (a, (r, d, items)) = (
                t.addrs.clone(),
                (batch.region, batch.part, batch.items.clone()),
            );
            let key = batch_key(&batch);
            let added = engine.ensure(
                WriteSpec {
                    key: key.clone(),
                    kind: "archive",
                    tag: tag::ARCHIVE_ANCHORS,
                    class: Class::D,
                    bell: batch.items.first().map(|i| i.bell),
                    region: Some(batch.region),
                    build: Arc::new(move |c: &BuildCtx| {
                        vec![ix::archive_anchors(&a, c.payer, r, d, &items)]
                    }),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                t.slot,
            );
            if added {
                // The builder carries exactly these bells; a later plan may
                // group more under the same key only once this one is done.
                self.track(&batch);
            }
            // keeper-reserve: it brings back 1.4 M lamports a bell for the
            // price of a fee. Priced like the first batch of its half day,
            // it waited for a wallet with 16.5 M, and a keeper short of money
            // never got its own rent back.
            if self.there.contains(&(batch.region, batch.part)) {
                engine.set_front(&key, 0);
            }
        }
        for &(bell, region, nonce, rent_to) in &self.to_close {
            let a = t.addrs.clone();
            engine.ensure(
                WriteSpec {
                    key: format!("close-seed:{bell}:{region}:{nonce}"),
                    kind: "close-seed",
                    tag: tag::CLOSE_SEED_CACHE,
                    class: Class::N,
                    bell: Some(bell),
                    region: Some(region),
                    build: Arc::new(move |c: &BuildCtx| {
                        vec![ix::close_seed_cache(
                            &a, c.payer, bell, region, nonce, rent_to,
                        )]
                    }),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                t.slot,
            );
        }
    }

    /// A batch landed: its anchors are archived; their caches may close.
    pub fn on_landed(&mut self, key: &str, anchors: &mut BTreeMap<(u32, u8), AnchorInfo>) {
        if key.starts_with("archive:") {
            // Exactly the bells that batch carried.
            let Some((region, bells)) = self.batches.remove(key) else {
                return;
            };
            self.there
                .extend(bells.iter().map(|&b| (region, archive_part(b))));
            for b in bells {
                if let Some(a) = anchors.get_mut(&(b, region)) {
                    if a.archived {
                        continue;
                    }
                    a.archived = true;
                    self.archived_bells += 1;
                    if let Some(c) = a.cache {
                        self.to_close.push((b, region, c.nonce, c.rent_to));
                        self.dup_check.push((b, region, c.nonce));
                    }
                }
            }
        } else if let Some(rest) = key.strip_prefix("close-seed:") {
            let p: Vec<u32> = rest.split(':').filter_map(|x| x.parse().ok()).collect();
            if let [b, r, n] = p[..] {
                self.to_close
                    .retain(|x| !(x.0 == b && x.1 == r as u8 && x.2 == n as u8));
                self.caches_closed += 1;
            }
        }
    }

    /// A batch was refused. With `NoAnchor` one of its anchors is already
    /// archived: re-read them all ([`Self::recheck`]) instead of sending the
    /// same bells again and again (verify-pr333).
    pub fn on_failed(&mut self, key: &str, code: Option<u32>) {
        if key.starts_with("archive:") && code == Some(fclient::abi::err::NO_ANCHOR) {
            if let Some((region, bells)) = self.batches.remove(key) {
                self.recheck.extend(bells.into_iter().map(|b| (b, region)));
            }
        }
    }

    /// The anchor of `(b, region)` is gone from the chain: only an archive
    /// closes one, so it is archived and its seed cache may close.
    pub fn on_gone(&mut self, b: u32, region: u8, anchors: &mut BTreeMap<(u32, u8), AnchorInfo>) {
        if let Some(a) = anchors.get_mut(&(b, region)) {
            if a.archived {
                return;
            }
            a.archived = true;
            self.archived_bells += 1;
            self.there.insert((region, archive_part(b)));
            if let Some(c) = a.cache {
                if !self
                    .to_close
                    .iter()
                    .any(|x| x.0 == b && x.1 == region && x.2 == c.nonce)
                {
                    self.to_close.push((b, region, c.nonce, c.rent_to));
                }
                self.dup_check.push((b, region, c.nonce));
            }
        }
    }

    /// keeper-reserve: which archives the due batches go into are on chain
    /// already. Each is read once; the rest this process learns from its own
    /// batches. A failed read is made again next pass.
    pub async fn look_for_archives<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        anchors: &BTreeMap<(u32, u8), AnchorInfo>,
    ) -> PortResult<()> {
        if self.unsupported || !t.cfg.has_role("archive") {
            return Ok(());
        }
        let due: BTreeSet<(u8, u32)> = plan_archive(anchors, t.now, t.clock.archive_after)
            .iter()
            .map(|b| (b.region, b.part))
            .filter(|k| !self.looked.contains(k) && !self.there.contains(k))
            .take(ARCHIVES_PER_LOOK)
            .collect();
        if due.is_empty() {
            return Ok(());
        }
        let keys: Vec<Address> = due.iter().map(|&(r, p)| t.addrs.archive(r, p)).collect();
        let got = port.accounts(&keys, 0).await?;
        for (k, acct) in due.into_iter().zip(got) {
            self.looked.insert(k);
            if acct.is_some_and(|a| a.owner == t.addrs.program && a.lamports > 0) {
                self.there.insert(k);
            }
        }
        Ok(())
    }

    /// A second live cache of an archived bell (fix-fkfs2): closed like the
    /// first, once (a cache already queued is not queued again).
    pub fn close_dup(&mut self, b: u32, region: u8, nonce: u8, rent_to: Address) {
        if !self
            .to_close
            .iter()
            .any(|x| x.0 == b && x.1 == region && x.2 == nonce)
        {
            self.to_close.push((b, region, nonce, rent_to));
            self.dup_caches += 1;
        }
    }

    /// fix-fkfs2: for the bells archived since the last call
    /// ([`Self::dup_check`]), reads the nonces that may hold a second cache
    /// ([`BeaconDuty::dup_suspects`]: none in the one-cache case, so no
    /// request) once, and queues the live ones to close. On a failed read
    /// the same bells are looked at again next pass.
    pub async fn look_for_second_caches<P: ChainPort>(
        &mut self,
        beacon: &BeaconDuty,
        port: &P,
        addrs: &Addresses,
        journal: Option<&Journal>,
    ) -> PortResult<()> {
        if self.dup_check.is_empty() {
            return Ok(());
        }
        let checks = std::mem::take(&mut self.dup_check);
        let ns: Vec<(u32, u8, u8)> = checks
            .iter()
            .flat_map(|&(b, r, p)| {
                beacon
                    .dup_suspects(b, r, p, journal)
                    .into_iter()
                    .map(move |n| (b, r, n))
            })
            .collect();
        if ns.is_empty() {
            return Ok(());
        }
        let keys: Vec<Address> = ns
            .iter()
            .map(|&(b, r, n)| addrs.seed_cache(b, r, n))
            .collect();
        self.dup_requests += keys.len().div_ceil(100) as u64;
        let got = match port.accounts(&keys, 0).await {
            Ok(got) => got,
            Err(e) => {
                self.dup_check = checks;
                return Err(e);
            }
        };
        for (&(b, r, n), acct) in ns.iter().zip(got) {
            let Some(c) = acct
                .filter(|a| a.owner == addrs.program && a.lamports > 0)
                .and_then(|a| SeedCache::decode(&a.data).ok())
            else {
                continue;
            };
            if c.bell == b && c.region == r && c.nonce == n {
                self.close_dup(b, r, n, c.rent_to);
            }
        }
        Ok(())
    }

    pub fn on_dead(&mut self, key: &str, code: Option<u32>) -> bool {
        if (key.starts_with("archive:") || key.starts_with("close-seed:"))
            && code == Some(fclient::abi::err::NOT_IMPLEMENTED)
        {
            self.unsupported = true;
            return true;
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::beacon::CacheInfo;

    fn info(a: i64, cache: bool, payer: u8) -> AnchorInfo {
        AnchorInfo {
            a,
            slot: 1,
            round: 1,
            rent_to: Address::new_from_array([payer; 32]),
            cache: cache.then_some(CacheInfo {
                nonce: payer,
                rent_to: Address::new_from_array([payer + 1; 32]),
                slot: 2,
            }),
            archived: false,
        }
    }

    /// Only anchors 48 h old with a known cache, grouped by region and half
    /// day (v1.3), ≤ 8
    /// bells per transaction, each item carrying the anchor's own `rent_to`
    /// (the payer that created it gets its rent back, I-49).
    #[test]
    fn archive_batches_by_region_day_with_the_creating_payer() {
        let t0 = 1_000_000i64;
        let mut m = BTreeMap::new();
        for b in 140..155u32 {
            m.insert((b, 3u8), info(t0 + 600 * b as i64, b != 150, b as u8));
        }
        m.insert((141, 4), info(t0 + 600 * 141, true, 9));
        let now = t0 + 600 * 152 + 172_800; // bells ≤ 152 are 48 h old
        let plan = plan_archive(&m, now, 172_800);
        let shape: Vec<(u8, u32, Vec<u32>)> = plan
            .iter()
            .map(|b| (b.region, b.part, b.items.iter().map(|i| i.bell).collect()))
            .collect();
        assert_eq!(
            shape,
            vec![
                (3, 1, vec![140, 141, 142, 143]),
                (3, 2, vec![144, 145, 146, 147, 148, 149, 151, 152]),
                (4, 1, vec![141]),
            ],
            "150 has no cache yet; 153+ are younger than 48 h"
        );
        assert!(plan.iter().flat_map(|b| &b.items).all(|i| i.anchor_rent_to
            == Address::new_from_array([i.bell as u8; 32])
            || i.bell == 141));
        let mut d = ArchiveDuty::default();
        d.on_landed(&batch_key(&plan[1]), &mut m);
        assert_eq!(d.archived_bells, 0, "an unknown batch marks nothing");
        d.track(&plan[1]);
        d.on_landed(&batch_key(&plan[1]), &mut m);
        assert_eq!(d.archived_bells, 8);
        assert_eq!(d.to_close.len(), 8);
        // fix-fkfs2: the landed batch's bells, with the nonce it archived.
        assert_eq!(
            d.dup_check,
            plan[1]
                .items
                .iter()
                .map(|i| (i.bell, 3u8, i.cache_nonce))
                .collect::<Vec<_>>()
        );
        assert!(
            plan_archive(&m, now, 172_800).iter().all(|b| b.part == 1),
            "archived bells are not planned again"
        );
    }

    /// verify-pr333: a batch refused with NoAnchor is read again rather
    /// than resent; an anchor found gone is archived once and its cache
    /// queued once; other refusals and unknown batches change nothing.
    #[test]
    fn no_anchor_refusal_rechecks_the_batch_and_gone_anchors_close_once() {
        let t0 = 1_000_000i64;
        let mut m = BTreeMap::new();
        for b in 96..104u32 {
            m.insert((b, 9u8), info(t0 + 600 * b as i64, true, b as u8));
        }
        let now = t0 + 600 * 104 + 172_800;
        let plan = plan_archive(&m, now, 172_800);
        assert_eq!(plan.len(), 1);
        let mut d = ArchiveDuty::default();
        d.track(&plan[0]);
        let key = batch_key(&plan[0]);
        d.on_failed(&key, Some(fclient::abi::err::SEED_NOT_READY));
        assert!(
            d.recheck.is_empty(),
            "only NoAnchor means an anchor is gone"
        );
        d.on_failed("close-seed:1:2:3", Some(fclient::abi::err::NO_ANCHOR));
        assert!(d.recheck.is_empty());
        d.on_failed(&key, Some(fclient::abi::err::NO_ANCHOR));
        assert_eq!(d.recheck, (96..104).map(|b| (b, 9u8)).collect::<Vec<_>>());
        d.on_failed(&key, Some(fclient::abi::err::NO_ANCHOR));
        assert_eq!(d.recheck.len(), 8, "the batch is forgotten once refused");
        // 100..104 were archived by a batch this process did not send.
        for b in 100..104 {
            d.on_gone(b, 9, &mut m);
            d.on_gone(b, 9, &mut m);
        }
        d.on_gone(500, 9, &mut m);
        assert_eq!(d.archived_bells, 4);
        assert_eq!(d.to_close.len(), 4, "one close per cache");
        assert_eq!(
            d.dup_check,
            (100..104).map(|b| (b, 9u8, b as u8)).collect::<Vec<_>>(),
            "fix-fkfs2: each archived bell is looked at for a second cache once"
        );
        let next = plan_archive(&m, now, 172_800);
        assert_eq!(
            next.iter()
                .flat_map(|b| b.items.iter().map(|i| i.bell))
                .collect::<Vec<_>>(),
            vec![96, 97, 98, 99],
            "the bells still on chain go out again, the gone ones not"
        );
    }
}
