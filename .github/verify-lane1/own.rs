//! An independent verifier's own runs of the model in `pace.rs` (check, never merged).
//!
//! The knobs of a thread (each test has its own) change the node, the settings and what goes wrong. Nothing of the keeper is
//! changed. No key, no socket: as in `pace.rs`.

use super::*;
use std::cell::RefCell;
use std::os::unix::fs::PermissionsExt as _;

#[derive(Default)]
pub(super) struct Knobs {
    /// A paid node: how many calls, and how many sends among them, it takes in any one second.
    paid: Option<(usize, usize)>,
    /// What its 429 says in `Retry-After` (a public node says 10).
    retry: Option<u64>,
    /// How long its answers take, in parts of what `METHODS` says (0: the same).
    trip: f64,
    /// `keeper.toml`: `rpc_min_gap_ms`, `rpc_feed_gap_ms`, `rescan_bells`.
    gap: Option<u64>,
    feed_gap: Option<u64>,
    rescan: Option<u32>,
    /// What the herald has read costs the keeper no call (`feed_shared_archive`), but for one in sixteen.
    shared: bool,
    /// The others on the public node take so many more calls of each method.
    more_others: usize,
    /// Meanwhile the node answers every call with an error.
    blind: Range<Duration>,
    /// Meanwhile no relay of drand answers.
    no_rounds: Range<Duration>,
    /// The program refuses these, and the Reveal of this one march.
    refuse: Vec<Ix>,
    refuse_march: Option<usize>,
    /// Meanwhile every second answer is an error.
    shaky: Range<Duration>,
    shaken: u64,
    /// A crowded chain: what a write must pay for each unit of its cost, in thousandths of a lamport, to land.
    dear: u64,
    /// What each of the four funders gets (0: fifteen).
    each: u64,
    /// By the lowest class or not, and the price: how many landed, how many were too cheap.
    prices: BTreeMap<(bool, u64), (u64, u64)>,
    calls: VecDeque<Duration>,
    sends: VecDeque<Duration>,
    asked: u64,
    /// The herald: when it last had everything that is final, when it was last looked at; the longest it had not (`unreadSecs` of
    /// `/h/status`), and how long it was more than five minutes (the page's own line for it).
    whole_at: Duration,
    seen_at: Duration,
    unread: Duration,
    unread_long: Duration,
}

thread_local! {
    static KNOBS: RefCell<Knobs> = RefCell::default();
}

fn knob<T>(f: impl FnOnce(&mut Knobs) -> T) -> T {
    KNOBS.with(|k| f(&mut k.borrow_mut()))
}

const SECOND: Duration = Duration::from_secs(1);
const HOUR: Duration = Duration::from_secs(3_600);

// ------------------------------------------------------------ what `pace.rs` asks

/// Is this version too cheap for a crowded chain? What is always sent at the lowest price (archives, closes, transfers between the
/// keeper's wallets) lands all the same: only the dear writes are asked about here.
pub(super) fn too_cheap(t: &Transaction) -> bool {
    let dear = knob(|k| k.dear);
    if dear == 0 {
        return false;
    }
    let m = &t.message;
    let lowest = m.instructions.iter().any(|ix| {
        let id = m.account_keys[ix.program_id_index as usize];
        let kind = body::tag_of(&ix.data);
        id == addr::system_program()
            || (id != addr::compute_budget_program()
                && matches!(kind, Ok(Ix::ArchiveAnchors | Ix::CloseSeedCache)))
    });
    let (paid, _) = tx::priority(m);
    let cheap = !lowest && paid < dear;
    knob(|k| {
        let n = k
            .prices
            .entry((lowest, paid.div_ceil(50) * 50))
            .or_default();
        n.0 += u64::from(!cheap);
        n.1 += u64::from(cheap);
    });
    cheap
}

pub(super) fn config(c: &mut KeeperConfig) {
    knob(|k| {
        c.rpc_min_gap_ms = k.gap.or(c.rpc_min_gap_ms);
        c.rpc_feed_gap_ms = k.feed_gap.or(c.rpc_feed_gap_ms);
        c.rescan_bells = k.rescan.unwrap_or(c.rescan_bells);
    });
}

pub(super) fn takes(method: &str, at: Duration) -> Option<(bool, Duration)> {
    knob(|k| {
        let (calls, sends) = k.paid?;
        let ms = METHODS.iter().find(|m| m.0 == method).expect("a method").1;
        for q in [&mut k.calls, &mut k.sends] {
            while q.front().is_some_and(|t| at >= *t + SECOND) {
                q.pop_front();
            }
        }
        let send = method == "sendTransaction";
        let takes = k.calls.len() < calls && (!send || k.sends.len() < sends);
        if takes {
            k.calls.push_back(at);
            if send {
                k.sends.push_back(at);
            }
        }
        let far = if k.trip == 0.0 { 1.0 } else { k.trip };
        let spread = 0.7 + 0.9 * (at.as_nanos() % 997) as f64 / 997.0;
        Some((takes, Duration::from_millis(ms).mul_f64(far * spread)))
    })
}

/// With a paid node for the keeper the herald stays alone on the public one.
pub(super) fn herald(method: &str) -> Option<(bool, Duration)> {
    let ms = if method == "getTransaction" {
        1_050
    } else {
        400
    };
    knob(|k| k.paid.map(|_| (true, Duration::from_millis(ms))))
}

pub(super) fn more_others() -> usize {
    knob(|k| k.more_others)
}

pub(super) fn shared(c: &Chain, method: &str, p: &Value) -> Option<(bool, Duration)> {
    if method != "getTransaction" || !knob(|k| k.shared) {
        return None;
    }
    let sig: Signature = p[0].as_str()?.parse().ok()?;
    if *c.place.get(&sig)? >= c.herald.read {
        return None;
    }
    let asked = knob(|k| {
        k.asked += 1;
        k.asked
    });
    (asked % 16 != 0).then_some((true, Duration::ZERO))
}

pub(super) fn headers(wait: (String, String)) -> Vec<(String, String)> {
    knob(|k| match (k.paid, k.retry) {
        (None, _) => vec![wait],
        (_, None) => vec![],
        (_, Some(s)) => vec![(wait.0, s.to_string())],
    })
}

pub(super) fn herald_at(now: Duration, whole: bool) {
    knob(|k| {
        let since = now.saturating_sub(k.whole_at);
        k.unread = k.unread.max(since);
        if since >= SECOND * 300 {
            k.unread_long += now.saturating_sub(k.seen_at);
        }
        k.seen_at = now;
        if whole {
            k.whole_at = now;
        }
    });
}

pub(super) fn blind(now: Duration) -> bool {
    knob(|k| {
        k.shaken += u64::from(k.shaky.contains(&now));
        k.blind.contains(&now) || k.shaky.contains(&now) && k.shaken % 2 == 1
    })
}

pub(super) fn no_rounds(now: Duration) -> bool {
    knob(|k| k.no_rounds.contains(&now))
}

pub(super) fn refuses(kind: Ix) -> bool {
    knob(|k| k.refuse.contains(&kind))
}

pub(super) fn refuses_march(i: usize) -> bool {
    knob(|k| k.refuse_march == Some(i))
}

// ------------------------------------------------------------ what is looked at

/// All the keeper's wallets hold.
fn purse(r: &Run) -> u64 {
    let p = &r.k.payers;
    let c = r.node.chain();
    let all = p
        .funders
        .keys
        .iter()
        .chain(&p.reveal.keys)
        .chain(&p.delay.keys);
    all.map(|w| c.accounts.get(&w.pubkey()).map_or(0, |a| a.lamports))
        .sum()
}

/// Accounts of a kind on chain, and their rent in SOL.
fn on_chain(r: &Run, what: &[u8]) -> (usize, f64) {
    let c = r.node.chain();
    let of = c.accounts.values().filter(|a| a.data.starts_with(what));
    of.fold((0, 0.0), |(n, sol), a| {
        (n + 1, sol + a.lamports as f64 / 1e9)
    })
}

struct Books {
    name: String,
    had: u64,
    back: Duration,
}

impl Books {
    fn hours(&self, r: &Run) -> f64 {
        (r.node.now() - self.back).as_secs_f64() / 3_600.0
    }

    fn say(&self, r: &Run) {
        let now = r.node.now();
        let (anchors, a) = on_chain(r, magic::BELL_ANCHOR);
        let (caches, s) = on_chain(r, magic::SEED_CACHE);
        let (archives, v) = on_chain(r, magic::ANCHOR_ARCHIVE);
        let out = (self.had as f64 - purse(r) as f64) / 1e9;
        let (sent, busy) = {
            let c = r.node.chain();
            (c.sent, c.calls.values().map(|n| n.1).sum::<u64>())
        };
        let lost = r.revealed_after().1;
        let left = {
            let c = r.node.chain();
            c.history.len() - c.herald.read
        };
        let (since, most, long) = knob(|k| {
            let of = (now.saturating_sub(k.whole_at), k.unread, k.unread_long);
            (k.unread, k.unread_long) = (Duration::ZERO, Duration::ZERO);
            of
        });
        say(&format!(
            "OWN {}:   the herald: {left} transactions behind, unread {} s; since the last line at most {} s, {} min of it over 5 min",
            self.name,
            since.as_secs(),
            most.as_secs(),
            long.as_secs() / 60
        ));
        say(&format!(
            "OWN {}: {:.1} h: {} behind, {anchors} anchors ({a:.2} SOL), {caches} caches ({s:.2}), {archives} archives ({v:.2}), out of the wallets {out:.2} SOL, {sent} sent, {busy} times 429, {lost} marches lost",
            self.name,
            self.hours(r),
            r.lag(now)
        ));
    }
}

fn dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("own-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

/// World 4: 85 turns old, then nothing for `turns`; another keeper starts, with `each` in every funder.
async fn stopped(name: &str, k: Knobs, turns: u32, each: u64, players: (u32, u32)) -> (Run, Books) {
    knob(|x| *x = Knobs::default());
    let mut r = Run::on(Some(dir(name)), 85, 67, players.0, players.1).await;
    r.until(TURN * 87).await;
    tokio::time::sleep(TURN * turns).await;
    r.pay(each);
    let journal = r.k.journal.as_ref().expect("a journal");
    let empty = journal.set_cursor(crate::health::SAMPLES_CURSOR, "");
    empty.expect("a cursor");
    r.said.clear();
    r.k.health.lines.clear();
    let b = Books {
        name: name.into(),
        had: purse(&r),
        back: r.node.now(),
    };
    knob(|x| {
        *x = k;
        (x.whole_at, x.seen_at) = (b.back, b.back);
    });
    r.starts_again(RESTART).await;
    (r, b)
}

/// The first 90 minutes after a long stop, as somebody at the log reads them: every line it says. The turn wallets
/// and the march wallets hold `delay` and `reveal` each when it starts, the funders 15 SOL each.
async fn first_lines(name: &str, k: Knobs, funder: u64, delay: u64, reveal: u64) {
    knob(|x| *x = Knobs::default());
    let mut r = Run::on(Some(dir(name)), 85, 67, 1, 0).await;
    r.until(TURN * 87).await;
    tokio::time::sleep(TURN * 1_049).await;
    {
        let p = &r.k.payers;
        let each = [
            (&p.funders.keys, funder),
            (&p.delay.keys, delay),
            (&p.reveal.keys, reveal),
        ];
        let mut c = r.node.chain();
        for (keys, sol) in each {
            for w in keys {
                c.accounts.insert(w.pubkey(), wallet(sol));
            }
        }
    }
    let journal = r.k.journal.as_ref().expect("a journal");
    let empty = journal.set_cursor(crate::health::SAMPLES_CURSOR, "");
    empty.expect("a cursor");
    r.said.clear();
    r.k.health.lines.clear();
    let back = r.node.now();
    knob(|x| {
        *x = k;
        (x.whole_at, x.seen_at) = (back, back);
    });
    println!("OWN {name}: AT {:?} it starts", crate::clock::now());
    r.starts_again(RESTART).await;
    let mut n = 0;
    while r.node.now() < back + HOUR + HOUR / 2 {
        let at = r.node.now() + SECOND * 30;
        r.until(at).await;
        for l in said(&r).iter().skip(n) {
            let min = (r.node.now() - back).as_secs_f64() / 60.0;
            say(&format!("OWN {name}: by {min:.0} min: {l}"));
            n += 1;
        }
    }
    knob(|x| *x = Knobs::default());
}

#[tokio::test(start_paused = true)]
async fn own_first_lines_full() {
    let k = Knobs {
        shared: true,
        ..Knobs::default()
    };
    first_lines("first-full", k, 15_000_000_000, 1_000_000, 48_000_000).await;
}

#[tokio::test(start_paused = true)]
async fn own_first_lines_nothing_moved_in() {
    let k = Knobs {
        shared: true,
        ..Knobs::default()
    };
    first_lines(
        "first-nothing-moved-in",
        k,
        1_000_000,
        1_000_000,
        48_000_000,
    )
    .await;
}

#[tokio::test(start_paused = true)]
async fn own_first_lines_really_empty() {
    let k = Knobs {
        shared: true,
        ..Knobs::default()
    };
    first_lines("first-really-empty", k, 1_000_000, 1_000_000, 1_000_000).await;
}

#[tokio::test(start_paused = true)]
async fn own_first_lines_ten() {
    let k = Knobs {
        shared: true,
        ..Knobs::default()
    };
    first_lines("first-ten", k, 2_500_000_000, 1_000_000, 48_000_000).await;
}

async fn catches_up(r: &mut Run, b: &Books, hours: u32) -> bool {
    let mut n = 0;
    while r.lag(r.node.now()) > 2 && r.node.now() < b.back + HOUR * hours {
        let at = r.node.now() + TURN;
        r.until(at).await;
        n += 1;
        if n % 6 == 0 {
            b.say(r);
        }
    }
    let done = r.lag(r.node.now()) <= 2;
    say(&format!(
        "OWN {}: caught up: {done}, after {:.1} h",
        b.name,
        b.hours(r)
    ));
    b.say(r);
    done
}

/// From now on players send `orders` a turn, `marching` of them marches.
fn players(r: &Run, orders: u32, marching: u32) {
    let mut c = r.node.chain();
    let turn = (c.t0.elapsed().as_secs() / TURN.as_secs()) as u32;
    (c.orders, c.marching, c.ordered) = (orders, marching, (turn + 3) * orders);
}

const PLENTY: u64 = 100_000_000_000;

fn paid(sends: usize, retry: Option<u64>) -> Knobs {
    Knobs {
        paid: Some((50, sends)),
        retry,
        gap: Some(20),
        feed_gap: Some(20),
        shared: true,
        ..Knobs::default()
    }
}

// ------------------------------------------------------------ the rent of the gap

/// So much in each of the four funders.
const FIFTEEN: u64 = 15_000_000_000;

/// The rent that is out, and what of it should be at home again.
struct Rent {
    anchors: usize,
    caches: usize,
    /// Anchors that could have gone into an archive three hours ago or more.
    overdue: usize,
    /// Caches whose anchor is in its archive.
    open: usize,
    /// Second caches of one anchor (rent paid twice).
    twice: usize,
    /// Anchors and caches of turns before the one asked for.
    gap: (usize, usize),
    /// SOL in all accounts that the keeper pays for in this model.
    sol: f64,
}

impl Rent {
    fn words(&self) -> String {
        format!(
            "rent out {:.2} SOL: {} anchors ({} overdue), {} caches ({} of them with their anchor archived, {} second ones); of the turns before the start {} anchors and {} caches",
            self.sol, self.anchors, self.overdue, self.caches, self.open, self.twice, self.gap.0, self.gap.1
        )
    }
}

fn rent(r: &Run, before: u32) -> Rent {
    let c = r.node.chain();
    let now = unix_at(c.t0.elapsed());
    let mut anchors: HashSet<(u32, u8)> = HashSet::new();
    let mut caches: HashMap<(u32, u8), usize> = HashMap::new();
    let (mut overdue, mut sol) = (0, 0);
    let paid = [
        magic::BELL_ANCHOR,
        magic::SEED_CACHE,
        magic::ANCHOR_ARCHIVE,
        magic::ARRIVAL_SLOT,
    ];
    for a in c.accounts.values() {
        if paid.iter().any(|m| a.data.starts_with(&m[..])) {
            sol += a.lamports;
        }
        if a.data.starts_with(magic::BELL_ANCHOR) {
            use l::bell_anchor as an;
            anchors.insert((u32_at(&a.data, an::BELL), a.data[an::REGION]));
            let posted = u64_at(&a.data, an::A) as i64;
            overdue += usize::from(now >= posted + c.archive_after + 3 * 3_600);
        } else if a.data.starts_with(magic::SEED_CACHE) {
            use l::seed_cache as sc;
            let of = (u32_at(&a.data, sc::BELL), a.data[sc::REGION]);
            *caches.entry(of).or_default() += 1;
        }
    }
    let old = |k: &&(u32, u8)| k.0 < before;
    Rent {
        anchors: anchors.len(),
        caches: caches.values().sum(),
        overdue,
        open: caches.keys().filter(|k| !anchors.contains(k)).count(),
        twice: caches.values().map(|n| n - 1).sum(),
        gap: (
            anchors.iter().filter(old).count(),
            caches.keys().filter(old).count(),
        ),
        sol: sol as f64 / 1e9,
    }
}

/// How many anchors each archive that landed took, and how many caches each transaction that closes some closed.
fn batches(r: &Run, since: Duration) -> (BTreeMap<u8, usize>, BTreeMap<usize, usize>) {
    let c = r.node.chain();
    let (mut archives, mut closes) = (BTreeMap::new(), BTreeMap::new());
    for x in c
        .landed
        .values()
        .filter(|x| x.at >= since && x.err.is_none())
    {
        let m = tx::from_wire(&x.wire).expect("a transaction").message;
        let mut n = 0;
        for ix in &m.instructions {
            if m.account_keys[ix.program_id_index as usize] != c.program {
                continue;
            }
            match body::tag_of(&ix.data).ok() {
                Some(Ix::ArchiveAnchors) => {
                    let d = body::ArchiveAnchors::decode(&ix.data).expect("ArchiveAnchors");
                    *archives.entry(d.n).or_default() += 1;
                }
                Some(Ix::CloseSeedCache) => n += 1,
                _ => {}
            }
        }
        if n > 0 {
            *closes.entry(n).or_default() += 1;
        }
    }
    (archives, closes)
}

/// A stop of 1,049 turns; another keeper starts and is watched until `hours` after that. The process dies at
/// the minutes named in `deaths`, in the middle of what it does then, and another one starts so many seconds later. Players come once
/// it has caught up. `way`: the emergency way, `rescan_bells = 5000` and one restart then.
async fn cure(
    name: &str,
    k: Knobs,
    then: (u32, u32),
    deaths: &[(u32, u64)],
    way: bool,
    hours: u32,
) {
    FULL.with(|f| *f.borrow_mut() = None);
    let each = if k.each == 0 { FIFTEEN } else { k.each };
    let mut was_face = String::new();
    let (mut r, b) = stopped(name, k, 1_049, each, (1, 0)).await;
    let first = (b.back.as_secs() / TURN.as_secs()) as u32;
    let was = rent(&r, first);
    say(&format!("OWN {name}: at the start: {}", was.words()));
    let mut seen = Seen {
        born: r.node.now(),
        ..Seen::default()
    };
    let mut deaths: VecDeque<(Duration, Duration)> = deaths
        .iter()
        .map(|&(m, s)| (b.back + SECOND * 60 * m, Duration::from_secs(s)))
        .collect();
    let (mut caught, mut home, mut most, mut twice) = (None, None, (0.0, 0.0), 0);
    let (mut lag, mut steps) = (0, 0);
    while b.hours(&r) < f64::from(hours) {
        let at = r.node.now() + TURN;
        if let Some((when, gone)) = deaths.front().copied().filter(|d| d.0 < at) {
            deaths.pop_front();
            let left = when.saturating_sub(r.node.now());
            dies(&mut r, left, gone, &mut seen).await;
            say(&format!(
                "OWN {name}: {:.2} h: the process died {} s ago, another one runs, {} behind",
                b.hours(&r),
                gone.as_secs(),
                r.lag(r.node.now())
            ));
        } else {
            run_on(&mut r, at, &mut seen).await;
        }
        steps += 1;
        let now = rent(&r, first);
        twice = twice.max(now.twice);
        let out = (b.had as f64 - purse(&r) as f64) / 1e9;
        let (now_face, more) = face(&r);
        if now_face != was_face || steps % 36 == 0 {
            say(&format!(
                "OWN {name}: FACE {:.1} h: {:.2} SOL in the wallets, {} overdue; it says: {now_face} ({more})",
                b.hours(&r),
                purse(&r) as f64 / 1e9,
                now.overdue
            ));
            was_face = now_face;
        }
        if out > most.0 {
            most = (out, b.hours(&r));
        }
        let behind = r.lag(r.node.now());
        if caught.is_some() {
            lag = lag.max(behind);
        } else if behind <= 2 {
            caught = Some(b.hours(&r));
            b.say(&r);
            say(&format!("OWN {name}: caught up: {}", now.words()));
            if then.0 > 0 {
                players(&r, then.0, then.1);
            }
            if way {
                knob(|x| x.rescan = Some(5_000));
                restart(&mut r, RESTART, &mut seen).await;
                say(&format!(
                    "OWN {name}: another keeper starts, rescan_bells {:?}",
                    r.k.cfg.rescan_bells
                ));
            }
        }
        if caught.is_some() && home.is_none() && now.gap == (0, 0) {
            home = Some(b.hours(&r));
            b.say(&r);
        }
        if steps % 36 == 0 || (b.hours(&r) > 47.0 && b.hours(&r) < 60.0 && steps % 6 == 0) {
            b.say(&r);
            say(&format!(
                "OWN {name}: {:.1} h: {}",
                b.hours(&r),
                now.words()
            ));
        }
    }
    let end = rent(&r, first);
    let out = (b.had as f64 - purse(&r) as f64) / 1e9;
    let (archives, closes) = batches(&r, b.back);
    say(&format!("OWN {name}: END: {}", end.words()));
    say(&format!(
        "OWN {name}: END: caught up after {caught:?} h; the last rent of the gap at home after {home:?} h; most SOL out {:.2} at {:.1} h; at {:.1} h {out:.2} out, of it {:.2} gone (fees); afterwards at most {lag} turns behind; at most {twice} second caches at a time",
        most.0, most.1, b.hours(&r), out + was.sol - end.sol
    ));
    let codes: Vec<String> = {
        let c = r.node.chain();
        let all = c.codes.iter();
        all.map(|((ix, code), n)| format!("{ix:?} {code}: {n}"))
            .collect()
    };
    say(&format!(
        "OWN {name}: END: archives by the anchors in them {archives:?}, closes by the caches in them {closes:?}; refused by the program, by code: {codes:?}"
    ));
    let warned: Vec<String> = said(&r)
        .into_iter()
        .filter(|l| l.contains("money critical") || l.contains("money empty"))
        .collect();
    say(&format!(
        "OWN {name}: END: FALSE ALARMS about the keys: {}; lines with \"money critical\" or \"money empty\": {} {:?}",
        thief(&r).len(),
        warned.len(),
        warned.first()
    ));
    let prices = knob(|k| std::mem::take(&mut k.prices));
    say(&format!(
        "OWN {name}: END: by the lowest class and price: landed, too cheap: {prices:?}"
    ));
    for l in thief(&r) {
        say(&format!("OWN {name}:   {l}"));
    }
    judge(name, &r, &mut seen);
    r.report(&format!("OWN {name}"));
}

/// In the catch-up of about ten hours, for once three hours long; in the first night, for eight hours; when the archives of the gap go.
const DEATHS: [(u32, u64); 11] = [
    (47, 5),
    (95, 5),
    (211, 10_800),
    (463, 5),
    (601, 5),
    (1_500, 28_800),
    (2_893, 5),
    (2_951, 5),
    (3_066, 600),
    (3_127, 5),
    (3_300, 5),
];
/// The same in a catch-up of three hours.
const QUICK_DEATHS: [(u32, u64); 9] = [
    (13, 5),
    (34, 5),
    (58, 3_600),
    (131, 5),
    (1_500, 28_800),
    (2_887, 5),
    (2_899, 5),
    (2_914, 600),
    (2_941, 5),
];

/// On a crowded chain only what bids (nearly) the most of its class lands.
#[tokio::test(start_paused = true)]
async fn own_dear_public() {
    let k = Knobs {
        dear: 490,
        ..Knobs::default()
    };
    cure("dear-public", k, (30, 6), &[], false, 56).await;
}
#[tokio::test(start_paused = true)]
async fn own_dear_paid() {
    let k = Knobs {
        dear: 490,
        ..paid(5, Some(1))
    };
    cure("dear-paid", k, (30, 6), &[], false, 56).await;
}
/// The program takes no archive at all: nothing of the rent ever comes back.
#[tokio::test(start_paused = true)]
async fn own_never_back() {
    let k = Knobs {
        refuse: vec![Ix::ArchiveAnchors],
        ..paid(5, Some(1))
    };
    cure("never-back", k, (30, 6), &[], false, 100).await;
}

/// No archive lands for days: what does the keeper say of its money, and when, beside what is really there?
#[tokio::test(start_paused = true)]
async fn own_dry_sixty() {
    let k = Knobs {
        refuse: vec![Ix::ArchiveAnchors],
        ..Knobs::default()
    };
    cure("dry-60", k, (30, 6), &[], false, 100).await;
}
#[tokio::test(start_paused = true)]
async fn own_dry_thirtysix() {
    let k = Knobs {
        refuse: vec![Ix::ArchiveAnchors],
        each: 9_000_000_000,
        ..Knobs::default()
    };
    cure("dry-36", k, (30, 6), &[], false, 125).await;
}

#[tokio::test(start_paused = true)]
async fn own_cure_public() {
    cure("cure-public", Knobs::default(), (0, 0), &[], false, 100).await;
}
#[tokio::test(start_paused = true)]
async fn own_cure_public_with_players() {
    let name = "cure-public-with-players";
    cure(name, Knobs::default(), (30, 6), &[], false, 100).await;
}
#[tokio::test(start_paused = true)]
async fn own_cure_paid() {
    cure("cure-paid", paid(5, Some(1)), (0, 0), &[], false, 100).await;
}
#[tokio::test(start_paused = true)]
async fn own_cure_public_with_deaths() {
    let name = "cure-public-with-deaths";
    cure(name, Knobs::default(), (30, 6), &DEATHS, false, 100).await;
}
#[tokio::test(start_paused = true)]
async fn own_cure_paid_with_deaths() {
    let name = "cure-paid-with-deaths";
    cure(name, paid(5, Some(1)), (30, 6), &QUICK_DEATHS, false, 100).await;
}
/// The emergency way once more.
#[tokio::test(start_paused = true)]
async fn own_way_public() {
    cure("way-public", Knobs::default(), (0, 0), &[], true, 100).await;
}
#[tokio::test(start_paused = true)]
async fn own_way_paid() {
    cure("way-paid", paid(5, Some(1)), (0, 0), &[], true, 100).await;
}

// ------------------------------------------------------------ somebody else has the keys

/// Somebody takes `sol` from the first funder `at` after the start, and again every ten minutes if `slow`: when does the keeper say so?
async fn theft(name: &str, k: Knobs, turns: u32, at: Duration, sol: f64, slow: bool, lands: bool) {
    let (mut r, b) = stopped(name, k, turns, FIFTEEN, (1, 0)).await;
    r.until(b.back + at).await;
    let before = thief(&r).len();
    let behind = r.lag(r.node.now());
    if !lands {
        // (longer than a blockhash lives: everything is sent, nothing lands, no error is said)
        r.node.chain().slow = SECOND * 120;
        let more = r.node.now() + SECOND * 300;
        r.until(more).await;
    }
    let t0 = r.node.now();
    let funder = r.k.payers.funders.keys[0].pubkey();
    let (mut taken, mut was) = (0.0, String::new());
    let hours = if slow { 30 } else { 2 };
    let mut minute = 0;
    while thief(&r).len() == before && r.node.now() < t0 + HOUR * hours {
        if minute == 0 || slow && minute % 10 == 0 {
            let mut c = r.node.chain();
            let a = c.accounts.get_mut(&funder).expect("a funder");
            let some = ((sol * 1e9) as u64).min(a.lamports);
            a.lamports -= some;
            taken += some as f64 / 1e9;
        }
        minute += 1;
        let next = r.node.now() + SECOND * 60;
        r.until(next).await;
        let (now, more) = face(&r);
        if slow && now != was {
            say(&format!(
                "OWN {name}: {taken:.1} SOL taken, {} min after the first: {now} ({more})",
                (r.node.now() - t0).as_secs() / 60
            ));
            was = now;
        }
    }
    let all = thief(&r);
    let after = (r.node.now() - t0).as_secs() / 60;
    match all.get(before) {
        Some(l) => say(&format!(
            "OWN {name}: {behind} turns behind, {taken:.1} SOL taken: SAID after {after} min: {l}"
        )),
        None => say(&format!(
            "OWN {name}: {behind} turns behind, {taken:.1} SOL taken: NOT SAID in {after} min"
        )),
    }
    say(&format!("OWN {name}: false ones before: {before}"));
}

#[tokio::test(start_paused = true)]
async fn own_theft_in_a_quiet_world() {
    let k = Knobs::default;
    theft("theft-quiet-2", k(), 1, HOUR * 6, 2.0, false, true).await;
    theft("theft-quiet-1.2", k(), 1, HOUR * 6, 1.2, false, true).await;
}
#[tokio::test(start_paused = true)]
async fn own_theft_in_a_catch_up() {
    let k = Knobs::default;
    theft("theft-catch-up-2", k(), 1_049, HOUR * 4, 2.0, false, true).await;
}
#[tokio::test(start_paused = true)]
async fn own_theft_in_a_catch_up_on_a_paid_node() {
    let k = || paid(5, Some(1));
    theft("theft-paid-2", k(), 1_049, HOUR, 2.0, false, true).await;
    theft("theft-paid-1.2", k(), 1_049, HOUR, 1.2, false, true).await;
}
#[tokio::test(start_paused = true)]
async fn own_theft_while_nothing_lands() {
    let k = paid(5, Some(1));
    theft("theft-nothing-lands-2", k, 1_049, HOUR, 2.0, false, false).await;
}
#[tokio::test(start_paused = true)]
async fn own_theft_slowly() {
    let k = Knobs::default();
    theft("theft-slowly-0.9", k, 1, HOUR * 6, 0.9, true, true).await;
}

// ------------------------------------------------------------ orders nobody can reveal, and a start without a node

/// The program refuses the Reveal of one march for good; the others of its turn and nation go on.
#[tokio::test(start_paused = true)]
async fn own_one_bad_order() {
    let name = "one-bad-order";
    knob(|k| {
        *k = Knobs {
            refuse_march: Some(40),
            ..Knobs::default()
        }
    });
    let mut r = Run::start(67, ORDERS).await;
    r.until(TURN * 24).await;
    judge(name, &r, &mut Seen::default());
    for l in said(&r).iter().filter(|l| l.contains("marches")) {
        say(&format!("OWN {name}:   {l}"));
    }
    r.report(&format!("OWN {name}"));
    knob(|k| *k = Knobs::default());
}

/// The node answers nothing for twelve minutes when the keeper starts; then every second answer is an error for half an hour, and it
/// starts forty times.
#[tokio::test(start_paused = true)]
async fn own_start_without_a_node() {
    let name = "start-without-a-node";
    knob(|k| *k = Knobs::default());
    let mut r = Run::on(Some(dir(name)), 3, 67, 30, 6).await;
    r.until(TURN * 6).await;
    let t0 = r.node.now();
    knob(|k| k.blind = t0..t0 + SECOND * 720);
    r.said.clear();
    r.starts_again(RESTART).await;
    say(&format!(
        "OWN {name}: started after {} s; said {:?}",
        (r.node.now() - t0).as_secs(),
        said(&r)
            .iter()
            .filter(|l| l.contains("the node"))
            .collect::<Vec<_>>()
    ));
    let on = r.node.now() + TURN * 4;
    r.until(on).await;
    let mut seen = Seen {
        born: r.node.now(),
        ..Seen::default()
    };
    let t0 = r.node.now();
    knob(|k| k.shaky = t0..t0 + SECOND * 36_000);
    for _ in 0..40 {
        restart(&mut r, RESTART, &mut seen).await;
        let on = r.node.now() + SECOND * 90;
        run_on(&mut r, on, &mut seen).await;
    }
    knob(|k| k.shaky = Duration::ZERO..Duration::ZERO);
    say(&format!(
        "OWN {name}: every second answer an error: 40 starts, {} more that failed, five quick ends in a row {} times: {:?}",
        seen.no_start, seen.given_up, seen.why
    ));
    let on = r.node.now() + TURN * 6;
    run_on(&mut r, on, &mut seen).await;
    judge(name, &r, &mut seen);
}

// ------------------------------------------------------------ how long it takes

async fn takes_so_long(name: &str, k: Knobs) {
    let (mut r, b) = stopped(name, k, 1_049, PLENTY, (1, 0)).await;
    catches_up(&mut r, &b, 60).await;
    r.report(&format!("OWN {name}"));
}

#[tokio::test(start_paused = true)]
async fn own_rate_public() {
    takes_so_long("rate-public", Knobs::default()).await;
}
#[tokio::test(start_paused = true)]
async fn own_rate_public_two_more_others() {
    let k = Knobs {
        more_others: 2,
        ..Knobs::default()
    };
    takes_so_long("rate-public-two-more-others", k).await;
}
#[tokio::test(start_paused = true)]
async fn own_rate_paid_says_nothing() {
    takes_so_long("rate-paid-5-sends-no-retry-after", paid(5, None)).await;
}
#[tokio::test(start_paused = true)]
async fn own_rate_paid_says_one_second() {
    takes_so_long("rate-paid-5-sends-retry-after-1", paid(5, Some(1))).await;
}
#[tokio::test(start_paused = true)]
async fn own_rate_paid_near() {
    let k = Knobs {
        trip: 0.4,
        ..paid(5, Some(1))
    };
    takes_so_long("rate-paid-5-sends-near", k).await;
}
#[tokio::test(start_paused = true)]
async fn own_rate_paid_without_a_limit_of_sends() {
    takes_so_long("rate-paid-50-sends", paid(50, Some(1))).await;
}
#[tokio::test(start_paused = true)]
async fn own_rate_paid_gap_220() {
    // (a gap that never makes a sixth send in a second)
    let k = Knobs {
        gap: Some(220),
        ..paid(5, Some(1))
    };
    takes_so_long("rate-paid-5-sends-gap-220", k).await;
}

/// Sixty marches a turn on the paid node.
#[tokio::test(start_paused = true)]
async fn own_rate_paid_60_marches() {
    for (name, k) in [
        ("no-retry-after", paid(5, None)),
        ("retry-after-1", paid(5, Some(1))),
    ] {
        knob(|x| *x = k);
        let mut r = Run::with(67, 60, 60).await;
        r.until(TURN * 9).await;
        r.report(&format!(
            "OWN paid node ({name}), 60 marches a turn for 90 min"
        ));
    }
}

// ------------------------------------------------------------ what it says

/// What an operator would see, whenever it changes.
fn face(r: &Run) -> (String, String) {
    let j = r.k.health.json(unix_at(r.node.now()));
    let of = |a: &str, b: &str| j[a][b].as_str().unwrap_or("-").to_string();
    let short = format!(
        "pace {}, money {}, stuck {}",
        of("settling", "state"),
        of("funding", "level"),
        of("stuck", "by")
    );
    let more = format!(
        "lag {}, days left {}, unpaid {}, an hour {}, stuck secs {}, lost {}",
        j["settling"]["lag_turns"],
        j["funding"]["days_left"],
        j["funding"]["unpaid_writes"],
        j["settling"]["turns_per_hour"],
        j["stuck"]["secs"],
        j["lost"]
    );
    (short, more)
}

/// Every line the keepers of this run have said.
fn said(r: &Run) -> Vec<String> {
    r.said.iter().chain(&r.k.health.lines).cloned().collect()
}

/// Those that say that somebody else has the keys.
fn thief(r: &Run) -> Vec<String> {
    let mut all = said(r);
    all.retain(|l| l.contains("left the keeper's wallets"));
    all
}

/// The lines it has said, by their kind (their words without the numbers), with the first of each.
fn lines(r: &Run) -> Vec<String> {
    let mut kinds: BTreeMap<String, (usize, String)> = BTreeMap::new();
    for l in &said(r) {
        let kind: String = l.chars().filter(|c| !c.is_ascii_digit()).take(60).collect();
        kinds.entry(kind).or_insert_with(|| (0, l.clone())).0 += 1;
    }
    kinds
        .into_values()
        .map(|(n, l)| format!("{n} times: {l}"))
        .collect()
}

async fn says(name: &str, k: Knobs, each: u64) {
    let (mut r, b) = stopped(name, k, 1_049, each, (1, 0)).await;
    let mut was = String::new();
    let mut minutes: BTreeMap<String, u64> = BTreeMap::new();
    let mut left = 0;
    let mut alarms = 0;
    let first = r.k.health.funding.as_ref().expect("a first look");
    for l in first.table() {
        say(&format!("OWN {name}: at the start: {l}"));
    }
    let mut hour = b.back + HOUR;
    while left < 60 && r.node.now() < b.back + HOUR * 40 {
        let at = r.node.now() + SECOND * 60;
        r.until(at).await;
        left = if r.lag(r.node.now()) > 2 { 0 } else { left + 1 };
        if r.node.now() >= hour {
            b.say(&r);
            hour += HOUR;
        }
        for l in thief(&r).iter().skip(alarms) {
            let l: String = l.chars().take(64).collect();
            say(&format!(
                "OWN {name}: alarm {} at {:.2} h, {} behind: {l}",
                alarms + 1,
                b.hours(&r),
                r.lag(r.node.now())
            ));
            alarms += 1;
        }
        let (now, more) = face(&r);
        *minutes.entry(now.clone()).or_default() += 1;
        if now != was {
            say(&format!("OWN {name}: {:.2} h: {now} ({more})", b.hours(&r)));
            let last = said(&r).into_iter().rev().find(|l| l.contains("money"));
            say(&format!(
                "OWN {name}:   its last line: {}",
                last.unwrap_or_default()
            ));
            was = now;
        }
    }
    b.say(&r);
    say(&format!("OWN {name}: minutes in each state: {minutes:?}"));
    say(&format!(
        "OWN {name}: FALSE ALARMS about the keys: {}",
        thief(&r).len()
    ));
    let all = said(&r);
    let warned = all.iter().filter(|l| l.starts_with("WARNING")).count();
    say(&format!(
        "OWN {name}: {} lines, {warned} of them begin with WARNING",
        all.len()
    ));
    for l in lines(&r) {
        say(&format!("OWN {name}:   {l}"));
    }
}

#[tokio::test(start_paused = true)]
async fn own_says_in_a_healthy_catch_up() {
    says("says-public-15-each", Knobs::default(), FIFTEEN).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_on_a_paid_node() {
    says("says-paid-15-each", paid(5, Some(1)), FIFTEEN).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_on_a_paid_node_that_says_nothing() {
    says("says-paid-no-retry-after", paid(5, None), FIFTEEN).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_on_a_paid_node_with_a_gap_of_100() {
    let k = Knobs {
        gap: Some(100),
        feed_gap: Some(100),
        ..paid(5, Some(1))
    };
    says("says-paid-gap-100", k, FIFTEEN).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_with_24_sol() {
    says("says-public-6-each", Knobs::default(), 6_000_000_000).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_with_24_sol_on_a_paid_node() {
    says("says-paid-6-each", paid(5, Some(1)), 6_000_000_000).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_with_10_sol() {
    says("says-public-2.5-each", Knobs::default(), 2_500_000_000).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_with_10_sol_on_a_paid_node() {
    says("says-paid-2.5-each", paid(5, Some(1)), 2_500_000_000).await;
}

// ------------------------------------------------------------ trouble

#[derive(Default)]
struct Seen {
    /// From when to when what was wrong.
    bad: Vec<(Duration, Duration, &'static str)>,
    /// What the keepers before this one have said they lost, and that the program refused.
    lost: u64,
    refused: u64,
    /// How often one ended itself, and could not start.
    exits: u64,
    no_start: u64,
    /// What it said at the end of each trouble of five minutes or more.
    said: BTreeMap<String, u64>,
    /// The most a turn or march wallet held, in parts of its ceiling, when, and which.
    fullest: (f64, Duration, Option<Address>),
    /// When the present process began.
    born: Duration,
    /// Marches a process took for lost although they stood in their place: revealed before it began (the model writes no
    /// record of a Reveal, the program does, so only here a new process cannot know), and revealed while it ran.
    taken_before: u64,
    taken_own: u64,
    /// Ends within a minute, one after the other, and how often they came to five: World 4's supervisor gives up then, and the
    /// world stands still until a person starts it (here it always goes on).
    quick: u32,
    given_up: u64,
    /// Why it could not start.
    why: BTreeMap<String, u64>,
}

impl Seen {
    fn ended(&mut self, lived: Duration) {
        self.quick = if lived < SECOND * 60 {
            self.quick + 1
        } else {
            0
        };
        self.given_up += u64::from(self.quick == 5);
    }

    fn no_start(&mut self, lived: Duration, why: &str) {
        self.ended(lived);
        self.no_start += 1;
        assert!(self.no_start < 50_000, "it never starts");
        let words: Vec<&str> = why.split_whitespace().take(9).collect();
        *self.why.entry(words.join(" ")).or_default() += 1;
    }
}

fn tally(r: &Run, seen: &mut Seen) {
    let c = r.node.chain();
    for (k, _) in r.k.play.transits.iter().filter(|(_, s)| s.missed) {
        match c.marches[march_by(k.0)].revealed {
            Some(at) if at >= seen.born => {
                seen.taken_own += 1;
                let m = &c.marches[march_by(k.0)];
                say(&format!(
                    "OWN   taken for lost, but revealed at {} s: turn {}, its tries {:?}",
                    at.as_secs(),
                    m.arrive,
                    m.tries
                ));
            }
            Some(_) => seen.taken_before += 1,
            None => {}
        }
    }
}

/// [`Run::until`], but it ends when the keeper ends itself, as `main.rs` does.
async fn go(r: &mut Run, at: Duration) -> Option<String> {
    let mut iv = tokio::time::interval(Duration::from_millis(100));
    iv.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    loop {
        iv.tick().await;
        let began = r.node.now();
        if began >= at {
            return None;
        }
        {
            let mut c = r.node.chain();
            c.advance();
            (c.fed, c.seen) = (false, false);
            let journal = r.k.journal.as_ref().expect("a journal");
            for m in &c.marches[c.known..] {
                // (a player's plan that cannot be written down is handed over again later)
                if journal
                    .save_plaintext(m.host, m.arrive, &m.plain, &m.salt)
                    .is_err()
                {
                    break;
                }
            }
            let all = c.marches.len();
            if c.marches[c.known..].iter().all(|m| {
                journal
                    .plaintext(m.host, m.arrive)
                    .is_ok_and(|p| p.is_some())
            }) {
                c.known = all;
            }
        }
        match r.k.tick().await {
            Ok(rep) if rep.idle => continue,
            Ok(_) => {}
            Err(e) if e.contains("reading the history in chunks") => r.chunks += 1,
            Err(e) => {
                let words: Vec<&str> = e.split_whitespace().take(6).collect();
                *r.errors.entry(words.join(" ")).or_default() += 1;
                if e.contains(crate::play::FATAL_JOURNAL_MARKER) {
                    return Some(e);
                }
            }
        }
        r.said.extend(r.k.health.lines.drain(..));
        let took = r.node.now() - began;
        r.passes.push((began, took));
    }
}

/// As `keeper`, but a store that cannot be opened is no panic (`main.rs` ends, and starts again).
fn build(
    r: &Run,
    journal: &mut Option<Journal>,
) -> Result<Keeper<ClusterPort, Drand, FakeSigner>, String> {
    let cfg = super::config(r.node.chain().program);
    let pacer = clusterfeed::pacer(&cfg);
    let mut port = ClusterPort::from_config(&cfg, URL, &pacer).unwrap();
    port.port.rpc.wire = Some(r.node.clone());
    let feed = port.feed.as_mut().expect("a polled feed").get_mut();
    feed.poll.rpc.wire = Some(r.node.clone());
    if let Some(dir) = r.store.as_deref() {
        port.persist_feed(dir, cfg.program)?;
    }
    let drand = Drand(r.node.clone());
    let mut k =
        Keeper::with_payer_keys(cfg, port, drand, journal.take(), FakeSigner::payer).unwrap();
    k.rounds.unchecked = true;
    Ok(k)
}

async fn restart(r: &mut Run, gone: Duration, seen: &mut Seen) {
    let lost = &r.k.health.lost;
    seen.lost += lost.ordinary + lost.wide;
    seen.refused += lost.refused;
    tally(r, seen);
    let began = r.node.now();
    seen.ended(began - seen.born);
    r.said.extend(r.k.health.lines.drain(..));
    let mut journal = r.k.journal.take();
    assert!(journal.is_some(), "a journal");
    r.k.port.feed = None; // (its files are closed)
    tokio::time::sleep(gone).await;
    loop {
        let t0 = r.node.now();
        let why = match build(r, &mut journal) {
            Ok(k) => {
                r.k = k;
                let feed = r.k.port.feed.as_mut().expect("a polled feed");
                let kept = feed.get_mut().len();
                r.node.chain().forget(kept);
                match r.k.start().await {
                    Ok(_) => break,
                    Err(e) => {
                        journal = r.k.journal.take();
                        r.k.port.feed = None;
                        e.to_string()
                    }
                }
            }
            Err(e) => e,
        };
        let now = r.node.now();
        seen.no_start(now - t0, &why);
        r.node.chain().advance();
        lift_what_is_over(r, journal.as_ref(), now);
        tokio::time::sleep(RESTART).await;
    }
    seen.bad.push((began, r.node.now(), "no process"));
    seen.born = r.node.now();
}

thread_local! {
    /// The disk is full until then.
    static FULL: RefCell<Option<Duration>> = const { RefCell::new(None) };
}

fn set_disk(r: &Run, journal: Option<&Journal>, full: bool) {
    fn mode(at: &Path, full: bool) {
        let dir = at.is_dir();
        let m = match (dir, full) {
            (true, true) => 0o555,
            (true, false) => 0o755,
            (false, true) => 0o444,
            (false, false) => 0o644,
        };
        if dir && !full {
            let _ = std::fs::set_permissions(at, std::fs::Permissions::from_mode(m));
        }
        if dir {
            for e in std::fs::read_dir(at).into_iter().flatten().flatten() {
                mode(&e.path(), full);
            }
        }
        let _ = std::fs::set_permissions(at, std::fs::Permissions::from_mode(m));
    }
    if let Some(dir) = &r.store {
        mode(dir, full);
    }
    if let Some(j) = journal.or(r.k.journal.as_ref()) {
        let pages: i64 = j
            .conn
            .query_row("PRAGMA page_count", [], |x| x.get(0))
            .expect("pages");
        let most = if full { pages } else { 1_073_741_823 };
        let sql = format!("PRAGMA max_page_count = {most}");
        let _: i64 = j.conn.query_row(&sql, [], |x| x.get(0)).expect("a limit");
    }
}

/// (called while no keeper runs, too: a full disk that is emptied then)
fn lift_what_is_over(r: &Run, journal: Option<&Journal>, now: Duration) {
    let over = FULL.with(|f| f.borrow().is_some_and(|t| now >= t));
    if over {
        set_disk(r, journal, false);
        FULL.with(|f| *f.borrow_mut() = None);
    }
}

async fn run_on(r: &mut Run, at: Duration, seen: &mut Seen) {
    while r.node.now() < at {
        if go(r, at).await.is_some() {
            seen.exits += 1;
            restart(r, RESTART, seen).await;
        }
        let now = r.node.now();
        lift_what_is_over(r, None, now);
        for p in [&r.k.payers.reveal, &r.k.payers.delay] {
            let c = r.node.chain();
            for w in &p.keys {
                let has = c.accounts.get(&w.pubkey()).map_or(0, |a| a.lamports);
                let part = has as f64 / p.ceiling.max(1) as f64;
                if part > seen.fullest.0 {
                    seen.fullest = (part, now, Some(w.pubkey()));
                }
            }
        }
    }
}

/// The process dies `left` from now, in the middle of what it does then; another one starts `gone` later.
async fn dies(r: &mut Run, left: Duration, gone: Duration, seen: &mut Seen) {
    let at = r.node.now() + left;
    let ended = tokio::time::timeout(left, go(r, at + TURN)).await;
    seen.exits += u64::from(matches!(ended, Ok(Some(_))));
    restart(r, gone, seen).await;
}

fn no_money(r: &Run) {
    let p = &r.k.payers;
    let mut c = r.node.chain();
    for w in p
        .funders
        .keys
        .iter()
        .chain(&p.reveal.keys)
        .chain(&p.delay.keys)
    {
        c.accounts.insert(w.pubkey(), wallet(0));
    }
}

/// What was lost, and whether the keeper could have helped it.
fn judge(name: &str, r: &Run, seen: &mut Seen) {
    tally(r, seen);
    let now = r.node.now();
    let c = r.node.chain();
    let opened: HashMap<(u32, u8), Duration> = c.opened.iter().copied().collect();
    let (mut lost, mut all) = (0, 0);
    for (i, m) in c.marches.iter().enumerate().filter(|(_, m)| m.left) {
        let Some(&at) = opened.get(&(m.arrive, m.region())) else {
            continue;
        };
        all += 1;
        if m.revealed.is_some() || now < at + WINDOW {
            continue;
        }
        lost += 1;
        // (seconds of its window in which nothing was wrong)
        let good = (0..WINDOW.as_secs()).filter(|s| {
            let t = at + SECOND * *s as u32;
            !seen.bad.iter().any(|(a, b, _)| (*a..*b).contains(&t))
        });
        let why: Vec<String> = seen
            .bad
            .iter()
            .filter(|(a, b, _)| *a < at + WINDOW && *b > at)
            .map(|(a, b, w)| {
                format!(
                    "{w} {}..{}",
                    a.as_secs() as i64 - at.as_secs() as i64,
                    b.as_secs() as i64 - at.as_secs() as i64
                )
            })
            .collect();
        let tries: Vec<String> = m
            .tries
            .iter()
            .map(|(t, w)| format!("{w} {}", t.as_secs() as i64 - at.as_secs() as i64))
            .collect();
        say(&format!(
            "OWN {name}:   LOST march {i} of turn {}: {} good seconds in its window; {why:?}; tried {tries:?}",
            m.arrive,
            good.count()
        ));
    }
    let said = seen.lost + r.k.health.lost.ordinary + r.k.health.lost.wide;
    let turned = seen.refused + r.k.health.lost.refused;
    // Every transfer goes to one of the keeper's own wallets.
    let p = &r.k.payers;
    let own: HashSet<Address> = p
        .funders
        .keys
        .iter()
        .chain(&p.reveal.keys)
        .chain(&p.delay.keys)
        .map(|w| w.pubkey())
        .collect();
    let mut strangers = 0;
    let mut ups: HashMap<Address, Vec<(Duration, u64)>> = HashMap::new();
    for x in c.landed.values() {
        let m = tx::from_wire(&x.wire).expect("a transaction").message;
        for ix in &m.instructions {
            if m.account_keys[ix.program_id_index as usize] == addr::system_program() {
                let to = m.account_keys[ix.accounts[1] as usize];
                strangers += usize::from(!own.contains(&to));
                if x.err.is_none() {
                    ups.entry(to).or_default().push((x.at, u64_at(&ix.data, 4)));
                }
            }
        }
    }
    drop(c);
    // A wallet filled twice: a second top-up lands while the first one's was hardly read.
    let (mut fills, mut twice) = (0, vec![]);
    for (w, list) in &mut ups {
        list.sort();
        fills += list.len();
        for two in list.windows(2) {
            if two[1].0 - two[0].0 < SECOND * 180 {
                twice.push(format!(
                    "{} at {} s and {} s ({:.4} and {:.4} SOL)",
                    &w.to_string()[..4],
                    two[0].0.as_secs(),
                    two[1].0.as_secs(),
                    two[0].1 as f64 / 1e9,
                    two[1].1 as f64 / 1e9
                ));
            }
        }
    }
    say(&format!(
        "OWN {name}:   {fills} top-ups landed, {} within three minutes of the one before: {:?}",
        twice.len(),
        &twice[..twice.len().min(12)]
    ));
    if let (part, at, Some(w)) = &seen.fullest {
        let list = ups.get(w).cloned().unwrap_or_default();
        let list: Vec<String> = list
            .iter()
            .map(|(t, n)| format!("{:.4} SOL at {} s", *n as f64 / 1e9, t.as_secs()))
            .collect();
        say(&format!("OWN {name}:   the fullest wallet held {part:.2} of its ceiling at {} s; its top-ups: {list:?}", at.as_secs()));
    }
    say(&format!(
        "OWN {name}: {all} marches had their window, {lost} lost, the keepers said {said} and {turned} refused ({} of those they took for lost had been revealed before the process began, {} while it ran); {} behind at the end; {} troubles; it ended itself {} times and could not start {} times, and World 4's supervisor would have given up {} times; {strangers} transfers to a stranger; errors {:?}",
        seen.taken_before, seen.taken_own, r.lag(now), seen.bad.len(), seen.exits, seen.no_start, seen.given_up, r.errors
    ));
    for (what, n) in seen.said.iter().chain(&seen.why) {
        say(&format!("OWN {name}:   {n} times: {what}"));
    }
}

async fn storm(seed: u64, age: u32, turns: u32, players: (u32, u32)) {
    let name = format!("storm-{seed}-{age}");
    knob(|k| *k = Knobs::default());
    FULL.with(|f| *f.borrow_mut() = None);
    let mut rng = StdRng::seed_from_u64(seed);
    let mut r = Run::on(Some(dir(&name)), age, 67, players.0, players.1).await;
    r.node.chain().rng = StdRng::seed_from_u64(seed + 1_000);
    let mut seen = Seen::default();
    let end = r.node.now() + TURN * turns;
    let secs = |rng: &mut StdRng, a: u64, b: u64| Duration::from_secs(rng.gen_range(a..b));
    while r.node.now() < end {
        let calm = secs(&mut rng, 60, 1_500);
        let at = r.node.now() + calm;
        run_on(&mut r, at, &mut seen).await;
        let began = r.node.now();
        let what = rng.gen_range(0..10);
        if what < 3 {
            let left = Duration::from_millis(rng.gen_range(0..60_000));
            let gone = if rng.gen_bool(0.7) {
                RESTART
            } else {
                secs(&mut rng, 30, 1_500)
            };
            dies(&mut r, left, gone, &mut seen).await;
            continue;
        }
        let (what, long) = match what {
            3 => ("sends refused", secs(&mut rng, 30, 900)),
            4 => ("no history", secs(&mut rng, 30, 600)),
            5 => ("no answers", secs(&mut rng, 5, 90)),
            6 | 7 => ("late landings", secs(&mut rng, 300, 1_500)),
            8 => ("no money", secs(&mut rng, 120, 3_600)),
            _ => ("disk full", secs(&mut rng, 60, 1_800)),
        };
        let until = began + long;
        match what {
            "sends refused" => r.node.chain().refuses = until,
            "no history" => r.node.chain().deaf = began..until,
            "no answers" => knob(|k| k.blind = began..until),
            "late landings" => r.node.chain().slow = secs(&mut rng, 3, 16),
            "no money" => no_money(&r),
            _ => {
                set_disk(&r, None, true);
                FULL.with(|f| *f.borrow_mut() = Some(until));
            }
        }
        if rng.gen_bool(0.3) && long > SECOND * 20 {
            let left = long.mul_f64(rng.gen_range(0.1..0.8));
            dies(&mut r, left, RESTART, &mut seen).await;
        }
        run_on(&mut r, until, &mut seen).await;
        if long >= SECOND * 300 {
            *seen
                .said
                .entry(format!("after {what}: {}", face(&r).0))
                .or_default() += 1;
        }
        match what {
            "late landings" => r.node.chain().slow = Duration::ZERO,
            "no money" => {
                r.pay(20_000_000_000);
            }
            _ => {}
        }
        let now = r.node.now();
        lift_what_is_over(&r, None, now);
        // (late landings are no excuse)
        if what != "late landings" {
            seen.bad.push((began, now, what));
        }
    }
    let at = r.node.now() + TURN * 14;
    run_on(&mut r, at, &mut seen).await;
    judge(&name, &r, &mut seen);
    say(&format!("OWN {name}: {}", rent(&r, 0).words()));
    r.errors.clear();
    r.report(&format!("OWN {name}"));
}

macro_rules! storms {
    ($($name:ident: $seed:expr, $age:expr, $turns:expr, $orders:expr, $marching:expr;)*) => {$(
        #[tokio::test(start_paused = true)]
        async fn $name() {
            storm($seed, $age, $turns, ($orders, $marching)).await;
        }
    )*};
}
storms! {
    own_storm_1: 1, 0, 144, 30, 6;
    own_storm_2: 2, 600, 144, 30, 6;
    own_storm_3: 3, 0, 144, 30, 12;
    own_storm_4: 4, 600, 144, 30, 12;
    own_storm_5: 5, 0, 144, 30, 24;
    own_storm_6: 6, 85, 144, 30, 6;
    own_storm_7: 7, 0, 288, 30, 6;
    own_storm_8: 8, 600, 288, 30, 9;
}

/// So many marches a turn for three hours, on the public node and on a busier one, and with the herald's archive.
async fn many(marches: u32, more: usize, shared: bool) {
    let name = format!("many-{marches}-{more}-{shared}");
    knob(|k| {
        *k = Knobs {
            more_others: more,
            shared,
            ..Knobs::default()
        }
    });
    let mut r = Run::with(67, 30 + marches, marches).await;
    let at = TURN * 18;
    r.until(at).await;
    judge(&name, &r, &mut Seen::default());
    r.report(&format!("OWN {name}"));
    knob(|k| *k = Knobs::default());
}
macro_rules! manys {
    ($($name:ident: $marches:expr, $more:expr, $shared:expr;)*) => {$(
        #[tokio::test(start_paused = true)]
        async fn $name() {
            many($marches, $more, $shared).await;
        }
    )*};
}
manys! {
    own_many_12: 12, 0, false;
    own_many_30: 30, 0, false;
    own_many_60: 60, 0, false;
    own_many_90: 90, 0, false;
    own_many_120: 120, 0, false;
    own_many_60_with_the_herald: 60, 0, true;
    own_many_120_with_the_herald: 120, 0, true;
    own_many_30_busier: 30, 1, false;
    own_many_60_busier: 60, 1, false;
    own_many_30_much_busier: 30, 2, false;
    own_many_60_much_busier: 60, 2, false;
    own_many_60_much_busier_with_the_herald: 60, 2, true;
}

/// A new process every ten minutes in a catch-up of 300 turns, now and then away for longer.
#[tokio::test(start_paused = true)]
async fn own_deaths_in_a_long_catch_up() {
    let name = "deaths-in-a-long-catch-up";
    let (mut r, b) = stopped(name, Knobs::default(), 300, PLENTY, (30, 6)).await;
    let mut seen = Seen::default();
    let mut n = 0;
    while r.lag(r.node.now()) > 2 && r.node.now() < b.back + HOUR * 60 {
        n += 1;
        let gone = if n % 5 == 0 { SECOND * 420 } else { RESTART };
        dies(&mut r, SECOND * 600, gone, &mut seen).await;
        if n % 6 == 0 {
            b.say(&r);
        }
    }
    b.say(&r);
    let at = r.node.now() + TURN * 4;
    run_on(&mut r, at, &mut seen).await;
    judge(name, &r, &mut seen);
    say(&format!("OWN {name}: {}", rent(&r, 0).words()));
    say(&format!(
        "OWN {name}: FALSE ALARMS about the keys: {}",
        thief(&r).len()
    ));
}

/// A week without a keeper while players go on: six marches in every turn.
#[tokio::test(start_paused = true)]
async fn own_week_with_marches() {
    let name = "a-week-with-marches";
    let (mut r, b) = stopped(name, Knobs::default(), 1_008, PLENTY, (30, 6)).await;
    catches_up(&mut r, &b, 96).await;
    let at = r.node.now() + TURN * 6;
    r.until(at).await;
    judge(name, &r, &mut Seen::default());
    r.report(&format!("OWN {name}"));
}

/// The program refuses a kind for half a day: what does it cost, is it said, and does it go on afterwards?
#[tokio::test(start_paused = true)]
async fn own_refused_for_half_a_day() {
    let anchors = vec![Ix::PostAnchor, Ix::PostAnchorMulti];
    for (what, kinds) in [
        ("skips", vec![Ix::SkipQuiet]),
        ("anchors", anchors),
        ("seeds", vec![Ix::PostSeed]),
        ("archives", vec![Ix::ArchiveAnchors]),
        ("reveals", vec![Ix::Reveal]),
    ] {
        knob(|k| *k = Knobs::default());
        let mut r = Run::start(67, ORDERS).await;
        r.until(TURN * 6).await;
        let b = Books {
            name: format!("refused-{what}"),
            had: purse(&r),
            back: r.node.now(),
        };
        b.say(&r);
        knob(|k| k.refuse = kinds);
        for _ in 0..4 {
            let at = r.node.now() + HOUR * 3;
            r.until(at).await;
            b.say(&r);
            let (now, more) = face(&r);
            say(&format!("OWN {}:   {now} ({more})", b.name));
        }
        knob(|k| k.refuse = vec![]);
        catches_up(&mut r, &b, 60).await;
        for l in lines(&r) {
            say(&format!("OWN {}:   {l}", b.name));
        }
        r.report(&format!("OWN refused-{what}"));
    }
}

/// No relay of drand answers for half a day: no seed, no beacon log; what does it cost, is it said, does it go on afterwards?
#[tokio::test(start_paused = true)]
async fn own_drand_away_for_half_a_day() {
    knob(|k| *k = Knobs::default());
    let mut r = Run::start(67, ORDERS).await;
    r.until(TURN * 6).await;
    let b = Books {
        name: "drand-away".into(),
        had: purse(&r),
        back: r.node.now(),
    };
    b.say(&r);
    knob(|k| k.no_rounds = b.back..b.back + HOUR * 12);
    for _ in 0..4 {
        let at = r.node.now() + HOUR * 3;
        r.until(at).await;
        b.say(&r);
        let (now, more) = face(&r);
        say(&format!("OWN {}:   {now} ({more})", b.name));
    }
    catches_up(&mut r, &b, 60).await;
    for l in lines(&r) {
        say(&format!("OWN {}:   {l}", b.name));
    }
    r.report("OWN drand-away");
}

/// So many marches a turn on the public node, for an hour and a half, 25 times each: how often is one lost, how many, and what was tried?
#[tokio::test(start_paused = true)]
async fn own_again_and_again() {
    for n in [30, 45, 60, 75] {
        let (mut all, mut lost, mut bad, mut last) = (0, 0, 0, vec![]);
        for i in 0..25 {
            knob(|k| *k = Knobs::default());
            let mut r = Run::with(67, n, n).await;
            r.until(TURN * 9).await;
            let (after, gone) = r.revealed_after();
            all += after.len() + gone;
            lost += gone;
            last.push(after.last().map_or(0, |t| t.as_secs()));
            if gone > 0 {
                bad += 1;
                judge(&format!("{n}-a-turn-{i}"), &r, &mut Seen::default());
                r.report(&format!("OWN {n}-a-turn-{i}"));
            }
        }
        say(&format!(
            "OWN again-and-again: {n} marches a turn: {lost} of {all} lost, in {bad} of 25 runs; the last Reveal of each run came so many seconds after its anchor: {last:?}"
        ));
    }
}

/// Lane 1's own test with late landings lost five marches once, by chance. The same again and again: were they lost while a keeper ran, or in the stop?
#[tokio::test(start_paused = true)]
async fn own_late_landings_again_and_again() {
    for (slow, runs) in [(12, 100), (6, 50), (0, 50)] {
        let (mut all, mut lost, mut bad, mut last) = (0, 0, 0, vec![]);
        for i in 0..runs {
            knob(|k| *k = Knobs::default());
            let mut r = Run::start(67, 30).await;
            r.node.chain().slow = SECOND * slow;
            r.until(TURN * 6).await;
            let from = r.node.now();
            tokio::time::sleep(TURN * 10).await;
            let mut seen = Seen::default();
            seen.bad.push((from, r.node.now(), "no process"));
            let behind = r.catches_up(2, 4).await;
            r.until(r.node.now() + TURN * 3).await;
            let (after, gone) = r.revealed_after();
            all += after.len() + gone;
            lost += gone;
            last.push(after.last().map_or(0, |t| t.as_secs()));
            if gone > 0 {
                bad += 1;
                let name = format!("late-{slow}-{i}");
                judge(&name, &r, &mut seen);
                say(&format!(
                    "OWN {name}:   the stop from {} s on; behind every 10 min: {behind:?}",
                    from.as_secs()
                ));
                r.report(&format!("OWN {name}"));
            }
        }
        last.sort_unstable();
        let n = last.len();
        say(&format!(
            "OWN late-landings: {slow} s later: {lost} of {all} lost, in {bad} of {runs} runs; the last Reveal of a run came after p50 {} s, p90 {} s, most {} s",
            last[n / 2], last[n * 9 / 10], last[n - 1]
        ));
    }
}
