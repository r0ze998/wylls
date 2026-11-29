//! ⑥ creation chain link, slice 3: parity of the PS2 record bodies 120
//! `CREATION_PUBLISHED` / 121 `CREATION_STATUS` (`frontier_abi::creation::log`,
//! feature `creation-experimental`, test-only) with the JS codec
//! (`workstreams/06-creation/src/chainlink/logrec.mjs`).
//!
//! - **JS → Rust:** replays `workstreams/06-creation/fixtures/chainlink/parity-log-js.txt`
//!   (written by `test/chainlink-log-vectors.mjs`): encode = the JS bytes,
//!   decode = the JS fields, the same entry key, every break refused with the
//!   same `LogError`.
//! - **Rust → JS:** writes `frontier-abi/vectors/creation-log-rust.txt`
//!   (`CREATION_PARITY_WRITE=1`; stale = fail), replayed by
//!   `test/chainlink-log.test.mjs`.
//! - **Randomized:** 4000 round trips; 3000 single-byte flips (refused, or
//!   re-encodes to exactly the flipped bytes); truncation / extension refused.
//!
//! `cargo test -p frontier-abi --features creation-experimental --test creation_log_parity`

#![cfg(feature = "creation-experimental")]

use std::fmt::Write as _;

use frontier_abi::creation::log::{
    self, decode, entry_of, LogError, LogRecord, Published, StatusChanged,
};
use frontier_abi::creation::{Name, Semver, Status};

const JS_VECTORS: &str =
    include_str!("../../workstreams/06-creation/fixtures/chainlink/parity-log-js.txt");
const RUST_VECTORS_PATH: &str =
    concat!(env!("CARGO_MANIFEST_DIR"), "/vectors/creation-log-rust.txt");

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

fn sv(v: Semver) -> String {
    format!("{}.{}.{}", v.major, v.minor, v.patch)
}

fn class(e: LogError) -> String {
    format!("{e:?}")
}

fn published_line(p: &Published) -> String {
    format!(
        "published {} {} {} {} {} {} {} | {} {}",
        p.bell,
        hex(&p.author),
        p.name.as_str(),
        sv(p.version),
        p.derived as u8,
        hex(&p.content_hash),
        p.status_seq,
        hex(&p.entry()),
        hex(&p.encode())
    )
}

fn status_line(s: &StatusChanged) -> String {
    format!(
        "status {} {} {} {} | {}",
        s.bell,
        hex(&s.entry),
        s.status.name(),
        s.status_seq,
        hex(&s.encode())
    )
}

#[derive(Default, Debug)]
struct Counts {
    published: usize,
    status: usize,
    breaks: usize,
}

fn replay(text: &str, who: &str) -> Counts {
    let mut n = Counts::default();
    for (i, raw) in text.lines().enumerate() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let at = format!("{who} line {}", i + 1);
        let (lhs, rhs) = line.split_once(" | ").unwrap_or((line, ""));
        let f: Vec<&str> = lhs.split(' ').collect();
        let r: Vec<&str> = rhs.split(' ').collect();
        match f[0] {
            "published" => {
                let p = Published {
                    bell: f[1].parse().unwrap(),
                    author: unhex(f[2]).try_into().unwrap(),
                    name: Name::new(f[3].as_bytes()).expect("name"),
                    version: Semver::parse(f[4].as_bytes()).expect("version"),
                    derived: f[5] == "1",
                    content_hash: unhex(f[6]).try_into().unwrap(),
                    status_seq: f[7].parse().unwrap(),
                };
                assert_eq!(hex(&p.entry()), r[0], "{at}: entry key");
                assert_eq!(hex(&p.encode()), r[1], "{at}: encode");
                assert_eq!(
                    decode(&unhex(r[1])),
                    Ok(LogRecord::Published(p)),
                    "{at}: decode"
                );
                n.published += 1;
            }
            "status" => {
                let s = StatusChanged {
                    bell: f[1].parse().unwrap(),
                    entry: unhex(f[2]).try_into().unwrap(),
                    status: Status::from_name(f[3]).expect("status"),
                    status_seq: f[4].parse().unwrap(),
                };
                assert_eq!(hex(&s.encode()), r[0], "{at}: encode");
                assert_eq!(
                    decode(&unhex(r[0])),
                    Ok(LogRecord::Status(s)),
                    "{at}: decode"
                );
                n.status += 1;
            }
            "break" => {
                let got = match decode(&unhex(r[0])) {
                    Ok(_) => "Accepted".to_string(),
                    Err(e) => class(e),
                };
                assert_eq!(got, f[1], "{at}: break class");
                n.breaks += 1;
            }
            k => panic!("{at}: unknown row {k}"),
        }
    }
    n
}

#[test]
fn js_vectors_replay_in_rust() {
    let n = replay(JS_VECTORS, "parity-log-js.txt");
    assert!(n.published >= 52 && n.status >= 51, "{n:?}");
    assert!(n.breaks >= 30, "{n:?}");
}

// ------------------------------------------------------------ the Rust side's vectors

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
    fn arr<const N: usize>(&mut self) -> [u8; N] {
        let mut k = [0u8; N];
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
    fn published(&mut self) -> Published {
        Published {
            bell: self.u32(),
            author: self.arr(),
            name: self.name(),
            version: Semver::new(self.part(), self.part(), self.part()).unwrap(),
            derived: self.below(2) == 1,
            content_hash: self.arr(),
            status_seq: self.u32().max(1),
        }
    }
    fn status(&mut self) -> StatusChanged {
        StatusChanged {
            bell: self.u32(),
            entry: self.arr(),
            status: Status::from_u8(self.below(3) as u8).unwrap(),
            status_seq: self.u32().max(1),
        }
    }
}

const RUST_CASES: usize = 48;

fn render_rust() -> String {
    let mut g = Lcg(0x0006_c4ea_7e10_9003);
    let mut out = String::from(
        "# ⑥ creation chain link, slice 3: PS2 record bodies 120/121 written by the Rust mirror (frontier-abi creation::log,\n\
         # feature creation-experimental, test-only). Writer: CREATION_PARITY_WRITE=1 cargo test -p frontier-abi --features\n\
         # creation-experimental --test creation_log_parity. Replayed by workstreams/06-creation/test/chainlink-log.test.mjs.\n\
         # Same line format as workstreams/06-creation/fixtures/chainlink/parity-log-js.txt. Public bytes only, no key.\n",
    );
    for _ in 0..RUST_CASES {
        out.push_str(&published_line(&g.published()));
        out.push('\n');
    }
    for _ in 0..RUST_CASES {
        out.push_str(&status_line(&g.status()));
        out.push('\n');
    }
    out
}

#[test]
fn rust_vectors_are_current() {
    let text = render_rust();
    let n = replay(&text, "creation-log-rust.txt (rendered)");
    assert_eq!((n.published, n.status), (RUST_CASES, RUST_CASES));
    if std::env::var_os("CREATION_PARITY_WRITE").is_some() {
        std::fs::write(RUST_VECTORS_PATH, &text).unwrap();
        return;
    }
    let cur = std::fs::read_to_string(RUST_VECTORS_PATH).unwrap_or_default();
    assert!(
        cur == text,
        "{RUST_VECTORS_PATH} is stale: CREATION_PARITY_WRITE=1 cargo test -p frontier-abi --features creation-experimental --test creation_log_parity"
    );
}

// ------------------------------------------------------------ randomized properties

fn reencode(r: &LogRecord) -> Vec<u8> {
    match r {
        LogRecord::Published(p) => p.encode().to_vec(),
        LogRecord::Status(s) => s.encode().to_vec(),
    }
}

#[test]
fn random_round_trips() {
    let mut g = Lcg(0x5eed_0003);
    for _ in 0..2000 {
        let p = g.published();
        assert_eq!(decode(&p.encode()), Ok(LogRecord::Published(p)));
        let s = g.status();
        assert_eq!(decode(&s.encode()), Ok(LogRecord::Status(s)));
    }
}

#[test]
fn single_byte_flips_are_refused_or_exact() {
    let mut g = Lcg(0xf11b_0003);
    for i in 0..3000 {
        let mut b = if i % 2 == 0 {
            g.published().encode().to_vec()
        } else {
            g.status().encode().to_vec()
        };
        let at = g.below(b.len() as u64) as usize;
        b[at] ^= 1 + g.below(255) as u8;
        if let Ok(r) = decode(&b) {
            assert_eq!(reencode(&r), b, "flip at {at} accepted but not exact");
        }
    }
}

#[test]
fn truncation_and_extension_are_refused() {
    let mut g = Lcg(0x7a11_0003);
    for _ in 0..200 {
        for b in [
            g.published().encode().to_vec(),
            g.status().encode().to_vec(),
        ] {
            for n in 0..b.len() {
                assert!(decode(&b[..n]).is_err(), "prefix {n}");
            }
            let mut x = b.clone();
            x.push(0);
            assert_eq!(decode(&x), Err(LogError::Size));
        }
    }
}

#[test]
fn the_key_is_the_entry_seeds_raw_bytes() {
    let a = [0x11u8; 32];
    let n = Name::new(b"river-supply").unwrap();
    let seed = frontier_abi::creation::entry_seed(&a, &n);
    assert_eq!(&seed.as_bytes()[2..], hex(&entry_of(&a, &n)).as_bytes());
    assert_eq!(log::published::SIZE, 144);
    assert_eq!(log::status::SIZE, 27);
}
