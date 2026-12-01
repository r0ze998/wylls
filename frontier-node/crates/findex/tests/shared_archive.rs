//! keeper-herald-share: `RpcPoll::shared` takes listed transactions from
//! another process's archive (a herald's) before asking the node.
//!
//! A JSON-RPC stand-in node serves signed legacy transactions of one
//! program (slots of 1–4 transactions, every 7th failed, per-tx logs, units,
//! fees) and counts `getTransaction`. A "herald" archive is written the way
//! the herald writes it (an unshared `RpcPoll`, 50 per pull, appended to a
//! `findex::Archive`). A "keeper" read appends every pull to its own store
//! archive with the poller's cursor (as `keeper::clusterfeed` does).
//!
//! The claim under test: with sharing on, the keeper's store is
//! BYTE-IDENTICAL to an RPC-only read's (segments and manifest, cursor
//! included) whatever the herald archive is — caught up, behind, growing
//! during the read, missing, deleted mid-read, damaged on disk or lying —
//! and only `getTransaction` calls are saved. The one documented limit
//! (`limit_*`): a metadata-only alteration of a record that is not sampled
//! is served; with `check_every = 1` it is caught.
//!
//! Test keys are fixed byte patterns (`Keypair::new_from_array`), no secret.
//! test-gaps-19: the transactions are pre-signed in
//! `tests/fixtures/shared-archive-wires.json`, so these tests sign nothing
//! and run in PR CI (only the ignored `regen_signed_wires` signs).

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use axum::{extract::State, routing::post, Json, Router};
use base64::Engine;
use fclient::ports::{Signature, TxRecord};
use fclient::{tx, Address, Hash, Instruction, Keypair, Signer};
use findex::{Archive, RpcPoll, Source};
use serde_json::{json, Value};

const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;

#[derive(Clone)]
struct NodeTx {
    sig: Signature,
    slot: u64,
    wire: Vec<u8>,
    failed: bool,
    logs: Vec<String>,
    units: u64,
    block_time: i64,
}

#[derive(Clone, Default)]
struct Node {
    txs: Arc<Mutex<Vec<NodeTx>>>,
    gets: Arc<AtomicUsize>,
    lists: Arc<AtomicUsize>,
}

fn program() -> Address {
    Address::new_from_array([0x5c; 32])
}

/// The fixture of pre-signed wires (test-gaps-19): CI signs nothing.
/// `regen_signed_wires` (ignored; the only code that signs) wrote it with
/// the recipe below and checks it is still that recipe's output.
const WIRES: &str = "tests/fixtures/shared-archive-wires.json";
const WIRES_N: usize = 420;

/// Transaction `i`'s signed wire, built and signed (only `regen_signed_wires`).
fn sign_wire(i: usize) -> Vec<u8> {
    let payer = Keypair::new_from_array([0x3d; 32]);
    let ix = Instruction {
        program_id: program(),
        accounts: vec![fclient::AccountMeta::new(payer.pubkey(), true)],
        data: (i as u32).to_le_bytes().to_vec(),
    };
    let bh = Hash::new_from_array([(i % 251) as u8; 32]);
    let t = tx::sign(
        solana_message::Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &bh),
        &[&payer],
    )
    .unwrap();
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
    let w: Vec<String> = (0..WIRES_N).map(|i| B64.encode(sign_wire(i))).collect();
    let p = Path::new(env!("CARGO_MANIFEST_DIR")).join(WIRES);
    if std::env::var_os("REGEN").is_some() {
        std::fs::write(&p, serde_json::to_string_pretty(&w).unwrap() + "\n").unwrap();
    }
    let got: Vec<String> = fixture_wires().iter().map(|x| B64.encode(x)).collect();
    assert_eq!(got, w, "the fixture is not the recipe's output");
}

/// `n` transactions starting at index `from` (deterministic), from the
/// pre-signed fixture.
fn make_txs(from: usize, n: usize) -> Vec<NodeTx> {
    let wires = fixture_wires();
    assert!(
        from + n <= wires.len(),
        "the fixture has {} wires",
        wires.len()
    );
    let mut out = vec![];
    let mut slot = 1_000 + from as u64 / 2;
    for (i, wire) in wires.into_iter().enumerate().skip(from).take(n) {
        // 1–4 per slot
        if i % ((i * 7 + 3) % 4 + 1) == 0 {
            slot += 1 + (i as u64 % 3);
        }
        let failed = i % 7 == 3;
        out.push(NodeTx {
            sig: fclient::vtx::decode(&wire).unwrap().signature(),
            slot,
            wire,
            failed,
            logs: vec![
                format!("Program {} invoke [1]", program()),
                format!("Program log: tx {i}"),
                if failed {
                    format!("Program {} failed: custom program error: 0x1", program())
                } else {
                    format!("Program {} success", program())
                },
            ],
            units: 1_000 + i as u64,
            block_time: 1_764_000_000 + slot as i64 / 3,
        });
    }
    out
}

fn err_json(failed: bool) -> Value {
    if failed {
        json!({"InstructionError": [0, {"Custom": 1}]})
    } else {
        Value::Null
    }
}

async fn rpc(State(n): State<Node>, Json(req): Json<Value>) -> Json<Value> {
    let id = req.get("id").cloned().unwrap_or(json!(1));
    let p = req.get("params").cloned().unwrap_or(json!([]));
    let all = n.txs.lock().unwrap().clone();
    let result = match req.get("method").and_then(|m| m.as_str()).unwrap_or("") {
        "getTransaction" => {
            n.gets.fetch_add(1, Ordering::SeqCst);
            let sig = p.get(0).and_then(|x| x.as_str()).unwrap_or("");
            match all.iter().find(|t| t.sig.to_string() == sig) {
                None => Value::Null,
                Some(t) => json!({"slot": t.slot, "blockTime": t.block_time,
                    "transaction": [B64.encode(&t.wire), "base64"],
                    "meta": {"err": err_json(t.failed), "fee": 5000, "logMessages": t.logs,
                             "computeUnitsConsumed": t.units, "preBalances": [], "postBalances": []}}),
            }
        }
        "getSignaturesForAddress" => {
            n.lists.fetch_add(1, Ordering::SeqCst);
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
                                "err": err_json(t.failed), "blockTime": t.block_time}))
                .collect::<Vec<_>>())
        }
        _ => Value::Null,
    };
    Json(json!({"jsonrpc": "2.0", "id": id, "result": result}))
}

async fn start(n: Node) -> String {
    let l = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .unwrap();
    let addr = l.local_addr().unwrap();
    let app = Router::new().route("/", post(rpc)).with_state(n);
    tokio::spawn(async move {
        let _ = axum::serve(l, app).await;
    });
    format!("http://{addr}")
}

async fn node(n: usize) -> (Node, String) {
    let node = Node::default();
    *node.txs.lock().unwrap() = make_txs(0, n);
    let url = start(node.clone()).await;
    (node, url)
}

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("findex-share-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    d
}

/// The herald: `pulls` pulls of at most 50 into the archive at `dir`
/// (None = until caught up). Returns the poller (to continue later).
async fn herald(url: &str, dir: &Path, pulls: Option<usize>, poll: Option<RpcPoll>) -> RpcPoll {
    let mut a = Archive::open(dir, 1 << 14).unwrap(); // small segments: several roll
    let mut p = poll.unwrap_or_else(|| {
        let mut p = RpcPoll::new(url, program()).with_max_batch(50);
        p.restore(a.cursor());
        p
    });
    let mut k = 0;
    loop {
        if pulls.is_some_and(|m| k >= m) {
            break;
        }
        k += 1;
        let recs = p.pull().await.unwrap();
        if recs.is_empty() && p.held_back() == 0 {
            break;
        }
        a.append(&recs, p.cursor()).unwrap();
    }
    p
}

/// The keeper's read: pulls of `chunk` into a store at `store` until caught
/// up; `between(k)` runs after pull k (a herald moving meanwhile).
async fn keeper_read<F, Fut>(
    url: &str,
    store: &Path,
    chunk: usize,
    shared: Option<(PathBuf, u64)>,
    mut between: F,
) -> RpcPoll
where
    F: FnMut(usize) -> Fut,
    Fut: std::future::Future<Output = ()>,
{
    let mut a = Archive::open(store, 1 << 15).unwrap();
    let mut p = RpcPoll::new(url, program()).with_max_batch(chunk);
    if let Some((d, every)) = shared {
        p = p.with_shared(d, every);
        p.shared = p.shared.map(|s| s.with_seed(0x1234));
    }
    for k in 0.. {
        let recs = p.pull().await.unwrap();
        if recs.is_empty() && p.held_back() == 0 {
            break;
        }
        if !recs.is_empty() {
            a.append(&recs, p.cursor()).unwrap();
        }
        between(k).await;
        assert!(k < 10_000, "the read does not finish");
    }
    p
}

async fn nothing(_: usize) {}

/// Every file of the store (manifest + segments) byte for byte.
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

fn same_store(a: &Path, b: &Path) {
    let (fa, fb) = (files(a), files(b));
    assert_eq!(
        fa.iter().map(|f| &f.0).collect::<Vec<_>>(),
        fb.iter().map(|f| &f.0).collect::<Vec<_>>()
    );
    for (x, y) in fa.iter().zip(&fb) {
        assert!(x.1 == y.1, "{} differs from the RPC-only read", x.0);
    }
}

const N: usize = 420;
const CHUNK: usize = 37;

/// The RPC-only reference read of the node's history.
async fn reference(url: &str, name: &str) -> (PathBuf, usize) {
    let r = tmp(&format!("{name}-ref"));
    keeper_read(url, &r, CHUNK, None, nothing).await;
    (r, N)
}

fn gets(n: &Node) -> usize {
    n.gets.load(Ordering::SeqCst)
}

fn shared_of(p: &RpcPoll) -> &findex::shared::SharedTxs {
    p.shared.as_ref().unwrap()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn s1_caught_up_herald_saves_gets_and_is_identical() {
    let (n, url) = node(N).await;
    let (refd, _) = reference(&url, "s1").await;
    assert_eq!(gets(&n), N);
    let h = tmp("s1-herald");
    herald(&url, &h, None, None).await;
    let before = gets(&n);
    let k = tmp("s1-keeper");
    let p = keeper_read(&url, &k, CHUNK, Some((h.clone(), 16)), nothing).await;
    let used = gets(&n) - before;
    same_store(&refd, &k);
    let st = shared_of(&p).stats();
    assert!(shared_of(&p).disabled().is_none(), "{st}");
    assert_eq!(st["missed"], 0, "{st}");
    assert_eq!(
        st["used"].as_u64().unwrap() + st["sampled"].as_u64().unwrap(),
        N as u64,
        "{st}"
    );
    assert_eq!(used as u64, st["sampled"].as_u64().unwrap(), "{st}");
    // ≈ N/16 sampled (+ the first)
    assert!(
        (2..=N / 6).contains(&used),
        "gets with sharing: {used} ({st})"
    );
    eprintln!("S1 getTransaction: RPC-only {N}, shared {used}; {st}");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn s2_herald_behind_and_growing_during_the_read() {
    let (n, url) = node(N).await;
    let (refd, _) = reference(&url, "s2").await;
    let h = tmp("s2-herald");
    // the herald holds 100 of 420, then gains 50 after every 3rd keeper pull
    let hp = herald(&url, &h, Some(2), None).await;
    let hp = Arc::new(tokio::sync::Mutex::new(Some(hp)));
    let before = gets(&n);
    let k = tmp("s2-keeper");
    let (hu, hd) = (url.clone(), h.clone());
    let p = keeper_read(&url, &k, CHUNK, Some((h.clone(), 16)), |k| {
        let (hp, hu, hd) = (hp.clone(), hu.clone(), hd.clone());
        async move {
            let mut g = hp.lock().await;
            let p = g.take();
            // 50 per 3 keeper pulls (111): the herald falls behind
            *g = Some(herald(&hu, &hd, Some(usize::from(k % 3 == 0)), p).await);
        }
    })
    .await;
    same_store(&refd, &k);
    let st = shared_of(&p).stats();
    assert!(shared_of(&p).disabled().is_none(), "{st}");
    let (used, sampled, missed) = (
        st["used"].as_u64().unwrap(),
        st["sampled"].as_u64().unwrap(),
        st["missed"].as_u64().unwrap(),
    );
    assert_eq!(used + sampled + missed, N as u64, "{st}");
    assert!(missed > 0 && used > 0, "{st}");
    // the counter also counts the herald's own fetches
    assert!(gets(&n) - before >= (sampled + missed) as usize, "{st}");
    eprintln!("S2 {st}");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn s3_herald_missing_then_appearing_then_deleted() {
    let (n, url) = node(N).await;
    let (refd, _) = reference(&url, "s3").await;
    // the herald's full archive is written elsewhere, moved in after pull 3,
    // and deleted after pull 7
    let full = tmp("s3-full");
    herald(&url, &full, None, None).await;
    let h = tmp("s3-herald");
    let before = gets(&n);
    let k = tmp("s3-keeper");
    let (f2, h2) = (full.clone(), h.clone());
    let p = keeper_read(&url, &k, CHUNK, Some((h.clone(), 16)), move |i| {
        let (f2, h2) = (f2.clone(), h2.clone());
        async move {
            if i == 3 {
                std::fs::rename(&f2, &h2).unwrap();
            }
            if i == 7 {
                std::fs::remove_dir_all(&h2).unwrap();
            }
        }
    })
    .await;
    same_store(&refd, &k);
    let st = shared_of(&p).stats();
    assert!(shared_of(&p).disabled().is_none(), "{st}");
    let used = st["used"].as_u64().unwrap();
    assert!(used > 0 && st["missed"].as_u64().unwrap() > 0, "{st}");
    assert_eq!(gets(&n) - before, N - used as usize, "{st}");
    eprintln!("S3 {st}");
}

/// Writes a copy of the herald archive at `from` into `to` with `f`
/// applied to its records (a lying or broken herald).
fn rewrite(from: &Path, to: &Path, f: impl Fn(usize, &mut TxRecord)) {
    let a = Archive::open(from, 1 << 14).unwrap();
    let mut recs = a.read_after(0).unwrap();
    for (i, r) in recs.iter_mut().enumerate() {
        f(i, r);
    }
    let mut b = Archive::open(to, 1 << 14).unwrap();
    b.append(&recs, a.cursor().clone()).unwrap();
}

/// A lying herald: the keeper's store is still the RPC-only one, sharing
/// turns off, and the reason names what failed.
async fn lie(name: &str, every: u64, f: impl Fn(usize, &mut TxRecord), why: &str) {
    let (_n, url) = node(N).await;
    let (refd, _) = reference(&url, name).await;
    let honest = tmp(&format!("{name}-honest"));
    herald(&url, &honest, None, None).await;
    let h = tmp(&format!("{name}-herald"));
    rewrite(&honest, &h, f);
    let k = tmp(&format!("{name}-keeper"));
    let p = keeper_read(&url, &k, CHUNK, Some((h, every)), nothing).await;
    same_store(&refd, &k);
    let off = shared_of(&p).disabled().map(String::from);
    assert!(
        off.as_deref().is_some_and(|o| o.contains(why)),
        "{name}: sharing must turn off ({why}): {:?}",
        off
    );
    eprintln!("{name}: off: {}", off.unwrap());
}

/// Record index 200: mid-history, NOT the first taken (never sampled for sure).
const MID: usize = 200;

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn l1_altered_bytes_fail_the_signature() {
    lie(
        "l1",
        16,
        |i, r| {
            if i == MID {
                let n = r.tx.len();
                r.tx[n - 1] ^= 1; // the instruction data
            }
        },
        "signature does not verify",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn l2_wrong_slot() {
    lie(
        "l2",
        16,
        |i, r| {
            if i == MID {
                r.slot += 1;
            }
        },
        "the node lists",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn l3_failed_flipped() {
    lie(
        "l3",
        16,
        |i, r| {
            if i == MID + 1 {
                // index 201 % 7 == 5: a success turned into a failure
                r.err = Some("InstructionError".into());
                r.code = Some(1);
            }
        },
        "the node lists it succeeded",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn l4_wrong_block_time() {
    lie(
        "l4",
        16,
        |i, r| {
            if i == MID {
                r.block_time -= 1;
            }
        },
        "block time",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn l5_another_transactions_bytes() {
    // the record of signature MID carries MID+1's (validly signed) bytes
    let (_n, url) = node(N).await;
    let honest = tmp("l5-src");
    herald(&url, &honest, None, None).await;
    let recs = Archive::open(&honest, 1 << 14)
        .unwrap()
        .read_after(0)
        .unwrap();
    let other = recs[MID + 1].tx.clone();
    drop(recs);
    lie(
        "l5",
        16,
        move |i, r| {
            if i == MID {
                r.tx = other.clone();
            }
        },
        "the bytes are of",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn l6_trailing_byte_not_canonical() {
    lie(
        "l6",
        16,
        |i, r| {
            if i == MID {
                r.tx.push(0);
            }
        },
        "bytes",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn l7_metadata_lie_on_every_record_is_sampled() {
    lie(
        "l7",
        16,
        |_, r| {
            r.logs.push("Program log: forged".into());
        },
        "differs from the node's (logs)",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn l8_units_lie_on_the_first_record_is_sampled() {
    lie(
        "l8",
        1_000_000,
        |i, r| {
            if i == 0 {
                r.units += 1;
            }
        },
        "(units)",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn l9_metadata_lie_on_one_record_caught_with_check_every_1() {
    lie(
        "l9",
        1,
        |i, r| {
            if i == MID {
                r.logs[1] = "Program log: forged".into();
            }
        },
        "(logs)",
    )
    .await;
}

/// The documented limit: with sampling, a metadata-only alteration of ONE
/// record that is not sampled is served (the signature does not cover
/// metadata). Asserted so the limit cannot change silently.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn limit_unsampled_metadata_lie_is_served() {
    let (_n, url) = node(N).await;
    let (refd, _) = reference(&url, "lim").await;
    let honest = tmp("lim-honest");
    herald(&url, &honest, None, None).await;
    // find a record the fixed seed does not sample: try indexes until the
    // read serves the forged line
    for idx in (MID..MID + 40).step_by(3) {
        let h = tmp(&format!("lim-herald-{idx}"));
        rewrite(&honest, &h, |i, r| {
            if i == idx {
                r.logs[1] = "Program log: forged".into();
            }
        });
        let k = tmp(&format!("lim-keeper-{idx}"));
        let p = keeper_read(&url, &k, CHUNK, Some((h, 1_000_000)), nothing).await;
        if shared_of(&p).disabled().is_none() {
            let got = Archive::open(&k, 1 << 15).unwrap().read_after(0).unwrap();
            assert_eq!(got[idx].logs[1], "Program log: forged");
            assert_ne!(files(&refd), files(&k));
            eprintln!("LIMIT: an unsampled metadata lie (record {idx}) was served, as documented");
            return;
        }
    }
    panic!("every candidate was sampled: the limit test found nothing to show");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn d1_damaged_segment_on_disk_is_a_read_error_not_a_record() {
    let (n, url) = node(N).await;
    let (refd, _) = reference(&url, "d1").await;
    let h = tmp("d1-herald");
    herald(&url, &h, None, None).await;
    // flip one byte inside the first segment's second frame
    let seg = h.join("seg-000001.log");
    let mut b = std::fs::read(&seg).unwrap();
    let mid = b.len() / 2;
    b[mid] ^= 0x20;
    std::fs::write(&seg, b).unwrap();
    let before = gets(&n);
    let k = tmp("d1-keeper");
    let p = keeper_read(&url, &k, CHUNK, Some((h, 16)), nothing).await;
    same_store(&refd, &k);
    let st = shared_of(&p).stats();
    assert!(
        st["readError"]
            .as_str()
            .is_some_and(|e| e.contains("checksum") || e.contains("frame")),
        "{st}"
    );
    assert_eq!(st["used"], 0, "{st}");
    assert_eq!(gets(&n) - before, N, "{st}");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn d2_manifest_naming_a_path_outside_is_refused() {
    let (n, url) = node(60).await;
    let h = tmp("d2-herald");
    herald(&url, &h, None, None).await;
    let mp = h.join("manifest.json");
    let mut m: Value = serde_json::from_slice(&std::fs::read(&mp).unwrap()).unwrap();
    m["segments"][0]["name"] = json!("../seg-000001.log");
    std::fs::write(&mp, serde_json::to_vec(&m).unwrap()).unwrap();
    let before = gets(&n);
    let k = tmp("d2-keeper");
    let p = RpcPoll::new(&url, program()).with_shared(&h, 16);
    let mut p = p;
    let mut a = Archive::open(&k, 1 << 15).unwrap();
    loop {
        let r = p.pull().await.unwrap();
        if r.is_empty() && p.held_back() == 0 {
            break;
        }
        a.append(&r, p.cursor()).unwrap();
    }
    let st = shared_of(&p).stats();
    assert!(
        st["readError"]
            .as_str()
            .is_some_and(|e| e.contains("segment name")),
        "{st}"
    );
    assert_eq!(gets(&n) - before, 60);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn view_reads_beside_a_live_writer_only_what_the_manifest_names() {
    // frames written but not committed (group commit) are not indexed
    let (_n, url) = node(120).await;
    let h = tmp("v1-herald");
    let mut a = Archive::open(&h, 1 << 14).unwrap();
    a.commit_every = std::time::Duration::from_secs(3600);
    let mut p = RpcPoll::new(&url, program()).with_max_batch(50);
    let r = p.pull().await.unwrap();
    a.append(&r, p.cursor()).unwrap();
    a.commit().unwrap();
    let mut v = findex::shared::ArchiveView::new(&h);
    assert_eq!(v.refresh().unwrap(), 50);
    let r2 = p.pull().await.unwrap();
    a.append(&r2, p.cursor()).unwrap(); // frames on disk, manifest not yet
    assert_eq!(
        v.refresh().unwrap(),
        0,
        "uncommitted frames must not be indexed"
    );
    assert!(v.get(&r2[0].signature).unwrap().is_none());
    a.commit().unwrap();
    // batch 3 written behind the committed manifest: only batch 2 is new
    let r3 = p.pull().await.unwrap();
    assert!(!r3.is_empty());
    a.append(&r3, p.cursor()).unwrap();
    assert_eq!(
        v.refresh().unwrap(),
        50,
        "exactly the frames the manifest names"
    );
    assert!(v.get(&r3[0].signature).unwrap().is_none());
    let got = v.get(&r2[0].signature).unwrap().unwrap();
    assert_eq!(got.signature, r2[0].signature);
    assert_eq!(got.tx, r2[0].tx);
    a.commit().unwrap();
    assert_eq!(v.refresh().unwrap(), r3.len());
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn d3_fifo_segment_is_a_read_error_not_a_hang() {
    // verify-pr368 O9: a FIFO under a segment's name blocked `open` forever
    let (n, url) = node(60).await;
    let (refd, _) = reference(&url, "d3").await;
    let h = tmp("d3-herald");
    herald(&url, &h, None, None).await;
    let seg = h.join("seg-000001.log");
    std::fs::remove_file(&seg).unwrap();
    assert!(std::process::Command::new("mkfifo")
        .arg(&seg)
        .status()
        .unwrap()
        .success());
    let before = gets(&n);
    let k = tmp("d3-keeper");
    // its own thread: a blocking `open` inside the read would also block a
    // timeout awaited on this task
    let (u, kk) = (url.clone(), k.clone());
    let j = std::thread::spawn(move || {
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async move {
            let p = keeper_read(&u, &kk, CHUNK, Some((h, 16)), nothing).await;
            shared_of(&p).stats()
        })
    });
    let t0 = std::time::Instant::now();
    while !j.is_finished() {
        // (on a hang the FIFO's reader stays blocked; the test binary is
        // then ended by the panic below)
        assert!(
            t0.elapsed() < std::time::Duration::from_secs(30),
            "the read hangs on a FIFO segment"
        );
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    let st = j.join().unwrap();
    same_store(&refd, &k);
    assert!(
        st["readError"]
            .as_str()
            .is_some_and(|e| e.contains("not a regular file")),
        "{st}"
    );
    assert_eq!(gets(&n) - before, 60, "{st}");
}

/// verify-pr368b: `name` in a fresh herald archive replaced by `make`; the
/// keeper's read must end (no hang), store what RPC alone stores, ask the
/// node for all 60, and report a read error containing `want`.
async fn bad_archive_file(tag: &str, name: &str, make: fn(&std::path::Path), want: &str) {
    let (n, url) = node(60).await;
    let (refd, _) = reference(&url, tag).await;
    let h = tmp(&format!("{tag}-herald"));
    herald(&url, &h, None, None).await;
    let p = h.join(name);
    std::fs::remove_file(&p).unwrap();
    make(&p);
    let before = gets(&n);
    let k = tmp(&format!("{tag}-keeper"));
    let (u, kk) = (url.clone(), k.clone());
    let j = std::thread::spawn(move || {
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async move {
            let p = keeper_read(&u, &kk, CHUNK, Some((h, 16)), nothing).await;
            shared_of(&p).stats()
        })
    });
    let t0 = std::time::Instant::now();
    while !j.is_finished() {
        assert!(
            t0.elapsed() < std::time::Duration::from_secs(30),
            "{tag}: the read hangs on {name}"
        );
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    let st = j.join().unwrap();
    same_store(&refd, &k);
    assert!(
        st["readError"].as_str().is_some_and(|e| e.contains(want)),
        "{tag}: {st}"
    );
    assert_eq!(gets(&n) - before, 60, "{tag}: {st}");
}

fn mkfifo(p: &std::path::Path) {
    assert!(std::process::Command::new("mkfifo")
        .arg(p)
        .status()
        .unwrap()
        .success());
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn d4_manifest_fifo_is_a_read_error_not_a_hang() {
    bad_archive_file("d4", "manifest.json", mkfifo, "not a regular file").await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn d5_segment_symlink_to_a_fifo() {
    bad_archive_file(
        "d5",
        "seg-000001.log",
        |p| {
            let f = p.with_file_name("elsewhere.fifo");
            mkfifo(&f);
            std::os::unix::fs::symlink(&f, p).unwrap();
        },
        "not a regular file",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn d6_segment_symlink_to_a_char_device() {
    bad_archive_file(
        "d6",
        "seg-000001.log",
        |p| std::os::unix::fs::symlink("/dev/zero", p).unwrap(),
        "not a regular file",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn d7_segment_is_a_directory() {
    bad_archive_file(
        "d7",
        "seg-000001.log",
        |p| std::fs::create_dir(p).unwrap(),
        "not a regular file",
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn d8_segment_is_a_unix_socket() {
    // the listener is leaked so the socket stays bound for the read
    bad_archive_file(
        "d8",
        "seg-000001.log",
        |p| std::mem::forget(std::os::unix::net::UnixListener::bind(p).unwrap()),
        "seg-000001.log",
    )
    .await;
}

/// test-gaps-19: a herald archive of a local feed carries post-state (an RPC
/// node serves none). The keeper takes those records without it
/// (`as_rpc_record`): its store is still the RPC-only one and sharing stays
/// on. (Every archive above came from an RPC poller, so no test had post.)
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn p1_archived_post_state_is_dropped() {
    let (n, url) = node(N).await;
    let (refd, _) = reference(&url, "p1").await;
    let honest = tmp("p1-honest");
    herald(&url, &honest, None, None).await;
    let h = tmp("p1-herald");
    rewrite(&honest, &h, |i, r| {
        r.post = vec![
            (program(), None),
            (Address::new_from_array([(i % 250) as u8 + 1; 32]), None),
        ]
    });
    assert!(
        Archive::open(&h, 1 << 14).unwrap().read_after(0).unwrap()[MID]
            .post
            .len()
            == 2
    );
    let before = gets(&n);
    let k = tmp("p1-keeper");
    let p = keeper_read(&url, &k, CHUNK, Some((h, 16)), nothing).await;
    same_store(&refd, &k);
    let st = shared_of(&p).stats();
    assert!(shared_of(&p).disabled().is_none(), "{st}");
    assert!(st["used"].as_u64().unwrap() > N as u64 / 2, "{st}");
    assert!(gets(&n) - before < N / 4, "{st}");
}

/// test-gaps-19: OFF is for the rest of the process. A herald whose FIRST
/// record lies (caught at once) is then repaired (the honest archive put in
/// its place) during the read: the keeper still asks the node for every
/// transaction and uses nothing from the archive.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn s4_off_stays_off_after_the_archive_is_repaired() {
    let (n, url) = node(N).await;
    let (refd, _) = reference(&url, "s4").await;
    let honest = tmp("s4-honest");
    herald(&url, &honest, None, None).await;
    let h = tmp("s4-herald");
    rewrite(&honest, &h, |i, r| {
        if i == 0 {
            r.slot += 1;
        }
    });
    let before = gets(&n);
    let k = tmp("s4-keeper");
    let (hh, good) = (h.clone(), honest.clone());
    let p = keeper_read(&url, &k, CHUNK, Some((h, 16)), move |pull| {
        let (hh, good) = (hh.clone(), good.clone());
        async move {
            if pull == 0 {
                // repaired: the honest archive in the lying one's place
                std::fs::remove_dir_all(&hh).unwrap();
                std::fs::create_dir_all(&hh).unwrap();
                for e in std::fs::read_dir(&good).unwrap() {
                    let e = e.unwrap();
                    std::fs::copy(e.path(), hh.join(e.file_name())).unwrap();
                }
            }
        }
    })
    .await;
    same_store(&refd, &k);
    let st = shared_of(&p).stats();
    assert!(
        shared_of(&p).disabled().is_some_and(|w| w.contains("slot")),
        "{st}"
    );
    assert_eq!(st["used"], 0, "{st}");
    assert_eq!(gets(&n) - before, N, "every tx asked of the node: {st}");
}
