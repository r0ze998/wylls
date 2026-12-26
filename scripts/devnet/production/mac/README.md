# World 4 comes back by itself after this Mac restarts

For the time until a server runs the world. These are templates: nothing here is installed, and `mac-jobs.mjs` installs nothing either.

## What it does

`mac-jobs.mjs` writes one launchd job for each program: herald, keeper, world-goals (the judges), gateway, tunnel, residents, mcp, awake (keeps the Mac from sleeping) and watch (looks every five minutes and tells you, once you have said where: step 2 below). Each job starts the loop script that you start by hand today, so the options stay in one place.

In front of each program stands `mac-job.sh`:

- **Never two.** If the program runs already, started by hand, the job stays away. Two keepers with the same keys would work against each other.
- **Never after the move.** `state-backup.mjs pack --last` leaves `MOVED-TO-SERVER` in the run directory. While it is there, no program of the world starts here, and the watch stays quiet: the server has its own. A last copy that was cut off before it was whole moved nothing: the jobs see that, and the world goes on here.
- **In order.** The keeper, the judges, the gateway, the tunnel and the residents wait until the network and the herald answer.

The keeper counts its own money (days left, wallets that can pay) in a file beside its journal. The watch hears it through the herald, so the herald's line in its loop script needs `--keeper-health <run directory>/keeper-a/keeper.journal.sqlite.health.json`; `mac-jobs.mjs` says NOTE while it is missing.

The watch asks about the world, and also whether the MCP server answers and whether the AI residents act, when their jobs are in your settings. A watch loop that you started by hand does the looking alone: the job leaves it to that one.

**To stop the AI residents yourself:** put an empty file `HALT` into their state directory. That is no alarm; the watch only mentions it. Delete the file, and they act again.

## What it cannot do

- **Somebody must log in.** With FileVault on, a Mac that restarts waits at the password screen, and nothing of the world runs until the password is typed. After a power cut at night the world stands still until morning. Only a server solves this.
- **An update restarts it too.** A Mac that installs macOS updates by itself restarts for them at night, and then waits for that password. Until the world has moved, switch it off: System Settings → General → Software Update → the mark beside "Automatic Updates" → "Install macOS updates". Leave "Install system data files and security updates" on. Install the others yourself, when somebody is there to log in.
- **A closed lid is sleep.** The `awake` job stops the Mac from falling asleep when nobody uses it. It does not help when the lid is closed or the battery is empty.
- **The public link changes.** A quick tunnel gets a new name at every start. The `tunnel` job writes the new name into `public-host` and starts the herald's job again with it, but the link that players had is dead. A herald that you started by hand is left alone and refuses the new name: the tunnel's log then says so, and what to do. A fixed link needs a domain.
- **An empty wallet stays empty.** The keeper's loop gives up after five quick deaths and then needs a person. The `keeper` job does not overrule that; the watch tells you. Before you start a keeper that stood still for lack of money, look whether it is enough now (0: yes; 3: no, it prints what to add): `bin/frontier-keeper --config keeper-a/keeper.toml --check-funding` in the run directory.

## Putting them in (a person does this)

1. Copy `mac.example.json` to a place outside the repository, fill it in, then: `node scripts/devnet/production/mac/mac-jobs.mjs --settings <file> --out <directory>`. The jobs hold the path of this checkout and of the others you name: they must stay where they are.
2. **Say whom the watch tells.** Without this it writes what it finds into its own log, and nobody hears of it. In a terminal window, in the folder of this checkout:

    ```
    node scripts/devnet/production/ask-secrets.mjs alert --world 4
    ```

    It asks (in Japanese; `--en` for English) and shows nothing of what you paste. It wants two addresses. `WYLLS_ALERT_URL` is your channel: a Discord or Slack webhook, or an ntfy topic. `WYLLS_HEARTBEAT_URL` is an outside service that tells you when the pings from here stop: nothing else notices that this Mac sleeps, is off or has no network. Answer `none` if you do without it. Then it sends a test message: look whether it arrives. Only after that it writes `~/.wylls-watch/world-4/alert.env`, which nobody but you can read. The addresses are secrets, so they stand in no repository and in no other settings file.

    To change one later, start it again: Enter keeps a value. To send a test by itself: `node scripts/devnet/alert.mjs --test --env-file ~/.wylls-watch/world-4/alert.env`. `mac-jobs.mjs` says WARN as long as one of the two is missing.
3. Read the files. Then `cp <directory>/*.plist ~/Library/LaunchAgents/`.
4. They start at your next login. To load one now: `launchctl bootstrap gui/$UID ~/Library/LaunchAgents/<label>.plist`. What runs already, started by hand, goes on; its job stays away until the next restart.
5. Look: `launchctl print gui/$UID/<label>`, and the `launchd-w4-*.log` files in your log directory.

A job starts its program again when it ends, also when you end it with `kill`. The keeper is the exception: if its loop ends, it stays off until `launchctl kickstart gui/$UID/local.wylls.w4.keeper` or the next login. To stop one on purpose: `launchctl bootout gui/$UID/<label>`; it comes back at the next login. To keep it off: `launchctl disable gui/$UID/<label>`.

To take all of them out: `bootout` each, then delete the files from `~/Library/LaunchAgents`.

**Before the last copy for a move**, `bootout` the keeper, world-goals, gateway and residents jobs instead of killing their programs: a killed one is started again.

## While the world catches up

World 4 is repaired on this Mac, before it moves to a server. How: `docs/frontier/devnet/WORLD4-DEPLOY-RUNBOOK.md` §10. It takes hours (in a stand-in world 1,049 turns took about 13 with the public RPC, and about 4 with an RPC of one's own), and it has never been done on the real chain. Before it starts, in this order:

1. **Somebody is told.** Step 2 above, with both addresses, and the test message arrives.
2. **The Mac stays up.** On the mains, the lid open, and no macOS update that installs itself (above).
3. **Four jobs are loaded** (steps 3 and 4 above): `watch` and `awake`, which work at once, and `herald` and `world-goals`, which stay away from the ones that you started by hand and bring them back after a restart. Copy only these four. Whatever lies in `~/Library/LaunchAgents` starts at the next login; so `tunnel`, `gateway`, `residents` and `mcp` wait until the game opens again. **`keeper` comes last, when the keeper of the repair runs.** Loaded while none runs, it starts the one that is in the run directory: the old one, or the new one before anybody said so.
4. **The herald hears the keeper** (`--keeper-health`, above). Without it nobody sees how much money is left.
5. **The watch knows that the door is closed**, if you close it: `echo "World 4 is repaired" > ~/.wylls-watch/world-4/door-closed`. Without this it tells you every six hours that nobody can open the game. Delete the file when you open it again.

What the watch tells you meanwhile:

- Before the keeper settles again: turns are late, at once and every six hours.
- Within the hour after it began to, at night too: one note, "it catches up", with the turns that are left, how many it settles an hour and about how many hours that takes. Or, if it is not fast enough, that.
- Then the same note every six hours by day, with a smaller number each time, and nothing at night. It is no alarm.
- 「直りました」("it has caught up") once, at the end, when no turn is late any more. It does not come before: that turns move again is not the end.
- As an alarm (「対応が必要です」), at any hour, what is no part of a repair: no turn is settled for 25 minutes; one region hangs, or all of it is hardly faster than the clock (it takes up to 75 minutes to see that); the keeper is silent; its money ends.

How it goes, at any time (this only reads and starts nothing):

```
node scripts/devnet/world-catchup.mjs --world 4
```

It shows the turns that are still missing, how many were settled in the last hour, the SOL that is left and the SOL that it takes. The last line says it in one sentence: it goes well, it is too slow, or the money ends first. In the keeper's first hour it says that it is too early. "Too slow" means that it takes more than 48 hours; the watch is quiet as long as the turns go up at least twice as fast as the clock. (`--en`: in English. The herald runs without `--keeper-health`? Add `--file <run directory>/keeper-a/keeper.journal.sqlite.health.json`.)

If it is interrupted, start the keeper again with the same journal: it goes on where it was. What it had written before still holds SOL; that comes back 48 hours after each was written, but only while the keeper runs.

It is over when the command says so (`http://127.0.0.1:41240/h/status`: `"settling":{"state":"ok"`). Let the keeper run on: most of the SOL comes back in the two days after that.

## Logs

Nothing on this Mac deletes a log: neither the `launchd-w4-*.log` files nor those of loops that you started by hand. And a gateway whose code does not know `quotaSecret` yet writes visitors' addresses into its log. The privacy page says that logs are kept for about 30 days and that the gateway writes no address. So the page comes out after the move, and once these logs are gone.

**Before you stop a program that you started by hand** (because its job takes over, or for the move), look where it writes: `lsof -a -p <its process number> -d 1,2` names the file. After that nobody looks there any more. World 4's gateway writes to `~/Projects/wylls-grok-state/logs/devnet-gateway-w4.log`, which is neither `logDir` nor the run directory, so the lines below do not find it; its herald, keeper and tunnel write beside it. Note such files, and delete them after the move by their full names, never by a pattern: other records lie in that folder.

**Nothing is deleted before the owner has seen the list of files and said yes:** it cannot be undone. What goes, what stays and who looks first: `docs/frontier/devnet/WORLD4-LAUNCH-CHECKLIST.md`, chapter 8. The lines below only show what is there; delete afterwards each file on the list by its full name, never by a pattern. `<log directory>` is `logDir` of your settings; the run directory has some logs too.

- Take World 4's jobs out first ("To take all of them out", above): they still write one line into their logs at each login.
- Another world that still runs needs its logs and its state file. They stay.
- `seg-….log` files stay, whatever their age. They are no logs but what the keeper and the herald have read of the chain.
- The MCP server deletes lines older than 14 days only while it runs. Once it is stopped here for good, its record is on the list too, together with the `.salt.` file beside it: with both, somebody could work out the callers' addresses. `<audit file>` is `WYLLS_MCP_PUBLIC_AUDIT` in its settings file. (No MCP server here: leave out the last line.)

```
find <log directory> <run directory> -maxdepth 1 -name '*.log' -exec ls -l {} +
find <run directory> -name '*relay-state*' -exec ls -l {} +
ls -l <audit file>*
```

## Test

`test/mac-lib.test.mjs` reads what stands in the jobs. `test/mac-jobs.test.mjs` writes them for a made-up run directory and starts what they name, as launchd would: after a restart, a second time, with a program already running, and after the move. `test/mac-scripts.test.mjs` runs the scripts in front of them. launchd itself takes no part, and no real restart was made.
