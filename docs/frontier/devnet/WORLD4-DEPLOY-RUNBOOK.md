# World 4 deploy runbook (devnet; for the follow-up deploy task)

> **要約（日本語）**
>
> world 4 を devnet に出す次の作業の手順書です。このページの作業（world4-build, 2026-12-18）では devnet に一度も
> つないでいません。中身は main ＋ F 倍率の直し（Q-BH7-1 a。Season の pacing バイトで world ごとに切り替え、
> world 4 だけ ×1.0）で、devnet 用 `.so` は **3,610,880 B**、sha256 `316a560d…b1ce`（2 回 build して同じ）。
> world 3 の 6,783 取引をこの `.so` で再実行しても**違いは 0 件**。**新しい program id**（Q-W4B-1 a）に置き、
> world 3（`GGFRJr9d…`、keeper A、41130/41133/41140/41150）には触りません（Q-W4B-5 a）。必要な SOL は
> 5,080 lamports/byte で **deploy 約 22.97 SOL ＋ world 作成 57.14 SOL ＋ keeper A / relay の財布 約 13 SOL**。
> 研究（時代 2/3 V2）は program に入っていますが、devnet ではまだ誰も送れません（§7、Q-W4BLD-1）。

Status: **not run.** Every step below needs r0ze's go for that exact step (deploy, announce, create, keeper start,
public URL). Nothing here was sent to devnet by world4-build. Numbers are measured locally unless marked otherwise.
Evidence: `~/Projects/wylls-grok-state/evidence/world4-build/`. Background: `WORLD4-DRYRUN.md` (dry run),
`NEW-WORLD-RUNBOOK.md` (how world 3 was made; the same steps, a second time, on a second program).

## 0. What world 4 is

| | world 3 (running, untouched) | world 4 (this runbook) |
|---|---|---|
| program | `GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr` | a **new** id (r0ze makes the keypair, §2) |
| `.so` | 245ce1ab… (main 169dd9f2a) | **316a560d…b1ce**, 3,610,880 B, program_hash 9a56020d…14ae, max_len 4,513,792 |
| season id / preset | 3 / `S1_DEVNET_TERRITORY` (params 50edfaaa…) | 4 / `S1_DEVNET_TERRITORY_FAST` (params **43239272…092d**) |
| rules added | — | A pacing (#279), B research + eras 2/3 V2 switch (#375, #507–#535), C F ×1.0 on arrivals that stay (Q-BH7-1 a; `clash_model::ArrivalHold`: only in a Season whose `pacing` byte is ≥ 1) |
| not in it | — | ⑪ ext lane (#560), ⑥, ②⑨⑩ coexist (lib.rs refuses them in devnet-playable; a later world, Q-W4DR-1 b); the prize program (Q-W4B-8 b) |
| profile | `scripts/devnet/devnet-new-world-profile.json` | `scripts/devnet/devnet-world4-profile.json` |
| services (loopback) | herald 41140, gateway 41130 / 41133, keeper A 41150 | **proposed** herald 41240, gateway 41230 / 41233, keeper A 41250 |

Why a new program id: r0ze's Q-W4B-1 (a). (The world-4 `.so` re-executes world 3's 6,783 archived transactions with
**0 differences** because the F fix is gated on the Season's `pacing` byte, 0 in world 3; an ungated build differed on
7 of them, all the F fix 11,000 → 10,000. The gate keeps world 3's verifier and keeper builds valid; the separate id
keeps world 3's program bytes untouched and its research instructions out of world 3.)

## 1. Before anything

1. The world-4 PR merged (CI green, independent verify). Call the merged commit **M**.
2. On a clean checkout of M (`git worktree add <dir> M`), rebuild and compare:
   ```sh
   scripts/build-frontier-devnet-playable-sbf.sh --twice
   #   expect file_sha256 316a560d4efab1070883ef0d23600cfaba425b49db0431a51a759a551161b1ce, so_len 3610880
   ```
   If main moved and the bytes differ, the new sha needs its own verify (world-3 replay, LiteSVM, PW4) and the
   profile's `program.expectedSha256 / expectedProgramHash / expectedSoLen` updated in a PR. **H** = the sha you got.
3. Host binaries from M (one target dir):
   ```sh
   (cd frontier-node && cargo build --release --locked -p stack -p verify -p keeper \
      --features stack/playable-lane,verify/playable-lane,keeper/playable-lane \
      --bin frontier-operator --bin frontier-verify --bin frontier-keeper)
   (cd frontier-node && cargo build --release --locked -p herald \
      --features land-preview,wide-world-experimental,expedition-records-experimental --bin frontier-herald)
   ```
   Copy them to `~/wylls-devnet-run/world4/bin/` (a NEW directory; never overwrite world 3's `bin/`).
4. Offline plan (no network):
   ```sh
   B=~/wylls-devnet-run/world4/bin/frontier-operator
   # with programId still the placeholder the operator refuses; check with a key-less copy as world4-build did:
   #   evidence/world4-build/world4-profile-offline-copy.json (programId = a sha256-derived address, no key)
   $B --profile <copy> --offline   # params hash 43239272c75632e348106933ce488a7ce367236f7a83a59417fae9f0e720092d
                                   # total 10 tx, 57,139,689,040 lamports (57.139689040 SOL) at 5,080
   node scripts/devnet/dry-run.mjs --profile scripts/devnet/devnet-world4-profile.json   # SEND GATE: CLOSED
   ```
5. Read-only devnet checks (B5 type, only with r0ze's OK for that run): the rent rate (`solana rent 4513837`), the
   deployer / authority balances, SIMD-0500 still inactive (an SBPF v2 deploy is refused once it activates).

## 2. The new program keypair **[r0ze]**

Made by r0ze (or in r0ze's presence) on the Mac, **never committed, never printed**:

```sh
solana-keygen new --no-bip39-passphrase -o ~/wylls-devnet-keys/program-world4.json   # the program id
solana-keygen new --no-bip39-passphrase -o ~/wylls-devnet-keys/buffer-world4.json    # resumable buffer
chmod 600 ~/wylls-devnet-keys/program-world4.json ~/wylls-devnet-keys/buffer-world4.json
solana address -k ~/wylls-devnet-keys/program-world4.json    # → the profile's "programId" (a PR, address only)
```

The upgrade authority stays `7sVNs9v5E3Euv5A2aeZEwmzABwc6zhDHskzqo8jz9CbA` (`~/wylls-devnet-keys/authority.json`,
the same as world 3; the profile keeps it). If r0ze wants a separate authority for world 4, that is a new question.
After filling `programId`: `node --test scripts/devnet/test/world4-profile.test.mjs` must then be changed to expect
the address (the test pins the placeholder on purpose so a filled id is a reviewed change).

## 3. SOL needed (5,080 lamports/byte, measured 2026-11-18; re-read before the deploy)

| what | SOL | who pays | source |
|---|---|---|---|
| program deploy (peak) | **22.9742** (kept 22.9317: ProgramData 4,513,837 B + Program 36 B; fees ≈ 0.0425) | deployer | `dry-run.mjs` on the world-4 profile |
| world 4 setup (Announce → WideSetRules) | **57.139689040** (bond 1, province funds 36, defence pool 20, rent 0.1396, fees) | authority | `frontier-operator --offline`, = the dry run's local create to the lamport |
| keeper A (world 4) payer pools | ≈ 5.6 (150 reveal payers up to 2 × 0.008, 32 delay payers up to 2 × 0.05) + beneficiary 0.1 | keeper A's funders | profile `season.lamports` (half of the A+B rows) |
| relay payer pool (gateway) | 7.5 (150 × 0.05) | gateway funder | profile |
| running fees | ≈ 1 SOL/day AnchorArchives (model) + keeper fees (wide-resolve ≈ 0.065 SOL per known wide province per week) | | profile notes |

Peak to hold before starting: **≈ 93 SOL** (22.97 + 57.14 + ≈ 13). `dry-run.mjs`'s own "TOTAL to hold" for this
profile is 121.1890 SOL (it adds keeper B's pools and the archive/anchor floats of a whole season); at 6,960
lamports/byte the deploy alone is 31.46 SOL. World 3's wallets are separate and must not be drained for world 4.

## 4. Deploy **[r0ze: deploy OK, exact sha H]**

Agave 4.x CLI (3.1.9 cannot deploy this ELF: no `sol_curve_*` in its syscall table). TPU route (no `--use-rpc`),
resumable buffer, as world 3's `deploy-tpu.sh`:

```sh
K=~/wylls-devnet-keys
~/solana-4x/bin/solana program deploy <M>/permutation-frontier/target/deploy-devnet-playable-sbf/permutation_frontier.so \
  --url https://api.devnet.solana.com --keypair $K/deployer.json --fee-payer $K/deployer.json \
  --program-id $K/program-world4.json --upgrade-authority $K/authority.json \
  --buffer $K/buffer-world4.json --max-len 4513792 \
  --with-compute-unit-price 5000 --max-sign-attempts 50 --commitment confirmed
~/solana-4x/bin/solana program show <PROGRAM_ID> --url https://api.devnet.solana.com
~/solana-4x/bin/solana program dump <PROGRAM_ID> /tmp/w4.so --url https://api.devnet.solana.com
#   program_hash of /tmp/w4.so (trailing zeros stripped) must be 9a56020dff3bc9dea183ca58fc09cdcfe43d1a383880f82a779f81ecb72814ae
```

Or through the gated wrapper (same command, plus its checks): `node scripts/devnet/dry-run.mjs --profile
scripts/devnet/devnet-world4-profile.json --keypair $K/deployer.json --program-keypair $K/program-world4.json
--upgrade-authority $K/authority.json --approved-sha256 H --i-have-r0ze-approval` (it refuses an EXISTING program id:
a typo pointing at `GGFRJr9d…` cannot upgrade world 3). Never pass `--upgrade-existing-program`.

Then a PR: `programId` = the address, `operator.seasonAddress` = the operator's printed Season PDA (season 4 of the
new program), and the profile test updated (§2).

## 5. AnnounceSeason 4 → create **[r0ze: R-announce, R-create]**

Timing as world 3 (avoid 01:30–03:30 JST for the announce and the whole create window).

```sh
B=~/wylls-devnet-run/world4/bin/frontier-operator; P=<M>/scripts/devnet/devnet-world4-profile.json; K=~/wylls-devnet-keys/authority.json
node scripts/devnet/preflight.mjs --profile $P           # MUST checks; profile.shape PASS (S1_DEVNET_TERRITORY_FAST known since world4-build)
$B --profile $P --authority $K                            # dry run: params 43239272…, balance, gate
$B --profile $P --authority $K --yes-send --i-have-r0ze-approval --approved-sha256 H --max-txs 1 \
   --record ~/wylls-devnet-run/world4/season-4.jsonl      # AnnounceSeason (local: 11,279 CU)
```

After the 24 h lead (+300 s): a **copy** of `season-driver.sh` as `~/wylls-devnet-run/world4/season-driver-w4.sh`
with `OP=$R/world4/bin/frontier-operator`, `P=` the world-4 profile, `H=` H, `REC=$R/world4/season-4.jsonl`,
the keeper check changed to `grep -q '^season = 4$' $R/world4/keeper-a/keeper.toml`, and the keeper start changed to
`run-keeper-w4.sh` (its `pgrep` pattern to `world4/keeper-a/keeper.toml`). It sends CreateSeason, InitBeaconLogs,
InitShards × 6 (local: 45,411 / 75,361 / 39,718 CU), starts keeper A (world 4), re-runs until WideSetRules
(NeutralTerritoryV1) lands.

## 6. World 4's own services (never touch world 3's)

All under `~/wylls-devnet-run/world4/` (new directory), each a copy of world 3's script with only these changes:

| script (copy) | changes |
|---|---|
| `run-keeper-w4.sh` | `cd $R/world4`; `bin/frontier-keeper --config keeper-a/keeper.toml`; log `logs/devnet-keeper-a-w4.log` |
| `world4/keeper-a/keeper.toml` | `program = "<new id>"`, `season = 4`, `api = "127.0.0.1:41250"`, **a NEW `master_seed_file` / `token_file` / `journal`** (in `world4/keeper-a/`: the payer keys come from the master seed and do not depend on the season id, so reusing world 3's seed would make both keepers spend from the same payers), roles = the profile's 17 (incl. `territory`), the same rings duty and floors as world 3 |
| `run-herald-w4.sh` | `--data $R/world4/herald-4 --program <new id> --season 4 --listen 127.0.0.1:41240 --relay 127.0.0.1:41233 --public-host $(cat $R/world4/public-host)` |
| `run-gateway-w4.sh` | `--program <new id> --season 4 --port 41230 --public-port 41233 --herald http://127.0.0.1:41240 --keeper http://127.0.0.1:41250 --keeper-token-file $R/world4/keeper-a/keeper.token`, a fresh `world4/relay/` (master seed, invite secret, state), `--devnet-play-ruleset-hash` = world 4's own (the herald's `/h/season` rulesetHash, read after the create; `world4/ruleset-hash`) |
| `run-tunnel-w4.sh` | a second public URL → 127.0.0.1:41240 (**Q-W4BLD-2**: which public URL world 4 gets) |

Before starting: `lsof -nP -iTCP:41230 -iTCP:41233 -iTCP:41240 -iTCP:41250 -sTCP:LISTEN` must be empty.
Fund keeper A (world 4)'s funders and the relay pool from the deployer, not from world 3's keeper wallets.

**RPC budget (risk):** world 3's keeper and herald already share the public devnet RPC (≈ 10 calls/method/10 s); a
second keeper + herald on the same endpoint can starve world 3 again (11-30 incident: herald starved keeper A). Start
world 4's services with world 3's settings and watch world 3's health (`keeper.landed`) for the first hours; a
dedicated RPC is r0ze's choice (account/key) — **Q-W4BLD-3**.

Health / verifier: `scripts/devnet/health.mjs --profile scripts/devnet/devnet-world4-profile.json` (a second health
loop, its own state dir), and a second verifier watch only after r0ze's OK (it costs RPC).

## 7. Research (era 2/3 V2) on devnet: in the program, not reachable yet

The world-4 `.so` carries the research instructions (StartResearch, SetResearchRule V1 → V2, PauseResearch, Pledge,
ResearchSettle, ResearchApply; each lands within the requested compute on this `.so`, max 41,288 CU — LiteSVM
`world4_research.rs`). But on devnet nothing sends them today:

- `frontier-operator` has no StartResearch / SetResearchRule step;
- keeper A has no `research` role (the crank lives only in play-local's `itest::wide_research`);
- the devnet page/gateway (`devnet-play-act.mjs`) has no pledge/apply (only the local relay `local-play-act.mjs`).

Until those exist, world 4 on devnet plays A (pacing) and C (F fix); research stays unstarted (every research op is
refused without the world record, as on world 3). **Q-W4BLD-1** (★ first in the questions file): ship world 4 without
research on devnet first (★ a), or build the three pieces before the deploy (b). The authority's one-way V1 → V2
switch (SetResearchRule 0xDB op 3) is a separate OK in any case (WORLD4-DRYRUN §6, "OK-6").

## 7a. Rehearsed locally (world4-build)

- `cargo test --release -p stack --features playable-lane --test operator_playable -- pw4_` with
  `OPERATOR_WORLD4=1 OPERATOR_TERRITORY_SO=<the .so>` (ports 41805–41809): the operator in send mode from the
  committed world-4 profile on an in-process chain: 10 transactions (Announce 15,779 CU, Create 45,411, BeaconLogs
  75,363, Shards ×6 39,720, WideSetRules 8,211), spent = the plan's 57,139,689,040 lamports; keeper A (beacon, rings,
  fold) seeded the season from the committed quicknet rounds; a participant's Join (12,757) and first village
  (PlaceHome 25,767) shown by the herald; WideStartResearch 41,588 and WideSetResearchRule V2 21,235; a second switch
  refused.
- The page on world 4 (P18 with `OPERATOR_TERRITORY_WORLD4=1 DEVNET_PAGE_DRIVER=1 OPERATOR_TERRITORY_SO=<the .so>`,
  nine ports from `OPERATOR_PAGE_TERRITORY_PORT_BASE`) was **not run** (the build run had five ports): the verify run
  should.

## 8. Rollback / stop

- Before Announce: nothing to undo but the program; close it later (`solana program close`, authority) only with
  r0ze's OK — it returns the ProgramData rent.
- After Announce, before Create: `abort-season-*.mjs` pattern (a world-4 copy would be new code; not written here).
- World 3 is never involved: no step here names `GGFRJr9d…`, its keypair, its run scripts or its ports.
