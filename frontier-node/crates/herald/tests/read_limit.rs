//! v1-load-test: the per-client-address limit on the `/h/*` reads
//! (`src/readlimit.rs`, `--read-limit`), over real loopback TCP on a free
//! port. Behind the TLS proxy the client is the last `X-Forwarded-For` entry
//! (the peer here is loopback).
//!
//!   R1 one address: BURST reads, then 429 TooManyReads with Retry-After
//!   R2 another address has its own bucket; an IPv6 address shares its /64
//!   R3 loopback (no X-Forwarded-For: the AI residents, MCP, judges) is exempt
//!   R4 `/h/ws` and `/frontier/*` do not count and are not refused by it
//!   R5 `App::new` carries the default limit (600 then 60/s); `off` = none

mod common;

use std::sync::{Arc, OnceLock, RwLock};

use common::tmp;
use fclient::ports::ChainInfo;
use herald_fold::clash::Provisional;
use herald_fold::files::Out;
use herald_fold::fixture;
use herald_fold::fold::{Fold, FoldCfg};
use herald_fold::readlimit::{parse_read_limit, ReadLimit, ReadLimiter, READ_LIMIT_DEFAULT};
use herald_fold::server::{self, App};
use herald_fold::views::SeasonStatic;
use serde_json::json;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::broadcast;

/// The port the test's herald got.
static PORT: OnceLock<u16> = OnceLock::new();

fn drand() -> ChainInfo {
    ChainInfo {
        public_key: [0; 96],
        period: 3,
        genesis_time: 1_692_803_367,
        genesis_seed: [0; 32],
        chain_hash: [0; 32],
        scheme: "bls-unchained-g1-rfc9380".into(),
        beacon_id: "test".into(),
    }
}

fn app(name: &str) -> App {
    let dir = tmp(name);
    let mut f = Fold::new(
        FoldCfg {
            program: fixture::program(),
            season_id: fixture::SEASON_ID,
            builder: Arc::new(Provisional),
            exact_post: true,
        },
        Out::new(&dir),
    );
    for t in &fixture::mini_season(2) {
        f.apply(t);
    }
    let (diffs, _) = broadcast::channel(16);
    App::new(
        Arc::new(RwLock::new(f)),
        Out::new(&dir),
        SeasonStatic {
            cluster: "localnet".into(),
            drand: drand(),
            quotas: json!({}),
        },
        diffs,
    )
}

/// One request on its own connection; (status, head + body text).
async fn get(path: &str, xff: Option<&str>) -> (u16, String) {
    tokio::time::timeout(std::time::Duration::from_secs(10), async {
        let mut s = tokio::net::TcpStream::connect(("127.0.0.1", *PORT.get().unwrap()))
            .await
            .unwrap();
        let fwd = xff.map_or(String::new(), |a| format!("X-Forwarded-For: {a}\r\n"));
        s.write_all(
            format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\n{fwd}Connection: close\r\n\r\n")
                .as_bytes(),
        )
        .await
        .unwrap();
        let mut got = vec![];
        s.read_to_end(&mut got).await.unwrap();
        let text = String::from_utf8_lossy(&got).to_string();
        let status = text
            .split(' ')
            .nth(1)
            .and_then(|c| c.parse().ok())
            .unwrap_or(0);
        (status, text)
    })
    .await
    .unwrap_or_else(|_| panic!("no answer within 10 s to {path}"))
}

#[test]
fn r5_default_and_off() {
    let a = app("read-limit-default");
    assert_eq!(a.reads.limit(), Some(READ_LIMIT_DEFAULT));
    assert_eq!(
        READ_LIMIT_DEFAULT,
        ReadLimit {
            burst: 600.0,
            per_second: 60.0
        }
    );
    assert_eq!(parse_read_limit("off"), Ok(None));
}

#[tokio::test]
async fn r1_r4_over_real_tcp() {
    let mut a = app("read-limit-tcp");
    // 5 reads, then one per 100 s: no refill can happen while the test runs (slow CI too)
    a.reads = ReadLimiter::new(Some(ReadLimit {
        burst: 5.0,
        per_second: 0.01,
    }));
    let l = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .unwrap();
    PORT.set(l.local_addr().unwrap().port()).unwrap();
    tokio::spawn(server::serve(l, Arc::new(a)));

    // R1
    for i in 0..5 {
        let (s, t) = get("/h/season", Some("198.51.100.7")).await;
        assert_eq!(s, 200, "read {i}: {t}");
    }
    let (s, t) = get("/h/status", Some("198.51.100.7")).await;
    assert_eq!(s, 429, "{t}");
    assert!(t.contains("TooManyReads"), "{t}");
    let lower = t.to_ascii_lowercase();
    let wait: u64 = lower
        .split("\r\nretry-after: ")
        .nth(1)
        .and_then(|v| v.split("\r\n").next())
        .and_then(|v| v.parse().ok())
        .unwrap_or_else(|| panic!("Retry-After: {t}"));
    assert!((90..=100).contains(&wait), "one token in ~100 s: {wait}");
    // the security headers still go on a refusal
    assert!(lower.contains("x-content-type-options: nosniff"), "{t}");
    // the address is the LAST entry (the one the proxy appended)
    let (s, _) = get("/h/season", Some("198.51.100.7, 203.0.113.99")).await;
    assert_eq!(s, 200, "203.0.113.99 is a fresh client");
    let (s, _) = get("/h/season", Some("203.0.113.99, 198.51.100.7")).await;
    assert_eq!(s, 429, "198.51.100.7 is still out of reads");

    // R2
    assert_eq!(get("/h/season", Some("198.51.100.8")).await.0, 200);
    for i in 0..5 {
        let a = format!("2001:db8:5:5::{}", i + 1);
        assert_eq!(get("/h/season", Some(&a)).await.0, 200, "{a}");
    }
    assert_eq!(
        get("/h/season", Some("2001:db8:5:5:ffff::1")).await.0,
        429,
        "same /64"
    );
    assert_eq!(get("/h/season", Some("2001:db8:5:6::1")).await.0, 200);

    // R3
    for _ in 0..20 {
        assert_eq!(get("/h/season", None).await.0, 200);
    }

    // R4: an exhausted address still reaches /h/ws (not a WS request here → 400)
    // and /frontier/* (no --web → 404), never 429
    let (s, t) = get("/h/ws", Some("198.51.100.7")).await;
    assert_eq!(s, 400, "{t}");
    let (s, t) = get("/frontier/index.html", Some("198.51.100.7")).await;
    assert_eq!(s, 404, "{t}");
    // a refused read stays refused (the refusals above did not refill it)
    assert_eq!(get("/h/season", Some("198.51.100.7")).await.0, 429);
}
