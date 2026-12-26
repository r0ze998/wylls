//! The keeper's play duties (W4-C; M1 contract §5.11, §5.12, §8.2, §21).
//!
//! | duty (role) | trigger | write | class |
//! |---|---|---|---|
//! | Decrypt (`reveal`) | round T(arrive) published | — (the seal opened off chain, the plaintext and salt journalled) | — |
//! | Reveal (`reveal`) | an opened seal, or owner material from `/v1/reveal` (from the bell start) | Reveal per arrival, grouped by `(P, Q, arrive, faction)`: **the group's final set sent in one slot**, each at the index it takes when the ones ranked above it land first, with a 1-milli bid bonus by rank (W4-C D1; v1.6 §22); `SlotMoved` → re-read and retry (≤ 4); a member the program refuses for good (`Path`, `ArrivalBell`, `Shielded`, …) leaves the group, and a member not sent (backoff) holds the ones ranked below it (wave-4 review); arrivals outside the group's final set or refused by the quota go to the settle queue; **never at or after `A + W − 2 slots`**; not once the latch is closed | **W** |
//! | SettleDeparture (`settle-departure`) | the origin resolved past `depart_bell` | SettleDeparture | D |
//! | Gather (`gather`) | window closed, the ArrivalDay bit set, every present arrival's transit in state ≥ 2 | GatherClash parts (a clear bit after a `NotQuiet` skip: one part) | D |
//! | Resolve (`resolve`) | all positions gathered, `resolved_next == b`, the seed of THE anchor | ResolveFromInputs | D |
//! | Skip (`skip`) | closed windows with clear bits from `resolved_next` | SkipQuiet over ≤ 24 bells: as soon as the run of closed quiet bells covers the province's **target bell** (a nudge: at once; a pending change or `Leave`: its bell; a departure to settle: its bell; an arrival ahead: the bell before it; W6-C), once 24 bells are due (≤ 6 per idle province-day), or when it reaches the season's end. CU limit `90k + 30k` per bell with pending ops (I-50, v1.7), capped at 1.4M; a committed prefix is re-planned; running out of CU is `NotQuiet` (gather and resolve). Runs of one region over the same bells share a transaction (keeper-pace, `pack_skips`) | D |
//! | Returns (`settle-departure`) | a `Leave` entry whose bell resolved (§21) | the return settle: SettleDeparture with `transit_slot = 0xFF` per (province, Holding) (W4-A's choice) | D |
//! | Settle (`settle`) | `close + 600` passed and the destination resolved past `arrive` | SettleTransit for every transit incl. refused, displaced, unrevealed and bad seals, with the **logged** commitment and seal | D |
//! | Closes (`close`) | slots settled and past the claim grace (or claimed), days whose province resolved past the day, inputs resolved, settled and past `clash_close_grace` | CloseArrivalSlot / CloseArrivalDay / CloseClashInputs | N |
//! | Claims (`claims`) | this keeper's late Reveals (lateness ≥ `lateness_slots`, a refund > 0) within the claim grace | ClaimDefence (≤ 6 slots), signed by the beneficiary key | D |
//!
//! The chain is the state: every plan reads the accounts it depends on;
//! the feed index ([`crate::playindex`]) only names them.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use serde_json::{json, Value};
use solana_address::Address;

use fclient::abi::{self, status, tag, Class};
use fclient::decode::{
    AnchorArchive, ArrivalDay, ArrivalSlot, BellAnchor, ClashInputs, Holding, Province,
};
use fclient::ix::v2 as ix2;
use fclient::ix::{self, AnchorSource, HoldingRef, RevealArgs, SettleTransitArgs};
use fclient::play::{self, Opened, Target};
use fclient::ports::{Account, ChainPort, DrandPort, PortError, PortResult};
use fclient::seal;
use permutation_rules::frontier::clash::SlotEntry;

use crate::beacon::AnchorInfo;
use crate::engine::{payer_short, BuildCtx, CancelReason, Engine, Outcome, WriteSpec};
use crate::journal::Journal;
use crate::playindex::{DepartRec, PlayIndex};
use crate::reads::fetch;
use crate::rounds::Rounds;
use crate::seeds::SeedFinder;
use crate::{Shared, Tick};

/// Slots before `A + W` after which no Reveal version is sent (§8.2: ε = 2 slots).
pub const REVEAL_EPSILON_SLOTS: i64 = 2;

/// How long a slot takes, from the Clock readings of the passes.
///
/// keeper-pace: a slot was taken for 0.4 s at the least, and devnet's take
/// 0.24 s (2026-12). A Reveal's deadline is a slot, so it came when 60 % of
/// the time left had passed: a march whose first version was lost got no
/// other one in the last two minutes of its window, and was given up.
#[derive(Clone, Copy, Debug, Default)]
pub struct SlotRate {
    /// The reading the next rate is measured from.
    from: Option<(u64, i64)>,
    secs: Option<f64>,
    /// A length far from the known one, until the next reading confirms it.
    odd: Option<f64>,
}

impl SlotRate {
    /// The nominal length, until a rate is measured.
    const NOMINAL: f64 = 0.4;
    /// The Clock counts whole seconds: over less than this it says little.
    const OVER_SECS: i64 = 20;

    /// Takes the Clock's reading at `slot`.
    pub fn observe(&mut self, slot: u64, now: i64) {
        if let Some((s0, n0)) = self.from.filter(|&(s, n)| slot > s && now >= n) {
            if now - n0 < Self::OVER_SECS {
                return;
            }
            let x = (now - n0) as f64 / (slot - s0) as f64;
            let near = |known: f64| (0.5..2.0).contains(&(x / known));
            // One reading across a stop of the chain says minutes a slot.
            // Taken at once, no window had the two slots left that a Reveal
            // needs, and open ones were given up. (Two readings say the
            // same when a test world's clock is sped up.)
            if near(self.secs()) {
                self.secs = Some(self.secs.map_or(x, |s| 0.8 * s + 0.2 * x));
                self.odd = None;
            } else if self.odd.is_some_and(near) {
                self.secs = Some(x);
                self.odd = None;
            } else {
                self.odd = Some(x);
            }
        }
        self.from = Some((slot, now));
    }

    /// Seconds a slot takes.
    pub fn secs(&self) -> f64 {
        self.secs.map_or(Self::NOMINAL, |s| s.max(0.05))
    }

    /// [`REVEAL_EPSILON_SLOTS`] in the Clock's seconds.
    pub fn epsilon(&self) -> i64 {
        (REVEAL_EPSILON_SLOTS as f64 * self.secs()).ceil() as i64
    }

    /// The slot a Reveal is given up at, seen from `slot` at `now`, when its
    /// window closes at `close`.
    pub fn deadline(&self, slot: u64, now: i64, close: i64) -> u64 {
        let left = ((close - now) as f64 / self.secs()).floor() as i64;
        slot + (left - REVEAL_EPSILON_SLOTS).max(0) as u64
    }
}
/// `Keeper::tick` currently returns a string. This marker distinguishes a
/// lost/corrupt Reveal journal from transient RPC errors at the binary loop.
pub const FATAL_JOURNAL_MARKER: &str = "FatalRevealJournal:";
/// `SlotMoved` retries per arrival (§8.2).
pub const SLOT_MOVED_RETRIES: u8 = 4;
/// Slots between two reads of a province with nothing due.
const PROVINCE_READ_SLOTS: u64 = 8;
/// Bells per SkipQuiet at most.
const SKIP_MAX: u32 = 24;
/// Bytes of log the SkipQuiets of one transaction may leave, each counted at
/// its worst ([`skip_log_bytes`]). The runtime cuts a transaction's log at
/// 10,000 bytes, the compute budget's own lines included, and a cut log
/// blocks the feed and with it every automatic write
/// ([`crate::feedguard`]).
const SKIP_LOG_MAX: usize = 9_300;
/// Missing anchors the play duty keeps asking the beacon for, at most
/// (keeper-skip-fix; about one per province is the steady state).
const ANCHOR_WANTED_MAX: usize = 4_096;
/// Bells of taken nudges the status lists (two game days: the stack
/// samples the status once a bell and keeps the union).
pub const NUDGE_LOG_BELLS: u32 = 288;
/// Claim grace (§5.12, I-52), bells.
pub const CLAIM_GRACE_BELLS: i64 = fclient::play::CLAIM_GRACE_BELLS;
const BELL_SECS: i64 = 600;

/// Owner reveal material (`/v1/reveal`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OwnerMat {
    pub track: String,
    pub holding: Address,
    pub transit_slot: u8,
    pub plain: [u8; 37],
    pub salt: [u8; 32],
    pub ct_hash: [u8; 32],
}

/// What the keeper knows of a transit beyond its DEPART record.
#[derive(Clone, Debug, Default)]
pub struct TransitState {
    pub opened: Option<Opened>,
    pub owner: Option<OwnerMat>,
    /// Refused for good (the program's answer, the quota): never revealed.
    pub refused: bool,
    /// Outside its group's final set when last planned (counted once;
    /// planned again while the group changes).
    pub outranked: bool,
    /// The window passed with the arrival unrevealed (liveness finding).
    pub missed: bool,
    /// A finalized Reveal status may arrive before the slot feed catches up.
    /// Do not mark that march missed or plan another Reveal in the gap.
    pub reveal_done: bool,
    /// keeper-marches: at the last look it stood in one of its nation's
    /// places: its Reveal has landed, whoever sent it. (Such a read is not
    /// final: the next look asks again.)
    pub stands: bool,
    pub slot_moved: u8,
    /// From the last Holding read: transit slot index, state, faction,
    /// citizen tag, rent payer.
    pub transit_slot: Option<u8>,
    pub tstate: u8,
    pub faction: u8,
    pub citizen_tag: u64,
    pub rent_payer: Address,
    /// The Holding's owner Citizen (the camp's Works, v1.7).
    pub owner_citizen: Address,
    /// MC (§5.6): the transit's host is the previous generation of a
    /// captured Holding; its troops go to this home Holding (`prev_home`),
    /// which SettleTransit names as its mandatory last account.
    pub prev_home: Option<HoldingRef>,
    /// The destination a GatherClash stamped (v1.7, W4-B F1): the only
    /// Province the transit settles against.
    pub gathered_at: Option<(i16, i16)>,
    pub holding_read_slot: u64,
}

/// keeper-marches: on a public node the reveals are planned again every few
/// seconds until all have landed. The villages stay as they are meanwhile:
/// they are read again after so many slots, about ten seconds.
const VILLAGE_SLOTS: u64 = 40;

/// The key of the Reveal of the march `k`.
fn reveal_key(k: (u64, u32)) -> String {
    format!("reveal:{}", rkey(k))
}

/// No turn from this one on has an anchor: they have not ended yet, or the
/// season ends before them.
pub(crate) fn no_anchor_from(t: &Tick<'_>) -> u32 {
    let now = t.clock.bell_at(t.now).unwrap_or(0);
    now.min(t.season.end_bell)
}

/// The provinces a clash write names (`kind:p,q:bell…`; a transaction of
/// several skips names each of its own: `skip:p,q:p,q:bell:n`).
fn provinces_of(key: &str) -> impl Iterator<Item = (i16, i16)> + '_ {
    key.split(':').skip(1).map_while(parse_pq)
}

/// The provinces with a gather, resolve, skip or fast-forward pending in
/// `engine` (their keys as `clashes` writes them).
fn in_flight_provinces(engine: &Engine) -> BTreeSet<(i16, i16)> {
    let clash = |k: &&String| {
        let kind = k.split(':').next();
        matches!(kind, Some("gather" | "resolve" | "skip" | "ff"))
    };
    engine
        .pending_keys()
        .iter()
        .filter(clash)
        .flat_map(|k| provinces_of(k))
        .collect()
}

/// The closed, clear bells one province can pass now.
#[derive(Clone, Debug)]
struct SkipRun {
    pq: (i16, i16),
    region: u8,
    /// Its first bell and THE anchor of each.
    b: u32,
    srcs: Vec<AnchorSource>,
    /// The most compute and the most bytes of log its SkipQuiet can use.
    cu: u32,
    log: usize,
    /// Not with others: a transaction of several from this bell was refused.
    alone: bool,
    /// It goes now for an urgent fold alone.
    for_a_fold: bool,
}

/// keeper-pace: which `runs` share a transaction. World 4 sent one skip per
/// province and turn, the largest part of its keeper's calls (each one costs
/// a `sendTransaction` and, on the way back, a `getTransaction`). SkipQuiet
/// only has to be top level, so one transaction can hold several, and the
/// provinces of a region name the same anchors. They fit while the wire, the
/// compute and the log do, each at its worst: eight at one turn a time, four
/// at twelve. (Loaded account data needs no check: 24 archives, what
/// SkipQuiet's own limit allows for, weigh more than any such set.)
fn pack_skips(runs: Vec<SkipRun>) -> Vec<Vec<SkipRun>> {
    let mut out: Vec<Vec<SkipRun>> = vec![];
    for r in runs {
        let joins = out.iter().position(|g| {
            let first = &g[0];
            let cu: u32 = g.iter().map(|x| x.cu).sum();
            let log: usize = g.iter().map(|x| x.log).sum();
            !(r.alone || first.alone)
                && (first.region, first.b, &first.srcs) == (r.region, r.b, &r.srcs)
                && skip_wire_bytes(g.len() + 1, r.srcs.len()) <= abi::PACKET
                && cu + r.cu <= abi::CU_MAX
                && log + r.log <= SKIP_LOG_MAX
        });
        match joins {
            Some(i) => out[i].push(r),
            None => out.push(vec![r]),
        }
    }
    out
}

/// Bytes on the wire of `k` SkipQuiets over the same `n` anchors, with the
/// compute budget's four instructions (a heap frame is the retry ladder's).
const fn skip_wire_bytes(k: usize, n: usize) -> usize {
    266 + 32 * n + k * (110 + n)
}

/// The most bytes of log a SkipQuiet of `n` bells leaves: its frame (three
/// lines), its SKIP, a camp on each of two days, a keep taken (KEEP, RETIRE)
/// and one CONQUEST a bell. In a province where nobody stands (`residents`
/// false) only an hour's first bell has a CONQUEST, its snapshot.
const fn skip_log_bytes(residents: bool, n: usize) -> usize {
    let conquests = if residents { n } else { n / 6 + 1 };
    800 + 259 * conquests
}

/// MC (§5.6): the home Holding of a transit whose host id names the
/// **previous generation** of the captured Holding `h` (`id.gen ==
/// prev_gen ≠ gen`); `None` for an ordinary transit and in an M1 season.
fn prev_home_of(h: &Holding, host: u64) -> Option<HoldingRef> {
    let c = h.cq.filter(|c| c.captured())?;
    let (_, _, _, gen, _) = fclient::addr::host_parts(host).ok()?;
    if gen != c.prev_gen || c.prev_gen == h.gen {
        return None;
    }
    let (p, q, site, _, _) = fclient::addr::host_parts(c.prev_home).ok()?;
    Some(HoldingRef {
        p: p as i16,
        q: q as i16,
        site,
    })
}

/// A province as last read.
#[derive(Clone, Debug)]
pub struct ProvState {
    pub region: u8,
    pub rn: u32,
    pub read_slot: u64,
    pub pending_bells: BTreeSet<u32>,
    /// The bells of pending ops a settlement waits on: a departure's spend
    /// and a `Leave` (its §21 return), W6T-2. The other pending resident
    /// changes ride whole skip batches.
    pub settle_bells: BTreeSet<u32>,
    pub active: bool,
    /// `Leave` entries `(entry index, host, pend_bell)` (§21 returns).
    pub leaves: Vec<(u8, u64, u32)>,
    /// MC: `(op_a, op_ref)` of each entry of `leaves` (same order): a
    /// retire Leave (`op_a = 1`, `op_ref ≠ 0`) returns to the home Holding
    /// `op_ref` names, not to the issuing one (§5.5 RetireHost, D-6).
    pub leave_ops: Vec<(u8, u32)>,
    pub last_digest: [u8; 32],
    /// Residents of two or more factions: every bell fights (no quiet
    /// proof), so it is gathered (no-arrival fast path) and resolved at
    /// once instead of skipped.
    pub contested: bool,
    /// Map growth (`KeeperConfig::rest`): how far the Province's own bytes
    /// let it rest (`frontier_abi::rest_model::rest_limit`); `rn` (or 0)
    /// when it does not rest.
    pub rest_to: u32,
}

/// An anchor as the play duties need it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AnchorSeen {
    pub a: i64,
    pub slot: Option<u64>,
    pub archived: bool,
}

/// An ArrivalDay read: its bits (absent: `None`) and the Clock `now` of the read.
type DayRead = (Option<[u8; 18]>, i64);

/// Counters and findings (status JSON, tests).
#[derive(Clone, Debug, Default)]
pub struct PlayStats {
    pub opened: u64,
    pub bad_seals: u64,
    pub reveals_sent: u64,
    pub reveals_landed: u64,
    pub reveals_refused: u64,
    pub slot_moved: u64,
    /// Reveals not sent because the window was within ε of its close.
    pub reveals_missed: u64,
    pub departures_settled: u64,
    pub gathers: u64,
    pub resolves: u64,
    pub skips: u64,
    pub skipped_bells: u64,
    /// keeper-stall2: skip / fast-forward writes dropped because the
    /// Province had already resolved past their first bell (they can only
    /// fail `OutOfOrder` now).
    pub stale_cancelled: u64,
    /// Map growth: FastForwards landed and the bells they planned.
    pub fast_forwards: u64,
    pub rested_bells: u64,
    pub not_quiet: u64,
    pub settles: u64,
    pub closes: u64,
    pub claims: u64,
    pub returns: u64,
    /// `(bell, T(b) slot seen, last reveal landed slot)` per arrival bell.
    pub reveal_latency: BTreeMap<u32, (u64, u64)>,
    /// Close → resolve latency in slots (per resolved province-bell).
    pub resolve_latency: Vec<u64>,
}

/// The admission's shared sets: live seal roots → `(host, arrive)`, known provinces.
type AdmissionSets = (
    std::sync::Arc<std::collections::HashMap<[u8; 32], (u64, u32)>>,
    std::sync::Arc<BTreeSet<(i16, i16)>>,
);

#[derive(Default)]
pub struct PlayDuty {
    /// P13 (`playable-lane`, the `expeditions` role): the legacy home bells
    /// `(P, Q, depart_bell)` of rim → wide expeditions whose origin is not
    /// resolved yet. The Depart's pending Spend makes such a bell NotQuiet
    /// (no DEPART record names it), so the skip run stops before it and the
    /// bell is gathered (no arrivals) and resolved as a clash bell.
    pub expedition_bells: BTreeSet<(i16, i16, u32)>,
    /// Resolve writes in flight: key → the slot estimate of their bell's
    /// close (`resolve_latency` is taken when the resolve lands).
    resolve_close: BTreeMap<String, u64>,
    pub index: PlayIndex,
    pub transits: BTreeMap<(u64, u32), TransitState>,
    pub provinces: BTreeMap<(i16, i16), ProvState>,
    pub anchors: BTreeMap<(u32, u8), AnchorSeen>,
    anchor_tried: BTreeMap<(u32, u8), u64>,
    /// keeper-skip-fix: ended bells `(bell, region)` a province's skip or
    /// gather needs whose anchor is neither on chain nor archived (the
    /// beacon posted none: an outage, a throttled RPC). The keeper hands
    /// them to the beacon duty, which backfills anchors behind its scan
    /// window ([`crate::beacon::BeaconDuty::wanted`]); without one the
    /// province's `resolved_next` can never pass that bell.
    pub anchor_wanted: BTreeSet<(u32, u8)>,
    /// The journal's owner material was read back (once per process).
    owner_loaded: bool,
    /// Owner material read back from the journal whose track the API of
    /// this process has not been told about yet (⑱).
    owner_restored: Vec<(u64, u32)>,
    /// Owner marches whose track already says `landed` (from an engine
    /// outcome or from the chain), so it is never written twice (⑱).
    owner_landed: BTreeSet<(u64, u32)>,
    /// Every track acknowledged for an owner march `(host, arrive)`: a
    /// second `/v1/reveal` for the same march (other material, or after a
    /// restart) has its own track, and each answers the march's one result
    /// (⑱). Read back from the journal's `owner_track`.
    owner_aliases: BTreeMap<(u64, u32), BTreeSet<String>>,
    /// The march's latest track state, given to a track acknowledged later.
    owner_state: BTreeMap<(u64, u32), Value>,
    /// ArrivalDay bits `(P, Q, day)` → (bits, the Clock `now` of the read).
    days: BTreeMap<(i16, i16, u32), DayRead>,
    /// Province-bells a skip found not quiet: gathered and resolved instead.
    pub not_quiet: BTreeSet<(i16, i16, u32)>,
    /// Province-bells a refused transaction of several skips began at: each
    /// goes by itself, so that the next refusal names its province.
    skip_alone: BTreeSet<(i16, i16, u32)>,
    /// Nudged provinces → the bell a player wants to act at (§8.2 `/v1/nudge`).
    nudged: BTreeMap<(i16, i16), u32>,
    /// The bell each nudge was taken at: it expires
    /// [`crate::api_guard::NUDGE_TTL_BELLS`] later (fix-gw-highs, H-2).
    nudge_taken: BTreeMap<(i16, i16), u32>,
    /// Nudges dropped by the per-bell cap (status `play.nudges_capped`).
    nudges_capped: u64,
    /// The index sizes `(departs, settled, provinces)` the published
    /// admission was built from, and its sets (rebuilt only on a change).
    admission_of: Option<(usize, usize, usize)>,
    admission_sets: AdmissionSets,
    /// Nudges taken `(P, Q, bell)` over the last [`NUDGE_LOG_BELLS`]
    /// (integ-W6t review: published in `/v1/status` `play.nudges_recent`,
    /// so the stack report can tell a nudged province-day from an idle one,
    /// §13.4 A1 as amended in v1.13).
    nudge_log: BTreeSet<(i16, i16, u32)>,
    /// Game seconds a slot takes.
    pub rate: SlotRate,
    pub stats: PlayStats,
    /// Owner material by `(host, arrive)`.
    owner: BTreeMap<(u64, u32), OwnerMat>,
    /// Claimed slots (keys) this run.
    claimed: BTreeSet<Address>,
    /// Slots of refused claims, released at the next claims plan.
    unclaim: Vec<(i32, i32, u32, u8, u8)>,
    closed_sent: BTreeSet<String>,
    /// Settle write key → the slot it first became eligible (the backup
    /// delay, W6T-2).
    eligible: BTreeMap<String, u64>,
    /// Close key → the Clock time before which it is not read again (a
    /// ClashInputs or ArrivalSlot inside its grace: the grace end, else one
    /// bell later; W6T-2).
    close_recheck: BTreeMap<String, i64>,
    /// Close keys that ended Dead → the account as it was then
    /// `(lamports, sha256(data))`; not planned again until it changes.
    dead_closes: BTreeMap<String, Option<(u64, [u8; 32])>>,
    /// `accounts()` calls of the closes duty (the tick log, W6T-2).
    pub closes_reads: u64,
    /// keeper-silent: the marches lost since the keeper last took these: when
    /// the window of each closed (`None`: just now).
    pub lost: Vec<Option<i64>>,
    /// Why the program refused a Reveal for good, for each march since then.
    pub refusals: Vec<String>,
    /// When the first window closed of those whose Reveal can still turn out
    /// to have landed.
    pub undecided: Option<i64>,
    /// The keeper already read this tick's feed pages into the index (one
    /// read for the land and play indexes, W6T-2); reset by the plan.
    pub feed_read: bool,
    /// keeper-marches: what is known is from before, or from another process
    /// ([`crate::Keeper`], `known_marches`). A march whose window is closed may
    /// have been revealed since: that is judged when the history is read.
    pub stale: bool,
    /// keeper-marches: how many marches are still to be revealed: their
    /// window is open, and at the last look they did not stand in their place.
    pub to_reveal: usize,
    /// Liveness findings `(slot, detail)`.
    pub findings: Vec<(u64, String)>,
    /// MC (CQ2-D, contract §8.2): the conquest duties and their view of the
    /// v2 Provinces this duty reads.
    pub conquest: crate::conquest::ConquestDuty,
    /// Provinces a horn named, read at once and planned this tick (§8.2 horn watcher).
    cq_front: BTreeSet<(i16, i16)>,
    /// Map growth (`KeeperConfig::rest`): per resting Province, the first
    /// bell from `resolved_next` not yet seen closed and clear.
    rest_seen: BTreeMap<(i16, i16), u32>,
}

fn rkey((host, b): (u64, u32)) -> String {
    format!("{host}:{b}")
}

/// Whether the program would refuse a gather of `host`'s arrival at `bell`
/// with `DepartureUnsettled` (its gather_position): the Holding account is
/// the program's, live (provisional or final) with the host's generation,
/// and holds the host's transit to `bell` in state 1 (departed). Every other
/// case gathers (as present, or as a record with `present = 0`).
pub fn departure_unsettled(a: Option<&Account>, program: &Address, host: u64, bell: u32) -> bool {
    let Ok((_, _, _, gen, _)) = fclient::addr::host_parts(host) else {
        return false;
    };
    a.filter(|a| a.owner == *program)
        .and_then(|a| Holding::decode(&a.data).ok())
        .is_some_and(|h| {
            matches!(h.state, 1 | 2)
                && h.gen == gen
                && h.transit
                    .iter()
                    .any(|x| x.state == 1 && x.host_id == host && x.arrive_bell == bell)
        })
}

/// A Reveal refusal that may pass on a later try: the slot moved (re-read
/// and retried), THE anchor not posted yet, too early, the day's account not
/// as it was read. Anything else the program answers is final for that arrival
/// (wave-4 review, W4-C blocker). keeper-marches: a wallet that cannot pay
/// says nothing about the march, which lost half its troops for it.
fn reveal_transient(code: u32) -> bool {
    matches!(
        code,
        abi::err::SLOT_MOVED
            | abi::err::NO_ANCHOR
            | abi::err::TOO_EARLY
            | abi::err::NEED_ARRIVAL_DAY
    ) || payer_short("reveal", Some(code))
}

/// Whether `bell`'s bit is set in the ArrivalDay it is in.
fn day_has(bits: &[u8; 18], bell: u32) -> bool {
    let j = (bell % abi::BELLS_PER_DAY) as usize;
    bits[j / 8] & (1 << (j % 8)) != 0
}

/// Whether the season takes the play duties' writes: it runs, or it has
/// ended and is being settled.
pub(crate) fn plays(t: &Tick<'_>) -> bool {
    let eff = t.season.effective_status(t.now);
    eff == status::RUNNING || eff == status::ENDED
}

/// Where a SkipQuiet from bell `b` ends at the latest: a whole batch, the
/// season's end, the running bell.
fn run_end(t: &Tick<'_>, b: u32, now_bell: u32) -> u32 {
    b.saturating_add(SKIP_MAX)
        .min(t.season.end_bell)
        .min(now_bell)
}

fn present(a: &Option<Account>, program: &Address) -> bool {
    a.as_ref()
        .is_some_and(|a| a.owner == *program && !a.data.is_empty())
}

impl PlayDuty {
    /// Restore every accepted owner Reveal before planning any work. A
    /// partially readable journal is not an empty journal: failing closed
    /// lets the caller stop the keeper instead of forgetting a Reveal.
    fn load_owner_materials(&mut self, journal: Option<&Journal>) -> PortResult<()> {
        if self.owner_loaded {
            return Ok(());
        }
        let rows = match journal {
            Some(j) => j.owner_materials().map_err(|e| {
                PortError::Io(format!(
                    "{FATAL_JOURNAL_MARKER} owner material read failed: {e}"
                ))
            })?,
            None => Vec::new(),
        };
        let restored = rows
            .into_iter()
            .map(|r| {
                let plain: [u8; 37] = r.plain.try_into().map_err(|_| {
                    PortError::Decode(format!(
                        "{FATAL_JOURNAL_MARKER} invalid owner plaintext length"
                    ))
                })?;
                let salt: [u8; 32] = r.salt.try_into().map_err(|_| {
                    PortError::Decode(format!("{FATAL_JOURNAL_MARKER} invalid owner salt length"))
                })?;
                let ct_hash: [u8; 32] = r.ct_hash.try_into().map_err(|_| {
                    PortError::Decode(format!(
                        "{FATAL_JOURNAL_MARKER} invalid owner ciphertext hash length"
                    ))
                })?;
                let holding = r.holding.parse::<Address>().map_err(|_| {
                    PortError::Decode(format!("{FATAL_JOURNAL_MARKER} invalid owner holding"))
                })?;
                seal::validate(&seal::unpack(&plain), r.host, r.bell).map_err(|_| {
                    PortError::Decode(format!(
                        "{FATAL_JOURNAL_MARKER} invalid owner plaintext identity"
                    ))
                })?;
                Ok((
                    (r.host, r.bell),
                    OwnerMat {
                        track: r.track,
                        holding,
                        transit_slot: r.transit_slot,
                        plain,
                        salt,
                        ct_hash,
                    },
                ))
            })
            .collect::<PortResult<Vec<_>>>()?;
        let tracks = match journal {
            Some(j) => j.owner_tracks().map_err(|e| {
                PortError::Io(format!(
                    "{FATAL_JOURNAL_MARKER} owner track read failed: {e}"
                ))
            })?,
            None => Vec::new(),
        };
        for (key, material) in restored {
            if !self.owner.contains_key(&key) {
                self.owner_restored.push(key);
            }
            self.owner.entry(key).or_insert(material);
        }
        // Every track acknowledged before the restart answers again (⑱).
        for (track, host, bell) in tracks {
            if self.owner.contains_key(&(host, bell)) {
                self.owner_aliases
                    .entry((host, bell))
                    .or_default()
                    .insert(track);
            }
        }
        self.owner_loaded = true;
        Ok(())
    }

    /// Every track of owner march `key` (the material's own and the ones
    /// acknowledged for it before).
    fn owner_track_ids(&self, key: &(u64, u32)) -> Vec<String> {
        let mut ids: BTreeSet<String> = self.owner_aliases.get(key).cloned().unwrap_or_default();
        if let Some(m) = self.owner.get(key) {
            ids.insert(m.track.clone());
        }
        ids.into_iter().collect()
    }

    /// The march's state for every one of its tracks (⑱). A march that
    /// landed stays landed: a later state is not one of its results.
    fn owner_state_set(&mut self, key: (u64, u32), v: Value) -> Vec<(String, Value)> {
        if !self.owner.contains_key(&key) {
            return vec![];
        }
        let landed = |x: &Value| x.get("state").and_then(|s| s.as_str()) == Some("landed");
        if self.owner_state.get(&key).is_some_and(landed) && !landed(&v) {
            return vec![];
        }
        self.owner_state.insert(key, v.clone());
        self.owner_track_ids(&key)
            .into_iter()
            .map(|t| (t, v.clone()))
            .collect()
    }

    /// Owner tracks the chain settles, whoever sent the Reveal (⑱): an
    /// owner's track says `landed` once the play index holds the REVEAL of
    /// its `(host, arrive)`, also when the landing signature was adopted at
    /// a restart and resolved as an orphan (no duty outcome), or when
    /// another keeper revealed the march first. A track restored from the
    /// journal at a restart is put back as `queued` first, so `/v1/track`
    /// answers it again instead of 404. An engine `landed` (with its
    /// signature) is never overwritten.
    pub fn owner_tracks_from_chain(&mut self, shared: &mut Shared) {
        for key in std::mem::take(&mut self.owner_restored) {
            for t in self.owner_track_ids(&key) {
                shared
                    .tracks
                    .entry(t)
                    .or_insert_with(|| json!({"state": "queued", "restored": true}));
            }
        }
        let seen: Vec<((u64, u32), u64)> = self
            .index
            .slots
            .values()
            .filter(|r| {
                self.owner.contains_key(&(r.host, r.arrive))
                    && !self.owner_landed.contains(&(r.host, r.arrive))
            })
            .map(|r| ((r.host, r.arrive), r.slot))
            .collect();
        for (key, slot) in seen {
            self.owner_landed.insert(key);
            let v = json!({"state": "landed", "slot": slot, "source": "chain"});
            for (t, v) in self.owner_state_set(key, v) {
                shared.tracks.insert(t, v);
            }
        }
    }

    /// Routes the engine's outcomes of play writes (before planning).
    pub fn on_outcome(&mut self, key: &str, o: &Outcome) -> Vec<(String, Value)> {
        let mut tracks: Vec<(String, Value)> = vec![];
        let mut parts = key.split(':');
        let kind = parts.next().unwrap_or("");
        let host: Option<u64> = parts.next().and_then(|h| h.parse().ok());
        let bell: Option<u32> = parts.next().and_then(|h| h.parse().ok());
        let k = host.zip(bell);
        // The owner material and latency are keyed by the arrival bell.
        let ok = k.and_then(|k| self.index.departs.get(&k).map(|d| (d.host, d.arrive)));
        if kind == "close" {
            match o {
                Outcome::Landed { .. } => {
                    self.closed_sent.insert(key.to_string());
                    self.dead_closes.remove(key);
                }
                // Not planned again until its account changes (W6T-2).
                Outcome::Dead { .. } => {
                    self.dead_closes.insert(key.to_string(), None);
                }
                Outcome::Failed { .. } => {}
                Outcome::Unresolved { .. } => {}
            }
        }
        match (kind, o) {
            ("reveal", Outcome::Landed { slot, sig, .. }) => {
                self.stats.reveals_landed += 1;
                if let Some(k) = k {
                    if let Some(ts) = self.transits.get_mut(&k) {
                        ts.reveal_done = true;
                    }
                }
                if let Some(ok) = ok {
                    let e = self.stats.reveal_latency.entry(ok.1).or_insert((0, 0));
                    e.1 = e.1.max(*slot);
                    if self.owner.contains_key(&ok) {
                        self.owner_landed.insert(ok);
                        tracks.extend(self.owner_state_set(
                            ok,
                            json!({"state": "landed", "signature": sig.to_string(), "slot": slot}),
                        ));
                    }
                }
            }
            ("reveal", Outcome::Failed { code, slot, .. }) => {
                let Some(k) = k else { return tracks };
                let Some(ts) = self.transits.get_mut(&k) else {
                    return tracks;
                };
                match *code {
                    Some(abi::err::SLOT_MOVED) => {
                        self.stats.slot_moved += 1;
                        ts.slot_moved += 1;
                        if ts.slot_moved > SLOT_MOVED_RETRIES && !ts.refused {
                            ts.refused = true;
                            self.lost.push(None);
                        }
                    }
                    // A deterministic program refusal (`Path`, `ArrivalBell`,
                    // `Shielded`, a bad plaintext, …): this arrival will never
                    // be revealed. It leaves its group (the group is planned
                    // again without it) and goes to settlement; before the
                    // wave-4 review it stayed in the group, and every
                    // lower-ranked member aimed one index off (`SlotMoved`
                    // until refused, then routed).
                    Some(c) if !reveal_transient(c) && c != abi::err::QUOTA_REFUSED => {
                        let first = !ts.refused;
                        // (somebody else's Reveal may have put it there)
                        let stands = ts.stands;
                        ts.refused = true;
                        if first {
                            let why = abi::error_name(c)
                                .map_or_else(|| format!("error {c}"), str::to_string);
                            self.stats.reveals_refused += 1;
                            self.findings.push((
                                *slot,
                                format!("reveal refused {why} host {}: out of its group", k.0),
                            ));
                            self.refusals.extend((!stands).then_some(why));
                        }
                    }
                    Some(abi::err::QUOTA_REFUSED) => {
                        ts.refused = true;
                        self.stats.reveals_refused += 1;
                        if let Some(ok) = ok {
                            tracks.extend(self.owner_state_set(
                                ok,
                                json!({"state": "refused", "code": "QuotaRefused"}),
                            ));
                        }
                    }
                    _ => {}
                }
            }
            // keeper-pace: the deadline is a slot, reckoned when the write
            // was planned, and a keeper that has just started takes devnet's
            // slots for longer than they are. The next plan looks at the
            // window itself: it sends again, or counts the march as missed.
            ("reveal", Outcome::Dead { reason, .. }) if reason == "deadline" => {}
            ("reveal", Outcome::Dead { code, .. }) => {
                let Some(k) = k else { return tracks };
                if self.transits.get(&k).is_some_and(|ts| ts.stands) {
                    return tracks; // (somebody else's Reveal put it there)
                }
                if let Some(ts) = self.transits.get_mut(&k) {
                    if !ts.missed {
                        ts.missed = true;
                        self.stats.reveals_missed += 1;
                        self.lost.push(None);
                    }
                }
                if let Some(ok) = ok {
                    let c = code.and_then(abi::error_name).unwrap_or("WindowClosed");
                    tracks.extend(self.owner_state_set(ok, json!({"state": "expired", "code": c})));
                }
            }
            ("sdep", Outcome::Landed { .. }) => self.stats.departures_settled += 1,
            ("gather", Outcome::Landed { .. }) => self.stats.gathers += 1,
            ("resolve", Outcome::Landed { slot, .. }) => {
                self.stats.resolves += 1;
                // Close → resolve, measured at the landing (wave-4 review).
                if let Some(c) = self.resolve_close.remove(key) {
                    self.stats.resolve_latency.push(slot.saturating_sub(c));
                    // MC §8.2: close → resolve of a contested province-bell.
                    if key
                        .split(':')
                        .nth(1)
                        .and_then(parse_pq)
                        .is_some_and(|pq| self.conquest.hot(pq))
                    {
                        self.conquest
                            .stats
                            .contested_latency
                            .push(slot.saturating_sub(c));
                    }
                }
            }
            ("skip", Outcome::Landed { .. }) => {
                self.stats.skips += provinces_of(key).count() as u64;
            }
            // keeper-pace: several skips in one transaction fail together,
            // and the refusal is one province's.
            ("skip", Outcome::Failed { .. } | Outcome::Dead { .. })
                if provinces_of(key).nth(1).is_some() =>
            {
                let b0 = key.rsplit(':').nth(1).and_then(|b| b.parse::<u32>().ok());
                if let Some(b0) = b0 {
                    let each = provinces_of(key).map(|(p, q)| (p, q, b0));
                    self.skip_alone.extend(each);
                }
            }
            // key ff:P,Q:b0:to — the Province is at `to` (or nearer, if the
            // proof stopped earlier): read it again before planning more.
            ("ff", Outcome::Landed { .. }) => {
                self.stats.fast_forwards += 1;
                if let Some(s) = key
                    .split(':')
                    .nth(1)
                    .and_then(parse_pq)
                    .and_then(|pq| self.provinces.get_mut(&pq))
                {
                    s.read_slot = 0;
                }
            }
            ("skip", Outcome::Failed { code, .. }) if *code == Some(abi::err::NOT_QUIET) => {
                // key skip:P,Q:b0:n
                self.stats.not_quiet += 1;
                if let (Some(pq), Some(b0)) = (key.split(':').nth(1), key.split(':').nth(2)) {
                    if let (Some((p, q)), Ok(b0)) = (parse_pq(pq), b0.parse::<u32>()) {
                        self.not_quiet.insert((p, q, b0));
                    }
                }
            }
            ("settle", Outcome::Landed { .. }) => self.stats.settles += 1,
            ("close", Outcome::Landed { .. }) => self.stats.closes += 1,
            ("claim", Outcome::Landed { .. }) => self.stats.claims += 1,
            // A refused claim (e.g. W4-B's `day == day(now_bell)` across
            // midnight): its slots may be claimed again by a new write.
            ("claim", Outcome::Failed { .. } | Outcome::Dead { .. }) => {
                if let Some(list) = key.splitn(3, ':').nth(2) {
                    for item in list.split(';') {
                        let v: Vec<i64> = item.split(',').filter_map(|x| x.parse().ok()).collect();
                        if let [p, q, b, f, i] = v[..] {
                            self.unclaim
                                .push((p as i32, q as i32, b as u32, f as u8, i as u8));
                        }
                    }
                }
            }
            ("return", Outcome::Landed { .. }) => self.stats.returns += 1,
            _ => {}
        }
        // Any write on a province that ended (landed or refused): read the
        // province again before planning on it (a refusal usually means the
        // cached state is stale).
        if !matches!(o, Outcome::Dead { .. }) {
            for pq in key.split(':').filter_map(parse_pq) {
                if let Some(p) = self.provinces.get_mut(&pq) {
                    p.read_slot = 0;
                }
            }
        }
        tracks
    }

    /// What the loopback API may admit without a chain read (fix-gw-highs,
    /// audit H-1/H-2): the current bell, the provinces the index knows and
    /// the seal roots of every live (not settled) DEPART, as of this pull.
    fn publish_admission(&mut self, now_bell: Option<u32>, shared: &mut Shared) {
        let ix = &self.index;
        let sig = (ix.departs.len(), ix.settled.len(), ix.provinces.len());
        if self.admission_of != Some(sig) {
            let seals = ix
                .departs
                .iter()
                .filter(|(k, _)| !ix.settled.contains_key(k))
                .map(|(_, d)| (d.seal_root, (d.host, d.arrive)))
                .collect();
            self.admission_sets = (
                std::sync::Arc::new(seals),
                std::sync::Arc::new(ix.provinces.clone()),
            );
            self.admission_of = Some(sig);
        }
        shared.admission = Some(crate::api_guard::Admission {
            ready: ix.feed.ready(),
            now_bell,
            seals: self.admission_sets.0.clone(),
            provinces: self.admission_sets.1.clone(),
        });
    }

    /// Drops nudges taken more than [`crate::api_guard::NUDGE_TTL_BELLS`]
    /// ago (a province still behind then is caught up by the skip role's
    /// batches as any other).
    fn expire_nudges(&mut self, now_bell: Option<u32>) {
        let Some(now) = now_bell else { return };
        let ttl = crate::api_guard::NUDGE_TTL_BELLS;
        let old: Vec<_> = self
            .nudge_taken
            .iter()
            .filter(|(_, &at)| now > at.saturating_add(ttl))
            .map(|(pq, _)| *pq)
            .collect();
        for pq in old {
            self.nudged.remove(&pq);
            self.nudge_taken.remove(&pq);
        }
        self.nudge_taken
            .retain(|pq, _| self.nudged.contains_key(pq));
    }

    /// Takes owner material queued by `/v1/reveal` and nudges (tests: no clock).
    #[cfg(test)]
    fn take_shared(&mut self, shared: &mut Shared, journal: Option<&Journal>) {
        self.take_shared_at(shared, journal, None)
    }

    /// [`Self::take_shared`] at the current bell `now_bell`: a nudge's bell
    /// is clamped to `now + 1` (the page asks for the province's
    /// `resolvedNext` or the current bell; a far-future bell held the
    /// province's skip at one bell per SkipQuiet for the season, audit H-2)
    /// and expires [`crate::api_guard::NUDGE_TTL_BELLS`] after it is taken.
    fn take_shared_at(
        &mut self,
        shared: &mut Shared,
        journal: Option<&Journal>,
        now_bell: Option<u32>,
    ) {
        for (track, v) in shared.reveals.drain(..) {
            let get = |k: &str, n: usize| -> Option<Vec<u8>> {
                use base64::Engine as _;
                let b = base64::engine::general_purpose::STANDARD
                    .decode(v.get(k)?.as_str()?)
                    .ok()?;
                (b.len() == n).then_some(b)
            };
            let (Some(plain), Some(salt), Some(ct)) = (
                get("plain_b64", 37),
                get("salt_b64", 32),
                get("ct_hash_b64", 32),
            ) else {
                continue;
            };
            let Some(holding) = v
                .get("holding")
                .and_then(|h| h.as_str())
                .and_then(|h| h.parse::<Address>().ok())
            else {
                continue;
            };
            let slot_i = v.get("transit_slot").and_then(|x| x.as_u64()).unwrap_or(0) as u8;
            let p = seal::unpack(&plain.clone().try_into().expect("37"));
            let m = OwnerMat {
                track: track.clone(),
                holding,
                transit_slot: slot_i,
                plain: plain.try_into().expect("37"),
                salt: salt.try_into().expect("32"),
                ct_hash: ct.try_into().expect("32"),
            };
            // Journalled before it is held: it waits for THE anchor (⑱).
            if let Some(j) = journal {
                let _ = j.save_owner_material(&crate::journal::OwnerRow {
                    host: p.host_id,
                    bell: p.arrive_bell,
                    track: m.track.clone(),
                    holding: m.holding.to_string(),
                    transit_slot: m.transit_slot,
                    plain: m.plain.to_vec(),
                    salt: m.salt.to_vec(),
                    ct_hash: m.ct_hash.to_vec(),
                });
            }
            let key = (p.host_id, p.arrive_bell);
            // One march, every track acknowledged for it (⑱): a later
            // callback's track takes the march's state at once.
            if let Some(old) = self.owner.get(&key) {
                let old = old.track.clone();
                self.owner_aliases.entry(key).or_default().insert(old);
            }
            self.owner_aliases
                .entry(key)
                .or_default()
                .insert(m.track.clone());
            if let Some(v) = self.owner_state.get(&key) {
                shared.tracks.insert(m.track.clone(), v.clone());
            }
            self.owner.insert(key, m);
        }
        for n in shared.nudges.drain(..) {
            let bell = n.get("bell").and_then(|b| b.as_u64()).unwrap_or(0) as u32;
            if let Some(a) = n.get("province").and_then(|p| p.as_array()) {
                let i16_of = |x: &Value| x.as_i64().and_then(|n| i16::try_from(n).ok());
                if let (Some(p), Some(q)) = (a.first().and_then(i16_of), a.get(1).and_then(i16_of))
                {
                    let bell = match now_bell {
                        Some(now) => bell.min(now.saturating_add(1)),
                        None => bell,
                    };
                    // One taken nudge per province per bell, and at most
                    // NUDGE_PER_BELL_MAX provinces WITHOUT residents newly
                    // nudged a bell: a nudge splits the province's SkipQuiet
                    // batch, so re-nudging every idle province each bell
                    // would cost a SkipQuiet per province per bell instead of
                    // per 24. A province with residents is never capped
                    // (verify-pr166: 64 anonymous nudges a bell, ~2 minutes
                    // of one address's per-IP budget, filled the cap and
                    // silently dropped every player's catch-up request for
                    // the rest of the 600 s bell); those cost at most one
                    // SkipQuiet per inhabited province per bell, which the
                    // pages' own auto-nudges already ask for.
                    if let Some(now) = now_bell {
                        if self.nudge_taken.get(&(p, q)) == Some(&now) {
                            continue;
                        }
                        let inhabited =
                            |pq: &(i16, i16)| self.provinces.get(pq).is_some_and(|s| s.active);
                        let this_bell = self
                            .nudge_taken
                            .iter()
                            .filter(|(pq, &b)| b == now && !inhabited(pq))
                            .count();
                        if !inhabited(&(p, q)) && this_bell >= crate::api_guard::NUDGE_PER_BELL_MAX
                        {
                            self.nudges_capped += 1;
                            continue;
                        }
                    }
                    let e = self.nudged.entry((p, q)).or_insert(0);
                    *e = (*e).max(bell);
                    if let Some(now) = now_bell {
                        self.nudge_taken.insert((p, q), now);
                    }
                    self.log_nudge((p, q), bell);
                }
            }
        }
    }

    /// The race jitter of a write (§6.5 of the offchain design: 0 to
    /// `race_jitter_slots` slots, drawn once per write, so several keepers
    /// do not all pay for the same object).
    fn jitter(&self, t: &Tick<'_>) -> u64 {
        let j = t.cfg.race_jitter_slots;
        if j == 0 {
            return 0;
        }
        use rand::Rng;
        rand::rngs::OsRng.gen_range(0..=j)
    }

    /// THE anchor of `(bell, region)`: from the beacon duty, else read.
    async fn anchor<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        bell: u32,
        region: u8,
    ) -> PortResult<Option<AnchorSeen>> {
        let k = (bell, region);
        if let Some(a) = beacon.get(&k) {
            let s = AnchorSeen {
                a: a.a,
                slot: Some(a.slot),
                archived: a.archived,
            };
            self.anchors.insert(k, s);
            return Ok(Some(s));
        }
        self.read_anchors(t, port, beacon, [k]).await?;
        Ok(self.anchors.get(&k).copied())
    }

    /// The anchors of `of` (`(bell, region)`) not known yet, read together:
    /// each bell's BellAnchor and every AnchorArchive one of them may be in.
    /// keeper-skip-fix read a province's run of bells in one call (one call
    /// per bell cost minutes a batch on a paced public RPC), keeper-marches
    /// the arrival bells of every march. A bell with neither is marked tried
    /// and not read again at once.
    async fn read_anchors<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        of: impl IntoIterator<Item = (u32, u8)>,
    ) -> PortResult<()> {
        let tried = |k: &(u32, u8)| {
            let last = self.anchor_tried.get(k);
            last.is_some_and(|&s| t.polled() || t.slot < s + 2)
        };
        let want: Vec<(u32, u8)> = of
            .into_iter()
            .filter(|k| !beacon.contains_key(k) && !self.anchors.contains_key(k) && !tried(k))
            .collect();
        let parts: Vec<(u8, u32)> = want
            .iter()
            .map(|&(b, r)| (r, fclient::addr::archive_part(b)))
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        let mut keys: Vec<Address> = want.iter().map(|&(b, r)| t.addrs.anchor(b, r)).collect();
        keys.extend(parts.iter().map(|&(r, part)| t.addrs.archive(r, part)));
        let got = fetch(port, &keys).await?;
        let (an_got, ar_got) = got.split_at(want.len());
        let archives: BTreeMap<(u8, u32), AnchorArchive> = parts
            .iter()
            .zip(ar_got)
            .filter_map(|(&(region, part), a)| {
                let ar = a
                    .as_ref()
                    .filter(|a| a.owner == t.addrs.program)
                    .and_then(|a| AnchorArchive::decode(&a.data).ok())?;
                (ar.region == region && ar.part == part && ar.season_id == t.addrs.season_id)
                    .then_some(((region, part), ar))
            })
            .collect();
        for (&(b, region), acct) in want.iter().zip(an_got) {
            let k = (b, region);
            // THE anchor of this season, bell and region only: a stale or
            // wrong read is no anchor (⑱; the beacon duty checks the same).
            if let Some(an) = acct
                .as_ref()
                .filter(|a| a.owner == t.addrs.program)
                .and_then(|a| BellAnchor::decode(&a.data).ok())
                .filter(|an| {
                    an.bell == b && an.region == region && an.season_id == t.addrs.season_id
                })
            {
                self.anchors.insert(
                    k,
                    AnchorSeen {
                        a: an.a,
                        slot: Some(an.slot),
                        archived: false,
                    },
                );
                continue;
            }
            match archives.get(&(region, fclient::addr::archive_part(b))) {
                Some(ar) if ar.is_archived(b) => {
                    let e = ar.entries[b as usize % ar.entries.len()];
                    self.anchors.insert(
                        k,
                        AnchorSeen {
                            a: t.clock.genesis_ts + (b as i64 + 1) * BELL_SECS + e.a_off as i64,
                            slot: None,
                            archived: true,
                        },
                    );
                }
                _ => {
                    self.anchor_tried.insert(k, t.slot);
                }
            }
        }
        Ok(())
    }

    /// keeper-skip-fix: notes an ended bell whose anchor a province waits
    /// for and the chain does not have (bounded; the beacon drops the ones
    /// its own scan window covers).
    fn want_anchor(&mut self, bell: u32, region: u8, now_bell: u32) {
        if bell < now_bell && self.anchor_wanted.len() < ANCHOR_WANTED_MAX {
            self.anchor_wanted.insert((bell, region));
        }
    }

    fn src(a: &AnchorSeen) -> AnchorSource {
        if a.archived {
            AnchorSource::Archive
        } else {
            AnchorSource::Anchor
        }
    }

    /// The ArrivalDay bit of `(P, Q, bell)`; `None` until read. A read
    /// after the bell's window closed is final.
    async fn day_bit<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        pq: (i16, i16),
        bell: u32,
        close: Option<i64>,
    ) -> PortResult<bool> {
        let day = bell / abi::BELLS_PER_DAY;
        let k = (pq.0, pq.1, day);
        let fresh = self
            .days
            .get(&k)
            .is_some_and(|(_, at)| close.is_some_and(|c| *at >= c));
        if !fresh {
            self.read_days(t, port, &[k]).await?;
        }
        let bits = self.days.get(&k).and_then(|x| x.0);
        Ok(bits.is_some_and(|b| day_has(&b, bell)))
    }

    /// Reads the ArrivalDays `(P, Q, day)` in one call.
    async fn read_days<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        days: &[(i16, i16, u32)],
    ) -> PortResult<()> {
        let keys: Vec<Address> = days
            .iter()
            .map(|&(p, q, day)| t.addrs.arrival_day(p as i32, q as i32, day))
            .collect();
        for (&(p, q, day), a) in days.iter().zip(fetch(port, &keys).await?) {
            self.take_day(t, (p, q), day * abi::BELLS_PER_DAY, a.as_ref());
        }
        Ok(())
    }

    /// Takes in the ArrivalDay just read of the day `bell` is in, and says
    /// whether `bell`'s bit is set.
    fn take_day(&mut self, t: &Tick<'_>, pq: (i16, i16), bell: u32, a: Option<&Account>) -> bool {
        let bits = a
            .filter(|a| a.owner == t.addrs.program)
            .and_then(|a| ArrivalDay::decode(&a.data).ok())
            .map(|d| d.bits);
        let day = bell / abi::BELLS_PER_DAY;
        self.days.insert((pq.0, pq.1, day), (bits, t.now));
        bits.is_some_and(|b| day_has(&b, bell))
    }

    /// keeper-pace: reads together every ArrivalDay that planning `due`
    /// will ask [`Self::day_bit`] for: the days of each province's run of
    /// closed bells. One at a time they were one call per province and
    /// turn, and on a public RPC 67 provinces spent a minute and a half of
    /// every turn on them.
    async fn prefetch_days<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        due: &[(i16, i16)],
        now_bell: u32,
    ) -> PortResult<()> {
        let mut want: BTreeSet<(i16, i16, u32)> = BTreeSet::new();
        for pq in due {
            let s = &self.provinces[pq];
            for b in s.rn..run_end(t, s.rn, now_bell) {
                let k = (b, s.region);
                let seen = self.anchors.get(&k).map(|a| a.a);
                let Some(a) = beacon.get(&k).map(|a| a.a).or(seen) else {
                    break;
                };
                let close = t.clock.reveal_close(b, a);
                if t.now < close {
                    break;
                }
                let day = (pq.0, pq.1, b / abi::BELLS_PER_DAY);
                if self.days.get(&day).is_none_or(|(_, at)| *at < close) {
                    want.insert(day);
                }
            }
        }
        if want.is_empty() {
            return Ok(());
        }
        let want: Vec<_> = want.into_iter().collect();
        self.read_days(t, port, &want).await
    }

    /// Reads provinces due (touched, or not read for a while).
    async fn read_provinces<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        opened: &[(i32, i32)],
    ) -> PortResult<()> {
        for &(p, q) in opened {
            self.provinces
                .entry((p as i16, q as i16))
                .or_insert(ProvState {
                    region: ix::region_of(p, q),
                    rn: 0,
                    read_slot: 0,
                    pending_bells: BTreeSet::new(),
                    settle_bells: BTreeSet::new(),
                    active: false,
                    leaves: vec![],
                    leave_ops: vec![],
                    last_digest: [0; 32],
                    contested: false,
                    rest_to: 0,
                });
        }
        // The horn watcher (MC §8.2): a province a horn named is read at
        // once and planned in the same tick.
        self.cq_front = std::mem::take(&mut self.conquest.front);
        for pq in &self.cq_front {
            if let Some(s) = self.provinces.get_mut(pq) {
                s.read_slot = 0;
            }
        }
        for pq in std::mem::take(&mut self.index.touched) {
            let e = self.provinces.entry(pq).or_insert(ProvState {
                region: ix::region_of(pq.0 as i32, pq.1 as i32),
                rn: 0,
                read_slot: 0,
                pending_bells: BTreeSet::new(),
                settle_bells: BTreeSet::new(),
                active: false,
                leaves: vec![],
                leave_ops: vec![],
                last_digest: [0; 32],
                contested: false,
                rest_to: 0,
            });
            e.read_slot = 0;
        }
        let due: Vec<(i16, i16)> = self
            .provinces
            .iter()
            .filter(|(_, s)| s.read_slot == 0 || t.slot >= s.read_slot + PROVINCE_READ_SLOTS)
            .map(|(k, _)| *k)
            .collect();
        self.read_these(t, port, &due).await
    }

    /// Reads the tracked provinces `pqs` now and takes in what they say
    /// (contest, pending bells, rest limit, nudges, leaves). A province the
    /// chain no longer has is dropped.
    async fn read_these<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        pqs: &[(i16, i16)],
    ) -> PortResult<()> {
        for chunk in pqs.chunks(64) {
            let keys: Vec<Address> = chunk
                .iter()
                .map(|&(p, q)| t.addrs.province(p as i32, q as i32))
                .collect();
            let got = port.accounts(&keys, 0).await?;
            for (pq, a) in chunk.iter().zip(got) {
                let Some((pv, raw)) = a
                    .filter(|a| a.owner == t.addrs.program)
                    .and_then(|a| Province::decode(&a.data).ok().map(|pv| (pv, a.data)))
                else {
                    self.provinces.remove(pq);
                    self.conquest.provs.remove(pq);
                    continue;
                };
                // MC (§8.2): a v2 Province with an active siege, occupation
                // or keep contest, or hostile residents on a garrison or
                // keep hex, resolves every bell (never batched in a skip).
                let cq_hot = pv.cq.is_some()
                    && self
                        .conquest
                        .observe(*pq, &raw, pv.resolved_next, pv.region, t.slot.max(1));
                let s = self.provinces.get_mut(pq).expect("due");
                s.rn = pv.resolved_next;
                s.region = pv.region;
                s.read_slot = t.slot.max(1);
                s.last_digest = pv.last_outcome_digest;
                s.pending_bells = pv
                    .entries
                    .iter()
                    .filter(|e| e.state != 0 && e.pend_op != 0 && e.state != 3)
                    .map(|e| e.pend_bell)
                    .chain(
                        pv.entries
                            .iter()
                            .filter(|e| e.state == 2)
                            .map(|e| e.from_bell.saturating_sub(1)),
                    )
                    .collect();
                s.settle_bells = pv
                    .entries
                    .iter()
                    .filter(|e| {
                        e.state != 0
                            && e.state != 3
                            && matches!(
                                e.pend_op,
                                frontier_abi::layout::province::entry::OP_SPEND
                                    | frontier_abi::layout::province::entry::OP_LEAVE
                            )
                    })
                    .map(|e| e.pend_bell)
                    .collect();
                s.active = pv.entries.iter().any(|e| e.state != 0);
                let mut fs: Vec<u8> = pv
                    .entries
                    .iter()
                    .filter(|e| e.state == 1)
                    .map(|e| e.faction)
                    .collect();
                fs.sort_unstable();
                fs.dedup();
                s.contested = fs.len() >= 2 || cq_hot;
                // Map growth: how far the bytes let it rest (never when hot).
                s.rest_to = match (t.cfg.rest, &t.season.conquest, pv.cq.is_some()) {
                    (true, Some(cq), true) if !s.contested => {
                        let prm = frontier_abi::conquest_model::StepParams {
                            genesis_ts: t.season.genesis_ts,
                            end_bell: t.season.end_bell,
                            cq: *cq,
                        };
                        // Never past the clock: a continuous world's end
                        // (`NO_END_BELL`) would scan camp days to u32::MAX.
                        let now_b = t.clock.bell_at(t.now).unwrap_or(0);
                        frontier_abi::rest_model::rest_limit(&raw, now_b.saturating_add(1), &prm)
                            .unwrap_or(pv.resolved_next)
                    }
                    _ => pv.resolved_next,
                };
                // A nudge holds until the province is resolved through
                // b − 2 (resident actions allowed).
                let target = self
                    .nudged
                    .get(pq)
                    .copied()
                    .unwrap_or(0)
                    .max(t.clock.bell_at(t.now).unwrap_or(0));
                if self.nudged.contains_key(pq) && pv.resolved_next + 1 >= target {
                    self.nudged.remove(pq);
                }
                s.leaves = pv
                    .entries
                    .iter()
                    .enumerate()
                    .filter(|(_, e)| e.state == 3 && e.pend_op == 5)
                    .map(|(i, e)| (i as u8, e.id, e.pend_bell))
                    .collect();
                s.leave_ops = pv
                    .entries
                    .iter()
                    .filter(|e| e.state == 3 && e.pend_op == 5)
                    .map(|e| (e.op_a, e.op_ref))
                    .collect();
            }
        }
        Ok(())
    }

    /// Reads the Holdings of transits not settled (slot index, state,
    /// faction, citizen tag, rent payer), each one again after `again` slots
    /// (0: now).
    async fn read_holdings<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        again: u64,
        of: impl Fn(&(u64, u32)) -> bool,
    ) -> PortResult<()> {
        let want: Vec<((u64, u32), Address)> = self
            .index
            .departs
            .iter()
            .filter(|(k, _)| !self.index.settled.contains_key(k) && of(k))
            .filter(|(k, _)| {
                let read = self.transits.get(k).map_or(0, |s| s.holding_read_slot);
                again == 0 || read == 0 || t.slot >= read + again
            })
            .filter_map(|(k, d)| t.addrs.holding_of_host(d.host).ok().map(|h| (*k, h)))
            .collect();
        for chunk in want.chunks(100) {
            let keys: Vec<Address> = chunk.iter().map(|x| x.1).collect();
            let got = fetch(port, &keys).await?;
            for ((k, _), a) in chunk.iter().zip(got) {
                let st = self.transits.entry(*k).or_default();
                st.holding_read_slot = t.slot.max(1);
                let Some(h) = a
                    .filter(|a| a.owner == t.addrs.program)
                    .and_then(|a| Holding::decode(&a.data).ok())
                else {
                    st.tstate = 0;
                    st.transit_slot = None;
                    continue;
                };
                match h
                    .transit
                    .iter()
                    .enumerate()
                    .find(|(_, x)| x.state != 0 && x.host_id == k.0 && x.depart_bell == k.1)
                {
                    Some((i, x)) => {
                        st.transit_slot = Some(i as u8);
                        st.tstate = x.state;
                        st.faction = x.faction;
                        st.gathered_at = x.gathered_at;
                    }
                    None => {
                        st.transit_slot = None;
                        st.tstate = 0;
                        st.gathered_at = None;
                    }
                }
                st.citizen_tag =
                    u64::from_le_bytes(h.owner_citizen.to_bytes()[..8].try_into().expect("8"));
                st.rent_payer = h.rent_payer;
                st.owner_citizen = h.owner_citizen;
                st.prev_home = prev_home_of(&h, k.0);
            }
        }
        Ok(())
    }

    /// One tick of every play duty: [`Self::plan_core`], then
    /// [`Self::housekeeping`].
    #[allow(clippy::too_many_arguments)]
    pub async fn plan<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        seeds: &mut SeedFinder,
        shared: &mut Shared,
        journal: Option<&Journal>,
        opened: &[(i32, i32)],
    ) -> PortResult<()> {
        self.plan_core(
            t, port, drand, rounds, engine, beacon, seeds, shared, journal, opened,
        )
        .await?;
        self.housekeeping(t, port, engine, beacon).await
    }

    /// The duties a bell's latency waits on: [`Self::plan_marches`], then
    /// [`Self::plan_rest`].
    #[allow(clippy::too_many_arguments)]
    pub async fn plan_core<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        seeds: &mut SeedFinder,
        shared: &mut Shared,
        journal: Option<&Journal>,
        opened: &[(i32, i32)],
    ) -> PortResult<()> {
        self.plan_marches(t, port, drand, rounds, engine, beacon, shared, journal)
            .await?;
        self.plan_rest(t, port, engine, beacon, seeds, journal, opened)
            .await
    }

    /// keeper-marches: anchors that were not there may be now: a pass begins,
    /// or some were sent. In between a public node is not asked for them again:
    /// after a stop hundreds are missing.
    pub fn new_anchors(&mut self) {
        self.anchor_tried.clear();
    }

    /// The anchors that were not there when they were asked for.
    #[cfg(test)]
    pub fn not_there(&mut self) -> &mut BTreeMap<(u32, u8), u64> {
        &mut self.anchor_tried
    }

    /// keeper-marches: takes in the feed and what players handed over, then
    /// decrypts and plans the Reveals. They have the minutes of a reveal
    /// window, the other duties have hours: the keeper plans this part first
    /// in its pass and sends it before anything else reads.
    #[allow(clippy::too_many_arguments)]
    pub async fn plan_marches<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        shared: &mut Shared,
        journal: Option<&Journal>,
    ) -> PortResult<()> {
        self.to_reveal = 0;
        if self.index.feed.blocked().is_some() {
            self.index.feed.gate(engine, journal)?;
            return Ok(());
        }
        self.rate.observe(t.slot, t.now);
        if !plays(t) {
            return Ok(());
        }
        if !std::mem::take(&mut self.feed_read) {
            let result = self.index.pull(port, t.addrs).await;
            if !self.index.feed.gate(engine, journal)? {
                return Ok(());
            }
            result?;
        }
        if !self.index.feed.gate(engine, journal)? {
            return Ok(());
        }
        self.load_owner_materials(journal)?;
        let now_bell = t.clock.bell_at(t.now);
        self.publish_admission(now_bell, shared);
        self.expire_nudges(now_bell);
        self.take_shared_at(shared, journal, now_bell);
        self.owner_tracks_from_chain(shared);
        for (slot, log) in std::mem::take(&mut self.index.cq_logs) {
            self.conquest.on_log(&log, slot, journal);
        }
        self.conquest.logs_dropped = self.index.cq_dropped;
        if t.cfg.has_role("reveal") || t.cfg.has_role("settle") {
            self.decrypt(t, drand, rounds, journal).await?;
        }
        if t.cfg.has_role("reveal") {
            // (the holdings of the others can wait: after a long stop
            // hundreds of marches are in the air, and few windows are open)
            let open = self.anchored(t, port, beacon).await?;
            let again = if t.polled() { VILLAGE_SLOTS } else { 4 };
            self.read_holdings(t, port, again, |k| open.contains(k))
                .await?;
            self.reveals(t, port, drand, rounds, engine, beacon, shared)
                .await?;
        }
        Ok(())
    }

    /// Whether the march `k` needs no look any more: its Reveal is final, or
    /// will never be.
    fn over(&self, k: &(u64, u32)) -> bool {
        self.index.settled.contains_key(k)
            || self
                .transits
                .get(k)
                .is_some_and(|s| s.refused || s.missed || s.reveal_done)
    }

    /// Whether nothing is left to reveal of the march `k`, as it stands now.
    fn revealed(&self, k: &(u64, u32)) -> bool {
        self.over(k) || self.transits.get(k).is_some_and(|s| s.stands)
    }

    /// How many marches wait for the anchor of each bell.
    pub fn waiting(&self) -> BTreeMap<u32, usize> {
        let mut n = BTreeMap::new();
        for (k, d) in &self.index.departs {
            if !self.revealed(k) {
                *n.entry(d.arrive).or_default() += 1;
            }
        }
        n
    }

    /// The marches whose turn has its anchor (their windows are open, or
    /// were) and whose Reveal is not final yet: a landing can be taken back.
    async fn anchored<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
    ) -> PortResult<BTreeSet<(u64, u32)>> {
        let mut turns: BTreeMap<(u32, u8), Vec<(u64, u32)>> = BTreeMap::new();
        for (k, d) in &self.index.departs {
            if self.over(k) || d.arrive >= no_anchor_from(t) {
                continue;
            }
            if let Some((plain, _, _)) = self.material(d) {
                let p = seal::unpack(&plain);
                let region = ix::region_of(p.dest_p as i32, p.dest_q as i32);
                turns.entry((d.arrive, region)).or_default().push(*k);
            }
        }
        let of = turns.keys().copied();
        self.read_anchors(t, port, beacon, of).await?;
        turns.retain(|k, _| beacon.contains_key(k) || self.anchors.contains_key(k));
        Ok(turns.into_values().flatten().collect())
    }

    /// The rest of [`Self::plan_core`]: reads the provinces and plans
    /// departures and returns, gathers, resolves and skips, settlements.
    #[allow(clippy::too_many_arguments)]
    pub async fn plan_rest<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        seeds: &mut SeedFinder,
        journal: Option<&Journal>,
        opened: &[(i32, i32)],
    ) -> PortResult<()> {
        if !self.index.feed.gate(engine, journal)? || !plays(t) {
            return Ok(());
        }
        // (on a public node minutes have passed since the reveals were
        // planned, and what they looked at has changed)
        let again = if t.polled() { 0 } else { 4 };
        self.read_holdings(t, port, again, |_| true).await?;
        self.read_provinces(t, port, opened).await?;
        self.conquest.refresh_captured(t, port).await?;
        if t.cfg.has_role("settle-departure") {
            self.settle_departures(t, port, engine).await?;
            self.returns(t, engine);
        }
        if t.cfg.has_role("gather") || t.cfg.has_role("resolve") || t.cfg.has_role("skip") {
            self.clashes(t, port, engine, beacon, seeds, None).await?;
        }
        if t.cfg.has_role("settle") {
            self.settles(t, port, engine, beacon).await?;
        }
        Ok(())
    }

    /// The contested provinces (MC §8.2 "Contested bells") with a bell to
    /// work now: behind the clock and the season's end, and no gather,
    /// resolve, skip or fast-forward of theirs pending in `engine`. A
    /// province whose write just ended has `read_slot` 0 ([`Self::on_outcome`]
    /// asks for a fresh read): it is named all the same, and
    /// [`Self::contested_round`] reads it first.
    pub fn contested_ready(&self, t: &Tick<'_>, engine: &Engine) -> BTreeSet<(i16, i16)> {
        let now_bell = t.clock.bell_at(t.now).unwrap_or(0);
        let busy = in_flight_provinces(engine);
        self.provinces
            .iter()
            .filter(|(pq, s)| {
                s.contested && s.rn < now_bell && s.rn < t.season.end_bell && !busy.contains(pq)
            })
            .map(|(pq, _)| *pq)
            .collect()
    }

    /// Whether a gather or resolve of a contested province is still in
    /// flight in `engine`.
    pub fn contested_in_flight(&self, engine: &Engine) -> bool {
        let busy = in_flight_provinces(engine);
        self.provinces
            .iter()
            .any(|(pq, s)| s.contested && busy.contains(pq))
    }

    /// One round of the tick's **contested follow-up** (keep-capture-
    /// progress; MC §8.2 "Contested bells", criterion 3's close → resolve
    /// latency): the contested provinces [`Self::contested_ready`] names
    /// are read again and their next GatherClash or ResolveFromInputs is
    /// planned at once, exactly as the tick's own [`Self::plan_core`]
    /// would plan it on its next pass (the same `clash_bell`, the same
    /// checks: the anchor, the closed reveal window, the day bit, the
    /// seed). Never a skip: a province the read finds no longer contested
    /// waits for the next tick. A contested bell needs a gather and then a
    /// resolve, and the tick plans one write per province, so without
    /// this a contested bell took two whole ticks; under a long tick
    /// (≈ 80 provinces at the RPC pace, ≈ 42 s in devnet-page-war's P9)
    /// the province fell behind the clock and its keep's progress (one per
    /// resolved bell) with it. Returns the provinces it planned for.
    #[allow(clippy::too_many_arguments)]
    pub async fn contested_round<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        seeds: &mut SeedFinder,
    ) -> PortResult<usize> {
        if self.index.feed.blocked().is_some() || !engine.feed_writes_allowed() {
            return Ok(0);
        }
        let eff = t.season.effective_status(t.now);
        if !(eff == status::RUNNING || eff == status::ENDED) {
            return Ok(0);
        }
        if !(t.cfg.has_role("gather") || t.cfg.has_role("resolve")) {
            return Ok(0);
        }
        let ready = self.contested_ready(t, engine);
        if ready.is_empty() {
            return Ok(0);
        }
        let pqs: Vec<(i16, i16)> = ready.iter().copied().collect();
        self.read_these(t, port, &pqs).await?;
        self.clashes(t, port, engine, beacon, seeds, Some(&ready))
            .await?;
        let busy = in_flight_provinces(engine);
        Ok(ready.iter().filter(|pq| busy.contains(pq)).count())
    }

    /// Class-N housekeeping and claims: closes and ClaimDefence. The
    /// keeper plans them after the tick's latency-critical versions went
    /// out (W6T-2).
    pub async fn housekeeping<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
    ) -> PortResult<()> {
        if !self.index.feed.gate(engine, None)? {
            return Ok(());
        }
        let eff = t.season.effective_status(t.now);
        if !(eff == status::RUNNING || eff == status::ENDED) {
            return Ok(());
        }
        if t.cfg.has_role("close") {
            self.closes(t, port, engine, beacon).await?;
        }
        if t.cfg.has_role("claims") {
            self.claims(t, port, engine, beacon).await?;
        }
        Ok(())
    }

    // ------------------------------------------------------------ decrypt

    async fn decrypt<D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        drand: &D,
        rounds: &mut Rounds,
        journal: Option<&Journal>,
    ) -> PortResult<()> {
        let keys: Vec<(u64, u32)> = self
            .index
            .departs
            .keys()
            .copied()
            .filter(|k| !self.index.settled.contains_key(k))
            .filter(|k| self.transits.get(k).is_none_or(|s| s.opened.is_none()))
            .collect();
        for k in keys {
            let d = self.index.departs[&k].clone();
            // The journal's cache (a restart does not re-open what it opened).
            let cached = match journal {
                Some(j) => j.plaintext(d.host, d.arrive).map_err(|e| {
                    PortError::Io(format!("{FATAL_JOURNAL_MARKER} plaintext read failed: {e}"))
                })?,
                None => None,
            };
            if let Some((p, s)) = cached {
                let p: [u8; 37] = p.try_into().map_err(|_| {
                    PortError::Decode(format!("{FATAL_JOURNAL_MARKER} invalid plaintext length"))
                })?;
                let s: [u8; 32] = s.try_into().map_err(|_| {
                    PortError::Decode(format!("{FATAL_JOURNAL_MARKER} invalid salt length"))
                })?;
                if seal::commit(&p, &s) != d.commit {
                    return Err(PortError::Decode(format!(
                        "{FATAL_JOURNAL_MARKER} plaintext commitment mismatch"
                    )));
                }
                self.transits.entry(k).or_default().opened = Some(Opened {
                    code: abi::seal_code::VALID,
                    plain: Some(p),
                    salt: Some(s),
                });
                continue;
            }
            let r = t.clock.tlock_round(d.arrive);
            if t.clock.drand.round_time(r) > t.now {
                continue;
            }
            let Some(b) = rounds.get(drand, r, t.slot).await else {
                // keeper-marches: it is out, and served in a moment. (A pass
                // that took this for "nothing to reveal" came back minutes
                // later.)
                let sealed = t.cfg.has_role("reveal") && self.material(&d).is_none();
                self.to_reveal += usize::from(sealed);
                continue;
            };
            let o = play::open_march(&d.seal, &d.commit, &b.sig48, d.host, d.arrive);
            self.stats.opened += 1;
            if !o.valid() {
                self.stats.bad_seals += 1;
                // keeper-silent: it cannot be revealed, unless its owner still
                // sends the orders.
                if t.cfg.has_role("reveal") && self.material(&d).is_none() {
                    self.refusals.push("its orders cannot be opened".into());
                }
            }
            self.stats
                .reveal_latency
                .entry(d.arrive)
                .or_insert((t.slot, 0));
            if let (Some(j), Some(p), Some(s)) = (journal, o.plain, o.salt) {
                j.save_plaintext(d.host, d.arrive, &p, &s).map_err(|e| {
                    PortError::Io(format!(
                        "{FATAL_JOURNAL_MARKER} plaintext write failed: {e}"
                    ))
                })?;
            }
            self.transits.entry(k).or_default().opened = Some(o);
        }
        Ok(())
    }

    /// The reveal material of a transit: owner submission first, else the
    /// opened seal. `(plain, salt, ct_hash, track)`.
    fn material(&self, d: &DepartRec) -> Option<([u8; 37], [u8; 32], [u8; 32])> {
        if let Some(m) = self.owner.get(&(d.host, d.arrive)) {
            return Some((m.plain, m.salt, m.ct_hash));
        }
        let o = self.transits.get(&(d.host, d.depart_bell))?.opened?;
        if !o.valid() {
            return None;
        }
        Some((o.plain?, o.salt?, seal::ct_hash(&d.seal)))
    }

    // ------------------------------------------------------------ reveals

    #[allow(clippy::too_many_arguments)]
    async fn reveals<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        shared: &mut Shared,
    ) -> PortResult<()> {
        // Groups of revealable arrivals.
        type G = (i16, i16, u32, u8);
        // One whose window is open: its members, and when the window closes.
        type Open = (G, Vec<(u64, u32)>, Option<i64>);
        let mut groups: BTreeMap<G, Vec<(u64, u32)>> = BTreeMap::new();
        // One Reveal write per march `(host, arrive)`, whichever source
        // (opened seal, owner material) holds its plaintext (W6T-2).
        let mut marches: BTreeSet<(u64, u32)> = BTreeSet::new();
        for (k, d) in &self.index.departs {
            if self.index.settled.contains_key(k) {
                continue;
            }
            // No anchor exists at or after the season's end: such an
            // arrival can never be revealed (W6T-2; 27 Reveals refused
            // `WrongStatus` in the w6-s7 drain). Nor before its turn ended.
            if d.arrive >= no_anchor_from(t) {
                continue;
            }
            let Some(st) = self.transits.get(k) else {
                continue;
            };
            if st.refused
                || st.missed
                || st.reveal_done
                || !(1..=3).contains(&st.tstate)
                || st.transit_slot.is_none()
            {
                continue;
            }
            let Some((plain, _, _)) = self.material(d) else {
                continue;
            };
            let p = seal::unpack(&plain);
            if self
                .index
                .slots
                .values()
                .any(|r| r.host == d.host && r.arrive == d.arrive)
            {
                continue;
            }
            if !marches.insert((d.host, d.arrive)) {
                continue;
            }
            groups
                .entry((p.dest_p, p.dest_q, d.arrive, st.faction))
                .or_default()
                .push(*k);
        }
        // keeper-marches: what the groups are looked at for is read together.
        // One group after the other, a turn with 60 marches took 120 calls,
        // and on a public RPC the windows closed before the last was planned.
        let turns: BTreeSet<(u32, u8)> = groups
            .keys()
            .map(|g| (g.2, ix::region_of(g.0 as i32, g.1 as i32)))
            .collect();
        self.read_anchors(t, port, beacon, turns).await?;
        let mut open: Vec<Open> = vec![];
        for ((dp, dq, arrive, faction), members) in groups {
            // THE anchor first, even for a group in flight: `guard_reveals`
            // cancels by it (a keeper whose only role is `reveal` otherwise
            // never learns A while its versions escalate; wave-4 review).
            let region = ix::region_of(dp as i32, dq as i32);
            let anchor = self.anchor(t, port, beacon, arrive, region).await?;
            let sent = |k: &(u64, u32)| engine.is_pending(&reveal_key(*k));
            if !t.polled() && members.iter().any(sent) {
                continue;
            }
            // Secrecy before T(arrive) (⑱): no Reveal before THE anchor.
            // The anchor needs T(arrive)'s signature. A Reveal sent earlier
            // publishes the plaintext and the salt before drand publishes
            // the round: the program accepts a Reveal whose anchor and
            // archive are both absent (the window is not open yet,
            // `proc/reveal.rs` step 4), and one it refuses still lands
            // (skipPreflight) with its data. The material waits here.
            if anchor.is_none() {
                continue;
            }
            // …and not before this keeper holds T(arrive)'s signature,
            // verified against the pinned key: publication proven by drand
            // itself, whatever the RPC said about the anchor (a stale or
            // lying read). Usually cached already by `decrypt`.
            if rounds
                .get(drand, t.clock.tlock_round(arrive), t.slot)
                .await
                .is_none()
            {
                let left = members.iter().filter(|k| !self.revealed(k));
                self.to_reveal += left.count(); // (as in `decrypt`)
                continue;
            }
            let close = anchor.map(|a| t.clock.reveal_close(arrive, a.a));
            let eps = self.rate.epsilon();
            if let Some(c) = close {
                if t.now + eps >= c {
                    if self.stale {
                        continue;
                    }
                    for k in &members {
                        // (what was sent can still land: `guard_reveals`)
                        if sent(k) || self.transits.get(k).is_some_and(|s| s.stands) {
                            continue;
                        }
                        if let Some(st) = self.transits.get_mut(k) {
                            if !st.missed {
                                st.missed = true;
                                // An outranked member was never meant to
                                // be revealed: not a liveness finding.
                                if !st.outranked {
                                    self.stats.reveals_missed += 1;
                                    self.lost.push(Some(c));
                                    self.findings.push((
                                        t.slot,
                                        format!("ValidSealUnrevealed host {} arrive {arrive}", k.0),
                                    ));
                                }
                            }
                        }
                        let v = json!({"state": "expired", "code": "WindowClosed"});
                        for (t, v) in self.owner_state_set((k.0, arrive), v) {
                            shared.tracks.insert(t, v);
                        }
                    }
                    continue;
                }
            }
            // The latch: inputs present or the destination resolved past.
            if self.provinces.get(&(dp, dq)).is_some_and(|s| s.rn > arrive) {
                continue;
            }
            open.push(((dp, dq, arrive, faction), members, close));
        }
        // The nation's four places in that turn, the turn's ClashInputs and
        // the ArrivalDay.
        const OF_GROUP: usize = 6;
        let mut keys: Vec<Address> = Vec::with_capacity(open.len() * OF_GROUP);
        for &((dp, dq, arrive, faction), _, _) in &open {
            let (p, q) = (dp as i32, dq as i32);
            keys.extend((0..4u8).map(|i| t.addrs.arrival_slot(p, q, arrive, faction, i)));
            keys.push(t.addrs.clash_inputs(p, q, arrive));
            keys.push(t.addrs.arrival_day(p, q, arrive / abi::BELLS_PER_DAY));
        }
        let accounts = fetch(port, &keys).await?;
        for (((dp, dq, arrive, faction), members, close), got) in
            open.into_iter().zip(accounts.chunks(OF_GROUP))
        {
            let region = ix::region_of(dp as i32, dq as i32);
            if present(&got[4], &t.addrs.program) {
                continue;
            }
            let day_set = self.take_day(t, (dp, dq), arrive, got[5].as_ref());
            let mut slots: [Option<SlotEntry>; 4] = [None; 4];
            for (i, a) in got[..4].iter().enumerate() {
                if let Some(s) = a
                    .as_ref()
                    .filter(|a| a.owner == t.addrs.program)
                    .and_then(|a| ArrivalSlot::decode(&a.data).ok())
                {
                    slots[i] = Some(SlotEntry {
                        host_id: s.host_id,
                        citizen: s.citizen_tag,
                        troops: s.dep_mass,
                    });
                }
            }
            let mut cands: Vec<(SlotEntry, (u64, u32))> = members
                .iter()
                .filter_map(|k| {
                    let d = self.index.departs.get(k)?;
                    let st = self.transits.get(k)?;
                    Some((
                        SlotEntry {
                            host_id: d.host,
                            citizen: st.citizen_tag,
                            troops: d.dep_mass,
                        },
                        *k,
                    ))
                })
                .collect();
            cands.sort_by_key(|(e, _)| play::rank(dp as i32, dq as i32, arrive, e));
            let mut all: Vec<SlotEntry> = slots.iter().flatten().copied().collect();
            all.extend(cands.iter().map(|c| c.0));
            let n_c = cands.len() as u64;
            let mut waits = false;
            cands.retain(|(e, k)| {
                let stands = slots.iter().flatten().any(|s| s.host_id == e.host_id);
                // Outranked as the group stands now: not revealed this
                // plan, but not refused for good either — a member
                // ranked above may still leave the group (a program
                // refusal), and then this one belongs to the final set
                // (wave-4 review).
                let outranked =
                    !stands && !play::in_final_set(dp as i32, dq as i32, arrive, &all, e);
                if let Some(st) = self.transits.get_mut(k) {
                    self.stats.reveals_refused += u64::from(outranked && !st.outranked);
                    (st.stands, st.outranked) = (stands, outranked);
                }
                let key = reveal_key(*k);
                engine.set_seen(&key, stands);
                waits |= !stands && engine.is_pending(&key);
                !stands && !outranked
            });
            self.to_reveal += cands.len();
            // keeper-marches: one is on its way (on a public node only). Its
            // place is known when it stands there.
            if waits {
                continue;
            }
            // Every final-set member at once, each at the index it will
            // take when the ones ranked above it land first; a small bid
            // bonus by rank makes a block land them in that order (a
            // different order is a `SlotMoved`, re-read and retried).
            //
            // keeper-marches: a public node lands them one by one, in any
            // order, and says 13 s later (a status counts once it is final)
            // which were refused. Three marches of a nation took three
            // passes, and the last one's window was over. There one goes
            // out, and the next when it is seen in its place, about three
            // seconds later.
            let mut rank_i = 0u64;
            for (e, k) in cands {
                let tgt = play::target(dp as i32, dq as i32, arrive, &slots, e);
                let Some(i) = tgt.index() else {
                    if let Target::Refused(_) = tgt {
                        if let Some(st) = self.transits.get_mut(&k) {
                            st.refused = true;
                        }
                    }
                    continue;
                };
                // Build the Reveal.
                let d = self.index.departs[&k].clone();
                let st = self.transits[&k].clone();
                let Some((plain, salt, ct)) = self.material(&d) else {
                    continue;
                };
                let p = seal::unpack(&plain);
                let Some(path) =
                    play::path_provinces((d.origin.0 as i32, d.origin.1 as i32, d.origin_tile), &p)
                else {
                    if let Some(st) = self.transits.get_mut(&k) {
                        st.refused = true;
                    }
                    self.findings
                        .push((t.slot, format!("path not revealable host {}", d.host)));
                    self.refusals.push("no way leads to its target".into());
                    continue;
                };
                let (hp, hq, hs, _, _) = match fclient::addr::host_parts(d.host) {
                    Ok(x) => x,
                    Err(_) => continue,
                };
                let args = RevealArgs {
                    holding: HoldingRef {
                        p: hp as i16,
                        q: hq as i16,
                        site: hs,
                    },
                    transit_slot: st.transit_slot.unwrap_or(0),
                    target_i: i,
                    plain,
                    salt,
                    ct_hash: ct,
                    beneficiary: t.cfg.beneficiary,
                    dest: (dp as i32, dq as i32),
                    arrive,
                    faction,
                    day_writable: !day_set,
                    path_provinces: path,
                };
                let a = t.addrs.clone();
                let deadline = close.map(|c| self.rate.deadline(t.slot, t.now, c));
                let key = reveal_key(k);
                let jitter = self.jitter(t);
                if engine.ensure(
                    WriteSpec {
                        key,
                        kind: "reveal",
                        tag: tag::REVEAL,
                        class: Class::W,
                        bell: Some(arrive),
                        region: Some(region),
                        build: Arc::new(move |c: &BuildCtx| vec![ix::reveal(&a, c.payer, &args)]),
                        deadline_slot: deadline,
                        not_before_slot: t.slot + jitter,
                        fixed_payer: None,
                    },
                    t.slot,
                ) {
                    engine.set_bid_bonus(&reveal_key(k), n_c - rank_i);
                    self.stats.reveals_sent += 1;
                    for (t, v) in self.owner_state_set((k.0, arrive), json!({"state": "sent"})) {
                        shared.tracks.insert(t, v);
                    }
                } else if engine.holds_back(&reveal_key(k), t.slot) {
                    // keeper-marches: for longer than a moment. The others go
                    // on as if it were not there: they have one window, too.
                    continue;
                } else {
                    // Not sent (a backoff after a transient refusal): the
                    // members ranked below it cannot know their index until
                    // it lands or leaves the group; the group waits for the
                    // next plan (wave-4 review).
                    break;
                }
                if t.polled() {
                    break;
                }
                slots[i as usize] = Some(e);
                rank_i += 1;
            }
        }
        Ok(())
    }

    /// Cancels Reveal writes whose window is within ε of its close (the
    /// engine's deadline slot is an estimate; this is the Clock's rule).
    pub fn guard_reveals(&mut self, t: &Tick<'_>, engine: &mut Engine) {
        let eps = self.rate.epsilon();
        self.undecided = None;
        for key in engine.pending_keys() {
            let Some(rest) = key.strip_prefix("reveal:") else {
                continue;
            };
            let mut it = rest.split(':');
            let (Some(h), Some(b)) = (it.next(), it.next()) else {
                continue;
            };
            let (Ok(h), Ok(b)) = (h.parse::<u64>(), b.parse::<u32>()) else {
                continue;
            };
            let Some(d) = self.index.departs.get(&(h, b)) else {
                continue;
            };
            let Some((plain, _, _)) = self.material(d) else {
                continue;
            };
            let p = seal::unpack(&plain);
            let region = ix::region_of(p.dest_p as i32, p.dest_q as i32);
            if let Some(a) = self.anchors.get(&(d.arrive, region)) {
                let close = t.clock.reveal_close(d.arrive, a.a);
                if t.now + eps >= close {
                    if !engine.cancel_at_cutoff(&key) {
                        // The old signature can still land. The engine will
                        // deliver Landed or Dead after it is definitive.
                        self.undecided = self.undecided.into_iter().chain([close]).min();
                        continue;
                    }
                    if self.stale {
                        continue;
                    }
                    if let Some(st) = self.transits.get_mut(&(h, b)) {
                        if st.stands {
                            continue; // (somebody else's Reveal put it there)
                        }
                        st.missed = true;
                    }
                    self.stats.reveals_missed += 1;
                    self.lost.push(Some(close));
                    self.findings.push((
                        t.slot,
                        format!(
                            "ValidSealUnrevealed host {h} arrive {}: cancelled at A + W − ε",
                            d.arrive
                        ),
                    ));
                }
            }
        }
    }

    // ------------------------------------------------------------ departures and returns

    /// SettleDeparture of every transit whose origin resolved past its
    /// departure bell. With `backup_delay_slots` (a backup keeper, W6T-2)
    /// a settle waits that many slots after it became eligible, then its
    /// Holding is read again and only a transit still departed is planned.
    async fn settle_departures<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
    ) -> PortResult<()> {
        let delay = t.cfg.backup_delay_slots as u64;
        /// (transit, write key, origin, transit slot, holding)
        type Due = ((u64, u32), String, (i16, i16), u8, HoldingRef);
        let mut due: Vec<Due> = vec![];
        let mut eligible: BTreeSet<String> = BTreeSet::new();
        for (k, d) in &self.index.departs {
            if self.index.departure_settled.contains(k) || self.index.settled.contains_key(k) {
                continue;
            }
            let Some(st) = self.transits.get(k) else {
                continue;
            };
            if st.tstate != 1 {
                continue;
            }
            let Some(o) = self.provinces.get(&d.origin) else {
                continue;
            };
            if o.rn <= d.depart_bell {
                continue;
            }
            let Ok((hp, hq, hs, _, _)) = fclient::addr::host_parts(d.host) else {
                continue;
            };
            let key = format!("sdep:{}:{},{}", rkey(*k), d.origin.0, d.origin.1);
            if delay > 0 {
                eligible.insert(key.clone());
                if engine.is_pending(&key) {
                    continue;
                }
                let first = *self.eligible.entry(key.clone()).or_insert(t.slot);
                if t.slot < first + delay {
                    continue;
                }
            }
            let href = HoldingRef {
                p: hp as i16,
                q: hq as i16,
                site: hs,
            };
            due.push((*k, key, d.origin, st.transit_slot.unwrap_or(0), href));
        }
        if delay > 0 {
            self.eligible
                .retain(|k, _| !k.starts_with("sdep:") || eligible.contains(k));
            // The re-read: the primary keeper may have settled it meanwhile.
            let still = self
                .reread_transits(t, port, due.iter().map(|x| x.0).collect(), |s| s == 1)
                .await?;
            due.retain(|x| still.contains(&x.0));
        }
        for (k, key, origin, ts, href) in due {
            let a = t.addrs.clone();
            let cq = t.season.is_v2();
            let bell = self.index.departs.get(&k).map(|d| d.depart_bell);
            if engine.ensure(
                WriteSpec {
                    key: key.clone(),
                    kind: "settle-departure",
                    tag: tag::SETTLE_DEPARTURE,
                    class: Class::D,
                    bell,
                    region: Some(ix::region_of(origin.0 as i32, origin.1 as i32)),
                    build: Arc::new(move |c: &BuildCtx| {
                        vec![if cq {
                            ix2::settle_departure(&a, c.payer, origin, href, ts)
                        } else {
                            ix::settle_departure(&a, c.payer, origin, href, ts)
                        }]
                    }),
                    deadline_slot: None,
                    not_before_slot: t.slot + self.jitter(t),
                    fixed_payer: None,
                },
                t.slot,
            ) {
                self.eligible.remove(&key);
            }
        }
        Ok(())
    }

    /// Reads the Holdings of `transits` again (batched) and returns the
    /// ones whose transit record still passes `ok(state)`; the others get
    /// their new state (W6T-2, the backup delay's re-read).
    async fn reread_transits<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        transits: Vec<(u64, u32)>,
        ok: impl Fn(u8) -> bool,
    ) -> PortResult<BTreeSet<(u64, u32)>> {
        let mut out = BTreeSet::new();
        let want: Vec<((u64, u32), Address)> = transits
            .into_iter()
            .filter_map(|k| t.addrs.holding_of_host(k.0).ok().map(|h| (k, h)))
            .collect();
        for chunk in want.chunks(100) {
            let keys: Vec<Address> = chunk.iter().map(|x| x.1).collect();
            let got = port.accounts(&keys, 0).await?;
            for ((k, _), a) in chunk.iter().zip(got) {
                let state = a
                    .filter(|a| a.owner == t.addrs.program)
                    .and_then(|a| Holding::decode(&a.data).ok())
                    .and_then(|h| {
                        h.transit
                            .iter()
                            .find(|x| x.state != 0 && x.host_id == k.0 && x.depart_bell == k.1)
                            .map(|x| x.state)
                    })
                    .unwrap_or(0);
                if let Some(st) = self.transits.get_mut(k) {
                    st.tstate = state;
                    st.holding_read_slot = t.slot.max(1);
                }
                if ok(state) {
                    out.insert(*k);
                }
            }
        }
        Ok(out)
    }

    /// The §21 return settle: one SettleDeparture with `transit_slot =
    /// RETURN_SLOT` per `(province, Holding)` with a `Leave` entry whose bell
    /// resolved. The program frees at most three per transaction (v1.7
    /// `RETURN_MAX`); the province is read again after each landing and the
    /// write planned again while entries remain.
    fn returns(&mut self, t: &Tick<'_>, engine: &mut Engine) {
        let cq = t.season.is_v2();
        let retire_on = t.season.is_v2() && t.season.conquest.is_some_and(|c| c.retire_hosts == 1);
        for (pq, s) in &self.provinces {
            let mut holdings: BTreeSet<(i16, i16, u8)> = BTreeSet::new();
            for (i, &(_, host, pend_bell)) in s.leaves.iter().enumerate() {
                if pend_bell >= s.rn {
                    continue;
                }
                // MC (§5.5, D-6): a retire Leave returns to its home
                // Holding; a previous-generation host of a live captured
                // Holding waits for its victim's RetireHost (the program
                // answers AlreadyDone to a third party's return).
                let (op_a, op_ref) = s.leave_ops.get(i).copied().unwrap_or((0, 0));
                let Some(rt) = fclient::conquest::return_target(host, op_a, op_ref) else {
                    continue;
                };
                if fclient::conquest::return_waits(
                    &rt,
                    self.conquest.cap_info.get(&rt.holding),
                    retire_on,
                ) {
                    continue;
                }
                holdings.insert(rt.holding);
            }
            for (hp, hq, hs) in holdings {
                let a = t.addrs.clone();
                let pq = *pq;
                let href = HoldingRef {
                    p: hp,
                    q: hq,
                    site: hs,
                };
                engine.ensure(
                    WriteSpec {
                        key: format!("return:{hp},{hq},{hs}:{},{}", pq.0, pq.1),
                        kind: "return",
                        tag: tag::SETTLE_DEPARTURE,
                        class: Class::D,
                        bell: Some(s.rn),
                        region: Some(s.region),
                        build: Arc::new(move |c: &BuildCtx| {
                            vec![if cq {
                                ix2::settle_departure(&a, c.payer, pq, href, ix::RETURN_SLOT)
                            } else {
                                ix::settle_return(&a, c.payer, pq, href)
                            }]
                        }),
                        deadline_slot: None,
                        not_before_slot: t.slot + self.jitter(t),
                        fixed_payer: None,
                    },
                    t.slot,
                );
            }
        }
    }

    // ------------------------------------------------------------ gathers, resolves, skips

    /// The earliest bell a province must be resolved through soon (its
    /// `resolved_next` must pass it), or `None` when nothing waits on it
    /// (W6-C, W5-B F4). A skip goes out as soon as its run of closed quiet
    /// bells covers this bell, in one transaction; before W6-C any pending
    /// work made the province "urgent" and every bell was skipped alone as
    /// it closed (13–40 SkipQuiet per province-day p99 in the W5 runs).
    ///
    /// Only what a settlement or a player waits on splits a batch (W6T-2):
    ///
    /// - a nudge (a player acting there now): the next bell (at once);
    /// - a pending departure spend or `Leave`, and a `Leave` entry (its §21
    ///   return settle): its bell;
    /// - a departure from here to settle: its departure bell;
    /// - an arrival here ahead: the bell before it (so the arrival bell is
    ///   next when its window closes: close → resolve stays short); an
    ///   arrival bell itself left clear (nothing revealed), and a
    ///   settlement judged against this province (a bad seal nobody
    ///   revealed is settled against its origin): that bell.
    ///
    /// A pending resident change (a muster, a join) rides a whole 24-bell
    /// batch: SkipQuiet applies it at its own bell, and a player who wants
    /// it sooner nudges (w6-s7: 7,037 of 10,740 SkipQuiet were cut short,
    /// and 23 idle province-days took 7-9). An arrival whose destination
    /// this keeper does not know yet targets nothing (it targeted its
    /// origin before). The season's end is `end_flush` in
    /// [`Self::clashes`].
    /// Keeps a taken nudge for the status (the last
    /// [`NUDGE_LOG_BELLS`] bells of nudges).
    fn log_nudge(&mut self, pq: (i16, i16), bell: u32) {
        self.nudge_log.insert((pq.0, pq.1, bell));
        let floor = bell.saturating_sub(NUDGE_LOG_BELLS);
        self.nudge_log.retain(|x| x.2 >= floor);
    }

    fn skip_target(&self, pq: (i16, i16), s: &ProvState) -> Option<u32> {
        if self.nudged.contains_key(&pq) {
            return Some(s.rn);
        }
        let expeditions = self
            .expedition_bells
            .iter()
            .filter(|e| (e.0, e.1) == pq)
            .map(|e| e.2);
        let own = s
            .settle_bells
            .iter()
            .copied()
            .chain(s.leaves.iter().map(|l| l.2))
            .chain(expeditions);
        let marches = self.index.departs.iter().filter_map(|(k, d)| {
            if self.index.settled.contains_key(k) {
                return None;
            }
            let from_here = (d.origin == pq
                && !self.index.departure_settled.contains(k)
                && d.depart_bell >= s.rn)
                .then_some(d.depart_bell);
            // A bad seal nobody revealed settles against its origin.
            let judged_bad = self
                .transits
                .get(k)
                .and_then(|s| s.opened)
                .is_some_and(|o| !o.valid());
            let dest = self
                .dest_of(k, d)
                .or_else(|| judged_bad.then_some(d.origin));
            let to_here = (dest == Some(pq) && s.rn <= d.arrive)
                .then(|| d.arrive.saturating_sub(1).max(s.rn));
            match (from_here, to_here) {
                (Some(a), Some(b)) => Some(a.min(b)),
                (a, b) => a.or(b),
            }
        });
        // Bells already passed wait on nothing here (their settlement can
        // go now).
        own.chain(marches).filter(|&b| b >= s.rn).min()
    }

    /// Whether a skip of `n` bells from `b` goes out now: it covers the
    /// province's target bell, it is a whole batch, or it reaches the
    /// season's end.
    fn skip_now(&self, end_bell: u32, pq: (i16, i16), s: &ProvState, b: u32, n: u32) -> bool {
        let covers = self.skip_target(pq, s).is_some_and(|tb| tb < b + n);
        covers || n >= SKIP_MAX || b + n >= end_bell
    }

    fn dest_of(&self, k: &(u64, u32), d: &DepartRec) -> Option<(i16, i16)> {
        if let Some(m) = self.owner.get(&(d.host, d.arrive)) {
            let p = seal::unpack(&m.plain);
            return Some((p.dest_p, p.dest_q));
        }
        if let Some(p) = self
            .transits
            .get(k)
            .and_then(|s| s.opened)
            .and_then(|o| o.plain())
        {
            return Some((p.dest_p, p.dest_q));
        }
        self.index
            .slots
            .values()
            .find(|r| r.host == d.host && r.arrive == d.arrive)
            .map(|r| r.dest)
    }

    /// Gathers, resolves and skips of every tracked province, or (`only`)
    /// the gathers and resolves of those provinces alone: a restricted call
    /// never plans a skip, a rest or a fast-forward.
    async fn clashes<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        seeds: &mut SeedFinder,
        only: Option<&BTreeSet<(i16, i16)>>,
    ) -> PortResult<()> {
        let now_bell = t.clock.bell_at(t.now).unwrap_or(0);
        // Horned provinces first (MC §8.2: the front of the resolve queue).
        let mut pqs: Vec<(i16, i16)> = self
            .provinces
            .keys()
            .filter(|pq| self.cq_front.contains(pq))
            .copied()
            .collect();
        pqs.extend(
            self.provinces
                .keys()
                .filter(|pq| !self.cq_front.contains(pq))
                .copied(),
        );
        if let Some(only) = only {
            pqs.retain(|pq| only.contains(pq));
        }
        // keeper-stall2: a skip or fast-forward from a bell a Province has
        // already resolved past landed (or another keeper's did): it can only
        // fail `OutOfOrder` now, yet while it is pending the Province plans
        // nothing. Its status may take hours on a public RPC (World 3, 12-08:
        // skips re-sent 11 times, all OutOfOrder). One such Province is
        // enough for a transaction of several (keeper-pace), and the others
        // of it are planned again below.
        for k in engine.pending_keys() {
            let past = provinces_of(&k).any(|pq| {
                let pk = format!("{},{}", pq.0, pq.1);
                let s = self.provinces.get(&pq);
                s.is_some_and(|s| stale_progress_key(&k, &pk, s.rn))
            });
            if past {
                engine.cancel(&k, CancelReason::ChainStateObserved);
                self.stats.stale_cancelled += 1;
            }
        }
        self.skip_alone.retain(|&(p, q, b)| {
            let s = self.provinces.get(&(p, q));
            s.is_some_and(|s| s.rn <= b)
        });
        let busy = in_flight_provinces(engine);
        // keeper-pace: first the provinces with a closed bell to work (and
        // the anchors of their runs), then the ArrivalDays of all of them
        // in one read, then the plans, one province after the other.
        let mut due: Vec<((i16, i16), AnchorSeen)> = vec![];
        for pq in pqs {
            let s = self.provinces[&pq].clone();
            if s.rn >= t.season.end_bell || s.rn >= now_bell || s.read_slot == 0 {
                continue;
            }
            if busy.contains(&pq) {
                continue;
            }
            let b = s.rn;
            // keeper-skip-fix: the run's anchors in one read.
            let run = (b..run_end(t, b, now_bell)).map(|b| (b, s.region));
            self.read_anchors(t, port, beacon, run).await?;
            let Some(an) = self.anchor(t, port, beacon, b, s.region).await? else {
                // No anchor on chain nor archived for an ended bell: nothing
                // can move this province past it until one is posted.
                self.want_anchor(b, s.region, now_bell);
                continue;
            };
            if t.now >= t.clock.reveal_close(b, an.a) {
                due.push((pq, an));
            }
        }
        let at: Vec<(i16, i16)> = due.iter().map(|d| d.0).collect();
        self.prefetch_days(t, port, beacon, &at, now_bell).await?;
        let mut runs = vec![];
        let planned = self
            .plan_due(
                t, port, engine, beacon, seeds, only, now_bell, due, &mut runs,
            )
            .await;
        // (the runs found before a read failed go out all the same)
        self.plan_skips(t, engine, runs);
        planned
    }

    /// The gathers, resolves and fast-forwards of the `due` provinces (with
    /// THE anchor of the bell each stands at), and the `runs` of those that
    /// can skip.
    #[allow(clippy::too_many_arguments)]
    async fn plan_due<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        seeds: &mut SeedFinder,
        only: Option<&BTreeSet<(i16, i16)>>,
        now_bell: u32,
        due: Vec<((i16, i16), AnchorSeen)>,
        runs: &mut Vec<SkipRun>,
    ) -> PortResult<()> {
        for (pq, an) in due {
            let s = self.provinces[&pq].clone();
            let b = s.rn;
            let close = t.clock.reveal_close(b, an.a);
            let bit = self.day_bit(t, port, pq, b, Some(close)).await?;
            if bit
                || s.contested
                || self.not_quiet.contains(&(pq.0, pq.1, b))
                || self.expedition_bells.contains(&(pq.0, pq.1, b))
            {
                self.clash_bell(t, port, engine, beacon, seeds, pq, &s, b, an, close, bit)
                    .await?;
                continue;
            }
            if only.is_some() || !t.cfg.has_role("skip") {
                continue;
            }
            // Map growth: a resting Province waits until something wakes it.
            if t.cfg.rest && s.rest_to > b {
                self.rest(t, port, engine, beacon, pq, &s, b, now_bell)
                    .await?;
                continue;
            }
            // A run of closed, clear bells from b.
            let mut srcs = vec![Self::src(&an)];
            let mut recomputed = u32::from(s.pending_bells.contains(&b));
            let mut bb = b + 1;
            while (srcs.len() as u32) < SKIP_MAX && bb < t.season.end_bell && bb < now_bell {
                let Some(a2) = self.anchor(t, port, beacon, bb, s.region).await? else {
                    // (asked for now, so the next batch is not held there)
                    self.want_anchor(bb, s.region, now_bell);
                    break;
                };
                let c2 = t.clock.reveal_close(bb, a2.a);
                if t.now < c2 || self.day_bit(t, port, pq, bb, Some(c2)).await? {
                    break;
                }
                if self.not_quiet.contains(&(pq.0, pq.1, bb))
                    || self.expedition_bells.contains(&(pq.0, pq.1, bb))
                {
                    break;
                }
                recomputed += u32::from(s.pending_bells.contains(&bb));
                srcs.push(Self::src(&a2));
                bb += 1;
            }
            let n = srcs.len() as u32;
            // MC §8.2 (R-23): a lagging idle member of a March whose
            // oldest unfolded hour is ≥ 3 game hours old goes at once.
            let fold_driven = self.conquest.fold_urgent.contains(&pq);
            // A human CQ turn includes territory scoring even in a peaceful
            // province. Waiting for the legacy 24-turn batch leaves the shared
            // map and score stale for four game hours after a capture.
            let turn_scoring = t.season.is_v2() && n > 0;
            if !turn_scoring && !fold_driven && !self.skip_now(t.season.end_bell, pq, &s, b, n) {
                continue;
            }
            // §5.5 v1.7: 90k + 30k per recomputed bell (the kernel quiet
            // test of a non-trivial roster at the first bell included).
            let cu = frontier_abi::budgets::cu_gate(
                frontier_abi::tags::Ix::SkipQuiet,
                recomputed.max(1),
            )
            .min(abi::CU_MAX);
            runs.push(SkipRun {
                pq,
                region: s.region,
                b,
                cu,
                log: skip_log_bytes(s.active, srcs.len()),
                srcs,
                alone: self.skip_alone.contains(&(pq.0, pq.1, b)),
                for_a_fold: fold_driven && !self.skip_now(t.season.end_bell, pq, &s, b, n),
            });
        }
        Ok(())
    }

    /// Plans the SkipQuiets of `runs`, several to a transaction.
    fn plan_skips(&mut self, t: &Tick<'_>, engine: &mut Engine, runs: Vec<SkipRun>) {
        for group in pack_skips(runs) {
            let (region, b, srcs) = (group[0].region, group[0].b, group[0].srcs.clone());
            let n = srcs.len() as u32;
            let pks: Vec<String> = group
                .iter()
                .map(|r| format!("{},{}", r.pq.0, r.pq.1))
                .collect();
            let key = format!("skip:{}:{b}:{n}", pks.join(":"));
            let dests: Vec<(i32, i32)> = group
                .iter()
                .map(|r| (r.pq.0 as i32, r.pq.1 as i32))
                .collect();
            let a = t.addrs.clone();
            if engine.ensure(
                WriteSpec {
                    key: key.clone(),
                    kind: "skip",
                    tag: tag::SKIP_QUIET,
                    class: Class::D,
                    bell: Some(b),
                    region: Some(region),
                    build: Arc::new(move |c: &BuildCtx| {
                        dests
                            .iter()
                            .map(|&d| ix::skip_quiet(&a, c.payer, d, b, n as u8, &srcs))
                            .collect::<Vec<_>>()
                    }),
                    deadline_slot: None,
                    not_before_slot: t.slot + self.jitter(t),
                    fixed_payer: None,
                },
                t.slot,
            ) {
                engine.set_cu_limit(&key, group.iter().map(|r| r.cu).sum());
                self.stats.skipped_bells += n as u64 * group.len() as u64;
                let folds = group.iter().filter(|r| r.for_a_fold).count();
                self.conquest.stats.fold_skips += folds as u64;
            }
        }
    }

    /// Map growth (`KeeperConfig::rest`, `docs/frontier/map-growth/
    /// keeper-load-rules.ja.md` §2): a resting Province is not written every
    /// turn. Its closed, clear bells are noted as they come (`rest_seen`);
    /// it is fast-forwarded (FastForward) only when something wakes it: the
    /// end of its rest (a settle or change due, the season's end), an
    /// arrival bit, its target bell (a nudge, a departure, an arrival
    /// ahead), an urgent fold or a horn. The caller checked bell `b`
    /// (closed, clear, not contested).
    #[allow(clippy::too_many_arguments)]
    async fn rest<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        pq: (i16, i16),
        s: &ProvState,
        b: u32,
        now_bell: u32,
    ) -> PortResult<()> {
        use frontier_abi::v2::prologue::FAST_FORWARD_EVIDENCE_MAX as EV_MAX;
        let end = s.rest_to.min(t.season.end_bell);
        let limit = end.min(now_bell);
        let mut seen = self.rest_seen.get(&pq).copied().unwrap_or(0).max(b + 1);
        let mut arrival = false;
        while seen < limit {
            let Some(a) = self.anchor(t, port, beacon, seen, s.region).await? else {
                break;
            };
            let close = t.clock.reveal_close(seen, a.a);
            if t.now < close {
                break;
            }
            if self.day_bit(t, port, pq, seen, Some(close)).await? {
                arrival = true;
                break;
            }
            seen += 1;
        }
        self.rest_seen.insert(pq, seen);
        let wake = arrival
            || seen >= end
            || self.skip_target(pq, s).is_some_and(|tb| tb < seen)
            || self.conquest.fold_urgent.contains(&pq)
            || self.cq_front.contains(&pq);
        if !wake {
            return Ok(());
        }
        // The evidence for b..to as `fast_forward` lays it out: the days'
        // ArrivalDays, an anchor per bell or one archive per half day.
        let mut srcs: Vec<AnchorSource> = vec![];
        let (mut n, mut last_day, mut last_part) = (0usize, None, None);
        for bb in b..seen {
            let Some(a) = self.anchor(t, port, beacon, bb, s.region).await? else {
                break;
            };
            let src = Self::src(&a);
            let day = bb / abi::BELLS_PER_DAY;
            let part = fclient::addr::archive_part(bb);
            let more = usize::from(last_day != Some(day))
                + match src {
                    AnchorSource::Anchor => 1,
                    AnchorSource::Archive => usize::from(last_part != Some(part)),
                };
            if n + more > EV_MAX as usize {
                break;
            }
            n += more;
            last_day = Some(day);
            last_part = matches!(src, AnchorSource::Archive).then_some(part);
            srcs.push(src);
        }
        let to = b + srcs.len() as u32;
        if to <= b {
            return Ok(());
        }
        let pk = format!("{},{}", pq.0, pq.1);
        let key = format!("ff:{pk}:{b}:{to}");
        let a = t.addrs.clone();
        let dest = (pq.0 as i32, pq.1 as i32);
        if engine.ensure(
            WriteSpec {
                key: key.clone(),
                kind: "ff",
                tag: tag::FAST_FORWARD,
                class: Class::D,
                bell: Some(b),
                region: Some(s.region),
                build: Arc::new(move |c: &BuildCtx| {
                    vec![ix2::fast_forward(&a, c.payer, dest, b, to, &srcs)]
                }),
                deadline_slot: None,
                not_before_slot: t.slot + self.jitter(t),
                fixed_payer: None,
            },
            t.slot,
        ) {
            engine.set_cu_limit(
                &key,
                frontier_abi::v2::budgets::budget(frontier_abi::v2::Ix::FastForward).cu_limit,
            );
            self.stats.rested_bells += (to - b) as u64;
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    async fn clash_bell<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
        seeds: &mut SeedFinder,
        pq: (i16, i16),
        s: &ProvState,
        b: u32,
        an: AnchorSeen,
        close: i64,
        bit: bool,
    ) -> PortResult<()> {
        let (p, q) = (pq.0 as i32, pq.1 as i32);
        let pk = format!("{},{}", pq.0, pq.1);
        let got = port.accounts(&[t.addrs.clash_inputs(p, q, b)], 0).await?;
        let ci = got[0]
            .as_ref()
            .filter(|a| a.owner == t.addrs.program)
            .and_then(|a| ClashInputs::decode(&a.data).ok());
        let mask = ci.as_ref().map_or(0, |c| c.arrivals_mask);
        if ci.as_ref().is_some_and(|c| c.resolved()) {
            return Ok(());
        }
        if mask != 0x00FF_FFFF {
            if !t.cfg.has_role("gather") {
                return Ok(());
            }
            let src = Self::src(&an);
            let a = t.addrs.clone();
            let ben = t.cfg.beneficiary;
            if !bit {
                // The no-arrival fast path (one gather). The program takes
                // a non-empty range even here (`n == 0` is `BadData`):
                // position 0's slot, absent (the day bit is clear and the
                // window closed), with no Holding (integ-W4).
                engine.ensure(
                    WriteSpec {
                        key: format!("gather:{pk}:{b}:all"),
                        kind: "gather",
                        tag: tag::GATHER_CLASH,
                        class: Class::D,
                        bell: Some(b),
                        region: Some(s.region),
                        build: Arc::new(move |c: &BuildCtx| {
                            vec![ix::gather_clash(
                                &a,
                                c.payer,
                                (p, q),
                                b,
                                src,
                                0,
                                &[(0, 0)],
                                &[],
                                0,
                                &ben,
                            )]
                        }),
                        deadline_slot: None,
                        not_before_slot: t.slot + self.jitter(t),
                        fixed_payer: None,
                    },
                    t.slot,
                );
                return Ok(());
            }
            // The 24 positions.
            let keys: Vec<Address> = (0..24u8)
                .map(|k| t.addrs.arrival_slot(p, q, b, k / 4, k % 4))
                .collect();
            let slots = port.accounts(&keys, 0).await?;
            let mut presentp: [Option<Address>; play::POSITIONS] = [None; play::POSITIONS];
            let mut hosts: Vec<(usize, u64, Address)> = vec![];
            for (k, a) in slots.iter().enumerate() {
                if let Some(sl) = a
                    .as_ref()
                    .filter(|a| a.owner == t.addrs.program)
                    .and_then(|a| ArrivalSlot::decode(&a.data).ok())
                {
                    if let Ok(h) = t.addrs.holding_of_host(sl.host_id) {
                        presentp[k] = Some(h);
                        hosts.push((k, sl.host_id, h));
                    }
                }
            }
            // Wait only where the program would refuse the gather
            // (`DepartureUnsettled`): the host's own live Holding still holds
            // its transit in state 1. An absent, released or re-founded
            // Holding, or no matching transit (settled against another
            // Province, freed), gathers as not present (§5.11 v1.6; wave-4
            // review: waiting for a transit that is gone stalled the
            // province for good).
            let hk: Vec<Address> = hosts.iter().map(|x| x.2).collect();
            let hs = if hk.is_empty() {
                vec![]
            } else {
                port.accounts(&hk, 0).await?
            };
            for ((k, host, _), a) in hosts.iter().zip(hs) {
                if mask & (1 << k) != 0 {
                    continue;
                }
                if departure_unsettled(a.as_ref(), &t.addrs.program, *host, b) {
                    return Ok(()); // SettleDeparture first (lag waits)
                }
            }
            for part in play::gather_parts(mask, &presentp) {
                let a = t.addrs.clone();
                let key = format!("gather:{pk}:{b}:{}", part.start);
                engine.ensure(
                    WriteSpec {
                        key,
                        kind: "gather",
                        tag: tag::GATHER_CLASH,
                        class: Class::D,
                        bell: Some(b),
                        region: Some(s.region),
                        build: Arc::new(move |c: &BuildCtx| {
                            vec![ix::gather_clash(
                                &a,
                                c.payer,
                                (p, q),
                                b,
                                src,
                                part.start,
                                &part.slots,
                                &part.holdings,
                                part.bitmap,
                                &ben,
                            )]
                        }),
                        deadline_slot: None,
                        not_before_slot: t.slot + self.jitter(t),
                        fixed_payer: None,
                    },
                    t.slot,
                );
            }
            return Ok(());
        }
        if !t.cfg.has_role("resolve") {
            return Ok(());
        }
        let Some(seed) = seeds
            .find(port, t.addrs, beacon, b, s.region, t.slot)
            .await?
        else {
            return Ok(());
        };
        let a = t.addrs.clone();
        let ben = t.cfg.beneficiary;
        let src = seed.src;
        if engine.ensure(
            WriteSpec {
                key: format!("resolve:{pk}:{b}"),
                kind: "resolve",
                tag: tag::RESOLVE_FROM_INPUTS,
                class: Class::D,
                bell: Some(b),
                region: Some(s.region),
                build: Arc::new(move |c: &BuildCtx| {
                    vec![ix::resolve_from_inputs(&a, c.payer, (p, q), b, src, &ben)]
                }),
                deadline_slot: None,
                not_before_slot: t.slot + self.jitter(t),
                fixed_payer: None,
            },
            t.slot,
        ) {
            let close_slot = self.slot_at(t, close);
            self.resolve_close
                .insert(format!("resolve:{pk}:{b}"), close_slot);
        }
        Ok(())
    }

    /// The slot at which the Clock reaches `ts` (estimate from the rate).
    fn slot_at(&self, t: &Tick<'_>, ts: i64) -> u64 {
        let d = ((t.now - ts) as f64 / self.rate.secs()).round() as i64;
        (t.slot as i64 - d).max(0) as u64
    }

    // ------------------------------------------------------------ settlement

    async fn settles<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
    ) -> PortResult<()> {
        let keys: Vec<(u64, u32)> = self
            .index
            .departs
            .keys()
            .copied()
            .filter(|k| !self.index.settled.contains_key(k))
            .collect();
        let delay = t.cfg.backup_delay_slots as u64;
        let mut eligible: BTreeSet<String> = BTreeSet::new();
        // keeper-marches: what they are looked at for is read together. With a
        // call for each march a public node was asked for nothing else for
        // minutes, after a turn of many.
        struct Due {
            k: (u64, u32),
            key: String,
            d: DepartRec,
            st: TransitState,
            dest: (i16, i16),
            region: u8,
        }
        let mut due: Vec<Due> = vec![];
        for k in keys {
            let key = format!("settle:{}", rkey(k));
            if engine.is_pending(&key) {
                eligible.insert(key);
                continue;
            }
            let d = self.index.departs[&k].clone();
            let Some(st) = self.transits.get(&k).cloned() else {
                continue;
            };
            if !matches!(st.tstate, 2 | 3) {
                continue;
            }
            // The destination: the one a gather stamped (v1.7: the only
            // one the program accepts); else a valid seal's plaintext; else
            // the revealed one; else, once the seal is judged bad (a bad
            // seal nobody revealed), the origin province. An unopened seal
            // waits (settling it against the origin would be refused
            // `BadAddress` if it proves valid).
            let judged_bad = st.opened.is_some_and(|o| !o.valid());
            let dest = match st.gathered_at.or_else(|| self.dest_of(&k, &d)) {
                Some(x) => x,
                None if judged_bad => d.origin,
                None => continue,
            };
            let region = match self.provinces.get(&dest) {
                Some(ds) => {
                    if ds.rn <= d.arrive {
                        continue;
                    }
                    ds.region
                }
                None => {
                    // v1.7: a valid seal to a Province that is not open
                    // settles as routed at its canonical (absent) address.
                    let valid = st.opened.is_some_and(|o| o.valid())
                        || self.owner.contains_key(&(d.host, d.arrive));
                    if !valid {
                        continue;
                    }
                    let pk = t.addrs.province(dest.0 as i32, dest.1 as i32);
                    let got = port.accounts(&[pk], 0).await?;
                    if present(&got[0], &t.addrs.program) {
                        // Open but not read yet: the next province read plans it.
                        continue;
                    }
                    ix::region_of(dest.0 as i32, dest.1 as i32)
                }
            };
            due.push(Due {
                k,
                key,
                d,
                st,
                dest,
                region,
            });
        }
        let turns: BTreeSet<(u32, u8)> = due.iter().map(|x| (x.d.arrive, x.region)).collect();
        self.read_anchors(t, port, beacon, turns).await?;
        let mut asks: Vec<Address> = vec![];
        let mut ready: Vec<(Due, bool)> = vec![];
        for x in due {
            let (d, st, region) = (&x.d, &x.st, x.region);
            let Some(an) = self.anchor(t, port, beacon, d.arrive, region).await? else {
                continue;
            };
            if t.now < t.clock.settle_after(d.arrive, an.a) {
                continue;
            }
            // A backup keeper waits `backup_delay_slots`, then re-reads
            // the transit with the settle's other reads (W6T-2).
            let holding = t.addrs.holding_of_host(d.host).ok();
            let reread = delay > 0 && holding.is_some();
            if reread {
                eligible.insert(x.key.clone());
                let first = *self.eligible.entry(x.key.clone()).or_insert(t.slot);
                if t.slot < first + delay {
                    continue;
                }
            }
            let (dp, dq) = (x.dest.0 as i32, x.dest.1 as i32);
            asks.extend((0..4u8).map(|i| t.addrs.arrival_slot(dp, dq, d.arrive, st.faction, i)));
            asks.push(t.addrs.clash_inputs(dp, dq, d.arrive));
            asks.push(t.addrs.anchor(d.arrive, region));
            asks.extend(holding.filter(|_| reread));
            ready.push((x, reread));
        }
        let mut found = fetch(port, &asks).await?.into_iter();
        for (x, reread) in ready {
            let Due {
                k,
                key,
                d,
                st,
                dest: (dp, dq),
                region,
            } = x;
            let (dp, dq) = (dp as i32, dq as i32);
            let got: Vec<Option<Account>> = found.by_ref().take(6 + usize::from(reread)).collect();
            if reread {
                let state = got[6]
                    .as_ref()
                    .filter(|a| a.owner == t.addrs.program)
                    .and_then(|a| Holding::decode(&a.data).ok())
                    .and_then(|h| {
                        h.transit
                            .iter()
                            .find(|x| x.state != 0 && x.host_id == d.host && x.depart_bell == k.1)
                            .map(|x| x.state)
                    })
                    .unwrap_or(0);
                if !matches!(state, 2 | 3) {
                    // Settled (or freed) by another keeper meanwhile.
                    if let Some(s) = self.transits.get_mut(&k) {
                        s.tstate = state;
                        s.holding_read_slot = t.slot.max(1);
                    }
                    continue;
                }
            }
            let mut slot_i = 0u8;
            let mut slot_ben = t.cfg.beneficiary;
            for (i, a) in got[..4].iter().enumerate() {
                if let Some(sl) = a
                    .as_ref()
                    .filter(|a| a.owner == t.addrs.program)
                    .and_then(|a| ArrivalSlot::decode(&a.data).ok())
                {
                    if sl.host_id == d.host {
                        slot_i = i as u8;
                        slot_ben = sl.beneficiary;
                    }
                }
            }
            let inputs = got[4]
                .as_ref()
                .filter(|a| a.owner == t.addrs.program)
                .and_then(|a| ClashInputs::decode(&a.data).ok())
                .filter(|c| c.resolved());
            let resolver = inputs.as_ref().map_or(t.cfg.beneficiary, |c| c.resolver);
            // v1.7 (I-56): the camp's winner lists its owner's Citizen.
            let camp_citizen = inputs.as_ref().and_then(|c| {
                (0..4u8).find_map(|i| {
                    let r = c.arrivals[st.faction as usize * 4 + i as usize];
                    (r.present == 1
                        && r.host_id == d.host
                        && ix::camp_winner(c.camp_mask, st.faction, i, r.fate))
                    .then_some(st.owner_citizen)
                })
            });
            let anchor_present = present(&got[5], &t.addrs.program);
            let Ok((hp, hq, hs, _, _)) = fclient::addr::host_parts(d.host) else {
                continue;
            };
            let args = SettleTransitArgs {
                holding: HoldingRef {
                    p: hp as i16,
                    q: hq as i16,
                    site: hs,
                },
                transit_slot: st.transit_slot.unwrap_or(0),
                commit: d.commit,
                seal: d.seal,
                beneficiary: t.cfg.beneficiary,
                dest: (dp, dq),
                arrive: d.arrive,
                faction: st.faction,
                slot_i,
                home: (hp, hq),
                anchor_present,
                slot_beneficiary: slot_ben,
                resolver,
                holding_rent_payer: st.rent_payer,
                camp_citizen,
            };
            let a = t.addrs.clone();
            let prev_home = st.prev_home;
            let cq = t.season.is_v2();
            if engine.ensure(
                WriteSpec {
                    key: key.clone(),
                    kind: "settle-transit",
                    tag: tag::SETTLE_TRANSIT,
                    class: Class::D,
                    bell: Some(d.arrive),
                    region: Some(region),
                    build: Arc::new(move |c: &BuildCtx| {
                        // §5.6: a previous-generation host of a captured
                        // Holding settles with `prev_home_holding` last
                        // (None: M1's list, unchanged).
                        vec![if cq {
                            ix2::settle_transit(&a, c.payer, &args, prev_home)
                        } else {
                            ix::settle_transit(&a, c.payer, &args)
                        }]
                    }),
                    deadline_slot: None,
                    not_before_slot: t.slot + self.jitter(t),
                    fixed_payer: None,
                },
                t.slot,
            ) {
                self.eligible.remove(&key);
            }
        }
        if delay > 0 {
            self.eligible
                .retain(|k, _| !k.starts_with("settle:") || eligible.contains(k));
        }
        Ok(())
    }

    // ------------------------------------------------------------ closes

    /// Whether a close key is left alone this pass: closed, in flight, or
    /// not due for a read yet.
    fn close_waits(&self, key: &str, t: &Tick<'_>, engine: &Engine) -> bool {
        self.closed_sent.contains(key)
            || engine.is_pending(key)
            || self.close_recheck.get(key).is_some_and(|&w| t.now < w)
    }

    /// Reads `keys` with one `getMultipleAccounts` per 100.
    async fn read_batched<P: ChainPort>(
        &mut self,
        port: &P,
        keys: &[Address],
    ) -> PortResult<Vec<Option<Account>>> {
        let mut out = Vec::with_capacity(keys.len());
        for c in keys.chunks(100) {
            self.closes_reads += 1;
            out.extend(port.accounts(c, 0).await?);
        }
        Ok(out)
    }

    /// A close that ended Dead is planned again only once its account
    /// changed (W6T-2: the w6-s7 drain re-planned each failing close
    /// ≈ 270 times). Records the account the first time it is read after
    /// the death; `true` while it is unchanged.
    fn dead_unchanged(&mut self, key: &str, a: &Option<Account>, t: &Tick<'_>) -> bool {
        let Some(seen) = self.dead_closes.get_mut(key) else {
            return false;
        };
        let fp = a.as_ref().map(|a| {
            use sha2::Digest as _;
            (a.lamports, <[u8; 32]>::from(sha2::Sha256::digest(&a.data)))
        });
        let Some(fp) = fp else {
            // Gone: nothing to close.
            self.dead_closes.remove(key);
            return false;
        };
        match seen {
            None => *seen = Some(fp),
            Some(old) if *old == fp => {}
            Some(_) => {
                self.dead_closes.remove(key);
                return false;
            }
        }
        self.close_recheck
            .insert(key.to_string(), t.now + BELL_SECS);
        true
    }

    /// CloseArrivalSlot, CloseArrivalDay and CloseClashInputs (every 4th
    /// slot). W6T-2 (cause A of w6-s7 criterion 3): the accounts are read
    /// with one `getMultipleAccounts` per 100, and a key inside its grace
    /// is not read again before the grace ends (a settled slot: its claim
    /// grace; resolved and settled inputs: `resolved_ts +
    /// clash_close_grace`; anything else one bell later). Before, every
    /// open ClashInputs was read with its own RPC every 4th slot; with a
    /// 1,008-bell grace none closes in the season and the reads reached
    /// ≈ 15,000 (1.4 s) a closes tick.
    async fn closes<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
    ) -> PortResult<()> {
        if !t.slot.is_multiple_of(4) {
            return Ok(());
        }
        // Slots.
        type SlotKey = (i16, i16, u32, u8, u8);
        let slots: Vec<SlotKey> = self.index.slots.keys().copied().collect();
        let mut want: Vec<(SlotKey, String, i64)> = vec![];
        for sk in slots {
            let key = format!("close:slot:{},{}:{}:{}:{}", sk.0, sk.1, sk.2, sk.3, sk.4);
            if self.close_waits(&key, t, engine) {
                continue;
            }
            let region = ix::region_of(sk.0 as i32, sk.1 as i32);
            let Some(an) = self.anchor(t, port, beacon, sk.2, region).await? else {
                continue;
            };
            let grace_end = t.clock.reveal_close(sk.2, an.a) + CLAIM_GRACE_BELLS * BELL_SECS;
            want.push((sk, key, grace_end));
        }
        let addrs: Vec<Address> = want
            .iter()
            .map(|(sk, _, _)| {
                t.addrs
                    .arrival_slot(sk.0 as i32, sk.1 as i32, sk.2, sk.3, sk.4)
            })
            .collect();
        let got = self.read_batched(port, &addrs).await?;
        for ((sk, key, grace_end), a) in want.into_iter().zip(got) {
            if self.dead_unchanged(&key, &a, t) {
                continue;
            }
            let Some(sl) = a
                .as_ref()
                .filter(|a| a.owner == t.addrs.program)
                .and_then(|a| ArrivalSlot::decode(&a.data).ok())
            else {
                self.closed_sent.insert(key);
                continue;
            };
            if sl.flags & 1 == 0 {
                self.close_recheck.insert(key, t.now + BELL_SECS);
                continue;
            }
            if sl.claimed == 0 && t.now < grace_end {
                self.close_recheck.insert(key, grace_end);
                continue;
            }
            let region = ix::region_of(sk.0 as i32, sk.1 as i32);
            let a = t.addrs.clone();
            let rent_to = sl.rent_to;
            engine.ensure(
                WriteSpec {
                    key,
                    kind: "close",
                    tag: tag::CLOSE_ARRIVAL_SLOT,
                    class: Class::N,
                    bell: Some(sk.2),
                    region: Some(region),
                    build: Arc::new(move |c: &BuildCtx| {
                        vec![ix::close_arrival_slot(
                            &a, c.payer, sk.0, sk.1, sk.2, sk.3, sk.4, rent_to, true,
                        )]
                    }),
                    deadline_slot: None,
                    not_before_slot: t.slot + self.jitter(t),
                    fixed_payer: None,
                },
                t.slot,
            );
        }
        // ArrivalDays (read once their province resolved past the day).
        let days: Vec<(i16, i16, u32)> = self.index.days.iter().copied().collect();
        let mut want: Vec<((i16, i16, u32), String)> = vec![];
        for dk in days {
            let key = format!("close:day:{},{}:{}", dk.0, dk.1, dk.2);
            if self.close_waits(&key, t, engine) {
                continue;
            }
            let Some(ps) = self.provinces.get(&(dk.0, dk.1)) else {
                continue;
            };
            if ps.rn < abi::BELLS_PER_DAY * (dk.2 + 1) {
                continue;
            }
            want.push((dk, key));
        }
        let addrs: Vec<Address> = want
            .iter()
            .map(|(dk, _)| t.addrs.arrival_day(dk.0 as i32, dk.1 as i32, dk.2))
            .collect();
        let got = self.read_batched(port, &addrs).await?;
        for ((dk, key), a) in want.into_iter().zip(got) {
            if self.dead_unchanged(&key, &a, t) {
                continue;
            }
            let Some(ad) = a
                .as_ref()
                .filter(|a| a.owner == t.addrs.program)
                .and_then(|a| ArrivalDay::decode(&a.data).ok())
            else {
                self.closed_sent.insert(key);
                continue;
            };
            let a = t.addrs.clone();
            let rent_to = ad.rent_to;
            engine.ensure(
                WriteSpec {
                    key,
                    kind: "close",
                    tag: tag::CLOSE_ARRIVAL_DAY,
                    class: Class::N,
                    bell: None,
                    region: None,
                    build: Arc::new(move |c: &BuildCtx| {
                        vec![ix::close_arrival_day(
                            &a, c.payer, dk.0, dk.1, dk.2, rent_to,
                        )]
                    }),
                    deadline_slot: None,
                    not_before_slot: t.slot + self.jitter(t),
                    fixed_payer: None,
                },
                t.slot,
            );
        }
        // ClashInputs.
        let grace = t.season.clash_close_grace as i64 * BELL_SECS;
        let inputs: Vec<(i16, i16, u32)> = self
            .index
            .inputs
            .iter()
            .copied()
            .filter(|ik| {
                let key = format!("close:inputs:{},{}:{}", ik.0, ik.1, ik.2);
                !self.close_waits(&key, t, engine)
            })
            .collect();
        let addrs: Vec<Address> = inputs
            .iter()
            .map(|ik| t.addrs.clash_inputs(ik.0 as i32, ik.1 as i32, ik.2))
            .collect();
        let got = self.read_batched(port, &addrs).await?;
        for (ik, acct) in inputs.into_iter().zip(got) {
            let key = format!("close:inputs:{},{}:{}", ik.0, ik.1, ik.2);
            if self.dead_unchanged(&key, &acct, t) {
                continue;
            }
            let Some(ci) = acct
                .as_ref()
                .filter(|a| a.owner == t.addrs.program)
                .and_then(|a| ClashInputs::decode(&a.data).ok())
            else {
                self.closed_sent.insert(key);
                continue;
            };
            let all =
                (0..24).all(|k| ci.arrivals[k].present != 1 || ci.settled_mask & (1 << k) != 0);
            let grace_end = t.clock.genesis_ts + ci.resolved_ts as i64 + grace;
            if !ci.resolved() || !all || t.now < grace_end {
                let w = if ci.resolved() && all {
                    grace_end
                } else {
                    t.now + BELL_SECS
                };
                self.close_recheck.insert(key, w);
                continue;
            }
            let a = t.addrs.clone();
            let rent_to = ci.rent_to;
            engine.ensure(
                WriteSpec {
                    key,
                    kind: "close",
                    tag: tag::CLOSE_CLASH_INPUTS,
                    class: Class::N,
                    bell: Some(ik.2),
                    region: None,
                    build: Arc::new(move |c: &BuildCtx| {
                        vec![ix::close_clash_inputs(
                            &a, c.payer, ik.0, ik.1, ik.2, rent_to,
                        )]
                    }),
                    deadline_slot: None,
                    not_before_slot: t.slot + self.jitter(t),
                    fixed_payer: None,
                },
                t.slot,
            );
        }
        // Keys closed or gone need no recheck time (now and then).
        if t.slot.is_multiple_of(512) {
            self.close_recheck
                .retain(|k, _| !self.closed_sent.contains(k));
        }
        Ok(())
    }

    // ------------------------------------------------------------ claims

    async fn claims<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        beacon: &BTreeMap<(u32, u8), AnchorInfo>,
    ) -> PortResult<()> {
        let Some(keeper) = t.cfg.claim_key else {
            return Ok(());
        };
        for (p, q, b, f, i) in std::mem::take(&mut self.unclaim) {
            self.claimed.remove(&t.addrs.arrival_slot(p, q, b, f, i));
        }
        if t.cfg.beneficiary != keeper || !t.slot.is_multiple_of(4) {
            return Ok(());
        }
        let mine: Vec<(i16, i16, u32, u8, u8)> = self
            .index
            .slots
            .iter()
            .filter(|(_, r)| r.beneficiary == keeper)
            .map(|(k, _)| *k)
            .collect();
        let mut by_day: BTreeMap<u32, Vec<ix::ClaimSlot>> = BTreeMap::new();
        for sk in mine {
            let addr = t
                .addrs
                .arrival_slot(sk.0 as i32, sk.1 as i32, sk.2, sk.3, sk.4);
            if self.claimed.contains(&addr) {
                continue;
            }
            let region = ix::region_of(sk.0 as i32, sk.1 as i32);
            let Some(an) = self.anchor(t, port, beacon, sk.2, region).await? else {
                continue;
            };
            let Some(an_slot) = an.slot else { continue };
            let grace_end = t.clock.reveal_close(sk.2, an.a) + CLAIM_GRACE_BELLS * BELL_SECS;
            if t.now >= grace_end {
                continue;
            }
            let got = port.accounts(&[addr], 0).await?;
            let Some(sl) = got[0]
                .as_ref()
                .filter(|a| a.owner == t.addrs.program)
                .and_then(|a| ArrivalSlot::decode(&a.data).ok())
            else {
                continue;
            };
            // Late, unclaimed, a refund, inside the grace: the rule the
            // stack's `defence-pool` hold aims at too (W6-C).
            if sl.beneficiary != keeper
                || fclient::play::open_claim(&sl, an_slot, an.a, t.season, t.now).is_none()
            {
                continue;
            }
            let day = t.clock.bell_at(t.now).unwrap_or(0) / abi::BELLS_PER_DAY;
            by_day.entry(day).or_default().push(ix::ClaimSlot {
                p: sk.0 as i32,
                q: sk.1 as i32,
                bell: sk.2,
                faction: sk.3,
                i: sk.4,
            });
        }
        for (day, v) in by_day {
            for chunk in v.chunks(6) {
                let chunk = chunk.to_vec();
                let key = format!(
                    "claim:{day}:{}",
                    chunk
                        .iter()
                        .map(|c| format!("{},{},{},{},{}", c.p, c.q, c.bell, c.faction, c.i))
                        .collect::<Vec<_>>()
                        .join(";")
                );
                let a = t.addrs.clone();
                for c in &chunk {
                    self.claimed
                        .insert(t.addrs.arrival_slot(c.p, c.q, c.bell, c.faction, c.i));
                }
                engine.ensure(
                    WriteSpec {
                        key,
                        kind: "claim",
                        tag: tag::CLAIM_DEFENCE,
                        class: Class::D,
                        bell: None,
                        region: None,
                        build: Arc::new(move |_: &BuildCtx| {
                            vec![ix::claim_defence(&a, keeper, day, &chunk)]
                        }),
                        deadline_slot: None,
                        not_before_slot: t.slot + self.jitter(t),
                        fixed_payer: Some(keeper),
                    },
                    t.slot,
                );
            }
        }
        Ok(())
    }

    /// What holds each lagging province (`/v1/nudge`'s `blocking`): its
    /// lag, play writes in flight on it, departures from it waiting for
    /// its resolve.
    pub fn blocking(&self, t: &Tick<'_>, engine: &Engine) -> BTreeMap<String, Vec<Value>> {
        let now_bell = t.clock.bell_at(t.now).unwrap_or(0);
        let pending = engine.pending_keys();
        let mut out = BTreeMap::new();
        for (pq, s) in &self.provinces {
            if s.rn + 1 >= now_bell {
                continue;
            }
            let pk = format!("{},{}", pq.0, pq.1);
            let mut v = vec![
                json!({"kind": "lag", "key": format!("resolved_next {} < bell {}", s.rn, now_bell.saturating_sub(1))}),
            ];
            for k in pending
                .iter()
                .filter(|k| k.contains(&format!(":{pk}:")) || k.ends_with(&format!(":{pk}")))
            {
                v.push(json!({"kind": "write", "key": k}));
            }
            for (k, d) in &self.index.departs {
                if d.origin == *pq && !self.index.departure_settled.contains(k) {
                    v.push(json!({"kind": "departure", "key": rkey(*k)}));
                }
            }
            out.insert(pk, v);
        }
        out
    }

    /// Status JSON of the play duties.
    pub fn status(&self) -> Value {
        let s = &self.stats;
        json!({
            "feed": self.index.feed.status(),
            "transits": self.index.departs.len(),
            "settled": self.index.settled.len(),
            "opened": s.opened, "bad_seals": s.bad_seals,
            "reveals_sent": s.reveals_sent, "reveals_landed": s.reveals_landed,
            "reveals_refused": s.reveals_refused, "slot_moved": s.slot_moved,
            "reveals_missed": s.reveals_missed,
            "departures_settled": s.departures_settled, "gathers": s.gathers,
            "resolves": s.resolves, "skips": s.skips, "skipped_bells": s.skipped_bells,
            "stale_cancelled": s.stale_cancelled,
            "fast_forwards": s.fast_forwards, "rested_bells": s.rested_bells,
            "resting": self.provinces.values().filter(|p| p.rest_to > p.rn).count(),
            "not_quiet": s.not_quiet, "settles": s.settles, "closes": s.closes,
            "claims": s.claims, "returns": s.returns,
            "provinces_tracked": self.provinces.len(),
            "findings": self.findings.len(),
            "nudges_capped": self.nudges_capped,
            "nudges_recent": self.nudge_log.iter().map(|(p, q, b)| json!([p, q, b])).collect::<Vec<_>>(),
        })
    }
}

fn parse_pq(s: &str) -> Option<(i16, i16)> {
    let (p, q) = s.split_once(',')?;
    Some((p.parse().ok()?, q.parse().ok()?))
}

/// keeper-stall2: whether pending write `key` of Province `pk` (`"P,Q"`)
/// can no longer do anything at the Province's `resolved_next` `rn`
/// (which never goes back): a skip `skip:P,Q:b0:n` from `b0 < rn` (the
/// program takes a SkipQuiet only at `b0 == resolved_next`: `OutOfOrder`,
/// and with it fails every other of a `skip:P,Q:P,Q:b0:n`), or a
/// fast-forward `ff:P,Q:b0:to` with `to <= rn` (`AlreadyDone`; one with
/// `to > rn` still moves the Province and is kept).
fn stale_progress_key(key: &str, pk: &str, rn: u32) -> bool {
    let f: Vec<&str> = key.split(':').collect();
    let [kind, pks @ .., b0, last] = &f[..] else {
        return false;
    };
    if !pks.contains(&pk) {
        return false;
    }
    match *kind {
        "skip" => b0.parse::<u32>().is_ok_and(|b0| b0 < rn),
        "ff" => last.parse::<u32>().is_ok_and(|to| to <= rn),
        _ => false,
    }
}

#[cfg(test)]
mod review_tests {
    use super::*;
    use fclient::abi::layout as l;

    fn holding(state: u8, gen: u8, transit: Option<(u64, u32, u8)>) -> Account {
        let mut d = vec![0u8; fclient::abi::size::HOLDING];
        d[..8].copy_from_slice(fclient::abi::magic::HOLDING);
        d[l::holding::STATE] = state;
        d[l::holding::GEN] = gen;
        if let Some((host, arrive, st)) = transit {
            let o = l::holding::TRANSIT;
            d[o + l::transit::STATE] = st;
            d[o + l::transit::HOST_ID..o + l::transit::HOST_ID + 8]
                .copy_from_slice(&host.to_le_bytes());
            d[o + l::transit::ARRIVE_BELL..o + l::transit::ARRIVE_BELL + 4]
                .copy_from_slice(&arrive.to_le_bytes());
        }
        Account {
            lamports: 1,
            data: d,
            owner: Address::new_from_array([7; 32]),
            executable: false,
        }
    }

    /// The gather waits only where the program answers
    /// `DepartureUnsettled` (wave-4 review, W4-C major): a freed or
    /// already-settled transit, a re-founded or released Holding, or none
    /// at all, gather as not present.
    #[test]
    fn gather_waits_only_on_a_departed_transit() {
        let program = Address::new_from_array([7; 32]);
        let host = fclient::addr::host_id(3, 0, 1, 2, 5).unwrap();
        let b = 40;
        let w = |a: Option<&Account>| departure_unsettled(a, &program, host, b);
        assert!(
            w(Some(&holding(2, 2, Some((host, b, 1))))),
            "departed: wait"
        );
        assert!(
            !w(Some(&holding(2, 2, Some((host, b, 2))))),
            "settled at origin"
        );
        assert!(!w(Some(&holding(2, 2, None))), "freed (settled elsewhere)");
        assert!(!w(Some(&holding(2, 3, Some((host, b, 1))))), "re-founded");
        assert!(!w(Some(&holding(3, 2, Some((host, b, 1))))), "released");
        assert!(
            !w(Some(&holding(2, 2, Some((host, b + 1, 1))))),
            "another bell"
        );
        assert!(!w(None), "absent");
    }

    fn prov(rn: u32) -> ProvState {
        ProvState {
            region: 0,
            rn,
            read_slot: 1,
            pending_bells: BTreeSet::new(),
            settle_bells: BTreeSet::new(),
            active: true,
            leaves: vec![],
            leave_ops: vec![],
            last_digest: [0; 32],
            contested: false,
            rest_to: 0,
        }
    }

    fn depart(host: u64, origin: (i16, i16), depart_bell: u32, arrive: u32) -> DepartRec {
        DepartRec {
            host,
            origin,
            origin_tile: 0,
            depart_bell,
            arrive,
            dep_mass: 1,
            tip: 0,
            seal_root: [0; 32],
            commit: [0; 32],
            seal: [0; 165],
            slot: 1,
        }
    }

    /// W6-C (W5-B F4): a province with pending work is skipped in one
    /// transaction once the run of closed quiet bells covers the bell the
    /// work waits for, not bell by bell as each closes; an idle one waits
    /// for a whole batch; the season's end flushes.
    #[test]
    fn skips_wait_for_the_target_bell() {
        let mut d = PlayDuty::default();
        let pq = (1, 0);
        let end = 1_000;
        // Idle: only a whole batch (or the end) goes.
        let s = prov(100);
        assert_eq!(d.skip_target(pq, &s), None);
        assert!(!d.skip_now(end, pq, &s, 100, 23));
        assert!(d.skip_now(end, pq, &s, 100, 24));
        assert!(d.skip_now(110, pq, &s, 100, 10), "reaches the end");
        // A resident change pending at bell 110 rides a whole batch
        // (W6T-2; before: a skip through its bell, and before W6-C a skip
        // per bell).
        let mut s = prov(100);
        s.pending_bells.insert(110);
        assert_eq!(d.skip_target(pq, &s), None);
        assert!(!d.skip_now(end, pq, &s, 100, 11));
        assert!(d.skip_now(end, pq, &s, 100, 24));
        // A Leave entry's bell likewise.
        let mut s = prov(100);
        s.leaves.push((3, 9, 104));
        assert_eq!(d.skip_target(pq, &s), Some(104));
        // A departure from here to settle: its departure bell; once
        // resolved past it (settlement can go), nothing.
        d.index.departs.insert((7, 105), depart(7, pq, 105, 112));
        // Revealed at (5, 5) (a march never revealed is judged at its
        // origin, below).
        d.index.slots.insert(
            (5, 5, 112, 0, 0),
            crate::playindex::RevealRec {
                dest: (5, 5),
                arrive: 112,
                faction: 0,
                i: 0,
                host: 7,
                displaced: None,
                beneficiary: Address::new_from_array([0; 32]),
                slot: 1,
                created_day: false,
            },
        );
        assert_eq!(d.skip_target((5, 5), &prov(100)), Some(111));
        let s = prov(100);
        assert_eq!(d.skip_target(pq, &s), Some(105));
        assert_eq!(d.skip_target(pq, &prov(106)), None);
        d.index.departure_settled.insert((7, 105));
        assert_eq!(d.skip_target(pq, &s), None);
        // An arrival here ahead: the bell before it, so the arrival bell is
        // next when its window closes; with the province already at the
        // arrival bell (left clear: nothing revealed), that bell.
        let dest = (2, 0);
        d.index.departs.insert((8, 105), depart(8, dest, 105, 120));
        d.index.departure_settled.insert((8, 105));
        d.transits.insert((8, 105), TransitState::default());
        // The destination is unknown to this keeper: no target (W6T-2;
        // it targeted the origin before) ...
        assert_eq!(d.skip_target(dest, &prov(100)), None);
        // ... until the seal is judged bad: settled against its origin.
        d.transits.get_mut(&(8, 105)).unwrap().opened = Some(Opened {
            code: abi::seal_code::FO_FAILED,
            plain: None,
            salt: None,
        });
        assert_eq!(d.skip_target(dest, &prov(100)), Some(119));
        assert_eq!(d.skip_target(dest, &prov(120)), Some(120));
        assert_eq!(d.skip_target(dest, &prov(121)), None);
        // A nudge: at once.
        d.nudged.insert(pq, 130);
        assert_eq!(d.skip_target(pq, &prov(100)), Some(100));
        assert!(d.skip_now(end, pq, &prov(100), 100, 1));
    }

    /// integ-W6t review (§13.4 A1 as amended): every nudge taken is listed
    /// in the status for the stack report, the last two days' only.
    #[test]
    fn nudges_taken_are_published_for_two_days() {
        let mut d = PlayDuty::default();
        d.log_nudge((1, -2), 10);
        d.log_nudge((3, 4), 200);
        assert_eq!(
            d.status()["nudges_recent"],
            json!([[1, -2, 10], [3, 4, 200]])
        );
        d.log_nudge((3, 4), 10 + NUDGE_LOG_BELLS + 1);
        assert_eq!(
            d.status()["nudges_recent"],
            json!([[3, 4, 200], [3, 4, 10 + NUDGE_LOG_BELLS + 1]])
        );
    }

    /// fix-gw-highs (audit H-2): a taken nudge never names a bell past
    /// now + 1, never wipes the status log, and expires
    /// `NUDGE_TTL_BELLS` after it was taken; a nudge again refreshes it.
    #[test]
    fn nudges_are_clamped_to_the_next_bell_and_expire() {
        let mut d = PlayDuty::default();
        d.log_nudge((1, -2), 90);
        let mut shared = Shared::default();
        shared
            .nudges
            .push(json!({"province": [3, -2], "bell": 4_294_967_295u64}));
        shared
            .nudges
            .push(json!({"province": [40_000, 1], "bell": 100}));
        d.take_shared_at(&mut shared, None, Some(100));
        assert_eq!(d.nudged.get(&(3, -2)), Some(&101), "clamped to now + 1");
        assert_eq!(d.nudged.len(), 1, "a province outside i16 is not one");
        assert_eq!(
            d.status()["nudges_recent"],
            json!([[1, -2, 90], [3, -2, 101]]),
            "the log keeps the last two days"
        );
        let ttl = crate::api_guard::NUDGE_TTL_BELLS;
        d.expire_nudges(Some(100 + ttl));
        assert!(d.nudged.contains_key(&(3, -2)));
        // Asked again at bell 110: held from there.
        shared
            .nudges
            .push(json!({"province": [3, -2], "bell": 110}));
        d.take_shared_at(&mut shared, None, Some(110));
        d.expire_nudges(Some(101 + ttl));
        assert!(
            d.nudged.contains_key(&(3, -2)),
            "refreshed by the second nudge"
        );
        d.expire_nudges(Some(111 + ttl));
        assert!(d.nudged.is_empty(), "expired");
        assert!(d.nudge_taken.is_empty());
        // At most NUDGE_PER_BELL_MAX provinces newly nudged a bell.
        let max = crate::api_guard::NUDGE_PER_BELL_MAX;
        for i in 0..(max + 10) {
            shared
                .nudges
                .push(json!({"province": [i as i64, 0], "bell": 200}));
        }
        d.take_shared_at(&mut shared, None, Some(200));
        assert_eq!(d.nudged.len(), max);
        assert_eq!(d.nudges_capped, 10);
        assert_eq!(d.status()["nudges_capped"], 10);
        // verify-pr166: the cap is full, but a province with residents is
        // still caught up on its player's request (an attacker filling the
        // cap with empty provinces no longer drops it).
        let prov = |active: bool| ProvState {
            region: 0,
            rn: 0,
            read_slot: 0,
            pending_bells: BTreeSet::new(),
            settle_bells: BTreeSet::new(),
            active,
            leaves: vec![],
            leave_ops: vec![],
            last_digest: [0; 32],
            contested: false,
            rest_to: 0,
        };
        d.provinces.insert((-5, 7), prov(true));
        d.provinces.insert((-6, 7), prov(false));
        shared
            .nudges
            .push(json!({"province": [-5, 7], "bell": 200}));
        shared
            .nudges
            .push(json!({"province": [-6, 7], "bell": 200}));
        d.take_shared_at(&mut shared, None, Some(200));
        assert!(d.nudged.contains_key(&(-5, 7)), "inhabited: never capped");
        assert!(!d.nudged.contains_key(&(-6, 7)), "empty: capped");
        assert_eq!(d.nudges_capped, 11);
    }

    /// The admission the API reads: live DEPARTs' seal roots (not the
    /// settled ones), the known provinces, the bell; rebuilt on a change.
    #[test]
    fn admission_lists_live_departures_and_known_provinces() {
        let mut d = PlayDuty::default();
        let dep = |host: u64, root: u8| DepartRec {
            host,
            origin: (2, 0),
            origin_tile: 5,
            depart_bell: 7,
            arrive: 9,
            dep_mass: 10,
            tip: 0,
            seal_root: [root; 32],
            commit: [0; 32],
            seal: [0; 165],
            slot: 1,
        };
        d.index.departs.insert((1, 7), dep(1, 0xa1));
        d.index.departs.insert((2, 7), dep(2, 0xa2));
        d.index.settled.insert((2, 7), (0, 0, 5));
        d.index.provinces.insert((2, 0));
        let mut shared = Shared::default();
        d.publish_admission(Some(12), &mut shared);
        let a = shared.admission.clone().unwrap();
        assert_eq!(a.now_bell, Some(12));
        assert_eq!(a.seals.get(&[0xa1; 32]), Some(&(1, 9)));
        assert!(!a.seals.contains_key(&[0xa2; 32]), "settled: no reveal");
        assert!(a.provinces.contains(&(2, 0)));
        d.index.departs.insert((3, 7), dep(3, 0xa3));
        d.publish_admission(Some(13), &mut shared);
        assert!(shared.admission.unwrap().seals.contains_key(&[0xa3; 32]));
    }

    #[test]
    fn reveal_refusals_are_final_but_these() {
        for c in [
            abi::err::SLOT_MOVED,
            abi::err::NO_ANCHOR,
            abi::err::TOO_EARLY,
            abi::err::NEED_ARRIVAL_DAY,
            // A wallet that cannot pay: the program's answer, and the System
            // program's.
            abi::err::INSUFFICIENT,
            1,
        ] {
            assert!(reveal_transient(c));
        }
        // Path 32, ArrivalBell 31, Shielded 37 (§5.4).
        for c in [
            31u32,
            32,
            37,
            abi::err::WINDOW_CLOSED,
            abi::err::LATCH_CLOSED,
        ] {
            assert!(!reveal_transient(c), "{c}");
        }
    }
}

/// W6T-2 (w6-s7 triage, U2): the play duties' reads, the end of the
/// season, dead closes, the backup delay and the skip batches. Each test
/// runs the duty through [`PlayDuty::plan`] over a fake chain.
#[cfg(test)]
mod w6t_tests {
    use super::*;
    use crate::config::KeeperConfig;
    use crate::engine::{EngineParams, StepReport};
    use crate::pools::Payers;
    use crate::testkit::{self, FakeDrand, FakePort};
    use base64::Engine as _;
    use fclient::addr::Addresses;
    use fclient::budgets::Budgets;
    use fclient::clock::SeasonClock;
    use fclient::decode::Season;

    const G: i64 = 1_800_000_000;

    fn program() -> Address {
        Address::new_from_array([0x5F; 32])
    }

    struct Env {
        port: FakePort,
        drand: FakeDrand,
        season: Season,
        addrs: Addresses,
        cfg: KeeperConfig,
        engine: Engine,
        rounds: Rounds,
        seeds: SeedFinder,
        shared: Shared,
        beacon: BTreeMap<(u32, u8), AnchorInfo>,
    }

    fn env(roles: &[&str], end_bell: u32) -> Env {
        let drand = FakeDrand::new();
        let season = testkit::season(G, end_bell, &drand.key.info());
        let mut cfg = KeeperConfig::new(program(), 7, Address::new_from_array([0xBE; 32]));
        cfg.roles = roles.iter().map(|r| r.to_string()).collect();
        let budgets =
            Budgets::from_json(&serde_json::from_str(crate::CANONICAL_BUDGETS).unwrap()).unwrap();
        Env {
            port: FakePort::default(),
            rounds: Rounds::new(drand.key.pk96),
            drand,
            season,
            addrs: Addresses::new(program(), 7),
            cfg,
            engine: Engine::new(budgets, EngineParams::default()),
            seeds: SeedFinder::default(),
            shared: Shared::default(),
            beacon: BTreeMap::new(),
        }
    }

    impl Env {
        async fn try_plan(
            &mut self,
            d: &mut PlayDuty,
            slot: u64,
            now: i64,
            journal: Option<&Journal>,
            opened: &[(i32, i32)],
        ) -> PortResult<()> {
            self.port.set_clock(slot, now);
            // drand publishes by the same clock (a round at its time).
            self.drand
                .now
                .store(now, std::sync::atomic::Ordering::SeqCst);
            let t = Tick {
                slot,
                now,
                season: &self.season,
                clock: SeasonClock::from_season(&self.season),
                addrs: &self.addrs,
                cfg: &self.cfg,
            };
            d.plan(
                &t,
                &self.port,
                &self.drand,
                &mut self.rounds,
                &mut self.engine,
                &self.beacon,
                &mut self.seeds,
                &mut self.shared,
                journal,
                opened,
            )
            .await
        }
        async fn plan(
            &mut self,
            d: &mut PlayDuty,
            slot: u64,
            now: i64,
            journal: Option<&Journal>,
            opened: &[(i32, i32)],
        ) {
            self.try_plan(d, slot, now, journal, opened).await.unwrap();
        }
        fn anchor(&mut self, bell: u32, region: u8) {
            self.beacon.insert(
                (bell, region),
                AnchorInfo {
                    a: G + (bell as i64 + 1) * BELL_SECS + 5,
                    slot: 1,
                    round: 1,
                    rent_to: Address::new_from_array([1; 32]),
                    cache: None,
                    archived: false,
                },
            );
        }
    }

    fn depart(host: u64, origin: (i16, i16), tile: u8, dep: u32, arrive: u32) -> DepartRec {
        DepartRec {
            host,
            origin,
            origin_tile: tile,
            depart_bell: dep,
            arrive,
            dep_mass: 10,
            tip: 0,
            seal_root: [0; 32],
            commit: [0; 32],
            seal: [0; 165],
            slot: 1,
        }
    }

    /// A march that stays in its origin tile (no path step): the plaintext,
    /// salt and ct_hash, and the seal root they open.
    fn march(host: u64, arrive: u32, dest: (i16, i16), tile: u8) -> ([u8; 37], [u8; 32], [u8; 32]) {
        let p = seal::Plain {
            version: 1,
            host_id: host,
            arrive_bell: arrive,
            dest_p: dest.0,
            dest_q: dest.1,
            dest_tile: tile,
            stance: 1,
            ..Default::default()
        };
        (seal::pack(&p), [host as u8; 32], [7; 32])
    }

    fn owner_item(holding: Address, m: &([u8; 37], [u8; 32], [u8; 32])) -> Value {
        let b = base64::engine::general_purpose::STANDARD;
        json!({
            "holding": holding.to_string(), "transit_slot": 0,
            "plain_b64": b.encode(m.0), "salt_b64": b.encode(m.1), "ct_hash_b64": b.encode(m.2),
        })
    }

    /// Cause A (w6-s7 criterion 3): every 4th slot the closes duty read
    /// each open ClashInputs (and each ArrivalSlot) with its own RPC; with
    /// a 1,008-bell close grace none closes in the season, the list only
    /// grows (≈ 15,000 reads, 1.4 s a closes tick at the end of w6-s7).
    /// Now: one getMultipleAccounts per 100, and a key inside its grace is
    /// not read again before the grace ends.
    #[tokio::test]
    async fn closes_do_not_reread_inputs_inside_grace() {
        let mut e = env(&["close"], 1_008);
        let mut d = PlayDuty::default();
        let bell = 100u32;
        let mut n_inputs = 0;
        'outer: for p in -40i16..40 {
            for q in -40i16..40 {
                if n_inputs == 5_000 {
                    break 'outer;
                }
                d.index.inputs.insert((p, q, bell));
                e.port.put(
                    e.addrs.clash_inputs(p as i32, q as i32, bell),
                    testkit::acct(program(), testkit::clash_inputs(60_600)),
                );
                n_inputs += 1;
            }
        }
        // 1,000 ArrivalSlots settled, inside their claim grace.
        for i in 0..1_000u32 {
            let (p, q) = ((i % 40) as i16 - 20, (i / 40) as i16 - 20);
            let sk = (p, q, bell, 0u8, 0u8);
            let host = 1_000 + i as u64;
            d.index.slots.insert(
                sk,
                crate::playindex::RevealRec {
                    dest: (p, q),
                    arrive: bell,
                    faction: 0,
                    i: 0,
                    host,
                    displaced: None,
                    beneficiary: Address::new_from_array([0; 32]),
                    slot: 1,
                    created_day: false,
                },
            );
            e.anchor(bell, ix::region_of(p as i32, q as i32));
            e.port.put(
                e.addrs.arrival_slot(p as i32, q as i32, bell, 0, 0),
                testkit::acct(program(), testkit::arrival_slot(host, true)),
            );
        }
        let now0 = G + 102 * BELL_SECS;
        let mut per_pass = vec![];
        for k in 1..=10u64 {
            e.port.take_calls();
            e.plan(&mut d, 4 * k, now0 + 32 * k as i64, None, &[]).await;
            let calls = e.port.take_calls();
            assert!(
                calls.iter().all(|c| c.len() <= 100),
                "pass {k}: a read of more than 100 keys"
            );
            per_pass.push(calls.len());
        }
        assert_eq!(e.engine.pending_len(), 0, "nothing is closable yet");
        assert!(
            per_pass[0] <= 60,
            "the first pass reads in batches of 100: {per_pass:?}"
        );
        assert!(
            per_pass[1..].iter().all(|&n| n <= 2),
            "inside the grace nothing is read again: {per_pass:?}"
        );
    }

    /// End of season (w6-s7 failure 1, U2): an arrival at or after
    /// `end_bell` can never be anchored, revealed or settled (the program's
    /// Reveal refuses `WrongStatus` once Ended; 27 failed Reveals in w6-s7).
    /// The keeper does not send them; an arrival before the end still goes.
    #[tokio::test]
    async fn reveals_skip_arrivals_at_or_after_end_bell() {
        let end = 300u32;
        let mut e = env(&["reveal"], end);
        let mut d = PlayDuty::default();
        let origin = (2i16, 0i16);
        let mut keys = vec![];
        for (site, arrive) in [(1u8, end - 1), (2, end), (3, end + 2)] {
            let host = fclient::addr::host_id(2, 0, site, 1, 5).unwrap();
            let m = march(host, arrive, origin, 5);
            let root = seal::seal_root(&seal::commit(&m.0, &m.1), &m.2);
            let dep = arrive - 3;
            d.index
                .departs
                .insert((host, dep), depart(host, origin, 5, dep, arrive));
            let h = e.addrs.holding(2, 0, site);
            e.port.put(
                h,
                testkit::acct(
                    program(),
                    testkit::holding(1, 0, (1, host, dep, arrive, root)),
                ),
            );
            e.shared
                .reveals
                .push((format!("r{site}"), owner_item(h, &m)));
            keys.push((arrive, format!("reveal:{host}:{dep}")));
            // THE anchor (a Reveal waits for it, ⑱); none can exist at or
            // after end_bell, but even one planted there must not be used.
            e.anchor(arrive, ix::region_of(origin.0 as i32, origin.1 as i32));
        }
        let now = G + end as i64 * BELL_SECS + 30;
        e.plan(&mut d, 50, now, None, &[]).await;
        for (arrive, k) in keys {
            assert_eq!(
                e.engine.is_pending(&k),
                arrive < end,
                "arrive {arrive} (end_bell {end}): {k}"
            );
        }
    }

    /// Secrecy before T(arrive) (⑱, 2026-10-31): the owner's material
    /// reaches the keeper from the arrival bell's start, ≈ 600 s before the
    /// round T(arrive) is published. A Reveal sent then lands — accepted
    /// (the program takes a Reveal with no anchor and no archive), or
    /// refused but recorded (skipPreflight) — and its instruction data, the
    /// plaintext and the salt, is public before drand publishes the round
    /// that opens the seal. No Reveal write may exist before THE anchor of
    /// the arrival (which needs T(arrive)'s signature); with it, the Reveal
    /// goes.
    #[tokio::test]
    async fn no_reveal_before_the_anchor_of_its_arrival() {
        let mut e = env(&["reveal"], 1_008);
        let mut d = PlayDuty::default();
        let origin = (2i16, 0i16);
        let arrive = 200u32;
        let host = fclient::addr::host_id(2, 0, 1, 1, 5).unwrap();
        let m = march(host, arrive, origin, 5);
        let root = seal::seal_root(&seal::commit(&m.0, &m.1), &m.2);
        let dep = arrive - 3;
        d.index
            .departs
            .insert((host, dep), depart(host, origin, 5, dep, arrive));
        let h = e.addrs.holding(2, 0, 1);
        e.port.put(
            h,
            testkit::acct(
                program(),
                testkit::holding(1, 0, (1, host, dep, arrive, root)),
            ),
        );
        e.shared.reveals.push(("r1".into(), owner_item(h, &m)));
        let key = format!("reveal:{host}:{dep}");
        // 30 s into the arrival bell, and 2 s after its end (T not yet
        // anchored): material held, nothing planned.
        for (slot, now) in [
            (50, G + arrive as i64 * BELL_SECS + 30),
            (60, G + (arrive as i64 + 1) * BELL_SECS + 2),
        ] {
            e.plan(&mut d, slot, now, None, &[]).await;
            assert!(
                !e.engine.is_pending(&key),
                "Reveal planned before THE anchor at {now}"
            );
        }
        // THE anchor lands: the Reveal goes.
        e.anchor(arrive, ix::region_of(origin.0 as i32, origin.1 as i32));
        e.plan(
            &mut d,
            70,
            G + (arrive as i64 + 1) * BELL_SECS + 8,
            None,
            &[],
        )
        .await;
        assert!(
            e.engine.is_pending(&key),
            "Reveal planned once the anchor exists"
        );
    }

    /// The material held for THE anchor outlives a restart (⑱): accepted
    /// before the anchor, the keeper restarted from its journal, the
    /// anchor lands, the Reveal goes — with no owner resend.
    #[tokio::test]
    async fn held_owner_material_survives_a_restart() {
        let mut e = env(&["reveal"], 1_008);
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let origin = (2i16, 0i16);
        let arrive = 200u32;
        let host = fclient::addr::host_id(2, 0, 1, 1, 5).unwrap();
        let m = march(host, arrive, origin, 5);
        let root = seal::seal_root(&seal::commit(&m.0, &m.1), &m.2);
        let dep = arrive - 3;
        let h = e.addrs.holding(2, 0, 1);
        e.port.put(
            h,
            testkit::acct(
                program(),
                testkit::holding(1, 0, (1, host, dep, arrive, root)),
            ),
        );
        let key = format!("reveal:{host}:{dep}");
        let mut d = PlayDuty::default();
        d.index
            .departs
            .insert((host, dep), depart(host, origin, 5, dep, arrive));
        e.shared.reveals.push(("r1".into(), owner_item(h, &m)));
        e.plan(
            &mut d,
            50,
            G + arrive as i64 * BELL_SECS + 30,
            Some(&j),
            &[],
        )
        .await;
        assert!(!e.engine.is_pending(&key), "held for THE anchor");
        assert_eq!(
            j.owner_materials().unwrap().len(),
            1,
            "journalled when accepted"
        );
        // Restart: a new duty, nothing queued by the API this time.
        let mut d = PlayDuty::default();
        d.index
            .departs
            .insert((host, dep), depart(host, origin, 5, dep, arrive));
        e.anchor(arrive, ix::region_of(origin.0 as i32, origin.1 as i32));
        e.plan(
            &mut d,
            70,
            G + (arrive as i64 + 1) * BELL_SECS + 8,
            Some(&j),
            &[],
        )
        .await;
        assert!(
            e.engine.is_pending(&key),
            "revealed from the journalled material"
        );
    }

    #[test]
    fn damaged_owner_journal_refuses_restore_without_marking_it_loaded() {
        let dir = std::env::temp_dir().join(format!(
            "keeper-owner-restore-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("journal.sqlite");
        let j = Journal::open(&path).unwrap();
        let host = fclient::addr::host_id(2, 0, 1, 1, 5).unwrap();
        let arrive = 200;
        let m = march(host, arrive, (2, 0), 5);
        let holding = Address::new_from_array([3; 32]);
        let mut row = crate::journal::OwnerRow {
            host,
            bell: arrive,
            track: "r1".into(),
            holding: holding.to_string(),
            transit_slot: 1,
            plain: vec![0],
            salt: m.1.to_vec(),
            ct_hash: m.2.to_vec(),
        };
        j.save_owner_material(&row).unwrap();
        let mut duty = PlayDuty::default();
        assert!(matches!(
            duty.load_owner_materials(Some(&j)),
            Err(PortError::Decode(_))
        ));
        assert!(!duty.owner_loaded);
        assert!(duty.owner.is_empty());
        row.plain = m.0.to_vec();
        j.save_owner_material(&row).unwrap();
        duty.load_owner_materials(Some(&j)).unwrap();
        assert!(duty.owner_loaded);
        assert_eq!(duty.owner.len(), 1);

        let sql = rusqlite::Connection::open(&path).unwrap();
        sql.execute_batch("DROP TABLE owner_material").unwrap();
        let mut restarted = PlayDuty::default();
        assert!(matches!(
            restarted.load_owner_materials(Some(&j)),
            Err(PortError::Io(_))
        ));
        assert!(!restarted.owner_loaded);
        assert!(restarted.owner.is_empty());
        drop(sql);
        drop(j);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn unreadable_plaintext_cache_refuses_decrypt_before_planning() {
        let mut e = env(&["reveal"], 1_008);
        let dir = std::env::temp_dir().join(format!(
            "keeper-plaintext-restore-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("journal.sqlite");
        let j = Journal::open(&path).unwrap();
        let sql = rusqlite::Connection::open(&path).unwrap();
        sql.execute_batch("DROP TABLE plaintexts").unwrap();
        let host = fclient::addr::host_id(2, 0, 1, 1, 5).unwrap();
        let dep = 197;
        let mut duty = PlayDuty::default();
        duty.index
            .departs
            .insert((host, dep), depart(host, (2, 0), 5, dep, 200));
        let t = Tick {
            slot: 50,
            now: G + 200 * BELL_SECS,
            season: &e.season,
            clock: SeasonClock::from_season(&e.season),
            addrs: &e.addrs,
            cfg: &e.cfg,
        };
        assert!(matches!(
            duty.decrypt(&t, &e.drand, &mut e.rounds, Some(&j)).await,
            Err(PortError::Io(_))
        ));
        assert!(duty.transits.is_empty());
        drop(sql);
        drop(j);
        std::fs::remove_dir_all(dir).unwrap();
    }

    // ------------------------------------------------------------ ⑱: no plaintext to the RPC before publication

    /// One march whose owner material the keeper holds, and what the RPC
    /// received: every sent transaction is searched for a Reveal and for
    /// the plaintext's and the salt's bytes anywhere in any instruction.
    struct Secret {
        host: u64,
        dep: u32,
        arrive: u32,
        region: u8,
        plain: [u8; 37],
        salt: [u8; 32],
        item: Value,
        payers: Payers,
    }

    const ARRIVE: u32 = 200;

    async fn secret(e: &mut Env, d: &mut PlayDuty) -> Secret {
        let origin = (2i16, 0i16);
        let host = fclient::addr::host_id(2, 0, 1, 1, 5).unwrap();
        let p = seal::Plain {
            version: 1,
            host_id: host,
            arrive_bell: ARRIVE,
            dest_p: origin.0,
            dest_q: origin.1,
            dest_tile: 5,
            stance: 1,
            ..Default::default()
        };
        let plain = seal::pack(&p);
        let salt: [u8; 32] = std::array::from_fn(|i| (i as u8).wrapping_mul(37).wrapping_add(11));
        let ct = [7u8; 32];
        let root = seal::seal_root(&seal::commit(&plain, &salt), &ct);
        let dep = ARRIVE - 3;
        d.index
            .departs
            .insert((host, dep), depart(host, origin, 5, dep, ARRIVE));
        let h = e.addrs.holding(2, 0, 1);
        e.port.put(
            h,
            testkit::acct(
                program(),
                testkit::holding(1, 0, (1, host, dep, ARRIVE, root)),
            ),
        );
        let item = owner_item(h, &(plain, salt, ct));
        e.shared.reveals.push(("r1".into(), item.clone()));
        let c = e.cfg.clone();
        let mut payers = Payers::new(&[9u8; 32], &c).unwrap();
        for a in payers.all_addresses() {
            e.port.put(
                a,
                Account {
                    lamports: 10_000_000_000,
                    data: vec![],
                    owner: fclient::addr::system_program(),
                    executable: false,
                },
            );
        }
        payers.refresh(&e.port, 0).await.unwrap();
        Secret {
            host,
            dep,
            arrive: ARRIVE,
            region: ix::region_of(origin.0 as i32, origin.1 as i32),
            plain,
            salt,
            item,
            payers,
        }
    }

    impl Env {
        /// A tick as the keeper runs it: plan (an RPC failure ends the
        /// plan, as `tick` does) and send whatever the engine holds.
        async fn tick_send(
            &mut self,
            d: &mut PlayDuty,
            s: &mut Secret,
            slot: u64,
            now: i64,
            j: Option<&Journal>,
        ) -> PortResult<()> {
            let r = self.try_plan(d, slot, now, j, &[]).await;
            let mut rep = StepReport::default();
            self.engine
                .send(&self.port, &mut s.payers, None, slot, &mut rep)
                .await;
            r
        }
        /// Sent transactions carrying a Reveal, or the plaintext or the
        /// salt anywhere in their instructions.
        fn leaks(&self, s: &Secret) -> usize {
            let has = |d: &[u8], n: &[u8]| d.len() >= n.len() && d.windows(n.len()).any(|w| w == n);
            self.port
                .sent
                .lock()
                .unwrap()
                .iter()
                .filter(|t| {
                    t.message.instructions.iter().any(|c| {
                        let prog = t.message.account_keys[c.program_id_index as usize];
                        (prog == self.addrs.program && c.data.first() == Some(&tag::REVEAL))
                            || has(&c.data, &s.plain)
                            || has(&c.data, &s.salt)
                    })
                })
                .count()
        }
        /// A BellAnchor at the canonical address, as an RPC returns it.
        fn chain_anchor(&self, s: &Secret, season: u64, bell: u32, region: u8, owner: Address) {
            let a = G + (s.arrive as i64 + 1) * BELL_SECS + 5;
            let round = SeasonClock::from_season(&self.season).tlock_round(bell);
            self.port.put(
                self.addrs.anchor(s.arrive, s.region),
                testkit::acct(owner, testkit::bell_anchor(season, bell, region, a, round)),
            );
        }
    }

    /// The tick times: the arrival bell's start + 30 s, its last second,
    /// just after its end (T(arrive) published), and on through the window.
    fn times() -> Vec<(u64, i64)> {
        let start = G + ARRIVE as i64 * BELL_SECS;
        [30, 300, 599, 600, 602, 610, 660, 900, 1_150]
            .iter()
            .enumerate()
            .map(|(i, dt)| (100 + 4 * i as u64, start + dt))
            .collect()
    }

    fn after_t() -> (u64, i64) {
        (500, G + (ARRIVE as i64 + 1) * BELL_SECS + 20)
    }

    #[tokio::test]
    async fn no_plaintext_reaches_the_rpc_without_an_anchor() {
        let mut e = env(&["reveal"], 1_008);
        let mut d = PlayDuty::default();
        let mut s = secret(&mut e, &mut d).await;
        for (slot, now) in times() {
            e.tick_send(&mut d, &mut s, slot, now, None).await.unwrap();
            // The idle ticks of the same slot (the in-slot retry).
            e.tick_send(&mut d, &mut s, slot, now + 1, None)
                .await
                .unwrap();
        }
        assert_eq!(e.leaks(&s), 0, "plaintext sent with no anchor");
        // Conditions met: THE anchor exists and T(arrive) is published.
        e.chain_anchor(&s, 7, s.arrive, s.region, program());
        let (slot, now) = after_t();
        e.tick_send(&mut d, &mut s, slot + 3, now, None)
            .await
            .unwrap();
        assert!(e.leaks(&s) >= 1, "the Reveal goes once both hold");
    }

    #[tokio::test]
    async fn rpc_read_failures_send_nothing() {
        let mut e = env(&["reveal"], 1_008);
        let mut d = PlayDuty::default();
        let mut s = secret(&mut e, &mut d).await;
        e.chain_anchor(&s, 7, s.arrive, s.region, program());
        e.port
            .fail_reads
            .store(true, std::sync::atomic::Ordering::SeqCst);
        for (slot, now) in times() {
            assert!(e.tick_send(&mut d, &mut s, slot, now, None).await.is_err());
        }
        assert_eq!(e.leaks(&s), 0, "plaintext sent while the RPC failed");
        e.port
            .fail_reads
            .store(false, std::sync::atomic::Ordering::SeqCst);
        let (slot, now) = after_t();
        e.tick_send(&mut d, &mut s, slot, now, None).await.unwrap();
        assert!(e.leaks(&s) >= 1, "the Reveal goes once the RPC answers");
    }

    #[tokio::test]
    async fn drand_unreachable_sends_nothing_even_with_an_anchor() {
        let mut e = env(&["reveal"], 1_008);
        let mut d = PlayDuty::default();
        let mut s = secret(&mut e, &mut d).await;
        e.anchor(s.arrive, s.region);
        e.drand
            .down
            .store(true, std::sync::atomic::Ordering::SeqCst);
        for (slot, now) in times() {
            e.tick_send(&mut d, &mut s, slot, now, None).await.unwrap();
        }
        assert_eq!(e.leaks(&s), 0, "plaintext sent with no verified T(arrive)");
        e.drand
            .down
            .store(false, std::sync::atomic::Ordering::SeqCst);
        let (slot, now) = after_t();
        e.tick_send(&mut d, &mut s, slot, now, None).await.unwrap();
        assert!(e.leaks(&s) >= 1, "the Reveal goes once drand answers");
    }

    #[tokio::test]
    async fn a_stale_or_foreign_anchor_read_sends_nothing() {
        let other = Address::new_from_array([0x0F; 32]);
        let mut e = env(&["reveal"], 1_008);
        let mut d = PlayDuty::default();
        let mut s = secret(&mut e, &mut d).await;
        let (slot0, now) = after_t();
        let r = s.region;
        let cases = [
            (7u64, s.arrive - 1, r, program(), "an older bell's anchor"),
            (6, s.arrive, r, program(), "another season's anchor"),
            (
                7,
                s.arrive,
                r.wrapping_add(1),
                program(),
                "another region's anchor",
            ),
            (7, s.arrive, r, other, "not the program's account"),
        ];
        for (i, (season, bell, region, owner, what)) in cases.into_iter().enumerate() {
            e.chain_anchor(&s, season, bell, region, owner);
            // A fresh read each time (the anchor read is retried every 2 slots).
            e.tick_send(&mut d, &mut s, slot0 + 10 * i as u64, now + i as i64, None)
                .await
                .unwrap();
            assert_eq!(e.leaks(&s), 0, "plaintext sent on {what}");
        }
        e.chain_anchor(&s, 7, s.arrive, s.region, program());
        e.tick_send(&mut d, &mut s, slot0 + 100, now + 30, None)
            .await
            .unwrap();
        assert!(e.leaks(&s) >= 1, "THE anchor: the Reveal goes");
    }

    #[tokio::test]
    async fn an_anchor_read_before_the_round_sends_nothing() {
        // An RPC that shows THE anchor before drand published T(arrive)
        // (lying, or ahead of this keeper's drand): the anchor alone is not
        // enough; the keeper's own verified signature of T(arrive) is.
        let mut e = env(&["reveal"], 1_008);
        let mut d = PlayDuty::default();
        let mut s = secret(&mut e, &mut d).await;
        e.chain_anchor(&s, 7, s.arrive, s.region, program());
        e.anchor(s.arrive, s.region);
        for (slot, now) in times().into_iter().take(3) {
            e.tick_send(&mut d, &mut s, slot, now, None).await.unwrap();
        }
        assert_eq!(
            e.leaks(&s),
            0,
            "plaintext sent before T(arrive) was published"
        );
        let (slot, now) = after_t();
        e.tick_send(&mut d, &mut s, slot, now, None).await.unwrap();
        assert!(e.leaks(&s) >= 1, "published: the Reveal goes");
    }

    #[tokio::test]
    async fn restarts_and_resends_send_nothing_before_and_reveal_after() {
        let mut e = env(&["reveal"], 1_008);
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let mut d = PlayDuty::default();
        let mut s = secret(&mut e, &mut d).await;
        for (k, (slot, now)) in times().into_iter().take(4).enumerate() {
            // The owner sends the same material again (its own retry).
            e.shared.reveals.push((format!("r{k}"), s.item.clone()));
            e.tick_send(&mut d, &mut s, slot, now, Some(&j))
                .await
                .unwrap();
            // A restart: a new duty and a new engine, the same journal.
            d = PlayDuty::default();
            d.index
                .departs
                .insert((s.host, s.dep), depart(s.host, (2, 0), 5, s.dep, s.arrive));
            let budgets =
                Budgets::from_json(&serde_json::from_str(crate::CANONICAL_BUDGETS).unwrap())
                    .unwrap();
            e.engine = Engine::new(budgets, EngineParams::default());
            e.tick_send(&mut d, &mut s, slot + 1, now + 1, Some(&j))
                .await
                .unwrap();
        }
        assert_eq!(e.leaks(&s), 0, "plaintext sent across restarts and resends");
        assert_eq!(
            j.owner_materials().unwrap().len(),
            1,
            "one journalled material"
        );
        e.anchor(s.arrive, s.region);
        let (slot, now) = after_t();
        e.tick_send(&mut d, &mut s, slot, now, Some(&j))
            .await
            .unwrap();
        assert!(e.leaks(&s) >= 1, "after the restarts the Reveal goes");
    }

    // ------------------------------------------------------------ ⑱: the keeper's intake (`/v1/reveal`)

    /// The accept path reads the chain (`clock`, `accounts`) and never
    /// sends or simulates: on an empty chain, a failing RPC, and a chain
    /// with the Holding but no anchor, nothing reaches the RPC's write side.
    #[tokio::test]
    async fn the_intake_gate_only_reads() {
        let mut e = env(&["reveal"], 1_008);
        let mut d = PlayDuty::default();
        let s = secret(&mut e, &mut d).await;
        let req = crate::reveal_accept::RevealReq {
            holding: e.addrs.holding(2, 0, 1),
            transit_slot: 0,
            plain: s.plain,
            salt: s.salt,
            ct_hash: [7; 32],
        };
        let empty = FakePort::default();
        assert!(crate::reveal_accept::check(&empty, &e.addrs, &req)
            .await
            .is_err());
        empty
            .fail_reads
            .store(true, std::sync::atomic::Ordering::SeqCst);
        let r = crate::reveal_accept::check(&empty, &e.addrs, &req).await;
        assert_eq!(
            r.unwrap_err().http,
            503,
            "an RPC failure is ChainUnavailable"
        );
        // The Holding with its transit, no Season account, no anchor.
        let _ = crate::reveal_accept::check(&e.port, &e.addrs, &req).await;
        for p in [&empty, &e.port] {
            assert!(
                p.sent.lock().unwrap().is_empty(),
                "the intake sent a transaction"
            );
            assert_eq!(p.simulated.load(std::sync::atomic::Ordering::SeqCst), 0);
        }
    }

    /// Accepts everything: the duty's own conditions are what is tested.
    struct AcceptAll;
    impl crate::reveal_accept::RevealGate for AcceptAll {
        fn check<'a>(
            &'a self,
            req: &'a crate::reveal_accept::RevealReq,
        ) -> std::pin::Pin<
            Box<
                dyn std::future::Future<
                        Output = Result<
                            crate::reveal_accept::Accepted,
                            crate::reveal_accept::Refusal,
                        >,
                    > + Send
                    + 'a,
            >,
        > {
            let p = seal::unpack(&req.plain);
            Box::pin(async move {
                Ok(crate::reveal_accept::Accepted {
                    host_id: p.host_id,
                    faction: 1,
                    arrive: p.arrive_bell,
                    dest: (p.dest_p, p.dest_q),
                    tile: p.dest_tile,
                    region: ix::region_of(p.dest_p as i32, p.dest_q as i32),
                    commit: seal::commit(&req.plain, &req.salt),
                    close: None,
                })
            })
        }
    }

    /// The whole keeper path: material posted to `/v1/reveal` (twice, as
    /// an owner retries), handed to the duty as `Keeper::tick` does, and
    /// ticked through the arrival bell with no anchor, a failing RPC and a
    /// restart: nothing reaches the RPC; once THE anchor exists and
    /// T(arrive) is verified, the Reveal goes.
    #[tokio::test]
    async fn intake_to_duty_sends_nothing_before_publication() {
        let mut e = env(&["reveal"], 1_008);
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let mut d = PlayDuty::default();
        let mut s = secret(&mut e, &mut d).await;
        e.shared.reveals.clear(); // the material comes through the API instead
        let shared = std::sync::Arc::new(std::sync::Mutex::new(Shared::default()));
        let token = "a-test-token-of-32-characters-xx".to_string();
        let gate: std::sync::Arc<dyn crate::reveal_accept::RevealGate> =
            std::sync::Arc::new(AcceptAll);
        let api = crate::api::serve_with(
            "127.0.0.1:0".parse().unwrap(),
            shared.clone(),
            token.clone(),
            Some(gate),
        )
        .await
        .unwrap();
        // A bearer POST to the loopback API (fclient's client has none).
        let post = |body: Value| {
            let (addr, token) = (api.addr, token.clone());
            async move {
                use tokio::io::{AsyncReadExt, AsyncWriteExt};
                let mut c = tokio::net::TcpStream::connect(addr).await.unwrap();
                let b = body.to_string();
                let head = format!(
                    "POST /v1/reveal HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{b}",
                    b.len()
                );
                c.write_all(head.as_bytes()).await.unwrap();
                let mut out = vec![];
                c.read_to_end(&mut out).await.unwrap();
                String::from_utf8_lossy(&out)[9..12].parse::<u16>().unwrap()
            }
        };
        assert_eq!(post(s.item.clone()).await, 202);
        assert_eq!(
            post(s.item.clone()).await,
            202,
            "the owner's retry: the same track"
        );
        assert_eq!(shared.lock().unwrap().reveals.len(), 1, "queued once");
        assert!(
            e.port.sent.lock().unwrap().is_empty(),
            "the intake sent nothing"
        );
        let hand = |e: &mut Env| {
            let mut sh = shared.lock().unwrap();
            e.shared.reveals.extend(std::mem::take(&mut sh.reveals));
        };
        hand(&mut e);
        for (k, (slot, now)) in times().into_iter().enumerate() {
            if k == 2 {
                e.port
                    .fail_reads
                    .store(true, std::sync::atomic::Ordering::SeqCst);
            }
            if k == 3 {
                e.port
                    .fail_reads
                    .store(false, std::sync::atomic::Ordering::SeqCst);
                // A restart from the journal.
                d = PlayDuty::default();
                d.index
                    .departs
                    .insert((s.host, s.dep), depart(s.host, (2, 0), 5, s.dep, s.arrive));
            }
            let _ = e.tick_send(&mut d, &mut s, slot, now, Some(&j)).await;
            hand(&mut e);
        }
        assert_eq!(
            e.leaks(&s),
            0,
            "plaintext reached the RPC before publication"
        );
        assert_eq!(
            e.port.simulated.load(std::sync::atomic::Ordering::SeqCst),
            0,
            "nothing simulated either"
        );
        e.anchor(s.arrive, s.region);
        let (slot, now) = after_t();
        e.tick_send(&mut d, &mut s, slot, now, Some(&j))
            .await
            .unwrap();
        assert!(e.leaks(&s) >= 1, "after publication the Reveal goes");
        api.stop();
    }

    /// Material accepted by `/v1/reveal` is durable before `202` (⑱): the
    /// keeper restarts before its duty took the material from the API's
    /// queue (so the queue is lost with the process); the restarted duty
    /// reads it back from the journal and, once THE anchor exists and
    /// T(arrive) is verified, the Reveal goes. Without the journal path the
    /// same restart loses it.
    #[tokio::test]
    async fn accepted_material_is_journalled_before_202() {
        for journalled in [true, false] {
            let mut e = env(&["reveal"], 1_008);
            let dir = std::env::temp_dir().join(format!(
                "psf-r18-intake-{}-{journalled}",
                std::process::id()
            ));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            let jpath = dir.join("keeper.journal.sqlite");
            let j = Journal::open(&jpath).unwrap();
            let mut d = PlayDuty::default();
            let mut s = secret(&mut e, &mut d).await;
            e.shared.reveals.clear();
            let shared = std::sync::Arc::new(std::sync::Mutex::new(Shared::default()));
            let token = "a-test-token-of-32-characters-xx".to_string();
            let gate: std::sync::Arc<dyn crate::reveal_accept::RevealGate> =
                std::sync::Arc::new(AcceptAll);
            let api = crate::api::serve_full(
                "127.0.0.1:0".parse().unwrap(),
                shared.clone(),
                token.clone(),
                Some(gate),
                journalled.then(|| jpath.clone()),
            )
            .await
            .unwrap();
            let code = {
                use tokio::io::{AsyncReadExt, AsyncWriteExt};
                let mut c = tokio::net::TcpStream::connect(api.addr).await.unwrap();
                let b = s.item.to_string();
                let head = format!(
                    "POST /v1/reveal HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{b}",
                    b.len()
                );
                c.write_all(head.as_bytes()).await.unwrap();
                let mut out = vec![];
                c.read_to_end(&mut out).await.unwrap();
                String::from_utf8_lossy(&out)[9..12].parse::<u16>().unwrap()
            };
            assert_eq!(code, 202);
            assert_eq!(
                j.owner_materials().unwrap().len(),
                journalled as usize,
                "journalled before 202 (journalled = {journalled})"
            );
            // The process dies before a tick took the queue: a new duty,
            // nothing handed over from the API's memory.
            api.stop();
            drop(shared);
            let mut d = PlayDuty::default();
            d.index
                .departs
                .insert((s.host, s.dep), depart(s.host, (2, 0), 5, s.dep, s.arrive));
            let (slot, now) = times()[0];
            e.tick_send(&mut d, &mut s, slot, now, Some(&j))
                .await
                .unwrap();
            assert_eq!(e.leaks(&s), 0, "nothing before publication");
            e.anchor(s.arrive, s.region);
            let (slot, now) = after_t();
            e.tick_send(&mut d, &mut s, slot, now, Some(&j))
                .await
                .unwrap();
            assert_eq!(
                e.leaks(&s) >= 1,
                journalled,
                "after the restart the Reveal goes only if the material was journalled"
            );
            let _ = std::fs::remove_dir_all(&dir);
        }
    }

    /// THE anchor archived (an AnchorArchive instead of a BellAnchor): an
    /// archive account that does not hold the arrival bell is no anchor and
    /// nothing is sent; THE anchor known as archived, with T(arrive)
    /// verified, lets the Reveal go.
    #[tokio::test]
    async fn archive_entries_count_only_when_present_for_the_bell() {
        let mut e = env(&["reveal"], 1_008);
        let mut d = PlayDuty::default();
        let mut s = secret(&mut e, &mut d).await;
        let (slot, now) = after_t();
        // An archive account of the region's part that does not hold the bell.
        let part = fclient::addr::archive_part(s.arrive);
        let key = e.addrs.archive(s.region, part);
        let mut ar = vec![0u8; fclient::abi::size::ANCHOR_ARCHIVE];
        testkit::put(&mut ar, 0, fclient::abi::magic::ANCHOR_ARCHIVE);
        e.port.put(key, testkit::acct(program(), ar));
        e.tick_send(&mut d, &mut s, slot, now, None).await.unwrap();
        assert_eq!(e.leaks(&s), 0, "an archive without the bell is no anchor");
        // THE anchor read from the beacon duty with `archived: true`.
        e.beacon.insert(
            (s.arrive, s.region),
            AnchorInfo {
                a: G + (s.arrive as i64 + 1) * BELL_SECS + 5,
                slot: 1,
                round: 1,
                rent_to: Address::new_from_array([1; 32]),
                cache: None,
                archived: true,
            },
        );
        e.tick_send(&mut d, &mut s, slot + 5, now + 5, None)
            .await
            .unwrap();
        assert!(
            e.leaks(&s) >= 1,
            "an archived anchor with T(arrive) verified: the Reveal goes"
        );
    }

    #[test]
    fn deferred_dead_reveal_marks_missed_once() {
        let mut duty = PlayDuty::default();
        duty.transits.insert((8, 105), TransitState::default());
        let dead = Outcome::Dead {
            reason: "reveal cutoff".into(),
            code: None,
        };
        duty.on_outcome("reveal:8:105", &dead);
        duty.on_outcome("reveal:8:105", &dead);
        assert!(duty.transits[&(8, 105)].missed);
        assert_eq!(duty.stats.reveals_missed, 1);
    }

    #[test]
    fn landed_reveal_latches_transit_before_slot_feed_catches_up() {
        let mut duty = PlayDuty::default();
        duty.transits.insert((8, 105), TransitState::default());
        duty.on_outcome(
            "reveal:8:105",
            &Outcome::Landed {
                slot: 13,
                sig: fclient::ports::Signature::default(),
                payer: Address::new_from_array([1; 32]),
                versions: 1,
                first_slot: 10,
                already_done: false,
            },
        );
        assert!(duty.transits[&(8, 105)].reveal_done);
        assert!(!duty.transits[&(8, 105)].missed);
        assert_eq!(duty.stats.reveals_landed, 1);
    }

    /// Close waste (w6-s7: 28,655 failed CloseArrivalDay/Slot in the
    /// drain, ≈ 270 per key): a close that ended Dead was planned again at
    /// the next closes tick. Now a Dead close key waits until its account
    /// changes.
    #[tokio::test]
    async fn dead_close_key_not_replanned() {
        let mut e = env(&["close"], 1_008);
        let mut d = PlayDuty::default();
        let pq = (3i16, 0i16);
        e.port.put(
            e.addrs.province(3, 0),
            testkit::acct(program(), testkit::province(300, &[])),
        );
        d.index.days.insert((3, 0, 1));
        let day_addr = e.addrs.arrival_day(3, 0, 1);
        e.port
            .put(day_addr, testkit::acct(program(), testkit::arrival_day()));
        let key = "close:day:3,0:1".to_string();
        let now0 = G + 400 * BELL_SECS;
        e.plan(&mut d, 4, now0, None, &[(3, 0)]).await;
        assert!(e.engine.is_pending(&key), "planned once");
        assert!(d.provinces.contains_key(&pq));
        // Every rung failed: the engine ends it Dead.
        e.engine
            .cancel(&key, crate::engine::CancelReason::ChainStateObserved);
        d.on_outcome(
            &key,
            &Outcome::Dead {
                reason: "fails with a heap frame".into(),
                code: None,
            },
        );
        // Unchanged account: never planned again (a bell and more of passes).
        for k in 2..=40u64 {
            e.plan(&mut d, 4 * k, now0 + 32 * k as i64, None, &[(3, 0)])
                .await;
            assert!(!e.engine.is_pending(&key), "re-planned at pass {k}");
        }
        // The account changed (lamports): planned again.
        let mut a = e.port.accounts.lock().unwrap()[&day_addr].clone();
        a.lamports += 1;
        e.port.put(day_addr, a);
        let mut again = false;
        for k in 41..=80u64 {
            e.plan(&mut d, 4 * k, now0 + 32 * k as i64, None, &[(3, 0)])
                .await;
            again |= e.engine.is_pending(&key);
        }
        assert!(again, "a changed account is planned again");
    }

    /// Redundancy (w6-s7: 1,716 SettleDeparture AlreadyDone and 1,504
    /// SettleTransit TransitState between keepers A and B): with
    /// `backup_delay_slots` a settle waits that many slots after it became
    /// eligible, then re-reads the transit before it is planned.
    #[tokio::test]
    async fn backup_delay_rereads_before_settle() {
        let mut e = env(&["settle-departure"], 1_008);
        e.cfg.backup_delay_slots = 9;
        let mut d = PlayDuty::default();
        e.port.put(
            e.addrs.province(2, 0),
            testkit::acct(program(), testkit::province(101, &[])),
        );
        let mut hs = vec![];
        for site in [1u8, 2] {
            let host = fclient::addr::host_id(2, 0, site, 1, 5).unwrap();
            d.index
                .departs
                .insert((host, 100), depart(host, (2, 0), 5, 100, 104));
            let h = e.addrs.holding(2, 0, site);
            e.port.put(
                h,
                testkit::acct(
                    program(),
                    testkit::holding(1, 0, (1, host, 100, 104, [0; 32])),
                ),
            );
            hs.push((host, h));
        }
        let key = |host: u64| format!("sdep:{host}:100:2,0");
        let now0 = G + 101 * BELL_SECS + 10;
        for s in 100..109u64 {
            e.plan(&mut d, s, now0 + 8 * (s as i64 - 100), None, &[(2, 0)])
                .await;
            for (host, _) in &hs {
                assert!(!e.engine.is_pending(&key(*host)), "slot {s}: sent early");
            }
        }
        // The other keeper settles host 2 just before our delay ends: the
        // re-read sees it and nothing is sent for it.
        let (h2, a2) = hs[1];
        e.port.put(
            a2,
            testkit::acct(
                program(),
                testkit::holding(1, 0, (2, h2, 100, 104, [0; 32])),
            ),
        );
        e.port.take_calls();
        e.plan(&mut d, 109, now0 + 72, None, &[(2, 0)]).await;
        assert!(e.port.reads_of(&hs[0].1) >= 1, "re-read before planning");
        assert!(
            e.engine.is_pending(&key(hs[0].0)),
            "planned after the delay"
        );
        assert!(
            !e.engine.is_pending(&key(h2)),
            "settled by the other keeper meanwhile"
        );
    }

    /// Keeper A had its reveal material twice (the seal it opened and the
    /// owner's submission) and a tick that ran late sent the next version
    /// into the slot its first version went out in: two Reveals of one
    /// march in one slot, one `AlreadyDone` (203 in w6-s7). One write per
    /// `(host, arrive)`, one version per chain slot.
    #[tokio::test]
    async fn reveal_sources_deduped_by_host_arrive() {
        let mut e = env(&["reveal"], 1_008);
        let mut d = PlayDuty::default();
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let host = fclient::addr::host_id(2, 0, 1, 1, 5).unwrap();
        let (arrive, dep) = (200u32, 197u32);
        let m = march(host, arrive, (2, 0), 5);
        let commit = seal::commit(&m.0, &m.1);
        let root = seal::seal_root(&commit, &m.2);
        let mut dr = depart(host, (2, 0), 5, dep, arrive);
        dr.commit = commit;
        d.index.departs.insert((host, dep), dr);
        let h = e.addrs.holding(2, 0, 1);
        e.port.put(
            h,
            testkit::acct(
                program(),
                testkit::holding(1, 0, (1, host, dep, arrive, root)),
            ),
        );
        // Both sources: the journalled opened seal and the owner material.
        j.save_plaintext(host, arrive, &m.0, &m.1).unwrap();
        e.shared.reveals.push(("r1".into(), owner_item(h, &m)));
        let mut c = e.cfg.clone();
        c.delay_floor = 1;
        c.reveal_floor = Some(1);
        let mut payers = Payers::new(&[9u8; 32], &c).unwrap();
        for a in payers.all_addresses() {
            e.port.put(
                a,
                Account {
                    lamports: 10_000_000_000,
                    data: vec![],
                    owner: fclient::addr::system_program(),
                    executable: false,
                },
            );
        }
        payers.refresh(&e.port, 0).await.unwrap();
        // After T(arrive) and THE anchor (no Reveal before it, ⑱).
        e.anchor(arrive, ix::region_of(2, 0));
        let now0 = G + (arrive as i64 + 1) * BELL_SECS + 30;
        let mut by_chain_slot: BTreeMap<u64, usize> = BTreeMap::new();
        for s in 50..54u64 {
            // Every tick runs late: its sends go out in the next slot, and
            // the next tick starts in that slot.
            e.plan(&mut d, s, now0 + 8 * (s as i64 - 50), Some(&j), &[])
                .await;
            e.port
                .send_slot
                .store(s + 1, std::sync::atomic::Ordering::SeqCst);
            let before = e.port.sent.lock().unwrap().len();
            let mut r = StepReport::default();
            e.engine.send(&e.port, &mut payers, None, s, &mut r).await;
            let n = e.port.sent.lock().unwrap().len() - before;
            *by_chain_slot.entry(s + 1).or_default() += n;
            // The late tick of slot s + 1 reads the same chain slot.
            if s % 2 == 0 {
                e.port.set_clock(s + 1, now0 + 8 * (s as i64 - 49));
                let before = e.port.sent.lock().unwrap().len();
                let mut r = StepReport::default();
                e.engine
                    .send(&e.port, &mut payers, None, s + 1, &mut r)
                    .await;
                let n = e.port.sent.lock().unwrap().len() - before;
                *by_chain_slot.entry(s + 1).or_default() += n;
            }
        }
        assert_eq!(
            e.engine.pending_keys(),
            vec![format!("reveal:{host}:{dep}")],
            "one write for the march"
        );
        assert!(
            by_chain_slot.values().all(|&n| n <= 1),
            "at most one Reveal of the march per slot: {by_chain_slot:?}"
        );
    }

    /// Idle days (w6-s7 criterion 3: 23 days with no arrival at 7-9
    /// SkipQuiet): a pending resident change split the day's batches at its
    /// bell. It rides a whole 24-bell batch (SkipQuiet applies it at its
    /// bell); only a nudge, an arrival or a departure to settle split.
    #[test]
    fn idle_day_with_pending_ops_is_one_batch_per_24_bells() {
        let d = PlayDuty::default();
        let pq = (1, 0);
        let end = 1_008;
        let day0 = 144 * 3;
        let mut s = ProvState {
            region: 0,
            rn: day0,
            read_slot: 1,
            pending_bells: [day0 + 5, day0 + 30, day0 + 31, day0 + 77, day0 + 100]
                .into_iter()
                .collect(),
            settle_bells: BTreeSet::new(),
            active: true,
            leaves: vec![],
            leave_ops: vec![],
            last_digest: [0; 32],
            contested: false,
            rest_to: 0,
        };
        let mut batches = vec![];
        // Bells close one by one; a skip goes out when the scheduler says
        // (into the next day, so the day's last batch is complete).
        for closed_through in day0..day0 + 144 + 48 {
            loop {
                let n = (closed_through + 1 - s.rn).min(SKIP_MAX);
                if n == 0 || !d.skip_now(end, pq, &s, s.rn, n) {
                    break;
                }
                batches.push((s.rn, n));
                s.rn += n;
                s.pending_bells.retain(|&b| b >= s.rn);
            }
        }
        let day: Vec<_> = batches.iter().filter(|b| b.0 < day0 + 144).collect();
        assert_eq!(day.len(), 6, "one SkipQuiet per 24 bells: {day:?}");
    }

    /// fix-ci-keeper-filter: the keeper-skip-fix (#571) and keeper-stall2
    /// (#600) play tests, key-free so PR CI runs them (filter
    /// `ci_keyfree::`, guarded by tests/ci_keyfree_guard.rs). The skip
    /// role reads no drand round, so this `Env` is the outer one with
    /// `testkit::PublicDrand` (public quicknet info, no round served) in
    /// place of the BLS test key.
    mod ci_keyfree {
        use super::*;
        use crate::testkit::PublicDrand;
        use fclient::beacon::quicknet_info;

        struct Env {
            port: FakePort,
            season: Season,
            addrs: Addresses,
            cfg: KeeperConfig,
            engine: Engine,
            rounds: Rounds,
            seeds: SeedFinder,
            shared: Shared,
            beacon: BTreeMap<(u32, u8), AnchorInfo>,
        }

        fn env(roles: &[&str], end_bell: u32) -> Env {
            let q = quicknet_info();
            let season = testkit::season(G, end_bell, &q);
            let mut cfg = KeeperConfig::new(program(), 7, Address::new_from_array([0xBE; 32]));
            cfg.roles = roles.iter().map(|r| r.to_string()).collect();
            let budgets =
                Budgets::from_json(&serde_json::from_str(crate::CANONICAL_BUDGETS).unwrap())
                    .unwrap();
            Env {
                port: FakePort::default(),
                rounds: Rounds::new(q.public_key),
                season,
                addrs: Addresses::new(program(), 7),
                cfg,
                engine: Engine::new(budgets, EngineParams::default()),
                seeds: SeedFinder::default(),
                shared: Shared::default(),
                beacon: BTreeMap::new(),
            }
        }

        impl Env {
            async fn plan(
                &mut self,
                d: &mut PlayDuty,
                slot: u64,
                now: i64,
                journal: Option<&Journal>,
                opened: &[(i32, i32)],
            ) {
                self.port.set_clock(slot, now);
                let t = Tick {
                    slot,
                    now,
                    season: &self.season,
                    clock: SeasonClock::from_season(&self.season),
                    addrs: &self.addrs,
                    cfg: &self.cfg,
                };
                d.plan(
                    &t,
                    &self.port,
                    &PublicDrand,
                    &mut self.rounds,
                    &mut self.engine,
                    &self.beacon,
                    &mut self.seeds,
                    &mut self.shared,
                    journal,
                    opened,
                )
                .await
                .unwrap();
            }
        }

        /// keeper-skip-fix (World 3, 12-07): a province far behind reads its
        /// skip run's anchors in one call (archived bells from the archive),
        /// stops the run at a bell with no anchor and asks the beacon for it;
        /// a province whose `resolved_next` itself has none asks for that one
        /// (before: it was passed over silently, for good).
        #[tokio::test]
        async fn a_missing_old_anchor_is_asked_for_and_the_run_is_read_at_once() {
            let mut e = env(&["skip"], 100_000);
            e.season = testkit::season_v2(G, 100_000, &quicknet_info());
            let data = testkit::province(50, &[]);
            let r = Province::decode(&data).unwrap().region;
            e.port
                .put(e.addrs.province(2, 0), testkit::acct(program(), data));
            // Bells 50..=53 archived, 54 never anchored, 55.. on chain.
            e.port.put(
                e.addrs.archive(r, 0),
                testkit::acct(
                    program(),
                    testkit::anchor_archive(7, r, 0, &[50, 51, 52, 53]),
                ),
            );
            for b in 55..80 {
                e.port.put(
                    e.addrs.anchor(b, r),
                    testkit::acct(
                        program(),
                        testkit::bell_anchor(7, b, r, G + (b as i64 + 1) * BELL_SECS + 5, 1),
                    ),
                );
            }
            let now = G + 200 * BELL_SECS + 10;
            let mut d = PlayDuty::default();
            e.port.take_calls();
            e.plan(&mut d, 100, now, None, &[(2, 0)]).await;
            let calls = e.port.take_calls();
            let with = |b: u32| {
                calls
                    .iter()
                    .filter(|keys| keys.contains(&e.addrs.anchor(b, r)))
                    .count()
            };
            assert_eq!(with(51), 1, "the run's anchors in one read");
            assert_eq!(with(53), 1);
            assert!(
                calls
                    .iter()
                    .any(|keys| keys.contains(&e.addrs.anchor(50, r))
                        && keys.contains(&e.addrs.anchor(73, r))),
                "one call covers the whole 24-bell run"
            );
            assert!(
                e.engine.is_pending("skip:2,0:50:4"),
                "the archived bells skip up to the hole: {:?}",
                e.engine.pending_keys()
            );
            assert_eq!(d.anchor_wanted, [(54, r)].into_iter().collect());

            // The skip lands: resolved_next is now the hole itself.
            d.anchor_wanted.clear();
            e.engine = Engine::new(
                Budgets::from_json(&serde_json::from_str(crate::CANONICAL_BUDGETS).unwrap())
                    .unwrap(),
                EngineParams::default(),
            );
            e.port.put(
                e.addrs.province(2, 0),
                testkit::acct(program(), testkit::province(54, &[])),
            );
            d.provinces.get_mut(&(2, 0)).unwrap().read_slot = 0;
            e.plan(&mut d, 120, now + 200, None, &[(2, 0)]).await;
            assert!(
                !e.engine
                    .pending_keys()
                    .iter()
                    .any(|k| k.starts_with("skip")),
                "no anchor at 54: nothing to send"
            );
            assert_eq!(d.anchor_wanted, [(54, r)].into_iter().collect());
        }

        /// keeper-pace (World 4, 12-21): the ArrivalDays of every province with
        /// a closed bell are one read, both days of a run that crosses
        /// midnight included. An arrival still ends the run before it and
        /// goes to the clash path, and a day read before a bell's window
        /// closed is read again for that bell.
        #[tokio::test]
        async fn the_arrival_days_of_every_due_province_are_one_read() {
            let mut e = env(&["skip"], 100_000);
            e.season = testkit::season_v2(G, 100_000, &quicknet_info());
            let at = [(2, 0), (3, 0), (4, 0)];
            let put = |e: &mut Env, p: i32, rn: u32| {
                let data = testkit::province(rn, &[]);
                e.port
                    .put(e.addrs.province(p, 0), testkit::acct(program(), data));
            };
            for (p, _) in at {
                put(&mut e, p, 140);
            }
            let r = Province::decode(&testkit::province(140, &[]))
                .unwrap()
                .region;
            for b in 140..201 {
                let a = G + (b as i64 + 1) * BELL_SECS + 5;
                e.port.put(
                    e.addrs.anchor(b, r),
                    testkit::acct(program(), testkit::bell_anchor(7, b, r, a, 1)),
                );
            }
            // `(P, 0)` has an arrival at `bell`, of day 1.
            let arrive = |e: &mut Env, p: i32, bell: u32| {
                let j = (bell - abi::BELLS_PER_DAY) as usize;
                let mut d = testkit::arrival_day();
                d[fclient::abi::layout::arrival_day::BITS + j / 8] |= 1 << (j % 8);
                e.port
                    .put(e.addrs.arrival_day(p, 0, 1), testkit::acct(program(), d));
            };
            // The day keys of each call that named any.
            let day_reads = |e: &Env| -> Vec<Vec<(i32, u32)>> {
                let of = |k: &Address| {
                    at.iter()
                        .flat_map(|&(p, _)| [(p, 0), (p, 1)])
                        .find(|&(p, d)| e.addrs.arrival_day(p, 0, d) == *k)
                };
                e.port
                    .take_calls()
                    .iter()
                    .map(|c| c.iter().filter_map(of).collect::<Vec<_>>())
                    .filter(|c| !c.is_empty())
                    .collect()
            };
            arrive(&mut e, 3, 150);
            let now = G + 200 * BELL_SECS + 10;
            let mut d = PlayDuty::default();
            e.port.take_calls();
            e.plan(&mut d, 100, now, None, &at).await;
            assert_eq!(
                day_reads(&e),
                [[(2, 0), (2, 1), (3, 0), (3, 1), (4, 0), (4, 1)]]
            );
            for k in ["skip:2,0:140:24", "skip:3,0:140:10", "skip:4,0:140:24"] {
                assert!(e.engine.is_pending(k), "{:?}", e.engine.pending_keys());
            }

            // One turn later: (3,0) stands at its arrival; the other two at
            // bell 198, and one of them got an arrival at 199, whose window
            // was still open at the first read.
            put(&mut e, 2, 198);
            put(&mut e, 3, 150);
            put(&mut e, 4, 198);
            arrive(&mut e, 4, 199);
            for s in d.provinces.values_mut() {
                s.read_slot = 0;
            }
            e.plan(&mut d, 120, now + BELL_SECS, None, &at).await;
            assert_eq!(day_reads(&e), [[(2, 1), (4, 1)]]);
            let mut skips = e.engine.pending_keys();
            skips.retain(|k| k.starts_with("skip:"));
            skips.sort();
            assert_eq!(skips, ["skip:2,0:198:2", "skip:4,0:198:1"]);
        }

        /// keeper-stall2 (World 3, 12-08): a skip landed but its status was not
        /// read for hours on the public RPC; every re-send failed `OutOfOrder`
        /// and, while it stayed pending, its Province planned nothing. Once the
        /// Province reads past the skip's first bell the write is dropped and
        /// the next skip goes out in the same pass.
        #[tokio::test]
        async fn a_skip_the_province_resolved_past_is_dropped_and_the_next_planned() {
            let mut e = env(&["skip"], 100_000);
            e.season = testkit::season_v2(G, 100_000, &quicknet_info());
            let data = testkit::province(50, &[]);
            let r = Province::decode(&data).unwrap().region;
            e.port
                .put(e.addrs.province(2, 0), testkit::acct(program(), data));
            for b in 50..130 {
                e.port.put(
                    e.addrs.anchor(b, r),
                    testkit::acct(
                        program(),
                        testkit::bell_anchor(7, b, r, G + (b as i64 + 1) * BELL_SECS + 5, 1),
                    ),
                );
            }
            let now = G + 200 * BELL_SECS + 10;
            let mut d = PlayDuty::default();
            e.plan(&mut d, 100, now, None, &[(2, 0)]).await;
            assert!(
                e.engine.is_pending("skip:2,0:50:24"),
                "{:?}",
                e.engine.pending_keys()
            );
            // Still at 50: kept.
            d.provinces.get_mut(&(2, 0)).unwrap().read_slot = 0;
            e.plan(&mut d, 110, now + 100, None, &[(2, 0)]).await;
            assert!(e.engine.is_pending("skip:2,0:50:24"));
            assert_eq!(d.stats.stale_cancelled, 0);
            // It landed (the engine never heard): the Province reads 74.
            e.port.put(
                e.addrs.province(2, 0),
                testkit::acct(program(), testkit::province(74, &[])),
            );
            d.provinces.get_mut(&(2, 0)).unwrap().read_slot = 0;
            e.plan(&mut d, 120, now + 200, None, &[(2, 0)]).await;
            assert!(!e.engine.is_pending("skip:2,0:50:24"), "dropped");
            assert!(
                e.engine.is_pending("skip:2,0:74:24"),
                "the next run at once: {:?}",
                e.engine.pending_keys()
            );
            assert_eq!(d.stats.stale_cancelled, 1);
        }

        /// keeper-pace (World 4, 12-21): one skip per province and turn was
        /// the largest part of the keeper's calls. The provinces of a region
        /// that stand at the same bell share one transaction. Refused, each
        /// goes by itself, and only the one that is not quiet is gathered.
        /// Once one of them reads past the bell, the transaction can only
        /// fail: it is dropped and the others are planned in the same pass.
        #[tokio::test]
        async fn quiet_provinces_of_a_region_share_a_transaction() {
            let mut e = env(&["skip"], 100_000);
            e.season = testkit::season_v2(G, 100_000, &quicknet_info());
            // (region 0 is what `testkit::province` writes)
            let at = [(11, 0), (15, 0), (38, 0)];
            assert!(at.iter().all(|&(p, q)| ix::region_of(p, q) == 0));
            let put = |e: &mut Env, d: &mut PlayDuty, p: i32, rn: u32| {
                let data = testkit::province(rn, &[]);
                e.port
                    .put(e.addrs.province(p, 0), testkit::acct(program(), data));
                if let Some(s) = d.provinces.get_mut(&(p as i16, 0)) {
                    s.read_slot = 0;
                }
            };
            let skips = |e: &Env| {
                let mut keys = e.engine.pending_keys();
                keys.retain(|k| k.starts_with("skip:"));
                keys.sort();
                keys
            };
            let mut d = PlayDuty::default();
            for (p, _) in at {
                put(&mut e, &mut d, p, 50);
            }
            for b in 50..56 {
                let a = G + (b as i64 + 1) * BELL_SECS + 5;
                e.port.put(
                    e.addrs.anchor(b, 0),
                    testkit::acct(program(), testkit::bell_anchor(7, b, 0, a, 1)),
                );
            }
            // Turns 50 to 53 are closed.
            let now = G + 55 * BELL_SECS + 10;
            e.plan(&mut d, 100, now, None, &at).await;
            let all = "skip:11,0:15,0:38,0:50:4";
            assert_eq!(skips(&e), [all]);
            assert_eq!(d.stats.skipped_bells, 12);
            // Each province's own instruction, over the same anchors.
            let payer = Address::new_from_array([9; 32]);
            let (_, _, ixs) = e.engine.preview(all, payer).unwrap();
            assert_eq!(ixs.len(), 3);
            for (x, (p, q)) in ixs.iter().zip(at) {
                assert_eq!(x.accounts[2].pubkey, e.addrs.province(p, q));
                assert_eq!(x.accounts[5..], ixs[0].accounts[5..]);
            }

            // One of them is not quiet: the transaction fails as a whole.
            let refused = Outcome::Failed {
                code: Some(abi::err::NOT_QUIET),
                err: String::new(),
                slot: 110,
            };
            e.engine.cancel(all, CancelReason::StaleBell);
            d.on_outcome(all, &refused);
            assert!(d.not_quiet.is_empty(), "nobody knows which one yet");
            e.plan(&mut d, 120, now, None, &at).await;
            assert_eq!(
                skips(&e),
                ["skip:11,0:50:4", "skip:15,0:50:4", "skip:38,0:50:4"]
            );
            let one = "skip:15,0:50:4";
            e.engine.cancel(one, CancelReason::StaleBell);
            d.on_outcome(one, &refused);
            assert_eq!(d.not_quiet, [(15, 0, 50)].into_iter().collect());

            // The other two went on: from bell 54 they share again.
            put(&mut e, &mut d, 11, 54);
            put(&mut e, &mut d, 38, 54);
            e.plan(&mut d, 140, now + BELL_SECS, None, &at).await;
            assert_eq!(skips(&e), ["skip:11,0:38,0:54:1"]);
            assert!(d.skip_alone.iter().all(|x| x.0 == 15), "{:?}", d.skip_alone);
            // An earlier version for (38,0) alone landed late.
            put(&mut e, &mut d, 38, 55);
            e.plan(&mut d, 160, now + BELL_SECS, None, &at).await;
            assert_eq!(skips(&e), ["skip:11,0:54:1"]);
        }

        /// keeper-pace: what [`pack_skips`] counts is what the builder and the
        /// record formats make of it, and no transaction it packs can pass the
        /// wire's 1,232 bytes or the runtime's 10,000 bytes of log.
        #[test]
        fn packed_skips_fit_the_wire_and_the_log() {
            use frontier_abi::log::Kind;
            use frontier_abi::v2::log::{AnyKind, CqKind};
            let a = Addresses::new(program(), 7);
            let payer = Address::new_from_array([9; 32]);
            let budget = fclient::tx::TxBudget {
                cu_limit: abi::CU_MAX,
                cu_price: 1,
                loaded_limit: 64 << 20,
                heap: Some(64 << 10),
            };
            // Eight provinces of one region: they name the same anchors.
            let near: Vec<(i32, i32)> = (-40..40)
                .flat_map(|p| (-40..40).map(move |q| (p, q)))
                .filter(|&(p, q)| ix::region_of(p, q) == 1)
                .take(8)
                .collect();
            let wire = |k: usize, n: usize| {
                let srcs = vec![AnchorSource::Anchor; n];
                let ixs: Vec<_> = near[..k]
                    .iter()
                    .map(|&d| ix::skip_quiet(&a, payer, d, 50, n as u8, &srcs))
                    .collect();
                let hash = solana_hash::Hash::default();
                fclient::tx::shape(&fclient::tx::message(&ixs, &budget, &payer, &hash))
            };
            // The line of a record, its tail one link (the Province's).
            let line = |k: AnyKind| {
                let body = vec![0u8; k.body_len() + 1 + 41];
                fclient::log::log_line(&body).len()
            };
            let id = "1".repeat(44);
            let frame = format!("Program {id} invoke [1]Program {id} success").len()
                + format!("Program {id} consumed 1400000 of 1400000 compute units").len();
            let once = frame
                + line(AnyKind::V1(Kind::SKIP))
                + 2 * line(AnyKind::V1(Kind::CAMP))
                + line(AnyKind::Cq(CqKind::KEEP))
                + line(AnyKind::Cq(CqKind::RETIRE));
            let each = line(AnyKind::Cq(CqKind::CONQUEST));
            let budget_lines = 4 * format!("Program {id} invoke [1]Program {id} success").len();
            assert!(SKIP_LOG_MAX + budget_lines < 10_000);

            let run = |p: usize, n: usize, residents: bool| SkipRun {
                pq: (p as i16, 0),
                region: 1,
                b: 50,
                srcs: vec![AnchorSource::Anchor; n],
                cu: 120_000,
                log: skip_log_bytes(residents, n),
                alone: false,
                for_a_fold: false,
            };
            let mut most = vec![];
            for residents in [false, true] {
                for n in 1..=SKIP_MAX as usize {
                    let conquests = if residents { n } else { n.div_ceil(6) };
                    let log = once + conquests * each;
                    assert!(log <= skip_log_bytes(residents, n), "{n} turns: {log}");
                    let groups = pack_skips((0..20).map(|p| run(p, n, residents)).collect());
                    assert_eq!(groups.iter().map(Vec::len).sum::<usize>(), 20);
                    let k = groups[0].len();
                    let shape = wire(k, n);
                    assert_eq!(shape.bytes, skip_wire_bytes(k, n), "{k} skips of {n}");
                    assert!(shape.bytes <= abi::PACKET && shape.locks <= 64);
                    if [1, 2, 6, 12, 24].contains(&n) {
                        most.push(k);
                    }
                }
            }
            assert_eq!(most, [8, 8, 6, 4, 1, 8, 7, 3, 2, 1]);
            // Another region, another first bell or a run of its own.
            let mut other = vec![run(0, 1, true); 4];
            other[1].region = 2;
            other[2].b = 51;
            other[3].alone = true;
            assert_eq!(pack_skips(other).len(), 4);
            // The compute of every member counts.
            let mut heavy = vec![run(0, 1, true); 3];
            for r in &mut heavy {
                r.cu = 600_000;
            }
            let groups: Vec<usize> = pack_skips(heavy).iter().map(Vec::len).collect();
            assert_eq!(groups, [2, 1]);
        }

        /// A window of 300 s, 60 of them gone. Devnet's slots: the deadline is
        /// at its end, not 97 s before.
        #[test]
        fn a_reveals_deadline_follows_the_slots_the_cluster_makes() {
            let left = |r: &SlotRate| r.deadline(1_251, 60, 300) - 1_251;
            let mut r = SlotRate::default();
            assert_eq!((left(&r), r.epsilon()), (598, 1), "nothing measured yet");
            r.observe(1_000, 0);
            r.observe(1_004, 1);
            assert_eq!(left(&r), 598, "four slots say nothing");
            r.observe(1_251, 60);
            let secs = left(&r) as f64 * 0.239;
            assert!((239.0..240.0).contains(&secs), "{secs}");
            assert_eq!(r.epsilon(), 1);
            // Slots become half as long again: followed within ten readings.
            for i in 1..=10 {
                r.observe(1_251 + 100 * i, 60 + 36 * i as i64);
            }
            assert!((0.34..0.36).contains(&r.secs()), "{}", r.secs());
            // A test world's clock is sped up to 30 s a slot: the second
            // reading says so, too.
            r.observe(2_253, 480);
            assert_eq!(r.epsilon(), 1);
            r.observe(2_255, 540);
            assert_eq!((r.deadline(2_255, 60, 300), r.epsilon()), (2_255 + 6, 60));
            // The Clock went back (another node): measured anew from there.
            r.observe(2_260, 100);
            assert_eq!(r.secs(), 30.0);
            r.observe(2_261, 130);
            assert_eq!(r.secs(), 30.0);
            // The chain stood still for an hour: that reading says nothing.
            let mut r = SlotRate::default();
            for (slot, now) in [(1_000, 0), (1_084, 20), (1_104, 3_620), (1_188, 3_640)] {
                r.observe(slot, now);
                assert_eq!(r.epsilon(), 1, "{slot}");
            }
            assert!((0.23..0.24).contains(&r.secs()), "{}", r.secs());
        }

        #[test]
        fn stale_progress_keys() {
            // (any of several provinces, whatever its place)
            let three = "skip:2,0:-3,0:12,0:50:24";
            for pk in ["2,0", "-3,0", "12,0"] {
                assert!(stale_progress_key(three, pk, 51));
                assert!(!stale_progress_key(three, pk, 50));
            }
            assert!(!stale_progress_key(three, "3,0", 99));
            assert!(stale_progress_key("skip:2,0:50:24", "2,0", 51));
            assert!(!stale_progress_key("skip:2,0:50:24", "2,0", 50));
            assert!(!stale_progress_key("skip:2,0:50:24", "-2,0", 99));
            assert!(!stale_progress_key("skip:12,0:50:24", "2,0", 99));
            // A fast-forward from an older bell still moves the Province while
            // its target lies ahead (the program starts it at resolved_next).
            assert!(!stale_progress_key("ff:2,0:50:80", "2,0", 60));
            assert!(stale_progress_key("ff:2,0:50:80", "2,0", 80));
            assert!(!stale_progress_key("resolve:2,0:50", "2,0", 99));
            assert!(!stale_progress_key("gather:2,0:50:1", "2,0", 99));
        }
    }
}

/// ⑱: owner tracks settled from the chain. No key is generated, derived
/// or used here (no `env()`, no `FakeDrand`, no payer pool, no signing):
/// a `PlayDuty`, JSON material, an in-memory journal and a zero signature.
#[cfg(test)]
mod owner_track_tests {
    use super::*;
    use crate::playindex::{DepartRec, RevealRec};
    use base64::Engine as _;

    const ARRIVE: u32 = 200;

    fn host() -> u64 {
        fclient::addr::host_id(2, 0, 1, 1, 5).unwrap()
    }

    fn material() -> ([u8; 37], [u8; 32], [u8; 32]) {
        let p = seal::Plain {
            version: 1,
            host_id: host(),
            arrive_bell: ARRIVE,
            dest_p: 2,
            dest_q: 0,
            dest_tile: 5,
            stance: 1,
            ..Default::default()
        };
        (seal::pack(&p), [0x5a; 32], [7; 32])
    }

    /// The duty holding the owner's material (track `r1`) for a departed march.
    fn duty() -> PlayDuty {
        let mut d = PlayDuty::default();
        let (plain, salt, ct) = material();
        let b = base64::engine::general_purpose::STANDARD;
        let mut shared = Shared::default();
        shared.reveals.push((
            "r1".into(),
            json!({
                "holding": Address::new_from_array([3; 32]).to_string(), "transit_slot": 0,
                "plain_b64": b.encode(plain), "salt_b64": b.encode(salt), "ct_hash_b64": b.encode(ct),
            }),
        ));
        d.take_shared(&mut shared, None);
        d.index.departs.insert(
            (host(), ARRIVE - 3),
            DepartRec {
                host: host(),
                origin: (2, 0),
                origin_tile: 5,
                depart_bell: ARRIVE - 3,
                arrive: ARRIVE,
                dep_mass: 10,
                tip: 0,
                seal_root: [0; 32],
                commit: [0; 32],
                seal: [0; 165],
                slot: 1,
            },
        );
        d
    }

    fn reveal_on_chain(d: &mut PlayDuty, host: u64, slot: u64) {
        d.index.slots.insert(
            (2, 0, ARRIVE, 1, 0),
            RevealRec {
                dest: (2, 0),
                arrive: ARRIVE,
                faction: 1,
                i: 0,
                host,
                displaced: None,
                beneficiary: Address::new_from_array([4; 32]),
                slot,
                created_day: false,
            },
        );
    }

    fn key() -> String {
        format!("reveal:{}:{}", host(), ARRIVE - 3)
    }

    #[test]
    fn a_landing_seen_on_chain_after_expired_says_landed() {
        let mut d = duty();
        let mut shared = Shared::default();
        // The engine gave up (cutoff, deadline): the owner was told expired.
        for (id, v) in d.on_outcome(
            &key(),
            &Outcome::Dead {
                reason: "reveal cutoff".into(),
                code: None,
            },
        ) {
            shared.tracks.insert(id, v);
        }
        assert_eq!(shared.tracks["r1"]["state"], "expired");
        d.owner_tracks_from_chain(&mut shared);
        assert_eq!(
            shared.tracks["r1"]["state"], "expired",
            "nothing on chain yet"
        );
        // A signature resolved later (or another keeper's Reveal) landed.
        reveal_on_chain(&mut d, host(), 777);
        d.owner_tracks_from_chain(&mut shared);
        assert_eq!(
            shared.tracks["r1"],
            json!({"state": "landed", "slot": 777, "source": "chain"})
        );
        // Written once: a later pass changes nothing.
        shared.tracks.insert("r1".into(), json!({"marker": true}));
        d.owner_tracks_from_chain(&mut shared);
        assert_eq!(shared.tracks["r1"], json!({"marker": true}));
    }

    #[test]
    fn an_engine_landing_is_not_overwritten_by_the_chain() {
        let mut d = duty();
        let mut shared = Shared::default();
        let sig = fclient::ports::Signature::default();
        for (id, v) in d.on_outcome(
            &key(),
            &Outcome::Landed {
                slot: 700,
                sig,
                payer: Address::new_from_array([9; 32]),
                versions: 1,
                first_slot: 699,
                already_done: false,
            },
        ) {
            shared.tracks.insert(id, v);
        }
        let engine_track = shared.tracks["r1"].clone();
        assert_eq!(engine_track["state"], "landed");
        reveal_on_chain(&mut d, host(), 700);
        d.owner_tracks_from_chain(&mut shared);
        assert_eq!(
            shared.tracks["r1"], engine_track,
            "the engine's landing keeps its signature"
        );
    }

    #[test]
    fn a_restored_track_answers_again_then_lands_from_the_chain() {
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let (plain, salt, ct) = material();
        j.save_owner_material(&crate::journal::OwnerRow {
            host: host(),
            bell: ARRIVE,
            track: "r7".into(),
            holding: Address::new_from_array([3; 32]).to_string(),
            transit_slot: 0,
            plain: plain.to_vec(),
            salt: salt.to_vec(),
            ct_hash: ct.to_vec(),
        })
        .unwrap();
        // A new process: the API's tracks are empty.
        let mut d = PlayDuty::default();
        d.load_owner_materials(Some(&j)).unwrap();
        let mut shared = Shared::default();
        d.owner_tracks_from_chain(&mut shared);
        assert_eq!(
            shared.tracks["r7"],
            json!({"state": "queued", "restored": true})
        );
        // Told once: a second pass does not reset a newer state.
        shared.tracks.insert("r7".into(), json!({"state": "sent"}));
        d.owner_tracks_from_chain(&mut shared);
        assert_eq!(shared.tracks["r7"]["state"], "sent");
        reveal_on_chain(&mut d, host(), 801);
        d.owner_tracks_from_chain(&mut shared);
        assert_eq!(
            shared.tracks["r7"],
            json!({"state": "landed", "slot": 801, "source": "chain"})
        );
    }

    #[test]
    fn another_march_on_chain_leaves_the_track_alone() {
        let mut d = duty();
        let mut shared = Shared::default();
        reveal_on_chain(&mut d, host() + 1, 900);
        d.owner_tracks_from_chain(&mut shared);
        assert!(shared.tracks.is_empty());
    }
}

/// ⑱: no plaintext Reveal reaches the RPC before THE anchor of its arrival
/// is on chain and this keeper holds T(arrive)'s signature — exercised
/// without a key. drand is the workspace's recorded public quicknet rounds
/// (`fclient::beacon::FixtureDrand`: verified against quicknet's public key,
/// nothing signed); the chain is `FakePort` read only. `plan` never sends:
/// a Reveal write pending in the engine is what would go to the RPC next,
/// so "not pending" (and `FakePort` with nothing simulated or sent) is the
/// invariant at the RPC boundary.
#[cfg(test)]
mod reveal_secrecy_keyfree_tests {
    use super::*;
    use crate::config::KeeperConfig;
    use crate::engine::EngineParams;
    use crate::playindex::DepartRec;
    use crate::testkit::{self, FakePort};
    use base64::Engine as _;
    use fclient::addr::Addresses;
    use fclient::beacon::{fixture_dir, quicknet_info, FixtureDrand};
    use fclient::budgets::Budgets;
    use fclient::clock::SeasonClock;
    use fclient::decode::Season;
    use std::sync::atomic::Ordering;

    /// A recorded quicknet round: T(ARRIVE) of the season below.
    const ROUND: u64 = 32_551_361;
    const ARRIVE: u32 = 200;
    const SEASON: u64 = 7;
    const ORIGIN: (i16, i16) = (2, 0);

    fn program() -> Address {
        Address::new_from_array([0x5F; 32])
    }

    /// A genesis that makes ROUND the first round at or after
    /// bell_end(ARRIVE): T(ARRIVE) = ROUND.
    fn genesis() -> i64 {
        let q = quicknet_info();
        let t = q.genesis_time + (ROUND as i64 - 1) * q.period as i64;
        t - (ARRIVE as i64 + 1) * BELL_SECS
    }

    fn bell_end() -> i64 {
        genesis() + (ARRIVE as i64 + 1) * BELL_SECS
    }

    struct KEnv {
        port: FakePort,
        drand: FixtureDrand,
        season: Season,
        addrs: Addresses,
        cfg: KeeperConfig,
        engine: Engine,
        rounds: Rounds,
        seeds: SeedFinder,
        shared: Shared,
        beacon: BTreeMap<(u32, u8), AnchorInfo>,
        host: u64,
        dep: u32,
        holding: Address,
        m: ([u8; 37], [u8; 32], [u8; 32]),
    }

    impl KEnv {
        fn new() -> KEnv {
            let q = quicknet_info();
            let drand = FixtureDrand::load(&fixture_dir(), q.clone()).expect("recorded rounds");
            assert!(drand.rounds.contains_key(&ROUND), "fixture round {ROUND}");
            let season = testkit::season(genesis(), 1_008, &q);
            let mut cfg = KeeperConfig::new(program(), SEASON, Address::new_from_array([0xBE; 32]));
            cfg.roles = vec!["reveal".into()];
            let budgets =
                Budgets::from_json(&serde_json::from_str(crate::CANONICAL_BUDGETS).unwrap())
                    .unwrap();
            let addrs = Addresses::new(program(), SEASON);
            let host = fclient::addr::host_id(ORIGIN.0 as i32, ORIGIN.1 as i32, 1, 1, 5).unwrap();
            let dep = ARRIVE - 3;
            let p = seal::Plain {
                version: 1,
                host_id: host,
                arrive_bell: ARRIVE,
                dest_p: ORIGIN.0,
                dest_q: ORIGIN.1,
                dest_tile: 5,
                stance: 1,
                ..Default::default()
            };
            let m = (seal::pack(&p), [host as u8; 32], [7; 32]);
            let root = seal::seal_root(&seal::commit(&m.0, &m.1), &m.2);
            let holding = addrs.holding(ORIGIN.0 as i32, ORIGIN.1 as i32, 1);
            let port = FakePort::default();
            port.put(
                holding,
                testkit::acct(
                    program(),
                    testkit::holding(1, 0, (1, host, dep, ARRIVE, root)),
                ),
            );
            KEnv {
                port,
                rounds: Rounds::new(q.public_key),
                drand,
                season,
                addrs,
                cfg,
                engine: Engine::new(budgets, EngineParams::default()),
                seeds: SeedFinder::default(),
                shared: Shared::default(),
                beacon: BTreeMap::new(),
                host,
                dep,
                holding,
                m,
            }
        }

        fn key(&self) -> String {
            format!("reveal:{}:{}", self.host, self.dep)
        }

        fn duty(&self) -> PlayDuty {
            let mut d = PlayDuty::default();
            d.index.departs.insert(
                (self.host, self.dep),
                DepartRec {
                    host: self.host,
                    origin: ORIGIN,
                    origin_tile: 5,
                    depart_bell: self.dep,
                    arrive: ARRIVE,
                    dep_mass: 10,
                    tip: 0,
                    seal_root: [0; 32],
                    commit: [0; 32],
                    seal: [0; 165],
                    slot: 1,
                },
            );
            d
        }

        /// What `/v1/reveal` hands the duty (one owner callback).
        fn owner_callback(&mut self, track: &str) {
            let b = base64::engine::general_purpose::STANDARD;
            self.shared.reveals.push((
                track.into(),
                json!({
                    "holding": self.holding.to_string(), "transit_slot": 0,
                    "plain_b64": b.encode(self.m.0), "salt_b64": b.encode(self.m.1),
                    "ct_hash_b64": b.encode(self.m.2),
                }),
            ));
        }

        fn region() -> u8 {
            ix::region_of(ORIGIN.0 as i32, ORIGIN.1 as i32)
        }

        /// A BellAnchor account as an RPC returns it.
        fn chain_anchor(&self, season_id: u64, bell: u32, owner: Address) {
            self.port.put(
                self.addrs.anchor(ARRIVE, Self::region()),
                testkit::acct(
                    owner,
                    testkit::bell_anchor(season_id, bell, Self::region(), bell_end() + 2, ROUND),
                ),
            );
        }

        async fn try_plan(
            &mut self,
            d: &mut PlayDuty,
            slot: u64,
            now: i64,
            journal: Option<&Journal>,
        ) -> PortResult<()> {
            self.port.set_clock(slot, now);
            let t = Tick {
                slot,
                now,
                season: &self.season,
                clock: SeasonClock::from_season(&self.season),
                addrs: &self.addrs,
                cfg: &self.cfg,
            };
            d.plan(
                &t,
                &self.port,
                &self.drand,
                &mut self.rounds,
                &mut self.engine,
                &self.beacon,
                &mut self.seeds,
                &mut self.shared,
                journal,
                &[],
            )
            .await
        }

        /// keeper-marches: the part of a pass that has only minutes.
        async fn try_marches(
            &mut self,
            d: &mut PlayDuty,
            slot: u64,
            now: i64,
            journal: &Journal,
        ) -> PortResult<()> {
            self.port.set_clock(slot, now);
            let t = Tick {
                slot,
                now,
                season: &self.season,
                clock: SeasonClock::from_season(&self.season),
                addrs: &self.addrs,
                cfg: &self.cfg,
            };
            d.plan_marches(
                &t,
                &self.port,
                &self.drand,
                &mut self.rounds,
                &mut self.engine,
                &self.beacon,
                &mut self.shared,
                Some(journal),
            )
            .await
        }

        /// The cutoff of what was sent, as the keeper sees to it after each
        /// look at the open windows.
        fn guard(&mut self, d: &mut PlayDuty, slot: u64, now: i64) {
            let t = Tick {
                slot,
                now,
                season: &self.season,
                clock: SeasonClock::from_season(&self.season),
                addrs: &self.addrs,
                cfg: &self.cfg,
            };
            d.guard_reveals(&t, &mut self.engine);
        }

        /// The chain is behind a public node.
        fn public() -> KEnv {
            let mut e = KEnv::new();
            e.cfg.feed = crate::config::FeedSource::Rpc;
            e
        }

        /// A march of the first village of `home` within its own province
        /// that arrives in turn `arrive`: in the index, on chain, and its
        /// plan in the journal. Returns the village.
        fn march_from(
            &self,
            d: &mut PlayDuty,
            j: &Journal,
            home: (i16, i16),
            arrive: u32,
        ) -> Address {
            let host = self.march_of(d, j, home, 1, arrive, 10);
            self.addrs.holding_of_host(host).unwrap()
        }

        /// The same with `troops` of the village `site`, whose Citizen has no
        /// other. Returns the march's host.
        fn march_of(
            &self,
            d: &mut PlayDuty,
            j: &Journal,
            home: (i16, i16),
            site: u8,
            arrive: u32,
            troops: u32,
        ) -> u64 {
            let (p, q) = (home.0 as i32, home.1 as i32);
            let host = fclient::addr::host_id(p, q, site, 1, 5).unwrap();
            let plain = seal::pack(&seal::Plain {
                version: 1,
                host_id: host,
                arrive_bell: arrive,
                dest_p: home.0,
                dest_q: home.1,
                dest_tile: 5,
                stance: 1,
                ..Default::default()
            });
            let (salt, dep) = ([3; 32], arrive - 3);
            j.save_plaintext(host, arrive, &plain, &salt).unwrap();
            let mut x = self.duty().index.departs[&(self.host, self.dep)].clone();
            (x.host, x.origin, x.depart_bell, x.arrive) = (host, home, dep, arrive);
            (x.commit, x.dep_mass) = (seal::commit(&plain, &salt), troops);
            d.index.departs.insert((host, dep), x);
            let mut data = testkit::holding(1, 0, (1, host, dep, arrive, [0; 32]));
            let owner = abi::layout::holding::OWNER_CITIZEN;
            testkit::put(&mut data, owner, &host.to_le_bytes());
            let village = self.addrs.holding(p, q, site);
            self.port.put(village, testkit::acct(program(), data));
            host
        }

        /// Three marches of one nation to one place, the largest first; THE
        /// anchor of their turn is on chain.
        fn nation(&self, d: &mut PlayDuty, j: &Journal) -> [u64; 3] {
            self.chain_anchor(SEASON, ARRIVE, program());
            [(2, 30), (3, 20), (1, 10)]
                .map(|(site, troops)| self.march_of(d, j, ORIGIN, site, ARRIVE, troops))
        }

        /// The march of `host` stands in place `i` of its nation, or does not.
        fn stands(&self, d: &PlayDuty, host: u64, i: u8, there: bool) {
            use abi::layout::arrival_slot as s;
            let (p, q) = (ORIGIN.0 as i32, ORIGIN.1 as i32);
            let at = self.addrs.arrival_slot(p, q, ARRIVE, 1, i);
            if !there {
                self.port.accounts.lock().unwrap().remove(&at);
                return;
            }
            let mut x = testkit::arrival_slot(host, false);
            let troops = d.index.departs[&(host, ARRIVE - 3)].dep_mass;
            testkit::put(&mut x, s::CITIZEN_TAG, &host.to_le_bytes());
            testkit::put(&mut x, s::DEP_MASS, &troops.to_le_bytes());
            self.port.put(at, testkit::acct(program(), x));
        }

        /// What is pending goes out, and the program refuses it with `code`.
        async fn refused(
            &mut self,
            d: &mut PlayDuty,
            payers: &mut crate::pools::Payers<testkit::FakeSigner>,
            slot: u64,
            code: u32,
        ) {
            let before = self.port.sent.lock().unwrap().len();
            let mut r = crate::engine::StepReport::default();
            self.engine
                .send(&self.port, payers, None, slot, &mut r)
                .await;
            let sent = self.port.sent.lock().unwrap()[before..].to_vec();
            for t in &sent {
                let status = fclient::ports::Status {
                    slot,
                    err: Some(format!("InstructionError(3, Custom({code}))")),
                    code: Some(code),
                };
                let mut all = self.port.statuses.lock().unwrap();
                all.insert(fclient::tx::signature(t), status);
            }
            let seen = self.engine.poll(&self.port, None, slot).await;
            for (key, o) in seen.outcomes {
                self.outcome(d, &key, o);
            }
        }

        /// The marches whose Reveal is pending.
        fn pending(&self, of: &[u64]) -> Vec<u64> {
            let is = |h: &&u64| self.engine.is_pending(&reveal_key((**h, ARRIVE - 3)));
            of.iter().filter(is).copied().collect()
        }

        /// Nothing reached the RPC: no Reveal write pending, nothing
        /// simulated or sent.
        fn assert_nothing_out(&self, why: &str) {
            assert!(
                !self.engine.is_pending(&self.key()),
                "Reveal pending: {why}"
            );
            assert_eq!(
                self.port.simulated.load(Ordering::SeqCst),
                0,
                "simulated: {why}"
            );
            assert!(self.port.sent.lock().unwrap().is_empty(), "sent: {why}");
        }

        /// One more owner march (another holding site), its Depart in the
        /// index and its own material; nothing of it on chain.
        fn other_march(&self, d: &mut PlayDuty) -> (u64, u32, Value) {
            let host = fclient::addr::host_id(ORIGIN.0 as i32, ORIGIN.1 as i32, 2, 1, 5).unwrap();
            let dep = ARRIVE - 3;
            d.index.departs.insert(
                (host, dep),
                DepartRec {
                    host,
                    origin: ORIGIN,
                    origin_tile: 5,
                    depart_bell: dep,
                    arrive: ARRIVE,
                    dep_mass: 10,
                    tip: 0,
                    seal_root: [0; 32],
                    commit: [0; 32],
                    seal: [0; 165],
                    slot: 1,
                },
            );
            let p = seal::Plain {
                version: 1,
                host_id: host,
                arrive_bell: ARRIVE,
                dest_p: ORIGIN.0,
                dest_q: ORIGIN.1,
                dest_tile: 6,
                stance: 1,
                ..Default::default()
            };
            let b = base64::engine::general_purpose::STANDARD;
            let item = json!({
                "holding": self.addrs.holding(ORIGIN.0 as i32, ORIGIN.1 as i32, 2).to_string(),
                "transit_slot": 0, "plain_b64": b.encode(seal::pack(&p)),
                "salt_b64": b.encode([host as u8; 32]), "ct_hash_b64": b.encode([8u8; 32]),
            });
            (host, dep, item)
        }

        /// An engine outcome of the Reveal write `key`, applied as the
        /// keeper applies it (no signature is made: a placeholder value).
        fn outcome(&mut self, d: &mut PlayDuty, key: &str, o: Outcome) {
            for (id, v) in d.on_outcome(key, &o) {
                self.shared.tracks.insert(id, v);
            }
        }

        fn track(&self, id: &str) -> Value {
            self.shared.tracks.get(id).cloned().unwrap_or(Value::Null)
        }

        fn reveal_writes(&self) -> usize {
            self.engine
                .pending_keys()
                .iter()
                .filter(|k| k.starts_with("reveal:"))
                .count()
        }
    }

    fn temp_journal(tag: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!(
            "wylls-r18-secrecy-{tag}-{}-{}.db",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ))
    }

    /// No anchor; then THE anchor on chain while drand has not served
    /// T(arrive) (held); then the round: the Reveal goes, once.
    #[tokio::test]
    async fn held_until_the_anchor_and_its_round() {
        let mut e = KEnv::new();
        let mut d = e.duty();
        e.owner_callback("t1");
        let held = e.drand.rounds.remove(&ROUND).unwrap();
        for (slot, now) in [
            (50, bell_end() - 570),
            (60, bell_end() + 2),
            (70, bell_end() + 30),
        ] {
            e.try_plan(&mut d, slot, now, None).await.unwrap();
            e.assert_nothing_out(&format!("no anchor at {now}"));
        }
        e.chain_anchor(SEASON, ARRIVE, program());
        for slot in [80, 90] {
            e.try_plan(&mut d, slot, bell_end() + 40, None)
                .await
                .unwrap();
            e.assert_nothing_out("anchor on chain, T(arrive) not served by drand");
        }
        e.drand.rounds.insert(ROUND, held);
        e.try_plan(&mut d, 100, bell_end() + 50, None)
            .await
            .unwrap();
        assert!(
            e.engine.is_pending(&e.key()),
            "anchor and round: the Reveal goes"
        );
        assert_eq!(e.reveal_writes(), 1);
    }

    /// A served round that does not verify is no publication either.
    #[tokio::test]
    async fn a_round_that_does_not_verify_is_held() {
        let mut e = KEnv::new();
        let mut d = e.duty();
        e.owner_callback("t1");
        e.chain_anchor(SEASON, ARRIVE, program());
        let mut bad = e.drand.rounds[&ROUND];
        bad.sig48[5] ^= 1;
        e.drand.rounds.insert(ROUND, bad);
        e.try_plan(&mut d, 50, bell_end() + 30, None).await.unwrap();
        e.assert_nothing_out("a forged T(arrive)");
        assert!(e.rounds.bad >= 1);
    }

    /// An account at the anchor's address that is not THE anchor of this
    /// season, bell and program (a stale or lying read) holds the material.
    #[tokio::test]
    async fn a_stale_or_foreign_anchor_read_is_no_anchor() {
        for (season_id, bell, owner, why) in [
            (SEASON + 1, ARRIVE, program(), "another season"),
            (SEASON, ARRIVE - 1, program(), "another bell"),
            (
                SEASON,
                ARRIVE,
                Address::new_from_array([0x11; 32]),
                "another owner",
            ),
        ] {
            let mut e = KEnv::new();
            let mut d = e.duty();
            e.owner_callback("t1");
            e.chain_anchor(season_id, bell, owner);
            for slot in [50, 60] {
                e.try_plan(&mut d, slot, bell_end() + 30, None)
                    .await
                    .unwrap();
                e.assert_nothing_out(why);
            }
        }
    }

    /// The RPC does not answer (feed and account reads): the tick fails,
    /// nothing goes; it answers again: the Reveal goes.
    #[tokio::test]
    async fn a_read_failure_sends_nothing() {
        let mut e = KEnv::new();
        let mut d = e.duty();
        e.owner_callback("t1");
        e.chain_anchor(SEASON, ARRIVE, program());
        e.port.fail_reads.store(true, Ordering::SeqCst);
        for slot in [50, 60] {
            assert!(e
                .try_plan(&mut d, slot, bell_end() + 30, None)
                .await
                .is_err());
            e.assert_nothing_out("reads failing");
        }
        e.port.fail_reads.store(false, Ordering::SeqCst);
        e.try_plan(&mut d, 70, bell_end() + 40, None).await.unwrap();
        assert!(e.engine.is_pending(&e.key()));
    }

    /// keeper-marches: forty marches to forty places are looked at in five
    /// reads (one place after the other took eighty, while the windows ran),
    /// and a read that fails is made again and does not end the pass.
    #[tokio::test]
    async fn fkc_marches_the_marches_of_a_turn_are_read_together() {
        use permutation_rules::frontier::geometry::ring_provinces;
        for fails in [0, 2] {
            let mut e = KEnv::new();
            let mut d = PlayDuty::default();
            let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
            for c in (2..5).flat_map(ring_provinces).take(40) {
                e.march_from(&mut d, &j, (c.p as i16, c.q as i16), ARRIVE);
            }
            for r in 0..abi::REGIONS {
                let x = testkit::bell_anchor(SEASON, ARRIVE, r, bell_end() + 2, ROUND);
                let at = e.addrs.anchor(ARRIVE, r);
                e.port.put(at, testkit::acct(program(), x));
            }
            e.port.fail_first.store(fails, Ordering::SeqCst);
            e.try_marches(&mut d, 50, bell_end() + 10, &j)
                .await
                .unwrap();
            assert_eq!(e.reveal_writes(), 40);
            assert_eq!(e.port.take_calls().len() as u64, 5 * (fails + 1));
        }
    }

    /// keeper-marches: a march whose turn has no anchor yet is not looked at
    /// in the part of a pass that has only minutes (after a stop hundreds of
    /// them are in the air). It is counted: that anchor opens its window.
    #[tokio::test]
    async fn fkc_marches_only_open_windows_are_looked_at() {
        let mut e = KEnv::new();
        let mut d = PlayDuty::default();
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let due = e.march_from(&mut d, &j, ORIGIN, ARRIVE);
        let later = e.march_from(&mut d, &j, (0, 2), ARRIVE + 1);
        e.chain_anchor(SEASON, ARRIVE, program());
        e.try_marches(&mut d, 50, bell_end() + 10, &j)
            .await
            .unwrap();
        assert_eq!(e.reveal_writes(), 1);
        assert_eq!(e.port.reads_of(&due), 1);
        assert_eq!(e.port.reads_of(&later), 0);
        for r in 0..abi::REGIONS {
            // (that turn has not ended)
            assert_eq!(e.port.reads_of(&e.addrs.anchor(ARRIVE + 1, r)), 0);
        }
        assert_eq!(d.waiting(), [(ARRIVE, 1), (ARRIVE + 1, 1)].into());
        let key = e.engine.pending_keys().remove(0);
        e.outcome(&mut d, &key, landed(51));
        assert_eq!(d.waiting(), [(ARRIVE + 1, 1)].into());
    }

    /// keeper-marches: on a public node the marches of one nation to one place
    /// go out one after the other, the largest first: the next when the last
    /// one stands in its place, ten seconds before its status is final. All at
    /// once they landed in any order, most were refused (`SlotMoved`), and
    /// that was known when the pass had gone on.
    #[tokio::test]
    async fn fkc_marches_of_one_nation_go_one_by_one_on_a_public_node() {
        let mut e = KEnv::public();
        let mut d = PlayDuty::default();
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let m = e.nation(&mut d, &j);
        let [first, second, third] = m;
        // After each look: which stands where (or no longer does), which are
        // pending, how many are still to be revealed.
        type Look<'a> = (Option<(u64, u8, bool)>, &'a [u64], usize);
        let looks: [Look; 7] = [
            (None, &[first], 3),
            (None, &[first], 3),
            (Some((first, 0, true)), &[first, second], 2),
            // (the fork it stood on is gone, then it is there again)
            (Some((first, 0, false)), &[first, second], 3),
            (Some((first, 0, true)), &[first, second], 2),
            (Some((second, 1, true)), &m, 1),
            (Some((third, 2, true)), &m, 0),
        ];
        for (i, (change, pending, left)) in looks.into_iter().enumerate() {
            if let Some((host, place, there)) = change {
                e.stands(&d, host, place, there);
            }
            let (slot, now) = (50 + 8 * i as u64, bell_end() + 10 + 2 * i as i64);
            e.try_marches(&mut d, slot, now, &j).await.unwrap();
            assert_eq!(e.pending(&m), pending, "look {i}");
            assert_eq!(d.to_reveal, left, "look {i}");
        }
        assert!(d.waiting().is_empty());

        // On a chain of its own all go at once, each to its place.
        let (mut e, mut d) = (KEnv::new(), PlayDuty::default());
        let m = e.nation(&mut d, &j);
        e.try_marches(&mut d, 50, bell_end() + 10, &j)
            .await
            .unwrap();
        assert_eq!(e.pending(&m), m);
    }

    /// keeper-marches: when a window closes, a march that stands in its place
    /// is not lost, though the feed has not shown it yet; and of one that was
    /// sent the chain will say what became of it.
    #[tokio::test]
    async fn fkc_marches_only_what_was_not_sent_is_missed_at_once() {
        let mut e = KEnv::public();
        let mut d = PlayDuty::default();
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let [first, second, third] = e.nation(&mut d, &j);
        e.try_marches(&mut d, 50, bell_end() + 10, &j)
            .await
            .unwrap();
        e.stands(&d, first, 0, true);
        let mut payers = testkit::fake_payers(&e.cfg, &Budgets::canonical());
        for a in payers.reveal.addresses() {
            payers.set_balance(a, 1_000_000_000_000);
        }
        for (slot, secs) in [(58, 12), (9_000, 700)] {
            e.try_marches(&mut d, slot, bell_end() + secs, &j)
                .await
                .unwrap();
            e.guard(&mut d, slot, bell_end() + secs);
            // (what is pending goes out, and nothing is heard of it)
            let mut r = crate::engine::StepReport::default();
            e.engine
                .send(&e.port, &mut payers, None, slot, &mut r)
                .await;
        }
        let missed = [first, second, third].map(|h| d.transits[&(h, ARRIVE - 3)].missed);
        assert_eq!(missed, [false, false, true]);
        assert_eq!((d.stats.reveals_missed, d.to_reveal), (1, 0));
        let (close, clock) = (bell_end() + 602, SeasonClock::from_season(&e.season));
        assert_eq!(clock.reveal_close(ARRIVE, bell_end() + 2), close);
        assert_eq!(
            (d.lost.clone(), d.undecided),
            (vec![Some(close)], Some(close))
        );
        // (one of them was somebody else's, the other never landed)
        for host in [first, second] {
            let dead = Outcome::Dead {
                reason: "reveal cutoff".into(),
                code: None,
            };
            e.outcome(&mut d, &reveal_key((host, ARRIVE - 3)), dead);
        }
        assert_eq!(d.stats.reveals_missed, 2);
        assert!(!d.transits[&(first, ARRIVE - 3)].missed);
        assert_eq!(d.lost, [Some(close), None]);
    }

    /// keeper-silent: another keeper's Reveals took a march's place each time
    /// it was sent. It is not sent any more, and that is said.
    #[tokio::test]
    async fn fkc_marches_one_refused_too_often_counts_as_lost() {
        let mut e = KEnv::public();
        let mut d = PlayDuty::default();
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        let [first, ..] = e.nation(&mut d, &j);
        e.try_marches(&mut d, 50, bell_end() + 10, &j)
            .await
            .unwrap();
        for n in 1..=SLOT_MOVED_RETRIES + 3 {
            let moved = Outcome::Failed {
                code: Some(abi::err::SLOT_MOVED),
                err: "SlotMoved".into(),
                slot: 60,
            };
            e.outcome(&mut d, &reveal_key((first, ARRIVE - 3)), moved);
            assert_eq!(d.lost.len(), usize::from(n > SLOT_MOVED_RETRIES));
        }
    }

    /// keeper-silent: the program refuses a Reveal for good. That is said once
    /// for each march; that stronger marches have its nation's places is the
    /// game's rule, and says nothing about the keeper.
    #[tokio::test]
    async fn fkc_marches_one_the_program_refuses_is_said() {
        for (code, said) in [
            (
                frontier_abi::error::FrontierError::Path.code(),
                vec!["Path"],
            ),
            (6_999, vec!["error 6999"]),
            (abi::err::QUOTA_REFUSED, vec![]),
            (abi::err::NO_ANCHOR, vec![]),
        ] {
            let mut e = KEnv::public();
            let mut d = PlayDuty::default();
            let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
            let [first, ..] = e.nation(&mut d, &j);
            e.try_marches(&mut d, 50, bell_end() + 10, &j)
                .await
                .unwrap();
            for _ in 0..2 {
                let (code, err, slot) = (Some(code), "refused".to_string(), 60);
                let no = Outcome::Failed { code, err, slot };
                e.outcome(&mut d, &reveal_key((first, ARRIVE - 3)), no);
            }
            assert_eq!(d.refusals, said);
            assert!(d.lost.is_empty(), "{code}");
        }
    }

    /// keeper-silent: drand has published the round and a march's sealed orders
    /// do not open with it: no Reveal can be made. That is said, once. With the
    /// orders from the village itself there is nothing to say.
    #[tokio::test]
    async fn fkc_marches_orders_nobody_can_open_are_said() {
        for from_the_village in [false, true] {
            let mut e = KEnv::public();
            let mut d = e.duty();
            let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
            e.chain_anchor(SEASON, ARRIVE, program());
            if from_the_village {
                e.owner_callback("t1");
                let now = bell_end() - 60;
                e.try_plan(&mut d, 40, now, Some(&j)).await.unwrap();
                assert!(d.refusals.is_empty(), "drand's round is not out");
            }
            for slot in [50, 60] {
                let now = bell_end() + slot as i64 / 4;
                e.try_marches(&mut d, slot, now, &j).await.unwrap();
            }
            let said: &[&str] = match from_the_village {
                false => &["its orders cannot be opened"],
                true => &[],
            };
            assert_eq!(d.refusals, said);
            assert_eq!(d.stats.bad_seals, 1);
        }
    }

    /// keeper-marches: a wallet that cannot pay for what a Reveal creates, and
    /// what that says about the march: nothing. It was given up at the first
    /// refusal. Now it goes out again, and refused for the third time it holds
    /// the others of its nation back no longer.
    #[tokio::test]
    async fn fkc_marches_a_wallet_that_is_short_costs_no_march() {
        for code in [abi::err::INSUFFICIENT, 1] {
            let mut e = KEnv::public();
            let mut d = PlayDuty::default();
            let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
            let [first, second, third] = e.nation(&mut d, &j);
            let mut payers = testkit::fake_payers(&e.cfg, &Budgets::canonical());
            for a in payers.reveal.addresses() {
                payers.set_balance(a, 1_000_000_000_000);
            }
            let mut went = vec![];
            for slot in (50..85).step_by(7) {
                let now = bell_end() + slot as i64 / 4;
                e.try_marches(&mut d, slot, now, &j).await.unwrap();
                assert_eq!(d.to_reveal, 3, "{code}");
                went.push(e.pending(&[first, second, third]));
                e.refused(&mut d, &mut payers, slot, code).await;
            }
            // (after the third refusal it waits for eight slots)
            let want = [[first], [first], [first], [second], [first]];
            assert_eq!(went, want, "{code}");
            assert!(d.transits.values().all(|s| !s.refused));
        }
    }

    /// keeper-marches: drand has published the round of an open window and
    /// does not serve it yet. The keeper took that for "nothing to reveal" and
    /// went on to duties that take minutes.
    #[tokio::test]
    async fn fkc_marches_a_round_not_served_yet_is_waited_for() {
        let mut e = KEnv::public();
        let mut d = PlayDuty::default();
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        e.nation(&mut d, &j);
        let held = e.drand.rounds.remove(&ROUND).unwrap();
        // (and one whose plan this keeper's journal does not have)
        let other = Journal::open(std::path::Path::new(":memory:")).unwrap();
        e.march_of(&mut d, &other, (0, 2), 4, ARRIVE, 40);
        let at = bell_end() + 10;
        e.try_marches(&mut d, 50, at, &j).await.unwrap();
        assert_eq!((d.to_reveal, e.reveal_writes()), (4, 0));
        e.drand.rounds.insert(ROUND, held);
        e.try_marches(&mut d, 58, at + 2, &j).await.unwrap();
        assert_eq!((d.to_reveal, e.reveal_writes()), (3, 1));
    }

    /// keeper-marches: a keeper that has not read what happened since does not
    /// count a march as missed whose window is closed: it was revealed, and
    /// its place is gone. Once the history is read, that is judged.
    #[tokio::test]
    async fn fkc_marches_what_is_known_from_before_misses_no_march() {
        let mut e = KEnv::public();
        let mut d = PlayDuty::default();
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        e.nation(&mut d, &j);
        for (slot, stale, missed) in [(50, true, 0), (60, false, 3)] {
            d.stale = stale;
            e.try_marches(&mut d, slot, bell_end() + 1_000, &j)
                .await
                .unwrap();
            assert_eq!(d.stats.reveals_missed, missed);
            assert_eq!((d.to_reveal, e.reveal_writes()), (0, 0));
        }
    }

    /// keeper-marches: forty marches are settled with the reads of one: what
    /// each is looked at for was a call of its own.
    #[tokio::test]
    async fn fkc_marches_the_marches_of_a_turn_are_settled_together() {
        use permutation_rules::frontier::geometry::ring_provinces;
        let mut calls = vec![];
        for n in [1, 40] {
            let mut e = KEnv::public();
            e.cfg.roles = vec!["settle".into()];
            let mut d = PlayDuty::default();
            let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
            for c in (2..5).flat_map(ring_provinces).take(n) {
                let home = (c.p as i16, c.q as i16);
                let village = e.march_from(&mut d, &j, home, ARRIVE);
                let mut data = e.port.accounts.lock().unwrap()[&village].data.clone();
                data[abi::layout::holding::TRANSIT + abi::layout::transit::STATE] = 2;
                e.port.put(village, testkit::acct(program(), data));
                let province = testkit::province(ARRIVE + 1, &[]);
                let at = e.addrs.province(c.p, c.q);
                e.port.put(at, testkit::acct(program(), province));
                d.index.touched.insert(home);
            }
            for r in 0..abi::REGIONS {
                let x = testkit::bell_anchor(SEASON, ARRIVE, r, bell_end() + 2, ROUND);
                let at = e.addrs.anchor(ARRIVE, r);
                e.port.put(at, testkit::acct(program(), x));
            }
            // (the window of ten minutes, and ten more)
            for (slot, secs, settled) in [(50, 1_190, 0), (5_000, 1_210, n)] {
                e.port.take_calls();
                let now = bell_end() + secs;
                e.try_plan(&mut d, slot, now, Some(&j)).await.unwrap();
                let keys = e.engine.pending_keys();
                let of = keys.iter().filter(|k| k.starts_with("settle:"));
                assert_eq!(of.count(), settled);
            }
            calls.push(e.port.take_calls().len());
        }
        // (240 accounts, a hundred in a call)
        assert_eq!(calls[1], calls[0] + 2, "{calls:?}");
    }

    /// keeper-marches: an anchor that is not there is asked for once, until
    /// there may be new ones: the looks are two seconds apart, and after a
    /// stop hundreds of anchors are missing.
    #[tokio::test]
    async fn fkc_marches_a_missing_anchor_is_asked_for_once_a_pass() {
        let mut e = KEnv::public();
        let mut d = PlayDuty::default();
        let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
        e.march_from(&mut d, &j, ORIGIN, ARRIVE);
        let anchor = e.addrs.anchor(ARRIVE, KEnv::region());
        for (i, asked) in [1, 1, 2, 2].into_iter().enumerate() {
            if i == 2 {
                d.new_anchors();
            }
            let (slot, now) = (50 + 8 * i as u64, bell_end() + 10 + 2 * i as i64);
            e.try_marches(&mut d, slot, now, &j).await.unwrap();
            assert_eq!(e.port.reads_of(&anchor), asked);
        }
    }

    /// The journal's owner material cannot be read (a journal opened whole
    /// whose table is gone at the first tick; `Journal::open_existing`
    /// refuses one already missing it at start): the tick fails before
    /// anything is planned, even with the anchor and the round in hand.
    #[tokio::test]
    async fn an_unreadable_journal_sends_nothing() {
        let path = temp_journal("unreadable");
        Journal::open(&path).unwrap();
        let j = Journal::open_existing(&path).unwrap();
        rusqlite::Connection::open(&path)
            .unwrap()
            .execute_batch("ALTER TABLE owner_material RENAME TO owner_material_gone;")
            .unwrap();
        assert!(Journal::open_existing(&path).is_err(), "refused at start");
        let mut e = KEnv::new();
        let mut d = e.duty();
        e.owner_callback("t1");
        e.chain_anchor(SEASON, ARRIVE, program());
        let r = e.try_plan(&mut d, 50, bell_end() + 30, Some(&j)).await;
        assert!(r.is_err(), "an unreadable journal stops the tick");
        e.assert_nothing_out("journal unreadable");
        let _ = std::fs::remove_file(&path);
    }

    /// The duty's own journal write of the material is interrupted (an
    /// INSERT that aborts): the material still waits for the anchor, and
    /// nothing goes before it.
    #[tokio::test]
    async fn an_interrupted_journal_write_still_waits_for_the_anchor() {
        let path = temp_journal("write");
        Journal::open(&path).unwrap();
        rusqlite::Connection::open(&path)
            .unwrap()
            .execute_batch(
                "CREATE TRIGGER fail_owner_material BEFORE INSERT ON owner_material
                 BEGIN SELECT RAISE(ABORT, 'interrupted'); END;",
            )
            .unwrap();
        let j = Journal::open_existing(&path).unwrap();
        let mut e = KEnv::new();
        let mut d = e.duty();
        e.owner_callback("t1");
        e.try_plan(&mut d, 50, bell_end() + 30, Some(&j))
            .await
            .unwrap();
        e.assert_nothing_out("write interrupted, no anchor");
        assert!(j.owner_materials().unwrap().is_empty());
        e.chain_anchor(SEASON, ARRIVE, program());
        e.try_plan(&mut d, 60, bell_end() + 40, Some(&j))
            .await
            .unwrap();
        assert!(e.engine.is_pending(&e.key()));
        let _ = std::fs::remove_file(&path);
    }

    /// Restart and duplicate callbacks: the owner calls back twice, the
    /// keeper restarts from its journal (a new duty, engine and round cache),
    /// the owner calls back again; nothing goes before THE anchor, and one
    /// Reveal write once it lands.
    #[tokio::test]
    async fn restart_and_duplicate_callbacks_send_one_reveal_after_the_anchor() {
        let path = temp_journal("restart");
        {
            let j = Journal::open(&path).unwrap();
            let mut e = KEnv::new();
            let mut d = e.duty();
            e.owner_callback("t1");
            e.owner_callback("t2");
            e.try_plan(&mut d, 50, bell_end() + 30, Some(&j))
                .await
                .unwrap();
            e.assert_nothing_out("before the restart");
            assert_eq!(j.owner_materials().unwrap().len(), 1, "one row per march");
        }
        let j = Journal::open_existing(&path).unwrap();
        let mut e = KEnv::new();
        let mut d = e.duty();
        for slot in [60, 70] {
            e.try_plan(&mut d, slot, bell_end() + 40, Some(&j))
                .await
                .unwrap();
            e.assert_nothing_out("restored, no anchor");
        }
        e.owner_callback("t3");
        e.try_plan(&mut d, 80, bell_end() + 45, Some(&j))
            .await
            .unwrap();
        e.assert_nothing_out("a third callback, no anchor");
        e.chain_anchor(SEASON, ARRIVE, program());
        e.try_plan(&mut d, 90, bell_end() + 50, Some(&j))
            .await
            .unwrap();
        assert!(e.engine.is_pending(&e.key()));
        e.owner_callback("t4");
        e.try_plan(&mut d, 100, bell_end() + 55, Some(&j))
            .await
            .unwrap();
        assert_eq!(e.reveal_writes(), 1, "one Reveal write per march");
        assert_eq!(d.stats.reveals_sent, 1);
        let _ = std::fs::remove_file(&path);
    }

    fn landed(slot: u64) -> Outcome {
        Outcome::Landed {
            slot,
            sig: fclient::ports::Signature::default(),
            payer: Address::new_from_array([9; 32]),
            versions: 1,
            first_slot: slot - 1,
            already_done: false,
        }
    }

    /// Duplicate owner callbacks of one march (two tracks for the same
    /// material): before THE anchor nothing goes and neither track moves;
    /// with it, one Reveal write and both tracks say `sent`, then the one
    /// landing; a callback after the landing answers it at once; another
    /// march's track is never touched, and its own expiry leaves this one's
    /// landing alone.
    #[tokio::test]
    async fn duplicate_callbacks_of_one_march_answer_its_one_result() {
        let mut e = KEnv::new();
        let mut d = e.duty();
        // drand has not served T(arrive) yet (the keeper caches a round it
        // verified, so it is held from the start).
        let held = e.drand.rounds.remove(&ROUND).unwrap();
        e.owner_callback("t1");
        e.try_plan(&mut d, 50, bell_end() + 20, None).await.unwrap();
        e.owner_callback("t2");
        e.try_plan(&mut d, 60, bell_end() + 25, None).await.unwrap();
        e.assert_nothing_out("duplicates before the anchor");
        assert_eq!((e.track("t1"), e.track("t2")), (Value::Null, Value::Null));
        // Another march, its own track.
        let (h2, dep2, item) = e.other_march(&mut d);
        e.shared.reveals.push(("u1".into(), item));
        e.chain_anchor(SEASON, ARRIVE, program());
        e.try_plan(&mut d, 70, bell_end() + 30, None).await.unwrap();
        e.assert_nothing_out("anchor, round held");
        e.drand.rounds.insert(ROUND, held);
        e.try_plan(&mut d, 80, bell_end() + 40, None).await.unwrap();
        assert_eq!(
            e.reveal_writes(),
            1,
            "one Reveal write for the duplicated march"
        );
        assert!(e.engine.is_pending(&e.key()));
        assert_eq!(e.track("t1"), json!({"state": "sent"}));
        assert_eq!(e.track("t2"), json!({"state": "sent"}));
        assert_eq!(e.track("u1"), Value::Null, "the other march was not sent");
        let key = e.key();
        e.outcome(&mut d, &key, landed(901));
        let want = e.track("t1");
        assert_eq!(want["state"], "landed");
        assert_eq!(want["slot"], 901);
        assert_eq!(e.track("t2"), want, "the earlier track answers the landing");
        assert_eq!(e.track("u1"), Value::Null);
        // A callback after the landing (a resend): the result at once, no
        // second Reveal.
        e.owner_callback("t3");
        e.try_plan(&mut d, 90, bell_end() + 50, None).await.unwrap();
        assert_eq!(e.track("t3"), want);
        assert_eq!(d.stats.reveals_sent, 1);
        // The other march expires: its track only; a landed march stays.
        e.outcome(
            &mut d,
            &format!("reveal:{h2}:{dep2}"),
            Outcome::Dead {
                reason: "reveal cutoff".into(),
                code: None,
            },
        );
        assert_eq!(e.track("u1")["state"], "expired");
        for t in ["t1", "t2", "t3"] {
            assert_eq!(e.track(t), want, "{t}");
        }
        e.outcome(
            &mut d,
            &key,
            Outcome::Dead {
                reason: "late".into(),
                code: None,
            },
        );
        for t in ["t1", "t2", "t3"] {
            assert_eq!(e.track(t), want, "{t}: a landed march is not expired after");
        }
    }

    /// keeper-pace: a write whose reckoned deadline came while the window
    /// was open. The march was counted as missed and never tried again.
    #[tokio::test]
    async fn fkc_pace_a_march_past_its_reckoned_deadline_is_sent_again() {
        let mut e = KEnv::new();
        let mut d = e.duty();
        e.owner_callback("t1");
        e.chain_anchor(SEASON, ARRIVE, program());
        let close = SeasonClock::from_season(&e.season).reveal_close(ARRIVE, bell_end() + 2);
        let key = e.key();
        for (slot, now) in [(50, close - 240), (650, close - 97), (1_000, close - 13)] {
            e.try_plan(&mut d, slot, now, None).await.unwrap();
            assert!(e.engine.is_pending(&key), "{} s left", close - now);
            assert_eq!(e.track("t1")["state"], "sent");
            // (the engine lets go of the write and says so)
            e.engine.cancel(&key, CancelReason::ChainStateObserved);
            let (reason, code) = ("deadline".into(), None);
            e.outcome(&mut d, &key, Outcome::Dead { reason, code });
            assert_eq!(d.stats.reveals_missed, 0);
        }
        // The window has closed: missed, once.
        for (slot, now) in [(1_100, close + 1), (1_150, close + 13)] {
            e.try_plan(&mut d, slot, now, None).await.unwrap();
            assert!(!e.engine.is_pending(&key));
            assert_eq!(d.stats.reveals_missed, 1);
            assert_eq!(e.track("t1")["state"], "expired");
        }
    }

    /// A restart (a new process: new duty, engine, API state): every track
    /// acknowledged before it answers again — `queued` while the march waits
    /// — and all of them take the march's landing seen on chain; nothing
    /// goes before THE anchor.
    #[tokio::test]
    async fn every_track_of_a_march_survives_a_restart() {
        let path = temp_journal("tracks");
        {
            let j = Journal::open(&path).unwrap();
            let mut e = KEnv::new();
            let mut d = e.duty();
            e.owner_callback("r1");
            e.try_plan(&mut d, 50, bell_end() + 20, Some(&j))
                .await
                .unwrap();
            e.owner_callback("r2");
            e.try_plan(&mut d, 60, bell_end() + 25, Some(&j))
                .await
                .unwrap();
            e.assert_nothing_out("before the restart");
            let rows = j.owner_materials().unwrap();
            assert_eq!(rows.len(), 1);
            assert_eq!(
                rows[0].track, "r2",
                "the material row keeps the latest track"
            );
            let tracks: Vec<String> = j.owner_tracks().unwrap().into_iter().map(|t| t.0).collect();
            assert_eq!(tracks, vec!["r1".to_string(), "r2".to_string()]);
        }
        let j = Journal::open_existing(&path).unwrap();
        let mut e = KEnv::new();
        let mut d = e.duty();
        e.try_plan(&mut d, 70, bell_end() + 30, Some(&j))
            .await
            .unwrap();
        e.assert_nothing_out("restored, no anchor");
        let q = json!({"state": "queued", "restored": true});
        assert_eq!((e.track("r1"), e.track("r2")), (q.clone(), q));
        // Revealed (by another keeper) and seen on chain.
        d.index.slots.insert(
            (ORIGIN.0, ORIGIN.1, ARRIVE, 1, 0),
            crate::playindex::RevealRec {
                dest: ORIGIN,
                arrive: ARRIVE,
                faction: 1,
                i: 0,
                host: e.host,
                displaced: None,
                beneficiary: Address::new_from_array([4; 32]),
                slot: 950,
                created_day: false,
            },
        );
        e.try_plan(&mut d, 80, bell_end() + 40, Some(&j))
            .await
            .unwrap();
        let want = json!({"state": "landed", "slot": 950, "source": "chain"});
        assert_eq!((e.track("r1"), e.track("r2")), (want.clone(), want));
        e.assert_nothing_out("revealed on chain: this keeper sends none");
        let _ = std::fs::remove_file(&path);
    }

    /// An older journal (no `owner_track` table): its material rows' tracks
    /// are carried over when it is opened.
    #[test]
    fn an_older_journal_keeps_its_tracks() {
        let path = temp_journal("older");
        {
            let j = Journal::open(&path).unwrap();
            j.save_owner_material(&crate::journal::OwnerRow {
                host: 5,
                bell: 9,
                track: "r7".into(),
                holding: Address::new_from_array([2; 32]).to_string(),
                transit_slot: 0,
                plain: vec![0; 37],
                salt: vec![0; 32],
                ct_hash: vec![0; 32],
            })
            .unwrap();
        }
        rusqlite::Connection::open(&path)
            .unwrap()
            .execute_batch("DROP TABLE owner_track;")
            .unwrap();
        let j = Journal::open_existing(&path).unwrap();
        assert_eq!(j.owner_tracks().unwrap(), vec![("r7".to_string(), 5, 9)]);
        let _ = std::fs::remove_file(&path);
    }
}
