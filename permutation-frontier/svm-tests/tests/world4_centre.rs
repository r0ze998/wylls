//! world4-centre (owner Q-W4B-4 (a) "flip the centre after the page flag", Q-W4B-6 (a) PASS-capable checks): World 4's
//! preset `S1_DEVNET_WORLD4` is the paced preset with no centre (conquest byte 81 = `CENTRE_FREE`). The program has
//! no preset compiled in (the same world-4 `.so`), but a centre-free season walks other OpenProvince paths on rings 0
//! and 1: (0,0) is generated as ordinary land (`terrain::generate_province_in(.., true)`, no six-fold turn), rings 0-1
//! take keeps and camps. Here, on the REAL `devnet-playable-sbf` artefact (`PSF_SO_DEVNET_PLAYABLE`), in a
//! version-0x4804 season of each preset:
//! - World 4 (`S1_DEVNET_WORLD4`): every province of rings 0 and 1 opens under the table's OpenProvince limit (the
//!   units printed; no limit changed), (0,0) holds exactly the centre-free land the page's kernel draws
//!   (frontier-v3.wasm `generate_province_in`), which is not the Concord's;
//! - World 3's preset (`S1_DEVNET_TERRITORY`, the centre kept): (0,0) holds the older land, as before.

use frontier_abi::layout::province::province as PV;
use frontier_abi::v2::budgets::cu_limit_for;
use frontier_abi::v2::presets::{
    SeasonParamsV2, CENTRE_CONCORD, CENTRE_FREE, S1_DEVNET_TERRITORY, S1_DEVNET_WORLD4,
    TIE_ORDER_BEACON, TIE_ORDER_LOWEST_ID,
};
use frontier_abi::v2::tags::Ix;
use permutation_frontier_svm_tests::chain::{expect_lands, program_id, repo_root, Build, Chain};
use permutation_frontier_svm_tests::world::{params_v2_for, World};
use permutation_rules::frontier::geometry::ProvinceCoord;
use permutation_rules::frontier::terrain;

const LANE_VERSION: u16 = 0x4804;

fn devnet_so() -> Vec<u8> {
    let path = std::env::var("PSF_SO_DEVNET_PLAYABLE")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|_| {
            repo_root().join(
                "permutation-frontier/target/deploy-devnet-playable-sbf/permutation_frontier.so",
            )
        });
    std::fs::read(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// A created, seeded 0x4804 season of `p` with its genesis rings' seeds (no province opened yet).
fn season(c: &mut Chain, id: u64, p: SeasonParamsV2) -> World {
    let mut p = params_v2_for(c, p);
    p.base.program_version = LANE_VERSION;
    let w = World::with_v2(c, id, p);
    expect_lands(w.announce(c), "AnnounceSeason (0x4804)");
    expect_lands(w.create(c), "CreateSeason (0x4804)");
    expect_lands(w.init_logs(c), "InitBeaconLogs");
    for f in 0..6 {
        expect_lands(w.init_shards(c, f), "InitShards");
    }
    expect_lands(w.consume_genesis(c), "ConsumeGenesisSeed");
    let g = w.genesis_ts();
    if c.now < g {
        c.set_time(g);
    }
    w.open_genesis_rings(c);
    w
}

/// The Province's stored terrain bytes.
fn stored(c: &Chain, w: &World, p: i32, q: i32) -> Vec<u8> {
    c.data(&w.a.province(p, q))[PV::TERRAIN..PV::TERRAIN + PV::TILES].to_vec()
}

fn bytes_of(t: &terrain::ProvinceTerrain) -> Vec<u8> {
    t.terrain.iter().map(|x| *x as u8).collect()
}

const RINGS_0_1: [(i16, i16); 7] = [(0, 0), (1, 0), (0, 1), (-1, 1), (-1, 0), (0, -1), (1, -1)];

#[test]
fn world4_opens_rings_0_and_1_as_land_within_the_openprovince_limit() {
    let mut c = Chain::with_program(Build::Release, &devnet_so(), program_id());
    let w = season(&mut c, 4, S1_DEVNET_WORLD4);
    let sd = c.data(&w.a.season);
    let cq = frontier_abi::v2::presets::ConquestParams::of_season(&sd).expect("conquest params");
    assert_eq!(
        cq.centre, CENTRE_FREE,
        "World 4's Season stores byte 81 = 1"
    );
    assert_eq!(
        cq.tie_order, TIE_ORDER_BEACON,
        "World 4's Season stores byte 87 = 1 (R5a)"
    );
    let limit = u64::from(cu_limit_for(LANE_VERSION, Ix::OpenProvince));
    let mut max = 0;
    for (p, q) in RINGS_0_1 {
        let l = expect_lands(w.open_province(&mut c, p, q), "OpenProvince (centre-free)");
        assert!(
            l.cu < limit,
            "OpenProvince ({p},{q}): {} CU of {limit}",
            l.cu
        );
        eprintln!("world4-centre CU OpenProvince ({p},{q}): {}", l.cu);
        max = max.max(l.cu);
    }
    eprintln!("world4-centre CU OpenProvince rings 0-1 max: {max} (limit {limit})");
    let seed0 = w.ring_seed_of(&c, 0);
    let origin = ProvinceCoord::new(0, 0);
    let free = terrain::generate_province_in(&seed0, origin, true);
    let older = terrain::generate_province(&seed0, origin);
    assert_ne!(
        bytes_of(&free),
        bytes_of(&older),
        "the centre-free (0,0) is not the Concord's land"
    );
    assert_eq!(
        stored(&c, &w, 0, 0),
        bytes_of(&free),
        "(0,0) holds the page kernel's centre-free land"
    );
    let seed1 = w.ring_seed_of(&c, 1);
    for (p, q) in &RINGS_0_1[1..] {
        let pc = ProvinceCoord::new(i32::from(*p), i32::from(*q));
        assert_eq!(
            stored(&c, &w, pc.p, pc.q),
            bytes_of(&terrain::generate_province(&seed1, pc)),
            "ring 1 ({p},{q}) is the same land in either season"
        );
    }
}

#[test]
fn world3_preset_keeps_the_centre_and_its_older_land_at_0_0() {
    let mut c = Chain::with_program(Build::Release, &devnet_so(), program_id());
    let w = season(&mut c, 3, S1_DEVNET_TERRITORY);
    let sd = c.data(&w.a.season);
    let cq = frontier_abi::v2::presets::ConquestParams::of_season(&sd).expect("conquest params");
    assert_eq!(
        cq.centre, CENTRE_CONCORD,
        "world 3's preset keeps the centre"
    );
    assert_eq!(
        cq.tie_order, TIE_ORDER_LOWEST_ID,
        "world 3's preset keeps byte 87 = 0"
    );
    expect_lands(
        w.open_province(&mut c, 0, 0),
        "OpenProvince (0,0), with the centre",
    );
    let seed0 = w.ring_seed_of(&c, 0);
    assert_eq!(
        stored(&c, &w, 0, 0),
        bytes_of(&terrain::generate_province(
            &seed0,
            ProvinceCoord::new(0, 0)
        )),
        "(0,0) holds the older land in a season with the centre"
    );
}
