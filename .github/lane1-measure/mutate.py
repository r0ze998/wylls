#!/usr/bin/env python3
"""Break named fixes in a checkout: mutate.py <checkout> <name...>. Each old text must occur exactly once.
`mutate.py <checkout> --check` only checks that every text is there."""
import sys, pathlib
K = "frontier-node/crates/keeper/src/"
M = {
  "mode": (K+"health.rs",
    "        .and_then(|()| std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o644)))\n", ""),
  "claim": (K+"pools.rs",
    "        v.extend(self.extra.iter().map(|k| k.pubkey()));\n", ""),
  "retain": (K+"engine.rs",
    "        self.unpaid.retain(|k, need| {\n            self.pending\n                .get(k)\n                .is_some_and(|p| match p.spec.fixed_payer {\n                    Some(a) => !payers.can_pay(&a, *need),\n                    None => payers.draw_funded(p.spec.class, *need).is_none(),\n                })\n",
    "        self.unpaid.retain(|k, _| {\n            self.pending.contains_key(k)\n"),
  "dear": (K+"engine.rs",
    "                if all_old {\n                    self.end_exhausted(k, journal, slot, report);\n                }\n", ""),
  "waited": (K+"seeds.rs",
    "        self.waited.entry(k).or_insert(slot);\n        Ok(None)\n", "        Ok(None)\n"),
  "in_turns": (K+"archive.rs",
    "        for batch in in_turns(due) {\n", "        for batch in due.into_values().flatten() {\n"),
  "deadline": (K+"play.rs",
    "            (\"reveal\", Outcome::Dead { reason, .. }) if reason == \"deadline\" => {}\n", ""),
  "odd": (K+"play.rs",
    "                self.odd = Some(x);\n", "                self.secs = Some(x);\n"),
  "front": (K+"archive.rs",
    "                engine.set_front(&key, 0);\n", "                let _ = &key;\n"),
  "rent": (K+"lib.rs",
    "            self.follow_rent(slot).await;\n",
    "            if cfg.has_role(\"rings\") || cfg.has_role(\"beacon\") {\n                self.follow_rent(slot).await;\n            }\n"),
  "sweeps": (K+"care.rs",
    "            if self.engine.care_unsent() {\n", "            if false && self.engine.care_unsent() {\n"),
  "transfer": (K+"care.rs",
    "        engine.set_transfer(&key, tr.to, tr.lamports);\n", "        engine.set_front(&key, tr.lamports);\n"),
  "minute": (K+"lib.rs",
    "const ANCHORS_FOR: std::time::Duration = std::time::Duration::from_secs(60);",
    "const ANCHORS_FOR: std::time::Duration = std::time::Duration::from_secs(3600);"),
  "final_send": (K+"lib.rs",
    "            !ANCHOR_KINDS.contains(&w.kind) && (w.class == Class::W || began.elapsed() < SEND_FOR)\n",
    "            w.class == Class::W || began.elapsed() < SEND_FOR\n"),
  "tries": (K+"beacon.rs", "const READ_TRIES: u32 = 3;", "const READ_TRIES: u32 = 1;"),
  "probe": (K+"engine.rs", "                (often, member, last)\n", "                (0 * often, member, last)\n"),
  "mend": (K+"clusterfeed.rs", "        if !kept.is_empty() {\n            self.poll.restore", "        if false && !kept.is_empty() {\n            self.poll.restore"),
  "aside": (K+"clusterfeed.rs",
    "            Err(e) if e.kind() == io::ErrorKind::InvalidData => {\n                let (st, aside)",
    "            Err(e) if e.kind() != io::ErrorKind::Other => {\n                let (st, aside)"),
  "oldest": (K+"engine.rs",
    "                let duty = k.split_inclusive(':').next();\n                (send_rank(p.spec.kind, p.spec.class), duty, p.spec.bell, k)\n",
    "                (send_rank(p.spec.kind, p.spec.class), k)\n"),
  "taken": (K+"health.rs", "            if down || !own {\n", "            if down || (fell < 0 && !own) {\n"),
  "borrow": (K+"pools.rs", "            if class != Class::W {\n                return None;\n            }\n            self.draw_from(&self.delay.keys", "            if class != Class::W || true {\n                return None;\n            }\n            self.draw_from(&self.delay.keys"),
  "share": ("frontier-node/crates/fclient/src/rpc.rs", "            learns: true,\n", "            learns: false,\n"),
}
root = pathlib.Path(sys.argv[1]); names = sys.argv[2:]
check = names == ["--check"]
bad = 0
for n in (M if check else names):
    f, old, new = M[n]
    p = root / f; s = p.read_text(); c = s.count(old)
    if c != 1:
        print(f"{n}: the text is there {c} times in {f}"); bad = 1; continue
    if not check:
        p.write_text(s.replace(old, new)); print("broken:", n)
if check and not bad: print(f"all {len(M)} texts are there once")
sys.exit(bad)
