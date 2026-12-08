# Operator-paid Join on devnet: ops runbook (item 25 slice 1, DRAFT 2026-12-07)

**日本語の要約（5行）**
1. r0ze 決定 Q1 b（2026-12-07）：devnet の「参加（Join）」の手数料と家賃（Citizen の rent）を運営が立て替える。1日の上限つき。
2. ゲートウェイ（`permutation-gateway/src/frontier/server.mjs`）に `--sponsor-join` を付けたときだけ有効。上限は件数と SOL の両方を必ず指定（devnet）。
3. 乱用対策：ウォレットごと・ネットワーク（IP、IPv6 は /64）ごと・端末の鍵ごとに1日の回数制限。同じ取引の再送は 409 Duplicate。断るときは理由ごとのコードと日英の文。
4. 記録はリレーの状態ファイル（`sponsorJoin`）に、送る前に書く（書けなければ送らない）。IP はそのまま残さず、日ごとのハッシュだけ。
5. **devnet で動かすこと・運営の devnet SOL を使うことは、r0ze の別の OK が必要**（inbox の Q-I25-1-1）。このPRはコードとテストと文書だけ。

**最初の村の追加（item25-1-village、r0ze Q-I25-1-2 b）**：`--sponsor-first-village`（`--sponsor-join` と一緒に）で、まだ村のない住民の
最初の村（中心地の PlaceHome か辺境の FileTicket）も、ウォレットごと・端末の鍵ごとに一度きり、同じ1日の上限（件数と SOL）の中で運営が払う。
1人の始まり＝参加＋最初の村＝2件・0.0097736 SOL（devnet の今の家賃 5,080 lamports/byte）。**提案：1日 60 件・0.3 SOL**（30 人分、§2a）。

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

Every other command (economy, marches, expeditions, tiles, later villages) stays wallet-paid. The first village is sent
right after the Join and costs the wallet about 0.0072 SOL — unless the gateway also runs `--sponsor-first-village`
(§2a, r0ze Q-I25-1-2 b): then the operator pays it once, and a wallet with **no SOL can join and place its first village**.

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

## 2a. The first village, once (item25-1-village; r0ze 2026-12-07 Q-I25-1-2 = b)

With `--sponsor-first-village` (env `FRONTIER_SPONSOR_FIRST_VILLAGE=1`; refused at start without `--sponsor-join`):

- The gateway's info says `first_village: {sponsored: true, route: 'POST /f/relay'}`; the page (`fdevnetplay.mjs`
  `sponsoredVillage`, `controller.mjs` `firstVillageVia`) sends its first village — the heartland PlaceHome, the rim
  FileTicket, or the request when the heartland is full — through the relay's existing `POST /f/relay` (pool fee payer,
  the wallet signs as actor), only while it holds no village. Every later village is wallet-paid as before.
- The relay counts it as a first village when the shape is PlaceHome or FileTicket (not an NFT resident's wrapper), its
  Citizen is this season's canonical Citizen of the wallet stored in it, and that Citizen holds no village
  (`HOLDINGS_N` 0; `routes/relay.mjs` `firstVillageOf`). Anything else keeps the ordinary path, unchanged.
- **Same daily caps**: one unit of `--sponsor-join-daily-count` and its lamports in `--sponsor-join-daily-sol`. A player's
  start is two units (Join + first village).
- **Once per wallet and once per device guest key, ever** (not per day): `state.sponsorVillageDone = {wallets: {address:
  day}, guests: {key: day}}`. A wallet whose village is lost later (or whose rim ticket lost) places the next one
  wallet-paid. Per client network: `--sponsor-join-per-ip` first villages a day (their own count beside the Joins').
- Same order of checks as the Join (signature → replay 409 → guest proof → reservation → quota → simulation and drain
  guard → durable commit before the bytes leave → send → settle); the cluster's Holding rent above the model is allowed
  and counted, as the Citizen's is for the Join.
- Refusals (nothing sent; JA/EN text each): 429 `SponsorVillageDailyCount` / `SponsorVillageDailySol` /
  `SponsorVillageIpLimit` (with `retryAt`), 429 `SponsorVillageUsed` / `SponsorVillageGuestUsed` — after these five the
  page's **next press is wallet-paid** and the text says so (the one gift is used, or today has none left: r0ze
  Q-VPR562-1 b; unlike the Join, the village does not wait for the operator's midnight; page memory only, a reload asks
  the relay again) — and 403 `SponsorVillageGuestRequired`, 503 `SponsorVillageBookUnavailable` (the page keeps the relay
  route). Metrics: `used.villages`, `used.villageNetworks`, `used.villageWalletsEver`; `GET /f/sponsor/join` adds
  `firstVillage: {on, available}`. Log: `f/relay first village sponsored (wallet AbCd…WxYz; …)`.

**The new daily caps (proposal).** Worst case per player at devnet's rent today (5,080 lamports a byte, SIMD-0437-2;
`DEVNET-DEPLOY-RUNBOOK.md` rent table), two signatures each (pool payer + wallet):

| | lamports | SOL |
|---|---:|---:|
| Join: fee 10,000 + Citizen rent (384 B) 2,600,960 | 2,610,960 | 0.00261096 |
| First village: fee 10,000 + Holding rent (1,280 B) 7,152,640 | 7,162,640 | 0.00716264 |
| **One player's start** | **9,773,600** | **0.0097736** |
| 30 starts a day (the 30 players of the Join's cap) | 293,208,000 | 0.293208 |

**Proposed: `--sponsor-join-daily-count 60 --sponsor-join-daily-sol 0.3`** (30 players × 2 transactions; 0.3 SOL ≥ 0.293208
with 0.0068 to spare, under the 10 SOL typo guard). Why not keep 0.1: it holds 30 Joins (0.078) but only **10** full starts.
If devnet's rent went back to 6,960 (SIMD-0438) a start would cost 13,383,200 lamports and 0.3 SOL would stop after 22
players that day: the cap still holds, only fewer get in. Per-wallet / per-network / per-guest stay 1 / 3 / 1. Turning
it on (devnet: r0ze 15:15 standing permission) is a gateway restart with `--sponsor-first-village` and these caps (§5);
mind the pool: it stops paying below `--min-pool-sol` (default 1 SOL in total, 503 `OperatorLowFunds`), so of the 1.5 SOL
funded for Q-I25-1-1 only 0.5 SOL is spendable — 1.7 days at 0.3 SOL a day (5 days at the Join-only 0.1). Fund the pool
to about 1 + 0.3 × days SOL (e.g. 3.1 SOL for a week), or top it up daily.

## 3. The off switch on a live cluster

Without `--sponsor-join`, on a cluster other than localnet, the **public** listener answers `POST /f/join` with 403
`SponsorJoinOff`. (Before this change a devnet gateway served `POST /f/join` on its public listener, and a funded relay
pool would have paid for any Join within the per-Citizen quota. `DEVNET-DEPLOY-RUNBOOK.md` §4b lists the relay pool as
"optional" and its §7 notes say it "need not be funded"; whether the live pool holds SOL was not checked here: no devnet read.) Localnet and the operator listener behave as before.

## 4. What is stored and logged (no secrets)

- State file (`--state-file`, written atomically with fsync): `sponsorJoin = {day, count, lamports, wallets: {address: n},
  ips: {tag: n}, guests: {key: n}, villages: {count, ips: {tag: n}}}` for the current operator day only, and (first
  village) `sponsorVillageDone = {wallets: {address: day}, guests: {key: day}}` kept across days. `tag` = the first 16 hex of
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
# item25-1-village: the first village too — add --sponsor-first-village and raise the two caps (§2a):
#   --sponsor-first-village --sponsor-join-daily-count 60 --sponsor-join-daily-sol 0.3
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
- `permutation-gateway/test/frontier-village-sponsor.test.mjs` (key-free): the first village in the book (same caps, once
  ever, per network, fail closed), config and resume, `firstVillageOf`, the cap figures above, the page's flag/routing/texts.
- `permutation-gateway/test/frontier-village-sponsor-relay.test.mjs` (throwaway test keys): `POST /f/relay` first village
  end to end over a scripted chain.
