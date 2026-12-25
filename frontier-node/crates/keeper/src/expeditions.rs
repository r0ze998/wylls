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

use fclient::abi::{err, status, Class};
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
use crate::engine::{refusal_of, BuildCtx, Engine, Outcome, WriteSpec};
use crate::expedition_steps as steps;
use crate::play::{PlayDuty, SlotRate, SLOT_MOVED_RETRIES};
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
    /// Verified public signatures by round (T(arrive)).
    sigs: BTreeMap<u64, [u8; 48]>,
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

/// Whether this scan goes ahead: the role is on, the season runs, and the
/// scan before was [`SCAN_SLOTS`] ago.
fn scans(t: &Tick<'_>, last: &mut Option<u64>) -> bool {
    let goes = t.cfg.has_role("expeditions")
        && t.season.effective_status(t.now) == status::RUNNING
        && last.is_none_or(|s| t.slot >= s.saturating_add(SCAN_SLOTS));
    if goes {
        *last = Some(t.slot);
    }
    goes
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
                self.landed.push((key.to_string(), *slot));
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
                self.refused.push((key.to_string(), why.clone()));
                // Another march took the place first: read again, sent again.
                if let (Some(id), Some(err::SLOT_MOVED)) = (march, *code) {
                    let moved = self.of(id).map_or(0, |m| {
                        m.moved = m.moved.saturating_add(1);
                        m.moved
                    });
                    if moved > SLOT_MOVED_RETRIES {
                        self.give_up(id, format!("refused {moved} times: {why}"), None);
                    }
                    return;
                }
                // The window is closed: the next look sees that, too, and
                // counts the march as lost.
                let closed = matches!(code, Some(err::WINDOW_CLOSED | err::LATCH_CLOSED));
                // (a wallet that ran dry, an anchor not there yet: planned
                // again, like every other duty's write)
                if refusal_of(o).is_none() || (march.is_some() && closed) {
                    return;
                }
                if let Some(id) = march {
                    self.give_up(id, format!("refused: {why}"), None);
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

    /// Gives the Reveal of a march up (its other steps go on). Returns the
    /// decision's words.
    fn give_up(&mut self, id: MarchId, why: String, missed: Option<i64>) -> String {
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
        if !scans(t, &mut self.last_look) {
            return Ok(());
        }
        let a = t.addrs;
        let ctx = steps::ctx_of(a);
        self.refresh(&play.index);
        let live = || play.index.expeditions.iter().filter(|(_, e)| !e.ended);
        // (one whose origin is settled waits for nothing there)
        play.expedition_bells = live()
            .filter(|(_, e)| !e.origin_settled)
            .map(|(_, e)| (e.home.0, e.home.1, e.depart_bell))
            .collect();
        let mut seen = Seen::default();
        let unread: Vec<Address> = self
            .marches
            .iter()
            .filter(|(_, m)| m.seen.is_none())
            .map(|(x, _)| *x)
            .collect();
        seen.read(port, unread).await?;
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
        let a = t.addrs;
        let m = self.marches.get_mut(&x).ok_or("not looked at yet")?;
        let (b, ev) = match &m.seen {
            Some(s) => s.clone(),
            None => {
                let read = |k: &Address| seen.get(k);
                let (_, b) = steps::bridge_of(&read, a, &e.holding, e.slot)?
                    .ok_or("no bridge transit record (closed or not yet landed)")?;
                let ev = evidence(a, &x, e, &b.transit())?;
                m.seen.insert((b, ev)).clone()
            }
        };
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
        if tr.arrive_bell >= t.clock.bell_at(t.now).unwrap_or(0) {
            return Err(format!("arrival bell {} not ended", tr.arrive_bell));
        }
        let round = t.clock.tlock_round(tr.arrive_bell);
        if t.clock.drand.round_time(round) > t.now {
            return Err(format!("T(arrive) round {round} not published"));
        }
        let sig48 = match self.sigs.get(&round) {
            Some(s) => *s,
            None => {
                let got = rounds.get(drand, round, t.slot).await;
                let b = got.ok_or_else(|| format!("round {round} not served yet"))?;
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
                    Err(er) => return Err(self.give_up(id, format!("not revealable: {er}"), None)),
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
    /// `SlotMoved`, read again and sent again).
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
                    words = self.give_up(m.id, words, None);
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
            if landed {
                if let Some(x) = self.marches.get_mut(&m.id.0) {
                    x.revealed = true;
                }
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
        for m in group {
            let place = match wide_admit(dest, arrive, &places, m.me) {
                WideSlotDecision::Fill { slot } | WideSlotDecision::Displace { slot, .. } => {
                    places[slot as usize] = Some(m.me);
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
                let words = if engine.cancel_at_cutoff(&m.key) {
                    let why = format!(
                        "the reveal window of bell {arrive} closed unrevealed (closes at {c}, now {})",
                        t.now
                    );
                    self.give_up(m.id, why, place.map(|_| c))
                } else {
                    "the reveal window closes; the Reveal sent can still land".into()
                };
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
        // One on its way, or held back: those below it learn their place when
        // it has landed or left the group.
        let mut wait = !sent.is_empty();
        for (rank, (m, place)) in ranked.into_iter().enumerate() {
            let x = m.id.0;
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
                    let (id, key) = (m.id, m.key.clone());
                    match reveal(t, engine, m, region, i, close, rate) {
                        Ok(true) => {
                            engine.set_bid_bonus(&key, n - rank as u64);
                            let to = dest.coord();
                            let (p, q) = (to.p(), to.q());
                            format!("ExpeditionReveal → ({p}, {q}) bell {arrive} slot {i}")
                        }
                        Ok(false) => {
                            wait = true;
                            "its Reveal waits after a refusal".into()
                        }
                        Err(why) => {
                            wait = true;
                            self.give_up(id, why, None)
                        }
                    }
                }
            };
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
    use frontier_abi::world_index::{WideCoord, WideHostRef};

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
}
