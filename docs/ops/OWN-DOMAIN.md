# A domain of our own: which name serves what, and how the demo moves to it

For the operator. Japanese: [OWN-DOMAIN.ja.md](OWN-DOMAIN.ja.md). Written on 2026-12-26 from the pages linked at the end.

**Nothing here runs before the domain is bought and r0ze has said yes to that step.** `<DOMAIN>` stands for it. No guide on
`main` names it until it is ours: a name nobody owns can be registered by anyone.

This guide holds the names and the demo's move. The shared world and the MCP server are reached through a tunnel and have a
guide of their own: step 2 of `scripts/devnet/production/bootstrap/README.md` (it comes with the server work) and the template
[cloudflared.yml.example](../../scripts/devnet/production/edge/cloudflared.yml.example). Where they ask for the world's
host, the answer is `world4.<DOMAIN>`, although the template's placeholder begins with `world.` (§1 says why).

## 1. The names

| Name | What is there | Can it change later? |
|---|---|---|
| `<DOMAIN>`; `www.<DOMAIN>` leads to it | the demo, on GitHub Pages | yes: a match in progress is lost (§3) |
| `world4.<DOMAIN>` | World 4's page. Another world gets a name with its own number | **no**, once the first player without a wallet has started there |
| `world.<DOMAIN>` | only a redirect to the world that is open now | the link stays; where it leads changes with the world |
| `mcp.<DOMAIN>` | the MCP server of the world that is open now | yes: whoever runs an AI changes its settings; the key is a file on their own disk |

**A world keeps its name as long as it runs, and no other world ever gets it.** The key of a player without a wallet is made
by the browser and kept under the page's address; a page at another address cannot find it (`browserKeyScope` in
[fbrowserkey.mjs](../../permutation-server/web/frontier/fbrowserkey.mjs)). If the next world took over the name, there would
be no page left at which the old world's villages can be opened. With a name for each world, both can run side by side. For
AI players that takes one thing more: `mcp.<DOMAIN>` leads to one world only. If the old world goes on when that name moves to
the next one, its MCP server gets a name with its number on the same day (`mcp4.<DOMAIN>`), or its AI players have no way in.

- One part in front of the domain, never two (`world4.<DOMAIN>`, not `4.world.<DOMAIN>`): Cloudflare's free certificate covers
  the domain and [one level below it][cf-ssl].
- `world.<DOMAIN>` only redirects and never shows the game itself, or keys would be kept under it. It is a
  [Single Redirect][cf-redirect] at Cloudflare (the free plan has 10), as in [Cloudflare's example][cf-example]: request URL
  `http*://world.<DOMAIN>/*`, target URL `https://world4.<DOMAIN>/${2}`, status code 307 (never a permanent one: a browser
  would remember it), "Preserve query string" on. With a fixed target instead, the path and everything after `?` are lost. It
  needs a **proxied** record of its own that leads nowhere ([`192.0.2.0`][cf-records]) and can be added at any time.
- **`world.<DOMAIN>` is for links that people click, and for nothing else.** Every setting and every program names
  `world4.<DOMAIN>`. Our AI bridge, the starter bot and the MCP server refuse a redirect (whoever runs the bridge sees only
  `fetch failed`), and a WebSocket does not follow one.
- **Nothing stops a mix-up of the two.** The installer takes `world.<DOMAIN>` as the world's host without a word; the world
  then runs at the name that has to stay free, and its players' keys are kept there. A herald answers `403 HostNotAllowed` only
  to a name that is missing from its `--public-host`.
- An AI that plays through `wylls-mcp-play` keeps its key in a folder named after the server (`~/.wylls-mcp-play/<server host>`).
  After a change of the MCP server's name it stays the same player only with `--dir <the old folder>`.
- The demo and a world never share a name: the demo clears the page's own entries (`ps-*`) under its address when it starts a
  fresh world ([demo README](../../permutation-gateway/demo/README.md)).
- **Safari counts all names under one domain as one website** ([WebKit's definition][wk-site]). Whoever removes `<DOMAIN>` from
  Safari's list of website data because of the demo also removes the key of a World 4 village. The other way round, a tap in
  either of the two keeps both for the next seven days in which Safari is used. When the names go into use, the game's note on
  the key and the privacy page have to say the first of these.

## 2. Once, right after the purchase

1. **The account.** Two-factor sign-in at Cloudflare; auto-renew stays on (it is on from the start; §4).
2. **Prove the name to GitHub** ([GitHub's steps][gh-verify]). Your picture → **Settings** (your own, not the repository's) →
   **Pages** → **Add a domain** → `<DOMAIN>`. GitHub shows a TXT record; add it at Cloudflare exactly as shown (Cloudflare puts
   the [quotation marks][cf-txt] round the value by itself) and look at the saved line: its name ends in `<DOMAIN>` once, not
   twice. Then press **Verify**. The record may need up to 24 hours to be seen; when you come back to the page, open the menu
   beside the name → **Continue verifying** → **Verify**. **Never delete that record.** From then on no other GitHub account can
   publish at `<DOMAIN>` or at a name directly below it.

## 3. Moving the demo

Choose a quiet hour, best before the launch is announced: from the switch (step 3) until the certificate is there (step 4)
nobody can start the demo.

The blocks are for one terminal window, from the first to the last: the first one sets the name that the others use. Without it,
the lines that enter the name or publish for it stop with an error. The blocks carry no remarks behind the commands, because a
zsh in which somebody types does not know `# …` as a remark: it refuses the line or hands the words to the program.

**Step 1: the records.** Cloudflare → the domain → **DNS** → **Records**. All of them **DNS only** (grey cloud): GitHub makes
the certificate only while the name leads to [GitHub's own addresses][gh-manage].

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

Type them in one by one, or save them as a text file and use **Import and Export** → **Import DNS records**
([the format][cf-import]; not tried by us). No other A, AAAA or CNAME record may stand on `@` or `www`. **No wildcard record
(`*`)**: with one, GitHub warns, somebody else's site can appear under a name of ours. No CAA record, or one that allows
`letsencrypt.org`.

```sh
D=<DOMAIN>
dig +short A "$D"; dig +short AAAA "$D"; dig +short CNAME "www.$D"
```

It must print the nine values above and nothing else.

(GitHub's own advice is to enter the name there before the records are made, because somebody else could take it in between.
The proof of §2 rules that out, and in this order the old address never leads to a name that does not answer yet.)

**Step 2: the files for the new name.** From here on the public site changes: r0ze's yes comes first. The first line says what
the files are built for, the second reads it back from GitHub.

```sh
gh variable set DEMO_DOMAIN -R r0ze998/wylls --body "${D:?}"
gh variable get DEMO_DOMAIN -R r0ze998/wylls
```

**It has to print `<DOMAIN>`, right to the letter.** The build refuses what is not a host name, but nothing after this notices a
mistyped one. If it prints an error or another name, stop here. The next lines build the files and publish them. They ask for
the name once more, because a publish without it ends green as well: an empty variable means the files for today's address.

```sh
test "$(gh variable get DEMO_DOMAIN -R r0ze998/wylls)" = "${D:?}" &&
  gh workflow run pages-demo.yml -R r0ze998/wylls --ref main ||
  echo 'STOP: nothing was published'
```

**Wait until the new files are out**, still at the old address, where they work too. From 24 to 26 December 2026 publishing
took between one minute and 1 hour 49 minutes, nearly all of it waiting for a machine. If the run fails, the public site stays
as it was. The first line shows how far it is (a new run needs some seconds to appear there). The files are out when the second
prints `https://<DOMAIN>/`.

```sh
gh run list -R r0ze998/wylls -w pages-demo.yml -L 1
curl -s https://r0ze998.github.io/wylls/ | grep -o 'og:url" content="[^"]*'
```

(With the name first, the old files would stand at the new name until then, and there every mistyped path reloads without end:
their "not found" page leads to `/wylls/`, which does not exist there.)

**Step 3: the switch.** GitHub now serves the site at the new name, and the same files are published once more. GitHub's pages do
not say whether that is needed after a change of the name; it harms nothing.

```sh
gh api -X PUT repos/r0ze998/wylls/pages -f cname="${D:?}" &&
  gh workflow run pages-demo.yml -R r0ze998/wylls --ref main
```

**Step 4: HTTPS.** GitHub gets the certificate by itself. Its pages say [up to an hour][gh-trouble] in one place and
[up to 24 hours][gh-manage] in another. Until it is there **and** "Enforce HTTPS" is on, the old address sends visitors to
`http://`, and there the demo cannot start (a browser offers its signing function only on https pages; the page says so). So
stay until this is done. Repeat the first line until it says `approved`, then run the second:

```sh
gh api repos/r0ze998/wylls/pages --jq '{cname, https_enforced, certificate: .https_certificate.state}'
gh api -X PUT repos/r0ze998/wylls/pages -F https_enforced=true
```

Nothing moves for a quarter of an hour? Settings → Pages → **Remove** the name, type it in again, **Save**
([GitHub's advice][gh-https]).

**Step 5: check.**

```sh
curl -sI "https://$D/" | head -1
curl -s "https://$D/" | grep -o 'og:url" content="[^"]*'
curl -sI "http://$D/" | grep -i '^location'
curl -sI "https://www.$D/" | grep -i '^location'
curl -sI 'https://r0ze998.github.io/wylls/?seed=7' | grep -iE '^(HTTP|location)'
curl -sI 'https://r0ze998.github.io/wylls/frontier/index.html' | grep -iE '^(HTTP|location)'
```

What the six lines must print, in this order:

1. `200`
2. `https://<DOMAIN>/`, the new files
3. `https://<DOMAIN>/`
4. `https://<DOMAIN>/`
5. `301` and `https://<DOMAIN>/?seed=7`
6. `301` and `https://<DOMAIN>/frontier/index.html`

Then open it on a phone and on a desktop, sound off, in both languages: a nation can be picked and the start button is there.
Only now do the links in the documents change (a commit of its own).

**The old address.** GitHub's pages do not say what the old address of a *project* site does after such a move. On 2026-12-26
three public project sites with a domain of their own all forwarded theirs (301), path and query kept, so links people have
shared should go on working. If ours answers 404 instead, the new address works all the same and the old links are dead: correct
the ones we control (README, the X profile), and ask r0ze whether to stay or to go back.

**What players lose.** A browser keeps what a site saved under the site's address, so at the new one the demo starts empty: a
match in progress, the language, the sound and music settings. GitHub forwards before any page of ours is loaded, so nothing
can be carried over. It is little: a saved match also ends with every update that changes the sample world
([save.mjs](../../permutation-gateway/demo/src/save.mjs)), and no village of a shared world lies there. Say it in one sentence
where the move is announced.

**Back.** The demo is at its old address again some minutes later, for whoever comes new. A browser that was forwarded
meanwhile may go on to the new name: GitHub's forward is a permanent one (301) and names no end. Clearing that browser's cache
helps.

```sh
gh api -X PUT repos/r0ze998/wylls/pages -F cname=null
gh variable delete DEMO_DOMAIN -R r0ze998/wylls
gh workflow run pages-demo.yml -R r0ze998/wylls --ref main
```

## 4. Keeping the name

**If the yearly payment is missed** (Cloudflare's [calendar][cf-faq] and [mails][cf-renew]): it tries from about 30 days before
the end and writes when a renewal fails. After the end, the name works for another 30 days. **On day 31 it stops**: until day 40
it shows a page of Cloudflare's, and a renewal brings it back. From day 41 getting it back may cost a restore fee as well, from
day 71 there is no way back, and after day 75 anybody can register it. The new owner would get

- every visitor of the demo, also those of the old address: GitHub forwards for as long as the name is entered there;
- a page at a world's address, where the browsers of its players keep their keys: it could sign with them;
- every AI that has the MCP address in its settings, with its access key.

So: auto-renew on, a card that is valid, an e-mail address that somebody reads. Is the name ever given up on purpose? Close the
worlds first, take the name out of GitHub ("Back" above), delete the records, and only then let it run out.

- **No record without a site behind it.** Before Pages is switched off, or the repository is deleted or made private (GitHub
  then takes the site down by itself), the records go first.
- The account that holds the domain can move every name at once. Whoever has it needs the two-factor sign-in, and nobody else
  needs the account.
- We send no mail from this name. Two TXT records tell the mail services so, and a forged "message from the operator" is then
  refused by those that check: `@` = `v=spf1 -all` and `_dmarc` = `v=DMARC1; p=reject` (RFC 7208 §10.1.2, RFC 7489 §6.3).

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
