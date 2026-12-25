# 体験版と devnet の世界を wylls.xyz に移す手順

英語版：[DOMAIN-WYLLS-XYZ.md](DOMAIN-WYLLS-XYZ.md)（コマンド・出典・期待値の正本。こちらは同じ順番の日本語版です）。

オーナー決定 2026-12-05 13:02〜13:03 JST：公開リンクを 2 つとも **wylls.xyz**（Cloudflare Registrar）へ移します。

| 対象 | いま | 移したあと |
|---|---|---|
| ウォレットのいらない体験版（GitHub Pages、`r0ze998/wylls`） | `https://r0ze998.github.io/wylls/` | `https://wylls.xyz/`（`www.wylls.xyz` はここへ転送） |
| devnet の世界（herald `127.0.0.1:41140`、cloudflared 経由） | `https://<毎回ちがう名前>.trycloudflare.com/frontier/frontier/`（quick tunnel） | `https://world.wylls.xyz/frontier/frontier/`（named tunnel、名前は固定） |

**r0ze が wylls.xyz を買うまで、ここに書いた手順はどれも実行しません**（r0ze の「買った」を Grok が伝えたら開始）。
先にパート D（体験版）をやります。パート T（devnet のトンネル）では、r0ze のブラウザで Cloudflare に 1 回ログインしてもらう必要があります。
cloudflared を入れ替える前に、r0ze から**その時点で改めて OK** をもらいます。**01:30〜03:30 JST は実行しません**。
D と T は別々に進められます。D は T より何日も前に終えて確かめておけます。

出典つきの事実（英語版の冒頭に引用とリンクがあります）：

- GitHub Actions で公開する Pages では、成果物の `CNAME` ファイルは無視されます（必須でもありません）。
  独自ドメインはリポジトリの Settings → Pages（または REST API）で設定します。
- apex のレコードは `A` 185.199.108.153・185.199.109.153・185.199.110.153・185.199.111.153 です。
  `AAAA` は 2606:50c0:8000::153〜8003::153 の 4 つです。`www` は `CNAME` で `r0ze998.github.io`（リポジトリ名は付けません）。
  両方あると、GitHub が apex と www のあいだを転送します。
- HTTPS：ドメインを保存すると Let's Encrypt の証明書が出ます。「Enforce HTTPS」が選べるようになるまで最大 24 時間かかります。
  `@`・`www` に余分なレコードがあると、証明書が出ません。
- ドメイン認証（TXT `_github-pages-challenge-r0ze998`）は、ほかの GitHub ユーザーにドメインを乗っ取られるのを防ぎます。
- named tunnel：`config.yml` の `ingress` の最後には、必ず `http_status:404` の catch-all を置きます。
  `cloudflared tunnel route dns` は `<UUID>.cfargotunnel.com` への CNAME を作ります。
- **読んだ公式文書には書いてなく、本番で確かめる必要があるもの：**
  - 独自ドメインを付けたプロジェクトサイトで、`r0ze998.github.io/wylls/<path>` が `https://wylls.xyz/<path>` へ 301 で転送されること。
  - Cloudflare のプロキシ（オレンジの雲）を Pages の前に置くと、証明書が出なくなること。このため Pages のレコードは **DNS only** にします。
  - トンネルのホスト名は**プロキシあり**にすること。

コードとの関係：

- `pages-demo.yml` はリポジトリ変数 `DEMO_DOMAIN` を読みます。
  空（いま）なら github.io 向けの `/wylls/` ビルドです。`wylls.xyz` ならドメインの直下向けのビルド（`--base /`、リンクプレビューは `https://wylls.xyz/`、`dist/CNAME`）です。
  CI（`walletless-demo` ジョブ）は PR ごとに両方のビルドを確かめます。
- herald は、`Host` がループバックか `--public-host` の名前でなければ `403 HostNotAllowed` を返します。
  `/h/ws` では、ブラウザの `Origin` も許可された名前でなければなりません（`frontier-node/crates/herald/src/server.rs` の `HostPolicy`）。
  `--public-host` は名前の完全一致です（カンマ区切り、ポートとワイルドカードは不可）。
  devnet の実行環境は `~/wylls-devnet-run/public-host` の名前を渡します。`run-herald.sh` が起動時に読むので、名前を変えたら herald の再起動が必要です。
  cloudflared は訪問者の `Host`（`world.wylls.xyz`）をそのまま渡します。`originRequest.httpHostHeader` は**設定しません**。
  ループバックの Host にすると HTTP は通りますが、WebSocket の `Origin: https://world.wylls.xyz` は拒否されます。
- 監視（`ops/devnet-health/bin/health.mjs`）は、`public-host` と `logs/devnet-tunnel.log` の最後の `*.trycloudflare.com` 名を比べます。
  named tunnel はその名前をログに出さないので、`public-host` をそのまま表示します。
  `public.page`・`public.season` は `https://world.wylls.xyz/…` を取りに行きます。

移すと消えるもの：ブラウザの保存領域はオリジンごとです。サーバー側の転送ではページのスクリプトが動かないので、引き継げません。
- 体験版：`r0ze998.github.io` に保存された体験版の続きと、ページの設定（言語・音楽）。
- devnet：古い trycloudflare 名でのページのセッション。これは quick tunnel を再起動するたびに、すでに起きています。
  ウォレットそのものは影響を受けず、プレイヤーはもう一度サインインします。

---

## パート D — 体験版を https://wylls.xyz/ に

だれが：r0ze（Cloudflare の管理画面と GitHub の設定）。GitHub の設定は、r0ze の OK があれば Grok でも構いません。devnet にも SOL にも触れません。

1. **D0 事前確認**：`dig +short NS wylls.xyz` で Cloudflare のネームサーバーが出ることを確かめます。
   `gh api repos/r0ze998/wylls/pages` を見て、`cname` が null、`build_type` が workflow であることも確かめます。
   domain-prep の PR は、D3 より前にマージして構いません。`DEMO_DOMAIN` が空のあいだは、公開されるビルドは変わりません。
   変わるのは、README と PLAY-DEMO のリンクがまだ引けない名前を指すことだけです。
2. **D1 ドメイン認証（推奨）**：GitHub のプロフィール Settings → Pages → Add a domain で `wylls.xyz` を加えます。
   表示された TXT を Cloudflare の DNS に入れて Verify します。TXT は消さずに残します。
3. **D2 DNS（すべて DNS only・灰色の雲）**：`@` に A を 4 つと AAAA を 4 つ、`www` に CNAME `r0ze998.github.io` を入れます。
   `@`・`www` にほかのレコードは置かず、ワイルドカードも使いません。CAA があるなら `letsencrypt.org` を許可します。
   `dig` で GitHub のアドレスが返ることを確かめます（Cloudflare の 104.x などが返るならプロキシがオンです）。
4. **D3 切り替え（続けて実行）**：
   `gh variable set DEMO_DOMAIN -R r0ze998/wylls --body wylls.xyz` を実行します。
   次に `gh api -X PUT repos/r0ze998/wylls/pages -f cname=wylls.xyz` を実行します。
   最後に `gh workflow run pages-demo.yml -R r0ze998/wylls --ref main` を実行して、終わるまで待ちます。
   2 つ目から最後までのあいだは、古い `/wylls/` ビルドが `https://wylls.xyz/` に出ます。
   ページは動きますが、存在しないパスの 404 は `/wylls/` を指します（新しいビルドが出るまでの数分）。
   ビルドのログには `building for https://wylls.xyz/ (base /)` が出ます。
5. **D4 HTTPS**：証明書が出るまで待ちます。15 分ほどで出なければ、ドメインを Remove してもう一度 Save します。
   出たら **Enforce HTTPS** にチェックします（選べるまで最大 24 時間）。
6. **D5 確認**：英語版 D5 の `curl` をすべて実行します。
   - `https://wylls.xyz/` が 200、og:url が `https://wylls.xyz/`、`/CNAME` が `wylls.xyz`。
   - http は https へ、www は apex へ転送される。
   - **旧 `r0ze998.github.io/wylls/…` が 301 で `https://wylls.xyz/…` に移る**。
   そのあと、音を消したブラウザで EN/JA とスマホ幅を確かめます。国を選ぶと開始ボタンが出て、ウォレットを求められないこと。
   **旧アドレスが転送されない（404）場合**：プロジェクトサイトだけでは転送できません。
   代わりの方法はユーザーサイト `r0ze998/r0ze998.github.io` の `wylls/index.html` と `404.html` に、英語版 D5 の転送 HTML を置くことです。
   新しい公開リポジトリが要るので、オーナーの判断が必要です。
7. **D6 戻し方**：`gh api -X PUT repos/r0ze998/wylls/pages -F cname=null` を実行します。
   次に `gh variable delete DEMO_DOMAIN -R r0ze998/wylls` を実行し、`pages-demo.yml` をもう一度動かします（`/wylls/` ビルドに戻ります）。
   DNS は残して構いません。README と PLAY-DEMO のリンクは PR で戻します。

## パート T — devnet の世界を https://world.wylls.xyz/ に

だれが：Grok。T1 は r0ze に同席してもらいます。**T4〜T6 は r0ze のその時点での OK が必要**で、01:30〜03:30 JST は避けます。
SOL・プログラム・keeper・gateway・world-goals には触れません。パターン指定の kill は使いません。止めてよいのは、T0 で確かめた PID と自分で保存した PID だけです。
いまの quick tunnel は cloudflared **pid 4476** です（12-05 07:22 起動）。触る前に、同じプロセスかどうかを必ず確かめます。

1. **T0 読むだけの確認**：次を確かめます。
   - `ps -o pid,ppid,lstart,command -p 4476`、`pgrep -lf frontier-herald`、`cat ~/wylls-devnet-run/public-host`
   - `curl http://127.0.0.1:41140/h/season` が 200
   - `cloudflared --version`

   `run-tunnel.sh` と `run-herald.sh` は読むだけにして、トンネルの起動方法と `--public-host` の渡し方を確かめます。
2. **T1 ログイン（r0ze のブラウザ、1 回だけ）**：`cloudflared tunnel login` でゾーン wylls.xyz を選ぶと、`~/.cloudflared/cert.pem` ができます。
   これはゾーンのトンネルと DNS を操作できる秘密です。表示も、コピーも、コミットもしません。
3. **T2 作成**：次を順に実行します。
   - `cloudflared tunnel create wylls-world`（`~/.cloudflared/<UUID>.json` ができます。これも秘密です）
   - `cloudflared tunnel route dns wylls-world world.wylls.xyz`

   Cloudflare の DNS で、`world` がプロキシありの CNAME（`<UUID>.cfargotunnel.com`）になっていることを確かめます。
4. **T3 設定**：`~/.cloudflared/wylls-world.yml` を作ります（中身は英語版 T3 のとおり、`ingress` は `world.wylls.xyz` → `http://127.0.0.1:41140` と、最後に `http_status:404`）。
   `chmod 600` したあと、`ingress validate` と `ingress rule https://world.wylls.xyz/h/season` で確かめます。
   起動スクリプト `~/wylls-devnet-run/run-tunnel-named.sh` は `run-tunnel.sh` を写して作ります。
   cloudflared の行だけを `cloudflared tunnel --config ~/.cloudflared/wylls-world.yml run wylls-world` に替え、ログは同じファイルに出します。
   launchd のサービスとしては入れません（入れるなら r0ze に聞きます）。
5. **T4 named tunnel を quick tunnel と並べて起動**（ここから r0ze の OK が必要）：
   `nohup ./run-tunnel-named.sh &` で起動し、`$!` を `logs/devnet-tunnel-named.pid` に保存します。
   ログに `Registered tunnel connection` が出ることを確かめます。
   `curl https://world.wylls.xyz/h/season` が `{"ok":false,"code":"HostNotAllowed"}`（403）なら、トンネルは herald まで届いています。
   この時点では、プレイヤーにはまだ何も変わりません。
6. **T5 herald の名前を切り替え**：`public-host` をバックアップしてから `world.wylls.xyz` を書き込みます。
   herald の再起動は 12-05 のトンネル再起動（`inbox/2026-12-05-0208-tunnel4-prep.md` の手順 4）と同じです。
   スーパーバイザーを止め、子に `kill -INT` を送ってチェックポイントを書かせ、10 秒以内に終わらなければ確かめてから `-TERM` を送り、`./run-herald.sh` を起動します。
   herald のログで、Host の許可リストに `world.wylls.xyz` が入っていることを確かめます。
   再起動した時点から、quick tunnel の名前は 403 になります。切り替えは herald の再起動 1 回です。
   herald はカンマ区切りで 2 つの名前を許可できますが、監視の `tunnel.host`・`public.*` は名前を 1 つと決めて見ているので、使いません。
7. **T6 確認、それから quick tunnel を止める**：
   `https://world.wylls.xyz/frontier/frontier/` と `/h/season` が 200 で、ローカルの `:41140/h/season` も 200 であることを確かめます。
   監視 `ops/devnet-health/bin/health.mjs` を 1 回動かし、`tunnel.host world.wylls.xyz` と `public.*` が OK であることを確かめます。
   音を消したブラウザで、タイトルと 6 つの国が出て、ライブのソケットがつながること（herald のログに `OriginNotAllowed` が出ないこと）を確かめます。
   そのあと quick tunnel のスーパーバイザーと **pid 4476** だけを止めます。止める前に、`ps -o command -p 4476` が `cloudflared tunnel --url …` であることを確かめます。
   再起動後にスタックを立ち上げる仕組みも、`run-tunnel-named.sh` を使うように直します。
   最後に次をやります。
   - `gh variable set DEMO_LIVE_URL ... https://world.wylls.xyz/frontier/frontier/` を実行し、`pages-demo.yml` を動かします（体験版の「本物の世界へ」リンク）。
   - PLAY-DEVNET のアドレスの変更（domain-prep PR の「step T」コミット、またはその続き）をマージします。
   - プレイヤーに固定のアドレスを知らせます。
8. **T7 戻し方**：
   - T5 より前なら、named tunnel（保存した PID と、その子の cloudflared）を止めるだけです。
   - T5 のあとで quick tunnel がまだ動いているなら、`public-host` をバックアップから戻し、同じ手順で herald を再起動します。古い URL がまた使えます。
   - T6 のあと（quick tunnel を止めたあと）なら、`./run-tunnel.sh` で新しい trycloudflare 名を出し、`public-host` に書いて herald を再起動します。
   - トンネルを完全に消すなら、`cloudflared tunnel delete wylls-world` を実行し、`world` の DNS レコードを消します。
