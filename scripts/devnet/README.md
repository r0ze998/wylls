# scripts/devnet: the devnet dry run (DRAFT, 2026-11-18)

> **Status 2026-12-01 (docs-ops-fix) — the live devnet world is world 3, not the playable profile's season 2.** The
> program `GGFRJr9d…` (deployed 2026-11-23 from `devnet-playable-profile.json`) has been upgraded three times; it runs
> `.so` **245ce1ab…0d34** since 2026-11-26 (fixture `frontier-node/fixtures/verify/devnet-playable-245ce1ab.so.gz`).
> The world is on-chain season **3** (`5iDH2fZy…`), preset **`S1_DEVNET_TERRITORY`**, keep holder
> `NeutralTerritoryV1`: its profile is **`devnet-new-world-profile.json`** (`operator.seasonId` 3, keeper A with role
> `territory`). Season 2 was aborted. The live host's ports are herald 41140, gateway 41130/41133, keeper A 41150.
> **Since scripts-ops-fix (#400) these scripts follow world 3:** `preflight.mjs` and `health.mjs` read the world
> from a profile and default to `devnet-new-world-profile.json` (`.so` 245ce1ab…0d34 / program_hash 96c8e677…9056,
> season 3, ports 41140/41150/41130/41133), and `health-loop.sh` with no `UNTIL` runs until its stop file; see
> "Which world the tools check" below. `devnet-playable-profile.json` (season 2) stays as history. The live health
> monitor runs from the operator's own copy: **check with the operator** before relying on any value below. Steps,
> history and rollback: [`docs/frontier/devnet/NEW-WORLD-RUNBOOK.md`](../../docs/frontier/devnet/NEW-WORLD-RUNBOOK.md).

**The PLAYABLE profile (`devnet-playable-profile.json`) was deployed on devnet on 2026-11-23 (devnet-deploy-2; the
live world now uses `devnet-new-world-profile.json`, above); the S1 profile (`devnet-profile.json`) is not.** The dry run checks the deployable `permutation-frontier` `.so`, computes
what a devnet deploy and one season cost in SOL, and prints the plan and the exact commands. It sends nothing unless
its gate is open, and only r0ze opens it.

| File | What it is |
|---|---|
| `devnet-profile.json` | Cluster URL, allowed RPC hosts, program-id and upgrade-authority **placeholders**, rent rates, the season cost lines (sizes from `frontier-abi/vectors/v2/layouts.json`), the `operator` block read by `frontier-operator` |
| `plan.mjs` | The cost model, the `.so` checks (ported from `scripts/build-frontier.sh`), the send gate and the command list; no side effects of its own |
| `dry-run.mjs` | The command line: wires the real file system and processes into `plan.mjs` |
| `devnet-playable-profile.json` | The **playable lane**'s profile (owner decision B7: expedition / wide land + the land preview, version 0x4804; no Free City conquest kinds since P14 b, 2026-11-22): its `programId` and `upgradeAuthority` are filled since the 2026-11-23 deploy and are the LIVE program's (the same id as the world-3 profile, so a send through this profile would touch the live program), build `scripts/build-frontier-devnet-playable-sbf.sh`, required marker `PSF_DEVNET_PLAYABLE_BUILD`, cap = the loader's 10 MiB, measured devnet rent 5,080, and the `operator` block read by `frontier-operator` (preset `S1_DEVNET_WIDE_CONTINUOUS` since devnet-continuous-1: the continuous world, season 2; `S1_DEVNET_WIDE_7D` before) |
| `test/dry-run.test.mjs` | 50 tests (43 + 7 of ⑰ `--with-prize` / `prize.enabled`) with a fake file system and a fake Solana CLI (CI job `devnet-dry-run`, key-free) |
| `test/playable-profile.test.mjs` | 10 tests of the playable profile (marker drift guard both ways, cap, build wiring, gate) |
| `preflight.mjs`, `preflight-checks.mjs`, `test/preflight.test.mjs` | The **deploy-day preflight** (runbook §8 step 0): every MUST item checked read-only, one PASS / FAIL / WARN / SKIP line each with the fix; 42 tests with fakes (CI job `devnet-dry-run`) |
| `devnet-new-world-profile.json`, `test/new-world-profile.test.mjs` | **World 3's profile** (the live world): season 3, preset `S1_DEVNET_TERRITORY`, `wide.keepHolder` `NeutralTerritoryV1`, keeper A's 17 roles incl. `territory` (NEW-WORLD-RUNBOOK). Its own note line (rewritten by #400) says it is the live world: announced 2026-11-25 05:29 JST, created 2026-11-26 12:14 JST |
| `world-watch.mjs`, `world-watch-checks.mjs`, `worlds/world-<N>.json`, `alert.mjs`, `world-watch-loop.sh` (+ 4 test files) | **Is a world playable, and who is told if not** (below): one named world, every 5 minutes, and a message to a person |
| `health.mjs`, `health-loop.sh`, `test/health.test.mjs` | The older read-only monitor of **world 3's** stack on the operator's Mac (below, "Live-stack health check") |
| `abort-season-1.mjs`, `abort-season-2.mjs` (+ tests) | One-off AbortSeason senders for seasons 1 and 2; both are done (seasons 1 and 2 aborted 11-24) and now refuse |
| `verify-watch.mjs`, `verify-watch-lib.mjs` (+ 4 test files, 24 tests) | The verifier watch that re-verifies the live world on a timer |
| `keeper-journal-drop-expired.py` | A keeper-journal maintenance helper (see its header) |
| `production/` (`systemd/`, `env/`, `rpc/`, `edge/`, `logrotate/`, `unit-lint.mjs`, `args-from-env.mjs`, `status-view.mjs`), `test/production-ops.test.mjs` | **Production VPS templates** (v1-ops-prep, PREPARE ONLY; placeholders, no key): hardened systemd units for herald / gateway / keeper / world-goals / public MCP / AI supervisor / tunnel / status, env and RPC-failover templates, edge (nginx / Caddy / Cloudflare) configs, the offline unit lint, a way to hand a Node service an RPC address (a key stands in it) without putting it on the command line, and the merged status view; runbook `docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md` |
| `production/vps-release.mjs`, `production/env/world4/`, `production/systemd/wylls-world4-judges.service`, `test/vps-release.test.mjs` | **VPS release tool** (p1-vps-migration-blockers): `build` (Linux x86_64 only) / `stage` (checksums in, every file pinned) / `install` / `preflight` / `activate` (health-gated, automatic rollback) / `rollback` / `status`, rehearsable under `--root DIR` and `--dry-run`; the world-4 env set and judge unit. Runbook `docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md` §4, §6, §12 |
| `production/bootstrap/` (`harden.sh`, `install.sh`, `world-move.mjs`, `rehearse.mjs`), `test/move-lib.test.mjs`, `test/server-move.test.mjs` | **World 4 onto a server, and back**: a fresh Ubuntu server made ready, one commit = one build put in place, the world's history and state carried over, every service started in order and proven before the next (AI residents and MCP server too). Says what it would do until `--go`; safe to run twice. `rehearse.mjs` runs the whole move on a made-up machine. Every step a person must do: `production/bootstrap/README.md` |
| `production/mac/` (`mac-jobs.mjs`, `mac-job.sh`, `mac-tunnel.sh`, `mac.example.json`), `test/mac-jobs.test.mjs` | **Restart jobs for the Mac** (launchd), until a server runs the world: writes the job files and installs nothing. `production/mac/README.md` |
| `production/mac/mac-rpc.mjs`, `own-rpc.mjs`, `test/mac-scripts.test.mjs` | **An RPC of its own for a world on the Mac**, once `ask-secrets.mjs rpc` has asked for its address: stop, switch, start, and back to the public one. Changes the lines about the RPC in the keeper's and the herald's files and no other. `production/mac/README.md` |
| `production/ask-secrets.mjs`, `test/ask-secrets.test.mjs` | **Asks a person for secret addresses**, one by one, and writes them where the programs read them: shown nowhere, readable by their owner alone, tried out before anything is written. For `alert`: whom the watch tells. For `rpc`: which RPC the keeper and the herald on a Mac ask |
| `production/state-backup.mjs`, `production/backup-gather.sh`, `production/systemd/wylls-backup.{service,timer}`, `production/env/backup.env.example`, `test/state-backup.test.mjs` | **Encrypted backup** of the world's state, every hour and away from the server; the server can write one and cannot read it. A restore onto an empty server is rehearsed by `production/bootstrap/rehearse.mjs --restore` |
| `mcp-starter-bot-e2e-smoke.mjs` | **Local smoke of the external-agent loop** (p2-mcp-starter-bot-e2e): the starter bot (`examples/external-ai-starter-bot`) against the real public MCP server and its play tools, over a loopback fixture of the herald and the gateway. Reads without a key, sponsored entry / village / acts over several turns, the session cap, clean shutdown. Loopback and ephemeral ports only; **never touches devnet or a running world**; no key, no `node_modules`. Tests: `examples/external-ai-starter-bot/test/mcp-starter-bot-e2e.test.mjs` |
| `readonly-guard.mjs`, `test/readonly-guard.test.mjs` | The loopback guard of the read-only devnet runs (B5, #123): a read-method allow-list, batches refused, devnet-only upstream with a genesis check, spacing, a hard request budget, a JSONL log; and its tests |

```sh
node scripts/devnet/dry-run.mjs                  # check the existing .so, print the plan (rate 5,080 lamports/byte, measured on devnet 2026-11-18)
node scripts/devnet/dry-run.mjs --rate 6960      # the same at the old pre-SIMD-0437 rate
node scripts/devnet/dry-run.mjs --build          # build first (scripts/build-frontier.sh), then plan
node scripts/devnet/dry-run.mjs --build --twice  # reproducible build (two fresh target dirs, same hash)
node scripts/devnet/dry-run.mjs --players 200 --json
node scripts/devnet/dry-run.mjs --with-prize      # ⑰ (devnet/test USDC only): also check the epochs prize .so and add its cost; never sent
node scripts/devnet/dry-run.mjs --nft-resident      # ⑳ (devnet/local only, no sale): plan the nft-experimental build; the send gate stays closed
```

**The playable lane** (B7) is a second program with its own profiles — the live world 3's is `devnet-new-world-profile.json`; the lines below use the season-2 history profile and only plan (the gate stays closed). Never open the send gate with either for a routine run: both name the live program, so a send is an in-place upgrade (that goes by NEW-WORLD-RUNBOOK §4, with r0ze's OK for the exact sha256):

```sh
scripts/build-frontier-devnet-playable-sbf.sh --twice                                   # reproducible, key-free
node scripts/devnet/dry-run.mjs --profile scripts/devnet/devnet-playable-profile.json   # plan at 5,080 lamports/byte
node scripts/devnet/dry-run.mjs --profile scripts/devnet/devnet-playable-profile.json --build --twice
```

It is the land lane's code (`localnet-land-sbf`) as cargo feature `devnet-playable-sbf`, without the localnet lane's
`[0x45; 32]` program-id check, so it can run under a real program id. Each profile refuses the other's artefact:
the S1 profile refuses `PSF_DEVNET_PLAYABLE_BUILD`, and the playable profile requires it and refuses both localnet
markers. The build keeps the release profile (opt-level 3). Smaller profiles were measured and push S1 instructions
past the CU limits the clients request (reports/devnet-playable-lane.md).

**⑰ prize (`--with-prize`).** The owner reopened ⑰ on 2026-11-18, for devnet and test USDC only. A real-money prize on mainnet needs a legal review first. The profile's `prize` section is `enabled: false` (`true` includes it as `--with-prize` does). Its test mint is a placeholder, and it refuses Circle's mainnet USDC mint. `--with-prize` checks the `scripts/build-prize.sh --features epochs` artefact (SBPF v2, overflow checks, marker `PRZ_EPOCHS_TEST_USDC_BUILD`), then prints its deploy peak and rent per window. The send gate and its steps are the game program's only: this tool never deploys the prize program.

**`--build` stays key-free.** `cargo-build-sbf` writes `<name>-keypair.json` next to the `.so` when that file is
missing, and never reads it (agave v3.1.9 `platform-tools-sdk/cargo-build-sbf/src/post_processing.rs`:
`if !program_keypair.exists() { write_keypair_file(&Keypair::new(), …) }`). So before building, the dry run writes a
text placeholder (`PLACEHOLDER: not a key…`) there if nothing exists (creating `target/deploy/` on a fresh
checkout). An existing file is never changed. `--twice` builds into two temporary directories, and
`scripts/build-frontier.sh --twice` puts the same kind of placeholder in both and fails (exit 5) if either was
replaced.

**The send gate.** Every one of these must hold, or the dry run prints `SEND GATE: CLOSED` with the reasons and exits
without starting any process:

- `--i-have-r0ze-approval`;
- `--keypair FILE` (fee payer), `--program-keypair FILE` and `--upgrade-authority FILE`. Each must be an absolute
  path to a regular file with mode 600, owned by you and outside the repository. The script never reads these files;
  the Solana CLI does;
- `--approved-sha256 HEX`, equal to the `.so`'s `file_sha256`. The approval is for one artefact;
- when the profile records `program.expectedSha256` (both playable-lane profiles do), the `.so`'s `file_sha256` must
  equal it too: a different build needs a reviewed profile change, not just another `--approved-sha256`;
- if given, `--upgrade-existing-program PROGRAM_ID` must name the profile's `programId` (see step 3 below);
- `programId` and `upgradeAuthority` filled in the profile with real base58 addresses;
- an `https` RPC URL whose host is in `allowedRpcHosts`. Hosts naming mainnet or testnet are refused by the code
  itself, whatever a `--profile` file allows;
- a `.so` that passes every check.

With the gate open, it runs these steps in order and stops at the first failure:

1. `solana --version`. It must be 4.0.0 or newer: the 3.1.9 CLI cannot verify this program's BLS12-381 syscalls
   (`sol_curve_decompress`, `sol_curve_pairing_map`) and would stop with an ELF error. The build stays on
   `cargo-build-sbf` 3.1.9.
2. `solana address` on both key files. Each address must match the profile.
3. `solana program show <programId>`, the existence probe (the only network read before the deploy; a dry run never
   makes it). A program that already exists is refused, because `solana program deploy` onto it **upgrades it in
   place** with the `.so` on disk — unless `--upgrade-existing-program <programId>` was given (an upgrade r0ze
   approved). That flag on a program that does not exist is refused too, and so is a probe that fails without the
   CLI's `Unable to find the account` (RPC error, throttling, closed program). Both playable-lane profiles name the
   LIVE world-3 program, so with them only an approved upgrade can pass.
4. `solana balance`.
5. `solana program deploy … --max-len <round_up(1.25 × .so, 4 KiB)> --max-sign-attempts 50` (no `--use-rpc`: the public endpoint throttles `sendTransaction`, so the buffer writes go to the TPUs; runbook §5).
6. `solana program show`.
7. `solana program dump`. The dumped bytes, with trailing zeros removed, must hash to the `.so`'s `program_hash`.

**Cost.** A first deploy needs ProgramData rent + Program rent + fees at its peak (9.01 SOL at 5,080 lamports per
byte, devnet's rate as read on 2026-11-18, for the S1 release `.so` of runbook §1; 12.33 SOL at the old 6,960), not twice that: the CLI funds the buffer with the ProgramData rent and the deploy returns it
before the ProgramData is paid. A later upgrade holds a returned buffer float (`upgrade(temp)` in the plan).

There is no airdrop, no `--final` (the upgrade authority is the only `AnnounceSeason` signer, I-51, so an immutable
program could never start a season) and no season step. The season setup (AnnounceSeason, CreateSeason,
InitBeaconLogs, InitShards) is a separate tool, `frontier-operator` (`frontier-node/crates/stack`), run **after** r0ze
has confirmed the deploy. It reads this profile (`rpcUrl`, the host lists, `programId`, `upgradeAuthority`,
`rent.assume`, `season.preset` and the `operator` block) and is a dry run unless given `--yes-send`. See the
runbook §6. The playable lane's season (`devnet-playable-profile.json`, preset `S1_DEVNET_WIDE_CONTINUOUS` (season 2, no end; was `S1_DEVNET_WIDE_7D`; season 2 was aborted — world 3 uses `devnet-new-world-profile.json`, `S1_DEVNET_TERRITORY`), version 0x4804,
plus WideSetRules) is the same tool built with `--features playable-lane`; on devnet a send also needs
`--i-have-r0ze-approval` and `--approved-sha256` (runbook §6b).

The full runbook: [`docs/frontier/devnet/DEVNET-DEPLOY-RUNBOOK.md`](../../docs/frontier/devnet/DEVNET-DEPLOY-RUNBOOK.md).

## Deploy-day preflight (`preflight.mjs`)

```sh
node scripts/devnet/preflight.mjs                                   # offline: toolchain, profile, key files, the .so on disk, planner at 5,080
node scripts/devnet/preflight.mjs --build                           # + rebuild with the profile's build script --twice (key-free)
node scripts/devnet/preflight.mjs --rpc https://api.devnet.solana.com   # + read-only devnet checks (OFF by default; B5)
node scripts/devnet/preflight.mjs --services start.sh --keeper-config keeper-a/keeper.toml   # on the host, from the repo root (services up)
node scripts/devnet/preflight.mjs --public-url https://<host>     # from a machine OUTSIDE the host (only its ep.* lines matter there)
node scripts/devnet/preflight.mjs --help                            # every flag
```

**What it can never do** (pinned by `test/preflight.test.mjs`): send a transaction, sign, airdrop or spend SOL (the
only processes it starts are `<cli> --version`, `rustup toolchain list` and, with `--build`, the profile's build script
with `--twice`, through an allow-list; the send flags of `dry-run.mjs` are refused outright); read or create a key
(the three deploy key files and keeper A's seed / token are `stat()`ed: present, regular, mode 600, yours, outside
the repository — never opened); contact a cluster without `--rpc` (then only `getGenesisHash`, `getVersion`,
`getMinimumBalanceForRentExemption`, `getMultipleAccounts`, `getBalance`, at most 8 calls 300 ms apart, mainnet /
testnet hosts refused, and a genesis other than devnet's stops it after the first call); print a secret (RPC URLs as
their host, env assignments in the services file by name).

| Line | MUST | Checks | PASS when |
|---|---|---|---|
| `play-local` | 1 | — | always SKIP (manual: `scripts/play-local.sh`, then `--wide`) |
| `tool.solana4` | 3 | `--solana4` (default `~/solana-4x/bin/solana`) `--version` | ≥ 4.0.0 (`plan.mjs` `MIN_SOLANA_CLI`) |
| `tool.build-sbf` | 3/6 | `active_release/bin/cargo-build-sbf --version` | `3.1.9` + `platform-tools v1.52` (what `build-frontier.sh` requires) |
| `tool.node`, `tool.cargo` | 3/6 | `node --version`, `cargo --version`, `rustup toolchain list` | node ≥ 20; toolchains 1.89.0 and 1.95.0 installed (the two `rust-toolchain.toml`) |
| `profile.shape` | 4 | the profile | cluster devnet, lane playable, 0x4804, marker, preset, keeper A roles + rings duty = runbook §8 step 5 (for `S1_DEVNET_TERRITORY`, the default profile: those 16 roles plus `territory`); every service has a port and no two services share one (#407: FAIL "… is also …") |
| `profile.keys` | 4 | `programId`, `upgradeAuthority` | both filled with different 32-byte base58 addresses |
| `keys.files` (+ `keys.dir` WARN) | 4 | `--keys-dir` (default `~/wylls-devnet-keys`) `deployer.json`, `program-playable.json`, `authority.json` | stat only: present, regular, mode 600, owned, outside the repo, three different files |
| `so.build` | 6 | `--build`: the profile's build script `--twice` | exit 0 (else SKIP: the .so on disk is checked) |
| `so.checks`, `so.sha256`, `so.program_hash`, `so.size` | 6 | `plan.mjs` `checkSo` on the .so | checks pass; sha256 / program_hash = the profile's `program.expectedSha256` / `expectedProgramHash` (world 3: `245ce1ab…0d34` / `96c8e677…9056`; the season-2 profile: the first deploy's `67a33c92…06b3` / `8dcaef87…74bb`), or `--expect-*`; neither = FAIL; so_len ≤ cap, ProgramData ≤ 10 MiB |
| `rpc.*` | 2/3/5 | `--rpc` only | devnet genesis; rent = a SIMD-0437 step (WARN if ≠ 5,080: the planner adds that rate); BLS + SBPF v2 active, SIMD-0500 inactive; **first-deploy checks:** program id free (with the default world-3 profile the program already exists, so `rpc.program` is a WARN on every run: "already exists … for an upgrade follow runbook §5" — expected, not a fault); authority ≥ 57.14 SOL (WARN; the cost of creating a world, which the world-3 profile's note says already happened — for what the authority should hold now, check with the operator), `--deployer-address` ≥ the planner's deploy peak at the rate just read (21.93 at 5,080, 30.03 at 6,960; WARN) |
| `plan.<rate>` | 2/5 | `plan.mjs`'s own dry run, offline, `--json` | totals and faucet request counts at 5,080 (and at `--measured-rate` / the rate read with `--rpc`) |
| `faucet` | 5 | — | always SKIP (funding is r0ze's) |
| `ep.tls`, `ep.hsts` (WARN), `ep.season`, `ep.game`, `ep.root` (WARN), `ep.xff`, `ep.ports` | 7/7b | `--public-url` only | https with a valid certificate (`--ca` for a test CA); `/h/season` cluster devnet + the profile's program (WARN `NoSeasonYet` before §6b); `/frontier/frontier/` is the game page; §8a: 15 `POST /gw/f/nudge {}` each with a forged `X-Forwarded-For` → 10 × non-429 then 429s; the profile's service ports closed on the public name (default profile = world 3: 41140/41150/41130/41133, read from `services.*`; the season-2 profile: 41040/41050/41030/41033; `--private-ports` only for another set) (SKIP for a loopback URL) |
| `cfg.herald`, `cfg.gateway`, `cfg.keeper` | 7b | `--services FILE` (any shell script holding the §8 step 5–7 lines), `--keeper-config FILE` | herald `--source rpc --cluster devnet --rpc-min-gap-ms 100 --poll-ms 1000`, loopback `--listen`, `--public-host`, no test flags; gateway `--public-proxy xff`, no `--dev`, `--devnet-play` + ruleset hash, pool ≥ 150, ports, and the gateway's own `loadFrontierConfig` accepts it (when its `node_modules` exist); keeper `rpc_min_gap_ms` ≥ 250, roles + rings duty = profile, api loopback, seed / token mode 600 (a relative `token_file` / `master_seed_file` is looked up from the repository root: the keeper's working directory in runbook §8) |
| `witness` | 8 | — | always SKIP (retention is the provider's) |

Limits: the X-Forwarded-For check from ONE client cannot tell a proxy that sends no header from a right one (with
`--public-proxy xff` both put this client into one bucket): confirm from a second outside address that it gets its own
400s, and that the gateway log shows no growing `unattributed_client` count. Wait 20 s between two runs (the bucket
refills at 0.5/s), or the 429s start inside the first 10. A nudge answered with anything but 400 / 429 (e.g. 502: the
herald could not reach the gateway) is its own FAIL: the bucket cannot be judged from that run.

Exit codes: 0 no FAIL, 1 at least one FAIL (or the run stopped on an unexpected error: "NOT READY (no verdict)"), 2 bad
arguments (including any send flag of `dry-run.mjs`).


## Which world the tools check (scripts-ops-fix, 2026-12-01)

`preflight.mjs` and `health.mjs` pin no world of their own any more: both read it from a profile, by default
**`devnet-new-world-profile.json` = the live world 3** (season id 3, Season `5iDH2fZy…`, `.so` 245ce1ab).
`devnet-playable-profile.json` is season 2's (aborted) and stays only as history; pass it with `--profile` to
reproduce an old check. What is read from the profile (and overrides this README's older lines where they differ):

| Profile field | `preflight.mjs` | `health.mjs` |
|---|---|---|
| `program.expectedSha256`, `expectedProgramHash` (+ `expectedSoLen`, `expectedFixture`) | `so.sha256` / `so.program_hash` (`--expect-*` still win; neither given = FAIL, never a built-in hash) | — |
| `operator.seasonId` | `--season` / `season =` of the service lines | the `world` line |
| `operator.seasonAddress` (the Season PDA of `seasonId`) | — | the account `season.phase` reads (`--season ADDRESS` overrides) |
| `programId` | the service lines' `--program` | the Season account's owner |
| `services.herald.listen`, `services.relay.port` / `publicPort`, `services.keeperA.api` | `cfg.herald` / `cfg.gateway` / `cfg.keeper` ports, `ep.ports` probe list | the probe ports and the process patterns |

World 3's profile records the live host's ports, herald 41140, gateway 41130 / 41133, keeper A 41150. This follows
Q-OAU-1's recommendation, "move code to the live set". The season-2 profile keeps the runbook's first set, 41040 / 41030 /
41033 / 41050. `test/new-world-profile.test.mjs` re-derives every pinned value: the sha256 / program_hash / so_len
from the committed fixture `.so`, and the season address from the PDA rule.

`health.mjs` options: `--profile FILE` (default: the new-world profile beside `health.mjs`; a missing, non-devnet or
incomplete profile is exit 2), `--season ADDRESS`, `--create-at UNIX` (the CreateSeason time to quote before the
chain was read; once read, the chain's `t_create_min` is kept in `--state`). The first output line is
`world  season id N <address>… of program …, herald :P, gateway :P/:P, keeper A :P (profile <file>)`.
A copy installed away from `scripts/devnet/` needs the profile beside it or `--profile`.

`health-loop.sh`: with no `UNTIL` it runs until the stop file, because the world is continuous. A past `UNTIL` is
refused (exit 2) instead of exiting silently. There is no fast window unless both `FAST_FROM` and `FAST_TO` are given.

Both tools refuse a profile in which two services share one port (#407): `preflight.mjs` prints `profile.shape` FAIL,
`health.mjs` exits 2 (`HEALTH_CONFIG`) before any check.

## Is a world playable, and who is told if not (`world-watch.mjs`, `alert.mjs`)

World 4 stood still from 2026-12-21 02:38 JST and nobody was told for four days: its herald went on answering "Running,
ingest ok, no alarm", and the monitor below watches world 3. `world-watch.mjs` looks at **one world, which you must name**, and
`alert.mjs` tells a person. Both only read: no transaction, no key, nothing is started or stopped.

    node scripts/devnet/world-watch.mjs --world 4 --state FILE            # one look; exit 0 OK, 1 WARN, 2 FAIL
    WORLD=4 zsh scripts/devnet/world-watch-loop.sh                        # every 5 minutes, on a Mac (settings: its header)
    node scripts/devnet/alert.mjs --test --env-file FILE                  # does my channel work?

On a server `wylls-status.timer` runs the same two programs (`production/systemd/wylls-status.service`).

| Checks | WARN | FAIL |
|---|---|---|
| `turns.posted`: the slowest region's public seed, in turns after a turn began | 5 | 7 |
| `turns.behind`: the province furthest behind the clock, in turns | 6 | 12 |
| `turns.advance`: minutes since any province settled a turn | 15 | 25 |
| `turns.catchup`, in place of `turns.behind` and `turns.cause`: late, but the province furthest behind settles at least twice as many turns an hour as the clock makes (a world that is being repaired) | as long as it lasts | |
| `turns.herald`, `keeper.report`, `funds.pools`: what the herald and the keeper say themselves, when they do | behind, low, gets nothing done | stopped, silent, critical, nothing done for 15 min, a full disk, a record in the history that it does not know |
| `keeper.marches`: marches that the keeper did not reveal in time (their players lost troops), when the herald says it | one found in the last 24 h | |
| `turns.cause` (only while turns are late): is the herald behind the chain, or do the turns not settle on the chain? | | |
| `funds.*`: days the wallets of `--wallets` last at the rate they really shrink (a planning number for the first 6 hours). The keeper's own only warn when it says its days itself (`funds.pools`) | 7 | 2, or one funder dry. The players' fees (`relay`) while the door is closed (below): a WARN |
| `public.*`: the page, the right world behind it, the public MCP, days left on the certificate | 14 days | 3 days, or not reachable |
| `public.door`: marked as closed on purpose (below), but the page opened after the mark was made: it no longer counts | as long as it is there | |
| `gateway.answer`: orders are taken; a newcomer can start for free | free starts off or used up | no answer, or one of a day that is over |
| `gateway.chain`: the gateway hands out a blockhash that it has just read (no order without one) | | none, or the one of the last look |
| `mcp.answer`: the MCP server of `--mcp-env` answers on this machine (its public address: `public.mcp`) | | no answer |
| `clock`: this machine's clock against the date of the RPC's answers. A wrong one makes every other line wrong | 1 minute off | 5 minutes |
| `residents.act`: minutes since an AI resident's order landed; or since one of them waits for its next start | 120 | 240 (orders only); or one gave up, or nobody acts. While the door is closed (below): a WARN |
| `rpc.refusals`: RPC calls refused (429) an hour | 120 | |
| `process.*` (Mac) / `service.*` (server), `judges.read`, `disk.free`, `herald.*` | restarted (a service: 3 times in 24 h, or it would stay down after a restart of the machine); 15 min; 15 GiB | gone, or it dies again and again (4 times within an hour; over when nothing has died for 45 minutes); 30 min; 5 GiB |
| `backup` (with `--backups`): hours since the newest backup here | 3, or there is none | 12 |
| `job.*` (server): how the last run of what a timer starts ended (the hourly backup) | | it failed: no backup was made, or it was made and not sent away |

The limits and where each comes from: `DEFAULT_LIMITS` in `world-watch-checks.mjs`; a world file can change them (`limits`).
What is not configured is a WARN, never a silent OK: no wallet list, no public address, no channel, no outside heartbeat.
A program of the world that this machine runs without is named: `--without residents`. Then nobody misses it. Should it run all the same
while the door is open, the watch says so once a day (WARN): somebody has started it again, and nobody would hear that it stops.
The keeper is started again for ever, on a server by its unit and on a Mac by its job, with pauses that grow to five minutes: without it the
world stands still. So nothing but this watch says that it needs a person.
An AI resident gave up with `max-turns`? One whose checkout has no `workstreams/13-citizens/resident/devnet/limits.mjs` makes 500 decisions
in its life, then ends for good, and its supervisor does not start it again; from the version with that file on (#1054) there is no such
limit, and this reason no longer comes.

**Replay of that night.** `test/world-watch-freeze.test.mjs` plays a made-up world of the same shape minute by minute: the first
message leaves 141 minutes *before* the last settled turn, a keeper that dies in a healthy world is told within 30 minutes, and
288 looks at a healthy day raise nothing. Against the public turn archive of the real night the first FAIL comes at 23:57, 161
minutes before the last settled turn; `health.mjs`, pointed at world 4 by hand, says FAIL 64 minutes after it.

**Who is told, and when.** The channel is the operator's choice: Discord, Slack, ntfy or any https address that takes JSON
(`node scripts/devnet/production/ask-secrets.mjs alert --world 4` asks for it). A FAIL is told at once (from the second look when a network hiccup can cause it), again
every 6 hours while it lasts, and once when it is over; a WARN from the third look, once a day, between 8:00 and 22:00 JST. "It is
over" (「直りました」) stands above a message only when nothing else that was told still goes on. A world that is late is one trouble,
however many `turns.*` lines say so: it is over once, when no turn is late any more. While it catches up, a note stands in the place
of the alarm (the first one within the hour, at night too; then every 6 hours, 8:00 to 22:00), and when it stops catching up that is an
alarm like a new one. What could not be delivered is tried again. A dead machine cannot send anything: set `WYLLS_HEARTBEAT_URL` to an outside "dead man's
switch", which tells you when the pings stop. While it is empty the watch warns about that too (`alert.heartbeat`); `none` says
that you do without it.

**The door is closed on purpose** (a repair, abuse)? Say so, or a person hears every 6 hours that nobody can open the game. On a Mac:
`echo "why" > ~/.wylls-watch/world-4/door-closed`, and delete that file when it opens again. On a server closing it says so by itself:
`systemctl disable --now wylls-tunnel`; `enable --now` opens it. Behind a closed door the tunnel, the gateway, the AI residents and the
MCP server may be off; what runs is watched as always, and so are the turns, the keeper's money and the disk. Two things can wait
until the door opens: what is wrong with the AI residents, and a wallet for the players' fees that runs dry. Each is a WARN of its own
then, wakes nobody, and does not keep a repair from being called over. A mark that somebody forgot hides nothing: once the page has been open it no longer counts, and the watch says so (`public.door`).

**What it needs from the operator** (none of it is in the repository): the public addresses of the wallets that pay
(`production/env/watch-wallets.json.example`), the public host name, the channel.

**Before a world that stood still is repaired:** `node scripts/devnet/world-catchup.mjs --world 4 --before`. It reads what the watch saw
last and says whether its messages will mean what is written here: somebody is told, the closed door is marked, the herald hears the
keeper, nothing else is broken that would ring on through the repair (exit 0: it may begin; 1: ask again in five minutes; 2: not yet).

**While it is repaired** (hours), for a person who looks: `node scripts/devnet/world-catchup.mjs --world 4`.
Turns still missing, turns settled in the last hour, SOL left against SOL needed, and one sentence at the end: it goes well, it
is too slow, or the money ends before the turns do (exit 0, or 2 when somebody must act; 1 when it cannot be said yet). One GET
on this machine, nothing else. Japanese; `--en` for English. It needs the herald and the keeper of the repair
(`docs/frontier/devnet/WORLD4-DEPLOY-RUNBOOK.md` §10.1). What the watch tells a person meanwhile: within the hour whether it is fast
enough; then every 6 hours, by day, the turns and the hours that are left; once, at the end, that it has caught up. As an alarm, at any
hour: no turn was settled for 25 minutes, one region hangs or all of it is hardly faster than the clock (it takes up to 75 minutes to see
that), the keeper is silent, its money ends (`test/world-watch-freeze.test.mjs` plays all of it).

## Live-stack health check (`health.mjs`, `health-loop.sh`)

World 3 only by default. For any world, and for messages to a person, use `world-watch.mjs` above.

Read-only monitor for the devnet stack running on the operator's Mac (reports/devnet-deploy-2.md):
season driver, gateway starter/gateway, herald, keeper A, Cloudflare quick tunnel, join check.

    node scripts/devnet/health.mjs            # one line per check, then `overall OK|WARN|FAIL`; exit 0 / 1 / 2
    node scripts/devnet/health.mjs --no-rpc --no-public --json

Checks: the processes the logs say should be up (see "Process checks" below), devnet genesis, Season PDA status (Announced/Created/Seeded/Running/Ended) vs the scheduled
CreateSeason time (late CreateSeason / genesis seed → WARN/FAIL), balances of the deployer, authority and keeper A
funders vs thresholds, herald `/h/season` + `/h/status` (ingest, alarms) and lag (herald live slot vs RPC slot; with a
herald that reports `ingest.backlog` > 0: WARN "behind, progressing" when `ingest.lastArchivedSlot` advanced since the
previous `--state` run, FAIL when it did not, WARN once when it fell below the previous run's (a rebuilt archive); and
with a backlog the level is the WORSE of that and the live-slot lag's own level (Q-TG7-1 = b, r0ze 11-29: a frozen Clock
during a catch-up FAILs; without an RPC slot the live lag is not judged, as before); "≈ N s" at `--slot-s` [0.4], devnet measured 0.240 s/slot on 11-27),
the gateway's public `/f/season`, keeper A's API (`/v1/status` without a token must answer 401: the token is not
read, so duties/rent/lag come from its log), `keeper.landed` (keeper A's journal read with `sqlite3 -readonly`: the newest
`landed` write vs the RPC slot already read for `herald.lag` (no extra call; the herald-based age is shown too, and
without RPC it falls back to the herald live slot and says "(herald slot; rpc unavailable)"), WARN > 7,500 slots ≈ 30 min, FAIL > 22,500 ≈ 90 min or no landed write; a
healthy keeper lands anchor/seed/beacon-log every bell even in a quiet world), `keeper.resolve` (once the world runs: every Province's `resolved_next`, one `getProgramAccounts` with a 4-byte slice, against the chain bell and the previous `--state` run's sum; all within 6 bells = OK; not advanced for 20 min = WARN, 60 min = FAIL; a province more than 24 bells behind = WARN, more than 144 = FAIL; `KEEPER_RESOLVE` in `health.mjs`), tunnel name vs the herald's `public-host`, the public page and
`/h/season` through the tunnel, the join check's result, disk free, and error/restart/STOP lines in the last
500 lines of each `devnet-*.log` (including `devnet-world-goals.log`).

World-goals judge (PTWG-6; `permutation-gateway/src/frontier/devnet-world-goals.mjs` under `<run-dir>/run-world-goals.sh`):
checked only once `<run-dir>/run-world-goals.sh` exists (before: `goals.judge` OK "not installed"; runbook rollback 1
moves the script aside). Then `proc.world-goals-supervisor` and `proc.world-goals` are wanted (FAIL when not running);
`goals.judge` = how old the judge's newest successful read is, from `<dir>/archive.jsonl`'s mtime (one line is
appended per read that worked; `answer.json` is rewritten on every start too, so it is no proof): WARN > 3 reads
(15 min at the judge's 5-min `--every-ms`), FAIL > 6 reads (30 min), the interval taken from the running judge's
`--every-ms`. `<dir>` = the running judge's absolute `--dir`, else `--goals-dir DIR`, else the highest
`<run-dir>/world-goals-<n>`. `goals.gateway` (once the gateway is started): the gateway's public `/f/goals/state`
(loopback; no RPC behind it) must answer 200 with the same `judge.observations` as `answer.json` — WARN for an older
answer, 404 (no `--world-goals-file`, the page shows "planned") or 409. Why: when the judge stops, the gateway keeps
serving its last answer and the page cannot tell (reports/ptwg6-prep.md F-2).

Process checks: a process is found by its command line only — no PID is written in `health.mjs`. Each pattern
starts at the program being run (`zsh ./run-herald.sh`, `…/frontier-herald … --listen 127.0.0.1:41140`), so a
line that only names it (`pgrep -f …`, `tail -f …`, an editor) is not taken for it. A script must keep its own name: a copy named `season-driver-2.sh` or `run-herald-2.sh` is not matched (a FAIL), so keep a copy under the same name in its own run directory. Wanted and not running = FAIL. "restarted" is a WARN only for a while, so a planned restart (a herald swap) clears by itself:

- with `--state FILE` (the loop uses it): the run that finds a different PID than the previous run did is a WARN
  (`pid 7001 up 02:10 — was 94463 at the previous run (restarted)`), and it stays a WARN until the new process is
  30 minutes old (`--restart-warn-min N`); after that it is `OK pid 7001 up 42:00`. A process the state file has
  not seen before is OK (a first start is not a restart). The state file keeps `procs: {key: {pid, restarted, was}}`.
- without `--state`: there is no previous run, so a wanted process younger than 30 minutes is the WARN
  (`started 2 min ago (restarted or first start; …)`).
- optional `<run-dir>/health-procs.json` (default run dir `~/wylls-devnet-run`; read only, absent = no overrides):
  `{ "restartWarnMin": 30, "procs": { "proc.herald": { "pid": 12345 }, "proc.keeper": { "pidfile": "keeper-a/keeper.pid" } } }`.
  A key with an expected PID (given, or read from the pidfile; path relative to the run dir) is OK only with that
  PID, at any age, and a WARN with any other. A broken file or entry is one `proc.overrides` WARN line and is
  otherwise ignored. Nothing in the stack writes a pidfile today, so this file is for the operator to write by hand.

World creation postponed / no world yet (owner decision 2026-11-24 12:07: the scheduled CreateSeason is not sent and
the season driver was stopped by hand). By default a stopped driver is `FAIL proc.season-driver not running`, and
15 min after the scheduled time `FAIL season.phase … CreateSeason has not landed`. Tell the monitor it is on purpose
with one of (all read-only for `health.mjs`; nothing changes without them):

    node scripts/devnet/health.mjs --no-world-yet
    echo "owner 11-24 12:07: creation postponed" > ~/wylls-devnet-run/world-postponed                          # marker in --run-dir
    echo "owner 11-24 12:07: creation postponed" > ~/Projects/wylls-grok-state/logs/devnet-create-postponed    # marker in --logs

A marker's first line is printed as the reason; delete the file to go back to the default checks (do that before the
driver is started again). In this mode:

| check | default | postponed |
|---|---|---|
| `world.creation` | (no line) | `OK postponed, no world yet (marker …: reason)` |
| `proc.season-driver` | not running = FAIL | not running = OK; **running = FAIL** (it would send CreateSeason) |
| `proc.gateway-starter`, `proc.join-check` | not running = FAIL until their work is done | running or not = OK (they only wait) |
| gateway / keeper A processes, `gateway.health`, `keeper.api`, `keeper.landed`, `join.check` | OK "not yet" until the driver log shows them started | the same, worded "not expected: world creation postponed" |
| `season.phase` Announced | FAIL 15 min after the scheduled time | OK `Announced, creation postponed`, with both deadlines (below); WARN once the 7-day create window has closed |
| `season.phase` Aborted | FAIL | OK (announcement cancelled, no world yet) |
| `balance.authority` | WARN below CreateSeason's need (≈56.13) | plain thresholds; the need is only quoted |
| `--timeline` line 2 | `scheduled CreateSeason opens …` | `world creation POSTPONED, no world yet (…); CreateSeason was scheduled to open … — not sent` |

Herald, tunnel, caffeinate, `tunnel.host`, the public page, the other balances, disk and the logs are checked exactly
as by default (a dead herald is still a FAIL). The two deadlines `season.phase` prints come from the program
(`proc/season.rs`): the authority's AbortSeason returns the creation bond only before the genesis round time
(`t_create_min` + 660 s rounded up to a drand round: 2026-11-25 02:31:06 JST for the world announced on 11-24), after
that an abort burns it; and CreateSeason can land until `t_create_min` + 7 days (2026-12-02 02:20:04 JST). If the
driver log shows a CreateSeason run although the flag / marker is there, the marker is stale: `world.creation` is a
WARN and every check runs as by default; if only the chain shows the world (Created / Seeded / Running),
`season.phase` is at least a WARN and says to remove the marker. With `--state`, the file keeps
`postponed: {since, src, reason}` (and `until` once the mode is off again).

It never stops, signals or starts a process, never reads a key, `keeper.seed` or `keeper.token`, and never sends
a transaction. Devnet RPC: only getGenesisHash / getSlot / getBalance / getAccountInfo / getProgramAccounts (the last one once a run, for
`keeper.resolve`, only once the world runs) to
`https://api.devnet.solana.com` (the genesis hash is checked first), one call per 1.1 s, 9 calls a run (10 with `keeper.resolve`).

`health-loop.sh` runs it every 10 min (`INTERVAL`, seconds) **until it is stopped**: with no `UNTIL` it has no end,
because the world is continuous (since #400; the old default end, 05:00 JST 11-25, and the old default fast window,
02:12–03:30 JST 11-25, are gone). Stop it with `touch ~/Projects/wylls-grok-state/logs/devnet-health.stop` (it exits
before its next run). Env: `UNTIL` = an optional unix time to end at; `FAST_FROM` + `FAST_TO` = an optional window of
unix times with a run every `FAST_INTERVAL` s (default 120); `HEALTH_ARGS` = extra `health.mjs` options, split on
spaces, such as `--no-world-yet` (a marker file needs no option and no restart of the loop) or
`--profile /path/to/devnet-new-world-profile.json` for a loop installed away from `scripts/devnet/`. It refuses to
start (exit 2, before the first run) when `UNTIL` is not a number or is in the past, when only one of `FAST_FROM` /
`FAST_TO` is given or one is not a number, or when `INTERVAL` / `FAST_INTERVAL` is not a number above 0. It writes by appending
to `~/Projects/wylls-grok-state/logs/devnet-health.log`, keeping first-seen milestone times in
`evidence/devnet-health/state.json` and an `ALERT` line at the top of `reports/devnet-health.md` after a FAIL.
Stop it with `touch ~/Projects/wylls-grok-state/logs/devnet-health.stop` (or `kill $(cat …/logs/devnet-health-loop.pid)`).
