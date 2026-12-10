# Wylls crystal outcrops (tile-variety-6, 2026-12-10): crystal_<blue|violet|amber> sprites of tile-props (Blender, Cycles:
# ../../tileprops/_src/tileprops3d.py `crystals`) recoloured and composited small, four or five clusters over the hex,
# so the outcrop has the same light, materials and grade as every other prop. numpy only (no Blender: on 12-10 Blender
# would not start on the build Mac — the run's report says why; props6.py's `outcrop` is the from-scratch builder for a
# later re-render). VISUAL ONLY.
#   python3 outcrops6.py <@2x sprite dir as PAM: crystal_blue.pam …> <out dir>   (writes <out>/@{2x,1x,0.5x}/<id>.pam + boxes)
#   then cwebp as ../../tileprops/_src/export.sh does
import sys, os, json, colorsys
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
W, H, AX, AY = 176, 208, 88, 124          # the @2x cell and the anchor (the hex centre on the ground plane)
# id: (source sprite, hue shift in degrees, saturation gain, lightness gain) — main colours emerald, rose, smoky quartz (each >= 20 dE76 from the six
# nation colours: docs/frontier/TILE-PROPS.md "Colour rule")
# (and a lightness gain: the gems a little deeper than the landmark crystals, so they sit in the ground, not glow over it)
KINDS = {"outcrop_emerald": ("crystal_blue", -42, 0.8, 0.6), "outcrop_rose": ("crystal_violet", 34, 1.25, 0.8), "outcrop_smoke": ("crystal_amber", 0, 0.45, 0.62)}
# clusters: x, y from the anchor in @1x px (screen, y down), scale of the source sprite; back to front
CLUSTERS = [(-17, -7, 0.52), (16, -8, 0.48), (-1, -1, 0.62), (-22, 8, 0.42), (21, 6, 0.44), (5, 11, 0.36)]

def read_pam(p):
    b = open(p, "rb").read()
    i = b.index(b"ENDHDR\n") + 7
    hdr = dict(l.split(" ", 1) for l in b[:i].decode().splitlines()[1:-1])
    w, h = int(hdr["WIDTH"]), int(hdr["HEIGHT"])
    return np.frombuffer(b[i:], np.uint8).reshape(h, w, 4).astype(np.float64) / 255

def write_pam(p, a):
    h, w = a.shape[:2]
    with open(p, "wb") as f:
        f.write(f"P7\nWIDTH {w}\nHEIGHT {h}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n".encode())
        f.write(np.clip(np.round(a * 255), 0, 255).astype(np.uint8).tobytes())

def hue_shift(a, deg, sat, light):
    out = a.copy()
    rgb = a[..., :3]
    mx, mn = rgb.max(-1), rgb.min(-1)
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-9), 0)
    m = (s > 0.18) & (a[..., 3] > 0)          # the crystal; the grey rock foot and the shadow keep their colour
    for y, x in zip(*np.where(m)):
        h_, l_, s_ = colorsys.rgb_to_hls(*rgb[y, x])
        out[y, x, :3] = colorsys.hls_to_rgb((h_ + deg / 360) % 1, l_ * light, min(1, s_ * sat))
    return out

def scale(a, k):
    """Bilinear resample (premultiplied) by k < 1, about the anchor: returns the sprite and its own anchor."""
    h, w = a.shape[:2]
    nh, nw = max(1, round(h * k)), max(1, round(w * k))
    pm = a.copy(); pm[..., :3] *= pm[..., 3:4]
    # area average first (k <= 0.5 would alias), then bilinear
    f = max(1, int(1 / k) // 2)
    if f > 1:
        hh, ww = h // f * f, w // f * f
        pm = pm[:hh, :ww].reshape(hh // f, f, ww // f, f, 4).mean((1, 3)); h, w = pm.shape[:2]
    ys, xs = (np.arange(nh) + 0.5) * h / nh - 0.5, (np.arange(nw) + 0.5) * w / nw - 0.5
    y0, x0 = np.clip(np.floor(ys).astype(int), 0, h - 1), np.clip(np.floor(xs).astype(int), 0, w - 1)
    y1, x1 = np.clip(y0 + 1, 0, h - 1), np.clip(x0 + 1, 0, w - 1)
    fy, fx = (ys - y0)[:, None, None], (xs - x0)[None, :, None]
    o = pm[y0][:, x0] * (1 - fy) * (1 - fx) + pm[y0][:, x1] * (1 - fy) * fx + pm[y1][:, x0] * fy * (1 - fx) + pm[y1][:, x1] * fy * fx
    return o, (AX * nw / W, AY * nh / H)       # premultiplied

def over(dst, src_pm, x, y):
    """src (premultiplied) over dst (premultiplied), top-left at integer (x, y)."""
    h, w = src_pm.shape[:2]
    X0, Y0 = max(0, x), max(0, y); X1, Y1 = min(W, x + w), min(H, y + h)
    if X0 >= X1 or Y0 >= Y1: return
    s = src_pm[Y0 - y:Y1 - y, X0 - x:X1 - x]
    d = dst[Y0:Y1, X0:X1]
    d[...] = s + d * (1 - s[..., 3:4])

def down(pm, f):
    h, w = pm.shape[:2]
    return pm.reshape(h // f, f, w // f, f, 4).mean((1, 3))

def unpm(pm):
    a = pm.copy(); al = a[..., 3:4]
    a[..., :3] = np.where(al > 0, a[..., :3] / np.maximum(al, 1e-9), 0)
    return a

boxes = {}
for sub in ("@2x", "@1x", "@0.5x"): os.makedirs(os.path.join(OUT, sub), exist_ok=True)
for name, (src, deg, sat, light) in KINDS.items():
    a = hue_shift(read_pam(os.path.join(SRC, src + ".pam")), deg, sat, light)
    canvas = np.zeros((H, W, 4))
    for (cx, cy, k) in CLUSTERS:
        s, (sx, sy) = scale(a, k)
        over(canvas, s, int(round(AX + 2 * cx - sx)), int(round(AY + 2 * cy - sy)))
    for sub, f in (("@2x", 1), ("@1x", 2), ("@0.5x", 4)):
        write_pam(os.path.join(OUT, sub, name + ".pam"), unpm(canvas if f == 1 else down(canvas, f)))
    al = canvas[..., 3] > 2 / 255
    ys, xs = np.where(al)
    boxes[name] = [max(0, int(xs.min() // 2) - 1), max(0, int(ys.min() // 2) - 1), min(88, int(-(-(xs.max() + 1) // 2)) + 1), min(104, int(-(-(ys.max() + 1) // 2)) + 1)]
    print("COMPOSITED", name, boxes[name], flush=True)
json.dump(boxes, open(os.path.join(OUT, "boxes.json"), "w"), sort_keys=True)
