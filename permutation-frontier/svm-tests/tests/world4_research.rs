//! world4-build (owner 2026-12-18 item 5, Q-W4B-6 (a): a PASS-capable check for every instruction world 4's program
//! has and world 3's has not, before the deploy). World 3 runs `.so` 245ce1ab (main 169dd9f2a); the world-4
//! devnet-playable build adds exactly the research instructions (#375 research, #507–#535 eras 2/3 V2):
//!
//! | instruction | signer |
//! |---|---|
//! | 0xDB op 1 WideStartResearch | the Season authority |
//! | 0xDB op 3 WideSetResearchRule (V1 → V2, one way) | the Season authority |
//! | 0xDB op 2 WidePauseResearch (pause, resume) | the Season authority |
//! | 0xDA op 8 WidePledge | the village owner's wallet |
//! | 0xDC op 15 WideResearchSettle | anyone (class D) |
//! | 0xDC op 16 WideResearchApply | anyone (class D) |
//!
//! Each runs here on the REAL `devnet-playable-sbf` artefact (`PSF_SO_DEVNET_PLAYABLE`, else the build script's
//! output) in a version-0x4804 season from world 4's preset `S1_DEVNET_WORLD4` (world4-centre: the paced preset with no centre), lands, does what it says
//! (records read back), and stays under the compute the lane's clients request (1,400,000, the `WIDE` profile below;
//! every devnet wide client asks that) with the measured units printed (`PSF_CU_LOG` style lines on stderr). No
//! on-chain limit is changed.
//!
//! Crafted (as `verify_pr70_wide_claim.rs`): the two players' Citizens and final first homes (`craft_estate`), their
//! science stores (`enrich`) and their research byte's REBASED bit (so the test need not wait for science made after
//! the start: `rebase` is the program's Q-RS-3 (b) cut, covered by the host tests in `wide_research`).
//! Not reached here: a wide village's own pledge (the same handler; a final wide Holding is the other `village` arm),
//! fortification's keep registration (Apply's optional Province).

use frontier_abi::addr::AddrCtx;
use frontier_abi::layout::player::holding as H;
use frontier_abi::v2::presets::{SeasonParamsV2, S1_DEVNET_WORLD4};
use frontier_abi::world_index::research::{
    self as wre, NationResearch, ResearchRule, ResearchWorld,
};
use frontier_abi::world_index::wide_ix as wix;
use permutation_frontier_svm_tests::chain::{
    assert_code, expect_lands, program_id, repo_root, Build, Chain, Profile, SendResult,
};
use permutation_frontier_svm_tests::world::holding::Estate;
use permutation_frontier_svm_tests::world::{params_v2_for, World};
use permutation_frontier_svm_tests::FrontierError as E;
use permutation_frontier_svm_tests::{AccountMeta, Address, Instruction, Signer};
use permutation_rules::frontier::research::VillageResearch;

const LANE_VERSION: u16 = 0x4804;
const BELL: i64 = 600;
/// The compute every devnet wide client requests (verify_pr70's `WIDE`).
const CU_REQUESTED: u64 = 1_400_000;
const WIDE: Profile = Profile {
    cu_limit: Some(CU_REQUESTED as u32),
    cu_price: 0,
    loaded_limit: None,
    heap: None,
};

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

fn lane_season(c: &mut Chain, id: u64, p: SeasonParamsV2) -> World {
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
    for d in 0..=w.genesis_ring() as u32 {
        w.open_provinces(c, d, None);
    }
    w
}

fn ctx(w: &World) -> AddrCtx {
    AddrCtx {
        season: w.a.season.to_bytes(),
        program: w.a.program.to_bytes(),
    }
}
fn addr(b: [u8; 32]) -> Address {
    Address::new_from_array(b)
}
fn ro(k: Address) -> AccountMeta {
    AccountMeta::new_readonly(k, false)
}
fn rw(k: Address) -> AccountMeta {
    AccountMeta::new(k, false)
}
fn world_key(w: &World) -> Address {
    addr(wre::world_address(&ctx(w)))
}
fn nation_key(w: &World, f: u8) -> Address {
    addr(wre::nation_address(&ctx(w), f))
}
fn nations(w: &World) -> Vec<AccountMeta> {
    (0..wre::NATIONS).map(|f| rw(nation_key(w, f))).collect()
}
fn ix(w: &World, accounts: Vec<AccountMeta>, data: Vec<u8>) -> Instruction {
    Instruction {
        program_id: w.a.program,
        accounts,
        data,
    }
}

fn start(c: &mut Chain, w: &World, rule: u8, start_bell: u32) -> SendResult {
    let mut m = vec![
        AccountMeta::new(w.authority.pubkey(), true),
        ro(w.a.season),
        rw(world_key(w)),
    ];
    m.extend(nations(w));
    m.push(ro(Address::new_from_array([0; 32])));
    let i = ix(
        w,
        m,
        wix::StartResearch { rule, start_bell }.to_bytes().to_vec(),
    );
    c.send_with(&WIDE, &[i], &[&w.authority])
}

fn set_rule(c: &mut Chain, w: &World, rule: u8) -> SendResult {
    let mut m = vec![
        AccountMeta::new_readonly(w.authority.pubkey(), true),
        ro(w.a.season),
        rw(world_key(w)),
    ];
    m.extend(nations(w));
    let i = ix(w, m, wix::SetResearchRule { rule }.to_bytes().to_vec());
    c.send_with(&WIDE, &[i], &[&w.authority])
}

fn pause(c: &mut Chain, w: &World, paused: u8) -> SendResult {
    let m = vec![
        AccountMeta::new_readonly(w.authority.pubkey(), true),
        ro(w.a.season),
        rw(world_key(w)),
    ];
    let i = ix(w, m, wix::PauseResearch { paused }.to_bytes().to_vec());
    c.send_with(&WIDE, &[i], &[&w.authority])
}

fn pledge(c: &mut Chain, w: &World, e: &Estate, tech: u8, amount: u32) -> SendResult {
    let wallet = e.wallet.pubkey();
    let m = vec![
        AccountMeta::new_readonly(wallet, true),
        AccountMeta::new(wallet, true),
        ro(w.a.season),
        rw(e.citizen),
        rw(e.holding),
        rw(world_key(w)),
        rw(nation_key(w, e.faction)),
    ];
    let i = ix(w, m, wix::Pledge { tech, amount }.to_bytes().to_vec());
    c.send_with(&WIDE, &[i], &[&e.wallet])
}

fn settle(c: &mut Chain, w: &World, faction: u8, tech: u8) -> SendResult {
    let m = vec![
        AccountMeta::new(w.keeper.pubkey(), true),
        ro(w.a.season),
        rw(world_key(w)),
        rw(nation_key(w, faction)),
    ];
    let i = ix(w, m, wix::ResearchSettle { tech }.to_bytes().to_vec());
    c.send_with(&WIDE, &[i], &[&w.keeper])
}

fn apply(c: &mut Chain, w: &World, e: &Estate) -> SendResult {
    let m = vec![
        AccountMeta::new(w.keeper.pubkey(), true),
        ro(w.a.season),
        ro(world_key(w)),
        ro(nation_key(w, e.faction)),
        rw(e.holding),
        rw(e.citizen),
    ];
    let i = ix(w, m, wix::ResearchApply.to_bytes().to_vec());
    c.send_with(&WIDE, &[i], &[&w.keeper])
}

fn world_rec(c: &Chain, w: &World) -> ResearchWorld {
    ResearchWorld::read(&c.data(&world_key(w))).expect("the research world record")
}
fn nation_rec(c: &Chain, w: &World, f: u8) -> NationResearch {
    NationResearch::read(&c.data(&nation_key(w, f))).expect("a nation research record")
}
fn mask(c: &Chain, e: &Estate) -> VillageResearch {
    let d = c.data(&e.holding);
    let o = frontier_abi::v2::layout::player::holding::RSV_1258;
    VillageResearch::from_le([d[o], d[o + 1]])
}

/// Landed, under the requested compute; the units go to stderr (and the summary).
fn measured(r: SendResult, what: &str, rows: &mut Vec<(String, u64)>) {
    let l = expect_lands(r, what);
    assert!(
        l.cu < CU_REQUESTED,
        "{what}: {} CU is not under the requested {CU_REQUESTED}",
        l.cu
    );
    eprintln!("world4-research CU {what}: {}", l.cu);
    rows.push((what.to_string(), l.cu));
}

#[test]
fn world4_research_instructions_land_on_the_world4_so_within_the_requested_compute() {
    let mut c = Chain::with_program(Build::Release, &devnet_so(), program_id());
    let p = S1_DEVNET_WORLD4;
    let w = lane_season(&mut c, 4, p);
    c.advance(BELL);
    let bell = w.now_bell(&c);
    // Two players of different nations, final first homes in the genesis rings (crafted, as verify_pr70).
    let a = w.craft_estate(&mut c, "w4-a", 0, (3, 0), 0);
    let b = w.craft_estate(&mut c, "w4-b", 1, (3, 1), 0);
    for e in [&a, &b] {
        c.edit(&e.holding, |d| d[H::ORDER] = 1);
        w.enrich(&mut c, e, 10_000);
        let o = frontier_abi::v2::layout::player::holding::RSV_1258;
        let m = VillageResearch::new(0, e.faction, true).to_le();
        c.edit(&e.holding, |d| d[o..o + 2].copy_from_slice(&m));
    }
    let mut rows = vec![];

    // Before the start: no record, every op refused (world 3's state on this program).
    assert!(
        pledge(&mut c, &w, &a, 0, 10).is_err(),
        "no research before the start"
    );
    // A V2 start is refused: the program starts V1 only, V2 is the one-way switch.
    assert_code(start(&mut c, &w, ResearchRule::V2 as u8, bell), E::BadData);

    measured(
        start(&mut c, &w, ResearchRule::V1 as u8, bell),
        "WideStartResearch",
        &mut rows,
    );
    assert_eq!(world_rec(&c, &w).rule, ResearchRule::V1);
    measured(
        set_rule(&mut c, &w, ResearchRule::V2 as u8),
        "WideSetResearchRule V2",
        &mut rows,
    );
    assert_eq!(world_rec(&c, &w).rule, ResearchRule::V2);
    for f in 0..wre::NATIONS {
        assert_eq!(nation_rec(&c, &w, f).rule, ResearchRule::V2, "nation {f}");
    }
    c.advance(1);
    assert!(
        set_rule(&mut c, &w, ResearchRule::V1 as u8).is_err(),
        "one way only"
    );

    measured(pause(&mut c, &w, 1), "WidePauseResearch pause", &mut rows);
    assert!(world_rec(&c, &w).paused);
    assert_code(pledge(&mut c, &w, &a, 0, 10), E::TooEarly);
    c.advance(1);
    measured(pause(&mut c, &w, 0), "WidePauseResearch resume", &mut rows);
    assert!(!world_rec(&c, &w).paused);

    // Nation 0 pledges short of tech 0's era-1 cost (300); nation 1 pledges the whole cost and learns it at once
    // (inside the Pledge). The discount nation 1's learning gives nation 0 then lets a Settle teach nation 0.
    c.advance(1);
    measured(
        pledge(&mut c, &w, &a, 0, 250),
        "WidePledge (short)",
        &mut rows,
    );
    assert_eq!(nation_rec(&c, &w, 0).known & 1, 0, "250 < 300: not learned");
    measured(
        pledge(&mut c, &w, &b, 0, 300),
        "WidePledge (learns)",
        &mut rows,
    );
    assert_eq!(
        nation_rec(&c, &w, 1).known & 1,
        1,
        "nation 1 learned tech 0"
    );
    c.advance(BELL);
    measured(settle(&mut c, &w, 0, 0), "WideResearchSettle", &mut rows);
    assert_eq!(
        nation_rec(&c, &w, 0).known & 1,
        1,
        "the discount taught nation 0 tech 0"
    );
    c.advance(1);
    assert!(
        settle(&mut c, &w, 0, 0).is_err(),
        "a known tech settles once"
    );

    // Apply copies the nation's techs into each village's research byte.
    measured(
        apply(&mut c, &w, &a),
        "WideResearchApply (nation 0)",
        &mut rows,
    );
    measured(
        apply(&mut c, &w, &b),
        "WideResearchApply (nation 1)",
        &mut rows,
    );
    for e in [&a, &b] {
        let n = nation_rec(&c, &w, e.faction);
        assert_eq!(mask(&c, e), VillageResearch::new(n.known, e.faction, true));
    }

    let max = rows.iter().map(|r| r.1).max().unwrap();
    eprintln!(
        "world4-research summary (CU requested {CU_REQUESTED}): {}; max {max}",
        rows.iter()
            .map(|(k, v)| format!("{k} {v}"))
            .collect::<Vec<_>>()
            .join(", ")
    );
}
