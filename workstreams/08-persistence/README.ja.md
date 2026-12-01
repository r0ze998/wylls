# ⑧ 続く世界で、新人・敗者・離席した人にも役割を残す設計

> **状況 2026-12-01（discrepancy-sweep-3 の訂正）：** 下の 11-19 の「未マージ：PR #69、PR #70」は古い。どちらも main にある（#69 faf1a5200、#70 5fc56ec00）。

> **状況 2026-11-19（main `1d6c0039`、コードが正）：** main にある：P3 §1-A（PR #29）、P1 続く世界の preset・P2 案 B（TEST の世界を保存して再開）・wide land (i) = placement の値 2（PR #38、所有者の決定 t335u・t346u）、`scripts/play-local.sh`（PR #65、`--resume` は #71、`--random-map` は #74）。下の「状態（2026-10-31）：移行設計を最優先」は古い。未マージ：PR #69（placement 2 を既定に、自由都市の式を配備版に）、PR #70（wide land に届く devnet の preset）。全体の表は [台帳](../../docs/integration/CLAUDE-WORKSTREAMS-1-20-LEDGER-20261116.md) の「Status 2026-11-19 JST」。下の本文は当時の記録で、書き換えていない。

**状態（2026-10-31）：** 方針の訂正（シーズン制の廃止、世界は継続）を受け、継続世界への移行設計を最優先にしています（26章）。1〜19章の「シーズン」「区切り」の分析は、旧方針の下での比較として残します。

- A・B1・B2・C の**いずれも採用していません。**
- 次の検証の候補は B2（B1＋軍解散）です。A と C は比較の対象として残します。
- どの数字も、実プレイヤーへの効果を確かめたものではありません。

**基準：**
- 基準 commit は `4cd901de9f8e0d6c0b2016851d30595c4a70aa46`（PR #22 の統合候補）。main 統合済み・CI 全成功とは扱っていません。
- 基準 commit には `AGENTS.md` と関連スキルがありませんでした。代わりに `docs/DEVELOPMENT-HANDOFF.ja.md` と `docs/frontier/MAINTENANCE.md` に従いました。

**範囲：**
- ①は一つの国の作戦と参加、⑧は長期の世界構造と参加経路を扱います。
- 他担当の仕様、本番のルール・期間・資源量、共有コアは変更していません。
- 新しい通貨、投資商品、収益の保証、現金の報酬は追加していません。

## 成果物

| 章 | ファイル | 中身 |
|---|---|---|
| 1 | [01-current-rules.ja.md](01-current-rules.ja.md) | 現行ルール表（根拠の行とテスト名つき） |
| 2 | [02-retention-matrix.ja.md](02-retention-matrix.ja.md) | 地形・施設・資源・軍事力・所属・権利・履歴・創作定義・評判を、対象ごとに残す・戻す |
| 3 | [03-proposals.ja.md](03-proposals.ja.md) | 案（P0、A、B1、B2、C）の比較。次の検証の候補と、その限界・失うもの・コスト |
| 4 | [04-simulator.ja.md](04-simulator.ja.md) | シミュレーターの仕組み、再現手順、限界、テスト |
| 5 | [05-results.ja.md](05-results.ja.md) | 結果、対になった差と区間、頑健さ、維持された条件と崩れた条件、離脱の格子、反例 |
| 6 | [06-play-scenarios.ja.md](06-play-scenarios.ja.md) | 新人・敗者・復帰者の筋書き：何が残り、何を失い、次に何を選べるか |
| 7 | [07-rights-boundary.ja.md](07-rights-boundary.ja.md) | 所有権と区切りの境界：贈与・預かり・使用権・輸送中の4つを分ける。追跡データの要件。①②④⑥への接続案 |
| 8 | [08-playtest-checks.ja.md](08-playtest-checks.ja.md) | 試遊での観察項目の一覧 |
| 9 | [09-metrics.ja.md](09-metrics.ja.md) | 指標の定義・分母・期間・集計単位、不確実性の読み方、組み込みと結果の区別 |
| 10 | [10-demobilization.ja.md](10-demobilization.ja.md) | 軍の解散（B2 の追加規則）：対象、残す兵力、払い戻し、駆け込み、失う人への影響 |
| 11 | [11-season-end-suspicions.ja.md](11-season-end-suspicions.ja.md) | シーズン終了時の実装上の疑い（隊商、倉）。LiteSVM の最小再現と、修正の草案（未適用） |
| 12 | [12-multi-account.ja.md](12-multi-account.ja.md) | 多重アカウント：便益と費用、対策の候補ごとの負担と抜け道 |
| 13 | [13-handoff-01-operations.ja.md](13-handoff-01-operations.ja.md) | ①への引き渡し：受付時間、非同期の申し出、離席中の参加、期限 |
| 14 | [14-handoff-05-ai.ja.md](14-handoff-05-ai.ja.md) | ⑤への引き渡し：常時稼働 agent は格差を縮めるか、広げるか |
| 15 | [15-playtest-four-scenes.ja.md](15-playtest-four-scenes.ja.md) | 試遊案：新規参加・敗北・復帰・区切り直前の4場面（外部募集はしない） |
| 16 | [16-placement.ja.md](16-placement.ja.md) | 6国の初期配置の比較（PL-W 現行型／PL-G 小集団型／PL-S 完全分散型）。比較検証で、採用ではない |
| 17 | [17-handoff-01-placement-tower.ja.md](17-handoff-01-placement-tower.ja.md) | ①への引き渡し：中央の塔について知りたいこと、作戦の作りとの関係、配置の試遊の場面 |
| 18 | [18-coop-victory.ja.md](18-coop-victory.ja.md) | 協力型の勝利条件：検査器と、仮の規則（probe）での確認。成立条件・破綻条件・悪用の再現例・試遊の質問・採用前の判断。①の候補の評価ではない |
| 19 | [19-coop-inputs.ja.md](19-coop-inputs.ja.md) | ①への必要入力：協力型の候補を比べるために要るもの（①の成果物は未着） |
| 20 | [20-coop-corrections.ja.md](20-coop-corrections.ja.md) | 18・19章の範囲の固定と訂正：仮定から直接出た結果と残った傾向、勝利条件と賞金の分離（文書28などとの衝突先）、二重計上の3区別、配送と貢献、統計の数え方 |
| 21 | [21-handoff-01-coop.ja.md](21-handoff-01-coop.ja.md) | ①への接続（1枚）：I1〜I7、未入力だと判定できないこと、受け取った後の最小手順 |
| 22 | [22-commit-index.ja.md](22-commit-index.ja.md) | commit の索引と保存パッケージ |
| 23 | [23-map-inventory.ja.md](23-map-inventory.ja.md) | 地図の2点の棚卸し：同国分散配置と継続拡張マップの、設計・模擬・実コード・LiteSVM・ローカルチェーン・本番の段階と、既存テストでの最小確認 |
| 24 | [24-map-implementation.ja.md](24-map-implementation.ja.md) | 同国分散配置（placement 1）と継続拡張マップ（ExtendFrontier、上限まで）の最小実装。④への引き渡しのパッチは `handoff-04/` |
| 25 | [25-map-live.ja.md](25-map-live.ja.md) | 分散配置と拡張を、ヘラルド・画面・キーパー・ローカルチェーンまで通した確認。見つけて直した不具合3件と、④の未決定事項。パッチは `handoff-04/live/` |
| 26 | [26-continuous-world.ja.md](26-continuous-world.ja.md) | 継続世界への移行設計（⑧ → ④）：シーズン依存の調査、移行の方針、実装（継続の切替）、境界・再起動・長期の試験、残る判断。パッチは `handoff-04/continuous/` |
| 27 | [27-continuous-verify.ja.md](27-continuous-verify.ja.md) | 継続世界の候補の検証：仮の番号、Reveal の照合（訂正済み）、ローカルチェーンでの隊商・倉・封印進軍、BeaconLog の再投稿、④への明示事項 |
| 28 | [28-world-clock-period-contract.ja.md](28-world-clock-period-contract.ja.md) | 世界ID・時計・期間の契約（④と整理した候補、①⑫⑬⑮へ）。機械で読む形は `contract/world-clock-period.json` |
| 29 | [29-on-04-latest.ja.md](29-on-04-latest.ja.md) | ④の最新（`8e96f24d`）への移植：地図拡張、継続世界の差、BeaconLog の再投稿の最小差分、保存・再起動・履歴の確認 |
| 30 | [30-on-04-cf517.ja.md](30-on-04-cf517.ja.md) | ④の公開統合候補 `cf517b55` への統合（終了ベルの修正、BeaconLog、桁あふれ）、開拓と地図の成長のつながり（最初の本拠だけでは輪5で止まる）と画面の候補、広域座標の反復の段階ごとの現状と必要な決定 |
| 31 | [31-decisions.ja.md](31-decisions.ja.md) | 残っている利用者の判断（提案つき）：中心が満員のときの最初の村、広域の行軍の識別子、広域の土地を開く規則と砦の持ち主。実際の開通で確かめた土地の数 |
| — | [sim/](sim/) | シミュレーター（Node.js、依存ライブラリなし） |
| — | [results/](results/) | 生成された結果。`core`、`replication-seeds101-130`、`sensitivity`、`exploits`、`retention`、`placement/`（配置の比較。その中の各群と再現）、`coop/`（協力の検査器と再現） |
| — | [repro/](repro/) | シーズン終了時の再現テスト（リポジトリの外で組み立てて実行）と、修正の草案 |

## 再現

```sh
cd workstreams/08-persistence/sim
node --test ./*.test.mjs                                        # 32件
node run.mjs --seeds 30 --only core --out ../results/core       # ほかの群は 4章
node placement.mjs --seeds 30 --only main --out ../results/placement/main   # 配置の比較（群は 16章）
node coop-run.mjs --seeds 30 --out ../results/coop                          # 協力の検査器（18章）
workstreams/08-persistence/repro/run.sh [作業ディレクトリ]        # Agave 3.1.9 が要る（11章）
```

## 結論の要約（詳しくは3章・5章）

1. **既存決定（B1：砦の中立化と守備兵の帰還）は、現行（P0）より、前の勝者が再び勝ちやすかった。**
   - 首位の連続率は 0.44 → 0.59。
   - 感度31条件のすべてで、同じ向きだった。
2. **⑧が加えた軍の解散（B2）は、その傾向を下げた。**
   - B2−B1 は −0.23（95%区間 −0.39〜−0.07）。感度31条件のすべてで、同じ向きだった。
   - B2 と A の差は、区別できなかった。
3. **蓄積を残すと、資産は偏り、新人の重みは下がる。** これは、すべての条件で起きた。
   - ジニ係数 0.23 → 0.35。
   - 途中参加の7日貢献比 0.55 → 0.21。
4. **A と B2 のどちらが人を残すかは、人がやめる理由の仮定で決まった。**
   - 他人と比べてやめるなら、A。
   - 世界の作り直しを自分の損と感じるなら、B2。
   - どちらが現実に近いかは、試遊で確かめる（15章）。
5. **接続回数による貢献の差は、大部分が作戦の受付の規則から直接決まる**（組み込み）。①の作戦の作りで変えられる（13章）。
6. **シーズン終了時の2つの疑いは、LiteSVM で再現した**（11章）。
7. **初期配置（16章）：このモデルでは、小集団型（PL-G）が現行型（PL-W）より良いとは言えなかった。**
   - 1国1作戦なら、まとまる配置が協力のほぼ全指標で有利だった。作戦が地域ごとなら、差の多くは消えた。
   - 散る配置は、国ごとの配置運（最も弱い国のシェアの低下）を生んだ。区切りのない世界（C）では、勝ち続けを弱めた（0.86 → 0.64）。
   - 中央の塔の効果は未確認のため、入れていない。
8. **協力型の勝利条件（18章、範囲と訂正は20章）：①の候補が未着のため、検査器と仮の規則で動作を確かめただけ。** 採用の可否、面白さ、国際協力が起きるかは言えない。下の多くは模型の仮定から直接生じた結果（20-1）。
   - 国をまたぐ取引で届いた割合が増えたのは、国の偏りを仮定したため。選べる担い手の増加（3.9 → 30.5）は、ほぼ規則の定義から。所有が偏ると、同じ取引が従属に変わった（独占者を通る割合 76〜100%）。
   - 外から足した共同の報酬は、仮定したためらいを上回るときだけ判断を変えた。外部からお金を足さない方向には当てはまらない（20-2）。
   - 取引件数で報酬を配ると、往復取引で水増しされた（規則の算術で、行動の仮定によらない）。

## テストの状態（最新のローカル commit）

| 対象 | 状態 |
|---|---|
| `node --test workstreams/08-persistence/sim/*.test.mjs` | **通過 32／失敗 0** |
| `node run.mjs` 全5群（core、replication、sensitivity、exploits、retention） | 実行済み、終了コード 0 |
| `node placement.mjs` 全6群＋再現2群 | 実行済み、終了コード 0 |
| `node coop-run.mjs`（seed 1〜30 と 101〜130） | 実行済み、終了コード 0。どちらかで有意な対の差 1,501件のうち 1,479件が両方で同じ向き・有意（多重比較の補正なし。模型の中の再現で、人への妥当性ではない。20-5） |
| 既存の結果の保全（地理の層を足した後に `results/core` を作り直して比較） | 全ての値が一致（16-13） |
| `repro/run.sh`（LiteSVM、test-beacon ビルド） | **通過 3／失敗 0**（＝2つの疑いが再現した） |
| リポジトリ既存のテスト（Rust、LiteSVM の共有スイート、web など） | **未実行**。この作業は既存のコードを変えていない |
| CI | **未実行**。push していない |
