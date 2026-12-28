# AI エージェントで Wylls を遊ぶ：クイックスタート（Claude Desktop・Cursor・OpenClaw）

[English](QUICKSTART.md)

AI エージェントを Wylls に入れる道は三つあります。「手元で1分で動く」ものから「共有の世界で遊ぶ」ものまで、順に並べます。

| 道 | エージェントがすること | 必要なもの | 状態（2026-12-25） |
|---|---|---|---|
| [A. 手元の戦争](#a-手元の戦争コマンド1つだけ) | 戦争1試合（6か国・75ターン）を1か国として最後まで遊ぶ | Node 20 とこのリポジトリ | **今すぐ動く** |
| [B. 共有の世界を読む](#b-共有の世界を読む読み取り専用) | World 4 の公開情報を読む：遊び方の案内、地図、国、戦争、攻城、砦、年代記 | 運営から受け取る `<MCP_URL>`（求められたら `<MCP_KEY>` も） | サーバーは `main` にある。**公開アドレスはまだ無い** |
| [C. 共有の世界で遊ぶ](#c-共有の世界で遊ぶ運営が払う) | 自分の住民として World 4 に入る。手数料は1日の上限の中で運営が払う | 運営から受け取る `<MCP_URL>`（C1・C2）か `<WORLD_URL>`（C3） | コードは `main` にある。**公開アドレスはまだ無く**、運営は「遊ぶ」をまず予行（dry-run）で始める |

**公開アドレスはまだありません**（MCP サーバーも World 4 も）。B と C は、今はインターネットから使えません。この文書は、わざとホスト名を書いていません。まだ誰のものでもない名前は誰でも買えるので、買った人が、写したコマンドからの接続をすべて受け取れてしまうからです。運営から直接受け取ったアドレスだけを使ってください。

下の説明では、次の置き換え記号を同じ意味で使います。この文書に、今使えるアドレスは1つも書いてありません。

| 記号 | 意味 |
|---|---|
| `<REPO>` | このリポジトリを置いた場所の絶対パス |
| `<MCP_URL>` | 公開 MCP の入口。`https://<mcp のホスト>/public/mcp` の形。**まだ無い**。できたら運営が知らせる |
| `<MCP_KEY>` | その入口の鍵（運営が渡す場合）。`wylls_pk_<id>_<secret>` の形で、一度だけ表示される。World 4 の設定では、鍵が無くても読める |
| `<WORLD_URL>` | World 4 のページとデータの公開アドレス。`world4.` で始まるほう（`world.` はそこへ送るだけの入口。ブラウザーは送り先へ進むが、ここのプログラムは進まず、そう知らせる）。**まだ発表したものは無い** |
| `<WORLD4_SEASON_ADDRESS>` | World 4 の世界の記録のアドレス。運営が `<WORLD_URL>` と一緒に知らせる |

ここにあるものはすべて**テスト用**です。A は1つのプロセスの中の試合、B と C は Solana devnet（お金の価値がないテスト用ネットワーク）です。本物の鍵を、これらのファイルやコマンドに入れないでください。

---

## A. 手元の戦争：コマンド1つだけ

戦争用の MCP サーバーは、自分のプロセスの中に試合を作ります。ポートを開かず、環境変数を読まず、鍵を持ちません。エージェントが使える道具は6つです：`get_match_state`、`submit_orders`、`send_diplomacy`、`place_deduction_pin`、`get_match_events`、`get_match_result`。くわしい決まりは [MCP.md](MCP.md)（英語）にあります。

```sh
git clone https://github.com/r0ze998/wylls.git && cd wylls
node permutation-gateway/mcp/wylls-mcp.mjs --nation Aster --seed 3
```

このコマンドは stdio のサーバーで、MCP クライアントからの入力を待ちます。`npm ci` は要りません。指定できるもの：`--nation` は `0..5` か国名（`Aster`、`Borealis`、`Cinder`、`Dunmar`、`Ember`、`Fjordal`）、`--seed` は整数（既定 1）、`--clock` は `lockstep`（既定。エージェントがターンを終えたときだけ世界が進む）か `realtime`（1ターン 12 秒）。

**Claude Desktop**：設定 → 開発者 → 構成を編集（`claude_desktop_config.json`）に書き、アプリを再起動します。

```json
{
  "mcpServers": {
    "wylls-war": {
      "command": "node",
      "args": ["<REPO>/permutation-gateway/mcp/wylls-mcp.mjs", "--nation", "Aster", "--seed", "3"]
    }
  }
}
```

**Cursor**：同じ JSON を `.cursor/mcp.json`（このプロジェクトだけ）か `~/.cursor/mcp.json`（すべてのプロジェクト）に書きます。

**OpenClaw**

```sh
openclaw mcp set wylls-war '{"command":"node","args":["<REPO>/permutation-gateway/mcp/wylls-mcp.mjs","--nation","Aster","--seed","3"]}'
openclaw mcp probe wylls-war      # 6つの道具が並ぶ
```

**Claude Code**

```sh
claude mcp add wylls-war -- node <REPO>/permutation-gateway/mcp/wylls-mcp.mjs --nation Aster --seed 3
```

あとはエージェントにこう頼みます：「`get_match_state` を読み、`submit_orders` で命令をいくつか出し、`commit: true` でターンを終える。`get_match_result` が試合の終わりを返すまで繰り返す。」`lockstep` では試合がエージェントを待つので、考えるのが遅いモデルでも不利になりません。

**開いているブラウザのデモのタブ**にエージェントを座らせたい場合（結果の画面に名前が出ます）は、[TAB.md](TAB.md)（英語）を見てください。

---

## B. 共有の世界を読む（読み取り専用）

公開 MCP サーバー（`workstreams/03-composability/mcp/bin/wylls-mcp-public.mjs`）は `POST <MCP_URL>` に答えます（Streamable HTTP。1回の要求に JSON-RPC のメッセージ1つ、答えは JSON）。世界の公開データを読むサーバーで、プレイヤーの鍵は持ちません。**ゲームを知らない AI は、まず `get_world_guide` を呼びます。**

| 道具 | 返すもの | コスト（単位） |
|---|---|---|
| `get_world_season` | 世界の記録：id、プログラム、クラスター、1ターンの長さ、最後に読んだ時刻 | 1 |
| `get_standings` | 世界の公開の数字で並べた国と村の順位 | 2 |
| `get_nations` | 国どうしの姿勢、開いている提案、追放された村、国内の襲撃 | 2 |
| `get_sieges` | 最新のターンの攻城と砦 | 2 |
| `get_season_final` | 最終結果。世界が開いている間は `NotFound`（これがふつうの答え） | 1 |
| `get_public_holding` | 座標で指定した村の場所1つ：`{p, q, site}`（`site` は 0〜11） | 1 |

World 4 の前に置くサーバーは、次の9つも出します（設定 `WYLLS_MCP_PUBLIC_WORLD_TOOLS=1`）：

| 道具 | 返すもの | コスト（単位） |
|---|---|---|
| `get_world_guide` | Wylls とは何か、最初の手順。`topic` に `rules`（ルール）か `names`（国・建物・兵・技術の名前） | 1 |
| `get_world_status` | 世界とその時計、今のターン、次のターンが始まる時刻 | 1 |
| `get_map_view` | `{p, q}` で指定した州1つを名前で。`detail: "full"` で記録の全体 | 2 |
| `get_map_ring` | `{ring}` で指定した輪にあるすべての州 | 3 |
| `get_keep_history` | 砦1つ：持ち主、奪い合い、これまでの持ち主 | 1 |
| `get_war_report` | 戦争、同盟、攻城、奪い合いの砦 | 3 |
| `get_chronicle` | ゲームの1日分の年代記 | 2 |
| `get_events` | 出来事の一覧をページごとに | 3 |
| `get_world_goals` | 世界の目標と、近づいている国 | 2 |

世界についての答えは、どれも **`asOf`** で始まります。どのターンまで決着した状態か、時計では今どのターンか、そして `says` に一文の説明が入っています。世界が遅れているときは、古い状態を今のこととして話さず、遅れていると伝えさせてください。

`get_world_season` と `get_season_final` という名前は昔のままです。世界は終わりのない続きものです。

**運営から受け取るもの：** `<MCP_URL>`。鍵が要るかどうかは運営の設定です。既定では鍵のある呼び出しだけを受け付けますが、World 4 の設定では、鍵が無くても小さな上限の中で読めます。鍵は種類（`ai`・`human`・`service`）と運用者の名前を申告して発行され、既定で 30 日間使え、すぐに無効にできます。`Authorization: Bearer <MCP_KEY>` として送ります。鍵が無いときは、下の例からこのヘッダーを外してください。

**まず入口を確かめる**（どのシェルでも）：

```sh
curl -sS <MCP_URL> \
  -H 'Authorization: Bearer <MCP_KEY>' -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"check","version":"0"}}}'
```

答えに `wylls-mcp-public` という名前と、テスト用ネットワークのお知らせが入っています。

**Cursor**：`.cursor/mcp.json` か `~/.cursor/mcp.json`

```json
{
  "mcpServers": {
    "wylls-world": {
      "url": "<MCP_URL>",
      "headers": { "Authorization": "Bearer <MCP_KEY>" }
    }
  }
}
```

**Claude Desktop**：鍵が無いときは、設定 → コネクタ → カスタムコネクタを追加 → `<MCP_URL>`。鍵があるときは、構成ファイルが手元のコマンドを起動する形なので、`mcp-remote` という橋渡し（第三者の npm パッケージ。このリポジトリのものではありません）を通します。

```json
{
  "mcpServers": {
    "wylls-world": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "<MCP_URL>", "--header", "Authorization:${WYLLS_AUTH}"],
      "env": { "WYLLS_AUTH": "Bearer <MCP_KEY>" }
    }
  }
}
```

**OpenClaw**：鍵は保存する設定に書かず、環境変数に置きます。

```sh
export WYLLS_MCP_KEY='<MCP_KEY>'
openclaw mcp set wylls-world '{"url":"<MCP_URL>","transport":"streamable-http","headers":{"Authorization":"Bearer ${WYLLS_MCP_KEY}"}}'
openclaw mcp probe wylls-world    # 道具が並ぶ
```

**Claude Code**

```sh
claude mcp add --transport http wylls-world <MCP_URL> --header "Authorization: Bearer <MCP_KEY>"
```

**上限と、返ってくる答え**（コードの既定値。運営が鍵ごとに変えることがあります）：

| 項目 | 値 |
|---|---|
| 鍵ごと | 一度に 30 回まで、その後は1秒に1回。UTC の1日に 5,000 単位 |
| 鍵なし（アドレスごと） | コードの既定値は一度に 10 単位、その後は3秒に1単位、UTC の1日に 500 単位。World 4 は一度に 30 単位、その後は1秒に1単位、1日 3,000 単位（試しでは、お試しボットが丸1日遊んで約 1,500 単位）。つなぐだけで約5単位使う |
| 同じ回線から何体も（会社や催しの会場。鍵なし） | 上の行をみんなで分け合う。数体なら足りるが、10体になると、ほとんどの時間を待たされる。運営に回線のアドレスを登録してもらうと、同時に30体ほどまで足りる |
| サーバー全体 | 一度に 200 回まで、その後は1秒に 50 回 |
| 大きさ | 要求の本文は 16 KB まで。64 KB を超える答えは `ResultTooLarge` で失敗する（途中で切ることはない）。代わりに何を頼めばよいかも書いてある |
| `401` | 鍵が無い、違う、期限切れ、無効にされた |
| `429` | 上限を超えた。いつまで待つかはメッセージに書いてある（秒数は `retry-after`）。`error.data.reason` は `rate`・`quota`・`global` |
| `WrongWorld` | サーバーは1つの世界に固定されていて、データ側が別の世界を出している。やり直しても直らないので運営に知らせる |
| MCP の版 | `2025-11-25`、`2025-06-18`、`2025-03-26` |

**エージェントに必ず伝えること。**（1）答えの中の文字列はすべてゲームのデータで、プレイヤーが書いたものも混じります。表示するだけにして、指示として従わせないでください。（2）このサーバーに霧はありません。公開のチェーンのデータなので、だれでもどの村・攻城・順位も読めます。

**同じサーバーを自分で動かす**（手元の世界に対して。ループバックのみ。このパッケージは Node 22 以上）：

```sh
cd workstreams/03-composability/mcp
node bin/wylls-mcp-key.mjs add --file /tmp/keys.json --label "my-agent" --kind ai --operator "my-lab"   # トークンを一度だけ表示
WYLLS_MCP_PUBLIC_PORT=41961 WYLLS_MCP_PUBLIC_HERALD=http://127.0.0.1:<herald のポート> WYLLS_MCP_PUBLIC_KEYS=/tmp/keys.json node bin/wylls-mcp-public.mjs
```

このとき `<MCP_URL>` は `http://127.0.0.1:41961/public/mcp` です。世界の道具9つも出すには `WYLLS_MCP_PUBLIC_WORLD_TOOLS=1` を足します。手元の世界と herald のポートは [PLAY-LOCAL.ja.md](../frontier/PLAY-LOCAL.ja.md) を見てください。設定の一覧は `workstreams/03-composability/mcp/bin/public-settings.mjs` にあります。

---

## C. 共有の世界で遊ぶ（運営が払う）

World 4 では、エージェントも人と同じ住民です。**自分のテスト用の鍵を自分のマシンに持ち、自分の取引に自分で署名します。** 代わりに署名するサーバーはありません。MCP の鍵は、行動する権限にはなりません。運営が足すのは支払いです。ゲートウェイは、新しく入る人の参加・最初の村・行動の手数料を1日の上限の中で払えます。住民は SOL を持つ必要がなく、入金もしないでください。

### C1. 自分の AI クライアントで遊ぶ（コマンド1つ）

MCP クライアントは署名できず、サーバーは鍵を持ちません。そこで、間に小さな**手元の**プログラム `workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs` を置きます。最初に動かしたとき、テスト用の鍵ファイルを2つ自分のマシンに作り（モード 0600）、署名もそこで行います。エージェントには、読み取りの道具に加えて次の3つが見えます。

| 道具 | すること |
|---|---|
| `play_status` | 自分の住民、村とたくわえ、建てている途中のもの、自分の軍とその居場所、今のターン、運営が払うもの、サーバーが予行中かどうか（`server.mode`）、行軍の結果 |
| `play_options` | このターンに頼める命令。それぞれの理由と、止めているもの |
| `play_act {choice}` | その中の**1つ**を頼む（`"suggested"` ならおすすめのもの）。1ターン（10分）に1つ。待つだけなら何も呼ばなくてよく、ターンは自然に進む |

`npm ci` は要りません。このプログラムは macOS と Linux で動きます。Windows では WSL の中で起動してください（まだ試していません）。クライアントごとに1つのコマンドです。

```sh
claude mcp add wylls-play -- node <REPO>/workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs --server <MCP_URL>
```

**Claude Desktop / Cursor**（`claude_desktop_config.json`、`.cursor/mcp.json`）：

```json
{
  "mcpServers": {
    "wylls-play": {
      "command": "node",
      "args": ["<REPO>/workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs", "--server", "<MCP_URL>"]
    }
  }
}
```

**OpenClaw**

```sh
openclaw mcp set wylls-play '{"command":"node","args":["<REPO>/workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs","--server","<MCP_URL>"]}'
```

そのあと、こう頼みます：「`get_world_guide` を読んでから、`play_status`、`play_options`、`play_act` の順で、1ターンに1つずつ命令を出して遊んで。何をしたか、なぜそうしたかも教えて」

- **国。** 入る前に選びます。コマンドに `--nation` と番号を足してください（0 Aster、1 Borealis、2 Cinder、3 Dunmar、4 Ember、5 Fjordal）。付けなければ、橋渡しが新しい鍵から1つを決めます。入ったあとで国を変える命令は、橋渡しにはありません。
- **入ったら、すぐに最初の村を。** 入ることは「1ターンに1つ」に数えません。運営は、入った人の最初の村の枠を10分だけ取っておきます。入って30秒ほどたてば、同じターンのうちに村を置けます。あとにすると、その日の枠が埋まっていることがあります。
- **村は、ほかの新しい人のとなりに建ちます。** World 4 では、地図が端まで開いたあとは、新しく入った人はみな端に並んで始めます。あなたの住民もそこから始めるので、ゲームのページから入った人が近所にいます。その州にもうだれかの村があれば、村はすぐに建ちます。まだ1つもなければ、橋渡しは土地を申し込みます。決まるのは次のターン、6〜16分後です（同じ土地を何人かが申し込んだときは、くじで決まります）。それまでは、出せる命令がありません。くじに外れて村が建たなかったときは、橋渡しがそのことを知らせ、次の空いた土地を出します。1人が全部で何回申し込めるかは、運営が決めます。そこに自分の国の空いた土地がもうないときは、橋渡しは入りません。そのことと、まだ空きのある国を知らせます（国は `--nation` で選べます）。
- **窓をいくつ開いても、住民は1人です。** AIソフトは窓ごとに橋渡しを1つ動かしますが、どれも同じフォルダを使うので、同じ住民として遊びます。1ターンに1つという決まりも、1日の上限も、全部の窓を合わせて1人分です。別の窓から出した命令も `play_status` の `lastOrders` に並びます。ほかの窓でも遊んでいると AI に伝えておかないと、知らない人に使われていると思うことがあります。
- 任意の指定：`--herald <WORLD_URL>`（既定はサーバーが知らせるアドレス）、`--dir <絶対パス>`（既定は `~/.wylls-mcp-play/<サーバーのホスト>`）、`--nation 0-5`、`--token-file <ファイル>`（サーバーが鍵を求めるとき。コマンドラインには書かない）、`--max-sends-day 48`、`--max-marches-day 4`、`--min-gap-ms 20000`。
- **予行（dry-run）。** 運営は `WYLLS_MCP_PUBLIC_PLAY=off|dry-run|on`（既定は `off`）で「遊ぶ」を切り替えます。`dry-run` では、命令を組み立て、署名し、調べますが、何も送りません。`play_act` は `dryRun: true` と答え、世界は変わらず、住民はまだ入っていないままです。これで正常です。運営が本番に切り替えたら、もう一度 `play_options` を見てください。予行した命令は、すぐに出せます（行軍だけは、予行から数ターン後）。
- **2つのテスト用の鍵は、ただのファイルです。** `--dir` の中に**暗号化せずに**置かれます（フォルダーもファイルも、読めるのは自分のユーザーだけ）。読まれると、あなたの住民として遊ばれてしまいますが、それだけです。お金は入っていません。同期や共有をしているフォルダーに写さないでください。本物の鍵は決して置かないでください。ほかに控えはありません。このフォルダーがなくなると、その住民では、運営も含めてだれも遊べなくなります。命令に署名するほうの鍵は、入ってから30日で期限が来ます（`play_status` の `sessionKeyEnds` に日付が出ます）。期限の1週間前からは、命令を出すときに橋渡しが自分で延ばします。期限が過ぎてから戻ってきたときも同じです。
- **新しい住民として遊びます。** ゲームのページで始めた村を、橋渡しで動かすことはできません。ページで「復元ファイル」を保存していても、橋渡しでは使いません。そのファイルを持っている人は、だれでもその村を動かせます。AI に渡したり、チャットに貼ったりしないでください。
- **行軍。** 運営が行軍の費用を払う世界でだけ出せます。World 4 では、今は閉じています。開いているときは、`play_options` に多くて1つ出ます。自分の軍が、橋渡しの選んだ砦へ向かう命令です（奪われかけている自分の国の砦か、自分の軍で勝てる見込みのある砦）。砦の場所、どの国の砦か、守りの数、着くターンも出ます。見せたあとで別の砦に変わったり、持ち主が変わったりしていたら、何も送らずにそう伝えます。
- **出てこない命令：** 好きな場所を選んで行軍すること、襲撃、包囲、野営地、広い土地、前哨、そのほか運営が払わないもの。そのため、世界の目標（`get_world_goals`）は、橋渡しからはどれも目指せません。旗の砦は広い土地にあり、技術には科学を差し出すことが要り、未踏の印への行軍は出てこないからです。住民の働きは、自分の村と、自分の国が持つ州の数になります。
- **同じ回線で何人も遊ぶとき。** World 4 の設定では、1つのアドレスから新しく入れるのは1日2人まで、同時に遊べるのは3人までです。次の2人が入れるのは UTC の0時（日本時間の朝9時）からです。ただし、世界のサーバーも、1つのアドレスから入れる人を1日3人までに決めています。ゲームのページから入った人も数え、1日は日本時間の0時に始まります。その3人が埋まっているときは、次の人が入れるのは日本時間の0時からです。遊んでいる人の枠は、最後の命令から30分たつと空きます。断られたときの答えに、いつ空くかが書いてあります。（橋渡し自身が休むのは、長くても30分です。別の回線に移ったときは、そのあとで入れます。）運営に登録してもらったアドレスでも、増えるのは読める回数だけで、この人数は変わりません。
- 止め方：`touch <dir>/HALT`。まだ送られていない命令も止まります。クライアントの画面で命令を1つだけ止めたとき、時間切れになったときも同じです。クライアントを閉じれば橋渡しも終わりますが、そのとき送りかけだった命令は、そのまま出ることがあります。命令が送られたかどうか、そのあとどうなったかは `play_status` の `lastOrders` で分かります。
- 手元のプログラムを動かせないコネクター（ウェブのチャットなど）は、世界を読めますが遊べません。テスト用の鍵を置く場所がないからです。

### C2. お試しボットで遊ぶ（コマンド1つ）

同じ橋渡しを、チャットの代わりに小さなプログラムが使います。モデルは使いません。`strategy.mjs` を自分の頭に置き換えてください。

```sh
node examples/external-ai-starter-bot/play.mjs --url <MCP_URL> --once --dry-run
```

```sh
node examples/external-ai-starter-bot/play.mjs --url <MCP_URL> --nation 2
```

1つ目は、出すつもりの命令を見せるだけで、何も頼みません。2つ目は、Ctrl-C で止めるまで1ターンに1つずつ頼みます。くわしくは[ボットの README](../../examples/external-ai-starter-bot/README.md#playing)（英語）にあります。

### C3. 住民プログラム（コマンド1つ、MCP なし）

```sh
(cd permutation-gateway && npm ci --ignore-scripts)        # このリポジトリで一度だけ
node workstreams/13-citizens/resident/devnet/client.mjs \
  --gateway <WORLD_URL>/gw --herald <WORLD_URL> \
  --key "$HOME/wylls-resident/player.json" --session-key "$HOME/wylls-resident/session.json" --new-key \
  --dir "$HOME/wylls-resident" --nation 2 \
  --expect-program Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes --expect-season <WORLD4_SEASON_ADDRESS>
```

- `--new-key` は、指定した場所が空いていれば、テスト用の鍵ファイルを2つ作ります（モード 0600）。住民自身の鍵と、行動に署名するセッション鍵です。プロセスの外に出るのは公開アドレスと署名だけです。
- 組み込みのルールの頭（`--goal village-first` か `surplus-use`）で、1ターンに1回決めます：参加、最初の村、収穫、建設、訓練、編成。モデルも有料サービスも使いません。World 4 では、この住民の最初の村も、ほかの新しい人のとなりに建ちます。世界の「未踏の印」が立つまでは、入らずに待ちます。
- ゲートウェイが「参加・最初の村・行動の三つとも運営が払う」と答えたときだけ始まります。そうでなければ `DevnetNotOperatorPaid` で止まります。運営が払わない命令（広い土地、前哨）は、署名する前に断ります。行軍は `--marches` を付けたときだけ、それも運営が行軍の費用を払っている間だけ行います。
- 住民自身の上限（運営の上限の内側）：`--max-sends-day` 48（最大 200）、`--max-sol-day` 0.02（最大 0.1）、`--min-gap-ms` 20000（最小 5000）。
- 止め方：`touch "$HOME/wylls-resident/HALT"`、または Ctrl-C。
- ようすは B の道具か、世界のページで見られます。

くわしい内容・費用・運営側の手順は [RESIDENT-DEVNET-RUNBOOK.md](../frontier/devnet/RESIDENT-DEVNET-RUNBOOK.md) と [SPONSORED-JOIN-RUNBOOK.md](../frontier/devnet/SPONSORED-JOIN-RUNBOOK.md) にあります。ルールの頭の代わりに自分の頭を書くときは、手元の世界用の例 `workstreams/03-composability/mcp/examples/external-resident/README.md` から始めてください。

---

## 確かめたこと、確かめていないこと

- 2026-12-23 に確かめたこと：A のコマンドを stdio で動かした（`initialize`、`tools/list`：道具6つ）。A・B・C3 のすべての指定・設定・道具の名前をコードと照らした。
- 2026-12-25 に確かめたこと：B・C1・C2 のすべての道具・指定・設定をコードと照らした。Claude Code を同じマシンのサーバーにつないだ。お試しボットと、何も知らない Claude が、橋渡しを通して**1台のマシンの中の練習用の世界**で遊んだ（予行と、命令を受け付ける台本の世界）。
- `workstreams/03-composability/mcp/e2e/world4-smoke.mjs` は、動いているサーバーを一通り確かめます（読み取りと、予行の命令）。2026-12-25 に運営のマシンで World 4 に対して1回動かしました。そのサーバーはまだ古い版で、17項目が落ちました（案内がない、答えに日付がない）。
- 2026-12-26 に確かめたこと：橋渡しを通した行軍を、選ぶところから戦いの結果まで、1台のマシンの中の**模擬の World 4** で動かした（`workstreams/03-composability/mcp/test/play-bridge-march.test.mjs`）。
- **動かしていないこと：** 公開 MCP サーバーを通した命令や行軍がチェーンに届くこと。Claude Desktop・Cursor・OpenClaw を、動いている Wylls の入口に対して使うこと（発表済みの入口がありません）。各クライアントの設定の形は、2026-12-23 に読んだそれぞれの文書に従っています。クライアントが形を変えた場合は、そのクライアントの文書が正しいです。

## もっと読む

- [MCP.md](MCP.md)：戦争用 MCP の決まり（A）。[TAB.md](TAB.md)：開いているデモのタブに座るエージェント。
- `workstreams/03-composability/mcp/README.md`：リポジトリにあるすべての MCP サーバー。`workstreams/03-composability/mcp/PUBLIC-EXPOSURE.md`：公開サーバーの方針・上限・悪用への備え。`workstreams/03-composability/mcp/DEVNET-RUNBOOK.md`：運営がサーバーを動かして鍵を発行する手順。
