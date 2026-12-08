//! Citizens and land (M1 contract §5.6, §5.9, I-29, I-40, I-47, I-49,
//! I-51): Join (0x30), SetSession (0x31), SetVigil (0x32), FileTicket
//! (0x33), SettleTicket (0x34), ReleaseDormant (0x35), CloseHolding
//! (0x36) and CloseCitizen (0x37). Implemented by W3-A, with the on-chain
//! **player prologue** ([`player`]) every player instruction starts with.
//!
//! **Ticket cohorts (I-47).** FileTicket counts the ticket in the cohort
//! for `now_bell` of each distinct Province of its sites (`filed += 1`,
//! reusing a free record, else `CohortFull`). The SettleTicket that ends
//! the ticket (fresh, displace, exhausted or expired) marks it settled in
//! every one of them. A provisional holding becomes final only at
//! `final_ts = round_time(S) + 600` **and** once its cohort is closed (the
//! lazy flip of the resident prologue, `frontier_abi::prologue::
//! finality_due`), so inside the cohort a higher score displaces with no
//! time condition.
//!
//! **Pinned rules the contract leaves to the implementer (W3-A notes §4):**
//!
//! - **Ticket score** `= rng::rand(S, "site", le32(P) ‖ le32(Q) ‖ site ‖
//!   le64(citizen_tag))` ([`ticket_score`]); a tie goes to the lower
//!   `citizen_tag`.
//! - **Site generations:** every founding bumps the site's `gen` (the
//!   first holding of a site has `gen = 1`), so hosts of a released or
//!   displaced holding are stranded.
//! - **A founded holding** is `Holding::found(now, day, 1)` with
//!   `production = catalog::base_production(Hamlet)` (the simulator's
//!   `found`; doctrines have no production multipliers, O5), food upkeep
//!   0, the starter kit credited, walls 0; the queue is written as zeros.
//!   The site mirror's `shield_until_bell` is the first bell starting at
//!   or after `shield_until`; its garrison starts at 0.
//! - **The ticket's site count** is the number of leading non-zero
//!   `ticket_sites` entries (an all-zero entry is the Concord's site 0,
//!   never a ticket site).
//! - **Vigil weekly rule** (the Citizen stores no request time): a change
//!   is refused (`Cooldown`) until `vigil_from_ts + 6 days`, which is never
//!   earlier than the kernel's `last_request + 7 days`.
//! - **Refusal codes:** a present Citizen at Join, a repeated SettleTicket
//!   `k < ticket_next` are `AlreadyDone`; a ticket or holding state that
//!   forbids the call is `TicketState`; a SettleTicket without the
//!   displaced accounts it needs, or with ones it does not use, is
//!   `TooManyAccounts`; FileTicket outside the wedge rule, duplicate
//!   sites, a site index past the Province's `site_count` or a ring not
//!   yet opened is `BadData`; ReleaseDormant of a second or third holding
//!   or before `release_after` is `NotDormant`, with transits
//!   `HasTransits` (both 46); SetVigil within the weekly limit is
//!   `Cooldown` (29); the season-end closes before `end + 72 h` are
//!   `TooEarly`.
//!
//! **MC (conquest contract §3.8, §3.15, §5.2.3, §5.5, §5.6; CQ2-A):**
//!
//! - **Slots (K-25).** The Citizen's `holding[3]` is indexed by slot
//!   (entry i is slot i + 1, an empty entry has `gen = 0xFF`; Join writes
//!   the three empties) and `slots` bits 0–1 name the open ticket's slot
//!   (1 first holding, 2–3 an outpost), bits 2–3 the capture reservations
//!   (CQ2-C). `holdings_n` counts the non-empty entries.
//! - **FileTicket** sets the ticket slot 1; it refuses while an outpost
//!   ticket is open (`TransitState`) and a site whose conquest record is
//!   not zero (`SiegeBusy`, S1).
//! - **FileOutpost (0xA3)**: [`file_outpost`].
//! - **SettleTicket** founds into the ticket's slot: slot 1 as M1 (starter
//!   kit, the first-holding shield of §3.9: `shield_secs`, or
//!   `shield_late_secs` when founded `shield_late_after_secs` after
//!   genesis); slot 2–3 an **outpost** (`order` = slot, no starter kit, the
//!   outpost shield, JoinShard `extra_holdings` and `outposts`; log
//!   `OUTPOST_SETTLED` beside `SETTLE`). The mirror gets `held_since_hour =
//!   ⌈now_bell / 6⌉` (§3.6, the simulator's `held_since_hour(b)`). A win
//!   moves exactly `rent(1,280)` of the escrow (the rest is the capture
//!   reservations', K-25) and refuses a site whose record is not zero
//!   (`SiegeBusy`, S1). A displaced holding is reverted by its own order
//!   (a first holding as M1; an outpost frees its slot and its JoinShard's
//!   `extra_holdings` / `outposts`).
//! - **ReleaseDormant** refuses while the site's record is live
//!   (`SiegeBusy`) or owes a stake or a slot (`StakeUnsettled`; S3), zeroes
//!   the record (S1, S6) and leaves the citizen's outposts.

use alloc::vec::Vec;

use solana_program::{account_info::AccountInfo, pubkey::Pubkey};

use frontier_abi::addr::{citizen_seed, holding_seed};
use frontier_abi::ix as aix;
use frontier_abi::layout::player::ticket_site as TS;
#[cfg(not(feature = "wide-world-experimental"))]
use frontier_abi::layout::player::transit as T;
use frontier_abi::layout::AccountKind;
use frontier_abi::log::{divert_reason, settle_outcome, EntityKind, Kind};
use frontier_abi::prologue::{self as ap, PlayerCtx};
use frontier_abi::tags::Ix;
use frontier_abi::v2::ix::FileOutpost as V2FileOutpost;
use frontier_abi::v2::Ix as V2Ix;
use permutation_rules::frontier::beacon;
use permutation_rules::frontier::clash::NEUTRAL;
use permutation_rules::frontier::geometry::{self, ProvinceCoord};
use permutation_rules::frontier::holding::{
    duplicate_cost, may_found_outpost, Holding, OutpostCheck, OutpostRefusal, Resource, Tier,
    RESOURCES,
};
use permutation_rules::frontier::laurel::strength_weight;
use permutation_rules::frontier::siege;
use permutation_rules::frontier::{arms, catalog};
use permutation_rules::rng;

use crate::addr::{self, AddrCtx};
use crate::clock::SeasonClock;
use crate::error::{BAD_ACCOUNT, OVERFLOW};
use crate::events::{self, Buf, Chained, ChainedV2};
use crate::init::{self, SeasonSigner, Sink};
use crate::layout::beacon::{archive_archived, archive_entry_of, archive_key, Anchor, Cache};
use crate::layout::conquest::{lifecycle, season_cq, Record as CqRecord};
use crate::layout::player::accrual as AC;
use crate::layout::{
    citizen as C, citizen2 as C2, cohort as CO, frontier as FR, holding as H, holding2 as H2,
    init_header, join_shard as JS, join_shard2 as JS2, province as PV, province2 as PV2,
    record as CR, season as S, site as SM, site2 as SM2, AccountKindV2, Ro, Rw,
};
use crate::prologue::{self, check_accounts, expect_key, key, view};
use crate::{FrontierError, R};

use super::map::{emit_close, log_bell, present_at, raw_province, season_end_close};

/// Seconds a session may run from its setting (30 days).
const MAX_SESSION_SECS: i64 = C::MAX_SESSION_SECS;
/// Minutes in a day (SetVigil `start_min < 1,440`).
const DAY_MINUTES: u16 = 1_440;
/// The Citizen's weekly vigil rule, measured from `vigil_from_ts`.
pub const VIGIL_AFTER_FROM_SECS: i64 = 6 * 86_400;
/// Bells after `ticket_bell` at which a ticket expires (I-47).
const COHORT_BELLS: u32 = PV::COHORT_BELLS;

// ------------------------------------------------------------ player prologue

/// The player prologue (§5.6) over `[actor, payer, season, citizen]`:
/// the Season structurally and at its recomputed PDA (`BadAddress`, H2),
/// its effective status Running, the ruleset; the Citizen present at its
/// canonical address with `actor == wallet` (or the unexpired session when
/// `session_ok`); the action bucket; `bell < end_bell`. The account flags
/// were checked by `check_accounts`. Writes the Citizen's bucket.
/// Under `auth`: the wallet prologue, or for an NFT resident's Citizen the
/// resident checks (`super::resident`) in place of the wallet and Frontier
/// session; the rest is the same.
pub(crate) fn player_as(
    p: &Pubkey,
    a: &[AccountInfo],
    now: i64,
    session_ok: bool,
    auth: &super::Auth,
) -> R<PlayerCtx> {
    let [actor, payer, season_ai, citizen, ..] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    let start = if let Some((proof, generation)) = super::resident::proof_of(auth) {
        super::resident::start(p, a, proof, generation, session_ok, now)?
    } else {
        let sd = season_ai.try_borrow_data()?;
        let sv = view(season_ai, &sd);
        let s = ap::read_season(&sv, p.as_array(), now)?;
        if addr::season_pda(s.id, s.bump, p.as_array()) != *season_ai.key.as_array() {
            return Err(FrontierError::BadAddress.into());
        }
        let cd = citizen.try_borrow_data()?;
        let views = [view(actor, &[]), view(payer, &[]), sv, view(citizen, &cd)];
        ap::player_prologue(&views, p.as_array(), &crate::RULESET_HASH, now, session_ok)?
    };
    let mut cd = citizen.try_borrow_mut_data()?;
    let ctx = start.finish(&mut cd, now)?;
    Rw(&mut cd).set_i64(C::LAST_ACTION_TS, now)?;
    Ok(ctx)
}

/// The Citizen's seed tag (key of its records).
/// A Province account as the v2 program reads it (R-22): at its canonical
/// address (`BadAddress`) and present with the exact v2 size and
/// `layout_version 2` (`BadAccount`).
fn present_province(ai: &AccountInfo, expected: &[u8; 32], p: &Pubkey, season_id: u64) -> R<()> {
    expect_key(ai, expected)?;
    prologue::present_v2(ai, p, AccountKindV2::Province, season_id)
}

/// The key of the Citizen's own records: the wallet tag, or for an NFT
/// resident's Citizen its resident id (`frontier_abi::resident_citizen`;
/// provisional). A flagged Citizen that is not a valid NFT Citizen is refused.
fn tag15_of(citizen: &[u8]) -> R<[u8; 15]> {
    frontier_abi::resident_citizen::record_tag15(citizen).ok_or(BAD_ACCOUNT)
}

// ------------------------------------------------------------ pure rules

/// The ticket score (pinned, module doc): `rng::rand(S, "site", le32(P) ‖
/// le32(Q) ‖ site ‖ le64(citizen_tag))`.
pub fn ticket_score(seed: &[u8; 32], p: i32, q: i32, site: u8, citizen_tag: u64) -> u64 {
    let mut id = [0u8; 17];
    id[..4].copy_from_slice(&p.to_le_bytes());
    id[4..8].copy_from_slice(&q.to_le_bytes());
    id[8] = site;
    id[9..].copy_from_slice(&citizen_tag.to_le_bytes());
    rng::rand(seed, b"site", &id)
}

/// Whether a challenger with `(score, tag)` displaces a provisional
/// holding of the same cohort held with `(held_score, held_tag)`: the
/// higher score wins, a tie goes to the lower tag.
pub const fn displaces(score: u64, tag: u64, held_score: u64, held_tag: u64) -> bool {
    score > held_score || (score == held_score && tag < held_tag)
}

/// The FileTicket wedge rule: the citizen's own wedge, or — when the
/// folded Frontier shows no free site left in it — the outermost open ring
/// of an adjacent wedge.
pub fn wedge_allowed(
    faction: u8,
    site_wedge: u8,
    site_ring: u32,
    own_open: u32,
    own_occupied: u32,
    rings_opened: u16,
) -> bool {
    if site_wedge == faction {
        return true;
    }
    let adjacent = site_wedge == (faction + 1) % 6 || site_wedge == (faction + 5) % 6;
    own_open.saturating_sub(own_occupied) == 0
        && adjacent
        && rings_opened > 0
        && site_ring == rings_opened as u32 - 1
}

/// A ticket site `(P, Q, site)`.
type SiteKey = (i16, i16, u8);

/// The ticket's sites: `(P, Q, site)` of the leading non-zero entries.
fn ticket_sites(citizen: &[u8]) -> R<([SiteKey; 3], usize)> {
    let r = Ro(citizen);
    let mut out = [(0i16, 0i16, 0u8); 3];
    let mut n = 0;
    for (i, s) in out.iter_mut().enumerate() {
        let o = C::TICKET_SITES + i * TS::SIZE;
        let e = (r.i16(o + TS::P)?, r.i16(o + TS::Q)?, r.u8(o + TS::SITE)?);
        if e == (0, 0, 0) {
            break;
        }
        *s = e;
        n = i + 1;
    }
    Ok((out, n))
}

/// Distinct provinces of sites, first-seen order.
fn distinct_provinces(sites: &[(i16, i16, u8)]) -> Vec<(i16, i16)> {
    let mut v: Vec<(i16, i16)> = Vec::with_capacity(3);
    for s in sites {
        if !v.contains(&(s.0, s.1)) {
            v.push((s.0, s.1));
        }
    }
    v
}

/// The cohort table (8 × 8 B at `TICKET_COHORTS`) as one slice, read in a
/// single pass (the per-field bounds-checked reads cost ≈ 1k CU a
/// Province, W3-A notes §2).
fn cohort_table(province: &mut [u8]) -> R<&mut [u8]> {
    province
        .get_mut(PV::TICKET_COHORTS..PV::TICKET_COHORTS + PV::COHORTS_N * CO::SIZE)
        .ok_or(BAD_ACCOUNT)
}

fn cohort_rec(r: &[u8]) -> (u32, u16, u16) {
    (
        u32::from_le_bytes([r[0], r[1], r[2], r[3]]),
        u16::from_le_bytes([r[4], r[5]]),
        u16::from_le_bytes([r[6], r[7]]),
    )
}

/// FileTicket's cohort step (I-47): the record of `now_bell` gets
/// `filed += 1`, else the first free record is reused, else `CohortFull`.
pub fn cohort_file(province: &mut [u8], now_bell: u32) -> R<()> {
    let t = cohort_table(province)?;
    let mut free: Option<usize> = None;
    for (i, r) in t.chunks_exact(CO::SIZE).enumerate() {
        let (b, f, s) = cohort_rec(r);
        if b == now_bell && f > 0 {
            let nf = f.checked_add(1).ok_or(OVERFLOW)?;
            let o = i * CO::SIZE + CO::FILED;
            t[o..o + 2].copy_from_slice(&nf.to_le_bytes());
            return Ok(());
        }
        if free.is_none() && CO::is_free(b, f, s, now_bell) {
            free = Some(i);
        }
    }
    let i = free.ok_or(FrontierError::CohortFull)?;
    let o = i * CO::SIZE;
    t[o..o + CO::SIZE].copy_from_slice(&[0; 8]);
    t[o..o + 4].copy_from_slice(&now_bell.to_le_bytes());
    t[o + CO::FILED..o + CO::FILED + 2].copy_from_slice(&1u16.to_le_bytes());
    Ok(())
}

/// A ticket of `ticket_bell` ended: its cohort record (if still there,
/// not expired and reused) gets `settled += 1`.
pub fn cohort_settle(province: &mut [u8], ticket_bell: u32) -> R<()> {
    let t = cohort_table(province)?;
    for (i, r) in t.chunks_exact(CO::SIZE).enumerate() {
        let (b, f, s) = cohort_rec(r);
        if b == ticket_bell && f > 0 && s < f {
            let o = i * CO::SIZE + CO::SETTLED;
            t[o..o + 2].copy_from_slice(&(s + 1).to_le_bytes());
            return Ok(());
        }
    }
    Ok(())
}

/// DECISIONS K9 (contract v1.6 §5.9): is an **earlier** cohort of this
/// Province (a record of a bell `< ticket_bell` with tickets filed) still
/// open (not every ticket settled, fewer than 24 bells passed)? A fresh
/// settlement then waits (`TicketState`), so a later cohort can never make
/// an earlier winner `taken` and I-47's 24-bell bound holds.
pub fn earlier_cohort_open(province: &[u8], ticket_bell: u32, now_bell: u32) -> R<bool> {
    let t = province
        .get(PV::TICKET_COHORTS..PV::TICKET_COHORTS + PV::COHORTS_N * CO::SIZE)
        .ok_or(BAD_ACCOUNT)?;
    Ok(t.chunks_exact(CO::SIZE).any(|r| {
        let (b, f, s) = cohort_rec(r);
        f > 0 && b < ticket_bell && !CO::is_free(b, f, s, now_bell)
    }))
}

// ------------------------------------------------------------ Join

/// 0x30 Join: `[wallet s] [payer s,w] [season] [frontier r] [citizen w]
/// [joinshard w] [system] [join_gate s?]`, data `faction, session,
/// session_expiry` (the session is data, I-40). Class P.
///
/// Effective Running and `bell < join_close_bell` (`WrongStatus`); when
/// `season.join_gate ≠ 0` account 7 is the gate key and signs
/// (`JoinGate`, I-51), with no gate there is no account 7
/// (`TooManyAccounts`); `faction ≤ 5` and `session_expiry ≤ now + 30 d`
/// (`BadData`); the Citizen absent at `ct‖tag(wallet)` (present:
/// `AlreadyDone`); the JoinShard `(faction, sha256(wallet)[0] mod 8)`;
/// **capacity** on the folded Frontier: `(open − occupied) × 10,000 ≥
/// reserve_bps × open`, or a ring can still open (`rings_opened ≤ r_max`;
/// the funds are not in Join's account list), else `Capacity`. Effects:
/// the Citizen (payer funds it, `rent_payer = payer`, bucket full, three
/// floor explorations, no ticket), JoinShard `members += 1`. Log `JOIN`.
pub fn join(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    check_accounts(Ix::Join, a, None)?;
    let x = aix::Join::decode(d)?;
    let (wallet, payer, season_ai, frontier, citizen, shard, gate) = match a {
        [w, pa, s, f, c, j, _sys] => (w, pa, s, f, c, j, None),
        [w, pa, s, f, c, j, _sys, g] => (w, pa, s, f, c, j, Some(g)),
        _ => return Err(FrontierError::TooManyAccounts.into()),
    };
    let now = prologue::now()?;
    let hdr = prologue::season(
        season_ai,
        p,
        Some(&crate::RULESET_HASH),
        &[S::STATUS_RUNNING],
        now.ts,
    )?;
    let now_bell = hdr.bell(now.ts).ok_or(FrontierError::WrongStatus)?;
    if now_bell >= hdr.join_close_bell {
        return Err(FrontierError::WrongStatus.into());
    }
    let (join_gate, reserve_bps, r_max) = {
        let sd = season_ai.try_borrow_data()?;
        let r = Ro(&sd);
        (
            r.arr::<32>(S::JOIN_GATE)?,
            r.u16(S::RESERVE_BPS)?,
            // Map growth: a ring can still open up to the ceiling.
            r.u16(S::R_MAX)?.max(
                frontier_abi::v2::presets::ConquestParams::of_season(&sd)
                    .map_or(0, |c| c.r_max_ceiling),
            ),
        )
    };
    match gate {
        None if join_gate != [0u8; 32] => return Err(FrontierError::JoinGate.into()),
        Some(g) if join_gate == [0u8; 32] => {
            let _ = g;
            return Err(FrontierError::TooManyAccounts.into());
        }
        Some(g) if key(g) != join_gate || !g.is_signer => {
            return Err(FrontierError::JoinGate.into())
        }
        _ => {}
    }
    if x.faction >= JS::FACTIONS || x.session_expiry > now.ts.saturating_add(MAX_SESSION_SECS) {
        return Err(FrontierError::BadData.into());
    }
    let ctx = addr::ctx(&key(season_ai), &p.to_bytes());
    let w_bytes = key(wallet);
    let tag15 = addr::citizen_tag15(&w_bytes);
    expect_key(citizen, &ctx.citizen_by_tag15(&tag15))?;
    if prologue::presence(citizen, p, AccountKind::Citizen, hdr.id)? {
        return Err(FrontierError::AlreadyDone.into());
    }
    let shard_i = addr::join_shard_of(&w_bytes);
    present_at(
        shard,
        &ctx.join_shard(x.faction, shard_i),
        p,
        AccountKind::JoinShard,
        hdr.id,
    )?;
    present_at(frontier, &ctx.frontier(), p, AccountKind::Frontier, hdr.id)?;
    {
        let fd = frontier.try_borrow_data()?;
        let r = Ro(&fd);
        let open = r.u32(FR::OPEN_SITES)? as u64;
        let occupied = r.u32(FR::OCCUPIED_SITES)? as u64;
        let rings = r.u16(FR::RINGS_OPENED)?;
        let r_max = r_max.max(r.u16(FR::R_MAX_EXT)?);
        if !super::map::join_capacity_available(open, occupied, reserve_bps, rings, r_max) {
            return Err(FrontierError::Capacity.into());
        }
    }
    init::init_with_seed(
        payer,
        citizen,
        season_ai,
        &SeasonSigner::new(hdr.id, hdr.bump),
        &citizen_seed(&tag15),
        C::SIZE,
        init::rent(C::SIZE)?,
        p,
    )?;
    let bucket_t = u32::try_from(now.ts.saturating_sub(hdr.genesis_ts).max(0))
        .map_err(|_| FrontierError::Overflow)?;
    let mut cd = citizen.try_borrow_mut_data()?;
    init_header(&mut cd, AccountKind::Citizen, hdr.id)?;
    {
        let mut w = Rw(&mut cd);
        w.set_arr(C::WALLET, &w_bytes)?;
        w.set_arr(C::SESSION, &x.session)?;
        w.set_i64(C::SESSION_EXPIRY, x.session_expiry)?;
        w.set_u8(C::FACTION, x.faction)?;
        w.set_u8(C::FLAGS, C::FLAG_JOINED)?;
        w.set_u8(C::EXPLORES_FLOOR_LEFT, C::EXPLORES_FLOOR)?;
        w.set_u32(C::JOIN_BELL, now_bell)?;
        w.set_u8(C::JOIN_SHARD, shard_i)?;
        w.set_u32(C::BUCKET_MILLI, hdr.bucket_burst as u32 * 1_000)?;
        w.set_u32(C::BUCKET_T, bucket_t)?;
        w.set_u32(C::TICKET_BELL, C::NO_TICKET)?;
        w.set_u64(C::CITIZEN_TAG, addr::citizen_tag(citizen.key.as_array()))?;
        w.set_i64(C::LAST_ACTION_TS, now.ts)?;
        w.set_arr(C::RENT_PAYER, payer.key.as_ref())?;
    }
    // MC §5.2.3: the slot-indexed holding list starts empty (gen 0xFF).
    for slot in 1..=3 {
        clear_holding_ref(&mut cd, slot)?;
    }
    let mut jd = shard.try_borrow_mut_data()?;
    Rw(&mut jd).add_u32(JS::MEMBERS, 1)?;
    let payload = Buf::<74>::new()
        .bytes(&w_bytes)
        .u8(x.faction)
        .u8(shard_i)
        .bytes(&x.session)
        .i64(x.session_expiry);
    events::emit(
        Kind::JOIN,
        now_bell,
        &tag15,
        payload.get()?,
        &mut [
            Chained {
                entity: EntityKind::Citizen,
                data: &mut cd,
            },
            Chained {
                entity: EntityKind::JoinShard,
                data: &mut jd,
            },
        ],
    )
}

// ------------------------------------------------------------ SetSession, SetVigil

/// 0x31 SetSession: P with the wallet as actor (a session key cannot
/// replace itself: `Auth`); data `session, expiry`, `expiry ≤ now + 30 d`
/// (`BadData`). Log `SESSION`.
pub fn set_session(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    set_session_as(p, a, d, &super::Auth::Wallet)
}

/// [`set_session`] for the Citizen's wallet or, through `Act`, an NFT
/// resident's Citizen ([`super::Auth`]).
pub(crate) fn set_session_as(p: &Pubkey, a: &[AccountInfo], d: &[u8], auth: &super::Auth) -> R<()> {
    // An NFT resident's session is set in the resident program, by the
    // current holder, for the current generation; the Frontier session of
    // such a Citizen is never read, so it is never set either.
    if super::resident::proof_of(auth).is_some() {
        return Err(FrontierError::Auth.into());
    }
    check_accounts(Ix::SetSession, a, None)?;
    let x = aix::SetSession::decode(d)?;
    let now = prologue::now()?;
    let pc = player_as(p, a, now.ts, false, auth)?;
    if x.expiry > now.ts.saturating_add(MAX_SESSION_SECS) {
        return Err(FrontierError::BadData.into());
    }
    let citizen = &a[3];
    let mut cd = citizen.try_borrow_mut_data()?;
    {
        let mut w = Rw(&mut cd);
        w.set_arr(C::SESSION, &x.session)?;
        w.set_i64(C::SESSION_EXPIRY, x.expiry)?;
    }
    let tag15 = tag15_of(&cd)?;
    let payload = Buf::<40>::new().bytes(&x.session).i64(x.expiry);
    events::emit(
        Kind::SESSION,
        pc.now_bell,
        &tag15,
        payload.get()?,
        &mut [Chained {
            entity: EntityKind::Citizen,
            data: &mut cd,
        }],
    )
}

/// 0x32 SetVigil(start_min): P. `start_min < 1,440` (`BadData`); a change
/// already in force is folded in (`vigil_start_min = vigil_next_min` once
/// `now ≥ vigil_from_ts`); the weekly rule (`Cooldown`, module doc); the
/// new window takes effect at `siege::change_effective_at(now)` = the
/// first UTC midnight at or after `now + 24 h` (CL-09). Log `VIGIL`.
pub fn set_vigil(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    set_vigil_as(p, a, d, &super::Auth::Wallet)
}

/// [`set_vigil`] for the Citizen's wallet or, through `Act`, an NFT
/// resident's Citizen ([`super::Auth`]).
pub(crate) fn set_vigil_as(p: &Pubkey, a: &[AccountInfo], d: &[u8], auth: &super::Auth) -> R<()> {
    check_accounts(Ix::SetVigil, a, None)?;
    let x = aix::SetVigil::decode(d)?;
    let now = prologue::now()?;
    let pc = player_as(p, a, now.ts, true, auth)?;
    if x.start_min >= DAY_MINUTES {
        return Err(FrontierError::BadData.into());
    }
    let citizen = &a[3];
    let mut cd = citizen.try_borrow_mut_data()?;
    let from = {
        let mut w = Rw(&mut cd);
        let from_ts = w.i64(C::VIGIL_FROM_TS)?;
        if from_ts != 0 {
            if now.ts < from_ts.saturating_add(VIGIL_AFTER_FROM_SECS) {
                return Err(FrontierError::Cooldown.into());
            }
            let next = w.u16(C::VIGIL_NEXT_MIN)?;
            w.set_u16(C::VIGIL_START_MIN, next)?;
        }
        let from = siege::change_effective_at(now.ts);
        w.set_u16(C::VIGIL_NEXT_MIN, x.start_min)?;
        w.set_i64(C::VIGIL_FROM_TS, from)?;
        from
    };
    let tag15 = tag15_of(&cd)?;
    let payload = Buf::<10>::new().u16(x.start_min).i64(from);
    events::emit(
        Kind::VIGIL,
        pc.now_bell,
        &tag15,
        payload.get()?,
        &mut [Chained {
            entity: EntityKind::Citizen,
            data: &mut cd,
        }],
    )
}

// ------------------------------------------------------------ FileTicket

/// A holding tier byte as the holding kernel's `Tier`.
pub(crate) fn holding_tier(v: u8) -> R<Tier> {
    Ok(match v {
        0 => Tier::Hamlet,
        1 => Tier::Town,
        2 => Tier::City,
        3 => Tier::Stronghold,
        _ => return Err(BAD_ACCOUNT),
    })
}

/// A kernel outpost refusal as a program code (MC §5.3): `HoldingsFull`
/// (69); the land gate `Capacity` (10, the free-site rule's M1 code);
/// everything else `OutpostRule` (75).
pub(crate) fn outpost_err(e: OutpostRefusal) -> crate::Error {
    match e {
        OutpostRefusal::HoldingsFull => crate::CqError::HoldingsFull.into(),
        OutpostRefusal::LandGate => FrontierError::Capacity.into(),
        _ => crate::CqError::OutpostRule.into(),
    }
}

/// The citizen faction's and the whole province's strength weight at bell
/// `b` (MC §3.8's outpost rule): every holding (its owner's faction) and
/// every Free City (in the total), the tier in force at `b` (§5.2.1
/// `tier_next`), the mirror's garrison and order.
pub fn province_weights(pd: &[u8], faction: u8, b: u32) -> R<(u64, u64)> {
    // One slice of the mirror, fields read in place (the bounds-checked
    // accessors cost ≈ 0.7k CU a Province here; CQ2-A notes §2).
    let n = (*pd.get(PV::SITE_COUNT).ok_or(BAD_ACCOUNT)? as usize).min(PV::SITES_N);
    let m = pd
        .get(PV::SITE_MIRROR..PV::SITE_MIRROR + PV::SITES_N * SM::SIZE)
        .ok_or(BAD_ACCOUNT)?;
    let u32_at = |r: &[u8], o: usize| u32::from_le_bytes([r[o], r[o + 1], r[o + 2], r[o + 3]]);
    let (mut mine, mut total) = (0u64, 0u64);
    for r in m.chunks_exact(SM::SIZE).take(n) {
        let state = r[SM::STATE];
        let order0 = match state {
            SM::STATE_HOLDING => r[SM::ORDER].saturating_sub(1),
            SM2::STATE_FREE_CITY => 0,
            _ => continue,
        };
        let mut tier = r[SM::TIER];
        let next = r[SM2::TIER_NEXT];
        if state == SM::STATE_HOLDING
            && next != SM2::NO_TIER_NEXT
            && u32_at(r, SM2::TIER_NEXT_BELL) <= b
        {
            tier = next;
        }
        let t = frontier_abi::conquest_model::tier_of(tier)?;
        let w = strength_weight(t, u32_at(r, SM::GARRISON), order0);
        total = total.saturating_add(w);
        if state == SM::STATE_HOLDING && r[SM::FACTION] == faction {
            mine = mine.saturating_add(w);
        }
    }
    Ok((mine, total))
}

/// The settler cost of a citizen with `holdings_n` holdings (MC §3.8):
/// `duplicate_cost(SETTLER_COST, n − 1)` per resource with `n` the
/// holdings after the outpost, in milli-units. The second holding costs
/// 1× the settler base and the third costs 1.5×. `techs`: the anchor
/// village's techs in effect — navigation takes 10 % off the base
/// (`research::settler_base`, era23-effects).
pub fn settler_cost(holdings_n: u8, techs: u16) -> R<permutation_rules::frontier::catalog::Cost> {
    let mut c = [0i64; RESOURCES];
    for (r, base) in catalog::SETTLER_COST.iter().enumerate() {
        let base = permutation_rules::frontier::research::settler_base(
            &permutation_rules::frontier::research::RESEARCH_V1,
            techs,
            *base,
        );
        let units = duplicate_cost(base as u64, holdings_n as u32).ok_or(OVERFLOW)?;
        c[r] = i64::try_from(units)
            .ok()
            .and_then(|u| u.checked_mul(permutation_rules::fixed::MILLI))
            .ok_or(OVERFLOW)?;
    }
    Ok(c)
}

/// 0xA3 FileOutpost(n ≤ 3 sites, anchor): P + `[frontier r] [province × m
/// w] [system] [anchor_holding w] [anchor_province r]
/// [slot2_holding] [slot2_province]`, the m distinct
/// Provinces of the sites in first-seen order.
///
/// Checks, in order: the player prologue; no open ticket (`TicketState`);
/// the anchor Holding at the canonical address of `anchor_site_key`
/// (`BadAddress`), the citizen's (`NotOwner`), at the key's generation
/// (`BadData`), final (`NotFinal`); the sites as FileTicket's (`BadData`,
/// `ReservedSite` below ring 2, no wedge rule), their Provinces present;
/// per site `holding::may_found_outpost` (count and the lowest free slot
/// `HoldingsFull`; prerequisite, ring, range from the anchor, the outpost
/// share at filing, close: `OutpostRule`; the land gate on the folded
/// Frontier: `Capacity`); a zero conquest record (`SiegeBusy`, S1); the
/// cohorts (`CohortFull`); the settler cost from the anchor's stores
/// (`Insufficient`); the escrow top-up to `rent(1,280) × (1 +
/// reservations)` (`Insufficient`).
///
/// The anchor must be the final first home and its settled tier must meet
/// the Town prerequisite (`OutpostRule`). Its canonical province proves
/// that capture is not pending. Slot 3 additionally needs the current,
/// owned, final slot-2 holding and its canonical province; slot 2 uses
/// the first home and province again as placeholders. The settler cost is paid at
/// filing and **not refunded on chain** (SettleTicket names no anchor;
/// dependency request). Logs `TICKET` (Citizen, the m Provinces) and
/// `HARVEST` of the anchor (its stores after the payment; Citizen,
/// Holding).
pub fn file_outpost(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    file_outpost_as(p, a, d, &super::Auth::Wallet)
}

/// [`file_outpost`] for the Citizen's wallet or, through `Act`, an NFT
/// resident's Citizen ([`super::Auth`]).
pub(crate) fn file_outpost_as(
    p: &Pubkey,
    a: &[AccountInfo],
    d: &[u8],
    auth: &super::Auth,
) -> R<()> {
    check_accounts(V2Ix::FileOutpost, a, None)?;
    let x = V2FileOutpost::decode(d)?;
    let now = prologue::now()?;
    let pc = player_as(p, a, now.ts, true, auth)?;
    crate::heap::trace_checkpoint(0xA300);
    let [_actor, payer, season_ai, citizen, frontier, rest @ ..] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    let (provinces, tail) = rest.split_at(rest.len().saturating_sub(5));
    let [_system, anchor_ai, anchor_province, previous_ai, previous_province] = tail else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    let hdr = pc.season;
    let now_bell = pc.now_bell;
    let ctx = addr::ctx(&key(season_ai), &p.to_bytes());
    let (cq, r_max) = {
        let sd = season_ai.try_borrow_data()?;
        (season_cq(&sd)?, Ro(&sd).u16(S::R_MAX)?)
    };
    let (flags, open_ticket, faction, escrow, slots, holdings_n, gen2, gen3) = {
        let cd = citizen.try_borrow_data()?;
        let r = Ro(&cd);
        (
            r.u8(C::FLAGS)?,
            r.u32(C::TICKET_BELL)?,
            r.u8(C::FACTION)?,
            r.u64(C::TICKET_ESCROW)?,
            r.u8(C2::SLOTS)?,
            r.u8(C::HOLDINGS_N)?,
            slot_gen(&cd, 2)?,
            slot_gen(&cd, 3)?,
        )
    };
    if open_ticket != C::NO_TICKET {
        return Err(FrontierError::TicketState.into());
    }
    crate::heap::trace_checkpoint(0xA301);
    // The anchor: a final holding of the citizen, named in host-id form.
    let ak = addr::split_host_id(x.anchor_site_key).ok_or(FrontierError::BadData)?;
    if ak.seq != 0 {
        return Err(FrontierError::BadData.into());
    }
    let (ap_, aq_) = (ak.province.p, ak.province.q);
    expect_key(anchor_ai, &ctx.holding(ap_, aq_, ak.site))?;
    let ah = {
        let hd = anchor_ai.try_borrow_data()?;
        ap::check_holding(&view(anchor_ai, &hd), &ctx, hdr.id, &key(citizen))?
    };
    if ah.gen != ak.gen {
        return Err(FrontierError::BadData.into());
    }
    if ah.state != H::STATE_FINAL {
        return Err(FrontierError::NotFinal.into());
    }
    // The anchor as an owner touches it: a tier-up finished since its last
    // action counts for the Town prerequisite (review CQ2-A, D-15); the
    // settler cost is paid from this same state below.
    let mut h = super::holding::load_touched(anchor_ai, now.ts)?;
    let (anchor_order, anchor_tier, anchor_captured) = {
        let hd = anchor_ai.try_borrow_data()?;
        let r = Ro(&hd);
        (
            r.u8(H::ORDER)?,
            h.tier,
            r.u8(H2::CAPTURE_FLAGS)? & H2::CAPTURE_FLAG_CAPTURED != 0,
        )
    };
    // The prerequisite names the first home, not an arbitrary upgraded
    // outpost. Its canonical province closes the capture-lock gap.
    if anchor_order != 1 {
        return Err(crate::CqError::OutpostRule.into());
    }
    super::conquest::check_source_province(p, &ctx, hdr.id, anchor_ai, anchor_province)?;
    let tier_min = holding_tier(cq.outpost_tier_min)?;
    let first_tier = if anchor_order <= 1 {
        anchor_tier
    } else if anchor_captured {
        return Err(crate::CqError::OutpostRule.into());
    } else {
        tier_min
    };
    let slot = C2::lowest_free_slot(slots, gen2, gen3);
    let slot2_final = if slot == Some(3) {
        let cd = citizen.try_borrow_data()?;
        let r = Ro(&cd);
        let o = C2::holding_of_slot(2);
        let hp = r.i16(o)?;
        let hq = r.i16(o + 2)?;
        let site = r.u8(o + 4)?;
        expect_key(previous_ai, &ctx.holding(hp as i32, hq as i32, site))?;
        let hd = previous_ai.try_borrow_data()?;
        let ph = ap::check_holding(&view(previous_ai, &hd), &ctx, hdr.id, &key(citizen))?;
        if ph.gen != gen2 || Ro(&hd).u8(H::ORDER)? != 2 {
            return Err(FrontierError::NotOwner.into());
        }
        drop(hd);
        drop(cd);
        super::conquest::check_source_province(p, &ctx, hdr.id, previous_ai, previous_province)?;
        ph.state == H::STATE_FINAL
    } else {
        expect_key(previous_ai, anchor_ai.key.as_array())?;
        expect_key(previous_province, anchor_province.key.as_array())?;
        false
    };
    crate::heap::trace_checkpoint(0xA302);
    present_at(frontier, &ctx.frontier(), p, AccountKind::Frontier, hdr.id)?;
    let (rings_opened, open_sites, occupied, r_max) = {
        let fd = frontier.try_borrow_data()?;
        let r = Ro(&fd);
        (
            r.u16(FR::RINGS_OPENED)?,
            r.u32(FR::OPEN_SITES)? as u64,
            r.u32(FR::OCCUPIED_SITES)? as u64,
            // Map growth: the effective outermost ring.
            r_max.max(r.u16(FR::R_MAX_EXT)?),
        )
    };
    let base = OutpostCheck {
        slot,
        first_final: flags & C::FLAG_FIRST_HOLDING_FINAL != 0,
        first_tier,
        tier_min,
        slot2_final,
        target_ring: 0,
        heartland_max_ring: cq.heartland_max_ring,
        range: 0,
        outpost_range: cq.outpost_range,
        faction_weight: 0,
        province_weight: 0,
        outpost_share_bps: cq.outpost_share_bps,
        free_sites: open_sites.saturating_sub(occupied),
        open_sites,
        now_bell,
        end_bell: hdr.end_bell,
        outpost_close_bells: cq.outpost_close_bells,
    };
    // Count and prerequisites first (a refusal names no site).
    may_found_outpost(&OutpostCheck {
        target_ring: cq.heartland_max_ring as u32 + 1,
        ..base
    })
    .map_err(outpost_err)?;
    crate::heap::trace_checkpoint(0xA303);
    let anchor_coord = ProvinceCoord::new(ap_, aq_);
    let n = x.n as usize;
    let mut sites = [(0i16, 0i16, 0u8); 3];
    for (i, s) in x.sites.iter().take(n).enumerate() {
        let c = ProvinceCoord::checked(s.p as i32, s.q as i32, r_max)
            .map_err(|_| FrontierError::BadData)?;
        // (⑭ R2: rings 0-1 are ordinary land in a centre-free season)
        if c.ring() < 2 && cq.centre != frontier_abi::v2::presets::CENTRE_FREE {
            return Err(FrontierError::ReservedSite.into());
        }
        // ((0,0,0) is the "no site" sentinel; (0,0)'s site 0 stays reserved)
        if (s.p, s.q, s.site) == (0, 0, 0) {
            return Err(FrontierError::ReservedSite.into());
        }
        if c.ring() >= rings_opened as u32 || s.site as usize >= PV::SITES_N {
            return Err(FrontierError::BadData.into());
        }
        let e = (s.p, s.q, s.site);
        if sites[..i].contains(&e) {
            return Err(FrontierError::BadData.into());
        }
        sites[i] = e;
    }
    let distinct = distinct_provinces(&sites[..n]);
    if distinct.len() != provinces.len() {
        return Err(FrontierError::TooManyAccounts.into());
    }
    for (ai, (pp, qq)) in provinces.iter().zip(&distinct) {
        let (pi, qi) = (*pp as i32, *qq as i32);
        expect_key(ai, &ctx.province(pi, qi))?;
        prologue::present_v2(ai, p, AccountKindV2::Province, hdr.id)?;
        let mut pd = ai.try_borrow_mut_data()?;
        let site_count = Ro(&pd).u8(PV::SITE_COUNT)?;
        let target = ProvinceCoord::new(pi, qi);
        let (mine, total) = province_weights(&pd, faction, now_bell)?;
        for s in sites[..n].iter().filter(|s| (s.0, s.1) == (*pp, *qq)) {
            if s.2 >= site_count {
                return Err(FrontierError::BadData.into());
            }
            may_found_outpost(&OutpostCheck {
                target_ring: target.ring(),
                range: anchor_coord.distance(target),
                faction_weight: mine,
                province_weight: total,
                ..base
            })
            .map_err(outpost_err)?;
            record_is_zero(&pd, s.2)?;
        }
        // The canonical anchor province was checked above. Preserve the
        // same lock check if that province is also among the targets.
        if (pi, qi) == (ap_, aq_)
            && frontier_abi::v2::prologue::capture_locked(&pd, ah.site, ah.gen)
                .ok_or(BAD_ACCOUNT)?
        {
            return Err(crate::CqError::CapturePending.into());
        }
        cohort_file(&mut pd, now_bell)?;
        crate::heap::trace_checkpoint(0xA304);
    }
    let slot = slot.ok_or(crate::CqError::HoldingsFull)?;
    // The settler cost from the anchor's stores, as an owner action of the
    // anchor (the holding touch every resident action makes).
    let cost = settler_cost(holdings_n, h.research)?;
    h.pay(now.ts, &cost).map_err(super::holding::holding_err)?;
    crate::heap::trace_checkpoint(0xA305);
    let digest = {
        let mut hd = anchor_ai.try_borrow_mut_data()?;
        super::holding::write_holding(&mut hd, &h, now.ts)?;
        super::holding::stores_digest(&hd)?
    };
    crate::heap::trace_checkpoint(0xA306);
    // Escrow (K-25): one Holding rent for this ticket and one per
    // reservation; the payer becomes the funder only when it tops up.
    let rent_h = init::rent(H::SIZE)?;
    let need = escrow_need(slots, rent_h)?;
    let top = need.saturating_sub(escrow);
    if top > payer.lamports() {
        return Err(FrontierError::Insufficient.into());
    }
    init::transfer(payer, citizen, top)?;
    let mut cd = citizen.try_borrow_mut_data()?;
    let funder: [u8; 32] = if top > 0 {
        payer.key.to_bytes()
    } else {
        Ro(&cd).arr(C::TICKET_FUNDER)?
    };
    {
        let mut w = Rw(&mut cd);
        for (i, s) in sites.iter().enumerate() {
            let o = C::TICKET_SITES + i * TS::SIZE;
            w.set_i16(o + TS::P, s.0)?;
            w.set_i16(o + TS::Q, s.1)?;
            w.set_u8(o + TS::SITE, s.2)?;
        }
        w.set_u32(C::TICKET_BELL, now_bell)?;
        w.set_u8(C::TICKET_NEXT, 0)?;
        w.set_u64(C::TICKET_ESCROW, escrow.max(need))?;
        w.set_arr(C::TICKET_FUNDER, &funder)?;
    }
    set_ticket_slot(&mut cd, slot)?;
    crate::heap::trace_checkpoint(0xA307);
    let tag15 = tag15_of(&cd)?;
    let sites_raw: [u8; 15] = Ro(&cd).arr(C::TICKET_SITES)?;
    let payload = Buf::<60>::new()
        .u32(now_bell)
        .u8(x.n)
        .bytes(&sites_raw)
        .u64(escrow.max(need))
        .bytes(&funder);
    {
        let mut borrows = Vec::with_capacity(provinces.len());
        for ai in provinces {
            borrows.push(ai.try_borrow_mut_data()?);
        }
        let mut chained: Vec<Chained> = Vec::with_capacity(4);
        chained.push(Chained {
            entity: EntityKind::Citizen,
            data: &mut cd,
        });
        for b in borrows.iter_mut() {
            chained.push(Chained {
                entity: EntityKind::Province,
                data: b,
            });
        }
        events::emit(Kind::TICKET, now_bell, &tag15, payload.get()?, &mut chained)?;
    }
    drop(cd);
    crate::heap::trace_checkpoint(0xA308);
    let hkey = super::holding::pqs_key(ah.p, ah.q, ah.site)?;
    super::holding::emit3(
        Kind::HARVEST,
        now_bell,
        &hkey,
        &digest,
        citizen,
        anchor_ai,
        None,
    )
}

/// 0x33 FileTicket(n ≤ 3 sites): P + `[frontier r] [province × m w]
/// [system]`, the m distinct Provinces of the sites in first-seen order.
///
/// No provisional or final first holding and no open ticket
/// (`TicketState`); each site checked (`ProvinceCoord::checked`, ring ≥ 2
/// else `ReservedSite`, ring < `rings_opened`, `site < site_count`, no
/// duplicate: `BadData`), its Province present (`BadAccount`, I-48), the
/// wedge rule (`BadData`); each Province's cohort for `now_bell`
/// (`CohortFull`); the payer tops the Citizen's Holding-rent escrow up to
/// `rent(1,280)` (I-47); the payer becomes `ticket_funder` only when it
/// tops up (v1.5), else the stored funder is kept. (`ticket_bell ≠ now_bell` holds by construction:
/// a ticket settles only after its bell's seed, so no ticket can end in
/// the bell it was filed.) Log `TICKET` (Citizen, the m Provinces).
pub fn file_ticket(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    file_ticket_as(p, a, d, &super::Auth::Wallet)
}

/// [`file_ticket`] for the Citizen's wallet or, through `Act`, an NFT
/// resident's Citizen ([`super::Auth`]).
pub(crate) fn file_ticket_as(p: &Pubkey, a: &[AccountInfo], d: &[u8], auth: &super::Auth) -> R<()> {
    check_accounts(Ix::FileTicket, a, None)?;
    let x = aix::FileTicket::decode(d)?;
    let now = prologue::now()?;
    let pc = player_as(p, a, now.ts, true, auth)?;
    crate::heap::trace_checkpoint(300);
    let [_actor, payer, season_ai, citizen, frontier, rest @ ..] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    let provinces = rest
        .split_last()
        .map(|(_sys, v)| v)
        .ok_or(FrontierError::TooManyAccounts)?;
    let hdr = pc.season;
    let ctx = addr::ctx(&key(season_ai), &p.to_bytes());
    let (flags, open_ticket, faction, escrow, slots) = {
        let cd = citizen.try_borrow_data()?;
        let r = Ro(&cd);
        (
            r.u8(C::FLAGS)?,
            r.u32(C::TICKET_BELL)?,
            r.u8(C::FACTION)?,
            r.u64(C::TICKET_ESCROW)?,
            r.u8(C2::SLOTS)?,
        )
    };
    // MC §5.6: an open outpost ticket blocks a first-holding ticket.
    if open_ticket != C::NO_TICKET && slots & C2::SLOTS_TICKET_MASK >= 2 {
        return Err(FrontierError::TransitState.into());
    }
    if flags & (C::FLAG_PROVISIONAL | C::FLAG_FIRST_HOLDING_FINAL) != 0
        || open_ticket != C::NO_TICKET
    {
        return Err(FrontierError::TicketState.into());
    }
    present_at(frontier, &ctx.frontier(), p, AccountKind::Frontier, hdr.id)?;
    crate::heap::trace_checkpoint(301);
    let (rings_opened, own_open, own_occ) = {
        let fd = frontier.try_borrow_data()?;
        let r = Ro(&fd);
        (
            r.u16(FR::RINGS_OPENED)?,
            r.u32(FR::WEDGE_OPEN + 4 * faction as usize)?,
            r.u32(FR::WEDGE_OCCUPIED + 4 * faction as usize)?,
        )
    };
    let (r_max, placement, heartland_max_ring, genesis_seed, centre_free) = {
        let sd = season_ai.try_borrow_data()?;
        let cq = season_cq(&sd)?;
        (
            super::map::effective_r_max(&sd, &frontier.try_borrow_data()?)?,
            cq.placement,
            cq.heartland_max_ring,
            Ro(&sd).arr::<32>(S::GENESIS_SEED)?,
            cq.centre == frontier_abi::v2::presets::CENTRE_FREE,
        )
    };
    let n = x.n as usize;
    let mut sites = [(0i16, 0i16, 0u8); 3];
    for (i, s) in x.sites.iter().take(n).enumerate() {
        let (pi, qi) = (s.p as i32, s.q as i32);
        let c = ProvinceCoord::checked(pi, qi, r_max).map_err(|_| FrontierError::BadData)?;
        let ring = c.ring();
        // (⑭ R2: rings 0-1 are ordinary land in a centre-free season; (0,0)
        //  counts in wedge 0 as its fund does)
        if ring < 2 && !centre_free {
            return Err(FrontierError::ReservedSite.into());
        }
        // (⑭ R2: (0,0)'s site 0 stays reserved in a centre-free season: the
        //  entry (0,0,0) is the ticket's "no site" sentinel, so naming it would
        //  store a ticket that reads back short or empty)
        if (s.p, s.q, s.site) == (0, 0, 0) {
            return Err(FrontierError::ReservedSite.into());
        }
        if ring >= rings_opened as u32 || s.site as usize >= PV::SITES_N {
            return Err(FrontierError::BadData.into());
        }
        let w = if centre_free {
            holding_wedge(c)
        } else {
            c.wedge().ok_or(FrontierError::BadData)?
        };
        if !ticket_nation_allowed_in(
            c,
            faction,
            placement,
            heartland_max_ring,
            &genesis_seed,
            wedge_allowed(faction, w, ring, own_open, own_occ, rings_opened),
            centre_free,
        ) {
            return Err(FrontierError::BadData.into());
        }
        let e = (s.p, s.q, s.site);
        if sites[..i].contains(&e) {
            return Err(FrontierError::BadData.into());
        }
        sites[i] = e;
    }
    let distinct = distinct_provinces(&sites[..n]);
    crate::heap::trace_checkpoint(302);
    if distinct.len() != provinces.len() {
        return Err(FrontierError::TooManyAccounts.into());
    }
    let now_bell = pc.now_bell;
    for (ai, (pp, qq)) in provinces.iter().zip(&distinct) {
        present_province(ai, &ctx.province(*pp as i32, *qq as i32), p, hdr.id)?;
        let mut pd = ai.try_borrow_mut_data()?;
        let site_count = Ro(&pd).u8(PV::SITE_COUNT)?;
        if sites[..n]
            .iter()
            .any(|s| (s.0, s.1) == (*pp, *qq) && s.2 >= site_count)
        {
            return Err(FrontierError::BadData.into());
        }
        // MC S1: a site with a live or owing conquest record is not ticketed.
        for s in sites[..n].iter().filter(|s| (s.0, s.1) == (*pp, *qq)) {
            record_is_zero(&pd, s.2)?;
        }
        cohort_file(&mut pd, now_bell)?;
    }
    crate::heap::trace_checkpoint(303);
    // Escrow: the payer tops the Holding rent up (I-47). v1.5 (§5.9): the
    // payer becomes the funder only when it tops up; an escrow left by an
    // expired or exhausted ticket keeps the funder that paid it, so a
    // refile never redirects someone else's escrow refund.
    // MC (K-25): the escrow holds one `rent(1,280)` per open ticket and per
    // capture reservation.
    let rent_h = init::rent(H::SIZE)?;
    let need = escrow_need(slots, rent_h)?;
    let top = need.saturating_sub(escrow);
    if top > payer.lamports() {
        return Err(FrontierError::Insufficient.into());
    }
    init::transfer(payer, citizen, top)?;
    crate::heap::trace_checkpoint(304);
    let mut cd = citizen.try_borrow_mut_data()?;
    let funder: [u8; 32] = if top > 0 {
        payer.key.to_bytes()
    } else {
        Ro(&cd).arr(C::TICKET_FUNDER)?
    };
    {
        let mut w = Rw(&mut cd);
        for (i, s) in sites.iter().enumerate() {
            let o = C::TICKET_SITES + i * TS::SIZE;
            w.set_i16(o + TS::P, s.0)?;
            w.set_i16(o + TS::Q, s.1)?;
            w.set_u8(o + TS::SITE, s.2)?;
        }
        w.set_u32(C::TICKET_BELL, now_bell)?;
        w.set_u8(C::TICKET_NEXT, 0)?;
        w.set_u64(C::TICKET_ESCROW, escrow.max(need))?;
        w.set_arr(C::TICKET_FUNDER, &funder)?;
    }
    set_ticket_slot(&mut cd, 1)?;
    let tag15 = tag15_of(&cd)?;
    let sites_raw: [u8; 15] = Ro(&cd).arr(C::TICKET_SITES)?;
    let payload = Buf::<60>::new()
        .u32(now_bell)
        .u8(x.n)
        .bytes(&sites_raw)
        .u64(escrow.max(need))
        .bytes(&funder);
    let mut borrows = Vec::with_capacity(provinces.len());
    for ai in provinces {
        borrows.push(ai.try_borrow_mut_data()?);
    }
    let mut chained: Vec<Chained> = Vec::with_capacity(4);
    chained.push(Chained {
        entity: EntityKind::Citizen,
        data: &mut cd,
    });
    for b in borrows.iter_mut() {
        chained.push(Chained {
            entity: EntityKind::Province,
            data: b,
        });
    }
    events::emit(Kind::TICKET, now_bell, &tag15, payload.get()?, &mut chained)
}

// ------------------------------------------------------------ PlaceHome

/// ⑭ R3: PlaceHome's optional witness, `(distance to the target, its
/// N_SITES_USED)`. The account must be this season's Province at the PDA of
/// its own stored (P, Q) (`BadAccount` otherwise); it is only read.
fn spawn_witness(
    witness: &[AccountInfo],
    ctx: &addr::AddrCtx,
    p: &Pubkey,
    season_id: u64,
    target: ProvinceCoord,
) -> R<Option<(u32, u8)>> {
    let [w] = witness else {
        return Ok(None);
    };
    let (wp, wq) = {
        let wd = w.try_borrow_data()?;
        let r = Ro(&wd);
        (r.i16(PV::P)?, r.i16(PV::Q)?)
    };
    present_province(w, &ctx.province(wp as i32, wq as i32), p, season_id)?;
    let used = Ro(&w.try_borrow_data()?).u8(PV::N_SITES_USED)?;
    Ok(Some((
        target.distance(ProvinceCoord::new(wp as i32, wq as i32)),
        used,
    )))
}

/// Validate the first-home entitlement before spending the sponsor's rent.
/// HOME_GRANTED is deliberately never cleared by release/displacement.
pub fn home_entitlement(citizen: &[u8]) -> R<()> {
    let r = Ro(citizen);
    let flags = r.u8(C::FLAGS)?;
    if flags & C::FLAG_HOME_GRANTED != 0 {
        return Err(FrontierError::AlreadyDone.into());
    }
    if flags & (C::FLAG_PROVISIONAL | C::FLAG_FIRST_HOLDING_FINAL | C::FLAG_REFUGEE) != 0
        || r.u8(C::HOLDINGS_N)? != 0
        || r.u32(C::TICKET_BELL)? != C::NO_TICKET
        || r.u8(C2::SLOTS)? != 0
        || (1..=3).any(|slot| slot_gen(citizen, slot).ok() != Some(C2::EMPTY_GEN))
    {
        return Err(FrontierError::TicketState.into());
    }
    Ok(())
}

/// Immediate placement cannot jump ahead of any live legacy ticket cohort.
/// Cohorts do not encode their selected sites, so reserve the whole province
/// while any cohort remains unsettled. This is conservative and race safe.
pub fn home_site(province: &[u8], site: u8, now_bell: u32) -> R<(u8, u8)> {
    let r = Ro(province);
    if site >= r.u8(PV::SITE_COUNT)? || site as usize >= PV::SITES_N {
        return Err(FrontierError::BadData.into());
    }
    let o = PV::site(site as usize);
    if !matches!(
        r.u8(o + SM::STATE)?,
        SM::STATE_FREE | SM::STATE_RELEASED_FREE
    ) {
        return Err(FrontierError::TicketState.into());
    }
    for i in 0..PV::COHORTS_N {
        let o = PV::cohort(i);
        if !CO::is_free(
            r.u32(o + CO::BELL)?,
            r.u16(o + CO::FILED)?,
            r.u16(o + CO::SETTLED)?,
            now_bell,
        ) {
            return Err(FrontierError::TicketState.into());
        }
    }
    Ok((
        r.u8(PV::SITES + site as usize)?,
        r.u8(o + SM::GEN)?.checked_add(1).ok_or(OVERFLOW)?,
    ))
}

/// 0x38 PlaceHome(P, Q, site): P + [frontier r, province w, holding w,
/// joinshard w, system] + optional [witness Province r] (⑭ R3). The ring:
/// `2..=heartland_max_ring`, or under the season's `spawn_reach` also a
/// settled province or one within reach of the settled witness
/// (`presets::spawn_allows`; `ReservedSite` otherwise). Program-version 3 seasons only. A sponsor funds
/// the real Holding account; an unexpired session can place for its citizen.
/// Legacy FileTicket/SettleTicket remains available and unchanged. The
/// JoinShard counts the home under the province's wedge ([`holding_wedge`],
/// as SettleTicket does), which is the nation only under placement 0.
pub fn place_home(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    place_home_as(p, a, d, &super::Auth::Wallet)
}

/// [`place_home`] for the Citizen's wallet or, through `Act`, an NFT
/// resident's Citizen ([`super::Auth`]).
pub(crate) fn place_home_as(p: &Pubkey, a: &[AccountInfo], d: &[u8], auth: &super::Auth) -> R<()> {
    check_accounts(V2Ix::PlaceHome, a, None)?;
    let x = aix::PlaceHome::decode(d)?;
    let now = prologue::now()?;
    let pc = player_as(p, a, now.ts, true, auth)?;
    let [_, payer, season_ai, citizen, frontier, province, holding, shard, _system, witness @ ..] =
        a
    else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    let hdr = pc.season;
    let ctx = addr::ctx(&key(season_ai), &p.to_bytes());
    let (faction, shard_i, citizen_tag) = {
        let cd = citizen.try_borrow_data()?;
        home_entitlement(&cd)?;
        let r = Ro(&cd);
        (
            r.u8(C::FACTION)?,
            r.u8(C::JOIN_SHARD)?,
            r.u64(C::CITIZEN_TAG)?,
        )
    };
    let (r_max, home_max_ring, placement, genesis_seed, spawn_reach) = {
        let sd = season_ai.try_borrow_data()?;
        let r = Ro(&sd);
        if r.u16(S::PROGRAM_VERSION)? != crate::PROGRAM_VERSION {
            return Err(FrontierError::RulesetMismatch.into());
        }
        let cq = season_cq(&sd)?;
        (
            r.u16(S::R_MAX)?,
            cq.heartland_max_ring,
            cq.placement,
            r.arr::<32>(S::GENESIS_SEED)?,
            cq.spawn_reach,
        )
    };
    // world4-pacing-impl (Q-PM2-2 a): in a `pacing` 1 world a first home may
    // also be placed at once past the base `r_max` (on a settled rim
    // province: ⑭ R3 below still needs it settled or a settled witness), up
    // to the map's effective `r_max` — FileTicket's own bound. Every world
    // before the byte (world 3) keeps the base `r_max`, and its rim village
    // stays the FileTicket lottery (also the fallback here).
    let pace = crate::layout::conquest::season_pacing(&season_ai.try_borrow_data()?)?;
    let r_max = if pace.first_home_at_once() {
        present_at(frontier, &ctx.frontier(), p, AccountKind::Frontier, hdr.id)?;
        super::map::effective_r_max(&season_ai.try_borrow_data()?, &frontier.try_borrow_data()?)?
    } else {
        r_max
    };
    let coord = ProvinceCoord::checked(x.p as i32, x.q as i32, r_max)
        .map_err(|_| FrontierError::BadData)?;
    // ⑭ R3: the heartland rings, or (a season with `spawn_reach`) a settled
    // province or one within reach of a settled witness Province
    // ([`spawn_witness`], `presets::spawn_allows`).
    let target_used = if spawn_reach == frontier_abi::v2::presets::SPAWN_RING
        || coord.ring() <= home_max_ring as u32
    {
        0
    } else {
        present_province(province, &ctx.province(x.p as i32, x.q as i32), p, hdr.id)?;
        Ro(&province.try_borrow_data()?).u8(PV::N_SITES_USED)?
    };
    let seen = spawn_witness(witness, &ctx, p, hdr.id, coord)?;
    if !frontier_abi::v2::presets::spawn_allows(
        spawn_reach,
        home_max_ring,
        coord.ring(),
        target_used,
        seen,
    ) {
        return Err(FrontierError::ReservedSite.into());
    }
    present_at(frontier, &ctx.frontier(), p, AccountKind::Frontier, hdr.id)?;
    {
        let fd = frontier.try_borrow_data()?;
        // The season's placement names the nation of a heartland province
        // (`home_nation`: the wedge under the wedge placement).
        if coord.ring() >= Ro(&fd).u16(FR::RINGS_OPENED)? as u32
            || geometry::home_nation(coord, placement, home_max_ring, &genesis_seed)
                != Some(faction)
        {
            return Err(FrontierError::BadData.into());
        }
    }
    present_province(province, &ctx.province(x.p as i32, x.q as i32), p, hdr.id)?;
    present_at(
        shard,
        &ctx.join_shard(faction, shard_i),
        p,
        AccountKind::JoinShard,
        hdr.id,
    )?;
    expect_key(holding, &ctx.holding(x.p as i32, x.q as i32, x.site))?;
    let (tile, gen) = {
        let pd = province.try_borrow_data()?;
        let r = Ro(&pd);
        if r.i16(PV::P)? != x.p
            || r.i16(PV::Q)? != x.q
            || r.u8(PV::WEDGE)? != coord.wedge().unwrap_or(u8::MAX)
        {
            return Err(BAD_ACCOUNT);
        }
        record_is_zero(&pd, x.site)?;
        home_site(&pd, x.site, pc.now_bell)?
    };
    let ore = {
        let pd = province.try_borrow_data()?;
        super::holding::site_terrain_ore(&pd, tile)?
    };
    let rent = init::rent(H::SIZE)?;
    init::init_with_seed(
        payer,
        holding,
        season_ai,
        &SeasonSigner::new(hdr.id, hdr.bump),
        &holding_seed(x.p as i32, x.q as i32, x.site),
        H::SIZE,
        rent,
        p,
    )?;
    let h = founded_holding(now.ts, addr::day_of(pc.now_bell), ore)?;
    let life = {
        let sd = season_ai.try_borrow_data()?;
        lifecycle(&season_cq(&sd)?)
    };
    let shield_until = now
        .ts
        .checked_add(life.shield_secs_for(1, now.ts, hdr.genesis_ts))
        .ok_or(OVERFLOW)?;
    let f = Founding {
        p: x.p,
        q: x.q,
        site: x.site,
        gen,
        tile,
        owner: key(citizen),
        score: 0,
        faction,
        ticket_bell: C::NO_TICKET,
        rent_payer: key(payer),
        final_ts: now.ts,
        pool_owed: 0,
        shield_until,
        terrain_ore: ore,
    };
    {
        let mut hd = holding.try_borrow_mut_data()?;
        init_header(&mut hd, AccountKind::Holding, hdr.id)?;
        write_holding(&mut hd, &f, &h)?;
        let mut w = Rw(&mut hd);
        w.set_u8(H::STATE, H::STATE_FINAL)?;
        w.set_u8(H::FLAGS, H::FLAG_INTRO_BUILD_AVAILABLE)?;
        // S1 1e: an expelled village's holdings carry the flag.
        super::nation::mark_holding(&mut hd, &citizen.try_borrow_data()?)?;
    }
    {
        let mut cd = citizen.try_borrow_mut_data()?;
        write_holding_ref(&mut cd, 1, x.p, x.q, x.site, gen)?;
        let mut w = Rw(&mut cd);
        let flags = w.u8(C::FLAGS)?;
        w.set_u8(
            C::FLAGS,
            flags | C::FLAG_HOME_GRANTED | C::FLAG_FIRST_HOLDING_FINAL,
        )?;
        w.set_u8(C::HOLDINGS_N, 1)?;
    }
    {
        let mut pd = province.try_borrow_mut_data()?;
        let mut w = Rw(&mut pd);
        let o = PV::site(x.site as usize);
        d_zero(&mut w, o)?;
        w.set_u8(o + SM::STATE, SM::STATE_HOLDING)?;
        w.set_u8(o + SM::FACTION, faction)?;
        w.set_u8(o + SM::ORDER, 1)?;
        w.set_u8(o + SM::TIER, Tier::Hamlet as u8)?;
        w.set_u8(o + SM::GEN, gen)?;
        w.set_u32(o + SM::PEND0_BELL, SM::NO_BELL)?;
        w.set_u32(o + SM::PEND1_BELL, SM::NO_BELL)?;
        w.set_u32(
            o + SM::SHIELD_UNTIL_BELL,
            bell_from(hdr.genesis_ts, shield_until),
        )?;
        w.set_u16(
            o + SM2::HELD_SINCE_HOUR,
            siege::held_since_hour_from(pc.now_bell),
        )?;
        let used = w.u8(PV::N_SITES_USED)?.checked_add(1).ok_or(OVERFLOW)?;
        w.set_u8(PV::N_SITES_USED, used)?;
        let epoch = w.u32(PV::ROSTER_EPOCH)?;
        w.set_u32(PV::ROSTER_EPOCH, epoch.wrapping_add(1))?;
    }
    let key = super::holding::pqs_key(x.p, x.q, x.site)?;
    let payload = Buf::<49>::new()
        .u64(citizen_tag)
        .u8(gen)
        .i64(now.ts)
        .bytes(payer.key.as_ref());
    {
        let mut jd = shard.try_borrow_mut_data()?;
        // The wedge counter is the province's wedge (as SettleTicket and the
        // release), not the nation: they differ under the dispersed placement.
        shard_holdings(&mut jd, holding_wedge(coord), 1)?;
        let mut cd = citizen.try_borrow_mut_data()?;
        let mut hd = holding.try_borrow_mut_data()?;
        let mut pd = province.try_borrow_mut_data()?;
        events::emit(
            Kind::HOME_PLACED,
            pc.now_bell,
            &key,
            payload.get()?,
            &mut [
                Chained {
                    entity: EntityKind::JoinShard,
                    data: &mut jd,
                },
                Chained {
                    entity: EntityKind::Citizen,
                    data: &mut cd,
                },
                Chained {
                    entity: EntityKind::Holding,
                    data: &mut hd,
                },
                Chained {
                    entity: EntityKind::Province,
                    data: &mut pd,
                },
            ],
        )?;
    }
    // world4-pacing-impl (Q-PT-4 a): the starter host of a `starter_host`
    // world, after HOME_PLACED (its MUSTER record chains after it). World 3
    // stores 0: nothing here runs.
    if pace.starter_host > 0 {
        super::host::starter_host(
            citizen,
            holding,
            province,
            x.p,
            x.q,
            x.site,
            faction,
            tile,
            pc.now_bell,
            pace.starter_host,
        )?;
    }
    Ok(())
}

// ------------------------------------------------------------ SettleTicket

/// The seed of `S(bell, region)` for a SettleTicket: THE anchor's
/// SeedCache (`[cache] [anchor]`, any nonce: the cache names THE anchor
/// and its `A`, and its round is `S(A)`), or the archive entry once
/// archived (both positions the archive `aa‖(region, part(bell))`).
/// Returns `(seed, S)`. A missing cache or archive entry is
/// `SeedNotReady`; a missing anchor `NoAnchor`.
#[allow(clippy::too_many_arguments)]
pub(crate) fn seed_of_bell(
    p: &Pubkey,
    ctx: &AddrCtx,
    season_id: u64,
    c: &SeasonClock,
    genesis_ts: i64,
    seed_ai: &AccountInfo,
    anchor_ai: &AccountInfo,
    bell: u32,
    region: u8,
) -> R<([u8; 32], u64)> {
    let part = addr::archive_part_of(bell);
    let archive = ctx.anchor_archive(region, part);
    if *seed_ai.key.as_array() == archive {
        expect_key(anchor_ai, &archive)?;
        if !prologue::presence(seed_ai, p, AccountKind::AnchorArchive, season_id)? {
            return Err(FrontierError::SeedNotReady.into());
        }
        let d = seed_ai.try_borrow_data()?;
        if archive_key(&d)? != (region, part) {
            return Err(BAD_ACCOUNT);
        }
        if !archive_archived(&d, bell)? {
            return Err(FrontierError::SeedNotReady.into());
        }
        let (a_off, seed, _sig) = archive_entry_of(&d, bell)?;
        let a = beacon::bell_end(genesis_ts, bell)
            .checked_add(a_off as i64)
            .ok_or(OVERFLOW)?;
        return Ok((seed, c.seed_round(bell, a)));
    }
    expect_key(anchor_ai, &ctx.bell_anchor(bell, region))?;
    if !prologue::presence(anchor_ai, p, AccountKind::BellAnchor, season_id)? {
        return Err(FrontierError::NoAnchor.into());
    }
    let an = {
        let d = anchor_ai.try_borrow_data()?;
        Anchor::read(&d)?
    };
    if an.bell != bell || an.region != region {
        return Err(BAD_ACCOUNT);
    }
    if !prologue::presence(seed_ai, p, AccountKind::SeedCache, season_id)? {
        return Err(FrontierError::SeedNotReady.into());
    }
    let cache = {
        let d = seed_ai.try_borrow_data()?;
        Cache::read(&d)?
    };
    expect_key(seed_ai, &ctx.seed_cache(bell, region, cache.nonce))?;
    if cache.bell != bell
        || cache.region != region
        || cache.anchor_key != *anchor_ai.key.as_array()
        || cache.a != an.a
        || cache.round != c.seed_round(bell, an.a)
    {
        return Err(BAD_ACCOUNT);
    }
    Ok((cache.seed, cache.round))
}

/// The first bell starting at or after `t` (0 before genesis).
pub(crate) fn bell_from(genesis_ts: i64, t: i64) -> u32 {
    let dt = t.saturating_sub(genesis_ts).max(0);
    u32::try_from((dt + 599) / 600).unwrap_or(u32::MAX)
}

/// A founded (or re-founded) holding (module doc): `Holding::found(now,
/// day, 1)`, Hamlet base production (S1: with the site's terrain ore,
/// `terrain_ore` milli per hour), food upkeep 0, the starter kit.
pub fn founded_holding(now: i64, day: u32, terrain_ore: i64) -> R<Holding> {
    let mut h = Holding::found(now, day, 1);
    h.production = arms::base_production(Tier::Hamlet, terrain_ore);
    h.set_upkeep(now, Resource::Food, 0)
        .map_err(|_| FrontierError::Kernel)?;
    let kit = catalog::starter_kit();
    for (r, amount) in kit.iter().enumerate() {
        if *amount > 0 {
            h.credit(now, Resource::ALL[r], *amount)
                .map_err(|_| FrontierError::Kernel)?;
        }
    }
    Ok(h)
}

/// A founded outpost (MC §3.8): `Holding::found(now, day, slot)` with
/// Hamlet base production (S1: the site's terrain ore) and food upkeep 0,
/// **no starter kit**. An outpost on rich ore is how a citizen works the
/// veins beyond its home (redesign 30, J6).
pub fn founded_outpost(now: i64, day: u32, slot: u8, terrain_ore: i64) -> R<Holding> {
    let mut h = Holding::found(now, day, slot);
    h.production = arms::base_production(Tier::Hamlet, terrain_ore);
    h.set_upkeep(now, Resource::Food, 0)
        .map_err(|_| FrontierError::Kernel)?;
    Ok(h)
}

/// The fields SettleTicket writes into a founded Holding (shared with
/// PlaceHome and, under `wide-world-experimental`, the wide settle, whose
/// record keeps every Holding v2 offset and writes its own identity
/// afterwards).
pub(crate) struct Founding {
    pub(crate) p: i16,
    pub(crate) q: i16,
    pub(crate) site: u8,
    pub(crate) gen: u8,
    pub(crate) tile: u8,
    pub(crate) owner: [u8; 32],
    pub(crate) score: u64,
    pub(crate) faction: u8,
    pub(crate) ticket_bell: u32,
    pub(crate) rent_payer: [u8; 32],
    pub(crate) final_ts: i64,
    pub(crate) pool_owed: u64,
    /// MC §3.9: the season's shield for this order (not M1's constant).
    pub(crate) shield_until: i64,
    /// S1: the site's terrain ore, milli per hour (`holding2::TERRAIN_ORE`).
    pub(crate) terrain_ore: i64,
}

pub(crate) fn write_holding(d: &mut [u8], f: &Founding, h: &Holding) -> R<()> {
    // Everything after the header is rewritten (a displacement keeps only
    // the chain and the `pool_owed` the payment may have diverted).
    d.get_mut(64..H::SIZE).ok_or(BAD_ACCOUNT)?.fill(0);
    let mut w = Rw(d);
    w.set_i16(H::P, f.p)?;
    w.set_i16(H::Q, f.q)?;
    w.set_u8(H::SITE, f.site)?;
    w.set_u8(H::GEN, f.gen)?;
    w.set_u8(H::TILE, f.tile)?;
    w.set_u8(H::STATE, H::STATE_PROVISIONAL)?;
    w.set_arr(H::OWNER_CITIZEN, &f.owner)?;
    w.set_u64(H::TICKET_SCORE, f.score)?;
    w.set_u8(H::FACTION, f.faction)?;
    w.set_u8(H::ORDER, h.order)?;
    w.set_u8(H::TIER, h.tier as u8)?;
    w.set_u32(H::TICKET_BELL, f.ticket_bell)?;
    w.set_i64(H::FOUNDED_TS, h.founded_ts)?;
    w.set_u32(H::FOUNDED_DAY, h.founded_day)?;
    w.set_i64(H::LAST_OWNER_ACTION, h.last_owner_action)?;
    w.set_i64(H::SHIELD_UNTIL, f.shield_until)?;
    for r in 0..RESOURCES {
        let s = &h.stores[r];
        let o = H::store(r);
        w.set_i64(o + AC::VALUE, s.value)?;
        w.set_i64(o + AC::RATE, s.rate)?;
        w.set_i64(o + AC::CAP, s.cap)?;
        w.set_i64(o + AC::T0, s.t0)?;
        w.set_i64(o + AC::FRAC, s.frac)?;
        w.set_i64(H::PRODUCTION + 8 * r, h.production[r])?;
        w.set_i64(H::UPKEEP + 8 * r, h.upkeep[r])?;
    }
    w.set_u32(H::WALLS, h.walls)?;
    w.set_i64(H::WALLS_COMMITTED_BEFORE, h.walls_committed_before)?;
    w.set_i64(H::FOOD_SHORTFALL, h.food_shortfall)?;
    w.set_arr(H::RENT_PAYER, &f.rent_payer)?;
    w.set_i64(H::FINAL_TS, f.final_ts)?;
    w.set_i64(H2::TERRAIN_ORE, f.terrain_ore)?;
    w.set_u64(H::POOL_OWED, f.pool_owed)
}

/// Writes the Citizen's holding entry of `slot` (1–3, MC §5.2.3).
fn write_holding_ref(citizen: &mut [u8], slot: u8, p: i16, q: i16, site: u8, gen: u8) -> R<()> {
    use crate::layout::player::holding_ref as HR;
    if !(1..=3).contains(&slot) {
        return Err(BAD_ACCOUNT);
    }
    let o = C2::holding_of_slot(slot);
    let mut w = Rw(citizen);
    w.set_i16(o + HR::P, p)?;
    w.set_i16(o + HR::Q, q)?;
    w.set_u8(o + HR::SITE, site)?;
    w.set_u8(o + HR::GEN, gen)
}

/// Empties the Citizen's holding entry of `slot` (`gen = 0xFF`).
pub(crate) fn clear_holding_ref(citizen: &mut [u8], slot: u8) -> R<()> {
    write_holding_ref(citizen, slot, 0, 0, 0, C2::EMPTY_GEN)
}

/// The generation byte of the Citizen's entry of `slot` (`0xFF` empty).
pub(crate) fn slot_gen(citizen: &[u8], slot: u8) -> R<u8> {
    use crate::layout::player::holding_ref as HR;
    Ro(citizen).u8(C2::holding_of_slot(slot) + HR::GEN)
}

/// `holdings_n += delta` (saturating at 0 and 3).
fn bump_holdings_n(citizen: &mut [u8], delta: i8) -> R<()> {
    let mut w = Rw(citizen);
    let n = w.u8(C::HOLDINGS_N)?;
    let v = if delta >= 0 {
        n.saturating_add(delta as u8).min(3)
    } else {
        n.saturating_sub(delta.unsigned_abs())
    };
    w.set_u8(C::HOLDINGS_N, v)
}

/// A JoinShard's outpost counters (`extra_holdings`, `outposts`; MC
/// §5.2.4) `+= delta`.
pub(crate) fn shard_outposts(js: &mut [u8], delta: i32) -> R<()> {
    let mut w = Rw(js);
    for off in [JS2::EXTRA_HOLDINGS, JS2::OUTPOSTS] {
        let v = w.u32(off)?;
        let nv = if delta >= 0 {
            v.checked_add(delta as u32).ok_or(OVERFLOW)?
        } else {
            v.saturating_sub(delta.unsigned_abs())
        };
        w.set_u32(off, nv)?;
    }
    Ok(())
}

/// The open ticket's slot (`slots` bits 0–1; 0 read as 1 for a ticket a
/// v2 FileTicket did not tag).
fn ticket_slot(citizen: &[u8]) -> R<u8> {
    let s = Ro(citizen).u8(C2::SLOTS)? & C2::SLOTS_TICKET_MASK;
    Ok(if s == 0 { 1 } else { s })
}

/// Sets the open ticket's slot (`slots` bits 0–1; 0 when it ends).
fn set_ticket_slot(citizen: &mut [u8], slot: u8) -> R<()> {
    let mut w = Rw(citizen);
    let s = w.u8(C2::SLOTS)?;
    w.set_u8(
        C2::SLOTS,
        (s & !C2::SLOTS_TICKET_MASK) | (slot & C2::SLOTS_TICKET_MASK),
    )
}

/// The Holding-rent escrow a Citizen must hold with one ticket open (MC
/// K-25): `rent(1,280) × (1 + legacy capture reservations)`. Experimental
/// wide reservations retain the common slot lock but fund their own larger rent.
fn escrow_need(slots: u8, rent_h: u64) -> R<u64> {
    // Wide captures keep the larger Holding rent in their own record. The
    // shared Citizen escrow pays only its ticket and legacy reservations.
    #[cfg(feature = "wide-world-experimental")]
    let reserved =
        frontier_abi::world_index::conquest::legacy_reservations(slots).map_err(|_| BAD_ACCOUNT)?;
    #[cfg(not(feature = "wide-world-experimental"))]
    let reserved = slots & (C2::SLOTS_RESERVED_2 | C2::SLOTS_RESERVED_3);
    rent_h
        .checked_mul(1 + reserved.count_ones() as u64)
        .ok_or(OVERFLOW)
}

/// The site's conquest record is all zero (S1), else `SiegeBusy`.
pub(crate) fn record_is_zero(province: &[u8], site: u8) -> R<()> {
    if CqRecord::is_zero(province, site as usize)? {
        Ok(())
    } else {
        Err(crate::CqError::SiegeBusy.into())
    }
}

fn shard_holdings(js: &mut [u8], wedge: u8, delta: i32) -> R<()> {
    let mut w = Rw(js);
    let at = JS::HOLDINGS_BY_WEDGE + 4 * wedge as usize;
    for off in [JS::HOLDINGS, at] {
        let v = w.u32(off)?;
        let nv = if delta >= 0 {
            v.checked_add(delta as u32).ok_or(OVERFLOW)?
        } else {
            v.saturating_sub(delta.unsigned_abs())
        };
        w.set_u32(off, nv)?;
    }
    Ok(())
}

/// 0x34 SettleTicket(k): `[payer s,w] [season] [citizen w] [holding w]
/// [province w] [joinshard w] [seedcache|archive r] [anchor|archive r]
/// [other ticket provinces w × 0–2] [displaced_rent_payer w,
/// displaced_citizen w, displaced_joinshard w]? [system]`. Class D.
///
/// Status Running. The ticket present (`NoTicket`), `k == ticket_next`
/// (`AlreadyDone` below, `TicketState` otherwise); the holding and
/// Province of site k, the ticket's other distinct Provinces in
/// first-seen order, the citizen's JoinShard. **Expired** (`now_bell ≥
/// ticket_bell + 24`) ends the ticket. Otherwise the seed `S(ticket_bell,
/// r_site)` ([`seed_of_bell`]), `score` ([`ticket_score`]); site free or
/// released-free → **fresh**, unless an earlier cohort of the Province is
/// still open ([`earlier_cohort_open`], `TicketState`, DECISIONS K9); a provisional holding of the same
/// `ticket_bell` with a lower score (tie: lower tag) → **displace** (no
/// time condition, I-47); else **taken** (`ticket_next += 1`; the ticket is
/// exhausted at `n`). Fresh: the Holding is funded from the ticket escrow
/// (program-to-program), `rent_payer = ticket_funder`. Displace: the
/// Holding is rewritten in place (`gen + 1`), the new escrow pays the
/// displaced Holding's `rent_payer` (`pay_or_divert`, sink `pool_owed`),
/// the displaced Citizen reverts and its JoinShard decrements. Whenever
/// the ticket ends every ticket Province's cohort gets `settled += 1`.
/// Log `SETTLE`.
pub fn settle_ticket(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    let x = aix::SettleTicket::decode(d)?;
    if a.len() < 9 || a.len() > 14 {
        return Err(FrontierError::TooManyAccounts.into());
    }
    let extra = a.len() - 9;
    let (n_other, n_disp) = if extra >= 3 {
        (extra - 3, 1)
    } else {
        (extra, 0)
    };
    check_accounts(
        Ix::SettleTicket,
        a,
        Some(&[1, n_other as u8, n_disp as u8, 1]),
    )?;
    let [payer, season_ai, citizen, holding, province, shard, seed_ai, anchor_ai, rest @ ..] = a
    else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    let others = &rest[..n_other];
    let disp = if n_disp == 1 {
        Some((&rest[n_other], &rest[n_other + 1], &rest[n_other + 2]))
    } else {
        None
    };
    let now = prologue::now()?;
    let hdr = prologue::season(
        season_ai,
        p,
        Some(&crate::RULESET_HASH),
        &[S::STATUS_RUNNING],
        now.ts,
    )?;
    let now_bell = hdr.bell(now.ts).ok_or(FrontierError::WrongStatus)?;
    let ctx = addr::ctx(&key(season_ai), &p.to_bytes());
    // The citizen and its ticket.
    prologue::present(citizen, p, AccountKind::Citizen, hdr.id)?;
    // Experimental wide land: a pending wide ticket (a world/coordinate-
    // bound record, `proc::wide`) is refused here explicitly, before the
    // sites are parsed and before the expiry branch, so the deployed
    // settle can neither found nor clear it. Absent from every default
    // build (no default build can write the marker).
    #[cfg(feature = "wide-world-experimental")]
    {
        let cd = citizen.try_borrow_data()?;
        super::wide::refuse_wide_ticket(&cd)?;
    }
    let (_tag15, faction, shard_i, ticket_bell, ticket_next, my_tag, escrow, funder, sites, n) = {
        let cd = citizen.try_borrow_data()?;
        let r = Ro(&cd);
        let (sites, n) = ticket_sites(&cd)?;
        (
            tag15_of(&cd)?,
            r.u8(C::FACTION)?,
            r.u8(C::JOIN_SHARD)?,
            r.u32(C::TICKET_BELL)?,
            r.u8(C::TICKET_NEXT)?,
            r.u64(C::CITIZEN_TAG)?,
            r.u64(C::TICKET_ESCROW)?,
            r.arr::<32>(C::TICKET_FUNDER)?,
            sites,
            n,
        )
    };
    {
        let cd = citizen.try_borrow_data()?;
        super::resident::expect_citizen_address(&ctx, citizen, &cd)?;
    }
    if ticket_bell == C::NO_TICKET {
        return Err(FrontierError::NoTicket.into());
    }
    // MC K-25: the slot the ticket founds into (1 first holding, 2–3 an
    // outpost) and the season's lifecycle timers.
    let slot = {
        let cd = citizen.try_borrow_data()?;
        ticket_slot(&cd)?
    };
    let life = {
        let sd = season_ai.try_borrow_data()?;
        lifecycle(&season_cq(&sd)?)
    };
    if x.k < ticket_next {
        return Err(FrontierError::AlreadyDone.into());
    }
    if x.k != ticket_next || x.k as usize >= n {
        return Err(FrontierError::TicketState.into());
    }
    let (sp, sq, site) = sites[x.k as usize];
    let (pi, qi) = (sp as i32, sq as i32);
    let coord = ProvinceCoord::new(pi, qi);
    expect_key(holding, &ctx.holding(pi, qi, site))?;
    present_province(province, &ctx.province(pi, qi), p, hdr.id)?;
    let distinct = distinct_provinces(&sites[..n]);
    let other_keys: Vec<(i16, i16)> = distinct.into_iter().filter(|pq| *pq != (sp, sq)).collect();
    if other_keys.len() != others.len() {
        return Err(FrontierError::TooManyAccounts.into());
    }
    for (ai, (pp, qq)) in others.iter().zip(&other_keys) {
        present_province(ai, &ctx.province(*pp as i32, *qq as i32), p, hdr.id)?;
    }
    present_at(
        shard,
        &ctx.join_shard(faction, shard_i),
        p,
        AccountKind::JoinShard,
        hdr.id,
    )?;
    let expired = now_bell >= ticket_bell.saturating_add(COHORT_BELLS);
    let (outcome, score, final_ts) = if expired {
        (settle_outcome::EXPIRED, 0u64, 0i64)
    } else {
        let c = {
            let sd = season_ai.try_borrow_data()?;
            SeasonClock::read(&sd)?
        };
        let region = permutation_rules::frontier::geometry::region_of(coord);
        let (seed, s_round) = seed_of_bell(
            p,
            &ctx,
            hdr.id,
            &c,
            hdr.genesis_ts,
            seed_ai,
            anchor_ai,
            ticket_bell,
            region,
        )?;
        let score = ticket_score(&seed, pi, qi, site, my_tag);
        let final_ts = c.round_time(s_round).checked_add(600).ok_or(OVERFLOW)?;
        // The site as the Province mirrors it.
        let state = {
            let pd = province.try_borrow_data()?;
            let r = Ro(&pd);
            if site >= r.u8(PV::SITE_COUNT)? {
                return Err(BAD_ACCOUNT);
            }
            let state = r.u8(PV::site(site as usize) + SM::STATE)?;
            // DECISIONS K9: a fresh settlement waits while an earlier
            // cohort of this Province is open.
            if matches!(state, SM::STATE_FREE | SM::STATE_RELEASED_FREE)
                && earlier_cohort_open(&pd, ticket_bell, now_bell)?
            {
                return Err(FrontierError::TicketState.into());
            }
            state
        };
        let outcome = match state {
            SM::STATE_FREE | SM::STATE_RELEASED_FREE => {
                if !init::is_absent(holding) {
                    return Err(BAD_ACCOUNT);
                }
                settle_outcome::FRESH
            }
            SM::STATE_HOLDING => {
                prologue::present(holding, p, AccountKind::Holding, hdr.id)?;
                let hd = holding.try_borrow_data()?;
                let r = Ro(&hd);
                if (r.i16(H::P)?, r.i16(H::Q)?, r.u8(H::SITE)?) != (sp, sq, site) {
                    return Err(BAD_ACCOUNT);
                }
                let owner: [u8; 32] = r.arr(H::OWNER_CITIZEN)?;
                if r.u8(H::STATE)? == H::STATE_PROVISIONAL
                    && r.u32(H::TICKET_BELL)? == ticket_bell
                    && displaces(
                        score,
                        my_tag,
                        r.u64(H::TICKET_SCORE)?,
                        addr::citizen_tag(&owner),
                    )
                {
                    settle_outcome::DISPLACE
                } else {
                    settle_outcome::TAKEN
                }
            }
            _ => settle_outcome::TAKEN,
        };
        (outcome, score, final_ts)
    };
    if (outcome == settle_outcome::DISPLACE) != disp.is_some() {
        return Err(FrontierError::TooManyAccounts.into());
    }
    let won = matches!(outcome, settle_outcome::FRESH | settle_outcome::DISPLACE);
    let exhausted = outcome == settle_outcome::TAKEN && x.k as usize + 1 >= n;
    let ends = outcome != settle_outcome::TAKEN || exhausted;
    let bell = now_bell;
    let mut gen = 0u8;
    let mut displaced_tag = 0u64;
    let mut shield_until = 0i64;
    let wedge = holding_wedge(coord);
    let rent_h = init::rent(H::SIZE)?;
    if won {
        let (tile, old_gen, ore) = {
            let pd = province.try_borrow_data()?;
            let r = Ro(&pd);
            // MC S1: the site's conquest record must be zero.
            record_is_zero(&pd, site)?;
            let tile = r.u8(PV::SITES + site as usize)?;
            (
                tile,
                r.u8(PV::site(site as usize) + SM::GEN)?,
                super::holding::site_terrain_ore(&pd, tile)?,
            )
        };
        gen = old_gen.checked_add(1).ok_or(OVERFLOW)?;
        if escrow < rent_h {
            return Err(FrontierError::Insufficient.into());
        }
        let mut pool_owed = 0u64;
        if outcome == settle_outcome::FRESH {
            // One Holding rent moves (the rest of the escrow is the capture
            // reservations', K-25; a pre-funded Holding keeps its extra).
            let moved = init::init_funded(
                citizen,
                holding,
                season_ai,
                &SeasonSigner::new(hdr.id, hdr.bump),
                &holding_seed(pi, qi, site),
                H::SIZE,
                p,
                rent_h,
            )?;
            if moved != rent_h {
                return Err(FrontierError::Insufficient.into());
            }
            let mut hd = holding.try_borrow_mut_data()?;
            init_header(&mut hd, AccountKind::Holding, hdr.id)?;
        } else if let Some((d_payer, d_citizen, d_shard)) = disp {
            let (old_owner, old_payer, old_order) = {
                let hd = holding.try_borrow_data()?;
                let r = Ro(&hd);
                (
                    r.arr::<32>(H::OWNER_CITIZEN)?,
                    r.arr::<32>(H::RENT_PAYER)?,
                    r.u8(H::ORDER)?,
                )
            };
            expect_key(d_payer, &old_payer)?;
            expect_key(d_citizen, &old_owner)?;
            prologue::present(d_citizen, p, AccountKind::Citizen, hdr.id)?;
            let (d_faction, d_shard_i) = {
                let dd = d_citizen.try_borrow_data()?;
                let r = Ro(&dd);
                displaced_tag = r.u64(C::CITIZEN_TAG)?;
                (r.u8(C::FACTION)?, r.u8(C::JOIN_SHARD)?)
            };
            present_at(
                d_shard,
                &ctx.join_shard(d_faction, d_shard_i),
                p,
                AccountKind::JoinShard,
                hdr.id,
            )?;
            // The new escrow's Holding rent pays the displaced Holding's
            // rent payer.
            init::pay_or_divert(
                p,
                citizen,
                d_payer,
                rent_h,
                &Sink::PoolOwed(holding),
                divert_reason::ESCROW_REFUND,
                bell,
            )?;
            pool_owed = {
                let hd = holding.try_borrow_data()?;
                Ro(&hd).u64(H::POOL_OWED)?
            };
            {
                let mut dd = d_citizen.try_borrow_mut_data()?;
                if old_order <= 1 {
                    let f = Ro(&dd).u8(C::FLAGS)?;
                    Rw(&mut dd).set_u8(
                        C::FLAGS,
                        f & !(C::FLAG_PROVISIONAL | C::FLAG_FIRST_HOLDING_FINAL),
                    )?;
                }
                bump_holdings_n(&mut dd, -1)?;
                clear_holding_ref(&mut dd, old_order.max(1))?;
            }
            let mut sd = d_shard.try_borrow_mut_data()?;
            if old_order <= 1 {
                shard_holdings(&mut sd, wedge, -1)?;
            } else {
                shard_outposts(&mut sd, -1)?;
            }
        }
        let day = addr::day_of(now_bell);
        let h = if slot <= 1 {
            founded_holding(now.ts, day, ore)?
        } else {
            founded_outpost(now.ts, day, slot, ore)?
        };
        shield_until = now
            .ts
            .checked_add(life.shield_secs_for(slot, now.ts, hdr.genesis_ts))
            .ok_or(OVERFLOW)?;
        let f = Founding {
            p: sp,
            q: sq,
            site,
            gen,
            tile,
            owner: key(citizen),
            score,
            faction,
            ticket_bell,
            rent_payer: funder,
            final_ts,
            pool_owed,
            shield_until,
            terrain_ore: ore,
        };
        {
            let mut hd = holding.try_borrow_mut_data()?;
            write_holding(&mut hd, &f, &h)?;
            // S1 1e: an expelled village's holdings carry the flag.
            super::nation::mark_holding(&mut hd, &citizen.try_borrow_data()?)?;
        }
        let shield_bell = bell_from(hdr.genesis_ts, shield_until);
        {
            let mut pd = province.try_borrow_mut_data()?;
            let mut w = Rw(&mut pd);
            let o = PV::site(site as usize);
            let was_free = w.u8(o + SM::STATE)? != SM::STATE_HOLDING;
            d_zero(&mut w, o)?;
            w.set_u8(o + SM::STATE, SM::STATE_HOLDING)?;
            w.set_u8(o + SM::FACTION, faction)?;
            w.set_u8(o + SM::ORDER, slot.max(1))?;
            w.set_u8(o + SM::TIER, Tier::Hamlet as u8)?;
            w.set_u8(o + SM::GEN, gen)?;
            w.set_u32(o + SM::PEND0_BELL, SM::NO_BELL)?;
            w.set_u32(o + SM::PEND1_BELL, SM::NO_BELL)?;
            w.set_u32(o + SM::SHIELD_UNTIL_BELL, shield_bell)?;
            // MC §5.2.1: the hour from which this owner holds the site
            // (capture credit, K-26).
            w.set_u16(
                o + SM2::HELD_SINCE_HOUR,
                siege::held_since_hour_from(now_bell),
            )?;
            if was_free {
                let u = w.u8(PV::N_SITES_USED)?;
                w.set_u8(PV::N_SITES_USED, u.checked_add(1).ok_or(OVERFLOW)?)?;
            }
            let e = w.u32(PV::ROSTER_EPOCH)?;
            w.set_u32(PV::ROSTER_EPOCH, e.wrapping_add(1))?;
        }
        {
            let mut jd = shard.try_borrow_mut_data()?;
            if slot <= 1 {
                shard_holdings(&mut jd, wedge, 1)?;
            } else {
                shard_outposts(&mut jd, 1)?;
            }
        }
    }
    // The citizen's side.
    {
        let mut cd = citizen.try_borrow_mut_data()?;
        if won {
            // The slot is empty (Join, FileTicket and FileOutpost choose it;
            // a capture's reservation is not a free slot): review CQ2-A.
            if slot_gen(&cd, slot.max(1))? != C2::EMPTY_GEN {
                return Err(FrontierError::TicketState.into());
            }
            write_holding_ref(&mut cd, slot.max(1), sp, sq, site, gen)?;
            bump_holdings_n(&mut cd, 1)?;
        }
        let f = Ro(&cd).u8(C::FLAGS)?;
        let mut w = Rw(&mut cd);
        if won {
            if slot <= 1 {
                w.set_u8(C::FLAGS, f | C::FLAG_PROVISIONAL)?;
            }
            w.set_u64(C::TICKET_ESCROW, escrow.saturating_sub(rent_h))?;
        } else if outcome == settle_outcome::TAKEN {
            w.set_u8(C::TICKET_NEXT, x.k + 1)?;
        }
        if ends {
            w.set_u32(C::TICKET_BELL, C::NO_TICKET)?;
            set_ticket_slot(&mut cd, 0)?;
        }
    }
    if ends {
        let mut pd = province.try_borrow_mut_data()?;
        cohort_settle(&mut pd, ticket_bell)?;
        for ai in others {
            let mut od = ai.try_borrow_mut_data()?;
            cohort_settle(&mut od, ticket_bell)?;
        }
    }
    // SETTLE: chains the Citizen always; won: the JoinShard(s), the
    // displaced Citizen, the Holding; the site's Province unless taken; the
    // other Provinces (and, exhausted, the site's) when the ticket ends.
    let mut key9 = [0u8; 9];
    key9[..8].copy_from_slice(&raw_province(pi, qi));
    key9[8] = site;
    let payload = Buf::<38>::new()
        .u8(outcome)
        .u64(my_tag)
        .u64(score)
        .u64(displaced_tag)
        .u8(gen)
        .i64(final_ts)
        .u32(ticket_bell);
    let same_shard = disp.is_some_and(|(_, _, ds)| ds.key == shard.key);
    let mut cd = citizen.try_borrow_mut_data()?;
    let mut jd = if won {
        Some(shard.try_borrow_mut_data()?)
    } else {
        None
    };
    let mut dcd = match disp {
        Some((_, dc, _)) => Some(dc.try_borrow_mut_data()?),
        None => None,
    };
    let mut djd = match disp {
        Some((_, _, ds)) if !same_shard => Some(ds.try_borrow_mut_data()?),
        _ => None,
    };
    let mut hd = if won {
        Some(holding.try_borrow_mut_data()?)
    } else {
        None
    };
    let mut pd = if outcome != settle_outcome::TAKEN || exhausted {
        Some(province.try_borrow_mut_data()?)
    } else {
        None
    };
    let mut od = Vec::with_capacity(others.len());
    if ends {
        for ai in others {
            od.push(ai.try_borrow_mut_data()?);
        }
    }
    let mut chained: Vec<Chained> = Vec::with_capacity(8);
    if let Some(j) = jd.as_mut() {
        chained.push(Chained {
            entity: EntityKind::JoinShard,
            data: j,
        });
    }
    if let Some(j) = djd.as_mut() {
        chained.push(Chained {
            entity: EntityKind::JoinShard,
            data: j,
        });
    }
    chained.push(Chained {
        entity: EntityKind::Citizen,
        data: &mut cd,
    });
    if let Some(c) = dcd.as_mut() {
        chained.push(Chained {
            entity: EntityKind::Citizen,
            data: c,
        });
    }
    if let Some(h) = hd.as_mut() {
        chained.push(Chained {
            entity: EntityKind::Holding,
            data: h,
        });
    }
    if let Some(pv) = pd.as_mut() {
        chained.push(Chained {
            entity: EntityKind::Province,
            data: pv,
        });
    }
    for o in od.iter_mut() {
        chained.push(Chained {
            entity: EntityKind::Province,
            data: o,
        });
    }
    let _ = payer;
    events::emit(Kind::SETTLE, bell, &key9, payload.get()?, &mut chained)?;
    drop(chained);
    // MC §5.6: an outpost founding logs OUTPOST_SETTLED beside SETTLE
    // (JoinShard, Citizen, Holding, Province). The anchor's key is not
    // stored past FileOutpost (no field for it, notes D-5): logged 0.
    if won && slot >= 2 {
        let (Some(j), Some(h), Some(pv)) = (jd.as_mut(), hd.as_mut(), pd.as_mut()) else {
            return Err(BAD_ACCOUNT);
        };
        let payload = Buf::<26>::new()
            .u64(my_tag)
            .u8(slot)
            .u8(gen)
            .i64(shield_until)
            .u64(0);
        events::emit_cq(
            frontier_abi::v2::log::CqKind::OUTPOST_SETTLED,
            bell,
            &key9,
            payload.get()?,
            &mut [
                ChainedV2::of(EntityKind::JoinShard, j),
                ChainedV2::of(EntityKind::Citizen, &mut cd),
                ChainedV2::of(EntityKind::Holding, h),
                ChainedV2::of(EntityKind::Province, pv),
            ],
        )?;
    }
    Ok(())
}

/// Clears a site mirror record (64 B at `o`).
fn d_zero(w: &mut Rw, o: usize) -> R<()> {
    w.set_arr(o, &[0u8; SM::SIZE])
}

// ------------------------------------------------------------ ReleaseDormant

fn raw_holding(p: i32, q: i32, site: u8) -> [u8; 9] {
    let mut r = [0u8; 9];
    r[..8].copy_from_slice(&raw_province(p, q));
    r[8] = site;
    r
}

/// The Holding's stored key `(P, Q, site)`; the account must be at its
/// canonical address (`BadAddress`) and present (`BadAccount`).
fn holding_key(p: &Pubkey, ctx: &AddrCtx, id: u64, holding: &AccountInfo) -> R<(i16, i16, u8)> {
    prologue::present(holding, p, AccountKind::Holding, id)?;
    let k = {
        let hd = holding.try_borrow_data()?;
        let r = Ro(&hd);
        (r.i16(H::P)?, r.i16(H::Q)?, r.u8(H::SITE)?)
    };
    expect_key(holding, &ctx.holding(k.0 as i32, k.1 as i32, k.2))?;
    Ok(k)
}

/// Moves `pool_owed` from the Holding to the DefencePool (N-class closes)
/// and logs `POOL_SWEEP` when there is any.
fn sweep_pool_owed(holding: &AccountInfo, dpool: &AccountInfo, raw: &[u8; 9], bell: u32) -> R<u64> {
    let owed = {
        let hd = holding.try_borrow_data()?;
        Ro(&hd).u64(H::POOL_OWED)?
    };
    if owed == 0 {
        return Ok(0);
    }
    init::move_lamports(holding, dpool, owed)?;
    let mut hd = holding.try_borrow_mut_data()?;
    Rw(&mut hd).set_u64(H::POOL_OWED, 0)?;
    let payload = Buf::<8>::new().u64(owed);
    events::emit(
        Kind::POOL_SWEEP,
        bell,
        raw,
        payload.get()?,
        &mut [Chained {
            entity: EntityKind::Holding,
            data: &mut hd,
        }],
    )?;
    Ok(owed)
}

/// 0x35 ReleaseDormant: `[any s] [season] [holding w] [province w]
/// [citizen w] [joinshard w] [rent_payer w] [dpool w]`. Class N.
///
/// Status Running. The Holding (canonical from its stored key) is a first
/// holding (`order == 1`) whose owner has not acted for `release_after`
/// (`NotDormant`) and has no transit in state 1–3 (`HasTransits`); its
/// Province, owner Citizen, the owner's JoinShard, `rent_payer` and the
/// DefencePool. **MC S3:** a live conquest record on the site is
/// `SiegeBusy`, a record that owes a stake or a slot `StakeUnsettled`; the
/// record is zeroed. Effects: the site becomes released-free (`gen` kept, so
/// the next founding bumps it and the old hosts are stranded), the
/// Province's `n_sites_used −= 1`, `roster_epoch += 1`; the Citizen gets the
/// refugee flag, loses its holding (flags 4 and 8 cleared: it may file a
/// new ticket); JoinShard `holdings −= 1`, `released += 1`; `pool_owed` →
/// DefencePool (`POOL_SWEEP`); the Holding closes to its rent payer. Logs
/// `RELEASE`, then `CLOSE` (Holding).
pub fn release_dormant(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    check_accounts(Ix::ReleaseDormant, a, None)?;
    aix::ReleaseDormant::decode(d)?;
    let [_any, season_ai, holding, province, citizen, shard, rent_payer, dpool] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    let now = prologue::now()?;
    let hdr = prologue::season(
        season_ai,
        p,
        Some(&crate::RULESET_HASH),
        &[S::STATUS_RUNNING],
        now.ts,
    )?;
    let release_after = {
        let sd = season_ai.try_borrow_data()?;
        Ro(&sd).u32(S::RELEASE_AFTER_SECS)?
    };
    // U3 (owner 2026-11-24 12:07): a world whose Season stores
    // `RELEASE_DORMANT_NEVER` has no first-village release at all.
    if release_after == frontier_abi::v2::presets::RELEASE_DORMANT_NEVER {
        return Err(FrontierError::NotDormant.into());
    }
    let release_after = release_after as i64;
    let ctx = addr::ctx(&key(season_ai), &p.to_bytes());
    let (hp, hq, site) = holding_key(p, &ctx, hdr.id, holding)?;
    let (pi, qi) = (hp as i32, hq as i32);
    let (order, last, owner, h_payer, gen, has_transit) = {
        let hd = holding.try_borrow_data()?;
        let r = Ro(&hd);
        let mut transit = false;
        for i in 0..H::TRANSIT_N {
            #[cfg(feature = "wide-world-experimental")]
            {
                use frontier_abi::prologue::{transit_occupancy, TransitOccupancy};
                transit |=
                    transit_occupancy(&ctx, &key(holding), &hd, i)? != TransitOccupancy::Free;
            }
            #[cfg(not(feature = "wide-world-experimental"))]
            if T::in_transit(r.u8(H::transit(i) + T::STATE)?) {
                transit = true;
            }
        }
        (
            r.u8(H::ORDER)?,
            r.i64(H::LAST_OWNER_ACTION)?,
            r.arr::<32>(H::OWNER_CITIZEN)?,
            r.arr::<32>(H::RENT_PAYER)?,
            r.u8(H::GEN)?,
            transit,
        )
    };
    if order != 1 || now.ts < last.saturating_add(release_after) {
        return Err(FrontierError::NotDormant.into());
    }
    if has_transit {
        return Err(FrontierError::NotDormant.into());
    }
    present_province(province, &ctx.province(pi, qi), p, hdr.id)?;
    expect_key(citizen, &owner)?;
    prologue::present(citizen, p, AccountKind::Citizen, hdr.id)?;
    let (faction, shard_i, my_tag) = {
        let cd = citizen.try_borrow_data()?;
        let r = Ro(&cd);
        (
            r.u8(C::FACTION)?,
            r.u8(C::JOIN_SHARD)?,
            r.u64(C::CITIZEN_TAG)?,
        )
    };
    present_at(
        shard,
        &ctx.join_shard(faction, shard_i),
        p,
        AccountKind::JoinShard,
        hdr.id,
    )?;
    expect_key(rent_payer, &h_payer)?;
    present_at(
        dpool,
        &ctx.defence_pool(),
        p,
        AccountKind::DefencePool,
        hdr.id,
    )?;
    let bell = log_bell(&hdr, now.ts);
    let wedge = holding_wedge(ProvinceCoord::new(pi, qi));
    {
        let mut pd = province.try_borrow_mut_data()?;
        // MC S3: refused while the site's conquest record is live or owes a
        // stake or a slot; the record is zeroed with the release (S1, S6).
        let rec = CqRecord::read(&pd, site as usize)?;
        if rec.live() {
            return Err(crate::CqError::SiegeBusy.into());
        }
        if rec.owes() {
            return Err(crate::CqError::StakeUnsettled.into());
        }
        let mut w = Rw(&mut pd);
        let o = PV::site(site as usize);
        if w.u8(o + SM::STATE)? != SM::STATE_HOLDING || w.u8(o + SM::GEN)? != gen {
            return Err(BAD_ACCOUNT);
        }
        w.set_arr(PV2::record(site as usize), &[0u8; CR::SIZE])?;
        d_zero(&mut w, o)?;
        w.set_u8(o + SM::STATE, SM::STATE_RELEASED_FREE)?;
        w.set_u8(o + SM::FACTION, NEUTRAL)?;
        w.set_u8(o + SM::GEN, gen)?;
        w.set_u32(o + SM::PEND0_BELL, SM::NO_BELL)?;
        w.set_u32(o + SM::PEND1_BELL, SM::NO_BELL)?;
        let u = w.u8(PV::N_SITES_USED)?;
        w.set_u8(PV::N_SITES_USED, u.saturating_sub(1))?;
        let e = w.u32(PV::ROSTER_EPOCH)?;
        w.set_u32(PV::ROSTER_EPOCH, e.wrapping_add(1))?;
    }
    {
        let mut cd = citizen.try_borrow_mut_data()?;
        let f = Ro(&cd).u8(C::FLAGS)?;
        let mut w = Rw(&mut cd);
        w.set_u8(
            C::FLAGS,
            (f | C::FLAG_REFUGEE) & !(C::FLAG_PROVISIONAL | C::FLAG_FIRST_HOLDING_FINAL),
        )?;
        // MC §5.2.3: the first holding's slot empties; outposts stay.
        bump_holdings_n(&mut cd, -1)?;
        clear_holding_ref(&mut cd, 1)?;
    }
    {
        let mut jd = shard.try_borrow_mut_data()?;
        shard_holdings(&mut jd, wedge, -1)?;
        Rw(&mut jd).add_u32(JS::RELEASED, 1)?;
    }
    let raw = raw_holding(pi, qi, site);
    {
        let mut jd = shard.try_borrow_mut_data()?;
        let mut cd = citizen.try_borrow_mut_data()?;
        let mut hd = holding.try_borrow_mut_data()?;
        let mut pd = province.try_borrow_mut_data()?;
        let payload = Buf::<8>::new().u64(my_tag);
        events::emit(
            Kind::RELEASE,
            bell,
            &raw,
            payload.get()?,
            &mut [
                Chained {
                    entity: EntityKind::JoinShard,
                    data: &mut jd,
                },
                Chained {
                    entity: EntityKind::Citizen,
                    data: &mut cd,
                },
                Chained {
                    entity: EntityKind::Holding,
                    data: &mut hd,
                },
                Chained {
                    entity: EntityKind::Province,
                    data: &mut pd,
                },
            ],
        )?;
    }
    close_holding_to(p, holding, rent_payer, dpool, &raw, bell)
}

/// Sweeps `pool_owed` to `dpool` (the DefencePool, or on the Closed
/// tombstone the authority that received the pool's lamports), logs
/// `CLOSE` and closes the Holding to `rent_payer` (its escrow and rent).
fn close_holding_to<'a>(
    p: &Pubkey,
    holding: &AccountInfo<'a>,
    rent_payer: &AccountInfo<'a>,
    dpool: &AccountInfo<'a>,
    raw: &[u8; 9],
    bell: u32,
) -> R<()> {
    close_holding_sink(
        p,
        holding,
        rent_payer,
        dpool,
        &Sink::DefencePool(dpool),
        raw,
        bell,
    )
}

fn close_holding_sink<'a>(
    p: &Pubkey,
    holding: &AccountInfo<'a>,
    rent_payer: &AccountInfo<'a>,
    dpool: &AccountInfo<'a>,
    sink: &Sink<'a, '_>,
    raw: &[u8; 9],
    bell: u32,
) -> R<()> {
    sweep_pool_owed(holding, dpool, raw, bell)?;
    {
        let lamports = holding.lamports();
        let mut hd = holding.try_borrow_mut_data()?;
        emit_close(
            AccountKind::Holding,
            EntityKind::Holding,
            raw,
            &mut hd,
            &key(rent_payer),
            lamports,
            bell,
        )?;
    }
    init::close_to(p, holding, rent_payer, sink, bell)?;
    Ok(())
}

// ------------------------------------------------------------ season-end closes

/// The Season of a season-end close: `Ok(Some((id, authority)))` on the
/// Closed tombstone (v1.7, W4-B F3: a Holding or Citizen left open when
/// CloseSeason's final part ran still closes), else `Ok(None)` after
/// [`season_end_close`] passed (Ended ≥ 72 h, or Aborted).
pub(crate) fn end_or_tombstone(season_ai: &AccountInfo, p: &Pubkey) -> R<Option<(u64, [u8; 32])>> {
    if season_ai.owner == p && season_ai.data_len() == S::TOMBSTONE_SIZE {
        return Ok(Some(super::season::tombstone(season_ai, p)?));
    }
    Ok(None)
}

/// 0x36 CloseHolding: `[any s] [season] [holding w] [rent_payer w] [dpool
/// w]`. Class N. Ended with `now ≥ end + 72 h`, or Aborted, or (v1.7) the
/// Closed tombstone. `pool_owed` → DefencePool (`POOL_SWEEP`); on the
/// tombstone the pool is gone and position 4 is the Season's authority,
/// which received the pool's lamports (`BadAddress` otherwise). The
/// Holding (escrow of unsettled transits included) closes to its
/// `rent_payer`. Log `CLOSE`.
pub fn close_holding(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    check_accounts(Ix::CloseHolding, a, None)?;
    aix::CloseHolding::decode(d)?;
    let [_any, season_ai, holding, rent_payer, dpool] = a else {
        return Err(FrontierError::TooManyAccounts.into());
    };
    let now = prologue::now()?;
    let tomb = end_or_tombstone(season_ai, p)?;
    let (sid, bell) = match tomb {
        Some((id, _)) => (id, frontier_abi::log::NO_BELL),
        None => {
            let hdr = season_end_close(season_ai, p, now.ts)?;
            (hdr.id, log_bell(&hdr, now.ts))
        }
    };
    let ctx = addr::ctx(&key(season_ai), &p.to_bytes());
    let (hp, hq, site) = holding_key(p, &ctx, sid, holding)?;
    let h_payer = {
        let hd = holding.try_borrow_data()?;
        Ro(&hd).arr::<32>(H::RENT_PAYER)?
    };
    expect_key(rent_payer, &h_payer)?;
    let raw = raw_holding(hp as i32, hq as i32, site);
    match tomb {
        None => {
            present_at(dpool, &ctx.defence_pool(), p, AccountKind::DefencePool, sid)?;
            close_holding_to(p, holding, rent_payer, dpool, &raw, bell)
        }
        Some((_, authority)) => {
            expect_key(dpool, &authority)?;
            close_holding_sink(p, holding, rent_payer, dpool, &Sink::Never, &raw, bell)
        }
    }
}

/// 0x37 CloseCitizen: `[any s] [season] [citizen w] [rent_payer w]
/// [ticket_funder w]?`. Class N. Ended with `now ≥ end + 72 h`, or
/// Aborted, or (v1.7) the Closed tombstone. The escrow of an open or exhausted ticket goes back to
/// `ticket_funder` (listed exactly when there is escrow:
/// `TooManyAccounts`), the rest to `rent_payer`. Log `CLOSE`.
pub fn close_citizen(p: &Pubkey, a: &[AccountInfo], d: &[u8]) -> R<()> {
    check_accounts(Ix::CloseCitizen, a, None)?;
    aix::CloseCitizen::decode(d)?;
    let (season_ai, citizen, rent_payer, funder) = match a {
        [_any, s, c, r] => (s, c, r, None),
        [_any, s, c, r, f] => (s, c, r, Some(f)),
        _ => return Err(FrontierError::TooManyAccounts.into()),
    };
    let now = prologue::now()?;
    let (sid, bell) = match end_or_tombstone(season_ai, p)? {
        Some((id, _)) => (id, frontier_abi::log::NO_BELL),
        None => {
            let hdr = season_end_close(season_ai, p, now.ts)?;
            (hdr.id, log_bell(&hdr, now.ts))
        }
    };
    let ctx = addr::ctx(&key(season_ai), &p.to_bytes());
    prologue::present(citizen, p, AccountKind::Citizen, sid)?;
    // Experimental wide land: pending wide tickets and capture reservations
    // hold independent records/rent. Their cleanup must clear the Citizen's
    // markers before this close, or their live bindings would be orphaned.
    // Absent from every default build.
    #[cfg(feature = "wide-world-experimental")]
    {
        let cd = citizen.try_borrow_data()?;
        super::wide::refuse_wide_ticket(&cd)?;
        super::wide::refuse_wide_capture(&cd)?;
    }
    let (tag15, c_payer, escrow, c_funder) = {
        let cd = citizen.try_borrow_data()?;
        let r = Ro(&cd);
        (
            tag15_of(&cd)?,
            r.arr::<32>(C::RENT_PAYER)?,
            r.u64(C::TICKET_ESCROW)?,
            r.arr::<32>(C::TICKET_FUNDER)?,
        )
    };
    {
        let cd = citizen.try_borrow_data()?;
        super::resident::expect_citizen_address(&ctx, citizen, &cd)?;
    }
    expect_key(rent_payer, &c_payer)?;
    match (escrow > 0, funder) {
        (true, Some(f)) => {
            expect_key(f, &c_funder)?;
            init::move_lamports(citizen, f, escrow)?;
            let mut cd = citizen.try_borrow_mut_data()?;
            Rw(&mut cd).set_u64(C::TICKET_ESCROW, 0)?;
        }
        (false, None) => {}
        _ => return Err(FrontierError::TooManyAccounts.into()),
    }
    {
        let lamports = citizen.lamports();
        let mut cd = citizen.try_borrow_mut_data()?;
        emit_close(
            AccountKind::Citizen,
            EntityKind::Citizen,
            &tag15,
            &mut cd,
            &key(rent_payer),
            lamports,
            bell,
        )?;
    }
    // A whole-account refund (≥ rent(0)) never diverts (§4.2); the sink is
    // never used.
    init::close_to(p, citizen, rent_payer, &Sink::Never, bell)?;
    Ok(())
}

/// The JoinShard wedge counter (`holdings_by_wedge`) a first holding at
/// `coord` lives in: the province's own wedge, the index `wedge_open` is
/// folded by (one ProvinceFund per wedge) and the one SettleTicket and
/// ReleaseDormant use. Never the citizen's nation: under the dispersed
/// placement a nation's heartland province may lie in another wedge, and
/// a counter bumped by nation would never be undone by the release.
pub(crate) fn holding_wedge(coord: ProvinceCoord) -> u8 {
    coord.wedge().unwrap_or(0)
}

/// Inside dispersed heartland, tickets use the same nation assignment as PlaceHome.
/// Outside heartland the existing ticket/overflow rule remains unchanged
/// under [`geometry::PLACEMENT_DISPERSED`].
///
/// [`geometry::PLACEMENT_MIXED`] (⑧ (b), owner decision t346u, 2026-11-18:
/// "no rule switch at ring 128/129"): on EVERY ring ≥ 2 a first village
/// follows the mixed nation (`home_nation`), as the province's keep does.
/// Past the heartland the legacy rule's overflow branch stays as the escape
/// hatch: a site in another nation's province is allowed only where
/// `wedge_allowed` allows it outside the citizen's own wedge (the own wedge
/// full on the folded Frontier, an adjacent wedge's outermost open ring),
/// so a crowded nation is never left with no site before θ opens a ring.
/// (`legacy_allowed` is `wedge_allowed(…)`, `site_wedge` the province's.)
#[cfg_attr(not(test), allow(dead_code))]
fn ticket_nation_allowed(
    coord: ProvinceCoord,
    faction: u8,
    placement: u8,
    heartland_max_ring: u8,
    seed: &[u8; 32],
    legacy_allowed: bool,
) -> bool {
    ticket_nation_allowed_in(
        coord,
        faction,
        placement,
        heartland_max_ring,
        seed,
        legacy_allowed,
        false,
    )
}

/// [`ticket_nation_allowed`] in a season with or without the centre. ⑭ R2:
/// in a centre-free season (placement 2 only) rings 0 and 1 follow the
/// mixed nation as every outer ring does (`home_nation_in`), with the same
/// overflow (the province's counter wedge, wedge 0 for (0,0)).
fn ticket_nation_allowed_in(
    coord: ProvinceCoord,
    faction: u8,
    placement: u8,
    heartland_max_ring: u8,
    seed: &[u8; 32],
    legacy_allowed: bool,
    centre_free: bool,
) -> bool {
    let ring = coord.ring();
    if centre_free && placement == geometry::PLACEMENT_MIXED && ring < 2 {
        return geometry::home_nation_in(coord, placement, heartland_max_ring, seed, true)
            == Some(faction)
            || (legacy_allowed && holding_wedge(coord) != faction);
    }
    if (placement == geometry::PLACEMENT_DISPERSED || placement == geometry::PLACEMENT_MIXED)
        && ring >= 2
        && ring <= u32::from(heartland_max_ring)
    {
        geometry::home_nation(coord, placement, heartland_max_ring, seed) == Some(faction)
    } else if placement == geometry::PLACEMENT_MIXED && ring >= 2 {
        geometry::home_nation(coord, placement, heartland_max_ring, seed) == Some(faction)
            || (legacy_allowed && coord.wedge() != Some(faction))
    } else {
        legacy_allowed
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dispersed_tickets_match_home_nation_but_preserve_external_overflow() {
        let seed = [1u8; 32];
        for p in -3..=3 {
            for q in -3..=3 {
                let c = ProvinceCoord::new(p, q);
                if c.ring() < 2 || c.ring() > 3 {
                    continue;
                }
                let n = geometry::home_nation(c, 1, 3, &seed).unwrap();
                for f in 0..6 {
                    assert_eq!(ticket_nation_allowed(c, f, 1, 3, &seed, true), n == f);
                    assert_eq!(ticket_nation_allowed(c, f, 1, 3, &seed, false), n == f);
                }
            }
        }
        // placement 2 (⑧ wide land (i)): the heartland exactly as dispersed
        for p in -3..=3 {
            for q in -3..=3 {
                let c = ProvinceCoord::new(p, q);
                if c.ring() < 2 || c.ring() > 3 {
                    continue;
                }
                for f in 0..6 {
                    for allowed in [false, true] {
                        assert_eq!(
                            ticket_nation_allowed(c, f, 2, 3, &seed, allowed),
                            ticket_nation_allowed(c, f, 1, 3, &seed, allowed)
                        );
                    }
                }
            }
        }
        let outside = ProvinceCoord::new(4, 0);
        for allowed in [false, true] {
            assert_eq!(
                ticket_nation_allowed(outside, 2, 1, 3, &seed, allowed),
                allowed
            );
            assert_eq!(
                ticket_nation_allowed(ProvinceCoord::new(2, 0), 2, 0, 3, &seed, allowed),
                allowed
            );
        }
    }

    /// ⑧ (b): under placement 2 an outer-ring first village follows the mixed
    /// nation (as the keep does), with the legacy overflow branch (another
    /// wedge, only when `wedge_allowed` allowed it) as the escape hatch;
    /// placement 1 keeps the legacy outer rule unchanged.
    #[test]
    fn mixed_outer_tickets_follow_the_mixed_nation_with_the_overflow_kept() {
        let seed = [7u8; 32];
        for ring in [4u32, 5, 9] {
            for c in geometry::ring_provinces(ring) {
                let n = geometry::home_nation(c, 2, 3, &seed).unwrap();
                let w = c.wedge().unwrap();
                for f in 0..6u8 {
                    // no overflow: exactly the mixed nation
                    let legacy_own = f == w;
                    assert_eq!(
                        ticket_nation_allowed(c, f, 2, 3, &seed, legacy_own),
                        n == f,
                        "{c:?} f{f}"
                    );
                    // the overflow (another wedge, allowed by wedge_allowed)
                    if f != w {
                        assert!(ticket_nation_allowed(c, f, 2, 3, &seed, true));
                    }
                    // placement 1: the legacy rule past the heartland
                    for allowed in [false, true] {
                        assert_eq!(ticket_nation_allowed(c, f, 1, 3, &seed, allowed), allowed);
                    }
                }
            }
        }
        // each nation gets exactly r provinces of ring r: none is left out
        for ring in [4u32, 7] {
            let mut per = [0u32; 6];
            for c in geometry::ring_provinces(ring) {
                per[geometry::home_nation(c, 2, 3, &seed).unwrap() as usize] += 1;
            }
            assert_eq!(per, [ring; 6]);
        }
    }

    /// Under the dispersed placement a nation's heartland province may lie
    /// in another wedge. PlaceHome's shard counter is the province's wedge
    /// (the index `wedge_open` is folded by and the one SettleTicket and
    /// ReleaseDormant use), so a placed home and its later release touch
    /// the same counter and the nation's index is never bumped by mistake.
    #[test]
    fn dispersed_first_home_counts_in_the_provinces_wedge_not_the_nation() {
        let seed = [1u8; 32];
        let mut off_wedge = 0;
        for d in 2..=3u32 {
            for c in geometry::ring_provinces(d) {
                let nation = geometry::home_nation(c, geometry::PLACEMENT_DISPERSED, 3, &seed)
                    .expect("a heartland province has a nation");
                let wedge = c.wedge().expect("not the Concord");
                assert_eq!(holding_wedge(c), wedge);
                let mut js = alloc::vec![0u8; JS::SIZE];
                let by =
                    |d: &[u8], w: u8| Ro(d).u32(JS::HOLDINGS_BY_WEDGE + 4 * w as usize).unwrap();
                // PlaceHome: the province's wedge, as SettleTicket.
                shard_holdings(&mut js, holding_wedge(c), 1).unwrap();
                assert_eq!(Ro(&js).u32(JS::HOLDINGS).unwrap(), 1);
                assert_eq!(by(&js, wedge), 1);
                if nation != wedge {
                    off_wedge += 1;
                    assert_eq!(by(&js, nation), 0, "{c:?}: the nation's index is untouched");
                }
                // ReleaseDormant undoes exactly what PlaceHome counted.
                shard_holdings(&mut js, holding_wedge(c), -1).unwrap();
                assert_eq!(Ro(&js).u32(JS::HOLDINGS).unwrap(), 0);
                for w in 0..6u8 {
                    assert_eq!(by(&js, w), 0, "{c:?}: wedge {w} back to zero");
                }
            }
        }
        assert!(
            off_wedge > 0,
            "the dispersed placement puts homes off their wedge"
        );
        // The wedge placement: the nation is the wedge, so nothing changes there.
        for c in geometry::ring_provinces(2) {
            assert_eq!(
                Some(holding_wedge(c)),
                geometry::home_nation(c, geometry::PLACEMENT_WEDGE, 3, &seed)
            );
        }
    }

    #[test]
    fn displacement_order_is_score_then_lower_tag() {
        assert!(displaces(10, 5, 9, 1));
        assert!(!displaces(9, 5, 10, 1));
        assert!(displaces(10, 1, 10, 2));
        assert!(!displaces(10, 2, 10, 1));
        assert!(!displaces(10, 2, 10, 2));
    }

    #[test]
    fn wedge_rule_allows_adjacent_outermost_only_when_full() {
        assert!(wedge_allowed(2, 2, 3, 10, 0, 4));
        assert!(!wedge_allowed(2, 3, 3, 10, 9, 4));
        assert!(wedge_allowed(2, 3, 3, 10, 10, 4));
        assert!(wedge_allowed(2, 1, 3, 10, 10, 4));
        assert!(!wedge_allowed(2, 4, 3, 10, 10, 4));
        assert!(!wedge_allowed(2, 3, 2, 10, 10, 4));
        assert!(wedge_allowed(0, 5, 3, 0, 0, 4));
    }

    #[test]
    fn cohorts_file_reuse_and_settle() {
        let mut d = alloc::vec![0u8; PV::SIZE];
        cohort_file(&mut d, 100).unwrap();
        cohort_file(&mut d, 100).unwrap();
        let o = PV::cohort(0);
        assert_eq!(Ro(&d).u16(o + CO::FILED).unwrap(), 2);
        for b in 101..108 {
            cohort_file(&mut d, b).unwrap();
        }
        // eight open cohorts: full
        assert_eq!(
            cohort_file(&mut d, 108),
            Err(FrontierError::CohortFull.into())
        );
        // settling bell 101's only ticket frees its record
        cohort_settle(&mut d, 101).unwrap();
        cohort_file(&mut d, 108).unwrap();
        assert_eq!(Ro(&d).u32(PV::cohort(1) + CO::BELL).unwrap(), 108);
        // expiry frees a record after 24 bells
        cohort_file(&mut d, 124).unwrap();
        assert_eq!(Ro(&d).u32(PV::cohort(0) + CO::BELL).unwrap(), 124);
        // a settle of a vanished cohort is a no-op
        cohort_settle(&mut d, 100).unwrap();
        assert!(ap::cohort_closed(&d, 100, 124));
    }

    #[test]
    fn earlier_open_cohort_blocks_only_later_bells() {
        let mut d = alloc::vec![0u8; PV::SIZE];
        assert!(!earlier_cohort_open(&d, 100, 100).unwrap(), "empty table");
        cohort_file(&mut d, 100).unwrap();
        cohort_file(&mut d, 100).unwrap();
        cohort_file(&mut d, 101).unwrap();
        // Its own bell and earlier bells never block; a later one does.
        assert!(!earlier_cohort_open(&d, 100, 101).unwrap());
        assert!(earlier_cohort_open(&d, 101, 101).unwrap());
        // One of two settled: still open; both: closed.
        cohort_settle(&mut d, 100).unwrap();
        assert!(earlier_cohort_open(&d, 101, 101).unwrap());
        cohort_settle(&mut d, 100).unwrap();
        assert!(!earlier_cohort_open(&d, 101, 101).unwrap());
        // Expiry (24 bells) frees an unsettled record.
        cohort_file(&mut d, 102).unwrap();
        assert!(earlier_cohort_open(&d, 103, 125).unwrap());
        assert!(!earlier_cohort_open(&d, 103, 126).unwrap());
    }

    #[test]
    fn ticket_score_binds_every_field() {
        let s = [1u8; 32];
        let a = ticket_score(&s, 2, -1, 3, 7);
        assert_ne!(a, ticket_score(&s, 2, -1, 3, 8));
        assert_ne!(a, ticket_score(&s, 2, -1, 4, 7));
        assert_ne!(a, ticket_score(&s, -1, 2, 3, 7));
        assert_ne!(a, ticket_score(&[2u8; 32], 2, -1, 3, 7));
    }

    #[test]
    fn founded_holding_has_the_kit_and_base_production() {
        let h = founded_holding(1_000_000, 3, 7_000).unwrap();
        assert_eq!(h.order, 1);
        assert_eq!(h.production, arms::base_production(Tier::Hamlet, 7_000));
        assert_eq!(h.production[Resource::Ore as usize], 7_000);
        let stock = h.stock_at(1_000_000);
        assert_eq!(stock, catalog::starter_kit());
    }
}

// No account dispatch or cryptographic setup: focused shared-escrow arithmetic.
#[cfg(all(test, feature = "wide-world-experimental"))]
mod wide_capture_guard_tests {
    use super::*;
    use frontier_abi::world_index::conquest as wc;

    #[test]
    fn legacy_ticket_rent_excludes_only_wide_owned_reservations() {
        for ticket in 0..=3u8 {
            for legacy in [0, C2::SLOTS_RESERVED_2, C2::SLOTS_RESERVED_3] {
                for wide in [0, 2, 3] {
                    if wide != 0 && legacy & C2::reserved_bit(wide) != 0 {
                        continue;
                    }
                    let slots =
                        ticket | legacy | C2::reserved_bit(wide) | wc::wide_reserved_bit(wide);
                    let want = 1_280 * (1 + legacy.count_ones() as u64);
                    assert_eq!(escrow_need(slots, 1_280), Ok(want));
                }
            }
        }
        let both = C2::SLOTS_RESERVED_2 | C2::SLOTS_RESERVED_3;
        assert_eq!(escrow_need(both, 1_280), Ok(3_840));
        assert_eq!(
            escrow_need(
                both | wc::wide_reserved_bit(2) | wc::wide_reserved_bit(3),
                1_280
            ),
            Ok(1_280)
        );
        assert!(escrow_need(wc::wide_reserved_bit(2), 1_280).is_err());
        assert!(escrow_need(C2::SLOTS_RESERVED_2, u64::MAX).is_err());
        assert_eq!(
            escrow_need(C2::SLOTS_RESERVED_2 | wc::wide_reserved_bit(2), u64::MAX),
            Ok(u64::MAX)
        );
    }
}
