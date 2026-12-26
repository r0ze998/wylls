#!/usr/bin/env python3
"""Breaks one fix at a time and shows that the test made for it notices.

  mutate.py <checkout> --check           every text to break is there exactly once
  mutate.py <checkout> --list            the names
  mutate.py <checkout> --run <i> <n>     part i of n: break, build, run the tests, put back
  mutate.py <checkout> --only <a,b,…>    these, in the same way
  mutate.py <checkout> --break <name>    only break (for a look by hand)

One build for each, so that no test fails because of another breakage. Every test named must FAIL, and the crate must build.
(Never merged: a tool of the measurement branch.)
"""
import pathlib, re, subprocess, sys
K = "frontier-node/crates/keeper/src/"
PACE, HEALTH, LIB, ENG, EXP, READS, BEACON, ARCH, SEEDS, CARE, POOLS, PLAY = (
    "pace::", "health::tests::", "tests::", "engine::tests::", "expeditions::tests::", "reads::tests::", "beacon::tests::",
    "archive::tests::", "seeds::tests::", "care::tests::", "pools::tests::", "play::reveal_secrecy_keyfree_tests::")
B = []
def b(name, f, old, new, *tests, where="--lib"):
    B.append((name, f if "/" in f else K + f, old, new, tests, where))

# --- the money (reserve, loud) ---
b("mode", "health.rs", "        .and_then(|()| std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o644)))\n", "",
  "fkc_health_another_user_can_read_the_file")
b("claim", "pools.rs", "        v.extend(self.extra.iter().map(|k| k.pubkey()));\n", "", "fkc_loud_the_claim_key_pays_for_more_than_one_claim")
b("retain", "engine.rs",
  "        self.unpaid.retain(|k, need| {\n            self.pending\n                .get(k)\n                .is_some_and(|p| match p.spec.fixed_payer {\n                    Some(a) => !payers.can_pay(&a, *need),\n                    None => payers.draw_funded(p.spec.class, *need).is_none(),\n                })\n",
  "        self.unpaid.retain(|k, _| {\n            self.pending.contains_key(k)\n", "fkc_loud_a_write_left_out_is_not_unpaid_once_a_wallet_can_pay")
b("front", "archive.rs", "                engine.set_front(&key, 0);\n", "                let _ = &key;\n",
  "fkc_reserve_only_the_first_archive_of_a_half_day_needs_a_full_wallet")
b("rent", "lib.rs", "            self.follow_rent(slot).await;\n",
  "            if cfg.has_role(\"rings\") || cfg.has_role(\"beacon\") {\n                self.follow_rent(slot).await;\n            }\n",
  "fkc_reserve_a_keeper_that_only_reveals_reads_the_rent")
b("sweeps", "care.rs", "            if self.engine.care_unsent() {\n", "            if false && self.engine.care_unsent() {\n",
  "fkc_reserve_the_sweeps_of_a_restart_do_not_wait_for_the_feed")
b("transfer", "care.rs", "        engine.set_transfer(&key, tr.to, tr.lamports);\n", "        engine.set_front(&key, tr.lamports);\n",
  "fkc_reserve_money_on_its_way_is_not_missing")
b("borrow", "pools.rs", "            if class != Class::W {\n                return None;\n            }\n            self.draw_from(&self.delay.keys",
  "            if class != Class::W || true {\n                return None;\n            }\n            self.draw_from(&self.delay.keys",
  "fkc_reserve_a_march_is_revealed_while_any_wallet_can_pay")
b("taken", "health.rs", "            if a.run == b.run && own {\n", "            if a.run == b.run && (own || fell > 0) {\n",
  "fkc_reserve_money_taken_out_is_not_money_spent")
b("by_hours", "health.rs", "                turns += b.turns.saturating_sub(a.turns);\n", "                turns += (b.at - a.at).max(0) as u64 * 1_000 / 600;\n",
  "fkc_health_a_catch_up_does_not_look_cheap", "fkc_health_time_the_keeper_was_down_is_not_time_it_spent_little")
b("by_age", "health.rs", "        if self.samples.len() > SAMPLES {\n            self.samples.pop_front();\n        }\n",
  "        while self.samples.front().is_some_and(|x| x.at < s.at - 86_400) {\n            self.samples.pop_front();\n        }\n",
  "fkc_health_time_the_keeper_was_down_is_not_time_it_spent_little")
b("held", "health.rs", "                spent += fell - i128::from(b.posted.saturating_sub(a.posted));\n", "                spent += fell;\n",
  "fkc_health_anchors_posted_ahead_are_not_what_a_turn_costs")
b("gave", "health.rs", "                spent += i128::from(b.gave.saturating_sub(a.gave));\n", "", "fkc_health_anchors_posted_ahead_are_not_what_a_turn_costs")
b("late_fees", "health.rs", "        let late = fees.unwrap_or(0).max(FEES_PER_LATE_TURN);\n", "        let late = fees.unwrap_or(0);\n", "fkc_loud_check_funding_counts_the_turns_behind")
b("late_dear", "health.rs", "        let late = fees.unwrap_or(0).max(FEES_PER_LATE_TURN);\n", "        let late = FEES_PER_LATE_TURN;\n", "fkc_health_anchors_posted_ahead_are_not_what_a_turn_costs")
b("late_seeds", "health.rs", "        let gap = gap.saturating_add(seeded * seeds);\n", "", "fkc_loud_check_funding_counts_the_turns_behind")
b("gap", "health.rs", "        let rest = r.money.usable().checked_sub(gap);\n", "        let rest = r.money.usable().checked_sub(0 * gap);\n",
  "fkc_health_the_turns_behind_are_paid_first")
b("restart", "health.rs", "            (0, UNCOUNTED)\n", "            (0, 0 * UNCOUNTED)\n", "fkc_health_a_catch_up_does_not_look_cheap")

# --- the pace ---
b("dear", "engine.rs", "                if all_old {\n                    self.end_exhausted(k, journal, slot, report);\n                }\n", "",
  "fkc_pace_a_dear_write_that_never_lands_is_planned_again")
b("waited", "seeds.rs", "        self.waited.entry(k).or_insert(slot);\n        Ok(None)\n", "        Ok(None)\n", "a_seed_behind_the_window_is_posted_once_it_is_asked_for")
b("in_turns", "archive.rs", "        for batch in in_turns(due, |b| b.items[0].bell) {\n", "        for batch in due.into_values().flatten() {\n",
  "fkc_pace_a_region_refused_for_good_takes_its_share_only")
b("deadline", "play.rs", "            (\"reveal\", Outcome::Dead { reason, .. }) if reason == \"deadline\" => {}\n", "",
  "fkc_pace_a_march_past_its_reckoned_deadline_is_sent_again")
b("odd", "play.rs", "                self.odd = Some(x);\n", "                self.secs = Some(x);\n", "a_reveals_deadline_follows_the_slots_the_cluster_makes")
b("minute", "lib.rs", "const ANCHORS_FOR: std::time::Duration = std::time::Duration::from_secs(60);",
  "const ANCHORS_FOR: std::time::Duration = std::time::Duration::from_secs(3600);", "fkc_marches_open_windows_do_not_wait_for_other_anchors")
b("probe", "engine.rs", "                (often, member, last)\n", "                (0 * often, member, last)\n", "fkc_pace_a_region_refused_for_good_takes_its_share_only")
b("oldest", "engine.rs", "                    p.spec.bell,\n                    first,\n", "                    p.spec.bell.map(|b| 0 * b),\n                    first,\n",
  "fkc_pace_the_oldest_turn_of_each_duty_goes_first")
b("share", "frontier-node/crates/fclient/src/rpc.rs", "            learns: true,\n", "            learns: false,\n", "fkc_pace_the_keeper_finds_its_share_of_the_node")

# --- the marches ---
b("last_send", "lib.rs", "            !ANCHOR_KINDS.contains(&w.kind) && (w.class == Class::W || began.elapsed() < send_for)\n",
  "            w.class == Class::W || began.elapsed() < send_for\n", "fkc_pace_the_last_send_of_a_pass_posts_no_anchor")
b("full_reads", "beacon.rs", "        if self.wanted.is_empty() || self.room == 0 {\n", "        if self.wanted.is_empty() {\n",
  "backfill_is_bounded_per_tick")
b("seen_again", "beacon.rs", "            if there == named {\n                engine.cancel(&k, CancelReason::ChainStateObserved);\n            }\n", "",
  "fkc_marches_a_lost_anchor_goes_out_again_in_the_same_pass")
b("one_by_one", "beacon.rs", "pub const BACKFILL_AHEAD: u32 = 2 * LATE_BELLS as u32;\n", "pub const BACKFILL_AHEAD: u32 = LATE_BELLS as u32 / 2;\n",
  "backfill_posts_missing_anchors_behind_the_window")
b("stays_put", "beacon.rs", "                Some(b) => self.wanted.insert(r, b),\n", "                Some(_) => None,\n",
  "backfill_posts_missing_anchors_behind_the_window")
b("nothing_behind", "health.rs", "            None => w.genesis.is_some_and(|g| r.now < g).then_some(0),\n", "            None => Some(0),\n",
  "fkc_health_the_turns_behind_are_paid_first")
b("archive_capped", "engine.rs", "            let housekeeping = p.spec.class == Class::N;\n", "            let housekeeping = send_rank(p.spec.kind, p.spec.class) >= 3;\n",
  "game_writes_go_first_and_housekeeping_is_capped_per_call")
b("looked_at", "lib.rs", "        w.unread = 0..0; // (these are looked at now)\n", "", "fkc_loud_check_funding_counts_the_turns_behind")
b("tries", "reads.rs", "pub(crate) const READ_TRIES: u32 = 3;", "pub(crate) const READ_TRIES: u32 = 1;",
  "fkc_marches_a_failed_read_is_made_again", "fkc_marches_the_marches_of_a_turn_are_read_together")
b("answered", "reads.rs", "(matches!(e, PortError::Rpc { .. }) || began.elapsed() < READ_HUNG)", "(matches!(e, PortError::Rpc { .. }) && began.elapsed() < READ_HUNG || began.elapsed() < READ_HUNG)",
  "fkc_marches_a_failed_read_is_made_again")
b("one_group", "reads.rs", "    for part in keys.chunks(100) {\n", "    for part in keys.chunks(6) {\n", "fkc_marches_the_marches_of_a_turn_are_read_together")
b("all_windows", "play.rs", "            self.read_holdings(t, port, again, |k| open.contains(k))\n", "            self.read_holdings(t, port, again, |k| open.contains(k) || true)\n",
  "fkc_marches_only_open_windows_are_looked_at")
b("asked", "play.rs", "            last.is_some_and(|&s| t.polled() || t.slot < s + 2)\n", "            last.is_some_and(|&s| t.slot < s + 2)\n",
  "fkc_marches_a_missing_anchor_is_asked_for_once_a_pass")
b("nation", "play.rs", "                if t.polled() {\n                    break;\n                }\n", "", "fkc_marches_of_one_nation_go_one_by_one_on_a_public_node")
b("sent_missed", "play.rs", "                        if sent(k) || self.transits.get(k).is_some_and(|s| s.stands) {\n", "                        if false && sent(k) {\n",
  "fkc_marches_only_what_was_not_sent_is_missed_at_once")
b("closes_first", "engine.rs", "                    Class::W => p.spec.deadline_slot.unwrap_or(u64::MAX),\n", "                    Class::W => 0 * p.spec.deadline_slot.unwrap_or(0),\n",
  "fkc_marches_the_window_that_closes_first_goes_first")
b("stands_again", "engine.rs", "        self.seen && self.versions.iter()", "        false && self.versions.iter()", "fkc_marches_what_stands_on_chain_is_not_sent_again")
b("resend", "engine.rs", "        if w && self.params.w_resend_slots == 0 {\n            return false;\n        }\n", "        if w && self.params.w_resend_slots < 1_000 {\n            return false;\n        }\n",
  "fkc_marches_a_reveal_is_repeated_when_it_could_have_landed")
b("no_limit", "beacon.rs", "        let opens = self.opening == 0 || self.opening + self.marching(bell) <= OPEN_MARCHES;\n", "        let opens = self.opening == 0 || self.opening + self.marching(bell) <= 1_000 * OPEN_MARCHES;\n",
  "no_more_windows_are_opened_than_can_be_served")
b("turn_end", "lib.rs", "        let opens = ended.filter(|&b| self.opens_at_its_end(&season, b));\n", "        let opens = ended.filter(|&b| self.opens_at_its_end(&season, b) && b == u32::MAX);\n",
  "fkc_pace_67_provinces_are_settled_every_turn")
b("unknown", "lib.rs", "            && self.feed_from.is_some_and(|at| at >= left + FEED_AFTER)\n", "            && self.feed_from.is_some_and(|at| at >= left - 1_000_000)\n",
  "fkc_marches_a_turn_opens_at_its_end_if_its_marches_are_known")
b("anchor_once", "lib.rs", "        for kinds in [&ANCHOR_KINDS[..], &ANCHOR_KINDS[1..]] {\n", "        for kinds in [&ANCHOR_KINDS[..]] {\n",
  "fkc_marches_a_lost_anchor_goes_out_again_in_the_same_pass")
b("start_stale", "lib.rs", "                self.engine.care_settled_slot().unwrap_or(0),\n            )\n            .await\n            .map_err(|e| e.to_string())?;\n        // loud-keeper: the first word", "                0,\n            )\n            .await\n            .map_err(|e| e.to_string())?;\n        // loud-keeper: the first word", "fkc_finalized_failed_care_requires_fresh_fee_balance_at_restart", "fkc_legacy_expired_care_requires_finalized_reconciliation")
b("purse_filled", "health.rs", "        if fills > self.filled.0 {\n", "        if fills > self.filled.0 && r.now < 0 {\n", "fkc_health_unpaid_writes_are_empty_when_no_top_up_can_come_or_none_came")  # (the pace test notices it too, but only where writes wait longer than five minutes: nearly always)
b("purse_look", "health.rs", "const FILLED_FOR: i64 = 600;", "const FILLED_FOR: i64 = 60;", "fkc_health_unpaid_writes_are_empty_when_no_top_up_can_come_or_none_came")
b("purse_ever", "health.rs", "(!filling || waited >= FILLING_AT_MOST)", "!filling", "fkc_health_unpaid_writes_are_empty_when_no_top_up_can_come_or_none_came")
b("purse_words", "health.rs", "            if self.level != Level::Empty {\n", "            if self.unpaid_total() > 0 {\n", "fkc_health_unpaid_writes_are_empty_when_no_top_up_can_come_or_none_came")
b("refused_first", "health.rs", "pub const REFUSED_FEW: usize = 3;", "pub const REFUSED_FEW: usize = 1;", "fkc_health_one_march_that_breaks_the_rules_alarms_nobody")
b("refused_days", "health.rs", "const REFUSED_FOR: i64 = 3_600;", "const REFUSED_FOR: i64 = 360_000;", "fkc_health_one_march_that_breaks_the_rules_alarms_nobody")
b("refused_quiet", "health.rs", ".retain(|at| *at > last || r.now - at < REFUSED_FOR);", ".retain(|at| r.now - at < REFUSED_FOR || last > r.now);", "fkc_health_one_march_that_breaks_the_rules_alarms_nobody")
b("refused_wide", "health.rs", 'const REVEALS: [&str; 2] = ["reveal", "exp-reveal"];', 'const REVEALS: [&str; 2] = ["reveal", "reveal"];', "fkc_health_one_march_that_breaks_the_rules_alarms_nobody")
b("refused_again", "health.rs", "            self.refusals.clear();\n", "", "fkc_health_a_lost_march_is_said_once")
b("one_round", "lib.rs", "                if !(polled && more && served) || began.elapsed() >= WINDOWS_FOR {\n", "                if !(polled && more && served) || began.elapsed() < WINDOWS_FOR {\n",
  "fkc_pace_a_stop_with_600_marches_in_the_air_loses_none", "fkc_pace_a_catch_up_in_which_the_keeper_dies_loses_no_march")
b("one_look", "lib.rs", "            if !t.polled() || served || began.elapsed() >= MARCHES_FOR {\n", "            if !t.polled() || served || began.elapsed() < MARCHES_FOR {\n",
  "fkc_pace_60_marches_a_turn_are_revealed_in_time")
b("pass_reveals", "lib.rs", "        if self.waiting().keys().any(|&b| b < over) {\n", "        if self.waiting().keys().any(|&b| b < over && bell == 0) {\n",
  "fkc_pace_open_windows_are_served_between_the_parts_of_a_pass")

# --- a new process (marches) ---
b("left_open", "lib.rs", "            return self.left_open(&mut t, r).await;\n", "            return Ok(());\n", "fkc_pace_open_windows_are_served_between_the_parts_of_a_pass")
b("goes_on", "lib.rs", "                if checked.insert(a.object_key.clone()) && !self.goes_on(j, a)? {\n", "                if checked.insert(a.object_key.clone()) {\n",
  "fkc_marches_a_reveal_goes_on_after_a_restart")
b("goes_on_all", "lib.rs", "            && REVEAL_KINDS.contains(&a.kind.as_str())\n", "", "fkc_marches_a_reveal_goes_on_after_a_restart")
b("goes_on_paid", "lib.rs", "            && !j.has_settled_attempt_in_write(a)?)\n", "            && (true || j.has_settled_attempt_in_write(a)?))\n", "fkc_marches_a_reveal_goes_on_after_a_restart")
b("unseen", "lib.rs", "            unread: self.beacon.unread(turn, archive_turns),\n", "            unread: self.beacon.unread(None, archive_turns),\n",
  "fkc_loud_a_restart_is_no_reason_for_a_warning")
b("first_scan", "beacon.rs", "            None if t.polled() => self.first_scan(", "            None if t.polled() && t.slot == 0 => self.first_scan(",
  "on_a_public_node_the_first_scan_goes_back_over_the_holes", "on_a_public_node_a_restart_reads_the_old_bells_in_parts", where="--test float_scan_keyfree")
b("old_first", "beacon.rs", "        if t.cfg.has_role(\"archive\") && !t.polled() {\n", "        if t.cfg.has_role(\"archive\") {\n",
  "on_a_public_node_a_restart_reads_the_old_bells_in_parts", where="--test float_scan_keyfree")
b("opens_for", "lib.rs", "const OPENS_FOR: std::time::Duration = std::time::Duration::from_secs(20);",
  "const OPENS_FOR: std::time::Duration = std::time::Duration::from_secs(3600);", "fkc_marches_open_windows_do_not_wait_for_other_anchors")
b("pieces", "clusterfeed.rs", "        poll.piece = PIECE;\n", "", "c1_c2_c3_chunked_first_read_resumes_after_a_kill_at_36_percent", where="--test firstread_chunk")

P = "--features playable-lane --lib"

# --- what the three readers found (reserve, marches) ---
b("back_due", "health.rs", "            if let Some(b) = back.get_mut(from.saturating_sub(turn + 1) as usize) {\n", "            if let Some(b) = back.get_mut((from.saturating_sub(turn + 1) / 2) as usize) {\n",
  "fkc_health_after_a_catch_up_the_days_count_until_the_rent_is_back")
b("found_reset", "lib.rs", "        if served {\n            self.beacon.found = 0;", "        {\n            self.beacon.found = 0;", "fkc_marches_a_failed_look_does_not_count_as_served")
b("gate", "lib.rs", "        let shut = !self.engine.feed_writes_allowed() && self.engine.feed_block().is_none();\n", "        let shut = false;\n",
  "fkc_pace_open_windows_are_served_between_the_parts_of_a_pass")
b("gate_left", "lib.rs", "        self.known_only(false);\n        if shut {\n", "        self.known_only(false);\n        if true {\n", "fkc_pace_a_keeper_of_anchors_alone_goes_on_after_a_restart")
b("others", "lib.rs", "        if t.polled() && !t.cfg.has_role(\"beacon\") {\n", "        if false && !t.cfg.has_role(\"beacon\") {\n",
  "fkc_pace_open_windows_are_served_between_the_parts_of_a_pass")
b("round", "play.rs", "                let sealed = t.cfg.has_role(\"reveal\") && self.material(&d).is_none();\n", "                let sealed = false && self.material(&d).is_none();\n",
  "fkc_marches_a_round_not_served_yet_is_waited_for")
b("held_nation", "play.rs", "                } else if engine.holds_back(&reveal_key(k), t.slot) {\n", "                } else if false && engine.holds_back(&reveal_key(k), t.slot) {\n",
  "fkc_marches_a_wallet_that_is_short_costs_no_march")
b("short", "engine.rs", "        \"reveal\" => matches!(code, Some(err::INSUFFICIENT | SYSTEM_SHORT)),\n", "        \"reveal\" => code == Some(u32::MAX),\n",
  "fkc_marches_a_wallet_that_is_short_costs_no_march")
b("stale", "play.rs", "                    if self.stale {\n                        continue;\n                    }\n                    for k in &members {\n", "                    for k in &members {\n",
  "fkc_marches_what_is_known_from_before_misses_no_march")
b("settle_reads", "play.rs", "        self.read_anchors(t, port, beacon, turns).await?;\n        let mut asks", "        let _ = turns;\n        let mut asks", "fkc_marches_the_marches_of_a_turn_are_settled_together")
b("wide_step", "lib.rs", "        \"res-settle\" | \"res-apply\" => Some(\"research\"),\n", "        \"res-settle\" | \"res-apply\" => Some(\"research\"),\n        k if k.starts_with(\"exp-\") => Some(\"expeditions\"),\n",
  "fkc_exp_a_step_not_supported_for_one_march_stops_that_march_only", where=P)
b("wide_wanted", "lib.rs", "            wanted.append(&mut self.expeditions.anchor_wanted);\n", "", "fkc_exp_a_destination_asks_for_the_turn_it_waits_for", where=P)
b("land_wanted", "lib.rs", "            wanted.append(&mut self.wide_resolve.anchor_wanted);\n", "", "fkc_marches_the_wide_land_asks_for_the_turn_it_waits_for", where=P)
b("wide_end", "expeditions.rs", "    t.cfg.has_role(\"expeditions\") && plays(t)\n", "    t.cfg.has_role(\"expeditions\")\n        && plays(t)\n        && t.season.effective_status(t.now) == fclient::abi::status::RUNNING\n",
  "fkc_exp_the_last_marches_of_a_season_are_revealed_after_its_end", where=P)
b("wide_short", "engine.rs", "        \"exp-reveal\" => code == Some(err::INSUFFICIENT),\n", "        \"exp-reveal\" => code == Some(u32::MAX),\n",
  "fkc_exp_a_wallet_that_is_short_costs_no_march", where=P)
b("wide_held", "expeditions.rs", "                            wait = !back;\n", "                            wait = true;\n", "fkc_exp_a_wallet_that_is_short_costs_no_march", where=P)
b("wide_round", "expeditions.rs", "                    self.to_reveal += 1; // (it is out, and served in a moment)\n", "", "fkc_exp_a_round_not_served_yet_is_waited_for", where=P)
b("too_late", "expeditions.rs", "        if steps::resolved_next_at(&read, a, to).is_ok_and(|next| next > arrive) {\n", "        if steps::resolved_next_at(&read, a, to).is_ok_and(|next| next == u32::MAX) {\n",
  "fkc_exp_a_place_opened_too_late_takes_no_march", where=P)
b("last_record", "expeditions.rs", "        if ev.depart.is_none() {\n            // (the last march", "        if false && ev.depart.is_none() {\n            // (the last march", "fkc_exp_the_record_of_the_last_march_is_not_kept", where=P)
b("wide_stale", "expeditions.rs", "                } else if self.stale {\n", "                } else if false && self.stale {\n", "fkc_exp_what_is_known_from_before_loses_no_march", where=P)

# --- the marches between the rings and the wide world (feature playable-lane) ---
b("home_first", "expeditions.rs", "        if !matches!(tr.state, MarchState::Departed | MarchState::Settled) {\n", "        if !matches!(tr.state, MarchState::Settled) {\n",
  "fkc_exp_a_march_is_revealed_while_its_home_is_behind", where=P)
b("chain_places", "expeditions.rs", "                    if !held(&m) {\n", "                    if false && !held(&m) {\n",
  "fkc_exp_marches_of_one_nation_take_their_places_in_order", where=P)
b("by_troops", "expeditions.rs", "                Reverse(m.me.troops),\n", "                Reverse(0 * m.me.troops),\n", "fkc_exp_the_four_places_go_to_the_four_largest", where=P)
b("wide_nation", "expeditions.rs", "                            wait = t.polled() || back;\n", "                            wait = back;\n", "fkc_exp_marches_of_one_nation_go_one_by_one_on_a_public_node", where=P)
b("destroyed", "expeditions.rs", "                if ev.reveal.is_some() {\n                    // (one destroyed", "                if ev.reveal.is_some() && tr.state != MarchState::DestroyedAtOrigin {\n                    // (one destroyed",
  "fkc_exp_a_march_destroyed_at_its_origin_does_not_stop_its_destination", where=P)
b("scan", "expeditions.rs", "        self.from = (live.len() > PER_SCAN).then(|| *live[(at + PER_SCAN) % live.len()].0);\n", "        self.from = (live.len() > 1_000_000).then(|| *live[(at + PER_SCAN) % live.len()].0);\n",
  "fkc_exp_every_march_has_its_turn", where=P)
b("landed", "expeditions.rs", "                x.revealed |= landed && !engine.is_pending(&m.key);\n", "                x.revealed |= false && !engine.is_pending(&m.key);\n",
  "fkc_exp_a_reveal_that_landed_is_remembered", where=P)
b("not_shown", "expeditions.rs", "            let late = t.clock.bell_at(t.now).is_some_and(|b| b > arrive + 1);\n", "            let late = t.clock.bell_at(t.now).is_some_and(|b| b > arrive);\n",
  "fkc_exp_what_a_node_does_not_show_yet_is_waited_for", where=P)
b("counted", "expeditions.rs", "                let _ = self.record(t, &seen, *x, e);\n", "                let _ = (t, &seen, *x, e);\n", "fkc_exp_marches_are_counted_before_their_windows_open", where=P)
b("next_march", "expeditions.rs", "            .retain(|x, m| live(x).is_some_and(|e| e.depart_bell == m.depart_bell));\n", "            .retain(|x, m| live(x).is_some_and(|_| m.depart_bell < u32::MAX));\n",
  "fkc_exp_the_next_march_from_a_village_starts_afresh", where=P)

# --- it says why nothing happens (silent) ---
b("said_sends", "engine.rs", "            Stuck::again(&mut self.stuck, why);\n", "            let _ = why;\n", "fkc_loud_sends_that_fail_are_remembered_until_one_works")
b("said_passes", "health.rs", "            Some(why) => Stuck::again(&mut self.passes, why),\n", "            Some(_) => {}\n",
  "fkc_health_a_keeper_that_gets_nothing_done_says_why", "fkc_loud_passes_that_all_fail_are_said")
b("said_lost", "health.rs", "        *n += 1;\n", "        *n += 0;\n", "fkc_health_a_lost_march_is_said_once")
b("lost_twice", "health.rs", "            self.said_lost = self.lost.all();\n", "", "fkc_health_a_lost_march_is_said_once")
b("one_failure", "health.rs", "s.last.duration_since(s.since) >= STUCK_AFTER", "s.since.elapsed() >= STUCK_AFTER",
  "fkc_health_a_keeper_that_gets_nothing_done_says_why")

b("fault_hidden", "health.rs", "        if let Some(s) = self.passes.as_ref().filter(lasts) {\n", "        if let Some(s) = self.passes.as_ref() {\n", "fkc_health_a_keeper_that_gets_nothing_done_says_why")
b("said_feed", "health.rs", "        self.feed = engine.feed_block().map(|b| {\n", "        self.feed = engine.feed_block().filter(|_| false).map(|b| {\n", "fkc_loud_passes_that_all_fail_are_said")
b("judged_far", "health.rs", "            let at = at.min(self.undecided.map_or(at, |c| c - 1));\n", "", "fkc_loud_a_lost_march_is_counted_by_one_process")
b("judged_near", "health.rs", "            let at = at.max(self.lost.last_at.unwrap_or(at));\n", "", "fkc_loud_a_lost_march_is_counted_by_one_process")
b("undecided", "play.rs", "                        self.undecided = self.undecided.into_iter().chain([close]).min();\n", "", "fkc_marches_only_what_was_not_sent_is_missed_at_once")
b("moved_lost", "play.rs", "                            self.lost.push(None);\n                        }\n                    }\n", "                        }\n                    }\n", "fkc_marches_one_refused_too_often_counts_as_lost")
b("chain_still", "frontier-node/crates/herald/src/fold.rs", "        if at.is_none() || at > self.whole_at {\n", "        if at.is_none() || at >= self.whole_at {\n", "a_herald_whose_node_is_dead_says_for_how_long", where="-p herald --lib")

b("homecoming", "engine.rs", "        Class::D if HOMECOMING_KINDS.contains(&kind) => 2,\n", "", "armies_go_home_after_what_a_turn_waits_for")

# --- the feed's store (findex branch) ---
b("mend", "clusterfeed.rs", "        if !kept.is_empty() {\n            self.poll.restore", "        if false && !kept.is_empty() {\n            self.poll.restore",
  "s8_a_batch_stored_by_a_write_that_failed_is_not_stored_twice", where="--test cluster_feed_store")
b("aside", "clusterfeed.rs", "            Err(e) if e.kind() == io::ErrorKind::InvalidData => {\n                let (st, aside)",
  "            Err(e) if e.kind() != io::ErrorKind::Other => {\n                let (st, aside)", "s9_a_healthy_store_that_cannot_be_opened_now_is_kept", where="--test cluster_feed_store")

# --- the rent of a long catch-up ---
FOUND = "what_a_long_stop_left_behind_the_reach_is_found_through_the_journal"
LATE = "a_late_anchor_gets_its_seed_when_it_can_be_archived"
b("rent_lost", "beacon.rs", "                        self.late.insert((b, r), info);\n", "                        let _ = info;\n", LATE)
b("rent_early", "beacon.rs", "        let ready = |a: &AnchorInfo| t.clock.archive_after(a.a) <= t.now;\n", "        let ready = |_: &AnchorInfo| true;\n", LATE)
b("rent_probe", "beacon.rs", "            if landed_late(t, k.0, &a) {\n                self.probed.insert(k);\n            }\n", "", LATE)
b("rent_waits", "beacon.rs", "        if let Some(older) = older.filter(|_| self.wanted.is_empty()) {\n", "        if let Some(older) = older {\n", FOUND, where="--test float_scan_keyfree")
b("rent_note", "beacon.rs", "        if archives {\n            self.note_rent(journal);\n        }\n", "", FOUND, "the_journal_says_from_where_on_there_is_rent", where="--test float_scan_keyfree")
b("rent_archived", "beacon.rs", "            kept(k) || archives && (!a.archived || k.0 < before || landed(a) >= floor)\n", "            kept(k) || archives && (!a.archived || k.0 < 0 * before && landed(a) >= floor)\n", FOUND, where="--test float_scan_keyfree")
b("rent_share", "health.rs", "        self.rent(cache) - archive_share(self.per_byte)\n", "        self.rent(cache)\n", "fkc_health_what_an_anchor_gives_back")
b("rent_counted", "lib.rs", "            .chain(self.beacon.late.values());\n", "            .chain(self.beacon.late.values().take(0));\n", "fkc_loud_the_rent_of_the_last_two_days_is_known")
SEEDS = "fkc_pace_late_seeds_fill_the_archives_of_every_region"
b("rent_turn", "archive.rs", "    regions.sort_by_key(|r| r.first().map(&bell));\n", "    let _ = &bell;\n", "fkc_rent_the_region_with_the_oldest_turn_goes_first")
b("rent_full", "archive.rs", "        cached.min(now - a.a - i64::from(archive_after)) >= FILL_WAIT\n", "        cached.max(now - a.a - i64::from(archive_after)) >= FILL_WAIT\n", SEEDS)
b("rent_scan", "beacon.rs", "        let probes = [BEHIND_PROBES, 0][usize::from(self.float_read > read)];\n", "        let probes = [BEHIND_PROBES, 0][0 * usize::from(self.float_read > read)];\n",
  "on_a_public_node_unknown_caches_wait_for_the_end_of_a_pass", where="--test float_scan_keyfree")

# --- a start with a dead node ---
b("start_waits", "lib.rs", "        let clock = self.first_clock().await?;\n", "        let clock = self.port.clock().await.map_err(|e| e.to_string())?;\n", "fkc_loud_a_start_waits_for_its_node")

b("start_later", "start.rs", "            Err(NotYet::Later(e)) => e,\n", "            Err(NotYet::Later(e)) if !e.is_empty() => return Err(e),\n            Err(NotYet::Later(e)) => e,\n", "fkc_loud_a_start_waits_for_its_node")
b("start_quick", "start.rs", "        if let Ok(t) = ask().await {\n            return Ok(t);\n        }\n", "        match ask().await {\n            Ok(t) => return Ok(t),\n            Err(NotYet::Refused(e)) => return Err(e),\n            _ => {}\n        }\n", "fkc_loud_a_start_waits_for_its_node")
b("drand_later", "frontier-node/crates/fclient/src/beacon.rs", "                    later |= matches!(r.status, 408 | 429 | 500..);\n", "", "an_endpoint_that_may_answer_later_is_worth_another_try", where="-p fclient --lib")

# --- an anchor that lands after the looks ---
LATER = "fkc_pace_a_late_anchor_is_seen_while_others_are_revealed"
b("late_unseen", "lib.rs", "                if self.engine.on_its_way(&ANCHOR_KINDS) {\n                    self.follow_anchors(t).await;\n                }\n", "", LATER)
b("late_unasked", "lib.rs", "        if self.beacon.found > before {\n            self.play.new_anchors();\n        }\n", "        let _ = before;\n", "fkc_marches_what_waits_for_a_late_anchor_asks_for_it_again")

# --- a march that can have no Reveal ---
REFUSED = "fkc_marches_one_the_program_refuses_is_said"
b("refused_unheard", "play.rs", "                            self.refusals.extend((!stands).then_some(why));\n", "                            let _ = (stands, why);\n", REFUSED)
b("refused_quota", "play.rs", "                    Some(abi::err::QUOTA_REFUSED) => {\n                        ts.refused = true;\n",
  "                    Some(abi::err::QUOTA_REFUSED) => {\n                        ts.refused = true;\n                        self.refusals.push(\"quota\".into());\n", REFUSED)
b("refused_unsaid", "health.rs", "        if new >= REFUSED_FEW {", "        if new >= REFUSED_FEW && self.refusal.is_empty() {", "fkc_health_a_lost_march_is_said_once")

# --- the two false alarms, and what was never said ---
ALARM = "fkc_pace_a_catch_up_with_enough_money_raises_no_alarm"
SEEN = "fkc_silent_a_write_seen_on_chain_before_its_status_counts"
b("seen_uncounted", "engine.rs", "                s.seen += 1;\n                s.rent += rent;\n", "                let _ = (s, rent);\n", SEEN, ALARM)
b("seen_unsent", "engine.rs", "            } else if !p.versions.is_empty() {\n", "            } else {\n", SEEN)
b("multi_rent", "beacon.rs", "            engine.set_creates(&multi_key(b, i), new);\n", "            let _ = new;\n", "a_combined_anchor_takes_the_rent_of_what_is_missing")
b("multi_rent_old", "beacon.rs", "                engine.set_creates(&key, mask.count_ones() as usize);\n", "", "backfill_posts_missing_anchors_behind_the_window")
b("unopened", "play.rs", "                    self.refusals.push(\"its orders cannot be opened\".into());\n", "", "fkc_marches_orders_nobody_can_open_are_said")
b("one_missing", "beacon.rs", "        while next < self.looked_to && self.missing(next).is_empty() {\n", "        while next < self.looked_to && self.missing(next).len() <= 1 {\n", "a_turn_is_posted_when_all_its_anchors_are")
b("top_up_twice", "engine.rs", "            if p.spec.kind == PAYER_CARE_KIND && !p.versions.is_empty() {\n                continue;\n            }\n", "", "fkc_silent_a_top_up_goes_out_once_while_its_fate_is_unknown")

# --- what the herald reads of a pull ---
TOGETHER = "the_accounts_of_a_pull_are_read_together"
INGEST = "frontier-node/crates/findex/src/ingest.rs"
b("reads_each", INGEST, "            if !keys.is_empty() && keys.len() + new.len() > ACCOUNTS_A_CALL {\n", "            if !keys.is_empty() {\n", TOGETHER, where="-p findex --test pull_chunk")
b("reads_split", INGEST, "            if !keys.is_empty() && keys.len() + new.len() > ACCOUNTS_A_CALL {\n", "            if !keys.is_empty() && keys.len() + new.len() > ACCOUNTS_A_CALL + 7 {\n", TOGETHER, where="-p findex --test pull_chunk")
b("reads_early", INGEST, "                slot = slot.max(got[to].slot);\n", "                slot = got[from].slot;\n", TOGETHER, where="-p findex --test pull_chunk")

def breaks(root, one, check=False):
    name, f, old, new, *_ = one
    p = root / f; s = p.read_text(); c = s.count(old)
    if c != 1:
        print(f"{name}: the text is there {c} times in {f}"); return False
    if not check: p.write_text(s.replace(old, new))
    return True

def run(root, one):
    name, f, _, _, tests, where = one
    if not breaks(root, one): return False
    crate = [] if where.startswith("-p ") else ["-p", "keeper"]
    cmd = ["cargo", "test", "--locked", *crate, *where.split(), "--", "--include-ignored", *tests]
    out = subprocess.run(cmd, cwd=root / "frontier-node", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True).stdout
    subprocess.run(["git", "checkout", "-q", "--", f], cwd=root, check=True)
    failed = {m[1].split("::")[-1] for m in re.finditer(r"^test (\S+)(?: - should panic)? \.\.\. FAILED", out, re.M)}
    # (with --nocapture off the name and the verdict stand on one line)
    passed = {m[1].split("::")[-1] for m in re.finditer(r"^test (\S+) \.\.\. ok", out, re.M)}
    good = failed == set(tests) and not passed
    print(("noticed   " if good else "NOT NOTICED") + f" {name}: " + ", ".join(f"{t} {'fails' if t in failed else 'PASSES' if t in passed else 'DID NOT RUN'}" for t in tests), flush=True)
    said = re.findall(r"panicked at [^\n]*\n([^\n]*)", out)
    for s in said[:2]: print("      ", s[:200])
    for e in re.findall(r"^error[^\n]*\n[^\n]*", out, re.M)[:3]:
        if "test failed" not in e: print("      ", e[:300])
    return good

root = pathlib.Path(sys.argv[1]).resolve(); what = sys.argv[2:]
assert len({x[0] for x in B}) == len(B)
if what == ["--list"]: print(*(x[0] for x in B))
elif what == ["--check"]:
    ok = [breaks(root, x, True) for x in B]; print(f"{sum(ok)} of {len(B)} texts are there once"); sys.exit(not all(ok))
elif what[0] == "--break": sys.exit(not breaks(root, next(x for x in B if x[0] == what[1])))
elif what[0] == "--only":
    ok = [run(root, x) for x in B if x[0] in what[1].split(",")]
    print(f"== {sum(ok)} of {len(ok)} breakages are noticed"); sys.exit(not all(ok) or len(ok) != len(what[1].split(",")))
elif what[0] == "--run":
    i, n = map(int, what[1:]); ok = [run(root, x) for x in B[i::n]]
    print(f"== {sum(ok)} of {len(ok)} breakages are noticed"); sys.exit(not all(ok))
