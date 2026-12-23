//! G-15 / G-16 (runbook §14): the keeper's cluster guard and blank
//! fallbacks. Mock RPCs on 127.0.0.1:0 only; 0 devnet / mainnet calls.
//!
//!   C1 `keeper.toml`: `cluster`, `expected_genesis_hash` (blank = not set;
//!      a malformed or contradicting hash, a non-string refused); without
//!      them the file parses as before
//!   C2 `rpc = ["<primary>", ""]`: blank fallbacks are dropped, a blank
//!      primary is still refused
//!   C3 the start check: the expected chain passes and every client of the
//!      endpoints (port, reveal gate) is behind the same gate, asked once
//!   C4 another chain on `rpc[0]`, on a fallback or on `feed_witness`: the
//!      check fails (the keeper exits) and nothing else is asked of it
//!   C5 `cluster = "devnet"` alone leaves loopback URLs unasked (the
//!      offline rehearsals); `feed = "localnet"` asks nothing
#[path = "../../fclient/tests/support/genesis_mock.rs"]
mod genesis_mock;

use fclient::cluster::{Rule, DEVNET_GENESIS, MAINNET_GENESIS};
use fclient::ports::ChainPort;
use genesis_mock::{mock, Genesis};
use keeper_core::clusterfeed::{pacer, read_port_of, ClusterPort, Endpoints};
use keeper_core::config::KeeperConfig;
use solana_address::Address;

fn toml(extra: &str) -> String {
    format!(
        "program = \"{}\"\nseason = 1\nbeneficiary = \"{}\"\n{extra}",
        Address::new_from_array([3; 32]),
        Address::new_from_array([4; 32])
    )
}

fn cfg(extra: &str) -> KeeperConfig {
    KeeperConfig::from_toml(&toml(extra)).unwrap_or_else(|e| panic!("{extra}: {e}"))
}

const PUBLIC: &str = "https://provider.example/v1/key-zzz";

#[test]
fn c1_cluster_keys() {
    let rule = |extra: &str| cfg(extra).genesis_gate().unwrap().rule_for(PUBLIC);
    let c = cfg("rpc = [\"http://127.0.0.1:41010\"]");
    assert_eq!(
        (c.cluster.clone(), c.expected_genesis_hash.clone()),
        (None, None)
    );
    assert_eq!(rule(""), Rule::NotMainnet);
    assert_eq!(
        rule("cluster = \"devnet\""),
        Rule::Exactly(DEVNET_GENESIS.into())
    );
    assert_eq!(rule("cluster = \"localnet\""), Rule::NotMainnet);
    assert_eq!(
        rule(&format!("expected_genesis_hash = \"{MAINNET_GENESIS}\"")),
        Rule::Exactly(MAINNET_GENESIS.into())
    );
    assert_eq!(
        rule(&format!(
            "cluster = \"devnet\"\nexpected_genesis_hash = \"{DEVNET_GENESIS}\""
        )),
        Rule::Exactly(DEVNET_GENESIS.into())
    );
    // Blank = not set.
    let c = cfg("cluster = \" \"\nexpected_genesis_hash = \"\"");
    assert_eq!((c.cluster, c.expected_genesis_hash), (None, None));
    for (bad, why) in [
        (
            format!("cluster = \"devnet\"\nexpected_genesis_hash = \"{MAINNET_GENESIS}\""),
            "is not cluster `devnet`'s",
        ),
        (
            "expected_genesis_hash = \"nope\"".to_string(),
            "not a base58 32-byte hash",
        ),
        ("cluster = 7".to_string(), "`cluster` must be a string"),
    ] {
        let e = KeeperConfig::from_toml(&toml(&bad)).unwrap_err();
        assert!(e.contains(why), "{bad}: {e}");
    }
}

#[test]
fn c2_blank_fallbacks_are_dropped() {
    for list in [
        "\"https://a.example/\", \"\"",
        "\"https://a.example/\", \" \", \"\"",
    ] {
        let c = cfg(&format!("rpc = [{list}]\nfeed = \"rpc\""));
        assert_eq!(c.rpc, vec!["https://a.example/"], "{list}");
        c.check_feed().unwrap();
        let ep = Endpoints::from_config(&c, &pacer(&c), None).unwrap();
        assert!(ep.fallbacks.is_empty());
    }
    let c = cfg("rpc = [\"https://a.example/\", \"\", \"https://b.example/\"]\nfeed = \"rpc\"");
    assert_eq!(c.rpc, vec!["https://a.example/", "https://b.example/"]);
    // A blank primary is not "no RPC": still refused.
    let e = KeeperConfig::from_toml(&toml(
        "rpc = [\"\", \"https://b.example/\"]\nfeed = \"rpc\"",
    ))
    .unwrap_err();
    assert!(e.contains("not http(s)"), "{e}");
}

fn rpc_cfg(urls: &[&str], extra: &str) -> KeeperConfig {
    let list: Vec<String> = urls.iter().map(|u| format!("\"{u}\"")).collect();
    cfg(&format!(
        "rpc = [{}]\nfeed = \"rpc\"\nfeed_store = \"off\"\nrpc_min_gap_ms = 0\nrpc_feed_gap_ms = 0\n{extra}",
        list.join(", ")
    ))
}

fn hash(h: &str) -> String {
    format!("expected_genesis_hash = \"{h}\"")
}

#[tokio::test]
async fn c3_expected_chain_passes_and_every_client_shares_the_gate() {
    let (a, b) = (
        mock(&[Genesis::Hash(DEVNET_GENESIS)]).await,
        mock(&[Genesis::Hash(DEVNET_GENESIS)]).await,
    );
    let c = rpc_cfg(
        &[&a.url, &b.url],
        &format!("cluster = \"devnet\"\n{}", hash(DEVNET_GENESIS)),
    );
    let ep = Endpoints::from_config(&c, &pacer(&c), None).unwrap();
    assert_eq!(ep.check_cluster(&c).await, Ok(vec![]));
    let port = ClusterPort::from_endpoints(&c, &ep).unwrap();
    let gate = read_port_of(&c, &ep);
    assert!(port.port.rpc.genesis.is_some() && gate.rpc.genesis.is_some());
    let _ = port.blockhash().await;
    let _ = gate.blockhash().await;
    assert_eq!(a.count("getGenesisHash"), 1);
    assert_eq!(b.methods(), vec!["getGenesisHash"]);
    assert_eq!(a.count("getLatestBlockhash"), 2, "{:?}", a.methods());
}

#[tokio::test]
async fn c4_another_chain_stops_the_keeper() {
    let dev = mock(&[Genesis::Hash(DEVNET_GENESIS)]).await;
    let main = mock(&[Genesis::Hash(MAINNET_GENESIS)]).await;
    // rpc[0], then a fallback.
    for (urls, at) in [
        (vec![main.url.clone(), dev.url.clone()], "RPC #0"),
        (vec![dev.url.clone(), main.url.clone()], "RPC #1"),
    ] {
        let urls: Vec<&str> = urls.iter().map(String::as_str).collect();
        let c = rpc_cfg(&urls, &hash(DEVNET_GENESIS));
        let ep = Endpoints::from_config(&c, &pacer(&c), None).unwrap();
        let e = ep.check_cluster(&c).await.unwrap_err();
        assert!(
            e.contains(at) && e.contains("mainnet-beta's") && e.contains("not devnet's"),
            "{e}"
        );
    }
    // The feed witness.
    let c = rpc_cfg(
        &[&dev.url],
        &format!("{}\nfeed_witness = \"{}\"", hash(DEVNET_GENESIS), main.url),
    );
    let ep = Endpoints::from_config(&c, &pacer(&c), None).unwrap();
    let e = ep.check_cluster(&c).await.unwrap_err();
    assert!(
        e.starts_with("`feed_witness`: RPC #0") && e.contains("mainnet-beta's"),
        "{e}"
    );
    assert!(main.used().is_empty(), "{:?}", main.methods());
}

#[tokio::test]
async fn c5_loopback_is_left_alone_without_a_hash() {
    let main = mock(&[Genesis::Hash(MAINNET_GENESIS)]).await;
    for extra in ["cluster = \"devnet\"", ""] {
        let c = rpc_cfg(&[&main.url], extra);
        let ep = Endpoints::from_config(&c, &pacer(&c), None).unwrap();
        assert_eq!(ep.check_cluster(&c).await, Ok(vec![]));
    }
    let c = cfg(&format!("rpc = [\"{}\"]", main.url));
    let ep = Endpoints::from_config(&c, &pacer(&c), None).unwrap();
    assert_eq!(ep.check_cluster(&c).await, Ok(vec![]));
    assert_eq!(main.count("getGenesisHash"), 0);
}
