# Wylls village buildings on tiles, the BIG set (village-bld-art, owner r0ze 2026-12-08 20:15 「ガンガン進めて」): every
# building a village can stand on a tile (fland.mjs BUILD_ITEMS 0-5: Farm, Lumber camp, Quarry, Mine, Mint, Library) at
# three tiers (the copies stacked on the tile, Q-BLD-3), two layouts each; the staked plot of a building under way; the
# windmill's sails as frames; and the village's outskirts that grow with the number of buildings.
# The map art's own pipeline (style A, 2.5D diorama): the camera, sun, world light, materials and grade of the terrain
# tiles and of the win-path art (../../paths/_src/paths3d.py, whose kit this reuses). A building sprite is one tile
# cell (88 x 104 px at @1x, anchor (44, 62): the hex's centre on the ground plane); the outskirts are a 2 x 2 cell
# (176 x 208, anchor (88, 124)). VISUAL ONLY: nothing here is a rule.
#
# The owner's bar: BIG and BOLD at the normal zoom, readable at 390 x 844; tier 1 -> 2 -> 3 visibly different (more
# structures, fields spreading, height); one colour family and one silhouette per kind:
#   farm     wheat gold + barn red, a windmill (tier 2 small, tier 3 tall)      lumber  forest green roofs + cut-log orange
#   quarry   white cut stone in terraces + slate blue, cranes                    mine    dark rock + iron blue ore, a headframe
#   mint     gold + deep red, coin emblem, a gold dome at tier 3                 library royal blue roofs + marble + cyan light
# No nation colour is baked in (other nations' buildings are the same art): each sprite has a bare pole and the manifest
# gives its top ("flag") for the page to hang the nation's pennant; "smoke", "light" and "sails" points are for the
# page's effects (Effects on, not under reduced motion). The sprites themselves never move.
#
#   blender -b --factory-startup --python buildings3d.py -- [samples] [only,names]
#   BLD_CPU=1 BLD_MASTER=2 BLD_OUT=/tmp/bld blender ...   (CPU, @2x rendered directly: what the set was exported with)
#   ./export.sh   (WebP + manifest.json into permutation-server/web/frontier/art/buildings2)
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
cyl, cube, ball, paint = P.cyl, P.cube, P.ball, P.paint

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RA.SAMPLES = int(ARGV[0]) if ARGV and ARGV[0].isdigit() else 96
ONLY = set(ARGV[1].split(",")) if len(ARGV) > 1 else None
MASTER = int(os.environ.get("BLD_MASTER", "4"))
OUT = os.environ.get("BLD_OUT") or os.path.join(HERE, "..", "_out")
Z0 = C.H_LAND
CELL = (88, 104, 44, 62)          # w, h, anchor x, anchor y at @1x
BIG = (176, 208, 88, 124)         # the outskirts' cell
SCALE = 1.35                      # a building's things about the hex's centre (as the path art's)
# tier 1 is one building alone: drawn larger, so that it too fills half of its hex (the owner's bar); the full camp of
# the lumber's tier 3 a little smaller, to stay inside its cell. The mills' tiers keep SCALE (the sail frames' scale).
SCALES = {"farm_1": 1.6, "quarry_1": 1.45, "mine_1": 1.5, "mint_1": 1.6, "library_1": 1.55, "mint_2": 1.45, "library_2": 1.45, "lumber_3": 1.2}
SAIL_FRAMES = 6                   # a quarter turn in 6 steps (four sails: the picture repeats every 90 degrees)

# ------------------------------------------------------------------ palette
STONE, STONE_D, STONE_L = hx("#d6c9a8"), hx("#9c8d72"), hx("#ece1c4")
WOOD, WOOD_D, WOOD_L = hx("#8a6440"), hx("#4f3622"), hx("#c79a62")
CUT = hx("#e8ad62")               # a fresh-cut log end
SOIL, SOIL_D = hx("#8a6a44"), hx("#6b4f30")
WHEAT, WHEAT_D, STRAW = hx("#f0c63c"), hx("#d7a52a"), hx("#e9cf7c")
CROP, CROP_D = hx("#6fb23c"), hx("#3f8a34")
BARN, BARN_D = hx("#c23a2c"), hx("#8c241c")
CREAM = hx("#f1e6cc")
GREEN, GREEN_D = hx("#3f9150"), hx("#2a6a3a")
QUARRY, QUARRY_D, QUARRY_L = hx("#ebe6d6"), hx("#b4ac9a"), hx("#fbf8ee")
SLATE, SLATE_D = hx("#5d7fa6"), hx("#3d5878")
ROCK, ROCK_D, ROCK_L = hx("#6f665c"), hx("#4a433c"), hx("#8d8377")
ORE, ORE_L, COPPER = hx("#4f9ad6"), hx("#9fd4ff"), hx("#d07a3a")
IRON = hx("#4b5258")
GOLD, GOLD_D, GOLD_L = hx("#f5b82a"), hx("#b07a18"), hx("#ffe07a")
RED, RED_D = hx("#b3282d"), hx("#7a1a1e")
BLUE, BLUE_D, CYAN = hx("#2f62d8"), hx("#1e3f94"), hx("#6ff2ff")
MARBLE, MARBLE_D = hx("#f0f1f4"), hx("#bcc2cf")
TILE, TILE_D = hx("#c8683c"), hx("#93462a")     # terracotta (the outskirts' cottages: no nation's colour)
WARM, WARM2 = hx("#ffd27a"), hx("#ffb84a")
DARK = hx("#1d1813")

def materials():
    P.materials()
    # lit windows: softer than the lamp (a lamp of strength 6 burns to white at this size)
    t = RA.NT("glow")
    em = t.N.new("ShaderNodeEmission")
    t.L.new(t.vcol(), em.inputs["Color"]); em.inputs["Strength"].default_value = 2.6
    t.L.new(em.outputs[0], t.out.inputs["Surface"])
    RA._M["glow"] = t.m
    # gold: a warm metal that keeps its colour in the shade
    t = RA.NT("gold")
    m = t.finish(t.vmul(t.vcol(), t.ao_k(0.03, 0.6)), rough=0.3, spec=0.6)
    m.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 0.55
    t.L.new(t.vcol(), t.bsdf.inputs["Emission Color"])
    t.bsdf.inputs["Emission Strength"].default_value = 0.35
    RA._M["gold"] = m

# ------------------------------------------------------------------ the kit
class Kit(P.Kit):
    """paths3d's kit, with the points the page's effects need (kind, x, y, z, extra) in the builder's own units."""
    def __init__(self, mirror=1):
        super().__init__()
        self.fx = []
        self.mx = mirror
    def mark(self, kind, x, y, z, **extra):
        self.fx.append((kind, x, y, z, extra))

class _Roles:
    """common.py's tree builders index their meshes by role."""
    def __init__(self, K): self.K = K
    def __getitem__(self, role): return self.K.mb(role)

def mbox(K, role, M, col):
    mb = K.mb(role); before = set(mb.bm.faces)
    bmesh.ops.create_cube(mb.bm, size=1.0, matrix=M)
    paint(mb, mb.new_faces_since(before), col)

def pyr(K, role, x, y, z, r, h, col, seg=4, rot=math.pi / 4, r2=0.0):
    mb = K.mb(role)
    paint(mb, C.cone(mb, x, y, z, r, r2, h, seg=seg, rot=rot), col)

def limb(K, role, a, b, r1, r2, col, seg=6):
    """A cylinder from a to b (any direction)."""
    mb = K.mb(role); before = set(mb.bm.faces)
    a, b = Vector(a), Vector(b); d = b - a
    M = Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.create_cone(mb.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=d.length, matrix=M)
    paint(mb, mb.new_faces_since(before), col)

def disc(K, role, x, y, z, r, col, t=0.012, seg=18):
    """A disc facing the camera (a coin sign, a saw blade, a wheel)."""
    limb(K, role, (x, y - t, z), (x, y + t, z), r, r, col, seg=seg)

def quad(K, role, pts, col):
    mb = K.mb(role)
    f = mb.bm.faces.new([mb.bm.verts.new(Vector(p)) for p in pts])
    paint(mb, [f], col)

def gable(K, x, y, z, w, d, h, rh, wall, roof, rot=0.0, wrole="masonry", rrole="paint", over=0.022, trim=None):
    """A house: walls w x d x h and a pitched roof whose ridge runs along its width (local x)."""
    M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rot, 4, "Z")
    mbox(K, wrole, M @ Matrix.Translation((0, 0, h / 2)) @ Matrix.Diagonal((w, d, h, 1)), wall)
    L = lambda a, b, c: M @ Vector((a, b, c))
    hw, hd = w / 2, d / 2
    for s in (-1, 1):       # the gable ends, in the wall's colour
        quad(K, wrole, [L(s * hw, -hd, h), L(s * hw, hd, h), L(s * hw, 0, h + rh)], wall)
    ow, od, zt, th = hw + over, hd + over, h + rh + 0.004, 0.014
    zo = h - over * rh / hd
    for s in (-1, 1):       # the two slopes, a little thick
        quad(K, rrole, [L(-ow, s * od, zo), L(ow, s * od, zo), L(ow, 0, zt), L(-ow, 0, zt)], roof)
        quad(K, rrole, [L(-ow, s * od, zo), L(ow, s * od, zo), L(ow, s * od, zo + th), L(-ow, s * od, zo + th)], C.mul(roof, 0.8))
    for s in (-1, 1):
        quad(K, rrole, [L(s * ow, -od, zo), L(s * ow, od, zo), L(s * ow, 0, zt)], C.mul(roof, 0.86))
    if trim is not None:
        mbox(K, "gold" if trim is GOLD else rrole, M @ Matrix.Translation((0, 0, zt)) @ Matrix.Diagonal((2 * ow + 0.01, 0.018, 0.018, 1)), trim)
    return M

def door(K, M, w, d, col=DARK, dw=0.045, dh=0.075, off=0.0, role="paint"):
    mbox(K, role, M @ Matrix.Translation((off, -d / 2 - 0.002, dh / 2)) @ Matrix.Diagonal((dw, 0.008, dh, 1)), col)

def windows(K, M, d, xs, z, col=WARM, ww=0.03, wh=0.045):
    for a in xs:
        mbox(K, "glow", M @ Matrix.Translation((a, -d / 2 - 0.002, z)) @ Matrix.Diagonal((ww, 0.008, wh, 1)), col)
    if xs:
        # one light point for the row of windows (its middle), wide enough to cover it
        p = M @ Vector((sum(xs) / len(xs), -d / 2 - 0.004, z))
        K.mark("light", p.x, p.y, p.z, r=max(0.07, (max(xs) - min(xs)) / 2 + 0.05))

def field(K, cx, cy, w, d, rot, n, cols, hgt=0.03, role="wheat", soil=SOIL):
    """A field of n strips (along its depth) on a bed of turned soil."""
    M = Matrix.Translation((cx, cy, Z0)) @ Matrix.Rotation(rot, 4, "Z")
    mbox(K, "masonry", M @ Matrix.Translation((0, 0, 0.004)) @ Matrix.Diagonal((w + 0.03, d + 0.03, 0.008, 1)), soil)
    sd = d / n
    for i in range(n):
        yy = -d / 2 + sd * (i + 0.5)
        mbox(K, role, M @ Matrix.Translation((0, yy, 0.008 + hgt / 2)) @ Matrix.Diagonal((w, sd * 0.74, hgt * (1 + 0.25 * (i % 2)), 1)), cols[i % len(cols)])

def rows(K, cx, cy, w, d, rot, n, m, col, rng, r=0.02, soil=SOIL_D):
    """A vegetable patch: n rows of m round plants on dark soil."""
    M = Matrix.Translation((cx, cy, Z0)) @ Matrix.Rotation(rot, 4, "Z")
    mbox(K, "masonry", M @ Matrix.Translation((0, 0, 0.004)) @ Matrix.Diagonal((w + 0.03, d + 0.03, 0.008, 1)), soil)
    for i in range(n):
        for j in range(m):
            p = M @ Vector((-w / 2 + w * (j + 0.5) / m, -d / 2 + d * (i + 0.5) / n, 0.014))
            ball(K, "foliage", p.x, p.y, p.z, r, C.mul(col, 0.88 + 0.24 * rng.random()), rng, sz=0.8, jit=0.2, sub=1)

def hay(K, x, y, rng, r=0.06):
    ball(K, "wheat", x, y, Z0 + r * 0.55, r, hx("#e3b23c"), rng, sz=1.05, jit=0.08)
    pyr(K, "wheat", x, y, Z0 + r * 0.9, r * 0.75, r * 0.7, hx("#f2cd58"), seg=8)

def fence(K, pts, h=0.045, col=WOOD_L):
    for (x, y) in pts:
        cyl(K, "wood", x, y, Z0, 0.007, h, col, seg=5)
    for (a, b) in zip(pts, pts[1:]):
        for zz in (h * 0.45, h * 0.85):
            limb(K, "wood", (a[0], a[1], Z0 + zz), (b[0], b[1], Z0 + zz), 0.004, 0.004, col, seg=4)

def pole(K, x, y, h, z=Z0):
    """A bare flag pole with a gold finial: the page hangs the nation's pennant from its top (manifest "flag")."""
    cyl(K, "wood", x, y, z, 0.008, h, WOOD_D, seg=6)
    ball(K, "gold", x, y, z + h + 0.008, 0.014, GOLD, random.Random(1), jit=0.0, sub=1)
    K.mark("flag", x, y, z + h - 0.01)

def logs(K, x, y, n, rng, ln=0.2, r=0.024, rot=0.0):
    """A stack of logs (n at the bottom), their cut ends toward the camera when rot = pi / 2."""
    dx, dy = math.cos(rot), math.sin(rot)
    px, py = -dy, dx
    for i in range(n):
        for j in range(n - i):
            o = (j - (n - i - 1) / 2) * r * 2.05
            cx, cy, cz = x + px * o, y + py * o, Z0 + r + i * r * 1.8
            a, b = (cx - dx * ln / 2, cy - dy * ln / 2, cz), (cx + dx * ln / 2, cy + dy * ln / 2, cz)
            limb(K, "wood", a, b, r, r, C.mul(WOOD, 0.9 + 0.2 * rng.random()), seg=8)
            for e, s in ((a, -1), (b, 1)):
                limb(K, "paint", e, (e[0] + s * dx * 0.003, e[1] + s * dy * 0.003, cz), r * 0.8, r * 0.8, CUT, seg=8)

def planks(K, x, y, n, rot=0.0, w=0.16, d=0.07):
    for i in range(n):
        cube(K, "wood", x, y, Z0 + i * 0.014, w, d - 0.006 * (i % 2), 0.012, C.mul(WOOD_L, 1.0 - 0.06 * (i % 2)), rot=rot)

def stump(K, x, y, r=0.03):
    cyl(K, "wood", x, y, Z0, r, 0.03, WOOD, seg=8)
    cyl(K, "paint", x, y, Z0 + 0.03, r * 0.85, 0.003, CUT, seg=8)

def tree(K, x, y, s, rng, kind="conifer"):
    R = _Roles(K)
    if kind == "conifer":
        C.conifer(R, x, y, Z0, s, rng, [hx("#2f6b3c"), hx("#3a7a44"), hx("#2a5f3a")])
    else:
        C.broadleaf(R, x, y, Z0, s, rng, [hx("#5f9a3c"), hx("#6fae44"), hx("#4f8a36")])

def cart(K, x, y, rng, load=None, rot=0.2, role="wood"):
    """A small cart; `load` a colour heaps it."""
    M = Matrix.Translation((x, y, Z0)) @ Matrix.Rotation(rot, 4, "Z")
    mbox(K, role, M @ Matrix.Translation((0, 0, 0.055)) @ Matrix.Diagonal((0.15, 0.09, 0.05, 1)), WOOD_D)
    for sx in (-1, 1):
        p = M @ Vector((sx * 0.045, -0.052, 0.03)); q = M @ Vector((sx * 0.045, -0.062, 0.03))
        limb(K, "wood", p, q, 0.03, 0.03, WOOD, seg=10)
    if load is not None:
        for k in range(6):
            p = M @ Vector((-0.045 + 0.045 * (k % 3), -0.02 + 0.04 * (k // 3), 0.09))
            ball(K, "metal" if load in (ORE, GOLD) else "masonry", p.x, p.y, p.z, 0.03, C.mul(load, 0.85 + 0.3 * rng.random()), rng, jit=0.3, sub=1)

def blocks(K, x, y, n, rng, col=QUARRY, s=0.06):
    """A stack of squared blocks, n at the bottom."""
    for i in range(n):
        for j in range(n - i):
            cube(K, "masonry", x + (j - (n - i - 1) / 2) * s * 1.08, y, Z0 + i * s * 0.72, s, s * 0.8, s * 0.7, C.mul(col, 0.92 + 0.12 * rng.random()), rot=rng.uniform(-0.06, 0.06))

def lantern(K, x, y, h=0.16, col=WARM2):
    cyl(K, "wood", x, y, Z0, 0.007, h, WOOD_D, seg=5)
    ball(K, "lamp", x, y, Z0 + h + 0.015, 0.02, col, random.Random(2), jit=0.0, sub=1)
    K.mark("light", x, y, Z0 + h + 0.015, r=0.1)

def chimney(K, x, y, z, h, col=STONE_D, r=0.022, smoke=True):
    cube(K, "masonry", x, y, z, r * 2, r * 2, h, col)
    cube(K, "masonry", x, y, z + h, r * 2.5, r * 2.5, 0.012, C.mul(col, 0.8))
    if smoke:
        K.mark("smoke", x, y, z + h + 0.02)

def yard(K, r, col, seg=14, h=0.006):
    """Trodden ground under a building: a low disc (so the building owns its tile on any terrain)."""
    cyl(K, "masonry", 0, 0, Z0, r, h, col, seg=seg, r2=r * 0.97)

# ------------------------------------------------------------------ the windmill (its sails are a part of their own)
def mill_hub(x, y, h, r1):
    return Vector((x, y - r1 * 0.92 - 0.012, Z0 + h * 0.9))

def mill_sails(K, hub, ln, ang):
    for k in range(4):
        a = ang + k * math.pi / 2
        R = Matrix.Translation(hub) @ Matrix.Rotation(a, 4, "Y")
        mbox(K, "wood", R @ Matrix.Translation((ln * 0.5, -0.006, 0)) @ Matrix.Diagonal((ln, 0.012, 0.016, 1)), WOOD_D)
        mbox(K, "fabric", R @ Matrix.Translation((ln * 0.58, 0, ln * 0.11)) @ Matrix.Diagonal((ln * 0.78, 0.008, ln * 0.2, 1)), hx("#fbf6e6"))
    limb(K, "gold", hub + Vector((0, 0.012, 0)), hub + Vector((0, -0.022, 0)), 0.022, 0.016, GOLD, seg=8)

def mill(K, x, y, h, r1, ln, part, ang, cap=BARN):
    hub = mill_hub(x, y, h, r1)
    if part != "sails":
        cyl(K, "masonry", x, y, Z0, r1, h, CREAM, seg=10, r2=r1 * 0.68)
        cyl(K, "masonry", x, y, Z0, r1 * 1.08, 0.03, STONE_D, seg=10)
        pyr(K, "paint", x, y, Z0 + h, r1 * 0.86, r1 * 1.05, cap, seg=10, rot=0.0)
        cube(K, "paint", x, y - r1 * 0.98, Z0, 0.045, 0.012, 0.07, DARK)
        cube(K, "glow", x, y - r1 * 0.84, Z0 + h * 0.52, 0.03, 0.012, 0.04, WARM)
        limb(K, "wood", (x, y - r1 * 0.5, hub.z), hub, 0.012, 0.012, WOOD_D)
    if part != "base":
        mill_sails(K, hub, ln, ang)
    K.mark("sails", hub.x, hub.y, hub.z, set="l" if ln > 0.3 else "s", r=ln)

# ------------------------------------------------------------------ the six buildings (K, rng, tier 1..3, part)
def farm(K, rng, tier, part="all", ang=0.5):
    m = K.mx
    alt = m < 0          # the second layout grows greens beside its wheat
    mx, my, mh, mr, ml = (-0.24 * m, 0.2, 0.34, 0.085, 0.24) if tier == 2 else (-0.26 * m, 0.24, 0.56, 0.12, 0.36)
    if part == "sails":
        hub = mill_hub(mx, my, mh, mr)
        mill_sails(K, hub, ml, ang)
        return K.mark("sails", hub.x, hub.y, hub.z, set="l" if ml > 0.3 else "s", r=ml)
    gold = [WHEAT, WHEAT_D]
    green = [CROP, CROP_D]
    # the fields spread with the tier: one, two, then the whole tile
    if tier == 1:
        field(K, 0.1 * m, -0.2, 0.5, 0.3, 0.12 * m, 4, gold)
    elif tier == 2:
        field(K, 0.06 * m, -0.3, 0.74, 0.3, 0.06 * m, 4, gold, hgt=0.034)
        if alt: rows(K, 0.36 * m, 0.14, 0.3, 0.3, -0.1 * m, 4, 4, CROP, rng)
        else: field(K, 0.36 * m, 0.14, 0.3, 0.32, -0.1 * m, 4, green, role="foliage")
    else:
        field(K, 0.0, -0.36, 0.98, 0.3, 0.0, 4, gold, hgt=0.038)
        field(K, 0.4 * m, 0.02, 0.36, 0.34, -0.08 * m, 4, green if not alt else [hx("#e9a23c"), hx("#d98a2c")], role="foliage" if not alt else "wheat")
        rows(K, 0.34 * m, 0.4, 0.36, 0.22, 0.05 * m, 3, 5, CROP if alt else hx("#d8542c"), rng)
        field(K, -0.52 * m, -0.06, 0.2, 0.2, 0.2 * m, 3, gold)
    # the barn: red boards under a straw roof, larger with the tier
    bw, bd, bh, brh = [(0.26, 0.18, 0.13, 0.11), (0.3, 0.2, 0.15, 0.12), (0.34, 0.22, 0.17, 0.14)][tier - 1]
    bx, by = ((-0.16 * m, 0.14), (0.04 * m, 0.1), (0.04 * m, 0.12))[tier - 1]
    M = gable(K, bx, by, Z0, bw, bd, bh, brh, BARN, STRAW, rot=0.08 * m, wrole="paint", rrole="wheat")
    door(K, M, bw, bd, col=BARN_D, dw=0.08, dh=0.1)
    mbox(K, "paint", M @ Matrix.Translation((0, -bd / 2 - 0.003, 0.1)) @ Matrix.Diagonal((0.082, 0.006, 0.008, 1)), CREAM)
    for s in (-1, 1):
        mbox(K, "paint", M @ Matrix.Translation((s * (bw / 2 - 0.01), -bd / 2 - 0.003, bh / 2)) @ Matrix.Diagonal((0.012, 0.006, bh, 1)), CREAM)
    hay(K, bx + 0.22 * m, by - 0.1, rng)
    if tier >= 2:
        # a silo beside the barn, more stooks, a scarecrow in the wheat
        sx, sy = bx + (bw / 2 + 0.07) * m, by + 0.06
        cyl(K, "masonry", sx, sy, Z0, 0.062, 0.26 + 0.06 * (tier - 2), CREAM, seg=10)
        pyr(K, "paint", sx, sy, Z0 + 0.26 + 0.06 * (tier - 2), 0.07, 0.07, BARN, seg=10, rot=0.0)
        hay(K, bx + 0.3 * m, by - 0.16, rng, r=0.05)
        cyl(K, "wood", 0.2 * m, -0.3, Z0, 0.006, 0.13, WOOD_D, seg=5)
        cube(K, "wood", 0.2 * m, -0.3, Z0 + 0.09, 0.09, 0.008, 0.008, WOOD_D)
        ball(K, "fabric", 0.2 * m, -0.3, Z0 + 0.14, 0.02, STRAW, rng, jit=0.1, sub=1)
        mill(K, mx, my, mh, mr, ml, part, ang)
    if tier >= 3:
        # a second barn, a second silo, a loaded cart, a fenced yard
        M2 = gable(K, 0.3 * m, 0.22, Z0, 0.2, 0.15, 0.11, 0.09, BARN, STRAW, rot=-0.2 * m, wrole="paint", rrole="wheat")
        door(K, M2, 0.2, 0.15, col=BARN_D, dw=0.06, dh=0.075)
        cart(K, -0.1 * m, -0.12, rng, load=hx("#e3b23c"), rot=0.3 * m)
        hay(K, -0.42 * m, 0.16, rng, r=0.055); hay(K, -0.5 * m, 0.08, rng, r=0.045)
        fence(K, [(-0.2 * m, -0.04), (-0.02 * m, -0.07), (0.16 * m, -0.07), (0.3 * m, -0.03)])
    else:
        fence(K, [(-0.36 * m, -0.02), (-0.2 * m, -0.06), (-0.04 * m, -0.06)] if tier == 1 else [(-0.42 * m, -0.04), (-0.26 * m, -0.1), (-0.1 * m, -0.11)])
    pole(K, bx - (bw / 2 + 0.03) * m, by - 0.06, 0.22 + 0.04 * tier)

def lumber(K, rng, tier, part="all", ang=0.0):
    m = K.mx
    yard(K, 0.32 + 0.09 * tier, hx("#a4875c"))
    # the wood behind the camp (felled back as the camp grows: stumps take the near trees' place)
    back = [(-0.5, 0.3, 1.5), (-0.3, 0.44, 1.7), (-0.06, 0.5, 1.45), (0.2, 0.48, 1.7), (0.44, 0.34, 1.5), (0.5, 0.14, 1.3), (-0.52, 0.12, 1.3)]
    for (x, y, s) in back[: 3 + 2 * (tier - 1)]:
        tree(K, x * m, y, s * (0.8 + 0.08 * tier) * (1.2 if tier == 3 else 1.0), rng)      # (tier 3 is drawn at a smaller scale: its wood stays the tallest)
    for (x, y) in [(-0.3, -0.3), (0.36, -0.28), (-0.44, -0.1), (0.48, -0.06), (0.1, -0.4)][: 2 + tier]:
        stump(K, x * m, y)
    if tier == 1:
        # an open saw shed: four posts under a green plank roof, a log on the sawbuck
        for sx in (-1, 1):
            for sy in (-1, 1):
                cyl(K, "wood", (-0.1 + sx * 0.13) * m, 0.12 + sy * 0.09, Z0, 0.012, 0.15, WOOD, seg=6)
        mbox(K, "paint", Matrix.Translation((-0.1 * m, 0.12, Z0 + 0.18)) @ Matrix.Rotation(-0.32, 4, "X") @ Matrix.Diagonal((0.34, 0.27, 0.02, 1)), GREEN)
        logs(K, 0.24 * m, -0.08, 3, rng, rot=math.pi / 2 - 0.25 * m)
        limb(K, "wood", (-0.2 * m, 0.1, Z0 + 0.06), (0.0, 0.08, Z0 + 0.06), 0.022, 0.022, WOOD, seg=8)
    else:
        # a boarded mill house under a green roof; tier 3: a long hall with a great saw and a smoking stack
        w, d, h, rh = (0.3, 0.2, 0.14, 0.12) if tier == 2 else (0.42, 0.24, 0.17, 0.15)
        M = gable(K, -0.08 * m, 0.14, Z0, w, d, h, rh, WOOD_L, GREEN, rot=0.06 * m, wrole="wood", trim=GREEN_D)
        door(K, M, w, d, dw=0.07, dh=0.09, off=-0.06 * m)
        windows(K, M, d, [0.08 * m], 0.08)
        logs(K, 0.3 * m, -0.1, 3, rng, rot=math.pi / 2 - 0.25 * m)
        logs(K, -0.34 * m, -0.2, 3 if tier == 3 else 2, rng, rot=math.pi / 2 + 0.2 * m, ln=0.18)
        planks(K, 0.06 * m, -0.24, 4 + 2 * (tier - 2), rot=0.15 * m)
        # the saw: a steel blade in a frame by the door
        sx = (-0.08 + w / 2 + 0.07) * m
        disc(K, "metal", sx, 0.0, Z0 + 0.075, 0.06 + 0.02 * (tier - 2), hx("#c9d2d8"), t=0.006)
        cube(K, "wood", sx, 0.0, Z0, 0.15 + 0.03 * (tier - 2), 0.05, 0.04, WOOD_D)
        if tier == 3:
            chimney(K, -0.2 * m, 0.2, Z0 + 0.17, 0.2, col=hx("#8a5a44"), r=0.026)
            # a log hoist: a mast and a jib with a hanging log, and a cart of planks
            cyl(K, "wood", 0.44 * m, 0.16, Z0, 0.012, 0.42, WOOD_D, seg=6)
            limb(K, "wood", (0.44 * m, 0.16, Z0 + 0.4), (0.24 * m, 0.02, Z0 + 0.46), 0.009, 0.009, WOOD_D)
            limb(K, "metal", (0.26 * m, 0.03, Z0 + 0.45), (0.26 * m, 0.03, Z0 + 0.24), 0.003, 0.003, IRON, seg=4)
            limb(K, "wood", (0.19 * m, 0.03, Z0 + 0.22), (0.33 * m, 0.03, Z0 + 0.22), 0.022, 0.022, WOOD, seg=8)
            cart(K, -0.12 * m, -0.4, rng, load=WOOD_L, rot=0.1 * m)
            logs(K, 0.5 * m, -0.26, 2, rng, rot=math.pi / 2, ln=0.16)
            lantern(K, 0.16 * m, -0.06)
    pole(K, (-0.08 - (0.2 if tier == 1 else 0.26 if tier == 2 else 0.3)) * m, 0.02, 0.24 + 0.04 * tier)

def quarry(K, rng, tier, part="all", ang=0.0):
    m = K.mx
    yard(K, 0.36 + 0.08 * tier, hx("#cfc6b0"))
    # the cut: white terraces stepping up toward the back, one more step and a wider face each tier
    steps = tier + 1
    for i in range(steps):
        wdt = (0.56 + 0.16 * tier) * (1 - 0.16 * i)
        yb = 0.1 + 0.105 * i + 0.03 * tier
        cube(K, "masonry", 0.04 * m, yb, Z0, wdt, 0.13, 0.1 * (i + 1), QUARRY if i % 2 == 0 else QUARRY_L)
        cube(K, "masonry", 0.04 * m, yb - 0.066, Z0 + 0.1 * (i + 1) - 0.022, wdt, 0.004, 0.012, QUARRY_D)
        # the side cheeks: the face is cut into a hill, not a staircase alone
        for s in (-1, 1):
            cube(K, "grock", 0.04 * m + s * (wdt / 2 + 0.03), yb + 0.02, Z0, 0.08, 0.17, 0.1 * (i + 1) * 0.8, hx("#b9b09c"), rot=0.2 * s)
    # loose blocks, squared and stacked
    blocks(K, 0.3 * m, -0.2, 2 if tier == 1 else 3, rng)
    if tier >= 2: blocks(K, -0.34 * m, -0.26, 2, rng, col=QUARRY_L)
    if tier >= 3: blocks(K, 0.02 * m, -0.4, 3, rng); cart(K, 0.5 * m, -0.02, rng, load=QUARRY, rot=-0.3 * m)
    # the hoist: a tripod at tier 1, a mast crane at tier 2, a treadwheel crane at tier 3
    hx_, hy = -0.24 * m, -0.06
    if tier == 1:
        top = (hx_, hy, Z0 + 0.34)
        for (a, b) in ((-0.1, -0.04), (0.1, -0.04), (0.0, 0.1)):
            limb(K, "wood", (hx_ + a, hy + b, Z0), top, 0.009, 0.007, WOOD_D)
        limb(K, "metal", top, (hx_, hy, Z0 + 0.13), 0.003, 0.003, IRON, seg=4)
        cube(K, "masonry", hx_, hy, Z0 + 0.07, 0.07, 0.06, 0.055, QUARRY_L)
    else:
        mh = 0.42 if tier == 2 else 0.58
        cyl(K, "wood", hx_, hy, Z0, 0.02, mh, WOOD_D, seg=6)
        jx = hx_ + 0.3 * m
        limb(K, "wood", (hx_, hy, Z0 + mh * 0.5), (jx, hy - 0.02, Z0 + mh + 0.04), 0.016, 0.012, WOOD)
        limb(K, "metal", (hx_, hy, Z0 + mh), (jx, hy - 0.02, Z0 + mh + 0.04), 0.003, 0.003, IRON, seg=4)
        limb(K, "metal", (jx, hy - 0.02, Z0 + mh + 0.04), (jx, hy - 0.02, Z0 + 0.2), 0.003, 0.003, IRON, seg=4)
        cube(K, "masonry", jx, hy - 0.02, Z0 + 0.13, 0.08, 0.065, 0.065, QUARRY_L)
        if tier == 3:
            # the treadwheel at the mast's foot
            wx = hx_ - 0.09 * m
            disc(K, "wood", wx, hy + 0.01, Z0 + 0.12, 0.12, WOOD, t=0.03, seg=16)
            disc(K, "paint", wx, hy - 0.022, Z0 + 0.12, 0.085, DARK, t=0.002, seg=16)
            for k in range(4):
                a = k * math.pi / 4
                limb(K, "wood", (wx - 0.11 * math.cos(a), hy - 0.026, Z0 + 0.12 - 0.11 * math.sin(a)), (wx + 0.11 * math.cos(a), hy - 0.026, Z0 + 0.12 + 0.11 * math.sin(a)), 0.005, 0.005, WOOD_L, seg=4)
    if tier >= 2:
        # the masons' lodge under slate (larger at tier 3, with a lit window), and column drums cut for the builders
        w, d, h, rh = (0.2, 0.15, 0.1, 0.09) if tier == 2 else (0.26, 0.18, 0.13, 0.11)
        M = gable(K, 0.42 * m, 0.02 if tier == 2 else -0.24, Z0, w, d, h, rh, QUARRY, SLATE, rot=-0.25 * m, trim=SLATE_D)
        door(K, M, w, d, dw=0.05, dh=0.07, off=-0.04)
        windows(K, M, d, [0.06], 0.07)
    if tier >= 3:
        for k in range(3):
            cyl(K, "masonry", -0.5 * m + 0.012 * k, -0.02, Z0 + 0.062 * k, 0.05, 0.06, QUARRY_L if k % 2 else QUARRY, seg=12)
        lantern(K, 0.16 * m, -0.24)
    pole(K, 0.04 * m, 0.1 + 0.105 * (steps - 1) + 0.03 * tier + 0.02, 0.2, z=Z0 + 0.1 * steps)

def mine(K, rng, tier, part="all", ang=0.0):
    m = K.mx
    yard(K, 0.34 + 0.08 * tier, hx("#857a6a"))
    # the hill: a dark mound of rock at the back, larger and taller each tier, veined with blue ore
    R, cx, cy = 0.22 + 0.04 * tier, 0.04 * m, 0.2
    SX, SZ = 1.15, 0.85 + 0.08 * tier
    mb = K.mb("grock")
    paint(mb, C.blob(mb, cx, cy, Z0 + 0.04, R, rng, sub=3, sz=SZ, sx=SX, jit=0.22), ROCK)
    paint(mb, C.blob(mb, cx - 0.3 * m, cy - 0.02, Z0 + 0.02, 0.13 + 0.02 * tier, rng, sub=2, sz=0.8, jit=0.3), ROCK_L)
    if tier >= 2:
        paint(mb, C.blob(mb, cx + 0.32 * m, cy + 0.04, Z0 + 0.02, 0.14 + 0.03 * tier, rng, sub=2, sz=0.9, jit=0.3), ROCK_D)
    for k in range(3 + 2 * tier):
        dx, dz = R * SX * rng.uniform(-0.75, 0.75), R * SZ * rng.uniform(0.25, 0.8)
        yf = cy - R * math.sqrt(max(0.0, 1 - (dx / (R * SX)) ** 2 - (dz / (R * SZ)) ** 2)) * 0.97
        ball(K, "metal", cx + dx, yf, Z0 + 0.04 + dz, 0.026 + 0.008 * tier, ORE if k % 3 else ORE_L, rng, jit=0.35, sub=1)
    # the adit: a timber frame round a dark mouth, a lamp over it
    ay = cy - R * 0.86
    cube(K, "paint", cx, ay, Z0, 0.17, 0.08, 0.19, DARK)
    for s in (-1, 1):
        cube(K, "wood", cx + s * 0.1, ay - 0.045, Z0, 0.035, 0.035, 0.23, WOOD)
    cube(K, "wood", cx, ay - 0.045, Z0 + 0.21, 0.27, 0.045, 0.04, WOOD_D)
    ball(K, "lamp", cx, ay - 0.075, Z0 + 0.19, 0.016, WARM2, rng, jit=0.0, sub=1)
    K.mark("light", cx, ay - 0.075, Z0 + 0.19, r=0.12)
    # the rails and the ore carts
    for off in (-0.035, 0.035):
        cube(K, "metal", cx + (0.07 + off) * m, ay - 0.22, Z0, 0.011, 0.34, 0.008, IRON, rot=-0.3 * m)
    for k in range(5):
        cube(K, "wood", cx + (0.03 + 0.018 * k) * m, ay - 0.1 - 0.06 * k, Z0, 0.11, 0.014, 0.005, WOOD_D, rot=-0.3 * m)
    cart(K, cx + 0.1 * m, ay - 0.26, rng, load=ORE, rot=math.pi / 2 - 0.3 * m)
    if tier >= 2:
        cart(K, -0.16 * m, -0.36, rng, load=COPPER, rot=0.2 * m)
        # the headframe over the shaft: an A-frame with a winding wheel (taller at tier 3)
        hh = 0.44 if tier == 2 else 0.64
        fx_, fy = -0.36 * m, -0.08
        cube(K, "paint", fx_, fy, Z0, 0.13, 0.11, 0.012, DARK)
        for (a, b) in ((-0.1, -0.07), (0.1, -0.07), (-0.1, 0.07), (0.1, 0.07)):
            limb(K, "wood", (fx_ + a, fy + b, Z0), (fx_ + a * 0.4, fy + b * 0.4, Z0 + hh), 0.014, 0.011, WOOD)
        for zz in (0.14, 0.3, 0.46)[: tier]:
            k = 1 - 0.6 * zz / hh
            for b in (-0.07, 0.07):
                limb(K, "wood", (fx_ - 0.1 * k, fy + b * k, Z0 + zz), (fx_ + 0.1 * k, fy + b * k, Z0 + zz), 0.008, 0.008, WOOD_D, seg=4)
            limb(K, "wood", (fx_ - 0.1 * k, fy - 0.07 * k, Z0 + zz), (fx_ + 0.1 * (k - 0.15), fy - 0.07 * k, Z0 + zz + 0.14), 0.006, 0.006, WOOD_D, seg=4)
        cube(K, "wood", fx_, fy, Z0 + hh, 0.12, 0.1, 0.022, WOOD_D)
        disc(K, "metal", fx_, fy - 0.02, Z0 + hh + 0.085, 0.075, IRON, t=0.01)
        disc(K, "paint", fx_, fy - 0.032, Z0 + hh + 0.085, 0.048, hx("#aab2b8"), t=0.002)
        limb(K, "metal", (fx_, fy - 0.02, Z0 + hh + 0.08), (fx_, fy - 0.02, Z0 + 0.02), 0.003, 0.003, IRON, seg=4)
        # a spoil heap
        ball(K, "grock", 0.46 * m, 0.02, Z0 + 0.02, 0.09, hx("#7a7064"), rng, sz=0.6, jit=0.3)
    if tier >= 3:
        # the smelter: dark stone under an iron roof, a tall stack with a glowing mouth; ore heaps and lamps
        M = gable(K, 0.4 * m, -0.16, Z0, 0.24, 0.18, 0.14, 0.09, hx("#8a8074"), hx("#39424a"), rot=-0.2 * m, rrole="metal")
        door(K, M, 0.24, 0.18, col=WARM2, dw=0.07, dh=0.08, role="lamp")
        K.mark("light", 0.39 * m, -0.26, Z0 + 0.04, r=0.14)
        chimney(K, 0.5 * m, -0.1, Z0 + 0.1, 0.36, col=hx("#8a5a44"), r=0.032)
        for (x, y, c) in ((-0.52, -0.26, ORE), (-0.46, -0.34, ORE_L), (0.2, -0.44, COPPER)):
            ball(K, "metal", x * m, y, Z0 + 0.03, 0.05, c, rng, sz=0.7, jit=0.35, sub=1)
        lantern(K, -0.06 * m, -0.44); lantern(K, 0.58 * m, -0.3)
    pole(K, cx, cy, 0.2 + 0.03 * tier, z=Z0 + 0.04 + R * SZ * 0.93)

def mint(K, rng, tier, part="all", ang=0.0):
    m = K.mx
    yard(K, 0.3 + 0.08 * tier, hx("#cdbb92"))
    # the counting-house: cream stone under a deep red roof with a gold ridge; a great coin over the door
    w, d, h, rh = [(0.3, 0.22, 0.17, 0.12), (0.34, 0.24, 0.19, 0.13), (0.44, 0.26, 0.22, 0.13)][tier - 1]
    bx, by = (-0.04 * m, 0.1) if tier < 3 else (0.0, 0.12)
    M = gable(K, bx, by, Z0, w, d, h, rh, CREAM, RED, rot=0.0, trim=GOLD)
    cube(K, "masonry", bx, by, Z0, w + 0.05, d + 0.05, 0.03, STONE_D)
    door(K, M, w, d, col=RED_D, dw=0.06, dh=0.1)
    windows(K, M, d, [-w * 0.3, w * 0.3], 0.1, col=WARM)
    cr = 0.05 + 0.012 * tier
    disc(K, "gold", bx, by - d / 2 - 0.03, Z0 + h + 0.03 + cr * 0.4, cr, GOLD, t=0.01)
    disc(K, "gold", bx, by - d / 2 - 0.045, Z0 + h + 0.03 + cr * 0.4, cr * 0.62, GOLD_L, t=0.003)
    chimney(K, bx + (w / 2 - 0.05) * m, by + 0.05, Z0 + h, 0.16 + 0.03 * tier, col=hx("#a8553c"))
    # a chest of coin by the door, ingots stacked (more each tier)
    cube(K, "wood", bx - 0.22 * m, by - 0.24, Z0, 0.09, 0.07, 0.06, WOOD_D)
    cube(K, "gold", bx - 0.22 * m, by - 0.24, Z0 + 0.06, 0.075, 0.055, 0.016, GOLD)
    for i in range(tier + 1):
        for j in range(tier + 1 - i):
            cube(K, "gold", bx + 0.24 * m + (j - (tier - i) / 2) * 0.05, by - 0.28, Z0 + i * 0.026, 0.045, 0.07, 0.024, GOLD if (i + j) % 2 else GOLD_L)
    if tier >= 2:
        # the strongroom: a round tower with a gold cone; a red and gold awning stall
        tx, ty = bx + (w / 2 + 0.1) * m, by + 0.04
        cyl(K, "masonry", tx, ty, Z0, 0.085, 0.3 + 0.08 * (tier - 2), CREAM, seg=12)
        cyl(K, "masonry", tx, ty, Z0 + 0.3 + 0.08 * (tier - 2), 0.095, 0.02, STONE_D, seg=12)
        pyr(K, "gold", tx, ty, Z0 + 0.32 + 0.08 * (tier - 2), 0.1, 0.16, GOLD, seg=12, rot=0.0)
        cube(K, "glow", tx, ty - 0.086, Z0 + 0.2, 0.025, 0.008, 0.045, WARM)
        sx, sy = bx - 0.34 * m, by - 0.04
        for a in (-1, 1):
            for b in (-1, 1):
                cyl(K, "wood", sx + a * 0.07, sy + b * 0.05, Z0, 0.007, 0.13, WOOD_D, seg=5)
        for k in range(4):
            mbox(K, "fabric", Matrix.Translation((sx - 0.06 + 0.04 * k, sy, Z0 + 0.15)) @ Matrix.Rotation(-0.35, 4, "X") @ Matrix.Diagonal((0.041, 0.15, 0.01, 1)), RED if k % 2 == 0 else GOLD_L)
        cube(K, "wood", sx, sy, Z0, 0.14, 0.08, 0.05, WOOD)
    if tier >= 3:
        # the great mint: a gold dome on a drum over the hall, a porch of columns, a second tower, braziers
        cyl(K, "masonry", bx, by, Z0 + h + rh * 0.55, 0.1, 0.1, CREAM, seg=14)
        ball(K, "gold", bx, by, Z0 + h + rh * 0.55 + 0.1, 0.105, GOLD, rng, sz=0.95, jit=0.0, sub=3)
        cyl(K, "gold", bx, by, Z0 + h + rh * 0.55 + 0.19, 0.012, 0.07, GOLD_L, seg=6)
        for k in range(4):
            cyl(K, "masonry", bx - w * 0.36 + w * 0.24 * k, by - d / 2 - 0.05, Z0 + 0.03, 0.016, h - 0.05, MARBLE, seg=8)
        cube(K, "masonry", bx, by - d / 2 - 0.05, Z0 + h - 0.02, w * 0.86, 0.05, 0.022, STONE_L)
        tx, ty = bx - (w / 2 + 0.1) * m, by + 0.06
        cyl(K, "masonry", tx, ty, Z0, 0.075, 0.3, CREAM, seg=12)
        pyr(K, "gold", tx, ty, Z0 + 0.3, 0.09, 0.14, GOLD, seg=12, rot=0.0)
        for s in (-1, 1):
            cyl(K, "masonry", bx + s * 0.14, by - 0.36, Z0, 0.022, 0.06, STONE_D, seg=8)
            ball(K, "lamp", bx + s * 0.14, by - 0.36, Z0 + 0.075, 0.02, hx("#ff9a3a"), rng, sz=1.3, jit=0.2, sub=1)
            K.mark("light", bx + s * 0.14, by - 0.36, Z0 + 0.075, r=0.1)
    pole(K, bx - (w / 2 + 0.02) * m, by - d / 2 - 0.02, 0.3 + 0.05 * tier)

def library(K, rng, tier, part="all", ang=0.0):
    m = K.mx
    yard(K, 0.3 + 0.08 * tier, hx("#c2c4c8"))
    # the hall: marble under a steep royal-blue roof, tall lit windows
    w, d, h, rh = [(0.3, 0.2, 0.18, 0.19), (0.34, 0.22, 0.2, 0.21), (0.4, 0.24, 0.23, 0.23)][tier - 1]
    bx, by = 0.06 * m, 0.1
    M = gable(K, bx, by, Z0, w, d, h, rh, MARBLE, BLUE, rot=0.0, trim=BLUE_D)
    cube(K, "masonry", bx, by, Z0, w + 0.05, d + 0.05, 0.03, MARBLE_D)
    door(K, M, w, d, col=BLUE_D, dw=0.055, dh=0.1)
    windows(K, M, d, [-w * 0.32, w * 0.32] if tier == 1 else [-w * 0.34, -w * 0.18, w * 0.18, w * 0.34], 0.115, col=hx("#ffe29a"), ww=0.028, wh=0.08)
    # the reading tower: round, a blue cone, a cyan light at its top (taller each tier)
    th = 0.36 + 0.14 * (tier - 1)
    tx, ty = bx - (w / 2 + 0.07) * m, by + 0.03
    cyl(K, "masonry", tx, ty, Z0, 0.09, th, MARBLE, seg=12)
    for k in range(tier + 1):
        cyl(K, "masonry", tx, ty, Z0 + th * (k + 1) / (tier + 2), 0.096, 0.012, MARBLE_D, seg=12)
        cube(K, "glow", tx, ty - 0.09, Z0 + th * (k + 0.45) / (tier + 2) + 0.03, 0.024, 0.008, 0.04, hx("#ffe29a"))
    cyl(K, "masonry", tx, ty, Z0 + th, 0.105, 0.022, MARBLE_D, seg=12)
    if tier < 3:
        pyr(K, "paint", tx, ty, Z0 + th + 0.022, 0.11, 0.2, BLUE, seg=12, rot=0.0)
        ball(K, "lamp", tx, ty, Z0 + th + 0.235, 0.02, CYAN, rng, jit=0.0, sub=2)
        K.mark("light", tx, ty, Z0 + th + 0.235, r=0.12, tint="cyan")
    else:
        # tier 3: an observatory dome with a brass telescope and a great cyan orb
        ball(K, "paint", tx, ty, Z0 + th + 0.022, 0.108, BLUE, rng, sz=0.95, jit=0.0, sub=3)
        mbox(K, "gold", Matrix.Translation((tx + 0.03 * m, ty - 0.08, Z0 + th + 0.13)) @ Matrix.Rotation(-0.8, 4, "X") @ Matrix.Diagonal((0.035, 0.2, 0.035, 1)), GOLD)
        ball(K, "lamp", tx + 0.03 * m, ty - 0.15, Z0 + th + 0.2, 0.024, CYAN, rng, jit=0.0, sub=2)
        K.mark("light", tx + 0.03 * m, ty - 0.15, Z0 + th + 0.2, r=0.14, tint="cyan")
    # books outside: a lectern and crates
    cube(K, "wood", bx + 0.22 * m, by - 0.26, Z0, 0.07, 0.06, 0.05, WOOD, rot=0.3)
    cube(K, "paint", bx + 0.22 * m, by - 0.26, Z0 + 0.05, 0.055, 0.045, 0.014, RED, rot=0.3)
    cube(K, "paint", bx + 0.22 * m, by - 0.26, Z0 + 0.064, 0.05, 0.04, 0.012, BLUE, rot=0.5)
    if tier >= 2:
        # a wing with its own blue roof, a second small tower, hedges
        M2 = gable(K, bx + (w / 2 + 0.06) * m, by - 0.1, Z0, 0.2, 0.16, 0.13, 0.13, MARBLE, BLUE, rot=math.pi / 2, trim=BLUE_D)
        mbox(K, "glow", M2 @ Matrix.Translation((-0.1 - 0.002, 0, 0.08)) @ Matrix.Diagonal((0.008, 0.03, 0.05, 1)), hx("#ffe29a"))
        cube(K, "glow", bx + (w / 2 + 0.06) * m, by - 0.1 - 0.102, Z0 + 0.08, 0.03, 0.008, 0.06, hx("#ffe29a"))
        for k in range(4):
            ball(K, "foliage", bx - 0.3 * m + 0.07 * k * m, by - 0.3, Z0 + 0.02, 0.04, hx("#3f8a3c"), rng, sz=0.8, jit=0.15, sub=2)
    if tier >= 3:
        # the academy: a second tower, an armillary sphere in the court, lamps
        t2x, t2y = bx + (w / 2 + 0.2) * m, by + 0.12
        cyl(K, "masonry", t2x, t2y, Z0, 0.07, 0.4, MARBLE, seg=12)
        cyl(K, "masonry", t2x, t2y, Z0 + 0.4, 0.08, 0.018, MARBLE_D, seg=12)
        pyr(K, "paint", t2x, t2y, Z0 + 0.418, 0.085, 0.18, BLUE, seg=12, rot=0.0)
        cube(K, "glow", t2x, t2y - 0.07, Z0 + 0.26, 0.022, 0.008, 0.04, hx("#ffe29a"))
        ax, ay = bx - 0.06 * m, by - 0.36
        cyl(K, "masonry", ax, ay, Z0, 0.05, 0.05, MARBLE_D, seg=10)
        for (rx, ax_) in ((0.0, "X"), (math.pi / 2, "X"), (0.6, "Y")):
            mb = K.mb("gold"); before = set(mb.bm.faces)
            bmesh.ops.create_circle(mb.bm, cap_ends=False, segments=16, radius=0.06, matrix=Matrix.Translation((ax, ay, Z0 + 0.12)) @ Matrix.Rotation(rx, 4, ax_))
            es = [e for e in mb.bm.edges if not e.link_faces]
            r_ = bmesh.ops.extrude_edge_only(mb.bm, edges=es)
            bmesh.ops.translate(mb.bm, verts=[v for v in r_["geom"] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0.012, 0.004))
            paint(mb, mb.new_faces_since(before), GOLD)
        ball(K, "lamp", ax, ay, Z0 + 0.12, 0.022, CYAN, rng, jit=0.0, sub=2)
        K.mark("light", ax, ay, Z0 + 0.12, r=0.1, tint="cyan")
        lantern(K, bx + 0.34 * m, by - 0.36, col=CYAN)
    pole(K, bx + (w / 2 - 0.02) * m if tier == 1 else bx + 0.02 * m, by + d / 2 + 0.04, h + rh + 0.14)

def workshop(K, rng, tier=1, part="all", ang=0.0):
    """The workshop (S1's build item 8; NOT a tile building in the rules today: an extra, for the outskirts or later):
    a smithy of dark stone under a rust-red roof, a great chimney with a glowing forge mouth, an anvil, a grindstone,
    a rack of spears and shields."""
    m = K.mx
    yard(K, 0.46, hx("#8f8272"))
    M = gable(K, -0.04 * m, 0.12, Z0, 0.36, 0.24, 0.17, 0.13, hx("#8d8478"), hx("#a8482c"), rot=0.05 * m, trim=hx("#6e2c1a"))
    door(K, M, 0.36, 0.24, col=WARM2, dw=0.1, dh=0.1, off=0.06 * m, role="lamp")
    p = M @ Vector((0.06 * m, -0.13, 0.05)); K.mark("light", p.x, p.y, p.z, r=0.16)
    windows(K, M, 0.24, [-0.1 * m], 0.1)
    chimney(K, -0.16 * m, 0.2, Z0 + 0.17, 0.3, col=hx("#6a4a3c"), r=0.04)
    # the anvil on its block, the grindstone, a water trough
    cube(K, "wood", 0.2 * m, -0.2, Z0, 0.07, 0.06, 0.05, WOOD_D)
    cube(K, "metal", 0.2 * m, -0.2, Z0 + 0.05, 0.1, 0.04, 0.03, IRON)
    disc(K, "masonry", -0.3 * m, -0.18, Z0 + 0.07, 0.06, STONE_L, t=0.016)
    cube(K, "wood", -0.3 * m, -0.16, Z0, 0.1, 0.03, 0.05, WOOD)
    cube(K, "wood", 0.02 * m, -0.34, Z0, 0.14, 0.06, 0.04, WOOD_D)
    cube(K, "paint", 0.02 * m, -0.34, Z0 + 0.04, 0.12, 0.04, 0.003, hx("#2b6f80"))
    # the rack: spears and round shields
    rx, ry = 0.42 * m, 0.02
    for a in (-0.08, 0.08):
        cyl(K, "wood", rx + a, ry, Z0, 0.008, 0.2, WOOD_D, seg=5)
    cube(K, "wood", rx, ry, Z0 + 0.16, 0.2, 0.012, 0.012, WOOD_D)
    for k in range(4):
        limb(K, "wood", (rx - 0.07 + 0.045 * k, ry - 0.03, Z0), (rx - 0.07 + 0.045 * k, ry + 0.01, Z0 + 0.32), 0.004, 0.004, WOOD_L, seg=4)
        pyr(K, "metal", rx - 0.07 + 0.045 * k, ry + 0.012, Z0 + 0.32, 0.012, 0.04, hx("#c9d2d8"), seg=4)
    for k, c in enumerate((RED, BLUE, GOLD)):
        disc(K, "paint", rx - 0.06 + 0.06 * k, ry - 0.04, Z0 + 0.07, 0.035, c, t=0.006)
    lantern(K, -0.42 * m, -0.02)
    pole(K, 0.18 * m, 0.26, 0.4)

def plot(K, rng, tier=1, part="all", ang=0.0):
    """A building under way: the plot staked and corded, a scaffold round a first course, timber and stone to hand."""
    m = K.mx
    yard(K, 0.46, hx("#a88a5c"))
    c = [(-0.34, -0.24), (0.34, -0.24), (0.34, 0.26), (-0.34, 0.26)]
    for (x, y) in c:
        cyl(K, "wood", x, y, Z0, 0.01, 0.08, WOOD_D, seg=5)
    for (a, b) in zip(c, c[1:] + c[:1]):
        limb(K, "fabric", (a[0], a[1], Z0 + 0.065), (b[0], b[1], Z0 + 0.065), 0.004, 0.004, hx("#f6ecd0"), seg=4)
    cube(K, "masonry", 0.0, 0.04, Z0, 0.36, 0.26, 0.05, STONE)
    cube(K, "masonry", -0.06 * m, 0.1, Z0 + 0.05, 0.2, 0.12, 0.06, STONE_L)
    P.scaffold(K, 0.21, Z0, Z0 + 0.34, rng)
    for sx in (-1, 1):
        limb(K, "wood", (sx * 0.21, -0.19, Z0), (-sx * 0.21, -0.19, Z0 + 0.17), 0.005, 0.005, WOOD, seg=4)
    cube(K, "wood", 0.0, -0.19, Z0 + 0.175, 0.4, 0.07, 0.008, WOOD_L)
    planks(K, 0.3 * m, -0.34, 4, rot=0.2 * m, w=0.18)
    blocks(K, -0.36 * m, -0.36, 2, rng, col=STONE_L, s=0.055)
    # a ladder against the scaffold
    for s in (-0.02, 0.02):
        limb(K, "wood", (0.26 * m + s, -0.3, Z0), (0.2 * m + s, -0.2, Z0 + 0.3), 0.004, 0.004, WOOD_L, seg=4)
    for k in range(5):
        limb(K, "wood", (0.25 * m - 0.02 - 0.01 * k * m, -0.285 + 0.017 * k, Z0 + 0.04 + 0.052 * k), (0.25 * m + 0.02 - 0.01 * k * m, -0.285 + 0.017 * k, Z0 + 0.04 + 0.052 * k), 0.003, 0.003, WOOD_L, seg=4)
    K.mark("timer", 0, 0, Z0 + 0.5)

# ------------------------------------------------------------------ the village's outskirts (2 x 2 cell, scale 1)
def cottage(K, x, y, rng, s=1.0, rot=0.0, roof=None, lit=False):
    roof = roof or [TILE, STRAW, TILE_D, hx("#b98a4a")][rng.randrange(4)]
    s *= 1.45
    w, d, h, rh = 0.2 * s, 0.15 * s, 0.1 * s, 0.1 * s
    M = gable(K, x, y, Z0, w, d, h, rh, [CREAM, hx("#e6d6b4"), STONE_L][rng.randrange(3)], roof, rot=rot, rrole="wheat" if roof is STRAW else "paint")
    door(K, M, w, d, col=WOOD_D, dw=0.04 * s, dh=0.06 * s, off=-0.04 * s)
    if lit:
        windows(K, M, d, [0.045 * s], 0.06 * s, ww=0.03 * s, wh=0.035 * s)
    if rng.random() < 0.6:
        p = M @ Vector((w * 0.25, 0.02, h + rh * 0.5))
        chimney(K, p.x, p.y, p.z, 0.07 * s, r=0.014 * s, smoke=lit)

def outskirts(K, rng, stage, part="all", ang=0.0):
    """What gathers round a village as it builds: stage 1 (1-2 buildings), 2 (3-4), 3 (5-6), 4 (7 or more). Everything
    stands on the far side and to the sides, outside the village's own ring (map/village.mjs ring <= 0.96): the page
    draws this UNDER the village, so the village, its standard and the hosts in front are never covered."""
    m = K.mx
    # stage 1: two cottages and a garden on the left, a path stub
    cottage(K, -1.22 * m, 0.2, rng, rot=0.25 * m)
    cottage(K, -1.05 * m, 0.62, rng, s=0.9, rot=0.1 * m, lit=stage >= 3)
    rows(K, -1.36 * m, -0.16, 0.26, 0.2, 0.2 * m, 3, 4, CROP, rng)
    fence(K, [(-1.52 * m, -0.3), (-1.36 * m, -0.34), (-1.2 * m, -0.32)])
    tree(K, -1.42 * m, 0.5, 1.5, rng, "broadleaf")
    if stage >= 2:
        # cottages behind and to the right, a well, an orchard, stooks
        cottage(K, -0.5 * m, 1.12, rng, rot=-0.1 * m)
        cottage(K, 0.3 * m, 1.2, rng, s=0.95, rot=0.12 * m, lit=stage >= 3)
        cottage(K, 1.12 * m, 0.56, rng, rot=-0.3 * m)
        field(K, 1.38 * m, 0.02, 0.3, 0.3, -0.25 * m, 4, [WHEAT, WHEAT_D])
        for (x, y) in ((0.86, 1.02), (1.0, 0.9), (0.76, 1.16)):
            tree(K, x * m, y, 1.25, rng, "broadleaf")
            for k in range(3):
                ball(K, "paint", x * m + rng.uniform(-0.05, 0.05), y - 0.05, Z0 + 0.17 + rng.uniform(-0.03, 0.04), 0.014, hx("#d8402c"), rng, jit=0.0, sub=1)
        cyl(K, "masonry", -0.82 * m, 0.98, Z0, 0.05, 0.05, STONE, seg=10)
        cyl(K, "paint", -0.82 * m, 0.98, Z0 + 0.05, 0.036, 0.002, hx("#2b6f80"), seg=10)
        hay(K, 1.5 * m, 0.34, rng, r=0.055)
    if stage >= 3:
        # a street of houses round the back, market stalls on the left, a bell tower, lamps
        for (x, y, r_, s) in ((-0.1, 1.34, 0.0, 1.0), (0.72, 1.36, 0.1, 0.9), (-0.92, 1.3, -0.15, 0.9), (1.34, 0.9, -0.35, 0.9), (-1.46, 0.86, 0.3, 0.9)):
            cottage(K, x * m, y, rng, s=s, rot=r_ * m, lit=True)
        for i, (x, y) in enumerate(((-1.5, 0.12), (-1.66, 0.34))):
            for a in (-1, 1):
                for b in (-1, 1):
                    cyl(K, "wood", x * m + a * 0.07, y + b * 0.05, Z0, 0.007, 0.13, WOOD_D, seg=5)
            for k in range(4):
                mbox(K, "fabric", Matrix.Translation((x * m - 0.06 + 0.04 * k, y, Z0 + 0.15)) @ Matrix.Rotation(-0.35, 4, "X") @ Matrix.Diagonal((0.041, 0.15, 0.01, 1)), [hx("#f3efe2"), [hx("#3f9150"), hx("#e0a02c")][i]][k % 2])
            cube(K, "wood", x * m, y, Z0, 0.14, 0.08, 0.05, WOOD)
        bx, by = 0.02 * m, 1.52
        cube(K, "masonry", bx, by, Z0, 0.13, 0.13, 0.34, STONE_L)
        pyr(K, "paint", bx, by, Z0 + 0.34, 0.11, 0.16, TILE_D)
        cube(K, "glow", bx, by - 0.066, Z0 + 0.26, 0.04, 0.008, 0.05, WARM)
        K.mark("light", bx, by - 0.066, Z0 + 0.26, r=0.12)
        lantern(K, -1.02 * m, -0.04); lantern(K, 1.0 * m, 0.24)
    if stage >= 4:
        # a watchtower on the right, a long hall behind, more houses and gardens, lit streets
        tx, ty = 1.56 * m, 0.62
        for (a, b) in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            limb(K, "wood", (tx + a * 0.08, ty + b * 0.07, Z0), (tx + a * 0.05, ty + b * 0.045, Z0 + 0.42), 0.011, 0.009, WOOD)
        cube(K, "wood", tx, ty, Z0 + 0.42, 0.17, 0.15, 0.02, WOOD_D)
        cube(K, "wood", tx, ty, Z0 + 0.44, 0.15, 0.13, 0.05, WOOD)
        pyr(K, "wheat", tx, ty, Z0 + 0.55, 0.14, 0.11, STRAW)
        for (a, b) in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            cyl(K, "wood", tx + a * 0.07, ty + b * 0.06, Z0 + 0.49, 0.006, 0.07, WOOD_D, seg=4)
        M = gable(K, -0.62 * m, 1.56, Z0, 0.4, 0.2, 0.15, 0.14, STONE_L, TILE, rot=-0.08 * m, trim=TILE_D)
        windows(K, M, 0.2, [-0.12, 0.0, 0.12], 0.09)
        for (x, y, r_, s) in ((1.02, 1.24, -0.2, 0.9), (-1.3, 1.16, 0.25, 0.95), (0.44, 1.6, 0.0, 0.9), (-1.72, 0.58, 0.35, 0.85)):
            cottage(K, x * m, y, rng, s=s, rot=r_ * m, lit=True)
        rows(K, 1.66 * m, 0.12, 0.24, 0.2, -0.3 * m, 3, 4, hx("#d8542c"), rng)
        field(K, -1.7 * m, -0.1, 0.24, 0.26, 0.3 * m, 3, [CROP, CROP_D], role="foliage")
        lantern(K, -0.36 * m, 1.34); lantern(K, 0.56 * m, 1.3); lantern(K, 1.3 * m, 0.52)

# ------------------------------------------------------------------ the list
KINDS = {"farm": (farm, 0), "lumber": (lumber, 1), "quarry": (quarry, 2), "mine": (mine, 3), "mint": (mint, 4), "library": (library, 5)}

def jobs():
    """name -> dict(fn, kind, tier, variant, part, ang, cell, scale, catcher)."""
    out = {}
    for kind, (fn, item) in KINDS.items():
        for tier in (1, 2, 3):
            for var in ("a", "b"):
                out[f"{kind}_{tier}_{var}"] = dict(fn=fn, kind=kind, item=item, tier=tier, variant=var)
                if kind == "farm" and tier >= 2:
                    # the same picture without its sails: the page turns the sail frames over it
                    out[f"{kind}_{tier}_{var}_base"] = dict(fn=fn, kind=kind, item=item, tier=tier, variant=var, part="base")
    for var in ("a", "b"):
        out[f"plot_{var}"] = dict(fn=plot, kind="plot", item=None, tier=0, variant=var)
    for var in ("a", "b"):
        out[f"workshop_1_{var}"] = dict(fn=workshop, kind="workshop", item=8, tier=1, variant=var)
    # the sails alone, a quarter turn: the camera is orthographic, so one set serves a mill anywhere on its tile
    for size, tier in (("s", 2), ("l", 3)):
        for k in range(SAIL_FRAMES):
            out[f"sails_{size}_{k}"] = dict(fn=farm, kind="sails", item=None, tier=tier, variant="a", part="sails", ang=0.5 + k * (math.pi / 2) / SAIL_FRAMES, size=size, frame=k, nocatch=True)
    for stage in (1, 2, 3, 4):
        for var in ("a", "b"):
            out[f"grow_{stage}_{var}"] = dict(fn=outskirts, kind="grow", item=None, tier=stage, variant=var, big=True)
    return out

def project(x, y, z, s, cell):
    """A builder's point -> @1x cell pixels, after the kit's scale s about (0, 0, Z0)."""
    X, Y, Zr = s * x, s * y, s * (z - Z0)
    return [round(cell[2] + C.PPU1 * X, 1), round(cell[3] - C.PPU1 * (C.SQ * Y + math.cos(C.ELEV) * (Zr + Z0 - ZREF)), 1)]

# the height the cell's anchor row looks at: the world's z = 0 (calibrated by the "calib" job: lamps at (0, 0, Z0),
# (0.5, 0, Z0), (0, 0.5, Z0), (0, 0, Z0 + 0.5) land on (43.75, 55.0), (65.75, 55.0), (43.75, 38.0), (43.75, 40.5)), so
# the hex's centre ON THE GROUND is (44, 55.1) in the cell, as in the terrain tiles' cells
ZREF = 0.0

def catcher(r):
    mb = C.MB("catcher", ["ground"])
    vs = [mb.bm.verts.new(Vector((r * math.cos(math.radians(90 + 60 * k)), r * math.sin(math.radians(90 + 60 * k)), Z0))) for k in range(6)]
    mb.bm.faces.new(vs)
    ob = mb.link(); ob.is_shadow_catcher = True
    ob.data.materials.append(RA.material("ground"))
    return ob

def main():
    RA.setup()
    if os.environ.get("BLD_CPU"):
        bpy.context.scene.cycles.device = "CPU"
    bpy.context.scene.cycles.transparent_max_bounces = 16
    materials()
    raw = os.path.join(OUT, "_raw")
    os.makedirs(raw, exist_ok=True)
    for sub in ("@2x", "@1x", "@0.5x"):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
    meta = {}
    J = jobs()
    if ONLY and "calib" in ONLY:
        J = {"calib": dict(fn=lambda K, rng, tier, part="all", ang=0.0: [ball(K, "lamp", x, y, z, 0.02, WARM, rng, jit=0.0, sub=1) for (x, y, z) in ((0, 0, Z0), (0.5, 0, Z0), (0, 0.5, Z0), (0, 0, Z0 + 0.5))], kind="calib", item=None, tier=0, variant="a", nocatch=True)}
    for name, j in J.items():
        if ONLY and name not in ONLY and j["kind"] not in ONLY and "_".join(name.split("_")[:2]) not in ONLY:
            continue
        big = j.get("big", False)
        cell = BIG if big else CELL
        P.fresh()
        if big:
            keep = (C.TOP_U, C.BOT_U, C.W_U)
            C.TOP_U, C.BOT_U, C.W_U = BIG[3] / 44, (BIG[1] - BIG[3]) / 44, BIG[0] / 44
        C.camera(C.PPU1 * MASTER)
        if big:
            C.TOP_U, C.BOT_U, C.W_U = keep
        C.sun(2.7, 2.5, color=(1.0, 0.94, 0.84), direction=(0.55, 0.5, -1.0))
        if not j.get("nocatch"):
            catcher(1.9 if big else 0.95)
        K = Kit(mirror=1 if j["variant"] == "a" else -1)
        j["fn"](K, random.Random(name.replace("_base", "")), j["tier"], part=j.get("part", "all"), ang=j.get("ang", 0.5))
        s = 1.0 if big or j["kind"] == "calib" else SCALES.get("_".join(name.split("_")[:2]), SCALE)
        K.link(s)
        path = os.path.join(raw, name + ".png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        px = RA.grade(C.load_px(path))
        # the faint alpha the render leaves over the whole cell (the catcher's haze, the denoiser's edge) is taken off:
        # a sprite is its building and its cast shadow alone, and its box is tight
        cut = 0.06
        px[..., 3] = np.clip((px[..., 3] - cut) / (1 - cut), 0, 1)
        px[0, :, 3] = px[-1, :, 3] = px[:, 0, 3] = px[:, -1, 3] = 0
        for sub, k in (("@2x", MASTER // 2), ("@1x", MASTER), ("@0.5x", MASTER * 2)):
            C.save_px(px if k == 1 else C.downsample(px, k), os.path.join(OUT, sub, name + ".png"))
        ys, xs = np.where(px[..., 3] > 2 / 255)
        f = MASTER
        box = [max(0, int(xs.min() // f) - 1), max(0, int(ys.min() // f) - 1), min(cell[0], int(-(-(xs.max() + 1) // f)) + 1), min(cell[1], int(-(-(ys.max() + 1) // f)) + 1)] if len(xs) else [0, 0, 0, 0]
        # the solid part (alpha over a half: the building without its soft shadow), for the footprint and the height
        ys2, xs2 = np.where(px[..., 3] > 0.5)
        solid = [int(xs2.min() // f), int(ys2.min() // f), int(-(-(xs2.max() + 1) // f)), int(-(-(ys2.max() + 1) // f))] if len(xs2) else box
        fx = [dict(kind=k, at=project(x, y, z, s, cell), **{a: (round(b * s * C.PPU1, 1) if a == "r" else b) for a, b in e.items()}) for (k, x, y, z, e) in K.fx]
        meta[name] = dict(scale=s, kind=j["kind"], item=j["item"], tier=j["tier"], variant=j["variant"], part=j.get("part", "all"), cell=[cell[0], cell[1]], anchor=[cell[2], cell[3]], box=box, solid=solid, fx=fx)
        if "frame" in j:
            meta[name].update(size=j["size"], frame=j["frame"], hub=fx[0]["at"] if fx else None)
        print("RENDERED building", name, box, flush=True)
    mp = os.path.join(OUT, "meta.json")
    old = json.load(open(mp)) if os.path.exists(mp) else {}
    old.update(meta)
    json.dump(old, open(mp, "w"), indent=0, sort_keys=True)

if __name__ == "__main__":
    main()
