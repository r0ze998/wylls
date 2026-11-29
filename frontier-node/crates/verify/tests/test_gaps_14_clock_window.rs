//! test-gaps-14 (#326 fix-verify-clock, verify-pr326 §2): the Clock window
//! `blockTime − k`, 0 ≤ k ≤ `genesis::CLOCK_LAG_MAX` (2), on cases the
//! committed tests did not have. verify-pr326 built them by hand and did not
//! commit them; the live world-3 watch now judges with this rule.
//!
//! - On world 3's own record (`world3-cut-1285-clock.json.gz`, test-gaps-12):
//!   tx#1284, a real devnet transaction on a bell boundary whose highest
//!   reproducing Clock is its blockTime − 1, served one second later is
//!   accepted at (served) − 2 (tx#13720's lag) and two seconds later is a VG
//!   FAIL at it ((served) − 3).
//!   (tx#13720 itself cannot be re-executed from a committed file: VG replays
//!   from the program's creation, and the cut up to it is the 8.6 MB
//!   snapshot. Its chain record, `world3-tx13720-clock.json`, is pinned by
//!   `verifier_clock_fix.rs`.)
//! - Two Clocks one slot cannot share, with a lag of 2 in it: (2, 1) and
//!   (2, 0). `verifier_clock_fix::one_clock_per_slot` has only (1, 0).
//! - A two-transaction slot at lag 1 and 2 passes, at 3 FAILs (the whole slot
//!   moved, not a lone transaction).
//! - One slot at lag 3 among slots at lag 1 and 2 FAILs (the window is per
//!   slot, not one lag for the archive).
//!
//! Key-free: recorded transactions, the committed `.so` files, no RPC,
//! nothing signed.
#![cfg(feature = "playable-lane")]

mod common;

use verify_core::genesis::CLOCK_LAG_MAX;
use verify_core::input::Input;
use verify_core::{Report, Verdict};

const FIXTURE: &str = "playable-lane-genesis.json.gz";
const SO_GZ: &str = "devnet-playable-da3dc1aa.so.gz";
const CUT: &str = "world3-cut-1285-clock.json.gz";
const CUT_SO_GZ: &str = "devnet-playable-245ce1ab.so.gz";

fn with_so(mut inp: Input, so: &str) -> Input {
    let p = verify_core::reexec::Program::load(&common::fixtures_dir().join(so))
        .expect("the committed .so");
    inp.program_so = Some(std::sync::Arc::new(p.so.as_ref().clone()));
    inp
}

/// The honest playable-lane recording served as a public RPC does.
fn rpc_shaped() -> Input {
    let mut inp = common::fixture(FIXTURE);
    for t in inp.txs.iter_mut() {
        t.post.clear();
    }
    with_so(inp, SO_GZ)
}

fn show(r: &Report) -> Vec<String> {
    r.findings
        .iter()
        .map(|f| {
            format!(
                "{:?} {} {} {} {}",
                f.severity,
                f.check,
                f.code,
                f.entity,
                f.detail.chars().take(200).collect::<String>()
            )
        })
        .collect()
}

fn vg_fails(d: &verify_core::genesis::Derived) -> Vec<String> {
    d.findings
        .iter()
        .filter(|f| f.fail())
        .map(|f| format!("{} {}", f.entity, f.code))
        .collect()
}

/// Clock-sensitive transactions: with every blockTime + 1, VG dates them
/// back to the recorded Clock.
fn clock_sensitive(honest: &Input) -> Vec<usize> {
    let mut s = honest.clone();
    for t in s.txs.iter_mut() {
        t.block_time += 1;
    }
    let d = verify_core::genesis::derive(&s).input.expect("VG ran");
    (0..honest.txs.len())
        .filter(|&i| d.txs[i].block_time == honest.txs[i].block_time)
        .collect()
}

fn lone(inp: &Input, i: usize) -> bool {
    inp.txs.iter().filter(|u| u.slot == inp.txs[i].slot).count() == 1
}

#[test]
fn world3_tx1284_at_a_bell_boundary_two_seconds_behind_is_accepted_three_is_not() {
    // tx#1284 (slot 526422138, blockTime 1795675260 = a bell's first second)
    // reproduces only at a Clock of the bell before: its highest is
    // blockTime − 1. Served with blockTime one second later than recorded,
    // the only candidate left that reproduces it is (served) − 2: accepted,
    // dated there. Two seconds later, (served) − 3: no candidate, VG FAIL at
    // tx#1284. The window is exactly 0..=2 on a real devnet transaction.
    assert_eq!(CLOCK_LAG_MAX, 2);
    const A: usize = 1284;
    let honest = with_so(common::fixture(CUT), CUT_SO_GZ);
    assert!(lone(&honest, A) && honest.txs[A].err.is_none());
    let bt = honest.txs[A].block_time;
    assert_eq!((honest.txs[A].slot, bt), (526422138, 1795675260));
    let at = |d: i64| {
        let mut inp = honest.clone();
        inp.txs[A].block_time = bt + d;
        inp
    };
    let dated = |inp: &Input| {
        let d = verify_core::genesis::derive(inp);
        let fails = vg_fails(&d);
        (fails, d.input.expect("VG ran").txs[A].block_time)
    };
    // as recorded: dated blockTime − 1 (the nearest of {− 1, − 2})
    let (fails, t) = dated(&at(0));
    assert!(fails.is_empty(), "{fails:?}");
    assert_eq!(t, bt - 1);
    // served one second later: only (served) − 2 reproduces it
    let (fails, t) = dated(&at(1));
    assert!(fails.is_empty(), "lag 2 is inside the window: {fails:?}");
    assert_eq!(t, bt - 1, "dated at (served) − 2");
    let r = verify_core::verify(&at(1));
    let w: Vec<&str> = r
        .findings
        .iter()
        .filter(|f| f.code == "ClockFromEffects")
        .map(|f| f.detail.as_str())
        .collect();
    assert!(
        w.iter()
            .any(|w| w.contains("blockTime − 2 (1 in 1 slot(s))")),
        "the WARN counts the slot two seconds behind: {w:?}"
    );
    // served two seconds later: (served) − 3 is outside the window
    let (fails, _) = dated(&at(2));
    assert!(
        fails.iter().any(|f| f == &format!("tx#{A} ReExecMismatch")),
        "lag 3 is outside the window: {fails:?}"
    );
}

/// Consecutive successful Clock-sensitive transactions a < b, each alone in
/// its slot, with T(b) − T(a) = gap.
fn pairs(honest: &Input, gap: i64) -> Vec<(usize, usize)> {
    let s = clock_sensitive(honest);
    s.windows(2)
        .filter(|w| {
            w[1] == w[0] + 1
                && honest.txs[w[1]].block_time - honest.txs[w[0]].block_time == gap
                && honest.txs[w[0]].err.is_none()
                && honest.txs[w[1]].err.is_none()
                && lone(honest, w[0])
                && lone(honest, w[1])
        })
        .map(|w| (w[0], w[1]))
        .collect()
}

#[test]
fn two_clocks_one_slot_cannot_share_fail_with_a_lag_of_two_in_it() {
    let honest = rpc_shaped();
    let mut tried = vec![];
    // a's lag = gap + lag_b, b's = lag_b: both inside 0..=2, never equal
    for (gap, lag_b) in [(1, 1), (2, 0)] {
        let Some(&(a, b)) = pairs(&honest, gap).first() else {
            continue;
        };
        // controls: each alone at its own lag passes
        for (i, lag) in [(a, gap + lag_b), (b, lag_b)] {
            let mut c = honest.clone();
            c.txs[i].block_time += lag;
            let r = verify_core::verify(&c);
            assert_eq!(
                r.verdict,
                Verdict::Pass,
                "control tx#{i} lag {lag}: {:#?}",
                show(&r)
            );
        }
        let mut m = honest.clone();
        let t = honest.txs[b].block_time + lag_b;
        m.txs[a].slot = m.txs[b].slot;
        m.txs[a].block_time = t;
        m.txs[b].block_time = t;
        let r = verify_core::verify(&m);
        assert_eq!(
            r.verdict,
            Verdict::Fail,
            "lags ({}, {lag_b}) tx#{a}+tx#{b}: {:#?}",
            gap + lag_b,
            show(&r)
        );
        assert!(
            r.findings.iter().any(|f| f.fail() && f.check == "VG"),
            "VG itself refuses it: {:#?}",
            show(&r)
        );
        let d = verify_core::genesis::derive(&m).input.expect("VG ran");
        assert_eq!(
            d.txs[a].block_time, d.txs[b].block_time,
            "one Clock per slot"
        );
        tried.push((gap + lag_b, lag_b));
    }
    assert!(
        !tried.is_empty(),
        "the fixture has a pair for (2, 1) or (2, 0): {tried:?}"
    );
}

#[test]
fn a_two_transaction_slot_one_or_two_behind_passes_three_fails() {
    let honest = rpc_shaped();
    let s = clock_sensitive(&honest);
    // a Clock-sensitive transaction and the Clock-insensitive one after it,
    // put in one slot: honest at lag 0
    let i = *s
        .iter()
        .find(|&&i| {
            i + 1 < honest.txs.len() && !s.contains(&(i + 1)) && honest.txs[i + 1].err.is_none()
        })
        .expect("a Clock-sensitive transaction followed by an insensitive one");
    let mut two = honest.clone();
    let slot = two.txs[i].slot;
    two.txs[i + 1].slot = slot;
    two.txs[i + 1].block_time = two.txs[i].block_time;
    assert_eq!(two.txs.iter().filter(|t| t.slot == slot).count(), 2);
    for (lag, want) in [
        (0, Verdict::Pass),
        (1, Verdict::Pass),
        (2, Verdict::Pass),
        (3, Verdict::Fail),
    ] {
        let mut inp = two.clone();
        for t in inp.txs.iter_mut().filter(|t| t.slot == slot) {
            t.block_time += lag;
        }
        let r = verify_core::verify(&inp);
        assert_eq!(
            r.verdict,
            want,
            "slot {slot} (tx#{i}, tx#{}) lag {lag}: {:#?}",
            i + 1,
            show(&r)
        );
    }
}

#[test]
fn one_slot_three_behind_among_slots_one_and_two_behind_fails() {
    let honest = rpc_shaped();
    let s = clock_sensitive(&honest);
    let target = honest.txs[*s.last().unwrap()].slot;
    let mut slots: Vec<u64> = honest.txs.iter().map(|t| t.slot).collect();
    slots.dedup();
    let lag_of = |slot: u64, three: bool| {
        let n = slots.iter().position(|x| *x == slot).unwrap();
        if three && slot == target {
            3
        } else if n % 2 == 0 {
            1
        } else {
            2
        }
    };
    for (three, want) in [(false, Verdict::Pass), (true, Verdict::Fail)] {
        let mut inp = honest.clone();
        for t in inp.txs.iter_mut() {
            t.block_time += lag_of(t.slot, three);
        }
        let r = verify_core::verify(&inp);
        assert_eq!(
            r.verdict,
            want,
            "slot {target} at lag 3: {three}: {:#?}",
            show(&r)
        );
    }
}
