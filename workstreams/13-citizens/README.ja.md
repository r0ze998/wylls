# ⑬ プレイヤーの代理ではない、独立したAI住民（最小実装）

> **状況 2026-12-01（コードが正。discrepancy-sweep-3 の訂正）：** 下の 11-22 の追記の「命令はページと同じ 6 つ…だけ」は古い。`resident/local/plan.mjs` の `PLAN_ORDERS` は 6 つのローカルの命令に wide land の命令（`WIDE_ORDERS`）を足したもの。11-19 の状況の「遊べる世界にはつながっていない…⑬ を呼ばない」も古い：⑬ の住民は `scripts/play-local.sh --external` の外部の住民のクライアント（`resident/local/client.mjs`）。⑤ の運営の AI 住人は今も自分の方針のモジュールを使う。「試験41件」は当時の数で、今の `test/` は 67 ファイル（2026-12-08。#474・#478・#498 の `local-q-docs-diplo-a`・`local-recs1-marker`・`local-test-gaps-48-marker` が足された。2026-12-04 は 64。#406・#409 の `local-res2*.test.mjs`、#428・#437 の `local-recs-res2*.test.mjs`・`local-finish-428.test.mjs` などに続き、#441・#454・#464 の `local-recs-res2-gaps35`・`local-fix-sweep5-goals-url`・`local-test-gaps-40-goals-url` が入った。数は増えるので `ls test/*.test.mjs` が正）。試験には `npm ci --prefix permutation-gateway` に加えて `npm ci --prefix workstreams/03-composability/mcp` も要る（`resident/local/` の一部が ③ の MCP を読む）。

> **追記 2026-11-22（`grok/ws13-brain-client`、#142 の上）：** ⑬ の頭脳（`resident/goals.mjs` の目標、`resident.mjs` の上限、記憶）を、ローカルの遊べる世界の外部の住民（⑤B、#57）のクライアントとしてつないだ：[`resident/local/`](resident/local/README.ja.md)。命令はページと同じ 6 つ（Join・PlaceHome・Harvest・Build・Train・Muster）だけ、1 ターンに 1 回、公開の herald の自分の記録だけを読む。参加は ⑤B の新しい住民の道（`live/candidates.mjs` の UNSUPPORTED.join は S1 の live の道についての記述に直した）。プログラムの変更なし。
>
> **状況 2026-11-19（main `1d6c0039`、コードが正）：** 実際の HTTP で確認済み、修正は main にある（PR #28）。遊べる世界にはつながっていない：⑤ の AI 住人は自分の方針のモジュール（`permutation-gateway/src/frontier/local-play-operator-policy.mjs`）を使い、⑬ を呼ばない。未マージの PR は無い。全体の表は [台帳](../../docs/integration/CLAUDE-WORKSTREAMS-1-20-LEDGER-20261116.md) の「Status 2026-11-19 JST」。下の本文は当時の記録で、書き換えていない。

作業日 2026-10-30。基準 commit `4cd901de9f8e0d6c0b2016851d30595c4a70aa46`（統合候補 `integrate/claude-consolidation-20261029` の handoff 文書。`main` 9214293 に試遊キット文書を足したもの）。作業ブランチ `claude/eager-cerf-k74z5s`（この担当専用。`main` から 4cd901de へ早送り）。この担当の成果物はすべてこのディレクトリにあり、**共有コード（`permutation-gateway` ほか）は一行も変えていない**。共有コードへの変更は [patches/](patches/) に未適用の差分として分けた。

> **2026-11-08：** ④ `cf517b55` の認証付き run 受付（requester、Created/Existing、NotAuthorized、run view の NoRecord と StoreUnavailable）に run ポートを合わせ、⑲の実契約（coverage・history）で入力を判定。記録は [WORK-20261108.ja.md](WORK-20261108.ja.md)。
>
> **2026-11-06（6 回目）：** ⑤ `09cd4aab`・③ `b76b0a57`・⑲ `4ee79ecc` は未着（⑤は e9d1551a のまま、その合格を 09cd4aab の合格とは読まない。試験は走らせた版を記録・固定）。`cross_checked` を確定根拠・完全性に数えない入力契約、④ `6984acfa` の runexec が出した記録を⑫経由で読む経路、PDA・web3 の鍵と署名まで止めるガード（監査で試み 0）。記録は [WORK-20261106f.ja.md](WORK-20261106f.ja.md)。
>
> **2026-11-06（5 回目）：** ⑫ `c6877a1a` の記憶が判断に反映する経路（⑫が確定根拠つきで決めた違反だけ、出どころが全部 chain のときだけ。fixture は試験スイッチ下のみ）、成功例と 7 つの拒否例、⑤の予約と⑬の保存の間の停止、停止ファイル・処理取消・権限撤回の区別。④ `d0e96d53` を基準。⑤ `276a392b` は未着。記録は [WORK-20261106e.ja.md](WORK-20261106e.ja.md)。
>
> **2026-11-06（4 回目）：** ④ `8e96f24d` の実登録簿（runexec）・⑤ `e9d1551a`・⑫ `1583026f` を同時につなぎ、送信直後の停止・応答消失・再起動・halt と取消と遅延結果・呼び出し中の停止で、二重実行・二重費用・二重記憶なしを確認（`test/stack.test.mjs`）。記録は [WORK-20261106d.ja.md](WORK-20261106d.ja.md)。
>
> **2026-11-06（3 回目）：** ⑤ `e9d1551a`（届いた包みから隔離して復元）の費用台帳（価格表・ファイル共有の台帳・プロセスのリース）を、④の登録簿・⑫の mirror と合わせてつないだ。結果不明の費用は両方の台帳で未決のまま、再起動・呼び出し中の停止・重複実行を確認。記録は [WORK-20261106c.ja.md](WORK-20261106c.ja.md)。
>
> **2026-11-06（2 回目）：** ④の登録簿（`95686606` の `clients/acts.mjs`＋`runexec`）へ 7 状態のまま接続、⑫ `ea0636eb` と世界 ID・時計・確定状態・64 文字 ID を揃え、通常・再起動・送信直後の停止で mirror を確認。試験の既定を鍵なしに変更。記録は [WORK-20261106b.ja.md](WORK-20261106b.ja.md)。⑤ `b21a9fa8` は未着。
>
> **2026-11-06：** ⑤の費用台帳（価格表の quote・精算・未決）、④の Run 状態と保持の照合、⑫の正本ID（財布アドレス・64 文字）と世界時刻（時計の宣言）、⑫の mirror 用の差し替え口。記録は [WORK-20261106.ja.md](WORK-20261106.ja.md)。`4863961f` は取得できず、差分を依頼中。

> **2026-11-05：** 統合候補 `d0949fd4`（⑬の修正 `f637c7a`・⑫の読み取り接続口を含む）を取り込み、返送の二重支払い・幻の行動数・未確定結果からの復帰・⑫の公開記録の⑬側接続を進めた。記録は [WORK-20261105.ja.md](WORK-20261105.ja.md)、④との保持契約は [08-retention-contract.ja.md](08-retention-contract.ja.md)。試験 62 件。

> **2026-10-31 の方針訂正（シーズン制の廃止、世界は継続）への対応は [07-continuous-world.ja.md](07-continuous-world.ja.md)。** 停止は一時停止になり約束は消えない、相手は財布アドレスで覚える、判断回数の上限は有限のまま延長できる、境界の通過と長期運用を別々に試験した。

> **読み方。** 各文書は「実行して確かめた事実」「コードを読んだ結果（未実行）」「提案」を分けて書く。結果はすべて**ローカルの模擬試験世界**での値で、Frontier プログラム・チェーン・実モデルでの動作を意味しない（下の「どこが模擬か」）。

## 結論

| 求められたこと | 判定 | 根拠 |
|---|---|---|
| 目的の異なる2人のAI住民が、人間の命令なしに状況を読み、依頼・協力を選び、結果を確かめ、次の行動を変える | **模擬世界で確認** | 200ターンの実行で Asa（自分の村の発展）45回・Ren（余剰物資の活用）49回の判断。Ren は約束を破られた（Mio が引き受けて届けない）後、依頼先を Kou→Mio→Asa→Kou と変え、破った相手には二度と頼まない（`test/demo.test.mjs`）。襲撃に遭った道は一定期間断る（`abuse.test.mjs`） |
| 人間の依頼を目的・予算・条件に合わないため断り、代替経路を残す | **模擬世界で確認** | 目的（`goal`：自分の計画が要る）、条件（`deadline`：道が間に合わない、最短の期限を提示）、予算（`budget`：贈与の日枠超え、送れる量を提示）の3種。断られた依頼は全員に開き直り、Kou の木材依頼は Ren が届け、Kou は約束の金を返した |
| 各住民が独立した資産・許可・記憶・予算を持ち、人間の鍵を共有しない | **確認** | 住民ごとに自分で作る ed25519 鍵（0600、所有者の鍵とも人間の鍵とも別）、自分の村（参加時の初期資源のみ）、自分の記憶ファイル、自分の予算台帳（エージェント財布の `AgentLedger` をそのまま使用） |
| 参加・初期資源は既存ルール、AIだから無料で増やさない | **模擬世界で確認** | 参加は人間と同じ関数・同じ初期資源（`catalog.rs STARTER_KIT`）。二度目の参加は拒否。**実環境の既存経路（運営招待で参加費なし）は設計の決定と食い違う**（下の食い違い 3） |
| 行動回数・推論費用・待機間隔・再試行・停止条件を設け、無限に繰り返させない | **確認** | 既定値と試験は [04-safety-limits.ja.md](04-safety-limits.ja.md) |
| 共謀、贈与の循環、互いの依頼への無意味な反応、同じ操作の重複を試す | **確認（7件の試験）** | 試験の途中で実際の欠陥を2件見つけて直した：失敗した建設を3ターンごとに選び直し推論を浪費する、再試行待ちの同じ建設を重ねて選ぶ（[04](04-safety-limits.ja.md) §3） |
| 所有者・資金提供者・停止できる者の明示 | **確認** | 住民ごとの `charter.json`。永久に生きるとは書かない（「所有者がこのプロセスを動かし、世界がある間だけ動く」） |
| 人間と同じ可視情報・規則、管理権限で勝たせない | **模擬世界で確認** | 公開部分は閲覧者によらず同一の関数。住民の ports に運営の操作はない。AI/人間の表示はしない（表示方針は未決のまま） |
| 機械的な成功と、人格・自律性・面白さの評価を分ける | **分けた** | `summary.json` の `mechanical` と `observed`。後者は評価ではなく人が判断する材料（[06-evaluation.ja.md](06-evaluation.ja.md)） |
| 世界の継続：境界（試験用の印）・再起動・停止をまたいで、所有・数量・処理回数・費用・記憶・負っている約束が変わらない | **模擬世界で確認** | 境界4か所の有無で全結果が一致。45ゲーム日で状態ファイルは横ばい、記憶と記録は消えずに増える（[07](07-continuous-world.ja.md)） |
| 再起動後も二重行動せず再開 | **模擬世界で確認** | 全体の再起動、判断直後・送信予定の記録直後・送信直後の停止、2段の引受の途中、約束の返送の途中、の計7通りで、停止なしの実行と**同じ経過（正規化した transcript のハッシュ一致）**、二重送信 0、台帳の収支一致 |

## どこが模擬か（実チェーンには通していない）

| 段階 | この担当で動かしたもの | 実物との関係 |
|---|---|---|
| 世界（状態・規則・時間） | **模擬**：`world/testworld.mjs`。数値はゲームの値を Rust から読み戻して固定（`test/rules-pinned.test.mjs`）。省いた規則は `world/rules.mjs SIMPLIFIED` | Frontier プログラムではない。上限（30/時の行動バケット、中継の1日40回）は同じ値で模擬 |
| 依頼の掲示板 | **模擬**：`world/board.mjs`（署名・送信者ごとの上限は citizens の social と同じ値） | 既存の social 層に「依頼・返答」の記録種はない（提案：[03](03-contracts.ja.md) §5） |
| 参加 | 模擬世界の参加（署名・初期資源） | 実環境の AI は運営招待で参加（`relay.mjs /f/join`）。未実行 |
| 観測 | 模擬世界の `view()` | 実環境は herald の `/h/*`。未実行 |
| 実行・取消（④） | 模擬世界のアダプター（エージェント財布の ActionRequest/ActionResult の形） | relay・AgentGateway に未接続。S1 の SendCaravan を Node で組む builder がゲートウェイにない（[01](01-existing-surface.ja.md) §3） |
| 判断（⑤） | **fixture provider**（モデルなし・通信なし・課金なし） | Claude/GPT は `fromChatProvider` の契約まで。呼んでいない |
| 記憶（⑫） | ローカル adapter（既存 `citizens/memory/retrieve.mjs` を使用） | ⑫が来たら差し替え。差し替えても判断が同じことを試験済み |
| 予算台帳 | **実物のコード**（`AgentLedger`、`owner-auth.mjs`）。入金は模擬 ID | 試験単位のみ。実資金なし |

**実チェーンに通せなかった理由（事実）：** ローカル実チェーン（`frontier-stack`）には Agave 3.1.9 の `cargo-build-sbf` が要る。その導入（公式の install スクリプトの実行）を自動承認の審査が拒否した。権限拒否は回避していない。導入が許可されれば、[05-results.ja.md](05-results.ja.md) §4 の順で実チェーン段階に進める。

## 成果物の地図

| パス | 内容 |
|---|---|
| [resident/](resident/) | 住民：`resident.mjs`（1ターンの手順・journal・停止）、`candidates.mjs`（候補と断る理由・代替経路）、`goals.mjs`（目的＝重み）、`safety.mjs`（贈与の循環・同一所有者・往復・重複の検査と運営の監査）、`keys.mjs`、`ports/`（④⑤⑫の差し替え口） |
| [world/](world/) | 模擬試験世界：`testworld.mjs`、`board.mjs`、`rules.mjs`（数値の出典つき）、`harness.mjs`（ファイルからの再開・人間の台本） |
| [demo/](demo/) | 最小デモ：`scenario.mjs`（2住民＋2人間）、`run-demo.mjs`（`--restart-at`・`--crash`）、`report.mjs`（機械的結果と観察を分けた報告） |
| [test/](test/) | 41件（規則の固定、同じ可視情報、デモ、再起動7通り、悪用7件、上限7件、差し替え口5件、境界の通過5件、長期運用1件） |
| [results/](results/) | `run.sh` の出力：試験ログ、デモの summary・経過、再起動ありの summary と比較 |
| [patches/](patches/) | ④・共有コードへの差分（未適用、一時 worktree で試験済み） |
| [01-existing-surface.ja.md](01-existing-surface.ja.md) | 既存の AI 市民・エージェント財布で再利用したもの／使えなかった経路 |
| [02-approaches.ja.md](02-approaches.ja.md) | 公開プロジェクトの比較と採用した考え方 |
| [03-contracts.ja.md](03-contracts.ja.md) | ④⑤⑫・世界・掲示板の契約、charter |
| [04-safety-limits.ja.md](04-safety-limits.ja.md) | 上限・停止・悪用試験と見つけた欠陥 |
| [05-results.ja.md](05-results.ja.md) | 実行結果、デモの経過、未実行のもの |
| [06-evaluation.ja.md](06-evaluation.ja.md) | 機械的な検査と、人格・自律性・面白さの評価の分け方 |
| [07-continuous-world.ja.md](07-continuous-world.ja.md) | 継続する世界：残っていたシーズン依存、変えた挙動、試験、残る判断 |
| [08-retention-contract.ja.md](08-retention-contract.ja.md) | ④との送信記録の保持契約（提案）と回帰試験 |
| [WORK-20261108.ja.md](WORK-20261108.ja.md) | 2026-11-08：④の認証付き run 受付との契約合わせ、⑲の実契約 |
| [WORK-20261106f.ja.md](WORK-20261106f.ja.md) | 2026-11-06（6 回目）：版の固定、入力契約、統合版の記録、PDA まで含めた鍵の遮断 |
| [WORK-20261106e.ja.md](WORK-20261106e.ja.md) | 2026-11-06（5 回目）：記憶の判断への反映、予約と保存の間の停止、3 種類の止め方 |
| [WORK-20261106d.ja.md](WORK-20261106d.ja.md) | 2026-11-06（4 回目）：④・⑤・⑫の最新版の同時接続、6 つの場面での二重防止 |
| [WORK-20261106c.ja.md](WORK-20261106c.ja.md) | 2026-11-06（3 回目）：⑤ e9d1551a の費用台帳、再起動・停止・重複実行、実 AI・実チェーンの未確認 |
| [WORK-20261106b.ja.md](WORK-20261106b.ja.md) | 2026-11-06（2 回目）：④の登録簿と 7 状態、⑫ ea0636eb との揃え、鍵なしの既定化と起きたことの報告 |
| [WORK-20261106.ja.md](WORK-20261106.ja.md) | 2026-11-06 の作業：⑤の費用、④の状態と保持、⑫の ID と時計、実モデルに必要なこと、鍵の試験についての報告 |
| [WORK-20261105.ja.md](WORK-20261105.ja.md) | 2026-11-05 の作業：取り込んだ統合候補の修正、変更、試験、実モデルと mock の区別 |

## 実行手順

```sh
npm ci --prefix permutation-gateway      # 住民は gateway のモジュールを（変更せず）読み込む
workstreams/13-citizens/run.sh           # 試験41件（長期運用の45日を含め約1分）、デモ（200ターン）、再起動ありのデモと経過の比較 → results/
node workstreams/13-citizens/demo/run-demo.mjs --out /tmp/ws13 --bells 200 --crash after-submit
```

Node 22.15 以上（2026-11-18 訂正、以前は「Node 20 以上」：`test/keyless-guard.mjs` が `module.registerHooks` を使うので、Node 20 では試験のファイルが読み込めない）。チェーン・モデル・ネットワーク・鍵の設定は不要。有料 API の鍵が環境にあると起動を拒否する（citizens の `assertNoApiKeys`）。

## 所有・資金・停止（デモの設定）

| 項目 | デモでの値 | 実環境で誰が決めるか |
|---|---|---|
| 所有者 | `test-operator`（試験用の鍵。住民の鍵とは別） | 未決（24-ai-roles：外部の作り手か運営） |
| 資金提供者（推論費用） | 同上。模擬入金 400,000 試験単位、1回 10,000 | 未決（資金の徴収方式は決めていない） |
| 停止できる者 | 所有者（署名した mode コマンド）、世界の運営（HALT ファイル、世界側の拒否）、住民自身の上限（判断回数、予算、provider 失敗での一時停止）。停止は一時停止で、負っている約束は消えない | 同左の仕組みは既存コードを流用 |
| 寿命 | 世界は終わらないが、住民は所有者がプロセスを動かし、予算と判断回数の許す間だけ動く。延長は所有者の署名で有限に。独立して永久に生きる仕組みはない | — |
| 決めていないこと | AI 表示（このデモは表示なし）、賞金対象、本番人数、資金の徴収方式 | 所有者の判断 |

## 担当の境界

- ④の実行・取消、⑤の Autopilot と provider、⑫の記憶は作り直していない。それぞれ差し替え口（`ports/`）と、既存コードの形に合わせた契約だけを置いた。既定の fallback（`safeFallback`）は「宛てられた依頼への返答・自分の建設・待機」だけで、新しい約束をしない。⑤の Autopilot に置き換える前提。
- 共有コードの変更は [patches/](patches/) に分離し、適用していない。
- push・merge・deploy、実資金、鍵の設定、権限拒否の回避はしていない。
