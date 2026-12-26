//! 複数実行者が同時に同じ処理を拾う場合 (MOCK world, real SQLite store
//! shared by several connections and threads).

mod common;

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use common::*;
use runexec::executor::{CrashPlan, Halt};
use runexec::model::*;
use runexec::ports::Chain;
use runexec::sim::{SendFault, Sim, SimWorld};
use runexec::store::{Step, Store};

/// Two executors tick at the same slot: one holds the lease, the other
/// does nothing with that run.
#[test]
fn second_executor_cannot_claim_a_held_lease() {
    let mut h = H::new("claim");
    h.accept(&spec("r1", &h.scene));
    let mut b = executor(&h.db, &h.sim, "exec-b");
    let ra = h.ex.tick().unwrap();
    let rb = b.tick().unwrap();
    assert_eq!(ra.stepped, 1);
    assert_eq!(rb.stepped, 0, "B stepped a run A holds");
    // A stops; after the lease runs out B takes over and finishes.
    h.sim.with(|w| w.advance(20));
    for _ in 0..80 {
        if h.run("r1").state.terminal() {
            break;
        }
        b.tick().unwrap();
        h.sim.with(|w| w.advance(1));
    }
    assert_eq!(h.run("r1").state, RunState::Fulfilled);
    let hist = h.ex.store.history("r1").unwrap();
    assert!(hist.iter().any(|t| t.2 == "exec-a") && hist.iter().any(|t| t.2 == "exec-b"));
    h.audit();
}

/// A zombie: A journals its facility attempt and stalls before sending;
/// its lease runs out; B takes over (re-broadcasting the same bytes) and
/// moves on. Then A wakes, sends its bytes and tries to write: the send is
/// a no-op (same signature) and the write is fenced.
#[test]
fn zombie_executor_is_fenced() {
    let mut h = H::new("zombie");
    h.accept(&spec("r1", &h.scene));
    h.ex.crash = Some(CrashPlan::at("facility.before_send", 1));
    h.ex.tick().unwrap(); // Reserved
    assert_eq!(
        h.ex.tick().err(),
        Some(Halt::Crashed("facility.before_send"))
    );
    let a_snapshot = h.run("r1");
    let journalled = h.ex.store.attempts("r1", Step::Facility).unwrap();
    assert_eq!(journalled.len(), 1);
    assert_eq!(journalled[0].status, "intent");
    h.sim.with(|w| w.advance(9)); // lease (8) runs out, attempt still valid
    let mut b = executor(&h.db, &h.sim, "exec-b");
    for _ in 0..80 {
        if h.run("r1").state.terminal() {
            break;
        }
        b.tick().unwrap();
        h.sim.with(|w| w.advance(1));
    }
    // A wakes up late.
    let _ = h.sim.send(&journalled[0].prepared);
    let now = h.sim.with(|w| w.slot);
    let mut rep = Default::default();
    h.ex.crash = None;
    assert!(
        !h.ex.step(&a_snapshot, now, &mut rep).unwrap(),
        "zombie write accepted"
    );
    assert_eq!(h.run("r1").state, RunState::Fulfilled);
    h.sim.with(|w| assert_eq!(w.effects("fac:r1"), 1));
    h.audit();
    check_store(&h.ex.store);
}

/// Two processes misconfigured with the same executor id: the second
/// takes the lapsed lease (same name, new epoch); the first one's write
/// from its old snapshot is refused even though no version moved.
#[test]
fn same_executor_id_twice_is_fenced_by_epoch() {
    let mut h = H::new("same-id");
    h.accept(&spec("r1", &h.scene));
    h.ex.tick().unwrap(); // A: Reserved
    let a_snapshot = h.run("r1");
    h.sim.with(|w| w.advance(20)); // A's lease lapses
    let b = executor(&h.db, &h.sim, "exec-a");
    let now = h.sim.with(|w| w.slot);
    assert!(b.store.claim("r1", "exec-a", now, 8).unwrap());
    let after = h.run("r1");
    assert_eq!(after.version, a_snapshot.version, "no write yet");
    assert_eq!(after.lease_epoch, a_snapshot.lease_epoch + 1);
    let sends = h.sim.with(|w| w.ledger.sends_received);
    assert!(!h
        .ex
        .step(&a_snapshot, now, &mut Default::default())
        .unwrap());
    assert_eq!(h.sim.with(|w| w.ledger.sends_received), sends);
}

struct Lcg(u64);
impl Lcg {
    fn next(&mut self) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        self.0 >> 33
    }
}

/// One world, `runs` runs, `n` executor threads with their own store
/// connections, lossy sends, a feed that duplicates and reverses, and
/// (optionally) a canceller. Returns the db path and the sim.
///
/// The threads run by the machine's scheduler, the chain's clock is this
/// function's. The clock waits for the threads: by wall time alone the slots
/// ran ahead of them on a busy machine (they queue for the store's write
/// lock), and the runs then stopped as they should or were over too soon for
/// the test. CI saw all three: attempts that expired before they were sent
/// (AttemptsExhausted), a run at its deadline that had only waited its turn
/// (Expired), and every later cancel after its run was done ("the race was
/// not exercised", cancelled 0).
fn stress(
    name: &str,
    runs: usize,
    n: usize,
    cancel: bool,
    seed: u64,
) -> (std::path::PathBuf, Sim, Vec<String>, Option<String>) {
    let mut w = SimWorld::new();
    let s = scene(&mut w);
    w.grant(OWNER, s.facility, 1_000, 1_000_000);
    w.faults.feed_duplicates = true;
    w.faults.feed_reversed = true;
    // The clock here runs ~2,000 slots a second against loaded threads; a
    // validity of 60 slots keeps Solana's ratio of validity (151 slots) to
    // tick cadence (≈ 1 slot) roughly. With 10 a stalled thread lets every
    // attempt expire and the run correctly stops at its attempt budget.
    w.validity = 60;
    let mut rng = Lcg(seed);
    for _ in 0..runs * 2 {
        w.faults.send.push_back(match rng.next() % 6 {
            0 => SendFault::LoseResponse,
            1 => SendFault::Timeout,
            2 => SendFault::LandLater(1 + rng.next() % 4),
            _ => SendFault::LandLater(0),
        });
    }
    // More attempts than sends that never land: which run draws which fault is
    // up to the scheduler, and one run could draw three of them.
    let lost = |f: &&SendFault| **f == SendFault::Timeout;
    let max_attempts = 1 + w.faults.send.iter().filter(lost).count() as u32;
    let mut ids = vec![];
    let mut specs = vec![];
    for i in 0..runs {
        let stock = holding(10 + i as i16, 0, 1);
        w.add_place(stock, OWNER, r(1, 5), None);
        let mut sp = spec(&format!("s{i:02}"), &s);
        sp.stock = stock;
        sp.deadline_slot = 2_000;
        sp.budget.max_attempts = max_attempts;
        ids.push(sp.run_id.clone());
        specs.push(sp);
    }
    let sim = Sim::new(w);
    let db = db_path(name);
    {
        let ex = executor(&db, &sim, "setup");
        for sp in &specs {
            ex.accept(sp).unwrap();
        }
    }
    let stop = Arc::new(AtomicBool::new(false));
    // With cancels, the executors start only after the first cancel has been
    // requested: the race this stress is for (a cancel arriving while its run
    // is in flight) then always happens. Without the gate, a canceller
    // scheduled late on a loaded machine found every run already finished
    // ("the race was not exercised", cancelled 0). The later cancels come at
    // their own slots and still race the running executors. The clock waits at
    // the same gate.
    let go = Arc::new(AtomicBool::new(!cancel));
    // Which runs are cancelled, and at which slot: the first at the gate, each
    // other one up to 7 slots after the one before.
    let mut picks: Vec<(String, u64)> = vec![];
    if cancel {
        let mut rng = Lcg(seed ^ 0xC0FFEE);
        for id in &ids {
            if rng.next() % 2 == 0 {
                let wait = rng.next() % 8;
                let at = picks.last().map_or(0, |last| last.1 + wait);
                picks.push((id.clone(), at));
            }
        }
    }
    // What the clock and the threads tell each other: the slots that passed,
    // the cancels requested, and the slot at which each executor last looked
    // at the clock (the start of its latest tick).
    let passed = Arc::new(AtomicU64::new(0));
    let asked = Arc::new(AtomicU64::new(0));
    let looked: Arc<Vec<AtomicU64>> = Arc::new((0..n).map(|_| AtomicU64::new(0)).collect());
    let mut threads = vec![];
    for k in 0..n {
        let (db, sim, stop, go) = (db.clone(), sim.clone(), stop.clone(), go.clone());
        let (passed, looked) = (passed.clone(), looked.clone());
        threads.push(thread::spawn(move || {
            while !go.load(Ordering::SeqCst) && !stop.load(Ordering::SeqCst) {
                thread::sleep(Duration::from_millis(1));
            }
            let mut ex = executor(&db, &sim, &format!("exec-{k}"));
            ex.params.lease = 3;
            // Few runs per tick, so the work spreads over the executors.
            ex.params.max_runs_per_tick = 2;
            let mut rng = Lcg(seed ^ (k as u64 + 1));
            let mut ticks = 0u64;
            while !stop.load(Ordering::SeqCst) {
                looked[k].store(passed.load(Ordering::SeqCst), Ordering::SeqCst);
                ex.tick().expect("tick");
                ticks += 1;
                // Stall now and then, long enough for a lease to lapse.
                if rng.next() % 10 == 0 {
                    thread::sleep(Duration::from_millis(3));
                }
            }
            ticks
        }));
    }
    let canceller = cancel.then(|| {
        let (db, picks, stop, go) = (db.clone(), picks.clone(), stop.clone(), go.clone());
        let (passed, asked) = (passed.clone(), asked.clone());
        thread::spawn(move || {
            // Opens the gate however this thread ends (a panic included), so the
            // executors and the clock never wait on a canceller that died: the
            // panic then fails the test at join() instead of hanging it.
            struct OpenOnDrop(Arc<AtomicBool>);
            impl Drop for OpenOnDrop {
                fn drop(&mut self) {
                    self.0.store(true, Ordering::SeqCst);
                }
            }
            let _open = OpenOnDrop(go.clone());
            let store = Store::open(&db).unwrap();
            for (i, (id, at)) in picks.iter().enumerate() {
                while passed.load(Ordering::SeqCst) < *at && !stop.load(Ordering::SeqCst) {
                    thread::sleep(Duration::from_micros(50));
                }
                if stop.load(Ordering::SeqCst) {
                    break;
                }
                let found = store.request_cancel(id).unwrap();
                asked.fetch_add(1, Ordering::SeqCst);
                if i == 0 {
                    assert!(
                        found.is_some_and(|s| !s.terminal()),
                        "{id}: the first cancel finds its run in flight ({found:?})"
                    );
                    go.store(true, Ordering::SeqCst);
                }
            }
            // The run cancelled before the gate opened: not a race.
            picks.first().map(|(id, _)| id.clone())
        })
    });
    // The clock (held at the gate too: the slots the runs live by do not pass
    // before any executor may work).
    let store = Store::open(&db).unwrap();
    while !go.load(Ordering::SeqCst) {
        thread::sleep(Duration::from_millis(1));
    }
    // A slot passes when no executor is 10 slots behind (three leases, so one
    // that stalls still loses its lease; a sixth of an attempt's validity, so
    // what it signed can still land) and every cancel due by now was asked for
    // (the executors go on meanwhile). A thread that died is not waited for:
    // its join() below tells why it died.
    let may_pass = |slot: u64| {
        let due = picks.iter().filter(|p| p.1 <= slot).count() as u64;
        let near = |l: &AtomicU64| slot < l.load(Ordering::SeqCst) + 10;
        let over = canceller.as_ref().is_none_or(|c| c.is_finished());
        looked.iter().all(near) && (over || asked.load(Ordering::SeqCst) >= due)
    };
    for slot in 0..4_000 {
        thread::sleep(Duration::from_micros(500));
        while !may_pass(slot) && !threads.iter().any(|t| t.is_finished()) {
            thread::sleep(Duration::from_micros(100));
        }
        sim.with(|w| w.advance(1));
        passed.store(slot + 1, Ordering::SeqCst);
        let open = ids
            .iter()
            .filter(|id| {
                let r = store.load(id).unwrap().unwrap();
                !r.state.terminal() && r.held.is_none()
            })
            .count();
        if open == 0 {
            break;
        }
    }
    stop.store(true, Ordering::SeqCst);
    let ticks: Vec<u64> = threads
        .into_iter()
        .map(|t| t.join().expect("executor thread"))
        .collect();
    let gated = canceller.and_then(|c| c.join().unwrap());
    assert!(ticks.iter().all(|&t| t > 0));
    (db, sim, ids, gated)
}

#[test]
fn many_executors_many_runs() {
    let (db, sim, ids, _) = stress("stress", 16, 4, false, 7);
    let store = Store::open(&db).unwrap();
    let mut executors = std::collections::BTreeSet::new();
    for id in &ids {
        let row = store.load(id).unwrap().unwrap();
        assert_eq!(
            row.state,
            RunState::Fulfilled,
            "{id}: {:?} held {:?}",
            row.detail.reason,
            row.held
        );
        for t in store.history(id).unwrap() {
            executors.insert(t.2);
        }
        sim.with(|w| assert_eq!(w.effects(&format!("fac:{id}")), 1));
    }
    // How the work spread is up to the scheduler (≈ 1 run in 40 one thread
    // wins every claim); the hand-over itself is asserted deterministically
    // by `second_executor_cannot_claim_a_held_lease` and
    // `zombie_executor_is_fenced`. Reported, not asserted.
    eprintln!("executors that wrote transitions: {executors:?}");
    sim.with(|w| {
        w.audit().unwrap();
        assert_eq!(w.stores(&vault(1, 0, 5)), r(6, 3 * ids.len() as u64));
    });
    check_store(&store);
}

#[test]
fn cancels_race_executors() {
    // `cancelled` counts only cancels that raced running executors: the run
    // cancelled before the gate opened (stress's first cancel) is counted
    // apart, so the race this test asserts is not satisfied by construction.
    let (mut cancelled, mut fulfilled, mut cancelled_after_facility, mut cancelled_at_gate) =
        (0, 0, 0, 0);
    for seed in [3, 11, 29] {
        let (db, sim, ids, gated) = stress("cancel-stress", 12, 3, true, seed);
        let store = Store::open(&db).unwrap();
        for id in &ids {
            let row = store.load(id).unwrap().unwrap();
            assert!(row.state.terminal(), "{id}: {:?}", row.state);
            let ships = store.attempts(id, Step::Ship).unwrap();
            // Our own landed SendCaravans (seqs are shared by every run of
            // the owner, so a key alone would also count another run's).
            let shipped = ships
                .iter()
                .filter(|a| sim.with(|w| w.took_effect(&a.prepared.sig)))
                .count();
            match row.state {
                RunState::Cancelled => {
                    assert_eq!(shipped, 0, "{id}: cancelled yet shipped");
                    if gated.as_deref() == Some(id.as_str()) {
                        cancelled_at_gate += 1;
                        continue;
                    }
                    cancelled += 1;
                    if sim.with(|w| w.effects(&format!("fac:{id}"))) == 1 {
                        cancelled_after_facility += 1;
                    }
                }
                RunState::Fulfilled => {
                    fulfilled += 1;
                    assert_eq!(shipped, 1);
                    assert_eq!(sim.with(|w| w.effects(&format!("fac:{id}"))), 1);
                }
                s => panic!(
                    "{id}: {s:?} {:?}\n{:#?}\n{:#?}",
                    row.detail,
                    store.history(id).unwrap(),
                    store
                        .attempts(id, Step::Ship)
                        .unwrap()
                        .iter()
                        .map(|a| (
                            a.request_key.clone(),
                            a.status.clone(),
                            a.prepared.valid_until
                        ))
                        .collect::<Vec<_>>()
                ),
            }
        }
        sim.with(|w| w.audit()).unwrap();
        check_store(&store);
    }
    eprintln!("cancelled {cancelled} (after the facility: {cancelled_after_facility}), fulfilled {fulfilled}, cancelled at the gate {cancelled_at_gate}");
    assert!(cancelled > 0 && fulfilled > 0, "the race was not exercised");
}

/// Deterministic regression for M4 (re-pin before every attempt of the
/// pinned seq is decided). The SendCaravan lands three slots late, after
/// an unknown answer: the run must wait for it, not pin a new seq and send
/// the cargo twice.
#[test]
fn late_ship_landing_is_waited_for_not_resent() {
    let mut h = H::new("m4");
    h.accept(&spec("r1", &h.scene));
    for _ in 0..30 {
        if h.run("r1").state == RunState::FacilityConfirmed {
            break;
        }
        h.ex.tick().unwrap();
        h.sim.with(|w| w.advance(1));
    }
    h.sim
        .with(|w| w.faults.send.push_back(SendFault::LandLater(3)));
    for _ in 0..120 {
        if h.run("r1").state.terminal() {
            break;
        }
        h.ex.tick().unwrap();
        h.sim.with(|w| w.advance(1));
    }
    let row = h.run("r1");
    assert_eq!(row.state, RunState::Fulfilled);
    assert_eq!(row.detail.ship_attempts, 1, "a second seq was pinned");
    h.sim.with(|w| assert_eq!(w.stores(&h.scene.dst), r(6, 3)));
    h.audit();
}

/// Deterministic regression for M9 (one send in flight per owner in a
/// store). Two runs of one owner become ready to ship in the same tick; the
/// first send is still on its way when the second would pin. With the rule
/// the second waits and pins the next seq; without it both pin the same
/// seq and one of them lands failed and has to re-pin.
#[test]
fn second_run_of_an_owner_waits_for_the_seq() {
    let mut h = H::new("m9");
    h.sim.with(|w| {
        w.deposit(&h.scene.stock, &r(1, 5));
        w.faults.send.extend([
            SendFault::LandLater(0), // r1 facility
            SendFault::LandLater(0), // r2 facility
            SendFault::LandLater(2), // r1 ship: on its way two slots
            SendFault::LandLater(0), // r2 ship
        ]);
    });
    h.accept(&spec("r1", &h.scene));
    h.accept(&spec("r2", &h.scene));
    for _ in 0..150 {
        if h.run("r1").state.terminal() && h.run("r2").state.terminal() {
            break;
        }
        h.ex.tick().unwrap();
        h.sim.with(|w| w.advance(1));
    }
    for id in ["r1", "r2"] {
        let row = h.run(id);
        assert_eq!(row.state, RunState::Fulfilled, "{id}");
        assert_eq!(row.detail.ship_attempts, 1, "{id} had to re-pin");
        for a in h.ex.store.attempts(id, Step::Ship).unwrap() {
            assert_eq!(a.status, "landed", "{id}: {}", a.status);
        }
    }
    h.audit();
}

/// Deterministic regression for M9b: two executors of one store both pass
/// the per-owner check before either writes (A is run inside B's step, at
/// the point between B's check and B's write). The compare-and-swap
/// condition must refuse B's write: B sends nothing, no seq is pinned twice.
#[test]
fn per_owner_rule_holds_between_check_and_write() {
    use std::cell::RefCell;
    use std::rc::Rc;
    let mut h = H::new("m9b");
    h.sim.with(|w| w.deposit(&h.scene.stock, &r(1, 5)));
    h.accept(&spec("r1", &h.scene));
    h.accept(&spec("r2", &h.scene));
    for _ in 0..30 {
        if h.run("r1").state == RunState::FacilityConfirmed
            && h.run("r2").state == RunState::FacilityConfirmed
        {
            break;
        }
        h.ex.tick().unwrap();
        h.sim.with(|w| w.advance(1));
    }
    // A works r1, B works r2 (the leases are handed over first).
    h.sim.with(|w| w.advance(20));
    let a = Rc::new(RefCell::new(executor(&h.db, &h.sim, "exec-a2")));
    let mut b = executor(&h.db, &h.sim, "exec-b");
    // r1's send stays on its way, so its seq is not consumed yet.
    h.sim
        .with(|w| w.faults.send.push_back(SendFault::LandLater(3)));
    let a2 = a.clone();
    let mut fired = false;
    b.hook = Some(Box::new(move |point| {
        if point == "ship.before_pin" && !fired {
            fired = true;
            assert!(a2.borrow_mut().step_id("r1").unwrap());
        }
    }));
    let sends = h.sim.with(|w| w.ledger.sends_received);
    let wrote = b.step_id("r2").unwrap();
    assert!(!wrote, "B's write must be refused");
    assert_eq!(
        h.sim.with(|w| w.ledger.sends_received),
        sends + 1,
        "only A's send went out"
    );
    assert_eq!(h.run("r1").state, RunState::ShipRequested);
    assert_eq!(h.run("r2").state, RunState::FacilityConfirmed);
    b.hook = None;
    for _ in 0..150 {
        if h.run("r1").state.terminal() && h.run("r2").state.terminal() {
            break;
        }
        a.borrow_mut().tick().unwrap();
        b.tick().unwrap();
        h.sim.with(|w| w.advance(1));
    }
    for id in ["r1", "r2"] {
        let row = h.run(id);
        assert_eq!(row.state, RunState::Fulfilled, "{id}");
        assert_eq!(row.detail.ship_attempts, 1, "{id} had to re-pin");
    }
    h.audit();
}
