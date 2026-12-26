#!/usr/bin/env python3
"""plant.py <frontier-node dir> list | check | <fault>: puts one planted fault into the tree (never merged).

Each fault is one exact text of one file, there once, and what stands in its place."""
import sys, pathlib

K, F, X, H = "crates/keeper/src/", "crates/fclient/src/", "crates/findex/src/", "crates/herald/src/"
FAULTS = {
 # ---- marches
 "m01-no-limit-of-open-windows": (K + "beacon.rs",
  "let opens = self.opening == 0 || self.opening + self.marching(bell) <= OPEN_MARCHES;",
  "let opens = true;"),
 "m02-anchors-before-the-feed-is-read": (K + "lib.rs",
  "            && self.beacon.next_bell == Some(bell)\n            && self.feed_from.is_some_and(|at| at >= left + FEED_AFTER)",
  "            && self.beacon.next_bell == Some(bell)\n            && left != i64::MIN"),
 "m03-a-new-process-leaves-open-windows": (K + "lib.rs",
  "        let kept = self.port.feed_kept().await;\n",
  "        let kept = Cursor(0);\n"),
 "m04-all-of-a-nation-at-once": (K + "play.rs",
  "                if t.polled() {\n                    break;\n                }\n                slots[i as usize] = Some(e);",
  "                slots[i as usize] = Some(e);"),
 "m05-wide-place-taken-gives-up": (K + "expeditions.rs",
  "if moved > SLOT_MOVED_RETRIES {", "if moved > 0 * SLOT_MOVED_RETRIES {"),
 "m06-wide-stronger-one-is-refused": (K + "expeditions.rs",
  "                WideSlotDecision::Fill { slot } | WideSlotDecision::Displace { slot, .. } => {\n                    if !held(&m) {",
  "                WideSlotDecision::Displace { .. } => None,\n                WideSlotDecision::Fill { slot } => {\n                    if !held(&m) {"),
 "m07-one-stuck-reveal-holds-the-others": (K + "engine.rs",
  "        self.held_replans.contains_key(key)\n            || self.adopted_ambiguous.contains(key)\n            || refused.is_some_and(|r| self.refusal_held(r, slot))\n            || (often && self.backoff.get(key).is_some_and(|&s| slot < s))",
  "        let _ = (refused, often, slot);\n        false"),
 "m08-wide-waits-for-its-home-again": (K + "expeditions.rs",
  "        if !matches!(tr.state, MarchState::Departed | MarchState::Settled) {\n            return Err(format!(\"transit state {:?}: no Reveal\", tr.state));",
  "        if !matches!(tr.state, MarchState::Settled) {\n            return Err(format!(\"transit state {:?}: no Reveal\", tr.state));"),
 "m09-windows-only-at-the-end-of-a-pass": (K + "lib.rs",
  "        if self.waiting().keys().any(|&b| b < over) {\n            served = self.known_marches(&mut t, r).await?;\n        }",
  "        let _ = over;"),
 "m10-one-look-for-marches-a-pass": (K + "lib.rs",
  "            if !t.polled() || served || began.elapsed() >= MARCHES_FOR {\n                break;\n            }",
  "            if true {\n                break;\n            }"),
 "m11-wide-loss-not-counted": (K + "expeditions.rs",
  "        self.lost.extend(missed.map(Some));\n", ""),
 "m12-unknown-reveal-is-called-lost": (K + "engine.rs",
  "                p.provisional = Some(Outcome::Dead {\n                    reason: \"reveal cutoff\".into(),\n                    code: None,\n                });\n                return false;",
  "                self.cancel(key, CancelReason::StaleBell);\n                return true;"),
 "m13-wide-arrivals-not-counted-before-anchors": (K + "lib.rs",
  "            if let Err(e) = self.expeditions.read_new(t, &self.port, index).await {",
  "            let _ = index;\n            if let Err(e) = Result::<(), String>::Ok(()) {"),
 # ---- money
 "g01-dry-wallet-ends-a-reveal": (K + "engine.rs",
  "pub(crate) fn payer_short(kind: &str, code: Option<u32>) -> bool {\n    match kind {",
  "pub(crate) fn payer_short(kind: &str, code: Option<u32>) -> bool {\n    if code != Some(u32::MAX) {\n        return false;\n    }\n    match kind {"),
 "g02-a-top-up-is-sent-twice": (K + "engine.rs",
  "if p.spec.kind == PAYER_CARE_KIND && !p.versions.is_empty() {\n                continue;",
  "if p.spec.kind == PAYER_CARE_KIND && p.versions.len() > 1 {\n                continue;"),
 "g03-days-left-forget-the-gap": (K + "health.rs",
  "let gap = turns.saturating_mul(good).saturating_add(gap_back);",
  "let gap = 0 * turns.saturating_mul(good).saturating_add(gap_back);"),
 "g04-rent-is-not-kept-in-mind": (K + "engine.rs",
  "payers.note_spend(&ctx.payer, fee.saturating_add(front));",
  "payers.note_spend(&ctx.payer, fee);"),
 "g05-another-version-though-it-stands": (K + "engine.rs",
  "        if let Some(p) = self.pending.get_mut(key) {\n            p.seen = seen;\n        }",
  "        if let Some(p) = self.pending.get_mut(key) {\n            p.seen = seen && false;\n        }"),
 "g06-unknown-is-taken-for-never-landed": (K + "engine.rs",
  "                    (Some(v), Some(h)) => h > v.saturating_add(EXPIRED_MARGIN_BLOCKS),",
  "                    (Some(v), Some(h)) => h + EXPIRED_MARGIN_BLOCKS > v,"),
 # ---- order of the turns
 "o01-skip-over-a-missing-anchor": (K + "play.rs",
  "                    self.want_anchor(bb, s.region, now_bell);\n                    break;",
  "                    self.want_anchor(bb, s.region, now_bell);\n                    bb += 1;\n                    continue;"),
 "o02-hole-behind-the-window-forgotten": (K + "beacon.rs",
  "Some(b) => self.wanted.insert(r, b),", "Some(b) => self.wanted.insert(r, b + 1),"),
 "o03-turn-done-with-one-region-missing": (K + "beacon.rs",
  "while next < self.looked_to && self.missing(next).is_empty() {",
  "while next < self.looked_to && self.missing(next).len() < 2 {"),
 "o04-newest-turn-first": (K + "beacon.rs",
  "        for b in late {\n            if self.room == 0 {",
  "        for b in late.rev() {\n            if self.room == 0 {"),
 "o05-homecoming-before-the-turns": (K + "engine.rs",
  "Class::D if HOMECOMING_KINDS.contains(&kind) => 2,", "Class::D if HOMECOMING_KINDS.contains(&kind) => 0,"),
 # ---- what it says
 "s01-a-full-disk-is-not-said": (K + "health.rs",
  "if let Some(s) = sends.filter(|s| s.why.starts_with(\"journal\")) {",
  "if let Some(s) = sends.filter(|s| s.why.starts_with(\"no journal\")) {"),
 "s02-lost-ones-are-said-again-after-a-restart": (K + "health.rs",
  "if self.judged.or(self.run).is_some_and(|to| at <= to) {",
  "if self.run.is_some_and(|to| at <= to - 1_000_000) {"),
 "s03-undecided-ones-are-counted-as-judged": (K + "health.rs",
  "let at = at.min(self.undecided.map_or(at, |c| c - 1));", "let at = at.min(at);"),
 "s04-herald-never-says-unread": (H + "settling.rs",
  "    Some(f.heard?.elapsed().as_secs())", "    f.heard?;\n    Some(0)"),
 "s05-herald-serves-any-word": (H + "settling.rs",
  "\"by\": word(stuck, \"by\", &[\"feed\", \"journal\", \"node\", \"write\", \"pass\"]),",
  "\"by\": stuck.get(\"by\").cloned(),"),
 "s06-herald-still-node-is-news": (H + "fold.rs",
  "if at.is_none() || at > self.whole_at {", "if at.is_none() || at >= self.whole_at {"),
 # ---- the history
 "f01-a-piece-loses-one-record": (X + "ingest.rs",
  "self.rest = newest_first.split_off(newest_first.len() - more);",
  "self.rest = newest_first.split_off(newest_first.len() - more);\n            self.rest.pop();"),
 "f02-stored-batch-is-pulled-again": (K + "clusterfeed.rs",
  "        if !kept.is_empty() {\n            self.poll.restore(&st.poll_cursor());\n            self.log.extend(kept);\n        }",
  "        let _ = kept;"),
 "f03-stored-history-is-not-checked": (K + "clusterfeed.rs",
  "        match self.poll.check().await {\n            Ok(_) => {",
  "        match PortResult::<usize>::Ok(0) {\n            Ok(_) => {"),
 # ---- the node's limit
 "p01-a-share-is-for-ever": (F + "rpc.rs",
  "pub const SHARE_FOR: Duration = Duration::from_secs(120);", "pub const SHARE_FOR: Duration = Duration::from_secs(1_200_000);"),
 "p02-no-share-is-learned": (F + "rpc.rs",
  "        if self.learns {\n            // What the endpoint took", "        if self.learns && false {\n            // What the endpoint took"),
}

def main():
    root, what = pathlib.Path(sys.argv[1]), sys.argv[2]
    if what == "list":
        print("\n".join(FAULTS)); return
    names = FAULTS if what == "check" else [what]
    bad = 0
    for n in names:
        f, old, new = FAULTS[n]
        p = root / f; s = p.read_text(); c = s.count(old)
        if c != 1:
            bad += 1; print(f"{n}: {c} places in {f}")
        elif what != "check":
            p.write_text(s.replace(old, new)); print(f"planted {n} in {f}")
    if bad: sys.exit(2)
    if what == "check": print(f"{len(FAULTS)} faults, each has its one place")
main()
