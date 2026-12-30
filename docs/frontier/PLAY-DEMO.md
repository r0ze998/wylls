# How to play the demo

The demo is one web page: **https://r0ze998.github.io/wylls/**. It is free and needs no sign-up and no install. Played
alone, nothing you do is sent to a server. You play a small sample world that runs in your browser, on the real Wylls
page. The one exception is **Play online** (below), and only after you press it.

**Which game the address opens** (solo MVP PR 6, #720; `permutation-gateway/demo/src/warmode.mjs`). The plain address
now opens the **War**: a 75-turn match against five AI rulers, with the five win paths compressed and no bandit camps,
no travelers and no castle waves (`permutation-gateway/screens/demowar.mjs`). **This guide describes the older demo,
which is still there at `https://r0ze998.github.io/wylls/?classic=1`** — add `?classic=1` wherever this guide gives the
page's address or an address switch. The two games keep separate saves. `?seed=N` (the War's "play the same war" link)
opens the War with that seed, unless the address also has `?classic=1`. The War has no guide of its own here yet.
**The War says its numbers in turns** (live-playtest-1215, owner Q-LPT-7 (a) and Q-LPT-8 (a); `web/frontier/clock.mjs`
turn terms, on only in the War): build and promotion times, the strip's "full in" spans, march waits and "while you wait"
due times are counted in turns (#760), and **every rate is per turn** — the hourly figure the classic demo shows ÷ 6, to
one decimal (a turn is 10 minutes of the game's clock): the build list's "Food +12/h" is "Food +2/turn", the Resources
table's column is **Per turn** ("+40/h" → "+6.7/turn"), the strip's hover text "+6.7 per turn", a tile "Best tile: Plains
(Wheat) +2.8/turn", the goal card's science "(+0.8 a turn; each Library adds 0.5)", the lakes "+0.2/turn", and the land
upkeep to the thousandth ("0.165 food/turn" for the classic demo's 0.99 an hour). Only the words change: the stores grow
exactly as before. The quotes below are the classic demo's, by the hour.

**Two nations are marked as hard for a first game** (owner r0ze 2026-12-31; `demo/src/hardnations.mjs`): when you
choose a nation for a War played alone, the flags of Borealis and Cinder say "Hard for a first game" (on a phone's
narrow flags "Hard first game"), and so does the nation's card where it has room. On a phone held sideways only the
card says it. It is advice for somebody who has not played before: scripts that play like a beginner won least often
with these two (measured 2026-12-30; no people played). It changes nothing in the match: no rule, no number, no
nation's strength. You can choose them like any other.

**Skip to the next event** (owner r0ze 2026-12-31; `demo/src/nextevent.mjs`): in a War played alone, on a turn on which
there is nothing for you to order, the next-step button (bottom right, gold edge) says "» Skip to the next event", and
under it in small letters what you are waiting for. The small "» Skip" near the turn dial does the same on any other
turn, once your first order has gone through (it steps aside while you write a march order, or while a notice lies
there). One press lets the turns pass, about a second each and 6 at the most, and stops by itself as soon as something
comes up that you should see: a battle, an army marching on your castle or your unexplored marker, an offer, an exile
vote on the next turn, a building or a march of yours that is done, a new suggestion. A session of the world council,
or the turn from which castles or the marker count, does not stop it by itself. A line next to the button says why it
stopped ("3 turns later: an offer from Ember", "6 turns later: stopping here"). Press it again, or press anywhere else,
and it stops on the turn it has reached. **It sends no order**: only the clock goes faster, and every turn is played as
if you had waited for it. You cannot skip in an online match, in the older demo (`?classic=1`), after the result, or
once an outside AI has taken a seat in the War ("Open a seat").

**The War's prize from Wylls** (owner r0ze 2026-12-15; `permutation-gateway/screens/demopot.mjs` `DEMO_PRIZE`): Wylls
puts up a prize of 100 Demo USDC for each war and the winner receives it; a shared first place (the same turn, or a tie
at time-up) splits it equally. There is no entry fee: nobody pays anything to play, nothing is taken from anyone, and
no amount you see goes down because of the prize. The goal card says "Prize from Wylls: 100 Demo USDC" once you have
joined a nation (the first screen shows no prize, #917) and who received it after the result; the result screen has a "Prize from Wylls" line ("You received 35."). Demo USDC
is practice money with no value, and nothing leaves the browser. The classic demo has no prize.
**Play online** (online-match, rebuilt from #761; `demo/src/onlinebtn.mjs`, `matchplay.mjs`, `matchnet.mjs`): on the War's
first screen a **Play online** pill stands right of **Relations** until you choose a nation. It opens nothing until you
press **New match**, **Quick join** or **Join** (with a match code); a shared link (`?room=CODE`) first shows "Online
match CODE" and asks **Join this match** / **Play alone** ("Nothing is sent until you join."). In the lobby each person may pick the nation they would like; the room creator can **Start
now**, otherwise the war starts after the wait (45 s), with the built-in rulers in every empty seat. Each person then
plays their own nation — their village, top bar, guide, builds and marches — and the small **Your orders** panel offers
alliances (**Ally · Loose** / **Ally · Steady** / **Ally · Close**: the 20/35/50 % shares), truces, betrayal, **March on their castle** (not offered for the opposite nation: out of reach) and the
answers to offers (**Accept** / **Decline**); the War's own diplomacy card works too (Ally → share: two presses). Every browser plays the same war:
the room creator's browser keeps the clock and the one numbered list of orders, and every browser applies them at the
same moment. An order your own page can already tell is refused — an alliance before turn 10, an offer to your own
nation, a building the stores cannot pay, a 13th order in one turn ("This turn's orders are full (12). Send it next
turn.") — is answered at once in the solo words and not sent (in **Your orders** the answer stands under the buttons). Your orders already sent this turn count, as on a solo
page that pays at the click: with stores for five Trains, the sixth is refused at once (room-queue-sum). Orders still on
their way to the creator count too: pressed at once, they are judged one after another, as on a solo page (eight Trains
with stores for one: one is sent, seven are refused at once; room-inflight). The creator's browser checks each person's
order the same way before it puts it in the list, and a refusal there comes back at once in the same solo words. A listed
order is still judged by the creator's world at the turn step (room-order-checks); if the step still refuses an order of
yours, your page says it once: a notice "An order of yours was refused when the turn came: …" (the solo words after the
colon) and the same words under **Your orders**. If the creator's browser does not answer within 6 seconds, the page says
"No answer from the match yet. The order may still arrive: Your orders will say when it does." — on a slow link the order
can still be listed or refused after that, and the page then says "An order of yours that had no answer has arrived. It
waits for the turn." or "An order of yours that had no answer was refused: …" (room-polish). Your orders go only to the
browser that keeps the clock (the creator's; after a hand-over, the next person's); the other computers get them in its list.
Other tabs of the same browser on your computer also hear them on that browser's own channel (BroadcastChannel) and ignore them. The page's own doors that would change only this browser's world (a march from the map, say) answer
"In an online match this order goes through "Your orders"." If someone closes their tab (unseen for 30 s), their nation goes on under a
built-in ruler and nothing is said to the others; if the room creator's clock is silent for 20 s, the next seated person
still there (the lowest in-room id) keeps the clock. A reload within those 30 s puts you back in your seat. A browser whose world steps differently from the clock's three readings running reloads once on its own to fetch the whole
match again; if it is still out of step after that reload, the page stops applying the match's orders, leaves the match (your
nation goes on under a built-in ruler, as for a closed tab) and says "This match fell out of step on this device." with
**Play alone**, which starts a new war alone (room-outofstep). That automatic reload happens at most once per tab per
room code, for the whole match: a tab that reloaded, came back in step and much later falls out of step three readings
running again gets the notice at once, with no second reload. A tab that cannot keep session data (its sessionStorage
cannot be read or written, as in some private modes or when it is full) never reloads: it shows the notice after its first three out-of-step readings
(room-notice-a11y, D-verify-pr784-1/2). The notice, and the room's "closed" notice, are alert dialogs: a screen reader
reads their heading as the name, and the keyboard focus goes to **Play alone** and stays there until it is pressed
(room-notice-a11y). Who was a person shows only at the Mask-Off ("Aster — Human"). The prize from Wylls and its settlement are
the same on every screen, and nobody pays anything. What it sends: the match code's hash and encrypted connection offers
to two public WebTorrent trackers (third parties), the IP address to them and to two public STUN servers (Google,
Cloudflare), and the game's orders to the other players directly (WebRTC) — who see your IP address. A room's page keeps
its own storage in memory: your solo war's save is never touched. There is no relay server (TURN): two computers on very
strict networks may not find each other; the war then starts with the built-in rulers in their place. Limits, plainly:
the match code is a door, not a password — anyone who has it can take an empty seat and see the match, and while a lobby is
open its creator's browser announces the code on a shared public lobby that every **Quick join** listens to (which waits about 3 s and enters the fullest open
match that has not started, or opens a new one); the room creator's browser keeps the clock and the list of orders, so it could cheat; and a person's
place is held by their one live connection — a second connection claiming it is refused, but if theirs goes silent for
10 seconds, someone who knows their in-room id could take it over. Messages are not signed yet. The menu and the Join
screen say: "Finds players through public servers; players in your match can see your IP address."
**Alliance shares** (Pot PR 2; `screens/demopact.mjs`): pressing Ally in a nation's pact card turns the button row into
three shares — 20% (cheap), 35% (standard), 50% (real split) — and pressing one sends the offer. If either ally wins the
prize, the winner shares the Wylls prize with its ally as promised: it gives the other that share of its part of the
prize (a winner whose shares add up to more than 100% passes each of them on scaled down). A share only divides the
prize; nobody pays anything of their own. An extension keeps the share; a betrayal voids it; the last bell at turn 60 ends every alliance
and its share. An offer you receive shows its share; how often the offering nation kept its past alliances stands
under its flag in the row above ("85%" over "24 matches"). The map shows each alliance's share beside its link.
The AI nations choose and weigh shares by character (Pot PR 3; `screens/demopersona.mjs` shareOffer): a share is
worth something only if the war is decided before the turn-60 bell while the alliance stands, so each AI compares it
with going alone for the whole prize, reads the other nation's record (the same rate you see), and leans by persona —
one lures with half, another pays what it promises and offers the standard share. Breaking an alliance voids both
shares and lowers the breaker's record, which the AIs also weigh.

**Prize box, share lines and the prize's flow** (Pot PR 4; `demo/src/potbox.mjs`): under the prize line the goal card says
who is on course to receive the prize if the war ended now ("On course: Aster 65 → Borealis 35 (35%)", from the time-up ranking
and the alliances standing now; no line while nobody is on course, ui-trim-1217). On the map an alliance line is thin at 20%, normal at 35% and thick at 50%; when it is
betrayed the share tag snaps off with the broken line. On the result screen, "Where the prize went" shows the prize going
to the winner, then each share going to its ally (Skip shows the end; with reduced motion it shows the end at once).
**On a phone the War's goal card starts as one row** (phone-goalcard-village, owner Q-VBOT-2 (a); `demo/src/goalhud.mjs`
`dg-is-war`): its title and "Show", so the village the opening frames below it is in sight. "Show" opens the prize line,
the race strip and the five masked seats (everything above); "Fold" makes it one row again. Folded, a line that needs
an answer now stays in sight under the title: an offer to you (Accept / Decline), an alliance near its end (Extend), the
exile vote in its last 5 turns before you vote, and the pact news of the last turns. Wider windows are as before.
**Filming mode**: add `film=1` to the address (`?war=1&film=1`) to show "PRIZE 100" with no currency word anywhere;
everything else is the same.
**Masked rulers and the Mask-Off** (Pot PR 5; `demo/src/warmask.mjs`, `screens/demopersona.mjs` `maskedRep`): during the
War every other nation's flag wears an ivory half-mask, and its card shows only its alliance record — the share of
alliances it kept and its matches played ("92% · 24 matches"; a seat with no matches shows "0 matches" and no rate).
The record is a seeded past (the same war, the same numbers) plus this war's alliances as they end, so a betrayal
lowers the betrayer's rate at once; your own seat stays at 0 matches until the war is over. At the end the masks come
off: the nations you pinned turn first and your ally last, then "Alliance record, turn by turn" (folded: press it to open, ui-trim-1217) shows each seat's rate
before and after (one match more), and the timeline tells the prize's story — each alliance's share, the shares void at
a betrayal (with the betrayer's rate), and who won the prize from Wylls and the shares passed on.
**Your result and the result card** (Pot PR 6; `demo/src/sharecard.mjs`): under the prize's flow a "Your result" box
gives your prize row (who received the prize and what you received, and one line per alliance share you received or
passed on) and your alliance record for this war ("Alliance record: kept 2, broke 1 · 0 matches → 67% · 1 match"). There
is no entry, no net and no "you paid" figure. The result card's text and its 1200×630 picture carry the same lines —
every share line, however many. Amounts are shown to the cent, rounded down. The challenge link is unchanged
(`?war=1&seed=N`) and the War # does not include the prize. In filming mode (`film=1`) the prize row says "PRIZE" with
no currency word. (The Pot PR 6 line "At a real table, this would be real USDC" is gone: it implied a pooled real-money
table.) A "Reserve a seat in the full game" button appears only when `SEAT_URL` in `sharecard.mjs` is set (empty for
now); it opens that page and the game sends nothing.

**Last polish before "demo done"** (demo-polish, owner's "go with the recommendations"): a first place at time-up is a
win, and the result headline says "Victory (time's up)" (any other rank at time-up still reads "Time's up"). When a
winner's alliance promises came to more than 100 %, the prize line adds "Your promises came to 105%, so they were
scaled." (another winner's by its name) — the rule itself is unchanged: the promises are passed on scaled, and such a
winner may keep 0 of the prize. The diplomacy card never stands taller than the screen: it scrolls inside with Close in sight, and
on a phone held sideways (667x375) it is wider, so an alliance can be offered there too. The War tag's tooltip reads
"A free practice war that runs in your browser." On a phone the next-step button shows its whole label on two lines
(no count of the other things waiting on any screen since ui-trim-1217: a long press lists them), and when a world council decides the match its banner stands at the bottom edge, off the
result headline.
Japanese: [PLAY-DEMO.ja.md](PLAY-DEMO.ja.md). How the demo is built and hosted: [permutation-gateway/demo/README.md](../../permutation-gateway/demo/README.md).

Matches main as of 2026-12-18 (main 8a7505408, through #796, then #706 and #687; merge trains 1–24: #389, #392, #421, #426, #429, #432, #433, #436, #440, #444, #446, #448, #450, #454, #455, #458, #462, #463, #465, #466, #469, #476, then #480, #484, #485, #488, #489, #492, #493, #496, #500, #502, #504, #508, #511, #513, #515, #517, #525, #526, #531, #532, #536, #544, then #565, #572, #578, #581, #594, #595, #604, #613, #619, #620, then #507, #512, #514, #530, #535, #632, #630, #631, #641, #643, #647, #646, #625, #626, #634, #649, #652, #654, then #661 are in; §5c and §5d describe the tile looks, the water, the sea, the weather, the big buildings and the battle playback (#579, #613, #622, #625, #629, #631, #634, #643, #649, #652); train 13 (#660: #659, tests only) and train 15 (#664: #662, docs only) change nothing described here; train 14 (#663: #661 fix-lp83) is in section 2 "After the result", sections 3 and 3a and section 7a (the result screen's first focus on a short screen, "Your village is placed", the guide's count for a village by a lake, the map keys above the village bar on a wide screen); trains 16–19 (#676: #668, #665; #681: #669, #671, #670, #556, #568, #674, #666; #684: #503, #569, #588, #522, #537, #541, #542; #692: #677, #679, #682) are in sections 2, 2a, 2c, 3, 3a, 5a, 5b, 5c, 6 and 7a (the opening zoom, the goal card's title row, the nation sigils on the map marks, the Travelers button's rules, the turn's captions folded by village, the map's captions and name plates clear of the HUD and the goal card, the wait panel after the result, standing pieces cut at the fog's edge, the nation picker's taps on a phone held sideways, the leader figure's spot, the looks only you see, `?villagelife=on`, notices clear of the open drawer's buttons (#522), the first-building drawer at the build card and no great-work banner behind the result with effects off (#670); #668 and #671 are tests and a focus fix with nothing new to read here, #669 is docs only, #568 is local play only: PLAY-LOCAL.md); trains 20–24 (#697: #683, #680, #685, #686, #688, #689, #690, #658; #698: #693, #678, #675; #701: #691, #696; #702: #700; #708: #705, #699) are in sections 2, 2a, 3, 5a, 5c and 7a (the goal card's title on its own row and its strip right after you join on a phone, the nation sigils on the card's castle rows and in the Final standings, "Game Over · Play again" after the result, no turn banner or turn summary under the result, the guide as the one voice until its sixth step, a forming host's wait in plain words, the opening zoom chosen by the map's width, the low first look on a phone held sideways, the sea without an end and the map with no edge, the nation picker's banners that stay still under the pointer, the home tab put away under the HUD, the milestone line clear of the goal card and of the turn banner; #683, #680 and #658 are tests and tools with nothing to read here, #696 is docs only, and #699 besides the home tab is tests); since train 24 every pull request that changes something described here writes its own sentences into this guide — #695, #719, #723, #725, #726, #727, #728, #729, #730, #731, #734, #736, #742, #743, #744, #746, #765, #774, #776, #777, #779, #781, #783, #784, #785, #786, #787, #789, #791, #792, #795, #796, #706 and #687 (the War at the plain address, its prize from Wylls, alliance shares, masks and result card, Play online, buildings on tiles, ui-trim-1217, the per-turn words, the Travelers and Relations buttons' places) — and the other merges up to #796 (the War's own build steps #712–#718, #720–#722, MCP, CI and test fixes) add nothing to read here; after that, up to main 8469a48e3 (2026-12-23), #710, #707, #704, #800, #801, #551, #574, #822 and #892 wrote their own sentences here, and check-war-relations-wide-1223 re-read in a browser where the Relations button stands in the War on a wide screen (#883, #892) — the other merges of that range (#797–#891) have not been re-read against this guide; section 7a describes the keys, the goal card's and the drawer's keyboard focus and the result screen's (#458, #460, #462, #466, #469)). Every number below is read from the code:

Checked again on 2026-12-25 (main 3fa0d2929), and only this: the rule numbers of the files below, the quoted texts
(looked up in the code, not read on the screen), the prize line and §11.

- `DEMO_GOAL` in `permutation-gateway/screens/demogoal.mjs` (the flag castles);
- `WIN_PATHS` / `NATION_PATHS` / `firstWin` in `permutation-gateway/screens/demowin.mjs` (any one path, the tie rule);
- `DEMO_SCIENCE` in `permutation-gateway/screens/demoscience.mjs`, `DEMO_ECONOMY` in `…/demoeconomy.mjs`,
  `DEMO_EXPLORATION` in `…/demoexplore.mjs`, `DEMO_DIPLOMACY` in `…/demodiplo.mjs` (the other four paths);
- `DEMO_CAMPS` in `permutation-server/web/frontier/democamps.mjs`;
- `TRAVELERS_V1` in `permutation-gateway/screens/travelers.mjs`;
- `TERRITORY_V1` in `permutation-server/web/frontier/flocalplay-territory.mjs`;
- the music: `permutation-gateway/demo/src/bgmhud.mjs`, `permutation-server/web/frontier/fx/music.mjs` and `fx/speaker.mjs`.

Quoted texts are the English page's own words. The top-right button switches 日本語 ⇄ English.

## 1. The world in one paragraph

Six nations share a small map: a centre (ring 0), an inner ring of provinces (ring 1) and an outer ring (ring 2). You
pick a nation and get your first village at once. Every other nation, and your own, has an AI village. The map does not
tell you whether a village is ruled by a person or by the AI, and neither does anything else once you have joined: the
goal card, the notices, the chronicle, the village cards and the result name nations by what they did, never "AI" (only
the note on the nation picker says it; owner Q-UX-2, ㉔-2, #380). **One turn is 12 seconds** of real time, which is 10
minutes on the demo's game clock. The first turn begins 3 seconds after the page loads. Times on the page are game time.
While the page builds its first screen (about 1–2 s), it shows a plain cover — the mark and "Opening the world…" —
and the cover goes in one step once that screen has come to rest, so nothing you see moves while it loads
(`demo/src/loadcover.mjs`; at the latest after 8 s; fix-loop43). The Travelers and Relations buttons and the camp
markers are already in place under the cover, and the cover waits until the buttons have come to rest too (fix-trav-label-shift). A tap while the cover stands lands on the cover and does nothing (fix-408b).
The keyboard reaches nothing under it either (the browser's own shortcuts — keys with Ctrl, ⌘ or Alt, and the F
keys: reload, find, zoom — still work): the cover holds the focus, so Tab, Enter and Space reach no button, and a
screen reader reads only the cover ("Opening the world…", a status) until it goes (fix-cover-keyboard). If something under the
cover asks for the focus meanwhile, it gets the focus when the cover goes (unless the turn-your-phone notice stands
then: the notice keeps the focus on its button; fix-458). After the cover, nothing on the nation
picker moves while you choose, at a turn's tick either: on a phone the goal line in the nations sheet never drops out
for a frame, and "Loading the candidate places…" shows only when reading your nation's places takes 0.5 s or more (never for
the re-read each turn; fix-flicker).

## 2. The goal: win by any one of five paths

You win when your nation reaches **any one** of five goals before any rival nation does (owner r0ze 2026-11-30,
item ㉑; `screens/demowin.mjs`). All five are on in the demo:

The numbers in this table are the older demo's (`?classic=1`; `screens/demogoal.mjs`, `demoscience.mjs`, `demoeconomy.mjs`,
`demoexplore.mjs`, `demodiplo.mjs`). The War (the plain address) uses its own (`screens/demowar.mjs` `DEMO_WAR`, readme-refresh-1217;
owner r0ze 2026-12-27): each flag castle held **20 turns, counted from turn 40 on**, a tech costs **42** science (always the same), the great work
**640 wood, 480 stone, 160 gold**, the marker held **40 turns, counted from turn 20 on**, and the world council meets at turns
**25, 45 and 65** (the first 25 turns after the start, then one every 20). Only in the War, too (the goal card says each of the first four in one sentence):

- A nation that lost its own flag castle may come back for it with a large army until turn 45 (in test games it did for about
  half of them): up to **400** troops for one loss, up to **600** against a nation that took 3 castles.
- Against a nation with pikemen, crossbowmen or knights the rival nations come with pikemen.
  (In an online war these two are true of the built-in rulers; a person decides for themselves, and the card says so.)
- A ruin near the marker gives **20 wood, 20 stone and 40 gold** (the older demo's are in §2f).
- What your host takes from a rival caravan reaches your village as **food**.
- A pact holds through the battle of its last turn: while the page says "1 turn left", the two nations' hosts still do not fight.
- **Science is won on your own castle** (owner r0ze 2026-12-29; `screens/demoscience.mjs` `announcedOf`). The third tech wins nothing by itself:
  with it the nation **announces its science**, and everybody sees it. It then wins by holding its **own flag castle for 10 turns in a row**.
  - From the announcement on it stands alone: its alliances and truces end with that turn, and nobody can make a new one with it.
  - The other nations send armies of **400 to 1,100** troops each to that castle. (In an online war the built-in rulers do; a person
    decides for themselves.) In test games almost nobody who left the castle unguarded won (2 of 938). When the castle was the nation's own at
    the announcement and 1,500 spearmen stood in it, it was held nearly always (705 of 725 games), with 1,100 about 6 times in 10 (465 of 754); horsemen and knights held it less often (1,500: about 3 times in 4; 1,100: about 4 in 10).
    Nobody was sent there after the announcement, games that another path ended first are left out, and scripts played them all, not people. A march there from your first village takes 3 turns, for Borealis 4; horsemen are one turn faster.
  - A castle that is lost takes the count with it. Taken back, it counts from the start again.
  - A nation that announces after turn 65 cannot hold the castle long enough before the war is over. The turns it held count in the
    final ranking only.
  - The five AI rulers have the same rule. When one of them announces, the goal card says how many turns are left and has a button to
    its castle: take that castle, and the win is stopped.
  - The result then says "Your nation learned 3 techs and then held its own flag castle for 10 turns.", and the chronicle's end line the same.

| path | the goal (the first nation to …) | section |
|---|---|---|
| Flag castles | hold **3** flag castles of other nations, each for **20 turns** | §2a |
| Science | learn **3** of the 4 era-1 techs (a tech costs 60 science) | §2b |
| Economy | complete its **great work** (700 wood, 525 stone, 175 gold, hauled by caravan) | §2c |
| Exploration | hold the **unexplored marker** with a host of 100 troops or more, alone, for **65 turns in a row** | §2d |
| Diplomacy | be chosen by the **world council** at **2 councils in a row** (the first council is 50 turns after your first village, then one every 30) | §2e |

- **The goal card** (bottom left, on a wide screen; a phone keeps it under the top row) is titled "Goal: win by any one path". Its first line is "Win by ONE path before any
  rival nation does: the flag castles, science, the great work, the unexplored marker, or the world council." Then come
  one part per path, in this order: "Flag castles", "Science: be the first to learn 3 techs" (in the War "Science: learn 3 techs, hold your castle"), "Great work: be the first
  to complete it", "Exploration: hold the unexplored marker", "Diplomacy: be chosen by the world council". The folded
  line (the header) shows all five counts: "Held long 0/3 · Techs 0/3 · Work 0% · Marker 0/65 · Council 0/2" (the marker
  count is your own hold, 0 while a rival holds it; the council count is your own councils in a row, 0 while the last
  council chose another nation or nobody).
- **The race line**. What this point says of science (how its turns are counted, 20 % less for a known tech, the judging at the 3rd tech) is the older demo's
  (`?classic=1`). In the War a tech always costs the same, and the turns of a nation that has announced run until it has held its castle long enough
  ("Race: Ember (science 3/3) — about 10 turns to win"). (recs-lp45-46, owner Q-LP46-1 (a); also recs-lp41-43's Q-LP41-1 (a) "nearest rival win and your best
  path" — the two PRs' lines are ONE line since fix-429). It stands under the header, folded or not, and the two stay at the card's top while the rest of the card scrolls under them (wheel or keyboard; a control you Tab to is shown below them — fix-loop60, loop-play60 BREAK-1: one wheel step used to scroll both out of sight) (on a short desktop window with "While you wait" open, the squeezed card is its header and this line, and the left column starts under it — owner Q-TG33-2 (a), recs-race; the same for a card you folded yourself or left open when the room above the column is too low for both, e.g. 1280×800 while the guide runs — fix-678-laned), once you have joined
  and until the result: the rival nation that wins soonest, its path and about how many turns, then your own best path:
  "Race: Borealis (science 2/3) — about 31 turns to win · You: flag castles 1/3 held long". Turns are given only where the record
  tells them: the castles' own hold timers once a rival has captured 3 of 3 (it can still lose one), the marker's hold
  left, and a rival's science from its first tech on — the turn its third tech comes if nobody learns another tech
  first, worked out from the turns every nation learned each tech (fix-race-sci: the rival's research is replayed at every
  steady pace and start that fits those turns — so a start placed after that turn's rival orders, whose first tech takes
  one turn more, is not read as a slower pace (fix-sci-pace); a tech another nation learned first costs it 20 % less from
  that moment). It is counted to the turn the world JUDGES the win: the turn the record stamps on its third tech (owner
  Q-VP436-1 (b): the judge compares learn turns), at least 1 while it still lacks a tech (fix-sci-estimate, loop-play50
  BREAK-1, had counted to one turn before the stamp under the old judge). The count is shown
  only when every pace that fits gives the same turn, and not while you research (a tech known or science given) and
  still lack a tech that rival lacks: a tech you learn first makes it 20 % cheaper for the rival, and the rival wins
  sooner (owner 2026-12-04, Q-FRS-1 (a); a player who has not started research still sees the count, Q-FRS-2 (a)). Then
  the line names the rival without turns ("Closest rival: Borealis (science 2/3)"), ranked by the soonest turn it may
  win. A great work gets no turns (fix-429): its share grows in caravan steps and can wait short
  of 100 % for its last material, and no pace read from the shares was right in most of the turns it would have shown
  (reports/fix-429.md). It is named with its share only, and only when no rival has a timed path: "Closest rival: Fjordal
  (great work 47%)" (recs-lp48, owner Q-LP48-2 (a), #427's own fallback words; it said "Fjordal leads", which read as
  "ahead of you"). Every rival named without a turn count begins "Closest rival:" and not "Race:" — a great work, castles
  still short of 3 captured ("Closest rival: Dunmar (flag castles 1/3 held long)"), the council. One exception: a rival one capture short of its 3 castles (2/3 captured), while no rival has a timed path within 20 turns, is named with the rule's own number and no guessed turn — "Race: Ember (captured 2/3 flag castles) — one more, then 20 turns" (owner Q-LP51-1 (a), Q-LP51-1R (a), fix-lp51r). Castles (owner Q-LP48-1 (a)): while a countdown is shown the count is the castles held, the warning's
  own words — "Race: Cinder (holds 3/3 flag castles) — about 17 turns to win", yours "You: hold 3/3 flag castles, about
  11 turns"; otherwise the castles held long, labelled so: "flag castles 1/3 held long". The world council (merge of #392
  into this line, verify-pr392c) gives exact facts only and never a turn estimate. A rival chosen once (one council from winning) reads "Race: Aster
  (council 1/2) — wins if chosen at turn 113 (in 21 turns)" (owner Q-LP49-2 (a), recs-race), with "; Cinder can vote 2
  against" in the brackets when your castle rival would vote against it (owner Q-BH7-3 (a), fix-bh7); a rival with the votes but no
  streak yet "Closest rival: Aster (council 0/2, 3 votes (3 needed), next council turn 113)" — councils in a row, the
  nations voting for it now, the next council's turn ("… by the council of turn 113 (being counted)" / "the council of
  turn 113 is being counted" for the turn or so before that council's choice is in the record). A rival chosen once that holds
  enough votes ranks by that council's turn; with fewer votes it ranks by how far along it is. Rivals are ranked by the turn the judge would post (fix-loop52, loop-play52 nit-2: a rival's science that is learned this very turn read "about 1 turn" until its turn's orders, tied a council or castle reach of the next turn and lost the tie for ~4 s; and a castle reach of this turn outranked a science win the judge had already given the turn before). When a fixed turn (a castle reach, a council, the marker's hold) and a rival's science estimate are within 2 turns of each other, the estimate is named first — it may come sooner; nations on the same path at the same count and turns win together and are named together: "Race: Borealis + Ember (science 2/3) — about 27 turns to win" (nations named together take "they / their / them" in the English page's lines: "Race: Borealis + Ember (science 3/3) — their win is being confirmed", the chronicle's "Borealis + Ember won: they learned 3 techs first." — fix-en-their, #536; one nation keeps "it / its") (owner Q-LP50-1 (a), recs-race; loop-play50 game d named Cinder's council turn 153 for 26 turns while Borealis and Ember won by science at 151). A path that is already reached and only waits for the result reads "Race: Cinder (holds 3/3 flag
  castles) — its win is being confirmed". Once your own win is reached ("You: science 3/3, being confirmed") a rival is still
  named only if it reached its own win too, and its castles or its science only if they reached on the same turn as
  yours or before (the judge takes the earliest turn; a same turn ties) — fix-loop49, loop-play49 BREAK-3: your 3rd tech
  at 134 and Ember's castles at 135 named Ember with "its win is being confirmed" (in today's words "Race: Ember (holds
  3/3 flag castles) — its win is being confirmed"), and the result was your science
  alone. The other way round — a rival's 3rd tech on an earlier turn than yours — your half shows the count only, "You:
  science 3/3", with no "being confirmed": the rival wins alone (owner Q-LP63-1 (a), fix-lp63; loop-play63 k6: Ember's 3rd
  tech at 152, yours at 153 read "You: science 3/3, being confirmed", and the result was Ember alone). The same holds for
  ANY path: when any rival reached any goal (castles, science, great work, marker, council) on an earlier turn than you
  reached yours, your half shows the count only — the judge takes the earliest turn over all paths (owner Q-LP65-1 (a),
  fix-lp65; loop-play65 p6: Borealis's castles at 134, Fjordal's 3rd tech at 135 read "You: science 3/3, being
  confirmed", and the result was Borealis alone). Rivals that reached DIFFERENT paths on the same turn share the win and
  are named together, each with its own path: "Race: Borealis (holds 3/3 flag castles) + Ember (science 3/3) — their win
  is being confirmed" (owner Q-BH7-5 (a), fix-bh7). Once any rival has reached a goal (its turn now or before), your own
  half shows its count only, no "about N turns" — your countdown can no longer come true (owner Q-BH7-5 (c)). **Science is judged at the turn of the 3rd tech** (owner Q-VP436-1 (b), 2026-12-04): the judge compares learn
  turns, so only the nations whose 3rd tech came on the earliest turn win by science, and a tech learned on turn 135 is
  judged at 135 — even though the judgement of a turn runs about a turn later, it never counts a tech learned after the
  turn it judges, and a tech whose price fell only through another nation's learn of a later turn is not learned at the
  earlier turn (fix-474, verify-pr474 F-1: the catch-up settle prices a turn from the learns before it). A rival's 3rd
  tech on turn 151 no longer shares a win reached on turn 150 (it did before: fix-436, verify-pr436, 4 of 576 seeded
  games; fix-474 measured 240 of 3,072 seeded games whose winners this changes — player wins 65.4 % → 62.9 %).
  Your 3rd tech on 135 and Ember's castles on 135 are the same turn: a tie, both win, and the line names Ember "its win is
  being confirmed" (loop-play51 BREAK-1's game). A rival at its great-work goal (or with the marker held 65 turns, or
  chosen at 2 councils) stays named: those paths are judged by who is there when the judgement runs. The line reads the world's
  record alone, so a reload shows the same line. Your science: your techs'
  research played forward at your village's rate, all of it to your cheapest tech each turn, while the science nations
  learn at their own pace (36 turns a tech) and make each tech cheaper as they learn it, counted to the turn the judge
  posts (fix-loop52, loop-play52 nit-1: it was the cost left at today's prices, 45 turns too long at the start); this
  turn counts what your village will hold at its end, not only what it holds now, as if you contribute by each turn's end
  (fix-own-sci-remainder: it read 1 turn long in about half the looks; a player who contributes at random moments can
  now see it 1 turn early in about 1 look in 6); a tech
  a rival learns this turn makes yours cheaper from the next turn on, as the judge charges it, so your count holds on a
  rival's learn turn (fix-loop57, loop-play57 nit-1: it jumped about 10 turns for that one turn)
  ("You: science 1/3, about 40 turns"); your great work: its share, no turns; your
  council path: the same exact facts as a rival's, no turn estimate, with the next council's countdown ("You: council 1/2, 3 votes (3 needed), next council turn
  113 (in 12 turns)"; it counts as begun once the council has chosen you or a nation would vote for you now). "You: nothing started yet" (after you lost the marker or a council streak and have no other path: "You: marker lost at turn 120 (held 64/65)" — the turn the hold ended: the count you saw goes on for about 2 turns until the world judges the capture, so the held count is the one of that turn (fix-loop60, loop-play60 nit-3) — / "You: council streak lost (chosen 1/2)", and the start row stays hidden — owner Q-LP54-2 (b), recs-race) until you capture
  a castle, give science, deliver to your work, hold the marker or have a council vote; then the card's body also drops its line on where to
  begin. In the War it depends on your nation (measured 2026-12-29 for the War's rules, played by scripts, not by people). Aster, Cinder, Dunmar and
  Fjordal: "Your best path at the start: the great work. Build a Quarry and a Lumber camp first, then keep sending caravans. The test games
  it won took about 61 to 67 turns." Ember: "Your best path at the start: science. Learn 3 techs, and from turn 30 on keep all your troops in
  your own flag castle. The test games it won took about 73 turns." Borealis: "No path stands out for your nation. …", with exploration as one
  path that has won test games. Once Ember has given science, the sentence about turn 30 stays on the card until the announcement. The nation picker
  says the same path in one line before the start (not in a low window held sideways). On the older demo (`?classic=1`), whose rules are others: "Your best path at
  the start: the flag castles. In test games it is the fastest win for every nation (about 56 turns; Dunmar about 58);
  science takes about 90." (reports/paths-balance.md §1–2). Playing Ember there, that row says instead "Your fastest path: the flag
  castles (about 56 turns in test games). Aster races you there: in test games it wins by them about 73 turns after your
  first village (about turn N), before any other path can finish." (N = your first village's turn + 73), and the nation
  picker shows "Fastest path for this nation: the flag castles. Aster races you there: …" under Ember's doctrine while
  Ember is chosen or looked at (owner Q-I21-1 (b), recs-i21-ui, display only: in reports/paths-balance-4.md §B/§C Ember
  wins only by the flag castles; Aster, Ember's castle leader, wins by them at 73 in 39 of 40 games; 40 of 40 since fix-vpr524, the demo's Fjordal at × 1.0). On a phone held
  sideways that line is clamped to two lines, so there the picker says the shorter "Fastest path: the flag castles. In test
  games Aster wins by them in about 73 turns, before any other path can finish." (owner Q-FLP66-1 (a), fix-flp66; the goal
  card after Join keeps the long line). With no rival on any path yet the line is your own part alone.
  It is an estimate: "about". A rival still short of its last tech is always at least "about 1 turn" away, never "its win is
  being confirmed"; once your own win is reached (it is being confirmed) the line names a rival only if its win is reached
  too (fix-loop48, loop-play48 BREAK-2). On a phone held sideways (after "Continue sideways anyway") the card stands in the
  map's strip under the top row, right of the map buttons (it still ends about 95 px short of the right edge, where the
  "World" button stood until infinite-zoomout), so its header and race line end above the
  resting sheet; the header is one row and the race line at most two lines there, and the card is lifted only if they
  would still reach the sheet, never over "Start over" or the other top-row buttons (fix-loop48, loop-play48 BREAK-1;
  fix-432b). That is the
  phone layout (759 px wide and narrower, e.g. 667x375). A wider phone held sideways (844x390, 852x393, 896x414) has the
  wide layout, with no sheet: there the card stands right of the left column, under "Start over", the turn dial and the
  map's lens row, showing its header and the race line ("Show" opens the rest). The Travelers and Relations buttons stand
  under it, and notices begin under it (fix-432b); with many notices up their column stops above the screen's foot and
  the tabs and scrolls inside, so they never go back over the card (fix-landscape-notice). On the phone layout held
  sideways (667x375) a notice appears under the card, over the top of the resting sheet (or of a half-open drawer, under its
  title and ×), never over the race line or "Show" (fix-landscape-notice, Q-FLN-1 (a)); a tall one (this turn's results
  in one card, two or more rows) is cut above the tabs and scrolls inside, its × at the top (fix-loop59). Sideways the race line is set in
  11 px, so that the longer lines fit the two lines (recs-lp48). On a screen 365 px high or less (740x360) the header is
  4 px shorter (the Show button 20 px high), so a two-line race line still ends above the sheet (fix-360h, Q-BHG-1 (a)).
- **Before you pick a nation** the card shows the pick sentence and the same "Win by ONE path …" line.
  The picker's note ends with "A game takes about 15–25 minutes." — not the join close ("Joining is open until turn
  756 (about 2 h 20 min left)"), which a newcomer read as the game's length (owner Q-LP64-2 (a), loop-play64 FT-1;
  `seasonterms.mjs` `deadlineLine`). A closed join is still said; the real world's pages keep the join line.
- **Each rival nation favours one path** (`NATION_PATHS`, by nation): Aster diplomacy (the world council), Borealis science, Cinder
  the great work, Dunmar exploration, Ember science, Fjordal the great work. No nation favours the flag castles; the castle **leader** (the nation two along
  from yours, §2a) marches every castle wave whatever path it favours. The other paths' rivals are listed in their
  own parts of the card.
- **The first win ends the game.** The world judges every path after each turn's battles. The earliest turn wins (for
  science: on the older demo, `?classic=1`, the turn each nation's 3rd tech came, owner Q-VP436-1 (b); in the War the turn it has held its own castle for 10).
  **A tie:** every path reached on that same turn counts and its nations all win together; if your nation is among
  them, the result is **your** win (as for the castles alone). One nation that reaches two paths on one turn wins by
  both. The council chooses one nation at a time, so two nations never win by diplomacy together (§2e); a council win
  can still fall on the same turn as another path's win, and then both count.
- **The result screen** says "Victory" or "Defeat", then the path: "Win path: Flag castles" (or "Science", "Economy",
  "Exploration", "Diplomacy"; two at once: "Win path: Flag castles + Economy"), then one sentence for each path named, and how long
  the game took ("Time: … (N turns, … on the demo clock)"). On a win it names the path(s) your nation reached; on a
  defeat, the winners' path(s). The sentences:
  - castles: "Your nation held 3 rival flag castles for 20 turns each." / "Cinder held 3 flag castles for 20 turns each
    before you did.";
  - science, in the War: "Your nation learned 3 techs and then held its own flag castle for 10 turns." / "Borealis learned 3 techs and then held its
    own flag castle for 10 turns." On the older demo (`?classic=1`): "Your nation was the first in the world to learn 3 techs." / "Borealis + Ember learned 3 techs before you
    did.";
  - economy: "Your nation was the first in the world to complete its great work." / "Fjordal completed its great work
    before you did.";
  - exploration: "Your nation was the first to hold the unexplored marker for 65 turns." / "Dunmar held the unexplored
    marker for 65 turns before you did." (recs-lp45-46, owner Q-FL46-1 (b): the card's rule is "hold it", and no village
    appears)
  - diplomacy: "The world council chose your nation, again and again: the other nations made you their leader." / "The
    world council chose Aster again and again: the other nations made it their leader."
  - a win you share (fix-loop43; the sentence on science is the older demo's, `?classic=1`: in the War the castles were held to the end on the same turn): the "first" sentence becomes "Your nation learned 3 techs on the same turn as
    Borealis + Ember: a shared win." (economy: "…completed its great work on the same turn as …", exploration:
    "…held the unexplored marker for 65 turns on the same turn as …", castles: "…for 20 turns each, on the same turn as …"), and a
    nation that won on another path the same turn is named after it: "Fjordal also won on the same turn (Economy)."
  - **Final standings** (recs-lp45-46, owner Q-LP46-2 (a)): every nation with its best path at the result's turn —
    a winner's the path it won by —, winners first, then the furthest along: "Fjordal — Great work: 100% built · won",
    "Dunmar — Flag castles: 2/3 held long (3 captured)", "Aster (you) — Science: 1/3 techs", "Borealis — World council: chosen 1/2 in a row", "Ember — no progress". (The
    other forms: "Exploration: held the marker 34/65 turns". A nation's council standing at the end is its councils in
    a row only; who would vote for whom is not counted after the result.)
- **After the result** (#373, #388; owner r0ze 2026-11-30 Q-LP38-1 (a), Q-V373-1 (a)):
  - "Play again" starts a new world at once. "Keep looking" closes the screen and leaves the finished world on the map.
    A reload shows the result screen again. With a keyboard, the screen opens with the focus on "Keep looking" (on a
    screen too short to show the "Victory / Defeat" headline and that button together — a phone held sideways, a small
    upright phone such as 320x568, any window where the two do not fit — on the headline instead, so the screen opens at its top: fix-lp83); Tab goes between its two buttons only (and "Join the real world" when it stands, §11), and Escape is "Keep looking" (a11y-audit). After a reload the focus comes there
    once the loading cover has gone — on a phone held sideways, once the turn-your-phone notice has gone too (fix-458).
    For its first 1.2 s the screen ignores Escape, Enter and Space (a key meant for the drawer that was open as the game
    was judged closed the Defeat screen at once; a pointer click is taken at once), and once it is closed the card offers
    "Show the result", which opens it again (fix-rwp, owner Q-RWP-1 (a)) — on its own line right under the card's header,
    where the race line stood until the result, so it is in sight in the folded card and on a sideways phone too
    (fix-lp77, LP77-1: in the card's body it was under the bottom sheet at 667×375 in English). While it stands the page
    writes no new "Turn N / A new turn" banner (the world ticks on behind it; fix-rwp, owner Q-RWP-6 (a)); one that was
    already up as the screen came is seen fading out for under a second.
  - The card keeps the result: its folded line is a "You lost — Play again" (or "You won — Play again") button, and
    every count stands as it was at the result (recs-lp45-46, owner Q-LP46-3 (a)). The card has no "The game is over …"
    line under the rule (game-over-trim, owner r0ze 2026-12-17 Q-V785-1 ★: the result dialog, this button and the prize
    boxes say the result; a war that ends on time keeps its "The match is over on time: …" line). On a PC and an upright phone the card's title ("Goal: win by any one path") then stands on its own line
    above that button and "Fold" / "Show": beside them it had under 120 px and broke into four rows (polish-vtp7,
    owner Q-VTP7-1 (b); a phone held sideways keeps its one-row header). The same holds before the result, where the
    counts beside the title ("Held long 0/3 · Techs 0/3 · Work 0% · …") left it 60–70 px in three or four rows: the title has its
    own line and the counts wrap under it beside "Fold" / "Show"; the flag left of the title keeps its full size
    (fix-goaltitle, owner Q-LP87-1 (a)).
    The castle part's rival lines and the race line are gone, and so are the science part's rival
    lines and the great work's rival bars (Q-F389M-1 (a)). The buttons that would still spend are gone too: no
    "Contribute N" in the science part and no "Send caravan" in the great-work part (#396; "Send caravan" is also hidden
    while your road is blocked).
  - Every count stands as it was at the result's turn (Q-LP46-3 (a)): the castles' hold timers and ✓, "Castles held
    long", and the map's flag labels. The castles' holders are shown as they are now.
  - The turn dial stops too: it shows the result's turn and "Game Over" (on a phone "Over") in place of the time left,
    and its ring no longer drains (fix-lp75, Q-LP75-4 (a)). The card that opens when you press the dial says the same
    ("Turn N · Game Over"). The world itself goes on: your village still fills its stores. From the result on a new
    turn passes quietly: no "A new turn" banner, no turn chime and no tick in its last 30 seconds — only the brass
    ripple on the map (fix-vpr604, owner Q-VPR604-1 (a)). The ripple still gives the map its own slight shake (about
    3 px; less with "Screen shake" at "Lighter", none at "Off", with "Motion effects" at
    "Reduced" or "Off", or with the system's reduced motion).
  - The goal card's war line says the same turn in place of "N turns left": "Practice war: the other 5 nations are all
    AI · Game over at turn 65/75" (an online war: "Online war · Game over at turn 65/75"; at time-up 75/75). Before, it
    said "0 turns left" beside the dial's "Turn 65/75 · Game Over". The dial's card lists nothing from after that turn:
    on the end turn itself it keeps that turn's orders and what happened, without the "Next turn" part; once the
    world has passed it, no list at all (goal-card-end-turn, owner Q-GCT-1 (a) / Q-GCT-2 / Q-GCT-3 (a)). The dial's card
    does the same in the classic demo (`?classic=1`) after its own result, whose dial already says "Turn N · Game Over";
    only the war line is the War's (small-fixes-1218, D-verify-pr795-2).
  - The guide's march and castle steps say "Defeat: the game is over" (or "Victory: …") with "Play again", and "While
    you wait" no longer suggests anything (no march, no Build or Train: see the "Looking ahead" line below, fix-lp84).
  - The one "next thing" prompt (the top strip's pill; on a phone the row under the village plate) reads only "Game Over
    · Play again": no "Guide n/6", no step, no "· N more", no steps button. The "To do this turn" tab is gone
    (fix-result-guide, owner Q-LP86-3 (a)). Its press starts a new game, like the result screen's "Play again".
  - The notices stop counting turns (fix-lp88, loop-play88 LP88-8; owner Q-FLP88-2 (a), r0ze 2026-12-10 22:33; the
    small "Turn N" mark on a single notice stays): after the result no "Summary" notice ("Turn N in brief: …") comes, and the card of your own results
    stands without its "This turn · Turn N" heading — its rows (an arrival, a clash with "View" and "Report") still
    come, as orders still go through. Before, "Turn 158 in brief" stood beside the dial's "Turn 152 · Game Over".
  - The goal warnings told before the end ("… wins in N turns unless you take one back", "under attack", "now holds 2
    of the 3 …") are closed: they leave the notice stack, and More → Notifications keeps them greyed. Success notices
    stay as they were.
  - The Exploration part stands as it was at the result's turn (fix-loop46): "At the end, Dunmar held the marker:
    34 / 65 turns." (the map's marker label shows the same count; when it was your host, "At the end, your host held
    the marker: N / 65 turns."; when nobody held it, "At the end, nobody held the marker."). Its march advice, its march buttons and "keep sending
    troops" are gone. The science part's last "You contributed …" line goes too.
  - **The whole card stands as the game was judged** (owner r0ze 2026-11-30 Q-LP40-5 (a); 2026-12-02 Q-VPR389-1 (a) and
    Q-V389B-1 yes): "Castles held long at the end (turn N): k / 3 (captured then: n)" with each castle's row at that
    turn; "Techs your nation knew at the end (turn N): k / 3"; "Your great work at the end (turn N): k% built"; and the
    marker part as in the line above (fix-loop46). No "Contribute", caravan, clear-road or raid button, and no rival science or great-work line (Q-F389M-1 (a), as the castles' rival lines). What changed
    afterwards is one line under the castles: "Since then: Dunmar took back Dunmar's castle (turn N); Borealis learned
    Masonry; Fjordal's great work reached 60%; Ember took the marker (turn N)." It is kept in the save, so a reload shows
    the same card. A march drafted at the result or after "Keep looking" trims nothing: on a phone and on a desktop
    whose right-hand rail is tight ("While you wait" standing), the ended line and every "at the end (turn N)" row stay,
    and on the desktop the card scrolls inside its room (fix-loop55, fix-desktop-judged; before the result a drafted march
    still hides the card's own, rival and rule lines there to make room).
  - The chronicle (More → Chronicle) gets a line for each castle held long ("✓") and an end line naming the path that won
    (Q-LP40-4 (b)): "Cinder won: it held 3 rival flag castles for 20 turns each.", "Dunmar won: it learned 3 techs
    first." (the older demo, `?classic=1`; in the War "Dunmar won: it learned 3 techs and then held its own flag castle for 10 turns."), "Fjordal won: it completed its great work first.", "Dunmar won: it held the unexplored marker for 65 turns
    first.", "Aster won: the world council chose it at 2 councils in a row." (each followed by "The game is over.");
    a tie gives one sentence per path (fix-council-text, #440).
  - The great-work part's "Your road is blocked: … Clear it with a stronger host, or wait." line and its "clear the
    road" button are gone (fix-loop47).
  - The result screen comes a few turns after the turn the win is reached. In those turns, once your own path is
    reached (your castles held long enough, 3 techs, your great work built, the marker held 65 turns, or your nation chosen at 2 councils in a row), no
    rival-race warning ("… wins in N turns unless you take one back", "…'s great work is 83% built", "the world council
    chose …") is told any more. Attacks on your own castles still are (fix-loop47).
  - "Looking ahead" (below) is gone from the "While you wait" panel: all of it, not only its science sentence (#414).
    Since fix-lp84 (Q-LP83-6 ★a) the whole panel says only "Victory: the game is over" (or "Defeat: …") and a "Play
    again" button: no timers and no "Things you can do" (Build, Train, Verify a real battle). No explanation line under
    the heading (game-over-trim, Q-V785-1 ★); orders still go through but change nothing. On a phone it is in the sheet at rest (no drawer open).
  - The council part stands as judged too (§2e, "After the result").
  - The rival nations stop: no more castle waves, contributions, caravans, expeditions, requests, aid or councils.
  - Orders are not refused: a march you seal is still sent.
- **Every path changed the demo's world.** A save from before a path was added starts a new world, with the one-line
  note in the nation picker (#279).

## 2a. Flag castles: take 3 rival castles and hold each for 20 turns

This is the real flag-keeps win condition of the continuous world, made smaller.

- **Flag castles.** There are 6, one per nation. Each stands on the tile nearest the centre of that nation's ring-1
  province. A pennant on the map marks each castle in its holder's colour, and carries the holder's
  sigil — circle, triangle, square, diamond, cross or hexagon, the shape on that nation's name plates and banners —
  where the gold star was, so the six nations read apart without colour; a castle nobody holds is grey with the star.
  The great work's site, the unexplored marker's pennant and a rival's caravan or aid dot carry the sigil too (your own
  dots keep ★); the flag in the goal card's header shows your nation's, and the one on the result screen the winning
  nation's — yours when you win. The colour squares of the goal card's "Flag castles" rows and of the result's "Final
  standings" carry the same sigil (a castle nobody holds keeps its plain grey square; fix-sigils, #690, owner Q-LP87-3 (a))
  (ux245-marks, #569, owner Q-UX245-1 (a); `demo/src/marksigil.mjs` `markSigil`). At the start each castle is guarded by 110
  troops of the village its nation has from the start.
- **Win.** Hold **3** flag castles of **other** nations, each for **20 turns** (4 minutes of real time). 3 is half of
  the 6 castles. Your own nation's castle never counts, even if you lose it and take it back. Each castle's 20 turns
  start when you take it. If another nation takes it from you, its timer starts again from zero the next time you
  take it.
- **Lose.** A rival nation reaches this goal first, or reaches another path first (§2). If you and a rival reach it
  on the same turn, you win.
- **How a castle changes hands.** Castle tiles are the only tiles that change hands by battle. After a turn's battles,
  if one nation's host is the only one left standing on a castle, that nation holds it. Leaving the castle does not
  give it up: you keep it until another nation's host is the lone survivor there.
- **The goal card** is in the bottom-left corner on a wide screen, with the notices just above it and the village sheet in that same corner. It is folded to one line on a phone; press "Show" to open it. On a phone it
  stays that one strip from Join to the result — the progress and "Show", the title dropped, the closest-rival line
  under it as one clipped line (tap it to read it whole; owner Q-PP-1 (a)) — so the map shows (owner r0ze 2026-12-11 Q-LP89-1 (a));
  "Show" or a tap on the progress opens the card, "Fold" folds it back to the strip, and at the result the title is back
  (in the War the folded card is its header row with the title, phone-goalcard-village, owner Q-VBOT-2 (a)). Right after
  you join the camera keeps your village between it and the sheet, until you press "Show" or touch the map; the notices
  (your village's "You now have … · View", the turn's
  summary) wait until you put the "First village" sheet away (owner r0ze 2026-12-10 Q-LP86-1 (a)). On a phone held
  sideways (667x375) the first look goes one step further: the "First village" sheet stays low — its handle and title
  row only — and the village bar is one row of buttons (icon and word; the figures and reasons come back later), so
  your village shows between the top row and the bar, and the notices wait for the whole first look. It ends at your
  first touch of the map or of the sheet's handle (Tab into the sheet ends it too); the sheet's ✕ puts the welcome away
  and leaves the bar at one row until then (fix-opening, #691, owner Q-FO-1 (a); `hud/drawer.mjs` `lowFirstLook`). Its first part,
  "Flag castles", shows:
  - "Castles held long: k / 3 (captured now: n)": k is what the win counts (castles of other nations you hold that have
    been held for 20 turns), n is every castle of another nation you hold now. The folded card's line says the same k:
    "Held long k/3" (also while a win is being confirmed: "Held long 3/3 ✓ Confirming… result next turn" — "this turn",
    "next turn" or "in N turns": the turn the world's judgement runs in; fix-rwp, owner Q-RWP-4 (a));
  - each castle: who holds it and its "n/20 turns" timer, or "held long ✓"; a castle you hold also says its defenders
    as the page last read them ("305 on guard");
  - your own castle: "your nation’s (not counted for the castle path)". If a rival takes it, the row says "held by rival (nation)
    (counts for (nation))" with that rival's timer: it counts toward the rival's win;
  - the rival leader: "Rival (nation): k/3", with "— wins in N turns if nothing changes" when its castles are enough
    (k counts the castles it holds now). Once the last of them is held long the line says "Rival (nation) has held 3 —
    the result comes in 2 turns" ("next turn", "this turn") until the result screen, about 3 turns later (the old "in a
    few turns" only when the world does not say its judgement's turn);
  - **In the War, a count longer than the war says words** (#773 vln-followups, #775 goal-countdown-words,
    leader-countdown-words; owner Q-VLN-4 (a), Q-V773-1 (a), Q-V775-1 (a); the words changed by r0ze 2026-12-27): when a
    rival's turns to a win are more than the turns the war has left (read from the same goal record, not the page's turn
    chip, which can run a few turns behind), it can no longer finish that way — but the ranking at turn 75 may still make
    it the winner by the same way. So the page says one of two things, on the card, its "Who is close to a win" strip, the
    top banner and the chronicle alike:
    - **"cannot win this way"**, only when it cannot come first by that way in the ranking either (`screens/demowar.mjs`
      `outOfReach`: the most it can still have there is less than what some nation has for certain). The card: "Rival
      Dunmar: 3/3 — cannot win this way", and its warnings drop "take one back"; the strip: "‼ Dunmar 3/3 · cannot win this
      way" (a dimmed badge); the banner: "Dunmar cannot win by the flag castles" with its progress ("3/3"); the
      chronicle: "Dunmar cannot win by the flag castles (3/3)".
    - **"may win in the final ranking"** otherwise. The card: "Rival Dunmar: 3/3 — may win in the final ranking", and its warning
      says why ("… The war ends before 20 turns are up; if nobody wins first, the nation furthest along then wins. Take a castle back."); the
      strip: "‼ Dunmar 3/3 · may win in the final ranking" (not dimmed); the banner: "Dunmar is closing in on a win by the flag
      castles (3/3)" / "may win in the final ranking"; the chronicle: "Dunmar came near to a win by the flag castles".

    In both cases the banner wears the amber "near" dress and a betrayal's banner comes before it; the next-step button does
    not raise "Dunmar is close to winning"; the map's toothed ring over the rival's castles stays but its turns-left disc is
    not drawn (no number, no "!"). A count equal to the turns left stays a number and keeps its push ("Stop the leader",
    the urgent next step). Your own "You win by … in N turns" follows the same rule. An AI's chat stamp "Stop the leader"
    over its flag (and in its Diplomacy card) reads "The leader is out of time" while every other nation about to win
    (in check) cannot win this way; one that still can keeps "Stop the leader" (ai-stamp-words, owner
    Q-LCW-2 (a): only the words — what the AI says and does is unchanged). Outside the War
    nothing changes. One castle short of the need, from turn 56 on (lane6): no hold that begins then ends before the war does, so the strip says "◆ Dunmar 2/3" (dimmed), not "near a win", and neither a notice nor the banner tells it;
  - "Next rival attack wave in N turns (rival hosts about 100; their leader about 120)" ("in 1 turn"; "this turn" when the
    wave is due now): the other nations' hosts of that wave and your rival leader's, which marches 20 % more (owner
    Q-BH7-2 (b), fix-bh7). Once both are at the 30,000 cap it reads "(about 30,000 troops a host)".

  More → Chronicle lists every flag castle that changes hands, by turn: "Borealis took Ember's castle", "Ember took back
  Ember's castle" (marked "(your nation)" when your nation took or lost it). The page writes these lines from what it
  sees while it is open: after a reload the chronicle has only the castles held by another nation at that moment.
  It also has a line for every castle held long ("Borealis held Aster's castle for 20 turns ✓ (it counts toward
  Borealis's win)", up to the result's turn) and, once the game has a result, the end: "Dunmar won: it held 3 rival flag
  castles for 20 turns each. The game is over." (owner r0ze 2026-11-30 Q-LP40-4 (b)).
  The chronicle (㉔-4) lists the newest turn first and can be filtered: **All / War / Growth**, each with its count
  (war: marches, opened seals, clashes, march results, camps, castles; growth: new land, newcomers, villages,
  explorations, techs learned and great-work caravans (§7); there is no Diplomacy filter because this world has no pacts). A line with a place is itself a button
  (pin + "View"): tap it and the map goes there and selects it — the castle's own tile for a castle line, the arrival
  tile for an opened seal, the origin tile for a departure, otherwise the province. A clash line keeps its "Report"
  beside it. A line without a place (a march's result) has no pin.

  While you are choosing where a host marches (Hosts → march a host), **every** castle has **"March here"**: a rival's
  castle, your own nation's castle while a rival holds it, and the castles you hold (to reinforce them). The order
  sheet's "Nearby destinations" lists the flag castles by name ("Dunmar's castle"), the ones you hold after the others
  and marked "reinforce" (Q-LP37-5 c): above the barbarian camps from the
  guide's "Take a flag castle" step on, below them before it. The barbarian camps your host beats even at the worst
  roll come first among the camps; every stronger camp says **"too strong"** (with the guide's troops, the camp in your
  village's own province comes first).
- **Warnings.** A notice over the map and a flash of the goal card tell you when a rival nation holds 2 of the 3
  castles it needs ("Warning: Cinder now holds 2 of the 3 flag castles it needs …"), when it holds all 3 ("… wins in N
  turns unless you take one back"), when a castle you already held is attacked and held ("Aster attacked your flag castle: Borealis's castle
  (turn N): it held, 305 left" — the attacker is who stood on the castle's tile in the clash (Q-LP40-3 (a)); the
  defenders left when the page has read the castle after that turn, else only "it held"; without a known attacker the
  line is "Your flag castle is under attack: …"; two at once: "Your flag castles are under attack: Borealis's castle by
  Aster (turn N: it held, …), …") and when you lose one ("You lost Dunmar's castle to Cinder
  (turn N) …"; your own nation's castle: "… It now counts for Cinder"). When your own nation's castle passes from one
  rival to another, that is told too: "Aster took Ember's castle, your nation's castle, from Dunmar (turn N). It now
  counts for Aster." (Q-LP39-2 a). When a rival that was told to win in N turns drops back below 3, a quiet notice (no
  flash) says its race stops: "Dunmar lost Aster's castle: its race to win stops (2/3)." (Q-LP39-3 a). The turn in a loss (and in a capture) is the
  turn the castle changed hands. The notice itself comes once the page has read that turn's battle, usually 1–2 turns
  later; until then the card still shows the castle as yours. (A battle is resolved two turns after its arrival turn: the
  march is sealed, revealed after its turn ends, and judged a turn later, when the reveal window and the seed are done —
  turn 143's at about a tenth into turn 145.) Meanwhile, once a rival host's arrival on a castle you count is revealed —
  one of the castles your reach turn depends on: the first 3 to be held long; an arrival on a 4th does not count (owner
  Q-BH7-6 (a), fix-bh7) —
  your half of the race line shows the count only — "You: hold 3/3 flag castles", no "about 1 turn" or "being
  confirmed" — until that turn is resolved (owner Q-FLP652-1 (a), fix-lp65-2; loop-play65 j3/p7: Ember reached
  Borealis's castle on 143, the line said "about 1 turn" on 144 and "being confirmed" on 145, then "2/3"). A reload in that window does not lose it: the page keeps
  the last goal state it told in the save, and the first look after the reload tells what changed since (once). Warnings of the same moment come as one notice, the most
  urgent first; on a phone (one notice at a time) a warning comes before the turn's own card.
  Taking a castle is not an attack on it: the turn you capture one, a plain notice says "You took Borealis's castle
  (turn N). Hold it for 20 turns and it counts toward your win." (your own nation's castle: "You took back …"), and the
  card does not flash.
  A host pushed off its tile is told with what it lost and with the rest that went home ("… 30 troops lost). It was
  pushed off the tile, and the other 112 went home"). A host that only fell back to a nearby tile of the same
  province keeps the plain line (it did not go home).
  **What you can do now** (owner Q-LP44-3 a): a rival-race warning (castles, the great work, a caravan taken, the
  marker) ends with your own state. With no host and no reserve to form one, it asks nothing you cannot do — it says the fact and the turns
  left, then "You have no host now: 200 troops can be trained by about turn N." (or "… your village can train 200 troops
  this turn.") and your own race on another path ("Your own race goes on: science 2/3 techs."). With troops in reserve:
  "You have 300 troops in reserve: form a host to answer."; with every host resting: "Your hosts can march again from
  turn N." (fix-loop45: a warning told the moment the turn changes, before your hosts have settled into the new turn, gets
  this line a moment later, in the same notice; if your hosts have not settled within 3 turns, or the game gets a result first, the line is not added); with a host ready to march, the warning is as before. Without a host, when your stores do not grow toward
  200 troops, the line is only "You have no host now."; a reserve counts from 100 troops and is said in whole hundreds;
  a caravan taken without a host to answer is said as a fact ("Your caravan was taken by Borealis (turn N).").
  The marker's half-way warning keeps its own words and gets the same tail. Until the page has read your own village
  (the first moments after joining), warnings have no tail (`demo/src/goalhud.mjs` `canWords`, `hud/outlook.mjs`
  `answerOf`).
- **While the guide runs, the panel and the village drawer repeat its step** (fix-lp85-advice, owner Q-LP85-2 ★a;
  loop-play85 LP85-13). Until the guide reaches 6/6 (or you close it with "Close the guide", or turn it off), "While you
  wait" keeps its timers but shows no "Looking ahead" and no "Things you can do": in their place it says the guide's
  current step — "Guide 1/6: First build", its sentence ("On the Village tab, put up your first building: a Farm or a
  Lumber camp.") and the same button as the top strip ("Open the build list"). The village drawer opens with the same
  step on top, and the card that does it stands first under the village's name with a gold edge: the build card for the
  first building, the troops card for Train and Form (also while the first building is under way, when the guide says to
  prepare troops). The march and castle steps move no card. After 6/6, or with the guide closed, the panel and the drawer
  are as described below. On a phone, the guide row under the village plate is unchanged (it can still show a "Looking
  ahead" button such as "Build: Mine (best tile)" while the guide says "Open the build list", owner Q-LP45-1 (a); asked
  again as Q-FLP85A-2).
- **Looking ahead** (owner Q-LP44-1 a; in the "While you wait" panel — which is not shown at all while nothing is
  being waited for, ui-trim-1217). Between orders the panel says what
  limits your next 200 troops (of the kind of your first host; Spearmen without one) and when: "Next 200 Spearmen: Food 81/120 · Ore 45/40 ✓ · Gold 155/20 ✓ — ready about turn 95."
  (no line while a host can march now; "— you can train them now." when every store already covers them; "not at your
  village's output now" when a short store does not grow), the
  building that brings it sooner when one is affordable and has a free place — a Farm for food, a Mine for ore ("Another
  Farm brings it to about turn 92 (Food +12 an hour)."), and what idle food, wood, stone or gold (300 or more, and not
  short for those troops) can pay for — the Farm, Mine and Library your stores pay for now (no Farm while food is idle),
  200 troops as a guard when food is idle and they can be trained now, and a caravan when one can leave now (no line
  when nothing can be paid for): "Idle in your village: Wood 630 · Stone 420. It can pay for: Farm, Mine, Library, a caravan to your great
  work." A science player's piled-up food (recs-lp45-46, owner Q-LP45-2 (a)): "Idle in your village: Food 816. It can
  pay for: Mine, Library, 200 Spearmen as a guard against a rival's castle win."
- **The lines act** (recs-lp45-46, owner Q-LP45-1 (a)): "Another Farm …" has a **Build: Farm** button; the idle line has
  one button per use (**Build: Mine**, **Build: Library**, **Train 200 Spearmen**, **Send a caravan**; in this demo the Build buttons add "(best tile)", §5a); the science line
  has **Contribute N** while the next tech is within reach now. They send the same orders as the village's own cards and
  the goal card. On a phone, while the guide row only says "Open the build list", it carries the first line with a
  Build or Train button instead ("Guide 5/6 · Build: Mine"). The line of your own path comes first: your next host when you have hosts, the science when you have none
  (fix-loop45). Display only: costs and rates are the village's own.
- **On a phone.**
  - Hold it upright. Held sideways (a short landscape touch screen), the demo shows "Please turn your phone upright";
    "Continue sideways anyway" closes it until you reload. Sideways, the nation picker shows the six banners in one row
    (no doctrine line on them, no intro paragraph), the whole win rule and a short confirm line beside its start button,
    all on one screen at 667x375 (fix-loop43); 365 px high or less (740x360) the win rule is a size smaller, so the
    banners keep their names in view (fix-360h, Q-VP495-1 (a)). While the notice stands, the keyboard stays on "Continue sideways anyway"
    (Tab reaches nothing hidden under it; a11y-audit).
  - **Notices during play are one line** (owner r0ze 2026-12-11 Q-LP89-1 (a)). From Join on (after the result too) a notice over
    the map — the turn's card too — is one line (its mark, its sentence ending in "…", its ×) and leaves by itself
    after about 4 seconds; **More → Notifications** keeps every one. Tap the line to see the whole card with its "View";
    a card you opened this way stays until you press ×. The line does not leave while a pointer rests on it, while
    the keyboard's focus is in it, or while notices wait for a march order; a screen reader hears its whole sentence once
    (the page's polite region), and with reduced motion it does not slide. Never shortened and never closed for you: the
    status of the order in hand, a refused order (it says what to press again), a read in progress. What the
    paragraphs below say about a notice's place and its 45 s holds for a whole card: one you tapped, and any notice before
    Join.
  - **Held sideways, the village bar is one row during play** (owner Q-LP89-1 (a)): Build, Train, Form … as icon and
    word, 44 px high; the figures and reasons are in each button's card. (At 844x390 and wider the wide layout is
    unchanged.)
  - Four follow-up answers of the owner (r0ze 2026-12-11 03:26, Q-PP-1..4 (a)): **the closest-rival line under the
    strip is one clipped line** ending in "…" — tap it to read it whole, tap again to clip it (with the card open it is
    whole, as before). Sideways, that line is the full text, the council's turns left included, still one clipped line
    ending in "…" (owner Q-R707-1 (a)); the tap shows the full text. **A warning with a deadline** ("your castle is under attack", "… wins in N turns", "an enemy may
    come", a village lost) is one line too but does not leave by itself; **sideways at rest the bottom plate is one
    row**, the village name and the guide row side by side; and **after the result** ("Keep looking") the one-line
    notices and the sideways one-row bars stay — only the goal card's header changes to the judged one.
  - With the goal card open, notices appear under it, and the open card is kept short enough that a notice still fits
    above the bottom plate (scroll inside the card for the rest). With the village or host drawer half open (upright,
    e.g. 390x844 or 375x667), a notice that does not fit between the card and the drawer appears under the card and under
    the drawer's title and ×, over the top of the drawer's content, for its 45 s or until you press ×: never over the
    card's race line or "Show"/"Fold"; the rest of the drawer still scrolls, a tall notice is cut above the tabs and
    scrolls inside, and nothing waits — an attack warning is not delayed (fix-lp59-upright, Q-LP59-1 (a)). The drawer opened to full height (its top near the top of the screen) is treated the same: a notice lies over its content, under its title and × (owner Q-BH7-4 (a), fix-bh7; before, a short one stayed hidden under the drawer). With a drawer open — upright, or sideways at
    667x375, 667x360, 740x360 — the drawer's content moves down under the notice, so a notice never covers the drawer's
    buttons (the Village card's "Build" among them): a band in the drawer's head colour lies under the notice and the
    content scrolls beneath it; a tall notice is cut so that one row of the drawer (about 45 px, one 44-px button) still shows, and scrolls inside;
    when the notice goes, the content moves back up (fix-lp66, loop-play66 BREAK-3). With the drawer closed (upright), notices that
    do not fit between the open card and the bottom plate (several warnings of one turn, a tall "This turn" card) begin
    under the card and are cut above the plate; scroll inside the notice for the rest. They never cover the race line or
    "Fold", and nothing waits (fix-vfl59, Q-VFL59-1 (a)). The same with the card folded: a tall notice begins under the
    folded card and never covers its header or "Show" (fix-vfl59v, Q-VFL59V-1 (a), owner 2026-12-05 01:27). While you are choosing where a host marches (the
    order sheet up), notices wait: they come back when the order is sent or cancelled (Q-LP37-5 a). Their 45 s on
    screen does not run while they wait, so a long choice loses none of them (Q-LP39-1 a). When more than 3 came while
    you chose, one line says so: "While you chose: N notices — More → Notifications" (Q-LP39-1 b).
  - A host's card → **March** lists **the nearest camps first** (owner r0ze 2026-12-11 Q-LP89-2 (a)): the two nearest (three on a window taller than 940 px with the phone layout),
    nearest first, each "Barbarian camp · 8 tiles away · 300 defending" with **"March here"** (camps farther than a
    march's 32 steps are not listed). Under them it keeps the castles behind one row, **"March on a flag castle (5) ›"**, so the map shows above
    the card (Q-LP36-1 a); press it to list them, with **"March here"** on each castle that you do not
    hold (your own nation's castle too, while a rival holds it), nearest first, each with its straight distance from the
    host ("Borealis's castle · 13 tiles away"); one press opens the march order with that castle as its destination,
    and the order then says the arrival turn. Pressing a tile on the map still works. While that March card stands, the
    host bar steps aside, the card is folded to its title row (its × leads back) and the castle row at the foot of the
    screen, and the goal card folds to its header, so the lit tiles show (owner r0ze 2026-11-30 Q-LP40-2 (a)).
  - **The march order** (fix-lp70, owner r0ze 2026-12-07 Q-LP70-1..3 (a)):
    - **One host of yours per province per turn.** In this demo only one of your hosts may arrive in a province in a
      turn. A second order for the same province and turn cannot be sealed: its seal button is off, the order says why,
      and its foot says "Another host of yours arrives in this province on turn 66. Only one may arrive per turn." with
      **"Arrive on turn 67"** (the next free turn; one press sets it). Before, the second host was sent, refused when its
      seal was opened, and came home with half its troops and no stamina, unsaid (loop-play70 BREAK-1).
    - **A flag castle out of sight gets an estimate.** The order counts the castle's garrison (the holder's hosts on the
      castle's tile, read from the castle's province) and says "Opposing 110 defending · Estimate (castle garrison)" and
      "Forecast (estimate) 171–175 troops left · Range over 12 tries against the castle garrison only". Other hosts that
      may stand there, and other arrivals, are not counted. Any other place out of sight still has no forecast.
    - **The doctrine's bonus.** The nation picker's line under the banners says each doctrine's numbers: Aster "+10 %
      damage with Brace, −5 % stone for walls", Cinder "+5 % damage on the arrival turn (+10.25 % with Assault)", Dunmar
      "+5 % damage with Flank", Ember "−25 % march time", Borealis and Fjordal "no bonus to the numbers" (on a phone, held
      sideways or upright, this line takes the place of the nation's one-line description, so the banners' names stay clear
      and the sheet does not grow; a desktop shows both). In the march
      order your nation's drilled stance carries a tag: "Doctrine +10 %" (Aster's Brace), "+10.25 %" (Cinder's Assault),
      "+5 %" (Dunmar's Flank).
  - Last, under the castles' row (owner Q-LP89-2 (a); it stood first, and a newcomer's first gold button sent the host
    24 tiles away), the March card lists **the unexplored marker** (recs-lp41-43, owner Q-LP42-4 a; Freeciv's goto
    list): "The unexplored marker · 23 tiles away" (or "Take the marker from Dunmar", "Reinforce the marker"; when it is
    two marches from your village, "· stop 1 of 1 on the way" and the press goes to that stop) with **"March here"**,
    one press like a castle's. It is not listed after the result.
- **Your character.** The large figure on the gold ring beside your village is your character, the village's lord.
  Pressing it selects the village (its hand bar, with the village's hosts), not the tile under its feet (Q-LP40-1 (a)).
  When it leads a host afield, pressing it selects that host. A rival nation's figure beside its village works the same
  way: pressing it selects that village (its card: "Hostile to your nation", its lord), not the bare tile (owner r0ze
  2026-12-02 Q-FL40-1 (a)).
- **Clash reports.** When other hosts of your nation fought in the same clash, your side reads "Fjordal (your nation,
  all its hosts) 680 → 616" with "of which your hosts: 300 → 236" under it; "Your losses" counts your own hosts.
- **The end by castles.** Once your nation holds all the castles the goal asks for long enough, the goal card says
  "All 3 held long ✓ Victory is being confirmed: the result comes next turn." ("in 2 turns", "this turn": the world judges
  the win after the turn is resolved, about 3 turns later, and the card counts down to that judgement's turn — fix-rwp,
  owner Q-RWP-4 (a)). The result screen and what follows it are in §2.

### The rival nations' castle waves

- **Grace.** For 28 turns after your first village no wave comes.
- **Waves.** Then a wave comes every 10 turns: turns 28, 38, 48 and so on after your village. Each wave's host has
  100 troops × 1.12 for every earlier wave (100, 112, 125, 140 …).
- **Borealis is one turn later** (owner Q-RI21-1 (d), 2026-12-05): in every game, Borealis marches on the same rhythm one
  turn after the others (turns 29, 39, 49 …; late waves too), as the leader or as the nation whose turn it is. The card's
  "Next rival attack wave in N turns (about M troops a host)" is your rival LEADER's own wave (owner Q-RB-1 (b),
  2026-12-05): when Borealis is your rival leader (you play Fjordal) it counts to Borealis's turn — on turn 38 it says
  "in 1 turn", the troops of Borealis's wave. With another leader it is the others' turn; when Borealis marches there
  as the nation whose turn it is, its host still comes a turn after the card's wave. The card gives both sizes of that
  wave: "rival hosts about 100; their leader about 120" (owner Q-BH7-2 (b), fix-bh7; before, it gave only the 100, while
  the leader's host marched with 120). (`DEMO_GOAL.waveDelay`; measured in reports/research-i21.md §B.1: Fjordal's science player
  then ties Borealis's castles at 91 and wins; Dunmar's great-work player loses to Fjordal's castles at 92.)
- **The rival leader** is the nation two along from yours. It marches every wave with 20 % more troops. It races you
  for castles. It takes back its own castle, stops a nation that has captured 2 or more castles (yours first), strengthens what it holds,
  and otherwise marches on the nearest castle it does not hold.
- **The other nations.** One more of the other nations marches each wave (they take turns). It takes its own castle back, or
  raids you: your castles first, otherwise your land. A raid on land only brings a host to fight yours. Land never
  changes hands by marching.
- **The village your own nation has from the start** sends no wave. Its 110 troops stand on your nation's castle.
- **Late escalation** (#325). The wave at turn 128 after your village is the last on the 10-turn rhythm; it is the
  first wave at or after turn 120. After it:
  - waves come every 5 turns (turns 133, 138 …);
  - each wave is 1.2 × the one before, up to 30,000 troops a host;
  - a wave host left at home marches again with the next wave;
  - the other rival nations stop taking their castles back from the leader.

  The card then says "The rival waves now come every 5 turns and grow faster each time." The goal itself does not change.
  Because of this every game ends, and a game that is still open at about turn 128 now usually ends with a rival nation winning
  (reports/verify-pr325.md; r0ze chose to keep it so on 2026-11-29: Q-V325-1 (a)).

## 2b. Science: be the first to learn 3 techs (#375)

This part is about the older demo (`?classic=1`). In the War a nation announces its science with the third tech, and then has to hold its own flag
castle for 10 turns to win: see the War's own rules at the top of §2.

The card's part "Science: be the first to learn 3 techs" lists the four techs, your village's science and the rivals
that favour science. The header shows "Techs k/3".

- **Rule.** Contribute your village's science to your nation's research. The first nation to know **3** of the 4 era-1
  techs (Agriculture, Masonry, Bronze Working, Roads) wins. This is world goal ② research (#232) compressed: a tech costs
  **60** science (the real world: 300), 20 % less for each other nation that already knows it (at most 3 nations, so at
  most −60 %; the nations that were the world's first to learn it on this very turn do not lower it). Research starts when you place
  your first village; science stored before that is cut to 0 for every nation.
- **How.** Your village makes 5 science a game hour, which is 5 every 6 turns ("Your village's science: N (+5 an hour;
  each Library adds 3)"); each **Library** (village → Build) adds 3 an hour. Each tech row has **"Contribute N"**: one
  press gives N science (what your village holds, up to what is left to pay). Contributed science does not come back.
  The card says what happened ("You contributed 7 science to Masonry. Your nation learned Masonry.").
- **Build a Library** (recs-lp41-43, owner Q-LP41-2 b). Until you contribute anything, the part shows a **"Build a
  Library (best tile)"** button that builds one on the best tile at once (§5a; owner Q-BI3-1 (a)); since ui-trim-1217
  it has no "How to start: …" sentence before it.
- **Waiting loses nothing** (owner Q-LP44-2 c). Science grows on its own, and one press gives all your village holds, so
  pressing every turn gains nothing; each other nation that learns a tech first makes it 20 % cheaper. The card no longer
  says so in a sentence (ui-trim-1217); "While you wait" → **Looking ahead** says
  when the next tech is in reach ("Science: 34 in your village (+1.8 a turn). Next tech (Masonry, 48 to go): about turn
  127. …"; "within reach now (one press of Contribute)" when your village already holds enough, "not at your village's
  output now" when it makes no science). Measured: one press a tech wins at turn ~85 with 3 presses, a press every turn at ~91 with 29
  (reports/paths-balance-2 §D, reports/paths-balance-4).
- **In this demo a tech only counts toward the win** (the goal card says this once, at its end, for every path:
  ui-trim-1217): its effect (food +10 %, build time −10 %, …) is not applied.
- **The rivals.** **Borealis and Ember favour science.** Each starts with one extra Library and, every turn, contributes
  its village's science (5 or more at a time) to the open tech with the least left to pay. Your own nation's village
  never does. The card lists them ("Rival Borealis (science): 2/3 techs") and warns when a rival knows 2 of the 3 techs
  ("Warning: Borealis knows 2 of the 3 techs it needs to win by science.") and at 3 ("… wins by science at the end of
  this turn."). The 2-of-3 warning ends with how to race it: "To race it: contribute science to the techs you still
  lack, or win first by another path." (owner Q-LP41-7 a).
- **Timing** (headless, `demo/goal-playtest.mjs`, the page's world with the castles, science, the great work and
  the marker; measured at main ef9fa734f, before the world council was added — §2e: with the council on, none of 720
  games of these paths ends differently). Left alone,
  Borealis and Ember learn their third tech **108 turns** (≈ 21 min) after your first village. A player who does
  nothing loses by science at 108 only as Aster or Borealis; as the other nations the castle leader wins first:
  Cinder's player at 92 turns, Dunmar's at 92, Ember's at 73, Fjordal's at 91 (Dunmar 105 and Fjordal 90 before
  Q-RI21-1 (d), Borealis's waves a turn later; re-measured on recs-balance).
- **The result screen** names the path (§2): "Victory · Win path: Science · Your nation was the first in the world to
  learn 3 techs." or "Defeat · Win path: Science · Borealis + Ember learned 3 techs before you did."

## 2c. The great work: be the first to complete it (economy, #382)

The card's part "Great work: be the first to complete it" shows your work's materials, your village's stock, your
caravans and the rivals' works. The header shows "Work N%".

- **Rule.** Every nation has one great-work site on the map in its nation's colour — foundations that rise to a stepped monument as it is
  built ("What you see" below) — with its share built ("42%"), in the province of its own flag castle. The work needs **700 wood, 525 stone and 175 gold** (design
  01 §4.3's 20,000 : 15,000 : 5,000, compressed; provisional). Materials reach the site **only by caravan**. The first
  nation whose site holds all of it wins. It starts when you place your first village.
- **How.** The card's **"Send caravan: … (N turns)"** loads up to 240 units from your village — the material the work
  lacks most (as a share of its cost) first, never more than the work still lacks after the caravans already on the
  road — and the caravan walks the shortest road to the site, 3 tiles a turn, in plain sight (a small cart in your
  colour with a ★ and a gold rim). At most 2 of your caravans are on the road at once. On arrival its whole cargo goes into the work.
  Lumber camps and Quarries (village → Build) make the materials. Until your first caravan, the part shows a **"Build a Lumber camp or
  Quarry"** button that opens your village's building cards (recs-lp41-43, owner Q-LP41-2 b; no "How to start: …"
  sentence since ui-trim-1217).
- **Raids.** A caravan that passes **within 1 tile of a rival host of 50 troops or more** is **taken**, unless a host
  of your own nation (50 or more) stands within 1 tile of that place too. A host on the march raids nothing. The
  raider's village keeps half of the cargo; the rest is lost. Taken cargo never counts for the work.
  - **Your caravans travel escorted** (econ-escort, owner r0ze 2026-12-08 Q-EL-1/2): a rival host of **under 200 troops**
    neither takes your caravans nor blocks or endangers your road; only one of 200 or more does. The card says so under the
    raid rule: "Caravans travel escorted: armies under 200 can't stop them". The rivals' 150-troop ambushes still march,
    but they no longer stop you. This is yours only: the AI nations' caravans are raided as before.
  - **Your road blocked**: the card says "Your road is blocked: a … host (N troops) stands on it. A caravan sent now is
    taken. …". While you compose a march, "March here: clear the road" sends it onto the blocker. "Send caravan" is not
    offered while the road is blocked (#396).
  - **Risky** (recs-lp41-43, owner Q-LP41-3 a): before it is blocked, the card says when a rival host can reach your road
    — an ambush marching on it, or a rival host of 50 troops or more standing within 3 tiles of it: "Risky: a Cinder host
    (150 troops) marches on your road, arriving turn 62; a Dunmar host (400 troops) stands near your road. A caravan
    passing next to a rival host is taken unless a host of yours stands there too." "Send caravan" stays: the line only
    warns. Display only.
  - **Raiding a rival**: the rival works and their roads are listed; while you compose a march, "March here: raid …'s
    road" sends it onto the middle of that road. Every caravan of that nation passing your host is taken (your village
    gets half).
  - **The rivals raid too**: once your work is half built, the rival village nearest the middle of your road marches a
    150-troop host onto it, at most once every 10 turns. A rival whose road you block sends no caravan into it; every
    10 turns at most it marches a host of 150 troops, or 1.5 × the blocker's troops if that is more, onto your blocker.
- **The rivals.** **Cinder and Fjordal favour the great work.** Each starts with one extra Quarry and puts the stock it had
  when the page opened (at most) plus half of its village's output into its work, so time spent reading the nations
  sheet gives it no head start (recs-lp41-43, owner Q-LP43-1 a). Warnings: a rival's work at 75 % and at 90 % ("Warning:
  Fjordal's great work is 75% built. …"), your caravan taken. A caravan your host takes is a success notice.
- **Timing** (headless, as above). A player who builds 2 Lumber camps and 2 Quarries, keeps 200 troops at home, sends
  caravans and clears blockers (strategy `economy`) wins by the great work in 85 turns as Borealis and 92 as Cinder (a
  tie with Ember's castles, so the result names both paths); as Aster, Dunmar, Ember and Fjordal science or the castles
  end the game first (108, 92, 73, 91). (Dunmar won at 102 before Q-RI21-1 (d): with Borealis a turn later, Dunmar's
  rival leader Fjordal takes the castles at 92 — accepted by the owner; research-i21 §B.1: Dunmar's great work 92 → 30 %.)
  Left alone, a great work is almost never finished before science or the castles end the game: in 240 idle games
  (seeds 1–40, recs-balance M3; 6 before Q-RI21-1 (d), reports/paths-balance-4) only Fjordal's work won first, at 101 in
  4 of them, as Aster and Borealis (this holds however long you read the nations sheet: the rivals' works start
  from what they held when the page opened).
- **The result screen** (§2): "Victory · Win path: Economy · Your nation was the first in the world to complete its
  great work." / "Defeat · Win path: Economy · Fjordal completed its great work before you did."
- **What you see** (path-economy, owner r0ze 2026-12-07 "more presentation per path, tile design included"; display only,
  `demo/src/economyfx.mjs`). A site shows how far it is built: **foundations** (under 25 %: a laid course and a pegged
  cord), **scaffolding** (25–59 %), **rising** (60–99 %: the top half-built, a hoist) and **complete** (the monument with a
  gold finial); your own is underlined in gold. On the ground under it a worked plinth and a ring fill with its share
  (yours gold, a rival's in its colour). Your road is drawn gold and dashed until a caravan goes; then the road ahead of
  every caravan: yours gold, a rival's thin and dotted in its colour (only the road ahead of a caravan you can see). A
  caravan has wheels under its load and walks the tiles of each turn in 1.6 s, raising dust. A delivery: a dust ring,
  coins and "+N%" over the site, and its % chip lights up; a new stage of yours: a caption ("Scaffolding up", "The walls
  rise") once the "+N%" has gone; a caravan taken: a red spark and the caption "Caravan taken" on its tile ("Caravan
  seized" for one your host took; not shown when that tile is off screen — the notice tells it), and at your great work
  a red flash and "−N goods" (the load lost). A work completed:
  light, coins and a short shake at the site, then — once the turn's own banner has cleared — "Great work complete"
  ("Fjordal: great work complete" for a rival); the result screen waits for that banner (about 5 s). Effects follow the
  settings: **Motion effects: Reduced** (or the system's reduced motion) shows the states and words at once, no travel,
  particles or shake; **Motion effects: Off** keeps only the words, the banner and the still tile states, and the result
  screen does not wait. With Off, once the game has a result no completion banner is shown (it stood full-width behind
  the result card, which says the same: fix-lp84b, LP84-8).
- **In this demo the great work only counts toward the win.** It changes nothing else.

## 2d. The unexplored marker: hold it 65 turns (exploration, #386)

The card's part "Exploration: hold the unexplored marker" says who holds the marker, how far it is and the last
claims. The header shows "Marker N/65" (your own hold).

- **Rule.** When you place your first village, ONE marker is posted at the edge of the world (ring 2, the demo map's
  rim): a tile in a province with no village and no flag castle, out of the sight of every village of every nation
  ("unexplored"). Its place is drawn on the map through the fog — a cairn with a pennant, grey with "?" while nobody
  holds it, its holder's colour and count ("12/65") while one does — but its land stays under the fog until a host of
  yours sees it. March a host of at least **100 troops** onto it: when your nation's hosts are the only ones standing
  there after a turn's battles, your nation **holds** it. Held **65 turns in a row**, you win.
  Leaving it, or losing the fight there, starts the count again. The notice names the turn the record says the hold
  ended — "No host of yours holds the unexplored marker any more (turn 117)." — so it comes before a rival's plant on the
  next turn, even when the page learns of it a turn or two later (owner Q-LP64-1 (a), loop-play64 nit-1); the "Marker N/65"
  count may run on those turns and then shows the turns held. (Design 01 §4.4: "the first nation to place a village
  in the marker's district"; the demo has one village a player, so a host that holds the tile stands for it.)
- **Where.** The marker is the rim tile whose walk from your village is nearest **24 steps** (one long march; a march
  is at most 32), whatever nation you play; among such tiles, the one whose distances from the nations differ least
  (the design's rule for a map with no centre). After a march a host cannot march again for about 28 turns (§3), so the marker is never
  two marches away from your village. The card says how far it is ("The marker is N steps from your village: one long
  march."); while you compose a march, **"March here: the marker"** sends the host onto it (when a rival holds it,
  "March here: take the marker from …"; while you hold it, "March here: reinforce the marker").
- **Contests.** Once you have held it 8 turns, a rival marches on it every 8 turns: Dunmar (it favours exploration), or
  the rival village nearest the marker when you are Dunmar, with three times the next castle wave's troops (at least
  100). Keep sending troops. Only your claim is contested this way.
  **Before it arrives** (recs-lp41-43, owner Q-LP43-2 a; as a castle's "under attack"): when a rival host sets out for
  the marker you hold, a warning says so once — "Warning: a Dunmar host (300 troops) marches on your marker, arriving
  turn 119. Your troops there: 420. Hosts → march a host, then "March here: reinforce the marker"." (the arrival turn
  once its last march is under way) — and the marker part keeps the line "A Dunmar host (300 troops) marches on the
  marker: arrives turn 119. Your troops there: 420." until it arrives.
- **The rivals.** **Dunmar favours exploration**: 50 turns after the marker is posted it sends a 300-troop expedition,
  and a new one every 20 turns while it has none on the way and does not hold the marker. Warnings: a rival plants a
  claim on the marker, a rival has held it half the time ("… it wins in N turns"), your host lost it, no host of yours
  holds it any more. Your own claim planted is a success notice.
- **Timing** (headless, as above). A player who builds, trains and sends every host to the marker (strategy
  `explore`) wins by exploration in **74 turns** with every nation, Ember's player at 73 in a tie with Aster's castles (seed 1;
  over 40 seeds, with the first order 0–15 turns late, the win comes at 81 [77–85], reports/paths-balance-4).
  Left alone, Dunmar's claim does not found before science or the castles end the game.
- **The result screen** (§2): "Victory · Win path: Exploration · Your nation was the first to hold the unexplored marker
  for 65 turns." / "Defeat · Win path: Exploration · Dunmar held the unexplored marker for 65 turns before you did."
- **In this demo the marker only counts toward the win.** It changes nothing else.

The castle player (strategy `active`) still wins by castles in 54 turns with every nation but Dunmar (55; 76 before fix-vpr524, when the demo's Fjordal hosts hit × 1.10 — owner Q-VPR524-1 (a): the demo now deals the program's × 1.0). The
numbers are one seed each, from `game({nation, strategy, world: 'page', science: true, economy: true, exploration: true})`
of `demo/goal-playtest.mjs` (strategies `idle`, `active`, `economy`, `explore`) — without `diplomacy: true`: they were
measured before the world council (§2e has the games with it).

## 2e. The world council: be chosen at 2 councils in a row (diplomacy, #392)

The fifth path: **be chosen by the other nations**. The card's lowest part is "Diplomacy: be chosen by the world
council"; the header shows "Council N/2" (your own councils in a row). Every number is `DEMO_DIPLOMACY` in
`screens/demodiplo.mjs`; who aids, votes and spends is `diploStep` / `diploVoteOf` / `diploSpend` in
`screens/liveworld.mjs`. (Owner decisions 2026-11-30 17:17, Q-DIP-1..8 as recommended, and 2026-12-02 12:04, every open
question as recommended: Q-DIP2-1..10, Q-VDIP-1..3, Q-FDIP-1..3, Q-V392B-1 (b), Q-V392B-2 (a); design
`reports/item21-diplomacy-design.md` option B with A and D. Prior art: Civ VI's World Congress and Diplomatic Favour,
Civ V's United Nations vote, Twilight Imperium's agenda phase.)

- **The council banner** (fix-rwp, owner Q-RWP-3 (a)): each council that chooses a nation shows a banner over the map for
  about 6 s (a click closes it): "Turn 93 · World council: your nation chosen (1/2) · Chosen once more at the next
  council (turn 123), you win." (a rival chosen: "…, Aster wins. Vote against it in the goal card, under Diplomacy (20 favour).") / "World council: Aster chosen (2/2) · Aster's diplomacy win is being confirmed." — also at the deciding council,
  whose result screen comes about 2 turns later (when both come in the same look, the banner stands above the dimmed
  screen, at the top). A council that chose nobody: on a desktop the effects layer shows its own short banner, "World
  council — nobody chosen (3 nations needed)", and the notice says what it counted (fix-rwp's banner does not tell it;
  `diplomacyfx.mjs` `councilBannerArgs`). **On a phone** it gets the same small banner as a chosen nation (below):
  "Turn 93 · World council: nobody chosen · A nation needs the votes of 3 nations." (a tie gives the tie's reason: "Tie,
  and the tied nations delivered equal aid." / "Tie: Aster lacked the votes of 3 nations."), and neither the effects
  layer's big banner (it stood over the goal card) nor the notice with the count is shown there — the goal card's council
  line keeps the count (fix-lp81, loop-play81 LP81-1; owner 07:30 item 16 = Q-LP77-2 ★a; `goalhud.mjs` `councilNobody`).
  **On a phone** (upright, or held sideways; fix-0730-ui, owner 07:30 12-09 item 16 = Q-LP77-2 ★a) the banner comes after
  the turn banner — 1.5 s after the council's choice is read, later while "Turn N / A new turn" is still up, 3.5 s at the
  most —, smaller, in the band under the dial, right of the map's two buttons (search, layers), which stay free (sideways: left of the dial, its foot on the goal card's top), so it stands
  neither on the open goal card nor on the turn banner; and the notice with the same words ("Warning: the world council
  chose Aster (1/2)…", "The world council chose your nation (1/2).") is not written there — the banner says it once (the
  card still flashes; the card's council line and "Race" line carry it afterwards). A desktop is as before: at once, in the
  middle of the map, with the notice. Code: `goalhud.mjs` `councilBand` / `councilWait` / `bannerSays`.
- **Rule.** The world council first meets **50 turns** after you place your first village, then every **30 turns**
  (turns 50, 80, 110 … after your village; Q-V392B-1 (b)). Every nation casts ONE vote for **another** nation (never
  itself) or abstains. A nation named by **at least 3 of the other five nations**, with the most votes of all, alone,
  is **chosen** (votes bought with favour count for "the most", but the 3 must be real votes of other nations).
  **A tie at the top** (owner Q-I21-2 (b), 2026-12-05) goes to the tied nation that has **delivered the most aid** since
  the start (to any nation) — and it is still chosen only with its 3 real votes; when the tied nations delivered the
  same aid (usually none), nobody is chosen. (It was "an equal top chooses nobody". measure-i21-2 variant (b): the
  scripted diplomat as Cinder 0 → 5 %, Dunmar 5 → 5 %; no game outside the council strategies changes, and no rival
  wins by the council: most council-50 ties are 2 real votes against 2, under the 3.) Chosen at **2 councils in a row**, it wins — so the earliest diplomacy win is turn 80, level
  with the marker's 81. A council that chooses another nation, or nobody, starts the count again.
  **Only one nation can win** by the council; the nations that voted for it win nothing.
  - The card's own rule is one line since ui-trim-1217: "Chosen by the world council 2 times in a row wins (it needs
    votes from at least 3 of the other five nations)." The line under it counts down: "Your favour: 12. Next
    council in 37 turns."
- **Your vote.** Under "Your vote" the card has one button per other nation ("Vote Cinder") and "Abstain". You abstain
  until you press one ("You abstain at the next council." / "At the next council you vote for Cinder."); the choice
  stays for the following councils until you change it. You cannot vote for your own nation. When your vote decides the pick as the votes stand
  now (with it that nation has the most votes — on a tie, the most aid delivered — and at least 3; without it, not), one more line says so: "Your vote is
  one of Cinder's 3 votes: without it Cinder is not chosen." and, for a nation chosen once already, "Chosen again at turn
  153, Cinder wins." (owner Q-LP50-2 (a), recs-race; favour votes are not known before the council and are not counted).
- **What each council counted** (owner Q-LP49-1 (a), recs-race). The card's last-events lines give each council's count:
  "Turn 123 council: you 2 votes (+2 bought, −2 against by Cinder) · Cinder 2 → nobody chosen (3 nations needed)" — your
  votes with the favour votes you bought and those cast against you (by whom), the other nation(s) with the most votes,
  and who was chosen. A council decided by the tie-break says so at the end: "Turn 123 council: you 4 votes · Aster 4 →
  your nation chosen (2/2) (tie: most aid delivered)" (owner Q-LP65-3 (a), fix-lp65). A tie that chose nobody gives the
  tie's reason: "→ nobody chosen (tie: equal aid)", or "(tie: Aster lacked 3 nations)" when the nation with the most aid
  had fewer than 3 nations' real votes (owner Q-BH7-7 (a), fix-bh7); "(3 nations needed)" is for a council with no tie. A council that chose nobody brings the same line as a notice, without its own "Turn 123" — the notice is stamped
  with its turn already: "Council: you 2 votes …" (fix-loop60, loop-play60 nit-1; one that chose a nation has its own
  notice), and when the council had chosen you and the next one does not: "Your council streak ended (0/2)."
- **Favour.** Earned only by deeds that cost you something and help another nation:
  - **Aid**: the other nations post requests under "Requests from other nations" — "Cinder needs 60 stone (22 turns
    left)." A request asks for 60–120 food, wood or stone and stays open 30 turns; a nation has one open request at a
    time and posts the next at the earliest 8 turns after the last. Your own nation's village posts none. "Send 60
    stone (6 turns)" sends an aid caravan from your village (the goods really leave it) to theirs: at most 120 units a
    caravan, never more than the request still lacks or your village holds, 3 tiles a turn, at most 2 of your aid
    caravans on the road at once ("Your aid caravans on the road: 1 / 2"). On the map an aid caravan is a small round
    marker in its sender's colour with a white rim (yours with a ★). Aid caravans cannot be raided. When it arrives you get
    favour: 6 units = 1, at most 15 from one nation between two councils ("Turn 71: your aid reached Cinder (60; +10
    favour)."). Aid counts **net** between two nations over the last 60 turns: at every council, favour from aid the
    other nation sent back is taken away again, so sending goods to and fro earns nothing (Q-VDIP-2 (a)).
  - **Peace**: two other nations that each lost **80 troops or more** to the other in the last 40 turns (a flag castle
    taken counts as 80) are at war: "Wars you can end — Aster and Cinder are at war." "Make peace: Aster – Cinder" makes
    a truce of 20 turns: the castle waves of each pass over the castles the other holds. If neither loses troops to the
    other before it ends, the truce holds: **+25 favour**, and both like you more (+8 each; "Turn 96: the truce Aster –
    Cinder held (+25 favour)."). A clash between them breaks it ("… was broken"): no favour. You keep one truce at a
    time, the same two nations can be reconciled again only 40 turns after the last time (counted from the
    truce's start), and you cannot mediate a war
    your own nation is in. (A nation that favours castles and is winning that war would refuse; no nation favours
    castles in this demo, so none refuses.)
    The button stands only while a press would make the truce (fix-loop49, loop-play49 BREAK-2); otherwise the war's
    row says why in its place: "You can make peace here once your own truce has ended." (also on the truce's last
    turn, "Truce …: 0 turns to go."), "They made a truce not long ago: you can make peace here again in 18 turns.", or
    "One of them is winning this war: it would refuse peace now." (this last one cannot come up while no nation favours
    castles). The card lists only wars between two other nations, never one your own nation is in.
  - At a council, **20 favour** buys one more vote for you or one vote against a rival, at most 2 a council in all
    ("+1 vote for you (20 favour)", "1 vote against Ember (20 favour)", "Spend nothing"). The "against" button names
    the nation the council chose last time, or else a rival that 3 or more nations would vote for now. What you set is
    spent at the next council; spent favour is gone. A spend you can no longer pay at the council is not made at all.
- **How the other nations vote: your standing.** Each nation votes for the nation it likes most, if it likes it
  enough: aid received from it (10 units = +1) and each kept truce it made for that nation (+8), minus troops lost to
  it (25 = −1) and flag castles it took (−12 each), over the last 60 turns. "Enough" is **+6**, and **+12** for a
  nation the council has already chosen at any earlier council; below that the voter turns to the nation it likes
  next, or abstains. **Your castle rival never votes for you**, however much you help it (Q-VDIP-1 (b); the card no
  longer says so in a sentence since ui-trim-1217). So you need 3 of the other four.
  Under "What the other nations think of you" the card lists each nation's standing and whom it would vote for if the
  council met now — "Cinder: +7 · would vote for you", "Dunmar: -3 · would vote for nobody" — and sums it up: "If the
  council met now, 2 of 5 nations would vote for you (3 needed)."
  **Nations you attack like you less** — −1 for every 25 troops they lose to you and −12 for each flag castle you take
  from them, counted over the last 60 turns; aid wins them back (owner Q-LP49-3 (a); the card no longer explains it in a sentence since ui-trim-1217). An attacked nation still votes for you once it likes you enough again (loop-play49:
  Aster at +20 after you took its castle), so the castles and the council pull against each other.
- **Chosen once.** "The council chose your nation last time (1/2). Chosen once more, you win." — or, for a rival, "The
  council chose Aster last time (1/2). Chosen once more, it wins." The last councils stay listed ("Turn 80: the council
  chose Aster." / "… chose nobody."). Notices: your nation chosen is a success notice ("The world council chose your
  nation (1/2)."); a rival chosen is a warning with the card's flash ("Warning: the world council chose Aster (1/2).
  Chosen once more at the next council (turn 123), it wins. Win its voters over, or vote against it in the goal card, under Diplomacy (it takes 20 favour)."; at 2/2: "Aster's diplomacy win is being confirmed."). It has no "what you can do now" tail (that
  tail is for the warnings that ask for troops, §2a); when your own council count stands at 1/2, the tails of the other
  warnings name it ("Your own race goes on: council 1/2.").
- **In the race line** (§2) the council gives exact facts and never a turn estimate: "Race: Aster (council 1/2) — wins if
  chosen at turn 113 (in 21 turns)"; yours "You: council 1/2, 3 votes (3 needed), next council turn 113 (in 12 turns)"
  (owner Q-LP49-2 (a), recs-race). When your castle rival's favour pays for votes against the nation on that line and
  the council would spend them on it as the votes stand now, the brackets say so: "You: council 0/2, 3 votes (3 needed;
  Cinder can vote 2 against), next council turn 123 (this turn)" (owner Q-LP62-1 (b), fix-lp62; loop-play62 s3 read
  "3 votes (3 needed) … (this turn)" twice and was not chosen: "you 1 vote (−2 against by Cinder)"). The number is the
  world's own pick (`screens/liveworld.mjs` diploCounter, what the council then spends; at most 2, 20 favour each) and
  is "can", never taken off the count: the votes can still move before the council, and you can answer it with votes
  of your own or one more nation.
  On a phone held sideways (the sheet layout — 667x375, 667x360, 740x360 — where the race line has two lines) the
  council is said in short words that always keep the turns left: "You: council 1/2 · votes 2/3 (Fjordal −2) · next turn
  123 (in 10)" (Japanese 「あなた：会議 1/2・票2/3（フィヨルダル反対2）・次 t123（あと10）」; this turn "(this turn)", a council
  being counted "· turn 122 counting"); upright and the goal card's council part keep the long words (owner Q-LP69-1 (a),
  fix-lp69; loop-play69 saw the long Japanese line need three lines, its 「（あと10ターン）」 cut; the English one was cut
  too with CI's Linux fonts).
- **The other nations.** **Aster favours diplomacy** (`screens/demowin.mjs`): from **50 turns** after the start
  (Q-FDIP-1 (c)) it sends aid every 5 turns, to the nation that likes it least first, and at each council where at
  least one nation votes for it, it buys as many votes for itself as its favour pays (at most 2). Your castle rival
  (two nations along from yours) **contests** from the start: every 6 turns it sends aid, but only to requests of
  nations that would vote for you now, and at each council it spends its favour on votes against the nation the
  council chose last time, or else the nation with the most votes when that is 2 or more (which can be you). When your
  castle rival is Aster itself (you play Ember), it does not contest your voters with aid — it aids as Aster does — and
  at a council it buys votes for itself; only when no nation votes for it does it counter-vote like any castle rival.
- **Timing (headless playtests: the paths-balance-2 harness and `demo/goal-playtest.mjs`; finish-392b, 2026-12-02).**
  - With the council on, **none of 720** games of the other paths (idle, castle rush, human-paced castles, science,
    great work, marker; 6 nations × 20 world seeds) ends differently: Aster is chosen at turn 80 in some, but the next
    council (110) comes after those games end. The castle rush still wins 116 of 120 at 56 (118 since fix-vpr524: Dunmar's castle rush, median 66 → 58 turns over 40 seeds), the marker (81), science (90)
    and Dunmar's great work are untouched. (At 40/30 Aster won 20 idle games at 100 and beat Dunmar's great work in 10.)
  - A player who sends aid to **every request** and offers every peace, and does nothing else, wins by diplomacy at 80 in
    **15 %** of games (7 % looking every 3 turns), nearly all as Aster; the scripted diplomat (it also builds and votes)
    wins **44 %** (34 %), all at 80, most often as Aster, Borealis or Fjordal. Aid on top of castle play: 30 % wins, none by
    diplomacy. The earliest diplomacy win in any game is turn 80.
  - `demo/goal-playtest.mjs`: the scripted diplomat wins at **80** as Aster, Borealis and Fjordal and loses as Cinder and
    Dunmar (science at 108) and Ember (Aster's castles at 73); with Aster aiding from the start in a castles-only world,
    Aster wins by the council at 80.
- **After the result** (Q-V392B-2 (a)) the council part stands as it was judged, like the rest of the card (#389): "Your
  nation at the end (turn N): chosen at k / 2 councils in a row; favour F.", the rival the council had chosen then ("At
  the end the council had chosen Aster (1/2)."), the last council lines; no standings of the
  nations, no requests, wars, vote or favour buttons. The world holds no council after the result, so the "Since then"
  line never gets a council line in this demo (the card would show "the world council chose X (turn T)"). A reload
  shows the same part (the save keeps it).
- **The result screen** names the path: "Victory · Win path: Diplomacy · The world council chose your nation, again
  and again: the other nations made you their leader." / "Defeat · Win path: Diplomacy · The world council chose Aster
  again and again: the other nations made it their leader."
- **In this demo the council only counts toward the win.** It changes nothing else, except that aid really leaves your
  village and reaches the other nation's.
- **Saves.** The council changed the demo's world: a save from before it starts a new world, with the one-line note
  in the nation picker (#279).

## 2f. The map changes each path leaves (#595, on by default since pmc-enable)

Owner r0ze 2026-12-08 07:02 asked that each path's actions leave a lasting, useful change on the map; 10:07 turned them
on by default with the highway at 1.5× (`screens/demomapchanges.mjs` `DEMO_MAP_CHANGES` holds every number;
`screens/demomapchanges-world.mjs` is the world side, `demo/src/maphud.mjs` draws placeholder marks over the map).
`frontier/?mapchanges=0` opens the demo without them (that page keeps its own save).

- **Science — learning quarter.** Every tile next to a nation's standing Library is a quarter tile of that nation. Each
  other building tile of the nation inside its quarter adds **1 science an hour** to its village (at most **6**). The
  Library is drawn one stage bigger per tech the nation knows ("Lib N"); the stage gives nothing more (`stageScience` 0).
- **Economy — highways and the wonder.** Each road tile a caravan arrived over (any nation's) counts one passage; after
  **4** passages it becomes a **highway**, where a caravan sent later walks **1.5× as fast** (a step costs 2/3). A finished
  great work stays on its site as a **wonder** tile and gives its nation **3 gold an hour**.
- **Exploration — finds.** The first claim any nation plants on the unexplored marker reveals **2 ruins** and **1 gold
  vein** on free tiles 2–3 tiles from it. A ruin is excavated once, by the first nation with a host of **50** troops or
  more alone on it after a turn: its village gets 120 wood, 120 stone, 40 gold and 20 science. A vein is held after **3
  turns in a row** of such a host on it and pays its holder **5 gold an hour**. The nation holding the marker counts as
  standing on every find within **3** tiles of it.
- **Diplomacy — trade posts.** A truce you mediate puts a **trade post** on the middle tile of the road between the two
  nations' villages; each of the two villages gets **3 gold an hour** while it stands. A new war between the pair razes it.
- No goal-card line names these yet; the map's marks are placeholders until the tile art exists.

## 3. The guide

The guide is "Guide n/6: …" (n counts the steps already done, so the last step reads 5/6). "First build" counts only once a building is
queued: a village by a lake makes 1 more food an hour at the start (41 instead of the Hamlet's 40), and that is not
read as a building (fix-lp83; before, such a village read "Guide 2/6" at the start). On a wide screen it is the
pill in the top bar; on a phone it is the row of the bottom plate. On a phone that row is hidden while the village's
hand bar (Build, Train, Form) is open; after an order you started from the guide's row (its Train, Form or Build), the
hand bar closes by itself, so the next step shows (Q-LP38-2 a). Its six steps:

1. **"Nation and village"**: press "Choose a nation", pick one and press "Join (nation)". When your first village stands, one notice says
   so: "You now have … · View" (ui-trim-1217: the order's own "Confirming your village…" / "Your village is placed" no
   longer stand above it in the demo). The pick screen says "Pick a
   nation to start. To win, hold 3 flag castles of other nations for 20 turns each, before a rival nation does.",
   followed by "Win by ONE path before any rival nation does: the flag castles, science, the great work, the
   unexplored marker, or the world council." Every screen size says both (on a 375 px phone they stand in the nations sheet; fix-loop41,
   loop-play41 BREAK-1). The guide's steps themselves lead to the castles only. On a phone held sideways a tap anywhere
   on a nation's banner picks it (fix-lp85, #677: before, the leader's figure and the confirm line at the sheet's foot
   took the tap — Aster could not be picked at 667x375). Looking at a banner (the pointer over it, the keyboard's focus,
   a tap's first touch) shows that nation's line over the foot of the banners without moving them, so a click on a
   banner's lower half picks it (fix-picker, #705: before, a longer line made the sheet grow and the banners rose from
   under the pointer — Ember's lower half could not be clicked at 1440x900). After you join, the camera comes to rest on your village at
   zoom 1.4 — 1.34 where the map is narrower than 1024 px (every phone, upright or sideways, and a tablet held upright),
   whatever the screen's pixel density (fix-opening, #691, owner Q-LP86-2 (a); for a short while a Retina screen got 1.34
   at any width) — where it was 1.15 and 1.1: a
   tile is about 107 px wide on a PC and 102 px on a phone, so buildings, trees and weather can be read (zoom-14, #674,
   owner Q-RMT-1 and Q-Z14-1 (a); `map/opening.mjs` `heroZoom`). The Home button uses the same zoom (it never zooms a closer view out).
2. **"First build"**: "On the Village tab, put up your first building: a Farm or a Lumber camp."
3. **"Train troops"**: "Balance food, ore and gold as you train your first troops."
4. **"Form a host"**: "Muster your reserve troops into a host. Once it is ready, you can move it on the map."

   While the new host forms, its card says so in plain words and in the card's normal colour, not as a red refusal:
   "Forming up: it can march once formed (in about 13:39, game time)." — or "Forming up: it can march once the world
   has formed it." — and, for a host whose earlier order is still on its way, "Waiting on the order already sent. Once
   it is done, the host takes a new order." (fix-lp86, #685, LP86-2; a real refusal, such as a cooldown, stays red).

   The guide's button opens the train and form cards set to enough troops to beat the nearest bandit camp even at the
   worst roll, rounded up to a hundred and never under 200 (owner r0ze 2026-11-29, Q-LP33-3). The camp is the one the
   march card would pick from that village (`hud/guide.mjs` `guideTroops`), so the figure is not the same for every
   nation, nor for every village of one nation. In loop-play84 (main dcb3656a5) Aster's Train and Form cards both opened
   at 300; in loop-play83 its Train card opened at 500 (why the two differ is not yet traced in the code).
   The cards still cap it at what your stores pay for and what your reserve holds. (Before: 200, which lost to the
   camp in a village's own province.)
5. **"Your first march to empty land"**: "Select a host, then choose an empty tile within reach or another nation's
   flag castle ("March here" on the goal card). Hold a castle you took, and it counts toward your
   win." The same step also explains the camps: "The tents on the map are barbarian camps, with their defenders:
   beat one for food, ore and gold (press a camp in sight to see its loot)."
6. **"Take a flag castle"** (#327): "March a host on another nation's flag castle and take it ("March here" on the goal
   card). Hold a castle you took, and it counts toward your win." The step is done while your nation
   holds a flag castle of another nation, and it comes back if you lose that castle and hold no other. Claiming a tile
   is no longer a guide step: "Claim a tile" stays on the village screen (§5). When every host you have must rest more
   than 5 turns before it can march (a camp fight costs stamina) and your stores pay for at least 200 troops, the step's
   button is "Train a new host for the castle" (the village's Train card, set to what the stores pay for), then "Form
   the new host for the castle"; otherwise "Choose land to march to" or "Check your host's readiness" (Q-LP36-2 (a)).

While step 6 is done and the list of steps is open, the guide shows "Next, the goal: the flag castles": "Take 3 flag castles
of other nations and hold each for 20 turns to win. The other nations want the same castles and will attack the castles you
capture. They also send hosts onto your land, but marching never takes land. The goal card shows the castles and their hold
times." Once you have closed the list, this card does not come; the goal card is there all the time.

Every march costs the host 74 stamina. Stamina comes back 1 a turn, up to 120, so the same host can march again only
after about 28 turns. The rival wave hosts start with full stamina. To defend a castle you hold, train and send a new host.

## 3a. Select, then command (㉔-1, #377)

Press your village or one of your hosts and its **action bar** replaces the dock at the bottom. The bar offers only
the orders that this thing can ever do here: a host at its village has no "Send home", a lone host has no "Next host",
and a village at the highest tier has no "Promote". An order that applies but cannot be given right now keeps its
button, disabled, with the reason in place (the host's stamina and the turn it is back, the province still resolving the
last turn, a march whose result is not collected yet). The march card says the first such reason in its foot too,
beside the seal button (fix-lp85, #677: for a second or two after each turn the seal was off with the reason only in
the scrolled list); a mouse press on the seal held across the card's redraw at a turn change is no longer lost. A host's march lights the tiles it can reach, each target
marked by a glyph as well as a colour. A tap on a tile it cannot reach is answered on the map by an ember ring with a
bar through it, so it reads without colour. On a wide screen (1,400 px and wider) with a drawer open, the map's tool
buttons stand above the village or host bar, as they do on narrower screens, so "Promote" no longer covers them
(fix-lp83, `frontier.css` `@media (min-width: 1400px)`; the "World" button it was about is gone since infinite-zoomout).

## 4. Bandit camps (#319)

A tent marker on the map is a **"Barbarian camp"**. The number on the tent is its defenders. The marker shows even under
the fog.

- **Where.** There is one camp in every ring-1 and ring-2 province (18 camps). Each stands on the passable tile farthest
  from every village site. In ring 1 a camp is at least 3 tiles from the province's centre, where the castle is. The
  map is the same every time.
- **Defenders.** 300 + 200 for each province the camp is away from your first village: 300, 500, 700, 900 or 1,100.
  Before you have a village, every camp has 700.
- **Fighting.** A camp fights like any battle of the game: march a host onto it. The other nations never march on a camp,
  and camps never leave their tile.
- **Loot.** Beat a camp and the winning host's village (your first village) gets, for each defender the camp had when the battle began, 0.3 food,
  0.1 ore and 0.05 gold. A camp of 300 gives 90 food, 30 ore and 15 gold.
  - Before you march, a camp's tile card (when the camp is in sight) says "Loot if beaten: N food · N ore · N gold".
  - After the battle, the report says "Loot: +N food · +N ore · +N gold".
  - What does not fit in a full store is left behind ("What did not fit in your village's full stores was left behind.").
- **Comeback.** 20 turns after a camp is beaten it comes back on the same tile, 20 % stronger each time (at most 1,500
  defenders). It comes back only once nobody stands on the tile and no march is heading there, so a host left on the
  tile keeps it away. The report says "From turn N, once nobody stands on its tile, the camp comes back stronger."
- **Is a camp worth it?** A camp is not on the way to the goal. Its loot is small next to a castle race: the castles'
  guards are 110 troops, and a camp costs the same 74 stamina as any march. loop-play32 found this. r0ze chose (a),
  stronger castle guards, "tuned by playtest" (Q-LP32-1); the playtests found no guard that keeps the game's length and
  win rates (reports/demo-design-batch.md), and r0ze chose to keep them at 110 (Q-DDB-1 = a1, 2026-11-29 16:33).

## 5. Your land

Land is the live game's single-tile claim (#306). Press **"Claim a tile"** on the village screen to make one tile of a
nearby province yours at once. The price is 10 ore plus 2 % for each tile you already own, and you can claim one tile a
turn. You can claim in provinces up to 3 away from your first village, from a province where you own a tile, or from a
province with a village of your nation. Every tile costs food upkeep from your first village each turn: 0.99 food a game
hour for each tile, plus 0.48 for each province beyond 3 from your first village. One turn is 10 game minutes. If the upkeep
cannot be paid you cannot claim more. 24 turns later your farthest tiles start being let go, one a turn. The village
card's land lines and the logistics horizon follow every claim. Only castle tiles change hands by battle.
In this demo (buildings on tiles, §5a) the claim in your first village's province takes the free tile **nearest to your
first village** outside the village's own land (ties: the lowest tile number), so each claim adds building land (owner
r0ze Q-LP66-2 (a)); the claim's cost preview names the tile.

**Small start** (owner r0ze 2026-12-10 11:15, `web/frontier/smallstart.mjs`). Your village starts with **one tile, its
own**: it is your only building land, and the village sees **1 tile round it** (7 tiles in all; it saw 4 round it, 61
tiles, before). The land grows by itself:
- **every building that is finished** (each copy of a Farm, Lumber camp, Quarry, Mine, Mint or Library, stacked ones
  too) gives you **one free tile next to your land**, the one nearest your village. Your **first** building gives the
  free neighbouring tile with the best ground for a Farm (grassland + wheat, then grassland, then plains);
- **every march that arrives** and stays gives one free tile: its destination when that is free and touches your land,
  else the tile of its way nearest the destination that does, else the free tile nearest your village;
- at most **3 free tiles a turn**, buildings and marches together (more that turn give nothing). They cost no ore but
  count as owned tiles: the food upkeep above and the next claim's ore (+2 % a tile) count them.
- A free tile is never a village site, a camp's tile, a flag castle, another nation's tile, or beyond the claim's 3
  provinces. While the upkeep is unpaid no free tile comes. Each tile you own sees 1 tile round it.
- **"Claim a tile"** is still there to take a tile you choose (10 ore + 2 %, 1 a turn) and is not limited by the 3.
- The other nations play by the same rule. A save from before this change starts a new game.

## 5a. Buildings on tiles (bld-impl-1, bld-impl-2, bld-impl-3)

Every building of your village (Farm, Lumber camp, Quarry, Mine, Mint, Library) stands **on a map tile you choose**
(owner r0ze 2026-12-05; design: [BUILDINGS-ON-TILES.md](BUILDINGS-ON-TILES.md), merged with #505).

- **Where the build list stands (wide screens).** With room round the village (a window of about 1440 × 900 or more)
  the bar's Build opens a fan of cards round the village, and moves the map first so the fan stays clear of the goal
  card, "While you wait", the drawer and the dial (fix-lp75, Q-LP75-1 (a)). On a smaller window (1366 × 768,
  1280 × 720) there is no room for the fan: the build card stands above the bar, right of "While you wait" and left of
  the drawer — narrower there, with four buildings a row (fix-vpr604, owner Q-VPR604-2 (a)).
- **Choose a building, then a tile.** Press a building on the build card (or the bar's Build fan). The map lights the tiles
  it may stand on in wheat gold, and the card lists them, best first ("North-east of the village · Grassland · Food +15").
  Tap or click a lit tile, or a row of the list, to build there. With the keyboard the arrows step from tile to tile
  (starting on the best one) and Enter builds; a screen reader hears each tile ("Tile 1 of 3: Grassland, north-east of
  the village. Farm here: Food +15/h. Best tile"). **Escape** (or **Cancel**) builds nothing and gives the build card back.
  On a phone (upright or sideways) the list is one row of tile chips beside **Cancel**, and the map frames the lit tiles
  between the notices and the goal card above and that row (owner Q-LP66-4 (a)). Sideways (a screen at most 500 px
  high) the Village bar folds away while you pick, the row stands right on the tab bar (on such a screen 760 px wide or more,
  e.g. 844 × 390, the tab bar folds away too), and the turn's notices wait
  until the pick ends (as while a march is composed); the lit tiles are framed between the row under the top bar (the
  demo tag and the goal card) and the chips. The bar comes back as soon as you pick a tile or press **Cancel** (owner
  Q-VPR531-1 (a)). A chip too long for the row takes two
  lines. The map's tag at the cursor's tile is short ("Grassland · Food +15 · Best"); the screen reader still hears the
  whole sentence.
- **One press builds, and a building stays where it is placed**: the list says so in one line, "A building cannot be
  moved once placed." (over the chips on an upright phone, beside them on a sideways one; owner Q-BLD3-2 (b)).
- **Where the number comes from** (owner Q-BLD3-3 (a)): each row whose tile adds something shows the sum, "Food +18
  (12 + 3 grassland + 3 wheat)", and so does the notice once building starts: "Started a Farm on a Grassland tile (Food
  +18/h = 12 + 3 grassland + 3 wheat)". A Mint or a Library beside other buildings shows "+ 2 from neighbours". A tile that
  adds nothing shows the number alone.
- **Each building's row on the village card** says where its next copy would go: "Best tile: Grassland +15/h", or
  **"No free tile"** in red. Its Build button stays: pressed then, it says why in a notice ("That did not work. Building
  has not started. No free tile left for Library. …", as the quick button does), and "While you wait" stops offering
  that building (owner Q-LP66-1 (a)). When every building slot is taken, each building's row says so instead: "Queue
  full (a slot frees in 1 h 24 min)" (owner Q-BLD3-1 (a)). The bar's Build fan says it in short on each building:
  "Best: Grassland +15" or "No free tile".
- **Which tile is "best"**: the most it makes there; on a tie, a tile where that building already stands (a stack);
  then the tile whose loss costs the other buildings least (for each other building with a bonus there: its bonus there
  minus its best bonus on any other tile; so a Quarry takes a spare Grassland before the village's only Forest); then
  the nearest. When the best tile makes the same as the next one and won only by being nearer, it says so:
  **"Best: nearest"** ("Best tile (nearest): Grassland +15/h"; owner Q-LP66-3 (a), Q-FLP66B-1 (a)).
- **Where:** the village's own tile (one kind of building there too, owner r0ze Q-BLD-I4 (c); it shows as an addition
  to the village picture) and your own tiles (§5: claimed or free) within 3 of the village. (Before small start,
  12-10, the village's worked radius was land too: 1 for a hamlet, 2 for a town and city, 3 for a stronghold.) Not on a tile another nation's territory
  owns (owner Q-BH7-8 (a), fix-bh7). Not on water, another village's site, a camp's tile (even after the camp is
  cleared: it comes back there; owner Q-BH7-10 (a)) or a flag castle; a mountain only for a Mine.
- **One kind to a tile.** A 2nd and 3rd copy of the same kind may go on the same tile (level 2 and 3, the picture
  grows); the 4th goes on another tile. A placed building never moves. A hamlet with few free tiles fills up: promote
  it or claim tiles nearby to make room.
- **The tile adds a little** to each copy on it: Farm on grassland +3 food an hour (12 → 15), on plains +2, on Wheat
  +3 more; Lumber camp on forest +3; Quarry on hills +2; Mine on hills or a mountain +2, on Iron +2 more. Any other
  allowed tile gives the base rate.
- **Neighbours help the Mint and the Library** (bld-impl-2, owner Q-BLD-6): a Mint makes +1 gold an hour for each
  neighbouring tile with a Mine or a Quarry, a Library +1 science for each neighbouring tile with any other building;
  at most +2, for every copy on the tile. A neighbour built later adds its +1 from the turn it is finished. The lens
  shows it ("Mint here: Gold +7/h"), and a tile beside a Mint or a Library says what it would add there
  ("(next door: Gold +1/h)").
- **Lakes help** (water rules, #630, owner Q-TW-1 (b); this demo only — the real world and local play do not have
  them): each **lake tile within 2 tiles of a village** gives that village **+1 food an hour, at most +3**; a **Farm on a
  tile next to a lake +2 food** an hour and a **Mint next to a lake +1 gold** an hour, for every copy on the tile. The
  Build list shows it in the sum ("Food +17 (12 + 3 grassland + 2 lake)"), a lake tile's card says it ("Lake: villages
  within 2 fish here, Food +1/h (up to +3). A Farm beside it Food +2, a Mint Gold +1"), and the goal card has a lakes
  line ("Your village has 3 lake tiles near it: food +3/h."). The other nations get the same. `frontier/?water=off`
  opens the demo without the water rules (that page keeps its own save; `?tilewater=off` only changes the water's
  pictures). Code: `fplots.mjs` `WATER_RULES` / `plotWaterBonus` / `villageFish`, `boot.mjs` `WATER_ON`.
- **Quick buttons build on the best tile at once**, and say so (owner Q-BLD3-4 (a)): the "While you wait" lines'
  **Build: Farm (best tile)** / **Build: Mine (best tile)** / **Build: Library (best tile)**, and the science part's
  **Build a Library (best tile)** (owner Q-BI3-1 (a)). (The village card's own **Build** opens the tile choice.)
- **At each turn's toll** every building tile of yours that is finished shows what it brought into your stores over the
  turn that just ended ("Food +3") for about a second (owner Q-BLD-9; fix-lp67, owner Q-LP67-2: the turn's real gain,
  not the hourly rate — six turns of a "+15/h" Farm say 3, 2, 3, 2, 3, 2, and never more than the store chip went up).
  On a phone (upright or sideways) they fold into **one caption at the village** with each resource's sum ("Food +3 ·
  Ore +1 · Gold +1"); on a larger screen too when two would touch, and always past six. A caption is never moved onto the
  top rows or the goal card: it stands over its tile, or under it, or — when the HUD leaves no room there (often on a
  phone held sideways, with the goal card and a notice up) — not at all. Not shown with reduced motion, nor at far
  zoom; a screen reader does not hear these captions.
- **Every other caption of the map follows the same rule** (fix-maplabels, owner Q-FLP67-3 (a)): "+61 tiles surveyed",
  a moment's caption ("Building finished", "Arrival", "Host formed"…), "Not sent", "Sending…",
  "Seal opened", "Possible attack", the village's name as it lands, "Recruits have entered the village", a promotion's
  line ("Your village's land has grown"), the sealed march's tag by its seal and a battle's loss numbers. Each stands over its tile (a tag: or under it); it is never moved
  aside onto the top rows, the goal card, a notice or toast, or the drawer. Where neither place is free it is not shown
  (often on a phone held sideways, where the goal card leaves a thin band of map; a battle's numbers there show only when
  the fight stands low enough). A caption that is up moves under its tile or goes when a notice comes over it or the map
  is panned under the HUD. Reduced motion shows them as before (no motion), with the same rule.
- **The map's own names keep clear of the goal card** (fix-fml1, owner Q-FML-1 (a)): a village's name plate, a host's
  pill, a build spot's tag and the guide's words are drawn on the map itself, under every card. They still slide up to
  96 px (your own village's plate: 150 px) out from under the top rows, a notice, the dock or the open drawer — and now
  out from under the goal card too (folded or shown), so a name is no longer cut in half by it. A name with no free
  place that near is left out until the map is moved (the pill of your own host is never left out: it stays where it is).
- **Your own village's name stays while you act on it; great-work marks and the first host's line make room**
  (fix-lp87, loop-play87 LP87-4/6/9): a moment's caption over your own village ("Farm built", "Host formed") stands
  above its name plate and no longer puts the plate away for those seconds (any other village's labels still make way).
  Each great-work site's mark with its "N%" slides in whole from a screen side and steps out from under the goal card,
  as the map's names do above, or is left out until the map is moved. A leader's line such as "Your first host stands"
  steps back while the "Turn N · A new turn" banner plays (about 1.6 s) and then returns, instead of both standing over
  the village at once; the time the banner hides it is given back, so it keeps its full time.
- **A leader's line keeps clear of the goal card in a narrow PC window** (fix-lp88, loop-play88 LP88-7): on a window
  760–1187 px wide a leader's line ("The first march", "Your first host stands") lay over the right half of the goal
  card and its "Fold" button (at 1000 × 800: x 240–760 over the card's 12–322). While the goal card stands, the line
  now takes the free width to the right of it, 12 px clear (1000 × 800 and 1024 × 768: x 334–854; narrower than 520 px
  below 866 px). From 1188 px wide it is in the middle as before (1280 × 800, 1440 × 900 unchanged); on a phone it
  stands at the sheet's head as before. At the turn the result is judged a standing line no longer gets the 1.9 s of
  the "A new turn" banner back, because that banner does not play there.
- **A battle you open from a notice is framed beside the goal card on a PC** (fix-fml1b, owner Q-VPR541-1 (a)): when
  you press "View" on a clash notice the camera flies to the fight. On a screen at least 760 px wide and 500 px high, with the goal card
  open and reaching down to the fight, the fight is now placed in the part of the map to the right of the card (12 px
  clear of it) instead of the middle of the map, and the title stands over it. So your side's final loss number
  ("−58 troops") and its result tag ("Bounced home") show at 1440 × 900 and 1280 × 800; before, they fell on the card's
  edge and were not drawn. The rule above is unchanged (a number is never moved aside). With the card folded nothing
  changes. Phones, upright or held sideways, are as before. In a narrow PC window (about 1024–1100 px wide) the goal
  card starts in its short form; if you open it by hand, a battle you view may sit partly under it, so fold the card
  to see the whole fight (owner Q-VPR542-1 (a)).
- Building copies cost and take as long as before (the n-th copy: ×1, ×1.5, ×3, ×5.5). **The other nations** place
  their buildings (a science nation's extra Library, an economy nation's extra Quarry) on their best tile by the same
  rule and get the same bonuses (owner Q-BLD-8). **Their buildings are drawn on their tiles** (owner Q-LP67-3) with the
  same tile art as yours, in their nation's roof colour, without your gold ring and slightly dimmed — only on tiles in
  sight now (the fog is unchanged; a village seen before shows its remembered picture without them). A building on a
  village's own tile is drawn as that village's annex. **Their village's card names them** while it is in sight:
  "Buildings: Library" / "Buildings: Quarry ×2, Library". The real world and local play keep today's automatic pictures.
- **Bigger building art** (village-bld-wire, owner r0ze 2026-12-08 20:15): each building is drawn big on its tile
  from the village-bld-art sprites (Blender, `art/buildings2/`), loaded after the page (not in the first-load script).
  Tier 1 → 2 → 3 adds structures and spreads to the hex edge; the village tile grows outskirts behind the village at
  1 / 3 / 5 / 7 finished buildings. The art carries no nation colour: a pennant in the owner's colour flies from it, and
  only your own have the gold ring. With Effects on (and no reduced motion) the windmill turns, chimneys smoke and lamps
  glow. A tile just below a village, camp, relic or waystone keeps its art low; a host on the tile keeps it smaller.
  Visual only (no rule or number changes). `?bld2=off` shows the old code-drawn pictures.

## 5b. What stands on the land is decoration (tile-props)

The map's land carries more than its terrain: great trees and groves of several kinds (oak, maple, ginkgo, cherry,
birch, poplar, pine), woods whose trees differ from region to region, crystals, ruins (an arch, a tower, a round
temple), a standing stone, a ring of standing stones, a spring basin, a travellers' camp with a striped pavilion, a
camp fire, a beast's den, boulders, crags, a fire vent by the mountains,
giant mushrooms and mushroom rings, berry thickets, sunflowers, pumpkins, bamboo, a bronze statue, a windmill, an
obelisk, an aqueduct, a totem pole, great bones, a split geode, a waterfall, a hot spring, market stalls, meadows in
flower, and on the water lilies, sea stacks and a shipwreck.

**All of it is decoration.** Nothing of it can be clicked, gives or costs anything, slows a march or changes a battle;
a ruin is not a site, a camp or a camp fire is not a bandit camp (those have a marker with a shield, §4), a crystal is not ore.
It is the same for every player, and it appears only on land you have surveyed. What stands on a tile is hidden while
a host stands there, while the tile is selected, where you build or work fields, under the page's markers, and on the
six tiles round your own village — so units, buildings and markers are never covered. The pictures themselves do not
move; the fire and smoke at a camp fire, a travellers' camp, a beast's den and a fire vent, and the glints on crystals,
are the ambient effects of §5c and follow the Motion effects setting as told there. `?tileprops=off` in the address
shows the map without the decoration.

No piece of decoration wears a nation's colour, so none of it can be taken for a nation's mark (owner r0ze 2026-12-09,
Q-LPT-3 (b), Q-DPR-1 (b)): each piece's main colour stays far from all six nation colours (CIELAB ΔE76 ≥ 20) — the
mushroom ring is pale blue, the giant mushrooms brown and cream, the ash land's leaves charred umber. The ring-shaped
pieces (the mushroom ring and the two rings of standing stones, which look like a flag castle's ring of flags) are not drawn within 1 tile of a castle
or a village. The rule, the colour of every piece and the test that holds them: [TILE-PROPS.md](TILE-PROPS.md)
"Colour rule". Code: `map/tileprops.mjs` `ringPropClear`, `TILE_PROP_RING_CLEAR`.

**At the fog's edge** a tall piece on land you have seen — a great tree, a mountain, a ruin — is cut at the edge of the
seen tiles, so it no longer stands out over the fog; on its own tile it shows as before (fix-lp85-fogclip, #679, owner
Q-LP85-3 (a); `map/sprites.mjs` `seenFence`). Rain and sand streaks still cross the edge. **Your leader's figure**
beside a village no longer takes a spot where a mountain two rows in front made it look as if it stood on the summit,
when another good spot is free (fix-lp85-leader, #682; `people/onboard.mjs` `characterSpot`, `screened`).

**Looks only you see** (item25-4, #556): your own village's card has a fold "Looks (only you can see these)" with three
slots — the village (lanterns, garland), your hosts (plume, pennon) and your name plate (gilt, laurel) — all free. They
are drawn on your own page only, kept in this browser and never sent: no other player, spectator or shared picture
shows them ([COSMETICS-OWNER-ONLY.md](COSMETICS-OWNER-ONLY.md); `fcosmetics.mjs` `COSMETICS`).

## 5c. How the land looks: regions, edges, path buildings, moving land (tiles-all, tile-fx)

Everything in this section is **look only**. No rule, number, kind of land, yield, march or battle reads any of it, and
the world's record is the same with every switch below on or off (`map/tileswitch.mjs`).

- **Regions (tile-art).** The rules know six kinds of land: grassland, plains, forest, hills, mountain and water. The
  demo draws each kind in more pictures than before, and in six climates: **temperate** (the first art), **sand**
  (palms, cacti, dunes), **snow** (snowy firs, floes on the water), **ash** (lava pools, dead trees, fire on a
  mountain's cap), **mist** (crystal clusters) and **swamp** (bog pools, reeds). A region is about nine tiles across,
  the width of a province. Land that touches water wears a coast picture of its own (a beach on grassland and plains;
  hills, woods, mountains and the water by the land have theirs too); in the sand, snow, ash and swamp regions the
  grassland and plains coasts have the region's own coast picture. The mist is grey-teal, and the ash's lava is drawn 30 % darker (owner 22:11). Woods and mountains are
  recoloured to their region. A tile's climate comes from its place on the map alone, so it is the same after every
  reload. **The climate changes nothing but the picture**: grassland that looks like sand is grassland — the same food,
  the same march, the same buildings may stand on it. Your own home province is always drawn temperate, whatever its
  place (owner r0ze 2026-12-08 22:11, Q-VPR608-1 (b)), and so is every tile within 2 tiles of any village of your own,
  in whatever province it lies (owner r0ze 2026-12-09 00:44, Q-VPR613-1 (b): a village on the edge of its province had
  lava one tile away); a player of another nation, and the spectator page, may see sand or ash there. Village fields wear their region
  (owner Q-VPR608-3 (b), #625): dark cold-grey earth with deep indigo crops on ash, plots along water channels on sand, stubble under snow
  on snow, paddies on swamp, pale grey-teal plots on mist; the woodcutter's yard, the quarry and the mine take the
  region's rock and earth colours. The mist fields are drawn in the same grey-teal as the mist ground, away from every
  nation's colour. The ash fields are not drawn red (owner r0ze 2026-12-09 07:32, Q-VTD-1 (b): their red was Aster's
  own colour): the picture's fire colours are first darkened 30 %, like the lava, and then drawn deep indigo, and its
  earth a dark cold grey — both away from every nation's colour, for red-green colour-blind eyes as well. The water
  has more pictures too (#629): deep open water, reefs and shoals by a sea's shore, lakes, ponds and river mouths, each
  region's own water (ice floes on snow, ash rafts on ash, duckweed pools on swamp, grey-teal lakes on mist, lagoons on
  sand), and on it a boat, a buoy, cattails, rocks, driftwood, lotus or swans; with the effects on, fish under the
  surface, glints and a buoy's lamp. Water stays water: only its picture changes. Fields on temperate land, in your
  home province and within 2 tiles of a village of your own stay the temperate pictures, and so do the village
  buildings everywhere. Zoomed out below the tile view, a region's ground is laid at half strength over the temperate
  green, so the world reads as nations rather than terrain; at the tile view each nation's colour is laid once more over
  region land, and the world view's village marks have a dark ring (owner r0ze 2026-12-09 07:30, Q-LPT-4 (b);
  `map/sprites.mjs` `BIOME_WORLD`).
- **Where kinds of land meet (tile-edges).** The stronger land (grassland < plains < forest < hills < mountain) runs a
  ragged band and small islands of its own ground into the weaker neighbour. Beside a wood stand undergrowth and
  saplings, at the foot of hills and mountains low mounds and stones, on the land side of a shore reeds and pebbles.
  None of it stands on a village's tile, across an edge a road or a river crosses, or in the middle of a tile, where
  hosts, buildings and markers stand. It is still ground art, so it is drawn at every Motion effects setting (owner
  Q-TE-2).
- **Buildings that follow the win paths (tile-paths).** Besides each path's own tile art (the library, the great
  work's site, the marker, the council; §2b–§2e), large buildings stand on the tiles round a nation's flag castle, its
  great-work site or the unexplored marker. More tiles fill and a new kind of building appears each time that nation
  reaches a further stage of the path. They are read from the same goal record the goal card shows:

  | Path | Where | Grows with | Buildings, in the order they appear |
  |---|---|---|---|
  | Science | round the nation's flag castle | techs learned (1–3) | observatory, academy, lab, great telescope, crystal site, orrery |
  | Economy | round its great-work site | the work's stage (foundations → complete) | farmland with a windmill, market, guild hall, mine, bank, harbour (only on a tile by water), caravanserai |
  | Exploration | round the unexplored marker | held; ⅓, ⅔ and all of the hold time | outpost, explorer camp, ruins, map stone, lighthouse, beacon tower, stone-head landmark |
  | Diplomacy | round the nation's flag castle | favour earned or aid sent; chosen by the council; a streak or a truce it mediated | embassy, treaty stone, council grounds, festival grounds, peace monument |
  | Diplomacy (a truce) | at both castles and midway between them | while the truce is on | the partner nation's embassy flags; a friendship gate |
  | Conquest | round a captured castle | just taken; held long; an arrival revealed | siege camp, war banners, scorched field; ruined walls, stone fort |
  | Conquest | round the captor's own castle | castles captured (1–4) | watchtower, war banners, fort, victory monument |

  At most six tiles round a place are filled (four round a conquest place), ring 1 first. A building never stands on a
  castle, a work site, the marker, a village, water, a mountain or a live bandit camp's tile, and the decoration of §5b
  never stands on a tile with path art. These buildings cannot be pressed and give nothing: the path's progress is what
  the goal card says. On land you have not surveyed (the chart) they are drawn in the chart's sepia ink — a faint
  outline, no colour, no shadow — so a red tent there cannot be taken for an Aster army; on surveyed land a conquest
  look's banners, tents and roofs wear the colour of the nation holding that castle (owner r0ze 2026-12-09 07:30,
  Q-LPT-1 (b); `map/pathink.mjs`).
- **The land moves a little (tile-fx).** At the near view the land has small ambient effects: lava that glows and
  throws embers and a crater's smoke on ash land; drifting mist and crystal glints on mist land; marsh haze and
  fireflies on swamp; falling snow; wind streaks on sand; rings opening on ponds; birds wheeling over some woods; a
  wisp of cloud on some mountains; fire and smoke at bandit camps and at the camp fire, travellers' camp, beast's den
  and fire vent of §5b; and the path buildings lit — a library's or lab's lamp, an observatory's beacon and ray, the
  turning beam of the marker and the lighthouse, pennants on a finished great work, a market and an embassy, torches at
  a council, a fort and a watchtower, fire at a siege camp. No sound comes with any of them.
  - **Only land in sight moves** (owner Q-TFX-1 (a)): a tile in one of your villages' or hosts' sight now. Land you
    surveyed earlier but cannot see now, clouded land and unopened land stand still.
  - **Settings.** "Motion effects" under More: **Standard** shows everything; **Reduced** (or the system's reduced
    motion) keeps only the still glows — lava, fires, lamps, torches — with nothing that travels or flickers; **Off**
    shows none of it.
  - They show only while the map is near enough (a hex about 30 screen pixels or more from its centre to a corner: the
    normal zoom of a desktop and of a phone), not at the far view, and not while the page's tab is hidden.
  - On a slow device the page draws them on fewer tiles (half, a quarter, an eighth, then none for a while) and brings
    them back when frames are quick again.
- **The sea and the river (demo-sea, #631, owner Q-TW-2 (b)).** Past the edge of the open land the map shows a sea
  instead of bare paper: deep water away from the shore, reefs and shoals along it. The reefs and shoals lie in the
  first ring of the map that is not open, where there is no province, nothing to claim and nowhere to march; past them
  the water goes on without an end in every direction (infinite-map, #675, owner r0ze 2026-12-10). The map has no edge
  any more: no sheet of paper with a frame and a compass rose, no table under it. You can drag the picture out over the
  water until the land still fills about 40 % of it, and no further; the Home button (H) brings you
  back from anywhere. The round minimap has no rim either: the sea fills its face. The far sea is painted from the
  place alone — the same on every load, for every player — and shows nothing of land you have not seen
  (`map/surround.mjs`, `map/camera.mjs` `SEA_SHARE`). One river of 8 tiles runs
  across Borealis's side of the map (province (0, 2)), from between two hills to the coast, and ends in a delta. The
  river is drawn on land tiles, and they stay land: the same food, march and buildings. `?tilesea=off` takes both
  away. Code: `demo/src/tilesea-start.mjs` (`DEMO_RIVER`), `map/tilesea.mjs`.
- **The camera stays over the battlefield, and the world has no edge (infinite-zoomout, owner r0ze 2026-12-13,
  Civ 7 style).** The farthest you can zoom out shows a region of the battlefield that fills the whole screen — never
  the whole map in one frame (at most 60 % of the six nations' land along the screen's tighter side: zoom ≈ 0.85 on a
  1440×900 desktop, ≈ 0.6 on a 390×844 phone, ≈ 0.39 on a phone held sideways). You cannot pan out into empty space: at most a fifth of the picture may lie past the battlefield's
  edge. The "World" button is gone; the round minimap at the bottom right is the overview (a press on it moves the map
  there), and M now zooms out as far as the camera goes. The words follow (chart-wording, owner Q-DM1217-1 (a)): the
  March card's far way reads "Zoom out to choose" (it zooms out as far as the camera goes; it said "Choose on the world
  chart"), and the map's spoken name says "M zooms out as far as it goes". The local and devnet pages keep their World
  button, M and "Choose on the world chart" unchanged. Past the open land the sea goes on without end, drawn as
  uncharted sea in the same paper tone as the land you have not seen, with the chart's waves in brown ink and a faint
  hex grid that carries on from the land's grid, so no edge of the world shows anywhere. The demo's band of sea next
  to the coast fades into it from the coast outwards, by different amounts in different places (the same on every
  load). No province border is drawn out at sea. Sea you have seen is still painted blue water. Rules, fog and saves
  are unchanged; nothing hidden is shown. Code: `map/camera.mjs` (`REGION`), `demo/src/camera-start.mjs`,
  `map/surround.mjs` (`SURROUND`, `LATTICE`), `map/tilesea.mjs` (`SEA_VEIL`).
- **Shores are the same on every load** (fix-reeds #652, fix-foam). The reeds and pebbles along a shore and the tint of
  a body of water depend only on where the coast is, so two loads of the page, and two players, see the same shore.
  Code: `map/tileedges.mjs` `paintShoreDress`, `map/groundblend.mjs` `waterBody`.
- **Weather (tile-weather, #634).** At the near view the sky does something over each region: showers of rain come and
  go over temperate land, snow falls on snow land, ash and embers drift over ash land, gusts of sand cross the sand
  (a light sand tint that fades in and out along each streak: fix-lp85, #677; before, near-white streaks that popped),
  and banks of mist roll over mist land and swamp. Where the weather is follows one slow pattern over the whole world
  that drifts east a little each turn (a shower crosses a place in about 8 turns); the same turn gives the same weather
  on the same tile on every screen.
  - It falls only on land in sight now. A tile with a village, a camp or a path building, the tiles your village's
    buildings stand on (owner Q-VPR634-1 (b)) and the selected tile get none. It is drawn under hosts, flags, markers,
    the selection ring and every label, so it never hides them. It never slows a march or changes anything, and has no
    sound.
  - **Settings.** "Motion effects" **Standard**: all of it; **Reduced** (or the system's reduced motion): only the still
    mist banks, no rain or snow; **Off**: none. Like the ambient effects it shows only at the near view (a hex about
    30 screen pixels from its centre to a corner) and not while the tab is hidden, and it thins itself on a slow device.
    `?tileweather=off` takes it away. Code: `map/tileweather.mjs` (`weatherAt`, `TILEWEATHER_MIN_R`, `FIELD_DRIFT`).
- **Big buildings over 2 or 3 hexes (multitile-bld, #649; on by default in this demo, owner r0ze 2026-12-09 11:01,
  Q-MTB-5 (b)).** Three headline buildings of the win paths are drawn as one large picture over several hexes: a
  complete great work over 3, the council's hall and the science observatory over 2. Only the picture spreads: for
  every rule, number and the goal record the building is still on its one tile.
  - It spreads only when its own tile is surveyed land, and only onto free neighbours: surveyed land with nothing
    standing on it (no village, camp, relic, waystone, other path building, river or village building), grassland,
    plains, forest or hills (not water or a mountain), and not next to one of your own villages. Otherwise it is the one-hex picture as before: the building never moves or
    disappears. So even your own nation's observatory beside your flag castle stays one hex while you have not
    surveyed the land round it (loop-play82 LP82-1; Q-LP82-1 is with r0ze).
  - While a host or the selected tile is on one of its hexes it is drawn at half strength; hosts, the selection ring,
    plates and pins are always drawn over it, and the trees and rocks of the tiles in front stand in front of it. Not
    at the far view. Its pictures are fetched after the page starts.
  - `?bigbld=off` (or `?tiles=off`) shows the one-hex pictures. Code: `map/bigbld.mjs` (`BIG_ART`, `BIG_SHAPES`,
    `BIG_FADE`), `map/sprites.mjs` (the `free` / `shown` tests), `demo/src/bigbld-hud.mjs`.
- **Bigger buildings on your tiles** (village-bld, §5a "Bigger building art"): the Farm, Lumber camp, Quarry, Mine,
  Mint and Library drawn large on their tiles, more of each with tier 1 → 2 → 3. `?bld2=off` shows the earlier
  code-drawn pictures.
- **Your buildings at work** (buildings-on-tiles, owner r0ze 2026-12-14): each of your own buildings shows on its tile
  that it is working. A Farm's crop rows ripple in the wind and its hands hoe along them (one at tier 1, two at tier 2,
  three at tier 3); a Lumber camp's woodcutter swings an axe and chips fly (a carrier takes logs off from tier 2); a
  Quarry's mason strikes with a pick in a puff of dust (a spoil cart from tier 2); a Mine's cart rolls out of the
  entrance and back (a miner with a pick from tier 2); a Mint's smith hammers at an anvil in the forge's glow, with
  sparks; a Library's scholars walk with their books by a lamp; a building still going up has its builder hammering. A
  building on your village's own tile (its annex) has its hands at the village's front-left. When a village stands just
  below a building's tile (your own village is drawn larger than its tile), the Farm's field spreads over the tile's upper
  part and the hands work beside the building. Only your own buildings, only at the near view (from about 30 px of
  hex radius on screen: the normal zoom of a phone and a PC), only on tiles in sight; kept clear of a host's figure and
  the selected tile. Reduced motion: the hands stand still at their work, no chips, dust or sparks. Effects off: none.
  A phone gets one hand a building and a slower frame. Visual only (no rule, number or save changes). Loaded after the
  page (not in the first-load script). `?bldwork=off` (or `?tiles=off`) turns it off. Code: `map/bldwork.mjs`.
  - **The buildings themselves move too** (bldwork-live-anim, 2026-12-24). A thin wisp of smoke rises from the Farm's
    barn; the Lumber camp has a small fire behind the woodcutter, with a wisp; embers rise from the Mint's forge; the
    Quarry's pick throws a second, wider cloud of stone dust; the Mine's cart jolts as it rolls; from tier 2 a reading
    lamp stands at the end of the Library scholars' walk; a building going up throws chips and, just after each blow, a
    spark. With the earlier code-drawn pictures (`?bld2=off`) the
    painter also turns the tier-3 Farm's windmill sails, sends the Mint's smoke up from its chimney with embers in it,
    lifts a block on the Quarry's hoist (tier 2+), lights a lantern in the Mine's mouth and makes the Library's tall
    windows shimmer (tier 2+, not on a phone). With the bigger building art the pictures turn their own sails, smoke
    their own chimneys and light their own lamps, so the painter adds none of those there. Every puff, ember and spark
    is worked out from the clock and the tile alone (nothing is stored between frames). Reduced motion: the sails
    stand at rest, the Mint's smoke is three still puffs, lamps and the camp's fire are steady, no wisp, ember or
    spark. Effects off: none. A phone gets fewer puffs and embers and no halo round the camp's fire.
  - **On the local and devnet pages too.** Those pages ask for the same painter once the map is up
    (`map/bldwork-start.mjs`; never part of the first-load script). It is on by default and `?bldwork=off` or
    `?tiles=off` turns it off. A chain world records how many of each building your village has, not a tile for each, so
    there the hands work where the map already draws them: one hand on one of your fields for each Farm, and at your
    timber yard, quarry and mine (when the land in sight has a fitting tile). Beside the village, one on each side, stand
    the first two of: a builder while something is being built, the Mint's smith, the Library's scholars.
- **Your standard makes room** (bot-standard-move, owner r0ze 2026-12-14 Q-BOT-4 (a)): your village's standard stands
  at its right-hand side. When one of your buildings (finished or going up) stands on the tile up-right of the village
  (where the pennon flies) or on the tile to its right (where the pole is planted) — on the demo's map Borealis's first
  Farm goes up-right (other nations' first Farm may take another tile) — the standard moves to the village's other side, up-left, its pennon flying to the left, away from the
  houses. If both sides hold buildings, it stands on the side whose up tile is free (if only the tiles to the right and
  left are built, on the right). When both up tiles (up-right and up-left) hold buildings, it stands straight up behind
  the village, on a taller pole whose pennon flies above the name plate (owner Q-BSM-1 (c)). Your village's name plate
  and your leader figure keep their places. It is pulled up and carried over the village in an arc
  (under a second); with reduced motion it simply stands on the new side. The landing of your first village is as before
  (no building yet: the standard comes down on the right). Visual only. Code: `map/ownland.mjs` `standardSide`.
- **Where this shows.** Regions, the decoration of §5b, the path buildings, the ambient effects, the sea and the
  river, the weather, the big buildings and the bigger buildings are in this demo only (owner Q-TP-2: the real world's page only after r0ze has looked again; Q-VB-4 (a)).
  The edges too: they live in the map's own painter, but it draws them only when the demo's entry asks for them
  (`enableTileEdges()` in `demo/src/page-app.mjs`; manager 2026-12-08 22:56). Local play and the real world's page draw the
  ground exactly as before the tile work.
- **Switches.** Add one to the page's address (`…/wylls/?tiles=off`; join several with `&`). `off` or `0` switches
  off. Each only removes pictures.

  | Address | Removes |
  |---|---|
  | `?tileart=off` | the regions and the extra ground pictures (the first art alone) |
  | `?tileprops=off` (also `?props=off`) | the decoration of §5b |
  | `?edges=off` | the edge bands, undergrowth, foothills and reeds (`?country=0`, the map's older hexagon ground, removes them too) |
  | `?pathvariety=off` | the path-linked buildings (the paths' own tile art stays) |
  | `?tilefx=off` | the ambient effects |
  | `?tilefields=off` | the regions' own village fields and yards (every field is the temperate picture again) |
  | `?tilewater=off` | the water's extra pictures, the things floating on it and its fish, glints and lamp (the water as before) |
  | `?tilesea=off` | the sea and the river past the land (the uncharted sea there, as on the on-chain page) |
  | `?tileweather=off` | the weather over the land: rain, snow, ash, sand and mist (also off with Effects off) |
  | `?bigbld=off` | the big buildings: a complete great work over 3 hexes, the council's hall and the observatory over 2 (the one-hex pictures instead) |
  | `?tiles=off` | all ten above at once: the map as it was before the tile work |
  | `?pathtiles=off` | every win-path picture on the tiles, the path-linked buildings included (not part of `?tiles=off`; only `off`) |
  | `?bld2=off` | the bigger building art (not part of `?tiles=off`; only `off`) |
  | `?bldwork=off` | your buildings at work (also off with `?tiles=off`) |

  Two previews, not defaults: `?propsbiome=sand` (or `snow`, `ash`, `mist`, `swamp`, `temperate`) shows one region's
  decoration everywhere; `?edgegrid=soft` draws the tile grid fainter on land. One more is off unless asked for:
  `?villagelife=on` (village-life-fx, #665; off by default — owner Q-LP86-4 (a): it stays off until it is made bigger) shows villagers between
  the houses and out to your buildings, carts between two of your own villages, hearth lights and thin smoke, and
  buyers on a market's tile — a picture only, still with reduced motion, none with Effects off
  (`map/villagelife.mjs`, `map/tileswitch.mjs` `TILE_OPT_IN`).
- Characters move (char-motion, owner r0ze 2026-12-11, Phase 1; on by default — owner 2026-12-18, Q-CM-8 a: dust lasts 0.5 s,
  stays within 0.18 of the figure's height, earth tone, 42%). The hosts and your leader breathe, shift their weight and look
  around; a column setting off strides and raises dust; the hosts of a battle you win hop; a host forming up drills; a builder
  hammers at a building under way and farmers hoe the fields. Reduced motion or Effects off: the still figures.
  `?charmotion=off` leaves the figures still (`people/charmotion-hook.mjs`, `people/charmotion.mjs`).
- **Loading.** None of the pictures is in the page's first-load script. The code comes with the path effects' chunk
  after the page starts (the edges as a chunk of their own, fetched only on the demo), and each picture is fetched when a tile that wears it is
  first drawn. Until then, and if the chunk fails, the map shows the first art.

Code: `permutation-server/web/frontier/map/tileswitch.mjs` (the switches), `map/tilelook.mjs` (`biomeAt`,
`createTileLook`), `map/tileedges.mjs`, `map/pathtiles-variety.mjs` (the table), `map/tilefx.mjs` (`TILEFX_MIN_R`,
`BUDGET_MS`; the private `visible` and `STILL_KINDS`), `map/sprites.mjs` (`enableTileEdges`, `loadTileEdges`, the field `this.homeProv`),
`permutation-gateway/demo/src/page-app.mjs` (what the demo starts), `demo/src/buildings2-hud.mjs` (`bld2Off`).

## 5d. Battles on the map (WYL-16)

Look only: every figure, loss and outcome shown is the clash record's own; nothing here changes a battle.

- **Hosts on their tiles.** A host's figure fills most of its hex and breathes slowly while it stands. It is drawn
  smaller where the tile also shows a village or a building, or where two or three nations share the tile.
- **Playback.** When you ask for a clash by name — "View" on a notice or the turn card, the notification list, or
  **"Replay the clash"** in a report — it plays as a short sequence: the lines step in, three exchanges, the deciding
  blow, then the result with the record's losses. It takes about 2.3 s and the result stays about 1 s more. **Skip**
  (the button, Escape, or a press on the map) shows the result at once. A report closes while its clash plays, so the
  scene stands on open map, and the camera goes back afterwards. Scenes the page stages by itself keep the pace of
  "Clash scenes" under More (Normal / Fast / Only on request).
- **Aftermath.** A tile where troops were lost keeps marks for **6 turns** from the turn they first show: scorched
  ground (darker after repeated battles), debris, a riderless horse where cavalry lost riders, soot and fallen stones
  on a village's or a castle's walls with a thin smoke at first, charred poles where a camp was destroyed. They hold
  for two turns, then fade a step a turn; smoke goes first, then horses, then debris, the scorch last. They are not
  drawn on land out of your sight or at the far view.
- **In the battle scene** (WYL-16 roster, #622): strike, hit and fall frames for every unit kind; a little of each nation's
  own material at every contact (Aster stone and dust, Borealis spray, Cinder embers, Dunmar leaves, Ember brass and
  ink, Fjordal iron sparks); a covered ram beside the attackers only when the defenders fight behind walls; on the
  deciding blow a streak of light from a spear group when two or more enemy groups lost troops, and a burst at the
  leader of the side that lands it. With it the Screen shake setting gains a middle level, **Lighter**, which keeps
  45 % of each shake.
- **Settings** (More). **Screen shake: On / Off** — Off removes the shake and leaves the travel and the particles; the
  shake is always off under reduced motion. **Motion effects: Reduced** (or the system's reduced motion): the playback shows its result at
  once with no movement, particles or shake and no Skip; hosts stand still; the aftermath marks are the same still
  marks. **Motion effects: Off**: the playback shows only the title and the two loss numbers, and the aftermath marks
  are hidden.

Code: `permutation-server/web/frontier/people/hoststage.mjs`, `people/playback.mjs`, `people/warp.mjs`,
`fx/aftermath.mjs` (`AFTERMATH_TURNS`, `LAYER_TURNS`), `fx/motion.mjs` (`SHAKE_LEVELS`, `SHAKE_LIGHT`),
`fx/doctrine.mjs`, `people/siege.mjs`; design notes `docs/frontier/ux/BATTLE-PLAYBACK.md`, `ux/AFTERMATH.md`,
`ux/WYL16-ROSTER-IMPL.md`.

## 6. Travelers (#318)

Three travelers walk the map:

- "Tamsin, ore carrier" walks the outer ring;
- "Odo, grain dealer" walks the inner ring;
- "Lio, peddler" walks between the villages the nations have from the start.

They walk 3 tiles a turn and rest 2 turns at each stop. A traveler cannot be attacked and never blocks or meets a
march: "Travelers cannot be attacked and never block a march."

- **The list.** The "Travelers" button lists them all. It stands on open map only (on a phone just above the card at the
  bottom, on a wide screen beside the "Playable demo" tag in the top row, its fixed place — where that place cannot be used (the turn dial covers it in a window of about 760–1000 px, or a notice lies on it) it stands in the bottom-left corner (while the open village bar covers that corner too: just above the bar, or beside the left column), so it is never hidden for a whole game;
  fix-chips-plate, owner Q-LP85-1 a, Q-VPR687-1 a) and is hidden while a card or drawer
  covers that place (with the goal card open on a small phone, fold the card). On a phone held upright, when the full
  button has no room anywhere, it shrinks to a pack icon with the number of visitors (also right of the goal card or just
  above it) and grows back once there is room. On an upright phone it never stands over a town's name plate, nor over the selected village's name plate on the map
  (owner Q-LP84B-1 a). When it steps aside for a name plate after you join, the map does not re-frame your village for its
  new place: the map always keeps room for it on the sheet's edge, so the button and the camera never push each other
  back and forth (fix-687-n4; `travelhud.mjs` `setFootTops`, `hud/insets.mjs` `footBox`).
  On an upright phone the map is also moved down a little while the page loads, so that no traveler's marker starts
  under the goal card; once the loading cover lifts nothing moves by itself before you join, and after you join the
  check is made once more when the camera has landed on your village — never after you drag or pinch, and not while
  the card is unfolded (fix-503, owner Q-503T-1 (a), Q-503B3-1 (a); `travelhud.mjs` `cardWhen`). Once the camera has rested
  on your village for 2.5 s that landing is over: a traveler who walks under the card later moves nothing (it is still in
  the Travelers list; fix-lp89, `cardLanded`). It says "Travelers · 1 visiting" while one
  is near you; the walking marker on the map opens a traveler too. Press a traveler to open its panel, which has "Talk" and "Trade".
- **Visiting.** A traveler within 1 province of your village is visiting: "Visiting your village — you can trade now."
  One unbroken run of such turns is one visit.
- **Trade.** Food for ore, in lots of 10 ore, with at most 3 lots a visit (bought and sold together; "Trades left this
  visit: N of 3").
  - A lot costs 30 food to buy and brings 18 food when sold. Each visit moves both prices by −4, 0 or +4.
  - Odo leans to the lower step (buy 26 or 30, sell 14 or 18). Lio leans to the higher step (buy 30 or 34, sell 18 or
    22). Tamsin may have any of the three.
  - Buying always costs more food than selling brings.
  - The buttons read "Buy 10 ore for N food" and "Sell 10 ore for N food".

  The amounts are small next to a host's cost, and stay so in this version (owner r0ze 2026-11-29, Q-LP32-2:
  flavour). The panel says it: "Small trades: a little ore or food when you are short. They will not grow an army."
- **Talk.** Each traveler has three short lines about the demo's rules, in turn.

### Who is with you, who is against you (㉔-3)

Every other village's name plate and every other nation's host on the map carries a mark of its own **shape**, so it
reads without colour (and in grayscale): **two linked rings** = an ally (your own nation's other villages and hosts, or
a nation with a pact), **crossed swords** in a doubled ring = hostile (a nation with no pact: you fight when you meet).
Your own village keeps its gold double rule; bandit camps keep their tents and travelers their pack marker (neutral:
no nation's). In this world no nation makes a pact, so every other nation is hostile.

The **"Relations"** button stands right beside "Travelers" and the two move together — the War has no Travelers button, so there Relations finds its own place — on open map only ("Relations · 2
fighting you" while two nations are fighting yours; recs-lp41-43, owner Q-LP42-2 b). On a wide screen both keep the top
row beside the "Playable demo" tag (Relations under Travelers when the row is too long), or the bottom-left corner when that place cannot be used — Travelers first: Relations never stands there while Travelers is hidden. In the War, where Relations stands alone, it takes that top-row place itself: right of the tag, where Travelers stands in the classic demo (`?classic=1`), turn after turn, and its card opens under it (read in a browser at 1280 × 800, 1440 × 900 and 1920 × 1080, in English and Japanese: nothing lies on it and it lies on nothing). Right of it stands the "Play online" pill until you choose a nation, and after that the "Open a seat" pill (for a ruler from outside the page: `docs/wylls-mcp/TAB.md`). Where the top-row place cannot be used — once you have joined, the turn dial covers it in a window of about 760–1024 px, or a notice lies on it (with the village drawer open the notices stand at the top left) — it stands in the bottom-left corner, and while the open village drawer covers that corner too, just above the bar or beside the left column; it is back in the top row as soon as that is free (check-war-relations-wide-1223: before, with the drawer open and a notice up, it was hidden at 1280 × 800 and 1440 × 900 for as long as the notice stood). Before you choose a nation the tag is not up yet: the button mostly stands where the tag will be, now and then at the map's left edge under the top bar until you join. On an upright phone neither
stands over a town's name plate or the selected village's name plate, and in the War, where Relations stands alone, it may stand right of the goal card or just above it while its usual places are taken or lie on a town's name plate (back to a usual place once one is free; hidden while there is no place at all) (fix-chips-plate, owner Q-LP85-1 a, Q-LP84B-1 a, Q-VPR687-1 a; fix-war-relations-btn-1223, #883, Q-FWRB-1 a). It opens a card: your nation and
always your own villages, pacts (none here), every hostile nation — the ones fighting you now first — with the villages
of theirs the map shows now (nothing more when it shows none), then the neutral camps and
travelers. "Fighting you" counts every province the page has read, not only the screen (owner Q-LP42-1 a). "Marks on
the map" at its foot explains the four marks. Tapping another nation's village shows the same mark and word (Hostile /
Ally) beside its nation in the selection sheet (owner Q-LP42-3 a). Nothing in the card is saved. On a sideways phone
(667x375) neither button finds open map while the village sheet stands.

While you pick a building's tile (§5a) both buttons are hidden, so that no lit tile is under them, and an open
Relations card closes when the pick starts (on a desktop it lay over lit tiles). When the pick ends the buttons come
back as soon as they find open map: at once after a tile is picked or **Cancel**. On a wide screen Esc gives back the
Build card; when that is the fan of cards round the village, the buttons stay aside until the fan closes (a second Esc
or its ✕). The Relations card stays closed until you press "Relations" again (fix-vpr533, owner Q-VPR533-1 (a); fix-vpr539, owner Q-VPR539-1 (a); fix-lp75,
Q-LP75-2 (a)).

## 7. Music and sound (item ㉓, #374)

The demo has background music: one piece for each moment of the game, crossfaded over about 2 s when the moment
changes (`demo/src/bgmhud.mjs`):

| when | piece |
|---|---|
| the title scene | `title` |
| no nation chosen yet (the nation picker) | `title_menu` |
| a traveler's panel is open | `caravan_trade` |
| you are fighting: a clash of yours on a flag castle's tile | `castle_siege` |
| you are fighting: a clash of yours anywhere else | `war` |
| a caravan of yours is on the road to your great work | `caravan_trade` |
| your nation holds the unexplored marker | `exploration` |
| the world council chose your nation at its last meeting, your aid caravan is on the road, or you acted at the council in the last 5 turns (a vote, bought votes, a truce) | `diplomacy` |
| you lead in science (you know at least one tech and no nation knows more), or you contributed science in the last 5 turns | `research` |
| otherwise | `map_peace` |
| the result: once | `victory` or `defeat` |

- **War music only while you fight.** A clash your nation fought starts the war (or siege) piece when the page lists
  it, about 2 turns after the battle, and it plays for about 19 s after the newest such clash; then the peace piece
  comes back. Old clashes put back after a reload do not start it, and neither do battles between other nations.
- **The result's music once.** "Victory" or "Defeat" plays once when the game first has its result, then the piece of
  the moment comes back. It plays once per result **per world**: the world's save remembers it, so reloading a finished
  world does not play it again. A new world (Play again, Start over, a new demo version) plays its own result. If the
  music is off, or the browser has not let it play yet, it plays the first time it can.
- **On / off.** More → Settings has **Music: On / Off**, next to **Sound: On / Off** (the page's own short effect sounds). Each
  switches only its own. Music is on by default and its choice is remembered in this browser, also across Start over.
- **The turn chime is off until you turn it on** (item ㉓, #394; owner r0ze 2026-12-07). Under those two rows is
  **Turn chime: On / Off**. It starts **Off**: a new turn shows its ripple, banner and dial as always, without the
  chime. Set it to On to hear a low bronze tone at each new turn (each strike a little different, always the same
  pitch). The choice is remembered in this browser, also across Start over. Sound: Off and the speaker button silence
  the chime too, without changing this switch.
- **The speaker button** in the top bar mutes **everything** (owner r0ze 2026-11-30, Q-BGM-4): it shows "on" while the
  sound or the music is on; a press turns both off ("Mute sound"), and a press while both are off turns both on again
  ("Unmute sound").
- **Nothing is loaded until you touch the page.** Browsers do not play sound before a first press or key, so the page
  fetches no music before it, and nothing while the music is off. After it, the page fetches the one piece it needs
  (about 1–3 MB) and streams it; a new piece is fetched only when the moment changes. The whole pack is 12 files,
  27 MB; one of them (`night_ambient`) is in the pack but never played: the demo has no day and night.
- **Loudness.** Each piece is played at a level set from its measured loudness (calm pieces lower, war louder, the
  result loudest), never boosted.

- **The paths' music and records** (recs-lp41-43, owner Q-LP41-4 a, Q-LP41-5 a+b, Q-LP43-3 a). Chronicle → Growth also
  lists the science and economy paths: each tech a nation learns (marked "first in the world" when it was), your caravans
  delivered to your great work or taken, and rival caravans your hosts took. Music: while your caravan is on the road you
  hear the caravan theme; while you lead in science (or for about 5 turns after you contribute) the research theme (war
  and siege beds still come first; none after the result). Since items-21-24: while your nation holds the unexplored
  marker you hear the exploration theme, and the diplomacy theme while the world council chose your nation at its last
  meeting, while your aid caravan is on the road, or for about 5 turns after you vote, buy votes, counter-buy or make a
  truce. Order when several apply: caravan, exploration, diplomacy, research. Before you join, the bell rings and the dial swings each
  turn, but the "Turn N / A new turn" banner does not cover the nations sheet.

## 7a. Keyboard and screen readers (a11y-audit #458, fix-loop54-kb #460)

- **Map keys.** `.` and `,` select the next / previous host of the village you have open — every standing host of
  that village (or of the village of the host in hand), the ones that can act this turn first (the map flies to it);
  `]` and `[` go to the next / previous of your villages. These four work once you have joined. `1`–`4` switch the map view —
  1 "Nations", 2 "Military", 3 "Terrain", 4 "Free sites" — before you join too; each view button shows its number in
  its tooltip ("Nations (1)"). No key does anything while you type in a field, or with Ctrl, ⌘ or Alt held.
  With the focus on the map itself: the arrow keys move it, `+` (or `=`) and `-` zoom, `H` flies to your village
  (pressed again there: your next village), `M` zooms out as far as the camera goes (a second press changes nothing),
  and Enter selects the tile at the middle of the picture (`map/fmap.mjs`).
- **The way home.** When your village is off the screen a gold tab stands at the edge of the map where the line to the
  village leaves the picture, with how far it is ("5 tiles away"); pressing it flies home. It slides along its edge to
  keep clear of the HUD, and where its only place would be under the HUD it is put away until a place is clear
  (triage-hit-postjoin, #699, owner Q-THP-2 (a); `map/homepointer.mjs`).
- **Escape** closes the map-view list on a phone, closes the map search, with the focus on the map lets the selected tile go, and on a
  wider screen puts the side drawer away (never out of a field you are typing in). When the drawer closes by Escape, or
  by its "Close" button pressed with the keyboard (on a phone too), the focus goes back to what opened it — the dock's
  tab, the map, the hand's button — not to the map or the top of the page (Q-A11Y-4).
- **Skip links.** "Skip to the goal card" and "Skip to the village tabs" are the first two stops of the page (each hidden
  until it has the focus). After a reload the first Tab lands just behind them, on the "Wylls" mark: Shift+Tab once shows
  the second link, twice the first. After joining with the
  keyboard the focus rests on the "First village" group (#462), so Tab goes on from there into the card and the skip
  links are behind it: 15–54 Shift+Tabs back (reports/loop-play61). Enter on the first puts the focus on the goal card
  (the next Tab goes into it); Enter on the second puts it on the dock's Village tab (Q-LP54-1).
- **Tab and Enter** reach the page's buttons in order. While the loading cover, the turn-your-phone notice or the result
  screen stands, the keyboard stays on it (section 1, section 2a "On a phone", section 2 "After the result"): the result
  screen opens with the focus on "Keep looking", Tab goes round its two buttons, and Escape is "Keep looking". On a
  short screen (a phone held sideways) the result card scrolls inside so that the button with the focus is in sight —
  each Tab, a click — while the page and the map behind it stay still (fix-loop56); where the headline and "Keep
  looking" do not fit together, the first focus is the headline itself (tabindex −1, the WAI-ARIA modal dialog
  pattern's rule for long content), so the card opens at its top (fix-lp83, loop-play83 LP83-4). When it closes,
  the focus goes to the goal card's result button ("You won — Play again" / "You lost — Play again"), so the next Tab
  goes on from the card (Q-LP56-1).
- **The goal card keeps your place.** The card re-writes its words about every 1.5 seconds; a button you reached with
  Tab stays the same button, so Enter after a pause still presses it (fix-loop54-kb). While that button is greyed out
  because its order is on the way (Contribute, the caravan, a vote), the focus waits on the card itself and goes back
  to the button when it can be pressed again.
- **The drawer keeps your place too** (fix-kb2, fix-loop57). When a key press changes the side drawer's view — "Join"
  turns the join sheet into the "First village" card, the first "Build" turns that card into the village drawer — or
  takes its own button away (greyed out while its order is on the way), the focus is put back once: on the same button
  when exactly one button of the drawer now does the same thing, else on the part of the drawer that held it (the build
  card), else on the drawer itself. That landing is no Tab stop of its own: Tab goes on from there into the new view
  (after Join: "Choose your first building"), never from the top of the page. While the focus rests on the drawer or a
  part, a screen reader reads it as a group named by the drawer's title ("First village") or the part's own heading,
  not as all of its text. While the drawer re-writes itself (the build countdown, about once a second) the focused
  button stays the same button, so nothing is read out again. After a mouse or touch press nothing is moved.
  "Choose your first building" opens the village drawer with the build card at its top (on a phone just under the
  sheet's title), not at the land card's upkeep paragraph above it (fix-lp84b, LP84-5).
- **Screen readers.** The goal card and the travelers' panel are named in the page's language. The card's "Show" / "Fold"
  button says whether the card is open. The speaker button in the top bar is named for what a press does — "Mute
  sound" or "Unmute sound" (section 7) — and is not a pressed / not-pressed switch. A notice is read once, as a short
  sentence — "World goals: Turn 75. Aster attacked your flag castle" — without the names of its "Close" / "View" buttons;
  a refusal is still read at once. The race line on the card is not read out each time it changes: read it on the card
  when you want it (Q-A11Y-3, Q-A11Y-1).
- **Focus ring.** The buttons and markers standing on the map (Travelers, Relations, a traveler, the map tools) show a
  light brass ring inside a dark edge, so the ring shows on light ground and dark tiles alike (Q-A11Y-2).
- **Motion.** "Motion effects" under More set to "Reduced" or "Off" stops the page's animations too (the dial's swing, the
  resource bump, the card's warning flash, a visiting traveler's bob), as the system's "reduce motion" setting does
  (Q-A11Y-5).

Code: `permutation-server/web/frontier/app.mjs:5666`–`5670` (the keys), `hud/minimap.mjs:24`–`25` (the four views),
`app.mjs:4369` (the number in the tooltip), `app.mjs:5644`–`5664` (Escape), `app.mjs:3582`–`3583` (the speaker's name),
`app.mjs:4742` (`giveBackDrawerFocus`) and `hud/kbfocus.mjs:228`–`237` (`nameOpener` / `findOpener`), `app.mjs:3885`
(`sayFeed`) and `hud/feed.mjs:527` (`said`), `app.mjs:925` (`syncMotionClass`) and `frontier.css:943`,
`permutation-gateway/demo/src/goalhud.mjs:3317`–`3392` (`cardFocusKey` / `cardRefocus` / `cardMorph`),
`goalhud.mjs:3437` (`revealInCard`), `goalhud.mjs:3585` (`resultClosedFocus`), `goalhud.mjs:3624` (`resultKeys`),
`permutation-gateway/demo/src/skiplinks.mjs`, `permutation-gateway/demo/src/phonelayout.mjs:308` (`uprightFence`),
`permutation-server/web/frontier/hud/kbfocus.mjs:89`–`129` (`landFocus` / `nameRest`), `app.mjs:1094`–`1098` (the drawer
write that calls them).

## 8. Saving, Start over, Play again (#308)

- **Save.** Your world is saved in this browser and survives a reload: "Your progress is saved in this browser, so you
  can reopen the page and carry on." The demo stores the world's inputs (your orders, trades and their times) and replays
  them at load, so the camps, castles, timers and travelers all come back as they were. A long game takes a moment longer
  to load: about 1.2 s for 300 turns (measured in Node; a browser can be slower).
- **Start over.** "Start over" is on the "Playable demo" tag at the top of the screen. It asks first ("Start the demo
  over? Your village and land will be gone, and this can't be undone.") and then starts a new world.
- **Play again** on the result screen does the same without the question.
- **A new demo version** starts a new world. If the demo has been updated since you saved, the nation picker says "Your
  saved demo world is from an earlier version of the demo, so it can't be continued. A new world starts here." A damaged
  save gets "Your saved demo world couldn't be loaded, so a new world starts here."
- **The war and the old demo are saved apart.** Opening `?classic=1` (the old demo) leaves your war where it was, and
  the plain address brings the war back; the same holds the other way round.
- **One war at a time.** The war you played last is the one that is kept. Opening another war while one is in progress (a
  challenge link, or an address with another `seed=`) does not delete it yet. The nation picker says "This is a different war.
  The one you were playing is still saved; starting here deletes it."
- **A full store.** If the browser refuses to store more, or the save grows past 2 million characters, the save is
  dropped. The tag then stops offering "Start over" and says that reloading starts over. A short session is a few KB.
- Every new world is the same map and the same start: the demo's world has a fixed seed.

## 9. Browsers that cannot run the demo

The demo signs your orders in the browser with WebCrypto Ed25519 and tests this when the page loads. If the browser
cannot do it, the picker says "This browser can't start the demo" in place of the join button, with one of two reasons:

- "The demo uses your browser's signing feature (Ed25519 in WebCrypto), and this browser doesn't support it. Please open
  the demo in Chrome or Edge 137 or later, Firefox 129 or later, or Safari 17 or later."
- "This page isn't open over https, so the browser's signing feature is turned off. Open the demo
  at its https address."

Nothing is saved or replayed then.

## 10. What the demo is not

- **Not the real world.** Nothing you do leaves your browser, nothing costs anything, and no other player is in your
  world (the one exception is the War's **Play online**, at the top of this page). The real world's guide is [PLAY-DEVNET.md](PLAY-DEVNET.md); the full local game is [PLAY-LOCAL.md](PLAY-LOCAL.md).
- **Some rules exist only in the demo:**
  - the castles, the waves and the result screen;
  - the five win paths as they are here: science compressed (a tech costs 60, its effect is not applied), the great
    work, its caravans and their raids, the unexplored marker and the world council (the real world has the research
    goal of #232; the great work and the marker are the demo's first slice of design 01 §4.3–4.4; the council, its
    favour, requests, aid caravans and truces exist in the demo only — nothing of them is in the program);
  - the camps' placement, defenders, loot and comeback;
  - the travelers;
  - the music.

  The marches, battles, buildings, training and the tile claim are the real game's rules, computed by the same
  `frontier.wasm`.
- **No "Records" view.** The map's "Records" button is hidden. The sample world does have a last turn for orders, as
  every test world does, but the page does not show it while it is ahead (turn 1,008; the demo opens at turn 42, so about 965 turns, 3 h 13 min of play, are left: a game normally ends with
  the result screen long before).
- **Decided by r0ze** (2026-11-29 15:03, "all as recommended"):
  - Q-LP32-2: the traders' trades stay small (flavour) in this version;
  - Q-LP32-3 and Q-FL33-2: the warnings above (a notice and the goal card's flash), and "the rest went home";
  - Q-LP33-1 and Q-LP33-2: "March here" on every castle, the own castle a rival holds said to count for it, and the
    castles in the order sheet's list (above the camps from the castle step on);
  - Q-V325-1 (a) and Q-V325-2: the late escalation stays as it is;
  - Q-LP33-3 (the guide's train and form numbers beat the nearest camp) is #347. Q-LP32-1 (a) (stronger castle guards,
    so that a camp comes first) was tuned by playtest there and no guard kept the game's length and win rates: the
    guards stay 110 (r0ze, Q-DDB-1 = a1, 2026-11-29 16:33).
- **Known rough edge** (loop-play32): when the turn changes while the march order card is open, "Seal and depart" can
  answer "Time has moved on: the host now arrives on turn N (until a moment ago it was turn M)." instead of sending:
  the host has not left, so press again.

## 11. Join the real world (item 25-2)

Only when the demo was built with the real world's address (`--live-url https://…`, the `DEMO_LIVE_URL` variable of the
Pages build; empty = none of this shows; **it is empty on the public demo today, 2026-12-25**, and World 4 is
closed), three places offer to go there (owner r0ze 2026-12-07, Q1 b and Q2 a):

- the title scene: "Join the real world" under its one button;
- the result screen: under its buttons, "The same six nations, shared with other rulers, in a world that never ends."
  and "Join the real world" (in the screen's Tab ring after "Keep looking");
- the demo tag's "The live world" link (it opens a new tab, as before).

The press opens the real world in the same tab (the demo's save stays in this browser). It carries two things only: the
language you played in and the nation you played (address fragment `#wylls-from=demo&nation=N&lang=xx`; a fragment is
never sent to a server). It carries nothing of the demo's guest key — that key is the page's built-in test key with a fixed
seed, the same for every guest, and it never leaves the demo — nor the save, the world or the result.

On the real world's page you see your language, your nation already chosen on the nation screen ("Welcome from the demo.
Cinder is chosen, as in the demo; press another banner to change it.") and **nothing to set up**. That join without any setup is
paid by the operator (item 25-1): on a world whose operator pays the Join and the first village (World 4) the button
"Join Cinder" starts you with a key this browser makes and keeps (PLAY-DEVNET.md §1); on a world that does not, it stays
off and the page says so in its own words: "Joining without any setup is not open yet. Until it opens, you can join with
your own key." The other way to join shows only after its button "Join with your own key instead" (these lines are that
page's, not the demo's). The fragment leaves the address bar at once, so a reload or a copied address is an ordinary visit.

