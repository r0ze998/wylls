/**
 * ⑥ chain link, slice 3 (LOCAL ONLY, behind the same off-by-default flag):
 * the PS2 log bodies of the two planned records, 120 CREATION_PUBLISHED and
 * 121 CREATION_STATUS (Q-6S2-2: pinned now, here and in the Rust mirror
 * `frontier-abi/src/creation.rs` `log`, feature `creation-experimental`,
 * together; parity: test/chainlink-log-vectors.mjs ↔
 * frontier-abi/tests/creation_log_parity.rs).
 *
 * Body = the v2 PS2 body: version u8 (= 1) ‖ kind u8 ‖ bell u32 ‖ key ‖
 * payload ‖ n_links u8 (= 0: these records move no resource and chain no
 * entity, like RESIDENT_JOINED / GRANT_CLOSED). Little-endian.
 *
 *   120 CREATION_PUBLISHED (144 B): key entry[15] = the entry seed's raw bytes;
 *       author[32] name_len u8 name[40] major/minor/patch u32 flags u8
 *       (bit 0 = derived_from set) content_hash[32] status_seq u32 (after).
 *   121 CREATION_STATUS (27 B): key entry[15]; status u8 status_seq u32 (after).
 *
 * Not allocated anywhere: the numbers are the plan's proposal (§3) and need
 * the world-4 build and r0ze's OK at deploy time. A herald built without its
 * `creation-records` feature counts these bodies as bad records.
 *
 * Pure: no key, no clock, no I/O. Does not import registry.mjs.
 */

import { fromHex, toHex } from "../canonical.mjs";
import { STATUS_CODES, STATUS_NAMES, entrySeed, versionTriple } from "./record.mjs";

export const BODY_VERSION = 1;
export const KIND_PUBLISHED = 120;
export const KIND_STATUS = 121;
export const KEY_LEN = 15;

export const PUBLISHED = Object.freeze({
  BELL: 2, KEY: 6, AUTHOR: 21, NAME_LEN: 53, NAME: 54, MAJOR: 94, MINOR: 98, PATCH: 102,
  FLAGS: 106, CONTENT_HASH: 107, STATUS_SEQ: 139, N_LINKS: 143, SIZE: 144,
});
export const STATUS = Object.freeze({ BELL: 2, KEY: 6, STATUS: 21, STATUS_SEQ: 22, N_LINKS: 26, SIZE: 27 });

/** A body that is not a creation record. `reason` = the Rust `LogError` variant. */
export class LogError extends Error {
  constructor(reason, code = "LOG_CORRUPT") {
    super(`${code}: ${reason}`);
    this.code = code;
    this.reason = reason;
  }
}

const HEX32 = /^[0-9a-f]{64}$/;
const HEX15 = /^[0-9a-f]{30}$/;
const NAME_RE = /^[a-z0-9][a-z0-9-]{2,39}$/;

function field(ok, what) {
  if (!ok) throw new LogError(what, "LOG_FIELD");
}
const u32ok = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;

/** The record key of (author, name): the entry seed's 15 raw bytes, as hex. */
export function entryKeyHex(author, name) {
  return entrySeed(author, name).slice(2);
}

/** @param p { bell, author (hex), name, version ("x.y.z"), derived (bool), hash (hex), statusSeq (≥ 1) } */
export function encodePublished(p) {
  field(u32ok(p.bell), "bell is a u32");
  field(typeof p.author === "string" && HEX32.test(p.author), "author is 32 bytes hex");
  field(typeof p.name === "string" && NAME_RE.test(p.name), "name grammar");
  field(typeof p.hash === "string" && HEX32.test(p.hash), "hash is 32 bytes hex");
  field(u32ok(p.statusSeq) && p.statusSeq >= 1, "statusSeq is 1..u32");
  field(typeof p.derived === "boolean", "derived is a boolean");
  const [a, b, c] = versionTriple(p.version);
  const out = new Uint8Array(PUBLISHED.SIZE);
  const v = new DataView(out.buffer);
  out[0] = BODY_VERSION; out[1] = KIND_PUBLISHED;
  v.setUint32(PUBLISHED.BELL, p.bell, true);
  out.set(fromHex(entryKeyHex(p.author, p.name)), PUBLISHED.KEY);
  out.set(fromHex(p.author), PUBLISHED.AUTHOR);
  out[PUBLISHED.NAME_LEN] = p.name.length;
  for (let i = 0; i < p.name.length; i++) out[PUBLISHED.NAME + i] = p.name.charCodeAt(i);
  v.setUint32(PUBLISHED.MAJOR, a, true); v.setUint32(PUBLISHED.MINOR, b, true); v.setUint32(PUBLISHED.PATCH, c, true);
  out[PUBLISHED.FLAGS] = p.derived ? 1 : 0;
  out.set(fromHex(p.hash), PUBLISHED.CONTENT_HASH);
  v.setUint32(PUBLISHED.STATUS_SEQ, p.statusSeq, true);
  return out;
}

/** @param s { bell, entry (30 hex), status ("listed"|…), statusSeq (≥ 1) } */
export function encodeStatus(s) {
  field(u32ok(s.bell), "bell is a u32");
  field(typeof s.entry === "string" && HEX15.test(s.entry), "entry is 15 bytes hex");
  field(Object.hasOwn(STATUS_CODES, s.status), "status");
  field(u32ok(s.statusSeq) && s.statusSeq >= 1, "statusSeq is 1..u32");
  const out = new Uint8Array(STATUS.SIZE);
  const v = new DataView(out.buffer);
  out[0] = BODY_VERSION; out[1] = KIND_STATUS;
  v.setUint32(STATUS.BELL, s.bell, true);
  out.set(fromHex(s.entry), STATUS.KEY);
  out[STATUS.STATUS] = STATUS_CODES[s.status];
  v.setUint32(STATUS.STATUS_SEQ, s.statusSeq, true);
  return out;
}

function part(v, off) {
  const n = v.getUint32(off, true);
  if (n > 999999) throw new LogError("VersionPart");
  return n;
}
function seq(v, off) {
  const n = v.getUint32(off, true);
  if (n === 0) throw new LogError("StatusSeq");
  return n;
}

/** Decodes a whole body (with its tail). Same check order as the Rust `log::decode`. */
export function decodeLog(d) {
  if (!(d instanceof Uint8Array) || d.length < 6) throw new LogError("Size");
  if (d[0] !== BODY_VERSION) throw new LogError("Version");
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const bell = v.getUint32(2, true);
  if (d[1] === KIND_PUBLISHED) {
    const o = PUBLISHED;
    if (d.length !== o.SIZE) throw new LogError("Size");
    if (d[o.N_LINKS] !== 0) throw new LogError("Links");
    const author = toHex(d.subarray(o.AUTHOR, o.AUTHOR + 32));
    const n = d[o.NAME_LEN];
    if (n < 3 || n > 40) throw new LogError("NameLength");
    for (let i = o.NAME + n; i < o.NAME + 40; i++) if (d[i] !== 0) throw new LogError("NamePadding");
    const name = String.fromCharCode(...d.subarray(o.NAME, o.NAME + n));
    if (!NAME_RE.test(name)) throw new LogError("NameGrammar");
    const version = `${part(v, o.MAJOR)}.${part(v, o.MINOR)}.${part(v, o.PATCH)}`;
    const flags = d[o.FLAGS];
    if (flags & ~1) throw new LogError("Flags");
    const hash = toHex(d.subarray(o.CONTENT_HASH, o.CONTENT_HASH + 32));
    const statusSeq = seq(v, o.STATUS_SEQ);
    const entry = toHex(d.subarray(o.KEY, o.KEY + KEY_LEN));
    if (entry !== entryKeyHex(author, name)) throw new LogError("Key");
    return { kind: "published", bell, entry, author, name, version, derived: (flags & 1) === 1, hash, statusSeq };
  }
  if (d[1] === KIND_STATUS) {
    const o = STATUS;
    if (d.length !== o.SIZE) throw new LogError("Size");
    if (d[o.N_LINKS] !== 0) throw new LogError("Links");
    const s = d[o.STATUS];
    if (s >= STATUS_NAMES.length) throw new LogError("StatusByte");
    return { kind: "status", bell, entry: toHex(d.subarray(o.KEY, o.KEY + KEY_LEN)), status: STATUS_NAMES[s], statusSeq: seq(v, o.STATUS_SEQ) };
  }
  throw new LogError("Kind");
}

/**
 * The PS2 bodies the program would log for the local stand-in's log
 * (LocalChain#toJSON().log), in order, with the stand-in's slot. The
 * stand-in has no bell clock, so `bell` is 0 (Q-6S3-3); its `seq` is the
 * entry's sequence BEFORE the call, the record carries the one after.
 */
export function logBodies(chainData) {
  return (chainData?.log ?? []).map((x) => {
    const body = x.kind === "CREATION_PUBLISHED"
      ? encodePublished({ bell: 0, author: x.author, name: x.name, version: x.version, derived: !!x.derivedFromHash, hash: x.hash, statusSeq: x.seq + 1 })
      : encodeStatus({ bell: 0, entry: entryKeyHex(x.author, x.name), status: x.status, statusSeq: x.seq + 1 });
    return { slot: x.slot, body };
  });
}
