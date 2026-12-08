# Wylls on-tile props and field overlays, pack 3 (tile-art-3, 2026-12-08): ART ONLY — no page code reads these yet.
# Built on the props' own generator (../../tileprops/_src/tileprops3d.py of PR #609, which reuses ../../paths/_src/
# paths3d.py: same camera, sun, world light, materials, grade, shadow catcher and cell — 88 x 104 px at @1x, anchor
# (44, 62)); this file only adds builders.
#   props   17 large pieces (half to two thirds of a hex) for the coast, snow, ash, swamp, temperate, sand and mist
#   fields  field_<temperate|ash|sand|snow|swamp|mist>_<1..2>: a village's worked land in each biome's own colours
#           (verify-pr608 Q-VPR608-3: map/landuse.mjs paints temperate green fields on black ash). Flat (under 0.1 hex
#           high), transparent, to lie on the tile's ground as the code-drawn field does.
#   blender -b --factory-startup --python props3.py -- [samples] [only,names or first words: field, lighthouse, …]
#   TILEPROPS_CPU=1 TILEPROPS_MASTER=2 …  (as tileprops3d.py)   TILEPROPS_SRC=<dir of tileprops3d.py> when not at ../../tileprops/_src
#   ./export.sh
import sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
sys.path.insert(0, os.path.join(HERE, "..", "..", "paths", "_src"))
sys.path.insert(0, os.environ.get("TILEPROPS_SRC") or os.path.join(HERE, "..", "..", "tileprops", "_src"))
os.environ.setdefault("TILEPROPS_OUT", os.path.join(HERE, "..", "_out_props"))
import bmesh
from mathutils import Vector, Matrix
import common as C
import tileprops3d as TP
hx, mul, mix = C.hx, C.mul, C.mix
cyl, cube, ball, paint = TP.cyl, TP.cube, TP.ball, TP.paint
limb, lump, spire, rot_cube, grass, rubble, ivy = TP.limb, TP.lump, TP.spire, TP.rot_cube, TP.grass, TP.rubble, TP.ivy
Z0, ZW = TP.Z0, TP.ZW
STONE, STONE_D, STONE_L, WOOD, WOOD_D, BONE = TP.STONE, TP.STONE_D, TP.STONE_L, TP.WOOD, TP.WOOD_D, TP.BONE

def curve(K, role, pts, r0, r1, col, seg=6):
    """A bent limb through pts, tapering r0 → r1."""
    n = len(pts) - 1
    for i in range(n):
        limb(K, role, pts[i], pts[i + 1], r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n, col, seg=seg)

def prism(K, role, x, y, z, r, r2, h, col, seg=6, rot=0.0, jit=0.0, rng=None):
    mb = K.mb(role)
    paint(mb, C.cone(mb, x, y, z, r, r2, h, seg=seg, rot=rot, jit=jit, rng=rng), col)

def ring(rng, n, r0, r1, sq=0.85):
    for _ in range(n):
        a, d = rng.random() * math.tau, rng.uniform(r0, r1)
        yield d * math.cos(a), d * math.sin(a) * sq

# ------------------------------------------------------------------ the coast
def lighthouse_ruin(K, rng):
    """A lighthouse the sea has beaten: a white tower with a red band, its top broken off, the lantern lying at its foot."""
    for (x, y) in ring(rng, 7, 0.34, 0.56):
        C.rock(K.mb("mrock"), x, y, Z0 + 0.03, rng.uniform(0.09, 0.15), rng, [hx("#5a6068"), hx("#6e747c")], flat=0.6)
    cyl(K, "masonry", 0, 0.04, Z0, 0.29, 0.36, hx("#f1ead8"), seg=12, r2=0.23)
    cyl(K, "paint", 0, 0.04, Z0 + 0.36, 0.23, 0.24, hx("#c7402e"), seg=12, r2=0.19)
    cyl(K, "masonry", 0, 0.04, Z0 + 0.6, 0.19, 0.2, hx("#f1ead8"), seg=12, r2=0.165)
    for k, h in enumerate((0.3, 0.22, 0.14, 0.2, 0.08)):       # what is left of the upper wall: a jagged half ring at the back
        a = 0.5 + k * 0.55
        cube(K, "masonry", 0.15 * math.cos(a), 0.04 + 0.15 * math.sin(a), Z0 + 0.8, 0.1, 0.05, h, hx("#e6dec8") if k % 2 else hx("#c7402e"), rot=a + math.pi / 2)
    cube(K, "paint", 0, -0.245, Z0, 0.1, 0.03, 0.18, hx("#3a2a1e")); cube(K, "paint", 0.02, -0.19, Z0 + 0.44, 0.06, 0.03, 0.08, hx("#1f2a36"))
    # the lantern room, fallen: a dark cage on its side, a green copper cap, glass that still catches the light
    limb(K, "metal", (0.4, -0.34, Z0 + 0.09), (0.62, -0.26, Z0 + 0.12), 0.1, 0.1, hx("#3b3329"), seg=8)
    limb(K, "metal", (0.62, -0.26, Z0 + 0.12), (0.74, -0.22, Z0 + 0.13), 0.12, 0.01, hx("#5f9c86"), seg=8)
    ball(K, "paint", 0.46, -0.36, Z0 + 0.12, 0.07, hx("#ffe9a0"), rng, jit=0.0)
    ivy(K, rng, [(-0.24, -0.08, Z0 + 0.1 + 0.1 * i, 0.08) for i in range(3)])
    rubble(K, rng, 7, 0.36, 0.66, col=hx("#e6dec8")); grass(K, rng, 6, 0.66)

def tidepools(K, rng):
    """Pools the tide left in dark rock: bright water, orange starfish, shells, weed."""
    pools = ((-0.22, 0.12, 0.25), (0.26, -0.04, 0.21), (-0.04, -0.34, 0.16))
    for (px, py, pr) in pools:
        cyl(K, "paint", px, py, Z0 + 0.004, pr, 0.01, hx("#1f9fb8"), seg=14); cyl(K, "paint", px + 0.02, py - 0.01, Z0 + 0.012, pr * 0.62, 0.006, hx("#7fe0dc"), seg=12)
        for k in range(9):
            a = k * math.tau / 9 + rng.uniform(-0.2, 0.2)
            C.rock(K.mb("mrock"), px + pr * 1.05 * math.cos(a), py + pr * 1.05 * math.sin(a), Z0 + 0.03, rng.uniform(0.06, 0.11), rng, [hx("#4a4650"), hx("#5e5a66"), hx("#3c3a44")], flat=0.6)
    for (sx, sy, col) in ((-0.2, 0.1, "#f0703a"), (0.3, -0.06, "#e8456a"), (-0.02, -0.32, "#f0a03a")):
        for k in range(5):
            a = k * math.tau / 5 + 0.3
            limb(K, "paint", (sx, sy, Z0 + 0.028), (sx + 0.075 * math.cos(a), sy + 0.075 * math.sin(a), Z0 + 0.022), 0.022, 0.006, hx(col), seg=5)
    for (x, y) in ring(rng, 6, 0.1, 0.6):
        lump(K, "foliage", x, y, Z0 + 0.03, 0.05, hx("#2f7a3a"), hx("#7fc04a"), rng, sz=0.5, sub=1)
    for i, (x, y) in enumerate(ring(rng, 7, 0.45, 0.68)):
        ball(K, "flower", x, y, Z0 + 0.015, 0.035, hx(("#f4e6d8", "#f08a6a", "#ffffff")[i % 3]), rng, sz=0.5, jit=0.1, sub=1)

def seaarch(K, rng):
    """A rock arch standing in the sea, green on its back, foam at its feet (on the water plane)."""
    pal = [hx("#8a7f72"), hx("#a0947f"), hx("#b8aa90")]
    for i in range(13):
        a = math.pi * i / 12
        x, zz = 0.44 * math.cos(a), 0.74 * math.sin(a)
        C.rock(K.mb("mrock"), x, 0.04, ZW + 0.08 + zz, 0.2 - 0.05 * math.sin(a), rng, pal, flat=0.95)
        if 3 <= i <= 9:
            lump(K, "foliage", x, 0.06, ZW + 0.24 + zz, 0.1, hx("#3f8a34"), hx("#9ad04a"), rng, sz=0.5, sub=1)
    for (x, y, r, h) in ((0.66, -0.22, 0.13, 0.4), (-0.7, 0.14, 0.1, 0.24)):
        prism(K, "mrock", x, y, ZW, r, r * 0.6, h, pal[1], seg=6, jit=0.2, rng=rng)
        lump(K, "foliage", x, y, ZW + h, r * 0.7, hx("#3f8a34"), hx("#9ad04a"), rng, sz=0.4, sub=1)
    for sx in (-1, 1):
        for k in range(7):
            a = k * math.tau / 7
            ball(K, "flower", sx * 0.44 + 0.2 * math.cos(a), 0.04 + 0.15 * math.sin(a), ZW + 0.008, 0.05, hx("#f2fbf8"), rng, sz=0.3, jit=0.3, sub=1)

# ------------------------------------------------------------------ snow
def mammoth(K, rng):
    """What the ice kept: a mammoth's skull with its two great curved tusks, the ribs standing out of a drift behind."""
    for (x, y) in ring(rng, 8, 0.0, 0.52):
        ball(K, "snow", x, y, Z0 + 0.01, rng.uniform(0.14, 0.22), hx("#f4f8fb"), rng, sz=0.3, jit=0.2, sub=2)
    mb = K.mb("paint")
    paint(mb, C.blob(mb, 0.1, -0.2, Z0 + 0.26, 0.2, rng, sub=2, sx=1.0, sy=1.1, sz=1.0, jit=0.08), BONE)
    paint(mb, C.blob(mb, 0.1, -0.34, Z0 + 0.15, 0.11, rng, sub=2, sz=1.2, jit=0.05), mul(BONE, 0.95))
    ivory = hx("#f6efd8")
    for s in (-1, 1):
        ball(K, "paint", 0.1 + s * 0.1, -0.36, Z0 + 0.3, 0.045, hx("#1f1a18"), rng, jit=0.0, sub=1)
        curve(K, "paint", [(0.1 + s * 0.08, -0.38, Z0 + 0.14), (0.1 + s * 0.2, -0.52, Z0 + 0.05), (0.1 + s * 0.4, -0.56, Z0 + 0.08), (0.1 + s * 0.52, -0.5, Z0 + 0.24), (0.1 + s * 0.5, -0.42, Z0 + 0.46), (0.1 + s * 0.36, -0.38, Z0 + 0.6)], 0.07, 0.016, ivory, seg=7)
    prev = None
    for k in range(5):
        cx, cy, R = -0.1 - 0.11 * k, 0.02 + 0.08 * k, 0.21 - 0.02 * k
        top = (cx, cy, Z0 + R * 1.5)
        for s in (-1, 1):
            curve(K, "paint", [top, (cx + s * R * 0.6, cy + s * R * 0.45, Z0 + R * 1.25), (cx + s * R * 0.85, cy + s * R * 0.64, Z0 + R * 0.6), (cx + s * R * 0.7, cy + s * R * 0.52, Z0)], 0.028, 0.012, mul(BONE, 0.96), seg=5)
        if prev:
            limb(K, "paint", prev, top, 0.035, 0.03, BONE)
        prev = top
    limb(K, "paint", (0.06, -0.1, Z0 + 0.38), (-0.1, 0.02, Z0 + 0.315), 0.04, 0.035, BONE)

def icecave(K, rng):
    """A blue ice dome with a dark mouth, icicles over it and a cold light inside."""
    ice = [hx("#a8dcf2"), hx("#c8ecf8"), hx("#8fcaea")]
    for (x, y, z, r) in ((-0.3, 0.1, 0.16, 0.3), (0.3, 0.1, 0.16, 0.3), (0.0, 0.2, 0.34, 0.36), (-0.2, 0.0, 0.42, 0.24), (0.2, 0.0, 0.42, 0.24), (0.0, 0.02, 0.56, 0.22), (-0.42, -0.1, 0.08, 0.18), (0.42, -0.1, 0.08, 0.18)):
        mb = K.mb("paint")
        paint(mb, C.blob(mb, x, y, Z0 + z, r, rng, sub=2, jit=0.22, freq=2.4), ice[rng.randrange(3)])
    ball(K, "paint", 0.0, -0.2, Z0 + 0.14, 0.2, hx("#12324e"), rng, sz=1.0, jit=0.05)
    ball(K, "glow", 0.0, -0.3, Z0 + 0.08, 0.07, hx("#7fe0ff"), rng, sz=0.6, jit=0.0, sub=1)
    for k in range(6):
        x = -0.2 + 0.08 * k
        zt = Z0 + 0.4 - 0.05 * abs(k - 2.5)
        spire(K, (x, -0.3, zt), (x, -0.31, zt - rng.uniform(0.1, 0.2)), 0.025, hx("#e8f8ff"), hx("#8fd8f8"))
    for (x, y, z, r) in ((0.0, 0.1, 0.74, 0.2), (-0.3, 0.14, 0.44, 0.16), (0.32, 0.14, 0.44, 0.16)):
        ball(K, "snow", x, y, Z0 + z, r, hx("#f6fafc"), rng, sz=0.4, jit=0.2)
    for (x, y) in ring(rng, 7, 0.45, 0.66):
        ball(K, "snow", x, y, Z0 + 0.01, rng.uniform(0.1, 0.16), hx("#f4f8fb"), rng, sz=0.3, jit=0.2)

# ------------------------------------------------------------------ ash
def basalt(K, rng):
    """Six-sided columns of black stone in steps, like a giant's stair; fire in the gaps at its foot."""
    cols = []
    for i in range(34):
        a, d = rng.random() * math.tau, 0.5 * math.sqrt(rng.random())
        x, y = d * math.cos(a), d * math.sin(a) * 0.85 + 0.04
        if any((x - cx) ** 2 + (y - cy) ** 2 < 0.012 for cx, cy in cols):
            continue
        cols.append((x, y))
        h = 0.12 + 0.95 * math.exp(-((x + 0.08) ** 2 + (y - 0.1) ** 2) / 0.07) + rng.uniform(0, 0.1)
        c = mul(hx("#454248"), rng.uniform(0.8, 1.15))
        prism(K, "mrock", x, y, Z0 - 0.01, 0.085, 0.082, h, c, seg=6, rot=0.52)
        prism(K, "masonry", x, y, Z0 - 0.01 + h, 0.082, 0.07, 0.012, mul(hx("#77747c"), rng.uniform(0.9, 1.1)), seg=6, rot=0.52)
    for (x, y) in ring(rng, 9, 0.3, 0.62):
        ball(K, "lamp", x, y, Z0 + 0.012, 0.04, hx("#ff7a1c") if rng.random() < 0.6 else hx("#ffb02a"), rng, sz=0.4, jit=0.2, sub=1)

def embertree(K, rng):
    """A burnt tree that never went out: black limbs, a crown of live embers."""
    for (x, y) in ring(rng, 7, 0.1, 0.5):
        C.rock(K.mb("mrock"), x, y, Z0 + 0.02, rng.uniform(0.08, 0.14), rng, [hx("#2a2626"), hx("#3a3432")], flat=0.5)
    blk = hx("#1c1818")
    TP.trunk(K, 0.56, 0.075, blk)
    ends = []
    for k in range(6):
        a = k * math.tau / 6 + 0.3
        mid = (0.16 * math.cos(a), 0.14 * math.sin(a), Z0 + 0.7 + 0.04 * (k % 2))
        end = (0.4 * math.cos(a), 0.34 * math.sin(a), Z0 + 0.9 + 0.12 * (k % 3))
        curve(K, "bark", [(0, 0, Z0 + 0.48), mid, end], 0.04, 0.014, blk)
        ends.append(end)
    ends.append((0.0, 0.0, Z0 + 1.2)); limb(K, "bark", (0, 0, Z0 + 0.5), ends[-1], 0.04, 0.012, blk)
    for (ex, ey, ez) in ends:
        lump(K, "paint", ex, ey, ez, 0.13, hx("#5a1410"), hx("#b8321c"), rng, sz=0.8, sub=1)
        for _ in range(6):
            ball(K, "lamp", ex + rng.uniform(-0.13, 0.13), ey + rng.uniform(-0.12, 0.12), ez + rng.uniform(-0.1, 0.13), rng.uniform(0.028, 0.05), hx(("#ff7a1c", "#ffb02a", "#ff4a14")[rng.randrange(3)]), rng, jit=0.2, sub=1)
    for z in (0.14, 0.26, 0.4):
        ball(K, "lamp", rng.uniform(-0.03, 0.03), -0.07, Z0 + z, 0.022, hx("#ff7a1c"), rng, sz=1.6, jit=0.1, sub=1)

# ------------------------------------------------------------------ swamp
def pad(K, x, y, z, r, rng):
    cyl(K, "foliage", x, y, z, r, 0.012, hx("#3f8a44"), seg=14); cyl(K, "foliage", x, y, z + 0.012, r * 0.78, 0.006, hx("#6fb85a"), seg=12)
    a = rng.random() * math.tau       # the pad's notch
    limb(K, "paint", (x, y, z + 0.016), (x + r * math.cos(a), y + r * math.sin(a), z + 0.016), 0.006, r * 0.2, hx("#24483a"), seg=3)

def giantlily(K, rng):
    """Lily pads wide enough to stand on and one great rose lotus open among them (on the water plane)."""
    for (x, y, r) in ((-0.34, 0.16, 0.3), (0.38, 0.1, 0.26), (0.02, -0.42, 0.22), (-0.44, -0.3, 0.15), (0.46, -0.32, 0.13)):
        pad(K, x, y, ZW + 0.004, r, rng)
    cx, cy, z = 0.04, -0.02, ZW + 0.03
    for (n, R, up, r1, col) in ((9, 0.34, 0.2, 0.085, "#e8508f"), (7, 0.22, 0.36, 0.075, "#f884b4"), (5, 0.1, 0.46, 0.06, "#ffc0d8")):
        for k in range(n):
            a = k * math.tau / n + R * 7
            limb(K, "paint", (cx + 0.03 * math.cos(a), cy + 0.03 * math.sin(a), z), (cx + R * math.cos(a), cy + R * math.sin(a) * 0.9, z + up), r1, 0.008, hx(col), seg=5)
    ball(K, "paint", cx, cy, z + 0.14, 0.075, hx("#ffd84a"), rng, sz=0.7, jit=0.0)
    limb(K, "paint", (-0.34, 0.16, ZW + 0.02), (-0.34, 0.16, ZW + 0.24), 0.06, 0.012, hx("#f884b4"), seg=6)       # a bud on the big pad

def sunkenshrine(K, rng):
    """A small stone shrine going down into the bog, tilted, mossed over; a green light still burns in it."""
    cyl(K, "paint", 0, -0.02, Z0 + 0.002, 0.66, 0.008, hx("#26412f"), seg=16); cyl(K, "paint", 0.04, -0.06, Z0 + 0.01, 0.44, 0.006, hx("#3c6a50"), seg=14)
    ry, rx = -0.16, 0.1
    rot_cube(K, "masonry", (0.0, 0.06, Z0 + 0.04), (0.74, 0.54, 0.14), hx("#8a8f7c"), rx=rx, ry=ry)
    rot_cube(K, "masonry", (0.01, 0.06, Z0 + 0.16), (0.6, 0.42, 0.1), hx("#a0a48e"), rx=rx, ry=ry)
    lean = Vector((-0.07, -0.04, 0.44))
    for (sx, sy, k) in ((-1, -1, 1.0), (1, -1, 1.0), (-1, 1, 1.0), (1, 1, 0.45)):
        a = Vector((sx * 0.21 + 0.02, 0.06 + sy * 0.13, Z0 + 0.2 - sx * 0.035))
        limb(K, "masonry", a, a + lean * k, 0.05, 0.044, hx("#c2c4ac"), seg=8)
    rot_cube(K, "masonry", (-0.05, 0.03, Z0 + 0.68), (0.68, 0.5, 0.07), hx("#7c8474"), rx=rx, ry=ry)
    rot_cube(K, "metal", (-0.06, 0.03, Z0 + 0.76), (0.46, 0.32, 0.09), hx("#4fa890"), rx=rx, ry=ry)
    rot_cube(K, "metal", (-0.07, 0.03, Z0 + 0.84), (0.22, 0.16, 0.07), hx("#6fc8ac"), rx=rx, ry=ry)
    ball(K, "glow", -0.02, -0.06, Z0 + 0.36, 0.07, hx("#bfff8a"), rng, jit=0.0, sub=2)
    for (x, y, zz, r) in ((-0.3, -0.1, 0.2, 0.1), (0.26, 0.2, 0.26, 0.09), (-0.2, 0.1, 0.74, 0.1), (0.2, -0.04, 0.72, 0.08), (0.34, -0.14, 0.1, 0.09)):
        lump(K, "foliage", x, y, Z0 + zz, r, hx("#2f6a2e"), hx("#8ac04a"), rng, sz=0.6, sub=1)
    for (x, y, r) in ((-0.5, -0.3, 0.1), (0.5, -0.34, 0.09), (0.1, -0.5, 0.08), (-0.56, 0.1, 0.07)):
        pad(K, x, y, Z0 + 0.012, r, rng)
    for (x, y) in ring(rng, 10, 0.5, 0.66):
        limb(K, "foliage", (x, y, Z0), (x + rng.uniform(-0.03, 0.03), y, Z0 + rng.uniform(0.16, 0.3)), 0.012, 0.004, hx("#9ab04a"), seg=4)

def mangrove(K, rng):
    """A tree standing on its own arched roots over dark water, its crown wide and low."""
    cyl(K, "paint", 0, -0.02, Z0 + 0.002, 0.56, 0.008, hx("#26412f"), seg=16); cyl(K, "paint", 0.04, -0.06, Z0 + 0.01, 0.36, 0.006, hx("#3c6a50"), seg=14)
    bark = hx("#6a5438")
    for k in range(10):
        a = k * math.tau / 10 + rng.uniform(-0.15, 0.15)
        R = rng.uniform(0.3, 0.46)
        curve(K, "bark", [(0, 0, Z0 + 0.4), (0.5 * R * math.cos(a), 0.5 * R * math.sin(a) * 0.85, Z0 + 0.4), (0.9 * R * math.cos(a), 0.9 * R * math.sin(a) * 0.85, Z0 + 0.2), (R * math.cos(a), R * math.sin(a) * 0.85, Z0 - 0.01)], 0.04, 0.018, mul(bark, rng.uniform(0.9, 1.1)), seg=5)
    limb(K, "bark", (0, 0, Z0 + 0.36), (0.03, 0, Z0 + 0.72), 0.075, 0.05, bark, seg=8)
    TP.crown(K, rng, 0.02, Z0 + 0.92, 0.56, hx("#1f5a3a"), hx("#6ab84a"), n=13, flat=0.6, spread=0.7)

# ------------------------------------------------------------------ temperate
def millruin(K, rng):
    """A windmill long fallen in: a roofless stone stump under ivy, its sail frame lying in the grass, a millstone."""
    cyl(K, "masonry", 0, 0.06, Z0, 0.31, 0.46, hx("#cbbd9f"), seg=12, r2=0.26)
    for k, h in enumerate((0.42, 0.34, 0.2, 0.3, 0.12, 0.06)):
        a = 0.3 + k * 0.5
        cube(K, "masonry", 0.22 * math.cos(a), 0.06 + 0.22 * math.sin(a), Z0 + 0.46, 0.13, 0.06, h, hx("#d6c9ac") if k % 2 else hx("#b8aa8c"), rot=a + math.pi / 2)
    cyl(K, "paint", 0, 0.06, Z0 + 0.45, 0.2, 0.012, hx("#2a2622"), seg=10)
    cube(K, "paint", 0, -0.245, Z0, 0.12, 0.03, 0.2, hx("#2a2018"))
    # the sail frame on the ground: two spars crossed, the lattice of one sail, a scrap of cloth
    limb(K, "wood", (-0.7, -0.24, Z0 + 0.03), (0.0, -0.5, Z0 + 0.03), 0.02, 0.018, WOOD_D, seg=5)
    limb(K, "wood", (-0.5, -0.56, Z0 + 0.05), (-0.26, -0.16, Z0 + 0.05), 0.02, 0.018, WOOD_D, seg=5)
    for k in range(5):
        t = 0.12 + 0.13 * k
        ax, ay = -0.7 + 0.7 * t, -0.24 - 0.26 * t
        limb(K, "wood", (ax, ay, Z0 + 0.04), (ax + 0.06, ay + 0.16, Z0 + 0.04), 0.01, 0.01, WOOD, seg=4)
    rot_cube(K, "fabric", (-0.5, -0.24, Z0 + 0.05), (0.2, 0.12, 0.012), hx("#e6dcc0"), rz=-0.36)
    limb(K, "masonry", (0.46, -0.34, Z0 + 0.14), (0.5, -0.27, Z0 + 0.17), 0.15, 0.15, hx("#a8a8a0"), seg=12)      # the millstone, leaning
    ball(K, "paint", 0.45, -0.36, Z0 + 0.135, 0.035, hx("#2a2622"), rng, jit=0.0, sub=1)
    ivy(K, rng, [(-0.26, -0.06, Z0 + 0.08 + 0.1 * i, 0.09) for i in range(4)] + [(0.24, -0.1, Z0 + 0.1 + 0.12 * i, 0.08) for i in range(3)] + [(0.0, 0.1, Z0 + 0.6, 0.12)])
    rubble(K, rng, 8, 0.38, 0.66, col=hx("#cbbd9f")); grass(K, rng, 12, 0.7, col=hx("#b8a84a"))

def greatoak(K, rng):
    """The oldest tree of the country: a trunk as thick as a house, a hollow in it, a crown that shades the whole tile."""
    bark = hx("#4f3a28")
    TP.trunk(K, 0.52, 0.16, bark)
    for k in range(6):
        a = k * math.tau / 6 + 0.2
        curve(K, "bark", [(0.08 * math.cos(a), 0.08 * math.sin(a), Z0 + 0.2), (0.24 * math.cos(a), 0.2 * math.sin(a), Z0 + 0.06), (0.42 * math.cos(a), 0.36 * math.sin(a), Z0 - 0.01)], 0.07, 0.025, mul(bark, 0.92))
    ball(K, "paint", 0.0, -0.14, Z0 + 0.17, 0.075, hx("#120c08"), rng, sz=1.4, jit=0.05, sub=2)
    for a in (0.5, 1.9, 3.3, 4.7, 5.6):
        limb(K, "bark", (0, 0, Z0 + 0.44), (0.4 * math.cos(a), 0.34 * math.sin(a), Z0 + 0.86), 0.07, 0.035, bark)
    TP.crown(K, rng, 0, Z0 + 1.04, 0.78, hx("#285c2a"), hx("#8cbc3a"), n=18, flat=0.66, spread=0.72)
    for (x, y, col) in ((0.3, -0.4, "#e6352b"), (0.4, -0.3, "#e6352b"), (-0.36, -0.36, "#f0b83a")):
        cyl(K, "paint", x, y, Z0, 0.014, 0.06, hx("#f4ecd8"), seg=5); ball(K, "paint", x, y, Z0 + 0.07, 0.045, hx(col), rng, sz=0.6, jit=0.0, sub=1)

def henge(K, rng):
    """Great gates of blue stone in a ring — two uprights and a lintel each, one fallen — round a low altar."""
    st, st_l = hx("#8f98a6"), hx("#aab2be")
    for k in range(5):
        a = math.pi / 2 + k * math.tau / 5
        cx, cy = 0.5 * math.cos(a), 0.44 * math.sin(a)
        tx, ty = -math.sin(a), math.cos(a)
        fallen = k == 3
        for s in (-1, 1):
            cube(K, "masonry", cx + s * 0.12 * tx, cy + s * 0.12 * ty, Z0, 0.1, 0.09, 0.5 if not (fallen and s == 1) else 0.3, st if (k + s) % 2 else st_l, rot=a + math.pi / 2)
        if not fallen:
            cube(K, "masonry", cx, cy, Z0 + 0.5, 0.4, 0.11, 0.09, st_l, rot=a + math.pi / 2)
        else:
            cube(K, "masonry", cx * 0.62, cy * 0.62 - 0.06, Z0, 0.4, 0.11, 0.09, st_l, rot=a + 0.3)
    cube(K, "masonry", 0, 0, Z0, 0.26, 0.16, 0.1, hx("#c6ccd4"), rot=0.3)
    ball(K, "paint", 0.0, 0.0, Z0 + 0.13, 0.05, hx("#f0c84e"), rng, sz=0.6, jit=0.0, sub=1)
    for i, (x, y) in enumerate(ring(rng, 16, 0.14, 0.34)):
        ball(K, "flower", x, y, Z0 + 0.02, 0.028, hx(("#f8cf2e", "#ffffff")[i % 2]), rng, sz=0.6, jit=0.1, sub=1)
    grass(K, rng, 10, 0.7)

def dolmen(K, rng):
    """A table of the old people: one vast capstone on three standing stones, poppies round it."""
    pal = [hx("#8a8f96"), hx("#9ea4aa")]
    for k in range(3):
        a = 0.6 + k * math.tau / 3
        mb = K.mb("mrock")
        paint(mb, C.blob(mb, 0.26 * math.cos(a), 0.22 * math.sin(a), Z0 + 0.2, 0.13, rng, sub=1, sz=1.9, jit=0.25, freq=2.2), pal[k % 2])
    mb = K.mb("mrock")
    paint(mb, C.blob(mb, 0.0, 0.0, Z0 + 0.54, 0.5, rng, sub=2, sy=0.8, sz=0.26, jit=0.18, freq=2.0), hx("#aab0b6"))
    lump(K, "foliage", -0.14, 0.04, Z0 + 0.66, 0.14, hx("#3f7a34"), hx("#8ac04a"), rng, sz=0.3, sub=1)
    for i, (x, y) in enumerate(ring(rng, 22, 0.42, 0.68)):
        ball(K, "flower", x, y, Z0 + 0.03, 0.032, hx(("#e6352b", "#e6352b", "#ffd84a")[i % 3]), rng, sz=0.6, jit=0.1, sub=1)
    grass(K, rng, 10, 0.7)

# ------------------------------------------------------------------ sand
def mesa(K, rng):
    """A table mountain in small: red, orange and cream bands, a flat top, a lesser butte beside it."""
    bands = [hx("#b8523a"), hx("#d8784a"), hx("#ecd0a0"), hx("#c8643e")]
    def butte(x, y, r, n, h):
        for i in range(n):
            k = 1 - 0.36 * (i / n) ** 1.5
            prism(K, "masonry", x, y, Z0 - 0.01 + i * h, r * k * (1.12 if i == 0 else 1.0), r * k * 0.96, h * 1.02, bands[i % 4], seg=8, rot=0.3 * i, jit=0.08, rng=rng)
        return Z0 + n * h
    top = butte(-0.06, 0.08, 0.46, 8, 0.115)
    for (x, y) in ((-0.16, 0.06), (0.04, 0.12)):
        lump(K, "foliage", x, y, top + 0.02, 0.07, hx("#6f7a34"), hx("#a8b04a"), rng, sz=0.5, sub=1)
    butte(0.52, -0.3, 0.2, 5, 0.1)
    rubble(K, rng, 8, 0.5, 0.7, col=hx("#c8643e"), size=0.07)

# ------------------------------------------------------------------ mist (the jade and silver palette of tiles3.py)
# (the crystal material carries its own light: a silver painted near white burns out to a blank shape — the spires
#  run from a deep teal foot to a pale grey-mint tip, and read silver once lit)
SILVER = (hx("#1f5a62"), hx("#a8c8c4"))
def moonpool(K, rng):
    """A still pool that holds a pale light, pale stones round it, three silver spires at its back, white flowers."""
    cyl(K, "paint", 0, -0.06, Z0 + 0.002, 0.42, 0.01, hx("#4fb8a8"), seg=16); cyl(K, "paint", 0, -0.06, Z0 + 0.012, 0.3, 0.006, hx("#a8ecd8"), seg=14); cyl(K, "glow", 0.03, -0.08, Z0 + 0.018, 0.12, 0.004, hx("#c8f4e6"), seg=10)
    for k in range(11):
        a = k * math.tau / 11
        C.rock(K.mb("mrock"), 0.47 * math.cos(a), -0.06 + 0.42 * math.sin(a), Z0 + 0.03, rng.uniform(0.08, 0.12), rng, [hx("#c6d0ce"), hx("#dfe8e4")], flat=0.7)
    lo, hi = SILVER
    for (x, h, r) in ((0.0, 1.0, 0.1), (-0.22, 0.66, 0.08), (0.22, 0.56, 0.075)):
        spire(K, (x, 0.34, Z0), (x * 1.2, 0.36, Z0 + h), r, lo, hi)
    for (x, y) in ring(rng, 14, 0.5, 0.7):
        ball(K, "flower", x, y, Z0 + 0.02, 0.03, hx("#ffffff"), rng, sz=0.6, jit=0.1, sub=1)

# ------------------------------------------------------------------ fields: a village's worked land, per biome
#           soil       furrow     crops (colour, role, size) …                                             bund       wet
FIELDS = dict(
    temperate=("#8a6a42", "#6a4e2e", [("#e3c45e", "fabric", 1.0), ("#7fae4a", "foliage", 1.0), ("#c9ad46", "fabric", 1.0)], "#5a7a34", None),
    ash=("#2e2826", "#1c1818", [("#c8452c", "foliage", 1.0), ("#9a9a6a", "foliage", 0.9), ("#e0842c", "foliage", 0.9)], "#4a4440", None),          # ember-red and grey-green on black soil
    sand=("#c9a468", "#a8844e", [("#5f9a40", "foliage", 1.1), ("#e0b84e", "fabric", 1.0), ("#7fae4a", "foliage", 1.0)], "#e6cf9c", "#3cb8b4"),   # green under irrigation: channels of water
    snow=("#eef3f6", "#9aa2aa", [("#c9b67a", "fabric", 1.0), ("#5f8a6a", "foliage", 0.9), ("#d8c890", "fabric", 1.0)], "#cfd8e0", None),         # stubble and winter greens under snow
    swamp=("#5c5236", "#463e2a", [("#b4d44c", "foliage", 0.9), ("#8cc03c", "foliage", 0.9), ("#d0e05a", "foliage", 0.9)], "#6e6240", "#3f6450"),  # paddies: young rice in standing water
    mist=("#aac6b8", "#7fa696", [("#2f8f80", "foliage", 1.0), ("#f4fffa", "flower", 0.9), ("#48aa96", "foliage", 1.0)], "#c6d0ce", None),        # teal leaf and white bloom on pale soil
)
def field(K, rng, biome, v):
    soil, furrow, crops, bund, wet = FIELDS[biome]
    ang = 0.32 if v == 1 else -0.5
    if v == 1:      # three long strips
        plots = [(0.0, 0.0, 1.16, 0.34, ang), (-0.1, 0.4, 0.86, 0.32, ang), (0.1, -0.4, 0.86, 0.32, ang)]
        plots = [(cx * math.cos(ang) - cy * math.sin(ang), cx * math.sin(ang) + cy * math.cos(ang), w, d, a) for (cx, cy, w, d, a) in plots]
    else:           # a patchwork of four
        plots = []
        for i, (cx, cy) in enumerate(((-0.29, 0.27), (0.29, 0.27), (-0.29, -0.27), (0.29, -0.27))):
            plots.append((cx * math.cos(ang) - cy * math.sin(ang), (cx * math.sin(ang) + cy * math.cos(ang)) * 0.92, 0.52, 0.48, ang + (math.pi / 2 if i in (1, 2) else 0.0)))
    for i, (cx, cy, w, d, a) in enumerate(plots):
        ca, sa = math.cos(a), math.sin(a)
        at = lambda u, t: (cx + u * ca - t * sa, cy + u * sa + t * ca)
        rot_cube(K, "masonry", (cx, cy, Z0 + 0.004), (w + 0.05, d + 0.05, 0.02), hx(bund), rz=a)
        flooded = wet and (biome == "swamp" or i % 2 == 0)
        rot_cube(K, "paint" if flooded else "masonry", (cx, cy, Z0 + 0.012), (w, d, 0.016), hx(wet) if flooded else mul(hx(soil), 0.94 + 0.1 * (i % 3)), rz=a)
        col, role, size = crops[(i + v) % len(crops)]
        rows = 5
        for r in range(rows):
            t = (r + 0.5) / rows * d - d / 2
            if not flooded:
                x, y = at(0, t - d / rows / 2 + 0.006)
                rot_cube(K, "masonry", (x, y, Z0 + 0.022), (w * 0.96, 0.012, 0.006), hx(furrow), rz=a)
            n = int(w / 0.055)
            for k in range(n):
                if rng.random() < 0.08:
                    continue
                x, y = at((k + 0.5) / n * w * 0.94 - w * 0.47 + rng.uniform(-0.008, 0.008), t + rng.uniform(-0.008, 0.008))
                c = mul(hx(col), rng.uniform(0.86, 1.14))
                if role == "fabric":      # grain: a short upright sheaf
                    cyl(K, "fabric", x, y, Z0 + 0.02, 0.016 * size, 0.06 * size, c, seg=5, r2=0.024 * size)
                else:
                    ball(K, role, x, y, Z0 + 0.034, 0.028 * size, c, rng, sz=0.85, jit=0.2, sub=1)
    # what marks the field as worked: stooks on the snow, a scarecrow elsewhere; stones at the corners
    sx, sy = (0.62, 0.3) if v == 1 else (0.0, 0.0)
    if biome == "snow":
        for (dx, dy) in ((0, 0), (0.1, -0.06), (-0.08, -0.08)):
            cyl(K, "fabric", sx + dx, sy + dy, Z0 + 0.02, 0.05, 0.12, hx("#d8c080"), seg=7, r2=0.01); ball(K, "snow", sx + dx, sy + dy, Z0 + 0.14, 0.03, hx("#f6fafc"), rng, sz=0.5, jit=0.1, sub=1)
    else:
        cyl(K, "wood", sx, sy, Z0, 0.012, 0.2, WOOD_D, seg=5); limb(K, "wood", (sx - 0.08, sy, Z0 + 0.15), (sx + 0.08, sy, Z0 + 0.15), 0.01, 0.01, WOOD_D, seg=4)
        rot_cube(K, "fabric", (sx, sy, Z0 + 0.12), (0.1, 0.03, 0.08), hx(dict(ash="#d8d0c0", sand="#c7402e", swamp="#e6dcc0", mist="#2f8f80").get(biome, "#b8452c")))
        ball(K, "fabric", sx, sy, Z0 + 0.21, 0.03, hx("#e6c88a"), rng, jit=0.0, sub=1)

# ------------------------------------------------------------------ the list
T = lambda fn: (fn, Z0)
def jobs():
    out = {
        "lighthouse_ruin": T(lighthouse_ruin), "tidepools": T(tidepools), "seaarch": (seaarch, ZW),
        "mammoth": T(mammoth), "icecave": T(icecave),
        "basalt": T(basalt), "embertree": T(embertree),
        "giantlily": (giantlily, ZW), "sunkenshrine": T(sunkenshrine), "mangrove": T(mangrove),
        "millruin": T(millruin), "greatoak": T(greatoak), "henge": T(henge), "dolmen": T(dolmen),
        "mesa": T(mesa),
        "crystal_silver": T(lambda K, r: TP.crystals(K, r, SILVER[0], SILVER[1], rock=hx("#5a6a6c"))), "moonpool": T(moonpool),
    }
    for b in FIELDS:
        for v in (1, 2):
            out[f"field_{b}_{v}"] = T(lambda K, r, b=b, v=v: field(K, r, b, v))
    return out

SCALE = {"lighthouse": 1.15, "tidepools": 1.25, "seaarch": 1.15, "mammoth": 1.2, "icecave": 1.25, "basalt": 1.2, "embertree": 1.1, "giantlily": 1.2, "sunkenshrine": 1.15,
         "mangrove": 1.1, "millruin": 1.15, "greatoak": 0.9, "henge": 1.25, "dolmen": 1.25, "mesa": 1.2, "moonpool": 1.25, "field": 1.12}

if __name__ == "__main__":
    TP.jobs = jobs
    TP.SCALE.update(SCALE)
    TP.main()
