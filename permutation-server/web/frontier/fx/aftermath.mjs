// Battle aftermath (WYL-16, r0ze 2026-12-07): what a fight leaves on its tile for a few turns.
//
//   scorched ground   a soot blotch under everything that stands on the tile        (ground pass)
//   debris            broken spear shafts, dropped shields and helmets              (over the props)
//   riderless mounts  one horse per side that lost cavalry, in that side's cloth    (over the props)
//   damaged castle    soot on the walls, a fallen-stone pile, a thin smoke column   (over the props)
//                     on a village or keep tile whose defenders took losses
//
// Visual only: every mark is read from the battle scene the page already built from the clash record
// (people/battle.mjs battleScene); nothing here changes a number. A side whose losses are unknown
// (`after === null`) leaves no horse and adds no debris: a mark never claims more than the record says.
//
// Where it is drawn: inside the tile painter (engine.onPaint 'ground' and 'over'), i.e. on the map's own
// canvas, after the props and before the hosts. The hosts, the people, the map's words (the flat label
// canvas above) and the whole HUD (DOM over the viewport) are all painted later or on top: an aftermath
// mark can never cover a unit, a label or a HUD piece. It costs nothing when no mark is in view.
//
// How long: AFTERMATH_TURNS (6), counted from the turn the marks first show (`shown`), not from the clash's own turn:
// the page hears of a clash a turn or two after it was fought (it is resolved, then read, then staged for 7 s), and
// counting from the clash's turn left only the faded last turns on screen (verify-pr576 F1). `shown` is the page's turn
// when the scene is built, moved on to the page's turn when the staged scene ends and the marks are first painted.
// A clash older than AFTERMATH_TURNS when the page first builds it (an old report's 見る) lays nothing.
// The first turn shown and the next look the same (a keep is fought over two
// turns, map/ownclash.mjs: both turns read as one battlefield), then the marks fade by one step a turn and
// leave in layers — the smoke shows at ages 0–1, the horses 0–2, debris and the damaged walls 0–4, the
// scorch 0–5. The fade is by the TURN, not by the clock: between two turns
// the picture is still, so the marks never ask the map for a frame, and reduced motion shows exactly the
// same static marks (only the smoke column's drift is dropped; effects "off" hides the decoration, as
// every decoration does: fx/motion.mjs).
//
// Sources (see docs/frontier/ux/AFTERMATH.md for the comparison):
//   Hicks, Dickinson, Holopainen & Gerling 2018, "Good Game Feel: An Empirically Grounded Framework for Juicy
//     Design" (DiGRA 2018): E4 "Ambient Feedback" (state of the world shown without player input), D4
//     "Meaningful Actions" (consequences within the game), thematic coherence, and the warning against
//     redundant / overwhelming feedback (Table 5) — hence still, low-contrast marks under everything.
//   Jan Willem Nijman (Vlambeer), "The Art of Screenshake" (2013): "permanence" — what a fight leaves stays.
//   OpenRA SmudgeLayer (GPL-3.0): per-cell scorch whose depth grows with every new hit → `depth` here.
//   Mindustry Decal (GPL-3.0): ground-layer decal, opaque for most of its life, then a short fade → the
//     hold-then-step fade here. (Approaches compared; no code copied from either.)
import { RADIUS, FLATTEN, project } from '../../map.mjs';
import { tileHex } from '../fgeo.mjs';
import { hashSeed, rng, noise1 } from './rand.mjs';
import { FACTION_FILL, FACTION_DARK, shade } from '../people/avatar.mjs';
import { UNIT_KINDS, riderlessHorse } from '../people/units.mjs';
import { paintRiderlessHorse } from '../people/battlesheet.mjs';
import { villagePlace } from '../map/plates.mjs';
import { stood } from './draw.mjs';
import { PHASE } from '../people/battle.mjs';

const R = RADIUS, TAU = Math.PI * 2;
/** Turns a battle's marks stay on its tile (the turn they first show is age 0; at age AFTERMATH_TURNS they are gone). */
export const AFTERMATH_TURNS = 6;
/** Turns each layer lasts (exclusive upper bound of its age). */
export const LAYER_TURNS = Object.freeze({ smoke: 2, mounts: 3, debris: 5, walls: 5, scorch: AFTERMATH_TURNS });
/** Turns at full strength before the fade starts (the battle's turn and the next). */
export const HOLD_TURNS = 2;
/** The deepest a scorch gets when battles repeat on one tile (OpenRA's smudge depth). */
export const MAX_DEPTH = 3;
/** At most this many horses and debris pieces on one tile (cheap, and never a crowd that hides the tile). */
export const MAX_MOUNTS = 3, MAX_DEBRIS = 7;
/** Marks are drawn from this many screen px of hex radius (the near view; the far view shows no marks). */
export const AFTERMATH_MIN_R = 22;
/** Marks kept at once (oldest go first). */
export const MAX_MARKS = 64;

const CAVALRY = new Set(['horseman', 'knight']);
const lostOf = x => (x.after === null || x.after === undefined ? null : Math.max(0, Number(x.before) - Number(x.after)));

/**
 * The strength of a battle's marks at turn `now` (0..1): 1 for HOLD_TURNS turns, then one equal step down a turn,
 * 0 from AFTERMATH_TURNS on. A mark from a later turn than `now` (a restarted world) is 0. Pure.
 */
export function aftermathLevel(bell, now, turns = AFTERMATH_TURNS) {
  if (!Number.isInteger(bell) || !Number.isInteger(now)) return 0;
  const age = now - bell;
  if (age < 0 || age >= turns) return 0;
  if (age < HOLD_TURNS) return 1;
  return 1 - (age - HOLD_TURNS + 1) / (turns - HOLD_TURNS + 1);
}
/** Whether one layer of a mark still shows at turn `now` (`bell`: the turn its age counts from — a mark's `shown`). Pure. */
export const layerShows = (layer, bell, now) => aftermathLevel(bell, now) > 0 && now - bell < (LAYER_TURNS[layer] ?? AFTERMATH_TURNS);

/**
 * The marks a battle scene leaves, one per tile where troops were lost: `[{key, p, q, tile, bell, q2, r2, losses,
 * debris, mounts: [{faction}], walls, camp, seed}]` (`q2, r2`: the tile's axial hex). Pure.
 */
export function marksFromScene(scene) {
  if (!scene || !Number.isInteger(scene.p) || !Number.isInteger(scene.q) || !Number.isInteger(scene.bell)) return [];
  const out = [];
  for (const t of scene.tiles ?? []) {
    const sides = [...(t.attackers ?? []), ...(t.defenders ?? [])];
    const known = sides.map(lostOf).filter(n => n !== null);
    const losses = known.reduce((s, n) => s + n, 0);
    const destroyed = sides.some(x => x.fate === 'Destroyed');
    if (!(losses > 0) && !destroyed) continue;
    // a horse for every side whose cavalry lost riders (a side destroyed outright: two), at most MAX_MOUNTS
    const mounts = [];
    for (const x of sides) {
      const kind = x.kind === 'garrison' || x.kind === 'camp' ? null : UNIT_KINDS[x.unit ?? 0];
      const lost = lostOf(x);
      if (!CAVALRY.has(kind) || !(lost > 0)) continue;
      for (let i = 0; i < (x.fate === 'Destroyed' ? 2 : 1) && mounts.length < MAX_MOUNTS; i++) mounts.push({ faction: x.faction });
    }
    const def = t.defenders ?? [];
    const walls = (!!t.village || def.some(x => x.keep)) && def.some(x => (lostOf(x) ?? 0) > 0 || x.fate === 'Destroyed');
    const camp = def.some(x => x.kind === 'camp' && x.fate === 'Destroyed');
    // debris grows with the log of the losses (people/battle.mjs sizes its groups by a log scale too)
    const debris = Math.max(2, Math.min(MAX_DEBRIS, Math.round(1 + Math.log2(1 + losses))));
    const hx = tileHex(scene.p, scene.q, t.idx);
    if (!hx) continue;
    const losers = sides.filter(x => (lostOf(x) ?? 0) > 0 || x.fate === 'Destroyed').map(x => x.faction);
    out.push({ key: `${scene.p},${scene.q},${t.idx}`, p: scene.p, q: scene.q, tile: t.idx, bell: scene.bell, shown: scene.bell, q2: hx.q, r2: hx.r, losses, debris, mounts, walls, camp, losers: [...new Set(losers)], village: t.village ?? null, seed: hashSeed(`aftermath|${scene.p},${scene.q},${t.idx}@${scene.bell}`) });
  }
  return out;
}

/**
 * The clashes of this turn's results (hud/feed.mjs items with `battle: {p, q, bell}`) whose marks the page lays from
 * the clash record itself (app.mjs layAftermath), because no scene of them will be staged: all of them when clash
 * scenes are not played by themselves (`speed` 0: Settings "Clash scenes: only on request"). With a speed, each is
 * staged in the turn's order and lays its marks when it plays (app.mjs playBattle). verify-pr576b F2, owner
 * Q-VPR576-1 (a): the marks follow the record, not the scene setting. Pure; one entry per clash.
 */
export function recordMarks(fresh, speed) {
  if (speed > 0) return [];
  const seen = new Set(), out = [];
  for (const x of fresh ?? []) {
    const b = x?.battle;
    if (!b || ![b.p, b.q, b.bell].every(Number.isInteger)) continue;
    const k = `${b.p},${b.q},${b.bell}`;
    if (seen.has(k)) continue;
    seen.add(k); out.push({ p: b.p, q: b.q, bell: b.bell });
  }
  return out;
}

/**
 * The marks on the map: `add(scene, {from, world, turn})` (`turn`: the page's turn now — a mark's age counts from it), `list()`, `at(key)`, `now()` (the turn), `bell(n)`, `clear()`.
 * A new battle on a tile with a mark replaces it and deepens its scorch (up to MAX_DEPTH). `from`: the effects-clock
 * second the marks may show (the end of the staged battle). Marks past their turns, or from a later turn than the
 * page's (a world started over), are dropped.
 */
export function createAftermath() {
  const marks = new Map();
  let turn = null, world;
  const prune = () => {
    for (const [k, m] of marks) if (turn !== null && aftermathLevel(m.shown, turn) <= 0) marks.delete(k);
    while (marks.size > MAX_MARKS) marks.delete(marks.keys().next().value);
  };
  return {
    add(scene, { from = 0, world: w, turn: pageTurn = null } = {}) {
      if (w !== undefined && world !== undefined && w !== world) marks.clear();
      if (w !== undefined) world = w;
      if (Number.isInteger(pageTurn) && (turn === null || pageTurn > turn)) turn = pageTurn;
      const added = [];
      for (const m of marksFromScene(scene)) {
        const old = marks.get(m.key);
        if (old && old.bell === m.bell) { old.from = Math.max(old.from, from); added.push(old); continue; }
        if (old && old.bell > m.bell) continue;
        // (verify-pr576 F1) the age counts from the page's turn when it first hears of the clash; a clash older than
        // the whole aftermath by then (an old report's 見る) lays nothing new
        const shown = turn === null ? m.bell : Math.max(m.bell, turn);
        if (shown - m.bell >= AFTERMATH_TURNS) continue;
        const depth = old && aftermathLevel(old.shown, shown) > 0 ? Math.min(MAX_DEPTH, old.depth + 1) : 1;
        marks.delete(m.key);
        const mark = { ...m, shown, depth, from };
        marks.set(m.key, mark);
        added.push(mark);
        if (turn === null || m.bell > turn) turn = m.bell;
      }
      prune();
      return added;
    },
    /** The page's turn moved (the bell). */
    bell(n) { if (Number.isInteger(n)) { if (turn !== null && n < turn - 1) marks.clear(); turn = n; prune(); } },
    now: () => turn,
    list: () => [...marks.values()],
    at: key => marks.get(key) ?? null,
    clear() { marks.clear(); turn = null; },
    get size() { return marks.size; },
    painted: null,
  };
}

// ------------------------------------------------------------------ painting
// (the survey's rule, as fx/idle.mjs: marks show only on land in sight)
const visible = t => !t.cloud && t.fog !== 'unopened' && t.fog !== 'distant' && (t.lv === undefined || t.lv >= 3);
const inView = (st, x, y, pad) => Math.abs(x - st.view.x) < st.size.width / 2 / st.zoom + pad && Math.abs(y - st.view.y) < st.size.height / 2 / st.zoom + pad;
const rgba = (hex, a) => { const n = parseInt(String(hex).slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`; };

/**
 * The marks to paint this frame: `[{m, x, y, level, tile}]`, only on visible tiles in view, once their battle has ended.
 * A mark whose staged battle has just ended (`staged`, not yet painted) takes the page's turn now as its first turn
 * shown: a turn that tolled while the scene played does not age it.
 */
export function marksInView(book, st) {
  const now = book.now();
  if (now === null || !book.size || !(st.zoom * R >= AFTERMATH_MIN_R)) return [];
  const want = new Map();
  for (const m of book.list()) {
    if (st.t < (m.from ?? 0)) continue;
    if (!m.seen) { m.seen = true; if (m.staged && now > m.shown && now - m.bell < AFTERMATH_TURNS) m.shown = now; }
    const level = aftermathLevel(m.shown, now);
    if (level > 0) want.set(`${m.q2},${m.r2}`, { m, level });
  }
  if (!want.size) return [];
  const out = [];
  if (st.tiles?.length) {
    for (const tile of st.tiles) {
      const w = want.get(`${tile.q},${tile.r}`);
      if (!w || !visible(tile) || !inView(st, tile.x, tile.y, R * 2)) continue;
      out.push({ ...w, x: tile.x, y: tile.y, tile });
    }
  }
  return out;
}

/** Scorched ground (the ground pass, under trees, buildings and hosts). Returns how many tiles it touched. */
export function paintScorch(ctx, st, items) {
  let n = 0;
  for (const { m, x, y, level } of items) {
    if (!layerShows('scorch', m.shown, st.now ?? m.shown)) continue;
    n++;
    const r = rng(m.seed), a = 0.36 * level * (0.85 + 0.15 * m.depth), rad = R * (0.46 + 0.08 * m.depth);
    // a few overlapping soft blots: an uneven edge, never a clean circle (and never a stamp: seeded by the record)
    for (let i = 0; i < 4; i++) {
      const ox = (r() - 0.5) * R * 0.4, oy = (r() - 0.5) * R * 0.3 * FLATTEN, rr = rad * (0.65 + r() * 0.45);
      ctx.save?.();
      ctx.translate?.(x + ox, y + oy); ctx.scale?.(1, FLATTEN * 0.82);
      const g = ctx.createRadialGradient?.(0, 0, rr * 0.1, 0, 0, rr);
      if (g?.addColorStop) { g.addColorStop(0, rgba('#140d07', a)); g.addColorStop(0.55, rgba('#21160c', a * 0.7)); g.addColorStop(1, rgba('#2a1c10', 0)); ctx.fillStyle = g; }
      else ctx.fillStyle = rgba('#1a120b', a * 0.5);
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.fill();
      ctx.restore?.();
    }
    // ash: pale flecks on the soot
    ctx.fillStyle = rgba('#bdb3a2', 0.45 * level);
    for (let i = 0; i < 5 + m.depth * 2; i++) {
      const ang = r() * TAU, d = Math.sqrt(r()) * rad * 0.8;
      ctx.beginPath(); ctx.arc(x + Math.cos(ang) * d, y + Math.sin(ang) * d * FLATTEN * 0.8, R * (0.012 + r() * 0.012), 0, TAU); ctx.fill();
    }
  }
  return n;
}

/** Broken weapons and dropped shields lying on the tile. */
function paintDebris(ctx, m, x, y, level, tile = null) {
  const r = rng(m.seed ^ 0x5bd1e995);
  const lw = R * 0.022;
  ctx.globalAlpha = Math.max(0, Math.min(1, 0.92 * level));
  for (let i = 0; i < m.debris; i++) {
    // around the tile's rim, where the hosts in the middle do not cover them; on a village or keep tile only in
    // front of its walls (the near half of the tile), never lying on its roofs
    const front = m.walls || !!m.village || tile?.site !== undefined;
    const spread = front ? Math.min(1.25, Math.max(1, villagePlace(tile ?? {}).scale * 1.15)) : 1;
    const ang = front ? Math.PI * (0.12 + r() * 0.76) : r() * TAU, d = R * (front ? (0.7 + r() * 0.2) * spread : 0.42 + r() * 0.3);
    const px = x + Math.cos(ang) * d, py = y + Math.sin(ang) * d * FLATTEN * 0.85;
    const f = m.losers.length ? m.losers[i % m.losers.length] : 6;
    const kind = i % 3;
    if (kind === 0) {
      // a broken spear shaft, with its splinter
      const a = r() * Math.PI, l = R * (0.14 + r() * 0.08), dx = Math.cos(a) * l, dy = Math.sin(a) * l * FLATTEN * 0.6;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#1b1712'; ctx.lineWidth = lw * 1.9; ctx.beginPath(); ctx.moveTo(px - dx, py - dy); ctx.lineTo(px + dx, py + dy); ctx.stroke();
      ctx.strokeStyle = '#8a6440'; ctx.lineWidth = lw; ctx.stroke();
      ctx.strokeStyle = '#aeb4b9'; ctx.lineWidth = lw * 1.2; ctx.beginPath(); ctx.moveTo(px + dx, py + dy); ctx.lineTo(px + dx * 1.25, py + dy * 1.25); ctx.stroke();
    } else if (kind === 1) {
      // a round shield lying flat, in the cloth of a side that lost men
      const sr = R * (0.07 + r() * 0.025);
      ctx.fillStyle = 'rgba(13,11,8,0.35)'; ctx.beginPath(); ctx.ellipse?.(px + sr * 0.15, py + sr * 0.12, sr * 1.05, sr * 0.55, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = shade(FACTION_FILL[f] ?? '#8a8a80', -0.25); ctx.strokeStyle = '#1b1712'; ctx.lineWidth = lw * 0.8;
      ctx.beginPath(); ctx.ellipse?.(px, py, sr, sr * 0.5, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#aeb4b9'; ctx.beginPath(); ctx.ellipse?.(px, py, sr * 0.28, sr * 0.14, 0, 0, TAU); ctx.fill();
    } else {
      // a helmet on its side
      const hr = R * 0.05;
      ctx.fillStyle = '#8f969b'; ctx.strokeStyle = '#1b1712'; ctx.lineWidth = lw * 0.7;
      ctx.beginPath(); ctx.arc(px, py, hr, Math.PI * 1.05, Math.PI * 1.95); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/** Fallen stones and soot on a village or keep whose defenders took losses (overlaid on the tile's own building art). */
function paintWalls(ctx, m, x, y, level, tile, st) {
  const r = rng(m.seed ^ 0x27d4eb2d);
  const pl = m.village || tile?.site !== undefined ? villagePlace(tile ?? {}) : { x: 0, y: 0, scale: 1 };
  const cx = x + pl.x, cy = y + pl.y;
  // soot over the walls: two dark smears, multiplied so the building's own art shows through
  ctx.save?.();
  ctx.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 2; i++) {
    const sx = cx + (r() - 0.5) * R * 0.35 * pl.scale, sy = cy - R * (0.15 + r() * 0.2) * pl.scale, sr = R * 0.22 * pl.scale;
    const g = ctx.createRadialGradient?.(sx, sy, 0, sx, sy, sr);
    if (g?.addColorStop) { g.addColorStop(0, rgba('#3a2f27', 0.55 * level)); g.addColorStop(1, rgba('#3a2f27', 0)); ctx.fillStyle = g; } else ctx.fillStyle = rgba('#3a2f27', 0.2 * level);
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
  }
  ctx.restore?.();
  // a pile of fallen stones at the foot of the walls
  ctx.globalAlpha = Math.max(0, Math.min(1, level));
  ctx.strokeStyle = '#1b1712'; ctx.lineWidth = R * 0.012;
  const bx = cx + (r() < 0.5 ? -1 : 1) * R * 0.28 * pl.scale, by = cy + R * 0.12 * pl.scale * FLATTEN;
  for (let i = 0; i < 6; i++) {
    const w = R * (0.045 + r() * 0.035), h = w * (0.55 + r() * 0.3);
    const px = bx + (r() - 0.5) * R * 0.2, py = by + (r() - 0.5) * R * 0.06 - (i > 3 ? h * 0.7 : 0);
    ctx.fillStyle = ['#9b9286', '#857c71', '#b1a89a'][i % 3];
    ctx.beginPath(); ctx.moveTo(px - w / 2, py); ctx.lineTo(px - w * 0.4, py - h); ctx.lineTo(px + w * 0.45, py - h * 0.9); ctx.lineTo(px + w / 2, py); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // a thin smoke column for the first turns: it drifts in full motion, stands still otherwise
  if (layerShows('smoke', m.shown, st.now ?? m.shown)) {
    const drift = st.mode === 'full' ? st.t : 0;
    stood(ctx, cx, cy, () => {
      for (let i = 0; i < 4; i++) {
        const k = ((drift * 0.18 + i / 4) % 1);
        const px = cx + noise1(drift * 0.4 + i * 2.1, m.seed & 255) * R * 0.05 + k * k * R * 0.25, py = cy - R * 0.35 * pl.scale - k * R * 0.9;
        const rr = R * (0.06 + 0.12 * k), o = (1 - k) * 0.42 * level;
        const g = ctx.createRadialGradient?.(px, py, 0, px, py, rr);
        if (g?.addColorStop) { g.addColorStop(0, rgba('#5b5650', o)); g.addColorStop(1, rgba('#5b5650', 0)); ctx.fillStyle = g; } else ctx.fillStyle = rgba('#5b5650', o * 0.5);
        ctx.beginPath(); ctx.arc(px, py, rr, 0, TAU); ctx.fill();
      }
    });
  }
}

/** A burnt-out camp: charred tent poles leaning over the scorch. */
function paintCamp(ctx, m, x, y, level) {
  const r = rng(m.seed ^ 0x165667b1);
  ctx.globalAlpha = Math.max(0, Math.min(1, level)); ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const px = x + (i - 1) * R * 0.18 + (r() - 0.5) * R * 0.05, py = y + (r() - 0.5) * R * 0.08, lean = (r() - 0.5) * R * 0.18;
    ctx.strokeStyle = '#120c07'; ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + lean, py - R * (0.16 + r() * 0.08)); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** The rendered horse's token height against the canvas horse's (the render's horse is the horseman's, 1.25 × a figure: drawn at this share it is as long as the canvas one). */
export const HORSE_SPRITE = 0.62;
/** Riderless horses, on the tile's rim and facing outward (where the hosts in the middle do not stand). */
function paintMounts(ctx, m, x, y, level) {
  const r = rng(m.seed ^ 0x9e3779b1);
  const s = R * 0.5;
  m.mounts.forEach((h, i) => {
    const ang = Math.PI * (0.15 + 0.7 * ((i + r() * 0.5) / Math.max(1, m.mounts.length))) + (i % 2 ? Math.PI : 0);
    const px = x + Math.cos(ang) * R * 0.52, py = y + Math.sin(ang) * R * 0.42 * FLATTEN + R * 0.12;
    const face = Math.cos(ang) >= 0 ? 1 : -1;
    ctx.save?.();
    ctx.globalAlpha = Math.max(0, Math.min(1, level));
    // (WYL-16 roster, Q-W16R-6 a) the nation's own horse, rendered from the same model without its rider
    // (people/battlesheet.mjs; its shadow is in the render). Until that sheet is here, the canvas horse on a drawn shadow
    stood(ctx, px, py, () => {
      if (paintRiderlessHorse(ctx, px, py, s * HORSE_SPRITE, { faction: h.faction, face, shade: 0.6 })) return;
      // its shadow on the ground, then the horse standing upright on the tilted board
      ctx.fillStyle = 'rgba(13,11,8,0.3)'; ctx.beginPath(); ctx.ellipse?.(px, py, s * 0.36, s * 0.08, 0, 0, TAU); ctx.fill();
      riderlessHorse(ctx, px, py, s, { face, cloth: shade(FACTION_FILL[h.faction] ?? FACTION_DARK[h.faction] ?? '#8a8a80', -0.05) });
    });
    ctx.restore?.();
  });
}

/** Everything that lies or stands on the tile (the pass over the props, under the hosts). Returns how many tiles it touched. */
export function paintRemains(ctx, st, items) {
  let n = 0;
  const now = st.now;
  for (const { m, x, y, level, tile } of items) {
    let any = false;
    if (m.camp && layerShows('debris', m.shown, now)) { paintCamp(ctx, m, x, y, level); any = true; }
    if (m.walls && layerShows('walls', m.shown, now)) { paintWalls(ctx, m, x, y, level, tile, st); any = true; }
    if (layerShows('debris', m.shown, now)) { paintDebris(ctx, m, x, y, level, tile); any = true; }
    if (m.mounts.length && layerShows('mounts', m.shown, now)) { paintMounts(ctx, m, x, y, level); any = true; }
    if (any) n++;
  }
  return n;
}

/**
 * Put the aftermath on an engine and its bus: `battle` (a staged scene: its marks show when it ends), `aftermath`
 * (a scene the page built, staged or not: `{scene, world}`) and `bell` (the turn). Returns `{book, off()}`.
 * `globalThis.__wyllsAftermath` exposes the book for the demo's checks.
 */
export function installAftermath(fx, { bus } = {}) {
  const book = createAftermath();
  let timer = null;
  const wake = secs => {
    if (!globalThis.setTimeout) return;
    if (timer) globalThis.clearTimeout?.(timer);
    timer = globalThis.setTimeout(() => { timer = null; try { fx.map?.invalidate?.(); } catch { /* no map */ } }, Math.max(0, secs * 1000 + 30));
  };
  const now = () => { try { return fx.clock.now(); } catch { return 0; } };
  const offs = [];
  const on = (type, fn) => { if (bus?.on) offs.push(bus.on(type, p => { try { fn(p ?? {}); } catch (e) { globalThis.console?.warn?.('fx aftermath:', e); } })); };
  on('aftermath', p => { if (p.scene) { book.add(p.scene, { from: now(), world: p.world, turn: p.turn }); try { fx.map?.invalidate?.(); } catch { /* no map */ } } });
  on('battle', p => {
    const play = p.play;
    if (!play?.scene) return;
    // the marks appear once the staged battle has played (people/battle.mjs PHASE.end at its playback speed)
    const secs = PHASE.end / (play.speed > 0 ? play.speed : 1);
    for (const m of book.add(play.scene, { from: now() + secs, world: play.world, turn: play.turn })) if (!m.seen) m.staged = true;
    wake(secs);
  });
  on('bell', p => { book.bell(p.turn); });
  // (the page's turn as soon as it has one, before any toll: verify-pr576 F4)
  on('turn:known', p => { book.bell(p.turn); });
  const st0 = st => ({ ...st, now: book.now() });
  const shows = st => st.mode !== 'off';
  // (`book.painted`: what the last tile paint drew — the demo's checks read it)
  // (`ms`: the painters' own time over the frames painted, for the demo's frame-budget check)
  book.painted = { ground: 0, over: 0, tiles: 0, ms: 0, frames: 0 };
  const clockMs = () => globalThis.performance?.now?.() ?? 0;
  const timed = (key, fn) => (ctx, st) => {
    if (!shows(st) || !book.size) return (book.painted[key] = 0);
    const t0 = clockMs(), s = st0(st), n = fn(ctx, s, marksInView(book, s));
    book.painted.ms += clockMs() - t0;
    if (key === 'over') { book.painted.frames++; book.painted.tiles = st.tiles?.length ?? 0; }
    return (book.painted[key] = n);
  };
  offs.push(fx.onPaint('ground', timed('ground', paintScorch)));
  offs.push(fx.onPaint('over', timed('over', paintRemains)));
  try { globalThis.__wyllsAftermath = book; } catch { /* frozen global */ }
  return { book, off() { offs.forEach(f => f?.()); if (timer) globalThis.clearTimeout?.(timer); timer = null; } };
}
