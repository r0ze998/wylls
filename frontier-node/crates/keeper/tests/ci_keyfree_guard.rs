//! fix-ci-keeper-filter: guard for the PR CI filter `ci_keyfree::`.
//!
//! test-gaps-60 found that none of the keeper lib tests #571
//! (keeper-skip-fix) and #600 (keeper-stall2) added ran in PR CI: their
//! names matched none of the prefixes `tg6_ fkc_ v290_ test_gaps_6_`, and
//! they built their keeper with the drand test key (`FakeDrand`) or the
//! seed-derived `payers()`, which PR CI may not run (key-free rule,
//! docs/ci/KEY-FREE-CI.ja.md). They now live, key-free, in modules named
//! `ci_keyfree` (`beacon::tests::ci_keyfree`, `engine::tests::ci_keyfree`,
//! `play::w6t_tests::ci_keyfree`), and ci.yml runs
//! `cargo test -p keeper --lib -- ci_keyfree::` (with and without
//! `playable-lane`), then `scripts/ci/cargo-test-count.py` fails the step
//! when fewer than `SELECTED.len()` tests ran or any failed.
//!
//! This test reads the source (no key, no build of the tests themselves)
//! and fails when
//! - the tests in the `ci_keyfree` modules are not exactly `SELECTED`
//!   (a new one must be reviewed, listed here and the CI minimum raised),
//! - a `ci_keyfree` module, or a helper outside it that its tests call,
//!   names a key path (the `key_free_send_pass` list plus `drand.key`), or
//! - any other `mod` in `src/` contains `ci_keyfree` (cargo's filter is a
//!   substring match on the full test path: `mod not_ci_keyfree` would run
//!   in PR CI without this review), or a `ci_keyfree` module sits anywhere
//!   but the three places above.

use std::path::Path;

/// Every lib test `-- ci_keyfree::` selects (module path as `cargo test`
/// prints it). ci.yml's `--min` must equal this length.
const SELECTED: [&str; 25] = [
    "beacon::tests::ci_keyfree::a_late_anchor_gets_its_seed_when_it_can_be_archived",
    "beacon::tests::ci_keyfree::a_combined_anchor_takes_the_rent_of_what_is_missing",
    "beacon::tests::ci_keyfree::a_turn_is_posted_when_all_its_anchors_are",
    "beacon::tests::ci_keyfree::backfill_posts_missing_anchors_behind_the_window",
    "beacon::tests::ci_keyfree::multi_keys_parse",
    "beacon::tests::ci_keyfree::backfill_is_bounded_per_tick",
    "beacon::tests::ci_keyfree::a_catch_up_goes_in_steps_after_the_feed",
    "beacon::tests::ci_keyfree::a_slow_pass_posts_no_anchor_before_the_feed",
    "beacon::tests::ci_keyfree::no_more_windows_are_opened_than_can_be_served",
    "beacon::tests::ci_keyfree::an_anchor_that_landed_late_is_said",
    "beacon::tests::ci_keyfree::a_seed_behind_the_window_is_posted_once_it_is_asked_for",
    "beacon::tests::ci_keyfree::refused_anchors_hold_no_later_bell_back",
    "beacon::tests::ci_keyfree::old_seeds_are_posted_in_steps_and_the_ones_waited_for_first",
    "beacon::tests::ci_keyfree::a_seed_still_to_be_posted_is_not_searched_for",
    "engine::tests::ci_keyfree::game_writes_go_first_and_housekeeping_is_capped_per_call",
    "engine::tests::ci_keyfree::armies_go_home_after_what_a_turn_waits_for",
    "engine::tests::ci_keyfree::a_landing_the_feed_saw_ends_the_write_without_a_status_read",
    "engine::tests::ci_keyfree::an_adopted_orphan_the_feed_saw_is_settled_without_rpc",
    "play::w6t_tests::ci_keyfree::a_missing_old_anchor_is_asked_for_and_the_run_is_read_at_once",
    "play::w6t_tests::ci_keyfree::a_skip_the_province_resolved_past_is_dropped_and_the_next_planned",
    "play::w6t_tests::ci_keyfree::a_reveals_deadline_follows_the_slots_the_cluster_makes",
    "play::w6t_tests::ci_keyfree::packed_skips_fit_the_wire_and_the_log",
    "play::w6t_tests::ci_keyfree::quiet_provinces_of_a_region_share_a_transaction",
    "play::w6t_tests::ci_keyfree::stale_progress_keys",
    "play::w6t_tests::ci_keyfree::the_arrival_days_of_every_due_province_are_one_read",
];

/// (file, enclosing test module line, module path prefix).
const PLACES: [(&str, &str, &str); 3] = [
    ("beacon.rs", "mod tests {", "beacon::tests::ci_keyfree::"),
    ("engine.rs", "mod tests {", "engine::tests::ci_keyfree::"),
    (
        "play.rs",
        "mod w6t_tests {",
        "play::w6t_tests::ci_keyfree::",
    ),
];

/// Helpers outside the modules that their tests call (file, fn line).
const HELPERS: [(&str, &str); 3] = [
    ("engine.rs", "fn key_free_payers"),
    ("engine.rs", "fn spec(key"),
    ("play.rs", "fn program()"),
];

const KEY_PATHS: [&str; 11] = [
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
    "drand.key",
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

/// The item whose line starts (after indentation) with `head`: from that
/// line to the first line closing it (`}` at the same indentation).
fn body<'a>(s: &'a str, head: &str) -> &'a str {
    let at = s
        .match_indices(head)
        .map(|(i, _)| i)
        .find(|&i| {
            let ls = s[..i].rfind('\n').map_or(0, |j| j + 1);
            s[ls..i].trim().is_empty()
        })
        .unwrap_or_else(|| panic!("{head} not found"));
    let line_start = s[..at].rfind('\n').map_or(0, |i| i + 1);
    let indent = at - line_start;
    let close = format!("\n{}}}\n", " ".repeat(indent));
    let end = s[at..]
        .find(&close)
        .unwrap_or_else(|| panic!("{head}: no end"))
        + at;
    &s[at..end]
}

/// The test fns of `b` (a fn whose previous non-doc, non-blank line is a
/// `#[test]` / `#[tokio::test…]` attribute), in source order.
fn tests_in(b: &str) -> Vec<String> {
    let lines: Vec<&str> = b.lines().collect();
    let mut out = vec![];
    for (i, line) in lines.iter().enumerate() {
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
        let attr = lines[..i]
            .iter()
            .rev()
            .map(|l| l.trim())
            .find(|l| !l.is_empty() && !l.starts_with("///"))
            .unwrap_or("");
        if attr.starts_with("#[test]") || attr.starts_with("#[tokio::test") {
            out.push(name);
        }
    }
    out
}

#[test]
fn ci_keyfree_modules_hold_exactly_the_reviewed_key_free_tests() {
    let mut got = vec![];
    for (file, outer, prefix) in PLACES {
        let s = src(file);
        assert!(
            body(&s, outer).contains("\n    mod ci_keyfree {"),
            "{file}: ci_keyfree is not inside `{outer}`"
        );
        let m = body(&s, "mod ci_keyfree {");
        for name in tests_in(m) {
            got.push(format!("{prefix}{name}"));
        }
        for k in KEY_PATHS {
            assert!(!uses(m, k), "{prefix}: the module uses a key path `{k}`");
        }
    }
    let mut want: Vec<String> = SELECTED.iter().map(|s| s.to_string()).collect();
    got.sort();
    want.sort();
    assert_eq!(
        got, want,
        "the ci_keyfree tests changed: review them (key-free?), list them in SELECTED and raise ci.yml's --min"
    );
    for (file, head) in HELPERS {
        let s = src(file);
        let b = body(&s, head);
        for k in KEY_PATHS {
            assert!(!uses(b, k), "helper {file} `{head}` uses a key path `{k}`");
        }
    }
}

/// Every `.rs` file under `dir`, relative to `src/` (`care.rs`, `a/b.rs`).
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

#[test]
fn no_other_module_matches_the_ci_filter() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut files = vec![];
    src_files(&root, "", &mut files);
    let mut seen = vec![];
    let mut bad = vec![];
    for f in &files {
        let s = src(f);
        for (n, line) in s.lines().enumerate() {
            let t = line.trim_start();
            let t = t.strip_prefix("pub(crate) ").unwrap_or(t);
            let t = t.strip_prefix("pub ").unwrap_or(t);
            let Some(rest) = t.strip_prefix("mod ") else {
                continue;
            };
            let name: String = rest
                .chars()
                .take_while(|c| c.is_alphanumeric() || *c == '_')
                .collect();
            if !name.contains("ci_keyfree") {
                continue;
            }
            if name == "ci_keyfree" && PLACES.iter().any(|(pf, _, _)| *pf == f.as_str()) {
                seen.push(f.clone());
            } else {
                bad.push(format!("{f}:{}: mod {name}", n + 1));
            }
        }
    }
    assert!(
        bad.is_empty(),
        "unreviewed modules under the CI filter: {bad:?}"
    );
    seen.sort();
    let mut want: Vec<String> = PLACES.iter().map(|(f, _, _)| f.to_string()).collect();
    want.sort();
    assert_eq!(seen, want, "one ci_keyfree module in each of {want:?}");
}

/// The guard's own reader: a test fn counts, a helper fn does not.
#[test]
fn tests_in_counts_only_test_fns() {
    let b = "mod ci_keyfree {\n    #[test]\n    fn a() {}\n\n    /// doc\n    #[tokio::test]\n    async fn b() {}\n\n    fn helper() {}\n}\n";
    assert_eq!(tests_in(b), vec!["a".to_string(), "b".to_string()]);
    assert!(uses("let p = payers();", "payers()"));
    assert!(!uses("let p = key_free_payers();", "payers()"));
}
