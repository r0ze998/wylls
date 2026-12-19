# ⑬ 住民をローカルの世界の外部の住民として動かす（TEST のみ）

2026-11-22。`reports/playable-2-3-4-13.md` §2 の 2 番目。⑬ の頭脳（目標・上限・記憶）を、⑤B（#57）の外部の住民の道に載せた。
プログラムも relay もランチャーも変えていない。モデルも有料 API も使わない（規則だけ）。

## 動かし方

```sh
# 1 回だけ：TEST 鍵（0600、公開アドレスだけを表示）
node -e "import('./workstreams/03-composability/mcp/examples/external-resident/key.mjs').then(m => console.log(m.createKeyFile('/path/r13.json').address))"
# 世界：運営がそのアドレスを受け入れる
scripts/play-local.sh --demo --ai 1 --external <アドレス>
# 住民：自分のプロセス、自分の鍵
node workstreams/13-citizens/resident/local/client.mjs --launcher http://localhost:41920 --key /path/r13.json \
  --dir /絶対パス/r13 [--goal village-first|surplus-use|flag-aware] [--nation 0-5] [--mcp http://127.0.0.1:<port>/mcp]
```

判断の記録は `<dir>/decisions.jsonl`、記憶は `<dir>/state.json`（rename で書く）。`touch <dir>/HALT` で一時停止。

## 対応表

| ⑬ の部品 | ローカルでの意味 | ファイル |
|---|---|---|
| 参加（`live/candidates.mjs` UNSUPPORTED.join） | ⑤B の新しい住民の道：運営が公開アドレスを受け入れ、住民がページと同じ開始の道を押し、自分で Join に署名する | `client.mjs` → `agent.mjs` `discoverWorld` |
| 目標 `GOALS`（growth・use・planDepth・reserve・patienceBells） | growth：計画の建物（その村がいちばん少なく作る資源、ページの `BUILD_ITEMS` と `buildOffers` の数）。use：計画と蓄えを超えた在庫で兵を訓練、予備兵 100 以上で部隊を編成 | `brain.mjs` `assessReal`・`localCandidates` |
| 候補と「保留の理由」 | 6 つの命令それぞれ（広い版の世界では最初の村の申し込み `FileTicket` と、広い土地の命令 `WideClaim`・`WideTrain`/`WideMuster`/`WideDepart`・`Expedition`、自分の土地のマス `TerritoryClaim` も。`--goals` で科学を判定している世界では `ResearchPledge`・`ResearchApply` も：下の recs-res2-mcp2 の節）。読めない数は保留（0 とみなさない） | `brain.mjs` |
| 広い土地（external-wide-orders） | ランチャーの `wideLand`・公開の herald・自分の中継の読むだけの広い土地の読み取りから、取得の候補（3 州以内、空いた場所）、入植の費用、自分の広い村（ページの `parseWideInventory`）、ページの広い村の計画の一手、遠征の道を読む。貯める決まり（240 ターン以内に満たせるときだけ）、取得の決着待ち 12 ターン、遠征は 1 回 | `wide.mjs` |
| 自分の土地（ws13-territory、#209 の決まりのまま） | 広い版の世界で、自分の土地の記録・取れる範囲の州の記録・herald の州の写しを読む（③ の読み取り専用 MCP の `get_territory_status` と同じ読み手）。持っているマス、次の値段（鉱石 10 ＋ 持っているマス 1 つにつき 2%、切り捨て）、維持費、未払い、このターンに取ったかどうか。他人のマスが分かるのは自分に見える範囲だけ（ページの霧と同じ数）。村の場所のマスを先に取り（ページの命令 `TerritoryClaim`、1 ターン 1 つ）、自分のマスの上にだけ村を申し込む（`territory: true`）。隣に村がある場所・他人のマスの場所・試した場所は選ばない。そのあとの隣のマスは住民自身の進め方で取る：建物の計画・蓄え・訓練 100 人ぶんを超えた鉱石があるときだけ、6 ターンに 1 つ、24 マスまで、維持費が最初の村の食料の 1 割以内（loop-play15 LP15-5：運営の AI は土地を買いすぎて訓練できなくなった。世界の決まりは増やしていない） | `territory.mjs`、`brain.mjs` `territoryCandidates`、`wide.mjs` `claimOrder` |
| 決め方 | 料金のかからない規則（点数がいちばん高い保留なしの候補）。provider を差すときは ⑬ の `decideLive` の境界（`charges:false`、提示した候補だけ） | `brain.mjs` `decideLocal` |
| 上限 `DEFAULT_LIMITS` | 1 ターン 1 回（世界の規則、設定ではない）。失敗ごとに保留が倍（4・8・16・32、最大 36 ターン）。待つと見る間隔が倍（最大 4 ターン）。判断回数 500。1 日 144 回。Harvest は他にすることがないとき 6 ターンに 1 回 | `brain.mjs` `LOCAL_LIMITS`、`runner.mjs` |
| 記憶・再起動 | `intended` を保存 → 署名を保存（送る前）→ 送る → 署名で結果を追う。再起動で `intended` は「送っていない」。署名のある未決の行がある間は新しい命令を出さない | `journal.mjs`、`runner.mjs` |
| 観測 | 公開の herald の自分の記録だけ（`/h/season`、`/h/status`、`/h/me/<自分>`、村が無い間は自分の国の州の空き地、村ができたら自分の州だけ：`resolvedNext` を見て、世界の決着が前のターンに届くまで編成を保留する。プログラムの `resident_ok` と同じ。ページの「編成」ボタンも同じ理由で保留し、押しておくと整ったときに 1 回だけ送る。×60 では自分の州が整っている時間が短い：verify-pr143 の計測で人のページの州は約 15%、外部の住民の州は約 3%）。MCP は読み取りだけ（記録用に村の在庫を読む） | `observe.mjs` |

S1 の値から変えた上限（住民自身の設定。⑬ の S1 の値より緩いが、世界の規則（1 ターン 1 回）より緩くはならない）：`wakeEveryBells` 3→1、`actionsPerDay` 12→144、`idleBackoffMaxBells` 24→4。
S1 の値は S1 の 30/時のバケットに合わせたもので、1 ターン 1 回の世界では 30 ターンに 10 回しか動けないため。

マスの命令（`TerritoryClaim`）は ④ の計画の手にはならない（④ の記録が知らない命令のため）。`--plan` のとき、村の場所のマスを取れるターンは頭脳がその 1 手を出し、計画はそのまま待つ。隣のマスは計画が無いターンだけ。

`--wide` の世界の `--plan`（#406）：計画の `WideClaim` の手は、村がまだ確定していない（final でない）ときは、村の場所のマスを待つより**先に**、何も使わない Harvest を 1 回送る（「触る」。プログラムは、持ち主の次の行動のときに村を確定に切り替えるため）。前は、この Harvest が待ちの後ろにあり、計画が待ちの上限（36 ターン）まで待って作り直しを繰り返した。最近触ったばかりなら待つ（`plan.mjs` `checkWideStep`）。

## 数ターンの計画（④ が実行する、2026-11-22）

`--plan --runexec <runexec の絶対パス>` を付けると、村ができたあと、住民は自分の村の次の命令を **12 手の計画**にし（建物の列 → 収穫 → 訓練 → 建物 → 訓練 → … → 部隊の編成。`plan.mjs`）、④ の計画の記録（`workstreams/04-execution` の `runexec plan …`、SQLite、既定は `<dir>/plans.sqlite`）がそれを 1 ターン 1 手ずつ実行する（`executor.mjs`）。6 つの命令と、広い版の世界では広い土地の命令（`WideClaim`・`WideTrain`/`WideMuster`/`WideDepart`・`Expedition`。#178）。マスの `TerritoryClaim` は計画の手にならない（下の注）。隊商は入れない（Q4、記録の側でも `NotLocalOrder` で断る）。

```sh
(cd workstreams/04-execution && cargo build --release --locked --bin runexec)
(cd workstreams/03-composability/mcp && npm ci)   # client.mjs は --mcp が無くても mcp-client.mjs を読み込む
(cd permutation-gateway && npm ci --ignore-scripts)
node workstreams/13-citizens/resident/local/client.mjs --launcher http://localhost:41550 --key /path/r13.json --dir /絶対パス/r13 \
  --plan --runexec "$PWD/workstreams/04-execution/target/release/runexec" [--plan-db /絶対パス/plans.sqlite] [--plan-steps 12]
```

| 規則 | どこで |
|---|---|
| 計画の手ごとの意図を、署名の**前**に ④ に書く（`plan intend`）。署名は送る**前**に ④ に書く（`plan signed`）。④ が断ったら送らない | `runner.mjs`（④ → ⑬ の日誌の順） |
| 着地・失敗は、記録した署名をチェーンで読んで決める。署名が残ったまま止まったら、再起動で署名を読む。二度と送らない | `executor.mjs` `reconcile`、④ `settle` |
| 1 ターン 1 手（Join は数えない）を ④ の記録でも守る（計画をまたいで） | ④ `intend` の `TurnUsed` |
| 2 つ目のプロセスは動けない：lease と epoch。新しいプロセスは前の lease（20 秒）が切れるまで待つ。古いプロセスの署名は `Fenced` で断られ、送られない。署名のない意図は `not-sent` に戻る | ④ `claim` |
| チェーンが断った（failed・refused）、署名の行方が有効期間内に分からない（expired-unknown）、世界が変わった（建物の数が計画と違う、ページが出さない、待っても足りない、48 ターン待った）→ 計画を止め、今の村から作り直す（`replaces`）。ただし最初の手が同じ確かめですぐ止まる計画は作らない（作って止めてを繰り返すと計画の上限 24 個を使い切るため）。そのターンは住民の頭脳が決め、次の回にまた計画を試す | ④ `settle` / `stop`、`plan.mjs` `checkStep`、`executor.mjs` `next` |
| 自分のプロセスの、署名のない意図が残った（署名の記録とその後の `not-sent` の記録の両方が失敗した）→ 何も送っていないので `not-sent` に戻して続ける（前は再起動まで止まっていた） | `executor.mjs` `next` |
| 送る前の確かめは、ページが人に対して行うものと同じ（`buildOffers`・`trainCost`・部隊の規則・`resident_ok`） | `plan.mjs` |
| S1 の世界（Season の layoutVersion 2・programVersion 4 以上）では、ページと同じく S1 の規則を有効にし（`setS1`）、鉱山を村の**地形の鉱石**より上の分で数える（プログラムの `copy_number` と同じ）。地形の鉱石は自分の Holding の `TERRAIN_ORE` で読む。読めないときは、自分の PlaceHome から数えた着地済みの鉱山の数から決める。どちらも無いと段の基準（15/時）で数え、少なく見えることがあると記録に書く（前は常に段の基準で数え、4 つめの鉱山を 2 つめの値段で見積もって 8 回 `Insufficient` で断られた。LP9-4） | `observe.mjs`、`brain.mjs` `villageOre` |
| 自分の村で着地した建物を記憶に数える（`state.json` の `village`。日誌の行は 96 で消えるため）。herald の記録がまだ自分の着地した建物を見せていない（記録の数 < 着地した数 + 1）間は、計画を作り直さず、その建物を送らず、新しい計画も作らずに待つ。記録の数が計画より多い（別の建物がある）ときは作り直す | `brain.mjs` `recordBehind`、`plan.mjs` `checkStep`、`executor.mjs` `next` |
| チェーンが資源不足（`Custom(21)` = `Insufficient`）で断った建物は、断られたときの在庫を覚え、その建物にかかる資源（Build の基本の値段で 0 でないもの）がどれも増えるまで送り直さない。新しい計画の最初の手にもしない。その建物が着地すると消える。失敗の保留（倍になる保留）はそのまま | `brain.mjs` `refusalHold`、`plan.mjs` |

計画の待ち方は住民自身の設定（`PLAN_LIMITS`：手数 12、1 手の待ち 48 ターン、1 つの世界で計画 24 個まで、訓練 100、部隊 100）。

## 世界の目標・旗の砦を目標にする・約束の記録（civbench-impl、2026-11-29、どれも既定は off）

r0ze の答え（Q-CB-1〜8、inbox 2026-11-29-1216）のとおり。ローカルの試験の世界だけ。公開の devnet の MCP は変えていない。

- `--goals`：世界の目標（ランチャーの旗の砦の判定）を、**この住民のページと同じ霧**で毎ターンの観測に入れる（`obs.worldGoals`。作るのは `permutation-gateway/src/frontier/local-play-goals-digest.mjs`：運営の AI と同じ `flagSight` を `fogKeeps` の上に通す。村ができる前は公開の掲示だけ）。ログには 1 ターンに 1 行の `goals`。警告は 4 種類だけで、コードが出す（自国の旗の砦が包囲されている・自国の砦が包囲されている・相手の国があと 1 つ・保持の時間がもうすぐ満ちる）。
- `--goals-url <ランチャー>/goals-world/<世界のプロキシのポート>/goals/state`：判定の場所。ランチャーは判定を**世界のプロキシのポートの下にだけ**出し、外部の住民のプロキシの下には出さない。付けないときは住民のプロキシのポートで探す（外部の住民では 404）。判定が答えないときは、始めに記録へ `warn`（`what: "goals-url"`）を 1 行、stderr へ `ws13 local resident: WARNING --goals: …` を 1 行出し、足すべき URL を言う（#454、`client.mjs` `goalsUrlProblem`。そのまま動き続ける）。
- `--goal flag-aware`（`--goals` と一緒のときだけ）：3 つ目の目標（Q-CB-3 b）。`village-first` と同じ経済に、警告への重みを足す：包囲されたら部隊の編成、次に訓練。相手があと 1 つなら余った在庫で訓練。`village-first`・`surplus-use` は変わらない。⑬ は砦へ進軍できないので、旗の砦を自分で取りには行かない。
- `--commit-log`：モデルの住民（差し込んだ provider）の約束を記録して確かめる（Q-CB-4、`commit.mjs`）。開いた約束は 3 つまで、期限は 10 ターン以内。毎ターン「開いた約束」を provider に見せる。着地した命令が合えば kept、期限を過ぎたら missed、理由付きの drop。ページと年代記には出さない。2026-12-06、r0ze：守られなかった約束は X に出してよい。下書きはほかの下書きと同じく人が見てから出す。特別な確認の印は付けない。投稿の文にはモデル名を最初から書く。ゲームの中では自分を AI と呼ばない。`--provider rule-commit` は試験用の代わり（モデルなし、課金なし）。

## すべての勝ち方・払えない計画をしない・本物のモデル（item ㉒、2026-11-30、どれも既定は off）

r0ze 09:27（inbox 2026-11-30-0927-r0ze-items-21-22.md）。CivBench（arXiv 2609.02459 §7.2）の 2 つの改善案（大事な情報を自分から見せる・約束をはっきり追う）と、civ6-mcp の `end_turn`（毎ターン、すべての勝利条件の状態を押し込む）に合わせた。

- `--goals`：旗の砦だけでなく、**すべての勝ち方**を毎ターンの観測に入れる（`obs.winPaths`。作るのは `permutation-gateway/src/frontier/local-play-win-paths.mjs`）。順番は決まっていて、領土（旗の砦、#341 の要約そのまま）・科学（判定が研究を答えるとき＝PR #375。それまでは「この世界では研究が始まっていない」）・経済（ローカルの世界ではまだ判定しない、と言う。財布なしのデモでだけ判定される）・探検（ランチャーの試験用 `--unexplored-marker`（play-local.sh `--unexplored-marker`、#478）を付けた世界でだけ live：印の場所・守っている国・守ったターンが入り、ほかの国が守っている／もうすぐ立つ／先に立てた、の警告がつく。見て警告するだけで、新しい命令はない（Q-RECS-1 (3)）。付けない世界では「ローカルの世界ではまだ判定しない」と言う）・外交（世界の会議。ローカルの世界ではまだ判定しない、と言う。財布なしのデモでだけ判定される、#392）。勝ち方は `WIN_PATHS` に 1 行足すと全部の住民に届く。警告にはどの勝ち方のものかが付く。ログには 1 ターンに 1 行の `paths`。`obs.worldGoals`（領土の要約）と `flag-aware` の重みは前のまま。科学の自国の数（`?nation=`）は、研究を答える判定にだけ聞く（2026-12-02 訂正：以前の理由「main の判定は問い合わせ付きの URL に 404 を返すため」は #375 から古い。いまの判定は `?nation=<0〜5>` に 200 を返し、ほかの問い合わせは 400 `BadQuery` で断る。聞く相手を選ぶ動きは前のまま）。③ の読み取り専用 MCP（`WYLLS_MCP_WORLD_GOALS=1`）の `get_village_status` と `get_world_goals` にも同じ `winPaths` が入る。
- 払えない計画をしない（④ の計画、`plan.mjs` `makePlan`）：計画の手を順に在庫で払ってみて（待つターンの生産を足す）、前の手から 10 ターン以内に払えない手は**計画に入れない**。入れなかった手は足りない資源と一緒に `plan made` の行の `left` に書く。同じ建物のあとの数も入れない。編成は計画の訓練が残す予備兵で数える。払える手が無ければ計画を作らず（`not-made`、足りない資源つき）、頭脳が決める。広い土地の手は前のまま（貯める決まりがあるため）だった。finish-428 から、`WideClaim` も同じ 10 ターンの窓で見る（下の「広い土地の取得は計画の窓の中だけ」）。`affordWithinBells: null` は ㉒ の前の計画（比べるためだけ）。
- 保留の候補に足りない資源を付ける（`brain.mjs` `missingOf`）：建物と訓練の候補に `short`（例 `{Ore: 340}`。#406 から、足りない量は切り上げた整数）と `coverTurns`（生産で埋まるターン数、作っていない資源なら null）。モデルにはこれが「MISSING Ore 340 — production covers it in 25 turn(s)」と見える。
- 約束（`--commit-log`）：期限までに払えない命令の約束は断る（`commit.mjs` `affordCheck`、理由に足りない資源）。試験用の `rule-commit` も払えない建物を約束しない（#341 の外れ 9 個は全部これだった）。
- `--provider dry-model`：モデルへの問いの道（`model.mjs`）を、モデル無しで通す（答えは規則の選択、問いの大きさだけ数える。ネットワーク無し、料金無し）。`--provider mock`：同じ道を、台本の答えで通す（ネットワーク無し、料金無し。約束を1つ出して守らないので、乾いた実行で引用の行が残る）。`--provider claude --allow-paid-model [--model claude-opus-5-5] [--effort low] [--max-calls 150]`：本物のモデル（Anthropic の SDK、**有料**。r0ze の OK の後だけ。`--allow-paid-model` が無いと起動しない）。`--provider openai-compat --base-url <http://127.0.0.1:port/v1 か https://host/v1> --model <id>`：同じシステム文、同じ観測、同じ JSON、同じ `--max-calls`。ループバックは無料。それ以外のホストは **有料**で `--allow-paid-model` が要る。鍵は環境変数 `OPENAI_API_KEY` か `WYLLS_MODEL_API_KEY`（引数には書かない）。温度は 0。答えは ⑬ の境界（`decideLive`）を通る：出した候補で保留でないものか `wait`。料金のかかる provider は `--allow-paid-model` が無いと断られる。呼び出しごとに `model` の行（API の使ったトークン数）。ゲームの中の理由では、自分を AI やモデルと呼ばない。名前を出して書くのは、あとから人が見る下書きだけ（`scripts/demo/engine/README.md`）。

## できないこと

- 隊商・掲示板の返答と送り・環の砦への行軍・投票：住民は送らない（送るのは 6 つの命令、次の行の広い土地の命令、自分の土地のマス `TerritoryClaim`、`--goals` で科学を判定している世界での `ResearchPledge`・`ResearchApply` だけ。`brain.mjs` `ORDER_KINDS`）。隊商は Q4 (a)（r0ze 12-07）：`--coexist` の世界で `--plan` のときだけ、計画の手として自分の村から自分の貯蔵庫へ送り（`SendCaravan`）、着いたら自分で届ける（`SettleCaravan`）。`caravan.mjs`、試験 `test/local-caravan.test.mjs`。村の州に自分の貯蔵庫がなく、村の蔵のどれかが上限の 90% 以上なら、まず自分の貯蔵庫を建てる（`BuildVault`、木材 200・石材 200・金 50。Q-I4C-1 (a)。マスは村にいちばん近い空きマス、Q-VPR568-2 (a)、r0ze 12-07）。
- 広い土地（`--wide`）：（external-wide 以降）住民は入れる。最初の村はページと同じく外側から選び、中心地より外は一か所の申し込み（`FileTicket`）で頼んで、ターンの終わりの決着を待つ（最大 72 ターン。`brain.mjs` `TICKET_WAIT_BELLS`）。（external-wide-orders 以降）広い土地の命令もページと同じに使う：辺境の村 → 入植の費用を貯める → 広い土地の取得 → 広い村 → 訓練・編成 → となりの州の砦への進軍、また接する広い土地への遠征（通れる道があるときだけ）。どれも 1 ターン 1 行動で、中継とプログラムがページと同じに判定する。中継はもう `--no-wide-orders` を付けられない（ランチャーが付けない。中継の選択肢としては残る）。`--plan` では ④ の計画の手にもなる（`workstreams/04-execution` `WIDE_ORDERS`）。

## 建物を先に・科学を差し出す・計画の手が約束（recs-res2-mcp2、2026-12-02、Q-RES2-1・2・4・5 のおすすめ案）

r0ze 12:04（inbox 2026-12-02-1204-r0ze-omakase.md）。根拠は `reports/research-res2.md`（Unciv・Freeciv・FreeCol・UAlbertaBot・CivBench の実装）と `reports/item13-residents-local.md`（実際の世界 3 回）。

- **建物を先に（Q-RES2-1 a＋b、`plan.mjs` `buildFirst`）**：計画に入れなかった建物が足りない資源（例：食料）を使う訓練は、村の守り（予備兵＋自分の州に立っている自分の部隊。`guardOf`）がすでに部隊 1 つ分（100）あるあいだ、計画に入れない。入れなかった訓練は `left` に理由付きで書く（「stands aside for my builds …」）。足りないのが食料なら、食料の建物（食料を使わない）を計画の最初の建物にする。払える建物ばかりの村の計画は前と同じ。`PLAN_LIMITS.buildFirst: false` は測るときだけの前の動き。
  - 測った結果（同じ出発の村を 240 ターン、住民自身の計画と頭脳で動かす。`evidence/recs-res2-mcp2/sim/starve2.mjs`）：建物 9 → 18、最後の建物 99 ターン目 → 220 ターン目、終わりの木 1,484 → 237・石 1,281 → 238、計画の停止 0 → 0。（verify-pr428 で直したあとの数字。出発の村を変えた 20 回・480 ターンの平均は、建物 9.1 → 24.7、最後の建物 110 → 461 ターン目、計画の手が待ったターン 344 → 147。`evidence/verify-pr428/sim/games.mjs`）
  - （verify-pr428）足りない資源は、計画を作り直すたびに読み直さず、持ち越す。読み直していたときは、訓練を外すと建物の足りないものが木だけになり、食料が一覧から消えて訓練が戻り、食料が足りない建物の横で訓練が食料を使う計画が残っていた（でたらめな村 10,000 のうち 482）。
  - 自分の州に立っている自分の部隊は、観測に `hosts` として入る（`observe.mjs`、ページと同じ `hostsIn`。読めないときは予備兵だけで数える）。
- **科学を差し出す（Q-RES2-2 a、`brain.mjs` `researchCandidate`）**：`--goals` を付け、世界が科学を判定しているとき（`obs.winPaths` の science が live）、村の余った科学（計画を超えた分、10 以上）を、自分の国がいちばん近い開いた技術（`own.nearest`、運営の住民と同じ選び方）へ差し出す。命令はページと同じ `ResearchPledge`（同じ中継）。1 ターン 1 手。払える計画の建物が先、余った在庫での訓練・編成・収穫より前（点数 `RESEARCH_SCORE` 0.3。この順番は既定の目標 `village-first` と、警告が出ていないときの `flag-aware` のもの（`flag-aware` で警告が出ているターンは、編成・訓練に 1.05〜1.3 が足され（`winaware.mjs` `WIN_WEIGHTS`）、差し出しより先になる：上の `--goal flag-aware`）。`--goal surplus-use`（use 1.0・growth 0.35）では、編成 0.40 と余った在庫での訓練（100 人で 0.30、同点は先に並ぶ訓練。200 人以上は 0.60 以上）が差し出しより先になり、計画の「次」でない建物（0.31 以下）は `ResearchApply` より後になる）。`--plan` のときは、計画の手が待つだけのターン（在庫・建設の列・州の決着）にだけ出す。計画の手の代わりには出さない。科学が無い世界、`--goals` なしでは何も変わらない。科学には蓄えを残さない（finish-428、Q-V428-3 a：ほかに科学を使うものが無く、目標の蓄え 60 / 40 が国へ届かなかった。いまは在庫から計画の建物の分だけ引いた残り）。
- **計画の手が約束（Q-RES2-4 a、`runner.mjs`）**：`--plan` のとき、計画の手そのものが約束（測るのは `scripts/ai-metrics` の RAG@N）。`--commit-log` は世界ごとに 1 回そう書き（`commit` / `plan-steps`）、provider が出した別の約束は取らない（`refused` と理由）。`--plan` なしの動きは前と同じ。
- **国の技術を村に入れる（finish-428、Q-RECS-5、`brain.mjs` `researchApplyCandidate`）**：自分の国が知っている技術（science の道の `own.knownMask`、`permutation-gateway` `local-play-win-paths.mjs`）のうち、村の研究の印（Holding RSV_1258、`observe.mjs` `holding.researchMask`。ほかの国の印の村＝奪われた村は 0 として数える）に無いものがあれば、ページと同じ `ResearchApply`（同じ中継、欄なし）を出す。運営の住民と同じく、差し出しより先（点数 `RESEARCH_APPLY_SCORE` 0.32）。**余った在庫での訓練・編成より、いつも先**（オーナー Q-docs-diplo-A (b)、2026-12-04：入れるのに何も払わないので、同じ手の訓練・編成のいちばん高い点数 + 0.01 まで上げる。`brain.mjs` `researchApplyScore`。根拠：Unciv は無料の技術・政策を `while` で先に取り、Freeciv は研究を毎ターン別の手順でする。reports/research-tiebreak.md）。`surplus-use` では編成 0.40・訓練 最大 0.95 より上になり、訓練が計画の建物より上のときは建物よりも先になる。差し出し（`ResearchPledge`、科学を使う）は動かさない（(c) は選ばれていない）。払える計画の建物よりは後（`village-first`・`flag-aware` のとき）。`flag-aware` で警告が出ているターンは、編成・訓練に 1.05〜1.3 が足され、そちらが先。通ったあと（または答えが分からないとき）は、同じ技術について 6 ターン待つ（herald が遅れるため）。新しい技術が増えたらすぐ。印が読めないときは出さずに理由を書く。`--plan` では差し出しと同じく、計画の手が待つだけのターンに出す。村に触れたこと（収穫の代わり）には数えない。
- **攻められているときは建物を先にしない（finish-428、Q-RECS-2、`plan.mjs` `threatOf`）**：その住民に見えている世界の目標の警告に、自分の国の旗の砦が争われている（`own-flag-contested`）か、自分の国の砦が包囲されている（`own-keep-sieged`）があるターンに作る計画では、上の (a)（訓練を建物のために外す）を使わない。(b)（食料の建物を先に）はそのまま。ほかの国が勝ちに近い（`rival-near-need`）は自分の砦の警告ではないので (a) は外さない。`--goals` なしでは警告が無いので、いつも平時として計画する。
- **平時の軍の上限（finish-428、Q-RECS-4 b、`PLAN_LIMITS.peaceGuardTroops` 200）**：村の守り（予備兵＋自分の州に立っている自分の部隊）がすでに 200（部隊 2 つ分）あり、兵が要る警告（上の 2 つと `rival-near-need`）が見えていないあいだ、計画に村の訓練を入れない（`left` に「peace cap …」）。広い土地の遠征のための訓練（`wideSteps`）は守りではないので数えない。計画が無いターンの頭脳（`brain.mjs`）の訓練は変えていない（おすすめ案の文が「計画の訓練」のため）。`peaceGuardTroops: null` は測るときだけの前の動き。机上の再現（出発の村を変えた 20 回・480 ターン、`evidence/finish-428/sim/games.mjs`）：訓練 49.9 → 15.6、部隊 45.6 → 15.5、建物 24.7 → 26.1、最後の建物 461 → 455 ターン目、計画の停止 0 → 0、払えない命令 0 → 0（前＝上限なし、後＝上限 200）。
- **広い土地の取得は計画の窓の中だけ（finish-428、Q-L428-1 a、`PLAN_LIMITS.claimInWindow`）**：入植の費用が在庫にあるか、生産で 10 ターン（`affordWithinBells`、建物と同じ窓）以内に貯まるときだけ、`WideClaim` を計画の手にする。それより先なら計画を作らず（`left` に「saving for the settler cost … no plan, my brain saves meanwhile」）、頭脳が貯める（費用を使ってしまう建物と訓練は頭脳が止める。`wide.mjs` `saveHold`）。前は 240 ターン先まで計画に入れ、48 ターンの我慢を過ぎて止まり、同じ計画をまた作っていた（live-428：92 ターンで収穫 1・訓練 1）。`claimInWindow: false` は測るときだけの前の動き。
- **広い村の訓練は蔵を確かめてから（Q-RES2-5 a）**：ページ・運営の住民・この住民が共に使う計画（`permutation-server/web/frontier/flocalplay-wide-plan.mjs`）が、広い村の蔵で訓練の費用を払えないとき、命令を出さずに `wait: 'stores'`（足りない資源付き）で待つ。この住民の計画の手はそのあいだ待つ。

## devnet で運営が払う住民（item13-devnet-residents、2026-12-07）

r0ze 18:55（item 13 の devnet 外部住民、item 25 と同じ形の1日の上限の中で運営が払う）。同じ頭脳とランナー（`localStep`）を、devnet の世界 3 で動かす入口が `../devnet/client.mjs`、書く道が `../devnet/transport.mjs`。住民のウォレットは SOL を持たない。参加・最初の村・村の命令だけを、item 25 の運営払いの道（#554 / #562 / #561）で送り、それ以外（行軍など）は署名する前に断る。運営の上限に加えて自分の1日の上限を持つ。手順と上限：`docs/frontier/devnet/RESIDENT-DEVNET-RUNBOOK.md`。
