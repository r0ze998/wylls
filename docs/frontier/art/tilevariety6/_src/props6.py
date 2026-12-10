# Wylls on-tile props, tile-variety-6 (2026-12-10, owner 「タイル、上のデザイン、演出。増やしていこう」): the rows of
# reports/tile-variety.md still open — crystal OUTCROPS (Q-TV-11 ★: visual only, the card keeps the land's own name) and
# exploration marks of nobody's (a cairn, a lone standing stone, old survey stakes). VISUAL ONLY: no rule, reward, site.
# Built on tile-props' own builder (../../tileprops/_src/tileprops3d.py: same camera, sun, materials, grade, cell 88 x 104
# @1x, anchor (44, 62), shadow catcher, alpha cut, boxes.json) — this file only adds builders and runs its main().
#   outcrop_<emerald|rose|lime>  low crystal outcrops breaking through bedrock: LYING with the ground (flat props, baked
#                                into the still ground bitmap), so they read as land, not as a landmark or a resource mark
#   cairn                        a waymark of piled flat stones, a pale rag on a stick, two small cairns beside it
#   menhir                       one tall grey standing stone, lichen and a cut spiral, two fallen ones (no glow: the
#                                monolith is the glowing one)
#   stakes                       old survey stakes of plain wood in a line, a cord between them, a surveyor's tripod
#                                (no nation colour: a nation's own stakes are map/pathtiles survey_<n>)
# Main colours (docs/frontier/TILE-PROPS.md "Colour rule"): every one >= 20 dE76 from the six nation colours.
#   blender -b --factory-startup --python props6.py -- [samples] [only,names]
#   TILEPROPS_CPU=1 TILEPROPS_MASTER=2 TILEPROPS_OUT=… blender …   then ./export.sh
import sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tileprops", "_src"))
os.environ.setdefault("TILEPROPS_OUT", os.path.join(HERE, "..", "_out_props"))
import tileprops3d as TP
C, P, hx, Z0 = TP.C, TP.P, TP.hx, TP.Z0
cyl, cube, ball, paint = TP.cyl, TP.cube, TP.ball, TP.paint

def outcrop(K, rng, lo, hi, rock=hx("#5a5e66")):
    """Crystals breaking through low bedrock slabs, in three or four clusters spread over the hex — short (a third of a
    landmark crystal's height), so they lie with the land."""
    for _ in range(9):
        a, d = rng.random() * math.tau, rng.uniform(0.05, 0.55)
        C.rock(K.mb("mrock"), d * math.cos(a), d * math.sin(a) * 0.85, Z0 + 0.01, rng.uniform(0.08, 0.14), rng, [rock, C.mul(rock, 1.18)], flat=0.35)
    spots = [(-0.26, 0.12), (0.24, 0.16), (0.02, -0.22), (-0.34, -0.22), (0.38, -0.12)]
    for k, (cx, cy) in enumerate(spots[:rng.randint(4, 5)]):
        n = rng.randint(4, 6)
        for i in range(n):
            x, y = cx + rng.uniform(-0.07, 0.07), cy + rng.uniform(-0.06, 0.06)
            h = (0.34 if i == 0 else rng.uniform(0.14, 0.26)) * (1.0 if k < 2 else 0.8)
            lean = rng.uniform(-0.35, 0.35)
            TP.spire(K, (x, y, Z0), (x + lean * h, y + rng.uniform(-0.05, 0.05), Z0 + h), (0.06 if i == 0 else rng.uniform(0.03, 0.045)), lo, hi)
    for _ in range(14):
        a, d = rng.random() * math.tau, rng.uniform(0.15, 0.62)
        x, y = d * math.cos(a), d * math.sin(a) * 0.85
        TP.spire(K, (x, y, Z0), (x + rng.uniform(-0.02, 0.02), y, Z0 + rng.uniform(0.04, 0.09)), 0.018, lo, hi)

def cairn(K, rng):
    """A waymark: flat stones piled in a tapering stack, a pale rag on a stick at its top, two small cairns beside it."""
    grey = [hx("#8a8f96"), hx("#9aa0a6"), hx("#7a7f88")]
    def stack(x, y, n, r0, h0):
        z = Z0
        for i in range(n):
            r = r0 * (1 - 0.11 * i) * rng.uniform(0.9, 1.08)
            hh = h0 * rng.uniform(0.85, 1.15)
            C.rock(K.mb("mrock"), x + rng.uniform(-0.015, 0.015), y + rng.uniform(-0.012, 0.012), z + hh * 0.5, r, rng, [grey[i % 3], C.mul(grey[i % 3], 1.12)], flat=0.42)
            z += hh
        return z
    top = stack(0.0, 0.02, 8, 0.2, 0.1)
    cyl(K, "wood", 0.0, 0.02, top - 0.04, 0.012, 0.34, TP.WOOD_D, seg=6)
    cube(K, "fabric", 0.05, 0.016, top + 0.18, 0.1, 0.006, 0.075, hx("#efe6cf"), rot=0.3)
    stack(-0.38, -0.16, 4, 0.1, 0.06)
    stack(0.36, -0.2, 3, 0.09, 0.055)
    TP.rubble(K, rng, 7, 0.2, 0.55, col=grey[1], size=0.05)
    TP.grass(K, rng, 10, 0.6, col=hx("#7d9a48"))

def menhir(K, rng):
    """One tall grey standing stone, leaning a little, lichen on it and a spiral cut into its face; two fallen stones."""
    grey, lichen, cut = hx("#7a7f88"), hx("#9aaa5a"), hx("#4a4e56")
    TP.limb(K, "mrock", (0.0, 0.04, Z0 - 0.02), (0.06, 0.04, Z0 + 1.05), 0.17, 0.09, grey, seg=7)
    for i in range(10):     # lichen patches
        a, z = rng.uniform(-1.2, 1.2), rng.uniform(0.1, 0.8)
        r = 0.16 - 0.07 * z
        ball(K, "foliage", math.sin(a) * r + 0.06 * z, 0.04 - math.cos(a) * r * 0.9, Z0 + z, 0.035, lichen, rng, sz=0.5)
    for i in range(14):     # the spiral, on the face toward the camera
        t = i / 13
        a, rr = t * 3.4 * math.pi, 0.02 + 0.06 * t
        cube(K, "mrock", 0.03 + rr * math.cos(a), -0.1 - 0.02 * t, Z0 + 0.58 + rr * math.sin(a), 0.022, 0.012, 0.022, cut)
    TP.limb(K, "mrock", (-0.46, -0.06, Z0 + 0.06), (-0.16, -0.24, Z0 + 0.07), 0.08, 0.065, C.mul(grey, 0.95), seg=6)
    TP.limb(K, "mrock", (0.3, -0.3, Z0 + 0.05), (0.52, -0.1, Z0 + 0.05), 0.065, 0.05, C.mul(grey, 1.05), seg=6)
    TP.rubble(K, rng, 6, 0.2, 0.55, col=hx("#8a8f96"), size=0.045)
    TP.grass(K, rng, 14, 0.6, col=hx("#6f9a58"))

def stakes(K, rng):
    """Old survey stakes: plain wooden stakes in a line across the hex with a cord between them and white tags; a
    surveyor's tripod with a brass sight beside the line."""
    wood, cord, tag = hx("#8a6440"), hx("#d8c8a0"), hx("#f2eee2")
    pts = [(-0.55, 0.22), (-0.28, 0.1), (0.0, -0.02), (0.28, -0.14), (0.55, -0.26)]
    tops = []
    for (x, y) in pts:
        h = rng.uniform(0.3, 0.38)
        TP.limb(K, "wood", (x, y, Z0 - 0.02), (x + rng.uniform(-0.02, 0.02), y, Z0 + h), 0.03, 0.022, wood, seg=4)
        cube(K, "fabric", x + 0.025, y - 0.02, Z0 + h - 0.09, 0.05, 0.006, 0.05, tag, rot=0.4)
        tops.append((x, y, Z0 + h - 0.03))
    for a, b in zip(tops, tops[1:]):
        TP.limb(K, "fabric", a, b, 0.006, 0.006, cord, seg=4)
    tx, ty = 0.06, 0.3          # the tripod
    for k in range(3):
        ang = math.radians(90 + 120 * k)
        TP.limb(K, "wood", (tx + 0.15 * math.cos(ang), ty + 0.12 * math.sin(ang), Z0), (tx, ty, Z0 + 0.42), 0.012, 0.01, TP.WOOD_D, seg=4)
    cyl(K, "metal", tx - 0.06, ty, Z0 + 0.42, 0.028, 0.05, hx("#b08a3a"), seg=8)
    TP.limb(K, "metal", (tx - 0.1, ty, Z0 + 0.47), (tx + 0.1, ty, Z0 + 0.5), 0.02, 0.016, hx("#b08a3a"), seg=8)
    TP.rubble(K, rng, 5, 0.2, 0.6, col=hx("#9c8d72"), size=0.04)
    TP.grass(K, rng, 16, 0.65, col=hx("#7d9a48"))

def jobs():
    T = lambda fn: (fn, Z0)
    return {
        "outcrop_emerald": T(lambda K, r: outcrop(K, r, hx("#0e7a5a"), hx("#7dffd0"))),
        "outcrop_rose": T(lambda K, r: outcrop(K, r, hx("#b8246e"), hx("#ffb0dc"))),
        "outcrop_smoke": T(lambda K, r: outcrop(K, r, hx("#4f9a14"), hx("#e4ff8a"), rock=hx("#5a5448"))),
        "cairn": T(cairn), "menhir": T(menhir), "stakes": T(stakes),
    }

if __name__ == "__main__":
    TP.jobs = jobs
    TP.SCALE.update({"outcrop": 1.25, "cairn": 1.2, "menhir": 1.2, "stakes": 1.2})
    TP.main()
