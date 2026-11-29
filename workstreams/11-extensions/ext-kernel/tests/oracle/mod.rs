//! TEST-ONLY ORACLE (⑪(b) slice 2): the prototype's own interpreter as it
//! was before `exec::run_entry` became a wrapper of the rules kernel's
//! `frontier::effects::run` (copied verbatim from `src/exec.rs` at
//! origin/main 4bd79b087, renamed `run_entry_v1`). It ships in nothing; the
//! parity tests run it next to the delegating `run_entry` and the kernel, so
//! "one interpreter" is checked against an independent second one instead
//! of against itself. It still runs Burn; the wrapper refuses it
//! (`NotInSlice`, owner Q-11B-2 = A): that is the one intended difference.
#![allow(dead_code)]

use permutation_rules::frontier::holding::{Holding, HoldingError, Resource, RESOURCES};
use permutation_rules::frontier::travel::BELL_SECS;
use wylls_ext_kernel::error::ExtError;
use wylls_ext_kernel::exec::{Instance, Outcome};
use wylls_ext_kernel::manifest::{Manifest, Op, Operand};

fn holding_err(e: HoldingError) -> ExtError {
    match e {
        HoldingError::Insufficient => ExtError::Insufficient,
        HoldingError::TimeReversed => ExtError::TimeReversed,
        _ => ExtError::Overflow,
    }
}

fn eval(o: &Operand, args: &[i64], inst: &Instance, now_ts: i64) -> i64 {
    // Every reference was checked at publication (`Manifest::validate`) and
    // the argument count at the call; the fallbacks are unreachable.
    match *o {
        Operand::Const(v) => v,
        Operand::Arg(i) => args.get(i as usize).copied().unwrap_or(0),
        Operand::Field(i) => inst.fields.get(i as usize).copied().unwrap_or(0),
        Operand::NowBell => now_ts.div_euclid(BELL_SECS),
        Operand::Escrow(r) => inst.escrow.get(r as usize).copied().unwrap_or(0),
    }
}

fn one(r: u8, amount: i64) -> [i64; RESOURCES] {
    let mut c = [0i64; RESOURCES];
    c[r as usize] = amount;
    c
}

/// Runs `entry` with `args`. All or nothing: on any refusal the caller's
/// copies are left as they were (the run works on clones).
pub fn run_entry_v1(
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
    if args.len() != e.args.len() {
        return Err(ExtError::ArgCount);
    }
    if args
        .iter()
        .zip(&e.args)
        .any(|(v, s)| *v < s.min || *v > s.max)
    {
        return Err(ExtError::ArgBounds);
    }
    if inst.fields.len() != m.fields.len() {
        return Err(ExtError::FieldBounds);
    }
    let before = holding.stock_at(now_ts);
    let mut st = inst.clone();
    let mut h = holding.clone();
    let mut burned = [0i64; RESOURCES];
    let mut spent = [0i64; RESOURCES];
    let mut events = Vec::new();
    for op in &e.ops {
        match op {
            Op::Require(c, a, b) => {
                if !c.holds(eval(a, args, &st, now_ts), eval(b, args, &st, now_ts)) {
                    return Err(ExtError::RequireFailed);
                }
            }
            Op::Set(f, x) | Op::Add(f, x) => {
                let i = *f as usize;
                let v = eval(x, args, &st, now_ts);
                let nv = match op {
                    Op::Set(..) => v,
                    _ => st.fields[i].checked_add(v).ok_or(ExtError::Overflow)?,
                };
                let spec = m.fields[i];
                if nv < spec.min || nv > spec.max {
                    return Err(ExtError::FieldBounds);
                }
                st.fields[i] = nv;
            }
            Op::Pay(r, x) | Op::Burn(r, x) => {
                let ri = *r as usize;
                let amt = eval(x, args, &st, now_ts);
                if amt < 0 {
                    return Err(ExtError::NegativeAmount);
                }
                spent[ri] = spent[ri].checked_add(amt).ok_or(ExtError::Overflow)?;
                if spent[ri] > m.pay_cap[ri] {
                    return Err(ExtError::PayCap);
                }
                h.pay(now_ts, &one(*r, amt)).map_err(holding_err)?;
                if matches!(op, Op::Pay(..)) {
                    st.escrow[ri] = st.escrow[ri].checked_add(amt).ok_or(ExtError::Overflow)?;
                } else {
                    burned[ri] += amt;
                }
            }
            Op::Refund(r, x) => {
                let ri = *r as usize;
                let amt = eval(x, args, &st, now_ts);
                if amt < 0 {
                    return Err(ExtError::NegativeAmount);
                }
                if st.escrow[ri] < amt {
                    return Err(ExtError::EscrowInsufficient);
                }
                st.escrow[ri] -= amt;
                h.credit(now_ts, Resource::ALL[ri], amt)
                    .map_err(holding_err)?;
            }
            Op::Emit(c) => events.push(*c),
        }
    }
    // A run with no core effect still settles the Holding to `now_ts`
    // (the same view `stock_at` gives), so the delta below is the effect's.
    h.settle(now_ts).map_err(holding_err)?;
    let after = h.stock_at(now_ts);
    let holding_delta = core::array::from_fn(|r| after[r] - before[r]);
    let escrow_delta = core::array::from_fn(|r| st.escrow[r] - inst.escrow[r]);
    st.seq = inst.seq.checked_add(1).ok_or(ExtError::Overflow)?;
    Ok(Outcome {
        instance: st,
        holding: h,
        holding_delta,
        escrow_delta,
        burned,
        spent,
        events,
    })
}
