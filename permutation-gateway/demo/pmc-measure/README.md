# pmc-measure — path map changes (#595) playtest measurements

Headless games of the walletless demo world (no browser, no key, no server): 20 seeds × 6 nations × 5 player plans
(normal, science, economy, explore, diplomacy) = 600 games a set, plus 120 `science-mixed` games (farms/mines first,
then Libraries). The flag `mapChanges` is ON by default in the page since pmc-enable (owner r0ze 2026-12-08 10:07;
`frontier/?mapchanges=0` turns it off); these runs turn it on or off in the world directly.

```
# one plan, seeds 1..20, all six nations; ON uses demomapchanges.mjs DEMO_MAP_CHANGES (highwayCost 2/3 = 1.5x)
node permutation-gateway/demo/pmc-measure/pmc-run.mjs on economy 1 20 /tmp/on-economy.json
# rules override for a measurement (the 2x run): PMC_SET='{"highwayCost":0.5}'
PMC_SET='{"highwayCost":0.5}' node permutation-gateway/demo/pmc-measure/pmc-run.mjs on economy 1 20 /tmp/on2x-economy.json
# tables from the committed results
python3 -I permutation-gateway/demo/pmc-measure/compare.py permutation-gateway/demo/pmc-measure/results.csv
```

`results.csv`: one row a game — `set` (off / on-2x / on-1.5x), `plan`, `seed`, `nation` (the player's), `result`
(won/lost/none), `by` (winner(s), `+` = same-turn tie), `paths` (path(s) that ended it), `turns`, `highways`, `wonders`.
The 2x rows were re-run on the 1.5x tree with the override and match the first run (07:59) game for game (600/600).
