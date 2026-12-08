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

const { F, WOOD, STONE, roofOf } = VILLAGE_PALETTE;
export const BLD2_SALT = Object.freeze({ variant: 500, growth: 501, fx: 502 });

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

/** Read and check a manifest (village-bld-art). Returns {sprites, growth, sizes} with only usable rows, or null. */
export function readManifest(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.sprites)) return null;
  const ok = x => x && typeof x.file === 'string' && /^[\w.-]+\.(webp|png)$/.test(x.file) && Number(x.w) > 0 && Number(x.h) > 0;
  const anchor = a => (Array.isArray(a) && a.length === 2 ? [Number(a[0]) || 0.5, Number(a[1]) || 0.8] : [0.5, 0.8]);
  const sprites = m.sprites.filter(x => ok(x) && (BUILDING_KINDS.includes(x.type) || x.type === 'plot')).map(x => ({ id: String(x.id ?? x.file), type: x.type, tier: clampTier(x.tier ?? 1), variant: String(x.variant ?? 'a'), file: x.file, w: +x.w, h: +x.h, anchor: anchor(x.anchor), footprint: Number(x.footprint) > 0 ? +x.footprint : 1.6, fx: Array.isArray(x.fx) ? x.fx : null }));
  const growth = (Array.isArray(m.growth) ? m.growth : []).filter(ok).map(x => ({ id: String(x.id ?? x.file), min: Math.max(1, Number(x.min) || 1), file: x.file, w: +x.w, h: +x.h, anchor: anchor(x.anchor ?? [0.5, 0.5]), footprint: Number(x.footprint) > 0 ? +x.footprint : 2 })).sort((a, b) => a.min - b.min);
  const sizes = (Array.isArray(m.sizes) && m.sizes.length ? m.sizes : ['@0.5x', '@1x', '@2x']).filter(k => /^@[\d.]+x$/.test(k));
  return sprites.length ? { sprites, growth, sizes } : null;
}

/** The sprite for (kind, tier) at a tile: that tier's variants by tileHash, else the nearest lower tier. */
export function pickSprite(man, kind, tier, hq, hr) {
  for (let t = clampTier(tier); t >= 1; t--) {
    const list = man.sprites.filter(x => x.type === kind && x.tier === t);
    if (list.length) return list[tileHash(hq | 0, hr | 0, BLD2_SALT.variant) % list.length];
  }
  return null;
}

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
  const sizeFor = (wantPx, w) => {
    const list = man?.sizes ?? ['@1x'];
    for (const k of list) { const s = Number(k.slice(1, -1)) || 1; if (w * s >= wantPx * 0.95) return [k, s]; }
    const k = list[list.length - 1]; return [k, Number(k.slice(1, -1)) || 1];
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

  /** Paint one building (map/tilebuild.mjs paintBuildingTile hands it here first). True when drawn. */
  function paint(g, x, y, u, opts = {}) {
    const kind = opts.kind;
    if (!BUILDING_KINDS.includes(kind)) return false;    // ('plot': the code art — its ring timer is information)
    const tier = clampTier(opts.level ?? 1), at = opts.at ?? {}, faction = opts.faction ?? 0;
    const k = screenScale(g), shrink = at.hosted ? HOSTED_SCALE : 1;
    const uu = u * shrink;
    const sp = man ? pickSprite(man, kind, tier, at.hq ?? 0, at.hr ?? 0) : null;
    let drew = false;
    if (sp) {
      const wantPx = sp.footprint * uu * k, [sk, ss] = sizeFor(wantPx, sp.w), img = image(sk, sp.file);
      if (img) {
        const dw = sp.footprint * uu; let dh = dw * sp.h / sp.w;
        let sx = 0, sy = 0, sw = sp.w * ss, sh = sp.h * ss, dx = x - sp.anchor[0] * dw, dy = y - sp.anchor[1] * dh;
        // (the cap: cut the picture's top rather than let it rise over a site's foot)
        const capTop = y - (at.capped ? TOP_CAPPED : TOP + 0.25) * uu;
        if (dy < capTop) { const cut = (capTop - dy) / dh; sy = cut * sh; sh -= sy; dh -= capTop - dy; dy = capTop; }
        if (sh > 0 && dh > 0) g.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
        drew = true; stats.sprite++;
      }
    }
    if (!drew) {
      const px = bucket(uu * k), ph = placeholder(kind, tier, faction, px, !!at.capped);
      if (!ph) return false;
      const s = uu / px;
      g.drawImage(ph.cv, x - ph.ox * s, y - ph.oy * s, ph.W * s, ph.H * s);
      stats.placeholder++;
    }
    if (opts.own) paintYoursRing(g, x, y + 0.5 * uu * F, 0.26 * uu);
    stats.painted++;
    const list = (sp?.fx ?? BLD2_FX[kind] ?? []).filter(f => !f.tier || tier >= f.tier);
    if (list.length) spots.set(`${Math.round(x)},${Math.round(y)}`, { x, y, u: uu, kind, tier, list, sprite: sp, hq: at.hq ?? 0, hr: at.hr ?? 0, when: Date.now() });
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
    const row = man?.growth?.length ? [...man.growth].reverse().find(r => (Number(info.count) || 0) >= r.min) : null;
    if (row) {
      const [sk, ss] = sizeFor(row.footprint * u * k, row.w), img = image(sk, row.file);
      if (img) { const dw = row.footprint * u, dh = dw * row.h / row.w; g.drawImage(img, 0, 0, row.w * ss, row.h * ss, x - row.anchor[0] * dw, y - row.anchor[1] * dh, dw, dh); stats.growth++; return true; }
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
      if (s.u * (st.zoom || 1) < 22) continue;
      for (const f of s.list) {
        const [fx, fy] = s.sprite && f.at && f.at[0] <= 1 && f.at[0] >= 0 && s.sprite.fx
          ? [s.x + (f.at[0] - s.sprite.anchor[0]) * s.sprite.footprint * s.u, s.y + (f.at[1] - s.sprite.anchor[1]) * s.sprite.footprint * s.u * s.sprite.h / s.sprite.w]
          : [s.x + f.at[0] * s.u, s.y + f.at[1] * s.u];
        const seed = tileHash(s.hq, s.hr, BLD2_SALT.fx) % 1000 / 1000;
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
          const pulse = 0.55 + 0.35 * Math.sin(t * 2.2 + seed * 6);
          if (ctx.createRadialGradient) { const gr = ctx.createRadialGradient(fx, fy, 0, fx, fy, 0.3 * s.u); gr.addColorStop(0, `rgba(255,214,130,${0.5 * pulse})`); gr.addColorStop(1, 'rgba(255,214,130,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(fx, fy, 0.3 * s.u, 0, Math.PI * 2); ctx.fill(); }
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
