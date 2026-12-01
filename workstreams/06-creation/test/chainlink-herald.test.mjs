/**
 * ⑥ chain link, slice 3: the page's herald reader (src/chainlink/herald.mjs)
 * against a stand-in herald in memory (the /h/creation* contract of
 * frontier-node herald creation.rs, plus deliberately lying variants).
 * The real herald is exercised by frontier-node/crates/herald/tests/creation.rs
 * and, end to end, by proto/e2e-chainlink-herald.mjs (local only).
 *
 * No key, no network: `fetch` is injected.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { contentHash, sha256, toHex } from "../src/canonical.mjs";
import { LocalChain } from "../src/chainlink/localchain.mjs";
import { decodeLog } from "../src/chainlink/logrec.mjs";
import { MANIFEST_MAX, feedHerald, judgeManifest, manifestBytes, readHerald } from "../src/chainlink/herald.mjs";
import { rng } from "./chainlink-parity-vectors.mjs";

const A = "a".repeat(64);
const B = "b".repeat(64);
const manifestOf = (name, version, extra = {}) => ({ kind: "wylls.creation/1", author: A, name, version, steps: [{ op: "carry", n: 1 }], ...extra });

/** A herald in memory, like creation.rs; `lie` changes what it serves. */
function fakeHerald({ lie = null } = {}) {
  const entries = new Map();
  const store = new Map();
  const indexed = (h) => [...entries.values()].some((e) => e.versions.some((v) => v.hash === h));
  async function fetch(url, init = {}) {
    const u = new URL(url, "http://h");
    const method = init.method ?? "GET";
    const json = (status, v) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
    if (u.pathname === "/h/creation/local-record" && method === "POST") {
      const { slot, body } = JSON.parse(init.body);
      let r;
      try { r = decodeLog(Uint8Array.from(body.match(/../g).map((x) => parseInt(x, 16)))); } catch (e) { return json(422, { error: "BadRecord", reason: e.reason }); }
      const e = entries.get(r.entry);
      if (r.kind === "published") {
        if (e?.seen.has(r.statusSeq)) return json(200, { folded: "duplicate" });
        if ((e?.statusSeq ?? 0) + 1 !== r.statusSeq) return json(409, { error: "Refused", reason: "SeqGap" });
        const n = e ?? { author: r.author, name: r.name, versions: [], seen: new Set() };
        Object.assign(n, { status: "listed", statusSeq: r.statusSeq });
        n.seen.add(r.statusSeq);
        n.versions.push({ version: r.version, hash: r.hash, derived: r.derived, slot: String(slot) });
        entries.set(r.entry, n);
      } else {
        if (!e) return json(409, { error: "Refused", reason: "NoEntry" });
        if (e.seen.has(r.statusSeq)) return json(200, { folded: "duplicate" });
        if (e.statusSeq + 1 !== r.statusSeq) return json(409, { error: "Refused", reason: "SeqGap" });
        Object.assign(e, { status: r.status, statusSeq: r.statusSeq });
        e.seen.add(r.statusSeq);
      }
      return json(200, { folded: "indexed" });
    }
    const m = /^\/h\/creation\/manifest\/([0-9a-f]{64})$/.exec(u.pathname);
    if (m && method === "PUT") {
      const body = init.body;
      if (body.length > MANIFEST_MAX) return json(413, { error: "ManifestTooLarge" });
      if (toHex(sha256(body)) !== m[1]) return json(409, { error: "HashMismatch" });
      try { const v = JSON.parse(new TextDecoder().decode(body)); if (typeof v !== "object" || Array.isArray(v) || !v) throw 0; } catch { return json(422, { error: "NotJson" }); }
      if (!indexed(m[1])) return json(404, { error: "ManifestNotIndexed" });
      const had = store.has(m[1]);
      store.set(m[1], body);
      return json(had ? 200 : 201, { stored: m[1], new: !had });
    }
    if (m) {
      if (lie?.manifest) { const b = lie.manifest(m[1], store.get(m[1])); if (b) return new Response(b, { status: 200 }); }
      if (store.has(m[1])) return new Response(store.get(m[1]), { status: 200 });
      return json(404, { error: indexed(m[1]) ? "ManifestMissing" : "ManifestNotIndexed" });
    }
    if (u.pathname === "/h/creation") {
      let es = [...entries.entries()].map(([entry, e]) => ({ entry, author: e.author, name: e.name, status: e.status, statusSeq: e.statusSeq, versions: e.versions.map((v) => ({ ...v, manifest: store.has(v.hash) ? "stored" : "missing" })) }));
      if (lie?.index) es = lie.index(es);
      return json(200, { schema: "frontier-herald-creation-v1", entries: es, bad: 0, refused: 0 });
    }
    return json(404, { error: "NotFound" });
  }
  return { fetch, store, entries };
}

function world() {
  const c = new LocalChain();
  const m1 = manifestOf("tidy-cart", "1.0.0");
  const m2 = manifestOf("tidy-cart", "1.1.0", { note: "faster" });
  const m3 = { ...manifestOf("river-supply", "0.1.0"), author: B };
  assert.equal(c.publish({ signer: A, author: A, name: "tidy-cart", version: "1.0.0", hash: contentHash(m1) }).ok, true);
  assert.equal(c.publish({ signer: A, author: A, name: "tidy-cart", version: "1.1.0", hash: contentHash(m2), derivedFromHash: contentHash(m1) }).ok, true);
  assert.equal(c.publish({ signer: B, author: B, name: "river-supply", version: "0.1.0", hash: contentHash(m3) }).ok, true);
  assert.equal(c.setStatus({ signer: A, author: A, name: "tidy-cart", status: "suspended", seq: 2 }).ok, true);
  return { c, m1, m2, m3 };
}

const states = (r) => Object.fromEntries(r.entries.flatMap((e) => e.versions.map((v) => [`${e.name}@${v.version}`, v.state])));

test("feed + read: matching manifests are ok, the one never uploaded is shown missing, resending is a no-op", async () => {
  const { c, m1, m2 } = world();
  const h = fakeHerald();
  const fed = await feedHerald({ fetch: h.fetch, chainData: c.toJSON(), manifests: [[contentHash(m1), m1], [contentHash(m2), m2]] });
  assert.deepEqual([fed.records, fed.duplicates, fed.refused.length, fed.stored, fed.storeRefused.length], [4, 0, 0, 2, 0]);
  const again = await feedHerald({ fetch: h.fetch, chainData: c.toJSON(), manifests: [[contentHash(m1), m1]] });
  assert.deepEqual([again.records, again.duplicates, again.kept], [0, 4, 1]);
  const r = await readHerald({ fetch: h.fetch, chain: c });
  assert.equal(r.reachable, true);
  assert.deepEqual(states(r), { "tidy-cart@1.0.0": "ok", "tidy-cart@1.1.0": "ok", "river-supply@0.1.0": "missing" });
  assert.deepEqual(r.diffs, []);
  assert.equal(r.entries.find((e) => e.name === "tidy-cart").status, "suspended");
  // the stored bytes are the canonical text, so sha256(bytes) is the content hash
  assert.equal(toHex(sha256(manifestBytes(m1))), contentHash(m1));
});

test("a lying herald: other bytes, oversize, garbage and a wrong index hash are refused, never shown as ok", async () => {
  const { c, m1, m2, m3 } = world();
  const lies = {
    [contentHash(m1)]: () => manifestBytes({ ...m1, steps: [] }), // valid JSON, other content
    [contentHash(m2)]: () => new Uint8Array(MANIFEST_MAX + 1).fill(0x20),
    [contentHash(m3)]: () => new TextEncoder().encode("{not json"),
  };
  const h = fakeHerald({ lie: { manifest: (hash) => lies[hash]?.() } });
  await feedHerald({ fetch: h.fetch, chainData: c.toJSON(), manifests: [[contentHash(m1), m1], [contentHash(m2), m2], [contentHash(m3), m3]] });
  const r = await readHerald({ fetch: h.fetch, chain: c });
  assert.deepEqual(states(r), { "tidy-cart@1.0.0": "hash_differs", "tidy-cart@1.1.0": "too_large", "river-supply@0.1.0": "not_json" });
  // the herald's index names another hash than the chain: refused before any manifest is read
  const h2 = fakeHerald({ lie: { index: (es) => es.map((e) => ({ ...e, versions: e.versions.map((v) => ({ ...v, hash: "f".repeat(64) })) })) } });
  await feedHerald({ fetch: h2.fetch, chainData: c.toJSON() });
  const r2 = await readHerald({ fetch: h2.fetch, chain: c });
  assert.ok(Object.values(states(r2)).every((s) => s === "index_hash_differs"));
  assert.equal(r2.diffs.filter((d) => d.code === "HERALD_HASH_DIFFERS").length, 3);
});

test("the herald refuses to store mismatching, oversize, garbage and unindexed manifests (feed side)", async () => {
  const { c, m1 } = world();
  const h = fakeHerald();
  await feedHerald({ fetch: h.fetch, chainData: c.toJSON() });
  const other = manifestOf("tidy-cart", "9.9.9");
  const fed = await feedHerald({ fetch: h.fetch, chainData: { log: [] }, manifests: [[contentHash(m1), other], [contentHash(other), other]] });
  assert.deepEqual(fed.storeRefused.map((x) => x.error), ["HashMismatch", "ManifestNotIndexed"]);
  assert.equal(h.store.size, 0);
});

test("unreachable or foreign answers: not reachable, nothing shown as ok", async () => {
  const { c } = world();
  for (const fetch of [
    async () => { throw new Error("ECONNREFUSED"); },
    async () => new Response("not found", { status: 404 }),
    async () => new Response(JSON.stringify({ schema: "other", entries: [] }), { status: 200 }),
  ]) {
    const r = await readHerald({ fetch, chain: c });
    assert.equal(r.reachable, false);
    assert.deepEqual(r.entries, []);
  }
});

test("entries the chain and the herald disagree on are listed", async () => {
  const { c, m1 } = world();
  const h = fakeHerald();
  // feed only the first two records: the herald misses river-supply and the status change
  const data = c.toJSON();
  await feedHerald({ fetch: h.fetch, chainData: { log: data.log.slice(0, 2) }, manifests: [[contentHash(m1), m1]] });
  const r = await readHerald({ fetch: h.fetch, chain: c });
  const codes = r.diffs.map((d) => d.code).sort();
  assert.deepEqual(codes, ["CHAIN_ENTRY_NOT_IN_HERALD", "HERALD_SEQ_DIFFERS", "HERALD_STATUS_DIFFERS"]);
  // a herald entry with no chain record
  const other = new LocalChain();
  const r2 = await readHerald({ fetch: h.fetch, chain: other });
  assert.ok(r2.diffs.some((d) => d.code === "HERALD_ENTRY_NOT_ON_CHAIN"));
});

test("judgeManifest: randomized manifests round-trip; any single-byte change is refused", async () => {
  const R = rng(0x68726c64);
  for (let i = 0; i < 200; i++) {
    const m = manifestOf(`m-${R.int(1e6)}`, R.ver(), { n: R.int(1e9), text: R.hex(R.int(40)) });
    const bytes = manifestBytes(m);
    const ok = await judgeManifest(new Response(bytes, { status: 200 }), contentHash(m));
    assert.equal(ok.state, "ok");
    assert.deepEqual(ok.manifest, m);
    const flipped = Uint8Array.from(bytes);
    const at = R.int(flipped.length);
    flipped[at] ^= 1 << R.int(7);
    const bad = await judgeManifest(new Response(flipped, { status: 200 }), contentHash(m));
    assert.notEqual(bad.state, "ok", `flip at ${at}`);
  }
  assert.equal((await judgeManifest(new Response(JSON.stringify({ error: "ManifestMissing" }), { status: 404 }), "0".repeat(64))).state, "missing");
  assert.equal((await judgeManifest(new Response("[1]", { status: 200 }), "0".repeat(64))).state, "not_json");
  assert.equal((await judgeManifest(new Response(new Uint8Array([0xff, 0xfe]), { status: 200 }), "0".repeat(64))).state, "not_json");
  assert.equal((await judgeManifest(new Response("x", { status: 500 }), "0".repeat(64))).state, "error");
});

test("a dropped upload is counted, not thrown; the read then shows the JSON missing", async () => {
  const { c, m1, m2 } = world();
  const h = fakeHerald();
  const dropPut = async (url, init = {}) => { if (init.method === "PUT" && url.includes(contentHash(m2))) throw new TypeError("fetch failed"); return h.fetch(url, init); };
  const fed = await feedHerald({ fetch: dropPut, chainData: c.toJSON(), manifests: [[contentHash(m1), m1], [contentHash(m2), m2]] });
  assert.deepEqual([fed.stored, fed.storeRefused.map((x) => x.error)], [1, ["unreachable"]]);
  const r = await readHerald({ fetch: h.fetch, chain: c });
  assert.equal(states(r)["tidy-cart@1.1.0"], "missing");
  assert.equal(states(r)["tidy-cart@1.0.0"], "ok");
});


test("serve.mjs --herald takes only a loopback http origin (local play only)", async () => {
  const { loopbackHerald } = await import("../proto/serve.mjs");
  assert.equal(loopbackHerald(null), null);
  for (const ok of ["http://127.0.0.1:41551", "http://localhost:41551/", "http://[::1]:41551"]) assert.equal(loopbackHerald(ok).protocol, "http:", ok);
  for (const bad of ["https://127.0.0.1:41551", "http://10.0.0.1:41551", "http://api.devnet.solana.com", "http://127.0.0.1.evil.test:1", "http://127.0.0.1:41551/h/", "http://u@127.0.0.1:1", "127.0.0.1:41551"]) {
    assert.throws(() => loopbackHerald(bad), /herald/, bad);
  }
});

test("serve.mjs passes a write to the herald only from its own page or a non-page client (verify-pr364)", async () => {
  const { proxyAllowed } = await import("../proto/serve.mjs");
  for (const m of ["GET", "HEAD"]) assert.equal(proxyAllowed(m, "https://evil.example", 41550), true, m);
  for (const m of ["POST", "PUT"]) {
    assert.equal(proxyAllowed(m, undefined, 41550), true, m);
    assert.equal(proxyAllowed(m, "http://127.0.0.1:41550", 41550), true, m);
    assert.equal(proxyAllowed(m, "http://localhost:41550", 41550), true, m);
    for (const bad of ["https://evil.example", "null", "http://127.0.0.1:41551", "http://127.0.0.1.evil.example:41550", "https://127.0.0.1:41550"]) {
      assert.equal(proxyAllowed(m, bad, 41550), false, `${m} ${bad}`);
    }
  }
});
