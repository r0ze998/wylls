# Wylls tile-variety: small ON-TILE props (decoration only, no rule effect), in the map art's own pipeline
# (style A, 2.5D diorama): the same Cycles world light, sun, orthographic map camera, vertex-colour materials,
# grade and one-tile cell (88 x 104 px at @1x, anchor (44, 62)) as docs/frontier/art/paths/_src/paths3d.py, whose
# helpers (Kit, cyl, cube, ball, catcher, materials) this file reuses. The ground is a shadow catcher.
#   blender -b --factory-startup --python props3d.py -- [samples] [only,names]
#   PROPS_CPU=1 / PROPS_MASTER=2 / PROPS_OUT=dir as paths3d.py's PATHS_* switches; PROPS_SCALE=1.5 for the shipped
#   decor (art/decor: drawn at one tile cell, no scaling in the client). Metal hung headless on the 2026-12-08 Mac: use PROPS_CPU=1.
# Each prop is SMALL (inside ~0.35 hex radius of the cell centre) so the client can place 1-3 of them per tile at a
# seeded offset (the tile's hex hash), away from the tile centre where villages and hosts stand.
import bpy, sys, os, math, random
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "paths", "_src"))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
os.environ.setdefault("PATHS_MASTER", os.environ.get("PROPS_MASTER", "2"))
import paths3d as P
import common as C
import render_a as RA
hx = C.hx
ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RA.SAMPLES = int(ARGV[0]) if ARGV and ARGV[0].isdigit() else 64
ONLY = set(ARGV[1].split(",")) if len(ARGV) > 1 else None
MASTER = int(os.environ.get("PROPS_MASTER", "2"))
OUT = os.environ.get("PROPS_OUT") or os.path.join(HERE, "..", "_out")
Z0 = C.H_LAND
ROCK = [hx("#9d927e"), hx("#8f8a80"), hx("#85807a")]
ROCK_D = hx("#554e44")
MOSS = hx("#7e9446")
BONE = hx("#e6dcc4")
HIDE = [hx("#9b7a52"), hx("#8a6844"), hx("#b08c5e")]
WOOD, WOOD_D = hx("#8a6440"), hx("#5a3e26")
STONE, STONE_L = hx("#cbbd9f"), hx("#e2d6bb")

def rocks(K, rng, n=4, big=0.075, moss=True):
    """A boulder cluster: one large stone and a few small ones, moss on the tops."""
    for i in range(n):
        a, d = rng.random() * math.tau, (0.0 if i == 0 else 0.06 + 0.07 * rng.random())
        r = big if i == 0 else big * (0.35 + 0.3 * rng.random())
        C.rock(K.mb("masonry"), d * math.cos(a), d * math.sin(a), Z0 + r * 0.35, r, rng, ROCK, flat=0.7, moss=MOSS if moss else None)

def crystals(K, rng, col=hx("#5fe0f0"), rock=True):
    """A crystal outcrop: three to five glowing shards out of a dark stone (emission: reads at night and in fog)."""
    if rock:
        C.rock(K.mb("masonry"), 0, 0, Z0 + 0.02, 0.06, rng, [hx("#5f5850"), hx("#6a6258")], flat=0.6)
    for i in range(rng.randint(3, 5)):
        a = rng.random() * math.tau; d = 0.02 + 0.03 * rng.random()
        h = 0.07 + 0.08 * rng.random()
        mb = K.mb("lamp" if i % 2 == 0 else "paint")
        fs = C.cone(mb, d * math.cos(a), d * math.sin(a), Z0 + 0.01, 0.018 + 0.01 * rng.random(), 0.0, h, seg=5, rot=rng.random() * 6)
        P.paint(mb, fs, C.mul(col, 0.55 if i % 2 == 0 else 0.9))

def campfire(K, rng):
    """A campfire: a ring of stones, crossed logs and a small flame; a log seat."""
    for i in range(8):
        a = i * math.tau / 8
        P.ball(K, "masonry", 0.05 * math.cos(a), 0.045 * math.sin(a), Z0 + 0.006, 0.012, C.mul(STONE, 0.8 + 0.2 * rng.random()), rng, sz=0.6)
    for k in range(3):
        P.cube(K, "wood", 0, 0, Z0 + 0.004, 0.07, 0.012, 0.012, WOOD_D, rot=k * math.pi / 3)
    P.ball(K, "lamp", 0, 0, Z0 + 0.03, 0.022, hx("#ff9a3a"), rng, sz=1.6, jit=0.25)
    P.ball(K, "lamp", 0.004, 0.002, Z0 + 0.055, 0.011, hx("#ffd36a"), rng, sz=1.8, jit=0.2)
    P.cube(K, "wood", -0.11, 0.06, Z0, 0.07, 0.02, 0.02, WOOD, rot=0.4)

def ruins(K, rng, n=3):
    """Ruins: broken columns of different heights on a cracked plinth, rubble around."""
    P.cube(K, "masonry", 0, 0, Z0, 0.22, 0.16, 0.018, C.mul(STONE, 0.85))
    spots = [(-0.07, -0.04), (0.06, -0.045), (-0.07, 0.05), (0.065, 0.05)]
    rng.shuffle(spots)
    for (x, y) in spots[:n]:
        h = 0.04 + 0.11 * rng.random()
        P.cyl(K, "masonry", x, y, Z0 + 0.018, 0.018, h, C.mul(STONE_L, 0.9 + 0.1 * rng.random()), seg=8)
        if h > 0.1:
            P.cube(K, "masonry", x, y, Z0 + 0.018 + h, 0.05, 0.05, 0.014, STONE_L)
    for i in range(6):
        a = rng.random() * math.tau; d = 0.12 + 0.06 * rng.random()
        P.ball(K, "masonry", d * math.cos(a), d * math.sin(a), Z0 + 0.006, 0.013 + 0.008 * rng.random(), C.mul(STONE, 0.75 + 0.2 * rng.random()), rng, sz=0.6, jit=0.3)

def beastcamp(K, rng):
    """A beast camp: two hide tents, a bone totem with horns, a fire pit (no nation colour: nobody's camp)."""
    for (x, y, r) in ((-0.08, 0.02, 0.07), (0.06, 0.06, 0.055)):
        P.cyl(K, "fabric", x, y, Z0, r, r * 1.3, HIDE[rng.randrange(3)], seg=6, r2=0.0)
        P.cube(K, "wood", x, y, Z0 + r * 1.25, 0.006, 0.006, 0.03, WOOD_D)
    P.cyl(K, "wood", 0.06, -0.07, Z0, 0.01, 0.15, WOOD_D, seg=6)
    P.ball(K, "paint", 0.06, -0.07, Z0 + 0.155, 0.022, BONE, rng, sz=0.9, jit=0.1)
    for s in (-1, 1):
        mb = K.mb("paint"); fs = C.cone(mb, 0.06 + s * 0.03, -0.07, Z0 + 0.15, 0.007, 0.0, 0.04, seg=5)
        P.paint(mb, fs, BONE)
    P.ball(K, "lamp", -0.02, -0.08, Z0 + 0.01, 0.014, hx("#ff8a32"), rng, sz=1.3)
    for i in range(4):
        a = rng.random() * math.tau
        P.cube(K, "paint", 0.13 * math.cos(a), 0.11 * math.sin(a), Z0, 0.03, 0.006, 0.006, BONE, rot=a)

def fountain(K, rng):
    """A fountain: an octagonal stone basin with water and a glowing spout (the 'magic spring' of the comparables)."""
    P.cyl(K, "masonry", 0, 0, Z0, 0.1, 0.03, STONE, seg=8)
    P.cyl(K, "paint", 0, 0, Z0 + 0.03, 0.085, 0.002, hx("#3d8fa8"), seg=8)
    P.cyl(K, "masonry", 0, 0, Z0 + 0.03, 0.018, 0.06, STONE_L, seg=8)
    P.cyl(K, "masonry", 0, 0, Z0 + 0.09, 0.04, 0.012, STONE_L, seg=8)
    P.ball(K, "lamp", 0, 0, Z0 + 0.11, 0.014, hx("#8ae8ff"), rng, sz=1.4)

def flowers(K, rng, colors=None):
    """A flower patch: low, colourful, no height (stays readable under a host)."""
    colors = colors or C.PAL["flowers"]
    mb = K.mb("foliage")
    for i in range(9):
        a, d = rng.random() * math.tau, 0.13 * math.sqrt(rng.random())
        C.flower(mb, d * math.cos(a), d * math.sin(a), Z0, rng, colors)
    P.tufts(K, rng, 6, 0.12)

def stump(K, rng):
    """A felled clearing: two stumps, a log, chips (forest edge, a worked wood)."""
    for (x, y) in ((-0.05, 0.02), (0.05, -0.03)):
        P.cyl(K, "wood", x, y, Z0, 0.025, 0.028, WOOD, seg=9)
        P.cyl(K, "paint", x, y, Z0 + 0.028, 0.022, 0.002, hx("#d8b98a"), seg=9)
    P.cube(K, "wood", 0.0, 0.07, Z0, 0.12, 0.024, 0.024, WOOD, rot=0.3)
    P.tufts(K, rng, 4, 0.12)

def stones(K, rng):
    """Standing stones: a small ring of upright menhirs (an old place)."""
    for i in range(5):
        a = math.radians(90 + 72 * i)
        h = 0.05 + 0.04 * rng.random()
        P.cube(K, "masonry", 0.09 * math.cos(a), 0.075 * math.sin(a), Z0, 0.022, 0.016, h, C.mul(ROCK[rng.randrange(3)], 0.95), rot=a)
    P.tufts(K, rng, 5, 0.14)

def deadtree(K, rng):
    """A dead tree: a bare trunk with three branches (marsh, corrupted land, a battlefield)."""
    P.cyl(K, "wood", 0, 0, Z0, 0.014, 0.16, hx("#5c5048"), seg=6, r2=0.008)
    for k in range(3):
        a = rng.random() * math.tau
        x, y = 0.04 * math.cos(a), 0.04 * math.sin(a)
        P.cube(K, "wood", x * 0.5, y * 0.5, Z0 + 0.08 + 0.025 * k, 0.05, 0.006, 0.006, hx("#5c5048"), rot=a)

# ---- biome props (visual reskins: desert / snow / volcanic / mist)
def cactus(K, rng):
    for (x, y, h) in ((0, 0, 0.13), (0.07, 0.04, 0.07)):
        col = hx("#5f8a4a")
        P.cyl(K, "paint", x, y, Z0, 0.016, h, col, seg=8)
        P.ball(K, "paint", x, y, Z0 + h, 0.016, col, rng, sz=1.0, jit=0.05)
        if h > 0.1:
            for s in (-1, 1):
                P.cyl(K, "paint", x + s * 0.03, y, Z0 + h * 0.45, 0.011, 0.045, col, seg=6)
                P.cube(K, "paint", x + s * 0.016, y, Z0 + h * 0.42, 0.03, 0.014, 0.012, col)
    rocks(K, rng, n=2, big=0.03, moss=False)

def snowpine(K, rng):
    pal = [hx("#3a6444"), hx("#46704a")]
    for (x, y, s) in ((0, 0, 1.0), (0.08, 0.05, 0.75)):
        C.conifer(K.m.setdefault("_c", {"bark": K.mb("wood"), "conifer": K.mb("foliage")}), x, y, Z0, s, rng, pal)
        for t, (zz, rr) in enumerate(((0.10, 0.09), (0.16, 0.07), (0.21, 0.045))):
            P.ball(K, "paint", x, y, Z0 + zz * s, rr * s, hx("#eef2f5"), rng, sz=0.35, jit=0.25)

def lavavent(K, rng):
    C.rock(K.mb("masonry"), 0, 0, Z0 + 0.02, 0.07, rng, [hx("#5a4e46"), hx("#4a403a")], flat=0.55)
    P.cyl(K, "lamp", 0, 0, Z0 + 0.05, 0.03, 0.01, hx("#ff5a1a"), seg=8)
    P.ball(K, "lamp", 0, 0, Z0 + 0.075, 0.016, hx("#ffb040"), rng, sz=1.5)
    for i in range(3):
        a = rng.random() * math.tau
        P.cube(K, "lamp", 0.07 * math.cos(a), 0.06 * math.sin(a), Z0, 0.05, 0.006, 0.003, hx("#ff7a2a"), rot=a)

def miststone(K, rng):
    crystals(K, rng, col=hx("#a77cff"), rock=True)
    deadtree(K, random.Random(7))

SCALE = {"snowpine": 1.0, "crystal": 2.7, "campfire": 2.6, "lavavent": 2.4, "miststone": 2.5, "stones": 2.4, "cactus": 2.4, "flowers": 1.6, "fountain": 1.9, "ruins": 1.9, "beastcamp": 1.8, }

def _kit_link(K, kind):
    K.m.pop("_c", None)
    return K.link(SCALE.get(kind, 2.1) * float(os.environ.get("PROPS_SCALE", "1")))

def jobs():
    out = []
    for v in (1, 2, 3):
        out.append((f"rocks_{v}", lambda K, r, v=v: rocks(K, r, moss=(v == 3))))
        out.append((f"flowers_{v}", lambda K, r: flowers(K, r)))
    for v in (1, 2):
        out.append((f"crystal_{v}", lambda K, r: crystals(K, r)))
        out.append((f"ruins_{v}", lambda K, r, v=v: ruins(K, r, n=2 + v)))
    for name, fn in (("campfire_1", campfire), ("beastcamp_1", beastcamp), ("fountain_1", fountain), ("stump_1", stump),
                     ("stones_1", stones), ("deadtree_1", deadtree), ("cactus_1", cactus), ("snowpine_1", snowpine),
                     ("lavavent_1", lavavent), ("miststone_1", miststone)):
        out.append((name, lambda K, r, fn=fn: fn(K, r)))
    return out

def main():
    RA.setup()
    if os.environ.get("PROPS_CPU"):
        bpy.context.scene.cycles.device = "CPU"
    bpy.context.scene.cycles.samples = RA.SAMPLES
    bpy.context.scene.cycles.transparent_max_bounces = 16
    P.materials()
    raw = os.path.join(OUT, "_raw"); os.makedirs(raw, exist_ok=True)
    for sub in ("@2x", "@1x", "@0.5x"):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
    for name, fn in jobs():
        if ONLY and name not in ONLY and name.split("_")[0] not in ONLY:
            continue
        P.fresh()
        C.camera(C.PPU1 * MASTER)
        C.sun(2.7, 2.5, color=(1.0, 0.94, 0.84), direction=(0.55, 0.5, -1.0))
        P.catcher()
        K = P.Kit()
        fn(K, random.Random(name))
        _kit_link(K, name.split("_")[0])
        path = os.path.join(raw, name + ".png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        px = RA.grade(C.load_px(path))
        for sub, k in (("@2x", MASTER // 2), ("@1x", MASTER), ("@0.5x", MASTER * 2)):
            C.save_px(px if k == 1 else C.downsample(px, k), os.path.join(OUT, sub, name + ".png"))
        print("RENDERED prop", name, flush=True)

if __name__ == "__main__":
    main()
