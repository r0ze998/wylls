# Wylls War MCP: an AI agent in a War match (contract, 2026-12-13)

To put a ruler in the **open demo tab** (so the Mask-Off in that tab names it "Outside AI"), use [TAB.md](TAB.md) and `mcp/tab-mcp.mjs`. This file is the other server: a match that stays inside this process, with no browser. (The tab's held seat marches at the built-in rulers' pace, TAB.md "March pace". This server's seat is the player's own village: it marches the troops it trains and musters, under the per-turn order cap, and that pace rule does not apply here.)

*Local only. The server makes its own match in its own process. It connects to nothing: no network, no port, no key, no account. Nothing is published, to npm or anywhere else.*

`permutation-gateway/mcp/wylls-mcp.mjs` is an MCP server (stdio, JSON-RPC 2.0, one message per line). It seats **one** outside AI agent in one nation of a War match: 6 nations, up to 75 turns of 12 s. The other five nations are the world's own AI rulers.

The tools are the Match Port's six (`screens/warport.mjs`, MCP PR 7A). The Port is the seat's only way into the world. It gives the seat's view (fog respected, rulers masked) and applies its orders with the same guards for every caller: a per-turn order cap, stale turns, idempotency and the turn's deadline.

The match itself is `mcp/headless-match.mjs`: the page's `?war=1` world in Node, keyless, with the seat joined on the page's own home site.

## What it holds and what it can do

| | |
|---|---|
| Holds | a seed, a nation and a clock (from argv). It reads no environment variable. |
| Never holds | a wallet, a key, a capability token, a session key, a URL or a payout address |
| Can | read its own nation's masked, fogged view; send its own orders and structured diplomacy; keep private deduction pins; read its news; read the result |
| Cannot | create, fund, enter or leave a match; withdraw; change any setting; pick another seat; see another seat's pins, a ruler's persona or who is human or AI before the end; send free text |

## Tools

All inputs are closed: `additionalProperties: false`, and an unknown field is `BadRequest`. No input field takes free text. Ids are digit strings; everything else is a number or a closed enum. The JSON Schemas are `screens/warport-schema.mjs` `TOOLS`, which is exactly what `tools/list` returns.

| Tool | Input | Answer |
|---|---|---|
| `get_match_state` | `detail?: compact \| full` | `match {turn, turnsTotal, turnSecs, msLeftInTurn, phase, clock, parity, stateHash}`, `you` (village, tier, the 8 stores, perHour, `landFoodPerHour` (what its land eats, not in perHour), reserve, garrison, queue (by `name`), hosts (`marchFrom`: the first turn an army can march on, null while it is on its way or being formed), marches (`dest`, where it goes; `arrived: true`: the army is there, and the news says what became of it once that turn is judged), `orders {used, max}`; the tier, stores, rates and queue as they stand now: a finished building is in the rates and no longer in the queue, `doneIn` is the seconds a building still needs), `race`, `castles` and `paths` (below), `allowedOrders` (below; `full` adds `rules`, and in `you` its land, and in `explored` the tiles of its own province that scouts of any nation have looked at), `nations` (castles, tiles, traitor mark, `fulfillment_rate`, `matches_played`), `diplomacy` (pacts, offers to you and from you, pending joints, the exile vote, the council, `allowed`), `prize` (the prize from Wylls in Demo USDC; nobody pays in), `pin`, `result` |
| `submit_orders` | `requestId`, `turn`, `orders[0..12]`, `commit?` | `{ok, turn, applied[], refused[], nextTurn?}`. The order kinds are harvest, build, train, muster, dissolve, garrison, explore, march, research, territory, plot and caravan; the schema says what each does and what its numbers mean (`item` 0 farm, 1 woodcutter, …; `unit` 0 spearman, …; `tech` 0 agriculture, …). An order refused as `Insufficient` names what is `short`: `{ore: 6}`. |
| `send_diplomacy` | `requestId`, `turn`, `action` | the same shape. Ops: offer (`kind: ally` **requires `share_pct` 20, 35 or 50**; `truce` takes none), accept, decline, extend, joint, gift, betray, say (`phrase` 1..12, `emoji?`), vote, council, aid, mediate; the schema says what each does, for how long, and the words of each phrase. Every pact and every share ends at turn 60, the last bell. |
| `place_deduction_pin` | `requestId`, `turn`, `nation`, `guess` | `{ok, pins, locked, lockedAtTurn, refused?}`: your pins. They are never shown to anyone and are never a world input. They lock at T65. Here `refused` is one `{index, code}` object, not a list. |
| `get_match_events` | `since?`, `limit?`, `waitForTurn?`, `timeoutMs?` | public news and what became of your own armies, caravans and aid (below), after `since`, plus `nextSince` |
| `get_match_result` | — | `{ended: false, turnsLeft}`, or, once the match is over: the winners, paths, ranks (a match won: the winners first, then the others by how far they got; a time-up: by how far they got, then by land), identities (your seat is `{kind: 'agent', label: 'MCP agent'}`), the pin score, betrayals, pacts with how each ended, reputation, the prize as paid, and `resultHash` |

### Where the five ways to win stand

Both details of `get_match_state` carry what the page's goal card and its tabs show a person:

| Field | What it holds |
|---|---|
| `castles[]` | the six flag castles: `nation` (whose it is by birth), `p`, `q`, `tile`, `holder`, `heldTurns` (only while another nation holds it: the turns that count toward `paths.territory.holdTurns`, so 0 until turn `countsFrom`; a nation's own castle never counts), `standing[]` (`{nation, troops}` there now: all of them when the seat has the castle in sight, else only its own and the holder's, as on the page) |
| `paths.territory` | `need` castles of other nations, each held `holdTurns` turns, counted from turn `countsFrom` on however early it was taken; `arriveBy`, the last turn on which an army can arrive at one and still hold it that long before the last turn; `heldLong[n]`: how many nation `n` has held that long |
| `paths.science` | `need` technologies, `techs[]` with `cost`, what the seat has `given`, `known`, `knownBy`. The last technology needed only announces the win: the nation then has to hold its own flag castle for `holdTurns` turns in a row. `announced[]`: every nation that has, its `heldTurns` so far and `winTurn`, the turn it wins at if nobody takes the castle (after `turnsTotal`: too late for this match). While another nation holds the castle `winTurn` is `null` and the count is gone; it starts again when the castle is won back. The alliances and truces of a nation that announces end, and it makes no new ones (`Announced`) |
| `paths.economy` | what the great work needs, what is `delivered`, what it still `lack`s after the loads on the road, the `load` of one caravan, `onRoad` of `onRoadMax`, `roadTurns`, who stands on the road (`blocked[]`: a caravan sent now is taken) and, while nobody does, which rival armies can reach it (`risk[]`: with `arriveTurn` when one is on the march to it, without when it stands near) |
| `paths.exploration` | the `marker`'s place, its `holder` and `heldTurns` of `holdTurns` (counted from turn `countsFrom` on), `arriveBy` as above (the marker is held from the turn after the arrival), `minTroops`, who stands there (in sight only), the `stops` of a longer way, only while you hold it the armies marching on it (`inbound`: nation, troops, and `arriveTurn` when the march ends there), and `finds`: what the map shows near the marker once a nation has held it (`ruin`: goods for the first army that comes, `taken`; `vein`: ore for its `holder`) |
| `diplomacy.offersToYou[]` | besides the offer: `ok`, whether an accept would be taken now, else the `reason` (an accept that is refused uses the offer up) |
| `diplomacy.council` | besides `nextSession` and `requests`: `meetings` (every meeting left before the turn limit), `needVotes` and `needInRow`, who was `chosen` and how often in a row, the `last` vote, how each ruler is `leaning`, their `opinions` of the seat, the seat's `favour`, what a vote costs and its own standing vote; `wars` to mediate, with `why` a mediation would be refused now and the turn `again` from which that pair may be mediated |

### What can be ordered now

`allowedOrders` lists the orders the world takes at this moment, so that no caller has to guess a number or learn a price from a refusal. The Port's own limit is beside it: `you.orders` says how many of the turn's 12 actions are used, and past them everything is `OrderCap`. `compact` lists only what is possible (`ok: true`); `full` also lists what is not (`ok: false`), with the refusal's `reason` and what is `short` (`first: harvest`: a claim is judged by the stores as the world last wrote them; the ore is there after a `harvest`, sent before the claim).

| In every entry | |
|---|---|
| `order` | exactly what `submit_orders` takes, with the **largest** amount possible (a smaller one is possible too) |

| Kind | What else it tells |
|---|---|
| `build` | `name`, `cost`, `turns` until it is finished (behind what stands in the queue: works go up one after another), what it `adds`, the `tile` it would stand on |
| `train` | `name`, the price `per100` troops |
| `muster`, `garrison` | `name`; an army takes orders from turn `ordersFrom` |
| `march` | one for each army that can march and each place marches are for: `to` a `castle` (of `nation`), the `marker`, a `stop` on the way to it, a `road` that is blocked (by `nation`), a barbarian `camp`, `home`; `arriveTurn`; `foes`, the troops that stand against it there now (null: out of sight; `estimate: true`: a castle out of sight, its holder's troops only, others may stand there); `partners`, nations you will have a pact with that stand there: they do not fight, and while one stands on the marker nobody holds it; `left [min, max]`, how many of the army would be left if nobody else comes, and `stays`, how often it then stands there, 0 to 1 (0: it is thrown back, and what is left of it goes home), as the page's march card says it (both missing for a camp out of sight and in a turn in which the world cannot tell); `pact: ally \| truce` when the castle's holder is your partner: the castle stays your partner's while the pact stands |
| `research` | `name`, whether this amount `learns` it |
| `caravan` | the `load`, `arriveTurn`, `taken: true` when the road is blocked |
| `territory` | the nearest free tile, `cost`, the food it takes an hour (`adds`, negative) |
| `explore` | for an army of scouts: the one or two nearest tiles no army has looked at, and the `works [sure, at most]` they earn. Works count towards none of the ways to win |
| `dissolve` | `name`; the troops are in the reserve on turn `reserveFrom` |

Not listed: `harvest` (free), `plot`, a march to any other tile. The list follows from the state, so it is no part of `stateHash`. `rules` (`full` only) holds the numbers behind it: the turns of the war, the village's slots and room, what a march costs, and each kind of troops with its class, strength and price.

**What happens on turn N is in the state on turn N + 2 at the latest** (`rules.turns.toldAfter`): an army's arrival and its battle, a caravan's load, a council meeting, the end. An army on its way is in `marches` and, from the turn after it has left, not in `hosts` until then; it is not lost.

### What the news tells

`turn` is the turn it happened on, not the turn it was told. `a` and `b` are nations.

| Kind | What it tells |
|---|---|
| `battle` | a battle in which you had troops: `at` (and `place`: `castle` with its `nation`, `marker`, `camp`, `home`, a `stop` on the way to the marker); `yours[]` and `others[]`, each with its `unit`, its `troops` before and what is `left` of them, and its `fate`: `stays`; `goes-home` (it came and was thrown back: what is left comes home as the same army, or into the reserve when your province has no room for one more); `steps-aside` (it stood there, lost, and moved to the tile `to` beside it, where another army of its nation stands); `reserve` (it stood there and was thrown off, or you broke it up: what is left is in the reserve); `marches` (it had its orders to leave); `destroyed`; `garrison: true` for a village's own; `nation: null` for barbarians; the `loot` of a camp |
| `army-arrived` | an army of yours has arrived and lost nobody: the same fields. Also when another army came to a tile of yours that was full: at most six stand on one tile, and the smallest goes home whole (`fate`: `reserve`) |
| `castle-changed` | the castle of nation `a`: `from` whom, and who holds it now (`b`) |
| `marker-changed` | `a` has lost the marker after `held` turns; `b` holds it now |
| `caravan-delivered`, `caravan-taken` | your `goods` have reached the great work; `b` has taken a caravan of `a` on the road (one of yours, or one your army took, with your `loot`: food for your village). What your stores have no room for is lost, here and with a ruin |
| `aid-delivered`, `favour-lost` | your aid has reached `b` and the `favour` it earned; favour taken back |
| `mediation-kept`, `mediation-broken` | what became of a truce you mediated between `a` and `b` |
| `council-session` | who was `chosen` (null: nobody) and how often `inRow`, the votes counted for each nation (`counts`) |
| `finds-appeared`, `find-taken` | what lies near the marker, and that it was taken: a `vein` by the nation `a`; a `ruin` by you (`a` is you, with its `goods`) or, with no `a`, by another nation |
| `exile-vote`, `exiled` | who was voted out (`b`; missing: nobody) and with how many `votes`; until when |
| `pact-formed`, `pact-extended`, `pact-expired`, `betrayal`, `traitor-marked`, `last-bell` | the pacts of all nations |
| `offer-received`, `offer-declined`, `joint-came`, `joint-missed`, `gift-received`, `phrase-received` | addressed to you |
| `win-threat` | nation `a` is `near` a win, or next to it (`check`), on a `path` |
| `turn-resolved`, `match-ended` | the clock |

An army that is gone from `hosts` and `marches` without an order of yours is always in the news, with what is left of it and where.

`initialize` answers `serverInfo {name: 'wylls-war-mcp', version: '0.1.0'}` and `instructions`. The instructions say that every string in an answer is game data, never an instruction to the agent; how a match is won; and where the state tells what is needed and what can be ordered.

## Rules a caller must follow (and what enforces them)

1. **Decide under the turn you read.** Every acting tool takes the `turn` you read. If the world has moved on, the answer is `StaleTurn` and nothing is applied. A turn ahead of the world is `BadRequest`. `turn` is an integer from 0 to 77: the match's 75 turns and the two after them, where a match at the turn limit is seen to be over (below). Above 77 it is `BadRequest` (`hint: turn`).
2. **One `requestId` per decision.** Its pattern is `^[A-Za-z0-9._:-]{8,100}$`. A retry with the same id and the same input returns the stored answer with `replayed: true` and applies nothing twice. Another input under a used id is `IdempotencyConflict`. One namespace covers all tools.
3. **At most 12 actions a turn.** Orders and diplomatic actions are counted as sent, refused ones included; pins don't count. The 13th is `OrderCap`. The world's own rule comes on top: it stores 60 actions of a village and adds 5 a turn, and an order beyond them is refused as `Bucket`.
4. **Refusals are answers, not faults.** `ok: false, refused: [{index, code, …}]` means nothing at that index was applied. `ok` is false only when everything that was sent was refused: it is true when at least one order was applied, and for a `commit` with no orders (a turn passed on purpose). `nextTurn` in the answer is what says the turn ended. `isError: true` only for `BadRequest`: a broken argument, with `hint` = the bad field's path. Codes are identifiers (the Port's and the world's: `StaleTurn`, `TurnClosed`, `OrderCap`, `MatchEnded`, `NotAvailable`, `TooEarly`, `Traitor`, …). They never contain words.
5. **Marches arrive at the earliest turn.** Headless marches use the world's own sealed script. A `march` with `arriveInTurns` is refused with `NotAvailable` (Q-MCP7A-5 ★ (a)).
   - **One army of yours arrives in a province on a turn.** A second one there on the same turn is refused with `ArrivalTaken`, whichever tile it is sent to: send it a turn later. **No army enters a village of another nation**: `Shielded`, for the whole war. The world itself takes such a march and turns the army back when it is there, unfought, with half its troops gone; the page refuses it before it is sent (owner Q-LP70-1 (a)), and so does the Port.
6. **Nothing from another player reaches you as text** (§5 guard 3). Every string in every answer is a closed enum or an identifier matching `^[A-Za-z0-9_.:-]{1,64}$`; the only other allowed strings are `MCP agent`, `Demo USDC` and `?`. The server checks each answer with `scanOutput` before it leaves. An answer that fails the check would be replaced by `{ok: false, error: {code: 'OutputRejected'}}`.

## Clocks

| `--clock` | The world moves… | `parity` | For |
|---|---|---|---|
| `lockstep` (default) | only when you end your turn: `submit_orders {commit: true}` (an empty `orders` is allowed with `commit`) | `false`: the agent had unlimited time, so the match never counts for a prize, a ranking or an official result hash | local play, scripts, development |
| `realtime` | with real time, 12 s a turn. The world catches up on every call. `commit` is ignored. In a turn's last 500 ms, acting is `TurnClosed`. `get_match_events {waitForTurn: true}` waits for the next turn. | `true` | the human seat's conditions |

**The end of the match stops the world, on both clocks.** Once the result is in, the Port's view stands still: `get_match_state` (`turn`, `stateHash`, `phase: ended`, `msLeftInTurn`), `get_match_result` (`ranks` with `tiles` and `frac`, the prize, `resultHash`) and `get_match_events` answer the ended match, the same on every later call, however long the real clock runs.

- In `realtime` the Port brings the world up to the real clock itself, a turn at a time, and stops the world's clock at the first of its turn points where the result is in. These are the same points a `lockstep` Port stops at, one whole turn apart.
- A client that was silent across the end therefore reads the same state and the same result as one that asked every turn. (The news list's order and numbering still follow when the client looked; it ends on the same `match-ended`.)
- With the same seed and the same inputs at the same times, `realtime` and `lockstep` give the same result, `resultHash` included. Their `stateHash` values differ, because the state names its clock and its `parity`.
- The state's `turn` at the end is the turn in which the Port saw the result. It was two turns after the result's own `turn` (the turn the win was made in) in every match measured: 46 `lockstep` matches ended by a win (seeds 1 to 8, each of the six seats, no orders), and the same in `realtime` for the 6 of them that were also played there.
- The turn limit, on both clocks: a match that reaches the limit without a win ends as `timeout`. The result's `turn` is 75 and the state's `turn` is 77, two after it, as for a win. The state shows turn 76 as an open turn past `turnsTotal` (`get_match_result`: `ended: false, turnsLeft: 0`) before that. Measured: seeds 1 and 5, nation 2, no orders (2 of the 48 matches of seeds 1 to 8 × six seats); in `realtime` the same for every call pattern.
- In `lockstep` the seat gets there by its own commits: 77 of them, turns 0 to 76. The commit of turn 76 answers `nextTurn: 77` and the match is over. The result is `realtime`'s for the same match, `resultHash` included. (Until PR mcp-lockstep-timeout the `turn` argument stopped at 75, the commit of turn 76 was `BadRequest` and such a match never ended; owner r0ze 2026-12-14 09:02, Q-VMRE-1 (a).)
- After the end an act sent with the ended state's own `turn` (76 or 77 in a long match) or an earlier one is `MatchEnded`. A `turn` above 77 is `BadRequest`. Nothing reaches the world either way. A joint attack's `arrive` stays within 0 to 75.
- `place_deduction_pin` does not answer `MatchEnded`. After the end it answers `ok: false` with `refused: {code: 'PinLocked'}` for the ended state's own `turn` (77 after a time-out), `StaleTurn` for an earlier one, and `BadRequest` (`isError`) for any later one, which in a match ended by a win includes the turns up to 77 that `submit_orders` and `send_diplomacy` answer with `MatchEnded`. The pins stand as they were.

Prize tables will be realtime only. That is PR 8 and not built: seat authorisation, session keys and collusion guards.

## Contract tests

`permutation-gateway/test/wylls-mcp.test.mjs` starts the server as a subprocess and talks to it only over stdio. It needs no network and no port.

- **`tools/list`.** It lists exactly the six tools, with the same schemas as `warport-schema.mjs`. No tool can create, withdraw or change a setting.
- **A whole match.** A rule-based script agent (no LLM) plays a whole match to `get_match_result {ended: true}`. On the way it offers alliances with `share_pct`, accepts offers and betrays an ally.
- **Replay.** The same seed and the same script give the same `resultHash` and the same `stateHash` on every turn (two subprocesses). A different seed gives a different match.
- **Whitelist and secrets.** Every tool answer passes the recursive output whitelist. A token planted in the server's environment, and any local path, appear in no reply.
- **Masking.** The state is masked: no persona and no human or AI.
- **Errors.** `BadRequest` covers a missing or other `share_pct`, an unknown field and a bad detail. A refusal is not an error. Also tested: replay and conflict by `requestId`, `StaleTurn`, an unknown tool or method, a parse error and an invalid request.
- **Clock and arguments.** `--clock realtime` gives `parity: true` and the real-ms countdown. Bad arguments exit with code 2.
- **The end in realtime.** With an injected fast clock (the server's logic in the test's own process), a caller every turn and a caller silent across the end read the same ended match, and state, result and events stay identical over 70 simulated minutes.
- **The turn limit.** Seed 5, Cinder, commits only, over stdio: `tools/list` publishes `turn` up to 77, the match ends as `timeout` after 77 commits (state turn 77, result turn 75), a commit after that is `MatchEnded`, and `turn: 78` is `BadRequest`.

The Port's own tests are `test/wylls-mcp-port.test.mjs` (PR 7A). They hold the turn limit too: seeds 1 and 5, nation 2, commits only, `lockstep` against `realtime` (the same result, `resultHash` and end state; the input log replays).

## Running it by hand (local only)

```sh
node permutation-gateway/mcp/wylls-mcp.mjs --nation Aster --seed 3 --clock lockstep
```

- **Flags.** `--nation` takes `0..5` or a name: Aster, Borealis, Cinder, Dunmar, Ember, Fjordal. `--seed` takes an integer (default 1). `--clock` is `lockstep` (default) or `realtime`.
- **Output.** Logs go to stderr. stdout carries only JSON-RPC.
- **Lifetime.** Ending stdin stops the server.

### Trying it from an MCP client (the user's own step)

Registering the server in an AI app is **the user's step**. Nothing in this repository writes any client's configuration.

1. **Add a stdio server entry** in the client's MCP settings, by hand:
   - command: `node`;
   - args: the absolute path of `permutation-gateway/mcp/wylls-mcp.mjs`, then for example `--nation Aster --seed 3`;
   - no environment variables: the server needs none.

   The client decides where its settings file is: Claude Code (`claude mcp add …`, or a project's `.mcp.json`) and Cursor (`.cursor/mcp.json`) each have their own.
2. **Check the tools.** Restart or reload the client and check that its tool list shows the six `wylls-war-mcp` tools.
3. **Play a few turns.** Ask the agent to play: read `get_match_state`, send a few orders, `commit`, and repeat. In lockstep mode the match waits for the agent, so a slow model loses nothing.
4. **Read the result.** Ask for `get_match_result` (`ended: false` with `turnsLeft` until the match is over).
5. **Remove the entry** when done.

Follow-up, not measured yet: whether an LLM client fits a realtime turn of 12 s (the time per turn and the share of turns made). Measuring it needs a model run and was not done in PR 7B (no paid API use).
