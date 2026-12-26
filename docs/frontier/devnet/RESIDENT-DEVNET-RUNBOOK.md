# ⑬ External residents on devnet, operator-paid: runbook

**日本語の要約**
1. r0ze さんの決定（2026-12-07 18:55「item 13 の devnet 外部住民は、item 25 と同じ形の1日の上限の中で運営が払う」）の実装です。住民（⑬ の頭とランナー）は自分のウォレットを手元で作りますが、SOL は1枚も持たず、入金も頼みません。
2. 住民が送る取引はすべて、ゲートウェイの item 25 の「運営が払う」道を通ります。参加（#554 POST /f/join）、最初の村（#562 POST /f/relay、ウォレットごとに一度）、村の命令（#561 POST /f/devnet-play/act/sponsored、手数料だけ）です。この三つを運営が払わないゲートウェイでは、住民は始まりません。
3. 行軍・広い土地の申し込み・砦など、運営が払わない命令は署名する前に断ります。ウォレット払いに切り替えることは決してありません。
4. 上限は二重です。運営の帳簿（1日の件数と SOL、ウォレットごと、ネットワークごと）に加えて、住民自身の上限（既定で1日 48 回、0.02 SOL、送る間隔 20 秒。上限の上限は 200 回・0.1 SOL・5 秒）があります。運営の上限に当たったら、運営の次の日（JST 0 時）まで止まります。
5. 前提は #554・#561・#562 のマージと、生きたゲートウェイのフラグ、中継 payer への入金（Q-I25-1-1）です。2026-12-09 の時点：#554・#561 とこの住民のコード（#570）は main にあります。#562（最初の村）はまだ下書きで main に無く、スイッチはどれも既定でオフ、今の devnet では有効にしていません（2026-12-08 23:32 オーナー）。そのため main のゲートウェイに対しては、住民は `DevnetNotOperatorPaid` で始まりません。

## 1. What it is
- Program: `workstreams/13-citizens/resident/devnet/client.mjs`, with its write path in `transport.mjs`.
- It uses the local resident's brain and runner: `resident/local/brain.mjs` and `runner.mjs` `localStep`. That means one decision a turn, a restart-safe journal, and no transaction ever sent twice.
- It reads the public herald (`/h/season`, `/h/status`, `/h/me/<own>`, `/h/province/*`) and writes to the gateway (`/gw` behind the herald).
- It uses no model, no paid API, and no MCP.

| order | route | who signs | who pays |
|---|---|---|---|
| Join | `GET /f/relay`, then `POST /f/join` (item25-1, #554) | the resident's wallet, as the Join authority | the operator's pool payer: fee and Citizen rent |
| first village (PlaceHome / FileTicket) | `POST /f/relay` (item25-1-village, #562) | the wallet, as actor | the pool payer: fee and Holding rent, once per wallet |
| Harvest, Build, Train, Muster, WideHarvest/Build/Train/Muster, TerritoryClaim | `POST /f/devnet-play/act/context` (sponsored context), then `POST /f/devnet-play/act/sponsored` (item25-actions, #561) | the resident's SESSION key (named in its Join) | the pool payer: the fee only (an act that would make it pay rent is refused, `SponsorActPaysRent`) |
| every send | `GET /f/tx/{signature}` | – | – (a read) |

- The Join's session key is a second key of the resident's own, not its wallet. #561 refuses an act signed by the wallet itself.
- A Join session lasts at most 30 days (`proc/citizen.rs`, `MAX_SESSION_SECS`). The resident asks for 30 days minus 600 s.
- **Not operator-paid, so never sent:** Depart, ExpeditionDepart (#564, Q-I25-D-1 open), WideClaim, FileOutpost, SetSession, and a second village. The resident refuses these with `ResidentNotOperatorPaid` before it builds or signs anything.

## 2. Before the first resident (operator)
1. Merge #562 (the operator-paid first village, `--sponsor-first-village`). #554, #561 and the resident itself (#570) are on main since 2026-12-09 (merge train 1); **#562 is still a draft**, and main's gateway has no `--sponsor-first-village` and no `first_village` in its info, so against a gateway built from main the resident stops at start with `DevnetNotOperatorPaid` (`transport.mjs` `discoverDevnet`). (#562 edits `join-sponsor.mjs`, `relay.mjs` and `config.mjs`, which #561 changed: it must be caught up.)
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
  - Total: 9,773,600 lamports (`transport.mjs` `WORST_LAMPORTS`; meant to equal `DEVNET_WORST` in #562's `join-sponsor.mjs`, which is not on main yet).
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
| `--expect-program` / `--expect-season` | none | – | refuse a gateway that serves another program or Season |
| `--gateway` / `--herald` | required | – | https, or http on localhost / 127.0.0.1 only; herald reads are pinned to that one base |

## 5. Abuse and rate limits (both sides)
- **Operator side** (item 25, unchanged here):
  - daily count and SOL caps;
  - per wallet: one Join a day, one first village ever, 200 acts a day;
  - per network: 3 Joins, 3 first villages and 400 acts a day;
  - signature, replay and session checks before anything is reserved;
  - a simulation drain guard;
  - fail-closed durable commit before any send.
- **Resident side** (`transport.mjs`):
  - its own budget (above), counted before the bytes leave, and given back when the gateway refused before sending;
  - the gap between sends;
  - a daily-cap answer (`Sponsor*DailyCount|DailySol|WalletLimit|IpLimit`, with `retryAt`) pauses it until the operator's next day;
  - `OperatorLowFunds`, `RateLimited` or an unavailable book pauses it for 30 minutes;
  - `RelayPending` (503: the gateway pauses every sponsored relay write until an earlier one is finalized, often another wallet's Join a few seconds old) that names another transaction's signature means nothing of this resident's was sent. It is not a refusal: no failure hold. The resident waits 30 s and asks again in the same turn. If the named signature is the fee payer's signature of the resident's own message, the gateway may have sent it, so the outcome is `unknown` and it is followed, never re-sent. A `RelayPending` that names no signature is still treated as a refusal;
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
- After 30 days the session expires. SetSession is wallet-only and wallet-paid, so the resident stops (`SponsorActSessionExpired`). Making a new resident means a new wallet, and so a new Join, counted against the caps.
- The resident plays the heartland only (`wide: false`): no wide-land eyes, territory eyes, goals or plans on devnet yet.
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
  - What it is NOT: the mocked world's wars and expansions are scripted from the residents' numbers (a devnet resident sends no march), a building completes at once, and nothing is read from World 4. It checks the residents' code and the digest's reading — not the live relay, the keeper or the chain. The live checks stay §6 and `--check` above.
  - Tests: `node --test scripts/devnet/test/ai-residents-soak-dryrun.test.mjs`. Both run in a checkout with no `node_modules` (no `npm ci` needed): nothing they load names an npm package, and the test checks that.
