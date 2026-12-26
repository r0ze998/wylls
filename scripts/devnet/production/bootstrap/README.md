# World 4 onto a server

Three programs, run in this order on a fresh Ubuntu 24.04 x86_64 server. Each one only says what it would do until `--go`, and each may be run again: what is done is left alone. Nothing is ever deleted; what is replaced is kept in `/etc/wylls/backup/`.

| program | what it does |
|---|---|
| `harden.sh` | packages, users, directories, SSH with keys only, firewall, the services' ports kept for them, nginx basics, log sizes |
| `install.sh` | one commit = one build: checks the build, Node and cloudflared against their sha256, makes the release, puts units and settings in place, fills what you give it |
| `world-move.mjs` | the move itself (`settings`, `cutover readers`, `state`, `writers`, `public`), `back`, `where` |

A newer release on a server that already runs: put its files into the stage directory, check `repo/` out at its commit, run `install.sh` for that commit (while another release runs, its units stay as they are), then, with `T=repo/scripts/devnet/production`:

```
node $T/vps-release.mjs activate --release <40 hex>
```

It changes the programs, the unit files and root's two scripts together, keeps the replaced ones in `/etc/wylls/backup/`, restarts one service after the other, and goes back by itself when one does not come up. `node $T/vps-release.mjs rollback` goes back to the release before. Neither changes a settings file, and neither restarts the tunnel.

## Every step a person must do

Before:

1. Rent the server (Ubuntu 24.04, x86_64) with your SSH key; log in once with the key.
2. `<domain>` stands for the name; it has to be on Cloudflare. Three names under it are needed:
    - `world4.<domain>`: the world. **It keeps this name for good.** A village without a wallet is kept by the visitor's browser under the address of the page, so the name cannot change after the first visitor, and the next world gets its own (`world5.<domain>`). Step 7 stops at a name that does not carry the world's number.
    - `mcp.<domain>`: the server for AI players.
    - `world.<domain>`: nothing lives there, it only sends people on to the world that is open. In the Cloudflare dashboard: Rules → Overview → Create rule → Redirect Rule, "Wildcard pattern", Request URL `http*://world.<domain>/*`, Target URL `https://world4.<domain>/${2}`, Status code **307**, "Preserve query string" on. A link then keeps its path and what stands behind the `?`. (301 is filled in there at first. Browsers remember a 301, and would still go to the old world when the next one is open.) Programs do not follow it: the bridge, the starter bot and the MCP server refuse a redirect, so every setting names `world4.<domain>`.

    On your own computer: `cloudflared tunnel login`, `cloudflared tunnel create wylls`, and one DNS route for each of the three names (`cloudflared tunnel route dns wylls <name>`; the rule needs one too, and without the rule `world.<domain>` answers 404). Keep the tunnel's JSON file and its id.
3. Get a devnet address from an RPC provider. Two limits of its plan count: the calls a second, and how many of them may **send** a transaction (Helius' $49 plan: [50 and 5](https://www.helius.dev/docs/billing/rate-limits), seen 2026-12-26). The keeper, the gateway (two for each newcomer), the AI residents and the MCP server share both, and nothing here keeps them together under five: when many people arrive in the same minute, some are refused (429).
4. Run the workflow `linux-release.yml` on the commit you want, and download its build. Take the commit that the old machine's keeper was built from, or a later one: an older keeper may not be able to read what a newer one wrote into its journal. (A commit whose terms or privacy page still has a blank that only you can fill in is refused in step 7.) On your own computer, make the backup key ("Backup" below, step 1) and choose where backups go. The move needs the key too.
5. Put into one directory on the server, for example `/root/wylls-stage`: the build with `SHA256SUMS.tarball`; Node 20 for linux-x64 with `SHASUMS256.txt`; `cloudflared-linux-amd64` with `cloudflared.sha256` (the value the release page shows); `ruleset-hash` (`rulesetHash` in the running world's `/h/season`); and `repo/`, a clone checked out at that commit and owned by root.

On the server, as root (`B` is `repo/scripts/devnet/production/bootstrap`):

6. `bash $B/harden.sh`, read it, then `--go`. (`ADMIN_SSH_CIDR=<your address>/32` in front of `bash` closes SSH to everybody else; a later run keeps that.) Before you close the window, log in a second time in another one.
7. `bash $B/install.sh --commit <40 hex> --stage /root/wylls-stage --world-host world4.<domain> --mcp-host mcp.<domain> --tunnel-id <id>`, read it, then `--go`. It ends by naming what is still missing.
8. Write the RPC address into `/etc/wylls/credentials/rpc.env`; who is told into `alert.env` beside it (`WYLLS_ALERT_FORMAT` and `WYLLS_ALERT_URL`: your channel; `WYLLS_HEARTBEAT_URL`: an outside service that tells you when the pings of this server stop, because a dead server cannot; the file says how, and `none` means that you do without it); the addresses of the paying wallets into `/etc/wylls/watch-wallets.json`; put the tunnel's JSON at `/etc/wylls/credentials/cloudflared-tunnel.json` (mode 0400), the **public** half of the backup key at `/etc/wylls/backup-recipient.pem` (mode 0644), and say in `/etc/wylls/backup.env` how a backup is sent away. Run step 7 with `--go` again; do that too whenever `rpc.env` changes later, so that the keeper gets the new address. Then send yourself a test, and look whether it arrives:

    ```
    R=/opt/wylls/releases/<commit>
    $R/node/bin/node $R/src/scripts/devnet/alert.mjs --test --env-file /etc/wylls/credentials/alert.env
    ```

9. Unpack Node from the stage directory, or use `/opt/wylls/releases/<commit>/node/bin/node`, for the next steps. `node $B/world-move.mjs cutover readers --commit <40 hex> --go`. The herald then reads every transaction of the season. For World 4 those are about 9,000 for each day that it runs, and about 36 for each turn that was settled late: some 37,000 when it has just been repaired. At the pace that is set (`HERALD_RPC_MIN_GAP_MS=250` in `/etc/wylls/herald.env`, four a second) that is almost three hours, and some 40 minutes more for each day since. With an RPC of your own 100 is worth setting before this step, if your plan allows ten calls a second. It asks for one after the other, so it is never faster than the RPC answers. `node $B/world-move.mjs where` says how many are left. Go on when it says `has caught up with the chain`. The world still runs on the old machine.

**Only a world that keeps up is moved.** One that stands still or is behind is repaired first, on the old machine (`docs/frontier/devnet/WORLD4-DEPLOY-RUNBOOK.md` §10; on a Mac also `../mac/README.md`, "While the world catches up"). It is ready when `node scripts/devnet/world-catchup.mjs --world 4` there says that it is done (`http://127.0.0.1:41240/h/status`: `"settling":{"state":"ok"`). Steps 1 to 9 change nothing on the old machine: they can be done meanwhile.

The move:

10. **First open a copy once, while everything still runs** (players notice nothing of it). Nobody has used the backup key yet, and that the passphrase is wrong must not turn up when the world already stands still. On the old machine (this stops nothing, and nothing is marked as moved):

    ```
    node scripts/devnet/production/state-backup.mjs pack --old-machine <run directory> \
      --residents-config <the residents' settings file> --mcp-keys <the MCP server's key file, if it has one> \
      --recipient ~/wylls-backup-key/wylls-backup-recipient.pem --out <directory>
    ```

    On your own computer, and once more with the key file on the USB stick:

    ```
    node scripts/devnet/production/state-backup.mjs check <the file> --key ~/wylls-backup-key/wylls-backup-key.pem
    ```

    It asks for the passphrase; only its owner types it. `OK opened … all whole` is what you want to see, and the opened copy is thrown away at once. `STOP it cannot be opened` means another key, a wrong passphrase or a damaged file. The second time, stop here: the world still runs on the old machine. Then delete this copy.

    Now the move itself; players notice from here on. On the old machine, let the keeper count its money once: `bin/frontier-keeper --config keeper-a/keeper.toml --check-funding` in the run directory ends with 0 when it is enough and with 3 when it is not, and prints what to add (an older build does not know it). In the two days after a repair it may end with 3 although nothing is wrong: what the late turns hold comes back 48 hours after each was written, and only while a keeper runs. Wait for it, or add SOL. (The journal goes along, so after the move it comes back too.) `--print-addresses` names the funders that the SOL goes to. Then look where the programs that were started by hand write their logs, and note the files (`../mac/README.md`, "Logs"): afterwards nobody can ask them any more, and step 18 needs it. Switch off whatever starts the keeper, gateway, judges and AI residents again (the restart jobs of `../mac/`: `launchctl bootout gui/$UID/local.wylls.w4.<name>`), stop them, and take the last copy. It refuses while one of them, or its loop, still runs, and it names what it left out:

    ```
    node scripts/devnet/production/state-backup.mjs pack --last --old-machine <run directory> \
      --residents-config <the residents' settings file> --mcp-keys <the MCP server's key file, if it has one> \
      --recipient ~/wylls-backup-key/wylls-backup-recipient.pem --out <directory>
    ```

    Open it on your own computer (`state-backup.mjs open <file> --key ~/wylls-backup-key/wylls-backup-key.pem --to <new directory>`) and copy the opened directory to the server over SSH, readable by root only. (Your own computer may be the old machine itself.) From now on the restart jobs of the old machine (`../mac/`) stay off: `pack --last` leaves the file `MOVED-TO-SERVER` in its run directory. Its watch is quiet too, and the server's begins with step 14: in between nobody pings the outside service (`WYLLS_HEARTBEAT_URL`), and it tells you so after its waiting time. That is right, and ends with step 14. Giving the move up? Delete that file. A last copy that was cut off before it was whole (Ctrl-C, a closed window, a restart) moved nothing: start the old machine's jobs again, or pack once more. **The backup key itself never goes to the server.** Delete the opened copies when the move is done.

    What it takes out of the gateway's state ("Backup" below) costs this: on the day of the move the counts by address and by network begin again, so an address can have once more what it may have for free in a day; the day's totals, and the counts by player and by device, go on.
11. `node $B/world-move.mjs cutover state --from <directory> --go`
12. `node $B/world-move.mjs cutover writers --old-machine-stopped --go`. **Say this only if it is true:** two keepers or two gateways with the same wallets spend against each other. At its end it prints what the keeper itself counts: days of money left, wallets that can pay.
13. Watch one turn being settled.
14. `node $B/world-move.mjs cutover public --go`
15. Open the address on a phone that has never been there, with mobile data, and join. Restart the server once, and look again.
16. Give keys to the AI players that need one. Run it **as the MCP server's user**: a file written by root could not be read by the server. The token is shown once.

    ```
    cd / && runuser -u wylls-mcp -- /opt/wylls/current/node/bin/node /opt/wylls/current/src/workstreams/03-composability/mcp/bin/wylls-mcp-key.mjs \
      add --file /var/lib/wylls/mcp/keys.json --label <name> --kind ai --operator <who runs it>
    ```

17. An AI without a key gets nothing until you decide otherwise. After that decision: take the `#` away from the lines of the last block in `/etc/wylls/mcp-public.env` (its lines about play only after a yes to play too), `systemctl restart wylls-mcp-public`, and look. This reads everything once and plays nothing:

    ```
    /opt/wylls/current/node/bin/node /opt/wylls/current/src/workstreams/03-composability/mcp/e2e/world4-smoke.mjs --url http://127.0.0.1:41246 --expect-world 4
    ```

    `/etc/wylls/mcp-shared-ranges.txt` names addresses that many people share (hosted AI services, an office, an event), so that the first few do not use up everybody's reads. It says how to add a line; that needs no restart.

18. Afterwards, so that what the privacy page says is true (server logs about 30 days, backups about 14):
    - Now: `grep -E 'daily|weekly|monthly|rotate|maxage' /etc/logrotate.d/nginx`. nginx's own record holds addresses; together these lines must come to 30 days or less. The services' logs lie in the journal alone, for 30 days (`MaxRetentionSec=30day` and `ForwardToSyslog=no` in `/etc/systemd/journald.conf.d/wylls.conf`). Ubuntu by itself keeps a second copy, for up to 35 days, so look once: `grep -c wylls-herald /var/log/syslog` must say 0.
    - Now: give the place that backups are sent to a rule that deletes them after 14 days (`/etc/wylls/backup.env` says more).
    - When the server has run well for 14 days: delete the last copy of the move (`wylls-w4-…-last.tar.cms`). No tool ever does. It is on the old machine, on your own computer, and wherever you sent it.
    - Before the privacy page comes out: the old machine's records about visitors go, only by the step for them in the launch checklist (`docs/frontier/devnet/WORLD4-LAUNCH-CHECKLIST.md`, chapter 8; it comes with the page): the owner sees the list of files and says yes first. On that list belong the gateway's logs, also those that you noted in step 10, its old state, every copy, and the MCP server's record with its `.salt.` file (`../mac/README.md`, "Logs"). (Besides `relay/` World 4 has two more copies of that state, from an update, `deploy-backup-…/relay/`, and from a trial of the move, `vps-stage/spend-check/`.) A gateway whose code does not know `quotaSecret` yet wrote visitors' addresses into its log and into its state file, and the page says that none is written down. (The last copy of the move has none. A way back carries the server's state, not this one.)

**To close the door** (nobody can open the game; the turns go on): `systemctl disable --now wylls-tunnel`. To open it: `systemctl enable --now wylls-tunnel`. The watch knows a tunnel that was switched off like this and raises no alarm about it. With `stop` alone it does, and the next restart of the server would open the door again.

**A server without AI residents** (the move with `--without-residents`): add `--without residents` to `WATCH_EXTRA_ARGS` in `/etc/wylls/status.env`, or the watch misses them. **When they act on this server later, take it out again**, or nobody hears that they stop. The watch reads that file at every look, so nothing has to be started anew. If it was forgotten, the watch says so itself, once a day.

If it goes wrong: `node $B/world-move.mjs back --go` stops everything that writes or lets people in. If the server's keeper or gateway ever ran, the server's state is the newer one: carry it back before the old keeper starts, or the marches accepted here are forgotten. On the server: `state-backup.mjs pack --last --server --recipient /etc/wylls/backup-recipient.pem --out <directory>`. (It puts the open copy into memory. After about three weeks the state no longer fits there: `mkdir -m 700 /root/open`, and `TMPDIR=/root/open` in front of the command.) On your own computer: `open`. On the old machine: `state-backup.mjs lay <opened directory> --old-machine <run directory> --residents-config … --mcp-keys …`; it keeps that machine's own settings files and renames what was there. Then start the old loops.

## Backup, and what to do when the server is lost

`../state-backup.mjs` makes one encrypted file of everything that cannot be made again (`STATE` in `move-lib.mjs`). `wylls-backup.timer` runs it every hour once the server has the public half of your key.

1. On your own computer, once: make the key. It asks twice for a passphrase of your own. Typed again later it makes nothing (without the question in front, `openssl` would empty the old key before it asks for anything).

    ```
    mkdir -p -m 700 ~/wylls-backup-key
    [ -s ~/wylls-backup-key/wylls-backup-key.pem ] && echo "There is a key already. Nothing was made." || openssl req -x509 -newkey rsa:4096 -days 7300 -subj /CN=wylls-backup -keyout ~/wylls-backup-key/wylls-backup-key.pem -out ~/wylls-backup-key/wylls-backup-recipient.pem
    ```

    Keep `wylls-backup-key.pem` in two places (here and on a USB stick), and the passphrase in two others (a password manager and paper), never beside the file. **Without both nobody can open a backup, you neither.** Whether they fit is seen in step 10, before anything is stopped.
2. Put `wylls-backup-recipient.pem` on the server as `/etc/wylls/backup-recipient.pem` (mode 0644), and in `/etc/wylls/backup.env` say how a file is sent away (and give that place a rule that deletes after 14 days: here old files go by themselves, there they do not). Then `cutover public --go` starts the timer and makes the first backup at once. A backup that fails, or is not sent, raises an alert; so does a newest backup that is more than 12 hours old (`world-watch.mjs --backups`).
3. Now and then, on your own computer: `state-backup.mjs check <newest file> --key ~/wylls-backup-key/wylls-backup-key.pem`.

**It grows.** The keeper writes some 10 MB a day into its journal and never tidies it, and reads some 17 MB a day of the chain. A month after World 4's repair a packed file has about 300 MB: some 17 GB for the files that stay here, and some 80 GB for the hourly files of 14 days in the place that they are sent to.

What the keeper has read of the chain is in it up to 1,024 MB (`WYLLS_BACKUP_FEED_MAX_MB` in `/etc/wylls/backup.env`; the last copy of a move always has it). World 4 passes that one to two months after its repair. From then on, and whenever it cannot be copied, an hourly backup is made without it and says so in its log. A world that is rebuilt without it works, but its keeper first reads the whole history again, about one transaction a second (`rpc_feed_gap_ms` and `rpc_min_gap_ms` in `keeper.toml`; no faster than your RPC plan allows), and settles nothing until it is through: that is days.

What the herald has read is not in it. So on a new server it reads the whole season before the world can go on: a month after the repair 22 hours at the pace that is set, nine with `HERALD_RPC_MIN_GAP_MS=100` and an RPC that answers in a tenth of a second (step 9).

No visitor's address is in a copy, and nothing that would tell one. `quotaSecret` and `sponsorJoin.secret` of the gateway's state stay out: with them somebody could work out from the backup which addresses played that day. So do the addresses that an older gateway wrote down itself. The tool says what it took out, and a gateway that starts without them makes new values. What that costs on that day stands in step 10; it is the same after a restore.

The hourly backup puts its open copy beside the state itself (`/var/lib/wylls/backup-open`) and takes it away at its end, however it ends; after a power cut at the next hour. It always leaves 1 GB of that disk free for the world: with less room it leaves out what the keeper has read of the chain, and with still less it makes no backup and raises an alert. While one of these commands works that you give by hand, the state lies open in a folder of its own. Ctrl-C and a closed window take it away; after a `kill -9` or a power cut run any of them once more, it removes what is left and says so. If you had put `TMPDIR=…` in front, do it again with the same one: a command looks only where it would put its own copy.

The server is lost: make sure that it is really gone and cannot come back by itself (two keepers must never run). Then do steps 5 to 9 on a new server (the world stands still until its herald has read the season, so do not lose time before step 9), and:

```
state-backup.mjs open <newest file> --key ~/wylls-backup-key/wylls-backup-key.pem --to opened      # on your own computer; then copy `opened` to /root/opened
node $B/world-move.mjs cutover state --from /root/opened --restore --go
node $B/world-move.mjs cutover writers --old-machine-stopped --go
node $B/world-move.mjs cutover public --go
rm -r /root/opened
```

No new server yet? The old machine can run the world meanwhile: `state-backup.mjs lay opened --restore --old-machine <run directory> --residents-config … --mcp-keys …`, then start its loops. When the new server is ready, that is a move again (step 10).

Compare the paying wallets' addresses with the ones you know (`frontier-keeper --config … --print-addresses`): anybody can encrypt a file to your public key, but only the real backup has your wallets in it. AI residents that were halted stay halted; `rm /var/lib/wylls/ai-supervisor/HALT`, then `systemctl restart wylls-ai-supervisor` lets them act again. (One that was halted alone: remove the `HALT` in its own folder there, nothing else.) What happened after the last backup is missing: up to an hour of accepted but not yet revealed marches, and of the day's counts. So are changes you made by hand to the other settings files in `/etc/wylls` (`gateway.env`, `mcp-public.env`, `mcp-shared-ranges.txt`): keep a note of them.

## Rehearsal

```
(cd permutation-gateway && npm ci --ignore-scripts)
(cd workstreams/03-composability/mcp && npm ci --ignore-scripts)
node scripts/devnet/production/bootstrap/rehearse.mjs             # the move, and back
node scripts/devnet/production/bootstrap/rehearse.mjs --restore   # a server is lost and rebuilt from its backup
```

With `--no-key` neither run makes a key: `openssl` is a stand-in that encrypts nothing, and the key guard of the CI (`scripts/ci/no-keys-guard.mjs`) is in every Node program. The encryption is then not tested, and the output says so; everything else is.

It runs all of the above, twice each, on a made-up machine in a temporary directory, with made-up secrets, and starts every service from the shipped unit files. The head of `rehearse.mjs` says what is real, what is a stand-in, and what only a real server can prove.
