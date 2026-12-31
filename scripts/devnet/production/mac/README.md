# World 4 comes back by itself after this Mac restarts

For the time until a server runs the world. These are templates: nothing here is installed, and `mac-jobs.mjs` installs nothing either.

## What it does

`mac-jobs.mjs` writes one launchd job for each program: herald, keeper, world-goals (the judges), gateway, tunnel, residents, mcp, awake (keeps the Mac from sleeping) and watch (looks every five minutes and tells you, once you have said where: step 2 below). Each job starts the loop script that you start by hand today, so the options stay in one place.

In front of each program stands `mac-job.sh`:

- **Never two.** If the program runs already, started by hand, the job stays away. Two keepers with the same keys would work against each other. (The `keeper` job waits beside the other one, and starts its own when that one ends.)
- **Never after the move.** `state-backup.mjs pack --last` leaves `MOVED-TO-SERVER` in the run directory. While it is there, no program of the world starts here, and the watch stays quiet: the server has its own. A last copy that was cut off before it was whole moved nothing: the jobs see that, and the world goes on here.
- **Never the old keeper.** The repaired keeper takes the place of the old one under the same name, `bin/frontier-keeper`. The `keeper` job looks into that program each time before it starts its loop, and does not start the one from before the repair: with SOL in its wallets it would spend them and still not catch up. Its log says so, and `mac-jobs.mjs` says NOTE as long as it lies there. **Only the job looks.** A loop that runs already, or that somebody starts by hand, starts whatever lies there: so end the loop before anybody exchanges that program. (World 3's keeper is such an older one: start that one by hand.)
- **In order.** The keeper, the judges, the gateway, the tunnel and the residents wait until the network and the herald answer. The keeper waits 5 minutes, and then starts all the same: with an RPC of its own it needs neither.
- **The keeper never gives up.** Its loop does, after five quick deaths, and without the keeper the world stands still. So its job starts the loop anew: after 1 minute, then 2, then 4, and from then on every 5, and each time it asks first whether it may (the three "never" above). The watch tells you when it dies again and again.

The keeper counts its own money (days left, wallets that can pay) in a file beside its journal. The watch hears it through the herald, so the herald's line in its loop script needs `--keeper-health <run directory>/keeper-a/keeper.journal.sqlite.health.json`; `mac-jobs.mjs` says NOTE while it is missing.

The watch asks about the world, and also whether the MCP server answers and whether the AI residents act, when their jobs are in your settings. A watch loop that you started by hand does the looking alone: the job leaves it to that one.

**To stop the AI residents yourself:** put an empty file `HALT` into their state directory. That is no alarm; the watch only mentions it. Delete the file, and they act again. One of them alone: the same with a `HALT` in its own folder there. (A supervisor from before 2026-12-26 deletes that one and starts the resident again.)

## What it cannot do

- **Somebody must log in.** With FileVault on, a Mac that restarts waits at the password screen, and nothing of the world runs until the password is typed. After a power cut at night the world stands still until morning. Only a server solves this.
- **An update restarts it too.** A Mac that installs macOS updates by itself restarts for them at night, and then waits for that password. Until the world has moved, switch it off: System Settings → General → Software Update → the mark beside "Automatic Updates" → "Install macOS updates". Leave "Install system data files and security updates" on. Install the others yourself, when somebody is there to log in.
- **A closed lid is sleep.** The `awake` job stops the Mac from falling asleep when nobody uses it. It does not help when the lid is closed or the battery is empty.
- **The public link changes.** A quick tunnel gets a new name at every start. The `tunnel` job writes the new name into `public-host` and starts the herald's job again with it, but the link that players had is dead. A herald that you started by hand is left alone and refuses the new name: the tunnel's log then says so, and what to do. A fixed link needs a domain.
- **An empty wallet stays empty.** No start puts money into it; the watch tells you before it ends. When you have added some, look whether it is enough now (0: yes; 3: no, it prints what to add): `bin/frontier-keeper --config keeper-a/keeper.toml --check-funding` in the run directory.

## Putting them in (a person does this)

1. Copy `mac.example.json` to a place outside the repository, fill it in, then: `node scripts/devnet/production/mac/mac-jobs.mjs --settings <file> --out <directory>`. The jobs hold the path of this checkout and of the others you name: they must stay where they are.
2. **Say whom the watch tells.** Without this it writes what it finds into its own log, and nobody hears of it. In a terminal window, in the folder of this checkout:

    ```
    node scripts/devnet/production/ask-secrets.mjs alert --world 4
    ```

    It asks (in Japanese; `--en` for English) and shows nothing of what you paste. It wants two addresses. `WYLLS_ALERT_URL` is your channel: a Discord or Slack webhook, or an ntfy topic. `WYLLS_HEARTBEAT_URL` is an outside service that tells you when the pings from here stop: nothing else notices that this Mac sleeps, is off or has no network. Answer `none` if you do without it. Then it sends a test message: look whether it arrives. Only after that it writes `~/.wylls-watch/world-4/alert.env`, which nobody but you can read. The addresses are secrets, so they stand in no repository and in no other settings file.

    To change one later, start it again: Enter keeps a value. To send a test by itself: `node scripts/devnet/alert.mjs --test --env-file ~/.wylls-watch/world-4/alert.env`. `mac-jobs.mjs` says WARN as long as one of the two is missing.
3. Read the files. Then `cp <directory>/*.plist ~/Library/LaunchAgents/`.
4. They start at your next login. To load one now: `launchctl bootstrap gui/$UID ~/Library/LaunchAgents/<label>.plist`. What runs already, started by hand, goes on; its job stays away until the next login (see "A job that stayed away", below). Only the keeper's waits for its turn.
5. Look: `launchctl print gui/$UID/<label>`, and the `launchd-w4-*.log` files in your log directory.

**A job that stayed away does not take over.** It saw that its program runs already, started by hand, and ended; launchd leaves it alone until your next login. So when you stop such a program, to put a newer one in its place, nothing starts it again, although its job is loaded. (The keeper's job is the exception: it waits, and starts the keeper within two minutes after the other one has ended.) For the herald: stop its loop first, then the herald; wait a minute; then look.

```
ps -axo pid,ppid,command | grep -E 'world4/(run-herald-w4|bin/frontier-herald)' | grep -v grep
```

- One herald runs: that is the new one, started by its job. Do nothing.
- None runs: start it, once. With the job loaded: `launchctl kickstart gui/$UID/local.wylls.w4.herald`. Without it: `nohup /bin/zsh <run directory>/run-herald-w4.sh >/dev/null 2>&1 &`. Then look again: one loop and one herald.

A job that did start its program starts it again when it ends, also when you end it with `kill`. To stop one on purpose: `launchctl bootout gui/$UID/<label>`; it comes back at the next login. To keep it off: `launchctl disable gui/$UID/<label>`.

To take all of them out: `bootout` each, then delete the files from `~/Library/LaunchAgents`.

**Before the last copy for a move**, `bootout` the keeper, world-goals, gateway and residents jobs instead of killing their programs: a killed one is started again.

## While the world catches up

World 4 is repaired on this Mac, before it moves to a server. How: `docs/frontier/devnet/WORLD4-DEPLOY-RUNBOOK.md` §10. It takes hours, more with the public RPC than with one of your own, and it has never been done on the real chain.

**Until the old keeper is stopped and the repaired one lies in its place, send no SOL to the keeper's wallets**, whatever the watch says about them: the old keeper would spend it and still not catch up. (The wallet that pays the players' fees is another one, and no part of the repair: while the door is closed it can wait.)

Before it starts, in this order:

1. **Somebody is told.** Step 2 above, with both addresses, and the test message arrives.
2. **The Mac stays up.** On the mains, the lid open, and no macOS update that installs itself (above).
3. **Four jobs are loaded** (steps 3 and 4 above): `watch` and `awake`, which work at once, and `herald` and `world-goals`, which stay away from the ones that you started by hand and bring them back after a restart. (When the herald is exchanged, its job does not take over by itself: "A job that stayed away", above.) Copy only these four. Whatever lies in `~/Library/LaunchAgents` starts at the next login; so `tunnel`, `gateway`, `residents` and `mcp` wait until the game opens again. **`keeper` comes last, when the repaired keeper runs and turns are settled again.** The repair starts that one by hand, with its loop. Then copy this job too, and load it (`launchctl bootstrap gui/$UID ~/Library/LaunchAgents/local.wylls.w4.keeper.plist`): it waits beside the loop, and takes over when that one ends. A loop alone gives up for good after five quick deaths. Do not load it earlier: it would start the repaired keeper as soon as that one lies in the run directory and no other runs, before anybody said so. (The old one it does not start.)
4. **The herald hears the keeper** (`--keeper-health`, above): without it nobody sees how much money is left. **And it asks the same RPC.** If the keeper gets an RPC of its own for the repair, the herald gets the same one ("An RPC of its own", below, does both). On the public RPC it reads less than such a keeper writes: the page would fall hours behind, and the watch with it, while the repair goes well. `mac-jobs.mjs` says NOTE as long as the two differ.
5. **The watch knows that the door is closed**: `echo "World 4 is repaired" > ~/.wylls-watch/world-4/door-closed`. Without this it tells you every six hours that nobody can open the game, and never that all is well again. Delete the file when you open the door. (The game opens for strangers all the while? Then leave this out.)
6. **The AI residents are left out**: `"residents": null` in your settings, as in the example. Each of them stops for good after 500 decisions, and that is no part of the repair. (So it is in every version before #1054. From the one that has `workstreams/13-citizens/resident/devnet/limits.mjs` on there is no such limit.) If they are in your settings all the same, then behind a closed door one that has stopped is a quiet message of its own, once a day; with the door open it is an alarm.

    **Put them back when they act again**, that is after they were started with a version without that limit. Fill in `"residents"`, make the jobs anew (step 1 above), copy the files of `residents` and `watch` to `~/Library/LaunchAgents`, and load `residents`. **Then load `watch` anew.** The one that is loaded still has the old settings: with those nobody hears that the residents stop.

    ```
    launchctl bootout gui/$UID/local.wylls.w4.watch
    launchctl bootstrap gui/$UID ~/Library/LaunchAgents/local.wylls.w4.watch.plist
    ```

    If this was forgotten, the watch says so itself, once a day, as soon as the door is open.
7. **Ask whether all of it is so**, five minutes after the last change (this only reads, and starts nothing):

    ```
    node scripts/devnet/world-catchup.mjs --world 4 --before
    ```

    It says, as the watch saw it last, whether 1, 4, 5 and 6 are so and the watch itself runs, names whatever else is broken and would ring on through the repair, and answers in its last line whether it can begin. It cannot see 2, nor whether the other three jobs of 3 are loaded, nor whether both ask the same RPC (4).

    **As long as the old herald runs, the answer is "not yet"**: that one does not pass on what the keeper reports. This is no fault. Ask again five minutes after the new herald has started, before the old keeper is stopped, and go on only when the last line says that it can begin.

What the watch tells you meanwhile (this holds only when the check in 7 said yes):

- Before the keeper settles again: turns are late, at once and every six hours.
- Within the hour after it began to, at night too: one note, "it catches up", with the turns that are left, how many it settles an hour and about how many hours that takes. Or, if it is not fast enough, that.
- Then the same note every six hours by day, with a smaller number each time, and nothing at night. It is no alarm.
- 「直りました」("it has caught up") once, at the end, when no turn is late any more. It does not come before: that turns move again is not the end.
- As an alarm (「対応が必要です」), at any hour, what is no part of a repair: no turn is settled for 25 minutes; one region hangs, or all of it is hardly faster than the clock (it takes up to 75 minutes to see that); the keeper is silent, or dies again and again; its money ends.

How it goes, at any time (this only reads and starts nothing):

```
node scripts/devnet/world-catchup.mjs --world 4
```

It shows the turns that are still missing, how many were settled in the last hour, the SOL that is left and the SOL that it takes. The last line says it in one sentence: it goes well, it is too slow, or the money ends first. In the keeper's first hour it says that it is too early. "Too slow" means that it takes more than 48 hours; the watch is quiet as long as the turns go up at least twice as fast as the clock. (`--en`: in English. The herald runs without `--keeper-health`? Add `--file <run directory>/keeper-a/keeper.journal.sqlite.health.json`.)

If the keeper is interrupted, its loop or its job starts it again with the same journal, and it goes on where it was. What it had written before still holds SOL; that comes back 48 hours after each was written, but only while the keeper runs.

It is over when the command says so (`http://127.0.0.1:41240/h/status`: in `settling`, `"state":"ok"`). Let the keeper run on. For two more days the SOL in its wallets gets less, and that is no fault: what it left as a deposit comes back 48 hours after each turn was written. That is a part of what went out, not all of it.

## An RPC of its own

The public RPC is slow, and it may refuse for hours. If you pay a provider for one, put its address in like this. It can be done before the repair, in the middle of it or afterwards. In a terminal window, in the folder of this checkout:

```
node scripts/devnet/production/ask-secrets.mjs rpc --world 4
```

It asks (in Japanese; `--en` for English) for the address that the provider shows for **devnet**, and shows nothing of what you paste. Then it asks that RPC, once, which chain it serves: any other than devnet is refused. Then it wants to know whether the world has caught up or its repair is still to come or to end, and how many calls a second your contract allows. Nothing that runs has changed by then. It prints these lines, to be typed one after the other; the page does not open in between:

1. `mac-rpc.mjs stop`: the herald ends, and the keeper if it is the repaired one. The keeper from before the repair is left alone: the repair stops it and puts another in its place.
2. `mac-rpc.mjs switch`: from now on `keeper-a/keeper.toml` and `run-herald-w4.sh` name the new RPC first, and the public one second, for the hours when the first does not answer (what that means: below). No other line changes. If the repair has made its copies of the two already (`.before-repair`, `.repair`), they get the same lines, so its next steps fit.
3. `mac-rpc.mjs start`: the herald starts, and the keeper, but only if line 1 ended it and it has not run since: during the repair the keeper's start has its own moment. It looks whether both stay up. If the herald does not, it says so, and the keeper is started all the same: the turns go on without the page.

Without a keeper the world stands still. So whenever one of these ends and the keeper is off, the last line on the screen says so, with the one line that brings it back. Was one cut off, or its window closed? Type line 3: it first ends what line 1 had begun to end, then it starts both.

**Back to the public RPC**, at the pace that they had there: `mac-rpc.mjs back` in place of line 2. It deletes the provider's address and key from the run directory.

**While the first does not answer**, both go on with the public one. It answers about one call of a kind in a second and refuses the rest; they wait, and go on. So all is slower, and the gateway and the judges, which ask it too, can be refused now and then. For an hour that is no trouble. Does the first not come back, because the calls of the month are used up or the contract has ended? Then type "back to the public RPC", above: that brings the right pace too.

**When the world has caught up**, start `ask-secrets.mjs rpc` once more, keep the address with Enter, and choose "it has caught up", then the three lines. At the pace of the repair the calls of a month can run out.

The key is a secret. Helius takes it in a header: then it stands in one file, `rpc/header` in the run directory, which nobody but you can read. Where it has to stay in the address, the list of running programs (`ps`) shows it as long as the herald runs; the tool says so. The gateway and the judges stay on the public RPC, which is enough for them. None of this has been tried with a real provider yet.

## Logs

Nothing on this Mac deletes a log: neither the `launchd-w4-*.log` files nor those of loops that you started by hand. And a gateway whose code does not know `quotaSecret` yet writes visitors' addresses into its log. The privacy page says that logs are kept for about 30 days and that the gateway writes no address. So the page comes out after the move, and once the old records are gone.

**The old records are deleted only by the step for them in the launch checklist** (`docs/frontier/devnet/WORLD4-LAUNCH-CHECKLIST.md`, chapter 8; the step comes with the privacy page): after the move, each file by its name, and only when the owner has seen the list and said yes. Until that step stands there, delete nothing. What helps to make the list complete:

- **Before you stop a program that you started by hand** (because its job takes over, or for the move), look where it writes: `lsof -a -p <its process number> -d 1,2` names the file. After that nobody looks there any more. World 4's gateway writes to `~/Projects/wylls-grok-state/logs/devnet-gateway-w4.log`, which is neither `logDir` of your settings nor the run directory; its herald, keeper and tunnel write beside it, and so do programs that have nothing to do with World 4.
- World 4's jobs write one line into their logs at each login. Take them out first ("To take all of them out", above).
- The MCP server drops lines older than 14 days only while it runs. Once it is stopped here for good, its record belongs on the list, together with the `.salt.` file beside it: with both, somebody could work out the callers' addresses. The file is `WYLLS_MCP_PUBLIC_AUDIT` in its settings file.
- `seg-….log` files do not belong on it, whatever their age. They are no logs but what the keeper and the herald have read of the chain.

## Test

`test/mac-lib.test.mjs` reads what stands in the jobs. `test/mac-jobs.test.mjs` writes them for a made-up run directory and starts what they name, as launchd would: after a restart, a second time, with a program already running, and after the move. `test/mac-scripts.test.mjs` runs the scripts in front of them, and stop, switch, start and back with made-up programs. launchd itself takes no part, and no real restart was made.
