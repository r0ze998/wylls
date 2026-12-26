//! verify-pr813: failover state of `RpcClient` over a URL list (local mock
//! RPCs on ephemeral ports).
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

use fclient::ports::PortError;
use fclient::rpc::RpcClient;
use serde_json::json;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

/// Mock: answers 200 `result` after `delay_ms` while `up`, else 502.
async fn mock(up: Arc<AtomicBool>, delay_ms: u64, result: u64) -> (String, Arc<AtomicUsize>) {
    let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/", l.local_addr().unwrap());
    let n = Arc::new(AtomicUsize::new(0));
    let n2 = n.clone();
    tokio::spawn(async move {
        loop {
            let Ok((mut c, _)) = l.accept().await else {
                return;
            };
            let (up, n) = (up.clone(), n2.clone());
            tokio::spawn(async move {
                let mut buf = Vec::new();
                let mut tmp = [0u8; 4096];
                loop {
                    let k = c.read(&mut tmp).await.unwrap_or(0);
                    if k == 0 {
                        return;
                    }
                    buf.extend_from_slice(&tmp[..k]);
                    if buf.windows(2).any(|w| w == b"}]") || buf.ends_with(b"}") {
                        break;
                    }
                }
                n.fetch_add(1, Ordering::SeqCst);
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                let (status, text) = if up.load(Ordering::SeqCst) {
                    (
                        200,
                        format!(r#"{{"jsonrpc":"2.0","id":1,"result":{result}}}"#),
                    )
                } else {
                    (502, "x".to_string())
                };
                let resp = format!(
                    "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{text}",
                    text.len()
                );
                let _ = c.write_all(resp.as_bytes()).await;
                let _ = c.shutdown().await;
            });
        }
    });
    (url, n)
}

async fn send(c: &RpcClient) -> Result<serde_json::Value, PortError> {
    c.call("sendTransaction", json!(["AQID", {"encoding": "base64"}]))
        .await
}

/// S1: a `sendTransaction` never probes the primary. When the retry
/// period is over and the primary is still down, the send goes where calls
/// are (the fallback); the next read probes the primary, alone.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn s1_a_send_is_never_the_primary_probe() {
    let down = Arc::new(AtomicBool::new(false));
    let (a, an) = mock(down.clone(), 0, 1).await; // primary: always 502
    let (b, bn) = mock(Arc::new(AtomicBool::new(true)), 0, 2).await;
    let mut c = RpcClient::new(a).with_fallback(b, None);
    c.primary_retry_every = Duration::from_millis(100);
    assert_eq!(c.get_slot().await.unwrap(), 2);
    assert_eq!(c.active_index(), 1);
    tokio::time::sleep(Duration::from_millis(150)).await;
    // Before verify-pr813 this send was the probe: 502 on the primary, not
    // sent on, and it marked the primary as "answering again", so the next
    // sends failed there too.
    for _ in 0..3 {
        assert_eq!(send(&c).await.unwrap(), json!(2));
    }
    assert_eq!(
        (an.load(Ordering::SeqCst), bn.load(Ordering::SeqCst)),
        (1, 4)
    );
    assert_eq!(c.active_index(), 1);
    // A read is the probe: one try on the primary, then the fallback.
    assert_eq!(c.get_slot().await.unwrap(), 2);
    assert_eq!(c.get_slot().await.unwrap(), 2);
    assert_eq!(
        (an.load(Ordering::SeqCst), bn.load(Ordering::SeqCst)),
        (2, 6)
    );
    assert_eq!(c.active_index(), 1);
}

/// S2: a slow call still in flight on the fallback finishes after the
/// primary's probe succeeded: calls stay on the primary (before
/// verify-pr813 they went back to the fallback and never left it).
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn s2_stale_fallback_answer_after_recovery() {
    let up = Arc::new(AtomicBool::new(false));
    let (a, an) = mock(up.clone(), 0, 1).await;
    let (b, _bn) = mock(Arc::new(AtomicBool::new(true)), 600, 2).await; // slow fallback
    let mut c = RpcClient::new(a).with_fallback(b, None);
    c.primary_retry_every = Duration::from_millis(1200);
    let c = Arc::new(c);
    assert_eq!(c.get_slot().await.unwrap(), 2); // t≈300: on the fallback
    up.store(true, Ordering::SeqCst);
    tokio::time::sleep(Duration::from_millis(300)).await;
    let c2 = c.clone();
    // A: starts on the fallback (period not over), answers 300 ms later.
    let slow = tokio::spawn(async move { c2.get_slot().await });
    tokio::time::sleep(Duration::from_millis(400)).await; // period over
    assert_eq!(
        c.get_slot().await.unwrap(),
        1,
        "the probe reaches the primary"
    );
    assert_eq!(c.active_index(), 0);
    assert_eq!(slow.await.unwrap().unwrap(), 2);
    assert_eq!(c.active_index(), 0);
    let before = an.load(Ordering::SeqCst);
    tokio::time::sleep(Duration::from_millis(1300)).await; // two full periods
    let v1 = c.get_slot().await.unwrap();
    tokio::time::sleep(Duration::from_millis(1300)).await;
    let v2 = c.get_slot().await.unwrap();
    assert_eq!((v1, v2), (1, 1));
    assert_eq!(an.load(Ordering::SeqCst) - before, 2);
}
