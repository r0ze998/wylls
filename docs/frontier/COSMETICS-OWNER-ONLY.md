# Cosmetics shown only to their owner (item 25, slice 4)

日本語の要約：飾り（コスメ）は**持ち主の画面にだけ**描きます。ほかのプレイヤーの画面、観戦、全体図、共有用の絵では
必ず標準の見た目です。選んだ内容はその端末のブラウザーにだけ保存し、サーバー・チェーン・チャットには一切送りません。
だから、飾りの有無で「人か AI か」は見分けられません（r0ze 決定 Q3 (a)、2026-12-07）。ショップ・支払い・チェーン変更はありません。

Owner decision: Q3 (a) of 2026-12-07 14:20 JST (`inbox/2026-12-07-1420-r0ze-item25-walletless-entry.md`):
"cosmetics are shown only to their owner (keeps 'can't tell who is AI')". This slice is the rendering rule and its tests.
No shop, no payment, no chain change.

## The rule

**Update (owner, 2026-12-11, Q-AIM-20):** the map rule below is unchanged — looks are drawn on their owner's screen only.
One public surface is added: the AI General 戦績ホール, where a General's creator may show looks chosen for the hall
(`ai-general.mjs showcase`, stored in the operator's arena register). The hall reads the look catalogue
(`COSMETICS`, `COSMETIC_SLOTS`) and nothing else from `fcosmetics.mjs` — no view, no storage key, no viewer
(`test/web-frontier-cosmetics-owner-only.test.mjs` holds that). It is not published until real records exist (Q-AIM-15).

A cosmetic ("look") is something a player puts on their **own** village, their **own** hosts or their **own** name
plate (the banner over the village). It is drawn on that player's page and nowhere else:

| Who looks | What they see |
|---|---|
| The owner, on their own play page | their looks on their own village / hosts / name plate |
| Any other player (a nation-mate too) | the default look |
| A spectator page, the whole-map view (`showAll`; the player's own "World" chart is still their own page), the council / agent / practice pages | the default look |
| Anything the game itself makes to be shown to others (a recap, a share card) | the default look |
| The AI General 戦績ホール (Hall of Records, `frontier/hall.html`) | the looks a General's creator chose **for the hall** in the arena register — never the map's stored choice (owner decisions 4 of 2026-12-11 00:36 and Q-AIM-20 02:02) |

So a look says nothing to anyone else: an AI resident and a person look the same on every screen but the person's own.

## Where the data lives

Local only, for now: this browser's `localStorage`, one key per world and viewer,

    ps-fcos:<cluster>:<programId>:<seasonId>:<viewer address>   →   {"v":1,"village":…,"host":…,"banner":…}

The value holds three look names and a version: no address, no village, no key. It is never put in a request, an
order, a chat line, a record or a URL, so no other page has anything to draw. `fcosmetics.mjs` has no import and
names no network, message or address-bar API, and it is the only file that knows the key's prefix.

Consequences, accepted for this slice: a look does not follow the player to another device, and clearing the
browser's storage forgets it.

## How the page decides "own"

One gate, `cosmeticsView` in `permutation-server/web/frontier/fcosmetics.mjs`. Every painter asks it and paints only
what it answers. It answers a look only when all of these hold:

1. **There is a viewer and the stored choice is that viewer's.** The viewer is the address the page plays as
   (`FS.resident?.asset ?? FS.wallet?.address`, the same identity the page keys its other per-player memory by).
   The storage key carries it, so a second player on the same device reads another key.
2. **The record is the viewer's own, by holding — never by nation.**
   - village / name plate: its `(p, q, tile)` is one of `FS.holdings` (the holdings read for the viewer's address);
   - host token: it has at least one host and **every** host in it is in the viewer's own host ids
     (`map/viewer.mjs` `hostIds`, built from the viewer's holdings). A token that mixes in a nation-mate's host gets nothing.
   The map's older `own` flags are not used: for host tokens `own` means "my nation" when the fog is off (see D-item25-4-2).
3. **The picture is the player's own live view.** `FS.mode === 'play'`, not the whole-map view (`showAll`), not a
   sample laid over the page, not `shared`.

Only `app.mjs` installs a view (`installCosmetics`); the spectate, council, agent and practice pages never do, so
they have no looks at all. Anything made for others must ask `cosmeticsNow({ shared: true })`, which is always empty.

## What is drawn where

| Surface | Code | Looks |
|---|---|---|
| Map: village | `map/sprites.mjs` `villageOf` → `cosmeticsNow().village(t)` | own village only |
| Map: host token | `map/sprites.mjs` token loop → `cosmeticsNow().host(tok.hosts, ownHosts)` | own hosts only |
| Map: name plate | `map/plates.mjs` `paintPlates` → `cosmeticsNow().banner(u)` | own plate only |
| Own village screen | `screens/cosmetics.mjs`, a fold under "Other": "Looks (only you can see these)" | the picker; free; says in words nobody else sees it |
| Tile / village card of anyone (`hud/inspect.mjs`) | — | never |
| Chronicle (`screens/chronicle.mjs`) | — | never (also not on the viewer's own lines) |
| Demo result panel (`permutation-gateway/demo/src/goalhud.mjs`) | — | never |
| Reports, replays, chat, council, minimap | — | never |

The catalogue is six free looks drawn by code (village: lanterns, bunting; host: plume, pennon; name plate: gilt
edge, laurel). They add small marks beside the default art and never change the nation colour or any number.

## Tests

`permutation-gateway/test/web-frontier-cosmetics-owner-only.test.mjs` (10 tests, key-free):

- the gate: own village / plate / hosts get the look; a nation-mate's and everyone else's get null; no viewer,
  spectate, practice, whole-map, sample and `shared` give no looks at all;
- the store: keyed by world and viewer; a second player on the same device has none of the first's; unknown looks and
  unreadable text are "none";
- another player's client, with the first player's choice still lying in the same storage: the map's name plates are
  drawn call-for-call as with no cosmetics; the picker starts empty; the chronicle is byte-for-byte unchanged;
- the source: only the listed files name the cosmetics; the gateway, relay, herald, chain programs, the demo's own
  sources (result panel) and the AI residents never do; the painters are called only behind the gate's answer.

Live check (two browser profiles on the demo bundle; script and screenshots in the run's evidence):
client A chooses three looks → one `ps-fcos:` key in A's storage, 272 requests and none names a look or the key,
the looks survive a reload; client B has no key, nothing pressed, and the default map.

## Approaches compared

| Approach | Example | Others see it? | Fit for Q3 (a) |
|---|---|---|---|
| Server/chain-synced cosmetics | [WorksByAI/CustomCosmetics](https://github.com/WorksByAI/CustomCosmetics) (player-to-player sync) | yes | no: a look would mark a person |
| Client-only, per-viewer settings, optional sync | [enjarai/show-me-your-skin (mirror)](https://github.com/RyzzXCODING/show-me-your-skin) | only with the server part | the client-only half is our rule |
| Replace the picture only when rendering the local player | [wengchangpc/customskin](https://github.com/wengchangpc/customskin) | no | **chosen**: gate at the render call, by "is this record mine" |
| Viewer-side theme in browser storage, no network | [NikAgs/ChessSkins](https://github.com/NikAgs/ChessSkins) | no | **chosen** for storage: local storage, no request |

## Owner decisions and what is still open

- **Q-I254-1 — decided (a), r0ze 2026-12-07 15:05.** A share card or recap the game makes for the *owner* to post
  shows the default look (`shared: true` in the gate). No such export exists on `main` yet; the gate already answers
  "default" for it.
- **Q-I254-2 — decided (a), r0ze 2026-12-07 15:05.** The free picker and the six placeholder looks ship as they are.
- **Q-I254-3** (for the later shop slice; r0ze: decide at shop design time) A purchase must not be linkable to a
  village by others: an on-chain or public purchase record would tell that a wallet's village is a person's. Needs
  its own design.
- An OS screenshot or stream of the owner's own screen shows the owner's looks: that is the owner's own choice
  ("None" hides them).
- Looks do not sync across devices (local only).
