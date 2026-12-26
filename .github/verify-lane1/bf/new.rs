//! The new version: where the records come from is written down, and what the keeper has judged.
use findex::{Archive, ObservedSource};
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
}
