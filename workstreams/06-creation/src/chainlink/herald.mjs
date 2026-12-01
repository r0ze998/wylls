/**
 * ⑥ chain link, slice 3 (LOCAL ONLY, behind the off-by-default flag): the
 * page's side of the herald's creation index and manifest store
 * (frontier-node herald, feature `creation-records`, `/h/creation*`;
 * Q-6CL-3 = A: the herald stores and serves the JSON by hash, the page
 * accepts it only when it matches the on-chain hash).
 *
 *   feedHerald   sends the stand-in chain's records (PS2 bodies, logrec.mjs)
 *                and the manifests' canonical bytes; resending is a no-op
 *   readHerald   reads the index and every version's manifest, and judges
 *                each one against the stand-in chain's own version record
 *
 * The herald is never trusted: a manifest is "ok" only if its bytes parse
 * as JSON whose contentHash is the chain's hash for that version (and the
 * herald's index says the same hash). Everything else is shown for what it
 * is: missing, too large, not JSON, hash differs, not on chain.
 *
 * `fetch` and the base URL are injected (the page passes window.fetch and
 * "" = its own origin, where proto/serve.mjs --herald proxies /h/creation to a
 * loopback herald). No key, no clock.
 */

import { canonicalize, contentHash, utf8 } from "../canonical.mjs";
import { logBodies } from "./logrec.mjs";

/** The herald's limit (frontier-node herald creation.rs MANIFEST_MAX). */
export const MANIFEST_MAX = 16 * 1024;
export const HERALD_SCHEMA = "frontier-herald-creation-v1";

const hexOf = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** The bytes the herald stores for a manifest: its canonical JSON text (sha256 = contentHash). */
export function manifestBytes(manifest) {
  return utf8(canonicalize(manifest));
}

/**
 * Feed the herald: every record of the stand-in's log, then every manifest
 * the caller has (by content hash). Returns counts and the first refusals.
 * @param manifests Map/array of [hash, manifest] (e.g. from the registry's envelopes)
 */
export async function feedHerald({ fetch, base = "", chainData, manifests = [] }) {
  const out = { records: 0, duplicates: 0, refused: [], stored: 0, kept: 0, storeRefused: [] };
  // A request that fails on the way (connection dropped) is counted, never thrown: the read
  // that follows shows what the herald actually holds.
  const send = async (url, init) => { try { return await fetch(url, init); } catch { return null; } };
  for (const { slot, body } of logBodies(chainData)) {
    const r = await send(`${base}/h/creation/local-record`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slot, body: hexOf(body) }) });
    if (!r) { out.refused.push({ slot, status: 0, reason: "unreachable" }); continue; }
    const v = await r.json().catch(() => ({}));
    if (r.ok && v.folded === "indexed") out.records++;
    else if (r.ok && v.folded === "duplicate") out.duplicates++;
    else out.refused.push({ slot, status: r.status, reason: v.reason ?? v.error ?? "unknown" });
  }
  for (const [hash, manifest] of manifests) {
    const r = await send(`${base}/h/creation/manifest/${hash}`, { method: "PUT", headers: { "content-type": "application/json" }, body: manifestBytes(manifest) });
    if (!r) { out.storeRefused.push({ hash, status: 0, error: "unreachable" }); continue; }
    if (r.status === 201) out.stored++;
    else if (r.status === 200) out.kept++;
    else out.storeRefused.push({ hash, status: r.status, error: (await r.json().catch(() => ({}))).error ?? "unknown" });
  }
  return out;
}

/**
 * Judge one manifest answer against the hash the chain holds.
 * @returns { state: "ok"|"missing"|"not_indexed"|"too_large"|"not_json"|"hash_differs"|"error", manifest?, actual? }
 */
export async function judgeManifest(res, chainHash) {
  if (res.status === 404) {
    const v = await res.json().catch(() => ({}));
    return { state: v.error === "ManifestNotIndexed" ? "not_indexed" : "missing" };
  }
  if (!res.ok) return { state: "error", status: res.status };
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > MANIFEST_MAX) return { state: "too_large", size: buf.length };
  let manifest;
  try {
    manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buf));
  } catch {
    return { state: "not_json" };
  }
  if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) return { state: "not_json" };
  let actual;
  try { actual = contentHash(manifest); } catch { return { state: "not_json" }; }
  if (actual !== chainHash) return { state: "hash_differs", actual };
  return { state: "ok", manifest };
}

/**
 * Read the herald and check it against the stand-in chain.
 * @param chain a LocalChain (the stand-in: what the program's accounts would say)
 * @returns { reachable, entries: [{author, name, status, statusSeq, versions: [{version, hash, state, …}]}], diffs: [{code, …}] }
 */
export async function readHerald({ fetch, base = "", chain }) {
  let res;
  try { res = await fetch(`${base}/h/creation`, { cache: "no-store" }); } catch { return { reachable: false, entries: [], diffs: [] }; }
  if (!res.ok) return { reachable: false, status: res.status, entries: [], diffs: [] };
  const ix = await res.json().catch(() => null);
  if (ix?.schema !== HERALD_SCHEMA || !Array.isArray(ix.entries)) return { reachable: false, status: res.status, entries: [], diffs: [{ code: "HERALD_SHAPE" }] };
  const diffs = [];
  const entries = [];
  const seen = new Set();
  for (const e of ix.entries) {
    let onChain = null;
    try { onChain = chain.entry(e.author, e.name); } catch { onChain = null; }
    seen.add(`${e.author}/${e.name}`);
    if (!onChain) diffs.push({ code: "HERALD_ENTRY_NOT_ON_CHAIN", name: e.name });
    else {
      if (onChain.status !== e.status) diffs.push({ code: "HERALD_STATUS_DIFFERS", name: e.name, onChain: onChain.status, herald: e.status });
      if (onChain.statusSeq !== e.statusSeq) diffs.push({ code: "HERALD_SEQ_DIFFERS", name: e.name, onChain: onChain.statusSeq, herald: e.statusSeq });
    }
    const versions = [];
    for (const v of e.versions ?? []) {
      let rec = null;
      try { rec = chain.version(e.author, e.name, v.version); } catch { rec = null; }
      if (!rec) { diffs.push({ code: "HERALD_VERSION_NOT_ON_CHAIN", name: e.name, version: v.version }); versions.push({ ...v, state: "not_on_chain" }); continue; }
      if (rec.hash !== v.hash) { diffs.push({ code: "HERALD_HASH_DIFFERS", name: e.name, version: v.version }); versions.push({ ...v, state: "index_hash_differs" }); continue; }
      let mr;
      try { mr = await fetch(`${base}/h/creation/manifest/${rec.hash}`, { cache: "no-store" }); } catch { versions.push({ ...v, state: "error" }); continue; }
      const j = await judgeManifest(mr, rec.hash);
      versions.push({ ...v, ...j });
    }
    entries.push({ ...e, versions });
  }
  for (const a of chain.accounts()) {
    if (a.kind === "entry" && !seen.has(`${a.author}/${a.name}`)) diffs.push({ code: "CHAIN_ENTRY_NOT_IN_HERALD", name: a.name });
  }
  return { reachable: true, entries, diffs, refused: ix.refused ?? 0, bad: ix.bad ?? 0 };
}

export { hexOf };
