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
| `FIRST-LOOK-SHEET.ja.md` | 初めて見る人に見せる用紙（写真 4 枚と 5 問）。まだ誰にも見せていない。人ではない点検役の答えを参考として載せてある |
| `CHECKPOINT-1.ja.html` | 節目①の資料（写真つきのページ）。見本のサーバーを動かして `http://127.0.0.1:41766/__lm/notes/CHECKPOINT-1.ja.html` で開く（ファイルのまま開くと、アプリの表示では写真が出ない） |
| `DETAIL.ja.md` | タイルと建物のディテール、プレイヤーの置き方（2026-11-19 の依頼）。いまの状態、公開プロジェクトの比較、決めたこと、単位、確かめ方、限界。写真は `shots/detail/` |
| `DETAIL.ja.html` | 上の写真つきのページ。`http://127.0.0.1:41766/__lm/notes/DETAIL.ja.html` |
| `ITEMS.ja.md` | 地図の上の物を増やす：森・街・城（2026-11-19 の追加の依頼）。いままでの物、Civ7 と公開プロジェクトの比較、決めたこと、単位、確かめ方、独立の点検 4 回（4〜7 回目。直しは 3 回で上限、7 回目は検証だけ）の指摘と対応、限界。11 章：世界設定の資料に合わせる作業（オーナーの「読んでよい」のあと。エンバーの作り直し、独立の点検 4 回＝8〜11 回目、直し 3 回で上限、残った物と決めてほしいこと）。12 章：森と地面を、いつもの距離でも見分けられるようにする作業（2026-11-20 のオーナーの選択のあと。公開プロジェクトの実測、林の型の作り直し、ビャクシン・茂み・岩などの描き直し、地面のまとまりとにじみ、独立の点検 3 回＝12〜14 回目、直し 2 回。いまの決まりは 12-7〜12-9、残った限界と決めてほしいことは 12-13） |
| `ITEMS.ja.html` | 上の写真つきのページ。`http://127.0.0.1:41766/__lm/notes/ITEMS.ja.html` |
| `PLAN.ja.md` | 計画（第 2 版）の写しと、進めるうちに変えた点 |
| `VERIFY.ja.md` | 検証の手引き（検証役が流し直すコマンドと、画面で確かめる点） |

## 作業単位と状態

| # | 単位 | 状態 | 確かめ方 |
|---|---|---|---|
| LM-0 | 準備（作業ツリー、依存、基準の試験） | 実装済み・検証待ち | 下の「基準の試験」 |
| LM-1c | 速さの基準 | 実装済み・検証待ち（機械が混んでいたので、静かなときに測り直す） | 下の「速さを測る」。`AUDIT.ja.md` 1 章と ±20% 以内か |
| LM-1a | 試験の基準（除外された 172 本） | 実装済み・検証待ち。基準：163 本が合格、9 本は鍵の操作を断られて失敗（もともと鍵を使う試験）。鍵なしの画面試験は、Chromium を起動する了承を待っている | 下の「除外された試験」。`data/base-conservative.json` と同じ結果か |
| LM-1b | 実地の監査（導線ごと） | 作業中 | — |
| LM-1d | 改善点の確定版 | 未着手 | — |
| LM-S1 | 場面 1 の世界（台本が命令を入れる）。開幕は、ページ自身の「留守中の戦いの再生」（約 28 秒）のあと：32 秒後に農場、44 秒後に槍兵 300、50 秒後に編成、その次のターンに進軍。開幕のあとは、休んだ軍を解散して新しい軍を編成する周期で、約 9 ターンごとに進軍が出る（どれも遊ぶ人が出せる命令）。入口（`/`）は、世界の時計を動かさない静かなページ。入口のリンクは、立ち上げごとの新しい番地（`lm-<立ち上げの名前>.localhost`）で世界を開く（前回の立ち上げの記録がブラウザに残っていても混ざらない） | 実装済み・検証待ち | 下の「台本の確認」（2 件）。ページでは、建設の列・控え・編成中の軍・自分の進軍（道つき）が出る。台本の記録と、台本が見ている世界の状態は `/__lm/director.json` |
| LM-3 | 接続とスイッチ、俳優の台帳 | 実装済み・検証待ち | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-actors.test.mjs'`（13 件）。`?living=1` なしでは `living/` を読み込まない（`app.mjs` の 1 か所） |
| LM-F1 | 建設：入植者の駒 1 つ（足場の外側）、足場が進み具合で 4 段。札はターンで言う「農場 · ターン 44 に完成」（そのターンに入ったら残りの分と秒）。待っている建物は、区画に杭と縄だけ。札は次の 1 件だけ「次：石切り場」（寄ったとき） | 実装済み・検証待ち（画面はアプリ内ブラウザで確認。自動の画面試験はまだ無い） | 下の「生きた層を見る」。`__wyllsLiving.drawn()` に `worker` と `tag` |
| LM-F2 | 訓練の入場（1 回だけ）と控え。控えは、兵種ごとの駒（3 種まで）と、全体で 1 枚の札：いつもの距離は合計「控え 500」（1 種だけなら「控え 槍兵 400」）、寄ると内訳「控え 槍兵 400・斥候 100」。いつもの距離では、近くに空きが無ければ札を出さない | 実装済み・検証待ち（入場の動きは未撮影。札は `shots/round3/42`） | `__wyllsLiving.moments()` に `train` が 1 件ずつ。同じ記録で 2 度出ない（試験あり） |
| LM-F3 | 編成：軍の足もとの輪がターンの終わりまで埋まる | 実装済み・検証待ち（画面での確認はこれから） | `__wyllsLiving.drawn()` に `ring` |
| LM-F5 | 他国の出発：出発地に文の札（近い順に 3 つまで） | 実装済み・検証待ち（画面での確認はこれから） | 俳優に道・向きの欄が無いことは試験で固定 |
| LM-F11 | 煙は事実だけ | 実装済み・検証待ち（生きた層では、飾りの煙を出さない。煙が上がるのは、動いている工房だけ） | 工房のない村・他人の村から煙が出ない |
| LM-S2 | 場面 2 の世界（S1 の見本：工房・倉・隊商・塔・柵・国の構え、輪ごとの村の一覧） | 実装済み・検証待ち | `node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41763 --live --turn 30 --s1 --query living=1`（`permutation-gateway/screens` で）。ページが S1 として読む（`s1On()` が true、配信 3 本と `/h/overview2/{0,1,2}/latest.bin` が読める。地図に「読めていません」の札が出ない）。`--s1 dry`：鉱石が足りない工房。`--s1 cold`：止まった工房（規則上は、村の鉱石の生産が 0 のときだけ。見え方の確認用で、見本には使わない） |
| LM-F7 | 工房：動いている＝白く光る炉・槌の拍に合わせた火花・高い煙の柱、札「工房 · 兵器 +4/時」。材料が尽きた＝鈍い赤の火・細く低い煙、札「工房 · 鉱石不足で速さ 75%」。止まった＝暗い炉の口、煙なし、札「工房 · 鉱石がなく停止中」。速さは、規則の次の精算が出す値を画面側で写して求める（鉱石が尽きる秒・建物の完成・休眠を、その時刻どおりに） | 実装済み・検証待ち（full と short は画面で確認。cold は `--s1 cold` で確認できる） | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-workshop.test.mjs'`（11 件。数値は規則の試験 `permutation-rules/src/frontier/arms.rs` と同じ）。`__wyllsLiving.cast()` に `workshop`（`state`・`bps`・`lacking`）、`drawn()` に `forge` |
| LM-F10 | 遠景：中距離（ズーム 0.32〜0.5）で、荷車と道（ターンの目盛りつき）、倉・塔・柵、建設の丸い印と進み具合の輪、工房の灯り（灯・鈍い赤・暗）、他国の出発の丸い印。世界図（0.32 未満）で、荷の道の線と玉、出発の点 | 実装済み・検証待ち（荷車・工房・倉は画面で確認。建設と出発の印は、場面 1 の世界でこれから） | `__wyllsLiving.drawn()` に `far:cart`・`far:forge`・`far:build`・`far:seal`。国境の線の種類（戦争・通行・同盟）は未着手 |
| LM-F9 | 隊商：牛車が記録の道の上を、時計どおりに連続して進む。道にターンごとの目盛り、御者の駒、札「隊商 · 鉱石 200 · ターン 55 に到着」。村に着く・村を出るときは、門の前（屋根の上に乗らない） | 実装済み・検証待ち（画面はアプリ内ブラウザで確認） | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-carts.test.mjs'`（7 件）。`__wyllsLiving.drawn()` に `road`・`cart`・`tag`。地図の「位置は推定」の荷車は、歩みを計算できた隊商については出ない |
| LM-C | 批評の 1 周目 | 済（`CRITIQUE.ja.md`）。直しは一部（控えの駒、働き手の位置、足場の縁取り、札をターンで言う、待ちの建物の名前） | — |
| LM-F6 | ターンの変わり目：終わったターンに自分の村の蓄えが実際に増えた分を、町の名札の場所に小さな札のまとまりで出す（見出し「ターン N」＝終わったターン。蓄えごとに絵と「+12」。1 以上は整数。3 つまで 1 列、4 つは 2 列）。作った建物が 1 回きらめく。ターンの帯が消えてから出る。出ているあいだ、その町の名札と近くの札は下がり、地図の文字はその場所を避ける。最初から見ていなかったターンは出さない | 実装済み・検証待ち（画面はアプリ内ブラウザで確認。`shots/round3/05`〜`07`、`14`、`46`） | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-ledger.test.mjs' 'test/web-frontier-living-room.test.mjs'`（9 件・9 件）。ページでターンをまたいだあと `__wyllsLiving.moments()` に `{kind: 'ledger', lines, played}` |
| LM-F1 | 建物の完成：ページ自身の完成の演出（町の光と「石切り場が完成」）は、列が空になったときにしか鳴らなかった。列に次があるときも鳴らす。足場のあった場所に土ぼこり、そこから建物そのものへ光が飛び、建物が 1 回光る | 実装済み・検証待ち（`shots/round3/17`〜`20`。土ぼこりと光の動きは写真では確認できていない） | `__wyllsLiving.moments()` に `{kind: 'built', by: 'living' または 'page', raised: 'building' または 'yard' または false}` |
| LM-F9 | 隊商の到着：自分の荷車が着いた瞬間に「到着 · 鉱石 200」。村に着いたときは、その村の名札の上に出る | 実装済み・検証待ち（`shots/round3/17`） | `__wyllsLiving.moments()` に `{kind: 'arrival', played}` |
| LM-F4 | 自分の進軍の出発：封蝋が道の先に降り、隊列が歩き出す（ページが、自分で命じた進軍に出す既存の演出）。このブラウザが命じていない自分の進軍（見本の台本、同じブラウザの別の窓）では鳴らなかったので、新しい自分の進軍が出たターンに 1 回だけ、同じ演出を鳴らす。行軍のあいだは、隊列の上に誰が何人かの札「槍兵 600」（ページ元来の「ターン N に到着 · あなたにだけ見えます」の上。空きが無ければ少し離して線でつなぐ） | 実装済み・検証待ち（`shots/round3/47`〜`51`） | `__wyllsLiving.moments()` に `{kind: 'sealed', by: 'living', played}`。このブラウザが 3 分以内に進軍を命じていたら `by: 'page'`（ページ自身が鳴らす） |
| — | 門前の危険：自分と戦争中の国の軍が自分の村の隣にいるとき、その軍の足もとに、その国の色の歯つきの輪。駒の横に赤い三角の印と、札「来襲の恐れ · シンダー 200」（印の右。空きが無ければ左、それも無ければ門の下）。ほかの演出のあいだも下がらない | 実装済み・検証待ち（`shots/round3/37`〜`39`） | `__wyllsLiving.cast()` に `threat`。国の構えは公開の配信（`nations.json`）から読む。構えが無い季節では、ほかの国すべて |
| — | 遠景の軍の数（州ごとの小旗と数） | **外した**（2026-11-19）。数が、見えていないマスの軍も含んでいた。置き場所も州の中心で、軍のいる場所ではなかった。見えている軍 1 つずつの印から作り直す（次の段） | `__wyllsLiving.drawn()` に `far:hosts` が無い。試験「no actor is made of a count of hosts in a province」 |
| — | 工房とキャラクター：工房を旗竿のすぐ右に立てると、自分のキャラクターの立ち位置（旗竿の右）と重なり、工房が隠れた。工房があるあいだ、キャラクターの第一候補を工房の向こう側にする | 実装済み・検証待ち（`shots/round3/22`・`23`） | 近くで見て、工房の絵と煙がキャラクターに隠れない |
| LM-F8 | 倉の中身の段 | 未着手 | — |
| — | 既存の不具合の修正：建設の列の順番（`map/board.mjs villageWork`） | 実装済み・検証待ち | `node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-board.test.mjs`（16 件） |
| LM-2 | 滑らかさ：大きな画面のキャッシュ | 実装済み・検証待ち。決定は `RENDERER-DECISION.ja.md`（作り直さない。上限を機械の記憶に合わせる）。寄り引きの引っかかりは未着手 | `?living=1&cache=default` と `?living=1` を、同じ窓で続けて測る（下の「速さを測る」）。`data/ab-player-2056x1200-*.json` と同じ向きの差が出るか。`scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-budget.test.mjs'`（5 件） |
| LM-9 | 光：ターンの終盤に琥珀色、変わり目に朝の光（案。`?light=0` で消せる） | 実装済み・検証待ち（画面で色の変化を確認。朝の光の動きは未撮影） | `document.querySelector('.living-dusk')` の不透明度が、ターンの 6 割までは 0、終わりで約 0.55 |
| LM-9 | 音：工房の槌（火花と同じ拍）と火の低い音、足場の木槌、荷車の車輪と軸のきしみ。描かれているものだけ・近景だけ・画面の中央ほど大きく・左右の位置つき。録音は使わず、その場で合成。消音と「最初の操作まで無音」は、ページの音のスイッチに従う。`?sound=0` で消せる | 実装済み・検証待ち（消音のまま、鳴った回数で確認。耳では未確認：節目①でオーナーに聞いてもらう。CC0 の録音との聞き比べは未着手） | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-frontier-living-sound.test.mjs'`（7 件）。ページで地図を 1 回押したあと `__wyllsLiving.sound()`：`context` が `running`、工房が見えていれば `played.clink` が 1 秒に 0.8 回ずつ増える |
| — | 札の整理：地図が自分の名札を置いたのと同じ台帳で札を置く（村の名札・軍の札に重ならない）。駒の上に札を置かない。離れて置かれた札は細い線で結ぶ。いつもの距離の札は、建設中・危険・止まった工房だけ。ゆずる札（控え・荷車・待ちの建物・全力の工房・行軍の兵）は、近くに空きが無ければ出さない。危険の札を最初に置く | 実装済み・検証待ち（画面で確認。`shots/round3/40`・`41`） | `__wyllsLiving.drawn()` の `tag` に、離れて置かれたものは `led: true` |
| LM-8・LM-10 | カメラ、選んだときの重ね方 | 未着手（「村へ戻る」印・届く範囲・塔の見張る範囲は、今の地図に既にある） | — |
| LM-C | 批評 → 直し → 撮り直し（2 周以上） | 3 周目まで済み（`CRITIQUE.ja.md`）。3 周目の点検役の判定は「道のりの 3 割弱」。指摘 39 件のうち、対応 10、一部 9、未対応 2（引いたときの戦況、寄ったときの絵）、既存の部品の問題として記録・相談・提案 17、意図どおり 1 | — |

## 道具（`permutation-gateway/screens/livingmap/`）

| ファイル | 役目 |
|---|---|
| `serve.mjs` | 鍵を使わない見本の世界を、ふつうのブラウザで開けるようにする。試験用のウォレット（鍵なし・署名を断る）をページに渡し、`/start` で開く。`--live` で動き続ける世界、`--dense` で込んだ世界、`--out` で計測の保存先。台本つき（`--script`）のときは、`/` が入口のページになる（世界の時計を動かさない）。`/__lm/notes/<ファイル>` で、この作業の記録（節目の資料ページと写真）を同じサーバーから読める |
| `dense-world.mjs` | 込んだ世界（第 2・第 3 輪の全州に村）。計測用 |
| `frames-page.mjs` | ページの中で動く、コマ時間の計測（`/__lm/frames.mjs` として配られる） |
| `check-page.mjs` | ページの中で動く、俳優の決まりの点検（`/__lm/check.mjs`）。コンソールで `const { check } = await import('/__lm/check.mjs'); check()`。描かれたものに俳優がいるか（`orphan`）、俳優が根拠の記録を名指ししているか（`noEvidence`）、他国の出発に余計な欄が無いか（`sealExtra`）、見えていない土地に他人の俳優がいないか（`hiddenLand`）。2026-11-19：見本の世界（`--script --s1`）の近景・中距離・世界図で `ok: true` |
| `director.mjs` | 見本の台本。動き続ける見本の世界に、村の持ち主の命令（建設・訓練・編成・進軍）を世界の側から入れる。署名はしない。進軍の道は、ページ自身の形式の控え（進軍の帳面）として渡す |
| `door.css` | 入口のページの見た目（台本つきの見本の世界の `/`） |
| `director-page.mjs`・`director.css` | 台本のページ側。帳面の控えを受け取り、「見本の再生」の札を出す。前回の立ち上げの帳面がブラウザに残っていたら、ページが読む前に片づける（見本の世界は、立ち上げ直しても季節とウォレットが同じ） |
| `director.check.mjs` | 台本の確認（ブラウザなし） |
| `s1-world.mjs` | S1 の見本の世界。見本のサーバーの答えを S1 の形に直す（季節・村・州を layout 2 に、工房 1 つ、倉 3、隊商 2、塔・柵、国の構え、輪ごとの村の一覧 PSFOV2）。隊商は、規則と同じ歩みで動き続ける。自分の町のまわりに、6 つの国・4 つの段階の村 8 つと州の砦 3 つを置く（見本の値。砦を読む 3 つの記録に答える）。倉・塔・柵と隊商の道は、水のマスと州の砦のマスを避ける |
| `s1-world.check.mjs` | 見本の世界の置き場所の確認（ブラウザなし。3 件） |
| `run-conservative.mjs` | CI が保守的に除外している画面の試験 172 本を、鍵を拒む番人つきで 1 本ずつ流す |
| `lab-page.mjs` | 見本台と撮影の道具（`/__lm/lab.mjs`）。コードで描く絵（村・山・木・小物・プレイヤーの像・自然の物・林の型ごとの森・国ごとの町と城塞・州の砦）を無地の上に大きく並べる `lab(…)`、地図の画素をそのまま写す `crop(…)`、重ね描きの時間を測る `timeOver()` |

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
| `moments.mjs` | 1 回だけの動き：訓練した兵の入場、ターンの変わり目の「作った分」（見出しつき）、隊商の到着、建物の完成（足場の場所の土ぼこりと、建物への光） |
| `ledger.mjs` | 純粋な部品。1 秒ごとに見た蓄えから、ターンごとの「増えた分」を数える（命令で記録が書き直された分、見ていなかった間の分は数えない） |
| `room.mjs` | 純粋な部品。演出のあいだ下がる札の決め方、数の札のまとまりの並べ方・占める場所、控えの 1 枚の札が何を言うか、札が取れる場所（上・下・横） |
| `index.mjs` | 地図への接続。演出エンジンの描き手として入り、札は地図の札の描き手で描く |
| `budget.mjs` | 地図が取っておく絵の大きさの上限を、機械の記憶に合わせて決める（純粋な部品） |
| `light.mjs`・`living.css` | 卓の灯りでターンの残りを伝える（案） |
| `detail/noise.mjs` | 純粋な部品。ハッシュ・乱数・つなぎ目のない雑音・間隔を保った点の置き方 |
| `detail/ground.mjs` | 地面の細部。むら・きめ・小物（草・花 5 種・石・茂みなど 16 種×16 通り）を州の地面の絵に焼き込み、寄ったときは画面の細かさで重ね描きする。小物は、世界に固定した点の表から取り、マスの境をまたいで場所ごとにまとまる（濃淡と種類をゆっくりした雑音で決める）。縁・岸・別の土地との境・空き地のまわりには置かない。陰では暗くなる（州の絵の明るさを 1 度読む）。まとまり（花・背の高い草・枯れ草の、マスより大きい細長い帯。隣へまたがれないマスには置かない）の下に、そのまとまりの色のやわらかいにじみ（地面の色の仲間だけ。花の色＝国の色に見える色は使わない。`&haze=0` で外せる。`ITEMS.ja.md` の 12-7）。地面の絵が持つ低い小物は焼き込ませず、草地と平原のタイルの絵の中の点はならす（一層だけ）。畑の作物、鉱山・石切り場・伐採場の重ね描き。品物・道具・水面の筋は描かない |
| `detail/town.mjs` | 建物の細部。村の描き手（`map/village.mjs`）が描いた家・塔・砦・柵に、屋根の段・窓・戸・土台・木組み・石積みを足す。見張り台・柵・砦（`map/structures.mjs`）には、床板・屋根の段・杭の木目・門の板・石垣の継ぎ目。庭には家具だけ（腰掛け・つなぎ柵・低木・切り株）。大きさで 4 段階 |
| `detail/relief.mjs` | 山と木の細部。線ではなく面で描く：支稜の光と陰の面・稜線・雪の縁・裾の小物、モミの針と葉先、広葉樹の葉の明暗と縁の葉 |
| `detail/flora.mjs` | 地図に立つ自然の物（`ITEMS.ja.md`）。木・茂み・岩・葦の 18 種類 × 4 通り。森の木の種類を「林の型」で決める（5 つ。主の木が 6 割、ほかの木が 3〜5 種類で 4 割。ナラ林とブナ林には針葉樹が 1 割ほど混ざる。ポプラは林の型には入れず、森の水辺にだけ立つ。暗い森から明るい森への順に国じゅうで変わる。型は木 1 本ごとに決め、境目は広くなじむので、マスの縁に沿わない。木は地図の置いた場所から少しずれて立ち、老木が混ざる。木の足もとに、種類ごとの床の色。`ITEMS.ja.md` の 12-7）。開けた土地（木は、木の多い一帯の草地と平原にだけ、1 マスに 1 本まで）と岸（葦を縁に沿って連ねる）に立つ物を置き、その影を地面に落とす。記録を表さない（切り株・枯れ木・積んだ石・廃墟などは無い） |
| `detail/styles.mjs` | 国ごとの建て方 6 つ（同じ建物の系統の中で、屋根の傾き・壁の材・塔の太さと高さ・塔と天守の頭を変える）と、家ごとの違い（傾き・階数・煙突・寄棟・木組み・差し掛け）、石の壁の町の門。州の砦の造り 3 つ（州の番号で決まり、持ち主では変わらない）。村と砦の描画の間だけ働く（村の外の物は変えない） |
| `detail/figure.mjs` | プレイヤーの像。大きさ（2026-10-10 の 0.55 倍）、兵の駒と同じ暗い丸い台と金の縁、影、暗い縁取り、立つ場所（町の右前、畑の束より手前） |

既存の描き手に入れた継ぎ目（どれも、生きた層が入れたときだけ働く。既定は今までどおり）：
- `people/units.mjs`：`setScaffoldStages`（足場を進み具合で 4 段に描く）
- `fx/idle.mjs`：`setSmokeRule`（どの村から煙を出すかを決める）
- `map/fmap.mjs`：`stillMax`・`apronMax`（取っておく絵の大きさの上限を、地図ごとに差し替える。3 か所）、`afar`（遠景の印を描いたあとに呼ぶ、任意の入口。1 か所）
- `map/village.mjs`：`workshopSpots`（村の絵の中の工房の煙突・炉の口・足もとの位置）、`setWorkshopPlace`（工房を立てる場所を差し替える。生きた層は、旗竿のすぐ右に立て直す。もとの場所では、自分の村の国旗が煙突と煙を隠すため）
- `lang/en-frontier-play.mjs`：札の文 6 つ（「{0} · ターン {1} に完成」「次：{0}」「{0} 番目：{1}」「{0}不足で速さ {1}%」「{0}がなく停止中」「{0}と{1}」）
- `people/onboard.mjs`：`setCharacterBeside`（自分の村の旗竿の右に何かが立っているとき、キャラクターの第一候補をその向こう側にする。生きた層は工房を渡す）
- `people/crowds.mjs`：`BUILDING_FROM`（建設中の建物は、必ず土台より先の段から描く）
- 地図の上の物（`ITEMS.ja.md` の 4 章に一覧）：`map/relief.mjs setReliefKinds`、`map/sprites.mjs` の `woodKinds`・`landStanding`・`standSig`・`tileAt`・`villageLook`、`map/village.mjs` の `shape`・`forms`・`begin`／`end`・`look`（村）と `paintFortress`・`fortressSprite` の `look`（州の砦の造り）、`map/keeps.mjs` の `KeepBoard.fortLook`・`lookOf`
- 細部（`DETAIL.ja.md` の 4 章に一覧）：`map/village.mjs setVillageDetail`（道具が持ち出す `detail` と、`structure` の入口を含む）、`map/structures.mjs`（見張り台・柵・砦を描いたあとの `detail.structure`）、`map/relief.mjs setReliefDetail`（`grain` を含む）、`map/sprites.mjs` の `landDetail`・`landOver`・`kept`・`paints`・`landOwnsLow`・`landCalm`、`map/fmap.mjs`（取っておく絵に `kept: true`、「進軍中」の札を像の足もとへ）、`map/hostmarks.mjs` の札の `start`、`map/landuse.mjs fieldPlan`、`map/marcher.mjs` の `setMarcherShare`・`setMarcherEdge`、`people/onboard.mjs` の `setCharacterShare`・`setCharacterGround`・`setCharacterEdge`・場所の順（`order`）・持ち込みの場所（`places`）、`people/leader-motion.mjs` の `paintLeaderMotion` の `edge`

ページのバス（`fx/bus.mjs`）に生きた層が出す知らせ（どちらも、ページ自身が出すのと同じ形。ページが出したときは出さない）：
- `moment {kind: 'built'}`：列に次がある建物の完成
- `march:sealed`：このブラウザが命じていない自分の進軍の出発

試験についての注意：機械が混んでいると、時間に頼る試験が一度だけ落ちることがある（2026-11-19 に `web-frontier-marches.test.mjs` が 1 回。単独では 2 回とも合格）。`run-conservative.mjs` は、基準に無い失敗を 2 回まで流し直し、通れば「flaky」と書く。

画面に出ているものと、その根拠は、ページのコンソールで読める：
```
__wyllsLiving.cast()       // 俳優の一覧
__wyllsLiving.evidence()   // 俳優ごとの根拠の記録
__wyllsLiving.drawn()      // 直前の絵で描いたもの（近景：forge・reserve・worker・cart・ring・road・threat・tag／遠景：far:cart・far:build・far:forge・far:seal）
__wyllsLiving.moments()    // 1 回だけの動きの履歴（train・ledger・arrival・built・sealed。鳴らしたか、誰が鳴らしたか）
__wyllsLiving.sound()      // 音の状態と、鳴った回数
```

## 確かめ方

作業ツリーの根から。

**生きた層を見る**
```
cd permutation-gateway/screens
node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41761 --stage holding --live --turn 30 --script --query living=1
```
`http://127.0.0.1:41761/` は入口のページ（世界の時計はまだ動かない）。そこの「見本の世界を開く」で開く（立ち上げごとの新しい番地 `lm-….localhost` で開くので、前回の記録が混ざらない。開けないブラウザでは、入口の 2 つ目のリンク）。最初の約 28 秒は、ページ自身が留守中の戦いを再生する。開いて 32 秒後に農場、44 秒後に槍兵 300、50 秒後に編成、その次のターンに進軍が入る。S1 の絵と工房・隊商も一緒に見るには `--s1` を足す（オーナーに見せる見本はこの形：`--live --turn 30 --script --s1 --query living=1`）。
ページは、画面に出ている状態で開く（隠れたまま開くと地形の絵が読み込まれず、赤い平らな地図になる。読み直せば直る）。

**基準の試験（CI と同じ組）**
```
scripts/ci/node-keyfree.sh permutation-gateway 'test/web-*.test.mjs'
node scripts/ci/scan-node-key-tests.mjs --check
```
基準の SHA では 693 件が合格、失敗 0（2026-11-18）。この作業の試験を足した現在は 754 件が合格、失敗 0（2026-11-19、`b372549bd`）。生きた層だけなら `node --test permutation-gateway/test/web-frontier-living-*.test.mjs`（7 本・61 件）。

**除外された試験（地図の試験の多くはここ）**
```
node permutation-gateway/screens/livingmap/run-conservative.mjs --known workstreams/07-player-experience/living-map/data/base-conservative.json
```
基準で落ちる 9 本（鍵を使う試験）以外が落ちたら、終了コード 1。

**台本と、見本の世界の置き場所の確認**
```
cd permutation-gateway/screens
node --import ./codex/no-key-node.mjs --test livingmap/director.check.mjs
node --import ./codex/no-key-node.mjs --test livingmap/s1-world.check.mjs
```
動く形で見るには：
```
node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41761 --stage holding --live --turn 30 --script
```
`http://127.0.0.1:41761/start` を開く。1 ターン 30 秒。開いて 32〜50 秒に農場・槍兵 300・編成、その次のターンに進軍が入り、以後は約 9 ターンごとに進軍が出る。台本の記録と、台本が見ている世界の状態（野営地・軍・控え）は `/__lm/director.json`。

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
