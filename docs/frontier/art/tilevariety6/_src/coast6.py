# Wylls terrain looks, tile-variety-6 (2026-12-10, owner 「タイル増やしていこう」 / 「水のタイルもっと」): more biome beaches.
# VISUAL ONLY: every sprite is the ground of an existing kind of land that touches water; map/tilelook.mjs picks it.
# Built on the looks' own generator (../../tiles2/_src/tiles2.py: same camera, sun, world light, materials, grade and
# cell — 88 x 104 px at @1x, hex centre (44, 62)). The beach builder is tile-art-3's (#621, commit a90278b95,
# docs/frontier/art/tiles3/_src/tiles3.py biome_coast) copied here for the second and third beach of each biome; the
# biome's coast HILLS (none before: a biome's hills by the water wore its inland hills) are new.
#   <look>_coast_<grassland|plains>_<2|3>   the biome's beach, two more layouts (the first, _1, is #621's and unchanged)
#   <look>_coast_hills_<1|2>                the biome's hills over its own shore: mounds of its hill ground on a cliff
# The mist is left out, as map/tilelook.mjs leaves out its coast (the live mist is grey-teal, not #621's jade).
#   blender -b --factory-startup --python coast6.py -- [samples] [only,names]
#   TILES2_CPU=1 TILES2_MASTER=2 …   then ./export.sh
import sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tiles2", "_src"))
os.environ.setdefault("TILES2_OUT", os.path.join(HERE, "..", "_out"))
import common as C
import tiles2 as T
hx, mix, mul, smooth01 = C.hx, C.mix, C.mul, C.smooth01

LOOKS = ["sand", "snow", "ash", "swamp"]

def shells(props, F, rng, x, y, n=3):
    for k in range(n):
        sx, sy = x + rng.uniform(-0.14, 0.14), y + rng.uniform(-0.1, 0.1)
        fs = C.blob(props["flower"], sx, sy, F.z(sx, sy) + 0.012, 0.03, rng, sub=1, sz=0.5, jit=0.1)
        c = [hx("#f08a6a"), hx("#f4e6d8"), hx("#e86a8a")][k % 3]
        props["flower"].paint(fs, lambda co, c=c: c, smooth=True)

# each biome's shore (#621's): its sand, the material, how much of the tile its own land keeps; `cliff` (new): the face
# of its coast hills
SHORE = dict(
    sand=dict(ramp=["#c9a878", "#d8b888", "#e8cc9c"], mat="g_sand", isle=0.25, cliff=["#c98a5a", "#b9794e"]),      # red sandstone
    snow=dict(ramp=["#8f98a2", "#a6aeb6", "#bcc4ca"], mat="g_shingle", isle=0.05, cliff=["#9aa2ac", "#7c8490"]),   # grey granite
    ash=dict(ramp=["#1e1c1e", "#2a282a", "#383436"], mat="g_blacksand", isle=0.15, cliff=["#3a3432", "#24201f"]),  # basalt
    swamp=dict(ramp=["#5a4e3a", "#6c5e46", "#7e7054"], mat="g_swamp", isle=0.05, cliff=["#5e6850", "#4a5240"]),    # peat bank
)

def foot(props, objs, F, rng, look, x, y, i):
    """What the tide leaves on a biome's shore (#621's choices)."""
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
        if i == 0:      # shards of black glass standing in the sand
            for k in range(4):
                sx, sy = x + rng.uniform(-0.1, 0.1), y + rng.uniform(-0.08, 0.08)
                fs = C.cone(props["rock"], sx, sy, z - 0.01, rng.uniform(0.03, 0.05), 0.0, rng.uniform(0.12, 0.26), seg=5, rot=rng.random() * 6)
                props["rock"].paint(fs, lambda co, zz=z: mix(hx("#15101c"), hx("#5a4a7a"), smooth01((co.z - zz) / 0.24)), smooth=False)
        else:
            T.pool(objs, "lava", x, y, z + 0.014, rng.uniform(0.12, 0.16), rng, hx("#c04a10"))
    else:               # swamp: a pool in the mud, a drowned tree
        if i == 0: T.pool(objs, "w_swamp", x, y, z + 0.014, rng.uniform(0.2, 0.26), rng, hx("#33503a"))
        else: T.dead_tree(props, x, y, z, rng.uniform(1.8, 2.2), rng, col="#4a4236")

def biome_coast(look, terrain, v):
    """The biome's beach (#621's builder): its own land in islands over its shore, two things the tide left, stones."""
    L, S = T.P[look], SHORE[look]
    props, objs = T.props_set(), []
    F = T.field(f"{look}_coast_{terrain}", v, T.ramp_of(S["ramp"]))
    rng = F.rng
    F.height_fn = lambda x, y: 0.012 * F.n(x, y, 2.6) + 0.006 * math.sin(14 * y + 2 * F.n(x, y, 1.5))
    own = T.ramp_of(L["grass" if terrain == "grassland" else "plains"])
    base = F.color
    # (v 2: more of the land kept, a wider spit; v 3: less, the tile mostly shore)
    thr = S["isle"] + (0.0 if terrain == "grassland" else 0.12) + {1: 0.0, 2: -0.1, 3: 0.12}[v]
    isle = lambda x, y: T.edge_k(x, y, 0.2) * smooth01((F.n(x, y, 2.0, 5.0) - thr) / 0.18)
    F.color = lambda x, y: mix(base(x, y), C.ramp(own, F.patch(x, y)), 0.9 * isle(x, y))
    objs.append(C.ground(F, [S["mat"]], 52, scale=1.02)); objs.append(C.walls(F, 1.02))
    objs.append(C.grass_clumps(F, T.ramp_of(L["tuft"]), rng, 44, 0.05 if look != "swamp" else 0.085, key="grass", blades=(10, 16), yellow=0.0, accept=lambda x, y: isle(x, y) > 0.3))
    clear = []
    n = 2 if v != 3 else 3
    for i, (x, y) in enumerate(C.scatter(n, 0.24, 0.5, rng, accept=lambda x, y: math.hypot(x, y) > 0.38)):
        foot(props, objs, F, rng, look, x, y, (i + v) % 2)
        clear.append((x, y, 0.2))
    T.rocks(props, F, rng, 3 + v, T.ramp_of(L["stone"]), 0.018, 0.034, avoid=clear)
    return T.finish(F, objs, props)

def biome_coast_hills(look, v):
    """The biome's hills by the water: mounds of its hill ground standing on a cliff of its own rock over its shore."""
    L, S = T.P[look], SHORE[look]
    props, objs = T.props_set(), []
    F = T.field(f"{look}_coast_hills", v, T.ramp_of(S["ramp"]))
    rng = F.rng
    T.mounds(F, T.HILL_BASE[{1: 1, 2: 5}[v]], amp=1.3)
    hills = T.ramp_of(L["hills"])
    base = F.color
    F.color = lambda x, y: mix(base(x, y), C.ramp(hills, F.patch(x, y)), smooth01((F.raw(x, y) - 0.05) / 0.08) * T.edge_k(x, y, 0.2))
    cliff = [hx(c) for c in S["cliff"]]
    def rockc(co, poly):
        band = 0.5 + 0.5 * math.sin(co.z * 40 + 2.5 * F.n(co.x, co.y, 3))
        return mul(mix(cliff[0], cliff[1], band), 1.05 if poly.normal.x < 0 else 0.94)
    objs.append(T.hill_ground(F, [S["mat"], "grock"], rockc, steep=0.72)); objs.append(C.walls(F, 1.02))
    objs.append(C.grass_clumps(F, T.ramp_of(L["tuft"]), rng, 60, 0.04, key="grass", blades=(10, 16), yellow=0.0, accept=lambda x, y: F.raw(x, y) > 0.07))
    clear = []
    for i, (x, y) in enumerate(C.scatter(2, 0.22, 0.5, rng, accept=lambda x, y: F.raw(x, y) < 0.04 and math.hypot(x, y) > 0.34)):
        foot(props, objs, F, rng, look, x, y, (i + v) % 2)
        clear.append((x, y, 0.2))
    T.rocks(props, F, rng, 4, T.ramp_of(L["stone"]), 0.018, 0.034, avoid=clear)
    return T.finish(F, objs, props)

def materials():
    _materials()
    T.plain_mat("g_shingle", rough=0.8, grain=0.34, fine=130.0, bump=0.4)       # (#621's two shore materials)
    T.plain_mat("g_blacksand", rough=0.75, spec=0.3, grain=0.2, fine=120.0, bump=0.14)

def jobs():
    out = []
    for look in LOOKS:
        for t in ("grassland", "plains"):
            for v in (2, 3):
                out.append((f"{look}_coast_{t}_{v}", "bcoast", lambda look=look, t=t, v=v: biome_coast(look, t, v)))
        for v in (1, 2):
            out.append((f"{look}_coast_hills_{v}", "bcoast", lambda look=look, v=v: biome_coast_hills(look, v)))
    return out

_materials = T.materials
if __name__ == "__main__":
    T.materials = materials          # T.main() calls materials() by its module name
    T.jobs = jobs
    T.main()
