# Playtests of the War

Whole matches of the walletless War (75 turns, five ways to win, five AI rulers), played from the first turn to the end by
three kinds of player, one JSON record per match, and a comparison that pairs the same seat and seed before and after a
change. No key is made or used, nothing leaves the machine, every browser is muted.

| player | what it is good for | command |
| --- | --- | --- |
| **scripted** — seven human-like styles | how often: thousands of matches in minutes | `baseline.mjs` |
| **browser** — presses the real page's own controls, desktop and phone | where the page leaves a person stuck: grey buttons, hidden choices, presses that do nothing, orders refused after the page suggested them, the same suggestion turn after turn | `permutation-gateway/demo/whole-match-play.mjs` |
| **claude** — an agent with a character, in a seat of words | why: where it was stuck, bored or felt cheated, in its own words | `seat.mjs`, [PLAYERS.md](PLAYERS.md) |

## The two commands

Node 20, after `npm ci --ignore-scripts` in `permutation-gateway`, `permutation-gateway/demo` and
`permutation-gateway/screens`.

```bash
node scripts/playtest/baseline.mjs --out <set>
```

Seven styles × six seats × seeds 1 to 200 = 8,400 matches (`--seeds 1..20` for a quick look). `--tree <checkout>` measures
another commit with the same players. A run that was interrupted goes on when the command is given again.

```bash
node scripts/playtest/compare.mjs <before> <after>
```

Pairs every match with the same player, seat and seed, and prints each measure before and after, the difference with its
95 % range, and a verdict: better, worse, changed, or *no change shown* with the size of a change that could still hide. A
measure that rests on fewer than five seeds gets its values and no verdict: give browser and Claude sets five seeds when a
verdict is wanted. The engine's digest covers the match engine; whether the page or the Match Port differ is said apart.

To check a set (its files against `SHA256SUMS`, its summary against its records, and, for scripted matches, a sample played
again, watched and unwatched):

```bash
node scripts/playtest/verify.mjs <set> --tree <the checkout it was made on>
```

## Browser matches

```bash
node permutation-gateway/demo/build.mjs --out <built>
```

```bash
node permutation-gateway/demo/whole-match-play.mjs --dir <built> --out <set>
```

`--player guided` does what the page's next-step button says and nothing else: a turn on which that leads nowhere is a
*stuck turn*, with the reason (`grey`, `hidden`, `map`, `nothing`, `refused`). `--player curious` also presses every control
it can see on a few turns. `turns/<match>.jsonl` keeps what was shown and pressed on every turn. `--pace real` plays at the
page's own 12 seconds a turn; the default moves the match's clock on when the player is done.

## Claude matches

`seat.mjs new | do | finish` play one match, `seat.mjs collect <set> <game> …` makes a set of the finished ones. The seat
tells what the page tells in words: names, costs, effects, what is possible now and why not, the outlook of a march, the fog of
war. `--view port` gives the player the six Match Port tools instead, with their schemas.

The news after a turn is the page's own (`lib/pagenews.mjs` calls the page's functions): its notices about the castles, the
technologies, the great works, the marker and the council, and its battle reports with the troops of both sides before and
after. A set records which chair it was played on (`chairs` in `set.json`), and `compare` names it when two sets were played on
different ones: a change of the chair is a change of the player.

Where the chair is not the page, so that a complaint about it is not one about the page: the rules name the last bell before it
rings; the page offers the next free turn to a second army bound for the same province, the chair says to send it a turn later;
the chair tells when a castle is held by nobody any more, the page does not.
`--view port` does not show the server's instructions. The chair of the first baseline (2026-12-25) told less: an army that had
fought was only "gone" or "beaten", without the troops of either side; a caravan's arrival, a castle that held against an
attack and the votes of a council were not told; and it let two armies arrive in one province on one turn, which the page does
not: the second was turned back unfought, with half its troops gone.

## What a set is

`matches.jsonl.gz` (one record a line), `set.json` (what was played on which code), `summary.md`, `SHA256SUMS`; browser and
Claude sets keep the turns and the games beside them. A match is a pure function of the engine's code, the style, the seed
and the seat: equal `engine` and `harness` digests give equal records, to the last field but the time it took.

- **Seats are balanced or the comparison is refused.** The nation a person rules moves the win rate by 25 points; a set
  that favours one seat says nothing about a style.
- **A range, not a number.** Differences come with a 95 % range over the seeds (all matches of a seed are one draw).
- **Directions only where a player's complaint gives one**: waiting, matches nobody finishes, one style or nation far above
  the rest. The other measures are reported as *changed*, for a person to judge.
- **What the scripts cannot say.** A scripted player never gives up and never misreads, and what a Claude player calls fun is
  a guess about a person. Whether it is fun is for people to say.

## Files

`lib/styles.mjs` the seven styles · `lib/watch.mjs` what is written down on every turn · `lib/record.mjs` the record ·
`lib/metrics.mjs` every measure and its direction · `lib/stats.mjs` pairs and ranges · `lib/pagenotes.mjs` what a browser
match leaves · `lib/seatwords.mjs`, `lib/seatview.mjs`, `lib/pagenews.mjs` the seat's commands, cards and news · `test/` (pure, no key, no engine):

```bash
node --import ./scripts/ci/no-keys-guard.mjs --test scripts/playtest/test/playtest-numbers.test.mjs scripts/playtest/test/playtest-page.test.mjs scripts/playtest/test/playtest-seat.test.mjs scripts/playtest/test/playtest-watch.test.mjs
```
