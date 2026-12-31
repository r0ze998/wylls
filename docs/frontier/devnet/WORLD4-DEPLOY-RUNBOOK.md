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

Status on 2026-12-26: **World 4 exists, and its turns have not been settled since 2026-12-21. r0ze has decided that it is
repaired: §10.** Its world record was created on devnet on 2026-12-20; what runs today is in the state paragraph of
[WORLD4-LAUNCH-CHECKLIST.md](WORLD4-LAUNCH-CHECKLIST.md). Sections 0 to 9 are the plan as it was written before that
(2026-12-18; world4-build sent nothing to devnet), not a record of what was sent. To do a step again needs r0ze's go for
that exact step (deploy, announce, create, keeper start, public URL). Numbers are measured locally unless marked otherwise.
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
`run-keeper-w4.sh` (its `pgrep` pattern to `world4/bin/frontier-keeper --config`: the path behind `--config` is relative
to the working directory and is the same for every world). It sends CreateSeason, InitBeaconLogs,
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

## 10. World 4 stands still since 2026-12-21: the repair **[r0ze, 2026-12-26: repair it. The merge, the SOL, the stop and the start are asked one by one; nothing in this section has been run on the chain]**

**After World 4 has moved to a server ([VPS runbook §11](PRODUCTION-VPS-RUNBOOK.md#11-first-cut-over-from-the-mac-when-r0ze-says-go)),
nobody starts the loops of this section on the old machine again**: the file `MOVED-TO-SERVER` holds back only its restart jobs,
not a loop that is started by hand, and a second keeper would spend from the same wallets. (Only the way back starts them again:
the move's guide, ["If it goes wrong"](../../../scripts/devnet/production/bootstrap/README.md#if-it-goes-wrong).)

> **要約（日本語、2026-12-26）**
>
> World 4 は 12 月 21 日からターンの決着が止まっています。2026-12-26 に r0ze が「直す」と決めました。新しいワールドは作りません。
> **サーバーへ引っ越したあとは、元のマシンで、この章のプログラムを起動してはいけません。** 起動すると keeper が 2 つになり、同じ財布を取り合います。
>
> - **直し方**：直した keeper に入れかえて動かします。止まったターンを 1 つも飛ばさず、古い順に全部決着させます。特別な動かし方はありません。
> - **時間**：試験用の模型では、1,049 ターン（12 月 28 日の朝に始める場合）を 8 時間で取り戻しました。自分の RPC を使うと 2 時間です。
>   World 4 の記録の写しでの練習も、同じくらいの速さでした。公開の RPC では、11 時間ほど（早ければ 8 時間）を見こみます。
> - **SOL**：12 月 28 日の朝に始めるなら、少なくとも 28 を用意します。多めの見積もりで、1 日待つごとに約 1.8 増えます。余った分は、そのあとの運転に回ります。
>   **移すのは、古い keeper を止めて、新しい物に入れかえたあとです。** 古い keeper は動いたまま、お金を待っています。先に移すと、古いプログラムのまま使い始めます。
> - **先にそろえる物**は §10.1 です。keeper の修正は、PR #1055 の 1 つにまとめてあります。入れずに SOL だけ足すと、また止まります。
>   前の下書き（1015 など）を 1 つだけ入れると、混んだ世界で進軍の兵が失われ、約 6 SOL が余計に、預けたまま戻りません。
> - 本物のチェーンで、これだけ長い遅れを取り戻したことは、まだ一度もありません。World 4 の記録の写しと本物のプログラムでの練習では、735 ターンの遅れを 6 時間で取り戻しました。別の練習では 68 時間動かし、毎ターン間に合い、預けた SOL は 49 時間目から戻りました。

The last turn with an anchor is 85. A province settles every turn in order, and each turn needs its own anchor, so none
of the missing turns can be skipped.

### 10.1 Before the repair

1. Merge PR #1055 (the keeper's and the archive's fixes in one; it contains 995, 996, 1008, 1015, 1017, 1044 and 1045), and
   build keeper, herald and operator from that commit: the keeper with `--features playable-lane`, the herald with
   `--features land-preview,wide-world-experimental,expedition-records-experimental`. (Built another way, the herald cannot
   open World 4's records and ends again and again, as on 2026-12-24, and the keeper refuses its settings.) Without the fixes
   the keeper parks most of its money where it is not needed, stops topping up after one failed top-up, and settles more slowly
   than the clock at 67 provinces. None of the older drafts is enough alone: with PR 1015 turns are settled, but in a busy world
   many marches are not revealed in their five minutes and lose half their troops, and about 6 SOL more stay locked up for good
   after a gap this long.
2. A copy of `keeper-a/keeper.toml` with these changes and no others:
   - delete the lines `reveal_floor` and `send_spare_lamports` (the keeper works both out itself);
   - add `feed_shared_archive = "herald-4/findex/archive"`, the archive of the herald on the same machine, where the
     keeper's user may read it. It saves one RPC call for every transaction, and that is the largest saving there is (in
     the rehearsal the gap took 7 hours with it and 9 without);
   - with an RPC of its own (then the herald gets the same one, §10.3 step 4: `--rpc`, `--rpc-min-gap-ms 100`,
     `--rpc-header-file`; with only the keeper on it, the page shows the world as it was hours ago): that address first in `rpc = ["…", "https://api.devnet.solana.com"]`, `rpc_min_gap_ms` and
     `rpc_feed_gap_ms` as its plan allows, and its key as a header in a file (`rpc_header_file`, mode 0600), not in the
     address.
3. **Settle which RPC the world runs on.** The public devnet RPC takes about ten calls of one method in ten seconds from
   one address, for the keeper, the herald and everything else on that address together. In the test of
   `crates/keeper/src/pace.rs` the slowest turn of two hours is settled after so many seconds (67 provinces; within 600 s, or
   the program takes no order to that place):

   | marches of players a turn | the public RPC | with `feed_shared_archive` | that, and an RPC with 50 calls a second |
   |---|---|---|---|
   | 15 | 1,115 | 527 | 335 |
   | 30 | 1,541 | 594 | 354 |
   | 60 | 3,536 | 1,574 | 378 |
   | 90 | 5,428 | 4,004 | 383 |
   | 120 | 5,460 (2 of 480 marches lost) | 4,906 (1 of 1,080 marches lost) | 431 |
   | 180 | 5,792 | 6,174 (20 of 1,332 marches lost) | 427 |

   At least give the keeper a second address: with one, a node that dies in the middle of a reveal window takes its marches
   with it. With an RPC that counts calls, `rpc_min_gap_ms` decides the bill. For the repair 20 is right. To run on, 600
   makes about 4.3 million calls a month and loses no march; 400 makes 6 million and is worth it once 60 marches a turn are
   usual.
4. The machine stays awake and is watched for as long as the repair takes: no sleep, no operating system update that
   restarts it, `world-watch` with a test alert that has arrived. Everything heavy on it rests.
5. The repair has been rehearsed to the end on a copy of World 4 (§10.5).
6. The keeper's tests that use keys have passed once on the final commit.
7. The watch knows that the public door is closed on purpose: `node scripts/devnet/world-catchup.mjs --world 4 --before` says how to
   mark it, and whether the repair may begin. Without the mark "not repaired yet" arrives every six hours, however well it goes.
   Here it can only answer "Do not begin yet": the old herald does not know where the keeper's report is. Set the mark and go on;
   the answer that counts comes at the end of step 4 (§10.3).

The new herald goes first (§10.3 step 4): it says in `/h/status` how far the turns are settled, and with `--keeper-health <the
keeper's journal>.health.json` also the keeper's money and pace. The watch and `world-catchup.mjs` read both there. Where the
two programs run as two users (the systemd units do), put that file in a directory both can enter (`health_file` in
`keeper.toml`). The old herald's archive has the same format, so nothing is read again.

### 10.2 What it costs

SOL at devnet's 2,575 lamports per byte, with 67 provinces, by the keeper's own reckoning (`--check-funding`). It is an upper
bound, on purpose: a turn that is settled late costs less than half of the fees it is reckoned with. "Start" is 09:00 JST on
that day.

| start | 12-27 | **12-28** | 12-29 | 12-31 | 01-02 |
|---|---|---|---|---|---|
| turns to catch up | 905 | **1,049** | 1,193 | 1,481 | 1,769 |
| what the keeper's wallets always hold | 3.4 | **3.4** | 3.4 | 3.4 | 3.4 |
| the gap, at once: fees, anchors, the seeds of its last 256 turns | 14.4 | **16.2** | 18.0 | 21.7 | 25.4 |
| the two days after it, before the first deposits come back | 7.9 | **7.9** | 7.9 | 7.9 | 7.9 |
| **on hand before the start, at the least** | **25.7** | **27.5** | **29.3** | **33.0** | **36.7** |

Of the gap's sum about two thirds come back when its turns are archived, two days later. (If players had marched in every one of
the missing turns, up to 9 more would be out until then for 1,049 turns. In World 4 nobody has.) With more on hand the world
runs on longer without anybody's help: a day costs about 1.2.

In the test the keeper had 12.8 SOL out of its wallets when it had caught up 1,049 turns, and 22.6 at the most, two days
after the start. About 8 came back in the day after that. About 13 stay out: half of that is what a running world of this
size always has lent out, the rest is spent. What the keeper does not need runs the world afterwards. Read the
rent rate again before using these numbers, or let the keeper say it: `--check-funding` counts the turns the world is behind.

### 10.3 The repair, step by step

**Three rules.** No SOL moves before the old keeper is stopped and replaced: it still runs, waits for money, and would spend it
at once with the old program. The old keeper is never started again (§10.4). A program that runs is never overwritten with
`cp`: on this Mac macOS then killed the new one as soon as it started (exit code 137); `put` below replaces it.

`<new>` is the commit the programs were built from, `<built>` their folder. The blocks can be pasted one by one; they have no
comments in them, because an interactive zsh takes a `#` behind a command for a part of it. In a new window type the first
block again. What a launchd job of `scripts/devnet/production/mac/` runs starts again after a `kill`. For the herald and the judge that
is right (step 4). The keeper's job is taken out first, if there is one: `launchctl bootout gui/$UID/local.wylls.w4.keeper` (step 5).

1. The new programs beside the running ones. The numbers of the two lists must be the same.
   ```sh
   cd ~/wylls-devnet-run/world4
   V=<new>
   B=<built>
   put() { cp -p "$1" "$2.next" && mv -f "$2.next" "$2"; }
   ```
   ```sh
   for p in keeper herald; do cp -p $B/bin/frontier-$p bin/frontier-$p.$V; [ -e bin/frontier-$p.before-repair ] || cp -p bin/frontier-$p bin/frontier-$p.before-repair; done
   (cd bin && shasum -a 256 frontier-*.$V); cat $B/SHA256SUMS
   ```
2. A copy of the settings, and the changes of §10.1 step 2 in the copy only. `keeper.toml` itself stays as it is until step 5:
   the old keeper with the new settings would spend what stands in the march wallets.
   ```sh
   for x in before-repair repair; do [ -e keeper-a/keeper.toml.$x ] || cp -p keeper-a/keeper.toml keeper-a/keeper.toml.$x; done
   sed -e '/^reveal_floor/d' -e '/^send_spare_lamports/d' keeper-a/keeper.toml.before-repair > keeper-a/keeper.toml.repair
   echo 'feed_shared_archive = "herald-4/findex/archive"' >> keeper-a/keeper.toml.repair
   diff keeper-a/keeper.toml.before-repair keeper-a/keeper.toml.repair
   ```
3. **Look at the money; move none yet.** Neither command signs or sends anything, and both may run beside the running keeper.
   The first prints the four addresses for step 6. The second ends with 0 (enough), 3 (not enough, and it says how much) or 2
   (the RPC could not be asked: again).
   ```sh
   bin/frontier-keeper.$V --config keeper-a/keeper.toml.repair --print-addresses | grep '^funder'
   bin/frontier-keeper.$V --config keeper-a/keeper.toml.repair --check-funding; echo "exit code $?"
   ```
   Look the four addresses up on the chain once: they got SOL in December and paid the turn wallets. Only then do they go into
   what r0ze is given for step 6.
4. **[r0ze: stop and start the herald]** The old keeper may run on meanwhile: it does not use the herald.
   ```sh
   [ -e run-herald-w4.sh.before-repair ] || cp -p run-herald-w4.sh run-herald-w4.sh.before-repair
   sed 's|--relay 127.0.0.1:41233|& --keeper-health keeper-a/keeper.journal.sqlite.health.json|' run-herald-w4.sh.before-repair > run-herald-w4.sh.repair
   grep -c -- '--keeper-health' run-herald-w4.sh.repair
   ```
   When that says 1:
   ```sh
   put run-herald-w4.sh.repair run-herald-w4.sh && put bin/frontier-herald.$V bin/frontier-herald && cmp bin/frontier-herald bin/frontier-herald.$V && echo in place
   ps -axo pid,ppid,command | grep -E 'world4/(run-herald-w4|bin/frontier-herald)' | grep -v grep
   ```
   `kill` the supervisor `run-herald-w4.sh` first and the herald second, wait a minute and look with `ps` again. If one herald is
   there, a launchd job has started the new one: do nothing. If none is there, start it once: with the job
   `launchctl kickstart gui/$UID/local.wylls.w4.herald` (a job that found a herald started by hand has ended, and does not come
   back before the next login), else
   ```sh
   nohup /bin/zsh ~/wylls-devnet-run/world4/run-herald-w4.sh >/dev/null 2>&1 &
   ```
   It is right when `/h/status` has `settling` with the turns of §10.2 as `lagTurns`. `state` is `behind` for the first 30
   minutes and `stopped` after that; `settling` is `null` until the first read has ended; `"keeper":{"report":"none"}` is
   normal until the new keeper runs.
   Then wait five minutes (the watch has looked at the new herald once by then) and ask again:
   `(cd <checkout of main> && node scripts/devnet/world-catchup.mjs --world 4 --before)`. Step 5 comes when its last line says
   "It can begin". Where a line is marked NO, do what it says (for villages that an AI plays: `"residents": null` in the settings
   of the watch).

   **[r0ze: stop and start the judge]** The judge of the world goals is started anew too ([WORLD4-JUDGES.md](WORLD4-JUDGES.md)), before
   step 7: every five minutes the old one asks the public node for the whole map, call after call until it is refused, and the keeper
   needs those calls. The new one needs three calls for a look. Its loop file names the checkout it runs from; that has to be one with
   the new version:
   ```sh
   grep -c 'wholeLines' <checkout of main>/permutation-gateway/src/frontier/devnet-world4-judges.mjs
   node <checkout of main>/permutation-gateway/src/frontier/devnet-world4-judges.mjs --replay world-goals-4/archive-w4.jsonl
   [ -e run-world-goals-w4.sh.before-repair ] || cp -p run-world-goals-w4.sh run-world-goals-w4.sh.before-repair
   sed 's|^SRC=.*|SRC=<checkout of main>|' run-world-goals-w4.sh.before-repair > run-world-goals-w4.sh.repair
   put run-world-goals-w4.sh.repair run-world-goals-w4.sh && grep '^SRC=' run-world-goals-w4.sh
   ps -axo pid,ppid,command | grep -E 'wylls-devnet-run/world4/(run-world-goals-w4|world-goals-4 )' | grep -v grep
   ```
   The first line must print a number above 0. The second must say `replayed … readings` with one above 0 (0: there is no such file);
   when it says `the judge does not start`, do not exchange it ([WORLD4-JUDGES.md](WORLD4-JUDGES.md), "When the judge does not
   start"). The last one shows the loop and the program. `kill` the loop first and the program second, wait a minute, look with `ps`
   again. If there is a new loop with a new program, a launchd job has started them: do nothing. If neither is there, start it once,
   with its job (`launchctl kickstart gui/$UID/local.wylls.w4.world-goals`), else
   ```sh
   nohup /bin/zsh ~/wylls-devnet-run/world4/run-world-goals-w4.sh >/dev/null 2>&1 &
   ```
   Look with `ps` once more: one loop and one program, no more. The version before and a new one side by side spoil the record.
   It is right when `tail -3 world-goals-4-judge.log` says, within ten minutes, `marker not posted (16 rings are open, it waits for
   ring 128)` (the version before says nothing in brackets). The number grows with the world. Once ring 128 is open the line says
   `no village yet on its 7 Provinces, -128,62 to -128,68`: the marker is posted when the first village stands there, and stays for
   good. That is where the page puts a newcomer of any nation first, so the owner's own trial village before the opening posts it,
   if the place is left as the page has chosen it (the page's other choices may be elsewhere). **Its trial march does not go to the marker's
   tile:** 100 soldiers who stay there for a day win the marker before the door opens, and there is no second one.
   **The new judge has to run before the door opens:** while all seven have a village, no marker is posted.
5. **[r0ze: stop the keeper]**
   ```sh
   ps -axo pid,ppid,command | grep -E 'world4/(run-keeper-w4|bin/frontier-keeper)' | grep -v grep
   ```
   `kill` its supervisor `run-keeper-w4.sh` first and the keeper second (the other way round the supervisor starts the old
   keeper again after five seconds). When the line above prints nothing any more, copy the keeper's memory and replace the
   program and the settings. The key files stay where they are. While either still runs, both lines do nothing (the first one
   prints it).
   ```sh
   ! pgrep -fl 'world4/(run-keeper-w4|bin/frontier-keeper)' && mkdir -m 700 keeper-a.before-repair && cp -Rp keeper-a/keeper.journal.sqlite* keeper-a.before-repair/ && sqlite3 "file:$PWD/keeper-a.before-repair/keeper.journal.sqlite?mode=ro" 'pragma quick_check; select count(*) from attempts;'
   ! pgrep -f 'world4/(run-keeper-w4|bin/frontier-keeper)' >/dev/null && [ -s keeper-a.before-repair/keeper.journal.sqlite ] && put bin/frontier-keeper.$V bin/frontier-keeper && put keeper-a/keeper.toml.repair keeper-a/keeper.toml && cmp bin/frontier-keeper bin/frontier-keeper.$V && cmp keeper-a/keeper.toml keeper-a/keeper.toml.repair && echo replaced
   ```
   Not one step further before this has said `ok` and `replaced`. If the first line says `File exists`, an earlier copy is in the
   way: set it aside and begin with the first line again.
   ```sh
   mv keeper-a.before-repair keeper-a.before-repair.old
   ```
6. **[r0ze: the SOL, the amount and its source]** Once, by hand, the same amount to each of the four funders, with
   `solana transfer` as in §4. No tool takes SOL out of the keeper's wallets again. Then count, whatever the sender's screen
   said: this must end with 0, and `SOL now` in the row `funders` must be what was sent (0 comes with half of it, too):
   ```sh
   bin/frontier-keeper --config keeper-a/keeper.toml --check-funding; echo "exit code $?"
   ```
7. **[r0ze: start the keeper]**
   ```sh
   nohup /bin/zsh ~/wylls-devnet-run/world4/run-keeper-w4.sh >/dev/null 2>&1 &
   ```
   It needs no special mode: it posts the anchors of the newest turns as they come and fills the gap from the oldest turn on.
   If the RPC or drand does not answer, it waits and asks again every ten seconds.
8. The launchd job `keeper` comes last, once the new keeper settles turns: loaded while none runs, it starts whatever lies in
   the run directory. Beside a keeper that was started by hand it waits, and takes over when that one ends.

### 10.4 While it runs

`node scripts/devnet/world-catchup.mjs --world 4` says how far it is, how fast it goes and how long the money lasts. The
keeper's log has the same in its lines with `settled through` and `money`. In its first minutes it says that no Province is
known yet.

With nobody playing, on the public RPC's limits, the test (67 provinces, 1,049 turns behind at the start) and the rehearsal on a
copy of World 4 (735 turns behind):

| hours since the start | test: turns left | SOL out | rehearsal, 735 turns: left | SOL out |
|---|---|---|---|---|
| 1 | 995 | 1.1 | 650 | 1.7 |
| 2 | 881 | 1.9 | 500 | 3.8 |
| 3 | 743 | 3.7 | 338 | 5.8 |
| 4 | 569 | 5.9 | 200 | 7.6 |
| 5 | 419 | 8.0 | 86 | 8.7 |
| 6 | 269 | 10.0 | 1 | 8.4 |
| 7 | 83 | 12.2 |  |  |
| 8 | 1 | 12.8 |  |  |

The rehearsal was as fast as the test, about 130 turns an hour: by that, 1,049 turns take eight to nine hours. Without
the shared archive the test took eleven, and a second session measured 10.6 to 10.8: count on about eleven, at best eight. The
first hour looks slow in both. `SETTLING HAS STOPPED`, once, about half an hour after the start is normal: the first turn is
settled a few minutes later.

**If the gap has not become smaller after two hours, stop the keeper (below) and look why.** Where `stuck` names `feed`, `journal` or
`write`, or the program refuses what it is sent, another RPC cures nothing, and what is held goes on growing while it runs.
**Otherwise change to an RPC of its own without waiting** (§10.1 step 3) **and start again:** on a very crowded chain the public one
never caught up in the test, one of its own did in 4.2 hours.

**Stop and look** when one of these is true: in the first five days, and only then, the three sums of the `money` line (`funders`,
`turn wallets`, `march wallets`) together are 25 SOL or more below what `--check-funding` showed in step 6, whatever the line
itself says (in healthy runs at most 23.5 were out; `money ok` counts rent that is long overdue as coming back, so it would go on
saying so if the program refused every archive; add 1.7 for each day the start is later than 28 December. After five days the
rent is back and the line no longer counts: a healthy world goes on spending about 1.25 a day. What `world-catchup.mjs` calls left
is without the part that always stays in the wallets; do not compare that); `turns_per_hour` stays below 12
for two hours (the clock makes 6 an hour); from the second hour on a settled turn costs more than 0.03 SOL (0.006 to 0.014 is
normal; the first hour always looks dearer); `stuck` in the keeper's file has said the same for 15 minutes. (Not when `by` is
`node` or `pass` and the herald's `unreadSecs` grows, too: then the RPC does not answer, and no SOL is spent.) What is settled
stays settled. What is held comes back 48 h after it was posted, and only while the keeper runs. While it stands, six more
turns are missing every hour.

- **Is SOL missing?** Only `--check-funding` decides that. The words `low`, `critical` and `empty` in the log never do by
  themselves. It says 0: there is enough. It says 3: stop the keeper and find out why before anything is added (with the sum of
  §10.2 it does not happen before the world has caught up).
- **`WARNING:` lines are normal until it has caught up:** it says with every turn that it is behind. What counts is the word
  behind `money`. In the first ten minutes the line may end with `UNPAID: … the funders are filling the wallets`.
  That is no fault: SOL is on its way from the four funders to the 32 wallets that pay for the turns. In the first hour it may
  say `critical` with enough in hand: the price of a turn is measured then, on few turns (in the rehearsal "46 days left" became
  6 and was above 20 again in the second hour). `empty` for more than ten minutes while `--check-funding` says 0: the top-ups do
  not arrive, and the next `WARNING:` says why (the RPC does not answer, for example). `left the keeper's wallets … somebody else has the keys` means
  what it says, unless the operator took SOL out: stop the keeper and look.
- **Its transactions were refused for hours** (a wrong setting, a node that refused everything) and the cause is cured: stop
  the keeper and start it again as in step 7. It repeats a refused write after pauses that double each time and can reach
  hours, and it knows them only in memory.
- **It has caught up** when `settling.state` has been `ok` for 12 turns and every province is settled through the turn before the
  last. The keeper stays on. For two days more the sum of its wallets goes down, until the first rent comes back. All of
  the gap's rent is back about 90 hours after the start on the public RPC, 57 on one of its own, and after about five days if
  people play. Compare the sum once a day with what is expected: at 1,049 turns about 13 SOL are out when it has caught up, 22
  after two days, 14 after four.
- **Then the world grows on.** World 4's `keeper.toml` tells the keeper to open rings and provinces (`extend`, `wide_rings`),
  and it goes on where it stopped: in the rehearsal there were 129 rings, 115 ordinary provinces instead of 73, and 108 wide
  ones 31 hours after the start, and every turn was still settled in time, then and in the 36 hours after it. Leave it so, or
  set `extend = false` and take `wide_rings` out before the start.
- **It was stopped on the way** (the machine, a fault): start it again with the same journal. It goes on where it was (tried in the
  test in the middle of 1,049 turns, 9 to 200 times in a run: no turn left out, nothing paid twice). At a start it waits for its
  first read only; after that an error of the RPC ends it, and the supervisor starts it again. It gives up after five ends
  within 60 seconds each: then read the log first.
- **If it goes wrong:** stop the new keeper (the supervisor first) and leave it so. After step 8 begin with
  `launchctl bootout gui/$UID/local.wylls.w4.keeper`: after a `kill` alone it is back in about two minutes. The world is as stuck
  as before, and no SOL is spent. What was moved stays in the four funders; what is held comes back once a repaired keeper runs
  again. **Do not start the old keeper:** it spends what it finds and
  settles four turns an hour, fewer than the clock makes. The old herald may come back
  (`put bin/frontier-herald.before-repair bin/frontier-herald`, then stop and start as in step 4; it ignores `--keeper-health`).
- **It keeps its wallets for good,** also on another machine: with new ones it would take the rent that still goes back to the
  old ones for spent, and might say `critical` wrongly.
- **The saved journal** is for a journal that cannot be opened any more, and for nothing else. With no keeper running:
  ```sh
  mkdir -m 700 keeper-a.broken && mv keeper-a/keeper.journal.sqlite* keeper-a.broken/ && cp -Rp keeper-a.before-repair/keeper.journal.sqlite* keeper-a/ && sqlite3 keeper-a/keeper.journal.sqlite 'pragma quick_check;'
  ```

| risk | |
|---|---|
| never done on a real chain | in the test 1,049 turns were caught up after 8 hours on the public RPC's limits and after 2 on an RPC with 50 calls a second; on a copy of World 4: §10.5 |
| the public RPC | about 8,300 transactions and 25,000 calls for 1,049 turns. World 3's and World 4's services share the same limit. World 4's herald lost it about every 35 minutes, mostly for less than one; with the same outages the test needs no hour more |
| it stops half-way | the world is as stuck as before, and the SOL is spent or held |
| marches | there has never been one in World 4. In the test none was lost while catching up: the keeper opens the reveal windows a few turns at a time. A keeper that stays **down** while a window is open (five minutes) loses the marches in it |

### 10.5 Rehearsed on a copy of World 4

The final keeper ran on a copy of World 4's public accounts and its 7,057 transactions, with the program that is on chain, in LiteSVM, at the public RPC's limits and with the herald's archive shared. 735 turns behind were caught up after 6 hours and 399 after 4. The run with 399 went on until hour 68: every turn was settled in time, at most 14.4 SOL were out of the wallets (hour 49), and then the archives of the gap brought it back to 8.9 within five hours; the program refused none of them. Without the shared archive an earlier commit needed 9 and 6 hours instead of 7 and 4. No march was in it, because World 4 has never had one.

### 10.6 If there is ever another world: what must be settled before it is announced

These are part of the announced parameters, and no instruction changes them later. (The RPC is not: it can be changed at any
time.)

| setting | World 4 | choices |
|---|---|---|
| **who may join** (`join_gate`) | no gate: whoever pays for their own join is in | **a gate key**: every join must also be signed by that key (error 59 `JoinGate` without it), so the operator's server decides who comes in. One key for the life of the world: if it is lost, nobody can join any more; if it leaks, there is no gate. **No gate**: as World 4 |
| **an end** | none | **none**: the world never ends, `EndSeason` is refused and the setup is never paid back. **An end** at most 4,032 turns (28 days) after the start: 72 h later the operator closes it and gets the setup back. World 4's rules exist only without an end; with one they need a new preset |
| **the setup** | 57 = 36 (province funds) + 20 (defence pool) + 1 (bond) | 36 was sized for a rent of 5,080 to 6,960 lamports per byte. At 2,575 the check on the outermost ring needs 9.9 in all, but every province that opens is paid from it too. A smaller number needs a new preset |
| the earliest creation | – | at least 24 h after the announcement. From then on the world must be created within 7 days |

Fixed by the program, not a choice: 16 regions, 600-second turns, 48 hours before an anchor can be archived.

**A gate needs code first.** Today nothing on devnet can create or serve a gated world:

- `frontier-operator` takes the parameters from a fixed list of presets, and all of them have no gate;
- the page refuses to join a world with a gate (`controller.mjs`, the `join` action of devnet play);
- the gateway signs with the gate's key only against an invite (`POST /f/join`), not under its own limits for new
  players;
- the join of an AI resident and of an MCP player has not been checked with a gate.

**Its own program id.** Two played seasons have never shared one program (seasons 1 and 2 of World 3's program were
announced and aborted). The herald reads everything its program ever did, and the log records do not say which season
they belong to, so a second season would mix World 4's events into the new world. World 4's program file can be
deployed unchanged under a new id (no id is compiled into it): new keys as §2, then §4 to §6 with a profile of its own.
