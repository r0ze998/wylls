# WYL-16 ロスター案：新しいキャラクター・ユニットの見た目・戦闘演出（提案のみ）

状態：**提案の下書きです。新しい絵もコードも作っていません。** r0ze の依頼（2026-12-07 20:17–20:20 JST、`wylls-grok-state/inbox/2026-12-07-2021-r0ze-characters-effects.md`）の (4)：「こういうキャラとから演出とか欲しいな」「代わり映えがするから」。
この文書は **国ごと・兵種ごとの見た目と演出の一覧（ロスター）** と、参考クリップ・競合の調査、費用の見積もりです。選ぶところはすべて **r0ze への質問**（§9、Q-W16R-1〜9、★＝推奨）にしました。答えが出るまで、新しいキャラクターの絵は作りません。

English summary: [the end of this file](#english-summary).

守ること（依頼とこのリポジトリの決まり）：

- **ダメージ・バランス・数字は変えません。** 演出は記録（衝突の結果）が言うことだけを見せます（`fx/README.md`：「an effect is driven by a real record」）。連鎖や一撃多殺は**見た目だけ**です。
- 揺れ・粒子・時間・イージングは**出典つき**で決めます（§3）。
- `prefers-reduced-motion` と設定「演出：フル／控えめ／オフ」（`fx/motion.mjs`）に従い、揺れだけを切る設定を足します（WYL-16 の実装側の PR が入れます）。音は既定で消音のままです。
- 絵はこのゲームの絵（Blender で描いた 2.5D のミニチュア、6 人のリーダー、引き継ぎパック）に合わせます。一般的な AI 絵の見た目にはしません（§1）。

---

## 1. いまある絵と演出（再利用の元）

コードと絵を読んで確かめたものです（main `506aae3fa`）。

| 種類 | いまあるもの | 場所 | 足りないもの |
|---|---|---|---|
| 兵 8 種 × 6 国（**絵は 2 組**） | 槍兵・弓兵・騎兵・長槍兵・弩兵・騎士・斥候・開拓者。どちらの組も **立ち 1 コマ＋歩き 2 コマ × 左右** だけ（160 px と 320 px のシート、カード 48 枚）。**体験版が描くのは `art/units/@1x`・`@2x`（style A：リポジトリの Blender スクリプトで描いたもの）**。征服シーズン（devnet・ローカル）だけが `art/units/mobs-v1/`（r0ze の引き継ぎパック）を描く（`art/pack.mjs artPackOn`） | `people/minis.mjs`（`paintMini`：`lunge`・`pulse`・`shade`・当たりの色足し） | **攻撃・被弾・倒れるコマがない**。馬だけの絵がない |
| リーダー 6 人 | 体験版：`motion-v1`（待機 4・歩き 8・攻撃 8・被弾 4）。征服シーズン：`motion-v2`（それに勝利 12 コマ） | `art/leaders3d/`、`people/leader-motion.mjs` | 倒れるコマがない。体験版には勝利のコマがない |
| エフェクトのシート | `select`・`depart`・`impact`（0.5 秒）・`hit`（0.625 秒）・`build_complete`・`capture`（6 国）。**征服シーズンだけ**。体験版の演出はすべてコードで描く | `art/vfx/first-v1/`、`fx/sheetfx.mjs` | 飛び道具・光条・地面の跡 |
| 粒子（コード） | dust・spark・ember・smoke・shard・leaf・coin・mist・ink。プール 2,048、記録の id で種を決める | `fx/particles.mjs` | — |
| 動きの部品 | `outCubic`・`outBack`・`outElastic`・`spring`・`phase`（予備動作→当たり→余韻）、ヒットストップ `clock.hitStop`、世界の揺れ 2〜8 px／120〜250 ms（HUD は揺れない） | `fx/ease.mjs`、`fx/clock.mjs`、`fx/engine.mjs` | 揺れだけを切る設定 |
| 戦闘の場面 | 7.0 秒（`PHASE`）。3 回の打ち合い＋決着、当たりごとに 70 ms 止める、損害の数字、勝敗の題 | `people/battle.mjs`、`fx/battle.mjs` | 兵種ごとの違い、国ごとの違い |
| 待機の動き | リーダーの呼吸（上下 3 %、2 秒）、水・雲・煙 | `leader-motion-data.mjs LEADER_BREATH`、`fx/idle.mjs` | モブの待機 |

**体験版が先**という依頼なので、この案は「体験版が描く組（style A・`motion-v1`・コードの演出）」でまず成り立つように書いています。シートの演出（`impact`・`hit` など）と書いたところは、体験版ではコードの同じ役の演出（`spark`・`flash`・`dust`）に読みかえます。

絵の方針（従うもの。`docs/` に「visual-style」という名前の文書はありません → 食い違い D-2）：

- `docs/frontier/art/units/README.md`：ずんぐりした卓上ミニチュア（約 4.5 頭身）、国の色の縁がある低い土台、タイルと同じ光と影、**兵種はシルエットで読む**。
- `docs/frontier/ui-shell/UNITS-REDESIGN.md`：**マップの 1 つのもの＝ 1 つの人形**。状態は動きとラベルで言う。群衆は描かない。
- `docs/frontier/ux/UX-DESIGN.md` §8：予備動作→当たり→長い余韻。当たりは**白いシルエットにしない**（光を足す `HIT_TINT` 0.6、2 コマ）。
- `permutation-server/web/frontier/palette.mjs`：国の色＝リーダーの服の色（赤・水色・黄・紫・白・橙）。「あなたのもの」は金の輪。

**ルールにある兵種は 7 つ**（`permutation-rules/src/frontier/catalog.rs unit_of`：Spearman・Archer・Horseman・Pikeman・Crossbowman・Knight・Scout）と開拓者です。**攻城兵器と英雄ユニットはルールにありません**（§5.4・§5.6、Q-W16R-4・5）。

---

## 2. 参考クリップと競合の調査

GitHub のソースを `gh` で読んで確かめたものには ✔、記憶だけのものには（記憶）と書きます。

| ゲーム | 絵と仕組み | 戦闘の見せ方（数字） | ライセンス | Wylls に使えること |
|---|---|---|---|---|
| **参考クリップ：Realms Frontier**（x.com/heynejc、8 秒） | ✔ `BibliothecaDAO/eternum` の中の「Frontier Season 1」というモード。three.js、リグつき GLB モデル（スプライトではない） | クリップ（inbox の説明）：斥候が 1 マス動く／槍の光条が敵から敵へ連鎖／氷と炎の爆発がマスの外まで／カメラの揺れ／ユニットがマスの 80〜90 %／待機の動き／赤い HP バッジ／倒したあと騎手のいない馬が残る。✔ コード：戦いは**結果から拍の表を作る**（`fight-choreography.ts`：予備動作 0.9 秒、応じる一撃 0.3 秒、全体 2 秒、倒れた姿は 1.5 秒残る）。近接の当たり 0.42 秒（斬り弧 0.55→1.40 倍）。粒子は 4 段 12／24／48／96。同じ場面を 5 分に 3 回以上見ると半分の長さ。OS の「視差を減らす」で揺れ・粒子・閃光なし | MIT（モデルの一部は別ライセンス） | **「結果→拍の表」の作り方**と段階つきの粒子数。光条・爆発・馬のコードは未確認 |
| **Battle for Wesnoth** | ✔ 2D スプライトのヘックス。兵ごとに手描きの攻撃・防御・死亡コマ | ✔ 近接：的へ **0.6 マス踏み込んで戻る 300 ms**（当たりは真ん中）。被弾：赤 50 % を 75 ms × 2。死亡：600 ms で消える。移動 200 ms／マス。待機の小芝居は **20〜40 秒に 1 回**、設定で切れる | GPL-2.0（考え方だけ使う。コードは写さない） | コマが少ないスプライトでも、踏み込み＋色＋消え方で読める |
| **Unciv** | ✔ ヘックス 4X、libGDX、アイコンに近い駒 | ✔ 攻め手が 10 単位寄る 0.3 秒、両者が赤く 0.2 秒 × 2、損害の数字 1.2 秒で 90 上がる | MPL-2.0 | いちばん安い下限。これだけでも「起きたこと」は伝わる |
| **AncientBeast** | ✔ ヘックスの戦術、Phaser、スプライト | ✔ 被弾で 3〜12° 傾く（90 ms）。死亡：90° 倒れて 500 ms で消える。飛び道具：距離 × 75 ms。**連鎖する稲妻：1 跳び 130 ms、次の跳びは 0.8 倍の時点で重ねて始める、全体 420 ms、当たりの閃光 170 ms** | コード AGPL-3.0、絵 CC-BY-SA 4.0（考え方だけ） | クリップの「槍の光条の連鎖」にいちばん近い作り |
| The Battle of Polytopia（記憶） | ローポリ、駒がマスの 7 割ほど、跳ねて出て、当たりで弾む | 短い（1 秒未満）、数字は少ない | 非公開 | 小さい画面での読みやすさ |

揺れの作り方 2 つ（✔）：

| 作り方 | どこ | 数字 | ライセンス | 向き・不向き |
|---|---|---|---|---|
| 毎コマ乱数でずらす | Phaser `cameras/2d/effects/Shake.js`、Shattered Pixel Dungeon `Camera.java`（＋直線の減衰） | 100 ms、画面の 5 % | MIT／GPL-3.0 | 簡単。重なると途切れて見える |
| **トラウマ²＋ノイズ**（Eiserloh, GDC 2016） | Bevy `examples/camera/2d_screen_shake.rs` | 1 回 +0.4、毎秒 0.5 減る、ずれ＝ノイズ × トラウマ² × 最大 20 px | MIT／Apache-2.0 | 当たりが重なっても自然。小さい当たりは小さく、大きい当たりだけ大きい |

揺れの設定がある OSS（✔）：Shattered Pixel Dungeon（0〜4、既定 2）、Mindustry（0〜2 倍、既定 1 倍）。Eternum は OS の設定に従うだけ。Wesnoth は待機アニメのオン／オフ。

トゥイーン・粒子の部品（✔ ライセンス）：tween.js（MIT）、anime.js（MIT）、Phaser（MIT）は参考にできます。GSAP は独自ライセンスなので写しません。Wylls は自前の `fx/ease.mjs` をそのまま使えば足ります（新しい依存は要りません）。

---

## 3. 演出の決め方と出典

| 決めること | 提案 | 出典 |
|---|---|---|
| 演出は情報の邪魔をしない | 数字・勝敗・誰の兵かは、演出がなくても読める。演出は「何が起きたか」を強めるだけ | Hicks, Dickinson, Holopainen, Gerling (2018) "Good Game Feel: An Empirically Grounded Framework for Juicy Design"（DiGRA 2018）。Hicks, Gerling, Dickinson, Vanden Abeele (2019) "Juicy Game Design: Understanding the Impact of Visual Embellishments on Player Experience"（CHI PLAY 2019）は、飾りが見た目の魅力を上げても成績は変えないと報告（記憶。ネットワークは GitHub だけの決まりなので原文は読み直していません） |
| 量は中くらい | 当たり 1 回の粒子は 12〜48、決着だけ 96 まで。毎回同じ強さにしない | Eternum `motion-scale.ts` ✔。Kao (2020) "The effects of juiciness in an action RPG"（記憶：なし・極端より中〜高がよい） |
| 揺れ | いまの上限（2〜8 px、120〜250 ms、**平行移動だけ**・回転なし・HUD は揺らさない）を守る。重なる当たりはトラウマ² で足す。強さは `HIT_POWER`（0.8／0.9／1.0／決着 1.4）に比例。設定「揺れ：オン／弱め／オフ」。控えめ・オフ・`prefers-reduced-motion` では 0 | Jan Willem Nijman (Vlambeer) "The Art of Screenshake"（2013、記憶）；Eiserloh (GDC 2016)；Bevy の例 ✔；SPD・Mindustry の設定 ✔；`fx/engine.mjs SHAKE_PX／SHAKE_MS` |
| ヒットストップ | 当たりごとに 70 ms（いまの `HIT_STOP`）。決着だけ 100 ms まで | Nijman の講演の "sleep"（記憶）；`people/battle.mjs`；UX-DESIGN §8.3（60〜80 ms） |
| 踏み込み | 予備動作 150 ms（少し引く `inBack`）→ 0.6 マス踏み込んで戻る 300 ms（`outCubic`）。当たりは真ん中 | Wesnoth `animation.cpp` ✔；UX-DESIGN §8.3 |
| 被弾 | 光を足す 2 コマ（`HIT_TINT` 0.6）＋星、0.08 マス下がって 90 ms、3〜12° 傾いて戻る（`outBack`）。白いシルエットにしない | AncientBeast `animations.ts` ✔；`fx/README.md` 決まり 6 |
| 倒れる | 70° まで傾きながら沈み、500〜600 ms で消える。土台の跡は 1.5 秒残す（あとは wyl16-aftermath の「戦いの跡」へ） | Wesnoth 600 ms ✔；AncientBeast 500 ms ✔；Eternum 1.5 秒 ✔；Nijman の "permanence"（記憶） |
| 待機 | 呼吸：上下 2〜3 %、周期 2.0〜2.6 秒、駒ごとに位相をずらす（種は駒の id）。小芝居（馬が首を振る、槍を持ち直す）は 8〜20 秒に 1 回。160 ms 刻み（`IDLE_FRAME_MS`）で描く。控えめ・オフでは止まった絵 | `LEADER_BREATH`；Wesnoth の待機 20〜40 秒 ✔；Eternum の待機クリップ ✔ |
| 連鎖の光条 | 1 跳び 130 ms、次は 0.8 倍の時点で始める、全体 ≤ 420 ms、当たりの閃光 170 ms。**記録で兵を失った相手だけ**をつなぐ。数字は記録のまま | AncientBeast `vfx/lightning` ✔（AGPL：考え方だけ、コードは新しく書く） |
| 長さ | 通りがかりの再生は 2.5 秒以内（wyl16-playback）、カメラを送る場面は 7.0 秒のまま。同じ種類を続けて見るときは短く | Eternum 2 秒・くり返しは半分 ✔；`PHASE` |

---

## 4. 国ごとのロスター（6 国）

**考え方：魔法の「氷・炎」ではなく、国の教義の「素材」で色をつけます。** Wylls の世界に魔法はありません。教義の名前（石・潮・炎・緑・光・鉄）は `fi18n.mjs`／国選びの画面にすでにあります。クリップの氷と炎の爆発にあたる派手さは、潮（水しぶき・霧）と炎（火の粉）で出せます（Q-W16R-2）。

各国に「**看板ユニット**」を 1 つ決めます。教義表（`docs/frontier/DESIGN.md` §4.1）の兵種の傾きに合わせた**見た目の強調だけ**で、強さは変えません。

| 国（色） | 教義 | 国の印（いまの絵にあるもの） | 看板ユニット（シルエットの案） | 国の演出（既存の粒子・シート） | 再利用するもの |
|---|---|---|---|---|---|
| **Aster**（赤 `#cc303b`） | 石の守り手 | 兜の要石、赤い陣羽織 | **石垣の長槍兵**：長槍を斜めに構え、大きい盾を地面に立てる。構えると盾がそろう | 石のかけら（`shard`）＋黄土の土煙（`dust`）。構え（Brace）で受けたとき、盾の列に火花 | 長槍兵の行、`impact` シート、リーダー Aster（元帥） |
| **Borealis**（水色 `#31bedb`） | 潮 | 頬の波線、海の帽子、かもめの羽 | **潮の軽騎兵**：前かがみの騎手、たなびく水色の布、反ったサーベル | 水しぶき（`mist` を白〜水色で）＋水色の波紋（`ripple`）。駆け抜けたあとに細い飛沫の線 | 騎兵の行、`depart` シート、リーダー Borealis（船長） |
| **Cinder**（黄 `#eac21b`） | 炎 | 目の煤の帯、赤い馬毛の兜飾り、炎の髷 | **炎の突撃槍兵**：槍を低く前へ、兜飾りが後ろへ流れる | 火の粉（`ember`）＋火花（`spark`）。突撃（Assault）の踏み込みに火の粉の尾。**火そのものは、記録で野営地が焼けたときだけ**（いまの決まりのまま） | 槍兵の行、`hit` シート、リーダー Cinder（伝令） |
| **Dunmar**（紫 `#a34cd8`） | 緑 | 葉の頬紋、葉の頭巾、枝の冠 | **森の遊撃弓兵**：頭巾と葉のマント、片膝をついて弓を引く | 木の葉（`leaf`）が矢の通り道に舞う。側面（Flank）からの矢は弧が大きい | 弓兵の行、`leaf` 粒子、リーダー Dunmar（頭巾の人） |
| **Ember**（白 `#edeee7`） | 光 | こめかみの羅針の星、測量士の帽子とゴーグル、真鍮の羅針盤 | **測量の弩兵**：弩を肩に、腰に羅針盤。狙いをつける細い「測量線」 | 真鍮の光の点（`coin` の色違いを小さく）＋インク（`ink`）。狙いの線は細い金の線（**線は自分の兵から相手へ。他国の封印された進軍の向きは描かない**という決まりは守る） | 弩兵・斥候の行、`select` シート、リーダー Ember（測量士） |
| **Fjordal**（橙 `#f19232`） | 鉄 | 目の下の鉄色の筋、眼鏡つき兜、毛皮の襟 | **鉄の重騎士**：鎧をつけた馬、長い槍、盾。いちばん重い当たり | 鉄の火花（`spark` を白〜橙）＋かけら（`shard`）。当たりの揺れは上限の 8 px、土煙の輪が大きい | 騎士の行、`impact` シート、リーダー Fjordal（ヤール） |

読みやすさの決まり：国は**色と土台の縁**で読み、兵種は**シルエット**で読みます。黄（Cinder）と橙（Fjordal）は金の「あなたの輪」と近いので、輪は作りで見分けます（`palette.mjs YOURS_MARK` のまま）。白（Ember）の粒子は明るい地面で消えるので、濃い縁（`NATION_DARK`）をつけます。

---

## 5. 兵種ごとのロスター（拍と演出）

拍の時間は §3 の表のものです。「いま」と書いたものは、いまある絵・コードだけで作れます（段階 A）。「追加コマ」は、同じモデルから攻撃・被弾・倒れる姿を描き足す場合です（段階 B、新しいデザインではありません）。

### 5.1 槍（槍兵・長槍兵）

| 項目 | 案 |
|---|---|
| シルエット | 槍兵：槍＋丸盾（国の印）。長槍兵：体の 2 倍の長槍を斜めに |
| 色・国の印 | 陣羽織と盾が国の色、土台の縁が国の色、自分のものは金の輪 |
| 待機 | 呼吸。8〜20 秒に 1 回、槍を持ち直す（1 コマ分 2° 傾けて戻す） |
| 攻撃 | 少し引く 150 ms → 0.6 マス突く 300 ms（槍兵）／長槍兵は**踏み込まず** 0.25 マスだけ槍を出す（守りの兵に見える） |
| 被弾 | 光 2 コマ＋星、0.08 マス下がる、盾側に 6° 傾いて戻る |
| 倒れる | 後ろへ 70° 倒れて沈む、550 ms。槍だけ 1.5 秒残る（追加コマがあるとき） |
| 演出 | **槍の光条（連鎖）**：決着の一撃で、守り側の**兵を失った組が 2 つ以上**あるときだけ、槍の先から細い光の線が組から組へ跳ぶ（1 跳び 130 ms）。線の色は攻め手の国の `NATION_LIGHT`。**見た目だけ、損害の数字は記録のまま**（Q-W16R-3） |
| 再利用 | いま：`paintMini` の `lunge`、`impact`・`hit` シート、`spark`・`dust`。追加コマ：突く 2・被弾 1・倒れる 2 |

### 5.2 騎兵（騎兵・騎士）

| 項目 | 案 |
|---|---|
| シルエット | 騎兵：ずんぐりした馬と掲げたサーベル。騎士：鎧の馬、長い槍、盾（土台は 1.5 倍：`miniBaseR`） |
| 色・国の印 | 騎士は馬鎧と槍が国の色 |
| 待機 | 呼吸（馬の胴が上下 2 %、周期 2.6 秒）。8〜20 秒に 1 回、馬が首を振る・足を踏みかえる（歩きコマ A を 160 ms だけ見せる。**いまの絵でできる**） |
| 攻撃 | 助走：歩きコマ 2 つを速く回しながら 0.8 マス駆け抜けて戻る 420 ms（`outQuart`）。土煙の尾。騎士は当たりのヒットストップ 100 ms |
| 被弾 | 馬が 4° のけぞる、0.1 マス下がる |
| 倒れる | 騎手が消え（500 ms）、**馬だけがマスに残る**（騎手のいない馬。跡として数ターン：wyl16-aftermath）。馬だけの絵が要ります（Q-W16R-6） |
| 演出 | 国ごとの尾（Borealis：飛沫、Fjordal：鉄の火花）。騎士の当たりは土煙の輪が 1.6 マス（マスの外まで） |
| 再利用 | いま：騎兵・騎士の行の歩きコマ、`depart` シート、`dust`（`ring`）。追加：馬だけ 1 行（左右 × 立ち・歩き 2） |

### 5.3 射撃（弓兵・弩兵）

| 項目 | 案 |
|---|---|
| シルエット | 弓兵：頭巾、弓と矢筒。弩兵：弩を前に構える |
| 待機 | 呼吸。ときどき弦を確かめる（腕の高さの 2 px の上下） |
| 攻撃 | **踏み込まない**。引く 180 ms（体が 3 % 沈む）→ 放つ（1 コマ 2° 反る）。矢：距離 × 75 ms（1 マス 75 ms、上限 300 ms）、弓は弧、弩は直線。尾は 3 コマ |
| 被弾・倒れる | 槍と同じ（盾がないので傾きは 10° まで） |
| 演出 | 矢の雨：兵の数で 3〜9 本（`figuresFor` の対数と同じ決め方）。当たりに小さい `hit` シート。Dunmar は葉、Ember は測量線 → 矢 |
| 再利用 | いま：`battle.mjs` の矢（UX-DESIGN §8.3「arrows with trails」）、`hit` シート。追加コマ：引く 1・放つ 1 |

### 5.4 攻城（ルールに兵種がありません）

| 項目 | 案 |
|---|---|
| 位置づけ | **ユニットではなく、攻め手の「道具」**。記録が「壁のある村・旗の城への攻め」のときだけ、攻め手の横に破城槌（または梯子）の小道具を出す。記録にないものは出さない（Q-W16R-4） |
| シルエット | 屋根つきの破城槌を 2 人が押す（土台は騎兵と同じ 1.5 倍）。屋根の布が国の色 |
| 待機 | なし（戦いの間だけ出る） |
| 攻撃 | 引く 250 ms → 壁へ 0.4 マス当てる 200 ms。当たりで壁に石のかけら（`shard`）と土煙、揺れは上限 |
| 被弾・倒れる | 攻め手が退いた・壊滅した記録のとき、屋根が傾いて煙（`smoke`）。跡として残骸（wyl16-aftermath） |
| 再利用 | `shard`・`dust`・`smoke`、`impact` シート、建物の足場の絵（`people/units.mjs scaffold`）。**小道具の絵 1 つ（6 色）は新しく要ります** |

### 5.5 斥候

| 項目 | 案 |
|---|---|
| シルエット | マントと杖、ほかより小さい（0.9 倍） |
| 待機 | 呼吸＋ときどき遠くを見る（体を 3° ひねる） |
| 動き | 1 マスの移動を 200 ms（Wesnoth の値）、跳ねる着地（`outBack`）。探検したマスは、いまの「掃く」演出（`playReveal`） |
| 攻撃・被弾・倒れる | 戦う兵ではないので、攻撃は短く突く（0.3 マス 200 ms）だけ。被弾・倒れるは槍と同じで小さく |
| 演出 | 足あとの点が 1 ターン残る（自分の斥候だけ。他国の向きは描かない） |
| 再利用 | 斥候の行、`ink`・`mist`、`select` シート |

### 5.6 リーダー（英雄）

| 項目 | 案 |
|---|---|
| 位置づけ | **いまの 6 人のリーダーをそのまま「英雄」として使う**（カメラを送る戦いでは、すでに兵の後ろに立っています）。新しい英雄ユニットはルールにありません（Q-W16R-5） |
| 待機 | いまの待機 4 コマ＋呼吸 |
| 攻撃 | いまの攻撃 8 コマ（0.56 秒に合わせる）。**決着の一撃だけ**、国の演出を大きく（粒子 96、揺れ上限） |
| 被弾 | いまの被弾 4 コマ |
| 勝ち・負け | 勝ち：いまの勝利 12 コマ（1.7 秒。征服シーズンの `motion-v2` だけ。体験版は待機のまま国の色の光）。負け：被弾の最後のコマで止めて暗く（`FIGURE_SHADE` 0.42）。倒れるコマは作らない（リーダーは死なない） |
| 再利用 | `motion-v1` の 4 クリップ（体験版）／`motion-v2` の 5 クリップ、`capture` シート（6 国） |

---

## 6. 共通の演出（国や兵種によらないもの）

| 演出 | 案 | いまあるもの |
|---|---|---|
| 損害の小さい赤バッジ | いまの損害の数字（象牙色に墨の縁、28 px）をそのまま。HP バッジは駒のラベル（兵数の札）に統一（wyl16-units） | `LOSS_PX`、`unitPill` |
| マスの外まで広がる当たり | 決着の一撃だけ、`impact` シートを 1.4〜1.8 マスの幅で。ふだんの当たりは 1 マス以内 | `paintSheet` の `tileWidth` |
| 戦いの跡 | 倒れた兵の武器、焦げ、騎手のいない馬、破城槌の残骸（wyl16-aftermath が作るもの。この文書は種類の一覧だけ） | `burn`（野営地） |
| 揺れの設定 | 「揺れ：オン／弱め／オフ」。演出「控えめ／オフ」と OS の設定では常に 0（Q-W16R-8 は既定値） | `fx/motion.mjs` |
| 音 | 既定は消音のまま。新しい音は作らない（いまの `clash`・`drum` だけ） | `fx/audio.mjs` |

---

## 7. 性能：いまの測定と、足すときの予算

**いまの戦闘の場面を、変更なしで測りました**（main `506aae3fa`、体験版 `dist/`、**体験版のふだんの絵**、`?fx=battle&fxrate=1&fxcam=1.5`、参加前の地図、ヘッドレス Chromium（120 Hz。描画の経路は確かめていません：実機の GPU と違うはずです）、6 秒待ってから 10 秒の `requestAnimationFrame` の間隔。ほかの作業が同じ Mac で動いている中での 1 回の測定）。記録：`wylls-grok-state/evidence/wyl16-roster/baseline-frames-default-art.json`（引き継ぎパックの絵 `&art=on` で測ったもの：`baseline-frames-artpack-on.json`。デスクトップの戦闘は 36.9 fps、スマホは 70.4 fps で、ほぼ同じ）、スクリプト `measure-default.mjs`・`measure.mjs`。

| 画面 | 場面 | 演出 | 平均 fps | 中央値 ms | p95 ms | 25 ms 超のコマ | 50 ms 超 | 長いタスク |
|---|---|---|---:|---:|---:|---:|---:|---:|
| 1440×900 | 地図だけ | フル | 98.2 | 8.3 | 17.4 | 38 | 3 | 0 |
| 1440×900 | **戦闘（7 秒）** | フル | **38.5** | 24.9 | 66.7 | 181 | 46 | 28 |
| 1440×900 | 戦闘 | 控えめ | 75.2 | 8.4 | 41.7 | 101 | 10 | 1 |
| 390×844（×2） | 地図だけ | フル | 112.0 | 8.3 | 16.6 | 4 | 0 | 0 |
| 390×844（×2） | 戦闘（7 秒） | フル | 69.5 | 15.9 | 25.8 | 53 | 0 | 0 |
| 390×844（×2） | 戦闘 | 控えめ | 98.6 | 8.4 | 16.9 | 7 | 0 | 0 |

読み方：**この環境では、いまの戦闘の場面がデスクトップ（1440×900、フル）ですでに 60 fps を下回ります**（平均 38.5 fps、中央値 24.9 ms）。ヘッドレスなので、実機の Chrome ではもっと速いかもしれませんが、**余裕はない**と見るべきです。スマホの大きさは 60 fps を保っています。UX-DESIGN §9 の予算（1440 px で 1 コマ 12 ms）とも合いません（食い違い D-6）。

足すときの決まり（提案）：

1. **先に、いまの戦闘の場面をデスクトップで 60 fps にする**（実機の Chrome で測り直し、重い描き方を直す）。ロスターの演出はそのあと。
2. 粒子は当たり 1 回 12〜48、決着 96、同時に 300 まで（プールは 2,048 のまま）。シートのクリップは 1 マスに同時 2 つまで。
3. 待機の動きは変形だけ（新しいコマを読み込まない）、160 ms 刻み、画面に見えている駒だけ、動いている省だけ描き直す。
4. 新しいシートは、その国・その兵種が画面に出たときに初めて読み込む（いまの決まりのまま）。
5. 各 PR で同じ測り方（`measure-default.mjs`）（1440×900 と 390×844）で前後を比べる。

---

## 8. 費用の見積もり

作業 1 回＝ワーカー 1 回分（150 分以内）＋別の検証 1 回。絵の大きさは `art/README.md` の実測からの比例です。

| 段階 | 中身 | 新しい絵 | 作業 | 絵の増え方 | 危ないところ |
|---|---|---|---|---|---|
| **A：コードだけ** | §5 の拍（踏み込み・被弾・倒れる・待機）を変形と色で。§4 の国の演出を既存の粒子・シートで。槍の光条。揺れの設定 | **なし** | 3〜4 回（兵種の拍／国の演出／光条／測定と直し）＋先に性能直し 1 回 | 0 バイト | デスクトップの性能（§7）。倒れる姿は「傾けて消す」だけなので、絵の説得力は中くらい |
| **B：いまの 8 種にコマを足す** | 攻撃 2・被弾 1・倒れる 2、射撃の引く・放つ、馬だけの行 | 同じモデルから描き足し（新しいデザインなし） | 絵 1〜2 回＋組みこみ 2 回 | シートが約 2 倍。体験版の組（style A）：160 px 版 1.1 → 約 2.2 MB、320 px 版 2.2 → 約 4.4 MB（1 国あたり最初に読むのは約 0.18 → 約 0.36 MB）。引き継ぎパックの組：1.37 → 約 2.7 MB、3.97 → 約 7.9 MB | **絵が 2 組ある**（Q-W16R-7）。体験版の組は `docs/frontier/art/units/_src/units3d.py`（Blender、1 回 約 15 分。この Mac に Blender はある）でワーカーが描き足せる。`mobs-v1` は r0ze の引き継ぎパック（2026-10-10）の絵で、描いた道具はこのリポジトリにない |
| **C：新しいキャラクター** | 国ごとの看板ユニットの専用の絵（6 体）、破城槌（6 色）、新しい英雄 | **あり**（新しいモデル） | 絵は r0ze の道具しだい。組みこみ 1 体あたり 0.5 回 | 1 体（左右 × 6 コマ、160／320 px）で約 30 kB＋約 85 kB。6 体で約 0.7 MB | 絵の統一（AI 絵っぽさ）。攻城・英雄はルールの質問になる |

推奨の順：**性能直し → A →（r0ze が絵を出せるなら）B → C は看板ユニットから 1 国ずつ**。

---

## 9. r0ze への質問（★＝推奨）

`wylls-grok-state/inbox/2026-12-07-2056-wyl16-roster-questions.md` に同じものを送りました。

| 番号 | 質問 | 選択肢 |
|---|---|---|
| **Q-W16R-1** | どこまでやるか | (a) ★ **A（コードだけ、新しい絵なし）を先に**、B・C はそのあと決める ／ (b) A と B を同時に ／ (c) C（新キャラ）から |
| **Q-W16R-2** | 国ごとの演出の味つけ | (a) ★ **教義の素材**（石・潮・炎・緑・光・鉄。魔法なし） ／ (b) クリップのような魔法の属性（氷・炎の爆発） ／ (c) 国の違いなし（色だけ） |
| **Q-W16R-3** | 槍の光条（連鎖、見た目だけ） | (a) ★ **決着の一撃で、兵を失った相手の組が 2 つ以上あるときだけ** ／ (b) 槍の攻撃すべて ／ (c) やらない |
| **Q-W16R-4** | 攻城の見た目（ルールに攻城の兵種はない） | (a) ★ **攻め手の小道具**として、壁のある村・旗の城を攻めた記録のときだけ破城槌を出す（小道具の絵が 1 つ要る） ／ (b) 攻城の見た目なし ／ (c) 攻城ユニットをルールに足す（別の設計と r0ze の OK が要る） |
| **Q-W16R-5** | リーダー・英雄 | (a) ★ **いまの 6 人のリーダーが英雄**（新しい絵なし、決着の一撃を大きく） ／ (b) 国ごとに新しい英雄を足す（見た目だけ、絵が要る） ／ (c) 英雄ユニットをルールに足す（別の設計） |
| **Q-W16R-6** | 騎手のいない馬 | (a) ★ **馬だけの絵を足す**（同じ馬のモデルから。絵が出るまでは、騎兵の跡は武器と土煙だけ） ／ (b) 馬は残さない ／ (c) 騎兵の絵をコードで切り抜く（きれいに切れないので非推奨） |
| **Q-W16R-7** | 追加コマを誰が、どちらの絵の組に描くか（体験版は style A、征服シーズンは引き継ぎパック） | (a) ★ **体験版が先**：ワーカーがリポジトリの Blender スクリプトで **style A に描き足す**（同じモデル、r0ze の OK のあと）。引き継ぎパックの分は、r0ze が道具で出せるときに ／ (b) 体験版も引き継ぎパックの絵に切りかえ、追加コマは r0ze が出す ／ (c) 絵は足さない（A だけ） |
| **Q-W16R-8** | 揺れの既定 | (a) ★ **オン**（いまと同じ強さ。設定で弱め／オフ、OS の「視差を減らす」では常にオフ） ／ (b) 弱めが既定 ／ (c) オフが既定 |
| **Q-W16R-9** | 文字（依頼は Cinzel + Inter。コードにはどちらもない：見出しは明朝、本文は system-ui） | (a) ★ **いまの文字のまま**（Web フォントなし。日本語がきれいで、体験版はネットワークなしで動く） ／ (b) 英字だけ Cinzel + Inter を同梱（約 150〜300 kB、ライセンス SIL OFL） ／ (c) 全部入れ替える |

---

## 10. 見つけた食い違い（コードが正）

| 番号 | 文書・依頼 | コード |
|---|---|---|
| D-wyl16-roster-1 | 依頼：文字は Cinzel + Inter | リポジトリのどこにも Cinzel・Inter はない。`frontier.css`：`--ui: system-ui, …`、`--display: "Hiragino Mincho ProN", …` |
| D-wyl16-roster-2 | 依頼：`docs/` の visual-style の文書・「wylls-visual-style rules」に従う | その名前の文書もスキルもない。近いのは `art/units/README.md`・`ui-shell/UNITS-REDESIGN.md`・`ux/UX-DESIGN.md` §8・`web/frontier/art/README.md` |
| D-wyl16-roster-3 | `fx/README.md`：「no asset files: everything is drawn by code」 | `fx/sheetfx.mjs` が `art/vfx/first-v1/` のシート 22 枚を再生する |
| D-wyl16-roster-4 | `UX-DESIGN.md` §8.3：「white hit flash」 | `fx/README.md` 決まり 6 と `people/battle.mjs HIT_TINT`：白いシルエットにしない（光を 0.6 足す） |
| D-wyl16-roster-5 | `docs/frontier/art/units/README.md`：シートは `art/units/@1x`（style A）、国は Stone／Tide／Flame…。`DESIGN.md` §4.1：教義 C は「Ember」 | 絵は 2 組ある：体験版と基本のゲームは `art/units/@1x`（style A）、征服シーズンは `art/units/mobs-v1/`（引き継ぎパック。`art/pack.mjs`）。国の名前は画面では「Cinder — Doctrine: Flame」「Ember — Doctrine: Lumen」（`fi18n.mjs` I-34） |
| D-wyl16-roster-6 | `UX-DESIGN.md` §9：1 コマ 12 ms（1440 px）／8 ms（390 px） | 測定（§7）：いまの戦闘の場面は 1440×900 で中央値 24.9 ms（ヘッドレス Chromium） |
| D-wyl16-roster-7 | `UNITS-REDESIGN.md` 決まり 7・8：「群衆は描かない」「戦いは同じ駒で」 | `people/battle.mjs`：カメラを送る戦いは片側 12 体までの隊列（`SIDE_FIGURES_MAX`）とリーダーを描く |

---

## English summary

**Status: a proposal only. No new art and no code.** This answers item (4) of r0ze's WYL-16 request (2026-12-07): a roster of unit looks and battle effects per nation and per unit type, a short competitor scan, a cost estimate, and the owner questions Q-W16R-1..9 (§9 above; ★ = recommended). Nothing here changes damage, balance or any number: every effect shows only what the clash record says, and the chain beam is visual only.

**What exists to reuse (§1).** Eight soldier kinds × six nations with a standing frame and two walk frames each (no attack, hit or death frames; no horse-only sprite), **in two art sets**: the walletless demo draws `art/units/@1x` (style A, rendered by the Blender script in this repository), and only a conquest season draws the owner's handover pack `art/units/mobs-v1/`; six leaders with idle, walk, attack and hit clips (victory only in the pack's `motion-v2`); six effect sheets (`select`, `depart`, `impact`, `hit`, `build_complete`, `capture`; conquest seasons only — the demo's effects are all drawn by code); nine particle kinds; easing, hit-stop and a world shake of 2–8 px for 120–250 ms; a 7.0 s staged battle. The rules have seven unit types (Spearman, Archer, Horseman, Pikeman, Crossbowman, Knight, Scout) plus the settler; **there is no siege unit and no hero unit in the rules.**

**Competitor scan (§2), read from source through `gh` unless marked "from memory".** The reference clip's game, Realms Frontier, is the "Frontier Season 1" mode of `BibliothecaDAO/eternum` (three.js, rigged models, MIT): it derives a beat list from the decided outcome (0.9 s wind-up, 0.3 s answer, 2 s fight, fallen linger 1.5 s) and scales particles in tiers of 12/24/48/96; its beam, explosion and riderless-horse code was not verified. Battle for Wesnoth (GPL-2.0): a 0.6-hex lunge and back in 300 ms, red hit flash 2 × 75 ms, 600 ms death fade, an idle fidget every 20–40 s. Unciv (MPL-2.0): a 0.3 s nudge, 0.2 s flashes and a 1.2 s rising label. AncientBeast (AGPL-3.0 code, ideas only): hit tilt 3–12° in 90 ms, death in 500 ms, and a chain bolt of 130 ms hops that overlap at 0.8. Shake: random offset (Phaser, MIT) against trauma² with noise (Bevy example, MIT/Apache-2.0, after Eiserloh's GDC 2016 talk); shake settings in Shattered Pixel Dungeon (0–4) and Mindustry (0–2×).

**Juice choices and sources (§3).** Feedback must never hide game state (Hicks et al. 2018, DiGRA; Hicks et al. 2019, CHI PLAY — cited from memory, not re-read, because this run's network rule is GitHub only); medium amounts (Eternum tiers; Kao 2020, from memory); shake stays inside today's cap, translation only, scaled by `HIT_POWER`, zero under reduced motion, with a setting on / lighter / off (Nijman's "The Art of Screenshake", from memory; Bevy; SPD; Mindustry); hit-stop 70 ms; lunge 150 ms wind-up then 300 ms; hit as added light, never a white silhouette; death 500–600 ms with a 1.5 s trace; breathing 2–3 % every 2.0–2.6 s and a fidget every 8–20 s; the chain beam links only groups the record says lost troops.

**Roster by nation (§4).** Accents come from each doctrine's material, not from magic: Aster — stone pikeman (shards, ochre dust); Borealis — tide light rider (spray, cyan ripple); Cinder — flame shock spearman (embers, sparks; real fire only where the record burned a camp); Dunmar — forest ranger archer (leaves); Ember — surveyor crossbowman (brass glints, ink, a thin sighting line); Fjordal — iron heavy knight (iron sparks, the heaviest hit).

**Roster by unit type (§5).** Spear (lunge; the pikeman only thrusts; the chain beam at the deciding blow), cavalry (charge through and back in 420 ms; on death the rider fades and the horse stays, which needs a horse-only sprite), ranged (no lunge; arrows at 75 ms a hex), siege (not a unit: a ram shown as the attacker's prop only when the record is an assault on a walled village or flag castle; needs one new prop), scout (200 ms a hex, small), leader (today's six leaders are the heroes; no death clip).

**Performance (§7), measured on unchanged main `506aae3fa`** in headless Chromium (rendering path not verified, one run, other workers on the same Mac): the existing staged battle with the demo's own art averages **38.5 fps at 1440 × 900** (median frame 24.9 ms, p95 66.7 ms, 28 long tasks) and 69.5 fps at 390 × 844 (36.9 and 70.4 fps with the handover pack forced on); the idle map runs at 98 and 112 fps. A real browser on a GPU may be faster, but no headroom is shown on desktop, so the first step is to bring the existing battle to 60 fps there before adding anything. Evidence: `wylls-grok-state/evidence/wyl16-roster/`.

**Cost (§8).** A — code only, no new art: 3–4 worker runs plus one performance run, 0 bytes. B — extra frames for the eight existing kinds and a horse-only row: sheets roughly double (the demo's set: 1.1 → about 2.2 MB at 160 px, 2.2 → about 4.4 MB at 320 px; the pack's set: 1.37 → about 2.7 MB and 3.97 → about 7.9 MB); a worker can render the demo's set with `docs/frontier/art/units/_src/units3d.py`, while the `mobs-v1` sheets came from the owner's handover pack, whose tool is not in this repository. C — new characters (six signature units, a ram, heroes): new models, about 0.7 MB for six, and siege or hero units would be rule questions. Recommended order: performance, then A, then B if the owner can supply frames, then C one nation at a time.

**Discrepancies (§10).** Seven, numbered D-wyl16-roster-1..7: no Cinzel or Inter anywhere in the code; no visual-style document; `fx/README.md` says no asset files while sheets are played; "white hit flash" in the UX design against the no-white-silhouette rule; two unit art sets and doctrine naming against what the units README and the design say; the frame budget against the measurement; "no crowds" against the staged battle's formations.
