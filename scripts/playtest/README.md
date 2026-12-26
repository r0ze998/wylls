# Playtests of the War

Whole matches of the walletless War (75 turns, five ways to win, five AI rulers), played from the first turn to the end by
three kinds of player, one JSON record per match, and a comparison that pairs the same seat and seed before and after a
change. No key is made or used, nothing leaves the machine, every browser is muted.

| player | what it is good for | command |
| --- | --- | --- |
| **scripted** — seven human-like styles; three quick openings and three honest explorers | how often, and how early: thousands of matches in minutes | `baseline.mjs` |
| **browser** — presses the real page's own controls, desktop and phone | where the page leaves a person stuck: grey buttons, hidden choices, presses that do nothing, orders refused after the page suggested them, the same suggestion turn after turn | `permutation-gateway/demo/whole-match-play.mjs` |
| **claude** — an agent with a character, in a seat of words | why: where it was stuck, bored or felt cheated, in its own words | `seat.mjs`, [PLAYERS.md](PLAYERS.md) |

## The two commands

Node 20, after `npm ci --ignore-scripts` in `permutation-gateway`, `permutation-gateway/demo` and
`permutation-gateway/screens`.

```bash
node scripts/playtest/baseline.mjs --out <set>
```

Seven styles × six seats × seeds 1 to 200, and six openings and explorers × six seats × seeds 1 to 40 = 9,840 matches
(`--seeds 1..20` for a quick look). `--tree <checkout>` measures another commit with the same players. `--from <set>` takes over
the matches a finished set already holds where the same code played them (they keep the commit they were played on, `commits` in
`set.json` counts them, and `plays` is then not the digest of a set played anew). A run that was interrupted goes on when the
command is given again, and plays again what had hung or thrown. A match that does not answer for `--limit` seconds (300) is written down as one that hangs, and the rest is played
all the same; the command ends with 1 when a match hung, threw or had no result, and names it.

```bash
node scripts/playtest/compare.mjs <before> <after>
```

Pairs every match with the same player, seat and seed, and prints, in this order:

1. **how far each side is from the owner's targets** (below), and whether the change brought it nearer;
2. **the quickest wins**: how often each player wins, its earliest and its middle win before the clock, and how many came by
   turn 50, before and after;
3. each measure before and after, the difference with its 95 % range, and a verdict: better, worse, changed, or *no change
   shown* with the size of a change that could still hide.

A measure that rests on fewer than five seeds gets its values and no verdict. With five to twenty seeds the ranges are made wider
(`widening` in `lib/stats.mjs`), so a verdict from few seeds is honest but needs a large change: play 20 seeds or more where a
change of a few points matters. The engine's digest covers the match engine; whether the page or the Match Port differ is said
apart. A damaged set (a changed, missing or added file, records that cannot be read) is refused, with what is wrong with it.

### The targets

Set by the game's owner on 2026-12-26 (`WANTED` in `lib/targets.mjs`). They are directions for the work, not rules of the game:
a rule or a number is changed to reach one only when the owner has said yes to that change.

| | wanted |
| --- | --- |
| wins of a newcomer's play (`newcomer`, `first-timer`, `guided`, `curious`) | 15 to 25 % |
| wins of every other way of playing, the openings and explorers too | 10 to 60 % |
| turns on which nothing of the player's changed | 30 % or less |

There is no target for the earliest win and for the suggestions of the page that lead nowhere; both are told beside the targets.

### The openings and the honest explorers

The styles stand for people. An **opening** is one plan played as well as a script can, from the starting stores alone:
`opening-castles` (three castles on turn 2), `opening-marker` (the marker, its ruins, then carts to the great work),
`opening-science` (the marker, libraries, every point of science). It answers "how early can this be won?": a slightly other
order of play may win earlier, so an early win is proved and a late one is not. An **honest explorer** leaves for the marker on
turn 4 at a person's pace and uses what it finds (`explorer-project`, `explorer-learner`, `explorer-builder`): it shows what a
change against the openings costs the people who play that way. Both stand in tables of their own and in no rate over "all styles".

To check a set (its files against `SHA256SUMS`, its summary against its records, and, for scripted matches, every player on
every nation once more, watched and unwatched):

```bash
node scripts/playtest/verify.mjs <set> --tree <the checkout it was made on>
```

## Browser matches

```bash
node permutation-gateway/demo/build.mjs --out <built>
```

```bash
node permutation-gateway/demo/whole-match-play.mjs --dir <built> --out <set> --seeds 1,2,3,4,5,6 --rotate
```

`--rotate` plays world 1 with the first nation, world 2 with the next, and so on, each on both devices: twelve matches in six
worlds, which is enough for a comparison with a range. Without it every nation is played in every world.

`--player guided` does what the page's next-step button says and nothing else: a turn on which that leads nowhere is a
*stuck turn*, with the reason (`grey`, `hidden`, `map`, `nothing`, `refused`). `--player curious` also presses every control
it can see on a few turns. `turns/<match>.jsonl` keeps what was shown and pressed on every turn. `--pace real` plays at the
page's own 12 seconds a turn; the default moves the match's clock on when the player is done and the page has opened every army of
theirs that has arrived (the page does that itself, a few seconds into the turn; an army it never opens loses half its troops
without a battle, and the record counts those), and presses nothing on the new turn before the page has read the clock again (it
does so every quarter of a turn, and does not know of a jump; a turn it was too late for is counted). `--most 2` plays two of the missing matches and stops; the same
command goes on with the rest. A page that does not answer for `--limit` seconds (120) ends its match; a world
that stands still is kept as `frozen`; the command ends with 1 after either, and after an error on a page.

## Claude matches

`seat.mjs new | do | finish` play one match, `seat.mjs collect <set> <game> …` makes a set of the finished ones. The seat
tells what the page tells in words: names, costs, effects, what is possible now and why not, the outlook of a march, the fog of
war. `--view port` gives the player the six Match Port tools instead, with their schemas.

The news after a turn is the page's own (`lib/pagenews.mjs` calls the page's functions): its notices about the castles, the
technologies, the great works, the marker and the council, and its battle reports with the troops of both sides before and
after, and what became of them in the report's words ("held the field", "bounced home", "destroyed"), all of it from the battle's
own record. A set records which chair it was played on (`chairs` in `set.json`), and `compare` names it when two sets were played on
different ones: a change of the chair is a change of the player.

What only a newer page tells, the chair tells only on that page's checkout (`lib/seatcard.mjs`; nothing of it is asked of an older one):
who marches on a castle of the player's nation, what became of its guard, a march that was not let in and why, what a completed hold is
still open to, the turn from which a castle can no longer be held long enough, the last council, when the next caravan can leave, how an
alliance is extended and why it ended, an offer that nobody answered, building times with the wait for what is being built before.

Where the chair is not the page, so that a complaint about it is not one about the page: the rules name the last bell before it
rings; the page offers the next free turn to a second army bound for the same province, the chair says to send it a turn later;
the chair tells when a castle is held by nobody any more, the page does not; and the page's next-step button also names steps from the page's
own lists (its guide, its to-do items, what the world would let the player order now): the chair has no such list on any checkout, and never
says one of them.
Until 2026-12-26 the chair told every nation which armies were meant for the marker, with their troops, even before they left; the
page tells that to the nation that holds the marker, once an army marches. The sets of the first baseline were played on that chair.
A march on another nation's protected village is refused by the chair only where the page of that checkout refuses it; where the page
lets it go, the army comes back with half its troops, and the chair says no more about it than the page does.
`--view port` does not show the server's instructions. The chair of the first baseline (2026-12-25) told less: an army that had
fought was only "gone" or "beaten", without the troops of either side; a caravan's arrival, a castle that held against an
attack and the votes of a council were not told; and it let two armies arrive in one province on one turn, which the page does
not: the second was turned back unfought, with half its troops gone.
One chair of 2026-12-26 (`chairs` 0b8009ad…) read a battle from the province after it alone, where an army that has gone home is
missing: it said "destroyed" of the player's armies that had been thrown back (28 times in twelve matches, every time wrong: their
soldiers were in the reserve), "0 left" of the other side's that had gone home, and "no battle" on the last turn of an alliance,
when the two do fight. What a player of that chair says about destroyed armies is about the chair, not about the game.

## What a set is

`matches.jsonl.gz` (one record a line), `set.json` (what was played on which code), `summary.md`, `SHA256SUMS`; browser and
Claude sets keep the turns and the games beside them. A match is a pure function of the engine's code, the style, the seed
and the seat: equal `engine` and `harness` digests give equal records, to the last field but the time it took.

- **Seats are balanced or the comparison is refused.** The nation a person rules moves the win rate by 25 points; a set
  that favours one seat says nothing about a style.
- **A range, not a number.** Differences come with a 95 % range over the seeds (all matches of a seed are one draw).
  A range of no width at 0 or 100 % means that it never, or always, happened in these matches; not that it cannot be otherwise.
- **Directions only where a player's complaint gives one**: waiting, matches nobody finishes, one style or nation far above
  the rest. The other measures are reported as *changed*, for a person to judge.
- **What the scripts cannot say.** A scripted player never gives up and never misreads, and what a Claude player calls fun is
  a guess about a person. Whether it is fun is for people to say.

## Files

`lib/styles.mjs` the seven styles · `lib/players.mjs`, `lib/openings.mjs` the openings and explorers · `lib/targets.mjs` the
targets and the earliest wins · `lib/watch.mjs` what is written down on every turn · `lib/record.mjs` the record ·
`lib/metrics.mjs` every measure and its direction · `lib/stats.mjs` pairs and ranges · `lib/describe.mjs` what a checkout is ·
`lib/jobs.mjs` who plays next, and when a match hangs · `lib/again.mjs` a sample played again · `lib/pagenotes.mjs` what a browser
match leaves · `lib/seatwords.mjs`, `lib/seatview.mjs`, `lib/seatcard.mjs`, `lib/pagenews.mjs`, `lib/seatevents.mjs` the seat's commands, cards and news · `test/` (no key, no match is played; `playtest-battles` reads eleven real battles with the page's own report and the rules' kernel):

```bash
node --import ./scripts/ci/no-keys-guard.mjs --test scripts/playtest/test/playtest-battles.test.mjs scripts/playtest/test/playtest-numbers.test.mjs scripts/playtest/test/playtest-page.test.mjs scripts/playtest/test/playtest-seat.test.mjs scripts/playtest/test/playtest-tools.test.mjs scripts/playtest/test/playtest-watch.test.mjs
```
