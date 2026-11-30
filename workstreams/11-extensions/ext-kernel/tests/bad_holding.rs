//! verify-pr363 F4: a Holding outside the kernel's invariants
//! (`Holding::check_consistent`) is refused as `BadHolding` (11 313) by a
//! call and by the core's exit, before anything settles it. The shape here
//! (one milli of dormant arms production and ore upkeep) is the one that
//! made `Holding::settle` loop before the fix.

mod common;

use common::T0;
use permutation_rules::frontier::arms::ARMS;
use permutation_rules::frontier::holding::{Holding, Resource, DORMANT_AFTER};
use wylls_ext_kernel::examples::{watch_vow, PLEDGE};
use wylls_ext_kernel::exec::{run_entry, run_withdraw, ExitReason, Instance};
use wylls_ext_kernel::ExtError;

fn good() -> Holding {
    let mut h = Holding::found(T0, 0, 1);
    h.credit(T0, Resource::Wood, 30_000).unwrap();
    h.credit(T0, Resource::Ore, 10_000).unwrap();
    h
}

fn f4() -> Holding {
    let mut h = good();
    h.production[ARMS as usize] = 1;
    h.upkeep[Resource::Ore as usize] = 5_000;
    h
}

#[test]
fn a_call_on_an_inconsistent_holding_is_refused() {
    let m = watch_vow([7; 32]);
    let i = Instance::fresh(&m);
    let t = T0 + DORMANT_AFTER + 3_600;
    assert!(run_entry(&m, PLEDGE, &[5_000, 6], t, &i, &good()).is_ok());
    assert_eq!(
        run_entry(&m, PLEDGE, &[5_000, 6], t, &i, &f4()),
        Err(ExtError::BadHolding)
    );
    assert_eq!(ExtError::BadHolding.code(), 11_313);
}

#[test]
fn the_exit_on_an_inconsistent_holding_is_refused() {
    let m = watch_vow([7; 32]);
    let mut i = Instance::fresh(&m);
    i.escrow[Resource::Wood as usize] = 5_000;
    let t = T0 + DORMANT_AFTER + 3_600;
    assert!(run_withdraw(t, ExitReason::Stopped, &i, &good()).is_ok());
    assert_eq!(
        run_withdraw(t, ExitReason::Stopped, &i, &f4()),
        Err(ExtError::BadHolding)
    );
}
