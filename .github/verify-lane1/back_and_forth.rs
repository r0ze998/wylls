//! Check, never merged: what one version of the keeper and the herald has left on the disk, gone on with by the other. BF_STEP says
//! which step this is, BF_DIR names the folder both use. No key; the only socket is a mock of a node on loopback, on a free port.
//! (The mock is the one of `cluster_feed_store.rs`. It compiles in both versions.)

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::Engine;
use fclient::ports::{ChainPort, Cursor, Signature, TxRecord};
use fclient::rpc::RpcPort;
use findex::{Archive, RpcPoll};
use keeper_core::clusterfeed::{ClusterPort, FeedPacing, StoreOpened};
use keeper_core::journal::{Attempt, Journal, OwnerRow};
use serde_json::{json, Value};
use solana_address::Address;

/// What only the new version can do.
#[path = "support/back_and_forth_new.rs"]
mod new;

#[derive(Default)]
struct Chain {
    sigs: Vec<(String, u64)>,
    gets: usize,
}

fn sig(i: u8) -> String {
    Signature::from([i; 64]).to_string()
}

fn answer(c: &mut Chain, q: &Value) -> Value {
    let id = q["id"].clone();
    let p = &q["params"];
    let result = match q["method"].as_str().unwrap() {
        "getSignaturesForAddress" => {
            let cfg = &p[1];
            let limit = cfg["limit"].as_u64().unwrap_or(1000) as usize;
            let newest_first: Vec<_> = c.sigs.iter().rev().collect();
            let start = match cfg["before"].as_str() {
                Some(b) => newest_first
                    .iter()
                    .position(|(s, _)| s == b)
                    .map_or(newest_first.len(), |i| i + 1),
                None => 0,
            };
            let mut out = vec![];
            for (s, slot) in &newest_first[start..] {
                if cfg["until"].as_str() == Some(s.as_str()) || out.len() == limit {
                    break;
                }
                out.push(json!({"signature": s, "slot": slot, "err": null, "blockTime": 1_700_000_000 + *slot as i64}));
            }
            json!(out)
        }
        "getTransaction" => {
            c.gets += 1;
            let s = p[0].as_str().unwrap();
            match c.sigs.iter().find(|(x, _)| x == s) {
                None => Value::Null,
                Some((_, slot)) => json!({
                    "slot": slot,
                    "blockTime": 1_700_000_000 + *slot as i64,
                    "transaction": [base64::engine::general_purpose::STANDARD.encode([*slot as u8; 8]), "base64"],
                    "meta": {"err": null, "logMessages": ["Program log: x"], "computeUnitsConsumed": 100, "fee": 5000},
                }),
            }
        }
        "frontier_feed" => {
            return json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32601, "message": "Method not found"}})
        }
        m => panic!("unexpected {m}"),
    };
    json!({"jsonrpc": "2.0", "id": id, "result": result})
}

fn mock() -> (Arc<Mutex<Chain>>, String) {
    let l = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let url = format!("http://{}", l.local_addr().unwrap());
    let chain = Arc::new(Mutex::new(Chain::default()));
    let c2 = chain.clone();
    std::thread::spawn(move || {
        for c in l.incoming() {
            let Ok(mut c) = c else { break };
            let mut r = BufReader::new(c.try_clone().unwrap());
            let mut line = String::new();
            if r.read_line(&mut line).is_err() {
                continue;
            }
            let mut len = 0usize;
            loop {
                let mut h = String::new();
                r.read_line(&mut h).unwrap();
                if h == "\r\n" || h.is_empty() {
                    break;
                }
                if let Some(v) = h.to_ascii_lowercase().strip_prefix("content-length:") {
                    len = v.trim().parse().unwrap();
                }
            }
            let mut body = vec![0; len];
            r.read_exact(&mut body).unwrap();
            let q: Value = serde_json::from_slice(&body).unwrap();
            let out = answer(&mut c2.lock().unwrap(), &q).to_string();
            let _ = c.write_all(
                format!(
                    "HTTP/1.1 200 X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{out}",
                    out.len()
                )
                .as_bytes(),
            );
        }
    });
    (chain, url)
}

async fn read_all(p: &ClusterPort) -> Vec<TxRecord> {
    let mut out: Vec<TxRecord> = vec![];
    loop {
        let page = p.feed(Cursor(out.len() as u64)).await.expect("the feed");
        if page.is_empty() {
            return out;
        }
        out.extend(page);
    }
}

fn attempt(step: u8, name: &str, status: &str) -> Attempt {
    Attempt {
        sig: format!("{name}-{step}"),
        kind: "anchor-multi".into(),
        tag: Some(step),
        object_key: format!("anchor-multi:{step}:0:65535"),
        write_id: Some(format!("w-{name}-{step}")),
        bell: Some(step.into()),
        region: Some(3),
        class: "D".into(),
        payer: "payer".into(),
        bid_milli: 10,
        fee: 5_000,
        cu_limit: 1_000,
        heap: None,
        first_valid_slot: 1,
        sent_slot: if status == "sent" { 2 } else { 3 },
        last_valid_block_height: Some(345),
        landed_slot: (status == "landed").then_some(3),
        status: status.into(),
        code: None,
    }
}

#[tokio::test]
async fn back_and_forth() {
    let step: u8 = std::env::var("BF_STEP").unwrap().parse().unwrap();
    let root = PathBuf::from(std::env::var("BF_DIR").unwrap());
    // (step 1 writes 40 records, each later one goes on with three more)
    let had = if step == 1 {
        0
    } else {
        40 + 3 * (step as usize - 2)
    };
    let all = 40 + 3 * (step as usize - 1);

    // The keeper's history.
    let (chain, url) = mock();
    chain.lock().unwrap().sigs = (1..=all as u8).map(|i| (sig(i), 100 + i as u64)).collect();
    let program = Address::new_from_array([3; 32]);
    let mut p = ClusterPort::polled(
        RpcPort::new(&url, program),
        RpcPoll::new(&url, program),
        FeedPacing {
            poll: Duration::from_millis(200),
            max_backoff: Duration::from_millis(800),
        },
    );
    let opened = p
        .persist_feed(&root.join("keeper.journal.sqlite.feed"), program)
        .unwrap();
    let want = if had == 0 {
        StoreOpened::Empty
    } else {
        StoreOpened::Restored(had)
    };
    assert_eq!(opened, want);
    let recs = read_all(&p).await;
    let seqs: Vec<u64> = recs.iter().map(|r| r.seq).collect();
    assert_eq!(seqs, (1..=all as u64).collect::<Vec<_>>());
    let sigs: Vec<String> = recs.iter().map(|r| r.signature.to_string()).collect();
    assert_eq!(sigs, (1..=all as u8).map(sig).collect::<Vec<_>>());
    let gets = chain.lock().unwrap().gets;
    assert_eq!(gets, all - had, "only what is new is fetched");
    drop(p);
    println!(
        "BF {step}: the keeper's history: {opened:?}, {all} records now, {gets} of them fetched"
    );

    // The herald's archive, in small segments.
    let dir = root.join("archive");
    let mut a = Archive::open(&dir, 2_000).expect("the archive");
    assert_eq!(a.last_seq(), had as u64);
    if step > 1 {
        assert_eq!(a.cursor()["step"], json!(step - 1));
        assert_eq!(a.read_after(0).unwrap(), recs[..had]);
        a.verify().expect("its segments");
    }
    new::observe(&mut a);
    a.append(&recs[had..], json!({"step": step})).unwrap();
    a.commit().unwrap();
    assert_eq!(a.read_after(0).unwrap(), recs);
    a.verify().expect("its segments");
    drop(a);
    let manifest: Value =
        serde_json::from_slice(&std::fs::read(dir.join("manifest.json")).unwrap()).unwrap();
    println!(
        "BF {step}: the herald's archive: {had} records found, {} segments now, it says where they came from: {}",
        manifest["segments"].as_array().unwrap().len(),
        manifest.get("observed").is_some()
    );

    // The journal, as `main.rs` opens it.
    let path = root.join("keeper.journal.sqlite");
    let j = if path.exists() {
        Journal::open_existing(&path)
    } else {
        Journal::open(&path)
    }
    .expect("the journal");
    for s in 1..step {
        let key = format!("anchor-multi:{s}:0:65535");
        assert_eq!(
            j.attempts_of(&key).unwrap(),
            [attempt(s, "a", "sent"), attempt(s, "b", "landed")]
        );
        assert_eq!(j.cursor(&format!("bf-{s}")).unwrap(), Some(s.to_string()));
        assert_eq!(
            j.plaintext(s.into(), s.into()).unwrap(),
            Some((vec![s; 37], vec![s; 32]))
        );
    }
    let n = usize::from(step) - 1;
    assert_eq!(j.in_flight().unwrap().len(), n);
    assert_eq!(j.owner_materials().unwrap().len(), n);
    assert_eq!(j.owner_tracks().unwrap().len(), n);
    assert_eq!(j.alerts("bf").unwrap().len(), n);
    assert_eq!(j.conquest_rows("HORN").unwrap().len(), n);
    j.record_attempt(&attempt(step, "a", "sent")).unwrap();
    j.record_attempt(&attempt(step, "b", "landed")).unwrap();
    j.set_cursor(&format!("bf-{step}"), &step.to_string())
        .unwrap();
    new::journal(&j);
    j.save_plaintext(step.into(), step.into(), &[step; 37], &[step; 32])
        .unwrap();
    j.save_owner_material(&OwnerRow {
        host: step.into(),
        bell: step.into(),
        track: format!("track-{step}"),
        holding: "village".into(),
        transit_slot: 0,
        plain: vec![step; 37],
        salt: vec![step; 32],
        ct_hash: vec![step; 32],
    })
    .unwrap();
    j.note_payer("reveal", step.into(), "address", 5, 6)
        .unwrap();
    j.alert(7, "bf", "detail").unwrap();
    j.conquest(8, Some(9), "HORN", "object", "detail").unwrap();
    println!("BF {step}: the journal: what {n} steps before this one have written is all there");
}
