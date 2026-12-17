//! World goal ② research's class-D crank on a devnet world (world4-research-driver; owner r0ze 2026-12-18 01:00 item 5,
//! Q-W4BLD-1 (b): world 4 plays research from the start). Role `research`, feature `playable-lane`, class D. OFF unless
//! a keeper.toml lists it: world 3's keeper A (no `research` in its roles) never reads or sends anything here.
//!
//! **Why.** In a world whose authority started research (0xDB op 1 WideStartResearch, `frontier-operator`'s research
//! step; program `proc/wide_research.rs`) the players' pledges (0xDC op 14 WidePledge, wallet-paid from the page) are the
//! only research writes a player must send. Two effects happen only when someone sends the permissionless cranks:
//!
//! 1. **settle** — 0xDC op 15 WideResearchSettle: a nation whose pledged total has come to reach a cost another
//!    nation's learning has since discounted learns the tech (a pledge that reaches the cost learns at once; this is
//!    the discount case only);
//! 2. **apply** — 0xDC op 16 WideResearchApply: every final village whose two research bytes are not its nation's
//!    knowledge (a new tech, a capture, the first touch after the start that cuts the banked science) gets them. The
//!    page has the same button ("deliver the effects to the village"); this role delivers them every turn for everyone.
//!
//! The local runner's duty (`itest::wide_research`, TEST only) does the same in play-local worlds; this role is its
//! devnet counterpart. Both plan with the ONE pure planner [`crate::widelane::research::plan`].
//!
//! **What.** Once a bell (and again [`SCAN_SLOTS`] later while a planned step has not landed, and every
//! [`NOT_STARTED_SCAN_SLOTS`] while research has not started): read the world's research
//! record and the six nations' (seven fixed addresses); when the world record is absent (research not started, every
//! world but one whose authority started it) nothing else is read and nothing planned. Otherwise read every village
//! (below), plan, and `ensure` each step under its own key ([`key_settle`], [`key_apply`]). At most
//! `research_per_bell` steps a bell (rotating start, as the local runner).
//!
//! **Which villages** (no program-account scan exists on `ChainPort`):
//! - every legacy village the feed index knows (`LandIndex::holdings`: SETTLE fresh/displace and the Free City
//!   capture — rim villages, outposts; `LandIndex::homes_placed`: HOME_PLACED, the first homes PlaceHome places);
//! - every wide village of the wide provinces this keeper knows (`LandIndex::wide_provinces`, the provinces of every
//!   landed tile claim `LandIndex::territory_provinces` and, when the `wide-resolve` role runs, its claimed provinces):
//!   each province's sites whose state is a holding, read at the wide holding's canonical address;
//! - every wide village won by a claim: the known Citizens' wide ticket records (settled) name its (coord, site).
//!
//! Each candidate is read and must be this Season's final village with an owner (the planner's own check).
//!
//! **Refusals.** The engine's refusal hold and group breaker apply as to every class-D write. Expected: an apply the
//! page sent first (`AlreadyDone`), a settle another keeper sent first.
//!
//! **Who pays.** keeper A's class-D pool: the fees only (no account is created by settle or apply). No player pays
//! anything here.
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use fclient::abi::{status, Class};
use fclient::ports::{Account, ChainPort, PortResult};
use frontier_abi::v2::layout::player::holding as H2;
use frontier_abi::world_index::holding::{self as wh, WideHolding};
use frontier_abi::world_index::land::{self as wl};
use frontier_abi::world_index::research::{
    self as wre, NationResearch, ResearchWorld, VillageResearch,
};
use frontier_abi::world_index::ticket::{self as wt, TicketStatus, WideTicket};
use frontier_abi::world_index::wide_ix::WideIx;
use frontier_abi::world_index::WideCoord;
use serde_json::{json, Value};
use solana_address::Address;

use crate::engine::{BuildCtx, Engine, Outcome, WriteSpec};
use crate::landindex::LandIndex;
use crate::widelane::research::{self as kr, Step, View, Village};
use crate::Tick;

/// Slots between two scans inside one bell, while a planned step has not landed.
pub const SCAN_SLOTS: u64 = 75;
/// Slots between two reads of the research records while research has not started (the authority's start may land
/// at any moment of a bell: the role notices it within about a minute, not at the next bell). One read of 7 accounts.
pub const NOT_STARTED_SCAN_SLOTS: u64 = 150;
/// CU limits. Measured on the world-4 devnet `.so` 316a560d (LiteSVM `world4_research.rs`): WideResearchSettle 8,103,
/// WideResearchApply 15,136. The limits leave room for a fortified village's keep registration (the province).
pub const CU_SETTLE: u32 = 40_000;
pub const CU_APPLY: u32 = 80_000;
/// Landed / refused keys kept for the status (the newest).
pub const KEEP: usize = 64;

fn adr(k: [u8; 32]) -> Address {
    Address::new_from_array(k)
}

/// The write key of a settle of `tech` by `faction` at `bell`.
pub fn key_settle(faction: u8, tech: u8, bell: u32) -> String {
    format!("res-settle:{faction}:{tech}:{bell}")
}

/// The write key of an apply to `holding` at `bell`.
pub fn key_apply(holding: &Address, bell: u32) -> String {
    format!("res-apply:{holding}:{bell}")
}

/// The write key of a step planned at `bell`.
pub fn key_of(s: &Step, bell: u32) -> String {
    match s {
        Step::Settle { faction, tech } => key_settle(*faction, *tech, bell),
        Step::Apply { holding, .. } => key_apply(holding, bell),
    }
}

/// Whether a write key is this role's.
pub fn is_key(k: &str) -> bool {
    k.starts_with("res-")
}

/// The kind of a step (status counters, the engine's duty kind).
pub fn kind_of(s: &Step) -> &'static str {
    match s {
        Step::Settle { .. } => "research-settle",
        Step::Apply { .. } => "research-apply",
    }
}

fn kind_of_key(k: &str) -> &'static str {
    if k.starts_with("res-settle:") {
        "research-settle"
    } else {
        "research-apply"
    }
}

/// Rotates and caps a bell's steps as the local runner does (the start moves each bell, so the last are not
/// starved). Pure.
pub fn cap_steps(mut steps: Vec<Step>, bell: u32, per_bell: usize) -> Vec<Step> {
    let per_bell = per_bell.max(1);
    if steps.len() > per_bell {
        let k = (bell as usize).wrapping_mul(per_bell) % steps.len();
        steps.rotate_left(k);
        steps.truncate(per_bell);
    }
    steps
}

/// A village of this Season as the planner sees it, from its account bytes (`None`: not a final village of this Season
/// with an owner). A first home (the deployed Holding head, magic `PSF1HOLD`) or a wide village (magic `PSFXWHL1`, its
/// trailer checked whole by `WideHolding::read`) — the program's WideResearchApply takes both. The same reading as the
/// local runner's (`itest::wide_research` scan). Pure.
pub fn village_of(a: &fclient::addr::Addresses, address: Address, d: &[u8]) -> Option<Village> {
    let ctx = crate::widelane::ctx(a);
    let magic = H2::MAGIC;
    let wide_magic = wh::wide_holding::MAGIC;
    if d.len() < H2::SIZE || !(d[..8] == magic || d[..8] == wide_magic) {
        return None;
    }
    let wide = WideHolding::read(d)
        .ok()
        .filter(|w| w.season_id == a.season_id);
    let legacy_ok = d[..8] == magic
        && u64::from_le_bytes(d[8..16].try_into().unwrap_or_default()) == a.season_id;
    if !(wide.is_some() || legacy_ok) || d[H2::STATE] != H2::STATE_FINAL {
        return None;
    }
    let owner: [u8; 32] = d[H2::OWNER_CITIZEN..H2::OWNER_CITIZEN + 32]
        .try_into()
        .unwrap_or([0; 32]);
    if owner == [0; 32] || d[H2::FACTION] >= wre::NATIONS {
        return None;
    }
    // (fortification, Q-ERA-E2-1 (a): the village's own Province, where Apply registers it on the keep)
    let province = match &wide {
        Some(w) => wl::province_address(&ctx, w.coord),
        None => ctx.province(
            i16::from_le_bytes([d[H2::P], d[H2::P + 1]]) as i32,
            i16::from_le_bytes([d[H2::Q], d[H2::Q + 1]]) as i32,
        ),
    };
    Some(Village {
        address,
        owner,
        faction: d[H2::FACTION],
        mask: VillageResearch::from_le([d[H2::RSV_1258], d[H2::RSV_1258 + 1]]),
        province: Some(adr(province)),
    })
}

/// The sites of a wide province (its account bytes) with a village on them (the site index the wide holding's address
/// is keyed by). Pure.
pub fn village_sites_of(pd: &[u8]) -> Vec<u8> {
    use frontier_abi::v2::layout::province::{province as PV, site as SM};
    let n = pd.get(PV::SITE_COUNT).map_or(0, |n| (*n as usize).min(12));
    (0..n)
        .filter(|&j| pd.get(PV::site(j) + SM::STATE) == Some(&SM::STATE_HOLDING))
        .map(|j| j as u8)
        .collect()
}

async fn read_all<P: ChainPort>(port: &P, keys: &[Address]) -> PortResult<Vec<Option<Account>>> {
    let mut got = Vec::with_capacity(keys.len());
    for chunk in keys.chunks(100) {
        got.extend(port.accounts(chunk, 0).await?);
    }
    Ok(got)
}

#[derive(Default)]
pub struct ResearchDuty {
    last_bell: Option<u32>,
    last_scan: Option<u64>,
    /// Whether the last scan planned a step that has not landed yet (a rescan inside the bell is useful only then).
    pending: bool,
    /// The keys that LANDED in the current bell (the engine forgets a landed key; a rescan must not send it again
    /// before the chain read shows it — as the territory role, verify-pr221). Cleared on a new bell.
    landed_now: BTreeSet<String>,
    /// What the last scan saw (status).
    pub started: bool,
    pub rule: Option<u8>,
    pub era: u8,
    pub start_bell: Option<u32>,
    pub paused: bool,
    pub villages: usize,
    pub wide_provinces: usize,
    /// Steps planned (ensured), landed and refused, by kind.
    pub planned: BTreeMap<&'static str, u64>,
    pub landed: BTreeMap<&'static str, u64>,
    pub refused_n: BTreeMap<&'static str, u64>,
    /// The newest landed keys `(key, slot)` and refusals `(key, why)`.
    pub recent: Vec<(String, u64)>,
    pub refused: Vec<(String, String)>,
    /// The last scan's plan, one line per step (status).
    pub last_plan: Vec<String>,
    /// Scans made (each one read of the seven research records).
    pub scans: u64,
}

impl ResearchDuty {
    pub fn on_outcome(&mut self, key: &str, o: &Outcome) {
        let kind = kind_of_key(key);
        match o {
            Outcome::Landed { slot, .. } => {
                self.landed_now.insert(key.to_string());
                *self.landed.entry(kind).or_default() += 1;
                self.recent.push((key.to_string(), *slot));
                if self.recent.len() > KEEP {
                    self.recent.remove(0);
                }
            }
            Outcome::Failed { err, code, .. } | Outcome::Dead { reason: err, code } => {
                eprintln!("frontier-keeper: research: {key} refused: {err} (code {code:?})");
                *self.refused_n.entry(kind).or_default() += 1;
                self.refused
                    .push((key.to_string(), format!("{err} (code {code:?})")));
                if self.refused.len() > KEEP {
                    self.refused.remove(0);
                }
            }
            Outcome::Unresolved { .. } => {}
        }
    }

    /// The steps whose write did not land yet in this bell.
    pub fn not_landed(&self, steps: Vec<Step>, bell: u32) -> Vec<Step> {
        steps
            .into_iter()
            .filter(|s| !self.landed_now.contains(&key_of(s, bell)))
            .collect()
    }

    pub fn status(&self) -> Value {
        json!({
            "started": self.started,
            "rule": self.rule,
            "era": self.era,
            "start_bell": self.start_bell,
            "paused": self.paused,
            "villages": self.villages,
            "wide_provinces": self.wide_provinces,
            "scans": self.scans,
            "planned": self.planned,
            "landed": self.landed,
            "refused_count": self.refused_n,
            "recent": self.recent.iter().rev().take(8).map(|(k, s)| json!({"key": k, "slot": s})).collect::<Vec<_>>(),
            "refused": self.refused.iter().rev().take(16).map(|(k, s)| json!({"key": k, "why": s})).collect::<Vec<_>>(),
            "last_plan": self.last_plan,
        })
    }

    /// The research records (module doc); `None` when research never started in this world.
    async fn records<P: ChainPort>(
        t: &Tick<'_>,
        port: &P,
    ) -> PortResult<Option<(ResearchWorld, Vec<Option<NationResearch>>)>> {
        let program = t.addrs.program;
        let c = crate::widelane::ctx(t.addrs);
        let sid = t.addrs.season_id;
        let mut keys = vec![adr(wre::world_address(&c))];
        keys.extend((0..wre::NATIONS).map(|f| adr(wre::nation_address(&c, f))));
        let got = port.accounts(&keys, 0).await?;
        let Some(w) = got
            .first()
            .and_then(|a| a.as_ref())
            .filter(|a| a.owner == program)
            .and_then(|a| ResearchWorld::read(&a.data).ok())
            .filter(|w| w.season_id == sid)
        else {
            return Ok(None);
        };
        let nations = (0..wre::NATIONS)
            .map(|f| {
                got.get(1 + f as usize)
                    .and_then(|a| a.as_ref())
                    .filter(|a| a.owner == program)
                    .and_then(|a| NationResearch::read(&a.data).ok())
                    .filter(|n| n.season_id == sid && n.faction == f)
            })
            .collect();
        Ok(Some((w, nations)))
    }

    /// The villages (module doc).
    async fn villages<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        index: &LandIndex,
        wide_provinces: &BTreeSet<(i64, i64)>,
    ) -> PortResult<Vec<Village>> {
        let program = t.addrs.program;
        let c = crate::widelane::ctx(t.addrs);
        let mut keys: Vec<Address> = index
            .holdings
            .iter()
            .chain(index.homes_placed.iter())
            .map(|&(p, q, s)| t.addrs.holding(p as i32, q as i32, s))
            .collect();
        // (the known wide provinces: the caller's set — the feed's PSW1 provinces and the `wide-resolve` role's — and the
        //  provinces of every landed tile claim; a territory world's village stands on its owner's tile)
        let mut provinces = wide_provinces.clone();
        provinces.extend(index.territory_provinces.iter().copied());
        let coords: Vec<WideCoord> = provinces
            .iter()
            .filter_map(|&(p, q)| WideCoord::checked(p, q).ok())
            .collect();
        self.wide_provinces = coords.len();
        let pkeys: Vec<Address> = coords
            .iter()
            .map(|x| adr(wl::province_address(&c, *x)))
            .collect();
        for (x, pa) in coords.iter().zip(read_all(port, &pkeys).await?) {
            let Some(pa) = pa.filter(|a| a.owner == program) else {
                continue;
            };
            keys.extend(
                village_sites_of(&pa.data)
                    .into_iter()
                    .map(|s| adr(wh::holding_address(&c, *x, s))),
            );
        }
        // (every wide village won by a claim, without the `wide-resolve` role: the known Citizens' wide ticket records,
        //  settled — the village at the ticket's (coord, site); the read below checks it is a final village of theirs)
        let citizens: Vec<Address> = index.citizens.keys().copied().collect();
        let tkeys: Vec<Address> = citizens
            .iter()
            .map(|z| adr(wt::ticket_address(&c, &z.to_bytes())))
            .collect();
        for (z, acct) in citizens.iter().zip(read_all(port, &tkeys).await?) {
            if let Some(rec) = acct
                .filter(|a| a.owner == program)
                .and_then(|a| WideTicket::read(&a.data).ok())
                .filter(|r| r.citizen == z.to_bytes() && r.status == TicketStatus::Settled)
            {
                keys.push(adr(wh::holding_address(&c, rec.coord, rec.site)));
            }
        }
        let mut seen = BTreeSet::new();
        keys.retain(|k| seen.insert(*k));
        let mut out = vec![];
        for (k, a) in keys.iter().zip(read_all(port, &keys).await?) {
            if let Some(v) = a
                .filter(|a| a.owner == program)
                .and_then(|a| village_of(t.addrs, *k, &a.data))
            {
                out.push(v);
            }
        }
        Ok(out)
    }

    /// One scan (module doc). `wide_provinces`: the wide provinces this keeper knows (the `wide-resolve` role's set).
    pub async fn plan<P: ChainPort>(
        &mut self,
        t: &Tick<'_>,
        port: &P,
        engine: &mut Engine,
        index: &LandIndex,
        wide_provinces: &BTreeSet<(i64, i64)>,
    ) -> PortResult<()> {
        if !t.cfg.has_role("research") || t.season.effective_status(t.now) != status::RUNNING {
            return Ok(());
        }
        let Some(bell) = t.clock.bell_at(t.now) else {
            return Ok(());
        };
        let fresh_bell = self.last_bell != Some(bell);
        let since = |n: u64| self.last_scan.is_none_or(|s| t.slot >= s.saturating_add(n));
        let rescan =
            (self.pending && since(SCAN_SLOTS)) || (!self.started && since(NOT_STARTED_SCAN_SLOTS));
        if !fresh_bell && !rescan {
            return Ok(());
        }
        if fresh_bell {
            self.landed_now.clear();
        }
        self.last_bell = Some(bell);
        self.last_scan = Some(t.slot);
        self.scans += 1;
        let Some((w, nations)) = Self::records(t, port).await? else {
            self.started = false;
            self.pending = false;
            self.last_plan.clear();
            return Ok(());
        };
        self.started = true;
        self.rule = Some(w.rule as u8);
        self.era = w.era;
        self.start_bell = Some(w.start_bell);
        self.paused = w.paused;
        // (nothing to apply before the start bell or while paused: the planner says so; skip the village reads)
        let villages = if w.paused || bell < w.start_bell {
            vec![]
        } else {
            self.villages(t, port, index, wide_provinces).await?
        };
        self.villages = villages.len();
        let v = View {
            world: Some(w),
            nations,
            villages,
        };
        let steps = cap_steps(
            self.not_landed(kr::plan(&v, bell), bell),
            bell,
            t.cfg.research_per_bell as usize,
        );
        self.pending = !steps.is_empty();
        self.last_plan = steps.iter().map(|s| format!("{s:?}")).collect();
        for s in steps {
            let k = key_of(&s, bell);
            let cu = match &s {
                Step::Settle { .. } => CU_SETTLE,
                Step::Apply { .. } => CU_APPLY,
            };
            let a = t.addrs.clone();
            let build: crate::engine::Builder = match s.clone() {
                Step::Settle { faction, tech } => {
                    Arc::new(move |c: &BuildCtx| vec![kr::settle(&a, c.payer, faction, tech)])
                }
                Step::Apply {
                    holding,
                    owner,
                    faction,
                    province,
                } => Arc::new(move |c: &BuildCtx| {
                    vec![kr::apply(&a, c.payer, faction, holding, &owner, province)]
                }),
            };
            if engine.ensure(
                WriteSpec {
                    key: k.clone(),
                    kind: kind_of(&s),
                    tag: WideIx::SettleTicket.tag(), // (0xDC: the class tag of ops 15, 16)
                    class: Class::D,
                    bell: Some(bell),
                    region: None,
                    build,
                    deadline_slot: None,
                    not_before_slot: 0,
                    fixed_payer: None,
                },
                t.slot,
            ) {
                engine.set_cu_limit(&k, cu);
                *self.planned.entry(kind_of(&s)).or_default() += 1;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use fclient::addr::Addresses;
    use fclient::ports::Signature;
    use frontier_abi::world_index::land::Decision;
    use frontier_abi::world_index::WorldId;

    const SEASON: u64 = 4;

    fn addrs() -> Addresses {
        Addresses::new(Address::new_from_array([0x45; 32]), SEASON)
    }

    fn final_village(d: &mut [u8], owner: [u8; 32], faction: u8) {
        d[H2::STATE] = H2::STATE_FINAL;
        d[H2::FACTION] = faction;
        d[H2::OWNER_CITIZEN..H2::OWNER_CITIZEN + 32].copy_from_slice(&owner);
    }

    fn wide_village(season_id: u64, owner: [u8; 32], faction: u8) -> Vec<u8> {
        let h = WideHolding::found(
            WorldId::new([0x77; 32]).unwrap(),
            season_id,
            WideCoord::checked(-129, 129).unwrap(),
            5,
            1,
            2,
            owner,
            &Decision::Decided(()),
        )
        .unwrap();
        let mut d = vec![0u8; wh::wide_holding::SIZE];
        h.write_identity(&mut d).unwrap();
        final_village(&mut d, owner, faction);
        d
    }

    fn first_home(season_id: u64, owner: [u8; 32], faction: u8) -> Vec<u8> {
        let mut d = vec![0u8; H2::SIZE];
        d[..8].copy_from_slice(&H2::MAGIC);
        d[8..16].copy_from_slice(&season_id.to_le_bytes());
        final_village(&mut d, owner, faction);
        d
    }

    #[test]
    fn keys_are_the_roles_own_and_name_the_step() {
        let h = Address::new_from_array([9; 32]);
        let k = key_apply(&h, 7);
        assert!(k.starts_with("res-apply:") && k.ends_with(":7"));
        assert_eq!(key_settle(2, 5, 7), "res-settle:2:5:7");
        assert!(is_key(&k) && is_key(&key_settle(0, 0, 0)));
        assert!(!is_key("terr-settle:x:1") && !crate::territory::is_key(&k));
        assert!(!crate::wideresolve::is_key(&k));
        assert_eq!(kind_of_key(&k), "research-apply");
        assert_eq!(kind_of_key(&key_settle(1, 1, 1)), "research-settle");
    }

    /// The same reading as the local runner's scan (itest wide_research): final villages of this season with an owner,
    /// first homes and wide villages; another season's, a pending one and one without an owner are not villages.
    #[test]
    fn a_village_is_a_final_owned_village_of_this_season() {
        let a = addrs();
        let k = Address::new_from_array([1; 32]);
        let v = village_of(&a, k, &first_home(SEASON, [0xc1; 32], 2)).expect("first home");
        assert_eq!((v.address, v.owner, v.faction), (k, [0xc1; 32], 2));
        assert_eq!(v.mask, VillageResearch(0));
        let ctx = crate::widelane::ctx(&a);
        assert_eq!(v.province, Some(adr(ctx.province(0, 0))));
        let w = village_of(&a, k, &wide_village(SEASON, [0xc2; 32], 3)).expect("wide village");
        assert_eq!(w.faction, 3);
        assert_eq!(
            w.province,
            Some(adr(wl::province_address(
                &ctx,
                WideCoord::checked(-129, 129).unwrap()
            )))
        );
        assert!(village_of(&a, k, &wide_village(SEASON + 1, [0xc1; 32], 2)).is_none());
        assert!(village_of(&a, k, &first_home(SEASON + 1, [0xc1; 32], 2)).is_none());
        let mut p = wide_village(SEASON, [0xc2; 32], 3);
        p[H2::STATE] = H2::STATE_FINAL.wrapping_add(1);
        assert!(village_of(&a, k, &p).is_none());
        assert!(village_of(&a, k, &first_home(SEASON, [0; 32], 2)).is_none());
        assert!(village_of(&a, k, &first_home(SEASON, [1; 32], 6)).is_none());
        assert!(village_of(&a, k, &[0u8; 64]).is_none());
    }

    #[test]
    fn a_wide_provinces_village_sites_are_its_holding_sites() {
        use frontier_abi::v2::layout::province::{province as PV, site as SM};
        let mut pd = vec![0u8; PV::site(12) + 64];
        pd[PV::SITE_COUNT] = 4;
        pd[PV::site(1) + SM::STATE] = SM::STATE_HOLDING;
        pd[PV::site(3) + SM::STATE] = SM::STATE_HOLDING;
        assert_eq!(village_sites_of(&pd), vec![1, 3]);
        assert!(village_sites_of(&[]).is_empty());
    }

    #[test]
    fn a_long_plan_is_capped_and_its_start_moves_every_bell() {
        let steps: Vec<Step> = (0..10u8)
            .map(|i| Step::Settle {
                faction: i % 6,
                tech: i,
            })
            .collect();
        let a = cap_steps(steps.clone(), 0, 4);
        let b = cap_steps(steps.clone(), 1, 4);
        assert_eq!((a.len(), b.len()), (4, 4));
        assert_ne!(a, b);
        assert_eq!(cap_steps(steps.clone(), 9, 24), steps);
    }

    /// A landed apply is not sent again by a rescan of the same bell; a refused one is planned again; a new bell
    /// plans it again.
    #[test]
    fn a_landed_apply_is_not_sent_again_in_the_same_bell() {
        let mut d = ResearchDuty::default();
        let h = |b: u8| Address::new_from_array([b; 32]);
        let ap = |b: u8| Step::Apply {
            holding: h(b),
            owner: [b; 32],
            faction: 1,
            province: None,
        };
        let steps = vec![ap(1), ap(2)];
        assert_eq!(d.not_landed(steps.clone(), 7), steps);
        d.on_outcome(
            &key_apply(&h(1), 7),
            &Outcome::Landed {
                sig: Signature::default(),
                payer: h(3),
                slot: 9,
                first_slot: 8,
                versions: 1,
                already_done: false,
            },
        );
        d.on_outcome(
            &key_apply(&h(2), 7),
            &Outcome::Dead {
                reason: "x".into(),
                code: None,
            },
        );
        assert_eq!(d.not_landed(steps.clone(), 7), steps[1..].to_vec());
        assert_eq!(d.not_landed(steps.clone(), 8), steps);
        assert_eq!(d.landed.get("research-apply"), Some(&1));
        assert_eq!(d.refused_n.get("research-apply"), Some(&1));
    }

    /// The roles of a committed devnet profile's keeper A (`services.keeperA.roles`).
    fn profile_roles(json: &str) -> Vec<String> {
        let v: serde_json::Value = serde_json::from_str(json).unwrap();
        v["services"]["keeperA"]["roles"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| r.as_str().unwrap().to_string())
            .collect()
    }

    /// A port holding a started world (V2) with six nations and one first home of nation 2, mask 0 (never touched).
    fn chain(program: Address, a: &Addresses, home: (i16, i16, u8)) -> crate::testkit::FakePort {
        use crate::testkit::{acct, FakePort};
        use frontier_abi::world_index::research::ResearchRule;
        let port = FakePort::default();
        let c = crate::widelane::ctx(a);
        let wid = WorldId::new([0x77; 32]).unwrap();
        let mut wd = vec![0u8; wre::research_world::SIZE];
        ResearchWorld::new(SEASON, ResearchRule::V2, wid, 0, 0, [9; 32])
            .write(&mut wd)
            .unwrap();
        port.put(adr(wre::world_address(&c)), acct(program, wd));
        for f in 0..wre::NATIONS {
            let mut nd = vec![0u8; wre::nation_research::SIZE];
            NationResearch::new(SEASON, ResearchRule::V2, f, wid, [9; 32])
                .write(&mut nd)
                .unwrap();
            port.put(adr(wre::nation_address(&c, f)), acct(program, nd));
        }
        let mut hd = first_home(SEASON, [0xc1; 32], 2);
        hd[H2::P..H2::P + 2].copy_from_slice(&home.0.to_le_bytes());
        hd[H2::Q..H2::Q + 2].copy_from_slice(&home.1.to_le_bytes());
        port.put(
            a.holding(home.0 as i32, home.1 as i32, home.2),
            acct(program, hd),
        );
        port
    }

    async fn one_scan(
        roles: Vec<String>,
        port: &crate::testkit::FakePort,
        a: &Addresses,
        home: (i16, i16, u8),
    ) -> (ResearchDuty, Vec<String>) {
        use crate::engine::{Engine, EngineParams};
        use crate::testkit::{self, FakeDrand};
        use fclient::budgets::Budgets;
        use fclient::clock::SeasonClock;
        let drand = FakeDrand::new();
        let info = drand.key.info();
        let g = info.genesis_time + 3_000;
        let mut season = testkit::season_v2(g, 1_000, &info);
        season.h.season_id = SEASON;
        let mut cfg =
            crate::config::KeeperConfig::new(a.program, SEASON, Address::new_from_array([2; 32]));
        cfg.roles = roles;
        let mut index = LandIndex::default();
        index.holdings.insert(home);
        let mut engine = Engine::new(Budgets::placeholder(), EngineParams::default());
        let t = Tick {
            slot: 5_000,
            now: g + 6_000,
            season: &season,
            clock: SeasonClock::from_season(&season),
            addrs: a,
            cfg: &cfg,
        };
        let mut d = ResearchDuty::default();
        d.plan(&t, port, &mut engine, &index, &BTreeSet::new())
            .await
            .unwrap();
        (
            d,
            engine
                .pending_keys()
                .into_iter()
                .map(|k| k.to_string())
                .collect(),
        )
    }

    /// world4-research-driver: world 3's keeper A (the committed world-3 profile's roles: no `research`) neither reads
    /// nor sends anything for research, even on a chain whose research has started; world 4's (its committed profile's
    /// roles) reads the seven research records and the known villages, and plans the Apply of the untouched first home.
    #[tokio::test]
    async fn world_3s_keeper_never_reads_research_and_world_4s_applies() {
        let program = Address::new_from_array([0x45; 32]);
        let a = Addresses::new(program, SEASON);
        let home = (2, -1, 0);
        let w3 = profile_roles(include_str!(
            "../../../../scripts/devnet/devnet-new-world-profile.json"
        ));
        let w4 = profile_roles(include_str!(
            "../../../../scripts/devnet/devnet-world4-profile.json"
        ));
        assert!(
            !w3.iter().any(|r| r == "research"),
            "world 3 never runs research"
        );
        assert!(
            w4.iter().any(|r| r == "research"),
            "world 4's keeper A runs research"
        );
        // world 3: no read at all, nothing planned, the status untouched
        let port = chain(program, &a, home);
        let (d, keys) = one_scan(w3, &port, &a, home).await;
        assert!(port.take_calls().is_empty(), "world 3: no account read");
        assert!(keys.is_empty() && d.scans == 0 && !d.started);
        // world 4: the records, then the village; the Apply of the untouched home (its first touch)
        let (d, keys) = one_scan(w4.clone(), &port, &a, home).await;
        let calls = port.take_calls();
        assert_eq!(
            calls[0].len(),
            1 + wre::NATIONS as usize,
            "the seven research records first"
        );
        assert!(
            calls.iter().flatten().any(|k| *k == a.holding(2, -1, 0)),
            "the known first home"
        );
        assert!(d.started && d.scans == 1 && d.villages == 1);
        assert_eq!(keys, vec![key_apply(&a.holding(2, -1, 0), 10)], "{keys:?}");
        // world 4 before anyone started research: one read of the seven records, nothing else, nothing planned
        let empty = crate::testkit::FakePort::default();
        let (d, keys) = one_scan(w4, &empty, &a, home).await;
        let calls = empty.take_calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].len(), 1 + wre::NATIONS as usize);
        assert!(keys.is_empty() && !d.started);
    }

    /// Before research starts the role reads the seven records again every NOT_STARTED_SCAN_SLOTS inside a bell (the
    /// start lands at any moment); once started with nothing pending, only at the next bell.
    #[tokio::test]
    async fn before_the_start_it_looks_again_within_the_bell() {
        use crate::engine::{Engine, EngineParams};
        use crate::testkit::{self, FakeDrand};
        use fclient::budgets::Budgets;
        use fclient::clock::SeasonClock;
        let program = Address::new_from_array([0x45; 32]);
        let a = Addresses::new(program, SEASON);
        let drand = FakeDrand::new();
        let info = drand.key.info();
        let g = info.genesis_time + 3_000;
        let mut season = testkit::season_v2(g, 1_000, &info);
        season.h.season_id = SEASON;
        let mut cfg =
            crate::config::KeeperConfig::new(program, SEASON, Address::new_from_array([2; 32]));
        cfg.roles = vec!["research".into()];
        let index = LandIndex::default();
        let mut engine = Engine::new(Budgets::placeholder(), EngineParams::default());
        let mut d = ResearchDuty::default();
        let empty = crate::testkit::FakePort::default();
        let scan = |slot: u64| Tick {
            slot,
            now: g + 6_000,
            season: &season,
            clock: SeasonClock::from_season(&season),
            addrs: &a,
            cfg: &cfg,
        };
        for (slot, want) in [(1_000, 1), (1_100, 1), (1_150, 2), (1_200, 2), (1_300, 3)] {
            d.plan(&scan(slot), &empty, &mut engine, &index, &BTreeSet::new())
                .await
                .unwrap();
            assert_eq!(d.scans, want, "slot {slot}");
        }
        // started, nothing to do: no rescan inside the bell
        let port = chain(program, &a, (2, -1, 0));
        let mut d = ResearchDuty::default();
        d.plan(&scan(1_000), &port, &mut engine, &index, &BTreeSet::new())
            .await
            .unwrap();
        assert!(d.started && !d.pending);
        d.plan(&scan(2_000), &port, &mut engine, &index, &BTreeSet::new())
            .await
            .unwrap();
        assert_eq!(d.scans, 1);
    }
}
