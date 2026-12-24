//! v1-herald-harden: the accept loop (`src/conn.rs`: header timeout,
//! connection cap), `Retry-After` on the socket caps and the chat's
//! `SlowDown`, and the `/gw` body refused before it is read — over real
//! loopback TCP on 127.0.0.1:41828 (the herald) and 41829 (a stand-in relay;
//! the v1 range 41826–41829). Every peer here is loopback, so the loopback
//! header timeout is the one set short; behind the TLS proxy the client is
//! the last `X-Forwarded-For` entry.
//!
//!   C1 a half-sent head is closed after the header timeout; a whole one is answered
//!   C2 an idle keep-alive connection is closed after it too; an upgraded WS socket is not
//!   C3 at most N HTTP connections: the next waits until one closes; upgraded sockets leave the count
//!   C4 `429 TooManySocketsFromClient` (WS /h/ws, /h/chat/ws) and `429 SlowDown` carry Retry-After
//!   C5 /gw: a body over 64 KiB is `413 BodyTooLarge` (JSON), never kept (read and dropped up to
//!      1 MiB, a larger declared length refused at once); a slow body within it is not cut; the
//!      relay's `Retry-After` comes back
//!   C6 `App::new` carries the defaults (10 s / 120 s, 16,384; /gw body 30 s / 60 s)
//!   C7 (v1-herald-gw-body, runbook G-10) /gw: a body that stalls, or trickles a byte at a time,
//!      after a whole head gets `408 RequestTimeout` (JSON, `Connection: close`) at the body
//!      deadline (one deadline for the whole body, not an idle timer); with `--body-timeout off`
//!      (a second herald on 41827) the same stalled body is still open after the deadline and
//!      answered once it ends, as before

mod common;

use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use common::tmp;
use fclient::ports::ChainInfo;
use herald_fold::clash::Provisional;
use herald_fold::conn::{
    ConnCfg, BODY_TIMEOUT_LOOPBACK, BODY_TIMEOUT_REMOTE, HEADER_TIMEOUT_LOOPBACK,
    HEADER_TIMEOUT_REMOTE,
};
use herald_fold::files::Out;
use herald_fold::fixture;
use herald_fold::fold::{Fold, FoldCfg};
use herald_fold::server::{self, App, GW_MAX_BODY, WS_PER_CLIENT};
use herald_fold::views::SeasonStatic;
use herald_fold::ws::WsCfg;
use serde_json::json;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::sync::broadcast;

const PORT: u16 = 41828;
const RELAY: u16 = 41829;
/// C7's second herald, with the body deadline off.
const PORT_OFF: u16 = 41827;
/// The /gw body deadline under test (longer than C5's 6 s slow body, which must still pass).
const B: Duration = Duration::from_millis(8_000);
/// The loopback header timeout under test.
const T: Duration = Duration::from_millis(1_000);
/// At most this many HTTP connections in the test.
const CAP: usize = 8;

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

async fn connect() -> TcpStream {
    TcpStream::connect(("127.0.0.1", PORT)).await.unwrap()
}

/// Reads until the peer closes (or `within` passes: None).
async fn until_closed(s: &mut TcpStream, within: Duration) -> Option<Vec<u8>> {
    let mut got = vec![];
    tokio::time::timeout(within, s.read_to_end(&mut got))
        .await
        .ok()
        .map(|_| got)
}

/// Reads one answer head (up to the blank line), without waiting for a close.
async fn head(s: &mut TcpStream) -> String {
    let mut got = vec![];
    let mut b = [0u8; 1];
    tokio::time::timeout(Duration::from_secs(10), async {
        while !got.ends_with(b"\r\n\r\n") {
            if s.read(&mut b).await.unwrap() == 0 {
                break;
            }
            got.push(b[0]);
        }
    })
    .await
    .expect("an answer head within 10 s");
    String::from_utf8_lossy(&got).to_ascii_lowercase()
}

fn status(t: &str) -> u16 {
    t.split(' ')
        .nth(1)
        .and_then(|c| c.parse().ok())
        .unwrap_or(0)
}

fn retry_after(t: &str) -> Option<String> {
    t.to_ascii_lowercase()
        .split("\r\nretry-after: ")
        .nth(1)
        .and_then(|v| v.split("\r\n").next())
        .map(String::from)
}

/// One request on its own connection: the whole answer text.
async fn request(raw: &[u8]) -> String {
    let mut s = connect().await;
    s.write_all(raw).await.unwrap();
    let got = until_closed(&mut s, Duration::from_secs(10))
        .await
        .expect("an answer within 10 s");
    String::from_utf8_lossy(&got).to_string()
}

fn get(path: &str, xff: Option<&str>) -> Vec<u8> {
    let fwd = xff.map_or(String::new(), |a| format!("X-Forwarded-For: {a}\r\n"));
    format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\n{fwd}Connection: close\r\n\r\n").into_bytes()
}

/// A WebSocket upgrade of `path`; the open socket on 101, else the refusal head.
async fn ws(path: &str, xff: Option<&str>) -> Result<TcpStream, String> {
    let mut s = connect().await;
    let fwd = xff.map_or(String::new(), |a| format!("X-Forwarded-For: {a}\r\n"));
    s.write_all(
        format!(
            "GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\n{fwd}Connection: Upgrade\r\nUpgrade: websocket\r\n\
             Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"
        )
        .as_bytes(),
    )
    .await
    .unwrap();
    let h = head(&mut s).await;
    if status(&h) == 101 {
        Ok(s)
    } else {
        Err(h)
    }
}

/// A relay stand-in: answers every request `429 RateLimited` with `Retry-After: 7`, and says how
/// many body bytes it was sent.
async fn fake_relay() {
    let l = tokio::net::TcpListener::bind(("127.0.0.1", RELAY))
        .await
        .unwrap_or_else(|e| panic!("127.0.0.1:{RELAY} must be free: {e}"));
    tokio::spawn(async move {
        loop {
            let (mut s, _) = l.accept().await.unwrap();
            tokio::spawn(async move {
                let mut got = vec![];
                let mut b = [0u8; 4096];
                loop {
                    let n = s.read(&mut b).await.unwrap_or(0);
                    if n == 0 {
                        break;
                    }
                    got.extend_from_slice(&b[..n]);
                    if let Some(end) = got.windows(4).position(|w| w == b"\r\n\r\n") {
                        let h = String::from_utf8_lossy(&got[..end]).to_ascii_lowercase();
                        let len: usize = h
                            .split("content-length: ")
                            .nth(1)
                            .and_then(|v| v.split("\r\n").next())
                            .and_then(|v| v.parse().ok())
                            .unwrap_or(0);
                        if got.len() >= end + 4 + len {
                            let body = format!(r#"{{"code":"RateLimited","got":{len}}}"#);
                            let _ = s
                                .write_all(
                                    format!(
                                        "HTTP/1.1 429 Too Many Requests\r\nContent-Type: application/json\r\n\
                                         Retry-After: 7\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                                        body.len()
                                    )
                                    .as_bytes(),
                                )
                                .await;
                            break;
                        }
                    }
                }
            });
        }
    });
}

#[test]
fn c6_defaults() {
    let a = app("conn-defaults");
    assert_eq!(a.conn, ConnCfg::default());
    assert_eq!(a.conn.header_timeout_remote, Some(HEADER_TIMEOUT_REMOTE));
    assert_eq!(HEADER_TIMEOUT_REMOTE, Duration::from_secs(10));
    assert_eq!(HEADER_TIMEOUT_LOOPBACK, Duration::from_secs(120));
    assert_eq!(a.conn.max_connections, Some(16_384));
    assert_eq!(a.conn.body_timeout_remote, Some(BODY_TIMEOUT_REMOTE));
    assert_eq!(a.conn.body_timeout_loopback, Some(BODY_TIMEOUT_LOOPBACK));
    assert_eq!(BODY_TIMEOUT_REMOTE, Duration::from_secs(30));
    assert_eq!(BODY_TIMEOUT_LOOPBACK, Duration::from_secs(60));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn c1_c5_over_real_tcp() {
    let mut a = app("conn-tcp");
    a.conn = ConnCfg {
        header_timeout_remote: Some(T),
        header_timeout_loopback: Some(T),
        max_connections: Some(CAP),
        body_timeout_remote: Some(B),
        body_timeout_loopback: Some(B),
    };
    a.ws = WsCfg {
        heartbeat: Duration::from_millis(300),
        ..WsCfg::default()
    };
    a.relay = Some(format!("127.0.0.1:{RELAY}"));
    a.chat = Some(Arc::new(
        herald_fold::chat::Chat::open(tmp("conn-chat"), None).unwrap(),
    ));
    fake_relay().await;
    let l = tokio::net::TcpListener::bind(("127.0.0.1", PORT))
        .await
        .unwrap_or_else(|e| panic!("127.0.0.1:{PORT} must be free: {e}"));
    tokio::spawn(server::serve(l, Arc::new(a)));
    // C7's herald with the body deadline off (all else as above)
    let mut off = app("conn-tcp-off");
    off.conn = ConnCfg {
        header_timeout_remote: Some(T),
        header_timeout_loopback: Some(T),
        max_connections: Some(CAP),
        body_timeout_remote: None,
        body_timeout_loopback: None,
    };
    off.relay = Some(format!("127.0.0.1:{RELAY}"));
    let l = tokio::net::TcpListener::bind(("127.0.0.1", PORT_OFF))
        .await
        .unwrap_or_else(|e| panic!("127.0.0.1:{PORT_OFF} must be free: {e}"));
    tokio::spawn(server::serve(l, Arc::new(off)));

    // C1: half a head → closed after T (hyper sends nothing or a 408), never answered
    let mut s = connect().await;
    let t0 = Instant::now();
    s.write_all(b"GET /h/season HTTP/1.1\r\nHost: 127.0.0.1\r\n")
        .await
        .unwrap();
    let got = until_closed(&mut s, Duration::from_secs(10))
        .await
        .expect("a half-sent head is closed within 10 s");
    let took = t0.elapsed();
    assert!(
        took >= T - Duration::from_millis(100),
        "closed after {took:?}"
    );
    let text = String::from_utf8_lossy(&got);
    assert!(text.is_empty() || status(&text) == 408, "{text}");
    // ... one byte at a time does not keep it open either (the clock runs from the head's start)
    let mut s = connect().await;
    let t0 = Instant::now();
    let slow = tokio::spawn(async move {
        for b in b"GET /h/season HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Slow: 1234567890\r\n" {
            if s.write_all(&[*b]).await.is_err() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        s
    });
    let mut s = slow.await.unwrap();
    assert!(
        until_closed(&mut s, Duration::from_secs(10))
            .await
            .is_some(),
        "closed"
    );
    assert!(t0.elapsed() < Duration::from_secs(8), "{:?}", t0.elapsed());
    // a whole head is answered
    let t = request(&get("/h/season", None)).await;
    assert_eq!(status(&t), 200, "{t}");

    // C2: keep-alive: answered, then closed after T idle
    let mut s = connect().await;
    s.write_all(b"GET /h/season HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
        .await
        .unwrap();
    let t0 = Instant::now();
    let got = until_closed(&mut s, Duration::from_secs(10))
        .await
        .expect("an idle keep-alive connection closes");
    assert_eq!(status(&String::from_utf8_lossy(&got)), 200);
    assert!(t0.elapsed() >= T - Duration::from_millis(100));
    // an upgraded socket is not timed: heartbeats still come after 3 T
    let mut w = ws("/h/ws", None).await.expect("WS /h/ws opens");
    tokio::time::sleep(3 * T).await;
    let mut b = [0u8; 64];
    let n = tokio::time::timeout(Duration::from_secs(5), w.read(&mut b))
        .await
        .expect("a heartbeat frame")
        .unwrap();
    assert!(n > 0, "the WS socket is still open after 3 T");

    // C3: CAP upgraded sockets (with `w`) do not take the CAP HTTP places
    let mut open = vec![w];
    for _ in 1..CAP {
        open.push(ws("/h/ws", None).await.expect("WS"));
    }
    let t0 = Instant::now();
    assert_eq!(status(&request(&get("/h/season", None)).await), 200);
    assert!(
        t0.elapsed() < Duration::from_millis(900),
        "{:?}",
        t0.elapsed()
    );
    // CAP idle HTTP connections: the next request waits until they time out (T)
    let mut idle = vec![];
    for _ in 0..CAP {
        idle.push(connect().await);
    }
    tokio::time::sleep(Duration::from_millis(100)).await;
    let t0 = Instant::now();
    assert_eq!(status(&request(&get("/h/season", None)).await), 200);
    let waited = t0.elapsed();
    assert!(
        waited >= Duration::from_millis(500),
        "the request waited for a place: {waited:?}"
    );
    drop(idle);
    drop(open);

    // C4: the WS cap per address → 429 with Retry-After
    let mut socks = vec![];
    for i in 0..WS_PER_CLIENT {
        socks.push(
            ws("/h/ws", Some("198.18.0.1"))
                .await
                .unwrap_or_else(|h| panic!("socket {i}: {h}")),
        );
    }
    let h = ws("/h/ws", Some("198.18.0.1")).await.expect_err("refused");
    assert_eq!(status(&h), 429, "{h}");
    assert_eq!(
        retry_after(&h).as_deref(),
        Some(server::SOCKET_RETRY_AFTER),
        "{h}"
    );
    drop(socks);
    // the chat's: 16 per address, then 429 with Retry-After
    let mut socks = vec![];
    for i in 0..herald_fold::chat::SOCKETS_PER_CLIENT {
        socks.push(
            ws("/h/chat/ws", Some("198.18.0.3"))
                .await
                .unwrap_or_else(|h| panic!("chat socket {i}: {h}")),
        );
    }
    let h = ws("/h/chat/ws", Some("198.18.0.3"))
        .await
        .expect_err("refused");
    assert_eq!(status(&h), 429, "{h}");
    assert_eq!(
        retry_after(&h).as_deref(),
        Some(server::SOCKET_RETRY_AFTER),
        "{h}"
    );
    drop(socks);
    // the chat's POST bucket: 30, then 429 SlowDown with Retry-After 1
    let post = |xff: &str| {
        format!(
            "POST /h/chat/post HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Forwarded-For: {xff}\r\n\
             Content-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}"
        )
        .into_bytes()
    };
    for i in 0..herald_fold::chat::IP_BURST as usize {
        let t = request(&post("198.18.0.2")).await;
        assert_ne!(status(&t), 429, "post {i}: {t}");
    }
    let t = request(&post("198.18.0.2")).await;
    assert_eq!(status(&t), 429, "{t}");
    assert!(t.contains("SlowDown"), "{t}");
    assert_eq!(retry_after(&t).as_deref(), Some("1"), "{t}");

    // C5: /gw — 64 KiB + 1 with its body: a JSON 413 (the body is read and dropped, so no reset)
    let mut s = connect().await;
    s.write_all(
        format!(
            "POST /gw/f/relay HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\n\
             Content-Length: {}\r\nConnection: close\r\n\r\n",
            GW_MAX_BODY + 1
        )
        .as_bytes(),
    )
    .await
    .unwrap();
    s.write_all(&vec![b'x'; GW_MAX_BODY + 1]).await.unwrap();
    let got = until_closed(&mut s, Duration::from_secs(10))
        .await
        .expect("answered");
    let t = String::from_utf8_lossy(&got);
    assert_eq!(status(&t), 413, "{t}");
    assert!(t.contains("BodyTooLarge"), "{t}");
    assert!(
        t.to_ascii_lowercase()
            .contains("content-type: application/json"),
        "{t}"
    );
    // a declared 3 MiB: refused at once, before any body byte (before: axum's plain-text 413 after 2 MiB)
    let mut s = connect().await;
    let t0 = Instant::now();
    s.write_all(
        b"POST /gw/f/relay HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 3145728\r\nConnection: close\r\n\r\n",
    )
    .await
    .unwrap();
    let h = head(&mut s).await;
    assert_eq!(status(&h), 413, "{h}");
    assert!(h.contains("content-type: application/json"), "{h}");
    assert!(t0.elapsed() < Duration::from_secs(2), "{:?}", t0.elapsed());
    drop(s);
    // chunked, no length: refused once it passes 64 KiB
    let mut s = connect().await;
    s.write_all(
        b"POST /gw/f/relay HTTP/1.1\r\nHost: 127.0.0.1\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n",
    )
    .await
    .unwrap();
    let chunk = vec![b'a'; 16 * 1024];
    for _ in 0..5 {
        let _ = s
            .write_all(format!("{:x}\r\n", chunk.len()).as_bytes())
            .await;
        let _ = s.write_all(&chunk).await;
        let _ = s.write_all(b"\r\n").await;
    }
    let _ = s.write_all(b"0\r\n\r\n").await;
    let got = until_closed(&mut s, Duration::from_secs(10))
        .await
        .expect("answered");
    let t = String::from_utf8_lossy(&got);
    assert_eq!(status(&t), 413, "{t}");
    assert!(t.contains("BodyTooLarge"), "{t}");
    // 60 KiB goes on to the relay; its 429 Retry-After comes back with its body
    let body = format!(r#"{{"pad":"{}"}}"#, "a".repeat(60 * 1024));
    let t = request(
        format!(
            "POST /gw/f/relay HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\n\
             Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
        .as_bytes(),
    )
    .await;
    assert_eq!(status(&t), 429, "{t}");
    assert_eq!(retry_after(&t).as_deref(), Some("7"), "{t}");
    assert!(t.contains(&format!(r#""got":{}"#, body.len())), "{t}");
    // a slow body within the limit is not cut: half now, half 6 s later (more than the 5 s drain time)
    let mut s = connect().await;
    s.write_all(
        format!(
            "POST /gw/f/relay HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\n\
             Content-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        )
        .as_bytes(),
    )
    .await
    .unwrap();
    let (a, b) = body.as_bytes().split_at(body.len() / 2);
    s.write_all(a).await.unwrap();
    tokio::time::sleep(Duration::from_secs(6)).await;
    s.write_all(b).await.unwrap();
    let got = until_closed(&mut s, Duration::from_secs(10))
        .await
        .expect("answered");
    let t = String::from_utf8_lossy(&got);
    assert_eq!(status(&t), 429, "the relay answered: {t}");
    assert!(t.contains(&format!(r#""got":{}"#, body.len())), "{t}");

    // C7: the body deadline B (the three cases run side by side)
    let gw_head = |body_len: usize| {
        format!(
            "POST /gw/f/relay HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\n\
             Content-Length: {body_len}\r\nConnection: close\r\n\r\n"
        )
    };
    let len = 1_000;
    // stalled: a whole head and 100 body bytes, then nothing
    let stalled = {
        let h = gw_head(len);
        tokio::spawn(async move {
            let mut s = connect().await;
            let t0 = Instant::now();
            s.write_all(h.as_bytes()).await.unwrap();
            s.write_all(&[b' '; 100]).await.unwrap();
            let got = until_closed(&mut s, B + Duration::from_secs(5))
                .await
                .expect("a stalled body is answered and closed");
            (t0.elapsed(), String::from_utf8_lossy(&got).to_string())
        })
    };
    // trickled: one body byte every 400 ms (each gap far below B), never the whole length in B
    let trickled = {
        let h = gw_head(len);
        tokio::spawn(async move {
            let mut s = connect().await;
            let t0 = Instant::now();
            s.write_all(h.as_bytes()).await.unwrap();
            let mut got = vec![];
            let mut b = [0u8; 512];
            loop {
                tokio::select! {
                    n = s.read(&mut b) => match n {
                        Ok(0) | Err(_) => break,
                        Ok(n) => got.extend_from_slice(&b[..n]),
                    },
                    _ = tokio::time::sleep(Duration::from_millis(400)) => {
                        let _ = s.write_all(b" ").await;
                    }
                }
                assert!(t0.elapsed() < B + Duration::from_secs(5), "still open");
            }
            (t0.elapsed(), String::from_utf8_lossy(&got).to_string())
        })
    };
    // off: the same stalled body stays open past B, then is answered once it ends
    let unlimited = {
        let h = gw_head(len);
        tokio::spawn(async move {
            let mut s = TcpStream::connect(("127.0.0.1", PORT_OFF)).await.unwrap();
            s.write_all(h.as_bytes()).await.unwrap();
            s.write_all(&[b' '; 100]).await.unwrap();
            let mut b = [0u8; 64];
            let early = tokio::time::timeout(B + Duration::from_secs(1), s.read(&mut b)).await;
            assert!(
                early.is_err(),
                "answered or closed before B + 1 s: {early:?}"
            );
            s.write_all(&[b' '; 900]).await.unwrap();
            let got = until_closed(&mut s, Duration::from_secs(10))
                .await
                .expect("answered");
            String::from_utf8_lossy(&got).to_string()
        })
    };
    for (what, (took, t)) in [
        ("stalled", stalled.await.unwrap()),
        ("trickled", trickled.await.unwrap()),
    ] {
        assert_eq!(status(&t), 408, "{what}: {t}");
        assert!(t.contains("RequestTimeout"), "{what}: {t}");
        let lower = t.to_ascii_lowercase();
        assert!(
            lower.contains("content-type: application/json"),
            "{what}: {t}"
        );
        assert!(lower.contains("connection: close"), "{what}: {t}");
        assert!(
            took >= B - Duration::from_millis(100) && took < B + Duration::from_secs(3),
            "{what}: answered after {took:?}"
        );
    }
    let t = unlimited.await.unwrap();
    assert_eq!(status(&t), 429, "the relay answered: {t}");
    assert!(t.contains(&format!(r#""got":{len}"#)), "{t}");
}
