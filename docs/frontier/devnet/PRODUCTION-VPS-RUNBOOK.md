# Production VPS runbook — devnet shared world (Public Persistent World v1, pillar 6)

2026-12-19 (v1-ops-prep). **PREPARE ONLY.** Nothing in this file has been bought, rented, deployed or announced, and no
running service was changed. Whether the world moves off the Mac at all is still r0ze's call (Q-PUB-3: ★ (a) keep the
Mac awake first, (b) small VPS). It needs a domain of our own: the names are in
[OWN-DOMAIN.md](../../ops/OWN-DOMAIN.md). **DEVNET ONLY**: no mainnet/testnet endpoint, no real-money prize. Code wins over
this text.

Templates (all placeholders, no key): [`scripts/devnet/production/`](../../../scripts/devnet/production/) —
`systemd/` (11 units), `env/` (11 env/config templates + `env/world4/`, the world-4 set), `rpc/rpc-endpoints.example.json`, `edge/` (cloudflared,
nginx, Caddy, Cloudflare rule), `logrotate/`, `unit-lint.mjs` (the key-free unit lint), `status-view.mjs` (merged
status), `vps-release.mjs` (build / stage / install / preflight / activate / rollback, §4, §6, §12). Tests:
`scripts/devnet/test/production-ops.test.mjs`, `scripts/devnet/test/vps-release.test.mjs` (CI job `devnet-dry-run`).

2026-12-23 (p1-vps-migration-blockers, Phase 1 pillar 3): the remaining code blockers of the move are closed —
`vps-release.mjs` scripts §4 / §6 / §12 and can be rehearsed in a temp `--root`; WORLD 4 has its own judge unit
(`wylls-world4-judges.service`) and env set (`env/world4/`), and `health.mjs --host linux` knows that unit; the
gateway's RPC list has a circuit breaker, a cluster (genesis) guard and `GET /f/operator/rpc`; `health.mjs
--rpc-fallback-public`; the world-4 judges' `--cluster devnet` (§13, §14 G-11…G-16).

2026-12-23 (p2-rust-rpc-genesis-fallback, then p2-vps-preflight-keeper-cluster): G-15 and G-16 are closed in the Rust
herald / keeper, and the templates follow — `env/keeper.toml.example` names `cluster = "devnet"`, `preflight` requires
it and takes an empty `WYLLS_RPC_FALLBACK` as "no fallback", unit lint S12 keeps `--cluster devnet` in the units (§13).

2026-12-19 (v1-ops-gaps): the small JS gaps G-2, G-3, G-5, G-8, G-9 of §14 are closed in code and the templates follow
(gateway `--rpc-fallback` for reads, `--operator-token-file`, `--data-dir`; `health.mjs --host linux`; MCP
`TRUST_PROXY` IP check + IPv6 /64). Defaults without the new flags are unchanged, so the Mac's running stack is not
affected until it is restarted with them.

## 0. What runs today (the Mac) and where it goes

**2026-12-25: two worlds run on the operator's Mac**, World 3 and World 4, each with its own herald, gateway, keeper,
judge and quick tunnel, and neither has an address that opens from outside. The launch is about **World 4**. The table
below was read on 2026-12-19 from World 3's stack; World 4's is built the same way with ports of its own, the ones
`env/world4/world.env.example` names (herald 41240, gateway 41230 operator / 41233 public, keeper 41250); its public MCP
listens on 41246. World 4's state is in [WORLD4-LAUNCH-CHECKLIST.md](WORLD4-LAUNCH-CHECKLIST.md).

The world-3 stack runs from the operator's run folder on the Mac as zsh `while true` supervisors (read 2026-12-19,
nothing touched): `run-herald.sh`, `run-gateway.sh`, `run-keeper.sh`, `run-world-goals.sh`, `run-tunnel.sh` (quick
tunnel), plus the health loop (a copy of `scripts/devnet/health-loop.sh`) and, separately, the ③ public MCP
(`workstreams/03-composability/mcp/deploy/devnet/run-devnet-mcp.sh`, #567).

| Service | Mac today | VPS unit | User | Loopback port | State (VPS) | Secrets (VPS, by path) |
|---|---|---|---|---|---|---|
| herald | `run-herald.sh`, restart after 5 s | `wylls-herald.service` | `wylls-herald` | 41140 | `/var/lib/wylls/herald/data` (6.7 GB on the Mac) | `rpc.env` (provider URL) |
| gateway | `run-gateway.sh` | `wylls-gateway.service` | `wylls-gateway` | 41130 op / 41133 public | `/var/lib/wylls/gateway/` (`--data-dir`) | `keeper.token`, `relay-master.seed`, `gateway-operator.token`, `rpc.env` |
| keeper A | `run-keeper.sh` (stops after 5 deaths < 60 s; its launchd job, `production/mac/`, starts it again, once it is loaded) | `wylls-keeper.service` | `wylls-keeper` | 41150 (API) | `/var/lib/wylls/keeper/` (journal 309 MB) | `keeper.toml`, `keeper.token`, `keeper.seed` |
| world-goals judge | `run-world-goals.sh`, restart after 30 s | `wylls-world-goals.service` | `wylls-goals` | — | `/var/lib/wylls/world-goals/` (87 MB) | none (herald only) |
| world 4 judges (instead of the row above on a world-4 host; `Conflicts=`) | runs beside World 4's herald since 2026-12-24 (WORLD4-JUDGES.md) | `wylls-world4-judges.service` | `wylls-goals` | — | `/var/lib/wylls/world-goals/` (`archive-w4.jsonl`, the same `answer.json`) | `rpc.env` (reads only, `--cluster devnet`) |
| public MCP (#567) | `run-devnet-mcp.sh` (10 s → 5 min back-off) | `wylls-mcp-public.service` | `wylls-mcp` | 41146 (World 4: 41246) | `/var/lib/wylls/mcp/` (keys.json hashes, audit) | none in env (key file = hashes) |
| AI supervisor (#807, merged 2026-12-19) | runs for World 4 (2026-12-25) | `wylls-ai-supervisor.service` | `wylls-ai` | — | `/var/lib/wylls/ai-supervisor/` (= `stateRoot`, residents' devnet keys) | the residents' keys live in its state dir |
| tunnel | quick tunnel `cloudflared tunnel --url` | `wylls-tunnel.service` (named tunnel) | `wylls-tunnel` | metrics 41160 | — | the tunnel credential JSON |
| status | health-loop every 10 min | `wylls-status.timer` → `.service` every 5 min | `wylls-status` | — | `/var/lib/wylls/status/` | none |

## 1. Machine and OS

- **OS: Ubuntu Server 24.04 LTS** (systemd 255: every option the units use exists — `ProtectProc=`, `%d`,
  `LoadCredential=`, `RestartSec=`; unattended-upgrades for security fixes). Debian 12 (systemd 252) also works for the units, but not with the CI-built binaries (they need glibc 2.39, §4).
- **Size**: 4 vCPU, 8 GB RAM, ≥ 80 GB SSD (herald data 6.7 GB + keeper journal + judges + backups staging; the
  journal is capped at 4 GB, §9). Architecture: **x86_64** unless the Rust binaries are built for aarch64 too (§4).
- Packages (`scripts/devnet/production/bootstrap/harden.sh` installs them): `curl` (the Rust RPC client runs `curl` with the
  URL and body on stdin — `fclient/src/https.rs` — so a provider key never appears in `ps`), `sqlite3` (backups of the keeper
  journal), `openssl` (it encrypts the backups), `nginx` (layout B only), `logrotate` (§9), `ufw`, and `ca-certificates`, `git`,
  `xz-utils`, `unattended-upgrades`. `cloudflared` is a pinned binary (§4). Node.js is NOT taken from apt: the release carries
  its own pinned Node 20 (the devnet supervisors run Node 20 today; note the MCP package says `engines >=22`, D-v1-ops-prep-6).
- Time: `timedatectl set-ntp true` (the keeper and judges work in slots and bells; the AI supervisor's caps use the JST
  operator day, `TZ=Asia/Tokyo` in its env).

## 2. Users and directories

`harden.sh` makes all of this:

```
groupadd --system wylls
for u in herald gateway keeper goals mcp ai tunnel status backup; do useradd --system --gid wylls --no-create-home --shell /usr/sbin/nologin wylls-$u; done
install -d -o root -g root  -m 0755 /opt/wylls /opt/wylls/releases
install -d -o root -g wylls -m 0750 /etc/wylls
install -d -o root -g root  -m 0700 /etc/wylls/credentials
```

| Path | Owner / mode | What |
|---|---|---|
| `/opt/wylls/releases/<commit>/` | root 0755, read-only | one release: `bin/` (Rust + cloudflared), `node/` (Node 20), `src/` (the repo files the services run), `SHA256SUMS` |
| `/opt/wylls/current` → `releases/<commit>` | root symlink | what the units run; upgrade/rollback = move this link (§10) |
| `/etc/wylls/*.env`, `/etc/wylls/ai-residents.json` | root:wylls 0640 | non-secret settings (world, ports, pacing) |
| `/etc/wylls/credentials/` | root 0700, files root 0400 | every secret (§5); reaches a service only via `LoadCredential=` (`%d/<name>`, `/run/credentials/<unit>/`) or a root-read `EnvironmentFile=` |
| `/var/lib/wylls/<svc>/` | `StateDirectory=`, the service user, 0700 (world-goals 0750) | state; created by systemd |
| journald | — | every log (§9) |

## 3. Firewall and network

- **Inbound: SSH only.** `ufw default deny incoming; ufw default allow outgoing; ufw allow from <operator IP or a
  Tailscale range> to any port 22 proto tcp; ufw enable`. SSH: keys only (`PasswordAuthentication no`,
  `PermitRootLogin no`). No WYLLS port is ever opened: every service binds 127.0.0.1 (the lint's rule S9; the
  gateway/keeper/MCP code refuses a non-loopback bind already).
- **Outbound** (needed): 443 to the devnet RPCs and to drand (keeper), 7844 TCP/UDP to Cloudflare (cloudflared), 443
  to the npm/GitHub only while installing. Optional egress allow-list later; not in the templates.
- Layout C only (Caddy terminates TLS on the VPS, §8): open 80/443.

## 4. Binaries: build or copy, pinned by sha256

The Mac's binaries are **Mach-O arm64** and do not run on
Linux. A release is built for the VPS's target, then pinned:

1. **Build** from a reviewed commit `<C>` of `main` on Linux x86_64. **CI (G-7, v1-linux-release)**:
   `.github/workflows/linux-release.yml`, started by hand only (`gh workflow run linux-release.yml --ref main`; no
   push/PR/tag trigger, no secret, no deploy, no GitHub Release). It runs on `ubuntu-24.04` (the OS of §1), installs
   the toolchain pinned by `frontier-node/rust-toolchain.toml` (1.95.0) and refuses another `rustc`, poisons the
   flag-off sources as `ci.yml` does, then builds, one package per command, the binaries the units start from
   `/opt/wylls/current/bin/` with the devnet host features:
   ```
   (cd frontier-node && cargo build --release --locked -p herald \
      --features land-preview,wide-world-experimental,expedition-records-experimental --bin frontier-herald)
   (cd frontier-node && cargo build --release --locked -p keeper --features playable-lane --bin frontier-keeper)
   ```
   Its artefact `wylls-linux-x86_64-<C>` (kept 30 days) holds `wylls-linux-x86_64-<C>.tar.gz` (`bin/` with the
   executable bit, `COMMIT`, `BUILDINFO` = rustc/cargo versions, runner image, the newest `GLIBC_` symbol each binary
   needs, and `SHA256SUMS`), plus `SHA256SUMS` (relative `bin/<name>` paths) and `SHA256SUMS.tarball` outside it; the
   run's summary page prints the same sums. Without CI: the same two commands on the VPS itself (target dir inside the
   build tree; ≈ 10–20 GB while building). `--locked` refuses a build that would change `frontier-node/Cargo.lock`.
   `scripts/devnet/test/linux-release.test.mjs` (CI job `devnet-dry-run`) pins the trigger, `--locked`, the features,
   the binary list against the units' `ExecStart=` and the sums step.
   **Install the artefact** (on a machine with `gh`; the binaries are not run there):
   `gh run download <run-id> -n wylls-linux-x86_64-<C>`, check `sha256sum --check SHA256SUMS.tarball`, unpack, then
   in the unpacked directory `sha256sum --check --strict SHA256SUMS` and `cat COMMIT` (= `<C>`); copy `bin/*` to
   `/opt/wylls/releases/<C>/bin/` (mode 0755, root); note the commit in `src/COMMIT` as the Mac does. **Reproducibility**: same commit + lock + toolchain + runner image
   gives the same features and dependency versions; the bytes are not promised identical across runner images (paths
   and the linker are part of them), which is why the VPS pins the bytes it got (step 4), not a rebuild. The build is
   glibc-linked, and the first run (run 50493608177, 2026-12-19) needed `GLIBC_2.39` for both binaries: it runs on
   Ubuntu 24.04, **not** on Debian 12 (glibc 2.36) — on Debian 12 build on the host (step 1 without CI).
2. **Node**: the official `node-v20.x-linux-x64.tar.xz`, checked against nodejs.org's `SHASUMS256.txt` (GPG-signed).
   **cloudflared**: the GitHub release binary, checked against the release's published sha256.
3. **Source**: `git archive <C>` of the paths the services run (`permutation-gateway/`, `permutation-server/web/`,
   `workstreams/03-composability/mcp/`, `workstreams/13-citizens/` (the AI supervisor's resident client
   `resident/devnet/client.mjs`), `scripts/devnet/`, `frontier-abi/` if imported, `docs/frontier/devnet/`), then
   `npm ci --ignore-scripts` in `permutation-gateway/` and `workstreams/03-composability/mcp/` (cd into each; check
   `package.json` is there).
4. **Pin**: `R=/opt/wylls/releases/<C>; find $R/bin $R/node/bin/node $R/src -type f \( -perm -u+x -o -name '*.mjs' -o -name '*.js' -o -name '*.json' \) -print0 | xargs -0 sha256sum > $R/SHA256SUMS`
   — `find` is given absolute paths, so the sums name absolute paths and `sha256sum --check` works from any directory
   (verify-pr809: the earlier `sed` form put a space inside every path, so every check failed). Files of other kinds
   (the page's `.html`/`.css`/`.wasm`, `.cjs`) are not pinned by this list: add `-o -name` terms to pin them too. Keep a copy of `SHA256SUMS` off the VPS (the
   release record), and compare the Rust binaries' sums with the builder's output: `(cd $R && sha256sum --check
   --strict <unpacked artefact>/SHA256SUMS)` (its paths are `bin/<name>`, relative to the release directory).
5. Every unit runs `ExecStartPre=/usr/bin/sha256sum --check --strict --quiet /opt/wylls/current/SHA256SUMS` (lint rule
   S3): a changed file stops the start and fires the alert. (`current` is a link; the sums name the release path.)
6. The program `.so` is **not** part of this: program deploys stay `DEVNET-DEPLOY-RUNBOOK.md` / `WORLD4-DEPLOY-RUNBOOK.md`.

**The same steps as one tool (p1-vps-migration-blockers)** — `node scripts/devnet/production/vps-release.mjs`:

```
vps-release.mjs build --commit <C>                      # on the Linux x86_64 host only (the Mac is refused); = the CI workflow's two commands
vps-release.mjs stage --commit <C> --artefact <unpacked artefact or build output> \
    --node-tarball node-v20.x.y-linux-x64.tar.xz --node-shasums SHASUMS256.txt \
    [--cloudflared <binary> --cloudflared-sha256 <hex>]   # → /opt/wylls/releases/<C>/ {bin, node, src, COMMIT, SHA256SUMS}
```

`stage` checks the artefact against its own `SHA256SUMS` and `COMMIT`, the node tarball against `SHASUMS256.txt`
(verify that file's GPG signature yourself), takes `src/` from `git archive <C>` (never the working tree), refuses a
source whose entry points or relative imports are not all inside the archive, runs `npm ci --ignore-scripts` with the
staged node, and writes `SHA256SUMS` over **every** file of `bin/`, `node/bin/node` and `src/` with the final absolute
paths (stronger than the `find` of step 4: the page's `.html` / `.css` / `.wasm` are pinned too — a page hot-fix is
therefore a new release, not a file copied into `current`). A release directory is never changed in place.
`--root DIR` puts every path under DIR and `--dry-run` prints the steps: the whole cycle can be rehearsed on any
machine (`scripts/devnet/test/vps-release.test.mjs` does, with stand-in binaries).

## 5. Keys and secrets (paths only — never a key in a repository, a PR, a log or a chat)

| Credential file (root 0400) | Used by | How it reaches the process | Comes from |
|---|---|---|---|
| `/etc/wylls/credentials/keeper.seed` | keeper | `LoadCredential=keeper.seed` → `/run/credentials/wylls-keeper.service/keeper.seed` (keeper.toml `master_seed_file`) | the Mac's `keeper-a/keeper.seed`, moved once (§11: `world-move.mjs`) |
| `/etc/wylls/credentials/keeper.token` | keeper (API), gateway | `LoadCredential=` in both units | the Mac's `keeper-a/keeper.token`, or a new one for both |
| `/etc/wylls/credentials/keeper.toml` | keeper | `LoadCredential=keeper.toml`, `--config %d/keeper.toml` | the live keeper.toml + `env/keeper.toml.example`'s path lines and its `cluster = "devnet"` line (G-15) |
| `/etc/wylls/credentials/relay-master.seed` | gateway | `LoadCredential=`, `--master-seed-file %d/relay-master.seed` | the Mac's `relay/relay-master.seed` (the 150 payers derive from it) |
| `/etc/wylls/credentials/gateway-operator.token` | gateway | `LoadCredential=gateway-operator.token`, `--operator-token-file %d/gateway-operator.token` (G-3, v1-ops-gaps: one line, 16–512 printable characters; the gateway refuses it together with `FRONTIER_OPERATOR_TOKEN`) | generated on the VPS (`umask 077; openssl rand -hex 32 > …`), or the Mac gateway's token moved once (§11) |
| `/etc/wylls/credentials/rpc.env` | herald, gateway, (world-4 judges) | root-read `EnvironmentFile=`; gateway and judges: `env:WYLLS_RPC_PRIMARY` on the command line, the value only in their environment (`args-from-env.mjs`); the herald: the value on its command line | the provider (Q-OPS-2) |
| `/etc/wylls/credentials/rpc-header` (optional) | herald, keeper (primary RPC only) | `LoadCredential=rpc-header` → herald `--rpc-header-file %d/rpc-header`, keeper.toml `rpc_header_file` (v1-rpc-fallback); one `Name: value` line, never on a command line or in a log | the provider, if it takes its key in a header (Q-OPS-2 ★(a)) |
| `/etc/wylls/credentials/cloudflared-tunnel.json` | tunnel | `LoadCredential=tunnel.json` | `cloudflared tunnel create` (r0ze's account) |
| `/var/lib/wylls/ai-supervisor/<resident>/wallet.json` | AI residents | the supervisor's 0700 state dir (#807 `keyPath`) | made per resident (devnet only) |

- **Argument exposure**: the RPC's address holds the provider's key. Every account on a machine can read command lines (`ps`, `/proc`), and
  journald stores one beside each line that a service writes (`_CMDLINE`), for as long as the logs last. So the Node services get only the
  variable's name (`--rpc env:WYLLS_RPC_PRIMARY`, unit lint S8), and errors name an RPC by scheme + host or by position. **The herald is the
  exception**: `frontier-herald` takes the address from its command line and in no other way yet. So the output of `systemctl status
  wylls-herald`, `ps` and `journalctl -o verbose` is never shown to anybody. The other services cannot see it (`ProtectProc=invisible`); mounting
  `/proc` with `hidepid=invisible` (`/etc/fstab`: `proc /proc proc defaults,hidepid=invisible 0 0`) hides it from other accounts too. With a
  provider that authenticates by header (`rpc-header` above) the address holds no key at all; the Rust client passes both to curl on stdin.
- Never two keepers with the same seed (§11).

## 6. Install (once per host)

**Nobody has to type this.** `harden.sh` and `install.sh` do §2, §3 and this section; their guide is
[`scripts/devnet/production/bootstrap/README.md`](../../../scripts/devnet/production/bootstrap/README.md). What follows says what goes where.

```
cp scripts/devnet/production/systemd/* /etc/systemd/system/
cp scripts/devnet/production/env/*.env.example → /etc/wylls/<name>.env  (credentials → /etc/wylls/credentials/, 0400)
umask 077; openssl rand -hex 32 > /etc/wylls/credentials/gateway-operator.token   # env/gateway-operator.token.example (§5)
cp scripts/devnet/production/edge/cloudflared.yml.example /etc/wylls/cloudflared.yml       # fill the CHANGE-ME lines
cp scripts/devnet/production/logrotate/journald-wylls.conf.example /etc/systemd/journald.conf.d/wylls.conf
cp scripts/devnet/production/logrotate/wylls.example /etc/logrotate.d/wylls
grep -rl CHANGE-ME /etc/wylls /etc/systemd/system/wylls-* && echo 'placeholders left: stop'
for u in /etc/systemd/system/wylls-*; do systemd-analyze verify "$u"; done
systemd-analyze security wylls-herald.service wylls-gateway.service wylls-keeper.service   # expect "OK"/low exposure
systemctl daemon-reload
```

**As one tool (p1-vps-migration-blockers)**: `vps-release.mjs install --world 4` copies the units (world 4: the
world-4 judge unit, not `wylls-world-goals.service`) and the env templates (`env/world4/` over `env/`) to their targets
with their modes, never over an existing env / credential file, a changed unit first copied to
`/etc/wylls/backup/<stamp>/`; then `vps-release.mjs preflight --world 4 [--rpc-genesis]` — units lint, no `CHANGE-ME`
left, `world.env` = the world's profile, keeper.toml's `cluster = "devnet"`, every RPC URL of `rpc.env` and `keeper.toml` https / without credentials /
never a mainnet or testnet host (with `--rpc-genesis`: one read-only `getGenesisHash` per URL, must be devnet's; an
empty `WYLLS_RPC_FALLBACK` = no fallback, a WARN), owner-only credential files, the current release's sums, and every binary an **x86_64
Linux ELF** (a Mach-O copied from the Mac is named). Exit 1 = do not start the services. Users, firewall and journald are
`harden.sh`'s, the tunnel config is `install.sh`'s.

`node scripts/devnet/production/unit-lint.mjs` checks the templates offline (macOS/CI have no `systemd-analyze`);
`systemd-analyze verify` + `security` on the VPS remain the real check. Lint rules: U1/U2 (sections, start limits in
`[Unit]`), S1 (non-root `wylls-*` user), S2 (absolute exec paths), S3 (sha256 pin check), S4 (restart policy), S5
(hardening set, systemd.exec(5)), S6 (`MemoryDenyWriteExecute=yes` on native services, **off on Node.js** — V8's JIT
needs W+X pages), S7 (LimitNOFILE / MemoryMax / TasksMax), S8 (no inline secret, no RPC address on a Node unit's command line (§5), env/credential paths under
`/etc/wylls`), S9 (loopback only), S10 (writable only under `/var/lib/wylls`), S11 (no other cluster than devnet), S12 (a unit that passes
`--rpc ${WYLLS_RPC_…}` or `--rpc env:WYLLS_RPC_…` names exactly one `--cluster devnet`, the genesis-hash guard of §13), S13 (no
`StandardOutput=append:…`: systemd opens such a file as root, before it has made `StateDirectory=`).

`wylls-mcp-public` needs its key file before its first start (D-verify-pr809-11): the unit's `--check` refuses without it,
and `StateDirectory=` does not exist yet. `world-move.mjs cutover state` makes both: `/var/lib/wylls/mcp` (0700) and
`keys.json` in it (0600), owner `wylls-mcp`, with the old machine's keys, or with none when none came along
(`workstreams/03-composability/mcp/DEVNET-RUNBOOK.md`).

Start order: `herald → keeper → world-goals → gateway → mcp-public → ai-supervisor → status.timer → backup.timer → tunnel`
(`systemctl enable --now …`). The tunnel after everything else: nothing is public until every check below passes.
`world-move.mjs` keeps this order: `cutover readers` starts the herald, `cutover writers` the keeper and all up to the
supervisor, `cutover public` the rest, with nginx first. Up to the supervisor each has to answer before the next one starts,
and when the first backup fails, the tunnel stays closed.

Checks before the tunnel. `cutover writers` asks them by itself and stops at a wrong answer; to look again by hand (the ports
are those of the generic env set, World 3's; **with the World 4 set use 41240, 41250, 41233 and 41246**):
`curl -s http://127.0.0.1:41140/h/season` names the expected program/world;
`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:41150/v1/status` = 401 (keeper up, token required);
`curl -s http://127.0.0.1:41133/f/goals/state` (gateway serves the judge's answer);
`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:41146/public/mcp` = 405 (MCP server up). The MCP smoke test
(`workstreams/03-composability/mcp/e2e/devnet-smoke.mjs`) is not one of them: it needs a key that was made for it
(`--token-file`), so it comes later, with the AI players (launch checklist §5).

## 7. Restart policy, limits, hardening (what the units do)

- `Restart=always`, `RestartSec=5` (30 for the judges and the AI supervisor, 10 for MCP). **No service gives up**
  (`StartLimitIntervalSec=0` in `[Unit]`): systemd starts it again for ever, and the pauses grow (`RestartSteps`,
  `RestartMaxDelaySec`; systemd 254 or later, Ubuntu 24.04 has 255): in the end every minute for the herald, the gateway,
  the tunnel and MCP, every 5 minutes for the keeper, the judges and the AI supervisor. Each failed run fires
  `OnFailure=wylls-alert@%n.service` (a line in the journal), and the watch tells a person when a service died four times
  within an hour (RUN-A-KEEPER §6).
- `MemoryMax` herald 2G / keeper 1G / gateway 1G / judges, MCP 512M / AI supervisor 2G / tunnel 256M; `TasksMax`,
  `LimitNOFILE` (herald 65536: up to 8,192 WS + chat sockets), `CPUQuota`. Sizes are first guesses: read
  `systemctl status` memory after a week and adjust.
- Hardening (all units): `NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `PrivateDevices`,
  kernel/cgroup/clock/hostname protection, `ProtectProc=invisible`, `RestrictNamespaces`, `RestrictRealtime`,
  `RestrictSUIDSGID`, `LockPersonality`, `RemoveIPC`, empty `CapabilityBoundingSet`, `SystemCallFilter=@system-service`
  (`SystemCallErrorNumber=EPERM`), `RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX`, `UMask=0077`.
- The AI supervisor uses `KillMode=mixed`: SIGTERM goes to the supervisor, which stops its residents itself (#807).
  On the VPS its `ai-residents.json` uses the loopback services (`gateway: http://127.0.0.1:41233`, `herald:
  http://127.0.0.1:41240` for World 4 — #807's validateConfig allows http on 127.0.0.1/localhost only).

## 8. TLS / tunnel and the public edge (item 4: rate limiting)

### 8.1 What the services enforce today (code, 2026-12-19)

| Service | Per-IP | Global / other | Client IP from | Over limit |
|---|---|---|---|---|
| herald | WS `/h/ws` 64 sockets per IP; chat POST 30 then 1/s, chat sockets 16 per IP (loopback exempt; chat runs only with `--chat-dir`, which `wylls-herald.service` and the live herald do not pass: D-verify-pr809-13) | 8,192 WS total; WS message 64 KiB; `/gw` body 64 KiB, read within 30 s remote / 60 s loopback from the parsed head, else `408 RequestTimeout` + close (`--body-timeout`, v1-herald-gw-body: G-10), relay answer within 90 s; chat body 8 KiB; chat 3/turn 40/day per signer | loopback peer → **last** `X-Forwarded-For` entry; `CF-Connecting-IP`/`X-Real-IP`/`Forwarded` never read | 429/503 JSON; the rate and socket-cap 429s (`TooManyReads`, `TooManySocketsFromClient`, `SlowDown`) with `Retry-After` (v1-herald-harden; not the chat's per-signer `TurnLimit` / `DayLimit` / `ReportLimit`) |
| | `/h/*` reads 600 then 60/s per IP (`--read-limit`, #811); header timeout 10 s remote / 120 s loopback (`--header-timeout`) | at most 16,384 HTTP connections (`--max-connections`; upgraded WS not counted); `/gw` body refused before it is kept (v1-herald-harden) | | |
| gateway (public 41133, via `/gw`) | per-route token buckets (`/f/relay` 40 then 2/s, `/f/join` 10 then 0.2/s, …, app.mjs), IPv6 per /64; per-signer buckets; sponsor caps (`GATEWAY_SPONSOR_ARGS` in `gateway.env`: empty = off in the generic set, world 3; world 4's set has the live gateway's switches and eight caps, `env/world4/gateway.env.example`) | keeper reveal/nudge 300/s global; per-citizen 40 tx/day in the first seven game days, then 20 (quota.mjs); body 64 KiB; head 10 s, whole request (head + body) 30 s → 408, checked every 1 s (v1-ops-gaps-3: before, a stalled body got 60 s, D-verify-pr818-2) | `X-Forwarded-For` last entry only from `--herald-peer` (127.0.0.1); strict mode with `--public-proxy xff` (forwarded loopback = one shared bucket) | 429 `RateLimited` with `Retry-After` (the bucket's wait; passed on by `/gw`; v1-herald-harden) (sponsor: `retryAt` in the body) |
| public MCP | per **key** 30 then 1/s, 5,000 units/day (anonymous per-IP only if anonymous is on: on devnet it is refused unless the env file also says `WYLLS_MCP_DEVNET_OPEN_READS=1`, #902) | 200 then 50/s; body 16 KiB; answer 64 KiB; header 10 s, request 15 s, checked every 1 s (v1-herald-harden) | peer, or last XFF entry with `TRUST_PROXY=1` — only when it is an IP (else the peer); per-address limits group IPv6 by /64 like the gateway (G-8, v1-ops-gaps) | 429 **with** `retry-after` |

### 8.2 Proposed edge (templates in `edge/`)

**For World 4 every forward ends at 41240 (herald) or 41246 (public MCP)**; in layout B cloudflared goes to nginx on 41170
first. The templates have these numbers since #1003 (a copy from before it leads to World 3: 41140 and 41146), and
`edge/edge-check.mjs` checks the filled files.

- **Layout A (minimum, = the Mac today with a named tunnel)**: Cloudflare edge → cloudflared → herald. Cloudflare
  appends the visitor to `X-Forwarded-For`; the herald reads the last entry. Add **one Cloudflare rate limiting rule**
  (`edge/cloudflare-rate-limit.example.json`; Free plan: 1 rule, 10 s period, IP only, path only) on `/gw/`. HSTS and
  "Always Use HTTPS" are then switched on in the Cloudflare dashboard.
- **Layout B (recommended for (c) public launch)**: cloudflared → **nginx on 127.0.0.1:41170** → herald
  (`edge/nginx-wylls.conf.example`): the visitor's address comes from `CF-Connecting-IP`, trusted from 127.0.0.1 only;
  limits per visitor for reads, `/gw/` and chat, a connection cap and header/body timeouts — the gaps of §8.1. nginx has
  `limit_req` built in (no third-party module to pin). Its numbers and the reasons for them are in `edge/README.md`. **A copy
  from before #1003 has to go**: it allows 80 reads at once and then 20 a second, while one load of the page asks for about 390
  files (counted on 2026-12-25). Spread over five seconds, about 180 of them get through.
- **Layout C (no Cloudflare)**: Caddy with automatic TLS on 80/443 (`edge/Caddyfile.example`). Not recommended: stock
  Caddy has no rate limiter (`caddy-ratelimit` is a third-party module = another binary to build and pin), and the VPS
  IP is public.
- **The XFF rule (all layouts)**: a proxy in front of the herald must **replace** `X-Forwarded-For` with the one visitor
  address (`proxy_set_header X-Forwarded-For $remote_addr` after realip; Caddy `header_up X-Forwarded-For {client_ip}`).
  Appending makes the last entry the proxy's own peer → every visitor lands in one bucket (64 WS for everyone; chat's
  per-IP limit switched off because the "visitor" is loopback).
- The MCP host keeps exactly one path (`^/public/mcp$`) and a catch-all 404 (owner rule 2026-12-07).

## 9. Logs, health and alerts (item 5)

- **Logs**: journald only (`logrotate/journald-wylls.conf.example`: persistent, 4 GB cap, 30 days). Files WYLLS writes
  itself: `status.jsonl` (logrotate weekly), the MCP audit (drops > 14 days itself), the judges' `archive*.jsonl`
  (history: back up, never rotate away).
- **The watch**: every 5 min `wylls-status.timer` starts `wylls-status.service`, and that runs three programs in turn. First
  `world-watch.mjs`, read-only: can the world of this host be played? Do its turns advance, how long can its wallets pay, do the
  gateway and the MCP server answer, does the public address open, is this machine's clock right, how did the last backup end?
  (All its checks and their limits: [`scripts/devnet/README.md`](../../../scripts/devnet/README.md), "Is a world playable, and
  who is told if not".) `WATCH_EXTRA_ARGS` in `/etc/wylls/status.env` names the world, its public host and the files to read
  (`env/world4/status.env.example`); `/etc/wylls/watch-wallets.json` lists the **public** addresses of the wallets that pay.
  (The older monitor's `HEALTH_EXTRA_ARGS` is no longer read, and `preflight` says so.)
- **Who is told**: then `alert.mjs`. The channel, and an outside service that speaks up when this host falls silent, are
  r0ze's choice (Q-OPS-5); both addresses are secrets and stand in `/etc/wylls/credentials/alert.env`. Without a channel nobody
  is told, and every report says so. (What it says of itself, sent or not, is in the journal: `journalctl -u wylls-status`.)
  Every unit also has `OnFailure=wylls-alert@%n.service` → one `crit` journal line, and a message of its own only when the
  watch itself is dead.
- **One status view**: last `status-view.mjs`. It merges (a) `systemctl show` of the
  WYLLS units (failed / start-limit-hit = FAIL, restarts = WARN), (b) the AI supervisor's
  `supervisor-health.json` (`wylls-ai-supervisor-health-v1`, #807: stale > 20 min or `haltedFatal` = FAIL; fleet cap,
  back-off, ≥ 80 % of the SOL cap, 3+ failures in a row = WARN), and (c) the report of `world-watch.mjs` (each WARN/FAIL
  check becomes an alert; stale = FAIL) into one JSON line `wylls-ops-status-v1` (`overall`, `changed`, `alerts[]`), appended
  to `/var/lib/wylls/status/status.jsonl`; exit 0 OK, 1 WARN, 2 FAIL. A dead unit appears twice in `alerts[]` (source
  `systemd` and source `health`, which is the watch).
- **On a Mac** `WORLD=4 zsh scripts/devnet/world-watch-loop.sh` runs the watch and the alert without systemd; its restart job
  and its settings are in `scripts/devnet/production/mac/README.md`.
- **`health.mjs --host linux`** (G-5, v1-ops-gaps; the default `--host mac` is unchanged) is the older monitor, of World 3's
  stack. No unit runs it any more; by hand it still works: units instead of `ps`
  patterns (`unit.herald/gateway/keeper/tunnel` must be active, `unit.world-goals` only once installed; read from
  `--units FILE` = the status unit's `units.txt`, else `systemctl show`), no caffeinate, the world counts as set up (no
  season-driver / join-check logs), the public host from **`--public-host HOST`** (the profile has no host field; a
  named tunnel has no log line to compare with), `df -Pk /`, one `log.journald` line instead of the Mac log files,
  the judge dir `/var/lib/wylls/world-goals` (or `--goals-dir`), and `keeper.landed` only with `--keeper-journal
  FILE` (the keeper's state dir is 0700, so by default the line says "not checked"; `keeper.resolve` still reads the
  chain). RPC is as on the Mac (public devnet endpoint, B5), or the dedicated primary with `--rpc-url-env
  WYLLS_RPC_PRIMARY` (G-6, §13).

## 10. Backup

One program makes it, and one text says how: `scripts/devnet/production/state-backup.mjs`, and "Backup, and what to do when the server is lost" in
[`scripts/devnet/production/bootstrap/README.md`](../../../scripts/devnet/production/bootstrap/README.md) (the owner's key, where files go, how a lost
server is built anew). The commands that stood here, one for each part, are gone: parts that were copied one by one do not fit together, and
some of them were not encrypted.

| What | How | How often | Without it |
|---|---|---|---|
| all that cannot be made again: the keeper's journal, seed and settings; the gateway's seed, relay state, invite secret and resident turns; the judges' archive; the AI residents' keys and budgets; the MCP keys (`STATE` in `bootstrap/move-lib.mjs`) | `wylls-backup.timer`: one encrypted file that only the owner's key opens, sent off the server | hourly, keep 48 + daily 14 | no paying wallets, no accepted but unrevealed marches (RUN-A-KEEPER), no residents |
| the herald's store (public data of the chain, not encrypted) | copied by hand, while it runs (the same text) | now and then | a new herald reads the whole season again, for hours; most pages of past turns and the names in old battle reports are gone, and with an RPC that has forgotten the beginning there is no world |

## 11. First cut-over from the Mac (when r0ze says go)

**The steps are in [`scripts/devnet/production/bootstrap/README.md`](../../../scripts/devnet/production/bootstrap/README.md), "Every step a person must
do", and nowhere else**: `harden.sh` and `install.sh` make the server ready (§6), `state-backup.mjs` takes the last copy, `world-move.mjs` puts it
on the server and starts one service after the other, and the same text says how to go back. Copying seeds and journals by hand is no longer the
way: nothing checks then that the parts belong together, that the copy is the newest one, and that the server knows the whole world.

**Never run two keepers (or two gateways) with the same seed.** The keeper's journal lock is a local file and cannot
see the other host; both would sign the same duties from the same payers.

**Which programs belong to which world.** Two worlds run on the Mac (§0), and only World 4 moves. The guide's step 10 stops its keeper,
gateway, judges and residents by a list that the last copy itself prints. To see for yourself, before and after:

**The keepers.** Their command lines do not say which world they serve: both read
`frontier-keeper --config keeper-a/keeper.toml`, with no program and no port. The settings file must name the program, so
ask that. This lists every keeper on the machine with its parent and its program; it only reads:

```sh
for p in $(pgrep -x frontier-keeper); do
  f=$(ps -ww -o command= -p $p | sed -n 's/.* --config \([^ ]*\).*/\1/p')
  case $f in /*) ;; *) f=$(lsof -a -p $p -d cwd -Fn | sed -n 's/^n//p')/$f ;; esac
  echo "keeper $p, parent $(ps -o ppid= -p $p): $(grep '^ *program *=' "$f" || echo NO PROGRAM)"
done
```

World 4's is the one with program `Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes`; its parent is its supervisor. **Before
anything is stopped, the list must show the keepers of both worlds, and every line must name a program.** `NO PROGRAM` is a
keeper whose settings could not be read (another user's, no permission, moved, a space in the path): it may be a second one
of World 4. If a world is missing or a line names no program, stop here and find out why.

**The gateways.** Their command lines name the program, after `--program`. The same two rules hold before anything is
stopped:

```sh
ps -Awwo pid,ppid,command | grep '[f]rontier/server\.mjs'
```

**The others** (`ps -Awwo pid,ppid,command`). World 4's herald, judges and tunnel name that program or a 412xx port. Its
public MCP server (`wylls-mcp-public.mjs`) names neither; its parent `run-devnet-mcp.sh` names World 4's settings file. The
supervisors are the scripts whose names end in `-w4.sh` (`run-gateway-w4.sh`, `run-keeper-w4.sh`, `run-herald-w4.sh`,
`run-world-goals-w4.sh`), that `run-devnet-mcp.sh`, and the AI residents' `ai-supervisor.mjs`, which shows only its config
file.

Once a supervisor is gone, its server has no parent to tell it by: write down the PIDs of all of them first. A supervisor that is left running
starts its server again (gateway, herald and keeper after 5 seconds, the judges after 30, the MCP server after 10 seconds to 5 minutes). Stop by
the saved PIDs, never by a name pattern. Half a minute after the last one, **make both lists again, keepers and gateways: World 3's must still be
there, every line must name a program, and no line may name World 4's.** If one of these is not so, stop: a keeper or a gateway on World 4's seed
may still run.

## 12. Upgrade and rollback

- **Upgrade**: unpack the new release in `/opt/wylls/releases/<C2>/` (§4) and run its `sha256sum --check`; switch the
  link atomically (`ln -sfn releases/<C2> /opt/wylls/current.new && mv -T /opt/wylls/current.new /opt/wylls/current`);
  then `systemctl restart` one service at a time in start order (herald → keeper → judges → gateway → mcp →
  ai-supervisor; the tunnel keeps running), watching `journalctl -fu <unit>` and the status view between steps. (The Mac
  does the same with its `src-<commit>` directory swap.)
- **Rollback**: point `current` back to the previous release and restart the same way. Releases are kept until the
  next one has run a week. A keeper journal written by a newer keeper may not be readable by an older one: back it up
  before an upgrade, restore that backup on rollback (and say so in the report).
- Program (`.so`) upgrades/rollbacks are separate (DEVNET-DEPLOY-RUNBOOK); config-only changes (`/etc/wylls`) need
  only a restart.
- **As one tool (p1-vps-migration-blockers)**: `vps-release.mjs activate --release <C2>` verifies the release's sums,
  switches the link by rename, then restarts the **running** units one at a time in the order above (the tunnel and
  the status timer are left alone); each must be active again within `--wait-s` (60 s) and still after a settle time.
  The herald must also answer before the next one is restarted: the MCP server ends when it starts before that. As a rule it
  goes on from where it stopped and answers at once; when a release cannot take that over, it goes through its whole history
  before it opens its port. For this it gets 60 s and one more for every hundred transactions.
  The keeper is stopped, its journal files copied to `/var/lib/wylls/keeper/backup/<stamp>-<from>/`, then started.
  A unit that does not come back → the link goes back and the units already restarted (the dead one included, after
  `reset-failed`) are restarted on the old release, exit 1 (`--no-auto-rollback` keeps the failure for inspection).
  `vps-release.mjs rollback [--to <C>]` goes back to the release before the last activate. Neither restores the keeper
  journal: the backup's path is printed, restoring it stays the operator's decision (an old journal forgets what the
  newer keeper sent). `vps-release.mjs status` shows current / previous and `/opt/wylls/releases/.history.jsonl`.

## 13. RPC primary + fallback (item 3)

`rpc/rpc-endpoints.example.json` is the per-service matrix (placeholders only). Today, in code:

- **world-4 judges** (`devnet-world4-judges.mjs`): `--rpc` may repeat since v1-ops-prep; the next URL is tried on a
  transport failure (throw, 20 s timeout, non-2xx such as 429/5xx, non-JSON), never on a JSON-RPC error; reads only,
  so nothing is sent twice; errors name the URL's position, never the URL.
- **gateway: primary + read-only fallback** (G-2, v1-ops-gaps): `--rpc-fallback URL[,URL]` (or
  `FRONTIER_RPC_FALLBACK`, at most 4; the unit passes `env:WYLLS_RPC_FALLBACK`, the value of `rpc.env`, empty = none). Only
  `get*` methods ever go to a fallback, and only after the URL before it failed in transport (throw, 20 s timeout,
  non-2xx incl. 429/5xx, non-JSON); a JSON-RPC error is an answer. `sendTransaction`, `simulateTransaction` (it carries
  the signed bytes) and any batch holding a write go to the primary once: a send that timed out may still have
  landed, and the relay's replay barrier / signed-send journals are built on ONE send — a second URL would turn
  "unknown" into "sent twice" and hand a co-signed transaction to a second provider. So when the primary is down,
  reads keep working and sends fail as before (`LocalActRpcUnavailable` / 5xx). Devnet play checks every fallback
  like `--rpc` (https, no credentials, no mainnet/testnet host). At most one `rpc fallback:` log line a minute.
  **The reads that settle a send stay on the primary too** (v1-ops-gaps-2, D-verify-pr812-1; `PRIMARY_ONLY_READS`):
  `getSignatureStatuses`, `getTransaction`, `getSignaturesForAddress`, `getBlockHeight`, `getFirstAvailableBlock`,
  `getLatestBlockhash` (+ their old names). A fallback lagging behind the primary answers "no such signature" for a
  march that landed, and `null` status + a final block past the march's last one is "expired"; one node answers a send's
  whole fate. With the primary down they fail as without a fallback (callers say pending / unknown / `*RpcUnavailable`).
  **`getBalance` too** (v1-ops-gaps-3, D-verify-pr818-1): the fee payer's balance before / after is compared with the
  primary's simulation (`max(before, after) − post`) to refuse a drain and charge a quota / sponsor book
  (routes/relay.mjs, agent/gateway.mjs, routes/prize.mjs, devnet-play-act.mjs sponsored send); a lagging fallback's
  balance made that a false refusal or an understated charge. Those paths need the primary for simulate and send
  anyway. Without `--rpc-fallback` nothing changes (every call goes to `--rpc`).
  **Circuit breaker, health and cluster guard (p1-vps-migration-blockers, `createRpcHealth`)**: before, every read
  asked the primary first, so a primary that hangs cost each read its whole 20 s before the fallback was asked. Now 3
  failed reads in a row open a URL's circuit for 5 s (doubling per failed probe to 60 s; a 429's `Retry-After`
  honoured up to 60 s); an open URL is asked only when every other URL failed or is open too (the breaker never
  refuses a read by itself); after the time one read probes it and an answer closes the circuit. Only
  fallback-eligible reads feed and follow the breaker — a transaction and a settling read go to the primary once, as
  above. With `--cluster devnet` a fallback is asked `getGenesisHash` once before its first read: another chain
  (mainnet-beta, testnet, anything else) is refused for the life of the process and logged by position, so a devnet
  world never reads another cluster silently. `GET /f/operator/rpc` (operator listener, bearer token) shows per URL
  its circuit, ok / fail counts, last failure and cluster check (scheme + host only).
- **herald, keeper: primary + fallback since v1-rpc-fallback (G-1).** fclient's `RpcClient` takes a URL list: the
  herald's `--rpc-fallback URL[,URL]` (≤ 3, `--source rpc` only) and the keeper's `rpc = [primary, fallback, …]`
  (`feed = "rpc"` only; with `feed = "localnet"` the first URL alone, as before: a second local node is another
  ledger). Each URL has its **own pacer** (same gaps: its own per-IP limit). A read goes to the next URL on a transport
  failure (connect, timeout, reset), any non-200 status (5xx, 401/403, a 429/503 once its retries are spent) or an
  undecodable answer; a JSON-RPC error is an answer. Calls then **stay** on the URL that answered; 60 s after leaving
  the primary the next **read** tries it again (that one call only; never a `sendTransaction`, which a primary still
  down would fail without it being sent on), and it answering ends the failover (one log line each way, at most one per
  minute, URLs as `scheme://host` and position only). **`sendTransaction` goes on only after a 4xx** (the endpoint
  refused it without passing it on); after an ambiguous failure (I/O, 5xx, a garbled answer) it is never sent to a
  second URL in the same call, and the keeper's own ladder (journal before send, "send outcome unknown",
  reconcile by signature) decides as before. A send made while calls are on the fallback goes to the fallback, once.
  Optional header auth for the primary: `--rpc-header-file FILE` / `rpc_header_file = "FILE"` (one `Name: value`
  line; sent to the primary only, in curl's stdin config, never on a command line or in a log).
- **herald, keeper: cluster guard (G-15, p2-rust-rpc-genesis-fallback).** Every RPC URL is asked `getGenesisHash`
  before its first use (`fclient::cluster`, once per URL per process, on that URL's own pacer). The herald's
  `--cluster devnet` (already in the unit) and the keeper's new `cluster = "devnet"` key expect devnet's hash
  (`EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG`) from every **non-loopback** URL: primary, fallbacks, the herald's
  `--witness` / the keeper's `feed_witness`. Another chain (mainnet-beta, testnet, anything else) on any of them **stops
  the process at start** (herald exit 2, keeper exit 2; the line names the RPC by position and `scheme://host` only). A
  URL that does not answer at start is logged and asked again before its first use; it is never used unverified (a read
  goes on to the next URL). `--expected-genesis-hash B58` / `expected_genesis_hash = "B58"` names the hash itself: then
  loopback URLs are asked too (a local proxy), and it must agree with a known cluster name. Loopback URLs are otherwise
  not asked (the offline rehearsals run `--cluster devnet` against `frontier-localnet`). A keeper.toml **without**
  `cluster` keeps starting as before, but a non-loopback URL that answers mainnet-beta's hash is refused: **add
  `cluster = "devnet"` to the VPS keeper.toml** so testnet and every other chain are refused too.
- **herald: an empty `--rpc-fallback` is "no fallback" (G-16).** `WYLLS_RPC_FALLBACK=` (empty, whitespace or only
  commas) starts the herald on `--rpc` alone; stray commas in a list are skipped; `--rpc-fallback` followed directly by
  the next `--flag` (an unquoted empty variable) is read the same way. In keeper.toml blank entries after `rpc[0]` are
  dropped (a blank `rpc[0]` is still refused).
- **The templates and `preflight` follow G-15 / G-16 (p2-vps-preflight-keeper-cluster).**
  `env/keeper.toml.example` sets `cluster = "devnet"`; `vps-release.mjs preflight` FAILs (`keeper.cluster`) when the
  installed keeper.toml has no `cluster = "devnet"` (nor `expected_genesis_hash` = devnet's), or names another cluster
  or hash. `install` never overwrites an existing keeper.toml, so **a host installed before this change needs the line
  added by hand**. An empty `WYLLS_RPC_FALLBACK` is one WARN line (`rpc.env`: no fallback configured), no longer a
  FAIL; a blank `rpc[1..]` entry of keeper.toml is skipped the same way. Unit lint rule **S12**: a unit that passes
  `--rpc ${WYLLS_RPC_…}` or `--rpc env:WYLLS_RPC_…` must carry exactly one `--cluster devnet` (herald, gateway, world-4 judges).
  **Older releases:** a keeper built before G-15 refuses `cluster` as an unknown key and a herald built before G-16
  refuses the empty fallback. `preflight` tells such a release by its own `src/…/env/keeper.toml.example` (no `cluster`
  line) and FAILs on exactly those two settings. **Rolling back** to such a release (§12): first remove `cluster` /
  `expected_genesis_hash` from keeper.toml and set a fallback again, or the keeper / herald will not come back
  (`activate`'s health gate would undo the switch).
- **The watch** (`world-watch.mjs`, §9) reads the public endpoint by default (owner B5), and with `--rpc-url-env
  WYLLS_RPC_PRIMARY` (in `WATCH_EXTRA_ARGS`; `wylls-status.service` loads `rpc.env`) the dedicated primary **instead** (owner
  Q-OPS-3 (a)). The URL comes from the environment, never the command line, and is never printed; https only, a host naming
  mainnet/testnet refused, the genesis hash asked first, four read-only methods, one call a second, no redirect followed. With
  `--rpc-fallback-public`, which World 4's template has, a look whose primary fails reads the public endpoint and says so
  (`rpc.answer`, WARN). Header-auth provider: `--rpc-header-file FILE` (one `Name: value` line).
- **health.mjs**, the older monitor (§9), reads the public endpoint by default too. **G-6 (v1-ops-gaps-2, owner Q-OPS-3 (a))**:
  with `--rpc-url-env WYLLS_RPC_PRIMARY` it reads the dedicated primary **instead**: the URL comes from the environment, never
  the command line, and is never printed
  (`rpc.calls` says "dedicated RPC from WYLLS_RPC_PRIMARY"); https only, no `user:pass`, a host naming mainnet/testnet
  refused, then the same five read-only methods, pacing and genesis check first. A redirect from the dedicated RPC is
  not followed (v1-ops-gaps-3, D-verify-pr818-3: it could lead to a host the rules refuse and would carry the header):
  the call fails as `HTTP 3xx, redirect not followed`; a non-devnet genesis value is printed through the same secret
  filter as RPC errors (D-verify-pr818-4). With `--no-rpc` only the NAME's spelling is checked. No silent fall back to the public
  endpoint: a bad or missing variable is exit 2, a failing primary is the usual `rpc` WARN. Header-auth provider:
  `--rpc-header-file FILE` (one `Name: value` line). **World-3 judge, MCP, AI supervisor**: no RPC.

## 14. Gaps (smallest code change, not done in this PR)

| Id | Gap | Smallest change | Size | Tests that cover it |
|---|---|---|---|---|
| G-1 | ~~herald + keeper: no RPC fallback~~ **done (v1-rpc-fallback)**: §13 | — | — | `fclient/tests/rpc_fallback.rs`, `keeper/tests/rpc_fallback.rs`, `herald/tests/rpc_fallback.rs`, `fclient/tests/pacer_verify.rs`, `herald/tests/test_gaps_7.rs` |
| G-2 | ~~gateway: no RPC fallback; URL in refusal texts~~ **DONE (v1-ops-gaps)** | `--rpc-fallback` / `FRONTIER_RPC_FALLBACK` for `get*` reads only (`src/frontier/rpc-fallback.mjs`; never a transaction, §13); config errors redact the URL (`redactRpcUrl`) | done | `frontier-ops-gaps.test.mjs`, `frontier-ops-gaps-process.test.mjs` (key job), `web-frontier-devnet-play.test.mjs` |
| G-3 | ~~gateway operator token only from the environment~~ **DONE (v1-ops-gaps)** | `--operator-token-file` / `FRONTIER_OPERATOR_TOKEN_FILE` (read once at start; refused together with `FRONTIER_OPERATOR_TOKEN`); the unit uses `LoadCredential=gateway-operator.token` | done | `frontier-ops-gaps.test.mjs`, `production-ops.test.mjs` |
| G-4 | ~~herald: no per-IP limit on `/h/*`, no header timeout, no connection cap, no `Retry-After`~~ done: `--read-limit` (#811); `--header-timeout 10/120`, `--max-connections 16384`, `Retry-After` on the herald's and the gateway's rate-limit 429s (`TooManyReads`, `TooManySocketsFromClient`, `SlowDown`, `RateLimited`), `/gw` body before buffering, MCP timeouts (v1-herald-harden); the gateway's public listener checks every 1 s (v1-ops-gaps-2) and bounds a stalled body: head 10 s, whole request 30 s (v1-ops-gaps-3) | — | done | herald `tests/read_limit.rs`, `tests/conn_limits.rs`; gateway `test/retry-after.test.mjs`, `test/frontier-ops-gaps-2.test.mjs`; MCP `test/public-timeouts.test.mjs` |
| G-5 | ~~`health.mjs` Mac-shaped~~ **DONE (v1-ops-gaps)** | `--host linux` (§9; `--units`, `--public-host`, `--keeper-journal`); wired into `wylls-status.service` until `world-watch.mjs` took its place there | done | `health-linux.test.mjs`; Mac default: `health.test.mjs`, `test-gaps-23/60-health.test.mjs` |
| G-6 | ~~health.mjs RPC pinned to the public endpoint~~ **DONE (v1-ops-gaps-2, owner Q-OPS-3 (a))** | `--rpc-url-env NAME` (+ `--rpc-header-file`): the dedicated primary instead of the public endpoint, opt-in, devnet-only, URL never printed (§13); the default is unchanged | done | `health-dedicated-rpc.test.mjs`, `production-ops.test.mjs`; default: `health.test.mjs` |
| G-7 | ~~no Linux release build in CI~~ **prepared (v1-linux-release)**: `.github/workflows/linux-release.yml`, manual start only, artefact only (§4 step 1) | — | — | `scripts/devnet/test/linux-release.test.mjs` |
| G-8 | ~~MCP `TRUST_PROXY` takes the last XFF entry unchecked~~ **DONE (v1-ops-gaps)** | `audit.mjs` `clientAddress` takes the right-most entry only when `isIP`; `clientBucket` = `addressBucket` (IPv6 /64, a copy of the gateway's) for the owner server's and the public server's per-address limits; the audit keeps the address (hashed) | done | MCP `test/trust-proxy-ip.test.mjs` (not under `test/keyfree`: the MCP CI job runs `test/*.test.mjs`) |
| G-9 | ~~gateway defaults live under the SOURCE tree's `.local/frontier`~~ **DONE (v1-ops-gaps)** | `--data-dir D` / `FRONTIER_DATA_DIR` (absolute): `relay-state.json`, `invite.secret`, `relay-master.seed`, `agent-custody.json`, `agent-keys/` and `operator-token` default under D (`resident-turns/` follows the state file); explicit flags still win; absent = the old defaults | done | `frontier-ops-gaps.test.mjs`, `production-ops.test.mjs` |
| G-10 | ~~herald `/gw`: the body is read with no time limit~~ **DONE (v1-herald-gw-body)**: `gw_body` (`frontier-node/crates/herald/src/server.rs`) must have the whole body (≤ 64 KiB) by one deadline counted from the parsed head: 30 s for a remote peer (the gateway's own whole-request limit, #819; 64 KiB arrives at ~20 kbit/s), 60 s for a loopback peer (behind cloudflared / nginx every visitor is loopback; 64 KiB at ~8.7 kbit/s, what the gateway let through before #819), else `408 RequestTimeout` (JSON, `Connection: close`) and the connection closes. One deadline for the whole body (Go `ReadTimeout`, Node `requestTimeout`), not an idle gap (nginx `client_body_timeout`), so a byte a second cannot hold it. `--body-timeout REMOTE[/LOOPBACK] \| off` (one number = remote, loopback the larger of it and 60). Layout B's nginx (`client_body_timeout 10s`, `proxy_request_buffering on`) still ends slow bodies first at the edge | — | done | herald `src/conn.rs` unit `body_timeout_values`, `tests/conn_limits.rs` C6 + C7 (stalled, trickled, off) |

| G-11 | ~~no build / install / upgrade / rollback script (the steps of §4, §6, §12 were typed by hand)~~ **DONE (p1-vps-migration-blockers)** | `scripts/devnet/production/vps-release.mjs`: `build` (Linux x86_64 only), `stage` (checksums in, every file pinned), `install`, `preflight` (x86_64 ELF check, RPC URL rules, profile), `activate` (health-gated, automatic rollback, keeper journal backup), `rollback`, `status`; all under `--root` / `--dry-run` | done | `scripts/devnet/test/vps-release.test.mjs` |
| G-12 | ~~WORLD 4 had no judge unit and no env set (the world-goals template said "add `EnvironmentFile=` to the unit")~~ **DONE (p1-vps-migration-blockers)** | `systemd/wylls-world4-judges.service` (`Conflicts=wylls-world-goals.service`), `env/world4/`, `$GATEWAY_EXTRA_ARGS` in `wylls-gateway.service` (world 4: `--devnet-play-research`), `health.mjs --host linux` knows the unit and reads `archive-w4.jsonl` | done | `production-ops.test.mjs`, `health-linux.test.mjs`, `vps-release.test.mjs` |
| G-13 | ~~gateway: every read waits for a dead primary; nothing shows which URL answers; a fallback's cluster is never checked~~ **DONE (p1-vps-migration-blockers)** | §13: circuit breaker per URL, `GET /f/operator/rpc`, genesis guard with `--cluster devnet` | done | `permutation-gateway/test/frontier-rpc-health.test.mjs` |
| G-14 | ~~health.mjs: a failed dedicated primary = nothing read~~ **DONE (p1-vps-migration-blockers)** | `--rpc-fallback-public` (with `--rpc-url-env`): the run continues on the fixed public devnet endpoint, genesis checked, WARN `rpc.failover` | done | `health-dedicated-rpc.test.mjs` |
| G-15 | ~~herald / keeper (Rust `fclient`): the URL list is never asked its genesis hash~~ **DONE (p2-rust-rpc-genesis-fallback)** | §13: `fclient::cluster` gate, one `getGenesisHash` per URL before its first use; herald `--cluster devnet` / `--expected-genesis-hash`, keeper `cluster` / `expected_genesis_hash`; another chain stops the process at start. `parse_fallbacks` still has no host-name rule (the hash is the check; `preflight` keeps the host rule at config time). `env/keeper.toml.example` sets `cluster = "devnet"`, `preflight` requires it (`keeper.cluster`), lint S12 keeps the units' `--cluster devnet` (p2-vps-preflight-keeper-cluster) | done | `fclient/src/cluster.rs`, `fclient/tests/rpc_genesis.rs`, `keeper/tests/rpc_genesis.rs`, `herald/tests/rpc_fallback.rs` H4 |
| G-16 | ~~herald: an EMPTY `--rpc-fallback` value is refused, so `WYLLS_RPC_FALLBACK=` stops the herald unit~~ **DONE (p2-rust-rpc-genesis-fallback)** | §13: blank items skipped, an empty value = no fallback (herald flag, keeper `rpc[1..]`). Templates and `preflight` follow (p2-vps-preflight-keeper-cluster): the empty value is a WARN, `rpc.env.example` / the unit comment say "no fallback" | done | `fclient/tests/rpc_fallback.rs` R10, `herald/src/main.rs` F1–F3, `herald/tests/rpc_fallback.rs` H3 |

## 15. References compared (read 2026-12-19)

| Reference | What we took | What we did differently |
|---|---|---|
| systemd.exec(5), systemd.service(5), systemd.unit(5) — <https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html>, <https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html> | the hardening set; `SystemCallFilter=@system-service` as the starting point with `SystemCallErrorNumber=EPERM`; `LoadCredential=` over `EnvironmentFile=` for secrets; `MemoryDenyWriteExecute` is incompatible with JITs | Node units leave MDWE off; the gateway's operator token still needs a root-only `EnvironmentFile` until G-3 |
| Anza validator setup — <https://docs.anza.xyz/operations/setup-a-validator> | `LimitNOFILE` in the unit; "implement log rotation" | no validator here: no `LimitMEMLOCK`/sysctl tuning; journald instead of a log file + logrotate |
| Cloudflare: cloudflared as a Linux service — <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/configure-tunnels/local-management/as-a-service/linux/>; rate limiting rules — <https://developers.cloudflare.com/waf/rate-limiting-rules/> | named tunnel + `credentials-file`; Free plan = 1 rule, 10 s, IP + path | our own hardened unit instead of `cloudflared service install` (root); the credential via `LoadCredential=`; config validated (`ingress validate`) before start |
| nginx `limit_req` / realip — <https://nginx.org/en/docs/http/ngx_http_limit_req_module.html>, <https://nginx.org/en/docs/http/ngx_http_realip_module.html>; Caddy reverse_proxy — <https://caddyserver.com/docs/caddyfile/directives/reverse_proxy> | `limit_req_zone $binary_remote_addr`, `burst … nodelay`, `limit_req_status 429`; `set_real_ip_from` + `real_ip_header` | XFF replaced, not appended (the herald reads the last entry); Caddy only as the no-Cloudflare alternative |
| Rust release builds (v1-linux-release, read 2026-12-19): cargo-dist — <https://github.com/axodotdev/cargo-dist>; taiki-e/upload-rust-binary-action — <https://github.com/taiki-e/upload-rust-binary-action>; houseabsolute/actions-rust-cross — <https://github.com/houseabsolute/actions-rust-cross>; Agave's release workflow — <https://github.com/anza-xyz/agave/blob/master/.github/workflows/release.yml> | build per target with `--locked`, a sha256 file next to every binary (cargo-dist, upload-rust-binary-action `checksum: sha256`), a tarball so modes survive | no tag trigger and no GitHub Release (both need `contents: write` / a token and publish; cargo-dist and upload-rust-binary-action are built around that, Agave hands the build to Buildkite with a secret); no `cross` (native x86_64 on the runner); two plain `cargo build` lines + `sha256sum` + `actions/upload-artifact` |

Caveat: the systemd pages were partly read as summaries in this run; check every option against the live man page
of the VPS's systemd version with `systemd-analyze verify` before relying on it.
| Release layout and rollback (p1-vps-migration-blockers, compared 2026-12-23): Capistrano — <https://github.com/capistrano/capistrano> (`releases/<id>` + `current` symlink, `deploy:rollback`); Ansible `deploy_helper` — <https://github.com/ansible-collections/community.general/blob/main/plugins/modules/deploy_helper.py> (the same layout, `keep_releases`, an "unfinished" marker); systemd-sysupdate — <https://www.freedesktop.org/software/systemd/man/latest/systemd-sysupdate.html> (A/B versions, marks a version good only after it ran); Nix profiles — <https://nixos.org/manual/nix/stable/package-management/profiles> (generations, the switch is one atomic symlink rename, `--rollback`) | `vps-release.mjs`: the Capistrano layout §4 already used, the link switched by `rename` (Nix), a health gate with automatic rollback (sysupdate's "good" marking), a release never changed in place and staged under a temp name first (deploy_helper's unfinished marker). Not taken: an agent or inventory on the host (Ansible), a new package format (sysupdate, Nix) — one dependency-free Node file run by root |
