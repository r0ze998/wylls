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
        let sig = (0..12).find_map(|i| {
            let url = format!("https://{}/{hash}/public/{r}", hosts[i % hosts.len()]);
            let args = ["-sf", "--max-time", "10", url.as_str()];
            let got = std::process::Command::new("curl")
                .args(args)
                .output()
                .ok()?;
            let v: Option<Value> = serde_json::from_slice(&got.stdout).ok();
            let sig = v.and_then(|v| Some(v["signature"].as_str()?.to_string()));
            if sig.is_none() {
                std::thread::sleep(Duration::from_secs(2));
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
    c.herald = (c.history.len(), false, from);
    let next = |k: &Address| u32_at(&c.accounts[k].data, l::province::RESOLVED_NEXT);
    let (least, most) = (
        c.provinces.iter().map(next).min().unwrap(),
        c.provinces.iter().map(next).max().unwrap(),
    );
    c.through = vec![Duration::ZERO; least as usize];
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
    let mut k = keeper(&node, journal(), Some(&store));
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
    };
    let full = money(&r);
    let mut then = 0;
    say(&format!("REPAIR {full:.3} SOL in the wallets"));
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
