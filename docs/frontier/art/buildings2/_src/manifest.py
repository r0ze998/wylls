# manifest.json of art/buildings2 from buildings3d.py's meta.json and the exported files:
#   python3 manifest.py <meta.json> <web art dir>
# What the page needs to draw a building without reading a pixel: which file, where its cell's anchor is, the box of
# its pixels, how much ground it covers, and the points its effects hang from. All pixels are @1x cell pixels.
import json, os, sys
meta = json.load(open(sys.argv[1])); web = sys.argv[2]
meta.pop("calib", None)
SIZES = ["@0.5x", "@1x", "@2x"]
PPU = 44.0
def size(n):
    return {s: os.path.getsize(os.path.join(web, s, n + ".webp")) for s in SIZES}
def foot(v):
    # the solid part's half-width over the hex's radius, measured from the cell's anchor column
    ax = v["anchor"][0]; x0, _, x1, _ = v["solid"]
    return round(max(ax - x0, x1 - ax) / PPU, 2)
def entry(n, v):
    e = {"id": n, "file": n + ".webp", "cell": v["cell"], "anchor": v["anchor"], "ground": [v["anchor"][0], round(v["anchor"][1] - 6.9, 1)],
         "box": v["box"], "solid": v["solid"], "footprint": foot(v), "top": v["anchor"][1] - v["solid"][1], "scale": v["scale"], "bytes": size(n)}
    return e
buildings, plots, sails, grow, extras = [], [], {}, [], []
for n in sorted(meta):
    v = meta[n]; k = v["kind"]
    if k == "sails":
        s = sails.setdefault(v["size"], {"frames": [], "hub": v["hub"], "cell": v["cell"], "anchor": v["anchor"], "quarterTurn": True})
        s["frames"].append({"id": n, "file": n + ".webp", "frame": v["frame"], "box": v["box"], "bytes": size(n)})
    elif k == "grow":
        e = entry(n, v); e.update(stage=v["tier"], variant=v["variant"], minBuildings=[1, 3, 5, 7][v["tier"] - 1], fx=[f for f in v["fx"]])
        grow.append(e)
    elif k == "plot":
        e = entry(n, v); e.update(kind="plot", variant=v["variant"], fx=v["fx"]); plots.append(e)
    elif k == "workshop":
        e = entry(n, v); e.update(kind=k, item=v["item"], tier=v["tier"], variant=v["variant"], fx=v["fx"]); extras.append(e)
    elif v["part"] == "base":
        continue
    else:
        e = entry(n, v); e.update(kind=k, item=v["item"], tier=v["tier"], variant=v["variant"], fx=v["fx"])
        if n + "_base" in meta:
            # with Effects on: draw `base` and a sail frame of set fx[kind = sails].set at that point's `at` (the frames'
            # hub lands on it: offset = at - sails[set].hub), instead of the still picture
            e["base"] = {"file": n + "_base.webp", "box": meta[n + "_base"]["box"], "bytes": size(n + "_base")}
        buildings.append(e)
for s in sails.values():
    s["frames"].sort(key=lambda f: f["frame"])
total = {s: sum(os.path.getsize(os.path.join(web, s, f)) for f in os.listdir(os.path.join(web, s))) for s in SIZES}
out = {
    "version": 1,
    "about": "village buildings on tiles, the big set (village-bld-art 2026-12-08). Visual only. Source: docs/frontier/art/buildings2/_src",
    "sizes": SIZES, "pixels": "@1x cell pixels; multiply by 0.5 or 2 for the other sizes",
    "cell": {"w": 88, "h": 104, "anchor": [44, 62], "ground": [44, 55.1], "hexRadiusPx": 44,
             "note": "the same cell as art/terrain and art/paths: put the cell's anchor where a terrain cell's anchor goes; `ground` is the hex's centre on the ground plane"},
    "kinds": ["farm", "lumber", "quarry", "mine", "mint", "library"],
    "items": {"farm": 0, "lumber": 1, "quarry": 2, "mine": 3, "mint": 4, "library": 5},
    "tiers": [1, 2, 3], "variants": ["a", "b"],
    "tileHash": {"note": "tile-art's tileHash(q, r, salt) contract; salts 500..599 are this set's", "variant": 500, "fxPhase": 501, "growVariant": 502, "sailsPhase": 503,
                 "pick": "variant = variants[tileHash(q, r, 500) % 2]"},
    "fx": {"note": "points for the page's effects (only with Effects on and not under reduced motion); the sprites are still",
           "smoke": "a chimney's mouth", "light": "a lamp or lit window group; r = glow radius px; tint cyan where given",
           "sails": "a windmill's hub; set = sail set (s, l); r = sail length px", "flag": "the top of a bare pole: hang the owner nation's pennant here (the art carries no nation colour)",
           "timer": "plot only: where the build ring goes"},
    "buildings": buildings, "plots": plots, "sails": sails,
    "extras": {"note": "not tile buildings in the rules today (fplots.mjs isPlotItem is 0..5): the workshop is S1's build item 8. Drawn for later use; showing it on a tile would be a rule question (Q-VB-1)", "sprites": extras},
    "growth": {"note": "the village's outskirts by its number of buildings (stage 1: 1-2, 2: 3-4, 3: 5-6, 4: 7 or more). A 2 x 2 cell. Draw UNDER the village picture, anchor on the village tile's cell anchor: everything stands behind and beside the village's ring, nothing in front",
               "cell": {"w": 176, "h": 208, "anchor": [88, 124]}, "stages": grow},
    "bytes": total,
}
json.dump(out, open(os.path.join(web, "manifest.json"), "w"), indent=1)
print("manifest:", len(buildings), "buildings,", len(plots), "plots,", sum(len(s["frames"]) for s in sails.values()), "sail frames,", len(grow), "growth;", total)
