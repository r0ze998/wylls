# World 4 dry run — localnet only (2026-12-08, world4-dryrun)

> **要約（日本語）**
>
> 1. world 4 の program を**ローカルだけで**作って測りました（devnet には一度もつないでいません）。中身は main
>    8ca9f376c ＋ 時代 2/3 V2 の束（#507→#512→#514→#530、#535）＋ ⑪ 切片 5（#560、Season 結び付け Q-VPR560-1 A 入り）
>    ＋ F 倍率の直し（Q-BH7-1 (a)、2 行）。⑥ 切片 5 は**まだコードがない**ので入っていません。
> 2. devnet に出せる形（devnet-playable）の `.so` は **3,610,512 B**（main より +29,944 B、sha256 `95844c69…c390`）。
>    ⑪ と ②⑨⑩ は今のコードでは devnet 用の build に**入れられません**（lib.rs が拒否）。別レーンで測ると ⑪ +92,024 B、
>    ②⑨⑩ +290,024 B。全部入りの見込みは約 3,992,560 B（＋⑥）、新しい program id なら rent は約 25.4 SOL（5,080/B）。
> 3. CU：Reveal（キーパー形）**27,865 / 28,000**（残り 135）、ResolveFromInputs 289,165 / 290,000（残り 835）が細い所。
>    ⑪ の命令は最大 34,556（ExtCall）。world 3 の 6,783 取引を world 4 の `.so` で再実行すると **7 件が違う**が、
>    7 件とも F の直し（11,000 → 10,000）だけが原因（main の `.so` では 0 件）。→ world 3 の program の upgrade には使えない＝
>    Q-W4B-1 (a) 新しい program id が必要、の裏付け。
> 4. ローカルの chain に world 4 の `.so` を置き、`frontier-operator` で **world 4（season 4, preset
>    `S1_DEVNET_TERRITORY_FAST`, params `43239272…`）を作成**：Announce → Create → BeaconLogs → Shards×6 がすべて着地、
>    費用は offline の見積もり 57.139689040 SOL と 1 lamport まで一致。別に play-local（V2・fast-v1・AI 4 国の戦争）で
>    村を建てて約 50 ターン遊びました（音は消音）。
> 5. Q-W4B-1〜8 は未回答なので ★推奨で仮定（下の表）。新しい質問 **Q-W4DR-1**（⑪/⑥/②⑨⑩ が devnet build に入れられない今、
>    world 4 を「A–C だけ」で先に出すか、全部入りのレーンができるまで待つか）。devnet の実行手順は §6。

> **Update (world4-build, 2026-12-18):** the F fix (C) is now in the code, gated per world
> (`clash_model::ArrivalHold`, from the Season's `pacing` byte: world 4 ×1.0, world 3 unchanged), not the patch
> below; the build is `316a560d…b1ce` (3,610,880 B) and replays world 3 with 0 differences. The deploy steps are in
> `WORLD4-DEPLOY-RUNBOOK.md`, which replaces §6 here.

Status: **dry run, localnet only.** No devnet RPC, no deploy, no SOL, no real key. Every number below is measured in
this run unless it says otherwise. Evidence: operator state dir `evidence/world4-dryrun/` (logs, CU tables, operator
output, screenshots). Plan: `docs/frontier/devnet/WORLD4-BUNDLE-PLAN.md` on draft PR #555 (not on main yet).

## 1. What was built

| Part | Source | In the devnet-playable build? |
|---|---|---|
| base | origin/main **8ca9f376c** (#533) | yes |
| A #279 pacing | on main | yes |
| B era 2/3 V2 | grok/fix-wide-research-page **ad077fcd6** (#530 on #514 on #512 on #507) + grok/fix-fpk507-1 **8b70552b2** (#535) | yes (no cargo feature; V2 = the `SetResearchRule` switch) |
| C F multiplier (Q-BH7-1 a) | `scripts/world4-dryrun/f-multiplier-q-bh7-1.patch`: `clash_model.rs` / `world_index/resolve.rs` read `of_faction_v3` | yes |
| G ⑪ slice 5 | grok/item11b-slice5 **106dea709** (#560, incl. 56307e97e Season binding, Q-VPR560-1 A) | **no** — `lib.rs:705` "ext-lane-experimental never enters the devnet-playable build"; measured as `localnet-ext-sbf` |
| F ②⑨⑩ | on main (`coexist-experimental`) | **no** — `lib.rs:659`; measured as `localnet-coexist-sbf` |
| H ⑥ slice 5 | **does not exist** (no branch, no PR) | — |
| D centre switch, E R5a, I win paths, J prize | not program work in this run (D/E are params; I off-chain; J separate program) | — |

Rebuild the exact tree (tree hash `78c61249…` checked twice):

```sh
scripts/world4-dryrun/integrate.sh ~/Projects/wylls-grok-wt/world4-dryrun-int
```

## 2. Size (measured, cargo-build-sbf 3.1.9, release profile)

| Artefact | so_len | sha256 (first 16) | note |
|---|---|---|---|
| main devnet-playable | 3,580,568 | d44b76ab83e4de7f | program_hash 7d8c3368…; baseline |
| **world-4 devnet-playable** | **3,610,512** | **95844c69f371ddc1** | program_hash `4b23f9d82fbd917e00368a3e2b65888ed174e4e728339f469954b17b8167a2e3`; max_len 4,513,792; +29,944 vs main (era stack + F) |
| world-4 localnet-land (baseline for the lanes) | 3,823,584 | 2edbcde2cef46613 | also the play-local `.so` |
| world-4 localnet-ext (⑪) | 3,915,608 | f6d674cd5ff18656 | **+92,024** over land |
| world-4 localnet-coexist (②⑨⑩) | 4,113,648 | 8823aa06b687d1b2 | **+290,024** over land |
| world-4 S1 release | 1,437,728 | d46897346c233c20 | the CU suite's S1 build |

Estimate of an all-in world-4 artefact (does not exist): 3,610,512 + 92,024 + 290,024 = **≈ 3,992,560 B** + ⑥ (unknown).

Rent for a **new program id** (Q-W4B-1 a), ProgramData = 45 + max_len, max_len = round_up(1.25 × so_len, 4096)
(the devnet profiles' `maxLenRule`), rent = (128 + len) × rate, plus the 36-B Program account:

| so_len | max_len | 5,080 /B | 6,960 /B |
|---|---|---|---|
| 3,610,512 (today's world-4 devnet-playable) | 4,513,792 | 22.9318 SOL | 31.4183 SOL |
| ≈ 3,992,560 (all-in estimate) | 4,993,024 | 25.3663 SOL | 34.7538 SOL |

Season start (operator, measured locally and offline, identical): **57.139689040 SOL** at 5,080 (incl. the 1 SOL bond,
56 SOL of province/defence floats).

## 3. Compute (measured)

### 3.1 S1 instructions (LiteSVM, world-4 S1 release + test-beacon, full suite with `PSF_CU_LOG`)

Thinnest margins against the S1 limits (`frontier-abi/src/v2/budgets.rs`; Reveal's S1 limit 28,000; settling owner
instructions get +20,000 `S1_SETTLE_EXTRA_CU`):

| Instruction | world-4 max | limit | spare |
|---|---|---|---|
| **Reveal, keeper profile** | **27,865** | 28,000 | **135** (two-instruction profile 27,635; keeper requests 32,000) |
| ResolveFromInputs | 289,165 | 290,000 (gate) | 835 |
| PostAnchor / PostSeed | 339,149 / 339,204 | 345,000 | ≈ 5,800 |
| PostBeacon | 332,469 | 340,000 | 7,531 |
| GatherClash | 46,641 | 49,000 | 2,359 |
| Depart | 24,066 | 24,500 (gate) | 434 |
| FileTicket | 17,154 | 18,000 | 846 |
| CreateSeason | 45,283 | 48,000 | 2,717 |
| Harvest / Build / Train | 31,383 / 33,434 / 27,246 | v2 row + 20,000 = 37,500 / 42,000 / 37,500 | ≥ 6,000 |

`cu-table.py --check` exits 1: MEASURED is stale on many rows and Harvest/Build/Train exceed the bare v2 gate — both
were already true on the era base (reports/era23-effects.md) and on main (S1 settle extra not modelled by the script).
Full table: `evidence/world4-dryrun/cu-table.txt`.

### 3.2 Playable lane, per instruction (world-3 replay on the world-4 devnet-playable `.so`)

`world3_replay_identical` re-executes the 37 committed playable-lane recordings (6,783 transactions) under world 3's
`.so` (245ce1ab fixture) and the world-4 `.so`. Biggest per-instruction maxima (all requested at 1,400,000 by the lane
clients):

| Instruction | world 3 | world 4 | Δ |
|---|---|---|---|
| WideOpenProvince | 535,432 | 535,428 | −4 |
| WideSettleTicket | 515,877 | 515,941 | +64 |
| PostAnchorMulti | 377,792 | 377,792 | 0 |
| WideReveal | 340,033 | 340,209 | +176 |
| WideDepart | 151,503 | 151,567 | +64 |
| Muster (largest Δ) | 15,484 | 15,706 | +222 |

Full table: `evidence/world4-dryrun/world3-replay-cu-by-ix.txt` (`scripts/world4-dryrun/cu-by-ix.py`).

### 3.3 ⑪ extension instructions (LiteSVM `ext_lane`, 7/7 pass)

| ExtWriteManifest | ExtPublish | ExtSetStatus | ExtGrant | ExtCall | ExtWithdraw |
|---|---|---|---|---|---|
| 10,317 | 30,000 | 3,227 | 16,082 | 34,556 | 22,614 |

(max per kind over the suite; no CU rows exist for 0xE8–0xED yet — a deploy gate per the Cargo comment.)

### 3.4 World 3 is NOT unchanged by the world-4 `.so`

- main's devnet-playable `.so`: 6,783 re-executed, **0 differing**.
- world-4 devnet-playable `.so`: **7 differing**, all WideSettleTicket (0xDC). In each, the only account change is one
  entry's stored `dealt_bps`: **11,000 → 10,000** (Province entry 0 byte 18), plus the province digest and the PS2
  record derived from it. That is exactly the Q-BH7-1 fix (F ×1.10 → ×1.0 on arrivals that stay). The era stack and ⑪
  change nothing in these recordings.
- Consequence: this `.so` must not upgrade `GGFRJr9d…` while world 3 runs (it would change F mid-world) → matches
  Q-W4B-1 (a). If (b) were chosen, Q-W4B-3 would need a gate.

## 4. Local world 4

### 4.1 Created through the real operator path (loopback chain, world-4 devnet-playable `.so`)

```sh
# operator + localnet (release): see scripts/world4-dryrun/local-create.sh header
scripts/world4-dryrun/local-create.sh <repo> <repo>/permutation-frontier/target/deploy-devnet-playable-sbf/permutation_frontier.so \
  <local profile> <TEST authority key file> <TEST program id> <TEST authority pubkey> 41645 <out dir>
```

- Profile: world 3's `devnet-new-world-profile.json` with `cluster: localnet`, a loopback `rpcUrl`, season id 4, preset
  `S1_DEVNET_TERRITORY_FAST`, TEST keys made for the run (`scripts/world4-dryrun/make-local-profile.py`).
- The operator recognised the program: `sha256 95844c69… markers PSF_DEVNET_PLAYABLE_BUILD`, SEND GATE OPEN (loopback).
- Landed: AnnounceSeason 11,279 CU · CreateSeason **45,411** · InitBeaconLogs 75,361 · InitShards ×6 39,718 each;
  status **Created**, params hash **43239272c75632e348106933ce488a7ce367236f7a83a59417fae9f0e720092d** (= #279's
  offline world-4 hash), genesis round from quicknet. WideSetRules waits for keeper A's ConsumeGenesisSeed (exit 3), as
  on devnet; keeper A was not run here.
- Spent 57,138,546,120 lamports + WideSetRules' 1,142,920 = the offline plan's 57,139,689,040 exactly.

### 4.2 A short game (play-local, ports 41620–41641)

```sh
FRONTIER_LOCAL_RESEARCH_V2=1 scripts/play-local.sh --wide --pacing fast-v1 --ai 4 --port 41620 --no-open --minutes 40
```

- Lane `.so` = world-4 localnet-land (2edbcde2…, same source). Launcher rules: `S1_DEVNET_WIDE_7D` + pacing fast-v1 +
  centre free (byte 81 = 1); the V2 research switch sent at setup (`WideSetResearchRule`, TEST path).
- Muted headless Chromium (own profile, `--mute-audio`, page sound off): joined Cinder, founded the hamlet Sostead at
  turn 149, played to turn 196 beside 4 war AIs (marches revealed and settled; one AI march missed its reveal window
  under machine load 80, settled home as the program does). Screens: `evidence/world4-dryrun/shots/`.
- Gap: play-local cannot run `S1_DEVNET_TERRITORY_FAST` (territory keep holder) or the devnet-playable `.so` itself;
  the territory part is covered by 4.1 only up to Created.

## 5. Assumptions (Q-W4B-1..8 unanswered → ★ recommended options)

| Q | Assumed | Effect on this run |
|---|---|---|
| Q-W4B-1 | ★(a) new program id | rent table §2; replay §3.4 shows (b) would change world 3 |
| Q-W4B-2 | ★(a) everything, checkpoint → (c) | (a) and (c) are **not buildable** today (§1) → Q-W4DR-1 |
| Q-W4B-3 | n/a under (a) | — |
| Q-W4B-4 | ★ yes, centre free | play-local already plays centre-free; `S1_DEVNET_TERRITORY_FAST` still has `centre = CENTRE_PLAYABLE = CENTRE_CONCORD` (`presets.rs:817,828`; the page flag has not landed). **Done by world4-centre (r0ze 12-18 01:00 item 5, Q-W4B-4 a):** the page flag landed (frontier-v3.wasm `generate_province_in` / `plan_path_in` / `path_cost_in`, `wasm.mjs centreKernel`), world 4's preset is now `S1_DEVNET_WORLD4` = `S1_DEVNET_TERRITORY_FAST` with byte 81 = 1; `CENTRE_PLAYABLE` stays `CENTRE_CONCORD` (world 3 unchanged). See `WORLD4-DEPLOY-RUNBOOK.md` §0 / §9 |
| Q-W4B-5 | ★ keep both | needs a second service set (ports) for world 4 |
| Q-W4B-6 | ★(a) every new instruction checkable | ⑪ VE not in `verify()`, ⑨ no check, research not replayed → blocks ⑪/②⑨⑩ |
| Q-W4B-7 | ★(a) off-chain judges | no program work |
| Q-W4B-8 | ★(b) prize later | not built |

**Q-W4DR-1 (new, blocked on r0ze):** today one artefact cannot carry ⑪ or ②⑨⑩ with the devnet-playable lane
(`lib.rs` 659/705; no `devnet-world4-sbf` feature, no registry rev 9 bits), and ⑥ slice 5 does not exist. Deploy world
4 now with what the devnet-playable build carries (A pacing + B era V2 + C F fix; ≈ 3.61 MB, Q-W4B-2 (b)), or wait for
a combined world-4 lane (new feature + version allocation + LiteSVM/budget rows + verifier checks)? Recommendation: (b)
now — A–C are measured and world-3-safe on a new id; ⑪/⑥/②⑨⑩ join a later world (a version change is a new world
anyway).

## 6. The later devnet run — exact commands (DO NOT run without the owner's go; nothing here was run on devnet)

Prerequisites: #507→#512→#514→#530/#535 merged (PLAY507 OK, verified), a Q-BH7-1 PR merged (the patch in
`scripts/world4-dryrun/`), #560 merged if ⑪ is wanted later; merged commit **M**; Q-W4DR-1 answered.

```sh
git checkout M                                            # clean checkout of the merged commit
scripts/build-frontier-devnet-playable-sbf.sh --twice     # → file_sha256 H, so_len (expect ≈ 3,610,512)
(cd frontier-node && cargo build --locked --release -p stack -p verify \
   --features stack/playable-lane,verify/playable-lane --bin frontier-operator --bin frontier-verify)
B=frontier-node/target/release/frontier-operator
# a world-4 profile: copy scripts/devnet/devnet-new-world-profile.json →
#   programId = the NEW program keypair's address, season.preset = S1_DEVNET_TERRITORY_FAST, operator.seasonId = 4,
#   drop operator.seasonAddress, program.expectedSha256 = H (+ expectedSoLen / expectedProgramHash), new services ports
$B --profile scripts/devnet/devnet-world4-profile.json --offline
#   expect: params hash 43239272c75632e348106933ce488a7ce367236f7a83a59417fae9f0e720092d; total 57.139689040 SOL at 5,080
export PATH="$HOME/solana-4x/bin:$PATH"                   # 4.x CLI (3.1.9 cannot deploy this ELF)
solana-keygen new --no-bip39-passphrase -o ~/wylls-devnet-keys/program-world4.json    # [r0ze] new program id
solana-keygen new --no-bip39-passphrase -o ~/wylls-devnet-keys/buffer-world4.json     # resumable, no phrase printed
solana program deploy permutation-frontier/target/deploy-devnet-playable-sbf/permutation_frontier.so \
  --url https://api.devnet.solana.com --keypair ~/wylls-devnet-keys/deployer.json --fee-payer ~/wylls-devnet-keys/deployer.json \
  --program-id ~/wylls-devnet-keys/program-world4.json --upgrade-authority ~/wylls-devnet-keys/authority.json \
  --buffer ~/wylls-devnet-keys/buffer-world4.json --max-len <round_up(1.25 × so_len, 4096); 4513792 for 3,610,512> \
  --with-compute-unit-price 5000 --max-sign-attempts 50 --commitment confirmed
#   no --use-rpc (TPU route). Rent ≈ 22.93 SOL at 5,080 (§2). Then:
solana program show <PROGRAM_ID> --url https://api.devnet.solana.com
solana program dump <PROGRAM_ID> /tmp/w4.so --url https://api.devnet.solana.com   # trailing zeros stripped → program_hash
node scripts/devnet/preflight.mjs --profile scripts/devnet/devnet-world4-profile.json
$B --profile scripts/devnet/devnet-world4-profile.json --authority ~/wylls-devnet-keys/authority.json            # dry run
$B --profile scripts/devnet/devnet-world4-profile.json --authority ~/wylls-devnet-keys/authority.json \
   --yes-send --i-have-r0ze-approval --approved-sha256 H                                                       # AnnounceSeason
#   wait the 24 h lead (+300 s), run the same line: CreateSeason, InitBeaconLogs, InitShards ×6 (exit 3);
#   start keeper A for world 4 (second service set), then the same line once more: WideSetRules
# later, separate OK (OK-6): the V1 → V2 research switch (SetResearchRule 0xDB op 3, authority only, one way)
```

Locally rehearsed equivalents of every operator step: §4.1. Not rehearsed: the 4.x CLI deploy itself (3.1.9 only on
this Mac; the loopback chain deploys by `--program ID=PATH:MAXLEN@AUTH`), keeper A seeding, services.

## 7. Scripts (this PR)

- `scripts/world4-dryrun/integrate.sh` — the integration tree (§1).
- `scripts/world4-dryrun/f-multiplier-q-bh7-1.patch` — the Q-BH7-1 (a) change used here (needs its own PR + tests).
- `scripts/world4-dryrun/local-create.sh` — loopback world-4 creation through `frontier-operator` (§4.1).
- `scripts/world4-dryrun/make-local-profile.py` — the loopback profile from world 3's.
- `scripts/world4-dryrun/cu-by-ix.py` — per-instruction CU from `world3_replay_identical`'s `PSF_CU_TSV`.

## 8. Doc ↔ code discrepancies found

- **D-world4-dryrun-1:** WORLD4-BUNDLE-PLAN §3 prices the new-id rent as (45 + so_len) × rate ≈ 20.3 SOL at 4.0 MB; the
  devnet profiles deploy with max_len = round_up(1.25 × so_len, 4096), so ProgramData is 45 + max_len: ≈ 25.4 SOL for
  ≈ 4.0 MB (22.93 SOL for today's 3,610,512 B).
- **D-world4-dryrun-2:** the plan's §2 marks ⑪ "Ver: yes (bit 0x0200 proposed)"; on #560 the ext lane runs at version
  0x4804 with no bit (Cargo comment "No version bit applied"), so a ⑪ build would accept world-3-version Seasons.
- **D-world4-dryrun-3:** the plan's proposed `devnet-world4-sbf` = devnet-playable + coexist + ⑪ + ⑥ contradicts
  `lib.rs:659` and `lib.rs:705` (coexist / ext never enter the devnet-playable build) and `lib.rs:695`
  (ext-lane only at 0x4804); nothing in code allows the combination yet.
- **D-world4-dryrun-4:** the plan lists Reveal with iron at 27,879 (121 spare); this build measures 27,865 (135
  spare) keeper-shaped — newer code, not a contradiction, but the plan's number is stale.
- **D-world4-dryrun-5:** `svm-tests/run.sh` documents a full run, but cargo stops at the first failing binary
  (`prize_creation_cross_program` without a prize `.so`), so `rest`, `reveal`, `rights`, `season_records`, `structure`,
  `transit`, `verify_pr70_wide_claim` and the ⑪ `ext_lane` step never run unless `--no-fail-fast` and a prize `.so` are
  given.
