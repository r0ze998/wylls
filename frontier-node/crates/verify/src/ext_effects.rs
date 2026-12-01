//! ⑪(b) slice 3, the native check "VE" (its own feature `ext-effects`, off
//! by default; plan `docs/design/extensions/item11b-plan.md` §3/§6.3).
//!
//! A judge of declarative-extension histories that does not need the
//! program's `.so` (VX/VG re-run the pinned binary; VE re-runs the rules
//! kernel's interpreter itself): `frontier::effects::replay` over the
//! archived registration bytes, the instances' archived states (with their
//! step-chain `head`) and every step's Holding and escrow deltas, plus the
//! registry and grant rules of ext-kernel's verifier (contract §3, §6).
//!
//! Three verdicts, never PASS on anything it does not know:
//!
//! * **UNVERIFIABLE**: no registration, an effect set other than 1, body
//!   bytes absent, a body naming an op outside the kernel's slice (unknown,
//!   or Burn/Emit), no core version, no registry history, no grant record,
//!   a segment without its final state, an evidence file it cannot read, a
//!   registry history the registry cannot write (out of time order, or a
//!   status after a revocation) and grant updates out of step order.
//! * **FAIL**: body bytes that do not hash to the id or are no valid body,
//!   a seq that does not follow, a step the rules refuse, a step whose
//!   deltas or post state are not what the rules produce, a final state
//!   (head included) that is not the replay's, an instance that changed
//!   between two segments with no step, a forged fresh start, a step time
//!   that goes back, a call outside an active registration window, under
//!   another core version, without a grant or against it, and a grant
//!   final state that is not the replay of its start, updates and calls.
//! * **PASS**: everything else (every step judged, every final state
//!   given and equal).
//!
//! Hash format (owner Q-11B2-1 = A, 2026-11-30 09:04): a step's
//! `post_state` is `Instance::content_hash` (no head); the head is the
//! step's own hash, and `Instance::state_hash` (the account's hash) covers
//! it. VE compares whole instances, so the head is always checked.
//!
//! Not a check of [`crate::verify`], no season verdict, no CLI: nothing on
//! chain writes these records yet (slice 5). The Holding *between*
//! segments is the core verifier's (V7), not VE's: each segment starts from
//! its own archived Holding.
//!
//! **Slice 3b** (plan §3.3, Q-11B3-9) adds what ext-kernel's verifier
//! (`workstreams/11-extensions/ext-kernel/src/verify.rs`) judges from the
//! call and receipt records, keyed by the same chain:
//!
//! * every step's **call record** (what the signer signed and the receipt
//!   fields the step does not carry): a receipt version VE does not know,
//!   or a receipt effect set other than 1, is UNVERIFIABLE; a call that is
//!   not the step (citizen, Holding, entry, args, seq, time), a burn, or
//!   events other than the exit's reason are FAIL; no call records is
//!   UNVERIFIABLE;
//! * the **signer**: the owner's wallet, or the session key before its
//!   expiry, by the key record in force at the step's time (`NotSigned`);
//!   no key record covering the time is UNVERIFIABLE, and so is a key
//!   history out of time order;
//! * the **Holding's owner** (the Holding account's `OWNER_CITIZEN`) is the
//!   chain's owner (`NotOwner`); not archived: UNVERIFIABLE;
//! * the **instance cap**: the instances created before the archive plus
//!   the chains it starts fresh stay within the body's `max_instances`
//!   (`InstanceCap`); the count not archived (or below the instances the
//!   archive shows already existing): UNVERIFIABLE;
//! * the **core-defined exit** (`Withdraw`, entry [`WITHDRAW`]): only when
//!   the exit is open (ext-kernel `exit_reason`: stopped, grant ended, or
//!   the core moved; `ExitNotOpen`), the whole escrow back to the Holding,
//!   the instance closed, the reason as the event; a step after it, or on
//!   an instance archived closed, is FAIL (`InstanceClosed`);
//! * **window-by-window chaining** ([`judge_windows`], ext-kernel
//!   `verify_windows`): each window must start where the one before ended
//!   (instance with its head and closed flag, grant, created count;
//!   `WindowGap`), an instance that restarts at seq 0 is FAIL, one that
//!   reappears after a window without it is UNVERIFIABLE, and archives that
//!   disagree about a registration or a key history are UNVERIFIABLE.

use std::collections::{BTreeMap, BTreeSet};

use permutation_rules::frontier::effects::{self as k, BodyId, EffectError, Instance, Step};
use permutation_rules::frontier::holding::{
    Accrual, Effect, Holding, QueueItem, Resource, QUEUE_SLOTS, RESOURCES,
};
use serde_json::Value;

/// The vocabulary VE knows: ext-kernel's effect set 1, of which the kernel
/// runs Require/Set/Add/Lock/Release (Burn and Emit decode as `NotInSlice`
/// and are UNVERIFIABLE).
pub const EFFECT_SET: u8 = 1;

/// The core-defined exit's entry id (ext-kernel `receipt::WITHDRAW`; no
/// body may name it).
pub const WITHDRAW: u8 = 0xFF;

/// The receipt version VE knows (ext-kernel `RECEIPT_VERSION`).
pub const RECEIPT_VERSION: u8 = 1;

/// Why the exit is open (ext-kernel `exec::ExitReason`): the exit step's
/// one event.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum ExitReason {
    Stopped = 1,
    GrantEnded = 2,
    CoreChanged = 3,
}

pub type Key = [u8; 32];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    Active,
    Paused,
    Revoked,
}

/// What a manifest pins and what the world runs (ext-kernel `CoreVersion`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CorePin {
    pub program_version: u16,
    pub ruleset_hash: [u8; 32],
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Registration {
    /// The kernel body id (`effects::id_of` of the body bytes).
    pub id: BodyId,
    pub effect_set: u8,
    pub core: Option<CorePin>,
    /// The body bytes (WXM1 after its header); `None`: not archived.
    pub body: Option<Vec<u8>>,
    /// `(from_ts, status)` in time order; `None`: not archived.
    pub history: Option<Vec<(i64, Status)>>,
    /// Instances of this body created before the archive (ext-kernel
    /// `Host::created`, never lowered); `None`: not archived.
    pub created_before: Option<u32>,
}

/// A citizen's signing keys (ext-kernel `CitizenKeys`): the wallet, or the
/// session key before its expiry (a zero session is none).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Keys {
    pub wallet: Key,
    pub session: Key,
    pub session_expiry: i64,
}

impl Keys {
    /// ext-kernel `Host::signer_ok`.
    pub fn signs(&self, signer: &Key, now_ts: i64) -> bool {
        *signer == self.wallet
            || (self.session != [0; 32] && *signer == self.session && now_ts < self.session_expiry)
    }
}

/// One owner's key records: `(from_ts, keys)` in time order (a session is
/// opened and rotated over time); `None`: not archived.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Citizen {
    pub owner: Key,
    pub keys: Option<Vec<(i64, Keys)>>,
}

/// One step's call record: what the signer signed (ext-kernel `Call`) and
/// the receipt fields the kernel step does not carry (`Receipt`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Call {
    pub receipt_version: u8,
    pub effect_set: u8,
    pub citizen: Key,
    pub holding: Key,
    pub signer: Key,
    pub entry: u8,
    pub args: Vec<i64>,
    pub seq: u64,
    pub now_ts: i64,
    pub burned: [i64; RESOURCES],
    pub events: Vec<u8>,
}

/// The archived Holding's account address and its `OWNER_CITIZEN`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HoldingRef {
    pub address: Key,
    pub owner: Key,
}

/// One user's grant for one body (ext-kernel `Grant`, keyed by the chain).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Grant {
    pub entries: u8,
    pub per_call: [i64; RESOURCES],
    pub budget: [i64; RESOURCES],
    pub calls_left: u32,
    pub expires_ts: i64,
    pub revoked: bool,
}

impl Grant {
    /// ext-kernel `GrantAdapter::authorize`, same order of checks.
    pub fn authorize(&self, entry: u8, now_ts: i64) -> Result<(), &'static str> {
        if self.revoked {
            return Err("GrantRevoked");
        }
        if now_ts >= self.expires_ts {
            return Err("GrantExpired");
        }
        if entry >= 8 || self.entries & (1 << entry) == 0 {
            return Err("GrantEntry");
        }
        if self.calls_left == 0 {
            return Err("GrantCalls");
        }
        Ok(())
    }

    /// ext-kernel `check_spend`: what the call's Locks took, per call and
    /// within the budget left.
    pub fn check_spend(&self, locked: &[i64; RESOURCES]) -> Result<(), &'static str> {
        if (0..RESOURCES).any(|r| locked[r] > self.per_call[r] || locked[r] > self.budget[r]) {
            return Err("GrantCap");
        }
        Ok(())
    }

    pub fn consume(&mut self, locked: &[i64; RESOURCES]) {
        for (b, s) in self.budget.iter_mut().zip(locked) {
            *b -= s;
        }
        self.calls_left -= 1;
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Grants {
    /// The grant before the first step (`None`: the user had none).
    pub before: Option<Grant>,
    /// `(i, grant)`: written by the user before the chain's step `i`
    /// (counted over all segments; `i` = the step count: after the last).
    pub updates: Vec<(usize, Grant)>,
    /// The grant after; `None`: not archived.
    pub after: Option<Grant>,
}

/// A run of steps over one archived Holding: the Holding may change between
/// segments by core actions (V7's), the instance may not.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Segment {
    pub start: (Instance, Holding),
    pub steps: Vec<Step>,
    /// The instance and Holding after the last step; `None`: not archived.
    pub end: Option<(Instance, Holding)>,
    /// The instance account's `closed` flag at the start and at the end
    /// (Q-11B2-4 = B; the end's means nothing without `end`).
    pub start_closed: bool,
    pub end_closed: bool,
    /// The Holding the steps ran on; `None`: not archived.
    pub holding: Option<HoldingRef>,
    /// One call record per step; `None`: not archived.
    pub calls: Option<Vec<Call>>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Chain {
    pub id: BodyId,
    pub owner: [u8; 32],
    pub segments: Vec<Segment>,
    /// `None`: no grant record archived.
    pub grants: Option<Grants>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Evidence {
    /// The core version the world ran; `None`: not given.
    pub core: Option<CorePin>,
    pub registrations: Vec<Registration>,
    pub chains: Vec<Chain>,
    /// The chain owners' key records.
    pub citizens: Vec<Citizen>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Verdict {
    Pass,
    Unverifiable,
    Fail,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Finding {
    pub verdict: Verdict,
    /// Index into `Evidence::chains`.
    pub chain: Option<usize>,
    /// The chain's step (over all its segments); the step count = finals.
    pub step: Option<usize>,
    pub code: &'static str,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Report {
    pub verdict: Verdict,
    pub findings: Vec<Finding>,
    pub chains: usize,
    /// Steps replayed by the kernel and found right.
    pub steps_replayed: usize,
}

impl Report {
    pub fn codes(&self) -> Vec<&'static str> {
        self.findings.iter().map(|f| f.code).collect()
    }
    pub fn has(&self, v: Verdict, code: &str) -> bool {
        self.findings
            .iter()
            .any(|f| f.verdict == v && f.code == code)
    }
}

/// `ext-kernel` `registry::status_at`: the last status from at or before
/// `ts`; `None` before the first.
pub fn status_at(history: &[(i64, Status)], ts: i64) -> Option<Status> {
    history.iter().rev().find(|(t, _)| *t <= ts).map(|x| x.1)
}

fn fail_name(c: k::FailCode) -> &'static str {
    match c {
        k::FailCode::BodyHashMismatch => "BodyHashMismatch",
        k::FailCode::SeqReplay => "SeqReplay",
        k::FailCode::RulesRefuse => "RulesRefuse",
        k::FailCode::StepMismatch => "StepMismatch",
        k::FailCode::FinalStateMismatch => "FinalStateMismatch",
    }
}

fn missing_name(m: k::Missing) -> &'static str {
    match m {
        k::Missing::NoBody => "NoBody",
        k::Missing::UnknownVocabulary => "UnknownVocabulary",
        k::Missing::NoFinalState => "NoFinalState",
    }
}

struct Cx {
    findings: Vec<Finding>,
}

impl Cx {
    fn push(
        &mut self,
        verdict: Verdict,
        chain: Option<usize>,
        step: Option<usize>,
        code: &'static str,
    ) {
        let f = Finding {
            verdict,
            chain,
            step,
            code,
        };
        // One finding per (chain, code) for the "missing" kind: the same gap
        // at every step says nothing more.
        if verdict == Verdict::Unverifiable
            && self
                .findings
                .iter()
                .any(|x| x.verdict == verdict && x.chain == chain && x.code == code)
        {
            return;
        }
        self.findings.push(f);
    }
    fn fail(&mut self, c: usize, s: Option<usize>, code: &'static str) {
        self.push(Verdict::Fail, Some(c), s, code);
    }
    fn unver(&mut self, c: Option<usize>, s: Option<usize>, code: &'static str) {
        self.push(Verdict::Unverifiable, c, s, code);
    }
}

/// The body VE can run, or why not.
enum BodyState {
    Known(k::Body, Vec<u8>),
    /// UNVERIFIABLE (already reported): the steps' rules that need no body
    /// are still judged.
    Unknown,
    /// FAIL (already reported).
    Broken,
}

fn body_state(cx: &mut Cx, ci: usize, reg: &Registration) -> BodyState {
    if reg.effect_set != EFFECT_SET {
        cx.unver(Some(ci), None, "UnknownEffectSet");
        return BodyState::Unknown;
    }
    let Some(bytes) = &reg.body else {
        cx.unver(Some(ci), None, "NoBody");
        return BodyState::Unknown;
    };
    if k::id_of(bytes) != reg.id {
        cx.fail(ci, None, "BodyHashMismatch");
        return BodyState::Broken;
    }
    match k::Body::decode(bytes) {
        Ok(b) => BodyState::Known(b, bytes.clone()),
        Err(EffectError::UnknownOp | EffectError::NotInSlice) => {
            cx.unver(Some(ci), None, "UnknownVocabulary");
            BodyState::Unknown
        }
        Err(_) => {
            // `effects::replay`'s rule: the id matches, the bytes are no
            // valid body, so the core never registered it.
            cx.fail(ci, None, "BodyInvalid");
            BodyState::Broken
        }
    }
}

/// `status_at` for key records: the last record from at or before `ts`.
pub fn keys_at(history: &[(i64, Keys)], ts: i64) -> Option<Keys> {
    history.iter().rev().find(|(t, _)| *t <= ts).map(|x| x.1)
}

/// The owner's key records, or why they cannot judge a signature.
enum KeyState<'a> {
    Known(&'a [(i64, Keys)]),
    /// UNVERIFIABLE (reported once per chain when a step needs them).
    Missing(&'static str),
}

/// ext-kernel `exec::exit_reason` on what the archive says at the exit's
/// time. `Err(())`: a part it needs is not archived (already UNVERIFIABLE).
fn exit_reason(
    status: Status,
    grant: Option<&Option<Grant>>,
    core_matches: Option<bool>,
    now_ts: i64,
) -> Result<Option<ExitReason>, ()> {
    if status != Status::Active {
        return Ok(Some(ExitReason::Stopped));
    }
    let ended = match grant.ok_or(())? {
        None => true,
        Some(g) => g.revoked || now_ts >= g.expires_ts || g.calls_left == 0,
    };
    if ended {
        return Ok(Some(ExitReason::GrantEnded));
    }
    if !core_matches.ok_or(())? {
        return Ok(Some(ExitReason::CoreChanged));
    }
    Ok(None)
}

/// ext-kernel `exec::run_withdraw` over the kernel's instance and Holding:
/// the whole escrow back, settled at `now_ts`, seq + 1, fields kept; the
/// head becomes the exit step's hash (as `run` sets it). `Err`: refused.
fn run_withdraw(
    id: &BodyId,
    now_ts: i64,
    inst: &Instance,
    holding: &Holding,
) -> Result<(Instance, Holding, Step), &'static str> {
    if inst.escrow.iter().all(|e| *e == 0) {
        return Err("NothingToWithdraw");
    }
    holding.check_consistent().map_err(|_| "BadHolding")?;
    let before = holding.stock_at(now_ts);
    let mut h = holding.clone();
    let mut st = inst.clone();
    for (r, e) in inst.escrow.iter().enumerate() {
        if *e > 0 {
            h.credit(now_ts, Resource::ALL[r], *e)
                .map_err(|_| "Overflow")?;
        }
        st.escrow[r] = 0;
    }
    h.settle(now_ts).map_err(|_| "TimeReversed")?;
    let after = h.stock_at(now_ts);
    st.seq = inst.seq.checked_add(1).ok_or("Overflow")?;
    let step = Step {
        prev: inst.head,
        entry: WITHDRAW,
        args: Vec::new(),
        now_ts,
        seq: inst.seq,
        holding_delta: core::array::from_fn(|r| after[r] - before[r]),
        escrow_delta: core::array::from_fn(|r| -inst.escrow[r]),
        post_state: st.content_hash(id),
    };
    st.head = step.hash();
    Ok((st, h, step))
}

/// Judges every chain of `ev`.
pub fn judge(ev: &Evidence) -> Report {
    let mut cx = Cx {
        findings: Vec::new(),
    };
    if ev.core.is_none() {
        cx.unver(None, None, "MissingCoreVersion");
    }
    let mut regs: BTreeMap<BodyId, &Registration> = BTreeMap::new();
    let mut ambiguous: BTreeSet<BodyId> = BTreeSet::new();
    for r in &ev.registrations {
        if let Some(old) = regs.insert(r.id, r) {
            if old != r {
                ambiguous.insert(r.id);
            }
        }
    }
    let mut cits: BTreeMap<Key, &Citizen> = BTreeMap::new();
    let mut ambiguous_cit: BTreeSet<Key> = BTreeSet::new();
    for c in &ev.citizens {
        if let Some(old) = cits.insert(c.owner, c) {
            if old != c {
                ambiguous_cit.insert(c.owner);
            }
        }
    }
    let mut seen: BTreeSet<(BodyId, [u8; 32])> = BTreeSet::new();
    let mut steps_replayed = 0;
    // Per body: the chains this archive judged, for the instance cap.
    let mut judged: BTreeMap<BodyId, Vec<usize>> = BTreeMap::new();
    for (ci, c) in ev.chains.iter().enumerate() {
        if !seen.insert((c.id, c.owner)) {
            // Two histories of one instance account in one archive: the
            // archive is not well formed (Q-11B3-4), not a judged forgery.
            cx.unver(Some(ci), None, "DuplicateChain");
            continue;
        }
        if ambiguous.contains(&c.id) {
            cx.unver(Some(ci), None, "AmbiguousRegistration");
            continue;
        }
        let Some(reg) = regs.get(&c.id).copied() else {
            cx.unver(Some(ci), None, "MissingRegistration");
            continue;
        };
        let keys = if ambiguous_cit.contains(&c.owner) {
            KeyState::Missing("AmbiguousCitizen")
        } else {
            match cits.get(&c.owner).and_then(|x| x.keys.as_deref()) {
                None => KeyState::Missing("MissingCitizen"),
                Some(h) if !h.windows(2).all(|w| w[0].0 <= w[1].0) => {
                    KeyState::Missing("MalformedKeyHistory")
                }
                Some(h) => KeyState::Known(h),
            }
        };
        judged.entry(c.id).or_default().push(ci);
        steps_replayed += judge_chain(&mut cx, ev, ci, c, reg, &keys);
    }
    judge_instance_cap(&mut cx, ev, &regs, &judged);
    let verdict = cx
        .findings
        .iter()
        .map(|f| f.verdict)
        .max()
        .unwrap_or(Verdict::Pass);
    Report {
        verdict,
        findings: cx.findings,
        chains: ev.chains.len(),
        steps_replayed,
    }
}

/// Whether a chain creates its instance in this archive: its first
/// segment starts at seq 0 and it has a step (the first call creates the
/// account, ext-kernel `Host::call`).
fn creates(c: &Chain) -> bool {
    c.segments.first().is_some_and(|s| s.start.0.seq == 0)
        && c.segments.iter().any(|s| !s.steps.is_empty())
}

/// ext-kernel `Host::call`'s cap: an instance is created only while fewer
/// than `max_instances` exist (created, never lowered).
fn judge_instance_cap(
    cx: &mut Cx,
    ev: &Evidence,
    regs: &BTreeMap<BodyId, &Registration>,
    judged: &BTreeMap<BodyId, Vec<usize>>,
) {
    for (id, cis) in judged {
        let reg = regs[id];
        let Some(max) = known_body(reg).map(|b| b.max_instances) else {
            // Unknown or broken body: already reported per chain.
            continue;
        };
        let Some(before) = reg.created_before else {
            for &ci in cis {
                cx.unver(Some(ci), None, "MissingCreatedCount");
            }
            continue;
        };
        // Instances the archive shows already existing (a start at seq > 0)
        // were created before it: a count below them is no count.
        let started_before = cis
            .iter()
            .filter(|&&ci| {
                ev.chains[ci]
                    .segments
                    .first()
                    .is_some_and(|s| s.start.0.seq > 0)
            })
            .count();
        if (before as usize) < started_before {
            for &ci in cis {
                cx.unver(Some(ci), None, "MalformedCreatedCount");
            }
            continue;
        }
        let mut fresh: Vec<(i64, usize)> = cis
            .iter()
            .filter(|&&ci| creates(&ev.chains[ci]))
            .map(|&ci| {
                let t = ev.chains[ci]
                    .segments
                    .iter()
                    .flat_map(|s| s.steps.first())
                    .map(|s| s.now_ts)
                    .next()
                    .unwrap_or(i64::MAX);
                (t, ci)
            })
            .collect();
        fresh.sort();
        let mut n = before;
        for (_, ci) in fresh {
            if n >= max {
                cx.fail(ci, Some(0), "InstanceCap");
            } else {
                n += 1;
            }
        }
    }
}

/// The body of `reg` when VE can run it.
fn known_body(reg: &Registration) -> Option<k::Body> {
    let bytes = reg.body.as_ref()?;
    if reg.effect_set != EFFECT_SET || k::id_of(bytes) != reg.id {
        return None;
    }
    k::Body::decode(bytes).ok()
}

/// The instances of body `id` the chains of `ev` create (one per owner).
fn creations(ev: &Evidence, id: &BodyId) -> usize {
    let mut seen = BTreeSet::new();
    ev.chains
        .iter()
        .filter(|c| c.id == *id && seen.insert(c.owner) && creates(c))
        .count()
}

/// The instance created by `judge`'s accounting: a chain's creations
/// counted on top of `created_before` (for [`judge_windows`]).
fn created_after(ev: &Evidence, id: &BodyId) -> Option<u32> {
    let reg = ev.registrations.iter().find(|r| r.id == *id)?;
    reg.created_before?.checked_add(creations(ev, id) as u32)
}

/// Whether `history` is one the registry can write (ext-kernel
/// `Registry::set_status`): times never go back, and nothing follows a
/// revocation (it is final). Any other list is no archive of a registry.
pub fn history_well_formed(history: &[(i64, Status)]) -> bool {
    history
        .windows(2)
        .all(|w| w[0].0 <= w[1].0 && w[0].1 != Status::Revoked)
}

/// The checks of one step's call record that need no body: what was
/// signed is this step, by the owner's key, on the archived Holding, and
/// the receipt's own fields are what VE knows.
#[allow(clippy::too_many_arguments)]
fn judge_call(
    cx: &mut Cx,
    ci: usize,
    at: usize,
    c: &Chain,
    seg: &Segment,
    s: &Step,
    call: Option<&Call>,
    keys: &KeyState,
) {
    let Some(call) = call else {
        return;
    };
    if call.receipt_version != RECEIPT_VERSION {
        cx.unver(Some(ci), Some(at), "UnknownReceiptVersion");
    }
    if call.effect_set != EFFECT_SET {
        cx.unver(Some(ci), Some(at), "UnknownEffectSet");
    }
    let same = call.citizen == c.owner
        && call.entry == s.entry
        && call.args == s.args
        && call.seq == s.seq
        && call.now_ts == s.now_ts
        && seg.holding.is_none_or(|h| h.address == call.holding);
    if !same {
        cx.fail(ci, Some(at), "CallReceiptMismatch");
    }
    // Burn is refused at the call (Q-11B2-2 = A): a burn is no receipt of
    // this core.
    if call.burned.iter().any(|b| *b != 0) {
        cx.fail(ci, Some(at), "ReceiptMismatch");
    }
    match keys {
        KeyState::Missing(code) => cx.unver(Some(ci), None, code),
        KeyState::Known(h) => match keys_at(h, s.now_ts) {
            None => cx.unver(Some(ci), Some(at), "MissingCitizen"),
            Some(k) if !k.signs(&call.signer, s.now_ts) => cx.fail(ci, Some(at), "NotSigned"),
            Some(_) => {}
        },
    }
}

/// A segment's first wrong point: `(step, Ok(FAIL code) | Err(missing code))`.
type SegOutcome = (usize, Result<&'static str, &'static str>);

fn judge_chain(
    cx: &mut Cx,
    ev: &Evidence,
    ci: usize,
    c: &Chain,
    reg: &Registration,
    keys: &KeyState,
) -> usize {
    let body = body_state(cx, ci, reg);
    // verify-pr372: `status_at` reads a history in its written order, so an
    // out-of-order one (or a status after a revocation) could hide a pause
    // and PASS a call made in it. Not well formed (Q-11B3-4's rule):
    // UNVERIFIABLE, never PASS; the steps are still judged against it.
    if reg
        .history
        .as_deref()
        .is_some_and(|h| !history_well_formed(h))
    {
        cx.unver(Some(ci), None, "MalformedRegistryHistory");
    }
    // Grant updates apply in step order (`updates.next_if`): a list out of
    // that order has no one meaning.
    if c.grants
        .as_ref()
        .is_some_and(|g| g.updates.windows(2).any(|w| w[0].0 > w[1].0))
    {
        cx.unver(Some(ci), None, "MalformedGrantUpdates");
    }
    let mut grant = c.grants.as_ref().map(|g| g.before.clone());
    if c.grants.is_none() {
        cx.unver(Some(ci), None, "MissingGrants");
    }
    let mut updates = c
        .grants
        .as_ref()
        .map(|g| g.updates.as_slice())
        .unwrap_or(&[])
        .iter()
        .peekable();
    // Whether every step's result is known and right so far (the grants'
    // and the instance's final states are only compared then).
    let mut followed = matches!(body, BodyState::Known(..));
    let mut prev_end: Option<(&Instance, bool)> = None;
    let mut last_ts: Option<i64> = None;
    let mut g = 0usize;
    let mut replayed = 0usize;
    for (j, seg) in c.segments.iter().enumerate() {
        let (start_i, start_h) = (&seg.start.0, &seg.start.1);
        if j > 0 {
            match prev_end {
                Some((pe, pc)) if pe != start_i || pc != seg.start_closed => {
                    cx.fail(ci, Some(g), "InstanceGap");
                    followed = false;
                }
                Some(_) => {}
                // The segment before has no final state: already
                // UNVERIFIABLE (NoFinalState), the join is not judged.
                None => {}
            }
        } else if start_i.seq == 0 {
            // A start at seq 0 is a fresh instance: nothing but the body's
            // initial fields, no escrow, no step before it, not closed.
            let fresh_ok = start_i.head == k::NO_STEP
                && !seg.start_closed
                && start_i.escrow.iter().all(|e| *e == 0)
                && match &body {
                    BodyState::Known(b, _) => *start_i == Instance::fresh(b),
                    _ => true,
                };
            if !fresh_ok {
                cx.fail(ci, Some(0), "ForgedFreshStart");
                followed = false;
            }
        }
        // 3b records of the segment.
        if !seg.steps.is_empty() {
            match &seg.holding {
                None => cx.unver(Some(ci), None, "MissingHoldingOwner"),
                Some(h) if h.owner != c.owner => cx.fail(ci, Some(g), "NotOwner"),
                Some(_) => {}
            }
            match &seg.calls {
                None => cx.unver(Some(ci), None, "MissingCalls"),
                Some(cs) if cs.len() != seg.steps.len() => {
                    cx.unver(Some(ci), Some(g), "MalformedCalls")
                }
                Some(_) => {}
            }
        }
        let calls = seg.calls.as_ref().filter(|cs| cs.len() == seg.steps.len());
        // The exit, if this segment has one: the kernel replays the steps
        // before it, VE the exit itself; nothing may run after it.
        let w = seg.steps.iter().position(|s| s.entry == WITHDRAW);
        let pre = w.unwrap_or(seg.steps.len());
        // The first step that runs on a closed instance.
        let closed_at = if seg.start_closed {
            (!seg.steps.is_empty()).then_some(0)
        } else {
            w.filter(|x| x + 1 < seg.steps.len()).map(|x| x + 1)
        };
        // The kernel's replay of the segment: the deltas, the post states,
        // the seq, the chain from the start's head, the final state.
        let (mut ok_upto, mut outcome): (usize, Option<SegOutcome>) = match &body {
            BodyState::Known(..) if seg.start_closed && !seg.steps.is_empty() => {
                (0, Some((0, Ok("InstanceClosed"))))
            }
            BodyState::Known(_, bytes) => {
                let finals = if w.is_none() {
                    seg.end.as_ref().map(|(i, h)| (i, h))
                } else {
                    None
                };
                let v = k::replay(
                    Some(bytes),
                    &c.id,
                    (start_i, start_h),
                    &seg.steps[..pre],
                    finals,
                );
                match v {
                    k::Verdict::Pass => (pre, None),
                    k::Verdict::Fail(i, code) => (i.min(pre), Some((i, Ok(fail_name(code))))),
                    // With an exit after them, the kernel's steps have
                    // no final state of their own: VE goes on.
                    k::Verdict::Unverifiable(k::Missing::NoFinalState) if w.is_some() => {
                        (pre, None)
                    }
                    k::Verdict::Unverifiable(m) => (pre, Some((pre, Err(missing_name(m))))),
                }
            }
            _ => (0, None),
        };
        // The rules around the interpreter, step by step: time, registry
        // window, core pin, grant, call record. They need no body.
        let mut inst = start_i.clone();
        let mut hold = start_h.clone();
        let mut closed = seg.start_closed;
        for (i, s) in seg.steps.iter().enumerate() {
            let at = Some(g + i);
            let exit = s.entry == WITHDRAW;
            while let Some((_, u)) = updates.next_if(|(n, _)| *n <= g + i) {
                grant = Some(Some(u.clone()));
            }
            if last_ts.is_some_and(|t| s.now_ts < t) {
                cx.fail(ci, at, "TimeReversed");
                followed = false;
            }
            last_ts = Some(s.now_ts);
            judge_call(cx, ci, g + i, c, seg, s, calls.map(|cs| &cs[i]), keys);
            let status = match &reg.history {
                None => {
                    cx.unver(Some(ci), None, "MissingRegistryHistory");
                    None
                }
                Some(h) => match status_at(h, s.now_ts) {
                    None => {
                        cx.fail(ci, at, "NotRegisteredAtTime");
                        None
                    }
                    Some(Status::Paused | Status::Revoked) if !exit => {
                        cx.fail(ci, at, "CalledWhileStopped");
                        None
                    }
                    Some(st) => Some(st),
                },
            };
            let core_matches = match (ev.core, reg.core) {
                (Some(w), Some(m)) => Some(w == m),
                (_, None) => {
                    cx.unver(Some(ci), None, "MissingCoreVersion");
                    None
                }
                (None, _) => None,
            };
            if exit {
                // The core's exit: no grant is asked or spent, any core
                // version; it must be open, and its event is the reason.
                if let Some(st) = status {
                    match exit_reason(st, grant.as_ref(), core_matches, s.now_ts) {
                        Ok(None) => {
                            cx.fail(ci, at, "ExitNotOpen");
                            followed = false;
                        }
                        Ok(Some(why)) => {
                            if let Some(call) = calls.map(|cs| &cs[i]) {
                                if call.events != [why as u8] {
                                    cx.fail(ci, at, "ReceiptMismatch");
                                }
                            }
                        }
                        Err(()) => {}
                    }
                }
                if i == pre && ok_upto == pre && outcome.is_none() && !closed {
                    // VE's replay of the exit (the kernel has none).
                    let r = if s.seq != inst.seq {
                        Err("SeqReplay")
                    } else {
                        match run_withdraw(&c.id, s.now_ts, &inst, &hold) {
                            Err(_) => Err("RulesRefuse"),
                            Ok((ni, nh, step)) if step == *s => Ok((ni, nh)),
                            Ok(_) => Err("StepMismatch"),
                        }
                    };
                    match r {
                        Ok((ni, nh)) => {
                            inst = ni;
                            hold = nh;
                            closed = true;
                            ok_upto = i + 1;
                            replayed += 1;
                        }
                        Err(code) => outcome = Some((i, Ok(code))),
                    }
                }
                continue;
            }
            if core_matches == Some(false) {
                cx.fail(ci, at, "CoreVersion");
            }
            let mut spend_known = false;
            match &mut grant {
                None => {}
                Some(None) => {
                    cx.fail(ci, at, "NoGrant");
                    followed = false;
                }
                Some(Some(gr)) => match gr.authorize(s.entry, s.now_ts) {
                    Err(why) => {
                        cx.fail(ci, at, why);
                        followed = false;
                    }
                    Ok(()) => spend_known = true,
                },
            }
            if i < ok_upto && i < pre {
                if let BodyState::Known(b, _) = &body {
                    // The replay accepted this step, so this run is the one
                    // it checked (same interpreter, same inputs): its locks
                    // are what the grant caps.
                    let o = k::run(b, s.entry, &s.args, s.now_ts, &inst, &hold)
                        .expect("replay accepted this step");
                    if spend_known {
                        if let Some(Some(gr)) = &mut grant {
                            match gr.check_spend(&o.locked) {
                                Ok(()) => gr.consume(&o.locked),
                                Err(why) => {
                                    cx.fail(ci, at, why);
                                    followed = false;
                                }
                            }
                        }
                    }
                    // A known body's step has no events (Emit is not in the
                    // vocabulary VE runs).
                    if let Some(call) = calls.map(|cs| &cs[i]) {
                        if !call.events.is_empty() {
                            cx.fail(ci, at, "ReceiptMismatch");
                        }
                    }
                    inst = o.instance;
                    hold = o.holding;
                    replayed += 1;
                }
            } else {
                spend_known = false;
            }
            if !spend_known {
                // The grant's spending is no longer known: not compared.
                followed = false;
            }
        }
        if outcome.is_none() {
            if let Some(x) = closed_at {
                outcome = Some((x, Ok("InstanceClosed")));
            }
        }
        if outcome.is_none() && matches!(body, BodyState::Known(..)) {
            match &seg.end {
                // A segment without an exit: the kernel compared the end.
                Some(_) if w.is_none() && seg.end_closed != closed => {
                    outcome = Some((seg.steps.len(), Ok("FinalStateMismatch")))
                }
                Some(_) if w.is_none() => {}
                Some((fi, fh)) if *fi != inst || *fh != hold || !seg.end_closed => {
                    outcome = Some((seg.steps.len(), Ok("FinalStateMismatch")));
                }
                Some(_) => {}
                None if w.is_some() => outcome = Some((seg.steps.len(), Err("NoFinalState"))),
                // Reported by the kernel's replay.
                None => {}
            }
        }
        match outcome {
            None => {}
            Some((i, Ok(code))) => {
                cx.fail(ci, Some(g + i), code);
                followed = false;
            }
            Some((_, Err(m))) => {
                cx.unver(Some(ci), Some(g + seg.steps.len()), m);
                followed = false;
            }
        }
        if matches!(body, BodyState::Unknown | BodyState::Broken) && seg.end.is_none() {
            cx.unver(Some(ci), Some(g + seg.steps.len()), "NoFinalState");
        }
        prev_end = seg.end.as_ref().map(|(i, _)| (i, seg.end_closed));
        g += seg.steps.len();
        if outcome.is_some_and(|(_, r)| r.is_ok()) {
            // A step the rules do not produce: nothing after it is the
            // replay of anything.
            break;
        }
    }
    for (_, u) in updates {
        grant = Some(Some(u.clone()));
    }
    if let Some(gs) = &c.grants {
        let replayed_grant = grant.flatten();
        match (&gs.after, followed) {
            (_, false) => {}
            (None, true) if replayed_grant.is_none() => {}
            (None, true) => cx.unver(Some(ci), Some(g), "MissingGrantFinal"),
            (Some(a), true) if Some(a) == replayed_grant.as_ref() => {}
            (Some(_), true) => cx.fail(ci, Some(g), "GrantStateMismatch"),
        }
    }
    replayed
}

// ------------------------------------------------------------------ JSON

fn obj<'a>(v: &'a Value, key: &str) -> Result<&'a Value, String> {
    v.get(key).ok_or_else(|| format!("missing `{key}`"))
}

fn int(v: &Value, key: &str) -> Result<i64, String> {
    obj(v, key)?
        .as_i64()
        .ok_or_else(|| format!("`{key}` is not an i64"))
}

fn uint(v: &Value, key: &str) -> Result<u64, String> {
    obj(v, key)?
        .as_u64()
        .ok_or_else(|| format!("`{key}` is not a u64"))
}

fn small<T: TryFrom<u64>>(v: &Value, key: &str) -> Result<T, String> {
    T::try_from(uint(v, key)?).map_err(|_| format!("`{key}` out of range"))
}

fn bytes_of(v: &Value, key: &str) -> Result<Vec<u8>, String> {
    let s = obj(v, key)?
        .as_str()
        .ok_or_else(|| format!("`{key}` is not a hex string"))?;
    hex::decode(s).map_err(|e| format!("`{key}`: {e}"))
}

fn h32(v: &Value, key: &str) -> Result<[u8; 32], String> {
    bytes_of(v, key)?
        .try_into()
        .map_err(|_| format!("`{key}` is not 32 bytes"))
}

fn ints(v: &Value, key: &str) -> Result<Vec<i64>, String> {
    obj(v, key)?
        .as_array()
        .ok_or_else(|| format!("`{key}` is not an array"))?
        .iter()
        .map(|x| x.as_i64().ok_or_else(|| format!("`{key}`: not an i64")))
        .collect()
}

fn res8(v: &Value, key: &str) -> Result<[i64; RESOURCES], String> {
    ints(v, key)?
        .try_into()
        .map_err(|_| format!("`{key}` is not {RESOURCES} numbers"))
}

fn opt<'a>(v: &'a Value, key: &str) -> Option<&'a Value> {
    v.get(key).filter(|x| !x.is_null())
}

fn core_of(v: &Value) -> Result<CorePin, String> {
    Ok(CorePin {
        program_version: small(v, "program_version")?,
        ruleset_hash: h32(v, "ruleset_hash")?,
    })
}

fn instance_of(v: &Value) -> Result<Instance, String> {
    Ok(Instance {
        seq: uint(v, "seq")?,
        fields: ints(v, "fields")?,
        escrow: res8(v, "escrow")?,
        head: h32(v, "head")?,
    })
}

fn resource(v: &Value) -> Result<Resource, String> {
    let i: usize = small(v, "resource")?;
    Resource::ALL
        .get(i)
        .copied()
        .ok_or_else(|| format!("resource {i}"))
}

/// A Holding: `{"account": hex}` (the account bytes, read as V7 reads them;
/// the owner is the account's `OWNER_CITIZEN`) or the kernel's fields (the
/// owner, if archived, as `owner`).
fn holding_of(v: &Value) -> Result<(Holding, Option<Key>), String> {
    if let Some(a) = opt(v, "account") {
        let d =
            hex::decode(a.as_str().ok_or("`account` is not hex")?).map_err(|e| e.to_string())?;
        let o = frontier_abi::layout::player::holding::OWNER_CITIZEN;
        let owner: Key = d
            .get(o..o + 32)
            .ok_or("`account` too short for its owner")?
            .try_into()
            .map_err(|_| "owner")?;
        return Ok((crate::holding::read(&d)?, Some(owner)));
    }
    let owner = opt(v, "owner").map(|_| h32(v, "owner")).transpose()?;
    let stores_v = obj(v, "stores")?
        .as_array()
        .ok_or("`stores` is not an array")?;
    if stores_v.len() != RESOURCES {
        return Err(format!("`stores` is not {RESOURCES} accruals"));
    }
    let mut stores = [Accrual::default(); RESOURCES];
    for (s, x) in stores.iter_mut().zip(stores_v) {
        *s = Accrual {
            value: int(x, "value")?,
            rate: int(x, "rate")?,
            cap: int(x, "cap")?,
            t0: int(x, "t0")?,
            frac: int(x, "frac")?,
        };
    }
    let queue_v = obj(v, "queue")?
        .as_array()
        .ok_or("`queue` is not an array")?;
    if queue_v.len() != QUEUE_SLOTS {
        return Err(format!("`queue` is not {QUEUE_SLOTS} slots"));
    }
    let mut queue = [None; QUEUE_SLOTS];
    for (q, x) in queue.iter_mut().zip(queue_v) {
        if x.is_null() {
            continue;
        }
        let effect = match obj(x, "effect")?.as_str() {
            Some("production") => Effect::Production {
                resource: resource(x)?,
                delta: int(x, "delta")?,
            },
            Some("upkeep") => Effect::Upkeep {
                resource: resource(x)?,
                delta: int(x, "delta")?,
            },
            Some("tier_up") => Effect::TierUp,
            Some("walls") => Effect::Walls {
                delta: small(x, "delta")?,
            },
            e => return Err(format!("queue effect {e:?}")),
        };
        *q = Some(QueueItem {
            done_at: int(x, "done_at")?,
            effect,
        });
    }
    Ok((
        Holding {
            tier: crate::holding::tier_of(small(v, "tier")?)?,
            order: small(v, "order")?,
            founded_ts: int(v, "founded_ts")?,
            founded_day: small(v, "founded_day")?,
            last_owner_action: int(v, "last_owner_action")?,
            stores,
            production: res8(v, "production")?,
            upkeep: res8(v, "upkeep")?,
            queue,
            walls: small(v, "walls")?,
            walls_committed_before: int(v, "walls_committed_before")?,
            food_shortfall: int(v, "food_shortfall")?,
            lent_workshops: small(v, "lent_workshops")?,
            // (merge-375: #375 research) the techs in effect (`Holding::research`, the effective mask); absent = 0,
            // no research — the field list kept before #375. The account form reads it from RSV_1258 (holding.rs).
            research: opt(v, "research")
                .map(|_| small(v, "research"))
                .transpose()?
                .unwrap_or(0),
        },
        owner,
    ))
}

/// `{"instance", "holding", "closed"}`: the instance, the Holding, the
/// instance's `closed` flag (required) and the Holding's owner if archived.
type State = (Instance, Holding, bool, Option<Key>);

fn state_of(v: &Value) -> Result<State, String> {
    let (h, owner) = holding_of(obj(v, "holding")?)?;
    Ok((
        instance_of(obj(v, "instance")?)?,
        h,
        obj(v, "closed")?
            .as_bool()
            .ok_or("`closed` is not a bool")?,
        owner,
    ))
}

fn keys_of(v: &Value) -> Result<Keys, String> {
    Ok(Keys {
        wallet: h32(v, "wallet")?,
        session: h32(v, "session")?,
        session_expiry: int(v, "session_expiry")?,
    })
}

fn call_of(v: &Value) -> Result<Call, String> {
    Ok(Call {
        receipt_version: small(v, "receipt_version")?,
        effect_set: small(v, "effect_set")?,
        citizen: h32(v, "citizen")?,
        holding: h32(v, "holding")?,
        signer: h32(v, "signer")?,
        entry: small(v, "entry")?,
        args: ints(v, "args")?,
        seq: uint(v, "seq")?,
        now_ts: int(v, "now_ts")?,
        burned: res8(v, "burned")?,
        events: obj(v, "events")?
            .as_array()
            .ok_or("`events` is not an array")?
            .iter()
            .map(|e| {
                e.as_u64()
                    .and_then(|x| u8::try_from(x).ok())
                    .ok_or_else(|| "`events`: not a u8".to_string())
            })
            .collect::<Result<_, _>>()?,
    })
}

fn step_of(v: &Value) -> Result<Step, String> {
    Ok(Step {
        prev: h32(v, "prev")?,
        entry: small(v, "entry")?,
        args: ints(v, "args")?,
        now_ts: int(v, "now_ts")?,
        seq: uint(v, "seq")?,
        holding_delta: res8(v, "holding_delta")?,
        escrow_delta: res8(v, "escrow_delta")?,
        post_state: h32(v, "post_state")?,
    })
}

fn grant_of(v: &Value) -> Result<Grant, String> {
    Ok(Grant {
        entries: small(v, "entries")?,
        per_call: res8(v, "per_call")?,
        budget: res8(v, "budget")?,
        calls_left: small(v, "calls_left")?,
        expires_ts: int(v, "expires_ts")?,
        revoked: obj(v, "revoked")?
            .as_bool()
            .ok_or("`revoked` is not a bool")?,
    })
}

fn arr<'a>(v: &'a Value, key: &str) -> Result<&'a Vec<Value>, String> {
    obj(v, key)?
        .as_array()
        .ok_or_else(|| format!("`{key}` is not an array"))
}

/// The evidence of one JSON document (format: `tests/fixtures/ext-effects/README.md`).
/// An error means the archive cannot be read: UNVERIFIABLE, never PASS
/// ([`judge_json`]).
pub fn evidence_from_json(v: &Value) -> Result<Evidence, String> {
    let core = opt(v, "core").map(core_of).transpose()?;
    let mut registrations = Vec::new();
    for r in arr(v, "registrations")? {
        let history = match opt(r, "history") {
            None => None,
            Some(h) => Some(
                h.as_array()
                    .ok_or("`history` is not an array")?
                    .iter()
                    .map(|w| {
                        let ts = w.get(0).and_then(Value::as_i64).ok_or("history time")?;
                        let st = match w.get(1).and_then(Value::as_str) {
                            Some("active") => Status::Active,
                            Some("paused") => Status::Paused,
                            Some("revoked") => Status::Revoked,
                            _ => return Err("history status".to_string()),
                        };
                        Ok((ts, st))
                    })
                    .collect::<Result<Vec<_>, String>>()?,
            ),
        };
        registrations.push(Registration {
            id: h32(r, "id")?,
            effect_set: small(r, "effect_set")?,
            core: opt(r, "core").map(core_of).transpose()?,
            body: opt(r, "body").map(|_| bytes_of(r, "body")).transpose()?,
            history,
            created_before: opt(r, "created_before")
                .map(|_| small(r, "created_before"))
                .transpose()?,
        });
    }
    let mut chains = Vec::new();
    for c in arr(v, "chains")? {
        let mut segments = Vec::new();
        for s in arr(c, "segments")? {
            let (si, sh, start_closed, owner) = state_of(obj(s, "start")?)?;
            let end = opt(s, "end").map(state_of).transpose()?;
            let address = opt(s, "holding_key")
                .map(|_| h32(s, "holding_key"))
                .transpose()?;
            let calls = match opt(s, "calls") {
                None => None,
                Some(cs) => Some(
                    cs.as_array()
                        .ok_or("`calls` is not an array")?
                        .iter()
                        .map(call_of)
                        .collect::<Result<Vec<_>, _>>()?,
                ),
            };
            segments.push(Segment {
                start: (si, sh),
                steps: arr(s, "steps")?
                    .iter()
                    .map(step_of)
                    .collect::<Result<_, _>>()?,
                end_closed: end.as_ref().is_some_and(|e| e.2),
                end: end.map(|(i, h, _, _)| (i, h)),
                start_closed,
                holding: address
                    .zip(owner)
                    .map(|(address, owner)| HoldingRef { address, owner }),
                calls,
            });
        }
        let grants = match opt(c, "grants") {
            None => None,
            Some(g) => Some(Grants {
                before: opt(g, "before").map(grant_of).transpose()?,
                updates: arr(g, "updates")?
                    .iter()
                    .map(|u| {
                        let i = u.get(0).and_then(Value::as_u64).ok_or("update index")? as usize;
                        Ok((i, grant_of(u.get(1).ok_or("update grant")?)?))
                    })
                    .collect::<Result<_, String>>()?,
                after: opt(g, "after").map(grant_of).transpose()?,
            }),
        };
        chains.push(Chain {
            id: h32(c, "id")?,
            owner: h32(c, "owner")?,
            segments,
            grants,
        });
    }
    let mut citizens = Vec::new();
    if let Some(cs) = opt(v, "citizens") {
        for c in cs.as_array().ok_or("`citizens` is not an array")? {
            let keys = match opt(c, "keys") {
                None => None,
                Some(h) => Some(
                    h.as_array()
                        .ok_or("`keys` is not an array")?
                        .iter()
                        .map(|w| {
                            let ts = w.get(0).and_then(Value::as_i64).ok_or("keys time")?;
                            Ok((ts, keys_of(w.get(1).ok_or("keys record")?)?))
                        })
                        .collect::<Result<Vec<_>, String>>()?,
                ),
            };
            citizens.push(Citizen {
                owner: h32(c, "owner")?,
                keys,
            });
        }
    }
    Ok(Evidence {
        core,
        registrations,
        chains,
        citizens,
    })
}

/// [`judge`] of a JSON text; an archive VE cannot read is UNVERIFIABLE
/// (`UnreadableEvidence`), never PASS.
pub fn judge_json(text: &str) -> Report {
    match serde_json::from_str::<Value>(text)
        .map_err(|e| e.to_string())
        .and_then(|v| evidence_from_json(&v))
    {
        Ok(ev) => judge(&ev),
        Err(_) => Report {
            verdict: Verdict::Unverifiable,
            findings: vec![Finding {
                verdict: Verdict::Unverifiable,
                chain: None,
                step: None,
                code: "UnreadableEvidence",
            }],
            chains: 0,
            steps_replayed: 0,
        },
    }
}

// --------------------------------------------------------------- windows

/// A finding of [`judge_windows`] at the join into window `window`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct WindowFinding {
    pub window: usize,
    /// `chain`/`step` index into that window's evidence.
    pub finding: Finding,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct WindowsReport {
    pub verdict: Verdict,
    /// Each window's own [`judge`].
    pub windows: Vec<Report>,
    /// The joins between them.
    pub joins: Vec<WindowFinding>,
}

/// What a window ended with for one chain.
struct ChainEnd {
    /// The last segment's end and its `closed` flag; `None`: not archived.
    inst: Option<(Instance, bool)>,
    /// The grant after; `None`: no grant record.
    grant: Option<Option<Grant>>,
    last_ts: Option<i64>,
}

fn both_differ<T: PartialEq>(a: &Option<T>, b: &Option<T>) -> bool {
    matches!((a, b), (Some(x), Some(y)) if x != y)
}

/// ext-kernel `verify_windows`: a continuing world is archived window by
/// window (Q-11B3b-5), each judged on its own ([`judge`]), and each must
/// start where the one before ended. For every chain of window `k > 0`:
///
/// * in window `k - 1`: its first start is that window's last end
///   (instance with head and `closed`) and its grant before is that
///   window's grant after, else FAIL `WindowGap`; an end not archived is
///   UNVERIFIABLE; a first step before the last one's time is FAIL
///   `TimeReversed`;
/// * not in window `k - 1` but in an earlier one: a start at seq 0 is a
///   re-created instance (an old signed call could replay on it), FAIL
///   `WindowGap`; a later start is UNVERIFIABLE `UnchainedStart` (nothing
///   binds what happened to it meanwhile; an idle instance is carried by a
///   segment without steps);
/// * in no earlier window: seq 0 is a new instance; a later start is
///   UNVERIFIABLE `UnchainedStart` (window 0's starts are trusted, Q-11B3-7).
///
/// Per body, `created_before` is the last window's count plus the
/// instances it created, else FAIL `WindowGap`; a count after a window that
/// lost it (no count, and instances created) is UNVERIFIABLE
/// `MissingCreatedCount` (a window without the count that creates nothing
/// carries the earlier one). A registration (effect set,
/// core, body, or a history that is not an extension of the earlier one)
/// or a key history that two windows disagree about is UNVERIFIABLE
/// (`RegistrationDiverges`, `KeysDiverge`): one of them is no archive of
/// the registry, and VE cannot tell which.
pub fn judge_windows(windows: &[Evidence]) -> WindowsReport {
    let reports: Vec<Report> = windows.iter().map(judge).collect();
    let mut joins = Vec::new();
    let mut prev: BTreeMap<(BodyId, Key), ChainEnd> = BTreeMap::new();
    let mut ever: BTreeSet<(BodyId, Key)> = BTreeSet::new();
    let mut created: BTreeMap<BodyId, Option<u32>> = BTreeMap::new();
    let mut regs: BTreeMap<BodyId, Registration> = BTreeMap::new();
    let mut keys: BTreeMap<Key, Vec<(i64, Keys)>> = BTreeMap::new();
    for (wi, ev) in windows.iter().enumerate() {
        let mut push = |verdict, chain, step, code| {
            joins.push(WindowFinding {
                window: wi,
                finding: Finding {
                    verdict,
                    chain,
                    step,
                    code,
                },
            })
        };
        for r in &ev.registrations {
            if let Some(old) = regs.get(&r.id) {
                let diverges = old.effect_set != r.effect_set
                    || both_differ(&old.core, &r.core)
                    || both_differ(&old.body, &r.body)
                    || matches!((&old.history, &r.history), (Some(a), Some(b)) if !b.starts_with(a));
                if diverges {
                    push(Verdict::Unverifiable, None, None, "RegistrationDiverges");
                }
            }
            match (created.get(&r.id), r.created_before) {
                (Some(Some(a)), Some(b)) if *a != b => {
                    push(Verdict::Fail, None, None, "WindowGap");
                }
                // verify-pr378: an earlier window lost the count, so nothing
                // binds this one (it could be lowered past the cap).
                (Some(None), Some(_)) => {
                    push(Verdict::Unverifiable, None, None, "MissingCreatedCount");
                }
                _ => {}
            }
        }
        for c in &ev.citizens {
            if let (Some(old), Some(new)) = (keys.get(&c.owner), &c.keys) {
                if !new.starts_with(old) {
                    push(Verdict::Unverifiable, None, None, "KeysDiverge");
                }
            }
        }
        let mut here: BTreeMap<(BodyId, Key), ChainEnd> = BTreeMap::new();
        for (ci, c) in ev.chains.iter().enumerate() {
            let key = (c.id, c.owner);
            if here.contains_key(&key) {
                // DuplicateChain: already UNVERIFIABLE in the window.
                continue;
            }
            let last_ts = c
                .segments
                .iter()
                .rev()
                .find_map(|s| s.steps.last())
                .map(|s| s.now_ts);
            let end = ChainEnd {
                inst: c
                    .segments
                    .last()
                    .and_then(|s| s.end.as_ref().map(|(i, _)| (i.clone(), s.end_closed))),
                grant: c.grants.as_ref().map(|g| g.after.clone()),
                last_ts,
            };
            let Some(first) = c.segments.first() else {
                here.insert(key, end);
                continue;
            };
            if wi > 0 {
                match prev.get(&key) {
                    Some(e) => {
                        match &e.inst {
                            None => push(
                                Verdict::Unverifiable,
                                Some(ci),
                                Some(0),
                                "MissingFinalState",
                            ),
                            Some((pi, pc)) if *pi != first.start.0 || *pc != first.start_closed => {
                                push(Verdict::Fail, Some(ci), Some(0), "WindowGap")
                            }
                            Some(_) => {}
                        }
                        match (&e.grant, &c.grants) {
                            (Some(a), Some(gs)) if *a != gs.before => {
                                push(Verdict::Fail, Some(ci), Some(0), "WindowGap")
                            }
                            (None, _) => {
                                push(Verdict::Unverifiable, Some(ci), Some(0), "MissingGrants")
                            }
                            _ => {}
                        }
                        let first_ts = c
                            .segments
                            .iter()
                            .flat_map(|s| s.steps.first())
                            .map(|s| s.now_ts)
                            .next();
                        if let (Some(a), Some(b)) = (e.last_ts, first_ts) {
                            if b < a {
                                push(Verdict::Fail, Some(ci), Some(0), "TimeReversed");
                            }
                        }
                    }
                    None if first.start.0.seq == 0 && ever.contains(&key) => {
                        push(Verdict::Fail, Some(ci), Some(0), "WindowGap")
                    }
                    None if first.start.0.seq == 0 => {}
                    None => push(Verdict::Unverifiable, Some(ci), Some(0), "UnchainedStart"),
                }
            }
            here.insert(key, end);
        }
        for r in &ev.registrations {
            // A window without the count that creates nothing carries the
            // earlier count; one that creates loses it (verify-pr378).
            let after = match r.created_before {
                Some(_) => created_after(ev, &r.id),
                None if creations(ev, &r.id) == 0 => created.get(&r.id).copied().flatten(),
                None => None,
            };
            created.insert(r.id, after);
            let mut merged = r.clone();
            if let Some(old) = regs.get(&r.id) {
                // Keep what an earlier window archived when this one did not.
                merged.core = merged.core.or(old.core);
                merged.body = merged.body.or(old.body.clone());
                merged.history = merged.history.or(old.history.clone());
            }
            regs.insert(r.id, merged);
        }
        for c in &ev.citizens {
            if let Some(k) = &c.keys {
                keys.insert(c.owner, k.clone());
            }
        }
        ever.extend(here.keys().copied());
        prev = here;
    }
    let verdict = reports
        .iter()
        .map(|r| r.verdict)
        .chain(joins.iter().map(|j| j.finding.verdict))
        .max()
        .unwrap_or(Verdict::Pass);
    WindowsReport {
        verdict,
        windows: reports,
        joins,
    }
}

/// [`judge_windows`] of a JSON array of archives; one VE cannot read makes
/// the whole UNVERIFIABLE (`UnreadableEvidence`), never PASS.
pub fn judge_windows_json(text: &str) -> WindowsReport {
    let read = serde_json::from_str::<Value>(text)
        .map_err(|e| e.to_string())
        .and_then(|v| {
            v.as_array()
                .ok_or_else(|| "not an array of windows".to_string())?
                .iter()
                .map(evidence_from_json)
                .collect::<Result<Vec<_>, _>>()
        });
    match read {
        Ok(ws) => judge_windows(&ws),
        Err(_) => WindowsReport {
            verdict: Verdict::Unverifiable,
            windows: Vec::new(),
            joins: vec![WindowFinding {
                window: 0,
                finding: Finding {
                    verdict: Verdict::Unverifiable,
                    chain: None,
                    step: None,
                    code: "UnreadableEvidence",
                },
            }],
        },
    }
}
