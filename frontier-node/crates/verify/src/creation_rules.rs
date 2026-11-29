//! **Test-only, opt-in** (`creation-rules`, off by default; ⑥ chain link
//! slice 4, `docs/design/creation/item6-chainlink-plan.md` §3 "verifier",
//! §5.4): the native rules of the planned ⑥ publication records, judged
//! from the **record log alone** — the PS2 bodies 120 `CREATION_PUBLISHED`
//! and 121 `CREATION_STATUS` pinned in slice 3 (`frontier_abi::creation::log`)
//! and the signers of the transactions that printed them.
//!
//! | rule | what | judged from |
//! |---|---|---|
//! | **C1** | the signer is the author | a 120's `author` (or, for a 121, the author of the entry its key names: the key is `entry_key(author, name)[0..15]`, so the first 120 of the entry fixes it) is one of the transaction's signers |
//! | **C2** | versions are written once and strictly increase | per entry, a 120 never repeats a version and is newer than every version before it |
//! | **C3** | the status sequence is +1 per change | per entry, the first record has `status_seq` 1 and each later 120/121 has the previous one + 1; a 121 needs an entry |
//!
//! Verdicts ([`judge`]): **PASS** only when every record was read and no
//! rule is broken; **FAIL** when a rule is broken in a way no record this
//! verifier could not read can explain; otherwise **UNVERIFIABLE**. Every
//! record it cannot read — a body of kind 120/121 with an unknown body
//! version, a wrong size, a key that does not match the author and name,
//! any other decoding refusal of the slice-3 codec — is UNVERIFIABLE,
//! never PASS.
//!
//! **Which breaks an unreadable record can explain** (Q-6S4-2): a record
//! the verifier could not read may have been a publish or a status change
//! of any entry. It can explain a **forward** sequence gap, a first record
//! whose sequence is above 1 and a status change of an entry not yet seen
//! (each is UNVERIFIABLE after the first unreadable record, FAIL before
//! it). It can never explain a C1 break (the key binds the author), a
//! version written twice, a version not newer than one already seen
//! (hidden records only raise the newest) or a sequence that does not move
//! forward: those stay FAIL.
//!
//! **What a PASS does not say.** It is not a season verdict and not a check
//! of [`crate::verify`]; no `report.json` carries it. It does not see the
//! accounts (a version account's bytes, the entry's newest hash), the
//! manifest JSON, its hash, bells or slots; it does not know whether the
//! log is complete (an archive that starts after the world's first
//! creation record judges its first records as first records: give it the
//! whole history, as VG takes the history from genesis). The records are
//! not allocated in `frontier_abi::feature_registry` yet and no program
//! prints them (slice 5, world-4 upgrade): the archive adapter
//! [`items_from_input`] is ready for that program and tested on built
//! transactions.
//!
//! **Signers** (Q-6S4-1): the transaction's signers are the first
//! `num_required_signatures` keys of its message (legacy, v0 and v1). A
//! record printed by an inner frame (the program called by another program,
//! `invoke [2]` or deeper) may have been signed for by a calling program
//! (`invoke_signed`): its signer set is unknown, so its C1 is UNVERIFIABLE
//! (C2 and C3 are still judged). A failed transaction's records are not
//! records (the runtime rolls the transaction back) and are skipped.

use std::collections::{BTreeMap, BTreeSet};

use frontier_abi::creation::log::{self as clog, LogError, LogRecord, KEY_LEN};
use frontier_abi::creation::Semver;
use solana_address::Address;

use crate::input::Input;
use crate::Verdict;

/// One creation record in log order, with what the verifier knows of who
/// signed it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LogItem {
    /// Index of the transaction in the archive (or of the item in a test log).
    pub tx: usize,
    pub slot: u64,
    pub signers: Signers,
    /// The whole PS2 body (with its tail).
    pub body: Vec<u8>,
}

/// Who signed the transaction that printed a record.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Signers {
    /// The transaction's signers (the first `num_required_signatures` keys).
    Known(Vec<[u8; 32]>),
    /// Printed by an inner frame: a calling program may have signed for the
    /// author (`invoke_signed`), so C1 is UNVERIFIABLE.
    Inner,
    /// The transaction's message cannot be decoded: C1 is UNVERIFIABLE.
    TxUnreadable,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Rule {
    /// The record (or the transaction carrying it) could not be read.
    Read,
    C1,
    C2,
    C3,
}

impl Rule {
    pub fn name(self) -> &'static str {
        match self {
            Rule::Read => "CR",
            Rule::C1 => "C1",
            Rule::C2 => "C2",
            Rule::C3 => "C3",
        }
    }
}

/// Why a finding was made (stable names, used by the tests and the report).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Why {
    /// The slice-3 codec refused the body (unknown version, size, key, …).
    Unreadable(LogError),
    /// The transaction carrying the record could not be decoded, so its
    /// signers are unknown (C1 is UNVERIFIABLE).
    TxUnreadable,
    /// The transaction's logs could not be read by the shared PS2 reader.
    LogsUnreadable,
    /// The runtime cut the transaction's logs (`Log truncated`): records
    /// printed after the cut are not in the archive.
    LogsTruncated,
    /// The transaction calls the program (or names it and has no logs at
    /// all), yet its logs show no invocation of it: its records are not in
    /// the archive (V0's `MISSING_LOGS`, e.g. `logMessages` null).
    LogsMissing,
    /// The record was printed by an inner frame; its signer set is unknown.
    InnerFrame,
    /// C1: the author is not among the transaction's signers.
    NotSignedByAuthor,
    /// C2: this entry already has this version.
    VersionWrittenTwice,
    /// C2: the version is not newer than the entry's newest.
    VersionNotNewer,
    /// C3: an entry's first record has a sequence other than 1.
    FirstSeqNotOne,
    /// C3: the sequence skips forward.
    SeqGap,
    /// C3: the sequence does not move forward (a replay or a reorder).
    SeqNotForward,
    /// C3: a status change of an entry with no publish before it.
    StatusWithoutEntry,
}

impl Why {
    pub fn code(self) -> String {
        match self {
            Why::Unreadable(e) => format!("Unreadable{e:?}"),
            other => format!("{other:?}"),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Finding {
    pub rule: Rule,
    /// `Fail` or `Unverifiable` (never `Pass`).
    pub verdict: Verdict,
    pub why: Why,
    /// Index into the judged items (`None`: about a transaction, not an item).
    pub item: Option<usize>,
    pub tx: usize,
    pub slot: u64,
    /// The entry key (15 bytes) when known.
    pub entry: Option<[u8; KEY_LEN]>,
    pub what: String,
}

/// What the judge saw of one entry.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EntryView {
    pub author: [u8; 32],
    pub name: String,
    pub status_seq: u32,
    pub versions: Vec<Semver>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Judgement {
    pub verdict: Verdict,
    pub findings: Vec<Finding>,
    pub records: usize,
    pub entries: BTreeMap<[u8; KEY_LEN], EntryView>,
}

impl Judgement {
    pub fn has(&self, rule: Rule, why: Why, verdict: Verdict) -> bool {
        self.findings
            .iter()
            .any(|f| f.rule == rule && f.why == why && f.verdict == verdict)
    }
}

#[derive(Default)]
struct EntryState {
    author: [u8; 32],
    name: String,
    last_seq: u32,
    newest: Option<Semver>,
    versions: BTreeSet<Semver>,
    order: Vec<Semver>,
}

/// The verdict of a list of findings: FAIL if any, else UNVERIFIABLE if any,
/// else PASS.
pub fn verdict_of(findings: &[Finding]) -> Verdict {
    if findings.iter().any(|f| f.verdict == Verdict::Fail) {
        Verdict::Fail
    } else if findings.iter().any(|f| f.verdict == Verdict::Unverifiable) {
        Verdict::Unverifiable
    } else {
        Verdict::Pass
    }
}

/// Judges C1–C3 over the creation records in log order. `pre` are findings
/// from reading the archive (e.g. [`items_from_input`]'s, each an archive
/// part that may hide records); an UNVERIFIABLE one among them counts as an
/// unreadable record from the start.
pub fn judge_with(items: &[LogItem], pre: Vec<Finding>) -> Judgement {
    let mut findings = pre;
    // Some record before this point could not be read (any entry).
    let mut hidden = findings.iter().any(|f| f.verdict == Verdict::Unverifiable);
    let mut entries: BTreeMap<[u8; KEY_LEN], EntryState> = BTreeMap::new();
    let mut records = 0usize;
    for (i, it) in items.iter().enumerate() {
        let mut push = |rule, verdict, why, entry: Option<[u8; KEY_LEN]>, what: String| {
            findings.push(Finding {
                rule,
                verdict,
                why,
                item: Some(i),
                tx: it.tx,
                slot: it.slot,
                entry,
                what,
            })
        };
        // A gap-like break is FAIL only when no unreadable record came before.
        let explainable = if hidden {
            Verdict::Unverifiable
        } else {
            Verdict::Fail
        };
        let rec = match clog::decode(&it.body) {
            Ok(r) => r,
            Err(e) => {
                push(
                    Rule::Read,
                    Verdict::Unverifiable,
                    Why::Unreadable(e),
                    key_of(&it.body),
                    format!("a creation record the slice-3 codec refuses ({e:?})"),
                );
                hidden = true;
                continue;
            }
        };
        records += 1;
        let (key, author, seq) = match &rec {
            LogRecord::Published(p) => (p.entry(), Some(p.author), p.status_seq),
            LogRecord::Status(s) => (
                s.entry,
                entries.get(&s.entry).map(|e| e.author),
                s.status_seq,
            ),
        };
        // C1.
        match (author, &it.signers) {
            (Some(a), Signers::Known(signers)) if !signers.contains(&a) => push(
                Rule::C1,
                Verdict::Fail,
                Why::NotSignedByAuthor,
                Some(key),
                format!("the author {} did not sign", hex::encode(a)),
            ),
            (Some(_), Signers::Inner) => push(
                Rule::C1,
                Verdict::Unverifiable,
                Why::InnerFrame,
                Some(key),
                "printed by an inner frame: who signed is unknown".into(),
            ),
            (Some(_), Signers::TxUnreadable) => push(
                Rule::C1,
                Verdict::Unverifiable,
                Why::TxUnreadable,
                Some(key),
                "the transaction cannot be decoded: who signed is unknown".into(),
            ),
            _ => {}
        }
        // C3 (and C2 for a publish).
        match entries.get_mut(&key) {
            None => {
                if let LogRecord::Status(_) = rec {
                    push(
                        Rule::C3,
                        explainable,
                        Why::StatusWithoutEntry,
                        Some(key),
                        "a status change of an entry with no publish before it".into(),
                    );
                    continue;
                }
                if seq != 1 {
                    push(
                        Rule::C3,
                        explainable,
                        Why::FirstSeqNotOne,
                        Some(key),
                        format!("the entry's first record has sequence {seq}, not 1"),
                    );
                }
                let LogRecord::Published(p) = rec else {
                    unreachable!()
                };
                let mut e = EntryState {
                    author: p.author,
                    name: p.name.as_str().to_string(),
                    last_seq: seq,
                    newest: Some(p.version),
                    ..EntryState::default()
                };
                e.versions.insert(p.version);
                e.order.push(p.version);
                entries.insert(key, e);
            }
            Some(e) => {
                let next = e.last_seq.checked_add(1);
                if Some(seq) != next {
                    if seq > e.last_seq {
                        push(
                            Rule::C3,
                            explainable,
                            Why::SeqGap,
                            Some(key),
                            format!("sequence {seq} after {}", e.last_seq),
                        );
                    } else {
                        push(
                            Rule::C3,
                            Verdict::Fail,
                            Why::SeqNotForward,
                            Some(key),
                            format!("sequence {seq} after {}", e.last_seq),
                        );
                    }
                }
                e.last_seq = e.last_seq.max(seq);
                if let LogRecord::Published(p) = rec {
                    let v = p.version;
                    if e.versions.contains(&v) {
                        push(
                            Rule::C2,
                            Verdict::Fail,
                            Why::VersionWrittenTwice,
                            Some(key),
                            format!("version {} written again", show(v)),
                        );
                    } else if e.newest.is_some_and(|n| v <= n) {
                        push(
                            Rule::C2,
                            Verdict::Fail,
                            Why::VersionNotNewer,
                            Some(key),
                            format!(
                                "version {} is not newer than {}",
                                show(v),
                                show(e.newest.unwrap())
                            ),
                        );
                    }
                    e.versions.insert(v);
                    e.order.push(v);
                    e.newest = Some(e.newest.map_or(v, |n| n.max(v)));
                }
            }
        }
    }
    let entries = entries
        .into_iter()
        .map(|(k, e)| {
            (
                k,
                EntryView {
                    author: e.author,
                    name: e.name,
                    status_seq: e.last_seq,
                    versions: e.order,
                },
            )
        })
        .collect();
    Judgement {
        verdict: verdict_of(&findings),
        findings,
        records,
        entries,
    }
}

/// [`judge_with`] without archive findings.
pub fn judge(items: &[LogItem]) -> Judgement {
    judge_with(items, vec![])
}

fn show(v: Semver) -> String {
    format!("{}.{}.{}", v.major, v.minor, v.patch)
}

/// The entry key of a body the codec refused, when its head and key bytes
/// are there (for the finding only; never trusted).
fn key_of(body: &[u8]) -> Option<[u8; KEY_LEN]> {
    body.get(clog::published::KEY..clog::published::KEY + KEY_LEN)
        .and_then(|k| k.try_into().ok())
}

/// Whether a PS2 body is of a creation kind (120 / 121), whatever its body
/// version: every such body is judged (an unknown version is UNVERIFIABLE).
pub fn is_creation(body: &[u8]) -> bool {
    body.len() >= 2 && (body[1] == clog::KIND_PUBLISHED || body[1] == clog::KIND_STATUS)
}

/// The program's PS2 bodies with the depth of the frame that printed each
/// (1 = top level), by the same frame walk as
/// `fclient::log::bodies_from_logs` (only lines while `program` is the
/// innermost frame count; wide `PSW1` lines are left to their own checks).
/// `None` when a payload of the program cannot be read.
pub fn bodies_with_depth(logs: &[String], program: &Address) -> Option<Vec<(usize, Vec<u8>)>> {
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD;
    let id = program.to_string();
    let mut stack: Vec<&str> = vec![];
    let mut out = vec![];
    for l in logs {
        if let Some(rest) = l.strip_prefix("Program data: ") {
            if stack.last() == Some(&id.as_str()) {
                let mut parts = rest.split(' ');
                let (Some(a), Some(b)) = (parts.next(), parts.next()) else {
                    continue;
                };
                let tag = b64.decode(a).ok()?;
                if tag.as_slice() == fclient::log::PS2 {
                    out.push((stack.len(), b64.decode(b).ok()?));
                }
            }
            continue;
        }
        let Some(rest) = l.strip_prefix("Program ") else {
            continue;
        };
        let Some((who, tail)) = rest.split_once(' ') else {
            continue;
        };
        if tail.starts_with("invoke [") {
            stack.push(who);
        } else if (tail == "success" || tail.starts_with("failed")) && stack.last() == Some(&who) {
            stack.pop();
        }
    }
    Some(out)
}

/// The creation records of an archive in feed order, with their signers,
/// and the findings of reading it (each UNVERIFIABLE). A failed transaction
/// is skipped. A transaction whose logs the frame walk cannot read, or
/// whose logs the runtime cut (`Log truncated`), is UNVERIFIABLE and counts
/// as an unreadable record (it may hold creation records). The records of a transaction whose message cannot be decoded
/// are judged with [`Signers::TxUnreadable`] (C1 UNVERIFIABLE, C2/C3 judged).
pub fn items_from_input(inp: &Input) -> (Vec<LogItem>, Vec<Finding>) {
    let program = inp.cfg.program;
    let mut items = vec![];
    let mut findings = vec![];
    for (t, rec) in inp.txs.iter().enumerate() {
        if rec.err.is_some() {
            continue;
        }
        let tx_finding = |why: Why, what: &str| Finding {
            rule: Rule::Read,
            verdict: Verdict::Unverifiable,
            why,
            item: None,
            tx: t,
            slot: rec.slot,
            entry: None,
            what: what.into(),
        };
        let Some(bodies) = bodies_with_depth(&rec.logs, &program) else {
            findings.push(tx_finding(
                Why::LogsUnreadable,
                "a program payload in the logs cannot be read",
            ));
            continue;
        };
        // A cut log may hide creation records (as V8 treats a cut log as
        // missing, `genesis.rs`): UNVERIFIABLE, never a silent PASS; the
        // records before the cut are still judged.
        let msg = crate::vmsg::Msg::of(rec);
        if rec.logs.iter().any(|l| l.contains("Log truncated")) {
            findings.push(tx_finding(
                Why::LogsTruncated,
                "the runtime cut the logs: records after the cut are not in the archive",
            ));
        } else if logs_missing(rec, msg.as_ref().ok(), &program) {
            // As V0 (`MISSING_LOGS`): a call with no invocation in its
            // logs, or a mention with no logs at all, may hide records.
            findings.push(tx_finding(
                Why::LogsMissing,
                "it calls the program and its logs show no invocation of it: its records are not in the archive",
            ));
        }
        let bodies: Vec<_> = bodies.into_iter().filter(|(_, b)| is_creation(b)).collect();
        if bodies.is_empty() {
            continue;
        }
        let signers = match msg {
            Ok(m) => Signers::Known(
                m.keys
                    .iter()
                    .take(m.signers())
                    .map(|k| k.to_bytes())
                    .collect(),
            ),
            Err(_) => Signers::TxUnreadable,
        };
        for (depth, body) in bodies {
            items.push(LogItem {
                tx: t,
                slot: rec.slot,
                signers: if depth == 1 {
                    signers.clone()
                } else {
                    Signers::Inner
                },
                body,
            });
        }
    }
    (items, findings)
}

/// Whether a successful transaction's logs are missing for the program, as
/// V0 judges it (`checks::v0_evidence`): a top-level call of the program
/// whose logs show no invocation of it, or a transaction that names the
/// program (or cannot be decoded) with no logs at all.
fn logs_missing(
    rec: &fclient::ports::TxRecord,
    msg: Option<&crate::vmsg::Msg>,
    program: &Address,
) -> bool {
    let id = program.to_string();
    let invoked = rec.logs.iter().any(|l| {
        l.strip_prefix("Program ")
            .and_then(|r| r.split_once(' '))
            .is_some_and(|(who, tail)| who == id && tail.starts_with("invoke ["))
    });
    let Some(m) = msg else {
        return rec.logs.is_empty();
    };
    let calls = m
        .view
        .instructions
        .iter()
        .any(|ix| m.view.account_keys.get(ix.program_id_index as usize) == Some(program));
    (calls && !invoked) || (rec.logs.is_empty() && m.keys.contains(program))
}

/// [`items_from_input`] then [`judge_with`].
pub fn judge_input(inp: &Input) -> Judgement {
    let (items, pre) = items_from_input(inp);
    judge_with(&items, pre)
}
