//! ⑪(b) slice 2 (plan docs/design/extensions/item11b-plan.md §6.2): the
//! prototype's `exec::run_entry` is a wrapper of the rules kernel's
//! `frontier::effects::run`, the ONE interpreter. Checked here against the
//! prototype's own interpreter as it was before (`oracle::run_entry_v1`,
//! test-only): every output (instance, Holding, deltas, `spent`, events) and
//! every refusal's name must be the same, including entries that `Emit`.
//! The one intended difference: an entry that names `Burn` is refused
//! (`NotInSlice`, owner Q-11B-2 = A, no Burn port) and moves nothing.
//! Host only, no key, deterministic.

mod common;
mod oracle;

use common::{call, world, AUTHOR_A, BELL, B_CITIZEN, B_WALLET, T0};
use oracle::run_entry_v1;
use permutation_rules::frontier::holding::{Holding, Resource, RESOURCES};
use wylls_ext_kernel::examples::{self, FULFIL, PLEDGE, W};
use wylls_ext_kernel::exec::{run_entry, Instance, Outcome};
use wylls_ext_kernel::manifest::{ArgSpec, Cmp, Entry, Field, Manifest, Op, Operand};
use wylls_ext_kernel::ExtError;

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn range(&mut self, lo: i64, hi: i64) -> i64 {
        lo + (self.next() % ((hi - lo + 1) as u64)) as i64
    }
}

fn wood(milli: i64) -> Holding {
    let mut h = Holding::found(T0, 0, 1);
    h.credit(T0, Resource::Wood, milli).unwrap();
    h
}

/// Both interpreters from the same state: the same result, field for field.
fn same(
    m: &Manifest,
    entry: u8,
    args: &[i64],
    t: i64,
    i: &Instance,
    h: &Holding,
) -> Result<Outcome, ExtError> {
    let p = run_entry(m, entry, args, t, i, h);
    let q = run_entry_v1(m, entry, args, t, i, h);
    assert_eq!(p, q, "entry {entry} args {args:?} at {t}");
    p
}

/// The full watch-vow (with its Emit ops) over every 5-call history from a
/// menu of pledges, fulfils and out-of-range calls: the wrapper and the old
/// interpreter agree on everything, events included.
#[test]
fn the_wrapper_is_the_old_interpreter_on_every_short_watch_vow_history() {
    let m = examples::watch_vow([0xa1; 32]);
    m.validate().unwrap();
    let h0 = wood(25_000);
    let menu: [(u8, &[i64]); 4] = [
        (PLEDGE, &[5_000, 1]),
        (PLEDGE, &[20_000, 3]),
        (FULFIL, &[]),
        (PLEDGE, &[999, 1]),
    ];
    let (mut ok, mut err, mut events) = (0, 0, 0);
    for n in 0..4u32.pow(5) {
        let (mut i, mut h) = (Instance::fresh(&m), h0.clone());
        for step in 0..5 {
            let (entry, args) = menu[((n >> (2 * step)) & 3) as usize];
            let t = T0 + (step as i64 + 1) * 2 * BELL;
            match same(&m, entry, args, t, &i, &h) {
                Ok(o) => {
                    assert_eq!(o.events.len(), 1, "one Emit per entry");
                    events += o.events.len();
                    (i, h) = (o.instance, o.holding);
                    ok += 1;
                }
                Err(_) => err += 1,
            }
        }
    }
    assert!(
        ok > 1_000 && err > 1_000 && events == ok,
        "{ok} {err} {events}"
    );
}

fn operand(r: &mut Rng, nargs: usize, nfields: usize) -> Operand {
    loop {
        match r.below(5) {
            0 => return Operand::Const(r.range(-5_000, 30_000)),
            1 if nargs > 0 => return Operand::Arg(r.below(nargs as u64) as u8),
            2 if nfields > 0 => return Operand::Field(r.below(nfields as u64) as u8),
            3 => return Operand::NowBell,
            4 => return Operand::Escrow(r.below(3) as u8),
            _ => {}
        }
    }
}

/// Random manifests over the whole prototype vocabulary (Emit and Burn
/// too), random calls: the same result everywhere but on a Burn entry.
#[test]
fn random_manifests_with_emit_and_burn() {
    let (mut same_ok, mut same_err, mut burn_refused, mut with_events) = (0, 0, 0, 0);
    for seed in 1..=2_000u64 {
        let mut r = Rng(0x2545_f491_4f6c_dd1d ^ (seed * 0x9e37_79b9));
        let mut m = examples::watch_vow([0x5b; 32]);
        let nfields = r.range(0, 3) as usize;
        m.fields = (0..nfields)
            .map(|_| Field {
                min: -10_000,
                max: 30_000,
                init: r.range(0, 5) * 1_000,
            })
            .collect();
        m.pay_cap = [0; RESOURCES];
        for res in 0..3 {
            m.pay_cap[res] = r.range(0, 30) * 1_000;
        }
        m.entries = (0..r.range(1, 3) as u8)
            .map(|id| {
                let nargs = r.range(0, 2) as usize;
                let args = (0..nargs)
                    .map(|_| ArgSpec {
                        min: 0,
                        max: r.range(0, 20) * 1_000,
                    })
                    .collect();
                let ops = (0..r.range(1, 7))
                    .map(|_| {
                        let res = r.below(3) as u8;
                        let x = operand(&mut r, nargs, nfields);
                        match r.below(9) {
                            0 => Op::Require(
                                [Cmp::Eq, Cmp::Ne, Cmp::Lt, Cmp::Le, Cmp::Gt, Cmp::Ge]
                                    [r.below(6) as usize],
                                x,
                                operand(&mut r, nargs, nfields),
                            ),
                            1 if nfields > 0 => Op::Set(r.below(nfields as u64) as u8, x),
                            2 if nfields > 0 => Op::Add(r.below(nfields as u64) as u8, x),
                            3 | 4 => Op::Pay(res, x),
                            5 => Op::Refund(res, x),
                            6 | 7 => Op::Emit(r.below(256) as u8),
                            _ if r.below(4) == 0 => Op::Burn(res, x),
                            _ => Op::Refund(res, x),
                        }
                    })
                    .collect();
                Entry { id, args, ops }
            })
            .collect();
        if m.validate().is_err() {
            continue;
        }
        let mut h = Holding::found(T0, 0, 1);
        for res in 0..3 {
            h.credit(T0, Resource::ALL[res], r.range(0, 40) * 1_000)
                .unwrap();
        }
        let mut i = Instance::fresh(&m);
        let mut t = T0;
        for _ in 0..10 {
            t += r.range(0, 2) * BELL + r.range(0, BELL - 1);
            let e = &m.entries[r.below(m.entries.len() as u64) as usize];
            let args: Vec<i64> = e.args.iter().map(|a| r.range(a.min, a.max)).collect();
            if e.ops.iter().any(|op| matches!(op, Op::Burn(..))) {
                let got = run_entry(&m, e.id, &args, t, &i, &h);
                assert_eq!(got, Err(ExtError::NotInSlice), "seed {seed}");
                burn_refused += 1;
                continue;
            }
            match same(&m, e.id, &args, t, &i, &h) {
                Ok(o) => {
                    let want: Vec<u8> = e
                        .ops
                        .iter()
                        .filter_map(|op| match op {
                            Op::Emit(c) => Some(*c),
                            _ => None,
                        })
                        .collect();
                    assert_eq!(o.events, want, "seed {seed}: events in order");
                    with_events += !want.is_empty() as u32;
                    (i, h) = (o.instance, o.holding);
                    same_ok += 1;
                }
                Err(_) => same_err += 1,
            }
        }
    }
    assert!(
        same_ok > 1_000 && same_err > 1_000 && burn_refused > 100 && with_events > 500,
        "{same_ok} {same_err} {burn_refused} {with_events}"
    );
    eprintln!("ok {same_ok} err {same_err} burn refused {burn_refused} with events {with_events}");
}

/// `spent` (what grants cap) is the sum of the Locks, not the escrow's net
/// change: a call that locks 5,000 and releases 3,000 has spent 5,000.
#[test]
fn spent_counts_every_lock_even_when_released_in_the_same_call() {
    let mut m = examples::watch_vow([0xa1; 32]);
    m.entries = vec![Entry {
        id: 0,
        args: vec![],
        ops: vec![
            Op::Pay(W, Operand::Const(5_000)),
            Op::Refund(W, Operand::Const(3_000)),
        ],
    }];
    m.validate().unwrap();
    let o = same(&m, 0, &[], T0, &Instance::fresh(&m), &wood(10_000)).unwrap();
    assert_eq!(o.spent[W as usize], 5_000);
    assert_eq!(o.escrow_delta[W as usize], 2_000);
    assert_eq!(o.holding_delta[W as usize], -2_000);
}

/// Burn: the old interpreter burnt; the wrapper refuses before any op, the
/// host keeps the world as it was, and a closed instance is refused first.
#[test]
fn burn_is_refused_and_moves_nothing() {
    let m = examples::wood_offering(AUTHOR_A);
    m.validate().unwrap();
    let (i, h) = (Instance::fresh(&m), wood(10_000));
    let old = run_entry_v1(&m, 0, &[], T0, &i, &h).unwrap();
    assert_eq!(old.burned[W as usize], 5_000, "the prototype used to burn");
    assert_eq!(run_entry(&m, 0, &[], T0, &i, &h), Err(ExtError::NotInSlice));
    assert_eq!(ExtError::NotInSlice.name(), "NotInSlice");
    let mut closed = i.clone();
    closed.closed = true;
    assert_eq!(
        run_entry(&m, 0, &[], T0, &closed, &h),
        Err(ExtError::InstanceClosed)
    );

    let mut host = world();
    let id = host
        .registry
        .publish(&m.author, &m.encode(), None, T0)
        .unwrap();
    host.set_grant(&B_WALLET, common::grant(B_CITIZEN, id, 10_000, 15_000))
        .unwrap();
    let before = host.clone();
    assert_eq!(
        host.call(&call(id, 0, &[], 0, T0 + BELL)).err(),
        Some(ExtError::NotInSlice)
    );
    assert_eq!(host.instances, before.instances);
    assert_eq!(host.log, before.log);
    for (k, h) in &before.holdings {
        assert_eq!(host.holdings[k].holding, h.holding);
    }
}
