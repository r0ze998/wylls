# 開発引き継ぎ（2026-10-29）

これは作業状態の索引であり、仕様書ではありません。設計の判断は [設計し直しの入口](design/redesign/README.ja.md) と [決定ログ](design/redesign/99-decisions.ja.md)、実装の事実は [README](../README.md) と [実装の対応表](frontier/MAINTENANCE.md) を参照してください。提案ブランチを、採用済み仕様として扱わないでください。

## 基点と統合候補

- 確認時の GitHub `main`: `921429322d5aecd1a3df0dd8d82c405c87dd985a`。この commit の CI は成功。次の作業では `main` を再確認する。
- 統合候補: `integrate/claude-consolidation-20261029`。上記 `main` を基点に、試遊キット [PR #21](https://github.com/r0ze998/wylls/pull/21) を競合なく取り込んだ。`main` への merge と配備はしていない。
- PR #21 の甲は **S1 の画面と、S2 の部品をカード・台帳で手動運用する試遊**。S2 の実装完了を意味しない。付属の devnet 公開手順も草案であり、何も配備していない。

## GitHub に保全した作業

| 対象 | ブランチと commit | 今回の扱い |
|---|---|---|
| 甲の試遊キット | `docs/playtest-kou` @ `d3d0c55226de8205775aae5dc77054c274cfaa5e`、[PR #21](https://github.com/r0ze998/wylls/pull/21) | 統合候補に取り込み。実施前に手順と時間設定を確認 |
| 旧 core playtest | `docs/core-playtest` @ `b4985b2aaa9b2bc82544825e436fc0e248f72e9e` | 旧 `frontier/season-complete` 前提のため現行手順には使わない |
| Eternum UX 調査と試作 | `preserve/eternum-ux-research-20261029` @ `64caa5341d7609d7761480e0f6907fb11d088725` | 参考資料。提案と実測を分けて検証 |
| EVE・Eternum と補給の提案 | `docs/eve-eternum-supply-design` @ `5090501a2d36c020d12e4dcf93a21699c9001752` | 既存 remote 枝。現行設計文書と文言が重なるので保留 |
| 提出文書の修正 | `archive/claude-submit-20261029` @ `2184ba3b3c1b2e1a4f9b42bb61e74db641b53beb` | 古い根拠を現行の事実と照合するまで保留 |
| VRF 修正・テスト | `archive/claude-v9-security-20261029` @ `f005c11b2f524d75d95d78088b08f7d58193161f` | 現行コードに同等の修正があるか確認してから判断 |

上のブランチは、保全時に remote SHA を確認済み。元の Claude worktree は変更していない。元の worktree に未追跡ファイルが残る場合も、保全済みのコピーを基準とする。

## ローカルのみの作業

- `playtest/fun-ab` の A/B 試作と画面確認は、作業機の `2026-10-29/task-3/wylls-fun-ab-preserve` で `archive/claude-fun-ab-20261029` @ `e016b4d4ef8eed84b29ddd653bcce205b8146f4e` として commit 済み。**remote には未push**。元の `fun-ab` worktree も残る。画像を含む送信について自動承認審査が拒否したため、公開先の承認が解決するまでローカル保全とする。
- 9月26日の `wf_*` worktree 群には、未統合のセキュリティ再現テストと部分的な変更がある。公開 repo で未修正の再現手順を広める可能性があるため、今回は push・統合していない。現行 `main` 上で個別に非公開でトリアージする。
- 主 checkout の大量の未追跡ファイルは、主に `.claude/data`、動画素材、生成物。対象を選ばず `git add .` しない。

## 設計方向と未検証事項

2026-10-29 の会話では、**国の戦略が協力の目的を生み、各人が所有する資源・施設の利用権・機能を組み合わせる**方向が肯定された。北方拠点を作る共同作戦は、判断と失敗を考えるための作例である。国の卓、施設権利、AI 表示、時間設定などをまとめて実装決定したわけではない。採否は既存の決定ログへ記録する。

Eternum UX 調査の提案を採用する前に、次を確認する。

1. 依頼の進捗で、隊商の発送と到着を混同しない。
2. 部分的な900個の輸送時間を、不足1613個が全部そろう時間として表示しない。
3. 「安全な道」が現行の経路・襲撃ルールで成立するか。
4. `/h/events?after=` が S1 に必要な履歴を実際に保持するか。
5. 国の卓で秘密の進軍を漏らさず、署名だけでなく国ごとの閲覧・投稿権限を守れるか。
6. 戦闘予測に既知ルールの欠落があるとの指摘を、現行コードで再現できるか。

## 次の進め方

1. 最新 `main` とこの索引を読み、対象を一件決める。同じファイルを複数の Claude セッションで同時に編集しない。
2. 作業ごとに独立ブランチを使い、事実・提案・未確認を分ける。古い枝を一括 merge しない。
3. 対応するテストと CI を通し、レビュー可能な PR にする。統合候補へ入れる際は採用・保留の理由を更新する。
4. `main` への merge と devnet での作業は、それぞれ別の判断として扱う。

最初に、甲の試遊を現行 S1 で実施できる条件と、国の共同作戦をどう試すかを確認する。旧 core playtest、fun-ab、EVE・Eternum 提案は参照先に留め、試遊の正本を増やさない。

## ⑦ プレイヤー体験（2026-11-08）

- ブランチ：`claude/wylls-ui-ux-visual-oixhgs`（④ の公開候補 `claude/gallant-ride-cunptv` @ `5ee66869` の上）。記録は `workstreams/07-player-experience/`（最新は INTEGRATION.ja.md §0i）。
- 状態：画面の接続はすべて「実装済み・検証待ち」。⑦（cc）が鍵を使わずに確かめた範囲は §0i に書いた。Codex の検証はまだ。
- ④ への適用：④ の候補の上に積んだ commit なので、そのまま取り込める。⑳ の web 部分は候補に入っているため含めていない。
- ブロック中：
  - ⑱ の自己公開の時刻に合わせた画面テストと固定データ。⑱ の `claude/brave-bohr-xe4n4p` が候補に入るのを待つ。（2026-11-18 追記：⑱ の全 17 commit は `6b670edb`（2026-11-03）で main に入っている。この待ちは解けている）
  - ページ全体での参加・切替・代理人の確認。鍵が要る。
- 注意：
  - 本来の画面を loopback の host（127.0.0.1 など）で、localnet のシーズンとして開くと、開発用ウォレットの鍵が自動で作られる。
  - 画面テストのサーバーは、既定の起動で固定シードから鍵を導く。鍵を使わない試験では `startServer({ keyless: true })` を使う。

## ⑦ の下：生きた文明の地図（2026-11-18〜19）

- 依頼（オーナー、2026-11-18）：UI/UX を改めて上げる。最初に完成品質の見本を作る主役は「生きた文明の地図」（動くものはすべて記録にある事実。寄ると暮らし、引くと戦況）。確認の節目は 2 回（①監査と見本ができたとき、②全画面へ広げる前）。
- ブランチ：`design/living-map`（基準は main `f85dbf88a`。作業ツリーは `outputs/.claude/worktrees/living-map`）。**push・PR・マージはしていない。** main はその後 131 commit 進んでおり（2026-11-19 時点で `1c55036b1`）、両方で変わったファイルは 4 つ（`web/frontier/app.mjs`、`map/fmap.mjs`、`lang/en-frontier-play.mjs`、`scripts/ci/node-key-reviewed.txt`）。作業ツリーに触れない試し（`git merge-tree`）では、衝突するのは点検済みリストだけで、ほかの 3 つは自動で合わさる。取り込みは節目①のあとの最初の作業として行い、点検済みリストを付け直して、全体を「検証待ち」に戻す。
- 記録：`workstreams/07-player-experience/living-map/`（README＝単位と状態・確かめ方、AUDIT＝実地の監査、CRITIQUE＝批評 3 周の記録と写真、RENDERER-DECISION＝描画方式の決定、DISCREPANCIES＝資料とコードの食い違い 55 件、PLAN＝計画第 2 版と変更点）。
- 状態：すべて「実装済み・検証待ち」。実装者（Claude Code）は、鍵を使わない見本の世界とアプリ内ブラウザで確かめた。Codex の検証はまだ。
- 入れ方：`?living=1` をつけたときだけ `web/frontier/living/` を読み込む（`app.mjs` の 1 か所）。つけなければ、新しいフォルダへの要求は 0 で、地図は今までどおり。既存の描き手に入れた継ぎ目は README の「継ぎ目」の一覧にある（どれも、生きた層が入れたときだけ働く）。
- 見本：`node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41766 --stage holding --live --turn 30 --script --s1 --query living=1`（`permutation-gateway/screens` で）。`http://127.0.0.1:41766/` の入口から開く。鍵は作らない。命令は台本が世界の側から入れる。
- 試験：CI と同じ組（`scripts/ci/node-keyfree.sh permutation-gateway 'test/web-*.test.mjs'`）751 件合格。生きた層の試験 7 本・58 件。台本の確認 2 件（鍵を拒む番人つき）。点検済みリストは、この作業で読む範囲が変わった 12 本を付け直してある（理由は各行に書いた）。
- この作業で見つけた既存の不具合（直していない。持ち主の作業に渡す）：`AUDIT.ja.md` 3b の 1〜15。重いものは、S1 で資源バーと村の画面が兵器を多く見積もること、完成の演出が列の最後でしか鳴らないこと、左のカードの建設時間が地図と食い違うこと。
- 未着手・了承待ち：自動の画面試験と動画（導入済みの Chromium を起動する了承が要る）、倉の中身の段、国境の線の種類、寄り引きの切り替えの引っかかり（42〜50 ms）、CC0 の録音との聞き比べ。
