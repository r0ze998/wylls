//! fix-keeper-float-scan (Q-FB-2): the rent float of the beacon duty
//! survives a restart. `localnet` in process, the native model (or the
//! `.so` of `PSF_FRONTIER_SO`), the real `Keeper` with its journal file.
//!
//! An anchor and its seed cache hold rent until `A + archive_after`
//! (288 bells). The archive duty only knows the anchors the beacon duty
//! read, so a restarted keeper must read back every anchor that is still
//! waiting, not only the 256 bells it would still post.
//!
//! - `steady`: a keeper that ran from bell 0 restarts at bell 330, when
//!   bells 41..330 hold their float and 41..74 are past the 256-bell scan.
//! - `burst`: the keeper was down for bells 2..150, posted them all at
//!   bell 150 (so they fall due at bell 438, up to 436 bells after their
//!   own bell) and restarts at bell 420.

mod common;
mod model;

use std::collections::BTreeSet;

use fclient::abi::{size, BELL_SECS};
use fclient::ports::{ChainPort, Cursor};
use fclient::Address;
use keeper_core::journal::Journal;
use keeper_core::Keeper;
use localnet::InProcess;

use common::*;

type K = Keeper<InProcess, Gated>;
/// A set of `(bell, region)`.
type Bells = BTreeSet<(u32, u8)>;

const MASTER: [u8; 32] = [0x46u8; 32];

fn keeper(w: &World, j: &std::path::Path) -> K {
    let mut cfg = keeper_config(w);
    cfg.roles = vec!["beacon".into(), "archive".into()];
    // A burst of 2,400 seeds takes more than the default 2 slots to land;
    // the keeper then switches nonces, both caches land, and it closes only
    // the one it read first, restart or not (D-fix-keeper-float-scan-2, not
    // this test's subject). One cache per anchor here.
    cfg.nonce_switch_slots = 1_000;
    Keeper::new(
        cfg,
        w.ip.clone(),
        w.drand.clone(),
        &MASTER,
        Some(Journal::open(j).unwrap()),
    )
    .unwrap()
}

fn bell(w: &World, genesis: i64) -> u32 {
    ((w.now() - genesis) / BELL_SECS) as u32
}

/// Ticks `k` until `to` (a bell).
async fn run(w: &World, k: &mut K, genesis: i64, to: u32) {
    while w.now() < genesis + to as i64 * BELL_SECS {
        k.tick().await.unwrap();
        w.step();
    }
}

/// `(bell, region)` of the anchors on chain among bells `0..to`, and the
/// live seed caches among them (any nonce).
fn live(w: &World, to: u32) -> (Bells, Bells) {
    let c = w.ip.lock();
    let has = |a: &Address| c.account(a).is_some_and(|x| x.lamports > 0);
    let (mut anchors, mut caches) = (BTreeSet::new(), BTreeSet::new());
    for b in 0..to {
        for r in 0..16u8 {
            if has(&w.addrs.anchor(b, r)) {
                anchors.insert((b, r));
            }
            if (0..=255u8).any(|n| has(&w.addrs.seed_cache(b, r, n))) {
                caches.insert((b, r));
            }
        }
    }
    (anchors, caches)
}

/// Failed transactions of the program in the feed from record `from` on.
async fn failed_since(w: &World, from: u64) -> (u64, Vec<String>) {
    let all = InProcess::from_chain(w.ip.chain.clone(), None);
    let (mut at, mut errs) = (from, vec![]);
    loop {
        let got = all.feed(Cursor(at)).await.unwrap();
        let Some(l) = got.last() else { break };
        at = l.seq;
        errs.extend(got.iter().filter_map(|r| r.err.clone()));
    }
    (at, errs)
}

#[derive(Clone, Copy, PartialEq)]
enum Restart {
    Never,
    AtBell,
    ArchiveInFlight,
    /// verify-pr333: the process dies right after the tick that sent
    /// ArchiveAnchors (still in the mempool): it lands after the new
    /// process read the anchors and planned batches of its own.
    ArchiveInMempool,
}

struct Run {
    /// Live at the restart and due by the end of the run.
    due: BTreeSet<(u32, u8)>,
    anchors_left: BTreeSet<(u32, u8)>,
    caches_left: BTreeSet<(u32, u8)>,
    failed_after_restart: Vec<String>,
    /// Archive and close writes pending when the first process died.
    pending_at_death: usize,
}

/// `down`: bells the first keeper is not running (posted in one burst
/// after). `restart`: the bell of the restart (`Restart::Never`: the control,
/// one process throughout). The float of bells `< due_to` must be back at `end`.
async fn scenario(
    name: &str,
    down: Option<(u32, u32)>,
    restart: u32,
    how: Restart,
    end: u32,
    due_to: u32,
) -> Run {
    let w = world().await;
    let genesis = w.season().genesis_ts;
    let dir = std::env::temp_dir().join(format!("keeper-float-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let j = dir.join("keeper.journal.sqlite");
    let mut k = keeper(&w, &j);
    fund(&w, &k.payers);
    k.start().await.unwrap();
    run(&w, &mut k, genesis, 1).await;
    w.ip.lock().set_scale(75.0); // 30 game s a slot: 20 slots a bell
    if let Some((from, to)) = down {
        run(&w, &mut k, genesis, from).await;
        w.ip.lock().set_scale(2_000.0);
        while bell(&w, genesis) < to {
            w.step();
        }
        w.ip.lock().set_scale(75.0);
    }
    run(&w, &mut k, genesis, restart).await;
    let (anchors, caches) = live(&w, due_to);
    let due: BTreeSet<_> = anchors.union(&caches).copied().collect();
    let (seq, _) = failed_since(&w, 0).await;
    if how == Restart::ArchiveInMempool {
        loop {
            k.tick().await.unwrap();
            if k.engine
                .pending_keys()
                .iter()
                .any(|x| x.starts_with("archive:"))
            {
                break;
            }
            w.step();
        }
    }
    let pending_at_death = k
        .engine
        .pending_keys()
        .iter()
        .filter(|x| x.starts_with("archive:") || x.starts_with("close-seed:"))
        .count();
    if how == Restart::ArchiveInFlight {
        // The process dies with ArchiveAnchors sent and not yet seen landing.
        while !k
            .engine
            .pending_keys()
            .iter()
            .any(|x| x.starts_with("archive:"))
        {
            k.tick().await.unwrap();
            w.step();
        }
    }
    if how != Restart::Never {
        drop(k);
        k = keeper(&w, &j);
        k.start().await.unwrap();
    }
    run(&w, &mut k, genesis, end).await;
    let (anchors_left, caches_left) = live(&w, due_to);
    let (_, failed_after_restart) = failed_since(&w, seq).await;
    println!(
        "{name}: at bell {restart} {} (bell, region) of bells 0..{due_to} held float; at bell {end} \
         {} anchors + {} caches left = {} lamports; failed txs after the restart {}",
        due.len(),
        anchors_left.len(),
        caches_left.len(),
        (anchors_left.len() + caches_left.len()) as u64 * fclient::abi::rent(size::BELL_ANCHOR),
        failed_after_restart.len(),
    );
    if let (Some(a), Some(b)) = (anchors_left.first(), anchors_left.last()) {
        println!("{name}: anchors left from {a:?} to {b:?}");
    }
    let _ = std::fs::remove_dir_all(&dir);
    Run {
        due,
        anchors_left,
        caches_left,
        failed_after_restart,
        pending_at_death,
    }
}

fn all_back(r: &Run) {
    assert!(r.due.len() >= 16 * 16, "the scenario holds float");
    assert!(
        r.anchors_left.is_empty(),
        "{} anchors past their archive delay are never archived",
        r.anchors_left.len()
    );
    assert!(
        r.caches_left.is_empty(),
        "{} seed caches of archived bells are never closed",
        r.caches_left.len()
    );
    assert!(
        r.failed_after_restart.is_empty(),
        "reading back must not plan a write the program refuses: {:?}",
        r.failed_after_restart
    );
}

/// [`Restart::ArchiveInMempool`]: all float back; the new process's
/// batches that overlap the old one are refused `NoAnchor` once each (at
/// most two new batches per old one), then the duty re-reads their anchors.
fn all_back_after_overlap(r: &Run) {
    assert!(r.due.len() >= 16 * 16, "the scenario holds float");
    assert!(
        r.pending_at_death > 0,
        "the first process died with archives pending"
    );
    assert!(
        r.anchors_left.is_empty(),
        "{} anchors left",
        r.anchors_left.len()
    );
    assert!(
        r.caches_left.is_empty(),
        "{} caches left",
        r.caches_left.len()
    );
    assert!(
        r.failed_after_restart
            .iter()
            .all(|e| e.contains("Custom(8)"))
            && r.failed_after_restart.len() <= 2 * r.pending_at_death,
        "{} refused after the restart ({} pending at death): {:?}",
        r.failed_after_restart.len(),
        r.pending_at_death,
        &r.failed_after_restart[..r.failed_after_restart.len().min(3)]
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn steady_restart_gets_the_float_back() {
    all_back(&scenario("steady", None, 330, Restart::AtBell, 375, 80).await);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn steady_without_a_restart_is_the_control() {
    all_back(&scenario("steady-control", None, 330, Restart::Never, 375, 80).await);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn restart_gets_the_float_of_a_late_burst_back() {
    all_back(&scenario("burst", Some((2, 150)), 420, Restart::AtBell, 450, 150).await);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn late_burst_without_a_restart_is_the_control() {
    all_back(
        &scenario(
            "burst-control",
            Some((2, 150)),
            420,
            Restart::Never,
            450,
            150,
        )
        .await,
    );
}

/// The anchors of a batch that lands while the keeper is down are gone, so
/// no scan of anchors finds their caches: the journal names them.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn restart_with_an_archive_in_flight() {
    all_back(
        &scenario(
            "in-flight",
            Some((2, 150)),
            437,
            Restart::ArchiveInFlight,
            450,
            150,
        )
        .await,
    );
}

/// verify-pr333: the batch the dead process sent lands after the new one
/// planned its own, grouped from other first bells (no adoption). Before
/// the NoAnchor re-read: 162 anchors + 1,488 caches left and 1,728 refused
/// ArchiveAnchors (the same bells resent with back-off).
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn restart_with_an_archive_still_in_the_mempool() {
    all_back_after_overlap(
        &scenario(
            "in-mempool",
            Some((3, 140)),
            428,
            Restart::ArchiveInMempool,
            470,
            141,
        )
        .await,
    );
}
