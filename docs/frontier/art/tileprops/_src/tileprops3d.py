# Wylls on-tile props (tile-props, 2026-12-08): decoration that stands on the map's tiles, in the map art's own
# pipeline (style A, 2.5D diorama) — the same camera, sun, world light, materials and grade as the terrain tiles and
# the win-path art (../../paths/_src/paths3d.py, whose kit this reuses). Every sprite is one tile cell (88 x 104 px at
# @1x, anchor (44, 62): the hex's centre on the ground plane); map/tileprops-scatter.mjs says which tile carries which.
# VISUAL ONLY: nothing here is a rule, a reward or a site.
#
# The owner's bar (inbox 2026-12-08-1830): a prop reads at the normal map zoom — half to two thirds of a hex, a strong
# silhouette of its own, a bold colour per kind; not many small grey-brown clusters.
#
#   blender -b --factory-startup --python tileprops3d.py -- [samples] [only,names]
#   TILEPROPS_CPU=1 TILEPROPS_MASTER=2 blender …   (CPU, @2x rendered directly: what the set was exported with)
#   ./export.sh   (WebP into permutation-server/web/frontier/art/tileprops; prints the boxes for TILE_PROPS)
import bpy, bmesh, sys, os, math, random, json
import numpy as np
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
sys.path.insert(0, os.path.join(HERE, "..", "..", "paths", "_src"))
import common as C
import render_a as RA
import paths3d as P
hx = C.hx
cyl, cube, ball, paint, Kit = P.cyl, P.cube, P.ball, P.paint, P.Kit

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RA.SAMPLES = int(ARGV[0]) if ARGV and ARGV[0].isdigit() else 96
ONLY = set(ARGV[1].split(",")) if len(ARGV) > 1 else None
MASTER = int(os.environ.get("TILEPROPS_MASTER", "4"))
OUT = os.environ.get("TILEPROPS_OUT") or os.path.join(HERE, "..", "_out")
Z0, ZW = C.H_LAND, C.H_WATER

STONE, STONE_D, STONE_L = hx("#d6c9a8"), hx("#9c8d72"), hx("#ece1c4")
WOOD, WOOD_D = hx("#8a6440"), hx("#4f3622")
BONE = hx("#efe6cf")

def materials():
    P.materials()
    # a crystal: glossy facets that carry their own light (the facets still shade)
    t = RA.NT("crystal")
    m = t.finish(t.vmul(t.vcol(), t.ao_k(0.04, 0.55)), rough=0.14, spec=0.8)
    t.L.new(t.vcol(), t.bsdf.inputs["Emission Color"])
    t.bsdf.inputs["Emission Strength"].default_value = 1.5
    RA._M["crystal"] = m
    # a soft glow (magic water, runes): half the lamp's strength
    t = RA.NT("glow")
    em = t.N.new("ShaderNodeEmission")
    t.L.new(t.vcol(), em.inputs["Color"]); em.inputs["Strength"].default_value = 1.5
    t.L.new(em.outputs[0], t.out.inputs["Surface"])
    RA._M["glow"] = t.m

# ------------------------------------------------------------------ helpers
def limb(K, role, a, b, r1, r2, col, seg=6):
    """A cylinder from a to b (any direction): radius r1 at a, r2 at b."""
    mb = K.mb(role); before = set(mb.bm.faces)
    a, b = Vector(a), Vector(b); d = b - a
    M = Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=d.length, matrix=M)
    paint(mb, mb.new_faces_since(before), col)

def lump(K, role, x, y, z, r, lo, hi, rng, sz=0.9, jit=0.28, sub=2, sx=1.0, sy=1.0):
    """A crown lump shaded bottom (lo) to top (hi)."""
    mb = K.mb(role)
    fs = C.blob(mb, x, y, z, r, rng, sub=sub, sx=sx, sy=sy, sz=sz, jit=jit, freq=4.0)
    mb.paint(fs, lambda co: C.mix(lo, hi, C.smooth01((co.z - (z - r * sz)) / (2 * r * sz))))

def catcher(z=Z0, r=0.98):
    mb = C.MB("catcher", ["ground"])
    vs = [mb.bm.verts.new(Vector((r * math.cos(math.radians(90 + 60 * k)), r * math.sin(math.radians(90 + 60 * k)), z))) for k in range(6)]
    mb.bm.faces.new(vs)
    ob = mb.link(); ob.is_shadow_catcher = True
    ob.data.materials.append(RA.material("ground"))
    return ob

def grass(K, rng, n, rad, col=hx("#7d9a48"), z=Z0, size=1.0):
    for _ in range(n):
        a, d = rng.random() * math.tau, rad * math.sqrt(rng.random())
        ball(K, "foliage", d * math.cos(a), d * math.sin(a) * 0.9, z + 0.008, (0.024 + 0.016 * rng.random()) * size, C.mul(col, 0.85 + 0.3 * rng.random()), rng, sz=0.6)

def rubble(K, rng, n, r0, r1, col=STONE, size=0.06):
    for _ in range(n):
        a, d = rng.random() * math.tau, rng.uniform(r0, r1)
        s = size * rng.uniform(0.6, 1.2)
        cube(K, "masonry", d * math.cos(a), d * math.sin(a) * 0.9, Z0, s, s * 0.8, s * 0.6, C.mul(col, 0.85 + 0.25 * rng.random()), rot=rng.uniform(0, 3))

def ivy(K, rng, pts, col=hx("#4f8a3a")):
    for (x, y, z, r) in pts:
        lump(K, "foliage", x, y, z, r, C.mul(col, 0.7), C.mul(col, 1.15), rng, sz=0.8, sub=1)

# ------------------------------------------------------------------ trees (one tree a sprite: about 1.3 hex radii
# tall, so it stands alone as a great tree and is drawn smaller as a tree of a wood)
def trunk(K, h, r, col, lean=0.0):
    limb(K, "bark", (0, 0, Z0 - 0.01), (lean, 0, Z0 + h), r, r * 0.6, col, seg=8)
    for a in (0.4, 2.3, 4.4):
        limb(K, "bark", (0, 0, Z0 + 0.03), (r * 2.1 * math.cos(a), r * 2.1 * math.sin(a), Z0 - 0.01), r * 0.55, r * 0.3, col, seg=5)

def crown(K, rng, cx, cz, R, lo, hi, n=9, flat=0.9, spread=0.62):
    lump(K, "foliage", cx, 0, cz, R * 0.68, lo, hi, rng, sz=flat)
    for _ in range(n):
        a, d = rng.random() * math.tau, R * spread * rng.uniform(0.55, 1.0)
        lump(K, "foliage", cx + d * math.cos(a), d * math.sin(a), cz + rng.uniform(-0.28, 0.3) * R, R * rng.uniform(0.36, 0.5), C.mul(lo, rng.uniform(0.92, 1.08)), C.mul(hi, rng.uniform(0.94, 1.1)), rng, sz=flat)

def tree_oak(K, rng):
    trunk(K, 0.5, 0.075, hx("#5a4230"))
    for a in (0.6, 2.6, 4.3):
        limb(K, "bark", (0, 0, Z0 + 0.36), (0.2 * math.cos(a), 0.2 * math.sin(a), Z0 + 0.62), 0.035, 0.02, hx("#5a4230"))
    crown(K, rng, 0, Z0 + 0.86, 0.52, hx("#2f6b2e"), hx("#6fae3c"), n=13, flat=0.82)

def tree_maple(K, rng):
    trunk(K, 0.46, 0.055, hx("#4f3a2c"))
    # (fix-0730-tiles, owner 2026-12-09 07:30 Q-LPT-3 (b): off the nation hues — olive-gold, not Aster red / Fjordal orange)
    crown(K, rng, 0, Z0 + 0.8, 0.46, hx("#5e5a24"), hx("#a8a048"), n=11, flat=0.86)

def tree_ginkgo(K, rng):
    trunk(K, 0.5, 0.05, hx("#6a5438"))
    lo, hi = hx("#d99a1c"), hx("#fbe04a")
    for i, (z, r) in enumerate(((0.62, 0.3), (0.84, 0.34), (1.06, 0.27), (1.24, 0.17))):
        lump(K, "foliage", 0, 0, Z0 + z, r, lo, hi, rng, sz=0.85)
        for k in range(4):
            a = k * math.tau / 4 + i
            lump(K, "foliage", r * 0.6 * math.cos(a), r * 0.6 * math.sin(a), Z0 + z - 0.04, r * 0.55, lo, hi, rng, sz=0.8)

def tree_blossom(K, rng):
    col = hx("#3f2d28")
    trunk(K, 0.36, 0.06, col, lean=0.05)
    for a, l in ((0.3, 0.42), (2.2, 0.4), (3.6, 0.36), (5.2, 0.38)):
        limb(K, "bark", (0.04, 0, Z0 + 0.3), (l * math.cos(a), l * 0.8 * math.sin(a), Z0 + 0.62), 0.03, 0.014, col)
    lo, hi = hx("#e2709f"), hx("#ffd3e2")
    for a, l in ((0.3, 0.42), (2.2, 0.4), (3.6, 0.36), (5.2, 0.38), (1.2, 0.1)):
        x, y = l * math.cos(a), l * 0.8 * math.sin(a)
        lump(K, "foliage", x, y, Z0 + 0.72, 0.25, lo, hi, rng, sz=0.7)
        for _ in range(3):
            lump(K, "foliage", x + rng.uniform(-0.16, 0.16), y + rng.uniform(-0.14, 0.14), Z0 + 0.72 + rng.uniform(-0.05, 0.16), 0.15, lo, hi, rng, sz=0.75)
    lump(K, "foliage", 0.02, 0, Z0 + 0.92, 0.27, lo, hi, rng, sz=0.7)
    # fallen petals round the foot
    for _ in range(26):
        a, d = rng.random() * math.tau, rng.uniform(0.1, 0.55)
        ball(K, "flower", d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.004, 0.013, hx("#ffc4d8"), rng, sz=0.3, jit=0.1, sub=1)

def tree_birch(K, rng):
    white, band = hx("#f1eee2"), hx("#3a3a36")
    for (x, y, h, lean) in ((-0.1, 0.0, 1.0, -0.06), (0.1, 0.06, 1.14, 0.05), (0.02, -0.1, 0.86, 0.02)):
        limb(K, "paint", (x, y, Z0 - 0.01), (x + lean, y, Z0 + h), 0.04, 0.02, white, seg=7)
        for k in range(5):
            z = Z0 + h * (0.12 + 0.15 * k)
            cube(K, "paint", x + lean * (z - Z0) / h, y - 0.02, z, 0.04, 0.03, 0.012, band, rot=rng.uniform(-0.3, 0.3))
        lo, hi = hx("#86a83a"), hx("#d3e06a")
        for k in range(6):
            a = rng.random() * math.tau
            lump(K, "foliage", x + lean + 0.11 * math.cos(a), y + 0.1 * math.sin(a), Z0 + h * rng.uniform(0.62, 1.04), rng.uniform(0.15, 0.21), lo, hi, rng, sz=0.9, sub=1)

def tree_poplar(K, rng):
    trunk(K, 0.3, 0.04, hx("#4a3a2c"))
    lo, hi = hx("#1f4d3a"), hx("#4f9460")
    for i in range(7):
        z = 0.3 + i * 0.16
        r = 0.2 * (1 - abs(i - 2.4) / 6.5)
        lump(K, "conifer", rng.uniform(-0.015, 0.015), rng.uniform(-0.015, 0.015), Z0 + z, r, lo, hi, rng, sz=1.25, jit=0.2)

def tree_pine(K, rng):
    col = hx("#9a5a3a")
    limb(K, "bark", (0, 0, Z0 - 0.01), (0.07, 0, Z0 + 1.02), 0.05, 0.028, col, seg=8)
    for a, z in ((0.5, 0.74), (2.8, 0.82), (4.4, 0.9)):
        limb(K, "bark", (0.05, 0, Z0 + z), (0.05 + 0.22 * math.cos(a), 0.2 * math.sin(a), Z0 + z + 0.1), 0.02, 0.01, col)
    lo, hi = hx("#1e5648"), hx("#4aa07a")
    for (x, y, z, r) in ((0.07, 0, 1.12, 0.36), (-0.2, 0.05, 0.94, 0.24), (0.33, -0.04, 0.98, 0.25), (0.08, 0.12, 1.26, 0.2)):
        lump(K, "conifer", x, y, Z0 + z, r, lo, hi, rng, sz=0.42, jit=0.3)

def tree_dead(K, rng):
    col, dark = hx("#b9ad9a"), hx("#7d7264")
    limb(K, "bark", (0, 0, Z0 - 0.01), (0.04, 0, Z0 + 0.66), 0.1, 0.055, col, seg=7)
    def branch(p, ang, tilt, l, r, depth):
        q = (p[0] + l * math.cos(ang) * math.sin(tilt), p[1] + l * math.sin(ang) * math.sin(tilt), p[2] + l * math.cos(tilt))
        limb(K, "bark", p, q, r, r * 0.55, col if depth % 2 == 0 else dark, seg=5)
        if depth < 3:
            for k in range(2):
                branch(q, ang + rng.uniform(-1.1, 1.1), tilt + rng.uniform(-0.5, 0.5), l * 0.68, r * 0.55, depth + 1)
    for a in (0.2, 1.9, 3.3, 4.9):
        branch((0.04, 0, Z0 + rng.uniform(0.4, 0.62)), a, rng.uniform(0.5, 0.9), 0.4, 0.05, 0)
    # a crow's splash of colour is not ours to add: red fungus shelves on the trunk
    for z in (0.16, 0.26, 0.36):
        cyl(K, "paint", 0.06, -0.03, Z0 + z, 0.05, 0.014, hx("#e0622c"), seg=8)

# ------------------------------------------------------------------ crystals
def spire(K, base, tip, r, lo, hi):
    """A six-sided crystal from base to tip, pointed."""
    mb = K.mb("crystal")
    a, b = Vector(base), Vector(tip); d = b - a; L = d.length
    R = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    before = set(mb.bm.faces)
    bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=6, radius1=r, radius2=r * 0.82, depth=L * 0.8, matrix=Matrix.Translation(a + d * 0.4) @ R)
    bmesh.ops.create_cone(mb.bm, cap_ends=False, cap_tris=False, segments=6, radius1=r * 0.82, radius2=0.0, depth=L * 0.2, matrix=Matrix.Translation(a + d * 0.9) @ R)
    fs = mb.new_faces_since(before)
    mb.paint(fs, lambda co: C.mix(lo, hi, C.smooth01((co - a).length / L)), smooth=False)

def crystals(K, rng, lo, hi, rock=hx("#4a4a58")):
    # a dark rock foot, so the glow has something to sit on
    for _ in range(6):
        a, d = rng.random() * math.tau, rng.uniform(0.1, 0.4)
        C.rock(K.mb("mrock"), d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.03, rng.uniform(0.09, 0.15), rng, [rock, C.mul(rock, 1.2)], flat=0.6)
    spire(K, (0.0, 0.02, Z0), (0.03, 0.02, Z0 + 1.1), 0.13, lo, hi)
    spec = [(-0.2, 0.0, 0.72, -0.22, 0.1), (0.22, 0.04, 0.62, 0.26, 0.09), (-0.05, -0.2, 0.46, -0.1, 0.08), (0.14, -0.2, 0.34, 0.2, 0.065),
            (-0.34, -0.1, 0.3, -0.3, 0.06), (0.36, -0.1, 0.26, 0.3, 0.055), (0.05, 0.24, 0.5, 0.05, 0.075)]
    for (x, y, h, lean, r) in spec:
        spire(K, (x, y, Z0), (x + lean * h, y + rng.uniform(-0.08, 0.08), Z0 + h), r, lo, hi)
    for _ in range(9):
        a, d = rng.random() * math.tau, rng.uniform(0.3, 0.6)
        x, y = d * math.cos(a), d * math.sin(a) * 0.85
        spire(K, (x, y, Z0), (x + rng.uniform(-0.03, 0.03), y, Z0 + rng.uniform(0.07, 0.15)), 0.025, lo, hi)

# ------------------------------------------------------------------ ruins
def column(K, x, y, h, r=0.055, top=True, col=STONE_L):
    cyl(K, "masonry", x, y, Z0, r * 1.35, 0.03, STONE, seg=8)
    cyl(K, "masonry", x, y, Z0 + 0.03, r, h, col, seg=10, r2=r * 0.88)
    if top:
        cyl(K, "masonry", x, y, Z0 + 0.03 + h, r * 1.4, 0.035, STONE, seg=8)

def ruin_arch(K, rng):
    """A great broken arch on a stepped base, one side fallen; ivy and red poppies."""
    cube(K, "masonry", 0, 0.02, Z0, 1.0, 0.42, 0.035, STONE_D)
    cube(K, "masonry", 0, 0.02, Z0 + 0.035, 0.86, 0.32, 0.03, STONE)
    for sx in (-1, 1):
        for i in range(6):
            cube(K, "masonry", sx * 0.3 + rng.uniform(-0.006, 0.006), 0.02, Z0 + 0.065 + i * 0.085, 0.15, 0.15, 0.08, C.mul(STONE_L, 0.9 + 0.14 * rng.random()), rot=rng.uniform(-0.04, 0.04))
        cube(K, "masonry", sx * 0.3, 0.02, Z0 + 0.575, 0.19, 0.18, 0.035, STONE)
    # the arch's stones: the left two thirds stand, the rest has fallen
    for i in range(9):
        a = math.pi - i * math.pi / 13
        x, z = 0.3 * math.cos(a), 0.3 * math.sin(a)
        mb = K.mb("masonry"); before = set(mb.bm.faces)
        M = Matrix.Translation((x, 0.02, Z0 + 0.61 + z)) @ Matrix.Rotation(-(a - math.pi / 2), 4, "Y")
        bmesh.ops.create_cube(mb.bm, size=1.0, matrix=M @ Matrix.Diagonal((0.1, 0.15, 0.085, 1)))
        paint(mb, mb.new_faces_since(before), C.mul(STONE_L, 0.88 + 0.16 * rng.random()))
    for (x, y, r) in ((0.42, -0.2, 0.3), (0.2, -0.24, 1.1), (0.56, -0.05, 2.0), (0.3, -0.34, 0.5)):
        cube(K, "masonry", x, y, Z0, 0.12, 0.1, 0.075, C.mul(STONE_L, 0.86 + 0.14 * rng.random()), rot=r)
    rubble(K, rng, 7, 0.35, 0.6)
    ivy(K, rng, [(-0.3, -0.06, Z0 + 0.14 + 0.09 * i, 0.07 - 0.006 * i) for i in range(5)] + [(-0.22, -0.02, Z0 + 0.74, 0.07), (-0.1, -0.02, Z0 + 0.86, 0.06), (0.3, -0.07, Z0 + 0.18, 0.07), (0.33, -0.07, Z0 + 0.3, 0.055)])
    for _ in range(18):
        a, d = rng.random() * math.tau, rng.uniform(0.3, 0.62)
        ball(K, "flower", d * math.cos(a), -abs(d * math.sin(a)) * 0.7 - 0.1, Z0 + 0.03, 0.018, hx("#e63a2e"), rng, sz=0.6, jit=0.1, sub=1)
    grass(K, rng, 12, 0.6)

def ruin_tower(K, rng):
    """A broken round watchtower, its top jagged, a tree growing out of it."""
    cyl(K, "masonry", 0, 0, Z0, 0.36, 0.05, STONE_D, seg=14)
    n = 14
    for ring in range(8):
        for i in range(n):
            a = (i + 0.5 * (ring % 2)) * math.tau / n
            # the wall falls away toward the front right
            limit = 3.2 + 4.6 * (0.5 + 0.5 * math.cos(a - 2.2)) + rng.uniform(-0.6, 0.6)
            if ring > limit:
                continue
            x, y = 0.28 * math.cos(a), 0.28 * math.sin(a)
            cube(K, "masonry", x, y, Z0 + 0.05 + ring * 0.085, 0.13, 0.085, 0.08, C.mul(STONE_L, 0.82 + 0.2 * rng.random()), rot=a + math.pi / 2)
    cube(K, "paint", -0.05, -0.285, Z0 + 0.05, 0.1, 0.02, 0.17, hx("#2a2622"))
    cube(K, "paint", -0.2, -0.2, Z0 + 0.36, 0.04, 0.02, 0.09, hx("#2a2622"), rot=-0.8)
    rubble(K, rng, 12, 0.36, 0.62, size=0.075)
    # a young tree in the shell, moss on the stones
    limb(K, "bark", (0.02, 0.04, Z0 + 0.05), (0.06, 0.04, Z0 + 0.6), 0.03, 0.015, hx("#5a4230"))
    for _ in range(5):
        lump(K, "foliage", 0.06 + rng.uniform(-0.12, 0.12), 0.04 + rng.uniform(-0.1, 0.1), Z0 + 0.66 + rng.uniform(-0.06, 0.12), 0.15, hx("#3f8a34"), hx("#9ad04a"), rng)
    ivy(K, rng, [(-0.27, -0.14, Z0 + 0.12 + 0.1 * i, 0.075 - 0.007 * i) for i in range(6)])
    grass(K, rng, 10, 0.6)

def ruin_temple(K, rng):
    """A round temple fallen in: a plinth, columns whole and broken, a lintel still carried, a teal-tiled floor."""
    cyl(K, "masonry", 0, 0, Z0, 0.6, 0.035, STONE_D, seg=20)
    cyl(K, "masonry", 0, 0, Z0 + 0.035, 0.53, 0.03, STONE, seg=20)
    cyl(K, "paint", 0, 0, Z0 + 0.065, 0.36, 0.006, hx("#2f9c94"), seg=20)
    cyl(K, "paint", 0, 0, Z0 + 0.071, 0.2, 0.004, hx("#f0c64a"), seg=12)
    hs = [0.6, 0.6, 0.26, 0.6, 0.16, 0.42, 0.6, 0.1]
    pts = []
    for i, h in enumerate(hs):
        a = math.radians(22 + 45 * i)
        x, y = 0.44 * math.cos(a), 0.44 * math.sin(a) * 0.95
        column(K, x, y, h, top=h >= 0.6)
        pts.append((x, y, h))
    for i in (0, 6):
        (x0, y0, _), (x1, y1, _) = pts[i], pts[(i + 1) % 8]
        if pts[(i + 1) % 8][2] >= 0.6:
            limb(K, "masonry", (x0, y0, Z0 + 0.7), (x1, y1, Z0 + 0.7), 0.05, 0.05, STONE_L, seg=4)
    limb(K, "masonry", (0.1, -0.3, Z0 + 0.1), (0.46, -0.42, Z0 + 0.1), 0.052, 0.046, STONE_L, seg=10)
    limb(K, "masonry", (-0.5, -0.3, Z0 + 0.03), (-0.2, -0.46, Z0 + 0.03), 0.05, 0.05, STONE, seg=4)
    rubble(K, rng, 8, 0.5, 0.7)
    ivy(K, rng, [(pts[1][0], pts[1][1] - 0.05, Z0 + 0.2 + 0.1 * i, 0.06) for i in range(3)] + [(pts[5][0], pts[5][1], Z0 + 0.5, 0.07)])
    grass(K, rng, 8, 0.66)

def monolith(K, rng):
    """A dark standing stone with runes that glow, in a ring of small stones."""
    dark = hx("#3a4152")
    mb = K.mb("mrock"); before = set(mb.bm.faces)
    bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.2, radius2=0.11, depth=1.0, matrix=Matrix.Translation((0, 0, Z0 + 0.5)) @ Matrix.Rotation(0.6, 4, "Z"))
    bmesh.ops.create_cone(mb.bm, cap_ends=False, cap_tris=False, segments=4, radius1=0.11, radius2=0.0, depth=0.16, matrix=Matrix.Translation((0, 0, Z0 + 1.08)) @ Matrix.Rotation(0.6, 4, "Z"))
    paint(mb, mb.new_faces_since(before), dark)
    cyl(K, "masonry", 0, 0, Z0, 0.3, 0.04, hx("#6b6f7a"), seg=8)
    rune = hx("#5ff0ff")
    for i, z in enumerate((0.2, 0.36, 0.52, 0.68, 0.84)):
        w = 0.1 - 0.012 * i
        cube(K, "glow", -0.035, -0.125 + 0.012 * i, Z0 + z, w, 0.01, 0.022, rune, rot=-0.18)
        cube(K, "glow", -0.035 + (0.03 if i % 2 else -0.03), -0.125 + 0.012 * i, Z0 + z + 0.04, 0.022, 0.01, 0.05, rune, rot=-0.18)
    for i in range(7):
        a = math.radians(20 + 360 * i / 7)
        x, y = 0.5 * math.cos(a), 0.46 * math.sin(a)
        C.rock(K.mb("mrock"), x, y, Z0 + 0.05, 0.085, rng, [hx("#565c6c"), hx("#676d7c")], flat=0.9)
        cube(K, "glow", x, y - 0.075, Z0 + 0.04, 0.03, 0.008, 0.03, rune)
    grass(K, rng, 8, 0.62, col=hx("#6f9a58"))

def fountain(K, rng):
    """A spring basin of pale stone in three tiers, its water lit from within."""
    water, lit = hx("#3fd8e0"), hx("#b9fbff")
    cyl(K, "masonry", 0, 0, Z0, 0.56, 0.05, STONE_D, seg=20)
    cyl(K, "masonry", 0, 0, Z0 + 0.05, 0.5, 0.09, STONE_L, seg=20)
    cyl(K, "glow", 0, 0, Z0 + 0.135, 0.44, 0.012, water, seg=20)
    cyl(K, "masonry", 0, 0, Z0 + 0.05, 0.1, 0.3, STONE, seg=10)
    cyl(K, "masonry", 0, 0, Z0 + 0.35, 0.27, 0.05, STONE_L, seg=16, r2=0.3)
    cyl(K, "glow", 0, 0, Z0 + 0.396, 0.25, 0.01, water, seg=16)
    cyl(K, "masonry", 0, 0, Z0 + 0.4, 0.05, 0.2, STONE, seg=8)
    cyl(K, "masonry", 0, 0, Z0 + 0.6, 0.14, 0.035, STONE_L, seg=12, r2=0.16)
    cyl(K, "glow", 0, 0, Z0 + 0.632, 0.125, 0.008, lit, seg=12)
    ball(K, "glow", 0, 0, Z0 + 0.72, 0.06, lit, rng, jit=0.0, sub=2)
    # the falls from tier to tier, and four spouts
    for k in range(4):
        a = k * math.tau / 4 + 0.4
        limb(K, "glow", (0.135 * math.cos(a), 0.135 * math.sin(a), Z0 + 0.62), (0.2 * math.cos(a), 0.2 * math.sin(a), Z0 + 0.4), 0.014, 0.02, lit, seg=5)
        limb(K, "glow", (0.27 * math.cos(a + 0.7), 0.27 * math.sin(a + 0.7), Z0 + 0.38), (0.36 * math.cos(a + 0.7), 0.36 * math.sin(a + 0.7), Z0 + 0.14), 0.016, 0.024, lit, seg=5)
    for k in range(8):
        a = k * math.tau / 8
        cube(K, "masonry", 0.53 * math.cos(a), 0.53 * math.sin(a), Z0 + 0.05, 0.07, 0.07, 0.13, STONE, rot=a)
    for _ in range(14):
        a, d = rng.random() * math.tau, rng.uniform(0.6, 0.72)
        ball(K, "flower", d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.03, 0.02, hx("#f4f1e6") if rng.random() < 0.5 else hx("#9bb4e8"), rng, sz=0.6, jit=0.1, sub=1)
    grass(K, rng, 8, 0.7)

def vent(K, rng):
    """A fire vent: a steep cone of dark rock, its throat full of fire, lava running down its flanks."""
    dark = [hx("#3d3532"), hx("#4c423c"), hx("#2f2a29")]
    mb = K.mb("mrock"); before = set(mb.bm.faces)
    bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=11, radius1=0.6, radius2=0.2, depth=0.62, matrix=Matrix.Translation((0, 0, Z0 + 0.31)))
    fs = mb.new_faces_since(before)
    mb.paint(fs, lambda co: C.mix(hx("#2f2a29"), hx("#5a4a40"), C.smooth01((co.z - Z0) / 0.62)), smooth=False)
    for i in range(9):
        a = i * math.tau / 9
        C.rock(K.mb("mrock"), 0.56 * math.cos(a), 0.52 * math.sin(a), Z0 + 0.06, rng.uniform(0.12, 0.18), rng, dark, flat=0.8)
    for i in range(7):
        a = i * math.tau / 7 + 0.3
        C.rock(K.mb("mrock"), 0.22 * math.cos(a), 0.22 * math.sin(a), Z0 + 0.62, 0.075, rng, dark, flat=0.9)
    cyl(K, "lamp", 0, 0, Z0 + 0.58, 0.17, 0.07, hx("#ff6a14"), seg=10)
    cyl(K, "lamp", 0, 0, Z0 + 0.64, 0.1, 0.03, hx("#ffe06a"), seg=8)
    # lava down the flanks: three tongues on the camera's side, beads of fire
    for (a0, l) in ((-1.95, 1.0), (-1.1, 0.8), (-2.75, 0.7), (0.3, 0.5)):
        n = 9
        for k in range(n):
            t = (k + 1) / n * l
            d = 0.2 + 0.42 * t
            a = a0 + 0.12 * math.sin(k * 1.3)
            ball(K, "lamp", d * math.cos(a), d * math.sin(a), Z0 + 0.64 - 0.62 * t, 0.06 - 0.02 * t, hx("#ff4a10") if k % 2 else hx("#ff9a2a"), rng, sz=0.6, jit=0.2, sub=1)
    for _ in range(8):
        a, d = rng.random() * math.tau, rng.uniform(0.68, 0.8)
        ball(K, "paint", d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.02, 0.035, hx("#e8d44a"), rng, sz=0.4, jit=0.3, sub=1)

# ------------------------------------------------------------------ camps (nobody's: no nation's colour, no banner)
def campfire(K, rng):
    """A wayfarers' fire: a ring of stones, a tall flame, log seats, a cooking tripod, a striped awning."""
    for i in range(9):
        a = i * math.tau / 9
        C.rock(K.mb("rock"), 0.15 * math.cos(a), 0.14 * math.sin(a) - 0.05, Z0 + 0.02, 0.05, rng, C.PAL["rock"], flat=0.8)
    for a in (0.3, 1.4, 2.5):
        limb(K, "wood", (0.13 * math.cos(a), 0.13 * math.sin(a) - 0.05, Z0 + 0.02), (-0.1 * math.cos(a), -0.1 * math.sin(a) - 0.05, Z0 + 0.1), 0.025, 0.02, WOOD_D)
    for (z, r, col) in ((0.1, 0.11, "#ff5a14"), (0.2, 0.09, "#ff8a1c"), (0.31, 0.065, "#ffc23a"), (0.41, 0.04, "#fff0a0")):
        ball(K, "lamp", rng.uniform(-0.01, 0.01), -0.05, Z0 + z, r, hx(col), rng, sz=1.5, jit=0.25, sub=2)
    # log seats
    limb(K, "wood", (-0.5, -0.22, Z0 + 0.05), (-0.2, -0.36, Z0 + 0.05), 0.055, 0.055, WOOD, seg=8)
    limb(K, "wood", (0.24, -0.34, Z0 + 0.05), (0.52, -0.16, Z0 + 0.05), 0.055, 0.055, WOOD, seg=8)
    # an awning on four poles behind the fire: broad teal and cream stripes (no nation's colour)
    for (x, y, h) in ((-0.42, 0.2, 0.5), (0.42, 0.2, 0.5), (-0.42, 0.48, 0.34), (0.42, 0.48, 0.34)):
        cyl(K, "wood", x, y, Z0, 0.016, h, WOOD_D, seg=6)
    for i in range(6):
        x = -0.42 + 0.14 * i + 0.07
        mb = K.mb("fabric"); before = set(mb.bm.faces)
        M = Matrix.Translation((x, 0.34, Z0 + 0.43)) @ Matrix.Rotation(-0.52, 4, "X") @ Matrix.Diagonal((0.14, 0.34, 0.012, 1))
        bmesh.ops.create_cube(mb.bm, size=1.0, matrix=M)
        paint(mb, mb.new_faces_since(before), hx("#1f9c8c") if i % 2 == 0 else hx("#f3ead2"))
    # bedrolls and a pot on a tripod
    limb(K, "fabric", (-0.24, 0.3, Z0 + 0.05), (-0.02, 0.3, Z0 + 0.05), 0.05, 0.05, hx("#c7503a"), seg=8)
    limb(K, "fabric", (0.08, 0.32, Z0 + 0.05), (0.3, 0.32, Z0 + 0.05), 0.05, 0.05, hx("#e0b84e"), seg=8)
    for a in (0.5, 2.6, 4.7):
        limb(K, "wood", (0.3 + 0.1 * math.cos(a), -0.02 + 0.1 * math.sin(a), Z0), (0.3, -0.02, Z0 + 0.3), 0.01, 0.01, WOOD_D, seg=4)
    ball(K, "metal", 0.3, -0.02, Z0 + 0.12, 0.05, hx("#3b3329"), rng, jit=0.0)
    grass(K, rng, 8, 0.66)

def beastden(K, rng):
    """A great beast's den: a ribcage arching over a dark burrow, a horned skull, a nest of red leaves."""
    for _ in range(7):
        a, d = rng.uniform(0.3, 2.9), rng.uniform(0.2, 0.44)
        C.rock(K.mb("mrock"), d * math.cos(a), d * math.sin(a) * 0.9 + 0.08, Z0 + 0.1, rng.uniform(0.16, 0.24), rng, [hx("#5a5148"), hx("#6c6258")], flat=0.85)
    cyl(K, "paint", 0, -0.02, Z0 + 0.004, 0.22, 0.01, hx("#1f1a18"), seg=14)
    # the ribs: five pairs arching over, growing toward the front
    for i in range(5):
        y = 0.3 - i * 0.14
        s = 0.72 + 0.07 * i
        for sx in (-1, 1):
            prev = (sx * 0.4 * s, y, Z0)
            for k in range(1, 7):
                t = k / 6
                ang = t * math.pi * 0.47
                q = (sx * 0.4 * s * math.cos(ang), y, Z0 + 0.62 * s * math.sin(ang))
                limb(K, "paint", prev, q, 0.03 * (1 - 0.5 * t), 0.03 * (1 - 0.5 * (t + 1 / 6)), BONE, seg=5)
                prev = q
    limb(K, "paint", (0, 0.36, Z0 + 0.5), (0, -0.3, Z0 + 0.62), 0.035, 0.035, C.mul(BONE, 0.92), seg=6)
    # the skull at the front, horned
    ball(K, "paint", 0.36, -0.36, Z0 + 0.1, 0.13, BONE, rng, sz=0.8, jit=0.12, sub=2)
    ball(K, "paint", 0.44, -0.46, Z0 + 0.07, 0.08, BONE, rng, sz=0.7, jit=0.1, sub=2)
    for sx in (-1, 1):
        limb(K, "paint", (0.36 + sx * 0.08, -0.33, Z0 + 0.18), (0.36 + sx * 0.25, -0.26, Z0 + 0.36), 0.03, 0.006, hx("#d8c9a0"), seg=5)
        ball(K, "paint", 0.4 + sx * 0.045, -0.44, Z0 + 0.12, 0.022, hx("#1f1a18"), rng, jit=0.0, sub=1)
    # a nest of red autumn leaves and a few bones
    for _ in range(16):
        a, d = rng.random() * math.tau, rng.uniform(0.0, 0.2)
        ball(K, "foliage", -0.3 + d * math.cos(a), -0.3 + d * math.sin(a) * 0.8, Z0 + 0.02, 0.04, hx("#c2402a") if rng.random() < 0.6 else hx("#e08a2c"), rng, sz=0.5, sub=1)
    for _ in range(5):
        x, y, a = rng.uniform(-0.6, 0.6), rng.uniform(-0.55, -0.4), rng.uniform(0, 3)
        limb(K, "paint", (x, y, Z0 + 0.015), (x + 0.1 * math.cos(a), y + 0.08 * math.sin(a), Z0 + 0.015), 0.012, 0.012, BONE, seg=5)
    grass(K, rng, 6, 0.68, col=hx("#8a9a58"))

# ------------------------------------------------------------------ rocks, flowers, the forest floor, the water
def boulders(K, rng):
    """Great mossy boulders: one as tall as a house, two against it."""
    pal = [hx("#8f8a80"), hx("#a39c8c"), hx("#7c7870")]
    moss = hx("#6fae3c")
    for (x, y, r, f) in ((-0.06, 0.06, 0.38, 0.95), (0.34, -0.1, 0.24, 0.85), (-0.38, -0.16, 0.2, 0.8), (0.1, -0.34, 0.13, 0.7), (0.5, 0.2, 0.12, 0.7)):
        C.rock(K.mb("rock"), x, y, Z0 + r * f * 0.7, r, rng, pal, flat=f, moss=moss)
    for _ in range(10):
        a, d = rng.random() * math.tau, rng.uniform(0.4, 0.66)
        ball(K, "flower", d * math.cos(a), d * math.sin(a) * 0.8, Z0 + 0.03, 0.02, hx("#f0cf52"), rng, sz=0.6, jit=0.1, sub=1)
    grass(K, rng, 12, 0.66)

def crag(K, rng):
    """A crag of red sandstone: leaning slabs, banded."""
    for (x, y, h, r, lean) in ((-0.1, 0.08, 0.95, 0.2, 0.14), (0.16, 0.02, 0.7, 0.17, -0.1), (-0.32, -0.08, 0.5, 0.15, 0.2), (0.36, -0.14, 0.4, 0.14, -0.16), (0.02, -0.26, 0.3, 0.13, 0.05)):
        mb = K.mb("mrock"); before = set(mb.bm.faces)
        M = Matrix.Translation((x + lean * h * 0.5, y, Z0 + h * 0.5)) @ Matrix.Rotation(lean, 4, "Y") @ Matrix.Rotation(rng.uniform(0, 1.5), 4, "Z")
        bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=5, radius1=r, radius2=r * 0.55, depth=h, matrix=M)
        fs = mb.new_faces_since(before)
        mb.paint(fs, lambda co: C.mix(hx("#b8502e"), hx("#e8a05a"), 0.5 + 0.5 * math.sin(co.z * 34.0)), smooth=False)
    rubble(K, rng, 9, 0.4, 0.66, col=hx("#c9744a"), size=0.07)
    grass(K, rng, 8, 0.66, col=hx("#9aa058"))

def meadow(K, rng, cols, n=150, rad=0.74):
    """A meadow in flower: drifts of one colour with a second through it, over long grass."""
    grass(K, rng, 26, rad, col=hx("#6f9a44"), size=1.3)
    for i in range(n):
        a, d = rng.random() * math.tau, rad * math.sqrt(rng.random())
        x, y = d * math.cos(a), d * math.sin(a) * 0.9
        c = cols[0] if rng.random() < 0.72 else cols[1]
        ball(K, "flower", x, y, Z0 + 0.03 + 0.02 * rng.random(), 0.026 + 0.012 * rng.random(), hx(c), rng, sz=0.6, jit=0.1, sub=1)

def mushrooms(K, rng, lo="#6e5038", hi="#c8aa82", role="paint", dot="#fff8ea"):
    """Giant capped mushrooms, spotted (brown and cream on the green land — fix-0730-tiles, Q-LPT-3 (b): not Aster's red;
    lit teal ones in the mist)."""
    for (x, y, h, r) in ((-0.08, 0.08, 0.5, 0.3), (0.3, -0.06, 0.32, 0.2), (-0.36, -0.14, 0.24, 0.16), (0.08, -0.3, 0.14, 0.11), (0.48, 0.2, 0.12, 0.09)):
        limb(K, "paint", (x, y, Z0), (x + 0.02, y, Z0 + h), r * 0.26, r * 0.18, hx("#f4ecd8"), seg=8)
        mb = K.mb(role)
        fs = C.blob(mb, x + 0.02, y, Z0 + h, r, rng, sub=2, sz=0.55, jit=0.06)
        mb.paint(fs, lambda co, zz=Z0 + h: C.mix(hx(lo), hx(hi), C.smooth01((co.z - zz) / (r * 0.5))))
        for k in range(7):
            a, d = rng.random() * math.tau, r * rng.uniform(0.2, 0.8)
            ball(K, "flower", x + 0.02 + d * math.cos(a), y + d * math.sin(a), Z0 + h + r * 0.5 * math.sqrt(max(0.0, 1 - (d / r) ** 2)), r * 0.11, hx(dot), rng, sz=0.5, jit=0.0, sub=1)
    grass(K, rng, 10, 0.6, col=hx("#5f8a3f"))

def berries(K, rng):
    """Berry thickets: round bushes heavy with red fruit."""
    for (x, y, s) in ((-0.2, 0.1, 5.6), (0.26, 0.04, 4.8), (0.0, -0.24, 4.2), (-0.44, -0.2, 3.2), (0.48, -0.26, 3.0)):
        C.bush(K.mb("bush"), x, y, Z0, s, rng, [hx("#2f7a3a"), hx("#3f8a3f")])
        for _ in range(int(5 * s)):
            a, d = rng.random() * math.tau, 0.04 * s * math.sqrt(rng.random())
            ball(K, "paint", x + d * math.cos(a), y + d * math.sin(a) * 0.9 - 0.01 * s, Z0 + 0.035 * s + rng.uniform(0, 0.03) * s, 0.018, hx("#e02a3a"), rng, jit=0.0, sub=1)
    grass(K, rng, 8, 0.62)

def lilies(K, rng):
    """Water lilies: broad pads, and pink flowers between them (on the water plane)."""
    for _ in range(13):
        a, d = rng.random() * math.tau, 0.62 * math.sqrt(rng.random())
        x, y, r = d * math.cos(a), d * math.sin(a) * 0.9, rng.uniform(0.1, 0.17)
        cyl(K, "glow", x, y, ZW + 0.002, r, 0.008, C.mul(hx("#3fa84a"), rng.uniform(0.8, 1.1)), seg=10)
    for _ in range(7):
        a, d = rng.random() * math.tau, 0.5 * math.sqrt(rng.random())
        x, y = d * math.cos(a), d * math.sin(a) * 0.9
        ball(K, "glow", x, y, ZW + 0.04, 0.06, hx("#ff7ab8"), rng, sz=0.6, jit=0.1, sub=2)
        ball(K, "glow", x, y, ZW + 0.075, 0.022, hx("#ffe36a"), rng, jit=0.0, sub=1)

def reef(K, rng):
    """Sea stacks: dark wet rocks standing out of the water, foam at their feet, a green cap."""
    pal = [hx("#4a5560"), hx("#5c6872"), hx("#3d4852")]
    for (x, y, h, r) in ((-0.1, 0.06, 0.62, 0.2), (0.24, -0.06, 0.4, 0.16), (-0.36, -0.14, 0.26, 0.13), (0.06, -0.3, 0.16, 0.11)):
        mb = K.mb("mrock"); before = set(mb.bm.faces)
        bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=6, radius1=r, radius2=r * 0.6, depth=h, matrix=Matrix.Translation((x, y, ZW + h * 0.5 - 0.02)) @ Matrix.Rotation(rng.uniform(0, 1), 4, "Z"))
        paint(mb, mb.new_faces_since(before), pal[rng.randrange(3)])
        lump(K, "foliage", x, y, ZW + h, r * 0.62, hx("#3f8a34"), hx("#8ac04a"), rng, sz=0.45, sub=1)
        for k in range(9):
            a = k * math.tau / 9
            ball(K, "flower", x + r * 1.08 * math.cos(a), y + r * 1.0 * math.sin(a), ZW + 0.006, 0.035, hx("#eef8f6"), rng, sz=0.3, jit=0.3, sub=1)


# ------------------------------------------------------------------ the bold set (owner 18:30 / 19:05): a camp, a stone ring, the biomes' own
NEUTRAL, NEUTRAL_D = hx("#2f7a3a"), hx("#f3ead2")   # the camp's banner: green and cream — no nation flies green

def tent(K, x, y, r, h, col, seg=4, rot=0.6):
    mb = K.mb("fabric"); before = set(mb.bm.faces)
    bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=0.0, depth=h, matrix=Matrix.Translation((x, y, Z0 + h / 2)) @ Matrix.Rotation(rot, 4, "Z"))
    paint(mb, mb.new_faces_since(before), col)
    cube(K, "paint", x + 0.02, y - r * 0.62, Z0, r * 0.42, 0.02, h * 0.42, hx("#2a2622"), rot=0.0)

def camp(K, rng):
    """A great camp of wayfarers: a striped pavilion, two tents, a fire, a tall green-and-cream banner (nobody's)."""
    # the pavilion: a drum of cloth under a striped cone
    cyl(K, "fabric", -0.12, 0.2, Z0, 0.3, 0.2, hx("#f3ead2"), seg=12)
    for i in range(12):
        a0 = i * math.tau / 12
        mb = K.mb("fabric"); before = set(mb.bm.faces)
        v = [mb.bm.verts.new(Vector(c)) for c in ((-0.12, 0.2, Z0 + 0.5), (-0.12 + 0.36 * math.cos(a0), 0.2 + 0.36 * math.sin(a0), Z0 + 0.2), (-0.12 + 0.36 * math.cos(a0 + math.tau / 12), 0.2 + 0.36 * math.sin(a0 + math.tau / 12), Z0 + 0.2))]
        mb.bm.faces.new(v)
        paint(mb, mb.new_faces_since(before), hx("#c7402e") if i % 2 == 0 else hx("#f3ead2"))
    cube(K, "paint", -0.12, -0.105, Z0, 0.14, 0.02, 0.16, hx("#2a2622"))
    cyl(K, "metal", -0.12, 0.2, Z0 + 0.5, 0.02, 0.07, hx("#e0b84e"), seg=6, r2=0.0)
    tent(K, 0.42, 0.16, 0.24, 0.34, hx("#e6c88a"))
    tent(K, -0.5, -0.14, 0.2, 0.28, hx("#d9a85c"), rot=0.2)
    # the fire in front
    for i in range(8):
        a = i * math.tau / 8
        C.rock(K.mb("rock"), 0.22 + 0.1 * math.cos(a), -0.3 + 0.09 * math.sin(a), Z0 + 0.02, 0.04, rng, C.PAL["rock"], flat=0.8)
    for (z, r, col) in ((0.08, 0.08, "#ff5a14"), (0.16, 0.065, "#ff8a1c"), (0.24, 0.045, "#ffd23a")):
        ball(K, "lamp", 0.22, -0.3, Z0 + z, r, hx(col), rng, sz=1.5, jit=0.25, sub=2)
    # the banner: a tall pole, a long cloth of two colours
    cyl(K, "wood", 0.1, -0.02, Z0, 0.018, 1.0, WOOD_D, seg=6)
    cyl(K, "metal", 0.1, -0.02, Z0 + 1.0, 0.03, 0.04, hx("#e0b84e"), seg=6, r2=0.0)
    for i, col in enumerate((NEUTRAL, NEUTRAL_D, NEUTRAL)):
        cube(K, "fabric", 0.1 + 0.15, -0.02 - 0.01 * i, Z0 + 0.86 - 0.115 * i, 0.3 - 0.03 * i, 0.012, 0.11, col, rot=-0.08 * i)
    for (x, y) in ((-0.3, -0.36), (-0.18, -0.4), (0.5, -0.2)):
        cube(K, "wood", x, y, Z0, 0.09, 0.08, 0.07, WOOD, rot=rng.uniform(0, 1))
    grass(K, rng, 8, 0.72)

def stones(K, rng):
    """A ring of great standing stones, two pairs still carrying their lintels; moss, and blue flowers inside."""
    cols = [hx("#8a93a0"), hx("#9aa2ac"), hx("#7c8592")]
    tops = []
    for i in range(8):
        a = math.radians(22.5 + 45 * i)
        x, y = 0.52 * math.cos(a), 0.48 * math.sin(a)
        h = rng.uniform(0.5, 0.62) if i not in (2,) else 0.24
        mb = K.mb("mrock"); before = set(mb.bm.faces)
        bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.12, radius2=0.09, depth=h, matrix=Matrix.Translation((x, y, Z0 + h / 2)) @ Matrix.Rotation(a + 0.78, 4, "Z"))
        paint(mb, mb.new_faces_since(before), cols[i % 3])
        tops.append((x, y, h))
        lump(K, "foliage", x, y - 0.02, Z0 + h, 0.07, hx("#4f8a3a"), hx("#9ad04a"), rng, sz=0.4, sub=1)
    for i in (4, 6):
        (x0, y0, h0), (x1, y1, h1) = tops[i], tops[i + 1]
        hh = max(h0, h1) + 0.05
        limb(K, "mrock", (x0, y0, Z0 + hh), (x1, y1, Z0 + hh), 0.075, 0.075, cols[1], seg=4)
    cyl(K, "mrock", 0, 0, Z0, 0.16, 0.1, cols[2], seg=6)
    for _ in range(40):
        a, d = rng.random() * math.tau, rng.uniform(0.2, 0.42)
        ball(K, "flower", d * math.cos(a), d * math.sin(a) * 0.9, Z0 + 0.03, 0.022, hx("#5a8cff"), rng, sz=0.6, jit=0.1, sub=1)
    grass(K, rng, 10, 0.7)

def cactus(K, rng):
    """Sand country: tall saguaros in flower over red rocks."""
    g1, g2 = hx("#2f8a4a"), hx("#5fbf5a")
    for (x, y, h, r) in ((-0.05, 0.05, 1.0, 0.085), (0.34, -0.06, 0.66, 0.07), (-0.38, -0.12, 0.5, 0.06)):
        limb(K, "paint", (x, y, Z0), (x, y, Z0 + h), r, r * 0.9, g1, seg=8)
        ball(K, "paint", x, y, Z0 + h, r * 0.92, g2, rng, jit=0.0, sub=2)
        ball(K, "flower", x, y, Z0 + h + r * 0.8, r * 0.5, hx("#ff5a8a"), rng, sz=0.6, jit=0.1, sub=1)
        for sx, zf in ((1, 0.45), (-1, 0.6)):
            ax = x + sx * r * 2.6
            limb(K, "paint", (x, y, Z0 + h * zf), (ax, y, Z0 + h * zf), r * 0.7, r * 0.7, g1, seg=7)
            limb(K, "paint", (ax, y, Z0 + h * zf), (ax, y, Z0 + h * (zf + 0.28)), r * 0.7, r * 0.6, g2, seg=7)
            ball(K, "flower", ax, y, Z0 + h * (zf + 0.28) + r * 0.5, r * 0.4, hx("#ff5a8a"), rng, sz=0.6, jit=0.1, sub=1)
    for _ in range(7):
        a, d = rng.random() * math.tau, rng.uniform(0.3, 0.62)
        C.rock(K.mb("mrock"), d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.03, rng.uniform(0.06, 0.11), rng, [hx("#c9744a"), hx("#e09a62")])

def palms(K, rng):
    """Sand country: an oasis — three palms leaning over a blue pool."""
    cyl(K, "glow", 0.1, -0.16, Z0 + 0.002, 0.4, 0.008, hx("#2fb8d8"), seg=16)
    cyl(K, "paint", 0.1, -0.16, Z0, 0.46, 0.006, hx("#e8d8a0"), seg=16)
    for (x, y, h, lean) in ((-0.22, 0.14, 1.0, -0.2), (0.3, 0.2, 0.84, 0.22), (-0.46, -0.1, 0.62, -0.26)):
        prev = (x, y, Z0)
        for k in range(1, 7):
            t = k / 6
            q = (x + lean * t * t, y, Z0 + h * t)
            limb(K, "bark", prev, q, 0.04 - 0.012 * t, 0.04 - 0.012 * (t + 1 / 6), hx("#9a7448") if k % 2 else hx("#7d5c38"), seg=7)
            prev = q
        for k in range(9):
            a = k * math.tau / 9
            tip = (prev[0] + 0.34 * math.cos(a), prev[1] + 0.3 * math.sin(a), prev[2] - 0.14)
            mid = (prev[0] + 0.2 * math.cos(a), prev[1] + 0.18 * math.sin(a), prev[2] + 0.06)
            limb(K, "foliage", prev, mid, 0.035, 0.05, hx("#3f9a3a"), seg=4)
            limb(K, "foliage", mid, tip, 0.05, 0.008, hx("#7ccf4a"), seg=4)
        for k in range(3):
            ball(K, "paint", prev[0] + 0.04 * math.cos(k * 2.1), prev[1] + 0.04 * math.sin(k * 2.1), prev[2] - 0.05, 0.035, hx("#b8641c"), rng, jit=0.0, sub=1)
    grass(K, rng, 10, 0.5, col=hx("#7cb84a"))

def snowpines(K, rng):
    """Snow country: tall firs under snow, a drift at their feet."""
    for _ in range(9):
        a, d = rng.random() * math.tau, rng.uniform(0.0, 0.5)
        ball(K, "snow", d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.01, rng.uniform(0.12, 0.2), hx("#f4f8fb"), rng, sz=0.3, jit=0.2, sub=2)
    for (x, y, s) in ((-0.04, 0.1, 1.0), (0.36, -0.04, 0.72), (-0.4, -0.1, 0.62)):
        cyl(K, "bark", x, y, Z0, 0.035 * s, 0.2 * s, hx("#5a4332"), seg=6)
        for t in range(5):
            z = Z0 + (0.16 + 0.2 * t) * s
            r = (0.34 - 0.055 * t) * s
            cyl(K, "conifer", x, y, z, r, 0.3 * s, hx("#1f5a48") if t % 2 else hx("#2a6a54"), seg=9, r2=r * 0.12)
            cyl(K, "snow", x, y, z + 0.1 * s, r * 0.66, 0.2 * s, hx("#f7fbff"), seg=9, r2=r * 0.1)

def obsidian(K, rng):
    """Ash country: black glass spikes over a crack of fire."""
    cyl(K, "lamp", 0, -0.04, Z0 + 0.002, 0.36, 0.01, hx("#ff5a14"), seg=9)
    for _ in range(9):
        a, d = rng.random() * math.tau, rng.uniform(0.26, 0.5)
        C.rock(K.mb("mrock"), d * math.cos(a), d * math.sin(a) * 0.85 - 0.04, Z0 + 0.03, rng.uniform(0.1, 0.16), rng, [hx("#2a2428"), hx("#3a3238")], flat=0.6)
    lo, hi = hx("#15101c"), hx("#6a4a9a")
    for (x, y, h, lean, r) in ((0.0, 0.04, 1.05, 0.04, 0.12), (-0.22, 0.0, 0.7, -0.24, 0.1), (0.24, 0.02, 0.62, 0.3, 0.09), (-0.06, -0.2, 0.44, -0.1, 0.08), (0.16, -0.22, 0.34, 0.24, 0.07), (-0.38, -0.12, 0.3, -0.36, 0.06), (0.4, -0.1, 0.26, 0.36, 0.055)):
        mb = K.mb("metal"); before = set(mb.bm.faces)
        a, b = Vector((x, y, Z0)), Vector((x + lean * h, y, Z0 + h)); d = b - a
        bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=5, radius1=r, radius2=0.0, depth=d.length, matrix=Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
        fs = mb.new_faces_since(before)
        mb.paint(fs, lambda co, a=a, L=d.length: C.mix(lo, hi, C.smooth01((co - a).length / L)), smooth=False)
    for _ in range(12):
        a, d = rng.random() * math.tau, rng.uniform(0.05, 0.34)
        ball(K, "lamp", d * math.cos(a), d * math.sin(a) * 0.85 - 0.04, Z0 + 0.02, 0.03, hx("#ffb02a"), rng, sz=0.5, jit=0.2, sub=1)


# ------------------------------------------------------------------ expansion 20:10 (owner 19:59 "タイル、上のデザイン、演出。増やしていこう")
def rot_cube(K, role, c, size, col, rx=0.0, ry=0.0, rz=0.0):
    mb = K.mb(role); before = set(mb.bm.faces)
    M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rx, 4, "X") @ Matrix.Diagonal((size[0], size[1], size[2], 1))
    bmesh.ops.create_cube(mb.bm, size=1.0, matrix=M)
    paint(mb, mb.new_faces_since(before), col)

def statue(K, rng):
    """An ancient colossus of green bronze on a stone plinth, a gilded blade raised."""
    br, br2 = hx("#2fa890"), hx("#57d0b4")
    cube(K, "masonry", 0, 0, Z0, 0.5, 0.42, 0.14, STONE_D); cube(K, "masonry", 0, 0, Z0 + 0.14, 0.4, 0.34, 0.1, STONE_L)
    for sx in (-1, 1):
        cube(K, "metal", sx * 0.08, 0, Z0 + 0.24, 0.1, 0.12, 0.34, br)
    cube(K, "metal", 0, 0, Z0 + 0.58, 0.3, 0.16, 0.3, br2)
    cube(K, "metal", 0, -0.01, Z0 + 0.5, 0.34, 0.18, 0.1, br)
    ball(K, "metal", 0, 0, Z0 + 0.98, 0.1, br2, rng, jit=0.0, sub=2)
    cyl(K, "metal", 0, 0, Z0 + 1.05, 0.11, 0.07, hx("#e0b84e"), seg=8, r2=0.02)
    limb(K, "metal", (0.16, 0, Z0 + 0.84), (0.34, 0, Z0 + 1.06), 0.05, 0.04, br, seg=6)
    limb(K, "metal", (0.34, 0, Z0 + 1.04), (0.38, 0, Z0 + 1.5), 0.022, 0.006, hx("#f0c84e"), seg=4)
    limb(K, "metal", (-0.16, 0, Z0 + 0.84), (-0.28, -0.08, Z0 + 0.56), 0.05, 0.04, br, seg=6)
    ball(K, "metal", -0.3, -0.12, Z0 + 0.52, 0.13, hx("#e0b84e"), rng, sz=0.3, jit=0.0, sub=2)
    ivy(K, rng, [(-0.2, -0.2, Z0 + 0.1 + 0.08 * i, 0.07) for i in range(3)])
    rubble(K, rng, 6, 0.4, 0.62); grass(K, rng, 8, 0.66)

def windmill(K, rng):
    """A windmill past its work: a white tapered tower, a red cap, four sails — two torn."""
    cyl(K, "masonry", 0, 0.04, Z0, 0.3, 0.78, hx("#f1ead8"), seg=10, r2=0.2)
    cyl(K, "paint", 0, 0.04, Z0 + 0.78, 0.24, 0.24, hx("#c7402e"), seg=10, r2=0.02)
    cube(K, "paint", 0, -0.25, Z0, 0.12, 0.02, 0.2, hx("#5a3e26")); cube(K, "paint", 0.02, -0.215, Z0 + 0.45, 0.07, 0.02, 0.09, hx("#2a2622"))
    hub = (0, -0.2, Z0 + 0.84)
    for k, torn in enumerate((False, True, False, True)):
        a = 0.5 + k * math.pi / 2
        L = 0.62 if not torn else 0.4
        tip = (hub[0] + L * math.cos(a), hub[1], hub[2] + L * math.sin(a))
        limb(K, "wood", hub, tip, 0.018, 0.012, WOOD_D, seg=5)
        if not torn:
            mid = (hub[0] + 0.36 * math.cos(a) - 0.07 * math.sin(a), hub[1] - 0.01, hub[2] + 0.36 * math.sin(a) + 0.07 * math.cos(a))
            rot_cube(K, "fabric", mid, (0.44, 0.012, 0.15), hx("#f3ead2"), ry=-a)
        else:
            mid = (hub[0] + 0.2 * math.cos(a) - 0.05 * math.sin(a), hub[1] - 0.01, hub[2] + 0.2 * math.sin(a) + 0.05 * math.cos(a))
            rot_cube(K, "fabric", mid, (0.16, 0.012, 0.1), hx("#d8ccb0"), ry=-a)
    ball(K, "metal", hub[0], hub[1], hub[2], 0.04, hx("#3b3329"), rng, jit=0.0)
    for _ in range(5):
        a, d = rng.random() * math.tau, rng.uniform(0.42, 0.6)
        ball(K, "fabric", d * math.cos(a), d * math.sin(a) * 0.8, Z0 + 0.04, 0.06, hx("#e6c88a"), rng, sz=0.9)
    grass(K, rng, 10, 0.68, col=hx("#b8a84a"))

def obelisk(K, rng):
    """A sandstone needle banded in blue, its tip gilded, on a stepped foot."""
    cube(K, "masonry", 0, 0, Z0, 0.56, 0.5, 0.07, hx("#c9a86a")); cube(K, "masonry", 0, 0, Z0 + 0.07, 0.4, 0.36, 0.07, hx("#e2c88a"))
    mb = K.mb("masonry"); before = set(mb.bm.faces)
    bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.17, radius2=0.09, depth=1.1, matrix=Matrix.Translation((0, 0, Z0 + 0.69)) @ Matrix.Rotation(0.785, 4, "Z"))
    fs = mb.new_faces_since(before)
    mb.paint(fs, lambda co: hx("#2f6fd0") if int((co.z - Z0) * 9) % 3 == 0 else hx("#ecd49a"), smooth=False)
    cyl(K, "metal", 0, 0, Z0 + 1.24, 0.125, 0.17, hx("#f0c84e"), seg=4, r2=0.0)
    for sx in (-1, 1):
        cube(K, "masonry", sx * 0.4, -0.3, Z0, 0.12, 0.12, 0.22, hx("#e2c88a")); ball(K, "paint", sx * 0.4, -0.3, Z0 + 0.27, 0.07, hx("#2f6fd0"), rng, jit=0.0)
    rubble(K, rng, 5, 0.45, 0.66, col=hx("#d8b878"))

def shipwreck(K, rng):
    """A wreck on the shoals: the ribs of a hull, a leaning mast, a torn red-striped sail (on the water plane)."""
    z = ZW
    limb(K, "wood", (-0.56, 0.0, z + 0.06), (0.5, 0.0, z + 0.12), 0.05, 0.04, WOOD_D, seg=6)
    for i in range(8):
        x = -0.48 + i * 0.13
        h = 0.3 + 0.1 * math.sin(i * 0.5)
        for sy in (-1, 1):
            if sy == 1 and i in (5, 6): continue
            limb(K, "wood", (x, 0, z + 0.06), (x, sy * 0.22, z + h), 0.022, 0.014, WOOD if i % 2 else hx("#a07850"), seg=5)
    for (x0, x1, y, zz) in ((-0.5, 0.1, -0.2, 0.2), (-0.5, 0.34, -0.21, 0.3), (-0.36, 0.5, 0.2, 0.24)):
        limb(K, "wood", (x0, y, z + zz), (x1, y, z + zz + 0.04), 0.02, 0.02, hx("#8a6440"), seg=4)
    limb(K, "wood", (-0.1, 0, z + 0.08), (0.12, 0.04, z + 1.0), 0.035, 0.02, WOOD_D, seg=6)
    limb(K, "wood", (-0.2, 0.03, z + 0.78), (0.4, 0.03, z + 0.72), 0.016, 0.016, WOOD_D, seg=5)
    for i in range(4):
        rot_cube(K, "fabric", (-0.08 + 0.13 * i, 0.03, z + 0.56 - 0.02 * i), (0.12, 0.012, 0.3 - 0.05 * i), hx("#c7402e") if i % 2 == 0 else hx("#f3ead2"), ry=0.1)
    for _ in range(14):
        a, d = rng.random() * math.tau, rng.uniform(0.3, 0.62)
        ball(K, "flower", d * math.cos(a), d * math.sin(a) * 0.6, z + 0.006, 0.04, hx("#eef8f6"), rng, sz=0.3, jit=0.3, sub=1)
    for (x, y) in ((0.5, -0.24), (-0.6, 0.2)):
        C.rock(K.mb("mrock"), x, y, z + 0.03, 0.1, rng, [hx("#4a5560"), hx("#5c6872")])

def icespires(K, rng):
    """Snow country: a crown of pale ice needles on a drift."""
    for _ in range(8):
        a, d = rng.random() * math.tau, rng.uniform(0.0, 0.5)
        ball(K, "snow", d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.01, rng.uniform(0.14, 0.22), hx("#f4f8fb"), rng, sz=0.3, jit=0.2, sub=2)
    lo, hi = hx("#6fc8f0"), hx("#f0fcff")
    spire(K, (0, 0.04, Z0), (0.02, 0.04, Z0 + 1.3), 0.11, lo, hi)
    for (x, y, h, lean, r) in ((-0.24, 0.02, 0.9, -0.14, 0.09), (0.24, 0.0, 0.8, 0.16, 0.085), (-0.08, -0.2, 0.56, -0.06, 0.075), (0.14, -0.22, 0.44, 0.1, 0.065), (-0.42, -0.1, 0.4, -0.26, 0.06), (0.42, -0.12, 0.34, 0.26, 0.055), (0.04, 0.26, 0.66, 0.02, 0.07)):
        spire(K, (x, y, Z0), (x + lean * h, y, Z0 + h), r, lo, hi)

def lavaarch(K, rng):
    """Ash country: an arch of black rock over a pool of fire, fire running down it."""
    dark = [hx("#2f2a29"), hx("#3d3532"), hx("#4c423c")]
    cyl(K, "lamp", 0, -0.06, Z0 + 0.002, 0.34, 0.012, hx("#ff5a14"), seg=10); cyl(K, "lamp", 0, -0.06, Z0 + 0.014, 0.2, 0.006, hx("#ffd24a"), seg=8)
    for i in range(13):
        a = math.pi * i / 12
        x, zz = 0.42 * math.cos(a), 0.7 * math.sin(a)
        C.rock(K.mb("mrock"), x, 0.04, Z0 + 0.1 + zz, 0.19 - 0.05 * math.sin(a), rng, dark, flat=0.95)
        if i in (3, 6, 9):
            for k in range(5):
                ball(K, "lamp", x * (1 - 0.04 * k), -0.1, Z0 + 0.1 + zz - 0.1 * k, 0.04 - 0.004 * k, hx("#ff7a1c") if k % 2 else hx("#ffb02a"), rng, sz=1.2, jit=0.2, sub=1)
    for _ in range(8):
        a, d = rng.random() * math.tau, rng.uniform(0.5, 0.7)
        C.rock(K.mb("mrock"), d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.03, rng.uniform(0.06, 0.1), rng, dark)

def geode(K, rng):
    """A great stone egg split open: grey rind, a heart of violet and rose crystal."""
    rind = [hx("#7c7870"), hx("#8f8a80")]
    for sx in (-1, 1):
        mb = K.mb("rock")
        fs = C.blob(mb, sx * 0.3, 0.02, Z0 + 0.3, 0.36, rng, sub=2, sx=0.62, sz=1.0, jit=0.12)
        mb.paint(fs, lambda co: rind[0] if co.z < Z0 + 0.3 else rind[1], smooth=False)
    cyl(K, "glow", 0, 0.02, Z0 + 0.004, 0.3, 0.02, hx("#b04af0"), seg=10)
    lo, hi = hx("#a02ae0"), hx("#ffb0f0")
    for (x, y, h, lean, r) in ((0, 0.04, 0.8, 0.0, 0.085), (-0.12, 0.0, 0.56, -0.2, 0.07), (0.12, 0.0, 0.6, 0.2, 0.07), (-0.04, -0.14, 0.4, -0.08, 0.06), (0.07, -0.16, 0.34, 0.12, 0.055), (-0.18, -0.1, 0.3, -0.4, 0.05), (0.2, -0.1, 0.28, 0.4, 0.05)):
        spire(K, (x, y, Z0), (x + lean * h, y, Z0 + h), r, lo, hi)
    rubble(K, rng, 7, 0.5, 0.68, col=hx("#8f8a80"))

def bazaar(K, rng):
    """A caravan market: three stalls under green, gold and cream awnings, lanterns, baskets of fruit."""
    for (x, y, col) in ((-0.36, 0.14, "#2f8a4a"), (0.02, 0.22, "#e0a82e"), (0.4, 0.1, "#f3ead2")):
        for sx in (-1, 1):
            for sy in (-1, 1):
                cyl(K, "wood", x + sx * 0.14, y + sy * 0.1, Z0, 0.012, 0.36, WOOD_D, seg=5)
        for i in range(4):
            rot_cube(K, "fabric", (x - 0.12 + 0.08 * i, y, Z0 + 0.4), (0.08, 0.3, 0.012), hx(col) if i % 2 == 0 else hx("#f8f2e0"), rx=-0.35)
        cube(K, "wood", x, y, Z0, 0.26, 0.14, 0.12, WOOD)
        for k in range(5):
            ball(K, "paint", x - 0.09 + 0.045 * k, y - 0.03, Z0 + 0.14, 0.03, hx(("#e63a2e", "#f08a2c", "#f6cf3a", "#7ccf4a", "#a66cf0")[k]), rng, jit=0.0, sub=1)
    cyl(K, "wood", 0.0, -0.2, Z0, 0.016, 0.9, WOOD_D, seg=6)
    for i, col in enumerate((NEUTRAL, hx("#e0a82e"), NEUTRAL)):
        cube(K, "fabric", 0.14, -0.2 - 0.01 * i, Z0 + 0.76 - 0.1 * i, 0.28 - 0.04 * i, 0.012, 0.1, col)
    for (x, y) in ((-0.2, -0.26), (0.3, -0.3), (-0.5, -0.2)):
        cyl(K, "wood", x, y, Z0, 0.06, 0.07, hx("#b8864a"), seg=8); ball(K, "lamp", x, y, Z0 + 0.1, 0.03, hx("#ffd27a"), rng, jit=0.0)
    grass(K, rng, 6, 0.7)

def totem(K, rng):
    """A tall carved pole in painted bands — black, white, green, ochre — wings at its head."""
    bands = ["#2a2622", "#f3ead2", "#2f8a4a", "#d98a2c", "#2a2622", "#f3ead2", "#2f8a4a"]
    z = Z0
    for i, c in enumerate(bands):
        r = 0.13 - 0.006 * i
        cyl(K, "paint", 0, 0, z, r, 0.18, hx(c), seg=8, r2=r * 0.92)
        if i % 2 == 1:
            for sx in (-1, 1):
                ball(K, "paint", sx * r * 0.5, -r * 0.8, z + 0.1, 0.03, hx("#2a2622"), rng, jit=0.0, sub=1)
            cube(K, "paint", 0, -r * 0.95, z + 0.02, 0.07, 0.03, 0.04, hx("#d98a2c"))
        z += 0.18
    for sx in (-1, 1):
        rot_cube(K, "paint", (sx * 0.26, 0, z - 0.18), (0.4, 0.03, 0.14), hx("#d98a2c"), ry=sx * 0.35)
        rot_cube(K, "paint", (sx * 0.3, -0.005, z - 0.26), (0.3, 0.03, 0.06), hx("#2f8a4a"), ry=sx * 0.35)
    cyl(K, "paint", 0, 0, z, 0.08, 0.14, hx("#2a2622"), seg=6, r2=0.0)
    for i in range(7):
        a = i * math.tau / 7
        C.rock(K.mb("rock"), 0.36 * math.cos(a), 0.32 * math.sin(a), Z0 + 0.03, 0.07, rng, C.PAL["rock"], flat=0.8)
    grass(K, rng, 8, 0.62)

def dragonbones(K, rng):
    """The bones of something vast: a horned skull as big as a hut, a spine arching away behind it."""
    for (bx, by, bz, br_, bs) in ((0.14, -0.22, 0.2, 0.26, 0.75), (0.38, -0.38, 0.12, 0.16, 0.6)):
        mb = K.mb("paint")
        paint(mb, C.blob(mb, bx, by, Z0 + bz, br_, rng, sub=2, sx=1.25, sz=bs, jit=0.1), BONE)
    for sx in (-1, 1):
        ball(K, "paint", 0.2 + sx * 0.1, -0.4, Z0 + 0.25, 0.05, hx("#1f1a18"), rng, jit=0.0, sub=1)
        limb(K, "paint", (0.06 + sx * 0.16, -0.12, Z0 + 0.36), (-0.06 + sx * 0.4, 0.02, Z0 + 0.74), 0.06, 0.01, hx("#d8c9a0"), seg=6)
    for k in range(5):
        cyl(K, "paint", 0.3 + 0.045 * k, -0.5 + 0.0 * k, Z0, 0.014, 0.08, BONE, seg=4, r2=0.0)
    prev = (0.0, 0.0, Z0 + 0.3)
    for k in range(1, 10):
        t = k / 9
        q = (-0.6 * t, 0.36 * t, Z0 + 0.3 + 0.5 * math.sin(t * math.pi) * (1 - 0.3 * t))
        limb(K, "paint", prev, q, 0.05 - 0.03 * t, 0.05 - 0.03 * (t + 0.1), BONE, seg=6)
        if k % 2 == 0 and k < 8:
            for sy in (-1, 1):
                limb(K, "paint", q, (q[0] + sy * 0.16, q[1] + sy * 0.2, Z0), 0.022, 0.008, C.mul(BONE, 0.94), seg=5)
        prev = q
    grass(K, rng, 6, 0.66, col=hx("#8a9a58"))

def waterfall(K, rng):
    """A cliff of grey rock with a bright fall coming down its face into a blue pool."""
    pal = [hx("#7c8088"), hx("#8f949c"), hx("#6a6e78")]
    for (x, y, h, r) in ((-0.26, 0.22, 0.86, 0.26), (0.02, 0.26, 1.0, 0.28), (0.3, 0.2, 0.78, 0.25), (-0.44, 0.06, 0.46, 0.2), (0.48, 0.04, 0.4, 0.18)):
        mb = K.mb("mrock"); before = set(mb.bm.faces)
        bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=6, radius1=r, radius2=r * 0.7, depth=h, matrix=Matrix.Translation((x, y, Z0 + h / 2)) @ Matrix.Rotation(rng.uniform(0, 1), 4, "Z"))
        paint(mb, mb.new_faces_since(before), pal[rng.randrange(3)])
        lump(K, "foliage", x, y, Z0 + h, r * 0.6, hx("#3f8a34"), hx("#8ac04a"), rng, sz=0.4, sub=1)
    rot_cube(K, "glow", (0.02, -0.02, Z0 + 0.5), (0.2, 0.03, 1.0), hx("#bfeeff"), rx=0.0)
    rot_cube(K, "glow", (0.02, -0.04, Z0 + 0.5), (0.1, 0.03, 1.0), hx("#ffffff"))
    cyl(K, "glow", 0.02, -0.26, Z0 + 0.002, 0.32, 0.012, hx("#2fb8e8"), seg=14)
    cyl(K, "glow", 0.02, -0.12, Z0 + 0.012, 0.14, 0.02, hx("#f0fcff"), seg=10)
    for i in range(8):
        a = math.pi + i * math.pi / 7
        C.rock(K.mb("rock"), 0.02 + 0.36 * math.cos(a), -0.26 + 0.3 * math.sin(a), Z0 + 0.03, 0.07, rng, C.PAL["rock"], flat=0.8)

def shroomring(K, rng):
    """A fairy ring: nine pale-blue mushrooms round a lit hollow (fix-0730-tiles, Q-LPT-3 (b): not Dunmar's purple)."""
    cyl(K, "glow", 0, 0, Z0 + 0.002, 0.22, 0.008, hx("#b8ffd8"), seg=12)
    for i in range(9):
        a = i * math.tau / 9
        x, y = 0.44 * math.cos(a), 0.4 * math.sin(a)
        h, r = (0.4, 0.2) if i % 3 == 0 else (0.26, 0.14)
        limb(K, "paint", (x, y, Z0), (x, y, Z0 + h), r * 0.25, r * 0.18, hx("#f4ecd8"), seg=7)
        mb = K.mb("paint")
        fs = C.blob(mb, x, y, Z0 + h, r, rng, sub=2, sz=0.55, jit=0.06)
        mb.paint(fs, lambda co, zz=Z0 + h, r=r: C.mix(hx("#6f8fb4"), hx("#b4cce4"), C.smooth01((co.z - zz) / (r * 0.5))))
        for k in range(4):
            aa, d = rng.random() * math.tau, r * rng.uniform(0.2, 0.7)
            ball(K, "flower", x + d * math.cos(aa), y + d * math.sin(aa), Z0 + h + r * 0.5 * math.sqrt(max(0.0, 1 - (d / r) ** 2)), r * 0.12, hx("#fff8ea"), rng, sz=0.5, jit=0.0, sub=1)
    grass(K, rng, 8, 0.3, col=hx("#5f8a3f"))

def aqueduct(K, rng):
    """Three arches of an old aqueduct, the fourth fallen; water still lying in its channel."""
    for i, x in enumerate((-0.54, -0.18, 0.18, 0.54)):
        h = 0.62 if i < 3 else 0.3
        cube(K, "masonry", x, 0.04, Z0, 0.12, 0.2, h, C.mul(STONE_L, 0.9 + 0.1 * rng.random()))
    for i in range(2):
        cx = -0.36 + 0.36 * i
        for k in range(7):
            a = math.pi * k / 6
            rot_cube(K, "masonry", (cx + 0.14 * math.cos(a), 0.04, Z0 + 0.6 + 0.12 * math.sin(a)), (0.08, 0.2, 0.07), C.mul(STONE, 0.9 + 0.12 * rng.random()), ry=-(a - math.pi / 2))
    cube(K, "masonry", -0.18, 0.04, Z0 + 0.76, 0.86, 0.22, 0.08, STONE_L)
    cube(K, "glow", -0.18, 0.04, Z0 + 0.84, 0.82, 0.1, 0.012, hx("#3fc8e8"))
    for (x, y, r) in ((0.42, -0.2, 0.4), (0.6, -0.1, 1.3), (0.34, -0.3, 2.2), (0.5, -0.32, 0.2)):
        cube(K, "masonry", x, y, Z0, 0.13, 0.1, 0.08, C.mul(STONE_L, 0.9), rot=r)
    ivy(K, rng, [(-0.54, -0.07, Z0 + 0.12 + 0.1 * i, 0.07) for i in range(4)] + [(0.18, -0.07, Z0 + 0.5, 0.07)])
    grass(K, rng, 10, 0.68)

def sunflowers(K, rng):
    """Sunflowers taller than a rider, their faces to the light."""
    for _ in range(15):
        a, d = rng.random() * math.tau, 0.56 * math.sqrt(rng.random())
        x, y, h = d * math.cos(a), d * math.sin(a) * 0.85, rng.uniform(0.5, 0.86)
        limb(K, "foliage", (x, y, Z0), (x, y, Z0 + h), 0.016, 0.012, hx("#3f8a34"), seg=5)
        for k in (0.3, 0.55):
            ball(K, "foliage", x + 0.05, y, Z0 + h * k, 0.05, hx("#4fa03a"), rng, sz=0.35, jit=0.1, sub=1)
        mb = K.mb("paint"); before = set(mb.bm.faces)
        M = Matrix.Translation((x, y - 0.02, Z0 + h)) @ Matrix.Rotation(1.15, 4, "X")
        bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=10, radius1=0.11, radius2=0.11, depth=0.02, matrix=M)
        paint(mb, mb.new_faces_since(before), hx("#f8c81c"))
        before = set(mb.bm.faces)
        bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.05, radius2=0.05, depth=0.03, matrix=Matrix.Translation((x, y - 0.03, Z0 + h - 0.004)) @ Matrix.Rotation(1.15, 4, "X"))
        paint(mb, mb.new_faces_since(before), hx("#5a3418"))
    grass(K, rng, 8, 0.6)

def bamboo(K, rng):
    """A stand of bamboo: bright jointed canes, leaves at their heads."""
    for _ in range(16):
        a, d = rng.random() * math.tau, 0.42 * math.sqrt(rng.random())
        x, y, h, lean = d * math.cos(a), d * math.sin(a) * 0.85, rng.uniform(0.8, 1.3), rng.uniform(-0.08, 0.08)
        n = 6
        for k in range(n):
            limb(K, "paint", (x + lean * k / n, y, Z0 + h * k / n), (x + lean * (k + 1) / n, y, Z0 + h * (k + 1) / n - 0.012), 0.022, 0.02, hx("#7ccf3a") if k % 2 else hx("#a8e04a"), seg=6)
        for k in range(4):
            aa = rng.random() * math.tau
            limb(K, "foliage", (x + lean, y, Z0 + h - 0.06 * k), (x + lean + 0.16 * math.cos(aa), y + 0.14 * math.sin(aa), Z0 + h - 0.06 * k - 0.06), 0.035, 0.004, hx("#3fa03a"), seg=4)
    grass(K, rng, 8, 0.5, col=hx("#6fae3c"))

def hotspring(K, rng):
    """A hot spring: a turquoise pool in terraces of white and orange stone."""
    for (r, zz, col) in ((0.62, 0.0, "#e8a05a"), (0.52, 0.04, "#f4e8d0"), (0.42, 0.08, "#f0b86a")):
        cyl(K, "masonry", 0, 0, Z0 + zz, r, 0.05, hx(col), seg=14)
    cyl(K, "glow", 0, 0, Z0 + 0.13, 0.36, 0.01, hx("#2fe0d0"), seg=14); cyl(K, "glow", 0.04, 0.02, Z0 + 0.14, 0.18, 0.006, hx("#b0fff4"), seg=10)
    for (x, y, r) in ((-0.46, -0.3, 0.2), (0.5, -0.24, 0.16)):
        cyl(K, "masonry", x, y, Z0, r, 0.04, hx("#f4e8d0"), seg=10); cyl(K, "glow", x, y, Z0 + 0.04, r * 0.8, 0.008, hx("#5fe8dc"), seg=10)
    for (x, y, r, h) in ((-0.2, 0.34, 0.16, 0.4), (0.12, 0.4, 0.14, 0.3), (0.38, 0.3, 0.12, 0.22)):
        C.rock(K.mb("mrock"), x, y, Z0 + h * 0.5, r, rng, [hx("#c9744a"), hx("#e09a62")], flat=h / r / 2)
    for k in range(5):
        ball(K, "snow", -0.04 + 0.03 * k, 0.04, Z0 + 0.3 + 0.14 * k, 0.07 + 0.02 * k, hx("#ffffff"), rng, sz=0.8, jit=0.3, sub=1)

def pumpkins(K, rng):
    """A patch of great orange pumpkins among their vines."""
    for (x, y, r) in ((-0.1, 0.06, 0.26), (0.3, -0.06, 0.2), (-0.4, -0.12, 0.17), (0.08, -0.32, 0.14), (0.5, 0.2, 0.13), (-0.3, 0.3, 0.12)):
        mb = K.mb("paint")
        for k in range(6):
            a = k * math.tau / 6
            fs = C.blob(mb, x + r * 0.3 * math.cos(a), y + r * 0.3 * math.sin(a), Z0 + r * 0.6, r * 0.75, rng, sub=2, sz=0.8, jit=0.04)
            mb.paint(fs, lambda co, zz=Z0: C.mix(hx("#d9621c"), hx("#ff9a2a"), C.smooth01((co.z - zz) / (r * 1.1))))
        cyl(K, "foliage", x, y, Z0 + r * 1.15, 0.03, 0.08, hx("#3f8a34"), seg=5)
    for _ in range(14):
        a, d = rng.random() * math.tau, rng.uniform(0.2, 0.66)
        ball(K, "foliage", d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.02, 0.07, hx("#3f9a3a"), rng, sz=0.25, jit=0.3, sub=1)

# ------------------------------------------------------------------ the list: name -> (builder, z of the shadow catcher)
def jobs():
    T = lambda fn: (fn, Z0)
    out = {
        "tree_oak": T(tree_oak), "tree_maple": T(tree_maple), "tree_ginkgo": T(tree_ginkgo), "tree_blossom": T(tree_blossom),
        "tree_birch": T(tree_birch), "tree_poplar": T(tree_poplar), "tree_pine": T(tree_pine), "tree_dead": T(tree_dead),
        "crystal_blue": T(lambda K, r: crystals(K, r, hx("#1c6fe0"), hx("#8fe6ff"))),
        "crystal_violet": T(lambda K, r: crystals(K, r, hx("#7a2fd6"), hx("#f0a8ff"))),
        "crystal_amber": T(lambda K, r: crystals(K, r, hx("#e0701c"), hx("#ffe27a"), rock=hx("#5a4a40"))),
        "ruin_arch": T(ruin_arch), "ruin_tower": T(ruin_tower), "ruin_temple": T(ruin_temple), "monolith": T(monolith),
        "fountain": T(fountain), "vent": T(vent), "campfire": T(campfire), "beastden": T(beastden),
        "boulders": T(boulders), "crag": T(crag), "mushrooms": T(mushrooms), "berries": T(berries),
        "meadow_red": T(lambda K, r: meadow(K, r, ("#e6352b", "#ffd84a"))),
        "meadow_blue": T(lambda K, r: meadow(K, r, ("#4a7df0", "#f4f1e6"))),
        "meadow_gold": T(lambda K, r: meadow(K, r, ("#f8cf2e", "#f08a2c"))),
        "meadow_violet": T(lambda K, r: meadow(K, r, ("#a66cf0", "#ff9ac4"))),
        "lilies": (lilies, ZW), "reef": (reef, ZW),
        "camp": T(camp), "stones": T(stones), "cactus": T(cactus), "palms": T(palms), "snowpines": T(snowpines), "obsidian": T(obsidian),
        "statue": T(statue), "windmill": T(windmill), "obelisk": T(obelisk), "shipwreck": (shipwreck, ZW), "icespires": T(icespires),
        "lavaarch": T(lavaarch), "geode": T(geode), "bazaar": T(bazaar), "totem": T(totem), "dragonbones": T(dragonbones), "waterfall": T(waterfall),
        "shroomring": T(shroomring), "aqueduct": T(aqueduct), "sunflowers": T(sunflowers), "bamboo": T(bamboo), "hotspring": T(hotspring), "pumpkins": T(pumpkins),
        "glowshrooms": T(lambda K, r: mushrooms(K, r, lo="#0f8a8a", hi="#5ffff0", role="glow", dot="#eafffb")),
    }
    return out

SCALE = {"tree": 1.15, "tree_dead": 1.0, "tree_pine": 1.1, "meadow": 1.18, "lilies": 1.2, "reef": 1.25, "monolith": 1.25, "crystal": 1.25, "obsidian": 1.25, "cactus": 1.25, "palms": 1.02, "snowpines": 1.15, "camp": 1.2, "vent": 1.18, "stones": 1.3, "statue": 1.3, "windmill": 1.15, "obelisk": 1.25, "shipwreck": 1.2, "icespires": 1.1, "lavaarch": 1.2, "geode": 1.25, "bazaar": 1.15, "totem": 1.1, "dragonbones": 1.25, "waterfall": 1.1, "shroomring": 1.25, "aqueduct": 1.1, "sunflowers": 1.25, "bamboo": 1.05, "hotspring": 1.2, "pumpkins": 1.25}

def main():
    RA.setup()
    if os.environ.get("TILEPROPS_CPU"):
        bpy.context.scene.cycles.device = "CPU"
    bpy.context.scene.cycles.transparent_max_bounces = 16
    materials()
    raw = os.path.join(OUT, "_raw")
    os.makedirs(raw, exist_ok=True)
    for sub in ("@2x", "@1x", "@0.5x"):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
    boxes = {}
    for name, (fn, z) in jobs().items():
        if ONLY and name not in ONLY and name.split("_")[0] not in ONLY:
            continue
        P.fresh()
        C.camera(C.PPU1 * MASTER)
        C.sun(2.7, 2.5, color=(1.0, 0.94, 0.84), direction=(0.55, 0.5, -1.0))
        catcher(z)
        K = Kit()
        fn(K, random.Random(name))
        # (owner 18:30: a prop fills half to two thirds of its hex — the builders' sizes, larger about the hex's centre)
        K.link(SCALE.get(name, SCALE.get(name.split("_")[0], 1.3)))
        path = os.path.join(raw, name + ".png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        px = RA.grade(C.load_px(path))
        # the render leaves a faint alpha (under 0.06: the catcher's haze, the denoiser's edge) over the whole cell: taken
        # off, so a sprite is its prop and its cast shadow alone — no tint on the tile, and a tight box for the painter
        cut = 0.06
        px[..., 3] = np.clip((px[..., 3] - cut) / (1 - cut), 0, 1)
        px[0, :, 3] = px[-1, :, 3] = px[:, 0, 3] = px[:, -1, 3] = 0
        for sub, k in (("@2x", MASTER // 2), ("@1x", MASTER), ("@0.5x", MASTER * 2)):
            C.save_px(px if k == 1 else C.downsample(px, k), os.path.join(OUT, sub, name + ".png"))
        # the sprite's opaque box in @1x cell pixels [x0, y0, x1, y1] (a pixel of margin): the painter copies only that
        # part of the cell (map/tileprops-scatter.mjs TILE_PROPS box; a tree is a fifth of its cell)
        a = px[..., 3] > 2 / 255
        ys, xs = np.where(a)
        f = MASTER // 2 * 2
        boxes[name] = [max(0, int(xs.min() // f) - 1), max(0, int(ys.min() // f) - 1), min(88, int(-(-(xs.max() + 1) // f)) + 1), min(104, int(-(-(ys.max() + 1) // f)) + 1)]
        print("RENDERED tileprop", name, boxes[name], flush=True)
    bp = os.path.join(OUT, "boxes.json")
    old = json.load(open(bp)) if os.path.exists(bp) else {}
    old.update(boxes)
    json.dump(old, open(bp, "w"), indent=0, sort_keys=True)

if __name__ == "__main__":
    main()
