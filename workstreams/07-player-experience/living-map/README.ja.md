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
| `RENDERER-DECISION.ja.md` | 描画方式の決定（作り直さない）と、その数値 |
| `CRITIQUE.ja.md` | 批評 → 直し → 撮り直しの記録（周ごと）。`shots/` に写真 |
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
| LM-3 | 接続とスイッチ、俳優の台帳 | 実装済み・検証待ち | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-actors.test.mjs'`（11 件）。`?living=1` なしでは `living/` を読み込まない（`app.mjs` の 1 か所） |
| LM-F1 | 建設：入植者の駒 1 つ（足場の外側）、足場が進み具合で 4 段。札はターンで言う「農場 · ターン 44 に完成」（そのターンに入ったら残りの分と秒）。待っている建物は「次：石切り場」「3 番目：伐採場」 | 実装済み・検証待ち（画面はアプリ内ブラウザで確認。自動の画面試験はまだ無い） | 下の「生きた層を見る」。`__wyllsLiving.drawn()` に `worker` と `tag` |
| LM-F2 | 訓練の入場（1 回だけ）と札「控え N」 | 実装済み・検証待ち（入場の動きは未撮影） | `__wyllsLiving.moments()` に `train` が 1 件ずつ。同じ記録で 2 度出ない（試験あり） |
| LM-F3 | 編成：軍の足もとの輪がターンの終わりまで埋まる | 実装済み・検証待ち（画面での確認はこれから） | `__wyllsLiving.drawn()` に `ring` |
| LM-F5 | 他国の出発：出発地に文の札（近い順に 3 つまで） | 実装済み・検証待ち（画面での確認はこれから） | 俳優に道・向きの欄が無いことは試験で固定 |
| LM-F11 | 煙は事実だけ | 実装済み・検証待ち（生きた層では、飾りの煙を出さない。煙が上がるのは、動いている工房だけ） | 工房のない村・他人の村から煙が出ない |
| LM-S2 | 場面 2 の世界（S1 の見本：工房・倉・隊商・塔・柵・国の構え、輪ごとの村の一覧） | 実装済み・検証待ち | `node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41763 --live --turn 30 --s1 --query living=1`（`permutation-gateway/screens` で）。ページが S1 として読む（`s1On()` が true、配信 3 本と `/h/overview2/{0,1,2}/latest.bin` が読める。地図に「読めていません」の札が出ない）。`--s1 dry`：鉱石が足りない工房。`--s1 cold`：止まった工房（規則上は、村の鉱石の生産が 0 のときだけ。見え方の確認用で、見本には使わない） |
| LM-F7 | 工房：動いている＝白く光る炉・槌の拍に合わせた火花・高い煙の柱、札「工房 · 兵器 +4/時」。材料が尽きた＝鈍い赤の火・細く低い煙、札「工房 · 鉱石不足で速さ 75%」。止まった＝暗い炉の口、煙なし、札「工房 · 鉱石がなく停止中」。速さは、規則の次の精算が出す値を画面側で写して求める（鉱石が尽きる秒・建物の完成・休眠を、その時刻どおりに） | 実装済み・検証待ち（full と short は画面で確認。cold は `--s1 cold` で確認できる） | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-workshop.test.mjs'`（11 件。数値は規則の試験 `permutation-rules/src/frontier/arms.rs` と同じ）。`__wyllsLiving.cast()` に `workshop`（`state`・`bps`・`lacking`）、`drawn()` に `forge` |
| LM-F10 | 遠景：中距離（ズーム 0.32〜0.5）で、荷車と道（ターンの目盛りつき）、倉・塔・柵、建設の丸い印と進み具合の輪、工房の灯り（灯・鈍い赤・暗）、他国の出発の丸い印。世界図（0.32 未満）で、荷の道の線と玉、出発の点 | 実装済み・検証待ち（荷車・工房・倉は画面で確認。建設と出発の印は、場面 1 の世界でこれから） | `__wyllsLiving.drawn()` に `far:cart`・`far:forge`・`far:build`・`far:seal`。国境の線の種類（戦争・通行・同盟）は未着手 |
| LM-F9 | 隊商：牛車が記録の道の上を、時計どおりに連続して進む。道にターンごとの目盛り、御者の駒、札「隊商 · 鉱石 200 · ターン 55 に到着」。村に着く・村を出るときは、門の前（屋根の上に乗らない） | 実装済み・検証待ち（画面はアプリ内ブラウザで確認） | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-carts.test.mjs'`（7 件）。`__wyllsLiving.drawn()` に `road`・`cart`・`tag`。地図の「位置は推定」の荷車は、歩みを計算できた隊商については出ない |
| LM-C | 批評の 1 周目 | 済（`CRITIQUE.ja.md`）。直しは一部（控えの駒、働き手の位置、足場の縁取り、札をターンで言う、待ちの建物の名前） | — |
| LM-F4・F6・F8 | 自分の進軍の流れの印、ターンの変わり目（封が開く）、倉の中身の段 | 未着手（S1 の絵では、ターンの変わり目に戦いの再生が既にある。足りない所を 2 周目の批評で見極める） | — |
| — | 既存の不具合の修正：建設の列の順番（`map/board.mjs villageWork`） | 実装済み・検証待ち | `node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-board.test.mjs`（16 件） |
| LM-2 | 滑らかさ：大きな画面のキャッシュ | 実装済み・検証待ち。決定は `RENDERER-DECISION.ja.md`（作り直さない。上限を機械の記憶に合わせる）。寄り引きの引っかかりは未着手 | `?living=1&cache=default` と `?living=1` を、同じ窓で続けて測る（下の「速さを測る」）。`data/ab-player-2056x1200-*.json` と同じ向きの差が出るか。`scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-budget.test.mjs'`（5 件） |
| LM-9 | 光：ターンの終盤に琥珀色、変わり目に朝の光（案。`?light=0` で消せる） | 実装済み・検証待ち（画面で色の変化を確認。朝の光の動きは未撮影） | `document.querySelector('.living-dusk')` の不透明度が、ターンの 6 割までは 0、終わりで約 0.55 |
| LM-9 | 音：工房の槌（火花と同じ拍）と火の低い音、足場の木槌、荷車の車輪と軸のきしみ。描かれているものだけ・近景だけ・画面の中央ほど大きく・左右の位置つき。録音は使わず、その場で合成。消音と「最初の操作まで無音」は、ページの音のスイッチに従う。`?sound=0` で消せる | 実装済み・検証待ち（消音のまま、鳴った回数で確認。耳では未確認：節目①でオーナーに聞いてもらう。CC0 の録音との聞き比べは未着手） | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-sound.test.mjs'`（7 件）。ページで地図を 1 回押したあと `__wyllsLiving.sound()`：`context` が `running`、工房が見えていれば `played.clink` が 1 秒に 0.8 回ずつ増える |
| — | 札の整理：地図が自分の名札を置いたのと同じ台帳で札を置く（村の名札・軍の札に重ならない）。駒の上に札を置かない。離れて置かれた札は細い線で結ぶ。既定の距離では、要るものだけ | 実装済み・検証待ち（画面で確認） | `__wyllsLiving.drawn()` の `tag` に、離れて置かれたものは `led: true` |
| LM-8・LM-10 | カメラ、選んだときの重ね方 | 未着手（「村へ戻る」印・届く範囲・塔の見張る範囲は、今の地図に既にある） | — |
| LM-C | 批評 → 直し → 撮り直し（2 周以上） | 2 周目の写真を撮影済み（`shots/round2/` 16 枚。S1 の絵、変更前との比較つき）。点検役の批評を `CRITIQUE.ja.md` に記録する | — |

## 道具（`permutation-gateway/screens/livingmap/`）

| ファイル | 役目 |
|---|---|
| `serve.mjs` | 鍵を使わない見本の世界を、ふつうのブラウザで開けるようにする。試験用のウォレット（鍵なし・署名を断る）をページに渡し、`/start` で開く。`--live` で動き続ける世界、`--dense` で込んだ世界、`--out` で計測の保存先 |
| `dense-world.mjs` | 込んだ世界（第 2・第 3 輪の全州に村）。計測用 |
| `frames-page.mjs` | ページの中で動く、コマ時間の計測（`/__lm/frames.mjs` として配られる） |
| `check-page.mjs` | ページの中で動く、俳優の決まりの点検（`/__lm/check.mjs`）。コンソールで `const { check } = await import('/__lm/check.mjs'); check()`。描かれたものに俳優がいるか（`orphan`）、俳優が根拠の記録を名指ししているか（`noEvidence`）、他国の出発に余計な欄が無いか（`sealExtra`）、見えていない土地に他人の俳優がいないか（`hiddenLand`）。2026-11-19：見本の世界（`--script --s1`）の近景・中距離・世界図で `ok: true` |
| `director.mjs` | 見本の台本。動き続ける見本の世界に、村の持ち主の命令（建設・訓練・編成・進軍）を世界の側から入れる。署名はしない。進軍の道は、ページ自身の形式の控え（進軍の帳面）として渡す |
| `director-page.mjs`・`director.css` | 台本のページ側。帳面の控えを受け取り、「見本の再生」の札を出す |
| `director.check.mjs` | 台本の確認（ブラウザなし） |
| `s1-world.mjs` | S1 の見本の世界。見本のサーバーの答えを S1 の形に直す（季節・村・州を layout 2 に、工房 1 つ、倉 3、隊商 2、塔・柵、国の構え、輪ごとの村の一覧 PSFOV2）。隊商は、規則と同じ歩みで動き続ける |
| `run-conservative.mjs` | CI が保守的に除外している画面の試験 172 本を、鍵を拒む番人つきで 1 本ずつ流す |

## 生きた層（`permutation-server/web/frontier/living/`）

`?living=1` のときだけ読み込む。切れば、地図は今までどおり。

| ファイル | 役目 |
|---|---|
| `actors.mjs` | 純粋な部品。記録 → 俳優。記録 1 件に俳優 1 つ。他国の出発の俳優には、出発地・規模・到着のターンしか無い |
| `facts.mjs` | ページが持っている記録を、俳優の材料として読む（地図が描くのに使ったのと同じ記録） |
| `paint.mjs` | 描き手。駒は既存のミニチュア（`people/minis.mjs`）だけを使う。働き手は、その国の「入植者」 |
| `workshop.mjs` | 純粋な部品（ほかを何も読み込まない）。村の工房が、ある秒にどの速さで動いているかを、規則の精算（`Holding::settle`）と同じ手順で求める |
| `forge.mjs` | 工房の火・火花・煙の描き手。村の絵の中の工房の位置（`map/village.mjs workshopSpots`）に重ねる |
| `afar.mjs` | 遠景の描き手。中距離と世界図で、同じ俳優を小さな印として同じ場所に描く |
| `sound.mjs` | 何が聞こえるか（描かれたものから決める純粋な部品）と、音の合成（ブラウザの中だけ） |
| `carts.mjs` | 純粋な部品。隊商の道と、いまの位置（記録された歩み） |
| `moments.mjs` | 1 回だけの動き（訓練した兵の入場） |
| `index.mjs` | 地図への接続。演出エンジンの描き手として入り、札は地図の札の描き手で描く |
| `budget.mjs` | 地図が取っておく絵の大きさの上限を、機械の記憶に合わせて決める（純粋な部品） |
| `light.mjs`・`living.css` | 卓の灯りでターンの残りを伝える（案） |

既存の描き手に入れた継ぎ目（どれも、生きた層が入れたときだけ働く。既定は今までどおり）：
- `people/units.mjs`：`setScaffoldStages`（足場を進み具合で 4 段に描く）
- `fx/idle.mjs`：`setSmokeRule`（どの村から煙を出すかを決める）
- `map/fmap.mjs`：`stillMax`・`apronMax`（取っておく絵の大きさの上限を、地図ごとに差し替える。3 か所）、`afar`（遠景の印を描いたあとに呼ぶ、任意の入口。1 か所）
- `map/village.mjs`：`workshopSpots`（村の絵の中の工房の煙突・炉の口・足もとの位置）、`setWorkshopPlace`（工房を立てる場所を差し替える。生きた層は、旗竿のすぐ右に立て直す。もとの場所では、自分の村の国旗が煙突と煙を隠すため）
- `lang/en-frontier-play.mjs`：札の文 6 つ（「{0} · ターン {1} に完成」「次：{0}」「{0} 番目：{1}」「{0}不足で速さ {1}%」「{0}がなく停止中」「{0}と{1}」）

試験についての注意：機械が混んでいると、時間に頼る試験が一度だけ落ちることがある（2026-11-19 に `web-frontier-marches.test.mjs` が 1 回。単独では 2 回とも合格）。`run-conservative.mjs` は、基準に無い失敗を 2 回まで流し直し、通れば「flaky」と書く。

画面に出ているものと、その根拠は、ページのコンソールで読める：
```
__wyllsLiving.cast()       // 俳優の一覧
__wyllsLiving.evidence()   // 俳優ごとの根拠の記録
__wyllsLiving.drawn()      // 直前の絵で描いたもの（近景：forge・reserve・worker・cart・ring・road・tag／遠景：far:cart・far:build・far:forge・far:seal）
__wyllsLiving.moments()    // 1 回だけの動きの履歴
```

## 確かめ方

作業ツリーの根から。

**生きた層を見る**
```
cd permutation-gateway/screens
node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41761 --stage holding --live --turn 30 --script --query living=1
```
`http://127.0.0.1:41761/start` を開き、村に寄る（ズーム 1.6 以上が見やすい）。開いて 8 秒後に農場、14 秒後に槍兵 300、20 秒後に編成、次のターンに進軍が入る。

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
