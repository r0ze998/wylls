# World 4 bundle plan (DRAFT, 2026-12-07, world4-bundle-plan)

> **要約（日本語）**
>
> 1. world 4（次の devnet の世界）に何を入れるかを 1 枚にしました。対象は 10 個：時代 2/3 の V2（#507 の束、Q-FFD-1 の鉄の上限を含む）、⑥ 切片 5（`0xEF`）、⑪ 切片 5（`0xE8〜0xED`）、② のレーンと ⑨⑩、⑭ の中央の切り替え（`CENTRE_PLAYABLE`）と R5、勝ち方（印 → 経済 → 会議）、Q-BH7-1 の F 倍率、#279 のペース、目標の賞金プール #202 です。**この文書はどれも承認しません。** build・deploy・SOL・世界の作成は、それぞれ r0ze さんの OK が要ります（§6）。
> 2. 一番大きな発見：**②⑨⑩・⑪・⑥ は program の「版」（program_version）を変えます**。いまの devnet の build は版を 1 つだけ受け付けるので、これらを入れた `.so` で world 3 の program を upgrade すると、world 3（版 0x4804）が動かなくなります。そこで **world 4 は新しい program id に deploy し、world 3 は 245ce1ab のまま触らない**のを推奨します（Q-W4B-1）。
> 3. 大きさ：今の `.so` は 3,517,568 B。②⑨⑩ を足した見込みは約 +293 KB（古い測定からの上限の目安）、⑪・⑥・時代 2/3 は**未測定**です。合計の見込みは約 3.9〜4.1 MB。新しい program id なら上限 4,308,992 B の心配はなく、rent は約 20 SOL（5,080 lamports/B）を預ける形です。CU は Reveal の余りが一番細く、鉄を入れると keeper の形で **121 CU** しか残りません（28,000 の枠）。
> 4. 順番：(P0) 質問に答える → (P1) ローカルで作る（⑪/⑥ の localnet 専用レーン、②⑨⑩ の world 4 レーン、F 倍率、R5a、ページの中央フラグ）→ (P2) main にマージ → (P3) world 4 の build を 1 回測る → (P4) r0ze さんがローカルで遊ぶ → (P5) devnet（deploy・services・告知・作成、それぞれ OK）。賞金プールは別の program なので world 4 の道筋から外して、後で別に出すのを推奨します。
> 5. 質問は 1 つのファイルにまとめました（§7、`inbox/2026-12-07-1455-world4-bundle-plan-questions.md`）。新しい質問は Q-W4B-1〜8、ほかに未回答の古い質問（PLAY507 OK、Q-BH7-1、Q1 ②、R5-Q1〜Q3、Q4、Q5、Q-RECS-1 (2)、Q-DIP2-10、賞金プールの作者の Q1/2/4/6/7/9）を同じ表に並べています。Q-IA-1 の推奨 (a)（「完成」= main にある＋遊べる＋この計画）が、この文書です。

Status: **plan only.** Nothing here is a build, deploy, SOL or create approval. Base: origin/main **f75930ade**
(#546). Sources: the operator report `reports/items-audit.md` ("next 6" item 1), the
code on main, the open PRs, and the operator's reports/inbox (paths below are relative to the operator state dir
`wylls-grok-state/` unless they are repo paths). No new cargo build was made for this plan: every size/CU number is
from an existing measurement, and every estimate says so.

---

## 1. Baseline (what is live, what limits world 4)

| Fact | Value | Source |
|---|---|---|
| Live program (world 3) | `GGFRJr9d…`, `.so` **245ce1ab…0d34**, **3,517,568 B**, version **0x4804**, preset `S1_DEVNET_TERRITORY`, params 50edfaaa… | [NEW-WORLD-RUNBOOK.md](NEW-WORLD-RUNBOOK.md) status block |
| ProgramData | 4,309,037 B on chain (max_len **4,308,992**) after upgrade #3 → ≈ 791 KB spare for an in-place upgrade | `reports/devnet-upgrade-3.md:33` |
| Devnet build | `devnet-playable-sbf = ["expedition-dispatch-experimental", "land-preview"]` | `permutation-frontier/Cargo.toml:174` |
| Main since 245ce1ab | research V1 (#232, no cargo feature, inside `proc/wide.rs`) and #279 pacing are compiled in; **main's devnet build is not measured since**. Nearest figure: #232's build 3,569,776 B | `reports/verify-pr232.md:6`, `reports/verify-pr375.md:15` |
| Release profile | opt-level 3 kept on purpose: `s` + LTO gives 2,648,512 B (−27.5 %) but breaks 18 CU gates (the CU rows are the on-chain `cu_limit`s) | `reports/devnet-playable-lane.md:76-77`, `scripts/build-frontier-devnet-playable-sbf.sh:13` |
| Thinnest CU margin | S1 Reveal: 27,823 keeper-shaped on 245ce1ab (177 spare of 28,000); **27,879 with the era-2/3 iron (121 spare)** | `reports/reveal-cu-investigate.md`, `reports/verify-pr512b.md:6`, `reports/verify-pr514.md:6` |
| Rent rate | 5,080 lamports/B live; 6,960 if SIMD-0438 resets it | [DEVNET-DEPLOY-RUNBOOK.md](DEVNET-DEPLOY-RUNBOOK.md) §rent (lines ≈215-228) |
| SBPF | the `.so` is SBPF v2: **SIMD-0500 must stay inactive** (read-only check before any deploy) | NEW-WORLD-RUNBOOK §1.3 |
| Deployer balance (documented, no RPC) | 200.046 SOL (12-05) | `reports/fund6-transfer.md:5` |
| Verifier | territory ops judged by VWL (#228); decodable wide commands by VX; **research ops not replayed** (`proc/wide_research.rs:22-23`); watch paused since 11-30 04:58 (Q-RPC-1 = d) | `frontier-node/crates/verify/src/checks/v0_coverage.rs:72-74` |

**The key constraint (code):** every lane build accepts **one exact program version**
(`permutation-frontier/Cargo.toml` comments on `coexist-experimental`: "One exact version: 0x3005 on S1 / 0x7805 on the
playable lane"; `custody-preview`: "refuses every S1 season"; `lib.rs:648-649` refuses coexist + devnet-playable). World
3 is version 0x4804. So **any world-4 build that carries ②⑨⑩, ⑪ (bit 0x0200 proposed) or ⑥ (bit 0x0100 proposed)
cannot serve world 3.** Upgrading `GGFRJr9d…` in place with it ends world 3. → Q-W4B-1.

## 2. The bundle at a glance

Legend — **Prog**: needs program code. **Ver**: changes the program version (cannot share a program with world 3).
**Params**: changes the preset / params hash (needs a new world, not a new program). **OK**: r0ze steps (§6).

| # | Item | Feature / switch (code) | Prog | Ver | Params | `.so` delta | CU (measured) | Verifier | Ready? |
|---|---|---|---|---|---|---|---|---|---|
| A | #279 world-4 pace | Season bytes 83 `pacing`, 84 `depart_stamina`, 85 `starter_host`; preset `S1_DEVNET_TERRITORY_FAST` (`frontier-abi/src/v2/presets.rs:63-65, 978`) | merged (fc64bfa70) | no | **yes** | in main, unmeasured (small) | Reveal 27,591, Depart 23,880/25,500, PlaceHome 25,393/40,000, CreateSeason 45,248/48,000 (`reports/verify-pr279.md:68-80`) | reads the bytes via `frontier_abi`; services must be post-#279 builds (`reports/verify-pr279-b.md:87`) | **done**, all Qs answered |
| B | Era 2/3 V2 (#507 → #512 → #514 → #530/#535), incl. Q-FFD-1 iron cap 11,500 | no cargo feature; world rule byte set by `SetResearchRule` (0xDB op 3, `RULE_V2 = 2`) on #507 | yes (#507/#512/#514) | no | no (switch op) | **unmeasured**; design: smaller than research V1's +50–90 KB except iron (`docs/frontier/ERA-2-3-DESIGN.md:171`) | research ops ≤ 41,624 (StartResearch); Reveal +iron 27,879 keeper-shaped (`reports/era23-impl.md:14`, `reports/era23-effects.md:5`) | research ops **not replayed** (gap); iron mirrored at muster, sieges in V14 | open PRs; #507 CONFLICTING; waits "PLAY507 OK" |
| C | Q-BH7-1 F multiplier | `frontier-abi/src/clash_model.rs:152,853` and `world_index/resolve.rs:80,767` read the old `doctrine::of_faction` (F Hold ×1.10, `permutation-rules/src/frontier/doctrine.rs:208-209`); the rest of the program reads `of_faction_v3` (×1.0) | yes (`frontier-abi`, compiled into the `.so`) | no | no (`RULESET_HASH` already hashes `DOCTRINES_V3`) | ~0 | ~0 | verifier shares the `frontier-abi` code → follows | no PR; Q-BH7-1 open |
| D | ⑭ centre switch (R2 on) | `CENTRE_PLAYABLE = CENTRE_CONCORD` → `CENTRE_FREE` (`presets.rs:828`); params byte 81 | no (R2 code in the program since #69) | no | **yes** | 0 | 0 | reads byte 81 | **page not ready**: `frontier-wasm/src/api.rs:435 generate_province` has no centre flag (15 call sites, `reports/rules-centreless.md:77-79,158`) |
| E | ⑭ R5a (beacon tie order) | new params byte — R5-PLAN says byte 83, **taken by #279** → next reserved byte is **87** (`presets.rs:1155`) | yes | no | **yes** | small | < 100 CU estimate on conquest (G1-CQ worst 289,147 / 290,000, `reports/verify-pr79.md:33`) | shares the kernel fn | no code; R5-Q1..Q3 never answered |
| F | ② rights lane + ⑨ capacity + ⑩ custody | `rights-experimental`, `capacity-preview`, `custody-preview`, together only as `coexist-experimental` (`Cargo.toml:76,82,103,180`); tags ② 0xD0–0xD5, ⑨ 0xF0–0xFD, ⑩ 0xC2–0xCC; registry rev 8 (`frontier-abi/src/feature_registry.rs`) | yes | **yes** (lane 0x7805 today; base 5 = custody `RULESET_HASH_V4`) | yes | **≈ +293 KB** upper-bound proxy (coexist lane 3,950,528 vs devnet-playable 3,657,488 on the same 11-20 main; the lane also carries conquest + wide-depart) (`reports/feature-coexist.md:92`) | IssueGrant 20,275; ReserveSwap 14,854; ExecuteSwap 14,811/16,636; BuildVault 20,298; OpenCapacityPool 11,335; LendCapacity 13,714; OpenLot 15,246; SetLotQuota 10,603 (`reports/feature-coexist.md:98-108`) | VR judges Grants only for 0x3005/0x7805 but those are not a "known version" → season **UNVERIFIABLE**; ⑨ **no check**; ⑩ V26 never better than UNVERIFIABLE | not deployable: Q1 ② open, D-rights-play-7 (RevokeGrant accepts a session signer), ⑨ reshape (Q9-2 A), ⑩ into the ② Vault, no LiteSVM/budget rows |
| G | ⑪ slice 5 (declarative effects, Lock/Release v1) | `declarative-effects` (rules), verify `ext-effects`, wasm `ext-preview`; program tags 0xE8–0xED, accounts 27–30, records 135–137, version bit 0x0200 (proposed) | yes | **yes** | yes | **unmeasured** (needs an SBF build; plan §5 T1/T2) | **unmeasured** | VE native check exists (slice 3/3b, test-only) | slices 1–4 done (flag off); slice 5 = localnet lane, being started (worktree `item11b-slice5-local`) |
| H | ⑥ slice 5 (CreationRecord 0xEF) | `creation-experimental` (abi), herald `creation-records`, verify `creation-rules`; accounts CreationEntry 176 B / CreationVersion 192 B, records 120/121, errors 180–185, bit 0x0100 (proposed) (`frontier-abi/src/creation.rs:50-73`) | yes | **yes** | yes | **unmeasured** | **unmeasured** | C1–C3 from the log (no verdict effect); herald's trusting local feed must go (`docs/design/creation/item6-chainlink-plan.md:200`) | slices 1–4 done; slice 5 next after ⑪ (items-audit "next 6" #4) |
| I | Win paths on chain (marker → economy → council) | marker: launcher judge `--unexplored-marker local-v1` (`permutation-gateway/src/frontier/local-play-marker.mjs`); economy/council: demo only (`local-play-win-paths.mjs:127-130` `notBuilt`) | **no** (standing design = off-chain judge from chain records, `docs/design/win-conditions/01-proposal.ja.md:304-328`) | no | no | 0 | 0 | judge reads public records; world 3 already runs the flag-keeps judge ([WORLD-GOALS-JUDGE.md](WORLD-GOALS-JUDGE.md)) | marker local done (#478/#482); economy = paths-local-economy (running); council not started |
| J | Goal prize pool #202 | **separate program** `permutation-prize`, feature `goals`, tags 13–23, test USDC (`permutation-prize/src/goals.rs`) | separate program | — | — | goals build **198,816 B** (max_len 249,856) | GoalClaim 21,810–30,813; BuyPass 14,831–23,831 (`reports/verify-pr202.md` §2) | — | not deployed anywhere; `testMint` = `<SET-BY-R0ZE>`; Achieve reads ring Provinces only (no wide-keep reader, G-4); author Qs 1,2,4,6,7,9 open |

## 3. Size and compute budget

**Size (estimate — no world-4 build exists yet):**

| Part | Bytes | Kind |
|---|---|---|
| 245ce1ab (live) | 3,517,568 | measured |
| + research V1 + #279 already on main | ≈ +52 KB (#232: 3,569,776) + small | measured for #232; #279 unmeasured |
| + era 2/3 V2 (B) | < +50 KB | design estimate |
| + ②⑨⑩ (F) | ≤ +293 KB | upper-bound proxy |
| + ⑪ (G), ⑥ (H) | unknown (guess: tens of KB each) | **no measurement** |
| **World-4 total** | **≈ 3.9–4.1 MB** | estimate |

- In place (Q-W4B-1 b): must stay ≤ 4,308,992 B or `solana program extend` first (more SOL, r0ze). The estimate leaves
  ≈ 200–400 KB, which is not enough certainty to plan on.
- New program id (Q-W4B-1 a, recommended): max_len is chosen at deploy; cost ≈ `(45 + so_len) × rate` locked as rent
  ≈ **20.3 SOL at 4.0 MB × 5,080** (≈ 27.8 SOL at 6,960), plus the buffer during the write (returned), against the
  documented 200.046 SOL deployer. The authority's season plan (≈ 57 SOL incl. the 1 SOL bond at 5,080 for world 3,
  NEW-WORLD-RUNBOOK §1.4) comes on top; its balance after world 3's create is not documented.
- **First step in P3:** one measurement build of the proposed world-4 feature (below) on a machine with ≥ 40 GiB free,
  `--twice`, and the CU suite → replace every "unmeasured" in §2.

**Compute:**
- Reveal is the gate: 121 CU spare with iron, keeper-shaped. Q-ERA-5 (a) already says "measure on-chain compute room
  first, fallback training time −10 %". Nothing else in this bundle touches Reveal on paper; the P3 build must re-run
  the Reveal row with **all** parts on, because shared helpers (holding kernel, records) can move it.
- R5a adds < 100 CU to conquest against an 853 CU margin (estimate, to be measured).
- ②⑨⑩ rows are 10–21 k CU against their own limits (page asks ≈ 2×). ⑪/⑥ have no number.

**Proposed feature name (not created):** `devnet-world4-sbf` = `devnet-playable-sbf` + `coexist-experimental` (②⑨⑩)
+ the ⑪ handlers + the ⑥ handler, one exact version (≈ 0x7B05 if the bits are 0x4000|0x2000|0x1000|0x0800|0x0200|0x0100
on base 5 — **an inference, not an allocation**; registry rev 9 must allocate it). Today `lib.rs:648-649` forbids
coexist + devnet-playable: the new lane is a new feature with its own marker, and the devnet profile's forbidden-marker
list changes with it.

## 4. Per item: what world 4 needs, verifier, order

**A. #279 pace — done.** Preset `S1_DEVNET_TERRITORY_FAST`. Answered: Q-W4P-1..3 (11-27 12:04), Q-W4P-4 a, Q-W4P-5 a,
Q-VPR279-1 a, Q-PKM-3 = 74 (11-29 15:03), Q-RCU-2 keep 28,000 ("設計 Q は全部推奨でOK"). Needs: keeper, herald,
verifier and page on post-#279 builds before world 4 exists (old `ConquestParams::from_bytes` refuses bytes 83–85).
World 3 rebuilds byte-identical (pacing 0).

**B. Era 2/3 V2.** Owner: Q-ERA-1..6 all recommended (12-05 12:35) — **ERA-4 (b) world 4 starts on V1, later a one-way
V1 → V2 switch**; ERA-6 (c) ships in the world-4 upgrade **after r0ze plays it locally** ("PLAY507 OK"). Q-FFD-1 (a)
iron capped at `COMBAT_MAX_BPS` 11,500 (12-06 08:04). Many follow-up Qs answered (STATE.md 20-34). Needs: era-stack
refresh (items-audit next-6 #2), PLAY507 OK, merge, then the P3 measurement (ERA-5 a). Verifier: close the research
replay gap (ERA design §6 item 3 recommends it ride with eras) — otherwise research ops stay unchecked. The V1→V2 switch
on devnet is its own authority transaction → its own r0ze OK (OK-6).

**C. F multiplier (Q-BH7-1).** A program rule fix (×1.10 → ×1.0 on F arrivals that stay/withdraw). World 3 today saves F
at 11,000. Under Q-W4B-1 (a) the fix only exists in the world-4 program and world 3 is untouched; under (b) the upgrade
changes world 3's F mid-world unless gated (Q-W4B-3). Small PR: swap the two imports to `of_faction_v3`, plus a
regression test per site.

**D. Centre switch.** ⑭ ABOLISH is decided (11-18) and R1–R6 approved (t346u); PLAY-LOCAL §7 still says "the switch is
r0ze's", so Q-W4B-4 confirms "flip for world 4". Needs first: the wasm/page centre flag (`generate_province` + 15 page
call sites + a Playwright check), otherwise a `CENTRE_FREE` world draws the old six-fold Concord on the page. Preset
change only → new params hash → part of the world-4 AnnounceSeason (OK-4).

**E. R5.** `workstreams/14-central-tower/R5-PLAN.md` §6: R5-Q1 (R5a beacon tie order, rec yes), R5-Q2 (prize outside
ring 17 — tied to J), R5-Q3 (H1 sparse control file yes, H2 chunked map after the first devnet play-check). Never
answered (STATE.md:493). If Q1 = yes: byte **87** (not 83), program + verifier + `fcodec.mjs` range check; measure.

**F. ② + ⑨⑩.** Owner: ② = A (11-18), Q9-1..6 / Q10-1..7 all A (11-21 22:01). Open: **Q1 ②** "allocate a devnet-lane
version for ② (with ⑨⑩) after the first devnet season?" (`reports/playable-2-3-4-13.md:36`, rec yes — never answered;
Q-11B-1's JA option text bundled "④⑨⑩②" but the answer line did not). Work before it is deployable:
1. D-rights-play-7: RevokeGrant must be wallet-only in the program (`proc/rights.rs:23`, `v2/rights.rs:341`).
2. ⑨ reshape per Q9-2 A (ClaimJob into the ② Vault), PS2 records for ⑨ (it emits none), ABI tables.
3. ⑩ folded into the ② Vault; ore only; captor takes all.
4. LiteSVM tests + budget rows for every new instruction (the `custody-preview` comment's own deploy gate).
5. Verifier: the new version known; VR/V23 for it; V26 able to PASS; a ⑨ check (Q-W4B-6).
6. Registry rev 9 (bits, kinds 150–169 for ⑨, 0x0100/0x0200 for ⑥/⑪).
④ (Q4) and ⑬ external residents (Q5) stay outside: caravans keep being sent by people and AI residents through the
existing paths.

**G. ⑪ slice 5.** All ⑪ questions answered (Q-11B-1..5, Q-11B2-1..4, Q-FTG13-1). ExtInstance 241 B (head + `closed`),
rent paid by the user. Order: localnet-only lane with its own marker → LiteSVM → enters `devnet-world4-sbf`.
Verifier VE exists but is a detached judge (no CLI, no season verdict) → wiring it into `verify()` is part of P1.

**H. ⑥ slice 5.** Q-6CL-1..7 answered (wallet-only, author pays rent, never closed), Q-6S2-3 (pin the 0xEF data bytes
with the handler). Order after ⑪ (shares the localnet-lane pattern). Page read-only list (flag off until world 4).
Running plans (⑥ "use") waits on Q4.

**I. Win paths.** No program change in the standing design (rev 2: judged off chain from chain records; the prize
program judges hegemony itself, the rest by operator attestation). World 4 can carry: the flag-keeps judge (as world 3),
science from `PSR1` receipts, and the **marker judge** as a services change (gateway + judge, OK-3). Economy (great
work) needs a local build first (paths-local-economy) and Q-RECS-1 (2) (site and cost); council needs a local build and
Q-DIP2-10 (aid laundering). If Q-RECS-1 (2) chooses on-chain great-work records, that is new program work and moves the
economy path to a later world (Q-W4B-7).

**J. Goal prize pool.** Separate program → independent of the world-4 program and of Q-W4B-1. To deploy: goals build,
new program keypair, devnet test-USDC mint, InitGoalPool by the season authority; ≈ 1.27 SOL rent for 249,856 B at
5,080 (formula). Blockers: no wide-keep reader (world 3/4 flags are wide keeps), author Qs 1,2,4,6,7,9, R5-Q2.
Recommendation: not on the world-4 critical path; a separate deploy after G-4 (Q-W4B-8).

## 5. Order

| Phase | What | Gate |
|---|---|---|
| **P0** | Answer §7 (at least Q-W4B-1, Q-W4B-2, Q1 ②, PLAY507 OK, Q-BH7-1, R5-Q1) | r0ze |
| **P1** local (parallel) | era-stack refresh; ⑪ slice 5 lane; then ⑥ slice 5 lane; ②⑨⑩ world-4 lane (F 1–6); F-multiplier PR; wasm/page centre flag; R5a on byte 87 (if R5-Q1 yes); verifier: research replay, VE into `verify()`, ⑨ check, new-version support; paths-local-economy | manager briefs (cargo allowed per brief, disk ≥ 40 GiB); no devnet |
| **P2** merge | each PR: CI green + independent verification (Playwright play-through for gameplay/UI); era stack after PLAY507 OK | merge pause until #552 is fixed |
| **P3** measure | one `devnet-world4-sbf` build `--twice` + CU suite + verifier on recorded localnet play → sha H, so_len, CU table; registry rev 9; operator `--offline` dry run of the world-4 profile → params hash P | manager (no devnet) |
| **P4** local play | r0ze plays the world-4 build locally (`play-local` on that lane): ERA-6 (c), B7 practice | r0ze |
| **P5** devnet | OK-1 deploy (exact H) → OK-2 funding → OK-3 services (post-#279 keeper/herald/gateway/verifier/page, world-4 profile, judges) → OK-4 AnnounceSeason (P + H, ≥ 24 h lead) → OK-5 create re-confirm → later OK-6 SetResearchRule V2 | r0ze, devnet only, never 01:30–03:30 JST, never `--final` |
| later | J prize pool (OK-7), ⑬ external residents (Q5), ④ caravans (Q4) | r0ze |

World 3 keeps running on 245ce1ab throughout under Q-W4B-1 (a); how and when it ends is a separate r0ze decision
(Q-W4B-5).

## 6. Steps that need a separate r0ze OK

| OK | What | Exact value r0ze confirms |
|---|---|---|
| OK-1 | deploy the world-4 program (new id, or upgrade per Q-W4B-1) | sha256 **H** from `--twice` on the merged commit; so_len; program id |
| OK-2 | SOL moves (deployer → authority, keeper funders, relay pool) | amounts |
| OK-3 | services switch / second service set for world 4 | binaries' sha, ports, restart window |
| OK-4 | AnnounceSeason 4 (1 SOL bond + rent, irreversible id) | params hash **P** (preset `S1_DEVNET_TERRITORY_FAST` + centre + R5a byte), H |
| OK-5 | CreateSeason (re-confirm right before, NWP-2 practice) | live status + P3/P4 evidence |
| OK-6 | research V1 → V2 switch (one-way) | the day; ERA-4 (b) |
| OK-7 | goal prize pool deploy (separate program, test USDC) | program id, mint, H |
| OK-8 | world 3's end (if any) | Q-W4B-5 |

## 7. Open decisions — one list (also `inbox/2026-12-07-1455-world4-bundle-plan-questions.md`)

New (this plan):

| Q | Question | Rec. |
|---|---|---|
| **Q-W4B-1** | World 4 on a **new program id** (world 3 stays on 245ce1ab untouched) or an **in-place upgrade** of `GGFRJr9d…` (ends world 3 if ②⑨⑩/⑪/⑥ are in it)? | **(a) new program id** — no live-world risk, trivial rollback, no 4,308,992 B ceiling; ≈ 20 SOL rent locked. Services must run a second set for world 4. |
| **Q-W4B-2** | Scope: (a) one world 4 with everything in §2 A–H; (b) world 4 = the version-neutral parts (A–E) soon, ②⑨⑩/⑪/⑥ in a later world (version change = new world anyway); (c) world 4 = A–E + ⑪ + ⑥ only, ②⑨⑩ later | **(a)**, matching Q-11B-1 = A, with a checkpoint: if the ②⑨⑩ lane is not LiteSVM-green and verifier-ready when A–E/⑪/⑥ are, ask again (fallback (c)). |
| **Q-W4B-3** | Only if Q-W4B-1 = (b): does the F fix (Q-BH7-1) change world 3 too, or is it gated to world 4? | gate it (world 3 keeps its rules mid-world) |
| **Q-W4B-4** | Flip `CENTRE_PLAYABLE` to `CENTRE_FREE` for world 4 (⑭ ABOLISH), after the page centre flag lands? | yes |
| **Q-W4B-5** | What happens to world 3 when world 4 opens: keep both running / freeze world 3 (read-only page) / end it on a date? | keep both until world 4 is stable, then decide (no SOL either way) |
| **Q-W4B-6** | Verifier bar for deploy: (a) every new instruction has a check that can PASS (② VR, ⑩ V26, a new ⑨ check, ⑪ VE in `verify()`, ⑥ C-checks, research replay); (b) UNVERIFIABLE allowed for ⑨ and research | **(a)** — the `custody-preview` comment already names V26 as a deploy gate |
| **Q-W4B-7** | Win paths in world 4: (a) off-chain judges only (flag keeps, science, marker; economy/council when built locally); (b) on-chain records for the great work (Q-RECS-1 (2)) | **(a)** — no program work, matches design rev 2 |
| **Q-W4B-8** | Goal prize pool: (a) with world 4; (b) a separate deploy later, after the wide-keep reader (G-4) and its open Qs | **(b)** |

Still open from before (answers move world 4):

| Q | Where | Blocks | Rec. (as written there) |
|---|---|---|---|
| **Q-IA-1** | `inbox/2026-12-07-1430-items-audit-questions.md` | what "complete" means | (a) = this plan |
| **PLAY507 OK** | `inbox/2026-12-06-1232-play-kit-507d.md`, `2026-12-07-0900-manager-report.md:20` | B | play locally first |
| **Q-BH7-1** | `inbox/2026-12-07-0946-bug-hunt-1207-questions.md` | C | (a) F ×1.0 everywhere |
| **Q1 ②** | `reports/playable-2-3-4-13.md:36`, STATE.md:146 | F | yes, after the first devnet season (= now) |
| **R5-Q1..Q3** | `workstreams/14-central-tower/R5-PLAN.md` §6 | E, J | Q1 yes; Q2 with legal review; Q3 H1 yes, H2 later |
| **Q4** | `reports/playable-2-3-4-13.md:39`; re-asked as Q-IA-2 | ④, ⑥ "use" | (a) executor inside a resident only |
| **Q5** | same file :40 | ⑬ on devnet | later, test SOL only |
| **Q-RECS-1 (2)** | win-conditions design | I (economy) | — |
| **Q-DIP2-10** | `docs/frontier/ERA-2-3-DESIGN.md:118` | I (council) | — |
| **Prize Q1,2,4,6,7,9** | `reports/goal-prize-pool.md`, `reports/verify-pr202.md` §5 | J | see there |

Adjacent, not in this bundle: item 25 (#554 operator-paid Join, Q-I25-1-1/2) is a services change and can serve world 3
or world 4.

## 8. Doc ↔ code discrepancies found while writing this

- **D-world4-bundle-plan-1:** `workstreams/14-central-tower/R5-PLAN.md:22,129-142` puts R5a on params byte 83
  (`tie_order`); since #279 byte 83 is `PACING` (`frontier-abi/src/v2/presets.rs:63,1155-1156`, "reserved from 87").
- **D-world4-bundle-plan-2:** [NEW-WORLD-RUNBOOK.md](NEW-WORLD-RUNBOOK.md):87 "G4 verifier — still open"; territory ops
  are judged by VWL since #228 (`v0_coverage.rs:72-74`).
- **D-world4-bundle-plan-3:** NEW-WORLD-RUNBOOK.md:188 says ProgramData after upgrade #3 is not recorded;
  `reports/devnet-upgrade-3.md:33` records 4,309,037 B.
- **D-world4-bundle-plan-4:** neither runbook says that services must be post-#279 builds before a world with bytes 83–85
  (`reports/verify-pr279-b.md:87`).
- **D-world4-bundle-plan-5:** `frontier-abi/src/feature_registry.rs:93` lists 0xEF as Free and has no 0x0100 (⑥) or
  0x0200 (⑪) bit, while both plans name them.
- **D-world4-bundle-plan-6:** `permutation-frontier/src/proc/capacity.rs:39` says ⑨'s record kinds are not allocated;
  registry rev 8 allocates 150–169 (`feature_registry.rs:115,127`).
- **D-world4-bundle-plan-7:** [WORLD-GOALS-JUDGE.md](WORLD-GOALS-JUDGE.md):50 calls the PTWG values provisional; they
  were answered 11-29.
- **D-world4-bundle-plan-8:** [PLAY-LOCAL.md](../PLAY-LOCAL.md) §7 "the `CENTRE_PLAYABLE` switch is r0ze's" vs the
  11-18 decision ⑭ ABOLISH (who decides the flip is unclear → Q-W4B-4).
- **D-world4-bundle-plan-9:** Q-11B-1's JA option bundled "④⑨⑩②" in the world-4 upgrade
  (`inbox/2026-11-28-1625-item11b-questions.md:9`); the answer record (`2026-11-28-1945-r0ze-1800-answers.md`) and
  item11b-plan only say ⑪ — Q1 ② was never answered.
- Already known, still true on main: D-rights-play-7 (RevokeGrant session signer), D-bug-hunt-1207-1 (docs say F ×1.0),
  `ERA-2-3-DESIGN.md:171` "not measured", `proc/wide_research.rs:22-23` verifier gap.
