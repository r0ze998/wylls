//! V7 — replay (contract §5.11, §8.5).
//!
//! - **Clashes:** every CLASH is re-run with `clash::resolve_clash` from the
//!   chain's own inputs — the Province as the last transaction before the
//!   resolve left it, the gathered ClashInputs, THE seed `S(bell, r)` — by
//!   [`ContractBuilder`] (§5.11 ResolveFromInputs); the outcome digest, the
//!   engagements and the packed fates must be the record's, the Province
//!   must be resolved through the bell afterwards, and each province's
//!   CLASH and SKIP records must advance `resolved_next` one bell at a time
//!   from its opening; the Province and ClashInputs the resolve wrote must
//!   be the outcome's write-back ([`writeback`], integ-W4 review).
//! - **Quiet skips:** no bell of a SKIP run has a REVEAL (an ArrivalSlot)
//!   before it (`SkipOverArrival`); the run is replayed bell by bell
//!   ([`crate::skip`], W5-D): the day's camp check, the kernel's
//!   `clash::is_quiet` at **every** bell (`SkipNotQuiet` names the first
//!   that is not), the bell's settle; the Province the skip wrote must be
//!   the replay's (`ClashReplayMismatch`), and the quiet digest is over it.
//! - **Conquest seasons (ABI v2, R-22):** a CLASH on a 4,736-B Province is
//!   replayed by [`crate::clash_v2`] in the program's v2 calling order (the
//!   shared `clash_model` / `conquest_model`, not an independent copy): the
//!   two digests, the engagements and the fates must be the record's, and
//!   the Province and ClashInputs written must be the replay's but for the
//!   resolver's own fields; a SKIP by [`crate::skip::replay_v2`].
//! - **Transits:** each TRANSIT_SETTLED outcome follows §5.11 D5 from the
//!   logged seal code and the destination's gathered-and-resolved inputs:
//!   a bad seal code → bad-seal; the host in the records → its fate (and a
//!   Stays/Withdrew host's troops after the clash); not in the records →
//!   `bounced-unranked` if the faction's final four outrank it
//!   (`admit_arrival` refuses it) else `routed`; no resolved inputs →
//!   `routed`.
//! - **Holdings:** each holding a SETTLE founds is written with the SETTLE's
//!   owner, generation, score, cohort and `final_ts`; every Harvest, Build
//!   and Train is replayed through the kernel's lazy holding functions
//!   ([`crate::holding`], W5-D) and the Holding written, the record and a
//!   walls item must be the replay's (`HoldingReplayMismatch`).
//!
//! Codes: `ClashReplayMismatch`, `SkipNotQuiet`, `SkipOverArrival`,
//! `TransitOutcomeMismatch`, `HoldingReplayMismatch`.

use std::collections::{BTreeMap, HashMap};

use frontier_abi::layout::clash::clash_inputs as CI;
use frontier_abi::layout::header as HD;
use frontier_abi::layout::player::holding as H;
use frontier_abi::layout::province::province as PV;
use frontier_abi::log::{self as plog, settle_outcome, transit_outcome, Kind};
use frontier_abi::v2::layout::province::province as P2;
use permutation_rules::fixed::MILLI;
use permutation_rules::frontier::clash::{
    admit_arrival, FactionSlots, Fate, SlotDecision, SlotEntry,
};
use permutation_rules::frontier::geometry::ProvinceCoord;
use permutation_rules::frontier::holding::{Resource, RESOURCES};

use super::v6_quotas::tag_of_host;
use super::Ctx;
use crate::clash_input::{ClashBuilder, ContractBuilder};
use crate::codes::*;
use crate::facts::Facts;
use crate::world::le;

const V: &str = "V7";

/// ClashInputs fate code of a kernel fate (1–5, the transit outcomes).
/// Whether `k` is the Holding of a ClaimLandYield VL judges (the
/// playable lane's land preview, 0xCE, as its transaction's only program
/// instruction; `playable-lane` build only).
fn land_claim_writes(cx: &Ctx, tx: &crate::world::Tx, k: &crate::world::Key) -> bool {
    #[cfg(feature = "playable-lane")]
    {
        let pv = cx.f.params.as_ref().map(|p| p.program_version);
        super::v0_coverage::playable(pv)
            && ((tx.ixs.len() == 1
                && tx.ixs[0].tag() == Some(frontier_abi::land_preview::TAG_CLAIM_LAND_YIELD)
                && tx.ixs[0].key(4) == Some(*k))
                || (vwl_owns(cx, tx) && tx.ixs.iter().any(|ix| ix.writes(k))))
    }
    #[cfg(not(feature = "playable-lane"))]
    {
        let _ = (cx, tx, k);
        false
    }
}

/// Q16-1 continued: a transaction that is one wide instruction VWL
/// re-judges (the wide claims write a legacy anchor Holding: WideClaimSite
/// touches it, pays the settler cost and logs its HARVEST). VWL re-runs the
/// whole transaction and compares every program account it lists, so the
/// Holding and its record are VWL's, not this check's. Player territory
/// (verifier-territory): WideClaimTile and the keeper's upkeep settles touch
/// the first home, charge it and log its HARVEST the same way, and VWL
/// re-runs the keeper's multi-instruction territory transactions whole
/// (`v0_coverage::vwl_tx`).
fn vwl_owns(cx: &Ctx, tx: &crate::world::Tx) -> bool {
    let pv = cx.f.params.as_ref().map(|p| p.program_version);
    super::v0_coverage::playable(pv) && super::v0_coverage::vwl_tx(tx)
}

/// world4-research-driver: how many research instructions of `tx` (WidePledge 0xDA op 8, WideResearchSettle 0xDC op 15,
/// WideResearchApply 0xDC op 16; V0 judges them `WideUnmodelled`) write an account the transaction left as a village
/// (a legacy Holding or a wide one). Each logs one owner-action record (a HARVEST) of that village.
fn research_holding_writes(tx: &crate::world::Tx) -> usize {
    #[cfg(feature = "playable-lane")]
    {
        use frontier_abi::world_index::wide_ix::WideCommand as C;
        let village = |k: &crate::world::Key| {
            tx.post.iter().any(|(pk, a)| {
                pk == k
                    && a.as_ref().is_some_and(|a| {
                        a.data.get(..8).is_some_and(|m| {
                            m == H::MAGIC
                                || m == frontier_abi::world_index::holding::wide_holding::MAGIC
                        })
                    })
            })
        };
        tx.ixs
            .iter()
            .filter(|ix| {
                matches!(
                    C::decode(&ix.data),
                    Ok(C::Pledge(_) | C::ResearchSettle(_) | C::ResearchApply(_))
                ) && ix.accounts.iter().any(|(k, w)| *w && village(k))
            })
            .count()
    }
    #[cfg(not(feature = "playable-lane"))]
    {
        let _ = tx;
        0
    }
}

/// verify-pr799: whether the owner-action records of a transaction with `ixs` Harvest/Build/Train instructions and
/// `recs` records are that many plus some logged by its `research` writes of a village (each logs at most one;
/// WideResearchApply's re-registration-only form logs none). Never with no research write; never when records are
/// missing for the modelled instructions (`recs < ixs`: a FAIL); never when they match (`recs == ixs`: replayed). Pure.
fn research_records_only(ixs: usize, recs: usize, research: usize) -> bool {
    research > 0 && recs > ixs && recs - ixs <= research
}

/// The instruction of `tx` outside ABI v2 that may write `k` and that V0
/// judges UNVERIFIABLE (`judge_outside_v2`), if any.
fn unmodelled_writer(cx: &Ctx, tx: &crate::world::Tx, k: &crate::world::Key) -> Option<String> {
    let pv = cx.f.params.as_ref().map(|p| p.program_version);
    tx.ixs.iter().find_map(|ix| {
        let tag = ix.tag()?;
        if frontier_abi::v2::Ix::from_tag(tag).is_some()
            || !ix.accounts.iter().any(|(a, w)| a == k && *w)
        {
            return None;
        }
        match super::v0_coverage::judge_outside_v2(tag, &ix.data, pv, cx.s1) {
            Some((crate::Severity::Unverifiable, _, _)) => {
                Some(format!("instruction {} (tag {tag:#04x})", ix.index))
            }
            _ => None,
        }
    })
}

pub fn fate_code(f: &Fate) -> u8 {
    match f {
        Fate::Stays { .. } => transit_outcome::STAYS,
        Fate::Withdrew { .. } => transit_outcome::WITHDREW,
        Fate::Bounced => transit_outcome::BOUNCED,
        Fate::Retreated => transit_outcome::RETREATED,
        Fate::Destroyed => transit_outcome::DESTROYED,
    }
}

/// The packed fates of an outcome at the arrivals' ClashInputs positions.
pub fn packed_fates(
    b: &crate::clash_input::Built,
    o: &permutation_rules::frontier::clash::ClashOutcome,
) -> [u8; 9] {
    let mut fates = [0u8; 24];
    for (a, &pos) in b.arrivals.iter().zip(&b.arrival_pos) {
        if let Some(fr) = o.fighter(a.id) {
            fates[pos] = fate_code(&fr.fate);
        }
    }
    plog::pack_fates(&fates)
}

/// The write-back of a replayed clash (§5.11 v1.6 §22, W4-A's pinned
/// rules; integ-W4 review, W4-D major: V7 compared only the digests, so a
/// Province or ClashInputs written back wrong passed). Against the
/// transaction's post-states: every resident the clash changed carries its
/// post-clash troops, stamina (at the bell) and tile, an unchanged one its
/// bytes of before; a destroyed resident is gone unless a departure, leave
/// or forfeit was pending; a bounced one leaves (`Leave`); every arrival
/// that stays or withdraws is a roster entry with its post-clash troops and
/// tile from the next bell; the ClashInputs fate table holds the fates and
/// troops; the camp is cleared exactly when it lost (below one troop, or
/// its hex held by hostile hosts), else keeps its whole troops.
pub fn writeback(
    built: &crate::clash_input::Built,
    o: &permutation_rules::frontier::clash::ClashOutcome,
    before: &[u8],
    after: &[u8],
    inputs_after: Option<&[u8]>,
) -> Vec<String> {
    use frontier_abi::entry::{find_entry, read_entry, EntryOp};
    use frontier_abi::layout::province::entry as E;
    use permutation_rules::frontier::host::STAMINA_CAP;
    let b = built.bell;
    let mut bad = vec![];
    let entry = |d: &[u8], id: u64| find_entry(d, id).and_then(|i| read_entry(d, i).ok());
    let tile_of = |f: &Fate| match f {
        Fate::Stays { tile } | Fate::Withdrew { tile } => Some(*tile),
        _ => None,
    };
    for f in &built.residents {
        let Some(fr) = o.fighter(f.id) else {
            bad.push(format!("resident {} missing from the outcome", f.id));
            continue;
        };
        let Some(pre) = entry(before, f.id) else {
            bad.push(format!("resident {} not in the Province before", f.id));
            continue;
        };
        let post = entry(after, f.id);
        let pending = !matches!(pre.op, EntryOp::None);
        match (&fr.fate, post) {
            (Fate::Destroyed, None) if !pending => {}
            (Fate::Destroyed, Some(_)) if !pending => {
                bad.push(format!("resident {} destroyed but still an entry", f.id))
            }
            (_, None) => {
                // Freed by the bell's settle: a forfeit (or a destroyed
                // host with a pending change) is gone afterwards.
                if !matches!(pre.op, EntryOp::Forfeit) && fr.fate != Fate::Destroyed {
                    bad.push(format!("resident {} vanished", f.id));
                }
            }
            (fate, Some(e)) => {
                let same = fr.troops == f.troops
                    && fr.stamina == f.stamina
                    && !fr.engaged
                    && tile_of(fate).is_none_or(|t| t == pre.tile);
                let (troops, stamina, tile) = if same {
                    (pre.troops, pre.stamina_value, pre.tile)
                } else {
                    (
                        fr.troops,
                        fr.stamina.min(STAMINA_CAP),
                        tile_of(fate).unwrap_or(pre.tile),
                    )
                };
                // A departure settled at this bell (`Spend` → state 3)
                // pays its march stamina afterwards: its stamina is
                // SettleDeparture's to judge (V8), not the clash's.
                let departed =
                    e.state == E::STATE_DEPARTED && matches!(pre.op, EntryOp::Spend { .. });
                if e.troops != troops || (!departed && e.stamina_value != stamina) || e.tile != tile
                {
                    bad.push(format!(
                        "resident {}: written ({}, {}, tile {}), the clash leaves ({troops}, {stamina}, tile {tile})",
                        f.id, e.troops, e.stamina_value, e.tile
                    ));
                }
                if !same && !departed && e.stamina_bell != b {
                    bad.push(format!(
                        "resident {}: stamina clock {} not the bell",
                        f.id, e.stamina_bell
                    ));
                }
                if matches!(fate, Fate::Bounced | Fate::Retreated)
                    && !pending
                    && !(e.state == E::STATE_DEPARTED && matches!(e.op, EntryOp::Leave))
                {
                    bad.push(format!("resident {} bounced but does not leave", f.id));
                }
            }
        }
    }
    for (a, &k) in built.arrivals.iter().zip(&built.arrival_pos) {
        let Some(fr) = o.fighter(a.id) else {
            bad.push(format!("arrival {} missing from the outcome", a.id));
            continue;
        };
        if let Some(t) = tile_of(&fr.fate) {
            match entry(after, a.id) {
                Some(e)
                    if e.state == E::STATE_ROSTER
                        && e.troops == fr.troops
                        && e.tile == t
                        && e.from_bell == b + 1 => {}
                e => bad.push(format!(
                    "arrival {} stays: entry {:?}, the clash leaves ({}, tile {t}) from bell {}",
                    a.id,
                    e.map(|e| (e.state, e.troops, e.tile, e.from_bell)),
                    fr.troops,
                    b + 1
                )),
            }
        }
        if let Some(ci) = inputs_after {
            use frontier_abi::layout::clash::arrival as AR;
            let o_ = CI::arrival(k);
            let (fate, ta) = (
                ci.get(o_ + AR::FATE).copied(),
                ci.get(o_ + AR::TROOPS_AFTER..o_ + AR::TROOPS_AFTER + 4)
                    .map(|x| u32::from_le_bytes(x.try_into().unwrap_or([0; 4]))),
            );
            if fate != Some(fate_code(&fr.fate)) || ta != Some(fr.troops) {
                bad.push(format!(
                    "inputs position {k}: fate {fate:?} troops {ta:?}, the clash gives {} {}",
                    fate_code(&fr.fate),
                    fr.troops
                ));
            }
        }
    }
    if let Some(g) = built
        .garrisons
        .iter()
        .find(|g| g.faction == permutation_rules::frontier::clash::NEUTRAL)
    {
        if let (Some(gr), Ok(pv)) = (
            o.garrisons.iter().find(|x| x.id == g.id),
            fclient::decode::Province::decode(after),
        ) {
            let whole = gr.troops / 1_000;
            let cleared = whole == 0 || gr.attackers_hold;
            let ok = if cleared {
                pv.camp.state == 0
            } else {
                pv.camp.state == 1 && pv.camp.troops == whole
            };
            if !ok {
                bad.push(format!(
                    "camp: written (state {}, {} troops), the clash leaves {}",
                    pv.camp.state,
                    pv.camp.troops,
                    if cleared {
                        "it cleared".to_string()
                    } else {
                        format!("{whole} troops")
                    }
                ));
            }
        }
    }
    bad
}

pub fn run(cx: &mut Ctx) {
    clashes_and_skips(cx);
    transits(cx);
    holdings(cx);
}

fn clashes_and_skips(cx: &mut Ctx) {
    let w = cx.w;
    let f = cx.f;
    let builder = ContractBuilder;
    // verifier-v7-patches: the Province and ClashInputs before a CLASH or
    // SKIP are the later of the archived post-state and a declared patch.
    let pre = cx.before();
    let mut next: HashMap<(i32, i32), u32> = HashMap::new();
    // Every REVEAL of the run, first record per ArrivalSlot (integ-W6t: a
    // pre-pass, not only the reveals before the SKIP). The program refuses
    // a Reveal once the Province is resolved past its arrival bell
    // (§5.11 Reveal step 6, `LatchClosed`), so a skip over a bell whose
    // arrival is revealed at any point of the run is wrong, whichever of
    // the two records comes first.
    let mut revealed: BTreeMap<(i32, i32, u32), usize> = BTreeMap::new();
    for (n, r) in w.recs.iter().enumerate() {
        if r.kind == Kind::REVEAL {
            let (p, q) = r.pq();
            revealed.entry((p, q, r.ku32("arrive"))).or_insert(n);
        }
    }
    for (n, r) in w.recs.iter().enumerate() {
        match r.kind {
            Kind::PROVINCE_OPEN => {
                let b = if r.bell == plog::NO_BELL { 0 } else { r.bell };
                next.insert(r.pq(), b);
            }
            Kind::CLASH => {
                let (p, q) = r.pq();
                let b = r.ku32("bell");
                let what = format!("clash ({p}, {q}) bell {b}");
                pre.reset();
                let mark = cx.findings.len();
                let want = next.get(&(p, q)).copied();
                if want != Some(b) {
                    cx.fail(
                        V,
                        CLASH_REPLAY_MISMATCH,
                        what.clone(),
                        b,
                        Some(r.tx),
                        format!("resolved out of order (next was {want:?})"),
                    );
                }
                next.insert((p, q), b + 1);
                let pk = f.ctx.province(p, q);
                let (Some(pv), Some(ci)) = (
                    pre.data(&pk, r.tx),
                    pre.data(&f.ctx.clash_inputs(p, q, b), r.tx),
                ) else {
                    cx.missing(V, what, b, Some(r.tx), "no post-states of the Province or the ClashInputs (an archive with post-states is needed)");
                    continue;
                };
                let Some(seed) = f.bell_seed(b, Facts::region(p, q)) else {
                    cx.missing(V, what, b, Some(r.tx), "no seed of the bell");
                    continue;
                };
                // A conquest season's Province is the v2 layout (R-22): the
                // program's v2 resolve path (`crate::clash_v2`).
                if let Some(prm) = cx.f.step_params().filter(|_| cx.v3) {
                    clash_v2(cx, r, what.clone(), (p, q), b, pv, ci, &seed, &prm);
                    cx.declared_pass(V, &pre, mark, what, b, Some(r.tx));
                    continue;
                }
                // v1.6 §22: the CLASH input digest (integ-W4 review: pinned,
                // now judged).
                if crate::clash_input::input_digest(pv, ci, b, &seed) != r.p32("input_digest") {
                    cx.fail(
                        V,
                        CLASH_REPLAY_MISMATCH,
                        what.clone(),
                        b,
                        Some(r.tx),
                        "the input digest is not sha256(PSF-CLASH-INPUT-v1 ‖ bell ‖ seed ‖ Province state ‖ arrival records)",
                    );
                }
                let built = match builder.build(pv, ci, b, &seed) {
                    Ok(x) => x,
                    Err(e) => {
                        cx.fail(
                            V,
                            CLASH_REPLAY_MISMATCH,
                            what,
                            b,
                            Some(r.tx),
                            format!("the logged inputs do not build: {e}"),
                        );
                        continue;
                    }
                };
                match built.resolve() {
                    Ok(o) => {
                        let fates = packed_fates(&built, &o);
                        if o.digest() != r.p32("outcome_digest")
                            || o.engagements != r.pu32("engagements")
                            || fates[..] != *r.p("fates")
                        {
                            cx.fail(
                                V,
                                CLASH_REPLAY_MISMATCH,
                                what.clone(),
                                b,
                                Some(r.tx),
                                format!("replayed digest {} ({} engagements) differs from the logged one", hex::encode(&o.digest()[..8]), o.engagements),
                            );
                        }
                        let tx = &w.txs[r.tx];
                        if let Some(after) = tx.post_data(&pk) {
                            let ci_after = tx.post_data(&f.ctx.clash_inputs(p, q, b));
                            let bad = writeback(&built, &o, pv, after, ci_after);
                            if !bad.is_empty() {
                                cx.fail(
                                    V,
                                    CLASH_REPLAY_MISMATCH,
                                    what.clone(),
                                    b,
                                    Some(r.tx),
                                    format!("write-back: {}", bad.join("; ")),
                                );
                            }
                        }
                        let factions: std::collections::BTreeSet<u8> = built
                            .residents
                            .iter()
                            .map(|x| x.faction)
                            .chain(built.arrivals.iter().map(|x| x.faction))
                            .collect();
                        if factions.len() > 1 && !built.arrivals.is_empty() {
                            cx.liveness.contested_bells.push((p, q, b));
                        }
                    }
                    Err(e) => cx.fail(
                        V,
                        CLASH_REPLAY_MISMATCH,
                        what.clone(),
                        b,
                        Some(r.tx),
                        format!("the kernel refuses the logged inputs: {e}"),
                    ),
                }
                if let Some(after) = w.txs[r.tx].post_data(&pk) {
                    if le(&after[PV::RESOLVED_NEXT..PV::RESOLVED_NEXT + 4]) as u32 != b + 1 {
                        cx.fail(
                            V,
                            CLASH_REPLAY_MISMATCH,
                            what.clone(),
                            b,
                            Some(r.tx),
                            "the Province is not resolved through the bell after its CLASH",
                        );
                    }
                }
                cx.declared_pass(V, &pre, mark, what, b, Some(r.tx));
            }
            Kind::SKIP => {
                let (p, q) = r.pq();
                let (b0, k) = (r.pu32("b0"), r.pu8("n") as u32);
                let what = format!("skip ({p}, {q}) bells {b0}..{}", b0 + k);
                pre.reset();
                let mark = cx.findings.len();
                let want = next.get(&(p, q)).copied();
                if want != Some(b0) || k == 0 {
                    cx.fail(
                        V,
                        CLASH_REPLAY_MISMATCH,
                        what.clone(),
                        b0,
                        Some(r.tx),
                        format!("skip out of order (next was {want:?})"),
                    );
                }
                next.insert((p, q), b0 + k);
                for b in b0..b0 + k {
                    if let Some(&rv) = revealed.get(&(p, q, b)) {
                        cx.fail(
                            V,
                            SKIP_OVER_ARRIVAL,
                            what.clone(),
                            b,
                            Some(r.tx),
                            if rv < n {
                                format!("bell {b} has a revealed arrival")
                            } else {
                                format!("bell {b} has an arrival revealed after the skip")
                            },
                        );
                    }
                }
                let Some(pv) = pre.data(&f.ctx.province(p, q), r.tx) else {
                    cx.missing(
                        V,
                        what,
                        b0,
                        Some(r.tx),
                        "no post-state of the Province before the skip",
                    );
                    continue;
                };
                // A conquest season's Province is the v2 layout (R-22).
                let v2 = cx.f.step_params().filter(|_| cx.v3);
                let size = if v2.is_some() { P2::SIZE } else { PV::SIZE };
                if pv.len() != size {
                    cx.fail(
                        V,
                        CLASH_REPLAY_MISMATCH,
                        what,
                        b0,
                        Some(r.tx),
                        format!(
                            "the Province before the skip is {} B, the layout has {}",
                            pv.len(),
                            size
                        ),
                    );
                    continue;
                }
                // Wave-5 review: with post-states, a SKIP whose Province
                // has none cannot be checked (fail closed, not open).
                if w.has_post && w.txs[r.tx].post_data(&f.ctx.province(p, q)).is_none() {
                    cx.missing(
                        V,
                        what.clone(),
                        b0,
                        Some(r.tx),
                        "no post-state of the Province the skip wrote",
                    );
                }
                // v1.6 §22: SKIP's quiet digest over the Province it left.
                if let Some(after) = w.txs[r.tx].post_data(&f.ctx.province(p, q)) {
                    let qd = match v2 {
                        Some(_) => frontier_abi::clash_model::quiet_digest_v2(after, b0, k as u8)
                            .unwrap_or([0; 32]),
                        None => crate::clash_input::quiet_digest(after, b0, k as u8),
                    };
                    if qd != r.p32("quiet_digest") {
                        cx.fail(
                            V,
                            CLASH_REPLAY_MISMATCH,
                            what.clone(),
                            b0,
                            Some(r.tx),
                            "the quiet digest is not sha256(PSF-QUIET-v1|v2 ‖ b0 ‖ n ‖ Province state after)",
                        );
                    }
                }
                // Every bell of the run replayed (W5-D; the integ-W4
                // review's "SKIP quiet at every bell"): the kernel's
                // `is_quiet` at each bell after its camp check, the bell's
                // settle, and the Province written = the replay's.
                let replayed = match &v2 {
                    Some(prm) => crate::skip::replay_v2(pv, b0, k, prm),
                    None => crate::skip::replay(pv, b0, k).map(|pd| (pd, vec![])),
                };
                match replayed {
                    Ok((pd, cq_records)) => {
                        // A conquest season: the bells' conquest records
                        // for V15 (an M1 season leaves none).
                        if v2.is_some() {
                            cx.cq_replayed.insert(r.tx);
                            cx.cq_expected.entry(r.tx).or_default().extend(cq_records);
                        }
                        if let Some(after) = w.txs[r.tx].post_data(&f.ctx.province(p, q)) {
                            let mask = |x: &[u8]| {
                                let mut v = x.to_vec();
                                if v.len() >= HD::H_SIZE {
                                    v[HD::EVENT_SEQ..HD::EVENT_HEAD + 32].fill(0);
                                }
                                v
                            };
                            let (ma, mp) = (mask(after), mask(&pd));
                            if ma != mp {
                                let at = ma
                                    .iter()
                                    .zip(mp.iter())
                                    .position(|(a, b)| a != b)
                                    .unwrap_or(ma.len().min(mp.len()));
                                cx.fail(
                                    V,
                                    CLASH_REPLAY_MISMATCH,
                                    what.clone(),
                                    b0,
                                    Some(r.tx),
                                    format!("skip write-back: the Province written differs from the bell-by-bell replay (first at byte {at})"),
                                );
                            }
                        }
                    }
                    Err((b, why)) => cx.fail(
                        V,
                        SKIP_NOT_QUIET,
                        what.clone(),
                        b,
                        Some(r.tx),
                        format!("bell {b} of the run is not quiet: {why}"),
                    ),
                }
                cx.declared_pass(V, &pre, mark, what, b0, Some(r.tx));
            }
            _ => {}
        }
    }
}

/// One CLASH of a conquest season (module note): the v2 replay's digests,
/// engagements and fates against the record's; the Province and the
/// ClashInputs the transaction wrote against the replay's.
#[allow(clippy::too_many_arguments)]
fn clash_v2(
    cx: &mut Ctx,
    r: &crate::world::Rec,
    what: String,
    (p, q): (i32, i32),
    b: u32,
    pv: &[u8],
    ci: &[u8],
    seed: &[u8; 32],
    prm: &frontier_abi::conquest_model::StepParams,
) {
    use crate::clash_v2 as cv;
    let w = cx.w;
    let f = cx.f;
    let rp = match cv::replay(pv, ci, b, seed, prm) {
        Ok(x) => x,
        Err(e) => {
            cx.fail(V, CLASH_REPLAY_MISMATCH, what, b, Some(r.tx), e);
            return;
        }
    };
    cx.cq_replayed.insert(r.tx);
    cx.cq_expected
        .entry(r.tx)
        .or_default()
        .extend(rp.cq.iter().cloned());
    if rp.input != r.p32("input_digest") {
        cx.fail(
            V,
            CLASH_REPLAY_MISMATCH,
            what.clone(),
            b,
            Some(r.tx),
            "the input digest is not sha256(PSF-CLASH-INPUT-v2 ‖ bell ‖ seed ‖ Province state ‖ conquest block ‖ arrival records)",
        );
    }
    if rp.outcome != r.p32("outcome_digest")
        || rp.engagements != r.pu32("engagements")
        || rp.fates[..] != *r.p("fates")
    {
        cx.fail(
            V,
            CLASH_REPLAY_MISMATCH,
            what.clone(),
            b,
            Some(r.tx),
            format!(
                "replayed digest {} ({} engagements) differs from the logged one",
                hex::encode(&rp.outcome[..8]),
                rp.engagements
            ),
        );
    }
    let tx = &w.txs[r.tx];
    let pk = f.ctx.province(p, q);
    match tx.post_data(&pk) {
        Some(after) => {
            let (ma, mp) = (cv::mask_province(after), cv::mask_province(&rp.province));
            if ma != mp {
                cx.fail(
                    V,
                    CLASH_REPLAY_MISMATCH,
                    what.clone(),
                    b,
                    Some(r.tx),
                    format!(
                        "write-back: the Province written differs from the v2 replay (first at byte {})",
                        cv::first_diff(&ma, &mp)
                    ),
                );
            }
            if after
                .get(PV::RESOLVED_NEXT..PV::RESOLVED_NEXT + 4)
                .map(|x| le(x) as u32)
                != Some(b + 1)
            {
                cx.fail(
                    V,
                    CLASH_REPLAY_MISMATCH,
                    what.clone(),
                    b,
                    Some(r.tx),
                    "the Province is not resolved through the bell after its CLASH",
                );
            }
        }
        None if w.has_post => cx.missing(
            V,
            what.clone(),
            b,
            Some(r.tx),
            "no post-state of the Province the resolve wrote",
        ),
        None => {}
    }
    match tx.post_data(&f.ctx.clash_inputs(p, q, b)) {
        Some(after) => {
            let (ma, mp) = (cv::mask_inputs(after), cv::mask_inputs(&rp.inputs));
            if ma != mp {
                cx.fail(
                    V,
                    CLASH_REPLAY_MISMATCH,
                    what.clone(),
                    b,
                    Some(r.tx),
                    format!(
                        "write-back: the ClashInputs written differ from the v2 replay (first at byte {})",
                        cv::first_diff(&ma, &mp)
                    ),
                );
            }
        }
        None if w.has_post => cx.missing(
            V,
            what,
            b,
            Some(r.tx),
            "no post-state of the ClashInputs the resolve wrote",
        ),
        None => {}
    }
    if rp.contested {
        cx.liveness.contested_bells.push((p, q, b));
    }
}

/// The destination `(P, Q)` and ClashInputs key of a SettleTransit.
/// `(destination, ClashInputs key, slot key)` of a SettleTransit.
type SettleDest = ((i32, i32), [u8; 32], [u8; 32]);

fn settle_dest(cx: &Ctx, tx: usize) -> Option<SettleDest> {
    let ix = cx.w.txs[tx].ix(frontier_abi::tags::Ix::SettleTransit.tag())?;
    let dest = *cx.f.provinces.get(&ix.key(3)?)?;
    Some((dest, ix.key(4)?, ix.key(5)?))
}

fn transits(cx: &mut Ctx) {
    let w = cx.w;
    let f = cx.f;
    // verifier-v7-patches: the destination's ClashInputs before the
    // SettleTransit (archived or declared, the later).
    let pre = cx.before();
    for (n, r) in w
        .recs
        .iter()
        .enumerate()
        .filter(|(_, r)| r.kind == Kind::TRANSIT_SETTLED)
    {
        if !w.has_post && r.pu8("seal_code") == 0 {
            cx.missing(
                V,
                format!("transit of host {}", r.ku64("host_id")),
                r.bell,
                Some(r.tx),
                "no post-states: the destination's inputs cannot be read",
            );
            continue;
        }
        let host = r.ku64("host_id");
        let what = format!("transit of host {host}");
        pre.reset();
        let mark = cx.findings.len();
        let (outcome, code) = (r.pu8("outcome"), r.pu8("seal_code"));
        let Some(d) = f.depart_of(w, host, n, None) else {
            cx.fail(
                V,
                TRANSIT_OUTCOME_MISMATCH,
                what,
                r.bell,
                Some(r.tx),
                "no DEPART",
            );
            continue;
        };
        let arrive = w.recs[d].pu32("arrive_bell");
        let expected: Option<(u8, Option<u32>)> = if code > 0 {
            Some((transit_outcome::BAD_SEAL, Some(0)))
        } else {
            let Some(((p, q), ck, _)) = settle_dest(cx, r.tx) else {
                cx.missing(
                    V,
                    what,
                    r.bell,
                    Some(r.tx),
                    "the SettleTransit's accounts are not in the archive",
                );
                continue;
            };
            let inputs = pre
                .data(&ck, r.tx)
                .and_then(|x| fclient::decode::ClashInputs::decode(x).ok())
                .filter(|c| c.flags & CI::FLAG_RESOLVED != 0 && c.bell == arrive);
            match inputs {
                None => Some((transit_outcome::ROUTED, None)),
                Some(ci) => match ci
                    .arrivals
                    .iter()
                    .find(|a| a.present == 1 && a.host_id == host)
                {
                    Some(a) => {
                        let tr =
                            matches!(a.fate, transit_outcome::STAYS | transit_outcome::WITHDREW)
                                .then_some(a.troops_after);
                        Some((a.fate, tr))
                    }
                    None => {
                        let (tag, mass) = (tag_of_host(cx, host, n), w.recs[d].pu32("dep_mass"));
                        let faction = ci
                            .arrivals
                            .iter()
                            .find(|a| a.host_id == host)
                            .map(|a| a.faction)
                            .or_else(|| {
                                f.owner_of_host(host, n)
                                    .and_then(|o| o.owner)
                                    .and_then(|c| f.citizens.get(&c))
                                    .map(|c| c.faction)
                            });
                        match (tag, faction) {
                            (Some(tag), Some(fct)) => {
                                let mut s: FactionSlots = [None; 4];
                                for (i, x) in s.iter_mut().enumerate() {
                                    let a = &ci.arrivals[fct as usize * 4 + i];
                                    if a.present == 1 {
                                        *x = Some(SlotEntry {
                                            host_id: a.host_id,
                                            citizen: a.citizen_tag,
                                            troops: a.dep_mass,
                                        });
                                    }
                                }
                                let e = SlotEntry {
                                    host_id: host,
                                    citizen: tag,
                                    troops: mass,
                                };
                                match admit_arrival(ProvinceCoord::new(p, q), arrive, &s, e) {
                                    SlotDecision::Refuse(_) => {
                                        Some((transit_outcome::BOUNCED_UNRANKED, None))
                                    }
                                    _ => Some((transit_outcome::ROUTED, None)),
                                }
                            }
                            _ => None,
                        }
                    }
                },
            }
        };
        let Some((want, troops)) = expected else {
            cx.missing(
                V,
                what,
                r.bell,
                Some(r.tx),
                "the host's owner or faction is unknown",
            );
            continue;
        };
        if outcome != want || troops.is_some_and(|t| t != r.pu32("troops")) {
            cx.fail(
                V,
                TRANSIT_OUTCOME_MISMATCH,
                what.clone(),
                arrive,
                Some(r.tx),
                format!(
                    "outcome {outcome} troops {}, the rule gives {want} troops {troops:?}",
                    r.pu32("troops")
                ),
            );
        }
        cx.declared_pass(V, &pre, mark, what, arrive, Some(r.tx));
    }
}

fn holdings(cx: &mut Ctx) {
    founded(cx);
    owner_actions(cx);
    continuity(cx);
}

/// `(transaction, (P, Q, site), bell, detail)` of a continuity failure.
type ContinuityFinding = (usize, (i32, i32, u8), u32, String);

/// Holding continuity (wave-5 review of W5-D): every Holding write that is
/// not a replayed owner action (Harvest, Build, Train: [`owner_actions`])
/// must leave the lazy-accrual bytes ([`crate::holding::ACCRUAL_RANGES`])
/// exactly as the rules allow — a founding SETTLE or PlaceHome writes the
/// founded Hamlet ([`crate::holding::founded`]: an outpost without the
/// starter kit, a conquest season's with the season's founding shield); an
/// owner touch (Explore, Muster,
/// Dissolve, Garrison, Depart) writes the touch at its Clock
/// ([`crate::holding::touched`]); every other write (SettleExplore,
/// SettleTransit, SettleDeparture, GatherClash, SweepPoolOwed, …) leaves
/// them byte-identical. With the owner actions replayed from the previous
/// post-state, the Holding is carried forward from its founding through
/// every write (`HoldingReplayMismatch`).
fn continuity(cx: &mut Ctx) {
    use crate::holding as hr;
    use frontier_abi::tags::Ix;
    use frontier_abi::v2::log::CqKind;
    let w = cx.w;
    let f = cx.f;
    if !w.has_post {
        // Workstream 11 (patch 0003): without post-states no Holding write
        // is judged here; say so instead of passing in silence.
        if w.txs.iter().any(|t| t.ok && !t.ixs.is_empty()) {
            cx.missing(
                V,
                "holdings",
                0,
                None,
                "no post-states: Holding continuity is not judged",
            );
        }
        return;
    }
    // Workstream 11 (patch 0003): a successful transaction that held a
    // known Holding writable but whose archive has no post-state of it
    // (a gap): its write is not judged, so UNVERIFIABLE.
    {
        use std::collections::BTreeSet;
        let known: BTreeSet<crate::world::Key> = w
            .txs
            .iter()
            .flat_map(|t| t.post.iter())
            // and the final states (a Holding written once has one post).
            .chain(w.finals.iter())
            .filter(|(_, a)| a.as_ref().is_some_and(|a| a.data.starts_with(&H::MAGIC)))
            .map(|(k, _)| *k)
            .collect();
        for (t, tx) in w
            .txs
            .iter()
            .enumerate()
            .filter(|(_, x)| x.ok && !x.ixs.is_empty())
        {
            for (k, wr) in &tx.keys {
                if *wr && known.contains(k) && !tx.post.contains_key(k) {
                    cx.missing(
                        V,
                        "holding",
                        0,
                        Some(t),
                        "a transaction wrote a Holding the archive has no post-state of",
                    );
                }
            }
        }
    }
    // FileOutpost's anchor write (the touch and the settler cost, logged
    // as a HARVEST) is replayed by `owner_actions` on a conquest season.
    let owner = [
        Ix::Harvest.tag(),
        Ix::Build.tag(),
        Ix::Train.tag(),
        frontier_abi::v2::tags::Ix::FileOutpost.tag(),
    ];
    let touch = [
        Ix::Explore.tag(),
        Ix::Muster.tag(),
        Ix::Dissolve.tag(),
        Ix::Garrison.tag(),
        Ix::Depart.tag(),
        // S1 1e: Garrison's rule for a fort.
        frontier_abi::v2::tags::Ix::FortGarrison.tag(),
    ];
    let mut bad: Vec<ContinuityFinding> = vec![];
    let pv = f.params.as_ref().map(|p| p.program_version);
    // verifier-v7-patches: the Holding (and the founding's Province, a
    // settlement's Caravan) before the write: archived or declared, the
    // later; a write judged from a declared state is never a PASS.
    let pre = cx.before();
    for (t, tx) in w.txs.iter().enumerate() {
        if !tx.ok {
            continue;
        }
        // Q16-1 = A: a transaction VX re-executes (the expedition wrapper,
        // the Free City conquest) has its Holding writes judged there, byte
        // for byte, by the pinned program.
        if super::v0_coverage::vx_tx(tx, pv) {
            continue;
        }
        for (k, a) in &tx.post {
            let Some(a) = a else { continue };
            let post = &a.data;
            if post.len() != H::SIZE || post[..8] != H::MAGIC {
                continue;
            }
            let writes = |tags: &[u8]| {
                tx.ixs
                    .iter()
                    .any(|i| i.tag().is_some_and(|x| tags.contains(&x)) && i.writes(k))
            };
            if writes(&owner) {
                continue;
            }
            pre.reset();
            let judged_from = bad.len();
            let pqs = (
                le(&post[H::P..H::P + 2]) as u16 as i16 as i32,
                le(&post[H::Q..H::Q + 2]) as u16 as i16 as i32,
                post[H::SITE],
            );
            let bell = frontier_abi::prologue::bell_at(f.genesis_ts, tx.time).unwrap_or(0);
            let founding = tx.recs.iter().any(|&n| {
                let r = &w.recs[n];
                (r.kind == Kind::HOME_PLACED
                    || (r.kind == Kind::SETTLE
                        && matches!(
                            r.pu8("outcome"),
                            settle_outcome::FRESH | settle_outcome::DISPLACE
                        )))
                    && r.pqs() == pqs
            });
            let (what, want) = if founding {
                // MC §3.8: a SETTLE founding an outpost logs OUTPOST_SETTLED
                // beside it (order 2–3: no starter kit); MC §3.9: the shield
                // is the season's for that order (`hr::founding_shield`).
                let outpost = w.cq_recs.iter().find(|r| {
                    r.tx == t
                        && r.kind == CqKind::OUTPOST_SETTLED
                        && (
                            le(r.field("p", false)) as u32 as i32,
                            le(r.field("q", false)) as u32 as i32,
                            r.field("site", false).first().copied().unwrap_or(0),
                        ) == pqs
                });
                let order = outpost
                    .and_then(|r| r.field("order", true).first().copied())
                    .unwrap_or(1);
                let shield =
                    f.cq.as_ref()
                        .and_then(|cq| hr::founding_shield(cq, order, tx.time, f.genesis_ts));
                // The record's shield is the one written (MC §5.6).
                if let (Some(r), Some(s)) = (outpost, shield) {
                    let logged = le(r.field("shield_until", true)) as i64;
                    if logged != s {
                        bad.push((
                            t,
                            pqs,
                            bell,
                            format!(
                                "OUTPOST_SETTLED logs shield_until {logged}, the season's timers give {s}"
                            ),
                        ));
                    }
                }
                // S1: the base ore of the site's terrain (its Province as
                // the transaction leaves it; the terrain never changes).
                let ore = if cx.s1 {
                    let pk = f.ctx.province(pqs.0, pqs.1);
                    match tx.post_data(&pk).or_else(|| pre.data(&pk, t)) {
                        Some(pd) => hr::site_terrain_ore(pd, post[H::TILE]).ok(),
                        None => None,
                    }
                } else {
                    None
                };
                let want = if cx.s1 && ore.is_none() {
                    Err("the founding's Province terrain is not known".to_string())
                } else {
                    hr::founded(
                        post,
                        tx.time,
                        frontier_abi::addr::day_of(bell),
                        order,
                        shield,
                        ore,
                    )
                };
                if let (Some(o), Some(got)) = (ore, hr::terrain_ore(post).ok()) {
                    if o != got {
                        bad.push((
                            t,
                            pqs,
                            bell,
                            format!(
                                "the founded holding's terrain ore {got} is not its site's {o}"
                            ),
                        ));
                    }
                }
                ("the founding SETTLE", want)
            } else {
                let Some(before) = pre.data(k, t) else {
                    // Workstream 11 (patch 0003): a Holding written with no
                    // earlier post-state of it (an archive with a gap) is
                    // not judged: UNVERIFIABLE, not a silent pass.
                    cx.missing(
                        V,
                        format!("holding ({}, {}, {})", pqs.0, pqs.1, pqs.2),
                        bell,
                        Some(t),
                        "a Holding write with no earlier post-state of it",
                    );
                    continue;
                };
                if before.len() != H::SIZE || before[..8] != H::MAGIC {
                    continue;
                }
                if writes(&touch) {
                    ("an owner touch", hr::touched(before, tx.time))
                } else if let Some(stake) = siege_source_stake(f, tx, k) {
                    // MC §3.4 step 10: DeclareSiege touches its source and
                    // pays the stake in gold from it.
                    (
                        "a DeclareSiege's source (the touch and the stake)",
                        hr::touched_paid(before, tx.time, &stake),
                    )
                } else if let Some((what, want)) = caravan_holding_write(&pre, tx, t, k, before) {
                    // S1 1b/1d: BuildVault, BuildStructure and a caravan's holding source pay
                    // after an owner touch; a delivery settles and credits.
                    (what, want)
                } else if let Some(why) = super::vr_rights::holding_unjudged(w, cx.input, t, k) {
                    // 02-rights (candidate, r4): its records may be in the
                    // part of the logs the archive lost.
                    cx.missing(
                        V,
                        format!("holding ({}, {}, {})", pqs.0, pqs.1, pqs.2),
                        bell,
                        Some(t),
                        format!("a Grant instruction wrote it and {why}"),
                    );
                    continue;
                } else if let Some((what, want)) =
                    super::vr_rights::holding_write(w, f, t, k, before)
                {
                    // 02-rights (candidate): a Grant instruction settles
                    // without a touch and moves exactly its records' amounts.
                    (what, want)
                } else if land_claim_writes(cx, tx, k) {
                    // Q16-1: the playable lane's ClaimLandYield settles and
                    // credits the land yield: VL re-runs it and compares the
                    // whole Holding it wrote (not this check's).
                    continue;
                } else if let Some(why) = unmodelled_writer(cx, tx, k) {
                    // An instruction V0 already calls UNVERIFIABLE (outside
                    // ABI v2 under a version this verifier does not judge,
                    // or a wide command) wrote it: its rules are not
                    // modelled, so its write is not a forgery claim.
                    cx.unverifiable(
                        V,
                        UNVERIFIED_INSTRUCTION,
                        format!("holding ({}, {}, {})", pqs.0, pqs.1, pqs.2),
                        bell,
                        Some(t),
                        format!("the Holding was written by {why}, which no check of this verifier models"),
                    );
                    continue;
                } else if conquest_settlement_writes(tx, k) {
                    // SettleSiege (the stake returned), SettleCapture (the
                    // captured Holding and the stake) and RetireHost write
                    // what the conquest rules say, not the lazy accrual's:
                    // V17's to judge (not written), not this check's.
                    continue;
                } else {
                    ("a write that is not an owner action", Ok(before.to_vec()))
                }
            };
            match want {
                Ok(d) => {
                    if let Some(o) = hr::accrual_diff(post, &d) {
                        bad.push((
                            t,
                            pqs,
                            bell,
                            format!(
                                "{what} left the Holding's accrual state other than the rules do (first at byte {o})"
                            ),
                        ));
                    }
                }
                Err(e) => bad.push((t, pqs, bell, format!("{what}: the kernel refuses: {e}"))),
            }
            if pre.read_declared() && bad.len() == judged_from {
                cx.missing(
                    V,
                    format!("holding ({}, {}, {})", pqs.0, pqs.1, pqs.2),
                    bell,
                    Some(t),
                    super::FROM_DECLARED,
                );
            }
        }
    }
    for (t, (p, q, s), bell, detail) in bad {
        cx.fail(
            V,
            HOLDING_REPLAY_MISMATCH,
            format!("holding ({p}, {q}, {s})"),
            bell,
            Some(t),
            detail,
        );
    }
}

/// `holdings_n` of the citizen whose FileOutpost in `tx` names Holding `k`
/// as its anchor (the instruction's `anchor_holding`), from the
/// Citizen's state before the transaction; `None` when no FileOutpost of
/// the transaction anchors on `k`.
fn outpost_anchor_holdings(
    pre: &super::Before,
    tx: &crate::world::Tx,
    t: usize,
    k: &[u8; 32],
) -> Option<u8> {
    use frontier_abi::layout::player::citizen as C;
    let tag = frontier_abi::v2::tags::Ix::FileOutpost.tag();
    tx.ixs
        .iter()
        .filter(|i| i.tag() == Some(tag))
        .find(|i| i.account("anchor_holding").as_ref() == Some(k))
        .and_then(|i| i.account("citizen"))
        .and_then(|c| pre.data(&c, t).map(|d| d.to_vec()))
        .filter(|d| d.len() == C::SIZE)
        .map(|d| d[C::HOLDINGS_N])
}

/// The stake DeclareSiege in `tx` pays from Holding `k` (its
/// `src_holding`), as a cost: `siege_stake_gold` in gold, and in an S1 season
/// the siege's arms (`arms::siege_cost`, stage 1e: burned); `None` when no
/// DeclareSiege of the transaction names `k` as its source.
fn siege_source_stake(f: &Facts, tx: &crate::world::Tx, k: &[u8; 32]) -> Option<[i64; RESOURCES]> {
    let tag = frontier_abi::v2::tags::Ix::DeclareSiege.tag();
    let cq = f.cq.as_ref()?;
    tx.ixs
        .iter()
        .filter(|i| i.tag() == Some(tag))
        .find(|i| i.account("src_holding").as_ref() == Some(k))?;
    let s1 = f
        .params
        .as_ref()
        .is_some_and(|p| p.program_version >= frontier_abi::v2::presets::PROGRAM_VERSION_S1);
    let mut c = if s1 {
        permutation_rules::frontier::arms::siege_cost()
    } else {
        [0i64; RESOURCES]
    };
    c[Resource::Gold as usize] = (cq.siege_stake_gold as i64).checked_mul(MILLI)?;
    Some(c)
}

/// S1 1b: what a vault or caravan instruction of `tx` writes into Holding
/// `k` (`before`: its state before the transaction): BuildVault's paying
/// holding and a SendCaravan's holding source (an owner touch and the
/// payment), a SettleCaravan's delivery to it (a settle and the credit; a
/// lost delivery writes nothing). `None` when none of them writes `k`.
fn caravan_holding_write(
    pre: &super::Before,
    tx: &crate::world::Tx,
    t: usize,
    k: &[u8; 32],
    before: &[u8],
) -> Option<(&'static str, Result<Vec<u8>, String>)> {
    use frontier_abi::v2::ix as ix2;
    use frontier_abi::v2::layout::s1::{caravan as CV, place as PL};
    use frontier_abi::v2::tags::Ix as V2;
    for ix in &tx.ixs {
        let tag = ix.tag();
        if tag == Some(V2::BuildVault.tag()) && ix.account("holding").as_ref() == Some(k) {
            return Some((
                "a BuildVault's holding (the touch and the vault's cost)",
                crate::holding::touched_paid(
                    before,
                    tx.time,
                    &permutation_rules::frontier::caravan::vault_cost(),
                ),
            ));
        }
        if tag == Some(V2::BuildStructure.tag()) && ix.account("holding").as_ref() == Some(k) {
            return Some((
                "a BuildStructure's holding (the touch and the structure's cost)",
                frontier_abi::v2::ix::BuildStructure::decode(&ix.data)
                    .map_err(|_| "the BuildStructure does not decode".to_string())
                    .and_then(|x| {
                        crate::holding::touched_paid(
                            before,
                            tx.time,
                            &permutation_rules::frontier::structure::cost(x.kind),
                        )
                    }),
            ));
        }
        if tag == Some(V2::SendCaravan.tag()) && ix.account("src").as_ref() == Some(k) {
            let cargo = ix2::SendCaravan::decode(&ix.data)
                .ok()
                .and_then(|x| ix2::cargo_milli(&x.cargo));
            return Some((
                "a SendCaravan's holding source (the touch and the cargo)",
                cargo
                    .ok_or_else(|| "the SendCaravan does not decode".to_string())
                    .and_then(|c| crate::holding::touched_paid(before, tx.time, &c)),
            ));
        }
        if tag == Some(V2::SettleCaravan.tag()) && ix.account("dst").as_ref() == Some(k) {
            let Some(cd) = ix.account("caravan").and_then(|c| pre.data(&c, t)) else {
                return Some((
                    "a SettleCaravan's destination",
                    Err("no state of the Caravan before the settlement".into()),
                ));
            };
            let gen = cd.get(CV::DST + PL::GEN).copied();
            let kind = cd.get(CV::DST + PL::KIND).copied();
            let live = kind == Some(PL::KIND_HOLDING)
                && before.get(H::GEN).copied() == gen
                && matches!(before.get(H::STATE), Some(&s) if s == H::STATE_PROVISIONAL || s == H::STATE_FINAL);
            if !live {
                return Some(("a lost delivery", Ok(before.to_vec())));
            }
            let mut cargo = [0i64; RESOURCES];
            for (r, c) in cargo.iter_mut().enumerate() {
                *c = cd
                    .get(CV::cargo(r)..CV::cargo(r) + 8)
                    .map_or(0, |b| crate::world::le(b) as i64);
            }
            return Some((
                "a SettleCaravan's delivery (the settle and the credit)",
                crate::holding::credited(before, tx.time, &cargo),
            ));
        }
    }
    None
}

/// Whether a SettleSiege, SettleCapture or RetireHost of `tx` writes `k`.
fn conquest_settlement_writes(tx: &crate::world::Tx, k: &[u8; 32]) -> bool {
    use frontier_abi::v2::tags::Ix as V2;
    let tags = [
        V2::SettleSiege.tag(),
        V2::SettleCapture.tag(),
        V2::RetireHost.tag(),
    ];
    tx.ixs
        .iter()
        .any(|i| i.tag().is_some_and(|x| tags.contains(&x)) && i.writes(k))
}

/// Every Harvest, Build and Train replayed from the Holding the last
/// transaction before it left ([`crate::holding`], W5-D): the Holding the
/// transaction wrote (every byte but the event chain's header fields), the
/// record's payload (HARVEST's stores digest, BUILD's item, cost digest
/// and completion, TRAIN's unit, count and time) and a walls Build's item
/// in the site mirror must be the replay's. A transaction in which another
/// program instruction also *writes* the Holding (a declared writable
/// position, not a read) is not replayed and reported `MissingData` (none
/// in M1's clients; wave-5 review: no silent skip).
fn owner_actions(cx: &mut Ctx) {
    use crate::holding::{self as hr, Action};
    use frontier_abi::ix as aix;
    use frontier_abi::layout::header as HD;
    use frontier_abi::layout::province::site as SM;
    use frontier_abi::tags::Ix;
    let w = cx.w;
    let f = cx.f;
    // A conquest season pays the v2 train cost (K2), an S1 season the
    // arms economy's (`crate::holding::Rules`).
    let rules = cx.rules();
    // MC §3.8: FileOutpost's anchor write is an owner action of the anchor
    // (the touch and the settler cost), logged as a HARVEST of it.
    let outpost = frontier_abi::v2::tags::Ix::FileOutpost.tag();
    let tags = [Ix::Harvest.tag(), Ix::Build.tag(), Ix::Train.tag(), outpost];
    for (t, tx) in w.txs.iter().enumerate() {
        if !tx.ok || vwl_owns(cx, tx) {
            continue;
        }
        let recs: Vec<usize> = tx
            .recs
            .iter()
            .copied()
            .filter(|&n| matches!(w.recs[n].kind, Kind::HARVEST | Kind::BUILD | Kind::TRAIN))
            .collect();
        if recs.is_empty() {
            continue;
        }
        let ixs: Vec<&crate::world::Ix> = tx
            .ixs
            .iter()
            .filter(|i| i.tag().is_some_and(|x| tags.contains(&x)))
            .collect();
        let first = &w.recs[recs[0]];
        let what0 = {
            let (p, q, s) = first.pqs();
            format!("holding ({p}, {q}, {s})")
        };
        if !w.has_post {
            cx.missing(
                V,
                what0,
                first.bell,
                Some(t),
                "no post-states: the Holding cannot be replayed",
            );
            continue;
        }
        // (world4-research-driver: the research ops — WidePledge 0xDA op 8, WideResearchApply 0xDC op 16 — write a legacy
        //  Holding and log its owner-action record as a HARVEST (`proc/wide_research.rs write_village`); V0 judges them
        //  outside ABI v2 and UNVERIFIABLE. A record of a Holding such an unmodelled instruction wrote is that
        //  instruction's, not a forgery: not modelled, as the Holding-write check below rules)
        // (verify-pr799: only the records BEYOND the Harvest/Build/Train instructions' own are the research ops'; a tx
        //  with fewer records than those instructions is still a FAIL below, and one Harvest beside one pledge is not)
        let unmodelled: Option<String> =
            research_records_only(ixs.len(), recs.len(), research_holding_writes(tx)).then(|| {
                "a research instruction (WidePledge / WideResearchSettle / WideResearchApply)"
                    .to_string()
            });
        if let Some(why) = unmodelled {
            cx.unverifiable(
                V,
                UNVERIFIED_INSTRUCTION,
                what0,
                first.bell,
                Some(t),
                format!("the owner-action record's Holding was written by {why}, which no check of this verifier models"),
            );
            continue;
        }
        if ixs.len() != recs.len() {
            cx.fail(
                V,
                HOLDING_REPLAY_MISMATCH,
                what0,
                first.bell,
                Some(t),
                format!(
                    "{} owner-action records for {} Harvest/Build/Train instructions",
                    recs.len(),
                    ixs.len()
                ),
            );
            continue;
        }
        // verifier-v7-patches (D-dress-7): the Holding (its Province, a
        // FileOutpost's Citizen) before the owner action is the later of
        // the archived post-state and a declared patch; a replay that read
        // a declared state and agrees is never a PASS.
        let pre = cx.before();
        let mut hstate: BTreeMap<[u8; 32], Vec<u8>> = BTreeMap::new();
        let mut pstate: BTreeMap<[u8; 32], (Vec<u8>, usize)> = BTreeMap::new();
        let mut skip: std::collections::BTreeSet<[u8; 32]> = Default::default();
        let mut not_replayed: Vec<(usize, (i32, i32, u8))> = vec![];
        let mut bad: Vec<(usize, String)> = vec![];
        for (&n, ix) in recs.iter().zip(&ixs) {
            let r = &w.recs[n];
            let (p, q, site) = r.pqs();
            let hk = f.ctx.holding(p, q, site);
            // The Holding an instruction acts on: its fifth account, or a
            // FileOutpost's `anchor_holding`.
            let acted = if ix.tag() == Some(outpost) {
                ix.account("anchor_holding")
            } else {
                ix.key(4)
            };
            if acted != Some(hk) {
                bad.push((
                    n,
                    "the record names another Holding than its instruction".into(),
                ));
                continue;
            }
            // Another program instruction of the transaction writes it
            // (declared writable there, not only listed: wave-5 review).
            if tx
                .ixs
                .iter()
                .any(|i| !i.tag().is_some_and(|x| tags.contains(&x)) && i.writes(&hk))
            {
                skip.insert(hk);
                not_replayed.push((n, (p, q, site)));
                continue;
            }
            let action = match ix.tag() {
                Some(x) if x == Ix::Harvest.tag() => Some(Action::Harvest),
                Some(x) if x == Ix::Build.tag() => aix::Build::decode(&ix.data)
                    .ok()
                    .map(|b| Action::Build { item: b.item }),
                Some(x) if x == Ix::Train.tag() => {
                    aix::Train::decode(&ix.data).ok().map(|b| Action::Train {
                        unit: b.unit,
                        n: b.n,
                    })
                }
                Some(x) if x == outpost => outpost_anchor_holdings(&pre, tx, t, &hk)
                    .map(|holdings_n| Action::OutpostAnchor { holdings_n }),
                _ => None,
            };
            let Some(action) = action else {
                bad.push((n, "the instruction data does not decode".into()));
                continue;
            };
            let want_kind = match action {
                Action::Harvest | Action::OutpostAnchor { .. } => Kind::HARVEST,
                Action::Build { .. } => Kind::BUILD,
                Action::Train { .. } => Kind::TRAIN,
            };
            if r.kind != want_kind {
                bad.push((n, format!("{} logged for a {:?}", r.kind.name(), action)));
                continue;
            }
            let mut before = match hstate.get(&hk) {
                Some(d) => d.clone(),
                None => match pre.data(&hk, t) {
                    Some(d) => d.to_vec(),
                    None => {
                        cx.missing(
                            V,
                            format!("holding ({p}, {q}, {site})"),
                            r.bell,
                            Some(t),
                            "no state of the Holding before its owner action",
                        );
                        skip.insert(hk);
                        continue;
                    }
                },
            };
            // (verify-pr118) The program's step 5 before the action
            // (`proc/holding.rs` `finality`, I-29, I-47): the lazy
            // provisional -> final flip, which the program logs as
            // HOLDING_FINAL. The replay takes it only when this transaction
            // logs it for this Holding AND the rules make it due: still
            // provisional, `final_ts` passed, the ticket cohort closed in
            // its own Province (the state before this transaction). A flip
            // without its record, or a record the rules do not allow, is
            // the mismatch below (the Citizen's flags are V11's).
            let logged_final = tx.recs.iter().any(|&m| {
                let x = &w.recs[m];
                x.kind == Kind::HOLDING_FINAL && {
                    let (a, b, c) = x.pqs();
                    f.ctx.holding(a, b, c) == hk
                }
            });
            if logged_final
                && before.get(H::STATE) == Some(&H::STATE_PROVISIONAL)
                && before.len() >= H::FINAL_TS + 8
            {
                let final_ts = le(&before[H::FINAL_TS..H::FINAL_TS + 8]) as i64;
                let ticket_bell = le(&before[H::TICKET_BELL..H::TICKET_BELL + 4]) as u32;
                let pk = f.ctx.province(p, q);
                let prov = match pstate.get(&pk) {
                    Some((d, _)) => Some(d.clone()),
                    None => pre.data(&pk, t).map(|d| d.to_vec()),
                };
                if tx.time >= final_ts
                    && prov.is_some_and(|d| {
                        frontier_abi::prologue::cohort_closed(&d, ticket_bell, r.bell)
                    })
                {
                    before[H::STATE] = H::STATE_FINAL;
                }
            }
            match hr::replay(&before, &action, tx.time, f.genesis_ts, rules) {
                Ok(x) => {
                    if x.payload[..] != r.payload[..] {
                        bad.push((
                            n,
                            format!(
                                "{} payload {}, the replay logs {}",
                                r.kind.name(),
                                hex::encode(&r.payload),
                                hex::encode(&x.payload)
                            ),
                        ));
                    }
                    if let Some(item) = x.wall_item {
                        let pk = f.ctx.province(p, q);
                        let cur = match pstate.get(&pk) {
                            Some((d, _)) => Some(d.clone()),
                            None => pre.data(&pk, t).map(|d| d.to_vec()),
                        };
                        match cur.and_then(|d| hr::wall_item(&d, site as usize, item)) {
                            Some(d) => {
                                pstate.insert(pk, (d, site as usize));
                            }
                            None => bad.push((
                                n,
                                "a walls Build the site mirror cannot take (both items busy or no Province)"
                                    .into(),
                            )),
                        }
                    }
                    hstate.insert(hk, x.holding);
                }
                Err(e) => bad.push((n, format!("the kernel refuses the replay: {e}"))),
            }
        }
        for (hk, d) in &hstate {
            if skip.contains(hk) {
                continue;
            }
            let Some(post) = tx.post_data(hk) else {
                bad.push((recs[0], "the Holding has no post-state".into()));
                continue;
            };
            let mask = |x: &[u8]| {
                let mut v = x.to_vec();
                if v.len() >= HD::H_SIZE {
                    v[HD::EVENT_SEQ..HD::EVENT_HEAD + 32].fill(0);
                }
                v
            };
            let (mp, md) = (mask(post), mask(d));
            if mp != md {
                let diff = mp
                    .iter()
                    .zip(md.iter())
                    .position(|(a, b)| a != b)
                    .unwrap_or(mp.len().min(md.len()));
                let n = recs
                    .iter()
                    .copied()
                    .find(|&n| {
                        let (p, q, s) = w.recs[n].pqs();
                        f.ctx.holding(p, q, s) == *hk
                    })
                    .unwrap_or(recs[0]);
                bad.push((
                    n,
                    format!("the Holding written differs from the replay (first at byte {diff})"),
                ));
            }
        }
        for (pk, (d, site)) in &pstate {
            let o = frontier_abi::layout::province::province::site(*site);
            let got = tx.post_data(pk).and_then(|x| x.get(o..o + SM::SIZE));
            if got != d.get(o..o + SM::SIZE) {
                bad.push((
                    recs[0],
                    "the walls item in the site mirror differs from the replay".into(),
                ));
            }
        }
        for (n, (p, q, s)) in not_replayed {
            cx.missing(
                V,
                format!("holding ({p}, {q}, {s})"),
                w.recs[n].bell,
                Some(t),
                "another instruction of the transaction also writes the Holding: the owner action is not replayed",
            );
        }
        if bad.is_empty() && pre.read_declared() {
            cx.missing(V, what0, first.bell, Some(t), super::FROM_DECLARED);
        }
        for (n, detail) in bad {
            let r = &w.recs[n];
            let (p, q, s) = r.pqs();
            cx.fail(
                V,
                HOLDING_REPLAY_MISMATCH,
                format!("holding ({p}, {q}, {s})"),
                r.bell,
                Some(t),
                detail,
            );
        }
    }
}

/// Each Holding a SETTLE founds is written with the SETTLE's owner,
/// generation, score, cohort and `final_ts`.
fn founded(cx: &mut Ctx) {
    let w = cx.w;
    let f = cx.f;
    for r in w.of(Kind::SETTLE) {
        let o = r.pu8("outcome");
        if o != settle_outcome::FRESH && o != settle_outcome::DISPLACE {
            continue;
        }
        let (p, q, site) = r.pqs();
        let Some(h) = w.txs[r.tx].post_data(&f.ctx.holding(p, q, site)) else {
            continue;
        };
        let owner = f.by_tag8.get(&r.pu64("citizen_tag")).copied();
        let ok = owner
            .is_some_and(|c| h.get(H::OWNER_CITIZEN..H::OWNER_CITIZEN + 32) == Some(&c[..]))
            && h.get(H::GEN).copied() == Some(r.pu8("gen"))
            && le(&h[H::TICKET_SCORE..H::TICKET_SCORE + 8]) == r.pu64("score")
            && le(&h[H::TICKET_BELL..H::TICKET_BELL + 4]) as u32 == r.pu32("ticket_bell")
            && le(&h[H::FINAL_TS..H::FINAL_TS + 8]) as i64 == r.pi64("final_ts");
        if !ok {
            cx.fail(
                V,
                HOLDING_REPLAY_MISMATCH,
                format!("holding ({p}, {q}, {site})"),
                r.bell,
                Some(r.tx),
                "the founded Holding is not the SETTLE's (owner, gen, score, cohort, final_ts)",
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::research_records_only as r;

    /// verify-pr799: the research exemption covers only the records beyond the modelled instructions' own.
    #[test]
    fn research_records_only_the_extra_ones() {
        // world 3 (no research write): never
        assert!(!r(0, 1, 0) && !r(1, 2, 0) && !r(2, 1, 0));
        // keeper A's lone apply / a page pledge: its record
        assert!(r(0, 1, 1) && r(0, 1, 2) && r(0, 2, 2));
        // one Harvest beside one pledge in one transaction: two records, not a FAIL
        assert!(r(1, 2, 1));
        // a modelled instruction's record missing: still the FAIL (not hidden by a research write)
        assert!(!r(2, 1, 1) && !r(2, 0, 1));
        // as many records as instructions: replayed as before
        assert!(!r(1, 1, 1));
        // more extra records than research writes: the FAIL
        assert!(!r(0, 2, 1) && !r(1, 3, 1));
    }
}
