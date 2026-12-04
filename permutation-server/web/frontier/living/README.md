# living: the living map

The map shows who is doing what, and everything that moves on it stands for a record (workstream 07). Plain ES modules, no asset files: what is drawn is drawn by code, and every sound is synthesised.

Rules of the house:

* **One record, one actor.** Nothing stands or moves on the map that a record does not put there, and every actor names the record it stands for (`evidence`). No record, no actor.
* **Nothing is shown that the viewer may not see.** Another nation's sealed march is a seal at the place it left, with its size and the turn it arrives: no road, no heading, no destination. Another village's work, another's host, a seal and a host that has arrived are in the cast only on a tile the viewer sees: `actors.mjs` asks the survey it is handed, tile by tile; an answer that is no number, or a place that is no tile, is "not seen", and so is everything where no survey is handed in. (Caravans, borders and the traces of fights are not cut in the cast: which of them are told is decided where the facts are read — `facts.mjs`, a layer still to come.)
* **Nothing is shown that is not happening.** A fire, a figure, a cart, a sound: each says what a record says, and nothing more.

## How this folder comes into the main line

It is taken in by layers, the ones that others lean on first: the small parts and the cast (the table below), the land's detail (`detail/`), the near painters and the moments (`paint.mjs`, `forge.mjs`, `moments.mjs`, with the words and the seals they draw), the facts and the far views (`facts.mjs`, which reads the page's records into what the cast is made of; `afar.mjs`, `borders.mjs`, `traces.mjs`), and last the connection (`index.mjs`).

**Until the connection is in — `index.mjs`, and the lines of `app.mjs` that load it for an address that says `?living=1` — no page loads any file of this folder.** A comment here may name a file of the folder that is not in yet: it is of a layer still to come. Each layer adds its files to the table.

## Files

| Module | What it gives |
|---|---|
| `budget.mjs` | The memory budget for the pictures the map keeps of its still parts: `cacheBudget({memoryGb, cores, touch})` → `{still, apron}` in pixels, or nulls for the map's own caps (larger ones only for a machine that says it has 4 or 8 GB, or eight cores; a phone keeps the map's own). `machineNow()`: what this browser says of its machine. Pure. |
| `ledger.mjs` | The turn ledger: what the viewer's own village made in a turn, counted from what the page saw its stores do. `createLedger({bellSecs})` → `sample(bell, into, key, values)`, `turn(bell)` → `{whole, gains}`; `ledgerLines(gains, order)`: what to tell of it. Growth only, never across an order that rewrote the record, and a turn that was not watched whole — from its start, without a gap — is not told. Pure. |
| `room.mjs` | Making room on the board: `tagsClearOf` (the cast's tags that stand while a moment plays near), `reserveSaid` (the one line of a reserve's yard), `seatOf` (the places a tag's plate may take), `blockSlots` / `blockRoom` (the block the numbers of a turn stand in), `chipWidth`. Pure; it imports nothing. |
| `carts.mjs` | A caravan's walk, from its records: `unpackPath` (the packed directions of its road), `routeHexes`, `routePoints`, `cartAt(secs, depart, now)` → `{k, f, done}`, `pointOn` / `cartPoint` (where it is and the way it faces), `turnsOnRoad` and `turnMarks` (the turns that begin while it is on the road, as the rules' schedule counts them: none for a walk or a clock that is no number, and never more than 512). Pure. |
| `workshop.mjs` | A village's workshops under the S1 rules, as the program's next settle will find them: `workshopAt(holding, now, {tierBase, techs})` → `{copies, bps, state: 'full' \| 'short' \| 'cold', lacking, perHour, dormant, dryAt, dryInput, t0}`, or null where nothing can be said (no workshops at work; a record whose rates these rules do not give; one the program itself would refuse; a promotion without the season's table; a moment that is no number); `settleS1(holding, now, {tierBase, techs})`: the record at `now`. A free slot of the queue is no item, as the page's codec gives it (a record of zeros) or as nothing. A port of the rules' settle (`holding.rs` `Holding::settle`, the program's `settle_tiered`) with the conversion of ore and wood into arms, lent workshops, dormancy and the food of agriculture. Pure; it imports nothing. |
| `sound.mjs` | What is heard of what the last picture drew: `sceneOf(drawn, view, size)` — the loudest forge that burns, worker at a scaffold and cart, in the near view only, each by where it stands in the picture (`heardAt`, `zoomLevel`). And the making of it, `createAmbience({pageAudio})`: Web Audio, nothing loaded; nothing is made until the page's audio is unlocked by a first press, and it is muted by the page's own switch (`fx/audio.mjs`). A context that cannot be set up is closed, and after three such tries no other is made; `stop()` takes the whole off the speakers and closes it. |
| `actors.mjs` | The cast: `castOf(facts)` → the actors, plain objects (`id`, `kind`, `own`, `place`, `evidence` and what the record says), the viewer's own first. Kinds: `build`, `reserve`, `workshop`, `forming`, `march`, `await`, `pending`, `host`, `seal`, `landed`, `border`, `trace`, `cart`, `threat`. `evidenceOf(cast)`; `dueSeals(chronicle, bell)`: the public log's departures whose turn has come, each with what opened it; `newOpenings`, `newTrainings`: what is news once. The fields of an actor that tests hold to the letter: `SEAL_FIELDS`, `LANDED_FIELDS`, `HOST_FIELDS`, `BORDER_FIELDS`, `TRACE_FIELDS`, `OPENING_FIELDS`. Pure. |

Each module has its test: `permutation-gateway/test/web-frontier-living-<module>.test.mjs`.
