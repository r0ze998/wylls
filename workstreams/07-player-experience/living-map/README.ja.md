# 生きた文明の地図（⑦ プレイヤー体験の下の作業）

オーナーの依頼（2026-11-18）：Wylls の UI/UX を改めて上げる。最初に完成品質の見本を作る主役は「生きた文明の地図」。
目指す姿：**命じたことが、命じた場所で形になる。開いた瞬間に、誰が何をしているかが地図から読める。**

- ブランチ：`design/living-map`（基準は origin/main `f85dbf88a`）。push・マージはしていない。
- 実装は Claude Code。検証は Codex。ここに書く状態は「実装済み・検証待ち・検証済み・ブロック中」のどれか。実装者は自分の確認を「検証済み」と書かない。
- 鍵を使わない決まりを守る。この作業の道具と試験は、鍵を作らず、署名をしない。

## 文書

| ファイル | 中身 |
|---|---|
| `AUDIT.ja.md` | 実地の監査。速さの基準と、導線ごとの観察 |
| `DISCREPANCIES.ja.md` | 資料とコードの食い違い（コードに従った） |
| `data/` | 計測の生の数値 |
| `RENDERER-DECISION.ja.md` | 描画方式の決定（未作成） |
| `VERIFY.ja.md` | 検証の手引き（未作成。それまでは下の「確かめ方」） |

## 作業単位と状態

| # | 単位 | 状態 | 確かめ方 |
|---|---|---|---|
| LM-0 | 準備（作業ツリー、依存、基準の試験） | 実装済み・検証待ち | 下の「基準の試験」 |
| LM-1c | 速さの基準 | 実装済み・検証待ち（機械が混んでいたので、静かなときに測り直す） | 下の「速さを測る」。`AUDIT.ja.md` 1 章と ±20% 以内か |
| LM-1a | 試験の基準（除外された 172 本） | 実装済み・検証待ち。基準：163 本が合格、9 本は鍵の操作を断られて失敗（もともと鍵を使う試験）。鍵なしの画面試験は、Chromium を起動する了承を待っている | 下の「除外された試験」。`data/base-conservative.json` と同じ結果か |
| LM-1b | 実地の監査（導線ごと） | 作業中 | — |
| LM-1d | 改善点の確定版 | 未着手 | — |
| LM-S1 | 場面 1 の世界（台本が命令を入れる） | 実装済み・検証待ち | 下の「台本の確認」。ページでは、建設の列・控え・編成中の軍・自分の進軍（道つき）が出る |
| LM-S2 | 場面 2 の世界（S1 の見本） | 未着手 | — |
| LM-3 | 接続とスイッチ、俳優の台帳 | 未着手 | — |
| LM-F1〜F11 | 事実ごとの見せ方 | 未着手 | — |
| LM-2 | 滑らかさ：試作と決定 | 未着手 | — |
| LM-8〜10 | カメラ・光と音・選んだときの重ね方 | 未着手 | — |
| LM-C | 批評 → 直し → 撮り直し（2 周以上） | 未着手 | — |

## 道具（`permutation-gateway/screens/livingmap/`）

| ファイル | 役目 |
|---|---|
| `serve.mjs` | 鍵を使わない見本の世界を、ふつうのブラウザで開けるようにする。試験用のウォレット（鍵なし・署名を断る）をページに渡し、`/start` で開く。`--live` で動き続ける世界、`--dense` で込んだ世界、`--out` で計測の保存先 |
| `dense-world.mjs` | 込んだ世界（第 2・第 3 輪の全州に村）。計測用 |
| `frames-page.mjs` | ページの中で動く、コマ時間の計測（`/__lm/frames.mjs` として配られる） |
| `director.mjs` | 見本の台本。動き続ける見本の世界に、村の持ち主の命令（建設・訓練・編成・進軍）を世界の側から入れる。署名はしない。進軍の道は、ページ自身の形式の控え（進軍の帳面）として渡す |
| `director-page.mjs`・`director.css` | 台本のページ側。帳面の控えを受け取り、「見本の再生」の札を出す |
| `director.check.mjs` | 台本の確認（ブラウザなし） |
| `run-conservative.mjs` | CI が保守的に除外している画面の試験 172 本を、鍵を拒む番人つきで 1 本ずつ流す |

## 確かめ方

作業ツリーの根から。

**基準の試験（CI と同じ組）**
```
scripts/ci/node-keyfree.sh permutation-gateway 'test/web-*.test.mjs'
node scripts/ci/scan-node-key-tests.mjs --check
```
基準の SHA では 693 件が合格、失敗 0（2026-11-18）。

**除外された試験（地図の試験の多くはここ）**
```
node permutation-gateway/screens/livingmap/run-conservative.mjs --known workstreams/07-player-experience/living-map/data/base-conservative.json
```
基準で落ちる 9 本（鍵を使う試験）以外が落ちたら、終了コード 1。

**台本の確認**
```
cd permutation-gateway/screens
node --import ./codex/no-key-node.mjs --test livingmap/director.check.mjs
```
動く形で見るには：
```
node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41761 --stage holding --live --turn 30 --script
```
`http://127.0.0.1:41761/start` を開く。1 ターン 30 秒。最初のターンに農場・槍兵 300・編成、次のターンに進軍が入る。台本の記録は `/__lm/director.json`。

**見本の世界を開く**
```
cd permutation-gateway/screens
node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41760 --stage holding
```
`http://127.0.0.1:41760/start` を開く。村の持ち主（アステルの町ラマール）として地図が出る。鍵は作らない。命令は断られる（見るだけ）。
観戦ページは `http://127.0.0.1:41760/frontier/spectate.html?devWallet=off`。

**速さを測る**
```
node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41762 --stage holding --dense --out <保存先>
```
ページを画面に出したまま、開発者ツールのコンソールで：
```
const { measure } = await import('/__lm/frames.mjs');
const r = await measure();
await fetch('/__lm/save?name=<名前>', { method: 'POST', body: JSON.stringify(r) });
```
結果の `hidden` が `false`、`gpu` が実機の名前であることを確かめる。隠れたタブや、GPU を使わない描画の数値は使わない。
