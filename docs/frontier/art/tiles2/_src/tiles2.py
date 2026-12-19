# Wylls terrain looks (tile-art, 2026-12-08): more ground variants and four biome looks, in the map art's own pipeline
# (style A, 2.5D diorama; docs/frontier/art/units/_src/common.py + render_a.py are the tile pipeline's helpers).
# VISUAL ONLY: every sprite is the ground of an EXISTING kind of land (grassland / plains / hills / water); which look
# a tile wears is chosen by the page (map/tilelook.mjs) from its world coordinates. No rule reads any of this.
#   temperate (the first art's own palette), variants 4..6:   <terrain>_<4..6>
#   sand / snow / ash / mist / swamp, variants 1..3:                  <look>_<terrain>_<1..3>
# Same cell as the first tiles: 88 x 104 px at @1x, hex centre at (44, 62); camera, sun, world light and grade are
# render_a.py's. One pass per tile (ground with what lies low on it), as art/terrain.
#   blender -b --factory-startup --python tiles2.py -- [samples] [only,names or looks]
#   TILES2_CPU=1 blender …      (CPU device: no Metal kernel compile)
#   ./export.sh                 (WebP into permutation-server/web/frontier/art/looks)
import bpy, sys, os, math, random
from mathutils import Vector, noise
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "units", "_src"))
import common as C
import render_a as RA
hx, mix, mul, smooth01 = C.hx, C.mix, C.mul, C.smooth01

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RA.SAMPLES = int(ARGV[0]) if ARGV and ARGV[0].isdigit() else 192
ONLY = set(ARGV[1].split(",")) if len(ARGV) > 1 else None
MASTER = int(os.environ.get("TILES2_MASTER", "4"))
OUT = os.environ.get("TILES2_OUT") or os.path.join(HERE, "..", "_out")
TERRAINS = ["grassland", "plains", "hills", "water"]
LOOKS = ["sand", "snow", "ash", "mist", "swamp"]

# ------------------------------------------------------------------ palettes (ground ramps dark → light)
P = dict(
    sand=dict(grass=["#cfae72", "#dcc088", "#e6cf9c"], plains=["#e0b872", "#ecc985", "#f3d89a"], hills=["#c99a62", "#d6ab72", "#e0bc86"],
              rock=["#b9794e", "#c98a5a", "#a86a44"], tuft=["#9a9450", "#b0a25a"], bush=["#6f8a48", "#7f9650"], stone=["#b89a74", "#c9ad88", "#a88a66"],
              water=(["#1f8f96", "#2aa3a6", "#3cb8b4"], "#8fe0d6", "#eafff6")),
    snow=dict(grass=["#cfdbe4", "#e2eaf0", "#f1f5f8"], plains=["#dfe8f0", "#edf2f6", "#f8fafb"], hills=["#d3dee8", "#e6edf2", "#f4f7f9"],
              rock=["#8e96a2", "#a6adb8", "#7c8490"], tuft=["#6f9468", "#8aa87e"], bush=["#5f8a6a", "#4f7a5c"], stone=["#8a919a", "#9ea5ad", "#7a818b"],
              water=(["#5a9fc4", "#72b3d2", "#8ec6e0"], "#cfeaf4", "#ffffff")),
    ash=dict(grass=["#3b3836", "#4a4541", "#5a534c"], plains=["#2f2c2c", "#3c3836", "#4a4541"], hills=["#4a4542", "#5a544f", "#6a635c"],
             rock=["#4a423e", "#5e544d", "#3a3432"], tuft=["#8c8170", "#a39680"], bush=["#6a3a2a", "#8a4a2c"], stone=["#2a2625", "#3a3533", "#201d1c"],
             water=(["#1c3a44", "#24485a", "#2f5a68"], "#4f8a94", "#ffb46a")),
    mist=dict(grass=["#454a80", "#565a98", "#6a6cae"], plains=["#544f78", "#666090", "#7a74a6"], hills=["#54498a", "#665aa2", "#7c6eb8"],
              rock=["#5a4a8a", "#6e5ca4", "#4a3c78"], tuft=["#3fa8a0", "#5cc4b4"], bush=["#7a4aa8", "#9460c0"], stone=["#5a5486", "#6c6698", "#4a4474"],
              water=(["#2a2c6a", "#343a84", "#40509a"], "#6a8ad0", "#8ff4f0")),
    swamp=dict(grass=["#3d5030", "#4e6038", "#607042"], plains=["#5c5236", "#6e6240", "#80724c"], hills=["#42563a", "#546842", "#687a4c"],
               rock=["#4a5240", "#5e6850", "#3c4434"], tuft=["#93a43a", "#b4bc4c"], bush=["#356a34", "#447a3c"], stone=["#5a5e4c", "#6c705c", "#4a4e40"],
               water=(["#27402c", "#33503a", "#426446"], "#7c9c68", "#cfe690")),
)
GLOW = dict(ash="#ff7a1c", mist="#5ff2e6", sand="#7a5a36", snow="#f4fbff", swamp="#cfe690")
def ramp_of(names):
    return [hx(n) for n in names]

# ------------------------------------------------------------------ materials
def crack_mat(name, crack, emit, scale, width, patch, base_rough=0.9, grain=0.22):
    """Ground whose colour is the vertex colour, split by cracks (Voronoi edges) of colour `crack`, glowing when `emit` > 0.
    `patch`: how much of the ground is cracked (0 all … 1 none): a soft noise decides where."""
    t = RA.NT(name)
    vc = t.N.new("ShaderNodeVertexColor"); vc.layer_name = "col"
    k = t.math("MULTIPLY_ADD", t.noise(70.0), grain, 1 - grain / 2)
    base = t.vmul(t.vmul(vc.outputs["Color"], k), t.ao_k(0.05, 0.5))
    # (the cell walls wander a little: plates, not a honeycomb)
    warp = t.N.new("ShaderNodeVectorMath"); warp.operation = "ADD"
    nz = t.N.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 3.0
    t.L.new(t.coord(), nz.inputs["Vector"])
    sc = t.N.new("ShaderNodeVectorMath"); sc.operation = "SCALE"; sc.inputs["Scale"].default_value = 0.22
    t.L.new(nz.outputs["Color"], sc.inputs[0])
    t.L.new(t.coord(), warp.inputs[0]); t.L.new(sc.outputs[0], warp.inputs[1])
    # (every tile has its own plates: the object's "seed" shifts the pattern — look_tile sets it from the tile's name)
    sd = t.N.new("ShaderNodeAttribute"); sd.attribute_type = "OBJECT"; sd.attribute_name = "seed"
    sh = t.N.new("ShaderNodeVectorMath"); sh.operation = "ADD"
    t.L.new(warp.outputs[0], sh.inputs[0]); t.L.new(sd.outputs["Vector"], sh.inputs[1])
    vor = t.N.new("ShaderNodeTexVoronoi"); vor.feature = "DISTANCE_TO_EDGE"; vor.inputs["Scale"].default_value = scale
    t.L.new(sh.outputs[0], vor.inputs["Vector"])
    nz2 = t.N.new("ShaderNodeTexNoise"); nz2.inputs["Scale"].default_value = 2.2; nz2.inputs["Detail"].default_value = 2.0
    t.L.new(sh.outputs[0], nz2.inputs["Vector"])
    line = t.math("LESS_THAN", vor.outputs["Distance"], width)
    where = t.math("GREATER_THAN", nz2.outputs["Fac"], patch)
    inner = t.math("MULTIPLY", vc.outputs["Alpha"], 2.5, clamp=True)
    mask = t.math("MULTIPLY", t.math("MULTIPLY", line, where), inner)
    # (a soft halo beside a glowing crack: the heat in the stone)
    halo = t.math("MULTIPLY", t.math("MULTIPLY", t.math("LESS_THAN", vor.outputs["Distance"], width * 2.4), where), inner)
    cc = C.lin(hx(crack))
    col = t.mixc(mask, base, cc)
    if emit:
        col = t.mixc(t.math("MULTIPLY", halo, 0.2), col, cc)
        t.L.new(t.mixc(mask, (0, 0, 0), cc), t.bsdf.inputs["Emission Color"])
        t.bsdf.inputs["Emission Strength"].default_value = emit
    t.bump(t.math("MULTIPLY_ADD", mask, -0.9, t.noise(120.0)), 0.3, 0.012)
    RA._M[name] = t.finish(col, rough=base_rough, spec=0.18)

def plain_mat(name, rough=0.92, spec=0.15, grain=0.2, sss=0.0, bump=0.18, fine=70.0):
    t = RA.NT(name)
    k = t.math("MULTIPLY_ADD", t.noise(fine), grain, 1 - grain / 2)
    col = t.vmul(t.vmul(t.vcol(), k), t.ao_k(0.05, 0.55))
    t.bump(t.noise(fine * 2), bump)
    RA._M[name] = t.finish(col, rough=rough, spec=spec, sss=sss)

def water_mat(name, body, facing, fleck, rough=0.07, fleck_k=0.22, fleck_thr=0.71, emit=0.0):
    """render_a.py's water with another body: three ramp stops, the colour it turns at a glancing angle, its flecks."""
    t = RA.NT(name)
    vc = t.N.new("ShaderNodeVertexColor"); vc.layer_name = "col"
    inner = vc.outputs["Alpha"]
    mp = t.node("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.0, 2.8, 1.0)
    t.L.new(t.coord(), mp.inputs["Vector"])
    fac = t.math("MULTIPLY_ADD", t.math("SUBTRACT", t.noise(3.0, mp.outputs["Vector"], 3.0), 0.5), inner, 0.5)
    b = t.ramp(fac, body, [0.35, 0.5, 0.65])
    lw = t.node("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.35
    col = t.mixc(lw.outputs["Facing"], b, C.lin(hx(facing)))
    fl = t.math("MULTIPLY", t.math("MULTIPLY", t.math("GREATER_THAN", t.noise(26.0, mp.outputs["Vector"], 6.0, 0.6), fleck_thr), inner), fleck_k)
    col = t.mixc(fl, col, C.lin(hx(fleck)))
    if emit:
        t.L.new(t.mixc(fl, (0, 0, 0), C.lin(hx(fleck))), t.bsdf.inputs["Emission Color"])
        t.bsdf.inputs["Emission Strength"].default_value = emit
    t.bump(t.math("MULTIPLY", t.math("MULTIPLY_ADD", t.noise(30.0, mp.outputs["Vector"], 3.0), 0.4, t.noise(9.0, mp.outputs["Vector"], 4.0)), inner), 0.14, 0.01)
    RA._M[name] = t.finish(col, rough=rough, spec=0.75)

def glow_mat(name, strength, rough=0.25):
    t = RA.NT(name)
    col = t.vmul(t.vcol(), t.ao_k(0.04, 0.6))
    t.L.new(t.vcol(), t.bsdf.inputs["Emission Color"])
    t.bsdf.inputs["Emission Strength"].default_value = strength
    RA._M[name] = t.finish(col, rough=rough, spec=0.5)

def materials():
    plain_mat("g_sand", rough=0.95, grain=0.14, fine=110.0, bump=0.1)
    plain_mat("g_snow", rough=0.5, spec=0.32, grain=0.06, sss=0.1, bump=0.1, fine=40.0)
    plain_mat("g_ash", rough=0.96, grain=0.3, fine=90.0, bump=0.3)
    plain_mat("g_mist", rough=0.85, grain=0.22, fine=80.0, bump=0.22)
    plain_mat("g_swamp", rough=0.7, spec=0.3, grain=0.26, fine=60.0, bump=0.3)
    glow_mat("lava", 1.3, rough=0.4)
    crack_mat("c_sand", "#8a6a44", 0.0, 4.2, 0.02, 0.5, grain=0.14)           # dry pans between the dunes
    crack_mat("c_ash", GLOW["ash"], 2.6, 3.4, 0.015, 0.44, grain=0.3)          # basalt plates over the fire
    crack_mat("c_ash_few", GLOW["ash"], 3.2, 2.6, 0.016, 0.52, grain=0.3)
    crack_mat("c_mist", GLOW["mist"], 1.6, 3.0, 0.013, 0.46)                  # slabs with a cold light in the seams
    crack_mat("c_ice", "#f6fcff", 0.0, 2.4, 0.02, 0.2, base_rough=0.16, grain=0.05)
    for look in LOOKS:
        body, facing, fleck = P[look]["water"]
        water_mat("w_" + look, body, facing, fleck, rough=0.12 if look == "snow" else 0.07,
                  fleck_k=0.5 if look in ("ash", "mist") else 0.26, fleck_thr=0.74 if look in ("ash", "mist") else 0.7,
                  emit=1.6 if look in ("ash", "mist") else 0.0)
    glow_mat("crystal", 2.2)
    glow_mat("glowf", 3.5, rough=0.5)

# ------------------------------------------------------------------ geometry helpers
def field(key, v, stops, h=C.H_LAND):
    F = C.Field(key, v, "A")
    F.h = h
    F.stops = stops
    C.EXCLUDE[0] = lambda x, y: C.free_spot(F, x, y)
    return F

def edge_k(x, y, w=0.16):
    return smooth01(C.edge_dist(x, y) / w)

def recolor_slot(ob, slot, fn):
    me = ob.data
    col = me.attributes["col"].data
    for poly in me.polygons:
        if poly.material_index == slot:
            for li in poly.loop_indices:
                co = me.vertices[me.loops[li].vertex_index].co
                col[li].color = C.lin(fn(co, poly)) + (col[li].color[3],)

def mounds(F, base, jit=0.04, amp=1.45, bumps=0.018):
    rng = F.rng
    ms = [(x + rng.uniform(-jit, jit), y + rng.uniform(-jit, jit), a, s) for x, y, a, s in base]
    F.hmounds = ms
    F.height_fn = lambda x, y: amp * sum(a * math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s)) for cx, cy, a, s in ms) + bumps * F.n(x, y, 6)
    F.fade = 0.24

HILL_BASE = {1: [(-0.3, 0.2, 0.3, 0.2), (0.33, 0.12, 0.25, 0.17), (0.0, -0.32, 0.22, 0.18)],
             2: [(-0.2, 0.3, 0.26, 0.19), (0.34, -0.05, 0.3, 0.2), (-0.3, -0.3, 0.2, 0.15)],
             3: [(0.0, 0.1, 0.34, 0.24), (-0.4, -0.2, 0.18, 0.14), (0.4, -0.3, 0.17, 0.13)],
             4: [(0.02, 0.06, 0.42, 0.27)],                                                         # one broad down
             5: [(-0.34, 0.26, 0.26, 0.16), (-0.08, 0.1, 0.3, 0.17), (0.18, -0.08, 0.3, 0.17), (0.42, -0.26, 0.22, 0.15)],   # a ridge across the tile
             6: [(-0.36, 0.3, 0.2, 0.13), (0.36, 0.3, 0.2, 0.13), (-0.36, -0.3, 0.2, 0.13), (0.34, -0.32, 0.2, 0.13), (0.0, 0.0, 0.16, 0.12)]}   # knolls

def hill_ground(F, roles, rockfn, steep=0.83, cuts=44):
    def role(f):
        c = f.calc_center_median()
        return (1, 0) if f.normal.z < steep and c.z > F.h + 0.14 else (0, 0)
    g = C.ground(F, roles, cuts, face_role=role, scale=1.02)
    if rockfn:
        recolor_slot(g, 1, rockfn)
    return g

def props_set():
    d = {k: C.MB(k, [k], smooth=(k == "foliage")) for k in ("foliage", "conifer", "bark", "rock", "flower", "bush", "crystal", "glowf", "snow")}
    d["frond"] = C.MB("frond", ["grass"])
    return d

# ---- the big pieces: what tells a biome at the map's ordinary zoom (owner 2026-12-08 18:30: large, distinct, saturated)
def palm(props, x, y, z, s, rng):
    tr = props["bark"]
    hgt = 0.26 * s
    lean = rng.uniform(-0.03, 0.03)
    fs = C.cone(tr, x, y, z - 0.01, 0.022 * s, 0.014 * s, hgt, seg=6)
    for f in fs:
        for v in f.verts:
            v.co.x += lean * (v.co.z - z) / hgt
    tr.paint(fs, lambda co: mix(hx("#7a5a3a"), hx("#a8845a"), smooth01((co.z - z) / hgt)), smooth=False)
    top = (x + lean, y, z + hgt - 0.012)
    for i in range(9):
        a = i * math.tau / 9 + rng.uniform(-0.2, 0.2)
        C.blade(props["frond"], top, a, 0.13 * s, 0.05 * s, 0.026 * s, hx("#3f8a3a"), hx("#7fc24a"), droop=0.05 * s)

def cactus(props, x, y, z, s, rng):
    mb = props["bush"]
    col = hx("#3f9a52")
    def arm(ax, ay, az, r, h):
        fs = C.cone(mb, ax, ay, az, r, r * 0.8, h, seg=7)
        mb.paint(fs, lambda co: mul(col, 0.7 + 0.5 * smooth01((co.z - az) / h)), smooth=True)
        fs = C.blob(mb, ax, ay, az + h, r * 0.82, rng, sub=1, jit=0.05)
        mb.paint(fs, lambda co: mul(col, 1.2), smooth=True)
    arm(x, y, z - 0.01, 0.03 * s, 0.2 * s)
    arm(x + 0.05 * s, y, z + 0.07 * s, 0.018 * s, 0.09 * s)
    arm(x - 0.05 * s, y + 0.01, z + 0.04 * s, 0.018 * s, 0.1 * s)

def dead_tree(props, x, y, z, s, rng, col="#2a2422"):
    tr = props["bark"]
    c = hx(col)
    fs = C.cone(tr, x, y, z - 0.01, 0.022 * s, 0.006 * s, 0.24 * s, seg=5)
    tr.paint(fs, lambda co: mul(c, 0.8 + 0.6 * smooth01((co.z - z) / (0.24 * s))), smooth=False)
    for i in range(3):
        a = rng.uniform(0, math.tau)
        bx, by, bz = x + 0.03 * s * math.cos(a), y + 0.03 * s * math.sin(a), z + (0.09 + 0.04 * i) * s
        fs = C.cone(tr, bx, by, bz, 0.008 * s, 0.003 * s, 0.07 * s, seg=4)
        for f in fs:
            for v in f.verts:
                k = (v.co.z - bz) / (0.07 * s)
                v.co.x += 0.05 * s * math.cos(a) * k; v.co.y += 0.05 * s * math.sin(a) * k
        tr.paint(fs, lambda co: mul(c, 1.2), smooth=False)

def pool(objs, role, x, y, z, r, rng, colour, squash=0.8):
    mb, c = disc("pool", role, x, y, z, r, rng, wob=0.2, seg=20)
    for vtx in mb.bm.verts:
        vtx.co.y = y + (vtx.co.y - y) * squash
    paint_disc(mb, c, colour)
    objs.append(mb.link())

def big_pieces(look, v, F, objs, props, rng, clear):
    """One or two large pieces per grassland tile of a look, off the tile's middle (a village or a host stands there)."""
    spots = C.scatter(3 if v != 2 else 2, 0.22, 0.46, rng, accept=lambda x, y: math.hypot(x, y) > 0.36, avoid=clear)
    for i, (x, y) in enumerate(spots):
        z = F.z(x, y)
        if look == "sand":
            (palm if (v + i) % 2 else cactus)(props, x, y, z, rng.uniform(2.1, 2.6), rng)
        elif look == "snow":
            C.conifer(props, x, y, z, rng.uniform(1.9, 2.4), rng, [hx("#3f8a72"), hx("#4c987e"), hx("#5aa68a")])
            fs = C.blob(props["snow"], x, y, z + 0.3, 0.05, rng, sub=1, sz=0.6, jit=0.2)
            props["snow"].paint(fs, lambda co: hx("#f6fafb"), smooth=True)
        elif look == "ash":
            if i != 1:
                pool(objs, "lava", x, y, z + 0.014, rng.uniform(0.2, 0.27), rng, hx("#f25a0c"))
            else:
                dead_tree(props, x, y, z, rng.uniform(2.0, 2.4), rng)
        elif look == "mist":
            crystal(props, x, y, z, rng.uniform(2.6, 3.3), rng, [hx("#6ff0e4"), hx("#b08cff"), hx("#ff8ce0")])
        elif look == "swamp":
            if i != 1:
                pool(objs, "w_swamp", x, y, z + 0.014, rng.uniform(0.2, 0.28), rng, hx("#1f4a44"))
            else:
                dead_tree(props, x, y, z, rng.uniform(2.0, 2.4), rng, col="#4a4236")
        clear.append((x, y, 0.2))

def mushroom(props, x, y, z, s, rng, col):
    fs = C.cone(props["bark"], x, y, z - 0.01, 0.014 * s, 0.01 * s, 0.09 * s, seg=6)
    props["bark"].paint(fs, lambda co: hx("#d8d0e8"), smooth=False)
    mb = props["glowf"]
    fs = C.blob(mb, x, y, z + 0.09 * s, 0.05 * s, rng, sub=2, sz=0.55, jit=0.05)
    mb.paint(fs, lambda co: col, smooth=True)

def more_pieces(look, v, F, objs, props, rng, clear):
    """Variants 4 and 5 of a look's grassland: one more large thing each, so a region does not repeat three pictures."""
    spots = C.scatter(2, 0.24, 0.4, rng, accept=lambda x, y: math.hypot(x, y) > 0.38, avoid=clear)
    for i, (x, y) in enumerate(spots):
        z = F.z(x, y)
        if look == "sand":
            if v == 4:      # an oasis
                pool(objs, "w_sand", x, y, z + 0.014, 0.22, rng, hx("#2aa3a6"))
                palm(props, x + 0.2, y + 0.05, z, 2.2, rng)
                break
            C.rock(props["rock"], x, y, z + 0.05, 0.12, rng, ramp_of(P["sand"]["rock"]), flat=1.25)      # red rock stacks
            C.rock(props["rock"], x + 0.02, y, z + 0.2, 0.07, rng, ramp_of(P["sand"]["rock"]), flat=1.0)
        elif look == "snow":
            if v == 4:      # a frozen pond
                pool(objs, "c_ice", x, y, z + 0.014, 0.24, rng, hx("#bfe4f2"))
                break
            C.rock(props["rock"], x, y, z + 0.04, 0.11, rng, ramp_of(P["snow"]["stone"]), flat=0.9)
            fs = C.blob(props["snow"], x, y, z + 0.13, 0.09, rng, sub=2, sz=0.45, jit=0.15)
            props["snow"].paint(fs, lambda co: hx("#f6fafb"), smooth=True)
        elif look == "ash":
            if v == 4:      # one wide lake of fire
                pool(objs, "lava", x, y, z + 0.014, 0.33, rng, hx("#f25a0c"))
                break
            dead_tree(props, x, y, z, rng.uniform(2.0, 2.6), rng)
        elif look == "mist":
            if v == 4:      # one giant spire
                crystal(props, x, y, z, 4.4, rng, [hx("#6ff0e4"), hx("#b08cff")])
                break
            for k in range(3):   # a ring of glowing caps
                a = k * 2.1 + i
                mushroom(props, x + 0.1 * math.cos(a), y + 0.08 * math.sin(a), z, rng.uniform(1.6, 2.4), rng, [hx("#ff6ad8"), hx("#6ff0e4"), hx("#ffd86a")][k])
        elif look == "swamp":
            if v == 4:      # a wide pool with pads
                pool(objs, "w_swamp", x, y, z + 0.014, 0.33, rng, hx("#1f4a44"))
                for k in range(5):
                    a, d = rng.uniform(0, math.tau), rng.uniform(0.03, 0.2)
                    mb, c = disc("pad", "foliage", x + d * math.cos(a), y + d * math.sin(a) * 0.8, z + 0.02, rng.uniform(0.04, 0.06), rng, wob=0.08, seg=12)
                    paint_disc(mb, c, hx("#7fae40"))
                    objs.append(mb.link())
                break
            dead_tree(props, x, y, z, rng.uniform(2.0, 2.6), rng, col="#4a4236")      # drowned trees, lights among them
            for k in range(3):
                fs = C.blob(props["glowf"], x + rng.uniform(-0.12, 0.12), y + rng.uniform(-0.1, 0.1), z + rng.uniform(0.08, 0.2), 0.022, rng, sub=1, jit=0.05)
                props["glowf"].paint(fs, lambda co: hx("#d8ff7a"), smooth=True)
        clear.append((x, y, 0.2))

# ------------------------------------------------------------------ temperate variants 7 and 8, and the coast
def big_tree(props, x, y, z, s, rng, flat=False):
    C.broadleaf(props, x, y, z, s, rng, C.PAL["foliage"])
    if flat:    # a wide, low crown (the lone tree of an open plain)
        pass

def temperate2(terrain, v):
    PAL = C.PAL
    props = props_set()
    objs = []
    if terrain == "grassland":
        F = field("grassland", v, PAL["grass"])
        rng = F.rng
        F.height_fn = lambda x, y: 0.02 * F.n(x, y, 3.2)
        objs.append(C.ground(F, ["ground"], 44, scale=1.02)); objs.append(C.walls(F, 1.02))
        objs.append(C.grass_clumps(F, PAL["grass"], rng, 90, 0.042))
        if v == 7:      # a great old tree and its seedlings
            x, y = rng.choice([(-0.42, 0.22), (0.42, 0.2), (0.4, -0.3)])
            big_tree(props, x, y, F.z(x, y), 2.5, rng)
            for (bx, by) in C.scatter(3, 0.14, 0.3, rng, avoid=[(x, y, 0.3)]):
                C.bush(props["bush"], bx, by, F.z(bx, by), 1.2, rng, PAL["foliage"][:3])
        else:           # heather: drifts of purple over the turf
            for (x, y) in C.scatter(120, 0.06, 0.05, rng, accept=lambda x, y: F.n(x, y, 2.2, 7.0) > -0.05):
                C.flower(props["flower"], x, y, F.z(x, y) + 0.02, rng, [hx("#b45ad0"), hx("#d07ae0"), hx("#9a48c0")])
            rocks(props, F, rng, 3, PAL["rock"], 0.03, 0.05, moss=PAL["moss"])
        for (x, y) in C.scatter(8, 0.08, 0.12, rng):
            C.flower(props["flower"], x, y, F.z(x, y) + 0.018, rng, PAL["flowers"])
        return finish(F, objs, props)
    if terrain == "plains":
        F = field("plains", v, PAL["plains"])
        rng = F.rng
        F.height_fn = lambda x, y: 0.012 * F.n(x, y, 2.8)
        objs.append(C.ground(F, ["ground"], 44, scale=1.02)); objs.append(C.walls(F, 1.02))
        objs.append(C.grass_clumps(F, PAL["plains"], rng, 80, 0.062, key="wheat", blades=(18, 26), tip=1.35, yellow=0.85, min_d=0.05))
        if v == 7:      # sunflowers: tall, in a drift across the tile
            for (x, y) in C.scatter(26, 0.1, 0.09, rng, accept=lambda x, y: abs(F.n(x, y, 1.6, 3.0)) < 0.22 and math.hypot(x, y) > 0.25):
                z = F.z(x, y)
                fs = C.cone(props["bush"], x, y, z, 0.006, 0.005, 0.11, seg=4)
                props["bush"].paint(fs, lambda co: hx("#4f8a3a"), smooth=False)
                fs = C.blob(props["flower"], x, y - 0.005, z + 0.115, 0.03, rng, sub=1, sz=0.5, jit=0.05)
                props["flower"].paint(fs, lambda co: hx("#f6c81a"), smooth=True)
                fs = C.blob(props["bark"], x, y - 0.012, z + 0.12, 0.013, rng, sub=1, sz=0.5, jit=0.05)
                props["bark"].paint(fs, lambda co: hx("#5a3a1e"), smooth=True)
        else:           # a lone tree on the open plain
            x, y = rng.choice([(-0.4, 0.25), (0.42, 0.18), (-0.38, -0.3)])
            big_tree(props, x, y, F.z(x, y), 2.1, rng)
            rocks(props, F, rng, 3, PAL["rock"], 0.02, 0.035)
        return finish(F, objs, props)
    F = field("hills", v, PAL["hills"])
    rng = F.rng
    mounds(F, HILL_BASE[4 if v == 7 else 2])
    objs.append(hill_ground(F, ["ground", "grock"], None)); objs.append(C.walls(F, 1.02))
    objs.append(C.grass_clumps(F, PAL["hills"], rng, 70, 0.038, accept=lambda x, y: F.raw(x, y) < 0.22 or rng.random() < 0.3))
    if v == 7:          # a crag: big stones breaking out of the down's crown
        (cx, cy, a, sg) = F.hmounds[0]
        for k in range(5):
            x, y = cx + rng.uniform(-0.14, 0.14), cy + rng.uniform(-0.1, 0.1)
            C.rock(props["rock"], x, y, F.z(x, y) + 0.02, rng.uniform(0.07, 0.12), rng, PAL["rock"], flat=1.0, moss=PAL["moss"])
    else:               # hills in flower
        for (x, y) in C.scatter(90, 0.07, 0.055, rng, accept=lambda x, y: F.raw(x, y) > 0.06):
            C.flower(props["flower"], x, y, F.z(x, y) + 0.02, rng, [hx("#f0cf52"), hx("#f4f1e6"), hx("#e88a3a")])
        rocks(props, F, rng, 3, PAL["rock"], 0.03, 0.05, moss=PAL["moss"])
    return finish(F, objs, props)

def coast(terrain, v):
    """Land beside water: a beach. Pale sand with the kind's own green thinned to tussocks, and what the sea leaves."""
    PAL = C.PAL
    props = props_set()
    objs = []
    sand = [hx("#d8c08a"), hx("#e6d09c"), hx("#f0deb0")]
    F = field("coast_" + terrain, v, sand)
    rng = F.rng
    F.height_fn = lambda x, y: 0.012 * F.n(x, y, 2.6) + 0.006 * math.sin(14 * y + 2 * F.n(x, y, 1.5))
    green = PAL["grass"] if terrain == "grassland" else PAL["plains"]
    base = F.color
    # (the green stays in islands: the kind still shows through the sand)
    isle = lambda x, y: edge_k(x, y, 0.2) * smooth01((F.n(x, y, 2.0, 5.0) - (0.05 if terrain == "grassland" else 0.2)) / 0.18)
    F.color = lambda x, y: mix(base(x, y), C.ramp(green, F.patch(x, y)), 0.85 * isle(x, y))
    objs.append(C.ground(F, ["g_sand"], 52, scale=1.02)); objs.append(C.walls(F, 1.02))
    objs.append(C.grass_clumps(F, green, rng, 60, 0.05, key="grass" if terrain == "grassland" else "wheat", yellow=0.5, accept=lambda x, y: isle(x, y) > 0.3))
    clear = []
    spots = C.scatter(2, 0.24, 0.5, rng, accept=lambda x, y: math.hypot(x, y) > 0.38)
    for i, (x, y) in enumerate(spots):
        z = F.z(x, y)
        kind = (v + i) % 3
        if kind == 0:       # a boat drawn up on the sand
            ang = rng.uniform(0, math.pi)
            mb = props["bark"]
            fs = C.blob(mb, x, y, z + 0.035, 0.1, rng, sub=2, sx=1.9, sy=0.75, sz=0.5, jit=0.04)
            for f in fs:
                for vv in f.verts:
                    dx, dy = vv.co.x - x, vv.co.y - y
                    vv.co.x, vv.co.y = x + dx * math.cos(ang) - dy * math.sin(ang), y + dx * math.sin(ang) + dy * math.cos(ang)
            mb.paint(fs, lambda co, zz=z: mix(hx("#7a4a2a"), hx("#c8884a"), smooth01((co.z - zz) / 0.07)), smooth=True)
            fs = C.blob(props["flower"], x, y, z + 0.062, 0.07, rng, sub=1, sx=1.7, sy=0.5, sz=0.12, jit=0.02)
            for f in fs:
                for vv in f.verts:
                    dx, dy = vv.co.x - x, vv.co.y - y
                    vv.co.x, vv.co.y = x + dx * math.cos(ang) - dy * math.sin(ang), y + dx * math.sin(ang) + dy * math.cos(ang)
            props["flower"].paint(fs, lambda co: hx("#2f7fb8"), smooth=True)
        elif kind == 1:     # palms lean over the beach
            palm(props, x, y, z, rng.uniform(2.0, 2.5), rng)
        else:               # driftwood and big shells
            dead_tree(props, x, y, z, 1.4, rng, col="#b8a888")
            for k in range(3):
                sx_, sy_ = x + rng.uniform(-0.14, 0.14), y + rng.uniform(-0.1, 0.1)
                fs = C.blob(props["flower"], sx_, sy_, F.z(sx_, sy_) + 0.012, 0.03, rng, sub=1, sz=0.5, jit=0.1)
                c = [hx("#f08a6a"), hx("#f4e6d8"), hx("#e86a8a")][k]
                props["flower"].paint(fs, lambda co, c=c: c, smooth=True)
        clear.append((x, y, 0.2))
    rocks(props, F, rng, 3, [hx("#b8a888"), hx("#c8b898")], 0.015, 0.03, avoid=clear)
    return finish(F, objs, props)

def finish(F, objs, props):
    for k, mb in props.items():
        if len(mb.bm.faces):
            objs.append(mb.link())
        else:
            mb.bm.free()
    C.EXCLUDE[0] = None
    for ob in objs:
        ob["seed"] = (F.seed.x * 0.37, F.seed.y * 0.37, 0.0)
    return F, objs

def rocks(props, F, rng, n, pal, rmin, rmax, margin=0.12, min_d=0.2, accept=None, moss=None, flat=0.65, avoid=()):
    pts = C.scatter(n, margin, min_d, rng, accept=accept, avoid=avoid)
    for (x, y) in pts:
        C.rock(props["rock"], x, y, F.z(x, y), rng.uniform(rmin, rmax), rng, pal, moss=moss, flat=flat)
    return pts

def crystal(props, x, y, z, s, rng, cols):
    """A cluster of spires: one tall, a few leaning beside it."""
    mb = props["crystal"]
    c = cols[rng.randrange(len(cols))]
    for i in range(rng.randint(3, 5)):
        k = 1.0 if i == 0 else rng.uniform(0.4, 0.7)
        dx, dy = (0, 0) if i == 0 else (rng.uniform(-0.05, 0.05) * s, rng.uniform(-0.04, 0.04) * s)
        hgt = 0.2 * s * k
        fs = C.cone(mb, x + dx, y + dy, z - 0.01, 0.03 * s * k, 0.004 * s, hgt, seg=5, rot=rng.random() * 6)
        mb.paint(fs, lambda co, zz=z, hh=hgt: mix(mul(c, 0.55), mul(c, 1.25), smooth01((co.z - zz) / hh)), smooth=False)

def disc(name, role, x, y, z, r, rng, wob=0.18, seg=28):
    """A flat patch (a pond, a floe, a pad): alpha of its colour = how far inside its rim."""
    mb = C.MB(name, [role])
    b = mb.bm
    seed = rng.random() * 50
    c = b.verts.new((x, y, z))
    ring = []
    for i in range(seg):
        a = i * math.tau / seg
        rr = r * (1 + wob * noise.noise(Vector((math.cos(a) * 1.3, math.sin(a) * 1.3, seed))))
        ring.append(b.verts.new((x + rr * math.cos(a), y + rr * math.sin(a), z)))
    for i in range(seg):
        b.faces.new((c, ring[i], ring[(i + 1) % seg]))
    return mb, c

def paint_disc(mb, centre, colour):
    for f in mb.bm.faces:
        f.smooth = True
        for l in f.loops:
            l[mb.col] = C.lin(colour) + (1.0 if l.vert == centre else 0.35,)
            l.vert[mb.pat] = 0.5

# ------------------------------------------------------------------ temperate: variants 4..6 of the first palette
def temperate(terrain, v):
    PAL = C.PAL
    props = props_set()
    objs = []
    if terrain == "water":
        F = field("water", v, [hx("#2a6a7c"), hx("#2f7285"), hx("#357a8c")], h=C.H_WATER)
        rng = F.rng
        swell = {4: 0.0035, 5: 0.007, 6: 0.0035}[v]
        F.height_fn = lambda x, y: swell * (F.n(x, y * 2.6, 9) + 0.5 * F.n(x, y * 3, 21))
        F.fade = 0.16
        objs.append(C.ground(F, ["water"], 24, scale=1.02))
        objs.append(C.walls(F, 1.02))
        if v == 4:      # lily pads in a quiet corner
            cx, cy = rng.uniform(-0.3, 0.3), rng.uniform(-0.25, 0.25)
            for i in range(7):
                a, d = rng.uniform(0, math.tau), rng.uniform(0.03, 0.24)
                mb, c = disc("pad", "foliage", cx + d * math.cos(a), cy + d * math.sin(a) * 0.8, F.h + 0.006, rng.uniform(0.028, 0.045), rng, wob=0.08, seg=12)
                paint_disc(mb, c, mul(hx("#5f8f48"), rng.uniform(0.9, 1.1)))
                objs.append(mb.link())
            for i in range(3):
                a, d = rng.uniform(0, math.tau), rng.uniform(0.05, 0.2)
                C.flower(props["flower"], cx + d * math.cos(a), cy + d * math.sin(a) * 0.8, F.h - 0.008, rng, [hx("#f6eef2"), hx("#f2b8cc")])
        if v == 6:      # a shoal: a few wet stones breaking the surface
            cx, cy = rng.uniform(-0.25, 0.25), rng.uniform(-0.2, 0.2)
            for i in range(6):
                a, d = rng.uniform(0, math.tau), rng.uniform(0.0, 0.2)
                C.rock(props["rock"], cx + d * math.cos(a), cy + d * math.sin(a), F.h + 0.002, rng.uniform(0.02, 0.045), rng, PAL["rock"], flat=0.5, moss=PAL["moss"] if i % 2 else None)
        return finish(F, objs, props)

    if terrain == "grassland":
        F = field("grassland", v, PAL["grass"])
        rng = F.rng
        F.height_fn = lambda x, y: 0.02 * F.n(x, y, 3.2)
        pond = None
        if v == 5:      # stony turf: bare earth shows through in patches
            base = F.color
            F.color = lambda x, y: mix(base(x, y), hx("#8a7a52"), 0.75 * edge_k(x, y, 0.2) * smooth01((F.n(x, y, 2.4, 5.0) - 0.08) / 0.2))
        if v == 6:      # a pond
            pond = (rng.uniform(-0.2, 0.2), rng.uniform(-0.12, 0.18), 0.21)
            px, py, pr = pond
            F.carve_fn = lambda x, y: 0.03 * (1 - smooth01((math.hypot(x - px, (y - py) * 1.25) - pr * 0.75) / (pr * 0.5)))
            base = F.color
            F.color = lambda x, y: mix(base(x, y), hx("#6f6a48"), 1 - smooth01((math.hypot(x - px, (y - py) * 1.25) - pr * 0.8) / (pr * 0.35)))
            keep = C.EXCLUDE[0]
            C.EXCLUDE[0] = lambda x, y: keep(x, y) and math.hypot(x - px, (y - py) * 1.25) > pr * 1.15
        objs.append(C.ground(F, ["ground"], 52, scale=1.02))
        objs.append(C.walls(F, 1.02))
        objs.append(C.grass_clumps(F, PAL["grass"], rng, 90, 0.042, accept=(lambda x, y: math.hypot(x - pond[0], (y - pond[1]) * 1.25) > pond[2] * 1.05) if pond else None))
        if pond:
            px, py, pr = pond
            mb, c = disc("pond", "water", px, py, F.h - 0.014, pr, rng, wob=0.12)
            for vtx in mb.bm.verts:
                vtx.co.y = py + (vtx.co.y - py) * 0.8
            paint_disc(mb, c, hx("#2f7285"))
            objs.append(mb.link())
            objs.append(C.grass_clumps(F, [hx("#4f7a3c"), hx("#5d8744")], rng, 22, 0.075, accept=lambda x, y: pr * 1.02 < math.hypot(x - px, (y - py) * 1.25) < pr * 1.3, blades=(12, 18), rad=0.02, yellow=0.2, min_d=0.05))
        clear = []
        for (x, y) in C.scatter(rng.randint(2, 4) if v != 4 else 2, 0.14, 0.3, rng):
            C.bush(props["bush"], x, y, F.z(x, y), 1.0, rng, PAL["foliage"][:3])
            clear.append((x, y, 0.06))
        rocks(props, F, rng, {4: 2, 5: 9, 6: 3}[v], PAL["rock"], 0.018, 0.034 if v == 5 else 0.03, min_d=0.16, moss=PAL["moss"], avoid=clear)
        # (4: a flower meadow, drifts of one colour)
        for (x, y) in C.scatter({4: 46, 5: 6, 6: 12}[v], 0.07, 0.085 if v == 4 else 0.12, rng, avoid=clear):
            cols = PAL["flowers"] if v != 4 else [PAL["flowers"][int((F.n(x, y, 2.0, 9.0) * 0.5 + 0.5) * 3.99) % 4]]
            C.flower(props["flower"], x, y, F.z(x, y) + 0.018, rng, cols)
        return finish(F, objs, props)

    if terrain == "plains":
        F = field("plains", v, PAL["plains"])
        rng = F.rng
        F.height_fn = lambda x, y: 0.012 * F.n(x, y, 2.8)
        if v == 5:      # dry ground: pale bare patches between the straw
            base = F.color
            F.color = lambda x, y: mix(base(x, y), hx("#b89a66"), 0.8 * edge_k(x, y, 0.2) * smooth01((F.n(x, y, 2.2, 4.0) - 0.02) / 0.22))
        objs.append(C.ground(F, ["ground"], 44, scale=1.02))
        objs.append(C.walls(F, 1.02))
        bare = (lambda x, y: F.n(x, y, 2.2, 4.0) < 0.1) if v == 5 else None
        objs.append(C.grass_clumps(F, PAL["plains"], rng, {4: 150, 5: 50, 6: 80}[v], 0.075 if v == 4 else 0.062, key="wheat", blades=(18, 26), tip=1.35, yellow=0.85, min_d=0.042 if v == 4 else 0.05, accept=bare))
        objs.append(C.grass_clumps(F, [hx("#7f9650"), hx("#8c9d55")], rng, 12 if v == 4 else 30, 0.036, key="grass", yellow=0.2))
        for (x, y) in C.scatter(rng.randint(1, 3), 0.18, 0.4, rng):
            C.bush(props["bush"], x, y, F.z(x, y), 0.9, rng, [PAL["foliage"][3], PAL["foliage"][2]])
        rocks(props, F, rng, 8 if v == 5 else 3, PAL["rock"], 0.015, 0.03 if v == 5 else 0.025)
        # (6: poppies among the straw)
        for (x, y) in C.scatter(30 if v == 6 else 5, 0.08, 0.09 if v == 6 else 0.14, rng):
            C.flower(props["flower"], x, y, F.z(x, y) + 0.03, rng, [hx("#d8432e"), hx("#e2603a")] if v == 6 else PAL["flowers"][:2])
        return finish(F, objs, props)

    # hills
    F = field("hills", v, PAL["hills"])
    rng = F.rng
    mounds(F, HILL_BASE[v], amp=1.3 if v == 4 else 1.45)
    objs.append(hill_ground(F, ["ground", "grock"], None))
    objs.append(C.walls(F, 1.02))
    objs.append(C.grass_clumps(F, PAL["hills"], rng, 70, 0.038, accept=lambda x, y: F.raw(x, y) < 0.22 or rng.random() < 0.3))
    for (cx, cy, a, s) in F.hmounds:
        for k in range(rng.randint(2, 4) if v != 6 else 2):
            x, y = cx + rng.uniform(-0.08, 0.08), cy + rng.uniform(-0.08, 0.08)
            if C.EXCLUDE[0](x, y):
                C.rock(props["rock"], x, y, F.z(x, y) - 0.004, rng.uniform(0.025, 0.05), rng, PAL["rock"], moss=PAL["moss"])
    for (x, y) in C.scatter(rng.randint(2, 3), 0.15, 0.25, rng, accept=lambda x, y: F.raw(x, y) < 0.08):
        C.bush(props["bush"], x, y, F.z(x, y), 0.9, rng, PAL["foliage"][:3])
    if v == 4:
        for (x, y) in C.scatter(10, 0.1, 0.12, rng, accept=lambda x, y: F.raw(x, y) < 0.2):
            C.flower(props["flower"], x, y, F.z(x, y) + 0.018, rng, PAL["flowers"][:2])
    return finish(F, objs, props)

# ------------------------------------------------------------------ the four looks
def look_tile(look, terrain, v):
    L = P[look]
    props = props_set()
    objs = []
    key = f"{look}_{terrain}"
    gmat = "g_" + look
    stone = ramp_of(L["stone"])

    if terrain == "water":
        F = field(key, v, ramp_of(L["water"][0]), h=C.H_WATER)
        rng = F.rng
        F.height_fn = lambda x, y: 0.0035 * (F.n(x, y * 2.6, 9) + 0.5 * F.n(x, y * 3, 21))
        F.fade = 0.16
        objs.append(C.ground(F, ["w_" + look], 24, scale=1.02))
        objs.append(C.walls(F, 1.02))
        if look == "snow":      # drifting floes: the water stays water (open, glossy) between them
            for (x, y) in C.scatter(rng.randint(4, 6), 0.12, 0.26, rng):
                mb, c = disc("floe", "c_ice", x, y, F.h + 0.012, rng.uniform(0.08, 0.15), rng, wob=0.3, seg=14)
                paint_disc(mb, c, hx("#eaf4f8"))
                for f in mb.bm.faces:
                    for l in f.loops:
                        l[mb.col] = (l[mb.col][0], l[mb.col][1], l[mb.col][2], 1.0)
                objs.append(mb.link())
        if look == "sand" and v == 3:
            for (x, y) in C.scatter(3, 0.2, 0.2, rng):
                C.rock(props["rock"], x, y, F.h + 0.002, rng.uniform(0.02, 0.04), rng, stone, flat=0.5)
        if look == "ash":
            for (x, y) in C.scatter(rng.randint(2, 4), 0.16, 0.22, rng):
                C.rock(props["rock"], x, y, F.h + 0.004, rng.uniform(0.025, 0.05), rng, ramp_of(L["rock"]), flat=0.55)
        if look == "swamp":     # still water: pads, reeds standing in it
            for i in range(rng.randint(6, 9)):
                x, y = rng.uniform(-0.5, 0.5), rng.uniform(-0.4, 0.4)
                mb, c = disc("pad", "foliage", x, y, F.h + 0.006, rng.uniform(0.04, 0.065), rng, wob=0.08, seg=12)
                paint_disc(mb, c, mul(hx("#6f9a3c"), rng.uniform(0.9, 1.15)))
                objs.append(mb.link())
            objs.append(C.grass_clumps(F, ramp_of(L["tuft"]), rng, 8, 0.11, key="grass", blades=(8, 12), yellow=0.3, min_d=0.2))
        if look == "mist" and v != 2:
            for (x, y) in C.scatter(2, 0.2, 0.3, rng):
                crystal(props, x, y, F.h, rng.uniform(0.9, 1.2), rng, [hx("#6ff0e4"), hx("#b08cff")])
        return finish(F, objs, props)

    if terrain == "grassland":
        F = field(key, v, ramp_of(L["grass"]))
        rng = F.rng
        F.height_fn = lambda x, y: 0.02 * F.n(x, y, 3.2)
        objs.append(C.ground(F, [gmat], 44, scale=1.02))
        objs.append(C.walls(F, 1.02))
        tuft = ramp_of(L["tuft"])
        # (grassland keeps its sign in every look: tufts all over, a few bushes, flowers)
        objs.append(C.grass_clumps(F, tuft, rng, {"sand": 46, "snow": 76, "ash": 44, "mist": 80, "swamp": 90}[look], 0.05 if look != "swamp" else 0.085, key="grass",
                                   blades=(12, 18), yellow=0.5 if look == "sand" else 0.0, tip=1.2))
        clear = []
        for (x, y) in C.scatter(rng.randint(2, 4), 0.14, 0.3, rng):
            C.bush(props["bush"], x, y, F.z(x, y), 1.1, rng, ramp_of(L["bush"]))
            clear.append((x, y, 0.07))
        big_pieces(look, v, F, objs, props, rng, clear)
        if v >= 4:
            more_pieces(look, v, F, objs, props, rng, clear)
        rocks(props, F, rng, rng.randint(2, 4), stone, 0.02, 0.034, avoid=clear)
        fl = dict(sand=[hx("#f2e2a0"), hx("#e68a5a")], snow=[hx("#9fc4e8"), hx("#f4f8ff")], ash=[hx("#ff8a2a"), hx("#ffb84a")], mist=[hx("#6ff0e4"), hx("#c79cff")], swamp=[hx("#e6e08a"), hx("#f0f0d0")])[look]
        fm = props["glowf"] if look in ("ash", "mist") else props["flower"]
        for (x, y) in C.scatter({"sand": 7, "snow": 8, "ash": 9, "mist": 16, "swamp": 6}[look], 0.08, 0.12, rng, avoid=clear):
            C.flower(fm, x, y, F.z(x, y) + 0.018, rng, fl)
        if look == "snow":      # snow lying on the bushes' north side: small caps
            for (x, y, _) in clear:
                fs = C.blob(props["snow"], x - 0.012, y + 0.012, F.z(x, y) + 0.07, 0.028, rng, sub=1, sz=0.5, jit=0.2)
                props["snow"].paint(fs, lambda co: hx("#f2f6f9"), smooth=True)
        return finish(F, objs, props)

    if terrain == "plains":
        F = field(key, v, ramp_of(L["plains"]))
        rng = F.rng
        if look == "sand":      # dunes: long ripples the wind laid, wandering a little
            ang = {1: 0.5, 2: -0.35, 3: 0.95, 4: 0.1, 5: -0.8}[v]
            ca, sa = math.cos(ang), math.sin(ang)
            wave = lambda x, y: math.sin(15.0 * (x * ca + y * sa) + 2.6 * F.n(x, y, 1.6))
            F.height_fn = lambda x, y: 0.02 * wave(x, y) + 0.014 * F.n(x, y, 2.4)
            base = F.color
            F.color = lambda x, y: mul(base(x, y), 1 + 0.07 * wave(x, y) * edge_k(x, y))
            objs.append(C.ground(F, ["c_sand" if v in (2, 5) else gmat], 64, scale=1.02))
            objs.append(C.walls(F, 1.02))
            objs.append(C.grass_clumps(F, ramp_of(L["tuft"]), rng, 9, 0.05, key="wheat", blades=(8, 12), yellow=0.8, min_d=0.12))
            rocks(props, F, rng, rng.randint(2, 4), stone, 0.015, 0.03)
        elif look == "snow":    # a snowfield: drifts, straw standing out of it
            F.height_fn = lambda x, y: 0.016 * F.n(x * 0.6, y * 1.8, 2.6) + 0.006 * F.n(x, y, 7)
            base = F.color
            F.color = lambda x, y: mix(base(x, y), hx("#c9d8e6"), 0.5 * edge_k(x, y) * smooth01(-F.n(x * 0.6, y * 1.8, 2.6) * 2.2))
            objs.append(C.ground(F, [gmat], 52, scale=1.02))
            objs.append(C.walls(F, 1.02))
            objs.append(C.grass_clumps(F, [hx("#b9a878"), hx("#cdbb8a")], rng, 34, 0.06, key="wheat", blades=(10, 16), tip=1.2, yellow=0.6, min_d=0.07))
            rocks(props, F, rng, rng.randint(1, 3), stone, 0.015, 0.028)
        elif look == "ash":     # basalt plates, the fire under them showing in the cracks
            F.height_fn = lambda x, y: 0.01 * F.n(x, y, 3.4)
            objs.append(C.ground(F, ["c_ash"], 44, scale=1.02))
            objs.append(C.walls(F, 1.02))
            objs.append(C.grass_clumps(F, ramp_of(L["tuft"]), rng, 10, 0.045, key="wheat", blades=(8, 12), yellow=0.0, min_d=0.1))
            rocks(props, F, rng, rng.randint(3, 5), ramp_of(L["rock"]), 0.02, 0.04, min_d=0.18)
        elif look == "swamp":   # a mire: mud flats and standing water, reeds at the pools' rims
            F.height_fn = lambda x, y: 0.008 * F.n(x, y, 3.0)
            objs.append(C.ground(F, [gmat], 44, scale=1.02))
            objs.append(C.walls(F, 1.02))
            pools = C.scatter(rng.randint(3, 4), 0.2, 0.36, rng)
            for (x, y) in pools:
                pool(objs, "w_swamp", x, y, F.z(x, y) + 0.012, rng.uniform(0.18, 0.27), rng, hx("#33503a"))
            objs.append(C.grass_clumps(F, ramp_of(L["tuft"]), rng, 40, 0.09, key="grass", blades=(10, 16), yellow=0.3, min_d=0.07,
                                       accept=lambda x, y: all(math.hypot(x - px, y - py) > 0.16 for px, py in pools)))
            for (x, y) in pools[:2]:
                C.flower(props["flower"], x + 0.03, y, F.z(x, y) + 0.004, rng, [hx("#f4f0d8"), hx("#f0c0d0")])
        else:                   # mist: old slabs, a cold light in the seams
            F.height_fn = lambda x, y: 0.01 * F.n(x, y, 3.0)
            objs.append(C.ground(F, ["c_mist"], 44, scale=1.02))
            objs.append(C.walls(F, 1.02))
            objs.append(C.grass_clumps(F, ramp_of(L["tuft"]), rng, 16, 0.04, key="grass", blades=(8, 12), yellow=0.0, min_d=0.1))
            rocks(props, F, rng, rng.randint(2, 4), stone, 0.018, 0.034)
            for (x, y) in C.scatter(1 if v != 3 else 2, 0.2, 0.3, rng, accept=lambda x, y: math.hypot(x, y) > 0.3):
                crystal(props, x, y, F.z(x, y), 2.6, rng, [hx("#6ff0e4"), hx("#b08cff")])
        return finish(F, objs, props)

    # hills: mounds in every look, their steep faces in the look's stone
    F = field(key, v, ramp_of(L["hills"]))
    rng = F.rng
    mounds(F, HILL_BASE[v])
    rk = ramp_of(L["rock"])
    def rockc(co, poly):
        band = 0.5 + 0.5 * math.sin(co.z * 34 + 2.5 * F.n(co.x, co.y, 3))
        return mul(mix(rk[0], rk[1], band * 0.7 + 0.3 * (0.5 + 0.5 * F.n(co.x, co.y, 11))), 1.06 if poly.normal.x < 0 else 0.95)
    second = {"sand": "grock", "snow": "grock", "ash": "c_ash_few", "mist": "grock", "swamp": "grock"}[look]
    objs.append(hill_ground(F, [gmat, second], rockc, steep={"sand": 0.86, "snow": 0.8, "ash": 0.85, "mist": 0.84, "swamp": 0.8}[look]))
    objs.append(C.walls(F, 1.02))
    objs.append(C.grass_clumps(F, ramp_of(L["tuft"]), rng, {"sand": 22, "snow": 24, "ash": 16, "mist": 40, "swamp": 70}[look], 0.04 if look != "swamp" else 0.07, key="grass",
                               blades=(10, 16), yellow=0.4 if look == "sand" else 0.0, accept=lambda x, y: F.raw(x, y) < 0.16))
    for (cx, cy, a, s) in F.hmounds:
        for k in range(rng.randint(2, 4)):
            x, y = cx + rng.uniform(-0.09, 0.09), cy + rng.uniform(-0.09, 0.09)
            if C.EXCLUDE[0](x, y):
                C.rock(props["rock"], x, y, F.z(x, y) - 0.004, rng.uniform(0.028, 0.055), rng, rk if look != "snow" else stone)
    if look == "mist":          # crystals on the crowns
        for (cx, cy, a, s) in F.hmounds[:2]:
            crystal(props, cx + 0.03, cy - 0.02, F.z(cx + 0.03, cy - 0.02) - 0.004, 3.0 if a > 0.25 else 2.2, rng, [hx("#6ff0e4"), hx("#b08cff"), hx("#8fd0ff")])
    if look in ("sand", "snow", "swamp"):
        for (x, y) in C.scatter(rng.randint(1, 3), 0.15, 0.25, rng, accept=lambda x, y: F.raw(x, y) < 0.08):
            C.bush(props["bush"], x, y, F.z(x, y), 0.9, rng, ramp_of(L["bush"]))
    return finish(F, objs, props)

# ------------------------------------------------------------------ the list
def jobs():
    out = []
    for t in TERRAINS:
        for v in (4, 5, 6):
            out.append((f"{t}_{v}", "temperate", lambda t=t, v=v: temperate(t, v)))
    for t in ("grassland", "plains", "hills"):
        for v in (7, 8):
            out.append((f"{t}_{v}", "temperate2", lambda t=t, v=v: temperate2(t, v)))
    for t in ("grassland", "plains"):
        for v in (1, 2, 3):
            out.append((f"coast_{t}_{v}", "coast", lambda t=t, v=v: coast(t, v)))
    for look in LOOKS:
        for t in ("grassland", "plains"):
            for v in (4, 5):
                out.append((f"{look}_{t}_{v}", look + "2", lambda look=look, t=t, v=v: look_tile(look, t, v)))
    for look in LOOKS:
        for t in TERRAINS:
            for v in (1, 2, 3):
                out.append((f"{look}_{t}_{v}", look, lambda look=look, t=t, v=v: look_tile(look, t, v)))
    return out

def fresh():
    C.reset_scene()
    for o in list(bpy.data.cameras): bpy.data.cameras.remove(o)
    for o in list(bpy.data.lights): bpy.data.lights.remove(o)

def main():
    RA.setup()
    if os.environ.get("TILES2_CPU"):
        bpy.context.scene.cycles.device = "CPU"
    materials()
    raw = os.path.join(OUT, "_raw")
    os.makedirs(raw, exist_ok=True)
    for sub in ("@2x", "@1x", "@0.5x"):
        os.makedirs(os.path.join(OUT, sub), exist_ok=True)
    for name, look, fn in jobs():
        if ONLY and name not in ONLY and look not in ONLY and name.rsplit("_", 1)[0] not in ONLY:
            continue
        fresh()
        C.camera(C.PPU1 * MASTER)
        C.sun(2.7, 2.5, color=(1.0, 0.94, 0.84), direction=(0.55, 0.5, -1.0))
        F, objs = fn()
        RA.assign(objs)
        path = os.path.join(raw, name + ".png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        px = RA.grade(C.load_px(path))
        for sub, k in (("@2x", MASTER // 2), ("@1x", MASTER), ("@0.5x", MASTER * 2)):
            C.save_px(px if k == 1 else C.downsample(px, k), os.path.join(OUT, sub, name + ".png"))
        print("RENDERED look", name, flush=True)

if __name__ == "__main__":
    main()
