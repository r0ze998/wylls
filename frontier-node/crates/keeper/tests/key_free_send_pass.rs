//! keeper-test-seam: guard for the PR CI filter `tg6_ fkc_ v290_ test_gaps_6_`.
//!
//! PR CI runs the keeper lib tests whose names start with those prefixes
//! (ci.yml, "Keeper playable lane" and "Frontier M1 off-chain workspace").
//! They must stay key-free: payers from `testkit::FakeSigner`
//! (`Keeper::with_payer_keys` / `testkit::fake_payers`), drand from
//! `testkit::PublicDrand`. This test reads the source (no build of the
//! tests themselves, no key) and fails when
//! - the set of tests the filter selects changes (a new test under one of
//!   the prefixes must be reviewed and listed here), or
//! - a selected test, or a helper it builds its keeper or payers with, uses
//!   a key path: `Payers::new`, `Payers::with_budgets(`, `payers()` (the
//!   seed-derived engine helper), `Keeper::new(`, `FakeDrand`, `Keypair`,
//!   `derive(`, `TestKey`, `set_claim_key`, or
//! - (verify-pr296) any other `fn` or `mod` anywhere in `src/` contains a
//!   prefix: cargo's filter is a substring match on the full test path, so
//!   such an item would run in PR CI without this review.

use std::path::Path;

const PREFIXES: [&str; 4] = ["tg6_", "fkc_", "v290_", "test_gaps_6_"];

/// Every lib test the filter selects (module path as `cargo test` prints it).
const SELECTED: [&str; 146] = [
    "engine::tests::tg6_hundred_send_pass_refreshes_every_16_sends",
    "engine::tests::tg6_send_pass_refreshes_after_15_seconds",
    "engine::tests::tg6_sent_reveal_requests_32000_cu_per_lane",
    "tests::fkc_long_first_tick_tops_up_payers_within_two_minutes",
    "tests::fkc_stuck_care_rows_from_a_previous_process_settle_after_restart",
    "tests::fkc_plain_rotation_reaches_few_care_rows",
    "tests::fkc_drained_payer_produces_no_sends",
    "tests::fkc_proven_dropped_care_tops_up_in_the_same_tick_before_the_feed",
    "tests::v290_first_tick_after_start_keeps_the_rent_reserve",
    "tests::v290_care_only_poll_keeps_the_other_orphans",
    "tests::v290_payer_short_of_the_real_fee_signs_nothing",
    "tests::test_gaps_6_restart_with_a_dropped_care_transfer_tops_up_again",
    "tests::test_gaps_6_first_tick_care_is_sent_in_that_tick",
    "tests::test_gaps_6_proven_dropped_care_does_not_cost_a_whole_tick",
    "tests::test_gaps_6_care_top_ups_go_out_before_the_feed_pull",
    // loud-keeper: what the keeper says about its money and its pace
    "health::tests::fkc_health_spending_is_what_the_balances_fell_by",
    "health::tests::fkc_health_a_deposit_does_not_hide_the_spending_and_returned_rent_lowers_it",
    "health::tests::fkc_health_samples_keep_a_day_and_survive_a_restart",
    "health::tests::fkc_health_days_left_count_the_rent_a_young_world_still_locks",
    "health::tests::fkc_health_a_world_whose_floors_ask_for_more_than_it_has_is_critical_at_once",
    "health::tests::fkc_health_levels_warn_well_before_the_money_is_gone",
    "health::tests::fkc_health_unpaid_writes_are_empty_when_no_top_up_can_come_or_none_came",
    "health::tests::fkc_health_one_line_a_turn_and_one_at_every_change",
    "health::tests::fkc_health_the_seasons_end_counts",
    "health::tests::fkc_health_another_user_can_read_the_file",
    "health::tests::fkc_health_the_file_is_whole_and_names_no_wallet",
    "tests::fkc_loud_short_money_is_said_before_the_first_write",
    "tests::fkc_loud_unpaid_writes_are_said_until_money_comes",
    "tests::fkc_loud_settled_turns_and_the_lag_are_said_every_turn",
    "tests::fkc_loud_during_a_long_first_tick",
    "tests::fkc_loud_during_a_long_send_pass",
    "engine::tests::fkc_loud_a_long_send_pass_is_watched",
    "engine::tests::fkc_loud_a_write_held_for_an_answer_is_not_unpaid",
    "engine::tests::fkc_loud_a_write_left_out_is_not_unpaid_once_a_wallet_can_pay",
    "engine::tests::fkc_loud_the_claim_key_pays_for_more_than_one_claim",
    "health::tests::fkc_health_time_the_keeper_was_down_is_not_time_it_spent_little",
    "health::tests::fkc_health_a_node_a_little_behind_does_not_wipe_the_samples",
    "tests::fkc_loud_the_measured_spending_survives_a_restart",
    "tests::fkc_loud_check_funding_only_reads",
    "tests::fkc_loud_check_funding_counts_the_turns_behind",
    "tests::fkc_loud_the_rent_of_the_last_two_days_is_known",
    "health::tests::fkc_health_the_days_left_are_the_days_that_are_left",
    "health::tests::fkc_health_a_catch_up_does_not_look_cheap",
    "health::tests::fkc_health_the_turns_behind_are_paid_first",
    // keeper-reserve: a top-up reaches the writes that need it
    "health::tests::fkc_reserve_money_taken_out_is_not_money_spent",
    "health::tests::fkc_health_a_keeper_that_gets_nothing_done_says_why",
    "health::tests::fkc_health_a_lost_march_is_said_once",
    "health::tests::fkc_health_after_a_catch_up_the_days_count_until_the_rent_is_back",
    "health::tests::fkc_health_turns_nobody_has_looked_at_hold_their_rent_if_settled",
    "health::tests::fkc_health_what_an_anchor_gives_back",
    "health::tests::fkc_health_anchors_posted_ahead_are_not_what_a_turn_costs",
    "health::tests::fkc_health_one_march_that_breaks_the_rules_alarms_nobody",
    "front::tests::fkc_reserve_the_old_spare_was_the_archives_rent",
    "front::tests::fkc_reserve_every_write_kind_is_listed",
    "tests::fkc_reserve_money_sent_later_is_seen_without_a_restart",
    "tests::fkc_reserve_a_top_up_nobody_can_send_is_planned_again",
    "tests::fkc_reserve_a_march_is_revealed_while_any_wallet_can_pay",
    "tests::fkc_reserve_a_keeper_that_only_reveals_reads_the_rent",
    "tests::fkc_reserve_each_write_keeps_back_what_it_creates",
    "tests::fkc_reserve_only_the_first_archive_of_a_half_day_needs_a_full_wallet",
    "tests::fkc_reserve_money_on_its_way_is_not_missing",
    "tests::fkc_reserve_the_sweeps_of_a_restart_do_not_wait_for_the_feed",
    "tests::fkc_reserve_a_wallet_at_its_floor_can_pay",
    "tests::fkc_reserve_the_same_money_lasts_days_without_the_old_lines",
    "tests::fkc_marches_a_turn_opens_at_its_end_if_its_marches_are_known",
    "tests::fkc_marches_a_lost_anchor_goes_out_again_in_the_same_pass",
    "tests::fkc_pace_the_last_send_of_a_pass_posts_no_anchor",
    "tests::fkc_loud_passes_that_all_fail_are_said",
    "tests::fkc_loud_a_restart_is_no_reason_for_a_warning",
    "tests::fkc_marches_a_reveal_goes_on_after_a_restart",
    "tests::fkc_marches_open_windows_do_not_wait_for_other_anchors",
    "tests::fkc_marches_the_wide_land_asks_for_the_turn_it_waits_for",
    "tests::fkc_marches_a_failed_look_does_not_count_as_served",
    "tests::fkc_loud_a_lost_march_is_counted_by_one_process",
    "tests::fkc_loud_a_start_waits_for_its_node",
    "tests::fkc_marches_what_waits_for_a_late_anchor_asks_for_it_again",
    "tests::fkc_legacy_expired_care_requires_finalized_reconciliation",
    "tests::fkc_finalized_failed_care_requires_fresh_fee_balance_at_restart",
    // keeper-pace: the whole keeper against a model of the public node
    "pace::fkc_pace_67_provinces_are_settled_every_turn",
    "pace::fkc_pace_a_stop_of_100_turns_is_caught_up",
    "archive::tests::fkc_pace_an_archive_waits_until_it_is_full",
    "archive::tests::fkc_pace_a_pass_plans_few_archives",
    "archive::tests::fkc_pace_one_refused_close_does_not_hold_the_others",
    "archive::tests::fkc_pace_a_region_refused_for_good_takes_its_share_only",
    "play::reveal_secrecy_keyfree_tests::fkc_pace_a_march_past_its_reckoned_deadline_is_sent_again",
    "archive::tests::fkc_pace_eight_closes_fit_in_one_transaction",
    "archive::tests::fkc_pace_late_seeds_fill_the_archives_of_every_region",
    "archive::tests::fkc_rent_the_region_with_the_oldest_turn_goes_first",
    "pace::fkc_pace_wallets_filled_after_hours_open_no_window_in_vain",
    "pace::fkc_pace_a_catch_up_on_a_failing_node_loses_no_march",
    "pace::fkc_pace_the_keeper_finds_its_share_of_the_node",
    "engine::tests::fkc_pace_the_oldest_turn_of_each_duty_goes_first",
    "engine::tests::fkc_pace_a_dear_write_that_never_lands_is_planned_again",
    // keeper-marches: every march is revealed while its window is open
    "engine::tests::fkc_marches_the_window_that_closes_first_goes_first",
    "engine::tests::fkc_marches_what_stands_on_chain_is_not_sent_again",
    "engine::tests::fkc_marches_a_reveal_is_repeated_when_it_could_have_landed",
    "engine::tests::fkc_loud_sends_that_fail_are_remembered_until_one_works",
    "engine::tests::fkc_silent_a_write_seen_on_chain_before_its_status_counts",
    "engine::tests::fkc_silent_a_top_up_goes_out_once_while_its_fate_is_unknown",
    "reads::tests::fkc_marches_a_failed_read_is_made_again",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_the_marches_of_a_turn_are_read_together",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_only_open_windows_are_looked_at",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_of_one_nation_go_one_by_one_on_a_public_node",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_only_what_was_not_sent_is_missed_at_once",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_a_missing_anchor_is_asked_for_once_a_pass",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_a_wallet_that_is_short_costs_no_march",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_a_round_not_served_yet_is_waited_for",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_what_is_known_from_before_misses_no_march",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_the_marches_of_a_turn_are_settled_together",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_one_refused_too_often_counts_as_lost",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_one_the_program_refuses_is_said",
    "play::reveal_secrecy_keyfree_tests::fkc_marches_orders_nobody_can_open_are_said",
    "pace::fkc_pace_60_marches_a_turn_are_revealed_in_time",
    "pace::fkc_pace_a_stop_with_600_marches_in_the_air_loses_none",
    "pace::fkc_pace_a_keeper_that_dies_in_a_window_reveals_its_marches",
    "pace::fkc_pace_a_catch_up_in_which_the_keeper_dies_loses_no_march",
    "pace::fkc_pace_the_stored_history_comes_before_the_rest",
    "pace::fkc_pace_late_landings_lose_no_march",
    "pace::fkc_pace_open_windows_are_served_between_the_parts_of_a_pass",
    "pace::fkc_pace_a_keeper_of_anchors_alone_goes_on_after_a_restart",
    "pace::fkc_pace_a_late_anchor_is_seen_while_others_are_revealed",
    "pace::fkc_pace_the_rent_of_a_long_stop_comes_back",
    "pace::fkc_pace_a_catch_up_with_enough_money_raises_no_alarm",
    "pace::fkc_pace_a_purse_that_is_being_filled_is_not_empty",
    "expeditions::tests::fkc_exp_a_march_is_revealed_while_its_home_is_behind",
    "expeditions::tests::fkc_exp_marches_of_one_nation_take_their_places_in_order",
    "expeditions::tests::fkc_exp_the_four_places_go_to_the_four_largest",
    "expeditions::tests::fkc_exp_a_lost_reveal_goes_out_again",
    "expeditions::tests::fkc_exp_every_march_of_a_turn_is_revealed",
    "expeditions::tests::fkc_exp_every_march_has_its_turn",
    "expeditions::tests::fkc_exp_a_refused_reveal_leaves_the_other_steps",
    "expeditions::tests::fkc_exp_a_march_destroyed_at_its_origin_does_not_stop_its_destination",
    "expeditions::tests::fkc_exp_what_a_node_does_not_show_yet_is_waited_for",
    "expeditions::tests::fkc_exp_a_march_is_lost_when_its_window_closes",
    "expeditions::tests::fkc_exp_a_reveal_that_landed_is_remembered",
    "expeditions::tests::fkc_exp_the_next_march_from_a_village_starts_afresh",
    "expeditions::tests::fkc_exp_marches_of_one_nation_go_one_by_one_on_a_public_node",
    "expeditions::tests::fkc_exp_marches_are_counted_before_their_windows_open",
    "expeditions::tests::fkc_exp_a_step_not_supported_for_one_march_stops_that_march_only",
    "expeditions::tests::fkc_exp_a_destination_asks_for_the_turn_it_waits_for",
    "expeditions::tests::fkc_exp_a_wallet_that_is_short_costs_no_march",
    "expeditions::tests::fkc_exp_the_last_marches_of_a_season_are_revealed_after_its_end",
    "expeditions::tests::fkc_exp_a_place_opened_too_late_takes_no_march",
    "expeditions::tests::fkc_exp_a_round_not_served_yet_is_waited_for",
    "expeditions::tests::fkc_exp_the_record_of_the_last_march_is_not_kept",
    "expeditions::tests::fkc_exp_what_is_known_from_before_loses_no_march",
];

/// The files the selected tests live in and their module paths.
const FILES: [(&str, &str); 9] = [
    ("engine.rs", "engine::tests::"),
    ("lib.rs", "tests::"),
    ("health.rs", "health::tests::"),
    ("front.rs", "front::tests::"),
    ("pace.rs", "pace::"),
    ("archive.rs", "archive::tests::"),
    ("play.rs", "play::reveal_secrecy_keyfree_tests::"),
    ("expeditions.rs", "expeditions::tests::"),
    ("reads.rs", "reads::tests::"),
];

/// The file and the name of a test path (`health::tests::x` → `health.rs`,
/// `x`).
fn place(test: &str) -> (&'static str, &str) {
    let name = test.rsplit("::").next().unwrap();
    let module = &test[..test.len() - name.len()];
    let file = FILES
        .iter()
        .find(|(_, m)| *m == module)
        .map(|(f, _)| *f)
        .unwrap_or_else(|| panic!("{test}: its file is not in FILES"));
    (file, name)
}

/// Helpers the selected tests build their keeper or payers with.
const HELPERS: [(&str, &str); 7] = [
    ("engine.rs", "fn key_free_payers"),
    ("lib.rs", "pub fn keeper(port: CarePort"),
    ("lib.rs", "fn tg6_keeper(journal"),
    ("pace.rs", "fn keeper("),
    ("archive.rs", "async fn passes("),
    ("expeditions.rs", "fn new() -> World"),
    ("expeditions.rs", "fn depart(&mut self, n: u8"),
];

const KEY_PATHS: [&str; 10] = [
    "Payers::new",
    "Payers::with_budgets(",
    "payers()",
    "Keeper::new(",
    "FakeDrand",
    "Keypair",
    "derive(",
    "TestKey",
    "set_claim_key",
    "insecure_clone",
];

/// Whether `b` uses `key` as a path of its own (not the tail of a longer
/// name: `key_free_payers()` is not `payers()`).
fn uses(b: &str, key: &str) -> bool {
    b.match_indices(key).any(|(i, _)| {
        !b[..i]
            .chars()
            .next_back()
            .is_some_and(|c| c.is_alphanumeric() || c == '_')
    })
}

fn src(file: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("src").join(file))
        .unwrap_or_else(|e| panic!("{file}: {e}"))
}

/// The body of the item whose line contains `head`: from that line to the
/// first line closing it (`}` at the same indentation).
fn body<'a>(s: &'a str, head: &str) -> &'a str {
    let at = s.find(head).unwrap_or_else(|| panic!("{head} not found"));
    let line_start = s[..at].rfind('\n').map_or(0, |i| i + 1);
    let indent = s[line_start..].len() - s[line_start..].trim_start().len();
    let close = format!("\n{}}}\n", " ".repeat(indent));
    let end = s[at..]
        .find(&close)
        .unwrap_or_else(|| panic!("{head}: no end"))
        + at;
    &s[at..end]
}

/// `(module path, name)` of every test fn named with one of the prefixes.
fn selected(file: &str, module: &str) -> Vec<String> {
    let s = src(file);
    let mut out = vec![];
    for line in s.lines() {
        let t = line.trim_start();
        let Some(rest) = t
            .strip_prefix("async fn ")
            .or_else(|| t.strip_prefix("fn "))
        else {
            continue;
        };
        let name: String = rest
            .chars()
            .take_while(|c| c.is_alphanumeric() || *c == '_')
            .collect();
        if PREFIXES.iter().any(|p| name.starts_with(p)) {
            out.push(format!("{module}{name}"));
        }
    }
    out
}

#[test]
fn ci_filter_selects_exactly_the_reviewed_key_free_tests() {
    let got: Vec<String> = FILES.iter().flat_map(|(f, m)| selected(f, m)).collect();
    // Helpers under the prefixes (not tests) are allowed but are checked too.
    let helpers: Vec<String> = got
        .iter()
        .filter(|n| !SELECTED.contains(&n.as_str()))
        .cloned()
        .collect();
    for want in SELECTED {
        assert!(got.iter().any(|g| g == want), "{want} is not in the source");
    }
    for h in &helpers {
        let (file, name) = place(h);
        let s = src(file);
        let b = body(&s, &format!("fn {name}"));
        // A helper is never itself a test.
        let pre = &s[..s.find(&format!("fn {name}")).unwrap()];
        let last_attr = pre.rsplit('\n').nth(1).unwrap_or("");
        assert!(
            !last_attr.contains("test"),
            "{h}: a new test under a CI-filtered prefix; review it and list it in SELECTED"
        );
        for k in KEY_PATHS {
            assert!(!uses(b, k), "helper {h} uses a key path `{k}`");
        }
    }
}

/// Every `.rs` file under `src/`, relative to it (`care.rs`, `a/b.rs`).
fn src_files(dir: &Path, rel: &str, out: &mut Vec<String>) {
    let mut entries: Vec<_> = std::fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("{}: {e}", dir.display()))
        .map(|e| e.unwrap().path())
        .collect();
    entries.sort();
    for p in entries {
        let name = p.file_name().unwrap().to_str().unwrap().to_string();
        let r = if rel.is_empty() {
            name.clone()
        } else {
            format!("{rel}/{name}")
        };
        if p.is_dir() {
            src_files(&p, &r, out);
        } else if name.ends_with(".rs") {
            out.push(r);
        }
    }
}

/// verify-pr296: `cargo test -- tg6_ …` selects every test whose full path
/// CONTAINS a prefix, in any module of the lib, not only the names in
/// [`FILES`] that start with one. So no `fn` or `mod` anywhere in
/// `src/` may contain a prefix unless it is one of the names the two tests
/// above review (a key-deriving `care::tests::seeded_fkc_probe` would
/// otherwise run in PR CI unchecked).
#[test]
fn no_other_lib_item_matches_the_ci_filter() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut files = vec![];
    src_files(&root, "", &mut files);
    let mut bad = vec![];
    for f in &files {
        let s = src(f);
        for line in s.lines() {
            let t = line.trim_start();
            let t = t.strip_prefix("pub(crate) ").unwrap_or(t);
            let t = t.strip_prefix("pub ").unwrap_or(t);
            let (kind, rest) = if let Some(r) = t.strip_prefix("async fn ") {
                ("fn", r)
            } else if let Some(r) = t.strip_prefix("fn ") {
                ("fn", r)
            } else if let Some(r) = t.strip_prefix("mod ") {
                ("mod", r)
            } else {
                continue;
            };
            let name: String = rest
                .chars()
                .take_while(|c| c.is_alphanumeric() || *c == '_')
                .collect();
            if !PREFIXES.iter().any(|p| name.contains(p)) {
                continue;
            }
            // (reviewed by the two tests around this one)
            let ok = kind == "fn"
                && FILES.iter().any(|(file, m)| {
                    file == f && selected(file, m).contains(&format!("{m}{name}"))
                });
            if !ok {
                bad.push(format!("{f}: {kind} {name}"));
            }
        }
    }
    assert!(
        bad.is_empty(),
        "selected by the PR CI filter but not reviewed by this guard: {bad:?}"
    );
}

#[test]
fn selected_tests_and_their_helpers_use_no_key() {
    for t in SELECTED {
        let (file, name) = place(t);
        let s = src(file);
        let b = body(&s, &format!("fn {name}("));
        for k in KEY_PATHS {
            assert!(!uses(b, k), "{t} uses a key path `{k}`");
        }
    }
    for (file, head) in HELPERS {
        let s = src(file);
        let b = body(&s, head);
        for k in KEY_PATHS {
            assert!(!uses(b, k), "helper `{head}` uses a key path `{k}`");
        }
        assert!(
            b.contains("FakeSigner") || b.contains("fake_payers"),
            "helper `{head}` builds no fake signer"
        );
    }
    // The keeper type the Keeper-level tests run on.
    let lib = src("lib.rs");
    for ty in ["pub type FkcKeeper =", "type Tg6Keeper ="] {
        let at = lib.find(ty).unwrap_or_else(|| panic!("{ty} not found"));
        let decl = &lib[at..at + lib[at..].find(';').unwrap()];
        assert!(
            decl.contains("PublicDrand") && decl.contains("FakeSigner"),
            "{ty} is not key-free: {decl}"
        );
    }
}
