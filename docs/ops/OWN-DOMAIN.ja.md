# 自分たちのドメイン：どの名前で何を出すか、体験版をどう移すか

運営用です。English: [OWN-DOMAIN.md](OWN-DOMAIN.md)。2026-12-26 に、最後に挙げた公式のページを読んで書きました。

**ドメインを買い、その手順に r0ze が「はい」と言うまで、ここにあることは何も実行しません。** `<DOMAIN>` がその名前です。
自分たちの物になるまで、`main` の手順書には名前を書きません。まだ誰のものでもない名前は、誰でも買えるからです。

ここにあるのは、名前の決め方と、体験版の引っ越しだけです。共有の世界と MCP サーバーはトンネルで外に出すので、別の手順書が
あります：`scripts/devnet/production/bootstrap/README.md` の手順2（サーバーの作業と一緒に入ります）と、ひな形
[cloudflared.yml.example](../../scripts/devnet/production/edge/cloudflared.yml.example)。そこで世界の名前を聞かれたら、答えは
`world4.<DOMAIN>` です。ひな形の見本は `world.` で始まっていますが、それではありません（理由は1章）。

## 1. 名前

| 名前 | 出すもの | あとから変えられるか |
|---|---|---|
| `<DOMAIN>`。`www.<DOMAIN>` からも同じ所に着く | 体験版（GitHub Pages） | 変えられる。途中の対戦は消える（3章） |
| `world4.<DOMAIN>` | World 4 のページ。別の世界には、その番号の名前を付ける | **変えられない。** ウォレットなしの人が1人でも始めたら、そのあとは |
| `world.<DOMAIN>` | いま開いている世界へ送るだけ | リンクは変わらない。行き先だけを、世界に合わせて変える |
| `mcp.<DOMAIN>` | いま開いている世界の MCP サーバー | 変えられる。AI を動かす人が設定を直す（鍵はその人のディスクのファイル） |

**世界は、動いているあいだ同じ名前を使い続けます。その名前を別の世界に使うことはありません。** ウォレットなしの人の鍵は、
ブラウザが作り、ページのアドレスごとにしまいます。ほかのアドレスのページからは見つけられません
（[fbrowserkey.mjs](../../permutation-server/web/frontier/fbrowserkey.mjs) の `browserKeyScope`）。次の世界が同じ名前を
使うと、前の世界の村を開けるページがなくなります。世界ごとに名前を分ければ、2つの世界を並べて動かせます。AI で遊ぶ人の
ためには、もう1つ要ります：`mcp.<DOMAIN>` の行き先は1つの世界だけです。この名前を次の世界へ移す日に、前の世界もまだ動いて
いるなら、前の世界の MCP サーバーに、同じ日に番号の付いた名前（`mcp4.<DOMAIN>`）を付けます。付けないと、前の世界の AI は
入れなくなります。

- ドメインの前に付けるのは1段だけです（`world4.<DOMAIN>` はよい、`4.world.<DOMAIN>` はだめ）。Cloudflare の無料の証明書は、
  ドメインと[その1段下まで][cf-ssl]です。
- `world.<DOMAIN>` は送るだけにします。ここでゲームを出すと、鍵がこの名前にしまわれてしまいます。Cloudflare の
  [Single Redirect][cf-redirect]（無料の契約で10個まで）で、[Cloudflare の例][cf-example]のとおりに作ります：Request URL は
  `http*://world.<DOMAIN>/*`、Target URL は `https://world4.<DOMAIN>/${2}`、Status code は 307（「ずっと」の転送にはしません。
  ブラウザが覚えてしまうからです）、「Preserve query string」はオン。行き先を1つに決め打ちすると、場所と `?` 以降が消えます。
  行き先のない **Proxied** の行（[`192.0.2.0`][cf-records]）が1つ要ります。いつでも足せます。
- **`world.<DOMAIN>` は、人が押すリンクだけに使います。** 設定とプログラムには、いつも `world4.<DOMAIN>` を書きます。私たちの
  AI 用の橋渡し、見本の AI、MCP サーバーは転送を断り（橋渡しを使う人には `fetch failed` としか出ません）、WebSocket も
  転送にはついて行きません。
- **この2つを取りちがえても、止めてくれるものはありません。** サーバーに入れる道具は、世界の名前として `world.<DOMAIN>` を
  渡しても、何も言わずに進みます。すると、空けておくはずの名前で世界が動き、遊ぶ人の鍵もそこにしまわれます。herald が
  `403 HostNotAllowed` と断るのは、`--public-host` に書いていない名前だけです。
- `wylls-mcp-play` で遊ぶ AI は、サーバーの名前の付いたフォルダ（`~/.wylls-mcp-play/<サーバーのホスト>`）に鍵を置きます。
  MCP サーバーの名前を変えたあとも同じプレイヤーでいるには、`--dir <前のフォルダ>` を付けます。
- 体験版と世界を同じ名前で出すことはしません。体験版は、新しい世界を始めるときに、そのアドレスにあるページの記録（`ps-*`）を
  消します（[体験版の README](../../permutation-gateway/demo/README.md)）。
- **Safari は、1つのドメインの下の名前を全部「1つのサイト」と数えます**（[WebKit の定義][wk-site]）。体験版のことで、Safari の
  ウェブサイトデータの一覧から `<DOMAIN>` を消した人は、World 4 の村の鍵も消してしまいます。逆に、どちらか一方をさわれば、
  Safari を使う日が次に7日たまるまで、両方が残ります。この名前を使い始めるときは、1つ目のことを、ゲームの中の鍵の説明と
  プライバシーのページに書きます。

## 2. 買ってすぐに、1回だけ

1. **アカウント。** Cloudflare の2段階認証を入れます。自動更新は入れたままにします（最初から入っています。4章）。
2. **この名前は自分のものだと GitHub に示します**（[GitHub の手順][gh-verify]）。自分の画像 → **Settings**（リポジトリのでは
   なく、自分の設定）→ **Pages** → **Add a domain** → `<DOMAIN>`。GitHub が TXT の行を見せるので、Cloudflare にそのとおりに
   足します（値の前後の[引用符][cf-txt]は、Cloudflare が自動で付けます）。保存した行を見て、名前の終わりの `<DOMAIN>` が
   二重になっていなければ、**Verify** を押します。行が見えるまで、最長で24時間かかります。あとでこのページに戻ったときは、
   名前の横のメニュー → **Continue verifying** → **Verify** です。**この行は消しません。** そのあとは、GitHub のほかの
   アカウントが `<DOMAIN>` やその1段下の名前でページを出すことはできません。

## 3. 体験版を移す

すいている時間に、できれば公開のお知らせの前に行います。切り替え（手順3）から証明書が出るまで（手順4）、だれも体験版を
始められないからです。

四角の中の行は、1つのターミナルの窓で、初めから順に打ちます。最初の四角で決めた名前を、あとの行が使います。決めていないと、
名前を入れる行と、その名前のために公開する行は、エラーで止まります。行の後ろに説明は付けていません。人が打つ zsh は `# …` を
説明とは見ず、行ごと断るか、その言葉をプログラムに渡してしまうからです。

**手順1：DNS の行。** Cloudflare → そのドメイン → **DNS** → **Records**。全部 **DNS only**（灰色の雲）にします。
名前が [GitHub のアドレス][gh-manage] を指しているときだけ、GitHub は証明書を作ります。

```
<DOMAIN>.      3600  IN  A      185.199.108.153       ; cf_tags=cf-proxied:false
<DOMAIN>.      3600  IN  A      185.199.109.153       ; cf_tags=cf-proxied:false
<DOMAIN>.      3600  IN  A      185.199.110.153       ; cf_tags=cf-proxied:false
<DOMAIN>.      3600  IN  A      185.199.111.153       ; cf_tags=cf-proxied:false
<DOMAIN>.      3600  IN  AAAA   2606:50c0:8000::153   ; cf_tags=cf-proxied:false
<DOMAIN>.      3600  IN  AAAA   2606:50c0:8001::153   ; cf_tags=cf-proxied:false
<DOMAIN>.      3600  IN  AAAA   2606:50c0:8002::153   ; cf_tags=cf-proxied:false
<DOMAIN>.      3600  IN  AAAA   2606:50c0:8003::153   ; cf_tags=cf-proxied:false
www.<DOMAIN>.  3600  IN  CNAME  r0ze998.github.io.    ; cf_tags=cf-proxied:false
```

1行ずつ入れるか、テキストファイルにして **Import and Export** → **Import DNS records** で読み込みます
（[形式][cf-import]。私たちはまだ試していません）。`@` と `www` に、ほかの A・AAAA・CNAME の行を置きません。
**`*`（ワイルドカード）の行は作りません。** 作ると、他人のページが自分たちの名前の下に出ることがある、と GitHub は警告しています。
CAA の行は作らないか、`letsencrypt.org` を許す行にします。

```sh
D=<DOMAIN>
dig +short A "$D"; dig +short AAAA "$D"; dig +short CNAME "www.$D"
```

上の9つの値だけが出ればよいです。

（GitHub のすすめは、DNS の行より先に GitHub に名前を入れることです。あいだに他人が取ることがあるからです。2章の証明が
あればそれは起きません。この順番なら、前のアドレスが、まだ答えない名前へ送ることもありません。）

**手順2：新しい名前のためのファイル。** ここから公開中のページが変わります。先に r0ze の「はい」が要ります。1行目でどの名前の
ために組み立てるかを決め、2行目でそれを GitHub から読み返します。

```sh
gh variable set DEMO_DOMAIN -R r0ze998/wylls --body "${D:?}"
gh variable get DEMO_DOMAIN -R r0ze998/wylls
```

**`<DOMAIN>` と、1文字もちがわずに出ることを見ます。** 名前の形をしていない物は組み立てが断りますが、打ち間違えた名前に、
このあと気づける所はありません。エラーか、ちがう名前が出たら、ここで止めます。次の行が、組み立てて公開します。もう一度名前を
聞いてから公開するのは、名前がなくても公開は成功の印で終わるからです。変数が空なら、今のアドレスのためのファイルができます。

```sh
test "$(gh variable get DEMO_DOMAIN -R r0ze998/wylls)" = "${D:?}" &&
  gh workflow run pages-demo.yml -R r0ze998/wylls --ref main ||
  echo 'STOP: nothing was published'
```

**新しいファイルが出るまで待ちます。** まだ前のアドレスで出ます。そこでも動きます。2026年12月24〜26日は、公開に1分から
1時間49分かかりました。ほとんどが機械の空き待ちです。失敗したときは、公開中のページは前のままです。次の1行目で進み具合を
見ます（新しい公開が並ぶまで、数秒かかります）。2行目で `https://<DOMAIN>/` と出れば、新しいファイルが出ています。

```sh
gh run list -R r0ze998/wylls -w pages-demo.yml -L 1
curl -s https://r0ze998.github.io/wylls/ | grep -o 'og:url" content="[^"]*'
```

（名前を先に入れると、それまで前のファイルが新しい名前で出ます。そこでは、打ち間違えたアドレスを開いた人の画面が、いつまでも
読み込み直しになります。前のファイルの「見つかりません」のページは `/wylls/` へ送りますが、新しい名前にその場所はないからです。）

**手順3：切り替え。** GitHub が、新しい名前で出すようになります。同じファイルを、もう一度公開もします。名前を変えたあとに要るか
どうかは GitHub のページに書いてありませんが、しても害はありません。

```sh
gh api -X PUT repos/r0ze998/wylls/pages -f cname="${D:?}" &&
  gh workflow run pages-demo.yml -R r0ze998/wylls --ref main
```

**手順4：HTTPS。** 証明書は GitHub が自分で取ります。かかる時間は、GitHub のページの1つに[最長1時間][gh-trouble]、
別のページに[最長24時間][gh-manage]とあります。証明書が出て、**さらに**「Enforce HTTPS」を入れるまで、前のアドレスは
`http://` へ送ります。そこでは体験版を始められません（ブラウザは https のページでだけ署名の機能を使わせます。画面にもそう
出ます）。だから、ここが終わるまで席を離れません。1行目を、`approved` と出るまでくり返し、出たら2行目を打ちます。

```sh
gh api repos/r0ze998/wylls/pages --jq '{cname, https_enforced, certificate: .https_certificate.state}'
gh api -X PUT repos/r0ze998/wylls/pages -F https_enforced=true
```

15分たっても進まないときは、Settings → Pages で名前を **Remove** し、もう一度入れて **Save**（[GitHub のすすめ][gh-https]）。

**手順5：確かめる。**

```sh
curl -sI "https://$D/" | head -1
curl -s "https://$D/" | grep -o 'og:url" content="[^"]*'
curl -sI "http://$D/" | grep -i '^location'
curl -sI "https://www.$D/" | grep -i '^location'
curl -sI 'https://r0ze998.github.io/wylls/?seed=7' | grep -iE '^(HTTP|location)'
curl -sI 'https://r0ze998.github.io/wylls/frontier/index.html' | grep -iE '^(HTTP|location)'
```

6つの行から、上から順に、次のように出ればよいです。

1. `200`
2. `https://<DOMAIN>/`（新しいファイル）
3. `https://<DOMAIN>/`
4. `https://<DOMAIN>/`
5. `301` と `https://<DOMAIN>/?seed=7`
6. `301` と `https://<DOMAIN>/frontier/index.html`

そのあと、スマホとパソコンで、音を消して、日本語と英語で開きます。国を選べて、始めるボタンが出ればよいです。
文書のリンクを変えるのは、そのあとです（別のコミット）。

**前のアドレス。** *プロジェクト*のページの前のアドレスが引っ越しのあとどうなるかは、GitHub のページに書いてありません。
2026-12-26 に、自分のドメインを持つ公開のプロジェクトを3つ調べたところ、3つとも前のアドレスから新しい名前へ、場所と `?` 以降を
保ったまま送っていました（301）。だから、広まったリンクはそのまま使えるはずです。私たちのが 404 と答えたときも、新しい
アドレスは動きます。使えないのは前のリンクだけです。直せる所（README、X のプロフィール）を直し、このままにするか戻すかを
r0ze に聞きます。

**遊んでいる人がなくすもの。** ブラウザは、サイトが保存したものをアドレスごとにしまいます。新しいアドレスの体験版は、何もない
状態から始まります：途中の対戦、言語、音と曲の設定。GitHub は、私たちのページが開く前に送ってしまうので、持っていくことは
できません。なくすものは小さいです。途中の対戦は、見本の世界を変える更新のたびにも終わります
（[save.mjs](../../permutation-gateway/demo/src/save.mjs)）。共有の世界の村は、ここにはありません。引っ越しのお知らせに1文で
書きます。

**戻す。** 何分かあとに、体験版は前のアドレスに戻ります。ただし、これは新しく来る人の話です。そのあいだに送られたブラウザは、
戻したあとも新しい名前へ行くことがあります。GitHub の転送は「ずっと」の転送（301）で、いつまでとは書いていないからです。
そのブラウザのキャッシュを消すと直ります。

```sh
gh api -X PUT repos/r0ze998/wylls/pages -F cname=null
gh variable delete DEMO_DOMAIN -R r0ze998/wylls
gh workflow run pages-demo.yml -R r0ze998/wylls --ref main
```

## 4. 名前を持ち続ける

**年ごとの支払いができなかったとき**（Cloudflare の[日程][cf-faq]と[メール][cf-renew]）：Cloudflare は、期限の約30日前から
支払いを試し、更新できないとメールを送ります。期限のあと30日は、名前はそのまま動きます。**31日目に止まります。** 40日目までは
Cloudflare のお知らせのページになり、更新すれば戻ります。41日目からは、取り戻すのに手数料もかかることがあります。71日目からは
戻せず、75日を過ぎると、だれでも買えます。買った人の所には、次のものが行ってしまいます。

- 体験版に来る人みんな。前のアドレスから来る人もです。GitHub は、その名前が入っているかぎり、そこへ送り続けます。
- 世界のアドレスのページ。遊んでいる人のブラウザはそこに鍵をしまっているので、その鍵で署名できてしまいます。
- MCP のアドレスを設定に入れている AI みんなと、その接続用の鍵。

だから、自動更新を入れたままにし、使えるカードを登録し、人が読むメールアドレスにしておきます。わざとやめるときは、先に世界を
閉じ、GitHub から名前を外し（上の「戻す」）、DNS の行を消し、そのあとで期限切れにします。

- **行き先のない DNS の行を残しません。** Pages をやめる、リポジトリを消す、非公開にする（GitHub がページを自動で下ろします）
  ときは、先に行を消します。
- ドメインを持つアカウントは、全部の名前を一度に動かせます。2段階認証を必ず入れ、ほかの人には使わせません。
- この名前からメールは送りません。そのことを TXT の行2つで示しておくと、「運営からのお知らせ」を装ったメールを、確かめる
  メールサービスは受け取りません：`@` に `v=spf1 -all`、`_dmarc` に `v=DMARC1; p=reject`（RFC 7208 の 10.1.2、
  RFC 7489 の 6.3）。

[cf-ssl]: https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/limitations/
[cf-redirect]: https://developers.cloudflare.com/rules/url-forwarding/
[cf-example]: https://developers.cloudflare.com/rules/url-forwarding/examples/redirect-all-different-hostname/
[cf-import]: https://developers.cloudflare.com/dns/manage-dns-records/how-to/import-and-export/
[cf-records]: https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/
[cf-txt]: https://developers.cloudflare.com/dns/manage-dns-records/reference/dns-record-types/#txt
[cf-faq]: https://developers.cloudflare.com/registrar/faq/
[cf-renew]: https://developers.cloudflare.com/registrar/account-options/renew-domains/
[wk-site]: https://webkit.org/tracking-prevention/
[gh-verify]: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages
[gh-manage]: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site
[gh-https]: https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https
[gh-trouble]: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/troubleshooting-custom-domains-and-github-pages
