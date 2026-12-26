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
//!
//! keeper-pace: a bell of every region falls due each turn, and a keeper that
//! archived it at once sent 16 batches of one bell and 16 closes a turn, a
//! quarter of all its transactions. A batch now waits until it is full (or
//! [`FILL_WAIT`] has passed) and one transaction closes its caches: four a
//! turn.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use solana_address::Address;

use fclient::abi::{tag, Class, BELL_SECS};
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
/// Caches per CloseSeedCache transaction: those of one archive batch. They
/// name the same archive; eight take 930 bytes.
pub const CLOSE_BATCH: usize = ARCHIVE_BATCH;
/// How long after its oldest bell fell due a batch goes although it is not
/// full: the eight turns eight bells take, and the end of a part (72 bells,
/// nine batches) never waits. The rent of a bell comes back 3.5 turns later
/// on average, out of 288.
const FILL_WAIT: i64 = ARCHIVE_BATCH as i64 * BELL_SECS;
/// New transactions of each kind a pass plans at the most. Every region's
/// batch fills in the same turn, and two days after a catch-up hundreds are
/// due at once: in one pass they would hold the next one back for minutes,
/// and with it the reveals of the turn. Nothing waits for an archive.
const NEW_A_PASS: usize = 8;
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

/// Whether `b` goes now: full, or one of its bells could have gone for
/// [`FILL_WAIT`]. keeper-rent: that is since its cache is there, too. The seeds
/// of a catch-up's anchors are posted when their archives are due, and each
/// anchor went alone as soon as it had its own.
fn ripe(
    b: &ArchiveBatch,
    anchors: &BTreeMap<(u32, u8), AnchorInfo>,
    (slot, now): (u64, i64),
    archive_after: u32,
) -> bool {
    let waited = |i: &ArchiveItem| {
        let Some(a) = anchors.get(&(i.bell, b.region)) else {
            return false;
        };
        let since = |s: u64| slot.saturating_sub(s) as i64;
        let cached = a.cache.map_or(0, |c| since(c.slot));
        // (in seconds: a slot is as long as those since the anchor were)
        let cached = (now - a.a) * cached / since(a.slot).max(1);
        cached.min(now - a.a - i64::from(archive_after)) >= FILL_WAIT
    };
    b.items.len() >= ARCHIVE_BATCH || b.items.iter().any(waited)
}

/// One of each region, then a second one of each, …: a region whose
/// transactions the program refuses for good takes its share of a pass and
/// no more. (Region by region, a refused region 0 was asked first in every
/// pass, and the others never got a turn.) keeper-rent: the region with the
/// oldest `bell` first. (By number, regions 8 to 15 had no turn for as long as
/// the others had something new in every pass.)
fn in_turns<T>(by_region: BTreeMap<u8, Vec<T>>, bell: impl Fn(&T) -> u32) -> Vec<T> {
    let mut regions: Vec<_> = by_region.into_values().collect();
    regions.sort_by_key(|r| r.first().map(&bell));
    let mut regions: Vec<_> = regions.into_iter().map(Vec::into_iter).collect();
    let mut out = vec![];
    loop {
        let had = out.len();
        out.extend(regions.iter_mut().filter_map(|r| r.next()));
        if out.len() == had {
            return out;
        }
    }
}

pub fn batch_key(b: &ArchiveBatch) -> String {
    format!(
        "archive:{}:{}:{}",
        b.region,
        b.part,
        b.items.first().map_or(0, |i| i.bell)
    )
}

/// A seed cache to close: `(bell, region, nonce, its rent_to)`.
type Close = (u32, u8, u8, Address);

/// The caches a CloseSeedCache write names, `(bell, region, nonce)`:
/// `close-seed:b:r:n`, several in one transaction `close-seed:b:r:n:b:r:n…`.
fn caches_of(key: &str) -> Vec<(u32, u8, u8)> {
    let rest = key.strip_prefix("close-seed:").unwrap_or("");
    let n: Vec<u32> = rest.split(':').filter_map(|x| x.parse().ok()).collect();
    n.chunks_exact(3)
        .map(|c| (c[0], c[1] as u8, c[2] as u8))
        .collect()
}

#[derive(Default)]
pub struct ArchiveDuty {
    /// The program has no ArchiveAnchors yet (99).
    pub unsupported: bool,
    /// The seed caches of archived bells, to close.
    pub to_close: Vec<Close>,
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
    /// Caches each closed in a transaction of its own ([`Self::split`]).
    close_alone: BTreeSet<(u32, u8, u8)>,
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
        let after = t.clock.archive_after;
        let mut due: BTreeMap<u8, Vec<ArchiveBatch>> = BTreeMap::new();
        for batch in plan_archive(anchors, t.now, after) {
            if ripe(&batch, anchors, (t.slot, t.now), after) {
                due.entry(batch.region).or_default().push(batch);
            }
        }
        let mut room = NEW_A_PASS;
        for batch in in_turns(due, |b| b.items[0].bell) {
            if room == 0 {
                break;
            }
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
                room -= 1;
            }
            // keeper-reserve: it brings back 1.4 M lamports a bell for the
            // price of a fee. Priced like the first batch of its half day,
            // it waited for a wallet with 16.5 M, and a keeper short of money
            // never got its own rent back.
            if self.there.contains(&(batch.region, batch.part)) {
                engine.set_front(&key, 0);
            }
        }
        let cu = engine.budgets.get(tag::CLOSE_SEED_CACHE).cu_limit;
        let mut room = NEW_A_PASS;
        for group in self.closes(engine) {
            if room == 0 {
                break;
            }
            let (a, n) = (t.addrs.clone(), group.len() as u32);
            let (bell, region) = (group[0].0, group[0].1);
            let names: Vec<String> = group
                .iter()
                .map(|(b, r, n, _)| format!("{b}:{r}:{n}"))
                .collect();
            let key = format!("close-seed:{}", names.join(":"));
            let added = engine.ensure(
                WriteSpec {
                    key: key.clone(),
                    kind: "close-seed",
                    tag: tag::CLOSE_SEED_CACHE,
                    class: Class::N,
                    bell: Some(bell),
                    region: Some(region),
                    build: Arc::new(move |c: &BuildCtx| {
                        group
                            .iter()
                            .map(|&(b, r, n, to)| ix::close_seed_cache(&a, c.payer, b, r, n, to))
                            .collect::<Vec<_>>()
                    }),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                t.slot,
            );
            if added {
                engine.set_cu_limit(&key, n * cu);
                room -= 1;
            }
        }
    }

    /// The caches to close, one group per transaction: up to
    /// [`CLOSE_BATCH`] of one region and archive part, in bell order (a
    /// restarted keeper names the same ones and adopts what was sent).
    /// Those of a close still in `engine` are left out.
    fn closes(&self, engine: &Engine) -> Vec<Vec<Close>> {
        let mut by: BTreeMap<(u8, u32), Vec<Close>> = BTreeMap::new();
        let mut out: BTreeMap<u8, Vec<Vec<Close>>> = BTreeMap::new();
        if self.to_close.is_empty() {
            return vec![];
        }
        let keys = engine.pending_keys();
        let sent: BTreeSet<(u32, u8, u8)> = keys.iter().flat_map(|k| caches_of(k)).collect();
        for &c in &self.to_close {
            let name = (c.0, c.1, c.2);
            if sent.contains(&name) {
                continue;
            }
            if self.close_alone.contains(&name) {
                out.entry(c.1).or_default().push(vec![c]);
            } else {
                by.entry((c.1, archive_part(c.0))).or_default().push(c);
            }
        }
        for ((region, _), mut group) in by {
            group.sort_by_key(|c| (c.0, c.2));
            let groups = group.chunks(CLOSE_BATCH).map(<[_]>::to_vec);
            out.entry(region).or_default().extend(groups);
        }
        in_turns(out, |g| g[0].0)
    }

    /// The answer to a transaction of several closes is one cache's: a
    /// refusal, or that it is closed already. None of them was closed then,
    /// and each goes alone from now on. False: `key` is no such transaction.
    pub fn split(&mut self, key: &str) -> bool {
        let caches = caches_of(key);
        if caches.len() < 2 {
            return false;
        }
        self.close_alone.extend(caches);
        true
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
        } else if key.starts_with("close-seed:") {
            let closed = caches_of(key);
            self.to_close.retain(|x| !closed.contains(&(x.0, x.1, x.2)));
            self.close_alone.retain(|x| !closed.contains(x));
            self.caches_closed += closed.len() as u64;
        }
    }

    /// A batch was refused. With `NoAnchor` one of its anchors is already
    /// archived: re-read them all ([`Self::recheck`]) instead of sending the
    /// same bells again and again (verify-pr333).
    pub fn on_failed(&mut self, key: &str, code: Option<u32>) {
        if self.split(key) {
            return;
        }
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
    use crate::config::KeeperConfig;
    use crate::engine::EngineParams;
    use crate::testkit;
    use fclient::budgets::Budgets;
    use fclient::clock::SeasonClock;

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

    /// A keeper's archive duty in a world whose genesis is 0 (no key, no
    /// chain: only what it plans).
    struct World {
        season: fclient::decode::Season,
        addrs: Addresses,
        cfg: KeeperConfig,
        engine: Engine,
        duty: ArchiveDuty,
        anchors: BTreeMap<(u32, u8), AnchorInfo>,
        slot: u64,
    }

    impl World {
        /// `regions` with the anchors and caches of `bells`, each posted 5 s
        /// after its bell.
        fn new(regions: std::ops::Range<u8>, bells: std::ops::Range<u32>) -> World {
            let program = Address::new_from_array([0x5F; 32]);
            let season = testkit::season(0, 100_000, &fclient::beacon::quicknet_info());
            World {
                season,
                addrs: Addresses::new(program, 7),
                cfg: KeeperConfig::new(program, 7, Address::new_from_array([0xBE; 32])),
                engine: Engine::new(Budgets::canonical(), EngineParams::default()),
                duty: ArchiveDuty::default(),
                anchors: regions
                    .flat_map(|r| bells.clone().map(move |b| (b, r)))
                    .map(|(b, r)| ((b, r), info(600 * (i64::from(b) + 1) + 5, true, b as u8)))
                    .collect(),
                slot: 0,
            }
        }

        /// The duty plans, `turn` turns after genesis.
        fn plan(&mut self, turn: u32) {
            let t = Tick {
                slot: self.slot,
                now: i64::from(turn) * 600 + 10,
                season: &self.season,
                clock: SeasonClock::from_season(&self.season),
                addrs: &self.addrs,
                cfg: &self.cfg,
            };
            self.duty.plan(&t, &self.anchors, &mut self.engine);
        }

        /// One pass `turn` turns after genesis: the writes it added.
        fn pass(&mut self, turn: u32) -> Vec<String> {
            self.slot += 100;
            let had = self.engine.pending_keys();
            self.plan(turn);
            let mut new = self.engine.pending_keys();
            new.retain(|k| !had.contains(k));
            new.sort();
            new
        }

        /// The chain ran `key`.
        fn lands(&mut self, key: &str) {
            let done = crate::engine::CancelReason::ChainStateObserved;
            self.engine.cancel(key, done);
            self.duty.on_landed(key, &mut self.anchors);
        }

        /// Whole passes of one minute at `turn`, on a chain that refuses
        /// for good what names an archive of `regions`, until the others
        /// have nothing `left`: how many.
        async fn passes(
            &mut self,
            turn: u32,
            regions: std::ops::Range<u8>,
            left: impl Fn(&World, u8) -> bool,
        ) -> usize {
            use crate::engine::Outcome;
            use frontier_abi::error::FrontierError;
            let port = testkit::FakePort::default();
            let mut payers = testkit::fake_payers(&self.cfg, &Budgets::canonical());
            for k in payers.all_addresses() {
                let mut a = testkit::acct(fclient::addr::system_program(), vec![]);
                a.lamports = 10_000_000_000;
                port.put(k, a);
            }
            payers.refresh(&port, self.slot).await.unwrap();
            let refused: BTreeSet<Address> = (regions.clone())
                .flat_map(|r| (0..8).map(move |p| (r, p)))
                .map(|(r, p)| self.addrs.archive(r, p))
                .collect();
            for n in 0..400 {
                if !(0..16).any(|r| !regions.contains(&r) && left(self, r)) {
                    return n;
                }
                self.slot += 250;
                self.engine.begin_pass(self.slot);
                let mut r = self.engine.poll(&port, None, self.slot).await;
                for (k, o) in std::mem::take(&mut r.outcomes) {
                    match o {
                        Outcome::Landed { .. } => self.duty.on_landed(&k, &mut self.anchors),
                        Outcome::Failed { code, .. } => self.duty.on_failed(&k, code),
                        o => panic!("{k}: {o:?}"),
                    }
                }
                self.plan(turn);
                let (e, slot) = (&mut self.engine, self.slot);
                e.send(&port, &mut payers, None, slot, &mut r).await;
                let sent = std::mem::take(&mut *port.sent.lock().unwrap());
                assert!(sent.len() <= 2 * NEW_A_PASS, "{} a pass", sent.len());
                for t in sent {
                    let bad = t.message.account_keys.iter().any(|k| refused.contains(k));
                    let answer = fclient::ports::Status {
                        slot: self.slot,
                        err: bad.then(|| "InstructionError(2, Custom)".into()),
                        code: bad.then_some(FrontierError::BadAccount.code()),
                    };
                    let sig = fclient::tx::signature(&t);
                    port.statuses.lock().unwrap().insert(sig, answer);
                }
            }
            panic!("not in 400 passes");
        }
    }

    /// The first bell falls due at turn 289 and the eighth at 296: one batch
    /// goes, not eight. Its caches close in one transaction. A batch that
    /// cannot fill goes eight turns after its oldest bell fell due.
    #[test]
    fn fkc_pace_an_archive_waits_until_it_is_full() {
        let mut w = World::new(3..4, 0..11);
        for turn in 280..296 {
            assert!(w.pass(turn).is_empty(), "turn {turn}");
        }
        assert_eq!(w.pass(296), ["archive:3:0:0"]);
        assert!(w.pass(296).is_empty(), "once");
        w.lands("archive:3:0:0");
        assert_eq!(w.duty.archived_bells, 8);
        let close = "close-seed:0:3:0:1:3:1:2:3:2:3:3:3:4:3:4:5:3:5:6:3:6:7:3:7";
        assert_eq!(w.pass(297), [close]);
        assert!(w.pass(298).is_empty(), "sent, not landed");
        w.lands(close);
        assert_eq!((w.duty.caches_closed, w.duty.to_close.len()), (8, 0));
        // Bells 8, 9 and 10, due since turn 297: no ninth comes.
        for turn in 299..305 {
            assert!(w.pass(turn).is_empty(), "turn {turn}");
        }
        assert_eq!(w.pass(305), ["archive:3:0:8"]);
    }

    /// The batches of 16 regions go in two passes, a backlog of 288 in 36:
    /// none of them holds the next pass back for minutes.
    #[test]
    fn fkc_pace_a_pass_plans_few_archives() {
        let mut w = World::new(0..16, 0..144);
        let mut sent = vec![];
        for _ in 0..36 {
            let new = w.pass(500);
            assert_eq!(new.len(), NEW_A_PASS, "{new:?}");
            sent.extend(new);
        }
        assert!(w.pass(500).is_empty());
        sent.iter().for_each(|k| w.lands(k));
        assert_eq!(w.duty.archived_bells, 16 * 144);
        // Their caches: the same number of transactions, as few a pass.
        assert_eq!(w.pass(501).len(), NEW_A_PASS);
        for _ in 0..40 {
            for k in w.engine.pending_keys() {
                w.lands(&k);
            }
            w.pass(501);
        }
        assert_eq!((w.duty.caches_closed, w.duty.to_close.len()), (2_304, 0));
    }

    /// keeper-rent: two days after a catch-up the seeds of its anchors come a
    /// few a pass, the oldest first. An archive takes eight of them all the
    /// same, and every region has its turn. What does not fill one waits for
    /// eight turns.
    #[test]
    fn fkc_pace_late_seeds_fill_the_archives_of_every_region() {
        let mut w = World::new(0..16, 0..67);
        w.slot = 1_000_000;
        for a in w.anchors.values_mut() {
            a.cache = None;
        }
        let late: Vec<_> = w.anchors.keys().copied().collect();
        let mut archives = 0;
        let mut pass = |w: &mut World| {
            let new = w.pass(500);
            archives += new.iter().filter(|k| k.starts_with("archive:")).count();
            for k in w.engine.pending_keys() {
                w.lands(&k);
            }
            archives
        };
        for seeds in late.chunks(16) {
            for &(b, r) in seeds {
                let cache = CacheInfo {
                    slot: w.slot,
                    ..info(0, true, b as u8).cache.expect("a cache")
                };
                w.anchors.get_mut(&(b, r)).expect("an anchor").cache = Some(cache);
            }
            pass(&mut w);
            for r in 0..16 {
                let open = |(k, a): &(&(u32, u8), &AnchorInfo)| k.1 == r && !a.archived;
                let cached = w
                    .anchors
                    .iter()
                    .filter(open)
                    .filter(|x| x.1.cache.is_some());
                assert!(cached.count() < 16, "region {r} waits");
            }
        }
        assert_eq!((pass(&mut w), pass(&mut w)), (16 * 8, 16 * 8), "three wait");
        w.slot += 20_000; // (a slot is a quarter of a second here)
        assert_eq!((pass(&mut w), pass(&mut w)), (16 * 8 + 8, 16 * 9));
        for _ in 0..8 {
            pass(&mut w);
        }
        assert_eq!(
            (w.duty.archived_bells, w.duty.caches_closed),
            (1_072, 1_072)
        );
    }

    /// keeper-rent: the region with the oldest turn goes first, whatever its
    /// number.
    #[test]
    fn fkc_rent_the_region_with_the_oldest_turn_goes_first() {
        let due = BTreeMap::from([(0, vec![7, 8]), (3, vec![5]), (15, vec![2, 9])]);
        assert_eq!(in_turns(due, |bell| *bell), [2, 5, 7, 9, 8]);
    }

    /// The program refuses everything of some regions for good, and the
    /// others lose no more than their share of the passes: region 0 (18
    /// batches of each region, 270 to go, 8 a pass), then half of them (9 of
    /// each region, 72 to go; one landing opens the kind, the next four
    /// refusals close it again). Asked region by region, no batch of
    /// another region went out in 400 passes. The same for the closes.
    #[tokio::test]
    async fn fkc_pace_a_region_refused_for_good_takes_its_share_only() {
        let world = |bells: std::ops::Range<u32>| {
            let mut w = World::new(0..16, bells);
            let params = EngineParams {
                refusal_max_slots: w.cfg.refusal_max_slots,
                refusal_max_passes: w.cfg.refusal_max_passes,
                refusal_group_min: w.cfg.refusal_group_min,
                ..EngineParams::default()
            };
            w.engine = Engine::new(Budgets::canonical(), params);
            w
        };
        let anchors = |w: &World, r: u8| w.anchors.iter().any(|(k, a)| k.1 == r && !a.archived);
        let caches = |w: &World, r: u8| w.duty.to_close.iter().any(|c| c.1 == r);
        let mut took = vec![];
        for (bells, refused) in [(0..144, 0..1), (0..72, 0..8)] {
            took.push(
                world(bells.clone())
                    .passes(500, refused.clone(), anchors)
                    .await,
            );
            // Everything is archived; closing the caches is what is refused.
            let mut w = world(bells);
            while w.duty.archived_bells < w.anchors.len() as u64 {
                for k in w.pass(500) {
                    w.lands(&k);
                }
                w.duty.to_close.clear();
            }
            for (&(b, r), a) in &w.anchors {
                let c = a.cache.expect("cache");
                w.duty.to_close.push((b, r, c.nonce, c.rent_to));
            }
            took.push(w.passes(500, refused, caches).await);
        }
        println!("passes until the healthy regions are done: {took:?}");
        assert!(took[0] <= 40 && took[2] <= 30, "{took:?}");
        assert!(took[1] <= 60 && took[3] <= 60, "{took:?}");
    }

    /// Several closes fail together, and "already done" is one cache's
    /// answer: neither may count for the others. Each goes alone then.
    #[test]
    fn fkc_pace_one_refused_close_does_not_hold_the_others() {
        let mut w = World::new(3..4, 0..8);
        w.pass(296);
        w.lands("archive:3:0:0");
        let pack = w.pass(297).remove(0);
        w.engine
            .cancel(&pack, crate::engine::CancelReason::ChainStateObserved);
        assert!(w.duty.split(&pack));
        assert_eq!(w.duty.to_close.len(), 8, "none was closed");
        let alone = w.pass(298);
        assert_eq!(alone.len(), 8);
        assert!(alone.iter().all(|k| caches_of(k).len() == 1), "{alone:?}");
        assert!(!w.duty.split(&alone[0]), "nothing to split");
        alone.iter().for_each(|k| w.lands(k));
        assert_eq!((w.duty.caches_closed, w.duty.to_close.len()), (8, 0));
        assert!(w.duty.close_alone.is_empty());
        // (a refusal does the same)
        w.duty.on_failed(&pack, Some(fclient::abi::err::TOO_EARLY));
        assert_eq!(w.duty.close_alone.len(), 8);
    }

    /// Eight closes with eight different payers to pay back fit in one
    /// transaction, with the compute budget's instructions and a heap frame.
    #[test]
    fn fkc_pace_eight_closes_fit_in_one_transaction() {
        let a = Addresses::new(Address::new_from_array([0x5F; 32]), 7);
        let payer = Address::new_from_array([9; 32]);
        let ixs: Vec<_> = (0..CLOSE_BATCH as u8)
            .map(|i| {
                let to = Address::new_from_array([100 + i; 32]);
                ix::close_seed_cache(&a, payer, 64 + u32::from(i), 3, 200 + i, to)
            })
            .collect();
        let budget = fclient::tx::TxBudget {
            cu_limit: fclient::abi::CU_MAX,
            cu_price: 1,
            loaded_limit: 64 << 20,
            heap: Some(64 << 10),
        };
        let hash = solana_hash::Hash::default();
        let shape = fclient::tx::shape(&fclient::tx::message(&ixs, &budget, &payer, &hash));
        assert_eq!((shape.bytes, shape.locks, shape.writes), (930, 21, 17));
        assert!(shape.bytes <= fclient::abi::PACKET);
    }
}
