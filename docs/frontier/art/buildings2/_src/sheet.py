# A contact sheet of the building sprites over the game's own terrain tiles (@2x), for the eye:
#   BLD_OUT=/tmp/bld blender -b --factory-startup --python sheet.py -- out.png cols name[:terrain] name ...
# Each cell: the terrain tile (art/terrain/@2x/<terrain>_1.webp, default grassland) with the sprite over it, as the
# painter stacks one-cell sprites (cell on cell). The outskirts (2 x 2 cell) get a ring of 7 tiles.
import bpy, sys, os, subprocess, tempfile
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
import common as C
ARGV = sys.argv[sys.argv.index("--") + 1:]
OUTP, COLS, NAMES = ARGV[0], int(ARGV[1]), ARGV[2:]
OUT = os.environ.get("BLD_OUT") or os.path.join(HERE, "..", "_out")
ART = os.path.join(HERE, "..", "..", "..", "..", "..", "permutation-server", "web", "frontier", "art")
TMP = tempfile.mkdtemp(prefix="bld-sheet-")
_T = {}
def terrain(name):
    if name not in _T:
        p = os.path.join(TMP, name + ".png")
        subprocess.run(["dwebp", "-quiet", os.path.join(ART, "terrain", "@2x", name + "_1.webp"), "-o", p], check=True)
        _T[name] = C.load_px(p)
    return _T[name]
def over(dst, src, x, y):
    h, w = src.shape[:2]
    x0, y0, x1, y1 = max(0, x), max(0, y), min(dst.shape[1], x + w), min(dst.shape[0], y + h)
    if x1 <= x0 or y1 <= y0: return
    s = src[y0 - y:y1 - y, x0 - x:x1 - x]; d = dst[y0:y1, x0:x1]; a = s[..., 3:4]
    d[..., :3] = s[..., :3] * a + d[..., :3] * (1 - a); d[..., 3:4] = a + d[..., 3:4] * (1 - a)
CW, CH = (2 * 176 + 24, 2 * 208 + 8) if not os.environ.get("BLD_TIGHT") else (200, 230)       # a sheet cell at @2x: room for the tile and its six neighbours' edges
rows = -(-len(NAMES) // COLS)
sheet = np.zeros((rows * CH, COLS * CW, 4), np.float32)
sheet[..., :3] = (0.36, 0.42, 0.3); sheet[..., 3] = 1
TIGHT = bool(os.environ.get("BLD_TIGHT"))
for phase in (0, 1):                      # every tile first, then every sprite (a neighbour tile never covers a sprite)
    for i, spec in enumerate(NAMES):
        name, _, ter = spec.partition(":")
        ter = ter or "grassland"
        px = C.load_px(os.path.join(OUT, "@2x", name + ".png"))
        big = px.shape[1] > 176
        ox, oy = (i % COLS) * CW + CW // 2, (i // COLS) * CH + CH // 2 + 20      # the centre tile's cell anchor (88, 124 @2x)
        if phase == 0:
            t = terrain(ter); g = terrain("grassland")
            # the seven tiles, far rows first (pointy-top hexes: 152 px across, rows 100 px apart at @2x)
            dx, dy = 152, int(round(132 * 0.76))
            for (q, r) in ((-0.5, -1), (0.5, -1), (-1, 0), (1, 0), (0, 0), (-0.5, 1), (0.5, 1)):
                if not TIGHT or (q, r) == (0, 0):
                    over(sheet, t if (q, r) == (0, 0) else g, int(ox + q * dx) - 88, int(oy + r * dy) - 124)
        else:
            over(sheet, px, ox - (176 if big else 88), oy - (248 if big else 124))
Z = int(os.environ.get("BLD_ZOOM", "1"))      # BLD_ZOOM=2: the sheet doubled (nearest), to look at details
if Z > 1: sheet = np.repeat(np.repeat(sheet, Z, axis=0), Z, axis=1)
C.save_px(sheet, OUTP)
print("SHEET", OUTP, sheet.shape)
