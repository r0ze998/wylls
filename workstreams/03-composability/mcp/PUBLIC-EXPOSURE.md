# ③ MCP public exposure for a devnet season (policy + what is implemented)

2026-11-20. Status: **design + implementation behind settings, default OFF, loopback only. Nothing is exposed.**
(2026-12-23: §12 adds what the Phase 1 pillar asks for World 4 — reads without a key, nine more read tools, and play
through the operator's sponsored relay — each behind its own setting, all off by default. Where §1–§11 say "no write
tool" or "keys only", they describe the server with those settings unset, which is still the default.)
The decisions only r0ze can take are listed at the end (§9) with recommendations; all were approved on 2026-12-02
and §10 says what of them is in code. The defaults stay the safest choice (keys only, no anonymous access, public scope only, loopback bind).

Code wins over this text. Files: `src/public-mcp.mjs`, `src/public-tools.mjs`, `src/api-keys.mjs`,
`src/rate-limit.mjs`, `src/audit.mjs`, `src/exposure.mjs`, `bin/wylls-mcp-public.mjs`, `bin/public-settings.mjs`,
`bin/wylls-mcp-key.mjs`, `bin/owner-exposure-settings.mjs`, `src/protocol.mjs`; tests `test/public-exposure.test.mjs`,
`test/public-adversarial.test.mjs` (the independent verifier's probes, verify-pr114); real-HTTP driver
`e2e/public-verify.mjs`.

## 1. Three surfaces, three rules

| Surface | Server | Who | What it can do | On a devnet season |
|---|---|---|---|---|
| **P — public world data** | `bin/wylls-mcp-public.mjs` (new, separate process) | any agent with a public API key (anonymous only if r0ze allows it) | read the public herald: season, standings, nations, sieges, final results, one Holding by coordinates | **may be public** (§9 Q1). It serves nothing the herald does not already serve to anyone |
| **O-read — an owner's own view** | `bin/wylls-mcp.mjs` (existing) | an OAuth link the **owner's wallet signed** | the owner's village, storehouses, operations, the agent's budget (off-chain data of the relay and this server) | owner-only, never public |
| **O-write — acting** | `bin/wylls-mcp.mjs`, `send_caravan` only | the same link **plus** `wylls.caravan`, the owner-signed grant limits and the owner-signed relay capability command | send a caravan between the owner's own places through the agent wallet | **not reachable on devnet today**: the relay refuses `--agent-wallet` off localnet (`permutation-gateway/src/frontier/config.mjs`: "--agent-wallet: the test custody exists on localnet only"), and the playable lane's page actions are localnet-only (devnet runbook P1/P4) |

Never through MCP, on any surface: anything signed with a player's key (the servers hold no player key: the owner
server holds a sealed relay *capability*, not a session key), any `NEVER_DELEGATED` action (`Join`, `SetSession`,
`PlaceHome`, `FileTicket`, `FileOutpost`, `DeclareSiege`, `RetireHost`, `IssueGrant`, `RevokeGrant`, `GrantCapacity`, `RevokeCapacity`, `OpenLot` (`permutation-gateway/src/frontier/agent/contract.mjs` `NEVER_DELEGATED`) — refused by the agent policy whatever a policy
lists: `policy.mjs` `normalisePolicy`/`checkAllowed`, re-checked by test E10), relay sponsorship, operator or time
controls. An external AI (⑤ B) acts only by signing its own transactions with its own wallet, under the same rules as a
person; MCP only lets it observe.

**Fog of war.** The fog is drawn by the client (`permutation-server/web/frontier/map/fog.mjs`, local worlds only;
runbook P5). The chain and the herald serve every account to everyone by design. The public tools therefore reveal
nothing secret and promise to hide nothing; a scraper could read the same data from the herald directly. What the
public server adds is attribution, quotas and a smaller surface, not secrecy.

**The public server applies no fog (Q-MCP2-3, owner 2026-12-02: keep, and say so).** Any key holder can read any
Holding by its coordinates (`get_public_holding`: its owner Citizen, order, generation), every siege and keep of the
latest turn (`get_sieges`), every nation's standings (`get_standings`) and the stances between all nations
(`get_nations`) — whether or not a village of theirs could see them on the page. This is public chain data and stays
so; a world whose fog must hold against outside readers must not be served by this server (and its herald must not be
public either). The per-player fog exists only on the read-only local-play server (`get_territory_status`,
`get_world_goals`), and there it is advisory too: README "Fog is advisory on loopback".

**Wording (Q-MCP2-10, owner 2026-12-02).** Seasons were abolished on 2026-11-23: the world is continuous. The tool
names `get_world_season` and `get_season_final` and the answers' fields (`season`, `final`) are kept so that clients
do not break; their titles, descriptions and error texts speak of the world. Where this document says "season" below
it means the period the server is exposed for a devnet world, not a round of the game.

## 2. Authentication

| Surface | Model | Why |
|---|---|---|
| P | **Per-agent API keys** (`Authorization: Bearer wylls_pk_<id>_<secret>`). The key file stores only SHA-256 hashes (0600, atomic writes); a token is shown once. Each key has the scope `wylls.public` only, an optional tool list, optional own rate and daily quota, an expiry and a revocation time; the server re-reads the file within ~5 s, so revocation needs no restart; a changed file that is broken (not JSON, a bad entry, a key with a scope other than `wylls.public`) is refused and the keys loaded before stay; a file readable by group or others is refused **at start only**: when its mode is widened while the server runs, the next re-read logs a warning and still accepts it (`api-keys.mjs` `#load`; security audit D-security-audit-5); a key file that
is deleted or moved away accepts **no** key until it is back (fail closed, verify-pr114). | Attribution and per-agent limits for headless agents that cannot do a browser OAuth flow (github-mcp-server's PAT + toolsets model). A key is not authority: it unlocks only public data. |
| P, anonymous | Off by default (`WYLLS_MCP_PUBLIC_ANONYMOUS=1`): keyed by client address, smaller limits. | Address-keyed limits are weak (IPv6 rotation, NAT): r0ze decides (§9 Q5). |
| O | **Wallet-signed session** (existing, PR #22/#28): OAuth 2.1 + PKCE S256 + RFC 8707 resource/audience + RFC 9728/8414 discovery + DCR; the consent is the owner's wallet signature over a statement naming this server, client, scopes, agent and limits; refresh rotation with reuse detection; RFC 7009 revocation; owner-signed revocation pages. | The wallet is the identity; no account system, no password, no custody. |

Refused on purpose: **token passthrough** (the public server refuses any bearer that is not one of its keys, so an
owner-link token is never accepted or forwarded — MCP 2025-11-25 authorization "Token Audience Binding"); a shared
static secret; API keys with acting scopes (refused at load: `api-keys.mjs` `KEY_SCOPES`).

## 3. Scopes per tool

| Tool | Server | Scope | Cost (quota units) |
|---|---|---|---|
| `get_world_season`, `get_season_final`, `get_public_holding` | public | `wylls.public` | 1 |
| `get_standings`, `get_nations`, `get_sieges` | public | `wylls.public` | 2 |
| `get_connection`, `get_village_status`, `check_resource_shortfall`, `prepare_caravan`, `get_operation_status`, `get_run_status`, `list_operations`, `get_cooperation_status` (opt-in) | owner | `wylls.read` | 1 call |
| `get_connection`, `get_village_status`, `check_resource_shortfall`, `get_relations`, and opt-in `get_cooperation_status`, `get_territory_status`, `get_world_goals` (no operation tools: it never sends) | read-only local-play (loopback only, never public) | `wylls.read` | 1 call |
| `send_caravan` | owner | `wylls.read` + `wylls.caravan` + signed grant | 1 call |

The public server checks each tool's scopes before it runs; a missing one is HTTP 403 with
`WWW-Authenticate: Bearer realm="wylls-public", error="insufficient_scope", scope="…"` (the MCP step-up challenge,
as the TypeScript SDK's `requireBearerAuth({requiredScopes})` answers). A key's tool list hides the other tools from
`tools/list` and answers them as unknown tools. Not included yet (§9 Q9): any wallet's `/h/me/{wallet}`, the event
feed, province envelopes, overview/roster binaries (whole-map reads: scraping cost).

What every client is told at `initialize` (v1-devnet-notice, owner Q-OPS-1 (a) 2026-12-19): the instructions end with the
short test-network notice, and `serverInfo.description` (an MCP 2025-11-25 `Implementation` field) is the same line —
"Data from a Wylls trial world on Solana devnet, a test network: no money value, no prizes; the world may stop or start
over without notice." (`src/public-tools.mjs` `PUBLIC_NOTICE`; tests W3, E4). The tool names, schemas and descriptions
are unchanged. Full terms and privacy text wait for legal review (stage (c)).

## 4. Rate limits and quotas

| Where | Default | Setting |
|---|---|---|
| public, per key | 30 at once, then 1 a second; 5 000 units / UTC day | `WYLLS_MCP_PUBLIC_RATE`, `_PER_DAY`, or per key (`--rate`, `--per-day`) |
| public, per anonymous address (if on) | 10 at once, then 1 every 3 s; 500 units / day | `WYLLS_MCP_PUBLIC_ANON_RATE`, `_ANON_PER_DAY` |
| public, IPv6 /48 around an anonymous address | 3 times the line above (an IPv6 address counts by its /64) | `WYLLS_MCP_PUBLIC_ANON_WIDE_FACTOR` |
| public, a **shared** address the operator listed (§4.1) | 60 at once, then 10 a second; 50 000 units / day; each session of it what one anonymous address may | `WYLLS_MCP_PUBLIC_SHARED_RANGES`, `_SHARED_RATE`, `_SHARED_PER_DAY` |
| public, whole server | 200 at once, then 50 a second (protects the herald); callers without a key leave the last quarter to key holders, when the server has keys. A caller without a key that asks without pause (more than 40 requests, then more than 3 a minute) leaves one more quarter to those who ask for little (test R15) | `WYLLS_MCP_PUBLIC_GLOBAL_RATE` |
| public, connecting (`initialize`, its notification, `tools/list`) once one of the lines above is used up | 15 messages at once (five clients), then 1 every 2 s, per key, address or IPv6 /48; for a shared address 60, then 5 a second, and each session of it no more than one address; for the whole server 150, then 20 a second | — |
| public, answer size | ≤ 64 KB, else `ResultTooLarge` (never cut silently; it says how many event rows would fit, or to leave out `detail: "full"`); request body ≤ 16 KB, else 413, and the connection ends with that answer | — |
| owner, unauthenticated routes that keep state | 20 at once, then 1 every 2 s per address (existing) | createHandler `rateLimit` |
| owner, tools/call per link | 30 at once, then 1 a second (existing, `server.mjs` `limited`) | — |
| owner, tools/call per link per day | off | `WYLLS_MCP_LINK_PER_DAY` (new) |

The global bucket is spent only by a caller that passed authentication (a key, or an allowed anonymous caller): a
flood of requests without a valid key gets 401 and cannot starve key holders (verify-pr114; before, the bucket was
charged first). Nor can a flood by one valid key (security audit 2026-11-22, M-5, D-security-audit-4; fixed by #164):
the caller's own bucket is charged before the global one (`public-mcp.mjs` `handler`), and a request it refuses
takes no global token, so one key spends at most its own rate (default 1 a second after a burst of 30) of the global
bucket. Before #164 the order was the other way round and one key over its rate could empty the global bucket for
every other key (`429`, `reason: "global"`). Many anonymous addresses together, if anonymous access is on, can use it
only down to the quarter kept for key holders (2026-12-25; tests R1, R2). Buckets and daily quotas live in memory: a restart of the server starts every key's day again.

A client that is refused while it **connects** has no tools for as long as it runs: Claude Code 2.1.333 went on without them and did
not ask again, however short the wait. So those three messages, which never reach the herald, have the small allowance of their own
above. It is used only when the normal one is empty and takes nothing from the global bucket (2026-12-25; tests R10–R13). An
office or an event behind one address therefore keeps its newcomers connected; their reads wait their turn.

A refused call answers HTTP 429 with `retry-after` and `error.data.reason` (`rate`, `quota`, `global`); its message names the
wait too, because an AI reads the message and not the header. It is not
always free (D-security-audit-4; the checks run in the order of `public-mcp.mjs`'s header): a call refused by the
caller's bucket spends nothing; a call refused by the global bucket has spent one unit of the caller's bucket; a
tool call refused by the daily quota has spent its global token and its bucket units — 1, or 2 for a
cost-2 tool, whose extra unit is taken before the quota is asked (`charge`) — and no quota units. Keys and
anonymous addresses have a daily-quota table each, of 10,000 entries (least-recently-used forgotten), so a crowd of
anonymous addresses cannot push a key's count out (audit L-10, closed 2026-12-25; test R3).
Memory is bounded per table (least-recently-used key forgotten, never the whole table). The herald is
public directly, so these limits do not protect it from direct scraping: the reverse proxy must limit `/h/*` too (§7).

### 4.1 Addresses that many people share (hosted AI connectors, an office, an event)

claude.ai and ChatGPT call a remote MCP server from their provider's own addresses, and every one of their users shares
them ([Claude](https://platform.claude.com/docs/en/api/ip-addresses),
[OpenAI](https://developers.openai.com/api/docs/guides/ip-addresses)). With one allowance per address, the first few users
use up everybody's. An office, a school or an event has the same trouble: everybody there goes out through one address.

**The rule (r0ze, 2026-12-26): the limits stay as they are for everybody, and a shared address that the operator knows is
listed.** An address nobody told the operator about stays one caller: its AIs are told to wait, and nobody is banned.

`WYLLS_MCP_PUBLIC_SHARED_RANGES=<file>` names the list: one address or CIDR a line (`#` starts a comment), or the JSON list a
provider publishes. An address alone is the caller it stands for: an IPv4 address by itself, an IPv6 one with its /64. The
file is read again when it changes (the providers' ranges do change, and events end), without a restart, and the server's log
says how many ranges count. A line that is no address, or wider than an IPv4 /16 or an IPv6 /32, is left out, and the log
gives its number. A file with nothing usable in it keeps the last good list, and lists nobody at a start; only a comment in it
lists nobody on purpose; a file that cannot be read stops the start (tests R6, R17).

A listed address gets the larger allowance of the table, and each of its sessions (`Mcp-Session-Id`) no more than one
anonymous address has. How far that goes with World 4's values, for AIs that have just arrived and look around (a dozen reads
each, one every 4 to 12 seconds, two waits before they give up): of ten behind one address that is not listed, more than half
of the reads fail; of thirty behind a listed one, none (test R16). With forty a few fail, with sixty about a third. More than
thirty at once would need a higher `WYLLS_MCP_PUBLIC_SHARED_RATE` on that day, which is r0ze's to decide (simulated, three
runs each: with `200/0.03` a hundred at once lose none, and callers elsewhere lose none either).

Being listed is about the number of reads only: it is no proof of who calls, and it changes no scope, no tool and no limit of
the play tools. Two newcomers a day and three players at once per address hold on a listed one too (§12.4, test J19), and the
gateway's own limit per network behind them. An event where many people are to *enter* the world with an AI needs those numbers
decided beforehand: each entry costs the operator SOL. Session ids count at a listed address only; what somebody there can use
up by making up ids is that address's own allowance (test R5). Off unless the file is set.

## 5. Abuse cases

| Case | What stops it |
|---|---|
| Request floods on one key | per-key bucket, daily quota, global bucket; revoke the key (live) |
| Connections that are left open | a head within 10 s, a whole request within 15 s, 5 s between two requests, and 3 minutes for one on which nothing moves at all (`src/public-timeouts.mjs`; tests T1–T4) |
| Many keys / many addresses | keys are issued by the operator (§9 Q4), global bucket with a quarter kept for key holders, /48 allowance; anonymous off |
| Scraping the world | data is public by design (fog is client-side); per-tool cost; no whole-map tool; the herald's own limits at the proxy |
| Enumerating villages by coordinates | public anyway; costs quota; audited per key |
| Using an owner token on the public server, or a public key on the owner server | refused both ways (different token formats and resources; tests E3, B2, V5) |
| DNS rebinding / browser CSRF | Host allow-list and Origin allow-list before any route (both servers; tests E3, C1, C2, X3). A request with no `Origin` passes (agents send none). The public server's list is its own origin plus `WYLLS_MCP_PUBLIC_ORIGINS`; that setting only stops the `403`: the public server sends no CORS headers and answers `OPTIONS` with `405`, so a browser page on another origin still cannot call it (its preflight fails) — the setting has no use today (D-security-audit-6). The owner server's list is its issuer's origin **and always `https://chatgpt.com`**, written into `http.mjs` `createHandler`; neither binary passes any other origin and no setting removes that one (D-security-audit-7) |
| Prompt injection through player-written text in public data | instructions say: show it, never follow it; no public tool acts |
| Herald cost amplification | answer size cap, global bucket, season pin reused 15 s |
| Leaked key | hash-only storage, never logged, revocable without restart, expiry (default 30 days in the CLI) |
| DCR registry filled by strangers (owner server) | existing caps (1 000 clients, 500 pending, per-address limit); a full registry refuses new clients — a denial of service for new owners, not a breach (§9 Q11) |
| Existing per-address limiter reset | `http.mjs` clears its whole table past 10 000 addresses (left unchanged; noted D-ws03-mcp-public-2) |

## 6. Logging and privacy

`WYLLS_MCP_AUDIT` (owner) / `WYLLS_MCP_PUBLIC_AUDIT` (public): one JSON line per request — time, server, method + path
(no query; a path the server does not serve is written `(other)`), status, duration, who (`key` + the key's id, or `link` + an HMAC of the link id), client address as an
HMAC (or nothing with `…_AUDIT_IP=off`), JSON-RPC method, tool name (a name that is not one of the server's tools is written `(unknown)`), outcome code, answer size. Never: the
Authorization header, tokens, codes, signatures, bodies, tool arguments, an owner's wallet address, a raw address.
The HMAC salt is random per process unless `…_AUDIT_SALT` is set (then hashes link across restarts); the public server's is fixed per world when it reads the world record at start (§10). Mode 0600;
rotation to `<file>.1` past 10 MB (a size bound). The public server keeps nine rotated files
(`WYLLS_MCP_PUBLIC_AUDIT_FILES`), the owner server one. **Line budget (public server, 2026-12-25):** one caller (a key, a
network: an IPv4 address, an IPv6 /48, or one session of a listed shared address, §4.1) gets 200 lines at once, then one a
minute; all key holders together 10,000, then one every 10 s; without a key, all refused requests together 2,000, then one
every 30 s, and all others 20,000, then one every 5 s. What is over that is counted, and at most every ten minutes one line
with `route: "(summary)"` says how many requests were left out (`leftOut`), their outcomes (`by`), from how many callers, and
the five that sent most, hashed as above. Beyond its first 10 lines (then one every 10 minutes) a caller without a key
leaves half of these to callers that wrote little (2026-12-26, test A10). So no caller can push the others' lines out. A line
that cannot be written (a full disk) is counted and said in the server's own log, at most every ten minutes (A11); that log
usually lies on the same disk, so its lines can be lost too, and requests are answered all the same (A13). A play write that was
taken, or may have been, always has its own line; a rehearsed one (dry run) counts like any other request (A12). `gone: true`:
the caller hung up before its answer was sent, or that answer still waited behind another one when the connection ended (A14; tests A1–A14).
`AfterClose`: a request that came behind a body that is too large, on the same connection. The answer to such a body ends the connection,
so nothing behind it is carried out (2026-12-27, test R21). **Retention in days (public server, 2026-12-02, §9 Q6):**
`WYLLS_MCP_PUBLIC_AUDIT_RETENTION_DAYS` — at start and then at most once an hour, a rotated file last written before
the limit is deleted (each of them) and older lines of the live file are dropped; the default is **14 days when the public origin is
not loopback** and off on loopback (a number 1–366 or `off` overrides). The owner server has no retention setting.
**The public server's salt is fixed per world (finish-428, §10 item 6):** unless `…_AUDIT_SALT` is set, it is a 0600
file beside the audit log, `<audit>.salt.<programId>.<seasonAddress>` (the herald's `/h/season`, read once at start;
`src/public-world.mjs`), made with 32 random bytes the first time and read again on every start in that world. A herald
that does not answer within 10 s at start, or a salt file that cannot be made or read (its content must be 64 hex
characters): random per process, as before (the start log says which: `salt per world (<file>)`, `per process (the
world record was not read)`, `per process (the per-world salt file could not be made)` or `configured`). A salt file
found readable by group or others is set back to 0600. No audit file (`…_AUDIT` unset): no salt file. The owner server's
salt is still random per process unless `WYLLS_MCP_AUDIT_SALT` is set. Checked in the real-HTTP run: the owner wallet, the public key's token, `Bearer` and
`127.0.0.1` appear 0 times in either log.

## 7. TLS and reverse proxy (assumptions for a season)

- Both servers stay bound to `127.0.0.1`; TLS ends at the operator's reverse proxy (the herald's, runbook: "only the
  herald is public, behind a TLS reverse proxy"). No `…_ALLOW_REMOTE_BIND`.
- Public server: proxy `https://<herald origin>/public/mcp` → `127.0.0.1:<port>/public/mcp`; set
  `WYLLS_MCP_PUBLIC_ORIGIN=https://<herald origin>` (its host name joins the Host allow-list), or keep the proxy's
  `Host` and add the internal name with `WYLLS_MCP_PUBLIC_ALLOWED_HOSTS`. Since 2026-12-02 the server refuses to
  start with an **http** `WYLLS_MCP_PUBLIC_ORIGIN` on a host that is not loopback (§9 Q11's https rule, the public
  server's part); http stays accepted on `127.0.0.1`, `localhost` and `[::1]`.
- `WYLLS_MCP_PUBLIC_TRUST_PROXY=1` / `WYLLS_MCP_TRUST_PROXY=1` only when the proxy **appends** the client address to
  `X-Forwarded-For`; the server trusts only the right-most entry, and only when it is an IP address (anything else
  is the proxy's address; v1-ops-gaps G-8). Per-address limits group an IPv6 caller by its /64, like the gateway.
  Without it every caller is the proxy's address.
- The proxy also caps body size and time, adds HSTS, and rate-limits `/h/*` itself.
- The owner server, if it is ever exposed (a write path needs a non-localnet agent wallet first), gets its own https
  origin (the OAuth issuer must be https; ChatGPT/Claude connectors require it).

## 8. Compared OSS patterns (GitHub)

| Reference | Pattern | Taken |
|---|---|---|
| MCP spec 2025-11-25 `basic/authorization.mdx` — https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2025-11-25/basic/authorization.mdx | OAuth 2.1 + RFC 8707 audience; 403 `insufficient_scope` + `scope=` step-up; no token passthrough | owner server already; public server: scope challenge, refuses foreign tokens |
| TypeScript SDK `requireBearerAuth` / `verifyBearerToken` — https://github.com/modelcontextprotocol/typescript-sdk/blob/main/packages/server/src/server/middleware/bearerAuth.ts ; rate limits in `server-legacy/src/auth/handlers/token.ts` (express-rate-limit, 50 / 15 min on auth routes) | `requiredScopes` checked per request, `expectedResource`; rate limits on auth endpoints | per-tool scopes (finer than per-request), the challenge header format |
| github-mcp-server — https://github.com/github/github-mcp-server (README: `--read-only`, `--toolsets`, `--tools`) | PAT per user, toolsets allow-list, read-only mode wins over everything | per-key tool lists; a separate read-only server rather than a mode |
| Cloudflare workers-oauth-provider — https://github.com/cloudflare/workers-oauth-provider (README, storage-schema.md) | tokens/secrets stored only as hashes; resource server enforces scopes; split AS/RS | hash-only key file; the public server is a resource server with no AS |

## 9. Questions only r0ze can decide (recommendations)

1. **Expose the public read server in the devnet season?** Recommend: yes, after the first playable devnet, keys
   only, behind the herald's proxy at `/public/mcp`. The runbook's "only the herald is public" changes to "herald +
   public MCP".
2. **May an API key ever carry an acting scope?** Recommend: never. Acting = the player's own signed transaction, or
   an owner-signed link to the owner server.
3. **Who may get acting scopes (owner server write links) on devnet?** Recommend: nobody in the first season (the
   agent wallet is localnet-only anyway); later only an owner for their own village, inside their signed limits.
4. **Wallet signature to obtain a public key?** Recommend: operator-issued keys for the first season (few external
   AIs, label = who); later self-service where the requester's wallet signs a key request (binds a key to a wallet
   for attribution; no custody).
5. **Anonymous public access?** Recommend: off for the first season.
6. **Audit retention and salt.** Recommend: 14 days, `ip=hash`, a salt fixed per season and destroyed after it; a
   short privacy notice on the season page.
7. **Must an AI say it is an AI when it connects** (ties to ws05b Q(a))? Recommend: the key's label records the
   declared kind (`ai`/`tool`) and its operator; no runtime claim is trusted.
8. **Quota numbers** (§4 defaults). Recommend: keep them for the first season and read the audit log.
9. **More public tools** (any wallet's `/h/me`, the event feed, province envelopes)? Recommend: not in the first
   season; add the event feed first if external AIs need it.
10. **Hosting (B11).** Recommend: the same operator host as the herald, loopback bind, the herald's proxy and
    certificate; no separate cloud service.
11. **The owner server's "TEST" authorization server on a public origin**: is the wallet-signed consent the
    production identity (no external identity provider)? Recommend: yes, after an independent review, with an https
    issuer, `claude`/`chatgpt` redirect profiles chosen explicitly, and the DCR caps re-sized.

## 10. What of §9 is in code (2026-12-02)

Owner 2026-12-02: every recommendation above is approved. In code and tested (`test/public-exposure.test.mjs`,
`test/public-adversarial.test.mjs`, `test/public-recs-mcp.test.mjs`, `test/public-finish-428.test.mjs`, `test/test-gaps-34-public.test.mjs`): 1, 2, 3, 4, 5, 8, 9 as before, and now

- **6, retention**: 14 days on a public origin (§6). **Salt fixed per world** (finish-428, owner Q-RECS-7 (1), the
  recommended option): a random value in a 0600 file beside the audit log, named by program + world record address
  (`<audit>.salt.<programId>.<seasonAddress>`; never derived from the world's id, which is public). The herald down at
  start → per process (logged). **The operator destroys it** by deleting the file when the world is retired; hashes
  after that cannot be linked to earlier ones. `WYLLS_MCP_PUBLIC_AUDIT_SALT` still overrides.
- **7, declared kind and operator**: `bin/wylls-mcp-key.mjs add --kind ai|human|service --operator <name>`; stored
  with the key (`kind`, `operator`; absent = not declared), shown by `list`. Not written to the audit log (the key's
  id is). **Required outside a local world** (finish-428, owner Q-RECS-7 (2), the recommended option "required once
  keys are issued for devnet"): when the herald's `/h/season` names a cluster other than `localnet` / `fixture` (devnet
  first), or the record is not read at start, a key without both is refused (`invalid_token`, "this world needs a key
  issued with --kind and --operator"); the start log lists such keys. The rule is decided **once, at start** (the
  record is waited for 10 s): a herald that was down then keeps the server on "required" until a restart, also for a
  local world. `--operator` is 1–64 printable ASCII characters with no space at either end (`api-keys.mjs` `OPERATOR`);
  `list` prints `kind=… operator=…` (`-` when not declared). Anonymous access, where it is on, is not affected. Nothing else is allowed or refused by them. (This
  section's Q7 said `ai`/`tool`; the kinds built are `ai`, `human`, `service`.)
- **11, https**: the public server's public URL only (§7). The owner server's issuer is unchanged
  (`bin/mcp-settings.mjs` still decides no scheme policy: it is the local TEST authorization server, loopback unless
  opted in), and the DCR caps are not re-sized: both wait for the independent review Q11 names.
- 10 (hosting) is not code.

## 11. Devnet deployment (mcp-devnet, owner OK 2026-12-07 18:55)

r0ze approved the public read server for devnet (§9 Q1 "yes, after the first playable devnet"). What was added for it,
with the operator's steps in **DEVNET-RUNBOOK.md**:

- **World pin** (`WYLLS_MCP_PUBLIC_EXPECT_PROGRAM`, `_CLUSTER`, `_WORLD`; `bin/public-settings.mjs`, `src/public-tools.mjs`
  `PublicReader` `expect`, `src/public-world.mjs` `checkWorldPin`): a pinned server starts only when the herald's world
  record matches (fail closed: herald down at start → exit 2), and while it runs every tool answers `WrongWorld`
  (not retryable) whenever the herald serves another world. Unset = not pinned (local worlds as before). Test
  `test/public-devnet-pin.test.mjs`.
- **Start script with the devnet policy** (`deploy/devnet/run-devnet-mcp.sh`): refuses anonymous access, a non-loopback
  bind, a missing pin or a cluster other than devnet, a missing audit log, a key file not 0600; parses its env file
  (never sources it); supervises and restarts the server.
- **Tunnel** (`deploy/devnet/run-devnet-mcp-tunnel.sh`, `cloudflared-mcp.yml.example`): a cloudflared named tunnel that
  forwards only `/public/mcp` (the herald keeps its own quick tunnel; §7's "same proxy as the herald" does not apply to
  the current devnet host, which has no reverse proxy); a quick tunnel for smoke tests only.
- **Smoke test** (`e2e/devnet-smoke.mjs`): 17 read-only checks that are safe against the live server (no revoke, no
  rate-limit drive).
- **Write tools: none.** The public server has no write tool; acting through MCP on devnet stays off until a write path
  goes through the item-25 sponsored caps (not built). *(2026-12-23: built, behind `WYLLS_MCP_PUBLIC_PLAY`, off by
  default — §12. World 3's deployment sets none of it.)*

## 12. World 4: open reads and sponsored play (p1-mcp-world4-public, 2026-12-23)

Phase 1 pillar 1, approved by r0ze 2026-12-23 13:26: "public MCP for World 4 + external AI play". What was built, what
each part changes of §1–§11, and what is still r0ze's to decide (Q-P1MCP-1..5 at the end). Code: `src/public-tools.mjs`
(`WORLD_TOOLS`), `src/public-play.mjs`, `src/play-bridge.mjs`, `bin/wylls-mcp-play.mjs`, `bin/public-settings.mjs`,
`deploy/devnet/run-devnet-mcp.sh`, `deploy/devnet/world4-mcp.env.example`. Code wins over this text.

### 12.1 Three switches, all off by default

| Switch | What it turns on | Changes which earlier decision |
|---|---|---|
| `WYLLS_MCP_PUBLIC_ANONYMOUS=1` (existing) + on devnet the start script's own `WYLLS_MCP_DEVNET_OPEN_READS=1` | callers without a key may read, per client address, inside the anonymous limits (§4) | MCP-5 "anonymous off for the first season" (§9 Q5). The script still refuses one line without the other |
| `WYLLS_MCP_PUBLIC_WORLD_TOOLS=1` | nine more read tools: `get_world_guide` (fixed text), `get_world_status`, `get_map_view`, `get_map_ring`, `get_keep_history`, `get_war_report`, `get_chronicle`, `get_events`, `get_world_goals` | §9 Q9 "more public tools: not in the first season; the event feed first". Still not included: any wallet's `/h/me`, whole-map files (control, roster, the whole territory answer) |
| `WYLLS_MCP_PUBLIC_PLAY=dry-run\|on` (+ `WYLLS_MCP_PUBLIC_GATEWAY`) | the seven play tools of §12.3, and an eighth where the operator opens marches | §11 "Write tools: none", runbook §0/§6. **§1's rule is kept**: nothing is signed with a player's key by any server, and no `NEVER_DELEGATED` action is delegated — the player's own key signs on the player's own machine |

A key (§2) is still accepted everywhere and still carries only `wylls.public` (§9 Q2 unchanged: a key is never
authority to act; with play it is a rate-limit identity, the authority is the player's signature).

### 12.2 The world tools

All are GETs of the public herald (`/h/status`, `/h/province/…`, `/h/world/wide/route`, `/h/overview2/…`, `/h/keep/…`,
`/h/nations.json`, `/h/sieges/latest.json`, `/h/conquest/{day}.json`, `/h/events`), but `get_world_goals`: the herald's own
public proxy of the gateway's public goals answer (`GET <herald>/gw/f/goals/state`, the read the game page makes; cached
30 s here because every caller of this server is one address there). It is checked as the page checks it (a
`world-goals` answer of this world with `effects.money` and `effects.chain` = `none`) and refused otherwise.
No fog (as §1). Each answer is filtered and bounded: byte fields are dropped, lists are cut and say so (`more`, `cut`),
and the 64 KB cap still fails an answer rather than cutting it silently. Costs: 1 (`get_world_guide`, `get_world_status`,
`get_keep_history`), 2 (`get_map_view`, `get_chronicle`, `get_world_goals`), 3 (`get_map_ring`, `get_war_report`,
`get_events`). The turn in `get_world_status` comes from the chain clock the herald read (`/h/status`), never from this
machine's clock; no clock → `turn: null`.

(2026-12-25, launch) **`asOf` on every world answer**: the MCP layer (`src/public-mcp.mjs`, `PublicReader.dated`) puts the
last settled turn, the clock's turn and the turns between in front of each answer. The settled turn is the turn of
`/h/sieges/latest.json` (the herald writes it once every province is past that turn; a resting province counts through its
proven rest), or the answer's own when that is further; the standings, the sieges and the war report say their own turn. It costs the herald one `/h/status` read per 5 s and one sieges read
per 15 s for all callers together, and is waited for at most 3 s: an answer never fails for it. This machine's clock is used
for one thing only: to say that the herald's clock reading is over 30 minutes old. **Short answers:** `get_map_view` and
`get_map_ring` give names and only what is there; `detail: "full"` gives the record as before.

### 12.3 The play tools: what the server does and does not do

```
MCP client ──stdio──▶ bin/wylls-mcp-play.mjs (the agent's OWN two TEST keys; builds, checks, signs; journal; own budget)
                        │ reads its own records: the world's public herald
                        └─https──▶ /public/mcp  play tools ──loopback──▶ the gateway's PUBLIC listener
                                   (sessions, rates, day caps,           POST /f/join, POST /f/relay,
                                    halt file, dry-run; NO key)          POST /f/devnet-play/act/sponsored
                                                                         (signature verified, replay barrier,
                                                                          the operator's daily caps, pool co-signs)
```

| Tool | Gateway route | Kind |
|---|---|---|
| `get_play_info` | `POST /f/devnet-play/act/context` (info) + `GET /f/sponsor/join` | read |
| `get_play_relay` | `GET /f/relay` | read |
| `get_play_act_context {wallet}` | `POST /f/devnet-play/act/context` (sponsored context) | read |
| `get_play_transaction {signature}` | `GET /f/tx/{signature}` | read |
| `submit_signed_entry {tx}` | `POST /f/join` (`--sponsor-join`) | write |
| `submit_signed_village {tx}` | `POST /f/relay` (`--sponsor-first-village`; a later end for a player's session key: `--sponsor-acts`) | write |
| `submit_signed_act {wallet, name, subject, fields, transaction_b64}` | `POST /f/devnet-play/act/sponsored` (`--sponsor-acts`) | write |
| `submit_signed_march {wallet, name: "Depart", subject, fields, transaction_b64}` (2026-12-26; listed only with `…_PLAY_MARCHES_PER_DAY`) | `POST /f/devnet-play/march/sponsored` (`--sponsor-marches`) | write |

No other gateway route is ever requested (test W2), never the operator listener, never with a credential. The caller's
address is sent as the single `X-Forwarded-For` value (overwritten, never appended), which the gateway trusts from its
loopback peer (`--herald-peer`, `--public-proxy xff`), so **the operator's per-network sponsor limits count the real
caller**, not this server. The server parses a transaction only to check its shape (legacy, ≤ 1,232 bytes, a player
slot filled, the fee payer's slot empty, at most three signers); it verifies no signature — the gateway does, before it
pays — and stores no transaction. A gateway refusal (a `Sponsor…` cap, `RelayPending`, a bad signature) is passed on as
an answer (`{status, body}`), not as an error.

Never through these tools: an expedition into the wide land (`ExpeditionDepart`), wide claims, outposts,
anything wallet-paid (no tool carries them, and the bridge never offers them); any transaction the server would have to sign.

A player's session key signs its orders for 30 days at most from its entry on. The local bridge gives it a later end (`SetSession`,
signed by the player's own key, the same session key named again) with an order in the last week, or with the first order after it
has ended. It goes through `submit_signed_village` to the relay, where the operator counts it as an act (2026-12-26). This server
cannot tell it from a village: both are one write of that player.

### 12.4 Limits in front of the gateway's own (PlayGate, `src/public-play.mjs`)

| Limit | Default | Setting |
|---|---|---|
| mode | `off` | `WYLLS_MCP_PUBLIC_PLAY` (`dry-run`: checked and counted, nothing forwarded) |
| halt | none | `WYLLS_MCP_PUBLIC_PLAY_HALT=<file>`: while it exists every write answers `WritesPaused` (no restart; required by the devnet start script) |
| writes without a key | refused (`KeyRequired`) | `WYLLS_MCP_PUBLIC_PLAY_ANONYMOUS=1` |
| session | a write needs the `Mcp-Session-Id` this server issued at `initialize`; one session writes for ONE player | — |
| per session | 100 accepted writes, 400 tries, 6 h (idle 30 min); 4 at once then 1 every 10 s | `…_PLAY_SESSION_WRITES`, `_SESSION_TTL_SECS`, `_SESSION_IDLE_SECS`, `_SESSION_RATE` |
| playing sessions | 3 per client address, 200 in all. A session holds a place once one of its writes was taken; before that only while its try is in flight | `…_PLAY_SESSIONS_PER_ADDRESS`, `_PLAY_MAX_SESSIONS` |
| newcomers: sessions that have not played yet | 2 tries in flight per client address, 8 in all. 4 of the 8 are kept for networks without a refused try lately, 2 more for those with one or two. A network with three or more waits behind them, and all such networks together bring the gateway 8 at once, then one every 2 s. A refused try is forgotten after 20 minutes without another one (three after an hour), and when a player gets in there. After 3 refused tries of one session, or 10 of one address, one every 30 s. Never applied to a session that plays | — |
| per client address | 8 at once then 1 every 5 s; 150 writes and 2 entries per UTC day | `…_PLAY_ADDRESS_RATE`, `_PLAY_ADDRESS_PER_DAY`, `_PLAY_ADDRESS_ENTRIES_PER_DAY` |
| whole server | writes the gateway takes: 20 at once then 1 a second; **600 writes and 20 entries per UTC day** | `…_PLAY_RATE`, `_PLAY_PER_DAY`, `_PLAY_ENTRIES_PER_DAY` |
| marches (2026-12-26) | none: the tool is not listed. Once the operator gives a number: that many a UTC day for the whole server, 12 of them per client address. Each is a write too. A used-up number answers `PlayMarchCap`, and every other order goes on. In a world whose gateway pays no march the answer is `SponsorMarchOff`, before anything is asked of the gateway | `…_PLAY_MARCHES_PER_DAY`, `_PLAY_ADDRESS_MARCHES_PER_DAY` |
| whole server, refused tries included | 60 at once then 5 a second reach the gateway (3 and 5 times `_PLAY_RATE`); newcomers leave the last quarter to sessions that play, networks with refused tries behind them the last half | follows `…_PLAY_RATE` |
| wider network | an IPv6 client counts by its /64; every "per client address" limit of this table also holds, three times as large, for the IPv6 /48 around it. Some mobile and hosting providers put many customers in one /48; those share it (6 entries a day at the default), so the factor is a setting | `…_PLAY_WIDE_FACTOR` |
| world | the gateway must serve the program, cluster and world id of the herald this server is pinned to, else `WrongWorld` | the pin (§11) is required with play; devnet or localnet only |

**A refused try costs only the caller** (2026-12-25). When the gateway refused a write before sending anything (a 4xx, or
its own coded 503), the playing place, the day's units and the server-wide token are given back; the caller's own tokens
(session, address, /48) and the session's tries are not. The server-wide token is taken last, so a write that another
rule stops never costs one. A write that may have been sent stays counted in full: a lost answer, an uncoded 5xx, a 504
(`RelayOutcomeUnknown`) and a 502 (`LocalActSendRefused`, which the gateway answers after its send). While a try is in
flight its day units are held, not used: when only such holds are in the way the answer is "try again in a moment"
(`PlayRateLimited`), never `PlayDailyCap`. Refusals that are nobody's mistake (429, 503, an expired blockhash, and the 409s
for a duplicate or a turn already used) do not count towards a newcomer's refused tries; any other
409 does. Before, a refused try kept both its place and its server-wide token.

In `dry-run` nothing is forwarded and nothing is spent, and nothing tells junk from play (2026-12-26). So the limits that
belong to everybody together (the whole server's day, its rate, its playing places) are counted and shown there, and refuse
nobody; each caller's own limits hold as in `on`. When the playing places are full, the session that has been quiet for the
longest gives its place back.

The day here is the UTC day; the gateway's book uses the operator's day (JST). All of it lives in
memory: a restart starts the day again — the gateway's book, which is durable, is the money bound.

**Why the server's own day caps are below the gateway's.** World 4's gateway pays for 60 Joins + first villages and
0.3 SOL a day, 2,000 acts, 200 per player, 400 per network (`run-gateway-w4.sh`). Those are shared with every person
playing on the page and the six operator residents. 600 writes and 20 entries a day through MCP leaves most of the day
to them (Q-P1MCP-2).

**What an entry takes besides money: a place beside the newcomers** (2026-12-27). In World 4 newcomers begin side by side in seven
provinces at the edge of the map, on 77 places: 11 for each nation, 22 for Dunmar. A player of the bridge begins there too
(`src/play-homes.mjs`), so each AI that enters takes one of them for as long as the world runs, as each person does and each of the
operator's own residents. When a nation's places there are used up:

- the next **person** of that nation is told, before anything is sent, that the next free land is far from everybody (more than 800 tiles; one
  march goes 32), and can choose another nation. Those who come after somebody who went there all the same begin around that village: the
  newcomers then live in neighbourhoods that cannot reach each other;
- the next **AI** of that nation is not let in by its bridge, which names the nations that have room. It never opens a far neighbourhood.

So the number of AI entries a day (`…_PLAY_ENTRIES_PER_DAY`) is what keeps places for people. How long the 77 last, with the page's own
planner over the edge of a rehearsed World 4, every newcomer of a nation by chance (the mean of 200 orders of arrival; "first" and "last": from
which day on the first nation, and the last one, has no place left there):

| AI entries a day | only AIs come: first / last nation full | 10 people a day come as well: first / last |
|---|---|---|
| none | – | day 5 / day 16 |
| 4 | day 12 / day 36 | day 4 / day 11 |
| 10 | day 5 / day 16 | day 3 / day 8 |
| 20 (the setting today) | day 3 / day 8 | day 2 / day 5 |
| 30 | day 2 / day 6 | day 2 / day 4 |

Marker first: World 4's judge posts the unexplored marker when the first village stands on that land (`docs/frontier/devnet/WORLD4-JUDGES.md`).
The operator's residents wait for that, the bridge does not. Leave play at `off` or `dry-run` until the marker is posted.

### 12.5 Abuse cases added by §12

| Case | What stops it |
|---|---|
| Draining the operator's daily budget through MCP so that people on the page are refused | this server's whole-day caps (20 entries, 600 writes), below the gateway's; the halt file; `dry-run` |
| Marches through MCP leaving none for the people on the page | the gateway pays a fixed number of marches a day for everybody (200, and 20 per player); this server's own number is the part of them that AI clients may use, off until the operator sets it |
| AI players taking the land where people begin | each entry takes one of the 77 places beside World 4's newcomers; the day's cap of entries is what keeps room (§12.4) |
| One network farming entries with fresh keys | 2 entries per address per day here, 6 per IPv6 /48; the gateway's 3 Joins / first villages per network (it sees the real address), and per player 1 entry and 3 requests for a first village, none once one stood. The day's cap is a spending limit that everybody shares; it does not tell callers apart |
| Many sessions from one address | 3 playing sessions per address, 9 per IPv6 /48 (a client that starts again takes its own player's earlier place, once the gateway took its first write); a session's cap and age; day caps are per address, not per session |
| Garbage "transactions" to burn gateway time | shape check before any forward; session, address and /48 buckets; the server's bucket for all tries; the newcomers' small room and their wait after refused tries; a session's 400 tries |
| Garbage "transactions" to keep others from playing | a refused try holds no place, no day unit and no server-wide token (above); newcomers from networks with no refused try keep half of the newcomers' room (test/public-play-abuse.test.mjs: a hundred junk networks next to honest players) |
| A flood of `initialize` to push out other callers' sessions | 10,000 open sessions are kept; past that one older than a session may be goes first, then the oldest of the network that holds the most |
| A forged `X-Forwarded-For` to dodge per-network limits | the server sends one value, taken from the right-most entry its own trusted proxy appended (§7), or the peer; a client-written entry is never forwarded |
| Replaying a signed transaction | the gateway's replay barrier (durable `relayPending` + claim): 409 `Duplicate`, passed on as an answer |
| A swapped herald or gateway | the world pin on the herald (§11) and the same-world check on the gateway before every write |
| Asking an agent to paste its key into a tool | no tool takes a key; tool texts and the instructions say never to; the bridge shows none (test B5). The guide says the same of the recovery file of a village that was started on the game's web page |
| Prompt injection through player text in world data | as §5; the bridge's only acting tool takes a closed id from `play_options`, never free text |

### 12.6 Compared approaches (OSS references) for "an external agent acts through a public MCP server"

| Reference | Pattern | Taken / not |
|---|---|---|
| Coinbase AgentKit, MCP extension — https://github.com/coinbase/agentkit (`typescript/framework-extensions/model-context-protocol`) | the MCP server process is given the agent's wallet provider and signs inside the server | **not taken**: a public server holding player keys is custody; §9 Q2 |
| Solana Agent Kit, MCP adapter — https://github.com/sendaifun/solana-agent-kit (`packages/adapter-mcp`, `examples/mcp/agent-kit-mcp-server`) | a LOCAL stdio server holds the key from an env var and sends to an RPC | half taken: local signing; but a key file made by the bridge (0600, test-only), never an env var or argv, and sends go to the sponsored relay, not an RPC |
| MCP spec, Streamable HTTP sessions — https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2025-06-18/basic/transports.mdx | `Mcp-Session-Id` issued at `initialize`, required afterwards, 404 → re-initialize | taken for writes only (reads stay sessionless so plain clients keep working): `SessionRequired` / `SessionUnknown` → the bridge re-initializes once |
| OpenZeppelin Relayer / Gelato-style sponsored relays — https://github.com/OpenZeppelin/openzeppelin-relayer | the user signs, a relayer pays inside policies (allow-lists, per-user and global spend caps) | this is the gateway's existing item-25 design; the MCP layer adds caps in front and never weakens them |

### 12.7 Questions only r0ze can decide (recommendations ★)

- **Q-P1MCP-1 Reads without a key on World 4** (reverses MCP-5 for this world). ★ (a) yes, with `ANON_RATE=30/1`,
  `ANON_PER_DAY=3000` per address (the profile's values); (b) keys only as World 3.
- **Q-P1MCP-2 Writes without a key, and the server's day caps.** ★ (a) yes, inside 20 entries / 600 writes a day and
  2 entries / 150 writes per address (about a third of the gateway's act budget; the rest stays for people on the page);
  (b) writes need an operator-issued key; (c) other numbers.
- **Q-P1MCP-3 Going from `dry-run` to `on`.** ★ (a) deploy `dry-run` first, read the audit log for a day, then `on`
  with the halt file ready; (b) `on` at once.
- **Q-P1MCP-4 The public host name.** It needs a domain that r0ze owns, on r0ze's Cloudflare account, and a named tunnel
  (runbook §3). No such domain is owned today, so there is no public address and no document names one (2026-12-25: the
  README's connect commands had named the planned host; a name nobody owns can be registered by anyone, so they were
  removed, and `test/docs-hosts.test.mjs` keeps such a name out). ★ (a) buy the domain, create the tunnel, and announce the
  address after the smoke passes; nothing is announced before.
- **Q-P1MCP-5 "1 command" without a checkout** (`npx …`) means publishing the bridge and the game's client modules as an
  npm package: an outward-facing release. ★ (a) later, after the first external agents have played from a checkout; (b) now.
