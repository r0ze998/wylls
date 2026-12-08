# Wylls tile-variety: BIOME RESKINS of the existing terrains, rendered by the unchanged tile pipeline
# (docs/frontier/art/units/_src/render_a.py "tiles" mode, a copy of codex/frontier docs/frontier/art/tiles/_src):
# only common.PAL (ground stops, foliage, conifer, rock, flowers, moss) is swapped before the scene is built, so the
# shapes, light, camera, grade and cell (88 x 104 @1x) are the shipped ones. Visual only: the rules' terrain kind of
# a tile does not change (a "desert grassland" is still Grassland with its food/move numbers).
#   BIOME=desert blender -b --factory-startup --python biome_a.py -- tiles grassland,plains,hills 1 24
#   BIOME_OUT=dir (default ../_out/<biome>), BIOME_GPU=1 to keep render_a's Metal device (default: CPU here)
# Not swapped (hard-coded in common.build, listed in reports/tile-variety.md): water stops, the hills' own grass
# clump greens, bark colours and the tile's earth wall.
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
import common as C
hx = C.hx
BIOMES = {
    "desert": dict(grass=["#c9a96a", "#d4b475", "#dfc283"], plains=["#d8b878", "#e2c486", "#ead093", "#f0d9a0"],
                   hills=["#b98a5a", "#c69866", "#d2a874"], foliage=["#8a8a4a", "#9a944e", "#a89e58", "#b0a460"],
                   conifer=["#6f7448", "#7a7c4e", "#727a52"], rock=["#b49a7a", "#c2a886", "#a88e70"],
                   flowers=["#e8d8a8", "#d8a050", "#c8785a", "#e0c070"], moss="#b8a470"),
    "snow": dict(grass=["#dfe6ec", "#e8eef2", "#f2f5f8"], plains=["#d4dce4", "#dde4ea", "#e6ecf0", "#eef2f5"],
                 hills=["#c8d2dc", "#d6dee6", "#e4eaf0"], foliage=["#5d7a68", "#68846e", "#728e76", "#7c9680"],
                 conifer=["#3e5e50", "#48685a", "#42625a"], rock=["#8e949c", "#9aa0a8", "#868c94"],
                 flowers=["#ffffff", "#dfe8f4", "#c8d8ec", "#b8cce4"], moss="#eef2f6"),
    "volcanic": dict(grass=["#4a4440", "#55504a", "#605954"], plains=["#5a4c40", "#665646", "#72604c", "#7c6a52"],
                     hills=["#3e3836", "#4a4240", "#564c48"], foliage=["#4a4a36", "#55523a", "#5e5a3e", "#6a6242"],
                     conifer=["#34362c", "#3c3e30", "#383c32"], rock=["#3a3532", "#46403c", "#2e2a28"],
                     flowers=["#ff7a2a", "#ffb040", "#e0502a", "#ffd060"], moss="#6a5a4a"),
    "mist": dict(grass=["#56607e", "#5e6a8a", "#687496"], plains=["#5c5a7c", "#666488", "#706e92", "#7a789c"],
                 hills=["#4a4e6e", "#545a7a", "#5e6486"], foliage=["#5a4a7e", "#64548a", "#6e5e94", "#78689c"],
                 conifer=["#3e3a5e", "#46426a", "#424066"], rock=["#5e5a70", "#6a667c", "#545064"],
                 flowers=["#7ff0ff", "#b08cff", "#e08cff", "#8cc8ff"], moss="#7a78a0"),
}
NAME = os.environ.get("BIOME", "desert")
for k, v in BIOMES[NAME].items():
    C.PAL[k] = hx(v) if isinstance(v, str) else [hx(c) for c in v]
import render_a as RA
RA.OUT = os.environ.get("BIOME_OUT") or os.path.join(HERE, "..", "_out", NAME)
if not os.environ.get("BIOME_GPU"):
    _setup = RA.setup
    def setup():
        _setup()
        import bpy
        bpy.context.scene.cycles.device = "CPU"
    RA.setup = setup
RA.main()
