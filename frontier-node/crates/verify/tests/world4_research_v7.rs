//! world4-research-driver: V7 and world 4's research. `playable-world4-research.json.gz` is the whole-season archive of
//! `stack` operator_playable P18 on WORLD 4 (`OPERATOR_TERRITORY_WORLD4=1`, the world-4 devnet `.so` 316a560d, the
//! operator's research start + V2 switch, keeper A's `research` role; evidence/world4-research-driver/p18w4), judged at
//! the end of its territory phase. Keeper A's WideResearchApply (0xDC op 16) writes a legacy Holding and logs its
//! owner-action record as a HARVEST (`proc/wide_research.rs write_village`); V0 judges the research ops outside ABI v2
//! (UNVERIFIABLE). V7 counted that record against zero Harvest/Build/Train instructions and FAILed four honest applies
//! (`HoldingReplayMismatch`). Now such a record is the unmodelled instruction's: UNVERIFIABLE, never a FAIL.
#![cfg(feature = "playable-lane")]

mod common;

use verify_core::Severity;

const FIXTURE: &str = "playable-world4-research.json.gz";

#[test]
fn keeper_a_research_applies_are_unmodelled_never_a_v7_fail() {
    let rep = verify_core::verify(&common::fixture(FIXTURE));
    let fails: Vec<String> = rep
        .findings
        .iter()
        .filter(|f| f.fail())
        .map(|f| format!("{} {} {} | {}", f.check, f.code, f.entity, f.detail))
        .collect();
    assert!(fails.is_empty(), "{fails:#?}");
    let unmodelled: Vec<_> = rep
        .findings
        .iter()
        .filter(|f| {
            f.check == "V7"
                && f.severity == Severity::Unverifiable
                && f.code == "UnverifiedInstruction"
                && f.detail
                    .contains("owner-action record's Holding was written by")
        })
        .collect();
    // the four first-touch applies of the run (the test participant's first home, the page's rim home and wide village, a captor's home)
    assert_eq!(unmodelled.len(), 4, "{unmodelled:#?}");
    assert!(
        unmodelled
            .iter()
            .all(|f| f.detail.contains("a research instruction")),
        "{unmodelled:#?}"
    );
}
