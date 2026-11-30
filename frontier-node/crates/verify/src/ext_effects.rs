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
    let mut seen: BTreeSet<(BodyId, [u8; 32])> = BTreeSet::new();
    let mut steps_replayed = 0;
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
        steps_replayed += judge_chain(&mut cx, ev, ci, c, reg);
    }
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

/// Whether `history` is one the registry can write (ext-kernel
/// `Registry::set_status`): times never go back, and nothing follows a
/// revocation (it is final). Any other list is no archive of a registry.
pub fn history_well_formed(history: &[(i64, Status)]) -> bool {
    history
        .windows(2)
        .all(|w| w[0].0 <= w[1].0 && w[0].1 != Status::Revoked)
}

fn judge_chain(cx: &mut Cx, ev: &Evidence, ci: usize, c: &Chain, reg: &Registration) -> usize {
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
    let mut prev_end: Option<&Instance> = None;
    let mut last_ts: Option<i64> = None;
    let mut g = 0usize;
    let mut replayed = 0usize;
    for (j, seg) in c.segments.iter().enumerate() {
        let (start_i, start_h) = (&seg.start.0, &seg.start.1);
        if j > 0 {
            match prev_end {
                Some(pe) if pe != start_i => {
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
            // initial fields, no escrow, no step before it.
            let fresh_ok = start_i.head == k::NO_STEP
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
        // The kernel's replay of the segment: the deltas, the post states,
        // the seq, the chain from the start's head, the final state.
        let (ok_upto, outcome) = match &body {
            BodyState::Known(_, bytes) => {
                let v = k::replay(
                    Some(bytes),
                    &c.id,
                    (start_i, start_h),
                    &seg.steps,
                    seg.end.as_ref().map(|(i, h)| (i, h)),
                );
                match v {
                    k::Verdict::Pass => (seg.steps.len(), None),
                    k::Verdict::Fail(i, code) => (i.min(seg.steps.len()), Some((i, Ok(code)))),
                    k::Verdict::Unverifiable(m) => {
                        (seg.steps.len(), Some((seg.steps.len(), Err(m))))
                    }
                }
            }
            _ => (0, None),
        };
        // The rules around the interpreter, step by step: time, registry
        // window, core pin, grant. They need no body.
        let mut inst = start_i.clone();
        let mut hold = start_h.clone();
        for (i, s) in seg.steps.iter().enumerate() {
            let at = Some(g + i);
            while let Some((_, u)) = updates.next_if(|(n, _)| *n <= g + i) {
                grant = Some(Some(u.clone()));
            }
            if last_ts.is_some_and(|t| s.now_ts < t) {
                cx.fail(ci, at, "TimeReversed");
                followed = false;
            }
            last_ts = Some(s.now_ts);
            match &reg.history {
                None => cx.unver(Some(ci), None, "MissingRegistryHistory"),
                Some(h) => match status_at(h, s.now_ts) {
                    None => cx.fail(ci, at, "NotRegisteredAtTime"),
                    Some(Status::Paused | Status::Revoked) => cx.fail(ci, at, "CalledWhileStopped"),
                    Some(Status::Active) => {}
                },
            }
            match (ev.core, reg.core) {
                (Some(w), Some(m)) if w != m => cx.fail(ci, at, "CoreVersion"),
                (Some(_), Some(_)) => {}
                (_, None) => cx.unver(Some(ci), None, "MissingCoreVersion"),
                (None, _) => {}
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
            if i < ok_upto {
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
        match outcome {
            None => {}
            Some((i, Ok(code))) => {
                cx.fail(ci, Some(g + i), fail_name(code));
                followed = false;
            }
            Some((_, Err(m))) => {
                cx.unver(Some(ci), Some(g + seg.steps.len()), missing_name(m));
                followed = false;
            }
        }
        if matches!(body, BodyState::Unknown | BodyState::Broken) && seg.end.is_none() {
            cx.unver(Some(ci), Some(g + seg.steps.len()), "NoFinalState");
        }
        prev_end = seg.end.as_ref().map(|(i, _)| i);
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

/// A Holding: `{"account": hex}` (the account bytes, read as V7 reads them)
/// or the kernel's fields.
fn holding_of(v: &Value) -> Result<Holding, String> {
    if let Some(a) = opt(v, "account") {
        let d =
            hex::decode(a.as_str().ok_or("`account` is not hex")?).map_err(|e| e.to_string())?;
        return crate::holding::read(&d);
    }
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
    Ok(Holding {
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
    })
}

fn state_of(v: &Value) -> Result<(Instance, Holding), String> {
    Ok((
        instance_of(obj(v, "instance")?)?,
        holding_of(obj(v, "holding")?)?,
    ))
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
        });
    }
    let mut chains = Vec::new();
    for c in arr(v, "chains")? {
        let mut segments = Vec::new();
        for s in arr(c, "segments")? {
            segments.push(Segment {
                start: state_of(obj(s, "start")?)?,
                steps: arr(s, "steps")?
                    .iter()
                    .map(step_of)
                    .collect::<Result<_, _>>()?,
                end: opt(s, "end").map(state_of).transpose()?,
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
    Ok(Evidence {
        core,
        registrations,
        chains,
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
