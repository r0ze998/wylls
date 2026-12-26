//! `Holding::settle` ends for every holding (verify-pr363 F4) and gives the
//! same holding as before the fix wherever the old loop ended.
//!
//! The old loop is kept here verbatim ([`settle_old`], [`dry_at_old`]) with
//! an iteration cap, so a holding that made it spin is reported, not hung.

extern crate std;

use super::*;
use crate::frontier::arms;
use crate::frontier::catalog;
use crate::frontier::doctrine::NEUTRAL;
use std::vec::Vec;

const T0: i64 = 1_900_000_000;
/// Far above what any ending run takes (at most 4 queue items, one
/// dormancy and one dry change after each, ≈ 11 turns).
const CAP: u32 = 200;

/// The pre-fix `dry_at`, verbatim.
fn dry_at_old(h: &Holding) -> Option<i64> {
    if h.own_arms() <= 0 {
        return None;
    }
    let t = h.stores[0].t0;
    let full = h.full_rates(h.is_dormant(t));
    if (0..RESOURCES).any(|r| h.stores[r].rate != full[r]) {
        return None;
    }
    h.dry_after(&full).map(|d| t.saturating_add(d))
}

/// The pre-fix `settle`, verbatim but for the cap: `None` when the loop
/// did not end within `CAP` turns.
fn settle_old(h: &mut Holding, now: i64) -> Option<Result<(), HoldingError>> {
    let t0 = h.stores[0].t0;
    if now < t0 {
        return Some(Err(HoldingError::TimeReversed));
    }
    let mut turns = 0;
    loop {
        turns += 1;
        if turns > CAP {
            return None;
        }
        let t = h.stores[0].t0;
        let mut next: Option<(i64, usize)> = None;
        for (i, q) in h.queue.iter().enumerate() {
            if let Some(q) = q {
                if matches!(q.effect, Effect::Walls { .. }) {
                    continue;
                }
                if q.done_at <= now && next.is_none_or(|(nt, _)| q.done_at < nt) {
                    next = Some((q.done_at.max(t), i));
                }
            }
        }
        let dorm = h.dormant_at();
        let dorm_due = dorm > t && dorm <= now;
        let dry = dry_at_old(h).filter(|&x| x <= now);
        let dry_first = |x: i64| dry.is_some_and(|d| d < x);
        match next {
            Some((qt, i)) if (!dorm_due || qt <= dorm) && !dry_first(qt) => {
                h.settle_stores(qt);
                let item = h.queue[i].take();
                if let Some(item) = item {
                    h.apply(qt, item.effect);
                }
                h.apply_rates(qt);
            }
            _ if dorm_due && !dry_first(dorm) => {
                h.settle_stores(dorm);
                h.apply_rates(dorm);
            }
            _ if dry.is_some() => {
                let d = dry.unwrap_or(t);
                h.settle_stores(d);
                let limited = h.limited_rates(h.is_dormant(d));
                h.set_rates(d, &limited);
            }
            _ => break,
        }
    }
    h.settle_stores(now);
    Some(Ok(()))
}

/// The new `settle` on another thread: `None` if it has not returned
/// within `secs` (a red test, not a hung one).
fn settle_new_timed(
    h: &Holding,
    now: i64,
    secs: u64,
) -> Option<(Holding, Result<(), HoldingError>)> {
    let mut g = h.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let r = g.settle(now);
        let _ = tx.send((g, r));
    });
    rx.recv_timeout(std::time::Duration::from_secs(secs)).ok()
}

struct Rng(u64);
impl Rng {
    // splitmix64
    fn n(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn b(&mut self, k: u64) -> u64 {
        self.n() % k
    }
    fn i(&mut self, lo: i64, hi: i64) -> i64 {
        lo + (self.n() % ((hi - lo + 1) as u64)) as i64
    }
    /// Any i64, edges often.
    fn any(&mut self) -> i64 {
        match self.b(7) {
            0 => self.i(-3, 3),
            1 => self.i(-5_000, 5_000),
            2 => [i64::MIN, i64::MAX, i64::MIN + 1, i64::MAX - 1][self.b(4) as usize],
            3 => self.i(0, 2_000_000),
            4 => [1, 2, 3_999, 4_000, 4_001, 8_000, 1_000_000][self.b(7) as usize],
            5 => -self.i(0, 200_000_000_000),
            _ => self.n() as i64,
        }
    }
}

/// One random owner/world action through the public API (refusals are
/// ignored: they leave the holding as it was).
fn act(h: &mut Holding, x: &mut Rng, now: i64) {
    match x.b(9) {
        0 | 1 => {
            let r = Resource::ALL[x.b(8) as usize];
            let _ = h.credit(now, r, x.i(0, 3_000) * MILLI);
        }
        2 => {
            // the S1 workshop (item 8) or an M1 building / walls
            let item = [arms::ITEM_WORKSHOP, arms::ITEM_WORKSHOP, 0, 1, 3, 6][x.b(6) as usize];
            let n = 1 + x.b(3) as u32;
            if let Some((_, e, secs)) = arms::building(item, n, &NEUTRAL) {
                let _ = h.enqueue(now, secs as i64 / (1 + x.b(4) as i64), e);
            }
        }
        3 => {
            if let Some((_, secs)) = catalog::tier_up(h.tier) {
                let _ = h.enqueue(now, secs / (1 + x.b(8) as i64), Effect::TierUp);
            }
        }
        4 => {
            let _ = h.set_upkeep(now, Resource::Food, x.i(0, 50) * MILLI);
        }
        5 => {
            let _ = h.lend_workshops(now, x.b(3) as u32);
        }
        6 => {
            let _ = h.reclaim_workshops(now, x.b(2) as u32);
        }
        7 => {
            let _ = h.touch_owner(now);
        }
        _ => {
            let mut c = [0; RESOURCES];
            c[Resource::Ore as usize] = x.i(0, 300) * MILLI;
            c[Resource::Wood as usize] = x.i(0, 300) * MILLI;
            let _ = h.pay(now, &c);
        }
    }
}

/// A holding the program could write: found, then a random history of
/// actions at increasing times (gaps up to 7 days, so dormancy and dry
/// inputs both happen).
fn valid_holding(x: &mut Rng) -> (Holding, i64) {
    let mut now = T0 + x.i(0, 100_000);
    let mut h = Holding::found(now, 0, 1 + x.b(3) as u8);
    h.production = catalog::base_production(Tier::Hamlet);
    if x.b(2) == 0 {
        // S1 base: terrain ore in place of the flat base
        h.production = arms::base_production(Tier::Hamlet, x.i(0, 12) * MILLI);
    }
    let _ = h.set_upkeep(now, Resource::Food, 0);
    for _ in 0..x.b(40) {
        now += match x.b(4) {
            0 => x.i(0, 60),
            1 => x.i(0, 3 * HOUR),
            2 => x.i(0, DAY),
            _ => x.i(0, 7 * DAY),
        };
        act(&mut h, x, now);
    }
    (h, now)
}

#[test]
fn every_valid_holding_settles_as_before() {
    let mut x = Rng(0x5E77_1E00 ^ 363);
    let (mut compared, mut with_arms, mut dormant, mut dry, mut queued) = (0u32, 0, 0, 0, 0);
    for _ in 0..10_000 {
        let (h, now) = valid_holding(&mut x);
        assert_eq!(h.check_consistent(), Ok(()), "{h:?}");
        for _ in 0..4 {
            let t = now
                + match x.b(3) {
                    0 => x.i(0, HOUR),
                    1 => x.i(0, 3 * DAY),
                    _ => x.i(0, 30 * DAY),
                };
            let mut old = h.clone();
            let ro = settle_old(&mut old, t).expect("the old loop ended on a valid holding");
            let mut new = h.clone();
            let rn = new.settle(t);
            assert_eq!(ro, rn);
            assert_eq!(old, new, "settle({t}) of {h:?}");
            assert_eq!(new.check_consistent(), Ok(()));
            compared += 1;
            with_arms += (h.own_arms() > 0) as u32;
            dormant += h.is_dormant(t) as u32;
            dry += (dry_at_old(&h).is_some_and(|d| d <= t)) as u32;
            queued += h.queue.iter().flatten().any(|q| q.done_at <= t) as u32;
        }
    }
    std::eprintln!(
        "valid: {compared} settles compared; {with_arms} with workshops, {dormant} dormant at t, \
         {dry} with an input running dry by t, {queued} with a queue item due"
    );
    // the generator must reach the branches it is meant to compare
    assert!(with_arms > 10_000 && dormant > 20_000 && dry > 500 && queued > 10_000);
}

/// Hostile holdings (arbitrary fields): wherever the old loop ended, the
/// new one gives the same holding; the new one always ends.
#[test]
fn every_holding_settles_and_matches_the_old_loop_where_it_ended() {
    let mut x = Rng(0xF4F4_0363);
    let (mut same, mut old_spun, mut new_spun) = (0u32, 0u32, 0u32);
    let mut work = Vec::new();
    for _ in 0..20_000 {
        let (mut h, now) = valid_holding(&mut x);
        for r in 0..RESOURCES {
            if x.b(3) == 0 {
                h.production[r] = x.any();
            }
            if x.b(3) == 0 {
                h.upkeep[r] = x.any();
            }
            if x.b(4) == 0 {
                h.stores[r].value = x.any();
            }
            if x.b(6) == 0 {
                h.stores[r].frac = x.i(-HOUR, 2 * HOUR);
            }
            if x.b(6) == 0 {
                h.stores[r].rate = x.any();
            }
        }
        if x.b(3) == 0 {
            // the F4 shape: one milli of own arms, dormant
            h.production[ARMS as usize] = x.i(1, 3);
            h.last_owner_action = now - DORMANT_AFTER - x.i(0, DAY);
        }
        if x.b(5) == 0 {
            h.lent_workshops = x.b(300) as u32;
        }
        if x.b(8) == 0 {
            h.last_owner_action = now.saturating_sub(x.i(0, 30 * DAY));
        }
        work.push((h, now + x.i(0, 10 * DAY)));
    }
    for (h, t) in &work {
        let mut old = h.clone();
        let ro = settle_old(&mut old, *t);
        let Some((new, rn)) = settle_new_timed(h, *t, 5) else {
            new_spun += 1;
            continue;
        };
        match ro {
            Some(ro) => {
                assert_eq!(ro, rn);
                assert_eq!(old, new, "settle({t}) of {h:?}");
                same += 1;
            }
            None => old_spun += 1,
        }
    }
    std::eprintln!(
        "hostile: {same} identical, {old_spun} spun in the old loop (end now), {new_spun} spin now"
    );
    assert_eq!(new_spun, 0);
    assert!(old_spun > 50, "the generator must hit the F4 shape");
}

/// verify-pr363's repro (evidence/verify-pr363/hang-dryrun-args.bin): its
/// holding, rebuilt by value.
fn f4_holding() -> (Holding, i64) {
    let t0 = 1_900_012_194;
    let mut h = Holding::found(t0, 0, 1);
    h.last_owner_action = 2_520;
    h.production = [-2760, 0, 1782, 1, 1, -1700, i64::MAX, 907];
    h.upkeep = [-930, -2, 89479, 73337, -1, -2, -1092, i64::MAX];
    let st = [
        (-137, 0, 0),
        (-2406, 0, 0),
        (0, -88588, 528),
        (6832, -73337, 372),
        (90899, 0, 0),
        (-1879, 0, 0),
        (560522, 500000, 2400),
        (0, -99999999547, 1932),
    ];
    for (s, (v, r, f)) in h.stores.iter_mut().zip(st) {
        s.value = v;
        s.rate = r;
        s.frac = f;
    }
    (h, 1_900_013_897)
}

#[test]
fn the_f4_holding_settles_and_is_refused_as_inconsistent() {
    let (h, now) = f4_holding();
    assert!(
        settle_old(&mut h.clone(), now).is_none(),
        "the old loop spins on it"
    );
    let (g, r) = settle_new_timed(&h, now, 5).expect("settle ends");
    assert_eq!(r, Ok(()));
    assert_eq!(g.stores[0].t0, now);
    // Ore runs out at its own rate (upkeep, no workshop conversion).
    assert_eq!(g.stores[Resource::Ore as usize].value, 0);
    assert_eq!(
        h.check_consistent(),
        Err(Inconsistent::Production(Resource::Food))
    );
}

/// The smallest F4 shape, otherwise consistent but for one milli of arms:
/// the check names the workshops; settle ends either way.
#[test]
fn one_milli_of_dormant_arms_ends() {
    let mut h = Holding::found(T0, 0, 1);
    h.credit(T0, Resource::Ore, 10 * MILLI).unwrap();
    h.production[ARMS as usize] = 1;
    h.upkeep[Resource::Ore as usize] = 5 * MILLI;
    h.touch_owner(T0).unwrap();
    let now = T0 + DORMANT_AFTER + DAY;
    assert!(settle_old(&mut h.clone(), now).is_none());
    let (g, r) = settle_new_timed(&h, now, 5).expect("settle ends");
    assert_eq!(r, Ok(()));
    assert_eq!(g.stores[Resource::Ore as usize].value, 0);
    assert_eq!(h.check_consistent(), Err(Inconsistent::Workshops));
    // two milli also halves to one: no spin in either loop
    let mut h2 = h.clone();
    h2.production[ARMS as usize] = 2;
    assert!(settle_old(&mut h2.clone(), now).is_some());
}

/// The bounds: largest production and upkeep, whole workshops all lent or
/// none, stores at 0 / at the cap / far above it, `frac` 0 and 3,599,
/// settling to the same second, one second on and very far on. Old and
/// new agree and the result stays consistent.
#[test]
fn bounds_settle_as_before() {
    let mut n = 0;
    for ws in [0i64, 1, 2, 250] {
        for lent in [0u32, 1, 250] {
            if lent as i64 > ws {
                continue;
            }
            for loa_back in [
                0,
                DORMANT_AFTER - 1,
                DORMANT_AFTER,
                DORMANT_AFTER + 1,
                40 * DAY,
            ] {
                for (ore, frac) in [
                    (0, 0),
                    (0, 3_599),
                    (1, 0),
                    (2_000 * MILLI, 3_599),
                    (i64::MAX / 4, 0),
                ] {
                    for upk in [0, MAX_UPKEEP_PER_HOUR] {
                        for dt in [0, 1, HOUR, DORMANT_AFTER, 10 * 365 * DAY] {
                            let tf = T0 - loa_back;
                            let mut h = Holding::found(tf, 0, 1);
                            h.production = [MAX_PRODUCTION_PER_HOUR; RESOURCES];
                            h.production[Resource::Ore as usize] = 0;
                            h.production[ARMS as usize] = ws * WORKSHOP_DELTA;
                            h.upkeep[Resource::Food as usize] = upk;
                            h.lent_workshops = lent;
                            h.stores[Resource::Ore as usize].value = ore;
                            h.stores[Resource::Ore as usize].frac = frac;
                            h.apply_rates(tf);
                            assert_eq!(h.check_consistent(), Ok(()));
                            let mut old = h.clone();
                            let ro = settle_old(&mut old, T0 + dt).expect("old ends");
                            let mut new = h.clone();
                            assert_eq!(ro, new.settle(T0 + dt));
                            assert_eq!(old, new);
                            assert_eq!(new.check_consistent(), Ok(()));
                            n += 1;
                        }
                    }
                }
            }
        }
    }
    assert!(n > 1_000);
}

#[test]
fn check_consistent_names_each_broken_invariant() {
    let ok = || {
        let mut h = Holding::found(T0, 0, 1);
        h.production[ARMS as usize] = 2 * WORKSHOP_DELTA;
        h.lent_workshops = 2;
        h
    };
    assert_eq!(ok().check_consistent(), Ok(()));
    let mut h = ok();
    h.production[Resource::Gold as usize] = -1;
    assert_eq!(
        h.check_consistent(),
        Err(Inconsistent::Production(Resource::Gold))
    );
    let mut h = ok();
    h.upkeep[Resource::Ore as usize] = -1;
    assert_eq!(
        h.check_consistent(),
        Err(Inconsistent::Upkeep(Resource::Ore))
    );
    for bad in 0..4 {
        let mut h = ok();
        let s = &mut h.stores[Resource::Wood as usize];
        match bad {
            0 => s.value = -1,
            1 => s.frac = -1,
            2 => s.frac = HOUR,
            _ => s.t0 += 1,
        }
        assert_eq!(
            h.check_consistent(),
            Err(Inconsistent::Store(Resource::Wood)),
            "{bad}"
        );
    }
    let mut h = ok();
    h.lent_workshops = 3;
    assert_eq!(h.check_consistent(), Err(Inconsistent::Workshops));
    let mut h = ok();
    h.production[ARMS as usize] += 1;
    assert_eq!(h.check_consistent(), Err(Inconsistent::Workshops));
    let mut h = ok();
    h.last_owner_action = i64::MAX - DORMANT_AFTER + 1;
    assert_eq!(h.check_consistent(), Err(Inconsistent::LastOwnerAction));
    h.last_owner_action = i64::MAX - DORMANT_AFTER;
    assert_eq!(h.check_consistent(), Ok(()));
}
