//! ⑥ creation chain link, slice 3: the herald's `creation-records` feature
//! (`src/creation.rs`) over a real listener on 127.0.0.1:0.
//!
//! - **Default build:** `/h/creation*` answer exactly what an unknown path
//!   answers (`404 NotFound`), for GET, PUT and POST, and a 120/121 body in
//!   the log is a bad record as before (the route list and the fold are
//!   unchanged without the feature).
//! - **`--features creation-records`:** the index folds the records (from the
//!   program log and from the local feed); the store keeps a manifest only by
//!   its hash and only when indexed; a hash mismatch, an oversize body,
//!   garbage, a non-object and an unindexed hash are refused; a missing
//!   manifest is answered as missing; randomized round trips; the local feed
//!   is closed on a non-local cluster.
//!
//! `cargo test -p herald --test creation` and
//! `cargo test -p herald --features creation-records --test creation`

use std::sync::{Arc, RwLock};

use fclient::http;
use fclient::ports::{ChainInfo, TxRecord};
#[cfg(feature = "creation-records")]
use frontier_abi::creation::log::{Published, StatusChanged};
#[cfg(feature = "creation-records")]
use frontier_abi::creation::{Name, Semver, Status};
use herald_fold::clash::Provisional;
use herald_fold::files::Out;
use herald_fold::fold::{Fold, FoldCfg};
use herald_fold::server::{self, App};
use herald_fold::views::SeasonStatic;
use serde_json::json;
#[cfg(feature = "creation-records")]
use serde_json::Value;
use solana_address::Address;
use tokio::sync::broadcast;

const PROGRAM: [u8; 32] = [0x5e; 32];

async fn start(cluster: &str) -> (String, Arc<RwLock<Fold>>) {
    let fold = Arc::new(RwLock::new(Fold::new(
        FoldCfg {
            program: Address::new_from_array(PROGRAM),
            season_id: 7,
            builder: Arc::new(Provisional),
            exact_post: true,
        },
        Out::new("/dev/null/creation-test-inert"),
    )));
    let (diffs, _) = broadcast::channel(1);
    let app = App::new(
        fold.clone(),
        Out::new("/dev/null/creation-test-inert"),
        SeasonStatic {
            cluster: cluster.into(),
            quotas: json!({}),
            drand: ChainInfo {
                public_key: [0; 96],
                period: 3,
                genesis_time: 0,
                genesis_seed: [0; 32],
                chain_hash: [0; 32],
                scheme: "unused".into(),
                beacon_id: "unused".into(),
            },
        },
        diffs,
    );
    let l = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .unwrap();
    let base = format!("http://{}", l.local_addr().unwrap());
    tokio::spawn(server::serve(l, Arc::new(app)));
    (base, fold)
}

#[cfg(feature = "creation-records")]
fn sha(b: &[u8]) -> [u8; 32] {
    use sha2::Digest;
    sha2::Sha256::digest(b).into()
}

fn hx(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

#[cfg(feature = "creation-records")]
fn published(name: &str, v: (u32, u32, u32), hash: [u8; 32], seq: u32) -> Published {
    Published {
        bell: 0,
        author: [0xaa; 32],
        name: Name::new(name.as_bytes()).unwrap(),
        version: Semver::new(v.0, v.1, v.2).unwrap(),
        derived: false,
        content_hash: hash,
        status_seq: seq,
    }
}

/// A transaction whose log carries PS2 bodies of the program.
fn tx_with(seq: u64, slot: u64, bodies: &[&[u8]]) -> TxRecord {
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD;
    let id = Address::new_from_array(PROGRAM).to_string();
    let mut logs = vec![format!("Program {id} invoke [1]")];
    for b in bodies {
        logs.push(format!(
            "Program data: {} {}",
            b64.encode(b"PS2"),
            b64.encode(b)
        ));
    }
    logs.push(format!("Program {id} success"));
    TxRecord {
        seq,
        slot,
        logs,
        ..Default::default()
    }
}

async fn req(method: &str, url: &str, body: Option<Vec<u8>>) -> (u16, Vec<u8>) {
    let r = http::request(method, url, body).await.unwrap();
    (r.status, r.body)
}

#[cfg(feature = "creation-records")]
fn js(b: &[u8]) -> Value {
    serde_json::from_slice(b).unwrap_or_else(|e| panic!("{e}: {}", String::from_utf8_lossy(b)))
}

// ------------------------------------------------------------ default build

#[cfg(not(feature = "creation-records"))]
const PUBLISHED_ROW: &str = "01780500000075004406438625d5f22662a0f8910b11111111111111111111111111111111111111111111111111111111111111110c72697665722d737570706c79000000000000000000000000000000000000000000000000000000000100000002000000030000000122222222222222222222222222222222222222222222222222222222222222220300000000";

#[cfg(not(feature = "creation-records"))]
#[tokio::test]
async fn without_the_feature_the_paths_are_unknown_and_the_records_bad() {
    let (base, fold) = start("localnet").await;
    let unknown = req("GET", &format!("{base}/h/no-such-path"), None).await;
    assert_eq!(unknown.0, 404);
    let h = hx(&[7; 32]);
    for (m, p, b) in [
        ("GET", "/h/creation".to_string(), None),
        ("GET", format!("/h/creation/manifest/{h}"), None),
        // (no body: the fallback answers before reading one, and the client then sees a reset)
        ("PUT", format!("/h/creation/manifest/{h}"), None),
        ("POST", "/h/creation/local-record".to_string(), None),
    ] {
        assert_eq!(req(m, &format!("{base}{p}"), b).await, unknown, "{m} {p}");
    }
    // the first CREATION_PUBLISHED row of workstreams/06-creation/fixtures/chainlink/parity-log-js.txt
    let body = hex::decode(PUBLISHED_ROW).unwrap();
    let before = fold.read().unwrap().st.alarms.bad_records;
    fold.write().unwrap().apply(&tx_with(1, 5, &[&body]));
    // (+1 the undecodable empty wire's alarm, +1 the unknown kind 120: as on main)
    assert_eq!(fold.read().unwrap().st.alarms.bad_records, before + 2);
}

// ------------------------------------------------------------ with the feature

#[cfg(feature = "creation-records")]
mod with_feature {
    use super::*;
    use herald_fold::creation::{Folded, MANIFEST_MAX};

    async fn feed(base: &str, slot: u64, body: &[u8]) -> (u16, Value) {
        let (s, b) = req(
            "POST",
            &format!("{base}/h/creation/local-record"),
            Some(serde_json::to_vec(&json!({"slot": slot, "body": hx(body)})).unwrap()),
        )
        .await;
        (s, js(&b))
    }

    async fn put(base: &str, hash: &str, body: &[u8]) -> (u16, Value) {
        let (s, b) = req(
            "PUT",
            &format!("{base}/h/creation/manifest/{hash}"),
            Some(body.to_vec()),
        )
        .await;
        (s, js(&b))
    }

    async fn index(base: &str) -> Value {
        let (s, b) = req("GET", &format!("{base}/h/creation"), None).await;
        assert_eq!(s, 200);
        js(&b)
    }

    #[tokio::test]
    async fn store_by_hash_refuses_what_does_not_match_and_answers_missing() {
        let (base, _) = start("localnet").await;
        let manifest = br#"{"author":"aa","name":"tidy-cart","version":"1.0.0"}"#.to_vec();
        let garbage = b"{not json".to_vec();
        let array = b"[1,2,3]".to_vec();
        let (hm, hg, ha) = (sha(&manifest), sha(&garbage), sha(&array));
        // an unindexed hash: refused, and asked for it is "not indexed"
        assert_eq!(put(&base, &hx(&hm), &manifest).await.0, 404);
        let (s, b) = req(
            "GET",
            &format!("{base}/h/creation/manifest/{}", hx(&hm)),
            None,
        )
        .await;
        assert_eq!(
            (s, js(&b)["error"].clone()),
            (404, json!("ManifestNotIndexed"))
        );
        // index three versions: the manifest's, a garbage body's and an array's hash
        for (i, h) in [hm, hg, ha].into_iter().enumerate() {
            let p = published("tidy-cart", (1, i as u32, 0), h, i as u32 + 1);
            assert_eq!(
                feed(&base, 10 + i as u64, &p.encode()).await,
                (200, json!({"folded": "indexed"}))
            );
        }
        // missing until stored
        let (s, b) = req(
            "GET",
            &format!("{base}/h/creation/manifest/{}", hx(&hm)),
            None,
        )
        .await;
        assert_eq!(
            (s, js(&b)["error"].clone()),
            (404, json!("ManifestMissing"))
        );
        assert_eq!(
            index(&base).await["entries"][0]["versions"][0]["manifest"],
            "missing"
        );
        // hash mismatch: another body under the manifest's hash
        let mut other = manifest.clone();
        other[2] = b'b';
        assert_eq!(
            put(&base, &hx(&hm), &other).await,
            (409, json!({"error": "HashMismatch"}))
        );
        // garbage and a non-object, even under their own (indexed) hashes
        assert_eq!(
            put(&base, &hx(&hg), &garbage).await,
            (422, json!({"error": "NotJson"}))
        );
        assert_eq!(
            put(&base, &hx(&ha), &array).await,
            (422, json!({"error": "NotJson"}))
        );
        // oversize (checked before anything else); the limit is the page's too (herald.mjs MANIFEST_MAX)
        assert_eq!(MANIFEST_MAX, 16 * 1024);
        let big = vec![b' '; 16 * 1024 + 1];
        assert_eq!(
            put(&base, &hx(&sha(&big)), &big).await,
            (413, json!({"error": "ManifestTooLarge"}))
        );
        // bad hash text
        for bad in ["zz", &"A".repeat(64), &"0".repeat(63)] {
            assert_eq!(
                put(&base, bad, &manifest).await,
                (400, json!({"error": "BadHash"})),
                "{bad}"
            );
        }
        // the right bytes: stored once, then served byte for byte
        assert_eq!(put(&base, &hx(&hm), &manifest).await.0, 201);
        assert_eq!(put(&base, &hx(&hm), &manifest).await.0, 200);
        let (s, b) = req(
            "GET",
            &format!("{base}/h/creation/manifest/{}", hx(&hm)),
            None,
        )
        .await;
        assert_eq!((s, b), (200, manifest.clone()));
        let ix = index(&base).await;
        assert_eq!(ix["entries"][0]["versions"][0]["manifest"], "stored");
        assert_eq!(ix["entries"][0]["versions"][1]["manifest"], "missing");
        assert_eq!(ix["manifests"]["count"], 1);
    }

    #[tokio::test]
    async fn the_index_follows_sequences_and_refuses_gaps_conflicts_and_old_versions() {
        let (base, _) = start("fixture").await;
        let p1 = published("river-supply", (1, 0, 0), [1; 32], 1);
        let key = p1.entry();
        let st = |seq, s| StatusChanged {
            bell: 0,
            entry: key,
            status: s,
            status_seq: seq,
        };
        // a status before any publish: no entry
        assert_eq!(
            feed(&base, 1, &st(1, Status::Suspended).encode()).await.1["reason"],
            "NoEntry"
        );
        // a publish that does not open at 1
        assert_eq!(
            feed(
                &base,
                2,
                &published("river-supply", (1, 0, 0), [1; 32], 2).encode()
            )
            .await
            .1["reason"],
            "SeqGap"
        );
        assert_eq!(feed(&base, 3, &p1.encode()).await.0, 200);
        assert_eq!(
            feed(&base, 3, &p1.encode()).await.1,
            json!({"folded": "duplicate"})
        );
        // an existing entry: a publish that skips a sequence
        assert_eq!(
            feed(
                &base,
                4,
                &published("river-supply", (3, 0, 0), [5; 32], 3).encode()
            )
            .await
            .1["reason"],
            "SeqGap"
        );
        // same sequence, other bytes
        assert_eq!(
            feed(
                &base,
                4,
                &published("river-supply", (1, 0, 1), [2; 32], 1).encode()
            )
            .await
            .1["reason"],
            "SeqConflict"
        );
        // not newer
        assert_eq!(
            feed(
                &base,
                5,
                &published("river-supply", (1, 0, 0), [3; 32], 2).encode()
            )
            .await
            .1["reason"],
            "VersionNotNewer"
        );
        assert_eq!(
            feed(&base, 6, &st(2, Status::Suspended).encode()).await.0,
            200
        );
        // the same status record again is a no-op; the same sequence with another status
        // is a conflict, never a duplicate (verify-pr364)
        assert_eq!(
            feed(&base, 6, &st(2, Status::Suspended).encode()).await.1,
            json!({"folded": "duplicate"})
        );
        assert_eq!(
            feed(&base, 6, &st(2, Status::Withdrawn).encode()).await.1["reason"],
            "SeqConflict"
        );
        assert_eq!(
            feed(&base, 7, &st(4, Status::Listed).encode()).await.1["reason"],
            "SeqGap"
        );
        assert_eq!(
            feed(
                &base,
                8,
                &published("river-supply", (2, 0, 0), [4; 32], 3).encode()
            )
            .await
            .0,
            200
        );
        // undecodable bodies
        let mut bad = p1.encode().to_vec();
        bad[21] ^= 1; // the author no longer matches the key
        let (s, v) = feed(&base, 9, &bad).await;
        assert_eq!((s, v["reason"].clone()), (422, json!("Key")));
        let ix = index(&base).await;
        let e = &ix["entries"][0];
        assert_eq!(
            (
                e["name"].clone(),
                e["status"].clone(),
                e["statusSeq"].clone()
            ),
            (json!("river-supply"), json!("listed"), json!(3))
        );
        assert_eq!(e["versions"].as_array().unwrap().len(), 2);
        assert_eq!(ix["refused"], 7);
        assert_eq!(ix["bad"], 1);
        assert_eq!(ix["schema"], "frontier-herald-creation-v1");
    }

    /// One raw HTTP/1.1 request with extra headers (fclient's client sends no `Origin`).
    async fn raw_status(
        base: &str,
        method: &str,
        path: &str,
        origin: &str,
        ctype: &str,
        body: &[u8],
    ) -> u16 {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let addr = base.trim_start_matches("http://");
        let mut c = tokio::net::TcpStream::connect(addr).await.unwrap();
        let head = format!(
            "{method} {path} HTTP/1.1\r\nHost: {addr}\r\nOrigin: {origin}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        );
        c.write_all(head.as_bytes()).await.unwrap();
        c.write_all(body).await.unwrap();
        let mut out = Vec::new();
        c.read_to_end(&mut out).await.unwrap();
        let line = String::from_utf8_lossy(&out);
        line.split(' ')
            .nth(1)
            .and_then(|s| s.parse().ok())
            .unwrap_or(0)
    }

    /// A page on another origin cannot write (a `text/plain` POST needs no CORS preflight
    /// and `/h/*` answers carry `Access-Control-Allow-Origin: *`); reads stay open (verify-pr364).
    #[tokio::test]
    async fn writes_from_a_foreign_page_are_refused() {
        let (base, _) = start("localnet").await;
        let p = published("tidy-cart", (1, 0, 0), [1; 32], 1);
        let rec = serde_json::to_vec(&json!({"slot": 1, "body": hx(&p.encode())})).unwrap();
        for origin in [
            "https://evil.example",
            "null",
            "http://127.0.0.1.evil.example",
        ] {
            assert_eq!(
                raw_status(
                    &base,
                    "POST",
                    "/h/creation/local-record",
                    origin,
                    "text/plain",
                    &rec
                )
                .await,
                403,
                "{origin}"
            );
        }
        assert_eq!(index(&base).await["entries"], json!([]));
        // a loopback page (allowed host) and a client without Origin may write
        let port = base.rsplit(':').next().unwrap();
        assert_eq!(
            raw_status(
                &base,
                "POST",
                "/h/creation/local-record",
                &format!("http://127.0.0.1:{port}"),
                "application/json",
                &rec
            )
            .await,
            200
        );
        let m = br#"{"a":1}"#;
        let h = hx(&sha(m));
        let p2 = published("tidy-cart", (1, 0, 1), sha(m), 2);
        assert_eq!(feed(&base, 2, &p2.encode()).await.0, 200);
        assert_eq!(
            raw_status(
                &base,
                "PUT",
                &format!("/h/creation/manifest/{h}"),
                "https://evil.example",
                "text/plain",
                m
            )
            .await,
            403
        );
        assert_eq!(index(&base).await["manifests"]["count"], 0);
        let (s, _) = req(
            "PUT",
            &format!("{base}/h/creation/manifest/{h}"),
            Some(m.to_vec()),
        )
        .await;
        assert_eq!(s, 201);
    }

    #[tokio::test]
    async fn the_local_feed_is_closed_off_a_local_cluster() {
        let (base, _) = start("devnet").await;
        let p = published("tidy-cart", (1, 0, 0), [1; 32], 1);
        assert_eq!(
            feed(&base, 1, &p.encode()).await,
            (403, json!({"error": "LocalFeedOff"}))
        );
        // reading stays open (an empty index)
        assert_eq!(index(&base).await["entries"], json!([]));
    }

    #[test]
    fn records_from_the_program_log_are_indexed_not_bad() {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let (_, fold) = rt.block_on(start("localnet"));
        let p = published("tidy-cart", (1, 0, 0), [1; 32], 1);
        let s = StatusChanged {
            bell: 3,
            entry: p.entry(),
            status: Status::Withdrawn,
            status_seq: 2,
        };
        let before = fold.read().unwrap().st.alarms.bad_records;
        fold.write()
            .unwrap()
            .apply(&tx_with(1, 5, &[&p.encode(), &s.encode()]));
        let f = fold.read().unwrap();
        // (+1 only: the undecodable empty wire's alarm; the two records are indexed)
        assert_eq!(f.st.alarms.bad_records, before + 1);
        let e = f.cq.creation.entries.get(&p.entry()).unwrap();
        assert_eq!(
            (e.status, e.status_seq, e.versions[0].slot),
            (Status::Withdrawn, 2, 5)
        );
    }

    /// Randomized: published versions round-trip through the feed, the index and the store.
    #[tokio::test]
    async fn randomized_round_trips() {
        let (base, _) = start("localnet").await;
        let mut seed = 0x6c69_6e6b_0003u64;
        let mut next = || {
            seed = seed
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            seed >> 33
        };
        let mut want = vec![];
        for i in 0..40u32 {
            let n = 1 + (next() % 3) as u32;
            let name = format!("mech-{i}-{}", next() % 1000);
            for v in 0..n {
                let body = serde_json::to_vec(
                    &json!({"name": name, "version": format!("{v}.0.0"), "n": next()}),
                )
                .unwrap();
                let h = sha(&body);
                let p = published(&name, (v, 0, 0), h, v + 1);
                assert_eq!(feed(&base, u64::from(i * 10 + v), &p.encode()).await.0, 200);
                if next() % 4 != 0 {
                    assert_eq!(put(&base, &hx(&h), &body).await.0, 201);
                    want.push((h, Some(body)));
                } else {
                    want.push((h, None));
                }
            }
        }
        for (h, body) in &want {
            let (s, b) = req(
                "GET",
                &format!("{base}/h/creation/manifest/{}", hx(h)),
                None,
            )
            .await;
            match body {
                Some(body) => assert_eq!((s, &b), (200, body)),
                None => assert_eq!(
                    (s, js(&b)["error"].clone()),
                    (404, json!("ManifestMissing"))
                ),
            }
        }
        let ix = index(&base).await;
        let n: usize = ix["entries"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["versions"].as_array().unwrap().len())
            .sum();
        assert_eq!(n, want.len());
        assert_eq!(
            ix["manifests"]["count"].as_u64().unwrap() as usize,
            want.iter().filter(|w| w.1.is_some()).count()
        );
    }

    #[test]
    fn folded_enum_is_what_the_feed_reports() {
        let mut c = herald_fold::creation::Creation::default();
        let p = published("tidy-cart", (1, 0, 0), [1; 32], 1);
        assert_eq!(c.fold(1, "s", &p.encode()), Folded::Indexed);
        assert_eq!(c.fold(1, "s", &p.encode()), Folded::Duplicate);
        assert!(matches!(c.fold(1, "s", &[1, 120]), Folded::Bad(_)));
    }
}
