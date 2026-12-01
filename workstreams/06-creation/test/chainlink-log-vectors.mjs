/**
 * ⑥ chain link, slice 3: the SHARED parity vectors of the PS2 record bodies
 * 120 CREATION_PUBLISHED / 121 CREATION_STATUS between the JS codec
 * (src/chainlink/logrec.mjs) and the Rust mirror (frontier-abi `creation::log`,
 * feature `creation-experimental`, test-only).
 *
 *   node test/chainlink-log-vectors.mjs --write   rewrite fixtures/chainlink/parity-log-js.txt
 *   node test/chainlink-log-vectors.mjs --check   fail when it is stale
 *
 * JS writes fixtures/chainlink/parity-log-js.txt, replayed by
 * frontier-abi/tests/creation_log_parity.rs; Rust writes
 * frontier-abi/vectors/creation-log-rust.txt (CREATION_PARITY_WRITE=1),
 * replayed by test/chainlink-log.test.mjs. Public bytes only, no key.
 *
 * Line format (`#` starts a comment):
 *   published <bell> <author> <name> <version> <derived 0|1> <hash> <statusSeq> | <entry 30 hex> <144 bytes hex>
 *   status <bell> <entry 30 hex> <status> <statusSeq> | <27 bytes hex>
 *   break <Class> | <hex>      Class = the Rust LogError variant (= LogError#reason)
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fromHex, toHex } from "../src/canonical.mjs";
import { LogError, PUBLISHED, STATUS, decodeLog, encodePublished, encodeStatus, entryKeyHex } from "../src/chainlink/logrec.mjs";
import { rng } from "./chainlink-parity-vectors.mjs";

export const JS_LOG_VECTORS = fileURLToPath(new URL("../fixtures/chainlink/parity-log-js.txt", import.meta.url));
export const RUST_LOG_VECTORS = fileURLToPath(new URL("../../../frontier-abi/vectors/creation-log-rust.txt", import.meta.url));
export const RANDOM_CASES = 48;

export function publishedLine(p) {
  return `published ${p.bell} ${p.author} ${p.name} ${p.version} ${p.derived ? 1 : 0} ${p.hash} ${p.statusSeq} | ${entryKeyHex(p.author, p.name)} ${toHex(encodePublished(p))}`;
}
export function statusLine(s) {
  return `status ${s.bell} ${s.entry} ${s.status} ${s.statusSeq} | ${toHex(encodeStatus(s))}`;
}

export function parseLogVectors(text) {
  const rows = [];
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [lhs, rhs = ""] = line.split(" | ");
    const f = lhs.split(" ");
    const r = rhs.split(" ");
    const at = i + 1;
    if (f[0] === "published") {
      rows.push({ at, kind: "published", entry: r[0], hex: r[1], value: { bell: Number(f[1]), author: f[2], name: f[3], version: f[4], derived: f[5] === "1", hash: f[6], statusSeq: Number(f[7]) } });
    } else if (f[0] === "status") {
      rows.push({ at, kind: "status", hex: r[0], value: { bell: Number(f[1]), entry: f[2], status: f[3], statusSeq: Number(f[4]) } });
    } else if (f[0] === "break") {
      rows.push({ at, kind: "break", cls: f[1], hex: r[0] });
    } else throw new Error(`line ${at}: unknown row ${f[0]}`);
  }
  return rows;
}

export const randomPublished = (R) => ({
  bell: R.u32(), author: R.hex(32), name: R.name(), version: R.ver(), derived: R.int(2) === 1, hash: R.hex(32), statusSeq: Math.max(1, R.u32()),
});
export const randomStatus = (R) => ({ bell: R.u32(), entry: R.hex(15), status: R.status(), statusSeq: Math.max(1, R.u32()) });

const A = "1111111111111111111111111111111111111111111111111111111111111111";
const H = "2222222222222222222222222222222222222222222222222222222222222222";
const BASE_P = { bell: 5, author: A, name: "river-supply", version: "1.2.3", derived: true, hash: H, statusSeq: 3 };
const BASE_S = { bell: 6, entry: entryKeyHex(A, "river-supply"), status: "suspended", statusSeq: 4 };

function edit(bytes, f) {
  const d = Uint8Array.from(bytes);
  f(d, new DataView(d.buffer));
  return d;
}

/** One defect each, from a valid body; every row is checked against the JS decoder when written. */
export function breaks() {
  const p = encodePublished(BASE_P);
  const s = encodeStatus(BASE_S);
  const P = PUBLISHED;
  const rows = [
    ["Size", p.subarray(0, 143)], ["Size", Uint8Array.from([...p, 0])], ["Size", s.subarray(0, 26)], ["Size", Uint8Array.from([...s, 0])],
    ["Size", p.subarray(0, 5)], ["Size", new Uint8Array(0)], ["Size", s.subarray(0, 21)],
    ["Version", edit(p, (d) => { d[0] = 2; })], ["Version", edit(s, (d) => { d[0] = 0; })],
    ["Kind", edit(p, (d) => { d[1] = 122; })], ["Kind", edit(s, (d) => { d[1] = 119; })], ["Kind", edit(p, (d) => { d[1] = 130; })],
    ["Links", edit(p, (d) => { d[P.N_LINKS] = 1; })], ["Links", edit(s, (d) => { d[STATUS.N_LINKS] = 1; })],
    ["Key", edit(p, (d) => { d[P.KEY] ^= 1; })], ["Key", edit(p, (d) => { d[P.KEY + 14] ^= 0x80; })],
    ["Key", edit(p, (d) => { d[P.AUTHOR + 31] ^= 1; })],
    ["NameLength", edit(p, (d) => { d[P.NAME_LEN] = 2; })], ["NameLength", edit(p, (d) => { d[P.NAME_LEN] = 41; })], ["NameLength", edit(p, (d) => { d[P.NAME_LEN] = 0; })],
    ["NamePadding", edit(p, (d) => { d[P.NAME + 39] = 0x61; })],
    ["NameGrammar", edit(p, (d) => { d[P.NAME] = 0x2d; })], ["NameGrammar", edit(p, (d) => { d[P.NAME + 1] = 0x41; })],
    ["VersionPart", edit(p, (d, v) => { v.setUint32(P.MAJOR, 1000000, true); })], ["VersionPart", edit(p, (d, v) => { v.setUint32(P.PATCH, 0xffffffff, true); })],
    ["Flags", edit(p, (d) => { d[P.FLAGS] = 2; })], ["Flags", edit(p, (d) => { d[P.FLAGS] = 0x81; })],
    ["StatusByte", edit(s, (d) => { d[STATUS.STATUS] = 3; })], ["StatusByte", edit(s, (d) => { d[STATUS.STATUS] = 0xff; })],
    ["StatusSeq", edit(p, (d, v) => { v.setUint32(P.STATUS_SEQ, 0, true); })], ["StatusSeq", edit(s, (d, v) => { v.setUint32(STATUS.STATUS_SEQ, 0, true); })],
  ];
  return rows.map(([cls, bytes]) => {
    let got = "Accepted";
    try { decodeLog(bytes); } catch (e) { got = e instanceof LogError ? e.reason : `Unexpected(${e})`; }
    if (got !== cls) throw new Error(`break ${cls} decodes as ${got}: ${toHex(bytes)}`);
    return `break ${cls} | ${toHex(bytes)}`;
  });
}

export function renderJsLog() {
  const R = rng(0x6c6f6731); // "log1"
  const out = [
    "# ⑥ creation chain link, slice 3: PS2 record bodies 120/121 written by the JS codec (workstreams/06-creation/src/chainlink/logrec.mjs).",
    "# Writer: node workstreams/06-creation/test/chainlink-log-vectors.mjs --write (--check: stale = fail).",
    "# Replayed by frontier-abi/tests/creation_log_parity.rs (cargo test -p frontier-abi --features creation-experimental).",
    "# Public bytes only, no key. Format: see the writer's header.",
    "# hand edges",
    publishedLine(BASE_P),
    publishedLine({ bell: 0, author: "a".repeat(64), name: "abc", version: "0.0.0", derived: false, hash: "0".repeat(64), statusSeq: 1 }),
    publishedLine({ bell: 0xffffffff, author: "f".repeat(64), name: "z".repeat(40), version: "999999.999999.999999", derived: true, hash: "e".repeat(64), statusSeq: 0xffffffff }),
    publishedLine({ bell: 1, author: "9".repeat(64), name: "0--", version: "0.0.1", derived: false, hash: "3".repeat(64), statusSeq: 2 }),
    statusLine(BASE_S),
    statusLine({ bell: 0, entry: "0".repeat(30), status: "listed", statusSeq: 1 }),
    statusLine({ bell: 0xffffffff, entry: "f".repeat(30), status: "withdrawn", statusSeq: 0xffffffff }),
    `# seeded random (mulberry32 0x6c6f6731), ${RANDOM_CASES} of each`,
  ];
  for (let i = 0; i < RANDOM_CASES; i++) out.push(publishedLine(randomPublished(R)));
  for (let i = 0; i < RANDOM_CASES; i++) out.push(statusLine(randomStatus(R)));
  out.push("# deliberate breaks: one defect each (Class = the Rust LogError variant)", ...breaks());
  return out.join("\n") + "\n";
}

export { fromHex };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mode = process.argv[2];
  const text = renderJsLog();
  if (mode === "--write") {
    writeFileSync(JS_LOG_VECTORS, text);
    console.log(`wrote ${JS_LOG_VECTORS} (${text.split("\n").length - 1} lines)`);
  } else if (mode === "--check") {
    let cur = "";
    try { cur = readFileSync(JS_LOG_VECTORS, "utf8"); } catch {}
    if (cur !== text) { console.error(`${JS_LOG_VECTORS} is stale: run --write`); process.exit(1); }
    console.log("parity-log-js.txt is current");
  } else {
    console.error("usage: node test/chainlink-log-vectors.mjs --write|--check");
    process.exit(2);
  }
}
