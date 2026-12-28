//! G-15 (runbook §14): the cluster guard of `RpcClient`, against local mock
//! RPCs (127.0.0.1:0; 0 devnet / mainnet calls). The mocks are loopback, so
//! every gate here names the hash (`expected_genesis_hash`: loopback URLs
//! are asked too); G7 is the named-cluster gate, which leaves them alone.
//!
//!   G1 the expected chain: asked once per URL per gate, also across
//!      clients; then the calls
//!   G2 another chain on the only URL: nothing but `getGenesisHash` is ever
//!      sent; the start check fails; the error shows position and host only
//!   G3 another chain on the fallback: a read after a dead primary fails
//!      instead of reading it; a `sendTransaction` never reaches it
//!   G4 another chain on the primary, the right one on the fallback: reads
//!      and sends are served by the fallback, the primary gets nothing; the
//!      start check still fails (fail fast)
//!   G5 no answer at start (502, connect refused): a log line, not an error;
//!      the URL is asked again before its first use and used once it answers
//!   G6 a URL that answers `getGenesisHash` with a JSON-RPC error is not
//!      used under an expected hash
//!   G7 no gate, or `cluster = devnet` with loopback URLs: nothing is asked
#[path = "support/genesis_mock.rs"]
mod genesis_mock;

use std::sync::Arc;

use fclient::cluster::{GenesisGate, DEVNET_GENESIS, MAINNET_GENESIS, TESTNET_GENESIS};
use fclient::ports::PortError;
use fclient::rpc::{GenesisCheck, RpcClient};
use genesis_mock::{dead_url, mock, Genesis};
use serde_json::json;

fn devnet() -> Arc<GenesisGate> {
    Arc::new(GenesisGate::new(Some("devnet"), Some(DEVNET_GENESIS)).unwrap())
}

#[tokio::test]
async fn g1_expected_chain_is_asked_once_per_url() {
    let (a, b) = (
        mock(&[Genesis::Hash(DEVNET_GENESIS)]).await,
        mock(&[Genesis::Hash(DEVNET_GENESIS)]).await,
    );
    let gate = devnet();
    let c = RpcClient::new(a.url.clone())
        .with_fallback(b.url.clone(), None)
        .with_genesis_gate(gate.clone());
    assert_eq!(
        c.genesis_checks().await,
        vec![GenesisCheck::Verified, GenesisCheck::Verified]
    );
    assert_eq!(c.check_genesis_at_start().await, Ok(vec![]));
    for _ in 0..3 {
        assert_eq!(c.get_slot().await.unwrap(), 7);
    }
    // Another client of the same gate (the herald and the keeper build
    // several): no second question.
    let c2 = RpcClient::new(a.url.clone()).with_genesis_gate(gate);
    assert_eq!(c2.get_slot().await.unwrap(), 7);
    assert_eq!(a.count("getGenesisHash"), 1);
    assert_eq!(b.methods(), vec!["getGenesisHash"]);
    assert_eq!(a.count("getSlot"), 4);
}

#[tokio::test]
async fn g2_another_chain_is_never_read() {
    for other in [
        MAINNET_GENESIS,
        TESTNET_GENESIS,
        "11111111111111111111111111111111",
    ] {
        let m = mock(&[Genesis::Hash(other)]).await;
        let url = format!("{}v1/key-zzz?api-key=qqq", m.url);
        let c = RpcClient::new(url).with_genesis_gate(devnet());
        let e = c.check_genesis_at_start().await.unwrap_err();
        assert!(e.contains("RPC #0 (http://127.0.0.1:"), "{e}");
        assert!(e.contains("not devnet's"), "{e}");
        assert!(!e.contains("key-zzz") && !e.contains("qqq"), "{e}");
        if other == MAINNET_GENESIS {
            assert!(e.contains("mainnet-beta's"), "{e}");
        }
        for _ in 0..2 {
            let e = c.get_slot().await.unwrap_err();
            assert!(
                matches!(&e, PortError::Unavailable(w) if w.contains("refused")),
                "{e}"
            );
        }
        let e = c
            .call("sendTransaction", json!(["AA=="]))
            .await
            .unwrap_err();
        assert!(matches!(e, PortError::Unavailable(_)), "{e}");
        // Asked once, remembered; nothing else was ever sent.
        assert_eq!(m.methods(), vec!["getGenesisHash"], "{other}");
    }
}

#[tokio::test]
async fn g3_a_fallback_of_another_chain_is_not_failed_over_to() {
    let fb = mock(&[Genesis::Hash(MAINNET_GENESIS)]).await;
    let c = RpcClient::new(dead_url().await)
        .with_fallback(fb.url.clone(), None)
        .with_genesis_gate(devnet());
    let e = c.get_slot().await.unwrap_err();
    assert!(
        matches!(&e, PortError::Unavailable(w) if w.contains("RPC #1") && w.contains("mainnet-beta's")),
        "{e}"
    );
    let e = c
        .call("sendTransaction", json!(["AA=="]))
        .await
        .unwrap_err();
    assert!(!matches!(e, PortError::Rpc { .. }), "{e}");
    assert!(c.get_slot().await.is_err());
    assert!(fb.used().is_empty(), "{:?}", fb.methods());
    assert_eq!(fb.count("getGenesisHash"), 1);
}

#[tokio::test]
async fn g4_a_primary_of_another_chain_gets_nothing() {
    let p = mock(&[Genesis::Hash(MAINNET_GENESIS)]).await;
    let fb = mock(&[Genesis::Hash(DEVNET_GENESIS)]).await;
    let c = RpcClient::new(p.url.clone())
        .with_fallback(fb.url.clone(), None)
        .with_genesis_gate(devnet());
    assert_eq!(c.get_slot().await.unwrap(), 7);
    // Nothing was sent to the refused primary, so the send may go on.
    assert_eq!(
        c.call("sendTransaction", json!(["AA=="])).await.unwrap(),
        json!(7)
    );
    assert_eq!(c.get_slot().await.unwrap(), 7);
    assert!(p.used().is_empty(), "{:?}", p.methods());
    assert_eq!(fb.used(), vec!["getSlot", "sendTransaction", "getSlot"]);
    // The process must still not start on such a list.
    let checks = c.genesis_checks().await;
    assert!(matches!(checks[0], GenesisCheck::Refused(_)), "{checks:?}");
    assert_eq!(checks[1], GenesisCheck::Verified);
    let e = c.check_genesis_at_start().await.unwrap_err();
    assert!(e.contains("RPC #0") && e.contains("mainnet-beta's"), "{e}");
    assert_eq!(p.count("getGenesisHash"), 1);
}

#[tokio::test]
async fn g5_no_answer_is_asked_again_and_not_used_meanwhile() {
    // 502 twice, then devnet.
    let p = mock(&[Genesis::Down, Genesis::Down, Genesis::Hash(DEVNET_GENESIS)]).await;
    let c = RpcClient::new(p.url.clone())
        .with_fallback(dead_url().await, None)
        .with_genesis_gate(devnet());
    let lines = c
        .check_genesis_at_start()
        .await
        .expect("no answer is not another chain");
    assert_eq!(lines.len(), 2, "{lines:?}");
    assert!(lines[0].starts_with("RPC #0 (http://127.0.0.1:") && lines[0].contains("HTTP 502"));
    assert!(
        lines[1].starts_with("RPC #1 (http://127.0.0.1:") && lines[1].contains("transport error")
    );
    // Second 502: the read fails, the URL is still not used unverified.
    let e = c.get_slot().await.unwrap_err();
    assert!(
        !matches!(e, PortError::Unavailable(_)),
        "not a refusal: {e}"
    );
    assert!(p.used().is_empty());
    // It answers: verified, then used.
    assert_eq!(c.get_slot().await.unwrap(), 7);
    assert_eq!(c.get_slot().await.unwrap(), 7);
    assert_eq!(p.count("getGenesisHash"), 3);
    assert_eq!(p.used(), vec!["getSlot", "getSlot"]);
}

#[tokio::test]
async fn g6_an_rpc_error_is_no_genesis_hash() {
    let p = mock(&[Genesis::RpcError]).await;
    let c = RpcClient::new(p.url.clone()).with_genesis_gate(devnet());
    assert_eq!(c.check_genesis_at_start().await.map(|l| l.len()), Ok(1));
    assert!(matches!(c.get_slot().await, Err(PortError::Decode(_))));
    assert!(p.used().is_empty());
}

#[tokio::test]
async fn g7_no_gate_or_loopback_under_a_cluster_name_asks_nothing() {
    let p = mock(&[Genesis::Hash(MAINNET_GENESIS)]).await;
    let plain = RpcClient::new(p.url.clone());
    assert_eq!(plain.get_slot().await.unwrap(), 7);
    assert_eq!(plain.genesis_checks().await, vec![GenesisCheck::NotAsked]);
    // `--cluster devnet` against a local node (the offline rehearsals).
    for cluster in [Some("devnet"), Some("localnet"), None] {
        let named = RpcClient::new(p.url.clone())
            .with_fallback(dead_url().await, None)
            .with_genesis_gate(Arc::new(GenesisGate::new(cluster, None).unwrap()));
        assert_eq!(named.check_genesis_at_start().await, Ok(vec![]));
        assert_eq!(named.get_slot().await.unwrap(), 7);
    }
    assert_eq!(p.count("getGenesisHash"), 0);
    assert_eq!(p.count("getSlot"), 4);
}
