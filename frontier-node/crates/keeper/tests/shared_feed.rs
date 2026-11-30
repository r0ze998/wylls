//! keeper-herald-share at the keeper level: `keeper.toml`
//! `feed_shared_archive` (OFF by default) through `ClusterPort::from_config`
//! and the feed store, against a loopback stand-in node of signed program
//! transactions (counts `getTransaction`) and a herald archive written as
//! the herald writes it (`findex::RpcPoll` 50 per pull → `findex::Archive`).
//!
//!   K1 defaults: no key → no sharing (the live keeper.toml is unchanged in
//!      behaviour); the keys parse; refusals (localnet, 0, check without an
//!      archive, the keeper's own store)
//!   K2 a chunked first read with sharing: the feed records, their numbers
//!      and the store files are byte-identical to the RPC-only keeper's;
//!      getTransaction ≈ N/16 instead of N
//!   K3 killed mid-read (the port dropped after 3 chunks) and restarted on
//!      its store with sharing: `Restored`, then identical to K2's RPC-only
//!   K4 a lying herald (one record's bytes altered): identical to the
//!      RPC-only keeper, sharing OFF
//!
//! No port is fixed (the OS picks loopback ports). Keys are fixed byte
//! patterns (`Keypair::new_from_array`), no secret. test-gaps-19: the
//! transactions are pre-signed in `tests/fixtures/shared-feed-wires.json`,
//! so these tests sign nothing and run in PR CI (only the ignored
//! `regen_signed_wires` signs).

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use axum::{extract::State, routing::post, Json, Router};
use base64::Engine;
use fclient::ports::{ChainPort, Cursor, PortError, Signature, TxRecord};
use fclient::{tx, Address, Hash, Instruction, Keypair, Signer};
use findex::{Archive, RpcPoll, Source};
use keeper_core::clusterfeed::{ClusterPort, StoreOpened};
use keeper_core::config::{FeedSource, KeeperConfig};
use serde_json::{json, Value};

const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;
const N: usize = 360;
const CHUNK: usize = 45;

fn program() -> Address {
    Address::new_from_array([0x6a; 32])
}

#[derive(Clone)]
struct NodeTx {
    sig: Signature,
    slot: u64,
    wire: Vec<u8>,
    failed: bool,
    logs: Vec<String>,
}

#[derive(Clone, Default)]
struct Node {
    txs: Arc<Mutex<Vec<NodeTx>>>,
    gets: Arc<AtomicUsize>,
}

/// The fixture of pre-signed wires (test-gaps-19): CI signs nothing.
/// `regen_signed_wires` (ignored; the only code that signs) wrote it with
/// the recipe below and checks it is still that recipe's output.
const WIRES: &str = "tests/fixtures/shared-feed-wires.json";

/// Transaction `i`'s signed wire, built and signed (only `regen_signed_wires`).
fn sign_wire(i: usize) -> Vec<u8> {
    let payer = Keypair::new_from_array([0x4e; 32]);
    let budget = tx::TxBudget {
        cu_limit: 200_000,
        cu_price: 0,
        loaded_limit: 64 * 1024,
        heap: None,
    };
    let ix = Instruction {
        program_id: program(),
        accounts: vec![],
        data: (i as u32).to_le_bytes().to_vec(),
    };
    let bh = Hash::new_from_array([(i % 199) as u8 + 1; 32]);
    let t = tx::sign(tx::message(&[ix], &budget, &payer.pubkey(), &bh), &[&payer]).unwrap();
    tx::wire(&t)
}

fn fixture_wires() -> Vec<Vec<u8>> {
    let p = Path::new(env!("CARGO_MANIFEST_DIR")).join(WIRES);
    let v: Vec<String> = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
    v.iter().map(|w| B64.decode(w).unwrap()).collect()
}

#[test]
#[ignore = "signs with a fixed test key: run by hand (REGEN=1 rewrites the fixture)"]
fn regen_signed_wires() {
    let w: Vec<String> = (0..N).map(|i| B64.encode(sign_wire(i))).collect();
    let p = Path::new(env!("CARGO_MANIFEST_DIR")).join(WIRES);
    if std::env::var_os("REGEN").is_some() {
        std::fs::write(&p, serde_json::to_string_pretty(&w).unwrap() + "\n").unwrap();
    }
    let got: Vec<String> = fixture_wires().iter().map(|x| B64.encode(x)).collect();
    assert_eq!(got, w, "the fixture is not the recipe's output");
}

fn make_txs(n: usize) -> Vec<NodeTx> {
    let wires = fixture_wires();
    assert!(n <= wires.len(), "the fixture has {} wires", wires.len());
    (0..n)
        .map(|i| {
            let wire = wires[i].clone();
            NodeTx {
                sig: fclient::vtx::decode(&wire).unwrap().signature(),
                slot: 5_000 + i as u64 / 3,
                wire,
                failed: i % 9 == 4,
                logs: vec![format!("Program log: k {i}")],
            }
        })
        .collect()
}

fn err_json(f: bool) -> Value {
    if f {
        json!({"InstructionError": [1, {"Custom": 2}]})
    } else {
        Value::Null
    }
}

async fn rpc(State(n): State<Node>, Json(req): Json<Value>) -> Json<Value> {
    let id = req.get("id").cloned().unwrap_or(json!(1));
    let p = req.get("params").cloned().unwrap_or(json!([]));
    let all = n.txs.lock().unwrap().clone();
    let bt = |slot: u64| 1_764_100_000 + slot as i64;
    let result = match req.get("method").and_then(|m| m.as_str()).unwrap_or("") {
        "getTransaction" => {
            n.gets.fetch_add(1, Ordering::SeqCst);
            let sig = p.get(0).and_then(|x| x.as_str()).unwrap_or("");
            match all.iter().find(|t| t.sig.to_string() == sig) {
                None => Value::Null,
                Some(t) => json!({"slot": t.slot, "blockTime": bt(t.slot),
                    "transaction": [B64.encode(&t.wire), "base64"],
                    "meta": {"err": err_json(t.failed), "fee": 5000, "logMessages": t.logs,
                             "computeUnitsConsumed": 777}}),
            }
        }
        "getSignaturesForAddress" => {
            let cfg = p.get(1).cloned().unwrap_or(json!({}));
            let limit = cfg.get("limit").and_then(|x| x.as_u64()).unwrap_or(1000) as usize;
            let mut newest: Vec<&NodeTx> = all.iter().rev().collect();
            if let Some(b) = cfg.get("before").and_then(|x| x.as_str()) {
                let i = newest
                    .iter()
                    .position(|t| t.sig.to_string() == b)
                    .map_or(newest.len(), |i| i + 1);
                newest = newest.split_off(i);
            }
            if let Some(u) = cfg.get("until").and_then(|x| x.as_str()) {
                if let Some(i) = newest.iter().position(|t| t.sig.to_string() == u) {
                    newest.truncate(i);
                }
            }
            json!(newest
                .iter()
                .take(limit)
                .map(|t| json!({"signature": t.sig.to_string(), "slot": t.slot,
                                "err": err_json(t.failed), "blockTime": bt(t.slot)}))
                .collect::<Vec<_>>())
        }
        // the clock etc. are not used by the feed
        _ => Value::Null,
    };
    Json(json!({"jsonrpc": "2.0", "id": id, "result": result}))
}

async fn node() -> (Node, String) {
    let n = Node::default();
    *n.txs.lock().unwrap() = make_txs(N);
    let l = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .unwrap();
    let addr = l.local_addr().unwrap();
    let app = Router::new().route("/", post(rpc)).with_state(n.clone());
    tokio::spawn(async move {
        let _ = axum::serve(l, app).await;
    });
    (n, format!("http://{addr}"))
}

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("keeper-share-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    d
}

async fn herald(url: &str, dir: &Path) {
    let mut a = Archive::open(dir, 1 << 14).unwrap();
    let mut p = RpcPoll::new(url, program()).with_max_batch(50);
    loop {
        let r = p.pull().await.unwrap();
        if r.is_empty() && p.held_back() == 0 {
            break;
        }
        a.append(&r, p.cursor()).unwrap();
    }
}

fn cfg(url: &str, shared: Option<&Path>) -> KeeperConfig {
    let mut c = KeeperConfig::new(program(), 3, Address::new_from_array([9; 32]));
    c.feed = FeedSource::Rpc;
    c.rpc = vec![url.into()];
    c.feed_pull_max = CHUNK;
    c.feed_poll_ms = 200;
    c.feed_shared_archive = shared.map(Path::to_path_buf);
    c
}

/// Reads the feed as the keeper does (cursor at the head; polls paced by
/// `feed_poll_ms`) until an empty page (caught up); `stop_after` chunks
/// read → returns early (a kill). Returns the records served.
async fn read_feed(port: &ClusterPort, stop_after: Option<usize>) -> Vec<TxRecord> {
    let mut out: Vec<TxRecord> = vec![];
    let mut polls = 0;
    loop {
        match port.feed(Cursor(out.len() as u64)).await {
            Ok(page) if page.is_empty() => return out,
            Ok(page) => {
                out.extend(page);
                polls += 1;
                if stop_after.is_some_and(|s| polls >= s) {
                    return out;
                }
            }
            Err(PortError::Unavailable(_)) => {
                tokio::time::sleep(std::time::Duration::from_millis(210)).await
            }
            Err(e) => panic!("{e}"),
        }
        assert!(polls < 10_000);
    }
}

fn files(dir: &Path) -> Vec<(String, Vec<u8>)> {
    let mut v: Vec<_> = std::fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap())
        .map(|e| {
            (
                e.file_name().to_string_lossy().into_owned(),
                std::fs::read(e.path()).unwrap(),
            )
        })
        .collect();
    v.sort();
    v
}

async fn keeper(c: &KeeperConfig, store: &Path) -> (ClusterPort, StoreOpened) {
    let mut p = ClusterPort::from_config(c, &c.rpc[0], &None).unwrap();
    let o = p.persist_feed(store, c.program).unwrap();
    (p, o)
}

async fn reference(url: &str, name: &str) -> (PathBuf, Vec<TxRecord>) {
    let s = tmp(&format!("{name}-ref"));
    let (p, o) = keeper(&cfg(url, None), &s).await;
    assert_eq!(o, StoreOpened::Empty);
    let recs = read_feed(&p, None).await;
    assert_eq!(recs.len(), N);
    (s, recs)
}

#[test]
fn k1_off_by_default_keys_and_refusals() {
    let base = "program = \"11111111111111111111111111111111\"\nseason = 1\nrpc = [\"https://api.devnet.solana.com\"]\ndrand = [\"http://127.0.0.1:1\"]\nroles = [\"beacon\"]\nbeneficiary = \"11111111111111111111111111111111\"\nfeed = \"rpc\"\n";
    let d = KeeperConfig::from_toml(base).unwrap();
    assert_eq!(d.feed_shared_archive, None, "OFF unless set");
    assert_eq!(d.feed_shared_check_every, 16);
    let p = ClusterPort::from_config(&d, "http://127.0.0.1:1", &None).unwrap();
    assert!(p.feed.unwrap().into_inner().poll.shared.is_none());

    let k = KeeperConfig::from_toml(&format!(
        "{base}feed_shared_archive = \"/tmp/h/findex/archive\"\nfeed_shared_check_every = 4\n"
    ))
    .unwrap();
    assert_eq!(
        k.feed_shared_archive,
        Some(PathBuf::from("/tmp/h/findex/archive"))
    );
    assert_eq!(k.feed_shared_check_every, 4);
    let p = ClusterPort::from_config(&k, "http://127.0.0.1:1", &None).unwrap();
    let sh = p.feed.unwrap().into_inner().poll.shared.unwrap();
    assert_eq!(sh.check_every, 4);
    assert_eq!(sh.view.dir(), Path::new("/tmp/h/findex/archive"));

    let err = |t: &str| KeeperConfig::from_toml(t).unwrap_err();
    assert!(err(&format!(
        "{base}feed_shared_check_every = 0\nfeed_shared_archive = \"/x\"\n"
    ))
    .contains("at least 1"));
    assert!(err(&format!("{base}feed_shared_check_every = 3\n"))
        .contains("needs `feed_shared_archive`"));
    assert!(err(&format!("{base}feed_shared_archive = \"\"\n")).contains("a directory"));
    assert!(err(&format!(
        "{base}feed_shared_archive = \"/s\"\nfeed_store = \"/s\"\n"
    ))
    .contains("own `feed_store`"));
    let local = "program = \"11111111111111111111111111111111\"\nseason = 1\nrpc = [\"http://127.0.0.1:1\"]\ndrand = [\"http://127.0.0.1:1\"]\nroles = [\"beacon\"]\nbeneficiary = \"11111111111111111111111111111111\"\nfeed_shared_archive = \"/x\"\n";
    assert!(err(local).contains("need feed = \"rpc\""));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn k2_shared_first_read_is_identical_and_saves_gets() {
    let (n, url) = node().await;
    let (refd, refrecs) = reference(&url, "k2").await;
    assert_eq!(n.gets.load(Ordering::SeqCst), N);
    let h = tmp("k2-herald");
    herald(&url, &h).await;
    let before = n.gets.load(Ordering::SeqCst);
    let s = tmp("k2-store");
    let (p, o) = keeper(&cfg(&url, Some(&h)), &s).await;
    assert_eq!(o, StoreOpened::Empty);
    let recs = read_feed(&p, None).await;
    let used = n.gets.load(Ordering::SeqCst) - before;
    assert_eq!(recs, refrecs, "the served feed");
    assert_eq!(files(&refd), files(&s), "the feed store, byte for byte");
    let st = p
        .feed
        .as_ref()
        .unwrap()
        .lock()
        .await
        .poll
        .shared
        .as_ref()
        .unwrap()
        .stats();
    assert!(st["off"].is_null(), "{st}");
    assert!(
        used < N / 5,
        "getTransaction with sharing: {used} of {N} ({st})"
    );
    eprintln!("K2 getTransaction: RPC-only {N}, shared {used}; {st}");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn k3_killed_mid_read_restarts_on_the_store_identical() {
    let (_n, url) = node().await;
    let (refd, refrecs) = reference(&url, "k3").await;
    let h = tmp("k3-herald");
    herald(&url, &h).await;
    let s = tmp("k3-store");
    let c = cfg(&url, Some(&h));
    {
        let (p, _) = keeper(&c, &s).await;
        let got = read_feed(&p, Some(3)).await;
        assert_eq!(got.len(), 3 * CHUNK);
    } // killed
    let (p, o) = keeper(&c, &s).await;
    assert_eq!(o, StoreOpened::Restored(3 * CHUNK));
    let recs = read_feed(&p, None).await;
    assert_eq!(recs, refrecs);
    assert_eq!(files(&refd), files(&s));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn k4_lying_herald_identical_and_off() {
    let (_n, url) = node().await;
    let (refd, refrecs) = reference(&url, "k4").await;
    let honest = tmp("k4-honest");
    herald(&url, &honest).await;
    let a = Archive::open(&honest, 1 << 14).unwrap();
    let mut recs = a.read_after(0).unwrap();
    let n = recs[150].tx.len();
    recs[150].tx[n - 2] ^= 4;
    let h = tmp("k4-herald");
    Archive::open(&h, 1 << 14)
        .unwrap()
        .append(&recs, a.cursor().clone())
        .unwrap();
    let s = tmp("k4-store");
    let (p, _) = keeper(&cfg(&url, Some(&h)), &s).await;
    let got = read_feed(&p, None).await;
    assert_eq!(got, refrecs);
    assert_eq!(files(&refd), files(&s));
    let g = p.feed.as_ref().unwrap().lock().await;
    let off = g.poll.shared.as_ref().unwrap().disabled().map(String::from);
    assert!(
        off.as_deref()
            .is_some_and(|o| o.contains("signature does not verify")),
        "{off:?}"
    );
}
