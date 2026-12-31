# Play on devnet (for players, a test)

> **World 4 is closed today (2026-12-25).** It exists on devnet, but it has no public address, and no opening date is set.
> You cannot join from outside yet. This page describes how it works once it opens. What you can play now, without a
> wallet: the demo in your browser, [PLAY-DEMO.md](PLAY-DEMO.md).

Wylls runs on Solana **devnet**, a test network. The SOL used there has no value, nothing in the world has money value and
there are no prizes. The world may stop or start over without notice; the page says so too, on the nation choice and at the
foot of **More**.
Japanese: [PLAY-DEVNET.ja.md](PLAY-DEVNET.ja.md). To play on your own Mac only, see [PLAY-LOCAL.md](PLAY-LOCAL.md).

| | |
|---|---|
| Network | Solana devnet (not mainnet) |
| World | World 4, created on 2026-12-20. Program `Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes` |
| Can be joined from | **not open yet**; no date is set |
| World length | it does not end; you can join at any time once it is open, always in the middle of a running world (§5) |
| One turn | 10 minutes of real time. There is no fast clock |
| What you need | a browser. A wallet is optional (§1, §2) |

World 3, the world before it (program `GGFRJr9dwzq5g4Dj4w1gN9DdSwhVz1McfUGtekiECMrr`), cannot be opened from outside today
either.

The rules below were read from World 4's own record on devnet on 2026-12-25 and 26, and the page's words from its code on
2026-12-25 to 27. Where the running page and this guide differ, believe the page.

## 1. The page's address, and starting without a wallet

There is no address today. When there is one, it will be in this repository's [README](../../README.md#world4); where else
it will be announced is not decided yet. A page with the game on it ends with `/frontier/frontier/` and shows the title and
the six nations.

**Starting without a wallet.** If your browser has no wallet, or none you can use here (the page says which and why), or you came
from the demo, you can press "Join <nation>" at once, but only while the operator pays for joining (World 4's settings do).
But if a wallet you used in this browser before is missing now or cannot be used, and you have no other, the page first names it
and says what to do. To go on with the village you had, do that and press "Reload". "Begin anew without <name>" does not remove
that village, but after you start, this browser has no button back to it: open it in another browser where that wallet works.
If you came from the demo and used a wallet in this browser before, the page shows "Choose your key" first, also when that
wallet works now. To go on with the village you had, choose it there.

- The browser makes your key and keeps it: "This browser makes your key and keeps it. Open this page in the same browser to
  carry on."
- **Save the recovery file.** The same browser is the same village. If you clear the site's data, or want to play on another
  browser or device, only this file brings you back. The page offers it under the card of your first village, and later at
  the end of the Village tab ("The key of this village"). Then open the saved file once in the page to check it: until then
  nobody can tell whether it was saved, and from the second day on a note at the top of the Village tab reminds you. After
  that check the same file cannot be made again. The browsers on iPhone and iPad (Safari and the others) and Safari on a Mac
  can delete the key by themselves when you have not tapped or clicked anything on the site for 7 days: with the file you
  can come back then too.
- **Whoever has the file can command the village.** The page says so before every save. Do not send it to anyone: nobody can
  stop that later. Keep it in another place too, not only on the same device. It holds no money, and it does not turn the
  village back in time. The operator never asks for it, and cannot make it again if you lose it.
- **To come back**, open the game on the other browser or device and press "Come back with a recovery file". From then on
  that one commands the village, and the one before can only watch. You can change it back in the Village tab ("Command it
  from this device"). Names, map marks and notes stay in the browser you used before. A host that is under way still
  arrives; until then the new device does not show where it goes or its stance. The key on the old device is not deleted:
  before you give a device away, clear this site's data in its browser.
- A village that was started before the page had recovery files cannot get one. A few browsers cannot make one; the page says
  so. In a page opened inside another app (X, for example) a file sometimes cannot be saved: open the game in Safari or
  Chrome first, and start there.
- **In Safari and Firefox, deleting the demo's data can delete the village's key.** When the demo's address and this
  page's address end in the same name (for example `example.com` and `world.example.com`), these two browsers count them
  as one website: delete the demo's data in the browser's settings, and the key of your village goes with it. Chrome on a
  computer lists them as one group: the group's delete button removes both, the button beside one address only that one.
- **Do not start in a private window.** The page usually lets you, but the key is deleted when you close the window, and
  without a recovery file you cannot get back to the village.
- The key works for 30 days after you join. From a week before the end the page renews it by itself while it is open; if
  you were away longer, it does so when you open the page again. The operator pays the fee for it; while that is switched
  off, the key cannot be renewed. It also belongs to one address: if the address of the game's page changes, the key is not
  found, and only the recovery file brings you back.
- The browser must be Chrome or Edge 137, Firefox 129 or Safari 17, or later.
- The key holds no SOL. The operator pays your Join, your first village and the fee of harvesting, building, training and
  mustering, each inside a daily limit.
- **Marches: only while the operator pays for them too.** That is a switch of its own, with a number for each day, and
  World 4's settings leave it off today. The page asks for it before you choose a place, and says so when marches are
  closed: nothing is lost, and your host stays. Until they are open, a player without a wallet can grow a village and raise
  a host, but cannot send it out.
- **An order that needs SOL is refused, and nothing is sent:** a tile of your own land, a second village, a village on the
  wide land, a pledge to research.
- **Two of the world goals (§5) are out of reach without a wallet.** A technology needs a pledge. For the flag keeps, the
  keeps that count lie in the wide land: only an expedition gets there, and it needs SOL of your own. The unexplored marker
  needs at least a march. It is posted only once, after the first village stands on the land where newcomers begin: within
  one march of that village, and never in the wide land.
- When the day's free starts are used up, the page says "Today's joins without setup are all taken. Please come back
  tomorrow."

**Coming from the demo.** "Join the real world" opens this page with your language and the nation you played, and nothing
else ([PLAY-DEMO.md](PLAY-DEMO.md) §11). "Join with your own key instead" shows the wallets in your browser.

The rest of this page, up to §4, is for playing with your own wallet.

## 2. Set your wallet to devnet

Install a Solana wallet in your browser (Phantom, Solflare, Backpack, …) and switch its network to devnet. These are the
wallets' own settings, and their menus may change:

- Phantom: Settings → Developer Settings → turn on "Testnet Mode" (Solana Devnet)
- Solflare: Settings → Network → switch to "Devnet"
- Backpack: Settings → Solana → RPC Connection → switch to "Devnet"

Left on mainnet, the wallet shows mainnet balances and mainnet confirmations: switch first.
We suggest making a new wallet (account) just for this test. Never use one that holds real money.

## 3. Get devnet SOL

Devnet SOL is free from a faucet, for example <https://faucet.solana.com>: choose devnet and enter your wallet's address.
Faucets limit how often they pay and may refuse; wait a while and try again.

**0.03 SOL** covers one of everything in the table below.

## 4. What each act costs

With your own wallet, you sign each command once and pay its fee and its rent (a deposit for keeping a record on the chain)
yourself. World 4's settings make one exception: the operator pays your Join and your first village, within a daily limit. If
the draw for a place goes to somebody else, you may ask for another place, three requests in all. The nation card says
who pays before you press.

| Act | Devnet SOL | What it is |
|---|---|---|
| Join | 0.0013 (0 when the operator pays) | the fee and the rent of your resident record |
| First village | 0.0036 (0 when the operator pays) | the fee and the rent of the village's record |
| Harvest, build, train, muster | 0.000005 each | the fee only |
| One march (the march back home counts as one more) | 0.00005 | the fee and the seal's deposit |
| A second or third village | 0.0036 | the fee and the rent of the village's record |
| The request for a village on the wide land | 0.0046 | the fee and the rent of the request's record |
| One expedition from the rim to the wide land | 0.0012 | the fee, the seal's deposit and the rent of the expedition's record |
| The first muster in a wide-land province | 0.0087 | the rent of that province's roster; every later muster there, by anyone, is the fee only |
| One tile of your own land (the tile itself is paid in ore) | 0.000005 | the fee only, but more the first time: 0.0021 more when nobody has claimed a tile in that province yet, and 0.0012 more for your first tile ever |

- These figures are **calculated** from the size of each record and devnet's rent rate as read on 2026-12-25 (2,575 lamports
  per byte). They were not measured by playing on devnet. If the rate changes, the rent parts change with it.
- The page and your wallet show what you pay before you send. An expedition takes two presses, "Review what will be sent"
  and then "Sign with the wallet and send". A tile claim shows its cost in ore and in SOL, then "Sign and claim".

## 5. How a game goes

1. **Choose a nation.** The title page shows the six nations, the world's number and one button, "Choose a nation" (someone
   who has already joined sees "Back to your village" or "Back to the Frontier"). With a wallet you can use here, the next
   screen says "To begin, choose your key first." and has one button per wallet. Then press a nation's card and "Join <nation>".
2. **Join and first village.** That one press sends two commands, first your Join and then your first village, so a wallet
   asks you to sign twice. The second comes once the page sees your Join, which can take tens of seconds ("Waiting for the
   record…"). If it has not shown after 180 seconds, press "Check again"; nothing is sent twice. A village that is placed
   at once comes with 500 Spearmen, and its first building takes about 1 minute. If no place is free at once, the page
   sends a village request instead; its result comes about 11 to 21 minutes later, and that village has neither: no
   Spearmen, and its first building takes 1 hour 30 minutes. The page tells you before you press when a nation has no
   free place; a nation that has one gives you a village at once.
3. **Follow the guide.** It has eight steps: first village, train troops, form a host, raid a nearby barbarian camp, build,
   march on a keep, hold its tile, take the province. The screens are those of the local version, so
   [PLAY-LOCAL.md](PLAY-LOCAL.md) §3 explains them. The page shows when each result is expected, on your own clock. A
   march's report has "Verify in this browser", which computes the clash again in your browser.

Good to know:

- **A keep is taken by holding its tile for 36 turns**, about 6 hours.
- Each march spends 74 stamina. Stamina returns 1 a turn, up to 120, so the same host waits about 28 turns (about 4 hours
  40 minutes) before its next march.
- **A village that came by request is "Provisional" at first.** The page says when it can be confirmed; then harvest once
  ("Harvest to confirm your village"). Do that before you claim your first tile: until then a claim is refused. A village
  that was placed at once is confirmed from the start.
- **Your own land** (single tiles, bought with ore from the village screen) costs food every turn. If your first village
  cannot pay, no new tile can be claimed, and after 24 unpaid turns (4 hours) the farthest tile goes back, one every turn,
  until the village can pay again. The rules are in [PLAY-LOCAL.md](PLAY-LOCAL.md) §4.1. On devnet the page reads your land
  every 60 seconds, so the count can be up to a minute old.
- Once you have a village on the wide land, the page has no "Claim a tile" row for that province. Other provinces' rows work
  as usual.
- **A new first village cannot be attacked for its first 24 hours.** In that time it cannot attack another nation's
  village either. After that it can be attacked, whether you are there or not.
- **Nobody can take your first village.** A siege can end in an occupation, but that is over after 72 turns (12 hours) at
  the latest, and the village and its resources stay yours. A second or third village can be taken.
- **You join a world that is already running.** Its clock has gone on since 2026-12-20, 144 turns a day, also while the
  world is closed, so the turn number is high when you arrive. The number alone costs you nothing: whenever you join, your
  first village gets the same stores (300 food, 300 wood, 200 stone, 100 ore and 100 gold) and the same 24 hours in which
  it cannot be attacked. **But not everybody starts from the same place.** Those who came before you have had longer to
  grow, the land differs from village to village, and the nations can differ in what they hold and what they have learned.
- **If you stay away:** after 5 days without an order your village's production is halved. The village itself is not taken
  away for being idle.
- The map has fog: you see what your nation can see. This is a matter of display only. Everything on the chain is public.
- An expedition from the rim can land on a keep of the wide land and hold it. Marching from one wide-land village to other
  wide land is closed on devnet, and Free Cities cannot be taken there.
- **World goals.** The card "World goals" (tab "Nation & territory") shows goals that are always open: hold a neutral keep of
  the wide land for 144 turns (24 hours), be the first in the world with a technology, or hold the unexplored marker at
  the edge of the world. They are judged off chain, from what the chain records. **No money is paid for a goal.** The world does
  not end, and nobody wins or loses it as a whole.
- **AI residents.** The operator runs six AI residents, one in each nation. They follow the same rules as you. Today they send
  no marches.
- **Nation chat** is switched off.
- **Sound.** Music and sound effects start after your first press. The speaker in the top bar turns both off, and Settings →
  Music turns off the music alone.

What differs from the local version is in the table of [PLAY-LOCAL.md](PLAY-LOCAL.md) §7.

## 6. When something goes wrong

| What happens | What to do |
|---|---|
| You have no address, or it does not open | World 4 is closed today. The [README](../../README.md#world4) says whether it is open, and its address will be there |
| "The world is not open yet. …" | The page found no world. It shows the world by itself once there is one; you do not need to reload |
| "This browser cannot keep a key here (a private window, perhaps). …" | Open the page in an ordinary window |
| "This order needs devnet SOL. …" | You started without a wallet, and the operator does not pay for this order (§1). Nothing was sent |
| "Today's joins without setup are all taken. …" | Come back the next day, or join with your own wallet |
| "Preparing to join…" goes on, or "The entrance is not answering right now. …" | The server has not answered yet. Wait: the page keeps asking by itself, and you do not need to reload |
| "Marches are not open in this world yet. …" | You started without a wallet, and the operator does not pay for marches today (§1). Nothing was sent, and your host stays |
| "This village is commanded from another device (or another browser) now. …" | That device took the village over (§1). To command it here again, press "Command it from this device" in the Village tab. If it was not you, somebody else has your recovery file or a device you used before: you can take the village back each time, and so can they |
| "No wallet found. …" | Install a wallet, then reload the page |
| The wallet shows a balance of 0, or mainnet amounts | The wallet is not on devnet (§2) |
| The wallet or the page refuses for lack of balance | Add devnet SOL (§3) |
| "Waiting for the record…" goes on | Wait. "Check again" appears after 180 seconds (§5 step 2) |

This is a test. Devnet records and devnet SOL have no value.
