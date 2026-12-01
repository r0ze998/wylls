# 単位 ①：知らせの直し — 検証役への手引き

2026-12-01。状態：**実装済み・検証待ち**。実装は Claude Code。ここに書く確かめは、実装者の確かめで、「検証済み」ではありません。点検役（実装者が立てた別の AI。人ではありません）の点検の記録は 6 章。

- 枝：`design/living-map-u1-notices`（この Mac の中だけ。どこにも送っていません）。土台は、本線（main）の `22ef71402`。
- この単位は、「生きた文明の地図」（ページの番地に `?living=1` を付けたときだけ動く部分）の**外**です。**スイッチに関係なく、遊ぶ人みんなに効きます。** 生きた層のファイルは、1 つも入っていません。
- 切り方の全体と、細かい経緯は、合わせた枝 `design/living-map-main` の `workstreams/07-player-experience/living-map/` にあります（`UNITS.ja.md`、`INTEGRATION.ja.md` の 4 章・15 章）。

## 1. 遊ぶ人に、何が変わるか

ページの「お知らせ」が、自分の進軍の到着を、**1 回だけ、記録のとおりの言葉で**知らせるようになります。

| 場面 | 本線（いま） | この単位のあと |
|---|---|---|
| A. だれもいない所に着いた。進軍の読み込みが先で、衝突の記録が 1 回あとに届く | 1 回目に「…の衝突が決着しました」（戦いとして再生）、2 回目に「…に軍勢が着きました。戦いはありませんでした」 | 記録を待って、「…に着きました。戦いはありませんでした」の 1 行だけ |
| B. 戦いがあった。進軍の読み込みが先で、記録が 1 回あとに届く | 1 回目に「…の衝突が決着しました」（再生）、2 回目に「…で戦いがありました」（**同じ戦いを、もう 1 回再生**） | 記録を待って、「…の衝突が決着しました」の 1 行だけ（再生は 1 回） |
| C. 行が一覧から消えた進軍（自分の村の無い州への進軍）。記録があとから届く | 消えた時に「…の衝突が決着しました」、あとで、もう 1 行 | 記録が読めた時に、記録のとおりに、1 行 |
| D. 行が一覧から消えた進軍。記録が、ずっと読めない | 消えた時に「…の衝突が決着しました」（決着したかは、見ていない） | **何も知らせない**（報告の一覧には、本線の「自分の衝突の覚え」で残る） |

同じターン・同じ州のことを言う 2 行目が出る場合も、戦いの再生は 1 回です（2 行目は、報告を開く口だけを持ちます）。

## 2. 変わらないこと・直っていないこと

1. **着かなかった進軍**（封が開かれなかった、など）は、いまも「…の衝突が決着しました」と知らされます（本線も同じ。出る時が、読み 2 回ぶん遅くなるだけ）。直すには、「着かなかった」をどう見分けて、どう言うかを、オーナーが決める必要があります（答えは、まだ）。
2. 着かなかった進軍の行き先の州で、同じターンに、ほかの人どうしが戦っていると、その記録が「自分の進軍の衝突」として知らされます。
3. 自分の進軍が着いたターンに、同じ州で、自分の別の軍が攻められていた場合、「攻められた」の合図は出ません（進軍の「報告が読めます」は出ます）。
4. 表の D：記録がずっと読めない場合、その進軍の決着は、知らせに出ません。**この場合は、本線のほうが、何かは言います**（正しいとは限りませんが）。
5. 知らせが出るのは、本線より、読み 1〜2 回ぶん遅くなります（記録を待つため）。
6. 本線の新しい決まり（fix-loop36：戦いの無かった到着の行は、だれの軍かを言い、着いた軍が前の見回りでもう立っていたら出さない）は、そのまま取り込んであります。1 つだけ、重なる場合があります：この単位が「控えた」記録（自分の進軍の行がまだのあいだ、州の記録を出さずに持つ）が、あとで州の行として出される時は、着いた軍がもう立っているので、行は出ません。起きるのは、その進軍が、一覧からも、ページの控えからも消えた時だけです。試験は、ありません。

## 3. 中身（本線 `22ef71402` との差：11 ファイル、+3,552 −101）

| 何 | ファイル | 差 |
|---|---|---|
| ページ | `permutation-server/web/frontier/hud/feed.mjs` | +398 −58 |
| ページ | `permutation-server/web/frontier/fx/stage.mjs` | +4 −2（同じターン・同じ州の 2 行目は、再生しない） |
| ページ | `permutation-server/web/frontier/app.mjs` | 知らせのマスを決める関数 1 つを、`hud/feed.mjs` の関数に替えた |
| 試験 | `permutation-gateway/test/web-frontier-feed-await-record.test.mjs` | 新しい。32 件 |
| 道具 | `permutation-gateway/screens/livingmap/` の `feed-mutants.mjs`（と `feed-mutants-load.mjs`・`feed-mutants-hook.mjs`・`run-group.mjs`）、`feed-explore.mjs`、`feed-gaps.mjs` | 新しい |
| 一覧 | `scripts/ci/node-key-reviewed.txt` | 35 行の書き直し（`hud/feed.mjs` を読み込む試験の行、全部）、新しい 1 行（知らせの試験を、自動の試験で流すため）、説明の 1 行 |

- 本線の試験は、1 つも変えていません。
- `hud/feed.mjs`・`fx/stage.mjs`・`app.mjs` の読み込み（import）の行は、本線と同じです（足しても、消してもいません）。
- 道具の説明の文に出てくる版の番号（`18082d410`、`e912ac814`、`062468def`、`1511bcf02`、`1429d8142`、`38408efc9`、`0a3cf8772`）は、この Mac の中にしか無い、古い作業の枝のものです。**本線には、ありません。** 道具の `--rev` は、手もとにある版にだけ使えます。

## 4. 流し直すための命令（この枝の作業ツリーの根から。鍵は使いません）

実装者が、2026-12-01 の 10 時前後に流した結果を、右に書きます。

| 命令 | 結果 |
|---|---|
| `node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-feed-await-record.test.mjs` | 32 件とも合格 |
| `node scripts/ci/scan-node-key-tests.mjs --check` | 終わりの番号 0。「164 reviewed and runnable」 |
| `scripts/ci/node-keyfree.sh permutation-gateway 'test/*.test.mjs' 'screens/logic.screen.mjs'` | 311 本・2,543 件：失敗 0、保留 2（本線自身が印を付けている試験）、飛ばし 1（本線の試験。手本のファイルが、この作業ツリーの場所からは見つからないため。合わせた枝の作業ツリーでは、飛ばしません）。知らせの試験は、この組の中で流れます |
| `node permutation-gateway/screens/livingmap/feed-mutants.mjs`（約 3 分） | 「all 198 rewrites are caught」。`hud/feed.mjs` と `fx/stage.mjs` の、意図を書いた書き換え 198 通りを、試験 7 本（この単位の 1 本と、本線の 6 本）が、どれも捕まえる |
| `node --import ./permutation-gateway/screens/codex/no-key-node.mjs --import ./permutation-gateway/screens/livingmap/feed-mutants-hook.mjs permutation-gateway/screens/livingmap/feed-explore.mjs`（そのまま／`--off`／`--gone`／`--off --gone`。それぞれ 4 万通り） | 4 回とも「no rule broke」（`--gone`：一覧から消えたきりの進軍 15,065 本、うち、決着を見ていないもの 11,660 本） |
| 同じ 2 つの `--import` を付けて `permutation-gateway/screens/livingmap/feed-gaps.mjs` | 場面ごとに、出る知らせを印字する（確かめはしない。読むための道具） |
| `node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test $(grep -l "hud/feed\.mjs" permutation-gateway/test/*.test.mjs)` | `hud/feed.mjs` を読む試験 34 本・437 件：436 合格。1 件は、鍵の番人が止める（`web-frontier-live.test.mjs`：鍵を使う試験。自動の試験も流さない。本線でも同じ） |

## 5. 見ていないこと

- **ページでは、見ていません**（この枝を、デモでも、ほかのページでも、開いていません）。同じコードは、合わせた枝のデモに入っていて、そこでは、建設・訓練・編成の知らせが出ることを見ました。進軍の到着の知らせを、この枝だけのページで見ることは、していません。
- 本線の新しい決まり（fix-loop36）と重なる場合（2 章の 6）。
- `web-frontier-live.test.mjs`（鍵を使う試験）は、流していません。

## 6. 点検役（AI）の点検の記録

（点検のあとで、ここに書きます。）
