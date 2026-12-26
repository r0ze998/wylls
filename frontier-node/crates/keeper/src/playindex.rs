//! Discovery of play objects from the program's transaction feed (W4-C;
//! M1 contract §6, §8.2). As the land index (W3-C), it only tells the
//! keeper *which* objects exist; every duty reads the accounts before it
//! plans a write. A restarted keeper re-reads the feed from cursor 0.
//!
//! | record | what it adds |
//! |---|---|
//! | `DEPART` | a transit: host, origin, bells, mass, tip, root, **the logged commitment and seal** (SettleTransit's proof input, I-44) |
//! | `REVEAL` | the host holds slot `(P, Q, arrive, faction, i)` (a displaced host loses it); its beneficiary |
//! | `DEPARTURE_SETTLED` | the transit's values are in its Holding |
//! | `TRANSIT_SETTLED` | the transit is settled (outcome, seal code) |
//! | `GATHER` / `CLASH` / `SKIP` | the province moved (re-read it) |
//! | `PROVINCE_OPEN` | the province exists |
//! | `DISSOLVE`, `MUSTER` | the province has pending changes |
//! | `DEFENCE_CLAIM`, `CLOSE` | claims and closes seen |
//! | P14, `playable-lane`: a wide Free City conquest record (PSW1 18–24, PS2 145, PSWR, PSWC; `feedguard` [`crate::feedguard::ConquestFact`]) | a LEGACY source Holding's home province moved (re-read it); a wide-only one adds nothing |
//! | MC kinds 80–88 (ABI v2, CQ2-D) | typed ([`fclient::conquest::parse`]) and queued for the conquest duty's horn watcher; the province moved (re-read it) |

use std::collections::{BTreeMap, BTreeSet};

use solana_address::Address;

use fclient::addr::Addresses;
use fclient::ports::{ChainPort, Cursor, PortResult};
use frontier_abi::log::{self as plog, Kind};

/// Feed pages one tick reads (a restart re-reads the feed from cursor 0).
pub const PAGES_PER_TICK: usize = 8;

/// A transit as its DEPART record announced it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DepartRec {
    pub host: u64,
    pub origin: (i16, i16),
    pub origin_tile: u8,
    pub depart_bell: u32,
    pub arrive: u32,
    pub dep_mass: u32,
    pub tip: u64,
    pub seal_root: [u8; 32],
    pub commit: [u8; 32],
    pub seal: [u8; 165],
    pub slot: u64,
}

/// A rim → wide expedition transit as its records announced it (P10; read
/// by keeper A's `expeditions` role, P13, which plans from the chain).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExpTrack {
    pub holding: Address,
    pub slot: u8,
    /// The legacy origin province (its bell holds the pending Spend).
    pub home: (i16, i16),
    /// The bell of the Depart record.
    pub depart_bell: u32,
    /// The wire of every landed transaction with a Depart or Reveal record of
    /// this transit (the evidence `expedition_steps::evidence_of` checks
    /// against the bridge record's seal root), at most [`EXP_WIRES`], each
    /// with a v0 transaction's looked-up addresses (herald-v0v1-decode).
    pub wires: Vec<(Vec<u8>, fclient::vtx::LoadedAddresses)>,
    /// keeper-marches: the SettleOrigin record of this march was seen.
    pub origin_settled: bool,
    /// A settlement, failure or terminal record of this transit was seen.
    pub ended: bool,
    /// Slot of the latest record.
    pub slot_seen: u64,
    /// keeper-marches: how many records were seen: what was noted about the
    /// transit holds until there is another.
    pub records: u32,
}

/// Evidence wires kept per expedition transit (a Depart and a Reveal, and
/// a few more for a refused or repeated one).
pub const EXP_WIRES: usize = 8;
/// Expedition transits tracked at most (the oldest ended ones go first).
pub const EXP_TRACKED: usize = 4_096;

/// A REVEAL record.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RevealRec {
    pub dest: (i16, i16),
    pub arrive: u32,
    pub faction: u8,
    pub i: u8,
    pub host: u64,
    pub displaced: Option<u64>,
    pub beneficiary: Address,
    pub slot: u64,
    pub created_day: bool,
}

/// keeper-stall2: feed statuses kept between two drains at most (a restart
/// replays 8 pages of 1,000 records per tick).
pub const FEED_STATUSES_MAX: usize = 50_000;

#[derive(Default)]
pub struct PlayIndex {
    pub cursor: Cursor,
    /// Sticky unsupported/provenance failure; never interpreted as no work.
    pub feed: crate::feedguard::FeedGuard,
    /// `(host, depart_bell)` → the DEPART.
    pub departs: BTreeMap<(u64, u32), DepartRec>,
    /// host → the depart bell of its latest DEPART.
    pub latest: BTreeMap<u64, u32>,
    /// Hosts whose departure values are settled (keyed by `(host, depart_bell)`).
    pub departure_settled: BTreeSet<(u64, u32)>,
    /// `(host, depart_bell)` → `(outcome, seal code, slot)` of TRANSIT_SETTLED.
    pub settled: BTreeMap<(u64, u32), (u8, u8, u64)>,
    /// Slot `(P, Q, arrive, faction, i)` → the latest REVEAL into it.
    pub slots: BTreeMap<(i16, i16, u32, u8, u8), RevealRec>,
    /// Every REVEAL in feed order (tests, liveness).
    pub reveals: Vec<RevealRec>,
    /// ArrivalDays created `(P, Q, day)`.
    pub days: BTreeSet<(i16, i16, u32)>,
    /// ClashInputs gathered `(P, Q, bell)`.
    pub inputs: BTreeSet<(i16, i16, u32)>,
    /// Resolved `(P, Q, bell)` → outcome digest.
    pub clashes: BTreeMap<(i16, i16, u32), [u8; 32]>,
    /// Provinces with a record since they were last read.
    pub touched: BTreeSet<(i16, i16)>,
    pub provinces: BTreeSet<(i16, i16)>,
    /// `(kind, key bytes)` of CLOSE records.
    pub closed: BTreeSet<(u8, Vec<u8>)>,
    /// DEFENCE_CLAIM records `(beneficiary, day, amount)`.
    pub claims: Vec<(Address, u32, u64)>,
    pub bad: u64,
    /// Failed transactions whose program did not complete: `(signature,
    /// units consumed, "exceeded CUs meter" logged)`, for the engine's
    /// CU-meter test (W6T-2); the keeper drains it every tick.
    pub failed_meta: Vec<(fclient::ports::Signature, u64, bool)>,
    /// keeper-stall2: the finalized outcome of every program transaction
    /// the feed handed over (`(signature, status)`), for the engine to end
    /// its own in-flight versions without a status read
    /// ([`crate::engine::Engine::note_feed_statuses`]); the keeper drains it
    /// after every feed read. Bounded ([`FEED_STATUSES_MAX`]).
    pub feed_statuses: Vec<(fclient::ports::Signature, fclient::ports::Status)>,
    /// MC records `(slot, record)` not yet taken by the conquest duty.
    pub cq_logs: Vec<(u64, fclient::conquest::CqLog)>,
    /// MC records dropped because the queue was full (a long catch-up).
    pub cq_dropped: u64,
    /// P10: rim → wide expedition transits, by bridge transit record.
    pub expeditions: BTreeMap<Address, ExpTrack>,
}

fn fld<'a>(r: &plog::Record<'a>, name: &str) -> Option<&'a [u8]> {
    if let Some((o, w)) = plog::field(r.kind, name, false) {
        return r.key.get(o..o + w);
    }
    let (o, w) = plog::field(r.kind, name, true)?;
    r.payload.get(o..o + w)
}
fn le(b: &[u8]) -> u64 {
    let mut a = [0u8; 8];
    let n = b.len().min(8);
    a[..n].copy_from_slice(&b[..n]);
    u64::from_le_bytes(a)
}
fn i32le(b: &[u8]) -> i16 {
    i32::from_le_bytes(b.try_into().unwrap_or([0; 4])) as i16
}
fn arr<const N: usize>(b: &[u8]) -> [u8; N] {
    b.try_into().unwrap_or([0; N])
}

impl PlayIndex {
    pub async fn pull<P: ChainPort>(&mut self, port: &P, addrs: &Addresses) -> PortResult<usize> {
        self.feed.check()?;
        self.feed.begin_pull();
        let mut n = 0;
        for _ in 0..PAGES_PER_TICK {
            let page = port.feed(self.cursor).await?;
            if page.is_empty() {
                self.feed.caught_up();
                break;
            }
            n += self.ingest_page(&page, addrs);
            self.feed.check()?;
        }
        Ok(n)
    }

    /// Ingests one feed page read at this index's cursor (the keeper reads
    /// a page once for both indexes when their cursors agree, W6T-2).
    pub fn ingest_page(&mut self, page: &[fclient::ports::TxRecord], addrs: &Addresses) -> usize {
        let mut n = 0;
        if self.feed.blocked().is_some() {
            return 0;
        }
        self.feed.begin_pull();
        let scope = crate::feedguard::WideScope::of(addrs);
        for tx in page {
            if tx.seq <= self.cursor.0 {
                continue;
            }
            if self.feed_statuses.len() < FEED_STATUSES_MAX {
                self.feed_statuses.push((
                    tx.signature,
                    fclient::ports::Status {
                        slot: tx.slot,
                        err: tx.err.clone(),
                        code: tx.code,
                    },
                ));
            }
            if let Some(e) = &tx.err {
                if e.contains("ProgramFailedToComplete") && self.failed_meta.len() < 10_000 {
                    let meter = tx.logs.iter().any(|l| l.contains("exceeded CUs meter"));
                    self.failed_meta.push((tx.signature, tx.units, meter));
                }
                self.cursor = Cursor(tx.seq);
                continue;
            }
            let bodies = match crate::feedguard::bodies_scoped(tx, &addrs.program, scope.as_ref()) {
                Ok(bodies) => bodies,
                Err(reason) => {
                    self.bad += 1;
                    self.feed.block(tx, reason);
                    break;
                }
            };
            // (P8: PSW1 records accounted for, never applied to this index)
            self.feed.account_wide(&bodies.wide);
            for f in &bodies.expedition {
                self.apply_expedition(f, tx);
                n += 1;
            }
            // (P14: a Free City conquest record whose source is a LEGACY Holding wrote that holding — its stores
            //  and its PS2 chain — so its home province is re-read; nothing else of a conquest is legacy state)
            for f in &bodies.conquest {
                if let Some(home) = f.legacy_home() {
                    self.touched.insert(home);
                }
                n += 1;
            }
            for b in bodies.ps2 {
                self.ingest(&b, tx.slot);
                n += 1;
            }
            self.cursor = Cursor(tx.seq);
        }
        n
    }

    /// P10: what an expedition record changes here. The home province is
    /// re-read (a Depart's pending Spend makes its bell NotQuiet, a
    /// SettleOrigin frees the entry, a settlement may bring the host home as
    /// a pending muster); the transit is tracked for the `expeditions` role
    /// with the wire of its Depart and Reveal (the role checks them against
    /// the chain's bridge record before anything is planned).
    pub fn apply_expedition(
        &mut self,
        f: &crate::feedguard::ExpeditionFact,
        tx: &fclient::ports::TxRecord,
    ) {
        use crate::feedguard::ExpeditionFact as F;
        match f {
            F::Source {
                settle_origin,
                holding,
                slot,
                external,
                home,
                bell,
            } => {
                self.touched.insert(*home);
                let e = self
                    .expeditions
                    .entry(*external)
                    .or_insert_with(|| ExpTrack {
                        holding: *holding,
                        slot: *slot,
                        home: *home,
                        depart_bell: *bell,
                        wires: vec![],
                        origin_settled: false,
                        ended: false,
                        slot_seen: tx.slot,
                        records: 0,
                    });
                e.records += 1;
                if *settle_origin {
                    e.origin_settled = true;
                } else {
                    if e.ended || e.depart_bell != *bell {
                        // (a reused transit slot: a new march)
                        e.wires.clear();
                        e.origin_settled = false;
                        e.ended = false;
                    }
                    e.depart_bell = *bell;
                    if e.wires.len() < EXP_WIRES {
                        e.wires.push((tx.tx.clone(), tx.loaded.clone()));
                    }
                }
                e.slot_seen = tx.slot;
            }
            F::Producer {
                reveal: Some((_, _, external)),
                ..
            } => {
                if let Some(e) = self.expeditions.get_mut(external) {
                    if e.wires.len() < EXP_WIRES {
                        e.wires.push((tx.tx.clone(), tx.loaded.clone()));
                    }
                    e.slot_seen = tx.slot;
                    e.records += 1;
                }
            }
            F::Producer { .. } => {}
            F::Settled { external, home, .. } => {
                self.touched.insert(*home);
                if let Some(e) = self.expeditions.get_mut(external) {
                    e.ended = true;
                    e.slot_seen = tx.slot;
                    e.records += 1;
                }
            }
            F::Resident { home, .. } => {
                self.touched.insert(*home);
            }
            F::Failure {
                holding,
                home,
                slot,
            } => {
                self.touched.insert(*home);
                self.end_of(holding, *slot, tx.slot);
            }
            F::Terminal { holding, slot } => self.end_of(holding, *slot, tx.slot),
        }
        if self.expeditions.len() > EXP_TRACKED {
            if let Some(k) = self
                .expeditions
                .iter()
                .filter(|(_, e)| e.ended)
                .min_by_key(|(_, e)| e.slot_seen)
                .map(|(k, _)| *k)
            {
                self.expeditions.remove(&k);
            }
        }
    }

    fn end_of(&mut self, holding: &Address, slot: u8, at: u64) {
        for e in self.expeditions.values_mut() {
            if e.holding == *holding && e.slot == slot {
                e.ended = true;
                e.slot_seen = at;
                e.records += 1;
            }
        }
    }

    /// The live transit of `host` (its latest DEPART).
    pub fn transit(&self, host: u64) -> Option<&DepartRec> {
        let b = self.latest.get(&host)?;
        self.departs.get(&(host, *b))
    }

    pub fn ingest(&mut self, body: &[u8], slot: u64) {
        if !self.feed.accept_version(body, self.cursor.0, slot) {
            return;
        }
        // ABI v2 (R-22): an MC kind (80–88) goes to the conquest duty; the
        // M1 kinds of either season decode as before.
        if body
            .get(1)
            .is_some_and(|k| *k >= fclient::abi::kind::SIEGE_DECLARED)
        {
            match fclient::conquest::parse(body) {
                Some(log) => {
                    if let Some((p, q)) = log.event.province() {
                        self.touched.insert((p as i16, q as i16));
                    }
                    if self.cq_logs.len() < 100_000 {
                        self.cq_logs.push((slot, log));
                    } else {
                        self.cq_dropped += 1;
                    }
                }
                None => self.bad += 1,
            }
            return;
        }
        let Ok(r) = plog::decode(body) else {
            self.bad += 1;
            return;
        };
        match r.kind {
            Kind::DEPART => {
                let (Some(h), Some(op), Some(oq)) =
                    (fld(&r, "host_id"), fld(&r, "origin_p"), fld(&r, "origin_q"))
                else {
                    return;
                };
                let rec = DepartRec {
                    host: le(h),
                    origin: (i32le(op), i32le(oq)),
                    origin_tile: fld(&r, "origin_tile").map_or(0, |b| b[0]),
                    depart_bell: fld(&r, "depart_bell").map_or(0, |b| le(b) as u32),
                    arrive: fld(&r, "arrive_bell").map_or(0, |b| le(b) as u32),
                    dep_mass: fld(&r, "dep_mass").map_or(0, |b| le(b) as u32),
                    tip: fld(&r, "tip").map_or(0, le),
                    seal_root: fld(&r, "seal_root").map_or([0; 32], arr),
                    commit: fld(&r, "commit").map_or([0; 32], arr),
                    seal: fld(&r, "seal").map_or([0; 165], arr),
                    slot,
                };
                self.touched.insert(rec.origin);
                self.latest.insert(rec.host, rec.depart_bell);
                self.departs.insert((rec.host, rec.depart_bell), rec);
            }
            Kind::REVEAL => {
                let (Some(p), Some(q), Some(a), Some(f), Some(i), Some(h)) = (
                    fld(&r, "p"),
                    fld(&r, "q"),
                    fld(&r, "arrive"),
                    fld(&r, "faction"),
                    fld(&r, "i"),
                    fld(&r, "host_id"),
                ) else {
                    return;
                };
                let disp = fld(&r, "displace").is_some_and(|b| b[0] != 0);
                let rec = RevealRec {
                    dest: (i32le(p), i32le(q)),
                    arrive: le(a) as u32,
                    faction: f[0],
                    i: i[0],
                    host: le(h),
                    displaced: disp.then(|| fld(&r, "displaced_host").map_or(0, le)),
                    beneficiary: Address::new_from_array(
                        fld(&r, "beneficiary").map_or([0; 32], arr),
                    ),
                    slot,
                    created_day: fld(&r, "arrivalday_created").is_some_and(|b| b[0] != 0),
                };
                self.days.insert((rec.dest.0, rec.dest.1, rec.arrive / 144));
                self.slots.insert(
                    (rec.dest.0, rec.dest.1, rec.arrive, rec.faction, rec.i),
                    rec,
                );
                self.reveals.push(rec);
            }
            Kind::DEPARTURE_SETTLED => {
                // `destroyed = 2`: a §21 return settle, not a transit's.
                if fld(&r, "destroyed").is_some_and(|b| b[0] == 2) {
                    return;
                }
                if let Some(h) = fld(&r, "host_id") {
                    let host = le(h);
                    if let Some(&b) = self.latest.get(&host) {
                        self.departure_settled.insert((host, b));
                    }
                }
            }
            Kind::TRANSIT_SETTLED => {
                if let Some(h) = fld(&r, "host_id") {
                    let host = le(h);
                    if let Some(&b) = self.latest.get(&host) {
                        let o = fld(&r, "outcome").map_or(0, |b| b[0]);
                        let c = fld(&r, "seal_code").map_or(0, |b| b[0]);
                        self.settled.insert((host, b), (o, c, slot));
                    }
                }
            }
            Kind::GATHER | Kind::CLASH => {
                let (Some(p), Some(q), Some(b)) = (fld(&r, "p"), fld(&r, "q"), fld(&r, "bell"))
                else {
                    return;
                };
                let k = (i32le(p), i32le(q), le(b) as u32);
                self.touched.insert((k.0, k.1));
                self.inputs.insert(k);
                if r.kind == Kind::CLASH {
                    self.clashes
                        .insert(k, fld(&r, "outcome_digest").map_or([0; 32], arr));
                }
            }
            Kind::SKIP | Kind::PROVINCE_OPEN => {
                let (Some(p), Some(q)) = (fld(&r, "p"), fld(&r, "q")) else {
                    return;
                };
                let k = (i32le(p), i32le(q));
                self.touched.insert(k);
                self.provinces.insert(k);
            }
            Kind::DISSOLVE | Kind::MUSTER => {
                if let Some(h) = fld(&r, "host_id") {
                    if let Ok((p, q, _, _, _)) = fclient::addr::host_parts(le(h)) {
                        self.touched.insert((p as i16, q as i16));
                    }
                }
            }
            Kind::DEFENCE_CLAIM => {
                let b = Address::new_from_array(fld(&r, "beneficiary").map_or([0; 32], arr));
                let day = fld(&r, "day").map_or(0, |x| le(x) as u32);
                let amt = fld(&r, "amount").map_or(0, le);
                self.claims.push((b, day, amt));
            }
            Kind::CLOSE => {
                let k = fld(&r, "account_kind").map_or(0, |b| b[0]);
                let key = fld(&r, "key").map(|b| b.to_vec()).unwrap_or_default();
                self.closed.insert((k, key));
            }
            _ => {}
        }
    }
}
