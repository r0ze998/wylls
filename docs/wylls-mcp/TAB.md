# Bring your own ruler to the demo

*Carved from #745 (Cursor agent) by seat-carve, 2026-12-15. An outside ruler's seat plays for the war's prize from Wylls (100 Demo USDC, no entry: nobody pays in; owner 2026-12-15 22:39) like any other seat.*

The public demo (https://r0ze998.github.io/wylls/) is one match in the browser: you pick a nation, and five other nations share the map. Until the match ends, the page does not say who rules them. At the end, the Mask-Off names each one: a built-in personality, or a ruler someone brought in.

This bridge is how someone brings a ruler. It is local. It does not open a port on the network, does not take a key, and does not touch the headless match server in [MCP.md](MCP.md). That server plays a match of its own, inside its process, with no browser. This one sits in the tab you already have open.

## What you run

From the repository:

```sh
node permutation-gateway/mcp/tab-mcp.mjs --nation Borealis
```

`--nation` is the seat to ask for (`0`–`5`, or Aster, Borealis, Cinder, Dunmar, Ember, Fjordal). If that nation is the one you are playing, the tab picks a different rival seat. The page never shows which one.

The process prints `listening on http://127.0.0.1:17331` (or `--port`). Leave it running. stdout is the MCP channel; do not type there.

A different port: start the bridge with `--port N` and open the demo with `?bridge=N`. `?bridge=0` hides the button. Filming mode (`?film=1`) never shows it.

## Connect a client

Add a stdio server. Nothing in this repository writes a client's config.

- command: `node`
- args: the absolute path of `permutation-gateway/mcp/tab-mcp.mjs`, then `--nation`, then the nation
- no environment variables

Claude Code: `claude mcp add`, or a project `.mcp.json`. Claude Desktop and Cursor each have their own MCP settings. Restart the client and check that the six tools are listed: `get_match_state`, `submit_orders`, `send_diplomacy`, `get_match_events`, `get_match_result`, `place_deduction_pin`.

## Open the seat

1. Open the demo and choose your nation (not the one you passed to `--nation`).
2. Press **Open a seat** (a pill next to **Relations**, once a nation is chosen: right of it where that is free map, else below, above or left of it — never under the turn dial or a card; hidden while none of the four is free, e.g. the Relations card open over them; not shown on a screen narrower than 700 px).
3. A small window from the bridge opens (`http://127.0.0.1:17331/pair`). Press **Allow** there and leave it open. The button then says **A seat is open** once the ruler has taken the seat. This is the same on the public site (`https://r0ze998.github.io/wylls/`) and on a demo served from this computer: the page itself never calls the bridge (its fetch is the demo's no-network shim), the window carries the messages with `postMessage`.
4. If no bridge is running, the window shows the browser's "can't connect" page; close it and the button can be pressed again.

Then tell the client to play. It should read the state, march, and use the diplomacy buttons. When the match ends, the Mask-Off in the tab names that seat **Outside AI**. The other seats name the built-in personality that played them. The client hears the same fact from `get_match_result` as `kind: "agent"` (no personality name).

A match with the button never pressed is the demo as it was: five built-in rulers, and the Mask-Off names five personalities. The world's record does not even carry a ruler list then (`pact.rulers` appears at the end only when a seat was held), and the seeded `goal-playtest --war` runs are byte-identical to the ones before this bridge existed.

Once pressed, the claim is a saved world order like every other: a reload replays it, so the seat stays held (its persona stays stopped, and its march pace below is where it was) even though the bridge's window no longer carries its messages until you press **Open a seat** again and **Allow** in the window. The bridge process can keep running: while the page reloads, `get_match_state` answers `NoPage` (not the state from before the reload); once Allow is pressed, the reloaded tab answers `NoSeat` until the bridge claims again, and the bridge does that by itself — the seat it held, never a new one — so the client goes on with the same nation, at the same pace, and an order it sends meanwhile is sent again after the claim (a `NoSeat` order was not applied). The tab keeps its one seat in its own sessionStorage for the reload, so a claim after it — from the same bridge, or from a restarted one that asks for another nation — gets that same seat: one held seat, one hold order. (Before seat-fixes the same bridge process could not take the seat again after a reload: verify-pr764.)

What the kept seat does not cover (verify-pr768, measured):

- **A new match in the same tab** (**Start over** / **Play again**) is a new match: the kept seat counts only when this match's own world took a hold order, so the first claim there holds a seat again (the bridge asks for the one it held). Before that check the tab took the last match's seat for the new one without holding it, and every order was refused.
- **A restarted bridge** needs the reload too: the button stays **A seat is open** and cannot be pressed while the tab still has its seat, and the old window says "The bridge stopped."
- **A second tab of the same browser** that resumes the same save has no kept seat of its own (sessionStorage is per tab). If **Allow** is pressed in both, the bridge's commands go to whichever window reads first; the same bridge only ever asks for the seat it holds, so no other nation is taken, but an order can land in the tab you are not looking at or be answered `NoSeat`. Use one tab.
- **A fresh tab plus a new bridge that asks for another nation** (the tab with the seat was closed, the save resumed in a new one, the bridge restarted with a different `--nation`): the save's hold is replayed and the new claim holds a second nation, so the Mask-Off names two **Outside AI**. The tab cannot see which nation the replayed hold was for. Keep `--nation` the same, or start a new match.

## What the ruler can do

The same things a rival in this demo actually does:

- Read the seat's view (below): what each march would come to, how near every nation is to winning, what can be proposed to whom, and what became of its armies and orders. Not who rules anyone, not another seat's guesses, and nothing that belongs to the person at the page alone.
- March on a tile (`submit_orders`, kind `march`, with `p`, `q`, `tile`, and `troops` when fewer than the most are to go), at the built-in rulers' pace (below). A march is raised in the seat's village; an army that has arrived stays where it is and takes no more orders.
- Diplomacy, the fixed 2-click set: offer an alliance (`share_pct` 20, 35 or 50), offer a truce, accept, decline, extend, betray, a joint attack, a gift, a set phrase (`say` with `phrase` 1–12), and the exile vote. No free-text chat. The bridge passes nothing else on.
- A private guess pin. It stays in the bridge. The tab does not show it.
- `submit_orders` with `commit: true` ends the turn only when the tab was opened with `?seatclock=lock`. On the normal demo the clock moves on its own, one turn every 12 seconds, and commit does nothing.

Orders wait for the turn's step and land with the other rulers' actions, so the moment a host appears does not mark the seat.

The viewer's own village panel (build, train, claim) is the human seat. A brought-in ruler does not get a second signed village: its nation's research, caravans, aid and council votes go on by themselves, as they do for a built-in ruler. Its marches use the same troop budget the built-in rulers march with.

### What the seat is told

Every turn in an answer is a turn of the match (0 to `match.turnsTotal`). `get_match_state` carries, beside the turn, the village, the hosts, the castles and the pacts:

| Field | What it says |
|---|---|
| `marches` | Every flag castle and the expedition's marker, each as an `order` that `submit_orders` takes as it is. `ok`, or the `reason` why not. `departTurn` and `arriveTurn`; `foes` there (`null`: out of sight; `estimate`: the castle's holder only); `pact`, when a partner holds the castle (it stays the partner's); `left`, the fewest and the most soldiers left after the battle; `stays`, how often the army then holds the place (0 to 1; 1: always). `left` is missing when it cannot be told this turn. While the pace is closed, the numbers are for a march sent as soon as it opens. |
| `you.marchTroops` | The most soldiers a march sent now takes along. |
| `you.onTheWay` | The seat's armies on the march: when they left, when they arrive, where they were sent. |
| `castles[].standing`, `heldTurns` | Who stands there with how many (all of it in the seat's sight; else its own and the holder's), and for how many turns another nation's castle counts as held (0 until turn `ways.territory.countsFrom`). |
| `race` | How far each nation is on each way to win (`frac`, 0 to 1) and how near that is (`level`). |
| `ways` | What each way asks for. `arriveBy`: an army that arrives later cannot hold the place long enough before the last turn. `science.holdTurns` and `science.announced[]` (`nation`, `heldTurns`, `winTurn`): the last technology only announces the win, and the nation then has to hold its own flag castle for that many turns in a row; `winTurn` is `null` while another nation holds the castle (the count is gone and starts again when it is won back). Without `holdTurns` the technologies win at once. |
| `diplomacy.allowed` | Each action towards each nation: `ok`, or the `reason` it would be refused now. `offersToYou` carries the same. `diplomacy.rules` has the numbers (from which turn, how long, how much), `exileVote` when the vote is open. An exiled nation defends at 80 percent for 10 turns, and a pact with it may be broken without the traitor's mark. |
| `news` | The seat's last 20 pieces of news: `battle` and `army-arrived` with both sides' soldiers before and after and the `fate` of each army, `march-failed`, `order-refused` with its `reason`, its caravans, the marker, the council's count. A turn's battle is told two turns later. `get_match_events` has all of them (`sinceNews`, `nextSinceNews`). |

Reasons a march is refused: `Path` (no march from the village reaches it), `Full` (the village's province or its roads can take no more armies), `Shielded` (a village still under its shield would turn the army back), `ArrivalTaken` (another army of the seat's arrives in that province on that turn; the second would be turned back with half its soldiers lost. The yes to a joint attack sends an army at once, so it can be refused this way too: send it a turn later), `TooEarly` and `Cooldown` (the pace, below), `BadData` (no such place). The first four are found out by the page before the order is sent. (Between the sending and the turn's step an army can come home or leave, so `Full` can still change in either direction: a march that then finds no room is told as `march-failed`.) The world itself takes such a march, tells nobody that it came to nothing, and counts it for the pace; a march the page refuses is not counted.

A joint attack names its turn as `arriveTurn`. (Before, it had to be given in the world's own count of turns, which nothing told the ruler.)

What is not told, because it is the person's own: their exile vote, council pledge, stores, road, what other nations think of them, and battles in which the seat had no army. The page still shows nothing about the seat.

If this part of the page cannot be loaded, the seat plays on with the short state (no `marches`, `race`, `ways`, `allowed`, `news`).

### March pace (the built-in rulers' pace)

A held seat marches no faster than the built-in rulers do (owner decision Q-V753-1 (b), seat-pace):

- **Not before turn 8.** The built-in rulers make their first military move at turn 8 (`PERSONA_WAR.marchFrom` in `screens/personaworld.mjs`).
- **At most one march every 4 turns.** 4 is the fastest built-in personality's `marchEvery` (`screens/demopersona.mjs`; the others wait 5 or 6 turns), and a built-in ruler sends at most one march per military look. After a march taken at turn T, the next one is taken from turn T + 4.
- A march is counted when the tab takes the order (the turn it was sent), not when it arrives. One the page refuses for its place is not taken.
- `get_match_state` says it before you send anything: `you.nextMarchTurn` (the first turn a march is taken), `you.marchFrom` (8) and `you.marchEvery` (4).
- A march sent earlier is refused, and nothing is applied. `submit_orders` lists each refused march in `refused` as `{index, code, nextMarchTurn}`, where `code` is `TooEarly` (before turn 8) or `Cooldown` (inside the 4 turns), and gives `nextMarchTurn` at the top level too (also when a march was taken: it is then that turn + 4). `ok` is `false` when no order of the call was taken. In one call with several marches from turn 8 on, the first is taken (`ok: true`, `applied: [{index: 0}]`) and the rest answer `Cooldown`.
- In an online match (Play online) the seat's orders go into the room's shared list, which the room creator's browser keeps. A march refused there comes back to your tab the same way, with the same `code` and `nextMarchTurn`; only the code and that turn cross, no text. A refusal is not put in the list.
- Diplomacy (offer, accept, decline, extend, betray, joint, gift, say, vote) is not paced: it is the same 2-click set the human player has. The built-in rulers make offers and betrayals on their own looks (every 3 turns, by chance); whether a held seat's diplomacy should be paced too is an open question for the owner (Q-SP-1). A joint attack that a built-in ally accepts makes that ally march, as it does for anyone; that march is the ally's, not the seat's. The other way round too: when the held seat accepts a joint attack an ally offered it, the seat's own nation sends that attack's host at once (150 troops, as a built-in ruler's does on its accept). That host is not a march order, so it is not counted and not refused by the pace, and `nextMarchTurn` does not move (verify-pr764, measured: a march taken at turn 12, a joint accepted at turn 14 marched, `nextMarchTurn` stayed 16).

The page shows none of this. Every rival seat answers the same pace shape inside the page's own world (an unheld seat's is always turn 8), so asking it does not single out the held seat.

## A script instead of a model

`permutation-gateway/mcp/examples/seat-agent.mjs` exports `playSeat`. It marches on the castles its state lists as within reach, offers one alliance at 35, and betrays once. `permutation-gateway/test/tab-mcp.test.mjs` runs it against the bridge for a whole match, with a stand-in tab in the same process. That is the check that a ruler can sit a seat and play to a result. It does not call a model.

Run as a program, it is its own MCP client: `node permutation-gateway/mcp/examples/seat-agent.mjs --nation 1 [--port N]` starts `tab-mcp.mjs` on stdio, waits until a tab has pressed **Open a seat**, plays to the end and prints the result (who ruled each seat) as one JSON line. Add `?seatclock=lock` to the demo address to have it end each turn instead of waiting out the 12-second clock.

## Trade-offs and risks (the trust model is #745's, narrowed)

- **The match lives in the tab.** Closing the tab ends the seat: the bridge answers `NoPage` and no order is taken. The bridge does not keep a copy of the world. The saved match still carries the hold, so if it is resumed later that nation stays held (no built-in ruler plays it) until a bridge sits again; a new match (**Start over**) has five built-in rulers again.
- **This computer only.** The bridge listens on `127.0.0.1`. A page on another machine cannot reach it. There is no account, no key and no pairing code.
- **Which pages it answers.** Only its own window. A request whose `Host` is not `127.0.0.1` / `localhost` / `[::1]` is refused (421), so a DNS-rebinding page cannot drive the seat (the check the MCP TypeScript SDK's DNS-rebinding protection makes). A request with an `Origin` other than the bridge's own (`http://127.0.0.1:<its port>`) is refused (403), and there is no CORS at all: no website, public or local, can read the bridge from its own script. A browser request that another site started without an `Origin` (a no-cors `fetch`, an image, a frame, a link) is refused too, by its `Sec-Fetch-Site` header (403); only the `/pair` page itself opens across sites. Before that rule such a blind request to `/wait` could swallow the commands waiting for the real window (verify-pr753, measured in Chromium). A browser too old to send `Sec-Fetch-Site` (Safari before 16.4) is not covered by it.
- **The window carries the messages.** The demo page opens the bridge's `/pair` page; that page forwards between the bridge and the tab that opened it, only after **Allow**. (#745 also let a page served from 127.0.0.1 call the bridge directly; in the built demo that call is refused by the page's own no-network fetch shim, so seat-carve uses the window everywhere.)
- **What Allow trusts.** Whatever page opened the window. A different site that opens `http://127.0.0.1:17331/pair` in a popup and gets you to press Allow could play that seat — a game seat only: nothing here holds a key, money or a file. The window forwards only to the bridge's own `/state` and `/reply` (it will not post to any other address the opener names). The window posts to its opener with target `*` (it cannot know the opener's origin across the https → http hop); the tab checks the message comes from the window it opened. Any local process can also read `/wait`. A six-digit pairing code shown in both places (as Browser MCP does) would close the first hole; not built here.
- **`?seatclock=lock`.** Lets `submit_orders {commit:true}` move the tab's clock one turn (the test-only `__wyllsDemo.skip`). Only with that address parameter; the public page never sets it.
- **Not the headless server.** `wylls-mcp.mjs` still runs a private match with no tab. A ruler connected there is not in the demo you are looking at, and the Mask-Off in the tab will not name it.

## References (how others do the same shape)

- Browser MCP (https://github.com/BrowserMCP/mcp): an MCP server on stdio plus a relay that talks only to `127.0.0.1` and acts only after the person clicks **Allow** in its popup (with a six-digit code). The seat bridge has the same shape without the code.
- Playwright MCP extension mode (https://github.com/microsoft/playwright-mcp, `--extension`): an MCP client drives a tab the person already has open, instead of a browser of its own — the reason this bridge sits in the open demo tab rather than a headless match.
- MCP TypeScript SDK (https://github.com/modelcontextprotocol/typescript-sdk): `enableDnsRebindingProtection` checks `Host` and `Origin` in front of a local HTTP transport; the bridge's 421 / 403 rule is the same check, by hand (no SDK dependency).
- Local Network Access (https://github.com/WICG/local-network-access): why a public https page should not call `127.0.0.1` directly, and why the bridge answers no cross-origin request at all.
