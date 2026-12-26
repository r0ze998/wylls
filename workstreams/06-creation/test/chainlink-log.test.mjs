/**
 * ⑥ chain link, slice 3: the PS2 record bodies 120/121 (src/chainlink/logrec.mjs)
 * and their parity with the Rust mirror (frontier-abi `creation::log`), through
 *
 *   fixtures/chainlink/parity-log-js.txt         written by JS, replayed by Rust
 *   frontier-abi/vectors/creation-log-rust.txt   written by Rust, replayed here
 *
 * No key, no network, no cargo.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fromHex, toHex } from "../src/canonical.mjs";
import { LocalChain } from "../src/chainlink/localchain.mjs";
import { LogError, decodeLog, encodePublished, encodeStatus, entryKeyHex, logBodies } from "../src/chainlink/logrec.mjs";
import { rng } from "./chainlink-parity-vectors.mjs";
import { JS_LOG_VECTORS, RUST_LOG_VECTORS, parseLogVectors, randomPublished, randomStatus, renderJsLog } from "./chainlink-log-vectors.mjs";

function replay(rows, who) {
  const n = { published: 0, status: 0, break: 0 };
  for (const r of rows) {
    const at = `${who} line ${r.at}`;
    if (r.kind === "published") {
      assert.equal(entryKeyHex(r.value.author, r.value.name), r.entry, `${at}: entry key`);
      assert.equal(toHex(encodePublished(r.value)), r.hex, `${at}: encode`);
      assert.deepEqual(decodeLog(fromHex(r.hex)), { kind: "published", entry: r.entry, ...r.value }, `${at}: decode`);
    } else if (r.kind === "status") {
      assert.equal(toHex(encodeStatus(r.value)), r.hex, `${at}: encode`);
      assert.deepEqual(decodeLog(fromHex(r.hex)), { kind: "status", ...r.value }, `${at}: decode`);
    } else {
      assert.throws(() => decodeLog(fromHex(r.hex)), (e) => e instanceof LogError && e.reason === r.cls, `${at}: ${r.cls}`);
    }
    n[r.kind] += 1;
  }
  return n;
}

test("Rust → JS: the Rust mirror's record bodies replay in JS", () => {
  const n = replay(parseLogVectors(readFileSync(RUST_LOG_VECTORS, "utf8")), "creation-log-rust.txt");
  assert.deepEqual(n, { published: 48, status: 48, break: 0 });
});

test("JS → Rust file is current and replays in JS (hand edges, random, 31 breaks)", () => {
  const text = readFileSync(JS_LOG_VECTORS, "utf8");
  assert.equal(text, renderJsLog(), "parity-log-js.txt is stale: node test/chainlink-log-vectors.mjs --write");
  const n = replay(parseLogVectors(text), "parity-log-js.txt");
  assert.equal(n.published, 52);
  assert.equal(n.status, 51);
  assert.equal(n.break, 31);
});

test("randomized: 4000 round trips, 3000 single-byte flips refused or exact, truncation refused", () => {
  const R = rng(0x726e6433);
  for (let i = 0; i < 2000; i++) {
    const p = randomPublished(R);
    assert.deepEqual(decodeLog(encodePublished(p)), { kind: "published", entry: entryKeyHex(p.author, p.name), ...p });
    const s = randomStatus(R);
    assert.deepEqual(decodeLog(encodeStatus(s)), { kind: "status", ...s });
  }
  const re = (r) => (r.kind === "published" ? encodePublished(r) : encodeStatus(r));
  for (let i = 0; i < 3000; i++) {
    const b = Uint8Array.from(i % 2 ? encodeStatus(randomStatus(R)) : encodePublished(randomPublished(R)));
    const at = R.int(b.length);
    b[at] ^= 1 + R.int(255);
    let r = null;
    try { r = decodeLog(b); } catch (e) { assert.ok(e instanceof LogError, String(e)); }
    if (r) assert.equal(toHex(re(r)), toHex(b), `flip at ${at} accepted but not exact`);
  }
  for (let i = 0; i < 50; i++) {
    for (const b of [encodePublished(randomPublished(R)), encodeStatus(randomStatus(R))]) {
      for (let n = 0; n < b.length; n++) assert.throws(() => decodeLog(b.subarray(0, n)), LogError);
      assert.throws(() => decodeLog(Uint8Array.from([...b, 0])), (e) => e.reason === "Size");
    }
  }
});

test("encode refuses fields the layout cannot hold", () => {
  const ok = { bell: 1, author: "1".repeat(64), name: "abc", version: "1.0.0", derived: false, hash: "2".repeat(64), statusSeq: 1 };
  assert.doesNotThrow(() => encodePublished(ok));
  for (const bad of [{ bell: -1 }, { bell: 2 ** 32 }, { author: "1".repeat(63) }, { name: "-ab" }, { hash: "G".repeat(64) }, { statusSeq: 0 }, { derived: 1 }, { version: "1.0" }]) {
    assert.throws(() => encodePublished({ ...ok, ...bad }), JSON.stringify(bad));
  }
  const s = { bell: 0, entry: "0".repeat(30), status: "listed", statusSeq: 1 };
  for (const bad of [{ entry: "0".repeat(32) }, { status: "gone" }, { statusSeq: 2 ** 32 }]) {
    assert.throws(() => encodeStatus({ ...s, ...bad }), JSON.stringify(bad));
  }
});

test("logBodies: the stand-in's log becomes the records the program would log, sequence after each call", () => {
  const A = "a".repeat(64);
  const c = new LocalChain();
  assert.equal(c.publish({ signer: A, author: A, name: "tidy-cart", version: "1.0.0", hash: "1".repeat(64) }).ok, true);
  assert.equal(c.publish({ signer: A, author: A, name: "tidy-cart", version: "1.1.0", hash: "2".repeat(64), derivedFromHash: "1".repeat(64) }).ok, true);
  assert.equal(c.setStatus({ signer: A, author: A, name: "tidy-cart", status: "suspended", seq: 2 }).ok, true);
  const rows = logBodies(c.toJSON()).map(({ slot, body }) => ({ slot, ...decodeLog(body) }));
  const entry = entryKeyHex(A, "tidy-cart");
  assert.deepEqual(rows.map((r) => [r.slot, r.kind, r.entry, r.statusSeq]), [[1, "published", entry, 1], [2, "published", entry, 2], [3, "status", entry, 3]]);
  assert.equal(rows[1].derived, true);
  assert.equal(rows[0].derived, false);
  assert.equal(rows[2].status, "suspended");
  // the entry account's sequence after the last call is the last record's
  assert.equal(c.entry(A, "tidy-cart").statusSeq, rows.at(-1).statusSeq);
});
