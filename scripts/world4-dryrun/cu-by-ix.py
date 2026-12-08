#!/usr/bin/env python3
"""Per-instruction CU from world3_replay_identical's PSF_CU_TSV (world4-dryrun).

    cu-by-ix.py <repo root> <cu.tsv> [fixtures dir]

The TSV rows are `file  index  cu_world3  cu_new  ok` (frontier-node/crates/verify/tests/world3_replay_identical.rs).
Each row's transaction is read back from the recording (fixtures/verify/<file>, or the path in the row) and its
Frontier instruction tag (first data byte of the first non-ComputeBudget instruction) is named from
frontier-abi/src/v2/tags.rs and world_index/wide_ix.rs. Prints, per tag: count, max CU under world 3's program,
max under the program under test, and the delta. Read-only; no network.
"""
import base64, gzip, json, os, re, sys
from collections import defaultdict

B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
def b58(b):
    n = int.from_bytes(b, "big"); s = ""
    while n: n, r = divmod(n, 58); s = B58[r] + s
    return "1" * (len(b) - len(b.lstrip(b"\0"))) + s
CB = "ComputeBudget111111111111111111111111111111"

def cu16(b, i):
    v = s = 0
    while True:
        x = b[i]; i += 1; v |= (x & 0x7F) << s; s += 7
        if not x & 0x80: return v, i

def tag_of(raw):
    try:
        return _tag_of(raw)
    except (IndexError, ValueError):
        return None

def _tag_of(raw):
    b = base64.b64decode(raw)
    n, i = cu16(b, 0); i += 64 * n
    if b[i] & 0x80: i += 1           # v0 / v1 prefix
    i += 3
    n, i = cu16(b, i); keys = [b58(b[i + 32 * k:i + 32 * k + 32]) for k in range(n)]; i += 32 * n
    i += 32
    n, i = cu16(b, i)
    for _ in range(n):
        p = b[i]; i += 1
        a, i = cu16(b, i); i += a
        d, i = cu16(b, i); data = b[i:i + d]; i += d
        if p < len(keys) and keys[p] == CB: continue
        return data[0] if data else None
    return None

def names(root):
    m = {}
    src = open(os.path.join(root, "frontier-abi/src/v2/tags.rs")).read()
    for n, t in re.findall(r"^\s+([A-Z][A-Za-z0-9]+) = (0x[0-9A-Fa-f]{2}),", src, re.M): m.setdefault(int(t, 16), n)
    src = open(os.path.join(root, "frontier-abi/src/world_index/wide_ix.rs")).read()
    for n, t in re.findall(r"pub const TAG_([A-Z_]+): u8 = (0x[0-9A-Fa-f]{2});", src): m[int(t, 16)] = "Wide" + n.title().replace("_", "")
    return m

def main():
    root, tsv = sys.argv[1], sys.argv[2]
    fx = sys.argv[3] if len(sys.argv) > 3 else os.path.join(root, "frontier-node/fixtures/verify")
    nm, cache, agg = names(root), {}, defaultdict(lambda: [0, 0, 0, 0])
    for line in open(tsv):
        p = line.rstrip("\n").split("\t")
        if len(p) < 5: continue
        f, idx, a, b, ok = p[0], int(p[1]), int(p[2] or 0), int(p[3] or 0), p[4]
        if f not in cache:
            path = f if os.path.isabs(f) else os.path.join(fx, f)
            cache[f] = json.load(gzip.open(path))["txs"]
        t = tag_of(cache[f][idx]["tx"])
        k = nm.get(t, "0x%02X" % t if t is not None else "?") + ("" if ok == "true" else " (failed)")
        r = agg[k]; r[0] += 1; r[1] = max(r[1], a); r[2] = max(r[2], b)
    print("%-34s %6s %10s %10s %7s" % ("instruction", "n", "max_w3", "max_new", "delta"))
    for k, (n, a, b, _) in sorted(agg.items(), key=lambda kv: -kv[1][2]):
        print("%-34s %6d %10d %10d %+7d" % (k, n, a, b, b - a))

main()
