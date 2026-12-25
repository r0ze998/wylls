# Moving the demo and the devnet world to wylls.xyz (runbook)

Japanese: [DOMAIN-WYLLS-XYZ.ja.md](DOMAIN-WYLLS-XYZ.ja.md).

Owner decision 2026-12-05 13:02–13:03 JST: both public links move to **wylls.xyz** (Cloudflare Registrar).

| What | Today | After |
|---|---|---|
| Walletless demo (GitHub Pages, `r0ze998/wylls`) | `https://r0ze998.github.io/wylls/` | `https://wylls.xyz/` (`www.wylls.xyz` redirects to it) |
| Devnet world (herald `127.0.0.1:41140` behind cloudflared) | `https://<random>.trycloudflare.com/frontier/frontier/` (quick tunnel, new name on each restart) | `https://world.wylls.xyz/frontier/frontier/` (named tunnel, fixed name) |

**Nothing here may run before r0ze has bought wylls.xyz** (r0ze says 「買った」, relayed by Grok). Part D (demo) comes first.
Part T (devnet tunnel) also needs r0ze's one-time browser login to Cloudflare and a **fresh OK** from r0ze for the
cloudflared swap, and it must not run between **01:30 and 03:30 JST**. The two parts are independent: D can be done
and verified days before T.

Facts used below, with their sources:

- GitHub Pages with a custom Actions workflow: "any existing `CNAME` file is ignored and is not required"; the domain is
  set in the repository's Settings → Pages (or the REST API). [GitHub docs: managing a custom domain][gh-manage]
- Apex records: `A` 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153; `AAAA` 2606:50c0:8000::153,
  2606:50c0:8001::153, 2606:50c0:8002::153, 2606:50c0:8003::153; `www` `CNAME` → `r0ze998.github.io` (no repository
  name). With both records, GitHub redirects between apex and www. [gh-manage], [GitHub docs: about custom domains][gh-about]
- HTTPS: a Let's Encrypt certificate after the domain is saved; "Enforce HTTPS" may take up to 24 h to become available.
  Extra `@`/`www` records can stop the certificate. [GitHub docs: HTTPS][gh-https]
- Domain verification (`_github-pages-challenge-r0ze998` TXT) "stops other GitHub users from taking over your custom
  domain". [GitHub docs: verifying][gh-verify]
- Named tunnel commands, `config.yml` with `ingress` and the required final catch-all `http_status:404`, and
  `cloudflared tunnel route dns` "will create a CNAME record pointing to `<UUID>.cfargotunnel.com`". [Cloudflare:
  locally-managed tunnel][cf-local], [Cloudflare: configuration file][cf-config]
- **Not in the docs we read; observed widely, must be checked live:** (1) `https://r0ze998.github.io/wylls/<path>`
  answering `301` to `https://wylls.xyz/<path>` once the project site has a custom domain (the docs only describe a
  user site's domain being inherited by project sites); (2) Cloudflare's orange-cloud proxy in front of GitHub Pages
  stopping GitHub's certificate (so the Pages records stay **DNS only**); (3) a tunnel hostname must be **proxied**.

How the code fits:

- `pages-demo.yml` reads the repository variable `DEMO_DOMAIN`. Empty (today) = the `/wylls/` build for github.io.
  `wylls.xyz` = the build for the root of the domain (`--base /`, link previews at `https://wylls.xyz/`, `dist/CNAME`).
  CI checks both builds on every PR (`walletless-demo` job).
- The herald answers `403 HostNotAllowed` unless `Host` is loopback or a `--public-host` name, and on `/h/ws` a browser
  `Origin` must name an allowed host too (`frontier-node/crates/herald/src/server.rs`, `HostPolicy`). `--public-host`
  takes exact names (comma list, no port, no wildcard). The devnet run passes the name in `~/wylls-devnet-run/public-host`
  (`run-herald.sh` reads it at start, so the herald must restart when it changes). cloudflared forwards the visitor's
  `Host` (`world.wylls.xyz`) unchanged: do **not** set `originRequest.httpHostHeader` (a loopback Host would pass, but
  the browser's `Origin: https://world.wylls.xyz` on the WebSocket would still be refused).
- The health monitor (`ops/devnet-health/bin/health.mjs` in wylls-grok-state; repo copy `scripts/devnet/health.mjs`)
  compares `public-host` with the last `*.trycloudflare.com` name in `logs/devnet-tunnel.log`; a named tunnel prints
  no such name, so the check then just reports `public-host`, and `public.page` / `public.season` fetch
  `https://world.wylls.xyz/…`.

What is lost in the move (browsers keep storage per origin; a server-side redirect runs no page script, so it cannot
be carried over): a demo player's saved demo game and page settings (language, music) on `r0ze998.github.io`, and a
devnet player's page session on the old trycloudflare name (that already happens on every quick-tunnel restart; the
wallet itself is not affected, the player signs in again).

---

## Part D — the demo at https://wylls.xyz/

Who: r0ze (Cloudflare dashboard, GitHub settings) or Grok with r0ze's OK for the GitHub settings. No devnet, no SOL.

### D0. Before

```sh
dig +short NS wylls.xyz          # Cloudflare name servers (Cloudflare Registrar sets them)
gh api repos/r0ze998/wylls/pages --jq '{cname, html_url, https_enforced, build_type}'
# expect: cname null, html_url https://r0ze998.github.io/wylls/, build_type workflow
```

Draft PR "domain-prep" (this runbook's PR) must be merged first or in this step (it is safe to merge before D3: with
`DEMO_DOMAIN` empty the deployed build does not change; only the README/PLAY-DEMO links point at a name that does not
resolve yet).

### D1. Verify the domain for the GitHub account (recommended, prevents takeover)

GitHub → profile **Settings → Pages → Add a domain** → `wylls.xyz` → GitHub shows a TXT record. In Cloudflare →
wylls.xyz → DNS → add it exactly (`TXT`, name `_github-pages-challenge-r0ze998`, the value GitHub shows). Then
**Verify** on GitHub. Keep the TXT record for good.

```sh
dig +short TXT _github-pages-challenge-r0ze998.wylls.xyz
```

### D2. DNS records for Pages (Cloudflare → wylls.xyz → DNS), all **DNS only (grey cloud)**

| Type | Name | Content | Proxy |
|---|---|---|---|
| A | `@` | 185.199.108.153 | DNS only |
| A | `@` | 185.199.109.153 | DNS only |
| A | `@` | 185.199.110.153 | DNS only |
| A | `@` | 185.199.111.153 | DNS only |
| AAAA | `@` | 2606:50c0:8000::153 | DNS only |
| AAAA | `@` | 2606:50c0:8001::153 | DNS only |
| AAAA | `@` | 2606:50c0:8002::153 | DNS only |
| AAAA | `@` | 2606:50c0:8003::153 | DNS only |
| CNAME | `www` | r0ze998.github.io | DNS only |

No other `@` or `www` record (a registrar parking record would block the certificate), no wildcard. If a `CAA`
record exists, it must allow `letsencrypt.org`.

```sh
dig +short A wylls.xyz; dig +short AAAA wylls.xyz; dig +short CNAME www.wylls.xyz
# expect the 4 + 4 GitHub addresses and r0ze998.github.io. (not Cloudflare 104.x / 172.6x addresses = proxy is on)
```

### D3. Switch GitHub Pages (both at once, then build)

```sh
gh variable set DEMO_DOMAIN -R r0ze998/wylls --body wylls.xyz
gh api -X PUT repos/r0ze998/wylls/pages -f cname=wylls.xyz     # = Settings → Pages → Custom domain → Save
gh workflow run pages-demo.yml -R r0ze998/wylls --ref main
gh run watch -R r0ze998/wylls "$(gh run list -R r0ze998/wylls --workflow pages-demo.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
```

Between the second and the last command the old `/wylls/` build is served at `https://wylls.xyz/`: the pages work
(their links are relative) but a missing path's `404.html` points at `/wylls/` (a loop until the new build lands, a
few minutes). The build job's log says `building for https://wylls.xyz/ (base /)`.

### D4. HTTPS

Wait until the certificate is issued (minutes; if nothing after ~15 min: Settings → Pages → Remove the domain, Save
it again). Then tick **Enforce HTTPS** (it may take up to 24 h to be offered).

```sh
gh api repos/r0ze998/wylls/pages --jq '{cname, https_enforced, https_certificate: .https_certificate.state}'
```

### D5. Verify

```sh
curl -sI https://wylls.xyz/ | head -1                                   # 200
curl -s https://wylls.xyz/ | grep -o 'og:url" content="[^"]*'            # og:url" content="https://wylls.xyz/
curl -s https://wylls.xyz/CNAME                                          # wylls.xyz
curl -sI https://wylls.xyz/frontier/index.html | head -1                 # 200
curl -sI http://wylls.xyz/ | grep -i '^location'                         # https://wylls.xyz/ (after Enforce HTTPS)
curl -sI https://www.wylls.xyz/ | grep -i '^location'                    # https://wylls.xyz/
curl -sI https://r0ze998.github.io/wylls/ | grep -iE '^(HTTP|location)'                     # 301 → https://wylls.xyz/
curl -sI https://r0ze998.github.io/wylls/frontier/index.html | grep -iE '^(HTTP|location)'  # 301 → https://wylls.xyz/frontier/index.html
```

Then open `https://wylls.xyz/` in a browser (muted), EN and JA, phone size: pick a nation, the start button shows, no
wallet prompt. Link preview: paste the URL into a link-preview checker or an X draft (do not post).

**If the old address does not redirect** (the last two `curl` lines answer `404`): the project site cannot redirect
by itself. Fallback, needs a new owner decision (a new public repository): a user site `r0ze998/r0ze998.github.io`
whose `wylls/index.html` and `404.html` hold

```html
<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex">
<script>location.replace('https://wylls.xyz' + location.pathname.replace(/^\/wylls(?=\/|$)/, '') + location.search + location.hash)</script>
<p><a href="https://wylls.xyz/">Wylls has moved to https://wylls.xyz/</a></p>
```

### D6. Rollback (demo)

```sh
gh api -X PUT repos/r0ze998/wylls/pages -F cname=null        # -F sends JSON null: no custom domain
gh variable delete DEMO_DOMAIN -R r0ze998/wylls
gh workflow run pages-demo.yml -R r0ze998/wylls --ref main      # the /wylls/ build again
```

(Or Settings → Pages → Custom domain → Remove.) The DNS records can stay. README/PLAY-DEMO then name a host that
does not serve the demo: revert their lines in a PR.

---

## Part T — the devnet world at https://world.wylls.xyz/

Who: Grok, with r0ze present for T1. **Needs a fresh OK from r0ze for T4–T6**, outside 01:30–03:30 JST. Nothing in
this part spends SOL or touches the program, keeper, gateway or world-goals. Never kill by pattern; stop only the PIDs
listed in step T0 (re-read them from `ps`, they change on every restart). The current quick tunnel is cloudflared
**pid 4476** (started 07:22 JST 12-05; check it is still that process before touching it).

### T0. Read the live state (read-only)

```sh
date; ps -o pid,ppid,lstart,command -p 4476
pgrep -lf frontier-herald; cat ~/wylls-devnet-run/public-host
L=~/Projects/wylls-grok-state/logs/devnet-tunnel.log; tail -3 "$L"
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:41140/h/season       # 200
which cloudflared; cloudflared --version
```

Read `~/wylls-devnet-run/run-tunnel.sh` and `run-herald.sh` (read only) to confirm how the tunnel is started and how
the herald gets `--public-host` (from `public-host`, per the tunnel restarts of 11-25 and 12-05).

### T1. One-time login (r0ze, in r0ze's browser)

```sh
cloudflared tunnel login        # opens the browser; choose the zone wylls.xyz; writes ~/.cloudflared/cert.pem
```

`cert.pem` lets its holder manage tunnels and DNS for the zone: it is a secret (never print, copy or commit it).

### T2. Create the tunnel and its DNS name

```sh
cloudflared tunnel create wylls-world          # writes ~/.cloudflared/<UUID>.json (the tunnel's secret)
cloudflared tunnel list                         # note the UUID
cloudflared tunnel route dns wylls-world world.wylls.xyz   # proxied CNAME world → <UUID>.cfargotunnel.com
dig +short world.wylls.xyz                      # Cloudflare addresses (proxied)
```

Check in Cloudflare → DNS that `world` is a `CNAME` to `<UUID>.cfargotunnel.com` with the orange cloud (proxied).

### T3. Config file (`~/.cloudflared/wylls-world.yml`; replace `<UUID>`)

```yaml
tunnel: <UUID>
credentials-file: /Users/r0ze/.cloudflared/<UUID>.json
ingress:
  - hostname: world.wylls.xyz
    service: http://127.0.0.1:41140
  - service: http_status:404
```

```sh
chmod 600 ~/.cloudflared/*.json ~/.cloudflared/wylls-world.yml
cloudflared tunnel --config ~/.cloudflared/wylls-world.yml ingress validate
cloudflared tunnel --config ~/.cloudflared/wylls-world.yml ingress rule https://world.wylls.xyz/h/season   # rule 0
```

A run script next to the quick one, same supervisor style and the same log file (so the health monitor reads it):
`~/wylls-devnet-run/run-tunnel-named.sh`, a copy of `run-tunnel.sh` whose cloudflared line is
`cloudflared tunnel --config ~/.cloudflared/wylls-world.yml run wylls-world`. Do not install a launchd service
(`cloudflared service install`) without asking r0ze.

### T4. Start the named tunnel beside the quick one (r0ze's fresh OK from here on)

```sh
N=$(wc -l < "$L")
cd ~/wylls-devnet-run && nohup ./run-tunnel-named.sh >/dev/null 2>&1 &
echo $! > ~/Projects/wylls-grok-state/logs/devnet-tunnel-named.pid      # the supervisor's PID: the only one you may stop
sleep 10; tail -n +$((N+1)) "$L" | grep -m1 'Registered tunnel connection'
curl -s https://world.wylls.xyz/h/season       # {"ok":false,"code":"HostNotAllowed"} (403) = the tunnel reaches the herald
```

Players are still on the quick tunnel; nothing has changed for them yet.

### T5. Switch the herald's host to world.wylls.xyz

```sh
cp -p ~/wylls-devnet-run/public-host ~/wylls-devnet-run/public-host.bak-quick-$(date +%Y%m%d%H%M)
print -r -- world.wylls.xyz > ~/wylls-devnet-run/public-host
```

Restart the herald exactly as in the tunnel restart of 12-05 (`inbox/2026-12-05-0208-tunnel4-prep.md` step 4: stop
the supervisor PID, `kill -INT` the child so it writes `herald-3/herald.ckpt`, wait ≤ 10 s, `kill -TERM` only if it
is still alive and the checkpoint is fresh, start `./run-herald.sh` again). Expect the herald log to list the Host
allow-list with `world.wylls.xyz`.

From the restart on, the quick tunnel's name answers `403 HostNotAllowed`: the switch is one herald restart.
(The herald also accepts a comma list, `quick-name,world.wylls.xyz`, which would keep both names for a while, but the
health monitor's `tunnel.host` / `public.*` checks expect one name in `public-host`.)

### T6. Verify, then stop the quick tunnel

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://world.wylls.xyz/frontier/frontier/     # 200
curl -s -o /dev/null -w '%{http_code}\n' https://world.wylls.xyz/h/season               # 200
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:41140/h/season                 # 200
cd ~/Projects/wylls-grok-state && /opt/homebrew/opt/node@20/bin/node ops/devnet-health/bin/health.mjs   # tunnel.host world.wylls.xyz, public.* OK
```

Open `https://world.wylls.xyz/frontier/frontier/` in a muted browser: the title page and the six nations; the live
socket connects (no `OriginNotAllowed` in the herald log). Then stop the quick tunnel: its supervisor and
cloudflared **pid 4476** only (check `ps -o command -p 4476` still says `cloudflared tunnel --url …` first). Update
whatever restarts the stack after a reboot to use `run-tunnel-named.sh`.

Afterwards: `gh variable set DEMO_LIVE_URL -R r0ze998/wylls --body https://world.wylls.xyz/frontier/frontier/` and
re-run `pages-demo.yml` (the demo's "live world" link), merge the PLAY-DEVNET address change (the domain-prep PR's
"step T" commit, or its follow-up), and tell players the new fixed address.

### T7. Rollback (devnet)

- Before T5: stop the named tunnel's supervisor (saved PID) and its cloudflared child; nothing else changed.
- After T5, quick tunnel still running: restore `public-host` from the backup and restart the herald the same way;
  the old quick URL works again. Then stop the named tunnel.
- After T6 (quick tunnel stopped): start `./run-tunnel.sh` again (a NEW trycloudflare name), write that name into
  `public-host`, restart the herald (the 12-05 tunnel restart, `inbox/2026-12-05-0208-tunnel4-prep.md`).
- Removing the tunnel for good: `cloudflared tunnel delete wylls-world` and delete the `world` DNS record.

[gh-manage]: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site
[gh-about]: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages
[gh-https]: https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https
[gh-verify]: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages
[cf-local]: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/get-started/create-local-tunnel/
[cf-config]: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/configure-tunnels/local-management/configuration-file/
