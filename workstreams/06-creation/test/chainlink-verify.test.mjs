/**
 * ⑥ chain link, slice 4: the stand-in's record logs the Rust verifier judges
 * with C1–C3 (frontier-node `verify`, feature `creation-rules`):
 * fixtures/chainlink/verify-log-js.txt must be the writer's current output,
 * and its honest runs must exercise refused calls (which write nothing).
 * No key, no network, no cargo.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeLog } from "../src/chainlink/logrec.mjs";
import { fromHex } from "../src/canonical.mjs";
import { JS_VERIFY_LOGS, HONEST_RUNS, renderVerifyLogs } from "./chainlink-verify-vectors.mjs";

test("verify-log-js.txt is the writer's current output", () => {
  assert.equal(readFileSync(JS_VERIFY_LOGS, "utf8"), renderVerifyLogs(), "stale: node test/chainlink-verify-vectors.mjs --write");
});

test("the honest runs: every body decodes, sequences run 1, 2, … per entry, refused calls were tried", () => {
  const text = renderVerifyLogs();
  const rows = text.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(" "));
  const honest = rows.filter(([c]) => c.startsWith("honest-"));
  assert.equal(new Set(honest.map(([c]) => c)).size, HONEST_RUNS);
  const seqs = new Map();
  for (const [c, want, , signer, hex] of honest) {
    assert.equal(want, "PASS");
    const r = decodeLog(fromHex(hex));
    const k = `${c}/${r.entry}`;
    assert.equal(r.statusSeq, (seqs.get(k) ?? 0) + 1, `${k}: sequence`);
    seqs.set(k, r.statusSeq);
    if (r.kind === "published") assert.equal(r.author, signer);
  }
  const refused = Number(/# (\d+) refused calls/.exec(text)[1]);
  assert.ok(refused >= 10, `${refused} refused calls`);
  const breaks = new Set(rows.filter(([c]) => c.startsWith("break-")).map(([, w]) => w.split(":")[0]));
  assert.deepEqual([...breaks].sort(), ["FAIL", "UNVERIFIABLE"]);
});
