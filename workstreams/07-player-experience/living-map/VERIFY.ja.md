# 検証の手引き（生きた文明の地図）

検証する人（Codex）向け。実装者（Claude Code）が確かめたことは「実装済み・検証待ち」であって、「検証済み」ではない。
ここに書いた手順を流し直し、同じ結果になるかを見る。鍵は作らない・署名しない（どの手順も、鍵を拒む番人の下で動く）。
作業ツリーの根（`design/living-map` の先頭）から。

## 1. 機械で確かめられること

| # | 何を | コマンド | 期待する結果（2026-11-19、細部の作業のあと） |
|---|---|---|---|
| 1 | CI と同じ組 | `scripts/ci/node-keyfree.sh permutation-gateway 'test/web-*.test.mjs'` | 786 件合格、失敗 0（細部の作業の前は 754 件） |
| 2 | 生きた層の試験 | `node --test permutation-gateway/test/web-frontier-living-*.test.mjs` | 11 本・97 件合格（細部の作業の前は 7 本・61 件）。うち `web-frontier-living-figure-place.test.mjs`（4 件）は `people/onboard.mjs` を読むので、CI の組には入らない（4 番の組に入る） |
| 3 | 鍵の台帳 | `node scripts/ci/scan-node-key-tests.mjs --check` | 終了コード 0。「19 reviewed and runnable」。stale の行が無い |
| 4 | 除外された試験（1 本ずつ、番人つき） | `node permutation-gateway/screens/livingmap/run-conservative.mjs --known workstreams/07-player-experience/living-map/data/base-conservative.json` | 173 本：164 合格、9 失敗（9 本とも基準で落ちる、鍵を使う試験。「0 not in --known」）。終了コード 0。細部の作業の前は 172 本（1 本は今回足した `web-frontier-living-figure-place.test.mjs`） |
| 5 | 見本の台本 | `cd permutation-gateway/screens && node --import ./codex/no-key-node.mjs --test livingmap/director.check.mjs` | 2 件合格（開幕の順番／開幕のあとの周期） |
| 6 | 入れなければ何も変わらない | `?living=1` なしでページを開き、ネットワークの記録を見る | `/frontier/living/` への要求が 0 |

点検済みリスト（`scripts/ci/node-key-reviewed.txt`）は、この作業で 12 行を付け直した（「seventh」：`people/units.mjs` の、待ちの区画の描き方。「eighth」：細部の継ぎ目。7 行。`map/` の 7 ファイルと `people/onboard.mjs` に、既定では働かない描き方の継ぎ目を足した。「ninth」：点検のあとの直し。同じ 7 行。`map/sprites.mjs` の `landOwnsLow`・`landCalm`・`paints`・`kept`、`people/onboard.mjs` の持ち込みの場所と `setCharacterEdge`、`people/leader-motion.mjs` の `paintLeaderMotion` の引数 `edge`、`map/marcher.mjs` の `setMarcherEdge`、`map/village.mjs` の道具が持ち出す `detail`、`map/structures.mjs` の `detail.structure` の呼び出し、`map/relief.mjs` の `grain`。行ごとに、その試験が読む分だけを書いてある）。各行の先頭の「living-map delta review」に、読む範囲で何が変わったかを書いてある。差分そのものを読んで、鍵・署名・ウォレット・保存・通信の経路が増えていないことを確かめてほしい。

## 2. 画面で確かめること

見本の世界を起動する（`permutation-gateway/screens` で）：
```
node --import ./codex/no-key-node.mjs livingmap/serve.mjs --port 41766 --stage holding --live --turn 30 --script --s1 --query living=1
```
ブラウザで `http://127.0.0.1:41766/`（入口）を開き、「見本の世界を開く」。立ち上げごとの新しい番地（`lm-….localhost`）で開く。ページは画面に出した状態で開く。1 ターン 30 秒。
見本の世界の時計は、世界を最初に開いたときに動き出す。開幕をもう一度見るには、サーバーを立ち上げ直して入口から開く。
開発者ツールのコンソールで、下の式を使う。

| # | 何を | やり方 | 期待する結果 |
|---|---|---|---|
| 7 | 描かれたものすべてに、根拠の記録がある。見えていない土地に他人の姿が無い。他国の出発に余計な欄が無い | `const { check } = await import('/__lm/check.mjs'); await check()` を、近景（ズーム 1.7）・中距離（0.42）・世界図（0.27）で | 3 つとも `ok: true`、`orphan`・`noEvidence`・`sealExtra`・`hiddenLand` が空 |
| 8 | ターンの変わり目に、作った分が出る | 開いて 2 回目以降のターンの変わり目のあと `__wyllsLiving.moments().filter(m => m.kind === 'ledger')` | `played: 4`（最初のターンは `played: 0, why: 'not watched whole'`）。数は、村の記録から規則と同じ計算（`living/workshop.mjs settleS1`）で出した蓄えの、1 秒ごとの差（食料・木材・石材・鉱石）。上の資源バーの増え方とふつうは合うが、S1 では鉱石が尽きたあとなどにバーの見積もりのほうがずれる（`AUDIT.ja.md` 3b の 1）。画面では、見出し「ターン N」（終わったターン）の下に 4 枚 |
| 9 | 建物の完成 | 6 分ごろ（ターン 55）のあと `…filter(m => m.kind === 'built')` | `by: 'living'`（列に次があるとき）か `'page'`、`raised: 'building'` か `'yard'` |
| 10 | 自分の進軍の出発 | 1 分 16 秒ごろ（ターン 45）のあと `…filter(m => m.kind === 'sealed')` | `by: 'living', played: true, unit: 0, troops: 600`。画面に封蝋と隊列。演出のあと、行軍のあいだずっと `__wyllsLiving.drawn()` の `tag` に「槍兵 600」（ページ元来の「ターン 47 に到着 · あなたにだけ見えます」に重ならない） |
| 11 | 隊商の到着 | `…filter(m => m.kind === 'arrival')` | `played: true` |
| 12 | 工房の 3 つの状態 | `--s1`（全速）／`--s1 dry`（不足）／`--s1 cold`（停止）で起動し直し、`__wyllsLiving.cast().find(a => a.kind === 'workshop')` | `state` が `full`／`short`（`bps: 7500`、`lacking: ['Ore']`）／`cold`（`bps: 0`）。絵は、火と高い煙／黄色の印と細い煙／赤い印で火も煙も無い |
| 13 | 隠す情報 | 他国の軍・他国の町のまわりを見る | 他国の駒から線・矢印が出ていない。他国の町に、控えの駒・煙・札が出ていない。`__wyllsLiving.cast().filter(a => a.kind === 'seal')` の各要素に、道・向き・行き先の欄が無い |
| 14 | 音 | 地図を 1 回押してから `__wyllsLiving.sound()` | `context: 'running'`、工房が見えていれば `played.clink` が増える |
| 15 | 英語 | `http://p2.localhost:41766/start?lang=en` | 札がすべて英語（例：「Quarry · done on turn 64」「Possible attack · Cinder 200」） |
| 16 | 門前の危険 | ターン 47 ごろから、門の前にシンダーの軍 200 が立つ | 駒の足もとに、その国の色（シンダーの色）の歯つきの輪。駒の右に赤い三角と「来襲の恐れ · シンダー 200」。隣の町（イスフォード）の名札や家に掛からない |
| 17 | 控えの札 | いつもの距離（ズーム 1.15）と、寄ったとき（2.2） | 1 枚だけ。寄ると「控え 槍兵 N・斥候 100」。いつもの距離は「控え N」か、空きが無ければ出ない。「斥候 100」だけが出ることは無い |
| 18 | 引いたとき | 中距離（0.42）と世界図（0.27）で `__wyllsLiving.drawn().map(d => d.part)` | `far:hosts` が無い（州ごとの軍の数は出さない） |
| 19 | 立ち上げ直し | 進軍が出たあとサーバーを止めて起動し直し、入口の 2 つ目のリンク（同じ番地のまま開く）で開く | 前の立ち上げの進軍（「ターン N に到着」が今のターンより大きくずれた札）が出ない。`localStorage.getItem('lm-run')` が新しい立ち上げの名前 |

細部（`DETAIL.ja.md`）。見本台はページのコンソールで `const L = await import('/__lm/lab.mjs'); await L.ready()`。

| # | 何を | やり方 | 期待する結果 |
|---|---|---|---|
| 20 | 入れなければ出ない | `?living=1` なしで開く | `__wyllsMap.art.landDetail`・`landOver`・`landOwnsLow`・`landCalm` が `undefined`。`/frontier/living/` への要求が 0 |
| 21 | 細部の切り替え | 番地の末尾に `&detail=0`／`&detail=soft`／なし | `detail=0`：今までの絵（屋根は 1 面、地面の小物はぼけた点、像は 2026-10-10 の場所の順）。`soft`：小物はあるが、寄るとぼける（写真 `28`）。なし：寄っても小物がくっきり |
| 22 | 寄ったときの重ね描き | `L.timeOver()` のあと地図を動かし、`L.timeOver.log` | 1 行が `[ミリ秒, 置いた数, 1 世界 px あたりの画素, 絵の幅, 移動中か]`。止まっているときは毎回。この Mac では、約 750〜1,230 個で 0.3〜0.6 ms（その細かさの絵の表を初めて作る 1 回だけ 6〜7 ms） |
| 22b | 焼き込み | `L.timeBake()` のあと数秒待ち、`L.timeBake.log` | 1 行が `[ミリ秒, 置いた数, 1 世界 px あたりの画素, マスの数, 州の絵か]`。この Mac では、州の絵（最後の値が `true` の行）1 枚につき 4.5〜9.5 ms・中央値 6.1 ms（小物 195〜795 個）。最後の値が `false` の行（毎コマの画面）は 0 ms（何も描かない） |
| 23 | 地図の画素 | `await L.crop(2.2, 185, 110, {oy: 230})`（草地）、`(2.2, 0, 0, {oy: 230})`（町）、`(2.2, -250, 30, {oy: 230})`（丘と山）、`(2.2, -85, 140, …)`（森と隣町）、`(2.2, -135, 20, …)`（畑と鉱山）、`(2.2, 250, -140, …)`（平原）、`(2.2, 325, 125, …)`（湖）。`L.uncrop()` で戻す | 写真 `shots/detail/21`・`20`・`22`・`23`・`24`・`36`・`37` と同じ絵（軍や荷車は時刻で違う）。`&detail=0&figure=1` で同じ式なら、写真 `31`・`30`・`32`・`33`・`34`・`38` |
| 24 | 小物は記録を表さない | `L.lab('things', {u: 9})` と盤 | 草むら・枯れ草・シダ・花 5 種（白・黄・桃・青・橙）・石・砂色の石・茂み・枯れた低木・土の見えた所・倒木（切り口なし）・キノコ・睡蓮の葉だけ（写真 `44`・`44a`・`44b`）。村・畑・道・川・野営地のマスに小物が無い。空き地の石の輪のまわり、地図の紙の縁、岸、別の土地との境にも無い。同じ土地が続く所では、草の広がりがマスの境で切れない（写真 `21`・`36`）。束（三角）は畑の細部ではなく、蔵の印（前から同じ場所・同じ数）。水面の白い筋は水の絵のもの（`&detail=0` でも同じ場所にある） |
| 24b | 品物と道具が無い | `L.lab('tiers', {u: 340})`、`L.lab('structures', {u: 340})` | 庭に足されているのは腰掛け・つなぎ柵・低木・切り株だけ。屋台の台は空。見張り台の石の土台に戸や窓が無い。見張り台・柵・砦に足されているのは、脚の光・床板・屋根の段・杭の木目・門の板と鋲・石垣の継ぎ目だけ（写真 `47`・`47a`・`47b`・`48`）。丸太の山・石材・荷車の鉱石・干し草・倉の木箱は、前からある地図の絵（`detail: false` でも出る） |
| 25 | 山と木 | `L.lab('relief', {u: 200})` と `L.lab('relief', {u: 200, detail: false})` | 写真 `45`（`45a`・`45b`・`45c`）と `46`（`46b`・`46c`）。山と広葉樹の細部に線が無い。細部ありの山には、山の描き手の細い線（`46` に見える斜めの線）も無い |
| 26 | 像の大きさと台 | `L.lab('figure')`。盤では、開いて 1 分以内に町の右前 | 写真 `40`〜`43`（左から 2026-10-10 の大きさ・0.72 倍・0.55 倍）。盤では像が、兵の駒と同じ暗い丸い台（金の縁）に立ち、暗い縁取りがあり、畑の束は像の頭より上にあって重ならない（写真 `29`・`11`）。「軍勢は…」の札は像の足もとから右へ伸び、像に掛からない |
| 27 | 像の大きさの比較 | 番地の末尾に `&figure=1`／`&figure=0.72` | 像だけが大きくなる。`figure=1` でも台と場所は生きた地図のもの（`detail=0` を足すと 2026-10-10 のまま） |

## 3. 実装者が確かめられていないこと

- 自動の画面試験が無い（Chromium を起動する了承を待っている）。上の 7〜15 は手で確かめた。
- 自分で命令したときの手応え（鍵が要る）。
- 実際の配信元（herald）での動き。見本のサーバーは、配信のうち 3 つ（`/h/control/latest.bin`・`/h/standings/latest.json`・`/h/conquest/0.json`）を返さない。
- main（2026-11-19 朝の時点で `efad187b6`。基準から 140 commit）を取り込んだあとの状態。取り込みはまだ。作業ツリーに触れない試し（`git merge-tree`）では、衝突するのは点検済みリストの 1 ファイルだけ。
- 音を耳で聞くこと。
