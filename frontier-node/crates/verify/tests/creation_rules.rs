//! ⑥ chain link slice 4 (TEST-ONLY, `creation-rules`): the native rules
//! C1 signer = author, C2 versions written once and strictly increasing,
//! C3 status sequence +1 per change, judged from the record log of the PS2
//! bodies 120/121 (slice 3, `frontier_abi::creation::log`).
//!
//! * honest logs (a model of the planned program, random and by hand, and
//!   the JS stand-in's own log, `workstreams/06-creation/fixtures/chainlink/
//!   verify-log-js.txt`) PASS;
//! * each rule's violation FAILs;
//! * unknown / unreadable bodies are UNVERIFIABLE, never PASS;
//! * random mutations of honest logs agree with an independent oracle
//!   written from the rules' definitions;
//! * the archive adapter reads records, signers and frames from built
//!   transactions.
#![cfg(feature = "creation-rules")]

mod common;

use fclient::ports::TxRecord;
use fclient::tx::TxBudget;
use fclient::{AccountMeta, Hash, Instruction, Keypair, Signer};
use frontier_abi::creation::log::{self as clog, LogRecord, Published, StatusChanged};
use frontier_abi::creation::{Name, Semver, Status};
use verify_core::creation_rules::{
    self as cr, items_from_input, judge, judge_input, LogItem, Rule, Signers, Why,
};
use verify_core::Verdict;

// ---------------------------------------------------------------- helpers

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        // splitmix64
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn bytes32(&mut self) -> [u8; 32] {
        let mut b = [0u8; 32];
        for c in b.chunks_mut(8) {
            c.copy_from_slice(&self.next().to_le_bytes());
        }
        b
    }
}

fn name(s: &str) -> Name {
    Name::new(s.as_bytes()).unwrap()
}
fn ver(a: u32, b: u32, c: u32) -> Semver {
    Semver::new(a, b, c).unwrap()
}

fn publish(author: [u8; 32], n: &str, v: Semver, seq: u32) -> Vec<u8> {
    Published {
        bell: 0,
        author,
        name: name(n),
        version: v,
        derived: false,
        content_hash: [7; 32],
        status_seq: seq,
    }
    .encode()
    .to_vec()
}

fn status(author: [u8; 32], n: &str, st: Status, seq: u32) -> Vec<u8> {
    StatusChanged {
        bell: 0,
        entry: clog::entry_of(&author, &name(n)),
        status: st,
        status_seq: seq,
    }
    .encode()
    .to_vec()
}

fn item(tx: usize, signers: &[[u8; 32]], body: Vec<u8>) -> LogItem {
    LogItem {
        tx,
        slot: tx as u64 + 1,
        signers: Signers::Known(signers.to_vec()),
        body,
    }
}

const A: [u8; 32] = [0xA1; 32];
const B: [u8; 32] = [0xB2; 32];
const PAYER: [u8; 32] = [0x50; 32];

/// The hand log every break below starts from: two authors, two entries
/// each touched several times, interleaved.
fn honest_hand() -> Vec<LogItem> {
    vec![
        item(0, &[A], publish(A, "tidy-cart", ver(1, 0, 0), 1)),
        item(1, &[PAYER, B], publish(B, "river-supply", ver(0, 1, 0), 1)),
        item(2, &[A], status(A, "tidy-cart", Status::Suspended, 2)),
        item(3, &[A], publish(A, "tidy-cart", ver(1, 0, 1), 3)),
        item(4, &[B, PAYER], publish(B, "river-supply", ver(2, 0, 0), 2)),
        item(5, &[A], status(A, "tidy-cart", Status::Withdrawn, 4)),
        item(6, &[B], status(B, "river-supply", Status::Listed, 3)),
        item(7, &[A], publish(A, "tidy-cart", ver(1, 1, 0), 5)),
    ]
}

/// A random honest log from a model of the planned program's checks
/// (signer = author, version newer than the newest, sequence + 1).
fn honest_random(r: &mut Rng, ops: usize) -> Vec<LogItem> {
    struct E {
        author: [u8; 32],
        name: String,
        seq: u32,
        newest: Semver,
    }
    let authors: Vec<[u8; 32]> = (0..1 + r.below(4)).map(|_| r.bytes32()).collect();
    let mut entries: Vec<E> = vec![];
    let mut out = vec![];
    for t in 0..ops {
        let make_new = entries.is_empty() || r.below(5) == 0;
        let payer = r.bytes32();
        if make_new {
            let author = authors[r.below(authors.len() as u64) as usize];
            let n = format!("mech-{}", t);
            let v = ver(r.below(3) as u32, r.below(3) as u32, r.below(3) as u32);
            let signers = if r.below(2) == 0 {
                vec![author]
            } else {
                vec![payer, author]
            };
            out.push(item(t, &signers, publish(author, &n, v, 1)));
            entries.push(E {
                author,
                name: n,
                seq: 1,
                newest: v,
            });
            continue;
        }
        let k = r.below(entries.len() as u64) as usize;
        let e = &mut entries[k];
        e.seq += 1;
        let signers = if r.below(2) == 0 {
            vec![e.author]
        } else {
            vec![e.author, payer]
        };
        if r.below(2) == 0 {
            let v = match r.below(3) {
                0 => ver(e.newest.major + 1, 0, 0),
                1 => ver(e.newest.major, e.newest.minor + 1, r.below(4) as u32),
                _ => ver(
                    e.newest.major,
                    e.newest.minor,
                    e.newest.patch + 1 + r.below(3) as u32,
                ),
            };
            e.newest = v;
            out.push(item(t, &signers, publish(e.author, &e.name, v, e.seq)));
        } else {
            let st = [Status::Listed, Status::Suspended, Status::Withdrawn][r.below(3) as usize];
            out.push(item(t, &signers, status(e.author, &e.name, st, e.seq)));
        }
    }
    out
}

fn only(j: &cr::Judgement) -> Vec<(Rule, Why, Verdict)> {
    j.findings
        .iter()
        .map(|f| (f.rule, f.why, f.verdict))
        .collect()
}

// ---------------------------------------------------------------- honest

#[test]
fn an_empty_log_and_the_honest_hand_log_pass() {
    let j = judge(&[]);
    assert_eq!((j.verdict, j.records), (Verdict::Pass, 0));
    let j = judge(&honest_hand());
    assert_eq!(j.verdict, Verdict::Pass, "{:?}", j.findings);
    assert_eq!(j.records, 8);
    assert_eq!(j.entries.len(), 2);
    let tidy = &j.entries[&clog::entry_of(&A, &name("tidy-cart"))];
    assert_eq!(tidy.status_seq, 5);
    assert_eq!(
        tidy.versions,
        vec![ver(1, 0, 0), ver(1, 0, 1), ver(1, 1, 0)]
    );
    assert_eq!(tidy.name, "tidy-cart");
}

#[test]
fn random_honest_logs_pass() {
    let mut r = Rng(0x6_5_4);
    for case in 0..1500 {
        let ops = 1 + r.below(80) as usize;
        let log = honest_random(&mut r, ops);
        let j = judge(&log);
        assert_eq!(j.verdict, Verdict::Pass, "case {case}: {:?}", j.findings);
        assert_eq!(j.records, log.len());
        assert!(j.findings.is_empty());
    }
}

// ---------------------------------------------------------------- C1

#[test]
fn c1_a_publish_or_status_change_not_signed_by_the_author_fails() {
    let mut log = honest_hand();
    log[3].signers = Signers::Known(vec![B, PAYER]); // A's publish signed by B
    let j = judge(&log);
    assert_eq!(j.verdict, Verdict::Fail);
    assert_eq!(
        only(&j),
        vec![(Rule::C1, Why::NotSignedByAuthor, Verdict::Fail)]
    );
    assert_eq!(j.findings[0].item, Some(3));

    let mut log = honest_hand();
    log[6].signers = Signers::Known(vec![A]); // B's status change signed by A
    let j = judge(&log);
    assert_eq!(
        only(&j),
        vec![(Rule::C1, Why::NotSignedByAuthor, Verdict::Fail)]
    );

    // The fee payer alone is not the author.
    let mut log = honest_hand();
    log[1].signers = Signers::Known(vec![PAYER]);
    assert_eq!(judge(&log).verdict, Verdict::Fail);

    // No signer at all.
    let mut log = honest_hand();
    log[0].signers = Signers::Known(vec![]);
    assert_eq!(judge(&log).verdict, Verdict::Fail);
}

#[test]
fn c1_an_unknown_signer_set_is_unverifiable_never_pass() {
    for s in [Signers::Inner, Signers::TxUnreadable] {
        let mut log = honest_hand();
        log[2].signers = s.clone();
        let j = judge(&log);
        assert_eq!(j.verdict, Verdict::Unverifiable, "{s:?}");
        let why = if s == Signers::Inner {
            Why::InnerFrame
        } else {
            Why::TxUnreadable
        };
        assert_eq!(only(&j), vec![(Rule::C1, why, Verdict::Unverifiable)]);
        // A known C1 break elsewhere still FAILs.
        log[0].signers = Signers::Known(vec![B]);
        assert_eq!(judge(&log).verdict, Verdict::Fail);
    }
}

// ---------------------------------------------------------------- C2

#[test]
fn c2_a_version_written_twice_fails() {
    let mut log = honest_hand();
    log[3].body = publish(A, "tidy-cart", ver(1, 0, 0), 3); // 1.0.0 again
    let j = judge(&log);
    assert_eq!(
        only(&j),
        vec![(Rule::C2, Why::VersionWrittenTwice, Verdict::Fail)]
    );
    // An older version written again after a newer one: still "twice".
    let mut log = honest_hand();
    log[7].body = publish(A, "tidy-cart", ver(1, 0, 0), 5);
    assert_eq!(
        only(&judge(&log)),
        vec![(Rule::C2, Why::VersionWrittenTwice, Verdict::Fail)]
    );
}

#[test]
fn c2_a_version_not_newer_fails() {
    let mut log = honest_hand();
    log[3].body = publish(A, "tidy-cart", ver(0, 9, 9), 3);
    assert_eq!(
        only(&judge(&log)),
        vec![(Rule::C2, Why::VersionNotNewer, Verdict::Fail)]
    );
    // Each part compares as a number, not as text (1.10.0 > 1.9.0).
    let log = vec![
        item(0, &[A], publish(A, "abc", ver(1, 9, 0), 1)),
        item(1, &[A], publish(A, "abc", ver(1, 10, 0), 2)),
        item(2, &[A], publish(A, "abc", ver(1, 9, 99), 3)),
    ];
    let j = judge(&log);
    assert_eq!(
        only(&j),
        vec![(Rule::C2, Why::VersionNotNewer, Verdict::Fail)]
    );
    assert_eq!(j.findings[0].item, Some(2));
    // The same version under another name or another author is another entry.
    let log = vec![
        item(0, &[A], publish(A, "abc", ver(1, 0, 0), 1)),
        item(1, &[A], publish(A, "abd", ver(1, 0, 0), 1)),
        item(2, &[B], publish(B, "abc", ver(1, 0, 0), 1)),
    ];
    assert_eq!(judge(&log).verdict, Verdict::Pass);
}

// ---------------------------------------------------------------- C3

#[test]
fn c3_sequence_breaks_fail() {
    // First record of an entry not at 1.
    let mut log = honest_hand();
    log[0].body = publish(A, "tidy-cart", ver(1, 0, 0), 2);
    let j = judge(&log);
    assert!(
        j.has(Rule::C3, Why::FirstSeqNotOne, Verdict::Fail),
        "{:?}",
        j.findings
    );
    assert_eq!(j.verdict, Verdict::Fail);

    // A gap (a status change skipped).
    let mut log = honest_hand();
    log.remove(2);
    assert_eq!(
        only(&judge(&log)),
        vec![(Rule::C3, Why::SeqGap, Verdict::Fail)]
    );

    // A replayed status change (the same body twice).
    let mut log = honest_hand();
    let again = log[5].clone();
    log.insert(6, again);
    assert_eq!(
        only(&judge(&log)),
        vec![(Rule::C3, Why::SeqNotForward, Verdict::Fail)]
    );

    // An old record replayed later is one break, not two: the records after
    // it continue from the highest sequence seen.
    let mut log = honest_hand();
    let old = log[2].clone(); // A's status change, sequence 2
    log.insert(4, old);
    assert_eq!(
        only(&judge(&log)),
        vec![(Rule::C3, Why::SeqNotForward, Verdict::Fail)]
    );

    // Two records swapped.
    let mut log = honest_hand();
    log.swap(2, 3);
    let j = judge(&log);
    assert_eq!(j.verdict, Verdict::Fail);
    assert!(j.has(Rule::C3, Why::SeqGap, Verdict::Fail));
    assert!(j.has(Rule::C3, Why::SeqNotForward, Verdict::Fail));

    // A status change with no publish before it.
    let mut log = honest_hand();
    log.insert(
        0,
        item(9, &[A], status(A, "never-published", Status::Listed, 1)),
    );
    assert_eq!(
        only(&judge(&log)),
        vec![(Rule::C3, Why::StatusWithoutEntry, Verdict::Fail)]
    );

    // The sequence at the top of u32 cannot wrap to a new "1".
    let log = vec![
        item(0, &[A], publish(A, "abc", ver(1, 0, 0), 1)),
        item(1, &[A], status(A, "abc", Status::Listed, u32::MAX)),
        item(2, &[A], status(A, "abc", Status::Listed, 1)),
    ];
    let j = judge(&log);
    assert!(j.has(Rule::C3, Why::SeqGap, Verdict::Fail));
    assert!(j.has(Rule::C3, Why::SeqNotForward, Verdict::Fail));
}

#[test]
fn a_status_change_to_the_same_status_is_not_a_break() {
    // The planned program checks only the sequence (Q-6S4-4).
    let log = vec![
        item(0, &[A], publish(A, "abc", ver(1, 0, 0), 1)),
        item(1, &[A], status(A, "abc", Status::Listed, 2)),
        item(2, &[A], status(A, "abc", Status::Listed, 3)),
        item(3, &[A], status(A, "abc", Status::Withdrawn, 4)),
        item(4, &[A], publish(A, "abc", ver(1, 0, 1), 5)),
    ];
    assert_eq!(judge(&log).verdict, Verdict::Pass);
}

// ---------------------------------------------------------------- unreadable

/// Every refusal class of the slice-3 codec, from an honest body.
fn breaks() -> Vec<(&'static str, Vec<u8>)> {
    let p = publish(A, "tidy-cart", ver(1, 0, 1), 3);
    let s = status(A, "tidy-cart", Status::Suspended, 2);
    let mut v = vec![];
    let mut b = p.clone();
    b[0] = 2;
    v.push(("Version", b));
    let mut b = s.clone();
    b[0] = 0;
    v.push(("Version", b));
    v.push(("Size", p[..143].to_vec()));
    let mut b = p.clone();
    b.push(0);
    v.push(("Size", b));
    v.push(("Size", s[..1].to_vec()));
    let mut b = p.clone();
    b[clog::published::N_LINKS] = 1;
    v.push(("Links", b));
    let mut b = p.clone();
    b[clog::published::KEY] ^= 1;
    v.push(("Key", b));
    let mut b = p.clone();
    b[clog::published::AUTHOR] ^= 1; // the key no longer matches
    v.push(("Key", b));
    let mut b = p.clone();
    b[clog::published::NAME_LEN] = 2;
    v.push(("NameLength", b));
    let mut b = p.clone();
    b[clog::published::NAME + 39] = b'a';
    v.push(("NamePadding", b));
    let mut b = p.clone();
    b[clog::published::NAME] = b'A';
    v.push(("NameGrammar", b));
    let mut b = p.clone();
    b[clog::published::MAJOR..clog::published::MAJOR + 4]
        .copy_from_slice(&1_000_000u32.to_le_bytes());
    v.push(("VersionPart", b));
    let mut b = p.clone();
    b[clog::published::FLAGS] = 2;
    v.push(("Flags", b));
    let mut b = s.clone();
    b[clog::status::STATUS] = 3;
    v.push(("StatusByte", b));
    let mut b = s.clone();
    b[clog::status::STATUS_SEQ..clog::status::STATUS_SEQ + 4].copy_from_slice(&[0; 4]);
    v.push(("StatusSeq", b));
    v
}

#[test]
fn every_unreadable_body_is_unverifiable_never_pass() {
    for (cls, body) in breaks() {
        assert!(clog::decode(&body).is_err(), "{cls}");
        // Replacing the last record (nothing after it to explain).
        let mut log = honest_hand();
        log[7].body = body.clone();
        let j = judge(&log);
        assert_eq!(j.verdict, Verdict::Unverifiable, "{cls}: {:?}", j.findings);
        assert_eq!(j.findings.len(), 1);
        assert_eq!(j.findings[0].why.code(), format!("Unreadable{cls}"));
        assert_eq!(j.findings[0].rule, Rule::Read);
        // Alone.
        assert_eq!(
            judge(&[item(0, &[A], body.clone())]).verdict,
            Verdict::Unverifiable,
            "{cls}"
        );
    }
}

#[test]
fn after_an_unreadable_record_only_explainable_breaks_soften() {
    let mut bad = publish(A, "tidy-cart", ver(1, 0, 1), 3);
    bad[0] = 2; // a future body version: could be any creation record
                // An unreadable record in the place of A's publish 3: the following
                // record (seq 4) is a gap it explains -> UNVERIFIABLE, not FAIL.
    let mut log = honest_hand();
    log[3].body = bad.clone();
    let j = judge(&log);
    assert_eq!(j.verdict, Verdict::Unverifiable, "{:?}", j.findings);
    assert!(!j.findings.iter().any(|f| f.verdict == Verdict::Fail));

    // Removed entirely, the same gap FAILs.
    let mut log = honest_hand();
    log.remove(3);
    assert_eq!(judge(&log).verdict, Verdict::Fail);

    // A status change of an unseen entry, or an entry's first record above
    // 1, after an unreadable record: UNVERIFIABLE (its publish may be hidden).
    let log = vec![
        item(0, &[A], bad.clone()),
        item(1, &[A], status(A, "abc", Status::Listed, 2)),
        item(2, &[A], publish(A, "abd", ver(1, 0, 0), 2)),
    ];
    let j = judge(&log);
    assert_eq!(j.verdict, Verdict::Unverifiable);
    assert!(j.has(Rule::C3, Why::StatusWithoutEntry, Verdict::Unverifiable));
    assert!(j.has(Rule::C3, Why::FirstSeqNotOne, Verdict::Unverifiable));

    // But a C1 break, a version twice / not newer, a sequence not moving
    // forward stay FAIL whatever was hidden.
    let cases: Vec<Edit> = vec![
        Box::new(|l| l[7].signers = Signers::Known(vec![B])),
        Box::new(|l| l[7].body = publish(A, "tidy-cart", ver(1, 0, 0), 5)),
        Box::new(|l| l[7].body = publish(A, "tidy-cart", ver(0, 0, 1), 5)),
        Box::new(|l| l[6].body = status(B, "river-supply", Status::Listed, 2)),
    ];
    for (k, edit) in cases.iter().enumerate() {
        let mut log = honest_hand();
        log[3].body = bad.clone();
        edit(&mut log);
        let j = judge(&log);
        assert_eq!(j.verdict, Verdict::Fail, "case {k}: {:?}", j.findings);
    }
}

type Edit = Box<dyn Fn(&mut Vec<LogItem>)>;

// ---------------------------------------------------------------- oracle

/// An independent oracle written from the rules' definitions (not from the
/// judge's state machine): returns the verdict.
fn oracle(log: &[LogItem]) -> Verdict {
    let dec: Vec<Option<LogRecord>> = log.iter().map(|i| clog::decode(&i.body).ok()).collect();
    let first_bad = dec.iter().position(|d| d.is_none());
    let mut fail = false;
    let mut unv = first_bad.is_some();
    let key = |r: &LogRecord| match r {
        LogRecord::Published(p) => p.entry(),
        LogRecord::Status(s) => s.entry,
    };
    let seq = |r: &LogRecord| match r {
        LogRecord::Published(p) => p.status_seq,
        LogRecord::Status(s) => s.status_seq,
    };
    for (j, r) in dec.iter().enumerate() {
        let Some(r) = r else { continue };
        let hidden_before = first_bad.is_some_and(|b| b < j);
        let k = key(r);
        // Earlier readable records of the same entry.
        let earlier: Vec<&LogRecord> = dec[..j].iter().flatten().filter(|x| key(x) == k).collect();
        // The entry exists once a publish of it came before (the author is
        // bound by the key).
        let first_pub = earlier.iter().find_map(|x| match x {
            LogRecord::Published(p) => Some(p.author),
            _ => None,
        });
        let author = match r {
            LogRecord::Published(p) => Some(p.author),
            LogRecord::Status(_) => first_pub,
        };
        // C1.
        if let Some(a) = author {
            match &log[j].signers {
                Signers::Known(s) if !s.contains(&a) => fail = true,
                Signers::Known(_) => {}
                _ => unv = true,
            }
        }
        // C3 + existence.
        if matches!(r, LogRecord::Status(_)) && first_pub.is_none() {
            if hidden_before {
                unv = true
            } else {
                fail = true
            }
            continue;
        }
        // Records counted toward the entry: those after its first publish.
        let counted: Vec<u32> = {
            let mut started = false;
            earlier
                .iter()
                .filter(|x| {
                    started |= matches!(x, LogRecord::Published(_));
                    started
                })
                .map(|x| seq(x))
                .collect()
        };
        let s = seq(r);
        match counted.iter().max() {
            None => {
                if s != 1 {
                    if hidden_before {
                        unv = true
                    } else {
                        fail = true
                    }
                }
            }
            Some(&m) => {
                if s <= m {
                    fail = true;
                } else if s as u64 != m as u64 + 1 {
                    if hidden_before {
                        unv = true
                    } else {
                        fail = true
                    }
                }
            }
        }
        // C2: every earlier version of the entry is strictly older.
        if let LogRecord::Published(p) = r {
            for x in &earlier {
                if let LogRecord::Published(q) = x {
                    if q.version >= p.version {
                        fail = true;
                    }
                }
            }
        }
    }
    if fail {
        Verdict::Fail
    } else if unv {
        Verdict::Unverifiable
    } else {
        Verdict::Pass
    }
}

fn mutate(r: &mut Rng, log: &mut Vec<LogItem>, pool: &[LogItem]) -> &'static str {
    if log.is_empty() {
        return "none";
    }
    let n = log.len() as u64;
    let i = r.below(n) as usize;
    match r.below(10) {
        0 => {
            log.remove(i);
            "drop"
        }
        1 => {
            let x = log[i].clone();
            log.insert(r.below(n + 1) as usize, x);
            "duplicate"
        }
        2 => {
            log.swap(i, r.below(n) as usize);
            "swap"
        }
        3 => {
            log[i].signers = Signers::Known(vec![r.bytes32()]);
            "signer"
        }
        4 => {
            log[i].signers = if r.below(2) == 0 {
                Signers::Inner
            } else {
                Signers::TxUnreadable
            };
            "unknown-signer"
        }
        5 if !log[i].body.is_empty() => {
            let b = &mut log[i].body;
            let at = r.below(b.len() as u64) as usize;
            b[at] ^= 1 << r.below(8);
            "flip"
        }
        6 if !log[i].body.is_empty() => {
            let b = &mut log[i].body;
            b.truncate(r.below(b.len() as u64) as usize);
            "truncate"
        }
        7 => {
            // A record of another honest log (another world).
            let x = pool[r.below(pool.len() as u64) as usize].clone();
            log.insert(r.below(n + 1) as usize, x);
            "foreign"
        }
        8 if log[i].body.len() == clog::published::SIZE
            || log[i].body.len() == clog::status::SIZE =>
        {
            // Rewrite a sequence number in place.
            let b = &mut log[i].body;
            let off = if b.len() == clog::published::SIZE {
                clog::published::STATUS_SEQ
            } else {
                clog::status::STATUS_SEQ
            };
            let s = 1 + r.below(8) as u32;
            b[off..off + 4].copy_from_slice(&s.to_le_bytes());
            "seq"
        }
        9 => {
            // Rewrite a published version in place (keeps the key valid).
            let b = &mut log[i].body;
            if b.len() == clog::published::SIZE {
                let off = clog::published::MAJOR + 4 * r.below(3) as usize;
                b[off..off + 4].copy_from_slice(&(r.below(4) as u32).to_le_bytes());
            }
            "version"
        }
        _ => "none",
    }
}

#[test]
fn random_mutations_agree_with_the_oracle() {
    let mut r = Rng(0xC1C2C3);
    let pool = honest_random(&mut r, 60);
    let mut seen = std::collections::BTreeMap::<(&str, &str), usize>::new();
    for case in 0..6000 {
        let ops = 1 + r.below(40) as usize;
        let mut log = honest_random(&mut r, ops);
        let mut kinds = vec![];
        for _ in 0..1 + r.below(3) {
            kinds.push(mutate(&mut r, &mut log, &pool));
        }
        let j = judge(&log);
        let want = oracle(&log);
        assert_eq!(j.verdict, want, "case {case} {kinds:?}: {:?}", j.findings);
        // A finding is never PASS, and the verdict is the worst finding.
        assert!(j.findings.iter().all(|f| f.verdict != Verdict::Pass));
        assert_eq!(cr::verdict_of(&j.findings), j.verdict);
        // An unreadable record never leaves a PASS.
        if log.iter().any(|i| clog::decode(&i.body).is_err()) {
            assert_ne!(j.verdict, Verdict::Pass, "case {case} {kinds:?}");
        }
        *seen.entry((kinds[0], j.verdict.name())).or_default() += 1;
    }
    // Every mutation kind produced at least one non-PASS (the test bites).
    for k in [
        "drop",
        "duplicate",
        "swap",
        "signer",
        "unknown-signer",
        "flip",
        "truncate",
        "foreign",
        "seq",
        "version",
    ] {
        assert!(
            seen.iter().any(|((m, v), _)| *m == k && *v != "PASS"),
            "{k} never broke a log: {seen:?}"
        );
    }
    eprintln!("mutation outcomes: {seen:?}");
}

// ---------------------------------------------------------------- JS stand-in

/// The JS stand-in's own log (LocalChain publish/setStatus, refused calls
/// included, which write nothing), turned into PS2 bodies by `logBodies`:
/// `workstreams/06-creation/fixtures/chainlink/verify-log-js.txt`, written
/// by `test/chainlink-verify-vectors.mjs --write` (key-free `--check` in
/// creation06). Line: `<case> <slot> <signer hex> <body hex>`.
#[test]
fn the_js_stand_in_logs_pass_and_their_breaks_fail() {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../workstreams/06-creation/fixtures/chainlink/verify-log-js.txt");
    let text = std::fs::read_to_string(&path).expect("the JS log fixture");
    let mut cases: std::collections::BTreeMap<String, (String, Vec<LogItem>)> = Default::default();
    for line in text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
    {
        let f: Vec<&str> = line.split(' ').collect();
        assert_eq!(f.len(), 5, "{line}");
        let signer: [u8; 32] = hex::decode(f[3]).unwrap().try_into().unwrap();
        let c = cases
            .entry(f[0].to_string())
            .or_insert_with(|| (f[1].to_string(), vec![]));
        assert_eq!(c.0, f[1], "one expectation per case");
        let n = c.1.len();
        c.1.push(LogItem {
            tx: n,
            slot: f[2].parse().unwrap(),
            signers: Signers::Known(vec![signer]),
            body: hex::decode(f[4]).unwrap(),
        });
    }
    assert!(cases.len() >= 20, "{} cases", cases.len());
    let mut counts = std::collections::BTreeMap::<String, usize>::new();
    for (case, (want, log)) in &cases {
        let j = judge(log);
        let got = match j.verdict {
            Verdict::Pass => "PASS".to_string(),
            _ => format!(
                "{}:{}",
                j.verdict.name(),
                j.findings
                    .iter()
                    .map(|f| f.why.code())
                    .collect::<Vec<_>>()
                    .join("+")
            ),
        };
        assert_eq!(&got, want, "case {case}: {:?}", j.findings);
        *counts
            .entry(want.split(':').next().unwrap().to_string())
            .or_default() += 1;
    }
    assert!(counts["PASS"] >= 16 && counts["FAIL"] >= 4, "{counts:?}");
}

// ---------------------------------------------------------------- archive adapter

const BUDGET: TxBudget = TxBudget {
    cu_limit: 200_000,
    cu_price: 0,
    loaded_limit: 1 << 20,
    heap: None,
};

fn program_line(body: &[u8]) -> String {
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD;
    format!("Program data: {} {}", b64.encode(b"PS2"), b64.encode(body))
}

/// A successful transaction signed by `signers` (the first pays) with the
/// given logs.
fn tx(
    inp: &verify_core::Input,
    seq: u64,
    signers: &[&Keypair],
    logs: Vec<String>,
    err: Option<&str>,
) -> TxRecord {
    tx_with(inp, seq, signers, &[], logs, err)
}

/// [`tx`] with accounts that are named but do not sign.
fn tx_with(
    inp: &verify_core::Input,
    seq: u64,
    signers: &[&Keypair],
    unsigned: &[fclient::Address],
    logs: Vec<String>,
    err: Option<&str>,
) -> TxRecord {
    let ix = Instruction {
        program_id: inp.cfg.program,
        accounts: signers
            .iter()
            .map(|k| AccountMeta::new_readonly(k.pubkey(), true))
            .chain(unsigned.iter().map(|a| AccountMeta::new(*a, false)))
            .collect(),
        data: vec![0xEF],
    };
    let t = fclient::tx::build(&[ix], &BUDGET, signers, &Hash::new_from_array([3; 32])).unwrap();
    TxRecord {
        seq,
        slot: 100 + seq,
        signature: fclient::tx::signature(&t),
        block_time: 0,
        tx: fclient::tx::wire(&t),
        logs,
        err: err.map(str::to_string),
        code: None,
        units: 1,
        fee: 5_000,
        post: vec![],
        loaded: Default::default(),
    }
}

#[test]
fn the_archive_adapter_reads_records_signers_and_frames() {
    let mut inp = common::land();
    let prog = inp.cfg.program.to_string();
    let other = fclient::Address::new_from_array([0x77; 32]).to_string();
    let author = Keypair::new_from_array([0x11; 32]);
    let payer = Keypair::new_from_array([0x22; 32]);
    let a = author.pubkey().to_bytes();
    let top = |bodies: &[Vec<u8>]| {
        let mut l = vec![format!("Program {prog} invoke [1]")];
        l.extend(bodies.iter().map(|b| program_line(b)));
        l.push(format!("Program {prog} success"));
        l
    };
    let p1 = publish(a, "tidy-cart", ver(1, 0, 0), 1);
    let s2 = status(a, "tidy-cart", Status::Suspended, 2);
    let p3 = publish(a, "tidy-cart", ver(1, 1, 0), 3);
    inp.txs = vec![
        tx(
            &inp,
            1,
            &[&payer, &author],
            top(std::slice::from_ref(&p1)),
            None,
        ),
        // A failed transaction's records are rolled back: skipped (were it
        // read, its sequence 2 would make the next record a replay).
        tx(
            &inp,
            2,
            &[&author],
            top(std::slice::from_ref(&s2)),
            Some("InstructionError"),
        ),
        tx(&inp, 3, &[&author], top(&[s2.clone(), p3.clone()]), None),
        // Another program's lines in the same transaction are not ours
        // (here it runs by CPI: a top-level call of the program always logs
        // its invocation, or its logs are missing; verify-pr366b).
        tx(
            &inp,
            4,
            &[&payer],
            vec![
                format!("Program {prog} invoke [1]"),
                format!("Program {other} invoke [2]"),
                program_line(&status(a, "tidy-cart", Status::Listed, 9)),
                format!("Program {other} success"),
                format!("Program {prog} success"),
            ],
            None,
        ),
    ];
    let (items, pre) = items_from_input(&inp);
    assert!(pre.is_empty());
    assert_eq!(items.len(), 3);
    assert_eq!(
        items[0].signers,
        Signers::Known(vec![payer.pubkey().to_bytes(), a])
    );
    assert_eq!(items[1].tx, 2);
    assert_eq!(items[2].body, p3);
    let j = judge_input(&inp);
    assert_eq!(j.verdict, Verdict::Pass, "{:?}", j.findings);

    // The author's signature missing (the author's address is named in the
    // transaction, but not as a signer): C1 FAIL.
    let mut bad = inp.clone();
    bad.txs[2] = tx_with(
        &bad,
        3,
        &[&payer],
        &[author.pubkey()],
        top(&[s2.clone(), p3.clone()]),
        None,
    );
    let j = judge_input(&bad);
    assert_eq!(j.verdict, Verdict::Fail);
    assert_eq!(j.findings.iter().filter(|f| f.rule == Rule::C1).count(), 2);

    // A record printed by an inner frame (the program called by another):
    // C1 UNVERIFIABLE.
    let mut inner = inp.clone();
    inner.txs[2].logs = vec![
        format!("Program {other} invoke [1]"),
        format!("Program {prog} invoke [2]"),
        program_line(&s2),
        program_line(&p3),
        format!("Program {prog} success"),
        format!("Program {other} success"),
    ];
    let j = judge_input(&inner);
    assert_eq!(j.verdict, Verdict::Unverifiable, "{:?}", j.findings);
    assert_eq!(
        j.findings
            .iter()
            .filter(|f| f.why == Why::InnerFrame)
            .count(),
        2
    );

    // An unreadable message: C1 UNVERIFIABLE, C2/C3 still judged.
    let mut garbled = inp.clone();
    garbled.txs[2].tx = vec![1, 2, 3];
    let j = judge_input(&garbled);
    assert_eq!(j.verdict, Verdict::Unverifiable);
    assert!(j.findings.iter().all(|f| f.why == Why::TxUnreadable));
    garbled.txs[2].logs = top(&[s2.clone(), p1.clone()]); // 1.0.0 again
    assert_eq!(judge_input(&garbled).verdict, Verdict::Fail);

    // Logs whose payload cannot be read: UNVERIFIABLE, and a gap after it
    // is explained (not FAIL).
    let mut unread = inp.clone();
    unread.txs[2].logs = vec![
        format!("Program {prog} invoke [1]"),
        "Program data: !!! ???".into(),
        format!("Program {prog} success"),
    ];
    unread.txs.push(tx(
        &unread,
        5,
        &[&author],
        top(&[publish(a, "tidy-cart", ver(2, 0, 0), 4)]),
        None,
    ));
    let j = judge_input(&unread);
    assert_eq!(j.verdict, Verdict::Unverifiable, "{:?}", j.findings);
    assert!(j.has(Rule::Read, Why::LogsUnreadable, Verdict::Unverifiable));
    assert!(j.has(Rule::C3, Why::SeqGap, Verdict::Unverifiable));

    // A future body version of a creation kind is judged (UNVERIFIABLE).
    let mut future = inp.clone();
    let mut b = p3.clone();
    b[0] = 2;
    future.txs[2].logs = top(&[s2.clone(), b]);
    assert_eq!(judge_input(&future).verdict, Verdict::Unverifiable);

    // The recorded fixtures carry no creation record: nothing to judge.
    for f in [common::land(), common::march()] {
        let j = judge_input(&f);
        assert_eq!(
            (j.verdict, j.records, j.findings.len()),
            (Verdict::Pass, 0, 0)
        );
    }
}

/// verify-pr366: a log the runtime cut (`Log truncated`) may hide records
/// printed after the cut. It is UNVERIFIABLE, never PASS, and a forward gap
/// after it is UNVERIFIABLE, not FAIL (V8 treats a cut log as missing too).
#[test]
fn a_truncated_log_is_unverifiable_never_pass() {
    let mut inp = common::land();
    let prog = inp.cfg.program.to_string();
    let author = Keypair::new_from_array([0x11; 32]);
    let a = author.pubkey().to_bytes();
    let cut = vec![
        format!("Program {prog} invoke [1]"),
        program_line(&publish(a, "tidy-cart", ver(1, 0, 0), 1)),
        "Log truncated".to_string(),
    ];
    inp.txs = vec![tx(&inp, 1, &[&author], cut.clone(), None)];
    let j = judge_input(&inp);
    assert_eq!(j.verdict, Verdict::Unverifiable);
    assert_eq!(j.records, 1);
    assert!(j.has(Rule::Read, Why::LogsTruncated, Verdict::Unverifiable));
    // The lost record was sequence 2: the next one (3) is a gap it explains.
    let next = vec![
        format!("Program {prog} invoke [1]"),
        program_line(&status(a, "tidy-cart", Status::Listed, 3)),
        format!("Program {prog} success"),
    ];
    inp.txs = vec![
        tx(&inp, 1, &[&author], cut.clone(), None),
        tx(&inp, 2, &[&author], next, None),
    ];
    let j = judge_input(&inp);
    assert_eq!(j.verdict, Verdict::Unverifiable, "{:?}", j.findings);
    assert!(j.has(Rule::C3, Why::SeqGap, Verdict::Unverifiable));
    // A cut log hides nothing that could explain a C1 break.
    let payer = Keypair::new_from_array([0x22; 32]);
    let unsigned = vec![
        format!("Program {prog} invoke [1]"),
        program_line(&status(a, "tidy-cart", Status::Listed, 2)),
        format!("Program {prog} success"),
    ];
    inp.txs = vec![
        tx(&inp, 1, &[&author], cut, None),
        tx(&inp, 2, &[&payer], unsigned, None),
    ];
    assert_eq!(judge_input(&inp).verdict, Verdict::Fail);
}

/// verify-pr366b: a transaction that calls the program but whose logs show
/// no invocation of it (`logMessages` null in the archive: V0's
/// `MISSING_LOGS`) may hide records: UNVERIFIABLE, never PASS, and a
/// forward gap after it is UNVERIFIABLE, not FAIL. A break it cannot
/// explain still FAILs.
#[test]
fn missing_logs_are_unverifiable_never_pass() {
    let mut inp = common::land();
    let prog = inp.cfg.program.to_string();
    let author = Keypair::new_from_array([0x11; 32]);
    let a = author.pubkey().to_bytes();
    let ok = |b: Vec<u8>| {
        vec![
            format!("Program {prog} invoke [1]"),
            program_line(&b),
            format!("Program {prog} success"),
        ]
    };
    let first = ok(publish(a, "tidy-cart", ver(1, 0, 0), 1));
    let other = fclient::Address::new_from_array([0x77; 32]).to_string();
    for (what, lost) in [
        ("no logs at all", vec![]),
        (
            "only another program's lines",
            vec![
                format!("Program {other} invoke [1]"),
                format!("Program {other} success"),
            ],
        ),
    ] {
        inp.txs = vec![
            tx(&inp, 1, &[&author], first.clone(), None),
            tx(&inp, 2, &[&author], lost.clone(), None),
        ];
        let j = judge_input(&inp);
        assert_eq!(j.verdict, Verdict::Unverifiable, "{what}: {:?}", j.findings);
        assert!(j.has(Rule::Read, Why::LogsMissing, Verdict::Unverifiable));
        inp.txs.push(tx(
            &inp,
            3,
            &[&author],
            ok(status(a, "tidy-cart", Status::Listed, 3)),
            None,
        ));
        let j = judge_input(&inp);
        assert_eq!(j.verdict, Verdict::Unverifiable, "{what}: {:?}", j.findings);
        assert!(j.has(Rule::C3, Why::SeqGap, Verdict::Unverifiable));
        inp.txs[2] = tx(
            &inp,
            3,
            &[&author],
            ok(status(a, "tidy-cart", Status::Listed, 1)),
            None,
        );
        assert_eq!(judge_input(&inp).verdict, Verdict::Fail, "{what}");
    }
    // A failed transaction with no logs is rolled back: nothing is missing.
    inp.txs = vec![
        tx(&inp, 1, &[&author], first, None),
        tx(&inp, 2, &[&author], vec![], Some("InstructionError")),
    ];
    assert_eq!(judge_input(&inp).verdict, Verdict::Pass);
}
