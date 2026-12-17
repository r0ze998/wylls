//! Q-BH7-1 (a), world 4: the shared clash model (`clash_model::apply_v2`)
//! stores an arrival that stays, in a Season whose `pacing` is ≥ 1 (the next
//! world, `ArrivalHold::S1`), with the S1 doctrine table's hold number
//! (`of_faction_v3`), as Muster, Depart and Reveal (`proc/host.rs`,
//! `proc/transit.rs`, `proc/reveal.rs`) store it: F (Iron) ×1.0. A `pacing` 0
//! Season (world 3, `ArrivalHold::Deployed`) keeps the old table's ×1.10
//! (11,000), what world 3's program wrote. The wide path has its own test
//! (`world_index::resolve::tests::an_iron_arrival_that_stays_is_stored_at_its_worlds_hold_number`).

use frontier_abi::clash_model::{self as cm, ArrivalHold, TERRAINS};
use frontier_abi::layout::clash::clash_inputs as CI;
use frontier_abi::layout::province::entry as E;
use frontier_abi::v2::layout::province::{province as P, site as SM};
use frontier_abi::v2::layout::{write_header, AccountKind};
use frontier_abi::v2::presets::{S1_DEVNET_TERRITORY, S1_DEVNET_TERRITORY_FAST};
use permutation_rules::frontier::clash::{frontier_ruleset, resolve_clash, Fate, Fighter};
use permutation_rules::frontier::doctrine::{of_faction, of_faction_v3, Doctrine};
use permutation_rules::frontier::geometry::ProvinceCoord;
use permutation_rules::frontier::stance::{Posture, Stance};
use permutation_rules::frontier::terrain::{generate_province, ProvinceTerrain};
use permutation_rules::units::UnitType;

const B: u32 = 10;
const IRON: u8 = 5;

/// A ring-4 Province v2 with no holdings, no camp due, no keep (the
/// `s1_caravan_clash` fixture).
fn province() -> (Vec<u8>, ProvinceTerrain) {
    let c = ProvinceCoord::new(4, 0);
    let t = generate_province(&[7u8; 32], c);
    let mut pd = vec![0u8; P::SIZE];
    assert!(write_header(&mut pd, AccountKind::Province, 1));
    pd[P::P..P::P + 2].copy_from_slice(&4i16.to_le_bytes());
    pd[P::RING..P::RING + 2].copy_from_slice(&(c.ring() as u16).to_le_bytes());
    pd[P::WEDGE] = c.wedge().unwrap();
    for i in 0..61 {
        pd[P::TERRAIN + i] = TERRAINS.iter().position(|x| *x == t.terrain[i]).unwrap() as u8;
        pd[P::RESOURCE + i] = match t.resource[i] {
            None => 0,
            Some(r) => 1 + cm::RESOURCES.iter().position(|x| *x == r).unwrap() as u8,
        };
    }
    pd[P::SITES..P::SITES + 12].copy_from_slice(&t.sites);
    pd[P::SITE_COUNT] = t.site_count;
    for s in 0..12 {
        let o = P::site(s);
        pd[o + SM::PEND0_BELL..o + SM::PEND0_BELL + 4].copy_from_slice(&SM::NO_BELL.to_le_bytes());
        pd[o + SM::PEND1_BELL..o + SM::PEND1_BELL + 4].copy_from_slice(&SM::NO_BELL.to_le_bytes());
    }
    cm::Camp {
        tile: 0,
        state: 0,
        troops: 0,
        next_check_day: 1_000,
        gen: 0,
    }
    .write(&mut pd)
    .unwrap();
    frontier_abi::conquest_model::write_no_keep(&mut pd).unwrap();
    pd[P::RESOLVED_NEXT..P::RESOLVED_NEXT + 4].copy_from_slice(&B.to_le_bytes());
    (pd, t)
}

fn hold(d: &Doctrine) -> u32 {
    d.dealt_bps(Posture::Stance(Stance::Hold), false)
}

fn stored(hold: ArrivalHold) -> u32 {
    let (mut pd, t) = province();
    let tile = (0..61u8)
        .find(|&i| t.passable(i) && !t.is_site(i))
        .expect("an open tile");
    let mut built = cm::build_v2(&pd, None, B).unwrap();
    let id = 0x0505_0000_0000_0001;
    built.base.arrivals.push(Fighter {
        id,
        faction: IRON,
        unit: UnitType::Knight,
        troops: 2_000_000,
        stamina: permutation_rules::frontier::host::STAMINA_CAP,
        tile,
        posture: Posture::Stance(Stance::Hold),
        retreat_bps: None,
        dealt_bps: 10_000,
    });
    built.base.arr_pos.push(CI::position(IRON, 0) as u8);
    let out = resolve_clash(&frontier_ruleset(), &built.input(&[5u8; 32])).unwrap();
    let fr = out.fighters.iter().find(|f| f.id == id).unwrap();
    assert_eq!(fr.fate, Fate::Stays { tile });
    cm::apply_v2(&mut pd, &built, &out, hold).unwrap();
    let o = P::entry(0);
    let e = &pd[o..o + E::SIZE];
    assert_eq!(e[E::STATE], E::STATE_ROSTER);
    assert_eq!(e[E::FACTION], IRON);
    u32::from(u16::from_le_bytes([e[E::DEALT_BPS], e[E::DEALT_BPS + 1]]))
}

#[test]
fn an_iron_arrival_that_stays_is_stored_at_its_worlds_hold_number() {
    assert_eq!(hold(of_faction_v3(IRON).unwrap()), 10_000);
    assert_eq!(hold(of_faction(IRON).unwrap()), 11_000);
    // world 4's preset (pacing 1) and world 3's (pacing 0)
    assert_eq!(
        ArrivalHold::of(&S1_DEVNET_TERRITORY_FAST.cq),
        ArrivalHold::S1
    );
    assert_eq!(
        ArrivalHold::of(&S1_DEVNET_TERRITORY.cq),
        ArrivalHold::Deployed
    );
    assert_eq!(stored(ArrivalHold::S1), 10_000);
    assert_eq!(stored(ArrivalHold::Deployed), 11_000);
}
