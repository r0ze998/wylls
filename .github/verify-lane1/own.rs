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
    /// The program refuses these.
    refuse: Vec<Ix>,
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
    if *c.place.get(&sig)? >= c.herald.0 {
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
    knob(|k| k.blind.contains(&now))
}

pub(super) fn no_rounds(now: Duration) -> bool {
    knob(|k| k.no_rounds.contains(&now))
}

pub(super) fn refuses(kind: Ix) -> bool {
    knob(|k| k.refuse.contains(&kind))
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
            c.history.len() - c.herald.0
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

/// `hours` more, with a line every six; the most turns behind in each six.
async fn watched(r: &mut Run, b: &Books, hours: u32) {
    for _ in 0..hours / 6 {
        let mut most = 0;
        for _ in 0..36 {
            let at = r.node.now() + TURN;
            r.until(at).await;
            most = most.max(r.lag(at));
        }
        b.say(r);
        say(&format!(
            "OWN {}:   at most {most} turns behind in these 6 h",
            b.name
        ));
    }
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

// ------------------------------------------------------------ the rent, and the way back

/// (name, the node, `rescan_bells` for the keeper that starts after the catch-up, players from then on, hours)
async fn way_back(name: &str, k: Knobs, rescan: Option<u32>, orders: (u32, u32), hours: u32) {
    let (mut r, b) = stopped(name, k, 1_049, PLENTY, (1, 0)).await;
    assert!(catches_up(&mut r, &b, 40).await);
    if orders.0 > 0 {
        players(&r, orders.0, orders.1);
    }
    knob(|x| x.rescan = rescan);
    r.starts_again(RESTART).await;
    say(&format!(
        "OWN {name}: another keeper starts, rescan_bells {:?}",
        r.k.cfg.rescan_bells
    ));
    watched(&mut r, &b, hours).await;
    r.report(&format!("OWN {name}"));
}

#[tokio::test(start_paused = true)]
async fn own_rent_plain_restart() {
    way_back("rent-plain-restart", Knobs::default(), None, (0, 0), 78).await;
}
#[tokio::test(start_paused = true)]
async fn own_rent_way_back_public() {
    way_back(
        "rent-way-back-public",
        Knobs::default(),
        Some(1_500),
        (0, 0),
        168,
    )
    .await;
}
#[tokio::test(start_paused = true)]
async fn own_rent_way_back_public_with_players() {
    way_back(
        "rent-way-back-public-with-players",
        Knobs::default(),
        Some(1_500),
        (30, 6),
        168,
    )
    .await;
}
#[tokio::test(start_paused = true)]
async fn own_rent_way_back_paid() {
    way_back(
        "rent-way-back-paid",
        paid(5, Some(1)),
        Some(1_500),
        (0, 0),
        120,
    )
    .await;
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

/// The lines it has said, by their kind (their words without the numbers), with the first of each.
fn lines(r: &Run) -> Vec<String> {
    let mut kinds: BTreeMap<String, (usize, String)> = BTreeMap::new();
    for l in &r.k.health.lines {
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
    // (the first is true: the test took the funders' money down to `each`)
    let mut alarms = 0;
    let mut hour = b.back + HOUR;
    while left < 60 && r.node.now() < b.back + HOUR * 40 {
        let at = r.node.now() + SECOND * 60;
        r.until(at).await;
        left = if r.lag(r.node.now()) > 2 { 0 } else { left + 1 };
        if r.node.now() >= hour {
            b.say(&r);
            hour += HOUR;
        }
        let gone = |l: &&String| l.contains("left the keeper's wallets");
        for l in r.k.health.lines.iter().filter(gone).skip(alarms) {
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
            let last = r.k.health.lines.iter().rev().find(|l| l.contains("money"));
            say(&format!(
                "OWN {name}:   its last line: {}",
                last.map_or("-", |l| l.as_str())
            ));
            was = now;
        }
    }
    b.say(&r);
    say(&format!("OWN {name}: minutes in each state: {minutes:?}"));
    let all = &r.k.health.lines;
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
    says("says-public-14-each", Knobs::default(), 14_000_000_000).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_on_a_paid_node() {
    says("says-paid-14-each", paid(5, Some(1)), 14_000_000_000).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_on_a_paid_node_that_says_nothing() {
    says("says-paid-no-retry-after", paid(5, None), 14_000_000_000).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_on_a_paid_node_with_a_gap_of_100() {
    let k = Knobs {
        gap: Some(100),
        feed_gap: Some(100),
        ..paid(5, Some(1))
    };
    says("says-paid-gap-100", k, 14_000_000_000).await;
}
#[tokio::test(start_paused = true)]
async fn own_says_with_little_money() {
    says("says-public-6-each", Knobs::default(), 6_000_000_000).await;
}

// ------------------------------------------------------------ trouble

#[derive(Default)]
struct Seen {
    /// From when to when what was wrong.
    bad: Vec<(Duration, Duration, &'static str)>,
    /// What the keepers before this one have said they lost.
    lost: u64,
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
    tally(r, seen);
    let began = r.node.now();
    seen.ended(began - seen.born);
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
        "OWN {name}: {all} marches had their window, {lost} lost, the keepers said {said} ({} of those they took for lost had been revealed before the process began, {} while it ran); {} behind at the end; {} troubles; it ended itself {} times and could not start {} times, and World 4's supervisor would have given up {} times; {strangers} transfers to a stranger; errors {:?}",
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
                say(&format!("OWN {name}:   the stop from {} s on; behind every 10 min: {behind:?}", from.as_secs()));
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
