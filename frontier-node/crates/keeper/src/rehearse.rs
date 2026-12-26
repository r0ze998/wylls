//! World 4's repair, rehearsed (never merged): the keeper of these pull
//! requests catches up in a copy of World 4. The program is the one that runs
//! on devnet, the accounts and the history are World 4's own, the drand
//! rounds are real. Not real are the clock (the test's), the node's limits
//! ([`Chain::takes`]), the keeper's wallets ([`FakeSigner`]: no key, and
//! nobody checks a signature of a transaction) and their money.
use super::*;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;

pub(super) static ON: AtomicBool = AtomicBool::new(false);
static DIR: OnceLock<PathBuf> = OnceLock::new();
static ROUNDS: OnceLock<Mutex<HashMap<u64, String>>> = OnceLock::new();

pub(super) fn to_sol(a: &Account) -> solana_account::Account {
    solana_account::Account {
        lamports: a.lamports,
        data: a.data.clone(),
        owner: a.owner,
        executable: a.executable,
        rent_epoch: u64::MAX,
    }
}

pub(super) fn to_acc(a: solana_account::Account) -> Account {
    Account {
        lamports: a.lamports,
        data: a.data,
        owner: a.owner,
        executable: a.executable,
    }
}

/// Round `r` as drand published it (one request, kept in a file).
pub(super) fn round(r: u64) -> Beacon {
    let file = DIR.get().expect("a folder").join("rounds.txt");
    let known = ROUNDS.get_or_init(|| {
        let text = std::fs::read_to_string(&file).unwrap_or_default();
        let row = |l: &str| {
            l.split_once(' ')
                .map(|(r, s)| (r.parse().expect("a round"), s.into()))
        };
        Mutex::new(text.lines().filter_map(row).collect())
    });
    let mut known = known.lock().unwrap();
    if !known.contains_key(&r) {
        let hash = fclient::beacon::QUICKNET_CHAIN_HASH;
        let hosts = ["api.drand.sh", "api2.drand.sh", "api3.drand.sh"];
        let sig = (0..90).find_map(|i| {
            let url = format!("https://{}/{hash}/public/{r}", hosts[i % hosts.len()]);
            let args = ["-sf", "--max-time", "10", url.as_str()];
            let got = std::process::Command::new("curl")
                .args(args)
                .output()
                .ok()?;
            let v: Option<Value> = serde_json::from_slice(&got.stdout).ok();
            let sig = v.and_then(|v| Some(v["signature"].as_str()?.to_string()));
            if sig.is_none() {
                std::thread::sleep(Duration::from_secs(2 + i as u64 / 6));
            }
            sig
        });
        let sig = sig.unwrap_or_else(|| panic!("drand does not answer for round {r}"));
        use std::io::Write as _;
        let mut f = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&file)
            .unwrap();
        writeln!(f, "{r} {sig}").unwrap();
        known.insert(r, sig);
    }
    let sig48 = hex::decode(&known[&r])
        .expect("hex")
        .try_into()
        .expect("48 bytes");
    Beacon { round: r, sig48 }
}

/// The copy in `dir`, its slot and its time.
fn copy(dir: &Path) -> (Chain, u64, i64) {
    let program: Address = "Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes"
        .parse()
        .unwrap();
    let text = std::fs::read_to_string(dir.join("world.txt")).expect("the copy");
    let mut lines = text.lines();
    let head: Vec<&str> = lines.next().expect("a line").split(' ').collect();
    let (slot, time) = (
        head[1].parse::<u64>().unwrap(),
        head[2].parse::<i64>().unwrap(),
    );
    let mut c = chain(37, 0, 0, 0, 172_800);
    c.program = program;
    c.rng = StdRng::seed_from_u64(knob("SEED", 37) as u64);
    (c.accounts, c.provinces, c.said) = (HashMap::new(), vec![], vec![]);
    let mut svm = litesvm::LiteSVM::new()
        .with_sigverify(false)
        .with_blockhash_check(false)
        .with_transaction_history(0);
    svm.set_sysvar(&solana_clock::Clock {
        slot,
        epoch: slot / 432_000,
        leader_schedule_epoch: slot / 432_000 + 1,
        epoch_start_timestamp: time - 1_000,
        unix_timestamp: time,
    });
    // the program as it was deployed: its data, then itself
    let so = std::fs::read(dir.join("program.so")).expect("the program");
    let loader = addr::address(abi::LOADER_V3);
    let data_at = addr::programdata(&program);
    let mut data = vec![0u8; 45];
    data[..4].copy_from_slice(&3u32.to_le_bytes());
    data[4..12].copy_from_slice(&(slot - 1_000).to_le_bytes());
    data.extend(&so);
    let mut itself = 2u32.to_le_bytes().to_vec();
    itself.extend(data_at.as_ref());
    for (k, data, executable) in [(data_at, data, false), (program, itself, true)] {
        let a = Account {
            lamports: 100_000_000_000,
            data,
            owner: loader,
            executable,
        };
        svm.set_account(k, to_sol(&a)).expect("the program");
    }
    let mut kinds: BTreeMap<String, usize> = BTreeMap::new();
    for line in lines {
        let f: Vec<&str> = line.split(' ').collect();
        let k: Address = f[0].parse().unwrap();
        let a = Account {
            lamports: f[1].parse().unwrap(),
            owner: f[2].parse().unwrap(),
            data: B64.decode(f.get(3).copied().unwrap_or("")).unwrap(),
            executable: false,
        };
        svm.set_account(k, to_sol(&a)).expect("an account");
        let magic = String::from_utf8_lossy(&a.data[..a.data.len().min(8)]).into_owned();
        if a.data.starts_with(magic::PROVINCE) {
            c.provinces.push(k);
        }
        *kinds.entry(magic).or_default() += 1;
        c.accounts.insert(k, a);
    }
    say(&format!(
        "COPY slot {slot}, time {time}, {} accounts: {kinds:?}",
        c.accounts.len()
    ));
    let season = &c.accounts[&Addresses::new(program, SEASON).season];
    assert_eq!(u64_at(&season.data, l::season::GENESIS_TS) as i64, GENESIS);
    c.svm = Some(svm);
    // its history, oldest first
    let text = std::fs::read_to_string(dir.join("transactions.jsonl")).expect("the history");
    let mut last = 0;
    for line in text.lines().filter(|l| !l.is_empty()) {
        let v: Value = serde_json::from_str(line).unwrap();
        let sig: Signature = v["s"].as_str().unwrap().parse().unwrap();
        let slot = v["slot"].as_u64().unwrap();
        assert!(slot >= last, "in order");
        last = slot;
        c.place.insert(sig, c.history.len());
        c.history.push(sig);
        let wire = v["t"]["transaction"][0].as_str().unwrap();
        let x = Landed {
            at: Duration::ZERO,
            slot,
            err: None,
            said: vec![],
            wire: B64.decode(wire).unwrap(),
            real: Some(v["t"].clone()),
        };
        c.landed.insert(sig, x);
    }
    say(&format!("COPY {} transactions", c.history.len()));
    (c, slot, time)
}

/// What the journal of the keeper that ran there says of the anchors and the
/// seed caches that are still on chain: it has landed them.
fn posted(c: &Chain, journal: &Journal) {
    use l::{bell_anchor as ba, seed_cache as sc};
    let mut n = [0; 2];
    for a in c.accounts.values() {
        let (kind, key, bell, region, slot) = if a.data.starts_with(magic::BELL_ANCHOR) {
            let (b, r) = (u32_at(&a.data, ba::BELL), a.data[ba::REGION]);
            n[0] += 1;
            (
                "anchor",
                format!("anchor:{b}:{r}"),
                b,
                r,
                u64_at(&a.data, ba::SLOT),
            )
        } else if a.data.starts_with(magic::SEED_CACHE) {
            let (b, r) = (u32_at(&a.data, sc::BELL), a.data[sc::REGION]);
            n[1] += 1;
            let key = crate::beacon::seed_key(b, r, a.data[sc::NONCE]);
            ("seed", key, b, r, u64_at(&a.data, sc::SLOT))
        } else {
            continue;
        };
        let row = Attempt {
            sig: key.clone(),
            kind: kind.into(),
            tag: None,
            object_key: key,
            write_id: None,
            bell: Some(bell),
            region: Some(region),
            class: "D".into(),
            payer: FakeSigner::payer("delay", 0).pubkey().to_string(),
            bid_milli: 100,
            fee: 5_000,
            cu_limit: 100_000,
            heap: None,
            first_valid_slot: slot,
            sent_slot: slot,
            last_valid_block_height: None,
            landed_slot: Some(slot),
            status: "landed".into(),
            code: None,
        };
        journal.record_attempt(&row).expect("a row");
    }
    say(&format!(
        "COPY the journal knows {} anchors and {} seed caches",
        n[0], n[1]
    ));
}

/// The world as it is now, for whoever wants to look at it: every account of
/// the program but the anchors, the caches and the archives.
fn keep(dir: &Path, c: &Chain, turn: u64, left: usize) {
    let mut out = format!("# turn {turn}, {left} turns behind\n");
    let short = [magic::BELL_ANCHOR, magic::SEED_CACHE, b"PSF1ARCH"];
    let mut all: Vec<_> = c
        .accounts
        .iter()
        .filter(|(_, a)| a.owner == c.program)
        .collect();
    all.retain(|(_, a)| !short.iter().any(|m| a.data.starts_with(*m)));
    all.sort_by_key(|(k, _)| k.to_string());
    for (k, a) in all {
        out += &format!("{k} {} {} {}\n", a.lamports, a.owner, B64.encode(&a.data));
    }
    std::fs::write(dir.join("after.txt"), out).expect("a file");
}

/// `WORLD4_COPY`: the copy's folder. `BACK`: the repair begins so many hours
/// before the copy was made (the rounds of its time must be out). `SOL`: what
/// the funders get.
#[tokio::test(start_paused = true)]
#[ignore = "needs the copy"]
async fn the_repair_of_world_4() {
    let dir = PathBuf::from(std::env::var("WORLD4_COPY").expect("the copy's folder"));
    DIR.set(dir.clone()).unwrap();
    ON.store(true, Ordering::Relaxed);
    let (mut c, slot, time) = copy(&dir);
    let from = Duration::from_secs((time - GENESIS) as u64)
        - Duration::from_secs(3_600) * knob("BACK", 20) as u32;
    BASE.store(
        slot + 100 - from.as_millis() as u64 / SLOT_MS,
        Ordering::Relaxed,
    );
    // (the herald on the same address has read all of it, too)
    let read = c.history.len();
    c.herald = Herald {
        read,
        to: read,
        free: from,
        ..Herald::default()
    };
    let next = |k: &Address| u32_at(&c.accounts[k].data, l::province::RESOLVED_NEXT);
    let (least, most) = (
        c.provinces.iter().map(next).min().unwrap(),
        c.provinces.iter().map(next).max().unwrap(),
    );
    c.through = vec![Duration::ZERO; least as usize];
    let stopped = most;
    c.free = true;
    let node = Arc::new(Node(Mutex::new(c)));
    tokio::time::sleep(from).await;
    let turn = from.as_secs() / TURN.as_secs();
    say(&format!(
        "REPAIR begins at turn {turn}; the provinces are settled through {} to {}",
        least as i64 - 1,
        most as i64 - 1
    ));
    let store = std::env::temp_dir().join(format!("wylls-rehearsal-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&store);
    let journal = || Journal::open(Path::new(":memory:")).unwrap();
    // The keeper that runs there today has read the history.
    {
        let k = keeper(&node, journal(), Some(&store));
        let (mut last, mut tries) = (Cursor(0), 0);
        loop {
            match k.port.feed(last).await {
                Ok(page) if page.is_empty() => break,
                Ok(page) => last = Cursor(page.last().unwrap().seq),
                Err(e) => {
                    tries += 1;
                    assert!(tries < 2_000, "{e:?}");
                    tokio::time::sleep(Duration::from_secs(2)).await;
                }
            }
        }
        say(&format!(
            "  the earlier keeper has read {} records in {tries} parts",
            last.0
        ));
    }
    {
        let mut c = node.chain();
        (c.free, c.calls) = (false, BTreeMap::new());
    }
    let known = journal();
    posted(&node.chain(), &known);
    let mut k = keeper(&node, known, Some(&store));
    k.rounds.unchecked = false;
    let sol = knob("SOL", 45) as u64 * 1_000_000_000;
    for (keys, each) in [
        (
            &k.payers.funders.keys,
            sol / k.payers.funders.keys.len() as u64,
        ),
        (&k.payers.reveal.keys, 35_800_000),
        (&k.payers.delay.keys, 1_000_000),
    ] {
        for w in keys {
            node.chain().accounts.insert(w.pubkey(), wallet(each));
        }
    }
    k.start().await.unwrap();
    let money = |r: &Run| {
        let c = r.node.chain();
        let own = c
            .accounts
            .values()
            .filter(|a| a.owner == addr::system_program() && a.data.is_empty());
        own.map(|a| a.lamports).sum::<u64>() as f64 / 1e9
    };
    let count = |r: &Run, m: &[u8; 8]| {
        r.node
            .chain()
            .accounts
            .values()
            .filter(|a| a.data.starts_with(m))
            .count()
    };
    let begin = node.now();
    let mut r = Run {
        node,
        k,
        store: Some(store),
        from: begin,
        passes: vec![],
        longest: vec![],
        parts: BTreeMap::new(),
        errors: BTreeMap::new(),
        chunks: 0,
        apart: 0,
        said: vec![],
        paid: false,
    };
    let full = money(&r);
    let (mut then, mut gone_on) = (0, 0);
    say(&format!("REPAIR {full:.3} SOL in the wallets"));
    BEGAN.store(begin.as_millis() as u64, Ordering::Relaxed);
    for h in 1..=knob("HOURS", 19) as u32 {
        let at = begin + TURN * 6 * h;
        r.until(at).await;
        let left = r.lag(at);
        let archives = count(&r, b"PSF1ARCH");
        say(&format!(
            "REPAIR hour {h}: {left} turns behind, provinces {} turns apart, {:.3} SOL out of the wallets, {} anchors, {} caches, {archives} archives; errors {:?}",
            r.apart_now(), full - money(&r), count(&r, magic::BELL_ANCHOR), count(&r, magic::SEED_CACHE), r.errors
        ));
        let kinds = [magic::PROVINCE, b"PSFXWPV1", b"PSF1RING", b"PSFXWRS1"];
        let [near, wide, rings, wide_rings] = kinds.map(|m| count(&r, m));
        let passes = r.passes.iter().filter(|p| p.0 + TURN * 6 >= at);
        let most = passes.map(|p| p.1.as_secs()).max();
        say(&format!(
            "REPAIR   hour {h}: {near} ordinary and {wide} wide provinces, {rings} and {wide_rings} rings; the longest pass {most:?} s"
        ));
        // (what the owner would read in the log of this hour)
        let lines: Vec<String> = r.said.drain(..).collect();
        let warnings = lines.iter().filter(|l| l.starts_with("WARNING"));
        say(&format!(
            "REPAIR   hour {h}: {} lines, {} of them WARNING",
            lines.len(),
            warnings.count()
        ));
        for l in lines.iter().filter(|l| {
            h <= 2
                || l.contains("money low")
                || l.contains("money critical")
                || l.contains("money empty")
        }) {
            say(&format!("REPAIR   said in hour {h}: {l}"));
        }
        let of = |w: &str| lines.iter().filter(|l| l.contains(w)).collect::<Vec<_>>();
        if let Some(l) = of("money ").last() {
            say(&format!("SAID   {l}"));
        }
        for w in [
            "money critical",
            "money empty",
            "left the keeper's wallets",
            "lost",
            "refuse",
        ] {
            for l in of(w).iter().take(2) {
                say(&format!("SAID! {l}"));
            }
        }
        // (keeper-rent: what is left from before the stop, and what waits)
        let old = |m: &[u8; 8], at: usize| {
            let c = r.node.chain();
            let all = c.accounts.values().filter(|a| a.data.starts_with(m));
            all.filter(|a| u32_at(&a.data, at) < stopped).count()
        };
        say(&format!(
            "REPAIR   hour {h}: from before the stop {} anchors, {} caches; the keeper knows {} and {} late ones",
            old(magic::BELL_ANCHOR, l::bell_anchor::BELL),
            old(magic::SEED_CACHE, l::seed_cache::BELL),
            r.k.beacon.anchors.len(),
            r.k.beacon.late.len()
        ));
        if WATCH.get().is_none() {
            let c = r.node.chain();
            let fr = c
                .accounts
                .values()
                .find(|a| a.data.starts_with(magic::FRONTIER))
                .expect("the Frontier");
            let rings = u16::from_le_bytes([fr.data[64], fr.data[65]]);
            if rings >= knob("RIM_FROM", 118) as u16 {
                watch(&dir, &c, at);
            }
        }
        if wide >= 108 {
            gone_on += 1;
            if gone_on > 1 {
                break;
            }
        }
        then += u32::from(left <= 2);
        if then > knob("AFTER", 3) as u32 {
            break;
        }
    }
    r.report("REPAIR");
    let c = r.node.chain();
    say(&format!("  taken from the herald: {}", c.taken));
    for (what, n) in &c.others {
        say(&format!(
            "  OTHER {n} x {}",
            what.chars().take(600).collect::<String>()
        ));
    }
    for (what, m) in &c.most {
        say(&format!(
            "  MOST {what}: {} of {} units, {} of {} bytes",
            m.0, m.1, m.2, m.3
        ));
    }
}

/// The settings file World 4's keeper runs with (every key of it; the paths
/// are made up), as it is and as the repair changes it: this keeper reads both.
#[test]
fn it_reads_world_4s_settings() {
    let old = r#"
program = "Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes"
season = 4
rpc = ["https://api.devnet.solana.com"]
feed = "rpc"
drand = ["https://api.drand.sh", "https://drand.cloudflare.com"]
roles = ["beacon", "archive", "rings", "fold", "tickets", "wide-tickets", "reveal", "settle-departure", "gather", "resolve", "skip", "settle", "close", "claims", "expeditions", "wide-resolve", "territory", "research"]
reveal_pool = 150
delay_pool = 32
funders = 4
r99_reveals = 150
beneficiary = "DdnUv5yCGirFwtpWiN5PzYZfmEEFnasdxT6mfKRpFQuP"
api = "127.0.0.1:0"
token_file = "keeper-a/token"
master_seed_file = "keeper-a/seed"
journal = "keeper-a/keeper.journal.sqlite"
extend = true
extend_max_ring = 128
lazy_provinces = true
rim_per_wedge = 6
provinces_reach = 3
wide_rings = 3
wide_per_wedge = 6
rpc_min_gap_ms = 400
delay_floor = 50000000
send_spare_lamports = 31861760
reveal_floor = 36000000
"#;
    KeeperConfig::from_toml(old).expect("as it is");
    let new: String = old
        .lines()
        .filter(|l| !l.starts_with("send_spare_lamports") && !l.starts_with("reveal_floor"))
        .map(|l| format!("{l}\n"))
        .collect();
    let new = new + "feed_shared_archive = \"herald-4/findex/archive\"\n";
    let c = KeeperConfig::from_toml(&new).expect("as the repair changes it");
    assert_eq!((c.reveal_floor, c.send_spare_lamports), (None, 0));
    assert_eq!(
        (c.extend_max_ring, c.wide_rings, c.has_role("archive")),
        (128, 3, true)
    );
    let own = new
        .replace("rpc = [", "rpc = [\"https://rpc.example\", ")
        .replace("= 400", "= 20");
    let own = own + "rpc_feed_gap_ms = 20\nrpc_header_file = \"keeper-a/rpc-header\"\n";
    let c = KeeperConfig::from_toml(&own).expect("with an RPC of its own");
    say(&format!(
        "SETTINGS {:?}; gaps {:?} and {:?} ms",
        c.rpc, c.rpc_min_gap_ms, c.rpc_feed_gap_ms
    ));
}

static BEGAN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
/// The file of what is seen at the rim, and what the herald has not read yet.
static WATCH: OnceLock<Mutex<(std::fs::File, Vec<(usize, String)>)>> = OnceLock::new();

fn hms(at: Duration) -> String {
    let s = (at.as_millis() as u64).saturating_sub(BEGAN.load(Ordering::Relaxed)) / 1_000;
    format!("{}:{:02}:{:02}", s / 3_600, s / 60 % 60, s % 60)
}

/// From now on: the world as it is (but anchors, caches, archives) into the file, then every write that [`seen`] keeps.
fn watch(dir: &Path, c: &Chain, at: Duration) {
    use std::io::Write as _;
    let mut f =
        std::fs::File::create(dir.join(format!("rim-{}.txt", std::process::id()))).expect("a file");
    let short = [magic::BELL_ANCHOR, magic::SEED_CACHE, b"PSF1ARCH"];
    let mut all: Vec<_> = c
        .accounts
        .iter()
        .filter(|(_, a)| a.owner == c.program)
        .collect();
    all.retain(|(_, a)| !short.iter().any(|m| a.data.starts_with(*m)));
    all.sort_by_key(|(k, _)| k.to_string());
    writeln!(
        f,
        "T {} {} {}",
        at.as_millis(),
        unix_at(at),
        BEGAN.load(Ordering::Relaxed)
    )
    .unwrap();
    for (k, a) in all {
        writeln!(
            f,
            "B {k} {} {} {}",
            a.lamports,
            a.owner,
            B64.encode(&a.data)
        )
        .unwrap();
    }
    say(&format!(
        "RIM {}: watching from turn {} on",
        hms(at),
        at.as_secs() / TURN.as_secs()
    ));
    let _ = WATCH.set(Mutex::new((f, vec![])));
}

/// A write that has landed: rings, their seeds, new provinces of the ordinary and the wide land.
pub(super) fn seen(
    (nth, settled): (usize, usize),
    c: &Ctx,
    k: &Address,
    was: Option<&Account>,
    a: &Account,
) {
    use std::io::Write as _;
    let Some(w) = WATCH.get() else { return };
    let ring = |p: i64, q: i64| (p.abs() + q.abs() + (p + q).abs()) / 2;
    let at16 = |d: &[u8], o: usize| i16::from_le_bytes([d[o], d[o + 1]]) as i64;
    let d = &a.data;
    let what = if d.starts_with(magic::FRONTIER) {
        let n = |d: &[u8]| {
            (
                u16::from_le_bytes([d[64], d[65]]),
                u16::from_le_bytes([d[66], d[67]]),
            )
        };
        let before = was.map(|x| n(&x.data));
        if before == Some(n(d)) {
            return;
        }
        format!("rings opened {} (the outermost allowed {})", n(d).0, n(d).1)
    } else if d.starts_with(b"PSF1RING") {
        if was.is_some_and(|x| x.data == *d) {
            return;
        }
        let ring = u16::from_le_bytes([d[16], d[17]]);
        let n = |x: &[u8]| u16::from_le_bytes([x[72], x[73]]);
        if was.is_some_and(|x| n(&x.data) != n(d)) {
            format!("ring {ring} counts {} provinces", n(d))
        } else {
            format!(
                "ring {ring} {}",
                ["?", "asked for its seed", "has its seed"][d[18].min(2) as usize]
            )
        }
    } else if d.starts_with(b"PSFXWRS1") {
        if was.is_some_and(|x| x.data == *d) {
            return;
        }
        format!(
            "wide ring seed: {}",
            if was.is_some() {
                "changed"
            } else {
                "asked for"
            }
        )
    } else if (d.starts_with(magic::PROVINCE) || d.starts_with(b"PSFXWPV1")) && was.is_none() {
        let (p, q) = (at16(d, 64), at16(d, 66));
        format!(
            "{} province ({p},{q}) of ring {}",
            if d.starts_with(magic::PROVINCE) {
                "ordinary"
            } else {
                "wide"
            },
            ring(p, q)
        )
    } else {
        return;
    };
    let mut w = w.lock().unwrap();
    let turn = c.at.as_secs() / TURN.as_secs();
    writeln!(
        w.0,
        "E {} {} {nth} {turn} {settled} {k} {} {} {}",
        c.at.as_millis(),
        c.now,
        a.lamports,
        a.owner,
        B64.encode(d)
    )
    .unwrap();
    say(&format!(
        "RIM {} turn {turn}, settled {settled}: {what}",
        hms(c.at)
    ));
    w.1.push((nth, what));
}

/// The herald has read (and captured) the first `n` transactions by `at`.
pub(super) fn herald_has(n: usize, at: Duration) {
    use std::io::Write as _;
    let Some(w) = WATCH.get() else { return };
    let mut w = w.lock().unwrap();
    if w.1.iter().any(|x| x.0 < n) {
        let (done, left): (Vec<_>, Vec<_>) =
            std::mem::take(&mut w.1).into_iter().partition(|x| x.0 < n);
        w.1 = left;
        writeln!(w.0, "H {} {n}", at.as_millis()).unwrap();
        say(&format!(
            "RIM {}: the herald has {} of these, the last: {}",
            hms(at),
            done.len(),
            done.last().unwrap().1
        ));
    }
}
