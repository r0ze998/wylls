#!/usr/bin/env node
// tools/prop-main-colours.mjs — names each map prop's MAIN colour from its real sprite (owner r0ze 2026-12-09 10:36,
// Q-DPR-1 (b): the prop colour rule, CIELAB dE76 >= 20 from the six nation colours under normal vision, applies to a
// prop's main colour only; whites, flames and accents are exempt). docs/frontier/TILE-PROPS.md "Colour rule".
//
//   node tools/prop-main-colours.mjs                     print the table (nothing written)
//   node tools/prop-main-colours.mjs --write             rewrite docs/frontier/art/tileprops/main-colours.json and the
//                                                        table between the markers in docs/frontier/TILE-PROPS.md
//   node tools/prop-main-colours.mjs --check             exit 1 when the committed table differs from the sprites
//   node tools/prop-main-colours.mjs --sheet out.png     a contact sheet to review by eye (sprite on mid grey | main
//                                                        colour | nearest nation colour), 6 per row, in table order
//   --over <dir>                                         sprites in <dir> (<id>.webp) replace the repo's (a PR's recolours)
//   --debug                                              every colour group of every sprite, with its share
//
// Needs `dwebp` (libwebp) on PATH: the sprites are WebP and Node has no decoder. The test
// (permutation-gateway/test/web-frontier-prop-colour-rule.test.mjs) reads the committed table and needs no decoder.
//
// What "main colour" is here. Of a sprite's solid pixels (alpha >= 230: the soft cast shadow is not the prop):
//   - whites are left out      CIELAB L* >= 80 and chroma <= 14 (snow, foam, bone, sails, pale stone lit by the sun)
//   - flames are left out      only on the props named in FLAME (a fire, lava, embers): hue 20..105 deg,
//                              L* >= 55, chroma >= 40
//   - the rest is grouped      'neutral' (chroma < 10) or the 50-degree hue window that holds the most pixels
//   - the largest group wins   its colour is the median L*, a*, b* of its pixels
// Every smaller group is an accent. A prop named in WHITE_PROPS is white to the eye and exempt as a whole. PICK overrides the count where a look at the contact sheet says the prop's
// identity is not its largest group (each entry says why).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { TILE_PROPS } from '../permutation-server/web/frontier/map/tileprops-scatter.mjs';
import { WATER_PROPS } from '../permutation-server/web/frontier/map/tilewater.mjs';
import { NATION_FILL } from '../permutation-server/web/frontier/palette.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ART = 'permutation-server/web/frontier/art';
export const TABLE_JSON = 'docs/frontier/art/tileprops/main-colours.json';
export const DOC = 'docs/frontier/TILE-PROPS.md';
export const MARK = ['<!-- main-colours:begin (tools/prop-main-colours.mjs --write) -->', '<!-- main-colours:end -->'];
export const NATION_NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
export const PROP_MIN = 20;
const WHITE = { L: 80, C: 14 }, FLAME_BAND = { h0: 20, h1: 105, L: 55, C: 40 }, NEUTRAL_C = 10, WINDOW = 50, SOLID = 230;

/** Props with a fire, lava or embers on them, seen on the contact sheet (map/tilefx.mjs PROP_FX 'fire' / 'vent' / 'smoulder', and the two lava props). */
export const FLAME = new Set(['campfire', 'camp', 'beastden', 'vent', 'lavaarch', 'embertree', 'basalt', 'obsidian']);
/**
 * Props that are white to the eye (bone, ice, swans): the whole prop is under the whites' exemption. Their row still
 * names what is left after the white threshold (shaded bone, pale ice), marked exempt. Named by hand from the sheet.
 */
export const WHITE_PROPS = new Set(['dragonbones', 'icespires', 'p_swans']);
/** Where the eye disagrees with the pixel count: id -> { group: 'neutral' | <hue window start in degrees>, why }. */
export const PICK = {};

// ---------------------------------------------------------------- colour (the same sRGB / D65 CIELAB as the tests)
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
export function lab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const fx = f((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047), fy = f(0.2126729 * R + 0.7151522 * G + 0.0721750 * B), fz = f((0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function unlab([L, a, b]) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200, g = t => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = 0.95047 * g(fx), Y = g(fy), Z = 1.08883 * g(fz);
  const l = [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, -0.9692660 * X + 1.8760108 * Y + 0.0415560 * Z, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z];
  return l.map(v => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))));
}
export const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
export const unhex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const de = (a, b) => { const A = lab(...unhex(a)), B = lab(...unhex(b)); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
/** The nearest of the six nation colours, normal vision: { nation, colour, dE }. */
export function nearest(h) {
  let best = null;
  NATION_FILL.forEach((n, i) => { const d = de(h, n); if (!best || d < best.dE) best = { nation: NATION_NAMES[i], colour: n, dE: d }; });
  return best;
}

// ---------------------------------------------------------------- sprites
export function roster() {
  return [...Object.keys(TILE_PROPS).map(id => ({ id, file: `${ART}/tileprops/@2x/${id}.webp` })), ...Object.keys(WATER_PROPS).map(id => ({ id, file: `${ART}/water/@2x/${id}.webp` }))].sort((a, b) => (a.id < b.id ? -1 : 1));
}
function decode(path) {
  const pam = execFileSync('dwebp', [path, '-pam', '-o', '-'], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  const end = pam.indexOf('ENDHDR\n') + 7, head = pam.subarray(0, end).toString('latin1');
  const w = +head.match(/WIDTH (\d+)/)[1], h = +head.match(/HEIGHT (\d+)/)[1];
  if (!/DEPTH 4/.test(head)) throw new Error(`${path}: no alpha`);
  return { w, h, px: pam.subarray(end) };
}
const median = a => { a.sort((x, y) => x - y); return a[a.length >> 1]; };

/** A sprite's colour groups, largest first: [{ group, share, colour }], and what was left out. */
export function groups(img, flame) {
  const hue = Array.from({ length: 36 }, () => []), neutral = [];
  let solid = 0, white = 0, fire = 0;
  for (let i = 0; i < img.px.length; i += 4) {
    if (img.px[i + 3] < SOLID) continue;
    solid++;
    const p = lab(img.px[i], img.px[i + 1], img.px[i + 2]), C = Math.hypot(p[1], p[2]), H = (Math.atan2(p[2], p[1]) * 180 / Math.PI + 360) % 360;
    if (p[0] >= WHITE.L && C <= WHITE.C) { white++; continue; }
    if (flame && H >= FLAME_BAND.h0 && H <= FLAME_BAND.h1 && p[0] >= FLAME_BAND.L && C >= FLAME_BAND.C) { fire++; continue; }
    (C < NEUTRAL_C ? neutral : hue[Math.floor(H / 10) % 36]).push(p);
  }
  const counted = solid - white - fire, out = [];
  const colour = ps => hex(unlab([0, 1, 2].map(k => median(ps.map(p => p[k])))));
  if (neutral.length) out.push({ group: 'neutral', n: neutral.length, colour: colour(neutral) });
  // hue windows, largest first, each bin used once
  const used = new Array(36).fill(false), span = WINDOW / 10;
  for (;;) {
    let best = -1, bestN = 0;
    for (let s = 0; s < 36; s++) { let n = 0; for (let k = 0; k < span; k++) { const b = (s + k) % 36; if (!used[b]) n += hue[b].length; } if (n > bestN) { bestN = n; best = s; } }
    if (best < 0) break;
    const ps = [];
    for (let k = 0; k < span; k++) { const b = (best + k) % 36; if (!used[b]) { ps.push(...hue[b]); used[b] = true; } }
    out.push({ group: best * 10, n: bestN, colour: colour(ps) });
  }
  out.sort((a, b) => b.n - a.n);
  return { solid, white: white / solid, flame: fire / solid, groups: out.map(g => ({ group: g.group, share: g.n / counted, colour: g.colour })) };
}

export function measure({ over = null } = {}) {
  return roster().map(({ id, file }) => {
    const alt = over && `${over}/${id}.webp`, path = alt && existsSync(alt) ? alt : ROOT + file;
    const g = groups(decode(path), FLAME.has(id)), pick = PICK[id];
    const main = pick ? g.groups.find(x => x.group === pick.group) : g.groups[0];
    if (!main) throw new Error(`${id}: no colour group ${pick ? pick.group : ''}`);
    const near = nearest(main.colour);
    return { id, main: main.colour, share: +main.share.toFixed(2), nearest: near.nation, dE: +near.dE.toFixed(1), sha256: createHash('sha256').update(readFileSync(path)).digest('hex'), ...(FLAME.has(id) ? { flame: true } : {}), ...(WHITE_PROPS.has(id) ? { exempt: 'white' } : {}), ...(pick ? { picked: pick.why } : {}), all: g };
  });
}

// ---------------------------------------------------------------- outputs
export function tableMd(rows) {
  const line = r => `| \`${r.id}\` | \`${r.main}\`${r.exempt ? ' (a white prop: exempt)' : ''} | ${r.nearest} | ${r.dE.toFixed(1)} |`;
  return ['| Prop | Main colour | Nearest nation colour | ΔE76 |', '|---|---|---|---|', ...rows.map(line)].join('\n');
}
const tableJson = rows => JSON.stringify({ rule: `a prop's main colour is dE76 >= ${PROP_MIN} from each of the six nation colours, normal vision`, generatedBy: 'tools/prop-main-colours.mjs --write', props: Object.fromEntries(rows.map(({ all, id, ...r }) => [id, r])) }, null, 1) + '\n';
function docWith(rows) {
  const doc = readFileSync(ROOT + DOC, 'utf8'), a = doc.indexOf(MARK[0]), b = doc.indexOf(MARK[1]);
  if (a < 0 || b < a) throw new Error(`${DOC}: the table's markers are missing`);
  return doc.slice(0, a + MARK[0].length) + '\n' + tableMd(rows) + '\n' + doc.slice(b);
}

function png(w, h, rgb) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buf => { let c = ~0; for (const v of buf) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/** Contact sheet: per prop, the sprite on mid grey, then its main colour (top) over the nearest nation colour (bottom). */
function sheet(rows, out, { over = null, perRow = 6 } = {}) {
  const files = Object.fromEntries(roster().map(r => [r.id, r.file]));
  const CW = 176, CH = 208, SW = 60, GAP = 8, cellW = CW + SW + GAP, cellH = CH + GAP;
  const W = perRow * cellW, H = Math.ceil(rows.length / perRow) * cellH, buf = Buffer.alloc(W * H * 3, 40);
  const put = (x, y, c) => { const o = (y * W + x) * 3; buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; };
  rows.forEach((r, i) => {
    const x0 = (i % perRow) * cellW, y0 = Math.floor(i / perRow) * cellH;
    const alt = over && `${over}/${r.id}.webp`, img = decode(alt && existsSync(alt) ? alt : ROOT + files[r.id]);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      let c = [128, 128, 128];
      if (x < img.w && y < img.h) { const o = (y * img.w + x) * 4, a = img.px[o + 3] / 255; c = [0, 1, 2].map(k => Math.round(img.px[o + k] * a + 128 * (1 - a))); }
      put(x0 + x, y0 + y, c);
    }
    const m = unhex(r.main), n = unhex(NATION_FILL[NATION_NAMES.indexOf(r.nearest)]);
    for (let y = 0; y < CH; y++) for (let x = 0; x < SW; x++) put(x0 + CW + x, y0 + y, y < CH * 0.6 ? m : n);
  });
  writeFileSync(out, png(W, H, buf));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = process.argv.slice(2), opt = k => { const i = arg.indexOf(k); return i >= 0 ? arg[i + 1] : null; };
  const over = opt('--over'), rows = measure({ over });
  if (arg.includes('--debug')) for (const r of rows) console.log(r.id.padEnd(16), `white ${(r.all.white * 100).toFixed(0)}% flame ${(r.all.flame * 100).toFixed(0)}%`, r.all.groups.slice(0, 4).map(g => `${g.group}:${g.colour} ${(g.share * 100).toFixed(0)}% dE${nearest(g.colour).dE.toFixed(0)}${nearest(g.colour).nation[0]}`).join('  '));
  else console.log(tableMd(rows));
  const low = rows.filter(r => r.dE < PROP_MIN && !r.exempt);
  console.error(`${rows.length} props; main colour under dE ${PROP_MIN}: ${low.length ? low.map(r => `${r.id} ${r.main} ${r.dE} ${r.nearest}`).join(', ') : 'none'}`);
  if (opt('--sheet')) sheet(rows, opt('--sheet'), { over, perRow: +(opt('--per-row') ?? 6) });
  if (arg.includes('--write')) { writeFileSync(ROOT + DOC, docWith(rows)); writeFileSync(ROOT + TABLE_JSON, tableJson(rows)); console.error(`wrote ${TABLE_JSON} and the table in ${DOC}`); }
  if (arg.includes('--check')) {
    const same = existsSync(ROOT + TABLE_JSON) && readFileSync(ROOT + TABLE_JSON, 'utf8') === tableJson(rows) && readFileSync(ROOT + DOC, 'utf8') === docWith(rows);
    console.error(same ? 'the committed table matches the sprites' : 'the committed table DIFFERS from the sprites: run --write and review the contact sheet');
    process.exit(same ? 0 : 1);
  }
}
