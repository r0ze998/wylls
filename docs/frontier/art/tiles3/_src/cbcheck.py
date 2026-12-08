#!/usr/bin/env python3
# Colour-blind distance check for a biome palette (tile-art-3, Q-VPR608-2): CIELAB distance (dE76) of each candidate
# ground colour to the six nations' colours (web/frontier/palette.mjs NATION_FILL / NATION_DARK / NATION_LAND) and to
# the other biomes' grounds, under normal vision and simulated protanopia / deuteranopia / tritanopia
# (Machado, Oliveira, Fernandes 2009, severity 1.0, applied in linear RGB).
#   python3 cbcheck.py            (prints the table; exit 1 when the chosen palette is nearer than 12 to any reference under normal vision, protanopia or deuteranopia)
import sys, json
import numpy as np

SIM = {
    "normal": np.eye(3),
    "protanopia": np.array([[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]]),
    "deuteranopia": np.array([[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]]),
    "tritanopia": np.array([[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]),
}
def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def lab(rgb):
    rgb = np.clip(rgb, 0, 1)
    M = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
    xyz = M @ rgb / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.array([116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])])
def de(a, b, sim):
    return float(np.linalg.norm(lab(SIM[sim] @ lin(a)) - lab(SIM[sim] @ lin(b))))

NATIONS = ["Aster", "Borealis", "Cinder", "Dunmar", "Ember", "Fjordal"]
FILL = ["#cc303b", "#31bedb", "#eac21b", "#a34cd8", "#edeee7", "#f19232"]
DARK = ["#81242c", "#237489", "#8c721c", "#69338c", "#5f6a68", "#9c581f"]
LAND = ["#cc303b", "#31bedb", "#eac21b", "#a34cd8", "#58727e", "#f19232"]
# the middle stop of each other biome's grassland ramp (tiles2.py P; temperate: common.py PAL grass, measured)
OTHERS = {"temperate": "#6f9a48", "sand": "#dcc088", "snow": "#e2eaf0", "ash": "#4a4541", "swamp": "#4e6038", "water": "#2f7285"}
CANDIDATES = {
    "mist of PR #608 (violet)": ["#565a98", "#666090", "#665aa2"],
    "A grey-teal (verify-pr608's first idea)": ["#61807f", "#6c8683", "#6a8a88"],
    "C pale cyan-silver": ["#b2ccd2", "#bcd0d2", "#aac6cc"],
    "B pale jade (chosen: tiles3.py MIST)": ["#9cc8b0", "#aac6b8", "#94bea8"],
}
def main():
    refs = [(f"{n} fill", c) for n, c in zip(NATIONS, FILL)] + [(f"{n} dark", c) for n, c in zip(NATIONS, DARK)] + [("Ember land", LAND[4])] + [(k + " ground", v) for k, v in OTHERS.items()]
    out = {}
    worst_chosen = 1e9
    for name, cols in CANDIDATES.items():
        print(f"== {name}  grass/plains/hills {cols}")
        out[name] = {}
        for sim in SIM:
            best = min(((de(c, rc, sim), rn) for c in cols for rn, rc in refs), key=lambda t: t[0])
            nat = min(((de(c, rc, sim), rn) for c in cols for rn, rc in refs if "ground" not in rn), key=lambda t: t[0])
            out[name][sim] = dict(nearest=best[1], dE=round(best[0], 1), nearest_nation=nat[1], dE_nation=round(nat[0], 1))
            print(f"   {sim:13s} nearest {best[1]:18s} dE {best[0]:5.1f}   nearest nation colour {nat[1]:14s} dE {nat[0]:5.1f}")
            if "chosen" in name and sim != "tritanopia":
                worst_chosen = min(worst_chosen, best[0])
    if len(sys.argv) > 1:
        json.dump(out, open(sys.argv[1], "w"), indent=1)
    sys.exit(0 if worst_chosen >= 12 else 1)
main()
