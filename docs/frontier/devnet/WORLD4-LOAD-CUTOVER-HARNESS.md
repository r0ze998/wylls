# World 4 load / soak test and VPS cut-over dry run — harness runbook

2026-12-23 (p2-w4-load-cutover-harness-1223). **Loopback only, key-free.** Nothing here contacts devnet or mainnet,
reads a real secret, rents a host or changes a running service. Code wins over this text.

Three tools under [`scripts/devnet/load/`](../../../scripts/devnet/load/) answer one question before a VPS is bought
or World 4 is opened wider: *do the limits, the RPC fallback and the cut-over steps hold when many clients arrive at
once?*

| Tool | Answers | Verdict |
|---|---|---|
| `soak-harness.mjs` | Do the operator's sponsor caps and the per-address rate limits hold under 12–24 agents at the same instant? Do refusals tell a client when to come back? Does anything leak? | PASS / FAIL |
| `rpc-failover-drill.mjs` | When the primary RPC answers 429, hangs, answers 502 or garbage: do reads move to the fallback, and do sends stay on the primary? Is another cluster refused? | PASS / FAIL |
| `vps-cutover-dryrun.mjs` | Are the VPS templates, filled for World 4, consistent — and do backup, link switch, rollback, start order and the post-cut-over checks work? | GO / NO-GO |

Tests: `scripts/devnet/test/w4-load-cutover-harness.test.mjs` (18 tests, about 10 s). **CI runs them only once somebody has
reviewed them.** The job `devnet-dry-run` leaves out every file that `scripts/ci/node-key-tests.txt` lists, and this one is
listed as long as it has no entry in `scripts/ci/node-key-reviewed.txt`: it loads the gateway's code in a way that the key
scan cannot follow. The key-using job that is started by hand runs two tests of this folder (World 4's backup and its
move, with the real encryption), not this one. So run them yourself, from the top of the repository, with Node 20:
`node --import ./scripts/ci/no-keys-guard.mjs --test scripts/devnet/test/w4-load-cutover-harness.test.mjs`

## 1. What is real and what is a mock

The caps are **not** re-implemented. `gateway-code.mjs` loads the gateway's own source:

| Real code that runs | From |
|---|---|
| `JoinSponsorBook` (daily count, daily SOL, per wallet, per network, per guest key; one first village per wallet; fee-paid acts) | `permutation-gateway/src/frontier/join-sponsor.mjs` |
| `RateLimiter`, `addressBucket` (IPv6 by /64), `clientIp` | `permutation-gateway/src/guards.mjs` |
| `readFallbackFetch`, `readFallbackRpc`, `fallbackLogger`, `redactRpcUrl`, `rpcFallbackProblems`, `PRIMARY_ONLY_READS` | `permutation-gateway/src/frontier/rpc-fallback.mjs` |
| the per-route limits (`/f/join` 10 then 0.2/s, …) | read from `app.mjs` and `routes/devnet-play.mjs` |
| `unit-lint.mjs`, `status-view.mjs` | `scripts/devnet/production/` |

`join-sponsor.mjs` and `guards.mjs` reach `@solana/web3.js` through their imports, and the key-free CI job has no
`node_modules`. They need it for two names only (a constant and the 10-line `RouteError` class), so the loader swaps
exactly those import lines and runs every other byte unchanged. If an import line changes, the loader throws and the
first test fails. Every report lists the sha256 of the source files that ran.

Mocks, on 127.0.0.1 (ephemeral ports, or 41860–41869 with `--fixed-ports`; any other port is refused in code):

- **RPC nodes** with a fault switch and a shared "chain" (who is a Citizen, who has a village, what was sent).
- **Gateway**: the public listener's request path of `app.mjs` around the real code above.
- **Herald**: `/h/season`, `/h/status`, and the `/gw/*` proxy that names the client in `X-Forwarded-For`.

Not exercised, and said so in every report: there is **no transaction, signature or key**. A "transaction" is a JSON
note, so the wallet-signature check, the replay barrier (409 `Duplicate`), the guest-key proof, the drain guard and
the per-citizen game-day quota do not run. The Rust herald's read limit (#811), the Rust keeper, a real provider and
systemd are not exercised either. Latency figures are loopback figures: they show the cap code queues nothing, not
what devnet will answer.

## 2. Soak harness

```
node scripts/devnet/load/soak-harness.mjs [--agents 18] [--seed 4] [--soak-ms 1500] [--out DIR] [--json] [--fixed-ports]
```

Exit 0 = PASS, 1 = FAIL, 2 = bad arguments. `--out` writes `soak-summary.json` and `soak-summary.md`.

Agents (12–24): 4 people behind one IPv4 address, 4 AI agents inside one IPv6 /64, 2 wallets on one device (same
guest key), 1 agent whose Join always fails simulation, the rest alone on their own address. The limits are
**simulation sizes** chosen so each cap is reached; only the per-wallet (1), per-network (3) and per-guest (1) Join
limits are the gateway's defaults.

The harness owns the clock and keeps it frozen in every phase but `soak`, so the counts are exact:

| Phase | What happens | What must be true |
|---|---|---|
| reads | every agent bursts 25 reads at a limit of 20 | each network gets exactly 20; the rest are 429 with `Retry-After`; a forged `X-Forwarded-For` buys no new bucket; after the stated wait the read is answered |
| joins | everyone sends its Join twice at once | one per wallet; 3 of the 4 behind one address; 3 of the 4 in one /64; 1 of the 2 on one device |
| villages | every joined agent sends its first village twice | one village per wallet: the second request is `SponsorVillageUsed` (this mock has no draw, so nobody is left without a village and asks again, `SPONSORED-JOIN-RUNBOOK.md` §2a) |
| newcomers | N more wallets compete for the last 6 units | exactly 6 admitted, the rest `SponsorDailyCount` with `retryAt` |
| acts | every joined agent sends 8 fee-paid acts at once | per wallet 6, per network 15, the daily act count; a send whose answer never came is 502 and **stays counted** |
| restart | the gateway restarts on its state file | the book is read back, repeat requests are still refused, nothing is in flight |
| rollover | one second before `retryAt`, then at `retryAt` | still refused, then admitted: `retryAt` is true |
| day2 | N new wallets join and place a village | the daily **SOL** cap stops the villages before the count does; who got a village on day 1 gets no second one |
| soak | everyone reads, acts and joins at random on a running clock; a 429 storm hits the primary RPC in the middle | no unexpected status; reads fall over to the fallback |
| audit | three independent tallies are compared per operator day | what clients got = what the primary RPC was sent = what the book says; no cap exceeded; no fallback ever got a send; zero leaks |

**Leaks.** Five secrets are planted (a provider key in each RPC URL's path, an operator token, a master seed, a keeper
token). Every answer, every header, every log line and the gateway state file are scanned for them, and the logs and
the state file also for every client address (the book stores a per-day hash tag only).

**The audit can fail.** `runSoak({sabotage})` (tests only) lifts the per-network cap or logs an RPC URL; both runs are
FAIL on the matching checks.

Measured on the development Mac (loopback; the last three columns are mock latency, see §1):

| Agents | Requests | Checks | p50 ms | p95 ms | max ms |
|---:|---:|---|---:|---:|---:|
| 12 | 1,421 | 53 of 53 | 1.1 | 65 | 79 |
| 18 | 2,402 | 53 of 53 | 1.5 | 83 | 102 |
| 24 | 3,281 | 53 of 53 | 2.2 | 101 | 115 |

(`--soak-ms 300`. The request count varies a little between runs: the soak phase runs on a real clock. The p95 is
the read burst: several hundred requests in one instant on 64 pooled connections.)

## 3. RPC failover drill

```
node scripts/devnet/load/rpc-failover-drill.mjs [--timeout-ms 120] [--out DIR] [--json]
```

Five faults of the primary (429 storm with `Retry-After: 10`, timeout, HTTP 502, a 200 that is not JSON, a reset
connection), each through both code paths (the web3.js `fetch` and the devnet-play `rpc(method, params)`):

- a read that may fall back is answered by the secondary at once — about 1 ms on loopback, never after the primary's
  `Retry-After`; a timeout costs the read timeout (20 s in production, `RPC_FALLBACK_TIMEOUT_MS`; 120 ms in the drill).
  Only the node that hangs is given that short time: a slow machine does not look like a fault of the others;
- the ten reads that settle a send (`PRIMARY_ONLY_READS`), `simulateTransaction` and `sendTransaction` **never** reach
  a fallback: they fail on the primary, and each send reaches it exactly once;
- a batch holding a send goes to the primary only; a batch of reads falls over;
- a JSON-RPC error is an answer and is not retried elsewhere; two dead URLs → the third; all dead → an error naming a
  position (`rpc #3`), never a URL;
- the primary is asked first again as soon as it is back;
- 60+ switches produce one log line a minute, with no URL path in it.

**Genesis.** `genesisGate(urls)` asks every URL directly for its genesis hash and refuses the whole set unless each
answers devnet's (`EtWTRABZ…`). mainnet-beta and testnet are named; a URL that cannot be read is refused, not
assumed. A URL is named by position only.

### Finding F-1 (gap): the gateway's fallback has no genesis check

The gateway refuses mainnet / testnet by **host name** (`devnetPlayConfigProblems`, `HARD_REFUSED_HOSTS`). It never
asks a URL for its genesis hash. The drill shows the result: with the primary failing, `readFallbackRpc` answers a
read from a fallback that serves mainnet-beta's genesis. A provider URL without "mainnet" in its host would pass the
name rule. Only reads can go there (a send never reaches a fallback), so no money moves; a page could be shown another
cluster's accounts. `health.mjs`, `preflight-checks.mjs` and `readonly-guard.mjs` do check the hash.

Until the gateway does: run the genesis gate on every URL of `rpc.env` before a start (the dry run does, against its
mocks).

Draft PR #900 (p1-vps-migration-blockers-1223, not merged on 2026-12-23) adds that check to the gateway: a cluster
guard in `rpc-fallback.mjs`, on for `--cluster devnet`. The drill builds its reader the way the gateway does, so
**F-1 reports itself closed** once that code is on the branch (checked against #900's files in a temporary tree: drill
PASS, F-1 `gap: false`). The Rust herald and keeper still have no such check (#900's G-15).

## 4. VPS cut-over dry run

```
node scripts/devnet/load/vps-cutover-dryrun.mjs [--overlay world4] [--inject NAME] [--out DIR] [--json] [--keep]
```

Exit 0 = GO, 1 = NO-GO, 2 = bad arguments. It builds a temporary staging tree (`/etc/wylls`, `/etc/systemd/system`,
`/var/lib/wylls`, `/opt/wylls/releases`), fills the templates of `scripts/devnet/production/` for World 4 from
`scripts/devnet/devnet-world4-profile.json`, and removes the tree afterwards (`--keep` leaves it and prints the path).

**GO is not permission to cut over.** It says the templates and the rehearsed steps are consistent. Buying a VPS and
moving the world stay r0ze's decisions.

| Stage | Checks | Runbook |
|---|---|---|
| config | no `CHANGE-ME` left; World 4's program and season, never world 3's; ports distinct and outside 41900–41999; `keeper.toml`, `mcp-public.env` and `world.env` agree; RPC URLs https, no credentials, no refused host; every `${VAR}` of a unit is defined by its `EnvironmentFile=`; every credential present and 0400; unit lint; the runbook's start order against every `After=` | §5, §6, §13 |
| parity | the gateway unit against the flags the **live** World 4 gateway runs with; the gateway's own option check accepts them | — |
| release | `SHA256SUMS` pin check; atomic `current` switch; one changed byte is refused | §4, §12 |
| state | journal backup with a digest; the sponsor book's caps move with `relay-state.json`; upgrade then rollback restores the journal byte for byte | §10, §11, §12 |
| plan | the §11 order as a step model: never two keepers or two gateways on one seed; the tunnel last | §11 |
| health | `/h/season` names World 4; keeper API 401 without a token; the gateway through `/gw`; the genesis gate; a read survives a primary 429 storm; the status view says OK | §6, §9, §13 |

`--inject NAME` breaks one thing on purpose. All 20 injections end NO-GO on their own check (tested): a placeholder
left, world 3's program, port 41920, a keeper port mismatch, a mainnet RPC host, an undefined unit variable, a misspelt name
of an RPC address, a missing credential, a 0644 credential, an emptied sponsor line, `User=root`, a wrong start order, a corrupted release, a lost journal backup, two
keepers, a mainnet or testnet genesis, a herald on the wrong world, a keeper that is down, a failed unit.

### Result today: GO with the templates as shipped

Since p2-vps-gateway-sponsor-parity-1223 the default run (no `--overlay`) is **GO** (28 pass, 3 info).

The live World 4 gateway on the Mac runs with operator-paid Joins, first villages and act fees (60 a day, 0.3 SOL,
per wallet 1, per network 3, per guest 1; acts 2,000 / 200 / 400) and with the research acts. The templates now carry
the same flags:

```
# wylls-gateway.service, the end of ExecStart=
 … $GATEWAY_SPONSOR_ARGS $GATEWAY_EXTRA_ARGS
# env/world4/gateway.env.example (each on ONE line)
GATEWAY_EXTRA_ARGS=--devnet-play-research
GATEWAY_SPONSOR_ARGS=--sponsor-join --sponsor-first-village --sponsor-acts --sponsor-join-daily-count 60 --sponsor-join-daily-sol 0.3
  --sponsor-join-per-wallet 1 --sponsor-join-per-ip 3 --sponsor-join-per-guest 1 --sponsor-acts-daily-count 2000
  --sponsor-acts-per-wallet 200 --sponsor-acts-per-ip 400
# env/gateway.env.example (the generic set, world 3): sponsorship off
GATEWAY_SPONSOR_ARGS=
```

The switches and the caps are one variable, not eight, because the gateway refuses a cap without its switch
(`sponsorJoinConfigProblems`: "--sponsor-join-* options need --sponsor-join"). One unit serves both worlds
(`vps-release.mjs install --world 3|4`), so eight `${SPONSOR_…}` words in `ExecStart=` would stop a world-3 gateway
or turn sponsorship on there. With one unbraced variable, an empty line is "off" and adds no word.

Before that change the default verdict was **NO-GO**, on two checks only:

```
parity.gateway-switches-of-live-world4   --sponsor-join, --sponsor-first-village, --sponsor-acts
parity.sponsor-caps-of-live-world4       the eight --sponsor-*-count / -sol / -per-* values
```

Started from such a template, the VPS gateway would stop paying for newcomers, with no error anywhere. The two checks
stay: `--inject sponsor-flags-off` empties `GATEWAY_SPONSOR_ARGS` in the staging copy and the verdict is NO-GO on
exactly these two.

`--overlay world4` adds flags **to the staging copy only**, and only when the shipped templates lack a live switch or
cap (`overlayNeeded`). On today's templates it adds nothing: the staged unit and `gateway.env` are byte for byte the
shipped ones, no flag appears twice, and the result is the same GO (the first check's detail says "overlay world4
adds nothing"). On a tree whose templates lack the flags it appends, as before:

```
# wylls-gateway.service, appended to ExecStart=
 --devnet-play-research --sponsor-join --sponsor-first-village --sponsor-acts
 --sponsor-join-daily-count ${SPONSOR_JOIN_DAILY_COUNT} --sponsor-join-daily-sol ${SPONSOR_JOIN_DAILY_SOL}
 --sponsor-join-per-wallet ${SPONSOR_JOIN_PER_WALLET} --sponsor-join-per-ip ${SPONSOR_JOIN_PER_IP} --sponsor-join-per-guest ${SPONSOR_JOIN_PER_GUEST}
 --sponsor-acts-daily-count ${SPONSOR_ACTS_DAILY_COUNT} --sponsor-acts-per-wallet ${SPONSOR_ACTS_PER_WALLET} --sponsor-acts-per-ip ${SPONSOR_ACTS_PER_IP}
# gateway.env
SPONSOR_JOIN_DAILY_COUNT=60       SPONSOR_JOIN_DAILY_SOL=0.3
SPONSOR_JOIN_PER_WALLET=1         SPONSOR_JOIN_PER_IP=3         SPONSOR_JOIN_PER_GUEST=1
SPONSOR_ACTS_DAILY_COUNT=2000     SPONSOR_ACTS_PER_WALLET=200   SPONSOR_ACTS_PER_IP=400
```

With these values the daily SOL cap (300,000,000 lamports) pays for 30 full onboardings at the worst case
(9,773,600 each) and the count cap (60) for 30: the two caps meet at the same point. Fee-paid acts draw on the same
SOL.

Two more things the dry run reports:

- **The caps reset if the state file is not copied.** A gateway started on an empty `relay-state.json` gives a wallet
  that already had its free Join a second one that day. The move takes the state along with the seed
  (`state-backup.mjs`, runbook §11); the dry run proves why.
- **F-2: no unit runs World 4's judges.** `wylls-world-goals.service` is world 3's judge. No world-4 judges process
  runs on the Mac today either, so nothing is lost by the move; whether the VPS should run one is Q-W4LC-3. (Draft
  #900 ships the unit; F-2 then disappears from the report.)

## 5. Other findings

**F-3: a reservation counts against the caps while it is held.** The book reserves a unit before the simulation and
gives it back if the simulation refuses. In between, the unit is taken. In the unit test, 30 reservations made in one
instant take the day's 30 units; 5 of them fail and are given back, but the 170 requests that arrived meanwhile were
already told `SponsorDailyCount` with `retryAt` = the operator's midnight — although 5 units are free again. No cap is
ever exceeded (the safe direction for money) and nothing is lost: sent again, a wallet with room is admitted. But a
client that believes `retryAt` waits a day for a slot that is free a second later. A page can ask
`GET /f/sponsor/join` (`available`) before giving up (Q-W4LC-5).

**Retry-After.** Every rate-limiter 429 carries a `Retry-After` header. A sponsor-cap 429 carries `retryAt` (unix
seconds) in the body and **no** header. A generic HTTP client, as an external AI agent is likely to use, honours the
header only (Q-W4LC-6).

## 6. Doc ↔ code discrepancies

| # | Doc | Code / running system |
|---|---|---|
| D-p2-w4-load-cutover-harness-1223-1 | `production/env/gateway.env.example` ("Sponsored joins / acts stay OFF") and PRODUCTION-VPS-RUNBOOK §8.1 ("sponsor caps (off)") | the live World 4 gateway runs `--sponsor-join --sponsor-first-village --sponsor-acts` with eight caps, and `--devnet-play-research`; `wylls-gateway.service` has none of them. **Closed for World 4 by p2-vps-gateway-sponsor-parity-1223** (`$GATEWAY_SPONSOR_ARGS`; the generic template stays off, and runbook §8.1 now says which world has which) |
| D-p2-w4-load-cutover-harness-1223-2 | SPONSORED-JOIN-RUNBOOK §2 lists `SponsorWalletLimit`, `SponsorIpLimit` and `SponsorGuestLimit` without `{retryAt}` | `join-sponsor.mjs` sends `retryAt` with all three for a Join (only the first village's "already used" answers have none) |
| D-p2-w4-load-cutover-harness-1223-3 | `production/env/world.env.example`: "the live Mac uses these; keep them" (411xx) | `devnet-world4-profile.json` gives World 4 its own 412xx set; `keeper.toml.example` (`api = "127.0.0.1:41150"`) and `mcp-public.env.example` (herald 41140) hard-code world 3's ports and do not follow `world.env` |
| D-p2-w4-load-cutover-harness-1223-4 | `production/rpc/rpc-endpoints.example.json` lists a `world4-judges` service with a failover configuration | no unit template runs `devnet-world4-judges.mjs` (F-2) |
| D-p2-w4-load-cutover-harness-1223-5 | this task's brief: "strict refusal of mainnet/testnet genesis" | the gateway refuses by host name only and never reads a genesis hash (F-1); the harness adds `genesisGate` |

## 7. Open questions for r0ze

Three of these are the same decisions draft #900 already asks (inbox `2026-12-23-1745-p1-vps-migration-blockers-1223`);
one answer settles both.

| # | Question | Recommended |
|---|---|---|
| Q-W4LC-1 (= Q-P1VPS-1) | Should the VPS gateway carry World 4's live sponsor flags? | **answered (a)** (r0ze's devnet approval, brief p2-vps-gateway-sponsor-parity-1223): `env/world4/gateway.env.example` ships the live caps |
| Q-W4LC-2 | A genesis-hash check in the gateway for every RPC URL (F-1)? | answered in code by draft #900 if it merges; otherwise ★ (a) add it |
| Q-W4LC-3 (= Q-P1VPS-2) | Should the VPS run World 4's judges? | as #900: ★ (a) with the first cut-over |
| Q-W4LC-4 | Which ports on the VPS: World 4's 412xx (profile) or the template's 411xx? | ★ (a) 412xx, as the profile and #900's `env/world4/` |
| Q-W4LC-5 | Should the page retry once when a sponsor cap refuses but `GET /f/sponsor/join` says `available` (F-3)? | ★ (a) yes, one retry after about a second |
| Q-W4LC-6 | Should sponsor-cap 429s also send a `Retry-After` header? | ★ (a) yes, seconds until `retryAt` |

Q-W4LC-1 is answered: the dry run's default verdict is GO.

## 8. Before a real cut-over (not done by this harness)

1. All three tools pass on the commit to be deployed.
2. On the VPS: `systemd-analyze verify` and `systemd-analyze security` for every unit (runbook §6).
3. A real genesis check of the real `rpc.env` URLs — read-only devnet RPC, needs r0ze's OK.
4. r0ze's go for the cut-over itself (runbook §11).

## 9. References compared (read 2026-12-23)

| Tool | What it is | Why not used here |
|---|---|---|
| [grafana/k6](https://github.com/grafana/k6) (Go, AGPL-3.0) | scripted load tests with thresholds and p95 reports | a separate binary: the key-free CI job installs nothing, and the caps must be driven by the gateway's own JS |
| [mcollina/autocannon](https://github.com/mcollina/autocannon) (JS, MIT) | HTTP benchmarking from Node | measures throughput of one route; no notion of wallets, days or a ledger to audit; an npm dependency |
| [artilleryio/artillery](https://github.com/artilleryio/artillery) (TS, MPL-2.0) | scenario-based load tests in YAML | the same: a dependency tree, and exact cap counts need a clock the test owns |
| [tsenart/vegeta](https://github.com/tsenart/vegeta) (Go, MIT) | constant-rate HTTP attack tool | rate-driven, not state-driven |
| [Shopify/toxiproxy](https://github.com/Shopify/toxiproxy) (Go, MIT) | a TCP proxy that injects latency, resets and timeouts | the right idea for fault injection; here the mock RPC node carries the fault switch itself, so no proxy process is needed |
| [nodejs/undici](https://github.com/nodejs/undici) `MockAgent` (JS, MIT) | intercepts `fetch` in-process | no real sockets: the accept queue, keep-alive and resets would not be exercised |

Chosen: `node:http` servers and clients in one process, standard library only. It runs in the existing key-free job,
drives the real cap code, and lets the test own the clock, which is what makes the counts exact. What it gives up is
realistic throughput figures; a k6 run against a real staging host is the tool for that, once there is a host.
