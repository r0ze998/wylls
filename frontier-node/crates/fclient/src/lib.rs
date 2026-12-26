//! `fclient`: the Frontier off-chain spine (M1 contract §8.1).
//!
//! | module | what |
//! |---|---|
//! | [`abi`] | tags, classes, budgets, magics, sizes, errors, log kinds, layout offsets (re-exports `frontier-abi` from W2-F on) |
//! | [`addr`] | canonical with-seed and PDA addresses, citizen and keeper tags, host ids |
//! | [`ix`] | one builder per instruction, account order as §5 |
//! | [`decode`] | account decoders |
//! | [`log`] | the PS2 log parser, encoder and head chains |
//! | [`fees`], [`budgets`] | §10.1 formulas incl. `L(kind)`; per-kind CU and loaded-data limits |
//! | [`tx`] | compute budget, legacy messages, signing, shapes, priority |
//! | [`alt`] | lookup table accounts, the replay of a table's own transactions, findex's first-use snapshot (verifier-alt-archive) |
//! | [`vtx`] | legacy / v0 / v1 wire decoding with lookup-table addresses (ingest side) |
//! | [`http`], [`rpc`] | loopback HTTP client, JSON-RPC client and `ChainPort` over it |
//! | [`ports`] | `ChainPort`, `DrandPort` and their types |
//! | [`beacon`] | quicknet info, blstrs verify, SP-V2 hints, seeds, the test-beacon key, drand backends |
//! | [`seal`] | the 37-B plaintext, tlock seals, the stock opener and seal codes |
//! | [`land`] | ticket scores and order, cohorts, expiry, the ring crowding rule, dormancy (W3-C) |
//! | [`play`] | seal opening, reveal order and slot index, path provinces, gather parts, settlement rank (W4-C) |
//! | [`clash_model`] | the program's ClashInput builder over account bytes (herald, verifier; integ-W4 review) |
//! | [`conquest`] | MC (ABI v2): typed conquest log records, the contested-province test, the March fold's readiness (CQ2-D) |
//! | [`clock`] | rule times and the `GameClock` |
//! | [`payers`] | reveal and delay pools, uniform draws, funders, payer care |
//! | [`settling`] | whether a world's turns are being settled: lag, late, behind, stopped (the keeper and the herald) |
//! | [`vectors`] | `permutation-gateway/test/frontier-vectors.json` |
pub mod abi;
pub mod addr;
/// Address lookup tables as evidence: account bytes, own-history replay, findex's first-use snapshot.
pub mod alt;
pub mod beacon;
/// Bounded public blockhash reads; no signing or transaction admission.
pub mod blockhash_preflight;
pub mod budgets;
pub mod clash_model;
pub mod clock;
/// The cluster (genesis hash) guard of an RPC URL list (G-15).
pub mod cluster;
pub mod conquest;
pub mod decode;
/// Explicit unsigned messages for the separate host-only execution revision.
#[cfg(feature = "expedition-dispatch-experimental")]
pub mod experimental_expedition_message;
pub mod fees;
pub mod http;
/// The https transport (curl today; the single module a TLS crate would replace).
pub mod https;
pub mod ix;
pub mod land;
pub mod log;
pub mod payers;
pub mod play;
pub mod ports;
/// Opt-in bounded HTTPS transport restricted to public read-only RPC methods.
pub mod readonly_https_rpc;
pub mod rent;
pub mod rpc;
pub mod seal;
pub mod settling;
#[cfg(feature = "snapshot")]
pub mod snapshot;
pub mod tx;
#[cfg(feature = "wide-records-experimental")]
pub mod typed_log;
/// Keyless legacy-message shape and external blockhash observation checks.
pub mod unsigned_message_preflight;
pub mod vectors;
/// Legacy, v0 (lookup tables) and v1 wire decoding for the readers of history.
pub mod vtx;
/// Closed account/byte proposal of the one player-signed conquest step
/// (wide DeclareSiege by an original host); never an executable instruction.
#[cfg(feature = "wide-records-experimental")]
pub mod wide_conquest_draft;
/// Closed resident account/byte proposals, never an executable instruction.
#[cfg(feature = "wide-records-experimental")]
pub mod wide_resident_draft;
/// Real 264-byte wide march seals (fresh key, stock tlock); legacy `seal` untouched.
#[cfg(feature = "wide-records-experimental")]
pub mod wide_seal;

/// Closed original-host outbound account and byte proposals only.
#[cfg(feature = "wide-records-experimental")]
pub mod original_expedition_depart_draft;

/// Read-only original source/route/Clock context, never execution admission.
#[cfg(all(feature = "snapshot", feature = "wide-records-experimental"))]
pub mod original_outbound_snapshot;

/// Closed original resolved-member settlement account and byte proposals.
#[cfg(feature = "wide-records-experimental")]
pub mod original_expedition_settlement_draft;

pub use solana_address::Address;
pub use solana_hash::Hash;
pub use solana_instruction::{AccountMeta, Instruction};
pub use solana_keypair::Keypair;
pub use solana_signer::Signer;
pub use solana_transaction::Transaction;
