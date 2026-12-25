//! keeper-pace: a keeper on a public RPC settles turns faster than the
//! clock makes them (tests only).
//!
//! World 4's keeper sent about 110 transactions a turn for 67 provinces, and
//! one pass over its duties took two minutes in a quiet hour and nine once
//! the node answered 429: turns came faster than it settled them. These
//! tests run the whole keeper (duties, engine, payer care, RPC client with
//! its pacer, feed poller) on tokio's paused clock against [`Node`], a model
//! of the public devnet node with the figures measured in 2026-12:
//!
//! - a slot is 239 ms;
//! - each method has 10 calls in 10 s for one IP address; the next one is
//!   answered 429 with `Retry-After: 10`. Other processes behind the same
//!   address take some of them all the time ([`METHODS`]) and all of them
//!   now and then ([`BURST_EVERY`]), and the herald reads every transaction
//!   of the program, as the keeper does, and the accounts it wrote. How
//!   much the others take was not measured: it is set so that the keeper as
//!   it was does here what it did in World 4 ([`BURST_EVERY`]);
//! - an answer takes 150 to 400 ms ([`METHODS`]);
//! - a transaction lands 0.6 to 2.6 s after it was sent, one in 33 never.
//!   Its status is `finalized` 13 s later, the status cache forgets it after
//!   300 slots, and a version dies with its blockhash (150 slots).
//!
//! The node runs the writes a quiet world needs by the program's own rules
//! (order, windows, who pays an account's rent and who gets it back) and
//! panics at any other write. Anchors fall due for the archive one hour after
//! they were posted instead of 48, so a run of three hours has archives and
//! closes in it, too.
//!
//! Players send [`ORDERS`] orders a turn, also while the keeper stands
//! still. It has nothing to do for them, but it reads every transaction of
//! the program, one call each.
//!
//! Nobody marches in this world, but the node keeps the time a march would
//! have: an anchor opens the reveal window of its turn, and the keeper can
//! reveal once it has read the feed and looked at the provinces
//! ([`Chain::looked`]). An anchor sent before the feed was read, or after
//! the provinces were looked at, is a panic: the next look may come after
//! its window.
//!
//! No key, no socket, no file: the payers are [`FakeSigner`]s, and nobody
//! checks the beacons [`Drand`] serves (`Rounds::unchecked`).

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque};
use std::ops::Range;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use base64::Engine as _;
use rand::{rngs::StdRng, Rng, SeedableRng};
use serde_json::{json, Value};
use solana_address::Address;
use solana_hash::Hash;
use solana_instruction::{AccountMeta, Instruction};
use solana_signer::Signer as _;
use tokio::time::Instant;

use fclient::abi::{self, err, layout as l, magic, size, status, BELL_SECS};
use fclient::addr::{self, Addresses};
use fclient::http::Response;
use fclient::ports::{Account, Beacon, ChainInfo, ClockSysvar, DrandPort, PortError, Signature};
use fclient::rpc::{account_json, Wire, WireResponse};
use fclient::{tx, Transaction};
use frontier_abi::ix as body;
use frontier_abi::tags::Ix;
use frontier_abi::v2::presets::{S1_DEVNET_WORLD4, SEASON_CQ_OFFSET};
use permutation_rules::frontier::geometry::ring_provinces;

use crate::clusterfeed::{self, ClusterPort};
use crate::config::{FeedSource, KeeperConfig, PLAYABLE_LANE};
use crate::journal::Journal;
use crate::testkit::{self, put, FakeSigner};
use crate::Keeper;

const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;

const URL: &str = "https://node.invalid";
const SEASON: u64 = 7;
/// Turn 0 begins when the test does.
const GENESIS: i64 = 1_797_735_468;
const TURN: Duration = Duration::from_secs(BELL_SECS as u64);
const SLOT_MS: u64 = 239;
const SLOT0: u64 = 500_000_000;
/// Blocks a blockhash is good for.
const HASH_SLOTS: u64 = 150;
/// Slots the status cache remembers a landed transaction.
const CACHE_SLOTS: u64 = 300;
const FINAL: Duration = Duration::from_secs(13);
/// One transaction in this many is lost on its way.
const LOST: u32 = 33;
const RENT_PER_BYTE: u64 = 2_575;
/// The program's `archive_after` in this world.
const ARCHIVE_AFTER: i64 = 3_600;
/// A march is revealed this long after its turn's anchor landed, or it loses
/// half its troops.
const WINDOW: Duration = Duration::from_secs(S1_DEVNET_WORLD4.base.reveal_window as u64);
/// The keeper must be ready this long before: the reveals have to land.
const TO_LAND: Duration = Duration::from_secs(30);

/// Players' orders in a turn: 4,320 a day. (World 4 saw 193 in two days.)
const ORDERS: u32 = 30;

/// The node's limit: this many calls of one method in this long.
const LIMIT: usize = 10;
const LIMIT_FOR: Duration = Duration::from_secs(10);

/// `(method, round trip in ms, calls of the limit other processes take)`:
/// another world's keeper and herald on the same machine, and this world's
/// herald when it looks for new transactions (every two seconds) and at the
/// clock. What it reads of each transaction comes on top
/// ([`Chain::herald_reads`]).
const METHODS: [(&str, u64, usize); 7] = [
    ("getAccountInfo", 150, 2),
    ("getMultipleAccounts", 350, 2),
    ("getLatestBlockhash", 150, 1),
    ("getSignatureStatuses", 250, 1),
    ("getSignaturesForAddress", 400, 7),
    ("getTransaction", 250, 1),
    ("sendTransaction", 200, 1),
];

/// About this often the others use up all of a method's limit, and for
/// [`LIMIT_FOR`] nothing is left: World 4's keeper got a 429 for one in ten
/// to one in three of the calls it seldom makes.
///
/// This and the others' part of `getMultipleAccounts`, `getTransaction` and
/// `sendTransaction` in [`METHODS`] are fitted: of 162 combinations these
/// brought the keeper before keeper-pace closest to World 4's own record of
/// its hours 1 to 8 (37 provinces, hardly an order, no archive yet).
///
/// | | World 4 | that keeper here |
/// |---|---|---|
/// | passes that sent something, an hour | 29.7 | 28.9 |
/// | their length, p50 and p90 | 119 s, 188 s | 117 s, 211 s |
/// | 429s a turn | 33 | 34 |
/// | transactions a turn | 76 | 76 |
///
/// With a burst every minute it made 8 to 15 passes an hour.
const BURST_EVERY: Duration = Duration::from_secs(180);

/// Measuring only: a setting from the command line.
fn knob(name: &str, or: f64) -> f64 {
    std::env::var(name).ok().and_then(|v| v.parse().ok()).unwrap_or(or)
}

fn slot_at(at: Duration) -> u64 {
    SLOT0 + at.as_millis() as u64 / SLOT_MS
}

fn unix_at(at: Duration) -> i64 {
    GENESIS + at.as_secs() as i64
}

/// When turn `b` ends, on the test's clock.
fn end_of(b: usize) -> Duration {
    TURN * (b as u32 + 1)
}

fn u32_at(d: &[u8], o: usize) -> u32 {
    u32::from_le_bytes(d[o..o + 4].try_into().expect("4 bytes"))
}

fn u64_at(d: &[u8], o: usize) -> u64 {
    u64::from_le_bytes(d[o..o + 8].try_into().expect("8 bytes"))
}

fn wallet(lamports: u64) -> Account {
    Account {
        lamports,
        data: vec![],
        owner: addr::system_program(),
        executable: false,
    }
}

fn sha(parts: &[&[u8]]) -> [u8; 32] {
    use sha2::{Digest, Sha256};
    let mut h = Sha256::new();
    for p in parts {
        h.update(p);
    }
    h.finalize().into()
}

// ------------------------------------------------------------ the chain

/// A landed transaction.
struct Landed {
    at: Duration,
    slot: u64,
    /// `(instruction, custom code)` when it failed.
    err: Option<(usize, u32)>,
    wire: Vec<u8>,
}

impl Landed {
    fn err_json(&self) -> Value {
        match self.err {
            None => Value::Null,
            Some((i, code)) => json!({"InstructionError": [i, {"Custom": code}]}),
        }
    }
}

/// Where and when an instruction runs, and who pays for what it creates.
struct Ctx {
    at: Duration,
    slot: u64,
    now: i64,
    payer: Address,
}

struct Chain {
    t0: Instant,
    rng: StdRng,
    program: Address,
    accounts: HashMap<Address, Account>,
    provinces: Vec<Address>,
    /// Sent and not landed yet, by landing time.
    flying: BTreeMap<(Duration, u64), (Transaction, Vec<u8>)>,
    /// The keeper's transactions that were not lost on their way.
    sent: u64,
    /// Players' orders in a turn, evenly spread, and how many there were.
    orders: u32,
    ordered: u32,
    landed: HashMap<Signature, Landed>,
    /// The program's transactions, oldest first, and each one's place.
    history: Vec<Signature>,
    place: HashMap<Signature, usize>,
    /// Every blockhash handed out and its slot.
    hashes: HashMap<Hash, u64>,
    /// Calls answered within the last [`LIMIT_FOR`], per method.
    recent: HashMap<String, VecDeque<Duration>>,
    /// When the next burst of the others begins, or this one did, per method.
    bursts: HashMap<String, Duration>,
    /// How much of the history the herald has read, whether of the next one
    /// only the accounts are left, and when it reads on.
    herald: (usize, bool, Duration),
    /// `(calls, 429s)` per method.
    calls: BTreeMap<String, (u64, u64)>,
    /// `(landed, failed, transactions with one)` per instruction.
    writes: BTreeMap<Ix, (u64, u64, u64)>,
    marks: Vec<(Duration, Ix)>,
    kinds: BTreeMap<String, (u64, u64)>,
    /// When every province had passed turn 0, 1, 2, …
    through: Vec<Duration>,
    /// Whether the keeper has read the history in this pass, and then the
    /// provinces.
    fed: bool,
    seen: bool,
    /// The node refuses transactions until then ([`Self::fault`]).
    refuses: Duration,
    /// Every third read that names one of these fails, between the keeper's
    /// read of the history and of the provinces; how many there were.
    flaky: HashSet<Address>,
    reads: u64,
    /// When each anchor landed that the keeper has not looked at yet.
    opened: Vec<Duration>,
    /// How long after its anchor landed a turn's marches could be revealed:
    /// until the keeper, with the feed read, looked at the provinces.
    looked: Vec<Duration>,
}

impl Chain {
    /// Takes in every transaction whose time has come.
    fn advance(&mut self) {
        let now = self.t0.elapsed();
        while TURN * self.ordered < now * self.orders {
            self.order(TURN * self.ordered / self.orders);
        }
        while let Some(e) = self.flying.first_entry() {
            if e.key().0 > now {
                break;
            }
            let ((at, _), (t, wire)) = e.remove_entry();
            self.land(at, &t, wire);
        }
    }

    /// A player's order lands at `at`.
    fn order(&mut self, at: Duration) {
        let n = self.ordered;
        self.ordered += 1;
        let player = FakeSigner::payer("player", n);
        let ix = Instruction {
            program_id: self.program,
            accounts: vec![AccountMeta::new(player.pubkey(), true)],
            data: vec![Ix::Harvest.tag()],
        };
        let budget = tx::TxBudget {
            cu_limit: 100_000,
            cu_price: 0,
            loaded_limit: 1 << 20,
            heap: None,
        };
        let block = Hash::new_from_array(sha(&[b"order", &n.to_le_bytes()]));
        let t = tx::build(&[ix], &budget, &[&player], &block).expect("an order");
        self.hashes.insert(block, slot_at(at));
        self.accounts.insert(player.pubkey(), wallet(1_000_000));
        let wire = tx::wire(&t);
        let key = (at, u64::MAX - u64::from(n));
        self.flying.insert(key, (t, wire));
    }

    fn land(&mut self, at: Duration, t: &Transaction, wire: Vec<u8>) {
        let (m, sig) = (&t.message, tx::signature(t));
        let c = Ctx {
            at,
            slot: slot_at(at),
            now: unix_at(at),
            payer: m.account_keys[0],
        };
        let alive = |h: &u64| c.slot <= h + HASH_SLOTS;
        if !self.hashes.get(&m.recent_blockhash).is_some_and(alive)
            || self.landed.contains_key(&sig)
        {
            return;
        }
        let fee = tx::fee_lamports(m);
        match self.accounts.get_mut(&c.payer) {
            Some(p) if p.lamports >= fee => p.lamports -= fee,
            _ => return,
        }
        let mut failed = None;
        let mut before: Vec<(Address, Option<Account>)> = vec![];
        let opened = self.opened.len();
        for (i, ix) in m.instructions.iter().enumerate() {
            let id = m.account_keys[ix.program_id_index as usize];
            let a: Vec<Address> = ix
                .accounts
                .iter()
                .map(|&k| m.account_keys[k as usize])
                .collect();
            before.extend(a.iter().map(|k| (*k, self.accounts.get(k).cloned())));
            let done = if id == addr::system_program() {
                self.transfer(&a, &ix.data)
            } else if id == self.program {
                self.run(&c, &a, &ix.data)
            } else {
                Ok(()) // the compute budget
            };
            if let Err(code) = done {
                // (a failed transaction changes nothing but the fee)
                for (k, was) in before.drain(..).rev() {
                    match was {
                        Some(x) => self.accounts.insert(k, x),
                        None => self.accounts.remove(&k),
                    };
                }
                self.opened.truncate(opened);
                failed = Some((i, code));
                break;
            }
        }
        // A turn is settled once the last province has passed it.
        let next = |k: &Address| u32_at(&self.accounts[k].data, l::province::RESOLVED_NEXT);
        let least = self.provinces.iter().map(next).min().expect("provinces");
        self.through
            .resize(self.through.len().max(least as usize), at);
        if m.account_keys.contains(&self.program) {
            self.place.insert(sig, self.history.len());
            self.history.push(sig);
            let ours = |i: u8| m.account_keys[i as usize] == self.program;
            let kinds: BTreeSet<Ix> = m
                .instructions
                .iter()
                .filter(|ix| ours(ix.program_id_index))
                .filter_map(|ix| body::tag_of(&ix.data).ok())
                .collect();
            for kind in kinds {
                self.writes.entry(kind).or_default().2 += 1;
                self.marks.push((at, kind));
            }
        }
        self.landed.insert(
            sig,
            Landed {
                at,
                slot: c.slot,
                err: failed,
                wire,
            },
        );
    }

    fn transfer(&mut self, a: &[Address], data: &[u8]) -> Result<(), u32> {
        assert_eq!(data[..4], [2, 0, 0, 0], "the keeper only transfers");
        let n = u64_at(data, 4);
        match self.accounts.get_mut(&a[0]) {
            Some(from) if from.lamports >= n => from.lamports -= n,
            _ => return Err(1),
        }
        let to = self.accounts.entry(a[1]).or_insert_with(|| wallet(0));
        to.lamports += n;
        Ok(())
    }

    fn create(&mut self, payer: Address, key: Address, data: Vec<u8>) -> Result<(), u32> {
        let rent = (data.len() as u64 + 128) * RENT_PER_BYTE;
        match self.accounts.get_mut(&payer) {
            Some(p) if p.lamports >= rent => p.lamports -= rent,
            _ => return Err(1),
        }
        let mut new = testkit::acct(self.program, data);
        new.lamports = rent;
        self.accounts.insert(key, new);
        Ok(())
    }

    fn close(&mut self, key: Address, rent_to: Address) {
        let gone = self.accounts.remove(&key).expect("an open account");
        let to = self.accounts.entry(rent_to).or_insert_with(|| wallet(0));
        to.lamports += gone.lamports;
    }

    /// THE anchor time of `bell` in `key`: its BellAnchor or the archive
    /// that holds it.
    fn anchor_time(&self, key: &Address, bell: u32) -> Option<i64> {
        use l::anchor_archive as ar;
        let d = &self.accounts.get(key)?.data;
        if d[..8] == *magic::BELL_ANCHOR {
            return Some(u64_at(d, l::bell_anchor::A) as i64);
        }
        let (o, bit) = ar::bit(ar::ARCHIVED, bell);
        let end = GENESIS + (bell as i64 + 1) * BELL_SECS;
        (d[o] & bit != 0).then(|| end + u32_at(d, ar::entry(bell)) as i64)
    }

    fn post_anchor(
        &mut self,
        c: &Ctx,
        bell: u32,
        region: u8,
        round: u64,
        anchor: Address,
        archive: Address,
    ) -> Result<(), u32> {
        use l::bell_anchor as an;
        assert!(
            c.now >= GENESIS + (bell as i64 + 1) * BELL_SECS,
            "an anchor for turn {bell} before it ended"
        );
        if self.accounts.contains_key(&anchor) || self.anchor_time(&archive, bell).is_some() {
            return Ok(());
        }
        let mut d = testkit::bell_anchor(SEASON, bell, region, c.now, round);
        put(&mut d, an::SLOT, &c.slot.to_le_bytes());
        put(&mut d, an::RENT_TO, c.payer.as_ref());
        self.create(c.payer, anchor, d)?;
        self.opened.push(c.at);
        Ok(())
    }

    /// One instruction of the program (accounts as `fclient::ix` orders
    /// them); [`Self::land`] takes back what a refused one changed.
    fn run(&mut self, c: &Ctx, a: &[Address], data: &[u8]) -> Result<(), u32> {
        let kind = body::tag_of(data)
            .unwrap_or_else(|_| panic!("a write no quiet world needs: tag {:#04x}", data[0]));
        let done = self.run_kind(kind, c, a, data);
        let n = self.writes.entry(kind).or_default();
        n.0 += 1;
        n.1 += u64::from(done.is_err());
        done
    }

    fn run_kind(&mut self, kind: Ix, c: &Ctx, a: &[Address], data: &[u8]) -> Result<(), u32> {
        use l::{anchor_archive as ar, beacon_log as lg, frontier as fr, seed_cache as sc};
        match kind {
            Ix::PostAnchor => {
                let d = body::PostAnchor::decode(data).expect("PostAnchor");
                self.post_anchor(c, d.bell, d.region, d.round, a[2], a[3])
            }
            Ix::PostAnchorMulti => {
                let d = body::PostAnchorMulti::decode(data).expect("PostAnchorMulti");
                let regions: Vec<u8> = (0..16u8).filter(|r| d.mask & (1 << r) != 0).collect();
                for (i, &region) in regions.iter().enumerate() {
                    let archive = a[2 + regions.len() + i];
                    self.post_anchor(c, d.bell, region, d.round, a[2 + i], archive)?;
                }
                Ok(())
            }
            Ix::PostSeed => {
                let d = body::PostSeed::decode(data).expect("PostSeed");
                let Some(posted) = self.anchor_time(&a[2], d.bell) else {
                    return Err(err::NO_ANCHOR);
                };
                if self.accounts.contains_key(&a[3]) {
                    return Ok(());
                }
                let mut x = testkit::seed_cache();
                put(&mut x, l::sh::SEASON_ID, &SEASON.to_le_bytes());
                put(&mut x, sc::BELL, &d.bell.to_le_bytes());
                x[sc::REGION] = d.region;
                x[sc::NONCE] = d.nonce;
                put(&mut x, sc::ROUND, &d.round.to_le_bytes());
                x[sc::SEED] = 1;
                put(&mut x, sc::ANCHOR_KEY, a[2].as_ref());
                put(&mut x, sc::A, &posted.to_le_bytes());
                put(&mut x, sc::SLOT, &c.slot.to_le_bytes());
                put(&mut x, sc::RENT_TO, c.payer.as_ref());
                self.create(c.payer, a[3], x)
            }
            Ix::PostBeacon => {
                let d = body::PostBeacon::decode(data).expect("PostBeacon");
                let x = &mut self.accounts.get_mut(&a[2]).expect("beacon log").data;
                if d.round <= u64_at(x, lg::LATEST_ROUND) {
                    return Err(err::ALREADY_DONE);
                }
                put(x, lg::LATEST_ROUND, &d.round.to_le_bytes());
                put(x, lg::POSTED_TS, &c.now.to_le_bytes());
                put(x, lg::POSTED_SLOT, &c.slot.to_le_bytes());
                Ok(())
            }
            Ix::FoldOccupancy => {
                let part = body::FoldOccupancy::decode(data).expect("Fold").part;
                let bell = (c.at.as_secs() / TURN.as_secs()) as u32;
                let x = &mut self.accounts.get_mut(&a[2]).expect("frontier").data;
                let next = match part {
                    0 => 1,
                    _ if part != x[fr::FOLD_PART] || bell != u32_at(x, fr::FOLD_BELL) => {
                        return Err(err::FOLD_STALE)
                    }
                    1 => 2,
                    _ => 0,
                };
                put(x, fr::FOLD_BELL, &bell.to_le_bytes());
                x[fr::FOLD_PART] = next;
                Ok(())
            }
            Ix::SkipQuiet => {
                let d = body::SkipQuiet::decode(data).expect("SkipQuiet");
                let rn = u32_at(&self.accounts[&a[2]].data, l::province::RESOLVED_NEXT);
                if d.b0 != rn {
                    return Err(err::OUT_OF_ORDER);
                }
                let window = i64::from(S1_DEVNET_WORLD4.base.reveal_window);
                let mut n = 0u32;
                for (src, bell) in a[5..5 + d.n as usize].iter().zip(d.b0..) {
                    match self.anchor_time(src, bell) {
                        Some(posted) if c.now >= posted + window => n += 1,
                        _ if n > 0 => break,
                        Some(_) => return Err(err::TOO_EARLY),
                        None => return Err(err::NO_ANCHOR),
                    }
                }
                let p = self.accounts.get_mut(&a[2]).expect("province");
                testkit::set_resolved_next(&mut p.data, rn + n);
                Ok(())
            }
            Ix::ArchiveAnchors => {
                let d = body::ArchiveAnchors::decode(data).expect("ArchiveAnchors");
                for (i, &bell) in d.bells[..d.n as usize].iter().enumerate() {
                    let (anchor, cache, rent_to) = (a[4 + 3 * i], a[5 + 3 * i], a[6 + 3 * i]);
                    if !self.accounts.contains_key(&anchor) {
                        return Err(err::NO_ANCHOR);
                    }
                    let posted = self.anchor_time(&anchor, bell).expect("an anchor");
                    if c.now < posted + knob("ARCHIVE", ARCHIVE_AFTER as f64) as i64 {
                        return Err(err::TOO_EARLY);
                    }
                    if !self.accounts.contains_key(&cache) {
                        return Err(err::SEED_NOT_READY);
                    }
                    if !self.accounts.contains_key(&a[2]) {
                        let mut x = testkit::anchor_archive(SEASON, d.region, d.part, &[]);
                        put(&mut x, ar::RENT_TO, c.payer.as_ref());
                        self.create(c.payer, a[2], x)?;
                    }
                    let x = &mut self.accounts.get_mut(&a[2]).expect("archive").data;
                    for base in [ar::TOMBSTONE, ar::ARCHIVED] {
                        let (o, bit) = ar::bit(base, bell);
                        x[o] |= bit;
                    }
                    let late = posted - (GENESIS + (bell as i64 + 1) * BELL_SECS);
                    put(x, ar::entry(bell), &(late as u32).to_le_bytes());
                    self.close(anchor, rent_to);
                }
                Ok(())
            }
            Ix::CloseSeedCache => {
                let d = body::CloseSeedCache::decode(data).expect("CloseSeedCache");
                if !self.accounts.contains_key(&a[2]) {
                    return Err(err::ALREADY_DONE);
                }
                if self.anchor_time(&a[3], d.bell).is_none() {
                    return Err(err::TOO_EARLY);
                }
                self.close(a[2], a[4]);
                Ok(())
            }
            Ix::Harvest => Ok(()), // (a player's, see `order`)
            other => panic!("a write no quiet world needs: {other:?}"),
        }
    }

    // -------------------------------------------------------- the node

    /// Whether the node takes a call of `method` at `at`, and how long its
    /// answer is on the way.
    fn takes(&mut self, method: &str, at: Duration) -> (bool, Duration) {
        let &(_, ms, others) = METHODS
            .iter()
            .find(|m| m.0 == method)
            .unwrap_or_else(|| panic!("a call no keeper on devnet makes: {method}"));
        let every = Duration::from_secs_f64(knob("BURST", BURST_EVERY.as_secs_f64()).max(0.1));
        let others = knob(method, others as f64) as usize;
        let ms = (ms as f64 * knob("TRIP", 1.0)) as u64;
        let burst = self
            .bursts
            .entry(method.into())
            .or_insert_with(|| every.mul_f64(self.rng.gen_range(0.0..1.0)));
        while *burst + LIMIT_FOR <= at {
            *burst += every.mul_f64(self.rng.gen_range(0.5..1.5));
        }
        let recent = self.recent.entry(method.into()).or_default();
        while recent.front().is_some_and(|t| at - *t >= LIMIT_FOR) {
            recent.pop_front();
        }
        let takes = at < *burst && recent.len() + others < LIMIT;
        if takes {
            recent.push_back(at);
        }
        let trip = Duration::from_millis(ms).mul_f64(self.rng.gen_range(0.7..1.6));
        (takes, trip)
    }

    /// The herald reads the transactions of the program once they are final,
    /// one after the other, and of each that did not fail the accounts it
    /// wrote. It waits as the keeper does after a 429.
    fn herald_reads(&mut self) {
        let now = self.t0.elapsed();
        while let Some(sig) = self.history.get(self.herald.0) {
            let (_, accounts, free) = self.herald;
            let tx = &self.landed[sig];
            let (at, failed) = (free.max(tx.at + FINAL), tx.err.is_some());
            if at > now {
                break;
            }
            let method = ["getTransaction", "getMultipleAccounts"][usize::from(accounts)];
            let (takes, trip) = self.takes(method, at);
            if !takes {
                self.herald.2 = at + LIMIT_FOR.mul_f64(self.rng.gen_range(1.0..1.25));
                continue;
            }
            let more = !accounts && !failed;
            self.herald = (self.herald.0 + usize::from(!more), more, at + trip);
        }
    }

    /// The node's answer to one request and how long it takes to arrive.
    fn answer(&mut self, req: &Value) -> (Duration, Response) {
        self.advance();
        self.herald_reads();
        let now = self.t0.elapsed();
        let method = req["method"].as_str().expect("method");
        let (takes, trip) = if method == "getTransaction" && knob("SHARED", 0.0) > 0.0 {
            (true, Duration::ZERO)
        } else {
            self.takes(method, now)
        };
        let n = self.calls.entry(method.into()).or_default();
        n.0 += 1;
        if !takes {
            n.1 += 1;
            let wait = ("retry-after".to_string(), LIMIT_FOR.as_secs().to_string());
            let busy = Response {
                status: 429,
                headers: vec![wait],
                body: vec![],
            };
            return (trip, busy);
        }
        let answer = match self.fault(method, &req["params"], now) {
            Some(why) => json!({"jsonrpc": "2.0", "id": req["id"],
                "error": {"code": -32_005, "message": why}}),
            None => {
                let result = self.result(method, &req["params"], now);
                json!({"jsonrpc": "2.0", "id": req["id"], "result": result})
            }
        };
        let ok = Response {
            status: 200,
            headers: vec![],
            body: serde_json::to_vec(&answer).expect("json"),
        };
        (trip, ok)
    }

    /// What a node in trouble says instead of an answer.
    fn fault(&mut self, method: &str, p: &Value, now: Duration) -> Option<&'static str> {
        if method == "sendTransaction" && now < self.refuses {
            return Some("Node is behind by 42 slots");
        }
        let named = |k: &Value| {
            let k: Address = k.as_str().expect("key").parse().expect("key");
            self.flaky.contains(&k)
        };
        if method == "getMultipleAccounts"
            && self.fed
            && !self.seen
            && !self.flaky.is_empty()
            && p[0].as_array().expect("keys").iter().any(named)
        {
            self.reads += 1;
            return (self.reads % 3 == 1).then_some("Internal error");
        }
        None
    }

    fn result(&mut self, method: &str, p: &Value, now: Duration) -> Value {
        let slot = slot_at(now);
        let final_ = |x: &Landed| now >= x.at + FINAL;
        let sig_of = |v: &Value| -> Signature {
            let s = v.as_str().expect("a signature");
            s.parse().expect("a signature")
        };
        match method {
            "getAccountInfo" => {
                assert_eq!(p[0], addr::clock_sysvar().to_string(), "only the clock");
                let clock = ClockSysvar {
                    slot,
                    unix_timestamp: unix_at(now),
                    ..ClockSysvar::default()
                };
                let mut a = wallet(1);
                a.data = clock.encode().to_vec();
                json!({"context": {"slot": slot}, "value": account_json(&a)})
            }
            "getMultipleAccounts" => {
                let keys = p[0].as_array().expect("keys");
                assert!(keys.len() <= 100, "{} keys in one call", keys.len());
                let mut provinces = false;
                let mut label = String::from("nothing there");
                for k in keys {
                    let k: Address = k.as_str().expect("key").parse().expect("key");
                    if let Some(a) = self.accounts.get(&k) {
                        label = if a.data.len() < 8 {
                            "wallets".into()
                        } else {
                            String::from_utf8_lossy(&a.data[..8]).into_owned()
                        };
                        break;
                    }
                }
                let n = self.kinds.entry(label).or_default();
                (n.0, n.1) = (n.0 + 1, n.1 + keys.len() as u64);
                let found: Vec<Value> = keys
                    .iter()
                    .map(|k| {
                        let k: Address = k.as_str().expect("key").parse().expect("key");
                        let a = self.accounts.get(&k);
                        provinces |= a.is_some_and(|a| a.data.starts_with(magic::PROVINCE));
                        a.map_or(Value::Null, account_json)
                    })
                    .collect();
                if provinces && self.fed {
                    self.seen = true;
                    self.looked.extend(self.opened.drain(..).map(|at| now - at));
                }
                json!({"context": {"slot": slot}, "value": found})
            }
            "getLatestBlockhash" => {
                let h = Hash::new_from_array(sha(&[b"block", &slot.to_le_bytes()]));
                let text = h.to_string();
                self.hashes.insert(h, slot);
                json!({"context": {"slot": slot}, "value": {
                    "blockhash": text, "lastValidBlockHeight": slot + HASH_SLOTS,
                }})
            }
            "sendTransaction" => {
                let wire = B64.decode(p[0].as_str().expect("wire")).expect("base64");
                assert!(wire.len() <= abi::PACKET, "{} bytes", wire.len());
                let t = tx::from_wire(&wire).expect("a transaction");
                let sig = tx::signature(&t);
                assert!(
                    (self.fed && !self.seen) || anchored(&t, &self.program).next().is_none(),
                    "an anchor sent before the feed was read or after the last look"
                );
                if self.rng.gen_range(0..LOST) > 0 && !self.landed.contains_key(&sig) {
                    self.sent += 1;
                    let at = now + Duration::from_millis(self.rng.gen_range(600..2_600));
                    self.flying.insert((at, self.sent), (t, wire));
                }
                json!(sig.to_string())
            }
            "getSignatureStatuses" => {
                let search = p[1]["searchTransactionHistory"] == json!(true);
                let known: Vec<Value> = p[0]
                    .as_array()
                    .expect("signatures")
                    .iter()
                    .map(|s| match self.landed.get(&sig_of(s)) {
                        Some(x) if search || slot <= x.slot + CACHE_SLOTS => json!({
                            "slot": x.slot, "confirmations": null, "err": x.err_json(),
                            "confirmationStatus": if final_(x) { "finalized" } else { "confirmed" },
                        }),
                        _ => Value::Null,
                    })
                    .collect();
                json!({"context": {"slot": slot}, "value": known})
            }
            "getSignaturesForAddress" => {
                assert_eq!(p[0], self.program.to_string());
                self.fed = true;
                let limit = p[1]["limit"].as_u64().expect("limit") as usize;
                let from = match &p[1]["until"] {
                    Value::Null => 0,
                    s => self.place[&sig_of(s)] + 1,
                };
                let to = match &p[1]["before"] {
                    Value::Null => self.history.partition_point(|s| final_(&self.landed[s])),
                    s => self.place[&sig_of(s)],
                };
                let listed: Vec<Value> = self.history[from.min(to)..to]
                    .iter()
                    .rev()
                    .take(limit)
                    .map(|s| {
                        let x = &self.landed[s];
                        json!({
                            "signature": s.to_string(), "slot": x.slot, "err": x.err_json(),
                            "blockTime": unix_at(x.at), "confirmationStatus": "finalized",
                        })
                    })
                    .collect();
                json!(listed)
            }
            "getTransaction" => {
                let Some(x) = self.landed.get(&sig_of(&p[0])).filter(|x| final_(x)) else {
                    return Value::Null;
                };
                let id = &self.program;
                let m = tx::from_wire(&x.wire).expect("a transaction").message;
                let mut logs = vec![];
                for (i, ix) in m.instructions.iter().enumerate() {
                    if m.account_keys[ix.program_id_index as usize] != *id {
                        continue;
                    }
                    logs.push(format!("Program {id} invoke [1]"));
                    match x.err {
                        Some((at, code)) if at == i => {
                            logs.push(format!(
                                "Program {id} failed: custom program error: {code:#x}"
                            ));
                            break;
                        }
                        _ => logs.push(format!("Program {id} success")),
                    }
                }
                json!({
                    "slot": x.slot, "blockTime": unix_at(x.at), "version": "legacy",
                    "transaction": [B64.encode(&x.wire), "base64"],
                    "meta": {
                        "err": x.err_json(), "fee": 5_000, "computeUnitsConsumed": 100_000,
                        "preBalances": [], "postBalances": [],
                        "logMessages": logs,
                    },
                })
            }
            _ => unreachable!("in METHODS"),
        }
    }
}

/// The turns whose anchors `t` posts.
fn anchored<'a>(t: &'a Transaction, program: &'a Address) -> impl Iterator<Item = u32> + 'a {
    let m = &t.message;
    m.instructions
        .iter()
        .filter(|ix| m.account_keys[ix.program_id_index as usize] == *program)
        .filter_map(|ix| match body::tag_of(&ix.data).ok()? {
            Ix::PostAnchor => Some(body::PostAnchor::decode(&ix.data).ok()?.bell),
            Ix::PostAnchorMulti => Some(body::PostAnchorMulti::decode(&ix.data).ok()?.bell),
            _ => None,
        })
}

struct Node(Mutex<Chain>);

impl Node {
    fn chain(&self) -> MutexGuard<'_, Chain> {
        self.0.lock().unwrap()
    }

    fn now(&self) -> Duration {
        self.chain().t0.elapsed()
    }
}

impl Wire for Node {
    fn post<'a>(&'a self, _: &'a str, req: &'a Value) -> WireResponse<'a> {
        Box::pin(async move {
            let (trip, answer) = self.chain().answer(req);
            tokio::time::sleep(trip).await;
            Ok(answer)
        })
    }
}

/// quicknet's schedule; what stands for a signature is a hash of the round.
struct Drand(Arc<Node>);

impl DrandPort for Drand {
    async fn round(&self, r: u64) -> Result<Option<Beacon>, PortError> {
        tokio::time::sleep(Duration::from_millis(120)).await;
        let out = self.info().round_time(r) <= unix_at(self.0.now());
        Ok(out.then(|| {
            let mut sig48 = [0u8; 48];
            sig48[..32].copy_from_slice(&sha(&[b"round", &r.to_le_bytes()]));
            Beacon { round: r, sig48 }
        }))
    }
    fn info(&self) -> ChainInfo {
        fclient::beacon::quicknet_info()
    }
}

// ------------------------------------------------------------ the world

/// World 4's Season, running since the test began, with [`ARCHIVE_AFTER`].
fn season(r_max: u16) -> Vec<u8> {
    use l::season as s;
    let (b, cq) = (&S1_DEVNET_WORLD4.base, S1_DEVNET_WORLD4.cq.to_bytes());
    let mut d = vec![0u8; size::SEASON];
    put(&mut d, 0, magic::SEASON);
    put(&mut d, l::h::SEASON_ID, &SEASON.to_le_bytes());
    let layout = abi::LAYOUT_VERSION_V2.to_le_bytes();
    put(&mut d, l::h::LAYOUT_VERSION, &layout);
    d[s::STATUS] = status::SEEDED;
    d[s::REGIONS] = b.regions;
    d[s::GENESIS_RING] = b.genesis_ring;
    d[s::NETWORK] = b.network;
    d[s::MIN_LEAD] = b.min_lead;
    d[s::MAX_LEAD] = b.max_lead;
    d[s::TRANSIT_SLOTS] = b.transit_slots;
    put(&mut d, s::R_MAX, &r_max.to_le_bytes());
    put(&mut d, s::PROGRAM_VERSION, &b.program_version.to_le_bytes());
    put(&mut d, s::GENESIS_TS, &GENESIS.to_le_bytes());
    put(&mut d, s::DRAND_GENESIS, &b.drand_genesis.to_le_bytes());
    put(&mut d, s::QUICKNET_PK_HASH, &b.quicknet_pk_hash);
    for (o, v) in [
        (s::BELL_SECS, b.bell_secs),
        (s::JOIN_CLOSE_BELL, b.join_close_bell),
        (s::END_BELL, b.end_bell),
        (s::DRAND_PERIOD, b.drand_period),
        (s::REVEAL_WINDOW, b.reveal_window),
        (s::WINDOW_NEXT, b.reveal_window),
        (s::WINDOW_FROM_BELL, u32::MAX),
        (s::SEED_MARGIN, b.seed_margin),
        (s::ARCHIVE_AFTER, knob("ARCHIVE", ARCHIVE_AFTER as f64) as u32),
        (s::MIN_REVEAL_PRIORITY_MILLI, b.min_reveal_priority_milli),
        (s::REVEAL_CU_LIMIT, b.reveal_cu_limit),
        (s::REVEAL_LOADED_LIMIT, b.reveal_loaded_limit),
        (s::DEFENCE_CAP_MILLI, b.defence_cap_milli),
        (s::THETA_SWITCH_SECS, b.theta_switch_secs),
        (s::CLASH_CLOSE_GRACE, b.clash_close_grace),
        (s::CAMP_REGROW_BELLS, b.camp_regrow_bells),
        (s::DORMANT_AFTER_SECS, b.dormant_after_secs),
        (s::RELEASE_AFTER_SECS, b.release_after_secs),
    ] {
        put(&mut d, o, &v.to_le_bytes());
    }
    put(&mut d, s::THETA_EARLY_BPS, &b.theta_early_bps.to_le_bytes());
    put(&mut d, s::THETA_LATE_BPS, &b.theta_late_bps.to_le_bytes());
    put(&mut d, SEASON_CQ_OFFSET, &cq);
    d
}

/// A world of the `n` innermost provinces, nobody marching. Ring 3 is
/// settled, in a larger world also the rings after it: the keeper looks at
/// the provinces up to three rings around a settled one. (One that somebody
/// else opened further out it learns from the feed; this world's provinces
/// were all there before the first transaction.)
fn chain(n: usize, orders: u32) -> Chain {
    let program = Address::new_from_array([0x5f; 32]);
    let at = Addresses::new(program, SEASON);
    let mut accounts = HashMap::new();
    let mut provinces = vec![];
    let mut open = |k: Address, d: Vec<u8>| accounts.insert(k, testkit::acct(program, d));
    let short = |magic: &[u8; 8], size: usize| {
        let mut d = vec![0u8; size];
        put(&mut d, 0, magic);
        put(&mut d, l::sh::SEASON_ID, &SEASON.to_le_bytes());
        d
    };
    let mut rings = 0u16;
    let last = (0..).find(|r| 3 * r * (r + 1) >= n - 1).expect("a ring") as u16;
    while provinces.len() < n || rings <= u16::from(S1_DEVNET_WORLD4.base.genesis_ring) {
        for c in ring_provinces(u32::from(rings)) {
            if provinces.len() < n {
                let mut d = testkit::province_v2(c.p as i16, c.q as i16, 0);
                let settled = rings == 3 || (4..=last.saturating_sub(3)).contains(&rings);
                d[l::province::N_SITES_USED] = u8::from(settled);
                let k = at.province(c.p, c.q);
                open(k, d);
                provinces.push(k);
            }
        }
        let mut d = short(magic::RING_SEED, size::RING_SEED);
        put(&mut d, l::ring_seed::D, &rings.to_le_bytes());
        d[l::ring_seed::STATUS] = l::ring_seed::STATUS_SEEDED;
        open(at.ring_seed(rings), d);
        rings += 1;
    }
    let mut d = short(magic::FRONTIER, size::FRONTIER);
    put(&mut d, l::frontier::RINGS_OPENED, &rings.to_le_bytes());
    let count = (n as u32).to_le_bytes();
    put(&mut d, l::frontier::PROVINCES_OPENED, &count);
    open(at.frontier(), d);
    for region in 0..abi::REGIONS {
        let mut d = short(magic::BEACON_LOG, size::BEACON_LOG);
        d[l::beacon_log::REGION] = region;
        open(at.beacon_log(region), d);
    }
    open(at.season, season(rings - 1));
    let mut rent = wallet(1);
    rent.data = [
        &RENT_PER_BYTE.to_le_bytes()[..],
        &1f64.to_le_bytes()[..],
        &[0],
    ]
    .concat();
    rent.owner = fclient::rent::sysvar_owner();
    accounts.insert(fclient::rent::rent_sysvar(), rent);
    Chain {
        t0: Instant::now(),
        rng: StdRng::seed_from_u64(n as u64 + knob("SEED", 0.0) as u64 * 1_000),
        program,
        accounts,
        provinces,
        flying: BTreeMap::new(),
        sent: 0,
        orders,
        ordered: 0,
        landed: HashMap::new(),
        history: vec![],
        place: HashMap::new(),
        hashes: HashMap::new(),
        recent: HashMap::new(),
        bursts: HashMap::new(),
        herald: (0, false, Duration::ZERO),
        calls: BTreeMap::new(),
        writes: BTreeMap::new(),
        marks: vec![],
        kinds: BTreeMap::new(),
        through: vec![],
        fed: false,
        seen: false,
        refuses: Duration::ZERO,
        flaky: HashSet::new(),
        reads: 0,
        opened: vec![],
        looked: vec![],
    }
}

/// World 4's `keeper.toml` without the two lines that parked money.
fn config(program: Address) -> KeeperConfig {
    let mut c = KeeperConfig::new(program, SEASON, Address::new_from_array([0xbe; 32]));
    c.rpc = vec![URL.into()];
    c.feed = FeedSource::Rpc;
    if knob("SHARED", 0.0) > 0.0 {
        c.rpc_feed_gap_ms = Some(1);
    }
    c.rpc_min_gap_ms = Some(400);
    c.reveal_pool = 150;
    c.delay_pool = 32;
    c.funders = 4;
    c.r99_reveals = 150;
    c.delay_floor = 50_000_000;
    c.lazy_provinces = true;
    c.provinces_reach = 3;
    let mut roles = vec![
        "beacon",
        "archive",
        "rings",
        "fold",
        "tickets",
        "reveal",
        "settle-departure",
        "gather",
        "resolve",
        "skip",
        "settle",
        "close",
        "claims",
    ];
    if PLAYABLE_LANE {
        roles.extend([
            "wide-tickets",
            "expeditions",
            "wide-resolve",
            "territory",
            "research",
        ]);
    }
    c.roles = roles.into_iter().map(String::from).collect();
    c
}

/// A keeper over `node` with [`FakeSigner`] payers, every wallet full.
fn keeper(node: &Arc<Node>) -> Keeper<ClusterPort, Drand, FakeSigner> {
    let cfg = config(node.chain().program);
    let pacer = clusterfeed::pacer(&cfg);
    let mut port = ClusterPort::from_config(&cfg, URL, &pacer).unwrap();
    port.port.rpc.wire = Some(node.clone());
    let feed = port.feed.as_mut().expect("a polled feed").get_mut();
    feed.poll.rpc.wire = Some(node.clone());
    let journal = Journal::open(std::path::Path::new(":memory:")).unwrap();
    let drand = Drand(node.clone());
    let mut k =
        Keeper::with_payer_keys(cfg, port, drand, Some(journal), FakeSigner::payer).unwrap();
    k.rounds.unchecked = true;
    let pools = &k.payers;
    for (keys, each) in [
        (&pools.funders.keys, 100_000_000_000),
        (&pools.reveal.keys, (pools.reveal.floor as f64 * knob("WALLETS", 1.5)) as u64),
        (&pools.delay.keys, (pools.delay.floor as f64 * knob("WALLETS", 1.5)) as u64),
    ] {
        for w in keys {
            let at = w.pubkey();
            node.chain().accounts.insert(at, wallet(each));
        }
    }
    k
}

// ------------------------------------------------------------ a run

/// The keeper's process: `main.rs`'s loop.
struct Run {
    node: Arc<Node>,
    k: Keeper<ClusterPort, Drand, FakeSigner>,
    /// When each pass (a tick that was not idle) began and how long it took.
    passes: Vec<(Duration, Duration)>,
    sending: Vec<Duration>,
    spent: BTreeMap<&'static str, u64>,
    /// What the longest pass spent its time on ([`crate::TickReport`]).
    longest: Vec<(&'static str, u64, u64)>,
    /// Ticks that ended in an error, by its first words.
    errors: BTreeMap<String, u64>,
    /// Ticks that read a part of a long history and settled nothing.
    chunks: u64,
    /// The most turns between the first and the last province in a catch-up.
    apart: u32,
}

impl Run {
    async fn start(provinces: usize, orders: u32) -> Run {
        let node = Arc::new(Node(Mutex::new(chain(provinces, orders))));
        let mut k = keeper(&node);
        k.start().await.unwrap();
        Run {
            node,
            k,
            passes: vec![],
            sending: vec![],
            spent: BTreeMap::new(),
            longest: vec![],
            errors: BTreeMap::new(),
            chunks: 0,
            apart: 0,
        }
    }

    /// Ticks until `at`.
    async fn until(&mut self, at: Duration) {
        let mut iv = tokio::time::interval(Duration::from_millis(100));
        iv.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            iv.tick().await;
            let began = self.node.now();
            if began >= at {
                return;
            }
            {
                let mut c = self.node.chain();
                (c.fed, c.seen) = (false, false);
            }
            let mut phases = vec![];
            let sent = self.node.chain().sent;
            match self.k.tick().await {
                Ok(r) if r.idle => continue,
                Ok(r) => phases = r.phases,
                Err(e) if e.contains("reading the history in chunks") => self.chunks += 1,
                Err(e) => {
                    let words: Vec<&str> = e.split_whitespace().take(4).collect();
                    *self.errors.entry(words.join(" ")).or_default() += 1;
                }
            }
            let took = self.node.now() - began;
            for p in &phases {
                *self.spent.entry(p.0).or_default() += p.1;
            }
            if self.passes.iter().all(|p| p.1 < took) {
                self.longest = phases;
            }
            if self.node.chain().sent > sent {
                self.sending.push(began);
            }
            self.passes.push((began, took));
        }
    }

    /// Gives every funder `each`; 0 takes the turn wallets' money, too.
    fn pay(&self, each: u64) {
        let pools = &self.k.payers;
        let mut c = self.node.chain();
        for w in &pools.funders.keys {
            c.accounts.insert(w.pubkey(), wallet(each));
        }
        if each == 0 {
            for w in &pools.delay.keys {
                c.accounts.insert(w.pubkey(), wallet(0));
            }
        }
    }

    /// Turns the world is behind at `at`: 1 at the least, 2 right after a
    /// turn has ended.
    fn lag(&self, at: Duration) -> usize {
        let settled = self.node.chain().through.partition_point(|t| *t <= at);
        (at.as_secs() / TURN.as_secs()) as usize - settled
    }

    /// Lets the keeper catch up from now on: turns behind, now and every ten
    /// minutes until at most two are left (or `hours` are over).
    async fn catches_up(&mut self, hours: usize) -> Vec<usize> {
        let back = self.node.now();
        let mut behind = vec![self.lag(back)];
        while behind[behind.len() - 1] > 2 && behind.len() <= hours * 6 {
            let at = back + TURN * behind.len() as u32;
            self.until(at).await;
            behind.push(self.lag(at));
            self.apart = self.apart.max(self.apart_now());
        }
        behind
    }

    /// Turns between the first and the last province.
    fn apart_now(&self) -> u32 {
        let c = self.node.chain();
        let next = |k: &Address| u32_at(&c.accounts[k].data, l::province::RESOLVED_NEXT);
        let first = c.provinces.iter().map(next).max().expect("provinces");
        first - c.provinces.iter().map(next).min().expect("provinces")
    }

    /// How long after its end each of `turns` was settled in every
    /// province, shortest first (still open: so far).
    fn settled_after(&self, turns: Range<usize>) -> Vec<Duration> {
        let now = self.node.now();
        let c = self.node.chain();
        let mut v: Vec<Duration> = turns
            .map(|b| c.through.get(b).copied().unwrap_or(now) - end_of(b))
            .collect();
        v.sort_unstable();
        v
    }

    /// How long after each anchor landed the marches of its turn could be
    /// revealed, shortest first (not yet: so far).
    fn revealed_after(&self) -> Vec<Duration> {
        let now = self.node.now();
        let c = self.node.chain();
        let mut v = c.looked.clone();
        v.extend(c.opened.iter().map(|at| now - *at));
        v.sort_unstable();
        v
    }

    /// No pass ended in an error, and every march could be revealed in time.
    fn check(&self) {
        assert!(self.errors.is_empty(), "{:?}", self.errors);
        let reveals = self.revealed_after();
        assert!(reveals[reveals.len() - 1] + TO_LAND < WINDOW, "{reveals:?}");
    }

    /// What the whole run cost, per turn of the clock.
    fn report(&self, name: &str) {
        let now = self.node.now();
        let c = self.node.chain();
        let mut passes: Vec<Duration> = self.passes.iter().map(|p| p.1).collect();
        passes.sort_unstable();
        let turns = now.as_secs_f64() / TURN.as_secs_f64();
        let a_turn = |n: u64| format!("{:.1}", n as f64 / turns);
        say(&format!(
            "{name}: {} passes, {}",
            passes.len(),
            spread(&passes)
        ));
        let longest: Vec<String> = self
            .longest
            .iter()
            .filter(|p| p.1 >= 1000)
            .map(|(name, ms, _)| format!("{name} {} s", ms / 1000))
            .collect();
        say(&format!("  the longest pass: {}", longest.join(", ")));
        let calls: Vec<String> = c
            .calls
            .iter()
            .map(|(m, (n, busy))| format!("{m} {} (429: {})", a_turn(*n), a_turn(*busy)))
            .collect();
        say(&format!("  calls a turn: {}", calls.join(", ")));
        let writes: Vec<String> = c
            .writes
            .iter()
            .filter(|w| *w.0 != Ix::Harvest)
            .map(|(ix, (n, bad, txs))| {
                let (n, txs, bad) = (a_turn(*n), a_turn(*txs), a_turn(*bad));
                format!("{ix:?} {n} in {txs} (refused: {bad})")
            })
            .collect();
        say(&format!(
            "  transactions a turn: {} sent, {} landed ({} of them top-ups), and {} orders of players; instructions: {}",
            a_turn(c.sent),
            a_turn(c.landed.len() as u64 - u64::from(c.ordered)),
            a_turn((c.landed.len() - c.history.len()) as u64),
            c.orders,
            writes.join(", ")
        ));
        say(&format!(
            "  passes that only read the history: {}, that ended in an error: {:?}",
            self.chunks, self.errors
        ));
        drop(c);
        say(&format!(
            "  a march could be revealed after {} (its window: {} s)",
            spread(&self.revealed_after()),
            WINDOW.as_secs()
        ));
    }
}

/// p50, p90 and the largest of sorted `v`, in seconds.
fn spread(v: &[Duration]) -> String {
    let at = |pct: usize| v[(v.len() - 1) * pct / 100].as_secs();
    format!("p50 {} s, p90 {} s, most {} s", at(50), at(90), at(100))
}

/// Says `line` past the test harness's capture: the numbers of a run are
/// worth a few lines of CI's log when it passes, too.
fn say(line: &str) {
    use std::io::Write as _;
    let _ = writeln!(std::io::stderr(), "{line}");
}

/// World 4 fell behind at 66 provinces. A world of 67 is settled turn by
/// turn, each one within a turn and a half, with its archives.
#[tokio::test(start_paused = true)]
async fn fkc_pace_67_provinces_are_settled_every_turn() {
    let mut r = Run::start(67, ORDERS).await;
    r.until(TURN * 18).await;
    r.report("67 provinces for 3 h");
    let after = r.settled_after(1..16);
    say(&format!("  turns settled after {}", spread(&after)));
    assert!(after[after.len() - 1] < TURN * 3 / 2, "{after:?}");
    r.check();
}

/// The keeper stops for 100 turns and goes on. It reads the 3,000 orders of
/// that time first, then it settles the turns many times faster than new ones
/// come, and it opens no reveal window it could miss.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_stop_of_100_turns_is_caught_up() {
    let mut r = Run::start(67, ORDERS).await;
    r.until(TURN * 3).await;
    tokio::time::sleep(TURN * 100).await;
    // (eight hours: three times the clock's pace)
    let behind = r.catches_up(8).await;
    assert!(behind[0] >= 100, "{behind:?}");
    r.report("67 provinces, a stop of 100 turns");
    let took = behind.len() - 1;
    say(&format!("  turns behind, every 10 min: {behind:?}"));
    say(&format!("  settled an hour: {}", (100 + took) * 6 / took));
    say(&format!(
        "  the first and the last province: at most {} turns apart",
        r.apart
    ));
    assert!(behind[took] <= 2, "{behind:?}");
    // (no province waits until the others are done)
    assert!(r.apart <= 75, "{}", r.apart);
    r.check();
}

/// Others take their part of the node's ten calls, and not always the same.
/// The keeper makes nearly as many as they leave, and few in vain. In the
/// last part they leave nothing in the first ten seconds of every minute:
/// that must not teach the keeper a smaller share.
#[tokio::test(start_paused = true)]
async fn fkc_pace_the_keeper_finds_its_share_of_the_node() {
    let cfg = config(Address::new_from_array([0x5f; 32]));
    let pacer = clusterfeed::pacer(&cfg).expect("a public node");
    let method = "sendTransaction";
    let mut taken: VecDeque<Instant> = VecDeque::new();
    let t0 = Instant::now();
    for (others, burst, least) in [(2, 0, 85), (5, 0, 85), (0, 0, 80), (1, 10, 70)] {
        let (mut calls, mut busy) = (0, 0);
        let end = Instant::now() + TURN * 2;
        while Instant::now() < end {
            pacer.turn_for(method).await;
            let now = Instant::now();
            taken.retain(|t| now - *t < LIMIT_FOR);
            let left = (now - t0).as_secs() % 60 >= burst;
            let takes = left && taken.len() + others < LIMIT;
            tokio::time::sleep(Duration::from_millis(200)).await;
            if takes {
                taken.push_back(now);
                calls += 1;
                pacer.ok_for(method).await;
            } else {
                busy += 1;
                pacer.throttled_method(method, Some(LIMIT_FOR)).await;
            }
        }
        let left = (LIMIT - others) * 2 * (60 - burst as usize);
        say(&format!(
            "others take {others} of {LIMIT}, and all for {burst} s a minute: {calls} of {left} calls in 20 min, {busy} times 429"
        ));
        let most = 20 + 2 * burst;
        assert!(calls * 100 >= left * least, "{calls} of {left}");
        assert!(busy <= most, "{busy}");
    }
}

/// What World 4 came to: the wallets are empty, and hours later somebody
/// pays. By then the anchors of all the turns in between are waiting. Sent
/// at once, they opened their windows for minutes before the first march
/// could be revealed.
#[tokio::test(start_paused = true)]
async fn fkc_pace_wallets_filled_after_hours_open_no_window_in_vain() {
    let mut r = Run::start(67, ORDERS).await;
    r.until(TURN * 3).await;
    r.pay(0);
    r.until(TURN * 24).await;
    r.pay(20_000_000_000);
    let behind = r.catches_up(3).await;
    assert!(behind[0] >= 20, "{behind:?}");
    r.report("67 provinces, 21 turns without money");
    say(&format!("  turns behind, every 10 min: {behind:?}"));
    assert!(behind[behind.len() - 1] <= 2, "{behind:?}");
    r.check();
}

/// A catch-up on a node in trouble: for ten minutes it refuses every
/// transaction, and later a read now and then. Turns settle later, and no
/// march is lost.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_catch_up_on_a_failing_node_loses_no_march() {
    let mut r = Run::start(67, ORDERS).await;
    r.until(TURN * 3).await;
    tokio::time::sleep(TURN * 30).await;
    {
        let back = r.node.now();
        let mut c = r.node.chain();
        let at = Addresses::new(c.program, SEASON);
        c.refuses = back + TURN;
        c.flaky = (0..36u32)
            .flat_map(|b| (0..abi::REGIONS).map(move |r| (b, r)))
            .map(|(b, r)| at.anchor(b, r))
            .collect();
    }
    let behind = r.catches_up(4).await;
    r.report("67 provinces, a stop of 30 turns and a failing node");
    say(&format!("  turns behind, every 10 min: {behind:?}"));
    assert!(behind[behind.len() - 1] <= 2, "{behind:?}");
    let reads = r.node.chain().reads;
    assert!(reads > 3, "{reads}");
    r.check();
}

/// How long a stop takes to catch up, by its length (some minutes; run it by
/// name with `--ignored`). Beyond 256 turns the anchors are posted behind
/// the scan window.
#[tokio::test(start_paused = true)]
#[ignore = "a table to read, not a check"]
async fn table_of_stops() {
    for (turns, orders) in [(300, 0), (761, 0), (300, ORDERS)] {
        let mut r = Run::start(67, orders).await;
        r.until(TURN * 3).await;
        tokio::time::sleep(TURN * turns).await;
        let back = r.node.now();
        let mut hours = 0;
        while r.lag(back + TURN * 6 * hours) > 2 && hours < 24 {
            hours += 1;
            r.until(back + TURN * 6 * hours).await;
        }
        r.report(&format!(
            "67 provinces, {orders} orders a turn, a stop of {turns} turns"
        ));
        say(&format!("  caught up after {hours} hours"));
    }
}

/// The same figures over world sizes (a few minutes; run it by name with
/// `--ignored`).
#[tokio::test(start_paused = true)]
#[ignore = "a table to read, not a check"]
async fn table_of_world_sizes() {
    for provinces in [37, 67, 134, 200, 400] {
        let mut r = Run::start(provinces, ORDERS).await;
        r.until(TURN * 18).await;
        r.report(&format!("{provinces} provinces for 3 h"));
        let after = r.settled_after(1..16);
        say(&format!("  turns settled after {}", spread(&after)));
        say(&format!("  turns behind at the end: {}", r.lag(TURN * 18)));
    }
}

/// How many orders a turn a world of 67 provinces can take (a minute or
/// two; run it by name with `--ignored`).
#[tokio::test(start_paused = true)]
#[ignore = "a table to read, not a check"]
async fn table_of_orders() {
    for orders in [0, 30, 60, 120, 240] {
        let mut r = Run::start(67, orders).await;
        r.until(TURN * 18).await;
        r.report(&format!("67 provinces, {orders} orders a turn, for 3 h"));
        let after = r.settled_after(1..16);
        say(&format!("  turns settled after {}", spread(&after)));
        say(&format!("  turns behind at the end: {}", r.lag(TURN * 18)));
    }
}

/// Measuring only: one line for the settings given on the command line.
#[tokio::test(start_paused = true)]
#[ignore = "a line to read, not a check"]
async fn sweep_line() {
    let (n, orders) = (knob("P", 37.0) as usize, knob("O", 0.0) as u32);
    let (hours, stop) = (knob("H", 5.0) as u32, knob("STOP", 0.0) as u32);
    let mut r = Run::start(n, orders).await;
    let mid = |v: &mut Vec<f64>, part: f64| {
        v.sort_by(f64::total_cmp);
        v.get((v.len() as f64 * part) as usize).copied().unwrap_or(-1.0)
    };
    let mut line = String::new();
    if stop > 0 {
        r.until(TURN * 3).await;
        tokio::time::sleep(TURN * stop).await;
        let back = r.node.now();
        let mut steps = vec![];
        for i in 1..=6 * hours {
            r.until(back + TURN * i).await;
            steps.push(r.lag(back + TURN * i));
            if steps[steps.len() - 1] <= 2 {
                break;
            }
        }
        line += &format!("stop {stop}: {} steps {steps:?} | ", steps.len());
    } else {
        r.until(TURN * 6 * hours).await;
        let after = r.settled_after(1..6 * hours as usize - 2);
        line += &format!("settled after {} | ", spread(&after));
    }
    let now = r.node.now();
    let turns = now.as_secs_f64() / TURN.as_secs_f64();
    let mut gaps: Vec<f64> =
        r.sending.windows(2).map(|w| (w[1] - w[0]).as_secs_f64()).collect();
    line += &format!(
        "passes/h {:.1} p50 {:.0} p90 {:.0} | ",
        r.sending.len() as f64 * 6.0 / turns,
        mid(&mut gaps, 0.5),
        mid(&mut gaps, 0.9)
    );
    let c = r.node.chain();
    let sum: u64 = c.calls.values().map(|v| v.1).sum();
    line += &format!("429 a turn {:.1}:", sum as f64 / turns);
    for (m, (all, busy)) in &c.calls {
        line += &format!(" {m} {:.1}/{:.1}", *busy as f64 / turns, *all as f64 / turns);
    }
    line += &format!(" | sent {:.1} | lands after", c.sent as f64 / turns);
    for ix in [Ix::PostAnchorMulti, Ix::PostSeed, Ix::FoldOccupancy, Ix::PostBeacon, Ix::SkipQuiet] {
        let mut v: Vec<f64> = c
            .marks
            .iter()
            .filter(|m| m.1 == ix)
            .filter_map(|m| {
                let i = r.passes.partition_point(|p| p.0 + Duration::from_millis(600) <= m.0);
                (i > 0).then(|| (m.0 - r.passes[i - 1].0).as_secs_f64())
            })
            .collect();
        line += &format!(" {ix:?} {:.0}", mid(&mut v, 0.5));
    }
    let kinds: Vec<String> = c
        .kinds
        .iter()
        .map(|(k, n)| format!("{k:?} {:.1} ({:.0} keys)", n.0 as f64 / turns, n.1 as f64 / n.0 as f64))
        .collect();
    drop(c);
    line += &format!(" | reveal {}", spread(&r.revealed_after()));
    let spent: Vec<String> =
        r.spent.iter().map(|(k, ms)| format!("{k} {:.0}", *ms as f64 / 1000.0 / turns)).collect();
    line += &format!(" | s a turn: {} | reads a turn: {}", spent.join(", "), kinds.join(", "));
    say(&format!("SWEEP {} | {line}", std::env::var("NAME").unwrap_or_default()));
}
