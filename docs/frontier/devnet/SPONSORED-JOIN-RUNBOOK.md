# Operator-paid Join and act fees on devnet: ops runbook (item 25 slice 1 + item25-actions, DRAFT 2026-12-07)

**日本語の要約（5行）**
1. r0ze 決定 Q1 b（2026-12-07）：devnet の「参加（Join）」の手数料と家賃（Citizen の rent）を運営が立て替える。1日の上限つき。
2. ゲートウェイ（`permutation-gateway/src/frontier/server.mjs`）に `--sponsor-join` を付けたときだけ有効。上限は件数と SOL の両方を必ず指定（devnet）。
3. 乱用対策：ウォレットごと・ネットワーク（IP、IPv6 は /64）ごと・端末の鍵ごとに1日の回数制限。同じ取引の再送は 409 Duplicate。断るときは理由ごとのコードと日英の文。
4. 記録はリレーの状態ファイル（`sponsorJoin`）に、送る前に書く（書けなければ送らない）。IP はそのまま残さず、日ごとのハッシュだけ。
5. **devnet で動かすこと・運営の devnet SOL を使うことは、r0ze の別の OK が必要**（inbox の Q-I25-1-1）。このPRはコードとテストと文書だけ。

---

## 1. What it does

Before this change the devnet page joined **wallet-paid**: the player's wallet was fee payer and actor, and paid the Join's
fee and the Citizen's rent (about 0.0026 SOL; `PLAY-DEVNET.md` §2) through the gateway's `/f/devnet-play/act/submit`.

With `--sponsor-join` the gateway's info (`POST /f/devnet-play/act/context`, schema `…-info-v1`) answers
`join: {sponsored: true, route: 'POST /f/join'}`. The page (`fdevnetplay.mjs` `sponsoredJoin`) then sends the Join
through the **existing relay path**, the same one the non-devnet page uses (`fplay.mjs` `submit`):

1. `GET /gw/f/relay` → a pool fee payer (one of the 150 relay payers, `payers.mjs`) and a blockhash;
2. the page builds the Join with that fee payer, the wallet as authority **and** session key (no in-game key, as before on
   devnet), and the wallet signs it;
3. `POST /gw/f/join` → the relay's own checks (shape allowlist, the wallet's signature, replay barrier, per-signer and
   per-address rate limits, the per-Citizen quota, simulation with the drain guard: the payer may lose at most fee +
   Citizen rent), **and the operator's limits below**; the pool payer co-signs and the relay sends it once.

Every other command (first village, economy, marches, expeditions, tiles) stays wallet-paid. The first village is sent
right after the Join and costs the wallet about 0.0072 SOL. So a wallet with **no SOL can join but cannot place its first
village yet** (Q-I25-1-2).

## 2. The operator's limits (`permutation-gateway/src/frontier/join-sponsor.mjs`)

| Limit | Flag (env) | Default | Refusal |
|---|---|---|---|
| Joins per operator day | `--sponsor-join-daily-count N` (`FRONTIER_SPONSOR_JOIN_DAILY_COUNT`) | required on devnet; localnet 20 | 429 `SponsorDailyCount` `{retryAt}` |
| SOL per operator day (fee + rent really moved; reserved at the worst case while checked) | `--sponsor-join-daily-sol X` (`FRONTIER_SPONSOR_JOIN_DAILY_SOL`), 0 < X ≤ 10 | required on devnet; localnet 0.1 | 429 `SponsorDailySol` `{retryAt}` |
| Joins per wallet (Join authority) per day | `--sponsor-join-per-wallet` | 1 | 429 `SponsorWalletLimit` |
| Joins per client network per day (IPv4 address, IPv6 /64; public listener only) | `--sponsor-join-per-ip` | 3 | 429 `SponsorIpLimit` |
| Joins per device guest key per day | `--sponsor-join-per-guest` | 1 | 429 `SponsorGuestLimit` |
| Guest-key proof required | `--sponsor-join-require-guest` | off | 403 `SponsorGuestRequired` |
| Operator day offset from UTC (minutes) | `--sponsor-join-day-offset-min` | 540 (resets at 00:00 JST) | — |

Other answers: 400 `SponsorGuestProof` (a guest proof that is not the guest key's signature of **this** transaction's
message), 503 `SponsorBookUnavailable` (the state file could not be written: nothing is sent), 403 `SponsorJoinOff` (see
§3), 409 `Duplicate` (the same transaction again). The page has a Japanese and an English text for each
(`web/frontier/fi18n.mjs`, `web/lang/en-frontier.mjs`).

The guest proof is optional in this slice: the body may carry `guest` (base58 public key) and `guestSig` (base64 ed25519
signature of the Join's message). Slice 25-2 (the demo guest key) is meant to send it; today's page does not.

The existing per-address rate limit of `POST /f/join` (burst 10, 0.2/s) and the per-signer join limit (burst 4,
0.05/s) stay in front of all of this. `POST /f/join` is a funded route: below `--min-pool-sol` it answers 503
`OperatorLowFunds`.

**Order of checks** (each refusal costs nobody anything): shape → season gate → the wallet's signature → replay (409) →
guest proof → the book's reservation (count, SOL, wallet, network, guest) → the relay's quota → co-sign → simulation and
drain guard → **the book's commit (written to the state file before the bytes leave)** → send → settle (the count of
lamports drops from the reserved worst case to what the simulation moved). A refusal before the commit gives the
reservation back. After the commit nothing is given back: an RPC timeout (`RelayOutcomeUnknown`) stays counted, because
the Join may have landed.

**Rent on devnet.** The relay's drain guard allows the MODEL rent of a Citizen (5,080 lamports a byte, `fees.mjs`). When the
cluster's own figure (`getMinimumBalanceForRentExemption`, read at most every 10 min) is higher, the sponsored Join is
allowed the difference too (otherwise every Join would be refused `RelayRejected` on a cluster above the model).

## 3. The off switch on a live cluster

Without `--sponsor-join`, on a cluster other than localnet, the **public** listener answers `POST /f/join` with 403
`SponsorJoinOff`. (Before this change a devnet gateway served `POST /f/join` on its public listener, and a funded relay
pool would have paid for any Join within the per-Citizen quota. `DEVNET-DEPLOY-RUNBOOK.md` §4b lists the relay pool as
"optional" and its §7 notes say it "need not be funded"; whether the live pool holds SOL was not checked here: no devnet read.) Localnet and the operator listener behave as before.

## 4. What is stored and logged (no secrets)

- State file (`--state-file`, written atomically with fsync): `sponsorJoin = {day, count, lamports, wallets: {address: n},
  ips: {tag: n}, guests: {key: n}}` for the current operator day only. `tag` = the first 16 hex of
  sha256("wylls-sponsor-join-ip-v1", day, address bucket): never the address. A restart resumes the day's counts
  (`validateRelayRecords` checks the record's shape and refuses a broken one).
- Log lines: `f/join sponsored (wallet AbCd…WxYz; day 2026-12-07 4/30 Joins, 10400000/100000000 lamports)`;
  refusals `f/join sponsor refused SponsorIpLimit (wallet …, ip#0123456789abcdef; refused so far N)`, at most one line
  per refusal code per minute. No keys, tokens, seeds or client addresses.
- Metrics: `GET /f/operator/sponsor-join` on the operator listener (bearer operator token): limits, today's used
  count/lamports, how many distinct wallets/networks/guests, in flight, left, and counters since start (reserved,
  committed, settled, released, refused by code). `GET /gw/f/sponsor/join` (public): `{on, day, resetsAt, available,
  requireGuest}` only.

## 5. Turning it on (needs r0ze's OK: Q-I25-1-1)

The gateway in `DEVNET-DEPLOY-RUNBOOK.md` §8 step 7, with these flags added (cap values: see the question file):

```sh
# [r0ze OK first] restart the devnet gateway with --sponsor-join (same state file: quotas and replay records carry over)
FRONTIER_OPERATOR_TOKEN=<secret> node permutation-gateway/src/frontier/server.mjs \
  ...the same flags as §8 step 7... \
  --sponsor-join --sponsor-join-daily-count 30 --sponsor-join-daily-sol 0.1 \
  --sponsor-join-per-wallet 1 --sponsor-join-per-ip 3 --sponsor-join-per-guest 1
```

Before it can pay anything, the relay pool (`relay/relay-master.seed`, 150 payers) needs devnet SOL above `--min-pool-sol`
(default 1 SOL in total). Funding it is an operator transfer: also part of the OK.

Checks after the restart (read-only): `GET /f/operator/sponsor-join` shows `on: true` and the caps; the page's nation card
says 「devnet では、参加の手数料と家賃は運営が立て替えます（1日の上限があります）。…」; one test Join from a fresh wallet
lands and the metrics show `used.count 1`.

**Turning it off**: restart without `--sponsor-join` (the day's record stays in the state file and is ignored). The page
falls back to the wallet-paid Join at its next load.

## 6. Tests (key-free CI runs the first and the third; the second uses throwaway test keys)

- `permutation-gateway/test/frontier-join-sponsor.test.mjs`: the book (caps, per-key limits, day rollover, fail-closed
  write, metrics without addresses, config, resume).
- `permutation-gateway/test/frontier-join-sponsor-relay.test.mjs`: POST /f/join end to end over a scripted chain.
- `permutation-gateway/test/web-frontier-devnet-sponsored-join.test.mjs`: the page's flag, routing and texts.

## 7. Operator-paid ACT fees (item25-actions, DRAFT 2026-12-07)

**日本語の要約（5行）**
1. r0ze 決定 Q-I25-3-3 (a)（2026-12-07 15:05）：ゲーム内の操作の手数料も、運営のリレーが Join と同じ日次上限の中で払う。
2. 取引の署名者は2人：運営の payer（手数料を払う）＋ 住民の端末の session キー（操作する人）。ウォレットは署名しない。
3. `--sponsor-acts`（`--sponsor-join` が前提）で有効。SOL の日次上限は Join と共有、操作の件数・ウォレットごと・ネットワークごとの上限は別。
4. 運営が払うのは手数料だけ（1回 10,000 lamports）。家賃（新しい記録）がかかる命令は断り、ウォレット払いのまま。
5. devnet で動かすこと・SOL を使うことは r0ze の別の OK が必要。このPRはコードとテストと文書だけ。ページはまだこの道を使わない（端末キーは Privy 後半）。

### 7.1 What it does

The devnet page's acts are wallet-paid (§1): the wallet is fee payer AND actor, the transaction's ONE signer. With
`--sponsor-acts` the gateway also serves the **two-signer form** of the same acts:

- `POST /f/devnet-play/act/context` `{schema: 'frontier-devnet-play-act-sponsored-context-v1', wallet}` →
  `{wallet, blockhash, fee_payer, fee: '10000'}` (a pool payer from the relay pool, one `getLatestBlockhash`);
- `POST /f/devnet-play/act/sponsored` `{schema: 'frontier-devnet-play-act-sponsored-submit-v1', wallet, name, subject,
  fields, transaction_b64}`: signers `[pool payer, session key]`; the payer's signature slot is left empty and the
  gateway fills it. The message is the wallet-paid act's (the game's own builder for `wallet`) with the Frontier
  instruction's account 0 (actor) = the session key (signer, read-only) and account 1 (payer) = the pool payer, which
  also pays the fee (`web/frontier/fsponsored-act.mjs` `sponsoredActMessage`, shared by the gateway and a page). The wallet
  is not in the transaction at all.

The info answer (`…-info-v1`) carries `actions: {sponsored, route, commands, fee}` (`sponsored: false, commands: []`
without the flag).

On a live cluster's **public** listener, `POST /f/relay` now obeys the same book: without `--sponsor-acts` it answers
403 `SponsorActOff` (before, a funded relay pool — and Q-I25-1-1 funds it with 1.5 devnet SOL for the sponsored Join —
would have paid any player or settle shape within the per-Citizen quota, outside the operator's caps); with it every
`POST /f/relay` is one act in the book, **fee only** (the drain guard's allowance is 0: no rent). Localnet and the
operator listener: as before.

### 7.2 Which commands (from the program's rules)

The program's player prologue (`frontier-abi/src/prologue.rs` `player_prologue`) takes `[actor s] [payer s,w] [season]
[citizen w]`; the actor may be the Citizen's wallet or its **unexpired session key** unless the instruction passes
`session_ok = false`, which only SetSession does (`proc/citizen.rs` `set_session_as`); the ② rights IssueGrant is
wallet-only too (`proc/rights.rs`). The payer is any signer. Of the devnet page's acts:

| Command | Fee paid by the operator? | Why |
|---|---|---|
| Harvest, Build, Train, Muster | yes | session key may act; the payer moves only the fee |
| WideHarvest, WideBuild, WideTrain, WideMuster | yes, unless the simulation shows rent | the FIRST WideMuster of a province creates its roster from the payer → `SponsorActPaysRent` |
| TerritoryClaim | yes, unless the simulation shows rent | a first claim creates the territory records from the payer → `SponsorActPaysRent` |
| PlaceHome, FileTicket, FileOutpost, WideClaim | no: `SponsorActPaysRent` | the payer funds a Holding's rent or the ticket escrow (first village sponsoring is a separate PR, Q-I25-1-2) |
| Join | no: `SponsorActNotAllowed` | its own route, POST /f/join (§1) |
| SetSession | no: `SponsorActNotAllowed` | the program takes it from the wallet only |
| Depart, ExpeditionDepart | not on this route | their own wallet-paid routes; not changed in this slice |

### 7.3 Checks, in order (each refusal before the send costs nobody anything)

1. `--sponsor-acts` on (403 `SponsorActOff`); the command on the list (403 `SponsorActNotAllowed` / `SponsorActPaysRent`).
2. Exactly two signers; the fee payer is one of the relay's pool payers (400 `SponsorActPayer`); the actor is not the
   wallet (403 `SponsorActNotSession`).
3. The wallet-paid message rebuilt for `wallet`, turned into its two-signer form, equals the signed message byte for byte
   (409 `LocalActMessageMismatch`); the session key's signature verifies (403 `LocalActSigner`).
4. One read of the real accounts (as the wallet-paid act); the Citizen's own bytes name THIS session key (403
   `SponsorActNotSession`: another device took the session, Q-I25-3-2 (a)) and it is unexpired by the gateway's clock (403
   `SponsorActSessionExpired`; the chain checks again).
5. The replay barrier (409 `LocalActMessageUsed`); the book holds one act (429 `SponsorActDailyCount`,
   `SponsorActDailySol`, `SponsorActWalletLimit`, `SponsorActIpLimit`, each with `retryAt`).
6. The pool payer signs; ONE simulation with signatures verified, the payer's balance read before and after: it may lose
   the fee and nothing more (403 `SponsorActPaysRent`, with `moved`); a failed simulation is 422 `LocalActRejected` with
   the program's last log lines. Both give the hold and the replay claim back.
7. The book's commit (written before the bytes leave; 503 `SponsorActBookUnavailable` and nothing sent when it cannot be
   written); ONE `sendTransaction`; the book settles to what moved.

The page has a Japanese and an English text for each `SponsorAct*` code (`web/frontier/fi18n.mjs`,
`web/lang/en-frontier.mjs`).

### 7.4 The limits

| Limit | Flag (env) | Default | Refusal |
|---|---|---|---|
| Turn it on (needs `--sponsor-join`) | `--sponsor-acts` (`FRONTIER_SPONSOR_ACTS=1`) | off | 403 `SponsorActOff` |
| SOL per operator day, **shared with the Joins** | `--sponsor-join-daily-sol` (§2) | — | 429 `SponsorActDailySol` (an act) / `SponsorDailySol` (a Join) |
| Acts per operator day | `--sponsor-acts-daily-count` (`FRONTIER_SPONSOR_ACTS_DAILY_COUNT`) | 2000 | 429 `SponsorActDailyCount` |
| Acts per wallet (its Citizen) per day | `--sponsor-acts-per-wallet` | 200 | 429 `SponsorActWalletLimit` |
| Acts per client network per day (public listener) | `--sponsor-acts-per-ip` | 400 | 429 `SponsorActIpLimit` |

The day is the same operator day (§2). One act costs 10,000 lamports (two signatures, unit price 0): the 0.1 SOL cap of
Q-I25-1-1 is 10,000 acts, or about 2,000 acts beside 30 Joins. The existing per-address rate limit of the route (burst 40,
2/s) and the Citizen's on-chain action bucket stay in front. The route is a funded route: below `--min-pool-sol` it
answers 503 `OperatorLowFunds`.

**Stored**: `sponsorJoin.acts = {count, lamports, wallets: {address: n}, ips: {tag: n}}` for the current day, beside the
Join ledger (absent until the first act; a resume checks its shape). **Metrics**: `GET /f/operator/sponsor-join` gains
`acts: {on, limits, used, inFlight, left, sinceStart}` (counts only); `GET /gw/f/sponsor/join` gains
`acts: {on, available}`. Without `--sponsor-acts` both answers are item25-1's exactly.

### 7.5 Turning it on (needs r0ze's OK)

Add `--sponsor-acts` (and, if the defaults are not wanted, `--sponsor-acts-daily-count N --sponsor-acts-per-wallet N
--sponsor-acts-per-ip N`) to the §5 command. Nothing else changes: the same pool, the same state file. The defaults
(2000 / 200 / 400) are r0ze's answer Q-I25-A-1 (a) (2026-12-07 18:57).

### 7.6 Tests

- `permutation-gateway/test/frontier-act-sponsor.test.mjs` (14, key-free: the session key's signatures are fixed vectors
  in `test/fixtures/act-sponsor-vectors.json`, written by `scripts/gen-act-sponsor-vectors.mjs` — public key and
  signatures only; the pool payer's co-signature is a stand-in; the chain is a script).

## 8. Operator-paid MARCHES (item25-depart, DRAFT 2026-12-07; blocked on r0ze Q-I25-D-1)

r0ze Q-I25-A-4 (a) (2026-12-07 18:57): Depart and ExpeditionDepart go into the same two-signer form as §7. **They cannot
be fee-only.** The program makes a march's instruction payer fund an escrow:

| March | What leaves the payer (program source) | Where it goes later |
|---|---|---|
| Depart (0x50) | `tip + march_fee + seal_bond` → the Holding's escrow (`proc/host.rs` `depart_as`, `init::transfer(payer, holding, total)`) | tip → the reveal's slot beneficiary (or the Holding's rent payer); march fee → the resolver; seal bond → the Holding's rent payer (`proc/transit.rs`) |
| ExpeditionDepart (0x4804 kind 0) | the same escrow, plus the 336-byte transit record's rent (`proc/wide_expedition_exec.rs`, `init_with_seed(payer, external, …)`) | escrow as above; the transit rent goes to whoever the record's close names |

The tip is never 0 (`min_tip_lamports` ≥ the priority base). So with "fee only" every session-key march would be refused.
The PR implements the recommended answer (a) of Q-I25-D-1 behind its own switch, **off by default**: the operator funds the
whole march.

### 8.1 Route

```
POST /f/devnet-play/march/sponsored
  {schema: frontier-devnet-play-march-sponsored-submit-v1, wallet, name: 'Depart', subject, fields, transaction_b64}
  {schema: frontier-devnet-play-march-sponsored-submit-v1, wallet, name: 'ExpeditionDepart', request, blockhash, transaction_b64}
```

The fee payer comes from §7's sponsored context. The status routes are the wallet-paid march's (`march/status`,
`expedition/status`). The route is a funded route on the public listener (rate limit 10 burst, 0.5/s per address).

### 8.2 Checks, in order

1. `--sponsor-marches` is on (else 403 `SponsorMarchOff`); the command is Depart or ExpeditionDepart.
2. Two signers: a pool payer (`SponsorActPayer`) and a key that is not the wallet (`SponsorActNotSession`).
3. The wallet-paid march is rebuilt for `wallet` (`localMarchMessage`, or `departUnsignedMessage` from the canonical
   request with payer = wallet), turned into the two-signer form (`sponsoredActMessage`), and compared byte for byte
   (`LocalMarchMessageMismatch`). The session key's signature must verify (`LocalMarchSigner`).
4. ONE read: the Citizen, the village, the province and the **Season**. The village and province checks are the wallet-paid
   march's. The Citizen must name this session key, unexpired (`SponsorActNotSession` / `SponsorActSessionExpired`).
5. The tip must be the Season's minimum, the Standard preset (`SponsorMarchTip`). A boundary departure also reads the
   cluster's rent for 336 bytes.
6. Replay barrier. The book holds the worst case = 2-signature fee + tip + march fee + seal bond (+ transit rent), inside
   the act limits, the march limits and the shared daily SOL cap.
7. Co-sign, then ONE simulation. The payer may lose at most the worst case (`SponsorMarchOverCost`). Then the durable
   commit, ONE send, and the book settles at what the simulation moved.

### 8.3 Limits

| Limit | Flag | Default | Refusal |
|---|---|---|---|
| Operator-paid marches per day | `--sponsor-marches-daily-count` | 200 | 429 `SponsorMarchDailyCount` |
| Marches per wallet per day | `--sponsor-marches-per-wallet` | 20 | 429 `SponsorMarchWalletLimit` |
| (a march is also an act) | `--sponsor-acts-*` | 2000 / 200 / 400 | 429 `SponsorAct*` |
| Shared daily SOL (Joins + acts + marches) | `--sponsor-join-daily-sol` | — | 429 `SponsorActDailySol` |

The march defaults are part of Q-I25-D-1. The day's record is `sponsorJoin.acts.marches = {count, wallets}`, checked on
resume.

### 8.4 Turning it on (after r0ze answers Q-I25-D-1)

Add `--sponsor-marches` (it needs `--sponsor-acts`) to the §7.5 command. The page does not call the route yet. Like §7's
acts, it needs the Privy device session key first (Q-I25-3-1).

### 8.5 Tests

- `permutation-gateway/test/frontier-march-sponsor.test.mjs` (9, key-free: fixed vectors in
  `test/fixtures/march-sponsor-vectors.json`, written by `scripts/gen-march-sponsor-vectors.mjs` — public key and
  signatures only). It pins the program lines above, the off switch, honest Depart and ExpeditionDepart, every refusal
  before the send, the over-cost refusal, the limits, the configuration and the page texts.
