# Operator-paid Join and act fees on devnet: ops runbook (item 25 slice 1 + item25-actions)

**Status (2026-12-25):** the code is on main, the first village (§2a), act fees (§7) and marches (§8) included. **Every
switch is off by default** (`config.mjs`). In the live devnet World 4 the sponsored Join, the first village and act fees are
on, with 60 a day and 0.3 SOL a day (§2a); operator-paid marches (§8) are off. Any change to a running gateway, and funding
the relay pool, needs r0ze's OK (§5, §7.5, §8.4).

**日本語の要約（5行）**
1. r0ze 決定 Q1 b（2026-12-07）：devnet の「参加（Join）」の手数料と家賃（Citizen の rent）を運営が立て替える。1日の上限つき。
2. ゲートウェイ（`permutation-gateway/src/frontier/server.mjs`）に `--sponsor-join` を付けたときだけ有効。上限は件数と SOL の両方を必ず指定（devnet）。
3. 乱用対策：ウォレットごと・ネットワーク（IP、IPv6 は /64）ごと・端末の鍵ごとに1日の回数制限。同じ取引の再送は 409 Duplicate。断るときは理由ごとのコードと日英の文。1日の分が時間より速く減る日だけ、まだ使っていないネットワークの人を先に通す（§2b）。
4. 記録はリレーの状態ファイル（`sponsorJoin`）に、送る前に書く（書けなければ送らない）。IP はファイルにもログにも書かない。その日だけの秘密の乱数をまぜた符号で数え、日が終わると秘密ごと消す（§4）。
5. **devnet で動かすこと・運営の devnet SOL を使うことは、r0ze の別の OK が必要**（inbox の Q-I25-1-1）。コードは main にあり、既定はオフ。World 4 では参加・最初の村・行動の手数料がオン、行軍はオフです（2026-12-25 時点）。

**最初の村の追加（item25-1-village、r0ze Q-I25-1-2 b）**：`--sponsor-first-village`（`--sponsor-join` と一緒に）で、まだ村のない住民の
最初の村（中心地の PlaceHome か辺境の FileTicket）も、ウォレットごと・端末の鍵ごとに一つだけ、同じ1日の上限（件数と SOL）の中で運営が払う。
「使った」と数えるのは、村を持ったとき（今は無くても、一度でも持ったとき）。抽選に外れた人と、申し込みが失敗した人は、村を持っていないので、
もう一度申し込める（はじめの1回を入れて全部で3回まで、§2a）。
送信が届かなかったと証明できた参加・最初の村は、枠を返す（§9、r0ze 2026-12-25）。
1人の始まり＝参加＋最初の村＝2件・最大 0.0097736 SOL（家賃 5,080 lamports/byte で計算。devnet の今の 2,575 なら約 0.0050 SOL）。**確定（2026-12-19 r0ze Q-VI25-1 b）：1日 60 件・0.3 SOL**（30 人分、§2a）。

---

## 1. What it does

Before this change the devnet page joined **wallet-paid**: the player's wallet was fee payer and actor, and paid the Join's
fee and the Citizen's rent (about 0.0013 SOL; `PLAY-DEVNET.md` §4) through the gateway's `/f/devnet-play/act/submit`.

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
right after the Join and costs the wallet about 0.0036 SOL — unless the gateway also runs `--sponsor-first-village`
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
| Fair shares (§2b) | `--sponsor-fair-shares on\|off` (`FRONTIER_SPONSOR_FAIR_SHARES`) | on | the network / wallet / SOL codes above, with an earlier `retryAt` |
| … how much of a day goes before they begin (percent of its places, at the operator's midnight) | `--sponsor-shares-from N` (`FRONTIER_SPONSOR_SHARES_FROM`), 1-99 | 50 | — |
| … starts a network may have from then on | `--sponsor-shares-per-network N` (`FRONTIER_SPONSOR_SHARES_PER_NETWORK`) | 1 | — |
| Option: Joins released in N equal steps a day | `--sponsor-join-releases N` (`FRONTIER_SPONSOR_JOIN_RELEASES`), 2-24 | off | 429 `SponsorDailyCount`, `retryAt` = the next step |

Other answers: 400 `SponsorGuestProof` (a guest proof that is not the guest key's signature of **this** transaction's
message), 503 `SponsorBookUnavailable` (the state file could not be written: nothing is sent), 403 `SponsorJoinOff` (see
§3), 409 `Duplicate` (the same transaction again), 409 `BlockhashExpired` (its blockhash is too old, or not one of `GET /f/relay`;
nothing was sent: build it again, §9), 503 `RelayPending` (the last one has no outcome yet, §9). The page has a Japanese and an English text for each
(`web/frontier/fi18n.mjs`, `web/lang/en-frontier.mjs`).

The guest proof is optional in this slice: the body may carry `guest` (base58 public key) and `guestSig` (base64 ed25519
signature of the Join's message). Slice 25-2 (the demo guest key) is meant to send it; today's page does not.

The existing per-address rate limit of `POST /f/join` (burst 10, 0.2/s) and the per-signer join limit (burst 4,
0.05/s) stay in front of all of this. `POST /f/join` is a funded route: below `--min-pool-sol` it answers 503
`OperatorLowFunds`.

**Order of checks** (each refusal costs nobody anything): shape → season gate → the wallet's signature → replay (409) → a fresh
blockhash (409) → guest proof → the book's reservation (count, SOL, wallet, network, guest); if a limit refuses it, what became of this
wallet's (or device's) earlier free Join, if that is still open (§9), and the reservation once more → the relay's quota →
co-sign → simulation and drain guard → **the book's commit (written to the state file before the bytes leave)** → send →
settle (the count of lamports drops from the reserved worst case to what the simulation moved). A refusal before the commit gives the reservation back. After the commit an RPC
timeout (`RelayOutcomeUnknown`) stays counted, because the Join may have landed. Only a Join that is **proven** to have never
landed gives its place back (§9).

**Rent on devnet.** The relay's drain guard allows the MODEL rent of a Citizen (5,080 lamports a byte, `fees.mjs`). When the
cluster's own figure (`getMinimumBalanceForRentExemption`, read at most every 10 min, or 10 s after a read that failed) is higher, the sponsored Join is
allowed the difference too (otherwise every Join would be refused `RelayRejected` on a cluster above the model).

**What a transaction takes from its payer** is read around its simulation. When another one of the same payer lands in between, both
are in the figure: it is then measured again, up to 3 times within about a second, before `RelayRejected` (an act:
`SponsorActPaysRent`) is answered.

## 2a. The first village: one village per wallet (item25-1-village; r0ze 2026-12-07 Q-I25-1-2 = b)

With `--sponsor-first-village` (env `FRONTIER_SPONSOR_FIRST_VILLAGE=1`; refused at start without `--sponsor-join`):

- The gateway's info says `first_village: {sponsored: true, route: 'POST /f/relay', tries: 3}`; the page (`fdevnetplay.mjs`
  `sponsoredVillage`, `controller.mjs` `firstVillageVia`) sends its first village — the heartland PlaceHome, the rim
  FileTicket, or the request when the heartland is full — through the relay's existing `POST /f/relay` (pool fee payer,
  the wallet signs as actor), only while it holds no village. Every later village is wallet-paid as before. `tries` is the
  number of `--sponsor-village-tries` below: how many requests this relay pays for, in all, while a player holds none, so
  that a page can say it before the last of them is gone. It is there only when the relay pays for first villages; an older
  relay names no number, and pays for one request.
- The relay counts it as a first village when the shape is PlaceHome or FileTicket (not an NFT resident's wrapper), its
  Citizen is this season's canonical Citizen of the wallet stored in it, and that Citizen holds no village
  (`HOLDINGS_N` 0; `routes/relay.mjs` `firstVillageOf`). Anything else keeps the ordinary path, unchanged. A Citizen that
  could not be read, or is not there yet (a node that has not seen the Join), says neither: 503 `Unavailable` with
  `Retry-After`, nothing reserved or sent (the ordinary path pays no rent and would refuse it as `RelayRejected`). A copy of
  one that was already sent is answered as such, also then (409 `Duplicate`).
- **Same daily caps**: one unit of `--sponsor-join-daily-count` and its lamports in `--sponsor-join-daily-sol`. A player's
  start is two units (Join + first village).
- **One village per wallet and per device guest key, ever** (not per day): `state.sponsorVillageDone = {wallets: {address:
  day}, guests: {key: day}}`. A wallet whose village is lost later places the next one wallet-paid. Per client network:
  `--sponsor-join-per-ip` first villages a day (their own count beside the Joins').
- **It is used when the wallet HAS a village, or had one, not when it asked for one.** Newcomers of one nation who ask in the
  same turn are drawn for their places; who loses the draw, or whose transaction failed, holds nothing and may ask again:
  `--sponsor-village-tries` requests in all (`FRONTIER_SPONSOR_VILLAGE_TRIES`, default 3, 1 to 10), each of them one more unit
  of the same daily caps and of its network's first villages. With 1 the first request is the only one: the relay pays what it
  paid before further requests existed, but it does not answer word for word as then (`tries` in the answer, and 503 while a
  draw is to come). What a wallet that asked before holds is read from its own Citizen on the chain, never taken from the page
  (`routes/relay.mjs` `reserveVillage`):
  - the program's mark of a village it had: 429 `SponsorVillageUsed` (one that holds a village now is not asking for its first);
  - a request that waits for its draw: 503 `RelayPending`, `Retry-After: 60`;
  - nothing: the request goes, if the finalized record says the same, read from a node that is past the last block of every
    request of this wallet the relay has sent. An RPC error, a node that is behind, a record that is not there: 503
    `RelayPending`, `Retry-After: 15`, for as long as that lasts. It never makes a second paid village, and never says "used";
  - the last of its requests gone, and nothing to show for it: 429 `SponsorVillageUsed` with `tries`. But while nobody can tell what
    became of one sent that day (§9: `stays unknown`), 503 `RelayPending`, `Retry-After: 600`: if it never landed, it is there
    again. The same for another wallet of a device whose request that was. From the next day on it is "used" until there is a proof.
  - Of two presses at once one goes; the other hears `RelayPending`. For another wallet of a device whose guest key was used
    there is no such proof: 429 `SponsorVillageGuestUsed`, as before.
- **The rent is paid once.** After a lost draw the rent stays in the player's Citizen (`TICKET_ESCROW`), and the next FileTicket
  uses it: that request costs the operator the fee alone. A PlaceHome would pay a second rent beside it, so while a rent that
  this relay paid lies there it is refused before anything is reserved: 409 `UseFileTicket` (ask with a FileTicket: the
  program takes one for every heartland place that a PlaceHome may have). Who has no request left hears `SponsorVillageUsed`
  for either of the two. Whoever was pushed out within the draw (`DISPLACE`) has no rent to use: the program returned it to
  the pool payer at once. What still lies in a Citizen when the season is over goes to the account the Citizen names for it
  (`CloseCitizen`): the pool payer, as long as nobody else paid. Do not count on that for a player who also spends SOL of their
  own: there it can go to the player, one rent a wallet at most (the same without further requests).
- What a further request costs, two signatures each, at the relay's model rent (5,080 lamports a byte): **10,000 lamports**
  after a lost draw; 7,162,640 after a failed transaction (that one had cost its fee only) or after being pushed out (the first
  rent is back). The day's book counts the second kind in full, and so does the relay's own quota of a Citizen and game day
  (`src/frontier/quota.mjs`): in an S1 season (World 4) it has room for nine full rents beside the Join, in one of the older
  form with the same fees for one, and there a second full one waits for the next game day (429 `QuotaExceeded`, `retryAt`).
- How many requests a wallet or a device has had stands in `state.sponsorVillageTries = {wallets: {address: n}, guests: {key:
  n}}` from the second one on, written in one save with the request's own record before the bytes leave. An older relay keeps
  that field without reading it, and says `SponsorVillageUsed` after the first request, as it always did.
- A send that is proven to have never landed is no request: the operator paid nothing for it, and it is taken back (§9).
- Same order of checks as the Join (signature → replay 409 → guest proof → for a wallet or device that asked before: what became
  of that, as above → reservation → quota → simulation and drain guard → durable commit before the bytes leave → send → settle);
  the cluster's Holding rent above the model is allowed and counted, as the Citizen's is for the Join.
- Refusals (nothing sent; JA/EN text each): 429 `SponsorVillageDailyCount` / `SponsorVillageDailySol` /
  `SponsorVillageIpLimit` (with `retryAt`), 429 `SponsorVillageUsed` / `SponsorVillageGuestUsed` (for good, so looked at before
  those three: nobody is told to come back at a time when it would be refused for good) — after these five the
  page's **next press is wallet-paid** and the text says so (the one gift is used, or today has none left: r0ze
  Q-VPR562-1 b; unlike the Join, the village does not wait for the operator's midnight; page memory only, a reload asks
  the relay again) — and 403 `SponsorVillageGuestRequired`, 409 `UseFileTicket`, 503 `SponsorVillageBookUnavailable`
  (the page keeps the relay route). Metrics: `used.villages`, `used.villageNetworks`, `used.villageWalletsEver`,
  `used.villageWalletsAgain` (wallets that asked more than once); `GET /f/sponsor/join` adds `firstVillage: {on, available}`.
  Log: `f/relay first village sponsored (wallet AbCd…WxYz, request 2 of 3; …)`.

**The new daily caps (proposal).** Worst case per player at the rent of the relay's model (5,080 lamports a byte, `fees.mjs`), two signatures each (pool
payer + wallet). Devnet charges 2,575 since epoch 1222 (`WORLD4-DEPLOY-RUNBOOK.md`): a start really costs 4,964,000 lamports, 30 a day 0.149 SOL:

| | lamports | SOL |
|---|---:|---:|
| Join: fee 10,000 + Citizen rent (384 B) 2,600,960 | 2,610,960 | 0.00261096 |
| First village: fee 10,000 + Holding rent (1,280 B) 7,152,640 | 7,162,640 | 0.00716264 |
| **One player's start** | **9,773,600** | **0.0097736** |
| 30 starts a day (the 30 players of the Join's cap) | 293,208,000 | 0.293208 |

**Approved (2026-12-19 r0ze Q-VI25-1 b): `--sponsor-join-daily-count 60 --sponsor-join-daily-sol 0.3`** (30 players × 2 transactions; 0.3 SOL ≥ 0.293208
with 0.0068 to spare, under the 10 SOL typo guard). Why not keep 0.1: it holds 30 Joins (0.078) but only **10** full starts.
If devnet's rent went up to 6,960 (SIMD-0438) a start would cost 13,383,200 lamports and 0.3 SOL would stop after 22
players that day: the cap still holds, only fewer get in. Per-wallet / per-network / per-guest stay 1 / 3 / 1. Turning
it on (devnet: r0ze 15:15 standing permission) is a gateway restart with `--sponsor-first-village` and these caps (§5);
mind the pool: it stops paying below `--min-pool-sol` (default 1 SOL in total, 503 `OperatorLowFunds`), so of the 1.5 SOL
funded for Q-I25-1-1 only 0.5 SOL is spendable — 1.7 days at 0.3 SOL a day (5 days at the Join-only 0.1). Fund the pool
to about 1 + 0.3 × days SOL (e.g. 3.1 SOL for a week), or top it up daily.

## 2b. Fair shares (2026-12-25)

The caps say how much a day costs. The shares say who gets the rest of it when a day's places go too fast, so that one source
cannot use up what others are waiting for. No cap number changes.

- **An ordinary day** knows only the limits of §2 (and the room for a village, below): nobody waits while the day's places do not
  go faster than the day itself.
  `--sponsor-shares-from` percent of them are for anybody at the operator's midnight; what is kept of the rest shrinks evenly,
  to nothing at the next midnight.
- **When they go faster**, a network that already had `--sponsor-shares-per-network` starts today waits, and so does a provider
  that already had more than is left. Whoever has had nothing passes for as long as anything is left. Here a network is an IPv4
  address or a whole IPv6 /48, a provider an IPv4 /16 or an IPv6 /32. `retryAt` in the refusal is the time at which the same
  request would pass if nothing else changed.
- **A Join is taken only with room for its first village** (one more of the count, and its SOL), so that whoever joins can place
  it too. The room is that player's for 10 minutes, then anybody's again. A player who takes longer still places the village while
  one place is free. The same for who asks again on the day of the Join (§2a): no room is kept for that, and its network's share
  does not hold it up. It does wait for the rooms of others behind the same address: they get their first villages of the
  network's `--sponsor-join-per-ip` before it takes one more (`SponsorVillageIpLimit`; `retryAt`: when the last such room ends).
  It cannot wait for somebody who joins behind that address later. The room kept for that player is one of the day's places, not
  one of the network's first villages: when further requests have used those up, the player waits for the operator's midnight.
- **Acts and marches** follow the same rule: when the acts go too fast, a player's give way to those who had fewer, and a
  provider's to other networks. A march can fund an escrow hundreds of times an act's fee: when the SOL goes too fast, all
  marches together take no more of it than they leave.

`GET /f/sponsor/join` says `available` for someone who has had nothing today, while that is false also `retryAt` (unix seconds:
when they would be let in), and `marches: {on, available}` when marches are on. The operator's metrics show
`kept: {count, lamports}` (the rooms). `--sponsor-fair-shares off` and a restart: the caps and the limits of §2 alone, as
before 2026-12-25.

## 3. The off switch on a live cluster

Without `--sponsor-join`, on a cluster other than localnet, the **public** listener answers `POST /f/join` with 403
`SponsorJoinOff`. (Before this change a devnet gateway served `POST /f/join` on its public listener, and a funded relay
pool would have paid for any Join within the per-Citizen quota. `DEVNET-DEPLOY-RUNBOOK.md` §4b lists the relay pool as
"optional" and its §7 notes say it "need not be funded"; whether the live pool holds SOL was not checked here: no devnet read.) Localnet and the operator listener behave as before.

## 4. What is stored and logged (no keys, no client address)

- State file (`--state-file`, written atomically with fsync): `sponsorJoin = {day, secret, count, lamports, wallets: {address: n},
  ips: {tag: n}, guests: {key: n}, villages: {count, ips: {tag: n}}, groups: {tag: n}, rooms: {address: {until}}, returns: {tag: n}}`
  for the current operator day only (`groups` and `rooms`: the shares, §2b; `returns`: places given back, §9), and (first
  village) `sponsorVillageDone = {wallets: {address: day}, guests: {key: day}}` and, for who asked more than once,
  `sponsorVillageTries = {wallets: {address: n}, guests: {key: n}}`, both kept across days (`address`: the player's public
  key). A restart resumes the day's counts (`validateRelayRecords` checks the record's shape and refuses a broken one). An older
  relay ignores the newer fields.
- **Client addresses are written nowhere**, neither in the file nor in the log. What is limited by network is counted under a
  `tag`: the first 24 hex of an HMAC-SHA256 with a random secret of the day (`src/frontier/address-tags.mjs`), `sponsorJoin.secret`
  for the operator's day and `quotaSecret` for the game day (`quota["addr:<tag>"]`: sends of somebody who is not a confirmed
  citizen; their record and log line say `address`). The secret stands beside its counts, so the limits go on after a restart, and
  goes from the file with them, **while the gateway runs**: the book's within a minute after the operator's midnight, the quota's
  with the first send of the next game day and after 24 hours at most, also when nobody plays. From then on nobody can say which
  address a count was. The file of a gateway that stays stopped or was moved keeps its last day: clean it as below, or delete it. No
  record and no log line has a tag beside a player's account. The request limits per address are kept in memory only, for minutes.
  - While its day runs, whoever has the file can still try addresses against it, and a number that only one player and only one
    tag have (say, 137 acts) tells whose tag it is. Keep the file private (mode 0600), and leave the secrets
    out of a copy that is kept (a backup would hold them past their day). A gateway that starts from such a copy makes new ones:
    only the day's counts by network begin again. A kill in the middle of a write can leave a `relay-state.json.<pid>.….tmp`
    beside the file, with that day's secret in it: the next start of the gateway on that file removes it.

    ```bash
    (umask 077; node -e 's = JSON.parse(fs.readFileSync(0)); delete s.quotaSecret; delete s.sponsorJoin?.secret; console.log(JSON.stringify(s))' < relay-state.json > relay-state.backup.json)
    ```
  - The file of an older gateway (addresses in `quota` and `relayPending`, plain hashes in `sponsorJoin`) loads and its counts go on;
    the start writes it anew without them. An older gateway loads the new file, but counts that day's networks from zero and writes
    addresses again.
- `playSent = {message digest: {signature, name, at, …}}`: the last 2,000 orders of the last 24 hours of the play routes (§7, §8,
  and the wallet-paid ones); an older one goes with the next such order, or at a start. With it the same bytes are refused
  after a restart too (nothing leaves twice, the book counts it
  once), and `act/status`, `march/status` and `expedition/status` still know what was sent before it, and can still prove that
  one never landed (§7.4): how long an order's blockhash is good is also in it. No player or network address in it.
- Log lines: `f/join sponsored (wallet AbCd…WxYz; day 2026-12-25 5/60 sponsored, 2 first villages, 22158160/300000000 lamports)`,
  for a first village `f/relay first village sponsored (…)` with the same counts;
  refusals `f/join sponsor refused SponsorIpLimit (wallet AbCd…WxYz; refused so far N)`, at most one line per refusal code
  per minute; every send `f/relay <kind> <signature> (fee payer …, quota citizen:<account> or address, moved …)`. No keys, tokens,
  seeds, client addresses or their tags.
- Metrics: `GET /f/operator/sponsor-join` on the operator listener (bearer operator token): limits, today's used
  count/lamports, how many distinct wallets/networks/guests, in flight, left, and counters since start (reserved,
  committed, settled, released, refused by code). `GET /gw/f/sponsor/join` (public): `{on, day, resetsAt, available,
  requireGuest}`; `retryAt` only while nothing is available; and, each only when it is switched on, `firstVillage`, `acts` and
  `marches`, each `{on, available}`. Without `--sponsor-join`: `{on: false}`.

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

Restarting by hand: wait until the old process has ended before the new one starts. After a stop it gives its ports back at once,
but it still finishes the orders it has begun and writes the same state file (a systemd unit waits by itself).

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
- `permutation-gateway/test/frontier-test-gaps-61-sponsor-off.test.mjs`, `frontier-relay-attempts.test.mjs`,
  `frontier-payer-measure.test.mjs` (key-free): sends without an answer, places given back (§9), a first village asked for
  again (§2a), measuring again.
- `permutation-gateway/test/web-frontier-devnet-sponsored-join.test.mjs`: the page's flag, routing and texts.
- `permutation-gateway/test/frontier-village-sponsor.test.mjs` (key-free): the first village in the book (same caps, one
  village per wallet, per network, fail closed), config and resume, `firstVillageOf`, the cap figures above, what the gateway's
  info says, the page's flag/routing/texts.
- `permutation-gateway/test/frontier-village-sponsor-relay.test.mjs` (throwaway test keys): `POST /f/relay` first village
  end to end over a scripted chain.

## 7. Operator-paid ACT fees (item25-actions)

**日本語の要約（5行）**
1. r0ze 決定 Q-I25-3-3 (a)（2026-12-07 15:05）：ゲーム内の操作の手数料も、運営のリレーが Join と同じ日次上限の中で払う。
2. 取引の署名者は2人：運営の payer（手数料を払う）＋ 住民の端末の session キー（操作する人）。ウォレットは署名しない。
3. `--sponsor-acts`（`--sponsor-join` が前提）で有効。SOL の日次上限は Join と共有、操作の件数・ウォレットごと・ネットワークごとの上限は別。
4. 運営が払うのは手数料だけ（1回 10,000 lamports）。家賃（新しい記録）がかかる命令は断り、ウォレット払いのまま。
5. devnet で動かすこと・SOL を使うことは r0ze の別の OK が必要。コードは main にあり、既定はオフ。今の World 4 ではオンで、ウォレットのない人の操作に使っています（ページがブラウザーに作った鍵で署名。2026-12-25 時点）。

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
| SetSession | not on this route: `SponsorActNotAllowed` | the program takes it from the wallet only. It goes by POST /f/relay, as one act in the book (§7.1); the page renews the key of a player without a wallet that way |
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
   the fee and nothing more (403 `SponsorActPaysRent`, with `moved`; measured again first, §2); a failed simulation is 422 `LocalActRejected` with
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
| Acts per client network per day (IPv4 address, IPv6 /64; public listener) | `--sponsor-acts-per-ip` | 400 | 429 `SponsorActIpLimit` |

The day is the same operator day (§2). One act costs 10,000 lamports (two signatures, unit price 0): the 0.1 SOL cap of
Q-I25-1-1 is 10,000 acts, or about 2,000 acts beside 30 Joins. The existing per-address rate limit of the route (burst 40,
2/s) and the Citizen's on-chain action bucket stay in front. The route is a funded route: below `--min-pool-sol` it
answers 503 `OperatorLowFunds`.

**Stored**: `sponsorJoin.acts = {count, lamports, wallets: {address: n}, ips: {tag: n}}` for the current day, beside the
Join ledger (absent until the first act; a resume checks its shape). **Metrics**: `GET /f/operator/sponsor-join` gains
`acts: {on, limits, used, inFlight, left, sinceStart}` (counts only); `GET /gw/f/sponsor/join` gains
`acts: {on, available}`. Without `--sponsor-acts` both answers are item25-1's exactly.

**When the RPC is limited.** These routes, the marches (§8) and their reads share one queue that stays under public
devnet's published limits (`rpc-pace.mjs`). An order waits up to 12 s in it and is answered within about 18 s. If its turn does
not come it is refused **before its send** with 503 `…RpcUnavailable`, a `Retry-After` header and `retryIn` (seconds, up to 600):
nothing was sent or counted. Then come back with a new context and a new signature, which is always right; the same bytes may be
posted again only while their blockhash lives (a short wait). A send is never repeated by the relay. Under public devnet's limits
the named time is the order's own place in the queue. When others use the same address, or a provider states no limits, it is an
estimate and a second wait can follow. Many such refusals mean more orders than the RPC allows (about 4 a second on public
devnet): only a better `--rpc` helps. An RPC call without an answer is given up after 10 s (60 s for the large scans), so a silent
RPC does not hold up the orders behind it. With `--rpc-fallback` the existing breaker stays in charge. `POST /f/join` and
`POST /f/relay` are not in this queue.

**When an order never reached the chain**, wallet-paid or operator-paid. The page sends nothing more while it does not know what
became of its last order. So `act/status` says `expired` once that order can never land any more, about 185 slots after its
blockhash was handed out (45 seconds at 0.24 s a slot), and the player can order again; `march/status` and `expedition/status` say
it of a march by the same proof. Until that is proven they say `pending`;
the proof is one answer of the RPC that does not know the order although it would have to (`devnet-play-act.mjs` `wordOf`). If the
gateway was started again while the wallet's window was open, the order's blockhash is not one that this run handed out. Then it
reads a newer one as it sends the order (two reads), and the 185 slots count from there. The first read says at which slot a node
knew the order's own blockhash. When the node of the second is not that far, the order counts as good for as many blocks more as it
is slots behind: the proof comes no later for up to about 110 of them, and from about 600 slots on (2.5 minutes) for more. When the
first read does not say it (it failed, that node is behind, or the blockhash has run out), the order counts as good for 400 blocks
more, and the proof comes from about 1,000 slots on (4 minutes). The order stays `pending` when the newer one cannot be read within 2
seconds (it leaves all the same), and when a version before this sent it. Only a march has an older, weaker rule for these two cases: `expired` once
`isBlockhashValid` says that its own blockhash has run out and the RPC does not know the march.
An order nobody asked about in its first 300 slots is proven from about 600 slots on (2.5 minutes), and needs
an `--rpc` that serves `getBlock` and `getBlocksWithLimit` and keeps its whole history; without that it stays `pending` too.
Besides the one status read of every question, a proof costs reads that all orders share (one in 1.5 s, while an order waits for
the last block it was good for) and, for such a late one, a few of its own, at most once in 10 s, and for one order of a network
address at a time, so that everybody has a turn. The queue above lets at most 20
reads of blocks of a kind go in 10 s (4 on the public devnet RPC), so that many of them at once do not hold up the orders; and when
one is refused, the orders of the others go on.

**What the proof takes for granted.** If one of these is not so, it may call an order `expired` that landed, and nothing notices:
- A blockhash is good for 150 blocks. Should Solana make that longer, raise `BLOCKHASH_BLOCKS` (`devnet-play-act.mjs`) before the
  network changes: a number that is too high only leaves lost orders `pending`.
- What an RPC node knows of the orders is less than 32 slots behind the slot its answer names.
- It has not forgotten what landed in its last 300 blocks, also when it has just started again.
- Its history has no hole that lies within the 150 blocks in which a late order could be (as many more as the order counts as good
  for: 550 with those 400).
- It is not cut off with a minority of the network for more than 32 slots.
- A block that it calls `confirmed` is never dropped: the blockhashes are read from such blocks.
- The slots it names with a blockhash are right: with `getLatestBlockhash` that of the blockhash's own block, with a `true` of
  `isBlockhashValid` that one or a later one.
- For an order sent just after a restart, when the first of the two reads did not say that a node knew its blockhash: the node of the
  second one was less than 400 blocks behind the others.

**Before the gateway moves to another `--rpc`, check that one once, by reading only.** Ask `getSignatureStatuses` as the gateway
does, with `searchTransactionHistory`, for transactions of final blocks 32 to 300 slots old, an hour old and 22 hours old; some
dozens of times, because several nodes may answer behind one address. Every answer has to know all of them, each at its slot, and
`getBlock` and `getBlocksWithLimit` have to be served. Ask `getLatestBlockhash` as often, at `confirmed` and at `finalized`, and
`isBlockhashValid` right after it. Once those blocks are final, the one at the slot that was named has to be the blockhash's own, its
height 150 below the last block the blockhash is good for; no `true` may name an earlier slot, and no answer may be 400 blocks behind
the newest. (It can show that one of the points is not so, all but the fifth; it proves none.)

### 7.5 Turning it on (needs r0ze's OK)

Add `--sponsor-acts` (and, if the defaults are not wanted, `--sponsor-acts-daily-count N --sponsor-acts-per-wallet N
--sponsor-acts-per-ip N`) to the §5 command. Nothing else changes: the same pool, the same state file. The defaults
(2000 / 200 / 400) are r0ze's answer Q-I25-A-1 (a) (2026-12-07 18:57).

### 7.6 Tests

- `permutation-gateway/test/frontier-act-sponsor.test.mjs` (key-free: the session key's signatures are fixed vectors
  in `test/fixtures/act-sponsor-vectors.json`, written by `scripts/gen-act-sponsor-vectors.mjs` — public key and
  signatures only; the pool payer's co-signature is a stand-in; the chain is a script).
- `permutation-gateway/test/frontier-rpc-pace.test.mjs`, `frontier-silent-rpc.test.mjs`, `frontier-play-sent.test.mjs` (key-free):
  the queue and the named time, an RPC that never answers, what is known after a restart.

## 8. Operator-paid MARCHES (item25-depart; approved 2026-12-19 r0ze Q-I25-D-1 a)

r0ze Q-I25-A-4 (a) (2026-12-07 18:57): Depart and ExpeditionDepart go into the same two-signer form as §7. **They cannot
be fee-only.** The program makes a march's instruction payer fund an escrow:

| March | What leaves the payer (program source) | Where it goes later |
|---|---|---|
| Depart (0x50) | `tip + march_fee + seal_bond` → the Holding's escrow (`proc/host.rs` `depart_as`, `init::transfer(payer, holding, total)`) | tip → the reveal's slot beneficiary (or the Holding's rent payer); march fee → the resolver; seal bond → the Holding's rent payer (`proc/transit.rs`) |
| ExpeditionDepart (0x4804 kind 0) | the same escrow, plus the 336-byte transit record's rent (`proc/wide_expedition_exec.rs`, `init_with_seed(payer, external, …)`) | escrow as above; the transit rent goes to whoever the record's close names |

The tip is never 0 (`min_tip_lamports` ≥ the priority base). So with "fee only" every session-key march would be refused.
Per r0ze's approval of Q-I25-D-1 (a) (2026-12-19), this sits behind its own switch, **off by default**: the operator funds the
whole march.

### 8.1 Route

```
POST /f/devnet-play/march/sponsored
  {schema: frontier-devnet-play-march-sponsored-submit-v1, wallet, name: 'Depart', subject, fields, transaction_b64}
  {schema: frontier-devnet-play-march-sponsored-submit-v1, wallet, name: 'ExpeditionDepart', request, blockhash, transaction_b64}
```

The fee payer comes from §7's sponsored context. The status routes are the wallet-paid march's (`march/status`,
`expedition/status`); they also know what was sent before a restart (§4), and say `expired` only once the march can no longer
land (§7.4). The route is a funded route on the public listener (rate limit 10 burst, 0.5/s per address).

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
| Shared daily SOL (Joins + acts + marches; the marches' part of it: §2b) | `--sponsor-join-daily-sol` | — | 429 `SponsorActDailySol` |

The march defaults were approved with Q-I25-D-1 (a) (2026-12-19). The day's record is `sponsorJoin.acts.marches = {count, wallets}`, checked on
resume.

### 8.4 Turning it on (approved 2026-12-19 r0ze Q-I25-D-1 a)

Add `--sponsor-marches` (it needs `--sponsor-acts`) to the §7.5 command. The page calls the route for a player who
started without a wallet, after it has asked whether marches are paid for. It sends a Depart that way, never an
ExpeditionDepart. As with §7's acts, that player signs with the session key the page keeps in the browser.

### 8.5 Tests

- `permutation-gateway/test/frontier-march-sponsor.test.mjs` (key-free: fixed vectors in
  `test/fixtures/march-sponsor-vectors.json`, written by `scripts/gen-march-sponsor-vectors.mjs` — public key and
  signatures only). It pins the program lines above, the off switch, honest Depart and ExpeditionDepart, every refusal
  before the send, the over-cost refusal, the limits, the configuration and the page texts. When a march is said to be over:
  `frontier-act-sponsor.test.mjs`, together with the acts.

## 9. Sends without an answer yet (`state.relayPending`)

Every `POST /f/join` and `POST /f/relay` is written to the state file before its bytes leave. Its record is **open** until
the chain's answer is final (`landed`, `failed`) or it is proven that it can never land (`expired`: past its lifetime, and
the RPC shows it holds the history of that time and has no such transaction). Time alone closes nothing.

- If the record cannot be written (a full disk), nothing is sent or counted, an invite is as good as before, and the answer says so: 503
  `SponsorBookUnavailable`, `SponsorVillageBookUnavailable` or `SponsorActBookUnavailable`, on the operator's own listener
  too. The same transaction may be sent again.
- An open record holds back **its own payer** only (503 `RelayPending`). `GET /f/relay` hands out another payer meanwhile,
  and starts one shared status read (at most every 10 s) that closes what has become final.
- A record from before 2026-12-21 names no payer and holds back **all** of them while it is open. It closes the same way.
- If an outcome cannot be proven, the log says `the outcome of … stays unknown`, with the payer it holds back. Do not edit
  the state file: point `--rpc` at an endpoint with longer history, or ask r0ze.
- A closed record goes with the first send that comes about a day (216,000 blocks) after its transaction could last land; with no
  further send it stays. Open ones are never removed.

**A free Join or first village that provably never landed gives its place back** (r0ze 2026-12-25). Its record keeps what was
counted for it (`sponsored`: join or village, operator day, wallet, device key, lamports; not from which network it came).

- **One write** holds the count and the record (and the mark of the invite, in a gated season), before the bytes leave: whenever the
  gateway dies (`kill -9`, a power cut), no place is lost.
- **Proof**, all at finalized: the send's lifetime is over, the RPC has no such transaction although it holds the history of that
  time, and the wallet's own record on the chain shows that it has nothing (a Join: no Citizen; a village: no village now or
  ever, no ticket), read from a node that is past that lifetime. An RPC error, a timeout or a node that is behind proves nothing:
  the place stays used and is looked at again (about every 10 minutes while the relay is in use, and when the player presses).
- **Given back** in the same write that closes the record, so once: the day's count and SOL, the wallet's, network's and
  device's numbers, and a first village's mark in `sponsorVillageDone` (one of several requests: their number, §2a). After
  midnight only that is left to take back.
  After a restart the network's own number stays until midnight: the file does not say which it was.
  `gaveBack` in the record says what was decided. Log: `f/relay: the operator-paid PlaceHome … never landed (proven); its place is free again`.
- Closed as `landed` or `failed`: it stays counted (a failed one did cost its fee). A first village that left its wallet with
  nothing may be asked for again (§2a).
- Not decided yet, and a limit refuses the same wallet or device: 503 `RelayPending` with `Retry-After: 15` (`retryIn` in
  the body); nothing is sent. If it can never be proven, or the RPC failed to answer 5 times in a row over 5 minutes, the
  answer is the limit's own ("used", 429), as for any other used place; for a first village what the wallet's own record says (§2a).
- **Never twice.** The relay pays only while the Citizen holds no village, the same bytes stay refused for about a day, an answer
  that comes late changes nothing, and the program itself gives a Citizen one first village, ever (`HOME_GRANTED`).
- **Letting sends expire on purpose gains nothing**: place and payer are held until the proof, a network gets at most as many
  places a day back as it has, and on the public listener of a live cluster the operator pays only for a transaction whose
  blockhash this relay gave out (`GET /f/relay`) and that has 30 blocks left to land; else 409 `BlockhashExpired`, nothing sent.
- **Villages lost before this rule** (a record without `sponsored`) are looked at by the same proof, one at a time, and give the
  mark in `sponsorVillageDone` back, once; the counts of their day stay. Fee-paid acts (§7) give nothing back. An invite used by
  a Join that never landed stays used.

**Going back to an older version.** A gateway from before the `expired` outcome was accepted on start (it is written by
versions since Q-RPB-2, 2026-12-21) refuses a state file that holds one: `relay signed-attempt record is invalid; refusing
resume`. Do not go back past that fix once a file holds `expired`; go forward to a version that has it.
