# Wylls win-path tile props (WYL-16 path-tiles), in the map art's own pipeline (style A, 2.5D diorama):
# Cycles, the tiles' world light (0.42) and sun (2.7, 2.5 deg, warm, direction (0.55, 0.5, -1)), the map camera
# (orthographic, elevation asin 0.76), vertex-colour materials with AO, the tiles' grade. Every sprite is one tile cell
# (88 x 104 px at @1x, anchor (44, 62): the hex's centre on the ground plane), drawn by map/sprites.mjs over the tile.
# The ground is a shadow catcher: the props keep their soft contact shadow on any terrain.
#   blender -b --factory-startup --python paths3d.py -- [samples] [only,names]
#   PATHS_CPU=1 blender …   (render on the CPU: no Metal kernel compile, fine for these small cells)
#   ./export.sh   (WebP into permutation-server/web/frontier/art/paths)
# Reuses the tile helpers copied into docs/frontier/art/units/_src (common.py, render_a.py).
import bpy, sys, os, math, random
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
import common as C
import render_a as RA
hx = C.hx

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RA.SAMPLES = int(ARGV[0]) if ARGV and ARGV[0].isdigit() else 96
ONLY = set(ARGV[1].split(",")) if len(ARGV) > 1 else None
# the master's scale over @1x: 4 as the tiles (a 352 x 416 render), or 2 (PATHS_MASTER=2: @2x rendered directly, 4x
# fewer pixels — what these small props were exported with on a loaded machine; the box downsample makes @1x / @0.5x)
MASTER = int(os.environ.get("PATHS_MASTER", "4"))
OUT = os.environ.get("PATHS_OUT") or os.path.join(HERE, "..", "_out")

# the nations' colours, as the page draws them (web/frontier/palette.mjs NATION_FILL / NATION_DARK)
FILL = ["#cc303b", "#31bedb", "#eac21b", "#a34cd8", "#edeee7", "#f19232"]
DARK = ["#81242c", "#237489", "#8c721c", "#69338c", "#5f6a68", "#9c581f"]
STONE, STONE_D, STONE_L = hx("#cbbd9f"), hx("#9a8c74"), hx("#e2d6bb")
WOOD, WOOD_D = hx("#8a6440"), hx("#5a3e26")
ROOF, COPPER, GOLD = hx("#8c4a32"), hx("#5f9c86"), hx("#e0b84e")
LINEN, CANVAS = hx("#f3efe2"), hx("#d8ccb0")
Z0 = C.H_LAND

# ------------------------------------------------------------------ materials (the units' recipes, trimmed)
def materials():
    t = RA.NT("fabric")
    weave = t.math("MULTIPLY_ADD", t.noise(420.0, detail=2.0), 0.08, 0.96)
    col = t.vmul(t.vmul(t.vcol(), weave), t.ao_k(0.03, 0.5))
    RA._M["fabric"] = t.finish(col, rough=0.85, spec=0.18, translucent=0.15)
    t = RA.NT("masonry")
    v = t.math("MULTIPLY_ADD", t.noise(60.0, detail=5.0), 0.18, 0.9)
    col = t.vmul(t.vmul(t.vcol(), v), t.ao_k(0.03, 0.45))
    t.bump(t.noise(120.0, detail=6.0), 0.35, 0.004)
    RA._M["masonry"] = t.finish(col, rough=0.9, spec=0.15)
    t = RA.NT("metal")
    m = t.finish(t.vmul(t.vcol(), t.ao_k(0.03, 0.5)), rough=0.35, spec=0.5)
    m.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 0.8
    RA._M["metal"] = m
    t = RA.NT("paint")
    RA._M["paint"] = t.finish(t.vmul(t.vcol(), t.ao_k(0.03, 0.5)), rough=0.45, spec=0.35)
    t = RA.NT("lamp")
    em = t.N.new("ShaderNodeEmission")
    t.L.new(t.vcol(), em.inputs["Color"]); em.inputs["Strength"].default_value = 6.0
    t.L.new(em.outputs[0], t.out.inputs["Surface"])
    RA._M["lamp"] = t.m

# ------------------------------------------------------------------ geometry helpers
class Kit:
    """One mesh per role; everything is placed in hex units (radius 1) on the ground plane Z0."""
    def __init__(self):
        self.m = {}
    def mb(self, role):
        if role not in self.m:
            self.m[role] = C.MB(role, [role])
        return self.m[role]
    def link(self, scale=1.0):
        obs = [mb.link() for mb in self.m.values()]
        RA.assign(obs)
        # (a prop scaled about the hex's centre on the ground plane: it keeps standing on Z0)
        for ob in obs:
            ob.scale = (scale, scale, scale)
            ob.location.z = Z0 * (1 - scale)
        return obs

def paint(mb, faces, col):
    mb.paint(faces, lambda co: col, smooth=False)

def cyl(K, role, x, y, z, r, h, col, seg=10, r2=None):
    mb = K.mb(role)
    paint(mb, C.cone(mb, x, y, z, r, r if r2 is None else r2, h, seg=seg), col)

def cube(K, role, x, y, z, sx, sy, sz, col, rot=0.0):
    C.box(K.mb(role), Vector((x, y, z + sz / 2)), Vector((math.cos(rot), math.sin(rot), 0)), (sx, sy, sz), col)

def ball(K, role, x, y, z, r, col, rng, sz=1.0, jit=0.15, sub=2):
    mb = K.mb(role)
    paint(mb, C.blob(mb, x, y, z, r, rng, sub=sub, sz=sz, jit=jit), col)

def flag(K, x, y, h, col, w=0.11, fh=0.065, pole=WOOD_D, side=1, z=Z0, dark=None):
    """A pole and a cloth banner (two panels, a little fold so it reads as cloth)."""
    cyl(K, "wood", x, y, z, 0.007, h, pole, seg=6)
    cyl(K, "metal", x, y, z + h, 0.011, 0.012, GOLD, seg=6)
    a = 0.45 * side
    cube(K, "fabric", x + side * w * 0.25, y - 0.004, z + h - fh - 0.005, w * 0.5, 0.006, fh, col, rot=a * 0.25)
    cube(K, "fabric", x + side * w * 0.72, y - 0.012, z + h - fh - 0.012, w * 0.48, 0.006, fh * 0.95, col, rot=-a * 0.3)
    if dark is not None:
        cube(K, "fabric", x + side * w * 0.5, y - 0.016, z + h - fh * 0.62, w * 0.9, 0.007, fh * 0.16, dark, rot=0.0)

def catcher(r=0.95):
    mb = C.MB("catcher", ["ground"])
    vs = [mb.bm.verts.new(Vector((r * math.cos(math.radians(90 + 60 * k)), r * math.sin(math.radians(90 + 60 * k)), Z0))) for k in range(6)]
    mb.bm.faces.new(vs)
    ob = mb.link(); ob.is_shadow_catcher = True
    ob.data.materials.append(RA.material("ground"))
    return ob

def tufts(K, rng, n, rad=0.42, col=hx("#7d9a48")):
    for _ in range(n):
        a, d = rng.random() * math.tau, rad * (0.55 + 0.45 * rng.random())
        ball(K, "foliage", d * math.cos(a), d * math.sin(a) * 0.9, Z0 + 0.008, 0.022 + 0.012 * rng.random(), C.mul(col, 0.85 + 0.3 * rng.random()), rng, sz=0.6)

# ------------------------------------------------------------------ the props
def library(K, f, rng):
    """Science: a small domed rotunda of learning (pale stone, copper dome, a lit lantern), its nation's pennant."""
    cyl(K, "masonry", 0, 0, Z0, 0.2, 0.025, STONE_D, seg=16)
    cyl(K, "masonry", 0, 0, Z0 + 0.025, 0.17, 0.02, STONE, seg=16)
    cyl(K, "masonry", 0, 0, Z0 + 0.045, 0.115, 0.11, STONE_L, seg=16)
    for i in range(10):
        a = i * math.tau / 10
        cyl(K, "masonry", 0.145 * math.cos(a), 0.145 * math.sin(a), Z0 + 0.045, 0.012, 0.11, STONE_L, seg=6)
    cyl(K, "masonry", 0, 0, Z0 + 0.155, 0.165, 0.022, STONE, seg=16)
    ball(K, "metal", 0, 0, Z0 + 0.175, 0.13, COPPER, rng, sz=0.62, jit=0.0, sub=3)
    cyl(K, "masonry", 0, 0, Z0 + 0.25, 0.03, 0.04, STONE_L, seg=8)
    ball(K, "lamp", 0, 0, Z0 + 0.272, 0.018, hx("#ffd27a"), rng, jit=0.0)
    cyl(K, "metal", 0, 0, Z0 + 0.29, 0.035, 0.012, GOLD, seg=8, r2=0.004)
    # the door's warm glow and two lit windows (under the colonnade, toward the camera)
    cube(K, "lamp", 0, -0.113, Z0 + 0.045, 0.04, 0.006, 0.06, hx("#ffc766"))
    for a in (-0.9, 0.9):
        cube(K, "lamp", 0.1 * math.sin(a), -0.1 * math.cos(a) + 0.0, Z0 + 0.085, 0.022, 0.006, 0.03, hx("#ffd98a"), rot=a)
    # book crates and a scroll rack outside
    cube(K, "wood", 0.25, -0.12, Z0, 0.06, 0.05, 0.04, WOOD, rot=0.3)
    cube(K, "paint", 0.25, -0.12, Z0 + 0.04, 0.045, 0.035, 0.012, hx("#7a2f2a"), rot=0.3)
    cube(K, "paint", 0.25, -0.12, Z0 + 0.052, 0.04, 0.03, 0.01, hx("#2f4f7a"), rot=0.5)
    flag(K, -0.26, -0.05, 0.3, hx(FILL[f]), dark=hx(DARK[f]))
    tufts(K, rng, 6, 0.38)

def ziggurat(K, tiers, top_done):
    """The great work: a stepped monument (the goal card's own glyph), `tiers` of 4 built."""
    sizes = [0.5, 0.38, 0.27, 0.17]
    z = Z0
    for i in range(tiers):
        s, h = sizes[i], 0.075 if i < 3 else 0.065
        cube(K, "masonry", 0, 0, z, s, s * 0.9, h, hx("#c7b48e") if i % 2 == 0 else hx("#a8936c"))
        # the courses: a shadowed joint half-way up each step, and a lighter coping on its top edge
        cube(K, "masonry", 0, 0, z + h * 0.48, s + 0.006, s * 0.9 + 0.006, 0.008, hx("#7d6a4e"))
        cube(K, "masonry", 0, 0, z + h, s + 0.008, s * 0.9 + 0.008, 0.006, hx("#d6c8a8"))
        # a stair up the front of each step
        cube(K, "masonry", 0, -s * 0.45 - 0.02, z, 0.07, 0.04, h * 0.6, STONE_D)
        # a darker course at each step's foot
        cube(K, "masonry", 0, 0, z, s + 0.012, s * 0.9 + 0.012, 0.012, STONE_D)
        z += h + 0.006
    if top_done:
        cyl(K, "metal", 0, 0, z, 0.06, 0.07, GOLD, seg=4, r2=0.0)
    return z

def scaffold(K, half, z0, z1, rng):
    """Timber scaffolding around a square of `half` from z0 to z1."""
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(K, "wood", sx * half, sy * half * 0.9, z0, 0.007, z1 - z0, WOOD, seg=5)
    for zz in (z0 + (z1 - z0) * 0.5, z1 - 0.004):
        cube(K, "wood", 0, -half * 0.9, zz, half * 2, 0.012, 0.008, WOOD_D)
        cube(K, "wood", half, 0, zz, 0.012, half * 1.8, 0.008, WOOD_D)
        cube(K, "wood", -half, 0, zz, 0.012, half * 1.8, 0.008, WOOD_D)

def blocks(K, x, y, rng, n=5):
    for i in range(n):
        cube(K, "masonry", x + rng.uniform(-0.05, 0.05), y + rng.uniform(-0.04, 0.04), Z0 + (0.03 if i >= 3 else 0), 0.05, 0.035, 0.03, C.mul(STONE, 0.9 + 0.15 * rng.random()), rot=rng.uniform(-0.3, 0.3))

def crane(K, x, y, h):
    cyl(K, "wood", x, y, Z0, 0.009, h, WOOD, seg=5)
    cube(K, "wood", x + 0.07, y, Z0 + h - 0.01, 0.2, 0.012, 0.012, WOOD_D)
    cyl(K, "metal", x + 0.15, y, Z0 + h * 0.55, 0.0025, h * 0.43, hx("#3b3329"), seg=4)
    cube(K, "masonry", x + 0.15, y, Z0 + h * 0.5, 0.035, 0.03, 0.03, STONE)

def work(K, f, stage, rng):
    """Economy: the great-work site at stage 0..4 (0 staked out, 1-3 rising under scaffolding, 4 complete)."""
    col, dark = hx(FILL[f]), hx(DARK[f])
    if stage == 0:
        # the footprint staked out with cord, a first course of stones and a pile of blocks
        for sx in (-1, 1):
            for sy in (-1, 1):
                cyl(K, "wood", sx * 0.25, sy * 0.225, Z0, 0.008, 0.06, WOOD, seg=5)
        for (x, y, sx, sy) in ((0, -0.225, 0.5, 0.004), (0, 0.225, 0.5, 0.004), (-0.25, 0, 0.004, 0.45), (0.25, 0, 0.004, 0.45)):
            cube(K, "fabric", x, y, Z0 + 0.045, sx, sy, 0.004, col)
        cube(K, "masonry", -0.12, -0.18, Z0, 0.22, 0.05, 0.022, STONE_D)
        blocks(K, 0.08, 0.02, rng, 6)
        flag(K, -0.25, -0.225, 0.2, col, dark=dark)
    else:
        tiers = min(stage, 3) if stage < 4 else 4
        z = ziggurat(K, tiers, stage == 4)
        if stage < 4:
            scaffold(K, [0.25, 0.19, 0.135][tiers - 1] + 0.02, Z0, z + 0.06, rng)
            blocks(K, 0.3, -0.18, rng, 4)
            if stage >= 2:
                crane(K, -0.32, 0.05, z + 0.12)
            flag(K, 0.27, -0.24, 0.16 + 0.04 * stage, col, dark=dark)
        else:
            for sx in (-1, 1):
                flag(K, sx * 0.27, -0.24, 0.28, col, side=sx, dark=dark)
            flag(K, 0, 0.02, z - Z0 + 0.14, col, w=0.13, fh=0.075, dark=dark, z=Z0)
            # the finished work's warm glow at its door
            cube(K, "lamp", 0, -0.226, Z0, 0.06, 0.006, 0.04, hx("#ffcf70"))
    tufts(K, rng, 5, 0.42)

def route(K, f, rng):
    """Economy: a caravan route mark — a waymark post with the nation's ribbon and two sacks, beside the track."""
    col = hx(FILL[f])
    x, y = 0.2, -0.12
    cube(K, "masonry", x, y, Z0, 0.05, 0.045, 0.15, STONE_L)
    cyl(K, "masonry", x, y, Z0 + 0.15, 0.032, 0.02, STONE, seg=6, r2=0.012)
    cube(K, "fabric", x, y, Z0 + 0.1, 0.056, 0.05, 0.026, col)
    ball(K, "fabric", x - 0.08, y - 0.01, Z0 + 0.026, 0.032, CANVAS, rng, sz=0.9)
    ball(K, "fabric", x - 0.05, y + 0.045, Z0 + 0.022, 0.027, C.mul(CANVAS, 0.9), rng, sz=0.9)
    # the cart track: two worn ruts across the tile
    for off in (-0.035, 0.035):
        cube(K, "masonry", -0.02, 0.0 + off, Z0, 0.3, 0.016, 0.003, hx("#7a6448"), rot=0.52)

def cairn(K, rng, h=0.16):
    z = Z0
    r = 0.09
    while z < Z0 + h:
        ball(K, "masonry", rng.uniform(-0.01, 0.01), rng.uniform(-0.01, 0.01), z + r * 0.45, r, C.mul(STONE, 0.85 + 0.25 * rng.random()), rng, sz=0.55, jit=0.25)
        z += r * 0.75
        r *= 0.8
    return z

def marker(K, f, rng):
    """Exploration: the unexplored marker — a cairn with a tall pennant; grey and tattered while nobody holds it,
    the holder's banner and a small camp (tent and fire) while one does."""
    top = cairn(K, rng)
    for i in range(7):
        a = rng.random() * math.tau; d = 0.22 + 0.15 * rng.random()
        ball(K, "masonry", d * math.cos(a), d * math.sin(a), Z0 + 0.008, 0.02 + 0.01 * rng.random(), C.mul(STONE_D, 0.9 + 0.2 * rng.random()), rng, sz=0.6, jit=0.3)
    if f is None:
        flag(K, 0.0, 0.0, 0.36, hx("#d8d2c0"), w=0.1, fh=0.05, z=Z0, dark=hx("#9a9282"))
        # a ring of old marker stones: nobody has stood here
        for i in range(6):
            a = math.radians(90 + 60 * i + 30)
            cube(K, "masonry", 0.36 * math.cos(a), 0.33 * math.sin(a), Z0, 0.025, 0.02, 0.05, hx("#a49a86"), rot=a)
    else:
        col, dark = hx(FILL[f]), hx(DARK[f])
        flag(K, 0.0, 0.0, 0.38, col, w=0.14, fh=0.07, z=Z0, dark=dark)
        # a small explorer's tent, a fire
        cyl(K, "fabric", -0.25, 0.05, Z0, 0.09, 0.11, hx("#b89a68"), seg=4, r2=0.0)
        cube(K, "fabric", -0.25, -0.012, Z0 + 0.06, 0.03, 0.004, 0.012, col)
        cyl(K, "wood", 0.22, -0.12, Z0, 0.03, 0.012, WOOD_D, seg=6)
        ball(K, "lamp", 0.22, -0.12, Z0 + 0.02, 0.018, hx("#ff9a3a"), rng, sz=1.4, jit=0.2)
    tufts(K, rng, 5, 0.42, col=hx("#8a9a58"))

def survey(K, f, rng):
    """Exploration: an explored-tile mark — a surveyor's stake with the nation's small flag in a ring of pebbles."""
    col = hx(FILL[f])
    x, y = -0.15, 0.06
    flag(K, x, y, 0.16, col, w=0.07, fh=0.04)
    for i in range(7):
        a = i * math.tau / 7
        ball(K, "masonry", x + 0.05 * math.cos(a), y + 0.045 * math.sin(a), Z0 + 0.005, 0.011, STONE_L, rng, sz=0.6)

def council(K, f, rng):
    """Diplomacy: the world council's site — six standing stones, each with one nation's banner, round a stone table;
    the nation the council chose raises its banner over the table."""
    cyl(K, "masonry", 0, 0, Z0, 0.33, 0.012, STONE_D, seg=24)
    cyl(K, "masonry", 0, 0, Z0 + 0.012, 0.31, 0.008, hx("#a99878"), seg=24)
    # a ring of paving joints, so the floor is stone and not a disc
    for i in range(12):
        a = i * math.tau / 12
        cube(K, "masonry", 0.2 * math.cos(a), 0.2 * math.sin(a), Z0 + 0.02, 0.2, 0.006, 0.002, hx("#7d6a4e"), rot=a)
    cyl(K, "masonry", 0, 0, Z0 + 0.02, 0.08, 0.035, STONE_L, seg=16)
    cyl(K, "masonry", 0, 0, Z0 + 0.055, 0.1, 0.012, STONE, seg=16)
    for i in range(6):
        a = math.radians(90 + 60 * i)
        x, y = 0.26 * math.cos(a), 0.24 * math.sin(a)
        cube(K, "masonry", x, y, Z0 + 0.02, 0.035, 0.03, 0.09, C.mul(STONE, 0.92 + 0.1 * rng.random()), rot=a)
        flag(K, x, y, 0.2, hx(FILL[i]), w=0.07, fh=0.045, z=Z0 + 0.11 - 0.09, side=1 if math.cos(a) >= 0 else -1)
    if f is not None:
        flag(K, 0, 0, 0.42, hx(FILL[f]), w=0.15, fh=0.08, z=Z0 + 0.067, dark=hx(GOLD_HEX))
        cyl(K, "metal", 0, 0, Z0 + 0.067, 0.03, 0.012, GOLD, seg=10)
    else:
        cyl(K, "lamp", 0, 0, Z0 + 0.067, 0.02, 0.012, hx("#ffd27a"), seg=10)

GOLD_HEX = "#e0b84e"

def peace(K, rng):
    """Diplomacy: a truce mark for border tiles — two white banners on crossed poles over a laurel-wreathed stone."""
    cube(K, "masonry", 0, 0, Z0, 0.07, 0.05, 0.05, STONE_L)
    mb = K.mb("foliage")
    for i in range(14):
        a = i * math.tau / 14
        paint(mb, C.blob(mb, 0.045 * math.cos(a), -0.028 + 0.012 * math.sin(a), Z0 + 0.03 + 0.016 * math.sin(a), 0.011, rng, sub=1, jit=0.2), hx("#5d7a3a"))
    flag(K, -0.06, 0.03, 0.24, LINEN, w=0.1, fh=0.06, side=-1, dark=hx("#c9c1a8"))
    flag(K, 0.06, 0.03, 0.24, LINEN, w=0.1, fh=0.06, side=1, dark=hx("#c9c1a8"))

def aid(K, f, rng):
    """Diplomacy: an aid caravan's road mark — a small cart of grain sacks under a white flag edged in the sender's colour."""
    col = hx(FILL[f])
    x, y = 0.05, -0.04
    cube(K, "wood", x, y, Z0 + 0.03, 0.17, 0.09, 0.04, WOOD, rot=0.25)
    cube(K, "paint", x + 0.0, y - 0.047, Z0 + 0.045, 0.16, 0.006, 0.014, col, rot=0.25)
    for sx in (-1, 1):
        mb = K.mb("wood")
        wx, wy = x + sx * 0.055 * math.cos(0.25), y + sx * 0.055 * math.sin(0.25) - 0.05
        before = set(mb.bm.faces)
        import bmesh
        from mathutils import Matrix
        M = Matrix.Translation((wx, wy, Z0 + 0.03)) @ Matrix.Rotation(0.25, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")
        bmesh.ops.create_cone(mb.bm, cap_ends=True, segments=10, radius1=0.03, radius2=0.03, depth=0.012, matrix=M)
        paint(mb, mb.new_faces_since(before), WOOD_D)
    for i in range(4):
        ball(K, "fabric", x - 0.05 + 0.033 * i, y + rng.uniform(-0.015, 0.015), Z0 + 0.085, 0.026, C.mul(CANVAS, 0.9 + 0.15 * rng.random()), rng, sz=0.85)
    cube(K, "wood", x - 0.14, y - 0.04, Z0 + 0.035, 0.12, 0.008, 0.008, WOOD_D, rot=0.25)
    flag(K, x + 0.09, y + 0.03, 0.26, LINEN, w=0.1, fh=0.06, dark=col)

# ------------------------------------------------------------------ the list: name -> builder
def jobs():
    out = []
    for f in range(6):
        out.append((f"library_{f}", lambda K, r, f=f: library(K, f, r)))
        for s in range(5):
            out.append((f"work_{s}_{f}", lambda K, r, f=f, s=s: work(K, f, s, r)))
        out.append((f"route_{f}", lambda K, r, f=f: route(K, f, r)))
        out.append((f"marker_{f}", lambda K, r, f=f: marker(K, f, r)))
        out.append((f"survey_{f}", lambda K, r, f=f: survey(K, f, r)))
        out.append((f"council_{f}", lambda K, r, f=f: council(K, f, r)))
        out.append((f"aid_{f}", lambda K, r, f=f: aid(K, f, r)))
    out.append(("marker_open", lambda K, r: marker(K, None, r)))
    out.append(("council_open", lambda K, r: council(K, None, r)))
    out.append(("peace", lambda K, r: peace(K, r)))
    return out

def fresh():
    C.reset_scene()
    for o in list(bpy.data.cameras): bpy.data.cameras.remove(o)
    for o in list(bpy.data.lights): bpy.data.lights.remove(o)

def main():
    RA.setup()
    if os.environ.get("PATHS_CPU"):
        # (PATHS_CPU=1: the CPU device — no Metal kernel compile; the cells are small)
        bpy.context.scene.cycles.device = "CPU"
    bpy.context.scene.cycles.transparent_max_bounces = 16
    materials()
    raw = os.path.join(OUT, "_raw")
    os.makedirs(raw, exist_ok=True)
    for sub in ("@2x", "@1x", "@0.5x"):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
    for name, fn in jobs():
        if ONLY and name not in ONLY and name.split("_")[0] not in ONLY:
            continue
        fresh()
        C.camera(C.PPU1 * MASTER)
        C.sun(2.7, 2.5, color=(1.0, 0.94, 0.84), direction=(0.55, 0.5, -1.0))
        catcher()
        K = Kit()
        fn(K, random.Random(name.split("_")[0]))
        kind = name.split("_")[0]
        K.link({"route": 1.35, "aid": 1.5, "survey": 1.7, "peace": 1.7}.get(kind, 1.35))
        path = os.path.join(raw, name + ".png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        px = RA.grade(C.load_px(path))
        for sub, k in (("@2x", MASTER // 2), ("@1x", MASTER), ("@0.5x", MASTER * 2)):
            C.save_px(px if k == 1 else C.downsample(px, k), os.path.join(OUT, sub, name + ".png"))
        print("RENDERED path", name, flush=True)

if __name__ == "__main__":
    main()
