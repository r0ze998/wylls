# How to play the walletless demo

The demo is one web page: **https://r0ze998.github.io/wylls/**. It needs no wallet, no sign-up and no install. Nothing
is sent to a chain or a server. You play a small sample world that runs in your browser, on the real Wylls page.
Japanese: [PLAY-DEMO.ja.md](PLAY-DEMO.ja.md). How the demo is built and hosted: [permutation-gateway/demo/README.md](../../permutation-gateway/demo/README.md).

Matches main as of 2026-11-30 (through #365, plus fix-loop38). Every number below is read from the code:

- `DEMO_GOAL` in `permutation-gateway/screens/demogoal.mjs`;
- `DEMO_CAMPS` in `permutation-server/web/frontier/democamps.mjs`;
- `TRAVELERS_V1` in `permutation-gateway/screens/travelers.mjs`;
- `TERRITORY_V1` in `permutation-server/web/frontier/flocalplay-territory.mjs`.

Quoted texts are the English page's own words. The top-right button switches 日本語 ⇄ English.

## 1. The world in one paragraph

Six nations share a small map: a centre (ring 0), an inner ring of provinces (ring 1) and an outer ring (ring 2). You
pick a nation and get your first village at once. Every other nation, and your own, has an AI village. The map does not
tell you whether a village is ruled by a person or by the AI. **One turn is 12 seconds** of real time, which is 10
minutes on the demo's game clock. The first turn begins 3 seconds after the page loads. Times on the page are game time.

## 2. The goal: take 3 rival flag castles and hold each for 20 turns

This is the real flag-keeps win condition of the continuous world, made smaller.

- **Flag castles.** There are 6, one per nation. Each stands on the tile nearest the centre of that nation's ring-1
  province. A pennant on the map marks each castle in its holder's colour. At the start each castle is guarded by 110
  troops of its own nation's AI village.
- **Win.** Hold **3** flag castles of **other** nations, each for **20 turns** (4 minutes of real time). 3 is half of
  the 6 castles. Your own nation's castle never counts, even if you lose it and take it back. Each castle's 20 turns
  start when you take it. If another nation takes it from you, its timer starts again from zero the next time you
  take it.
- **Lose.** An AI nation reaches the same goal first. If you and an AI reach it on the same turn, you win.
- **How a castle changes hands.** Castle tiles are the only tiles that change hands by battle. After a turn's battles,
  if one nation's host is the only one left standing on a castle, that nation holds it. Leaving the castle does not
  give it up: you keep it until another nation's host is the lone survivor there.
- **The goal card** is at the top left. It is folded to one line on a phone; press "Show" to open it. It shows:
  - "Goal: the flag castles";
  - "Castles held long: k / 3 (captured now: n)": k is what the win counts (castles of other nations you hold that have
    been held for 20 turns), n is every castle of another nation you hold now. The folded card's line says the same k:
    "Held long k/3" (also while a win is being confirmed: "Held long 3/3 ✓ Confirming…");
  - each castle: who holds it and its "n/20 turns" timer, or "held long ✓";
  - your own castle: "your nation’s (does not count)". If a rival takes it, the row says "held by rival (nation)
    (counts for (nation))" with that rival's timer: it counts toward the rival's win;
  - the rival leader: "Rival (nation): k/3", with "— wins in N turns if nothing changes" when its castles are enough
    (after the last of them is held long it says "wins in 0 turns" until the result screen, about 3 turns later);
  - "Next AI attack wave in N turns (about N troops a host)" ("in 1 turn"; "this turn" when the wave is due now).

  More → Chronicle lists every flag castle that changes hands, by turn: "Borealis took Ember's castle", "Ember took back
  Ember's castle" (marked "(your nation)" when your nation took or lost it). The page writes these lines from what it
  sees while it is open: after a reload the chronicle has only the castles held by another nation at that moment.

  While you are choosing where a host marches (Hosts → march a host), **every** castle has **"March here"**: a rival's
  castle, your own nation's castle while a rival holds it, and the castles you hold (to reinforce them). The order
  sheet's "Nearby destinations" lists the flag castles by name ("Dunmar's castle"), the ones you hold after the others
  and marked "reinforce" (Q-LP37-5 c): above the barbarian camps from the
  guide's "Take a flag castle" step on, below them before it. The barbarian camps your host beats even at the worst
  roll come first among the camps; every stronger camp says **"too strong"** (with the guide's troops, the camp in your
  village's own province comes first).
- **Warnings.** A notice over the map and a flash of the goal card tell you when a rival nation holds 2 of the 3
  castles it needs ("Warning: Cinder now holds 2 of the 3 flag castles it needs …"), when it holds all 3 ("… wins in N
  turns unless you take one back"), when a castle you already held is attacked ("Your flag castle is under attack: …";
  two at once: "Your flag castles are under attack: …, …") and when you lose one ("You lost Dunmar's castle to Cinder
  (turn N) …"; your own nation's castle: "… It now counts for Cinder"). The turn in a loss (and in a capture) is the
  turn the castle changed hands. The notice itself comes once the page has read that turn's battle, usually 1–2 turns
  later; until then the card still shows the castle as yours. Warnings of the same moment come as one notice, the most
  urgent first; on a phone (one notice at a time) a warning comes before the turn's own card.
  Taking a castle is not an attack on it: the turn you capture one, a plain notice says "You took Borealis's castle
  (turn N). Hold it for 20 turns and it counts toward your win." (your own nation's castle: "You took back …"), and the
  card does not flash.
  A host pushed off its tile is told with what it lost and with the rest that went home ("… 30 troops lost). It was
  pushed off the tile, and the other 112 went home"). A host that only fell back to a nearby tile of the same
  province keeps the plain line (it did not go home).
- **On a phone.**
  - Hold it upright. Held sideways (a short landscape touch screen), the demo shows "Please turn your phone upright";
    "Continue sideways anyway" closes it until you reload.
  - With the goal card open, notices appear under it, and the open card is kept short enough that a notice still fits
    above the bottom plate (scroll inside the card for the rest). While you are choosing where a host marches (the
    order sheet up), notices wait: they come back when the order is sent or cancelled (Q-LP37-5 a).
  - A host's card → **March** keeps the castles behind one row, **"March on a flag castle (5) ›"**, so the map shows above
    the card (Q-LP36-1 a); press it to list them, with **"March here"** on each castle that you do not
    hold (your own nation's castle too, while a rival holds it), nearest first, each with its straight distance from the
    host ("Borealis's castle · 13 tiles away"); one press opens the march order with that castle as its destination,
    and the order then says the arrival turn. Pressing a tile on the map still works.
- **The end.** Once your nation holds all the castles the goal asks for long enough, the goal card says "All 3 held
  long ✓ Victory is being confirmed: the result comes in a few turns." (the world judges the win after the turn is
  resolved, about 3 turns later). A result screen says "Victory" or "Defeat" and how long the game took ("Time: … (N turns, … on the demo
  clock)"). "Play again" starts a new world at once. "Keep looking" closes the screen and leaves the finished world on
  the map. After that, nothing on the page says the game is over: the card keeps its last lines (the rival's "wins in
  0 turns"), the guide and "Things you can do" still suggest marches, and a march you seal is still sent. Only "Start
  over" (or a reload, which shows the result screen again) begins a new game. (Whether this should change is an open
  question for the owner, Q-LP38-1.)

### The AI nations

- **Grace.** For 28 turns after your first village no wave comes.
- **Waves.** Then a wave comes every 10 turns: turns 28, 38, 48 and so on after your village. Each wave's host has
  100 troops × 1.12 for every earlier wave (100, 112, 125, 140 …).
- **The rival leader** is the nation two along from yours. It marches every wave with 20 % more troops. It races you
  for castles. It takes back its own castle, stops a nation that has captured 2 or more castles (yours first), strengthens what it holds,
  and otherwise marches on the nearest castle it does not hold.
- **The other nations.** One more AI nation marches each wave (they take turns). It takes its own castle back, or
  raids you: your castles first, otherwise your land. A raid on land only brings a host to fight yours. Land never
  changes hands by marching.
- **Your own nation's AI village** sends no wave. Its 110 troops stand on your nation's castle.
- **Late escalation** (#325). The wave at turn 128 after your village is the last on the 10-turn rhythm; it is the
  first wave at or after turn 120. After it:
  - waves come every 5 turns (turns 133, 138 …);
  - each wave is 1.2 × the one before, up to 30,000 troops a host;
  - a wave host left at home marches again with the next wave;
  - the other AI nations stop taking their castles back from the leader.

  The card then says "The AI waves now come every 5 turns and grow faster each time." The goal itself does not change.
  Because of this every game ends, and a game that is still open at about turn 128 now usually ends with the AI winning
  (reports/verify-pr325.md; r0ze chose to keep it so on 2026-11-29: Q-V325-1 (a)).

## 2a. The second way to win: science (item ㉑, draft)

You win by **any one path**, before any rival nation does: the flag castles above, **or science**. The goal card's title
says "Goal: win by any one path", its header shows both counts ("Held long 0/3 · Techs 0/3"), and its lower part is
"Science: be the first to learn 3 techs".

- **Rule.** Contribute your village's science to your nation's research. The first nation to know **3** of the 4 era-1
  techs (Agriculture, Masonry, Bronze Working, Roads) wins. This is world goal ② research (#232) compressed: a tech costs
  **60** science (the real world: 300), 20 % less for each other nation that already knew it on an earlier turn (at most
  −60 %). Research starts when you place your first village; science stored before that does not count.
- **How.** Your village makes 5 science an hour (one every 6 turns at the demo's pace); each **Library** (village →
  Build) adds 3. Each tech row has **"Contribute N"**: one press gives N science (what your village holds, up to what is
  left to pay). Contributed science does not come back. The card says what happened ("You contributed 7 science to
  Masonry. Your nation learned Masonry.").
- **In this demo a tech only counts toward the win**: its effect (food +10 %, build time −10 %, …) is not applied.
- **The AI nations.** Each AI nation favours one path (`screens/demowin.mjs`): **Borealis and Ember favour science**.
  Each starts with one extra Library and contributes every turn. They are not
  your own nation's village. The card lists them ("Rival Borealis (science): 2/3 techs") and warns when a rival knows
  2 of the 3 techs, and again at 3.
- **Timing.** If nobody stops them, the science nations win about **108 turns (≈ 21 min)** after your first village. A
  player who builds 3 Libraries early and contributes every few turns wins by science in about 90 turns (≈ 18 min).
  Ember's player is the exception: Aster, its castle leader, wins on castles at 73 turns.
- **A tie.** Paths reached in the same turn all count, and a tie is your win (as for the castles).
- **The result screen** names the path: "Victory · Win path: Science · Your nation was the first in the world to learn 3
  techs." or "Defeat · Win path: Science · Borealis + Ember learned 3 techs before you did."
- **Saves.** Adding science changed the demo's world, so a save from before it starts a new world, with the one-line
  note in the nation picker (#279).

## 2b. The third way to win: the great work (economy, item ㉑, draft)

A third path stands beside the castles and science: **be the first nation to complete its great work**. The card's
rule line now reads "…the flag castles, science, or the great work", its header adds "Work N%", and its lowest part
is "Great work: be the first to complete it".

- **Rule.** Every nation has one great-work site, a stepped monument on the map in its nation's colour, in the
  province of its own flag castle (at least 3 tiles from the castle). The work needs **700 wood, 525 stone and 175
  gold** (design 01 §4.3's 20,000 : 15,000 : 5,000, compressed; provisional). Materials reach the site **only by
  caravan**. The first nation whose site holds all of it wins. It starts when you place your first village.
- **How.** The card's **"Send caravan: … (N turns)"** loads up to 240 units from your village — the material the work
  lacks most first, never more than it still lacks — and the caravan walks a fixed road to the site, 3 tiles a turn,
  in plain sight (a small square in your colour with a ★). At most 2 of your caravans are on the road at once. On
  arrival its whole cargo goes into the work. Lumber camps and Quarries (village → Build) make the materials.
- **Raids.** A caravan that passes **next to a rival host** (50 troops or more; within 1 tile) is **taken**, unless a
  host of your own nation stands within 1 tile of that place too. A host on the march raids nothing. The raider's
  village keeps half of the cargo; the rest is lost. Taken cargo never counts for the work.
  - **Your road blocked**: the card says "Your road is blocked: a … host (N troops) stands on it" — a caravan sent now
    is taken. While you compose a march, "March here: clear the road" sends it onto the blocker.
  - **Raiding a rival**: the rival works and their roads are listed; while you compose a march, "March here: raid …'s
    road" sends it onto the middle of that road. Every caravan of that nation passing your host is yours (half of it).
  - **The other nations raid too**: once your work is half built, a rival marches a host onto the middle of your road
    (every 10 turns at most). A rival whose road you block sends no caravan into it and marches a host on yours.
- **The AI nations.** **Cinder and Fjordal favour the great work** (`screens/demowin.mjs`): each starts with one extra
  Quarry and puts half of its village's output into its work (its stock at the start counts whole). Warnings: a
  rival's work at 75 % and at 90 %, your caravan taken; a caravan your host takes is a success notice.
- **Timing (headless playtests, `demo/goal-playtest.mjs --economy`).** Left alone, the economy nations are 80–95 %
  done when science (107 turns) or the castles end the game, so an idle game lasts exactly as long as before: the
  same winner at the same turn in all 24 castle, human-paced and idle games we compared. With science off, Fjordal
  completes at 110 turns. A player who builds 2 Lumber camps and 2 Quarries, keeps 200 troops at home, sends caravans
  and clears blockers wins by economy in 85 turns (Borealis), 92 (Cinder, a tie with Ember's castles) and 102
  (Dunmar); Aster, Ember and Fjordal lose to science or castles first. The castle player still wins by castles
  (54–76 turns).
- **The result screen** names the path: "Victory · Win path: Economy · Your nation was the first in the world to
  complete its great work." / "Defeat · Win path: Economy · Fjordal completed its great work before you did."
- **In this demo the great work only counts toward the win.** It changes nothing else.
- **Saves.** The great work changed the demo's world: a save from before it starts a new world, with the one-line
  note in the nation picker (#279).

## 2c. The fourth way to win: the unexplored marker (exploration, item ㉑, draft)

A fourth path stands beside the castles, science and the great work: **be the first nation to found the unexplored
marker**. The card's rule line now reads "…the flag castles, science, the great work, or the unexplored marker", its
header adds "Marker N/65", and its lowest part is "Exploration: found the unexplored marker".

- **Rule.** When you place your first village, ONE marker is posted at the edge of the world (ring 2, the demo map's
  rim): a tile in a province with no village and no flag castle, away from every caravan road, and out of the sight
  of every village of every nation ("unexplored"). Its place is drawn on the map through the fog — a cairn with a
  pennant, grey while nobody holds it, its holder's colour and count ("12/65") while one does — but its land stays
  under the fog until a host of yours sees it. March a host of at least **100 troops** onto it: with no host of
  another nation there, your nation **holds** it. Held **65 turns in a row**, it is founded and you win. Leaving it, or
  losing the fight there, starts the count again. (Design 01 §4.4: "the first nation to place a village in the
  marker's district"; the demo has one village a player, so an expedition that holds the tile stands for it.)
- **Where.** The marker is about **one long march (24 steps)** from your village, whatever nation you play; among
  such tiles, the one whose distances from the nations differ least (the design's rule for a map with no centre). A
  long march tires a host for some 60 turns, so the marker is never two marches away from your village. The card
  says how far it is; while you compose a march, **"March here: the marker"** sends the host onto it (when a rival
  holds it, "March here: take the marker from …"; while you hold it, "March here: reinforce the marker").
- **Contests.** Once you have held it 8 turns, a rival marches on it every 8 turns: Dunmar (it favours exploration),
  or the AI village nearest the marker when you are Dunmar, with three times the next castle wave's troops. Keep
  sending troops. The AI nations do not contest each other's claims.
- **The AI nations.** **Dunmar favours exploration** (`screens/demowin.mjs`): 50 turns after the marker is posted it
  sends a 300-troop expedition, and a new one every 20 turns while it has none. Warnings: a rival plants a claim on
  the marker, a rival has held it half the time, your host lost it; your own claim planted is a success notice.
- **Timing (headless playtests, `demo/goal-playtest.mjs`, strategy `explore`).** Left alone, Dunmar plants its claim
  around turn 56 and would found it around 121 — after science (107) or the castles end the game, so an idle game
  lasts exactly as long as before: the same winner at the same turn in all 24 castle, human-paced and idle games we
  compared, and in the economy player's games. With science and the great works off and Dunmar's first expedition at
  10 turns, Dunmar wins by exploration in 81–83 turns. A player who builds, trains and sends every host to the
  marker wins by exploration in **73–74 turns** with every nation (Ember ties with Aster's castles at 73). The castle
  player still wins by castles (54–76 turns).
- **The result screen** names the path: "Victory · Win path: Exploration · Your nation was the first to found the
  unexplored marker." / "Defeat · Win path: Exploration · Dunmar founded the unexplored marker before you did."
- **In this demo the marker only counts toward the win.** It changes nothing else.
- **Saves.** The marker changed the demo's world: a save from before it starts a new world, with the one-line note
  in the nation picker (#279).

## 2d. The fifth way to win: the world council (diplomacy, item ㉑, draft)

A fifth path stands beside the other four: **be chosen by the other nations**. The card's rule line now reads "…the
unexplored marker, or the world council", its header adds "Council N/2", and its lowest part is "Diplomacy: be chosen
by the world council". (Owner decision 2026-11-30 17:17, Q-DIP-1..8 as recommended; design
`reports/item21-diplomacy-design.md` option B with A and D. Prior art: Civ VI's World Congress and Diplomatic Favour,
Civ V's United Nations vote, Twilight Imperium's agenda phase.)

- **Rule.** The world council first meets **50 turns** after you place your first village, then every **25 turns**.
  Every nation casts ONE vote for **another** nation (never itself) or abstains. A nation named by **at least 3 of the
  other five nations**, with the most votes of all, alone, is chosen (an equal top chooses nobody). Chosen at **2
  councils in a row**, it wins. **Only one nation can win**; the nations that voted for it win nothing.
- **Favour.** Earned only by deeds that cost you something and help another nation:
  - **Aid**: the other nations post requests ("Cinder needs 100 wood"). The card's "Send 100 wood (6 turns)" sends an
    aid caravan from your village (the goods really leave it) to theirs; when it arrives you get favour (6 units = 1,
    at most 15 from one nation between two councils). Aid counts **net** between two nations over the last 60 turns:
    at every council, favour from aid the other nation sent back is taken away again, so sending goods to and fro
    earns nothing (verify-dip Q-VDIP-2 (a), provisional).
  - **Peace**: two nations that both lost troops (or a flag castle) to each other in the last 40 turns are "at war".
    "Make peace: Aster – Cinder" makes a truce of 20 turns (their waves leave each other alone); if it holds, +25
    favour and both like you more. One truce at a time. (A nation that favours castles and is winning that war would
    refuse; no nation favours castles in this demo now, so none refuses.)
  - At a council, **20 favour** buys one more vote for you or one vote against a rival, at most 2 a council
    ("+1 vote for you", "1 vote against Ember", "Spend nothing"). Spent favour is gone.
- **How the other nations vote.** Each votes for the nation it likes most, if it likes it enough: aid received
  (10 units = +1) and peace made for it, minus troops lost to that nation (25 = −1) and flag castles taken (−12), over
  the last 60 turns; "enough" is **+6**, and **+12** for a nation the council has already chosen once. **Your castle
  rival never votes for you**, however much you help it (the card says so: "Ember, your castle rival, never votes for
  you."). (verify-dip Q-VDIP-1 (b), provisional.) The card lists what each nation thinks of you and whom it would vote
  for if the council met now.
  **Nations you attack will not vote for you**: the castles and the council pull against each other.
- **The other nations.** **Aster favours diplomacy** (`screens/demowin.mjs`; its "territory" did nothing of its own):
  **50 turns** after the start (Q-DIP2-4 (b) via verify-dip Q-VDIP-3 (b), provisional) it sends aid every 5 turns
  and buys votes for itself. Your castle rival (two nations along
  from yours) **contests**: every 6 turns it sends aid to the nations that would vote for you, and at each council it
  spends its favour on votes against whoever is nearest to being chosen. Warnings: a rival chosen by the council;
  your own nation chosen is a success notice.
- **Timing (headless playtests, `demo/goal-playtest.mjs`; fix-dip, the provisional Q-VDIP-1..3 answers).** Of 144
  games where you play castles, at human pace, idle, the great work or the marker, **23 end with Aster chosen at turns
  75 and 100 and winning by diplomacy at 100** (10 slow, 5 normal, 4 idle and 4 great-work games; Dunmar's great work at 102 loses to it); the
  other 121 end as without the council. A player who builds, trains at home, sends aid to every request it can and
  makes every peace it can wins by diplomacy in **75 turns** as Aster or Fjordal; as Borealis, Cinder or Dunmar the
  council chooses it, but not twice in a row, and science wins at 107, and Ember's player loses to Aster's castles at 73. Sending aid at
  human pace (looking every 3, 5 or 8 turns) wins by diplomacy in 1 game of 18 (it was 11 before the fix). The castle
  player still wins by castles (54–76), the explorer at 74, the great work at 85.
- **The result screen** names the path: "Victory · Win path: Diplomacy · The world council chose your nation, again
  and again…" / "Defeat · Win path: Diplomacy · The world council chose Aster again and again…".
- **In this demo the council only counts toward the win.** It changes nothing else.
- **Saves.** The council changed the demo's world: a save from before it starts a new world, with the one-line note
  in the nation picker (#279).

## 3. The guide

The guide is "Guide n/6: …" (n counts the steps already done, so the last step reads 5/6). On a wide screen it is the
pill in the top bar; on a phone it is the row of the bottom plate. On a phone that row is hidden while the village's
hand bar (Build, Train, Form) is open; after an order you started from the guide's row (its Train, Form or Build), the
hand bar closes by itself, so the next step shows (Q-LP38-2 a). Its six steps:

1. **"Nation and village"**: press "Choose a nation", pick one and press "Join (nation)". The pick screen says "Pick a
   nation to start. To win, hold 3 flag castles of other nations for 20 turns each, before a rival nation does."
2. **"First build"**: "On the Village tab, put up your first building: a Farm or a Lumber camp."
3. **"Train troops"**: "Balance food, ore and gold as you train your first troops."
4. **"Form a host"**: "Muster your reserve troops into a host. Once it is ready, you can move it on the map."

   The guide's button opens the train and form cards set to enough troops to beat the nearest bandit camp even at the
   worst roll, rounded up to a hundred and never under 200 (owner r0ze 2026-11-29, Q-LP33-3): 300 for every nation on
   today's map, where each village's own province has a 300-defender camp. The cards still cap it at what your stores
   pay for and what your reserve holds. (Before: 200, which lost to that camp.)
5. **"Your first march to empty land"**: "Select a host, then choose an empty tile within reach or another nation's
   flag castle ("March here" on the goal card, top left). Once you take a castle, its hold toward victory starts
   counting." The same step also explains the camps: "The tents on the map are barbarian camps, with their defenders:
   beat one for food, ore and gold (press a camp in sight to see its loot)."
6. **"Take a flag castle"** (#327): "March a host on another nation's flag castle and take it ("March here" on the goal
   card, top left). Once you take a castle, its hold time toward the win starts." The step is done while your nation
   holds a flag castle of another nation, and it comes back if you lose that castle and hold no other. Claiming a tile
   is no longer a guide step: "Claim a tile" stays on the village screen (§5).

While step 6 is done the guide shows "Next, the goal: the flag castles": "Take 3 flag castles of other nations and hold each for
20 turns to win. The other nations want the same castles and will attack the castles you capture. They also send hosts
onto your land, but marching never takes land. The goal card at the top left shows the castles and their hold times."

Every march costs the host 74 stamina. Stamina comes back 1 a turn, up to 120, so the same host can march again only
after about 28 turns. The AI's wave hosts start with full stamina. To defend a castle you hold, train and send a new host.

## 4. Bandit camps (#319)

A tent marker on the map is a **"Barbarian camp"**. The number on the tent is its defenders. The marker shows even under
the fog.

- **Where.** There is one camp in every ring-1 and ring-2 province (18 camps). Each stands on the passable tile farthest
  from every village site. In ring 1 a camp is at least 3 tiles from the province's centre, where the castle is. The
  map is the same every time.
- **Defenders.** 300 + 200 for each province the camp is away from your first village: 300, 500, 700, 900 or 1,100.
  Before you have a village, every camp has 700.
- **Fighting.** A camp fights like any battle of the game: march a host onto it. The AI nations never march on a camp,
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

## 6. Travelers (#318)

Three travelers walk the map:

- "Tamsin, ore carrier" walks the outer ring;
- "Odo, grain dealer" walks the inner ring;
- "Lio, peddler" walks from AI village to AI village.

They walk 3 tiles a turn and rest 2 turns at each stop. A traveler cannot be attacked and never blocks or meets a
march: "Travelers cannot be attacked and never block a march."

- **The list.** The "Travelers" button lists them all. It stands on open map only (on a phone just above the card at the
  bottom, on a wide screen beside the "Playable demo" tag or under the goal card) and is hidden while a card or drawer
  covers that place (with the goal card open on a small phone, fold the card). It says "Travelers · 1 visiting" while one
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

## 7. Saving, Start over, Play again (#308)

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
- **A full store.** If the browser refuses to store more, or the save grows past 2 million characters, the save is
  dropped. The tag then stops offering "Start over" and says that reloading starts over. A short session is a few KB.
- Every new world is the same map and the same start: the demo's world has a fixed seed.

## 8. Browsers that cannot run the demo

The demo signs your orders in the browser with WebCrypto Ed25519 and tests this when the page loads. If the browser
cannot do it, the picker says "This browser can't start the demo" in place of the join button, with one of two reasons:

- "The demo uses your browser's signing feature (Ed25519 in WebCrypto), and this browser doesn't support it. Please open
  the demo in Chrome or Edge 137 or later, Firefox 129 or later, or Safari 17 or later."
- "This page isn't open over a secure connection (https), so the browser's signing feature is turned off. Open the demo
  at its https address."

Nothing is saved or replayed then.

## 9. What the demo is not

- **Not the devnet world.** Nothing is signed by a real wallet, no SOL is used, and no other player is in your world.
  The devnet game is [PLAY-DEVNET.md](PLAY-DEVNET.md); the full local game is [PLAY-LOCAL.md](PLAY-LOCAL.md).
- **Some rules exist only in the demo:**
  - the castles, the waves and the result screen;
  - the camps' placement, defenders, loot and comeback;
  - the travelers.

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
