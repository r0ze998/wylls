//! fix-keeper-float-scan (Q-FB-2): what a fresh beacon duty reads, counted
//! on a fake chain port. No key: accounts are literal bytes, the drand port
//! serves no round, nothing is built or signed. The end-to-end half (rent
//! really comes back through the keeper) is `restart_float.rs`.

use std::collections::HashMap;
use std::sync::Mutex;

use fclient::abi::{layout, magic, size};
use fclient::addr::Addresses;
use fclient::budgets::Budgets;
use fclient::clock::SeasonClock;
use fclient::decode::Season;
use fclient::ports::*;
use fclient::Address;
use keeper_core::beacon::{keep_bells, BeaconDuty};
use keeper_core::config::KeeperConfig;
use keeper_core::engine::{Engine, EngineParams};
use keeper_core::journal::{Attempt, Journal};
use keeper_core::rounds::Rounds;
use keeper_core::Tick;

const B_NOW: u32 = 3_000;

#[derive(Default)]
struct Port {
    accounts: Mutex<HashMap<Address, Account>>,
    /// Keys of every `accounts()` call.
    calls: Mutex<Vec<Vec<Address>>>,
    /// A call asking for this key fails.
    fail_on: Mutex<Option<Address>>,
}

impl Port {
    /// `getMultipleAccounts` requests (100 keys each, `RpcClient`) and keys
    /// since the last take.
    fn take(&self) -> (usize, Vec<Address>) {
        let c = std::mem::take(&mut *self.calls.lock().unwrap());
        (
            c.iter().map(|k| k.len().div_ceil(100)).sum(),
            c.into_iter().flatten().collect(),
        )
    }
}

impl ChainPort for Port {
    async fn clock(&self) -> PortResult<ClockSysvar> {
        Ok(ClockSysvar::default())
    }
    async fn accounts(&self, keys: &[Address], _: u64) -> PortResult<Vec<Option<Account>>> {
        self.calls.lock().unwrap().push(keys.to_vec());
        if self
            .fail_on
            .lock()
            .unwrap()
            .is_some_and(|k| keys.contains(&k))
        {
            return Err(PortError::Http(429));
        }
        let m = self.accounts.lock().unwrap();
        Ok(keys.iter().map(|k| m.get(k).cloned()).collect())
    }
    async fn simulate(&self, _: &[u8]) -> PortResult<SimResult> {
        unreachable!()
    }
    async fn send(&self, _: &[u8]) -> PortResult<Signature> {
        unreachable!()
    }
    async fn statuses(&self, s: &[Signature]) -> PortResult<Vec<Option<Status>>> {
        Ok(vec![None; s.len()])
    }
    async fn feed(&self, _: Cursor) -> PortResult<Vec<TxRecord>> {
        Ok(vec![])
    }
    async fn blockhash(&self) -> PortResult<(solana_hash::Hash, u64)> {
        unreachable!()
    }
}

/// Serves no round: nothing is planned, only read.
struct NoDrand;
impl DrandPort for NoDrand {
    async fn round(&self, _: u64) -> PortResult<Option<Beacon>> {
        Ok(None)
    }
    fn info(&self) -> ChainInfo {
        fclient::beacon::quicknet_info()
    }
}

fn put(d: &mut [u8], o: usize, v: &[u8]) {
    d[o..o + v.len()].copy_from_slice(v);
}

struct Fx {
    port: Port,
    season: Season,
    addrs: Addresses,
    cfg: KeeperConfig,
    now: i64,
    duty: BeaconDuty,
    engine: Engine,
    rounds: Rounds,
    journal: Option<Journal>,
}

impl Fx {
    fn new(archive_after: u32, f: impl FnOnce(&mut KeeperConfig)) -> Fx {
        let info = fclient::beacon::quicknet_info();
        let genesis = info.genesis_time + 3_000;
        let mut d = vec![0u8; size::SEASON];
        put(&mut d, 0, magic::SEASON);
        let mut season = Season::decode(&d).unwrap();
        season.h.season_id = 7;
        season.status = fclient::abi::status::RUNNING;
        season.genesis_ts = genesis;
        season.end_bell = u32::MAX;
        season.drand_genesis = info.genesis_time;
        season.drand_period = info.period;
        season.reveal_window = 600;
        season.window_next = 600;
        season.window_from_bell = u32::MAX;
        season.seed_margin = 60;
        season.archive_after = archive_after;
        let program = Address::new_from_array([0x5F; 32]);
        let mut cfg = KeeperConfig::new(program, 7, Address::new_from_array([0xBE; 32]));
        f(&mut cfg);
        Fx {
            port: Port::default(),
            season,
            addrs: Addresses::new(program, 7),
            now: genesis + B_NOW as i64 * 600 + 100,
            duty: BeaconDuty::new(cfg.regions.clone()),
            cfg,
            engine: Engine::new(Budgets::placeholder(), EngineParams::default()),
            rounds: Rounds::new(info.public_key),
            journal: None,
        }
    }
    fn put_account(&self, k: Address, data: Vec<u8>) {
        self.port.accounts.lock().unwrap().insert(
            k,
            Account {
                lamports: 1,
                data,
                owner: self.addrs.program,
                executable: false,
            },
        );
    }
    /// Anchors of every region on chain for `bells`.
    fn anchors(&self, bells: std::ops::Range<u32>) {
        use layout::bell_anchor as l;
        for b in bells {
            for r in 0..16u8 {
                let mut d = vec![0u8; size::BELL_ANCHOR];
                put(&mut d, 0, magic::BELL_ANCHOR);
                put(&mut d, layout::sh::SEASON_ID, &7u64.to_le_bytes());
                put(&mut d, l::BELL, &b.to_le_bytes());
                put(&mut d, l::REGION, &[r]);
                put(
                    &mut d,
                    l::A,
                    &(self.season.genesis_ts + (b as i64 + 1) * 600).to_le_bytes(),
                );
                self.put_account(self.addrs.anchor(b, r), d);
            }
        }
    }
    fn cache(&self, b: u32, r: u8, n: u8) {
        use layout::seed_cache as l;
        let mut d = vec![0u8; size::SEED_CACHE];
        put(&mut d, 0, magic::SEED_CACHE);
        put(&mut d, layout::sh::SEASON_ID, &7u64.to_le_bytes());
        put(&mut d, l::BELL, &b.to_le_bytes());
        put(&mut d, l::REGION, &[r]);
        put(&mut d, l::NONCE, &[n]);
        put(&mut d, l::RENT_TO, &[0xAB; 32]);
        self.put_account(self.addrs.seed_cache(b, r, n), d);
    }
    /// One beacon pass: `getMultipleAccounts` requests and keys read.
    async fn plan(&mut self) -> (usize, Vec<Address>) {
        let t = Tick {
            slot: 5_000,
            now: self.now,
            season: &self.season,
            clock: SeasonClock::from_season(&self.season),
            addrs: &self.addrs,
            cfg: &self.cfg,
        };
        self.duty
            .plan(
                &t,
                &self.port,
                &NoDrand,
                &mut self.rounds,
                &mut self.engine,
                self.journal.as_ref(),
            )
            .await
            .unwrap();
        self.port.take()
    }
    fn oldest(&self) -> Option<u32> {
        self.duty.anchors.keys().next().map(|k| k.0)
    }
}

const DAY: u32 = 86_400;

/// The reach follows the season's archive delay and the scan window.
#[test]
fn the_reach_is_derived_from_the_archive_delay() {
    assert_eq!(keep_bells(2 * DAY, 288), 288 + 256 + 32);
    assert_eq!(keep_bells(4 * DAY, 288), 576 + 256 + 32);
    assert_eq!(keep_bells(2 * DAY + 1, 288), 289 + 256 + 32, "rounded up");
    assert_eq!(
        keep_bells(2 * DAY, 2_000),
        2_000,
        "an operator may look further"
    );
}

/// A restart in the steady state of a 48-h season: every anchor of the
/// reach is known after one pass, for 52 requests more, once.
#[tokio::test]
async fn one_pass_reads_every_anchor_still_waiting_and_only_once() {
    for (after, reach, extra) in [(2 * DAY, 576u32, 52usize), (3 * DAY, 720, 75)] {
        let mut x = Fx::new(after, |_| {});
        x.anchors(B_NOW - reach - 10..B_NOW);
        let (calls, _) = x.plan().await;
        assert_eq!(x.oldest(), Some(B_NOW - reach));
        assert_eq!(x.duty.anchors.len(), reach as usize * 16);
        assert_eq!(x.duty.float_read, (reach as u64 - 256) * 16);
        assert_eq!(
            calls,
            41 + extra,
            "256 bells = 41 requests, the float scan = {extra}"
        );
        println!("archive_after {after}: {calls} getMultipleAccounts in the first pass, {extra} of them the float scan");
        let read = x.duty.float_read;
        let float_key = x.addrs.anchor(B_NOW - reach, 0);
        let (_, keys) = x.plan().await;
        assert_eq!(x.duty.float_read, read);
        assert!(!keys.contains(&float_key), "never read again");
        assert_eq!(x.oldest(), Some(B_NOW - reach), "and kept");
        assert!(
            x.duty.skipped.is_empty(),
            "a first scan left no bell behind"
        );
    }
}

/// The world's normal state: bells older than the delay are closed.
#[tokio::test]
async fn closed_bells_are_not_anchors_and_plan_nothing() {
    let mut x = Fx::new(2 * DAY, |_| {});
    x.anchors(B_NOW - 289..B_NOW);
    x.plan().await;
    assert_eq!(x.oldest(), Some(B_NOW - 289));
    assert_eq!(x.duty.float_found, 33 * 16);
    assert_eq!(
        x.duty.next_bell,
        Some(B_NOW),
        "the posting scan is not moved back"
    );
    assert!(x.engine.pending_keys().is_empty());
}

#[tokio::test]
async fn without_the_archive_role_nothing_more_is_read() {
    let mut x = Fx::new(2 * DAY, |c| c.roles.retain(|r| r != "archive"));
    x.anchors(B_NOW - 600..B_NOW);
    let (calls, _) = x.plan().await;
    assert_eq!((calls, x.duty.float_read), (41, 0));
}

/// A failed float read holds nothing back and is tried again.
#[tokio::test]
async fn a_failed_read_is_retried_and_does_not_fail_the_pass() {
    let mut x = Fx::new(2 * DAY, |_| {});
    x.journal = Some(Journal::open(std::path::Path::new(":memory:")).unwrap());
    x.anchors(B_NOW - 576..B_NOW);
    *x.port.fail_on.lock().unwrap() = Some(x.addrs.anchor(B_NOW - 300, 3));
    x.plan().await;
    assert_eq!(
        x.oldest(),
        Some(B_NOW - 256),
        "the posting scan went through"
    );
    assert_eq!(x.duty.float_read, 0);
    *x.port.fail_on.lock().unwrap() = None;
    x.plan().await;
    assert_eq!(x.oldest(), Some(B_NOW - 576));
}

/// `rescan_bells` raised to look for older float: bounded per pass.
#[tokio::test]
async fn a_long_reach_is_read_in_bounded_passes() {
    let mut x = Fx::new(2 * DAY, |c| c.rescan_bells = 2_000);
    x.anchors(B_NOW - 2_000..B_NOW);
    let mut float = vec![];
    for _ in 0..8 {
        let before = x.duty.float_read;
        x.plan().await;
        if x.duty.float_read == before {
            break;
        }
        float.push(x.duty.float_read - before);
    }
    assert_eq!(
        float,
        vec![8_192, 8_192, 8_192, (2_000 - 256) * 16 - 3 * 8_192]
    );
    assert_eq!(x.duty.anchors.len(), 2_000 * 16);
}

/// The 256-nonce probes (no journal) go to the newer bells first: their
/// seeds are what the game waits for.
#[tokio::test]
async fn float_anchors_take_the_probe_budget_last() {
    let mut x = Fx::new(2 * DAY, |_| {});
    x.anchors(B_NOW - 576..B_NOW);
    x.plan().await;
    let (calls, keys) = x.plan().await;
    assert!(keys.contains(&x.addrs.seed_cache(B_NOW - 256, 0, 0)));
    assert!(!keys.contains(&x.addrs.seed_cache(B_NOW - 576, 0, 0)));
    assert_eq!(calls, 21, "the per-pass probe budget is as before");
}

fn seed_row(j: &Journal, b: u32, r: u8, n: u8) {
    j.record_attempt(&Attempt {
        sig: format!("s{b}-{r}-{n}"),
        kind: "seed".into(),
        tag: None,
        object_key: format!("seed:{b}:{r}:{n}"),
        write_id: None,
        bell: Some(b),
        region: Some(r),
        class: "D".into(),
        payer: "P".into(),
        bid_milli: 100,
        fee: 5_000,
        cu_limit: 1,
        heap: None,
        first_valid_slot: 1,
        sent_slot: 1,
        last_valid_block_height: None,
        landed_slot: None,
        status: "sent".into(),
        code: None,
    })
    .unwrap();
}

/// Caches the journal names behind an archived anchor: the live ones (two
/// of one anchor too) go to the archive duty, the closed ones do not.
#[tokio::test]
async fn caches_of_archived_anchors_are_found_through_the_journal() {
    let mut x = Fx::new(2 * DAY, |_| {});
    let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
    x.anchors(B_NOW - 288..B_NOW);
    let b = B_NOW - 300;
    for (r, n, live) in [(1u8, 9u8, true), (1, 10, true), (2, 11, false)] {
        seed_row(&j, b, r, n);
        if live {
            x.cache(b, r, n);
        }
    }
    // An anchor still there keeps its cache: the archive duty closes it.
    seed_row(&j, B_NOW - 280, 4, 12);
    x.cache(B_NOW - 280, 4, 12);
    x.journal = Some(j);
    x.plan().await;
    let to = Address::new_from_array([0xAB; 32]);
    assert_eq!(x.duty.float_caches, vec![(b, 1, 10, to), (b, 1, 9, to)]);
    assert_eq!(
        x.duty.anchors[&(B_NOW - 280, 4)].cache.map(|c| c.nonce),
        Some(12)
    );
}

/// The whole bill of a restart with its journal in a steady 48-h season
/// (one cache per anchor, 289 bells live, older ones closed). Main: 82.
#[tokio::test]
async fn the_bill_of_a_steady_restart() {
    let mut x = Fx::new(2 * DAY, |_| {});
    let j = Journal::open(std::path::Path::new(":memory:")).unwrap();
    for b in B_NOW - 700..B_NOW {
        for r in 0..16u8 {
            seed_row(&j, b, r, 5);
            if b >= B_NOW - 289 {
                x.cache(b, r, 5);
            }
        }
    }
    x.anchors(B_NOW - 289..B_NOW);
    x.journal = Some(j);
    let (first, _) = x.plan().await;
    let (second, _) = x.plan().await;
    println!(
        "steady restart: {first} getMultipleAccounts in the first pass, {second} in the second"
    );
    // 41 + 41 as on main; 52 anchors, 46 caches of closed bells, 6 caches more.
    assert_eq!((first, second), (41 + 41 + 52 + 46 + 6, 0));
    assert_eq!(
        x.duty
            .anchors
            .values()
            .filter(|a| a.cache.is_some())
            .count(),
        289 * 16
    );
    assert!(x.duty.float_caches.is_empty());
}
