# Recorded devnet World 3 reads (round-results)

REAL answers of the public devnet RPC (`https://api.devnet.solana.com`, no key, read-only methods only) to
`scripts/round-results.mjs --record`, one gzipped file per exchange (`<method>-<sha256(method, params)[..24]>.json.gz`,
`{method, params, result}`; `getTransaction` kept as `{slot, blockTime, meta: {err, logMessages}}`). Public chain data
only: account bytes, transaction logs, the one resident's wallet address. No key material.
`test/frontier-round-results.test.mjs` replays them with `--replay` / `rpcClient({replay})`, no network.

| Directory | Recorded (JST) | Command (from permutation-gateway/) |
|---|---|---|
| `turns-1510-1521/` | 2026-12-07 02:05 (chain turn 1522) | `node scripts/round-results.mjs --start 1510 --end 1521 --record <dir> --out results.json --summary both`, then World 3's one Holding and its Citizen (`evidence/round-results/record-resident-accounts.mjs`, right after; the Clock file was re-recorded then, still turn 1522) |
| `turns-48-59-history/` | 2026-12-07 00:41–00:42 | `node scripts/round-results.mjs --start 48 --end 59 --scan-all --record <dir> --out results.json` (14 Province histories, 29 real resolve transactions with CONQUEST records) |

`turns-1510-1521.results.json` is the live run's JSON output; the test checks the replay reproduces its `digest`.
World 3 had no keep capture at all when recorded (every keep's `gen` 0): the capture tests script captures on top of
these real reads.
