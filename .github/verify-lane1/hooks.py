#!/usr/bin/env python3
"""hooks.py <frontier-node dir> <own.rs>: puts own.rs beside pace.rs and lets the model ask it (never merged)."""
import sys, pathlib, shutil
root = pathlib.Path(sys.argv[1]); K = root / "crates/keeper/src"
(K / "pace").mkdir(exist_ok=True); shutil.copy(sys.argv[2], K / "pace/own.rs")
def patch(f, pairs):
    s = f.read_text()
    for a, b in pairs:
        assert s.count(a) == 1, (f.name, s.count(a), a)
        s = s.replace(a, b)
    f.write_text(s)
patch(K / "pace.rs", [
 ("use crate::Keeper;\n", "use crate::Keeper;\n\nmod own;\n"),
 ("    c.roles = roles.into_iter().map(String::from).collect();\n    c\n}", "    c.roles = roles.into_iter().map(String::from).collect();\n    own::config(&mut c);\n    c\n}"),
 ("    fn takes(&mut self, method: &str, at: Duration) -> (bool, Duration) {\n", "    fn takes(&mut self, method: &str, at: Duration) -> (bool, Duration) {\n        if let Some(x) = own::takes(method, at) {\n            return x;\n        }\n"),
 ("recent.len() + others < LIMIT", "recent.len() + others + own::more_others() < LIMIT"),
 ("        let fee = tx::fee_lamports(m);\n", "        if own::too_cheap(t) {\n            return;\n        }\n        let fee = tx::fee_lamports(m);\n"),
 ("            let (takes, trip) = self.takes(method, at);\n            let h = &mut self.herald;\n", "            let (takes, trip) = own::herald(method).unwrap_or_else(|| self.takes(method, at));\n            let h = &mut self.herald;\n"),
 ("    fn herald_reads(&mut self) {\n", "    fn herald_reads(&mut self) {\n        self.herald_reads_on();\n        let now = self.t0.elapsed();\n        let next = self.history.get(self.herald.read);\n        let whole = next.is_none_or(|s| self.landed[s].at + FINAL > now);\n        own::herald_at(now, whole);\n    }\n\n    fn herald_reads_on(&mut self) {\n"),
 ("d: &body::Reveal) -> Result<(), u32> {\n        use l::{arrival_slot as s, transit as tr};\n", "d: &body::Reveal) -> Result<(), u32> {\n        use l::{arrival_slot as s, transit as tr};\n        if own::refuses_march(march_of(d)) {\n            return Err(6_998);\n        }\n"),
 ("        let (takes, trip) = self.takes(method, now);\n", "        let (takes, trip) =\n            own::shared(self, method, &req[\"params\"]).unwrap_or_else(|| self.takes(method, now));\n"),
 ("                headers: vec![wait],", "                headers: own::headers(wait),"),
 ("    fn fault(&mut self, method: &str, p: &Value, now: Duration) -> Option<&'static str> {\n", "    fn fault(&mut self, method: &str, p: &Value, now: Duration) -> Option<&'static str> {\n        if own::blind(now) {\n            return Some(\"Internal error\");\n        }\n"),
 ("        tokio::time::sleep(Duration::from_millis(120)).await;\n", "        tokio::time::sleep(Duration::from_millis(120)).await;\n        if own::no_rounds(self.0.now()) {\n            return Err(PortError::Unavailable(\"no relay answers\".into()));\n        }\n"),
 ("        use l::{anchor_archive as ar, beacon_log as lg, frontier as fr};\n        match kind {", "        use l::{anchor_archive as ar, beacon_log as lg, frontier as fr};\n        if own::refuses(kind) {\n            return Err(6_999);\n        }\n        match kind {"),
])
patch(K / "health.rs", [("if self.lines.len() >= 64 {", "if self.lines.len() >= 1_000_000 {")])
print("the model asks own.rs now")
