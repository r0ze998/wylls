//! keeper-reserve: what a write may take from its payer's wallet.
//!
//! A version costs its payer the fee. When the write creates an account (an
//! anchor, a seed cache, an arrival slot, an anchor archive) the program
//! also takes that account's rent from the fee payer; it comes back when
//! the account closes. A payer that cannot cover both gets its version
//! refused, so the engine only asks a wallet that can.
//!
//! One number used to stand for all of it: `send_spare_lamports`, kept back
//! in every wallet for every write and set to the rent of the largest
//! account any keeper write creates, an AnchorArchive (6,144 B). Only the
//! `archive` duty needs that much, and it never draws from the march
//! wallets. But a march wallet that did not hold it could not sign a Reveal
//! either, so `reveal_floor` was raised to match, and most of a top-up went
//! into 150 march wallets where no march could ever use it. Here each kind
//! of write has its own figure, at the cluster's rent.

use fclient::rent::RentSysvar;

// The wide accounts' sizes (`frontier_abi::world_index`, a feature-gated
// module), pinned to it below in every build that has it.
const WIDE_RING_SEED: usize = 192;
const WIDE_ARRIVAL_SLOT: usize = 288;
const WIDE_ARRIVAL_DAY: usize = 144;
const WIDE_CLASH_INPUTS: usize = 3_008;
const WIDE_ROSTER: usize = 3_248;
const TERRITORY_PLAYER: usize = 320;

#[cfg(any(feature = "wide-world-experimental", feature = "playable-lane"))]
const _: () = {
    use frontier_abi::world_index as w;
    assert!(w::land::ring_seed::SIZE == WIDE_RING_SEED);
    assert!(w::arrival::wide_arrival_slot::SIZE == WIDE_ARRIVAL_SLOT);
    assert!(w::arrival::wide_arrival_day::SIZE == WIDE_ARRIVAL_DAY);
    assert!(w::arrival::wide_clash_inputs::SIZE == WIDE_CLASH_INPUTS);
    assert!(w::roster::wide_roster::SIZE == WIDE_ROSTER);
    assert!(w::territory::territory_player::SIZE == TERRITORY_PLAYER);
};

/// The kinds of class W: the march wallets pay for these and nothing else.
pub const MARCH_KINDS: [&str; 3] = ["reveal", "exp-reveal", "wide-reveal"];
/// The kind that takes the most from a wallet of the other pool.
pub const DEAREST_TURN_KIND: &str = "archive";

/// Data bytes of the accounts one `kind` write can create at its payer's
/// expense; `None` for a kind this list does not know (a test reads the
/// source and keeps it complete).
///
/// Not here because somebody else pays: a Province (its wedge's
/// ProvinceFund), a Holding (the ticket's or the capture's escrow).
pub fn creates(kind: &str) -> Option<&'static [usize]> {
    use fclient::abi::size as s;
    let sizes: &'static [usize] = match kind {
        "anchor" => &[s::BELL_ANCHOR],
        "anchor-multi" => &[s::BELL_ANCHOR; crate::beacon::MULTI_MAX_REGIONS],
        "seed" => &[s::SEED_CACHE],
        // (the first batch of a region's half day; for the others the duty
        // says that the archive is there)
        "archive" => &[s::ANCHOR_ARCHIVE],
        "open-ring" => &[s::RING_SEED],
        "wide-ring" => &[WIDE_RING_SEED],
        // The first reveal of a province-turn creates both.
        "reveal" => &[s::ARRIVAL_SLOT, s::ARRIVAL_DAY],
        "exp-reveal" | "wide-reveal" => &[WIDE_ARRIVAL_SLOT, WIDE_ARRIVAL_DAY],
        "gather" => &[s::CLASH_INPUTS],
        "exp-gather" | "wide-gather" => &[WIDE_CLASH_INPUTS],
        // (in a turn with arrivals; the duty says when there are none)
        "exp-resolve" => &[WIDE_ROSTER],
        "claim" => &[s::DEFENCE_CLAIM],
        "territory-conquer" => &[TERRITORY_PLAYER],
        // A transfer: what it moves is set per write (`Engine::set_front`).
        crate::engine::PAYER_CARE_KIND => &[],
        "beacon-log"
        | "genesis-seed"
        | "ring-seed"
        | "wide-ring-seed"
        | "extend-frontier"
        | "open-province"
        | "wide-province"
        | "fold"
        | "skip"
        | "ff"
        | "resolve"
        | "return"
        | "settle-departure"
        | "settle-transit"
        | "settle-explore"
        | "settle-ticket"
        | "close"
        | "close-seed"
        | "wide-settle"
        | "wide-final"
        // (that role resolves only turns without arrivals)
        | "wide-resolve"
        | "sweep"
        | "release-dormant"
        | "disband-stranded"
        | "exp-origin"
        | "exp-settle"
        | "wide-settle-departure"
        | "wide-return"
        | "wide-settle-transit"
        | "research-settle"
        | "research-apply"
        | "territory-settle"
        | "territory-decay"
        | "capture"
        | "cmarch"
        | "fmarch"
        | "retire"
        | "ssiege"
        | "csettle"
        | "draid"
        | "nsettle" => &[],
        _ => return None,
    };
    Some(sizes)
}

/// The rent one `kind` write may take from its payer at the cluster's
/// `rent`; 0 before the rent is read and for a write that creates nothing.
pub fn front(kind: &str, rent: Option<&RentSysvar>) -> u64 {
    let (Some(rent), Some(sizes)) = (rent, creates(kind)) else {
        return 0;
    };
    sizes
        .iter()
        .map(|&n| rent.minimum_balance(n).unwrap_or(0))
        .sum()
}

#[cfg(test)]
mod tests {
    //! Numbers and the source text only: no key, no chain.
    use super::*;

    fn at(per_byte: u64) -> RentSysvar {
        RentSysvar {
            lamports_per_byte_year: per_byte,
            exemption_threshold: 1.0,
            burn_percent: 0,
        }
    }

    /// The old spare was the archive's rent to the lamport, and twelve
    /// times what a Reveal can take.
    #[test]
    fn fkc_reserve_the_old_spare_was_the_archives_rent() {
        let r = at(5_080);
        assert_eq!(front("archive", Some(&r)), 31_861_760);
        assert_eq!(front("reveal", Some(&r)), 2_600_960);
        assert_eq!(front("exp-reveal", Some(&r)), 3_495_040);
        assert_eq!(
            front("anchor-multi", Some(&r)),
            7 * front("anchor", Some(&r))
        );
        assert_eq!(front("skip", Some(&r)), 0);
        assert_eq!(front("exp-resolve", Some(&r)), 17_150_080);
        assert_eq!(front("wide-resolve", Some(&r)), 0);
        // At the rate devnet charges today.
        let r = at(2_575);
        assert_eq!(front("archive", Some(&r)), 16_150_400);
        assert_eq!(front("exp-reveal", Some(&r)), 1_771_600);
        assert_eq!(front("archive", None), 0);
    }

    /// Every kind in `src/` is on the list, and no turn write is dearer
    /// than [`DEAREST_TURN_KIND`].
    #[test]
    fn fkc_reserve_every_write_kind_is_listed() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut kinds = std::collections::BTreeSet::new();
        for f in std::fs::read_dir(dir).unwrap() {
            let path = f.unwrap().path();
            if path.extension().is_none_or(|x| x != "rs") {
                continue;
            }
            let text = std::fs::read_to_string(&path).unwrap();
            // (the unit tests at the end of a file use kinds of their own)
            let text = text.split("\n#[cfg(test)]\nmod tests").next().unwrap();
            let lines: Vec<&str> = text.lines().map(str::trim).collect();
            for (i, line) in lines.iter().enumerate() {
                // (a kind handed to a helper stands alone before its tag)
                let handed = lines.get(i + 1).is_some_and(|x| x.starts_with("tag::"));
                let named = line
                    .strip_prefix("kind: \"")
                    .or_else(|| line.split_once("_KIND: &str = \"").map(|x| x.1))
                    .or_else(|| {
                        line.starts_with("pub const KIND_")
                            .then(|| line.split_once("&str = \"").map(|x| x.1))
                            .flatten()
                    })
                    .or_else(|| line.strip_prefix('"').filter(|_| handed));
                if let Some(k) = named.and_then(|x| x.split('"').next()) {
                    kinds.insert(k.to_string());
                }
            }
        }
        assert!(kinds.len() >= 35, "{kinds:?}");
        assert!(kinds.contains("sweep"), "{kinds:?}");
        let r = at(5_080);
        for k in &kinds {
            assert!(creates(k).is_some(), "{k} is not in front::creates");
            assert!(front(k, Some(&r)) <= front(DEAREST_TURN_KIND, Some(&r)));
        }
        for k in MARCH_KINDS {
            assert!(kinds.contains(k), "{k}");
        }
    }
}
