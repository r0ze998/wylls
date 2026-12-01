//! keeper-firstread-chunk (2): the pacer against a model of the public
//! devnet RPC's per-method budget (B5, measured 2026-11-21: ≈ 10 calls of
//! one method per 10 s per IP; the 11th is answered 429 with
//! `Retry-After: 10`), on tokio's paused clock (no network, no ports).
//!
//!   P1 today's keeper A (`rpc_min_gap_ms = 400`, no per-method gap):
//!      ≈ 0.58 getTransaction/s, a 429 every ≈ 17 s (keeper-tick-eta)
//!   P2 `rpc_feed_gap_ms = 1050` (the `https://` default): ≈ 0.95/s, no 429
//!   P3 the per-method gap does not slow the other methods (getAccountInfo
//!      keeps its 400 ms turns while getTransaction waits its own gap)
//!   P4 the keeper's `pacer(cfg)` applies the gap to both feed methods on
//!      an `https://` RPC and to none on loopback

use std::collections::{BTreeMap, VecDeque};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use fclient::rpc::{Pacer, PacerScope};
use tokio::time::Instant;

const MS: fn(u64) -> Duration = Duration::from_millis;

/// The devnet model: per method, a sliding 10 s window of ≤ 10 calls that
/// were answered (a 429 also counts as a call: the node counts requests).
struct Devnet {
    t: BTreeMap<String, VecDeque<Instant>>,
    limit: usize,
    window: Duration,
}

impl Devnet {
    fn new() -> Devnet {
        Devnet {
            t: BTreeMap::new(),
            limit: 10,
            window: Duration::from_secs(10),
        }
    }
    fn answer(&mut self, method: &str, now: Instant) -> u16 {
        let q = self.t.entry(method.to_string()).or_default();
        while q
            .front()
            .is_some_and(|t| now.duration_since(*t) >= self.window)
        {
            q.pop_front();
        }
        q.push_back(now);
        if q.len() > self.limit {
            429
        } else {
            200
        }
    }
}

/// One call as `RpcClient::call` makes it (turn, answer, tell the pacer,
/// retry a 429 up to PUBLIC_RETRIES times).
async fn call(p: &Pacer, d: &Mutex<Devnet>, method: &str, n429: &mut u64) -> bool {
    for _ in 0..=fclient::rpc::PUBLIC_RETRIES {
        p.turn_for(method).await;
        // ≈ 120 ms round trip (devnet from Tokyo, order of magnitude).
        let at = Instant::now();
        let st = d.lock().unwrap().answer(method, at);
        tokio::time::sleep(MS(120)).await;
        if st == 429 {
            *n429 += 1;
            p.throttled_method(method, Some(Duration::from_secs(10)))
                .await;
            continue;
        }
        p.ok_for(method).await;
        return true;
    }
    false
}

/// getTransaction one after the other for `secs` of (paused) time.
async fn read_for(p: Arc<Pacer>, secs: u64) -> (u64, u64) {
    let d = Mutex::new(Devnet::new());
    let end = Instant::now() + Duration::from_secs(secs);
    let (mut ok, mut n429) = (0u64, 0u64);
    while Instant::now() < end {
        if call(&p, &d, "getTransaction", &mut n429).await {
            ok += 1;
        }
    }
    (ok, n429)
}

#[tokio::test(start_paused = true)]
async fn p1_p2_devnet_budget_400ms_vs_per_method_1050ms() {
    let secs = 3_600;
    let old = Pacer::with_scope(MS(400), Duration::from_secs(30), PacerScope::Method);
    let (ok_old, t_old) = read_for(old, secs).await;
    let new = Pacer::with_gaps(
        MS(400),
        Duration::from_secs(30),
        PacerScope::Method,
        &[
            ("getTransaction", MS(1_050)),
            ("getSignaturesForAddress", MS(1_050)),
        ],
    );
    let (ok_new, t_new) = read_for(new, secs).await;
    let r_old = ok_old as f64 / secs as f64;
    let r_new = ok_new as f64 / secs as f64;
    println!(
        "FIRSTREAD-PACING 1 h: 400 ms gap → {ok_old} tx ({r_old:.3}/s), {t_old} 429s (one per {:.1} s); \
         + getTransaction 1050 ms → {ok_new} tx ({r_new:.3}/s), {t_new} 429s; 20,970 tx: {:.1} h vs {:.1} h",
        secs as f64 / t_old.max(1) as f64,
        20_970.0 / r_old / 3600.0,
        20_970.0 / r_new / 3600.0,
    );
    // keeper-tick-eta's measurement: ≈ 0.58 tx/s, a 429 every ≈ 17 s.
    assert!((0.50..0.70).contains(&r_old), "today's pace {r_old}");
    assert!(t_old > 150, "today's 429s {t_old}");
    assert!((0.90..=0.96).contains(&r_new), "paced {r_new}");
    assert_eq!(t_new, 0, "no 429 at the per-method gap");
}

#[tokio::test(start_paused = true)]
async fn p3_other_methods_keep_their_turns() {
    let p = Pacer::with_gaps(
        MS(400),
        Duration::from_secs(30),
        PacerScope::Method,
        &[("getTransaction", MS(1_050))],
    );
    let p2 = p.clone();
    let reader = tokio::spawn(async move {
        let mut stamps = vec![];
        for _ in 0..20 {
            p2.turn_for("getTransaction").await;
            stamps.push(Instant::now());
        }
        stamps
    });
    let t0 = Instant::now();
    let mut acc = vec![];
    for _ in 0..40 {
        p.turn_for("getAccountInfo").await;
        acc.push(Instant::now());
    }
    let tx = reader.await.unwrap();
    for w in tx.windows(2) {
        assert!(
            w[1] - w[0] >= MS(1_050),
            "getTransaction {:?} apart",
            w[1] - w[0]
        );
    }
    // 40 reads + 20 interleaved getTransaction turns at 400 ms each: the
    // reads are never held for the 1,050 ms gap (≤ 60 turns × 400 ms).
    let span = acc.last().unwrap().duration_since(t0);
    assert!(span <= MS(60 * 400 + 50), "getAccountInfo span {span:?}");
    for w in acc.windows(2) {
        assert!(
            w[1] - w[0] <= MS(800 + 1),
            "a read waited {:?}",
            w[1] - w[0]
        );
    }
    let st = p.methods();
    let n = |m: &str| st.iter().find(|s| s.method == m).map_or(0, |s| s.calls);
    assert_eq!((n("getTransaction"), n("getAccountInfo")), (20, 40));
}

#[test]
fn p4_keeper_pacer_gaps() {
    use keeper_core::clusterfeed::{pacer, FEED_METHODS};
    use keeper_core::config::{FeedSource, KeeperConfig};
    let mut c = KeeperConfig::new(
        solana_address::Address::new_from_array([3; 32]),
        1,
        solana_address::Address::new_from_array([4; 32]),
    );
    c.feed = FeedSource::Rpc;
    c.rpc = vec!["https://api.devnet.solana.com".into()];
    c.rpc_min_gap_ms = Some(400);
    let p = pacer(&c).unwrap();
    for m in FEED_METHODS {
        assert_eq!(p.gap_of(m), MS(1_050), "{m}");
    }
    assert_eq!(p.gap_of("getMultipleAccounts"), Duration::ZERO);
    assert_eq!(p.gap_of("sendTransaction"), Duration::ZERO);
    c.rpc_feed_gap_ms = Some(0);
    assert_eq!(pacer(&c).unwrap().gap_of("getTransaction"), Duration::ZERO);
    c.rpc_feed_gap_ms = None;
    c.rpc = vec!["http://127.0.0.1:41700".into()];
    assert_eq!(pacer(&c).unwrap().gap_of("getTransaction"), Duration::ZERO);
    // Unchanged elsewhere: a localnet keeper is unpaced.
    c.feed = FeedSource::Localnet;
    c.rpc_min_gap_ms = None;
    assert!(pacer(&c).is_none());
    let _ = Arc::new(());
}

/// P5: `ClusterPort::from_config` caps the poller at `feed_pull_max`
/// (default 500; 0 = no cap) and keeper.toml parses both keys.
#[tokio::test]
async fn p5_from_config_caps_the_poller_and_parses_the_keys() {
    use keeper_core::clusterfeed::ClusterPort;
    use keeper_core::config::{FeedSource, KeeperConfig, FEED_PULL_MAX_DEFAULT};
    let mut c = KeeperConfig::new(
        solana_address::Address::new_from_array([3; 32]),
        1,
        solana_address::Address::new_from_array([4; 32]),
    );
    c.feed = FeedSource::Rpc;
    c.rpc = vec!["http://127.0.0.1:1".into()];
    let cap = |c: &KeeperConfig| {
        let p = ClusterPort::from_config(c, "http://127.0.0.1:1", &None).unwrap();
        let m = p.feed.unwrap();
        async move { m.lock().await.poll.max_batch }
    };
    assert_eq!(FEED_PULL_MAX_DEFAULT, 500);
    assert_eq!(cap(&c).await, 500);
    c.feed_pull_max = 0;
    assert_eq!(
        cap(&c).await,
        usize::MAX,
        "0 = the whole backlog in one poll"
    );
    c.feed_pull_max = 50;
    assert_eq!(cap(&c).await, 50);
    let base = "program = \"11111111111111111111111111111111\"\nseason = 1\nrpc = [\"https://api.devnet.solana.com\"]\ndrand = [\"http://127.0.0.1:1\"]\nroles = [\"beacon\"]\nbeneficiary = \"11111111111111111111111111111111\"\nfeed = \"rpc\"\n";
    let parsed = KeeperConfig::from_toml(&format!(
        "{base}feed_pull_max = 200\nrpc_feed_gap_ms = 1200\n"
    ));
    match parsed {
        Ok(k) => {
            assert_eq!(k.feed_pull_max, 200);
            assert_eq!(k.rpc_feed_gap(), MS(1_200));
        }
        Err(e) => panic!("{e}"),
    }
    let d = KeeperConfig::from_toml(base).unwrap();
    assert_eq!((d.feed_pull_max, d.rpc_feed_gap()), (500, MS(1_050)));
    let local = "program = \"11111111111111111111111111111111\"\nseason = 1\nrpc = [\"http://127.0.0.1:1\"]\ndrand = [\"http://127.0.0.1:1\"]\nroles = [\"beacon\"]\nbeneficiary = \"11111111111111111111111111111111\"\nrpc_feed_gap_ms = 1000\n";
    assert!(KeeperConfig::from_toml(local)
        .unwrap_err()
        .contains("need feed = \"rpc\""));
}
