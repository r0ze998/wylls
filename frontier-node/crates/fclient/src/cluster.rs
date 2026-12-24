//! The cluster guard of an RPC URL list (runbook §14 G-15).
//!
//! A Solana RPC names its chain by `getGenesisHash`. The herald
//! (`--source rpc`) and the keeper read and write whatever chain their URLs
//! serve, so a mainnet-beta or testnet URL in a devnet unit (a pasted
//! provider URL, a fallback of another project) was followed silently. A
//! [`GenesisGate`] given to an [`crate::rpc::RpcClient`]
//! ([`crate::rpc::RpcClient::with_genesis_gate`]) makes every URL answer
//! `getGenesisHash` before its first use, once per URL per process; a URL of
//! another chain is refused for the life of the process, one that did not
//! answer is asked again before its next use (never used unverified).
//!
//! Which URL must answer what ([`GenesisGate::rule_for`]):
//!
//! | configured                                   | loopback URL | any other URL            |
//! |----------------------------------------------|--------------|--------------------------|
//! | an explicit hash (`--expected-genesis-hash`) | that hash    | that hash                |
//! | a known cluster name (`devnet`, …)           | not asked    | that cluster's hash      |
//! | neither (`localnet`, a test name, nothing)   | not asked    | anything but mainnet-beta |
//!
//! A loopback URL is not asked unless a hash is given: the offline
//! rehearsals run `--cluster devnet` against `frontier-localnet` or a mock
//! on 127.0.0.1, whose genesis is its own (as the operator CLI's
//! `Endpoint::Loopback`). Everything here but the one `getGenesisHash` call
//! in `rpc.rs` is pure.

use std::collections::HashMap;
use std::str::FromStr;
use std::sync::Mutex;

/// mainnet-beta's genesis hash (the operator CLI's `MAINNET_GENESIS`).
pub const MAINNET_GENESIS: &str = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
/// testnet's genesis hash (the gateway's `CLUSTER_GENESIS.testnet`).
pub const TESTNET_GENESIS: &str = "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY";
/// devnet's genesis hash (the gateway's `CLUSTER_GENESIS.devnet`,
/// `scripts/devnet/health.mjs` `DEVNET_GENESIS`).
pub const DEVNET_GENESIS: &str = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

/// The genesis hash of a public cluster by its name (`mainnet` is
/// `mainnet-beta`); `None`: not a public cluster (`localnet`, a test name).
pub fn genesis_of(cluster: &str) -> Option<&'static str> {
    match cluster.trim() {
        "devnet" => Some(DEVNET_GENESIS),
        "testnet" => Some(TESTNET_GENESIS),
        "mainnet-beta" | "mainnet" => Some(MAINNET_GENESIS),
        _ => None,
    }
}

/// The public cluster a genesis hash belongs to.
pub fn cluster_of(genesis: &str) -> Option<&'static str> {
    match genesis {
        DEVNET_GENESIS => Some("devnet"),
        TESTNET_GENESIS => Some("testnet"),
        MAINNET_GENESIS => Some("mainnet-beta"),
        _ => None,
    }
}

/// `hash` as an error names it: `devnet's (EtWT…)` or `X (not a known
/// public cluster)`.
fn named(hash: &str) -> String {
    match cluster_of(hash) {
        Some(c) => format!("{c}'s ({hash})"),
        None => format!("{hash} (not a known public cluster)"),
    }
}

/// What one URL must answer to `getGenesisHash` before it is used.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Rule {
    /// Not asked (a loopback URL without an explicit hash).
    Skip,
    /// Exactly this hash; anything else, or no hash at all, is not used.
    Exactly(String),
    /// No expectation was configured: anything but mainnet-beta's.
    NotMainnet,
}

/// Whether a URL that answered `got` may be used under `rule` (pure).
/// The error names hashes only, never a URL.
pub fn judge(rule: &Rule, got: &str) -> Result<(), String> {
    match rule {
        Rule::Skip => Ok(()),
        Rule::Exactly(want) if got == want => Ok(()),
        Rule::Exactly(want) => Err(format!(
            "its genesis hash is {}, not {}",
            named(got),
            named(want)
        )),
        Rule::NotMainnet if got == MAINNET_GENESIS => Err(format!(
            "its genesis hash is {}: no cluster or expected genesis hash is configured, and mainnet-beta is never followed without one",
            named(got)
        )),
        Rule::NotMainnet => Ok(()),
    }
}

/// The expectation of one process's RPC URLs and what each URL answered.
/// Shared (`Arc`) by every client of the process, so a URL is asked once.
#[derive(Debug)]
pub struct GenesisGate {
    /// The hash every asked URL must answer (`None`: [`Rule::NotMainnet`]).
    expect: Option<String>,
    /// `expect` was given as a hash: loopback URLs are asked too.
    explicit: bool,
    /// URL → verdict, once it answered (`Err`: refused for good).
    seen: Mutex<HashMap<String, Result<(), String>>>,
}

impl GenesisGate {
    /// The gate of `cluster` (the herald's `--cluster`, the keeper's
    /// `cluster`) and an explicit hash (`--expected-genesis-hash`,
    /// `expected_genesis_hash`). A blank value is absent (an empty systemd
    /// variable). Refused: a hash that is not 32 base58 bytes, and a hash
    /// that contradicts a known cluster name.
    pub fn new(cluster: Option<&str>, explicit: Option<&str>) -> Result<GenesisGate, String> {
        let cluster = cluster.map(str::trim).filter(|c| !c.is_empty());
        let explicit = explicit.map(str::trim).filter(|h| !h.is_empty());
        let named_hash = cluster.and_then(genesis_of);
        let expect = match (explicit, named_hash) {
            (Some(h), named_hash) => {
                if solana_hash::Hash::from_str(h).is_err() {
                    return Err("expected genesis hash: not a base58 32-byte hash".into());
                }
                if let Some(n) = named_hash.filter(|n| *n != h) {
                    return Err(format!(
                        "expected genesis hash {h} is not cluster `{}`'s ({n})",
                        cluster.unwrap_or_default()
                    ));
                }
                Some(h.to_string())
            }
            (None, n) => n.map(str::to_string),
        };
        Ok(GenesisGate {
            expect,
            explicit: explicit.is_some(),
            seen: Mutex::default(),
        })
    }

    /// What `url` must answer (module table).
    pub fn rule_for(&self, url: &str) -> Rule {
        if !self.explicit && crate::http::is_loopback(url) {
            return Rule::Skip;
        }
        match &self.expect {
            Some(h) => Rule::Exactly(h.clone()),
            None => Rule::NotMainnet,
        }
    }

    /// One startup log line saying what is checked.
    pub fn describe(&self) -> String {
        match (&self.expect, self.explicit) {
            (Some(h), true) => format!("every RPC URL must answer genesis hash {}", named(h)),
            (Some(h), false) => format!(
                "every non-loopback RPC URL must answer genesis hash {}",
                named(h)
            ),
            (None, _) => format!(
                "no cluster or expected genesis hash configured: a non-loopback RPC URL is refused only when it answers mainnet-beta's ({MAINNET_GENESIS})"
            ),
        }
    }

    fn map(&self) -> std::sync::MutexGuard<'_, HashMap<String, Result<(), String>>> {
        self.seen.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// `url`'s verdict, when it answered before.
    pub fn verdict(&self, url: &str) -> Option<Result<(), String>> {
        self.map().get(url).cloned()
    }

    /// `url` answered `got`: judged under its rule and remembered.
    pub fn record(&self, url: &str, got: &str) -> Result<(), String> {
        let v = judge(&self.rule_for(url), got);
        self.map().insert(url.to_string(), v.clone());
        v
    }

    /// `url` may be used without a hash ([`Rule::NotMainnet`] only: an
    /// endpoint that answers `getGenesisHash` with a JSON-RPC error).
    pub fn pass(&self, url: &str) {
        self.map().insert(url.to_string(), Ok(()));
    }
}

#[cfg(test)]
mod tests {
    //! G-15, pure part (no socket):
    //!   K1 the three public hashes by name and back
    //!   K2 judge: exact match only; NotMainnet refuses mainnet-beta alone
    //!   K3 gate from flags: cluster name, explicit hash, blank = absent,
    //!      a malformed or contradicting hash refused
    //!   K4 rule per URL: loopback asked only with an explicit hash
    //!   K5 verdicts are remembered per URL; errors name no URL
    use super::*;

    const LOCAL: &str = "http://127.0.0.1:41010";
    const PUBLIC: &str = "https://rpc.example/key-zzz";
    /// A well-formed hash of no public cluster.
    const OTHER: &str = "11111111111111111111111111111111";

    #[test]
    fn k1_public_clusters() {
        for (n, h) in [
            ("devnet", DEVNET_GENESIS),
            ("testnet", TESTNET_GENESIS),
            ("mainnet-beta", MAINNET_GENESIS),
        ] {
            assert_eq!(genesis_of(n), Some(h));
            assert_eq!(cluster_of(h), Some(n));
            assert!(solana_hash::Hash::from_str(h).is_ok(), "{n}");
        }
        assert_eq!(genesis_of("mainnet"), Some(MAINNET_GENESIS));
        assert_eq!(genesis_of(" devnet "), Some(DEVNET_GENESIS));
        for n in ["localnet", "fixture", "", "Devnet"] {
            assert_eq!(genesis_of(n), None, "{n}");
        }
        assert_eq!(cluster_of(OTHER), None);
    }

    #[test]
    fn k2_judge() {
        let dev = Rule::Exactly(DEVNET_GENESIS.into());
        assert_eq!(judge(&dev, DEVNET_GENESIS), Ok(()));
        for got in [MAINNET_GENESIS, TESTNET_GENESIS, OTHER, ""] {
            let e = judge(&dev, got).unwrap_err();
            assert!(e.contains("not devnet's"), "{e}");
        }
        let e = judge(&dev, MAINNET_GENESIS).unwrap_err();
        assert!(e.contains("mainnet-beta's"), "{e}");
        assert!(judge(&Rule::NotMainnet, MAINNET_GENESIS).is_err());
        for got in [DEVNET_GENESIS, TESTNET_GENESIS, OTHER] {
            assert_eq!(judge(&Rule::NotMainnet, got), Ok(()));
        }
        assert_eq!(judge(&Rule::Skip, MAINNET_GENESIS), Ok(()));
    }

    #[test]
    fn k3_gate_from_flags() {
        let rule =
            |c: Option<&str>, h: Option<&str>| GenesisGate::new(c, h).unwrap().rule_for(PUBLIC);
        assert_eq!(
            rule(Some("devnet"), None),
            Rule::Exactly(DEVNET_GENESIS.into())
        );
        assert_eq!(
            rule(Some("mainnet-beta"), None),
            Rule::Exactly(MAINNET_GENESIS.into())
        );
        assert_eq!(rule(Some("localnet"), None), Rule::NotMainnet);
        assert_eq!(rule(None, None), Rule::NotMainnet);
        // Blank values (an empty systemd variable) are absent.
        assert_eq!(
            rule(Some("devnet"), Some("  ")),
            Rule::Exactly(DEVNET_GENESIS.into())
        );
        assert_eq!(rule(Some(""), Some("")), Rule::NotMainnet);
        assert_eq!(
            rule(Some("localnet"), Some(OTHER)),
            Rule::Exactly(OTHER.into())
        );
        assert_eq!(rule(None, Some(OTHER)), Rule::Exactly(OTHER.into()));
        assert_eq!(
            rule(Some("devnet"), Some(DEVNET_GENESIS)),
            Rule::Exactly(DEVNET_GENESIS.into())
        );
        let e = GenesisGate::new(Some("devnet"), Some(MAINNET_GENESIS)).unwrap_err();
        assert!(e.contains("is not cluster `devnet`'s"), "{e}");
        for bad in ["not-a-hash", "EtWTRABZaYq6iMfeYKouRu166", "0OIl"] {
            let e = GenesisGate::new(None, Some(bad)).unwrap_err();
            assert!(e.contains("not a base58 32-byte hash"), "{e}");
        }
    }

    #[test]
    fn k4_loopback_is_asked_only_with_an_explicit_hash() {
        let named = GenesisGate::new(Some("devnet"), None).unwrap();
        for u in [LOCAL, "http://localhost:8899/", "http://[::1]:8899"] {
            assert_eq!(named.rule_for(u), Rule::Skip, "{u}");
        }
        // A public host that merely starts like loopback is asked.
        for u in [
            PUBLIC,
            "http://127.0.0.1.example/",
            "http://127.0.0.1:1@rpc.example/",
        ] {
            assert_eq!(
                named.rule_for(u),
                Rule::Exactly(DEVNET_GENESIS.into()),
                "{u}"
            );
        }
        assert_eq!(
            GenesisGate::new(None, None).unwrap().rule_for(LOCAL),
            Rule::Skip
        );
        let explicit = GenesisGate::new(Some("localnet"), Some(OTHER)).unwrap();
        assert_eq!(explicit.rule_for(LOCAL), Rule::Exactly(OTHER.into()));
        assert!(named.describe().contains("non-loopback"));
        assert!(!explicit.describe().contains("non-loopback"));
    }

    #[test]
    fn k5_verdicts_are_remembered_and_name_no_url() {
        let g = GenesisGate::new(Some("devnet"), None).unwrap();
        assert_eq!(g.verdict(PUBLIC), None);
        let e = g.record(PUBLIC, MAINNET_GENESIS).unwrap_err();
        assert!(!e.contains("key-zzz") && !e.contains("rpc.example"), "{e}");
        assert_eq!(g.verdict(PUBLIC), Some(Err(e)));
        let other = "https://other.example/";
        assert_eq!(g.record(other, DEVNET_GENESIS), Ok(()));
        assert_eq!(g.verdict(other), Some(Ok(())));
        let lenient = GenesisGate::new(None, None).unwrap();
        lenient.pass(PUBLIC);
        assert_eq!(lenient.verdict(PUBLIC), Some(Ok(())));
    }
}
