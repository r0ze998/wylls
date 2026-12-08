//! Iron (Q-ERA-I1 (b), owner r0ze 2026-12-05 12:58: +5 % damage dealt,
//! attack and defence) at the S1 program's four live `dealt_bps` sites, on
//! the test-beacon build: Muster (defence: the village it stands at),
//! Depart (attack: the village it leaves, into the transit record), Reveal
//! (attack: the techs of the village it left, into the arrival slot) and
//! the return home of SettleTransit (defence: the home village). The
//! village's techs are its research mask (`Holding.RSV_1258`, the only
//! writer on chain is WideResearchApply, absent from the S1 build): crafted
//! here. Without iron every number is the doctrine's, as before.

mod common;

use frontier_abi::entry::read_entry;
use frontier_abi::layout::clash::{arrival as AR, arrival_slot as AS};
use frontier_abi::layout::player::{holding as H, transit as T};
use frontier_abi::layout::province::entry as EN;
use permutation_frontier_svm_tests::chain::{expect_lands, Chain};
use permutation_frontier_svm_tests::fixtures::tlock::SealCase;
use permutation_frontier_svm_tests::ix::host as hix;
use permutation_frontier_svm_tests::world::holding::{entry_at, entry_of, open_path, Estate};
use permutation_frontier_svm_tests::world::transit::{Rec, EAST8};
use permutation_frontier_svm_tests::world::World;
use permutation_frontier_svm_tests::{Address, Signer};
use permutation_rules::frontier::doctrine::of_faction;
use permutation_rules::frontier::research::{tech, VillageResearch};
use permutation_rules::frontier::stance::{Posture, Stance};

const B0: u32 = 10;
const IRON: u16 = 1 << tech::IRON;

fn iron(d: u32) -> u32 {
    d * 10_500 / 10_000
}

/// Writes a village's research mask (what WideResearchApply leaves).
fn set_mask(c: &mut Chain, holding: &Address, m: VillageResearch) {
    let mut d = c.data(holding);
    let o = frontier_abi::v2::layout::player::holding::RSV_1258;
    d[o..o + 2].copy_from_slice(&m.to_le());
    c.set_data(holding, d);
}

fn dealt(faction: u8, stance: Stance, arrival: bool) -> u32 {
    of_faction(faction)
        .unwrap()
        .dealt_bps(Posture::Stance(stance), arrival)
}

fn u16_at(d: &[u8], o: usize) -> u32 {
    u16::from_le_bytes([d[o], d[o + 1]]) as u32
}

fn estate() -> (Chain, World, Estate) {
    let (mut c, w) = common::test_beacon();
    w.to_bell(&mut c, B0, 5);
    let e = w.craft_estate(&mut c, "a", 0, (2, 0), 0);
    (c, w, e)
}

#[test]
fn iron_muster_stores_the_hold_number_five_percent_up() {
    let (mut c, w, e) = estate();
    w.set_reserve(&mut c, &e, 0, 5_000);
    let hold = dealt(e.faction, Stance::Hold, false);
    let muster = |c: &mut Chain, seq: u32| {
        let ix = hix::muster(&w.a, &e.player(), e.href(), 0, 1_000, e.tile);
        expect_lands(c.send(&[ix], &[&e.wallet]), "Muster");
        let pd = c.data(&e.province);
        entry_at(&pd, entry_of(&pd, e.host_id(seq)).expect("entry")).dealt_bps as u32
    };
    assert_eq!(muster(&mut c, 0), hold, "no iron yet");
    set_mask(
        &mut c,
        &e.holding,
        VillageResearch::new(IRON, e.faction, true),
    );
    assert_eq!(muster(&mut c, 1), iron(hold), "the village knows iron");
    set_mask(
        &mut c,
        &e.holding,
        VillageResearch::new(IRON, e.faction + 1, true),
    );
    assert_eq!(muster(&mut c, 2), hold, "a mask stamped for another nation");
}

#[test]
fn iron_depart_writes_the_arriving_number_five_percent_up() {
    for with_iron in [false, true] {
        let (mut c, w, e) = estate();
        let id = w.craft_host(&mut c, &e, &e.province, 0, 0, 0, 900, e.tile);
        let dirs = [0u8, 0];
        let origin = (e.p as i32, e.q as i32, e.tile);
        open_path(&w, &mut c, origin, &dirs);
        let m = w.plan_march(id, 1, origin, &dirs, B0 + 6, 0, 0, SealCase::Valid);
        if with_iron {
            set_mask(
                &mut c,
                &e.holding,
                VillageResearch::new(IRON, e.faction, true),
            );
        }
        let tip = w.tip_min(&c);
        expect_lands(
            c.send(&[w.depart_ix(&e, (e.p, e.q), &m, tip)], &[&e.wallet]),
            "Depart",
        );
        let hd = c.data(&e.holding);
        let want = dealt(e.faction, Stance::Hold, true);
        assert_eq!(
            u16_at(&hd, H::transit(1) + T::DEALT_BPS),
            if with_iron { iron(want) } else { want },
            "iron {with_iron}"
        );
    }
}

#[test]
fn iron_reveal_writes_the_sealed_stance_five_percent_up() {
    for with_iron in [false, true] {
        let (mut c, w) = common::test_beacon();
        w.to_bell(&mut c, B0, 5);
        let t = w.trip(&mut c, "a", 0, (2, 0), 0, 900, &EAST8, 6, SealCase::Valid);
        if with_iron {
            set_mask(
                &mut c,
                &t.e.holding,
                VillageResearch::new(IRON, t.e.faction, true),
            );
        }
        expect_lands(w.trip_reveal(&mut c, &t, 0), "Reveal");
        let slot =
            w.a.arrival_slot(t.m.dest.0, t.m.dest.1, t.m.arrive, t.e.faction, 0);
        let d = c.data(&slot);
        let stance = Stance::from_u8(d[AS::STANCE]).unwrap();
        let want = dealt(t.e.faction, stance, true);
        assert_eq!(
            u16_at(&d, AS::DEALT_BPS),
            if with_iron { iron(want) } else { want },
            "iron {with_iron}"
        );
    }
}

#[test]
fn iron_home_takes_a_bounced_host_back_five_percent_up() {
    for with_iron in [false, true] {
        let (mut c, w) = common::test_beacon();
        w.to_bell(&mut c, B0, 5);
        let t = w.trip(&mut c, "a", 0, (2, 0), 0, 900, &EAST8, 6, SealCase::Valid);
        expect_lands(w.trip_reveal(&mut c, &t, 0), "Reveal");
        let keeper = w.keeper.pubkey();
        w.craft_resolved_inputs(
            &mut c,
            &t,
            &[Rec::of(&t, 0, AR::FATE_BOUNCED, 1_000)],
            &keeper,
        );
        w.to_settle(&mut c, &t, 0);
        if with_iron {
            set_mask(
                &mut c,
                &t.e.holding,
                VillageResearch::new(IRON, t.e.faction, true),
            );
        }
        expect_lands(
            c.send(
                &[w.settle_ix(&t, &keeper, &w.settle_default())],
                &[&w.keeper],
            ),
            "SettleTransit",
        );
        let pd = c.data(&t.e.province);
        let i = entry_of(&pd, t.m.host_id).expect("returned home");
        let e = read_entry(&pd, i).unwrap();
        assert_eq!(e.state, EN::STATE_MUSTER_PENDING);
        let want = dealt(t.e.faction, Stance::Hold, false);
        assert_eq!(
            e.dealt_bps as u32,
            if with_iron { iron(want) } else { want },
            "iron {with_iron}"
        );
    }
}
