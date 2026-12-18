# Wylls water looks (tile-water, 2026-12-08; owner inbox 2332 "a little more variety in the water tiles").
# VISUAL ONLY: every sprite is the ground of the ONE kind of land the rules call water; which look a water tile wears
# is chosen by the page (map/tilewater.mjs) from its world coordinates and its neighbours. No rule reads any of this.
# Built on the looks' own generator (../../tiles2/_src/tiles2.py: same camera, sun, world light, materials, grade and
# cell — 88 x 104 px at @1x, hex centre at (44, 62)); this file only adds water bodies and what lies on them.
#   temperate   deep_<1..2> (open water far from land), reef_<1..2> / shoal_<1..2> (a larger body's shore),
#               lake_<1..3> (enclosed water of 2..3 tiles), pond_<1..2> (one tile), delta_<1..2> (a river's or a
#               hill brook's mouth: a silt fan)
#   biomes      snow_ice_<1..3> (pack ice, a berg, a sheet), ash_water_<1..2> (ash scum; vents), swamp_pool_<1..2>
#               (duckweed; drowned trunks), mist_lake_<1..2> (grey-teal: the owner's mist palette), sand_lagoon_<1..2>
#   blender -b --factory-startup --python tilewater.py -- [samples] [only,names or kinds: deep, reef, lake, snow, …]
#   TILES2_CPU=1 TILES2_MASTER=2 …   (as tiles2.py)        ./export.sh   (WebP into web/frontier/art/water)
import sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
sys.path.insert(0, os.environ.get("TILES2_SRC") or os.path.join(HERE, "..", "..", "tiles2", "_src"))
os.environ.setdefault("TILES2_OUT", os.path.join(HERE, "..", "_out"))
import common as C
import tiles2 as T
hx, mix, mul, smooth01 = C.hx, C.mix, C.mul, C.smooth01

# ------------------------------------------------------------------ the bodies: (ramp dark → light, glancing colour, fleck)
# mist: the owner's grey-teal (2026-12-08 22:11) — map/tilelook.mjs PALETTE.mist ground ramp, dE76 >= 19 from every
# nation colour; kept LIGHT (a darker grey-teal comes within dE 15 of Ember's land for colour-blind eyes).
BODY = dict(
    deep=(["#0f3350", "#143f60", "#1a4d72"], "#3f7fa6", "#cfe8f4"),
    reef=(["#1f9aa0", "#2ab0b0", "#49c8c0"], "#a4ecde", "#f2fffb"),
    lake=(["#2c78a6", "#3688b6", "#469ac6"], "#bfe6f4", "#ffffff"),
    pond=(["#2f7f78", "#3a8f84", "#4aa094"], "#b4e4d0", "#f4fff4"),
    silt=(["#4f8a8a", "#64988e", "#7ea894"], "#cfe4cc", "#f6f6e6"),
    ashw=(["#141f26", "#1b2a33", "#243740"], "#42606a", "#b9b2a8"),
    mist=(["#7ba39e", "#8db0ab", "#9fbcb8"], "#9fbcb8", "#9fbcb8"),
    lagoon=(["#18a0a8", "#25b8b8", "#55d2c6"], "#b8f2e2", "#fbfff6"),
)
SAND, SAND_D, SILT = "#e6d5a0", "#cdb882", "#b79a6a"
ICE, ICE_B = "#eaf4f8", "#bfe2f0"

_materials = T.materials
def materials():
    _materials()
    for k, (body, facing, fleck) in BODY.items():
        T.water_mat("tw_" + k, body, facing, fleck, rough=0.05 if k in ("lake", "deep") else 0.08,
                    fleck_k={"deep": 0.34, "ashw": 0.3, "mist": 0.1}.get(k, 0.24), fleck_thr={"deep": 0.66, "lake": 0.76}.get(k, 0.71))
    T.plain_mat("tw_flat", rough=0.9, grain=0.12, fine=90.0, bump=0.08)       # sand bars, silt, scum, weed
    T.plain_mat("tw_ice", rough=0.35, spec=0.4, grain=0.05, sss=0.12, bump=0.06, fine=40.0)
T.materials = materials

def body(kind, key, v, swell=0.0035):
    F = T.field(key, v, T.ramp_of(BODY[kind][0]) if kind in BODY else T.ramp_of(T.P[kind]["water"][0]), h=C.H_WATER)
    F.height_fn = lambda x, y: swell * (F.n(x, y * 2.6, 9) + 0.5 * F.n(x, y * 3, 21))
    F.fade = 0.16
    LIFT[0] = 0.0
    objs = [C.ground(F, ["tw_" + kind if kind in BODY else "w_" + kind], 24, scale=1.02), C.walls(F, 1.02)]
    return F, objs, T.props_set()

LIFT = [0.0]
def patch(objs, role, x, y, z, r, rng, colour, sx=1.0, sy=0.8, rot=0.0, wob=0.2, seg=20, rim=None):
    """A flat piece on the water (a bar of sand, a floe, a pad, scum): opaque, its rim a shade darker when `rim` is given."""
    # (no two patches lie in one plane: where two overlapped at the same height the renderer drew black)
    LIFT[0] += 0.0007
    mb, c = T.disc("patch", role, 0, 0, z + LIFT[0], r, rng, wob=wob, seg=seg)
    ca, sa = math.cos(rot), math.sin(rot)
    for vtx in mb.bm.verts:
        px, py = vtx.co.x * sx, vtx.co.y * sy
        vtx.co.x, vtx.co.y = x + px * ca - py * sa, y + px * sa + py * ca
    col = hx(colour) if isinstance(colour, str) else colour
    for f in mb.bm.faces:
        f.smooth = True
        for l in f.loops:
            l[mb.col] = C.lin(col if (l.vert == c or rim is None) else (hx(rim) if isinstance(rim, str) else rim)) + (1.0,)
            l.vert[mb.pat] = 0.5
    objs.append(mb.link())

def pads(objs, props, F, rng, n, cx, cy, spread, r0, r1, col="#5f9f48", flowers=0):
    for i in range(n):
        a, d = rng.uniform(0, math.tau), spread * math.sqrt(rng.random())
        patch(objs, "foliage", cx + d * math.cos(a), cy + d * math.sin(a) * 0.8, F.h + 0.006, rng.uniform(r0, r1), rng, mul(hx(col), rng.uniform(0.88, 1.12)), sy=0.85, wob=0.06, seg=12)
    for i in range(flowers):
        a, d = rng.uniform(0, math.tau), spread * 0.8 * math.sqrt(rng.random())
        C.flower(props["flower"], cx + d * math.cos(a), cy + d * math.sin(a) * 0.8, F.h - 0.006, rng, [hx("#fff2f6"), hx("#ff9ac4")])

def reeds(objs, F, rng, n, accept, col=("#7f9a3c", "#a8b24a"), hgt=0.13):
    objs.append(C.grass_clumps(F, [hx(c) for c in col], rng, n, hgt, key="grass", accept=accept, blades=(10, 16), rad=0.035, yellow=0.4, min_d=0.07))

def stones(props, F, rng, pts, r0, r1, pal, moss=None):
    for (x, y) in pts:
        C.rock(props["rock"], x, y, F.h + 0.004, rng.uniform(r0, r1), rng, pal, flat=0.55, moss=moss)

ROCK = [hx("#5c6872"), hx("#4a5560"), hx("#6e7a84")]

# ------------------------------------------------------------------ temperate
def deep(v):
    F, objs, props = body("deep", "tw_deep", v, swell=0.008 if v == 1 else 0.012)
    rng = F.rng
    if v == 2:      # whitecaps: short streaks of foam along the swell
        for i in range(7):
            x, y = rng.uniform(-0.55, 0.55), rng.uniform(-0.45, 0.45)
            patch(objs, "tw_ice", x, y, F.h + 0.012, rng.uniform(0.05, 0.09), rng, "#f4fbff", sx=2.2, sy=0.28, rot=rng.uniform(-0.15, 0.15), wob=0.35, seg=12)
    return T.finish(F, objs, props)

def reef(v):
    F, objs, props = body("reef", "tw_reef", v, swell=0.003)
    rng = F.rng
    cols = ["#f08a5c", "#e8607a", "#f2c46a", "#c96ad0"] if v == 1 else ["#f2c46a", "#f08a5c", "#7fd0a0", "#e8607a"]
    for (x, y) in C.scatter(9 if v == 1 else 7, 0.14, 0.2, rng):
        patch(objs, "tw_flat", x, y, F.h + 0.004, rng.uniform(0.08, 0.14), rng, cols[rng.randrange(len(cols))], sy=0.75, rot=rng.uniform(0, 3), wob=0.4, seg=14, rim="#d9c79a")
    stones(props, F, rng, C.scatter(4, 0.2, 0.3, rng), 0.03, 0.06, ROCK)
    return T.finish(F, objs, props)

def shoal(v):
    F, objs, props = body("pond" if v == 2 else "lake", "tw_shoal", v, swell=0.003)
    rng = F.rng
    bars = [(-0.22, 0.12, 0.3, 0.5), (0.28, -0.18, 0.24, -0.3), (0.05, 0.36, 0.16, 0.1)] if v == 1 else [(0.0, 0.0, 0.36, 0.9), (-0.38, -0.26, 0.15, 0.2)]
    for (x, y, r, rot) in bars:
        patch(objs, "tw_flat", x, y, F.h + 0.002, r * 1.25, rng, "#8fc8c0", sx=1.5, sy=0.55, rot=rot, wob=0.25)      # the pale water over the bar
        patch(objs, "tw_flat", x, y, F.h + 0.006, r, rng, SAND, sx=1.5, sy=0.5, rot=rot, wob=0.3, rim=SAND_D)
    stones(props, F, rng, [(b[0] + 0.1, b[1] - 0.04) for b in bars], 0.035, 0.06, ROCK)
    reeds(objs, F, rng, 5, lambda x, y: any(math.hypot(x - b[0], y - b[1]) < b[2] * 0.6 for b in bars))
    return T.finish(F, objs, props)

def lake(v):
    F, objs, props = body("lake", "tw_lake", v, swell=0.002)
    rng = F.rng
    if v == 2:      # reeds along one shore, a few pads before them
        reeds(objs, F, rng, 16, lambda x, y: y > 0.22 + 0.2 * x, hgt=0.15)
        pads(objs, props, F, rng, 5, -0.1, 0.2, 0.22, 0.05, 0.08)
    if v == 3:      # an islet: rock, turf and a bush
        ix, iy = rng.uniform(-0.15, 0.15), rng.uniform(-0.1, 0.12)
        patch(objs, "tw_flat", ix, iy, F.h + 0.004, 0.3, rng, "#8fc8d8", sy=0.75, wob=0.2)
        patch(objs, "tw_flat", ix, iy, F.h + 0.01, 0.22, rng, "#7d9a48", sy=0.75, wob=0.25, rim=SAND)
        stones(props, F, rng, [(ix - 0.16, iy - 0.06), (ix + 0.17, iy + 0.03), (ix + 0.02, iy - 0.14)], 0.05, 0.08, ROCK, moss=C.PAL["moss"])
        C.bush(props["bush"], ix + 0.02, iy + 0.03, F.h + 0.012, 1.5, rng, C.PAL["foliage"][:3])
        reeds(objs, F, rng, 5, lambda x, y: 0.12 < math.hypot(x - ix, (y - iy) * 1.3) < 0.26)
    return T.finish(F, objs, props)

def pond(v):
    F, objs, props = body("pond", "tw_pond", v, swell=0.0015)
    rng = F.rng
    if v == 1:      # lilies: broad pads in two rafts, flowers between
        pads(objs, props, F, rng, 9, -0.2, 0.1, 0.3, 0.07, 0.11, flowers=4)
        pads(objs, props, F, rng, 5, 0.32, -0.18, 0.18, 0.06, 0.09, flowers=2)
    else:           # reeds all round, stepping stones
        reeds(objs, F, rng, 22, lambda x, y: C.edge_dist(x, y) < 0.3, hgt=0.14)
        stones(props, F, rng, [(-0.3 + 0.2 * i, -0.06 + 0.07 * math.sin(i * 1.7)) for i in range(4)], 0.05, 0.07, ROCK, moss=C.PAL["moss"])
    return T.finish(F, objs, props)

def delta(v):
    F, objs, props = body("silt", "tw_delta", v, swell=0.002)
    rng = F.rng
    a0 = 2.2 if v == 1 else 0.6          # the side the stream comes from
    ox, oy = 0.62 * math.cos(a0), 0.55 * math.sin(a0)
    patch(objs, "tw_flat", ox * 0.5, oy * 0.5, F.h + 0.002, 0.5, rng, "#a9c4a8", sx=1.2, sy=0.75, rot=a0, wob=0.3)                 # the plume
    for k, da in enumerate((-0.5, -0.17, 0.17, 0.5)):      # bars of silt fanning out, channels between
        a = a0 + math.pi + da
        for j, d in enumerate((0.26, 0.52)):
            x, y = ox + d * math.cos(a), oy + d * math.sin(a) * 0.9
            patch(objs, "tw_flat", x, y, F.h + 0.006, 0.13 - 0.03 * j, rng, SILT if (k + j) % 2 else SAND, sx=1.7, sy=0.42, rot=a, wob=0.3, rim=SAND_D)
    reeds(objs, F, rng, 8, lambda x, y: math.hypot(x - ox * 0.75, y - oy * 0.75) < 0.3)
    return T.finish(F, objs, props)

# ------------------------------------------------------------------ the biomes' water
def floe(objs, x, y, z, r, rng, sy=0.8, rot=0.0):
    patch(objs, "tw_ice", x, y, z, r, rng, ICE, sy=sy, rot=rot, wob=0.35, seg=14, rim=ICE_B)

def snow_ice(v):
    F, objs, props = body("snow", "tw_ice", v)
    rng = F.rng
    if v == 1:      # pack ice: many floes, close
        for (x, y) in C.scatter(11, 0.08, 0.2, rng):
            floe(objs, x, y, F.h + 0.012, rng.uniform(0.1, 0.17), rng, rot=rng.uniform(0, 3))
    elif v == 2:    # a berg on its floe
        bx, by = rng.uniform(-0.1, 0.1), rng.uniform(-0.05, 0.1)
        floe(objs, bx, by, F.h + 0.012, 0.36, rng)
        for (dx, dy, r, hgt) in ((0.0, 0.03, 0.15, 0.3), (-0.14, -0.02, 0.1, 0.17), (0.13, -0.05, 0.08, 0.12)):
            fs = C.cone(props["snow"], bx + dx, by + dy, F.h + 0.005, r, r * 0.25, hgt, seg=6, rot=rng.random() * 3, jit=0.2, rng=rng)
            props["snow"].paint(fs, lambda co, z0=F.h, hh=hgt: mix(hx("#8fc4e0"), hx("#fbfeff"), smooth01((co.z - z0) / hh)), smooth=False)
        for (x, y) in ((-0.5, 0.3), (0.52, -0.3), (0.45, 0.34)):
            floe(objs, x, y, F.h + 0.012, 0.1, rng)
    else:           # a sheet of ice with leads of open water
        floe(objs, -0.2, 0.14, F.h + 0.012, 0.44, rng, sy=0.7, rot=0.3)
        floe(objs, 0.34, -0.22, F.h + 0.012, 0.33, rng, sy=0.7, rot=-0.4)
        floe(objs, 0.42, 0.34, F.h + 0.012, 0.14, rng)
    return T.finish(F, objs, props)

def ash_water(v):
    F, objs, props = body("ashw", "tw_ash", v, swell=0.002)
    rng = F.rng
    dark = [hx("#2a2625"), hx("#3a3533"), hx("#201d1c")]
    if v == 1:      # rafts of ash and pumice
        for (x, y) in C.scatter(8, 0.1, 0.22, rng):
            patch(objs, "tw_flat", x, y, F.h + 0.005, rng.uniform(0.09, 0.17), rng, mul(hx("#8c8478"), rng.uniform(0.8, 1.15)), sx=1.5, sy=0.5, rot=rng.uniform(-0.3, 0.3), wob=0.4, rim="#5a534c")
        stones(props, F, rng, C.scatter(3, 0.2, 0.3, rng), 0.04, 0.07, dark)
    else:           # black rocks, and fire seen under the water (dim: the owner's lava - 30 %)
        pts = C.scatter(3, 0.22, 0.34, rng)
        for (x, y) in pts:
            patch(objs, "lava", x, y, F.h + 0.003, rng.uniform(0.07, 0.1), rng, mul(hx("#ff7a1c"), 0.7), sy=0.7, wob=0.35, rim=mul(hx("#a8320c"), 0.7))
        stones(props, F, rng, [(x + 0.12, y - 0.03) for (x, y) in pts] + [(x - 0.11, y + 0.05) for (x, y) in pts], 0.05, 0.09, dark)
    return T.finish(F, objs, props)

def swamp_pool(v):
    F, objs, props = body("swamp", "tw_swamp", v, swell=0.001)
    rng = F.rng
    if v == 1:      # duckweed: a bright green skin in drifts
        for (x, y) in C.scatter(7, 0.1, 0.24, rng):
            patch(objs, "tw_flat", x, y, F.h + 0.004, rng.uniform(0.13, 0.22), rng, mul(hx("#a4c23c"), rng.uniform(0.85, 1.1)), sx=1.3, sy=0.6, rot=rng.uniform(0, 3), wob=0.45, rim="#7a9a34")
        reeds(objs, F, rng, 6, lambda x, y: C.edge_dist(x, y) < 0.3, col=("#93a43a", "#b4bc4c"))
    else:           # drowned trunks, pads, a mat of weed
        for (x, y) in C.scatter(3, 0.22, 0.36, rng):
            T.dead_tree(props, x, y, F.h, rng.uniform(1.2, 1.6), rng, col="#3a3026")
        pads(objs, props, F, rng, 8, 0.0, 0.05, 0.42, 0.07, 0.11, col="#6f9a3c", flowers=2)
    return T.finish(F, objs, props)

def mist_lake(v):
    # (every colour laid here stays inside the grey-teal band #7ba39e .. #9fbcb8: lighter runs into Ember's near-white
    #  fill, darker into Ember's dark and land colours, for colour-blind eyes — so no white mist bank, no dark-footed crystal)
    F, objs, props = body("mist", "tw_mist", v, swell=0.0015)
    rng = F.rng
    if v == 1:      # long bands of mist lying on the water
        for (x, y) in C.scatter(5, 0.12, 0.3, rng):
            patch(objs, "tw_flat", x, y, F.h + 0.006, rng.uniform(0.12, 0.2), rng, "#9fbcb8", sx=1.9, sy=0.36, rot=rng.uniform(-0.2, 0.2), wob=0.4, rim="#96b8b4")
    else:           # pale stones in a line, grey sedge round them
        pts = [(-0.34 + 0.22 * i, -0.08 + 0.1 * math.sin(i * 1.9)) for i in range(4)]
        for (x, y) in pts:
            patch(objs, "tw_flat", x, y, F.h + 0.012, rng.uniform(0.08, 0.11), rng, "#84aaa4", sy=0.7, wob=0.3, seg=12, rim="#7ba39e")
        reeds(objs, F, rng, 9, lambda x, y: any(0.1 < math.hypot(x - px, y - py) < 0.22 for (px, py) in pts), col=("#84aaa4", "#96b8b4"), hgt=0.1)
    return T.finish(F, objs, props)

def sand_lagoon(v):
    F, objs, props = body("lagoon", "tw_lagoon", v, swell=0.002)
    rng = F.rng
    if v == 1:      # a ring of sand, the lagoon inside it
        for k in range(7):
            a = k * math.tau / 7 + rng.uniform(-0.15, 0.15)
            if k == 2: continue                                  # the pass to open water
            patch(objs, "tw_flat", 0.5 * math.cos(a), 0.44 * math.sin(a), F.h + 0.006, 0.15, rng, "#f0dfae", sx=1.6, sy=0.5, rot=a + math.pi / 2, wob=0.3, rim="#d8c088")
    else:           # a sand spit with a palm, stones off its point
        patch(objs, "tw_flat", -0.12, 0.08, F.h + 0.006, 0.3, rng, "#f0dfae", sx=1.5, sy=0.5, rot=0.5, wob=0.3, rim="#d8c088")
        T.palm(props, -0.16, 0.1, F.h + 0.008, 1.5, rng)
        stones(props, F, rng, [(0.3, -0.2), (0.42, -0.12), (0.36, -0.3)], 0.04, 0.07, T.ramp_of(T.P["sand"]["rock"]))
    return T.finish(F, objs, props)

KINDS = dict(deep=(deep, 2), reef=(reef, 2), shoal=(shoal, 2), lake=(lake, 3), pond=(pond, 2), delta=(delta, 2),
             snow_ice=(snow_ice, 3), ash_water=(ash_water, 2), swamp_pool=(swamp_pool, 2), mist_lake=(mist_lake, 2), sand_lagoon=(sand_lagoon, 2))
def jobs():
    return [(f"{k}_{v}", k, (lambda fn=fn, v=v: fn(v))) for k, (fn, n) in KINDS.items() for v in range(1, n + 1)]
T.jobs = jobs

if __name__ == "__main__":
    T.main()
