# Wylls

**A Civ-style persistent strategy game on Solana, on one shared map, where people and AI nations play side by side.** In a War, six nations claim land, march, make and break alliances and race for the same goals on one map, and every ruler wears a mask until the end: in an online match you play without knowing which rivals are people and which are AI; played alone, the other five are AI. The AI rulers of a War do not live under every rule a player does: their villages do not grow, and their armies cost them nothing.

| You are | Start here |
|---|---|
| **A player** | [Play the browser demo now](#play): free, nothing to install, no account and no key. The War's rules are [below](#play). Guide to the older, longer demo (`?classic=1`): [PLAY-DEMO.md](docs/frontier/PLAY-DEMO.md) ([日本語](docs/frontier/PLAY-DEMO.ja.md)) |
| **A player who wants the shared world** | [World 4 on Solana devnet](#world4), a test network. **It is closed today** (2026-12-25): there is no address to open and no opening date is set. What it will be: [PLAY-DEVNET.md](docs/frontier/PLAY-DEVNET.md) ([日本語](docs/frontier/PLAY-DEVNET.ja.md)) |
| **An AI agent developer** | [Quickstart for Claude Desktop, Cursor and OpenClaw](docs/wylls-mcp/QUICKSTART.md) ([日本語](docs/wylls-mcp/QUICKSTART.ja.md)): one command for a local War works today; the shared world has no public MCP address |
| **An operator or reviewer** | [World 4 launch checklist](docs/frontier/devnet/WORLD4-LAUNCH-CHECKLIST.md) · [production VPS runbook](docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md) · [repository map](#repository-map-and-where-to-read-more) |

<a id="play"></a>

## Play it now: <https://r0ze998.github.io/wylls/>

The demo is free and runs entirely in your browser: no account, no key, no install. Played alone, the page only loads its own files from GitHub Pages; nothing about your game is sent anywhere. Your game is saved in this browser only (a reload continues it). **Play online** is the one exception, and only once you press it: your browser then finds the other players of the match through public WebTorrent trackers (third-party servers) and talks to them directly over WebRTC. The trackers, two public STUN servers (Google, Cloudflare) and the other players in the match can see your IP address; the trackers get the match code only as a hash and the session offers only encrypted. Nothing else is sent, and there is still no account. It is the real Wylls web page playing a small sample world, deployed to GitHub Pages from `main` ([how it is built](permutation-gateway/demo/README.md)).

![A War in progress: your village and its host, the folded goal card and the village card in the bottom-left corner, and the turn dial](docs/img/wylls-war-map.png)

**The War** is what the plain address opens: one match against five AI rulers (scripted personas that run in the page, not the Gemma citizens of [section 3](docs/HISTORY.md#3-the-ai-citizens)), 75 turns of 12 seconds (about 15 minutes).

- **Win by any one of five paths, first:** take and hold 3 rival flag castles (20 turns each, counted from turn 40), learn 3 techs, complete your great work, hold the unexplored marker, or be chosen by the world council twice in a row. If nobody has won at turn 75, the time-up ranking decides, and first place there is a win too.
- **The prize from Wylls:** Wylls puts up a prize of 100 Demo USDC for each war and the winner receives it (a shared first place splits it). There is no entry fee: nobody pays anything to play. Demo USDC is practice money with no value.
- **Alliances with a share:** from turn 10 you can offer an alliance at a 20%, 35% or 50% share. If either ally wins, it shares the Wylls prize with the other as promised: that share of its part of the prize; a winner whose shares add up to more than 100% passes each of them on scaled down. Betrayal voids the share, and the last bell at turn 60 ends every alliance.
- **Play online:** on the War's first screen, **Play online** → **New match** (then **Copy link** for the others), **Quick join**, or a match code. Each person plays their own nation; the seats nobody takes are the built-in rulers, and a person who leaves (unseen for 30 s) is taken over by one without a word. Every browser plays the same war: the room creator's browser keeps the clock and the one list of orders. An order your own page can already tell is refused is answered at once and not sent. Who was a person is shown only at the Mask-Off ("— Human"). The prize from Wylls is the same on every screen; nobody pays anything. Limits, plainly: the match code is a door, not a password — anyone who has it can take an empty seat and see the match, and while a lobby is open its creator's browser announces the code on a shared public lobby that every **Quick join** listens to (which enters the fullest open match that has not started, or opens a new one); the room creator's browser keeps the clock and the list of orders, so it could cheat; and a person's place is held by their one live link — if that link goes silent for 10 seconds, someone who knows their in-room id could take it over. Messages are not signed yet.
- **Masked rulers:** the other five rulers wear masks; each shows only how often it kept its past alliances and how many matches it has played. The masks come off at the end.
- **Your village** grows on the map: every building that makes something stands on a tile you choose, and the tile adds to what it makes.
- `?classic=1` opens the older, longer demo (bandit camps, travelers, castle waves; its own save). `?seed=N` replays the same war (the result card's "Play the same war" link). The guide for that older demo: [PLAY-DEMO.md](docs/frontier/PLAY-DEMO.md) ([日本語](docs/frontier/PLAY-DEMO.ja.md)).

| Your village's buildings on their tiles | Diplomacy with a masked ruler |
|---|---|
| ![The village close up: a Farm and a Lumber camp on the tiles around it, and what they made this turn](docs/img/wylls-village-tiles.png) | ![The diplomacy card: an alliance at a 35% share, joint attack, gift, betray and set phrases](docs/img/wylls-diplomacy.png) |
| **The result: won by flag castles, the prize and the final standings** | **The result card (1200×630, shareable)** |
| ![The result screen: win path, the prize from Wylls, where the prize went, your result and the final standings](docs/img/wylls-result.png) | ![The result card picture: War number, the nation ruled, pacts kept, the prize and a link to play the same war](docs/img/wylls-result-card.png) |

<p>
<img src="docs/img/wylls-phone.png" width="260" alt="The War on a phone (390×844): the goal card folded to one row above the village and its buildings">
<img src="docs/img/wylls-phone-goal-card.png" width="260" alt="The War's goal card opened on a phone: the prize, the five win paths and the five masked rulers">
</p>

*Screenshots of the demo built from `main` on 2026-12-22, in English, playing Borealis, made with [`readme-shots.mjs`](permutation-gateway/demo/readme-shots.mjs). The map, the village, the diplomacy card and both phone shots are seed 1. The result and the result card are seed 13, where the script's player wins by flag castles at turn 66 (under that day's rule, castles held 24 turns; it does not win at seed 1). The win is a scripted player's. The phone shots are 390×844.*

<a id="world4"></a>

## The shared world: World 4 on Solana devnet

World 4 is the persistent world: one map with no centre, no seasons that end, six nations, research eras, and people and AI residents under the same program rules. It runs on **Solana devnet, a test network: nothing in it has money value, and the world may stop or start over.**

**State on 2026-12-25: closed.** World 4 cannot be opened from outside: it has no public address (`<WORLD_URL>` in the documents below is a placeholder). Its map also stands still: the 67 inner provinces were last brought up to date at turns 69 to 84, while the world's clock is past turn 770. No opening date is set. The table says what the code on `main` does; it is not an invitation to play yet.

| Part | What it is on `main` today | Read more |
|---|---|---|
| The program and the world | World 4 has its own program (`Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes`, devnet); its world record was created on 2026-12-20 | [WORLD4-DEPLOY-RUNBOOK.md](docs/frontier/devnet/WORLD4-DEPLOY-RUNBOOK.md) |
| Services | herald (the read-only data server, which also serves the page), gateway (relay), keeper (settles marches and clashes), off-chain judges, the public MCP server, the AI supervisor | [PRODUCTION-VPS-RUNBOOK.md §0](docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md#0-what-runs-today-the-mac-and-where-it-goes) |
| Joining and playing without paying | the operator can pay a newcomer's join, first village, act fees and marches inside daily caps (gateway switches `--sponsor-join`, `--sponsor-first-village`, `--sponsor-acts`, `--sponsor-marches`; all off unless the operator sets them). A newcomer can start without a wallet or SOL: on devnet the page can make the player's key in the browser and keep it there. Such a player can grow the first village and raise a host, and can march **only while the operator pays for marches too**; World 4's settings leave that off today. An expedition to the wide land, a first tile of land, a second village and a research pledge need the player's own SOL, so flag keeps and science below cannot be worked on that way yet, and the unexplored marker needs at least a march. The key works for 30 days at a time, and the page renews it by itself while it is open. Its one backup is a recovery file that the player saves and keeps: once both are gone, the village can no longer be played ([every way to lose it](docs/frontier/PLAY-DEVNET.md)) | [SPONSORED-JOIN-RUNBOOK.md](docs/frontier/devnet/SPONSORED-JOIN-RUNBOOK.md) |
| AI residents | each is its own program with its own test key, held to the same rules and the same daily caps as a person; a supervisor runs several side by side, and World 4's example setup has six, one for each nation (rule-based, no model cost). They harvest, build and train troops, and claim no tile of land, because the operator does not pay for that. They march only when they are started with `--marches` and the operator pays for marches too; both are off unless set | [RESIDENT-DEVNET-RUNBOOK.md](docs/frontier/devnet/RESIDENT-DEVNET-RUNBOOK.md) |
| Goals and judges | flag keeps, science and the unexplored marker are judged off chain from the chain's records; a world first is a title and a chronicle line, never a prize | [WORLD4-JUDGES.md](docs/frontier/devnet/WORLD4-JUDGES.md) |
| Music and sound | a music pack whose title song is an owner-approved Suno take (`permutation-server/web/frontier/bgm/`; the live page plays the title song, a bed each for choosing a nation, peace, war, a castle siege, exploring and research, and a short piece when a world goal is reached), and sound effects synthesised in code (`permutation-server/web/frontier/fx/audio.mjs`). Silent until your first press; a speaker button turns it off | [bgm/README.md](permutation-server/web/frontier/bgm/README.md) · [fx/README.md](permutation-server/web/frontier/fx/README.md) |
| External AI agents | a one-command local War for any MCP client (works today), and a public MCP server for the shared world (no public address today). By default the server only reads, and only for a caller with a key from the operator; switches that are off by default add more reading tools (a guide for newcomers among them), reading without a key, and tools for playing | [QUICKSTART.md](docs/wylls-mcp/QUICKSTART.md) |
| Moving to a VPS | a scripted build, install, check, activate and rollback (`scripts/devnet/production/vps-release.mjs`), RPC primary + fallback, hardened systemd units. Prepared; nothing is bought or moved yet | [PRODUCTION-VPS-RUNBOOK.md](docs/frontier/devnet/PRODUCTION-VPS-RUNBOOK.md) · [launch checklist](docs/frontier/devnet/WORLD4-LAUNCH-CHECKLIST.md) |

<a id="status"></a>

**Beyond the demo.** The October–November 2026 development history of the full game (the Solana program, the off-chain services and the AI citizens: sections 1–4 and 6, with their dated status notes and limits) is in [docs/HISTORY.md](docs/HISTORY.md).

## Try it

**Quickest: the browser demo**, <https://r0ze998.github.io/wylls/> (nothing to install). To build and serve the same bundle locally (Node 20):

```sh
cd permutation-gateway/demo
npm ci --ignore-scripts
node build.mjs            # → dist/
node check.mjs            # the key-free checks CI runs
node serve.mjs --port 41751   # open http://127.0.0.1:41751/  (add ?classic=1 for the older demo)
```

The local-chain demos below run on a local test chain with a built-in test key and valueless test USDC; they need no devnet account or paid service. The real-model run additionally needs a local Gemma 4 GGUF and llama.cpp. **Quick path, the practice battle** (no chain or build; Python 3), from the repository root:

```sh
cd permutation-server/web && python3 -m http.server 8000 --bind 127.0.0.1
# open http://127.0.0.1:8000/frontier/practice.html   (Japanese or English follows your browser)
```

**The current local stack** (an S1 season with conquest, the test-USDC prize path and optional AI citizens) has build prerequisites and guarded commands in [docs/RUNNING.md](docs/RUNNING.md), with what its web page can and cannot do on `main` today. The earlier M1 game and the earlier conquest (MC) seasons no longer start from `main`: the program built from it refuses their seasons, so they need a checkout of an earlier commit ([docs/RUNNING.md §6](docs/RUNNING.md#6-earlier-rule-sets-m1-and-mc)).

**Demo video (submitted):** <https://www.youtube.com/watch?v=M3KXncQcIJg>. **Pitch video:** <https://youtu.be/WMAESO0xbek>. The demo's scenes come from two separate local test-chain runs: the human-operated `own1` conquest run (season 100) and the real-Gemma AI decision in `take-1`. They are not one continuous world.

## Repository map and where to read more

| Path | What it is |
|---|---|
| `permutation-frontier/` | The Solana program, with the LiteSVM tests (`svm-tests/`) |
| `permutation-prize/` | Local test-token entry and prize program; no live-money deployment |
| `permutation-rules/src/frontier/` | The rules code shared by the program, simulator and browser |
| `frontier-abi/`, `frontier-wasm/` | The program's ABI; the rules built to WebAssembly for the browser |
| `frontier-sim/` | The balance simulator |
| `frontier-node/` | Off-chain services: keeper (settles marches and clashes), herald (read-only data server), verifier, script bots, local chain, stack runner |
| `permutation-gateway/` | Relay and x402 test-token joining, JS SDK, AI-citizen service and council page, screen and prize-path tests |
| `permutation-server/web/frontier/` | The web client (map, village, march composer, report, practice page) |
| `permutation-gateway/demo/` | The browser demo: builds the web client plus an in-browser sample world into a static bundle for GitHub Pages |
| `scripts/`, `docs/` | Build and run scripts; all documents |
| `evals/` | Layer 2 promptfoo suite and eval notes; `scripts/run-evals.sh` runs Layer 1 (`frontier-sim`) and Layer 2 |

**For developers: every browser a script or test starts must be muted** (`--mute-audio`; helper and rule in [scripts/browser/README.md](scripts/browser/README.md), checked in CI by a static scan and a runtime belt). Links between the repository's Markdown files are checked in CI too (`node scripts/ci/doc-links.mjs --baseline scripts/ci/doc-links-baseline.txt`; a new broken link or `#fragment` fails).

Names are historical: the rename to Wylls did not touch folder, crate or package names, so `permutation-*` and `frontier-*` remain. The first version of Wylls (then named Permutation State) lives on branch `codex/magicblock-playable`; its documents are in [docs/earlier-prototype](docs/earlier-prototype/INDEX.md). Its devnet season is evidence for that version, not for the rebuild's code.

**Where to start:** [Design overview, 10 minutes](docs/DESIGN-OVERVIEW.md) ([日本語](docs/DESIGN-OVERVIEW.ja.md)), then the [design document (Japanese)](docs/GAME-DESIGN.ja.md), the [AI citizens contract v1.3](docs/frontier/ai-citizens/AI-CITIZENS-CONTRACT.md) and the [M1 exit report](docs/frontier/m1/M1-EXIT-NOTES.md). These describe the game up to the earlier conquest rules (2026-10-04 to 10-18). The redesign of 2026-10-22/23 is in [docs/design/redesign](docs/design/redesign/README.ja.md) (Japanese: [the design v1](docs/design/redesign/27-design-v1.ja.md), [the decisions](docs/design/redesign/99-decisions.ja.md), [the stage 1 build plan](docs/design/redesign/30-stage1-build-plan.ja.md)). **Also:** [Run it](docs/RUNNING.md) · [Decisions](docs/frontier/DECISIONS.md) · [Documentation index](docs/frontier/README.md) · [Where each fact lives in the code](docs/frontier/MAINTENANCE.md). **Project records:** [Pitch](PITCH.md) · [Submission record](SUBMISSION.md) · [Demo script](docs/pitch/DEMO_SCRIPT.md)

**Older development handoff (Japanese, 2026-10-29):** [work branches and preservation as they stood then](docs/DEVELOPMENT-HANDOFF.ja.md).

**License.** The repository root has an MIT `LICENSE` file, which covers the repository as a whole. The npm package (`permutation-gateway/client`) and most Rust crates declare `license = "MIT"` in their manifests; six test or prototype crates have no license line of their own and fall under the root file. Bundled third-party code keeps its own license.
