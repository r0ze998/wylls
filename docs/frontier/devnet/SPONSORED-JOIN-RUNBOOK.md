# Operator-paid Join on devnet: ops runbook (item 25 slice 1, DRAFT 2026-12-07)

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
