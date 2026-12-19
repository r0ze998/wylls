# wylls-mcp (workstream 03)

A remote MCP server for the Wylls local test stack. An MCP client such as ChatGPT can use it to:

1. read the connected owner's village;
2. find what the village lacks;
3. prepare a caravan between the owner's own places;
4. send it through the agent wallet gateway;
5. follow it until it is delivered, lost, or raided.

Local test assets only. Nothing here is deployed or published. **It has not been tried in ChatGPT.**

The design and the facts are in [../07-mcp.ja.md](../07-mcp.ja.md) (Japanese). The contracts are in [../08-mcp-contracts.ja.md](../08-mcp-contracts.ja.md), and the run, results and video plan are in [../09-mcp-run-and-video.ja.md](../09-mcp-run-and-video.ja.md).

| Path | What |
|---|---|
| `src/server.mjs` | The tools, plans, operations and tracking (transport-free JSON-RPC). |
| `src/tools.mjs` | Tool definitions: annotations, schemas and OAuth `securitySchemes`. |
| `src/auth.mjs` | OAuth 2.1 resource server and the **local test** authorization server (RFC 9728, RFC 8414, PKCE S256, RFC 8707, RFC 7591, RFC 9207). |
| `src/http.mjs` | Streamable HTTP at `/mcp`, the OAuth endpoints and the owner's consent page. |
| `src/game.mjs` | Reads from the relay and herald, using the web client's own modules (stores, roads, place data). |
| `src/ports.mjs` | ② Grant **MOCK** and ④ RunReceipt **MOCK**. ⑤ budget is the agent wallet's own and is not reimplemented here. |
| `src/events.mjs` | Decodes CARAVAN_SENT, CARAVAN_SETTLED and CARAVAN_RAIDED from the herald's `/h/events` bodies. |
| `src/store.mjs`, `src/seal.mjs` | Atomic JSON store (mode 0600) and AES-256-GCM sealing of the agent capability. |
| `test/` | Contract tests on a scripted chain (protocol and OAuth, the play, attacks) and the official MCP SDK client. |
| `e2e/local-stack.mjs` | The play end to end on a real local stack (frontier-stack). |
| `src/local-play-game.mjs`, `bin/wylls-mcp-local-play.mjs` | (⑤ B, 2026-11-18) The **read-only** observation server of one local-play TEST world: `wylls.read` only, read tools only, a link is the resident's own (agentId = owner). Its tools and what it does not hide: "Read-only local-play server" below. |
| `src/narrate.mjs` + `WYLLS_MCP_WORLD_GOALS=1` / `WYLLS_MCP_GOALS_URL` / `WYLLS_MCP_NARRATE=1` | (civbench-impl, 2026-11-29, **off by default**, local-play read-only server only) The world's goals as the owner's page shows them (same fog; permutation-gateway `local-play-goals-digest.mjs`) inside every `get_village_status` answer (`worldGoals`, `warnings`, and item ㉒'s `winPaths`: every win path, live or with why) and alone as `get_world_goals` (the digest + `winPaths`); needs `WYLLS_MCP_PAGE_ORIGIN`; `WYLLS_MCP_GOALS_URL` = `<page origin>/goals-world/<the world's proxy port>/goals/state` when `WYLLS_MCP_HERALD` is an external resident's proxy (the launcher mounts the judge under the world's own proxy port, not under an external resident's; it is still on the launcher's origin, which every process on the machine reaches — see "Fog is advisory on loopback" below). `scripts/play-local.sh --external … --mcp-goals` sets both for play-local's own server. `WYLLS_MCP_NARRATE=1`: `narration`, ≤ 12 English lines made only from the same JSON. The public (devnet) server is unchanged. |
| `examples/external-resident/` | (⑤ B) A reference external AI resident with its own TEST key: discovers its world like a page, observes over this server, acts on the page's own route. [README](examples/external-resident/README.md) — how to plug in your own AI. |
| `PUBLIC-EXPOSURE.md` | (2026-11-20) The public-exposure policy for a devnet season, r0ze's questions (§9; every recommendation approved 2026-12-02) and what of them is in code (§10). |
| `DEVNET-RUNBOOK.md`, `deploy/devnet/` | (2026-12-07, owner OK 18:55) Running the public read server for devnet World 3: env example, start script with the devnet policy, world pin, named-tunnel config, smoke test (`e2e/devnet-smoke.mjs`). |
| `bin/wylls-mcp-public.mjs`, `src/public-mcp.mjs`, `src/public-tools.mjs` | (2026-11-20) The **public read-only** server: `POST /public/mcp`, public herald data only, per-agent API keys (`src/api-keys.mjs`, `bin/wylls-mcp-key.mjs`), rate limits and quotas (`src/rate-limit.mjs`), audit log (`src/audit.mjs`). Off unless started; loopback only. |
| `e2e/external-resident-probes.mjs` | (⑤ B) What an external resident cannot do, checked against a running local world. |

## Test

```sh
(cd permutation-gateway && npm ci)                               # the tests import this repository's gateway (test/fixture.mjs), which needs its own packages
cd workstreams/03-composability/mcp && npm ci
npm test                                                         # this repository's gateway has patch 0005 since 31ceb016: the write tests run (test/fixture.mjs PATCHED)
WS03_GATEWAY_ROOT=/path/to/another/permutation-gateway npm test  # another gateway tree (one without patch 0005 skips the write tests)
```

Run the server (local only):

```sh
WYLLS_MCP_TEST_AS=1 WYLLS_MCP_RELAY=http://127.0.0.1:41740/gw WYLLS_MCP_HERALD=http://127.0.0.1:41740 node bin/wylls-mcp.mjs
```

### Read-only local-play server (2026-12-02: Q-MCP2-1..10, owner "every open question = its recommended option")

Tools (`bin/wylls-mcp-local-play.mjs`; `scripts/play-local.sh --external` starts it):

| Tool | Listed | What it answers |
|---|---|---|
| `get_connection` | always | the resident's own wallet, `wylls.read`, the world read now |
| `get_village_status` | always | the first village (`village`, as before); **`villages`**: every heartland village of the wallet, each with its stores (Q-MCP2-6); **`netFoodPerHour`** + `tileUpkeep`: the first home's Food `perHour` minus the upkeep of the owner's land tiles, which is paid from the first home's food (Q-MCP2-8; `perHour` is unchanged; `null` / `known: false` when the herald's `/h/world/wide/territory/player/<own Citizen>` did not answer — not known, never 0); storehouses, caravans. No `agent` / `budget` / `recentAgentHistory` blocks: there is no agent wallet here (Q-MCP2-5) |
| `check_resource_shortfall` | always | as the owner server's |
| `get_relations` | always | (Q-MCP2-4) the owner's nation's view, read only. `nations`: for each other nation `stance` (the owner's nation's declared stance toward it) and `theirStance` (the other way), `war` / `pass` / `ally`, from the herald's public nations feed `/h/nations.json` — the same read as the public server's `get_nations`. `villages`: for each of the owner's own heartland villages, `relation` `ally` / `hostile` for each other nation from that village's Province record (`relations` bits, the mark the map draws since item ㉔-3). Nothing is proposed, voted or sent |
| `get_cooperation_status` | only with `WYLLS_MCP_COOP_PUBLIC_BOARD=1`, `WYLLS_MCP_COOP_BOARD=http://localhost:<launcher port>/coop-world/<the world's proxy port>`, `WYLLS_MCP_COOP_CLUSTER=localnet` | (Q-MCP2-9) the world's ① co-op board read for the connected owner ([COOP-READ-ADAPTER.md](COOP-READ-ADAPTER.md)). play-local sets the three whenever the launcher attaches the board (not with `--no-coop-board`) |
| `get_territory_status` | only with `WYLLS_MCP_PAGE_ORIGIN` (play-local always sets it, so it is listed in **every** play-local world; a world without player territory answers `on: false` or `on: null`) | the owner's own land, under its fog |
| `get_world_goals` (+ `worldGoals`, `warnings`, `winPaths` in `get_village_status`) | only with `WYLLS_MCP_WORLD_GOALS=1` (play-local: `--mcp-goals`, Q-MCP2-1; off by default) | the world's goals as the owner's page shows them |

Not on this server (Q-MCP2-5): `get_operation_status`, `get_run_status`, `list_operations` — it never sends, so they
could only answer empty; their names are unknown tools there. The owner (acting) server `bin/wylls-mcp.mjs` keeps them
and its `get_village_status` is unchanged. Before a first village `get_village_status` answers `NoVillage`
(Q-MCP2-7: left as it is; `get_world_goals` answers the public posting then).

**Fog is advisory on loopback (Q-MCP2-2, accepted; a CivBench fairness note).** The tools above keep the page's fog:
they tell a resident what its own page would show. But an external resident is a process on the same machine as the
world, and on loopback it can read more than its page, without this server:

- the launcher's goals judge, `GET http://localhost:<launcher port>/goals-world/<the world's proxy port>/goals/state`:
  every flag keep's holder, contender and progress, unfogged, for any loopback caller;
- the same judge's research view `?nation=N` for **any** N (another nation's pledged totals), not only the caller's own;
- the world relay's read-only account read and the herald's public `/h/*`: every account of the world.

So in a local world the fog is a way of showing, not a secret: a benchmark run that compares residents must either
trust them to read only through this server (and say so in its report), or count the judge / relay reads in the
world's logs. Nothing is signed or checked per wallet on the judge today (the options not taken: Q-MCP2-2 b, c).

### Exposure (2026-11-18)

The server listens on loopback only (`WYLLS_MCP_HOST` must be `127.0.0.1`, `localhost` or `::1`) unless
`WYLLS_MCP_ALLOW_REMOTE_BIND=1`: the only authorization server here is the local **test** one, and with an `http`
issuer its codes and tokens would cross the network in plaintext. A tunnel (an `https` issuer) still connects to
`127.0.0.1` and needs no opt-in. The `Host` header is checked against the loopback names, the issuer's host name and
`WYLLS_MCP_ALLOWED_HOSTS` (DNS rebinding, as the MCP SDKs' `hostHeaderValidation` / `TransportSecuritySettings` do);
any other `Host` is answered 403 before a route runs. See `test/exposure.test.mjs`. A browser `Origin`, when a request
carries one, must be the issuer's own origin or `https://chatgpt.com`: that second origin is always allowed
(`src/http.mjs` `createHandler`), and no setting adds or removes one (security audit 2026-11-22, D-security-audit-7).

### Public read-only server and audit (2026-11-20)

Not started by anything; loopback only (`WYLLS_MCP_PUBLIC_ALLOW_REMOTE_BIND=1` is a decision for r0ze). Settings:
`bin/public-settings.mjs`. Policy, defaults and r0ze's
questions (§9; every recommendation approved 2026-12-02): [PUBLIC-EXPOSURE.md](PUBLIC-EXPOSURE.md). It applies
**no fog** (public chain data: PUBLIC-EXPOSURE §1). An http `WYLLS_MCP_PUBLIC_ORIGIN` is accepted on loopback only;
audit lines older than 14 days are dropped from the live file, and the rotated `.1` file is deleted once it was last written more than 14 days ago, when the origin is public (`WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS`,
PUBLIC-EXPOSURE §6, §10); the audit salt is fixed per world (a 0600 file `<audit>.salt.<program>.<world record>`,
delete it when the world is retired; per process when the herald's `/h/season` does not answer within 10 s at start); outside a local world (the record's cluster is not `localnet` / `fixture`, or it was not read at start — decided once, at start) every key needs `--kind` and `--operator`. Its tool names `get_world_season` / `get_season_final` are kept
(Q-MCP2-10); their texts speak of the world, which is continuous since 2026-11-23.
On devnet it runs only through `deploy/devnet/run-devnet-mcp.sh` (DEVNET-RUNBOOK.md): pinned to one world with
`WYLLS_MCP_PUBLIC_EXPECT_PROGRAM` / `_CLUSTER` / `_WORLD` (another world: no start, and `WrongWorld` from every tool).

```sh
node bin/wylls-mcp-key.mjs add --file /tmp/keys.json --label "my-agent" --kind ai --operator "my-lab"   # prints the token once; the file holds its hash (--kind ai|human|service and --operator are what the holder declared: labels, shown by `list`)
WYLLS_MCP_PUBLIC_PORT=41961 WYLLS_MCP_PUBLIC_HERALD=http://127.0.0.1:41940 WYLLS_MCP_PUBLIC_KEYS=/tmp/keys.json node bin/wylls-mcp-public.mjs
node e2e/public-verify.mjs --public http://127.0.0.1:41961 --keys /tmp/keys.json --token-file <file> --key-id <id> --out /tmp/p.jsonl
```

The owner server takes, all off when unset: `WYLLS_MCP_AUDIT=<file>` (one JSON line per request: who, tool, outcome;
no token, argument, wallet or raw address), `WYLLS_MCP_TRUST_PROXY=1` (right-most `X-Forwarded-For`, only when it is
an IP address; per-address limits group IPv6 by /64),
`WYLLS_MCP_LINK_PER_DAY=<n>` (tools/call per link per UTC day, on top of the per-link 30-then-1/s limit in
`src/server.mjs`).

### Over real HTTP

`e2e/http-stack.mjs` serves the real relay routes (agent wallet, scripted chain) and the fixture herald on one loopback
port, with test-only oracles standing in for the owner's wallet. `e2e/http-verify.mjs` drives a running
`bin/wylls-mcp.mjs` through discovery, DCR, PKCE, the owner's signed consent, tokens, refresh rotation and every tool,
with bad-auth, bad-input and replay cases, and writes a redacted transcript:

```sh
node e2e/http-stack.mjs --port 41510 &
node ../../01-national-strategy/coop/board.mjs --herald http://127.0.0.1:41510 --program <programId from the stack> --season 5 --port 41520 --data /tmp/board --cluster localnet &
WYLLS_MCP_TEST_AS=1 WYLLS_MCP_PORT=41530 WYLLS_MCP_RELAY=http://127.0.0.1:41510 WYLLS_MCP_HERALD=http://127.0.0.1:41510 \
  WYLLS_MCP_COOP_PUBLIC_BOARD=1 WYLLS_MCP_COOP_BOARD=http://127.0.0.1:41520 WYLLS_MCP_COOP_CLUSTER=localnet node bin/wylls-mcp.mjs &
node e2e/http-verify.mjs --mcp http://127.0.0.1:41530 --stack http://127.0.0.1:41510 --board http://127.0.0.1:41520 --out /tmp/t.jsonl
```

The server's per-address limit (20, then 1 every 2 s) applies to the driver too: it waits out a 429 (`--phase rate-limit`
counts them instead). `--phase board-down` and `--phase rate-limit` read the token the main phase left at `<--out>.token`, so give them the same `--out` as the main run. The chain is scripted (`[SIMULATED CHAIN]`): what the program would do is not executed.
