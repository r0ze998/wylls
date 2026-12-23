//! A scripted loopback JSON-RPC mock for the cluster-guard tests (included
//! by path from the fclient, keeper and herald tests): binds 127.0.0.1:0,
//! reads each whole request (head + Content-Length body) before answering,
//! records every method asked. No fixed port, no network.
#![allow(dead_code)]

use std::sync::{Arc, Mutex};

use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

/// What the mock answers `getGenesisHash` with, in order; the last entry
/// repeats. Every other method answers `7`.
#[derive(Clone, Debug)]
pub enum Genesis {
    /// `result: "<hash>"`.
    Hash(&'static str),
    /// HTTP 502.
    Down,
    /// A JSON-RPC error (the method is not served).
    RpcError,
}

pub struct Mock {
    pub url: String,
    seen: Arc<Mutex<Vec<String>>>,
}

impl Mock {
    /// Every method asked, in order.
    pub fn methods(&self) -> Vec<String> {
        self.seen.lock().unwrap().clone()
    }
    pub fn count(&self, method: &str) -> usize {
        self.methods().iter().filter(|m| *m == method).count()
    }
    /// The methods asked other than `getGenesisHash`.
    pub fn used(&self) -> Vec<String> {
        let mut m = self.methods();
        m.retain(|m| m != "getGenesisHash");
        m
    }
}

pub async fn mock(script: &[Genesis]) -> Mock {
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/", l.local_addr().unwrap());
    let seen: Arc<Mutex<Vec<String>>> = Default::default();
    let s2 = seen.clone();
    let script: Arc<Vec<Genesis>> = Arc::new(script.to_vec());
    let asked = Arc::new(Mutex::new(0usize));
    tokio::spawn(async move {
        while let Ok((mut c, _)) = l.accept().await {
            let (seen, script, asked) = (s2.clone(), script.clone(), asked.clone());
            tokio::spawn(async move {
                let mut buf = Vec::new();
                let mut tmp = [0u8; 8192];
                let head_end = loop {
                    let n = c.read(&mut tmp).await.unwrap_or(0);
                    if n == 0 {
                        return;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                    if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        break i + 4;
                    }
                };
                let len: usize = String::from_utf8_lossy(&buf[..head_end])
                    .to_lowercase()
                    .lines()
                    .find_map(|l| l.strip_prefix("content-length:").map(str::to_string))
                    .and_then(|v| v.trim().parse().ok())
                    .unwrap_or(0);
                while buf.len() < head_end + len {
                    let n = c.read(&mut tmp).await.unwrap_or(0);
                    if n == 0 {
                        break;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                }
                let q: Value = serde_json::from_slice(&buf[head_end..]).unwrap_or_default();
                let m = q["method"].as_str().unwrap_or("").to_string();
                seen.lock().unwrap().push(m.clone());
                let (status, body) = if m == "getGenesisHash" {
                    let k = {
                        let mut a = asked.lock().unwrap();
                        *a += 1;
                        (*a - 1).min(script.len() - 1)
                    };
                    match &script[k] {
                        Genesis::Hash(h) => {
                            (200, json!({"jsonrpc": "2.0", "id": q["id"], "result": h}))
                        }
                        Genesis::Down => (502, json!({})),
                        Genesis::RpcError => (
                            200,
                            json!({"jsonrpc": "2.0", "id": q["id"],
                                "error": {"code": -32601, "message": "Method not found"}}),
                        ),
                    }
                } else {
                    (200, json!({"jsonrpc": "2.0", "id": q["id"], "result": 7}))
                };
                let body = body.to_string();
                let r = format!(
                    "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = c.write_all(r.as_bytes()).await;
                let _ = c.shutdown().await;
            });
        }
    });
    Mock { url, seen }
}

/// A URL nothing listens on (bound, then closed: connect is refused).
pub async fn dead_url() -> String {
    let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    format!("http://{}/", l.local_addr().unwrap())
}
