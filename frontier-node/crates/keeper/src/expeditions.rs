//! Rim → wide expeditions on a devnet wide season (devnet runbook gap P13;
//! the playable lane 0x4804, feature `playable-lane`). Role `expeditions`:
//! the production form of the local TEST runner's origin and destination
//! drivers (`itest::origin_driver`, `itest::destination_driver`), with the
//! same instructions and checks ([`crate::expedition_steps`], one copy).
//!
//! After a player's ExpeditionDepart (the 0x4804 wrapper, kind 0) every later
//! step is permissionless (the fee payer is the only signer), and keeper A
//! sends it from its own pools:
//!
//! | step | who | when (read from the chain each scan) |
//! |---|---|---|
//! | the origin's departure bell: GatherClash (no arrivals), ResolveFromInputs | keeper A's `gather` / `resolve` roles | this role hands the bell to the play duty (`PlayDuty::expedition_bells`): the skip run stops before it and the bell is resolved as a clash bell (the Depart's pending Spend makes it NotQuiet) |
//! | anchors and seeds of every bell and region | keeper A's `beacon` role | as for every bell |
//! | **ExpeditionSettleOrigin** (kind 1) | this role | the bridge transit `Departed` and the home resolved past `depart_bell` |
//! | **ExpeditionReveal** (kind 2) | this role, class W, first in the pass ([`ExpeditionDuty::plan_reveals`]) | no landed Reveal, `T(arrive)` published: the seal opened from that PUBLIC round (anyone can, once it is out), never at or after `A + W − 2` slots of THE anchor of `(arrive, region)`. The origin's steps are not waited for: the program takes a Reveal of a march that still stands `Departed`, and a home that is turns behind settles it after the window. A seal that does not open, a closed window, four places with larger marches or a refusal: the Reveal is given up (the settlement judges it) |
//! | the destination's catch-up: quiet wide **Resolve** of each bell from its `resolved_next` | this role | THE anchor present, its window closed, the seed on chain (bounded: [`MAX_CATCH_UP_BELLS`]) |
//! | **ExpeditionGather** (kind 3) of the arrival bell (and of an earlier bell with arrivals) | this role | window closed, positions not all scanned; packet-sized batches |
//! | the wide **Resolve** of the arrival bell | this role | all positions gathered, the seed on chain |
//! | **SettleMember** (kind 6) | this role | resolved, `close + SETTLE_AFTER_CLOSE_SECS` passed, a member fate (Stays, Withdrew, Bounced, Retreated, Destroyed) |
//!
//! The evidence (the landed Depart and Reveal) comes from the transactions
//! the feed index saw with the transit's PS2 146 / 147 records
//! ([`crate::playindex::ExpTrack`], P10), checked against the chain's bridge
//! record (`expedition_steps::evidence_of`) before anything is planned.
//!
//! **Idempotent restarts.** Nothing is kept but the feed index (rebuilt from
//! cursor 0) and the engine's journal; every step is planned from fresh chain
//! reads and keyed by its object (`exp-origin:<transit>:<bell>`,
//! `exp-reveal:<transit>:<arrive>`, `exp-gather:<P>,<Q>:<bell>:<start>`,
//! `exp-resolve:<P>,<Q>:<bell>`, `exp-settle:<transit>:<arrive>`), so a
//! restarted keeper re-plans exactly what is still due. A step the program
//! refuses stops that transit (never resent in a loop) until the feed shows
//! another record of it: the step came from somebody else, or the next march
//! left from the same slot. A Reveal given up stops nothing else.
//!
//! **Who pays.** keeper A's pools (classes D and W), like every play role:
//! fees, the rent of the ArrivalSlot / ArrivalDay / ClashInputs this role
//! creates (returned to the payer by the settlement's rules). The player pays
//! only the Depart.
use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use fclient::abi::{err, Class};
use fclient::decode::{AnchorArchive, BellAnchor, Province};
use fclient::ix::SeedSource;
use fclient::ports::{Account, ChainPort, DrandPort, PortResult};
use frontier_abi::addr::{day_of, AddrCtx};
use frontier_abi::world_index::{
    arrival::{
        arrival_day_address, arrival_slot_address, clash_inputs_address, WideArrival,
        WideClashInputsHdr,
    },
    expedition_dispatch_ix::Kind,
    expedition_transport::{ArrivalSlot, OwnedBridgeTransit},
    land::{province_address, WideProvince},
    march::{wide_slot_key, MarchState, WideTransit},
    settle::{wide_admit, WideSlotDecision, WideSlotEntry},
    wide_ix as wix, ProvinceKey,
};
use serde_json::{json, Value};
use solana_address::Address;
use solana_instruction::Instruction;

use crate::beacon::AnchorInfo;
use crate::engine::{payer_short, refusal_of, BuildCtx, Engine, Outcome, WriteSpec};
use crate::expedition_steps as steps;
use crate::play::{no_anchor_from, plays, PlayDuty, SlotRate, SLOT_MOVED_RETRIES};
use crate::playindex::{ExpTrack, PlayIndex};
use crate::reads::fetch;
use crate::rounds::Rounds;
use crate::seeds::SeedFinder;
use crate::Tick;

/// The most destination bells resolved before an arrival (a whole 7-day
/// Season of 10-minute turns, as the local wide world's driver).
pub const MAX_CATCH_UP_BELLS: u32 = 1008;
/// Transits planned per scan at most, apart from their Reveals (three
/// records of each are read, 100 a call). Those left over come first in the
/// next scan.
pub const PER_SCAN: usize = 99;
/// Slots between two scans.
pub const SCAN_SLOTS: u64 = 4;
/// So many landed and so many refused writes are kept for the status.
const SHOWN: usize = 256;
/// The packet bound of one transaction.
pub const PACKET_BYTES: usize = 1232;
/// CU limits per step (the pinned `.so`'s measured maxima in the verifier
/// recordings, about ×2: SettleOrigin 80,742; Reveal 340,627; Gather of a
/// full batch 516,503; SettleMember 195,583; the wide Resolve below 250,000).
pub const CU_ORIGIN: u32 = 200_000;
pub const CU_REVEAL: u32 = 700_000;
pub const CU_GATHER: u32 = 1_200_000;
pub const CU_RESOLVE: u32 = 600_000;
pub const CU_SETTLE: u32 = 500_000;

/// The role a write key of this duty belongs to.
pub fn is_key(key: &str) -> bool {
    key.starts_with("exp-")
}

#[derive(Default)]
pub struct ExpeditionDuty {
    last_scan: Option<u64>,
    last_look: Option<u64>,
    /// Transits given up by this process (a program refusal, records that do
    /// not fit together, an end this role does not settle).
    stopped: BTreeMap<Address, Stopped>,
    /// keeper-marches: the marches whose Reveal is given up.
    pub unrevealed: BTreeMap<MarchId, Unrevealed>,
    marches: BTreeMap<Address, March>,
    /// How many are still to be revealed: due, and at the last look they did
    /// not stand in their place.
    pub to_reveal: usize,
    /// As [`PlayDuty::stale`].
    pub stale: bool,
    /// Where the next scan goes on ([`PER_SCAN`]).
    from: Option<Address>,
    /// The last decision per transit (status).
    pub last: BTreeMap<Address, String>,
    /// The last decision about its Reveal.
    reveals: BTreeMap<Address, String>,
    /// Landed writes `(key, slot)`.
    pub landed: Vec<(String, u64)>,
    /// Refused writes `(key, why)`.
    pub refused: Vec<(String, String)>,
    /// keeper-silent: the marches lost since the keeper last took these: when
    /// the window of each closed (`None`: just now).
    pub lost: Vec<Option<i64>>,
    /// As [`PlayDuty::refusals`].
    pub refusals: Vec<String>,
    /// As [`PlayDuty::undecided`].
    pub undecided: Option<i64>,
    /// Verified public signatures by round (T(arrive)).
    sigs: BTreeMap<u64, [u8; 48]>,
    /// keeper-marches: ended bells a destination waits for whose anchor is not
    /// on chain ([`crate::beacon::BeaconDuty::want`]).
    pub anchor_wanted: BTreeSet<(u32, u8)>,
}

/// A march by its transit and its arrival turn. (A transit is a slot of a
/// holding: the next march there has the same address.)
pub type MarchId = (Address, u32);

/// A march whose Reveal this process gave up.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Unrevealed {
    pub why: String,
    /// When its window closed, if it should have been revealed until then.
    pub missed: Option<i64>,
}

struct Stopped {
    why: String,
    /// The records of the transit the feed had shown by then.
    records: u32,
}

/// What this process holds of the march in a transit.
struct March {
    depart_bell: u32,
    /// The records of it the feed had shown when `seen` was read.
    records: u32,
    /// Its bridge record, and its Depart and Reveal that landed.
    seen: Option<(OwnedBridgeTransit, steps::Evidence)>,
    opened: Option<steps::Opened>,
    /// Refusals of its Reveal because another march had taken the place.
    moved: u8,
    /// Its Reveal landed (the feed may show that later).
    revealed: bool,
    /// At the last look it stood in one of its nation's places, and the
    /// status of its Reveal was still to come.
    stands: bool,
}

/// A march whose Reveal is due: its seal is open.
struct Due {
    id: MarchId,
    key: String,
    holding: Address,
    opened: steps::Opened,
    me: WideSlotEntry,
}

/// The accounts one scan has read, each asked for once.
#[derive(Default)]
struct Seen(BTreeMap<Address, Option<Account>>);

impl Seen {
    async fn read<P: ChainPort>(
        &mut self,
        port: &P,
        keys: impl IntoIterator<Item = Address>,
    ) -> PortResult<()> {
        let new: BTreeSet<Address> = keys
            .into_iter()
            .filter(|k| !self.0.contains_key(k))
            .collect();
        let new: Vec<Address> = new.into_iter().collect();
        let got = fetch(port, &new).await?;
        self.0.extend(new.into_iter().zip(got));
        Ok(())
    }

    fn get(&self, k: &Address) -> Option<Account> {
        self.0.get(k).cloned().flatten()
    }

    /// THE anchor of `(bell, region)` among them ([`anchor_of`]).
    fn anchor(&self, t: &Tick<'_>, bell: u32, region: u8) -> Option<(i64, bool)> {
        let a = t.addrs;
        let [anchor, archive] =
            anchor_keys(t, bell, region).map(|k| self.get(&k).filter(|x| x.owner == a.program));
        if let Some(an) = anchor
            .and_then(|x| BellAnchor::decode(&x.data).ok())
            .filter(|an| an.bell == bell && an.region == region && an.season_id == a.season_id)
        {
            return Some((an.a, false));
        }
        let ar = archive.and_then(|x| AnchorArchive::decode(&x.data).ok())?;
        ar.is_archived(bell).then(|| {
            let e = ar.entries[bell as usize % ar.entries.len()];
            let start = t.clock.genesis_ts + (bell as i64 + 1) * fclient::abi::BELL_SECS;
            (start + e.a_off as i64, true)
        })
    }

    /// The wide province at `k`, if it is open.
    fn province(&self, a: &fclient::addr::Addresses, k: &Address) -> Option<WideProvince> {
        let x = self.get(k).filter(|x| x.owner == a.program)?;
        WideProvince::read(&x.data).ok()
    }
}

fn adr(k: [u8; 32]) -> Address {
    Address::new_from_array(k)
}

/// The transit of a write key (`exp-<step>:<transit>:…`).
fn transit_of(key: &str) -> Option<Address> {
    let mut it = key.split(':');
    let step = it.next()?;
    if matches!(step, "exp-origin" | "exp-reveal" | "exp-settle") {
        it.next()?.parse().ok()
    } else {
        None
    }
}

/// The accounts THE anchor of `(bell, region)` is in: its own, or later its
/// archive part.
fn anchor_keys(t: &Tick<'_>, bell: u32, region: u8) -> [Address; 2] {
    let part = fclient::addr::archive_part(bell);
    [t.addrs.anchor(bell, region), t.addrs.archive(region, part)]
}

/// THE anchor of `(bell, region)`: its landing time and whether it is only
/// in the archive (the play duty's read: the anchor account of this season,
/// bell and region, else the archive part's entry).
pub async fn anchor_of<P: ChainPort>(
    port: &P,
    t: &Tick<'_>,
    bell: u32,
    region: u8,
) -> PortResult<Option<(i64, bool)>> {
    let mut seen = Seen::default();
    seen.read(port, anchor_keys(t, bell, region)).await?;
    Ok(seen.anchor(t, bell, region))
}

/// A nation's four places at `dest` in turn `arrive`.
fn places_of(ctx: &AddrCtx, dest: ProvinceKey, arrive: u32, faction: u8) -> [Address; 4] {
    [0, 1, 2, 3].map(|i| adr(arrival_slot_address(ctx, dest, arrive, faction, i)))
}

/// The landed Depart and Reveal of the march in transit `x`.
fn evidence(
    a: &fclient::addr::Addresses,
    x: &Address,
    e: &ExpTrack,
    tr: &WideTransit,
) -> Result<steps::Evidence, String> {
    let wires = e.wires.iter().map(|(w, l)| (w.as_slice(), l));
    steps::evidence_of(wires, &a.program, &a.season, &e.holding, x, tr, e.slot)
}

/// Keeps the last decision about `x`; the operator's log has one line per
/// change of decision.
fn note(last: &mut BTreeMap<Address, String>, x: Address, words: String) {
    if last.get(&x) != Some(&words) {
        eprintln!("frontier-keeper: expeditions: transit {x}: {words}");
        last.insert(x, words);
    }
}

/// Whether the role is on and the season takes its writes. (The marches of the
/// last turns arrive when it has ended: the program reveals, gathers and
/// settles them then, too.)
fn works(t: &Tick<'_>) -> bool {
    t.cfg.has_role("expeditions") && plays(t)
}

/// Whether this scan goes ahead: there is work for the role, and the scan
/// before was [`SCAN_SLOTS`] ago.
fn scans(t: &Tick<'_>, last: &mut Option<u64>) -> bool {
    let goes = works(t) && last.is_none_or(|s| t.slot >= s.saturating_add(SCAN_SLOTS));
    if goes {
        *last = Some(t.slot);
    }
    goes
}

/// Adds `x` to the last [`SHOWN`] of `v`.
fn keep<T>(v: &mut Vec<T>, x: T) {
    v.push(x);
    v.drain(..v.len().saturating_sub(SHOWN));
}

/// The fee payer of a size probe (an address: nothing is signed).
pub const PROBE_PAYER: Address = Address::new_from_array([0x50; 32]);

/// The encoded size of `ixs` with the keeper's largest budget prefix, paid by
/// [`PROBE_PAYER`]. An instruction with another signer is an error, never a
/// size.
pub fn encoded_len(ixs: &[Instruction]) -> Result<usize, String> {
    let budget = fclient::tx::TxBudget {
        cu_limit: fclient::abi::CU_MAX,
        cu_price: 1,
        loaded_limit: fclient::fees::RUNTIME_MAX_LOADED,
        heap: Some(fclient::abi::HEAP_FRAME_RETRY),
    };
    let blockhash = fclient::Hash::new_from_array([1; 32]);
    let msg = fclient::tx::message(ixs, &budget, &PROBE_PAYER, &blockhash);
    let shape = fclient::tx::shape(&msg);
    if shape.sigs != 1 {
        return Err("the probe has another signer than its payer".into());
    }
    Ok(shape.bytes)
}

impl ExpeditionDuty {
    pub fn on_outcome(&mut self, key: &str, o: &Outcome) {
        let mut parts = key.split(':').skip(1);
        let transit = transit_of(key);
        let bell: Option<u32> = transit.and_then(|_| parts.nth(1)?.parse().ok());
        let march = key
            .starts_with("exp-reveal:")
            .then(|| transit.zip(bell))
            .flatten();
        match o {
            Outcome::Landed { slot, .. } => {
                eprintln!("frontier-keeper: expeditions: {key} landed at slot {slot}");
                keep(&mut self.landed, (key.to_string(), *slot));
                if let Some(m) = march.and_then(|id| self.of(id)) {
                    m.revealed = true;
                }
            }
            // keeper-pace: a deadline is a slot, reckoned when the write was
            // planned. The next scan looks at the window itself: it sends
            // again, or gives the Reveal up.
            Outcome::Dead { reason, .. } if reason == "deadline" || reason == "reveal cutoff" => {}
            Outcome::Failed { err, code, .. } | Outcome::Dead { reason: err, code } => {
                let why = format!("{err} (code {code:?})");
                eprintln!("frontier-keeper: expeditions: {key} refused: {why}");
                keep(&mut self.refused, (key.to_string(), why.clone()));
                // Another march took the place first: read again, sent again.
                if let (Some(id), Some(err::SLOT_MOVED)) = (march, *code) {
                    let moved = self.of(id).map_or(0, |m| {
                        m.moved = m.moved.saturating_add(1);
                        m.moved
                    });
                    if moved > SLOT_MOVED_RETRIES {
                        self.lost.push(None);
                        self.give_up(id, format!("refused {moved} times: {why}"), None);
                    }
                    return;
                }
                // The window is closed: the next look sees that, too, and
                // counts the march as lost.
                let closed = matches!(code, Some(err::WINDOW_CLOSED | err::LATCH_CLOSED));
                let dry = payer_short("exp-reveal", *code);
                // (a wallet that ran dry, an anchor not there yet: planned
                // again, like every other duty's write)
                if refusal_of(o).is_none() || (march.is_some() && (closed || dry)) {
                    return;
                }
                if let Some(id) = march {
                    self.turn_down(id, format!("refused: {why}"));
                } else if let Some(x) = transit {
                    let records = self.marches.get(&x).map_or(0, |m| m.records);
                    let why = format!("{key} refused: {why}");
                    self.stopped.entry(x).or_insert(Stopped { why, records });
                }
            }
            Outcome::Unresolved { .. } => {}
        }
    }

    /// What is held of march `id`, if it is the one in its transit.
    fn of(&mut self, id: MarchId) -> Option<&mut March> {
        self.marches
            .get_mut(&id.0)
            .filter(|m| m.opened.as_ref().is_some_and(|o| o.arrive == id.1))
    }

    /// Gives the Reveal of a march up that can have none.
    fn turn_down(&mut self, id: MarchId, why: String) -> String {
        self.refusals.push(why.clone());
        self.give_up(id, why, None)
    }

    /// Gives the Reveal of a march up (its other steps go on). Returns the
    /// decision's words.
    fn give_up(&mut self, id: MarchId, why: String, missed: Option<i64>) -> String {
        self.lost.extend(missed.map(Some));
        let words = format!("Reveal given up: {why}");
        self.unrevealed.insert(id, Unrevealed { why, missed });
        words
    }

    pub fn status(&self) -> Value {
        let words = |m: &BTreeMap<Address, String>| -> BTreeMap<String, String> {
            m.iter().map(|(k, v)| (k.to_string(), v.clone())).collect()
        };
        json!({
            "tracked": self.last.len(),
            "last": words(&self.last),
            "reveals": words(&self.reveals),
            "stopped": self.stopped.iter().map(|(k, s)| (k.to_string(), s.why.clone())).collect::<BTreeMap<_, _>>(),
            "unrevealed": self.unrevealed.iter().map(|((k, bell), u)| (format!("{k}:{bell}"), u.why.clone())).collect::<BTreeMap<_, _>>(),
            "landed": self.landed.iter().map(|(k, s)| json!({"key": k, "slot": s})).collect::<Vec<_>>(),
            "refused": self.refused.iter().map(|(k, s)| json!({"key": k, "why": s})).collect::<Vec<_>>(),
        })
    }

    /// Takes in what the feed has shown since the last look. Another record
    /// of a transit ends what was noted about it.
    fn refresh(&mut self, index: &PlayIndex) {
        let live = |x: &Address| index.expeditions.get(x).filter(|e| !e.ended);
        self.stopped
            .retain(|x, s| live(x).is_some_and(|e| e.records == s.records));
        self.reveals.retain(|x, _| live(x).is_some());
        self.unrevealed.retain(|(x, _), _| live(x).is_some());
        self.marches
            .retain(|x, m| live(x).is_some_and(|e| e.depart_bell == m.depart_bell));
        for (x, e) in index.expeditions.iter().filter(|(_, e)| !e.ended) {
            let m = self.marches.entry(*x).or_insert_with(|| March {
                depart_bell: e.depart_bell,
                records: 0,
                seen: None,
                opened: None,
                moved: 0,
                revealed: false,
                stands: false,
            });
            if m.records != e.records {
                m.records = e.records;
                m.seen = None;
            }
        }
    }

    /// keeper-marches: the Reveals that are due (module doc), and the
    /// departure bells for the play duty. A Reveal has minutes and everything
    /// else of a march has days, so this goes first in the pass and on its
    /// own; it reads all marches together, in three calls at most per 100
    /// accounts.
    #[allow(clippy::too_many_arguments)]
    pub async fn plan_reveals<P: ChainPort, D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        drand: &D,
        rounds: &mut Rounds,
        engine: &mut Engine,
        play: &mut PlayDuty,
        anchors: &BTreeMap<(u32, u8), AnchorInfo>,
    ) -> PortResult<()> {
        if !works(t) {
            self.to_reveal = 0; // (nobody waits for one that cannot go out)
            return Ok(());
        }
        if !scans(t, &mut self.last_look) {
            return Ok(());
        }
        self.to_reveal = 0;
        self.undecided = None;
        let a = t.addrs;
        let ctx = steps::ctx_of(a);
        self.refresh(&play.index);
        let live = || play.index.expeditions.iter().filter(|(_, e)| !e.ended);
        // (one whose origin is settled waits for nothing there)
        play.expedition_bells = live()
            .filter(|(_, e)| !e.origin_settled)
            .map(|(_, e)| (e.home.0, e.home.1, e.depart_bell))
            .collect();
        let mut seen = self.unread(port).await?;
        let mut groups: BTreeMap<(Address, u32, u8), Vec<Due>> = BTreeMap::new();
        for (x, e) in live() {
            match self.due(t, drand, rounds, &seen, *x, e).await {
                Ok(d) => {
                    let o = &d.opened;
                    let to = adr(province_address(&ctx, o.dest.coord()));
                    groups.entry((to, o.arrive, o.faction)).or_default().push(d);
                }
                Err(words) => note(&mut self.reveals, *x, words),
            }
        }
        let mut keys: Vec<Address> = vec![];
        for (&(to, arrive, faction), g) in &groups {
            keys.push(to);
            keys.extend(places_of(&ctx, g[0].opened.dest, arrive, faction));
        }
        seen.read(port, keys).await?;
        let keys: Vec<Address> = groups
            .keys()
            .filter_map(|(to, arrive, _)| Some((*arrive, seen.province(a, to)?.region)))
            .filter(|of| !anchors.contains_key(of))
            .flat_map(|(arrive, region)| anchor_keys(t, arrive, region))
            .collect();
        seen.read(port, keys).await?;
        for ((to, _, _), group) in groups {
            self.reveal_group(t, engine, play.rate, anchors, &seen, &to, group);
        }
        Ok(())
    }

    /// Reads the marches the feed has shown since the last look: only its
    /// record says in which turn one arrives ([`Self::waiting`]).
    pub async fn read_new<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        index: &PlayIndex,
    ) -> PortResult<()> {
        if !t.cfg.has_role("expeditions") {
            return Ok(());
        }
        self.refresh(index);
        let seen = self.unread(port).await?;
        for (x, e) in &index.expeditions {
            if self.marches.get(x).is_some_and(|m| m.seen.is_none()) {
                // (why one cannot be read is said when its Reveal is due)
                let _ = self.record(t, &seen, *x, e);
            }
        }
        Ok(())
    }

    /// The records of the marches not looked at yet.
    async fn unread<P: ChainPort>(&self, port: &P) -> PortResult<Seen> {
        let new = self.marches.iter().filter(|(_, m)| m.seen.is_none());
        let mut seen = Seen::default();
        seen.read(port, new.map(|(x, _)| *x)).await?;
        Ok(seen)
    }

    /// The bridge record of the march in transit `x`, and its Depart and
    /// Reveal that landed.
    fn record(
        &mut self,
        t: &Tick<'_>,
        seen: &Seen,
        x: Address,
        e: &ExpTrack,
    ) -> Result<(OwnedBridgeTransit, steps::Evidence), String> {
        let m = self.marches.get_mut(&x).ok_or("not looked at yet")?;
        if let Some(s) = &m.seen {
            return Ok(s.clone());
        }
        let read = |k: &Address| seen.get(k);
        let (_, b) = steps::bridge_of(&read, t.addrs, &e.holding, e.slot)?
            .ok_or("no bridge transit record (closed or not yet landed)")?;
        let ev = evidence(t.addrs, &x, e, &b.transit())?;
        if ev.depart.is_none() {
            // (the last march of this transit, from a node that is behind:
            // read again)
            return Ok((b, ev));
        }
        Ok(m.seen.insert((b, ev)).clone())
    }

    /// The turns in which the marches arrive that are to be revealed yet.
    pub fn waiting(&self) -> Vec<u32> {
        let of = |(x, m): (&Address, &March)| {
            let (b, ev) = m.seen.as_ref()?;
            let tr = b.transit();
            let waits = matches!(tr.state, MarchState::Departed | MarchState::Settled)
                && !(ev.reveal.is_some() || m.revealed || m.stands)
                && !self.unrevealed.contains_key(&(*x, tr.arrive_bell));
            waits.then_some(tr.arrive_bell)
        };
        self.marches.iter().filter_map(of).collect()
    }

    /// The march in transit `x` if its Reveal is due; else what it waits for.
    async fn due<D: DrandPort>(
        &mut self,
        t: &Tick<'_>,
        drand: &D,
        rounds: &mut Rounds,
        seen: &Seen,
        x: Address,
        e: &ExpTrack,
    ) -> Result<Due, String> {
        let (b, ev) = self.record(t, seen, x, e)?;
        let m = self.marches.get_mut(&x).ok_or("not looked at yet")?;
        let tr = b.transit();
        let id = (x, tr.arrive_bell);
        if ev.reveal.is_some() || m.revealed {
            // (or one that was given up, after all)
            self.unrevealed.remove(&id);
            return Err("revealed".into());
        }
        if let Some(u) = self.unrevealed.get(&id) {
            return Err(format!("Reveal given up: {}", u.why));
        }
        if !matches!(tr.state, MarchState::Departed | MarchState::Settled) {
            return Err(format!("transit state {:?}: no Reveal", tr.state));
        }
        if tr.arrive_bell >= no_anchor_from(t) {
            // (or the season ends before it: the program takes no Reveal)
            return Err(format!("arrival bell {} not ended", tr.arrive_bell));
        }
        let round = t.clock.tlock_round(tr.arrive_bell);
        if t.clock.drand.round_time(round) > t.now {
            return Err(format!("T(arrive) round {round} not published"));
        }
        let sig48 = match self.sigs.get(&round) {
            Some(s) => *s,
            None => {
                let Some(b) = rounds.get(drand, round, t.slot).await else {
                    self.to_reveal += 1; // (it is out, and served in a moment)
                    return Err(format!("round {round} not served yet"));
                };
                self.sigs.insert(round, b.sig48);
                b.sig48
            }
        };
        let opened = match &m.opened {
            Some(o) => o.clone(),
            None => {
                let d = ev
                    .depart
                    .ok_or("no landed Depart of this transit in the feed")?;
                match steps::open_departed(&tr, &d, e.slot, &sig48) {
                    Ok(o) => m.opened.insert(o).clone(),
                    Err(er) => return Err(self.turn_down(id, format!("not revealable: {er}"))),
                }
            }
        };
        Ok(Due {
            id,
            key: format!("exp-reveal:{x}:{}", tr.arrive_bell),
            holding: e.holding,
            opened,
            me: WideSlotEntry {
                host: tr.host,
                citizen: b.original_owner(),
                troops: tr.dep_mass,
            },
        })
    }

    /// The Reveals of one nation's marches on one province in one turn. Its
    /// four places go to its larger marches: each Reveal names the place its
    /// march takes when those ranked above it have landed, and a bid bonus by
    /// rank makes a block land them in that order (another order is a
    /// `SlotMoved`, read again and sent again). On a public node they go one
    /// after the other (`reveals` in `play.rs`). One that is held back for
    /// longer than a moment ([`Engine::holds_back`]) keeps no place: the
    /// others have one window, too.
    #[allow(clippy::too_many_arguments)]
    fn reveal_group(
        &mut self,
        t: &Tick<'_>,
        engine: &mut Engine,
        rate: SlotRate,
        anchors: &BTreeMap<(u32, u8), AnchorInfo>,
        seen: &Seen,
        to: &Address,
        mut group: Vec<Due>,
    ) {
        let a = t.addrs;
        let ctx = steps::ctx_of(a);
        let Some(first) = group.first().map(|m| &m.opened) else {
            return;
        };
        let (dest, arrive, faction) = (first.dest, first.arrive, first.faction);
        let Some(region) = seen.province(a, to).map(|p| p.region) else {
            // (one opened just now: a node may not know it yet)
            let late = t.clock.bell_at(t.now).is_some_and(|b| b > arrive + 1);
            for m in group {
                let mut words = "its destination province is not open".to_string();
                if late {
                    words = self.turn_down(m.id, words);
                }
                note(&mut self.reveals, m.id.0, words);
            }
            return;
        };
        let on_chain = places_of(&ctx, dest, arrive, faction).map(|k| {
            let x = seen.get(&k).filter(|x| x.owner == a.program)?;
            let s = ArrivalSlot::read(&ctx, &x.data).ok()?;
            Some(WideSlotEntry {
                host: s.common().host,
                citizen: s.common().citizen,
                troops: s.common().dep_mass,
            })
        });
        group.retain(|m| {
            let landed = on_chain.iter().flatten().any(|p| p.host == m.me.host);
            // (its own Reveal ends with a final status, or goes out again)
            engine.set_seen(&m.key, landed);
            if let Some(x) = self.marches.get_mut(&m.id.0) {
                x.stands = landed;
                x.revealed |= landed && !engine.is_pending(&m.key);
            }
            if landed {
                note(&mut self.reveals, m.id.0, "revealed".into());
            }
            !landed
        });
        group.sort_by_key(|m| {
            let host = &m.me.host;
            (
                Reverse(m.me.troops),
                wide_slot_key(dest, arrive, host),
                host.to_bytes(),
            )
        });
        // The place of each, as if those before it had landed.
        let mut places = on_chain;
        let mut ranked: Vec<(Due, Option<u8>)> = vec![];
        let held = |m: &Due| !engine.is_pending(&m.key) && engine.holds_back(&m.key, t.slot);
        for m in group {
            let place = match wide_admit(dest, arrive, &places, m.me) {
                WideSlotDecision::Fill { slot } | WideSlotDecision::Displace { slot, .. } => {
                    if !held(&m) {
                        places[slot as usize] = Some(m.me);
                    }
                    Some(slot)
                }
                WideSlotDecision::Refuse(_) => None,
            };
            ranked.push((m, place));
        }
        // (the program admits a reveal before THE anchor exists; the window
        // closes only at A + W)
        let close = anchors
            .get(&(arrive, region))
            .map(|x| x.a)
            .or_else(|| seen.anchor(t, arrive, region).map(|x| x.0))
            .map(|at| t.clock.reveal_close(arrive, at));
        if let Some(c) = close.filter(|c| t.now + rate.epsilon() >= *c) {
            for (m, place) in ranked {
                let words = if !engine.cancel_at_cutoff(&m.key) {
                    self.undecided = self.undecided.into_iter().chain([c]).min();
                    "the reveal window closes; the Reveal sent can still land".into()
                } else if self.stale {
                    "its reveal window is closed; the history says what became of it".into()
                } else {
                    let why = format!(
                        "the reveal window of bell {arrive} closed unrevealed (closes at {c}, now {})",
                        t.now
                    );
                    self.give_up(m.id, why, place.map(|_| c))
                };
                note(&mut self.reveals, m.id.0, words);
            }
            return;
        }
        // It was opened after that turn: no window ever takes them.
        let read = |k: &Address| seen.get(k);
        if steps::resolved_next_at(&read, a, to).is_ok_and(|next| next > arrive) {
            for (m, _) in ranked {
                let why = format!("its destination is resolved past bell {arrive}");
                let words = self.turn_down(m.id, why);
                note(&mut self.reveals, m.id.0, words);
            }
            return;
        }
        let sent: BTreeSet<Address> = ranked
            .iter()
            .filter(|(m, _)| engine.is_pending(&m.key))
            .map(|(m, _)| m.id.0)
            .collect();
        let n = ranked.len() as u64;
        // One on its way, or not sent for a moment: those below it learn their
        // place when it has landed or left the group.
        let mut wait = !sent.is_empty();
        for (rank, (m, place)) in ranked.into_iter().enumerate() {
            let (x, id) = (m.id.0, m.id);
            let due = place.is_some() || sent.contains(&x);
            let full = |p| {
                matches!(
                    wide_admit(dest, arrive, p, m.me),
                    WideSlotDecision::Refuse(_)
                )
            };
            let words = match place {
                _ if sent.contains(&x) => "its Reveal is on its way".into(),
                None if full(&on_chain) => {
                    let why = format!(
                        "its nation's places at bell {arrive} are with marches that go before it"
                    );
                    self.give_up(m.id, why, None)
                }
                None => "waits: other marches of its nation go before it".into(),
                Some(_) if wait => "waits for a Reveal of its nation".into(),
                Some(i) => {
                    let key = m.key.clone();
                    let back = engine.holds_back(&key, t.slot);
                    match reveal(t, engine, m, region, i, close, rate) {
                        Ok(true) => {
                            // (one let go again was not reckoned with)
                            wait = t.polled() || back;
                            engine.set_bid_bonus(&key, n - rank as u64);
                            let to = dest.coord();
                            let (p, q) = (to.p(), to.q());
                            format!("ExpeditionReveal → ({p}, {q}) bell {arrive} slot {i}")
                        }
                        Ok(false) => {
                            wait = !back;
                            "its Reveal waits after a refusal".into()
                        }
                        Err(why) => {
                            wait = true;
                            self.turn_down(id, why)
                        }
                    }
                }
            };
            self.to_reveal += usize::from(due && !self.unrevealed.contains_key(&id));
            note(&mut self.reveals, x, words);
        }
    }

    /// The transits of this scan: at most [`PER_SCAN`], from where the last
    /// one ended.
    fn in_turn(&mut self, index: &PlayIndex) -> Vec<(Address, ExpTrack)> {
        let live: Vec<(&Address, &ExpTrack)> = index
            .expeditions
            .iter()
            .filter(|(x, e)| !e.ended && !self.stopped.contains_key(x))
            .collect();
        let at = self
            .from
            .and_then(|from| live.iter().position(|(x, _)| **x >= from))
            .unwrap_or(0);
        self.from = (live.len() > PER_SCAN).then(|| *live[(at + PER_SCAN) % live.len()].0);
        live.iter()
            .cycle()
            .skip(at)
            .take(live.len().min(PER_SCAN))
            .map(|(x, e)| (**x, (*e).clone()))
            .collect()
    }

    /// One scan of every other step (module doc). Reads the chain and plans
    /// at most one step per transit.
    pub async fn plan<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        play: &PlayDuty,
        seeds: &mut SeedFinder,
        anchors: &BTreeMap<(u32, u8), AnchorInfo>,
    ) -> PortResult<()> {
        if !scans(t, &mut self.last_scan) {
            return Ok(());
        }
        self.refresh(&play.index);
        let work = self.in_turn(&play.index);
        let mut seen = Seen::default();
        let home = |e: &ExpTrack| t.addrs.province(e.home.0 as i32, e.home.1 as i32);
        let keys = work.iter().flat_map(|(x, e)| [*x, e.holding, home(e)]);
        seen.read(port, keys).await?;
        read_ahead(t, port, &mut seen, &work).await?;
        for (external, e) in work {
            let step = self
                .one(t, port, engine, seeds, anchors, &mut seen, &external, &e)
                .await?;
            let words = step.unwrap_or_else(|why| {
                let words = format!("stopped: {why}");
                let records = e.records;
                self.stopped.insert(external, Stopped { why, records });
                words
            });
            note(&mut self.last, external, words);
        }
        for (k, e) in &play.index.expeditions {
            if e.ended {
                self.last
                    .entry(*k)
                    .and_modify(|w| {
                        if !w.starts_with("ended") {
                            *w = format!("ended ({w})")
                        }
                    })
                    .or_insert_with(|| "ended".into());
            }
        }
        Ok(())
    }

    /// The next step of one transit: `Ok(what)` (planned or waiting) or
    /// `Err(why)` (stopped).
    #[allow(clippy::too_many_arguments)]
    async fn one<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        seeds: &mut SeedFinder,
        anchors: &BTreeMap<(u32, u8), AnchorInfo>,
        seen: &mut Seen,
        external: &Address,
        e: &ExpTrack,
    ) -> PortResult<Result<String, String>> {
        let a = t.addrs;
        let program = a.program;
        let home_key = a.province(e.home.0 as i32, e.home.1 as i32);
        let read = |k: &Address| seen.get(k);
        let tr = match steps::bridge_transit(&read, a, &e.holding, e.slot) {
            Ok(Some((x, tr))) if x == *external => tr,
            Ok(Some(_)) => {
                return Ok(Err(
                    "the transit record is not at its canonical address".into()
                ))
            }
            Ok(None) => {
                return Ok(Ok(
                    "no bridge transit record (closed or not yet landed)".into()
                ))
            }
            Err(er) => return Ok(Err(er)),
        };
        match tr.state {
            MarchState::Departed => {
                let Some(pv) = seen
                    .get(&home_key)
                    .filter(|x| x.owner == program)
                    .and_then(|x| Province::decode(&x.data).ok())
                else {
                    return Ok(Err("the home province is absent".into()));
                };
                if pv.resolved_next > tr.depart_bell {
                    let key = format!("exp-origin:{external}:{}", tr.depart_bell);
                    let (aa, holding, slot, home) = (a.clone(), e.holding, e.slot, e.home);
                    if let Err(er) = steps::settle_origin_ix(
                        a,
                        &program,
                        (home.0 as i32, home.1 as i32),
                        &holding,
                        slot,
                    ) {
                        return Ok(Err(er));
                    }
                    if engine.ensure(
                        WriteSpec {
                            key: key.clone(),
                            kind: "exp-origin",
                            tag: Kind::SettleOrigin.tag(),
                            class: Class::D,
                            bell: Some(tr.depart_bell),
                            region: Some(pv.region),
                            build: Arc::new(move |c: &BuildCtx| {
                                steps::settle_origin_ix(
                                    &aa,
                                    &c.payer,
                                    (home.0 as i32, home.1 as i32),
                                    &holding,
                                    slot,
                                )
                                .map(|ix| vec![ix])
                                .unwrap_or_default()
                            }),
                            deadline_slot: None,
                            not_before_slot: 0,
                            fixed_payer: None,
                        },
                        t.slot,
                    ) {
                        engine.set_cu_limit(&key, CU_ORIGIN);
                        // (P10 run 7: its first version faulted past the default 32-KiB heap)
                        engine.set_heap(&key, fclient::abi::HEAP_FRAME_RETRY);
                    }
                    return Ok(Ok(format!(
                        "SettleOrigin (home resolved to {})",
                        pv.resolved_next
                    )));
                }
                Ok(Ok(format!(
                    "origin bell {}: keeper A's gather/resolve (home at {})",
                    tr.depart_bell, pv.resolved_next
                )))
            }
            MarchState::Settled | MarchState::Gathered | MarchState::DestroyedAtOrigin => {
                let ev = match evidence(a, external, e, &tr) {
                    Ok(ev) => ev,
                    Err(er) => return Ok(Err(er)),
                };
                if ev.depart.is_none() {
                    return Ok(Err("no landed Depart of this transit in the feed".into()));
                }
                if ev.reveal.is_some() {
                    // (one destroyed at its origin too: its place at the
                    // destination keeps that turn from being resolved)
                    return self
                        .destination(t, port, engine, seeds, anchors, seen, e, &ev, &tr)
                        .await;
                }
                Ok(match tr.state {
                    // A Reveal that lands after all brings both back: its
                    // record ends the note.
                    MarchState::DestroyedAtOrigin => Err(
                        "destroyed at its origin: its terminal settlement is not driven here"
                            .into(),
                    ),
                    MarchState::Settled => {
                        match self.unrevealed.get(&(*external, tr.arrive_bell)) {
                            Some(u) => Err(u.why.clone()),
                            None => Ok("waits for its Reveal".into()),
                        }
                    }
                    s => Ok(format!("state {s:?} with no Reveal")),
                })
            }
            other => Ok(Ok(format!("transit state {other:?}: nothing to send"))),
        }
    }

    #[allow(clippy::too_many_arguments)]
    async fn destination<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        seeds: &mut SeedFinder,
        anchors: &BTreeMap<(u32, u8), AnchorInfo>,
        seen: &mut Seen,
        e: &ExpTrack,
        ev: &steps::Evidence,
        tr: &WideTransit,
    ) -> PortResult<Result<String, String>> {
        let a = t.addrs;
        let ctx = steps::ctx_of(a);
        // the arrival, verified (the destination Province and the admitted ArrivalSlot)
        let r = ev.reveal.expect("checked");
        let plain = match frontier_abi::world_index::seal::unpack(&r.plain) {
            Ok(p) => p,
            Err(er) => return Ok(Err(format!("plaintext: {er:?}"))),
        };
        let dest_key = adr(province_address(&ctx, plain.dest.coord()));
        let external = steps::external_of(a, &e.holding, e.slot);
        let places = places_of(&ctx, plain.dest, tr.arrive_bell, tr.faction);
        seen.read(port, places.into_iter().chain([dest_key]))
            .await?;
        let place = places.get(r.target_i as usize).map(|k| seen.get(k));
        let arr = {
            let read = |k: &Address| seen.get(k);
            // (a node may be behind the one that showed the Reveal; a turn is
            // resolved only after its places were gathered)
            let next = steps::resolved_next_at(&read, a, &dest_key);
            if matches!(place, Some(None)) && next.is_ok_and(|n| n <= tr.arrive_bell) {
                return Ok(Ok("the revealed arrival is not admitted yet".into()));
            }
            match steps::admitted(&read, a, e.slot, external, tr, ev) {
                Ok(x) => x,
                Err(er) => return Ok(Err(er)),
            }
        };
        if let Err(er) = steps::check_end_bell(arr.arrive, t.season.end_bell) {
            return Ok(Err(er));
        }
        let rn = {
            let read = |k: &Address| seen.get(k);
            match steps::resolved_next_at(&read, a, &arr.dest_key) {
                Ok(x) => x,
                Err(er) => return Ok(Err(er)),
            }
        };
        let pk = format!("{},{}", arr.dest.coord().p(), arr.dest.coord().q());
        if rn > arr.arrive {
            return self.settle(t, port, engine, e, &arr, seen).await;
        }
        if arr.arrive - rn > MAX_CATCH_UP_BELLS {
            return Ok(Err(format!(
                "the destination is {} bells behind the arrival (resolved_next {rn}); beyond {MAX_CATCH_UP_BELLS} not driven",
                arr.arrive - rn
            )));
        }
        let b = rn;
        let ci = adr(clash_inputs_address(&ctx, arr.dest, b));
        let day = adr(arrival_day_address(&ctx, arr.dest, day_of(b)));
        let of_turn = anchor_keys(t, b, arr.region).into_iter();
        seen.read(port, of_turn.chain([ci, day])).await?;
        let Some((a_ts, archived)) = seen.anchor(t, b, arr.region) else {
            self.anchor_wanted.insert((b, arr.region));
            return Ok(Ok(format!(
                "destination bell {b}: THE anchor not posted yet (beacon role)"
            )));
        };
        let window_closed = t.now >= t.clock.reveal_close(b, a_ts);
        let seed = if window_closed {
            seeds.find(port, a, anchors, b, arr.region, t.slot).await?
        } else {
            None
        };
        let v = {
            let read = |k: &Address| seen.get(k);
            let inputs = match steps::inputs_at(&read, a, &arr, b) {
                Ok(x) => x,
                Err(er) => return Ok(Err(er)),
            };
            let arrivals = match steps::arrival_bit(&read, a, &arr, b) {
                Ok(x) => x,
                Err(er) => return Ok(Err(er)),
            };
            steps::BellView {
                resolved_next: rn,
                bell: b,
                anchor: Some(a_ts),
                inputs,
                arrivals,
                seed: seed.is_some(),
                missing_anchor: None,
            }
        };
        let anchor_src = if archived {
            a.archive(arr.region, fclient::addr::archive_part(b))
        } else {
            a.anchor(b, arr.region)
        };
        match steps::plan(&arr, &v, window_closed) {
            Err(er) => Ok(Err(er)),
            Ok(steps::Plan::Anchor(x) | steps::Plan::WaitEnded(x)) => {
                Ok(Ok(format!("destination bell {x}: waiting for THE anchor")))
            }
            Ok(steps::Plan::WaitWindow(x)) => {
                Ok(Ok(format!("destination bell {x}: reveal window open")))
            }
            Ok(steps::Plan::Seed(x)) => Ok(Ok(format!(
                "destination bell {x}: waiting for the seed (beacon role)"
            ))),
            Ok(steps::Plan::Settle) => self.settle(t, port, engine, e, &arr, seen).await,
            Ok(steps::Plan::Gather { bell, start }) => {
                seen.read(port, steps::position_slots(a, arr.dest, bell))
                    .await?;
                let read = |k: &Address| seen.get(k);
                let mut best = 0u8;
                for n in 1..=(steps::POSITIONS - start) {
                    let ix = match steps::gather_ix_with(
                        &read,
                        a,
                        &PROBE_PAYER,
                        &arr,
                        bell,
                        start,
                        n,
                        &anchor_src,
                    ) {
                        Ok(ix) => ix,
                        Err(er) => return Ok(Err(er)),
                    };
                    match encoded_len(std::slice::from_ref(&ix)) {
                        Ok(len) if len <= PACKET_BYTES => best = n,
                        _ => break,
                    }
                }
                if best == 0 {
                    return Ok(Err(format!(
                        "no Gather batch from position {start} fits the packet"
                    )));
                }
                // (the built instruction, its fee payer replaced at send time)
                let ix0 = steps::gather_ix_with(
                    &read,
                    a,
                    &PROBE_PAYER,
                    &arr,
                    bell,
                    start,
                    best,
                    &anchor_src,
                )
                .expect("built above");
                let key = format!("exp-gather:{pk}:{bell}:{start}");
                if engine.ensure(
                    WriteSpec {
                        key: key.clone(),
                        kind: "exp-gather",
                        tag: Kind::Gather.tag(),
                        class: Class::D,
                        bell: Some(bell),
                        region: Some(arr.region),
                        build: Arc::new(move |c: &BuildCtx| {
                            let mut ix = ix0.clone();
                            ix.accounts[0].pubkey = c.payer;
                            vec![ix]
                        }),
                        deadline_slot: None,
                        not_before_slot: 0,
                        fixed_payer: None,
                    },
                    t.slot,
                ) {
                    engine.set_cu_limit(&key, CU_GATHER);
                    // (a full batch writes past the default 32-KiB heap: P10 run 2's first version faulted)
                    engine.set_heap(&key, fclient::abi::HEAP_FRAME_RETRY);
                }
                Ok(Ok(format!(
                    "ExpeditionGather(bell {bell}, from {start}, {best} positions)"
                )))
            }
            Ok(steps::Plan::Resolve { bell, quiet }) => {
                let Some(s) = seed else {
                    return Ok(Ok(format!("destination bell {bell}: waiting for the seed")));
                };
                // (P9: the `wide-resolve` role may already be resolving this quiet bell of a province it keeps)
                let (p, q) = (arr.dest.coord().p(), arr.dest.coord().q());
                if engine.is_pending(&crate::wideresolve::key(p, q, bell)) {
                    return Ok(Ok(format!(
                        "destination bell {bell}: the wide-resolve role's Resolve in flight"
                    )));
                }
                let (seed_src, anchor_src) = match s.src {
                    SeedSource::Cache { nonce } => {
                        (a.seed_cache(bell, arr.region, nonce), anchor_src)
                    }
                    SeedSource::Archive => {
                        let ar = a.archive(arr.region, fclient::addr::archive_part(bell));
                        (ar, ar)
                    }
                };
                let key = format!("exp-resolve:{pk}:{bell}");
                let (aa, arr2) = (a.clone(), arr.clone());
                if engine.ensure(
                    WriteSpec {
                        key: key.clone(),
                        kind: "exp-resolve",
                        tag: wix::WideIx::SettleTicket.tag(), // (0xDC: the class tag of the wide Resolve, op 1)
                        class: Class::D,
                        bell: Some(bell),
                        region: Some(arr.region),
                        build: Arc::new(move |c: &BuildCtx| {
                            vec![steps::resolve_ix_with(
                                &aa,
                                &c.payer,
                                &arr2,
                                bell,
                                &seed_src,
                                &anchor_src,
                            )]
                        }),
                        deadline_slot: None,
                        not_before_slot: 0,
                        fixed_payer: None,
                    },
                    t.slot,
                ) {
                    engine.set_cu_limit(&key, CU_RESOLVE);
                    if quiet {
                        engine.set_front(&key, 0); // (no arrival, no new roster)
                    }
                }
                Ok(Ok(format!(
                    "wide Resolve({}bell {bell}) of ({pk})",
                    if quiet { "quiet " } else { "" }
                )))
            }
        }
    }

    async fn settle<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        e: &ExpTrack,
        arr: &steps::Arrival,
        seen: &mut Seen,
    ) -> PortResult<Result<String, String>> {
        let a = t.addrs;
        let ctx = steps::ctx_of(a);
        let ci = adr(clash_inputs_address(&ctx, arr.dest, arr.arrive));
        let of_turn = anchor_keys(t, arr.arrive, arr.region).into_iter();
        seen.read(port, of_turn.chain([ci])).await?;
        let Some((a_ts, _)) = seen.anchor(t, arr.arrive, arr.region) else {
            return Ok(Err("the arrival bell resolved without its anchor".into()));
        };
        let close = t.clock.reveal_close(arr.arrive, a_ts);
        let inputs = {
            let read = |k: &Address| seen.get(k);
            match steps::inputs_at(&read, a, arr, arr.arrive) {
                Ok(Some(x)) => x,
                Ok(None) => {
                    return Ok(Err(
                        "the arrival bell resolved without its ClashInputs".into()
                    ))
                }
                Err(er) => return Ok(Err(er)),
            }
        };
        let h = match WideClashInputsHdr::read(&inputs) {
            Ok(h) => h,
            Err(er) => return Ok(Err(format!("ClashInputs: {er:?}"))),
        };
        let row = match WideArrival::read_at(&inputs, arr.position as usize) {
            Ok(r) => r,
            Err(er) => return Ok(Err(format!("arrival row {}: {er:?}", arr.position))),
        };
        if row.as_ref().is_some_and(|r| r.host != arr.host) {
            return Ok(Err("the resolved row is not this arrival's host".into()));
        }
        let fate = row.as_ref().map_or(
            frontier_abi::world_index::arrival::wide_arrival::FATE_NONE,
            |r| r.fate,
        );
        match steps::settle_decision(
            &h,
            row.as_ref(),
            arr.position,
            t.now,
            close + steps::SETTLE_AFTER_CLOSE_SECS,
        ) {
            steps::Settle::Done => Ok(Ok(format!("settled (fate {fate})"))),
            steps::Settle::Wait(w) => Ok(Ok(format!("settlement: {w}"))),
            steps::Settle::Unsupported(f) => Ok(Err(format!(
                "resolved fate {f}: its terminal settlement is not driven here"
            ))),
            steps::Settle::Member => {
                let parties = {
                    let read = |k: &Address| seen.get(k);
                    steps::member_parties(&read, a, arr, &e.holding, &h)
                };
                let (home, rent_to, slot_ben, resolver, rent_payer) = match parties {
                    Ok(x) => x,
                    Err(er) => return Ok(Err(er)),
                };
                // (the probe's payer is a plain address: the keeper's pool payer is never executable, and the
                //  program's own address there would be — P10 run 4 refused its own probe)
                let probe = steps::settle_member_ix(
                    a,
                    &PROBE_PAYER,
                    arr,
                    &e.holding,
                    &home,
                    &rent_to,
                    &slot_ben,
                    &resolver,
                    &rent_payer,
                );
                let probe = match probe {
                    Ok(ix) => ix,
                    Err(er) => return Ok(Err(er)),
                };
                // (the member settlement refuses ANY executable role: named before anything is sent)
                let roles: Vec<Address> = probe.accounts.iter().map(|m| m.pubkey).collect();
                seen.read(port, roles.iter().copied()).await?;
                if let Some((i, k)) = roles
                    .iter()
                    .enumerate()
                    .find(|(_, k)| **k != PROBE_PAYER && seen.get(k).is_some_and(|x| x.executable))
                {
                    return Ok(Err(format!(
                        "SettleMember role {i} is the executable account {k}; not sent"
                    )));
                }
                let key = format!("exp-settle:{}:{}", arr.external, arr.arrive);
                let (aa, arr2, holding) = (a.clone(), arr.clone(), e.holding);
                if engine.ensure(
                    WriteSpec {
                        key: key.clone(),
                        kind: "exp-settle",
                        tag: Kind::SettleMember.tag(),
                        class: Class::D,
                        bell: Some(arr.arrive),
                        region: Some(arr.region),
                        build: Arc::new(move |c: &BuildCtx| {
                            steps::settle_member_ix(
                                &aa,
                                &c.payer,
                                &arr2,
                                &holding,
                                &home,
                                &rent_to,
                                &slot_ben,
                                &resolver,
                                &rent_payer,
                            )
                            .map(|ix| vec![ix])
                            .unwrap_or_default()
                        }),
                        deadline_slot: None,
                        not_before_slot: 0,
                        fixed_payer: None,
                    },
                    t.slot,
                ) {
                    engine.set_cu_limit(&key, CU_SETTLE);
                    // (P10 run 7: two versions faulted past the default 32-KiB heap before the ladder's frame)
                    engine.set_heap(&key, fclient::abi::HEAP_FRAME_RETRY);
                }
                Ok(Ok(format!("SettleMember (fate {fate})")))
            }
        }
    }
}

/// Hands the Reveal of `m` into place `place` to the engine; whether it was
/// taken.
fn reveal(
    t: &Tick<'_>,
    engine: &mut Engine,
    m: Due,
    region: u8,
    place: u8,
    close: Option<i64>,
    rate: SlotRate,
) -> Result<bool, String> {
    let ctx = steps::ctx_of(t.addrs);
    let Due {
        key,
        holding,
        opened: o,
        ..
    } = m;
    steps::self_reveal_ix(&ctx, &t.addrs.program, &holding, &o, region, place)?;
    let taken = engine.ensure(
        WriteSpec {
            key: key.clone(),
            kind: "exp-reveal",
            tag: Kind::Reveal.tag(),
            class: Class::W,
            bell: Some(o.arrive),
            region: Some(region),
            build: Arc::new(move |c: &BuildCtx| {
                steps::self_reveal_ix(&ctx, &c.payer, &holding, &o, region, place)
                    .map(|ix| vec![ix])
                    .unwrap_or_default()
            }),
            deadline_slot: close.map(|c| rate.deadline(t.slot, t.now, c)),
            not_before_slot: 0,
            fixed_payer: None,
        },
        t.slot,
    );
    if taken {
        engine.set_cu_limit(&key, CU_REVEAL);
    }
    Ok(taken)
}

/// Reads what the destinations of `work` are looked at for, all together
/// (each step reads for itself what is missing here).
async fn read_ahead<P: ChainPort>(
    t: &Tick<'_>,
    port: &P,
    seen: &mut Seen,
    work: &[(Address, ExpTrack)],
) -> PortResult<()> {
    let a = t.addrs;
    let ctx = steps::ctx_of(a);
    let to: Vec<(ProvinceKey, u32, u8)> = {
        let read = |k: &Address| seen.get(k);
        work.iter()
            .filter_map(|(x, e)| {
                let (_, tr) = steps::bridge_transit(&read, a, &e.holding, e.slot).ok()??;
                let r = evidence(a, x, e, &tr).ok()?.reveal?;
                let plain = frontier_abi::world_index::seal::unpack(&r.plain).ok()?;
                Some((plain.dest, tr.arrive_bell, tr.faction))
            })
            .collect()
    };
    let key = |dest: &ProvinceKey| adr(province_address(&ctx, dest.coord()));
    let keys: Vec<Address> = to
        .iter()
        .flat_map(|(dest, arrive, faction)| {
            let places = places_of(&ctx, *dest, *arrive, *faction);
            places.into_iter().chain([key(dest)])
        })
        .collect();
    seen.read(port, keys).await?;
    let mut keys: Vec<Address> = vec![];
    for (dest, arrive, _) in &to {
        let read = |k: &Address| seen.get(k);
        let Some(region) = seen.province(a, &key(dest)).map(|p| p.region) else {
            continue;
        };
        let next = steps::resolved_next_at(&read, a, &key(dest)).unwrap_or(0);
        let b = next.min(*arrive);
        keys.extend(anchor_keys(t, b, region));
        keys.push(adr(clash_inputs_address(&ctx, *dest, b)));
        keys.push(adr(arrival_day_address(&ctx, *dest, day_of(b))));
    }
    seen.read(port, keys).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::KeeperConfig;
    use crate::engine::{EngineParams, StepReport};
    use crate::journal::Journal;
    use crate::pools::Payers;
    use crate::testkit::{self, FakePort, FakeSigner};
    use crate::Keeper;
    use fclient::addr::Addresses;
    use fclient::beacon::{fixture_dir, quicknet_info, FixtureDrand};
    use fclient::budgets::Budgets;
    use fclient::clock::SeasonClock;
    use fclient::decode::Season;
    use fclient::ports::Status;
    use fclient::{tx, Transaction};
    use frontier_abi::world_index::{
        arrival::WideArrivalSlot,
        expedition::AccountResolver,
        expedition_dispatch_ix as dx,
        expedition_transport::ExpeditionArrivalSlot,
        march::{transit_address, HOST_IDENTITY_FULL_REF_V1},
        seal::{self as wseal, WidePlain, WIDE_PLAIN_VERSION, WIDE_RESERVED_BYTES},
        tiles::WideTile,
        TileAddress, WideCoord, WideHostRef,
    };
    use permutation_rules::frontier::clash::SlotRefusal;
    use solana_instruction::AccountMeta;

    #[test]
    fn a_march_past_its_reckoned_deadline_is_not_given_up() {
        let mut d = ExpeditionDuty::default();
        let transit = adr([7; 32]);
        let key = format!("exp-reveal:{transit}:200");
        for (reason, given_up) in [
            ("deadline", false),
            ("reveal cutoff", false),
            ("late", true),
        ] {
            let (reason, code) = (reason.into(), None);
            d.on_outcome(&key, &Outcome::Dead { reason, code });
            assert_eq!(d.unrevealed.contains_key(&(transit, 200)), given_up);
            assert_eq!(d.refused.len(), usize::from(given_up));
            assert_eq!(d.refusals.len(), usize::from(given_up));
            assert!(d.stopped.is_empty(), "its other steps go on");
        }
    }

    /// P10 run 3: the Gather's batch was sized with a probe whose fee payer was not the probe's signer, so every size
    /// "failed" and the transit stopped ("no Gather batch from position 0 fits the packet"). The probe's payer is
    /// [`PROBE_PAYER`]; a one-position batch fits and the widest one stays within the packet.
    #[test]
    fn a_gather_batch_is_sized_against_the_packet_with_the_probe_signer() {
        let a = fclient::addr::Addresses::new(Address::new_from_array([3; 32]), 1);
        let ctx = steps::ctx_of(&a);
        let resolver =
            frontier_abi::world_index::expedition::AccountResolver::for_season(&ctx).unwrap();
        let world = resolver
            .legacy_host_ref(fclient::addr::host_id(128, 0, 1, 0, 0).unwrap())
            .unwrap()
            .key()
            .world();
        let dest = ProvinceKey::new(world, WideCoord::checked(129, 0).unwrap());
        let host = WideHostRef::new(
            ProvinceKey::new(world, WideCoord::checked(128, 0).unwrap()),
            1,
            0,
            0,
        )
        .unwrap();
        let arr = steps::Arrival {
            transit_slot: 0,
            external: Address::new_from_array([4; 32]),
            host,
            faction: 1,
            arrive: 21,
            dest,
            dest_key: Address::new_from_array([5; 32]),
            region: 2,
            position: 4,
            slot: Address::new_from_array([6; 32]),
            commit: [0; 32],
            seal: [0; frontier_abi::world_index::seal::WIDE_SEAL_LEN],
        };
        let read = |_: &Address| None;
        let len = |n: u8| {
            let ix =
                steps::gather_ix_with(&read, &a, &PROBE_PAYER, &arr, 21, 0, n, &a.anchor(21, 2))
                    .unwrap();
            encoded_len(std::slice::from_ref(&ix)).unwrap()
        };
        assert!(len(1) <= PACKET_BYTES, "one position fits: {}", len(1));
        let widest = (1..=steps::POSITIONS)
            .take_while(|&n| len(n) <= PACKET_BYTES)
            .last()
            .unwrap();
        assert!(widest >= 1 && len(widest) <= PACKET_BYTES);
        // a probe with another payer is an error, never a size
        let ix = steps::gather_ix_with(
            &read,
            &a,
            &Address::new_from_array([7; 32]),
            &arr,
            21,
            0,
            1,
            &a.anchor(21, 2),
        )
        .unwrap();
        assert!(encoded_len(std::slice::from_ref(&ix)).is_err());
    }

    // ---- keeper-marches: marches and their Reveals on a chain of accounts.
    // No key: drand is the workspace's recorded public quicknet rounds (a
    // march is sealed to one of them, as a player's is), the payers are
    // `FakeSigner`s, the chain is `FakePort` and follows the program's Reveal.

    /// A recorded quicknet round: T(ARRIVE) of the season below.
    const ROUND: u64 = 32_551_361;
    const ARRIVE: u32 = 200;
    const DEPART: u32 = 190;
    const REGION: u8 = 3;
    const SEASON: u64 = 7;

    fn bell_end() -> i64 {
        let q = quicknet_info();
        q.genesis_time + (ROUND as i64 - 1) * q.period as i64
    }

    /// A march on the chain.
    #[derive(Clone)]
    struct Walk {
        x: Address,
        host: WideHostRef,
        dest: ProvinceKey,
        b: OwnedBridgeTransit,
    }

    impl Walk {
        fn id(&self) -> MarchId {
            (self.x, ARRIVE)
        }
        fn key(&self) -> String {
            format!("exp-reveal:{}:{ARRIVE}", self.x)
        }
        /// The first Gather of its destination.
        fn gather(&self) -> String {
            let to = self.dest.coord();
            format!("exp-gather:{},{}:{ARRIVE}:0", to.p(), to.q())
        }
    }

    /// A march of `holding` that has left, before the feed shows more of it.
    fn track(holding: Address, slot: u8, home: (i16, i16)) -> ExpTrack {
        ExpTrack {
            holding,
            slot,
            home,
            depart_bell: DEPART,
            wires: vec![],
            origin_settled: false,
            ended: false,
            slot_seen: 1,
            records: 1,
        }
    }

    /// What the chain made of a Reveal: the march, the place it named, and
    /// the program's answer.
    type Tried = (Address, u8, Result<(), u32>);

    struct World {
        port: FakePort,
        payers: Payers<FakeSigner>,
        drand: FixtureDrand,
        rounds: Rounds,
        season: Season,
        a: Addresses,
        cfg: KeeperConfig,
        engine: Engine,
        seeds: SeedFinder,
        play: PlayDuty,
        duty: ExpeditionDuty,
        slot: u64,
        now: i64,
        /// So many of the next transactions get lost on their way.
        lose: usize,
        /// The payer of so many of the next Reveals cannot pay for the place.
        dry: usize,
        /// A status is final so many seconds after its transaction landed.
        finality: i64,
        /// The statuses to come, and when.
        statuses: Vec<(i64, fclient::ports::Signature, Status)>,
    }

    impl World {
        fn new() -> World {
            let q = quicknet_info();
            let drand = FixtureDrand::load(&fixture_dir(), q.clone()).expect("recorded rounds");
            assert!(drand.rounds.contains_key(&ROUND), "fixture round {ROUND}");
            let genesis = bell_end() - (ARRIVE as i64 + 1) * fclient::abi::BELL_SECS;
            let mut season = testkit::season(genesis, 1_008, &q);
            (season.reveal_window, season.window_next) = (300, 300);
            let a = Addresses::new(Address::new_from_array([0x5F; 32]), SEASON);
            let mut cfg = KeeperConfig::new(a.program, SEASON, Address::new_from_array([0xBE; 32]));
            cfg.roles = vec!["expeditions".into()];
            let budgets = Budgets::canonical_lane();
            let mut payers = testkit::fake_payers(&cfg, &budgets);
            let wallets: Vec<Address> = [&payers.reveal, &payers.delay]
                .iter()
                .flat_map(|p| p.keys.iter().map(|k| k.0))
                .collect();
            for k in wallets {
                payers.set_balance(k, 1_000_000_000);
            }
            let mut w = World {
                port: FakePort::default(),
                payers,
                rounds: Rounds::new(q.public_key),
                drand,
                season,
                a,
                cfg,
                engine: Engine::new(budgets, EngineParams::default()),
                seeds: SeedFinder::default(),
                play: PlayDuty::default(),
                duty: ExpeditionDuty::default(),
                slot: 100_000,
                now: bell_end() - 120,
                lose: 0,
                dry: 0,
                finality: 0,
                statuses: vec![],
            };
            for _ in 0..3 {
                w.after(20); // (the length of a slot)
            }
            w
        }

        /// The chain is behind a public node.
        fn public() -> World {
            let mut w = World::new();
            w.cfg.feed = crate::config::FeedSource::Rpc;
            w.engine.params.w_resend_slots = w.cfg.cap_resend_slots;
            w.finality = 13;
            w
        }

        /// Time passes: four slots a second.
        fn after(&mut self, secs: i64) {
            self.now += secs;
            self.slot += 4 * secs as u64;
            self.port.set_clock(self.slot, self.now);
            self.play.rate.observe(self.slot, self.now);
        }

        /// The Clock's reading `secs` after the arrival turn ended.
        fn at(&mut self, secs: i64) {
            let ahead = bell_end() + secs - self.now;
            assert!(ahead >= 0, "time only goes forward");
            self.after(ahead);
        }

        fn put(&self, k: Address, data: Vec<u8>) {
            self.port.put(k, testkit::acct(self.a.program, data));
        }

        fn data(&self, k: &Address) -> Option<Vec<u8>> {
            let all = self.port.accounts.lock().unwrap();
            all.get(k).map(|x| x.data.clone())
        }

        /// THE anchor of the arrival turn lands, `secs` after its end.
        fn anchor(&self, secs: i64) {
            let d = testkit::bell_anchor(SEASON, ARRIVE, REGION, bell_end() + secs, ROUND);
            self.put(self.a.anchor(ARRIVE, REGION), d);
        }

        /// The wide province at `dest` is open and resolved to `next`.
        fn open(&self, dest: ProvinceKey, next: u32) {
            let d = testkit::wide_province(SEASON, dest, REGION, next);
            let k = province_address(&steps::ctx_of(&self.a), dest.coord());
            self.put(adr(k), d);
        }

        /// A march of `troops` of `nation` under its own Citizen leaves rim
        /// province `n / 24` for the wide land beside it. `n` names its
        /// holding and the slot there.
        fn depart(&mut self, n: u8, nation: u8, troops: u32) -> Walk {
            let ctx = steps::ctx_of(&self.a);
            let resolver = AccountResolver::for_season(&ctx).unwrap();
            let (home, site, slot) = ((128, -((n / 24) as i32)), n % 12, n / 12 % 2);
            let id = fclient::addr::host_id(home.0, home.1, site, 0, 100 + n as u32).unwrap();
            let host = resolver.legacy_host_ref(id).unwrap();
            let from = TileAddress::new(host.key(), 0).unwrap();
            let ring = |at: &WideTile| at.province().coord().ring();
            let (dirs, to) = (0..6u8)
                .find_map(|dir| {
                    let (mut at, mut dirs) = (WideTile::of(from), vec![]);
                    while ring(&at) == 128 {
                        at = at.neighbors()[dir as usize]?;
                        dirs.push(dir);
                    }
                    (ring(&at) == 129).then_some((dirs, at))
                })
                .expect("the wide land is beside it");
            let (path_len, path) = permutation_rules::frontier::seal::encode_path(&dirs).unwrap();
            let plain = WidePlain {
                version: WIDE_PLAIN_VERSION,
                host,
                arrive_bell: ARRIVE,
                dest: to.province(),
                dest_tile: to.local(),
                stance: 0,
                retreat_bps: 0,
                path_len,
                path,
                reserved: [0; WIDE_RESERVED_BYTES],
            };
            let key = quicknet_info().public_key;
            let sealed = fclient::wide_seal::seal_wide(&plain, &host, ARRIVE, &key, ROUND).unwrap();
            let tr = WideTransit::depart(
                HOST_IDENTITY_FULL_REF_V1,
                host,
                0,
                nation,
                from,
                DEPART,
                ARRIVE,
                bell_end() - 6_000,
                troops,
                100,
                0,
                sealed.seal_root,
                0,
                0,
                [9; 32],
            )
            .unwrap();
            let citizen = [n + 1; 32];
            let b = OwnedBridgeTransit::new(&ctx, slot, tr, citizen).unwrap();
            let holding = self.a.holding(home.0, home.1, site);
            let x = steps::external_of(&self.a, &holding, slot);
            assert_eq!(x, adr(transit_address(&ctx, &holding.to_bytes(), slot)));
            self.put(x, b.to_bytes().to_vec());
            // Its Depart, as the feed shows it.
            let inner = wix::ExpeditionDepart {
                host: host.to_bytes(),
                transit_slot: slot,
                arrive_bell: ARRIVE,
                tip: 0,
                commit: sealed.commit,
                seal: sealed.seal,
            };
            let player = FakeSigner::payer("player", n as u32);
            let province = self.a.province(home.0, home.1);
            let ix = Instruction {
                program_id: self.a.program,
                accounts: [
                    (player.0, true),
                    (player.0, true),
                    (self.a.season, false),
                    (Address::new_from_array(citizen), false),
                    (holding, false),
                    (province, false),
                    (fclient::addr::system_program(), false),
                    (province, false),
                    (x, false),
                ]
                .map(|(k, signs)| AccountMeta::new(k, signs))
                .to_vec(),
                data: dx::encode(Kind::Depart, &inner.to_bytes()).unwrap(),
            };
            let budget = tx::TxBudget {
                cu_limit: 1,
                cu_price: 0,
                loaded_limit: 1,
                heap: None,
            };
            let hash = fclient::Hash::new_from_array([1; 32]);
            let landed = tx::build(&[ix], &budget, &[&player], &hash).unwrap();
            let mut track = track(holding, slot, (home.0 as i16, home.1 as i16));
            track.wires = vec![(tx::wire(&landed), Default::default())];
            self.play.index.expeditions.insert(x, track);
            Walk {
                x,
                host,
                dest: to.province(),
                b,
            }
        }

        /// The march's origin is settled, and the feed has shown it.
        fn settle_origin(&mut self, w: &Walk, destroyed: bool) {
            let troops = w.b.transit().dep_mass;
            let after = (!destroyed).then_some((troops, 0, 0));
            let ctx = steps::ctx_of(&self.a);
            let b = w.b.settle_origin(&ctx, destroyed, after).unwrap();
            self.put(w.x, b.to_bytes().to_vec());
            let e = self.play.index.expeditions.get_mut(&w.x).unwrap();
            e.origin_settled = true;
            e.records += 1;
        }

        /// The feed shows a Reveal that landed.
        fn show(&mut self, x: &Address) {
            let sent = self.port.sent.lock().unwrap().clone();
            let of = |t: &&Transaction| self.named(t).0 == *x;
            let wire = tx::wire(sent.iter().rfind(of).expect("sent"));
            let e = self.play.index.expeditions.get_mut(x).unwrap();
            e.wires.push((wire, Default::default()));
            e.records += 1;
        }

        /// The march a Reveal is of, and its instruction and accounts.
        fn named(&self, t: &Transaction) -> (Address, wix::ExpeditionReveal, Vec<Address>) {
            let wire = tx::wire(t);
            let got = steps::commands_in(&wire, &Default::default(), &self.a.program).unwrap();
            match got.as_slice() {
                [(steps::Landed::Reveal(r), keys)] => (keys[3], *r, keys.clone()),
                other => panic!("one Reveal a transaction: {other:?}"),
            }
        }

        /// The program's Reveal (`wide_expedition_reveal::stage`), as far as
        /// it decides which march gets which place, and until when.
        fn run(&self, t: &Transaction) -> Tried {
            let ctx = steps::ctx_of(&self.a);
            let (x, r, keys) = self.named(t);
            let b = OwnedBridgeTransit::from_bytes(&ctx, &self.data(&x).unwrap()).unwrap();
            let tr = b.transit();
            let plain = wseal::unpack(&r.plain).unwrap();
            let root = wseal::seal_root(&wseal::commit(&r.plain, &r.salt), &r.ct_hash);
            assert_eq!(root, tr.seal_root, "the plaintext is this march's");
            let places = places_of(&ctx, plain.dest, tr.arrive_bell, tr.faction);
            assert_eq!(keys[10..14], places, "the nation's four places");
            let clock = SeasonClock::from_season(&self.season);
            let anchor = self
                .data(&keys[4])
                .map(|d| BellAnchor::decode(&d).unwrap().a);
            let closed = anchor.is_some_and(|at| self.now >= clock.reveal_close(ARRIVE, at));
            let read = |k: &Address| self.port.accounts.lock().unwrap().get(k).cloned();
            let next = steps::resolved_next_at(&read, &self.a, &keys[8]).unwrap();
            let on_chain = places.map(|k| {
                let slot = ArrivalSlot::read(&ctx, &self.data(&k)?).unwrap();
                let s = slot.common();
                Some(WideSlotEntry {
                    host: s.host,
                    citizen: s.citizen,
                    troops: s.dep_mass,
                })
            });
            let me = WideSlotEntry {
                host: tr.host,
                citizen: b.original_owner(),
                troops: tr.dep_mass,
            };
            let answer = match wide_admit(plain.dest, ARRIVE, &on_chain, me) {
                _ if closed => Err(err::WINDOW_CLOSED),
                _ if next > ARRIVE => Err(err::LATCH_CLOSED),
                WideSlotDecision::Refuse(SlotRefusal::AlreadyIn) => Err(err::ALREADY_DONE),
                WideSlotDecision::Refuse(_) => Err(err::QUOTA_REFUSED),
                WideSlotDecision::Fill { slot } | WideSlotDecision::Displace { slot, .. } => {
                    if slot == r.target_i {
                        Ok(())
                    } else {
                        Err(err::SLOT_MOVED)
                    }
                }
            };
            if answer.is_ok() {
                let common = WideArrivalSlot {
                    season_id: SEASON,
                    dest: plain.dest,
                    bell: ARRIVE,
                    faction: tr.faction,
                    i: r.target_i,
                    transit_slot: r.transit_slot,
                    host: tr.host,
                    citizen: b.original_owner(),
                    unit: tr.unit,
                    stance: plain.stance,
                    tile: plain.dest_tile,
                    retreat_bps: plain.retreat_bps,
                    dealt_bps: tr.dealt_bps,
                    dep_mass: tr.dep_mass,
                    flags: 0,
                    beneficiary: r.beneficiary,
                    rent_to: keys[0].to_bytes(),
                    ev_slot: self.slot,
                    ev_price: 0,
                    ev_limit: 0,
                    ev_loaded: 0,
                    claimed: false,
                };
                let slot = ExpeditionArrivalSlot::new(&ctx, common, 0).unwrap();
                let d = slot.to_bytes(&ctx).unwrap().to_vec();
                self.put(places[r.target_i as usize], d);
            }
            (x, r.target_i, answer)
        }

        /// One look at the marches.
        async fn look(&mut self) -> PortResult<()> {
            let t = Tick {
                slot: self.slot,
                now: self.now,
                season: &self.season,
                clock: SeasonClock::from_season(&self.season),
                addrs: &self.a,
                cfg: &self.cfg,
            };
            let anchors = BTreeMap::new();
            self.duty
                .plan_reveals(
                    &t,
                    &self.port,
                    &self.drand,
                    &mut self.rounds,
                    &mut self.engine,
                    &mut self.play,
                    &anchors,
                )
                .await
        }

        /// One scan of the other steps; returns what is pending then.
        async fn scan(&mut self) -> Vec<String> {
            let t = Tick {
                slot: self.slot,
                now: self.now,
                season: &self.season,
                clock: SeasonClock::from_season(&self.season),
                addrs: &self.a,
                cfg: &self.cfg,
            };
            let anchors = BTreeMap::new();
            self.duty
                .plan(
                    &t,
                    &self.port,
                    &mut self.engine,
                    &self.play,
                    &mut self.seeds,
                    &anchors,
                )
                .await
                .unwrap();
            self.engine.pending_keys()
        }

        /// A round of `Keeper::marches`: looks, sends, and two seconds later
        /// hears what the chain made of it.
        async fn round(&mut self) -> Vec<Tried> {
            self.look().await.unwrap();
            let before = self.port.sent.lock().unwrap().len();
            let mut r = StepReport::default();
            self.engine
                .send_some(
                    &self.port,
                    &mut self.payers,
                    None,
                    self.slot,
                    &mut r,
                    None,
                    |w| w.class == Class::W,
                    None,
                )
                .await;
            let sent = self.port.sent.lock().unwrap()[before..].to_vec();
            let mut tried = vec![];
            for t in &sent {
                if self.lose > 0 {
                    self.lose -= 1;
                    continue;
                }
                let got = if self.dry > 0 {
                    self.dry -= 1;
                    let (x, r, _) = self.named(t);
                    (x, r.target_i, Err(err::INSUFFICIENT))
                } else {
                    self.run(t)
                };
                let code = got.2.err();
                let status = Status {
                    slot: self.slot,
                    err: code.map(|c| format!("InstructionError(3, Custom({c}))")),
                    code,
                };
                let final_at = self.now + self.finality;
                self.statuses.push((final_at, tx::signature(t), status));
                tried.push(got);
            }
            self.after(2);
            for (at, sig, status) in std::mem::take(&mut self.statuses) {
                if at <= self.now {
                    self.port.statuses.lock().unwrap().insert(sig, status);
                } else {
                    self.statuses.push((at, sig, status));
                }
            }
            let seen = self.engine.poll(&self.port, None, self.slot).await;
            for (key, o) in &seen.outcomes {
                self.duty.on_outcome(key, o);
            }
            tried
        }

        fn ended(&mut self, w: &Walk, code: Option<u32>, err: &str) {
            let o = Outcome::Failed {
                code,
                err: err.into(),
                slot: self.slot,
            };
            self.duty.on_outcome(&w.key(), &o);
        }

        fn words(&self, w: &Walk) -> &str {
            self.duty.reveals.get(&w.x).map_or("", |s| s.as_str())
        }

        /// What a [`Tick`] of this world refers to.
        fn facts(&self) -> (Season, Addresses, KeeperConfig) {
            (self.season.clone(), self.a.clone(), self.cfg.clone())
        }

        /// A keeper of this world, which has read its feed.
        fn keeper(self) -> Keeper<FakePort, FixtureDrand, FakeSigner> {
            let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
            let payer = FakeSigner::payer;
            let mut k =
                Keeper::with_payer_keys(self.cfg, self.port, self.drand, Some(journal), payer)
                    .unwrap();
            k.payers = self.payers;
            k.health.saw_clock(self.now);
            k.feed_from = Some(self.now);
            k.season = Some(self.season);
            k.play.index = self.play.index;
            k.engine.set_feed_ready(true);
            k
        }
    }

    /// How many marches wait for the anchor of a turn is known before the
    /// windows of older turns open. After a start no march has been looked at,
    /// and only its record says when one arrives: twelve turns opened
    /// together, however many arrived in them.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_marches_are_counted_before_their_windows_open() {
        let mut w = World::public();
        for n in 0..3 {
            w.depart(n, n + 1, 50);
        }
        let (season, addrs, cfg) = w.facts();
        let mut t = Tick {
            slot: w.slot,
            now: w.now,
            season: &season,
            clock: SeasonClock::from_season(&season),
            addrs: &addrs,
            cfg: &cfg,
        };
        for calls in [1, 0] {
            let index = &w.play.index;
            w.duty.read_new(&t, &w.port, index).await.unwrap();
            assert_eq!(w.port.take_calls().len(), calls);
            assert_eq!(w.duty.waiting(), [ARRIVE; 3]);
        }
        let mut k = w.keeper();
        k.late_anchors(&mut t, &mut StepReport::default()).await;
        assert_eq!(k.beacon.marches, [(ARRIVE, 3)].into());
    }

    /// The program does not support a step of one march and says so. The
    /// keeper took it for a program without expeditions and switched the whole
    /// role off: no march of anybody was revealed until it was started again.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_step_not_supported_for_one_march_stops_that_march_only() {
        let mut w = World::public();
        let (odd, other) = (w.depart(0, 1, 50), w.depart(1, 2, 50));
        w.open(other.dest, 150);
        w.at(5);
        w.anchor(2);
        w.cfg.roles.push("reveal".into());
        let ((season, addrs, mut cfg), slot, now) = (w.facts(), w.slot, w.now);
        let mut k = w.keeper();
        let answer = |step: &str| {
            let (code, reason) = (Some(err::NOT_IMPLEMENTED), "NotImplemented".into());
            let key = format!("{step}:{}:{ARRIVE}", odd.x);
            (key, Outcome::Dead { code, reason })
        };
        let steps = ["exp-origin", "exp-reveal", "exp-settle"];
        let said = StepReport {
            outcomes: steps.map(answer).into(),
            ..StepReport::default()
        };
        k.note_step(slot, &said);
        // (a pass leaves out the roles that are off)
        cfg.roles
            .retain(|r| !k.unsupported_roles.contains(r.as_str()));
        let mut t = Tick {
            slot,
            now,
            season: &season,
            clock: SeasonClock::from_season(&season),
            addrs: &addrs,
            cfg: &cfg,
        };
        k.play.feed_read = true;
        k.marches(&mut t, &mut StepReport::default()).await.unwrap();
        let sent = k.port.sent.lock().unwrap().clone();
        let named = |t: &Transaction| t.message.account_keys.contains(&other.x);
        assert!(sent.iter().any(named), "the other march's Reveal goes out");
    }

    /// Where a march has arrived the province is three turns behind, and nobody
    /// has opened the first of them. The scan of a new process begins after it;
    /// where no other province of the region was as far behind nobody asked for
    /// it, and that province was never settled again.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_destination_asks_for_the_turn_it_waits_for() {
        let mut w = World::public();
        let walk = w.depart(0, 1, 50);
        w.open(walk.dest, ARRIVE - 3);
        w.at(5);
        w.anchor(2);
        assert_eq!(w.round().await, [(walk.x, 0, Ok(()))]);
        w.show(&walk.x);
        w.settle_origin(&walk, false);
        w.scan().await;
        assert!(w.duty.last[&walk.x].contains("THE anchor not posted yet"));
        let asked = w.duty.anchor_wanted.clone();
        assert_eq!(asked, [(ARRIVE - 3, REGION)].into());
        let mut k = w.keeper();
        k.expeditions.anchor_wanted = asked;
        k.pass_on_wanted();
        assert_eq!(k.beacon.wanted, [(REGION, ARRIVE - 3)].into());
    }

    /// The payer of a Reveal cannot pay for the place: that says nothing about
    /// the march, and it was given up. It goes out again; and refused for the
    /// third time it does not hold back the others of its nation any longer.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_wallet_that_is_short_costs_no_march() {
        let mut w = World::public();
        w.finality = 0;
        let small = w.depart(0, 1, 40);
        let large = w.depart(1, 1, 60);
        let middle = w.depart(2, 1, 50);
        w.open(small.dest, 150);
        w.at(5);
        w.anchor(2);
        w.dry = 3;
        let mut got = vec![];
        for _ in 0..12 {
            got.extend(w.round().await);
        }
        let dry = (large.x, 0, Err(err::INSUFFICIENT));
        let lands = |m: &Walk, place| (m.x, place, Ok(()));
        let went = [lands(&middle, 0), lands(&large, 1), lands(&small, 2)];
        assert_eq!(got[..3], [dry; 3]);
        assert_eq!(got[3..], went);
        assert!(w.duty.unrevealed.is_empty() && w.duty.to_reveal == 0);
    }

    /// The marches of a season's last turns arrive when it has ended. The
    /// program reveals and settles them then, too; the keeper left them alone,
    /// and each was lost whole. One that arrives after the end never can be
    /// revealed: no turn from then on has an anchor.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_the_last_marches_of_a_season_are_revealed_after_its_end() {
        for (end, sent) in [(ARRIVE + 1, true), (ARRIVE, false)] {
            let mut w = World::public();
            w.season.end_bell = end;
            let m = w.depart(0, 1, 50);
            w.open(m.dest, ARRIVE);
            w.at(5);
            w.season.status = fclient::abi::status::ENDED;
            w.anchor(2);
            let want = if sent { vec![(m.x, 0, Ok(()))] } else { vec![] };
            assert_eq!(w.round().await, want);
            if !sent {
                assert_eq!(w.duty.to_reveal, 0);
                continue;
            }
            w.settle_origin(&m, false);
            w.show(&m.x);
            w.at(320);
            assert!(w.scan().await.contains(&m.gather()), "{:?}", w.duty.last);
        }
        // (nobody waits for marches the keeper does not reveal)
        let mut w = World::public();
        w.duty.to_reveal = 1;
        w.cfg.roles.clear();
        w.look().await.unwrap();
        assert_eq!(w.duty.to_reveal, 0);
    }

    /// A march to a province that was opened after its turn: the program takes
    /// no Reveal there, before or after the anchor. It was sent again and
    /// again until the window closed, and counted as the keeper's loss.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_place_opened_too_late_takes_no_march() {
        let mut w = World::public();
        let m = w.depart(0, 1, 50);
        w.open(m.dest, ARRIVE + 1);
        w.at(5);
        assert_eq!(w.round().await, vec![]);
        assert!(
            w.words(&m).starts_with("Reveal given up"),
            "{}",
            w.words(&m)
        );
        assert_eq!(w.duty.unrevealed[&m.id()].missed, None);
        assert_eq!((w.duty.to_reveal, w.duty.waiting()), (0, vec![]));
    }

    /// drand has published the round and does not serve it yet: the march is
    /// still to be revealed.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_round_not_served_yet_is_waited_for() {
        let mut w = World::public();
        let held = w.drand.rounds.remove(&ROUND).unwrap();
        let m = w.depart(0, 1, 50);
        w.open(m.dest, 150);
        w.at(5);
        w.anchor(2);
        assert_eq!(w.round().await, vec![]);
        assert_eq!(w.duty.to_reveal, 1, "{}", w.words(&m));
        w.drand.rounds.insert(ROUND, held);
        assert_eq!(w.round().await, vec![(m.x, 0, Ok(()))]);
    }

    /// A node that is behind shows the last march of the same transit. What
    /// it said was kept, and this march was never revealed.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_the_record_of_the_last_march_is_not_kept() {
        let mut w = World::public();
        let last = w.depart(0, 1, 50);
        let old = w.data(&last.x).unwrap();
        let m = w.depart(0, 1, 70);
        assert_eq!(m.x, last.x);
        let new = w.data(&m.x).unwrap();
        w.open(m.dest, 150);
        w.at(5);
        w.anchor(2);
        w.put(m.x, old);
        assert_eq!(w.round().await, vec![]);
        w.put(m.x, new);
        assert_eq!(w.round().await, vec![(m.x, 0, Ok(()))]);
    }

    /// A keeper that has not read what happened since counts no march as lost.
    /// And what it says about marches does not grow for ever.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_what_is_known_from_before_loses_no_march() {
        let mut w = World::public();
        let m = w.depart(0, 1, 50);
        w.open(m.dest, 150);
        w.at(5);
        w.anchor(2);
        w.at(400);
        for stale in [true, false] {
            w.duty.stale = stale;
            assert_eq!(w.round().await, vec![]);
            assert_eq!(w.duty.unrevealed.is_empty(), stale);
            assert_eq!(w.duty.to_reveal, 0);
        }
        for n in 0..SHOWN as u32 + 9 {
            let key = format!("exp-gather:0,129:{n}:0");
            let why = "refused".to_string();
            let refused = Outcome::Failed {
                code: Some(err::BAD_PLAINTEXT),
                err: why,
                slot: 1,
            };
            w.duty.on_outcome(&key, &refused);
        }
        assert_eq!(w.duty.refused.len(), SHOWN);
        assert!(w.duty.refused[0].0.contains(":9:"), "the oldest go");
        w.play.index.expeditions.get_mut(&m.x).unwrap().ended = true;
        w.duty.refresh(&w.play.index);
        assert!(w.duty.unrevealed.is_empty());
    }

    /// A home that is turns behind settles a march's origin after its window.
    /// The keeper used to wait for that, and the march was lost whole. The
    /// program takes the Reveal before.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_march_is_revealed_while_its_home_is_behind() {
        let mut w = World::new();
        let (behind, settled) = (w.depart(0, 1, 50), w.depart(1, 2, 50));
        w.settle_origin(&settled, false);
        w.open(behind.dest, 150);
        assert_eq!(behind.dest, settled.dest);
        w.at(-5);
        assert_eq!(w.round().await, vec![], "its turn has not ended");
        w.at(5);
        w.anchor(2);
        let mut got = w.round().await;
        got.sort();
        let mut want = vec![(behind.x, 0, Ok(())), (settled.x, 0, Ok(()))];
        want.sort();
        assert_eq!(got, want);
        // Before the feed shows them, too, they are not sent again.
        w.after(5);
        assert_eq!(w.round().await, vec![]);
        assert_eq!(
            (w.words(&behind), w.words(&settled)),
            ("revealed", "revealed")
        );
        assert!(w.duty.unrevealed.is_empty() && w.duty.stopped.is_empty());
    }

    /// A nation has four places at a province in a turn, and the program
    /// refuses a Reveal that does not name the place its march gets. Two
    /// marches of one nation both named the first: one of them was refused,
    /// a pass later the next, and after five refusals it was given up.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_marches_of_one_nation_take_their_places_in_order() {
        let mut w = World::new();
        let small = w.depart(0, 1, 40);
        let large = w.depart(1, 1, 60);
        let same = w.depart(2, 1, 40);
        w.open(small.dest, 150);
        w.at(5);
        w.anchor(2);
        let got = w.round().await;
        assert_eq!(got.len(), 3);
        assert_eq!(got[0], (large.x, 0, Ok(())), "the larger march first");
        assert_eq!([got[1].1, got[2].1], [1, 2]);
        assert!(got.iter().all(|(_, _, a)| a.is_ok()), "{got:?}");
        for m in [&small, &large, &same] {
            w.after(5);
            w.round().await;
            assert_eq!(w.words(m), "revealed");
        }
    }

    /// The fifth march of a nation has a place only if it is larger than one
    /// of the four. It is not counted as lost if it is not.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_the_four_places_go_to_the_four_largest() {
        let mut w = World::new();
        let troops = [20, 50, 10, 40, 30];
        let m: Vec<Walk> = (0..5).map(|n| w.depart(n, 1, troops[n as usize])).collect();
        w.open(m[0].dest, 150);
        w.at(5);
        w.anchor(2);
        let sent = |i: usize, place| (m[i].x, place, Ok(()));
        let got = w.round().await;
        assert_eq!(got, vec![sent(1, 0), sent(3, 1), sent(4, 2), sent(0, 3)]);
        w.round().await;
        assert!(w
            .words(&m[2])
            .starts_with("Reveal given up: its nation's places"));
        assert_eq!(w.duty.unrevealed[&m[2].id()].missed, None);
        // A larger one the feed shows later takes the smallest's place.
        let late = w.depart(5, 1, 25);
        assert_eq!(w.round().await, vec![(late.x, 3, Ok(()))]);
        assert_eq!(w.duty.unrevealed.len(), 1);
    }

    /// One of 33 transactions is lost on its way. The next version goes out
    /// two seconds later, not with the next pass: that can come after the
    /// window.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_lost_reveal_goes_out_again() {
        let mut w = World::new();
        let (first, second) = (w.depart(0, 1, 60), w.depart(1, 1, 40));
        w.open(first.dest, 150);
        w.at(5);
        w.anchor(2);
        w.lose = 1;
        // The second one names the place it has when the first is there.
        let moved = Err(err::SLOT_MOVED);
        assert_eq!(w.round().await, vec![(second.x, 1, moved)]);
        assert!(w.words(&second).ends_with("bell 200 slot 1"));
        assert_eq!(w.round().await, vec![(first.x, 0, Ok(()))]);
        assert_eq!(w.words(&second), "waits for a Reveal of its nation");
        w.after(4); // (the wait after a refusal)
        assert_eq!(w.round().await, vec![(second.x, 1, Ok(()))]);
        assert!(w.duty.unrevealed.is_empty());
    }

    /// On a public node a status is final 13 seconds after the landing, and
    /// transactions land in any order. There the marches of a nation go one
    /// after the other: the next when the last one stands in its place, and
    /// one that got lost once more before it.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_marches_of_one_nation_go_one_by_one_on_a_public_node() {
        let mut w = World::public();
        let small = w.depart(0, 1, 40);
        let large = w.depart(1, 1, 60);
        let middle = w.depart(2, 1, 50);
        let other = w.depart(3, 2, 10);
        w.open(small.dest, 150);
        w.at(5);
        w.anchor(2);
        w.lose = 1;
        let lands = |m: &Walk, place| vec![(m.x, place, Ok(()))];
        // (the first one gets lost; it had four seconds to be seen)
        for (want, left) in [
            (lands(&other, 0), 4),
            (vec![], 3),
            (lands(&large, 0), 3),
            (lands(&middle, 1), 2),
            (lands(&small, 2), 1),
            (vec![], 0),
        ] {
            assert_eq!(w.round().await, want);
            assert_eq!(w.duty.to_reveal, left);
        }
        for _ in 0..7 {
            assert_eq!(w.round().await, vec![]);
        }
        assert!(w.engine.pending_keys().is_empty());
        for m in [&small, &large, &middle, &other] {
            assert_eq!(w.words(m), "revealed");
        }
        assert!(w.duty.waiting().is_empty() && w.duty.unrevealed.is_empty());
    }

    /// The keeper looked at the first 99 marches of a scan only, and in a
    /// catch-up there is one scan a pass. All of them are looked at, in a few
    /// calls.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_every_march_of_a_turn_is_revealed() {
        let mut w = World::new();
        let n = PER_SCAN as u8 + 21; // (four a nation at each of five places)
        let all: Vec<Walk> = (0..n).map(|i| w.depart(i, i % 6, 50)).collect();
        let places: BTreeSet<Vec<u8>> = all
            .iter()
            .map(|m| m.dest.coord().sort_key().to_vec())
            .collect();
        assert_eq!(places.len(), 5);
        for m in &all {
            w.open(m.dest, 150);
        }
        w.at(5);
        w.anchor(2);
        w.port.take_calls();
        w.look().await.unwrap();
        assert_eq!(
            w.port.take_calls().len(),
            5,
            "calls of a look at {n} marches"
        );
        w.after(1);
        let got = w.round().await;
        assert_eq!(got.len(), n as usize);
        assert!(got.iter().all(|(_, _, a)| a.is_ok()), "{got:?}");
        let moved: BTreeSet<Address> = got.iter().map(|(x, _, _)| *x).collect();
        assert_eq!(moved.len(), n as usize);
    }

    /// The other steps come in turns of [`PER_SCAN`].
    #[test]
    fn fkc_exp_every_march_has_its_turn() {
        let mut d = ExpeditionDuty::default();
        let mut index = PlayIndex::default();
        let n = 2 * PER_SCAN + 7;
        for i in 0..n {
            let mut k = [1; 32];
            k[..8].copy_from_slice(&(i as u64).to_be_bytes());
            let e = track(adr([2; 32]), 0, (128, 0));
            index.expeditions.insert(adr(k), e);
        }
        let mut seen = BTreeSet::new();
        for _ in 0..3 {
            let now = d.in_turn(&index);
            assert_eq!(now.len(), PER_SCAN);
            seen.extend(now.into_iter().map(|(x, _)| x));
        }
        assert_eq!(seen.len(), n);
    }

    /// A refused Reveal ended every other step of the march, too: its village
    /// could never send another.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_refused_reveal_leaves_the_other_steps() {
        let mut w = World::new();
        let m = w.depart(0, 1, 50);
        w.open(m.dest, 150);
        w.at(5);
        w.anchor(2);
        w.look().await.unwrap();
        assert!(w.engine.is_pending(&m.key()));
        // A wallet that ran dry, or a place not free yet, is no refusal.
        let dry = "InsufficientFundsForRent { account_index: 0 }";
        for (code, why) in [(None, dry), (Some(err::QUOTA_REFUSED), "QuotaRefused")] {
            w.ended(&m, code, why);
            assert!(w.duty.unrevealed.is_empty() && w.duty.stopped.is_empty());
        }
        w.ended(&m, Some(err::BAD_PLAINTEXT), "BadPlaintext");
        assert_eq!(w.duty.unrevealed[&m.id()].missed, None);
        // The home is resolved past the departure.
        let home = w.a.province(128, 0);
        w.put(home, testkit::province_v2(128, 0, DEPART + 1));
        let origin = format!("exp-origin:{}:{DEPART}", m.x);
        assert!(w.scan().await.contains(&origin));
        // A refusal of that one stops the march, until it has another record.
        let refused = Outcome::Failed {
            code: Some(err::BAD_PLAINTEXT),
            err: "refused".into(),
            slot: w.slot,
        };
        w.duty.on_outcome(&origin, &refused);
        assert!(w.duty.stopped.contains_key(&m.x));
        w.after(5);
        w.scan().await;
        assert_eq!(w.duty.stopped[&m.x].records, 1);
        w.settle_origin(&m, false);
        w.after(5);
        w.scan().await;
        assert_eq!(w.duty.stopped[&m.x].records, 2, "looked at again");
    }

    /// A march revealed and then destroyed at its origin keeps its place at
    /// the destination, and no turn there is resolved before that place is
    /// gathered: the province stood still for good.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_march_destroyed_at_its_origin_does_not_stop_its_destination() {
        let mut w = World::new();
        let m = w.depart(0, 1, 50);
        w.open(m.dest, ARRIVE);
        w.at(5);
        w.anchor(2);
        assert_eq!(w.round().await, vec![(m.x, 0, Ok(()))]);
        w.settle_origin(&m, true);
        w.show(&m.x);
        w.at(320);
        assert!(w.scan().await.contains(&m.gather()), "{:?}", w.duty.last);
        assert!(w.duty.stopped.is_empty());
    }

    /// Not every node shows a Reveal and the place it took at once.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_what_a_node_does_not_show_yet_is_waited_for() {
        let mut w = World::new();
        let m = w.depart(0, 1, 50);
        w.at(5);
        w.anchor(2);
        assert_eq!(w.round().await, vec![]);
        assert_eq!(w.words(&m), "its destination province is not open");
        assert!(w.duty.unrevealed.is_empty());
        w.open(m.dest, ARRIVE);
        w.after(4);
        assert_eq!(w.round().await, vec![(m.x, 0, Ok(()))]);
        w.settle_origin(&m, false);
        w.show(&m.x);
        let place = places_of(&steps::ctx_of(&w.a), m.dest, ARRIVE, 1)[0];
        let there = w.port.accounts.lock().unwrap().remove(&place).unwrap();
        w.at(320);
        assert_eq!(w.scan().await, Vec::<String>::new());
        assert!(w.duty.stopped.is_empty(), "{:?}", w.duty.last);
        w.port.put(place, there);
        w.after(5);
        assert!(w.scan().await.contains(&m.gather()), "{:?}", w.duty.last);
    }

    /// A march that was not revealed in time is counted as lost, whoever
    /// says so first: the keeper's own look at the window, or the program.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_march_is_lost_when_its_window_closes() {
        for refused in [None, Some(err::WINDOW_CLOSED), Some(err::LATCH_CLOSED)] {
            let mut w = World::new();
            let m = w.depart(0, 1, 50);
            w.open(m.dest, 150);
            w.at(290);
            w.anchor(2);
            if let Some(code) = refused {
                w.look().await.unwrap();
                w.ended(&m, Some(code), "too late");
                assert!(w.duty.unrevealed.is_empty());
                w.engine.cancel_at_cutoff(&m.key());
            }
            w.at(303);
            assert_eq!(w.round().await, vec![]);
            let lost = &w.duty.unrevealed[&m.id()];
            assert_eq!(lost.missed, Some(bell_end() + 302), "{lost:?}");
            assert_eq!(w.duty.lost, [Some(bell_end() + 302)]);
            assert!(w.duty.stopped.is_empty());
        }
    }

    /// Reveals the keeper had given up, and one whose landing it saw before
    /// the feed did.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_a_reveal_that_landed_is_remembered() {
        let mut w = World::new();
        let m = w.depart(0, 1, 50);
        w.open(m.dest, 150);
        w.at(5);
        w.anchor(2);
        assert_eq!(w.round().await, vec![(m.x, 0, Ok(()))]);
        // Another record of the march comes first, from a node that does not
        // show the place yet.
        let place = places_of(&steps::ctx_of(&w.a), m.dest, ARRIVE, 1)[0];
        let there = w.port.accounts.lock().unwrap().remove(&place).unwrap();
        w.settle_origin(&m, false);
        w.after(5);
        assert_eq!(w.round().await, vec![]);
        assert_eq!(w.words(&m), "revealed");
        w.port.put(place, there.clone());
        // One that the process before this one revealed: the feed does not
        // show it yet, and this one has sent nothing. It saw it in its place
        // once; the next answer comes from a node that is behind.
        w.duty = ExpeditionDuty::default();
        w.after(5);
        assert_eq!(w.round().await, vec![]);
        assert_eq!(w.words(&m), "revealed");
        w.port.accounts.lock().unwrap().remove(&place);
        w.after(5);
        assert_eq!(w.round().await, vec![]);
        assert_eq!(w.words(&m), "revealed");
        w.port.put(place, there);
        // One another keeper revealed after this one had given it up.
        let why = "refused".to_string();
        w.duty.give_up(m.id(), why, None);
        w.show(&m.x);
        w.after(5);
        w.round().await;
        assert!(w.duty.unrevealed.is_empty());
        assert_eq!(w.words(&m), "revealed");
    }

    /// The next march from the same village has the same address.
    #[tokio::test(start_paused = true)]
    async fn fkc_exp_the_next_march_from_a_village_starts_afresh() {
        let mut w = World::new();
        let m = w.depart(0, 1, 50);
        w.open(m.dest, 150);
        w.at(5);
        w.anchor(2);
        w.look().await.unwrap();
        w.ended(&m, Some(err::BAD_PLAINTEXT), "BadPlaintext");
        let (why, records) = ("refused".into(), 1);
        w.duty.stopped.insert(m.x, Stopped { why, records });
        let before = w.duty.marches[&m.x].opened.clone();
        assert!(before.is_some());
        let next = w.depart(0, 1, 70);
        assert_eq!((next.x, next.host), (m.x, m.host));
        let e = w.play.index.expeditions.get_mut(&m.x).unwrap();
        (e.depart_bell, e.records) = (DEPART + 5, 3);
        w.duty.refresh(&w.play.index);
        assert!(w.duty.stopped.is_empty());
        assert!(w.duty.marches[&m.x].opened.is_none());
    }
}
