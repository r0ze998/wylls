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
//! - **Old rent** (keeper-rent): after a long stop there are anchors behind
//!   that reach: those from before the stop, and those the catch-up posts for
//!   the bells since. Nobody knew them, and their rent never came back (9 SOL
//!   after a stop of 1,049 bells). The backfill now keeps what it reads
//!   ([`BeaconDuty::late`]) until it can be archived; only then its seed is
//!   posted, which the archive needs and nothing else. The journal says from
//!   which bell on there may be rent ([`RENT_FROM`]), and a new process reads
//!   the bells from there on once, after the float scan.
//! - **A new process on a public node** (keeper-marches): in a world older
//!   than two days those reads are 186 calls (`float_scan_keyfree.rs`), three
//!   to four minutes in front of everything else, and the windows the last
//!   process had opened closed meanwhile. There the first scan goes back from
//!   the newest bell only to the first [`FIRST_SCAN`] bells whose anchors are
//!   all there, and the float scan, with the caches and the nonces it has to
//!   look for, is done at the end of the passes, about ten calls in each
//!   ([`BeaconDuty::look_behind`]).
//! - **Backfill** (keeper-skip-fix): an ended bell behind the window whose
//!   anchor a province needs ([`BeaconDuty::wanted`], from the play duty)
//!   and that is neither posted nor archived is posted late, with the
//!   holes of the next [`BACKFILL_AHEAD`] bells of its region.
//! - **Catching up** (keeper-pace): an anchor opens the reveal window of
//!   the marches that arrive in its bell, and one not revealed in it loses
//!   half its troops. A keeper that was away first has to read which
//!   marches are in the air. So the anchors of older bells go out after the
//!   pass has read the feed ([`BeaconDuty::plan_late`]), [`LATE_BELLS`] in a
//!   pass, as many as it can settle, and no more of them together than
//!   [`OPEN_MARCHES`] marches wait for. Their seeds follow
//!   [`LATE_SEEDS`] at a time, those a duty waits for first. The newest
//!   bells' go out at the start of a pass ([`BeaconDuty::plan_now`]) where
//!   the feed is quick to read ([`BeaconDuty::hold`]), elsewhere when the
//!   bell ends, if the marches that arrive in it are known by then
//!   ([`BeaconDuty::plan_ended`]).
//!
//! Every rule time comes from the chain's Clock (the `now` of the tick).
//! No anchor is planned for a bell at or after the season's `end_bell`
//! (the program refuses it; W6T-2).

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use rand::seq::SliceRandom;
use solana_address::Address;

use fclient::abi::{tag, Class, BELL_SECS};
use fclient::addr::archive_part;
use fclient::decode::{AnchorArchive, BeaconLog, BellAnchor, SeedCache};
use fclient::ix;
use fclient::ports::{ChainPort, DrandPort, PortResult};

use crate::engine::{BuildCtx, CancelReason, Engine, WriteSpec};
use crate::journal::Journal;
use crate::reads::fetch;
use crate::rounds::Rounds;
use crate::Tick;

/// `PostAnchorMulti`'s region count (v1.2 §5.5, W1-E's tx-size test).
pub const MULTI_MAX_REGIONS: usize = frontier_abi::budgets::MULTI_MAX_REGIONS;
/// Bells one tick scans for anchors (catch-up after an outage).
pub const SCAN_BELLS: u32 = 256;
/// Anchor addresses the float scan reads per tick: 82 `getMultipleAccounts`
/// of 100. The derived reach of a 48-h season, 16 regions, is 5,120 (52).
const FLOAT_KEYS_PER_TICK: usize = 8_192;
/// Bells behind the current one whose anchors are kept for the archive
/// duty: the archive delay, plus the bells an anchor may land after its own
/// (a catch-up posts [`SCAN_BELLS`] back, and the delay counts from the
/// landing), plus a margin for the archive itself. Never less than
/// `rescan_bells` (an operator looking for older float raises that).
pub fn keep_bells(archive_after: u32, rescan_bells: u32) -> u32 {
    (archive_after.div_ceil(BELL_SECS as u32) + SCAN_BELLS + ARCHIVE_MARGIN_BELLS).max(rescan_bells)
}
const ARCHIVE_MARGIN_BELLS: u32 = 32;
/// keeper-rent: the journal's cursor for the first bell that may hold rent of
/// this keeper ([`BeaconDuty::note_rent`]).
pub const RENT_FROM: &str = "rent-from";
/// keeper-marches: how many bells the first scan of a new process goes back at
/// a time on a public node: with 16 regions one call.
pub const FIRST_SCAN: u32 = 6;
/// keeper-marches: how many addresses one [`BeaconDuty::look_behind`] reads of
/// each kind: five calls.
const BEHIND_KEYS: usize = 500;
/// keeper-marches: and how many of them if it looks for caches nobody has a
/// record of (256 nonces for one anchor).
const BEHIND_PROBES: usize = 1_024;
/// Nonces a seed write may rotate through.
const NONCES: usize = 8;
/// Cache addresses probed per tick for anchors whose cache this process
/// has no record of (after a restart: 256 nonces per anchor).
const PROBE_PER_TICK: usize = 2_048;
/// keeper-skip-fix: bells from a wanted anchor on that the backfill checks
/// in its region (two passes' [`LATE_BELLS`]: the province's next holes go
/// out with the first instead of one round trip each).
pub const BACKFILL_AHEAD: u32 = 2 * LATE_BELLS as u32;
/// keeper-skip-fix: regions the backfill reads per tick.
/// keeper-stall2: every region (was 4: the first hole round took 4
/// passes, and a backfill write's mask is checked only against regions
/// read in the same tick). keeper-marches: all together, about five
/// `getMultipleAccounts`; one for each region was half of the calls a long
/// catch-up made on a public node.
pub const BACKFILL_REGIONS_PER_TICK: usize = 16;
/// keeper-pace: the newest ended bells; the anchors and seeds of older ones
/// are the work of a catch-up.
pub const FRESH_BELLS: u32 = 2;
/// keeper-pace: older bells whose anchors are in work at a time. On a public
/// RPC the anchors of 12 bells take a pass about 45 s, a small part of their
/// reveal window; the pass then settles the 12 bells.
pub const LATE_BELLS: usize = 12;
/// keeper-marches: at most so many marches have their windows opened together
/// (one bell's always go together); the next ones follow when these are
/// revealed ([`BeaconDuty::more`]). With the reads around them a public RPC
/// takes a Reveal in two to three seconds, and now and then none for ten: in
/// 24 long stops (the runs of `crate::pace`) the last of 30 stood in its place
/// 201 s after its anchor, the last of 48 243 s, and the window closes
/// after 300. Catching up takes about as long with either.
pub const OPEN_MARCHES: usize = 30;
/// keeper-pace: seeds of older bells in work at a time. Only contested
/// provinces, tickets and (two days later) the archive need them.
pub const LATE_SEEDS: usize = 16;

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
    /// keeper-rent: the bells before the float scan's that may hold rent and
    /// are still to read, `[next, to)`; `None` until the journal was asked.
    older: Option<(u32, u32)>,
    /// keeper-rent: anchors that landed long after their bell and cannot be
    /// archived yet. No duty of the game needs one of them here (one that
    /// waits for a seed says so: [`Self::seeds_waited`]).
    pub late: BTreeMap<(u32, u8), AnchorInfo>,
    /// keeper-rent: what [`RENT_FROM`] was set to last.
    rent_from: Option<u32>,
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
    /// keeper-pace: the bells of the scan window below this were read once.
    looked_to: u32,
    /// keeper-pace: the first bell whose anchors, and whose seeds, belong to
    /// the start of a pass.
    fresh: (u32, u32),
    /// keeper-pace: the newest anchors wait for the feed read, too: always
    /// where a public node is polled for it, elsewhere in the first pass and
    /// after one that did not read it. Such a pass may come to its reveals
    /// only after their window.
    pub hold: bool,
    /// keeper-pace: anchors found on chain since the keeper last took this:
    /// their windows may be running and nobody has revealed for them yet.
    pub found: usize,
    /// keeper-pace: seeds a duty asked for in the last pass and nobody has
    /// posted yet ([`crate::seeds::SeedFinder::waited`]).
    pub seeds_waited: BTreeSet<(u32, u8)>,
    /// keeper-marches: how many marches wait for the anchor of each bell, and
    /// those of the bells in work: 0 again when they are revealed.
    pub marches: BTreeMap<u32, usize>,
    pub opening: usize,
    /// How many older bells this pass still takes in work ([`LATE_BELLS`]).
    room: usize,
    /// Whether the last plan left a bell out because of [`Self::opening`].
    pub more: bool,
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
            older: None,
            late: BTreeMap::new(),
            rent_from: None,
            float_read: 0,
            float_found: 0,
            float_caches: vec![],
            extra_nonces: BTreeMap::new(),
            wanted: BTreeMap::new(),
            backfill_read: 0,
            backfill_planned: 0,
            backfill_dropped: 0,
            looked_to: 0,
            fresh: (0, 0),
            hold: false,
            found: 0,
            marches: BTreeMap::new(),
            opening: 0,
            room: LATE_BELLS,
            more: false,
            seeds_waited: BTreeSet::new(),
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

    /// [`Self::plan_now`] and [`Self::plan_late`] in one: a pass that reads
    /// no feed.
    pub async fn plan<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
        journal: Option<&Journal>,
    ) -> PortResult<()> {
        self.plan_now(t, port, drand, rounds, engine, journal)
            .await?;
        self.plan_late(t, port, drand, rounds, engine).await
    }

    /// Whether a write of this duty goes out at the start of a pass. The
    /// others wait for the feed read (anchors) and for the game's own writes
    /// (seeds).
    pub fn goes_first(&self, w: &WriteSpec) -> bool {
        let bell = w.bell.unwrap_or(u32::MAX);
        match w.kind {
            "seed" => bell >= self.fresh.1,
            _ => !self.hold && bell >= self.fresh.0,
        }
    }

    /// The start of a pass: the newest bells' anchors and seeds, and the
    /// beacon logs.
    pub async fn plan_now<P: ChainPort, D: DrandPort>(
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
        (self.opening, self.room) = (0, LATE_BELLS);
        let skipped = self.skipped.len();
        self.plan_ended(t, port, drand, rounds, engine).await?;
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
        // (On a public node it has its place at the end of a pass:
        // [`Self::look_behind`].)
        let keep = keep_bells(t.clock.archive_after, t.cfg.rescan_bells);
        if t.cfg.has_role("archive") && !t.polled() {
            if let Err(e) = self
                .float_plan(
                    t,
                    b_now.saturating_sub(keep),
                    port,
                    journal,
                    FLOAT_KEYS_PER_TICK,
                )
                .await
            {
                if let Some(j) = journal {
                    let _ = j.alert(t.slot, "float-scan", &format!("read failed, retried: {e}"));
                }
            }
        }
        self.take_late(t);
        self.caches_read(t, port, engine, journal, None).await?;
        for (k, round) in self.seeds_due(t) {
            if k.0 >= self.fresh.1 {
                self.plan_seed(t, k, round, drand, rounds, engine).await;
            }
        }
        self.beacon_log_plan(t, b_now, port, drand, rounds, engine)
            .await?;
        // Keep what the archive duty needs, drop the rest.
        let floor = b_now.saturating_sub(keep);
        let (waited, archives) = (&self.seeds_waited, t.cfg.has_role("archive"));
        let kept = |k: &(u32, u8)| k.0 >= floor || waited.contains(k);
        // (keeper-rent: an older one until it is archived, and then as long as
        // the others: a duty that remembers it on chain must hear that it is
        // not. What was there before this process: as long as it runs.)
        let before = self.older.map_or(0, |(_, to)| to);
        let landed = |a: &AnchorInfo| t.clock.bell_at(a.a).unwrap_or(0);
        self.anchors.retain(|k, a| {
            kept(k) || archives && (!a.archived || k.0 < before || landed(a) >= floor)
        });
        let anchors = &self.anchors;
        let known = |k: &(u32, u8)| kept(k) || anchors.contains_key(k);
        self.first_seen.retain(|b, _| *b >= floor);
        self.probed.retain(known);
        self.journal_checked.retain(known);
        self.contested_bells.retain(|b| *b >= floor);
        self.extra_nonces.retain(|k, _| known(k));
        if archives {
            self.note_rent(journal);
        }
        Ok(())
    }

    /// keeper-rent: those of [`Self::late`] that can be archived now go to the
    /// others: their seeds are due. Nobody has posted one before (a seed this
    /// keeper posted for a duty is in its journal), so none is looked for with
    /// 256 nonces.
    fn take_late(&mut self, t: &Tick<'_>) {
        let ready = |a: &AnchorInfo| t.clock.archive_after(a.a) <= t.now;
        let due = self.late.iter().filter(|(_, a)| ready(a));
        let due: Vec<_> = due.map(|(k, a)| (*k, *a)).collect();
        for (k, a) in due {
            self.late.remove(&k);
            if landed_late(t, k.0, &a) {
                self.probed.insert(k);
            }
            self.anchors.entry(k).or_insert(a);
        }
    }

    /// keeper-rent: writes down for the next process from which bell on there
    /// may be rent: the first bell with an anchor that is not archived, or that
    /// the backfill is about to post one for, less a margin (the caches of the
    /// last ones archived are still open), or that nobody has read yet.
    fn note_rent(&mut self, journal: Option<&Journal>) {
        let (Some(j), Some(older)) = (journal, self.older) else {
            return;
        };
        let known = self.anchors.iter().filter(|(_, a)| !a.archived);
        let known = known.map(|(k, _)| k.0).next();
        let late = self.late.keys().map(|k| k.0).next();
        let wanted = self.wanted.values().copied().min();
        let held = [known, late, wanted].into_iter().flatten().min();
        let held = held.map(|b| b.saturating_sub(ARCHIVE_MARGIN_BELLS));
        let unread = |(next, to): (u32, u32)| (next < to).then_some(next);
        let float = self.float_scan.and_then(unread);
        let float = float.map(|next| next.max(older.1));
        let from = [unread(older), float, held].into_iter().flatten().min();
        let new = from.filter(|_| from != self.rent_from);
        if new.is_some_and(|b| j.set_cursor(RENT_FROM, &b.to_string()).is_ok()) {
            self.rent_from = from;
        }
    }

    /// keeper-marches: what a new process on a public node has still to find of
    /// the bells before its first scan, a part at a time, for the end of a
    /// pass: the float scan with the caches that the journal names, and then
    /// the caches nobody has a record of (their seeds are not posted before).
    /// keeper-rent: in this order. The scan is over after a few passes; the
    /// caches first (256 addresses for one anchor), and a process started in a
    /// catch-up came to the old rent after hours.
    pub async fn look_behind<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        journal: Option<&Journal>,
    ) -> PortResult<()> {
        let Some(b_now) = t.clock.bell_at(t.now).filter(|_| t.polled()) else {
            return Ok(());
        };
        let read = self.float_read;
        if t.cfg.has_role("archive") {
            let keep = keep_bells(t.clock.archive_after, t.cfg.rescan_bells);
            self.float_plan(t, b_now.saturating_sub(keep), port, journal, BEHIND_KEYS)
                .await?;
        }
        let probes = [BEHIND_PROBES, 0][usize::from(self.float_read > read)];
        self.caches_read(t, port, engine, journal, Some(probes))
            .await
    }

    /// The ended bells among the last `bells` (the archive delay) that nobody
    /// has looked at yet.
    pub fn unread(&self, now_bell: Option<u32>, bells: u32) -> std::ops::Range<u32> {
        let now = now_bell.unwrap_or(0);
        let (next, to) = self.float_scan.unwrap_or((0, now));
        next.max(now.saturating_sub(bells))..to
    }

    /// Reads the anchors of the newest bells that have ended and, unless they
    /// are held ([`Self::hold`]), plans those that are missing.
    pub async fn plan_ended<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
    ) -> PortResult<()> {
        let Some(b_now) = t.clock.bell_at(t.now) else {
            return Ok(());
        };
        let anchors = b_now.min(t.season.end_bell).saturating_sub(FRESH_BELLS);
        // (a seed is public this much later than its anchor)
        let later = (t.clock.window(b_now) + t.clock.seed_margin) / BELL_SECS as u32;
        self.fresh = (anchors, anchors.saturating_sub(later));
        self.anchors_plan(t, b_now, port, drand, rounds, engine)
            .await
    }

    /// keeper-pace: the work of a catch-up, for after the pass has read the
    /// feed: the anchors of the oldest [`LATE_BELLS`] bells without one
    /// (first the ones behind the scan window that a province waits for),
    /// the newest anchors if they were held ([`Self::hold`]), and
    /// [`LATE_SEEDS`] seeds. A bell or seed whose writes the program refuses
    /// takes no place of another. keeper-marches: a pass makes such a plan
    /// again while it says [`Self::more`].
    pub async fn plan_late<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
    ) -> PortResult<()> {
        self.more = false;
        let Some(start) = self.next_bell else {
            return Ok(()); // `plan_now` has not looked yet
        };
        self.anchors_of_waited(t, port).await?;
        let behind = self
            .backfill_plan(t, start, port, drand, rounds, engine)
            .await?;
        let end = self.looked_to;
        let late = start..self.fresh.0.min(end);
        // Those posted in an earlier pass: have they landed?
        let sent: Vec<u32> = late
            .clone()
            .filter(|b| self.first_seen.contains_key(b))
            .collect();
        self.read_anchors(t, port, engine, &sent).await?;
        self.room = self.room.saturating_sub(behind);
        for b in late {
            if self.room == 0 {
                break;
            }
            match self.plan_anchors(t, b, drand, rounds, engine).await {
                None => break,
                Some(waits) => self.room -= usize::from(waits),
            }
        }
        if self.hold {
            self.plan_newest(t, drand, rounds, engine).await;
        }
        self.advance();
        let (tracked, mut new): (Vec<_>, Vec<_>) = self
            .seeds_due(t)
            .into_iter()
            .filter(|(k, _)| k.0 < self.fresh.1)
            .partition(|(k, _)| self.seeds.contains_key(k));
        let in_work = tracked
            .iter()
            .filter_map(|(k, _)| Some((k, self.seeds.get(k)?)))
            .filter(|(k, s)| engine.is_pending(&seed_key(k.0, k.1, s.nonces[s.idx])))
            .count();
        new.sort_by_key(|(k, _)| (!self.seeds_waited.contains(k), *k));
        new.truncate(LATE_SEEDS.saturating_sub(in_work));
        for (k, round) in tracked.into_iter().chain(new) {
            self.plan_seed(t, k, round, drand, rounds, engine).await;
        }
        Ok(())
    }

    /// The anchors of the seeds a duty waits for that lie behind the window
    /// ([`Self::backfill_plan`] posts those and keeps none). Without them
    /// nobody posted the seed, and a province where a march had arrived in
    /// such a bell was never settled again.
    async fn anchors_of_waited<P: ChainPort>(&mut self, t: &Tick<'_>, port: &P) -> PortResult<()> {
        let want: Vec<(u32, u8)> = self
            .seeds_waited
            .iter()
            .filter(|k| self.regions.contains(&k.1) && !self.anchors.contains_key(k))
            .take(LATE_SEEDS)
            .copied()
            .collect();
        if want.is_empty() {
            return Ok(());
        }
        let keys: Vec<Address> = want.iter().map(|&(b, r)| t.addrs.anchor(b, r)).collect();
        let got = fetch(port, &keys).await?;
        for (&(b, r), acct) in want.iter().zip(got) {
            if let Some(info) = anchor_info(t, b, r, acct) {
                self.late.remove(&(b, r));
                self.anchors.insert((b, r), info);
            }
        }
        Ok(())
    }

    /// Reads the anchors that were sent and not seen on chain yet; whether
    /// one is still missing. A march is revealed only after its anchor was
    /// seen ([`crate::play`]), and the anchor opens the window when it lands.
    pub async fn see_landed<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
    ) -> PortResult<bool> {
        let chunks = self.chunks().len();
        let next = self.next_bell.unwrap_or(0);
        let sent: Vec<u32> = (next..self.looked_to)
            .filter(|&b| {
                (0..chunks).any(|i| engine.first_slot(&multi_key(b, i)).is_some())
                    && !self.missing(b).is_empty()
            })
            .collect();
        self.read_anchors(t, port, engine, &sent).await?;
        self.advance();
        // (those behind the scan window are not kept: a duty that needs one
        // reads it)
        let (mut behind, mut keys) = (vec![], vec![]);
        for k in engine.pending_keys() {
            if let (Some(_), Some((b, _, Some(mask)))) =
                (engine.first_slot(&k), parse_multi_key(&k))
            {
                let named = (0..16u8).filter(|r| mask & (1 << r) != 0);
                let before = keys.len();
                keys.extend(named.map(|r| t.addrs.anchor(b, r)));
                behind.push((k, keys.len() - before));
            }
        }
        let mut got = fetch(port, &keys).await?.into_iter();
        let mut waits = false;
        for (k, named) in behind {
            let there = got.by_ref().take(named).flatten().count();
            self.found += there;
            if there == named {
                engine.cancel(&k, CancelReason::ChainStateObserved);
            }
            waits |= there < named;
        }
        Ok(waits || sent.iter().any(|&b| !self.missing(b).is_empty()))
    }

    /// The scan window: reads the anchors of its bells (each bell once; after
    /// that only the newest, and in [`Self::plan_late`] those in work) and
    /// plans the newest bells' missing ones.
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
        let window = b_now.saturating_sub(t.cfg.rescan_bells.min(SCAN_BELLS));
        let mut start = match self.next_bell {
            Some(next) => next,
            None if t.polled() => self.first_scan(t, port, engine, window, last).await?,
            None => window,
        };
        self.next_bell = Some(start);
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
        let from = start.max(self.looked_to.min(self.fresh.0));
        let bells: Vec<u32> = (from..=end).collect();
        self.read_anchors(t, port, engine, &bells).await?;
        self.looked_to = self.looked_to.max(end + 1);
        if !self.hold {
            self.plan_newest(t, drand, rounds, engine).await;
        }
        self.advance();
        Ok(())
    }

    /// keeper-marches: where the scan of a new process starts on a public node.
    /// It goes back from bell `last`, [`FIRST_SCAN`] bells at a time and not
    /// before `window`, to the first of these stretches in which no anchor is
    /// missing: anchors are posted in the order of their bells. A hole further
    /// back is posted when a province waits for it ([`Self::wanted`]).
    async fn first_scan<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        window: u32,
        last: u32,
    ) -> PortResult<u32> {
        let mut start = (last + 1).max(window);
        while start > window {
            let end = start;
            start = end.saturating_sub(FIRST_SCAN).max(window);
            let bells: Vec<u32> = (start..end).collect();
            self.read_anchors(t, port, engine, &bells).await?;
            if bells.iter().all(|&b| self.missing(b).is_empty()) {
                break;
            }
        }
        self.looked_to = last + 1;
        Ok(start)
    }

    /// Plans the missing anchors of the newest bells.
    async fn plan_newest<D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
    ) {
        for b in self.fresh.0.max(self.next_bell.unwrap_or(0))..self.looked_to {
            if self
                .plan_anchors(t, b, drand, rounds, engine)
                .await
                .is_none()
            {
                break;
            }
        }
    }

    /// The regions of `bell` whose anchor is not known.
    fn missing(&self, bell: u32) -> Vec<u8> {
        self.regions
            .iter()
            .copied()
            .filter(|&r| !self.anchors.contains_key(&(bell, r)))
            .collect()
    }

    /// Moves [`Self::next_bell`] past the bells whose anchors are all known.
    fn advance(&mut self) {
        let Some(mut next) = self.next_bell else {
            return;
        };
        while next < self.looked_to && self.missing(next).is_empty() {
            next += 1;
        }
        self.next_bell = Some(next);
    }

    /// Reads the anchors of `bells` not known yet; the writes of those found
    /// have nothing left to do.
    async fn read_anchors<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        bells: &[u32],
    ) -> PortResult<()> {
        let want: Vec<(u32, u8)> = bells
            .iter()
            .flat_map(|&b| self.missing(b).into_iter().map(move |r| (b, r)))
            .collect();
        if want.is_empty() {
            return Ok(());
        }
        let keys: Vec<Address> = want.iter().map(|&(b, r)| t.addrs.anchor(b, r)).collect();
        let got = fetch(port, &keys).await?;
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
            self.found += 1;
        }
        let chunks = self.chunks();
        for &b in bells {
            let missing = self.missing(b);
            for (i, c) in chunks.iter().enumerate() {
                if c.iter().all(|r| !missing.contains(r)) {
                    engine.cancel(&multi_key(b, i), CancelReason::ChainStateObserved);
                }
            }
        }
        Ok(())
    }

    /// How many marches wait for the anchor of `bell`.
    fn marching(&self, bell: u32) -> usize {
        self.marches.get(&bell).copied().unwrap_or(0)
    }

    /// Whether the windows of `bell` are opened with those in work (alone
    /// they always are; [`OPEN_MARCHES`]). A bell whose anchors the program
    /// refuses takes no place of another.
    fn opens(&mut self, bell: u32) -> bool {
        let opens = self.opening == 0 || self.opening + self.marching(bell) <= OPEN_MARCHES;
        self.more |= !opens;
        opens
    }

    /// Plans the missing anchors of `bell`, the combined form and the
    /// fallbacks. `None`: its round is not out yet, or windows enough are open
    /// (so nor a later bell's); else whether a write of the bell waits to
    /// land.
    async fn plan_anchors<D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        b: u32,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
    ) -> Option<bool> {
        let missing = self.missing(b);
        if missing.is_empty() {
            return Some(false);
        }
        let round = t.clock.tlock_round(b);
        if t.clock.drand.round_time(round) > t.now || !self.opens(b) {
            return None;
        }
        let arg = Arc::new(rounds.get(drand, round, t.slot).await?);
        let first = *self.first_seen.entry(b).or_insert(t.slot);
        let mut waits = false;
        for (i, c) in self.chunks().iter().enumerate() {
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
            let new = c.iter().filter(|r| missing.contains(r)).count();
            engine.set_creates(&multi_key(b, i), new);
            waits |= engine.is_pending(&multi_key(b, i));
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
            waits |= engine.is_pending(&anchor_key(b, r));
        }
        if waits {
            self.opening += self.marching(b);
        }
        Some(waits)
    }

    /// keeper-skip-fix: the anchors behind the scan window that a consumer
    /// asked for ([`Self::wanted`]), with the holes after them in the same
    /// region ([`BACKFILL_AHEAD`] bells, not into the window). Reads each
    /// bell's BellAnchor and the archives of its half days; a bell with
    /// neither gets a `PostAnchorMulti` naming only such regions (an
    /// archived region in the mask fails the whole transaction:
    /// `Archived`), one write per bell and region chunk. A region whose
    /// read finds nothing missing is done. Not kept in [`Self::anchors`];
    /// keeper-rent: for the archive in [`Self::late`].
    /// keeper-pace: the oldest bells with a hole, as many as the pass has
    /// [`Self::room`] for; returns how many of them wait for a write to land.
    async fn backfill_plan<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        window_start: u32,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
    ) -> PortResult<usize> {
        // The window's own bells are its business.
        self.wanted.retain(|_, b| *b < window_start);
        if self.wanted.is_empty() || self.room == 0 {
            return Ok(0);
        }
        let mut picks: Vec<(u32, u8)> = self.wanted.iter().map(|(&r, &b)| (b, r)).collect();
        picks.sort();
        picks.truncate(BACKFILL_REGIONS_PER_TICK);
        let mut missing: BTreeMap<u32, Vec<u8>> = BTreeMap::new();
        // keeper-stall2: the regions read at each bell (a pending backfill
        // write is judged against these only).
        let mut read: BTreeMap<u32, Vec<u8>> = BTreeMap::new();
        let (mut spans, mut keys) = (vec![], vec![]);
        for (from, r) in picks {
            let bells = from..from.saturating_add(BACKFILL_AHEAD).min(window_start);
            let parts: BTreeSet<u32> = bells.clone().map(archive_part).collect();
            keys.extend(bells.clone().map(|b| t.addrs.anchor(b, r)));
            keys.extend(parts.iter().map(|&p| t.addrs.archive(r, p)));
            spans.push((r, bells, parts));
        }
        let mut got = fetch(port, &keys).await?.into_iter();
        self.backfill_read += keys.len() as u64;
        for (r, bells, parts) in spans {
            let an_got: Vec<_> = got.by_ref().take(bells.len()).collect();
            let archives: BTreeMap<u32, AnchorArchive> = parts
                .iter()
                .zip(got.by_ref())
                .filter_map(|(&p, a)| {
                    let ar = a
                        .as_ref()
                        .filter(|a| a.owner == t.addrs.program)
                        .and_then(|a| AnchorArchive::decode(&a.data).ok())?;
                    (ar.region == r && ar.part == p && ar.season_id == t.addrs.season_id)
                        .then_some((p, ar))
                })
                .collect();
            let mut hole = None;
            for (b, acct) in bells.zip(an_got) {
                read.entry(b).or_default().push(r);
                if let Some(info) = anchor_info(t, b, r, acct) {
                    if t.cfg.has_role("archive") && !self.anchors.contains_key(&(b, r)) {
                        self.late.insert((b, r), info);
                    }
                    continue;
                }
                if archives
                    .get(&archive_part(b))
                    .is_some_and(|ar| ar.tombstoned(b))
                {
                    continue;
                }
                hole.get_or_insert(b);
                missing.entry(b).or_default().push(r);
            }
            // (the next time from here on: a duty that needs an earlier one
            // asks for it again)
            match hole {
                Some(b) => self.wanted.insert(r, b),
                None => self.wanted.remove(&r),
            };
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
        // Per bell with a hole: whether a write of it is pending, and the new
        // ones it needs.
        let mut plan: BTreeMap<u32, (bool, Vec<_>)> = BTreeMap::new();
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
                if covered {
                    plan.entry(b).or_default().0 = true;
                } else if mask != 0 {
                    plan.entry(b).or_default().1.push((i, mask));
                }
            }
        }
        let mut in_work = 0;
        for (b, (mut waits, writes)) in plan {
            if in_work >= self.room {
                break;
            }
            let round = t.clock.tlock_round(b);
            if t.clock.drand.round_time(round) > t.now || !self.opens(b) {
                break;
            }
            let Some(arg) = rounds.get(drand, round, t.slot).await else {
                break;
            };
            let arg = Arc::new(arg);
            for (i, mask) in writes {
                let (a, arg2, ben) = (t.addrs.clone(), arg.clone(), t.cfg.beneficiary);
                let key = backfill_key(b, i, mask);
                if engine.ensure(
                    WriteSpec {
                        key: key.clone(),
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
                engine.set_creates(&key, mask.count_ones() as usize);
                waits |= engine.is_pending(&key);
            }
            if waits {
                in_work += 1;
                self.opening += self.marching(b);
            }
        }
        Ok(in_work)
    }

    /// The float scan: the anchors of `[floor, first bell the anchor scan
    /// covered)` that are still on chain, once per process, oldest (due
    /// first) first, and the caches of those already archived. Plans no write.
    /// One call reads at most `most` anchors. keeper-rent: after them the older
    /// bells that may hold rent, unless a province waits for the anchor of a
    /// bell behind the window: then the keeper has better things to do, and
    /// the provinces need what the archive would take away.
    async fn float_plan<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        floor: u32,
        port: &P,
        journal: Option<&Journal>,
        most: usize,
    ) -> PortResult<()> {
        let Some((next, to)) = self.float_scan else {
            return Ok(());
        };
        let from = next.max(floor);
        if self.older.is_none() {
            // (a journal that cannot be read is asked again in the next pass)
            if let Ok(rent) = rent_from(journal) {
                self.older = Some((rent.unwrap_or(from).min(from), from));
            }
        }
        if from < to {
            let end = self.read_float(t, (from, to), port, journal, most).await?;
            self.float_scan = Some((end, to));
            return Ok(());
        }
        self.float_scan = Some((to, to));
        let older = self.older.filter(|(next, to)| next < to);
        if let Some(older) = older.filter(|_| self.wanted.is_empty()) {
            let end = self.read_float(t, older, port, journal, most).await?;
            self.older = Some((end, older.1));
        }
        Ok(())
    }

    /// Reads the first bells of `[from, to)` for [`Self::float_plan`]; the first
    /// one it left.
    async fn read_float<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        (from, to): (u32, u32),
        port: &P,
        journal: Option<&Journal>,
        most: usize,
    ) -> PortResult<u32> {
        let bells = (most / self.regions.len().max(1)).max(1) as u32;
        let end = to.min(from.saturating_add(bells));
        let want: Vec<(u32, u8)> = (from..end)
            .flat_map(|b| self.regions.iter().map(move |&r| (b, r)))
            .collect();
        let keys: Vec<Address> = want.iter().map(|&(b, r)| t.addrs.anchor(b, r)).collect();
        let got = fetch(port, &keys).await?;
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
            fetch(port, &cache_keys).await?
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
            let Some(info) = info else { continue };
            self.float_found += 1;
            if landed_late(t, k.0, &info) && !self.anchors.contains_key(&k) {
                self.late.insert(k, info);
            } else {
                self.late.remove(&k);
                self.anchors.entry(k).or_insert(info);
            }
        }
        Ok(end)
    }

    /// Reads the seed caches that may have appeared. keeper-marches: on a
    /// public node the start of a pass reads those of its own writes, those the
    /// journal names for the bells of the anchor scan, and what a duty waits
    /// for; [`Self::look_behind`] reads the others (`behind`: at most so many
    /// addresses of caches nobody has a record of).
    async fn caches_read<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        journal: Option<&Journal>,
        behind: Option<usize>,
    ) -> PortResult<()> {
        // Which cache addresses to look at: every nonce a tracked write has
        // tried; for an anchor this process did not see land (a restart,
        // another keeper), the nonces its journal names, then — bounded per
        // tick — all 256.
        let mut want: Vec<((u32, u8), u8)> = vec![];
        for (k, s) in self.seeds.iter().filter(|_| behind.is_none()) {
            for n in &s.nonces[..=s.idx] {
                want.push((*k, *n));
            }
        }
        let mut probe_budget = match behind {
            Some(most) => most,
            None if t.polled() => BEHIND_PROBES,
            None => PROBE_PER_TICK,
        };
        let mut unknown: Vec<(u32, u8)> = self
            .anchors
            .iter()
            .filter(|(k, a)| a.cache.is_none() && !a.archived && !self.seeds.contains_key(k))
            .map(|(k, _)| *k)
            .collect();
        // The float scan's anchors take the probe budget last: the newer
        // bells' seeds are what marches and tickets wait for.
        let float_to = self.float_scan.map_or(0, |(_, to)| to);
        unknown.sort_by_key(|k| (!self.seeds_waited.contains(k), k.0 < float_to, *k));
        let (mut named, mut all) = (vec![], vec![]);
        for (b, r) in unknown {
            let (old, waited) = (b < float_to, self.seeds_waited.contains(&(b, r)));
            let first = t.polled() && behind.is_none();
            if first && old && !waited {
                continue;
            }
            if self.journal_checked.insert((b, r)) {
                named.push((b, r));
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
                && (!first || waited)
            {
                // Not seen landing by this process and not in its journal:
                // any keeper's cache counts, so look at all 256 nonces.
                probe_budget -= 256;
                self.probed.insert((b, r));
                all.push((b, r));
                want.extend((0..=255).map(|n| ((b, r), n)));
            }
        }
        if !want.is_empty() {
            let keys: Vec<Address> = want
                .iter()
                .map(|&((b, r), n)| t.addrs.seed_cache(b, r, n))
                .collect();
            let got = match fetch(port, &keys).await {
                Ok(got) => got,
                Err(e) => {
                    // (not looked at: once more. As if the journal named none,
                    // each of them was then asked for with all 256 nonces.)
                    self.journal_checked.retain(|k| !named.contains(k));
                    self.probed.retain(|k| !all.contains(k));
                    return Err(e);
                }
            };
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
        Ok(())
    }

    /// The anchors without a cache whose seed is public, each with its round.
    fn seeds_due(&self, t: &Tick<'_>) -> Vec<((u32, u8), u64)> {
        self.anchors
            .iter()
            .filter(|(k, a)| a.cache.is_none() && !a.archived && self.probed_or_seen(k))
            .map(|(k, a)| (*k, t.clock.seed_round(k.0, a.a)))
            .filter(|(_, round)| t.clock.drand.round_time(*round) <= t.now)
            .collect()
    }

    /// The seed write of `(b, r)`: a new one, or the nonce switch of one
    /// that did not land.
    async fn plan_seed<D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        (b, r): (u32, u8),
        round: u64,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
    ) {
        let Some(arg) = rounds.get(drand, round, t.slot).await else {
            return;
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
            let switch = t.cfg.nonce_switch_slots.max(1);
            if t.slot < f + switch || track.idx + 1 >= track.nonces.len() {
                return;
            }
            // Not landed within the switch time: a held cache address
            // must not stall the seed; the next random nonce goes out.
            engine.cancel(&key, CancelReason::SupersededNonce);
            track.idx += 1;
        } else if engine.is_pending(&key) {
            return;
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
        let got = fetch(port, &keys).await?;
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

/// keeper-rent: whether the anchor of bell `b` was posted by a catch-up, when
/// its bell lay behind the scan window already.
fn landed_late(t: &Tick<'_>, b: u32, a: &AnchorInfo) -> bool {
    let landed = t.clock.bell_at(a.a);
    landed.is_some_and(|at| at > b.saturating_add(SCAN_BELLS))
}

/// keeper-rent: the first bell that may hold rent of this keeper: what the last
/// process wrote down, or else the first bell the journal has an anchor of.
fn rent_from(journal: Option<&Journal>) -> Result<Option<u32>, String> {
    let Some(j) = journal else { return Ok(None) };
    match j.cursor(RENT_FROM)?.and_then(|b| b.parse().ok()) {
        Some(b) => Ok(Some(b)),
        None => j.oldest_anchor(),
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
            let rent = fclient::rent::RentSysvar {
                lamports_per_byte_year: 2_575,
                exemption_threshold: 1.0,
                burn_percent: 0,
            };
            engine.rent = Some(rent);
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
            for b in 54..65 {
                assert_eq!(
                    regions_of(b, 0),
                    Some(vec![3]),
                    "bell {b}: region 3's lookahead"
                );
            }
            assert_eq!(regions_of(65, 0), None, "LATE_BELLS bells from 53");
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
                Some(&53),
                "from its first hole on, until a read finds none"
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
            assert_eq!(behind.len(), LATE_BELLS, "bells 53..65: {behind:?}");
            // (the window's own older bells wait their turn; its newest do not)
            assert!(!engine.is_pending(&multi_key(start, 0)));
            assert!(engine.is_pending(&multi_key(b_now - 1, 0)));

            assert_eq!(
                key_of(&engine, 53, 0).as_deref(),
                Some("anchor-multi:53:0:m18")
            );
            // (keeper-silent: it takes the rent of those two)
            let one = rent.minimum_balance(fclient::abi::size::BELL_ANCHOR);
            let two = one.map(|l| 2 * l);
            assert_eq!(Some(engine.front_of("anchor-multi:53:0:m18")), two.ok());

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
        /// keeper-marches: in one list, and no further than it is to post;
        /// once the pass has its share in work, nothing.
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
            let mut rounds = rounds_of_ended_bells(&season, 1_000);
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
            // 24 anchors and the archive of their half day (72..144: part 1)
            let of_region = |r: u8| {
                let bells = 100 + r as u32..100 + r as u32 + BACKFILL_AHEAD;
                let anchors = bells.map(|b| addrs.anchor(b, r));
                anchors.chain([addrs.archive(r, 1)]).collect::<Vec<_>>()
            };
            let regions = 0..BACKFILL_REGIONS_PER_TICK as u8;
            let want: Vec<Address> = regions.flat_map(of_region).collect();
            let calls = port.take_calls();
            let first = calls.iter().position(|keys| keys[0] == want[0]).unwrap();
            let read = calls[first..].iter().take(want.len().div_ceil(100));
            assert_eq!(read.flatten().copied().collect::<Vec<_>>(), want);
            duty.plan_late(&t, &port, &drand, &mut rounds, &mut engine)
                .await
                .unwrap();
            let again = port.take_calls().concat();
            assert!(again.iter().all(|k| !want.contains(k)));
            assert_eq!(duty.wanted.len(), 16, "every region still has its holes");
        }

        /// A world 120 bells old, every bell's round out.
        struct Late {
            season: Season,
            addrs: Addresses,
            cfg: KeeperConfig,
            port: FakePort,
            rounds: Rounds,
            engine: Engine,
            duty: BeaconDuty,
            /// Every anchor address of the world, by its bell.
            bell_of: BTreeMap<Address, u32>,
        }

        const LATE_NOW: u32 = 120;

        impl Late {
            fn new() -> Late {
                let info = quicknet_info();
                let season = testkit::season(info.genesis_time + 3_000, 100_000, &info);
                let program = Address::new_from_array([0x5F; 32]);
                let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xBE; 32]));
                let addrs = Addresses::new(program, 7);
                let bell_of = (0..LATE_NOW)
                    .flat_map(|b| (0..16u8).map(move |r| (b, r)))
                    .map(|(b, r)| (addrs.anchor(b, r), b))
                    .collect();
                Late {
                    rounds: rounds_of_ended_bells(&season, LATE_NOW),
                    duty: BeaconDuty::new(cfg.regions.clone()),
                    engine: Engine::new(Budgets::placeholder(), EngineParams::default()),
                    port: FakePort::default(),
                    season,
                    addrs,
                    cfg,
                    bell_of,
                }
            }

            /// Both halves of a pass, `before` and after the feed read.
            async fn plan(&mut self, slot: u64, before: bool) {
                let clock = SeasonClock::from_season(&self.season);
                let t = Tick {
                    slot,
                    now: self.season.genesis_ts + LATE_NOW as i64 * 600 + 100,
                    season: &self.season,
                    clock,
                    addrs: &self.addrs,
                    cfg: &self.cfg,
                };
                let (duty, port) = (&mut self.duty, &self.port);
                let (rounds, engine) = (&mut self.rounds, &mut self.engine);
                if before {
                    duty.plan_now(&t, port, &PublicDrand, rounds, engine, None)
                        .await
                } else {
                    duty.plan_late(&t, port, &PublicDrand, rounds, engine).await
                }
                .unwrap();
            }

            /// When [`Self::post`] posts the anchors of `b`: 5 s after it ended.
            fn posted_at(&self, b: u32) -> i64 {
                self.season.genesis_ts + (b as i64 + 1) * 600 + 5
            }

            fn post(&self, bells: impl IntoIterator<Item = u32>) {
                for b in bells {
                    for r in 0..16u8 {
                        let d = testkit::bell_anchor(7, b, r, self.posted_at(b), 1);
                        self.port.put(
                            self.addrs.anchor(b, r),
                            testkit::acct(self.addrs.program, d),
                        );
                    }
                }
            }

            /// The bells with a combined anchor waiting to be sent.
            fn waiting(&self) -> Vec<u32> {
                let keys = self.engine.pending_keys();
                let bells: BTreeSet<u32> = keys
                    .iter()
                    .filter_map(|k| parse_multi_key(k))
                    .map(|(b, _, _)| b)
                    .collect();
                bells.into_iter().collect()
            }

            /// The bells whose anchors were read since the last call.
            fn read(&self) -> Vec<u32> {
                let calls = self.port.take_calls();
                let bells: BTreeSet<u32> = calls
                    .iter()
                    .flatten()
                    .filter_map(|k| self.bell_of.get(k).copied())
                    .collect();
                bells.into_iter().collect()
            }

            fn seeds(&self) -> BTreeSet<(u32, u8)> {
                self.engine
                    .pending_keys()
                    .iter()
                    .filter_map(|k| k.strip_prefix("seed:"))
                    .map(|k| {
                        let mut p = k.split(':').map(|x| x.parse::<u32>().unwrap());
                        (p.next().unwrap(), p.next().unwrap() as u8)
                    })
                    .collect()
            }
        }

        /// Whether a write of `kind` for `bell` goes out at a pass's start.
        fn first(duty: &BeaconDuty, kind: &'static str, bell: u32) -> bool {
            duty.goes_first(&WriteSpec {
                key: String::new(),
                kind,
                tag: 0,
                class: Class::D,
                bell: Some(bell),
                region: None,
                build: Arc::new(|_: &BuildCtx| vec![]),
                deadline_slot: None,
                not_before_slot: 0,
                fixed_payer: None,
            })
        }

        /// keeper-pace: after a stop of 120 bells the start of a pass plans
        /// the two newest bells only. The oldest 12 follow once the feed was
        /// read, and the next 12 when those have landed. A bell's anchors are
        /// read once, and again only while its writes are out.
        #[tokio::test]
        async fn a_catch_up_goes_in_steps_after_the_feed() {
            let mut w = Late::new();
            let newest = [LATE_NOW - 2, LATE_NOW - 1];
            w.plan(5_000, true).await;
            assert_eq!(w.waiting(), newest);
            assert_eq!(w.read(), (0..LATE_NOW).collect::<Vec<u32>>());
            w.plan(5_000, false).await;
            assert_eq!(
                w.waiting(),
                (0..12).chain(newest).collect::<Vec<u32>>(),
                "the oldest LATE_BELLS bells"
            );
            assert!(w.read().is_empty(), "none of them was out yet");
            assert!(first(&w.duty, "anchor-multi", newest[0]));
            assert!(!first(&w.duty, "anchor-multi", newest[0] - 1));
            assert!(!first(&w.duty, "anchor", 0));

            // Only half of them land: the others stay, six more come.
            w.post((0..6).chain(newest));
            w.plan(5_050, true).await;
            assert_eq!(w.read(), newest);
            w.plan(5_050, false).await;
            assert_eq!(w.read(), (0..12).collect::<Vec<u32>>());
            assert_eq!(w.waiting(), (6..18).collect::<Vec<u32>>());
            assert_eq!(w.duty.next_bell, Some(6));
        }

        /// keeper-silent: the keeper knows what each of its combined writes
        /// takes: the rent of the anchors that are missing, not of all that
        /// one could name. At the start of a pass and for older turns.
        #[tokio::test]
        async fn a_combined_anchor_takes_the_rent_of_what_is_missing() {
            let mut w = Late::new();
            let rent = fclient::rent::RentSysvar {
                lamports_per_byte_year: 2_575,
                exemption_threshold: 1.0,
                burn_percent: 0,
            };
            w.engine.rent = Some(rent);
            let one = rent
                .minimum_balance(fclient::abi::size::BELL_ANCHOR)
                .unwrap();
            let takes = |w: &Late, bell: u32| -> u64 {
                let keys = w.engine.pending_keys();
                let of = |k: &&String| parse_multi_key(k).is_some_and(|m| m.0 == bell);
                keys.iter().filter(of).map(|k| w.engine.front_of(k)).sum()
            };
            let at = |w: &Late, b: u32, r: u8| {
                let d = testkit::bell_anchor(7, b, r, w.posted_at(b), 1);
                let there = testkit::acct(w.addrs.program, d);
                w.port.put(w.addrs.anchor(b, r), there);
            };
            let newest = LATE_NOW - 1;
            for r in [0, 1, 2, 9] {
                at(&w, newest, r);
                at(&w, 3, r);
            }
            for before in [true, false] {
                w.plan(5_000, before).await;
            }
            assert_eq!(takes(&w, newest - 1), 16 * one);
            assert_eq!(takes(&w, newest), 12 * one);
            assert_eq!((takes(&w, 2), takes(&w, 3)), (16 * one, 12 * one));
        }

        /// keeper-pace: in a pass that may be slow (or while the feed cannot
        /// be read) the newest anchors wait for the feed, too.
        #[tokio::test]
        async fn a_slow_pass_posts_no_anchor_before_the_feed() {
            let mut w = Late::new();
            w.duty.hold = true;
            for slot in [5_000, 5_050] {
                w.plan(slot, true).await;
                assert!(w.waiting().is_empty());
            }
            assert!(!first(&w.duty, "anchor-multi", LATE_NOW - 1));
            assert!(first(&w.duty, "seed", LATE_NOW - 1), "a seed opens nothing");
            w.plan(5_050, false).await;
            assert_eq!(
                w.waiting(),
                (0..12)
                    .chain([LATE_NOW - 2, LATE_NOW - 1])
                    .collect::<Vec<u32>>()
            );
        }

        /// keeper-marches: a late anchor opens the window of every march that
        /// waits for it. No more are opened together than can be revealed in
        /// time, the newest turns last; a turn with more goes alone. When they
        /// are revealed the same pass opens the next, twelve turns in all.
        #[tokio::test]
        async fn no_more_windows_are_opened_than_can_be_served() {
            let newest = [LATE_NOW - 2, LATE_NOW - 1];
            let mut w = Late::new();
            w.duty.hold = true;
            w.duty.marches = (0..LATE_NOW).map(|b| (b, OPEN_MARCHES / 3)).collect();
            w.duty.marches.extend(newest.map(|b| (b, OPEN_MARCHES)));
            w.duty.marches.insert(5, OPEN_MARCHES + 1);
            w.plan(5_000, true).await;
            for (landed, opens) in [
                (0..0, vec![0, 1, 2]),
                // (two of the last ones have not landed)
                (0..1, vec![1, 2, 3]),
                (1..4, vec![4]),
                (4..5, vec![5]),
                (5..6, vec![6, 7, 8]),
                (6..9, vec![9]),
                (9..10, vec![newest[0]]),
            ] {
                w.post(landed);
                w.duty.opening = 0;
                w.plan(5_000, false).await;
                assert_eq!(w.waiting(), opens);
                assert!(w.duty.more);
            }
            // The next pass. Where nobody marches: twelve turns at once, and
            // the newest.
            w.duty.marches.clear();
            w.post([newest[0]]);
            w.plan(5_150, true).await;
            w.plan(5_150, false).await;
            let all: Vec<u32> = (10..22).chain([newest[1]]).collect();
            assert_eq!(w.waiting(), all);
            assert!(!w.duty.more);
        }

        /// keeper-pace: an anchor that landed after the pass that sent it had
        /// looked is said once: its window is running, and the next pass
        /// reveals before it opens others.
        #[tokio::test]
        async fn an_anchor_that_landed_late_is_said() {
            let mut w = Late::new();
            for slot in [5_000, 5_050] {
                w.plan(slot, true).await;
                w.plan(slot, false).await;
                assert_eq!(w.duty.found, 0);
            }
            w.post([3]);
            w.plan(5_100, true).await;
            w.plan(5_100, false).await;
            assert_eq!(std::mem::take(&mut w.duty.found), 16);
            w.plan(5_150, true).await;
            w.plan(5_150, false).await;
            assert_eq!(w.duty.found, 0);
        }

        /// keeper-pace: a march arrived in a turn that a long stop left behind
        /// the window. The backfill posts such a turn's anchor and keeps none,
        /// so nobody posted the seed, and the province was never settled
        /// again. A duty that waits for the seed says so, and it is posted.
        #[tokio::test]
        async fn a_seed_behind_the_window_is_posted_once_it_is_asked_for() {
            use crate::seeds::SeedFinder;
            use fclient::abi::layout::{seed_cache as c, sh};
            let info = quicknet_info();
            let season = testkit::season(info.genesis_time + 3_000, 100_000, &info);
            let clock = SeasonClock::from_season(&season);
            let program = Address::new_from_array([0x5F; 32]);
            let mut cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xBE; 32]));
            cfg.roles = vec!["beacon".into()];
            cfg.rescan_bells = 8;
            let addrs = Addresses::new(program, 7);
            let port = FakePort::default();
            let (k, b_now) = ((40u32, 3u8), 1_000u32);
            let posted = season.genesis_ts + 990 * 600;
            let mut rounds = rounds_of_ended_bells(&season, b_now);
            rounds.insert_unverified(BeaconArg {
                round: clock.seed_round(k.0, posted),
                sig48: [0; 48],
                hints: vec![0; HINTS_LEN],
            });
            let mut duty = BeaconDuty::new(cfg.regions.clone());
            let mut engine = Engine::new(Budgets::placeholder(), EngineParams::default());
            let mut seeds = SeedFinder::default();
            let mut found = vec![];
            for pass in 0..12u64 {
                match pass {
                    // (while there is no anchor, there is nothing to wait for)
                    1 => {
                        assert!(duty.seeds_waited.is_empty());
                        let d = testkit::bell_anchor(7, k.0, k.1, posted, 1);
                        port.put(addrs.anchor(k.0, k.1), testkit::acct(program, d));
                    }
                    8 => {
                        let nonces = duty.seed_nonces(k.0, k.1).expect("planned");
                        let mut d = testkit::seed_cache();
                        testkit::put(&mut d, sh::SEASON_ID, &7u64.to_le_bytes());
                        testkit::put(&mut d, c::BELL, &k.0.to_le_bytes());
                        testkit::put(&mut d, c::REGION, &[k.1]);
                        testkit::put(&mut d, c::NONCE, &nonces[..1]);
                        let at = addrs.seed_cache(k.0, k.1, nonces[0]);
                        port.put(at, testkit::acct(program, d));
                    }
                    _ => {}
                }
                let t = Tick {
                    slot: 5_000 + pass * 50,
                    now: season.genesis_ts + b_now as i64 * 600 + 100,
                    season: &season,
                    clock,
                    addrs: &addrs,
                    cfg: &cfg,
                };
                let (r, e) = (&mut rounds, &mut engine);
                duty.plan(&t, &port, &PublicDrand, r, e, None)
                    .await
                    .unwrap();
                let got = seeds
                    .find(&port, &addrs, &duty.anchors, k.0, k.1, t.slot)
                    .await
                    .unwrap();
                found.push(got.is_some());
                duty.seeds_waited = seeds.still_waited(&duty.anchors);
            }
            assert_eq!(found.iter().position(|f| *f), Some(8), "{found:?}");
            // Nothing of it is kept.
            assert!(duty.seeds_waited.is_empty());
            assert!(!duty.anchors.contains_key(&k));
        }

        /// keeper-rent: the backfill keeps the anchors it reads, apart from the
        /// others: a seed now would hold as much rent again for two days and
        /// take the catch-up's place. It is posted when the anchor can be
        /// archived, or at once if a duty waits for it.
        #[tokio::test]
        async fn a_late_anchor_gets_its_seed_when_it_can_be_archived() {
            use fclient::abi::layout::{seed_cache as c, sh};
            let info = quicknet_info();
            let season = testkit::season(info.genesis_time + 3_000, 100_000, &info);
            let clock = SeasonClock::from_season(&season);
            let program = Address::new_from_array([0x5F; 32]);
            let cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xBE; 32]));
            let addrs = Addresses::new(program, 7);
            let port = FakePort::default();
            let posted = season.genesis_ts + 1_000 * 600 + 40;
            let mut rounds = rounds_of_ended_bells(&season, 1_300);
            for b in 100..110 {
                let d = testkit::bell_anchor(7, b, 3, posted, 1);
                port.put(addrs.anchor(b, 3), testkit::acct(program, d));
                rounds.insert_unverified(BeaconArg {
                    round: clock.seed_round(b, posted),
                    sig48: [0; 48],
                    hints: vec![0; HINTS_LEN],
                });
            }
            let mut duty = BeaconDuty::new(cfg.regions.clone());
            let mut engine = Engine::new(Budgets::placeholder(), EngineParams::default());
            let seeds = |e: &Engine| {
                let of = |k: &String| k.strip_prefix("seed:1").is_some_and(|k| k.contains(":3:"));
                e.pending_keys().into_iter().filter(of).count()
            };
            duty.want(100, 3);
            let due = clock.archive_after(posted);
            for (pass, now, late, seeded) in [
                (0, posted + 60, 10, 0),
                (1, posted + 3_600, 10, 0),
                // A province waits for one of them. (Another keeper may have
                // posted its seed: two passes to look for that.)
                (2, posted + 3_700, 9, 0),
                (3, posted + 3_800, 9, 0),
                (4, posted + 3_900, 9, 1),
                (5, due - 1, 9, 1),
                (6, due, 0, 10),
                // They land.
                (7, due + 60, 0, 0),
            ] {
                if pass == 2 {
                    duty.seeds_waited = [(105, 3)].into();
                }
                if pass == 7 {
                    for b in 100..110u32 {
                        let n = duty.seed_nonces(b, 3).expect("planned")[0];
                        let mut d = testkit::seed_cache();
                        testkit::put(&mut d, sh::SEASON_ID, &7u64.to_le_bytes());
                        testkit::put(&mut d, c::BELL, &b.to_le_bytes());
                        testkit::put(&mut d, c::REGION, &[3]);
                        testkit::put(&mut d, c::NONCE, &[n]);
                        port.put(addrs.seed_cache(b, 3, n), testkit::acct(program, d));
                    }
                }
                let t = Tick {
                    slot: 5_000 + pass * 50,
                    now,
                    season: &season,
                    clock,
                    addrs: &addrs,
                    cfg: &cfg,
                };
                let (r, e) = (&mut rounds, &mut engine);
                duty.plan(&t, &port, &PublicDrand, r, e, None)
                    .await
                    .unwrap();
                assert_eq!((duty.late.len(), seeds(&engine)), (late, seeded), "{pass}");
            }
            // Nobody has looked for a cache one of them could not have.
            let read = port.take_calls().concat();
            let read: std::collections::HashSet<Address> = read.into_iter().collect();
            for b in (100..110).filter(|b| *b != 105) {
                let of = |n: u8| addrs.seed_cache(b, 3, n);
                let looked = (0..=255).filter(|&n| read.contains(&of(n))).count();
                assert_eq!(looked, 1, "bell {b}");
            }
            let due = crate::archive::plan_archive(&duty.anchors, due + 60, season.archive_after);
            let due: Vec<usize> = due.iter().map(|b| b.items.len()).collect();
            assert_eq!(due, [8, 2]);
        }

        /// keeper-pace: a bell whose anchors the program refuses takes no
        /// place of a later one (12 such bells would end the catch-up).
        #[tokio::test]
        async fn refused_anchors_hold_no_later_bell_back() {
            let mut w = Late::new();
            w.plan(5_000, true).await;
            w.plan(5_000, false).await;
            let mut payers = testkit::fake_payers(&w.cfg, &Budgets::canonical());
            for a in payers.delay.addresses() {
                payers.set_balance(a, 1_000_000_000_000);
            }
            // (a slot later, so that the fallbacks go out, too)
            let mut r = crate::engine::StepReport::default();
            w.engine
                .send(&w.port, &mut payers, None, 5_001, &mut r)
                .await;
            assert_eq!(r.sent, 14 * (3 + 16));
            for x in w.port.sent.lock().unwrap().iter() {
                let refused = fclient::ports::Status {
                    slot: 5_001,
                    err: Some("InstructionError(2, Custom(1))".into()),
                    code: Some(1), // BadData
                };
                let sig = fclient::tx::signature(x);
                w.port.statuses.lock().unwrap().insert(sig, refused);
            }
            w.engine.poll(&w.port, None, 5_002).await;
            assert!(w.waiting().is_empty());
            // (nor do the marches that wait for it)
            w.duty.marches = (0..12).map(|b| (b, OPEN_MARCHES + 1)).collect();
            w.plan(5_003, true).await;
            w.plan(5_003, false).await;
            assert_eq!(w.waiting(), (12..24).collect::<Vec<u32>>());
        }

        /// keeper-silent: fifteen of a turn's anchors have landed and one was
        /// lost on its way. The turn is not done: that one is asked for in
        /// every pass until it is there. (Taken for done, it was found only
        /// when a Province of that region came to wait for it.)
        #[tokio::test]
        async fn a_turn_is_posted_when_all_its_anchors_are() {
            let mut w = Late::new();
            w.post(0..LATE_NOW);
            let (bell, region) = (LATE_NOW - 3, 5);
            let lost = w.addrs.anchor(bell, region);
            w.port.accounts.lock().unwrap().remove(&lost);
            for slot in [5_000, 5_100] {
                w.plan(slot, true).await;
                w.plan(slot, false).await;
                assert_eq!(w.duty.next_bell, Some(bell));
                assert_eq!(w.waiting(), [bell]);
                let keys = w.engine.pending_keys();
                assert!(keys.contains(&anchor_key(bell, region)), "{keys:?}");
                assert!(!keys.contains(&anchor_key(bell, region + 1)), "{keys:?}");
                // (none of its writes lands)
                for k in keys {
                    w.engine.cancel(&k, CancelReason::SupersededNonce);
                }
            }
            w.post([bell]);
            w.plan(5_200, true).await;
            w.plan(5_200, false).await;
            assert_eq!(w.duty.next_bell, Some(LATE_NOW));
            assert!(w.waiting().is_empty());
        }

        /// keeper-pace: the seeds of old bells, 16 at a time, the ones a duty
        /// waited for first; the newest bells' at once.
        #[tokio::test]
        async fn old_seeds_are_posted_in_steps_and_the_ones_waited_for_first() {
            let mut w = Late::new();
            w.post(0..LATE_NOW);
            let clock = SeasonClock::from_season(&w.season);
            for b in 0..LATE_NOW {
                // (this keeper posted every anchor itself: nothing to probe)
                w.duty.first_seen.insert(b, 1);
                w.rounds.insert_unverified(BeaconArg {
                    round: clock.seed_round(b, w.posted_at(b)),
                    sig48: [0; 48],
                    hints: vec![0; HINTS_LEN],
                });
            }
            w.duty.seeds_waited = [(60, 3), (90, 7)].into();
            w.plan(5_000, true).await;
            // S(b) comes 660 s after the anchor: bells 117 and 118 are the
            // newest whose seeds are out.
            let new: BTreeSet<(u32, u8)> = (117..119)
                .flat_map(|b| (0..16u8).map(move |r| (b, r)))
                .collect();
            assert_eq!(w.seeds(), new);
            assert!(first(&w.duty, "seed", 117));
            assert!(!first(&w.duty, "seed", 116));
            w.plan(5_000, false).await;
            let old: BTreeSet<(u32, u8)> = w.seeds().difference(&new).copied().collect();
            let mut want: BTreeSet<(u32, u8)> = (0..14u8).map(|r| (0, r)).collect();
            want.extend([(60, 3), (90, 7)]);
            assert_eq!(old, want);

            // (0, 0) and (60, 3) land: two more take their place.
            for (b, r) in [(0u32, 0u8), (60, 3)] {
                use fclient::abi::layout::{seed_cache as c, sh};
                let n = w.duty.seed_nonces(b, r).unwrap()[0];
                let mut d = testkit::seed_cache();
                testkit::put(&mut d, sh::SEASON_ID, &7u64.to_le_bytes());
                testkit::put(&mut d, c::BELL, &b.to_le_bytes());
                testkit::put(&mut d, c::REGION, &[r]);
                testkit::put(&mut d, c::NONCE, &[n]);
                w.port.put(
                    w.addrs.seed_cache(b, r, n),
                    testkit::acct(w.addrs.program, d),
                );
            }
            w.plan(5_050, true).await;
            w.plan(5_050, false).await;
            let old: BTreeSet<(u32, u8)> = w.seeds().difference(&new).copied().collect();
            for k in [(0, 0), (60, 3)] {
                assert!(want.remove(&k));
            }
            want.extend([(0, 14), (0, 15)]);
            assert_eq!(old, want);
        }

        /// keeper-pace: a duty that asks for a seed the beacon duty has still
        /// to post costs no read (it was four `getMultipleAccounts` a seed
        /// and pass). After a while the finder looks itself: another keeper
        /// may have posted it.
        #[tokio::test]
        async fn a_seed_still_to_be_posted_is_not_searched_for() {
            use crate::seeds::SeedFinder;
            let w = Late::new();
            let k = (40u32, 3u8);
            w.post([k.0]);
            let anchors: BTreeMap<(u32, u8), AnchorInfo> = [(
                k,
                AnchorInfo {
                    a: w.posted_at(k.0),
                    slot: 1,
                    round: 1,
                    rent_to: Address::default(),
                    cache: None,
                    archived: false,
                },
            )]
            .into();
            let mut f = SeedFinder::default();
            for slot in [1_000, 1_100, 2_499] {
                let got = f
                    .find(&w.port, &w.addrs, &anchors, k.0, k.1, slot)
                    .await
                    .unwrap();
                assert_eq!(got, None);
            }
            assert!(w.port.take_calls().is_empty());
            assert_eq!(f.waited.keys().collect::<Vec<_>>(), [&k]);
            // Another keeper's cache.
            let mut d = testkit::seed_cache();
            testkit::put(
                &mut d,
                fclient::abi::layout::seed_cache::ANCHOR_KEY,
                w.addrs.anchor(k.0, k.1).as_ref(),
            );
            w.port.put(
                w.addrs.seed_cache(k.0, k.1, 77),
                testkit::acct(w.addrs.program, d),
            );
            let got = f
                .find(&w.port, &w.addrs, &anchors, k.0, k.1, 2_500)
                .await
                .unwrap();
            assert_eq!(
                got.map(|s| s.src),
                Some(fclient::ix::SeedSource::Cache { nonce: 77 })
            );
            assert!(f.waited.is_empty());
        }
    }
}
