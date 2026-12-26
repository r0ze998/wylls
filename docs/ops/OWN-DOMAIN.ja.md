# 自分たちのドメイン：どの名前で何を出すか、体験版をどう移すか

運営用です。English: [OWN-DOMAIN.md](OWN-DOMAIN.md)。2026-12-26 に、最後に挙げた公式のページを読んで書きました。

**ドメインを買い、その手順に r0ze が「はい」と言うまで、ここにあることは何も実行しません。** `<DOMAIN>` がその名前です。
自分たちの物になるまで、`main` の手順書には名前を書きません。まだ誰のものでもない名前は、誰でも買えるからです。

ここにあるのは、名前の決め方と、体験版の引っ越しだけです。共有の世界と MCP サーバーはトンネルで外に出すので、別の手順書が
あります：`scripts/devnet/production/bootstrap/README.md` の手順2（サーバーの作業と一緒に入ります）と、ひな形
[cloudflared.yml.example](../../scripts/devnet/production/edge/cloudflared.yml.example)。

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
使うと、前の世界の村を開けるページがなくなります。世界ごとに名前を分ければ、2つの世界を並べて動かせます。

- ドメインの前に付けるのは1段だけです（`world4.<DOMAIN>` はよい、`4.world.<DOMAIN>` はだめ）。Cloudflare の無料の証明書は、
  ドメインと[その1段下まで][cf-ssl]です。
- `world.<DOMAIN>` は送るだけにします（307 の転送。「ずっと」の転送にはしません。ブラウザが覚えてしまうからです）。ここで
  ゲームを出すと、鍵がこの名前にしまわれてしまいます。Cloudflare の [Single Redirect][cf-redirect]（無料の契約で10個まで）で
  作り、行き先のない **Proxied** の行（[`192.0.2.0`][cf-records]）が1つ要ります。いつでも足せます。間違えて世界そのものに
  向けたときは、すぐわかります：herald は、`--public-host` にない名前には `403 HostNotAllowed` と答えます。
- `wylls-mcp-play` で遊ぶ AI は、サーバーの名前の付いたフォルダ（`~/.wylls-mcp-play/<サーバーのホスト>`）に鍵を置きます。
  MCP サーバーの名前を変えたあとも同じプレイヤーでいるには、`--dir <前のフォルダ>` を付けます。
- 体験版と世界を同じ名前で出すことはしません。体験版は、新しい世界を始めるときに、そのアドレスにあるページの記録（`ps-*`）を
  消します（[体験版の README](../../permutation-gateway/demo/README.md)）。

## 2. 買ってすぐに、1回だけ

1. **アカウント。** Cloudflare の2段階認証を入れます。自動更新は入れたままにします（最初から入っています。4章）。
2. **この名前は自分のものだと GitHub に示します**（[GitHub の手順][gh-verify]）。自分の画像 → **Settings**（リポジトリのでは
   なく、自分の設定）→ **Pages** → **Add a domain** → `<DOMAIN>`。GitHub が TXT の行を見せるので、Cloudflare にそのとおりに
   足します（値の前後の[引用符][cf-txt]は、Cloudflare が自動で付けます）。保存した行を見て、名前の終わりの `<DOMAIN>` が
   二重になっていなければ、**Verify** を押します。行が見えるまで、最長で24時間かかります。あとでこのページに戻ったときは、
   名前の横のメニュー → **Continue verifying** → **Verify** です。**この行は消しません。** そのあとは、GitHub のほかの
   アカウントが `<DOMAIN>` やその1段下の名前でページを出すことはできません。

## 3. 体験版を移す

すいている時間に、できれば公開のお知らせの前に行います。証明書が出るまで（手順3）、だれも体験版を始められないからです。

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
dig +short A "$D"; dig +short AAAA "$D"; dig +short CNAME "www.$D"   # 上の9つの値だけが出る
```

（GitHub のすすめは、DNS の行より先に GitHub に名前を入れることです。あいだに他人が取ることがあるからです。2章の証明が
あればそれは起きません。この順番なら、前のアドレスが、まだ答えない名前へ送ることもありません。）

**手順2：切り替え。** 公開中のページが変わります。先に r0ze の「はい」が要ります。

```sh
gh variable set DEMO_DOMAIN -R r0ze998/wylls --body "$D"        # どの名前のために組み立てるか（pages-demo.yml）
gh api -X PUT repos/r0ze998/wylls/pages -f cname="$D"           # GitHub がどの名前で出すか
gh workflow run pages-demo.yml -R r0ze998/wylls --ref main      # 組み立てて公開する
```

新しい組み立てが出るまでは、前のファイルが新しい名前で出ます。動きます。打ち間違えたアドレスの行き先がないだけです。

**手順3：HTTPS。** 証明書は GitHub が自分で取ります。かかる時間は、GitHub のページの1つに[最長1時間][gh-trouble]、
別のページに[最長24時間][gh-manage]とあります。証明書が出て、**さらに**「Enforce HTTPS」を入れるまで、前のアドレスは
`http://` へ送ります。そこでは体験版を始められません（ブラウザは https のページでだけ署名の機能を使わせます。画面にもそう
出ます）。だから、ここが終わるまで席を離れません。

```sh
gh api repos/r0ze998/wylls/pages --jq '{cname, https_enforced, certificate: .https_certificate.state}'   # "approved" を待つ
gh api -X PUT repos/r0ze998/wylls/pages -F https_enforced=true
```

15分たっても進まないときは、Settings → Pages で名前を **Remove** し、もう一度入れて **Save**（[GitHub のすすめ][gh-https]）。

**手順4：確かめる。**

```sh
curl -sI "https://$D/" | head -1                                                        # 200
curl -s  "https://$D/" | grep -o 'og:url" content="[^"]*'                               # https://<DOMAIN>/（新しい組み立て）
curl -sI "http://$D/"      | grep -i '^location'                                        # https://<DOMAIN>/
curl -sI "https://www.$D/" | grep -i '^location'                                        # https://<DOMAIN>/
curl -sI 'https://r0ze998.github.io/wylls/?seed=7'              | grep -iE '^(HTTP|location)'   # 301、https://<DOMAIN>/?seed=7
curl -sI 'https://r0ze998.github.io/wylls/frontier/index.html'  | grep -iE '^(HTTP|location)'   # 301、<DOMAIN> の同じ場所
```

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
[cf-import]: https://developers.cloudflare.com/dns/manage-dns-records/how-to/import-and-export/
[cf-records]: https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/
[cf-txt]: https://developers.cloudflare.com/dns/manage-dns-records/reference/dns-record-types/#txt
[cf-faq]: https://developers.cloudflare.com/registrar/faq/
[cf-renew]: https://developers.cloudflare.com/registrar/account-options/renew-domains/
[gh-verify]: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages
[gh-manage]: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site
[gh-https]: https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https
[gh-trouble]: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/troubleshooting-custom-domains-and-github-pages
