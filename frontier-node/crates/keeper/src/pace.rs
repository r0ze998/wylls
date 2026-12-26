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
//! The node runs the writes of this world by the program's own rules (order,
//! windows, places, who pays an account's rent and who gets it back) and
//! panics at any it does not need. Anchors fall due for the archive one hour
//! after they were posted instead of 48, so a run of three hours has archives
//! and closes in it, too.
//!
//! Players send [`ORDERS`] orders a turn, also while the keeper stands
//! still, and it reads every transaction of the program, one call each. One
//! order in five is a march ([`March`]); for the others it has nothing to do.
//!
//! Three villages of a nation always march together, to the same place in the
//! same turn. Each march must be revealed within [`WINDOW`] of its turn's
//! anchor, or it loses half its troops; the node refuses a Reveal that comes
//! later or names another place than the program would, and panics at one
//! that comes before the anchor (it would give the plan away). It panics at
//! an anchor, too, that is sent before the keeper has read of every march
//! that arrives in its turn: it would open their windows without knowing of
//! them. What follows a Reveal is left out: the clash and the way home cost a
//! march about five more transactions, which have hours.
//!
//! No key and no socket: the payers are [`FakeSigner`]s, and nobody checks
//! the beacons [`Drand`] serves (`Rounds::unchecked`). They open no seal, so
//! the keeper finds the plan of each march in its journal, as after a
//! restart. One that is to die and start again ([`Run::dies`]) keeps the
//! history it has read in a directory of its own; the others write no file.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque};
use std::ops::Range;
use std::path::{Path, PathBuf};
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
use fclient::decode::ArrivalSlot;
use fclient::http::Response;
use fclient::ix::region_of;
use fclient::play::{self, Target};
use fclient::ports::{
    Account, Beacon, ChainInfo, ChainPort, ClockSysvar, Cursor, DrandPort, PortError, Signature,
};
use fclient::rpc::{account_json, Wire, WireResponse};
use fclient::seal::{self, Plain};
use fclient::{tx, Transaction};
use frontier_abi::ix as body;
use frontier_abi::log::{write_body, write_tail, Kind};
use frontier_abi::tags::Ix;
use frontier_abi::v2::presets::{S1_DEVNET_WORLD4, SEASON_CQ_OFFSET};
use permutation_rules::frontier::clash::SlotEntry;
use permutation_rules::frontier::geometry::{locate, ring_provinces, ProvinceCoord};
use permutation_rules::hex::Hex;

use crate::clusterfeed::{self, ClusterPort, StoreOpened};
use crate::config::{FeedSource, KeeperConfig, PLAYABLE_LANE};
use crate::engine::StepReport;
use crate::journal::{Attempt, Journal};
use crate::testkit::{self, put, FakeSigner};
use crate::Keeper;

const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;

const URL: &str = "https://node.invalid";
const SEASON: u64 = 4;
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
/// The program's `archive_after` in a world that begins with the test: the
/// archives are a part of the keeper's work, and 48 hours are too long to
/// wait for them.
const ARCHIVE_AFTER: i64 = 3_600;
/// How many turns old the worlds are in which a keeper dies
/// ([`Run::mortal`]): in one of four days the next keeper finds the anchors of
/// two days and has to look for the older ones' caches.
const AGES: [u32; 2] = [0, 600];
/// A march is revealed this long after its turn's anchor landed, or it loses
/// half its troops.
const WINDOW: Duration = Duration::from_secs(S1_DEVNET_WORLD4.base.reveal_window as u64);
/// The last Reveal of a run must land this long before its window closes.
const TO_SPARE: Duration = Duration::from_secs(30);

/// Players' orders in a turn: 4,320 a day. (World 4 saw 193 in two days.)
const ORDERS: u32 = 30;
/// Villages that march together.
const TOGETHER: usize = 3;
/// From the middle of a province ([`MIDDLE`]) to the next one: nine steps
/// east.
const WAY: [u8; 9] = [0; 9];
const MIDDLE: u8 = 30;

/// The node's limit: this many calls of one method in this long.
const LIMIT: usize = 10;
const LIMIT_FOR: Duration = Duration::from_secs(10);

fn knob(name: &str, or: usize) -> usize {
    std::env::var(name)
        .ok()
        .map_or(or, |v| v.parse().expect("a number"))
}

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

/// The most transactions one pull of the herald takes (`--pull-max`).
const PULL_MAX: usize = 50;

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

/// The slot at the world's start, so that the copy's own comes before now.
static BASE: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(SLOT0);

fn slot_at(at: Duration) -> u64 {
    BASE.load(std::sync::atomic::Ordering::Relaxed) + at.as_millis() as u64 / SLOT_MS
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

/// How many accounts a transaction writes, its payer aside.
fn wrote(wire: &[u8]) -> usize {
    let m = tx::from_wire(wire).expect("a transaction").message;
    let reads = m.header.num_readonly_signed_accounts + m.header.num_readonly_unsigned_accounts;
    m.account_keys.len() - usize::from(reads) - 1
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

/// A `Program data:` line of the program about a host or a province.
fn record(kind: Kind, bell: u32, key: u64, payload: &[u8]) -> String {
    let mut b = [0u8; 512];
    let n = write_body(kind, bell, &key.to_le_bytes(), payload, &mut b).expect("its widths");
    let n = write_tail(&[], &mut b, n).expect("room");
    fclient::log::log_line(&b[..n])
}

// ------------------------------------------------------------ the chain

/// An army that leaves its village for the province to the east.
struct March {
    holding: Address,
    /// (its number in the host's id is the march's place in
    /// [`Chain::marches`])
    host: u64,
    nation: u8,
    troops: u32,
    home: (i32, i32),
    arrive: u32,
    /// The plan in its seal, and its salt.
    plain: [u8; 37],
    salt: [u8; 32],
    left: bool,
    /// Whether the keeper has read of it.
    told: bool,
    /// When its Reveal landed.
    revealed: Option<Duration>,
    /// When the army was at home again.
    home_at: Option<Duration>,
    /// What became of its Reveals, for [`Run::report`].
    tries: Vec<(Duration, String)>,
}

impl March {
    /// Where the anchor of its arrival is posted.
    fn region(&self) -> u8 {
        let p = seal::unpack(&self.plain);
        region_of(p.dest_p.into(), p.dest_q.into())
    }

    fn departed(&self, bell: u32) -> String {
        let sealed = [0x5a; seal::SEAL_LEN]; // (nobody opens it)
        let commit = seal::commit(&self.plain, &self.salt);
        let mut x = vec![];
        x.extend(self.home.0.to_le_bytes());
        x.extend(self.home.1.to_le_bytes());
        x.push(MIDDLE);
        for n in [bell, self.arrive, self.troops] {
            x.extend(n.to_le_bytes());
        }
        x.extend([0; 10]); // (stamina, tip)
        x.extend(seal::seal_root(&commit, &seal::ct_hash(&sealed)));
        x.extend(commit);
        x.extend(sealed);
        record(Kind::DEPART, bell, self.host, &x)
    }
}

/// A landed transaction.
struct Landed {
    at: Duration,
    slot: u64,
    /// `(instruction, custom code)` when it failed.
    err: Option<(usize, u32)>,
    /// The program's records.
    said: Vec<String>,
    wire: Vec<u8>,
    /// `getTransaction`'s own answer.
    real: Option<Value>,
}

impl Landed {
    fn err_json(&self) -> Value {
        if let Some(r) = &self.real {
            return r["meta"]["err"].clone();
        }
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

/// This world's herald, which reads the history from the same address.
#[derive(Default)]
struct Herald {
    /// How many transactions it has read, and up to which its pull goes.
    read: usize,
    to: usize,
    /// How many accounts each one of the pull wrote that are not read yet.
    wrote: VecDeque<usize>,
    /// It asks nothing until then.
    free: Duration,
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
    /// Players' orders in a turn, evenly spread; how many of them (the first
    /// ones) are marches; how many orders there were.
    orders: u32,
    marching: u32,
    ordered: u32,
    archive_after: i64,
    /// The provinces with a neighbour to the east.
    homes: Vec<(i32, i32)>,
    marches: Vec<March>,
    /// Of so many marches the keeper's journal has the plan.
    known: usize,
    /// What the running transaction (before all, the first) has logged.
    said: Vec<String>,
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
    herald: Herald,
    /// `(calls, 429s)` per method.
    calls: BTreeMap<String, (u64, u64)>,
    /// `(landed, failed, transactions with one)` per instruction.
    writes: BTreeMap<Ix, (u64, u64, u64)>,
    /// How often the program answered with this code.
    codes: BTreeMap<(Ix, u32), u64>,
    /// When every province had passed turn 0, 1, 2, …
    through: Vec<Duration>,
    /// Whether the keeper has read the history in this pass, and then the
    /// provinces.
    fed: bool,
    seen: bool,
    /// The node refuses transactions until then ([`Self::fault`]).
    refuses: Duration,
    /// Meanwhile it answers no read of the history.
    deaf: Range<Duration>,
    /// Every third read that names one of these fails, between the keeper's
    /// read of the history and of the provinces; how many there were.
    flaky: HashSet<Address>,
    reads: u64,
    /// How much later than usual every transaction lands.
    slow: Duration,
    /// The keeper has a node of its own, a paid plan: fifty calls a second and
    /// five transactions, and nobody beside it.
    own: bool,
    /// So many more of a public node's sends than [`METHODS`] says are taken by
    /// others.
    busy: usize,
    /// How much later still the anchors of one turn do.
    late: (u32, Duration),
    /// For how long after its anchor the Reveals of one turn's marches get
    /// lost.
    lost: (u32, Duration),
    /// When each anchor landed, by turn and region.
    opened: Vec<((u32, u8), Duration)>,
    asked: Duration,
    taken: u64,
    /// The real program, and the lengths of it and its data.
    svm: Option<litesvm::LiteSVM>,
    /// What else happened, by its words.
    others: BTreeMap<String, u64>,
    /// Nobody is limited: the history the last keeper has read already.
    free: bool,
    /// The most compute units and loaded bytes, of the asked ones, by kind.
    most: BTreeMap<String, (u64, u64, u64, u64)>,
}

impl Chain {
    /// The marches that wait for their Reveal, once the turn opened last has
    /// all its anchors.
    fn unrevealed(&self) -> usize {
        let Some(&((turn, _), _)) = self.opened.last() else {
            return 0;
        };
        let anchors = self.opened.iter().filter(|o| o.0 .0 == turn);
        if anchors.count() < usize::from(abi::REGIONS) {
            return 0;
        }
        let waits = |m: &&March| m.left && m.arrive == turn && m.revealed.is_none();
        self.marches.iter().filter(waits).count()
    }

    /// Takes in every transaction whose time has come. (The orders of the
    /// next two turns are made already: a march's plan is in the keeper's
    /// journal before the march has left.)
    fn advance(&mut self) {
        let now = self.t0.elapsed();
        while TURN * self.ordered < (now + TURN * 2) * self.orders {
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
        let mut ix = Instruction {
            program_id: self.program,
            accounts: vec![AccountMeta::new(player.pubkey(), true)],
            data: vec![Ix::Harvest.tag()],
        };
        if n % self.orders < self.marching {
            let i = self.marches.len();
            let m = self.march(i, at);
            ix.accounts.push(AccountMeta::new(m.holding, false));
            ix.data = vec![Ix::Depart.tag()];
            ix.data.extend((i as u32).to_le_bytes());
            self.marches.push(m);
        }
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

    /// March `i`, which leaves at `at` and arrives one to three turns later.
    /// Each three start from another province, and when all had their turn it
    /// is another nation's, so no more than one three of a nation meets.
    fn march(&mut self, i: usize, at: Duration) -> March {
        let three = i / TOGETHER;
        let (round, home) = (
            three / self.homes.len(),
            self.homes[three % self.homes.len()],
        );
        let (nation, site) = ((round % 6) as u8, ((i + TOGETHER * round) % 12) as u8);
        let host = addr::host_id(home.0, home.1, site, 0, i as u32).expect("a host");
        let holding = Addresses::new(self.program, SEASON).holding(home.0, home.1, site);
        let village = || {
            let mut d = testkit::holding(nation, 0, (0, host, 0, 0, [0; 32]));
            let owner = sha(&[b"citizen", holding.as_ref()]);
            put(&mut d, l::holding::OWNER_CITIZEN, &owner);
            testkit::acct(self.program, d)
        };
        self.accounts.entry(holding).or_insert_with(village);
        let arrive = (at.as_secs() / TURN.as_secs()) as u32 + 1 + three as u32 % 3;
        let from = ProvinceCoord::new(home.0, home.1).centre();
        let (to, tile) = locate(Hex::new(from.q + WAY.len() as i32, from.r));
        assert_eq!((to.p, to.q), (home.0 + 1, home.1));
        March {
            holding,
            host,
            nation,
            troops: [2_000, 3_000, 1_000][i % TOGETHER],
            home,
            arrive,
            plain: seal::pack(&Plain {
                version: 1,
                host_id: host,
                arrive_bell: arrive,
                dest_p: to.p as i16,
                dest_q: to.q as i16,
                dest_tile: tile,
                stance: 1,
                path_len: WAY.len() as u8,
                path: seal::path_of(&WAY),
                ..Plain::default()
            }),
            salt: sha(&[b"salt", &host.to_le_bytes()]),
            left: false,
            told: false,
            revealed: None,
            home_at: None,
            tries: vec![],
        }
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
        let mut failed = None;
        let real = if self.svm.is_some() {
            match self.run_real(&c, t, &wire) {
                Some(r) => Some(r),
                None => return,
            }
        } else {
            let fee = tx::fee_lamports(m);
            match self.accounts.get_mut(&c.payer) {
                Some(p) if p.lamports >= fee => p.lamports -= fee,
                _ => return,
            }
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
                    self.said.clear();
                    failed = Some((i, code));
                    break;
                }
            }
            None
        };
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
            }
        }
        self.landed.insert(
            sig,
            Landed {
                at,
                slot: c.slot,
                err: failed,
                said: std::mem::take(&mut self.said),
                wire,
                real,
            },
        );
    }

    /// Runs `t` under the real program and takes over what it wrote.
    fn run_real(&mut self, c: &Ctx, t: &Transaction, wire: &[u8]) -> Option<Value> {
        let m = &t.message;
        let svm = self.svm.as_mut().expect("the program");
        svm.set_sysvar(&solana_clock::Clock {
            slot: c.slot,
            epoch_start_timestamp: c.now - 1_000,
            epoch: c.slot / 432_000,
            leader_schedule_epoch: c.slot / 432_000 + 1,
            unix_timestamp: c.now,
        });
        // (wallets are filled from outside)
        for k in &m.account_keys {
            if let Some(a) = self
                .accounts
                .get(k)
                .filter(|a| a.owner == addr::system_program())
            {
                svm.set_account(*k, real::to_sol(a)).expect("a wallet");
            }
        }
        // SIMD-0186: what the runtime loads, with the program's own data
        let ours = |i: u8| m.account_keys[i as usize] == self.program;
        // (the wide world's have no name in `Ix`: their number)
        let kinds: Vec<Result<Ix, u8>> = m
            .instructions
            .iter()
            .filter(|ix| ours(ix.program_id_index))
            .map(|ix| body::tag_of(&ix.data).map_err(|_| ix.data.first().copied().unwrap_or(0)))
            .collect();
        let said = |k: &Result<Ix, u8>| match k {
            Ok(k) => format!("{k:?}"),
            Err(t) => format!("tag {t:#04x}"),
        };
        let size = |k: &Address| svm.get_account(k).map_or(0, |a| a.data.len() as u64 + 64);
        let mut loaded: u64 = m.account_keys.iter().map(size).sum();
        if !kinds.is_empty() {
            loaded += size(&addr::programdata(&self.program));
        }
        let budget = tx::parse_budget(m);
        let asked = u64::from(budget.loaded_limit.unwrap_or(64 << 20));
        let (err, logs, units, fee) = if loaded > asked {
            panic!("{kinds:?} loads {loaded} bytes and asks for {asked}");
        } else {
            match svm.send_transaction(t.clone()) {
                Ok(x) => (Value::Null, x.logs, x.compute_units_consumed, x.fee),
                Err(x) => {
                    let e = serde_json::to_value(&x.err).expect("an error");
                    (e, x.meta.logs, x.meta.compute_units_consumed, x.meta.fee)
                }
            }
        };
        let name = format!("{:?} x{}", kinds.first().map(said), kinds.len());
        let most = self.most.entry(name).or_default();
        let cu = u64::from(budget.effective_cu_limit());
        if units * most.1.max(1) >= most.0 * cu {
            (most.0, most.1) = (units, cu);
        }
        if loaded * most.3.max(1) >= most.2 * asked {
            (most.2, most.3) = (loaded, asked);
        }
        let failed = err["InstructionError"][0].as_u64();
        if !err.is_null() && failed.is_none() {
            // (no payer, no money for the fee: it never lands)
            *self.others.entry(err.to_string()).or_default() += 1;
            return None;
        }
        let mut nth = 0;
        for (i, ix) in m.instructions.iter().enumerate() {
            let Some(kind) = ours(ix.program_id_index).then(|| kinds[nth]) else {
                continue;
            };
            nth += 1;
            let bad = failed == Some(i as u64);
            let code = err["InstructionError"][1]["Custom"].as_u64();
            if let Ok(kind) = kind {
                let n = self.writes.entry(kind).or_default();
                (n.0, n.1) = (n.0 + 1, n.1 + u64::from(bad));
                if bad {
                    *self
                        .codes
                        .entry((kind, code.unwrap_or(9_999) as u32))
                        .or_default() += 1;
                }
            } else if !bad {
                *self
                    .others
                    .entry(format!("{} done", said(&kind)))
                    .or_default() += 1;
            }
            if bad {
                let last: Vec<&String> = logs.iter().rev().take(4).collect();
                *self
                    .others
                    .entry(format!("{} {err} {last:?}", said(&kind)))
                    .or_default() += 1;
            }
        }
        for k in &m.account_keys {
            match svm.get_account(k) {
                Some(a) if a.executable || k.to_string().starts_with("Sysvar") => {}
                Some(a) if a.lamports > 0 => {
                    let a = real::to_acc(a);
                    if a.data.starts_with(magic::PROVINCE) && !self.provinces.contains(k) {
                        self.provinces.push(*k);
                        let day = c.at.as_secs() / 86_400;
                        *self
                            .others
                            .entry(format!("ordinary provinces opened on day {day}"))
                            .or_default() += 1;
                    }
                    real::seen(
                        (self.history.len(), self.through.len()),
                        c,
                        k,
                        self.accounts.get(k),
                        &a,
                    );
                    self.accounts.insert(*k, a);
                }
                _ => {
                    self.accounts.remove(k);
                }
            }
        }
        Some(json!({
            "slot": c.slot, "blockTime": c.now, "version": "legacy",
            "transaction": [B64.encode(wire), "base64"],
            "meta": {
                "err": err, "fee": fee, "computeUnitsConsumed": units,
                "preBalances": [], "postBalances": [], "logMessages": logs,
            },
        }))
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
        self.opened.push(((bell, region), c.at));
        Ok(())
    }

    /// Another keeper posts the anchors of turn `bell`, now.
    fn others_post(&mut self, bell: u32) {
        let at = self.t0.elapsed();
        let c = Ctx {
            at,
            slot: slot_at(at),
            now: unix_at(at),
            payer: Address::new_from_array([0xaa; 32]),
        };
        self.accounts.insert(c.payer, wallet(u64::MAX / 2));
        let keys = Addresses::new(self.program, SEASON);
        for region in 0..abi::REGIONS {
            let k = keys.anchor(bell, region);
            let done = self.post_anchor(&c, bell, region, 1, k, k);
            done.expect("money for the rent");
        }
    }

    fn post_seed(
        &mut self,
        c: &Ctx,
        (bell, region, nonce): (u32, u8, u8),
        round: u64,
        anchor: Address,
        cache: Address,
    ) -> Result<(), u32> {
        use l::seed_cache as sc;
        let Some(posted) = self.anchor_time(&anchor, bell) else {
            return Err(err::NO_ANCHOR);
        };
        if self.accounts.contains_key(&cache) {
            return Ok(());
        }
        let mut x = testkit::seed_cache();
        put(&mut x, l::sh::SEASON_ID, &SEASON.to_le_bytes());
        put(&mut x, sc::BELL, &bell.to_le_bytes());
        x[sc::REGION] = region;
        x[sc::NONCE] = nonce;
        put(&mut x, sc::ROUND, &round.to_le_bytes());
        x[sc::SEED] = 1;
        put(&mut x, sc::ANCHOR_KEY, anchor.as_ref());
        put(&mut x, sc::A, &posted.to_le_bytes());
        put(&mut x, sc::SLOT, &c.slot.to_le_bytes());
        put(&mut x, sc::RENT_TO, c.payer.as_ref());
        self.create(c.payer, cache, x)
    }

    /// What the keeper of an old world has left behind when turn `age` begins:
    /// the anchors and seeds of two days, which wait for the archive, and in
    /// its journal also the seeds of the two days before. (Nothing is in the
    /// air, and the turn that has just ended is still to be settled.)
    fn grow_old(&mut self, age: u32, journal: &Journal) {
        let keys = Addresses::new(self.program, SEASON);
        let kept = self.archive_after as u32 / BELL_SECS as u32;
        let payer = FakeSigner::payer("delay", 0).pubkey();
        self.accounts.insert(payer, wallet(u64::MAX / 2));
        let old = age.saturating_sub(2 * kept)..age.saturating_sub(1);
        for (bell, region) in old.flat_map(|b| (0..abi::REGIONS).map(move |r| (b, r))) {
            let at = end_of(bell as usize) + Duration::from_secs(30);
            let c = Ctx {
                at,
                slot: slot_at(at),
                now: unix_at(at),
                payer,
            };
            let nonce = sha(&[b"nonce", &bell.to_le_bytes(), &[region]])[0];
            let seed = Attempt {
                sig: format!("{bell}:{region}"),
                kind: "seed".into(),
                tag: None,
                object_key: crate::beacon::seed_key(bell, region, nonce),
                write_id: None,
                bell: Some(bell),
                region: Some(region),
                class: "D".into(),
                payer: payer.to_string(),
                bid_milli: 100,
                fee: 5_000,
                cu_limit: 100_000,
                heap: None,
                first_valid_slot: c.slot,
                sent_slot: c.slot,
                last_valid_block_height: None,
                landed_slot: Some(c.slot),
                status: "landed".into(),
                code: None,
            };
            journal.record_attempt(&seed).expect("a row");
            if bell + kept >= age {
                let (anchor, cache) = (
                    keys.anchor(bell, region),
                    keys.seed_cache(bell, region, nonce),
                );
                self.post_anchor(&c, bell, region, 1, anchor, anchor)
                    .and_then(|()| self.post_seed(&c, (bell, region, nonce), 1, anchor, cache))
                    .expect("money for the rent");
            }
        }
    }

    /// The transit `slot` of a village.
    fn transit(&mut self, holding: &Address, slot: usize) -> &mut [u8] {
        use l::holding as h;
        let d = &mut self.accounts.get_mut(holding).expect("a village").data;
        &mut d[h::TRANSIT + slot * h::TRANSIT_STRIDE..][..h::TRANSIT_STRIDE]
    }

    /// The march in transit `slot` is at home again.
    fn return_home(&mut self, at: Duration, holding: &Address, slot: usize, bell: u32) {
        use l::transit as tr;
        let t = self.transit(holding, slot);
        t[tr::STATE] = tr::STATE_FREE;
        let host = u64_at(t, tr::HOST_ID);
        self.marches[march_by(host)].home_at = Some(at);
        let nothing = vec![0; Kind::TRANSIT_SETTLED.spec().payload_len()];
        let line = record(Kind::TRANSIT_SETTLED, bell, host, &nothing);
        self.said.push(line);
    }

    /// March `i` leaves, if its village has a free transit.
    fn depart(&mut self, c: &Ctx, holding: &Address, i: usize) -> Result<(), u32> {
        use l::transit as tr;
        let bell = (c.at.as_secs() / TURN.as_secs()) as u32;
        let slots = usize::from(S1_DEVNET_WORLD4.base.transit_slots);
        let slot = (0..slots)
            .find(|&s| self.transit(holding, s)[tr::STATE] == tr::STATE_FREE)
            .ok_or(err::TRANSIT_STATE)?;
        let m = &mut self.marches[i];
        m.left = true;
        let line = m.departed(bell);
        let (nation, home, host) = (m.nation, m.home, m.host);
        let (arrive, troops) = (m.arrive, m.troops);
        self.said.push(line);
        let t = self.transit(holding, slot);
        t.fill(0);
        t[tr::STATE] = tr::STATE_DEPARTED;
        t[tr::FACTION] = nation;
        t[tr::ORIGIN_TILE] = MIDDLE;
        put(t, tr::ORIGIN_P, &(home.0 as i16).to_le_bytes());
        put(t, tr::ORIGIN_Q, &(home.1 as i16).to_le_bytes());
        put(t, tr::HOST_ID, &host.to_le_bytes());
        put(t, tr::DEPART_BELL, &bell.to_le_bytes());
        put(t, tr::ARRIVE_BELL, &arrive.to_le_bytes());
        put(t, tr::DEP_MASS, &troops.to_le_bytes());
        Ok(())
    }

    /// A Reveal by the program's rules: within its window, while the turn is
    /// open, and at the place that is the march's.
    fn reveal(&mut self, c: &Ctx, a: &[Address], d: &body::Reveal) -> Result<(), u32> {
        use l::{arrival_slot as s, transit as tr};
        let p = seal::unpack(&d.plain);
        let posted = [a[3], a[4]]
            .iter()
            .find_map(|k| self.anchor_time(k, p.arrive_bell))
            .expect("a Reveal before the anchor gives the plan away");
        if c.now >= posted + i64::from(S1_DEVNET_WORLD4.base.reveal_window) {
            return Err(err::WINDOW_CLOSED);
        }
        if u32_at(&self.accounts[&a[7]].data, l::province::RESOLVED_NEXT) > p.arrive_bell {
            return Err(err::LATCH_CLOSED);
        }
        let citizen = u64_at(&self.accounts[&a[2]].data, l::holding::OWNER_CITIZEN);
        let t = self.transit(&a[2], d.transit_slot.into());
        if t[tr::STATE] == tr::STATE_FREE || u64_at(t, tr::HOST_ID) != p.host_id {
            return Err(err::ALREADY_DONE);
        }
        let me = SlotEntry {
            host_id: p.host_id,
            citizen,
            troops: u32_at(t, tr::DEP_MASS),
        };
        let places = [9, 10, 11, 12].map(|i: usize| -> Option<SlotEntry> {
            let x = ArrivalSlot::decode(&self.accounts.get(&a[i])?.data).expect("a place");
            Some(SlotEntry {
                host_id: x.host_id,
                citizen: x.citizen_tag,
                troops: x.dep_mass,
            })
        });
        let (to_p, to_q) = (p.dest_p.into(), p.dest_q.into());
        let place = match play::target(to_p, to_q, p.arrive_bell, &places, me) {
            Target::Already => return Err(err::ALREADY_DONE),
            Target::Refused(_) => return Err(err::QUOTA_REFUSED),
            to => to.index(),
        };
        if place != Some(d.target_i) {
            return Err(err::SLOT_MOVED);
        }
        let mut x = testkit::arrival_slot(p.host_id, false);
        put(&mut x, s::CITIZEN_TAG, &citizen.to_le_bytes());
        put(&mut x, s::DEP_MASS, &me.troops.to_le_bytes());
        self.create(c.payer, a[9 + usize::from(d.target_i)], x)?;
        self.marches[march_of(d)].revealed = Some(c.at);
        Ok(()) // (its village holds the army until it is settled)
    }

    /// One instruction of the program (accounts as `fclient::ix` orders
    /// them); [`Self::land`] takes back what a refused one changed.
    fn run(&mut self, c: &Ctx, a: &[Address], data: &[u8]) -> Result<(), u32> {
        let kind = body::tag_of(data)
            .unwrap_or_else(|_| panic!("a write this world does not need: tag {:#04x}", data[0]));
        let done = self.run_kind(kind, c, a, data);
        let n = self.writes.entry(kind).or_default();
        n.0 += 1;
        n.1 += u64::from(done.is_err());
        if let Err(code) = done {
            *self.codes.entry((kind, code)).or_default() += 1;
        }
        done
    }

    fn run_kind(&mut self, kind: Ix, c: &Ctx, a: &[Address], data: &[u8]) -> Result<(), u32> {
        use l::{anchor_archive as ar, beacon_log as lg, frontier as fr};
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
                self.post_seed(c, (d.bell, d.region, d.nonce), d.round, a[2], a[3])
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
                    if c.now < posted + self.archive_after {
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
            // (players', see `order`)
            Ix::Harvest => Ok(()),
            Ix::Depart => self.depart(c, &a[1], u32_at(data, 1) as usize),
            Ix::Reveal => {
                let d = body::Reveal::decode(data).expect("Reveal");
                let done = self.reveal(c, a, &d);
                let what = match done {
                    Ok(()) => "landed".into(),
                    Err(code) => format!("refused ({code}) at place {}", d.target_i),
                };
                self.marches[march_of(&d)].tries.push((c.at, what));
                done
            }
            Ix::SettleDeparture => {
                use l::transit as tr;
                let d = body::SettleDeparture::decode(data).expect("SettleDeparture");
                let next = u32_at(&self.accounts[&a[2]].data, l::province::RESOLVED_NEXT);
                let t = self.transit(&a[3], d.transit_slot.into());
                if t[tr::STATE] != tr::STATE_DEPARTED {
                    return Err(err::TRANSIT_STATE);
                }
                if next <= u32_at(t, tr::DEPART_BELL) {
                    return Err(err::TOO_EARLY);
                }
                t[tr::STATE] = tr::STATE_SETTLED;
                Ok(())
            }
            Ix::SettleTransit => {
                use l::transit as tr;
                let d = body::SettleTransit::decode(data).expect("SettleTransit");
                let next = u32_at(&self.accounts[&a[3]].data, l::province::RESOLVED_NEXT);
                let slot = d.transit_slot.into();
                let t = self.transit(&a[2], slot);
                let bell = u32_at(t, tr::ARRIVE_BELL);
                if t[tr::STATE] != tr::STATE_SETTLED {
                    return Err(err::TRANSIT_STATE);
                }
                let posted = self.anchor_time(&a[7], bell).ok_or(err::NO_ANCHOR)?;
                let window = i64::from(S1_DEVNET_WORLD4.base.reveal_window);
                if next <= bell || c.now < posted + window + BELL_SECS {
                    return Err(err::TOO_EARLY);
                }
                self.return_home(c.at, &a[2], slot, bell);
                Ok(())
            }
            other => panic!("a write this world does not need: {other:?}"),
        }
    }

    // -------------------------------------------------------- the node

    /// Whether the node takes a call of `method` at `at`, and how long its
    /// answer is on the way.
    fn takes(&mut self, method: &str, at: Duration) -> (bool, Duration) {
        if self.free {
            return (true, Duration::ZERO);
        }
        let &(_, ms, others) = METHODS
            .iter()
            .find(|m| m.0 == method)
            .unwrap_or_else(|| panic!("a call no keeper on devnet makes: {method}"));
        let sends = method == "sendTransaction";
        let others = others + if sends { self.busy } else { 0 };
        let burst = self
            .bursts
            .entry(method.into())
            .or_insert_with(|| BURST_EVERY.mul_f64(self.rng.gen_range(0.0..1.0)));
        while *burst + LIMIT_FOR <= at {
            *burst += BURST_EVERY.mul_f64(self.rng.gen_range(0.5..1.5));
        }
        let recent = self.recent.entry(method.into()).or_default();
        while recent.front().is_some_and(|t| at - *t >= LIMIT_FOR) {
            recent.pop_front();
        }
        let (limit, sends) = (knob("LIMIT", LIMIT), knob("SENDS", 0));
        let paid = limit > LIMIT;
        let limit = if method == "sendTransaction" && sends > 0 {
            sends
        } else {
            limit
        };
        let others = if paid {
            0
        } else {
            others.min(knob("OTHERS", 9))
        };
        let takes = match (self.own, method) {
            (false, _) => (at < *burst || paid) && recent.len() + others < limit,
            (true, "sendTransaction") => recent.len() < 50,
            (true, _) => recent.len() < 500,
        };
        if takes {
            recent.push_back(at);
        }
        let trip = Duration::from_millis(ms).mul_f64(self.rng.gen_range(0.7..1.6));
        (takes, trip)
    }

    fn away(&self) -> bool {
        const FOR: [u64; 10] = [10, 20, 10, 40, 15, 60, 20, 180, 10, 90];
        let every = [0, 2_100, 600][knob("AWAY", 0)];
        if every == 0 {
            return false;
        }
        let now = self.t0.elapsed().as_secs();
        let n = now / every;
        let at = n * every + (n + 1) * 397 % (every / 2); // (never at the very start: the keeper would not start)
        (at..at + FOR[n as usize % 10]).contains(&now)
    }

    /// [`Self::takes`], unless the keeper has it from the herald's archive.
    fn takes_shared(&mut self, method: &str, p: &Value, now: Duration) -> (bool, Duration) {
        if method != "getTransaction" || knob("SHARED", 0) == 0 {
            return self.takes(method, now);
        }
        let sig: Signature = p[0]
            .as_str()
            .expect("a signature")
            .parse()
            .expect("a signature");
        let place = self.place.get(&sig).copied().unwrap_or(usize::MAX);
        if place < self.herald.read && place % 16 != 0 {
            self.taken += 1;
            return (true, Duration::ZERO);
        }
        // (the client's own gap between two of these calls)
        let gap = Duration::from_millis(knob("GAP", 1_050).min(1_050) as u64);
        let wait = (self.asked + gap).saturating_sub(now);
        self.asked = now + wait;
        let (takes, trip) = self.takes(method, now);
        (takes, trip + wait)
    }

    /// The herald pulls the transactions of the program that are final, one
    /// after the other, and then the accounts they wrote, with one call for as
    /// many of them as it can name. It waits as the keeper does after a 429.
    fn herald_reads(&mut self) {
        let now = self.t0.elapsed();
        loop {
            let h = &mut self.herald;
            if h.read == h.to && h.wrote.is_empty() {
                real::herald_has(h.read, h.free);
                let Some(next) = self.history.get(h.read) else {
                    return;
                };
                h.free = h.free.max(self.landed[next].at + FINAL);
                let pull = self.history[h.read..].iter().take(PULL_MAX);
                let last = h.free.min(now).saturating_sub(FINAL);
                h.to += pull.take_while(|s| self.landed[*s].at <= last).count();
            }
            let (at, reads) = (h.free, h.read < h.to);
            if at > now {
                return;
            }
            let method = ["getMultipleAccounts", "getTransaction"][usize::from(reads)];
            let (takes, trip) = self.takes(method, at);
            let h = &mut self.herald;
            if !takes {
                h.free = at + LIMIT_FOR.mul_f64(self.rng.gen_range(1.0..1.25));
                continue;
            }
            h.free = at + trip;
            if reads {
                let tx = &self.landed[&self.history[h.read]];
                h.wrote.extend(tx.err.is_none().then(|| wrote(&tx.wire)));
                h.read += 1;
                continue;
            }
            let mut room = 100;
            while let Some(n) = h.wrote.front().copied().filter(|n| *n <= room) {
                h.wrote.pop_front();
                room -= n;
            }
        }
    }

    /// Of the history a new keeper knows the first `kept` transactions: it has
    /// not read yet of the marches after them.
    fn forget(&mut self, kept: usize) {
        for sig in &self.history[kept..] {
            let wire = &self.landed[sig].wire;
            let m = tx::from_wire(wire).expect("a transaction").message;
            for ix in &m.instructions {
                if body::tag_of(&ix.data).ok() == Some(Ix::Depart) {
                    self.marches[u32_at(&ix.data, 1) as usize].told = false;
                }
            }
        }
    }

    /// The node's answer to one request and how long it takes to arrive.
    fn answer(&mut self, req: &Value) -> (Duration, Response) {
        self.advance();
        self.herald_reads();
        let now = self.t0.elapsed();
        let method = req["method"].as_str().expect("method");
        let (takes, trip) = self.takes_shared(method, &req["params"], now);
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
        let history = ["getSignaturesForAddress", "getTransaction"];
        if self.deaf.contains(&now) && history.contains(&method) {
            return Some("Failed to query long-term storage");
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
                let found: Vec<Value> = keys
                    .iter()
                    .map(|k| {
                        let k: Address = k.as_str().expect("key").parse().expect("key");
                        let a = self.accounts.get(&k);
                        provinces |= a.is_some_and(|a| a.data.starts_with(magic::PROVINCE));
                        a.map_or(Value::Null, account_json)
                    })
                    .collect();
                self.seen |= provinces && self.fed;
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
                for turn in anchored(&t, &self.program) {
                    let mut arrive = self.marches.iter().filter(|m| m.left && m.arrive == turn);
                    let known = arrive.all(|m| m.told);
                    assert!(
                        known,
                        "an anchor sent before the keeper knew the marches of its turn"
                    );
                }
                let mut arrives = self.rng.gen_range(0..LOST) > 0;
                let late = anchored(&t, &self.program).any(|turn| turn == self.late.0);
                let late = if late { self.late.1 } else { Duration::ZERO };
                for ix in t.message.instructions.iter() {
                    if body::tag_of(&ix.data).ok() == Some(Ix::Reveal) {
                        let d = body::Reveal::decode(&ix.data).expect("Reveal");
                        let m = &self.marches[march_of(&d)];
                        if m.arrive == self.lost.0 {
                            let at = (m.arrive, m.region());
                            let mut opened = self.opened.iter().filter(|o| o.0 == at);
                            let opened = opened.next().expect("an anchor").1;
                            arrives &= now >= opened + self.lost.1;
                        }
                        let what = ["lost on its way", "sent"][usize::from(arrives)];
                        self.marches[march_of(&d)].tries.push((now, what.into()));
                    }
                }
                if arrives && !self.landed.contains_key(&sig) {
                    self.sent += 1;
                    let takes = Duration::from_millis(self.rng.gen_range(600..2_600));
                    let at = now + self.slow + late + takes;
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
                            "blockTime": x.real.as_ref().map_or(json!(unix_at(x.at)), |r| r["blockTime"].clone()),
                            "confirmationStatus": "finalized",
                        })
                    })
                    .collect();
                json!(listed)
            }
            "getTransaction" => {
                let Some(x) = self.landed.get(&sig_of(&p[0])).filter(|x| final_(x)) else {
                    return Value::Null;
                };
                if let Some(r) = &x.real {
                    return r.clone();
                }
                let id = &self.program;
                let m = tx::from_wire(&x.wire).expect("a transaction").message;
                let mut logs = vec![];
                for (i, ix) in m.instructions.iter().enumerate() {
                    if m.account_keys[ix.program_id_index as usize] != *id {
                        continue;
                    }
                    if body::tag_of(&ix.data).ok() == Some(Ix::Depart) {
                        self.marches[u32_at(&ix.data, 1) as usize].told = true;
                    }
                    logs.push(format!("Program {id} invoke [1]"));
                    match x.err {
                        Some((at, code)) if at == i => {
                            logs.push(format!(
                                "Program {id} failed: custom program error: {code:#x}"
                            ));
                            break;
                        }
                        _ => {
                            logs.extend(x.said.iter().cloned());
                            logs.push(format!("Program {id} success"));
                        }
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

/// The place in [`Chain::marches`] of the march of `host`.
fn march_by(host: u64) -> usize {
    let (.., i) = addr::host_parts(host).expect("a host");
    i as usize
}

/// The same of the march that `d` reveals.
fn march_of(d: &body::Reveal) -> usize {
    march_by(seal::unpack(&d.plain).host_id)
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
            if self.chain().away() {
                tokio::time::sleep(Duration::from_secs(20)).await;
                return Err(PortError::Io("curl exit 28".into()));
            }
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
        if real::ON.load(std::sync::atomic::Ordering::Relaxed) {
            return Ok(out.then(|| real::round(r)));
        }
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

/// World 4's Season, running since the test began.
fn season(r_max: u16, archive_after: i64) -> Vec<u8> {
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
        (s::ARCHIVE_AFTER, archive_after as u32),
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

/// A world of the `n` innermost provinces in which players send `orders` a
/// turn, `marching` of them marches. Ring 3 is settled, in a larger world
/// also the rings after it: the keeper opens the provinces up to three rings
/// around a settled one. Those beyond the genesis rings are in the history,
/// in the first transaction. It is `age` turns old ([`Chain::grow_old`]).
fn chain(n: usize, orders: u32, marching: u32, age: u32, archive_after: i64) -> Chain {
    assert_eq!(marching as usize % TOGETHER, 0);
    let settled_to = age.saturating_sub(1);
    let program = Address::new_from_array([0x5f; 32]);
    let at = Addresses::new(program, SEASON);
    let mut accounts = HashMap::new();
    let mut provinces = vec![];
    let mut homes = vec![];
    let mut open = |k: Address, d: Vec<u8>| accounts.insert(k, testkit::acct(program, d));
    let short = |magic: &[u8; 8], size: usize| {
        let mut d = vec![0u8; size];
        put(&mut d, 0, magic);
        put(&mut d, l::sh::SEASON_ID, &SEASON.to_le_bytes());
        d
    };
    let mut rings = 0u16;
    let mut beyond = vec![];
    let last = (0..).find(|r| 3 * r * (r + 1) >= n - 1).expect("a ring") as u16;
    while provinces.len() < n || rings <= u16::from(S1_DEVNET_WORLD4.base.genesis_ring) {
        for c in ring_provinces(u32::from(rings)) {
            if provinces.len() < n {
                let mut d = testkit::province_v2(c.p as i16, c.q as i16, settled_to);
                let settled = rings == 3 || (4..=last.saturating_sub(3)).contains(&rings);
                d[l::province::N_SITES_USED] = u8::from(settled);
                let k = at.province(c.p, c.q);
                open(k, d);
                provinces.push(k);
                homes.push((c.p, c.q));
                if rings > u16::from(S1_DEVNET_WORLD4.base.genesis_ring) {
                    let key = u64::from(c.p as u32) | u64::from(c.q as u32) << 32;
                    let mut x = [0; 43];
                    x[..2].copy_from_slice(&rings.to_le_bytes());
                    x[3] = region_of(c.p, c.q);
                    beyond.push(record(Kind::PROVINCE_OPEN, 0, key, &x));
                }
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
    open(at.season, season(rings - 1, archive_after));
    let mut rent = wallet(1);
    rent.data = [
        &RENT_PER_BYTE.to_le_bytes()[..],
        &1f64.to_le_bytes()[..],
        &[0],
    ]
    .concat();
    rent.owner = fclient::rent::sysvar_owner();
    accounts.insert(fclient::rent::rent_sysvar(), rent);
    let all: HashSet<(i32, i32)> = homes.iter().copied().collect();
    homes.retain(|&(p, q)| all.contains(&(p + 1, q)));
    Chain {
        t0: Instant::now(),
        rng: StdRng::seed_from_u64(n as u64),
        program,
        accounts,
        provinces,
        flying: BTreeMap::new(),
        sent: 0,
        orders,
        marching,
        ordered: age * orders,
        archive_after,
        homes,
        marches: vec![],
        known: 0,
        said: beyond,
        landed: HashMap::new(),
        history: vec![],
        place: HashMap::new(),
        hashes: HashMap::new(),
        recent: HashMap::new(),
        bursts: HashMap::new(),
        herald: Herald::default(),
        calls: BTreeMap::new(),
        writes: BTreeMap::new(),
        codes: BTreeMap::new(),
        through: vec![Duration::ZERO; settled_to as usize],
        fed: false,
        seen: false,
        refuses: Duration::ZERO,
        deaf: Duration::ZERO..Duration::ZERO,
        flaky: HashSet::new(),
        reads: 0,
        slow: Duration::ZERO,
        own: false,
        busy: 0,
        late: (0, Duration::ZERO),
        lost: (0, Duration::ZERO),
        opened: vec![],
        asked: Duration::ZERO,
        taken: 0,
        svm: None,
        others: BTreeMap::new(),
        free: false,
        most: BTreeMap::new(),
    }
}

/// World 4's `keeper.toml` without the two lines that parked money.
fn config(program: Address) -> KeeperConfig {
    let mut c = KeeperConfig::new(program, SEASON, Address::new_from_array([0xbe; 32]));
    c.rpc = vec![URL.into()];
    c.feed = FeedSource::Rpc;
    c.rpc_min_gap_ms = Some(knob("GAP", 400) as u64);
    if knob("SHARED", 0) > 0 {
        c.rpc_feed_gap_ms = Some(1);
    } else if knob("GAP", 400) < 400 {
        c.rpc_feed_gap_ms = Some(knob("GAP", 400) as u64);
    }
    c.reveal_pool = 150;
    c.delay_pool = 32;
    c.funders = 4;
    c.r99_reveals = 150;
    c.delay_floor = 50_000_000;
    c.lazy_provinces = true;
    c.provinces_reach = 3;
    if real::ON.load(std::sync::atomic::Ordering::Relaxed) {
        (c.extend, c.extend_max_ring) = (true, 128);
        (c.rim_per_wedge, c.wide_rings, c.wide_per_wedge) = (6, 3, 6);
    }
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

/// A keeper over `node` with [`FakeSigner`] payers. As in `main.rs`, it goes
/// on from an earlier one's journal and from the history that one has read
/// and kept in `store`.
fn keeper(
    node: &Arc<Node>,
    journal: Journal,
    store: Option<&Path>,
) -> Keeper<ClusterPort, Drand, FakeSigner> {
    let mut cfg = config(node.chain().program);
    if node.chain().own {
        (cfg.rpc_min_gap_ms, cfg.rpc_feed_gap_ms) = (Some(20), Some(20));
    }
    let pacer = clusterfeed::pacer(&cfg);
    let mut port = ClusterPort::from_config(&cfg, URL, &pacer).unwrap();
    port.port.rpc.wire = Some(node.clone());
    let feed = port.feed.as_mut().expect("a polled feed").get_mut();
    feed.poll.rpc.wire = Some(node.clone());
    if let Some(dir) = store {
        let opened = port.persist_feed(dir, cfg.program).unwrap();
        let whole = !matches!(opened, StoreOpened::Discarded(..));
        assert!(whole, "{opened:?}");
    }
    let drand = Drand(node.clone());
    let mut k =
        Keeper::with_payer_keys(cfg, port, drand, Some(journal), FakeSigner::payer).unwrap();
    k.rounds.unchecked = true;
    k
}

/// Every wallet of `k` is full.
fn fill(node: &Node, k: &Keeper<ClusterPort, Drand, FakeSigner>) {
    let pools = &k.payers;
    for (keys, each) in [
        (&pools.funders.keys, 100_000_000_000),
        (&pools.reveal.keys, pools.reveal.floor * 3 / 2),
        (&pools.delay.keys, pools.delay.floor * 3 / 2),
    ] {
        for w in keys {
            let at = w.pubkey();
            node.chain().accounts.insert(at, wallet(each));
        }
    }
}

// ------------------------------------------------------------ a run

/// The keeper's process: `main.rs`'s loop.
struct Run {
    node: Arc<Node>,
    k: Keeper<ClusterPort, Drand, FakeSigner>,
    /// Where the keeper keeps the history for the next one ([`Self::dies`]).
    store: Option<PathBuf>,
    /// When the keeper started: the age of the world.
    from: Duration,
    /// When each pass (a tick that was not idle) began and how long it took.
    passes: Vec<(Duration, Duration)>,
    /// What the longest pass spent its time on ([`crate::TickReport`]), and
    /// all together, in ms.
    longest: Vec<(&'static str, u64, u64)>,
    parts: BTreeMap<&'static str, u64>,
    /// Ticks that ended in an error, by its first words.
    errors: BTreeMap<String, u64>,
    /// Ticks that read a part of a long history and settled nothing.
    chunks: u64,
    /// The most turns between the first and the last province in a catch-up.
    apart: u32,
    /// Every line the keeper has said.
    said: Vec<String>,
    /// Somebody has changed what its wallets hold ([`Self::pay`]).
    paid: bool,
}

impl Run {
    /// A world in which one order in five is a march.
    async fn start(provinces: usize, orders: u32) -> Run {
        Run::with(provinces, orders, orders / 5).await
    }

    async fn with(provinces: usize, orders: u32, marching: u32) -> Run {
        Run::on(None, 0, provinces, orders, marching).await
    }

    /// [`Self::start`] in a world `age` turns old, archived after two days as
    /// World 4, with a keeper that can die: `name` is its directory's.
    async fn mortal(name: &str, age: u32) -> Run {
        Run::kept(name, age, ORDERS / 5).await
    }

    async fn kept(name: &str, age: u32, marching: u32) -> Run {
        let dir = format!("wylls-keeper-pace-{name}-{age}-{}", std::process::id());
        let store = std::env::temp_dir().join(dir);
        let _ = std::fs::remove_dir_all(&store);
        Run::on(Some(store), age, 67, ORDERS, marching).await
    }

    async fn on(
        store: Option<PathBuf>,
        age: u32,
        provinces: usize,
        orders: u32,
        marching: u32,
    ) -> Run {
        let after = match store {
            None => ARCHIVE_AFTER,
            Some(_) => S1_DEVNET_WORLD4.base.archive_after.into(),
        };
        let journal = Journal::open(Path::new(":memory:")).unwrap();
        let mut chain = chain(provinces, orders, marching, age, after);
        chain.grow_old(age, &journal);
        let node = Arc::new(Node(Mutex::new(chain)));
        tokio::time::sleep(TURN * age).await;
        let mut k = keeper(&node, journal, store.as_deref());
        fill(&node, &k);
        k.start().await.unwrap();
        Run {
            node,
            k,
            store,
            from: TURN * age,
            passes: vec![],
            longest: vec![],
            parts: BTreeMap::new(),
            errors: BTreeMap::new(),
            chunks: 0,
            apart: 0,
            said: vec![],
            paid: false,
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
                c.advance();
                (c.fed, c.seen) = (false, false);
                let journal = self.k.journal.as_ref().expect("a journal");
                for m in &c.marches[c.known..] {
                    let saved = journal.save_plaintext(m.host, m.arrive, &m.plain, &m.salt);
                    saved.expect("a plan");
                }
                c.known = c.marches.len();
            }
            let mut phases = vec![];
            match self.k.tick().await {
                Ok(r) if r.idle => continue,
                Ok(r) => phases = r.phases,
                Err(e) if e.contains("reading the history in chunks") => self.chunks += 1,
                Err(e) => {
                    let words: Vec<&str> = e.split_whitespace().take(4).collect();
                    *self.errors.entry(words.join(" ")).or_default() += 1;
                }
            }
            self.said.extend(self.k.health.lines.drain(..));
            let took = self.node.now() - began;
            for (name, ms, _) in &phases {
                *self.parts.entry(*name).or_default() += *ms;
            }
            if self.passes.iter().all(|p| p.1 < took) {
                self.longest = phases;
            }
            self.passes.push((began, took));
        }
    }

    /// Ticks until all anchors of a turn are on chain and its marches wait for
    /// their Reveals. The pass ends there, whatever it was doing.
    async fn opens_a_turn(&mut self) {
        let node = self.node.clone();
        let opened = async {
            loop {
                tokio::time::sleep(Duration::from_millis(50)).await;
                let mut c = node.chain();
                c.advance();
                if c.unrevealed() > 0 {
                    return;
                }
            }
        };
        let last = self.node.now() + TURN * 6;
        tokio::select! {
            () = opened => {}
            () = self.until(last) => panic!("no window was opened"),
        }
    }

    /// The keeper's process dies at `at`, in the middle of whatever it does
    /// then, and `gone` later another one starts.
    async fn dies(&mut self, at: Duration, gone: Duration) {
        let left = at.saturating_sub(self.node.now());
        let over = tokio::time::timeout(left, self.until(at + TURN)).await;
        assert!(over.is_err(), "it was to die at {at:?}");
        self.starts_again(gone).await;
    }

    /// Another process starts `gone` from now, from the last one's journal and
    /// from the history that one has kept.
    async fn starts_again(&mut self, gone: Duration) {
        let journal = self.k.journal.take().expect("a journal");
        self.k.port.feed = None; // (its files are closed)
        tokio::time::sleep(gone).await;
        self.k = keeper(&self.node, journal, self.store.as_deref());
        let feed = self.k.port.feed.as_mut().expect("a polled feed");
        let kept = feed.get_mut().len();
        self.node.chain().forget(kept);
        self.k.start().await.unwrap();
    }

    /// Gives every funder `each`; 0 takes the turn wallets' money, too.
    fn pay(&mut self, each: u64) {
        self.paid = true;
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
    /// minutes until at most `left` are left (or `hours` are over).
    async fn catches_up(&mut self, left: usize, hours: usize) -> Vec<usize> {
        let back = self.node.now();
        let mut behind = vec![self.lag(back)];
        while behind[behind.len() - 1] > left && behind.len() <= hours * 6 {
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

    /// How long after its turn's anchor each march was revealed, shortest
    /// first, and how many were not in their window.
    fn revealed_after(&self) -> (Vec<Duration>, usize) {
        let now = self.node.now();
        let c = self.node.chain();
        let opened: HashMap<(u32, u8), Duration> = c.opened.iter().copied().collect();
        let (mut after, mut lost) = (vec![], 0);
        for m in c.marches.iter().filter(|m| m.left) {
            let Some(&at) = opened.get(&(m.arrive, m.region())) else {
                continue; // (it has its window still before it)
            };
            match m.revealed {
                Some(landed) => after.push(landed - at),
                None => lost += usize::from(now >= at + WINDOW),
            }
        }
        after.sort_unstable();
        (after, lost)
    }

    /// An army may go home when the turn it arrived in is settled and ten
    /// minutes are over since that turn's window closed. How long after that
    /// each one was at home, shortest first, and how long the others wait by
    /// now. (Counted from when the last province had settled the turn.)
    fn home_after(&self) -> [Vec<Duration>; 2] {
        let now = self.node.now();
        let c = self.node.chain();
        let opened: HashMap<(u32, u8), Duration> = c.opened.iter().copied().collect();
        let mut after = [vec![], vec![]];
        for m in c.marches.iter().filter(|m| m.left) {
            let (settled, at) = (
                c.through.get(m.arrive as usize),
                opened.get(&(m.arrive, m.region())),
            );
            let may = settled.zip(at).map(|(s, a)| (*s).max(*a + WINDOW + TURN));
            match (may, m.home_at) {
                (may, Some(t)) => after[0].push(t.saturating_sub(may.unwrap_or(t))),
                (Some(may), None) if may < now => after[1].push(now - may),
                _ => {}
            }
        }
        for v in &mut after {
            v.sort_unstable();
        }
        after
    }

    /// No pass ended in an error, and every march was revealed with time to
    /// spare.
    fn check(&self) {
        assert!(self.errors.is_empty(), "{:?}", self.errors);
        let (after, lost) = self.revealed_after();
        assert_eq!(lost, 0, "marches lost; the others: {after:?}");
        let last = *after.last().expect("marches");
        assert!(last + TO_SPARE < WINDOW, "{after:?}");
        self.pays_for_itself();
    }

    /// The keeper can say of each of its writes what it took from its wallets,
    /// and calls nobody a thief.
    fn pays_for_itself(&self) {
        let odd = self.k.health.money_log.unexplained();
        // (fees, and what was on its way when the wallets were read)
        assert!(self.paid || odd < 200_000_000, "{odd} lamports are gone");
        let thief = |l: &&String| l.contains("left the keeper's wallets");
        assert_eq!(self.said.iter().find(thief).filter(|_| !self.paid), None);
    }

    /// What the whole run cost, per turn of the clock.
    fn report(&self, name: &str) {
        let now = self.node.now();
        let c = self.node.chain();
        let mut passes: Vec<Duration> = self.passes.iter().map(|p| p.1).collect();
        passes.sort_unstable();
        let turns = (now - self.from).as_secs_f64() / TURN.as_secs_f64();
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
        let parts = self.parts.iter().filter(|p| *p.1 >= 1000);
        let parts: Vec<String> = parts
            .map(|(name, ms)| format!("{name} {}", a_turn(ms / 1000)))
            .collect();
        say(&format!("  seconds a turn: {}", parts.join(", ")));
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
        // (those of the next two turns are made already and have not landed)
        let players = [Ix::Harvest, Ix::Depart];
        let ordered = players.iter().filter_map(|ix| c.writes.get(ix));
        let ordered: u64 = ordered.map(|w| w.2).sum();
        say(&format!(
            "  transactions a turn: {} sent, {} landed ({} of them top-ups), and {} orders of players; instructions: {}",
            a_turn(c.sent),
            a_turn(c.landed.len() as u64 - ordered),
            a_turn((c.landed.len() - c.history.len()) as u64),
            c.orders,
            writes.join(", ")
        ));
        let stats = self.k.engine.stats.values();
        let (fees, rent) = stats.fold((0, 0), |n, s| (n.0 + s.fees_charged, n.1 + s.rent));
        let (fees, rent) = (fees as f64 / 1e9, rent as f64 / 1e9);
        say(&format!(
            "  SOL: {fees:.3} of fees and {rent:.3} of rent by the last process"
        ));
        say(&format!(
            "  passes that only read the history: {}, that ended in an error: {:?}",
            self.chunks, self.errors
        ));
        let refused: Vec<String> = c
            .codes
            .iter()
            .map(|((ix, code), n)| format!("{ix:?} {code}: {}", a_turn(*n)))
            .collect();
        say(&format!(
            "  refused a turn, by code: {}",
            refused.join(", ")
        ));
        drop(c);
        let (after, lost) = self.revealed_after();
        if !after.is_empty() || lost > 0 {
            say(&format!(
                "  marches: {} revealed, {} after their turn's anchor (the window: {} s), and {lost} lost",
                after.len(),
                spread(&after),
                WINDOW.as_secs()
            ));
        }
        for line in self.slowest_marches().iter().take(6) {
            say(&format!("  the slowest: {line}"));
        }
        let [home, away] = self.home_after();
        if !home.is_empty() || !away.is_empty() {
            say(&format!(
                "  armies: {} at home again, {} after they might go; {} still wait: {}",
                home.len(),
                spread(&home),
                away.len(),
                spread(&away)
            ));
        }
    }

    /// How long after its end the last anchor of each of `turns` landed,
    /// shortest first.
    fn anchored_after(&self, turns: Range<usize>) -> Vec<Duration> {
        let c = self.node.chain();
        let last = |b: usize| c.opened.iter().rfind(|o| o.0 .0 as usize == b);
        let mut v: Vec<Duration> = turns.filter_map(|b| Some(last(b)?.1 - end_of(b))).collect();
        v.sort_unstable();
        v
    }

    /// What the keeper did from the end of the turn that was settled last
    /// (after its end) until then, in seconds since that end.
    fn slowest(&self, turns: Range<usize>) -> String {
        let now = self.node.now();
        let c = self.node.chain();
        let done = |b: usize| c.through.get(b).copied().unwrap_or(now);
        let b = turns.max_by_key(|&b| done(b) - end_of(b)).expect("turns");
        let since = |t: Duration| t.as_secs() as i64 - end_of(b).as_secs() as i64;
        let anchors = c.opened.iter().filter(|o| o.0 .0 as usize == b);
        let anchors: Vec<i64> = anchors.map(|o| since(o.1)).collect();
        let passes: Vec<String> = self
            .passes
            .iter()
            .filter(|(began, took)| *began < done(b) && *began + *took > end_of(b))
            .map(|(began, took)| format!("{} to {}", since(*began), since(*began + *took)))
            .collect();
        format!(
            "turn {b} after {} s; its anchors: {anchors:?}; passes: [{}]",
            since(done(b)),
            passes.join(", ")
        )
    }

    /// What was tried for the march that was revealed last in its window, and
    /// for each one that was lost or had less than [`TO_SPARE`] left, in
    /// seconds since its turn's anchor, and what the keeper holds of it.
    fn slowest_marches(&self) -> Vec<String> {
        let now = self.node.now();
        let c = self.node.chain();
        let opened: HashMap<(u32, u8), Duration> = c.opened.iter().copied().collect();
        let mut took: Vec<(Duration, usize, Duration)> = vec![];
        for (i, m) in c.marches.iter().enumerate().filter(|(_, m)| m.left) {
            if let Some(&at) = opened.get(&(m.arrive, m.region())) {
                let landed = m.revealed.or((now >= at + WINDOW).then_some(at + WINDOW));
                took.extend(landed.map(|t| (t - at, i, at)));
            }
        }
        took.sort_unstable_by(|a, b| b.cmp(a));
        let late = took.iter().filter(|t| t.0 + TO_SPARE >= WINDOW).count();
        took.truncate(late.max(1));
        let mut lines = vec![];
        for (_, i, at) in took {
            let m = &c.marches[i];
            let since = |t: Duration| t.as_secs() as i64 - at.as_secs() as i64;
            let tries: Vec<String> = m
                .tries
                .iter()
                .map(|(t, what)| format!("{what} {}", since(*t)))
                .collect();
            let passes: Vec<String> = self
                .passes
                .iter()
                .filter(|(began, took)| *began < at + WINDOW && *began + *took > at)
                .map(|(began, took)| format!("{} to {}", since(*began), since(*began + *took)))
                .collect();
            let held = self.k.play.transits.iter().find(|(k, _)| k.0 == m.host);
            let held = held.map(|(_, s)| {
                let state = (s.tstate, s.transit_slot, s.slot_moved, s.stands);
                format!(
                    "{state:?} refused {} missed {} done {} outranked {}",
                    s.refused, s.missed, s.reveal_done, s.outranked
                )
            });
            lines.push(format!(
                "march {i} of turn {} (anchor at {} s): [{}]; passes: [{}]; the keeper: {held:?}",
                m.arrive,
                at.as_secs(),
                tries.join(", "),
                passes.join(", "),
            ));
        }
        lines
    }
}

impl Drop for Run {
    fn drop(&mut self) {
        if let Some(dir) = &self.store {
            let _ = std::fs::remove_dir_all(dir);
        }
    }
}

/// p50, p90 and the largest of sorted `v`, in seconds.
fn spread(v: &[Duration]) -> String {
    if v.is_empty() {
        return "none".into();
    }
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
/// turn, each one within two turns, with its archives. Most of them are within
/// one turn: later than that the program takes no order to a host there. So the
/// anchors must land soon after a turn's end.
///
/// (No two runs are alike. The slowest turn of forty runs took 565 to 993
/// seconds, and the last anchor of a middling turn 18 to 65.)
#[tokio::test(start_paused = true)]
async fn fkc_pace_67_provinces_are_settled_every_turn() {
    let mut r = Run::start(67, ORDERS).await;
    r.until(TURN * 18).await;
    r.report("67 provinces for 3 h");
    let after = r.settled_after(1..16);
    say(&format!("  turns settled after {}", spread(&after)));
    let anchored = r.anchored_after(1..16);
    say(&format!("  their last anchor after {}", spread(&anchored)));
    say(&format!("  the slowest: {}", r.slowest(1..16)));
    assert!(after[after.len() - 1] < TURN * 2, "{after:?}");
    let in_time = after.iter().filter(|t| **t < TURN).count();
    assert!(in_time * 3 >= after.len() * 2, "{after:?}");
    let half = anchored[anchored.len() / 2];
    assert!(half < Duration::from_secs(120), "{anchored:?}");
    r.check();
}

/// The keeper stops for 100 turns and goes on. It reads the 3,000 orders of
/// that time first (two hours), then it settles the turns four times faster
/// than new ones come, and it opens no reveal window it could miss.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_stop_of_100_turns_is_caught_up() {
    let mut r = Run::start(67, ORDERS).await;
    r.until(TURN * 3).await;
    tokio::time::sleep(TURN * 100).await;
    // (forty runs took seven to nine hours)
    let behind = r.catches_up(2, 10).await;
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
    // (forty runs took one to three hours)
    let behind = r.catches_up(2, 5).await;
    assert!(behind[0] >= 20, "{behind:?}");
    r.report("67 provinces, 21 turns without money");
    say(&format!("  turns behind, every 10 min: {behind:?}"));
    assert!(behind[behind.len() - 1] <= 2, "{behind:?}");
    r.check();
}

/// A catch-up on a node in trouble: for ten minutes it refuses every
/// transaction, and later a read now and then; and once, while windows are
/// open, it answers no read of the history for three minutes. Turns settle
/// later, and no march is lost.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_catch_up_on_a_failing_node_loses_no_march() {
    let mut r = Run::start(67, ORDERS).await;
    r.until(TURN * 3).await;
    tokio::time::sleep(TURN * 30).await;
    {
        let back = r.node.now();
        let mut c = r.node.chain();
        c.advance();
        let at = Addresses::new(c.program, SEASON);
        c.refuses = back + TURN;
        c.deaf = back + TURN * 2..back + TURN * 2 + Duration::from_secs(180);
        c.flaky = (0..36u32)
            .flat_map(|b| (0..abi::REGIONS).map(move |r| (b, r)))
            .map(|(b, r)| at.anchor(b, r))
            .collect();
        let villages: Vec<Address> = c.marches.iter().map(|m| m.holding).collect();
        c.flaky.extend(villages);
    }
    let behind = r.catches_up(2, 4).await;
    r.report("67 provinces, a stop of 30 turns and a failing node");
    say(&format!("  turns behind, every 10 min: {behind:?}"));
    assert!(behind[behind.len() - 1] <= 2, "{behind:?}");
    let reads = r.node.chain().reads;
    assert!(reads > 3, "{reads}");
    let unread = std::mem::take(&mut r.errors);
    say(&format!("  passes that ended in an error: {unread:?}"));
    assert!(!unread.is_empty());
    r.check();
}

/// Every transaction lands twelve seconds later than usual, as in a busy hour
/// of the real chain: the keeper has sent most of them twice by then, and looks
/// for an anchor longer than it usually takes. It keeps up, catches up a stop
/// of ten turns, and no march is lost.
#[tokio::test(start_paused = true)]
async fn fkc_pace_late_landings_lose_no_march() {
    let mut r = Run::start(67, ORDERS).await;
    r.node.chain().slow = Duration::from_secs(12);
    r.until(TURN * 6).await;
    tokio::time::sleep(TURN * 10).await;
    let behind = r.catches_up(2, 4).await;
    r.until(r.node.now() + TURN * 3).await;
    r.report("67 provinces, a stop of 10 turns, every transaction 12 s late");
    say(&format!("  turns behind, every 10 min: {behind:?}"));
    assert!(behind[behind.len() - 1] <= 2, "{behind:?}");
    r.check();
}

/// The keeper stays with the marches of one turn, whose Reveals get lost. The
/// anchor of the next turn went out with the first one's, and lands when the
/// keeper has stopped looking for it. Its marches are revealed then, and do not
/// wait for the others. (Now and then a look lasts long enough to see it all
/// the same. A keeper that forgot it failed every second time, so: four times.)
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_late_anchor_is_seen_while_others_are_revealed() {
    for _ in 0..4 {
        // (three marches a turn, to one place, and no other order)
        let mut r = Run::with(67, 3, 3).await;
        r.until(TURN * 5).await;
        tokio::time::sleep(TURN * 3).await;
        {
            let mut c = r.node.chain();
            // (one can land for 36 s, as long as its blockhash is good)
            c.late = (6, Duration::from_secs(27));
            c.lost = (5, Duration::from_secs(150));
        }
        // How long after its anchor each march of `turn` was revealed.
        let of = |r: &Run, turn: u32| -> Vec<Duration> {
            let c = r.node.chain();
            let opened: HashMap<(u32, u8), Duration> = c.opened.iter().copied().collect();
            let marches = c.marches.iter().filter(|m| m.left && m.arrive == turn);
            let after = marches.filter_map(|m| Some(m.revealed? - opened[&(turn, m.region())]));
            after.collect()
        };
        let last = r.node.now() + TURN * 12;
        while of(&r, 5).len() + of(&r, 6).len() < 6 && r.node.now() < last {
            r.until(r.node.now() + TURN).await;
        }
        let (busy, late) = (of(&r, 5), of(&r, 6));
        say(&format!(
            "  the first turn's {busy:?}, the late one's {late:?}"
        ));
        assert_eq!((busy.len(), late.len()), (3, 3));
        assert!(busy.iter().all(|a| *a >= Duration::from_secs(150)));
        assert!(late.iter().all(|a| *a < Duration::from_secs(120)));
        r.check();
    }
}

/// Windows are open when a part of a pass ends: their anchors landed after the
/// keeper had looked for them, or they are another keeper's; its process died
/// and another one, which has read nothing yet, has just begun; or the node
/// does not answer its reads of the history. Their marches are revealed before
/// the next part begins, with what the keeper knows, and nothing else goes out.
#[tokio::test(start_paused = true)]
async fn fkc_pace_open_windows_are_served_between_the_parts_of_a_pass() {
    for what in ["late", "another keeper's", "a new process", "no history"] {
        let mut r = Run::mortal("between", 0).await;
        r.until(TURN * 3).await;
        if what == "another keeper's" {
            // (no march of this world arrives in turn 3)
            r.k.cfg.roles.retain(|role| role != "beacon");
            r.until(end_of(4) + Duration::from_secs(20)).await;
            r.node.chain().others_post(4);
        } else {
            r.opens_a_turn().await;
        }
        if what == "a new process" {
            r.starts_again(RESTART).await;
        }
        if what == "no history" {
            let now = r.node.now();
            r.node.chain().deaf = now..now + TURN;
            assert!(r.k.refresh_discovery(None).await.is_err());
        }
        // (each Reveal that was sent, not what became of it)
        let reveals = |r: &Run| {
            let c = r.node.chain();
            let tries = c.marches.iter().flat_map(|m| &m.tries);
            let sent = tries.filter(|t| ["sent", "lost on its way"].contains(&t.1.as_str()));
            sent.count()
        };
        let before = reveals(&r);
        assert!(r.node.chain().unrevealed() > 0, "{what}");
        let now = r.k.port.clock().await.unwrap();
        let mut did = StepReport::default();
        let served = r.k.marches_between(now.slot, now.unix_timestamp, &mut did);
        served.await.unwrap();
        assert_eq!(r.node.chain().unrevealed(), 0, "{what}");
        assert!(did.sent > 0, "{what}");
        assert_eq!(did.sent, reveals(&r) - before, "{what}");
        // (all other writes wait until the keeper has read the rest)
        let read = !["a new process", "no history"].contains(&what);
        assert_eq!(r.k.engine.feed_writes_allowed(), read, "{what}");
        r.check();
    }
}

/// A keeper whose only role is to post the anchors reads no history. The one
/// before it did, and has kept it: a new process looks there for open windows,
/// and then it posts as before.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_keeper_of_anchors_alone_goes_on_after_a_restart() {
    let mut r = Run::kept("anchors", 0, 0).await;
    r.until(TURN * 2).await;
    r.starts_again(RESTART).await;
    r.k.cfg.roles = vec!["beacon".into()];
    r.until(TURN * 6).await;
    let c = r.node.chain();
    for turn in 0..5 {
        let posted = c.opened.iter().filter(|o| o.0 .0 == turn).count();
        assert_eq!(posted, usize::from(abi::REGIONS), "turn {turn}");
    }
}

/// keeper-rent: what a long catch-up locks comes back. The keeper is away for
/// 300 turns, 44 more than its window; it posts their anchors, dies among them,
/// and another process archives those it has not posted itself, and the ones
/// from before the stop.
#[tokio::test(start_paused = true)]
async fn fkc_pace_the_rent_of_a_long_stop_comes_back() {
    let mut r = Run::with(67, 0, 0).await;
    r.until(TURN * 3).await;
    tokio::time::sleep(TURN * 300).await;
    let back = r.node.now();
    r.dies(back + TURN * 3, RESTART).await;
    let old = |r: &Run| {
        let c = r.node.chain();
        let of = |m: &[u8; 8], bell: usize| {
            let all = c.accounts.values().filter(|a| a.data.starts_with(m));
            all.filter(|a| u32_at(&a.data, bell) < 47).count()
        };
        let anchors = of(magic::BELL_ANCHOR, l::bell_anchor::BELL);
        (anchors, of(magic::SEED_CACHE, l::seed_cache::BELL))
    };
    let mut held = vec![old(&r)];
    for hour in 1..=8 {
        r.until(back + TURN * 6 * hour).await;
        held.push(old(&r));
    }
    r.report("67 provinces without players, a stop of 300 turns");
    say(&format!(
        "  anchors and caches of turns 0 to 46, every hour: {held:?}"
    ));
    assert!(held[0].0 > 100, "{held:?}");
    assert_eq!(held[8], (0, 0), "{held:?}");
    assert!(r.lag(r.node.now()) <= 2 && r.errors.is_empty());
}

/// keeper-silent: a stop is caught up with as much money as `--check-funding`
/// asks for and hardly more. The keeper posts the anchors of up to 24 turns
/// ahead of those it settles, and with a node of its own it posts sixty turns'
/// between two looks at its wallets. It said that somebody else had its keys,
/// and that its money was as good as gone.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_catch_up_with_enough_money_raises_no_alarm() {
    for own in [false, true] {
        let dir = format!("wylls-keeper-pace-funded-{own}-{}", std::process::id());
        let store = std::env::temp_dir().join(dir);
        let _ = std::fs::remove_dir_all(&store);
        // (archived after two days, as World 4)
        let mut r = Run::on(Some(store), 3, 67, 0, 0).await;
        r.until(TURN * 6).await;
        r.node.chain().own = own;
        tokio::time::sleep(TURN * 200).await;
        r.pay(FUNDED);
        // (the keeper before this one wrote no balances down, as World 4's)
        let journal = r.k.journal.as_ref().expect("a journal");
        journal
            .set_cursor(crate::health::SAMPLES_CURSOR, "")
            .unwrap();
        r.starts_again(RESTART).await;
        (r.paid, r.said) = (false, vec![]);
        let behind = r.catches_up(1, 12).await;
        r.report(&format!("a stop of 200 turns, a node of its own: {own}"));
        say(&format!("  turns behind, every 10 min: {behind:?}"));
        for l in r.said.iter().filter(|l| l.contains("money")) {
            say(&format!("  {l}"));
        }
        assert!(behind[behind.len() - 1] <= 1, "{behind:?}");
        let word = |w: &str| r.said.iter().filter(|l| l.contains(w)).count();
        assert_eq!((word("money critical"), word("money empty")), (0, 0));
        assert!(word("money ok") > 0 && r.errors.is_empty());
        r.pays_for_itself();
    }
}

/// World 4's keeper stopped with too much in its 150 march wallets and nothing
/// in the 32 that pay for the turns. The next one moves it, and looks who can
/// pay behind the last of 180 transfers. While others send half of what a
/// public node takes, that is nearly always after the five minutes in which a
/// top-up that is not stuck has come. It said that its money was gone, with
/// 60 SOL in the funders.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_purse_that_is_being_filled_is_not_empty() {
    let dir = format!("wylls-keeper-pace-purse-{}", std::process::id());
    let store = std::env::temp_dir().join(dir);
    let _ = std::fs::remove_dir_all(&store);
    // (nobody plays, as in World 4: else the keeper has the orders of 200 turns
    // to read before it writes anything)
    let mut r = Run::on(Some(store), 3, 67, 0, 0).await;
    r.until(TURN * 6).await;
    r.node.chain().busy = 4;
    tokio::time::sleep(TURN * 200).await;
    r.pay(15_000_000_000);
    let pools = &r.k.payers;
    for (keys, each) in [
        (&pools.reveal.keys, 36_000_000),
        (&pools.delay.keys, 1_000_000),
    ] {
        for w in keys {
            let holds = (w.pubkey(), wallet(each));
            r.node.chain().accounts.insert(holds.0, holds.1);
        }
    }
    r.starts_again(RESTART).await;
    r.said.clear();
    let (back, mut waited) = (r.node.now(), 0);
    for look in 1..=180 {
        r.until(back + Duration::from_secs(10) * look).await;
        let since = r.k.health.funding.as_ref().and_then(|f| f.unpaid_since);
        waited = waited.max(since.map_or(0, |s| unix_at(r.node.now()) - s));
    }
    r.report("a stop of 200 turns, World 4's wallets");
    let word = |w: &str| r.said.iter().filter(|l| l.contains(w)).count();
    // (both are chance, so they are only printed: in eighty runs it was 104 s
    // to 717 s, and a line is written at a new turn or a change. What the line
    // says after which wait: fkc_health_unpaid_writes_are_empty_when_…)
    say(&format!(
        "  writes waited for money for {waited} s; {} lines said that the wallets are being filled",
        word("the funders are filling the wallets"),
    ));
    for l in r.said.iter().filter(|l| l.contains("money")) {
        say(&format!("  {l}"));
    }
    assert_eq!((word("money critical"), word("money empty")), (0, 0));
    // (one that has just paid may stand before its next top-up)
    let last = r.k.health.funding.as_ref().expect("a reading");
    let can_pay = last.money.delay.can_pay;
    assert!(can_pay > 24, "{can_pay} of 32 can pay");
}

/// systemd starts a keeper that has died again after five seconds.
const RESTART: Duration = Duration::from_secs(5);

/// What each of the four funders holds in it: `--check-funding` says that the
/// money is enough from about 2.8 SOL on, and with it the turns are paid for
/// five days.
const FUNDED: u64 = 2_900_000_000;

/// The keeper's process dies once a turn, each time ten seconds later in the
/// turn: before its anchors are sent, while they are on their way, in the
/// middle of the Reveals. The next one knows what was on its way and what was
/// not, and reveals the rest in time.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_keeper_that_dies_in_a_window_reveals_its_marches() {
    for age in AGES {
        let mut r = Run::mortal("window", age).await;
        let first = age as usize;
        let turns = first + 3..first + 16;
        for (n, b) in turns.clone().enumerate() {
            let at = end_of(b) + Duration::from_secs(10 * n as u64);
            r.dies(at, RESTART).await;
        }
        r.until(TURN * (age + 18)).await;
        r.report(&format!(
            "a world {age} turns old for 3 h, and the keeper dies once a turn"
        ));
        let after = r.settled_after(turns);
        say(&format!("  turns settled after {}", spread(&after)));
        // (within two, but where a second one starts before the first has
        // read all that happened while none was there)
        assert!(after[after.len() - 1] < TURN * 3, "{after:?}");
        r.check();
    }
}

/// The same in a catch-up: a new keeper every six minutes.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_catch_up_in_which_the_keeper_dies_loses_no_march() {
    for age in AGES {
        let mut r = Run::mortal("catch-up", age).await;
        r.until(TURN * (age + 3)).await;
        tokio::time::sleep(TURN * 20).await;
        let back = r.node.now();
        let mut behind = vec![r.lag(back)];
        while behind[behind.len() - 1] > 2 && behind.len() <= 30 {
            let at = back + Duration::from_secs(360) * behind.len() as u32;
            r.dies(at, RESTART).await;
            behind.push(r.lag(at));
        }
        r.until(r.node.now() + TURN).await;
        r.report(&format!(
            "a world {age} turns old, a stop of 20 turns, and the keeper dies every 6 min"
        ));
        say(&format!("  turns behind, every 6 min: {behind:?}"));
        assert!(behind[behind.len() - 1] <= 2, "{behind:?}");
        r.check();
    }
}

/// What the last process has read is served after one look at the node, before
/// anything that has happened since is fetched, a second for each.
#[tokio::test(start_paused = true)]
async fn fkc_pace_the_stored_history_comes_before_the_rest() {
    let mut r = Run::mortal("stored", 0).await;
    let at = TURN * 3 + Duration::from_secs(150);
    r.dies(at, RESTART).await;
    let kept = r.k.port.feed_kept().await;
    let fetched = || {
        let c = r.node.chain();
        c.calls.get("getTransaction").map_or(0, |n| n.0)
    };
    let before = fetched();
    let mut last = Cursor(0);
    while last < kept {
        let page = r.k.port.feed(last).await.unwrap();
        last = Cursor(page.last().expect("a record").seq);
    }
    assert!(kept > Cursor(50) && last == kept, "{kept:?}, {last:?}");
    assert_eq!(fetched(), before);
    assert!(!r.k.port.feed(last).await.unwrap().is_empty());
    assert!(fetched() > before);
}

/// Sixty marches arrive in a turn, every turn. They have five minutes, and the
/// node takes about one transaction a second.
#[tokio::test(start_paused = true)]
async fn fkc_pace_60_marches_a_turn_are_revealed_in_time() {
    let mut r = Run::with(67, 60, 60).await;
    r.until(TURN * 9).await;
    r.report("67 provinces, 60 marches a turn, for 90 min");
    // (those of four turns; at the end another turn's are on their way)
    assert!(r.revealed_after().0.len() >= 240);
    r.check();
}

/// The same after a stop, with 600 marches in the air: the keeper opens the
/// windows of a few turns at a time, no more than it can serve.
///
/// 30 marches a turn (4,320 a day) are as many as one keeper gets through on
/// a public node: it has no time left to itself then, stays three to five
/// turns behind and takes six to seven hours for the 20. It must not fall
/// further back.
#[tokio::test(start_paused = true)]
async fn fkc_pace_a_stop_with_600_marches_in_the_air_loses_none() {
    let mut r = Run::with(67, 30, 30).await;
    r.until(TURN * 3).await;
    tokio::time::sleep(TURN * 20).await;
    let behind = r.catches_up(5, 9).await;
    let caught_up = r.node.now();
    r.until(caught_up + TURN * 6).await;
    let then = r.lag(caught_up + TURN * 6);
    r.report("67 provinces, 30 marches a turn, a stop of 20 turns");
    say(&format!(
        "  turns behind, every 10 min: {behind:?}, and {then} an hour later"
    ));
    assert!(r.revealed_after().0.len() >= 600);
    assert!(
        behind[behind.len() - 1] <= 5 && then <= 6,
        "{behind:?} {then}"
    );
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

/// How many marches a turn a world of 67 provinces can take (a minute or two;
/// run it by name with `--ignored`). The first: 2,160 marches a day, and twice
/// as many other orders.
#[tokio::test(start_paused = true)]
#[ignore = "a table to read, not a check"]
async fn table_of_marches() {
    for (others, marches) in [(30, 15), (0, 30), (0, 60), (0, 90), (0, 120), (0, 180)] {
        let mut r = Run::with(67, others + marches, marches).await;
        r.until(TURN * 12).await;
        r.report(&format!(
            "67 provinces, {marches} marches and {others} other orders a turn, for 2 h"
        ));
        let after = r.settled_after(1..10);
        say(&format!("  turns settled after {}", spread(&after)));
        say(&format!("  turns behind at the end: {}", r.lag(TURN * 12)));
    }
}

/// World 4's repair: 67 provinces, an order of a player now and then, no
/// march, archived after two days, a long stop. Hour by hour: how far, and
/// what it takes out of the wallets.
#[tokio::test(start_paused = true)]
#[ignore = "a table to read, not a check"]
async fn table_of_the_repair() {
    let stop = knob("STOP", 1_049) as u32;
    let store = std::env::temp_dir().join(format!("wylls-repair-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&store);
    // (the turns before the stop are settled, and their rent is still out)
    let mut r = Run::on(Some(store), 85, 67, 1, 0).await;
    r.until(TURN * 86).await;
    let money = |r: &Run| {
        let c = r.node.chain();
        let p = &r.k.payers;
        let keys = [&p.funders.keys, &p.delay.keys, &p.reveal.keys];
        let keys = keys.into_iter().flatten();
        keys.map(|w| c.accounts.get(&w.pubkey()).map_or(0, |a| a.lamports))
            .sum::<u64>() as f64
            / 1e9
    };
    let held = |r: &Run| {
        let c = r.node.chain();
        let of = |m: &[u8; 8]| {
            c.accounts
                .values()
                .filter(|a| a.data.len() > 8 && a.data[..8] == m[..])
                .count()
        };
        (of(magic::BELL_ANCHOR), of(magic::SEED_CACHE))
    };
    let (full, before) = (money(&r), held(&r));
    tokio::time::sleep(TURN * stop).await;
    let back = r.node.now();
    say(&format!("REPAIR a stop of {stop} turns, SHARED={} LIMIT={} GAP={} SENDS={}: {} anchors and {} caches from before", knob("SHARED", 0), knob("LIMIT", LIMIT), knob("GAP", 400), knob("SENDS", 0), before.0, before.1));
    // (HOURS: how long it goes on looking after it has caught up)
    let (mut most, mut done) = ((0f64, 0), None);
    for h in 1..=knob("HOURS", 40) as u32 {
        let at = back + TURN * 6 * h;
        r.until(at).await;
        let (left, (a, c), out) = (r.lag(at), held(&r), full - money(&r));
        if out > most.0 {
            most = (out, h);
        }
        if done.is_none() || h % 6 == 0 {
            say(&format!("REPAIR   hour {h}: {left} turns behind, {out:.3} SOL out of the wallets, {a} anchors and {c} caches"));
        }
        if left <= 2 && done.is_none() {
            done = Some(h);
            r.report(&format!("REPAIR of {stop} turns"));
        }
        if done.is_some() && knob("HOURS", 0) == 0 {
            break;
        }
    }
    say(&format!("REPAIR   caught up after {done:?} hours; the most out of the wallets: {:.3} SOL after {} hours", most.0, most.1));
    say(&format!(
        "  taken from the herald: {}",
        r.node.chain().taken
    ));
}

#[path = "rehearse.rs"]
mod real;
