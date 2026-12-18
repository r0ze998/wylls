//! `permutation-frontier`: the Wylls M1 program (M1 contract
//! §0–§6; new program id, SBPF v2, no money, no MagicBlock).
//!
//! Two layers, split by the `program` feature (on by default):
//!
//! | layer | modules | built |
//! |---|---|---|
//! | pure | [`error`], [`ix`], [`addr`], [`clock`], [`events`], [`evidence`], [`heap`], [`layout`], [`crypto`], [`markers`] | always (`--no-default-features` too) |
//! | program | `init`, `prologue`, `proc`, [`dispatch`] and the entrypoint | feature `program` |
//!
//! The pure layer never touches an `AccountInfo`, a sysvar or a syscall
//! other than the hashing and BLS12-381 ones (which are stubs on the host),
//! so the LiteSVM suite, `frontier-node` and host tests can link it. Account
//! layouts, tags, instruction data, error codes and PS2 log records come
//! from `frontier-abi` (I-03, I-55); the rules come from
//! `permutation-rules::frontier`.
//!
//! Code rules (§3.3): no `unwrap`/`expect`/`panic!` outside tests (the
//! crate denies the clippy lints), checked arithmetic (overflow checks are
//! on in the release profile, `Overflow` 19 where a code is wanted), no
//! borsh on hot paths, exact account lists checked first, never
//! `CreateAccount*`, never a caller-supplied bump, every keyed address a
//! reader trusts recomputed.
//!
//! Wave 2 (W2-A) implements the lifecycle and beacon instructions of §5.7
//! and §5.8 listed in `docs/frontier/m1/W2-A-NOTES.md`; every other tag is
//! dispatched to its area file in [`proc`](crate::proc), where it returns
//! `NotImplemented` (99) until its wave-3/4 unit hands it in.
//!
//! **MC "Contested Ground" (conquest contract v1.3, Wave 2):** this crate
//! is the **ABI v2 program**. It dispatches on `frontier_abi::v2::Ix`,
//! embeds `RULESET_HASH_V2` and `PROGRAM_VERSION` 2, creates every chained
//! account with `layout_version = 2` and every Province at 4,736 B (the
//! conquest block), and refuses M1 seasons. CQ2-A: the plumbing,
//! CreateSeason v2, rings and provinces (keeps, genesis Free Cities),
//! FoldOccupancy, outposts (FileOutpost, SettleTicket slots 2–3),
//! ReleaseDormant (S3), the capture lock on the resident actions, Train's
//! `train_v2`, Reveal and SettleExplore; CQ2-B the conquest step in the
//! resolve and skip; CQ2-C the conquest instructions.

#![allow(unexpected_cfgs)]
#![cfg_attr(
    not(test),
    deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)
)]

// Unallocated wide ABI must not become a deployable SBF binary. Host-only
// until complete lifecycle, ruleset and allocation have been reviewed.
// The one exception is the isolated localnet lane below (dedicated id,
// marker and build script); every other wide SBF build stays refused.
// The devnet build of the playable lane (`devnet-playable-sbf`, owner
// decision B7) is the second exception: the same code, its own marker and
// build script, no dedicated id.
#[cfg(all(
    target_os = "solana",
    feature = "wide-world-experimental",
    not(feature = "localnet-expedition-sbf"),
    not(feature = "devnet-playable-sbf")
))]
compile_error!("wide-world-experimental is a host-only draft, not deployable");
// The localnet SBF lane uses the real SBF syscalls only: no host proof,
// native-crypto, oracle, test-beacon, trace or other preview substitutes.
#[cfg(all(
    feature = "localnet-expedition-sbf",
    any(
        feature = "public-proof-tests",
        feature = "native-crypto-tests",
        feature = "oracle",
        feature = "test-beacon",
        feature = "trace",
        feature = "runtime-contract-tests"
    )
))]
compile_error!("localnet-expedition-sbf cannot combine with host proof, crypto, oracle, beacon or trace features");
// The devnet playable build: real SBF syscalls only (the same refusals as the
// localnet lane), and never a localnet lane (its id check and markers) too.
#[cfg(all(
    feature = "devnet-playable-sbf",
    any(
        feature = "public-proof-tests",
        feature = "native-crypto-tests",
        feature = "oracle",
        feature = "test-beacon",
        feature = "trace",
        feature = "runtime-contract-tests"
    )
))]
compile_error!(
    "devnet-playable-sbf cannot combine with host proof, crypto, oracle, beacon or trace features"
);
#[cfg(all(feature = "devnet-playable-sbf", feature = "localnet-expedition-sbf"))]
compile_error!("devnet-playable-sbf and the localnet lanes are separate artefacts");
// ⑳ (owner decisions t351u/t353u: NFT residents are a devnet DRY RUN only):
// the deployable devnet playable build never carries the NFT resident
// instructions; ⑳'s devnet candidate is `build-frontier.sh --features
// nft-experimental` (deployable no, `dry-run.mjs --nft-resident`).
#[cfg(all(feature = "devnet-playable-sbf", feature = "nft-experimental"))]
compile_error!(
    "devnet-playable-sbf does not carry the NFT resident instructions (nft-experimental)"
);

// The conquest kinds 12–18 never reach an SBF artefact except through the
// dedicated localnet conquest lane, so an expedition-lane, devnet (P14 b, the
// guard at the end of this file) or any other SBF build can never accept them
// without carrying PSF_LOCALNET_CONQUEST_SBF_BUILD.
#[cfg(all(
    target_os = "solana",
    feature = "conquest-dispatch-experimental",
    not(feature = "localnet-conquest-sbf")
))]
compile_error!("conquest-dispatch-experimental on SBF requires localnet-conquest-sbf (a marker and build script)");
#[cfg(all(
    feature = "localnet-conquest-sbf",
    not(feature = "localnet-expedition-sbf")
))]
compile_error!("localnet-conquest-sbf extends the localnet-expedition-sbf lane only");

#[cfg(all(
    feature = "expedition-dispatch-experimental",
    not(feature = "coexist-experimental"),
    any(
        feature = "rights-experimental",
        feature = "capacity-preview",
        feature = "custody-preview"
    )
))]
compile_error!("expedition-dispatch-experimental has an isolated host-only program version");
// ⑳ (owner decision 2026-11-18 18:26 JST): NFT residents join the
// expedition revision under their own version 0xC804 (host, and on SBF only
// through the dedicated NFT lane with its marker and build script).
#[cfg(all(
    target_os = "solana",
    feature = "nft-experimental",
    feature = "localnet-expedition-sbf",
    not(feature = "localnet-nft-sbf")
))]
compile_error!("nft-experimental on the localnet SBF lane requires localnet-nft-sbf (its marker and build script)");

// Public-fixture proof arithmetic is confined to host unit tests. It must
// never enable the separate native gameplay experiment or another beacon.
#[cfg(all(target_os = "solana", feature = "public-proof-tests"))]
compile_error!("public-proof-tests is host-test-only, not deployable");
#[cfg(all(
    feature = "public-proof-tests",
    any(
        feature = "native-crypto-tests",
        feature = "test-beacon",
        feature = "oracle"
    )
))]
compile_error!("public-proof-tests cannot combine with native-crypto-tests, test-beacon or oracle");

extern crate alloc;

pub mod addr;
pub mod clock;
pub mod crypto;
pub mod error;
pub mod events;
pub mod evidence;
pub mod heap;
pub mod ix;
pub mod layout;
pub mod markers;

#[cfg(feature = "program")]
pub mod init;
#[cfg(feature = "nft-experimental")]
mod nft_registration;
#[cfg(feature = "program")]
pub mod proc;
#[cfg(feature = "program")]
pub mod prologue;
#[cfg(feature = "program")]
pub mod resident_binding;
#[cfg(all(test, feature = "nft-experimental"))]
mod resident_runtime_tests;
// Key-free host harness of map growth through the real `dispatch`: the
// dispersed first home and its release (PlaceHome, ReleaseDormant) and the
// growing map (FoldOccupancy, ExtendFrontier, OpenRing, OpenProvince;
// `map_growth_expansion_*`). A separate module so a run can be filtered to
// `map_growth_runtime_tests::`. Under `wide-world-experimental` it also
// hosts the wide land harness as a child module (`wide_land::`).
#[cfg(all(test, feature = "program"))]
mod map_growth_runtime_tests;

pub use error::{CqError, Error, FrontierError, R};

/// The ruleset hash this binary enforces (§3.2): every instruction that
/// reads a Created or later Season compares it with `Season.ruleset_hash`.
///
/// **MC (conquest contract §3.13, §5.1; Wave 2):** the program is the v2
/// program: it embeds `RULESET_HASH_V2` (`b6dd0f3f…8274`, A-28), so it
/// refuses every M1 Season (`RulesetMismatch`) and an M1 program refuses
/// every MC Season. M1 seasons keep the M1 release `.so` (`d85e1bd7…2281`).
///
/// **S1 (redesign stage 1, the arms economy):** the program is the S1
/// program: it embeds `RULESET_HASH_V3` and writes `program_version` 4, so
/// it refuses every MC Season and an MC program refuses every S1 Season
/// (redesign 30, J5: stage 1 runs in a new season). MC seasons keep the MC
/// release `.so`.
///
/// **Custody preview (workstream 10, feature `custody-preview`):** the
/// binary is a different program: it embeds `RULESET_HASH_V4` and writes
/// `program_version` 5, so it refuses every S1 Season, and dispatches the
/// custody tags 0xC2–0xCC, which the S1 build refuses (`BadData`). Hash,
/// version and dispatch switch together; there is no build that runs
/// custody under the S1 hash.
#[cfg(not(feature = "custody-preview"))]
pub const RULESET_HASH: [u8; 32] = frontier_abi::v2::presets::RULESET_HASH_V3;
#[cfg(feature = "custody-preview")]
pub const RULESET_HASH: [u8; 32] = frontier_abi::v2::presets::RULESET_HASH_V4;

/// The MC program's ruleset hash (`5fbaf678…1a8b`), for the record and the
/// tests that show an MC Season is refused.
pub const RULESET_HASH_MC: [u8; 32] = frontier_abi::v2::presets::RULESET_HASH_V2;

/// M1's ruleset hash (`72c6b583…4bd9`), for the record and the tests that
/// show an M1 Season is refused.
pub const RULESET_HASH_M1: [u8; 32] = frontier_abi::presets::RULESET_HASH;

/// The rules version CreateSeason writes (`RULES_VERSION_FRONTIER_V3` 12,
/// the S1 rules).
#[cfg(not(feature = "custody-preview"))]
pub const RULES_VERSION: u16 = frontier_abi::v2::presets::RULES_VERSION_S1;
#[cfg(feature = "custody-preview")]
pub const RULES_VERSION: u16 = frontier_abi::v2::presets::RULES_VERSION_CUSTODY;

/// `sha256` of the beacon public key this binary verifies against: the
/// quicknet group key, or the local test key in a `test-beacon` build
/// (I-53). CreateSeason refuses parameters naming another key.
pub const QUICKNET_PK_HASH: [u8; 32] = crypto::quick::PK_HASH;

/// Program version written by CreateSeason's parameters and logged; bumped
/// with every deployable change. Version 3 integrates first homes and
/// authoritative province-time scoring on the conquest layout (version 2);
/// version 4 is the S1 program (the arms economy on the same layout).
#[cfg(all(
    not(feature = "custody-preview"),
    not(feature = "expedition-dispatch-experimental")
))]
pub const PROGRAM_VERSION: u16 = frontier_abi::v2::presets::PROGRAM_VERSION_S1
    | if cfg!(feature = "nft-experimental") {
        0x8000
    } else {
        0
    }
    | if cfg!(feature = "wide-world-experimental") {
        0x4000
    } else {
        0
    }
    | if cfg!(feature = "rights-experimental") {
        frontier_abi::v2::rights::RIGHTS_EXPERIMENTAL_VERSION_BIT
    } else {
        0
    }
    | capacity_bit();
#[cfg(all(
    feature = "expedition-dispatch-experimental",
    not(feature = "nft-experimental"),
    not(feature = "coexist-experimental")
))]
pub const PROGRAM_VERSION: u16 = frontier_abi::world_index::expedition_dispatch_ix::PROGRAM_VERSION;
/// ⑳: the expedition revision with NFT residents (0xC804, provisional).
#[cfg(all(
    feature = "expedition-dispatch-experimental",
    feature = "nft-experimental"
))]
pub const PROGRAM_VERSION: u16 =
    frontier_abi::world_index::expedition_dispatch_ix::RESIDENT_PROGRAM_VERSION;

/// The only program id the `localnet-expedition-sbf` lane runs under. Not a
/// keypair's public key; production ids come from deploy keypairs and are
/// never this value.
pub const LOCALNET_EXPEDITION_PROGRAM_ID: [u8; 32] = [0x45; 32];

/// `program_id` is the localnet lane's dedicated id (keeps its marker alive).
#[cfg(feature = "localnet-expedition-sbf")]
#[inline(always)]
pub fn localnet_identity_ok(program_id: &solana_program::pubkey::Pubkey) -> bool {
    markers::touch_localnet_expedition_sbf();
    program_id.to_bytes() == LOCALNET_EXPEDITION_PROGRAM_ID
}

#[cfg(all(test, feature = "localnet-expedition-sbf"))]
mod localnet_identity_tests {
    use solana_program::pubkey::Pubkey;

    #[test]
    fn only_the_dedicated_id_reaches_any_route() {
        let ok = Pubkey::new_from_array(super::LOCALNET_EXPEDITION_PROGRAM_ID);
        assert!(super::localnet_identity_ok(&ok));
        for other in [[0x12; 32], [0; 32], [0x44; 32]] {
            let p = Pubkey::new_from_array(other);
            assert!(!super::localnet_identity_ok(&p));
            // refused before any routing, whatever the bytes
            for data in [&[][..], &[0xda, 0xff, 0x02, 0x00], &[0x01]] {
                assert_eq!(
                    super::dispatch(&p, &[], data),
                    Err(super::FrontierError::BadAddress.into())
                );
            }
        }
    }
}
/// Custody remains a separate preview. No version is allocated for its
/// combination with NFT residents or the host-only wide writer.
#[cfg(all(feature = "custody-preview", not(feature = "coexist-experimental")))]
pub const PROGRAM_VERSION: u16 =
    frontier_abi::v2::presets::PROGRAM_VERSION_CUSTODY | capacity_bit();

/// Workstream 09's capacity preview (`capacity-preview`): the `0x1000` bit (provisional, workstream 4; ② rights has 0x2000)
/// (a proposal, `frontier_abi::capacity::CAPACITY_PREVIEW_VERSION_BIT`), so
/// a capacity build's Seasons are its own; with custody it is the custody
/// build's version with the bit (lots feed jobs there).
#[cfg(not(any(
    feature = "expedition-dispatch-experimental",
    feature = "coexist-experimental"
)))]
const fn capacity_bit() -> u16 {
    #[cfg(feature = "capacity-preview")]
    {
        frontier_abi::capacity::CAPACITY_PREVIEW_VERSION_BIT
    }
    #[cfg(not(feature = "capacity-preview"))]
    {
        0
    }
}
#[cfg(all(
    feature = "capacity-preview",
    feature = "rights-experimental",
    not(feature = "coexist-experimental")
))]
compile_error!("capacity-preview and rights-experimental together: the program version is undecided (workstream 4)");
#[cfg(all(feature = "capacity-preview", feature = "nft-experimental"))]
compile_error!("capacity-preview and nft-experimental together: the program version is undecided (workstream 4)");
#[cfg(all(
    feature = "capacity-preview",
    feature = "wide-world-experimental",
    not(feature = "coexist-experimental")
))]
compile_error!("capacity-preview and wide-world-experimental together: the program version is undecided (workstream 4)");
#[cfg(all(feature = "custody-preview", feature = "nft-experimental"))]
compile_error!("custody-preview and nft-experimental together: the program version is undecided (workstream 4)");
#[cfg(all(
    feature = "custody-preview",
    feature = "rights-experimental",
    not(feature = "coexist-experimental")
))]
compile_error!("custody-preview and rights-experimental together: the ruleset and program version are undecided (workstream 4)");
#[cfg(all(
    feature = "custody-preview",
    feature = "wide-world-experimental",
    not(feature = "coexist-experimental")
))]
compile_error!("custody-preview and wide-world-experimental together: the ruleset and program version are undecided");

/// Routes one instruction by its ABI v2 tag (M1 §5.5; MC contract §5.4:
/// M1's 51 tags, 0xA0–0xA3, 0xA5–0xA7 and S1's 0xB0–0xBE). Unknown and reserved tags
/// (0xA4, 0xA8–0xAF included) are `BadData`; ResolveClash exists only in
/// the `oracle` build.
#[cfg(feature = "program")]
pub fn dispatch(
    program_id: &solana_program::pubkey::Pubkey,
    accounts: &[solana_program::account_info::AccountInfo],
    data: &[u8],
) -> R<()> {
    // Isolated localnet lane: only under its dedicated program id, on every
    // path (before any routing).
    #[cfg(feature = "localnet-expedition-sbf")]
    if !localnet_identity_ok(program_id) {
        return Err(FrontierError::BadAddress.into());
    }
    #[cfg(feature = "nft-experimental")]
    if data
        .first()
        .is_some_and(|t| frontier_abi::resident_wire::is_resident_tag(*t))
    {
        return nft_registration::dispatch(program_id, accounts, data);
    }
    // Experimental wide land (provisional band 0xD6–0xDF): a default build
    // never reaches this arm and refuses the bytes as unknown tags below.
    #[cfg(feature = "wide-world-experimental")]
    if data
        .first()
        .is_some_and(|t| frontier_abi::world_index::wide_ix::is_draft_tag(*t))
    {
        return proc::wide::dispatch(program_id, accounts, data);
    }
    // Workstream 02-rights (proposal, `rights-experimental` only): the
    // workshop-stock swap Grant on the provisional tags 0xD0–0xD5. A
    // default build never reaches this arm and refuses the bytes as
    // unknown tags below.
    #[cfg(feature = "rights-experimental")]
    if data
        .first()
        .is_some_and(|t| frontier_abi::v2::rights::is_rights_tag(*t))
    {
        return proc::rights::dispatch(program_id, accounts, data);
    }
    // Workstream 09's capacity preview (band 0xF0–0xFD): a default build
    // never reaches this arm and refuses the bytes as unknown tags below.
    #[cfg(feature = "capacity-preview")]
    if data
        .first()
        .is_some_and(|t| frontier_abi::capacity::is_capacity_tag(*t))
    {
        return proc::capacity::dispatch(program_id, accounts, data);
    }
    // The land preview (provisional 0xCD/0xCE): a default build never
    // reaches this arm and refuses the bytes as unknown tags below.
    #[cfg(feature = "land-preview")]
    if data
        .first()
        .is_some_and(|t| frontier_abi::land_preview::is_land_tag(*t))
    {
        return proc::land::dispatch(program_id, accounts, data);
    }
    // ⑪(b) slice 5 (0xE8–0xED, `ext-lane-experimental`, localnet only):
    // a default build never reaches this arm and refuses the bytes as
    // unknown tags below.
    #[cfg(feature = "ext-lane-experimental")]
    if data
        .first()
        .is_some_and(|t| frontier_abi::ext_lane::is_ext_tag(*t))
    {
        return proc::ext::dispatch(program_id, accounts, data);
    }
    use frontier_abi::v2::Ix;
    use proc::*;
    markers::touch();
    heap::trace_checkpoint(0);
    let ix = frontier_abi::v2::ix::tag_of(data)?;
    let p = program_id;
    let a = accounts;
    let r = match ix {
        // §5.7 lifecycle
        Ix::AnnounceSeason => season::announce_season(p, a, data),
        Ix::CreateSeason => season::create_season(p, a, data),
        Ix::InitBeaconLogs => season::init_beacon_logs(p, a, data),
        Ix::InitShards => season::init_shards(p, a, data),
        Ix::ConsumeGenesisSeed => season::consume_genesis_seed(p, a, data),
        Ix::EndSeason => season::end_season(p, a, data),
        Ix::CloseSeason => season::close_season(p, a, data),
        Ix::AbortSeason => season::abort_season(p, a, data),
        Ix::SetWindowSchedule => season::set_window_schedule(p, a, data),
        // §5.8 beacons and archives
        Ix::PostAnchor => beacon::post_anchor(p, a, data),
        Ix::PostAnchorMulti => beacon::post_anchor_multi(p, a, data),
        Ix::PostSeed => beacon::post_seed(p, a, data),
        Ix::PostBeacon => beacon::post_beacon(p, a, data),
        Ix::ArchiveAnchors => beacon::archive_anchors(p, a, data),
        Ix::CloseSeedCache => beacon::close_seed_cache(p, a, data),
        // §5.9 rings and provinces
        Ix::OpenRing => map::open_ring(p, a, data),
        Ix::ConsumeRingSeed => map::consume_ring_seed(p, a, data),
        Ix::OpenProvince => map::open_province(p, a, data),
        Ix::FoldOccupancy => map::fold_occupancy(p, a, data),
        Ix::CloseProvince => map::close_province(p, a, data),
        // §5.9 citizens and land
        Ix::Join => citizen::join(p, a, data),
        Ix::SetSession => citizen::set_session(p, a, data),
        Ix::SetVigil => citizen::set_vigil(p, a, data),
        Ix::FileTicket => citizen::file_ticket(p, a, data),
        Ix::SettleTicket => citizen::settle_ticket(p, a, data),
        Ix::ReleaseDormant => citizen::release_dormant(p, a, data),
        Ix::CloseHolding => citizen::close_holding(p, a, data),
        Ix::CloseCitizen => citizen::close_citizen(p, a, data),
        Ix::PlaceHome => citizen::place_home(p, a, data),
        // §5.10 holdings and resident actions
        Ix::Harvest => holding::harvest(p, a, data),
        Ix::Build => holding::build(p, a, data),
        Ix::Train => holding::train(p, a, data),
        Ix::Explore => holding::explore(p, a, data),
        Ix::SettleExplore => holding::settle_explore(p, a, data),
        Ix::Muster => host::muster(p, a, data),
        Ix::Dissolve => host::dissolve(p, a, data),
        Ix::Garrison => host::garrison(p, a, data),
        Ix::DisbandStranded => host::disband_stranded(p, a, data),
        // §5.11 marches, reveals, transits
        Ix::Depart => host::depart(p, a, data),
        Ix::SettleDeparture => host::settle_departure(p, a, data),
        Ix::Reveal => reveal::reveal(p, a, data),
        Ix::SettleTransit => transit::settle_transit(p, a, data),
        Ix::SweepPoolOwed => transit::sweep_pool_owed(p, a, data),
        // §5.11 clashes
        Ix::GatherClash => clash::gather_clash(p, a, data),
        Ix::ResolveFromInputs => clash::resolve_from_inputs(p, a, data),
        Ix::ResolveClash => resolve_clash(p, a, data),
        Ix::SkipQuiet => clash::skip_quiet(p, a, data),
        Ix::CloseClashInputs => clash::close_clash_inputs(p, a, data),
        Ix::CloseArrivalDay => clash::close_arrival_day(p, a, data),
        Ix::CloseArrivalSlot => clash::close_arrival_slot(p, a, data),
        // §5.12 defence pool
        Ix::ClaimDefence => defence::claim_defence(p, a, data),
        // MC §5.5 (ABI v2): the conquest instructions (CQ2-C) and the
        // outposts (CQ2-A)
        Ix::DeclareSiege => conquest::declare_siege(p, a, data),
        Ix::SettleSiege => conquest::settle_siege(p, a, data),
        Ix::SettleCapture => conquest::settle_capture(p, a, data),
        Ix::FileOutpost => citizen::file_outpost(p, a, data),
        // S1 has no March folds (map growth R3-A,
        // `docs/frontier/map-growth/keeper-load-rules.ja.md` §5): the S1
        // score is the Provinces' territory, and a fold would wake every
        // resting Province each game hour. The tag stays in the ABI; this
        // program refuses it as it refuses a reserved tag.
        Ix::FoldMarch => Err(FrontierError::BadData.into()),
        Ix::RetireHost => conquest::retire_host(p, a, data),
        Ix::CloseMarch => conquest::close_march(p, a, data),
        // S1 (stage 1b): vaults and caravans.
        Ix::BuildVault => caravan::build_vault(p, a, data),
        Ix::SendCaravan => caravan::send_caravan(p, a, data),
        Ix::SettleCaravan => caravan::settle_caravan(p, a, data),
        Ix::RaidCaravan => caravan::raid_caravan(p, a, data),
        Ix::SeizeVault => caravan::seize_vault(p, a, data),
        Ix::CloseVault => caravan::close_vault(p, a, data),
        Ix::DefaultRaid => caravan::default_raid(p, a, data),
        // S1 (stages 1d, 1e): structures.
        Ix::BuildStructure => structure::build_structure(p, a, data),
        Ix::SeizeStructure => structure::seize_structure(p, a, data),
        Ix::CloseStructure => structure::close_structure(p, a, data),
        Ix::FortGarrison => structure::fort_garrison(p, a, data),
        // S1 (stage 1e): nations.
        Ix::Propose => nation::propose(p, a, data),
        Ix::Vote => nation::vote(p, a, data),
        Ix::SettleProposal => nation::settle_proposal(p, a, data),
        // S1 (stage 1e): domestic raids.
        Ix::RaidDomestic => caravan::raid_domestic(p, a, data),
        // S1 (map growth): a resting Province in closed form.
        Ix::FastForward => clash::fast_forward(p, a, data),
        Ix::ExtendFrontier => map::extend_frontier(p, a, data),
        // Custody (workstream 10): the `custody-preview` build only; the
        // S1 build refuses the tags as it refuses a reserved tag.
        Ix::OpenLot
        | Ix::SetLotQuota
        | Ix::DepositLot
        | Ix::SetLotOrder
        | Ix::RevokeLotOrder
        | Ix::ShipLot
        | Ix::SettleCustody
        | Ix::ConsumeLot
        | Ix::ReconcileLot
        | Ix::CloseLot
        | Ix::WithdrawLot => custody_dispatch(ix, p, a, data),
    };
    heap::trace_checkpoint(0xffff);
    r
}

/// The custody instructions (feature `custody-preview`); `BadData` in every
/// other build.
#[cfg(feature = "program")]
fn custody_dispatch(
    ix: frontier_abi::v2::tags::Ix,
    p: &solana_program::pubkey::Pubkey,
    a: &[solana_program::account_info::AccountInfo],
    d: &[u8],
) -> R<()> {
    #[cfg(feature = "custody-preview")]
    {
        use frontier_abi::v2::tags::Ix;
        use proc::custody;
        match ix {
            Ix::OpenLot => custody::open_lot(p, a, d),
            Ix::SetLotQuota => custody::set_lot_quota(p, a, d),
            Ix::DepositLot => custody::deposit_lot(p, a, d),
            Ix::SetLotOrder => custody::set_lot_order(p, a, d),
            Ix::RevokeLotOrder => custody::revoke_lot_order(p, a, d),
            Ix::ShipLot => custody::ship_lot(p, a, d),
            Ix::SettleCustody => custody::settle_custody(p, a, d),
            Ix::ConsumeLot => custody::consume_lot(p, a, d),
            Ix::ReconcileLot => custody::reconcile_lot(p, a, d),
            Ix::CloseLot => custody::close_lot(p, a, d),
            Ix::WithdrawLot => custody::withdraw_lot(p, a, d),
            _ => Err(FrontierError::BadData.into()),
        }
    }
    #[cfg(not(feature = "custody-preview"))]
    {
        let _ = (ix, p, a, d);
        Err(FrontierError::BadData.into())
    }
}

/// ResolveClash (0x62) exists only in the `oracle` build (tests); in every
/// other build the tag is unknown data.
#[cfg(feature = "program")]
fn resolve_clash(
    p: &solana_program::pubkey::Pubkey,
    a: &[solana_program::account_info::AccountInfo],
    d: &[u8],
) -> R<()> {
    #[cfg(feature = "oracle")]
    {
        proc::clash::resolve_clash(p, a, d)
    }
    #[cfg(not(feature = "oracle"))]
    {
        let _ = (p, a, d);
        Err(FrontierError::BadData.into())
    }
}

#[cfg(all(
    feature = "program",
    target_os = "solana",
    not(feature = "no-entrypoint")
))]
mod entrypoint {
    use solana_program::{account_info::AccountInfo, entrypoint::ProgramResult, pubkey::Pubkey};

    solana_program::entrypoint!(process_instruction);

    fn process_instruction(
        program_id: &Pubkey,
        accounts: &[AccountInfo],
        data: &[u8],
    ) -> ProgramResult {
        crate::dispatch(program_id, accounts, data).map_err(Into::into)
    }
}

// TEST-only localnet wide->wide march (Cargo.toml `localnet-wide-depart`):
// only inside the isolated localnet lane (its program-id check), never in
// the devnet build. Appended at the end so no earlier line moves.
#[cfg(all(
    feature = "localnet-wide-depart",
    not(feature = "localnet-expedition-sbf")
))]
compile_error!("localnet-wide-depart is the localnet lane's only (localnet-land-sbf)");
#[cfg(all(feature = "localnet-wide-depart", feature = "devnet-playable-sbf"))]
compile_error!("localnet-wide-depart never enters the devnet-playable build");

// ②+⑨+⑩ in one LOCAL build (2026-11-20, workstream 4's allocation rev 8,
// `frontier_abi::feature_registry`; provisional): `coexist-experimental`
// carries rights, capacity and custody together under one exact version,
// 0x3005 on S1 (host) or 0x7805 on the playable lane (the localnet land lane
// plus the three, `localnet-coexist-sbf`). Custody's kernel is in the ruleset
// hash, so the build embeds `RULESET_HASH_V4` (the custody arm above). Never
// with NFT residents, never in the devnet build, and on SBF only through the
// dedicated localnet lane (program id [0x45; 32], its marker and build script).
#[cfg(all(
    feature = "coexist-experimental",
    not(feature = "expedition-dispatch-experimental")
))]
pub const PROGRAM_VERSION: u16 = frontier_abi::feature_registry::COEXIST_S1_VERSION;
#[cfg(all(
    feature = "coexist-experimental",
    feature = "expedition-dispatch-experimental"
))]
pub const PROGRAM_VERSION: u16 = frontier_abi::feature_registry::COEXIST_LANE_VERSION;
#[cfg(all(feature = "coexist-experimental", feature = "nft-experimental"))]
compile_error!(
    "coexist-experimental does not carry the NFT resident instructions (no version is allocated)"
);
#[cfg(all(feature = "coexist-experimental", feature = "devnet-playable-sbf"))]
compile_error!("coexist-experimental never enters the devnet-playable build");
#[cfg(all(
    target_os = "solana",
    feature = "coexist-experimental",
    not(feature = "localnet-coexist-sbf")
))]
compile_error!(
    "coexist-experimental on SBF requires localnet-coexist-sbf (its marker and build script)"
);
#[cfg(all(feature = "localnet-coexist-sbf", not(feature = "localnet-land-sbf")))]
compile_error!("localnet-coexist-sbf extends the localnet land lane only");

// Key-free host checks of the combined build (②+⑨+⑩): version, ruleset and
// the three bands routed by the one dispatch.
#[cfg(all(test, feature = "coexist-experimental"))]
mod coexist_runtime_tests;

// P14 (b) (owner decision 2026-11-22 01:12 JST): the devnet playable build
// does not carry the Free City conquest kinds 12–18 (on any target), so the
// version-2 wrapper refuses them as BadData before reading an account and
// no conquest record (PSW1 18–24, PS2 145, PSWR, PSWC) can latch keeper A's
// feed guard. (At the end of the file: no code line above moves, so every
// other artefact's panic locations, and bytes, stay as they were.)
#[cfg(all(
    feature = "devnet-playable-sbf",
    feature = "conquest-dispatch-experimental"
))]
compile_error!("devnet-playable-sbf does not carry the Free City conquest kinds (conquest-dispatch-experimental; P14 b)");

// ⑪(b) slice 5: the extension instructions live only in the playable lane's
// host builds and, on SBF, only in the isolated localnet lane localnet-ext-sbf
// (program id [0x45; 32], marker PSF_LOCALNET_EXT_SBF_BUILD, its build script).
#[cfg(all(
    feature = "ext-lane-experimental",
    not(feature = "expedition-dispatch-experimental")
))]
compile_error!("ext-lane-experimental runs on the playable lane only (version 0x4804)");
#[cfg(all(
    target_os = "solana",
    feature = "ext-lane-experimental",
    not(feature = "localnet-ext-sbf")
))]
compile_error!("ext-lane-experimental on SBF requires localnet-ext-sbf (marker, build script)");
#[cfg(all(feature = "localnet-ext-sbf", not(feature = "localnet-land-sbf")))]
compile_error!("localnet-ext-sbf extends the localnet land lane only");
#[cfg(all(feature = "ext-lane-experimental", feature = "devnet-playable-sbf"))]
compile_error!("ext-lane-experimental never enters the devnet-playable build (nothing to devnet)");
#[cfg(all(feature = "ext-lane-experimental", feature = "nft-experimental"))]
compile_error!("ext-lane-experimental and nft-experimental together: undecided");
#[cfg(all(feature = "ext-lane-experimental", feature = "coexist-experimental"))]
compile_error!("ext-lane-experimental and coexist-experimental together: undecided");
