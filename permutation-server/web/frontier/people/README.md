# People: players, their characters and crowds

The chain keeps no names. Each person's NAME is derived from the owner's `citizen_tag`, which is the first 8 bytes of the Citizen address (contract §4.1). Each person's FACE is the character of their nation: the six characters are the players (owner decision of 2026-10-09, `docs/frontier/DECISIONS.md` ZP1). Humans and AI citizens go through the same functions and look the same.

| Module | What it gives |
|---|---|
| `identity.mjs` | `identityOf(tag)` returns `{given, house, face}`. `displayName(id, {full, language})` gives `Kaito` or `Kaito Saford` / `カイト・サフォード`. `IDENTITY_VERSION` freezes the tables. |
| `faces.mjs` | A player's face: `playerFace(faction, {size, own})` (markup: the hexagon icon up to 64 px, the portrait card above) and `paintPlayerFace(ctx, faction, x, y, d, {own})` (a canvas). `own` adds the gold ring that says "yours". Every screen that shows a player asks here. |
| `avatar.mjs` | `sigilPath` and the faction colours. (`avatarSvg` / `avatarImage`, the flat generated portraits, are still in the file and are called by no screen: a test pins that.) |
| `leaders.mjs` | `CHARACTERS` (the six, by nation: no names, no titles), `DOCTRINE_PITCH`, and the one way a character's picture reaches a screen: `leaderSvg(faction, {size, own})`, `leaderHex`, `leaderFigure` (see "The six characters" below). "leader" in file and function names is from the day the six were drawn as the nations' leaders. |
| `leader-art.mjs` | Where the characters' pictures are (`leaderHexUrl`, `leaderPortraitUrl`, `leaderStillUrl`, `leaderStageUrl`), the stage clips (`STAGE_CLIPS`), the hexagon icon for a canvas (`leaderHexImage`), the ring that says "yours" (`YOURS`, `HEX_OUTLINE`). |
| `leader-sprite.mjs` | The sprite player: `leaderFigure(faction, {motion, once, when})` writes a canvas that the player paints; `spriteFrame`, `figurePose`, `createSpritePlayer`. It also hands the icons and busts their pictures. |
| `leader-motion.mjs` | The map's painter of a character, `paintLeaderMotion(ctx, x, y, height, {leader, motion, share, looping, face, alpha, own, px, breath})`, with its data in `../leader-motion-data.mjs` (the package's sheets: idle, walk, attack, hit; the two sets of them, `LEADER_SHEET_SETS`; the board's size, `BOARD_CHARACTER_SCALE`). `leaderMotionPick(leader, motion, devicePx)` gives the sheet a figure of that size on the device is drawn from; `paintContactShadow`; `leaderBreath`. Used by `onboard.mjs`, `battle.mjs` and the demo. |
| `onboard.mjs` | A player's character on the board: `setBoardCharacters(list)` (the page says who stands where), `characterTokens` (people/units.mjs adds them to a province's tokens), `paintCharacter`, the size rule (`CHARACTER_UNIT`, `villageShare`), `characterSpots` / `characterSpot` (the spot and the rule of the ground), the landing's walk, `takenByScene` (it gives way to a battle scene that shows it; the scene's note is `onstage.mjs`), `paintWaitCharacter`. See "The characters on the board". |
| `outcome.mjs` | What became of a side of a clash, in one place: `sideOutcome(members)` and `verdictKey({own, foe, role})`. The battle's title, the tag under each side's losses and the report's stamp all ask it. |
| `leader-demo.mjs` | The demo `?fx=leaders`: the six on six tiles by the viewer's village, walking, striking, taking a hit. Loaded by `fx/demo.mjs` only. |
| `leaders.css` | The characters on the page and the nations' colours where a stylesheet carries them. Linked by the three pages after `frontier.css`. |
| `roster.mjs` | `createRoster({base})`, with `.ensure(ring)` and `.ownerOf(p, q, site, bell?)`. It reads the herald's `/h/roster/{ring}/latest.bin`; `frontier-node/crates/herald/src/roster.rs` defines the format. Without the file, no names are shown. |
| `scene.mjs` | `departuresAt(chronicle, overviews, bell)` gives the origin and arrival bell only. Also `exploresAt`, `namer(roster, {bell})` and `seedOwn(roster, holdings)`. |
| `crowds.mjs` | `paintPeople(ctx, {tiles, zoom, t, departures, explores, columnLabel})` and `paintNameTags(ctx, {tiles, zoom, nameOf, centre})`. Both work in world coordinates. |
| `ui.mjs` | `personChip(identity, faction, {own})` (the nation's character and the player's own name), `leaderCard` (a nation's card; no screen of the redesign calls it; the other line of work's join screen does, so it stays), `highlights(chronicle, overviews, roster)` and `renderHighlights`. |
| `minis.mjs` | The hosts' miniatures: `paintMini`, THE painter of a host's figure. See "Host art". |
| `battlesheet.mjs` | (WYL-16 roster, Q-W16R-6/7 a) The hosts' battle frames: `art/units/<size>/battle_<f>.webp`, the same models as the map sheets rendered struck / striking / fallen (rows = kinds, then the riderless horse; `docs/frontier/art/units/_src/units3d.py battle`). `paintBattleMini` (the battle scene tries it first and falls back to the standing frame), `paintRiderlessHorse` (fx/aftermath.mjs; falls back to the canvas horse). LAZY: asked for when a scene is staged (`preloadBattle`), never with the page; style A only (not the handover pack). |
| `siege.mjs` | (WYL-16 roster, Q-W16R-4 a) The attackers' ram, a PROP on an assault on walls (a walled garrison or a keep: `battle.mjs siegeOf`), never a unit. `art/units/<size>/ram.webp` (`units3d.py ram`), lazy like the battle frames. |
| `profile.mjs` | The optional name the player sets, signed by the wallet and kept off the chain (`makeProfile` / `verifyProfile`). Where profiles are stored is an M2 decision. |

## Rules

- A sealed march shows only that it **left** and its **arrival bell**. Its column circles its own tile, with no line, no arrow and no heading. `departuresAt` never returns a destination.
- Level of detail, measured in screen pixels of hex radius:
  - Under 22: no figures.
  - 22–34: one resident per holding.
  - 34 and above: every resident and carrier.
  - Name tags: cities and strongholds from 30, every holding from 52, at most 60 per frame, nearest the view centre first.
  - At most 900 figures per frame.
- Spectators fetch one roster file per ring at most once a minute. The herald caches it per fold version, and nothing else reaches the server.

## The six characters

The pictures are the owner's six characters (art of 2026-10-09). `docs/frontier/art/leaders3d/STAGE.md` lists every file, where it came from and its size. Faction order: Aster red, Borealis sky cyan, Cinder yellow, Dunmar purple, Ember white, Fjordal orange. The same six colours are the nations' colours everywhere in the client (`../palette.mjs`).

**The six are the players** (owner decision of 2026-10-09, DECISIONS ZP1 to ZP3). A character is the look of every player of its nation; choosing a nation is choosing your character. A character has no name and no title: a nation is shown by its name, its sigil, its doctrine and its character, and the lines that were a leader's lines are the nation's words, with no named speaker. A player's own name is the player's (`identity.mjs`, unchanged).

One source of truth for the pictures, `leaders.mjs`; one for a player's face, `faces.mjs`:

| Call | Gives | Where |
|---|---|---|
| `playerFace(f, {size, own})` | A player's face: up to 64 px the hexagon icon, above it the portrait card; `own` puts it in the gold ring (a second hexagon outside the icon's own frame: bright gold, an ivory core, a dark keyline). Nothing for a side that is no nation. | the village plate, the inspector's lord and its hosts' owners, the report's two sides and its rows, the spectator's highlights, the "your name" card |
| `leaderSvg(f, {size})` | The same pictures for a NATION (no ring). `shape: 'hex' \| 'card'` asks for one at any size; `sigil: true` adds the nation's sigil to the icon. | standings, the legend's key, the crest chip of the top plaque (`hud.leaderCrest`), the inspector's nation chip, a phone's nation banners |
| `leaderFigure(f, {motion, once, when})` | The character standing, three-quarter view: a canvas of one stage cell (288 × 360) that the sprite player paints; `leaders.css` and `frontier.css` say how tall it is where it stands. | the title (the six in a row), the nation banners, the confirm line, the first-village banner and the other milestones, the report's quotation, the wait view's stage |

All of it is markup with attributes only (the page allows no style attribute). A picture that has not loaded leaves its place empty at its final size. The icon is shown at 30 px or more (below that the face is a blot of colour: `faces.mjs FACE_MIN`), and a stage figure is never mirrored (Aster's badge, Cinder's clasp and Ember's emblem sit on one side).

**No picture is named in markup on a page.** The servers send every file with `Cache-Control: no-store`, so a picture named in markup is fetched again, and blinks, each time that markup is written again. The sprite player holds the pictures instead: one fetch a file a page, none for a part of the page that is put away. It paints the figures' canvases, and it gives each icon and bust (an SVG `<image data-art="…">`, `leader-art.mjs artImage`) its picture as a data URL; once a picture is held, markup carries it at once. Without a page (the tests) markup names the file.

**Motion on the page.** `leader-sprite.mjs` is the only player of the stage figures. Time comes from the effects clock (`globalThis.__fxNow`), so the demo switch can freeze and step it. `idle` breathes (4 frames, 2 s, each a little out of step with the next); `attack` is the flourish (8 frames, 0.8 s), played once per `once` name and followed by breathing. A flourish begins when its sheet is here and the press is 150 ms old; a banner that would play one has the sheet fetched when it is focused or pressed, or when a pointer has rested on it; `when: 'look'` moves a figure only while its `[data-nation]` holder is hovered, focused or chosen. A figure out of view is not touched, and with nothing moving the loop stops. Reduced motion (the system's setting or the player's own, `fx/motion.mjs`) is a complete mode: every figure is its still, the flourish does not play and no sheet is fetched.

## The characters on the board (`onboard.mjs`)

In normal play the viewer's own character stands beside the viewer's active village, and another player's character stands beside that player's village while that village is selected. This shows real things (a player, that player's village) and invents no event: a character is no unit of the game, has no strength and cannot be ordered.

**The character leads the player's first standing host** (UX design 14.3, 2026-10-10; it amends "a character never leaves its village"). The host it leads is the lowest host id alive of the village (`map/board.mjs leadOf`: among the hosts that stand or are on a sealed march; public and stable, so every viewer who holds the same records names the same host), and where the character is follows that host's records (`map/board.mjs characterPlace`, `onboard.mjs characterPlaces`):

| Place | The records say | On the board |
|---|---|---|
| `home` | no host alive, or the lead stands on the village's own tile | by its standard, as before |
| `host` | the lead stands in a roster on another tile | at the head of the host there (`HOST_SPOT`: the character in front and to the left, the host's figure a step to the right); the token is in THAT province |
| `arrived` | the viewer's own march has arrived and its seal is open | at the destination with the host (the destination comes from this browser's march book; the host is drawn there from `board.arrivals`) |
| `march` | the lead is on a sealed march this browser holds the order of | not on the board; the map draws its hexagon face as the marker on the viewer's own sealed ribbon (`map/fmap.mjs boardTop`), tagged as visible only to the viewer |
| `away` | the lead is on a sealed march and nothing more may be drawn (another player's; an order this browser does not hold) | not on the board; for the viewer's own, its face stands by the village it left from with 「進軍中 · ターン N に到着」 (public facts only) |

When a standing lead sets out the character walks out with the column: three steps (`LEAVE`, the length the owner's walk clip carries without sliding), along the clip's own way, fading into the march; it steps off when the seal comes down (`march:sealed`; `leadDeparts`: the event names the host, or the lead is the only host of that unit on that tile), else when the records come round. It is in one place at a time, and a battle scene still takes it (`takenByScene`). Another player's character is placed from the public roster entries whose id names that village's site, in the provinces the page holds (`map/board.mjs siteHostRows`): a lead that stands in a province the page has not loaded is not known, and the character then stands by its village.

The page says who stands where (`app.mjs boardCharactersNow` → `setBoardCharacters`, every frame: `{p, q, tile, faction, own, tier, pending}`). The tile painter's token pass (`map/sprites.mjs`) asks `units.mjs provinceTokens`, which appends one token for each character whose village is drawn in that province (`characterTokens`); `paintToken` hands such a token to `paintCharacter`. So a character is sorted by depth with the hosts, cut behind what stands in front of it, fades with the far haze, and is repainted on the animated layer only. The map gives the token pass two things for it (`provinceTokens({unit, open})`): a host's token unit at this zoom, and `open(q, r)`, whether a hex is ground a character can stand on; and it reads two things back from the token: `hex`, where the feet stand (what stands in front of that hex is cut out of the figure), and `character.share` (how large its picture's cell is). A character is drawn down to an on-screen tile radius of `CHARACTER_FIGURE_MIN_R` (20 px), further out than the hosts' figures (`HOST_FIGURE_MIN_R`, 35 px): a phone's selection framing shows it.

**Size (the owner, 2026-10-10: "make it larger").** A character has one size in the world: `CHARACTER_UNIT` = `RADIUS × 0.66 × BOARD_CHARACTER_SCALE` (2: twice the size the package was approved at; `LEADER_DRAW_SCALE` 1.30 stays the package's own number inside the painter). At the hero frame of a 1440 screen the figure is about 80 px tall, about the height of the town's tower (it was 38). It does not grow with the hosts' close-in boost. Beside another player's village, which is drawn smaller than the viewer's own, it is drawn in that village's proportion (`villageShare`: 0.63). In the wait view it is as tall against the nation's standard as against its village's (`STANDARD_SHARE`, four fifths of the pole). Behind a line in a battle scene it has the same world size (`battle.mjs CHARACTER_STAND.unit`; on a narrow stage at most the room behind its rear rank). It stands upright on the tilt (`map/tilt.mjs standing`), on a soft shadow (`paintContactShadow`) and a ring as wide as its stance: bright gold with an ivory core and a dark keyline for the viewer's own (`leader-art.mjs YOURS`), ivory for another player's.

**Where it stands (`characterSpots(own, tier, unit)`, first choice first).** The viewer's own: to the right of the standard's pole, on the tile to the east (the village, its standard, its player); then to the left beyond the scaffold; then level with the hosts before the gate, outside the right-hand one and outside the left-hand one; last on the village's own tile at the foot of the gate road. Another player's: the same five by its smaller village, with no standard and no scaffold. `characterSpot` takes the first spot at which the figure covers no host (`coversHost`) and whose hex is open ground (`open`: painted land the viewer has surveyed, no water, wood or mountain, no site, camp or Seat on it; `map/sprites.mjs openGround`); the last spot is on its own tile and may always be taken. **The rule of the ground:** with water, a wood or a mountain next door the character stands somewhere else, and with none of the tiles next door open, on its own village's tile.

**The landing.** At a landing (`fx` bus `landing`, said by the map when the colour starts to flood) the character waits for the land; the standard falls first; then the character comes forward its last three steps to its place on the walk sheet, from behind and a little to the left, and stands (`LANDING_WALK`, `walkFrom`, `characterPose`). **The walk is as long as the clip's steps:** the sheet's planted foot says how far a cycle carries the body (`stride` of the cell's width along `way`), the path is `cycles` of that, and the clip's phase is the distance covered, never the time, so the feet do not slide; a start on another tile whose ground is closed makes it half as long. A longer walk needs a clip with a longer stride (DECISIONS ZQ8).

**One place at a time (`takenByScene`, `onstage.mjs`).** A battle scene shows each nation's character behind its line. While a scene is on stage a character does not also stand beside its village if the scene is on its village's tile, or shows the viewer's own character with one of the viewer's own hosts, or shows the same character within two hex radii, or reaches the place it stands; it gives way over 0.3 s and comes back when the scene has left (DECISIONS ZQ7). `battle.mjs` leaves a note of what each tile's scene has on stage (`noteStage`: its reach, its characters, their hosts; `fx/battle.mjs` says for how long on the effects clock), and `characterTokens` reads the notes (`stagesNow`); the two painters do not import each other.

**Sheets.** Two sets: `art/leaders3d/motion-v1/sprite` (the owner's package, 256 px frames, byte for byte) and `sprite@2x` (the same clips rendered by the owner's own script at 512 px, the idle with eight frames; `docs/frontier/art/leaders3d/STAGE.md`). `leaderMotionPick` asks for the 2x set when the cell is drawn 205 device px wide or more (`LEADER_SHEET_2X_FROM`) and for the 1x set below; a finer sheet that has been asked for serves a smaller figure too, so one figure fetches one sheet (until it is here a 1x sheet that is here already is drawn); if a sheet fails the other set stands in. They are fetched lazily (the viewer's nation's idle sheet as soon as the nation is known, in the set the hero frame of this screen calls for; the walk sheet while a landing is on its way; another nation's idle sheet when its village is selected, in the set its own smaller size calls for; a battle's three sheets a nation when the scene is staged, never coarser than the hero frame's set: `askPx`, `preloadBattle`) and decoded before they are called ready; a figure comes in over 0.3 s from the first frame its sheet is here, so it never pops. **A standing figure breathes** (`LEADER_BREATH`: 3% taller and 1.2% narrower about its feet on a two-second sine): the package's Idle clip moves less than a pixel of a 512 px frame, so the frames alone read as a still; the breath is the client's and is off under reduced motion (set `rise` and `narrow` to 0 to show the frames as they are). Reduced motion: the first frame of the idle sheet, no walk, no breath, there at once.

In a battle scene (`battle.mjs`) each nation's side has its player's character behind its formation, facing the enemy: the attack sheet on an exchange its side wins, the hit sheet on one it loses, idle between (`exchangeWinners`, `characterAct`); a camp has none.

## Host art

The owner will hand over the armies' art later. **One function draws a host's figure everywhere: `minis.mjs paintMini(ctx, x, y, s, kind, opts)`.** The board's tokens (`units.mjs paintToken`), the columns and musters of the set pieces (`fx/pieces.mjs figureFlat`) and the battle scene (`battle.mjs paintFigureFlat`) all call it and nothing else reads the sheets (a test pins both). It takes the feet's place `(x, y)`, the token's height unit `s` (world px: on the board `hoststage.mjs hostSize(kind, {groups, village})`, so the figure fills most of its hex as drawn: measured 72–101 % of the hex's drawn height at zoom 1 by kind with today's sheets, 61–78 % with the mobs-v1 pack; the per-kind numbers are in `hoststage.mjs HOST_FILL` — smaller beside a village or a building and where nations share the tile; `RADIUS * 0.66` before WYL-16; a layout's figure height in a battle), the unit kind, and `{faction, face (±1), step (0..1), walking, alpha, lunge, own (the gold ring), pulse, shade (how much of a baked ground shadow is kept), camp (a fighter of the neutral camp), flash (a blow's light), idle (a standing figure's breath and weight shift `{sx, sy, dx, frame}`, from `hoststage.mjs hostIdle`: still unless motion is full)}`; it returns false until its sheet is here, and the caller then draws the old canvas figure (`units.mjs unitFigure`) or only a shadow.

To plug in new art, change `minis.mjs` and nothing else. Today's sheets are `art/units/@1x|@2x/units_<faction>.webp`: one sheet a nation, 6 columns (facing right: standing, step A, step B; then the same three facing left) by 8 rows (`MINI_KINDS`: spearman, archer, horseman, pikeman, crossbowman, knight, scout, settler), square cells of 160 px (@1x) and 320 px (@2x; chosen when a cell is drawn larger than 150 device px). A cell spans `MINI_CELL_U` (2.42) token heights, so a standing figure is about 1.15 `s` tall; the feet stand at `MINI_ANCHOR` (0.42 of the cell's width, 0.74 of its height); the base's radius is `miniBaseR(kind)`. New sheets with the same layout only need the files replaced (and `hoststage.mjs MINI_EXTENT` measured again: the figures' height and width in the cell set their size on the board) (and the constants if the cell, the anchor or the figure's share of the cell differ). A different layout (more frames, a strip per motion as the characters' package has, no facing-left columns) needs `miniCell` (which cell for `{face, walking, step}`), `miniSheet` (which file) and the `drawImage` in `paintMini` changed, and `tintCell` / `campCell` / `softCell` follow because they cut the same cell. If the new art carries no baked cast shadow, `softCell` and the `shade` option can go and `paintMini` should draw a soft ellipse at the feet instead; if it carries no base disc, draw `units.mjs baseDisc` first. The unit cards of the panels are separate files (`art/units/cards/<faction>_<kind>.webp`, `miniCardUrl`).

```bash
node --test permutation-gateway/test/web-frontier-players.test.mjs permutation-gateway/test/web-frontier-leader-art.test.mjs permutation-gateway/test/web-frontier-leader-sprite.test.mjs \
  permutation-gateway/test/web-frontier-leader-motion.test.mjs permutation-gateway/test/web-frontier-leader-demo.test.mjs
```

## Procedural motion (char-motion, demo only, behind one switch)

(Owner r0ze 2026-12-11 00:16, Phase 1: procedural motion, no new art. Owner r0ze 2026-12-18: on by default in the walletless demo, Q-CM-8 a.) `charmotion-hook.mjs` is the ONE switch and the hook: `charMotionWanted()` reads `?charmotion=on|1|off|0` (else `CHAR_MOTION_DEMO_DEFAULT`, true); `charMotion()` is what the shared painters ask — `units.mjs paintToken`, `map/marcher.mjs paintMarcher`, `onboard.mjs paintCharacter` / `paintStanding` and `fx/pieces.mjs figureFlat`. It is null on every page that never installs the motion (local play, the devnet page, the demo with `?charmotion=off`), and then each painter takes exactly the path it took before the hook existed (pixel-identical: `demo/char-motion-check.mjs --mode identity`).

`charmotion.mjs` is in the demo's lazy chunk only (`demo/src/pathfx-lazy.mjs`, started by `demo/src/page-app.mjs`). What it moves, every pose a pure function of the effects clock and the figure's own phase (`CM_*` hold the numbers):

| Who | Motion |
|---|---|
| a standing host | a deeper breath (2.6 % up), a weight shift every 5–9 s (the step frame and a 2.2 % sway), a look-around every 9–15 s (0.9 s on the sheet's other facing) |
| a marching host / a set piece's column | a stride (4.5 % lift, a squash at each foot-plant) and a dust puff behind the feet at every plant (0.5 s, up to 0.18 of the figure across, earth tone at 42 %: the owner's Q-CM-3 (a)) |
| the character standing | a weight shift with a lean that follows it (6.2 s) and a glance every 10–14 s; never mirrored |
| the character walking | a dust puff at each plant of the walk clip |
| a victory (a won battle on the bus, a village or camp the viewer took) | the winners' hosts on the tile, and the viewer's character within 2 hexes, hop twice (crouch, jump, landing squash); a host's base ring stays on the ground (`minis.mjs paintMini` `idle.dy`) |
| a host forming up (Muster / Train: the ghost token) | drills: a thrust, a hold, a step back and a stamp with a puff (1.25 s) |
| the viewer's village at work | a builder hammers at each scaffold / plot under way (chips at each blow); farmers hoe a finished farm's tile and the fields that carry sheaves; at the viewer's Harvest they hop and chaff rises |
| the viewer's own march on its road (Q-CM-5 a) | the walking column of `map/marcher.mjs` (the character at the head of a file) on every season's road, not only a conquest season's (`map/fmap.mjs`: main's `F.KB` line, then the hook's) |
| a battle scene (Q-CM-7 a, `battle.mjs`) | dust under figures that walk (the deploy, a retreat); the side that holds the field cheers (two staggered hops) once the losses are told |
| village life (Q-CM-7 a, `map/villagelife.mjs`, behind its own `?villagelife=on` too) | walking villagers bob with their stride, standing ones sway; carts jolt — switched by `setVillageLifeMotion` (village life imports nothing new) |
| travelers and caravans (Q-CM-7 a, the demo's `travelhud.mjs` / `economyfx.mjs`) | a walking traveler's marker steps, a standing one breathes (CSS under `html[data-charmotion="full"]`, none under prefers-reduced-motion); a caravan's cart jolts along its glide |

Reduced motion and Effects off: every pose is null (the still figures) and the work painter draws nothing.

## Using it from another page (replay)

The map draws people itself when its source has `people()`:

```js
import { createRoster } from './people/roster.mjs';
import * as scene from './people/scene.mjs';
const roster = createRoster({ base });            // roster.ensure(d) for each open ring
source.people = () => ({
  departures: scene.departuresAt(records, overviews, bell),
  explores: scene.exploresAt(records, overviews, bell),
  nameOf: scene.namer(roster, { bell }),          // only owners founded by `bell`
  columnLabel: d => `Arrives at bell ${d.arriveBell}`,
});
```

A canvas overlay that draws its own scene can call `paintPeople` and `paintNameTags` directly instead, with tiles of the form `{x, y, p, pq, idx, site, state, owner, tier, fog}`.

## The lords and the life of each holding (`life.mjs`)

The chronicle is public. Each holding's record is built from these entries:

- HARVEST, BUILD (item, `done_at`) and TRAIN (unit, n, `done_at`), keyed by P, Q, site.
- MUSTER, DEPART and EXPLORE, through the host id.
- SETTLE.

Every record the page reads is folded in with `updateLife(map, records)`. `lifeAt(rec, bell, now)` then says what is visible:

| Field | Meaning |
|---|---|
| `lord`, `doing` | The lord is out (they acted in the last 2 bells) and what they are doing |
| `building`, `training` | Work is under way: `now < done_at` |
| `harvesting`, `working` | Carriers for 1 bell after a harvest; field hands for 6 bells after it |
| `liveliness` | How many townsfolk are out |

`crowds.paintPeople` draws from this. Pass these four options:

- `life`, the map
- `bell`
- `now`, in chain seconds
- `lordOf(p, q, site)`, which returns the holder's identity so the lord wears their own face

The page also ties `paintNameTags({present})` to the same map, so lords who are out are named from afar.

### In the replay page: the life of a past bell

The replay already reads the season's records bell by bell. Fold them into one map as the playhead moves, and ask for that bell:

```js
import { updateLife } from './people/life.mjs';
import { bellEnd } from './clock.mjs';
const life = new Map();
// whenever the playhead passes bell b: fold that bell's records (the replay reads them anyway)
updateLife(life, recordsOfBell(b));
source.people = () => ({
  ...otherPeopleInputs,
  life, bell: shownBell,
  now: bellEnd(genesisTs, shownBell) - 60,       // inside the bell shown
  lordOf: (p, q, site) => { const o = roster.ownerOf(p, q, site, shownBell); return o ? identityOf(o.tag) : null; },
});
```

Going back in time needs the map rebuilt from the start, or a snapshot per bell. A record only moves a holding forward, so folding from bell 0 up to the shown bell is always correct. The design session checks this with a script that rebuilds bell 592 from the 41040 log.

Tiers come from the roster. Its 16-byte site carries the tier, and `roster.tierOf(p, q, site)` reads it. The far view uses them without loading provinces.

### The season replay's people and battles (people/replay.mjs, UI plan F3)

The replay page reads per-bell overviews and, at tile detail, the envelopes of the bell shown — and nothing else. `createReplayPeople` turns that into the map's `people()` input: holders' names founded by the bell shown (the roster), tier names, and the battles of the bell the playhead enters (ClashInputs of the envelope, the province before and after), played fast:

```js
import { createReplayPeople } from '../people/replay.mjs';
import { createRoster } from '../people/roster.mjs';
const roster = createRoster({ base, onChange: () => map.invalidate() });  // roster.ensure(d) for each open ring
const rp = createReplayPeople({ roster });
// in source():
people: () => rp.at(S.shown, { envelopes: visible.map(([p, q]) => S.provinces.at(p, q, S.shown)), before: (p, q) => S.provinces.at(p, q, S.shown - 1)?.province ?? null }),
// in enter(b):
rp.enter(b);
```
