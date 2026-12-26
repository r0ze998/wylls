//! `herald-fold` (M1 contract §8.4, §9.2, §9.3): the Frontier herald.
//!
//! | module | what |
//! |---|---|
//! | [`fold`] | archived transactions → captures, per-bell files, WS diffs (deterministic) |
//! | [`clash`] | clash reports recomputed natively (`ClashBuilder`, the provisional §5.11 builder) |
//! | [`overview`] | the §9.3 overview binary |
//! | [`records`] | PS2 records decoded, account and record keys |
//! | [`rest`] | resting S1 Provinces projected over the bells the chain proves quiet |
//! | [`settling`] | whether the turns are being settled (from the chain) and the keeper's health file, for `/h/season` and `/h/status` |
//! | [`views`] | live answers: `/h/season`, `latest` provinces, `/h/me` |
//! | [`files`] | atomic writes with deterministic `.gz` siblings |
//! | [`checkpoint`] | the fold's state saved and restored |
//! | [`runner`] | findex → fold → files and diffs → checkpoints |
//! | [`server`] | `/h/*`, `WS /h/ws`, `/frontier/*`, `/gw/*`, security headers and CSP |
//! | [`ws`] | RFC 6455 frames, subscriptions, per-socket sequence and resync |
//! | [`viewers`] | the viewer load generator (`frontier-viewers`) |
//! | [`fixture`] | a synthetic mini-season archive (tests, load runs) |
//! | `wide` | feature `wide-world-experimental` only: the captured Provinces as a read-only, paginated wide-coordinate world (`/h/world/wide`) |
//!
//! The herald is never a trust root: every answer carries raw account bytes
//! with their slot and event head, and the clash report says which builder
//! recomputed it.

pub mod caravan;
/// Nation chat (`/h/chat/*`, `--chat-dir`): signed, nation-only, moderated (owner Q-PT-11 (a), Q-PT-12).
pub mod chat;
pub mod checkpoint;
pub mod clash;
// v1-herald-harden: the accept loop (header timeout, connection cap)
pub mod conn;
// MC hook: conquest milestone modules (CONQUEST-CONTRACT §4.5, §8.4)
pub mod conquest;
pub mod control;
pub mod cqfixture;
pub mod cqfmt;
pub mod cqroutes;
pub mod standings;
// MC hook end
pub mod files;
pub mod fixture;
pub mod fold;
/// Opt-in (`--features rights-records`): ② Grants from their records (`/h/grants`).
#[cfg(feature = "rights-records")]
pub mod grants;
#[cfg(feature = "local-play-bootstrap")]
pub mod local_play;
pub mod nation;
pub mod overview;
pub mod readlimit;
pub mod records;
pub mod rest;
pub mod roster;
pub mod runner;
pub mod server;
/// loud-keeper: whether the turns are being settled, and what the keeper says about its money.
pub mod settling;
pub mod structure;
pub mod viewers;
pub mod views;
/// Experimental and opt-in (`--features wide-world-experimental`): the
/// read-only recorded wide world over `frontier-abi`'s `world_index`.
/// Absent from a default build, whose `/h/world/wide` answers
/// `503 WideWorldUnavailable`.
#[cfg(feature = "wide-world-experimental")]
pub mod wide;
pub mod wide_keeps;
/// (territory-map-2, owner Q-TM-4 (c)) The captured territory province
/// records, served as `/h/world/wide/territory`; with `wide`.
#[cfg(feature = "wide-world-experimental")]
pub mod wide_territory;
pub mod world;
pub mod ws;

/// `magic "PSFOV1\0\0"`.
pub const OVERVIEW_MAGIC: &[u8; 8] = b"PSFOV1\0\0";
pub const OVERVIEW_RECORD: usize = 24;

/// Header 32 B: magic · season u64 · ring u16 · n u16 · bell u32 · slot u64.
pub fn overview_header(season: u64, ring: u16, n: u16, bell: u32, slot: u64) -> [u8; 32] {
    let mut h = [0u8; 32];
    h[..8].copy_from_slice(OVERVIEW_MAGIC);
    h[8..16].copy_from_slice(&season.to_le_bytes());
    h[16..18].copy_from_slice(&ring.to_le_bytes());
    h[18..20].copy_from_slice(&n.to_le_bytes());
    h[20..24].copy_from_slice(&bell.to_le_bytes());
    h[24..32].copy_from_slice(&slot.to_le_bytes());
    h
}

/// Ports no M1 process binds (contract §10.3).
pub const RESERVED_PORTS: [u16; 11] = [
    4185, 4190, 4191, 4194, 18899, 17799, 28899, 27799, 26699, 5185, 5191,
];

/// Whether a configured port is allowed: 0 (tests), or 41000–41999 and
/// not reserved.
pub fn port_allowed(p: u16) -> bool {
    p == 0 || ((41_000..=41_999).contains(&p) && !RESERVED_PORTS.contains(&p))
}

#[cfg(test)]
mod tests {
    #[test]
    fn header_layout() {
        let h = super::overview_header(1, 2, 3, 4, 5);
        assert_eq!(&h[..8], super::OVERVIEW_MAGIC);
        assert_eq!(h[16], 2);
        assert_eq!(h[24], 5);
    }

    #[test]
    fn ports() {
        assert!(super::port_allowed(0));
        assert!(super::port_allowed(41_040));
        assert!(!super::port_allowed(4_190));
        assert!(!super::port_allowed(8_080));
    }
}

#[cfg(feature = "wide-index-read-experimental")]
pub mod wide_read;

/// Opt-in, TEST-ONLY (⑥ chain link slice 3): the creation records and manifests (`/h/creation*`).
#[cfg(feature = "creation-records")]
pub mod creation;
