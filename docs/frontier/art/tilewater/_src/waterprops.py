# Wylls on-water props (tile-water, 2026-12-08): decoration that floats or stands on a water tile, in the on-tile props'
# own pipeline (../../tileprops/_src/tileprops3d.py: same camera, sun, world light, materials, grade, shadow catcher and
# cell — 88 x 104 px at @1x, anchor (44, 62)); this file only adds builders. VISUAL ONLY: nothing here is a rule, a
# yield or a site (a boat fishes nothing; a buoy marks nothing).
#   p_boat  p_buoy  p_cattails  p_rocks  p_driftwood  p_lotus  p_swans
# No nation's colour is used for cloth or paint (cream, moss green, amber).
#   blender -b --factory-startup --python waterprops.py -- [samples] [only,names]
#   TILEPROPS_CPU=1 TILEPROPS_MASTER=2 …  (as tileprops3d.py)      ./export.sh
import sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
sys.path.insert(0, os.path.join(HERE, "..", "..", "paths", "_src"))
sys.path.insert(0, os.environ.get("TILEPROPS_SRC") or os.path.join(HERE, "..", "..", "tileprops", "_src"))
os.environ.setdefault("TILEPROPS_OUT", os.path.join(HERE, "..", "_out_props"))
import common as C
import tileprops3d as TP
hx, mul, mix = C.hx, C.mul, C.mix
cyl, cube, ball, paint = TP.cyl, TP.cube, TP.ball, TP.paint
limb, lump, rot_cube = TP.limb, TP.lump, TP.rot_cube
ZW = TP.ZW
WOOD, WOOD_D = TP.WOOD, TP.WOOD_D
CREAM, MOSS, AMBER, FOAM = hx("#f3ead2"), hx("#4f8a4a"), hx("#f2a83a"), hx("#eef8f6")

def foam(K, rng, pts, r=0.04):
    for (x, y) in pts:
        ball(K, "flower", x, y, ZW + 0.006, r, FOAM, rng, sz=0.3, jit=0.3, sub=1)

def ring(rng, n, r0, r1, sq=0.8):
    for _ in range(n):
        a, d = rng.random() * math.tau, rng.uniform(r0, r1)
        yield d * math.cos(a), d * math.sin(a) * sq

def p_boat(K, rng):
    """A small fishing boat: a tarred hull, a cream sail with a moss stripe, a net over the side."""
    z = ZW
    for i in range(7):                       # the hull: ribs of planks, fuller amidships
        x = -0.36 + i * 0.12
        w = 0.15 * math.sin((i + 0.8) / 7.6 * math.pi) + 0.03
        cube(K, "wood", x, 0, z + 0.02, 0.125, w * 2, 0.11, WOOD if i % 2 else hx("#74522f"))
    limb(K, "wood", (-0.46, 0, z + 0.1), (0.5, 0, z + 0.13), 0.03, 0.03, WOOD_D, seg=5)           # the gunwale's line
    limb(K, "wood", (0.02, 0, z + 0.08), (0.02, 0, z + 0.74), 0.026, 0.016, WOOD_D, seg=6)        # the mast
    limb(K, "wood", (-0.2, 0.02, z + 0.66), (0.26, 0.02, z + 0.6), 0.014, 0.014, WOOD_D, seg=5)   # the yard
    for i in range(4):                       # the sail, in four cloths
        rot_cube(K, "fabric", (-0.14 + 0.115 * i, 0.03, z + 0.42), (0.11, 0.012, 0.36 - 0.03 * i), MOSS if i == 1 else CREAM, ry=0.08)
    for i in range(5):                       # the net's floats
        ball(K, "paint", -0.42 - 0.06 * i, -0.1 - 0.03 * i, z + 0.012, 0.028, AMBER, rng, jit=0.0, sub=1)
    foam(K, rng, [(-0.5 + 0.2 * k, -0.2 - 0.02 * (k % 2)) for k in range(6)])

def p_buoy(K, rng):
    """A marker buoy: an amber and cream float with a lamp on a short mast, leaning in the swell."""
    z = ZW
    cyl(K, "paint", 0, 0, z, 0.2, 0.12, AMBER, seg=10, r2=0.17)
    cyl(K, "paint", 0, 0, z + 0.12, 0.17, 0.1, CREAM, seg=10, r2=0.12)
    cyl(K, "paint", 0, 0, z + 0.22, 0.12, 0.08, AMBER, seg=10, r2=0.06)
    limb(K, "metal", (0, 0, z + 0.28), (0.05, 0, z + 0.62), 0.022, 0.018, hx("#3b3329"), seg=5)
    cube(K, "metal", 0.05, 0, z + 0.6, 0.11, 0.11, 0.035, hx("#3b3329"))
    ball(K, "glow", 0.05, 0, z + 0.7, 0.07, hx("#ffe9a0"), rng, jit=0.0, sub=2)
    foam(K, rng, [(0.26 * math.cos(a), 0.2 * math.sin(a)) for a in (0.3, 1.4, 2.6, 3.7, 4.9, 5.8)])

def p_cattails(K, rng):
    """A stand of cattails: tall green blades, brown heads."""
    for (x, y) in ring(rng, 16, 0.0, 0.42):
        h = rng.uniform(0.4, 0.7)
        lean = rng.uniform(-0.06, 0.06)
        limb(K, "foliage", (x, y, ZW), (x + lean, y, ZW + h), 0.016, 0.008, mul(hx("#6f9a3c"), rng.uniform(0.85, 1.15)), seg=4)
        if rng.random() < 0.6:
            limb(K, "wood", (x + lean * 0.8, y, ZW + h * 0.78), (x + lean, y, ZW + h * 0.98), 0.03, 0.028, hx("#6a4326"), seg=6)
    for (x, y) in ring(rng, 12, 0.1, 0.5):
        h = rng.uniform(0.2, 0.4)
        limb(K, "foliage", (x, y, ZW), (x + rng.uniform(-0.12, 0.12), y, ZW + h), 0.02, 0.004, mul(hx("#86b04a"), rng.uniform(0.85, 1.1)), seg=4)

def p_rocks(K, rng):
    """Wet rocks breaking the surface, foam round them, two gulls."""
    pal = [hx("#5c6872"), hx("#4a5560"), hx("#6e7a84")]
    spots = ((-0.14, 0.05, 0.2), (0.2, -0.08, 0.15), (-0.34, -0.16, 0.1), (0.08, 0.24, 0.09))
    for (x, y, r) in spots:
        C.rock(K.mb("mrock"), x, y, ZW + r * 0.25, r, rng, pal, flat=0.7)
        foam(K, rng, [(x + r * 1.15 * math.cos(k * 1.05), y + r * 1.0 * math.sin(k * 1.05)) for k in range(6)], r=0.03)
    for (x, y, r) in spots[:2]:              # a gull on each of the larger rocks
        lump(K, "paint", x, y, ZW + r * 0.95, 0.05, hx("#e6e6dc"), hx("#ffffff"), rng, sz=0.8, jit=0.05, sub=2, sx=1.5)
        ball(K, "paint", x + 0.06, y, ZW + r * 0.95 + 0.04, 0.025, hx("#ffffff"), rng, jit=0.0, sub=1)
        ball(K, "paint", x + 0.09, y, ZW + r * 0.95 + 0.035, 0.012, AMBER, rng, jit=0.0, sub=1)

def p_driftwood(K, rng):
    """A drifting trunk, pale and barkless, a branch or two still on it, weed caught against it."""
    z = ZW + 0.04
    pale, grey = hx("#c9b79a"), hx("#9a8a72")
    limb(K, "wood", (-0.52, -0.04, z), (0.46, 0.06, z + 0.03), 0.075, 0.05, pale, seg=7)
    limb(K, "wood", (-0.52, -0.04, z), (-0.62, -0.1, z + 0.02), 0.08, 0.1, grey, seg=7)                      # the root end
    for (x0, a, l) in ((-0.1, 1.1, 0.3), (0.2, 0.8, 0.22), (0.0, -1.0, 0.16)):
        limb(K, "wood", (x0, 0, z + 0.03), (x0 + l * math.cos(a) * 0.6, l * math.sin(a) * 0.5, z + 0.05 + l * 0.7), 0.028, 0.01, grey, seg=5)
    for (x, y) in ((-0.3, -0.12), (0.0, -0.12), (0.26, -0.06)):
        ball(K, "foliage", x, y, ZW + 0.01, 0.07, hx("#5f9a48"), rng, sz=0.25, jit=0.3, sub=1)
    foam(K, rng, [(-0.5 + 0.25 * k, -0.16) for k in range(5)], r=0.03)

def p_lotus(K, rng):
    """Lotus: broad pads lifted off the water, large pink blooms on stalks, a seed head."""
    for (x, y) in ring(rng, 10, 0.05, 0.56):
        r, h = rng.uniform(0.12, 0.18), rng.uniform(0.0, 0.1)
        if h > 0.03:
            limb(K, "foliage", (x, y, ZW), (x, y, ZW + h), 0.012, 0.012, hx("#4f8a3a"), seg=4)
        cyl(K, "glow", x, y, ZW + h + 0.002, r, 0.01, mul(hx("#3fa84a"), rng.uniform(0.8, 1.1)), seg=10)
    for (x, y) in ring(rng, 5, 0.0, 0.42):
        h = rng.uniform(0.16, 0.3)
        limb(K, "foliage", (x, y, ZW), (x, y, ZW + h), 0.012, 0.012, hx("#4f8a3a"), seg=4)
        for k in range(6):
            a = k * math.tau / 6
            ball(K, "glow", x + 0.05 * math.cos(a), y + 0.05 * math.sin(a), ZW + h + 0.03, 0.045, hx("#ff8ac0"), rng, sz=1.3, jit=0.05, sub=1)
        ball(K, "glow", x, y, ZW + h + 0.05, 0.03, hx("#ffe36a"), rng, jit=0.0, sub=1)

def p_swans(K, rng):
    """Two swans: white bodies, curved necks, amber bills; rings on the water behind them."""
    for (x, y, s, f) in ((-0.2, 0.06, 1.0, 1), (0.24, -0.12, 0.85, -1)):
        lump(K, "paint", x, y, ZW + 0.07 * s, 0.13 * s, hx("#dfe6ea"), hx("#ffffff"), rng, sz=0.7, jit=0.05, sub=2, sx=1.5)
        limb(K, "paint", (x - f * 0.2 * s, y, ZW + 0.1 * s), (x - f * 0.26 * s, y, ZW + 0.17 * s), 0.05 * s, 0.01, hx("#f4f8fa"), seg=6)      # the tail
        pts = [(x + f * 0.12 * s, ZW + 0.1 * s), (x + f * 0.17 * s, ZW + 0.2 * s), (x + f * 0.14 * s, ZW + 0.3 * s), (x + f * 0.18 * s, ZW + 0.36 * s)]
        for (a, b) in zip(pts, pts[1:]):
            limb(K, "paint", (a[0], y, a[1]), (b[0], y, b[1]), 0.03 * s, 0.026 * s, hx("#ffffff"), seg=6)
        ball(K, "paint", pts[-1][0] + f * 0.02 * s, y, pts[-1][1], 0.04 * s, hx("#ffffff"), rng, jit=0.0, sub=2)
        limb(K, "paint", (pts[-1][0] + f * 0.04 * s, y, pts[-1][1] - 0.005), (pts[-1][0] + f * 0.1 * s, y, pts[-1][1] - 0.025), 0.016 * s, 0.006, AMBER, seg=5)
        foam(K, rng, [(x - f * (0.3 + 0.08 * k) * s, y + 0.05 * (k % 2) - 0.02) for k in range(3)], r=0.025)

NAMES = ("p_boat", "p_buoy", "p_cattails", "p_rocks", "p_driftwood", "p_lotus", "p_swans")
def jobs():
    return {n: (globals()[n], ZW) for n in NAMES}
TP.jobs = jobs
TP.SCALE.update({"p": 1.2, "p_boat": 1.15, "p_cattails": 1.15, "p_swans": 1.25})

if __name__ == "__main__":
    TP.main()
