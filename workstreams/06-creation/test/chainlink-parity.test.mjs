/**
 * ⑥ chain link, slice 2: parity of the JS layout (src/chainlink/record.mjs)
 * with its Rust mirror (frontier-abi `creation`, feature
 * `creation-experimental`, test-only), through two shared vector files:
 *
 *   fixtures/chainlink/parity-js.txt        written by JS (chainlink-parity-vectors.mjs), replayed by Rust
 *   frontier-abi/vectors/creation-rust.txt  written by Rust (tests/creation_parity.rs), replayed here
 *
 * No key, no network, no cargo: this file reads the two text files and
 * imports only record.mjs, canonical.mjs and the vector writer.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fromHex, toHex } from "../src/canonical.mjs";
import { decodeEntry, decodeRecord, decodeVersion, encodeEntry, encodeVersion, entrySeed, versionSeed, versionTriple } from "../src/chainlink/record.mjs";
import {
  CTX, JS_VECTORS, RUST_VECTORS, classOf, parseVectors, randomEntry, randomVersion, renderJs, rng, withSeed,
} from "./chainlink-parity-vectors.mjs";

function replay(rows, who) {
  const n = { ctx: 0, entry: 0, version: 0, seed: 0, semver: 0, break: 0 };
  for (const r of rows) {
    const at = `${who} line ${r.at}`;
    if (r.kind === "ctx") {
      assert.equal(r.season, toHex(CTX.season), `${at}: season`);
      assert.equal(r.program, toHex(CTX.program), `${at}: program`);
    } else if (r.kind === "entry") {
      assert.equal(toHex(encodeEntry(r.value)), r.hex, `${at}: encode`);
      assert.deepEqual(decodeEntry(fromHex(r.hex)), { kind: "entry", ...r.value }, `${at}: decode`);
      assert.deepEqual(decodeRecord(fromHex(r.hex)), { kind: "entry", ...r.value }, `${at}: decodeRecord`);
    } else if (r.kind === "version") {
      assert.equal(toHex(encodeVersion(r.value)), r.hex, `${at}: encode`);
      assert.deepEqual(decodeVersion(fromHex(r.hex)), { kind: "version", ...r.value }, `${at}: decode`);
      assert.deepEqual(decodeRecord(fromHex(r.hex)), { kind: "version", ...r.value }, `${at}: decodeRecord`);
    } else if (r.kind === "seed") {
      assert.equal(entrySeed(r.author, r.name), r.entrySeed, `${at}: entry seed`);
      assert.equal(versionSeed(r.author, r.name, r.version), r.versionSeed, `${at}: version seed`);
      assert.equal(withSeed(CTX.season, r.entrySeed, CTX.program), r.entryAddress, `${at}: entry address`);
      assert.equal(withSeed(CTX.season, r.versionSeed, CTX.program), r.versionAddress, `${at}: version address`);
    } else if (r.kind === "semver") {
      let got;
      try { got = versionTriple(r.text).join("."); } catch { got = "bad"; }
      assert.equal(got, r.want, `${at}: version text`);
    } else if (r.kind === "break") {
      const dec = { entry: decodeEntry, version: decodeVersion, record: decodeRecord }[r.target];
      assert.throws(() => dec(fromHex(r.hex)), (x) => classOf(x) === r.cls, `${at}: ${r.cls}`);
    }
    n[r.kind]++;
  }
  return n;
}

test("parity-js.txt is what the JS layout writes today (run the writer with --write after a deliberate change)", () => {
  assert.equal(readFileSync(JS_VECTORS, "utf8"), renderJs());
});

test("parity-js.txt replays on the JS side (the rows Rust checks are the JS decoder's own answers)", () => {
  const n = replay(parseVectors(readFileSync(JS_VECTORS, "utf8")), "parity-js.txt");
  assert.deepEqual(n, { ctx: 1, entry: 52, version: 51, seed: 51, semver: 16, break: 37 });
});

test("Rust → JS: frontier-abi/vectors/creation-rust.txt decodes, re-encodes and seeds to the same bytes in JS", () => {
  const rows = parseVectors(readFileSync(RUST_VECTORS, "utf8"));
  const n = replay(rows, "creation-rust.txt");
  assert.deepEqual(n, { ctx: 1, entry: 48, version: 48, seed: 48, semver: 0, break: 0 });
  // the generator reaches the edges it claims (u32 max, u53 max, 999999 parts, both flag states)
  const vals = rows.filter((r) => r.kind === "entry").map((r) => r.value);
  assert.ok(vals.some((v) => v.statusSeq === 0xffffffff) && vals.some((v) => v.seasonId === Number.MAX_SAFE_INTEGER));
  assert.ok(vals.some((v) => v.newest.includes("999999")));
  const vers = rows.filter((r) => r.kind === "version").map((r) => r.value);
  assert.ok(vers.some((v) => v.derivedFromHash) && vers.some((v) => !v.derivedFromHash));
  assert.ok(new Set(vals.map((v) => v.status)).size === 3);
});

test("randomized round-trip (JS): 4000 entries and versions decode to what was encoded", () => {
  const R = rng(0x5eed0001);
  for (let i = 0; i < 4000; i++) {
    const e = randomEntry(R);
    assert.deepEqual(decodeEntry(encodeEntry(e)), { kind: "entry", ...e });
    const v = randomVersion(R);
    assert.deepEqual(decodeVersion(encodeVersion(v)), { kind: "version", ...v });
  }
});

test("a mutated account is refused, or re-encodes to exactly its bytes (JS, 3000 single-byte flips)", () => {
  const R = rng(0x5eed0002);
  let refused = 0;
  let accepted = 0;
  for (let i = 0; i < 3000; i++) {
    const base = R.int(2) ? encodeEntry(randomEntry(R)) : encodeVersion(randomVersion(R));
    const b = Uint8Array.from(base);
    const at = R.int(b.length);
    b[at] ^= 1 + R.int(255);
    let rec = null;
    try { rec = decodeRecord(b); } catch (x) {
      assert.ok(!classOf(x).startsWith("Un"), `byte ${at}: ${classOf(x)}`);
      refused++;
    }
    if (rec) {
      const again = rec.kind === "entry" ? encodeEntry(rec) : encodeVersion(rec);
      assert.equal(toHex(again), toHex(b), `byte ${at}: accepted bytes must be canonical`);
      accepted++;
    }
  }
  assert.ok(refused > 300 && accepted > 300, `refused ${refused}, accepted ${accepted}`);
});
