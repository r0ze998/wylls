# World 4 onto a server

Three programs, run in this order on a fresh Ubuntu 24.04 x86_64 server. Each one only says what it would do until `--go`, and each may be run again: what is done is left alone. Nothing is ever deleted; what is replaced is kept in `/etc/wylls/backup/`.

| program | what it does |
|---|---|
| `harden.sh` | packages, users, directories, SSH with keys only, firewall, nginx basics, log sizes |
| `install.sh` | one commit = one build: checks the build, Node and cloudflared against their sha256, makes the release, puts units and settings in place, fills what you give it |
| `world-move.mjs` | the move itself (`settings`, `cutover readers`, `state`, `writers`, `public`), `back`, `where` |

A newer release on a server that already runs is `../vps-release.mjs activate` and `rollback`.

## Every step a person must do

Before:

1. Rent the server (Ubuntu 24.04, x86_64) with your SSH key; log in once with the key.
2. Get the domain and put it on Cloudflare. On your own computer: `cloudflared tunnel login`, `cloudflared tunnel create wylls`, and one DNS route for each of the two names (`cloudflared tunnel route dns wylls <name>`). Keep the tunnel's JSON file and its id.
3. Get a devnet address from an RPC provider.
4. Run the workflow `linux-release.yml` on the commit you want, and download its build.
5. Put into one directory on the server, for example `/root/wylls-stage`: the build with `SHA256SUMS.tarball`; Node 20 for linux-x64 with `SHASUMS256.txt`; `cloudflared-linux-amd64` with `cloudflared.sha256` (the value the release page shows); `ruleset-hash` (`rulesetHash` in the running world's `/h/season`); and `repo/`, a clone checked out at that commit and owned by root.

On the server, as root (`B` is `repo/scripts/devnet/production/bootstrap`):

6. `bash $B/harden.sh`, read it, then `--go`. Before you close the window, log in a second time in another one.
7. `bash $B/install.sh --commit <40 hex> --stage /root/wylls-stage --world-host <name> --mcp-host <name> --tunnel-id <id>`, read it, then `--go`. It ends by naming what is still missing.
8. Write the RPC address into `/etc/wylls/credentials/rpc.env`, the alert channel into `alert.env`, the addresses of the paying wallets into `/etc/wylls/watch-wallets.json`; put the tunnel's JSON at `/etc/wylls/credentials/cloudflared-tunnel.json` (mode 0400). Run step 7 with `--go` again. Send yourself a test alert (`scripts/devnet/alert.mjs --test`).
9. Unpack Node from the stage directory, or use `/opt/wylls/releases/<commit>/node/bin/node`, for the next steps. `node $B/world-move.mjs cutover readers --commit <40 hex> --go`. Then wait until `where` says that the herald has caught up. The world still runs on the old machine.

The move (players notice from here on):

10. On the old machine: switch off whatever starts the keeper, gateway, judges and AI residents again, stop them, and take the last copy. Bring it to the server and open it.
11. `node $B/world-move.mjs cutover state --from <directory> --go`
12. `node $B/world-move.mjs cutover writers --old-machine-stopped --go`. **Say this only if it is true:** two keepers or two gateways with the same wallets spend against each other.
13. Watch one turn being settled.
14. `node $B/world-move.mjs cutover public --go`
15. Open the address on a phone that has never been there, with mobile data, and join. Restart the server once, and look again.
16. Give keys to the AI players that need one (`bin/wylls-mcp-key.mjs add`): the token is shown once.

If it goes wrong: `node $B/world-move.mjs back --go` stops everything that writes or lets people in. If the server's keeper or gateway ever ran, the server's state is the newer one: carry it back before the old keeper starts.

## Rehearsal

```
(cd permutation-gateway && npm ci --ignore-scripts)
(cd workstreams/03-composability/mcp && npm ci --ignore-scripts)
node scripts/devnet/production/bootstrap/rehearse.mjs
```

It runs all of the above, twice each, on a made-up machine in a temporary directory, with made-up secrets, and starts every service from the shipped unit files. The head of `rehearse.mjs` says what is real, what is a stand-in, and what only a real server can prove.
