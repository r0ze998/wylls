# Play on devnet (for players, a test)

The playable version of Wylls (villages, marches, keep capture, the wide land) went out on Solana **devnet** on
2026-11-23. **Its world was created on 2026-11-26 and you can join it now** (the title page says “World no. 3”).
Devnet is a test network: the SOL used here has no value and no real money is involved.
The page says so too (v1-devnet-notice): a short test-network notice on the nation choice and at the foot of **More** — the world runs on a test network, nothing in it has money value and there are no prizes, and it may stop or start over without notice.
Japanese: [PLAY-DEVNET.ja.md](PLAY-DEVNET.ja.md). To play on your own Mac only, see [PLAY-LOCAL.md](PLAY-LOCAL.md).
The walletless demo in your browser (no wallet, no devnet, one player against the other nations) is a different page: [PLAY-DEMO.md](PLAY-DEMO.md). Nothing in it is on the devnet page; that includes the demo's new looks of the land (regional ground, big props, edges, water, land effects, regional village fields, the sea and the river, weather, buildings drawn over 2–3 hexes: started only by the demo's own entry script, `permutation-gateway/demo/src/page-app.mjs`), and the demo's water rules (food from lakes; `permutation-gateway/demo/src/boot.mjs` alone turns them on). The devnet page's map and rules are unchanged by them.

| | |
|---|---|
| Network | Solana devnet (not mainnet) |
| Program id | `GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr` |
| Can be joined from | **now.** The world was created on 2026-11-26 (12:14 JST), after the rules update of the same day |
| World length | **it does not end** (a continuous world); you can join at any time. One turn is 10 minutes; there is no fast clock |
| Devnet SOL to hold | **about 0.05 SOL**, or **0.1 SOL** if you go to the wide land |

## 1. The page's address

The address is **https://world.wylls.xyz/frontier/frontier/**. It is a fixed name (until 2026-12 the page was
behind a temporary `….trycloudflare.com` entrance whose name changed whenever the operator reconnected it). If the
page does not open, the world may be down for maintenance: look for the operator's announcement.

The address ends with `/frontier/frontier/`. You are in the right place when you see the title and the six nations.

**Coming from the walletless demo** (item 25-2): the demo's
"Join the real world" opens this page with your language and the nation you played (nothing else; [PLAY-DEMO.md](PLAY-DEMO.md)
§11). The nation screen then shows that nation chosen and no wallet. "Join with your own key instead" shows the wallets
found in your browser, and from there everything below applies.

**Starting without a wallet** (p2-w4-guest-join-jp-audit, 2026-12-24; in the page once it is updated, and only on a
world whose operator pays the Join **and** the first village — World 4's gateway does): a visitor with no wallet in the
browser, or one who came from the demo, gets a working "Join <nation>" at once. The browser makes your key itself and
keeps it ("This browser makes your key and keeps it. Open this page in the same browser to carry on."): the same
browser is the same village; clearing the site's data loses it (there is no backup: a devnet test world). That key
holds no SOL: the operator pays your Join, your first village and the fee of harvesting, building, training and
mustering, each inside its daily limits; an order that needs SOL (a march, a second village, a wide claim) is refused in
words and nothing is sent. While today's free starts are used up the button waits and the page says "Today's joins
without setup are all taken. Please come back tomorrow." Everything below is the wallet's own way.

## 2. Set your wallet to devnet

Install a Solana wallet in your browser (Phantom, Solflare, Backpack, …) and switch its network to devnet. The game
page does not show these steps; they are the wallets' own settings:

- Phantom: Settings → Developer Settings → turn on “Testnet Mode” (Solana Devnet)
- Solflare: Settings → Network → switch to “Devnet”
- Backpack: Settings → Solana → RPC Connection → switch to “Devnet”

Left on mainnet, the wallet shows mainnet balances and mainnet confirmations: switch first.
We suggest making a new wallet (account) just for this test.

## 3. Get devnet SOL

Devnet SOL is free from a faucet, for example <https://faucet.solana.com>: choose devnet and enter your wallet's
address. Faucets limit how often they pay and may refuse; wait a while and try again.

- **0.05 SOL** is enough to found a village and march.
- Hold **0.1 SOL** if you will found a village on the wide land and muster a host there.

## 4. What each act costs

On devnet your wallet signs each command once and pays its fees and rent (a deposit for keeping a record) itself.
(item 25 slice 1. The code is on main since 2026-12-09 but is **off by default and not switched on in the live devnet world** (owner, 2026-12-08: not enabled), so today you pay everything yourself, as the table says. If the operator ever runs its gateway with `--sponsor-join`, the operator pays the
**Join's** fee and rent instead, within a daily limit, and the nation card says “On devnet the operator pays the fee and
rent of your Join (within a daily limit). …”. Everything after the Join is still paid by your wallet. Operator side:
[devnet/SPONSORED-JOIN-RUNBOOK.md](devnet/SPONSORED-JOIN-RUNBOOK.md).)
(item 25, first-village slice, not switched on yet: with `--sponsor-first-village` as well, the operator also pays your
**first village** once — the heartland village, or the request for a rim village — inside the same daily limit, and
the nation card says “On devnet the operator pays the fee and rent of your Join and of your first village (once each,
within a daily limit). …”. Once per wallet ever: if that village is lost later, the next one is paid by your wallet.
When today's limit is used up the page says so and sends nothing; press again and your wallet pays the fee and rent
(no wait for the operator's midnight).)
The page says: “On devnet your key signs each command once and pays its fees and rent itself (devnet SOL, of no
value; no in-game key is made).” (the page calls your wallet “your key”)

| Act | Devnet SOL | What it is |
|---|---|---|
| Join | 0.0026 (0 when the operator pays: above) | the fee and the rent of your resident record |
| First village (a heartland village, or the request for a rim village) | 0.0072 (0 once when the operator pays: above) | the fee and the rent of the village's record. The join press sends it right after the Join (§5 step 2), so joining takes 0.0098 in all |
| Harvest, build, train, muster | 0.000005 each | the fee only |
| One march (the march back home counts as one more) | 0.00005 | the fee and the seal's deposit |
| A second or third village | 0.0072 | the fee and the rent of the village's record |
| The request for a village on the wide land | 0.0091 | the fee and the rent of the request's record |
| One expedition from the rim to the wide land | 0.0024 | the fee and the rent of the expedition's record |
| The first muster in a wide-land province | 0.0172 | the rent of that province's roster; every later muster there, by anyone, is the fee only |
| One tile of your own land ([PLAY-LOCAL.md](PLAY-LOCAL.md) §4.1; the tile itself is paid in ore) | 0.000005 | the fee only. More the first time: **0.004064** when nobody has claimed a tile in that province yet (the rent of the province's land record), and **0.00227584** for your first tile ever (the rent of your own land record). Your first tile, in a province nobody has claimed in, is 0.00634484 (0.004064 + 0.00227584 + the fee 0.000005) |

- Each figure was measured on a local chain at devnet's rent rate (5,080 lamports per byte), not on devnet itself.
  If devnet's rent rate changes, the rent parts change with it. On 2026-11-26 a local chain running the devnet
  world's own build charged a new wallet exactly these amounts (join 0.0026, first village 0.0072, first tile
  0.00634484, later tiles 0.000005, a wide-land village 0.0091); the first tile's charge was the page's cost preview
  to the lamport.
- In the dress rehearsal the busiest page spent 0.0173 SOL without the wide land, and 0.0366 SOL with one village on
  the wide land.
- Your wallet's confirmation shows what you pay before you send. Cards such as the expedition's take two presses,
  “Review what will be sent” and then “Sign with the wallet and send”, and show the amount first. A tile claim shows
  its cost in ore and in SOL the same way (“… SOL (from your wallet)”, with “this province's land record … SOL” and
  “your land record … SOL” when they apply), then “Sign and claim”.

## 5. How a game goes

1. Open the page. The title page shows the six nations, the world's number (“World no. 3”) and one button: press
   “Choose a nation” (a wallet that has already joined sees “Back to your village” or “Back to the Frontier”). The nation screen says “To begin, choose your key first.” with one button per wallet, named by the wallet (for example
   “Phantom”): press yours. Then press a nation's card and “Join <nation>” (for example “Join Cinder”).
2. That one press asks your wallet for **two signatures**: first the Join (your resident record, 0.0026 SOL), then
   your first village (a heartland village, or the request for a rim village; its record, 0.0072 SOL). They are two separate commands of the program, and on
   devnet your wallet signs each command itself, so it asks twice. The second comes once the page sees your join,
   which can take tens of seconds (“Waiting for the record…”; no need to press again. If it has not shown after
   180 seconds, press “Check again”; nothing is sent twice).
3. Harvest, build and train in the village, muster a host and march. The guide at the top right leads you through
   eight steps (“Guide 1/8” …), march first: after the first village, train troops, form a host, raid a nearby barbarian camp as your first
   battle, build while that march walks, then march on a keep, hold its tile for 72 turns and take the province (owner
   decision 2026-11-26, Q-PT-2; on the devnet page since 2026-11-27, step 4). The screens work as in the local version,
   so [PLAY-LOCAL.md](PLAY-LOCAL.md) §3 is your guide (step 5a for the camp). In real time the host stands one turn after the
   muster turn is settled (10–20 minutes) and the report of a march comes at the earliest about 30–40 minutes after it
   leaves (two turns' walk at least, then the seals' window and the seed, about 12 minutes), so your own first report is
   about an hour after you join. A march's report has “Verify in this browser”, which recomputes the clash in your
   browser ([PLAY-LOCAL.md](PLAY-LOCAL.md) §3 step 7).
4. **The page update of 2026-11-27.** Since 2026-11-27 16:23 JST the devnet page's files are main of that day
   (7758fb98, through #283). So the devnet page now has: the march-first guide of eight steps (step 3); the
   “While you wait” panel (verify a real battle or a practice battle in this browser within minutes; Q-PT-1, Q-PT-3);
   the guide's first camp chosen among camps that fight and that your host can reach (one march enters at most 4
   provinces, the starting one not counted; #265, #273, #277), named even under the fog when it stands in the province
   of your own village (only that province, without its defender count; fix-loop25), and a first-host banner that says
   “camp first” like the guide; wait times on your own clock and a keep forecast that counts a tired arrival (#267);
   notifications outside the page and a calendar file (#262, #270, #271); a provisional village that says when it can be
   confirmed (#268); “Claim a tile” turned off while land upkeep is unpaid; the land's logistics horizon on the village
   card (#272); and the “World goals” card (below). They are described in [PLAY-LOCAL.md](PLAY-LOCAL.md) §3 (step 5a,
   steps 6 and 7), §4.1 and §15; on devnet the times are real time (one turn is 10 minutes).
   **Still not on the devnet page:**
   - the **nation chat** (#263, [PLAY-LOCAL.md](PLAY-LOCAL.md) §16): the page has its code, and the devnet herald
     (updated 2026-11-28) has it too, but the herald runs with chat switched off, so the page shows no chat button and no
     chat panel. Switching it on is not decided;
   - what main changed after that day. For a player: the logistics horizon's numbers and sentences of #285
     (2026-11-27, [PLAY-LOCAL.md](PLAY-LOCAL.md) §4.1 step 1). The devnet card counts the first village's food in whole
     units, so its “unpaid in …” can come early (by a few turns, and by tens of turns when production is close to the
     upkeep). And while the land is already unpaid, a payment that pays it (the one now due or a later one) is still told as “This payment will
     leave the land unpaid.” on the devnet card. Also after that day, #293: when the village has under 10 ore and the
     next tile costs more, the devnet card still says “You have less than 10 ore, so "Claim a tile" cannot be pressed
     for now.” (main names the next tile's price, [PLAY-LOCAL.md](PLAY-LOCAL.md) §4.1 step 2). #298: when the land
     is unpaid and food production now covers the upkeep, main's card and “While you wait” panel say which payment pays
     it and that the production then supports the land; the devnet page does not ([PLAY-LOCAL.md](PLAY-LOCAL.md) §4.1
     step 1). #303: when the program refuses a muster or march at once, main's toast names that muster or march and its
     “Try again” sends it again; on the devnet page the toast can still repeat the words of your previous send.
     #320: on main, a defender's notice counts only the troops a retreat really lost (no number when the page cannot
     know them) and lists that clash under “Your clash reports”; and when a heartland village is refused before
     anything is sent because its place was just taken, main tries the next free place by itself (at most 3 places).
     The devnet page's code has neither. #327: on main, a camp beaten by holding its tile stays a win in the report after
     “Verify in this browser”; the devnet page's code can turn it into “Held”.
   The devnet page gets those only with a later page or herald update, and none is decided yet.

Good to know:

- **Time is real time.** One turn is 10 minutes. A keep is taken by holding it for 72 turns (about 12 hours).
- Every march spends 74 stamina and stamina returns 1 per turn (the cap is 120), so the same host waits about
  28 turns (about 4 hours 40 minutes) before its next march.
- For the first while, first villages are placed in the heartland. A rim village can be requested once the map has
  grown out to the rim (about 21 hours after the world starts, under today's settings). Wide-land requests come
  after that.
- A second village or a wide-land village takes a day or more of harvests (a second village, on the wide land:
  food 800, wood 800, stone 400, gold 200).
- **Your own land** (tile claims from the village screen, paid in ore, with land upkeep in food) follows
  [PLAY-LOCAL.md](PLAY-LOCAL.md) §4.1. In real time: when the first village's food cannot pay a turn's land upkeep, the
  food it holds is taken and the land is unpaid; no tile can be claimed; after 24 unpaid turns (4 hours) the farthest
  tile goes back, one every turn (10 minutes), until the village pays a whole turn again (owner decision Q-LP17-1 (b),
  2026-11-25; the devnet world has had this rule from its start: the program was updated on 2026-11-26 before the
  world was created). While the land is unpaid, the village card says so under “Your land” (“Your land upkeep (food from
  your first village) is unpaid. No new tile can be claimed. …”), and since the page update of 2026-11-27 every “Claim
  a tile” is off, with the reason “Land upkeep is unpaid, so "Claim a tile" cannot be pressed for now.” (before, the
  button could be pressed and the page stopped before your wallet was asked). Under the “Your land” line the card also
  says how many tiles the first village's food can support and for how many turns (the logistics horizon, #272;
  [PLAY-LOCAL.md](PLAY-LOCAL.md) §4.1 step 1; on devnet the turns are 10 minutes each, so they are given in real time).
- **A new village is “Provisional” at first** (shown beside its name). While it is, “Claim a tile” still shows its cost
  and “Sign and claim”, but the claim is then refused with “The village is not confirmed yet.” (nothing is sent and
  nothing is paid). The program confirms the village on your own next act there once its turn's villages are placed:
  in the local run of 2026-11-26 one “Harvest” did it at once (“The hamlet of … is now confirmed”). Since the page update of
  2026-11-27 the village card, the guide and “While you wait” say when the village can be confirmed, and once it can
  the guide offers “Harvest to confirm your village” (#268). Harvest once before you claim your first tile.
- Your land line (“Your land: tiles owned: …”) is read every 60 seconds on devnet, and once right after a claim. That
  read can come before the world's record has the claim, so the count can stay at the old number for up to a minute.
- **One row of [PLAY-LOCAL.md](PLAY-LOCAL.md) §4.1 is not on the devnet page:** once you have a village on the wide
  land, the local page keeps that province on the card as “your village stands here” with “Claim a tile”. The devnet
  page leaves that row out today: once your wide village stands, its province has no row at all, so no more tiles of
  that province can be claimed from the page (other provinces' rows work as usual).
- Marching from a wide-land village to other wide land (taking a wide-land keep) is closed on devnet, and there are
  no AI residents. The differences from the local version are in the table of [PLAY-LOCAL.md](PLAY-LOCAL.md) §7.
- The 7-day world announced on 2026-11-23 was cancelled (2026-11-24) and never created. The world does not end
  (decision of 2026-11-23): the devnet world is one continuous world. Its creation, first planned for 2026-11-25, waited
  for the rules update (decision of 2026-11-24); it was created on 2026-11-26.
- **There is no winning or losing yet.** After a keep is taken the guide says “This world goes on; war-period winners and counts
  are not decided yet.” The direction decided after that text was written (2026-11-24)
  is that “world goals” are always posted in the world (holding flag keeps for 24 hours, and others) and a nation that
  achieves one receives a prize. That is a plan and is not built: the devnet world has no prize.
  The design record is [design 01](../design/win-conditions/01-proposal.ja.md) (Japanese).
- **World goals: judged since 2026-11-29.** The devnet page has the “World goals” card (tab “Nation & territory”,
  since the page update of 2026-11-27), and since 2026-11-29 a judge of the goals runs for the devnet world. So the card
  shows the judged view, “Being judged (off chain; no money moves)”: the goal in words (capture a neutral keep in the
  wide land and hold it for 144 turns, 24 hours), your nation's flag keeps, the flag keeps in sight, and how many each
  nation took or holds. Free Cities are on a line of their own, “Free Cities: not yet possible in this world (they count
  as flag keeps once they can be taken)” (the devnet program has no Free City conquest; wording of #267). The judging
  runs off chain (no money, nothing written to the chain), from what the chain already records about each keep, and it
  is checked every 5 minutes, so the card can lag a few minutes. No money is paid for a goal. (From 2026-11-27 to
  2026-11-29 the card said “Planned — not judged yet”.)

- **Music (v1-live-bgm, once the page is updated from it).** The page plays the walletless demo's background music:
  the map's piece while you look at the map, the war piece for about 19 s after the page lists a battle of yours (the
  siege piece when that battle is on a flag keep you can see), and — since p1-live-w4-audio, once the page is updated
  from it — the title song while the title scene stands (it starts a moment after your first tap or key press there; a
  press on the start button goes straight to the map's piece), the menu piece while you choose a nation, the exploration
  piece while your nation holds the unexplored marker, the research piece while your nation leads in science or has just
  pledged, and a short victory piece when your nation achieves a world goal while the page is open. Nothing of it loads
  before your first tap or key press, nor while it is off. Settings → **Music** on / off is remembered on this device; the speaker in the
  top bar turns the sounds and the music off together, or on again. The page keeps no list of battles it has already
  played for, so a battle of yours from the last few turns counts as new once the page has read the map twice after
  it opens: the war piece may play for about 19 s just after you open the page.

## 6. When something goes wrong

| What happens | What to do |
|---|---|
| The page does not open | The address may have changed. Look for the operator's new announcement (§1) |
| “The world is not open yet. …” | The page cannot find a world record. The devnet world exists since 2026-11-26, so this shows only if the world is being started over (see the last line of this guide). There is nothing to do: the line says when it opens (“It opens on or after …”, in your own time zone) or “It opens soon”, and the page shows the world automatically once it opens. You do not need to reload |
| “No wallet found. …” | Install a wallet, then reload the page |
| The wallet shows a balance of 0, or its confirmation shows mainnet amounts | The wallet is not on devnet (§2) |
| The wallet or the page refuses for lack of balance | Add devnet SOL (§3) |
| “Waiting for the record…” goes on | Wait. “Check again” appears after 180 seconds (§5 step 2) |

This is a test. The world may stop or be started over part-way. Devnet records and devnet SOL have no value.
