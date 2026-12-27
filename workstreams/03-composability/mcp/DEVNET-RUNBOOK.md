# ③ Public MCP server on DEVNET — runbook

2026-12-07 (mcp-devnet). Owner OK: r0ze 2026-12-07 18:55 ("public MCP server for devnet (item 3): OK on devnet; named
tunnel only for this devnet MCP; report the URL before announcing it anywhere"). Policy, threat model and the owner's
earlier decisions (MCP-1..11): PUBLIC-EXPOSURE.md. Code wins over this text.

*(2026-12-23: §0–§6 describe World 3's deployment, which is unchanged. World 4's — reads without a key, nine more read
tools, play through the sponsored relay, each by its own env line — is §7.)*

## 0. What runs

```
MCP client (Claude, ChatGPT, an agent) ──https──▶ Cloudflare tunnel ──▶ 127.0.0.1:<port>  bin/wylls-mcp-public.mjs
                                                   (only /public/mcp)          │  keys only, 6 read tools, pinned to World 3
                                                                               └──http──▶ 127.0.0.1:41140  devnet herald (/h/*)
```

- **Read only.** The public server has six tools, all reads of the public herald: `get_world_season`, `get_standings`,
  `get_nations`, `get_sieges`, `get_season_final`, `get_public_holding` (`src/public-tools.mjs`). It has no write tool,
  no wallet, no relay, no key of any player, and no setting turns one on.
- **Write tools stay disabled on devnet.** The only acting MCP tool in the repository, `send_caravan`, lives on the owner
  server (`bin/wylls-mcp.mjs`), which is not part of this deployment, and the relay refuses its agent wallet off
  localnet (`permutation-gateway/src/frontier/config.mjs`). A future write path must go through the item-25 sponsored
  caps (operator-paid, per-day caps: draft #554, not merged); nothing in this runbook enables one.
- **Pinned to one world.** `WYLLS_MCP_PUBLIC_EXPECT_PROGRAM/_CLUSTER/_WORLD`: the server starts only when the herald's
  `/h/season` is devnet World 3 (program `GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr`, world id 3), and every tool answers
  `WrongWorld` while the herald serves anything else.
- **Keys only** (MCP-4/5): operator-issued, `--kind` and `--operator` required on devnet, 30-day default expiry,
  revocable live. Anonymous access is refused by the start script.
- **Limits** (MCP-8, defaults kept): per key 30 at once then 1/s and 5,000 units/UTC day; whole server 200 at once then
  50/s; answers ≤ 64 KB; bodies ≤ 16 KB.
- **Audit** (MCP-6): one JSON line per request, no tokens/bodies/arguments/raw addresses; addresses as salted hashes
  (salt fixed per world, in a 0600 file beside the log); lines older than 14 days dropped.
- **No fog** (Q-MCP2-3): everything served is public chain data that the herald serves to anyone already.

Files: `deploy/devnet/run-devnet-mcp.sh` (supervisor + the owner's devnet policy), `deploy/devnet/devnet-mcp.env.example`,
`deploy/devnet/run-devnet-mcp-tunnel.sh` (named tunnel; quick tunnel for smoke tests), `deploy/devnet/cloudflared-mcp.yml.example`,
`e2e/devnet-smoke.mjs` (17 read-only checks against a running server, loopback or https).

## 1. One-time setup

1. A directory outside every repository, e.g. `~/wylls-devnet-mcp` (mode 0700). Never inside `~/wylls-devnet-run`
   (the devnet services' own directory) and never in git.
2. In the checkout the server runs from: `cd workstreams/03-composability/mcp && npm ci` (the MCP SDK; 26 MB).
3. `cp deploy/devnet/devnet-mcp.env.example ~/wylls-devnet-mcp/devnet-mcp.env` and edit the `EDIT` lines: port (check it
   is free: `lsof -nP -iTCP:<port> -sTCP:LISTEN`), the https origin (the tunnel host, §3), the key file and the audit path.
4. Check the herald is World 3: `curl -s http://127.0.0.1:41140/h/season | head -c 200` answers (the start check reads
   program/cluster/world itself).
5. `deploy/devnet/run-devnet-mcp.sh ~/wylls-devnet-mcp/devnet-mcp.env --check` → "is a valid devnet setting".

## 2. Keys (who may call)

```
umask 077
node bin/wylls-mcp-key.mjs add --file ~/wylls-devnet-mcp/keys.json --label "<who>" --kind ai|human|service --operator "<who runs it>" [--days 30] [--tools a,b] [--rate 30/1] [--per-day 5000] > <token file>
node bin/wylls-mcp-key.mjs list   --file ~/wylls-devnet-mcp/keys.json
node bin/wylls-mcp-key.mjs revoke --file ~/wylls-devnet-mcp/keys.json --id <16 hex>     # live, no restart (~5 s)
```

The token is printed once on stdout — redirect it to a 0600 file and hand it to its holder over a private channel;
never paste it in a log, a PR, an issue or a chat. The key file holds hashes only (mode 0600; the start script refuses
another mode). A client configures `Authorization: Bearer <token>` on `https://<host>/public/mcp`.

## 3. The tunnel

**Production: a named tunnel** (stable host). Needs r0ze's Cloudflare account and a domain on it (`Q-MCPD-1`):

```
cloudflared tunnel login                                    # r0ze, in a browser → ~/.cloudflared/cert.pem
cloudflared tunnel create wylls-devnet-mcp                  # → ~/.cloudflared/<uuid>.json  (a credential: never print/commit)
cloudflared tunnel route dns wylls-devnet-mcp mcp.<domain>
cp deploy/devnet/cloudflared-mcp.yml.example ~/wylls-devnet-mcp/cloudflared-mcp.yml   # fill uuid, credentials path, host, port
nohup deploy/devnet/run-devnet-mcp-tunnel.sh named ~/wylls-devnet-mcp/cloudflared-mcp.yml ~/wylls-devnet-mcp > /dev/null 2>&1 &
```

The script refuses a config that still has `CHANGE-ME`, lacks the `^/public/mcp$` path rule or the catch-all 404, or
whose credentials file is missing, and runs `cloudflared … ingress validate` first. Only `/public/mcp` reaches the Mac.

**Smoke tests only: a quick tunnel** (`run-devnet-mcp-tunnel.sh quick <port> <state dir>`): a random
`*.trycloudflare.com` host, new on every start, written to `<state dir>/quick-url`. Start it first, then the server with
that URL as `WYLLS_MCP_PUBLIC_ORIGIN`. trycloudflare can refuse a new tunnel (HTTP 429, seen 2026-12-07 19:35; the
second try a minute later worked): the script then exits without a URL.

**Before anyone announces any URL** (a page, a post, a README, a message to a tester): write it to r0ze's inbox
(`~/Projects/wylls-grok-state/inbox/<date>-<time>-mcp-devnet-url.md`) and wait for the OK (owner rule 2026-12-07).

## 4. Start, check, stop

```
nohup deploy/devnet/run-devnet-mcp.sh ~/wylls-devnet-mcp/devnet-mcp.env > /dev/null 2>&1 &
cat ~/wylls-devnet-mcp/supervisor.pid ~/wylls-devnet-mcp/server.pid
tail ~/wylls-devnet-mcp/mcp.log        # "world pin: programId, cluster, season match (cluster devnet, world 3)", "listening on …"
node e2e/devnet-smoke.mjs --url https://<host> --token-file <a smoke key's token file> \
     --expect-program GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr --expect-cluster devnet    # 17 pass, 0 fail
```

Stop: `kill -TERM <supervisor.pid>` (it stops the server and removes both pid files) — after checking with
`ps -o lstart=,command= -p <pid>` that the pid is still this script (never kill by name or pattern). The tunnel the
same way: `kill -TERM` the `run-devnet-mcp-tunnel.sh` pid saved at launch (`$!`); it stops cloudflared and removes
`tunnel.pid`.

The supervisor restarts the server after an exit (10 s, doubling to 5 min while it keeps exiting within 5 min). Exit
code 2 at start = a setting, the pin (another world) or the herald not answering within 10 s — read `mcp.log`.

## 5. Daily operation

- **Read the audit log** (MCP-8: keep the defaults, read the log): per key, calls and refusals —
  `python3 -c 'import json,collections,sys; c=collections.Counter((r.get("who",{}).get("id"),r.get("outcome")) for r in map(json.loads,open(sys.argv[1]))); print(c.most_common(20))' ~/wylls-devnet-mcp/audit.jsonl`
  A line with `route: "(summary)"` stands for requests over the log's line budget: `leftOut` of them, by outcome, and the
  callers that sent most (PUBLIC-EXPOSURE.md §6). Add its numbers to the counts.
- **429s** for a key: its own rate; `reason: "global"`: the whole server (raise nothing before reading who).
- **An office, a school or an event says that its AIs are told to wait all the time**: they share one address. The limits stay;
  the address is listed (r0ze, 2026-12-26). Ask for the public address of their connection (the log cannot tell you: it holds
  salted hashes only) and add one line to the file of `WYLLS_MCP_PUBLIC_SHARED_RANGES`, with who it is and until when:
  `203.0.113.7   # <who>, until <date>`. No restart: within a minute of the next request `mcp.log` says
  `shared addresses: the list was read, <n> ranges`, or which line it left out. Take the line out when the date is over; when
  it was the last one, leave a comment line in the file. This is for reads: how many it carries, and why it lets no more people
  *enter* the world, is in PUBLIC-EXPOSURE.md §4.1.
- **Herald cost**: each tool call is one loopback GET of the herald's public `/h/*` (the MCP server itself makes no
  Solana RPC call and holds no RPC URL); the world record is reused for 15 s.
- **World change** (World 4 on devnet): edit `EXPECT_PROGRAM/_WORLD`, restart; the audit salt changes with the world
  (a new salt file); delete the old world's salt file when the world is retired (hashes then cannot be linked).
- **Herald public host**: unrelated — the MCP server has its own host; a herald tunnel restart does not touch it.

## 6. What this deployment does not do

- No write/acting tool; no owner OAuth server (`bin/wylls-mcp.mjs`) on a public origin (MCP-11: waits for an
  independent review); no anonymous access; no CORS (browser pages on other origins cannot call it).
- No fog: any key holder may read any Holding by coordinates, every siege, every nation's standings.
- Limits live in memory: a restart starts every key's day again.

## 7. World 4: open reads, world tools and sponsored play (p1-mcp-world4-public, 2026-12-23)

Policy and limits: PUBLIC-EXPOSURE.md §12. World 3's deployment above is unchanged (its env file sets none of the new
lines). World 4 gets its **own** server process, directory, port, audit log and host name. **It has no host name yet**: it
needs a domain the operator owns (§3). Until then no document names one.

1. `mkdir -m 700 ~/wylls-devnet-mcp-w4 && cp deploy/devnet/world4-mcp.env.example ~/wylls-devnet-mcp-w4/world4-mcp.env`,
   edit the `EDIT` lines (port free? `lsof -nP -iTCP:41246 -sTCP:LISTEN`; the https origin; the world's public address,
   the one where the world itself answers: `world4.<domain>`, not `world.<domain>`, which only redirects there and no bridge follows;
   the halt file and audit paths). Set the list of shared addresses too, from the first start on, so that a later line needs no
   restart: `echo '# one address or range a line   # who, until when' > ~/wylls-devnet-mcp-w4/shared-ranges.txt`, then the ranges
   of the hosted AI connectors (the example file names where they are published). The file holds lines, or one provider's JSON
   list and nothing else. To turn such a list into lines:
   `… | python3 -c 'import json,sys; [print(p.get("ipv4Prefix") or p["ipv6Prefix"], "  # <provider>") for p in json.load(sys.stdin)["prefixes"]]' >> <the file>`
2. In the checkout the server runs from: `(cd permutation-gateway && npm ci)` is **not** needed by the server; the MCP
   package's own `npm ci` is (as §1: the start script asks for it). The play bridge on a player's machine needs neither
   (`README.md`).
3. `deploy/devnet/run-devnet-mcp.sh ~/wylls-devnet-mcp-w4/world4-mcp.env --check` → "… reads without a key: on; play: dry-run".
   The script refuses: `WYLLS_MCP_PUBLIC_ANONYMOUS` without `WYLLS_MCP_DEVNET_OPEN_READS=1`; play without the gateway's
   loopback public listener, a halt file or `WYLLS_MCP_PUBLIC_TRUST_PROXY=1`; writes without a key without the open-reads line.
4. Start it and the tunnel as §3–§4 (a second named tunnel or a second ingress rule for the new host and port; only
   `/public/mcp`). `mcp.log` says `play: dry-run (nothing is forwarded); world gateway http://127.0.0.1:41233; …`.
5. Check with any MCP client (README "Connect"), or by hand: `initialize` (keep the `Mcp-Session-Id`), `tools/call
   get_play_info` → `operatorPays` all true, `server.mode` `dry-run`.
   Then the whole pass (no key, no npm package; exit 0 when nothing failed):

   ```sh
   node e2e/world4-smoke.mjs --url http://127.0.0.1:41246 --expect-cluster devnet --max-behind 3 \
        --expect-program <the world's program> --expect-world <the world's id> --out /tmp/world4-smoke.json
   ```

   `--max-behind 3`: turns settle a little after they end, up to 3 behind is usual. A world that stands still fails here, and
   that is the answer wanted before it is shown to anyone. The turns gone by since the data server last read the chain's clock
   count too: from 10 minutes on that is a warning, and a data server that has read nothing for 30 minutes fails with any
   number, and without the option. A world that is not open yet, or has not settled its first turn, fails with this command
   as well ("not known"): run it again once the first turn is settled. If this machine's clock and the server's lie more than
   two minutes apart, the pass says so and fails: put the wrong one right first.

   It also asks once, from this machine, for the world's own address that the server names to the players' bridges (row `C1b`): one
   that only redirects, or stands for another world, fails; one that does not answer from here is a warning, and a failure with
   `--max-behind`.

   It submits only while the server itself says `dry-run`, and only made-up bytes; that uses 1 entry and 3 orders of the
   server's day (and 1 march where marches are open). `--reads-only` leaves the play tools out. Without `--max-behind` a
   world that is behind is only a warning (exit 0, and the last line says so: for a look at a server whose world is known to stand). Callers without a key are
   limited, so a pass can take some tens of seconds: it waits as it is told.
6. **Dry-run first** (Q-P1MCP-3): a bridge's `play_act` then answers `dryRun: true`, `outcome: "dry-run"`, the audit log shows
   `submit_signed_…:ok`, and the gateway's log shows **no** Join / relay / act from `127.0.0.1` at those times. To go live:
   set `WYLLS_MCP_PUBLIC_PLAY=on` and restart the supervisor — only after r0ze's OK.
7. **Pause at once**: `touch <the halt file>` (every write answers `WritesPaused`, reads go on); `rm` it to resume.
   **Stop play for good**: remove the `WYLLS_MCP_PUBLIC_PLAY*` and `WYLLS_MCP_PUBLIC_GATEWAY` lines and restart.
8. **Watch**: the audit log per tool and outcome (`PlayDailyCap`, `PlayRateLimited`, `SessionCap`, `TooManySessions`,
   `WritesPaused`), and `<state>/mcp.log` for `audit: … lines could not be written` (a full disk; `mcp.log` usually lies
   on it too, and that line is then lost: once there is room, `audit: lines are written again; … were lost` comes, so look for
   both, and at `df`); the gateway's sponsor book
   (`GET /f/sponsor/join` on its public listener: `available`), whose caps are the money bound. This server's caps live in memory: a restart starts its UTC day again.
9. The gateway must keep `--herald-peer 127.0.0.1` (default) and `--public-proxy xff`: it then takes this server's single
   `X-Forwarded-For` value as the caller's address for its per-network sponsor limits. This server needs **no** gateway
   restart and no gateway file change.
10. **Marches** (closed; opening them is r0ze's decision). First the gateway's `--sponsor-marches`
    ([SPONSORED-JOIN-RUNBOOK §8](../../../docs/frontier/devnet/SPONSORED-JOIN-RUNBOOK.md)), then
    `WYLLS_MCP_PUBLIC_PLAY_MARCHES_PER_DAY=60` here and a restart. `mcp.log` then says `… entries, 60 marches`, and
    `get_play_info` answers `operatorPays.marches: true`. The gateway pays 200 marches a day for everybody together; this
    number is the part of them that may come through AI clients. **To close them:** remove the line, and
    `WYLLS_MCP_PUBLIC_PLAY_ADDRESS_MARCHES_PER_DAY` too if it is there (alone it stops the start), and restart (no march
    tool, no other change), or turn the gateway's switch off. Armies on their way arrive and are settled either way.
