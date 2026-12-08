#!/usr/bin/env python3
# Writes permutation-server/web/frontier/art/tile-art-3.manifest.json: what pack 3 holds, for whoever wires it
# (tile-integrate). Run after ./export.sh:   python3 manifest.py [boxes.json of props3.py, default ../_out_props/boxes.json]
# Without a boxes file the boxes of the manifest already there are kept.
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.normpath(os.path.join(HERE, "..", "..", "..", "..", "..", "permutation-server", "web", "frontier", "art"))
OUT = os.path.join(ART, "tile-art-3.manifest.json")
bp = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "_out_props", "boxes.json")
old = json.load(open(OUT)) if os.path.exists(OUT) else {}
boxes = json.load(open(bp)) if os.path.exists(bp) else {**{k: v["box"] for k, v in old.get("props", {}).get("sprites", {}).items()}, **{k: v["box"] for k, v in old.get("fields", {}).get("sprites", {}).items()}}
SIZES = ["@0.5x", "@1x", "@2x"]
def names(folder):
    return sorted(f[:-5] for f in os.listdir(os.path.join(ART, folder, "@1x")) if f.endswith(".webp"))
def size(folder):
    return sum(os.path.getsize(os.path.join(ART, folder, s, f)) for s in SIZES for f in os.listdir(os.path.join(ART, folder, s)))

PROPS = {   # id: (biome, plane, where it belongs, what it is)
    "lighthouse_ruin": ("temperate", "land", "coast", "a white lighthouse with a red band, its top broken off, the lantern fallen"),
    "tidepools": ("temperate|sand", "land", "coast", "tide pools in dark rock: bright water, starfish, shells"),
    "seaarch": ("temperate", "water", "shallows", "a rock arch standing in the sea, green on its back"),
    "mammoth": ("snow", "land", "open", "a mammoth's skull with two great tusks, ribs out of a drift"),
    "icecave": ("snow", "land", "open", "a blue ice dome with a dark mouth, icicles, a cold light inside"),
    "basalt": ("ash", "land", "open", "six-sided black columns in steps, fire at the foot"),
    "embertree": ("ash", "land", "open", "a burnt tree with a crown of live embers"),
    "giantlily": ("swamp", "water", "any water", "giant lily pads and one great rose lotus"),
    "sunkenshrine": ("swamp", "land", "open", "a small stone shrine sinking into the bog, a green light in it"),
    "mangrove": ("swamp", "land", "open", "a tree on arched roots over dark water"),
    "millruin": ("temperate", "land", "open", "a roofless windmill stump under ivy, its sail frame in the grass, a millstone"),
    "greatoak": ("temperate", "land", "open", "a vast old oak with a hollow trunk"),
    "henge": ("temperate", "land", "open", "five gates of blue stone in a ring, one fallen, an altar"),
    "dolmen": ("temperate", "land", "open", "a capstone on three standing stones, poppies"),
    "mesa": ("sand", "land", "open", "a banded red table rock and a lesser butte"),
    "crystal_silver": ("mist", "land", "open", "a cluster of silver crystal spires (stands in for crystal_violet on mist land)"),
    "moonpool": ("mist", "land", "open", "a pale glowing pool ringed with stones, three silver spires"),
}
m = {
    "pack": "tile-art-3", "date": "2026-12-08", "wired": False,
    "note": "ART ONLY. No page code reads these files yet. Every sprite is one tile cell: 88 x 104 px at @1x, the hex's centre on the ground plane at (44, 62) — the cell of art/terrain, art/looks (PR #608) and art/tileprops (PR #609). Sizes @0.5x, @1x, @2x; WebP.",
    "generators": {"grounds": "docs/frontier/art/tiles3/_src/tiles3.py (needs tiles2.py of PR #608)", "props_and_fields": "docs/frontier/art/tiles3/_src/props3.py (needs tileprops3d.py of PR #609)", "export": "docs/frontier/art/tiles3/_src/export.sh", "manifest": "docs/frontier/art/tiles3/_src/manifest.py", "colour_check": "docs/frontier/art/tiles3/_src/cbcheck.py"},
    "mist_jade": {
        "folder": "permutation-server/web/frontier/art/looks3-mist", "bytes": size("looks3-mist"), "sprites": names("looks3-mist"),
        "use": "A drop-in for the mist sprites of art/looks: the SAME file names (mist_<grassland|plains|hills|water>_<v>). Copy over art/looks/<size>/ to adopt. Answers verify-pr608 Q-VPR608-2 (the owner has not answered it yet).",
        "baked_palette": {"grass": ["#86b89e", "#9cc8b0", "#b2d6c2"], "plains": ["#98b8aa", "#aac6b8", "#bcd4c8"], "hills": ["#7fae98", "#94bea8", "#aaccba"], "rock": ["#9aaeb0", "#b4c4c4", "#8a9ea0"], "tuft": ["#2f8f80", "#48aa96"], "bush": ["#1f7f78", "#2f9488"], "water": ["#2f8588", "#3f9896", "#58aca4"], "seam": "#1f8a80", "crystal": ["#dfeeee", "#c4f0e2", "#e8f6ff"]},
        "recommended_tilelook_PALETTE_mist": {"comment": "map/tilelook.mjs PALETTE.mist recolours trees, mountains, rivers and sites on mist land; with these values they match the baked sprites (used, scratch only, for the real-* stills)", "ground": ["#6f9c88", "#9cc8b0", "#c2e0d0"], "leaf": ["#1c5a54", "#2f9488", "#8fe0c8"], "rock": ["#5a6e70", "#9aaeb0", "#dfe8e6"], "cap": "#f2fffb", "water": ["#226a70", "#3f9896", "#8cd0c4"]},
        "recommended_props": "on mist land use tileprops3/crystal_silver and moonpool in place of tileprops/crystal_violet; meadow_violet → meadow_blue or none",
        "colour_distance": "dE76 to the nearest of the six nations' fill / dark / land colours — normal 19.5, protanopia 15.7, deuteranopia 16.9 (PR #608's violet: 20.7 / 11.8 / 4.8; a grey-teal: 9.5 / 8.3 / 7.8, it sits on Ember's land colour #58727e). python3 cbcheck.py",
    },
    "coast": {
        "folder": "permutation-server/web/frontier/art/looks3", "bytes": size("looks3"), "sprites": names("looks3"),
        "use": {
            "coast_hills_<1..3>": "temperate hills that touch water (as coast_grassland / coast_plains of PR #608)",
            "coast_water_<1..3>": "water that touches land: shallows with sand bars and foam (3: a reef)",
            "coast_forest_<1..2>": "the GROUND under a temperate wood that touches water (map/relief.mjs draws the trees over it; RELIEF_GROUND gives grassland — this replaces that ground)",
            "coast_mountain_<1..2>": "the GROUND under a temperate mountain that touches water (the hills' ground otherwise)",
            "<sand|snow|ash|mist|swamp>_coast_<grassland|plains>_1": "a biome's own beach for its grassland / plains that touch water (PR #608 gave only temperate land a beach). mist_coast_* is in the jade palette.",
        },
    },
    "props": {
        "folder": "permutation-server/web/frontier/art/tileprops3", "bytes": size("tileprops3"),
        "use": "As art/tileprops (PR #609): `box` is the sprite's opaque box [x0, y0, x1, y1] in @1x cell pixels for TILE_PROPS of map/tileprops-scatter.mjs; `plane` water = built on the water plane (for water tiles). All are landmarks (tall, one a tile).",
        "sprites": {k: {"box": boxes[k], "biome": v[0], "plane": v[1], "where": v[2], "what": v[3]} for k, v in PROPS.items()},
    },
    "fields": {
        "folder": "permutation-server/web/frontier/art/fields", "bytes": size("fields"),
        "use": "A village's worked land (map/landuse.mjs kind 'field') in the colours of the tile's biome: field_<biome>_<1|2> (1: three strips, 2: a patchwork of four). Flat, transparent, drawn on the tile like a flat prop (cell anchor (44, 62)). Answers Q-VPR608-3 (b). `temperate` is there so every biome can use the same painter.",
        "sprites": {n: {"box": boxes[n]} for n in names("fields")},
        "what": {"temperate": "gold and green crops on brown soil", "ash": "ember-red, orange and grey-green crops on black soil", "sand": "irrigated plots: channels of water, green and gold", "snow": "stubble and winter greens under snow, stooks", "swamp": "paddies: young rice in standing water", "mist": "teal leaf and white bloom on pale soil"},
    },
}
m["total_bytes"] = sum(m[k]["bytes"] for k in ("mist_jade", "coast", "props", "fields"))
m["total_sprites"] = len(m["mist_jade"]["sprites"]) + len(m["coast"]["sprites"]) + len(m["props"]["sprites"]) + len(m["fields"]["sprites"])
json.dump(m, open(OUT, "w"), indent=1, ensure_ascii=False)
open(OUT, "a").write("\n")
print("wrote", OUT, m["total_sprites"], "sprites,", m["total_bytes"], "bytes")
