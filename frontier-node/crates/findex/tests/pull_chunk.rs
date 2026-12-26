//! herald-pull-chunk (proposal inbox 2026-11-27 1651 §5 item 3a): a capped
//! `RpcPoll` (`max_batch`) archives a long backlog in chunks — each chunk
//! its own archive batch, with `Source::backlog` = listed − handed back —
//! and an `Enriched` getMultipleAccounts failure mid-backlog hands back at
//! most one chunk (≤ 50), not the whole listed batch. Loopback fake RPC
//! only (127.0.0.1:0): 0 devnet calls.

#[path = "support/chunk_rpc.rs"]
mod chunk_rpc;

use std::path::PathBuf;

use chunk_rpc::{recipient, written, Chain};
use findex::{Enriched, Findex, RpcPoll, Source};

const TOTAL: u64 = 1_587;
const N: usize = 50;

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!(
        "findex-chunk-{name}-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let _ = std::fs::remove_dir_all(&d);
    d
}

fn source(url: &str) -> Enriched<RpcPoll> {
    Enriched::new(
        RpcPoll::new(url.to_string(), recipient()).with_max_batch(N),
        url.to_string(),
        fclient::addr::system_program(),
    )
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_1587_tx_backlog_is_archived_in_chunks_of_50() {
    let chain = Chain::with_transfers(TOTAL, 1_000);
    let url = chunk_rpc::start(chain.clone()).await;
    let d = tmp("chunks");
    let mut fx = Findex::open(&d, fclient::addr::system_program(), None, 1 << 22).unwrap();
    let mut src = source(&url);
    fx.resume(&mut src);
    assert_eq!(src.backlog(), None, "unknown before the first pull");

    let mut chunks = 0u64;
    let mut archived = 0u64;
    let mut last_slot = 0u64;
    loop {
        let got = fx.ingest(&mut src).await.unwrap();
        if got.is_empty() {
            break;
        }
        chunks += 1;
        assert!(got.len() <= N, "chunk {chunks}: {} > {N}", got.len());
        archived += got.len() as u64;
        // Each chunk is its own archive batch: the archive (and the cursor
        // stored with it) advance chunk by chunk.
        fx.commit().unwrap();
        assert_eq!(fx.archive.last_seq(), archived);
        assert_eq!(src.backlog(), Some(TOTAL - archived), "listed − archived");
        assert!(got.iter().all(|r| r.post.len() == 1), "enriched");
        let s = got.last().unwrap().slot;
        assert!(s > last_slot, "oldest first, chunk after chunk");
        last_slot = s;
    }
    assert!(chunks >= 32, "1,587 / 50 → ≥ 32 chunks, got {chunks}");
    assert_eq!(archived, TOTAL);
    assert_eq!(fx.archive.verify(), Ok(TOTAL));
    assert_eq!(src.backlog(), Some(0), "caught up");
    assert_eq!(
        chain.count("getTransaction"),
        TOTAL,
        "each transaction fetched once"
    );
    // (they all write the one account, and it is read once for a chunk)
    assert_eq!(chain.count("getMultipleAccounts"), chunks);
    let _ = std::fs::remove_dir_all(&d);
}

/// keeper-marches: the accounts that the transactions of a pull wrote are read
/// together, as many as one call can name. Those of one transaction are never
/// split over two calls, and no call reads before its last transaction.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_accounts_of_a_pull_are_read_together() {
    // (they share one account and write 7 of their own: 14 name 99)
    let chain = Chain::with_writes(40, 1_000, 7);
    let url = chunk_rpc::start(chain.clone()).await;
    let got = source(&url).pull().await.unwrap();
    assert_eq!(got.len(), 40);
    let asked = chain.asked.lock().unwrap().clone();
    let sizes: Vec<usize> = asked.iter().map(|(keys, _)| keys.len()).collect();
    assert_eq!(sizes, [99, 99, 85], "14, 14 and 12 transactions");
    for (i, r) in (0..).zip(&got) {
        let mut wrote = vec![recipient()];
        wrote.extend((0..7).map(|j| written(i, j)));
        let mut post: Vec<_> = r.post.iter().map(|(k, a)| (*k, a.is_some())).collect();
        post.sort();
        wrote.sort();
        let want: Vec<_> = wrote.iter().map(|k| (*k, true)).collect();
        assert_eq!(post, want, "transaction {i}");
        let own = written(i, 0).to_string();
        let calls: Vec<_> = asked.iter().filter(|a| a.0.contains(&own)).collect();
        let [(keys, from)] = calls[..] else {
            panic!("transaction {i}: {} calls", calls.len());
        };
        assert!(wrote.iter().all(|k| keys.contains(&k.to_string())), "{i}");
        assert!(*from >= r.slot, "transaction {i}: read from slot {from}");
    }
    assert_eq!(asked[2].1, 1_039, "the last one's slot");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_mid_backlog_account_read_failure_loses_at_most_one_chunk() {
    let chain = Chain::with_transfers(TOTAL, 1_000);
    // The 3rd chunk's account read fails.
    chain
        .fail_accounts_call
        .store(3, std::sync::atomic::Ordering::SeqCst);
    let url = chunk_rpc::start(chain.clone()).await;
    let d = tmp("fail");
    let mut fx = Findex::open(&d, fclient::addr::system_program(), None, 1 << 22).unwrap();
    let mut src = source(&url);
    fx.resume(&mut src);

    for _ in 0..2 {
        assert_eq!(fx.ingest(&mut src).await.unwrap().len(), N);
    }
    let e = fx.ingest(&mut src).await;
    assert!(e.is_err(), "the third chunk fails on its account read");
    fx.commit().unwrap();
    assert_eq!(
        fx.archive.last_seq(),
        2 * N as u64,
        "the first two chunks stay archived"
    );
    assert_eq!(
        src.backlog(),
        Some(TOTAL - 2 * N as u64),
        "the failed chunk went back to the backlog"
    );
    let fetched_before_retry = chain.count("getTransaction");
    assert_eq!(fetched_before_retry, 3 * N as u64);

    loop {
        if fx.ingest(&mut src).await.unwrap().is_empty() {
            break;
        }
    }
    fx.commit().unwrap();
    assert_eq!(
        fx.archive.verify(),
        Ok(TOTAL),
        "nothing lost, nothing doubled"
    );
    let refetched = chain.count("getTransaction") - TOTAL;
    assert!(
        refetched <= N as u64,
        "the failure re-fetched {refetched} > {N}"
    );
    assert_eq!(refetched, N as u64, "exactly the failed chunk");
    let _ = std::fs::remove_dir_all(&d);
}

/// Without a cap (the default, as the keeper and verifier use it) one pull
/// still takes the whole listed batch.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn without_a_cap_one_pull_takes_everything() {
    let chain = Chain::with_transfers(120, 10);
    let url = chunk_rpc::start(chain.clone()).await;
    let mut poll = RpcPoll::new(url, recipient());
    let got = poll.pull().await.unwrap();
    assert_eq!(got.len(), 120);
    assert_eq!(poll.backlog(), Some(0));
    assert_eq!(RpcPoll::coverage(&poll)["heldBack"], 0);
}

/// keeper-marches: a batch handed back in pieces is listed once. What a
/// caller has not asked for is still behind, what lands meanwhile comes with
/// the next pull, and after an error or a restored cursor the batch is over.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_batch_in_pieces_is_listed_once() {
    let chain = Chain::with_transfers(130, 10);
    let late: Vec<(String, u64)> = chain.sigs.lock().unwrap().split_off(120);
    let url = chunk_rpc::start(chain.clone()).await;
    let mut poll = RpcPoll::new(url, recipient()).with_max_batch(60);
    poll.piece = 25;
    let mut slots: Vec<u64> = vec![];
    let mut take = |got: Vec<fclient::ports::TxRecord>| {
        slots.extend(got.iter().map(|r| r.slot));
        got.len()
    };
    let lists = |c: &Chain| c.count("getSignaturesForAddress");

    assert_eq!(take(poll.pull().await.unwrap()), 25);
    let listed = lists(&chain);
    assert_eq!((poll.held_back(), poll.backlog()), (95, Some(95)));
    chain.sigs.lock().unwrap().extend(late);
    for (piece, behind) in [(25, 70), (10, 60), (0, 60), (0, 60)] {
        assert_eq!(take(poll.pull_rest().await.unwrap()), piece);
        assert_eq!(
            (poll.held_back(), poll.backlog()),
            (behind, Some(behind as u64))
        );
    }
    assert_eq!(lists(&chain), listed, "one listing for the batch");

    // The next batch. A restored cursor ends it: its rest belongs to another
    // place in the history.
    let before = poll.cursor();
    assert_eq!(poll.pull().await.unwrap().len(), 25);
    assert!(lists(&chain) > listed);
    assert_eq!(poll.held_back(), 45, "with those that landed since");
    poll.restore(&before);
    assert!(poll.pull_rest().await.unwrap().is_empty());

    // An error too, and what it leaves is not lost sight of.
    assert_eq!(take(poll.pull().await.unwrap()), 25);
    let next = chain.count("getTransaction") + 1;
    chain
        .fail_tx_call
        .store(next, std::sync::atomic::Ordering::SeqCst);
    assert!(poll.pull_rest().await.is_err());
    assert_eq!(poll.held_back(), 45);
    assert!(poll.pull_rest().await.unwrap().is_empty());
    assert_eq!(poll.held_back(), 45);

    // To the end: every transaction once, in order.
    loop {
        let mut got = take(poll.pull().await.unwrap());
        while got > 0 {
            got = take(poll.pull_rest().await.unwrap());
        }
        if poll.held_back() == 0 {
            break;
        }
    }
    assert_eq!(slots, (10..140).collect::<Vec<u64>>());
}

/// keeper-marches: a check lists what is new, sees whether the history goes on
/// from the last signature, and neither fetches a transaction nor moves the
/// cursor.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_check_fetches_nothing() {
    let chain = Chain::with_transfers(30, 10);
    let mut late: Vec<(String, u64)> = chain.sigs.lock().unwrap().split_off(20);
    let url = chunk_rpc::start(chain.clone()).await;
    let mut poll = RpcPoll::new(url, recipient());
    assert_eq!(poll.pull().await.unwrap().len(), 20);
    let fetched = |c: &Chain| c.count("getTransaction");
    let before = (fetched(&chain), poll.cursor());
    assert_eq!(poll.check().await.unwrap(), 0);
    let last = late.split_off(5);
    chain.sigs.lock().unwrap().extend(late);
    for _ in 0..2 {
        assert_eq!(poll.check().await.unwrap(), 5);
        assert_eq!((poll.held_back(), poll.backlog()), (5, Some(5)));
    }
    assert_eq!((fetched(&chain), poll.cursor()), before);
    assert_eq!(poll.pull().await.unwrap().len(), 5);

    // The node no longer has the last one: a gap, as for a pull.
    {
        let mut sigs = chain.sigs.lock().unwrap();
        sigs.pop();
        sigs.extend(last);
    }
    let gap = poll.check().await.unwrap_err().to_string();
    assert!(gap.contains("history gap"), "{gap}");
}

/// verify-pr288: the chunked archive holds exactly the records (`TxRecord`
/// ==, seq and post-states included) of one unchunked run, also when
/// account reads fail on a chunk's first or last read or mid-chunk: no
/// transaction lost or doubled across a chunk boundary. (Each transaction
/// writes seven accounts of its own: a chunk of 50 takes four reads.)
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn chunked_archive_equals_the_unchunked_one() {
    async fn run(cap: usize, fails: &[u64], name: &str) -> (Vec<fclient::ports::TxRecord>, usize) {
        let chain = Chain::with_writes(TOTAL, 1_000, 7);
        let url = chunk_rpc::start(chain.clone()).await;
        let d = tmp(name);
        let mut fx = Findex::open(&d, fclient::addr::system_program(), None, 1 << 22).unwrap();
        let mut src = Enriched::new(
            RpcPoll::new(url.clone(), recipient()).with_max_batch(cap),
            url.clone(),
            fclient::addr::system_program(),
        );
        fx.resume(&mut src);
        let mut fails = fails.iter();
        let arm = |f: Option<&u64>| {
            chain
                .fail_accounts_call
                .store(f.copied().unwrap_or(0), std::sync::atomic::Ordering::SeqCst)
        };
        arm(fails.next());
        let mut errs = 0usize;
        loop {
            match fx.ingest(&mut src).await {
                Ok(got) if got.is_empty() => break,
                Ok(got) => assert!(got.len() <= cap),
                Err(_) => {
                    errs += 1;
                    arm(fails.next());
                }
            }
            fx.commit().unwrap();
        }
        assert_eq!(fx.archive.verify(), Ok(TOTAL), "{name}");
        let mut recs = vec![];
        fx.archive
            .for_each_after(0, |r| {
                recs.push(r);
                Ok(())
            })
            .unwrap();
        let _ = std::fs::remove_dir_all(&d);
        (recs, errs)
    }
    let (whole, _) = run(usize::MAX, &[], "whole").await;
    assert_eq!(whole.len() as u64, TOTAL);
    // Calls 9 / 12: the 3rd chunk's first / last account read; then the
    // retried chunk's 3rd (call 12 = 9 + 3); cap 37 (three reads): chunk 2's
    // first.
    for (cap, fails, name) in [
        (N, vec![9, 12], "n50"),
        (N, vec![12], "n50-last"),
        (37, vec![4], "n37"),
    ] {
        let (recs, errs) = run(cap, &fails, name).await;
        assert_eq!(errs, fails.len(), "{name}: every armed failure hit");
        assert!(
            recs == whole,
            "{name}: archive differs from the unchunked run"
        );
    }
}
