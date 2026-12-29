# Walletless demo (static)

One URL, no wallet, no sign-up, no server, no chain: the real Wylls page plays a
sample world that runs inside the browser.

**How to play it** (the goal, the guide, camps, travelers, saving — for players): [docs/frontier/PLAY-DEMO.md](../../docs/frontier/PLAY-DEMO.md)
(日本語: [PLAY-DEMO.ja.md](../../docs/frontier/PLAY-DEMO.ja.md)). This file is for building and hosting it.

**Online matches** (online-match, rebuilt from #761 by the Cursor agent): several people in one War, the built-in rulers
in the empty seats. Nothing to install and no account; nothing to host either — the page stays static. Solo play sends
nothing; only after a person presses **Play online** (`src/onlinebtn.mjs`, a small lazy chunk that opens nothing) is the
online chunk (`src/matchplay.mjs`, `matchnet.mjs`, `matchroom.mjs`, `matchsync.mjs`) fetched from this host, and it then
contacts the public trackers `wss://tracker.openwebtorrent.com` and `wss://tracker.webtorrent.dev` (offers / answers
AES-GCM-encrypted with a key from the match code, the room as a SHA-256 hash: the trysteroJS "torrent" approach), the
STUN servers `stun.l.google.com` and `stun.cloudflare.com`, and the other players directly (WebRTC data channels; tabs on
one computer also hear each other through a BroadcastChannel). Lockstep: the room creator's browser keeps the clock and
the one numbered list of orders; every browser runs the same seeded world and applies order k at the creator's clock
reading for k (`src/save.mjs` createClock `pin`). A room's page (`?room=`) keeps its storage in memory
(`src/onlinestore.mjs`) and has no save. Test switches: `?net=local` (BroadcastChannel only), `?ice=none` (no STUN),
`?wait=N` (lobby seconds), `?online=0` (no button). Checks: `test/web-frontier-online-match.test.mjs` (the same war from
every viewer, seeds × seats; orders; the clock; leave; the bridge seat) and `online-match-check.mjs` (2–3 browser contexts,
muted; `--net relay` answers the tracker addresses inside the script, nothing leaves the computer).

```sh
cd permutation-gateway/demo
npm ci --ignore-scripts
node build.mjs            # → dist/ (≈ 5,100 files, 52 MiB + the 27 MiB music pack; sizes below)
node check.mjs            # key-free checks of dist/ (CI runs these)
node serve.mjs --port 41751 --prefix /play/ --gzip   # try it: http://127.0.0.1:41751/play/ (--gzip: as static hosts send text)
node smoke.mjs --loop     # Playwright play-through (signs with the page's test Dev Wallet: manual key-tests job only)
node smoke.mjs --origin https://r0ze998.github.io --prefix /wylls/ --path frontier/index.html --act [--mobile] [--lang ja]
                          # the same, AT the Pages host name (routed in the browser): no wallet prompt, one order
node smoke.mjs --origin https://r0ze998.github.io --prefix /wylls/ --pre-join   # stops at the start button; only the load-time Ed25519 test (seed 0x07, fixed text) signs, once: runs on every PR (ci.yml walletless-demo, Q-FDW-1/2)
```

`npm run build:demo` in `permutation-gateway/` does the install, build and check in one go.

## What is in `dist/`

- A copy of `permutation-server/web/` — the same HTML, JS modules, CSS, art, Japanese/English text and
  `frontier.wasm` rules kernel the live page uses.
- `index.html` — the URL to share; it opens `frontier/index.html` by a relative link.
- `frontier/app.bundle.mjs` + `frontier/chunk-*.mjs` — the page's ≈ 480 ES modules bundled by esbuild (minified,
  split at the page's own dynamic imports; entry `src/page-app.mjs`, which runs the real `app.mjs` unchanged). Every
  game page loads `app.bundle.mjs` instead of `app.mjs`, so a cold load asks for a few dozen script files instead of
  several hundred. Sizes on main 56e003828 (2026-12-23; a fresh local build of that tree;
  `build.mjs` and `check.mjs` print them): 481 modules → 100 files, 4,669 KiB; first-load script 4,607 KiB of the
  4,608 KiB budget (4,717,838 bytes, 754 under it: 63 page-bundle files 3,955 KiB + the world bundle 636 KiB + the map
  changes' 2 files 16 KiB; it was 4,538 in 46 files on 808b513c1, 2026-12-09 after merge train 11, and the train-4
  figure was 4,576 before lazy-budget-2 below took 68 off); style
  sheets 541 → 364 KiB; `dist/` 5,117 files, 52.3 MiB without the music pack (`check.mjs --max-mib`, 60) + 27.5 MiB of
  music. The copy GitHub Pages served on 7a15e15dc (train 9) measured 4,516.9 KiB of first-load script in 46 files
  (loop-play81). A cold load of the live page on 808b513c1 took 0.73 s, 250 requests, 2.1 MB transferred
  (loop-play83, one desktop run in headless Chromium; not a budget). Each module's `import.meta.url` is rebased at build time to where the module lives, so
  its art, style sheets, wasm and seal workers resolve as before. The module files themselves stay in `dist/` (the
  seal workers and the council page load them). A test must not import `fstate.mjs` etc. by URL (that is a second,
  idle copy): the bundle's own instances are on `__wyllsDemo.modules` (`fstate.mjs`, `map/fmap.mjs`, `fgeo.mjs`,
  `../map.mjs`). Style sheets are minified in place.
  The BLS12-381 pairing code (`sdk/vendor/noble`, ≈ 68 KiB; only sealing a wide march needs it) is a dynamic chunk
  (lazy-budget): a reveal check reads `commitWide` from `seal-wide-commit.mjs`, never `seal-wide.mjs`; `check.mjs` fails
  if the code's hash-to-curve tag shows up in a first-load file.
  Two more cuts (lazy-budget-2, −68 KiB, no change in play): the chronicle's log reader (`flog.mjs`) reads the
  generated vector-free table `sdk/frontier/abi-v2-log-kinds.mjs` instead of `abi-v2-logs.mjs`, whose ABI test vectors
  (≈ 30 KiB of hex) were in both the page bundle and the world bundle; and the battle aftermath (`fx/aftermath.mjs`) is a
  dynamic chunk, loaded by `fx/aftermath-load.mjs` on idle or at the first battle (bus events heard before are replayed at
  their own seconds; a failed fetch is retried under `../chunk-….mjs?retry=N`, the slot `build.mjs` fills). `check.mjs`
  fails if `__wyllsAftermath` or the vectors' `body_without_tail` field shows up in a first-load file. The world bundle's
  bytes change with it, so the demo's world id changes once (saved demo worlds start fresh, as with any world-bundle change).
  The server pages' English (first-load-trim, −69 KiB, no change in play; world bundle and world id unchanged): `lang.mjs`
  merges every English dictionary, also the lobby / inspector / faction drawers / pages ones
  (`lang/en-{core,lobby,play,inspector,drawers,pages}.mjs`) of which the game page asks for only a few keys. `build.mjs`
  splits those six (`src/langsplit.mjs`): a key stays in the first load if every word of it is in the bundle's own code
  (built once more with the dictionaries empty), a world-side `demo-*.js` or a page's markup; the rest (≈ 630 keys, a
  70 KiB chunk, `src/lang-rest-table.mjs`) is fetched once the page is idle (`src/lang-rest.mjs`) and merged by
  `lang.mjs` `addEnglish` — a key asked for before that re-renders the page in English when it comes. `build.mjs`
  prints the split; `check.mjs` fails if the chunk's mark `__wyllsLangRest` shows up in a first-load file. The
  unbundled pages (local play, the server pages) keep every dictionary whole: the source table is empty.
  The launcher's start page (launcher-page first-load trim, 2026-12-28, −51 KiB, no change in play; world bundle and world id
  unchanged): `app.mjs` opens it before the game for `?localPlay=1` on a loopback host, when a test world's launcher on the
  player's own machine serves the page (`flocalplay.mjs` `openLocalPlayGate`). No launcher serves this demo and nobody can
  come to that page here, so `build.mjs` leaves the one line that opens it out of the bundle's copy of `app.mjs` (it stops
  if the line is not there exactly once), and `check.mjs` fails if that page's class `local-play-connect` shows up in the
  page bundle. The pages served from the sources are unchanged.
  The WYL-16 path effects (economyfx, pathexplore, pathchron, diplomacyfx, pathfx-science, pathtiles-hud) are ONE
  dynamic chunk, `src/pathfx-lazy.mjs`, asked for by the first-load script as it runs (lazy-pathfx, Q-MQ66-6 (b);
  on a normal link it is in within seconds, on Slow 3G ≈ 5 s after the nation buttons): the
  first-load budget in `check.mjs` (4,608 KiB, `--max-js-kib`) counts the entry and its static imports, the world bundle,
  and — since the path map changes are on by default (#595) — the map overlay's chunk (`maphud.mjs`, with what it
  imports statically) and `frontier/demo-mapchanges.js`.
  One loader, `src/pathfx-load.mjs`, serves the page and the goal card (fix-lp76, Q-LP76-1/2 (a)): a failed fetch of
  the chunk is retried ONCE — on the browser's `online` event or ≈ 15 s later — under `chunk-….mjs?retry=1`
  (Chromium and WebKit keep a failed module fetch, so the same URL would never be asked again; `build.mjs` writes the
  chunk's file name into the loader, `check.mjs` holds it); the card does not wait for the retry. Effects that start
  after the player joined replay the join's fog-lift once if it is younger than ≈ 10 s (`pathexplore.mjs`).
  `node fix-lp76-check.mjs` plays both cases in Chromium and WebKit against `dist/` (local; needs
  `node node_modules/playwright-core/cli.js install webkit`; every page silenced in-page as well as by `--mute-audio`).
  The on-tile props (tile-props: `src/tileprops-hud.mjs` → `web/frontier/map/tileprops-scatter.mjs`, decoration only)
  ride the same chunk; their art (`art/tileprops/`, 70 sprites × 3 sizes, ≈ 585 KiB) is fetched sprite by sprite when a
  tile that carries one is first drawn. `?tileprops=off` loads none of it. `node tile-props-check.mjs` takes the
  before/after pictures and the frame rates (docs/frontier/TILE-PROPS.md).
  The SEA and the river (demo-sea, owner Q-TW-2 (b)): `src/tilesea-start.mjs` → `web/frontier/map/tilesea.mjs`, in the
  same chunk. The map paints the first ring that is not open (ring 3: no province, record or rule there) as sea within 2–3
  tiles of the land — deep water two or more tiles out, the shore dressed by tile-water (reefs and shoals on temperate
  coasts, the climate's own water elsewhere) — and draws one river (8 fixed land tiles of province 0,2, the page's river
  art) whose mouth is a delta. Decoration only: the world bundle, the world id, the rules and every number are the same
  (the survey sees the sea for the fog but does not count it). `?tilesea=off` (or `?tiles=off`): bare paper past the land.
  The rest of the tile work is lazy in the same way (tiles-all; player's view: docs/frontier/PLAY-DEMO.md §5c):
  the ground's looks and biomes (`src/tilelook-start.mjs` → `map/tilelook.mjs`, art `art/looks/`), the path-linked
  buildings (`src/pathtiles-hud.mjs` → `map/pathtiles-variety.mjs`, art `art/paths/<size>/v_*.webp`) and the ambient
  tile effects (`map/tilefx.mjs`, installed by `src/page-app.mjs`) ride this chunk; the terrain edges are a chunk of
  the map painter's own (`map/sprites.mjs loadTileEdges` → `map/tileedges.mjs`, no art), fetched only after
  `src/page-app.mjs` calls `enableTileEdges()` — local play and the devnet page never do (every tile feature is demo only). Only the switch list
  `map/tileswitch.mjs` (it imports nothing) is in the first-load script. Switches, `off` or `0`: `?tileart`,
  `?tileprops` (alias `?props`), `?edges`, `?pathvariety`, `?tilefx`, `?tilefields` (#625: the regions' village fields,
  `map/tilefields.mjs` in the same lazy chunk), `?tilewater` (#629: the water's looks, props and effects,
  `map/tilewater.mjs`, started by `src/tilewater-start.mjs` from the same chunk), `?tilesea` (#631: the sea and the river, above), `?tileweather` (#634: rain, snow, ash, sand and mist over the land, `map/tileweather.mjs`; also off with Effects off), `?bigbld` (#649: the big buildings, below); `?tiles=off` is all ten. One switch works the other way round, OFF unless asked for: `?villagelife=on` (village-life-fx: villagers, carts between own villages, hearth lights, market bustle — `map/villagelife.mjs` from the same chunk, `tileSwitchOn`; `?tiles=off` still wins; check: `village-life-check.mjs`). Apart from that list:
  `?pathtiles=off` (no path art at all) and `?bld2=off` (the bigger village buildings, `src/buildings2-hud.mjs`) take
  `off` only. Checks (headless, muted, no port): `node tiles-all-check.mjs` (main vs each switch vs all, fps, world
  comparison), `tile-art-check.mjs`, `tile-edges-check.mjs`, `tile-paths-check.mjs`, `tile-fx-check.mjs`.
  The big buildings (multitile-bld; owner Q-MTB-5 (b), 2026-12-09: **on by default** in this demo): `src/bigbld-hud.mjs` →
  `web/frontier/map/bigbld.mjs`, in the same chunk. A complete great work is drawn as one sprite over 3 hexes, the world
  council's hall and the observatory academy over 2 — only where the building's own tile is surveyed land in the tile
  view (`shown` in `map/sprites.mjs`: not cloud, survey level 2 or more, not the hero's tile) and the neighbouring hexes
  are free surveyed land, else the one-hex art as before (so a nation's buildings on land you have not surveyed stay
  one-hex); a host or the selection on a covered hex fades the sprite to 50 %. Decoration only: the building
  still stands on its one tile for every rule, number and record. Its art (`art/bigbld/`, 18 sprites × 3 sizes, ≈ 220 KiB)
  is fetched sprite by sprite when one is first drawn. `?bigbld=off` (or `?tiles=off`): the one-hex art, none of it loaded.
  Only this demo starts it: a local world and the devnet page draw the map as before. `node bigbld-check.mjs --shots DIR
  [--phone]` plays the default address, `?bigbld=off` and `?tiles=off` in muted headless Chromium.
- `frontier/demo-world.js` — `src/boot.mjs` bundled by esbuild (the page's modules it borrows — keys, codecs, clash
  arguments, clock — are marked side-effect free there, so it carries no text tables or UI: ≈ 636 KiB on 56e003828 (611 on 808b513c1; 640 before lazy-budget-2); `check.mjs` allows under 1,024): the screenshot suite's sample world
  (`screens/liveworld.mjs`: M1 rules in the real herald/relay shapes, clashes by the same `frontier.wasm`, other
  nations by a seeded script) plus a `fetch` shim that answers the page's `/h/*`, `/gw/*` and `/coop/*` reads in
  the page. Any request to another origin is refused (`walletless demo: no network`). Each game page loads it
  before `app.mjs`.

It works from any static host and any path prefix (`/`, `/play/`, `/wylls/`). It does not work from `file://`
(Chrome refuses module scripts and SVG `<use>` there).

## The world

- `createLive({opening, territory, nations, landUpkeep, landClaim, …})` (the page's full list is in `src/boot.mjs`: also `travelers`, `camps`, `goal`, `science`, `economy`, `exploration`, `diplomacy`): the guest picks one of six nations and gets a
  first village at once; every nation has an AI village (`nations`) that marches into the guest's province.
- Land is the live game's single-tile claim (`landClaim`, demo-claim-1, Q-WD-4): no tile is taken on arrival. The
  village card's "Your land / あなたの土地" card (`web/frontier/screens/sampleclaim.mjs`, built from the real card's
  parts) lists the provinces in reach; "Claim a tile" shows the cost (ore, and the tile's food upkeep), the
  preview's own "Claim a tile" claims at once. The judge is the kernel's (`web/frontier/sampleland.mjs`:
  frontier-abi `judge_claim` + permutation-rules `may_claim` through `territory-rules.mjs`, numbers TERRITORY_V1:
  10 ore + 2 % per tile owned, reach 3 from the home / an own tile / the nation's land, one a turn, none while
  upkeep is unpaid). The real V1 food upkeep (`landUpkeep`) is paid from the first village, and the land
  logistics horizon on the card follows every claim. The other nations' villages claim too, by the same judge.
  Simpler than the program: every province of the demo map (rings 0–2) is territory land (the program's is ring
  129 and out), the camp's tile stands for the keep's, nothing is signed, and tiles do not change hands in battle.
- A turn lasts 12 s (`--turn`), the first turn begins 3 s after load (`--delay`). A reload continues the saved
  world (see Save / resume below); without a save, or with an old or damaged one, it is a new world (same seed) and the
  demo clears its own `ps-*` storage at load, keeping only the language and the UI sound's mute (`ps-ffx:v1`, r0ze
  Q-BGM-3).
- The guest signs with the page's test Dev Wallet (`screens/world.mjs` `storageFor`: the sample world's fixed seed and
  `ps-wallet`, kept in this browser only; it never reaches a chain). The real page offers that wallet only on a loopback
  host (`frontier/config.mjs` `dev`), so `build.mjs` bundles `config.mjs` with `dev` true: the demo offers it on any
  host. Before fix-demo-wallet-p0 it did not, and on GitHub Pages the nation picker asked for a wallet ("To begin,
  connect a wallet first."); every earlier smoke ran on 127.0.0.1 and passed. `smoke.mjs --origin` runs on the real
  host name; `build.mjs` fails if the `const dev = LOOPBACK(host);` line it replaces moves.
- The pre-join screen has no tag next to "Choose a nation" (ui-trim-1217: it said "Playable demo · free, no sign-up" /
  "Practice war"). A demo world does not show the test-world end turn (1,008) while it is ahead (join screen, standings card), and
  hides the map's "Records" button (a demo has no recorded wide world).
- The season record carries `sample.demo = {live}`: the page's tag says "Playable demo / 体験版" and, only when
  `--live-url https://…` is given, links the live world ("The live world / 本物の世界へ"). There is no default: the
  label promises a world to play, so it must not point at the source repository (Q-WD-1).
- **Join the real world** (item 25-2, owner r0ze 2026-12-07 Q1 b / Q2 a): with `--live-url` the title scene, the result
  screen (`goalhud.mjs` `realWorldHtml`) and the tag's live link go to the live world with the fragment
  `#wylls-from=demo&nation=N&lang=xx` (`web/frontier/realworld.mjs` `bridgeHref`): the guest's language and nation only,
  never the Dev Wallet seed, the in-game key, the save or the world id. The real page reads it once (`readArrival`),
  removes it from the address bar, chooses that nation and shows a guest entry with no wallet until the guest asks
  (`screens/join.mjs` `guestJoin`). The walletless Join itself is item 25-1's (`SPONSOR_PATH`, `GUEST_JOIN_READY` false:
  a stub here). `node realworld-fit.mjs --dir DIST --live URL [--real-port 41310] [--shots DIR]` checks it in a browser
  (390×844, 667×375, 1440×900, EN + JA).
- Hosting: put the demo on an origin that never serves the real page. The demo clears every `ps-*` key of
  its origin's `localStorage` (keeping only `ps-lang` and `ps-ffx:v1`) whenever it starts a fresh world (no save, an old one, or
  Start over), so on a shared origin it would wipe the real page's saved wallet choice and in-game key.

## Bandit camps (demo-npc-camps)

`createLive({camps: true})` (boot.mjs turns it on; off for every other caller): bandit camps ("Barbarian camp" /
「蛮族の野営地」, the page's own word) that a player marches on and beats for loot. The rule's numbers are
`DEMO_CAMPS` in `permutation-server/web/frontier/democamps.mjs` (pure; the world and the page read the same file).

- **They are the program's camps**: the Province's one Camp record, a neutral garrison in the clash the page's
  `frontier.wasm` resolves, cleared when an arrival beats it (`camp_mask`; the program's 10 Works go to the winner as
  before). Nothing of the march or the clash is new. The program's day check (camp.rs `place`: chance ½ a game day,
  100–400 troops, ring 2 only) is switched off by `NEXT_CHECK_DAY` = 0xffffffff (the kernel then skips it too).
- **Placement**: one camp in every ring-1 and ring-2 province (18), on the passable tile farthest from every village
  site (taken or free; ≥ 3 tiles on this map), in ring 1 at least 3 tiles from the centre (the flag castle's place);
  ties by a fixed hash. Deterministic: the same map every time.
- **Defenders**: 300 + 200 per province between the camp and the player's first village (300 / 500 / 700 / 900 /
  1,100), set at the first resolve after the village is placed (700 before it).
- **Loot** (the demo's; the program pays only Works): food 0.3, ore 0.1, gold 0.05 per defender the camp had when the
  clash that cleared it began, into the winner's first village (a full store takes less). A camp of 300 pays 90 food,
  30 ore, 15 gold — enough to train about 150 Spearmen. The battle report shows it (`demoCamp` on the clash record).
- **Comeback**: 20 turns after it is cleared, on the same tile, once no host stands there and no arrival is bound for
  it, 20 % stronger each time (cap 1,500). A host left on the tile keeps it away.
- **On the page**: a tent marker with the defenders over every standing camp, also under the fog (`src/camphud.mjs`;
  the page draws a camp only in sight); the tile card says the camp and "Loot if beaten: …"; the guide's march step says
  what the tents are. The AI nations never march on a camp (Q-NPC-1), and camps never leave their tile (Q-NPC-2).
- **Save**: nothing new is saved. The save is the world's inputs, replayed (below); the camps are part of the
  deterministic world, so a reload makes them again — cleared, comeback turn, loot and all (`smoke.mjs --camps --reload`).
- `node camps-playtest.mjs [--nation all] [--turns 75] [--strategy hunter,reckless,none] [--ratio 0.9] [--chunk 500]
  [--set baseTroops=…,perProvince=…,lootMilli=f:o:g,regrowBells=…]`: headless games in Node (the numbers'
  playtests: reports/demo-npc-camps.md).
- `node smoke.mjs --origin https://r0ze998.github.io --prefix /wylls/ --path frontier/index.html --camps --reload
  [--lang ja]`: the browser play-through (train, form a host, march on the nearest camp, the report's loot, reload);
  it signs with the page's test Dev Wallet like `--loop` (manual key-tests job). `--pre-join` checks the camps are on
  the map and signs nothing.

## Castle clip

When the player's nation takes a flag castle or loses one, that notice grows a **Share** button
(the castle's row on the goal card keeps it after the notice closes). Nothing is encoded until
the button is pressed, and a game with no such change does not record.

The clip is 10 seconds, 1280×720, 30 fps, silent, from the page's own rendering: about a second
on the castle with the previous owner's pennant, the battle the page already plays for that
clash (`people/battle.mjs`), then about two seconds with the new owner's pennant. The last
second carries a small "wylls" mark and `r0ze998.github.io/wylls`. The DOM HUD is left out.

The file is MP4 / H.264 (WebCodecs, or MediaRecorder `video/mp4` where that is what the browser
can encode). On a phone that can share a file, the button uses the Web Share API with the video
and a one-line post. Otherwise it downloads the MP4 and opens an X post with the text only — an
X intent cannot attach the video, and the button says to attach the downloaded file.

The sentence is `SHARE_TEXT` in `src/castleclip.mjs` (a take, or a loss, without naming one nation twice).
The picture is framed on that province's town, close enough that the pennant's colour is the thing you see.

## GitHub Pages (https://r0ze998.github.io/wylls/)

`.github/workflows/pages-demo.yml` builds `dist/` with `--base /<repo>/` and deploys it with `actions/deploy-pages`
on every push to `main` that touches the demo's sources (and by hand: Actions → "Walletless demo → GitHub Pages" →
Run workflow). It needs no secret. One-time: Settings → Pages → Source = "GitHub Actions". The repository variable
`DEMO_LIVE_URL` (optional, an `https://` page) becomes the tag's live-world link; empty = no link. The variable
`DEMO_DOMAIN` (optional, a bare host name of our own) builds for the root of that host instead (`--base /`, link
previews at `https://<name>/`); it changes together with Settings → Pages → Custom domain, in the order of
[docs/ops/OWN-DOMAIN.md](../../docs/ops/OWN-DOMAIN.md). Empty = the addresses here.

**Link previews (demo-ogp).** With `--site-url https://<owner>.github.io/<repo>/` (pages-demo.yml passes it; its
path must be `--base`) every page a link can land on — each top-level page (`index.html`, `404.html`, `spectate.html`) and each
`frontier/*.html` — carries the
Open Graph and X card tags (`og:title`, `og:description`, `og:url` = the site, `og:image`, `og:type` website,
`twitter:card` summary_large_image, `twitter:site` @wyllsOS) in its static `<head>`: crawlers run no script. The
picture is `og-image.png` (1200×630, a real screenshot of this demo; `dist/og-image.png`, its URL carries `?v=` + a
hash of the file so a new picture is fetched again). To make a new one: build as Pages does, then
`node og-capture.mjs --dir dist-pages --out <dir>` (headless Chromium at 1200×630, English: the picker, the village,
the map with and without the panels, and farther out) and copy the chosen PNG over `og-image.png` (keep it < 500 KB:
a 256-colour palette PNG is ≈ 300 KB). The copy is `OG` in `build.mjs`. `node check.mjs --site-url …` checks every
tag, the absolute URLs, the base path and the image; without `--site-url` the build has no such tags (and check.mjs
requires that).

Try the Pages layout locally: `node build.mjs --base /wylls/ && node serve.mjs --port 41850 --prefix /wylls/` →
http://127.0.0.1:41850/wylls/ (`serve.mjs` answers a missing path with `dist/404.html`, as Pages does).

## Trailer / director

A scripted take of the **live** demo, for a trailer made only of in-game pictures. There is no second renderer.
The address opts in; without it the page, the save and the camera behave as they always have (the director module
is not even fetched).

```
frontier/index.html?trailer=1
frontier/index.html?director=castle-storm&nation=0&hold=1
```

`?trailer=1` and `?director=castle-storm` play the same take. `nation` is the nation joined (0–5). `hold=1` waits
on the first frame until `window.__wyllsDirector.roll()` — the capture script uses that so the recording starts
on the action. A saved world is dropped for that load only, so the take is the fixed demo seed again.

What plays (`src/trailer/script.mjs`, 20 s, the same frame for the same second every run):

| Shot | Master take | Picture |
|---|---|---|
| border | 0–2 s | the border, held: red on its side of the line, purple on the castle |
| march | 2–5.6 s | the red army steps hex by hex up to the castle |
| clash | 5.6–7.6 s | the two lines meet on neighbouring hexes |
| fall | 7.6–10.4 s | red stays on the tile and its colour spreads out from it |
| counter | 10.4–13.8 s | the purple army marches back in from its own land |
| retake | 13.8–17.2 s | they meet again, and red leaves the tile |
| payoff | 17.2–20 s | the camera eases out; purple holds |

The whole film is 20 seconds. The camera holds on the border through the march and both fights, and pulls out only after the retake. Troops are the game's miniatures, drawn large, with the nation's colour under them and a banner. The castle is the game's keep, walls and towers, not only a flagpole.

The camera is the map's own (`FrontierMap.flyTo`, eased inside each shot). Troops are the game's miniatures
(`people/units.mjs`), buildings are `paintBuildingTile` (`map/tilebuild.mjs`, the painter from the buildings-on-tiles
work), and the castle standard is `paintBanner`. The HUD, the turn dial, castle timers and every other text
overlay are hidden for the take. The land, villages and fog under the shot are the running demo (six nations,
five of them played by the AI).

The fall and the retake are the script's timing on that world, not a rules resolve. A real flag-castle hold in
this demo is many 12-second turns, so a 20-second take cannot wait for the judge and still cut on the same frame
twice. The standard is the map's own banner painter, planted on the village of the farthest flag castle (a nearer
castle sits on the first village's doorstep, so the march would not read as an advance; the castle tile
itself is often open ground beside its town). The goal record is not rewritten, and with
the mode off nothing about castles changes. The sheet's compass rose is part of the map, not a HUD dial; there
is no turn counter and no caption.

Record and cut (Playwright steps the director, one screenshot a frame, then ffmpeg). Build first, as for any other demo check:

```sh
cd permutation-gateway/demo
npm ci --ignore-scripts
node build.mjs
node test-trailer.mjs          # the script: deterministic, 20 s cut, 60 fps × 20 s, opt-in only
node capture-trailer.mjs       # → trailer-out/take.mp4 (20.000 s at 60 fps), trailer.mp4, shots/
node capture-timelapse.mjs     # → trailer-out/timelapse.mp4 (22.000 s at 60 fps)
```

`capture-trailer.mjs` serves `dist/` and opens the page at 1920×1080. It does not record the wall clock. For
each of the 1,200 frames it calls `__wyllsDirector.present(i/60)`, which sets the script clock, the effects
clock and `performance.now` to that second and paints once, then screenshots. Frame `i` is the same picture
on every run. ffmpeg encodes those frames at 60 fps, so `take.mp4` is exactly 20 seconds. The cut follows
`EDIT` in `script.mjs`: the border, the march, the clash, the colour spreading from the tile, the purple march back, the retake (20 s). No titles, no audio. `trailer.mp4` and each shot are encoded
to stay under 15 MB (a 720p pass if 1080p will not fit); `take.mp4` is the full-quality master and
`take-preview.mp4` is the shareable copy of it. `trailer-out/` is gitignored. Chrome is `--mute-audio`.
`--fps 30` writes half as many frames.

`capture-timelapse.mjs` is a different film, the whole map from above. Dunmar sits the game out; the other
five nations are the demo's own AI, and the picture is whatever that game actually does. A castle's colour
is whoever held it across several turns, so a one-turn flicker does not repaint the province, and a change
spreads from the middle of the province outward. Claimed tiles are drawn as one band on the border of a
province, not as specks. The crown in the middle stays unclaimed. No text, no units, no HUD. It writes
`trailer-out/timelapse.mp4`.

`__wyllsDirector` on the page: `{ t, shot, ready, roll(), present(t), seek(t), duration, edit }`. `present`
paints that second and leaves the clock there. A watched page (`?trailer=1` without `hold=1`) still plays
on the wall clock.

## The saved world, and browsers without Ed25519 (demo-polish-2; owner Q-WD-6, Q-WD-8)

- **Save / resume** (`src/save.mjs`): the world survives a reload. What is kept in `localStorage`
  (`wylls-demo-save`) is the world's **inputs**, not its state: the clock reading of the page's first read, and every
  POST the page sent (signed join / orders / reveals, as text) with the world clock reading it was taken at and a
  digest of the answer. At load the same seeded world is made and the inputs are replayed at their readings; the
  world is deterministic, so it is the same world (every answer is checked against its digest). Only signatures differ
  (Safari's engine signs the same bytes differently each time), so an order keeps the one the page was given (`s`), and
  what the page asks after with it is answered as the order made again. The page's own
  `ps-*` keys (its guest wallet, in-game key, seal book) stay as they are, as in the real game. It is written after
  every POST, at every turn change and on `pagehide`.
- **One save per mode** (war-save-split, owner Q-VSW6-3 (b)): the classic demo (`?classic=1`) saves under
  `wylls-demo-save`, the war under `wylls-demo-save:war:2`, so opening one mode never takes the other mode's game away.
  The page's own keys belong to one game: the keys of the mode that is not open wait in `wylls-demo-page:<slot>`
  and come back when that mode is opened again (`wylls-demo-slot` names the slot whose keys are live; `save.mjs`
  `openSlot`). The war has ONE save, the war played last. A war nobody has given an order in pushes none aside: another seed (a
  challenge link, a typed `?seed=`) opened beside a war in progress writes nothing and keeps its page keys to itself (`createGuest`),
  and the nation picker says at every load that the other war is still there (`restore: 'beside'`; both seeds on the note's
  `data-war-*`). Its first order takes the place. A war that was only looked at (no nation joined: no input in its save) gives
  way without a word — nothing is lost. A browser from before the slots has its one save sorted once (`adoptLegacy`).
- **The war's former place**, `wylls-demo-save:war` (up to the page of 2026-12-28): read once, to say "from an earlier version" where
  the player looks for that war, and removed (`dropFormer`). A tab with that page still open looks at nothing and writes there at every
  turn, and once more as it is loaded again; under one name it wrote over the war played in the page of today. So when a page that is
  still open somewhere would write a save the next one must not lose, the next one saves under a new name.
- **One War in several tabs**: the page the player is at writes the save, and no other (`save.mjs` `take`). A tab left
  behind writes nothing over a War that was played on in another; when the player is back at it, it loads itself again,
  shows the newer one and says so. (Each tab wrote what it knew, and the older one could write last: 2026-12-29.) Each save has a
  mark of its own for this (`game`). Two wars played in two tabs: the one played last is kept, and the other tab says that its own is
  not. The classic demo has kept its place: a tab with the page of before the marks, closed last, still leaves the older game there.
- **Versions**: `v` (the format) and `world` (sha256 of what a saved world is made again from — the world, its options,
  its pacts and map changes, its three times: `src/worldrules.mjs` —, first 16 hex, filled in by `build.mjs`). A save of
  another format or other rules, a damaged one, or one whose replay answers differently starts a fresh world, and the
  nation picker says so in one line. So a deploy that changes the rules starts everyone over; a change of the page, or of
  its own script round the world (`src/boot.mjs`, the rest of `src/save.mjs`), does not. The number of the present sources is
  written in `test-gaps-17-worldid.mjs` (W5, in PR CI): a change that moves it is red until somebody says there that it is meant.
- **Cost**: the replay catches the world up through every turn, ≈ 4 ms a turn (1.2 s for 300 turns ≈ an hour of
  play; the fixture encoder's `snake()` was memoized for this). The cold load to the village is ≈ 4 s.
- **Quota**: past 2 M characters, or when the storage refuses a write, the save is dropped (a reload then starts
  fresh), the page says so once (`src/savewords.mjs`), and the tag stops offering "Start over" and says a reload starts
  over. A short session is a few KB.
- **Start over**: the demo tag's button asks first (`confirm`), then clears the save and the `ps-*` keys and reloads.
- **No Ed25519** (or not https): the demo tests the browser at load (the `session.mjs` preflight's test: sign and
  verify with WebCrypto Ed25519). If it fails, the world is made keyless (it shows the picker and signs nothing),
  nothing is saved or replayed, and the picker shows a notice naming Chrome / Edge 137+, Firefox 129+ and Safari 17+
  (the versions `session.mjs` states) in place of the join button.
- `node smoke-save.mjs [--lang en|ja] [--only save,long,bad,reset,crypto] [--port N]`: the Playwright check of all of
  this (manual key-tests job, like `smoke.mjs`).
- `node save-tabs-check.mjs --dir DIR [--engine chromium|webkit] [--lang ja|en] [--phone] [--only clock,sent,tabs,asleep,old,link,other,full]`:
  the ways a War in progress was still lost, on a War build — two tabs, a page of before the marks beside a new one, the
  machine's clock put back, a full storage (not in CI: the page joins, and signs with keys it makes itself).

## Travelers (demo-npc-merchants; owner r0ze 2026-11-28 16:21, NPCs part 2)

Three travelers walk the map (`screens/travelers.mjs`, the world option `travelers`; the page side is
`src/travelhud.mjs`, bundled into the page): Tamsin (the outer ring), Odo (the inner ring), Lio (the AI villages).

- **Walk**: a fixed loop of stops, by the shortest path over passable tiles of rings 0–2, 3 tiles a turn, 2 turns of
  rest at each stop. Where a traveler stands is a function of the turn (no state, no randomness), so a reload puts it
  back. A traveler is in no province's roster: it never blocks or meets a march, and it cannot be attacked (v1).
- **Visit**: a traveler within 1 province of the player's village is visiting; one unbroken run of such turns is one
  visit, with its own rates and limit.
- **Trade**: food ↔ ore in lots of 10 ore, at most 3 lots a visit (bought + sold). A lot costs 30 food to buy and brings
  18 to sell, moved together by ±4 a visit (seeded by the traveler and the visit's first turn; Odo leans cheaper and Lio dearer, by
  one step). Buying is always dearer than selling. The page sends POST `/gw/f/sample/trade`
  `{traveler, side, lots}` to the in-page world: a world input, saved and replayed like every order.
- **Talk**: three short lines a traveler (EN + JA) about the demo's own rules. Which line comes next is kept in the
  save's own section `sections.travelers = {v: 1, talk}` (`src/save.mjs`: optional, versioned sections a reader
  ignores when it does not know them; nothing in them is replayed).
- The page: a marker on each traveler (a ring when it is visiting), a "Travelers" button (on free map only: beside the
  demo tag, under the goal card or above the bottom-left card; hidden when there is no free place — on an upright phone it first shrinks to its pack icon + visitor count, also right of the goal card or in the strip above it, town plates taken — on an upright phone for the full button too, owner Q-503B2-1 (b): travelhud.mjs pickCompact, owner Q-503B-1 (a); its full words stay its screen-reader name and tooltip, and it is the full button again once there is room) listing all of them, and a panel (Talk / Trade). GET `/h/demo/travelers` answers the record the panel reads.
- `node travelers-playtest.mjs [--grid]`: the headless playtest the numbers came from (every ring-2 home, 100 turns ≈ a
  20-minute game). `node smoke-travelers.mjs [--lang ja] [--mobile] [--pre-join]`: the Playwright check at the real
  Pages host name (pre-join: talk only, nothing signed but the load-time preflight; otherwise join, trade to the limit,
  reload; with --mobile no traveler marker may start under the goal card or the Travelers button: on an upright phone the
  page's own camera placements nudge the map down for them — travelhud.mjs clearCard, owner Q-503T-1 (a): never after a drag or pinch, at most 2 nudges per placement, none while
  the card is unfolded; the landing after joining is looked at once its flight ends, and the smoke checks only once no flight
  of the page's own is under way or pending — the landing, then its ease back out); after joining, the Travelers button must stand within 2 s of a visit, the compact chip named by its full words). `node smoke-hit.mjs [--view 360x640,…] [--lang en,ja] [--pre-join]`: the hit-test — on every screen no control
  lies under the Travelers button or the markers, and the main controls answer a tap at their centre.

## On a phone (demo-phone-layout)

`src/phonelayout.mjs`, bundled into the page next to the goal card. Layout only: nothing new is saved, nothing is sent,
the world id is unchanged.

- **Held sideways** (touch, landscape, 500 px high or less: 844×390, 932×430 …): "Please turn your phone upright" /
  「スマートフォンを縦にしてください」 covers the page (a CSS media query alone decides it; a tablet or a desktop never
  sees it). "Continue sideways anyway" closes it until the page is loaded again. Owner r0ze 2026-11-29 (Q-V332-1).
- **`PHONE_LAYOUT`** — the one constant for the two layouts r0ze left to the playtest (Q-LPP-1/2; numbers in the PR and
  in `reports/demo-phone-layout.md`). Every option stays built in; change a letter to switch back.
  - `notices` — while the goal card is open, (a) the card folds itself when a notice would not fit under it, (b) the
    notices lie over the card, or (c) they go under it and the open card is kept short enough for one notice above the
    plate. Whatever the letter, a notice is never left behind the plate, the village/host card or an open drawer.
  - `march` — the host card's March on a phone: (a) the cards step aside and a strip says "Press the destination
    tile" (Zoom out · Back; the demo has no world chart), (b) the March card lists the rival flag castles with "March here", (c) it opens the
    Hosts → March order sheet; `null` = the page's own March card.
- `node smoke-hit.mjs --view 844x390,932x430 --pre-join` checks the upright notice (and that no other size shows it).

## After a reload, and the list of clash reports (fix-loop33)

"Your clash reports" is read again from the replayed world's own CLASH records (`src/clashkeep.mjs`: nothing more is
saved, the save format and the world id are unchanged). The same reading tells the clashes of the village's province the
player had no part in, which are not listed as "(you)". A fresh world forgets the page's note of the welcomed first
village (`src/freshstart.mjs`), so Play again with the same nation welcomes again.

## Music (item ㉓; r0ze 2026-11-30 09:44–09:51)

`permutation-server/web/frontier/bgm/` holds the pack (since v1-live-bgm; it was `demo/bgm/`): `MANIFEST.json` (each
take's measurements and why it was picked: its `README.md`) and one file per state, named by the state (`map_peace.mp3`,
…, 12 files, 27.5 MiB). The live shared map serves the same folder (the herald's `--web`, `web/frontier/livemusic.mjs`;
this build drops that page's music start). `build.mjs` copies the manifest and the files it lists to
`dist/frontier/bgm/`; `check.mjs` checks every file is there at its measured size and counts the pack apart from
the bundle budget. **Swap a take**: replace `web/frontier/bgm/<state>.mp3` and update its manifest row (`take`, `enc_bytes`,
`I_lufs_enc`, …); the code names states only.

The page (`src/bgmhud.mjs` → `web/frontier/fx/music.mjs`) fetches nothing of it on a cold load: after the first gesture it
fetches the manifest and the one bed the game is in (≈ 2.5–3 MiB), streamed by an `<audio>` element; each change of bed
is a ~2 s crossfade. Beds follow signals the demo already has: `title` (the title scene), `title_menu` (the nation picker),
`caravan_trade` (a traveler's panel open; below a fight, also while the viewer's own caravan is on the road to its great work), `castle_siege` / `war` (a clash the viewer fought, on a flag castle's tile /
elsewhere, for ~19 s after the page lists it, which is ~2 turns after the battle), `exploration` (the viewer's nation holds the unexplored marker), `diplomacy` (the council chose the viewer's nation at its last session, the viewer's aid caravan is on the road, or a council act — vote, buy, counter-buy, truce — in the last 60 s), `research` (the viewer leads in science or contributed in the last 60 s; none of the three after the result), `map_peace` (otherwise); `victory` /
`defeat` once at the goal's result, then the bed again — only when the result is new (r0ze Q-VBGM2-1): a result this
world has sounded is kept in the save's section `bgm`, so reloading a finished world does not play it again (a fresh
world has no save, and its own result plays).
`night_ambient` has no signal in the demo (no day / night): its file stays in the pack, unplayed (`UNWIRED` in
`src/bgmhud.mjs`). Levels: each file's measured loudness brought to -35 LUFS (non-combat beds), -29 (war, siege) or -23 (the two
stingers), never boosted. Settings → **Music** on / off (next to **Sound**, the UI sounds' switch) is remembered on this
device (`wylls-bgm:v1`, kept when the world starts fresh). The top bar's speaker mutes ALL (r0ze Q-BGM-4,
`web/frontier/fx/speaker.mjs`): it shows on while the UI sound or the music is on; a press turns both off, or both on
again. `node smoke-bgm.mjs [--pre-join]` checks all of it in Chromium.

## Build options

`node build.mjs [--out dist] [--live-url https://…] [--base /wylls/] [--turn 12] [--delay 3] [--land-ms 400]`

`--base` is the path the host serves `dist/` under. Only `404.html` uses it (written only with `--base`: a host
serves it at whatever missing URL was asked for, so its link must be absolute); it sends the player to the demo.
Every other file stays relative and works under any prefix. `dist/.nojekyll` is always written (the page has files
named `_*.mjs`, which a Jekyll pass would drop).

## The goal: win or lose (demo-solo-goal; owner 2026-11-28 14:32, Option A "本番の縮小版")

The demo is a complete single-player game. Its first win path is the real flag-keeps win condition (`src/frontier/world-goals.mjs`),
compressed (`screens/demogoal.mjs`, liveworld option `goal`); every number is `DEMO_GOAL` there. Four more paths were added and
any one of the five wins (`screens/demowin.mjs` `WIN_PATHS`): science (`demoscience.mjs`), the great work, the unexplored
marker and the world council (`demodiplo.mjs`). Their rules are in `docs/frontier/PLAY-DEMO.md` §2; this section is the castles.
In the War three techs do not win at once: with the third the nation announces its science. The nation's alliances and truces end that turn, armies of
400 to 1,100 from the other nations come for its own flag castle, and it has won when it held that castle for 10 turns in a
row; taken, the count is gone, and starts anew when it is won back (owner, 2026-12-29; `screens/demoscience.mjs`
`announcedOf`, the armies in `personaworld.mjs`, the numbers in `demowar.mjs`). In the older game (`?classic=1`) three techs still win.

- **Flag castles**: one per nation (6), each on the tile nearest the centre of the nation's ring-1 province, guarded
  from the start by 110 troops of the nation's AI village. A castle's holder is its tile's owner. Castle tiles are the only
  tiles that change hands by conquest (a lone surviving host of one nation after a resolve takes it; leaving does not
  give it up); every other tile is claimed one at a time (#306).
- **Win**: hold **3** castles of other nations, each for **20 turns** (4 min at 12 s a turn), as the real rule counts:
  only captured castles (never your own nation's), each from when it was taken, a capture resets that castle's timer.
  Need = half of the 6 castles (the real `needOf`) = half of the 5 rivals' rounded up.
- **Lose**: another nation meets the same rule first, or wins by one of the other four paths first (a same-turn tie is your win).
- **The AI**: 28 turns of grace after your village, then a wave every 10 turns (100 troops ×1.12 a wave; Borealis's whole wave schedule runs 1 turn later, `waveDelay`, Q-RI21-1 (d)); after the first wave at or after turn 120
  (`lateWave`: the wave of turn 128; Q-DGP-1 (c): the AI only, so that every game ends) a wave every 5 turns (133, 138, …), ×1.2 a wave (capped at 30,000), a wave host
  left at home marches again with the next wave, and the other AI nations no longer take their castles back from the
  leader (the card says "The rival waves now come every 5 turns…"). The rival leader (two nations along from yours)
  marches every wave, +20 % troops, racing for castles (retake its own,
  stop a nation one castle short, hold what it has, capture the nearest); one more AI nation a wave (they take turns)
  takes its own castle back or raids you (your castles, else your land: a raid on land only brings a host there to fight
  yours, since land never changes hands by marching). Your own nation's AI village only defends.
- **On the page** (`src/goalhud.mjs`, bundled into the page): the goal card in the bottom-left corner on a wide screen (castles, holders, hold
  timers, rivals, the next wave; "March here" on every castle while a march is open — a rival's, the own one a rival
  holds ("held by rival X (counts for X)"), and the held ones to reinforce: Q-LP33-1), its warnings (a notice in the
  page's feed and the card's flash when a rival holds 2/3 or 3/3, and when a castle the player's nation held before
  the clash is attacked, or is lost: Q-LP32-3, read from the goal record and the world's clash records; nothing on a
  reload; the player's own capture — the castle's `since` is the clash's bell — is a plain "You took …" notice with
  no flash: fix-loop35, loop-play35 BREAK-1), a pennant over each castle on the map,
  and the result screen (Victory / Defeat, the time, Play again = Start over without the question). The guide's march
  step and its last card point at the goal, and its sixth step is "Take a flag castle" (the world lists the castles in
  `sample.goal.castles`; claiming a tile stays on the village card — fix-loop32). A clash of a host of yours where it
  stands (a castle you hold, attacked) is told as a notice and listed under "Your clash reports", as on a conquest
  world (`web/frontier/map/keepmount.mjs ownClashOn`). A host pushed off its tile is told with the rest that went home (Q-FL33-2). The march
  card's "Nearby destinations" lists the flag castles by name (`hud/place.mjs` names a castle tile "X's castle", not its
  terrain), above the camps from the guide's castle step on (`onboarding.mjs castleDestinations` / `castlesFirst`, Q-LP33-2); among the camps, the ones the host beats at the worst roll come first and the stronger ones say "too strong" (`hud/firstbattle.mjs beatenCampsFirst`, Q-V347-1 b, owner 2026-11-29 21:08). The castle, camp and traveler markers live in the page's
  `<main>`, under the drawers. EN and JA; never "season".
- **Save**: nothing new is saved — the castles, holders and timers come back with the replayed world (#308).
- `node goal-tune.mjs [--strategies normal,slow,careful,thin,idle,active] [--seeds 1,2,3,4] [--set guardTroops=150,...]
  [--world page|bare] [--camp guide|skip]`: the tuning table (demo-design-batch): 6 nations × the seeds a style, wins /
  losses / no result within --turns, median minutes. `--world page` (its default) plays the page's own world, camps and
  travelers on, the human-paced players marching first on the nearest camp as the guide points them (`--camp skip`:
  straight to the castles).
- `node goal-playtest.mjs [--strategy active,human,normal,slow,thin,careful,idle,turtle] [--set holdBells=15,...] [--world bare|page]`: headless games in Node
  (the same world and kernel, a scripted player) — the tuning tool.
- Player-only economy levers (econ-levers, owner r0ze 2026-12-08 Q-FRWP-1 (b)). `escort:200` is ON for the player in every
  world, the published page's included (econ-escort, owner Q-EL-1/2: `PLAYER_LEVERS`; the goal card says so); `fast`,
  `share` and `haul` are measurement candidates, OFF. `--levers none` / `?econ-lever=none` turns every lever off. `goal-playtest.mjs --strategy economy --world page --paths all --plots --pace normal --levers
  escort,share` (also `fast`, `haul`, and `name:N`, e.g. `escort:200`, `share:11500`), and in a browser
  `frontier/index.html?econ-lever=escort` (the root page's redirect drops the query) or `smoke-economy.mjs --lever escort`.
  The rules are `screens/demoeconomy.mjs` `LEVERS`; numbers: `~/Projects/wylls-grok-state/reports/econ-levers.md`.
- `node smoke-goal.mjs --path win|lose [--nation 3] [--lang ja] [--fast 4] [--reload] [--url https://r0ze998.github.io/wylls/]`:
  Playwright, at the Pages host name, played to the result screen through the page's controls (manual key-tests job:
  the page signs with its test Dev Wallet). The win path's page-driven castle player must win as Dunmar (the default) or
  Cinder (65–69 turns); Ember (68) is close to Aster's castles at 73, and as Aster, Borealis or Fjordal it is slower
  (84–109) and races the rivals' science at 108, so with those four the result is said and not failed (fix-smoke-goal, owner Q-MQ56-1 (a); numbers in the script's head). `--fast` steps the demo's clock (`__wyllsDemo.skip`, the clock the save
  reads) while no march of yours is out; `--reload` reloads mid-hold and checks every castle and timer.
- `node smoke-drawer-focus.mjs [--view 1440x900,390x844] [--lang en,ja]` (fix-kb2, LP21 KB-2): Join and Build by
  keyboard. Both change the drawer's view, and the pressed button used to take the focus to `<body>` with it. Now the
  focus goes to the same control in the new view, else to the card that held it (`#hp-build`), else to the drawer's body
  (`web/frontier/hud/kbfocus.mjs`). One Tab after Join reaches "Choose your first building". A click moves nothing.
  Since buildings stand on tiles, Enter on "Build" gives the map the focus, with the best tile chosen: Enter there builds,
  Escape gives the focus back to the same "Build".
  fix-462: every drawer form (Train, Muster, Garrison, Vigil …) pressed by Enter and then Enter ×3 more sends no order
  of another kind (never a lookalike control), and 30 s with no input on a Build and after the forms make at most 1
  focus event (the same view is patched in place while the focus is in the drawer). Joins (the page signs).
- The other four paths and the later fixes have their own Playwright checks, each with its options in the file's header:
  `smoke-science.mjs` (the War's end, announced and then held: `--path science --nation 0` on a build whose bare address
  plays the War), `smoke-economy.mjs`, `smoke-exploration.mjs`, `smoke-diplomacy.mjs`, `smoke-recs-lp45-46.mjs`,
  `peace-check.mjs` (the "Make peace" button stands only while a press would work), `race-side-check.mjs` (the race line
  on a phone held sideways; it needs a classic build, `node build.mjs --out dist-pages --default-mode classic`, and on a
  war-mode build it stops at the first page with that hint, exit 2), `fix-loop55-card.mjs` and `fix-desktop-judged-card.mjs` (the frozen goal card keeps its
  ended line and its "at the end (turn N)" rows while a march is drafted, on a phone and on a tight desktop rail; PR CI's
  `walletless-demo` job, nothing signs). Also in that job, nothing signs: `fix-loop59-check.mjs`,
  `fix-lp59-upright-check.mjs`, `fix-vfl59-check.mjs`, `fix-vfl59v-check.mjs` (tall notices and stacked warnings never
  cover the race line or the folded card's header), `fix-lp69-check.mjs` (the council race line whole in two lines
  sideways), `fix-b1-picker-check.mjs` (the nation picker on a sideways phone with the page's own layout) and
  `fix-loop60-card.mjs` (the card's header and race line stay while the card scrolls). Buildings on tiles have their own
  checks, not in CI (they join through the page): `smoke-plots.mjs`, `fix-lp66b-check.mjs`, `bld-impl-3-check.mjs`,
  `fix-bi3-check.mjs`. The full list of CI steps is the `walletless-demo` job in `.github/workflows/ci.yml`.
- `node smoke-recs-a11y.mjs [--view 1440x900,390x844,667x375] [--lang en,ja] [--only a2,a3,a4,a5,r56,s54]` (recs-a11y,
  owner 2026-12-04): the keyboard / screen-reader answers by real keys — A2 the two-colour ring on the map's controls
  (Q-A11Y-2), A3 one polite region with a text copy of each notice (Q-A11Y-3), A4 the drawer's Escape / "Close" back to
  the tab that opened it (Q-A11Y-4), A5 the in-game Motion setting stops CSS animations (Q-A11Y-5), R56 the card's
  result button after the result screen (Q-LP56-1), S54 the skip links (Q-LP54-1). Joins (the page signs).
- `node smoke-card-focus.mjs [--view 1440x900,390x844] [--lang en,ja] [--waits 300,1000,2000,3000,5000]` (fix-loop54-kb):
  the goal card by keyboard at a person's pace — Tab to a vote, wait while the card is re-written, Enter: the vote
  lands; the focused button stays the same node across the card's re-render (goalhud.mjs cardMorph patches it in place;
  cardFocusKey / cardRefocus when the control is gone) — no focus event while the player rests on it (F7, fix-460). Joins (the page signs).

## Keyboard and screen readers (a11y-audit #458, fix-loop54-kb #460)

The player's side is in [PLAY-DEMO.md §7a](../../docs/frontier/PLAY-DEMO.md#7a-keyboard-and-screen-readers-a11y-audit-458-fix-loop54-kb-460).
The focus helpers, by who holds the keyboard (top of the stacking order first):

- the load cover: `src/loadcover.mjs` `coverFence` (z-index 2147483000; fix-cover-keyboard #411);
- the turn-your-phone notice: `src/phonelayout.mjs` `uprightFence` (z-index 1000; the focus stays on "Continue sideways
  anyway");
- the result screen: `src/goalhud.mjs` `resultKeys` (z-index 200; a modal dialog — Tab goes round its buttons, Escape is
  "Keep looking"; it stands down while the cover or the notice is above it and takes the focus when they go, fix-458);
- the goal card: `src/goalhud.mjs` `cardFocusKey` (a control's stable name: tag + `data-*`, without `data-amount` /
  `data-load`), `cardMorph` (the new markup patched into the nodes on the page while a card control has the focus, so
  the focused button stays the same node and nothing is re-announced), `cardRefocus` (when that control is gone or
  disabled: the focus waits on the card, `tabindex="-1"`, and goes back when the control is enabled).

The page's own keys (`.` `,` hosts, `]` `[` holdings, `1`–`4` the map views, Escape) are in
`permutation-server/web/frontier/app.mjs` (the document `keydown` listener, about line 5380).

Tests:

- `permutation-gateway/test/web-frontier-recs-a11y.test.mjs` (8 tests: Q-A11Y-2 … 5, Q-LP56-1, Q-LP54-1; reviewed, key-free in CI).
- `permutation-gateway/test/web-frontier-a11y-audit.test.mjs` (12 tests: A11Y-1 … A11Y-8, fix-458 and fix-loop56) and
  `permutation-gateway/test/web-frontier-demo-fix-loop54-kb.test.mjs` (14 tests: `cardFocusKey` / `cardRefocus` /
  `cardMorph`). Both are in `scripts/ci/node-key-reviewed.txt`, so they run key-free in push / PR CI.
- `node smoke-cover-keys.mjs … --pre-join`: the keyboard under the load cover, 4 sizes × EN/JA (`walletless-demo` job,
  key-free: only the load-time Ed25519 self-test signs).
- `node smoke-card-focus.mjs` (above) and `node smoke-result-reload.mjs [--view 390x844,1440x900,667x375] [--lang en,ja]`
  (a finished world reloaded: the cover, then the upright notice, then the result screen holds the focus; no page
  error). Both join through the page, which signs, so they run in the play-through step of `key-tests` only.
