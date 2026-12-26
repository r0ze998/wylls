/**
 * ⑥ chain link, slice 2: the SHARED parity vectors between the JS layout
 * (src/chainlink/record.mjs, slice 1) and its Rust mirror (frontier-abi
 * `creation`, feature `creation-experimental`, test-only).
 *
 *   node test/chainlink-parity-vectors.mjs --write   rewrite fixtures/chainlink/parity-js.txt
 *   node test/chainlink-parity-vectors.mjs --check   fail when it is stale
 *
 * The JS side writes fixtures/chainlink/parity-js.txt (hand edges, seeded
 * random cases, seeds and with-seed addresses, version texts and deliberate
 * breaks); frontier-abi/tests/creation_parity.rs replays it. The Rust side
 * writes frontier-abi/vectors/creation-rust.txt in the same line format;
 * test/chainlink-parity.test.mjs replays that one. Both files are pure data:
 * public bytes, no key (every address is the public create_with_seed hash).
 *
 * Line format (one record per line, `#` starts a comment):
 *   ctx <season pda hex> <program id hex>
 *   entry <seasonId> <author> <name> <status> <statusSeq> <versionCount> <newest> <newestHash> <createdSlot> <statusSlot> <statusDay> | <176 bytes hex>
 *   version <seasonId> <author> <name> <version> <hash> <derivedFromHash|-> <publishedSlot> <publishedDay> | <192 bytes hex>
 *   seed <author> <name> <version> | <entry seed> <version seed> <entry address> <version address>
 *   semver <text> | <a.b.c|bad>
 *   break <entry|version|record> <Class> | <hex>       Class = the Rust CreationError variant;
 *                                                       Beyond53 = JS refuses (number > 2^53), Rust accepts
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fromHex, sha256, toHex, utf8 } from "../src/canonical.mjs";
import {
  ENTRY, VERSION, RecordError, decodeEntry, decodeRecord, decodeVersion, encodeEntry, encodeVersion,
  entrySeed, versionSeed, versionTriple,
} from "../src/chainlink/record.mjs";

export const JS_VECTORS = fileURLToPath(new URL("../fixtures/chainlink/parity-js.txt", import.meta.url));
export const RUST_VECTORS = fileURLToPath(new URL("../../../frontier-abi/vectors/creation-rust.txt", import.meta.url));

/** The fixed context of frontier-abi's custody vectors: literal bytes, no key. */
export const CTX = (() => {
  const season = new Uint8Array(32);
  const program = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    season[i] = (i * 7 + 3) & 0xff;
    program[i] = 0xf0 ^ ((i * 13) & 0xff);
  }
  return { season, program };
})();

/** create_with_seed(base, seed, owner) = sha256(base ‖ seed ‖ owner). */
export function withSeed(base, seed, owner) {
  const s = utf8(seed);
  const buf = new Uint8Array(32 + s.length + 32);
  buf.set(base, 0); buf.set(s, 32); buf.set(owner, 32 + s.length);
  return toHex(sha256(buf));
}

/** The JS RECORD_CORRUPT detail → the Rust CreationError variant. */
export function classOf(err) {
  if (!(err instanceof RecordError) || err.code !== "RECORD_CORRUPT") return `Unexpected(${err?.code ?? err})`;
  const d = err.message.replace(/^RECORD_CORRUPT: /, "");
  if (/^size /.test(d)) return "Size";
  if (d === "magic" || d === "unknown magic") return "Magic";
  if (d === "layout version") return "LayoutVersion";
  if (d === "status byte") return "StatusByte";
  if (d === "name length") return "NameLength";
  if (d === "name padding") return "NamePadding";
  if (d === "name grammar") return "NameGrammar";
  if (d === "reserved bytes") return "Reserved";
  if (d === "flags") return "Flags";
  if (d === "derived_from without its flag") return "DerivedWithoutFlag";
  if (d === "version part over 999999") return "VersionPart";
  if (/beyond 2\^53$/.test(d)) return "Beyond53";
  return `Unknown(${d})`;
}

export function entryLine(e) {
  return `entry ${e.seasonId} ${e.author} ${e.name} ${e.status} ${e.statusSeq} ${e.versionCount} ${e.newest} ${e.newestHash} ${e.createdSlot} ${e.statusSlot} ${e.statusDay} | ${toHex(encodeEntry(e))}`;
}

export function versionLine(r) {
  return `version ${r.seasonId} ${r.author} ${r.name} ${r.version} ${r.hash} ${r.derivedFromHash ?? "-"} ${r.publishedSlot} ${r.publishedDay} | ${toHex(encodeVersion(r))}`;
}

export function seedLine(author, name, version) {
  const es = entrySeed(author, name);
  const vs = versionSeed(author, name, version);
  return `seed ${author} ${name} ${version} | ${es} ${vs} ${withSeed(CTX.season, es, CTX.program)} ${withSeed(CTX.season, vs, CTX.program)}`;
}

/** Parse a vector file into typed rows (both files share the format). */
export function parseVectors(text) {
  const rows = [];
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const [lhs, rhs = ""] = line.split(" | ");
    const f = lhs.split(" ");
    const r = rhs.split(" ");
    const at = i + 1;
    switch (f[0]) {
      case "ctx": rows.push({ at, kind: "ctx", season: f[1], program: f[2] }); break;
      case "entry": rows.push({ at, kind: "entry", hex: r[0], value: {
        seasonId: Number(f[1]), author: f[2], name: f[3], status: f[4], statusSeq: Number(f[5]), versionCount: Number(f[6]),
        newest: f[7], newestHash: f[8], createdSlot: Number(f[9]), statusSlot: Number(f[10]), statusDay: Number(f[11]) } }); break;
      case "version": rows.push({ at, kind: "version", hex: r[0], value: {
        seasonId: Number(f[1]), author: f[2], name: f[3], version: f[4], hash: f[5], derivedFromHash: f[6] === "-" ? null : f[6],
        publishedSlot: Number(f[7]), publishedDay: Number(f[8]) } }); break;
      case "seed": rows.push({ at, kind: "seed", author: f[1], name: f[2], version: f[3], entrySeed: r[0], versionSeed: r[1], entryAddress: r[2], versionAddress: r[3] }); break;
      case "semver": rows.push({ at, kind: "semver", text: f[1] ?? "", want: r[0] }); break;
      case "break": rows.push({ at, kind: "break", target: f[1], cls: f[2], hex: r[0] }); break;
      default: throw new Error(`line ${at}: unknown row ${f[0]}`);
    }
  }
  return rows;
}

// ------------------------------------------------------------ deterministic random (no dependency)

export function rng(seed) {
  let s = seed >>> 0;
  const next = () => { // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n) => Math.floor(next() * n);
  const pick = (xs) => xs[int(xs.length)];
  const hex = (n) => Array.from({ length: n }, () => int(256).toString(16).padStart(2, "0")).join("");
  const u32 = () => pick([0, 1, 0xffffffff, int(0x100000000)]);
  const u64 = () => pick([0, 1, Number.MAX_SAFE_INTEGER, int(2 ** 32), Math.floor(next() * Number.MAX_SAFE_INTEGER)]);
  const part = () => pick([0, 1, 999999, int(1000000), int(10)]);
  const ver = () => `${part()}.${part()}.${part()}`;
  const FIRST = "abcdefghijklmnopqrstuvwxyz0123456789";
  const name = () => {
    const n = 3 + int(38);
    let s2 = FIRST[int(FIRST.length)];
    for (let i = 1; i < n; i++) s2 += (FIRST + "-")[int(FIRST.length + 1)];
    return s2;
  };
  const status = () => pick(["listed", "suspended", "withdrawn"]);
  return { next, int, pick, hex, u32, u64, ver, name, status };
}

export function randomEntry(R) {
  return {
    seasonId: R.u64(), author: R.hex(32), name: R.name(), status: R.status(), statusSeq: R.u32(), versionCount: R.u32(),
    newest: R.ver(), newestHash: R.hex(32), createdSlot: R.u64(), statusSlot: R.u64(), statusDay: R.u32(),
  };
}

export function randomVersion(R) {
  return {
    seasonId: R.u64(), author: R.hex(32), name: R.name(), version: R.ver(), hash: R.hex(32),
    derivedFromHash: R.int(2) ? R.hex(32) : null, publishedSlot: R.u64(), publishedDay: R.u32(),
  };
}

// ------------------------------------------------------------ the JS file

const A = "a".repeat(64);
const H = (c) => c.repeat(64);

function edges() {
  const e = [
    { seasonId: 0, author: A, name: "abc", status: "listed", statusSeq: 0, versionCount: 0, newest: "0.0.0", newestHash: H("0"), createdSlot: 0, statusSlot: 0, statusDay: 0 },
    { seasonId: Number.MAX_SAFE_INTEGER, author: H("f"), name: "z".repeat(40), status: "withdrawn", statusSeq: 0xffffffff, versionCount: 0xffffffff,
      newest: "999999.999999.999999", newestHash: H("e"), createdSlot: Number.MAX_SAFE_INTEGER, statusSlot: Number.MAX_SAFE_INTEGER, statusDay: 0xffffffff },
    { seasonId: 3, author: H("1"), name: "river-supply", status: "suspended", statusSeq: 2, versionCount: 1, newest: "1.2.3", newestHash: H("2"), createdSlot: 7, statusSlot: 9, statusDay: 20421 },
    { seasonId: 2, author: H("9"), name: "0--", status: "listed", statusSeq: 1, versionCount: 1, newest: "0.0.1", newestHash: H("3"), createdSlot: 1, statusSlot: 1, statusDay: 1 },
  ];
  const v = [
    { seasonId: 0, author: A, name: "abc", version: "0.0.0", hash: H("0"), derivedFromHash: null, publishedSlot: 0, publishedDay: 0 },
    { seasonId: Number.MAX_SAFE_INTEGER, author: H("f"), name: "9".repeat(40), version: "999999.999999.999999", hash: H("e"), derivedFromHash: H("d"),
      publishedSlot: Number.MAX_SAFE_INTEGER, publishedDay: 0xffffffff },
    { seasonId: 3, author: H("1"), name: "river-supply", version: "1.2.3", hash: H("2"), derivedFromHash: H("0"), publishedSlot: 7, publishedDay: 20421 },
  ];
  return { e, v };
}

function setU32(b, off, n) { new DataView(b.buffer, b.byteOffset, b.byteLength).setUint32(off, n, true); return b; }
function setU64(b, off, n) { new DataView(b.buffer, b.byteOffset, b.byteLength).setBigUint64(off, n, true); return b; }

/** Each break is one defect in an otherwise valid account; the generator checks the JS refusal. */
function breaks() {
  const { e, v } = edges();
  const eb = () => encodeEntry(e[2]);
  const vb = () => encodeVersion(v[2]);
  const vb0 = () => encodeVersion(v[0]); // no derived_from
  const mut = (b, f) => { f(b); return b; };
  const list = [
    ["entry", "Size", eb().subarray(0, ENTRY.SIZE - 1)],
    ["entry", "Size", Uint8Array.from([...eb(), 0])],
    ["entry", "Magic", mut(eb(), (b) => { b[7] = 0x58; })],
    ["entry", "LayoutVersion", mut(eb(), (b) => { b[ENTRY.VERSION] = 2; })],
    ["entry", "LayoutVersion", mut(eb(), (b) => { b[ENTRY.VERSION + 1] = 1; })],
    ["entry", "StatusByte", mut(eb(), (b) => { b[ENTRY.STATUS] = 3; })],
    ["entry", "StatusByte", mut(eb(), (b) => { b[ENTRY.STATUS] = 255; })],
    ["entry", "NameLength", mut(eb(), (b) => { b[ENTRY.NAME_LEN] = 2; })],
    ["entry", "NameLength", mut(eb(), (b) => { b[ENTRY.NAME_LEN] = 41; })],
    ["entry", "NameLength", mut(eb(), (b) => { b[ENTRY.NAME_LEN] = 0; })],
    ["entry", "NamePadding", mut(eb(), (b) => { b[ENTRY.NAME + 39] = 0x61; })],
    ["entry", "NameGrammar", mut(eb(), (b) => { b[ENTRY.NAME] = 0x2d; })], // leading "-"
    ["entry", "NameGrammar", mut(eb(), (b) => { b[ENTRY.NAME + 1] = 0x41; })], // "A"
    ["entry", "NameGrammar", mut(eb(), (b) => { b[ENTRY.NAME + 2] = 0xc3; })], // not ASCII
    ["entry", "NameGrammar", mut(eb(), (b) => { b[ENTRY.NAME_LEN] = 13; })], // the length takes a padding zero
    ["entry", "Reserved", mut(eb(), (b) => { b[ENTRY.RESERVED] = 1; })],
    ["entry", "Reserved", mut(eb(), (b) => { b[ENTRY.SIZE - 1] = 0x80; })],
    ["entry", "VersionPart", setU32(eb(), ENTRY.NEWEST_MAJOR, 1000000)],
    ["entry", "VersionPart", setU32(eb(), ENTRY.NEWEST_PATCH, 0xffffffff)],
    ["entry", "Beyond53", setU64(eb(), ENTRY.SEASON_ID, 2n ** 53n)],
    ["entry", "Beyond53", setU64(eb(), ENTRY.STATUS_SLOT, 2n ** 64n - 1n)],
    ["version", "Size", vb().subarray(0, VERSION.SIZE - 1)],
    ["version", "Magic", mut(vb(), (b) => { b[0] = 0x51; })],
    ["version", "Magic", Uint8Array.from([...encodeEntry(e[2]), ...new Uint8Array(VERSION.SIZE - ENTRY.SIZE)])], // an entry padded to 192 B
    ["version", "LayoutVersion", mut(vb(), (b) => { b[VERSION.VERSION] = 0; })],
    ["version", "NameLength", mut(vb(), (b) => { b[VERSION.NAME_LEN] = 41; })],
    ["version", "NamePadding", mut(vb(), (b) => { b[VERSION.NAME + 20] = 0x30; })],
    ["version", "NameGrammar", mut(vb(), (b) => { b[VERSION.NAME + 5] = 0x5f; })], // "_"
    ["version", "Flags", mut(vb(), (b) => { b[VERSION.FLAGS] = 3; })],
    ["version", "Flags", mut(vb0(), (b) => { b[VERSION.FLAGS] = 0x80; })],
    ["version", "DerivedWithoutFlag", mut(vb0(), (b) => { b[VERSION.DERIVED_FROM_HASH + 31] = 1; })],
    ["version", "Reserved", mut(vb(), (b) => { b[VERSION.RESERVED + 5] = 1; })],
    ["version", "VersionPart", setU32(vb(), VERSION.MINOR, 1000000)],
    ["version", "Beyond53", setU64(vb(), VERSION.PUBLISHED_SLOT, 2n ** 53n)],
    ["record", "Magic", mut(eb(), (b) => { b[4] = 0x37; })],
    ["record", "Magic", new Uint8Array(7)],
    ["record", "Size", Uint8Array.from([...vb(), 0])],
  ];
  const decoders = { entry: decodeEntry, version: decodeVersion, record: decodeRecord };
  return list.map(([target, cls, bytes]) => {
    let got = "accepted";
    try { decoders[target](bytes); } catch (x) { got = classOf(x); }
    if (got !== cls) throw new Error(`break ${target} ${cls}: the JS decoder says ${got}`);
    return `break ${target} ${cls} | ${toHex(bytes)}`;
  });
}

const SEMVER_TEXTS = ["0.0.0", "1.2.3", "999999.999999.999999", "10.0.1", "01.2.3", "1.02.3", "1.2", "1.2.3.4", "1000000.0.0",
  "1.-2.3", "1..3", "a.b.c", "1.2.3-rc1", "+1.2.3", "1.2.3x", "0.0.00"];

function semverLine(t) {
  let want;
  try { want = versionTriple(t).join("."); } catch { want = "bad"; }
  return `semver ${t} | ${want}`;
}

export const RANDOM_CASES = 48;

export function renderJs() {
  const { e, v } = edges();
  const R = rng(0x6c696e6b); // "link"
  const out = [
    "# ⑥ creation chain link, slice 2: parity vectors written by the JS layout (workstreams/06-creation/src/chainlink/record.mjs).",
    "# Writer: node workstreams/06-creation/test/chainlink-parity-vectors.mjs --write (--check: stale = fail).",
    "# Replayed by frontier-abi/tests/creation_parity.rs (cargo test -p frontier-abi --features creation-experimental).",
    "# Public bytes only, no key. Format: see the writer's header.",
    `ctx ${toHex(CTX.season)} ${toHex(CTX.program)}`,
    "# hand edges",
    ...e.map(entryLine),
    ...v.map(versionLine),
    seedLine(A, "river-supply", "1.2.3"),
    seedLine("a".repeat(64), "abc", "0.0.0"),
    seedLine("f".repeat(64), "z".repeat(40), "999999.999999.999999"),
    `# seeded random (mulberry32 0x6c696e6b), ${RANDOM_CASES} of each`,
  ];
  for (let i = 0; i < RANDOM_CASES; i++) out.push(entryLine(randomEntry(R)));
  for (let i = 0; i < RANDOM_CASES; i++) out.push(versionLine(randomVersion(R)));
  for (let i = 0; i < RANDOM_CASES; i++) out.push(seedLine(R.hex(32), R.name(), R.ver()));
  out.push("# version texts (record.mjs versionTriple)", ...SEMVER_TEXTS.map(semverLine));
  out.push("# deliberate breaks: one defect each; Beyond53 = the JS reader refuses a u64 over 2^53, the Rust reader accepts it", ...breaks());
  return out.join("\n") + "\n";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mode = process.argv[2];
  const text = renderJs();
  if (mode === "--write") {
    writeFileSync(JS_VECTORS, text);
    console.log(`wrote ${JS_VECTORS} (${text.split("\n").length - 1} lines)`);
  } else if (mode === "--check") {
    let cur = "";
    try { cur = readFileSync(JS_VECTORS, "utf8"); } catch {}
    if (cur !== text) { console.error(`${JS_VECTORS} is stale: run --write`); process.exit(1); }
    console.log("parity-js.txt is current");
  } else {
    console.error("usage: node test/chainlink-parity-vectors.mjs --write|--check");
    process.exit(2);
  }
}

