//! v1-rpc-fallback: the keeper's `rpc` list (runbook §14 G-1). No fixed
//! ports: the mock RPC binds 127.0.0.1:0.
//!
//!   K1 `feed = "rpc"`: rpc[1..] are fallbacks, each on its own pacer
//!      (same gaps); every client of the port carries them
//!   K2 one URL / `feed = "localnet"`: no fallback (the keeper before G-1)
//!   K3 `keeper.toml`: `rpc_header_file`, a repeated `rpc` URL refused
//!   K4 the port's chain reads fail over from a dead primary; a send after
//!      a 5xx is not passed on; the header reaches the primary only
use std::sync::{Arc, Mutex};
use std::time::Duration;

use fclient::https::RpcHeader;
use fclient::ports::ChainPort;
use keeper_core::clusterfeed::{pacer, read_port_of, ClusterPort, Endpoints};
use keeper_core::config::{FeedSource, KeeperConfig};
use serde_json::{json, Value};
use solana_address::Address;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

fn base(extra: &str) -> String {
    format!(
        "program = \"{}\"\nseason = 1\nbeneficiary = \"{}\"\n{extra}",
        Address::new_from_array([3; 32]),
        Address::new_from_array([4; 32])
    )
}

fn two(feed: &str) -> KeeperConfig {
    KeeperConfig::from_toml(&base(&format!(
        "rpc = [\"https://primary.example/v1?api-key=zz\", \"https://api.devnet.solana.com\"]\n{feed}"
    )))
    .unwrap()
}

#[test]
fn k1_feed_rpc_lists_fallbacks_on_their_own_pacers() {
    let c = two("feed = \"rpc\"");
    let p = pacer(&c);
    let ep = Endpoints::from_config(&c, &p, None).unwrap();
    assert_eq!(ep.primary, c.rpc[0]);
    assert_eq!(ep.fallbacks.len(), 1);
    let (u, fp) = &ep.fallbacks[0];
    assert_eq!(u, "https://api.devnet.solana.com");
    let (pp, fp) = (p.unwrap(), fp.clone().unwrap());
    assert!(!Arc::ptr_eq(&pp, &fp), "a pacer of its own");
    assert_eq!(
        (fp.min_gap, fp.gap_of("getTransaction")),
        (pp.min_gap, pp.gap_of("getTransaction"))
    );
    assert_eq!(
        ep.describe(),
        "https://primary.example, fallback https://api.devnet.solana.com"
    );
    let port = ClusterPort::from_endpoints(&c, &ep).unwrap();
    assert_eq!(port.port.rpc.fallbacks.len(), 1);
    assert!(Arc::ptr_eq(
        port.port.rpc.fallbacks[0].pacer.as_ref().unwrap(),
        &fp
    ));
    let gate = read_port_of(&c, &ep);
    assert_eq!(gate.rpc.fallbacks.len(), 1);
}

#[test]
fn k2_one_url_or_localnet_has_no_fallback() {
    let c = KeeperConfig::from_toml(&base(
        "rpc = [\"https://api.devnet.solana.com\"]\nfeed = \"rpc\"",
    ))
    .unwrap();
    let p = pacer(&c);
    let ep = Endpoints::from_config(&c, &p, None).unwrap();
    assert!(ep.fallbacks.is_empty());
    assert_eq!(ep.describe(), fclient::https::redact(&c.rpc[0]));
    let port = ClusterPort::from_endpoints(&c, &ep).unwrap();
    assert!(port.port.rpc.fallbacks.is_empty());
    assert!(Arc::ptr_eq(
        port.port.rpc.pacer.as_ref().unwrap(),
        p.as_ref().unwrap()
    ));
    // localnet: a second node is another ledger — first URL alone, as before.
    let c = KeeperConfig::from_toml(&base(
        "rpc = [\"http://127.0.0.1:41010\", \"http://127.0.0.1:41510\"]",
    ))
    .unwrap();
    assert_eq!(c.feed, FeedSource::Localnet);
    let ep = Endpoints::from_config(&c, &pacer(&c), None).unwrap();
    assert!(ep.fallbacks.is_empty());
    assert_eq!(ep.describe(), "http://127.0.0.1:41010");
    // An empty list is refused.
    let mut e = c.clone();
    e.rpc.clear();
    assert!(Endpoints::from_config(&e, &None, None).is_err());
}

#[test]
fn k3_keeper_toml_header_file_and_repeats() {
    let c = KeeperConfig::from_toml(&base(
        "rpc = [\"https://a.example\"]\nfeed = \"rpc\"\nrpc_header_file = \"/run/credentials/k/rpc-header\"",
    ))
    .unwrap();
    assert_eq!(
        c.rpc_header_file.as_deref(),
        Some(std::path::Path::new("/run/credentials/k/rpc-header"))
    );
    assert_eq!(
        KeeperConfig::from_toml(&base("rpc = [\"https://a.example\"]\nfeed = \"rpc\""))
            .unwrap()
            .rpc_header_file,
        None
    );
    let e = KeeperConfig::from_toml(&base("rpc_header_file = \"\"")).unwrap_err();
    assert!(e.contains("rpc_header_file"), "{e}");
    let e = KeeperConfig::from_toml(&base(
        "rpc = [\"https://a.example/?k=s3cret\", \"https://a.example/?k=s3cret\"]\nfeed = \"rpc\"",
    ))
    .unwrap_err();
    assert!(e.contains("repeats") && !e.contains("s3cret"), "{e}");
}

type Seen = Arc<Mutex<Vec<(String, String)>>>;

/// A mock RPC on port 0: every method answers per `f`; records (method, head).
async fn mock(f: fn(&str) -> (u16, Value)) -> (String, Seen) {
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/", l.local_addr().unwrap());
    let seen: Seen = Default::default();
    let s2 = seen.clone();
    tokio::spawn(async move {
        while let Ok((mut c, _)) = l.accept().await {
            let seen = s2.clone();
            tokio::spawn(async move {
                let mut buf = Vec::new();
                let mut tmp = [0u8; 8192];
                loop {
                    let n = c.read(&mut tmp).await.unwrap_or(0);
                    if n == 0 {
                        return;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                    if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        let head = String::from_utf8_lossy(&buf[..i]).to_string();
                        let len: usize = head
                            .to_lowercase()
                            .lines()
                            .find_map(|l| l.strip_prefix("content-length:"))
                            .and_then(|v| v.trim().parse().ok())
                            .unwrap_or(0);
                        while buf.len() < i + 4 + len {
                            let n = c.read(&mut tmp).await.unwrap_or(0);
                            if n == 0 {
                                break;
                            }
                            buf.extend_from_slice(&tmp[..n]);
                        }
                        let q: Value = serde_json::from_slice(&buf[i + 4..]).unwrap_or_default();
                        let m = q["method"].as_str().unwrap_or("").to_string();
                        seen.lock().unwrap().push((m.clone(), head));
                        let (status, result) = f(&m);
                        let body =
                            json!({"jsonrpc": "2.0", "id": q["id"], "result": result}).to_string();
                        let r = format!("HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                        let _ = c.write_all(r.as_bytes()).await;
                        let _ = c.shutdown().await;
                        return;
                    }
                }
            });
        }
    });
    (url, seen)
}

fn clock(m: &str) -> (u16, Value) {
    match m {
        "getAccountInfo" | "getMultipleAccounts" => {
            (200, json!({"context": {"slot": 1}, "value": [null]}))
        }
        _ => (200, json!(7)),
    }
}

#[test]
fn k4_port_reads_fail_over_sends_do_not() {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap();
    rt.block_on(async {
        let dead = {
            let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            format!("http://{}/", l.local_addr().unwrap())
        };
        let (fb, fseen) = mock(clock).await;
        let c = KeeperConfig::from_toml(&base(&format!(
            "rpc = [\"{dead}\", \"{fb}\"]\nfeed = \"rpc\"\nrpc_min_gap_ms = 1"
        )))
        .unwrap();
        let ep = Endpoints::from_config(&c, &pacer(&c), None).unwrap();
        let port = ClusterPort::from_endpoints(&c, &ep).unwrap();
        let a = [Address::new_from_array([9; 32])];
        assert_eq!(port.accounts(&a, 0).await.unwrap(), vec![None]);
        assert_eq!(fseen.lock().unwrap().len(), 1);
        assert_eq!(port.port.rpc.active_index(), 1);

        // A send whose primary answers 502: error, the fallback never sees it.
        let (bad, bseen) = mock(|_| (502, json!(null))).await;
        let (fb2, f2seen) = mock(|_| (200, json!("sig"))).await;
        let c = KeeperConfig::from_toml(&base(&format!(
            "rpc = [\"{bad}\", \"{fb2}\"]\nfeed = \"rpc\"\nrpc_min_gap_ms = 1"
        )))
        .unwrap();
        let h = RpcHeader::parse("X-Api-Key: k4-secret").unwrap();
        let ep = Endpoints::from_config(&c, &pacer(&c), Some(h)).unwrap();
        let port = ClusterPort::from_endpoints(&c, &ep).unwrap();
        let e = port.send(&[1, 2, 3]).await.unwrap_err();
        assert!(!format!("{e:?}").contains("k4-secret"));
        assert_eq!(bseen.lock().unwrap().len(), 1);
        assert!(f2seen.lock().unwrap().is_empty());
        assert!(bseen.lock().unwrap()[0].1.contains("X-Api-Key: k4-secret"));
        // A read on the same port moves on; the header stays with the primary.
        let _ = tokio::time::timeout(Duration::from_secs(5), port.port.rpc.get_slot()).await;
        let f2 = f2seen.lock().unwrap();
        assert_eq!(f2.len(), 1);
        assert!(!f2[0].1.contains("k4-secret"));
    });
}
