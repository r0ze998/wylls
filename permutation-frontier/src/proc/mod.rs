//! Instruction handlers, one file per area (M1 contract §3.1, §11). A file
//! belongs to the unit that owns it in the current wave; wave 2 (W2-A)
//! implements the lifecycle and beacon instructions and leaves every other
//! handler a stub that returns `NotImplemented` (99), handed over to:
//!
//! | file | instructions | owner |
//! |---|---|---|
//! | `season.rs` | AnnounceSeason, CreateSeason, InitBeaconLogs, InitShards, ConsumeGenesisSeed, SetWindowSchedule (W2-A); EndSeason, AbortSeason, CloseSeason | W4-B |
//! | `beacon.rs` | PostAnchor, PostAnchorMulti, PostSeed, PostBeacon (W2-A); ArchiveAnchors, CloseSeedCache | W4-B |
//! | `map.rs` | OpenRing, ConsumeRingSeed, OpenProvince, FoldOccupancy, CloseProvince | W3-A |
//! | `citizen.rs` | Join, SetSession, SetVigil, FileTicket, SettleTicket, ReleaseDormant, CloseHolding, CloseCitizen | W3-A |
//! | `holding.rs` | Harvest, Build, Train, Explore, SettleExplore | W3-B |
//! | `host.rs` | Muster, Dissolve, Garrison, DisbandStranded, Depart, SettleDeparture | W3-B |
//! | `reveal.rs` | Reveal | W3-B |
//! | `clash.rs` | GatherClash, ResolveFromInputs, ResolveClash (`oracle`), SkipQuiet, CloseClashInputs, CloseArrivalDay, CloseArrivalSlot | W4-A |
//! | `transit.rs` | SettleTransit, SweepPoolOwed | W4-B |
//! | `defence.rs` | ClaimDefence | W4-B |
//!
//! Every handler has the signature `fn(&Pubkey, &[AccountInfo], &[u8]) ->
//! R<()>`; `RELEASE_CHECK=1` (G13, wave 5) fails while any path still
//! returns `NotImplemented`. Since the wave-4 merge no handler is a stub:
//! integ-W4 removed the `stubs!` macro (unused, a clippy error).
//!
//! **Hand-over rules for W3-A, W3-B, W4-A and W4-B (v1.3, integ-W2):**
//! - `init::close_to` does **not** log: every close path (CloseProvince,
//!   CloseHolding, CloseCitizen, ReleaseDormant, ArchiveAnchors' anchor
//!   closes, CloseSeedCache, CloseClashInputs, CloseArrivalDay,
//!   CloseArrivalSlot, the slot close of SettleTransit, CloseSeason) emits
//!   `CLOSE` (§6: kind, key, the final seq and head of a chained account,
//!   recipient, lamports) itself, **before** calling `close_to`, or the
//!   verifier's chain walk breaks (§4.2 as amended).
//! - The player prologue calls the same Season address check as
//!   `prologue::{season, keeper}` (`addr::season_pda`, §3.3).
//! - The seal opener never returns code 3: a seal to another round fails
//!   the FO check and is code 1 (§5.3 as amended; W1-C's `wrong_round`
//!   vector).
//! - AnchorArchives are per region and half day (`part = bell / 72`,
//!   6,144 B, v1.3): address every archive with `archive_part_of(bell)`.
//!
//! **MC (ABI v2, conquest contract §5.4–§5.6, §11 Wave 2).** The program
//! dispatches on `frontier_abi::v2::Ix` (73 tags: M1's 51, 0xA0–0xA3,
//! 0xA5–0xA7 and S1's 0xB0–0xBE). The new handlers and their owners in Wave 2:
//!
//! | file | instructions | owner |
//! |---|---|---|
//! | `conquest.rs` | DeclareSiege, SettleSiege, SettleCapture, FoldMarch, RetireHost, CloseMarch | CQ2-C (stubs from CQ2-A's first commit) |
//! | `citizen.rs` | FileOutpost (0xA3) | CQ2-A |
//!
//! The changed M1 instructions stay in their area files (§5.6): CQ2-A
//! `season`, `map`, `citizen`, `holding`, `reveal`; CQ2-B `clash`; CQ2-C
//! `host`, `transit`. A handler passes a v2 tag to
//! `prologue::check_accounts` to be checked against the v2 account list
//! (`frontier_abi::v2::prologue::accounts_of`); a v1 tag keeps M1's list.

pub mod beacon;
/// Preview (`capacity-preview`): workstream 09's capacity instructions on
/// the provisional band 0xF0–0xFD; absent from every default build.
#[cfg(feature = "capacity-preview")]
pub mod capacity;
pub mod caravan;
pub mod citizen;
pub mod clash;
pub mod conquest;
#[cfg(feature = "custody-preview")]
pub mod custody;
pub mod defence;
/// ⑪(b) slice 5 (`ext-lane-experimental`, localnet only): the extension
/// instructions 0xE8–0xED; absent from every default build.
#[cfg(feature = "ext-lane-experimental")]
pub mod ext;
pub mod holding;
pub mod host;
/// Preview (`land-preview`): FoldLand / ClaimLandYield on the provisional
/// tags 0xCD / 0xCE; absent from every default build.
#[cfg(feature = "land-preview")]
pub mod land;
pub mod map;
pub mod nation;
pub mod resident;
pub mod reveal;
#[cfg(feature = "rights-experimental")]
pub mod rights;
pub mod season;
pub mod structure;
pub mod transit;
/// Experimental (`wide-world-experimental`): the draft wide land handlers
/// on the provisional band 0xD6–0xDA; absent from every default build.
#[cfg(feature = "wide-world-experimental")]
pub mod wide;
/// Experimental (`wide-world-experimental`): the pure S1 economy preview
/// over detached wide holding and province snapshots (no accounts, routes
/// or events of its own); absent from every default build. Since phase B
/// it is the economic body the authenticated 0xDA op 3 handler in `wide`
/// runs over records it loaded and checked itself; a preview from any
/// other caller stays an unauthenticated snapshot and is never applied.
#[cfg(feature = "wide-world-experimental")]
pub mod wide_economy;

/// Who must sign for the Citizen of a player instruction (every handler that
/// runs the player prologue has an `_as` form taking this; the plain handler
/// is that form under [`Auth::Wallet`], so the dispatch and the handler
/// signature of the module note are unchanged).
#[cfg_attr(not(feature = "nft-experimental"), allow(dead_code))]
pub(crate) enum Auth<'a, 'b> {
    /// The Citizen's wallet or its unexpired Frontier session, at the
    /// wallet-derived Citizen address (the player prologue, §5.6).
    Wallet,
    /// An NFT resident's Citizen (experimental, `resident::start`): the
    /// actor is the asset's current Core owner, or the session the owner set
    /// in the resident program in the current holder generation; `proof` is
    /// `[policy, link, asset, resident]`, read-only; `generation` is the
    /// holder generation the actor signed in the instruction data.
    Resident {
        proof: &'a [solana_program::account_info::AccountInfo<'b>],
        generation: u32,
    },
}
