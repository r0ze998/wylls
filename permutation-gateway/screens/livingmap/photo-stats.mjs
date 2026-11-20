// How light a part of a photograph is (the living map's records: workstreams/07-player-experience/living-map/,
// ITEMS.ja.md chapter 12): the pixels of a rectangle — their mean lightness (Rec. 709, 0 … 255), mean colour, mean
// saturation, quartiles, and what share of them is darker than some marks.
//
// The photograph is read as a BMP. Make one from a JPEG of the records with macOS's own tool:
//   sips -s format bmp shots/detail/354-now-default-north-wood.jpg --out /tmp/354.bmp
//
// usage:
//   node photo-stats.mjs <label> <file.bmp> <x0> <y0> <x1> <y1>               every pixel of the rectangle
//   node photo-stats.mjs <label> <file.bmp> <x0> <y0> <x1> <y1> --not-ground  only what is not the bench's ground
//   node photo-stats.mjs <label> <file.bmp> <x0> <y0> <x1> <y1> --not-ground=24
//
// `--not-ground`: for a photograph of the bench (trees on one flat colour). The ground's colour is read at the
// photograph's upper left corner (an 8 × 8 patch); a pixel is ground when the three channels together stand less
// than 30 (or the number given) off it.
//
// Before two photographs of the world are compared: cloud shadows drift over the sample world's land, and a
// photograph taken under one reads ten and more darker. Measure a patch of bare ground beside the wood in both (the
// patches and their values: VERIFY.ja.md, row 40); if they differ, one of the two was taken under a cloud — take it
// again.
//
// It reads a file and prints one line. It makes no key, signs nothing and opens no connection.
import fs from 'node:fs';

const args = process.argv.slice(2), flag = args.find(a => a.startsWith('--not-ground')), rest = args.filter(a => !a.startsWith('--'));
const [label, file, X0, Y0, X1, Y1] = rest;
if (!file || [X0, Y0, X1, Y1].some(v => !Number.isFinite(Number(v)))) { console.error('usage: node photo-stats.mjs <label> <file.bmp> <x0> <y0> <x1> <y1> [--not-ground[=30]]'); process.exit(2); }
const near = flag ? Number(flag.split('=')[1] ?? 30) : null;

const b = fs.readFileSync(file);
if (b.toString('latin1', 0, 2) !== 'BM') { console.error(`${file}: not a BMP`); process.exit(2); }
const off = b.readUInt32LE(10), w = b.readInt32LE(18), hRaw = b.readInt32LE(22), bpp = b.readUInt16LE(28);
const h = Math.abs(hRaw), topDown = hRaw < 0, bytes = bpp / 8, row = Math.ceil((w * bytes) / 4) * 4;
const px = (x, y) => { const o = off + (topDown ? y : h - 1 - y) * row + x * bytes; return [b[o + 2], b[o + 1], b[o]]; };
const x0 = Math.max(0, Number(X0)), y0 = Math.max(0, Number(Y0)), x1 = Math.min(w, Number(X1)), y1 = Math.min(h, Number(Y1));

let ground = null;
if (near !== null) { ground = [0, 0, 0]; for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) { const p = px(x, y); ground = ground.map((v, i) => v + p[i] / 64); } }

const light = [];
let sR = 0, sG = 0, sB = 0, sat = 0, all = 0;
for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
  const [R, G, B] = px(x, y);
  all++;
  if (ground && Math.abs(R - ground[0]) + Math.abs(G - ground[1]) + Math.abs(B - ground[2]) < near) continue;
  light.push(0.2126 * R + 0.7152 * G + 0.0722 * B); sR += R; sG += G; sB += B;
  const hi = Math.max(R, G, B), lo = Math.min(R, G, B);
  sat += hi ? (hi - lo) / hi : 0;
}
const n = light.length;
if (!n) { console.log(String(label).padEnd(30), 'no pixel'); process.exit(0); }
light.sort((p, q) => p - q);
const at = k => light[Math.floor(k * (n - 1))], under = v => `${((light.filter(l => l < v).length / n) * 100).toFixed(1)}%`;
console.log(
  String(label).padEnd(30),
  ground ? `ground ${ground.map(v => v.toFixed(0)).join(',')} kept ${((n / all) * 100).toFixed(0)}% |` : '|',
  'mean', (light.reduce((p, q) => p + q, 0) / n).toFixed(1), 'rgb', `${(sR / n).toFixed(0)},${(sG / n).toFixed(0)},${(sB / n).toFixed(0)}`, 'sat', (sat / n).toFixed(2),
  '| p10', at(0.1).toFixed(0), 'p25', at(0.25).toFixed(0), 'med', at(0.5).toFixed(0), 'p75', at(0.75).toFixed(0),
  '| <50:', under(50), '<60:', under(60), '<75:', under(75), '<90:', under(90),
);
