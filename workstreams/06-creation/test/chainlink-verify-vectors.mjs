/**
 * ⑥ chain link, slice 4: the JS stand-in's OWN record logs for the verifier's
 * native rules C1–C3 (frontier-node `verify`, feature `creation-rules`,
 * test-only; `crates/verify/tests/creation_rules.rs`).
 *
 *   node test/chainlink-verify-vectors.mjs --write   rewrite fixtures/chainlink/verify-log-js.txt
 *   node test/chainlink-verify-vectors.mjs --check   fail when it is stale
 *
 * Each case is a LocalChain run (publish / setStatus, refused calls included:
 * they write nothing) turned into PS2 bodies by `logBodies`. The signer of a
 * record is the author (LocalChain refuses any other). Honest runs must PASS
 * in Rust; the hand-made breaks name the verdict and the finding codes the
 * Rust judge must give (`FAIL:SeqGap`, `UNVERIFIABLE:UnreadableVersion`, …).
 * Public bytes only, no key.
 *
 * Line format (`#` starts a comment):
 *   <case> <expect> <slot> <signer 64 hex> <body hex>
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { toHex } from "../src/canonical.mjs";
import { LocalChain } from "../src/chainlink/localchain.mjs";
import { STATUS, encodePublished, encodeStatus, entryKeyHex, logBodies } from "../src/chainlink/logrec.mjs";
import { rng } from "./chainlink-parity-vectors.mjs";

export const JS_VERIFY_LOGS = fileURLToPath(new URL("../fixtures/chainlink/verify-log-js.txt", import.meta.url));
export const HONEST_RUNS = 20;

const bump = (v, R) => {
  const [a, b, c] = v.split(".").map(Number);
  const k = R.int(3);
  return k === 0 ? `${a + 1}.0.0` : k === 1 ? `${a}.${b + 1}.${R.int(3)}` : `${a}.${b}.${c + 1 + R.int(2)}`;
};

/** A random LocalChain run; every refused call is checked to write nothing. */
export function honestRun(R, ops) {
  const chain = new LocalChain();
  const authors = Array.from({ length: 1 + R.int(3) }, () => R.hex(32));
  const live = [];
  let refused = 0;
  for (let i = 0; i < ops; i++) {
    const before = JSON.stringify(chain.toJSON());
    const roll = R.int(10);
    if (live.length === 0 || roll === 0) {
      const author = R.pick(authors);
      const name = `m${i}-${R.hex(2)}`;
      const version = `${R.int(3)}.${R.int(3)}.${R.int(3)}`;
      const r = chain.publish({ signer: author, author, name, version, hash: R.hex(32), derivedFromHash: R.int(2) ? R.hex(32) : null });
      if (!r.ok) throw new Error(`honest publish refused: ${r.code}`);
      live.push({ author, name, version, seq: 1 });
      continue;
    }
    const e = R.pick(live);
    if (roll <= 2) {
      // A call the program refuses: another signer, an old version, a stale sequence.
      const k = R.int(3);
      const r = k === 0
        ? chain.publish({ signer: R.hex(32), author: e.author, name: e.name, version: bump(e.version, R), hash: R.hex(32) })
        : k === 1
          ? chain.publish({ signer: e.author, author: e.author, name: e.name, version: e.version, hash: R.hex(32) })
          : chain.setStatus({ signer: e.author, author: e.author, name: e.name, status: "listed", seq: e.seq + 1 + R.int(3) });
      if (r.ok) throw new Error("a refused call was accepted");
      if (JSON.stringify(chain.toJSON()) !== before) throw new Error("a refused call wrote");
      refused += 1;
    } else if (roll <= 6) {
      const version = bump(e.version, R);
      const r = chain.publish({ signer: e.author, author: e.author, name: e.name, version, hash: R.hex(32) });
      if (!r.ok) throw new Error(`honest publish refused: ${r.code}`);
      e.version = version;
      e.seq += 1;
    } else {
      const r = chain.setStatus({ signer: e.author, author: e.author, name: e.name, status: R.status(), seq: e.seq });
      if (!r.ok) throw new Error(`honest setStatus refused: ${r.code}`);
      e.seq += 1;
    }
  }
  return { chain, refused };
}

/** `[{slot, signer, body}]` of a chain's log (the signer is the author). */
export function signedLog(chain) {
  const data = chain.toJSON();
  return logBodies(data).map((x, i) => ({ slot: x.slot, signer: data.log[i].author, body: x.body }));
}

const A = "a1".repeat(32);
const B = "b2".repeat(32);
const H = "07".repeat(32);

function handChain() {
  const c = new LocalChain();
  const ok = (r) => { if (!r.ok) throw new Error(r.code); };
  ok(c.publish({ signer: A, author: A, name: "tidy-cart", version: "1.0.0", hash: H }));
  ok(c.setStatus({ signer: A, author: A, name: "tidy-cart", status: "suspended", seq: 1 }));
  ok(c.publish({ signer: A, author: A, name: "tidy-cart", version: "1.1.0", hash: H }));
  ok(c.publish({ signer: B, author: B, name: "river-supply", version: "0.1.0", hash: H }));
  ok(c.setStatus({ signer: A, author: A, name: "tidy-cart", status: "withdrawn", seq: 3 }));
  return c;
}

const pub = (author, name, version, statusSeq) => encodePublished({ bell: 0, author, name, version, derived: false, hash: H, statusSeq });

/** The hand breaks: [case, expect, rows]. */
export function breakCases() {
  const base = signedLog(handChain());
  const at = (rows, i, f) => rows.map((r, j) => (j === i ? f({ ...r }) : r));
  const withVersion0 = (r) => ({ ...r, body: Uint8Array.from(r.body, (b, k) => (k === 0 ? 2 : b)) });
  const badStatus = (r) => ({ ...r, body: Uint8Array.from(r.body, (b, k) => (k === STATUS.STATUS ? 3 : b)) });
  return [
    ["hand", "PASS", base],
    ["break-drop-status", "FAIL:SeqGap", base.filter((_, j) => j !== 1)],
    ["break-replay-last", "FAIL:SeqNotForward", [...base, base[4]]],
    ["break-signer", "FAIL:NotSignedByAuthor", at(base, 2, (r) => ({ ...r, signer: B }))],
    ["break-version-twice", "FAIL:VersionWrittenTwice", at(base, 2, (r) => ({ ...r, body: pub(A, "tidy-cart", "1.0.0", 3) }))],
    ["break-version-older", "FAIL:VersionNotNewer", at(base, 2, (r) => ({ ...r, body: pub(A, "tidy-cart", "0.9.0", 3) }))],
    ["break-status-first", "FAIL:StatusWithoutEntry", [{ slot: 0, signer: A, body: encodeStatus({ bell: 0, entry: entryKeyHex(A, "ghost-mech"), status: "listed", statusSeq: 1 }) }, ...base]],
    ["break-first-seq", "FAIL:FirstSeqNotOne", [{ slot: 1, signer: A, body: pub(A, "lone-mech", "1.0.0", 2) }]],
    ["break-unknown-version", "UNVERIFIABLE:UnreadableVersion", at(base, 4, withVersion0)],
    ["break-unknown-status", "UNVERIFIABLE:UnreadableStatusByte", at(base, 4, badStatus)],
    // An unreadable record explains the gap after it (UNVERIFIABLE, not FAIL).
    ["break-hidden-gap", "UNVERIFIABLE:UnreadableVersion+SeqGap", at(base, 1, withVersion0)],
  ];
}

export function renderVerifyLogs() {
  const R = rng(0x76657231); // "ver1"
  const out = [
    "# ⑥ creation chain link, slice 4: the JS stand-in's own record logs (LocalChain + logBodies), for the verifier's C1–C3.",
    "# Writer: node workstreams/06-creation/test/chainlink-verify-vectors.mjs --write (--check: stale = fail).",
    "# Replayed by frontier-node/crates/verify/tests/creation_rules.rs (cargo test -p verify --features creation-rules).",
    "# Public bytes only, no key. Format: <case> <expect> <slot> <signer> <body hex>",
  ];
  const row = (c, want, r) => `${c} ${want} ${r.slot} ${r.signer} ${toHex(r.body)}`;
  let refused = 0;
  for (let k = 0; k < HONEST_RUNS; k++) {
    const run = honestRun(R, 5 + R.int(40));
    refused += run.refused;
    const c = `honest-${String(k).padStart(2, "0")}`;
    for (const r of signedLog(run.chain)) out.push(row(c, "PASS", r));
  }
  out.push(`# ${refused} refused calls in the honest runs wrote nothing`);
  for (const [c, want, rows] of breakCases()) for (const r of rows) out.push(row(c, want, r));
  return out.join("\n") + "\n";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mode = process.argv[2];
  const text = renderVerifyLogs();
  if (mode === "--write") {
    writeFileSync(JS_VERIFY_LOGS, text);
    console.log(`wrote ${JS_VERIFY_LOGS} (${text.split("\n").length - 1} lines)`);
  } else if (mode === "--check") {
    let cur = "";
    try { cur = readFileSync(JS_VERIFY_LOGS, "utf8"); } catch {}
    if (cur !== text) { console.error(`${JS_VERIFY_LOGS} is stale: run --write`); process.exit(1); }
    console.log("verify-log-js.txt is current");
  } else {
    console.error("usage: node test/chainlink-verify-vectors.mjs --write|--check");
    process.exit(2);
  }
}
