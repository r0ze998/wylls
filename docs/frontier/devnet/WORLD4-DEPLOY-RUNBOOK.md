# World 4 deploy runbook (devnet; for the follow-up deploy task)

> **Status 2026-12-19 (SBPF v3 build verified; r0ze approved option 1★ at 06:33 JST).** Built twice with `cargo-build-sbf 4.5.0` / `platform-tools v1.59 --arch v3` (0 stack-frame warnings, identical bytes):
> - `file_sha256`: `bead59da53135d7cc8eace3b732004239ad6549eeda4f61bf8db23a46e890ecc`
> - `program_hash`: `2b80f03fda255a7d87ade96442d4b0b8e3fdf6ab5f69b4f4976d0e5551ba10d6`
> - `e_flags`: `3` (SBPF v3; compatible with active SIMD-0500)
> - `so_len`: `2,797,704` B, `--max-len`: `3497984` (`programdata`: `3,498,029` B)
> - Devnet rent rate: `2,575` lamports/byte (SIMD-0437-3); ProgramData rent-exempt minimum ≈ `9.0078 SOL`.
>
> *(Previous 2026-12-18 19:40 JST note preserved below for history.)*
>
> **Status 2026-12-18 19:40 JST (read-only preflight; nothing written to devnet).** Two assumptions of this runbook no longer hold on devnet:
>
> - **SIMD-0500** (`B8JJXCy5amZyWG9r7EnUYLwzXSXTxG7GZ1qZ1qggo83g`, "Disable deployment of SBPF v0, v1 and v2 programs") is **active since epoch 1224**. The pinned world-4 `.so` (`665524ae…635d`) is SBPF v2 (e_flags 2), so the deploy in §4 would be refused. Step 1.5 asks for SIMD-0500 inactive; it is not. Whether to build an SBPF v3 `.so` (new toolchain) or hold the deploy is waiting on r0ze (question sent 19:36 JST). Do not deploy until that is decided.
> - **Rent** is **2,575 lamports/byte** (SIMD-0437-3 active since epoch 1222), not the 5,080 this runbook and the profile assume. The rent-exempt reserve of the 3,620,856 B `.so` is (128 + 3,620,856) x 2,575 = **9.3240 SOL**, not the figure at 5,080. The deploy peak in §3 (22.9742 SOL, kept 22.9317 for ProgramData 4,513,837 B) and the ~93 SOL total were computed at 5,080 and are higher than devnet charges now; re-read the rate and recompute before quoting a SOL figure. The numbers below are left as written until the SBPF decision, because an SBPF v3 build may change the size.

> **要約（日本語）**
>
> world 4 を devnet に出す次の作業の手順書です。このページの作業（world4-build, 2026-12-18）では devnet に一度も
> つないでいません。中身は main ＋ F 倍率の直し（Q-BH7-1 a。Season の pacing バイトで world ごとに切り替え、
> world 4 だけ ×1.0）で、devnet 用 `.so` は **3,620,856 B**、sha256 `665524ae…635d`（2 回 build して同じ）。
> world 3 の 6,783 取引をこの `.so` で再実行しても**違いは 0 件**。**新しい program id**（Q-W4B-1 a）に置き、
> world 3（`GGFRJr9d…`、keeper A、41130/41133/41140/41150）には触りません（Q-W4B-5 a）。必要な SOL は
> 5,080 lamports/byte で **deploy 約 22.97 SOL ＋ world 作成 57.14 SOL ＋ keeper A / relay の財布 約 13 SOL**。
> 研究（時代 2/3 V2）は world4-research-driver（Q-W4BLD-1 b）で devnet から動かせるようになりました（§7）：
> operator が WideSetRules の後に研究開始と V2 切り替えを送り（world 作成費 +0.0176 SOL）、keeper A の `research`
> 役が毎ターン決着と効果の配達をし、ページ（gateway の `--devnet-play-research`）が科学の差し出しと効果の配達を送ります。
> world 3 の profile・keeper・gateway は何も変わりません（どれも world 4 の設定でだけ有効）。
> **中央なし（world4-centre）**：world 4 は中央（Concord と 6 つの Seat）のない世界です（Q-W4B-4 a）。preset は
> `S1_DEVNET_WORLD4`（＝ `S1_DEVNET_TERRITORY_FAST` の conquest バイト 81（中心なし）と 87（R5a ビーコン同数判定）を 1）、params hash は **8fbf206a3f2bf3d13267f1980a21ce0a42ab60077cda22128a790bbfe63b07d7**。
> `.so` は変わりません（preset は program に入っていない）。ページは frontier-v3.wasm の新しい 3 つの関数で (0,0) を
> 普通の土地として描き、道を引きます。world 3 は中央ありのまま。
> **鍵（Q-W4BLD-6 a）**：world 4 専用の鍵だけを使います。deployer-world4（`uDrM8vh…`、r0ze さんが 100 devnet SOL 入金済み）、
> authority-world4（`8e987ys…`、upgrade と season の authority）、program-world4（`Eei9CDj…`）、buffer-world4（`9ciFP6u…`）。
> world 3 の `authority.json`・`deployer.json`・program id はどの手順にも出てきません。

Status on 2026-12-26: **World 4 exists.** Its world record was created on devnet on 2026-12-20; what runs today is in the
state paragraph of [WORLD4-LAUNCH-CHECKLIST.md](WORLD4-LAUNCH-CHECKLIST.md). This page is the plan as it was written before
that (2026-12-18; world4-build sent nothing to devnet), not a record of what was sent. To do a step again needs r0ze's go
for that exact step (deploy, announce, create, keeper start, public URL). Numbers are measured locally unless marked otherwise.
Evidence: `~/Projects/wylls-grok-state/evidence/world4-build/`. Background: `WORLD4-DRYRUN.md` (dry run),
`NEW-WORLD-RUNBOOK.md` (how world 3 was made; the same steps, a second time, on a second program).

## 0. What world 4 is

| | world 3 (running, untouched) | world 4 (this runbook) |
|---|---|---|
| program | `GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr` | a **new** id `Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes` (`program-world4.json`, §2) |
| keys (`~/wylls-devnet-keys/`) | world 3's own (never used here) | **world 4's own only** (Q-W4BLD-6 a): `deployer-world4.json` `uDrM8vhJJPtqVpAyoFNbf5UN6Mb8AqtTD7MKmghTyDv` (fee payer, funded 100 devnet SOL by r0ze 12-18 06:51), `authority-world4.json` `8e987ysUMuaq8d72C3Sxm7VNRDjcQEqiuGJAjPM8JAje` (upgrade + Season authority), `program-world4.json` (the id above), `buffer-world4.json` `9ciFP6unyAYgQdS8YfAV7Ex1kwGBqtWja9MkRg5dg2uz` |
| `.so` | 245ce1ab… (main 169dd9f2a) | **665524ae…635d**, 3,620,856 B, program_hash b006da61…c25b, max_len 4,526,080 |
| season id / preset | 3 / `S1_DEVNET_TERRITORY` (params 50edfaaa…), with the centre | 4 / `S1_DEVNET_WORLD4` = `S1_DEVNET_TERRITORY_FAST` with **no centre** (conquest byte 81 = 1; world4-centre, Q-W4B-4 a) and **R5a beacon tie-order** (conquest byte 87 = 1; Q-W4C-1 ★(a)), params **8fbf206a3f2bf3d13267f1980a21ce0a42ab60077cda22128a790bbfe63b07d7** (was 43239272…092d with the centre) |
| rules added | — | A pacing (#279), B research + eras 2/3 V2 switch (#375, #507–#535), C F ×1.0 on arrivals that stay (Q-BH7-1 a; `clash_model::ArrivalHold`: only in a Season whose `pacing` byte is ≥ 1), D ⑭ no centre (the Season's byte 81; the program's R2 code since #69, the page's centre-aware kernels since world4-centre), E R5a beacon tie-order (the Season's byte 87; Q-W4C-1 ★(a)) |
| not yet in it | — | — (E ⑭ R5a included in World 4: params byte 87 = 1, Q-W4C-1 ★(a) approved 2026-12-18 09:42 JST) |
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
   #   expect file_sha256 665524ae6e1d638a19a5af1356d1e7f590328f29693417b3b0d3d6c171af635d, so_len 3620856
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
   # (world4-centre: the profile now carries world 4's own program id and upgrade authority — addresses only)
   $B --profile scripts/devnet/devnet-world4-profile.json --offline
                                   # params hash 8fbf206a3f2bf3d13267f1980a21ce0a42ab60077cda22128a790bbfe63b07d7 (world4-centre: no centre; R5a: beacon tie-order)
                                   # total 12 tx, 57,157,255,520 lamports (57.157255520 SOL) at 5,080
   node scripts/devnet/dry-run.mjs --profile scripts/devnet/devnet-world4-profile.json   # SEND GATE: CLOSED
   ```
5. Read-only devnet checks (B5 type, only with r0ze's OK for that run): the rent rate (`solana rent 4513837`), the
   deployer / authority balances, SIMD-0500 still inactive (an SBPF v2 deploy is refused once it activates).

## 2. World 4's own keys (made 2026-12-18 06:19 with r0ze's OK; Q-W4BLD-6 a)

Four keypairs in `~/wylls-devnet-keys/` (chmod 600, **never committed, never printed**; only their addresses appear
anywhere): made by dev-mgr-1218 (`STATE.md` 06:19, `inbox/2026-12-18-0619-dev-mgr-1218-world4-wallet.md`).

| file | address | role |
|---|---|---|
| `deployer-world4.json` | `uDrM8vhJJPtqVpAyoFNbf5UN6Mb8AqtTD7MKmghTyDv` | fee payer of the deploy; holds the SOL (100 devnet SOL from r0ze, 12-18 06:51, `inbox/2026-12-18-0651-r0ze-world4-funded.md`) |
| `authority-world4.json` | `8e987ysUMuaq8d72C3Sxm7VNRDjcQEqiuGJAjPM8JAje` | the program's **upgrade authority** and the Season **authority** (Announce, Create, WideSetRules, research) — world 4's own, not world 3's (Q-W4BLD-6 a) |
| `program-world4.json` | `Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes` | the program id (the profile's `programId`) |
| `buffer-world4.json` | `9ciFP6unyAYgQdS8YfAV7Ex1kwGBqtWja9MkRg5dg2uz` | the resumable deploy buffer |

Check the files hold these addresses (prints the address only): `solana address -k ~/wylls-devnet-keys/<file>`.
The committed world-4 profile carries `programId` = `Eei9CDj…` and `upgradeAuthority` = `8e987ys…` (world4-centre;
`scripts/devnet/test/world4-profile.test.mjs` pins both and that neither is world 3's). No step in this runbook names
world 3's `authority.json`, `deployer.json` or program id.

## 3. SOL needed (5,080 lamports/byte, measured 2026-11-18; re-read before the deploy)

| what | SOL | who pays | source |
|---|---|---|---|
| program deploy (peak) | **22.9742** (kept 22.9317: ProgramData 4,513,837 B + Program 36 B; fees ≈ 0.0425) | deployer-world4 | `dry-run.mjs` on the world-4 profile |
| world 4 setup (Announce → WideSetRules → research start + V2) | **57.157255520** (bond 1, province funds 36, defence pool 20, rent 0.1396 + research records 0.0176, fees) | authority-world4 (moved to it from deployer-world4 first: OK-2) | `frontier-operator --offline` (12 tx); without the research block it was 57.139689040 (10 tx, = the dry run's local create to the lamport). The research start creates the world's research record (256 B) and the six nations' (384 B each): 17,556,480 lamports at 5,080 + 2 × 5,000 fees (world4-research-driver; measured on the loopback chain: 17,561,480 from the authority for the start, 5,000 for the switch) |
| keeper A (world 4) payer pools | ≈ 5.6 (150 reveal payers up to 2 × 0.008, 32 delay payers up to 2 × 0.05) + beneficiary 0.1 | keeper A's funders | profile `season.lamports` (half of the A+B rows) |
| relay payer pool (gateway) | 7.5 (150 × 0.05) | gateway funder | profile |
| running fees | ≈ 1 SOL/day AnchorArchives (model) + keeper fees (wide-resolve ≈ 0.065 SOL per known wide province per week) | | profile notes |

Peak to hold before starting: **≈ 93 SOL** (22.97 + 57.16 + ≈ 13). `dry-run.mjs`'s own "TOTAL to hold" for this
profile is 121.1890 SOL (it adds keeper B's pools and the archive/anchor floats of a whole season); at 6,960
lamports/byte the deploy alone is 31.46 SOL. World 3's wallets are separate and must not be drained for world 4.

## 4. Deploy **[r0ze: deploy OK, exact sha H]**

Agave 4.x CLI (3.1.9 cannot deploy this ELF: no `sol_curve_*` in its syscall table). TPU route (no `--use-rpc`),
resumable buffer, as world 3's `deploy-tpu.sh`:

```sh
K=~/wylls-devnet-keys
~/solana-4x/bin/solana program deploy <M>/permutation-frontier/target/deploy-devnet-playable-sbf/permutation_frontier.so \
  --url https://api.devnet.solana.com --keypair $K/deployer-world4.json --fee-payer $K/deployer-world4.json \
  --program-id $K/program-world4.json --upgrade-authority $K/authority-world4.json \
  --buffer $K/buffer-world4.json --max-len 3497984 \
  --with-compute-unit-price 5000 --max-sign-attempts 50 --commitment confirmed
~/solana-4x/bin/solana program show <PROGRAM_ID> --url https://api.devnet.solana.com
~/solana-4x/bin/solana program dump <PROGRAM_ID> /tmp/w4.so --url https://api.devnet.solana.com
#   program_hash of /tmp/w4.so (trailing zeros stripped) must be 2b80f03fda255a7d87ade96442d4b0b8e3fdf6ab5f69b4f4976d0e5551ba10d6
```

Or through the gated wrapper (same command, plus its checks): `node scripts/devnet/dry-run.mjs --profile
scripts/devnet/devnet-world4-profile.json --keypair $K/deployer-world4.json --program-keypair $K/program-world4.json
--upgrade-authority $K/authority-world4.json --approved-sha256 H --i-have-r0ze-approval` (it refuses an EXISTING program id:
a typo pointing at `GGFRJr9d…` cannot upgrade world 3). Never pass `--upgrade-existing-program`.

Then a PR: `operator.seasonAddress` = the operator's printed Season PDA (season 4 of the new program; `programId`
is already `Eei9CDj…`, §2). Check `solana program show` names `8e987ys…` as the upgrade authority.

Before §5, move the setup's SOL from the deployer to world 4's authority (**OK-2**, amount = the operator's offline
total + a margin, e.g. 57.3 SOL): `solana transfer 8e987ysUMuaq8d72C3Sxm7VNRDjcQEqiuGJAjPM8JAje <SOL> --from
$K/deployer-world4.json --fee-payer $K/deployer-world4.json --url https://api.devnet.solana.com --allow-unfunded-recipient`.

## 5. AnnounceSeason 4 → create **[r0ze: R-announce, R-create]**

Timing as world 3 (avoid 01:30–03:30 JST for the announce and the whole create window).

```sh
B=~/wylls-devnet-run/world4/bin/frontier-operator; P=<M>/scripts/devnet/devnet-world4-profile.json; K=~/wylls-devnet-keys/authority-world4.json
node scripts/devnet/preflight.mjs --profile $P           # MUST checks; profile.shape PASS (S1_DEVNET_WORLD4 known since world4-centre)
$B --profile $P --authority $K                            # dry run: params 8fbf206a…, balance, gate
$B --profile $P --authority $K --yes-send --i-have-r0ze-approval --approved-sha256 H --max-txs 1 \
   --record ~/wylls-devnet-run/world4/season-4.jsonl      # AnnounceSeason (local: 11,279 CU)
```

After the 24 h lead (+300 s): a **copy** of `season-driver.sh` as `~/wylls-devnet-run/world4/season-driver-w4.sh`
with `OP=$R/world4/bin/frontier-operator`, `P=` the world-4 profile, `H=` H, `REC=$R/world4/season-4.jsonl`,
the keeper check changed to `grep -q '^season = 4$' $R/world4/keeper-a/keeper.toml`, and the keeper start changed to
`run-keeper-w4.sh` (its `pgrep` pattern to `world4/keeper-a/keeper.toml`). It sends CreateSeason, InitBeaconLogs,
InitShards × 6 (local: 45,411 / 75,361 / 39,718 CU), starts keeper A (world 4), re-runs until WideSetRules
(NeutralTerritoryV1) lands — and, from the profile's `research` block (world4-research-driver), the authority's
**WideStartResearch** (rule V1; start bell = the chain's bell at the send, the next one when < 120 s of it are left;
local 41,588 CU) and the one-way **WideSetResearchRule V2** (local 21,235 CU) right after it, both only once the season
is Seeded. The V2 switch is r0ze's separate OK (WORLD4-DRYRUN OK-6). To stage it, give the driver's last operator run
`--max-txs 2` (WideSetRules + the start) and send the switch with one more run after that OK: the operator re-reads the
chain and sends only what is missing. A world already on V2 under a V1 profile is refused (the switch is one way).
One operator run sends all three (it re-reads the chain before each transaction and stops when the plan is empty), so
the driver's "re-run until done" is unchanged; check its stop condition against the operator's
`setup      complete: nothing to send` line on the copy.

## 6. World 4's own services (never touch world 3's)

All under `~/wylls-devnet-run/world4/` (new directory), each a copy of world 3's script with only these changes:

| script (copy) | changes |
|---|---|
| `run-keeper-w4.sh` | `cd $R/world4`; `bin/frontier-keeper --config keeper-a/keeper.toml`; log `logs/devnet-keeper-a-w4.log` |
| `world4/keeper-a/keeper.toml` | `program = "<new id>"`, `season = 4`, `api = "127.0.0.1:41250"`, **a NEW `master_seed_file` / `token_file` / `journal`** (in `world4/keeper-a/`: the payer keys come from the master seed and do not depend on the season id, so reusing world 3's seed would make both keepers spend from the same payers), roles = the profile's 18 (incl. `territory` and `research`: world4-research-driver, settle + apply of research, `research_per_bell = 24` default; build keeper A with `--features playable-lane`), the same rings duty as world 3; **no `reveal_floor` and no `send_spare_lamports` line** (§6b) |
| `run-herald-w4.sh` | `--data $R/world4/herald-4 --program <new id> --season 4 --listen 127.0.0.1:41240 --relay 127.0.0.1:41233 --public-host $(cat $R/world4/public-host)` |
| `run-gateway-w4.sh` | `--program <new id> --season 4 --port 41230 --public-port 41233 --herald http://127.0.0.1:41240 --keeper http://127.0.0.1:41250 --keeper-token-file $R/world4/keeper-a/keeper.token`, a fresh `world4/relay/` (master seed, invite secret, state), `--devnet-play-ruleset-hash` = world 4's own (the herald's `/h/season` rulesetHash, read after the create; `world4/ruleset-hash`), and **`--devnet-play-research`** (world4-research-driver: the page's ResearchPledge / ResearchApply acts, wallet-paid, and the research card's read — one getMultipleAccounts of 9 accounts shared for 15 s by every page; world 3's gateway never gets this flag) |
| `run-tunnel-w4.sh` | a second public URL → 127.0.0.1:41240 (**Q-W4BLD-2**: which public URL world 4 gets) |

Before starting: `lsof -nP -iTCP:41230 -iTCP:41233 -iTCP:41240 -iTCP:41250 -sTCP:LISTEN` must be empty.
Fund keeper A (world 4)'s funders and the relay pool from `deployer-world4.json` (`uDrM8vh…`; OK-2), never from world
3's deployer or keeper wallets.

**RPC budget (risk):** world 3's keeper and herald already share the public devnet RPC (≈ 10 calls/method/10 s); a
second keeper + herald on the same endpoint can starve world 3 again (11-30 incident: herald starved keeper A). Start
world 4's services with world 3's settings and watch world 3's health (`keeper.landed`) for the first hours; a
dedicated RPC is r0ze's choice (account/key) — **Q-W4BLD-3**.

**The keeper's file for the herald:** give the herald `--keeper-health <keeper A's journal>.health.json` (§6a).

Health / verifier: `scripts/devnet/health.mjs --profile scripts/devnet/devnet-world4-profile.json` (a second health
loop, its own state dir), and a second verifier watch only after r0ze's OK (it costs RPC).

## 6a. Is the keeper paid and on time? (loud-keeper)

> **日本語：** keeper は、お金が足りないときと、ターンの決着が遅れたときに、自分から言います。起動の前に
> `--check-funding` で「何日もつか・いくら足せばよいか」が分かります（読むだけで、送金も記録もしません）。動いている間は、
> 毎ターン 1 行をログに出し、足りないと `WARNING:` で始まります。同じ内容が herald の `/h/status` にも出ます。

A keeper short of money starts and keeps running (money sent to its funders revives it without a restart), but it never
does so quietly.

| where | what |
|---|---|
| `frontier-keeper --config keeper-a/keeper.toml --check-funding` | reads the Season, the rent, the wallets, how far the inner provinces are settled and the last two days' anchors once and prints each pool (wallets, how many can pay, SOL now / when filled / missing), what the turns that are behind cost, the days the money lasts after them and what to add to the funders for 7 and for 30 days. Signs, sends and writes nothing, takes no lock: run it before the first start and beside a running keeper. Exit code 0 enough, 3 not enough, 2 could not read |
| the log | one line at the start and one per turn: `turn 120: settled through 118, lag 1, 67 provinces, 6.0 turns an hour (the clock: 6) \| money ok: about 8.4 days left at 1.142 SOL a day (measured); SOL: funders …, turn wallets … (32 of 32 can pay), march wallets … (150 of 150 can pay)`. It begins with `WARNING:` when the money is low or a province is late, comes at once when a state changes, and again every five minutes while the money is critical |
| `/v1/status` (token) | `funding` and `settling`: the same numbers |
| `/metrics` | `frontier_keeper_pool_lamports{pool=…}`, `_unpaid_writes`, `_money_days_left`, `_money_level` (0 ok, 1 low, 2 critical, 3 empty), `_turns_behind`, `_provinces_late` |
| the herald's `/h/status` | `settling`: from the chain alone, so it is right when the keeper is dead (also in `/h/season`, which the page reads). It is judged at `asOf`, the chain time up to which the herald has read everything; `null` while a herald just started is still reading what it missed; `keeper`: the keeper's own report, copied number by number from its health file (`report` is `silent` when the file is older than 15 minutes) |

| state | means | do |
|---|---|---|
| money `low` | fewer than `funding_warn_days` (default 3) days left | add what `--check-funding` says, to the **funders** |
| money `critical` | under a day left, or the funders cannot fill the wallets below their floor | the same, now |
| money `empty` | writes are waiting that no wallet can pay for; turns stop | the same; the keeper goes on by itself once the money is there |
| settling `behind` | the middle province is more than 3 turns behind the clock | look at the money first, then at the RPC (429 in the log) |
| settling `stopped` | behind, and no province has moved for 3 turns | the keeper is dead, unpaid or cut off |

The days left are what remains once the turns that are behind are paid for. A turn is counted at what it costs for
good: an estimate from the rent and World 4's fees, or, once the keeper has settled twelve turns, its own spending if
that is more (by turns, not by hours: a keeper that stood still has spent nothing and has everything still to pay; the
samples are in the journal and survive a restart). The rent of anchors and seed caches comes back after two days: it is
counted as locked, not as spent. `keeper.toml`: `funding_warn_days = 3`, `health_file = "…"` (default
`<journal>.health.json`, `"off"` for none; numbers and words only, no address, key or path).

## 6b. What the keeper's wallets need (keeper-reserve)

> **日本語：** 進軍用の財布に多く入れすぎる古い設定が 2 行あり、送ったお金の大半が使われずに眠っていました。
> `reveal_floor` と `send_spare_lamports` の行は書かないでください。必要な額は keeper が自分で計算します。
> 足す先は、いつも funders（配る役の財布）だけです。

Send money to the **funders** only; payer care fills the other wallets from them. With `r99_reveals = 150`,
`delay_floor = 50000000`, a wide world and devnet's 2,575 lamports per byte (2026-12):

| wallets | number | each filled to | together | they pay for |
|---|---|---|---|---|
| march (`reveal_pool`) | 150 | 0.0082 SOL (computed) | 1.2 SOL | the reveals of 150 marches in one turn |
| turn (`delay_pool`) | 32 | 0.075 SOL (`delay_floor` and a half) | 2.4 SOL | anchors, seeds, beacon logs, quiet turns, archives |
| funders | 4 | what you send | the rest | the top-ups of the others |

What a world of 16 regions and 67 provinces spends, as `--check-funding` estimates it before the keeper has measured
its own:

- about **1.2 SOL a day**: 0.7 in fees and 0.5 in anchor archives, whose rent is held until the season is closed;
- about **6.5 SOL once, over the first two days**, for anchors and seed caches. Their rent comes back when they are
  archived two days later, and pays for the next ones from then on.

`--check-funding` prints what to add for 7 and for 30 days (§6a): use its numbers, they follow the cluster's rent.

**The two lines to leave out.** `reveal_floor = 36000000` fills each march wallet to 0.054 SOL, 8.1 SOL in all, more
than six times what every march needs. `send_spare_lamports = 31861760` keeps the rent of one anchor archive in *every*
wallet, also in those that never pay for one. Each write now keeps back what it may take itself, so a wallet that
cannot pay for an archive still pays for a quiet turn. The keeper names either line in its log at the start and in
`--check-funding`. Taking them out needs a restart; the march wallets then give the surplus back to the funders by
themselves.

Raise `r99_reveals` (the marches that arrive in the busiest one turn of a hundred) before more people march than that:
the march wallets are filled for it, and a march that is not revealed in its window loses half its troops.

## 7. Research (era 2/3 V2) on devnet (world4-research-driver, Q-W4BLD-1 b)

The world-4 `.so` carries the research instructions (StartResearch, SetResearchRule V1 → V2, PauseResearch, Pledge,
ResearchSettle, ResearchApply; each lands within the requested compute on this `.so`, max 41,288 CU — LiteSVM
`world4_research.rs`). Three pieces now send them (none changes the `.so`; each is off unless world 4's configuration
turns it on, so world 3 is unchanged):

| piece | what | turned on by | world 3 |
|---|---|---|---|
| `frontier-operator` | WideStartResearch (V1) + WideSetResearchRule V2 after WideSetRules, once Seeded (§5); creates 7 records (17,556,480 lamports at 5,080) | the profile's `research` block (`{"start": "V1", "rule": "V2"}`) | its profile has no block: the plan is exactly as before (unit test) |
| keeper A `research` role (`keeper/src/research.rs`) | once a bell (and every 150 slots until research started; every 75 while a step is in flight): reads the world + 6 nation records, then every known village (feed: SETTLE, HOME_PLACED, Free City captures; the villages of known wide provinces) and sends WideResearchSettle (a discounted learn) and WideResearchApply (a village whose research bytes are not its nation's knowledge — the first touch after the start, a new tech, a capture), ≤ `research_per_bell` (24) a bell, class D, fees only | `research` in keeper.toml `roles` (needs `--features playable-lane`) | not in its roles: no read, no write, no status field (unit test with world 3's committed roles) |
| gateway / page | the village card's research part on the devnet page (read: the gateway's research context, one getMultipleAccounts [Season, Clock, world, 6 nations] shared 15 s), the two-press pledge and 「効果を村に届ける」, wallet-paid, one signature | gateway `--devnet-play-research` (the page takes the acts only when the gateway lists both) | its gateway lists neither; the page installs no research read |

RPC cost on the public devnet RPC (Q-W4BLD-3): keeper A + 1–2 getMultipleAccounts a bell when nothing changes (+1 a
minute before the start); the gateway at most 1 getMultipleAccounts per 15 s while pages are open.

## 7a. Rehearsed locally (world4-build; research: world4-research-driver)

- `cargo test --release -p stack --features playable-lane --test operator_playable -- pw4_` with
  `OPERATOR_WORLD4=1 OPERATOR_TERRITORY_SO=<the .so>` (ports 41805–41809): the operator in send mode from the
  committed world-4 profile on an in-process chain: 10 transactions (Announce 15,779 CU, Create 45,411, BeaconLogs
  75,363, Shards ×6 39,720, WideSetRules 8,211), spent = the plan's 57,139,689,040 lamports; keeper A (beacon, rings,
  fold) seeded the season from the committed quicknet rounds; a participant's Join (12,757) and first village
  (PlaceHome 25,767) shown by the herald; WideStartResearch 41,588 and WideSetResearchRule V2 21,235; a second switch
  refused.
- world4-research-driver, PW4 again (ports 41815–41819): the operator's plan is now **12** transactions — + WideStartResearch
  (41,588 CU, 17,561,480 lamports: the 7 records' rent + fee, start bell 1) and WideSetResearchRule V2 (21,235 CU) —
  and the authority spent exactly the plan's **57,157,255,520** lamports; keeper A with `research` applied the
  participant's first home (WideResearchApply 15,968 CU, keeper A's payer); a second switch refused.
- world4-research-driver, **P18 on world 4 with research** (`OPERATOR_TERRITORY_WORLD4=1 DEVNET_PAGE_DRIVER=1
  OPERATOR_TERRITORY_SO=<the .so> OPERATOR_PAGE_TERRITORY_PORT_BASE=41815`, nine ports 41815–41823, muted Chromium and
  the game's own sound off; PASS, 1,190 s): the page's rim village, its wide village on its own tile, the tiles, keeper
  A's upkeep / conquest / decay, the verifier over the season (no FAIL) — then research: keeper A's first-touch applies
  of 4 villages (15,957–16,725 CU), the page's two-press pledge of 300 science to Agriculture (18,684 CU, wallet-paid,
  one signature; the nation learns it), the card's 「効果を村に届ける」 → the page's ResearchApply (15,800 CU), keeper A
  delivering the tech to the wide village the next bell (16,568 CU). Evidence: `evidence/world4-research-driver/p18w4/`.

## 8. Rollback / stop

- Before Announce: nothing to undo but the program; close it later (`solana program close`, authority) only with
  r0ze's OK — it returns the ProgramData rent.
- After Announce, before Create: `abort-season-*.mjs` pattern (a world-4 copy would be new code; not written here).
- World 3 is never involved: no step here names `GGFRJr9d…`, its keypairs (`authority.json`, `deployer.json`), its run
  scripts or its ports.

## 9. The r0ze OKs, with the exact values (WORLD4-BUNDLE-PLAN §6)

| OK | what | value to confirm |
|---|---|---|
| OK-1 | deploy the world-4 program | sha256 **H** = `665524ae6e1d638a19a5af1356d1e7f590328f29693417b3b0d3d6c171af635d` (rebuilt by world4-centre R5a, Q-W4C-1 ★(a); no preset is compiled in), so_len 3,620,856, program id `Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes`, upgrade authority `8e987ys…` |
| OK-2 | SOL moves from `deployer-world4` (`uDrM8vh…`): → `authority-world4` for the setup, → keeper A (world 4) funders, → the relay pool | the amounts of §3 |
| OK-3 | world 4's own service set (§6) | binaries' sha, ports 41230/41233/41240/41250, the public URL (Q-W4BLD-2) |
| **OK-4** | AnnounceSeason 4 (1 SOL bond + rent; the id is irreversible) | params hash **P = 8fbf206a3f2bf3d13267f1980a21ce0a42ab60077cda22128a790bbfe63b07d7** — preset `S1_DEVNET_WORLD4` (= `S1_DEVNET_TERRITORY_FAST` + **no centre**, byte 81 = 1; + **R5a beacon tie-order**, byte 87 = 1, Q-W4C-1 ★(a)), program version 0x4804, payout REV3; H as OK-1. |
| OK-5 | CreateSeason (re-confirm right before) | live status + the local PW4 / P18 evidence |
| OK-6 | research V1 → V2 switch (one-way) | the day (ERA-4 b) |

