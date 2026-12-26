# World 4 public launch: operator readiness checklist

2026-12-23 (p2-public-launch-docs-readme). **PREPARE ONLY.** Writing this file bought, moved and
announced nothing and changed no running service (what already runs is in the state paragraph below). **DEVNET ONLY**: no
mainnet or testnet endpoint, no real-money prize. Every step that spends devnet SOL, starts or restarts a live service,
opens a public address or announces one needs r0ze's OK first; those steps are marked **[r0ze]**.

This is one ordered list over the existing runbooks. It adds no new procedure: each step names the runbook section that
holds the commands and the reasons. Code wins over this text, and a runbook wins over this list.

Public addresses are placeholders here: `<WORLD_URL>` (World 4's page and data), `<MCP_URL>` (`https://<mcp
host>/public/mcp`). No address is announced. Which name serves what, and why World 4's name cannot change later:
[OWN-DOMAIN.md §1](../../ops/OWN-DOMAIN.md#1-the-names).

**State on 2026-12-25** (read from the public chain, public DNS, the process list of the operator's Mac and `main` at
`3fa0d2929`; nothing was started, stopped or sent for it). World 4 is **not open**, and no opening date is set.

- The program and the world record are on devnet, but the world has **no public address**: the temporary tunnel names used
  for smoke tests no longer resolve, and no other address exists.
- **Its turns stand still.** By the clock the world is past turn 770, while its 67 inner provinces were last brought up to
  date at turns 69–84. An address before the keeper has caught up would open a map that does not move. r0ze chose between
  the two ways in draft #1023 on 2026-12-26: World 4 is repaired, and no new world is started. The repair has not run yet;
  it spends devnet SOL, so it waits for r0ze's OK.
- Its services, the judges (§6) and the AI residents' supervisor (§7) run on the operator's Mac, not on a VPS.
- There are no approved terms, privacy text or contact address (§8).

## 0. What "ready" means

| Area | Ready when | Section |
|---|---|---|
| Code on `main` | the launch pull requests are merged, CI is green, each was verified independently | §1 |
| The world's turns | every open province is brought up to date to the current turn, and stays there while people play | §8 |
| VPS | a pinned release is installed, `preflight` passes, a rehearsal of activate and rollback has run | §2 |
| RPC | primary and fallback answer devnet's genesis; the fallback takes reads when the primary fails; sends stay on the primary | §3 |
| Operator-paid joins and acts | the switches and daily caps are r0ze's decided values, the pool is funded, the off switch is known | §4 |
| Public MCP | read-only passes its smoke test; play goes `dry-run` first, `on` only after its counters were read | §5 |
| Judges | the World 4 judges write an answer and the gateway serves it | §6 |
| AI residents | the supervisor's config passes `--check`, caps fit inside the operator's caps | §7 |
| Terms, privacy, contact | r0ze approved the texts and filled their blanks, a lawyer has read them, what they say about records is true (the server's settings are so, the old records of visitors are deleted), the page links them | §8 |
| Edge and address | one public path per host, rate limits at the edge, the address reported to r0ze before anyone hears it | §8 |
| Rollback | each layer's way back is written down and was rehearsed where it can be | §9 |

## 1. Gate: what must be on `main` first

State on 2026-12-26 (`main` at `b964b02bc`). Re-read with `gh pr view <n>` before using this table.

| What | Where | State |
|---|---|---|
| VPS release tool, World 4 unit and env set, gateway RPC breaker and cluster guard | #900 | merged |
| Public MCP for World 4: reads without a key, more read tools (nine today), operator-paid play, the one-command bridge | #902 | merged |
| AI resident archetypes, chronicle voice, "recent wars and expansions" digest | #903 | merged |
| Soak harness, RPC failover drill, cut-over dry run | #904 | merged |
| This checklist, the root README and the agent quick start for the public launch | #905 | merged |
| External AI starter bot (`examples/external-ai-starter-bot/`) | #906 | merged |
| Herald and keeper check each RPC URL's genesis hash; an empty `--rpc-fallback` means none | #907 | merged |
| VPS templates and `preflight` follow #907 (keeper cluster = devnet, an empty `WYLLS_RPC_FALLBACK`) | #908 | merged |
| First-five-minutes playtest harness | #909 | merged |
| World 4 page: no failed-request noise on a healthy page (the goals "not yet" answer is a 200) | #910 | merged |
| The VPS gateway keeps the live operator-paid switches and caps (`GATEWAY_SPONSOR_ARGS`) | #911 | merged |
| Live page music states and sound-effect fixes, first five minutes | #901 | merged |
| AI residents soak dry run; MCP starter bot end to end | #912, #913 | merged (the preflight below runs both) |
| One-command key-free preflight | #914 | merged |
| The herald's `/` and `/frontier/` lead to the game; chat and co-op answer quietly while they are off | #915 | merged |
| **Start without a wallet** on the World 4 page (the browser makes the key; the operator pays the join and the first village) | #916 | merged |
| No prize line on the demo's start screen; buildings visibly at work; AI residents' diplomatic memory | #917, #918, #919 | merged |
| Public MCP before strangers reach it: no address in the docs that nobody owns, limits that one caller cannot use up for the others, an audit log that one caller cannot flood, a guide for an AI that arrives cold, one smoke pass, one way to play | #985, #992, #993, #994, #1002, #1004, #1006 | merged |
| Fixes for the launch itself: keeper and herald, gateway, the page, the edge, watching and moving the world, backups, the public texts | `gh pr list --repo r0ze998/wylls --state open --limit 200 --search "head:claude/ created:>=2026-12-25"` lists them | drafts on 2026-12-26, **not on `main`** |
| A march without SOL of one's own: the gateway can pay it (`--sponsor-marches`, off in World 4), but the page on `main` cannot send one | #1025 | draft on 2026-12-26, **not on `main`** |
| A domain of our own: the names, the demo's move, a build for it | [OWN-DOMAIN.md](../../ops/OWN-DOMAIN.md) | the guide and the build are ready; **nothing is set or switched**. The named tunnel's steps come with the server work |

- [ ] Each pull request the launch depends on is merged with CI green and an independent verification (a browser
      play-through for anything that changes play or the page).
- [ ] Every open owner question of those pull requests is answered (Q-P1MCP-1..5, Q-P1AO-1..6; Q-P1VPS-1 / Q-W4LC-1 are answered, §4).
- [ ] The release commit `<C>` is chosen **after** the last of them merged.

Steps below that name #902, #903 or #904 were first written while those were drafts: they are on `main` now.

### One-command key-free preflight

`node scripts/devnet/load/v1-launch-preflight.mjs` runs the key-free checks of this list in one go (under a minute; no key,
no model call, no devnet request, no `node_modules`) and prints one GO / NO-GO table (`--json` for a machine): the
cut-over dry run (§2), the RPC failover drill (§3), the soak harness in its quick form, `unit-lint.mjs`, and the
repository's key-test scan, browser-mute and demo-guide reference checks, the AI residents soak (#912) and the MCP
starter bot run (#913; an older checkout without these two shows them as `INFO / not-present`).
Exit 0 = GO, 1 = NO-GO, 64 = bad arguments. It says nothing about the running world: it was GO on 2026-12-25 while
World 4's turns stood still.

- [ ] `node scripts/devnet/load/v1-launch-preflight.mjs` says GO on the release commit `<C>`.
- [ ] Once World 4 has an address: `node scripts/devnet/load/v1-launch-preflight.mjs --live-readonly <WORLD_URL>
      [--mcp-url <MCP_URL>]` also says GO. It only reads: `GET /gw/f/season` (must name World 4's program on devnet),
      `GET /gw/f/goals/state` (the judges' answer; "not yet" is a warning, NO-GO with `--strict`), `GET
      /frontier/frontier/`, and MCP `initialize` + `tools/list` (no tool is called). It refuses a URL on port
      41920–41989 (r0ze's local world / World 3) and stops at once if the origin serves World 3.

GO here is not permission to launch or to cut over (§10). It does not replace `vps-release.mjs preflight` on the VPS
(§2 step 5), which reads the real `/etc/wylls`.

## 2. VPS release and cut-over (`vps-release.mjs`)

Runbook: [PRODUCTION-VPS-RUNBOOK.md](PRODUCTION-VPS-RUNBOOK.md) §1–§6 (machine, users, firewall, binaries, keys,
install), §11 (first cut-over), §12 (upgrade and rollback). Tool: `scripts/devnet/production/vps-release.mjs`. World 4's
templates: `scripts/devnet/production/env/world4/` (its `README.md` lists what differs).

**Rehearse first, on any machine** (no VPS, no key, nothing started): every command takes `--root DIR` and `--dry-run`.

- [ ] `node scripts/devnet/production/unit-lint.mjs` passes (the unit templates, offline).
- [ ] `node --test scripts/devnet/test/vps-release.test.mjs scripts/devnet/test/production-ops.test.mjs` passes (the
      whole install → activate → rollback cycle in a temp directory, with stand-in binaries).
- [ ] The cut-over dry run says GO: `node scripts/devnet/load/vps-cutover-dryrun.mjs` (the templates carry the live
      gateway's operator-paid switches and caps, §4; GO is not permission to cut over).

**On the VPS** (Ubuntu Server 24.04, x86_64; runbook §1–§3 done by hand: users, directories, firewall):

1. - [ ] **Build** the Linux binaries from `<C>`: the `linux-release.yml` workflow started by hand, or
         `vps-release.mjs build --commit <C>` on the VPS. Check `SHA256SUMS` (runbook §4).
2. - [ ] **Stage**: `vps-release.mjs stage --commit <C> --artefact <dir> --node-tarball <file> --node-shasums <file>
         [--cloudflared <binary> --cloudflared-sha256 <hex>]` → `/opt/wylls/releases/<C>/`. Verify the GPG signature of
         Node's `SHASUMS256.txt` yourself.
3. - [ ] **Install**: `vps-release.mjs install --world 4` (the World 4 judge unit, `env/world4/` over `env/`; never over
         an existing env or credential file).
4. - [ ] Fill every `CHANGE-ME` under `/etc/wylls` (`world.env`'s ruleset hash, hosts, `rpc.env`). Credentials by path
         only, mode 0400, never in a repository, a log or a chat (runbook §5).
5. - [ ] **Preflight**: `vps-release.mjs preflight --world 4 --rpc-genesis` exits 0 (units lint, no placeholder left,
         `world.env` equals World 4's profile, RPC URL rules, devnet's genesis from every URL, credential modes, the
         release's sums, x86_64 ELF binaries). **Exit 1 = do not start anything.**
6. - [ ] `install -d -o wylls-mcp -g wylls -m 0700 /var/lib/wylls/mcp` and its `keys.json` (0600) before the first
         start of `wylls-mcp-public` (runbook §6).
7. - [ ] **Activate**: `vps-release.mjs activate --release <C>`; then start in order: herald → keeper → judges →
         gateway → mcp-public → ai-supervisor → tunnel → status timer → backup timer (it comes with #1019, before that there
         is none to start). **The tunnel after every server.**
8. - [ ] Checks before the tunnel (runbook §6): `curl -s http://127.0.0.1:41240/h/season` names World 4's program and
         world; the keeper's `/v1/status` answers 401 on 41250; `curl -s http://127.0.0.1:41233/f/goals/state` serves
         the judges' answer; the MCP smoke test against loopback (§5).

**First cut-over from the Mac [r0ze]** (runbook §11; the order matters):

- [ ] Before anything is stopped, write down which file each of World 4's programs writes its log to (runbook §11, step 2):
      the list in §8 needs it.
- [ ] **Never two keepers or two gateways on one seed.** On the Mac stop World 4's supervisors, then its gateway and keeper
      (saved PIDs only; World 3's stay). Then make both lists of runbook §11 again: World 3's are there, every line names a
      program, none names World 4's. Only then may the VPS keeper or gateway start.
- [ ] Back up the keeper journal on the Mac (`sqlite3 … .backup`), copy seeds, tokens and the journal over SSH.
- [ ] The gateway's state file, invite secret and `resident-turns/` move **together with its seed** (a gateway started
      on an empty state file gives a returning player a second free join that day).
- [ ] Start keeper → gateway on the VPS, then the named tunnel; check the page, `/h/season` and one join.
- [ ] Keep the Mac's files untouched until the VPS has run a week (the way back, §9). One exception: what the
      old programs wrote down about visitors goes before the privacy page comes out (§8). The way back does not need it: it
      takes the gateway's newer state from the VPS.

## 3. RPC primary + fallback: verify the failover

Runbook: [PRODUCTION-VPS-RUNBOOK.md §13](PRODUCTION-VPS-RUNBOOK.md#13-rpc-primary--fallback-item-3). Matrix per service:
`scripts/devnet/production/rpc/rpc-endpoints.example.json`. The provider of the primary is r0ze's choice (Q-OPS-2); its
URL is a secret and lives in `rpc.env` only.

- [ ] `rpc.env`: `WYLLS_RPC_PRIMARY` (dedicated devnet endpoint) and `WYLLS_RPC_FALLBACK` (a second one; an empty value
      means "no fallback" since #907 and #908, and `preflight` then warns once). Both https, no credentials in the URL's
      user part, never a mainnet or testnet host.
- [ ] `vps-release.mjs preflight --world 4 --rpc-genesis`: every configured URL answers devnet's genesis hash
      `EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG`.
- [ ] The gateway unit runs with `--cluster devnet --rpc … --rpc-fallback …` (the template does): a fallback serving
      another chain is refused for the life of the process.
- [ ] **Read the breaker**: `GET /f/operator/rpc` on the gateway's operator listener (loopback, port 41230, bearer =
      the operator token file) shows each URL's circuit, ok and fail counts and cluster check, by scheme and host only.
- [ ] **What must hold when the primary fails** (runbook §13; tests `permutation-gateway/test/frontier-rpc-health.test.mjs`,
      `frontier-ops-gaps.test.mjs`, `frontier-ops-gaps-2.test.mjs`): reads move to the fallback after a transport
      failure, 3 failed reads open a URL's circuit for 5 s (doubling to 60 s); `sendTransaction`,
      `simulateTransaction`, the reads that settle a send and `getBalance` **stay on the primary** (a send is never
      made twice); with the primary down, play answers "unavailable" and nothing is paid.
- [ ] Health reads the same pair: `health.mjs --host linux --profile scripts/devnet/devnet-world4-profile.json
      --rpc-url-env WYLLS_RPC_PRIMARY --rpc-fallback-public` (as `env/world4/status.env.example` sets it); the status
      view shows no `rpc` FAIL.
- [ ] Judges: `--rpc` twice (primary, fallback) and `--cluster devnet` (the unit does).
- [ ] The RPC failover drill (injected 429 storm, timeout, 502, non-JSON, reset) passes on the release commit:
      `node scripts/devnet/load/rpc-failover-drill.mjs` (also part of the one-command preflight, §1).
- The herald (`--cluster devnet`) and the keeper (`cluster = "devnet"` in `keeper.toml`) also ask every URL for its
  genesis hash before they use it (#907; G-15 of the runbook's §14).

## 4. Operator-paid joins, first villages and acts

Runbook: [SPONSORED-JOIN-RUNBOOK.md](SPONSORED-JOIN-RUNBOOK.md) (§2 limits, §2a first village, §3 the off switch, §5 and
§7.5 turning it on, §8 marches).

- [x] **The VPS gateway keeps them** (Q-P1VPS-1 / Q-W4LC-1, answered: r0ze's devnet approval).
      `wylls-gateway.service` appends `$GATEWAY_SPONSOR_ARGS`, and `env/world4/gateway.env.example` sets it to the
      values the live World 4 gateway on the Mac runs with:
      `--sponsor-join --sponsor-first-village --sponsor-acts --sponsor-join-daily-count 60 --sponsor-join-daily-sol 0.3
      --sponsor-join-per-wallet 1 --sponsor-join-per-ip 3 --sponsor-join-per-guest 1 --sponsor-acts-daily-count 2000
      --sponsor-acts-per-wallet 200 --sponsor-acts-per-ip 400` (one line). The generic `env/gateway.env.example`
      leaves it empty (off).
- [ ] `/etc/wylls/gateway.env` on the VPS has that `GATEWAY_SPONSOR_ARGS` line (`install` never overwrites an
      existing file: a `gateway.env` written before this change has no such line, and **the gateway then stops
      paying for newcomers with no error**). `node scripts/devnet/load/vps-cutover-dryrun.mjs` says GO.
- [ ] **[r0ze]** The relay pool is funded from World 4's own deployer (never World 3's keys); it pays nothing below
      `--min-pool-sol`.
- [ ] The gateway's info shows what is paid: `POST <WORLD_URL>/gw/f/devnet-play/act/context` with
      `{"schema":"frontier-devnet-play-act-info-v1"}` → `join.sponsored`, `first_village.sponsored`,
      `actions.sponsored` (RESIDENT-DEVNET-RUNBOOK §2).
- [ ] Marches stay off (`--sponsor-marches` is its own switch, off by default; the page does not call the route). **So a
      player who started without a wallet can harvest, build, train and muster, but cannot march, claim a tile, found a
      second village or pledge to research**: those need devnet SOL in the player's own wallet, and the page refuses them
      in words. Flag keeps and the unexplored marker need a march and science needs a pledge, so **such a player can work
      on none of World 4's three goals**. Decide whether that is enough for the opening **[r0ze]**.
- [ ] The off switch is known: restart the gateway without the switches (on the VPS: empty `GATEWAY_SPONSOR_ARGS`
      in `/etc/wylls/gateway.env`, then `systemctl restart wylls-gateway`); the public listener then answers
      `POST /f/join` with 403 `SponsorJoinOff` (§3). The state file keeps the day's counts.

## 5. Public MCP: read-only first, then play `dry-run`, then `on`

Runbooks: `workstreams/03-composability/mcp/DEVNET-RUNBOOK.md` (setup, keys, tunnel, start, daily operation) and
`workstreams/03-composability/mcp/PUBLIC-EXPOSURE.md` (policy, limits, abuse cases). What agents are told:
[QUICKSTART.md](../../wylls-mcp/QUICKSTART.md).

**Stage 1 — read-only (on `main`).** With the VPS template: six read tools, keys only, pinned to World 4. Two switches
widen it, both off in that template: `WYLLS_MCP_PUBLIC_WORLD_TOOLS=1` adds nine more read tools, and
`WYLLS_MCP_PUBLIC_ANONYMOUS=1` together with `WYLLS_MCP_DEVNET_OPEN_READS=1` lets callers without a key read
(`deploy/devnet/world4-mcp.env.example` sets all three).

- [ ] `/etc/wylls/mcp-public.env` from `env/world4/mcp-public.env.example`: herald `http://127.0.0.1:41240`,
      `WYLLS_MCP_PUBLIC_EXPECT_PROGRAM=Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes`, `_EXPECT_CLUSTER=devnet`,
      `_EXPECT_WORLD=4`, port **41246** (a template from before #1003 says 41146, World 3's), loopback host, an https
      `WYLLS_MCP_PUBLIC_ORIGIN`, `WYLLS_MCP_PUBLIC_TRUST_PROXY=1`, the audit log with 14 days' retention.
- [ ] `workstreams/03-composability/mcp/deploy/devnet/run-devnet-mcp.sh /etc/wylls/mcp-public.env --check` → "is a
      valid devnet setting" (it refuses reading without a key unless `WYLLS_MCP_DEVNET_OPEN_READS=1`, a bind that is not
      loopback, a missing pin, a missing audit log, a key file that is not 0600).
- [ ] Keys: `bin/wylls-mcp-key.mjs add --file … --label … --kind ai|human|service --operator …`; the token is shown
      once and handed over privately; `revoke --id …` works without a restart.
- [ ] Smoke test: `node workstreams/03-composability/mcp/e2e/devnet-smoke.mjs --url <origin> --token-file <file>
      --expect-program Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes --expect-cluster devnet` → 17 pass, 0 fail; first
      against loopback, then through the tunnel. (It expects 401 without a key and exactly the six
      tools: it fits this template, not a server with open reads or the nine extra tools. That one has its own, Stage 2.)
- [ ] The MCP host forwards exactly one path (`^/public/mcp$`) and answers 404 for everything else.

**Stage 2 — play in `dry-run` (#902, on `main`).** It puts play behind
`WYLLS_MCP_PUBLIC_PLAY=off|dry-run|on` (default `off`) and ships `deploy/devnet/world4-mcp.env.example`, which starts
in `dry-run`. Its own runbook holds the commands; in outline:

- [ ] **[r0ze]** Q-P1MCP-1..5 answered (reads without a key, the MCP day caps, dry-run first, the host, the package).
- [ ] The server runs beside the gateway with a halt file and `TRUST_PROXY=1`; its caps sit **in front of** the
      gateway's (defaults: 20 entries and 600 writes a day through MCP).
- [ ] One whole pass as a stranger's AI, against loopback: `e2e/world4-smoke.mjs` with `--max-behind 3` (the command is in
      DEVNET-RUNBOOK §7, step 5) → exit 0. It reads everything once and tries the play tools in dry run; it plays nothing.
      While the world's turns stand still it fails, as it should.
- [ ] In `dry-run` every check runs and every counter counts, and **nothing is forwarded**: run the bridge from a
      second machine, call `play_act`, and confirm 0 transaction POSTs reached the gateway.
- [ ] Read the audit log and the counters for at least one operator day: sessions, entries, refusals by reason.

**Stage 3 — play `on` [r0ze].**

- [ ] §4 is done (the gateway pays, the pool is funded) and §3 holds (sends on the primary only).
- [ ] Switch `dry-run` → `on`, restart that one service, send one entry and one act from a test resident, and find
      both on the world's page.
- [ ] The halt file is tested: `touch` it → writes answer paused at once, reads go on; remove it → writes resume.
- [ ] Way back: `on` → `dry-run` (or `off`) and a restart; the read tools are not affected.

## 6. World 4 judges

Runbook: [WORLD4-JUDGES.md](WORLD4-JUDGES.md). Flag keeps, science and the unexplored marker are judged off chain from
the chain's records; a world first is a title and a chronicle line only (no prize row). Economy and council are not
built.

- [ ] `wylls-world4-judges.service` is installed **instead of** `wylls-world-goals.service` (they conflict: both write
      `/var/lib/wylls/world-goals/answer.json`). `vps-release.mjs install --world 4` does this.
- [ ] One `--once` pass against the World 4 herald with `--program Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes`
      (a herald of another program is refused), `--rpc` primary and fallback, `--cluster devnet`.
- [ ] The gateway is started with `--world-goals-file` pointing at that `answer.json`; `GET /f/goals/state` on 41233
      serves it, and the page's goals card fills.
- [ ] `--replay <dir>/archive-w4.jsonl --print` rebuilds the served answer from the archive alone (the judges' backup
      is the archive: back it up, never rotate it away).
- **State on 2026-12-25**: the judges run beside World 4's herald on the operator's Mac since 2026-12-24 (WORLD4-JUDGES,
  "State"), but many of their chain reads are refused (HTTP 429 from their one RPC URL). They need a dedicated RPC (§3)
  before the opening. They only read: no key, no transaction, 0 SOL. On the VPS they still have to be installed with the
  unit above.

## 7. AI residents

Runbook: [RESIDENT-DEVNET-RUNBOOK.md](RESIDENT-DEVNET-RUNBOOK.md) (§2 before the first resident, §3 cost, §8 the
supervisor). Program: `scripts/devnet/ai-supervisor.mjs`; template: `scripts/devnet/world4-ai-residents.example.json`
(6 residents, nations 0–5).

- [ ] §4 above is on: a resident starts only when join, first village and acts are all operator-paid
      (`DevnetNotOperatorPaid` otherwise).
- [ ] The config is a copy **outside the repository** (VPS: `/etc/wylls/ai-residents.json`) with `<WORLD4_HOST>`,
      `<WORLD4_PROGRAM_ID>`, `<WORLD4_SEASON_ADDRESS>` and `<STATE_ROOT>` filled.
- [ ] `node scripts/devnet/ai-supervisor.mjs --config <file> --check` prints the health summary and starts nothing.
- [ ] Caps fit: 6 × 48 sends a day = 288, inside the fleet cap (300) and the gateway's per-network act cap (400);
      0.02 SOL a day each, 0.15 SOL a day for the fleet; inference `$0` (rule brain, no model).
- [ ] **Archetypes.** A resident's `goal` is `village-first` (four nations in the template) or `surplus-use` (two).
      The four archetypes (`expansionist`, `fortifier`, `scholar`, `raider`) and the chronicle voice came with #903
      (on `main`): give each nation its archetype in the config and keep `maxInferenceUsdDay` at 0 unless r0ze sets
      a budget.
- **State on 2026-12-25**: the supervisor runs on the operator's Mac. A resident orders what the operator pays for, so it
  sends no march either (§4).
- [ ] Its state directory (the residents' devnet keys, budgets) is in the encrypted daily backup (runbook §10).
- [ ] The status view reads `supervisor-health.json` (`wylls-ai-supervisor-health-v1`): stale over 20 min or
      `haltedFatal` = FAIL.
- [ ] Stop: `touch <stateRoot>/HALT`, or SIGTERM to the supervisor's own saved PID.

## 8. Edge, address and announcement

Runbook: [PRODUCTION-VPS-RUNBOOK.md §8](PRODUCTION-VPS-RUNBOOK.md#8-tls--tunnel-and-the-public-edge-item-4-rate-limiting),
§9 (logs, health, alerts). Templates: `scripts/devnet/production/edge/`.

- [ ] **[r0ze] World 4's own name is chosen, and it is final.** A village started without a wallet can be opened only at the
      address where it was started: its key lies in that browser under that address, and today nothing carries it to another
      one. So `<WORLD_URL>` keeps its name for as long as this world runs, and no other world ever gets it
      ([OWN-DOMAIN.md §1](../../ops/OWN-DOMAIN.md#1-the-names)). Until then no stranger comes in, not even by a temporary address.
- [ ] **Every forward leads to World 4**: its herald on `127.0.0.1:41240`, its public MCP on `127.0.0.1:41246`, the same two
      numbers in the edge files and in `/etc/wylls/*.env`. The edge templates from before #1003 lead to World 3's herald
      (41140), and they and `env/world4` say 41146 for the MCP: with those numbers a visitor reaches World 3 or nothing, and
      an MCP whose port differs from the edge's answers 502. Check that the page behind the address names World 4's
      program.
- [ ] Every service stays bound to loopback; the firewall admits SSH only; TLS ends at the tunnel or proxy.
- [ ] A proxy in front of the herald **replaces** `X-Forwarded-For` with the one visitor address (appending puts every
      visitor in one bucket).
- [ ] An edge rate limit on `/gw/` is in place (layout A's one Cloudflare rule, or layout B's nginx zones).
- [ ] `wylls-status.timer` runs; `status.jsonl` shows `overall` OK for a full day before the address is given out.
- [ ] **The world moves.** `node scripts/devnet/health.mjs --profile scripts/devnet/devnet-world4-profile.json --season
      9uW8wKQrdVrUMNgFTCW7Rk6spALbeppocbc3cBBG5nwx` (on the VPS: `wylls-status.timer` with the arguments of
      `env/world4/status.env.example`) reports `keeper.resolve` as OK with "all caught up": every province it reads is at
      most 6 turns behind the chain's turn. It stays so for that same day. OK without those words is not enough (up to 24
      turns behind is still OK), and more than 144 turns behind is FAIL. On 2026-12-25 the 67 inner provinces were about
      700 turns behind; `keeper.resolve` does not read the wide provinces.
- [ ] **Terms, privacy and contact [r0ze].** The owner decided on 2026-12-19 (Q-OPS-1 (a)): the short notice first, full
      terms and a privacy text after a legal review and **before an announced launch**. So: r0ze approved both texts and
      filled every blank (who runs it, how to reach them, age, region), a lawyer has read them, the page links them, and
      no page still says "draft".
- [ ] **[r0ze] Before the privacy page comes out: what the old programs wrote down about visitors is deleted.** The page says
      that the gateway writes no visitor's address down. The one that World 4 ran on before the move (code older than #1038)
      could: its log and its `relay-state.json` may hold an address, or a code from which it can be worked out.
  1. **Not before World 4 has moved** (§2) and nothing of it writes on the old machine any more: both lists of runbook §11
     name nothing of World 4's, and no `wylls-mcp-public.mjs` of World 4 runs (`ps -Awwo pid=,command=`).
  2. **Whoever did the move lists what goes: path and size of each file, never its contents.** World 4's files only:
     - every log of the old gateway: the one that runbook §11 found, and those from before, when it was started in another way;
     - `relay-state.json` and every copy of it, also one made before an update or for a trial, whatever its name. Each says
       inside which program it belongs to, so this names World 4's and no other, and shows no line of them:
       `find ~ -path ~/Library -prune -o -type f -name '*relay-state*' -exec grep -l Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes {} +`
       (where it answers "Operation not permitted", as in the Trash, look by hand);
     - the old MCP server's audit file with the `.salt.` file beside it: only a running server drops its lines after 14 days.
  3. **What stays: every `seg-*.log`**, World 3's too. They are not logs: they hold the transactions that the keeper and the
     herald have read from the public chain, and no visitor's address. Without them the whole history is read again before the
     next turn is settled. **World 3's own state file and log stay too, as long as World 3 runs:** its gateway uses them.
  4. **r0ze sees the list and says yes.** Nothing is deleted before that, because it cannot be undone. Then delete exactly the
     files on the list, by name and not by a pattern.
  5. **Backups count too**, wherever they were sent: one from before the move can hold the same records. Write down the day on
     which the last of them is deleted; the page waits for that day: ________
  6. **World 3's gateway runs on the same older code.** While the page is out it must not be reached from outside: stop its tunnel
     program, or give it the newer code. (On 2026-12-26 the address of that tunnel no longer exists; a restart would make a
     new one.)
- [ ] **What the privacy page says about time is really set.** Look at the server, not at this list: the services' logs go after
      about 30 days (`MaxRetentionSec` of the journal), the web server's own log too (its rotation), backups after about 14 days,
      also at the place that they are sent to, and the MCP server's record after 14 days (its start line says the number). One
      is done by hand **[r0ze]**: the list of those who signed up is deleted 30 days after the last news about the public test.
- [ ] Every form that asks for personal data (the public site's sign-up asks for an e-mail address and a wallet address)
      says who receives it, what for, for how long, and how to have it deleted.
- [ ] **[r0ze] A report of a weakness reaches a person.** `SECURITY.md` sends reports to GitHub's private vulnerability
      reporting (on since 2026-12-26) and promises a first answer within 7 days. GitHub tells an administrator only if they
      watch the repository (**Watch** → **All Activity**, or **Custom** → **Security alerts**), and by e-mail only if
      **Email** is on in their notification settings under **Watching**.
- [ ] **[r0ze] Before anyone hears any address** (a page, a post, a README, a message to a tester): write it to r0ze's
      inbox and wait for the OK (owner rule 2026-12-07, DEVNET-RUNBOOK §3). A quick tunnel's random host is for smoke
      tests only and is never written into a document.
- [ ] Only after that OK: in one pull request, replace `<WORLD_URL>` / `<MCP_URL>` in the root `README.md` and
      `docs/wylls-mcp/QUICKSTART.md` / `QUICKSTART.ja.md`, **and rewrite the lines that say World 4 is closed or has no
      address**: `README.md`; `docs/frontier/PLAY-DEVNET.md` and `PLAY-LOCAL.md`, each with its `.ja.md`; the two
      quickstarts; `workstreams/03-composability/mcp/README.md` and `PUBLIC-EXPOSURE.md`; and the state paragraph at the top
      of this file. Add the MCP server's host to `KNOWN` in `workstreams/03-composability/mcp/test/docs-hosts.test.mjs` in the
      same pull request: a test there ties it to the sentence "There is no public address yet". Then issue the first agent
      keys.
- [ ] **[r0ze]** After the same OK, two settings on GitHub: the repository variable `DEMO_LIVE_URL` (an https page of the live
      world; the next published demo then links to it; not set on 2026-12-26) and the repository's description.
- [ ] The page and the MCP server both say it is a test network with no money value (the page's join card and More
      sheet; the MCP server's `initialize` answer).

## 9. Rollback, layer by layer

| Layer | Way back | Where | Limits |
|---|---|---|---|
| A release on the VPS | `vps-release.mjs rollback [--to <C>]`; `activate` already rolls back by itself when a unit does not come back within `--wait-s` | runbook §12 | the keeper journal is **not** restored: the backup's path is printed, restoring it is the operator's decision (an old journal forgets what the newer keeper sent) |
| The first cut-over | stop the VPS keeper and gateway, then start the Mac's again from its untouched files | runbook §11 | never both at once on one seed; the gateway state written on the VPS since the cut-over must go back with the seed; once the privacy page is out, only with gateway code from #1038 on: an older one writes visitors' addresses down again (if it has to be the older one, take the page back first, and do the step of §8 again before it returns) |
| Operator-paid joins and acts | restart the gateway without the `--sponsor-*` switches (VPS: empty `GATEWAY_SPONSOR_ARGS` in `gateway.env`) | SPONSORED-JOIN-RUNBOOK §3 | the day's counts stay in the state file |
| MCP play (#902) | `touch` the halt file (at once, no restart); or `on` → `dry-run` / `off` and a restart | §5 | the server's own caps live in memory: a restart starts its day again; the gateway's book is the money bound |
| MCP read-only | revoke a key (live, about 5 s); stop `wylls-mcp-public`; the world is not affected | DEVNET-RUNBOOK §2, §4 | — |
| AI residents | `touch <stateRoot>/HALT` | RESIDENT-DEVNET-RUNBOOK §8 | their villages stay in the world |
| Judges | stop the unit; the gateway keeps serving the last `answer.json`; `--replay` rebuilds it | WORLD4-JUDGES | — |
| The public address | stop the tunnel unit: nothing is public, every service keeps running on loopback | runbook §6 | — |
| The program | separate, and only with r0ze's OK | [WORLD4-DEPLOY-RUNBOOK.md §8](WORLD4-DEPLOY-RUNBOOK.md#8-rollback--stop) | a world that players joined is not undone by a rollback of services |

- [ ] The release rollback was rehearsed (`--root <temp dir>`, or the test file of §2).
- [ ] The keeper journal backup of the last `activate` exists and its path is noted.
- [ ] Who decides a rollback, and how they are reached, is written in the operator's own notes (not in this repository).

## 10. Go / no-go

- [ ] §1–§9 are ticked, or each open box has a written reason.
- [ ] Open owner questions are answered: none is decided here.
- [ ] **[r0ze]** The go is r0ze's, in words, for this release commit and this address.

## Related

- [DEVNET-DEPLOY-RUNBOOK.md](DEVNET-DEPLOY-RUNBOOK.md) and [WORLD4-DEPLOY-RUNBOOK.md](WORLD4-DEPLOY-RUNBOOK.md): the
  program and the world record (already done for World 4).
- [WORLD4-DRYRUN.md](WORLD4-DRYRUN.md): the dry run before World 4's deploy.
- `scripts/devnet/README.md`: the devnet tools (`health.mjs`, `preflight.mjs`, `dry-run.mjs`, `plan.mjs`).
