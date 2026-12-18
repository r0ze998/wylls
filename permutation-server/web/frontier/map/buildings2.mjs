// Bigger village buildings (village-bld-wire; owner r0ze 2026-12-08 20:15 「ガンガン進めて」, inbox
// 2026-12-08-2015-r0ze-bigger-village-buildings.md). VISUAL ONLY: no rule, number, record or reward reads this.
// The walletless demo loads it in its lazy chunk (demo/src/pathfx-lazy.mjs → buildings2-hud.mjs) and hands the map two
// painters through map/tilebuild.mjs setBuildingArt — every other page, and ?bld2=off, keep the code art as it was.
//
//  · each building on its tile drawn BIG and BOLD (≈ the hex's width at the page's zoom), tier 1 → 2 → 3 visibly more:
//    a bigger main house, then a second and a third structure, the ground worked further (fields spreading, spoil, logs)
//  · the village tile grows with the village's finished buildings: an overlay round its rim, behind the village picture
//    (1 / 3 / 5 / 7+ buildings)
//  · the same art for another nation's buildings (the code passes own = false: no gold "yours" ring, its roof colour)
//  · effects (smoke from the mint and the lumber camp, the windmill turning, the library's lit windows glowing) only with
//    Effects "full" and no reduced motion (fx/motion.mjs through the engine's painter state `mode`)
//  · never over a real marker: hosts, flags and pins are drawn after the props; a tile with a village, camp, relic or
//    waystone just above caps the art's height (`at.capped`), a host on the tile keeps the art at the old size (`at.hosted`)
//
// Art: the sprites of village-bld-art (art/buildings2/manifest.json, Blender pipeline) when present, else a placeholder
// made from the code art (map/tilebuild.mjs paintBuildingCode) scaled up and composed per tier. Either way each look is
// one bitmap per (look, size on screen), so a frame copies it (the map's still layers repaint at most every 2 s).
// Variant pick: tile-art's tileHash(q, r, salt) contract, salts 500..599 (500 variant, 501 growth, 502 effects).
import { paintBuildingCode, setBuildingArt, BUILDING_KINDS } from './tilebuild.mjs';
import { villageKit, VILLAGE_PALETTE } from './village.mjs';
import { paintYoursRing } from './structures.mjs';
import { reducedMotion } from './camera.mjs';

const { F, WOOD, STONE, roofOf } = VILLAGE_PALETTE;
// (village-bld-art's manifest `tileHash`: variant 500, fx phase 501, growth variant 502, sails phase 503)
export const BLD2_SALT = Object.freeze({ variant: 500, fx: 501, growVariant: 502, sails: 503, growth: 504 });

/** tile-art's shared seed (same function as map/tileprops-scatter.mjs tileHash; salts 500..599 belong to this file). */
export function tileHash(q, r, salt) {
  let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}

/**
 * How big each tier is drawn (hex corner radii u). `scale` multiplies the code art's own size (1.2 u); `extra` are the
 * further structures at that tier [gx, gy, scale] (fractions of u from the tile centre, back to front). Tier 3 fills
 * the hex; the art never rises more than `TOP` above the centre (`TOP_CAPPED` with a site just above).
 */
export const BLD2_TIERS = Object.freeze({
  1: { scale: 1.75, extra: [] },
  2: { scale: 1.9, extra: [[-0.5, -0.22, 1.0]] },
  3: { scale: 2.05, extra: [[-0.54, -0.26, 1.05], [0.54, -0.28, 1.0]] },
});
export const FX_FRAME_MS = 125;
export const SIDE_CLIP = 0.87;   // (half the hex's width, √3/2 u)
export const TOP = 1.0, TOP_CAPPED = 0.62, HOSTED_SCALE = 0.8;
/** Effects each kind puts on its tile (placeholder spots, fractions of u; a manifest sprite's own `fx` wins). */
export const BLD2_FX = Object.freeze({
  farm: [{ kind: 'mill', at: [0.36, -0.52], tier: 3 }],
  lumber: [{ kind: 'smoke', at: [-0.1, -0.42] }],
  quarry: [{ kind: 'dust', at: [-0.3, -0.1], tier: 2 }],
  mine: [{ kind: 'light', at: [-0.06, -0.08] }],
  mint: [{ kind: 'smoke', at: [0.14, -0.72] }],
  library: [{ kind: 'light', at: [-0.08, -0.3] }],
});
/** Village growth steps: from this many finished buildings the overlay has this step (0 = none). */
export const GROWTH_STEPS = Object.freeze([1, 3, 5, 7]);
export const growthStep = n => GROWTH_STEPS.reduce((s, min, i) => (n >= min ? i + 1 : s), 0);

const clampTier = level => Math.max(1, Math.min(3, level | 0));
const screenScale = g => { try { const m = g.getTransform?.(); return m ? Math.hypot(m.a, m.b) || 1 : 1; } catch { return 1; } };
// sizes on screen are bucketed (×1.25 steps) so a zoom gesture re-uses bitmaps
const bucket = px => Math.max(8, Math.round(Math.pow(1.25, Math.round(Math.log(px) / Math.log(1.25)))));

/**
 * Read and check village-bld-art's manifest (art/buildings2/manifest.json; docs/frontier/art/buildings2). Its pictures
 * are CELLS like art/terrain and art/paths (88 × 104 @1x, anchor 44,62, hex radius 44 px; the growth stages 2 × 2 cells):
 * the scale is in the picture. Each row's `box` is the part with pixels (only that is copied), `fx` its effect points in
 * cell px (flag = the owner's pennant, smoke, light, sails, timer). Returns a normal form, or null when nothing is usable.
 */
export function readManifest(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.buildings)) return null;
  const file = f => typeof f === 'string' && /^[\w.-]+\.(webp|png)$/.test(f);
  const box = b => (Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1] ? b.map(Number) : null);
  const pt = a => (Array.isArray(a) && a.length === 2 && a.every(Number.isFinite) ? [Number(a[0]), Number(a[1])] : null);
  const cellOf = x => ({ anchor: pt(x.anchor) ?? pt(m.cell?.anchor) ?? [44, 62], cell: pt(x.cell) ?? [88, 104] });
  const fxOf = x => (Array.isArray(x.fx) ? x.fx.filter(f => f && typeof f.kind === 'string' && pt(f.at)).map(f => ({ kind: f.kind, at: pt(f.at), r: Number(f.r) || 0, tint: f.tint ?? null, set: f.set ?? null })) : []);
  const row = x => (file(x?.file) && box(x.box) ? { id: String(x.id ?? x.file), file: x.file, box: box(x.box), top: Number(x.top) || 0, fx: fxOf(x), base: file(x.base?.file ?? x.base) ? { file: x.base?.file ?? x.base, box: box(x.base?.box) ?? box(x.box) } : null, ...cellOf(x) } : null);
  const buildings = m.buildings.map(x => { const r = row(x); return r && BUILDING_KINDS.includes(x.kind) ? { ...r, kind: x.kind, tier: clampTier(x.tier ?? 1), variant: String(x.variant ?? 'a') } : null; }).filter(Boolean);
  const plots = (Array.isArray(m.plots) ? m.plots : []).map(x => { const r = row(x); return r ? { ...r, kind: 'plot', variant: String(x.variant ?? 'a') } : null; }).filter(Boolean);
  const sails = {};
  for (const [k, v] of Object.entries(m.sails && typeof m.sails === 'object' ? m.sails : {})) {
    const frames = (Array.isArray(v?.frames) ? v.frames : []).filter(f => file(f?.file) && box(f.box)).map(f => ({ file: f.file, box: box(f.box) }));
    if (frames.length && pt(v.hub)) sails[k] = { frames, hub: pt(v.hub), anchor: pt(v.anchor) ?? [44, 62] };
  }
  const growth = (Array.isArray(m.growth?.stages) ? m.growth.stages : []).map(x => { const r = row(x); return r ? { ...r, stage: Number(x.stage) || 1, min: Math.max(1, Number(x.minBuildings) || 1), variant: String(x.variant ?? 'a') } : null; }).filter(Boolean).sort((a, b) => a.min - b.min);
  const sizes = (Array.isArray(m.sizes) && m.sizes.length ? m.sizes : ['@0.5x', '@1x', '@2x']).filter(k => /^@[\d.]+x$/.test(k)).sort((a, b) => parseFloat(a.slice(1)) - parseFloat(b.slice(1)));
  const hexPx = Number(m.cell?.hexRadiusPx) || 44;
  return buildings.length ? { buildings, plots, sails, growth, sizes, hexPx } : null;
}

/** The look for (kind, tier) at a tile: the manifest's pick (variants[tileHash(q, r, 500) % n]); a missing tier → the nearest lower. */
export function pickSprite(man, kind, tier, hq, hr) {
  for (let t = clampTier(tier); t >= 1; t--) {
    const list = man.buildings.filter(x => x.kind === kind && x.tier === t).sort((a, b) => (a.variant < b.variant ? -1 : 1));
    if (list.length) return list[tileHash(hq | 0, hr | 0, BLD2_SALT.variant) % list.length];
  }
  return null;
}
/** The village's outskirts for `count` finished buildings: the highest stage reached, its variant by tileHash(q, r, 502). */
export function pickGrowth(man, count, hq, hr) {
  const reached = man.growth.filter(x => count >= x.min);
  if (!reached.length) return null;
  const top = Math.max(...reached.map(x => x.stage)), list = reached.filter(x => x.stage === top).sort((a, b) => (a.variant < b.variant ? -1 : 1));
  return list[tileHash(hq | 0, hr | 0, BLD2_SALT.growVariant) % list.length];
}
/** The terrain cell's lift on the board (map/sprites.mjs TOP_LIFT, in cell px of a 44 px hex). */
export const CELL_LIFT = 0.24 * Math.sqrt(1 - 0.76 * 0.76) * 44;

/**
 * Make the art. `base`: URL of art/buildings2/ (null: placeholder only). `doc`: for canvases. `onChange()`: called when
 * an image came in (the page asks the map to repaint). Returns {paint, growth, overPainter, setManifest, stats}.
 */
/** Where the sprites are (beside the map's other art, map/sprites.mjs BASE; the demo build rebases import.meta.url). */
export const BLD2_BASE = (() => { try { return new URL('../art/buildings2/', import.meta.url); } catch { return null; } })();

export function createBuildings2({ base = BLD2_BASE, doc = globalThis.document ?? null, onChange = null, Image: Img = globalThis.Image } = {}) {
  let man = null;
  const images = new Map();   // url → {img, ok}
  const cache = new Map();    // look key → canvas (bounded)
  const spots = new Map();    // "x,y" → {x, y, u, kind, tier, list, at} — where the effects go (last still-layer paint)
  let fxTimer = null;
  const stats = { painted: 0, placeholder: 0, sprite: 0, growth: 0, fx: 0 };
  const canvas = (w, h) => { const c = doc?.createElement?.('canvas'); if (!c) return null; c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  const remember = (k, cv) => { if (cache.size > 160) cache.delete(cache.keys().next().value); cache.set(k, cv); return cv; };
  const image = (sizeKey, file) => {
    if (!base || !Img) return null;
    const url = new URL(`${sizeKey}/${file}`, base).href;
    let e = images.get(url);
    if (!e) {
      e = { img: new Img(), ok: false };
      images.set(url, e);
      e.img.decoding = 'async';
      e.img.onload = () => { e.ok = true; onChange?.(); };
      e.img.onerror = () => { e.ok = false; };
      e.img.src = url;
    }
    return e.ok ? e.img : null;
  };
  // ---- the placeholder: the code art, bigger, more structures per tier, bold ground, one bitmap per look
  function placeholder(kind, tier, faction, px, capped) {
    const key = `ph|${kind}|${tier}|${faction}|${px}|${capped ? 1 : 0}`;
    if (cache.has(key)) return cache.get(key);
    const top = capped ? TOP_CAPPED : TOP, W = 2.5 * px, H = (top + 0.95) * px, ox = W / 2, oy = top * px;
    const cv = canvas(W, H), g = cv?.getContext?.('2d');
    if (!g) return null;
    const T = BLD2_TIERS[tier];
    // the worked ground: a bold flattened plate the size of the hex (bigger each tier) — the tile reads as built
    g.save(); g.translate(ox, oy); g.scale(1, F);
    const gr = g.createRadialGradient ? g.createRadialGradient(0, 0, 0.1 * px, 0, 0, (0.7 + 0.1 * tier) * px) : null;
    const tint = { farm: '196,168,92', lumber: '150,118,72', quarry: '214,204,176', mine: '138,120,92', mint: '200,188,156', library: '210,196,160' }[kind] ?? '170,140,96';
    if (gr) { gr.addColorStop(0, `rgba(${tint},.85)`); gr.addColorStop(0.75, `rgba(${tint},.55)`); gr.addColorStop(1, `rgba(${tint},0)`); g.fillStyle = gr; }
    else g.fillStyle = `rgba(${tint},.6)`;
    g.beginPath(); g.arc(0, 0, (0.7 + 0.1 * tier) * px, 0, Math.PI * 2); g.fill(); g.restore();
    // the clip: nothing above the cap
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    for (const [gx, gy, s] of T.extra) paintBuildingCode(g, ox + gx * px, oy + gy * px, px * s, { kind, level: 1, faction, own: false });
    paintBuildingCode(g, ox, oy + 0.06 * px, px * T.scale, { kind, level: tier, faction, own: false });
    g.restore();
    // a bold ink edge round the whole look: it stands out from the land at the page's zoom (the props' style)
    return remember(key, { cv, ox, oy, W, H });
  }

  // a cell row (village-bld-art) on the board: like a terrain cell — its anchor on the tile, lifted as the cells are —
  // copying only its `box`, the picture's top cut at `capY` (world y) when given. k: world units per cell px
  const sizeForCell = (pxPerCell) => {
    const list = man?.sizes ?? ['@1x'];
    for (const key of list) { const s = parseFloat(key.slice(1)) || 1; if (s >= pxPerCell * 0.95) return [key, s]; }
    const key = list[list.length - 1]; return [key, parseFloat(key.slice(1)) || 1];
  };
  function drawCell(g, row, bx, x, y, k, screen, capY = -Infinity, shift = [0, 0]) {
    const [sk, ss] = sizeForCell(k * screen), img = image(sk, bx.file);
    if (!img) return false;
    const [ax, ay] = row.anchor, box = bx.box;
    let sx = box[0] * ss, sy = box[1] * ss, sw = (box[2] - box[0]) * ss, sh = (box[3] - box[1]) * ss;
    let dx = x + (box[0] - ax + shift[0]) * k, dy = y + (box[1] - ay + shift[1] + CELL_LIFT) * k, dw = (box[2] - box[0]) * k, dh = (box[3] - box[1]) * k;
    if (dy < capY) { const cut = Math.min(dh, capY - dy); sy += sh * cut / dh; sh -= sh * cut / dh; dh -= cut; dy = capY; }
    if (sh > 0.5 && dh > 0) g.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    return true;
  }
  const cellPoint = (row, at, x, y, k) => [x + (at[0] - row.anchor[0]) * k, y + (at[1] - row.anchor[1] + CELL_LIFT) * k];
  /** The owner's pennant on a bare pole's top (the art carries no nation colour: one set of files for every nation). */
  function pennant(g, px, py, k, faction) {
    const roof = roofOf(faction), w = 7 * k, h = 4.2 * k;
    g.save();
    g.beginPath(); g.moveTo(px, py); g.lineTo(px + w, py + h * 0.5); g.lineTo(px, py + h); g.closePath();
    g.fillStyle = roof.mid ?? roof.lit ?? '#c33'; g.fill();
    g.strokeStyle = 'rgba(30,20,10,.8)'; g.lineWidth = Math.max(0.4, 0.7 * k); g.stroke();
    g.restore();
  }
  /** The ring timer of a building under way (map/tilebuild.mjs plot: the scaffold ring of the village's queue). */
  function ringTimer(g, rx, ry, r, share) {
    g.save();
    g.lineWidth = Math.max(2, 0.32 * r); g.strokeStyle = 'rgba(20,32,30,.75)'; g.beginPath(); g.arc(rx, ry, r, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#f0cf72'; g.beginPath(); g.arc(rx, ry, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, share))); g.stroke();
    g.fillStyle = 'rgba(20,32,30,.82)'; g.beginPath(); g.arc(rx, ry, r * 0.78, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  /** Paint one building (map/tilebuild.mjs paintBuildingTile hands it here first). True when drawn. */
  function paint(g, x, y, u, opts = {}) {
    const kind = opts.kind, plot = kind === 'plot';
    if (!BUILDING_KINDS.includes(kind) && !plot) return false;
    const tier = clampTier(opts.level ?? 1), at = opts.at ?? {}, faction = opts.faction ?? 0;
    const screen = screenScale(g), shrink = at.hosted ? HOSTED_SCALE : 1;
    const uu = u * shrink;
    const capY = y - (at.capped ? TOP_CAPPED : TOP + 0.25) * uu;
    // (sprites) the manifest's look for this tile; a staked plot has its own two
    const sp = !man ? null : plot ? (man.plots.length ? man.plots[tileHash(at.hq | 0, at.hr | 0, BLD2_SALT.variant) % man.plots.length] : null) : pickSprite(man, kind, tier, at.hq ?? 0, at.hr ?? 0);
    const effects = !reducedMotion();
    let drew = false, list = [];
    if (sp) {
      const k = uu / (man.hexPx || 44);
      // (Effects on: the still without its sails, the sails turn over it — fx painter; off: the still picture alone)
      const sails = effects && sp.base ? sp.fx.find(f => f.kind === 'sails' && man.sails[f.set ?? 's']) : null;
      if (drawCell(g, sp, sails ? sp.base : sp, x, y, k, screen, capY)) {
        drew = true; stats.sprite++;
        for (const f of sp.fx) {
          const [wx, wy] = cellPoint(sp, f.at, x, y, k);
          if (f.kind === 'flag' && !plot) pennant(g, wx, wy, k, faction);
          else if (f.kind === 'timer' && plot) ringTimer(g, wx, wy, 6 * k, Number(opts.share) || 0);
          else if (f.kind === 'smoke' || f.kind === 'light') list.push({ kind: f.kind, x: wx, y: wy, r: (f.r || 4) * k, tint: f.tint });
          else if (f.kind === 'sails' && sails === f) list.push({ kind: 'sails', set: f.set ?? 's', row: sp, at: f.at, x, y, k, cap: capY });
        }
      }
    }
    if (!drew && plot) return false;   // (no plot sprite yet: the code art with its ring timer)
    if (!drew) {
      const px = bucket(uu * screen), ph = placeholder(kind, tier, faction, px, !!at.capped);
      if (!ph) return false;
      const s = uu / px;
      g.drawImage(ph.cv, x - ph.ox * s, y - ph.oy * s, ph.W * s, ph.H * s);
      stats.placeholder++;
      list = (BLD2_FX[kind] ?? []).filter(f => !f.tier || tier >= f.tier).map(f => ({ kind: f.kind === 'mill' ? 'mill' : f.kind, x: x + f.at[0] * uu, y: y + f.at[1] * uu, r: 0.3 * uu }));
    }
    if (opts.own && !plot) paintYoursRing(g, x, y + 0.5 * uu * F, 0.26 * uu);
    stats.painted++;
    const key = `${Math.round(x)},${Math.round(y)}`;
    if (list.length) spots.set(key, { u: uu, list, hq: at.hq ?? 0, hr: at.hr ?? 0, when: Date.now() }); else spots.delete(key);
    return true;
  }

  // ---- the village's growth: round its rim, behind the village picture (the centre ≈ 0.55 u stays clear)
  function growthPlaceholder(step, faction, px, seed) {
    const key = `gr|${step}|${faction}|${px}|${seed & 3}`;
    if (cache.has(key)) return cache.get(key);
    const W = 2.2 * px, H = 1.9 * px, ox = W / 2, oy = 1.05 * px;
    const cv = canvas(W, H), g = cv?.getContext?.('2d');
    if (!g) return null;
    const ku = px * 1.2, K = villageKit(g, ox, oy, ku), roof = roofOf(faction), flip = seed & 1 ? -1 : 1;
    // rim spots (fractions of ku): fields first, then houses, then a palisade arc — each step adds
    const fields = [[-0.62, 0.18], [0.6, 0.2], [-0.4, 0.42], [0.42, 0.44]];
    const houses = [[-0.66, -0.06, 0.12], [0.66, -0.04, 0.115], [-0.5, 0.34, 0.11], [0.52, 0.36, 0.11], [0.0, 0.52, 0.115], [-0.32, -0.44, 0.1], [0.34, -0.42, 0.1]];
    const nf = [0, 1, 2, 3, 4][step], nh = [0, 1, 3, 5, 7][step];
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    for (const [gx, gy] of fields.slice(0, nf)) {
      const [cx, cy] = K.P(flip * gx, gy);
      g.save(); g.translate(cx, cy); g.scale(1, F); g.rotate(flip * 0.35);
      for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#c9b25e' : '#9eb04e'; g.fillRect(-0.16 * px + i * 0.08 * px, -0.12 * px, 0.075 * px, 0.24 * px); }
      g.strokeStyle = 'rgba(70,50,20,.6)'; g.lineWidth = Math.max(0.6, 0.012 * px); g.strokeRect(-0.16 * px, -0.12 * px, 0.32 * px, 0.24 * px);
      g.restore();
    }
    for (const [gx, gy, s] of houses.slice(0, nh)) K.house({ gx: flip * gx, gy, ha: s, hb: s * 0.7, h: s * 0.75, rh: s * 0.8, along: (gx > 0) === (flip > 0) ? 'a' : 'b', roof, door: true });
    if (step >= 4) {
      // a palisade arc along the near rim: the village has outgrown its tile
      g.strokeStyle = WOOD.dark; g.lineWidth = Math.max(1, 0.03 * px);
      for (let a = 0.15; a <= Math.PI - 0.15; a += 0.12) { const [sx, sy] = K.P(Math.cos(a) * 0.74, Math.sin(a) * 0.5); g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx, sy - 0.07 * px); g.stroke(); }
      g.strokeStyle = STONE.shade; g.lineWidth = Math.max(0.8, 0.018 * px); g.beginPath();
      for (let a = 0.15; a <= Math.PI - 0.15; a += 0.04) { const [sx, sy] = K.P(Math.cos(a) * 0.74, Math.sin(a) * 0.5, 0.04); if (a <= 0.16) g.moveTo(sx, sy); else g.lineTo(sx, sy); }
      g.stroke();
    }
    g.restore();
    return remember(key, { cv, ox, oy, W, H });
  }
  /** The village tile's growth overlay (map/tilebuild.mjs paintVillageGrowth). `info.count`: finished buildings. */
  function growth(g, x, y, u, info = {}) {
    const step = growthStep(Number(info.count) || 0);
    if (!step) return false;
    const k = screenScale(g);
    const row = man?.growth?.length ? pickGrowth(man, Number(info.count) || 0, info.hq, info.hr) : null;
    // (the outskirts spill onto the near edges of the tiles behind: cut at the cap when a site stands just above)
    if (row) {
      // (a marked tile beside: the outskirts stay inside the village's own hex width on that side)
      const clip = info.left || info.right;
      if (clip) { g.save(); g.beginPath(); g.rect(info.left ? x - SIDE_CLIP * u : x - 4 * u, y - 4 * u, (info.left ? SIDE_CLIP : 4) * u + (info.right ? SIDE_CLIP : 4) * u, 8 * u); g.clip(); }
      const ok = drawCell(g, row, row, x, y, u / (man.hexPx || 44), k, info.capped ? y - TOP_CAPPED * u - 0.9 * u : -Infinity);
      if (clip) g.restore();
      if (ok) { stats.growth++; return true; }
    }
    const px = bucket(u * k), ph = growthPlaceholder(step, info.faction ?? 0, px, tileHash(info.hq | 0, info.hr | 0, BLD2_SALT.growth));
    if (!ph) return false;
    const s = u / px;
    g.drawImage(ph.cv, x - ph.ox * s, y - ph.oy * s, ph.W * s, ph.H * s);
    stats.growth++;
    return true;
  }

  // ---- effects: over the props, under the hosts; only with Effects full (no reduced motion), only at a readable zoom
  function overPainter(ctx, st) {
    if (st.mode !== 'full' || !spots.size) return 0;
    try { if (globalThis.document?.hidden) return 0; } catch { /* no document */ }
    const now = Date.now(), t = (globalThis.performance?.now?.() ?? now) / 1000;
    let n = 0;
    for (const [key, s] of spots) {
      if (now - s.when > 6000) { spots.delete(key); continue; }   // (not painted by the last still layers: gone or out of view)
      const seed = tileHash(s.hq, s.hr, BLD2_SALT.fx) % 1000 / 1000;
      for (const f of s.list) {
        // (the windmill's sails always turn when Effects are on — its still was drawn without them)
        if (f.kind === 'sails') {
          const set = man?.sails?.[f.set];
          if (!set) continue;
          const i = Math.floor(t * 6 + tileHash(s.hq, s.hr, BLD2_SALT.sails) % set.frames.length) % set.frames.length;
          const fr = set.frames[i];
          drawCell(ctx, { anchor: set.anchor }, fr, f.x, f.y, f.k, screenScale(ctx), f.cap, [f.at[0] - set.hub[0], f.at[1] - set.hub[1]]);
          n++; continue;
        }
        if (s.u * (st.zoom || 1) < 22) continue;   // (smoke and lights only at a readable zoom)
        const fx = f.x, fy = f.y;
        if (f.kind === 'smoke' || f.kind === 'dust') {
          const dust = f.kind === 'dust';
          for (let i = 0; i < 4; i++) {
            const ph = (t * (dust ? 0.5 : 0.35) + i / 4 + seed) % 1;
            ctx.fillStyle = dust ? `rgba(226,214,186,${0.4 * (1 - ph)})` : `rgba(238,232,220,${0.5 * (1 - ph)})`;
            ctx.beginPath(); ctx.arc(fx + Math.sin((ph + seed) * 6) * 0.06 * s.u + ph * 0.12 * s.u, fy - ph * (dust ? 0.18 : 0.42) * s.u, (0.04 + ph * 0.07) * s.u, 0, Math.PI * 2); ctx.fill();
          }
        } else if (f.kind === 'mill') {
          const a0 = t * 1.6 + seed * 6, r = 0.24 * s.u;
          ctx.strokeStyle = 'rgba(60,40,20,.9)'; ctx.lineWidth = Math.max(1, 0.035 * s.u);
          for (let i = 0; i < 4; i++) { const a = a0 + i * Math.PI / 2; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(a) * r, fy + Math.sin(a) * r); ctx.stroke(); }
          ctx.fillStyle = 'rgba(244,234,210,.9)';
          for (let i = 0; i < 4; i++) { const a = a0 + i * Math.PI / 2; ctx.beginPath(); ctx.ellipse?.(fx + Math.cos(a) * r * 0.62, fy + Math.sin(a) * r * 0.62, r * 0.36, r * 0.09, a, 0, Math.PI * 2); ctx.fill(); }
        } else if (f.kind === 'light') {
          const pulse = 0.55 + 0.35 * Math.sin(t * 2.2 + seed * 6), r = Math.max(f.r || 0, 0.12 * s.u), c = f.tint === 'cyan' ? '150,230,255' : '255,214,130';
          if (ctx.createRadialGradient) { const gr = ctx.createRadialGradient(fx, fy, 0, fx, fy, r); gr.addColorStop(0, `rgba(${c},${0.55 * pulse})`); gr.addColorStop(1, `rgba(${c},0)`); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(fx, fy, r, 0, Math.PI * 2); ctx.fill(); }
        }
        n++;
      }
    }
    stats.fx += n;
    // (another frame in ≈ 1/8 s — as fx/idle.mjs: never a frame of its own every paint)
    if (n && !fxTimer && globalThis.setTimeout) fxTimer = globalThis.setTimeout(() => { fxTimer = null; st.invalidate?.(); }, FX_FRAME_MS);
    return n;
  }

  function setManifest(m) { man = readManifest(m); cache.clear(); return !!man; }
  const install = () => setBuildingArt({ paint, growth });
  const uninstall = () => setBuildingArt({});
  return { paint, growth, overPainter, setManifest, install, uninstall, stats, manifest: () => man, spots, base };
}
