//! The new version: where the records come from is written down, and what the keeper has judged.
use findex::{Archive, ObservedSource};
use keeper_core::beacon;
use keeper_core::health;
use keeper_core::journal::Journal;

pub fn observe(a: &mut Archive) {
    a.observe_source(Some(&ObservedSource {
        source: "rpc_poll".into(),
        program_configured: Some("program".into()),
        commitment_requested: Some("finalized".into()),
    }));
}

pub fn journal(j: &Journal) {
    j.set_cursor(health::SAMPLES_CURSOR, "samples").unwrap();
    j.set_cursor(health::JUDGED_CURSOR, "1700000000").unwrap();
    // (final commit: from which turn on there is rent; the old version in between leaves it as it is)
    let step: u32 = std::env::var("BF_STEP").unwrap().parse().unwrap();
    let had = j.cursor(beacon::RENT_FROM).unwrap();
    assert_eq!(had, (step > 2).then(|| (step - 2).to_string()));
    j.set_cursor(beacon::RENT_FROM, &step.to_string()).unwrap();
    println!("BF {step}: rent-from: {had:?} found");
}
