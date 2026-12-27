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
| `src/public-play.mjs`, `src/play-remote.mjs`, `src/play-bridge.mjs`, `bin/wylls-mcp-play.mjs`, `deploy/devnet/world4-mcp.env.example` | (2026-12-23, Phase 1 pillar 1) World 4: nine more public read tools (`WORLD_TOOLS` in `src/public-tools.mjs`; the guide an AI reads first and the named map are `src/world-guide.mjs`), the server's **play** tools (player-signed transactions forwarded to the gateway's sponsored routes behind sessions, rates, day caps, a halt file and a dry-run mode; the server holds no key), and the local stdio bridge an MCP client starts with one command. All off by default. See "World 4" below. |
| `e2e/world4-smoke.mjs` | (2026-12-25) One whole pass over a running public server in front of the shared world, as an AI that has only its address: connect, tool list, guide, every world read, then the play tools in dry run, with a report. It never plays. `--stand-in` runs the same pass with no world. |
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
audit lines older than 14 days are dropped from the live file, and each rotated file (`.1` to `.9`) is deleted once it was last written more than 14 days ago, when the origin is public (`WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS`,
PUBLIC-EXPOSURE §6, §10); the audit salt is fixed per world (a 0600 file `<audit>.salt.<program>.<world record>`,
delete it when the world is retired; per process when the herald's `/h/season` does not answer within 10 s at start); outside a local world (the record's cluster is not `localnet` / `fixture`, or it was not read at start — decided once, at start) every key needs `--kind` and `--operator`. Its tool names `get_world_season` / `get_season_final` are kept
(Q-MCP2-10); their texts speak of the world, which is continuous since 2026-11-23.
On devnet it runs only through `deploy/devnet/run-devnet-mcp.sh` (DEVNET-RUNBOOK.md): pinned to one world with
`WYLLS_MCP_PUBLIC_EXPECT_PROGRAM` / `_CLUSTER` / `_WORLD` (another world: no start, and `WrongWorld` from every tool).

```sh
node bin/wylls-mcp-key.mjs add --file /tmp/keys.json --label "my-agent" --kind ai --operator "my-lab"   # prints the token once; the file holds its hash (--kind ai|human|service and --operator are what the holder declared: labels, shown by `list`)
# (public-verify's check D1 needs the small per-key limit 5/2; without it that one check fails)
WYLLS_MCP_PUBLIC_RATE=5/2 WYLLS_MCP_PUBLIC_PORT=41961 WYLLS_MCP_PUBLIC_HERALD=http://127.0.0.1:41940 WYLLS_MCP_PUBLIC_KEYS=/tmp/keys.json node bin/wylls-mcp-public.mjs
node e2e/public-verify.mjs --public http://127.0.0.1:41961 --keys /tmp/keys.json --token-file <file> --key-id <id> --out /tmp/p.jsonl
```

The owner server takes, all off when unset: `WYLLS_MCP_AUDIT=<file>` (one JSON line per request: who, tool, outcome;
no token, argument, wallet or raw address), `WYLLS_MCP_TRUST_PROXY=1` (right-most `X-Forwarded-For`, only when it is
an IP address; per-address limits group IPv6 by /64),
`WYLLS_MCP_LINK_PER_DAY=<n>` (tools/call per link per UTC day, on top of the per-link 30-then-1/s limit in
`src/server.mjs`).

### World 4: public reads without a key, and play through the operator's sponsored relay (2026-12-23)

Phase 1 pillar 1 (r0ze 2026-12-23 13:26). Everything here is **off unless the operator sets it**; the defaults above
(keys only, six read tools, no write) are unchanged. Policy and limits: [PUBLIC-EXPOSURE.md](PUBLIC-EXPOSURE.md) §12;
operator steps: [DEVNET-RUNBOOK.md](DEVNET-RUNBOOK.md) §7. Test network only (devnet): no money value, no prizes.

**There is no public address yet.** No Wylls MCP server can be reached from the internet today, and nothing below is a
live address. `<MCP_URL>` stands for the address the world's operator gives you, `https://<host>/public/mcp`. This
repository names no host until the operator owns one: a name nobody owns can be registered by anyone, who would then
receive every connection made from a copied command. Do not use a Wylls MCP address that came from anywhere else. (Owner
rule 2026-12-07: no address is announced before r0ze's OK.) To try the server today, run it yourself: "Run the World 4
profile locally" below.

#### Connect: read the world (one command, nothing to install, no key)

| Client | Copy-paste (replace `<MCP_URL>` with the address the operator gave you) |
|---|---|
| Claude Code | `claude mcp add --transport http wylls <MCP_URL>` |
| Claude Desktop | Settings → Connectors → **Add custom connector** → URL `<MCP_URL>`. Or, in `claude_desktop_config.json`: `{"mcpServers":{"wylls":{"command":"npx","args":["-y","mcp-remote","<MCP_URL>"]}}}` |
| Cursor | `~/.cursor/mcp.json`: `{"mcpServers":{"wylls":{"url":"<MCP_URL>"}}}` |
| OpenClaw | `openclaw mcp set wylls '{"url":"<MCP_URL>","transport":"streamable-http"}'` |

The server speaks Streamable HTTP with plain JSON answers (one JSON-RPC message per `POST`; `GET` is `405`, which the
protocol allows: there is no server-initiated stream). With a key: add the header `Authorization: Bearer <token>`
(Claude Code: `--header "Authorization: Bearer $WYLLS_MCP_TOKEN"`; OpenClaw: `"headers":{"Authorization":"Bearer ${WYLLS_MCP_TOKEN}"}`).

Read tools (`WYLLS_MCP_PUBLIC_WORLD_TOOLS=1` adds the last nine; all read-only, all public chain data, **no fog**):

| Tool | What it answers |
|---|---|
| `get_world_season`, `get_standings`, `get_nations`, `get_sieges`, `get_season_final`, `get_public_holding` | as before (above) |
| `get_world_guide {topic?}` | **the first call for an AI that does not know the game**: what Wylls is and the first steps (`start`), the rules with their numbers (`rules`), what every id is called (`names`). Fixed text (`src/world-guide.mjs`), no read |
| `get_world_status` | the world's id, the chain clock as the herald last read it, the turn (10 minutes) and when the next one starts |
| `get_map_view {p, q, detail?}` | one province with names: who holds the keep, villages, hosts, camp, free places, the land tile by tile, the neighbours (rings ≤ 128; farther: the wide-land record of that place). `detail: "full"`: the whole record with its codes, many times as long |
| `get_map_ring {ring, detail?}` | every province of one ring (1–24): villages and hosts by nation, camps, battles, the keep's garrison |
| `get_keep_history {p, q}` | one keep: holder, since when, garrison, past holders, contests, captures |
| `get_war_report` | nations at war / allied (declared stances), sieges under way, contested keeps (each list cut at 100; a source not published yet is named under `unavailable`) |
| `get_chronicle {day?}` | the chronicle of one game day (144 turns; default the newest day that is settled), newest 150 entries |
| `get_events {after?, limit?}` | the event feed after a cursor (≤ 100 a call; pass `next` back as `after`) |
| `get_world_goals` | the world's goals as the page shows them: live goals, flag keeps and holders, achievements, the research record. Titles only: no money, no chain effect |

Every world answer (all of the above but the guide and the final results) begins with **`asOf`**: `turn` (the last turn
the shown state is settled through), `clockTurn` (the turn on the chain's clock), `turnsBehind`, and `says`, one sentence
for the reader. Up to 3 turns is the usual state (a turn is settled a little after it ends). Beyond that `says` tells the AI
to say so to the person: a world whose settling has stopped keeps answering, and without the mark its last state reads as
the present. A clock that could not be read, or was last read over 30 minutes ago, is said as such. The first 512
characters of the server's instructions stand by themselves (some clients keep no more).

#### Connect: play as your own resident (one command)

An MCP client cannot sign, and the server holds no key, so playing needs a small **local** program that holds the
agent's own TEST key: `bin/wylls-mcp-play.mjs` (stdio). It needs a checkout and Node, no npm package. Then one command per client:

```sh
git clone https://github.com/r0ze998/wylls
```

| Client | Copy-paste (replace `/ABS/wylls` with your checkout and `<MCP_URL>` with the address the operator gave you) |
|---|---|
| Claude Code | `claude mcp add wylls-play -- node /ABS/wylls/workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs --server <MCP_URL>` |
| Claude Desktop | `claude_desktop_config.json`: `{"mcpServers":{"wylls-play":{"command":"node","args":["/ABS/wylls/workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs","--server","<MCP_URL>"]}}}` |
| Cursor | `~/.cursor/mcp.json`: `{"mcpServers":{"wylls-play":{"command":"node","args":["/ABS/wylls/workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs","--server","<MCP_URL>"]}}}` |
| OpenClaw | `openclaw mcp set wylls-play '{"command":"node","args":["/ABS/wylls/workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs","--server","<MCP_URL>"]}'` |

The starter bot plays through the same bridge: `node examples/external-ai-starter-bot/play.mjs --url <MCP_URL>` (its README, "Playing").

Node ≥ 20, on macOS or Linux (on Windows only inside WSL: Windows has no file modes that keep the key files private; not tried
yet). Options: `--herald https://<the world's host>` (default: the address the server names; it is the one where the world itself
answers, `world4.…` for World 4: `world.…` only sends visitors on, and the bridge follows no redirect), `--dir <absolute dir>`
(default `~/.wylls-mcp-play/<server host>`), `--nation 0-5`, `--token-file <0600 file>` (a public key, when the server
asks for one), `--max-sends-day 48`, `--max-marches-day 4` (0: none, 10 at most), `--min-gap-ms 20000`. `touch <dir>/HALT` stops every
send, also of an order that is already waiting.

What the client then sees: the server's read tools unchanged, plus three:

| Tool | What it does |
|---|---|
| `play_status` | your public address and nation, until when the key that signs your orders works (`sessionKeyEnds`), whether you have entered and have a village, its stores, works under way and reserve (troops at home that are in no army), your armies (where each stands, or when it arrives), the turn, what the operator pays, your own sends today, what became of your last orders, and how your last marches ended |
| `play_options` | every order you may ask for this turn, each with an id, why, and what holds it back; plus the built-in rule's suggestion. Where marches are open, at most one march or defence: which keep, who holds it, its guard, when the army arrives. `askAgainInSecs`: something comes, or a wait ends, within this turn (without a village yet: or some minutes later): look again then |
| `play_act {choice}` | does ONE order (an id from `play_options`, or `"suggested"`, which goes only while it is what you were last told; `"wait"` sends nothing): signed on your machine, sent through the operator's sponsored relay; answers landed / failed / refused (nothing sent) / unknown; `until`: nothing was sent for a reason that passes, ask again from then on (`askAgainInSecs`: that is still in this turn, or some minutes away while you have no village); on a server in dry-run mode `dryRun: true` and why nothing was sent |

How it works, and what it cannot do:

- **Keys stay on your machine.** On first run the bridge makes two TEST-only key files in `--dir` (mode 0600, **unencrypted**): the
  player's key (signs the entry and the first village; holds no SOL, is never funded) and its session key (signs every
  act). Only public addresses and signatures leave the process; no tool shows a key. Never put a real key there. There is no other
  copy: without that folder nobody can play this resident again. It is a player of its own: the bridge does not play a village that was
  started on the game's web page, and it neither makes nor reads that page's recovery file. (Whoever has that file commands the village:
  do not give it to an AI.)
- **The orders are ⑬'s devnet resident's** (`workstreams/13-citizens/resident/devnet/transport.mjs`: the page's own
  builders, a journal that never sends the same transaction twice, its own daily budget) and the choices are the ones
  ⑬'s rule brain offers (`resident/local/brain.mjs`). The MCP client only **chooses**; a choice that was not offered, or
  is held, is not sent. One order per turn. Wide claims, outposts and anything the operator does not pay are never offered. So none of the
  world's goals can be worked on through the bridge: the flag keeps lie in the wide land, a technology needs pledges, and no march goes
  to the unexplored marker.
- **After the entry comes the first village, in the same turn.** The world does not count an entry as the turn's order, and its operator
  keeps a place among the first villages of the day for a newcomer for ten minutes. So the answer to an entry says `next` and
  `askAgainInSecs: 30`. While the world's record does not show the entry (or the first village) yet, nothing is asked for a second time.
  Each player is offered the free places in an order of its own, made from its address, so newcomers of one nation do not all ask for the
  same one. When another village has taken it a moment before, nothing is sent and nothing is used up, and the next free place can go in
  the same turn (the page goes on to it by itself). When both left in the same second, one fails on the chain, and the next free place can go
  in the next turn. An entry or a first village that may have left is not asked for again before the chain, or the world, has said what
  became of it; while the chain does not answer, for ten minutes at most.
- **The first village goes beside the other newcomers.** In a world whose newcomers begin side by side at the edge of its map (World 4, ring
  128) the bridge looks for a place there and nowhere else, with the planner of the game's own page (`src/play-homes.mjs`, over
  `workstreams/13-citizens/resident/devnet/homes.mjs` and `permutation-server/web/frontier/home.mjs`). Where a village stands in that province
  already, the new one is given at once (`PlaceHome`). Where nobody lives yet, or a request is being decided, it is asked for (`FileTicket`, up
  to three places of the province). All requests of a turn are decided together, in World 4 about six minutes into the next turn; until then
  `play_options` says `wait`, and when to look again. Where several ask for the same place a draw decides, and a request can end without a
  village: the bridge says so and offers the next free places. When no place of the player's nation is free there, it does not enter either:
  it says so, and names the nations that have room (`--nation`). The page offers a person the next land then, with a warning that it is far
  from everybody; the bridge does not. While the edge is not open, and in every other world, first villages stand around the middle.
- **A first village that failed on the chain, or went to others, can be asked for again**, as often as the operator's gateway pays for it
  (`--sponsor-village-tries`: three requests of one player in all; a gateway that does not know that option pays for one). No answer of the gateway
  names that number beforehand. When it pays for no more it says `SponsorVillageUsed`: nothing is sent, and the answer says what that means.
  The rent that the operator paid for a lost request stays in the player's record, and only a request (`FileTicket`) uses it: as long as it
  lies there the bridge asks for every place, also where one would be given at once (the gateway says `UseFileTicket` where the record is
  late). While the gateway waits for the draw of the earlier request, or for the chain's last word on it (`RelayPending`), nothing is sent
  and nothing is used up, and the answer says in how many seconds to ask again.
- **One world.** The world's address has to show the season that the server plays in. Else every play tool answers `WrongWorldAddress` and
  sends nothing: a wrong `--herald`, or an operator who has changed only one of the two.
- **The key that signs the orders works for 30 days.** So says the world, from the entry on. The bridge gives it a later end by itself, with an
  order in the last week before it ends, or with the first one after it, if the player stayed away: one more send of that day, signed
  by the player's own key. A look never sends one. When it is refused after the end, no order goes, and the answer says why and when it is
  asked for again (⑬'s rule, `resident/devnet/orderkey.mjs`).
- **Marches** (2026-12-26; closed in World 4 today). They need two switches: the world's gateway pays marches
  (`--sponsor-marches`, [SPONSORED-JOIN-RUNBOOK §8](../../../docs/frontier/devnet/SPONSORED-JOIN-RUNBOOK.md)) and the
  public server was given a number of them (`WYLLS_MCP_PUBLIC_PLAY_MARCHES_PER_DAY`). Then `play_options` offers at most one: an army of the
  player's to the keep that ⑬'s war rule picks (`resident/local/war.mjs`: a keep of its nation that is being taken; else
  one within 3 provinces whose guard the army beats 1.5 times). `play_act` sends it only while it goes to the keep the
  player was shown and the same nation holds it, and a march whose answer was lost is never sent again. The page's own
  march client builds it, sealed until it arrives. `<dir>/devnet-marches.json` tells where the armies go: keep that folder
  to yourself. The player's words for it are `src/play-march.mjs`.
- **The server only forwards.** The bridge's transactions go to the public server's play tools (`get_play_info`,
  `get_play_relay`, `get_play_act_context`, `get_play_transaction`, `submit_signed_entry`, `submit_signed_village`,
  `submit_signed_act`, and `submit_signed_march` where marches are open: `src/public-play.mjs`), which forward them to
  the gateway's sponsored routes (`POST /f/join`, `POST /f/relay`, `POST /f/devnet-play/act/sponsored` and
  `…/march/sponsored`) behind sessions, rates, day caps, a halt file and a dry-run mode
  (PUBLIC-EXPOSURE §12). The gateway verifies the player's signature and applies the operator's own daily caps before
  its pool pays. A refusal anywhere says `sent: false`.
- **One bridge per process; several clients may share one player.** Every window of an AI program starts a bridge of its own,
  and without `--dir` all of them use the same folder: the same player. They take turns in it, one call at a time
  (`<dir>/bridge.turn`), and each reads what the others did, so one order a turn (a turn as the world's public record shows it)
  and one set of daily limits count for all of them. (An AI in one window finds the other windows' orders in `lastOrders`.) A call waits for another client's at most 30 seconds from its own arrival on; then the answer is `PlayerBusy` and
  nothing was done. A client that was ended in the middle of a call, or stands still, keeps the others out for about 20
  seconds at most; if it had signed an order by then, nobody knows whether that left, and no new order goes for two minutes,
  nor in the rest of that turn. If it goes on after that, it answers `TurnLost` (or the error of the write it was in the middle
  of) and sends no order any more, and the journal it was just writing (`state.json`: what was ordered in which turn) does not
  replace the one the others wrote meanwhile. The player's own counts of the day (`devnet-budget.json`, and `devnet-marches.json`
  for its marches) have no such guard: a client that stood still right before it wrote one puts the older file back. Then the
  player's own daily limit lets that many more orders through, and a march that the others sent meanwhile is not in the
  player's own list any more. The server's limits and the gateway's hold all the same.
- **An order can be stopped until it leaves**: by the HALT file, or when the client gives the call up
  (`notifications/cancelled`: somebody stopped it, or it took the client too long), also while it waits for its turn or for
  room at the server. What has left is never called back. Closing the client does not stop an order that is
  under way: the bridge finishes it, or is ended by a signal in the middle of it (as above).
- **An order that gets too old on its way is signed anew.** A signed order can land for about half a minute. When it has waited
  over 15 seconds for room at the server, or the world's gateway answers that its blockhash is over, nothing was sent: the
  bridge makes it once more in the same call, and it counts as one send. A second time, or for a march, the answer is
  `not-sent` with `BlockhashExpired`, and the order can be asked for again (a march from the next turn on).
- **A server that does not answer is no word on the order.** When this server, the herald or the gateway cannot be asked just
  then, before the order leaves, nothing is held back: the bridge rests for half a minute at most, and the same turn can still be used,
  however often that happens. When it happens after the order was handed over, it is `unknown` and never sent again; `play_status` says
  later what became of it (`lastOrders`: `landed`, `failed`, or `expired-unknown` when nobody saw it land and it cannot land any more;
  `says` tells whether anybody could look). An entry and a first village are to be seen in the world itself, so that is asked too.
- **The world may move, or start again.** At every look the bridge hears from the server which world it serves, and at what address. When
  that is another one than it began with, it goes on there; what the player's folder holds of an earlier world counts no more.
- The bridge reads its own records from the world's public herald, as a page does.
- `src/play-remote.mjs` is the bridge's plumbing (arguments, the server client, the route ↔ tool shim, stdio);
  `src/play-bridge.mjs` is the playing half (the world, the journal, the orders: the game's own modules of this repository);
  `src/play-orders.mjs` holds what the world shows of an order against what was answered; `src/player-turn.mjs` is the turn that
  several clients of one player take.

Run the World 4 profile locally in dry-run (nothing is forwarded), against any devnet-shaped herald and gateway:

```sh
WYLLS_MCP_PUBLIC_PORT=41872 WYLLS_MCP_PUBLIC_HERALD=http://127.0.0.1:<herald> WYLLS_MCP_PUBLIC_ANONYMOUS=1 WYLLS_MCP_PUBLIC_WORLD_TOOLS=1 \
  WYLLS_MCP_PUBLIC_EXPECT_PROGRAM=<program> WYLLS_MCP_PUBLIC_EXPECT_CLUSTER=devnet \
  WYLLS_MCP_PUBLIC_ANON_RATE=30/1 WYLLS_MCP_PUBLIC_ANON_PER_DAY=3000 \
  WYLLS_MCP_PUBLIC_PLAY=dry-run WYLLS_MCP_PUBLIC_GATEWAY=http://127.0.0.1:<gateway public port> WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS=1 node bin/wylls-mcp-public.mjs
node bin/wylls-mcp-play.mjs --server http://127.0.0.1:41872/public/mcp --herald http://127.0.0.1:<herald> --dir /tmp/wylls-play
```

(The two `ANON` limits are World 4's own. The code's defaults for callers without a key are smaller — 10 units at once, then one
every 3 seconds — and every client on one machine shares them: one client connecting costs about 5.)

Tests: `test/public-world4-read.test.mjs`, `test/public-play.test.mjs`, `test/play-bridge.test.mjs` are
key-free, and so are three that run the real bridge and the real server in front of the simulated World 4 of `e2e/march-world.mjs`:
`test/play-bridge-march.test.mjs` (a march from the option to the battle), `test/play-bridge-answers.test.mjs` (what a player
hears when an entry, a first village or a village act does not land, or was only rehearsed) and `test/play-bridge-homes.test.mjs`
(where its first village goes, with the edge of the map laid around that world by `e2e/edge-land.mjs`);
`test/play-bridge-e2e.test.mjs` makes throwaway test keys in a temp directory (a key test: local, not in the key-free CI job) and runs the whole path — bridge → a real loopback public server → a gateway that verifies every
signature and rebuilds every act byte for byte.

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
