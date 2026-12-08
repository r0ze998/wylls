# Wylls terrain looks, pack 3 (tile-art-3, 2026-12-08): ART ONLY — no page code reads these yet (tile-integrate wires them).
# Built on the looks' own generator (../../tiles2/_src/tiles2.py of PR #608: same camera, sun, world light, materials,
# grade and cell: 88 x 104 px at @1x, hex centre at (44, 62)); this file only adds palettes and builders.
#   1. mist, a palette that is NOT purple (verify-pr608 Q-VPR608-2): pale jade ground, deep-teal growth, silver crystals.
#      Every mist tile of #608 again under its own name (mist_<terrain>_<v>), into its own folder: a drop-in set.
#   2. the coast for the kinds #608 left out: hills, water (shallows), and the ground under a wood / a mountain
#      (coast_<hills|water|forest|mountain>_<v>), and one beach per biome (<look>_coast_<grassland|plains>_1).
#   blender -b --factory-startup --python tiles3.py -- [samples] [only,names or sets: mist, coast, bcoast]
#   TILES2_CPU=1 TILES2_MASTER=2 …   (as tiles2.py)      TILES2_SRC=<dir of tiles2.py> when it is not at ../../tiles2/_src
#   ./export.sh
import sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
sys.path.insert(0, os.environ.get("TILES2_SRC") or os.path.join(HERE, "..", "..", "tiles2", "_src"))
os.environ.setdefault("TILES2_OUT", os.path.join(HERE, "..", "_out"))
import common as C
import tiles2 as T
hx, mix, mul, smooth01 = C.hx, C.mix, C.mul, C.smooth01

# ------------------------------------------------------------------ 1. mist: pale jade and silver
# Chosen with cbcheck.py: the nearest of the six nations' colours is 15+ dE away under normal vision, protanopia and
# deuteranopia (#608's violet: 4.8 from Borealis's dark under deuteranopia; a grey-teal: 9.5 from Ember's land colour).
MIST = dict(grass=["#86b89e", "#9cc8b0", "#b2d6c2"], plains=["#98b8aa", "#aac6b8", "#bcd4c8"], hills=["#7fae98", "#94bea8", "#aaccba"],
            rock=["#9aaeb0", "#b4c4c4", "#8a9ea0"], tuft=["#2f8f80", "#48aa96"], bush=["#1f7f78", "#2f9488"], stone=["#b0bcbc", "#c6d0ce", "#9aa8a8"],
            water=(["#2f8588", "#3f9896", "#58aca4"], "#a8e0d2", "#f4fffb"))
SILVER = ["#dfeeee", "#c4f0e2", "#e8f6ff"]          # the crystals: silver, a breath of mint, ice
SEAM = "#1f8a80"                                     # the slabs' seams: deep teal, a faint light
# what #608 painted violet or rose on mist land, and what stands there now
REMAP = {"#b08cff": "#dfeeee", "#ff8ce0": "#c4f0e2", "#6ff0e4": "#e8f6ff", "#8fd0ff": "#dfeeee", "#c79cff": "#ffffff", "#ff6ad8": "#f4fffa", "#ffd86a": "#bfeedd"}
_RM = {tuple(round(k, 5) for k in hx(a)): hx(b) for a, b in REMAP.items()}
remap = lambda c: _RM.get(tuple(round(k, 5) for k in c), c)
MISTALT = [False]

_crystal, _flower, _mushroom, _materials = T.crystal, C.flower, T.mushroom, T.materials
def crystal(props, x, y, z, s, rng, cols):
    if not MISTALT[0]:
        return _crystal(props, x, y, z, s, rng, cols)
    # (silver would vanish against pale ground painted light-on-light: the spires stand dark-footed, bright-tipped)
    mb = props["crystal"]
    c = hx(SILVER[rng.randrange(len(SILVER))])
    for i in range(rng.randint(3, 5)):
        k = 1.0 if i == 0 else rng.uniform(0.4, 0.7)
        dx, dy = (0, 0) if i == 0 else (rng.uniform(-0.05, 0.05) * s, rng.uniform(-0.04, 0.04) * s)
        hgt = 0.2 * s * k
        fs = C.cone(mb, x + dx, y + dy, z - 0.01, 0.03 * s * k, 0.004 * s, hgt, seg=5, rot=rng.random() * 6)
        mb.paint(fs, lambda co, zz=z, hh=hgt: mix(hx("#1f5a62"), mul(c, 0.8), smooth01((co.z - zz) / hh * 1.3)), smooth=False)
def flower(mb, x, y, z, rng, colors):
    return _flower(mb, x, y, z, rng, [remap(c) for c in colors] if MISTALT[0] else colors)
def mushroom(props, x, y, z, s, rng, col):
    return _mushroom(props, x, y, z, s, rng, remap(col) if MISTALT[0] else col)
T.crystal, C.flower, T.mushroom = crystal, flower, mushroom

def materials():
    T.P["mist"] = MIST
    T.GLOW["mist"] = SEAM
    _materials()
    T.crack_mat("c_mist", SEAM, 0.7, 3.0, 0.014, 0.46)
    body, facing, fleck = MIST["water"]
    T.water_mat("w_mist", body, facing, fleck, fleck_k=0.3, fleck_thr=0.72, emit=0.4)
    T.glow_mat("crystal", 0.7, rough=0.12)
    T.glow_mat("glowf", 1.6, rough=0.5)
    # the shallows beside land: pale, the sand showing through
    T.water_mat("w_shallow", ["#3f9aa0", "#5cb6b2", "#8ad2c4"], "#b8ecdc", "#ffffff", rough=0.08, fleck_k=0.34, fleck_thr=0.68)
    T.plain_mat("g_shingle", rough=0.8, grain=0.34, fine=130.0, bump=0.4)
    T.plain_mat("g_blacksand", rough=0.75, spec=0.3, grain=0.2, fine=120.0, bump=0.14)

def mist_tile(terrain, v):
    MISTALT[0] = True
    try:
        return T.look_tile("mist", terrain, v)
    finally:
        MISTALT[0] = False

# ------------------------------------------------------------------ 2. the coast
SAND = ["#d8c08a", "#e6d09c", "#f0deb0"]
def shells(props, F, rng, x, y, n=3):
    for k in range(n):
        sx, sy = x + rng.uniform(-0.14, 0.14), y + rng.uniform(-0.1, 0.1)
        fs = C.blob(props["flower"], sx, sy, F.z(sx, sy) + 0.012, 0.03, rng, sub=1, sz=0.5, jit=0.1)
        c = [hx("#f08a6a"), hx("#f4e6d8"), hx("#e86a8a")][k % 3]
        props["flower"].paint(fs, lambda co, c=c: c, smooth=True)

def foam(objs, F, rng, n, z):
    """Pale foam patches on water (flat discs)."""
    for (x, y) in C.scatter(n, 0.1, 0.2, rng):
        mb, c = T.disc("foam", "snow", x, y, z, rng.uniform(0.04, 0.08), rng, wob=0.4, seg=12)
        T.paint_disc(mb, c, hx("#f4fbf8"))
        objs.append(mb.link())

def coast_hills(v):
    """Hills at the sea: green crowns on pale cliffs, a sand foot with what the tide leaves."""
    PAL = C.PAL
    props, objs = T.props_set(), []
    F = T.field("coast_hills", v, [hx(c) for c in SAND])
    rng = F.rng
    T.mounds(F, T.HILL_BASE[{1: 1, 2: 5, 3: 3}[v]], amp=1.35)
    base = F.color
    F.color = lambda x, y: mix(base(x, y), C.ramp(PAL["hills"], F.patch(x, y)), smooth01((F.raw(x, y) - 0.05) / 0.08) * T.edge_k(x, y, 0.2))
    cliff = [hx("#ece6d6"), hx("#d2c8b2")]          # chalk
    def rockc(co, poly):
        band = 0.5 + 0.5 * math.sin(co.z * 40 + 2.5 * F.n(co.x, co.y, 3))
        return mul(mix(cliff[0], cliff[1], band), 1.05 if poly.normal.x < 0 else 0.94)
    objs.append(T.hill_ground(F, ["g_sand", "grock"], rockc, steep=0.7)); objs.append(C.walls(F, 1.02))
    objs.append(C.grass_clumps(F, PAL["hills"], rng, 80, 0.04, accept=lambda x, y: F.raw(x, y) > 0.07))
    clear = []
    for i, (x, y) in enumerate(C.scatter(2, 0.22, 0.5, rng, accept=lambda x, y: F.raw(x, y) < 0.04 and math.hypot(x, y) > 0.34)):
        z = F.z(x, y)
        if (v + i) % 2:
            T.dead_tree(props, x, y, z, 1.5, rng, col="#b8a888"); shells(props, F, rng, x, y)
        else:
            for k in range(3):
                C.rock(props["rock"], x + rng.uniform(-0.1, 0.1), y + rng.uniform(-0.08, 0.08), z + 0.02, rng.uniform(0.05, 0.09), rng, [hx("#8a8f96"), hx("#a0a6ac")], flat=0.8)
        clear.append((x, y, 0.2))
    for (cx, cy, a, s) in F.hmounds[:2]:
        C.bush(props["bush"], cx, cy, F.z(cx, cy), 1.3, rng, PAL["foliage"][:3])
    return T.finish(F, objs, props)

def coast_water(v):
    """Water beside land: shallows — pale water, sand bars under it, foam, a few stones."""
    props, objs = T.props_set(), []
    F = T.field("coast_water", v, [hx("#3f9aa0"), hx("#5cb6b2"), hx("#8ad2c4")], h=C.H_WATER)
    rng = F.rng
    F.height_fn = lambda x, y: 0.004 * (F.n(x, y * 2.6, 9) + 0.5 * F.n(x, y * 3, 21))
    F.fade = 0.16
    objs.append(C.ground(F, ["w_shallow"], 24, scale=1.02)); objs.append(C.walls(F, 1.02))
    for (x, y) in C.scatter({1: 2, 2: 3, 3: 1}[v], 0.2, 0.42, rng):       # sand bars just under the surface, one dry in the middle
        r = rng.uniform(0.16, 0.26)
        mb, c = T.disc("bar", "g_sand", x, y, F.h + 0.006, r, rng, wob=0.35, seg=18)
        for vtx in mb.bm.verts:
            vtx.co.y = y + (vtx.co.y - y) * 0.6
        T.paint_disc(mb, c, hx("#ecd9a6"))
        objs.append(mb.link())
    foam(objs, F, rng, {1: 5, 2: 3, 3: 8}[v], F.h + 0.009)
    if v == 3:      # a reef of dark stones, foam round them
        for (x, y) in C.scatter(5, 0.16, 0.16, rng, accept=lambda x, y: abs(F.n(x, y, 1.4)) < 0.25):
            C.rock(props["rock"], x, y, F.h + 0.01, rng.uniform(0.04, 0.075), rng, [hx("#4a5560"), hx("#5c6872")], flat=0.6)
    return T.finish(F, objs, props)

def coast_under(kind, v):
    """The ground under a wood (grassland's ground) or a mountain (the hills' ground) at the sea: no large piece of its
    own — map/relief.mjs draws the trees or the peak over it — only the beach at the rim and the kind's ground inside."""
    PAL = C.PAL
    props, objs = T.props_set(), []
    if kind == "forest":
        F = T.field("coast_forest", v, [hx(c) for c in SAND])
        rng = F.rng
        F.height_fn = lambda x, y: 0.016 * F.n(x, y, 2.8)
        base = F.color
        # (the green holds the middle, where the trees stand; sand at the rim)
        inner = lambda x, y: smooth01((C.edge_dist(x, y) - 0.1 + 0.1 * F.n(x, y, 2.4, 5.0)) / 0.16)
        F.color = lambda x, y: mix(base(x, y), mul(C.ramp(PAL["grass"], F.patch(x, y)), 0.9), inner(x, y))
        objs.append(C.ground(F, ["g_sand"], 52, scale=1.02)); objs.append(C.walls(F, 1.02))
        objs.append(C.grass_clumps(F, PAL["grass"], rng, 70, 0.045, accept=lambda x, y: inner(x, y) > 0.5))
        for (x, y) in C.scatter(3, 0.05, 0.3, rng, accept=lambda x, y: inner(x, y) < 0.3):
            shells(props, F, rng, x, y, 2)
        T.rocks(props, F, rng, 3, [hx("#b8a888"), hx("#c8b898")], 0.015, 0.03)
        return T.finish(F, objs, props)
    F = T.field("coast_mountain", v, [hx("#9a9c9a"), hx("#aeb0ac"), hx("#c2c2ba")])
    rng = F.rng
    T.mounds(F, T.HILL_BASE[4 if v == 1 else 3], amp=0.9)
    base = F.color
    F.color = lambda x, y: mix(mix(base(x, y), hx("#e6d6ac"), 0.8 * (1 - smooth01((C.edge_dist(x, y) - 0.04) / 0.14))), C.ramp(PAL["hills"], F.patch(x, y)), 0.6 * smooth01((F.raw(x, y) - 0.1) / 0.1))
    objs.append(T.hill_ground(F, ["g_shingle", "grock"], lambda co, poly: mul(hx("#8a8f96"), 1.05 if poly.normal.x < 0 else 0.92), steep=0.84)); objs.append(C.walls(F, 1.02))
    for (x, y) in C.scatter(9, 0.06, 0.16, rng, accept=lambda x, y: C.edge_dist(x, y) < 0.3):
        C.rock(props["rock"], x, y, F.z(x, y), rng.uniform(0.03, 0.06), rng, [hx("#7c838c"), hx("#959ba2"), hx("#6a7078")], flat=0.7)
    return T.finish(F, objs, props)

# a biome's own beach: shore colours, the look's ground in islands, one or two large pieces
SHORE = dict(
    sand=dict(ramp=["#c9a878", "#d8b888", "#e8cc9c"], mat="g_sand", isle=0.25),          # wet sand, darker than the dunes
    snow=dict(ramp=["#8f98a2", "#a6aeb6", "#bcc4ca"], mat="g_shingle", isle=0.05),       # grey shingle under the snow
    ash=dict(ramp=["#1e1c1e", "#2a282a", "#383436"], mat="g_blacksand", isle=0.15),      # black sand
    mist=dict(ramp=["#c8d4d0", "#d8e2dc", "#e8f0ea"], mat="g_sand", isle=0.1),           # silver sand
    swamp=dict(ramp=["#5a4e3a", "#6c5e46", "#7e7054"], mat="g_swamp", isle=0.05),        # a mudflat
)
def biome_coast(look, terrain, v):
    if look == "mist":
        MISTALT[0] = True
    try:
        L, S = T.P[look], SHORE[look]
        props, objs = T.props_set(), []
        F = T.field(f"{look}_coast_{terrain}", v, T.ramp_of(S["ramp"]))
        rng = F.rng
        F.height_fn = lambda x, y: 0.012 * F.n(x, y, 2.6) + 0.006 * math.sin(14 * y + 2 * F.n(x, y, 1.5))
        own = T.ramp_of(L["grass" if terrain == "grassland" else "plains"])
        base = F.color
        thr = S["isle"] + (0.0 if terrain == "grassland" else 0.12)
        isle = lambda x, y: T.edge_k(x, y, 0.2) * smooth01((F.n(x, y, 2.0, 5.0) - thr) / 0.18)
        F.color = lambda x, y: mix(base(x, y), C.ramp(own, F.patch(x, y)), 0.9 * isle(x, y))
        objs.append(C.ground(F, [S["mat"]], 52, scale=1.02)); objs.append(C.walls(F, 1.02))
        objs.append(C.grass_clumps(F, T.ramp_of(L["tuft"]), rng, 44, 0.05 if look != "swamp" else 0.085, key="grass", blades=(10, 16), yellow=0.0, accept=lambda x, y: isle(x, y) > 0.3))
        clear = []
        stone = T.ramp_of(L["stone"])
        for i, (x, y) in enumerate(C.scatter(2, 0.24, 0.5, rng, accept=lambda x, y: math.hypot(x, y) > 0.38)):
            z = F.z(x, y)
            if look == "sand":
                if i == 0: T.palm(props, x, y, z, rng.uniform(2.0, 2.5), rng)
                else: T.dead_tree(props, x, y, z, 1.4, rng, col="#b8a888"); shells(props, F, rng, x, y)
            elif look == "snow":
                if i == 0:      # ice plates pushed up the shore
                    for k in range(3):
                        mb, c = T.disc("floe", "c_ice", x + rng.uniform(-0.12, 0.12), y + rng.uniform(-0.1, 0.1), z + 0.012 + 0.006 * k, rng.uniform(0.09, 0.15), rng, wob=0.3, seg=12)
                        T.paint_disc(mb, c, hx("#eaf4f8"))
                        for f in mb.bm.faces:
                            for l in f.loops:
                                l[mb.col] = (l[mb.col][0], l[mb.col][1], l[mb.col][2], 1.0)
                        objs.append(mb.link())
                else:
                    C.conifer(props, x, y, z, rng.uniform(1.8, 2.2), rng, [hx("#3f8a72"), hx("#4c987e")])
                    fs = C.blob(props["snow"], x, y, z + 0.28, 0.05, rng, sub=1, sz=0.6, jit=0.2)
                    props["snow"].paint(fs, lambda co: hx("#f6fafb"), smooth=True)
            elif look == "ash":
                if i == 0:      # shards of black glass standing in the sand, an ember tide line
                    for k in range(4):
                        sx, sy = x + rng.uniform(-0.1, 0.1), y + rng.uniform(-0.08, 0.08)
                        fs = C.cone(props["rock"], sx, sy, z - 0.01, rng.uniform(0.03, 0.05), 0.0, rng.uniform(0.12, 0.26), seg=5, rot=rng.random() * 6)
                        props["rock"].paint(fs, lambda co, zz=z: mix(hx("#15101c"), hx("#5a4a7a"), smooth01((co.z - zz) / 0.24)), smooth=False)
                else:
                    T.pool(objs, "lava", x, y, z + 0.014, rng.uniform(0.14, 0.18), rng, hx("#d8500c"))
            elif look == "mist":
                crystal(props, x, y, z, rng.uniform(2.2, 2.8), rng, SILVER)
            else:               # swamp: a pool in the mud, a drowned tree
                if i == 0: T.pool(objs, "w_swamp", x, y, z + 0.014, rng.uniform(0.2, 0.26), rng, hx("#33503a"))
                else: T.dead_tree(props, x, y, z, rng.uniform(1.8, 2.2), rng, col="#4a4236")
            clear.append((x, y, 0.2))
        T.rocks(props, F, rng, 3, stone, 0.018, 0.034, avoid=clear)
        return T.finish(F, objs, props)
    finally:
        MISTALT[0] = False

# ------------------------------------------------------------------ the list
def jobs():
    out = []
    for t, vs in (("grassland", (1, 2, 3, 4, 5)), ("plains", (1, 2, 3, 4, 5)), ("hills", (1, 2, 3)), ("water", (1, 2, 3))):
        for v in vs:
            out.append((f"mist_{t}_{v}", "mist", lambda t=t, v=v: mist_tile(t, v)))
    for v in (1, 2, 3):
        out.append((f"coast_hills_{v}", "coast", lambda v=v: coast_hills(v)))
        out.append((f"coast_water_{v}", "coast", lambda v=v: coast_water(v)))
    for k in ("forest", "mountain"):
        for v in (1, 2):
            out.append((f"coast_{k}_{v}", "coast", lambda k=k, v=v: coast_under(k, v)))
    for look in T.LOOKS:
        for t in ("grassland", "plains"):
            out.append((f"{look}_coast_{t}_1", "bcoast", lambda look=look, t=t: biome_coast(look, t, 1)))
    return out

if __name__ == "__main__":
    T.materials = materials          # T.main() calls materials() by its module name
    T.jobs = jobs
    T.main()
