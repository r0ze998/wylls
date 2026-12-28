//! keeper-firstread-chunk (1): the keeper's `feed = "rpc"` first read in
//! chunks (`feed_pull_max`), each chunk in the feed store before the next
//! is fetched, against a loopback fake of a public RPC holding world 3's
//! size: 20,970 program transactions (three per slot, so chunk edges fall
//! inside slots). Ports 41720–41724.
//!
//!   C1 the unchunked read (today: `feed_pull_max = 0`) and the chunked one
//!      (500) give the same records, the same numbers, the same stored
//!      cursor and byte-identical store segments; the chunked store grows
//!      chunk by chunk (it holds 500·k records after chunk k)
//!   C2 killed at 36 % (the 7,549th getTransaction, mid-chunk), the restart
//!      opens with all but the piece that was in work (`PIECE`) and fetches
//!      only what is not stored; the final log and store equal C1's
//!   C3 at the head, while chunks remain, the feed answers `Unavailable`
//!      ("reading the history in chunks"), never an empty page (an empty
//!      page = caught up = game writes allowed)
//!   C4 the scaled devnet budget over real HTTP (10 calls of a method per
//!      1 s window, 429 + `Retry-After: 1` beyond): the 40 ms process gap
//!      alone draws 429s, the per-method 105 ms gap none

use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use base64::Engine;
use fclient::ports::{ChainPort, Cursor, PortError, Signature, TxRecord};
use fclient::rpc::{Pacer, PacerScope, RpcClient, RpcPort};
use findex::RpcPoll;
use keeper_core::clusterfeed::{ClusterPort, FeedPacing, StoreOpened, PIECE};
use serde_json::{json, Value};
use solana_address::Address;

const N: usize = 20_970;
const CHUNK: usize = 500;

struct Chain {
    /// (signature, slot), oldest first.
    sigs: Vec<(String, u64)>,
    at: HashMap<String, usize>,
    gets: AtomicUsize,
    lists: AtomicUsize,
    /// Scaled budget (C4): per method, calls within the window.
    budget: Option<(usize, Duration)>,
    seen: Mutex<HashMap<String, VecDeque<Instant>>>,
    throttled: AtomicUsize,
}

fn sig(i: usize) -> String {
    let mut b = [7u8; 64];
    b[..8].copy_from_slice(&(i as u64).to_le_bytes());
    Signature::from(b).to_string()
}

fn chain(n: usize, budget: Option<(usize, Duration)>) -> Arc<Chain> {
    let sigs: Vec<(String, u64)> = (1..=n)
        .map(|i| (sig(i), 1_000 + (i as u64 - 1) / 3))
        .collect();
    let at = sigs
        .iter()
        .enumerate()
        .map(|(i, (s, _))| (s.clone(), i))
        .collect();
    Arc::new(Chain {
        sigs,
        at,
        gets: AtomicUsize::new(0),
        lists: AtomicUsize::new(0),
        budget,
        seen: Mutex::new(HashMap::new()),
        throttled: AtomicUsize::new(0),
    })
}

fn answer(c: &Chain, q: &Value) -> (u16, Value) {
    let method = q["method"].as_str().unwrap();
    if let Some((limit, window)) = c.budget {
        let mut m = c.seen.lock().unwrap();
        let d = m.entry(method.to_string()).or_default();
        let now = Instant::now();
        while d.front().is_some_and(|t| now.duration_since(*t) >= window) {
            d.pop_front();
        }
        d.push_back(now);
        if d.len() > limit {
            c.throttled.fetch_add(1, Ordering::SeqCst);
            return (429, json!({}));
        }
    }
    let id = q["id"].clone();
    let p = &q["params"];
    let result = match method {
        "getSignaturesForAddress" => {
            c.lists.fetch_add(1, Ordering::SeqCst);
            let cfg = &p[1];
            let limit = cfg["limit"].as_u64().unwrap_or(1000) as usize;
            // Newest first, strictly older than `before`.
            let mut i = match cfg["before"].as_str() {
                Some(b) => c.at[b],
                None => c.sigs.len(),
            };
            let mut out = vec![];
            while i > 0 && out.len() < limit {
                i -= 1;
                let (s, slot) = &c.sigs[i];
                if cfg["until"].as_str() == Some(s.as_str()) {
                    break;
                }
                out.push(json!({"signature": s, "slot": slot, "err": null, "blockTime": 1_700_000_000 + *slot as i64}));
            }
            json!(out)
        }
        "getTransaction" => {
            c.gets.fetch_add(1, Ordering::SeqCst);
            let s = p[0].as_str().unwrap();
            match c.at.get(s) {
                None => Value::Null,
                Some(&i) => {
                    let slot = c.sigs[i].1;
                    json!({
                        "slot": slot,
                        "blockTime": 1_700_000_000 + slot as i64,
                        "transaction": [base64::engine::general_purpose::STANDARD.encode((i as u64).to_le_bytes()), "base64"],
                        "meta": {"err": null, "logMessages": [format!("Program log: {i}")], "computeUnitsConsumed": 100 + i as u64 % 7, "fee": 5000},
                    })
                }
            }
        }
        "frontier_feed" => {
            return (
                200,
                json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32601, "message": "Method not found"}}),
            )
        }
        m => panic!("unexpected {m}"),
    };
    (200, json!({"jsonrpc": "2.0", "id": id, "result": result}))
}

fn serve(port: u16, c: Arc<Chain>) {
    let l = TcpListener::bind(("127.0.0.1", port))
        .unwrap_or_else(|e| panic!("127.0.0.1:{port} must be free: {e}"));
    std::thread::spawn(move || {
        for s in l.incoming() {
            let Ok(mut s) = s else { break };
            let c = c.clone();
            let mut r = BufReader::new(s.try_clone().unwrap());
            let mut line = String::new();
            if r.read_line(&mut line).is_err() {
                continue;
            }
            let mut len = 0usize;
            loop {
                let mut h = String::new();
                if r.read_line(&mut h).is_err() {
                    break;
                }
                if h == "\r\n" || h.is_empty() {
                    break;
                }
                if let Some(v) = h.to_ascii_lowercase().strip_prefix("content-length:") {
                    len = v.trim().parse().unwrap();
                }
            }
            if len == 0 {
                continue; // (closed before it asked anything)
            }
            let mut body = vec![0; len];
            if r.read_exact(&mut body).is_err() {
                continue;
            }
            let q: Value = serde_json::from_slice(&body).unwrap();
            let (status, v) = answer(&c, &q);
            let out = v.to_string();
            let retry = if status == 429 {
                "Retry-After: 1\r\n"
            } else {
                ""
            };
            let _ = s.write_all(
                format!(
                    "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\n{retry}Content-Length: {}\r\nConnection: close\r\n\r\n{out}",
                    out.len()
                )
                .as_bytes(),
            );
            let _ = s.shutdown(std::net::Shutdown::Write);
            let mut sink = [0u8; 64];
            while matches!(r.get_mut().read(&mut sink), Ok(n) if n > 0) {}
        }
    });
}

fn program() -> Address {
    Address::new_from_array([3; 32])
}

/// The port `ClusterPort::from_config` builds for `feed_pull_max = cap`
/// (0: no cap), unpaced (loopback), with its store in `dir`.
fn port(url: &str, cap: usize, dir: &Path) -> (ClusterPort, StoreOpened) {
    let mut poll = RpcPoll::new(url, program());
    if cap > 0 {
        poll = poll.with_max_batch(cap);
    }
    let mut p = ClusterPort::polled(
        RpcPort::new(url, program()),
        poll,
        FeedPacing {
            // A poll gap, as `feed_poll_ms` (≥ 200 in keeper.toml): the
            // read at the head right after a chunk ends the "tick" (C3).
            poll: Duration::from_millis(20),
            max_backoff: Duration::from_millis(40),
        },
    );
    let o = p.persist_feed(dir, program()).unwrap();
    (p, o)
}

fn scratch(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("keeper-firstread-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// Reads from cursor 0 to "caught up" (an empty page) as the keeper's
/// discovery does tick after tick: an `Unavailable` at the head while
/// chunks remain is a tick that ends there (C3 counts them).
async fn read_all(p: &ClusterPort, chunk_errs: &mut usize) -> Vec<TxRecord> {
    let mut out: Vec<TxRecord> = vec![];
    loop {
        match p.feed(Cursor(out.len() as u64)).await {
            Ok(page) if page.is_empty() => return out,
            Ok(page) => out.extend(page),
            Err(PortError::Unavailable(m)) if m.contains("reading the history in chunks") => {
                *chunk_errs += 1;
                tokio::time::sleep(Duration::from_millis(25)).await;
            }
            Err(e) => panic!("feed: {e:?}"),
        }
    }
}

fn store_files(dir: &Path) -> Vec<(String, Vec<u8>)> {
    let mut v: Vec<(String, Vec<u8>)> = std::fs::read_dir(dir)
        .unwrap()
        .filter_map(|e| e.ok())
        .map(|e| {
            (
                e.file_name().to_string_lossy().to_string(),
                std::fs::read(e.path()).unwrap(),
            )
        })
        .collect();
    v.sort();
    v
}

fn manifest_cursor(dir: &Path) -> Value {
    let m: Value =
        serde_json::from_slice(&std::fs::read(dir.join("manifest.json")).unwrap()).unwrap();
    m["cursor"].clone()
}

fn last_seq(dir: &Path) -> u64 {
    let m: Value =
        serde_json::from_slice(&std::fs::read(dir.join("manifest.json")).unwrap()).unwrap();
    let mut best = 0;
    // findex manifest: segments with their last seq (shape-tolerant read).
    fn walk(v: &Value, best: &mut u64) {
        match v {
            Value::Object(o) => {
                for (k, x) in o {
                    if (k == "last_seq" || k == "lastSeq") && x.is_u64() {
                        *best = (*best).max(x.as_u64().unwrap());
                    }
                    walk(x, best);
                }
            }
            Value::Array(a) => a.iter().for_each(|x| walk(x, best)),
            _ => {}
        }
    }
    walk(&m, &mut best);
    best
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn c1_c2_c3_chunked_first_read_resumes_after_a_kill_at_36_percent() {
    let ch = chain(N, None);
    serve(41720, ch.clone());
    let url = "http://127.0.0.1:41720";
    let root = scratch("c1");

    // C1 reference: today's unchunked first read.
    let du = root.join("unchunked.feed");
    let (p, o) = port(url, 0, &du);
    assert_eq!(o, StoreOpened::Empty);
    let t = Instant::now();
    let mut errs = 0;
    let reference = read_all(&p, &mut errs).await;
    let lists_u = ch.lists.swap(0, Ordering::SeqCst);
    let gets_u = ch.gets.swap(0, Ordering::SeqCst);
    println!(
        "FIRSTREAD C1 unchunked: {} records, {gets_u} getTransaction, {lists_u} getSignaturesForAddress, {} ms",
        reference.len(),
        t.elapsed().as_millis()
    );
    assert_eq!(reference.len(), N);
    assert_eq!(gets_u, N);
    assert_eq!(errs, 0, "an unchunked read never answers 'in chunks'");
    drop(p);

    // C1 chunked, watched chunk by chunk.
    let dc = root.join("chunked.feed");
    let (p, _) = port(url, CHUNK, &dc);
    let t = Instant::now();
    let mut got: Vec<TxRecord> = vec![];
    let mut chunk_errs = 0;
    let mut growth = vec![];
    loop {
        match p.feed(Cursor(got.len() as u64)).await {
            Ok(page) if page.is_empty() => break,
            Ok(page) => {
                got.extend(page);
                // Stored before served: the store already holds them.
                growth.push((got.len() as u64, last_seq(&dc)));
            }
            Err(PortError::Unavailable(m)) if m.contains("reading the history in chunks") => {
                chunk_errs += 1;
                tokio::time::sleep(Duration::from_millis(25)).await;
            }
            Err(e) => panic!("{e:?}"),
        }
    }
    let lists_c = ch.lists.swap(0, Ordering::SeqCst);
    let gets_c = ch.gets.swap(0, Ordering::SeqCst);
    println!(
        "FIRSTREAD C1 chunked {CHUNK}: {} records, {gets_c} getTransaction, {lists_c} getSignaturesForAddress, {} pages served, {chunk_errs} head answers 'reading in chunks', {} ms",
        got.len(),
        growth.len(),
        t.elapsed().as_millis()
    );
    assert_eq!(got, reference, "C1: same records, same numbers");
    assert_eq!(gets_c, N, "C1: each transaction fetched once");
    let chunks = N.div_ceil(CHUNK);
    assert_eq!(growth.len(), chunks);
    for (k, (served, stored)) in growth.iter().enumerate() {
        assert_eq!(*served, ((k + 1) * CHUNK).min(N) as u64, "chunk {k}");
        assert!(
            stored >= served,
            "chunk {k}: served {served} but stored {stored}"
        );
    }
    // C3: every chunk but the last ended its "tick" with Unavailable (one
    // answer per chunk here: the reader waits the poll gap after it).
    assert_eq!(chunk_errs, chunks - 1, "C3");
    drop(p);
    assert_eq!(
        manifest_cursor(&dc),
        manifest_cursor(&du),
        "C1: same stored cursor"
    );
    let (fu, fc) = (store_files(&du), store_files(&dc));
    let seg = |v: &Vec<(String, Vec<u8>)>| -> Vec<(String, Vec<u8>)> {
        v.iter()
            .filter(|(n, _)| n != "manifest.json")
            .cloned()
            .collect()
    };
    assert_eq!(seg(&fu), seg(&fc), "C1: byte-identical segments");

    // C2: kill at 36 % (mid-chunk), then restart.
    let dk = root.join("killed.feed");
    let kill_at = (N as f64 * 0.36).ceil() as usize; // 7,550th call
    let (p, _) = port(url, CHUNK, &dk);
    let p = Arc::new(p);
    let p2 = p.clone();
    let task = tokio::spawn(async move {
        let mut e = 0;
        read_all(&p2, &mut e).await
    });
    while ch.gets.load(Ordering::SeqCst) < kill_at {
        tokio::time::sleep(Duration::from_millis(2)).await;
    }
    task.abort();
    let _ = task.await;
    let gets_before = ch.gets.swap(0, Ordering::SeqCst);
    drop(
        Arc::try_unwrap(p)
            .ok()
            .expect("the aborted task released the port"),
    );
    let (p, o) = port(url, CHUNK, &dk);
    let stored = match o {
        StoreOpened::Restored(n) => n,
        o => panic!("C2: {o:?}"),
    };
    let t = Instant::now();
    let mut e = 0;
    let after = read_all(&p, &mut e).await;
    let gets_after = ch.gets.swap(0, Ordering::SeqCst);
    println!(
        "FIRSTREAD C2 killed after {gets_before} getTransaction ({:.1} %): restart Restored({stored}), fetched {gets_after} more ({} ms); total {} vs a full re-read {}",
        gets_before as f64 * 100.0 / N as f64,
        t.elapsed().as_millis(),
        gets_before + gets_after,
        gets_before + N
    );
    assert_eq!(stored % PIECE, 0);
    assert!(
        gets_before - stored <= PIECE,
        "C2: every finished piece stored: {stored} of {gets_before}"
    );
    assert!(
        stored > 7_500,
        "C2: {stored}: also those of the chunk begun"
    );
    assert_eq!(gets_after, N - stored, "C2: only what was not stored");
    assert_eq!(after, reference, "C2: the same log as an unchunked read");
    drop(p);
    assert_eq!(manifest_cursor(&dk), manifest_cursor(&du));
    assert_eq!(seg(&store_files(&dk)), seg(&fu), "C2: byte-identical store");
    let _ = std::fs::remove_dir_all(&root);
}

/// C4: a scaled devnet budget (÷10 in time: 10 calls / 1 s, Retry-After 1).
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn c4_scaled_devnet_budget_per_method_gap_draws_no_429() {
    let n = 150;
    let mut out = vec![];
    for (name, port_no, gaps) in [
        ("process gap 40 ms", 41721u16, vec![]),
        (
            "+ per-method 105 ms",
            41722,
            vec![
                ("getTransaction", Duration::from_millis(105)),
                ("getSignaturesForAddress", Duration::from_millis(105)),
            ],
        ),
    ] {
        let ch = chain(n, Some((10, Duration::from_secs(1))));
        serve(port_no, ch.clone());
        let url = format!("http://127.0.0.1:{port_no}");
        let pacer = Pacer::with_gaps(
            Duration::from_millis(40),
            Duration::from_secs(3),
            PacerScope::Method,
            &gaps,
        );
        let mut poll = RpcPoll::new(url.clone(), program()).with_max_batch(100);
        poll.rpc = RpcClient::new(url.clone())
            .with_pacer(pacer.clone())
            .with_retries(fclient::rpc::PUBLIC_RETRIES);
        let mut rp = RpcPort::new(url.clone(), program());
        rp.rpc = RpcClient::new(url.clone()).with_pacer(pacer.clone());
        let mut p = ClusterPort::polled(
            rp,
            poll,
            FeedPacing {
                poll: Duration::ZERO,
                max_backoff: Duration::from_millis(20),
            },
        );
        let root = scratch(&format!("c4-{port_no}"));
        p.persist_feed(&root.join("feed"), program()).unwrap();
        let t = Instant::now();
        let mut e = 0;
        let got = read_all(&p, &mut e).await;
        let secs = t.elapsed().as_secs_f64();
        let thr = ch.throttled.load(Ordering::SeqCst);
        let line = format!(
            "FIRSTREAD C4 {name}: {} tx in {secs:.1} s = {:.2} tx/s (budget 10/s), {thr} 429s",
            got.len(),
            got.len() as f64 / secs
        );
        println!("{line}");
        assert_eq!(got.len(), n);
        out.push((thr, got.len() as f64 / secs));
        let _ = std::fs::remove_dir_all(&root);
    }
    assert!(out[0].0 > 0, "the 40 ms gap alone exceeds the budget");
    assert_eq!(out[1].0, 0, "the per-method gap stays within it");
    assert!(out[1].1 > out[0].1, "and reads faster: {out:?}");
}
