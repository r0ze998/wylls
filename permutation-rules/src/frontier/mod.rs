//! Rules v10: Wylls (open-world design, revision 2).
//!
//! A separate module tree next to the v9 (Skirmish) rules, which it does
//! not change (design §11.1). Kernels here are pure functions of their
//! inputs, integer only, so the Frontier program, the verifier and the
//! host simulator call the same code.

/// Rules version of the Frontier. v9 (`params::RULES_VERSION`) stays the
/// Skirmish rules; golden tests pin both.
pub const RULES_VERSION_FRONTIER: u16 = 10;
/// Rules version of the conquest rules (MC contract §3.13: 10 → 11). The
/// ABI is staged (MC §5.1, R-16): every v1 name keeps its M1 value, so
/// M1's `RULESET_HASH` is unchanged, and the conquest rules are bound by
/// [`ruleset_hash_input_v2`] / [`ruleset_hash_v2`] instead.
pub const RULES_VERSION_FRONTIER_V2: u16 = 11;
/// Rules version of the S1 rules (redesign stage 1: 11 → 12), bound by
/// [`ruleset_hash_input_v3`] / [`ruleset_hash_v3`]. The M1 and MC hashes
/// are unchanged.
pub const RULES_VERSION_FRONTIER_V3: u16 = 12;
/// Rules version of S1 with custody (workstream 10: 12 → 13), bound by
/// [`ruleset_hash_input_v4`] / [`ruleset_hash_v4`]. The S1 hash
/// (`RULESET_HASH_V3`) is unchanged; no program embeds the v4 hash yet
/// (an integration decision: a program with the custody instructions
/// should, under a new program version).
pub const RULES_VERSION_FRONTIER_V4: u16 = 13;

pub mod addr;
pub mod arms;
pub mod beacon;
pub mod camp;
/// Workstream 09: lending a workshop's processing capacity (a preview).
#[cfg(feature = "capacity-preview")]
pub mod capacity;
pub mod caravan;
pub mod catalog;
pub mod clash;
pub mod control;
pub mod custody;
pub mod doctrine;
pub mod explore;
pub mod fees;
pub mod geometry;
pub mod holding;
pub mod host;
pub mod index;
pub mod keep;
/// Land (preview): "Standing Ground" in reduced form; off by default.
#[cfg(feature = "land-preview")]
pub mod land;
pub mod laurel;
pub mod mandate;
pub mod nation;
pub mod office;
pub mod payout;
pub mod pools;
/// World goal ② (research, world-first technology; owner 2026-11-25 08:56).
pub mod research;
pub mod seal;
pub mod siege;
pub mod stance;
pub mod structure;
pub mod terrain;

pub mod travel;

/// Domain of the ruleset hash input (version 1 of its layout).
pub const RULESET_DOMAIN: &[u8] = b"PSF-RULESET-v1";

/// The kernel version constants the ruleset hash binds, in pinned order
/// (append only): one per module of this tree, so a kernel whose honest
/// outcomes change bumps its constant and the hash moves (integ-W1 review:
/// the first nine left clash, siege, doctrine, … out).
pub const KERNEL_VERSIONS: [(&str, u16); 23] = [
    ("frontier", RULES_VERSION_FRONTIER),
    ("beacon", beacon::BEACON_VERSION),
    ("addr", addr::ADDR_VERSION),
    ("seal", seal::SEAL_VERSION),
    ("fees", fees::FEES_VERSION),
    ("office", office::OFFICE_VERSION),
    ("camp", camp::CAMP_VERSION),
    ("explore", explore::EXPLORE_VERSION),
    ("catalog", catalog::CATALOG_VERSION),
    ("clash", clash::CLASH_VERSION),
    ("siege", siege::SIEGE_VERSION),
    ("doctrine", doctrine::DOCTRINE_VERSION),
    ("terrain", terrain::TERRAIN_VERSION),
    ("travel", travel::TRAVEL_VERSION),
    ("holding", holding::HOLDING_VERSION),
    ("host", host::HOST_VERSION),
    ("geometry", geometry::GEOMETRY_VERSION),
    ("stance", stance::STANCE_VERSION),
    ("index", index::INDEX_VERSION),
    ("laurel", laurel::LAUREL_VERSION),
    ("mandate", mandate::MANDATE_VERSION),
    ("payout", payout::PAYOUT_VERSION),
    ("pools", pools::POOLS_VERSION),
];

/// The rule constants of the clash, host, holding, siege and travel
/// kernels bound into `RULESET_HASH` (pinned order, append only), each as
/// an `i64`.
pub const KERNEL_CONSTANTS: [i64; 40] = [
    clash::MAX_ARRIVALS as i64,
    clash::MAX_GARRISONS as i64,
    clash::NEUTRAL as i64,
    clash::REFUND_RATIO as i64,
    clash::RETREAT_MAX_BPS as i64,
    clash::MAX_DAMAGE_PRODUCT_BPS as i64,
    clash::PEACE_LEAD_BELLS as i64,
    clash::WAR_HORN_BELLS as i64,
    clash::Occupancy::STORAGE as i64,
    host::MAX_HOST_TROOPS as i64,
    host::MIN_HOST_TROOPS as i64,
    host::DESTROYED_BELOW as i64,
    host::STAMINA_CAP as i64,
    host::ENGAGE_STAMINA as i64,
    host::BATTLE_COOLDOWN_BELLS as i64,
    host::HEX_HOST_CAP as i64,
    host::OWNER_HEX_SLOTS as i64,
    host::PROVINCE_HOST_CAP as i64,
    host::FACTION_RESIDENT_CAP as i64,
    host::ROUT_LOSS_BPS as i64,
    holding::MAX_WALLS as i64,
    holding::MAX_PRODUCTION_PER_HOUR,
    holding::MAX_UPKEEP_PER_HOUR,
    holding::MAX_DUPLICATES as i64,
    holding::DORMANT_AFTER,
    holding::SHIELD_SECS,
    siege::SIEGE_BASE_BELLS as i64,
    siege::WALL_POINTS_PER_BELL as i64,
    siege::VIGIL_SECS,
    siege::VIGIL_CHANGE_INTERVAL,
    siege::VIGIL_NOTICE,
    siege::AUTO_REINFORCE_MAX_BPS as i64,
    siege::RAID_MAX_BPS as i64,
    travel::FLAT_HEX_SECS as i64,
    travel::ROUGH_HEX_SECS as i64,
    travel::ROAD_BPS as i64,
    travel::CAVALRY_BPS as i64,
    travel::SUPPLY_RANGE_PROVINCES as i64,
    travel::MARCH_STAMINA_BASE as i64,
    travel::MARCH_STAMINA_PER_HEX as i64,
];

/// The bytes `RULESET_HASH` is the sha256 of (contract §3.2): the domain,
/// every kernel version constant (name-length-prefixed, one per module),
/// the digest of the v9 combat tables the clash reuses
/// (`clash::frontier_ruleset()`), the catalog tables, the camp and explore
/// constants, the seal's pinned limits, the office default, the doctrine
/// table, the stance damage table and [`KERNEL_CONSTANTS`]. It does not
/// bind code: an algorithm change that keeps every constant must bump its
/// module's version. `frontier-abi`'s build step hashes it into the program;
/// the verifier and the web client compare against it.
pub fn ruleset_hash_input() -> alloc::vec::Vec<u8> {
    let mut out = alloc::vec::Vec::with_capacity(1_024);
    out.extend_from_slice(RULESET_DOMAIN);
    out.push(KERNEL_VERSIONS.len() as u8);
    for (name, v) in KERNEL_VERSIONS {
        out.push(name.len() as u8);
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(&v.to_le_bytes());
    }
    out.extend_from_slice(&clash::frontier_ruleset().hash());
    catalog::write_tables(&mut out);
    for x in [
        camp::CAMP_TROOPS_MIN,
        camp::CAMP_TROOPS_SPREAD,
        camp::CAMP_FIRST_RING,
    ] {
        out.extend_from_slice(&x.to_le_bytes());
    }
    out.push(explore::EXPLORE_FLOOR);
    out.extend_from_slice(&seal::RETREAT_MAX_BPS.to_le_bytes());
    out.push(seal::PLAIN_VERSION);
    out.extend_from_slice(&(seal::PLAIN_LEN as u16).to_le_bytes());
    out.extend_from_slice(&(seal::SEAL_LEN as u16).to_le_bytes());
    out.extend_from_slice(&office::OFFICE_TERMS_PER_WALLET_DEFAULT.to_le_bytes());
    // v1.2 of the input (integ-W1): the doctrine table, the stance damage
    // table and the outcome kernels' constants.
    doctrine::write_table(&mut out);
    let postures = [
        stance::Posture::Stance(stance::Stance::Hold),
        stance::Posture::Stance(stance::Stance::Assault),
        stance::Posture::Stance(stance::Stance::Flank),
        stance::Posture::Stance(stance::Stance::Brace),
        stance::Posture::Disarray,
    ];
    for a in postures {
        for d in postures {
            out.extend_from_slice(&stance::damage_bps(a, d).to_le_bytes());
        }
    }
    out.push(KERNEL_CONSTANTS.len() as u8);
    for x in KERNEL_CONSTANTS {
        out.extend_from_slice(&x.to_le_bytes());
    }
    out
}

/// `RULESET_HASH = sha256(ruleset_hash_input())`.
pub fn ruleset_hash() -> [u8; 32] {
    crate::hash::sha256(&[&ruleset_hash_input()])
}

// ====================================================================
// The conquest rules' ruleset hash (MC contract §3.13, §5.1, R-16)
// ====================================================================

/// Domain of the conquest rules' ruleset hash input.
pub const RULESET_DOMAIN_V2: &[u8] = b"PSF-RULESET-v2";

/// The conquest rules' kernel versions (pinned order, append only): M1's
/// 23 entries with the MC bumps (frontier 11, siege 3, holding 3, clash 4,
/// camp 2, terrain 2, geometry 2), then `keep` and `control`. The Wave-1
/// close (CQH1, CQH3) bumps `catalog` 1 → 2 (the MC train-cost table, K2),
/// `doctrine` 1 → 2 (the Knight bound) and `keep` 1 → 2 (the symmetric
/// keep tile, PO-5).
pub const KERNEL_VERSIONS_V2: [(&str, u16); 25] = [
    ("frontier", RULES_VERSION_FRONTIER_V2),
    ("beacon", beacon::BEACON_VERSION),
    ("addr", addr::ADDR_VERSION),
    ("seal", seal::SEAL_VERSION),
    ("fees", fees::FEES_VERSION),
    ("office", office::OFFICE_VERSION),
    ("camp", camp::CAMP_VERSION_V2),
    ("explore", explore::EXPLORE_VERSION),
    ("catalog", catalog::CATALOG_VERSION_V2),
    ("clash", clash::CLASH_VERSION_V4),
    ("siege", siege::SIEGE_VERSION_V3),
    ("doctrine", doctrine::DOCTRINE_VERSION_V2),
    ("terrain", terrain::TERRAIN_VERSION_V2),
    ("travel", travel::TRAVEL_VERSION),
    ("holding", holding::HOLDING_VERSION_V3),
    ("host", host::HOST_VERSION),
    ("geometry", geometry::GEOMETRY_VERSION_V2),
    ("stance", stance::STANCE_VERSION),
    ("index", index::INDEX_VERSION),
    ("laurel", laurel::LAUREL_VERSION),
    ("mandate", mandate::MANDATE_VERSION),
    ("payout", payout::PAYOUT_VERSION),
    ("pools", pools::POOLS_VERSION),
    ("keep", keep::KEEP_VERSION),
    ("control", control::CONTROL_VERSION),
];

/// Validation ranges of the conquest season parameters (SeasonParams v2,
/// MC §5.2.5): CreateSeason refuses any value outside them (`BadParams`).
/// Bound into [`ruleset_hash_input_v2`].
pub mod conquest_bounds {
    use super::host::MAX_HOST_TROOPS;
    use crate::fixed::MILLI;

    pub const HEARTLAND_MAX_RING_MIN: u8 = 2;
    pub const HEARTLAND_MAX_RING_MAX: u8 = 6;
    /// `free_city_min_ring ∈ {0} ∪ [heartland_max_ring + 1, FREE_CITY_MIN_RING_MAX]`.
    pub const FREE_CITY_MIN_RING_MAX: u8 = 64;
    pub const KEEP_BELLS_MIN: u16 = 1;
    pub const KEEP_BELLS_MAX: u16 = 255;
    pub const KEEP_CONSOLIDATE_BELLS_MAX: u16 = 4_320;
    pub const KEEP_GARRISON_BPS_MAX: u16 = 10_000;
    pub const SIEGES_PER_DAY_MIN: u8 = 1;
    pub const SIEGES_PER_DAY_MAX: u8 = 8;
    /// Occupation tenure and Respite.
    pub const TENURE_BELLS_MAX: u16 = 4_320;
    pub const CAPTURE_CREDIT_MIN_BELLS_MAX: u32 = 4_320;
    /// `keep_home_guard` and `free_city_garrison`, whole troops (R-01).
    pub const GARRISON_MAX: u32 = MAX_HOST_TROOPS / MILLI as u32;
    /// `relations` and `flags` (Rivalry everywhere, no war, truce or
    /// hostility) are refused unless 0 in MC.
    pub const RELATIONS_MC: u8 = 0;
    pub const FLAGS_MC: u8 = 0;
}

/// The conquest rules' constants bound into [`ruleset_hash_input_v2`]
/// after M1's [`KERNEL_CONSTANTS`] (pinned order, append only).
pub const KERNEL_CONSTANTS_V2: [i64; 27] = [
    clash::MAX_GARRISONS_WITH_KEEP as i64,
    keep::KEEP_ID_BASE as i64,
    keep::MAX_KEEP_TROOPS as i64,
    control::SIDES as i64,
    control::NEUTRAL_SIDE as i64,
    control::SNAPSHOT_UNIT as i64,
    control::SNAPSHOT_RING as i64,
    control::LASTING_MIN_BELLS as i64,
    control::RALLY_LOOKBACK_DAYS as i64,
    siege::VIGIL_WINDOW_BOUND as i64,
    siege::VIGIL_WINDOW_MIN_OUTSIDE as i64,
    siege::BARRED_ALL as i64,
    siege::BARRED_NONE as i64,
    holding::LAND_GATE_BPS as i64,
    conquest_bounds::HEARTLAND_MAX_RING_MIN as i64,
    conquest_bounds::HEARTLAND_MAX_RING_MAX as i64,
    conquest_bounds::FREE_CITY_MIN_RING_MAX as i64,
    conquest_bounds::KEEP_BELLS_MIN as i64,
    conquest_bounds::KEEP_BELLS_MAX as i64,
    conquest_bounds::KEEP_CONSOLIDATE_BELLS_MAX as i64,
    conquest_bounds::KEEP_GARRISON_BPS_MAX as i64,
    conquest_bounds::SIEGES_PER_DAY_MIN as i64,
    conquest_bounds::SIEGES_PER_DAY_MAX as i64,
    conquest_bounds::TENURE_BELLS_MAX as i64,
    conquest_bounds::CAPTURE_CREDIT_MIN_BELLS_MAX as i64,
    conquest_bounds::GARRISON_MAX as i64,
    (conquest_bounds::RELATIONS_MC as i64) << 8 | conquest_bounds::FLAGS_MC as i64,
];

/// The bytes `RULESET_HASH_V2` is the sha256 of (MC §3.13): exactly
/// [`ruleset_hash_input`]'s layout with [`RULESET_DOMAIN_V2`] and
/// [`KERNEL_VERSIONS_V2`] in place of the M1 domain and versions, then the
/// free-city domain and [`KERNEL_CONSTANTS_V2`] (length-prefixed), then
/// (Wave-1 close, CQH1(2)) the MC tables: [`RULESET_V2_TABLES_TAG`], the
/// MC train-cost table (`catalog::write_tables_v2`) and the doctrine
/// Knight bound (`doctrine::write_bounds_v2`). The M1 input is not changed
/// (staged ABI, MC §5.1).
pub fn ruleset_hash_input_v2() -> alloc::vec::Vec<u8> {
    let m1 = ruleset_hash_input();
    // M1's input = domain ‖ n ‖ versions ‖ rest: swap the head.
    let mut skip = RULESET_DOMAIN.len() + 1;
    for (name, _) in KERNEL_VERSIONS {
        skip += 1 + name.len() + 2;
    }
    let mut out = alloc::vec::Vec::with_capacity(m1.len() + 512);
    out.extend_from_slice(RULESET_DOMAIN_V2);
    out.push(KERNEL_VERSIONS_V2.len() as u8);
    for (name, v) in KERNEL_VERSIONS_V2 {
        out.push(name.len() as u8);
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(&v.to_le_bytes());
    }
    out.extend_from_slice(&m1[skip..]);
    out.push(terrain::FREE_CITY_DOMAIN.len() as u8);
    out.extend_from_slice(terrain::FREE_CITY_DOMAIN);
    out.push(control::CALL_DOMAIN.len() as u8);
    out.extend_from_slice(control::CALL_DOMAIN);
    out.push(KERNEL_CONSTANTS_V2.len() as u8);
    for x in KERNEL_CONSTANTS_V2 {
        out.extend_from_slice(&x.to_le_bytes());
    }
    out.extend_from_slice(RULESET_V2_TABLES_TAG);
    catalog::write_tables_v2(&mut out);
    doctrine::write_bounds_v2(&mut out);
    // Program v3: fresh-season first-home entitlement, one introductory
    // 60-second construction, and cumulative keep-holder province-bells.
    out.extend_from_slice(b"WYLLS-PLAY-v3:home-once;intro-build60;territory-bells-start-owner;capture-next-bell;season-clamp");
    out
}

/// Marks the MC tables appended to [`ruleset_hash_input_v2`] by the
/// Wave-1 close (K2's train-cost table, the Knight bound).
pub const RULESET_V2_TABLES_TAG: &[u8] = b"MC-TABLES-v1";

/// `RULESET_HASH_V2 = sha256(ruleset_hash_input_v2())` (pinned by
/// `frontier-abi`'s `RULESET_HASH_V2` test, CQ1-C).
pub fn ruleset_hash_v2() -> [u8; 32] {
    crate::hash::sha256(&[&ruleset_hash_input_v2()])
}

// ====================================================================
// The S1 rules' ruleset hash (redesign stage 1)
// ====================================================================

/// Domain of the S1 rules' ruleset hash input.
pub const RULESET_DOMAIN_V3: &[u8] = b"PSF-RULESET-v3";

/// The S1 rules' kernel versions (pinned order, append only): the MC
/// list with the S1 bumps (frontier 12, catalog 3, doctrine 3, holding 4),
/// then `arms` (1a), `caravan` (1b), `structure` (1d, 1e) and `nation`
/// (1e). ⑧ (a) (2026-11-18): `geometry` 2 → 3 (placement 2,
/// `geometry::GEOMETRY_VERSION_V3`). ⑭ R2 (2026-11-19): the centre-free
/// variants — `geometry` 4, `terrain` 3, `camp` 3, `siege` 4, `keep` 3,
/// `control` 2 (`*_CENTRE_FREE`).
pub const KERNEL_VERSIONS_V3: [(&str, u16); 29] = [
    ("frontier", RULES_VERSION_FRONTIER_V3),
    ("beacon", beacon::BEACON_VERSION),
    ("addr", addr::ADDR_VERSION),
    ("seal", seal::SEAL_VERSION),
    ("fees", fees::FEES_VERSION),
    ("office", office::OFFICE_VERSION),
    ("camp", camp::CAMP_VERSION_CENTRE_FREE),
    ("explore", explore::EXPLORE_VERSION),
    ("catalog", catalog::CATALOG_VERSION_V3),
    ("clash", clash::CLASH_VERSION_V4),
    ("siege", siege::SIEGE_VERSION_CENTRE_FREE),
    ("doctrine", doctrine::DOCTRINE_VERSION_V3),
    ("terrain", terrain::TERRAIN_VERSION_CENTRE_FREE),
    ("travel", travel::TRAVEL_VERSION),
    ("holding", holding::HOLDING_VERSION_V4),
    ("host", host::HOST_VERSION),
    ("geometry", geometry::GEOMETRY_VERSION_CENTRE_FREE),
    ("stance", stance::STANCE_VERSION),
    ("index", index::INDEX_VERSION),
    ("laurel", laurel::LAUREL_VERSION),
    ("mandate", mandate::MANDATE_VERSION),
    ("payout", payout::PAYOUT_VERSION),
    ("pools", pools::POOLS_VERSION),
    ("keep", keep::KEEP_VERSION_CENTRE_FREE),
    ("control", control::CONTROL_VERSION_CENTRE_FREE),
    ("arms", arms::ARMS_VERSION),
    ("caravan", caravan::CARAVAN_VERSION),
    ("structure", structure::STRUCTURE_VERSION),
    ("nation", nation::NATION_VERSION),
];

/// Marks the S1 tables appended to [`ruleset_hash_input_v3`].
pub const RULESET_V3_TABLES_TAG: &[u8] = b"S1-TABLES-v1";

/// The bytes `RULESET_HASH_V3` is the sha256 of: exactly
/// [`ruleset_hash_input_v2`] with [`RULESET_DOMAIN_V3`] and
/// [`KERNEL_VERSIONS_V3`] in place of its domain and versions, then
/// [`RULESET_V3_TABLES_TAG`], the arms tables (`arms::write_tables`), the S1
/// catalog table (`catalog::write_tables_v3`), the S1 doctrine table
/// (`doctrine::write_table_v3`), the caravan tables
/// (`caravan::write_tables`), the structure tables (`structure::write_tables`)
/// and the nation tables (`nation::write_tables`).
/// The M1 and MC inputs are not changed.
pub fn ruleset_hash_input_v3() -> alloc::vec::Vec<u8> {
    let v2 = ruleset_hash_input_v2();
    let mut skip = RULESET_DOMAIN_V2.len() + 1;
    for (name, _) in KERNEL_VERSIONS_V2 {
        skip += 1 + name.len() + 2;
    }
    let mut out = alloc::vec::Vec::with_capacity(v2.len() + 1_024);
    out.extend_from_slice(RULESET_DOMAIN_V3);
    out.push(KERNEL_VERSIONS_V3.len() as u8);
    for (name, v) in KERNEL_VERSIONS_V3 {
        out.push(name.len() as u8);
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(&v.to_le_bytes());
    }
    out.extend_from_slice(&v2[skip..]);
    out.extend_from_slice(RULESET_V3_TABLES_TAG);
    arms::write_tables(&mut out);
    catalog::write_tables_v3(&mut out);
    doctrine::write_table_v3(&mut out);
    caravan::write_tables(&mut out);
    structure::write_tables(&mut out);
    nation::write_tables(&mut out);
    out
}

/// `RULESET_HASH_V3 = sha256(ruleset_hash_input_v3())` (pinned by
/// `frontier-abi`'s `RULESET_HASH_V3` test).
pub fn ruleset_hash_v3() -> [u8; 32] {
    crate::hash::sha256(&[&ruleset_hash_input_v3()])
}

// ====================================================================
// S1 with custody (workstream 10, proposal)
// ====================================================================

/// Domain of the S1-with-custody ruleset hash input.
pub const RULESET_DOMAIN_V4: &[u8] = b"PSF-RULESET-v4";

/// The S1-with-custody kernel versions: [`KERNEL_VERSIONS_V3`] with the
/// frontier at [`RULES_VERSION_FRONTIER_V4`], then `custody`.
pub const KERNEL_VERSIONS_V4: [(&str, u16); 30] = {
    let mut out = [("custody", custody::CUSTODY_VERSION); 30];
    let mut i = 0;
    while i < KERNEL_VERSIONS_V3.len() {
        out[i] = KERNEL_VERSIONS_V3[i];
        i += 1;
    }
    out[0] = ("frontier", RULES_VERSION_FRONTIER_V4);
    out
};

/// Marks the custody tables appended to [`ruleset_hash_input_v4`].
pub const RULESET_V4_TABLES_TAG: &[u8] = b"CUSTODY-TABLES-v1";

/// The bytes `RULESET_HASH_V4` would be the sha256 of: exactly
/// [`ruleset_hash_input_v3`] with [`RULESET_DOMAIN_V4`] and
/// [`KERNEL_VERSIONS_V4`] in place of its domain and versions, then
/// [`RULESET_V4_TABLES_TAG`] and the custody tables
/// (`custody::write_tables`). The S1 input is not changed.
pub fn ruleset_hash_input_v4() -> alloc::vec::Vec<u8> {
    let v3 = ruleset_hash_input_v3();
    let mut skip = RULESET_DOMAIN_V3.len() + 1;
    for (name, _) in KERNEL_VERSIONS_V3 {
        skip += 1 + name.len() + 2;
    }
    let mut out = alloc::vec::Vec::with_capacity(v3.len() + 64);
    out.extend_from_slice(RULESET_DOMAIN_V4);
    out.push(KERNEL_VERSIONS_V4.len() as u8);
    for (name, v) in KERNEL_VERSIONS_V4 {
        out.push(name.len() as u8);
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(&v.to_le_bytes());
    }
    out.extend_from_slice(&v3[skip..]);
    out.extend_from_slice(RULESET_V4_TABLES_TAG);
    custody::write_tables(&mut out);
    out
}

/// `sha256(ruleset_hash_input_v4())`.
pub fn ruleset_hash_v4() -> [u8; 32] {
    crate::hash::sha256(&[&ruleset_hash_input_v4()])
}

// Appended last on purpose: a line added above would move the panic
// locations the committed WASM kernels embed (build-wasm --check).
/// Player territory (preview, owner Q-2): parameter seams only; off by default.
#[cfg(feature = "territory-preview")]
pub mod territory;

// Appended last for the same reason as `territory`.
/// ⑪(b) declarative extension effects, first local slice (Lock / Release):
/// off by default, nothing else reads it.
#[cfg(feature = "declarative-effects")]
pub mod effects;
