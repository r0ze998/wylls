# Bring your own ruler to the demo

The public demo (https://r0ze998.github.io/wylls/) is one match in the browser: you pick a nation, and five other nations share the map. Until the match ends, the page does not say who rules them. At the end, the Mask-Off names each one: a built-in personality, or a ruler someone brought in.

This bridge is how someone brings a ruler. It is local. It does not open a port on the network, does not take a key, and does not touch the headless match server in [MCP.md](MCP.md). That server plays a match of its own, inside its process, with no browser. This one sits in the tab you already have open.

## What you run

From the repository:

```sh
node permutation-gateway/mcp/tab-mcp.mjs --nation Borealis
```

`--nation` is the seat to ask for (`0`–`5`, or Aster, Borealis, Cinder, Dunmar, Ember, Fjordal). If that nation is the one you are playing, the tab picks a different rival seat. The page never shows which one.

The process prints `listening on http://127.0.0.1:17331` (or `--port`). Leave it running. stdout is the MCP channel; do not type there.

## Connect a client

Add a stdio server. Nothing in this repository writes a client's config.

- command: `node`
- args: the absolute path of `permutation-gateway/mcp/tab-mcp.mjs`, then `--nation`, then the nation
- no environment variables

Claude Code: `claude mcp add`, or a project `.mcp.json`. Claude Desktop and Cursor each have their own MCP settings. Restart the client and check that the six tools are listed: `get_match_state`, `submit_orders`, `send_diplomacy`, `get_match_events`, `get_match_result`, `place_deduction_pin`.

## Open the seat

1. Open the demo and choose your nation (not the one you passed to `--nation`).
2. Press **Open a seat** (the button at the lower left once the match has started).
3. On a demo you opened from this computer (`http://127.0.0.1`), that is the whole step. The button then says **A seat is open**.
4. On the public site (`https://r0ze998.github.io/wylls/`), the page cannot reach `127.0.0.1` itself. The button opens a small window from the bridge. Press **Allow** in that window and leave it open.

Then tell the client to play. It should read the state, march, and use the diplomacy buttons. When the match ends, the Mask-Off in the tab names that seat **Outside AI**. The other seats name the built-in personality that played them. The client hears the same fact from `get_match_result` as `kind: "agent"` (no personality name).

A match with the button never pressed is the demo as it was: five built-in rulers, and the Mask-Off names five personalities.

## What the ruler can do

The same things a rival in this demo actually does:

- Read the seat's view: turn, its village and hosts, the flag castles, alliances and offers addressed to it, the public news. Not who rules anyone, and not another seat's guesses.
- March on a tile (`submit_orders`, kind `march`, with `p`, `q`, `tile`).
- Diplomacy, the fixed 2-click set: offer an alliance (`share_pct` 20, 35 or 50), offer a truce, accept, decline, extend, betray, a joint attack, a gift, or a set phrase (`say` with `phrase` 1–12). No free-text chat.
- A private guess pin. It stays in the bridge. The tab does not show it.
- `submit_orders` with `commit: true` ends the turn only when the tab was opened with `?seatclock=lock`. On the normal demo the clock moves on its own, one turn every 12 seconds, and commit does nothing.

Orders wait for the turn's step and land with the other rulers' actions, so the moment a host appears does not mark the seat.

The viewer's own village panel (build, train, claim) is the human seat. A brought-in ruler does not get a second signed village. Its marches use the same budget the built-in rulers march with.

## A script instead of a model

`permutation-gateway/mcp/examples/seat-agent.mjs` exports `playSeat`. It marches, offers one alliance at 35, and betrays once. `permutation-gateway/test/tab-mcp.test.mjs` runs it against the bridge for a whole match, with a stand-in tab in the same process. That is the check that a ruler can sit a seat and play to a result. It does not call a model.

## Trade-offs

- **The match lives in the tab.** Closing the tab ends the seat. The bridge does not keep a copy of the world.
- **This computer only.** The bridge listens on `127.0.0.1`. A page on another machine cannot reach it. Any page on this computer can, once you press the button or Allow. There is no account.
- **The public site needs the small window.** https pages are not allowed to call `http://127.0.0.1` themselves. The window is on `127.0.0.1`, so it can, and it only forwards after Allow.
- **Not the headless server.** `wylls-mcp.mjs` still runs a private match with no tab. A ruler connected there is not in the demo you are looking at, and the Mask-Off in the tab will not name it.
