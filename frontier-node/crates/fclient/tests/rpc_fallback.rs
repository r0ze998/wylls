//! v1-rpc-fallback: `RpcClient` over a URL list, against local mock RPCs
//! (ephemeral ports only).
//!
//!   R1 one URL: no failover, the request bytes are the same as a listed
//!      client's request to its primary
//!   R2 read, primary refused (connect): the fallback answers; the next
//!      call starts at the fallback (primary not asked again)
//!   R3 read, primary HTTP 502 / 401: next URL
//!   R4 read, JSON-RPC error: an answer, no failover
//!   R5 sendTransaction: 502 / connect refused / garbled 200 → error, the
//!      fallback never sees the transaction; a 429 (4xx) → the fallback,
//!      once
//!   R6 sticky: after a read failover a send goes to the fallback (once)
//!   R7 the primary is tried again after `primary_retry_every`; it
//!      answering ends the failover
//!   R8 header: sent to the primary only; Debug and errors never show it
//!   R9 own pacer per URL: the primary's 429 penalises only its pacer
//!   R10 parse_fallbacks (blank items skipped, G-16) / http::shown redaction
use std::sync::{Arc, Mutex};
use std::time::Duration;

use fclient::https::RpcHeader;
use fclient::ports::PortError;
use fclient::rpc::{fails_over, parse_fallbacks, Pacer, PacerScope, RpcClient};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

/// What a mock answers: (HTTP status, body).
type Script = Arc<dyn Fn(&str) -> (u16, String) + Send + Sync>;

/// One recorded request: (method, raw head, body).
type Seen = Arc<Mutex<Vec<(String, String, Vec<u8>)>>>;

struct Mock {
    url: String,
    seen: Seen,
}

impl Mock {
    fn count(&self) -> usize {
        self.seen.lock().unwrap().len()
    }
    fn methods(&self) -> Vec<String> {
        self.seen
            .lock()
            .unwrap()
            .iter()
            .map(|s| s.0.clone())
            .collect()
    }
}

fn ok(result: Value) -> (u16, String) {
    (
        200,
        json!({"jsonrpc": "2.0", "id": 1, "result": result}).to_string(),
    )
}

/// A mock JSON-RPC server on 127.0.0.1:0 that reads each whole request
/// (head + Content-Length body) before answering per `script`.
async fn mock(script: Script) -> Mock {
    let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/", l.local_addr().unwrap());
    let seen: Seen = Default::default();
    let s2 = seen.clone();
    tokio::spawn(async move {
        loop {
            let Ok((mut c, _)) = l.accept().await else {
                return;
            };
            let seen = s2.clone();
            let script = script.clone();
            tokio::spawn(async move {
                let mut buf = Vec::new();
                let mut tmp = [0u8; 4096];
                let (head_end, len) = loop {
                    let n = c.read(&mut tmp).await.unwrap_or(0);
                    if n == 0 {
                        return;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                    if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        let head = String::from_utf8_lossy(&buf[..i]).to_lowercase();
                        let len = head
                            .lines()
                            .find_map(|l| l.strip_prefix("content-length:"))
                            .and_then(|v| v.trim().parse::<usize>().ok())
                            .unwrap_or(0);
                        break (i + 4, len);
                    }
                };
                while buf.len() < head_end + len {
                    let n = c.read(&mut tmp).await.unwrap_or(0);
                    if n == 0 {
                        break;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                }
                let head = String::from_utf8_lossy(&buf[..head_end]).to_string();
                let body = buf[head_end..].to_vec();
                let v: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
                let method = v["method"].as_str().unwrap_or("").to_string();
                seen.lock().unwrap().push((method.clone(), head, body));
                let (status, mut text) = script(&method);
                if status == 200 {
                    // Echo the request id (bounded clients check it).
                    if let Ok(mut r) = serde_json::from_str::<Value>(&text) {
                        if r.get("id").is_some() {
                            r["id"] = v["id"].clone();
                            text = r.to_string();
                        }
                    }
                }
                let resp = format!(
                    "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{text}",
                    text.len()
                );
                let _ = c.write_all(resp.as_bytes()).await;
                let _ = c.shutdown().await;
            });
        }
    });
    Mock { url, seen }
}

fn slot_ok() -> Script {
    Arc::new(|_| ok(json!(42)))
}

/// A URL nothing listens on (bound, then closed: connect is refused).
async fn dead_url() -> String {
    let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let a = l.local_addr().unwrap();
    drop(l);
    format!("http://{a}/")
}

fn rt() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap()
}

const TX: &str = "AQID";

async fn send(c: &RpcClient) -> Result<Value, PortError> {
    c.call(
        "sendTransaction",
        json!([TX, {"encoding": "base64", "skipPreflight": true, "maxRetries": 0}]),
    )
    .await
}

#[test]
fn r1_one_url_is_the_old_client() {
    rt().block_on(async {
        let a = mock(slot_ok()).await;
        let b = mock(slot_ok()).await;
        let one = RpcClient::new(a.url.clone());
        assert!(one.fallbacks.is_empty());
        assert_eq!(one.get_slot().await.unwrap(), 42);
        let listed = RpcClient::new(a.url.clone()).with_fallback(b.url.clone(), None);
        assert_eq!(listed.get_slot().await.unwrap(), 42);
        {
            let s = a.seen.lock().unwrap();
            assert_eq!(s.len(), 2);
            assert_eq!(s[0].1, s[1].1, "same request head");
            assert_eq!(s[0].2, s[1].2, "same request body");
        }
        assert_eq!(b.count(), 0);
        // One URL, dead: the old error, nothing else tried.
        let d = RpcClient::new(dead_url().await);
        assert!(matches!(d.get_slot().await, Err(PortError::Io(_))));
        assert_eq!(d.active_index(), 0);
    });
}

#[test]
fn r2_dead_primary_reads_fail_over_and_stay() {
    rt().block_on(async {
        let b = mock(slot_ok()).await;
        let c = RpcClient::new(dead_url().await).with_fallback(b.url.clone(), None);
        assert_eq!(c.get_slot().await.unwrap(), 42);
        assert_eq!(c.active_index(), 1);
        assert_eq!(c.get_slot().await.unwrap(), 42);
        assert_eq!(b.count(), 2);
        // Both dead: the last URL's error comes back.
        let d = RpcClient::new(dead_url().await).with_fallback(dead_url().await, None);
        assert!(matches!(d.get_slot().await, Err(PortError::Io(_))));
    });
}

#[test]
fn r3_http_errors_fail_over() {
    rt().block_on(async {
        for status in [502u16, 500, 401, 403, 429, 503] {
            let a = mock(Arc::new(move |_| (status, "no".into()))).await;
            let b = mock(slot_ok()).await;
            let c = RpcClient::new(a.url.clone()).with_fallback(b.url.clone(), None);
            assert_eq!(c.get_slot().await.unwrap(), 42, "status {status}");
            assert_eq!((a.count(), b.count()), (1, 1), "status {status}");
        }
        // A garbled 200 is a transport failure for a read too.
        let a = mock(Arc::new(|_| (200, "<html>".into()))).await;
        let b = mock(slot_ok()).await;
        let c = RpcClient::new(a.url.clone()).with_fallback(b.url.clone(), None);
        assert_eq!(c.get_slot().await.unwrap(), 42);
    });
}

#[test]
fn r4_json_rpc_error_is_an_answer() {
    rt().block_on(async {
        let a = mock(Arc::new(|_| {
            (
                200,
                json!({"jsonrpc": "2.0", "id": 1, "error": {"code": -32005, "message": "behind"}})
                    .to_string(),
            )
        }))
        .await;
        let b = mock(slot_ok()).await;
        let c = RpcClient::new(a.url.clone()).with_fallback(b.url.clone(), None);
        assert!(matches!(
            c.get_slot().await,
            Err(PortError::Rpc { code: -32005, .. })
        ));
        assert_eq!(b.count(), 0);
        assert_eq!(c.active_index(), 0);
    });
}

#[test]
fn r5_send_never_goes_to_a_second_url_after_an_ambiguous_failure() {
    rt().block_on(async {
        // 5xx and garbled 200: the node may have taken the transaction.
        for (status, body) in [(502u16, "x"), (500, "x"), (503, "x"), (200, "<html>")] {
            let a = mock(Arc::new(move |_| (status, body.into()))).await;
            let b = mock(Arc::new(|_| ok(json!("sig")))).await;
            let c = RpcClient::new(a.url.clone()).with_fallback(b.url.clone(), None);
            assert!(send(&c).await.is_err(), "status {status}");
            assert_eq!((a.count(), b.count()), (1, 0), "status {status}");
            assert_eq!(c.active_index(), 0);
        }
        // Connect refused (Io): not sent on.
        let b = mock(Arc::new(|_| ok(json!("sig")))).await;
        let c = RpcClient::new(dead_url().await).with_fallback(b.url.clone(), None);
        assert!(matches!(send(&c).await, Err(PortError::Io(_))));
        assert_eq!(b.count(), 0);
        // A 4xx refusal (429 with no retries left, 401): the fallback, once.
        for status in [429u16, 401] {
            let a = mock(Arc::new(move |_| (status, "no".into()))).await;
            let b = mock(Arc::new(|_| ok(json!("sig")))).await;
            let c = RpcClient::new(a.url.clone()).with_fallback(b.url.clone(), None);
            assert_eq!(send(&c).await.unwrap(), json!("sig"));
            assert_eq!(
                (a.count(), b.methods()),
                (1, vec!["sendTransaction".to_string()])
            );
        }
        assert!(!fails_over("sendTransaction", &PortError::Io("t".into())));
        assert!(!fails_over("sendTransaction", &PortError::Http(504)));
        assert!(fails_over("sendTransaction", &PortError::Http(429)));
        assert!(fails_over(
            "simulateTransaction",
            &PortError::Io("t".into())
        ));
        assert!(!fails_over(
            "getSlot",
            &PortError::Rpc {
                code: 1,
                message: String::new()
            }
        ));
    });
}

#[test]
fn r6_send_follows_an_earlier_read_failover_once() {
    rt().block_on(async {
        let a = mock(Arc::new(|_| (502, "x".into()))).await;
        let b = mock(Arc::new(|m| match m {
            "sendTransaction" => (502, "x".into()),
            _ => ok(json!(42)),
        }))
        .await;
        let c = RpcClient::new(a.url.clone()).with_fallback(b.url.clone(), None);
        assert_eq!(c.get_slot().await.unwrap(), 42);
        assert_eq!(c.active_index(), 1);
        assert!(matches!(send(&c).await, Err(PortError::Http(502))));
        // The send went to the fallback alone, and was not wrapped back.
        assert_eq!(a.methods(), vec!["getSlot".to_string()]);
        assert_eq!(b.methods(), vec!["getSlot", "sendTransaction"]);
    });
}

#[test]
fn r7_primary_is_tried_again_and_takes_over() {
    rt().block_on(async {
        let up = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let u2 = up.clone();
        let a = mock(Arc::new(move |_| {
            if u2.load(std::sync::atomic::Ordering::SeqCst) {
                ok(json!(1))
            } else {
                (502, "x".into())
            }
        }))
        .await;
        let b = mock(Arc::new(|_| ok(json!(2)))).await;
        let mut c = RpcClient::new(a.url.clone()).with_fallback(b.url.clone(), None);
        c.primary_retry_every = Duration::from_millis(200);
        assert_eq!(c.get_slot().await.unwrap(), 2);
        assert_eq!(c.get_slot().await.unwrap(), 2);
        assert_eq!(a.count(), 1, "inside the period: fallback only");
        tokio::time::sleep(Duration::from_millis(250)).await;
        // Still down: one try, then the fallback; the period starts over.
        assert_eq!(c.get_slot().await.unwrap(), 2);
        assert_eq!(c.get_slot().await.unwrap(), 2);
        assert_eq!(a.count(), 2);
        up.store(true, std::sync::atomic::Ordering::SeqCst);
        tokio::time::sleep(Duration::from_millis(250)).await;
        assert_eq!(c.get_slot().await.unwrap(), 1);
        assert_eq!(c.active_index(), 0);
        assert_eq!(c.get_slot().await.unwrap(), 1);
        assert_eq!((a.count(), b.count()), (4, 4));
    });
}

#[test]
fn r8_header_goes_to_the_primary_only_and_is_never_shown() {
    rt().block_on(async {
        let a = mock(Arc::new(|_| (502, "x".into()))).await;
        let b = mock(slot_ok()).await;
        let h = RpcHeader::parse("X-Api-Key: s3cr3t-value").unwrap();
        assert_eq!(format!("{h:?}"), "RpcHeader(X-Api-Key: <redacted>)");
        let c = RpcClient::new(a.url.clone())
            .with_header(h)
            .with_fallback(b.url.clone(), None);
        assert!(!format!("{:?}", c.https).contains("s3cr3t"));
        assert_eq!(c.get_slot().await.unwrap(), 42);
        let ah = a.seen.lock().unwrap()[0].1.clone();
        let bh = b.seen.lock().unwrap()[0].1.clone();
        assert!(ah.contains("X-Api-Key: s3cr3t-value\r\n"), "{ah}");
        assert!(!bh.to_lowercase().contains("x-api-key"), "{bh}");
        // The https path carries it in curl's stdin config, not argv.
        let h = RpcHeader::parse("Authorization: Bearer abc").unwrap();
        let cfg = fclient::https::post_config_with("https://a.example/", b"{}", Some(&h)).unwrap();
        assert!(String::from_utf8(cfg)
            .unwrap()
            .starts_with("header = \"Authorization: Bearer abc\"\nurl = "));
        let o = fclient::https::PostOpts {
            header: Some(h),
            ..Default::default()
        };
        assert!(!fclient::https::post_args(true, &o)
            .join(" ")
            .contains("Bearer"));
        // Refused shapes; no error quotes the value.
        for bad in [
            "",
            "novalue",
            "X-Key:",
            "Bad Name: v",
            "@file: v",
            "Host: evil",
            "content-length: 1",
            "X-Key: a\u{7}b",
        ] {
            let e = RpcHeader::parse(bad).unwrap_err();
            assert!(!e.contains("a\u{7}b") && !e.contains("evil"), "{e}");
        }
        let dir = std::env::temp_dir().join(format!("fclient-rpc-hdr-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("h");
        std::fs::write(&f, "X-Api-Key: zz-secret\n").unwrap();
        assert_eq!(RpcHeader::from_file(&f).unwrap().value(), "zz-secret");
        std::fs::write(&f, "X-Api-Key: zz-secret\nX-Other: zz-secret2\n").unwrap();
        let e = RpcHeader::from_file(&f).unwrap_err();
        assert!(!e.contains("zz-secret"), "{e}");
        std::fs::write(&f, "X-Api-Key zz-secret\n").unwrap();
        assert!(!RpcHeader::from_file(&f).unwrap_err().contains("zz-secret"));
        std::fs::remove_dir_all(&dir).unwrap();
    });
}

#[test]
fn r9_each_url_has_its_own_pacer() {
    rt().block_on(async {
        let a = mock(Arc::new(|_| (429, "slow".into()))).await;
        let b = mock(slot_ok()).await;
        let pa = Pacer::with_scope(
            Duration::from_millis(1),
            Duration::from_secs(5),
            PacerScope::Method,
        );
        let pb = Pacer::with_scope(
            Duration::from_millis(1),
            Duration::from_secs(5),
            PacerScope::Method,
        );
        let c = RpcClient::new(a.url.clone())
            .with_pacer(pa.clone())
            .with_fallback(b.url.clone(), Some(pb.clone()));
        // http:// URLs keep 0 retries (as `with_pacer`).
        assert_eq!((c.retries, c.fallbacks[0].retries), (0, 0));
        assert_eq!(c.get_slot().await.unwrap(), 42);
        assert!(pa.penalty_of("getSlot") >= Duration::from_millis(500));
        assert!(pb.penalty_of("getSlot").is_zero());
        use std::sync::atomic::Ordering::Relaxed;
        assert_eq!((pa.calls.load(Relaxed), pa.throttles.load(Relaxed)), (1, 1));
        assert_eq!((pb.calls.load(Relaxed), pb.throttles.load(Relaxed)), (1, 0));
        // https fallback on a pacer retries like the primary would.
        let h = RpcClient::new("http://127.0.0.1:1/").with_fallback("https://b.example/", Some(pb));
        assert_eq!(h.fallbacks[0].retries, fclient::rpc::PUBLIC_RETRIES);
    });
}

#[test]
fn r10_fallback_list_and_redaction() {
    let p = "https://primary.example/";
    assert_eq!(
        parse_fallbacks(p, "https://api.devnet.solana.com, http://127.0.0.1:41010").unwrap(),
        vec!["https://api.devnet.solana.com", "http://127.0.0.1:41010"]
    );
    // G-16: blank items are skipped; an empty, whitespace-only or
    // comma-only value is "no fallback" (an empty systemd variable).
    for none in ["", " ", "\t\n", ",", ",,", " , , "] {
        assert_eq!(parse_fallbacks(p, none), Ok(vec![]), "{none:?}");
    }
    for list in [
        ",http://127.0.0.1:41010",
        "http://127.0.0.1:41010,",
        " ,, http://127.0.0.1:41010 , ,",
    ] {
        assert_eq!(
            parse_fallbacks(p, list),
            Ok(vec!["http://127.0.0.1:41010".to_string()]),
            "{list:?}"
        );
    }
    assert_eq!(
        parse_fallbacks(
            p,
            "https://a.example/,,https://b.example/,https://c.example/,"
        )
        .unwrap()
        .len(),
        3,
        "blanks do not count against the limit"
    );
    for bad in [
        "a,,b",
        "ftp://x",
        p,
        "https://b.example/,https://b.example/",
        "https://a/,https://b/,https://c/,https://d/",
    ] {
        assert!(parse_fallbacks(p, bad).is_err(), "{bad}");
    }
    let e = parse_fallbacks(p, "ftp://user:key@x.example/?k=v").unwrap_err();
    assert!(!e.contains("key") && !e.contains("k=v"), "{e}");
    let e = parse_fallbacks(p, "https://x.example/{bad}?api-key=zzz").unwrap_err();
    assert!(!e.contains("zzz"), "{e}");
    // Plain loopback URLs keep their old error text; credentials do not show.
    assert_eq!(
        fclient::http::shown("http://127.0.0.1:8899/"),
        "http://127.0.0.1:8899/"
    );
    assert_eq!(
        fclient::http::shown("http://h.example:80/x?api-key=zzz"),
        "http://h.example:80"
    );
    assert_eq!(
        fclient::http::shown("http://u:p@h.example/"),
        "http://<redacted>"
    );
    let c = RpcClient::new("https://k.example/v1?api-key=zzz")
        .with_fallback("https://api.devnet.solana.com", None);
    assert_eq!(
        c.redacted_urls(),
        vec!["https://k.example", "https://api.devnet.solana.com"]
    );
}
