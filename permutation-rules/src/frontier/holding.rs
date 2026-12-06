//! Holdings and lazy accrual (design §5.1, §3.5, §6.6).
//!
//! Nothing ticks. Every resource of a holding is an [`Accrual`]
//! `(value, rate, cap, t0)`, settled when something touches it, as in
//! Eternum. Settling is **path independent**: settling at t₁ then t₂ gives
//! exactly the value of settling once at t₂ (the sub-unit remainder is
//! carried, and the clamps are monotone), so when a player or keeper lands
//! a transaction never changes a balance. Rate changes happen at their
//! scheduled times (queue completions, dormancy), never at touch time.
//!
//! **Workshops (S1, [`HOLDING_VERSION_V4`]).** A holding that produces arms
//! (`super::arms`) converts ore and wood into them: each arm of production
//! uses `ORE_PER_ARM` ore and `WOOD_PER_ARM` wood. While both inputs last
//! the workshops run at full speed; the moment an input would go below 0
//! (a time fixed by the stores, so path independent like every other rate
//! change) they drop to the share of full speed the scarcer input's own
//! production sustains, and they return to full speed at the next rate
//! change once the input has stock again. A holding without arms
//! production (every M1 and MC holding) settles exactly as before.
//!
//! **Lent workshops (stage 2 proposal, workstream 09).** An owner can take
//! workshop copies out of the holding's own conversion and lend their
//! capacity to others ([`Holding::lend_workshops`]): the holding then runs
//! only `workshops − lent` of them (its arms production less
//! `lent × WORKSHOP_DELTA`, with the inputs that share used), from the
//! owner's action on. The copies stay built, so the copy count the next
//! Build pays for (read from `production`) does not change. The borrowers'
//! conversion uses their own inputs, outside the holding's stores. With
//! nothing lent (every holding before this) the holding settles exactly
//! as before.
//!
//! Numbers marked [design] are placeholders for the M0 host simulator to
//! tune; the kernels do not depend on their values.

/// Version of this kernel, bound into `RULESET_HASH` (`super::KERNEL_VERSIONS`):
/// bump it whenever an honest outcome changes. v2: M1 CL-02 caps (walls, production, upkeep), CL-03 checked duplicate cost.
pub const HOLDING_VERSION: u16 = 2;
/// The conquest rules' version (MC §3.6, §3.8, §3.12, §7): outposts
/// ([`may_found_outpost`]), the capture effects ([`capture_effects`]) and
/// the season's lifecycle timers ([`LifecycleParams`]). Bound into
/// `ruleset_hash_input_v2` only; [`HOLDING_VERSION`] keeps the M1 value
/// (staged ABI, MC §5.1).
pub const HOLDING_VERSION_V3: u16 = 3;
/// The S1 rules' version (`KERNEL_VERSIONS_V3`): v4 adds the workshop
/// conversion (module note). [`HOLDING_VERSION_V3`] keeps the MC value.
pub const HOLDING_VERSION_V4: u16 = 4;

use super::arms::{ARMS, ORE_PER_ARM, WOOD_PER_ARM, WORKSHOP_DELTA};
use crate::economy::upkeep_of_effective;
use crate::fixed::{Bps, Milli, MilliTroops, BPS_ONE, MILLI};
use crate::units::{stats, UnitType};
use borsh::{BorshDeserialize, BorshSerialize};

pub const HOUR: i64 = 3_600;

/// S1 workshop inputs: (store index, units used per arm).
const CONVERSION_INPUTS: [(usize, i64); 2] = [
    (Resource::Ore as usize, ORE_PER_ARM),
    (Resource::Wood as usize, WOOD_PER_ARM),
];
pub const DAY: i64 = 86_400;

/// The eight resources (design §5.1).
#[derive(
    Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, BorshSerialize, BorshDeserialize,
)]
pub enum Resource {
    Food,
    Wood,
    Stone,
    Ore,
    Horses,
    Gold,
    Science,
    Influence,
}

pub const RESOURCES: usize = 8;

impl Resource {
    pub const ALL: [Resource; RESOURCES] = [
        Resource::Food,
        Resource::Wood,
        Resource::Stone,
        Resource::Ore,
        Resource::Horses,
        Resource::Gold,
        Resource::Science,
        Resource::Influence,
    ];
    /// Science and Influence can only be pledged, never traded or moved.
    pub const fn pledge_only(self) -> bool {
        matches!(self, Resource::Science | Resource::Influence)
    }
}

/// Holding tiers (design §5.1).
#[derive(
    Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, BorshSerialize, BorshDeserialize,
)]
pub enum Tier {
    Hamlet,
    Town,
    City,
    Stronghold,
}

impl Tier {
    /// Worked-tile radius: 1, 2, 2, 3.
    pub const fn worked_radius(self) -> u32 {
        match self {
            Tier::Hamlet => 1,
            Tier::Town | Tier::City => 2,
            Tier::Stronghold => 3,
        }
    }
    /// Laurel strength weight of the tier (design §5.4): 1, 1.3, 1.6, 2.0.
    pub const fn weight_bps(self) -> Bps {
        match self {
            Tier::Hamlet => 10_000,
            Tier::Town => 13_000,
            Tier::City => 16_000,
            Tier::Stronghold => 20_000,
        }
    }
    /// Build-queue slots (4 at most) [design].
    pub const fn queue_slots(self) -> usize {
        match self {
            Tier::Hamlet => 2,
            Tier::Town => 3,
            Tier::City | Tier::Stronghold => 4,
        }
    }
    /// Storage cap per resource, milli-units [design].
    pub const fn storage_cap(self) -> Milli {
        match self {
            Tier::Hamlet => 2_000 * MILLI,
            Tier::Town => 6_000 * MILLI,
            Tier::City => 15_000 * MILLI,
            Tier::Stronghold => 40_000 * MILLI,
        }
    }
    pub const fn next(self) -> Option<Tier> {
        match self {
            Tier::Hamlet => Some(Tier::Town),
            Tier::Town => Some(Tier::City),
            Tier::City => Some(Tier::Stronghold),
            Tier::Stronghold => None,
        }
    }
}

/// Holdings per wallet.
pub const MAX_HOLDINGS_PER_WALLET: u8 = 3;
/// Build-queue length.
pub const QUEUE_SLOTS: usize = 4;
/// No owner action for this long → Dormant: production halves, Shield
/// lapses, no laurel emission (design §3.5).
pub const DORMANT_AFTER: i64 = 5 * DAY;
/// A dormant first holding's site is released after this long (§3.4).
pub const RELEASE_AFTER: i64 = 10 * DAY;
/// Production share while dormant.
pub const DORMANT_PRODUCTION_BPS: Bps = 5_000;
/// Shield of a new or re-founded holding (design §6.6) …
pub const SHIELD_SECS: i64 = 48 * HOUR;
/// … and for holdings founded after day 7.
pub const SHIELD_LATE_SECS: i64 = 72 * HOUR;
pub const SHIELD_LATE_FROM_DAY: u32 = 7;

/// Most copies of one building in one holding (CL-03). The simulator's
/// busiest holdings build 12 [sim, 20,000 agents]; 64 leaves 5× headroom
/// and keeps `duplicate_cost` far from overflow for any in-game base.
pub const MAX_DUPLICATES: u32 = 64;

/// Largest wall points a holding can hold (CL-02). The simulator's
/// holdings reach 600 [sim, 20,000 agents]; 2× that. With it a siege needs
/// at most `siege::required_bells(MAX_WALLS, extra)` = 60 + extra bells, so
/// one large Walls item can no longer make a holding immune (first-pass
/// §4.8).
pub const MAX_WALLS: u32 = 1_200;

/// Largest gross production of one resource, milli-units per hour
/// (CL-02): 1,000 units an hour, over 4× the simulator's highest
/// (230 units an hour [sim, 20,000 agents]). `rate × 28 days` stays below
/// 10¹² milli-units, far inside `i64`.
pub const MAX_PRODUCTION_PER_HOUR: i64 = 1_000 * MILLI;

/// Largest upkeep of one resource, milli-units per hour (CL-02): 10⁸
/// units an hour. Troop upkeep is quadratic in troops, so this binds only
/// above ≈ 6 million tier-2 troops on one holding (no economy reaches it;
/// the simulator's highest is 47.3 units an hour); it exists so that
/// every rate and product stays far inside `i64`.
pub const MAX_UPKEEP_PER_HOUR: i64 = 100_000_000 * MILLI;

/// Eternum's quadratic duplicate rule: the n-th copy (n ≥ 1) of a building
/// in one holding costs `base × (1 + 0.5 (n − 1)²)`. Checked (CL-03):
/// `None` for `n > MAX_DUPLICATES` or when the cost does not fit in `u64`.
pub const fn duplicate_cost(base: u64, n: u32) -> Option<u64> {
    if n > MAX_DUPLICATES {
        return None;
    }
    let k = n.saturating_sub(1) as u64;
    // k ≤ 63, so 2 + k² ≤ 3,971: only the product with `base` can overflow.
    match base.checked_mul(2 + k * k) {
        Some(x) => Some(x / 2),
        None => None,
    }
}

/// Shield length of a holding founded on season day `day`.
pub const fn shield_secs(day: u32) -> i64 {
    if day > SHIELD_LATE_FROM_DAY {
        SHIELD_LATE_SECS
    } else {
        SHIELD_SECS
    }
}

/// Troop upkeep of a holding's hosts and garrison in food (and gold) per
/// hour: `economy::upkeep_of_effective` (reused) with troops counted in
/// hundreds, T2 troops ×1.5 [design]. Saturates at `Milli::MAX` for any
/// input (CL-02: no wrap for attacker-shaped entry lists; `set_upkeep`
/// then caps the rate).
pub fn troop_upkeep_per_hour(troops: &[(UnitType, MilliTroops)]) -> Milli {
    const PER: u64 = 100; // troops per upkeep unit
    let eff: u64 = troops
        .iter()
        .filter(|(u, _)| !u.is_civilian())
        .map(|(u, t)| *t as u64 * stats(*u).upkeep_bps as u64 / BPS_ONE as u64)
        .fold(0u64, u64::saturating_add);
    let e = eff / PER;
    // upkeep_of_effective squares e / 1000: keep it inside u64.
    if e / 1000 > 1 << 31 {
        return Milli::MAX;
    }
    i64::try_from(upkeep_of_effective(e))
        .unwrap_or(Milli::MAX)
        .saturating_mul(MILLI)
}

/// One lazily accrued quantity: `value` at `t0`, growing at `rate` per hour
/// up to `cap` (a positive rate never lowers a value already above the cap;
/// a negative rate stops at 0 and reports the shortfall).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub struct Accrual {
    /// Milli-units at `t0`.
    pub value: Milli,
    /// Milli-units per hour (negative: net consumption).
    pub rate: i64,
    pub cap: Milli,
    /// Unix seconds of the last settle.
    pub t0: i64,
    /// Carried remainder of `rate × seconds`, in 0..3600.
    pub frac: i64,
}

impl Accrual {
    pub const fn new(value: Milli, rate: i64, cap: Milli, t0: i64) -> Self {
        Accrual {
            value,
            rate,
            cap,
            t0,
            frac: 0,
        }
    }

    /// Settle to `t` (no-op if `t ≤ t0`). Returns the shortfall: milli-units
    /// a negative rate could not take because the value hit 0.
    pub fn settle(&mut self, t: i64) -> Milli {
        if t <= self.t0 {
            return 0;
        }
        let num = self.frac as i128 + self.rate as i128 * (t - self.t0) as i128;
        let gain = num.div_euclid(HOUR as i128);
        self.frac = num.rem_euclid(HOUR as i128) as i64;
        self.t0 = t;
        let v = self.value as i128 + gain;
        let mut short = 0;
        if self.rate >= 0 {
            if self.value < self.cap {
                self.value = v.min(self.cap as i128) as Milli;
            }
        } else if v < 0 {
            short = (-v).min(i64::MAX as i128) as Milli;
            self.value = 0;
        } else {
            self.value = v as Milli;
        }
        short
    }

    /// The value at `t` without writing.
    pub fn value_at(&self, t: i64) -> Milli {
        let mut a = *self;
        a.settle(t);
        a.value
    }

    /// Settle, then change the rate from `t` on.
    pub fn set_rate(&mut self, t: i64, rate: i64) -> Milli {
        let s = self.settle(t);
        self.rate = rate;
        s
    }

    /// Settle, then add (loot, caravans, refunds: may exceed the cap).
    pub fn add(&mut self, t: i64, amount: Milli) {
        self.settle(t);
        self.value = self.value.saturating_add(amount.max(0));
    }

    /// Settle, then take `amount` if it is there.
    pub fn take(&mut self, t: i64, amount: Milli) -> Result<(), HoldingError> {
        self.settle(t);
        if amount < 0 || self.value < amount {
            return Err(HoldingError::Insufficient);
        }
        self.value -= amount;
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HoldingError {
    Insufficient,
    QueueFull,
    /// Timestamps must not go backwards.
    TimeReversed,
    TopTier,
    /// The effect would take walls, production or upkeep past its cap
    /// (`MAX_WALLS`, `MAX_PRODUCTION_PER_HOUR`, `MAX_UPKEEP_PER_HOUR`),
    /// counting every item already queued (CL-02).
    AboveCap,
}

/// What a finished queue item changes, at its completion time.
#[derive(Clone, Copy, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub enum Effect {
    /// Production of one resource, milli-units per hour.
    Production {
        resource: Resource,
        delta: i64,
    },
    /// Upkeep of one resource, milli-units per hour.
    Upkeep {
        resource: Resource,
        delta: i64,
    },
    /// Next tier: wider worked radius, higher caps, more queue slots.
    TierUp,
    Walls {
        delta: u32,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub struct QueueItem {
    pub done_at: i64,
    pub effect: Effect,
}

/// The rules-side state of a holding (the program stores it zero-copy).
#[derive(Clone, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub struct Holding {
    pub tier: Tier,
    /// 1 for a citizen's first holding (occupied, never taken), 2 or 3.
    pub order: u8,
    pub founded_ts: i64,
    pub founded_day: u32,
    pub last_owner_action: i64,
    pub stores: [Accrual; RESOURCES],
    /// Gross production and upkeep, milli-units per hour (≥ 0 each).
    pub production: [i64; RESOURCES],
    pub upkeep: [i64; RESOURCES],
    /// In completion order.
    pub queue: [Option<QueueItem>; QUEUE_SLOTS],
    /// Committed walls (`walls_at` adds finished items not yet committed).
    pub walls: u32,
    /// `commit_walls` has committed every Walls item finished before this.
    pub walls_committed_before: i64,
    /// Starving seconds are not tracked; the food shortfall is summed here
    /// (milli-units) for the troop-attrition rule.
    pub food_shortfall: Milli,
    /// Workshop copies lent out of the holding's own conversion (module
    /// note): at most the copies built. 0 for every M1 and MC holding.
    pub lent_workshops: u32,
    /// Research (world goal ②): the techs in effect for this holding (the
    /// account's `RSV_1258` mask, gated by its faction; `research::
    /// VillageResearch::effective`). 0 = no research: every rate as before.
    pub research: u16,
}

impl Holding {
    /// A new holding at `now` (a Hamlet, empty stores).
    pub fn found(now: i64, day: u32, order: u8) -> Holding {
        let cap = Tier::Hamlet.storage_cap();
        Holding {
            tier: Tier::Hamlet,
            order,
            founded_ts: now,
            founded_day: day,
            last_owner_action: now,
            stores: [Accrual::new(0, 0, cap, now); RESOURCES],
            production: [0; RESOURCES],
            upkeep: [0; RESOURCES],
            queue: [None; QUEUE_SLOTS],
            walls: 0,
            walls_committed_before: i64::MIN,
            food_shortfall: 0,
            lent_workshops: 0,
            research: 0,
        }
    }

    pub const fn dormant_at(&self) -> i64 {
        self.last_owner_action + DORMANT_AFTER
    }

    pub const fn is_dormant(&self, now: i64) -> bool {
        now >= self.dormant_at()
    }

    /// A dormant first holding's site is released (it becomes a Free City
    /// site; the owner keeps citizenship).
    pub const fn is_released(&self, now: i64) -> bool {
        self.order == 1 && now >= self.last_owner_action + RELEASE_AFTER
    }

    pub const fn shield_until(&self) -> i64 {
        self.founded_ts + shield_secs(self.founded_day)
    }

    /// Shielded (no sieges, its hosts cannot attack) at `now`; dormancy
    /// lapses the Shield.
    pub const fn shielded(&self, now: i64) -> bool {
        now < self.shield_until() && !self.is_dormant(now)
    }

    fn net_rate(&self, r: usize, dormant: bool) -> i64 {
        // Clamped again here (CL-02, second line): a caller that writes the
        // fields directly cannot push a rate out of range.
        let prod = self.production[r].clamp(0, MAX_PRODUCTION_PER_HOUR);
        // research (agriculture): food +10 %; 0 = unchanged
        // (era23-effects: writing science +10 %, currency gold +10 %)
        let prod =
            super::research::prod_rate(&super::research::RESEARCH_V1, self.research, r, prod);
        let p = if dormant {
            prod * DORMANT_PRODUCTION_BPS as i64 / BPS_ONE as i64
        } else {
            prod
        };
        p - self.upkeep[r].clamp(0, MAX_UPKEEP_PER_HOUR)
    }

    fn settle_stores(&mut self, t: i64) {
        for (i, s) in self.stores.iter_mut().enumerate() {
            let short = s.settle(t);
            if i == Resource::Food as usize {
                self.food_shortfall = self.food_shortfall.saturating_add(short);
            }
        }
    }

    fn apply_rates(&mut self, t: i64) {
        let dormant = self.is_dormant(t);
        let full = self.full_rates(dormant);
        // Workshops whose input is (all but) dry run limited from `t`:
        // `dry_after` is 0 exactly when an input at the full rate would go
        // below 0 within the next second.
        let rates = if self.dry_after(&full) == Some(0) {
            self.limited_rates(dormant)
        } else {
            full
        };
        self.set_rates(t, &rates);
    }

    fn set_rates(&mut self, t: i64, rates: &[i64; RESOURCES]) {
        for (s, rate) in self.stores.iter_mut().zip(rates) {
            s.set_rate(t, *rate);
        }
    }

    /// The holding's own arms production (milli per hour) before
    /// dormancy: its workshops' production less the lent copies'.
    fn own_arms(&self) -> i64 {
        let lent = (self.lent_workshops as i64).saturating_mul(WORKSHOP_DELTA);
        self.production[ARMS as usize]
            .clamp(0, MAX_PRODUCTION_PER_HOUR)
            .saturating_sub(lent)
            .max(0)
    }

    /// Arms production (milli per hour) after dormancy, 0 if none: the
    /// holding's own workshops' output at full speed.
    fn arms_out(&self, dormant: bool) -> i64 {
        let prod = self.own_arms();
        if dormant {
            prod * DORMANT_PRODUCTION_BPS as i64 / BPS_ONE as i64
        } else {
            prod
        }
    }

    /// Every store's rate with the workshops at full speed (the plain net
    /// rates when the holding makes no arms).
    fn full_rates(&self, dormant: bool) -> [i64; RESOURCES] {
        let mut rates: [i64; RESOURCES] = core::array::from_fn(|r| self.net_rate(r, dormant));
        let out = self.arms_out(dormant);
        if out > 0 {
            for (r, per) in CONVERSION_INPUTS {
                rates[r] = rates[r].saturating_sub(out.saturating_mul(per));
            }
        }
        rates[ARMS as usize] -= self.lent_arms(dormant);
        rates
    }

    /// Every store's rate with the workshops limited to the share of full
    /// speed (basis points, rounded down) that the scarcer input's own net
    /// production sustains, so neither input falls below 0.
    fn limited_rates(&self, dormant: bool) -> [i64; RESOURCES] {
        let mut rates: [i64; RESOURCES] = core::array::from_fn(|r| self.net_rate(r, dormant));
        let out = self.arms_out(dormant);
        if out == 0 {
            rates[ARMS as usize] -= self.lent_arms(dormant);
            return rates;
        }
        let one = BPS_ONE as i128;
        let mut share = one;
        for (r, per) in CONVERSION_INPUTS {
            let used = out as i128 * per as i128;
            share = share.min((rates[r].max(0) as i128 * one / used).min(one));
        }
        for (r, per) in CONVERSION_INPUTS {
            let used = out as i128 * per as i128;
            rates[r] = (rates[r] as i128 - used * share / one) as i64;
        }
        let lost = out as i128 - out as i128 * share / one;
        rates[ARMS as usize] = (rates[ARMS as usize] as i128 - lost) as i64;
        rates[ARMS as usize] -= self.lent_arms(dormant);
        rates
    }

    /// The lent copies' share of the arms net rate: `net_rate` counts the
    /// whole arms production, the holding makes only its own.
    fn lent_arms(&self, dormant: bool) -> i64 {
        let all = self.production[ARMS as usize].clamp(0, MAX_PRODUCTION_PER_HOUR);
        let all = if dormant {
            all * DORMANT_PRODUCTION_BPS as i64 / BPS_ONE as i64
        } else {
            all
        };
        all - self.arms_out(dormant)
    }

    /// Whole seconds until the first workshop input would fall below 0 at
    /// `rates`, from the stores' last settle (`None`: no input falls). A
    /// store's exact amount is `value × HOUR + frac` (milli-seconds-hours),
    /// which moves by exactly `rate` per second, so the answer does not
    /// depend on how often the stores were settled before.
    fn dry_after(&self, rates: &[i64; RESOURCES]) -> Option<i64> {
        if self.own_arms() <= 0 {
            return None;
        }
        let mut first: Option<i64> = None;
        for (r, _) in CONVERSION_INPUTS {
            let rate = rates[r];
            if rate >= 0 {
                continue;
            }
            let s = &self.stores[r];
            let exact = s.value.max(0) as i128 * HOUR as i128 + s.frac as i128;
            let secs = (exact / (-(rate as i128))).min(i64::MAX as i128) as i64;
            first = Some(first.map_or(secs, |f| f.min(secs)));
        }
        first
    }

    /// When the workshops of a holding running at full speed (its stores
    /// carry [`Self::full_rates`]) run an input dry: the stores' `t0` plus
    /// [`Self::dry_after`]. `None` when it makes no arms, runs limited, or
    /// no input falls.
    ///
    /// "Makes no arms" is read after dormancy ([`Self::arms_out`]), not
    /// from [`Self::own_arms`]: a holding whose own arms production halves
    /// to 0 (1 milli an hour, dormant) converts nothing, so its limited
    /// rates are its full rates and running "limited" from the dry time
    /// would change nothing. `settle` then found the same dry time again
    /// and never ended (verify-pr363 F4). Every holding the program can
    /// write has its own arms production in whole workshops
    /// (`WORKSHOP_DELTA`), so `arms_out > 0` whenever `own_arms > 0` there,
    /// and this changes no outcome of a `settle` that ended before.
    fn dry_at(&self) -> Option<i64> {
        if self.own_arms() <= 0 {
            return None;
        }
        let t = self.stores[0].t0;
        let dormant = self.is_dormant(t);
        let full = self.full_rates(dormant);
        if (0..RESOURCES).any(|r| self.stores[r].rate != full[r]) {
            return None;
        }
        if self.arms_out(dormant) <= 0 {
            return None;
        }
        self.dry_after(&full).map(|d| t.saturating_add(d))
    }

    fn apply(&mut self, t: i64, e: Effect) {
        // `enqueue` refuses effects past the caps; `apply` clamps as the
        // second line (CL-02).
        match e {
            Effect::Production { resource, delta } => {
                let p = &mut self.production[resource as usize];
                *p = p.saturating_add(delta).clamp(0, MAX_PRODUCTION_PER_HOUR);
            }
            Effect::Upkeep { resource, delta } => {
                let u = &mut self.upkeep[resource as usize];
                *u = u.saturating_add(delta).clamp(0, MAX_UPKEEP_PER_HOUR);
            }
            Effect::TierUp => {
                if let Some(n) = self.tier.next() {
                    self.tier = n;
                    let cap = self.store_cap_of(n);
                    for s in self.stores.iter_mut() {
                        s.settle(t);
                        s.cap = cap;
                    }
                }
            }
            Effect::Walls { delta } => self.walls = self.walls.saturating_add(delta).min(MAX_WALLS),
        }
    }

    /// What `field` would reach if every queued item and then `e` finished:
    /// the value the caps are checked against (positive deltas summed,
    /// negative ones ignored, so the order of completion cannot matter).
    fn projected_after(&self, e: Effect) -> Result<(), HoldingError> {
        let pos = |d: i64| d.max(0) as i128;
        let (mut prod, mut upk) = ([0i128; RESOURCES], [0i128; RESOURCES]);
        for r in 0..RESOURCES {
            prod[r] = self.production[r].max(0) as i128;
            upk[r] = self.upkeep[r].max(0) as i128;
        }
        let mut walls = self.walls as i128;
        let items = self.queue.iter().flatten().map(|q| q.effect).chain([e]);
        for x in items {
            match x {
                Effect::Production { resource, delta } => prod[resource as usize] += pos(delta),
                Effect::Upkeep { resource, delta } => upk[resource as usize] += pos(delta),
                Effect::Walls { delta } => walls += delta as i128,
                Effect::TierUp => {}
            }
        }
        let over = walls > MAX_WALLS as i128
            || prod.iter().any(|p| *p > MAX_PRODUCTION_PER_HOUR as i128)
            || upk.iter().any(|u| *u > MAX_UPKEEP_PER_HOUR as i128);
        // A negative delta larger than any cap is garbage, not a demolition.
        let garbage = match e {
            Effect::Production { delta, .. } => delta < -MAX_PRODUCTION_PER_HOUR,
            Effect::Upkeep { delta, .. } => delta < -MAX_UPKEEP_PER_HOUR,
            _ => false,
        };
        if over || garbage {
            Err(HoldingError::AboveCap)
        } else {
            Ok(())
        }
    }

    /// Walls as the clash of a bell starting at `bell_start_ts` reads them:
    /// the committed walls plus every finished Walls item that completed
    /// **before** the bell started (a completion during bell b counts from
    /// b + 1, like any change, design §6.3). A pure function of the queue,
    /// so a clash resolved late reads the same walls as one resolved at
    /// once. Refused for a bell before the last commit.
    pub fn walls_at(&self, bell_start_ts: i64) -> Result<u32, HoldingError> {
        if bell_start_ts < self.walls_committed_before {
            return Err(HoldingError::TimeReversed);
        }
        let mut w = self.walls;
        for q in self.queue.iter().flatten() {
            if let Effect::Walls { delta } = q.effect {
                if q.done_at < bell_start_ts {
                    w = w.saturating_add(delta);
                }
            }
        }
        Ok(w.min(MAX_WALLS))
    }

    /// Move finished Walls items into `walls` once no clash can read a bell
    /// starting before `before_ts` any more: the program passes the start
    /// of the first bell the holding's province has not resolved. Until
    /// then a finished Walls item keeps its queue slot (lag only waits).
    pub fn commit_walls(&mut self, before_ts: i64) {
        if before_ts <= self.walls_committed_before {
            return;
        }
        for q in self.queue.iter_mut() {
            if let Some(QueueItem {
                done_at,
                effect: Effect::Walls { delta },
            }) = *q
            {
                if done_at < before_ts {
                    self.walls = self.walls.saturating_add(delta).min(MAX_WALLS);
                    *q = None;
                }
            }
        }
        self.walls_committed_before = before_ts;
    }

    /// Settle every store to `now`, applying queue completions and the
    /// start of dormancy at their own times, in time order (ties: queue
    /// order, then dormancy). Path independent: any sequence of settles
    /// ending at `now` gives the same holding.
    pub fn settle(&mut self, now: i64) -> Result<(), HoldingError> {
        let t0 = self.stores[0].t0;
        if now < t0 {
            return Err(HoldingError::TimeReversed);
        }
        loop {
            let t = self.stores[0].t0;
            let mut next: Option<(i64, usize)> = None;
            for (i, q) in self.queue.iter().enumerate() {
                if let Some(q) = q {
                    // Walls do not change rates; they are committed by
                    // `commit_walls` once the province's clashes have
                    // read them (`walls_at`).
                    if matches!(q.effect, Effect::Walls { .. }) {
                        continue;
                    }
                    if q.done_at <= now && next.is_none_or(|(nt, _)| q.done_at < nt) {
                        next = Some((q.done_at.max(t), i));
                    }
                }
            }
            let dorm = self.dormant_at();
            let dorm_due = dorm > t && dorm <= now;
            // S1: workshops running an input dry (never for a holding
            // without arms production). Ties: queue, dormancy, then dry.
            let dry = self.dry_at().filter(|&x| x <= now);
            let dry_first = |x: i64| dry.is_some_and(|d| d < x);
            match next {
                Some((qt, i)) if (!dorm_due || qt <= dorm) && !dry_first(qt) => {
                    self.settle_stores(qt);
                    let item = self.queue[i].take();
                    if let Some(item) = item {
                        self.apply(qt, item.effect);
                    }
                    self.apply_rates(qt);
                }
                _ if dorm_due && !dry_first(dorm) => {
                    self.settle_stores(dorm);
                    self.apply_rates(dorm);
                }
                _ if dry.is_some() => {
                    // At `d` an input is dry within the second, so the
                    // workshops run limited from `d` (what `apply_rates`
                    // would choose; set directly so the loop always ends).
                    let d = dry.unwrap_or(t);
                    self.settle_stores(d);
                    let limited = self.limited_rates(self.is_dormant(d));
                    self.set_rates(d, &limited);
                }
                _ => break,
            }
        }
        self.settle_stores(now);
        Ok(())
    }

    /// An owner (or delegate) action at `now`: settle, then the holding is
    /// active again (full production from `now`).
    pub fn touch_owner(&mut self, now: i64) -> Result<(), HoldingError> {
        self.settle(now)?;
        self.last_owner_action = now;
        self.apply_rates(now);
        Ok(())
    }

    /// Research (world goal ②): settle to `now`, then play with the techs
    /// `techs` in effect from `now` (the rates re-applied). Not an owner
    /// action: the dormancy clock is not touched.
    pub fn set_research(&mut self, now: i64, techs: u16) -> Result<(), HoldingError> {
        self.settle(now)?;
        let admin = 1u16 << super::research::tech::ADMINISTRATION;
        let moved = (self.research ^ techs) & admin != 0;
        self.research = techs;
        // administration (era23-effects): the store caps follow the techs —
        // only when administration comes or goes, so a village of a V1 world
        // (no era-3 tech ever) keeps its stored caps byte for byte. Settled
        // above, so no store grew past the old cap at the new one.
        if moved {
            self.sync_store_caps();
        }
        self.apply_rates(now);
        Ok(())
    }

    /// The store cap (every resource) of this village at `tier` with its
    /// techs in effect (`research::store_cap`: administration +10 %).
    pub const fn store_cap_of(&self, tier: Tier) -> Milli {
        super::research::store_cap(&super::research::RESEARCH_V1, self.research, tier)
    }

    /// Sets every store's cap to [`Holding::store_cap_of`] its tier. A store
    /// already above a lowered cap keeps its value (an `Accrual` never lowers
    /// a value; it just stops growing), as after any cap change.
    pub fn sync_store_caps(&mut self) {
        let cap = self.store_cap_of(self.tier);
        for s in self.stores.iter_mut() {
            s.cap = cap;
        }
    }

    /// Queue `effect` to finish `duration` seconds after the last queued
    /// item (or `now`). Settles first. Refused (`AboveCap`, CL-02) if the
    /// effect, on top of the current values and every queued item, would
    /// take walls, a production or an upkeep past its cap.
    pub fn enqueue(
        &mut self,
        now: i64,
        duration: i64,
        effect: Effect,
    ) -> Result<i64, HoldingError> {
        self.settle(now)?;
        let used = self.queue.iter().filter(|q| q.is_some()).count();
        if used >= self.tier.queue_slots() {
            return Err(HoldingError::QueueFull);
        }
        if matches!(effect, Effect::TierUp) && self.tier.next().is_none() {
            return Err(HoldingError::TopTier);
        }
        self.projected_after(effect)?;
        let start = self
            .queue
            .iter()
            .flatten()
            .map(|q| q.done_at)
            .max()
            .unwrap_or(now)
            .max(now);
        let done_at = start.saturating_add(duration.max(0));
        let slot = self.queue.iter().position(|q| q.is_none());
        match slot {
            Some(s) => {
                self.queue[s] = Some(QueueItem { done_at, effect });
                Ok(done_at)
            }
            None => Err(HoldingError::QueueFull),
        }
    }

    /// Settle, then pay `cost` (one amount per resource) or nothing.
    pub fn pay(&mut self, now: i64, cost: &[Milli; RESOURCES]) -> Result<(), HoldingError> {
        self.settle(now)?;
        if (0..RESOURCES).any(|r| cost[r] < 0 || self.stores[r].value < cost[r]) {
            return Err(HoldingError::Insufficient);
        }
        for (s, c) in self.stores.iter_mut().zip(cost) {
            s.value -= c;
        }
        Ok(())
    }

    /// Settle, then add to one store (loot, caravans, refunds). Use this,
    /// not `Accrual::add`, so every store keeps the same `t0`.
    pub fn credit(&mut self, now: i64, r: Resource, amount: Milli) -> Result<(), HoldingError> {
        self.settle(now)?;
        self.stores[r as usize].add(now, amount);
        // S1: a credited workshop input lets limited workshops run at full
        // speed again (a rate change at the credit's own time).
        if self.production[ARMS as usize] > 0 {
            self.apply_rates(now);
        }
        Ok(())
    }

    /// Current stock of every resource (settled view, no write).
    pub fn stock_at(&self, now: i64) -> [Milli; RESOURCES] {
        let mut h = self.clone();
        let _ = h.settle(now);
        core::array::from_fn(|r| h.stores[r].value)
    }

    /// Replace the upkeep of one resource from `now` (troop changes).
    pub fn set_upkeep(
        &mut self,
        now: i64,
        resource: Resource,
        per_hour: i64,
    ) -> Result<(), HoldingError> {
        self.settle(now)?;
        self.upkeep[resource as usize] = per_hour.clamp(0, MAX_UPKEEP_PER_HOUR);
        self.apply_rates(now);
        Ok(())
    }

    /// Workshop copies built (`arms::workshops_built`), lent or not.
    pub fn workshops(&self) -> u32 {
        let n = self.production[ARMS as usize].clamp(0, MAX_PRODUCTION_PER_HOUR) / WORKSHOP_DELTA;
        n as u32
    }

    /// Lend `n` more workshop copies from `now` (module note): settle, then
    /// the holding runs `workshops − lent` of them. Refused
    /// (`Insufficient`) past the copies built.
    pub fn lend_workshops(&mut self, now: i64, n: u32) -> Result<(), HoldingError> {
        self.settle(now)?;
        let lent = self
            .lent_workshops
            .checked_add(n)
            .ok_or(HoldingError::Insufficient)?;
        if lent > self.workshops() {
            return Err(HoldingError::Insufficient);
        }
        self.lent_workshops = lent;
        self.apply_rates(now);
        Ok(())
    }

    /// Take `n` lent copies back from `now`. Refused (`Insufficient`) past
    /// the copies lent.
    pub fn reclaim_workshops(&mut self, now: i64, n: u32) -> Result<(), HoldingError> {
        self.settle(now)?;
        self.lent_workshops = self
            .lent_workshops
            .checked_sub(n)
            .ok_or(HoldingError::Insufficient)?;
        self.apply_rates(now);
        Ok(())
    }

    /// The kernel's own invariants of a holding, for a caller that holds
    /// one it did not decode from a program account (a page preview, a
    /// test harness): every holding the program writes passes. The
    /// program never calls it (it writes only holdings that pass, so
    /// `settle` and friends do not check).
    ///
    /// - production and upkeep ≥ 0 (`apply` and `set_upkeep` clamp them
    ///   so; the tier bonus only adds);
    /// - every store's value ≥ 0, `frac` in `0..HOUR`, and the same `t0`
    ///   as the first store (`credit` keeps it so);
    /// - the arms production is whole workshops (`WORKSHOP_DELTA` each,
    ///   the only arms production there is) and `lent_workshops` at most
    ///   the workshops built;
    /// - `dormant_at` does not overflow.
    pub fn check_consistent(&self) -> Result<(), Inconsistent> {
        for r in 0..RESOURCES {
            if self.production[r] < 0 {
                return Err(Inconsistent::Production(Resource::ALL[r]));
            }
            if self.upkeep[r] < 0 {
                return Err(Inconsistent::Upkeep(Resource::ALL[r]));
            }
            let s = &self.stores[r];
            if s.value < 0 || !(0..HOUR).contains(&s.frac) || s.t0 != self.stores[0].t0 {
                return Err(Inconsistent::Store(Resource::ALL[r]));
            }
        }
        let arms = self.production[ARMS as usize];
        if arms % WORKSHOP_DELTA != 0 || self.lent_workshops as i64 > arms / WORKSHOP_DELTA {
            return Err(Inconsistent::Workshops);
        }
        if self.last_owner_action.checked_add(DORMANT_AFTER).is_none() {
            return Err(Inconsistent::LastOwnerAction);
        }
        Ok(())
    }
}

/// Which invariant [`Holding::check_consistent`] found broken.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Inconsistent {
    Production(Resource),
    Upkeep(Resource),
    Store(Resource),
    Workshops,
    LastOwnerAction,
}

// ====================================================================
// Holding v3: outposts, captures and season timers (MC §3.6, §3.8, §3.12)
// ====================================================================

/// A season's holding lifecycle timers (MC §3.12, SeasonParams v2), in
/// seconds. Replaces the M1 shield and release constants for conquest
/// protection and land lifecycle checks. Economic accrual still uses
/// `DORMANT_AFTER`; the standard 14-day season matches that five-day
/// threshold in its protection timers as well.
#[derive(Clone, Copy, Debug, PartialEq, Eq, BorshSerialize, BorshDeserialize)]
pub struct LifecycleParams {
    pub shield_secs: i64,
    pub shield_late_secs: i64,
    /// A first holding founded at least this long after genesis gets
    /// `shield_late_secs`.
    pub shield_late_after_secs: i64,
    pub dormant_after_secs: i64,
    pub release_after_secs: i64,
    /// Shield of holdings 2–3 (outposts).
    pub outpost_shield_secs: i64,
}

impl LifecycleParams {
    /// Frontier-7 (`MC_LOCAL_7D`, MC §3.12; v1.1 R-14: dormant after 3
    /// days, released only after the whole 7-day season).
    pub const FRONTIER_7: LifecycleParams = LifecycleParams {
        shield_secs: 86_400,
        shield_late_secs: 86_400,
        shield_late_after_secs: 172_800,
        dormant_after_secs: 259_200,
        release_after_secs: 604_800,
        outpost_shield_secs: 7_200,
    };
    /// Frontier-28 (`MC_SEASON_28`): M1's dormancy, the 48 h / 72 h shields.
    pub const FRONTIER_28: LifecycleParams = LifecycleParams {
        shield_secs: 172_800,
        shield_late_secs: 259_200,
        shield_late_after_secs: 604_800,
        dormant_after_secs: 432_000,
        release_after_secs: 864_000,
        outpost_shield_secs: 7_200,
    };

    /// Shield length of a holding of `order` (1 first, 2–3 outposts)
    /// founded at `founded_ts`: outposts `outpost_shield_secs`; a first
    /// holding `shield_secs`, or `shield_late_secs` when founded at least
    /// `shield_late_after_secs` after `genesis_ts`.
    pub const fn shield_secs_for(&self, order: u8, founded_ts: i64, genesis_ts: i64) -> i64 {
        if order >= 2 {
            self.outpost_shield_secs
        } else if founded_ts.saturating_sub(genesis_ts) >= self.shield_late_after_secs {
            self.shield_late_secs
        } else {
            self.shield_secs
        }
    }

    /// Dormant at `now` (no owner action for `dormant_after_secs`).
    pub const fn is_dormant(&self, last_owner_action: i64, now: i64) -> bool {
        now >= last_owner_action.saturating_add(self.dormant_after_secs)
    }

    /// A dormant first holding's site is released at `now` (MC §3.9: it
    /// becomes a plain free site, never a Free City; R-07, R-14).
    pub const fn is_released(&self, order: u8, last_owner_action: i64, now: i64) -> bool {
        order == 1 && now >= last_owner_action.saturating_add(self.release_after_secs)
    }
}

/// Why an outpost ticket is refused (MC §3.8). `HoldingsFull` maps to the
/// program's `HoldingsFull` (69), `LandGate` to M1's land-gate refusal and
/// every other variant to `OutpostRule` (75).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OutpostRefusal {
    /// No free slot (a holding, an open ticket or a capture reservation in
    /// each of slots 2–3).
    HoldingsFull,
    /// The first holding is not final or below `outpost_tier_min`, or slot
    /// 3 without a final slot-2 holding.
    Prerequisite,
    /// Inside a heartland ring (`ring ≤ heartland_max_ring`).
    Ring,
    /// Farther than `outpost_range` provinces from the named holding.
    Range,
    /// The citizen's faction holds ≥ `outpost_share_bps` of the province's
    /// strength weight.
    Share,
    /// Folded free sites below 20% of open sites.
    LandGate,
    /// At or after `end_bell − outpost_close_bells`.
    Close,
}

/// The land gate (DESIGN §3.4): tickets only while free sites are at least
/// this share of open sites.
pub const LAND_GATE_BPS: Bps = 2_000;

/// Everything [`may_found_outpost`] reads (MC §3.8).
#[derive(Clone, Copy, Debug)]
pub struct OutpostCheck {
    /// The slot the ticket would take ([`lowest_free_slot`]); `None` when
    /// none of slots 2–3 is free.
    pub slot: Option<u8>,
    pub first_final: bool,
    pub first_tier: Tier,
    pub tier_min: Tier,
    /// Slot 2 holds a final holding (needed for slot 3; a slot 2 only
    /// reserved by a siege does not count).
    pub slot2_final: bool,
    /// Ring of the target province.
    pub target_ring: u32,
    pub heartland_max_ring: u8,
    /// Province distance from the named final holding to the target.
    pub range: u32,
    pub outpost_range: u8,
    /// The citizen's faction's strength weight in the target province and
    /// the province's total, at filing.
    pub faction_weight: u64,
    pub province_weight: u64,
    pub outpost_share_bps: u16,
    /// The Frontier's folded free sites and open sites (land gate).
    pub free_sites: u64,
    pub open_sites: u64,
    pub now_bell: u32,
    pub end_bell: u32,
    pub outpost_close_bells: u16,
}

/// Whether an outpost ticket may be filed (MC §3.8), checks in the table's
/// order: count, prerequisite, ring, range, outpost rule (share), land
/// gate, close.
pub fn may_found_outpost(c: &OutpostCheck) -> Result<(), OutpostRefusal> {
    let Some(slot) = c.slot else {
        return Err(OutpostRefusal::HoldingsFull);
    };
    if !(2..=MAX_HOLDINGS_PER_WALLET).contains(&slot) {
        return Err(OutpostRefusal::HoldingsFull);
    }
    if !c.first_final || c.first_tier < c.tier_min || (slot == 3 && !c.slot2_final) {
        return Err(OutpostRefusal::Prerequisite);
    }
    if c.target_ring <= c.heartland_max_ring as u32 {
        return Err(OutpostRefusal::Ring);
    }
    if c.range > c.outpost_range as u32 {
        return Err(OutpostRefusal::Range);
    }
    if c.province_weight > 0
        && c.faction_weight as u128 * BPS_ONE as u128
            >= c.outpost_share_bps as u128 * c.province_weight as u128
    {
        return Err(OutpostRefusal::Share);
    }
    if (c.free_sites as u128) * (BPS_ONE as u128) < (LAND_GATE_BPS as u128) * (c.open_sites as u128)
    {
        return Err(OutpostRefusal::LandGate);
    }
    if c.now_bell >= c.end_bell.saturating_sub(c.outpost_close_bells as u32) {
        return Err(OutpostRefusal::Close);
    }
    Ok(())
}

/// The lowest free slot among 2..=3 (MC §3.1, K-25): a slot is free when it
/// holds no holding (`occupied[slot − 1]`), the open ticket does not name
/// it (`ticket_slot`, 0 = none) and no capture siege reserved it
/// (`reserved_mask` bit 0 slot 2, bit 1 slot 3; the Citizen's `slots`
/// bits 2–3 shifted down).
pub const fn lowest_free_slot(
    occupied: [bool; 3],
    ticket_slot: u8,
    reserved_mask: u8,
) -> Option<u8> {
    let mut s = 2u8;
    while s <= MAX_HOLDINGS_PER_WALLET {
        let i = (s - 1) as usize;
        if !occupied[i] && ticket_slot != s && reserved_mask & (1 << (s - 2)) == 0 {
            return Some(s);
        }
        s += 1;
    }
    None
}

/// What a capture does to the captured holding (MC §3.6): walls halved
/// (kept whole when the captor's doctrine keeps walls, Iron), garrison and
/// trained reserve lost, shield 0; buildings, the queue and the tier stay.
/// Stores stay only if the capture is credited (`siege::capture_credited`),
/// which the caller applies.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CaptureEffects {
    pub walls: u32,
    pub garrison: MilliTroops,
    pub reserve: MilliTroops,
    pub tier: Tier,
    pub queue_kept: bool,
    pub shield_until: i64,
    /// Lent workshops after the capture: 0, the captor runs every copy
    /// (the victim's lending ends with the generation).
    pub lent_workshops: u32,
}

/// [`CaptureEffects`] of capturing `h` by a faction of `captor_doctrine`.
/// `h.walls` is the committed wall count at the completion bell.
pub fn capture_effects(h: &Holding, captor_doctrine: super::doctrine::Doctrine) -> CaptureEffects {
    let walls = h.walls.min(MAX_WALLS);
    CaptureEffects {
        walls: if captor_doctrine.keeps_walls_on_capture {
            walls
        } else {
            walls / 2
        },
        garrison: 0,
        reserve: 0,
        tier: h.tier,
        queue_kept: true,
        shield_until: 0,
        lent_workshops: 0,
    }
}

#[cfg(test)]
#[path = "holding_settle_tests.rs"]
mod settle_tests;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duplicate_rule() {
        assert_eq!(duplicate_cost(100, 1), Some(100));
        assert_eq!(duplicate_cost(100, 2), Some(150));
        assert_eq!(duplicate_cost(100, 3), Some(300));
        assert_eq!(duplicate_cost(100, 0), Some(100));
    }

    /// era23-effects: a village's techs move its store caps (administration,
    /// at apply and at every later tier-up) and its science/gold rates
    /// (writing, currency); losing them lowers the cap without taking stock.
    #[test]
    fn research_caps_and_rates() {
        use super::super::research::tech;
        let ad = 1u16 << tech::ADMINISTRATION;
        let mut h = Holding::found(0, 0, 1);
        assert!(h.stores.iter().all(|s| s.cap == 2_000 * MILLI));
        h.production[Resource::Science as usize] = 5_000;
        h.production[Resource::Gold as usize] = 2_000;
        h.set_research(10, 0).unwrap();
        assert_eq!(h.stores[Resource::Science as usize].rate, 5_000);
        h.set_research(20, ad | (1 << tech::WRITING) | (1 << tech::CURRENCY))
            .unwrap();
        assert!(h.stores.iter().all(|s| s.cap == 2_200 * MILLI));
        assert_eq!(h.stores[Resource::Science as usize].rate, 5_500);
        assert_eq!(h.stores[Resource::Gold as usize].rate, 2_200);
        // fill science past 2,000 units, then a tier-up keeps the +10 %
        h.stores[Resource::Science as usize].add(30, 2_150 * MILLI);
        h.apply(40, Effect::TierUp);
        assert_eq!(h.tier, Tier::Town);
        assert!(h.stores.iter().all(|s| s.cap == 6_600 * MILLI));
        // the techs go (a capture's gate, a re-apply without them): base cap
        h.set_research(50, 0).unwrap();
        assert!(h.stores.iter().all(|s| s.cap == 6_000 * MILLI));
        assert_eq!(h.stores[Resource::Science as usize].rate, 5_000);
        // V1 (no administration): caps exactly the tier's, as before
        let mut v = Holding::found(0, 0, 1);
        v.set_research(10, 0x000F).unwrap();
        v.apply(20, Effect::TierUp);
        assert!(v.stores.iter().all(|s| s.cap == Tier::Town.storage_cap()));
    }

    #[test]
    fn accrual_is_path_independent() {
        for rate in [-7_001i64, -1, 0, 1, 333, 12_345] {
            let a0 = Accrual::new(5_000, rate, 20_000, 0);
            let mut once = a0;
            let s_once = once.settle(40_000);
            let mut steps = a0;
            let mut s_steps = 0;
            for t in [1, 7, 3_599, 3_600, 10_001, 39_999, 40_000] {
                s_steps += steps.settle(t);
            }
            assert_eq!(once, steps, "rate {rate}");
            assert_eq!(s_once, s_steps, "rate {rate}");
        }
    }
}
