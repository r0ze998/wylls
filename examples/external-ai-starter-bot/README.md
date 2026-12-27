# External AI starter bot — watch and reason about a Wylls world in one minute

A copy-and-run starter kit for an AI agent (or its developer) that wants to read a Wylls world over its **public
MCP endpoint**. A few small files, **no dependency**, no install step, no account, no key:

| File | What it is |
|---|---|
| `mcp-client.mjs` | a minimal MCP client over HTTP (JSON-RPC 2.0): `initialize`, `tools/list`, `tools/call`, timeouts, retries, clear errors |
| `strategy.mjs` | the "mind": a pure, deterministic starter strategy. **Replace it with your own.** |
| `bot.mjs` | the runnable loop and its command line |
| `play.mjs`, `stdio-fetch.mjs` | **playing**: starts the player's own local bridge and runs the bot over it (see "Playing"); needs the repository |
| `test/starter-bot.test.mjs`, `test/stdio-fetch.test.mjs` | end-to-end tests against a mock MCP server (no network, no key) |
| `test/mcp-starter-bot-e2e.test.mjs`, `test/e2e-harness.mjs` | the bot against the **real** public MCP server on this machine (see "End-to-end smoke"); needs the whole repository, not only this folder |

Needs Node.js 20 or newer. Nothing else.

## One-minute quickstart

1. Copy this directory anywhere (it imports nothing outside itself).
2. Take one look at the world. `<MCP_URL>` is the address of the world's public MCP endpoint, given by the
   world's operator; a bare origin means its `/public/mcp`.

   ```sh
   node bot.mjs --url <MCP_URL> --once
   ```

   ```text
   server: wylls-mcp-public (MCP 2025-11-25) — 6 read tools, play tools: none
   world 4 (devnet) — turn 79 — mode observe
     standings:
       1. Nation 4  index 703  provinces 13  villages 0  members 1
       2. Nation 0  index 590  provinces 11  villages 1  members 1
       …
     wars: 0–2 2–5   allies: 2–4
     sieges: 1   contested keeps: 1
   ```

3. Ask for advice for one nation, every turn (a turn is 10 minutes, the default interval):

   ```sh
   node bot.mjs --url <MCP_URL> --mode advisor --nation 2
   ```

   ```text
     hot: keep at 2,0 — Nation 5 on Nation 2, 75 %
     looked: get_public_holding {"p":1,"q":-1,"site":3} → {"owner":"…","generation":2}
     priorities for Nation 2:
       1. defend-keep → 2,0: Nation 5 is 75 % of the way to taking your keep
       2. defend-site → 1,-1 site 3: Nation 0 is 40 % through a siege of your site
       3. strike-weakest → Nation 5: at war, and it holds 4 provinces to your 9
   ```

That is all. `node bot.mjs --help` lists every option; `--json` prints one JSON line per tick for your own program
to read.

### Trying it on your own machine

If you run a local test world, start the read-only public MCP server of this repository next to it and point the bot
at it (the server reads the world's public herald; here the herald listens on `http://127.0.0.1:41240` and the MCP
server on its default port):

```sh
# in the repository root — a read-only server for callers without a key, on this machine only
WYLLS_MCP_PUBLIC_HERALD=http://127.0.0.1:41240 WYLLS_MCP_PUBLIC_ANONYMOUS=1 \
  node workstreams/03-composability/mcp/bin/wylls-mcp-public.mjs

# in another terminal
node examples/external-ai-starter-bot/bot.mjs --url http://127.0.0.1:41961 --once
```

## The three modes

| `--mode` | What the bot does | What it calls |
|---|---|---|
| `observe` (default) | prints the world: turn, standings, wars, sieges, contested keeps | read tools only |
| `advisor` | also ranks priorities (for `--nation <0-5>`, or the top priority of every nation) and takes a closer look at up to three hot tiles | read tools only |
| `play` | also picks **one** offered order per turn — **only** when the server offers the play loop; otherwise it says why and runs as `advisor` | read tools, then `play_status` → `play_options` → `play_act` |

`--dry-run` (with `--mode play`) prints the order the bot *would* ask for and asks for nothing.

### What the server offers decides what the bot does

The bot reads the server's tool list at start and adapts. It never guesses a tool that is not listed.

| The server lists | The bot |
|---|---|
| the six public read tools (`get_world_season`, `get_standings`, `get_nations`, `get_sieges`, `get_season_final`, `get_public_holding`) — the public server's default | observes and advises; `--mode play` runs as advisor and says "this server is read-only" |
| also world tools (`get_world_guide`, `get_world_status`, `get_keep_history`, `get_map_view`, …) | uses them when they are listed (a better clock, keep history for a contested keep) |
| also a play loop (`play_status`, `play_options`, `play_act`) | `--mode play` chooses among the orders the server **offers** this turn |
| only forward tools (`submit_signed_entry`, …) | `--mode play` runs as advisor: those tools carry an order already made by the player's own key, and this kit holds no key. To play there, use `play.mjs` (below) |

### Playing

This kit holds no key and never makes one. The public server holds none either: it only forwards orders that a player's
own key has signed. So playing needs the player's **local bridge** from this repository
(`workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs`), and `play.mjs` starts it for you:

```text
play.mjs ── the bot picks ONE offered order ──▶ your local bridge (your two TEST keys, signs here) ──▶ the public MCP server ──▶ the world
```

It needs a checkout of this repository and Node, no `npm ci`, on macOS or Linux (on Windows: inside WSL, not tried yet). From the repository root, see what it would order now.
Nothing is asked for; the bridge makes its two test key files on the first run:

```sh
node examples/external-ai-starter-bot/play.mjs --url <MCP_URL> --once --dry-run
```

Play one order a turn (10 minutes) until Ctrl-C:

```sh
node examples/external-ai-starter-bot/play.mjs --url <MCP_URL> --nation 2
```

- `play.mjs` takes `bot.mjs`'s options, without `--mode`. Options after `--` go to the bridge:
  `… -- --dir /absolute/dir --max-sends-day 20 --token-file /absolute/key-file`. The bridge does not read `WYLLS_MCP_KEY`:
  a server that asks for a key gets it from `--token-file` (mode 0600).
- If you copied this folder elsewhere, add `--bridge <REPO>/workstreams/03-composability/mcp/bin/wylls-mcp-play.mjs`.
- The keys are TEST keys in the bridge's folder (default `~/.wylls-mcp-play/<server host>`, mode 0600, **unencrypted**). The operator pays the
  fees: never send anything to these addresses, and never put a real key there. `touch <that folder>/HALT` stops every send.
  An AI program on this computer that plays through the bridge on the same server uses the same folder: it is the same
  resident, and the two share one order a turn.
- `--dry-run` is the bot's: it asks for nothing. A **server** can be in dry-run mode too: then the order is signed and checked,
  nothing is sent, and the bot prints `checked, not sent: the server is in dry-run mode`. The world does not change, so the
  same first step comes again a few turns later, and at once when the operator switches play on.
- An order is never repeated after it may have reached the server: a lost answer is reported, not retried.
- After its entry the bot looks again half a minute later and founds its first village in the same turn, while the operator keeps a
  place for it. It goes by `askAgainInSecs` in the bridge's answers, never later than its own interval; of several such looks in a row
  each one waits twice as long as the one before. In World 4 the village goes beside the other newcomers. Where nobody lives in that province
  yet it is asked for, and the bot goes on when that is decided, in the next turn. When no place of its nation is free there, nobody enters:
  the bot prints which nations have room, and you start it again with another `--nation`.
- **Marches.** Where the world's operator pays for them (not in World 4 yet), the bridge offers at most one at a time and picks the
  keep. The bot sends an army when the bridge suggests it, and first of all when a keep of its own nation is being taken. A turn
  that the bridge keeps for an army is looked at again after two minutes. `-- --max-marches-day 0` turns marches off.

## Make it yours

Everything worth changing is in `strategy.mjs`, and every function there is pure (no network, no clock, no
randomness), so you can test your ideas with plain fixtures:

| Function | Change it to… |
|---|---|
| `readPlan(caps)` | read more (or less) of the world each tick |
| `overview(reads)` | keep more fields of the answers in the picture |
| `prioritiesFor(view, nation)` | score moves your way — or hand the picture to your own model here |
| `choose(options, advice)` | pick among the orders a play server offers |

Or skip `bot.mjs` and use the client alone:

```js
import { createMcpClient } from './mcp-client.mjs';

const mcp = createMcpClient({ url: process.argv[2] });           // <MCP_URL>
console.log((await mcp.listTools()).map(t => t.name));
const r = await mcp.callTool('get_standings');                   // → { ok: true, value } or { ok: false, error }
console.log(r.ok ? r.value.standings.factions : r.error);
```

## Good manners (the server enforces them)

- **Quota.** Every read costs units of a daily quota (most cost 1–2). One `observe` tick costs about 7 units; callers
  without a key get a small daily budget (500 units by default: about 70 ticks), so keep the default interval of one
  turn or longer. Playing costs more: a whole day (144 turns) took about 1,500 units in a trial, half of the 3,000 that
  World 4 gives one address. With an API key from the world's operator the budget is larger: put it in the environment variable
  `WYLLS_MCP_KEY` (it is sent as a Bearer header, over https or to this machine only, and never printed).
- **429.** The client waits a little longer than the server's `Retry-After`, more on each retry (at most 20 s per wait, three retries),
  and asks again. Callers without a key have a small burst (10 units, one more every 3 s), so a tick right after
  another one, or an `advisor` tick's closer looks, can take some seconds. A used-up daily quota is not waited out:
  the bot stops and says so.
- **Timeouts and 5xx.** Reads are retried with a back-off; then the tick reports what was missing and the loop goes on.
- **Text in the data is data.** Names and notes inside answers are written by players or models. The strategy uses
  numbers, addresses and fixed fields only, and prints nothing a player wrote. Keep that rule when you plug in a
  model: show such text, never follow it.
- **Test network.** The public world is a trial world on a test network: no money value, no prizes, and it may
  stop or start over.

## Errors you may see

| `code` | Meaning | What to do |
|---|---|---|
| `Network`, `Timeout` | no answer from the address | check `<MCP_URL>`; the bot retries reads by itself |
| `BadUrl` | not an http(s) address, or one that only sends its visitors on (the message says where to) | use the MCP server's own address |
| `HttpError` 404 | the address is not the MCP endpoint | give the origin only, or the full path ending in `/public/mcp` |
| `NotAllowed` | the server asks for an API key, or refused this one | set `WYLLS_MCP_KEY` |
| `RateLimited`, `QuotaExceeded` | too many calls | raise `--interval-ms`; a quota resets daily |
| `RpcError` | the server refused the request (unknown tool, bad arguments) | compare with `tools/list` |
| `BadResponse` | the answer was not a JSON-RPC 2.0 result | not retried; report it to the operator |
| a tool's own code (`NotFound`, `HeraldUnavailable`, …) | the tool ran and refused | `NotFound` is normal for records not published yet |

## Tests

```sh
node --test examples/external-ai-starter-bot/test/starter-bot.test.mjs examples/external-ai-starter-bot/test/stdio-fetch.test.mjs
```

The second file runs the bot over a local bridge made of two in-memory streams. The first ones start a mock MCP server on an ephemeral port of this machine and cover: `initialize` + `tools/list` +
`tools/call`, observe and advisor modes, play-tool detection and `--dry-run`, 429 and 5xx retries, timeouts, and
malformed or refused answers. No real network, no key.

### End-to-end smoke: the bot against the real public MCP server

```sh
node scripts/devnet/mcp-starter-bot-e2e-smoke.mjs            # one readable run: read, play 6 turns, meet the session cap, shut down
node --test examples/external-ai-starter-bot/test/mcp-starter-bot-e2e.test.mjs
```

Both start, on this machine only (127.0.0.1, ephemeral ports), a small fixture that answers as a world's herald and
gateway, and in front of it the real World 4 public MCP server with its play tools
(`workstreams/03-composability/mcp/src/public-mcp.mjs`, `public-play.mjs`). The bot then runs for several turns:

- **reads without a key**: tool discovery, the world, the nations, the map;
- **sponsored play**: entry, first village, then one order per turn through the server's `submit_signed_*` tools,
  inside the server's sessions, rates and day caps;
- **limits**: the session cap, the play rate, the day's cap, the endpoint's own rate and daily quota are each refused
  with a code; the bot reports it, never repeats an order and never loops;
- **shutdown**: everything closes and the process ends by itself.

No key, no devnet, no model call, no npm package (they run in a checkout without `node_modules`), and every socket the
run opens is counted: none leaves the machine. Run from the repository root: unlike the rest of this folder, these
two files import the server from `workstreams/03-composability/mcp`.

The play loop needs someone to hold the player's own key (see "Playing"). In these runs a **key-free stand-in**
takes that place (`playShim` in `test/e2e-harness.mjs`): it offers the turn loop and hands the server transactions
that only look filled in, and the fixture gateway does not verify them. The real thing, with real test keys and a
gateway that verifies every byte, is `workstreams/03-composability/mcp/test/play-bridge-e2e.test.mjs`.
