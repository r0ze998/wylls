//! One entry of one manifest over one user's instance and that user's own
//! Holding. A pure function of its inputs (no clock but the `now_ts` given,
//! no randomness, no other account), so a verifier that runs it again gets
//! the same bytes.
//!
//! ⑪(b) slice 2: the interpreter is the rules kernel's
//! `permutation_rules::frontier::effects::run`; [`run_entry`] only maps this
//! prototype's manifest onto it (one interpreter, two consumers). Core
//! resources move only through `Holding::pay` and `Holding::credit`, inside
//! the kernel; nothing here writes a store but the core-defined exit.

use alloc::vec::Vec;

use permutation_rules::frontier::effects as k;
use permutation_rules::frontier::holding::{Holding, HoldingError, Resource, RESOURCES};
use permutation_rules::hash::{sha256, Digest32};

use crate::error::ExtError;
use crate::manifest::{Cmp, Entry, Manifest, ManifestId, Op, Operand};

pub type Key = [u8; 32];
const STATE_DOMAIN: &[u8] = b"WYLLS-EXT-STATE\0";

/// One user's state under one manifest (contract §5). Fixed size per
/// manifest: `fields.len()` is the manifest's field count.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Instance {
    pub seq: u64,
    pub fields: Vec<i64>,
    pub escrow: [i64; RESOURCES],
    /// The receipt chain's head (zero before the first call).
    pub last_receipt: Digest32,
    /// Set by the core's exit: the escrow went back and the state is
    /// frozen (a manifest's fields may still describe the escrow it no
    /// longer holds, so no entry may run on them again).
    pub closed: bool,
}

impl Instance {
    pub fn fresh(m: &Manifest) -> Instance {
        Instance {
            seq: 0,
            fields: m.fields.iter().map(|f| f.init).collect(),
            escrow: [0; RESOURCES],
            last_receipt: [0; 32],
            closed: false,
        }
    }

    /// The hash a receipt names as pre/post state. It leaves out
    /// `last_receipt` (the receipt names its predecessor itself), so a
    /// receipt can commit to the state it leaves.
    pub fn state_hash(&self, id: &ManifestId, citizen: &Key) -> Digest32 {
        let mut b = Vec::with_capacity(8 + 8 * (self.fields.len() + RESOURCES));
        b.extend_from_slice(&self.seq.to_le_bytes());
        b.extend_from_slice(&(self.fields.len() as u8).to_le_bytes());
        for f in &self.fields {
            b.extend_from_slice(&f.to_le_bytes());
        }
        for e in &self.escrow {
            b.extend_from_slice(&e.to_le_bytes());
        }
        b.push(self.closed as u8);
        sha256(&[STATE_DOMAIN, id, citizen, &b])
    }
}

/// What one successful run changed.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Outcome {
    pub instance: Instance,
    pub holding: Holding,
    /// Settled stock after minus settled stock before, at `now_ts`.
    pub holding_delta: [i64; RESOURCES],
    pub escrow_delta: [i64; RESOURCES],
    pub burned: [i64; RESOURCES],
    /// Pay + Burn per resource: what left the Holding by this call's own
    /// choice (the amount grants cap).
    pub spent: [i64; RESOURCES],
    pub events: Vec<u8>,
}

fn holding_err(e: HoldingError) -> ExtError {
    match e {
        HoldingError::Insufficient => ExtError::Insufficient,
        HoldingError::TimeReversed => ExtError::TimeReversed,
        _ => ExtError::Overflow,
    }
}

/// The kernel's run-time refusals in this prototype's words. The kernel's
/// `StateShape` (a state whose field count is not the body's) is what this
/// prototype always called `FieldBounds` (D-verify-pr317-6). The decode /
/// publication errors cannot come out of `effects::run`.
fn kernel_err(e: k::EffectError) -> ExtError {
    use k::EffectError as E;
    match e {
        E::NoEntry => ExtError::NoEntry,
        E::ArgCount => ExtError::ArgCount,
        E::ArgBounds => ExtError::ArgBounds,
        E::StateShape | E::FieldBounds => ExtError::FieldBounds,
        E::RequireFailed => ExtError::RequireFailed,
        E::NegativeAmount => ExtError::NegativeAmount,
        E::PayCap => ExtError::PayCap,
        E::Insufficient => ExtError::Insufficient,
        E::EscrowInsufficient => ExtError::EscrowInsufficient,
        E::TimeReversed => ExtError::TimeReversed,
        E::Overflow => ExtError::Overflow,
        E::NotInSlice => ExtError::NotInSlice,
        E::UnknownOp => ExtError::UnknownOp,
        E::TooLarge => ExtError::TooLarge,
        E::BadReference => ExtError::BadReference,
        E::BadBounds => ExtError::BadBounds,
        E::TooManyOps => ExtError::TooManyOps,
        E::DuplicateEntry => ExtError::DuplicateEntry,
        E::Malformed => ExtError::Malformed,
        E::BadHolding => ExtError::BadHolding,
    }
}

fn k_operand(o: &Operand) -> k::Operand {
    match *o {
        Operand::Const(v) => k::Operand::Const(v),
        Operand::Arg(i) => k::Operand::Arg(i),
        Operand::Field(i) => k::Operand::Field(i),
        Operand::NowBell => k::Operand::NowBell,
        Operand::Escrow(r) => k::Operand::Escrow(r),
    }
}

fn k_cmp(c: Cmp) -> k::Cmp {
    match c {
        Cmp::Eq => k::Cmp::Eq,
        Cmp::Ne => k::Cmp::Ne,
        Cmp::Lt => k::Cmp::Lt,
        Cmp::Le => k::Cmp::Le,
        Cmp::Gt => k::Cmp::Gt,
        Cmp::Ge => k::Cmp::Ge,
    }
}

/// One entry of `m` as the rules kernel's body (the same op codes: Pay =
/// Lock 0x04, Refund = Release 0x05), with its `Emit` codes taken out in
/// order. `Emit` writes nothing and refuses nothing, so a run of the entry
/// without them is the run with them, and the codes are the call's events
/// when it succeeds. `Burn` is not in the kernel (owner Q-11B-2 = A, no
/// port): an entry that names it is refused before anything runs.
fn kernel_entry(m: &Manifest, entry: &Entry) -> Result<(k::Body, Vec<u8>), ExtError> {
    let mut ops = Vec::with_capacity(entry.ops.len());
    let mut events = Vec::new();
    for op in &entry.ops {
        ops.push(match op {
            Op::Require(c, a, b) => k::Op::Require(k_cmp(*c), k_operand(a), k_operand(b)),
            Op::Set(f, x) => k::Op::Set(*f, k_operand(x)),
            Op::Add(f, x) => k::Op::Add(*f, k_operand(x)),
            Op::Pay(r, x) => k::Op::Lock(*r, k_operand(x)),
            Op::Refund(r, x) => k::Op::Release(*r, k_operand(x)),
            Op::Emit(c) => {
                events.push(*c);
                continue;
            }
            Op::Burn(..) => return Err(ExtError::NotInSlice),
        });
    }
    let body = k::Body {
        fields: m
            .fields
            .iter()
            .map(|f| k::Field {
                min: f.min,
                max: f.max,
                init: f.init,
            })
            .collect(),
        max_instances: m.max_instances,
        pay_cap: m.pay_cap,
        entries: alloc::vec![k::Entry {
            id: entry.id,
            args: entry
                .args
                .iter()
                .map(|a| k::ArgSpec {
                    min: a.min,
                    max: a.max,
                })
                .collect(),
            ops,
        }],
    };
    Ok((body, events))
}

/// Runs `entry` with `args`. All or nothing: on any refusal the caller's
/// copies are left as they were.
///
/// ⑪(b) slice 2: this is a wrapper. The ONE interpreter is the rules
/// kernel's `frontier::effects::run` (plan §6.2); this function adds only
/// what the prototype has around it: a closed instance is refused, `Emit`
/// codes become the call's events, and `Burn` is refused (`NotInSlice`).
/// The kernel's own step-chain head is not used here: the prototype chains
/// its receipts instead (`last_receipt`, set by the host).
pub fn run_entry(
    m: &Manifest,
    entry: u8,
    args: &[i64],
    now_ts: i64,
    inst: &Instance,
    holding: &Holding,
) -> Result<Outcome, ExtError> {
    if inst.closed {
        return Err(ExtError::InstanceClosed);
    }
    let e = m.entry(entry).ok_or(ExtError::NoEntry)?;
    let (body, events) = kernel_entry(m, e)?;
    let kinst = k::Instance {
        seq: inst.seq,
        fields: inst.fields.clone(),
        escrow: inst.escrow,
        head: k::NO_STEP,
    };
    let o = k::run(&body, entry, args, now_ts, &kinst, holding).map_err(kernel_err)?;
    let mut st = inst.clone();
    st.seq = o.instance.seq;
    st.fields = o.instance.fields;
    st.escrow = o.instance.escrow;
    Ok(Outcome {
        instance: st,
        holding: o.holding,
        holding_delta: o.holding_delta,
        escrow_delta: o.escrow_delta,
        burned: [0; RESOURCES],
        // Lock (Pay) is the only op left that takes from the Holding by the
        // call's own choice.
        spent: o.locked,
        events,
    })
}

/// Why the core's exit is open for one user (contract §3). The escrow is
/// always the user's own (v1 has no op that pledges it to anyone else), so
/// the exit opens whenever the user can no longer reach a refund through
/// the manifest: the extension stopped, the user's grant ended, or the core
/// moved to a version the manifest does not name.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum ExitReason {
    Stopped = 1,
    GrantEnded = 2,
    CoreChanged = 3,
}

/// The exit rule, shared by the core side and the verifier so the two can
/// never disagree. `None`: the exit is closed (the manifest's own entries
/// are the way out).
pub fn exit_reason(
    active: bool,
    grant: Option<&crate::grant::Grant>,
    manifest_core_matches: bool,
    now_ts: i64,
) -> Option<ExitReason> {
    if !active {
        return Some(ExitReason::Stopped);
    }
    let ended = match grant {
        None => true,
        Some(g) => g.revoked || now_ts >= g.expires_ts || g.calls_left == 0,
    };
    if ended {
        return Some(ExitReason::GrantEnded);
    }
    if !manifest_core_matches {
        return Some(ExitReason::CoreChanged);
    }
    None
}

/// The core-defined exit (contract §3): the whole escrow back to the same
/// user's Holding, the instance closed. Runs no manifest op; refuses an
/// instance already closed (no second return) or holding nothing.
pub fn run_withdraw(
    now_ts: i64,
    reason: ExitReason,
    inst: &Instance,
    holding: &Holding,
) -> Result<Outcome, ExtError> {
    if inst.closed {
        return Err(ExtError::InstanceClosed);
    }
    if inst.escrow.iter().all(|e| *e == 0) {
        return Err(ExtError::NothingToWithdraw);
    }
    holding
        .check_consistent()
        .map_err(|_| ExtError::BadHolding)?;
    let before = holding.stock_at(now_ts);
    let mut st = inst.clone();
    let mut h = holding.clone();
    for (r, e) in inst.escrow.iter().enumerate() {
        if *e > 0 {
            h.credit(now_ts, Resource::ALL[r], *e)
                .map_err(holding_err)?;
        }
        st.escrow[r] = 0;
    }
    st.closed = true;
    h.settle(now_ts).map_err(holding_err)?;
    let after = h.stock_at(now_ts);
    st.seq = inst.seq.checked_add(1).ok_or(ExtError::Overflow)?;
    Ok(Outcome {
        holding_delta: core::array::from_fn(|r| after[r] - before[r]),
        escrow_delta: core::array::from_fn(|r| -inst.escrow[r]),
        burned: [0; RESOURCES],
        spent: [0; RESOURCES],
        events: alloc::vec![reason as u8],
        instance: st,
        holding: h,
    })
}
