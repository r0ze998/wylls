//! **Research: world-first technology** (world goal ②, design record
//! `docs/design/win-conditions/01-proposal.ja.md` §4.2 / §5, plan
//! `02-research-plan.ja.md`; owner r0ze 2026-11-25 08:56 JST: every
//! Q-RS-1 … Q-RS-10 recommendation). Pure, integer only: the program, the
//! verifier, the page's mirror and the AI call the same numbers.
//!
//! | decision | here |
//! |---|---|
//! | §5.2 the twelve techs, eras, prerequisites, base costs | [`TECHS`] |
//! | Q-RS-1 (a) all four era-1 techs; "+5 %" speed = −5 % time; roads built last | [`ResearchParams::roads_travel_bps`] |
//! | Q-RI-1 (a) (owner 2026-11-25 12:04) roads learnable now and its effect live: −5 % march and caravan time through the existing speed knob | [`speed_bps`], [`march_secs`] |
//! | Q-VR232-1 (a) (owner 2026-11-25 12:04) a same-bell tie only at the undiscounted price | `frontier_abi::world_index::research::ResearchWorld::others_discounting` |
//! | Q-RS-2 (a) production multipliers in (farming +10 % food) | [`food_rate`] (the holding kernel's `net_rate`) |
//! | Q-RS-3 (b) only science made after the research start counts | [`VillageResearch::REBASED`], [`rebased_science`] |
//! | Q-RS-4 (a) no headcount factor (factor 1) | [`HeadcountRule::None`] |
//! | Q-RS-5 (a) catch-up discount from the count at each pledge | [`cost`] over the live count |
//! | Q-RS-6 (a) era 1 first; eras 2–3 later | [`ResearchParams::open_eras`] = 1 in V1 (eras 2–3 learnable only under a later rule byte) |
//! | Q-RS-7 (a) costs 300 / 800 / 2,000 for the local slice | [`ResearchParams::era_cost`] |
//! | Q-RS-10 (d) points = Σ pledged ÷ 10 per citizen | [`points`] |
//! | Q-ERA-1 (c) (owner 2026-12-05 12:35) world 4 eras 2/3: costs 300 / 8,000 / 20,000, every era open | [`RESEARCH_V2`] |
//! | Q-ERA-2 (b) a nation is world first for at most 2 techs per era; the first passes to the next nation | [`ResearchParams::first_cap_per_era`] |
//! | Q-ERA-3 (b) "science path complete" = the first nation to know 3 era-3 techs (title + chronicle, no prize/win effect) | [`ResearchParams::path_techs`], [`path_complete`] |
//! | Q-ERA-4 (b) world 4 starts V1; a later one-way V1 → V2 switch | [`ResearchRule::switch_allowed`] |
//!
//! A later change of any number is a new [`ResearchRule`] byte, never a
//! reinterpretation of a stored one (the territory pattern).

use super::holding::{Resource, Tier, RESOURCES};
use crate::fixed::{Bps, Milli, BPS_ONE, MILLI};

/// Kernel version (not bound by the ruleset hash: research is selected per
/// world by its record's rule byte, as territory is).
pub const RESEARCH_VERSION: u16 = 1;
/// Number of techs (12; the stored masks are 16 bits).
pub const TECH_COUNT: usize = 12;
/// Eras.
pub const ERAS: u8 = 3;
/// "No bell".
pub const NO_BELL: u32 = u32::MAX;

/// The techs (design 01 §5.2). Ids are stored; never renumber.
pub mod tech {
    pub const AGRICULTURE: u8 = 0;
    pub const MASONRY: u8 = 1;
    pub const BRONZE: u8 = 2;
    pub const ROADS: u8 = 3;
    pub const WRITING: u8 = 4;
    pub const WALLCRAFT: u8 = 5;
    pub const IRON: u8 = 6;
    pub const CARTOGRAPHY: u8 = 7;
    pub const CURRENCY: u8 = 8;
    pub const FORTIFICATION: u8 = 9;
    pub const NAVIGATION: u8 = 10;
    pub const ADMINISTRATION: u8 = 11;
}

/// One tech of the table.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Tech {
    pub id: u8,
    /// 1–3.
    pub era: u8,
    /// Techs the nation must know first (bit mask).
    pub prereq: u16,
    /// English key (page, judge, AI).
    pub key: &'static str,
}

const fn b(t: u8) -> u16 {
    1 << t
}

/// The table of design 01 §5.2 (prerequisites as there; base cost by era).
pub const TECHS: [Tech; TECH_COUNT] = [
    Tech {
        id: tech::AGRICULTURE,
        era: 1,
        prereq: 0,
        key: "agriculture",
    },
    Tech {
        id: tech::MASONRY,
        era: 1,
        prereq: 0,
        key: "masonry",
    },
    Tech {
        id: tech::BRONZE,
        era: 1,
        prereq: 0,
        key: "bronze",
    },
    Tech {
        id: tech::ROADS,
        era: 1,
        prereq: 0,
        key: "roads",
    },
    Tech {
        id: tech::WRITING,
        era: 2,
        prereq: b(tech::AGRICULTURE),
        key: "writing",
    },
    Tech {
        id: tech::WALLCRAFT,
        era: 2,
        prereq: b(tech::MASONRY),
        key: "wallcraft",
    },
    Tech {
        id: tech::IRON,
        era: 2,
        prereq: b(tech::BRONZE),
        key: "iron",
    },
    Tech {
        id: tech::CARTOGRAPHY,
        era: 2,
        prereq: b(tech::ROADS),
        key: "cartography",
    },
    Tech {
        id: tech::CURRENCY,
        era: 3,
        prereq: b(tech::WRITING),
        key: "currency",
    },
    Tech {
        id: tech::FORTIFICATION,
        era: 3,
        prereq: b(tech::WALLCRAFT) | b(tech::IRON),
        key: "fortification",
    },
    Tech {
        id: tech::NAVIGATION,
        era: 3,
        prereq: b(tech::CARTOGRAPHY),
        key: "navigation",
    },
    Tech {
        id: tech::ADMINISTRATION,
        era: 3,
        prereq: b(tech::WRITING),
        key: "administration",
    },
];

/// How the cost scales with the nation's size (design 01 §5.3).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HeadcountRule {
    /// Q-RS-4 (a): factor 1 (no per-nation active count exists on chain).
    None,
}

/// One rule's numbers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ResearchParams {
    /// Base cost per era (whole science), index era − 1.
    pub era_cost: [u32; ERAS as usize],
    /// Catch-up discount per other nation that knows the tech (bps).
    pub discount_bps_per_nation: Bps,
    /// The discount counts at most this many nations.
    pub discount_max_nations: u32,
    pub headcount: HeadcountRule,
    /// A nation that learns this many techs of the world's era advances the
    /// world to the next era.
    pub techs_to_advance: u8,
    /// Techs of eras above this are refused (`EraClosed`) whatever the
    /// world's era (Q-RS-6 (a): era 1 first).
    pub open_eras: u8,
    /// Q-RS-3 (b): a village's banked science is cut, once, to what it made
    /// since the research start.
    pub pledge_after_start_only: bool,
    /// Effects (bps): agriculture food production up, masonry build time
    /// down, bronze training ore down, roads travel time down.
    pub agriculture_food_bps: Bps,
    pub masonry_build_bps: Bps,
    pub bronze_ore_bps: Bps,
    pub roads_travel_bps: Bps,
    /// Iron (Q-ERA-5 (a), Q-ERA-I1 (b), owner 2026-12-05 12:58): +5 % damage
    /// dealt, attack and defence — an army leaving, or a host standing at, a
    /// village whose techs in effect include iron. Inert under V1 (iron is an
    /// era-2 tech, never learnable there).
    pub iron_dealt_bps: Bps,
    /// Era-2/3 effects (design note ERA-2-3-DESIGN §4.2, owner Q-RS-2 (a),
    /// Q-RS-9 (2); era23-effects). Inert under V1 like iron (era-2/3 techs
    /// are never learnable there): writing science production up, currency
    /// gold production up (production multipliers, as agriculture),
    /// administration the village store cap up (every store, by tier; the
    /// Vault untouched), navigation the settler (village founding) cost down.
    pub writing_science_bps: Bps,
    pub currency_gold_bps: Bps,
    pub administration_store_bps: Bps,
    pub navigation_settler_bps: Bps,
    /// Wallcraft (Q-RS-9 (2) "siege bells +10 %"; owner Q-ERA-E-1 (a),
    /// 2026-12-05 16:25): a siege declared on a village whose techs in effect
    /// include wallcraft needs its bells × (1 + this), rounded **up**
    /// (36 → 40, 60 → 66). Inert under V1 like iron.
    pub wallcraft_siege_bps: Bps,
    /// Fortification (Q-RS-9 (2) "keep-take bells +10 %"; owner Q-ERA-E-2
    /// (b) and Q-ERA-E2-1 (a), 2026-12-05 19:11): a keep whose holder has a
    /// village in the keep's province knowing fortification (registered on
    /// the keep) is taken only after its bells × (1 + this), rounded up
    /// (36 → 40, 72 → 80). Inert under V1 like iron.
    pub fortification_keep_bps: Bps,
    /// Contribution points: one per this much science pledged (Q-RS-10 (d)).
    pub science_per_point: u32,
    /// Q-ERA-2 (b): a nation is (one of) the world's first for at most this
    /// many techs of one era; a learn past it is not a world first and the
    /// first stays open for the next nation. 0 = no cap (V1).
    pub first_cap_per_era: u8,
    /// Q-ERA-3 (b): the first nation(s) to know this many techs of era
    /// [`ResearchParams::path_era`] complete the science path (a title and a
    /// chronicle line; no prize, no win). 0 = no such event (V1).
    pub path_techs: u8,
    pub path_era: u8,
}

/// The research rule a world plays (its `ResearchWorld` record's rule byte).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum ResearchRule {
    /// The 2026-11-25 08:56 decisions (every Q-RS recommendation).
    V1 = 1,
    /// World 4's eras 2/3 (owner 2026-12-05 12:35: every Q-ERA
    /// recommendation): reached only by the one-way switch from V1.
    V2 = 2,
    /// Host tests only: V1 with every era open (eras 2–3 learnable, no
    /// effects). Refused by the program's StartResearch.
    TestAllEras = 255,
}

impl ResearchRule {
    pub const fn from_byte(b: u8) -> Option<ResearchRule> {
        match b {
            1 => Some(ResearchRule::V1),
            2 => Some(ResearchRule::V2),
            255 => Some(ResearchRule::TestAllEras),
            _ => None,
        }
    }
    pub const fn to_byte(self) -> u8 {
        self as u8
    }
    pub const fn params(self) -> &'static ResearchParams {
        match self {
            ResearchRule::V1 => &RESEARCH_V1,
            ResearchRule::V2 => &RESEARCH_V2,
            ResearchRule::TestAllEras => &RESEARCH_TEST_ALL_ERAS,
        }
    }
    /// Q-ERA-4 (b): the only rule change a live world takes is V1 → V2
    /// (one way; never back, never to the host-test rule).
    pub const fn switch_allowed(from: ResearchRule, to: ResearchRule) -> bool {
        matches!((from, to), (ResearchRule::V1, ResearchRule::V2))
    }
}

/// V1 (owner 2026-11-25 08:56: all recommendations).
pub const RESEARCH_V1: ResearchParams = ResearchParams {
    era_cost: [300, 800, 2_000],
    discount_bps_per_nation: 2_000,
    discount_max_nations: 3,
    headcount: HeadcountRule::None,
    techs_to_advance: 3,
    open_eras: 1,
    pledge_after_start_only: true,
    agriculture_food_bps: 1_000,
    masonry_build_bps: 1_000,
    bronze_ore_bps: 1_000,
    roads_travel_bps: 500,
    iron_dealt_bps: 500,
    writing_science_bps: 1_000,
    currency_gold_bps: 1_000,
    administration_store_bps: 1_000,
    navigation_settler_bps: 1_000,
    wallcraft_siege_bps: 1_000,
    fortification_keep_bps: 1_000,
    science_per_point: 10,
    first_cap_per_era: 0,
    path_techs: 0,
    path_era: 3,
};

/// V2 (owner 2026-12-05 12:35, Q-ERA-1 (c), Q-ERA-2 (b), Q-ERA-3 (b)):
/// era 1 as V1, eras 2/3 at 8,000 / 20,000, every era open, at most two
/// world firsts per nation per era, the science path at three era-3 techs.
/// The era-1 effects keep V1's numbers. Era-2/3 effects in force: iron
/// (era23-impl), writing, currency, administration, navigation
/// (era23-effects), wallcraft (era23-effects-2, Q-ERA-E-1 (a)),
/// cartography (page only, Q-ERA-E-3 (a): `web/frontier/map/survey.mjs`)
/// and fortification (Q-ERA-E-2 (b), Q-ERA-E2-1 (a): the village is
/// registered on its province's keep by WideResearchApply, the take re-checks
/// the registration against the site mirror: `conquest_model::keep_take_bells`).
pub const RESEARCH_V2: ResearchParams = ResearchParams {
    era_cost: [300, 8_000, 20_000],
    open_eras: 3,
    first_cap_per_era: 2,
    path_techs: 3,
    path_era: 3,
    ..RESEARCH_V1
};

const RESEARCH_TEST_ALL_ERAS: ResearchParams = ResearchParams {
    open_eras: 3,
    ..RESEARCH_V1
};

/// The tech of an id.
pub const fn tech_of(t: u8) -> Option<&'static Tech> {
    if (t as usize) < TECH_COUNT {
        Some(&TECHS[t as usize])
    } else {
        None
    }
}

/// Number of nations in a mask.
pub const fn nations_in(mask: u8) -> u32 {
    mask.count_ones()
}

/// The cost of tech `t` for a nation when `others` other nations know it:
/// `base × headcount × (1 − d × min(max, others))`, rounded up (a discount
/// never rounds a cost to below what the formula gives). `None` for an
/// unknown tech.
pub const fn cost(p: &ResearchParams, t: u8, others: u32) -> Option<u32> {
    let Some(tc) = tech_of(t) else {
        return None;
    };
    let base = p.era_cost[(tc.era - 1) as usize] as u64;
    let k = if others < p.discount_max_nations {
        others
    } else {
        p.discount_max_nations
    };
    let off = p.discount_bps_per_nation as u64 * k as u64;
    let keep = (BPS_ONE as u64).saturating_sub(off);
    let c = (base * keep).div_ceil(BPS_ONE as u64);
    Some(c as u32)
}

/// Why a pledge (or a settle) is refused. Each maps to an existing program
/// code (`proc::wide_research`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ResearchRefusal {
    /// Before the start bell, or paused.
    NotStarted,
    UnknownTech,
    /// The tech's era is above the world's era or above the rule's open eras.
    EraClosed,
    /// A prerequisite is not known by the nation.
    Prereq,
    /// The nation already knows it.
    Known,
    /// Amount 0.
    Zero,
    /// The village has less science than the amount.
    Insufficient,
    /// Settle: the total is still below the cost.
    NotDue,
    Overflow,
}

/// A nation's research state the judge needs (the record's view).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct NationView {
    pub known: u16,
    pub pledged: [u32; 16],
}

/// What one accepted pledge does.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PledgeOk {
    /// Taken from the village (≤ the amount asked: never past the cost).
    pub accepted: u32,
    /// The nation's total for the tech after.
    pub total: u32,
    /// The cost at this pledge.
    pub cost: u32,
    /// The nation learns the tech with this pledge.
    pub learns: bool,
}

/// Checks a tech is pledgeable for a nation (world era, open eras,
/// prerequisites, not known).
pub const fn pledgeable(
    p: &ResearchParams,
    t: u8,
    world_era: u8,
    known: u16,
) -> Result<&'static Tech, ResearchRefusal> {
    let Some(tc) = tech_of(t) else {
        return Err(ResearchRefusal::UnknownTech);
    };
    if tc.era > world_era || tc.era > p.open_eras {
        return Err(ResearchRefusal::EraClosed);
    }
    if known & tc.prereq != tc.prereq {
        return Err(ResearchRefusal::Prereq);
    }
    if known & (1 << t) != 0 {
        return Err(ResearchRefusal::Known);
    }
    Ok(tc)
}

/// Judges a pledge of `amount` (whole science; the village has `balance`).
/// The accepted part never exceeds the rest of the cost (the rest stays in
/// the village, plan §3.3 step 4); a total already at or over the cost (a
/// discount since) learns with the smallest pledge (1).
pub fn judge_pledge(
    p: &ResearchParams,
    t: u8,
    world_era: u8,
    nation: &NationView,
    others: u32,
    amount: u32,
    balance: u64,
) -> Result<PledgeOk, ResearchRefusal> {
    pledgeable(p, t, world_era, nation.known)?;
    if amount == 0 {
        return Err(ResearchRefusal::Zero);
    }
    let c = cost(p, t, others).ok_or(ResearchRefusal::UnknownTech)?;
    let had = nation.pledged[t as usize];
    let rest = c.saturating_sub(had);
    // a total already ≥ cost (a discount since): one science learns it
    let accepted = amount.min(rest.max(1));
    if (accepted as u64) > balance {
        return Err(ResearchRefusal::Insufficient);
    }
    let total = had.checked_add(accepted).ok_or(ResearchRefusal::Overflow)?;
    Ok(PledgeOk {
        accepted,
        total,
        cost: c,
        learns: total >= c,
    })
}

/// Settle (anyone): a nation whose total already reaches the (now
/// discounted) cost learns the tech without a pledge.
pub fn judge_settle(
    p: &ResearchParams,
    t: u8,
    world_era: u8,
    nation: &NationView,
    others: u32,
) -> Result<u32, ResearchRefusal> {
    pledgeable(p, t, world_era, nation.known)?;
    let c = cost(p, t, others).ok_or(ResearchRefusal::UnknownTech)?;
    if nation.pledged[t as usize] < c {
        return Err(ResearchRefusal::NotDue);
    }
    Ok(c)
}

/// The world's era after a nation that now knows `known` learned a tech of
/// era `learned_era`: one step up when the nation knows `techs_to_advance`
/// techs of the world's era (never past 3, never back).
pub const fn era_after(p: &ResearchParams, world_era: u8, known: u16) -> u8 {
    if world_era >= ERAS {
        return world_era;
    }
    let mut n = 0u8;
    let mut i = 0;
    while i < TECH_COUNT {
        if TECHS[i].era == world_era && known & (1 << i) != 0 {
            n += 1;
        }
        i += 1;
    }
    if n >= p.techs_to_advance {
        world_era + 1
    } else {
        world_era
    }
}

/// Q-ERA-3 (b): whether a nation that knows `known` has completed the
/// science path (knows `path_techs` techs of `path_era`). Never under a
/// rule without the event (`path_techs` 0).
pub const fn path_complete(p: &ResearchParams, known: u16) -> bool {
    if p.path_techs == 0 {
        return false;
    }
    let mut n = 0u8;
    let mut i = 0;
    while i < TECH_COUNT {
        if TECHS[i].era == p.path_era && known & (1 << i) != 0 {
            n += 1;
        }
        i += 1;
    }
    n >= p.path_techs
}

// ------------------------------------------------------------ the village mask

/// The two bytes a village (Holding `RSV_1258`) carries: the techs applied
/// to it (bits 0–11), the nation they belong to (bits 12–14: faction + 1;
/// 0 = none) and the Q-RS-3 (b) "banked science cut" flag (bit 15).
///
/// The techs count only while the village's faction is the stored one: a
/// captured village (its faction rewritten by the capture) plays without
/// them until the next apply (Q-RS-10 (a)) — no capture path writes these
/// bytes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct VillageResearch(pub u16);

impl VillageResearch {
    pub const TECH_MASK: u16 = 0x0FFF;
    pub const FACTION_SHIFT: u32 = 12;
    pub const REBASED: u16 = 0x8000;

    pub const fn new(techs: u16, faction: u8, rebased: bool) -> VillageResearch {
        let f = if faction < 6 {
            (faction as u16 + 1) & 7
        } else {
            0
        };
        VillageResearch(
            (techs & Self::TECH_MASK)
                | (f << Self::FACTION_SHIFT)
                | if rebased { Self::REBASED } else { 0 },
        )
    }
    pub const fn from_le(b: [u8; 2]) -> VillageResearch {
        VillageResearch(u16::from_le_bytes(b))
    }
    pub const fn to_le(self) -> [u8; 2] {
        self.0.to_le_bytes()
    }
    pub const fn techs(self) -> u16 {
        self.0 & Self::TECH_MASK
    }
    /// The stored nation (`None` when no tech was ever applied).
    pub const fn faction(self) -> Option<u8> {
        let f = (self.0 >> Self::FACTION_SHIFT) & 7;
        if f == 0 || f > 6 {
            None
        } else {
            Some(f as u8 - 1)
        }
    }
    pub const fn rebased(self) -> bool {
        self.0 & Self::REBASED != 0
    }
    /// The techs in effect for a village of `faction` now.
    pub const fn effective(self, faction: u8) -> u16 {
        match self.faction() {
            Some(f) if f == faction => self.techs(),
            _ => 0,
        }
    }
}

const fn has(techs: u16, t: u8) -> bool {
    techs & (1 << t) != 0
}

const fn scale_down(x: i64, bps: Bps) -> i64 {
    // x × (1 − bps), rounded down (a cost or a time never rounds up)
    x * (BPS_ONE - bps) as i64 / BPS_ONE as i64
}

/// Food production with agriculture (+10 %, rounded down); any other
/// resource unchanged. `prod` is the gross production (milli/h).
pub const fn food_rate(p: &ResearchParams, techs: u16, r: usize, prod: i64) -> i64 {
    if r == Resource::Food as usize && has(techs, tech::AGRICULTURE) {
        prod + prod * p.agriculture_food_bps as i64 / BPS_ONE as i64
    } else {
        prod
    }
}

/// Gross production (milli/h) of resource `r` with the production
/// multipliers in effect (rounded down, each on the gross production):
/// agriculture food +10 %, writing science +10 %, currency gold +10 %
/// (Q-RS-2 (a); design note §4.2). Any other resource unchanged.
pub const fn prod_rate(p: &ResearchParams, techs: u16, r: usize, prod: i64) -> i64 {
    // one test for every village without a production tech (every S1
    // holding, every V1 village but agriculture's): the hot settle path
    const PROD: u16 = (1 << tech::AGRICULTURE) | (1 << tech::WRITING) | (1 << tech::CURRENCY);
    if techs & PROD == 0 {
        return prod;
    }
    let bps = if r == Resource::Food as usize && has(techs, tech::AGRICULTURE) {
        p.agriculture_food_bps
    } else if r == Resource::Science as usize && has(techs, tech::WRITING) {
        p.writing_science_bps
    } else if r == Resource::Gold as usize && has(techs, tech::CURRENCY) {
        p.currency_gold_bps
    } else {
        return prod;
    };
    prod + prod * bps as i64 / BPS_ONE as i64
}

/// Administration (design note §4.2: village store cap +10 % per tier; the
/// Vault untouched): the store cap (milli, every resource) of a village of
/// `tier` whose techs in effect are `techs`. Without administration exactly
/// `Tier::storage_cap` (2,000 / 6,000 / 15,000 / 40,000 units; with it
/// 2,200 / 6,600 / 16,500 / 44,000, exact).
pub const fn store_cap(p: &ResearchParams, techs: u16, tier: Tier) -> Milli {
    let cap = tier.storage_cap();
    if has(techs, tech::ADMINISTRATION) {
        cap + cap * p.administration_store_bps as i64 / BPS_ONE as i64
    } else {
        cap
    }
}

/// Navigation (Q-RS-9 (2): village founding cost −10 %): the settler base
/// cost (whole units, `catalog::SETTLER_COST`) for a village founded from an
/// anchor whose techs in effect are `techs`: each item × 0.9, rounded down
/// (800/800/400/200 → 720/720/360/180); the duplicate scaling of the n-th
/// village applies on top, as without navigation.
pub const fn settler_base(p: &ResearchParams, techs: u16, base: i64) -> i64 {
    if has(techs, tech::NAVIGATION) {
        scale_down(base, p.navigation_settler_bps)
    } else {
        base
    }
}

/// Wallcraft (Q-ERA-E-1 (a), owner 2026-12-05 16:25): the bells a siege
/// needs, `bells` (`siege::required_bells`, walls and a doctrine's extra
/// included), × (1 + 10 %) rounded **up** when the besieged village's techs
/// in effect (`techs`, read at the declaration) include wallcraft: 36 → 40,
/// 37 → 41, 60 → 66, 84 → 93 (≤ `siege::VIGIL_WINDOW_MIN_OUTSIDE` 96).
/// Any other techs (a Free City has none): `bells` unchanged.
pub const fn siege_bells(p: &ResearchParams, techs: u16, bells: u32) -> u32 {
    if has(techs, tech::WALLCRAFT) {
        let up = bells as u64 * (BPS_ONE + p.wallcraft_siege_bps) as u64;
        let r = up.div_ceil(BPS_ONE as u64);
        if r > u32::MAX as u64 {
            u32::MAX
        } else {
            r as u32
        }
    } else {
        bells
    }
}

/// Fortification (Q-ERA-E-2 (b), Q-ERA-E2-1 (a), owner 2026-12-05): the
/// held bells a keep's take needs, `bells` (the keep's `required`, from
/// `keep_bells` at its opening), × (1 + 10 %) rounded **up** when the keep is
/// `fortified` (its holder's village in the province, knowing fortification,
/// is registered on it and still stands): 36 → 40, 72 → 80, 24 → 27; at
/// most 255 (the record's byte). Not fortified: `bells` unchanged.
pub const fn keep_bells(p: &ResearchParams, fortified: bool, bells: u8) -> u8 {
    if fortified {
        let r =
            (bells as u64 * (BPS_ONE + p.fortification_keep_bps) as u64).div_ceil(BPS_ONE as u64);
        if r > u8::MAX as u64 {
            u8::MAX
        } else {
            r as u8
        }
    } else {
        bells
    }
}

/// A build item's seconds with masonry (−10 %, rounded down).
pub const fn build_secs(p: &ResearchParams, techs: u16, secs: i64) -> i64 {
    if has(techs, tech::MASONRY) {
        scale_down(secs, p.masonry_build_bps)
    } else {
        secs
    }
}

/// A training cost with bronze: the ore item −10 % (rounded down); arms and
/// every other item unchanged (D-research-slice-plan-8).
pub fn train_cost(p: &ResearchParams, techs: u16, cost: [Milli; RESOURCES]) -> [Milli; RESOURCES] {
    let mut c = cost;
    if has(techs, tech::BRONZE) {
        let o = Resource::Ore as usize;
        c[o] = scale_down(c[o], p.bronze_ore_bps);
    }
    c
}

/// Roads (Q-RI-1 (a), owner 2026-11-25 12:04): the speed knob a march or a
/// caravan already has — the doctrine's `travel_bps` (marches) or
/// `caravan_time_bps` (caravans) — scaled by (1 − 5 %), rounded down, for a
/// host or caravan leaving a village whose techs in effect include roads.
/// Any other village: the knob unchanged. The effect is read from the
/// origin village's `RSV_1258` mask when the time is computed (a march's
/// Reveal, a caravan's Send), gated by the departing host's nation
/// ([`VillageResearch::effective`]).
pub const fn speed_bps(p: &ResearchParams, techs: u16, bps: Bps) -> Bps {
    if has(techs, tech::ROADS) {
        (bps as u64 * (BPS_ONE - p.roads_travel_bps) as u64 / BPS_ONE as u64) as Bps
    } else {
        bps
    }
}

/// A march's travel seconds over `raw` path seconds: the doctrine's
/// `travel_secs` with its `travel_bps` through [`speed_bps`]
/// (`raw × bps / 10,000`, rounded down; exactly `Doctrine::travel_secs`
/// without roads).
pub const fn march_secs(p: &ResearchParams, techs: u16, travel_bps: Bps, raw: u64) -> u64 {
    raw * speed_bps(p, techs, travel_bps) as u64 / BPS_ONE as u64
}

/// Iron (Q-ERA-I1 (b), owner 2026-12-05 12:58): a fighter's `dealt_bps`
/// (the doctrine's, by posture) × (1 + 5 %), rounded down, when the techs in
/// effect for it include iron — the village it leaves (attack) or stands at
/// (defence). Any other techs: the doctrine's number unchanged.
///
/// Q-FFD-1 (a) (owner 2026-12-06 08:04): the result never goes past the clash
/// kernel's [`COMBAT_MAX_BPS`](super::doctrine::bounds::COMBAT_MAX_BPS)
/// (11,500) — above it `check_fighter` answers `BadMultiplier` and the whole
/// clash is refused (C Ember Assault 11,025 → 11,576; A Wardens Brace 11,000
/// → 11,550 both cap at 11,500).
pub const fn dealt_bps(p: &ResearchParams, techs: u16, bps: Bps) -> Bps {
    use super::doctrine::bounds::COMBAT_MAX_BPS;
    if has(techs, tech::IRON) {
        let with = (bps as u64 * (BPS_ONE + p.iron_dealt_bps) as u64 / BPS_ONE as u64) as Bps;
        if with > COMBAT_MAX_BPS {
            COMBAT_MAX_BPS
        } else {
            with
        }
    } else {
        bps
    }
}

/// Iron, defence (Q-ERA-I1 (b)): the techs in effect for a host of nation
/// `faction` standing at a village whose faction byte is `village_faction`
/// and whose mask is `mask` — the village's own techs when it is that
/// nation's village, else none (one rule for the program, the keeper and the
/// verifier).
pub const fn defending_techs(mask: VillageResearch, village_faction: u8, faction: u8) -> u16 {
    if village_faction != faction {
        0
    } else {
        mask.effective(village_faction)
    }
}

/// Q-RS-3 (b): the science (milli) a village may keep at its first touch
/// after the start: what it made since the start at its current net rate
/// (milli/h), never more than it holds.
pub const fn rebased_science(stock: Milli, net_rate: i64, start_ts: i64, now: i64) -> Milli {
    if now <= start_ts || net_rate <= 0 {
        return 0;
    }
    let made = (net_rate as i128 * (now - start_ts) as i128 / 3_600) as i64;
    if made < stock {
        if made < 0 {
            0
        } else {
            made
        }
    } else {
        stock
    }
}

/// Contribution points of a citizen's total pledge to one tech (Q-RS-10 (d):
/// summed per citizen, then ÷ 10, rounded down).
pub const fn points(p: &ResearchParams, total: u64) -> u64 {
    total / p.science_per_point as u64
}

/// Whole science of a milli stock.
pub const fn whole(m: Milli) -> u64 {
    if m <= 0 {
        0
    } else {
        (m / MILLI) as u64
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const P: &ResearchParams = &RESEARCH_V1;

    fn nv(known: u16) -> NationView {
        NationView {
            known,
            pledged: [0; 16],
        }
    }

    #[test]
    fn costs_and_catch_up() {
        assert_eq!(cost(P, tech::AGRICULTURE, 0), Some(300));
        assert_eq!(cost(P, tech::AGRICULTURE, 1), Some(240));
        assert_eq!(cost(P, tech::AGRICULTURE, 2), Some(180));
        assert_eq!(cost(P, tech::AGRICULTURE, 3), Some(120));
        assert_eq!(cost(P, tech::AGRICULTURE, 5), Some(120)); // max −60 %
        assert_eq!(cost(P, tech::WRITING, 0), Some(800));
        assert_eq!(cost(P, tech::CURRENCY, 3), Some(800)); // plan §5.5
        assert_eq!(cost(P, 12, 0), None);
    }

    #[test]
    fn table_matches_design_01() {
        for (i, t) in TECHS.iter().enumerate() {
            assert_eq!(t.id as usize, i);
            assert_eq!(t.era, 1 + (i / 4) as u8);
        }
        assert_eq!(TECHS[tech::FORTIFICATION as usize].prereq, 0b110_0000);
        assert_eq!(
            TECHS[tech::ADMINISTRATION as usize].prereq,
            1 << tech::WRITING
        );
    }

    #[test]
    fn pledge_rules() {
        let v = nv(0);
        assert_eq!(
            judge_pledge(P, tech::WRITING, 2, &v, 0, 10, 100),
            Err(ResearchRefusal::EraClosed)
        );
        assert_eq!(
            judge_pledge(P, tech::AGRICULTURE, 1, &v, 0, 0, 100),
            Err(ResearchRefusal::Zero)
        );
        assert_eq!(
            judge_pledge(P, tech::AGRICULTURE, 1, &v, 0, 101, 100),
            Err(ResearchRefusal::Insufficient)
        );
        let ok = judge_pledge(P, tech::AGRICULTURE, 1, &v, 0, 120, 500).unwrap();
        assert_eq!(
            (ok.accepted, ok.total, ok.cost, ok.learns),
            (120, 120, 300, false)
        );
        // never past the cost: the rest stays in the village
        let mut v2 = v;
        v2.pledged[0] = 250;
        let ok = judge_pledge(P, tech::AGRICULTURE, 1, &v2, 0, 120, 500).unwrap();
        assert_eq!((ok.accepted, ok.total, ok.learns), (50, 300, true));
        // known
        assert_eq!(
            judge_pledge(P, tech::AGRICULTURE, 1, &nv(1), 0, 1, 5),
            Err(ResearchRefusal::Known)
        );
        // catch-up after pledging: total 250 ≥ cost 240 → one science learns
        let ok = judge_pledge(P, tech::AGRICULTURE, 1, &v2, 1, 120, 500).unwrap();
        assert_eq!((ok.accepted, ok.learns), (1, true));
        assert_eq!(judge_settle(P, tech::AGRICULTURE, 1, &v2, 1), Ok(240));
        assert_eq!(
            judge_settle(P, tech::AGRICULTURE, 1, &v2, 0),
            Err(ResearchRefusal::NotDue)
        );
    }

    #[test]
    fn prerequisites_and_open_eras() {
        let all = ResearchRule::TestAllEras.params();
        assert_eq!(
            judge_pledge(all, tech::WRITING, 2, &nv(0), 0, 1, 9),
            Err(ResearchRefusal::Prereq)
        );
        assert!(judge_pledge(all, tech::WRITING, 2, &nv(1), 0, 1, 9).is_ok());
        assert_eq!(
            judge_pledge(
                all,
                tech::FORTIFICATION,
                3,
                &nv(1 << tech::WALLCRAFT),
                0,
                1,
                9
            ),
            Err(ResearchRefusal::Prereq)
        );
        // V1: era 2 closed even when the world reached it
        assert_eq!(
            judge_pledge(P, tech::WRITING, 2, &nv(1), 0, 1, 9),
            Err(ResearchRefusal::EraClosed)
        );
    }

    #[test]
    fn era_advances_at_three_of_the_era() {
        assert_eq!(era_after(P, 1, 0b0011), 1);
        assert_eq!(era_after(P, 1, 0b0111), 2);
        assert_eq!(era_after(P, 1, 0b1011), 2);
        assert_eq!(era_after(P, 2, 0b1111), 2); // era 2 techs count in era 2
        assert_eq!(era_after(P, 2, 0b0111_0000), 3);
        assert_eq!(era_after(P, 3, 0xFFF), 3);
    }

    #[test]
    fn village_mask() {
        let m = VillageResearch::new(0b0101, 2, true);
        assert_eq!(m.techs(), 0b0101);
        assert_eq!(m.faction(), Some(2));
        assert!(m.rebased());
        assert_eq!(m.effective(2), 0b0101);
        assert_eq!(m.effective(3), 0); // captured: until the next apply
        assert_eq!(VillageResearch::from_le(m.to_le()), m);
        assert_eq!(VillageResearch(0).faction(), None);
        assert_eq!(VillageResearch(0).effective(0), 0);
        assert_eq!(VillageResearch::new(0, 9, false).faction(), None);
    }

    #[test]
    fn effects() {
        let ag = 1 << tech::AGRICULTURE;
        assert_eq!(food_rate(P, ag, Resource::Food as usize, 40_000), 44_000);
        assert_eq!(food_rate(P, ag, Resource::Wood as usize, 40_000), 40_000);
        assert_eq!(food_rate(P, 0, Resource::Food as usize, 40_000), 40_000);
        assert_eq!(build_secs(P, 1 << tech::MASONRY, 5_400), 4_860);
        assert_eq!(build_secs(P, 0, 5_400), 5_400);
        let mut c = [0; RESOURCES];
        c[Resource::Ore as usize] = 20_000;
        c[Resource::Food as usize] = 100_000;
        let t = train_cost(P, 1 << tech::BRONZE, c);
        assert_eq!(t[Resource::Ore as usize], 18_000);
        assert_eq!(t[Resource::Food as usize], 100_000);
        assert_eq!(train_cost(P, 0, c), c);
        // roads (Q-RI-1 (a)): the speed knob × 0.95, rounded down
        let rd = 1 << tech::ROADS;
        assert_eq!(speed_bps(P, rd, BPS_ONE), 9_500);
        assert_eq!(speed_bps(P, rd, 7_500), 7_125);
        assert_eq!(speed_bps(P, rd, 8_000), 7_600);
        assert_eq!(speed_bps(P, 0, 7_500), 7_500);
        assert_eq!(speed_bps(P, 0b0111, BPS_ONE), BPS_ONE);
        assert_eq!(march_secs(P, rd, BPS_ONE, 6_000), 5_700);
        assert_eq!(march_secs(P, rd, 7_500, 6_001), 4_275);
        assert_eq!(march_secs(P, 0, BPS_ONE, 6_001), 6_001);
        for d in super::super::doctrine::DOCTRINES_V3.iter() {
            for raw in [0u64, 1, 599, 6_000, 86_399] {
                assert_eq!(march_secs(P, 0, d.travel_bps, raw), d.travel_secs(raw));
                assert!(march_secs(P, rd, d.travel_bps, raw) <= d.travel_secs(raw));
            }
        }
    }

    /// Iron (Q-ERA-I1 (b)): +5 % dealt, rounded down, only with iron; every
    /// doctrine's every posture stays within a u16 (the stored field).
    #[test]
    fn iron_adds_five_percent_dealt() {
        let fe = 1 << tech::IRON;
        assert_eq!(dealt_bps(P, fe, BPS_ONE), 10_500);
        assert_eq!(dealt_bps(P, fe, 9_999), 10_498);
        // Q-FFD-1 (a): capped at COMBAT_MAX_BPS
        assert_eq!(dealt_bps(P, fe, 12_000), 11_500);
        assert_eq!(dealt_bps(P, fe, 10_952), 11_499);
        assert_eq!(dealt_bps(P, fe, 10_954), 11_500);
        assert_eq!(dealt_bps(P, 0, 12_000), 12_000);
        assert_eq!(dealt_bps(P, 0x0FFF & !fe, 12_000), 12_000);
        assert_eq!(ResearchRule::V2.params().iron_dealt_bps, 500);
        use super::super::doctrine::DOCTRINES_V3;
        use super::super::stance::{Posture, Stance};
        for d in DOCTRINES_V3.iter() {
            for st in [Stance::Hold, Stance::Assault, Stance::Flank, Stance::Brace] {
                for arrival in [false, true] {
                    let base = d.dealt_bps(Posture::Stance(st), arrival);
                    let with = dealt_bps(P, fe, base);
                    assert!(with >= base && with <= u16::MAX as Bps, "{base} → {with}");
                }
            }
        }
    }

    /// era23-effects (design note §4.2): writing science +10 %, currency gold
    /// +10 % (production multipliers like agriculture, rounded down, each only
    /// on its own resource); administration store cap +10 % per tier (exact);
    /// navigation settler base −10 % (800/800/400/200 → 720/720/360/180).
    #[test]
    fn fortification_keep_bells_round_up() {
        // Q-ERA-E-2 (b), Q-ERA-E2-1 (a): ×1.1 rounded UP, only when fortified
        for p in [&RESEARCH_V1, &RESEARCH_V2] {
            assert_eq!(keep_bells(p, true, 36), 40);
            assert_eq!(keep_bells(p, true, 72), 80);
            assert_eq!(keep_bells(p, true, 24), 27);
            assert_eq!(keep_bells(p, true, 30), 33);
            assert_eq!(keep_bells(p, true, 1), 2);
            assert_eq!(keep_bells(p, true, 255), 255);
            assert_eq!(keep_bells(p, true, 240), 255);
            assert_eq!(keep_bells(p, false, 36), 36);
            assert_eq!(keep_bells(p, false, 72), 72);
        }
    }

    #[test]
    fn wallcraft_siege_bells_round_up() {
        // Q-ERA-E-1 (a), owner 2026-12-05 16:25: ×1.1 rounded UP, from the
        // besieged village's techs in effect; nothing else changes it
        use crate::frontier::siege::{
            required_bells, MAX_REQUIRED_BELLS, VIGIL_WINDOW_MIN_OUTSIDE,
        };
        let wc = 1u16 << tech::WALLCRAFT;
        for p in [&RESEARCH_V1, &RESEARCH_V2] {
            assert_eq!(siege_bells(p, wc, 36), 40);
            assert_eq!(siege_bells(p, wc, 37), 41);
            assert_eq!(siege_bells(p, wc, 60), 66);
            assert_eq!(siege_bells(p, wc, 50), 55);
            assert_eq!(siege_bells(p, wc, required_bells(0, 0)), 40);
            assert_eq!(siege_bells(p, wc, required_bells(1_200, 0)), 66);
            assert_eq!(siege_bells(p, wc, u32::MAX), u32::MAX);
            // every other tech (and none) leaves the bells alone
            assert_eq!(siege_bells(p, 0x0FFF & !wc, 36), 36);
            assert_eq!(siege_bells(p, 0, 60), 60);
        }
        // the largest siege with wallcraft still fits the vigil window bound
        let max = siege_bells(&RESEARCH_V2, wc, MAX_REQUIRED_BELLS);
        assert_eq!(max, 93);
        assert!(max <= VIGIL_WINDOW_MIN_OUTSIDE);
    }

    #[test]
    fn writing_currency_administration_navigation() {
        let (wr, cu, ad, nv) = (
            1u16 << tech::WRITING,
            1u16 << tech::CURRENCY,
            1u16 << tech::ADMINISTRATION,
            1u16 << tech::NAVIGATION,
        );
        let (food, sci, gold) = (
            Resource::Food as usize,
            Resource::Science as usize,
            Resource::Gold as usize,
        );
        // a Hamlet's science 5/h → 5.5/h (milli)
        assert_eq!(prod_rate(P, wr, sci, 5_000), 5_500);
        assert_eq!(prod_rate(P, wr, sci, 5_009), 5_509);
        assert_eq!(prod_rate(P, cu, gold, 2_000), 2_200);
        assert_eq!(prod_rate(P, cu, gold, 1_999), 2_198);
        // only its own resource; nothing else moves
        assert_eq!(prod_rate(P, wr, gold, 2_000), 2_000);
        assert_eq!(prod_rate(P, cu, sci, 5_000), 5_000);
        assert_eq!(prod_rate(P, wr | cu, food, 40_000), 40_000);
        for r in 0..RESOURCES {
            if r != sci && r != gold && r != food {
                assert_eq!(prod_rate(P, 0x0FFF, r, 12_345), 12_345, "resource {r}");
            }
        }
        // agriculture still +10 % food, prod_rate = food_rate for food
        let ag = 1u16 << tech::AGRICULTURE;
        assert_eq!(
            prod_rate(P, ag, food, 40_000),
            food_rate(P, ag, food, 40_000)
        );
        assert_eq!(prod_rate(P, 0x0FFF, sci, 5_000), 5_500);
        assert_eq!(prod_rate(P, 0x0FFF, gold, 5_000), 5_500);
        // administration
        for (t, units) in [
            (Tier::Hamlet, 2_200),
            (Tier::Town, 6_600),
            (Tier::City, 16_500),
            (Tier::Stronghold, 44_000),
        ] {
            assert_eq!(store_cap(P, ad, t), units * MILLI);
            assert_eq!(store_cap(P, 0x0FFF & !ad, t), t.storage_cap());
        }
        // navigation
        let base = super::super::catalog::SETTLER_COST;
        let with: [i64; RESOURCES] = core::array::from_fn(|r| settler_base(P, nv, base[r]));
        assert_eq!(with, [720, 720, 360, 0, 0, 180, 0, 0]);
        let without: [i64; RESOURCES] =
            core::array::from_fn(|r| settler_base(P, 0x0FFF & !nv, base[r]));
        assert_eq!(without, base);
        // V2 carries the same numbers (inert in V1: era-2/3 techs are never learnable there)
        let v2 = ResearchRule::V2.params();
        assert_eq!(
            (
                v2.writing_science_bps,
                v2.currency_gold_bps,
                v2.administration_store_bps,
                v2.navigation_settler_bps
            ),
            (1_000, 1_000, 1_000, 1_000)
        );
    }

    /// Q-FFD-1 (a): iron never pushes a fighter past the clash kernel's
    /// `COMBAT_MAX_BPS` (C Ember Assault and A Wardens Brace would be
    /// 11,576 / 11,550 → `BadMultiplier`); every other doctrine × posture keeps
    /// the full +5 %.
    #[test]
    fn iron_is_capped_at_the_clash_multiplier_bound() {
        use super::super::doctrine::bounds::COMBAT_MAX_BPS;
        use super::super::doctrine::DOCTRINES_V3;
        use super::super::stance::{Posture, Stance};
        let fe = 1 << tech::IRON;
        // the two over-cap cases
        assert_eq!(dealt_bps(P, fe, 11_025), COMBAT_MAX_BPS);
        assert_eq!(dealt_bps(P, fe, 11_000), COMBAT_MAX_BPS);
        // a normal case: the full +5 %
        assert_eq!(dealt_bps(P, fe, 10_500), 11_025);
        let mut capped = 0;
        for d in DOCTRINES_V3.iter() {
            for st in [Stance::Hold, Stance::Assault, Stance::Flank, Stance::Brace] {
                for arrival in [false, true] {
                    let base = d.dealt_bps(Posture::Stance(st), arrival);
                    let with = dealt_bps(P, fe, base);
                    assert!(
                        (BPS_ONE..=COMBAT_MAX_BPS).contains(&with),
                        "{base} → {with}"
                    );
                    let full = (base as u64 * 10_500 / BPS_ONE as u64) as Bps;
                    if full > COMBAT_MAX_BPS {
                        capped += 1;
                        assert_eq!(with, COMBAT_MAX_BPS);
                    } else {
                        assert_eq!(with, full);
                    }
                }
            }
        }
        assert!(capped > 0, "C Assault / A Brace must hit the cap");
    }

    #[test]
    fn banked_science_is_cut_to_what_was_made_since_start() {
        // 5 science/h = 5,000 milli/h; 2 h since the start → 10,000
        assert_eq!(
            rebased_science(840_000, 5_000, 1_000, 1_000 + 7_200),
            10_000
        );
        assert_eq!(rebased_science(3_000, 5_000, 1_000, 1_000 + 7_200), 3_000);
        assert_eq!(rebased_science(840_000, 5_000, 1_000, 500), 0);
        assert_eq!(rebased_science(840_000, 0, 1_000, 9_000), 0);
    }

    /// Q-ERA-1 (c) / Q-ERA-4 (b): V2's numbers, every era open, and the
    /// one-way switch.
    #[test]
    fn v2_costs_open_eras_and_the_one_way_switch() {
        let v2 = ResearchRule::V2.params();
        assert_eq!(ResearchRule::from_byte(2), Some(ResearchRule::V2));
        assert_eq!(ResearchRule::V2.to_byte(), 2);
        assert_eq!(cost(v2, tech::AGRICULTURE, 0), Some(300));
        assert_eq!(cost(v2, tech::WRITING, 0), Some(8_000));
        assert_eq!(cost(v2, tech::CURRENCY, 0), Some(20_000));
        assert_eq!(cost(v2, tech::CURRENCY, 3), Some(8_000)); // −60 %
        assert_eq!(cost(v2, tech::IRON, 1), Some(6_400));
        // era 2 pledgeable once the world reached it; era 3 not before era 3
        let agri = 1 << tech::AGRICULTURE;
        assert!(judge_pledge(v2, tech::WRITING, 2, &nv(agri), 0, 1, 9).is_ok());
        assert_eq!(
            judge_pledge(
                v2,
                tech::CURRENCY,
                2,
                &nv(agri | 1 << tech::WRITING),
                0,
                1,
                9
            ),
            Err(ResearchRefusal::EraClosed)
        );
        assert!(judge_pledge(
            v2,
            tech::CURRENCY,
            3,
            &nv(agri | 1 << tech::WRITING),
            0,
            1,
            9
        )
        .is_ok());
        // V1 keeps its numbers: era 2 closed, no cap, no science path
        assert_eq!(
            judge_pledge(P, tech::WRITING, 2, &nv(agri), 0, 1, 9),
            Err(ResearchRefusal::EraClosed)
        );
        assert_eq!((P.first_cap_per_era, P.path_techs), (0, 0));
        assert_eq!(
            (v2.first_cap_per_era, v2.path_techs, v2.path_era),
            (2, 3, 3)
        );
        // the era-1 effects are V1's
        assert_eq!(
            (
                v2.agriculture_food_bps,
                v2.masonry_build_bps,
                v2.bronze_ore_bps,
                v2.roads_travel_bps
            ),
            (
                P.agriculture_food_bps,
                P.masonry_build_bps,
                P.bronze_ore_bps,
                P.roads_travel_bps
            )
        );
        // one way only
        use ResearchRule as R;
        assert!(R::switch_allowed(R::V1, R::V2));
        for (a, b) in [
            (R::V2, R::V1),
            (R::V1, R::V1),
            (R::V2, R::V2),
            (R::V1, R::TestAllEras),
            (R::TestAllEras, R::V2),
        ] {
            assert!(!R::switch_allowed(a, b), "{a:?} → {b:?}");
        }
    }

    /// Q-ERA-3 (b): three era-3 techs complete the science path under V2,
    /// never under V1.
    #[test]
    fn science_path_needs_three_era_three_techs() {
        let v2 = ResearchRule::V2.params();
        let e3 = |ts: &[u8]| ts.iter().fold(0u16, |m, t| m | 1 << t);
        assert!(!path_complete(v2, 0x0FF)); // all of eras 1 and 2
        assert!(!path_complete(v2, e3(&[tech::CURRENCY, tech::NAVIGATION])));
        assert!(path_complete(
            v2,
            e3(&[tech::CURRENCY, tech::NAVIGATION, tech::ADMINISTRATION])
        ));
        assert!(path_complete(v2, 0xFFF));
        assert!(!path_complete(P, 0xFFF));
    }

    #[test]
    fn points_sum_then_divide() {
        assert_eq!(points(P, 9 + 9 + 9), 2);
        assert_eq!(points(P, 9), 0);
    }
}
