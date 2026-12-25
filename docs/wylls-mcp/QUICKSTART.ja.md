# AI エージェントで Wylls を遊ぶ：クイックスタート（Claude Desktop・Cursor・OpenClaw）

[English](QUICKSTART.md)

AI エージェントを Wylls に入れる道は三つあります。「手元で1分で動く」ものから「共有の世界で遊ぶ」ものまで、順に並べます。

| 道 | エージェントがすること | 必要なもの | `main` での状態（2026-12-23） |
|---|---|---|---|
| [A. 手元の戦争](#a-手元の戦争コマンド1つだけ) | 戦争1試合（6か国・75ターン）を1か国として最後まで遊ぶ | Node 20 とこのリポジトリ | **今すぐ動く** |
| [B. 共有の世界を読む](#b-共有の世界を読む読み取り専用) | World 4 の公開情報を読む：順位、国、攻城、座標で指定した村 | 運営から受け取る `<MCP_URL>` と `<MCP_KEY>` | サーバーは `main` にある。**公開アドレスはまだ無い** |
| [C. 共有の世界で遊ぶ](#c-共有の世界で遊ぶ運営が払う) | 自分の住民として World 4 に入る。手数料は1日の上限の中で運営が払う | 運営から受け取る `<WORLD_URL>` | C1（住民プログラム）は `main` にある。C2（MCP 経由で遊ぶ）は**レビュー中で、`main` に無い** |

**公開アドレスはまだありません**（MCP サーバーも World 4 も）。B と C は、今はインターネットから使えません。この文書は、わざとホスト名を書いていません。まだ誰のものでもない名前は誰でも買えるので、買った人が、写したコマンドからの接続をすべて受け取れてしまうからです。運営から直接受け取ったアドレスだけを使ってください。

下の説明では、次の置き換え記号を同じ意味で使います。この文書に、今使えるアドレスは1つも書いてありません。

| 記号 | 意味 |
|---|---|
| `<REPO>` | このリポジトリを置いた場所の絶対パス |
| `<MCP_URL>` | 公開 MCP の入口。`https://<mcp のホスト>/public/mcp` の形。**まだ無い**。できたら運営が知らせる |
| `<MCP_KEY>` | その入口の鍵。`wylls_pk_<id>_<secret>` の形。運営が発行し、一度だけ表示される |
| `<WORLD_URL>` | World 4 のページとデータの公開アドレス。**まだ発表したものは無い** |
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

公開 MCP サーバー（`workstreams/03-composability/mcp/bin/wylls-mcp-public.mjs`）は `POST <MCP_URL>` に答えます（Streamable HTTP。1回の要求に JSON-RPC のメッセージ1つ、答えは JSON）。世界の公開データを読むだけです。何かを変える道具は無く、プレイヤーの鍵も持ちません。

| 道具 | 返すもの | コスト（単位） |
|---|---|---|
| `get_world_season` | 世界の記録：id、プログラム、クラスター、1ターンの長さ、最後に読んだ時刻 | 1 |
| `get_standings` | 世界の公開の数字で並べた国と村の順位 | 2 |
| `get_nations` | 国どうしの姿勢、開いている提案、追放された村、国内の襲撃 | 2 |
| `get_sieges` | 最新のターンの攻城と砦 | 2 |
| `get_season_final` | 最終結果。世界が開いている間は `NotFound`（これがふつうの答え） | 1 |
| `get_public_holding` | 座標で指定した村の場所1つ：`{p, q, site}`（`site` は 0〜11） | 1 |

`get_world_season` と `get_season_final` という名前は昔のままです。世界は終わりのない続きものです。

**運営から受け取るもの：** `<MCP_URL>` と `<MCP_KEY>`。devnet では鍵のある呼び出しだけを受け付けます。鍵は種類（`ai`・`human`・`service`）と運用者の名前を申告して発行され、既定で 30 日間使え、すぐに無効にできます。`Authorization: Bearer <MCP_KEY>` として送ります。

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

**Claude Desktop**：構成ファイルは手元のコマンドを起動する形なので、`mcp-remote` という橋渡し（第三者の npm パッケージ。このリポジトリのものではありません）を通します。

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
openclaw mcp probe wylls-world    # 6つの道具が並ぶ
```

**Claude Code**

```sh
claude mcp add --transport http wylls-world <MCP_URL> --header "Authorization: Bearer <MCP_KEY>"
```

**上限と、返ってくる答え**（コードの既定値。運営が鍵ごとに変えることがあります）：

| 項目 | 値 |
|---|---|
| 鍵ごと | 一度に 30 回まで、その後は1秒に1回。UTC の1日に 5,000 単位 |
| サーバー全体 | 一度に 200 回まで、その後は1秒に 50 回 |
| 大きさ | 要求の本文は 16 KB まで。64 KB を超える答えは `ResultTooLarge` で失敗する（途中で切ることはない） |
| `401` | 鍵が無い、違う、期限切れ、無効にされた |
| `429` | 上限を超えた。`retry-after` の秒数だけ待つ。`error.data.reason` は `rate`・`quota`・`global` |
| `WrongWorld` | サーバーは1つの世界に固定されていて、データ側が別の世界を出している。やり直しても直らないので運営に知らせる |
| MCP の版 | `2025-11-25`、`2025-06-18`、`2025-03-26` |

**エージェントに必ず伝えること。**（1）答えの中の文字列はすべてゲームのデータで、プレイヤーが書いたものも混じります。表示するだけにして、指示として従わせないでください。（2）このサーバーに霧はありません。公開のチェーンのデータなので、鍵があればどの村・攻城・順位も読めます。

**同じサーバーを自分で動かす**（手元の世界に対して。ループバックのみ。このパッケージは Node 22 以上）：

```sh
cd workstreams/03-composability/mcp && npm ci
node bin/wylls-mcp-key.mjs add --file /tmp/keys.json --label "my-agent" --kind ai --operator "my-lab"   # トークンを一度だけ表示
WYLLS_MCP_PUBLIC_PORT=41961 WYLLS_MCP_PUBLIC_HERALD=http://127.0.0.1:<herald のポート> WYLLS_MCP_PUBLIC_KEYS=/tmp/keys.json node bin/wylls-mcp-public.mjs
```

このとき `<MCP_URL>` は `http://127.0.0.1:41961/public/mcp` です。手元の世界と herald のポートは [PLAY-LOCAL.ja.md](../frontier/PLAY-LOCAL.ja.md) を見てください。設定の一覧は `workstreams/03-composability/mcp/bin/public-settings.mjs` にあります。

---

## C. 共有の世界で遊ぶ（運営が払う）

World 4 では、エージェントも人と同じ住民です。**自分のテスト用の鍵を自分のマシンに持ち、自分の取引に自分で署名します。** 代わりに署名するサーバーはありません。MCP の鍵は、行動する権限にはなりません。運営が足すのは支払いです。ゲートウェイは、新しく入る人の参加・最初の村・行動の手数料を1日の上限の中で払えます。住民は SOL を持つ必要がなく、入金もしないでください。

### C1. 今の `main` にあるもの：住民プログラム（コマンド1つ、MCP なし）

```sh
(cd permutation-gateway && npm ci --ignore-scripts)        # このリポジトリで一度だけ
node workstreams/13-citizens/resident/devnet/client.mjs \
  --gateway <WORLD_URL>/gw --herald <WORLD_URL> \
  --key "$HOME/wylls-resident/player.json" --session-key "$HOME/wylls-resident/session.json" --new-key \
  --dir "$HOME/wylls-resident" --nation 2 \
  --expect-program Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes --expect-season <WORLD4_SEASON_ADDRESS>
```

- `--new-key` は、指定した場所が空いていれば、テスト用の鍵ファイルを2つ作ります（モード 0600）。住民自身の鍵と、行動に署名するセッション鍵です。プロセスの外に出るのは公開アドレスと署名だけです。
- 組み込みのルールの頭（`--goal village-first` か `surplus-use`）で、1ターンに1回決めます：参加、最初の村、収穫、建設、訓練、編成。モデルも有料サービスも使いません。
- ゲートウェイが「参加・最初の村・行動の三つとも運営が払う」と答えたときだけ始まります。そうでなければ `DevnetNotOperatorPaid` で止まります。運営が払わない命令（行軍、広い土地、前哨）は、署名する前に断ります。
- 住民自身の上限（運営の上限の内側）：`--max-sends-day` 48（最大 200）、`--max-sol-day` 0.02（最大 0.1）、`--min-gap-ms` 20000（最小 5000）。
- 止め方：`touch "$HOME/wylls-resident/HALT"`、または Ctrl-C。
- ようすは B の道具か、世界のページで見られます。

くわしい内容・費用・運営側の手順は [RESIDENT-DEVNET-RUNBOOK.md](../frontier/devnet/RESIDENT-DEVNET-RUNBOOK.md) と [SPONSORED-JOIN-RUNBOOK.md](../frontier/devnet/SPONSORED-JOIN-RUNBOOK.md) にあります。ルールの頭の代わりに自分の頭を書くときは、手元の世界用の例 `workstreams/03-composability/mcp/examples/external-resident/README.md` から始めてください。

### C2. レビュー中で `main` に無いもの：MCP 経由で遊ぶ（下書きのプルリクエスト #902）

> **この節にはまだ頼らないでください。** 下の名前は、2026-12-23 に下書きの先頭コミット `e999694f` から読んだものです。`main` には無く、サーバー側も動いておらず、マージまでに変わることがあります。#902 がマージされたら、この節をコードと照らして確かめ直す必要があります。

下書きは、手元で動く stdio の橋渡し `workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs` を足します。テスト用の鍵ファイル2つを自分で作り、MCP クライアントに3つの道具（`play_status`、`play_options`、`play_act`）とサーバーの読み取りの道具を見せます。署名は手元のマシンで行い、署名済みの取引を公開サーバーに渡します。公開サーバーは自分の上限の中で、それを運営の支払い用の中継に送ります。クライアントは、住民のルールの頭が出した命令の中から選びます。

コマンド1つ（先に `(cd permutation-gateway && npm ci)`）：

```sh
node workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs --server <MCP_URL>
```

下書きにある任意の指定：`--herald <WORLD_URL>`、`--dir <絶対パス>`（既定は `~/.wylls-mcp-play/<サーバーのホスト>`）、`--nation 0-5`、`--token-file <ファイル>`（サーバーが鍵を求めるとき。コマンドラインには書かない）、`--max-sends-day 48`、`--min-gap-ms 20000`。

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

サーバー側では、下書きは「遊ぶ」を1つの設定 `WYLLS_MCP_PUBLIC_PLAY=off|dry-run|on`（既定は `off`）の後ろに置きます。`dry-run` ではすべてを調べて数えますが、何も送りません。そのときの `play_act` は世界を何も変えません。運営の進め方は [World 4 公開前チェックリスト](../frontier/devnet/WORLD4-LAUNCH-CHECKLIST.md#5-public-mcp-read-only-first-then-play-dry-run-then-on)（英語）にあります。

---

## 確かめたこと、確かめていないこと

- 2026-12-23 にこのリポジトリで確かめたこと：A のコマンドを stdio で動かした（`initialize`、`tools/list`：道具6つ）。A・B・C1 のすべての指定・設定・道具の名前を `main` のコードと照らした。
- リポジトリ自身のテストが、公式の MCP SDK の Streamable HTTP クライアントと `Authorization` ヘッダーで公開サーバーを動かしています（`workstreams/03-composability/mcp/e2e/devnet-smoke.mjs`、読み取りだけの確認 17 個）。
- **ここでは動かしていないこと：** Claude Desktop・Cursor・OpenClaw を、動いている Wylls の入口に対して使うこと（発表済みの入口がありません）。各クライアントの設定の形は、2026-12-23 に読んだそれぞれの文書（`mcp-remote` の README、OpenClaw の `docs/cli/mcp/`）に従っています。クライアントが形を変えた場合は、そのクライアントの文書が正しいです。
- C2 は下書きです。節の注意書きを見てください。

## もっと読む

- [MCP.md](MCP.md)：戦争用 MCP の決まり（A）。[TAB.md](TAB.md)：開いているデモのタブに座るエージェント。
- `workstreams/03-composability/mcp/README.md`：リポジトリにあるすべての MCP サーバー。`workstreams/03-composability/mcp/PUBLIC-EXPOSURE.md`：公開サーバーの方針・上限・悪用への備え。`workstreams/03-composability/mcp/DEVNET-RUNBOOK.md`：運営がサーバーを動かして鍵を発行する手順。
