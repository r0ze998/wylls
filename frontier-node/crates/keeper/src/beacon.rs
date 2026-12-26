//! Beacon duties (M1 contract §8.2; offchain design §6.4): anchors (the
//! combined form **and** per-region fallbacks), seed caches with the nonce
//! switch, and the per-bell BeaconLog posts.
//!
//! - **Anchor** of bell `b`: once `T(b)` is published, every missing region
//!   of the keeper's set gets a `PostAnchorMulti` (regions in fixed chunks
//!   of `MULTI_MAX_REGIONS` = 7, the program skipping present anchors) and a
//!   per-region `PostAnchor` fallback that lags the combined form by
//!   `fallback_lag_slots` in peacetime and goes out at once for a
//!   contested bell (SP-FEE D5: holding one region held the combined form
//!   for 9.8 s while a fallback landed in 2.0 s). Class D.
//! - **Seed cache** of `(b, r)`: once `S(b, r) = first_round_from(A + W +
//!   Δ)` is published, `PostSeed` at a random unused nonce; a write not
//!   landed within `nonce_switch_slots` is dropped for the next random
//!   nonce (a held cache address stalls nothing). Each nonce is its own
//!   write key, so the journal names every address tried and a restarted
//!   keeper finds its caches; for an anchor it did not see land it probes
//!   all 256 nonces (bounded per tick) before creating one. Class D.
//! - **BeaconLog**: once per bell, `PostBeacon` for every region whose log
//!   is behind the latest round. Class N.
//!
//! - **Float scan** (fix-keeper-float-scan): an anchor and its seed cache
//!   hold rent until the archive duty closes them at `A + archive_after`,
//!   and that duty knows only the anchors read here. A fresh process
//!   therefore also reads, once, the bells behind the [`SCAN_BELLS`] it
//!   posts, as far back as [`keep_bells`] keeps them. Read only: a bell
//!   back there with no anchor is archived or was never posted, and is
//!   not posted by the scan.
//! - **Backfill** (keeper-skip-fix): an ended bell behind the window whose
//!   anchor a province needs ([`BeaconDuty::wanted`], from the play duty)
//!   and that is neither posted nor archived is posted late, with the
//!   holes of the next [`BACKFILL_AHEAD`] bells of its region.
//!
//! Every rule time comes from the chain's Clock (the `now` of the tick).
//! No anchor is planned for a bell at or after the season's `end_bell`
//! (the program refuses it; W6T-2).

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use rand::seq::SliceRandom;
use solana_address::Address;

use fclient::abi::{tag, Class};
use fclient::addr::archive_part;
use fclient::decode::{AnchorArchive, BeaconLog, BellAnchor, SeedCache};
use fclient::ix;
use fclient::ports::{ChainPort, DrandPort, PortResult};

use crate::engine::{BuildCtx, CancelReason, Engine, WriteSpec};
use crate::journal::Journal;
use crate::rounds::Rounds;
use crate::Tick;

/// `PostAnchorMulti`'s region count (v1.2 §5.5, W1-E's tx-size test).
pub const MULTI_MAX_REGIONS: usize = frontier_abi::budgets::MULTI_MAX_REGIONS;
/// Bells one tick scans for anchors (catch-up after an outage).
const SCAN_BELLS: u32 = 256;
/// Anchor addresses the float scan reads per tick: 82 `getMultipleAccounts`
/// of 100. The derived reach of a 48-h season, 16 regions, is 5,120 (52).
const FLOAT_KEYS_PER_TICK: usize = 8_192;
/// Bells behind the current one whose anchors are kept for the archive
/// duty: the archive delay, plus the bells an anchor may land after its own
/// (a catch-up posts [`SCAN_BELLS`] back, and the delay counts from the
/// landing), plus a margin for the archive itself. Never less than
/// `rescan_bells` (an operator looking for older float raises that).
pub fn keep_bells(archive_after: u32, rescan_bells: u32) -> u32 {
    (archive_after.div_ceil(fclient::abi::BELL_SECS as u32) + SCAN_BELLS + ARCHIVE_MARGIN_BELLS)
        .max(rescan_bells)
}
const ARCHIVE_MARGIN_BELLS: u32 = 32;
/// Nonces a seed write may rotate through.
const NONCES: usize = 8;
/// Cache addresses probed per tick for anchors whose cache this process
/// has no record of (after a restart: 256 nonces per anchor).
const PROBE_PER_TICK: usize = 2_048;
/// keeper-skip-fix: bells from a wanted anchor on that the backfill checks
/// in its region (two SkipQuiet batches: the province's next holes go out
/// with the first instead of one round trip each).
pub const BACKFILL_AHEAD: u32 = 48;
/// keeper-skip-fix: regions the backfill reads per tick (each one
/// `getMultipleAccounts` of ≤ 48 anchors and their ≤ 2 archives).
/// keeper-stall2: every region (was 4: the first hole round took 4
/// passes, and a backfill write's mask is checked only against regions
/// read in the same tick).
pub const BACKFILL_REGIONS_PER_TICK: usize = 16;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CacheInfo {
    pub nonce: u8,
    pub rent_to: Address,
    pub slot: u64,
}

/// THE anchor of `(bell, region)` as read from chain.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AnchorInfo {
    pub a: i64,
    pub slot: u64,
    pub round: u64,
    pub rent_to: Address,
    pub cache: Option<CacheInfo>,
    pub archived: bool,
}

struct SeedTrack {
    nonces: Vec<u8>,
    /// The nonce in use (the ones before it were switched away from).
    idx: usize,
    available_slot: u64,
}

pub fn anchor_key(b: u32, r: u8) -> String {
    format!("anchor:{b}:{r}")
}
pub fn multi_key(b: u32, chunk: usize) -> String {
    format!("anchor-multi:{b}:{chunk}")
}
/// keeper-stall2: a backfill PostAnchorMulti names its region mask (hex),
/// so a write planned for other regions cannot hold back the regions a
/// later read finds missing (World 3, 12-08: `anchor-multi:55:1` was
/// re-sent 12 times as a no-op while region 8's anchor of bell 55, which
/// it did not name, stayed missing).
pub fn backfill_key(b: u32, chunk: usize, mask: u16) -> String {
    format!("anchor-multi:{b}:{chunk}:m{mask:x}")
}
/// A pending PostAnchorMulti key and its mask (`None`: a [`multi_key`]).
type PendingMulti = (String, Option<u16>);
/// The `(bell, chunk, mask)` of a [`backfill_key`]; a [`multi_key`] gives
/// mask `None` (the regions it names are not in its key).
fn parse_multi_key(k: &str) -> Option<(u32, usize, Option<u16>)> {
    let rest = k.strip_prefix("anchor-multi:")?;
    let mut it = rest.split(':');
    let b = it.next()?.parse().ok()?;
    let c = it.next()?.parse().ok()?;
    let m = match it.next() {
        None => None,
        Some(m) => Some(u16::from_str_radix(m.strip_prefix('m')?, 16).ok()?),
    };
    it.next().is_none().then_some((b, c, m))
}
/// One key per nonce, so the journal names the cache address each
/// version targeted (a restart finds its caches without probing).
pub fn seed_key(b: u32, r: u8, nonce: u8) -> String {
    format!("seed:{b}:{r}:{nonce}")
}

pub struct BeaconDuty {
    pub regions: Vec<u8>,
    /// Lowest bell with a region of the set not yet anchored.
    pub next_bell: Option<u32>,
    pub anchors: BTreeMap<(u32, u8), AnchorInfo>,
    seeds: BTreeMap<(u32, u8), SeedTrack>,
    /// Slot at which `T(b)` was first available to this keeper.
    pub first_seen: BTreeMap<u32, u64>,
    pub contested_bells: BTreeSet<u32>,
    /// Anchors whose journal nonces were looked at, and whose 256 cache
    /// addresses were probed (restart discovery).
    journal_checked: BTreeSet<(u32, u8)>,
    probed: BTreeSet<(u32, u8)>,
    pub beacon_log_bell: Option<u32>,
    /// Slots from `T(b)` available to the anchor's landing, per anchor
    /// (E5 criterion 3: p99 ≤ 2 at 20×).
    pub anchor_latency: Vec<u64>,
    /// Slots from `S` available to the first cache's landing.
    pub seed_latency: Vec<u64>,
    /// Bells the scan window moved past while one of their anchors was
    /// still missing (`[from, to)`), alerted once each (integ-W2 review of
    /// W2-F: one missing `(b, r)` must not freeze the scan of every region).
    pub skipped: Vec<(u32, u32)>,
    /// The float scan's bells still to read, `[next, to)`; `None` until the
    /// first anchor scan fixed `to` (the first bell that scan covers).
    pub float_scan: Option<(u32, u32)>,
    /// Addresses the float scan read, and anchors it found.
    pub float_read: u64,
    pub float_found: u64,
    /// Seed caches the float scan found alive behind an archived anchor,
    /// `(bell, region, nonce, rent_to)`: the archive duty takes and closes
    /// them.
    pub float_caches: Vec<(u32, u8, u8, Address)>,
    /// fix-fkfs2 (D-fix-keeper-float-scan-2): nonces of `(bell, region)`
    /// that may hold a second cache besides the one recorded in
    /// [`AnchorInfo::cache`]: the nonces a seed write switched away from
    /// (both versions can land), a second cache seen in a read, and the
    /// journal's nonces at a restart when it names more than one. Empty
    /// unless a nonce switch (or a restart with one) happened; read once
    /// when the bell is archived ([`Self::dup_suspects`]).
    pub extra_nonces: BTreeMap<(u32, u8), BTreeSet<u8>>,
    /// keeper-skip-fix: region → the lowest ended bell whose anchor a
    /// consumer (the play duty: a province's `resolved_next`) needs and the
    /// chain lacks. The scan window never goes back for it, so the
    /// backfill posts it (and the holes after it, [`BACKFILL_AHEAD`]) once
    /// it is behind the window: the program takes a late PostAnchor for
    /// any bell not archived (its `A` is the posting time).
    pub wanted: BTreeMap<u8, u32>,
    /// Backfill counters (status `duties.anchor_backfill`).
    pub backfill_read: u64,
    pub backfill_planned: u64,
    /// keeper-stall2: pending backfill writes dropped for a stale mask.
    pub backfill_dropped: u64,
}

impl BeaconDuty {
    pub fn new(regions: Vec<u8>) -> BeaconDuty {
        BeaconDuty {
            regions,
            next_bell: None,
            anchors: BTreeMap::new(),
            seeds: BTreeMap::new(),
            first_seen: BTreeMap::new(),
            contested_bells: BTreeSet::new(),
            journal_checked: BTreeSet::new(),
            probed: BTreeSet::new(),
            beacon_log_bell: None,
            anchor_latency: vec![],
            seed_latency: vec![],
            skipped: vec![],
            float_scan: None,
            float_read: 0,
            float_found: 0,
            float_caches: vec![],
            extra_nonces: BTreeMap::new(),
            wanted: BTreeMap::new(),
            backfill_read: 0,
            backfill_planned: 0,
            backfill_dropped: 0,
        }
    }

    /// keeper-skip-fix: a consumer needs the anchor of ended bell `bell` in
    /// `region` and found neither it nor an archive entry.
    pub fn want(&mut self, bell: u32, region: u8) {
        if !self.regions.contains(&region) {
            return;
        }
        let w = self.wanted.entry(region).or_insert(bell);
        *w = (*w).min(bell);
    }

    fn chunks(&self) -> Vec<Vec<u8>> {
        self.regions
            .chunks(MULTI_MAX_REGIONS)
            .map(|c| c.to_vec())
            .collect()
    }

    /// Plans anchors, seed caches and beacon-log posts for this tick.
    pub async fn plan<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
        journal: Option<&Journal>,
    ) -> PortResult<()> {
        let Some(b_now) = t.clock.bell_at(t.now) else {
            return Ok(());
        };
        let skipped = self.skipped.len();
        self.anchors_plan(t, b_now, port, drand, rounds, engine)
            .await?;
        if let Some(j) = journal {
            for (from, to) in &self.skipped[skipped..] {
                let _ = j.alert(
                    t.slot,
                    "anchor-missing",
                    &format!("bells {from}..{to} left the {SCAN_BELLS}-bell scan window with an anchor missing"),
                );
            }
        }
        // Nothing of the game waits for the float: a failed read is tried
        // again next tick, and this tick's anchors and seeds still go out.
        let keep = keep_bells(t.clock.archive_after, t.cfg.rescan_bells);
        if t.cfg.has_role("archive") {
            if let Err(e) = self
                .float_plan(t, b_now.saturating_sub(keep), port, journal)
                .await
            {
                if let Some(j) = journal {
                    let _ = j.alert(t.slot, "float-scan", &format!("read failed, retried: {e}"));
                }
            }
        }
        self.seeds_plan(t, port, drand, rounds, engine, journal)
            .await?;
        self.beacon_log_plan(t, b_now, port, drand, rounds, engine)
            .await?;
        // Keep what the archive duty needs, drop the rest.
        let floor = b_now.saturating_sub(keep);
        self.anchors.retain(|(b, _), _| *b >= floor);
        self.first_seen.retain(|b, _| *b >= floor);
        self.probed.retain(|(b, _)| *b >= floor);
        self.journal_checked.retain(|(b, _)| *b >= floor);
        self.contested_bells.retain(|b| *b >= floor);
        self.extra_nonces.retain(|(b, _), _| *b >= floor);
        Ok(())
    }

    async fn anchors_plan<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        b_now: u32,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
    ) -> PortResult<()> {
        if b_now == 0 || t.season.end_bell == 0 {
            return Ok(()); // bell 0 has not ended
        }
        // The last bell with an anchor: the program refuses one at or after
        // `end_bell` (`BadData`; 4,218 refused in the w6-s7 drain, W6T-2).
        let last = (b_now - 1).min(t.season.end_bell - 1);
        // (A first scan starts inside the window: the bells behind it were
        // not "left with an anchor missing", nobody looked yet.)
        let mut start = *self
            .next_bell
            .get_or_insert(b_now.saturating_sub(t.cfg.rescan_bells.min(SCAN_BELLS)));
        self.float_scan.get_or_insert((0, start));
        // The window always reaches the newest bell: a bell older than the
        // window whose anchor is still missing is left behind (and alerted)
        // rather than holding every newer bell back.
        let floor = b_now.saturating_sub(SCAN_BELLS);
        if start < floor {
            self.skipped.push((start, floor));
            start = floor;
            self.next_bell = Some(start);
        }
        let end = last.min(start.saturating_add(SCAN_BELLS - 1));
        if start > end {
            return self
                .backfill_plan(t, start, port, drand, rounds, engine)
                .await;
        }
        // Read the anchors not known yet.
        let want: Vec<(u32, u8)> = (start..=end)
            .flat_map(|b| self.regions.iter().map(move |&r| (b, r)))
            .filter(|k| !self.anchors.contains_key(k))
            .collect();
        let keys: Vec<Address> = want.iter().map(|&(b, r)| t.addrs.anchor(b, r)).collect();
        let got = port.accounts(&keys, 0).await?;
        for (&(b, r), acct) in want.iter().zip(got) {
            let Some(info) = anchor_info(t, b, r, acct) else {
                continue;
            };
            if let Some(f) = self.first_seen.get(&b) {
                self.anchor_latency.push(info.slot.saturating_sub(*f));
            }
            // Present: its fallback (if any) has nothing left to do.
            engine.cancel(&anchor_key(b, r), CancelReason::ChainStateObserved);
            self.anchors.insert((b, r), info);
        }
        // Plan the missing ones, bell by bell.
        let chunks = self.chunks();
        for b in start..=end {
            let missing: Vec<u8> = self
                .regions
                .iter()
                .copied()
                .filter(|&r| !self.anchors.contains_key(&(b, r)))
                .collect();
            for (i, c) in chunks.iter().enumerate() {
                if c.iter().all(|r| !missing.contains(r)) {
                    engine.cancel(&multi_key(b, i), CancelReason::ChainStateObserved);
                }
            }
            if missing.is_empty() {
                continue;
            }
            let round = t.clock.tlock_round(b);
            if t.clock.drand.round_time(round) > t.now {
                break;
            }
            let Some(arg) = rounds.get(drand, round, t.slot).await else {
                break;
            };
            let first = *self.first_seen.entry(b).or_insert(t.slot);
            let arg = Arc::new(arg);
            for (i, c) in chunks.iter().enumerate() {
                if !c.iter().any(|r| missing.contains(r)) {
                    continue;
                }
                let mask = c.iter().fold(0u16, |m, &r| m | (1 << r));
                let (a, arg2, ben) = (t.addrs.clone(), arg.clone(), t.cfg.beneficiary);
                engine.ensure(
                    WriteSpec {
                        key: multi_key(b, i),
                        kind: "anchor-multi",
                        tag: tag::POST_ANCHOR_MULTI,
                        class: Class::D,
                        bell: Some(b),
                        region: None,
                        build: Arc::new(move |c: &BuildCtx| {
                            vec![ix::post_anchor_multi(&a, c.payer, b, &arg2, mask, &ben)]
                        }),
                        deadline_slot: None,
                        not_before_slot: 0,
                        fixed_payer: None,
                    },
                    t.slot,
                );
            }
            let lag = if self.contested_bells.contains(&b) {
                0
            } else {
                t.cfg.fallback_lag_slots
            };
            for &r in &missing {
                let (a, arg2, ben) = (t.addrs.clone(), arg.clone(), t.cfg.beneficiary);
                engine.ensure(
                    WriteSpec {
                        key: anchor_key(b, r),
                        kind: "anchor",
                        tag: tag::POST_ANCHOR,
                        class: Class::D,
                        bell: Some(b),
                        region: Some(r),
                        build: Arc::new(move |c: &BuildCtx| {
                            vec![ix::post_anchor(&a, c.payer, r, b, &arg2, &ben)]
                        }),
                        deadline_slot: None,
                        not_before_slot: first + lag,
                        fixed_payer: None,
                    },
                    t.slot,
                );
            }
        }
        let mut next = start;
        while next <= end
            && self
                .regions
                .iter()
                .all(|&r| self.anchors.contains_key(&(next, r)))
        {
            next += 1;
        }
        self.next_bell = Some(next);
        self.backfill_plan(t, start, port, drand, rounds, engine)
            .await
    }

    /// keeper-skip-fix: the anchors behind the scan window that a consumer
    /// asked for ([`Self::wanted`]), with the holes after them in the same
    /// region ([`BACKFILL_AHEAD`] bells, not into the window). Reads each
    /// bell's BellAnchor and the archives of its half days; a bell with
    /// neither gets a `PostAnchorMulti` naming only such regions (an
    /// archived region in the mask fails the whole transaction:
    /// `Archived`), one write per bell and region chunk. A region whose
    /// read finds nothing missing is done. Not kept in [`Self::anchors`]
    /// (the archive keep window prunes them; `rescan_bells` reaches them).
    async fn backfill_plan<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        window_start: u32,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
    ) -> PortResult<()> {
        // The window's own bells are its business.
        self.wanted.retain(|_, b| *b < window_start);
        if self.wanted.is_empty() {
            return Ok(());
        }
        let mut picks: Vec<(u32, u8)> = self.wanted.iter().map(|(&r, &b)| (b, r)).collect();
        picks.sort();
        picks.truncate(BACKFILL_REGIONS_PER_TICK);
        let mut missing: BTreeMap<u32, Vec<u8>> = BTreeMap::new();
        // keeper-stall2: the regions read at each bell (a pending backfill
        // write is judged against these only).
        let mut read: BTreeMap<u32, Vec<u8>> = BTreeMap::new();
        for &(from, r) in &picks {
            let to = from.saturating_add(BACKFILL_AHEAD).min(window_start);
            let bells: Vec<u32> = (from..to).collect();
            let parts: Vec<u32> = bells
                .iter()
                .map(|&b| archive_part(b))
                .collect::<BTreeSet<u32>>()
                .into_iter()
                .collect();
            let mut keys: Vec<Address> = bells.iter().map(|&b| t.addrs.anchor(b, r)).collect();
            keys.extend(parts.iter().map(|&p| t.addrs.archive(r, p)));
            let got = port.accounts(&keys, 0).await?;
            self.backfill_read += keys.len() as u64;
            let (an_got, ar_got) = got.split_at(bells.len());
            let archives: BTreeMap<u32, AnchorArchive> = parts
                .iter()
                .zip(ar_got)
                .filter_map(|(&p, a)| {
                    let ar = a
                        .as_ref()
                        .filter(|a| a.owner == t.addrs.program)
                        .and_then(|a| AnchorArchive::decode(&a.data).ok())?;
                    (ar.region == r && ar.part == p && ar.season_id == t.addrs.season_id)
                        .then_some((p, ar))
                })
                .collect();
            let mut any = false;
            for (&b, acct) in bells.iter().zip(an_got) {
                read.entry(b).or_default().push(r);
                if anchor_info(t, b, r, acct.clone()).is_some() {
                    continue;
                }
                if archives
                    .get(&archive_part(b))
                    .is_some_and(|ar| ar.tombstoned(b))
                {
                    continue;
                }
                any = true;
                missing.entry(b).or_default().push(r);
            }
            if !any {
                self.wanted.remove(&r);
            }
        }
        let chunks = self.chunks();
        let bits = |c: &[u8], f: &dyn Fn(u8) -> bool| {
            c.iter()
                .copied()
                .filter(|&r| f(r))
                .fold(0u16, |m, r| m | (1 << r))
        };
        // keeper-stall2: pending backfill writes of the bells read. One that
        // does not name every region now missing in its chunk, or names
        // only regions now present, is dropped (its versions are still
        // polled); the regions it named but this tick did not read stay in
        // its replacement.
        let mut pend: BTreeMap<(u32, usize), Vec<PendingMulti>> = BTreeMap::new();
        for k in engine.pending_keys() {
            if let Some((b, c, m)) = parse_multi_key(&k) {
                if b < window_start && read.contains_key(&b) {
                    pend.entry((b, c)).or_default().push((k, m));
                }
            }
        }
        let mut plan: BTreeMap<u32, Vec<(usize, u16)>> = BTreeMap::new();
        for (&b, rr) in &read {
            let regs = missing.get(&b).cloned().unwrap_or_default();
            for (i, c) in chunks.iter().enumerate() {
                let read_m = bits(c, &|r| rr.contains(&r));
                let miss_m = bits(c, &|r| regs.contains(&r));
                let mut carry = 0u16;
                let mut covered = false;
                for (k, m) in pend.remove(&(b, i)).unwrap_or_default() {
                    let keep = m
                        .is_some_and(|m| miss_m & !m == 0 && (m & miss_m != 0 || m & !read_m != 0));
                    if keep {
                        covered = true;
                    } else {
                        carry |= m.unwrap_or(0) & !read_m;
                        engine.cancel(&k, CancelReason::ChainStateObserved);
                        self.backfill_dropped += 1;
                    }
                }
                let mask = miss_m | carry;
                if !covered && mask != 0 {
                    plan.entry(b).or_default().push((i, mask));
                }
            }
        }
        for (b, writes) in plan {
            let round = t.clock.tlock_round(b);
            if t.clock.drand.round_time(round) > t.now {
                break;
            }
            let Some(arg) = rounds.get(drand, round, t.slot).await else {
                break;
            };
            let arg = Arc::new(arg);
            for (i, mask) in writes {
                let (a, arg2, ben) = (t.addrs.clone(), arg.clone(), t.cfg.beneficiary);
                if engine.ensure(
                    WriteSpec {
                        key: backfill_key(b, i, mask),
                        kind: "anchor-multi",
                        tag: tag::POST_ANCHOR_MULTI,
                        class: Class::D,
                        bell: Some(b),
                        region: None,
                        build: Arc::new(move |c: &BuildCtx| {
                            vec![ix::post_anchor_multi(&a, c.payer, b, &arg2, mask, &ben)]
                        }),
                        deadline_slot: None,
                        not_before_slot: 0,
                        fixed_payer: None,
                    },
                    t.slot,
                ) {
                    self.backfill_planned += 1;
                }
            }
        }
        Ok(())
    }

    /// The float scan: the anchors of `[floor, first bell the anchor scan
    /// covered)` that are still on chain, once per process, oldest (due
    /// first) first, and the caches of those already archived. Plans no write.
    async fn float_plan<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        floor: u32,
        port: &P,
        journal: Option<&Journal>,
    ) -> PortResult<()> {
        let Some((next, to)) = self.float_scan else {
            return Ok(());
        };
        let from = next.max(floor);
        if from >= to || self.regions.is_empty() {
            self.float_scan = Some((to, to));
            return Ok(());
        }
        let bells = (FLOAT_KEYS_PER_TICK / self.regions.len()) as u32;
        let end = to.min(from.saturating_add(bells));
        let want: Vec<(u32, u8)> = (from..end)
            .flat_map(|b| self.regions.iter().map(move |&r| (b, r)))
            .collect();
        let keys: Vec<Address> = want.iter().map(|&(b, r)| t.addrs.anchor(b, r)).collect();
        let got = port.accounts(&keys, 0).await?;
        let found: Vec<((u32, u8), Option<AnchorInfo>)> = want
            .iter()
            .zip(got)
            .map(|(&(b, r), acct)| ((b, r), anchor_info(t, b, r, acct)))
            .collect();
        // No anchor, yet this keeper posted a cache there: the anchor was
        // archived (a cache needs one, and only the archive closes it). A
        // batch that landed while no process watched leaves such caches.
        let gone: BTreeSet<(u32, u8)> = found
            .iter()
            .filter(|(_, i)| i.is_none())
            .map(|(k, _)| *k)
            .collect();
        let mut caches: Vec<(u32, u8, u8)> = vec![];
        for b in gone.iter().map(|k| k.0).collect::<BTreeSet<u32>>() {
            for k in journal
                .and_then(|j| j.object_keys_with_prefix(&format!("seed:{b}:")).ok())
                .unwrap_or_default()
            {
                let p: Vec<u32> = k
                    .split(':')
                    .skip(2)
                    .filter_map(|x| x.parse().ok())
                    .collect();
                if let [r @ 0..=15, n @ 0..=255] = p[..] {
                    if gone.contains(&(b, r as u8)) {
                        caches.push((b, r as u8, n as u8));
                    }
                }
            }
        }
        let cache_keys: Vec<Address> = caches
            .iter()
            .map(|&(b, r, n)| t.addrs.seed_cache(b, r, n))
            .collect();
        let got = if cache_keys.is_empty() {
            vec![]
        } else {
            port.accounts(&cache_keys, 0).await?
        };
        for (&(b, r, n), acct) in caches.iter().zip(got) {
            let Some(c) = acct
                .filter(|a| a.owner == t.addrs.program)
                .and_then(|a| SeedCache::decode(&a.data).ok())
            else {
                continue;
            };
            if c.bell == b && c.region == r && c.nonce == n {
                self.float_caches.push((b, r, n, c.rent_to));
            }
        }
        self.float_read += (keys.len() + cache_keys.len()) as u64;
        for (k, info) in found {
            if let Some(info) = info {
                self.float_found += 1;
                self.anchors.entry(k).or_insert(info);
            }
        }
        self.float_scan = Some((end, to));
        Ok(())
    }

    async fn seeds_plan<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
        journal: Option<&Journal>,
    ) -> PortResult<()> {
        let switch = t.cfg.nonce_switch_slots.max(1);
        // 1. Which cache addresses to look at: every nonce a tracked write
        //    has tried; for an anchor this process did not see land (a
        //    restart, another keeper), the nonces its journal names, then —
        //    bounded per tick — all 256.
        let mut want: Vec<((u32, u8), u8)> = vec![];
        for (k, s) in &self.seeds {
            for n in &s.nonces[..=s.idx] {
                want.push((*k, *n));
            }
        }
        let mut probe_budget = PROBE_PER_TICK;
        let mut unknown: Vec<(u32, u8)> = self
            .anchors
            .iter()
            .filter(|(k, a)| a.cache.is_none() && !a.archived && !self.seeds.contains_key(k))
            .map(|(k, _)| *k)
            .collect();
        // The float scan's anchors take the probe budget last: the newer
        // bells' seeds are what marches and tickets wait for.
        let float_to = self.float_scan.map_or(0, |(_, to)| to);
        unknown.sort_by_key(|&(b, r)| (b < float_to, b, r));
        for (b, r) in unknown {
            if self.journal_checked.insert((b, r)) {
                // First the nonces this keeper's journal names.
                let ns: Vec<u8> = journal
                    .and_then(|j| j.object_keys_with_prefix(&format!("seed:{b}:{r}:")).ok())
                    .unwrap_or_default()
                    .iter()
                    .filter_map(|k| k.rsplit(':').next()?.parse().ok())
                    .collect();
                if ns.len() > 1 {
                    // A previous process switched nonces: any of them may
                    // hold a cache, not only the one read first.
                    self.extra_nonces
                        .entry((b, r))
                        .or_default()
                        .extend(ns.iter().copied());
                }
                want.extend(ns.into_iter().map(|n| ((b, r), n)));
            } else if !self.first_seen.contains_key(&b)
                && !self.probed.contains(&(b, r))
                && probe_budget >= 256
            {
                // Not seen landing by this process and not in its journal:
                // any keeper's cache counts, so look at all 256 nonces.
                probe_budget -= 256;
                self.probed.insert((b, r));
                want.extend((0..=255).map(|n| ((b, r), n)));
            }
        }
        if !want.is_empty() {
            let keys: Vec<Address> = want
                .iter()
                .map(|&((b, r), n)| t.addrs.seed_cache(b, r, n))
                .collect();
            let got = port.accounts(&keys, 0).await?;
            for (&((b, r), n), acct) in want.iter().zip(got) {
                let Some(acct) = acct else { continue };
                if acct.owner != t.addrs.program {
                    continue;
                }
                let Ok(c) = SeedCache::decode(&acct.data) else {
                    continue;
                };
                if c.bell != b || c.region != r || c.nonce != n {
                    continue;
                }
                let Some(a) = self.anchors.get_mut(&(b, r)) else {
                    continue;
                };
                match a.cache {
                    // A second cache of the same anchor in this read (both
                    // versions of a nonce switch landed, or a probe found
                    // another keeper's): closed after the archive too.
                    Some(c) if c.nonce != n => {
                        self.extra_nonces.entry((b, r)).or_default().insert(n);
                    }
                    _ => {}
                }
                if a.cache.is_none() {
                    if let Some(s) = self.seeds.get(&(b, r)) {
                        self.seed_latency
                            .push(c.slot.saturating_sub(s.available_slot));
                    }
                    a.cache = Some(CacheInfo {
                        nonce: n,
                        rent_to: c.rent_to,
                        slot: c.slot,
                    });
                }
                if let Some(s) = self.seeds.remove(&(b, r)) {
                    for m in &s.nonces[..=s.idx] {
                        engine.cancel(&seed_key(b, r, *m), CancelReason::ChainStateObserved);
                    }
                    if s.idx > 0 {
                        // The nonces switched away from may still land
                        // (fix-fkfs2): no further read now, one at the archive.
                        self.extra_nonces
                            .entry((b, r))
                            .or_default()
                            .extend(s.nonces[..=s.idx].iter().copied().filter(|&m| m != n));
                    }
                }
            }
        }
        // 2. New writes and the nonce switch.
        let cands: Vec<((u32, u8), i64)> = self
            .anchors
            .iter()
            .filter(|(k, a)| a.cache.is_none() && !a.archived && self.probed_or_seen(k))
            .map(|(k, a)| (*k, a.a))
            .collect();
        for ((b, r), a_ts) in cands {
            let s_round = t.clock.seed_round(b, a_ts);
            if t.clock.drand.round_time(s_round) > t.now {
                continue;
            }
            let Some(arg) = rounds.get(drand, s_round, t.slot).await else {
                continue;
            };
            let track = self.seeds.entry((b, r)).or_insert_with(|| {
                let mut all: Vec<u8> = (0..=255).collect();
                all.shuffle(&mut rand::rngs::OsRng);
                SeedTrack {
                    nonces: all[..NONCES].to_vec(),
                    idx: 0,
                    available_slot: t.slot,
                }
            });
            let key = seed_key(b, r, track.nonces[track.idx]);
            if let Some(f) = engine.first_slot(&key) {
                if t.slot < f + switch || track.idx + 1 >= track.nonces.len() {
                    continue;
                }
                // Not landed within the switch time: a held cache address
                // must not stall the seed; the next random nonce goes out.
                engine.cancel(&key, CancelReason::SupersededNonce);
                track.idx += 1;
            } else if engine.is_pending(&key) {
                continue;
            }
            let n = track.nonces[track.idx];
            let (a, ben, arg) = (t.addrs.clone(), t.cfg.beneficiary, Arc::new(arg));
            engine.ensure(
                WriteSpec {
                    key: seed_key(b, r, n),
                    kind: "seed",
                    tag: tag::POST_SEED,
                    class: Class::D,
                    bell: Some(b),
                    region: Some(r),
                    build: Arc::new(move |c: &BuildCtx| {
                        vec![ix::post_seed(&a, c.payer, r, b, n, &arg, &ben)]
                    }),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                t.slot,
            );
        }
        Ok(())
    }

    /// The nonces of `(b, r)` other than `primary` (the cache the archive
    /// names) that may hold a live cache once the bell is archived: the
    /// [`Self::extra_nonces`] plus every nonce the journal names, minus
    /// those whose attempts the chain all refused (a refused PostSeed made
    /// no cache). Local only, no RPC; empty in the one-cache case.
    pub fn dup_suspects(&self, b: u32, r: u8, primary: u8, journal: Option<&Journal>) -> Vec<u8> {
        let mut ns: BTreeSet<u8> = self.extra_nonces.get(&(b, r)).cloned().unwrap_or_default();
        if let Some(j) = journal {
            for k in j
                .object_keys_with_prefix(&format!("seed:{b}:{r}:"))
                .unwrap_or_default()
            {
                if let Some(n) = k.rsplit(':').next().and_then(|x| x.parse().ok()) {
                    ns.insert(n);
                }
            }
        }
        ns.remove(&primary);
        ns.into_iter()
            .filter(|&n| {
                let Some(j) = journal else { return true };
                // Unknown, landed, `done` or superseded (not chain evidence):
                // read it. Only a definitive refusal of every attempt rules
                // a nonce out. A nonce missing from the journal (another
                // keeper's, seen in a read) is read too.
                match j.attempts_of(&seed_key(b, r, n)) {
                    Ok(at) if !at.is_empty() => !at.iter().all(|a| a.status == "failed"),
                    _ => true,
                }
            })
            .collect()
    }

    /// A cache may be created once the journal was consulted and, for an
    /// anchor this process did not see land, all nonces were probed.
    fn probed_or_seen(&self, k: &(u32, u8)) -> bool {
        self.journal_checked.contains(k)
            && (self.first_seen.contains_key(&k.0) || self.probed.contains(k))
    }

    async fn beacon_log_plan<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        b_now: u32,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
    ) -> PortResult<()> {
        if self.beacon_log_bell == Some(b_now) {
            return Ok(());
        }
        // The latest round published by now (quicknet's latency ≤ 2 s).
        let mut latest = t.clock.drand.first_round_from(t.now);
        while latest > 1 && t.clock.drand.round_time(latest) > t.now - 2 {
            latest -= 1;
        }
        let Some(arg) = rounds.get(drand, latest, t.slot).await else {
            return Ok(());
        };
        let keys: Vec<Address> = self
            .regions
            .iter()
            .map(|&r| t.addrs.beacon_log(r))
            .collect();
        let got = port.accounts(&keys, 0).await?;
        let arg = Arc::new(arg);
        for (&r, acct) in self.regions.iter().zip(got) {
            let log = acct.and_then(|a| BeaconLog::decode(&a.data).ok());
            if !beacon_log_due(log.as_ref(), latest, b_now, |ts| t.clock.bell_at(ts)) {
                continue;
            }
            let (a, arg2) = (t.addrs.clone(), arg.clone());
            engine.ensure(
                WriteSpec {
                    key: format!("beacon:{b_now}:{r}"),
                    kind: "beacon-log",
                    tag: tag::POST_BEACON,
                    class: Class::N,
                    bell: Some(b_now),
                    region: Some(r),
                    build: Arc::new(move |c: &BuildCtx| {
                        vec![ix::post_beacon(&a, c.payer, r, &arg2)]
                    }),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                t.slot,
            );
        }
        self.beacon_log_bell = Some(b_now);
        Ok(())
    }

    /// The random nonces a seed write of `(b, r)` rotates through (metrics, tests).
    pub fn seed_nonces(&self, b: u32, r: u8) -> Option<Vec<u8>> {
        self.seeds.get(&(b, r)).map(|s| s.nonces.clone())
    }

    /// A write of this duty was contested.
    pub fn on_contested(&mut self, bell: Option<u32>) {
        if let Some(b) = bell {
            self.contested_bells.insert(b);
        }
    }
}

/// THE anchor of `(b, r)` in `acct`, if it is one.
fn anchor_info(
    t: &Tick<'_>,
    b: u32,
    r: u8,
    acct: Option<fclient::ports::Account>,
) -> Option<AnchorInfo> {
    let acct = acct.filter(|a| a.owner == t.addrs.program)?;
    let an = BellAnchor::decode(&acct.data).ok()?;
    (an.bell == b && an.region == r && an.season_id == t.addrs.season_id).then_some(AnchorInfo {
        a: an.a,
        slot: an.slot,
        round: an.round,
        rent_to: an.rent_to,
        cache: None,
        archived: false,
    })
}

/// Whether a region's BeaconLog takes a post this bell: behind `latest`
/// and not already posted during bell `b_now`. The second half is read
/// from the chain (`posted_ts`), so a keeper restarted inside a bell does
/// not post that bell again (its in-memory `beacon_log_bell` is gone).
pub fn beacon_log_due(
    log: Option<&BeaconLog>,
    latest: u64,
    b_now: u32,
    bell_of: impl Fn(i64) -> Option<u32>,
) -> bool {
    match log {
        None => true,
        Some(l) => l.latest_round < latest && bell_of(l.posted_ts) != Some(b_now),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The restart resend (workstream 08): a BeaconLog already posted
    /// during bell `b_now` takes no second post, whatever the keeper's
    /// memory says; behind and posted in an earlier bell, it does.
    #[test]
    fn beacon_log_due_reads_the_posted_bell_from_the_chain() {
        let bell_of = |ts: i64| u32::try_from(ts / 600).ok();
        let log = |round: u64, posted_ts: i64| BeaconLog {
            season_id: 1,
            region: 0,
            latest_round: round,
            posted_ts,
            posted_slot: 0,
            sig48: [0; 48],
            beneficiary: Address::default(),
        };
        assert!(beacon_log_due(None, 10, 28, bell_of));
        // Posted earlier in bell 28: no second post in bell 28.
        assert!(!beacon_log_due(
            Some(&log(5, 28 * 600 + 10)),
            10,
            28,
            bell_of
        ));
        // Posted in bell 27 and behind: the bell-28 post is due.
        assert!(beacon_log_due(
            Some(&log(5, 27 * 600 + 10)),
            10,
            28,
            bell_of
        ));
        // Already at the latest round: nothing to post.
        assert!(!beacon_log_due(Some(&log(10, 27 * 600)), 10, 28, bell_of));
    }
    use crate::config::KeeperConfig;
    use crate::engine::EngineParams;
    use crate::testkit::{self, FakeDrand, FakePort};
    use fclient::addr::Addresses;
    use fclient::budgets::Budgets;
    use fclient::clock::SeasonClock;

    /// End of season (w6-s7: 3,552 PostAnchor and 666 PostAnchorMulti
    /// failed `BadData` in the drain): the program refuses an anchor of a
    /// bell ≥ `end_bell`, so the beacon duty never plans one.
    #[tokio::test]
    async fn anchors_plan_stops_at_end_bell() {
        let drand = FakeDrand::new();
        let info = drand.key.info();
        let g = info.genesis_time + 3_000;
        let end = 20u32;
        let season = testkit::season(g, end, &info);
        let program = Address::new_from_array([0x5F; 32]);
        let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xBE; 32]));
        let addrs = Addresses::new(program, 7);
        let port = FakePort::default();
        let now = g + (end as i64 + 5) * 600 + 100;
        drand.now.store(now, std::sync::atomic::Ordering::SeqCst);
        let mut rounds = Rounds::new(drand.key.pk96);
        let mut engine = Engine::new(Budgets::placeholder(), EngineParams::default());
        let mut duty = BeaconDuty::new(cfg.regions.clone());
        let t = Tick {
            slot: 5_000,
            now,
            season: &season,
            clock: SeasonClock::from_season(&season),
            addrs: &addrs,
            cfg: &cfg,
        };
        duty.plan(&t, &port, &drand, &mut rounds, &mut engine, None)
            .await
            .unwrap();
        let bells: Vec<u32> = engine
            .pending_keys()
            .iter()
            .filter(|k| k.starts_with("anchor"))
            .filter_map(|k| k.split(':').nth(1)?.parse().ok())
            .collect();
        assert!(bells.contains(&(end - 1)), "the last bell is anchored");
        let past: Vec<u32> = bells.iter().copied().filter(|&b| b >= end).collect();
        assert!(
            past.is_empty(),
            "anchors planned at or after end_bell {end}: {past:?}"
        );
    }

    /// fix-ci-keeper-filter: the keeper-skip-fix (#571) and keeper-stall2
    /// (#600) beacon tests, key-free so PR CI runs them (filter
    /// `ci_keyfree::`, guarded by tests/ci_keyfree_guard.rs): drand is
    /// `testkit::PublicDrand` (public quicknet info, no round served) and
    /// never the BLS test key; the rounds the backfill writes carry are put
    /// in `Rounds` unverified (zero bytes: the tests read the accounts a
    /// write names, never its signature).
    mod ci_keyfree {
        use super::*;
        use crate::testkit::PublicDrand;
        use fclient::beacon::quicknet_info;
        use fclient::decode::Season;
        use fclient::ix::{BeaconArg, HINTS_LEN};

        /// The rounds of bells `0..b_now`: what the drand test key served at
        /// `now` (every bell ended by then), unverified.
        fn rounds_of_ended_bells(season: &Season, b_now: u32) -> Rounds {
            let clock = SeasonClock::from_season(season);
            let mut rounds = Rounds::new(quicknet_info().public_key);
            for b in 0..b_now {
                rounds.insert_unverified(BeaconArg {
                    round: clock.tlock_round(b),
                    sig48: [0; 48],
                    hints: vec![0; HINTS_LEN],
                });
            }
            rounds
        }

        /// keeper-skip-fix: World 3 (12-07) had provinces stuck for 9 days on
        /// bells whose anchor no keeper posted (behind the 256-bell scan, so
        /// never posted). A wanted bell behind the window is backfilled with
        /// the holes after it: one PostAnchorMulti per bell naming only the
        /// regions with neither an anchor nor an archive entry (an archived
        /// region would fail the transaction); a region with no hole is done;
        /// a wanted bell inside the window is left to the window.
        #[tokio::test]
        async fn backfill_posts_missing_anchors_behind_the_window() {
            let drand = PublicDrand;
            let info = quicknet_info();
            let g = info.genesis_time + 3_000;
            let season = testkit::season(g, 100_000, &info);
            let program = Address::new_from_array([0x5F; 32]);
            let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xBE; 32]));
            let addrs = Addresses::new(program, 7);
            let port = FakePort::default();
            let b_now = 1_000u32;
            let now = g + b_now as i64 * 600 + 100;
            let anchor = |b: u32, r: u8| {
                port.put(
                    addrs.anchor(b, r),
                    testkit::acct(program, testkit::bell_anchor(7, b, r, g, 1)),
                )
            };
            // Region 3: 50 and 52 posted, 51 archived; 53.. missing (to 98).
            anchor(50, 3);
            anchor(52, 3);
            port.put(
                addrs.archive(3, 0),
                testkit::acct(program, testkit::anchor_archive(7, 3, 0, &[51])),
            );
            // Region 5: every bell 60..108 posted or archived: nothing to do.
            let all0: Vec<u32> = (0..72).collect();
            port.put(
                addrs.archive(5, 0),
                testkit::acct(program, testkit::anchor_archive(7, 5, 0, &all0)),
            );
            for b in 72..108 {
                anchor(b, 5);
            }
            // Region 4 missing at 53 only (shares bell 53's chunk with region
            // 3); region 6 archived at 53: never in a mask.
            port.put(
                addrs.archive(6, 0),
                testkit::acct(program, testkit::anchor_archive(7, 6, 0, &[53])),
            );
            for b in 54..110 {
                anchor(b, 4);
                anchor(b, 6);
            }
            let mut duty = BeaconDuty::new(cfg.regions.clone());
            duty.want(50, 3);
            duty.want(55, 3); // the lower bell of a region wins
            duty.want(60, 5);
            duty.want(53, 4);
            duty.want(53, 6);
            duty.want(990, 7); // inside the scan window
            let mut rounds = rounds_of_ended_bells(&season, b_now);
            let mut engine = Engine::new(Budgets::placeholder(), EngineParams::default());
            let t = Tick {
                slot: 5_000,
                now,
                season: &season,
                clock: SeasonClock::from_season(&season),
                addrs: &addrs,
                cfg: &cfg,
            };
            duty.plan(&t, &port, &drand, &mut rounds, &mut engine, None)
                .await
                .unwrap();
            let start = b_now - SCAN_BELLS;
            // keeper-stall2: a backfill key names its mask (`…:m<hex>`).
            let key_of = |engine: &Engine, b: u32, chunk: usize| -> Option<String> {
                engine.pending_keys().into_iter().find(|k| {
                    parse_multi_key(k)
                        .is_some_and(|(kb, kc, m)| kb == b && kc == chunk && m.is_some())
                })
            };
            let regions_of = |b: u32, chunk: usize| -> Option<Vec<u8>> {
                let (_, tg, ixs) =
                    engine.preview(&key_of(&engine, b, chunk)?, Address::default())?;
                assert_eq!(tg, tag::POST_ANCHOR_MULTI);
                Some(
                    (0..16u8)
                        .filter(|&r| {
                            ixs[0]
                                .accounts
                                .iter()
                                .any(|m| m.pubkey == addrs.anchor(b, r))
                        })
                        .collect(),
                )
            };
            assert_eq!(regions_of(50, 0), None, "posted");
            assert_eq!(regions_of(51, 0), None, "archived");
            assert_eq!(regions_of(52, 0), None, "posted");
            assert_eq!(
                regions_of(53, 0),
                Some(vec![3, 4]),
                "only the holes, never archived 6"
            );
            for b in 54..98 {
                assert_eq!(
                    regions_of(b, 0),
                    Some(vec![3]),
                    "bell {b}: region 3's lookahead"
                );
            }
            assert_eq!(regions_of(98, 0), None, "BACKFILL_AHEAD bells from 50");
            assert!(
                regions_of(60, 0).is_some_and(|r| !r.contains(&5)),
                "region 5 has no hole"
            );
            assert!(!duty.wanted.contains_key(&5), "region 5 done");
            assert!(
                !duty.wanted.contains_key(&6),
                "region 6's only bell is archived"
            );
            assert_eq!(
                duty.wanted.get(&3),
                Some(&50),
                "kept until a read finds no hole"
            );
            assert!(!duty.wanted.contains_key(&7), "the window's own bell");
            let behind: Vec<String> = engine
                .pending_keys()
                .into_iter()
                .filter(|k| k.starts_with("anchor"))
                .filter(|k| {
                    k.split(':')
                        .nth(1)
                        .and_then(|b| b.parse::<u32>().ok())
                        .is_some_and(|b| b < start)
                })
                .collect();
            assert_eq!(
                behind.len(),
                45,
                "bells 53..98 (50, 52 posted, 51 archived): {behind:?}"
            );

            assert_eq!(
                key_of(&engine, 53, 0).as_deref(),
                Some("anchor-multi:53:0:m18")
            );

            // keeper-stall2: bell 53's write is still pending (its status not
            // read) when its regions 3 and 4 are posted and region 2 turns out to
            // need bell 53 too. Before, the pending `anchor-multi:53:0` (regions
            // 3, 4) held region 2 back for as long as its status went unread;
            // now it is dropped and a write naming region 2 is planned.
            anchor(53, 3);
            anchor(53, 4);
            for b in 54..110 {
                anchor(b, 2);
            }
            duty.want(53, 2);
            let t1 = Tick { slot: 5_050, ..t };
            duty.plan(&t1, &port, &drand, &mut rounds, &mut engine, None)
                .await
                .unwrap();
            assert!(
                !engine.is_pending("anchor-multi:53:0:m18"),
                "stale mask dropped"
            );
            assert_eq!(
                key_of(&engine, 53, 0).as_deref(),
                Some("anchor-multi:53:0:m4")
            );
            assert_eq!(regions_of_now(&engine, 53, 0), Some(vec![2]));
            assert!(
                engine.is_pending("anchor-multi:54:0:m8"),
                "still needed: kept"
            );
            assert_eq!(duty.backfill_dropped, 1);
            // An old-format key (before the mask was in the key) of a backfill
            // bell is dropped the same way once its bell is read.
            engine.ensure(
                WriteSpec {
                    key: multi_key(60, 0),
                    kind: "anchor-multi",
                    tag: tag::POST_ANCHOR_MULTI,
                    class: Class::D,
                    bell: Some(60),
                    region: None,
                    build: Arc::new(|_: &BuildCtx| vec![]),
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                5_060,
            );
            duty.plan(
                &Tick { slot: 5_070, ..t },
                &port,
                &drand,
                &mut rounds,
                &mut engine,
                None,
            )
            .await
            .unwrap();
            assert!(!engine.is_pending(&multi_key(60, 0)));
            assert!(engine.is_pending("anchor-multi:60:0:m8"));

            // The holes land: the next read finds none and regions 2, 3, 4 are done.
            anchor(53, 2);
            anchor(53, 4);
            for b in 53..98 {
                anchor(b, 3);
            }
            let t2 = Tick { slot: 5_100, ..t };
            duty.plan(&t2, &port, &drand, &mut rounds, &mut engine, None)
                .await
                .unwrap();
            assert!(!duty.wanted.contains_key(&3));
            assert!(!duty.wanted.contains_key(&4));
            assert!(!duty.wanted.contains_key(&2));
            assert!(duty.backfill_planned > 0 && duty.backfill_read > 0);
            assert!(
                !engine
                    .pending_keys()
                    .iter()
                    .any(|k| parse_multi_key(k).is_some_and(|(b, _, _)| b < start)),
                "every backfill write of a now-complete bell is dropped: {:?}",
                engine.pending_keys()
            );
        }

        /// The regions a pending PostAnchorMulti names (tests).
        fn regions_of_now(engine: &Engine, b: u32, chunk: usize) -> Option<Vec<u8>> {
            let key = engine.pending_keys().into_iter().find(|k| {
                parse_multi_key(k).is_some_and(|(kb, kc, m)| kb == b && kc == chunk && m.is_some())
            })?;
            let (_, _, ixs) = engine.preview(&key, Address::default())?;
            let addrs = Addresses::new(Address::new_from_array([0x5F; 32]), 7);
            Some(
                (0..16u8)
                    .filter(|&r| {
                        ixs[0]
                            .accounts
                            .iter()
                            .any(|m| m.pubkey == addrs.anchor(b, r))
                    })
                    .collect(),
            )
        }

        #[test]
        fn multi_keys_parse() {
            assert_eq!(parse_multi_key(&multi_key(55, 1)), Some((55, 1, None)));
            assert_eq!(
                parse_multi_key(&backfill_key(55, 1, 0x100)),
                Some((55, 1, Some(0x100)))
            );
            assert_eq!(backfill_key(53, 0, 0x18), "anchor-multi:53:0:m18");
            assert_eq!(parse_multi_key("anchor-multi:55"), None);
            assert_eq!(parse_multi_key("anchor-multi:55:1:x1"), None);
            assert_eq!(parse_multi_key("anchor:55:1"), None);
        }

        /// keeper-skip-fix: the backfill reads at most
        /// `BACKFILL_REGIONS_PER_TICK` regions a tick, lowest bells first.
        #[tokio::test]
        async fn backfill_is_bounded_per_tick() {
            let drand = PublicDrand;
            let info = quicknet_info();
            let g = info.genesis_time + 3_000;
            let season = testkit::season(g, 100_000, &info);
            let program = Address::new_from_array([0x5F; 32]);
            let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xBE; 32]));
            let addrs = Addresses::new(program, 7);
            let port = FakePort::default();
            let now = g + 1_000 * 600 + 100;
            let mut duty = BeaconDuty::new(cfg.regions.clone());
            for r in 0..16u8 {
                duty.want(100 + r as u32, r);
            }
            let mut rounds = Rounds::new(info.public_key);
            let mut engine = Engine::new(Budgets::placeholder(), EngineParams::default());
            let t = Tick {
                slot: 5_000,
                now,
                season: &season,
                clock: SeasonClock::from_season(&season),
                addrs: &addrs,
                cfg: &cfg,
            };
            duty.plan(&t, &port, &drand, &mut rounds, &mut engine, None)
                .await
                .unwrap();
            let backfill_reads: Vec<Vec<Address>> = port
                .take_calls()
                .into_iter()
                .filter(|keys| {
                    keys.first()
                        .is_some_and(|k| (0..16u8).any(|r| *k == addrs.anchor(100 + r as u32, r)))
                })
                .collect();
            assert_eq!(backfill_reads.len(), BACKFILL_REGIONS_PER_TICK);
            for (i, keys) in backfill_reads.iter().enumerate() {
                // 48 anchors and the archives of their half days (100..148: parts 1 and 2)
                assert_eq!(keys.len(), BACKFILL_AHEAD as usize + 2, "read {i}");
            }
            assert_eq!(duty.wanted.len(), 16, "every region still has its holes");
        }
    }
}
