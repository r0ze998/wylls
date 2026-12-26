//! fix-fkfs2 (Q-FKFS-2, D-fix-keeper-float-scan-2): one anchor, two seed
//! caches. `localnet` in process, the native model (or the `.so` of
//! `PSF_FRONTIER_SO`), the real `Keeper`, a counting chain port.
//!
//! How two caches arise: a seed write not landed within
//! `nonce_switch_slots` (default 2) is dropped for the next random nonce,
//! but the first signature is already out and its outcome unknown. If both
//! land, the anchor has two caches. The archive names one of them
//! (`cache_nonce`), and before this fix the keeper closed only that one:
//! the other's rent (1,381,760 lamports) stayed on chain for good.
//!
//! The burst: the keeper is down for bells 2..150, then posts 2,384 seeds.
//! It once posted them all at once and made them slower than 2 slots itself;
//! now it posts a few at a time (keeper-pace), so the port plays the busy
//! network: these seeds land [`LATE`] slots late, and the default switch
//! fires. With `nonce_switch_slots = 1_000` nothing switches: one cache an
//! anchor, the case that must stay identical to main.

mod common;
mod model;

use std::collections::BTreeSet;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use fclient::abi::{err::ALREADY_DONE, size, BELL_SECS};
use fclient::ports::*;
use fclient::{tx, Address};
use frontier_abi::ix::PostSeed;
use keeper_core::journal::Journal;
use keeper_core::Keeper;
use localnet::InProcess;

use common::*;

/// Counts `getMultipleAccounts` requests (≤ 100 keys each, as `RpcClient`),
/// and keeps the burst's seed writes back for [`LATE`] slots.
#[derive(Clone)]
struct Count {
    ip: InProcess,
    requests: Arc<AtomicU64>,
    keys: Arc<AtomicU64>,
    late: Arc<Mutex<Vec<Late>>>,
}

/// A write kept back, and the slot it reaches the chain in.
type Late = (u64, Vec<u8>);
/// Slots a seed write of the burst is on its way.
const LATE: u64 = 3;

impl Count {
    /// Hands the writes whose time has come to the chain, then a block.
    fn step(&self, w: &World) {
        self.late.lock().unwrap().retain(|(slot, wire)| {
            if *slot <= w.slot() {
                w.ip.lock().submit(wire).expect("a late seed");
            }
            *slot > w.slot()
        });
        w.step();
    }
}

/// Whether `wire` posts the seed of a bell of the burst.
fn burst_seed(wire: &[u8]) -> bool {
    let t = tx::from_wire(wire).expect("a transaction");
    t.message
        .instructions
        .iter()
        .filter_map(|x| PostSeed::decode(&x.data).ok())
        .any(|x| x.bell < DOWN.1)
}

impl ChainPort for Count {
    async fn clock(&self) -> PortResult<ClockSysvar> {
        self.ip.clock().await
    }
    async fn accounts(&self, keys: &[Address], min_slot: u64) -> PortResult<Vec<Option<Account>>> {
        self.requests
            .fetch_add(keys.len().div_ceil(100) as u64, Ordering::SeqCst);
        self.keys.fetch_add(keys.len() as u64, Ordering::SeqCst);
        self.ip.accounts(keys, min_slot).await
    }
    async fn simulate(&self, tx: &[u8]) -> PortResult<SimResult> {
        self.ip.simulate(tx).await
    }
    async fn send(&self, wire: &[u8]) -> PortResult<Signature> {
        if burst_seed(wire) {
            let at = self.ip.lock().slot() + LATE;
            self.late.lock().unwrap().push((at, wire.to_vec()));
            return Ok(tx::signature(&tx::from_wire(wire).expect("decoded")));
        }
        self.ip.send(wire).await
    }
    async fn statuses(&self, s: &[Signature]) -> PortResult<Vec<Option<Status>>> {
        self.ip.statuses(s).await
    }
    async fn feed(&self, c: Cursor) -> PortResult<Vec<TxRecord>> {
        self.ip.feed(c).await
    }
    async fn blockhash(&self) -> PortResult<(solana_hash::Hash, u64)> {
        self.ip.blockhash().await
    }
}

type K = Keeper<Count, Gated>;

const MASTER: [u8; 32] = [0x47u8; 32];
/// The burst's bells: down for `DOWN.0..DOWN.1`, all posted at `DOWN.1`.
const DOWN: (u32, u32) = (2, 150);
/// Every anchor of bells `< DOWN.1` may be archived by then (`A + 288`, `A` ≈
/// bell 150 for the burst).
const END: u32 = 450;
/// And closed by then, with its caches: a tick sends 48 of these transactions
/// at the most (keeper-skip-fix) and plans eight (keeper-pace).
const LAST: u32 = 540;

fn keeper(w: &World, port: &Count, j: Option<&std::path::Path>, switch: u64) -> K {
    let mut cfg = keeper_config(w);
    cfg.roles = vec!["beacon".into(), "archive".into()];
    cfg.nonce_switch_slots = switch;
    Keeper::new(
        cfg,
        port.clone(),
        w.drand.clone(),
        &MASTER,
        j.map(|j| Journal::open(j).unwrap()),
    )
    .unwrap()
}

fn bell(w: &World, genesis: i64) -> u32 {
    ((w.now() - genesis) / BELL_SECS) as u32
}

async fn run(w: &World, port: &Count, k: &mut K, genesis: i64, to: u32) {
    while w.now() < genesis + to as i64 * BELL_SECS {
        k.tick().await.unwrap();
        port.step(w);
    }
}

/// Live caches among bells `0..to`: `(bell, region, nonce)`.
fn caches(w: &World, to: u32) -> BTreeSet<(u32, u8, u8)> {
    let c = w.ip.lock();
    let mut out = BTreeSet::new();
    for b in 0..to {
        for r in 0..16u8 {
            for n in 0..=255u8 {
                if c.account(&w.addrs.seed_cache(b, r, n))
                    .is_some_and(|x| x.lamports > 0)
                {
                    out.insert((b, r, n));
                }
            }
        }
    }
    out
}

fn anchors(w: &World, to: u32) -> usize {
    let c = w.ip.lock();
    (0..to)
        .flat_map(|b| (0..16u8).map(move |r| (b, r)))
        .filter(|&(b, r)| {
            c.account(&w.addrs.anchor(b, r))
                .is_some_and(|x| x.lamports > 0)
        })
        .count()
}

/// `(bell, region)` holding more than one cache.
fn doubled(c: &BTreeSet<(u32, u8, u8)>) -> usize {
    let mut seen = BTreeSet::new();
    let mut two = BTreeSet::new();
    for &(b, r, _) in c {
        if !seen.insert((b, r)) {
            two.insert((b, r));
        }
    }
    two.len()
}

/// The refusals. (Not `AlreadyDone`: a second version of a beacon log finds the
/// first one's round.)
async fn failed(w: &World) -> Vec<String> {
    let all = InProcess::from_chain(w.ip.chain.clone(), None);
    let (mut at, mut errs) = (0, vec![]);
    loop {
        let got = all.feed(Cursor(at)).await.unwrap();
        let Some(l) = got.last() else { break };
        at = l.seq;
        let refused = got.iter().filter(|r| r.code != Some(ALREADY_DONE));
        errs.extend(refused.filter_map(|r| r.err.clone()));
    }
    errs
}

struct Run {
    /// Caches at the restart bell (or 420), and how many anchors had two.
    caches_before: usize,
    doubled_before: usize,
    anchors_left: usize,
    caches_left: usize,
    failed: Vec<String>,
    requests: u64,
    dup_closed: u64,
    /// Requests of the second-cache lookup alone.
    dup_requests: u64,
}

/// `restart`: the bell of a restart (journal kept), `None`: one process.
async fn scenario(name: &str, switch: u64, journal: bool, restart: Option<u32>) -> Run {
    let w = world().await;
    let genesis = w.season().genesis_ts;
    let port = Count {
        ip: w.ip.clone(),
        requests: Arc::default(),
        keys: Arc::default(),
        late: Arc::default(),
    };
    let dir = std::env::temp_dir().join(format!("keeper-dup-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let j = dir.join("keeper.journal.sqlite");
    let jp = journal.then_some(j.as_path());
    let mut k = keeper(&w, &port, jp, switch);
    fund(&w, &k.payers);
    k.start().await.unwrap();
    run(&w, &port, &mut k, genesis, 1).await;
    w.ip.lock().set_scale(75.0); // 20 slots a bell
    run(&w, &port, &mut k, genesis, DOWN.0).await;
    w.ip.lock().set_scale(2_000.0);
    while bell(&w, genesis) < DOWN.1 {
        w.step();
    }
    w.ip.lock().set_scale(75.0);
    let at = restart.unwrap_or(420);
    run(&w, &port, &mut k, genesis, at).await;
    let before = caches(&w, DOWN.1);
    let mut dup_closed = k.archive.dup_caches;
    let mut dup_requests = k.archive.dup_requests;
    if restart.is_some() {
        drop(k);
        k = keeper(&w, &port, jp, switch);
        k.start().await.unwrap();
    }
    let mut end = END;
    run(&w, &port, &mut k, genesis, end).await;
    while end < LAST && anchors(&w, DOWN.1) + caches(&w, DOWN.1).len() > 0 {
        end += 10;
        run(&w, &port, &mut k, genesis, end).await;
    }
    dup_closed += k.archive.dup_caches;
    dup_requests += k.archive.dup_requests;
    let left = caches(&w, DOWN.1);
    let r = Run {
        caches_before: before.len(),
        doubled_before: doubled(&before),
        anchors_left: anchors(&w, DOWN.1),
        caches_left: left.len(),
        failed: failed(&w).await,
        requests: port.requests.load(Ordering::SeqCst),
        dup_closed,
        dup_requests,
    };
    println!(
        "{name}: switch {switch} journal {journal} restart {restart:?}: at bell {at} {} caches, \
         {} (bell, region) with two or more; at bell {end} {} anchors + {} caches left = {} lamports; \
         second caches closed {}; failed txs {}; getMultipleAccounts requests {} ({} keys), of them the lookup {}",
        r.caches_before,
        r.doubled_before,
        r.anchors_left,
        r.caches_left,
        (r.anchors_left + r.caches_left) as u64 * fclient::abi::rent(size::BELL_ANCHOR),
        r.dup_closed,
        r.failed.len(),
        r.requests,
        port.keys.load(Ordering::SeqCst),
        r.dup_requests,
    );
    if let Ok(keep) = std::env::var("DUP_KEEP_JOURNAL") {
        let _ = std::fs::copy(&j, format!("{keep}/{name}.sqlite"));
    }
    let _ = std::fs::remove_dir_all(&dir);
    r
}

fn all_closed(r: &Run) {
    assert!(r.caches_before >= 16 * 100, "the scenario holds caches");
    assert_eq!(r.anchors_left, 0, "anchors left");
    assert_eq!(
        r.caches_left, 0,
        "seed caches of archived bells are never closed"
    );
    assert!(
        r.failed.is_empty(),
        "refused: {:?}",
        &r.failed[..r.failed.len().min(3)]
    );
}

/// The default switch in a burst: anchors with two caches, all closed.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn second_caches_of_a_burst_are_closed() {
    let r = scenario("dup", 2, true, None).await;
    assert!(r.doubled_before > 100, "the burst doubles caches");
    all_closed(&r);
    assert!(r.dup_closed > 0);
}

/// The same with a restart while the anchors with two caches still live:
/// the new process learns the second nonce from the journal.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn second_caches_survive_a_restart() {
    let r = scenario("dup-restart", 2, true, Some(420)).await;
    assert!(r.doubled_before > 100, "the burst doubles caches");
    all_closed(&r);
}

/// No journal: the switched-away nonces are remembered in memory.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn second_caches_without_a_journal() {
    let r = scenario("dup-nojournal", 2, false, None).await;
    assert!(r.doubled_before > 100, "the burst doubles caches");
    all_closed(&r);
}

/// One cache an anchor: nothing to look for, so the lookup sends no
/// request. The whole run's count is printed for the report (it varies a
/// little from run to run on main as well: random nonces and payers).
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn one_cache_an_anchor_reads_nothing_more() {
    let r = scenario("single", 1_000, true, None).await;
    assert_eq!(r.doubled_before, 0);
    all_closed(&r);
    assert_eq!(r.dup_closed, 0);
    assert_eq!(r.dup_requests, 0, "no request in the one-cache case");
}
