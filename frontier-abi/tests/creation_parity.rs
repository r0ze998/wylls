//! ⑥ creation chain link, slice 2: parity of the Rust mirror
//! (`frontier_abi::creation`, feature `creation-experimental`, test-only)
//! with the JS layout of slice 1 (`workstreams/06-creation/src/chainlink/record.mjs`).
//!
//! - **JS → Rust:** replays `workstreams/06-creation/fixtures/chainlink/parity-js.txt`
//!   (written by `test/chainlink-parity-vectors.mjs`): every entry/version
//!   line encodes to the JS bytes and the JS bytes decode to its fields;
//!   seeds and with-seed addresses agree; the version-text grammar agrees;
//!   every deliberate break is refused with the same reason (except
//!   `Beyond53`, which only the JS reader refuses: D-item6-slice2-1).
//! - **Rust → JS:** writes `frontier-abi/vectors/creation-rust.txt` from a
//!   deterministic generator and fails when the checked-in file is stale
//!   (`CREATION_PARITY_WRITE=1` rewrites it); `test/chainlink-parity.test.mjs`
//!   replays it with the JS decoder/encoder.
//! - **Randomized:** round-trips and single-byte mutations (a mutated
//!   account is either refused or re-encodes to exactly the same bytes).
//!
//! `cargo test -p frontier-abi --features creation-experimental --test creation_parity`

#![cfg(feature = "creation-experimental")]

use std::fmt::Write as _;

use frontier_abi::addr::AddrCtx;
use frontier_abi::creation::{
    decode_record, entry, entry_address, entry_seed, version, version_address, version_seed,
    CreationError, Entry, Name, Record, Semver, Status, VersionRecord,
};

const JS_VECTORS: &str =
    include_str!("../../workstreams/06-creation/fixtures/chainlink/parity-js.txt");
const RUST_VECTORS_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/vectors/creation-rust.txt");

fn hex(b: &[u8]) -> String {
    let mut s = String::new();
    for x in b {
        write!(s, "{x:02x}").unwrap();
    }
    s
}

fn unhex(s: &str) -> Vec<u8> {
    assert!(s.len() % 2 == 0, "odd hex {s}");
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
        .collect()
}

fn key(s: &str) -> [u8; 32] {
    unhex(s).try_into().expect("32 bytes")
}

fn semver(s: &str) -> Semver {
    Semver::parse(s.as_bytes()).unwrap_or_else(|| panic!("version {s}"))
}

fn name(s: &str) -> Name {
    Name::new(s.as_bytes()).unwrap_or_else(|| panic!("name {s}"))
}

fn sv(v: Semver) -> String {
    format!("{}.{}.{}", v.major, v.minor, v.patch)
}

/// The custody vectors' fixed context (literal bytes, no key); the JS writer uses the same.
fn ctx() -> AddrCtx {
    let mut season = [0u8; 32];
    let mut program = [0u8; 32];
    for i in 0..32 {
        season[i] = (i as u8).wrapping_mul(7).wrapping_add(3);
        program[i] = 0xF0 ^ (i as u8).wrapping_mul(13);
    }
    AddrCtx { season, program }
}

fn entry_of(f: &[&str]) -> Entry {
    Entry {
        season_id: f[1].parse().unwrap(),
        author: key(f[2]),
        name: name(f[3]),
        status: Status::from_name(f[4]).unwrap(),
        status_seq: f[5].parse().unwrap(),
        version_count: f[6].parse().unwrap(),
        newest: semver(f[7]),
        newest_hash: key(f[8]),
        created_slot: f[9].parse().unwrap(),
        status_slot: f[10].parse().unwrap(),
        status_day: f[11].parse().unwrap(),
    }
}

fn version_of(f: &[&str]) -> VersionRecord {
    VersionRecord {
        season_id: f[1].parse().unwrap(),
        author: key(f[2]),
        name: name(f[3]),
        version: semver(f[4]),
        content_hash: key(f[5]),
        derived_from: (f[6] != "-").then(|| key(f[6])),
        published_slot: f[7].parse().unwrap(),
        published_day: f[8].parse().unwrap(),
    }
}

fn entry_line(e: &Entry) -> String {
    format!(
        "entry {} {} {} {} {} {} {} {} {} {} {} | {}",
        e.season_id,
        hex(&e.author),
        e.name.as_str(),
        e.status.name(),
        e.status_seq,
        e.version_count,
        sv(e.newest),
        hex(&e.newest_hash),
        e.created_slot,
        e.status_slot,
        e.status_day,
        hex(&e.encode())
    )
}

fn version_line(r: &VersionRecord) -> String {
    format!(
        "version {} {} {} {} {} {} {} {} | {}",
        r.season_id,
        hex(&r.author),
        r.name.as_str(),
        sv(r.version),
        hex(&r.content_hash),
        r.derived_from
            .map(|h| hex(&h))
            .unwrap_or_else(|| "-".into()),
        r.published_slot,
        r.published_day,
        hex(&r.encode())
    )
}

fn seed_line(author: &[u8; 32], n: &Name, v: Semver) -> String {
    let c = ctx();
    let es = entry_seed(author, n);
    let vs = version_seed(author, n, v);
    format!(
        "seed {} {} {} | {} {} {} {}",
        hex(author),
        n.as_str(),
        sv(v),
        std::str::from_utf8(es.as_bytes()).unwrap(),
        std::str::from_utf8(vs.as_bytes()).unwrap(),
        hex(&entry_address(&c, author, n)),
        hex(&version_address(&c, author, n, v))
    )
}

fn class(e: CreationError) -> &'static str {
    match e {
        CreationError::Size => "Size",
        CreationError::Magic => "Magic",
        CreationError::LayoutVersion => "LayoutVersion",
        CreationError::StatusByte => "StatusByte",
        CreationError::NameLength => "NameLength",
        CreationError::NamePadding => "NamePadding",
        CreationError::NameGrammar => "NameGrammar",
        CreationError::Reserved => "Reserved",
        CreationError::Flags => "Flags",
        CreationError::DerivedWithoutFlag => "DerivedWithoutFlag",
        CreationError::VersionPart => "VersionPart",
    }
}

/// Re-encodes an accepted record (canonical form: accepted bytes round-trip exactly).
fn reencode(r: &Record) -> Vec<u8> {
    match r {
        Record::Entry(e) => e.encode().to_vec(),
        Record::Version(v) => v.encode().to_vec(),
    }
}

#[derive(Default)]
struct Counts {
    entry: usize,
    version: usize,
    seed: usize,
    semver: usize,
    brk: usize,
}

/// Every row of a vector file in the shared format, checked against the Rust side.
fn replay(text: &str, who: &str) -> Counts {
    let mut n = Counts::default();
    let c = ctx();
    for (i, line) in text.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let at = format!("{who} line {}", i + 1);
        let (lhs, rhs) = line.split_once(" | ").unwrap_or((line, ""));
        let f: Vec<&str> = lhs.split(' ').collect();
        let r: Vec<&str> = rhs.split(' ').collect();
        match f[0] {
            "ctx" => {
                assert_eq!(f[1], hex(&c.season), "{at}: season");
                assert_eq!(f[2], hex(&c.program), "{at}: program");
            }
            "entry" => {
                let want = entry_of(&f);
                assert_eq!(hex(&want.encode()), r[0], "{at}: encode");
                assert_eq!(Entry::decode(&unhex(r[0])), Ok(want), "{at}: decode");
                assert_eq!(
                    decode_record(&unhex(r[0])),
                    Ok(Record::Entry(want)),
                    "{at}: decode_record"
                );
                n.entry += 1;
            }
            "version" => {
                let want = version_of(&f);
                assert_eq!(hex(&want.encode()), r[0], "{at}: encode");
                assert_eq!(
                    VersionRecord::decode(&unhex(r[0])),
                    Ok(want),
                    "{at}: decode"
                );
                assert_eq!(
                    decode_record(&unhex(r[0])),
                    Ok(Record::Version(want)),
                    "{at}: decode_record"
                );
                n.version += 1;
            }
            "seed" => {
                let (a, nm, v) = (key(f[1]), name(f[2]), semver(f[3]));
                assert_eq!(
                    std::str::from_utf8(entry_seed(&a, &nm).as_bytes()).unwrap(),
                    r[0],
                    "{at}: entry seed"
                );
                assert_eq!(
                    std::str::from_utf8(version_seed(&a, &nm, v).as_bytes()).unwrap(),
                    r[1],
                    "{at}: version seed"
                );
                assert_eq!(
                    hex(&entry_address(&c, &a, &nm)),
                    r[2],
                    "{at}: entry address"
                );
                assert_eq!(
                    hex(&version_address(&c, &a, &nm, v)),
                    r[3],
                    "{at}: version address"
                );
                n.seed += 1;
            }
            "semver" => {
                let got = Semver::parse(f.get(1).unwrap_or(&"").as_bytes())
                    .map(sv)
                    .unwrap_or_else(|| "bad".into());
                assert_eq!(got, r[0], "{at}: version text");
                n.semver += 1;
            }
            "break" => {
                let b = unhex(r[0]);
                let got = match f[1] {
                    "entry" => Entry::decode(&b).map(Record::Entry),
                    "version" => VersionRecord::decode(&b).map(Record::Version),
                    "record" => decode_record(&b),
                    t => panic!("{at}: target {t}"),
                };
                if f[2] == "Beyond53" {
                    // the layout is u64: Rust takes it, and it round-trips
                    let rec =
                        got.unwrap_or_else(|e| panic!("{at}: Rust refused a u64 over 2^53: {e:?}"));
                    assert_eq!(reencode(&rec), b, "{at}: re-encode");
                } else {
                    assert_eq!(got.map(|_| ()).map_err(class), Err(f[2]), "{at}: refusal");
                }
                n.brk += 1;
            }
            k => panic!("{at}: unknown row {k}"),
        }
    }
    n
}

#[test]
fn js_vectors_replay_in_rust() {
    let n = replay(JS_VECTORS, "parity-js.txt");
    // 4 + 48 entries, 3 + 48 versions, 3 + 48 seeds, 16 texts, 37 breaks (the JS writer's lists)
    assert_eq!(
        (n.entry, n.version, n.seed, n.semver, n.brk),
        (52, 51, 51, 16, 37)
    );
}

#[test]
fn known_seed_from_python_hashlib() {
    // record.mjs test: versionSeed("aa"×32, "river-supply", "1.2.3"), computed independently (verify-pr329)
    let s = version_seed(&[0xaa; 32], &name("river-supply"), semver("1.2.3"));
    assert_eq!(s.as_bytes(), b"cv12f157e3a1f50c52735281c57d8ccb");
}

// ------------------------------------------------------------ the Rust side's vectors

/// Deterministic (no dependency): the custody vectors' LCG.
struct Lcg(u64);
impl Lcg {
    fn next(&mut self) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        self.0 >> 33
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn u32(&mut self) -> u32 {
        match self.below(4) {
            0 => 0,
            1 => u32::MAX,
            _ => (self.next() as u32) ^ ((self.next() as u32) << 16),
        }
    }
    /// A u64 the JS reader takes (≤ 2^53 − 1); beyond that is a break row of the JS file.
    fn u53(&mut self) -> u64 {
        match self.below(4) {
            0 => 0,
            1 => (1 << 53) - 1,
            _ => ((self.next() << 31) ^ self.next()) & ((1 << 53) - 1),
        }
    }
    fn key(&mut self) -> [u8; 32] {
        let mut k = [0u8; 32];
        for b in k.iter_mut() {
            *b = self.next() as u8;
        }
        k
    }
    fn name(&mut self) -> Name {
        const FIRST: &[u8] = b"abcdefghijklmnopqrstuvwxyz0123456789";
        const REST: &[u8] = b"abcdefghijklmnopqrstuvwxyz0123456789-";
        let n = 3 + self.below(38) as usize;
        let mut s = vec![FIRST[self.below(FIRST.len() as u64) as usize]];
        for _ in 1..n {
            s.push(REST[self.below(REST.len() as u64) as usize]);
        }
        Name::new(&s).unwrap()
    }
    fn part(&mut self) -> u32 {
        match self.below(4) {
            0 => 0,
            1 => 999_999,
            _ => self.below(1_000_000) as u32,
        }
    }
    fn semver(&mut self) -> Semver {
        Semver::new(self.part(), self.part(), self.part()).unwrap()
    }
    fn status(&mut self) -> Status {
        Status::from_u8(self.below(3) as u8).unwrap()
    }
    fn entry(&mut self) -> Entry {
        Entry {
            season_id: self.u53(),
            status: self.status(),
            name: self.name(),
            status_seq: self.u32(),
            author: self.key(),
            version_count: self.u32(),
            newest: self.semver(),
            newest_hash: self.key(),
            created_slot: self.u53(),
            status_slot: self.u53(),
            status_day: self.u32(),
        }
    }
    fn version(&mut self) -> VersionRecord {
        VersionRecord {
            season_id: self.u53(),
            name: self.name(),
            version: self.semver(),
            author: self.key(),
            content_hash: self.key(),
            derived_from: (self.below(2) == 1).then(|| self.key()),
            published_slot: self.u53(),
            published_day: self.u32(),
        }
    }
}

const RUST_CASES: usize = 48;

fn render_rust() -> String {
    let c = ctx();
    let mut g = Lcg(0x0006_c4ea_7e5e_ed02);
    let mut out = String::from(
        "# ⑥ creation chain link, slice 2: parity vectors written by the Rust mirror (frontier-abi creation, feature\n\
         # creation-experimental, test-only). Writer: CREATION_PARITY_WRITE=1 cargo test -p frontier-abi --features\n\
         # creation-experimental --test creation_parity. Replayed by workstreams/06-creation/test/chainlink-parity.test.mjs.\n\
         # Same line format as workstreams/06-creation/fixtures/chainlink/parity-js.txt. Public bytes only, no key.\n",
    );
    writeln!(out, "ctx {} {}", hex(&c.season), hex(&c.program)).unwrap();
    for _ in 0..RUST_CASES {
        out.push_str(&entry_line(&g.entry()));
        out.push('\n');
    }
    for _ in 0..RUST_CASES {
        out.push_str(&version_line(&g.version()));
        out.push('\n');
    }
    for _ in 0..RUST_CASES {
        let (a, n, v) = (g.key(), g.name(), g.semver());
        out.push_str(&seed_line(&a, &n, v));
        out.push('\n');
    }
    out
}

#[test]
fn rust_vectors_are_current() {
    let text = render_rust();
    // the Rust writer's own lines replay on the Rust side (format and values)
    let n = replay(&text, "creation-rust.txt (rendered)");
    assert_eq!(
        (n.entry, n.version, n.seed),
        (RUST_CASES, RUST_CASES, RUST_CASES)
    );
    if std::env::var_os("CREATION_PARITY_WRITE").is_some() {
        std::fs::write(RUST_VECTORS_PATH, &text).unwrap();
        return;
    }
    let cur = std::fs::read_to_string(RUST_VECTORS_PATH).unwrap_or_default();
    assert!(
        cur == text,
        "{RUST_VECTORS_PATH} is stale: CREATION_PARITY_WRITE=1 cargo test -p frontier-abi --features creation-experimental --test creation_parity"
    );
}

// ------------------------------------------------------------ randomized properties

#[test]
fn random_round_trips() {
    let mut g = Lcg(0x5eed_0001);
    for _ in 0..4000 {
        let e = g.entry();
        let b = e.encode();
        assert_eq!(Entry::decode(&b), Ok(e));
        let v = g.version();
        let b = v.encode();
        assert_eq!(VersionRecord::decode(&b), Ok(v));
    }
    // the full u64 range too (the JS reader stops at 2^53: D-item6-slice2-1)
    let mut e = g.entry();
    e.season_id = u64::MAX;
    e.created_slot = u64::MAX;
    assert_eq!(Entry::decode(&e.encode()), Ok(e));
}

#[test]
fn a_mutated_account_is_refused_or_canonical() {
    let mut g = Lcg(0x5eed_0002);
    let mut refused = 0usize;
    let mut accepted = 0usize;
    for _ in 0..3000 {
        let base: Vec<u8> = if g.below(2) == 0 {
            g.entry().encode().to_vec()
        } else {
            g.version().encode().to_vec()
        };
        let mut b = base.clone();
        let i = g.below(b.len() as u64) as usize;
        let x = (1 + g.below(255)) as u8;
        b[i] ^= x;
        match decode_record(&b) {
            Ok(r) => {
                assert_eq!(
                    reencode(&r),
                    b,
                    "byte {i} ^ {x:#04x}: accepted bytes must be canonical"
                );
                accepted += 1;
            }
            Err(_) => refused += 1,
        }
        // truncation and extension are always refused
        assert_eq!(
            decode_record(&base[..base.len() - 1]).map(|_| ()),
            Err(CreationError::Size)
        );
        let mut long = base.clone();
        long.push(0);
        assert_eq!(decode_record(&long).map(|_| ()), Err(CreationError::Size));
    }
    assert!(
        refused > 300 && accepted > 300,
        "refused {refused}, accepted {accepted}"
    );
}

#[test]
fn magics_seeds_and_sizes_are_the_plans() {
    assert_eq!(&entry::MAGIC, b"PSF6CENT");
    assert_eq!(&version::MAGIC, b"PSF6CVER");
    assert_eq!((entry::SIZE, version::SIZE), (176, 192));
    assert_eq!((&entry::SEED_TAG, &version::SEED_TAG), (b"ce", b"cv"));
}
