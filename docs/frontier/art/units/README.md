# Units as painted miniatures (style A)

Design session of 2026-10-02. The owner's verdict on the canvas figures and the flat portraits: "the silhouettes and the touch do not fit the world". The map is a 2.5D diorama rendered in Blender (`docs/frontier/art/tiles`; that tile pipeline is not on `codex/frontier` or any other pushed branch). The units now come out of the same pipeline:

- **Cycles**, with the tiles' settings: the same world light (0.42), the same sun (2.7, 2.5°, warm, direction (0.55, 0.5, −1)) and the same grade.
- **The map camera's elevation** (asin 0.76), orthographic, so shadows fall where the tiles' shadows fall.
- **Vertex-colour materials with AO and fine noise**, like the tiles' `build` and `cloth`. There are new roles for skin, fabric, leather, metal, mail, sculpted hair, wood, a varnished paint and the base.

The figures are stocky tabletop miniatures, about 4.5 heads tall, each on a low earth-and-grass base with the faction's colour on its rim.

## The six peoples (the faces' culture)

| Faction | Mark | Headgear and dress |
|---|---|---|
| 0 Aster (Wardens of Stone) | red-ochre keystone on the brow, painted on the helm when one is worn | kettle helm with brim and nasal, pauldrons, red tabard with the gold keystone |
| 1 Borealis (Tide) | two wave lines on the cheek | leather sea cap with teal band and brass rim, a gull feather for riders; shell-bead necklace, braids |
| 2 Cinder (Flame) | soot band across the eyes, an ember dot on the chin | bronze helm with cheek guards and a red horsehair crest; lamellar; flame-shaped topknot |
| 3 Dunmar (Verdant) | dotted bridge and leaf marks on the cheeks | leaf-edged hood, twig circlet with antler tines, leaf mantle, full beards |
| 4 Ember (Lumen) | compass star on the temple | surveyor's felt cap with brass rim and goggles, robe with gold trim, brass compass |
| 5 Fjordal (Iron) | iron-grey stripes under the eyes | spectacle helm with mail aventail, fur collar, braided beard with iron rings |

Unit types read by silhouette:

- spearman: spear and round shield painted with the people's sign
- archer: bow and quiver, hooded
- horseman: stocky cob and a raised sabre
- pikeman: long pike
- crossbowman: crossbow
- knight: barded horse, plate and a lance in the faction's colour, heater shield
- scout: cloak and staff
- settler: bundle and spade

## Outputs (`permutation-server/web/frontier/art/units/`)

| File | Contents |
|---|---|
| `@1x/units_<f>.webp`, `@2x/units_<f>.webp` | One sheet per people. Rows are the 8 unit types (`MINI_KINDS`). Columns are face +1 then face −1, each × (standing, step A, step B). Cells are 160 px (@1x) and 320 px (@2x), 2.0 figure units square, with the feet at (0.42, 0.74) of the cell. Each cell includes the base and its cast shadow. |
| `cards/<f>_<kind>.webp` | The unit portrait: the miniature on its base, photographed a little from above (240 × 300). |
| `@1x/battle_<f>.webp`, `@2x/battle_<f>.webp` | (WYL-16 roster, owner 2026-12-07 Q-W16R-6/7 a) The battle frames of the same models: rows are the 8 unit types, then the riderless horse (the horseman's horse, no rider, no base); columns are face +1 then face −1, each × (strike, hit, fall) — the horse row's (stand, step A, step B). The pose is the whole figure (horse and rider together) turned about its feet toward or away from the enemy across the screen, so the cast shadow falls where the sun puts it; a mounted kind's fall is its horse alone. Same cell, anchor and camera as the map sheets. Drawn by `people/battlesheet.mjs`, fetched only when a battle is staged. |
| `@1x/ram.webp`, `@2x/ram.webp` | (Q-W16R-4 a) The attackers' covered ram, a prop: rows are the six peoples (the roof in the people's cloth), columns face +1 / face −1 × (rest, log driven forward). `people/siege.mjs`. |

`people/minis.mjs` draws the sheets: `paintMini`, with the gold ring for the viewer's own tokens, and `miniCardUrl` for the cards. `units.mjs` (`paintToken`) and `battle.mjs` fall back to the canvas figures until a sheet has loaded.

## Rebuild

```bash
cd docs/frontier/art/units/_src
blender -b --factory-startup --python units3d.py -- atlas 32        # the sheets (PNG, ../out)
blender -b --factory-startup --python units3d.py -- cards 48        # the cards
./export.sh                                                         # WebP into permutation-server/web/frontier/art/units
blender -b --factory-startup --python units3d.py -- battle 32       # the battle frames + riderless horse (about 15 min)
blender -b --factory-startup --python units3d.py -- ram 32          # the ram (about 1 min)
./export.sh battle                                                  # their WebP
```

The command takes Blender 5.2 and about 15 minutes on an M-series GPU. `_src/common.py` and `_src/render_a.py` are copies of the tile pipeline's helpers (`docs/frontier/art/tiles/_src`, which is on no pushed branch), so this folder builds on its own.
