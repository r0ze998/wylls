# ⑬ External residents on devnet, operator-paid: runbook

**日本語の要約**
1. r0ze さんの決定（2026-12-07 18:55「item 13 の devnet 外部住民は、item 25 と同じ形の1日の上限の中で運営が払う」）の実装です。住民（⑬ の頭とランナー）は自分のウォレットを手元で作りますが、SOL は1枚も持たず、入金も頼みません。
2. 住民が送る取引はすべて、ゲートウェイの item 25 の「運営が払う」道を通ります。参加（#554 POST /f/join）、最初の村（#562 POST /f/relay、ウォレットごとに一度）、村の命令（#561 POST /f/devnet-play/act/sponsored、手数料だけ）です。この三つを運営が払わないゲートウェイでは、住民は始まりません。
3. 広い土地の申し込みや二つ目の村など、運営が払わない命令は署名する前に断ります。ウォレット払いに切り替えることは決してありません。進軍は `--marches` を付けた住民だけが、運営が進軍を払っている間だけ行います（§9。既定はオフ。今の World 4 では運営も住民もオフです）。
4. 上限は二重です。運営の帳簿（1日の件数と SOL、ウォレットごと、ネットワークごと）に加えて、住民自身の上限（既定で1日 48 回、0.02 SOL、送る間隔 20 秒。上限の上限は 200 回・0.1 SOL・5 秒）があります。運営の上限に当たったら、運営の次の日（JST 0 時）まで止まります。
5. 前提：#554・#561・#562 とこの住民のコード（#570）は main にあります（#562 は 2026-12-19 にマージ）。残りは、生きたゲートウェイのフラグと中継 payer への入金（Q-I25-1-1）です。三つを払わないゲートウェイに対しては、住民は `DevnetNotOperatorPaid` で始まりません。
6. 命令に署名する鍵の期限は、参加から最長30日です。住民は期限の1週間前から、同じ鍵の期限を自分で延ばします（POST /f/relay の SetSession。手数料は村の命令と同じく運営が払い、その日の1回に数えます）。止めているあいだに期限が過ぎた住民も、次に動かすと最初に延ばします。**2026-12-26 より前の版で動いている住民は延ばさないので、参加から30日がたつ前に新しい版で動かし直してください**（過ぎると `SponsorActSessionExpired` で止まります。新しい版で動かし直せば、同じ村で続けられます）。
7. World 4 では、村をまだ持たない住民は、新しい人が始めるのと同じ場所（世界の端、リング128）に最初の村を建てます。世界の判定役が「未踏の印」を立てたと答えるまでは、参加もせずに待ちます（§10）。すでに村を持つ住民と、ほかの世界の住民は、これまでと同じです。

## 1. What it is
- Program: `workstreams/13-citizens/resident/devnet/client.mjs`, with its write path in `transport.mjs`.
- It uses the local resident's brain and runner: `resident/local/brain.mjs` and `runner.mjs` `localStep`. That means one decision a turn, a restart-safe journal, and no transaction ever sent twice.
- It plays for as long as the world runs (`resident/devnet/limits.mjs`): what bounds it is counted by the day (section 5), and `HALT` stops it. Versions before 2026-12-26 stopped after 500 decisions, after some days, and again at every new start (`stop` with `max-turns` in the log). Start such a resident again with this version, over the same folder: it is the same resident with the same village.
- It reads the public herald (`/h/season`, `/h/status`, `/h/me/<own>`, `/h/province/*`) and writes to the gateway (`/gw` behind the herald).
- It uses no model, no paid API, and no MCP.

| order | route | who signs | who pays |
|---|---|---|---|
| Join | `GET /f/relay`, then `POST /f/join` (item25-1, #554) | the resident's wallet, as the Join authority | the operator's pool payer: fee and Citizen rent |
| first village (PlaceHome / FileTicket) | `POST /f/relay` (item25-1-village, #562) | the wallet, as actor | the pool payer: fee and Holding rent, for one village per wallet (until it has had one: `--sponsor-village-tries` requests in all, 3 unless set) |
| Harvest, Build, Train, Muster, WideHarvest/Build/Train/Muster, TerritoryClaim | `POST /f/devnet-play/act/context` (sponsored context), then `POST /f/devnet-play/act/sponsored` (item25-actions, #561) | the resident's SESSION key (named in its Join) | the pool payer: the fee only (an act that would make it pay rent is refused, `SponsorActPaysRent`) |
| a later end for the session key (SetSession, once in about 23 days) | `GET /f/relay`, then `POST /f/relay` (item25-actions, #561) | the wallet | the pool payer: the fee only, counted as an act |
| every send | `GET /f/tx/{signature}` | – | – (a read) |

- The Join's session key is a second key of the resident's own, not its wallet. #561 refuses an act signed by the wallet itself.
- A session lasts at most 30 days (`proc/citizen.rs`, `MAX_SESSION_SECS`). The resident asks for 30 days minus 600 s, at the Join and again from a week before the end (`orderkey.mjs`): its wallet names the same session key with a later end. See §7.
- **Marches (`Depart`):** only with `--marches`, and only while the gateway's info says the operator pays them (Q-I25-D-1 (a), 2026-12-19; `--sponsor-marches`, off by default). See §9.
- **Never sent:** ExpeditionDepart, WideClaim, FileOutpost, a SetSession for any other key, a second village, and `Depart` without `--marches`. The resident refuses these with `ResidentNotOperatorPaid` before it builds or signs anything.

## 2. Before the first resident (operator)
1. Build the gateway from a main that has #554, #561, #562 (merged 2026-12-19) and #570.
2. Restart the live gateway with all three switches, as SPONSORED-JOIN-RUNBOOK.md says:
   - `--sponsor-join` with the daily count and SOL caps;
   - `--sponsor-first-village`;
   - `--sponsor-acts` (Q-I25-A-1 (a): `--sponsor-acts-daily-count 2000 --sponsor-acts-per-wallet 200 --sponsor-acts-per-ip 400`).
3. Fund the relay pool (Q-I25-1-1). It pays nothing below `--min-pool-sol`.
4. Check the gateway's info: `POST /gw/f/devnet-play/act/context {"schema":"frontier-devnet-play-act-info-v1"}` must show `join.sponsored`, `first_village.sponsored` and `actions.sponsored` all `true`. The resident checks the same and refuses to start otherwise (`DevnetNotOperatorPaid`).

## 3. Cost, and how many residents fit in the caps
- One resident's start, at devnet's 5,080 lamports a byte:
  - Join: 2,610,960 lamports.
  - First village: 7,162,640 lamports.
  - Total: 9,773,600 lamports (`transport.mjs` `WORST_LAMPORTS`: a worst case; the cluster's own rent rate may be lower).
- Each act costs 10,000 lamports (two signatures).
- At the default of 48 sends a day, a resident spends at most 0.00048 SOL a day on acts after its start.
- The operator's per-network limits are what bind residents run from one machine:

| limit (Q-I25 recommended values) | per network per day | so, from one machine |
|---|---|---|
| sponsored Joins (`--sponsor-join-per-ip 3`) | 3 | at most 3 new residents a day |
| sponsored first villages (`perIp`, own count) | 3 | the same 3 |
| fee-paid acts (`--sponsor-acts-per-ip 400`) | 400 | 8 residents at 48 acts a day |

- Residents share the daily SOL cap with players. One resident's start is one player's start, so keep residents to a few per day.
- A resident run behind the herald's tunnel counts against the operator's own network address (X-Forwarded-For).

## 4. Running one resident
```sh
H=https://<public host>        # the herald; the gateway is $H/gw
node workstreams/13-citizens/resident/devnet/client.mjs \
  --gateway $H/gw --herald $H \
  --key <dir>/wallet.json --session-key <dir>/session.json --new-key \
  --dir <absolute state dir> --nation 2 \
  --expect-program GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr --expect-season 5iDH2fZy6jstCpHRvnVxAKY5xqnS63ohAyayvVNPLBHJ
```
- **Keys:** `--new-key` makes two TEST-only key files (mode 0600, the external-resident `key.mjs` format), if their paths are free.
  - Only public addresses and signatures leave the process. The log never holds key bytes.
  - Never fund the wallet: the resident does not need SOL, and never asks for it.
- **Stop:** `touch <dir>/HALT`, which it reads at the next look, or SIGINT / SIGTERM.
- **State dir:**
  - `state.json` and `decisions.jsonl`: the runner's, as locally.
  - `devnet-sigs.json`: the resident's own signature → the transaction signature (the pool payer's).
  - `devnet-budget.json`: today's sends and lamports, and any pause.

| flag | default | ceiling | meaning |
|---|---|---|---|
| `--max-sends-day` | 48 | 200 | operator-paid sends a day (the operator's day, JST midnight) |
| `--max-sol-day` | 0.02 | 0.1 | operator lamports a day, counted at the worst case |
| `--min-gap-ms` | 20,000 | ≥ 5,000 | between two sends |
| `--cadence-ms` | 15,000 | – | between two looks |
| `--marches` | off | – | the resident may march while the operator pays marches (§9) |
| `--max-marches-day` | 4 | 10 | marches a day of its own; refused without `--marches` |
| `--expect-program` / `--expect-season` | none | – | refuse a gateway that serves another program or Season |
| `--gateway` / `--herald` | required | – | https, or http on localhost / 127.0.0.1 only; herald reads are pinned to that one base |

## 5. Abuse and rate limits (both sides)
- **Operator side** (item 25, unchanged here):
  - daily count and SOL caps;
  - per wallet: one Join a day, one first village ever (`--sponsor-village-tries` requests for it in all, 3 unless set), 200 acts a day;
  - per network: 3 Joins, 3 first villages and 400 acts a day;
  - signature, replay and session checks before anything is reserved;
  - a simulation drain guard;
  - fail-closed durable commit before any send.
- **Resident side** (`transport.mjs`):
  - one process per `--dir`: a second one over the same folder does not start (exit code 2, `lock` in the log with the reason), because the day's counts are kept there. `<dir>/resident.lock` left behind by a killed process does not block: the next start takes it over, at once on the same machine, otherwise after about three minutes;
  - its own budget (above), counted before the bytes leave, and given back when the gateway refused before sending;
  - the gap between sends;
  - a daily-cap answer (`Sponsor*DailyCount|DailySol|WalletLimit|IpLimit`, with `retryAt`) pauses it until the time it names (the operator's next day, or earlier when the gateway shares out what is left of the day), without a time until the operator's next day;
  - `OperatorLowFunds`, `RateLimited` or an unavailable book pauses it for as long as the answer says (`retryAt`, `retryIn` or the header `Retry-After`), else for 30 minutes;
  - the gateway's own chain node did not answer (503 `LocalActRpcUnavailable`, `LocalMarchRpcUnavailable`): nothing was sent. It pauses for as long as the answer says, else 10 seconds, and asks again with a new transaction; no failure hold, and nothing is counted. A march is asked again from the next turn on;
  - 409 `LocalActMessageUsed` (the gateway knows these bytes from before) and 502 `LocalActSendRefused`: the outcome is `unknown`; it is followed by the signature the answer names, never re-sent;
  - `RelayPending` (503: the gateway pauses every sponsored relay write until an earlier one is finalized, often another wallet's Join a few seconds old) that names another transaction's signature means nothing of this resident's was sent. It is not a refusal: no failure hold. The resident waits 30 s and asks again in the same turn. If the named signature is the fee payer's signature of the resident's own message, the gateway may have sent it, so the outcome is `unknown` and it is followed, never re-sent. One that names no signature but a time (`retryIn`, `retryAt`) is about the resident's own request for its first village: it waits for its draw, or what became of it is not known for good yet. Nothing was sent, no failure hold; it waits that long. A `RelayPending` that names neither is still treated as a refusal;
  - a wait shorter than the client's cadence (the gap after such a send) is waited out before the next look, so it never comes back as a `ResidentBudget` refusal;
  - an answer meaning "never for this wallet" stops it, and it never falls back to wallet-paid: `SponsorJoinOff`, `SponsorActOff`, `SponsorVillageUsed`, `SponsorActNotSession`, `SponsorActSessionExpired`, …;
  - one action a turn (runner).
- The operator watches `GET /f/operator/sponsor-join` (operator token): residents appear there as ordinary wallets.

## 6. Smoke test record (2026-12-07, item13-devnet-residents)
- **Setup:** a throwaway gateway, built from #561 + #562 combined locally, on 127.0.0.1:41590/41591, against devnet World 3. Caps: 0.02 SOL a day, 4 Joins, 40 acts. Its pool key came from a fresh local seed.
- **Result (`dryrun-1/2.jsonl`):** the resident discovered World 3 and read the live herald (turn 1628). The brain chose Join. The gateway's relay path took the wallet-signed Join and refused it before sending, with `OperatorLowFunds` (the pool held 0 SOL). The resident gave the send back to its budget and paused. No SOL was spent.
- **Not done:** the live send.
  - The devnet RPC faucet is closed (`410 … faucet.solana.com`).
  - Moving operator SOL needs r0ze's OK.
  - Also, the live relay pool (`Hce7mcit…`) held 0 SOL.
  - Re-run this section's §4 command against the live gateway once §2 is done.

## 7. Known limits
- **The session key's 30 days (since 2026-12-26).**
  - From a week before the end the resident gives the key a later one by itself, between two turns. It is one send of its own day and one act of the operator's; `key` lines in the log say `renewed` (with the new end) or `not-renewed` (with the code).
  - A refusal that names a time is kept to that time. Without one it asks again after ten minutes. Until the key ends it plays on.
  - Once the key has ended, nothing is signed with it: the resident waits, looks once a minute, and asks for the renewal again. The program takes a SetSession after the end too, so a resident that was stopped for longer is renewed at its next start.
  - A resident that runs an older version does not do this. It stops for good 30 days after its Join (`SponsorActSessionExpired`, and the supervisor does not start it again). Start it again with this version, before or after that day: the wallet, the village and the state folder stay as they are.
  - A Citizen that names another key than this resident's is left alone: the resident stops, as before.
- The resident plays its own village and the land around it (`wide: false`): no wide-land eyes, territory eyes, goals or plans on devnet yet. Its first village goes to the middle of the map; in World 4, beside the newcomers at the edge (§10).
- A crash between a POST and its answer leaves the line without a transaction signature. The runner expires it after 120 s and never sends it again; the order may still have landed.

## 8. 24/7 multi-resident supervisor (World 4)
- **Program:** `scripts/devnet/ai-supervisor.mjs`
- **Template config:** `scripts/devnet/world4-ai-residents.example.json` (6 residents, nations 0–5, 48 sends/day each = 288 sends/day ≤ 400 per-IP act cap, 0.02 SOL/day each, 0.15 SOL/day fleet cap, $0/day inference cap for rule-brain residents; since 2026-12-23 each nation also has an `archetype`: expansionist, fortifier, scholar, raider, expansionist, fortifier — template voice only at $0).
- **What it enforces:**
  - **Restart backoff & fatal halt:** exponential backoff on transient exits (resets after `stableResetMs`); halts without spin-looping on permanent operator/session errors (`DevnetNotOperatorPaid`, `SponsorJoinOff`, `SponsorActOff`, `SponsorActSessionExpired`, etc.) or after `maxConsecutiveFailures`.
  - **Daily spend caps (JST operator day):** reads each resident's `devnet-budget.json` (sends + lamports) and optional `inference-budget.json` (USD), enforcing both per-resident and fleet-wide caps. Residents hitting a cap are paused (`SIGTERM`, and no new start) until JST midnight and resumed automatically the next operator day.
  - **A stop for one resident:** `touch <stateRoot>/<id>/HALT`. The resident stops at its next look, and nobody starts it while the file is there, a newly started supervisor neither (`halted_operator` in the health summary). Take the file away and it plays on from the next tick. The supervisor writes no such file itself; it removes only what a version before 2026-12-26 left of its own pauses. (Those versions removed yours too and started the resident again a second later: there, stop all, or set `enabled: false` and start the supervisor again.)
  - **Health summary JSON:** atomically writes `<stateRoot>/supervisor-health.json` (`schema: "wylls-ai-supervisor-health-v1"`) on every tick. Never logs or writes key bytes.
  - **Personalities and the chronicle voice (p2-ai-residents-chronicle, 2026-12-23; off unless a resident has `archetype`):**
    - `archetype`: `expansionist` | `fortifier` | `scholar` | `raider` (`workstreams/13-citizens/resident/personality.mjs`). Weights added to the scores of the SAME candidates the rule brain already makes; a held order stays held. On devnet today the resident's orders are Join, PlaceHome, Harvest, Build, Train and Muster, so what differs is: a fortifier forms its guard (Muster) and builds stone first, a raider trains spearmen from idle stock before it builds and builds ore first, a scholar builds gold first, an expansionist plans three buildings ahead with a thin reserve. The land / research / expedition weights only matter where those orders exist (local worlds). The archetype can be changed between restarts (the goal cannot).
    - Voice: after an order that landed, and every 36 turns about another nation, the resident writes one line in English and Japanese: `voice` lines in `decisions.jsonl`, `<dir>/voice.jsonl`, `<dir>/voice-latest.json`; the supervisor's health summary carries each resident's `archetype` and latest `voice`. The "diplomacy" lines are words only: no pact order exists on devnet and a line changes nothing in the game. Players do not see these lines yet (no herald route; open question Q-P2ARC-1).
    - No repeats (p3-ai-residents-diplomacy-polish, 2026-12-24): two lines running never use the same template or the same opening, in either language — every line a resident can say twice in a row has at least two ways to be said per archetype. The resident remembers its last 8 template ids in `<dir>/voice-recent.json` (read back at a restart; delete it freely). `voice.jsonl` and `voice-latest.json` keep their shape.
    - Diplomatic memory (same change; `workstreams/13-citizens/resident/diplomacy.mjs`; only for a resident with an `archetype`, and only once something feeds it): one number per neighbour, moved by incidents (a raid, a siege, a keep taken, a border pressed, a trade, aid, a shared enemy) and fading every peaceful turn; the stance read from it is `rival` | `wary` | `neutral` | `cordial` | `ally`. It adds weights to the SAME candidates, after the archetype's (a fortifier trains and musters before its next building and spends half its reserve; a raider forms its host at once; an expansionist trains; a scholar arms reluctantly), a held order stays held, and it is gone when the grudge is (a scholar forgives a raid in 14 turns, a raider in 34). It lives in the resident's `state.json` under `diplomacy` (under 4 KiB; absent = exactly the behaviour before). The voice then tells it: one more short sentence on some lines (retaliation, a standoff, a comeback, a shared enemy, a thaw), and a stance line at once when the posture changes. A `diplomacy` line in `decisions.jsonl` says each change (`rivals`, `wary`, `friends`).
    - **On devnet today nothing feeds the memory**: the devnet resident reads only its own records, and the memory's two feeds are the local `--goals` warnings (`obs.worldGoals.warnings`) and `obs.diplomacyEvents`, which the devnet observer does not set. So World 4's residents gain the no-repeat voice now, and the memory stays empty until a feed is approved (open question Q-P3DIP-1: read the public `/h/conquest/<day>.json`, as the page does).
    - Cost: the line is a TEMPLATE's (no model, no network, $0) unless ALL hold: the resident's `maxInferenceUsdDay` > 0, `fleetCaps.maxTotalInferenceUsdDay` > 0, and the operator's own Anthropic credentials are in the supervisor's environment (`ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN`; needs `@anthropic-ai/sdk` installed where the resident runs). Then the supervisor hands the resident `--max-inference-usd-day <min(its cap, fleet cap / residents with a budget)>` and, if set, `--narrator-model <narratorModel>` (default `claude-opus-5-5`; `claude-sonnet-5-5` and `claude-haiku-5-5` are the other models with a known price — a model without one is never called).
    - The budget is a hard stop inside the resident (`workstreams/13-citizens/resident/narrator.mjs`): the worst case of a call (every prompt byte as one input token + `max_tokens` output, list price) is written to `inference-budget.json` BEFORE the call, a call is made only while spent + worst case stays strictly under the cap, and a failed or unanswered call keeps its reservation spent. When the budget is used, the resident keeps playing and its voice falls back to templates. The supervisor's own pause on `inference-budget.json` (above) stays as the second line.
- **Usage:**
  1. Copy `scripts/devnet/world4-ai-residents.example.json` to a local config (outside the repo, e.g. `~/wylls-devnet-run/world4-ai-residents.json`) and replace `<WORLD4_HOST>`, `<WORLD4_PROGRAM_ID>`, `<WORLD4_SEASON_ADDRESS>`, and `<STATE_ROOT>`.
  2. Validate config & print initial health JSON without starting processes:
     ```sh
     node scripts/devnet/ai-supervisor.mjs --config ~/wylls-devnet-run/world4-ai-residents.json --check
     ```
  3. Run the 24/7 supervisor:
     ```sh
     node scripts/devnet/ai-supervisor.mjs --config ~/wylls-devnet-run/world4-ai-residents.json
     ```
  4. Stop cleanly: `touch <stateRoot>/HALT` or send `SIGINT` / `SIGTERM`. One resident alone: `touch <stateRoot>/<id>/HALT`.
- **Dry run before a start or after a change (p2-w4-ai-residents-live-soak, 2026-12-23) — no key, no network, no model, $0:**
  ```sh
  node scripts/devnet/ai-residents-soak-dryrun.mjs                 # the example config, 24 turns; a PASS / FAIL table, exit 0 / 1
  node scripts/devnet/ai-residents-soak-dryrun.mjs --turns 144 --json   # a game day, machine-readable (12..288 turns)
  node scripts/devnet/ai-residents-soak-dryrun.mjs --config ~/wylls-devnet-run/world4-ai-residents.json   # your own residents (placeholders are filled with dummies; the hosts in it are never called)
  ```
  - It plays the six residents of the config through the resident's real step (`local/runner.mjs` `localStep`, with the ports the devnet client gives it), the real narrator and inference budget, the supervisor's own config check and spend reading, and the page's own "Recent wars & expansions" digest and chronicle — against a mocked World 4 inside the script. `fetch` and sockets throw while it runs (counted; must be 0); its files live in a temporary directory that is removed.
  - Checks, by group: `config` (six nations, every archetype used, $0 inference), `play` (valid orders only, one a turn, the day's send caps, a failed herald read / a busy relay / a refusal / a lost answer survived), `personality` (each profile alone on the same village against the same resident with no archetype, 24 turns), `voice` (templates, $0, both languages, no forbidden word), `voice-budget` (a scripted model that fails, times out and answers forbidden words, control characters, markup and links: the day's spend stays strictly under each cap, every such answer falls back to the template), `digest` (the mocked wars, raids, new villages and opened provinces against the digest's fights / changes / nations on the rise: counts, order, no repeat, both languages), `safety`.
  - A `NOTE` line is not a failure: it says what the run saw that an operator should know (two nations with the same archetype and goal; a personality that barely differs from no archetype; an archetype that trains fewer troops over a game day than the same resident without it).
  - What it is NOT: the mocked world's wars and expansions are scripted from the residents' numbers (the dry run's residents run without `--marches`), a building completes at once, and nothing is read from World 4. It checks the residents' code and the digest's reading — not the live relay, the keeper or the chain. The live checks stay §6 and `--check` above.
  - Tests: `node --test scripts/devnet/test/ai-residents-soak-dryrun.test.mjs`. Both run in a checkout with no `node_modules` (no `npm ci` needed): nothing they load names an npm package, and the test checks that.

## 9. Marches (off by default; launch-lane3, 2026-12-25)
**日本語の要約**：`--marches` を付けた住民は、自分の国の砦が奪われかけていれば守りに行き、そうでなければ勝てる見込みのある近くの砦を取りに行きます。費用は運営が払い、住民は決して自分で払いません。運営が進軍を払っていない間は、進軍をせずにふだんの暮らしを続け、30 分ごとに確かめ直します。生きた世界で有効にするのは r0ze さんの決定です。

- **Code:** `resident/local/war.mjs` (what to do), `resident/devnet/march.mjs` (what it sees, the send, the memory). Loaded only with `--marches`: without it the resident's orders are what they were.
- **To switch on, both are needed:** the gateway's `--sponsor-marches` (SPONSORED-JOIN-RUNBOOK) and `--marches` on the resident. The supervisor (§8) has no setting for it yet: `buildResidentArgs` in `scripts/devnet/ai-supervisor-lib.mjs` must pass the two flags on.
- **To switch off:** stop the resident and start it without the flag, or turn the gateway's switch off. Armies on their way arrive and are settled by the keeper either way.
- **What it does, in this order** (the war rule the owner approved on 2026-11-19 for the local residents):
  1. a castle of its nation that another nation is taking: an army goes there, whatever its strength;
  2. a castle of another nation within 3 provinces, by a road the rules module confirms, with at least 1.5 times its guard. Armies of other nations seen standing on the castle count as guard (added here: stricter than the local rule). Never two armies to one castle;
  3. an army is formed for the war from 300 spearmen on, at most three armies. An army that is taking a castle stays until it is taken.
- **What it knows:** what a player's page of its nation would show, under the same fog of war. It never acts on a castle its page would not show.
- **Limits:**
  - 4 marches a day of its own (`--max-marches-day`, never more than 10), 3 turns between two, the day's last one kept for a defence. Each also counts in `--max-sends-day` and `--max-sol-day`;
  - the operator's own: 200 a day for all, 20 for one player (`SponsorMarchDailyCount`, `SponsorMarchWalletLimit`). An answer that one is used up stops its marches until the time it names (the operator's next day, or earlier), and nothing else it does;
  - ONE request for a march, never repeated. When the answer is lost, no further march until the herald shows whether the army left;
  - the tip is exactly the least one. A march costs the operator 55,394 lamports with World 4's values (fees 10,000, tip 15,394, march fee 10,000, bond 20,000); the resident refuses to march where one would cost more than 60,000.
- **Files:** `<dir>/devnet-marches.json` (mode 0600: the marches on their way, with their destinations, and today's count). It is not a key, but it tells where armies go before they arrive: do not publish it. Delete it only while no army is on its way.
- **Log** (`decisions.jsonl`): `war` (armies ready, castles it could take, whether one of its nation's is under attack), `march` with `on`, `open` (whether the operator pays now, when that changes), `answered`, `ended` (how it ended, how many are left), `taken` / `not-taken`. A destination is written only after the arrival.
- **Seen in a simulated World 4 only** (`permutation-gateway/test/frontier-ai-march.test.mjs`: World 4's preset, the real rules module, routes, seals and battles; a stand-in for the chain, the keeper and the gateway). No resident has marched on devnet.

## 10. World 4: the first village beside the newcomers (launch-lane3, 2026-12-27)
**日本語の要約**：World 4 で村をまだ持たない住民は、ページが新しい人に見せるのと同じ場所に最初の村を建てます（世界の端、リング128。同じ国の人が始める州）。場所はページの部品がそのまま選びます。その前に、World 4 の判定役が「未踏の印」を立てたと答えるのを待ちます。印の場所は、そこに最初の村が建った時に決まるので、最初の1つは人の村であってほしいからです。答えが読めない間も待ちます。待っている間は何も送らず、費用もかかりません。理由は記録に1回だけ書きます。始める時は、印が立ったあとで、新しい人を入れる前です。国ごとの最初の州に村が1つずつ立っていれば、次に来た人は抽選なしで、すぐに村をもらえます。申し込みの抽選に外れた住民は、もう一度申し込みます。窓口が「これ以上は払わない」と答えたら、理由を記録に1行書いて終わります。

- **Which world:** one whose first villages are given at once and whose map grows to ring 128 (`pacing` 1 and `r_max_ceiling` 128: World 4). In every other world a resident begins around the middle, as before.
- **Which resident:** one without a village. A resident that has one stays where it is and never asks for another, so residents beside the newcomers are new ones: new names, new folders, new keys.
- **Where** (`resident/devnet/homes.mjs`): the page's own planner (`permutation-server/web/frontier/home.mjs` `planHomes`) with the resident's address, so exactly the place that the page would show a newcomer with that address.
  - A village stands in that Province already, and no request of it is undecided: the village is given at once (`PlaceHome`).
  - Otherwise one request that names up to three places of the Province (`FileTicket`). It is decided at the end of a turn. Until then the resident waits and files no second one. When all three went to others, it asks again, always with a request: the rent that the operator paid for the first one still lies in the resident's record, only a request uses it, and the next request costs the operator the fee alone (`UseFileTicket` is the gateway's word for that, should the resident's own reading be late). How many requests the operator pays for is the gateway's to say. After the last one it answers `SponsorVillageUsed`: the resident stops, and its log gives the reason in one line (`stop`).
  - It never takes a place far from everybody, which the page offers with a warning when a nation's places beside the newcomers are full: it waits.
- **When:** after the marker is posted, and before the world is opened to newcomers. With one village standing in the first Province of each nation, the next newcomer there gets theirs at once, and nothing is drawn (as long as nobody's request in that Province is undecided).
- **It waits before its Join**, so a resident that waits has cost nothing and is not in the world yet:

| `why` in the log (`home`, `waits`) | what it waits for |
|---|---|
| `the unexplored marker of this world is not posted yet …` | the first village on that land. The judge posts the marker when it stands (WORLD4-JUDGES.md), at its next look, five minutes at most |
| `the judge of this world does not say now …` | an answer of World 4's judge: `GET <gateway>/f/goals/state` gives none, or one that says nothing of a marker. Look at the judge |
| `the edge of this world … is not open yet` | the opening of ring 128 |
| `the land where the newcomers of this world begin is not readable now` | the herald |
| `no place of my nation is free beside the newcomers …` | a free place there |
| `my request for a village is not decided yet` | the end of the turn, or the keeper that settles the requests |

  The reason is written once, and again only when it is another one or the resident is started again. It looks once a minute. A marker that was seen once is not asked for again, also when it is won later.
- **Limits that count on the day new residents start:** from one network the operator pays 3 Joins and 3 first villages a day (§3), and a person who starts from the same network is one of the three. Six new residents from one machine therefore take two days: the others wait for the operator's next day by themselves (`SponsorIpLimit`). All residents of a machine share its 400 acts a day: twelve have 33 each.
- **In the supervisor's settings (§8)** a new resident is one more entry with a name of its own. Write `"enabled": false` until it is to start: a resident that is not enabled is never started and makes no key. The supervisor reads its settings once, when it starts. The total of the day (`fleetCaps.maxTotalSendsDay`) is for all of them together: once it is reached, all rest until the next day.
- **A resident that waits is not ill:** in the health summary it is `running` with 0 sends, and its log says why. When all residents wait, nobody's order comes through: whoever watches for that hears of it.
- **Seen on the land of a made-up rim only** (`permutation-gateway/test/web-frontier-home.test.mjs`, `permutation-gateway/test/frontier-ai-march.test.mjs`: the page's planner and its own press beside the resident's, the resident's observer, brain and step; stand-ins for the chain, the herald and the judge). No resident has begun there on devnet.
