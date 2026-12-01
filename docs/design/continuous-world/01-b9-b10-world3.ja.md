# 続く世界の 2 つの穴を世界 3 に合わせて書き直す：B9 休眠した土地・B10 積み上がる家賃（事実の更新と r0ze の決定）

状態：**事実の更新と、r0ze の決定の記録**。Q-CGW3-1〜5 は r0ze が 2026-11-29 21:08 JST に推奨どおりと決めた（§4）。コードは変えていない。決まったことはまだ何も作っていない。
元：PR #211（`01-gaps.ja.md`、2026-11-24、main `a67ce7245`、シーズン 2 向け。シーズン 2 は作られずに終わったので #211 は閉じた）。この文書は #211 の **B9 と B10 だけ**を、今の devnet の**世界 3**（2026-11-26 作成、preset `S1_DEVNET_TERRITORY`、プログラム 245ce1ab）に合わせて直す。B7（検証の区切り）はここでは扱わない。
調べたコード：origin/main `704d96f90`（2026-11-29）。文書とコードが違うときはコードを正とした（§3）。

## English summary

A facts-only refresh of #211's B9 (dormant land) and B10 (rent that piles up) for devnet world 3, plus r0ze's decisions on Q-CGW3-1…5 (2026-11-29 21:08 JST: all as recommended, §4). No code changes here; nothing decided is built yet.

- **B9 changed the most.** #211 said the 7-day first-village release (`ReleaseDormant`) was live. World 3's preset `S1_DEVNET_TERRITORY` stores `release_after_secs = RELEASE_DORMANT_NEVER` (owner decision U3, 2026-11-24 12:07), and the program refuses `ReleaseDormant` with `NotDormant`. So in world 3 **no village of an absent player is ever released**. Still live: 3 days idle → can be besieged while shielded; 5 days idle → half production, Shield lapses. New since #211: player territory (#209). Absent players' tiles decay only when upkeep goes unpaid, and a dormant first village still makes half its food. At 0.99 food/h per tile, that pays for roughly 20 near tiles indefinitely.
- **B10 is mostly unchanged.** AnchorArchives still close only in CloseSeason part 9, which a continuous world never runs (#211's largest leak, ≈1.0–1.4 SOL/day by model). Wide records (`WideClose` 0–6) still close only after a season's end. New since #211: the territory records `wn` (672 B per province) and `wu` (320 B per player) have **no close instruction at all**.
- #211's Q-B9-1 (season 2's 7-day release) is void. Its other questions still apply in substance, renumbered here as Q-CGW3-1…5. r0ze decided all five as recommended on 2026-11-29 21:08 JST (§4): restore a village-release stage (all villages, 14 days), treat dormant territory as unpaid upkeep, one dormancy clock per player, close archives and finished wide applications by age (7 days; troops count as home), and add a leave-the-world instruction. World 3 is unchanged until those are built. #211's Q-B9-5/8 and Q-B10-3…7 stay open.

---

## 1. B9：休眠した人の土地（世界 3）

### 1.1 今のコード

| 操作がない期間 | 世界 3 で起きること | #211 との違い | 根拠 |
|---|---|---|---|
| 3 日 | 保護中でも包囲できる（`dormant_after_secs` = 259,200。世界 3 の preset の元 `FRONTIER_7` の値） | 同じ | `frontier-abi/src/v2/presets.rs:606-608`（`FRONTIER_7`。2026-12-01 の main では 644 行、値は 666 行）、`:649`、`permutation-frontier/src/proc/conquest.rs:336-337` |
| 5 日 | 生産が半分になり、保護が切れる（固定の 5 日） | 同じ | `permutation-rules/src/frontier/holding.rs:159,163`（`DORMANT_AFTER`、`DORMANT_PRODUCTION_BPS` 5,000） |
| 7 日 | **何も起きない。** 世界 3 の preset は `release_after_secs = RELEASE_DORMANT_NEVER`（`u32::MAX`）。`ReleaseDormant` は何も読まずに `NotDormant` で断る | **変わった**（#211 では、最初の村は 7 日で誰でも解放できた） | `presets.rs:855-882`（`S1_DEVNET_TERRITORY = no_dormant_release(S1_DEVNET_WIDE_CONTINUOUS)`）、`proc/citizen.rs:2394-2395`、`frontier-node/crates/stack/src/operator.rs:158`（`NEW_WORLD_PRESET`）、`docs/frontier/devnet/NEW-WORLD-RUNBOOK.md:39-40` |
| 領土のマス（#209、#211 の後） | 維持費は 1 マス毎時 0.99 食料（×30、#235）で、最初の村が払う。3 州より遠いマスは、1 州ごとに 0.48 増える。払えないと新しいマスを取れなくなり、24 ターン後から一番遠いマスが 1 ターンに 1 段ずつ戻る。**休眠の扱いはない**（領土のコードに dormant の語がない） | 新しい | `frontier-abi/src/world_index/territory.rs:9-10`（T-4・T-5） |

- **不在の人の土地はどうなるか（コードからの計算。測ってはいない）：** 休眠した最初の村は、食料を半分（基本 40 → 20／時）作り続ける。1 マス 0.99／時なら、近いマス約 20 枚までは維持費を払い続けられ、朽ちない。それより多いマスは、倉庫の食料が尽きた後、遠い順に戻る。**村そのものはどれも戻らない。**
- **keeper：** devnet の profile（`devnet-new-world-profile.json`、`devnet-playable-profile.json`）は、今も `dormancy` の役割を持たない。世界 3 では解放の命令が断られるので、どちらでも結果は同じ。
- **遊び方の文書：** `docs/frontier/PLAY-DEVNET*.md` には、今も休眠の説明がない（3 日・5 日の規則は動いている）。
- **市民の口座・2 つめ以降の村・広い土地の村：** #211 のとおり、動いている世界で閉じる道はない（§2.1）。

### 1.2 #211 の推奨のうち、今も意味があるもの

#211 は「段階の規則（3 日 → 5 日 → 土地が朽ちる → 村を手放す）」を推奨した。世界 3 では最後の段（村を手放す）を、r0ze が U3 で**わざと外した**。だから次の 2 つに分けて書く（どちらも r0ze の判断。§4）。

- **土地の段（S3）：** 休眠を「維持費を払っていない」と同じに扱うか。#211 の Q-B9-6 と同じ問い。今は扱わないので、約 20 マスまでは不在でも残る。
- **村の段（S4）：** U3 で外した。また入れるか、入れないまま地図が埋まるのを受け入れるか。#211 の Q-B9-2〜4・7 の問い。

## 2. B10：積み上がる家賃（世界 3）

### 2.1 今のコード

| 口座 | 動いている世界で閉じるか | #211 との違い | 根拠 |
|---|---|---|---|
| ArrivalSlot／ArrivalDay／ClashInputs、BellAnchor／SeedCache | 閉じる（済んで猶予が過ぎたら・保管庫に移した後） | 同じ | `proc/beacon.rs:583-598, 721-733` |
| **AnchorArchive**（6,144 B） | **閉じない。** 閉じるのは CloseSeason の part 9（`CLOSE_ARCHIVES`）だけで、続く世界に CloseSeason はない | 同じ（一番大きい積み上がり） | `proc/season.rs:858-866, 950`（2026-12-01 の main では `CLOSE_ARCHIVES` は 873 行、種類の対応は 959 行） |
| 広い土地の記録（申し込み・村・行軍の記録・州。`WideClose` what 0〜6） | **閉じない**（Ended＋72 時間、Aborted、閉じた後の印のときだけ） | 同じ | `proc/wide.rs:2089-2142`（2026-12-01 の main では WideClose の説明は 2093 行から） |
| **領土の記録** `wn`（州ごと 672 B）・`wu`（人ごと 320 B） | **閉じる命令がない** | **新しい**（#209） | `frontier-abi/src/world_index/territory.rs:1-29`（記録の表）、`proc/wide_territory.rs`（close なし） |
| 最初の村（Holding） | **閉じない**（解放の命令が断られるので、#211 の「休眠の解放でだけ閉じる」道もなくなった） | **変わった** | §1.1 |
| Citizen、2 つめ以降の村、MarchState、DefenceClaim、RingSeed、広い環の種 | 閉じない | 同じ | #211 §3.1 の表 |

### 2.2 積み上がる量（モデルの値。測っていない）

- **AnchorArchive：** 地域 16 × 半日ごとに 1 つ ＝ 1 日 32 個。1 つ (128 + 6,144) × 1 バイトの家賃。5,080 lamports なら 0.0319 SOL で 1 日約 1.02 SOL、6,960 なら 0.0437 SOL で 1 日約 1.40 SOL。世界 3 は 11-26 から動いているので、3 日で約 3〜4 SOL になる。払うのは keeper A の財布で、戻らない。
- **家賃の値：** profile は 5,080 lamports／バイト（2026-11-18 の devnet の実測）を仮定している（`devnet-new-world-profile.json` の `rent`）。keeper はチェーンの Rent を読む（#147）。今の devnet の値は、この run では読んでいない（devnet に触らない指示のため）。
- **領土の記録：** `wn` は (128 + 672) × 5,080 ＝ 約 0.0041 SOL／州、`wu` は (128 + 320) × 5,080 ＝ 約 0.0023 SOL／人。世界 3 にはまだ広い州がない（2026-11-29 16:58 の STATE に「0 wide Provinces」とある）ので、今はほぼ 0。
- **世界を作るときの預け**（州の資金・防衛の資金・保証金）：#211 のとおり、CloseSeason が来ないので戻らない。

### 2.3 #211 の推奨のうち、今も意味があるもの

- **(a) 年齢で閉じる。保管庫が最初**：今もいちばん効く。保管庫を閉じる前に「その半日の鐘に、まだ決着していない進軍がない」ことを確かめる必要がある、という #211 §3.4 の注意もそのまま。
- **済んだ広い土地の申し込みの記録**：今も遊ぶ人の預かり金が戻らない。
- **新しい：領土の記録 `wn`・`wu` の閉じ方**：州の記録は州と同じ寿命なので後でよい。人の記録は、市民の口座の片付け（Q-B9-9）と一緒に考える。

## 3. 文書とコードの食い違い（この更新で見つけたもの全部）

| # | 文書 | コード | 正 |
|---|---|---|---|
| D-pr-housekeeping-3 | PR #211 §2.1・English summary：「最初の村の 7 日の解放は devnet の続く世界で有効」 | 世界 3 の preset `S1_DEVNET_TERRITORY` は `RELEASE_DORMANT_NEVER`。`ReleaseDormant` は `NotDormant` で断る（`proc/citizen.rs:2394-2395`） | コード（#211 はシーズン 2 の preset のとき正しかった） |
| D-pr-housekeeping-4 | PR #211 §3.1：「最初の村は休眠の解放でだけ閉じる」 | 世界 3 では、その道も断られる。最初の村を閉じる道は、動いている世界にはない | コード |
| D-pr-housekeeping-5 | PR #211 §3.1 の表（閉じない口座の一覧） | 領土の記録 `wn`・`wu`（#209）が抜けている。閉じる命令がない | コード（表に足りない） |
| D-pr-housekeeping-6 | `permutation-rules/src/frontier/holding.rs:160-161`：「休眠した最初の村の敷地は 10 日後に解放」（`RELEASE_AFTER`） | プログラムは世界の設定値を使い、世界 3 では解放しない（#211 の D-continuous-gaps-design-4 と同じ系統で、今も直っていない） | コード（注記と定数が古い） |
| D-pr-housekeeping-7 | `docs/frontier/PLAY-DEVNET*.md`：休眠の説明がない | 3 日（包囲できる）・5 日（生産半分、保護なし）が世界 3 で動いている | 文書に足りない（#211 の D-continuous-gaps-design-6 と同じ。今も同じ） |

## 4. r0ze の決定（#211 から持ち越した問い）

#211 の 20 問のうち、Q-B9-1 はシーズン 2 がなくなったので要らなくなった。B7 の 6 問はこの文書の範囲の外。残りを世界 3 の事実に合わせてまとめ直した。推奨は #211 のもの。

**決定：** r0ze が 2026-11-29 21:08 JST に「全部おすすめでOK」と答え、Q-CGW3-1〜5 はすべて下の表の推奨どおりに決まった（元：`wylls-grok-state/inbox/2026-11-29-2108-r0ze-2100-answers.md`「Q-CGW3-1..5 = as recommended in #211 (draft #351 sec4)」）。この文書はコードを変えない。決まったことはまだ作っていないので、作るまで世界 3 は §1・§2 のとおりに動く。

| # | 問い | #211 の番号 | #211 の推奨 | 決定（日付・元） |
|---|---|---|---|---|
| Q-CGW3-1 | U3（世界 3 では村を解放しない）のままにするか。いつか「村を手放す」段を戻すか。戻すなら、すべての村か・何日か | Q-B9-2〜4 | 段階の規則、すべての村、D₂ = 14 日 | 推奨どおり：村を手放す段を戻す（U3 をやめる）。すべての村、14 日（2026-11-29、r0ze 21:08） |
| Q-CGW3-2 | 休眠した人の領土のマスを「維持費を払っていない」と同じに扱うか（今は、約 20 マスまで不在でも残る） | Q-B9-6 | 扱う | 推奨どおり：扱う（2026-11-29、r0ze 21:08） |
| Q-CGW3-3 | 休眠の時計を村ごと（今）から人ごとにするか | Q-B9-7 | 人ごと（Q-CGW3-1 で村の段を戻すとき） | 推奨どおり：人ごと。Q-CGW3-1 で村の段を戻すので、この条件も満たす（2026-11-29、r0ze 21:08） |
| Q-CGW3-4 | 片付けの範囲：保管庫と済んだ申し込みの記録を「年齢で閉じる」にするか。保管の日数と、それを過ぎた進軍の扱い | Q-B10-1・2 | 保管庫と申し込みの記録だけ、7 日、兵は家に戻った扱い | 推奨どおり：保管庫と済んだ申し込みの記録だけ、7 日、兵は家に戻った扱い（2026-11-29、r0ze 21:08） |
| Q-CGW3-5 | 自分から世界を去る命令（村を手放し、市民と `wu` の口座を閉じて家賃を戻す）を足すか | Q-B9-9 | 足す | 推奨どおり：足す（2026-11-29、r0ze 21:08） |

#211 の Q-B9-5・8、Q-B10-3〜7 は、世界 3 でも事実が変わっていないので、#211 の文のまま（PR #211 は閉じたが、中身は GitHub の PR から読める）。これらは 21:08 の答えの範囲に入っていないので、まだ決まっていない。
