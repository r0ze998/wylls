# Wylls multi-hex headline buildings (multitile-bld, owner r0ze 2026-12-09 10:06-10:08 「マス目を何個か使う建物も欲しいかも」 →
# VISUAL ONLY: a headline building drawn as ONE large sprite over 2-3 hexes; the world still counts one tile).
# Same pipeline, light, camera angle and grade as the path art (paths/_src/paths3d.py, variety3d.py: style A, Cycles,
# vertex-colour materials, shadow catcher), only the cell is larger and centred on the footprint's centroid:
#   tri   3 hexes: the art's tile + the two behind it (or the art's tile is one of the back two) — the great work
#   pair  2 hexes side by side                                                         — the council hall, the observatory
# Blender ground (x, y) in hex radii: axial (dq, dr) → x = √3·(dq + dr/2), y = -1.5·dr (camera looks from -y).
#   blender -b --factory-startup --python bigbld3d.py -- [samples] [only,names]   (PATHS_CPU=1 PATHS_MASTER=2 as paths3d)
#   ./export.sh   (WebP into permutation-server/web/frontier/art/bigbld)
import bpy, sys, os, math, random
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "paths", "_src"))
import paths3d as P
C, RA = P.C, P.RA
hx, Z0 = C.hx, P.Z0
cyl, cube, ball, flag, tufts = P.cyl, P.cube, P.ball, P.flag, P.tufts
S3 = math.sqrt(3)

# the cells (@1x px; @2x / @0.5x are 2x / 0.5x): width, top (above the anchor), bottom — even at every size.
# Keep in step with map/bigbld.mjs BIG_CELLS.
CELLS = {"tri": (160, 136, 60), "pair": (168, 116, 52)}
# footprint hex centres about the centroid
FOOT = {"tri": [(0.0, -1.0), (-S3 / 2, 0.5), (S3 / 2, 0.5)], "pair": [(-S3 / 2, 0.0), (S3 / 2, 0.0)]}

FILL = [hx(c) for c in P.FILL]
DARK = [hx(c) for c in P.DARK]
STONE, STONE_D, STONE_L, GOLD = P.STONE, P.STONE_D, P.STONE_L, P.GOLD
MARBLE, MARBLE_D = hx("#eef0f4"), hx("#b9bfcc")
SCI_BLUE, SCI_BLUE_D, SCI_CYAN, BRASS = hx("#2f6fe0"), hx("#1d3f8f"), hx("#5ff0ff"), hx("#d9a441")
VIOLET, VIOLET_D, WHITE = hx("#7d4fd6"), hx("#4b2d8c"), hx("#f6f3ea")
PAVE, PAVE_D = hx("#d9cfb6"), hx("#a8997c")
LEAF, LEAF_D = hx("#5f8a3a"), hx("#3f6328")

def camera(ppu, shape):
    w, top, bot = (v / 44 for v in CELLS[shape])
    sc = bpy.context.scene
    cd = bpy.data.cameras.new("cam")
    cd.type = "ORTHO"
    cd.sensor_fit = "VERTICAL"
    cd.ortho_scale = top + bot
    cd.shift_y = ((top - bot) / 2) / cd.ortho_scale
    cd.clip_start, cd.clip_end = 1, 60
    cam = bpy.data.objects.new("cam", cd)
    a = math.pi / 2 - C.ELEV
    cam.rotation_euler = (a, 0, 0)
    cam.location = -Vector((0, math.sin(a), -math.cos(a))) * 20
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x = int(round(w * ppu))
    sc.render.resolution_y = int(round((top + bot) * ppu))
    sc.render.resolution_percentage = 100

def catcher(shape):
    for (cx, cy) in FOOT[shape]:
        mb = C.MB("catcher", ["ground"])
        vs = [mb.bm.verts.new(Vector((cx + 1.0 * math.cos(math.radians(90 + 60 * k)), cy + 1.0 * math.sin(math.radians(90 + 60 * k)), Z0))) for k in range(6)]
        mb.bm.faces.new(vs)
        ob = mb.link(); ob.is_shadow_catcher = True
        ob.data.materials.append(RA.material("ground"))

def pave(K, shape, r=0.78):
    """The footprint's paving: one flat stone plate a hex (the ground of the whole building, so it reads as one place)."""
    for (x, y) in FOOT[shape]:
        cyl(K, "masonry", x, y, Z0, r, 0.018, PAVE_D, seg=6)
        cyl(K, "masonry", x, y, Z0 + 0.018, r * 0.95, 0.008, PAVE, seg=6)

def tree(K, x, y, rng, s=1.0):
    cyl(K, "wood", x, y, Z0, 0.018 * s, 0.09 * s, P.WOOD_D, seg=5)
    ball(K, "foliage", x, y, Z0 + 0.13 * s, 0.075 * s, C.mul(LEAF, 0.85 + 0.3 * rng.random()), rng, sz=1.1)

def obelisk(K, x, y, h, col):
    cube(K, "masonry", x, y, Z0, 0.11, 0.11, 0.04, STONE_D)
    cube(K, "masonry", x, y, Z0 + 0.04, 0.07, 0.07, h, col)
    mb = K.mb("metal")
    P.paint(mb, C.cone(mb, x, y, Z0 + 0.04 + h, 0.05, 0.0, 0.08, seg=4, rot=math.pi / 4), GOLD)

# ------------------------------------------------------------------ tri: the great work, complete
def big_work(K, f, rng):
    """The finished great work as a monument complex over three hexes: a five-step ziggurat with a golden shrine and the
    nation's great banner, a grand stair to the front hex, two gilded obelisks and banner masts at the back corners."""
    col, dark = FILL[f], DARK[f]
    pave(K, "tri")
    cx, cy = 0.0, 0.12
    z = Z0 + 0.026
    halves = [0.66, 0.54, 0.43, 0.33, 0.24]
    for i, hw in enumerate(halves):
        h = 0.14
        cube(K, "masonry", cx, cy, z, hw * 2, hw * 2, h, STONE_L if i % 2 == 0 else STONE)
        # the nation's band round each step's top
        # (kept under the step's top: a band whose top lies on the step's top renders black where the two faces meet)
        cube(K, "paint", cx, cy, z + h - 0.045, hw * 2 + 0.014, hw * 2 + 0.014, 0.03, col if i % 2 == 0 else dark)
        z += h
    # the shrine on top: four pillars and a golden pyramid roof
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(K, "masonry", cx + sx * 0.14, cy + sy * 0.14, z, 0.03, 0.2, WHITE, seg=8)
    cube(K, "masonry", cx, cy, z + 0.2, 0.38, 0.38, 0.04, STONE_L)
    mb = K.mb("metal")
    P.paint(mb, C.cone(mb, cx, cy, z + 0.24, 0.26, 0.0, 0.26, seg=4, rot=math.pi / 4), GOLD)
    ball(K, "lamp", cx, cy, z + 0.08, 0.06, hx("#ffd77a"), rng, jit=0.0)
    flag(K, cx, cy, z + 0.5 - Z0, col, w=0.3, fh=0.17, dark=dark, z=Z0)
    # the grand stair down the front face onto the front hex
    for k in range(9):
        cube(K, "masonry", cx, cy - 0.66 - 0.06 * (8 - k) + 0.0, Z0 + 0.026 + 0.075 * k, 0.26, 0.07, 0.075, STONE_D if k % 2 else STONE_L)
    cube(K, "paint", cx, cy - 1.2, Z0 + 0.026, 0.3, 0.3, 0.006, col)   # a carpet of the nation's colour at the stair's foot
    # gilded obelisks either side of the stair, braziers at its foot
    for sx in (-1, 1):
        obelisk(K, sx * 0.42, -1.05, 0.5, STONE_L)
        cyl(K, "metal", sx * 0.2, -1.3, Z0 + 0.026, 0.03, 0.08, BRASS, seg=8)
        ball(K, "lamp", sx * 0.2, -1.3, Z0 + 0.12, 0.035, hx("#ffb347"), rng, jit=0.0)
    # banner masts at the back corners
    for (x, y, side) in ((-1.25, 0.75, -1), (1.25, 0.75, 1)):
        flag(K, x, y, 0.7, col, w=0.22, fh=0.13, side=side, dark=dark)
    # trees round the plaza's rim
    for (x, y) in ((-0.95, -0.45), (0.95, -0.45), (-1.35, 0.25), (1.35, 0.25), (-0.6, 1.05), (0.6, 1.05), (-0.55, -1.55), (0.55, -1.55)):
        tree(K, x, y, rng, 1.25)

# ------------------------------------------------------------------ pair: the council hall
def big_council(K, f, rng):
    """The world council's hall over two hexes: a long white colonnade under a violet roof with a golden dome in the
    middle, the six nations' banners along the front, the chosen nation's great banner over the dome."""
    pave(K, "pair")
    L, D = 1.9, 0.6
    cube(K, "masonry", 0, 0.05, Z0 + 0.026, L + 0.16, D + 0.16, 0.06, STONE_D)
    cube(K, "masonry", 0, 0.05, Z0 + 0.086, L + 0.06, D + 0.06, 0.04, MARBLE_D)
    z = Z0 + 0.126
    cube(K, "masonry", 0, 0.12, z, L - 0.12, D - 0.2, 0.3, MARBLE)       # the hall's wall behind the columns
    for i in range(12):
        x = -L / 2 + 0.06 + i * (L - 0.12) / 11
        cyl(K, "masonry", x, -0.2, z, 0.032, 0.3, WHITE, seg=10)
    cube(K, "masonry", 0, 0.05, z + 0.3, L, D, 0.05, MARBLE_D)
    # the roof: two violet slopes (a low gable) and the golden dome on a drum
    for sy in (-1, 1):
        cube(K, "paint", 0, 0.05 + sy * 0.15, z + 0.35, L - 0.02, 0.32, 0.06 - 0.02 * sy, VIOLET if sy < 0 else VIOLET_D)
    cyl(K, "masonry", 0, 0.08, z + 0.38, 0.24, 0.14, MARBLE, seg=20)
    ball(K, "metal", 0, 0.08, z + 0.52, 0.24, GOLD, rng, sz=0.9, jit=0.0, sub=3)
    flag(K, 0, 0.08, z + 0.95 - Z0, FILL[f], w=0.28, fh=0.16, dark=DARK[f], z=Z0)
    # the six nations' banners along the front, the chosen one taller
    for n in range(6):
        x = -0.9 + n * 0.36
        flag(K, x, -0.58, 0.42 if n == f else 0.3, FILL[n], w=0.13, fh=0.08, dark=DARK[n], side=1 if x < 0 else -1)
    # the front stair and laurel bushes
    for k in range(3):
        cube(K, "masonry", 0, -0.37 - 0.05 * (2 - k), Z0 + 0.026 + 0.033 * k, 0.6, 0.06, 0.035, STONE_L)
    for (x, y) in ((-1.25, -0.4), (1.25, -0.4), (-1.3, 0.5), (1.3, 0.5)):
        tree(K, x, y, rng, 1.2)

# ------------------------------------------------------------------ pair: the observatory academy
def big_library(K, f, rng):
    """Science's great academy over two hexes: a marble library hall on the left joined by an arcade to a tall
    observatory tower under a royal-blue dome on the right, its telescope out, cyan lamps, the nation's pennant."""
    col, dark = FILL[f], DARK[f]
    pave(K, "pair")
    # the library hall (left hex)
    x0 = -S3 / 2
    cube(K, "masonry", x0, 0.05, Z0 + 0.026, 0.95, 0.75, 0.05, MARBLE_D)
    cube(K, "masonry", x0, 0.08, Z0 + 0.076, 0.85, 0.6, 0.32, MARBLE)
    for i in range(6):
        cyl(K, "masonry", x0 - 0.36 + i * 0.144, -0.26, Z0 + 0.076, 0.026, 0.32, WHITE, seg=8)
    mb = K.mb("paint")
    P.paint(mb, C.cone(mb, x0, 0.08, Z0 + 0.396, 0.58, 0.0, 0.22, seg=4, rot=math.pi / 4), SCI_BLUE)
    for i in range(4):
        cube(K, "lamp", x0 - 0.27 + i * 0.18, -0.215, Z0 + 0.16, 0.06, 0.01, 0.12, hx("#9ff6ff"))
    flag(K, x0 - 0.38, -0.36, 0.5, col, w=0.16, fh=0.1, dark=dark, side=-1)
    # the arcade between them
    for i in range(3):
        cyl(K, "masonry", -0.35 + i * 0.25, -0.05, Z0 + 0.026, 0.025, 0.22, WHITE, seg=8)
    cube(K, "masonry", -0.1, -0.05, Z0 + 0.246, 0.7, 0.16, 0.04, MARBLE_D)
    # the observatory tower (right hex)
    x1 = S3 / 2
    cyl(K, "masonry", x1, 0.1, Z0 + 0.026, 0.52, 0.06, MARBLE_D, seg=8)
    cyl(K, "masonry", x1, 0.1, Z0 + 0.086, 0.36, 0.55, MARBLE, seg=20)
    for k in range(3):
        cyl(K, "masonry", x1, 0.1, Z0 + 0.2 + 0.16 * k, 0.375, 0.02, SCI_BLUE_D, seg=20)
    cyl(K, "masonry", x1, 0.1, Z0 + 0.636, 0.39, 0.035, MARBLE_D, seg=20)
    ball(K, "paint", x1, 0.1, Z0 + 0.67, 0.36, SCI_BLUE, rng, sz=0.85, jit=0.0, sub=3)
    cube(K, "paint", x1, -0.08, Z0 + 0.8, 0.09, 0.3, 0.2, SCI_BLUE_D)
    P.cube(K, "metal", x1 + 0.03, -0.25, Z0 + 0.86, 0.07, 0.07, 0.07, BRASS)
    from mathutils import Matrix
    import bmesh
    mbm = K.mb("metal")
    before = set(mbm.bm.faces)
    bmesh.ops.create_cube(mbm.bm, size=1.0, matrix=Matrix.Translation((x1 + 0.03, -0.3, Z0 + 0.98)) @ Matrix.Rotation(-0.8, 4, "X") @ Matrix.Diagonal((0.07, 0.46, 0.07, 1)))
    P.paint(mbm, mbm.new_faces_since(before), BRASS)
    ball(K, "lamp", x1 + 0.03, -0.47, Z0 + 1.15, 0.04, SCI_CYAN, rng, jit=0.0)
    for a in (-0.6, 0.0, 0.6):
        cube(K, "lamp", x1 + 0.36 * math.sin(a), 0.1 - 0.36 * math.cos(a), Z0 + 0.3, 0.06, 0.01, 0.1, hx("#9ff6ff"), rot=a)
    for (x, y) in ((-1.45, 0.45), (1.5, -0.35), (0.05, 0.55), (-0.05, -0.55)):
        tree(K, x, y, rng, 1.1)

JOBS = []
for f in range(6):
    JOBS.append((f"big_work_{f}", "tri", lambda K, r, f=f: big_work(K, f, r)))
    JOBS.append((f"big_council_{f}", "pair", lambda K, r, f=f: big_council(K, f, r)))
    JOBS.append((f"big_library_{f}", "pair", lambda K, r, f=f: big_library(K, f, r)))

def main():
    RA.setup()
    if os.environ.get("PATHS_CPU"):
        bpy.context.scene.cycles.device = "CPU"
    bpy.context.scene.cycles.transparent_max_bounces = 16
    P.materials()
    out = os.environ.get("BIGBLD_OUT") or os.path.join(HERE, "..", "_out")
    raw = os.path.join(out, "_raw")
    os.makedirs(raw, exist_ok=True)
    for sub in ("@2x", "@1x", "@0.5x"):
        os.makedirs(os.path.join(out, sub), exist_ok=True)
    for name, shape, fn in JOBS:
        if P.ONLY and name not in P.ONLY:
            continue
        P.fresh()
        camera(C.PPU1 * P.MASTER, shape)
        C.sun(2.7, 2.5, color=(1.0, 0.94, 0.84), direction=(0.55, 0.5, -1.0))
        catcher(shape)
        K = P.Kit()
        fn(K, random.Random(name))
        K.link(1.0)
        path = os.path.join(raw, name + ".png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        px = RA.grade(C.load_px(path))
        # (the catcher's faint haze over the whole cell is cut: else the sprite's box is the whole cell — tile-props)
        px[px[..., 3] < 0.06] = 0
        for sub, k in (("@2x", P.MASTER // 2), ("@1x", P.MASTER), ("@0.5x", P.MASTER * 2)):
            C.save_px(px if k == 1 else C.downsample(px, k), os.path.join(out, sub, name + ".png"))
        print("RENDERED bigbld", name, flush=True)

if __name__ == "__main__":
    main()
