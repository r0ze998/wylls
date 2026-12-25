//! `frontier-abi`: the one source of truth for the Wylls M1
//! program interface (M1 contract §3.1, I-03, I-55).
//!
//! No Solana types and no dependency besides `permutation-rules`, so the
//! program (`permutation-frontier`), its LiteSVM suite, the off-chain
//! workspace (`frontier-node`) and the JS vectors all consume the same
//! definitions:
//!
//! | module | contract | content |
//! |---|---|---|
//! | [`bytes`] | §5.3 | little-endian readers and writers over byte slices (no panics) |
//! | [`layout`] | §4.3, §5.2, §5.3 | headers, magics, sizes, every field offset, rent |
//! | [`addr`] | §4.1 | with-seed seed strings, addresses, host ids, citizen and keeper tags |
//! | [`tags`] | §5.5 | instruction tags, keeper classes, top-level rule |
//! | [`ix`] | §5.5–§5.12 | instruction data encodings (fixed width, LE, no borsh) |
//! | [`error`] | §5.4 | program error codes (stable forever) |
//! | [`log`] | §6 | PS2 log records: encode, decode, chains, the event-head function |
//! | [`budgets`] | §5.5, §10.1, §10.2 | CU, tx, heap, lock and loaded-data (`L(kind)`) budgets |
//! | [`presets`] | §5.7 | `SeasonParams` layout, validation, `M1_LOCAL_7D`, `M1_PLAYTEST` |
//! | [`prologue`] | §5.6–§5.12 | account-list tables and the common checks as pure functions |
//! | [`entry`] | §5.3 (Province entry), §4.1 (host id) | Province entry ↔ kernel `Host` codec |
//! | [`clash_model`] | §5.11 | the clash of one province-bell over account bytes (the program's model; W4-A D8); MC adds `_v2` functions beside v1's |
//! | [`conquest_model`] | MC §5.7 | the conquest step, control weights, snapshots and the March fold over Province v2 bytes |
//! | [`v2`] | MC §5–§7 | ABI v2 under new names beside v1 (R-16) |
//! | `world_index` | none (experimental) | feature `world-index-experimental` only: wide `i64` province coordinates, world-scoped keys, versioned host references and a sparse paginated opened-province index and exact tile geometry; opt-in herald reader, no deployed ABI or hash input |
//!
//! The vector writer (`src/bin/abi-vectors.rs`) turns these tables into
//! `frontier-abi/vectors/*.json`; `--check` fails when a checked-in vector
//! is stale.

#![no_std]
#![deny(unsafe_code)]

extern crate alloc;
#[cfg(test)]
extern crate std;

pub mod addr;
pub mod budgets;
pub mod bytes;
/// Workstream 09's instructions (a preview, `capacity-preview`).
#[cfg(feature = "capacity-preview")]
pub mod capacity;
pub mod clash_model;
pub mod conquest_model;
pub mod entry;
pub mod error;
pub mod ix;
#[cfg(feature = "land-preview")]
pub mod land_preview;
pub mod layout;
pub mod log;
pub mod presets;
pub mod prologue;
pub mod resident_auth;
pub mod resident_binding;
pub mod resident_citizen;
pub mod resident_guard;
pub mod resident_join_candidate;
pub mod resident_policy;
pub mod resident_terms;
pub mod resident_wire;
pub mod rest_model;
pub mod tags;
pub mod v2;
/// Experimental and opt-in (`--features world-index-experimental`); absent
/// from every default build. See its module doc and
/// `docs/frontier/map-growth/WIDE-WORLD-INDEX.md`.
#[cfg(feature = "world-index-experimental")]
pub mod world_index;

pub use error::FrontierError;

/// ABI version carried in every chained header (`layout_version`) and in the
/// vector files. Bumped only by a contract amendment (§16).
pub const ABI_VERSION: u16 = 1;

/// The single allocation registry of the experimental features (workstream
/// 4, ABI-ALLOCATION rev 8): tests, and the combined local build
/// (`--features feature-coexist`) only.
#[cfg(any(test, feature = "feature-coexist"))]
pub mod feature_registry;

/// ⑥ creation chain link, slice 2 (TEST-ONLY, the feature below): the Rust
/// mirror of the planned publication accounts. Absent from every default
/// build; nothing routes it (`scripts/ci/flag-off.py` holds the gate).
#[cfg(feature = "creation-experimental")]
pub mod creation;

/// ⑪(b) declarative extensions, slice 5 (LOCALNET ONLY, the feature below):
/// the six extension instructions 0xE8–0xED, their accounts and records.
/// Absent from every default build; only `permutation-frontier`
/// `localnet-ext-sbf` (and its host tests) reads it.
#[cfg(feature = "ext-lane")]
pub mod ext_lane;
