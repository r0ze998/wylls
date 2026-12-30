# World 4 onto a server

Three programs, run in this order on a fresh Ubuntu 24.04 x86_64 server. Each one only says what it would do until `--go`, and each may be run again: what is done is left alone. Nothing is ever deleted; what is replaced is kept in `/etc/wylls/backup/`.

| program | what it does |
|---|---|
| `harden.sh` | packages, users, directories, SSH with keys only, firewall, the services' ports kept for them, nginx basics, log sizes |
| `install.sh` | one commit = one build: checks the build, Node and cloudflared against their sha256, makes the release, puts units and settings in place, fills what you give it |
| `world-move.mjs` | the move itself (`settings`, `cutover history`, `readers`, `state`, `writers`, `public`), `back`, `where` |

**This is the only instruction for the move.** `docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md` explains the parts and why they are so.

**A newer release on a server that already runs.** (The first one is the release with the terms, after step 15.) Put its files into the stage directory (step 4, and the `scp` at the end of step 5), check `repo/` out at its commit (`git -C repo fetch`, then `git -C repo checkout <commit>`), run `install.sh` for that commit (while another release runs, its units stay as they are), then, in `tmux` (below) and with `N=/opt/wylls/current/node/bin/node` and `T=/root/wylls-stage/repo/scripts/devnet/production`:

```
$N $T/vps-release.mjs activate --release <commit>
```

It changes the programs, the unit files and root's two scripts together, keeps the replaced ones in `/etc/wylls/backup/`, restarts one service after the other (the herald goes on from where it stopped and answers at once; only when the new release cannot take that over does it go through its whole history first, half a minute or more, and that is waited for), and goes back by itself when one does not come up. A service that has died is restarted too and has to come up: mend it first (unless the new release is what mends it), or the whole update goes back because of it. `$N $T/vps-release.mjs rollback` goes back to the release before. Neither changes a settings file, and neither restarts the tunnel. If the command was cut off (a lost connection without `tmux`), the keeper may be off, and the same command says that nothing is left to switch: `$N $T/bootstrap/world-move.mjs cutover writers --old-machine-stopped --go` starts what is missing.

## Every step a person must do

Before:

1. **The server itself is rented last, in step 5**: it costs from the hour that it is made, [also while it is switched off](https://techdocs.akamai.com/cloud-computing/docs/understanding-how-billing-works), and steps 2 to 4 need none. Now only an account at its provider (early: at Akamai a person looks at [some new accounts](https://techdocs.akamai.com/cloud-computing/docs/getting-started) first). Give it the public half of your SSH key: `cat ~/.ssh/id_ed25519.pub` on your own computer shows it (no such file: `ssh-keygen -t ed25519` makes one).
2. `<domain>` stands for the name; it has to be on Cloudflare. Three names under it are needed:
    - `world4.<domain>`: the world. **It keeps this name for good.** A village without a wallet is kept by the visitor's browser under the address of the page, so the name cannot change after the first visitor, and the next world gets its own (`world5.<domain>`). Step 7 stops at a name that does not carry the world's number.
    - `mcp.<domain>`: the server for AI players.
    - `world.<domain>`: nothing lives there, it only sends people on to the world that is open. In the Cloudflare dashboard: Rules → Overview → Create rule → Redirect Rule, "Wildcard pattern", Request URL `http*://world.<domain>/*`, Target URL `https://world4.<domain>/${2}`, Status code **307**, "Preserve query string" on. A link then keeps its path and what stands behind the `?`. (301 is filled in there at first. Browsers remember a 301, and would still go to the old world when the next one is open.) Programs do not follow it: the bridge, the starter bot and the MCP server refuse a redirect, so every setting names `world4.<domain>`.

    On your own computer: `cloudflared tunnel login`, `cloudflared tunnel create wylls`, and one DNS route for each of the three names (`cloudflared tunnel route dns wylls <name>`; the rule needs one too, and without the rule `world.<domain>` answers 404). Keep the tunnel's JSON file and its id.

    When the three routes are there, delete the pass that the login has left on your computer: `rm ~/.cloudflared/cert.pem`. With it anybody can make and delete tunnels in your whole account, for [ten years and more](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/local-management/tunnel-permissions/). The tunnel does not need it: it runs with its JSON file alone. Then take the pass itself back, in the Cloudflare dashboard: My Profile → API Tokens → "Cloudflare Tunnel API Token" (or "Argo Tunnel API Token") → the three dots → Delete. (For another name later `cloudflared tunnel login` makes a new one.)
3. Get a devnet address from an RPC provider. Two limits of its plan count: the calls a second, and how many of them may **send** a transaction (Helius' $49 plan: [50 and 5](https://www.helius.dev/docs/billing/rate-limits), seen 2026-12-26). The keeper, the gateway (two for each newcomer), the AI residents and the MCP server share both, and nothing here keeps them together under five: when many people arrive in the same minute, some are refused (429).
4. On your own computer, in the folder of this repository, have the programs built and fetch them. `<branch>` is a branch or a tag whose newest commit is the one you want; `<commit>` stands for its 40 characters, here and below:

    ```
    gh workflow run linux-release.yml --ref <branch>
    gh run list --workflow linux-release.yml --limit 1        # its ID is the <number>
    gh run watch <number>                                     # until it has ended, without an X
    gh run download <number> --name wylls-linux-x86_64-<commit> --dir wylls-build-<commit>
    ```

    (A folder of its own for each release: `gh` stops when a file of that name is there already.) Take the commit that the old machine's keeper was built from, or a later one: an older keeper may not be able to read what a newer one wrote into its journal. (A commit whose terms or privacy page still has a blank that only you can fill in is refused in step 7.) Then make the backup key ("Backup" below, step 1), and the place that backups are sent to, with its rule that deletes them after 14 days (for example a bucket at Cloudflare R2; what the server needs to know of it: step 8). The move needs the key too.
5. **Rent the server now** (Ubuntu 24.04, x86_64). What the order page asks, at Akamai ([their page](https://techdocs.akamai.com/cloud-computing/docs/create-a-compute-instance), seen 2026-12-31; others ask the same in other words):

    | asked | answer |
    |---|---|
    | Region | Tokyo 3 (`jp-tyo-3`). Tokyo 2 does as well: the same price, and it has all that is needed here |
    | Linux Distribution | Ubuntu 24.04 LTS |
    | Plan | Shared CPU, Linode 8 GB |
    | SSH Keys | tick yours |
    | Root Password | a long one, and keep it. SSH with a key does without, but the console asks for it (step 6; "To close the door with a phone alone"), and to [give one later](https://techdocs.akamai.com/cloud-computing/docs/reset-the-root-password-on-a-compute-instance) the server has to be switched off. Until step 6 has run, SSH takes it too: do step 6 on the same day |
    | Backups | off. Theirs are [not encrypted, also not when the disk is](https://techdocs.akamai.com/cloud-computing/docs/local-disk-encryption), and every key of the world would lie in them. Ours are below, "Backup" |
    | Encrypt Disk | leave it ticked (the same page: to change it later, the server has to be built anew) |
    | Networking | Public Internet; no VPC, no VLAN, no private IP, the rest as it is |
    | Firewall | "No firewall - traffic is unprotected (not recommended)": step 6 closes everything but SSH on the server itself, and the tunnel needs no open port. A second firewall outside is one more that can lock you out |
    | anything else | leave it as it is |

    `<server>` stands for the address that it gets. Log in once with the key: `ssh root@<server>`. Then put everything into one directory there, as root:

    ```
    apt-get update && apt-get install -y curl git tmux xz-utils
    mkdir -p /root/wylls-stage && cd /root/wylls-stage
    git clone https://github.com/r0ze998/wylls.git repo && git -C repo checkout <commit>
    curl -fsSLO https://nodejs.org/dist/latest-v20.x/SHASUMS256.txt
    curl -fsSLO https://nodejs.org/dist/latest-v20.x/$(awk '/-linux-x64\.tar\.xz$/{print $2}' SHASUMS256.txt)
    curl -fsSLO https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
    echo <its sha256> > cloudflared.sha256
    echo <rulesetHash> > ruleset-hash
    ```

    `<its sha256>`: the 64 characters behind `cloudflared-linux-amd64:` on https://github.com/cloudflare/cloudflared/releases/latest. `<rulesetHash>`: on the old machine, `curl -s http://127.0.0.1:41240/h/season | grep -o '"rulesetHash":"[^"]*"'`. Then the build, from your own computer: `scp wylls-build-<commit>/* root@<server>:/root/wylls-stage/`.

On the server, as root. Work in `tmux`: a command in it goes on when your connection breaks. After every login: `tmux new -A -s wylls`; the same line brings you back to where you were. In it say once (and again after a restart of the server) where the scripts lie: `B=/root/wylls-stage/repo/scripts/devnet/production/bootstrap`. From step 8 on they need Node too: `N=/opt/wylls/releases/<commit>/node/bin/node`.

6. `bash $B/harden.sh`, read it, then `--go`. Before you close the window, log in a second time in another one.

    `ADMIN_SSH_CIDR=<your address>/32` in front of `bash` closes SSH to everybody else (a later run keeps that). Leave it out at home: your address there may change, and then you are locked out too. **The way back in** is the console on your provider's web page (at Akamai [Lish](https://techdocs.akamai.com/cloud-computing/docs/reset-the-root-password-on-a-compute-instance); that page also says how to get a new root password): log in there as root with the password of step 5 and give `ufw allow 22/tcp`. Now everybody who has your key may come in again. To close it anew: `ufw allow from <your new address> to any port 22 proto tcp`; then, one at a time, `ufw status numbered` and `ufw delete <number>` for every other rule about port 22 (the numbers change each time).
7. `bash $B/install.sh --commit <commit> --stage /root/wylls-stage --world-host world4.<domain> --mcp-host mcp.<domain> --tunnel-id <id>`, read it, then `--go`. It ends by naming what is still missing.
8. What only you know. Each file says what belongs into it (`nano <file>` opens it; Ctrl-O saves, Ctrl-X leaves):
    - `/etc/wylls/credentials/rpc.env`: the RPC address.
    - `/etc/wylls/credentials/alert.env`: who is told. `WYLLS_ALERT_FORMAT` and `WYLLS_ALERT_URL` are your channel. `WYLLS_HEARTBEAT_URL` is an outside service that tells you when the pings of this server stop, because a dead server cannot; `none` means that you do without it.
    - `/etc/wylls/watch-wallets.json`: the addresses of the paying wallets. At this moment only the old machine can name the keeper's four, in its run directory: `bin/frontier-keeper --config keeper-a/keeper.toml --print-addresses | grep '^funder'`. (The command that stands in the file works on this server from step 11 on.)
    - `/etc/wylls/backup.env`: how a backup is sent away. A program that stands there, and the files that it needs of its own, you bring yourself; step 7, run again below, says when one is not on this server. For `rclone`:

      ```
      apt-get install -y rclone
      install -d -o wylls-backup -g wylls -m 0750 /var/lib/wylls/backup
      F=/var/lib/wylls/backup/rclone.conf
      [ -e $F ] || install -o wylls-backup -g wylls -m 0600 /dev/null $F      # only the user that sends the backups may read it
      nano $F
      ```

      For a bucket at [Cloudflare R2](https://developers.cloudflare.com/r2/examples/rclone/) this belongs into it. The two values are those of an API token of R2 with ["Object Read & Write"](https://developers.cloudflare.com/r2/api/tokens/) for this bucket alone; the second one is shown only once. (Such a token needs the last line.)

      ```
      [away]
      type = s3
      provider = Cloudflare
      access_key_id = <the first value>
      secret_access_key = <the second value>
      endpoint = https://<account id>.r2.cloudflarestorage.com
      acl = private
      no_check_bucket = true
      ```

      In `backup.env` then: `WYLLS_BACKUP_SEND=/usr/bin/rclone --config /var/lib/wylls/backup/rclone.conf copy {} away:<bucket>`. Try it once, as that user (nobody has done it with a real bucket yet). A line that says `try` is what you want to see, and nothing else:

      ```
      cd / && R="runuser -u wylls-backup -- rclone --config /var/lib/wylls/backup/rclone.conf"
      echo | $R rcat away:<bucket>/try; $R lsf away:<bucket>; $R deletefile away:<bucket>/try
      ```

    - Two files from your own computer, the tunnel's and the **public** half of the backup key:

      ```
      scp ~/.cloudflared/<id>.json root@<server>:/etc/wylls/credentials/cloudflared-tunnel.json
      scp ~/wylls-backup-key/wylls-backup-recipient.pem root@<server>:/etc/wylls/backup-recipient.pem
      ssh root@<server> 'chmod 0400 /etc/wylls/credentials/cloudflared-tunnel.json; chmod 0644 /etc/wylls/backup-recipient.pem'
      ```

    Run step 7 with `--go` again; do that too whenever `rpc.env` changes later, so that the keeper gets the new address. Then send yourself a test, and look whether it arrives:

    ```
    $N $B/../../alert.mjs --test --env-file /etc/wylls/credentials/alert.env
    ```

    **The RPC address is a secret: your provider's key stands in it.** The herald still gets it on its command line. So never show anybody, and never paste into a chat, what `systemctl status wylls-herald`, `ps` or `journalctl -o verbose` prints. (`journalctl -u wylls-herald` without `-o verbose` does not show it.)
9. The world's history, then the herald.

    **The history comes along from the old machine.** An RPC gives the old transactions again, as far back as it keeps them, but not what a province looked like then or who stood in a battle: that is known only to a herald that was there. One that reads World 4 afterwards has all transactions and counts the same, and yet hardly any page of a past turn, and its old battle reports name nobody. It is public data, and nothing stops while it is copied. Fetch it when the world has been repaired and keeps up (below), and again whenever you like before step 12. On the old machine, the list first:

    ```
    ssh root@<server> mkdir -p /root/history
    cd <run directory>/herald-4/findex/archive && scp manifest.json seg-*.log root@<server>:/root/history/
    ```

    On the server:

    ```
    $N $B/world-move.mjs cutover history --from /root/history --go
    $N $B/world-move.mjs cutover readers --commit <commit> --go
    $N $B/world-move.mjs cutover history                          # yes, or what is missing
    rm -r /root/history
    ```

    The herald then only reads what happened since the copy: about 9,000 transactions for each day, 40 minutes at the pace that is set (`HERALD_RPC_MIN_GAP_MS=250` in `/etc/wylls/herald.env`, four a second). `$N $B/world-move.mjs where` says how many are left. Go on when `cutover history` says yes. The world still runs on the old machine.

    *There is no history to bring along* (the old machine is lost, and you have no copy)? Leave out the first command. The herald then reads the whole season: some 37,000 transactions for World 4 when it has just been repaired, almost three hours, and 40 minutes more for each day since. With an RPC of your own 100 is worth setting instead of 250, if your plan allows ten calls a second. When it says that its RPC does not have the beginning any more, only another RPC or a copy of the history helps: it shows no world rather than half of one.

    So that no second herald writes into its data folder, it keeps a lock beside it: `/var/lib/wylls/herald/data.lock`. If that folder ever goes onto a disk of its own, `--data` names a folder on the disk, never the place where the disk is mounted: beside that place it may not write.

**Only a world that keeps up is moved.** One that stands still or is behind is repaired first, on the old machine (`docs/frontier/devnet/WORLD4-DEPLOY-RUNBOOK.md` §10; on a Mac also `../mac/README.md`, "While the world catches up"). It is ready when `node scripts/devnet/world-catchup.mjs --world 4` there says that it is done (`http://127.0.0.1:41240/h/status`: in `settling`, `"state":"ok"`). Steps 1 to 9 change nothing on the old machine: they can be done meanwhile.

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

    **Now the move itself; players notice from here on.** **From the last copy to the end of step 14 it goes in one go, never with a night in between.** Until step 12 the world stands still; after it the world runs here with no watch and no backup, for step 14 starts both. If the day has to end all the same: before step 12, give the move up ("Giving the move up?", below; a copy older than six hours is refused anyway); after it, do step 14 first, and close the door again ("To close the door", below).

    On the old machine, let the keeper count its money once: `bin/frontier-keeper --config keeper-a/keeper.toml --check-funding` in the run directory ends with 0 when it is enough and with 3 when it is not, and prints what to add (an older build does not know it). In the two days after a repair it may end with 3 although nothing is wrong: what the late turns hold comes back 48 hours after each was written, and only while a keeper runs. Wait for it, or add SOL. (The journal goes along, so after the move it comes back too.) `--print-addresses` names the funders that the SOL goes to. Then look where the programs that were started by hand write their logs, and note the files (`../mac/README.md`, "Logs"): afterwards nobody can ask them any more, and step 18 needs it. Keep a list of what was started by hand, `ps -Awwo pid,command | grep -E '[w]4\.sh|[a]i-supervisor'`, to be able to start the same again (a loop: `nohup /bin/zsh <its path> > /dev/null 2>&1 &`).

    Then the last copy. Its command first, while everything still runs: it refuses, changes nothing, and names the keeper, gateway, judges and AI residents of World 4 and their loops, each with its number.

    ```
    node scripts/devnet/production/state-backup.mjs pack --last --old-machine <run directory> --herald http://127.0.0.1:41240 \
      --residents-config <the residents' settings file> --mcp-keys <the MCP server's key file, if it has one> \
      --recipient ~/wylls-backup-key/wylls-backup-recipient.pem --out <directory>
    ```

    Stop these, in this order:
    1. The restart jobs of `../mac/`, if there are any: `launchctl list | grep local.wylls.w4`, then `launchctl bootout gui/$UID/<name>` for keeper, gateway, world-goals and residents. The herald stays: it only reads, and it is asked below.
    2. The loops (`run-world-goals-w4.sh`, `run-gateway-w4.sh`, `run-keeper-w4.sh`): `kill <number>`. A loop that is left starts its program again after some seconds.
    3. The programs: `kill <number>`, the keeper last. (A gateway without a keeper would take orders that nobody can carry out.)

    **World 3 on the same machine stays alone.** Its keeper, gateway and judges are not in that list; its keeper has no `world4/` in its path, and its gateway names another program. (To see for yourself what belongs to which world: runbook §11.) Then give the same command again. It makes the copy when nothing of World 4 that writes is left, and names what it left out. It also asks the herald on this machine what it knows of the world (`--herald`), so that the server can compare in step 12.

    Open the copy on your own computer (it may be the old machine itself) and bring it to the server; `/root` there is for root only:

    ```
    node scripts/devnet/production/state-backup.mjs open <the file> --key ~/wylls-backup-key/wylls-backup-key.pem --to ~/opened-1
    scp -r ~/opened-1 root@<server>:/root/
    ```

    (Not into the folder of this repository: what lies there can end up in a commit. A second try takes `opened-2`, here and in step 11.)

    From now on the restart jobs of the old machine (`../mac/`) stay off: `pack --last` leaves the file `MOVED-TO-SERVER` in its run directory. Its watch is quiet too, and the server's begins with step 14: in between nobody pings the outside service (`WYLLS_HEARTBEAT_URL`), and it tells you so after its waiting time. That is right, and ends with step 14. A last copy that was cut off before it was whole (Ctrl-C, a closed window, a restart) moved nothing: start the old machine's jobs again, or pack once more. **The backup key itself never goes to the server.** The opened copies go right after step 11.

    **Giving the move up?** On the server `$N $B/world-move.mjs back --go`, always, also when only step 11 was done: what lies there is old from now on. Then delete `MOVED-TO-SERVER` and the opened copies (step 11), and start the old machine's programs again (did the server's writers run already? "If it goes wrong", below, comes first). The next try begins with a NEW last copy, and step 11 then needs `--put-aside`. **Only after `back` is a second try safe**: step 11 then refuses the copy of the try before. Forgotten, it is noticed most of the time, not always: step 11 says when another copy lies there, and step 12 says how old it is and stops when that is more than six hours, or when the chain shows a turn that was settled since, not by this server's own keeper. (The herald here may not have seen one settled yet; and while the keeper here still runs, nothing is asked at all.)

    What it takes out of the gateway's state ("Backup" below) costs this: on the day of the move the counts by address and by network begin again, so an address can have once more what it may have for free in a day; the day's totals, and the counts by player and by device, go on.
11. `$N $B/world-move.mjs cutover state --from /root/opened-1 --go`

    **As soon as this has said OK, the opened copy goes, on both machines:** `rm -rf /root/opened-1` on the server and `rm -rf ~/opened-1` on your own computer. (With the `f`: without it `rm` asks about each file that is write-protected, and those are the keys.) The keys of all paying wallets lie open in it, and nothing needs it any more. Whoever typed `open` looks after it until it is gone, also when the day is broken off in between: the encrypted file stays, and `open` makes it again. Once this step has taken it, `$N $B/world-move.mjs where` names it for as long as it lies on the server.
12. `$N $B/world-move.mjs cutover writers --old-machine-stopped --go`. **Say this only if it is true:** two keepers or two gateways with the same wallets spend against each other. It first says how old the copy is, and it starts nothing before the herald here knows the world from its first transaction on, and no less of it than the old machine's. At its end it prints what the keeper itself counts: days of money left, wallets that can pay.
13. Watch one turn being settled. This prints a number, and ten minutes later one that is higher by one:

    ```
    curl -s http://127.0.0.1:41240/h/province/0,1/latest | grep -o '"bell":[0-9]*'
    ```

    `journalctl -fu wylls-keeper` shows meanwhile what the keeper does (Ctrl-C ends the showing, not the keeper).
14. `$N $B/world-move.mjs cutover public --go`. **Until here the way back is easy; from here on it is not** ("If it goes wrong", below).

    It opens the door last, when the watch runs and the first backup has been made and sent. If it says STOP, its last sentence says whether the door is open all the same, and how it is closed; `$N $B/world-move.mjs where` says so at any time.
15. Open the address on a phone that has never been there, with mobile data, and join. Restart the server once (`reboot`), and look again. When all is well, stop what is left of World 4 on the old machine: its tunnel, its MCP server and its herald (the restart job first, then the loop, then the program). The address that it had is over: it would go on showing the world, and nobody could play there.

    Then give its loops another name, so that nobody starts one again out of habit: `MOVED-TO-SERVER` holds back the restart jobs only, and a second keeper would spend from the same wallets. In its run directory: `for f in run-*-w4.sh; do mv $f $f.moved; done`. (Should that machine ever run the world again, they get their names back first: `for f in run-*-w4.sh.moved; do mv $f ${f%.moved}; done`.)

    **Before strangers come in, open one backup that this server has made itself.** (The one of step 10 was made on the old machine.) Fetch the newest file to your own computer: `wylls-w4-<date and time>.tar.cms`. At Cloudflare that needs only the dashboard, neither the server nor `rclone`: "R2 object storage" → the bucket → "…" beside the file → "Download" ([their page](https://developers.cloudflare.com/r2/objects/download-objects/)). Then, as in step 10, and delete this copy afterwards too:

    ```
    node scripts/devnet/production/state-backup.mjs check <the file> --key ~/wylls-backup-key/wylls-backup-key.pem
    ```

    **After the walk-through the door is closed again**, until the opening day. (The walk-through is this step, the same phone once more on the next day, and a practice of the alarm and of closing the door.) `systemctl disable --now wylls-tunnel`; the world goes on behind it. (`cutover public --go`, given once more, would open it.)

    **Then the second release, the one with the terms.** The first one goes without them: what they say about visitors' records is true only when the new gateway runs here and the old machine's records are gone. So those go first (step 18, the last point). Then put the release in place whose terms and privacy page have no blank left, as the head of this page says ("A newer release…"). The door stays closed meanwhile: `activate` does not touch the tunnel. Look once, on the server: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:41240/frontier/frontier/terms.html` must say 200, and the same for `privacy.html`.

    Steps 16 and 17 come after it: the AI players' server is behind the same tunnel, so whoever opens the door to try it opens the game to everybody, and by then the terms have to be there. When the trial is over, close the door again. On the opening day: `systemctl enable --now wylls-tunnel`.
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

**To close the door with a phone alone.** Two ways, **neither tried yet**: they are put together from the two companies' help pages (seen 2026-12-31), and those say nothing about a phone. Try both during the walk-through, count the seconds, and correct what stands here. The phone needs the passwords of both accounts, the root password, and the authenticator app.

- **The console of the server's provider** closes the door itself, so begin with it. At Akamai ([their page](https://techdocs.akamai.com/cloud-computing/docs/access-your-system-console-using-lish)): https://cloud.linode.com → "Linodes" → the server → "Launch LISH Console", top right. Log in as `root` with the root password of step 5 (`harden.sh` takes passwords away from SSH, not from the console), and type `systemctl disable --now wylls-tunnel`. When no console appears, the network may keep port 8181 shut: try mobile data.
- **A rule at Cloudflare**, made beforehand and kept as a draft. In the dashboard of `<domain>`: Security → "Security rules" → "Create rule" → "Custom rules" ([their page](https://developers.cloudflare.com/waf/custom-rules/create-dashboard/)); Rule name `close the door`; "Edit expression", `(http.host eq "world4.<domain>") or (http.host eq "mcp.<domain>")`; Choose action "Block"; "Save as Draft". To close the door, open the rule and press "Deploy". (Their page does not say how a draft is switched on later. Look for it during the walk-through; if there is no such button, make the same rule anew and end with "Deploy".) From then on a visitor gets an error (403) and no order comes in. A page that is open already may go on showing the world: [a connection that stands is not looked at again](https://developers.cloudflare.com/network/websockets/). On the server nothing has changed, so the watch says that the public page cannot be opened (HTTP 403). That is right: close the door itself as soon as you can, and take the rule away only after that.

**A server without AI residents** (the move with `--without-residents`): in `/etc/wylls/status.env`, add `--without residents` to `WATCH_EXTRA_ARGS`, or the watch misses them, and take `--supervisor /run/wylls/status/supervisor-health.json` out of `STATUS_EXTRA_ARGS`, or `wylls-status` says FAIL at every look: nobody writes that file there. **When they act on this server later, undo both**, or nobody hears that they stop. The watch reads that file at every look, so nothing has to be started anew. If it was forgotten, the watch says so itself, once a day.

**AI residents that gave up** (the watch: "gave up and need a person"): each of them ended eleven times in a row, for instance because the gateway or the herald was away for half an hour. When that is over: `systemctl restart wylls-ai-supervisor`. (One that says `max-turns` has made all the decisions of its life: no restart helps.)

## If it goes wrong

`$N $B/world-move.mjs back --go` on the server stops everything that writes or lets people in. What comes then depends on how far you were.

- **Before step 12:** nothing has happened on the server. Delete `MOVED-TO-SERVER` on the old machine and start its programs again.
- **After step 12, before step 14:** nobody has come in from outside, but the world has run on the server, and its state is the newer one. Carry it back first (below), or the old keeper has forgotten the marches of the meantime. Then start the old machine's programs again.
- **After step 14 the way is forward.** Visitors have come in under `world4.<domain>`, and a village without a wallet is kept by their browser under that name. The old machine's own address is another one: whoever goes there finds no village. So mend the server, or build a new one under the same name ("the server is lost", below). The old machine can keep the turns going meanwhile (carry the state back), but under its own address only. (It could serve the same name through the same tunnel. Nobody has written those steps or tried them.)

**Carrying the state back.** On the server: `$N $B/../state-backup.mjs pack --last --server --recipient /etc/wylls/backup-recipient.pem --out <directory>`. (It puts the open copy into memory. After about two weeks the state no longer fits there: `mkdir -m 700 /root/open`, and `TMPDIR=/root/open` in front of the command.) On your own computer: `open`. On the old machine: `state-backup.mjs lay <opened directory> --old-machine <run directory> --residents-config … --mcp-keys …`; it keeps that machine's own settings files and renames what was there. It also takes `MOVED-TO-SERVER` away. Then give its loops their names back (step 15) if they had been renamed, start the programs there again, and delete the opened directory (step 11 says why).

## Backup, and what to do when the server is lost

`../state-backup.mjs` makes one encrypted file of everything that cannot be made again (`STATE` in `move-lib.mjs`). `wylls-backup.timer` runs it every hour once the server has the public half of your key.

1. On your own computer, once: make the key. It asks twice for a passphrase of your own. Typed again later it makes nothing (without the question in front, `openssl` would empty the old key before it asks for anything).

    ```
    mkdir -p -m 700 ~/wylls-backup-key
    [ -s ~/wylls-backup-key/wylls-backup-key.pem ] && echo "There is a key already. Nothing was made." || openssl req -x509 -newkey rsa:4096 -days 7300 -subj /CN=wylls-backup -keyout ~/wylls-backup-key/wylls-backup-key.pem -out ~/wylls-backup-key/wylls-backup-recipient.pem
    ```

    Keep `wylls-backup-key.pem` in two places (here and on a USB stick), and the passphrase in two others (a password manager and paper), never beside the file. **Without both nobody can open a backup, you neither.** Whether they fit is seen in step 10, before anything is stopped.
2. Put `wylls-backup-recipient.pem` on the server as `/etc/wylls/backup-recipient.pem` (mode 0644), and in `/etc/wylls/backup.env` say how a file is sent away (and give that place a rule that deletes after 14 days: here old files go by themselves, there they do not). Then `cutover public --go` starts the timer and makes the first backup at once, before it opens the door. A backup that fails, or is not sent, raises an alert; so does a newest backup that is more than 12 hours old (`world-watch.mjs --backups`).
3. Now and then, on your own computer: `state-backup.mjs check <newest file> --key ~/wylls-backup-key/wylls-backup-key.pem` (step 15 says how it is fetched).

**It grows.** The keeper writes some 10 MB a day into its journal and never tidies it, and reads some 17 MB a day of the chain; the judges' record gets some 12 MB a day once the wide land is open (packed hardly anything). A month after World 4's repair a packed file has about 320 MB: some 18 GB for the files that stay here, and some 86 GB for the hourly files of 14 days in the place that they are sent to.

What the keeper has read of the chain is in it up to 1,024 MB (`WYLLS_BACKUP_FEED_MAX_MB` in `/etc/wylls/backup.env`; the last copy of a move always has it). World 4 passes that one to two months after its repair. From then on, and whenever it cannot be copied, an hourly backup is made without it and says so in its log. A world that is rebuilt without it works, but its keeper first reads the whole history again, about one transaction a second (`rpc_feed_gap_ms` and `rpc_min_gap_ms` in `keeper.toml`; no faster than your RPC plan allows), and settles nothing until it is through: that is days.

**What the herald has read is not in it** (it is public, and grows by some 17 MB a day). Fetch a copy of it to your own computer now and then, once a week for example; nothing stops for it. Each time into a new directory, the list first:

```
D=~/wylls-history-$(date +%F); mkdir $D
A=root@<server>:/var/lib/wylls/herald/data/findex/archive; scp "$A/manifest.json" "$A/seg-*.log" $D/
```

A new server gets the newest one in step 9 and reads only what came after it. Without one it reads the whole season before the world can go on: a month after the repair 22 hours at the pace that is set, nine with `HERALD_RPC_MIN_GAP_MS=100` and an RPC that answers in a tenth of a second. Most pages of past turns and the names in old battle reports are then gone for good, and if the RPC no longer keeps the beginning, there is no world at all.

No visitor's address is in a copy, and nothing that would tell one. `quotaSecret` and `sponsorJoin.secret` of the gateway's state stay out: with them somebody could work out from the backup which addresses played that day. So do the addresses that an older gateway wrote down itself. The tool says what it took out, and a gateway that starts without them makes new values. What that costs on that day stands in step 10; it is the same after a restore.

The hourly backup puts its open copy beside the state itself (`/var/lib/wylls/backup-open`) and takes it away at its end, however it ends; after a power cut at the next hour. It always leaves 1 GB of that disk free for the world: with less room it leaves out what the keeper has read of the chain, and with still less it makes no backup and raises an alert. While one of these commands works that you give by hand, the state lies open in a folder of its own. Ctrl-C and a closed window take it away; after a `kill -9` or a power cut run any of them once more, it removes what is left and says so. If you had put `TMPDIR=…` in front, do it again with the same one: a command looks only where it would put its own copy.

The server is lost: **switch it off on its provider's page, never from inside, and never switch it on again**, also when it seems dead: one that merely cannot be reached goes on settling turns. (At Akamai: https://cloud.linode.com → "Linodes" → the server → "Power Off", top right. Wait until it is off.) Two keepers must never run, and the old one starts together with its server: [the provider switches a server on again that went off by itself](https://techdocs.akamai.com/cloud-computing/docs/recover-from-unexpected-shutdowns-with-lassie), after a crash as well as after a `poweroff` that was typed on it. Delete it there once the new one has settled a turn (step 13).

Then do steps 5 to 9 on a new server, step 9 with your newest copy of the history (`scp ~/wylls-history-<day>/* root@<server>:/root/history/`; the world stands still until its herald has caught up). On your own computer, with the newest backup (step 15 says how it is fetched):

```
node scripts/devnet/production/state-backup.mjs open <newest file> --key ~/wylls-backup-key/wylls-backup-key.pem --to ~/opened
scp -r ~/opened root@<server>:/root/opened
```

On the server:

```
$N $B/world-move.mjs cutover state --from /root/opened --restore --go && rm -rf /root/opened
$N $B/world-move.mjs cutover writers --old-machine-stopped --go
$N $B/world-move.mjs cutover public --go
```

**Was the door closed before? Close it again right after this:** `systemctl disable --now wylls-tunnel`. The last line opens it, and it cannot be left out, for only it starts the watch and the backup.

On your own computer `rm -rf ~/opened`, as soon as the first line has said OK (step 11 says why).

No new server yet? The old machine can keep the turns going meanwhile (visitors do not reach it under `world4.<domain>`): `state-backup.mjs lay ~/opened --restore --old-machine <run directory> --residents-config … --mcp-keys …`, then give its loops their names back (step 15) and start them. As soon as `lay` has said `OK   laid`, `rm -rf ~/opened`: every wallet's key lies open in it. When the new server is ready, that is a move again (step 10).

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
