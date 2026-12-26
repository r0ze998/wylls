# scripts/load — local load and per-address limit test of the public stack

v1-load-test (2026-12-19). These scripts load a **local** copy of the public stack and probe its limits:
herald (`/h/*`, `WS /h/ws`, `/frontier/*`, `/gw/*`), gateway (the relay behind `/gw`) and the public read-only MCP.
Results: `reports/v1-load-test.md` in the Grok state repo; the PR description has the numbers.

**Local only.** Every target goes through `lib.mjs` `guardTarget`: loopback only, ports **41826–41829** only. The
running devnet services' ports (41130, 41133, 41140, 41150) and the 41900–41999 block are refused even when a
wider range is passed. Never point these scripts at devnet, a tunnel, or a service you did not start.

## The stack (`stack.mjs`)

| Port | Process | What |
|---|---|---|
| 41826 | `frontier-herald --fixture conquest` | synthetic conquest season (no chain, no ingest), `--web permutation-server/web/frontier`, `--relay 127.0.0.1:41827`, `--chat-dir` |
| 41827 / 41828 | `gateway-offline.mjs` | the real relay code (`startFrontierRelay`) over the gateway tests' in-process fake chain; public / operator listener; `--public-proxy xff` (strict mode, as on devnet) |
| 41829 | `wylls-mcp-public.mjs` | the public MCP over the herald (loopback, as on the Mac), local keys, `TRUST_PROXY=1` |

```sh
# from the repository root (the herald is in the frontier-node workspace, not the root one)
(cd frontier-node && cargo build --release --locked -p herald --bin frontier-herald --features land-preview,wide-world-experimental,expedition-records-experimental)
(cd permutation-gateway && npm ci --ignore-scripts)          # web3.js for the gateway
node scripts/load/stack.mjs start --run /tmp/lt --herald frontier-node/target/release/frontier-herald [--read-limit off|600/60] --mcp-keys 10
node scripts/load/loadgen.mjs --run /tmp/lt --scenario spectators --ips many --steps 10,50,200 --secs 30 --out spect.json
node scripts/load/caps.mjs --run /tmp/lt --out caps.json
node scripts/load/stack.mjs stop --run /tmp/lt               # stops only the PIDs it started (start time checked)
scripts/load/run-matrix.sh frontier-node/target/release/frontier-herald OUT_DIR 30   # everything, read limit off then on
```

The fixture herald folds the synthetic season once and serves files; there is no ingest, so `WS /h/ws` sockets get
their `subscribed` answer and pings but no diffs (WS fan-out under ingest was measured in herald-load-50, #170).
The fixture writes no caravans/structures/nations files and has no wide world (`/h/world/wide` = 503): the mix
reads keep/conquest files instead of the first three and keeps `/h/world/wide` (a fast 503) as the page asks it.

## Scenarios (`loadgen.mjs`)

One virtual client = one keep-alive `http.Agent` of 6 sockets (a browser) and its own `X-Forwarded-For`.
`--ips many` gives client *i* the address `198.18.x.y` (RFC 2544 benchmark range), `one` gives every client
`198.18.0.1` (all behind one NAT or one shared proxy address), `none` sends no header (the peer = loopback).

| Scenario | Each client does |
|---|---|
| `spectators` | page load (index + its css/svg + 60 modules), the first `/h/*` reads, one `WS /h/ws` + `sub`, then the page's steady `/h/*` mix (~80/min, the herald-load-50 capture) × `--rate-x` |
| `flood` | `/h/*` reads back to back (closed loop): the most one address can push |
| `gateway` | through `/gw`: `POST /f/join` 0.2/s, `POST /f/relay` 2/s, `GET /f/quota` 2/s (the documented steady rates) × `--rate-x` |
| `mcp` | public MCP `tools/call` back to back, the keys shared round robin |

Per step: p50/p95/p99/max latency per route, status and refusal-code counts, `Retry-After` values, rps, and
RSS / CPU / open TCP sockets of each stack process (`ps`, `lsof` every 2 s), and the generator's event-loop lag.

`caps.mjs` probes every documented limit with its own pretend address and reports how many requests pass before the
first refusal and what the refusal looks like (status, code, `Retry-After`).

## Why no load tool dependency

| Tool | Fits | Does not fit |
|---|---|---|
| [autocannon](https://github.com/mcollina/autocannon) (Node, MIT) | very fast HTTP/1.1, pipelining, programmatic API | a new npm dependency; no WebSocket; one header set per run (per-client X-Forwarded-For needs `setupClient` hacks); closed loop only |
| [k6](https://github.com/grafana/k6) (Go, AGPL-3.0) | ramping-VU executors, thresholds, `k6/ws` | a separate binary to install and pin; scenarios in its own JS runtime (cannot import the repo's modules) |
| [vegeta](https://github.com/tsenart/vegeta) (Go, MIT) | constant-rate open loop (no coordinated omission), HDR histograms | HTTP only (no WS); a separate binary |
| [wrk](https://github.com/wg/wrk) / [wrk2](https://github.com/giltene/wrk2) (C + Lua) | the highest raw throughput; wrk2 is constant-rate | no WS; Lua per-request scripting; not in Homebrew-free CI |

None is a dependency of the repo today. The limits under test trigger at tens of requests per second per address,
so raw generator speed matters less than per-client headers, WebSockets and the stack's own processes in one
place: Node built-ins (`node:http`, a raw RFC 6455 client over `node:net`) do all of it with no new dependency.
`flood` still reaches ~40k req/s on loopback (refusals are cheap), well past every cap.

## Tests

`node --test scripts/load/test/load-lib.test.mjs` (key-free, no socket; CI: "Load harness tests (key-free)").
