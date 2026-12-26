# Wylls win-path tile VARIATIONS (tile-paths, r0ze 2026-12-08 18:30 「経済とか外交などのそれぞれの勝利条件に紐づくようなものも
# ほしい」「バリエーション」): big, bold, path-coloured props that stand on the tiles round a nation's castle / work site /
# the marker as that nation goes along a win path (map/pathtiles-variety.mjs picks the tiles and the look per tile).
# Same pipeline, light, camera and grade as paths3d.py (style A, one tile cell per sprite, shadow catcher), so they sit
# with the shipped art. Bar (r0ze 18:30 「小さいしあんまかわりばえしないね」): each fills ~1/2–2/3 of the hex, one strong
# silhouette, one saturated colour family per path:
#   science     white marble + royal blue + cyan glow      v_sci_observatory / v_sci_lab / v_sci_crystal
#   economy     gold + market red + wheat                  v_eco_farm / v_eco_market / v_eco_mine / v_eco_caravanserai
#   exploration teal + lighthouse red/white + mossy stone  v_exp_outpost / v_exp_ruins / v_exp_lighthouse / v_exp_landmark
#   diplomacy   white + violet + gold laurel               v_dip_embassy / v_dip_council / v_dip_monument / v_dip_gate
#   conquest    dark stone + crimson + ember               v_war_tower / v_war_siege / v_war_fort / v_war_scorch
#   blender -b --factory-startup --python variety3d.py -- [samples] [only,names]   (PATHS_CPU=1 PATHS_MASTER=2 as paths3d)
#   ./export.sh   (WebP into permutation-server/web/frontier/art/paths, next to the path art)
import bpy, sys, os, math, random
import bmesh
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import paths3d as P
C, RA = P.C, P.RA
hx, Z0 = C.hx, P.Z0
cyl, cube, ball, flag, tufts = P.cyl, P.cube, P.ball, P.flag, P.tufts

# ------------------------------------------------------------------ palettes (one family per path)
MARBLE, MARBLE_D = hx("#eef0f4"), hx("#b9bfcc")
SCI_BLUE, SCI_BLUE_D, SCI_CYAN, BRASS = hx("#2f6fe0"), hx("#1d3f8f"), hx("#5ff0ff"), hx("#d9a441")
GOLD, GOLD_D, AWN_R, AWN_Y, WHEAT = hx("#f2b630"), hx("#a8741c"), hx("#e0452f"), hx("#f6d34a"), hx("#e8c547")
TEAL, TEAL_D, LH_RED, MOSS, RUIN = hx("#1fa37a"), hx("#12684e"), hx("#d23a2a"), hx("#5f8a3a"), hx("#b5ad98")
WHITE, VIOLET, VIOLET_D, LAUREL = hx("#f6f3ea"), hx("#7d4fd6"), hx("#4b2d8c"), hx("#4f7a32")
WSTONE, WSTONE_D, CRIMSON, CRIMSON_D, CHAR, EMBER = hx("#7a7068"), hx("#4c443e"), hx("#b0141e"), hx("#6a0c12"), hx("#2a2522"), hx("#ff7a1a")
WOOD, WOOD_D, CANVAS = P.WOOD, P.WOOD_D, P.CANVAS

def mbox(K, role, M, col):
    """A unit cube through matrix M (any rotation: windmill sails, tilted stones, catapult arm)."""
    mb = K.mb(role)
    before = set(mb.bm.faces)
    bmesh.ops.create_cube(mb.bm, size=1.0, matrix=M)
    P.paint(mb, mb.new_faces_since(before), col)

def pyr(K, role, x, y, z, r, h, col, seg=4, rot=math.pi / 4):
    mb = K.mb(role)
    P.paint(mb, C.cone(mb, x, y, z, r, 0.0, h, seg=seg, rot=rot), col)

def ring_of(n, rad, a0=0.0):
    return [(rad * math.cos(a0 + i * math.tau / n), rad * math.sin(a0 + i * math.tau / n)) for i in range(n)]

def plinth(K, r, h, col, colD, seg=6, rot=0.0):
    mb = K.mb("masonry")
    P.paint(mb, C.cone(mb, 0, 0, Z0, r, r * 0.96, h, seg=seg, rot=rot), colD)
    P.paint(mb, C.cone(mb, 0, 0, Z0 + h, r * 0.92, r * 0.9, h * 0.5, seg=seg, rot=rot), col)
    return Z0 + h * 1.5

# ------------------------------------------------------------------ science
def sci_observatory(K, rng):
    """A white marble observatory drum under a big royal-blue dome with its slit open and a brass telescope out."""
    z = plinth(K, 0.5, 0.04, MARBLE, MARBLE_D, seg=8, rot=math.pi / 8)
    cyl(K, "masonry", 0, 0.02, z, 0.3, 0.2, MARBLE, seg=20)
    cyl(K, "masonry", 0, 0.02, z + 0.2, 0.32, 0.025, MARBLE_D, seg=20)
    ball(K, "paint", 0, 0.02, z + 0.225, 0.3, SCI_BLUE, rng, sz=0.85, jit=0.0, sub=3)
    # the slit: a dark band over the dome toward the camera, and the telescope tube out of it
    cube(K, "paint", 0, -0.12, z + 0.32, 0.07, 0.24, 0.16, SCI_BLUE_D)
    mbox(K, "metal", Matrix.Translation((0.03, -0.2, z + 0.42)) @ Matrix.Rotation(-0.75, 4, "X") @ Matrix.Diagonal((0.06, 0.34, 0.06, 1)), BRASS)
    ball(K, "lamp", 0.03, -0.33, z + 0.54, 0.035, SCI_CYAN, rng, jit=0.0)
    # star-chart pillars and glowing windows round the drum
    for (x, y) in ring_of(6, 0.42, math.pi / 6):
        cyl(K, "masonry", x, y, Z0 + 0.06, 0.03, 0.22, MARBLE, seg=8)
        ball(K, "lamp", x, y, Z0 + 0.3, 0.03, SCI_CYAN, rng, jit=0.0)
    for a in (-0.7, 0, 0.7):
        cube(K, "lamp", 0.3 * math.sin(a), 0.02 - 0.3 * math.cos(a), z + 0.07, 0.05, 0.01, 0.08, hx("#9ff6ff"), rot=a)
    tufts(K, rng, 5, 0.52)

def sci_lab(K, rng):
    """An alchemist's tower: tall blue-roofed spire, a giant glowing cyan flask on the roof terrace, copper still pipes."""
    z = plinth(K, 0.42, 0.035, MARBLE, MARBLE_D, seg=6)
    cyl(K, "masonry", -0.06, 0.04, z, 0.17, 0.5, MARBLE, seg=8)
    for k in range(4):
        cyl(K, "masonry", -0.06, 0.04, z + 0.12 * k + 0.1, 0.18, 0.015, MARBLE_D, seg=8)
    pyr(K, "paint", -0.06, 0.04, z + 0.5, 0.22, 0.34, SCI_BLUE, seg=8, rot=math.pi / 8)
    cyl(K, "metal", -0.06, 0.04, z + 0.84, 0.012, 0.08, BRASS, seg=6)
    # the side hall with the big flask
    cube(K, "masonry", 0.2, -0.08, z, 0.26, 0.26, 0.2, MARBLE)
    cube(K, "paint", 0.2, -0.08, z + 0.2, 0.3, 0.3, 0.025, SCI_BLUE_D)
    ball(K, "lamp", 0.2, -0.08, z + 0.33, 0.12, SCI_CYAN, rng, jit=0.0, sub=3)
    cyl(K, "lamp", 0.2, -0.08, z + 0.42, 0.04, 0.1, hx("#9ff6ff"), seg=10)
    cyl(K, "metal", 0.2, -0.08, z + 0.52, 0.05, 0.02, BRASS, seg=10)
    # copper still pipes into the tower and lit windows
    mbox(K, "metal", Matrix.Translation((0.07, -0.02, z + 0.36)) @ Matrix.Rotation(0.9, 4, "Y") @ Matrix.Diagonal((0.2, 0.03, 0.03, 1)), hx("#c47a3a"))
    for k in range(3):
        cube(K, "lamp", -0.06, 0.04 - 0.17, z + 0.12 + 0.13 * k, 0.04, 0.01, 0.06, hx("#9ff6ff"))
    # crates of samples
    for (x, y) in ((-0.3, -0.22), (-0.22, -0.3)):
        cube(K, "wood", x, y, Z0, 0.08, 0.07, 0.07, WOOD, rot=rng.uniform(-0.4, 0.4))
    tufts(K, rng, 4, 0.5)

def sci_crystal(K, rng):
    """A crystal research site: a cluster of tall cyan crystal spires in timber scaffolding, a blue survey tent, lamps."""
    cyl(K, "masonry", 0, 0, Z0, 0.45, 0.02, hx("#8a93a6"), seg=10)
    spires = [(0.0, 0.05, 0.11, 0.78), (-0.17, 0.0, 0.08, 0.5), (0.15, 0.08, 0.08, 0.58), (0.08, -0.13, 0.06, 0.36), (-0.1, -0.15, 0.06, 0.3), (-0.04, 0.2, 0.07, 0.44)]
    for (x, y, r, h) in spires:
        lean = rng.uniform(-0.18, 0.18)
        # (painted, not lamp: an emissive crystal burns out to white; a small lamp core keeps the glow)
        mb = K.mb("metal")
        before = set(mb.bm.faces)
        M = Matrix.Translation((x, y, Z0 + 0.02)) @ Matrix.Rotation(lean, 4, "Y") @ Matrix.Rotation(rng.uniform(-0.15, 0.15), 4, "X")
        bmesh.ops.create_cone(mb.bm, cap_ends=True, segments=6, radius1=r, radius2=r * 0.85, depth=h * 0.8, matrix=M @ Matrix.Translation((0, 0, h * 0.4)))
        bmesh.ops.create_cone(mb.bm, cap_ends=True, segments=6, radius1=r * 0.85, radius2=0.0, depth=h * 0.2, matrix=M @ Matrix.Translation((0, 0, h * 0.9)))
        P.paint(mb, mb.new_faces_since(before), C.mix(SCI_CYAN, hx("#3a8cff"), 0.25 + rng.random() * 0.5))
        ball(K, "lamp", x, y - r * 0.5, Z0 + 0.04 + h * 0.3, r * 0.45, hx("#8ff4ff"), rng, jit=0.0)
    # scaffold round the big one
    P.scaffold(K, 0.16, Z0, Z0 + 0.45, rng)
    # survey tent (blue) and a lamp post
    pyr(K, "fabric", -0.3, -0.24, Z0, 0.11, 0.14, SCI_BLUE)
    cyl(K, "wood", 0.32, -0.2, Z0, 0.01, 0.28, WOOD_D, seg=6)
    ball(K, "lamp", 0.32, -0.2, Z0 + 0.29, 0.03, hx("#ffd27a"), rng, jit=0.0)
    tufts(K, rng, 4, 0.52, col=hx("#7d8fa0"))

# ------------------------------------------------------------------ economy
def eco_farm(K, rng):
    """Farmland: golden wheat strips, haystacks and a tall windmill with four big sails."""
    for i in range(7):
        y = -0.36 + i * 0.1
        w = 0.8 - abs(y) * 0.9
        cube(K, "wheat", 0.05, y, Z0, w, 0.07, 0.035 + 0.01 * (i % 2), WHEAT if i % 2 else C.mul(WHEAT, 0.86))
    for (x, y) in ((0.3, -0.22), (0.36, 0.05)):
        ball(K, "wheat", x, y, Z0 + 0.04, 0.07, hx("#d9a93a"), rng, sz=0.9, jit=0.1)
    # windmill
    cyl(K, "masonry", -0.2, 0.1, Z0, 0.13, 0.42, hx("#e9dcc2"), seg=8, r2=0.09)
    pyr(K, "paint", -0.2, 0.1, Z0 + 0.42, 0.12, 0.14, AWN_R, seg=8, rot=math.pi / 8)
    hub = Vector((-0.2, 0.0, Z0 + 0.4))
    for k in range(4):
        a = k * math.pi / 2 + 0.35
        M = Matrix.Translation(hub) @ Matrix.Rotation(a, 4, "Y") @ Matrix.Translation((0.17, 0, 0)) @ Matrix.Diagonal((0.34, 0.012, 0.075, 1))
        mbox(K, "fabric", M, hx("#f3efe2"))
        M2 = Matrix.Translation(hub) @ Matrix.Rotation(a, 4, "Y") @ Matrix.Translation((0.17, -0.008, 0)) @ Matrix.Diagonal((0.36, 0.01, 0.012, 1))
        mbox(K, "wood", M2, WOOD_D)
    cube(K, "lamp", -0.2, 0.1 - 0.12, Z0, 0.05, 0.01, 0.07, hx("#ffcf70"))

def eco_market(K, rng):
    """A market: three big striped awning stalls (red/yellow), crates of goods and barrels, a gold coin sign."""
    stalls = [(-0.24, 0.12, 0.1), (0.18, 0.16, -0.15), (-0.02, -0.18, 0.05)]
    for si, (x, y, rot) in enumerate(stalls):
        for sx in (-1, 1):
            for sy in (-1, 1):
                cyl(K, "wood", x + sx * 0.12, y + sy * 0.08, Z0, 0.008, 0.2, WOOD_D, seg=5)
        cube(K, "wood", x, y, Z0, 0.24, 0.12, 0.08, WOOD, rot=rot)
        # the striped awning: alternating slats on a sloped roof
        for k in range(6):
            M = Matrix.Translation((x - 0.13 + 0.052 * k, y, Z0 + 0.23)) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Rotation(-0.35, 4, "X") @ Matrix.Diagonal((0.053, 0.24, 0.012, 1))
            mbox(K, "fabric", M, AWN_R if (k + si) % 2 == 0 else AWN_Y)
        # goods on the counter
        for k in range(3):
            ball(K, "paint", x - 0.07 + 0.07 * k, y - 0.02, Z0 + 0.1, 0.025, [hx("#e3632c"), hx("#7fb33a"), GOLD][(k + si) % 3], rng, jit=0.1)
    for (x, y) in ((0.34, -0.16), (0.3, -0.26)):
        cyl(K, "wood", x, y, Z0, 0.045, 0.09, WOOD, seg=10)
        cyl(K, "metal", x, y, Z0 + 0.03, 0.047, 0.01, hx("#4a3d30"), seg=10)
    # a gold coin sign on a tall post
    cyl(K, "wood", 0.36, 0.0, Z0, 0.01, 0.42, WOOD_D, seg=6)
    mbox(K, "metal", Matrix.Translation((0.36, -0.02, Z0 + 0.42)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Diagonal((0.1, 0.1, 0.02, 1)), GOLD)
    tufts(K, rng, 3, 0.5)

def eco_mine(K, rng):
    """A mine: a big rock mound with a timber-framed entrance, a cart heaped with glinting gold ore on rails, a lamp."""
    mb = K.mb("grock")
    P.paint(mb, C.blob(mb, 0.0, 0.12, Z0 + 0.05, 0.36, rng, sub=3, sz=0.75, sx=1.25, jit=0.25), hx("#8b7d6a"))
    P.paint(mb, C.blob(mb, -0.28, 0.0, Z0 + 0.02, 0.17, rng, sub=2, sz=0.7, jit=0.3), hx("#9a8b75"))
    # the adit: timber frame, dark hole
    cube(K, "paint", 0.0, -0.17, Z0, 0.18, 0.04, 0.2, hx("#1d1813"))
    for sx in (-1, 1):
        cube(K, "wood", sx * 0.1, -0.2, Z0, 0.035, 0.035, 0.24, WOOD)
    cube(K, "wood", 0, -0.2, Z0 + 0.22, 0.26, 0.045, 0.04, WOOD_D)
    # rails and the ore cart
    for off in (-0.04, 0.04):
        cube(K, "metal", 0.08 + off, -0.38, Z0, 0.012, 0.36, 0.008, hx("#5a5048"), rot=-0.25)
    cube(K, "wood", 0.15, -0.38, Z0 + 0.03, 0.15, 0.1, 0.07, WOOD_D, rot=-0.25)
    for k in range(6):
        ball(K, "metal", 0.12 + 0.025 * (k % 3), -0.38 + 0.03 * (k // 3), Z0 + 0.11, 0.032, GOLD, rng, jit=0.3, sub=1)
    # gold veins on the mound and a lamp
    for k in range(5):
        ball(K, "metal", rng.uniform(-0.25, 0.25), rng.uniform(0.05, 0.3), Z0 + 0.18 + rng.uniform(0, 0.08), 0.03, GOLD, rng, jit=0.3, sub=1)
    cyl(K, "wood", -0.2, -0.22, Z0, 0.008, 0.2, WOOD_D, seg=5)
    ball(K, "lamp", -0.2, -0.22, Z0 + 0.21, 0.025, hx("#ffc04a"), rng, jit=0.0)

def eco_caravanserai(K, rng):
    """A caravanserai: a square walled courtyard of sand-coloured stone, a tall arched gate with a gold dome, tents and
    a pair of laden camels-as-packs inside, orange banners."""
    sand, sandD = hx("#e3c48e"), hx("#b08a52")
    s = 0.36
    for (x, y, sx, sy) in ((0, s, 2 * s, 0.06), (-s, 0, 0.06, 2 * s), (s, 0, 0.06, 2 * s)):
        cube(K, "masonry", x, y, Z0, sx, sy, 0.13, sand)
    for sx in (-1, 1):
        cube(K, "masonry", sx * s * 0.6, -s, Z0, s * 0.8, 0.06, 0.13, sand)
    for (x, y) in ((-s, -s), (s, -s), (-s, s), (s, s)):
        cyl(K, "masonry", x, y, Z0, 0.06, 0.2, sandD, seg=8)
        ball(K, "paint", x, y, Z0 + 0.2, 0.06, GOLD, rng, jit=0.0, sz=0.9)
    # the gate: tall block with a dark arch and a gold dome
    cube(K, "masonry", 0, -s, Z0, 0.22, 0.1, 0.3, sand)
    cube(K, "paint", 0, -s - 0.052, Z0, 0.09, 0.01, 0.17, hx("#2a1d12"))
    ball(K, "paint", 0, -s, Z0 + 0.3, 0.09, GOLD, rng, jit=0.0, sz=1.1)
    # inside: two tents and pack bales
    pyr(K, "fabric", -0.12, 0.1, Z0, 0.1, 0.13, hx("#f19232"))
    pyr(K, "fabric", 0.14, 0.12, Z0, 0.09, 0.12, hx("#e9dcc2"))
    for k in range(4):
        ball(K, "fabric", -0.05 + 0.06 * k, -0.1, Z0 + 0.03, 0.035, C.mul(CANVAS, 0.85 + 0.2 * rng.random()), rng, sz=0.9)
    for sx in (-1, 1):
        flag(K, sx * 0.13, -s - 0.02, 0.4, hx("#f19232"), w=0.1, fh=0.07, side=sx, dark=GOLD_D)

# ------------------------------------------------------------------ exploration
def exp_outpost(K, rng):
    """An explorer's outpost: a sharpened-log palisade round a tall lookout tower with a big teal flag and a fire."""
    for (x, y) in ring_of(16, 0.38):
        cyl(K, "wood", x, y, Z0, 0.028, 0.12 + 0.03 * rng.random(), C.mul(WOOD, 0.85 + 0.25 * rng.random()), seg=5)
        cyl(K, "wood", x, y, Z0 + 0.15, 0.028, 0.035, WOOD_D, seg=5, r2=0.0)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(K, "wood", 0.05 + sx * 0.07, 0.06 + sy * 0.07, Z0, 0.014, 0.46, WOOD_D, seg=5)
    cube(K, "wood", 0.05, 0.06, Z0 + 0.46, 0.2, 0.2, 0.03, WOOD)
    pyr(K, "fabric", 0.05, 0.06, Z0 + 0.49, 0.15, 0.13, TEAL)
    flag(K, 0.05, 0.06, 0.32, TEAL, w=0.17, fh=0.1, z=Z0 + 0.6, dark=TEAL_D)
    pyr(K, "fabric", -0.18, -0.14, Z0, 0.09, 0.12, hx("#c8b48a"))
    cyl(K, "wood", 0.2, -0.18, Z0, 0.04, 0.015, WOOD_D, seg=6)
    ball(K, "lamp", 0.2, -0.18, Z0 + 0.03, 0.025, hx("#ff9a3a"), rng, sz=1.5)

def exp_ruins(K, rng):
    """Discovered ruins: a huge broken stone arch and toppled columns, overgrown with moss, a teal survey pennant."""
    rs = RUIN
    for sx in (-1, 1):
        cube(K, "masonry", sx * 0.2, 0.05, Z0, 0.14, 0.14, 0.55 if sx < 0 else 0.36, rs)
        ball(K, "foliage", sx * 0.2, -0.0, Z0 + 0.1, 0.06, MOSS, rng, sz=1.4, jit=0.3)
    # the lintel (broken: one half still up, one fallen)
    cube(K, "masonry", -0.08, 0.05, Z0 + 0.55, 0.4, 0.15, 0.1, C.mul(rs, 0.95))
    mbox(K, "masonry", Matrix.Translation((0.27, -0.2, Z0 + 0.06)) @ Matrix.Rotation(0.5, 4, "Z") @ Matrix.Rotation(0.15, 4, "Y") @ Matrix.Diagonal((0.26, 0.1, 0.08, 1)), C.mul(rs, 0.88))
    # toppled columns
    for (x, y, a) in ((-0.3, -0.22, 0.4), (0.05, -0.3, -0.2)):
        mbox(K, "masonry", Matrix.Translation((x, y, Z0 + 0.04)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Diagonal((0.08, 0.08, 0.28, 1)), C.mul(rs, 0.9))
    cyl(K, "masonry", 0.32, 0.2, Z0, 0.05, 0.2, rs, seg=8)
    for k in range(10):
        a, d = rng.random() * math.tau, 0.2 + 0.25 * rng.random()
        ball(K, "foliage", d * math.cos(a), d * math.sin(a), Z0 + 0.01, 0.035 + 0.02 * rng.random(), C.mul(MOSS, 0.8 + 0.4 * rng.random()), rng, sz=0.7)
    flag(K, -0.36, 0.22, 0.3, TEAL, w=0.1, fh=0.06, dark=TEAL_D)

def exp_lighthouse(K, rng):
    """A lighthouse on a rock: tall red-and-white striped tower with a blazing lamp room."""
    mb = K.mb("grock")
    P.paint(mb, C.blob(mb, 0, 0.02, Z0 + 0.03, 0.3, rng, sub=2, sz=0.45, jit=0.3), hx("#7f7a70"))
    z = Z0 + 0.1
    bands = 5
    for k in range(bands):
        r1 = 0.12 - 0.012 * k
        cyl(K, "paint", 0, 0.02, z + 0.11 * k, r1, 0.11, LH_RED if k % 2 == 0 else WHITE, seg=14, r2=r1 - 0.012)
    zt = z + 0.11 * bands
    cyl(K, "masonry", 0, 0.02, zt, 0.1, 0.02, hx("#2f2f2f"), seg=14)
    cyl(K, "lamp", 0, 0.02, zt + 0.02, 0.065, 0.08, hx("#fff1a0"), seg=12)
    pyr(K, "paint", 0, 0.02, zt + 0.1, 0.085, 0.09, LH_RED, seg=12, rot=0.0)
    ball(K, "metal", 0, 0.02, zt + 0.19, 0.015, BRASS, rng, jit=0.0)
    # keeper's hut
    cube(K, "masonry", 0.2, -0.12, Z0 + 0.03, 0.14, 0.12, 0.09, WHITE, rot=0.2)
    pyr(K, "paint", 0.2, -0.12, Z0 + 0.12, 0.11, 0.07, TEAL, rot=math.pi / 4 + 0.2)
    flag(K, -0.22, -0.12, 0.26, TEAL, w=0.1, fh=0.06, z=Z0 + 0.03, dark=TEAL_D)

def exp_landmark(K, rng):
    """A discovered landmark: a giant weathered stone head, half sunk, mossy, with a teal explorer's pennant on top."""
    head = hx("#9c9584")
    mb = K.mb("masonry")
    P.paint(mb, C.blob(mb, 0, 0.05, Z0 + 0.2, 0.26, rng, sub=3, sx=0.85, sy=0.8, sz=1.25, jit=0.08), head)
    # brow, nose, mouth: blocks toward the camera
    cube(K, "masonry", 0, -0.14, Z0 + 0.3, 0.3, 0.08, 0.06, C.mul(head, 0.92))
    cube(K, "masonry", 0, -0.2, Z0 + 0.17, 0.08, 0.08, 0.13, C.mul(head, 0.95))
    cube(K, "masonry", 0, -0.17, Z0 + 0.07, 0.18, 0.05, 0.03, C.mul(head, 0.7))
    for sx in (-1, 1):
        cube(K, "lamp", sx * 0.08, -0.175, Z0 + 0.24, 0.07, 0.01, 0.04, hx("#5ff0c8"))
    for k in range(8):
        ball(K, "foliage", rng.uniform(-0.2, 0.2), rng.uniform(-0.05, 0.2), Z0 + 0.32 + rng.uniform(0, 0.12), 0.04, C.mul(MOSS, 0.8 + 0.4 * rng.random()), rng, sz=0.6)
    for k in range(9):
        a, d = rng.random() * math.tau, 0.3 + 0.12 * rng.random()
        ball(K, "foliage", d * math.cos(a), d * math.sin(a), Z0 + 0.01, 0.04, MOSS, rng, sz=0.7)
    flag(K, 0.04, 0.08, 0.22, TEAL, w=0.12, fh=0.07, z=Z0 + 0.48, dark=TEAL_D)

# ------------------------------------------------------------------ diplomacy
def dip_embassy(K, rng):
    """An embassy: white pediment hall on steps, six columns, violet doors, a gold dome and two violet banners."""
    z = Z0
    for k, (w, d) in enumerate(((0.66, 0.5), (0.6, 0.44), (0.54, 0.38))):
        cube(K, "masonry", 0, 0.04, z, w, d, 0.025, WHITE if k % 2 else hx("#e3dfd2"))
        z += 0.025
    cube(K, "masonry", 0, 0.1, z, 0.46, 0.24, 0.22, WHITE)
    for k in range(6):
        cyl(K, "masonry", -0.21 + 0.084 * k, -0.08, z, 0.022, 0.22, WHITE, seg=8)
    cube(K, "masonry", 0, 0.03, z + 0.22, 0.52, 0.34, 0.03, hx("#e3dfd2"))
    pyr(K, "masonry", 0, 0.03, z + 0.25, 0.3, 0.1, hx("#ebe6d8"), seg=4, rot=math.pi / 4)
    cube(K, "paint", 0, -0.025, z, 0.09, 0.01, 0.14, VIOLET)
    ball(K, "metal", 0, 0.12, z + 0.3, 0.1, GOLD, rng, jit=0.0, sz=1.0)
    for sx in (-1, 1):
        flag(K, sx * 0.33, -0.2, 0.42, VIOLET, w=0.12, fh=0.09, side=sx, dark=GOLD)
    tufts(K, rng, 4, 0.5, col=LAUREL)

def dip_council(K, rng):
    """Council grounds: a white amphitheatre of three curved tiers round a violet speaking floor with a gold brazier."""
    cyl(K, "masonry", 0, 0, Z0, 0.5, 0.02, hx("#d9d3c2"), seg=24)
    cyl(K, "paint", 0, -0.06, Z0 + 0.02, 0.16, 0.012, VIOLET, seg=20)
    for t in range(3):
        rad = 0.24 + 0.08 * t
        for k in range(9):
            a = math.radians(20 + 140 * k / 8)
            x, y = rad * math.cos(a), -0.06 + rad * math.sin(a)
            cube(K, "masonry", x, y, Z0 + 0.02, 0.09, 0.07, 0.04 + 0.05 * t, WHITE if (k + t) % 2 else hx("#e8e2d2"), rot=a + math.pi / 2)
    cyl(K, "metal", 0, -0.06, Z0 + 0.03, 0.04, 0.08, GOLD, seg=8, r2=0.06)
    ball(K, "lamp", 0, -0.06, Z0 + 0.12, 0.04, hx("#ffcf70"), rng, sz=1.3)
    for a in (25, 90, 155):
        r = math.radians(a)
        flag(K, 0.48 * math.cos(r), -0.06 + 0.48 * math.sin(r), 0.36, VIOLET, w=0.1, fh=0.07, dark=GOLD)

def dip_monument(K, rng):
    """A peace monument: a tall white obelisk on a stepped base, a gold laurel wreath and a gold dove-like crest."""
    z = Z0
    for k, s in enumerate((0.36, 0.28, 0.2)):
        cube(K, "masonry", 0, 0, z, s, s, 0.04, WHITE if k % 2 == 0 else hx("#e3dfd2"))
        z += 0.04
    cyl(K, "masonry", 0, 0, z, 0.075, 0.62, WHITE, seg=4, r2=0.045, )
    pyr(K, "metal", 0, 0, z + 0.62, 0.05, 0.08, GOLD, seg=4, rot=0.0)
    # laurel wreath on the front
    mb = K.mb("foliage")
    for i in range(18):
        a = i * math.tau / 18
        P.paint(mb, C.blob(mb, 0.07 * math.cos(a), -0.075, z + 0.3 + 0.07 * math.sin(a), 0.018, rng, sub=1, jit=0.2), LAUREL if i % 3 else GOLD)
    # violet ribbons and flower beds
    for sx in (-1, 1):
        cube(K, "fabric", sx * 0.05, -0.08, z + 0.15, 0.02, 0.01, 0.14, VIOLET)
    for (x, y) in ring_of(8, 0.36, math.pi / 8):
        ball(K, "foliage", x, y, Z0 + 0.02, 0.04, LAUREL, rng, sz=0.7)
        ball(K, "paint", x, y, Z0 + 0.06, 0.018, hx("#f0e4ff"), rng, jit=0.0)

def dip_gate(K, rng):
    """A friendship gate on a shared road: a white triumphal arch over paving, violet hangings, gold top, two lamps."""
    for off in (-0.12, 0.12):
        cube(K, "masonry", -0.0, off, Z0, 0.9, 0.1, 0.012, hx("#cfc6b0"), rot=0.0)
    cube(K, "masonry", 0, 0, Z0, 0.9, 0.16, 0.008, hx("#bdb39b"))
    for sx in (-1, 1):
        cube(K, "masonry", sx * 0.17, 0, Z0, 0.12, 0.14, 0.38, WHITE)
        cube(K, "fabric", sx * 0.17, -0.072, Z0 + 0.12, 0.08, 0.008, 0.2, VIOLET)
    cube(K, "masonry", 0, 0, Z0 + 0.38, 0.5, 0.16, 0.1, hx("#ebe6d8"))
    cube(K, "metal", 0, -0.082, Z0 + 0.4, 0.2, 0.008, 0.05, GOLD)
    ball(K, "metal", 0, 0, Z0 + 0.5, 0.05, GOLD, rng, jit=0.0)
    for sx in (-1, 1):
        cyl(K, "metal", sx * 0.36, -0.14, Z0, 0.01, 0.22, hx("#3b3329"), seg=6)
        ball(K, "lamp", sx * 0.36, -0.14, Z0 + 0.23, 0.03, hx("#ffd27a"), rng, jit=0.0)

# ------------------------------------------------------------------ conquest
def war_tower(K, rng):
    """A watchtower: a tall timber tower on a stone footing, a crimson banner and a burning brazier on top."""
    cyl(K, "masonry", 0, 0.04, Z0, 0.2, 0.08, WSTONE, seg=8)
    for sx in (-1, 1):
        for sy in (-1, 1):
            mbox(K, "wood", Matrix.Translation((sx * 0.1, 0.04 + sy * 0.1, Z0 + 0.36)) @ Matrix.Rotation(-sy * 0.06, 4, "X") @ Matrix.Rotation(sx * 0.06, 4, "Y") @ Matrix.Diagonal((0.035, 0.035, 0.6, 1)), WOOD_D)
    for zz in (0.25, 0.45):
        for (x, y, sx, sy) in ((0, -0.06, 0.22, 0.02), (0, 0.14, 0.22, 0.02), (-0.1, 0.04, 0.02, 0.22), (0.1, 0.04, 0.02, 0.22)):
            cube(K, "wood", x, y, Z0 + zz, sx, sy, 0.02, WOOD)
    cube(K, "wood", 0, 0.04, Z0 + 0.64, 0.3, 0.3, 0.04, WOOD)
    for (x, y) in ring_of(8, 0.14, math.pi / 8):
        cube(K, "wood", x, 0.04 + y, Z0 + 0.68, 0.035, 0.035, 0.06, WOOD_D)
    cyl(K, "metal", 0.06, 0.08, Z0 + 0.68, 0.04, 0.05, hx("#2a2522"), seg=8, r2=0.05)
    ball(K, "lamp", 0.06, 0.08, Z0 + 0.75, 0.04, EMBER, rng, sz=1.4, jit=0.25)
    flag(K, -0.1, 0.0, 0.3, CRIMSON, w=0.16, fh=0.1, z=Z0 + 0.68, dark=CHAR)
    for k in range(4):
        cube(K, "wood", 0.28, -0.2 + 0.03 * k, Z0, 0.07, 0.02, 0.02, WOOD, rot=0.4)

def war_siege(K, rng):
    """A siege camp: crimson war tents in a ring of stakes, a big catapult with its arm up, banners."""
    for (x, y, r) in ((-0.24, 0.16, 0.15), (0.06, 0.26, 0.13), (-0.3, -0.12, 0.12)):
        pyr(K, "fabric", x, y, Z0, r, r * 1.5, CRIMSON)
        cube(K, "fabric", x, y - r * 0.6, Z0, r * 0.4, 0.01, r * 0.6, CHAR)
    # the catapult
    cx, cy = 0.18, -0.08
    for sy in (-1, 1):
        cube(K, "wood", cx, cy + sy * 0.07, Z0 + 0.03, 0.3, 0.03, 0.04, WOOD_D)
        mbox(K, "wood", Matrix.Translation((cx, cy + sy * 0.07, Z0 + 0.12)) @ Matrix.Diagonal((0.03, 0.03, 0.2, 1)), WOOD)
    cube(K, "wood", cx, cy, Z0 + 0.2, 0.03, 0.16, 0.03, WOOD_D)
    mbox(K, "wood", Matrix.Translation((cx - 0.04, cy, Z0 + 0.32)) @ Matrix.Rotation(-0.55, 4, "Y") @ Matrix.Diagonal((0.025, 0.025, 0.36, 1)), WOOD)
    ball(K, "masonry", cx - 0.14, cy, Z0 + 0.47, 0.05, WSTONE, rng, jit=0.2)
    for sy in (-1, 1):
        cyl(K, "wood", cx + 0.12, cy + sy * 0.09, Z0 + 0.04, 0.04, 0.012, WOOD_D, seg=10)
    # stakes and stones
    for (x, y) in ring_of(12, 0.46, 0.2):
        mbox(K, "wood", Matrix.Translation((x, y, Z0 + 0.05)) @ Matrix.Rotation(0.4, 4, "X" if abs(y) > abs(x) else "Y") @ Matrix.Diagonal((0.018, 0.018, 0.12, 1)), WOOD_D)
    for k in range(4):
        ball(K, "masonry", 0.32 + 0.04 * (k % 2), -0.28 + 0.04 * (k // 2), Z0 + 0.03, 0.035, WSTONE, rng, jit=0.2)
    flag(K, -0.05, -0.2, 0.42, CRIMSON, w=0.15, fh=0.1, dark=CHAR)
    cyl(K, "wood", -0.08, 0.02, Z0, 0.04, 0.015, WOOD_D, seg=6)
    ball(K, "lamp", -0.08, 0.02, Z0 + 0.03, 0.03, EMBER, rng, sz=1.5)

def war_fort(K, rng):
    """A stone fort: a hexagonal curtain wall with crenellations, corner towers with crimson roofs, a keep and banners."""
    z = Z0
    pts = ring_of(6, 0.38, math.pi / 6)
    for i in range(6):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % 6]
        mx, my, L = (x0 + x1) / 2, (y0 + y1) / 2, math.hypot(x1 - x0, y1 - y0)
        a = math.atan2(y1 - y0, x1 - x0)
        cube(K, "masonry", mx, my, z, L, 0.07, 0.16, WSTONE, rot=a)
        for k in range(4):
            t = (k + 0.5) / 4
            cube(K, "masonry", x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z + 0.16, 0.05, 0.075, 0.04, WSTONE_D, rot=a)
    for (x, y) in pts:
        cyl(K, "masonry", x, y, z, 0.075, 0.26, C.mul(WSTONE, 1.05), seg=10)
        pyr(K, "paint", x, y, z + 0.26, 0.09, 0.12, CRIMSON, seg=10, rot=0.0)
    cube(K, "masonry", 0, 0.04, z, 0.24, 0.22, 0.34, C.mul(WSTONE, 1.1))
    for (x, y) in ring_of(8, 0.13, math.pi / 8):
        cube(K, "masonry", x, 0.04 + y, z + 0.34, 0.05, 0.05, 0.05, WSTONE_D)
    cube(K, "paint", 0, -0.38 * math.cos(math.pi / 6) - 0.04, z, 0.1, 0.01, 0.12, CHAR)
    flag(K, 0, 0.04, 0.3, CRIMSON, w=0.17, fh=0.1, z=z + 0.34, dark=CHAR)

def war_scorch(K, rng):
    """A battle-scarred tile: scorched black earth, charred stumps, broken spears and a toppled crimson banner, embers."""
    mb = K.mb("ground")
    P.paint(mb, C.cone(mb, 0, 0, Z0, 0.55, 0.55, 0.006, seg=12), CHAR)
    for k in range(5):
        a, d = rng.random() * math.tau, 0.2 + 0.25 * rng.random()
        P.paint(mb, C.cone(mb, d * math.cos(a), d * math.sin(a), Z0 + 0.004, 0.12, 0.12, 0.004, seg=9), hx("#3c332d"))
    for (x, y, h) in ((-0.22, 0.14, 0.26), (0.18, 0.22, 0.2), (0.3, -0.05, 0.14)):
        cyl(K, "wood", x, y, Z0, 0.035, h, hx("#1b1715"), seg=6, r2=0.012)
        mbox(K, "wood", Matrix.Translation((x + 0.04, y, Z0 + h * 0.75)) @ Matrix.Rotation(0.9, 4, "Y") @ Matrix.Diagonal((0.015, 0.015, 0.1, 1)), hx("#1b1715"))
    for k in range(6):
        x, y = rng.uniform(-0.35, 0.35), rng.uniform(-0.3, 0.2)
        mbox(K, "wood", Matrix.Translation((x, y, Z0 + 0.1)) @ Matrix.Rotation(rng.uniform(-0.7, 0.7), 4, "Y") @ Matrix.Rotation(rng.uniform(-0.6, 0.6), 4, "X") @ Matrix.Diagonal((0.012, 0.012, 0.22, 1)), WOOD_D)
    # toppled banner
    mbox(K, "wood", Matrix.Translation((-0.08, -0.18, Z0 + 0.05)) @ Matrix.Rotation(0.3, 4, "Z") @ Matrix.Rotation(1.25, 4, "Y") @ Matrix.Diagonal((0.012, 0.012, 0.42, 1)), WOOD_D)
    mbox(K, "fabric", Matrix.Translation((0.1, -0.14, Z0 + 0.02)) @ Matrix.Rotation(0.3, 4, "Z") @ Matrix.Diagonal((0.16, 0.1, 0.008, 1)), CRIMSON)
    for k in range(7):
        a, d = rng.random() * math.tau, 0.1 + 0.32 * rng.random()
        ball(K, "lamp", d * math.cos(a), d * math.sin(a), Z0 + 0.01, 0.018 + 0.012 * rng.random(), EMBER, rng, sz=0.5, jit=0.3)
    for k in range(5):
        ball(K, "masonry", rng.uniform(-0.4, 0.4), rng.uniform(-0.35, 0.35), Z0 + 0.02, 0.04, WSTONE_D, rng, jit=0.3)

# ------------------------------------------------------------------ expansion 2026-12-08 20:15 (r0ze 19:59 「増やしていこう」):
# three or more looks more per path (≥ 6 kinds each), same pipeline, same colour families
NATION_FILL = [hx(c) for c in P.FILL]
NATION_DARK = [hx(c) for c in P.DARK]

def sci_academy(K, rng):
    """An academy: a long white hall with a blue roof and a bell-cupola, a lecture yard with a blackboard and benches."""
    cube(K, "masonry", 0, 0.12, Z0, 0.62, 0.26, 0.2, MARBLE)
    mb = K.mb("paint")
    # pitched roof: two sloped slabs
    for sy in (-1, 1):
        mbox(K, "paint", Matrix.Translation((0, 0.12 + sy * 0.07, Z0 + 0.25)) @ Matrix.Rotation(sy * 0.6, 4, "X") @ Matrix.Diagonal((0.66, 0.18, 0.025, 1)), SCI_BLUE)
    cyl(K, "masonry", 0, 0.12, Z0 + 0.3, 0.05, 0.12, MARBLE, seg=8)
    pyr(K, "paint", 0, 0.12, Z0 + 0.42, 0.07, 0.1, SCI_BLUE_D, seg=8, rot=math.pi / 8)
    ball(K, "metal", 0, 0.12, Z0 + 0.36, 0.025, BRASS, rng, jit=0.0)
    for k in range(5):
        cube(K, "lamp", -0.24 + 0.12 * k, -0.012, Z0 + 0.08, 0.05, 0.01, 0.07, hx("#9ff6ff"))
    # yard: blackboard, benches, a globe on a stand
    cube(K, "wood", -0.2, -0.25, Z0, 0.2, 0.03, 0.16, WOOD_D)
    cube(K, "paint", -0.2, -0.267, Z0 + 0.04, 0.17, 0.005, 0.1, hx("#203a2c"))
    for k in range(3):
        cube(K, "wood", 0.05 + 0.1 * k, -0.28, Z0, 0.08, 0.03, 0.03, WOOD)
    cyl(K, "metal", 0.3, -0.12, Z0, 0.01, 0.12, BRASS, seg=6)
    ball(K, "paint", 0.3, -0.12, Z0 + 0.16, 0.05, SCI_BLUE, rng, jit=0.0, sub=3)
    tufts(K, rng, 4, 0.5)

def sci_telescope(K, rng):
    """The great telescope: a huge brass tube on a tall stone mount, pointed at the sky, with a spiral stair."""
    z = plinth(K, 0.4, 0.04, MARBLE, MARBLE_D, seg=8, rot=math.pi / 8)
    cube(K, "masonry", 0, 0.05, z, 0.22, 0.22, 0.26, MARBLE)
    cyl(K, "metal", 0, 0.05, z + 0.26, 0.09, 0.05, BRASS, seg=12)
    tube = Matrix.Translation((0.14, 0.0, z + 0.44)) @ Matrix.Rotation(0.95, 4, "Y")
    mb = K.mb("metal"); before = set(mb.bm.faces)
    bmesh.ops.create_cone(mb.bm, cap_ends=True, segments=14, radius1=0.075, radius2=0.055, depth=0.7, matrix=tube)
    P.paint(mb, mb.new_faces_since(before), BRASS)
    for d in (-0.25, 0.0, 0.25):
        mb = K.mb("paint"); before = set(mb.bm.faces)
        bmesh.ops.create_cone(mb.bm, cap_ends=True, segments=14, radius1=0.082, radius2=0.082, depth=0.03, matrix=tube @ Matrix.Translation((0, 0, d)))
        P.paint(mb, mb.new_faces_since(before), SCI_BLUE)
    ball(K, "lamp", 0.42, 0.0, z + 0.63, 0.045, SCI_CYAN, rng, jit=0.0)
    for k in range(8):
        a = k * math.tau / 8
        cube(K, "masonry", 0.2 * math.cos(a), 0.05 + 0.2 * math.sin(a), z + 0.03 * k, 0.07, 0.05, 0.02, MARBLE_D, rot=a)
    tufts(K, rng, 4, 0.5)

def sci_orrery(K, rng):
    """A giant armillary sphere: brass rings round a glowing core on a blue-and-white pedestal."""
    z = plinth(K, 0.36, 0.04, MARBLE, MARBLE_D, seg=6)
    cyl(K, "masonry", 0, 0, z, 0.08, 0.2, MARBLE, seg=10, r2=0.05)
    c = Vector((0, 0, z + 0.45))
    ball(K, "lamp", c.x, c.y, c.z, 0.08, SCI_CYAN, rng, jit=0.0, sub=3)
    for (rx, ry, col) in ((0, 0, BRASS), (math.pi / 2, 0, BRASS), (math.pi / 2, math.pi / 3, SCI_BLUE), (0.5, 1.2, BRASS)):
        mb = K.mb("metal"); before = set(mb.bm.faces)
        bmesh.ops.create_cone(mb.bm, cap_ends=False, segments=28, radius1=0.26, radius2=0.26, depth=0.025,
                              matrix=Matrix.Translation(c) @ Matrix.Rotation(ry, 4, "Z") @ Matrix.Rotation(rx, 4, "X"))
        P.paint(mb, mb.new_faces_since(before), col)
    for (x, y) in ring_of(4, 0.3, math.pi / 4):
        ball(K, "paint", x, y, Z0 + 0.06, 0.035, SCI_BLUE, rng, jit=0.0)
    tufts(K, rng, 4, 0.5)

def eco_harbour(K, rng):
    """A harbour: a timber pier over a patch of blue water, a moored boat with a red sail, a crane and cargo crates."""
    cyl(K, "paint", 0.05, -0.12, Z0, 0.42, 0.006, hx("#3f86b8"), seg=18)
    for k in range(6):
        cube(K, "wood", -0.25 + 0.1 * k, -0.02, Z0 + 0.02, 0.09, 0.5, 0.02, C.mul(WOOD, 0.9 + 0.2 * rng.random()))
    for (x, y) in ((-0.28, -0.25), (0.28, -0.25), (-0.28, 0.2), (0.28, 0.2)):
        cyl(K, "wood", x, y, Z0, 0.02, 0.06, WOOD_D, seg=6)
    # the boat
    cube(K, "wood", 0.18, -0.36, Z0 + 0.01, 0.34, 0.12, 0.06, WOOD_D, rot=0.15)
    cyl(K, "wood", 0.18, -0.36, Z0 + 0.07, 0.008, 0.36, WOOD_D, seg=6)
    mbox(K, "fabric", Matrix.Translation((0.2, -0.36, Z0 + 0.28)) @ Matrix.Rotation(0.15, 4, "Z") @ Matrix.Diagonal((0.2, 0.01, 0.26, 1)), AWN_R)
    # crane and crates on the pier
    cyl(K, "wood", -0.2, 0.14, Z0 + 0.04, 0.015, 0.42, WOOD_D, seg=6)
    cube(K, "wood", -0.08, 0.14, Z0 + 0.44, 0.28, 0.02, 0.02, WOOD)
    cyl(K, "metal", 0.04, 0.14, Z0 + 0.26, 0.003, 0.18, hx("#3b3329"), seg=4)
    cube(K, "wood", 0.04, 0.14, Z0 + 0.2, 0.06, 0.06, 0.06, WOOD)
    for k in range(4):
        cube(K, "wood", -0.05 + 0.08 * (k % 2), 0.0 + 0.08 * (k // 2), Z0 + 0.04, 0.07, 0.07, 0.07, [WOOD, GOLD_D][k % 2])
    flag(K, 0.3, 0.2, 0.3, GOLD, w=0.1, fh=0.06, z=Z0 + 0.04, dark=AWN_R)

def eco_bank(K, rng):
    """A bank: a heavy gold-domed treasury on steps, columns, gold coin stacks out front, strong-box carts."""
    z = Z0
    for k, w in enumerate((0.62, 0.56, 0.5)):
        cube(K, "masonry", 0, 0.05, z, w, w * 0.8, 0.03, hx("#e8dcc0") if k % 2 else hx("#d6c7a4"))
        z += 0.03
    cube(K, "masonry", 0, 0.08, z, 0.42, 0.3, 0.22, hx("#efe5cc"))
    for k in range(5):
        cyl(K, "masonry", -0.18 + 0.09 * k, -0.1, z, 0.022, 0.22, hx("#f5efe0"), seg=8)
    cube(K, "masonry", 0, 0.04, z + 0.22, 0.48, 0.36, 0.035, hx("#d6c7a4"))
    ball(K, "metal", 0, 0.08, z + 0.255, 0.17, GOLD, rng, jit=0.0, sz=0.9, sub=3)
    cyl(K, "metal", 0, 0.08, z + 0.4, 0.015, 0.06, GOLD, seg=6)
    cube(K, "paint", 0, -0.12, z, 0.08, 0.01, 0.13, hx("#5a3b14"))
    for (x, y, n) in ((-0.3, -0.28, 4), (-0.22, -0.32, 3), (0.28, -0.3, 5)):
        for k in range(n):
            cyl(K, "metal", x, y, Z0 + 0.015 * k, 0.035, 0.014, GOLD, seg=12)
    tufts(K, rng, 3, 0.52)

def eco_guild(K, rng):
    """A guild hall: a tall half-timbered hall with a red tiled roof, a gold guild sign, hanging banners, barrels."""
    cube(K, "masonry", 0, 0.08, Z0, 0.4, 0.3, 0.12, hx("#cbb894"))
    cube(K, "paint", 0, 0.08, Z0 + 0.12, 0.42, 0.32, 0.16, hx("#f3e8cf"))
    for k in range(5):
        cube(K, "wood", -0.18 + 0.09 * k, -0.075, Z0 + 0.12, 0.018, 0.01, 0.16, WOOD_D)
    cube(K, "wood", 0, -0.075, Z0 + 0.2, 0.42, 0.01, 0.018, WOOD_D)
    for sy in (-1, 1):
        mbox(K, "paint", Matrix.Translation((0, 0.08 + sy * 0.09, Z0 + 0.36)) @ Matrix.Rotation(sy * 0.75, 4, "X") @ Matrix.Diagonal((0.46, 0.26, 0.025, 1)), AWN_R)
    cube(K, "masonry", 0.14, 0.14, Z0 + 0.3, 0.06, 0.06, 0.22, hx("#9a8c74"))
    cyl(K, "wood", -0.28, -0.12, Z0, 0.01, 0.32, WOOD_D, seg=6)
    cube(K, "wood", -0.22, -0.12, Z0 + 0.3, 0.14, 0.012, 0.012, WOOD_D)
    mbox(K, "metal", Matrix.Translation((-0.17, -0.13, Z0 + 0.24)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Diagonal((0.09, 0.09, 0.02, 1)), GOLD)
    for sx in (-1, 1):
        cube(K, "fabric", sx * 0.12, -0.085, Z0 + 0.04, 0.06, 0.008, 0.16, GOLD if sx < 0 else AWN_R)
    for (x, y) in ((0.3, -0.18), (0.3, -0.28), (0.22, -0.26)):
        cyl(K, "wood", x, y, Z0, 0.04, 0.08, WOOD, seg=10)
    tufts(K, rng, 3, 0.5)

def exp_camp(K, rng):
    """An explorer camp: big teal tents, a map table with an unrolled map, crates, a fire and a tall pennant."""
    for (x, y, r, col) in ((-0.22, 0.12, 0.15, TEAL), (0.12, 0.2, 0.13, hx("#d8c49a")), (-0.3, -0.15, 0.11, TEAL_D)):
        pyr(K, "fabric", x, y, Z0, r, r * 1.3, col)
        cube(K, "fabric", x, y - r * 0.7, Z0, r * 0.35, 0.01, r * 0.6, hx("#2a2a24"))
    cube(K, "wood", 0.15, -0.12, Z0, 0.22, 0.14, 0.08, WOOD)
    cube(K, "fabric", 0.15, -0.12, Z0 + 0.08, 0.2, 0.12, 0.006, hx("#efe2bc"))
    cube(K, "paint", 0.12, -0.13, Z0 + 0.086, 0.06, 0.05, 0.003, hx("#3f86b8"))
    cube(K, "paint", 0.19, -0.1, Z0 + 0.086, 0.05, 0.04, 0.003, MOSS)
    for k in range(3):
        cube(K, "wood", 0.34, 0.02 + 0.08 * k, Z0, 0.07, 0.07, 0.07, C.mul(WOOD, 0.9 + 0.2 * rng.random()))
    cyl(K, "wood", -0.05, -0.3, Z0, 0.04, 0.015, WOOD_D, seg=6)
    ball(K, "lamp", -0.05, -0.3, Z0 + 0.03, 0.03, hx("#ff9a3a"), rng, sz=1.5)
    flag(K, 0.0, 0.02, 0.48, TEAL, w=0.16, fh=0.1, dark=TEAL_D)

def exp_mapstone(K, rng):
    """A map stone: a huge standing slab carved with a glowing teal map, ringed by smaller stones and moss."""
    mbox(K, "masonry", Matrix.Translation((0, 0.05, Z0 + 0.28)) @ Matrix.Rotation(0.06, 4, "Y") @ Matrix.Diagonal((0.34, 0.1, 0.56, 1)), hx("#8f8a7a"))
    for (x, z, w, h) in ((-0.07, 0.38, 0.12, 0.012), (0.03, 0.3, 0.012, 0.18), (0.06, 0.2, 0.1, 0.012), (-0.08, 0.18, 0.012, 0.14), (0.0, 0.45, 0.08, 0.012)):
        cube(K, "lamp", x, -0.004, Z0 + z, w, 0.01, h, hx("#5ff0c8"))
    ball(K, "lamp", 0.03, -0.005, Z0 + 0.3, 0.02, hx("#b6fff0"), rng, jit=0.0)
    for (x, y) in ring_of(7, 0.36, 0.3):
        mbox(K, "masonry", Matrix.Translation((x, y, Z0 + 0.06)) @ Matrix.Rotation(rng.uniform(-0.2, 0.2), 4, "Y") @ Matrix.Diagonal((0.07, 0.05, 0.12, 1)), C.mul(RUIN, 0.85 + 0.2 * rng.random()))
    for k in range(10):
        a, d = rng.random() * math.tau, 0.15 + 0.3 * rng.random()
        ball(K, "foliage", d * math.cos(a), d * math.sin(a), Z0 + 0.01, 0.035, C.mul(MOSS, 0.8 + 0.4 * rng.random()), rng, sz=0.7)

def exp_beacon(K, rng):
    """A beacon tower: a tall round stone tower on a crag with a big green signal fire in an iron basket, a teal flag."""
    mb = K.mb("grock")
    P.paint(mb, C.blob(mb, 0, 0.04, Z0 + 0.03, 0.3, rng, sub=2, sz=0.5, jit=0.3), hx("#7a7468"))
    cyl(K, "masonry", 0, 0.04, Z0 + 0.08, 0.13, 0.5, hx("#a9a08c"), seg=12, r2=0.1)
    for k in range(3):
        cyl(K, "masonry", 0, 0.04, Z0 + 0.2 + 0.14 * k, 0.135 - 0.01 * k, 0.015, hx("#7d7464"), seg=12)
    cyl(K, "masonry", 0, 0.04, Z0 + 0.58, 0.13, 0.04, hx("#8f8674"), seg=12)
    for (x, y) in ring_of(8, 0.12, math.pi / 8):
        cube(K, "masonry", x, 0.04 + y, Z0 + 0.62, 0.04, 0.04, 0.04, hx("#7d7464"))
    cyl(K, "metal", 0, 0.04, Z0 + 0.62, 0.06, 0.06, hx("#2f2f2f"), seg=10, r2=0.08)
    ball(K, "paint", 0, 0.04, Z0 + 0.72, 0.08, hx("#2fd47a"), rng, sz=1.5, jit=0.3)
    ball(K, "lamp", 0, 0.0, Z0 + 0.7, 0.035, hx("#9dffc4"), rng, jit=0.0)
    cube(K, "lamp", 0, 0.04 - 0.13, Z0 + 0.3, 0.04, 0.01, 0.06, hx("#ffd27a"))
    flag(K, 0.22, -0.1, 0.3, TEAL, w=0.12, fh=0.07, z=Z0 + 0.03, dark=TEAL_D)

def dip_treaty(K, rng):
    """A treaty stone: a tall white stele with a gold seal and violet ribbons, on a round dais with laurel."""
    cyl(K, "masonry", 0, 0, Z0, 0.34, 0.04, hx("#e3dfd2"), seg=20)
    cyl(K, "masonry", 0, 0, Z0 + 0.04, 0.28, 0.03, WHITE, seg=20)
    cube(K, "masonry", 0, 0.03, Z0 + 0.07, 0.26, 0.1, 0.46, WHITE)
    pyr(K, "masonry", 0, 0.03, Z0 + 0.53, 0.17, 0.08, hx("#ebe6d8"), seg=4, rot=math.pi / 4)
    mbox(K, "metal", Matrix.Translation((0, -0.025, Z0 + 0.36)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Diagonal((0.12, 0.12, 0.02, 1)), GOLD)
    for k in range(4):
        cube(K, "paint", 0, -0.022, Z0 + 0.14 + 0.04 * k, 0.18, 0.004, 0.012, hx("#8a8270"))
    for sx in (-1, 1):
        cube(K, "fabric", sx * 0.06, -0.03, Z0 + 0.22, 0.03, 0.008, 0.16, VIOLET)
    mb = K.mb("foliage")
    for i in range(22):
        a = i * math.tau / 22
        P.paint(mb, C.blob(mb, 0.3 * math.cos(a), 0.3 * math.sin(a), Z0 + 0.06, 0.03, rng, sub=1, jit=0.2), LAUREL)

def dip_festival(K, rng):
    """Festival grounds: a tall maypole with violet/gold/white streamers, bunting, two striped pavilions, lanterns."""
    cyl(K, "wood", 0, 0.02, Z0, 0.018, 0.62, WOOD, seg=8)
    ball(K, "metal", 0, 0.02, Z0 + 0.63, 0.03, GOLD, rng, jit=0.0)
    cols = [VIOLET, GOLD, WHITE, VIOLET_D, GOLD, WHITE]
    for k in range(6):
        a = k * math.tau / 6
        x, y = 0.32 * math.cos(a), 0.02 + 0.28 * math.sin(a)
        L = math.sqrt(x * x + (y - 0.02) ** 2 + 0.55 ** 2)
        M = Matrix.Translation(((x) / 2, (y + 0.02) / 2, Z0 + 0.6 - 0.27)) @ Matrix.Rotation(-math.atan2(y - 0.02, x) + math.pi / 2, 4, "Z") @ Matrix.Rotation(math.atan2(math.hypot(x, y - 0.02), 0.55), 4, "X")
        mbox(K, "fabric", M @ Matrix.Diagonal((0.06, 0.008, L, 1)), cols[k])
        cyl(K, "wood", x, y, Z0, 0.008, 0.05, WOOD_D, seg=5)
    for (x, y, c1, c2) in ((-0.3, -0.2, VIOLET, WHITE), (0.3, -0.18, GOLD, WHITE)):
        cyl(K, "fabric", x, y, Z0, 0.1, 0.1, c1, seg=8)
        pyr(K, "fabric", x, y, Z0 + 0.1, 0.12, 0.1, c2, seg=8, rot=0.0)
        ball(K, "lamp", x, y - 0.1, Z0 + 0.12, 0.02, hx("#ffd27a"), rng, jit=0.0)
    tufts(K, rng, 5, 0.5, col=LAUREL)

def dip_flags(K, f, rng):
    """Partner embassy flags: an avenue of six tall banners in the partner nation's colours, a white plinth with gold."""
    cube(K, "masonry", 0, 0, Z0, 0.5, 0.14, 0.02, hx("#d9d3c2"))
    for k in range(3):
        for sx in (-1, 1):
            x, y = sx * 0.2, -0.24 + 0.24 * k
            cube(K, "masonry", x, y, Z0, 0.06, 0.06, 0.04, WHITE)
            flag(K, x, y, 0.42, NATION_FILL[f], w=0.13, fh=0.11, side=sx, z=Z0 + 0.04, dark=NATION_DARK[f])
    cube(K, "masonry", 0, 0.05, Z0, 0.12, 0.12, 0.1, WHITE)
    ball(K, "metal", 0, 0.05, Z0 + 0.14, 0.045, GOLD, rng, jit=0.0)

def war_banners(K, rng):
    """A war-banner field: a forest of tall crimson-and-black battle standards planted in the ground, spears, a drum."""
    for k in range(9):
        x, y = -0.32 + 0.16 * (k % 5) + (0.08 if k >= 5 else 0), (-0.18 if k < 5 else 0.12) + rng.uniform(-0.03, 0.03)
        h = 0.36 + 0.12 * rng.random()
        flag(K, x, y, h, CRIMSON if k % 3 else CHAR, w=0.12, fh=0.12, side=1 if k % 2 else -1, dark=CHAR if k % 3 else CRIMSON)
    for k in range(6):
        x, y = rng.uniform(-0.35, 0.35), rng.uniform(0.18, 0.3)
        mbox(K, "wood", Matrix.Translation((x, y, Z0 + 0.15)) @ Matrix.Rotation(rng.uniform(-0.2, 0.2), 4, "Y") @ Matrix.Diagonal((0.01, 0.01, 0.3, 1)), WOOD_D)
    cyl(K, "wood", 0.3, -0.3, Z0, 0.06, 0.08, CRIMSON_D, seg=12)
    cyl(K, "fabric", 0.3, -0.3, Z0 + 0.08, 0.062, 0.006, CANVAS, seg=12)

def war_ruined(K, rng):
    """Ruined walls: a broken curtain wall and a shattered tower, blackened stones and rubble, a torn banner."""
    for (x, y, L, h, a) in ((-0.2, 0.1, 0.3, 0.26, 0.2), (0.12, 0.18, 0.2, 0.14, -0.3), (0.22, -0.12, 0.18, 0.2, 1.3)):
        cube(K, "masonry", x, y, Z0, L, 0.08, h, WSTONE, rot=a)
        for k in range(3):
            cube(K, "masonry", x + (k - 1) * L * 0.3 * math.cos(a), y + (k - 1) * L * 0.3 * math.sin(a), Z0 + h, 0.05, 0.085, 0.03 + 0.04 * rng.random(), WSTONE_D, rot=a)
    cyl(K, "masonry", -0.3, -0.15, Z0, 0.1, 0.34, C.mul(WSTONE, 0.95), seg=10)
    mbox(K, "masonry", Matrix.Translation((-0.3, -0.15, Z0 + 0.36)) @ Matrix.Rotation(0.5, 4, "Y") @ Matrix.Diagonal((0.18, 0.18, 0.06, 1)), CHAR)
    for k in range(14):
        a, d = rng.random() * math.tau, 0.1 + 0.32 * rng.random()
        ball(K, "masonry", d * math.cos(a), d * math.sin(a), Z0 + 0.02, 0.03 + 0.02 * rng.random(), C.mul(WSTONE_D if k % 3 else CHAR, 0.9 + 0.2 * rng.random()), rng, jit=0.3)
    cyl(K, "wood", 0.0, -0.05, Z0, 0.008, 0.3, WOOD_D, seg=6)
    mbox(K, "fabric", Matrix.Translation((0.06, -0.06, Z0 + 0.24)) @ Matrix.Rotation(0.3, 4, "Y") @ Matrix.Diagonal((0.11, 0.008, 0.08, 1)), CRIMSON)

def war_victory(K, rng):
    """A victory monument: a tall dark column on a stepped base topped by a gold winged crown, crimson banners round it."""
    z = Z0
    for k, s in enumerate((0.4, 0.32, 0.24)):
        cube(K, "masonry", 0, 0, z, s, s, 0.045, WSTONE if k % 2 == 0 else WSTONE_D)
        z += 0.045
    cyl(K, "masonry", 0, 0, z, 0.07, 0.48, hx("#5a524c"), seg=12, r2=0.06)
    for k in range(4):
        cyl(K, "metal", 0, 0, z + 0.1 + 0.11 * k, 0.074 - 0.003 * k, 0.012, GOLD, seg=12)
    ball(K, "metal", 0, 0, z + 0.53, 0.06, GOLD, rng, jit=0.0)
    for sx in (-1, 1):
        mbox(K, "metal", Matrix.Translation((sx * 0.08, 0, z + 0.56)) @ Matrix.Rotation(sx * 0.6, 4, "Y") @ Matrix.Diagonal((0.12, 0.02, 0.05, 1)), GOLD)
    for (x, y) in ring_of(4, 0.3, math.pi / 4):
        flag(K, x, y, 0.34, CRIMSON, w=0.1, fh=0.08, side=1 if x > 0 else -1, dark=GOLD)

JOBS = [
    ("v_sci_observatory", sci_observatory), ("v_sci_lab", sci_lab), ("v_sci_crystal", sci_crystal),
    ("v_eco_farm", eco_farm), ("v_eco_market", eco_market), ("v_eco_mine", eco_mine), ("v_eco_caravanserai", eco_caravanserai),
    ("v_exp_outpost", exp_outpost), ("v_exp_ruins", exp_ruins), ("v_exp_lighthouse", exp_lighthouse), ("v_exp_landmark", exp_landmark),
    ("v_dip_embassy", dip_embassy), ("v_dip_council", dip_council), ("v_dip_monument", dip_monument), ("v_dip_gate", dip_gate),
    ("v_war_tower", war_tower), ("v_war_siege", war_siege), ("v_war_fort", war_fort), ("v_war_scorch", war_scorch),
    # (expansion 20:15)
    ("v_sci_academy", sci_academy), ("v_sci_telescope", sci_telescope), ("v_sci_orrery", sci_orrery),
    ("v_eco_harbour", eco_harbour), ("v_eco_bank", eco_bank), ("v_eco_guild", eco_guild),
    ("v_exp_camp", exp_camp), ("v_exp_mapstone", exp_mapstone), ("v_exp_beacon", exp_beacon),
    ("v_dip_treaty", dip_treaty), ("v_dip_festival", dip_festival),
    *[(f"v_dip_flags_{f}", lambda K, r, f=f: dip_flags(K, f, r)) for f in range(6)],
    ("v_war_banners", war_banners), ("v_war_ruined", war_ruined), ("v_war_victory", war_victory),
]
# each sprite drawn at this scale about the hex's centre: big enough to fill ~1/2–2/3 of the hex at the map's normal zoom
# (r0ze 18:30); VARIETY_SCALE multiplies them all (a quick try at another size)
SCALES = {"v_dip_council": 1.25, "v_dip_embassy": 1.45, "v_dip_gate": 1.45, "v_dip_monument": 1.6, "v_eco_caravanserai": 1.35,
          "v_eco_farm": 1.4, "v_eco_market": 1.55, "v_eco_mine": 1.45, "v_exp_landmark": 1.75, "v_exp_lighthouse": 1.55,
          "v_exp_outpost": 1.35, "v_exp_ruins": 1.5, "v_sci_crystal": 1.4, "v_sci_lab": 1.45, "v_sci_observatory": 1.35,
          "v_war_fort": 1.4, "v_war_scorch": 1.3, "v_war_siege": 1.5, "v_war_tower": 1.5,
          "v_sci_academy": 1.4, "v_sci_telescope": 1.4, "v_sci_orrery": 1.45, "v_eco_harbour": 1.35, "v_eco_bank": 1.45,
          "v_eco_guild": 1.5, "v_exp_camp": 1.4, "v_exp_mapstone": 1.5, "v_exp_beacon": 1.45, "v_dip_treaty": 1.5,
          "v_dip_festival": 1.4, "v_war_banners": 1.4, "v_war_ruined": 1.4, "v_war_victory": 1.5,
          **{f"v_dip_flags_{f}": 1.4 for f in range(6)}}
SCALE = float(os.environ.get("VARIETY_SCALE", "1.0"))

def main():
    RA.setup()
    if os.environ.get("PATHS_CPU"):
        bpy.context.scene.cycles.device = "CPU"
    bpy.context.scene.cycles.transparent_max_bounces = 16
    P.materials()
    raw = os.path.join(P.OUT, "_raw")
    os.makedirs(raw, exist_ok=True)
    for sub in ("@2x", "@1x", "@0.5x"):
        os.makedirs(os.path.join(P.OUT, sub), exist_ok=True)
    for name, fn in JOBS:
        if P.ONLY and name not in P.ONLY:
            continue
        P.fresh()
        C.camera(C.PPU1 * P.MASTER)
        C.sun(2.7, 2.5, color=(1.0, 0.94, 0.84), direction=(0.55, 0.5, -1.0))
        P.catcher()
        K = P.Kit()
        fn(K, random.Random(name))
        K.link(SCALES.get(name, 1.35) * SCALE)
        path = os.path.join(raw, name + ".png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        px = RA.grade(C.load_px(path))
        for sub, k in (("@2x", P.MASTER // 2), ("@1x", P.MASTER), ("@0.5x", P.MASTER * 2)):
            C.save_px(px if k == 1 else C.downsample(px, k), os.path.join(P.OUT, sub, name + ".png"))
        print("RENDERED variety", name, flush=True)

if __name__ == "__main__":
    main()
