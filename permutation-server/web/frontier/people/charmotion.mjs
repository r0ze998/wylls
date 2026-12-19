// char-motion, Phase 1 (owner r0ze 2026-12-11 00:16, inbox 2026-12-11-0016-r0ze-char-motion.md): procedural motion on
// the characters, no new art. Priority as the owner gave it: the leaders and the hosts (standing and marching) first,
// then the reactions — a victory, and the village's work: building (建築), training (訓練), farming (農場).
//
// DEMO ONLY, BEHIND ONE SWITCH (people/charmotion-hook.mjs: `?charmotion=on|off`, default CHAR_MOTION_DEMO_DEFAULT, on since 2026-12-18).
// This file is in the demo's LAZY chunk (demo/src/pathfx-lazy.mjs); the shared painters only ask the hook, which is
// null on every page that never installs this (local play, the devnet page, the demo with the switch off): there they
// draw exactly what they drew before.
//
// WHAT MOVES (amplitudes are shares of the figure's height `s`; periods in seconds on the effects clock):
//   standing host   breath 2.6 % up / 1.1 % across on a 2.6–3.6 s sine (was 1.6 / 0.7 %, 3.0–4.2 s); a WEIGHT SHIFT
//                   every 5–9 s (1.6 s: the step frame, a 2.2 % sway); a LOOK-AROUND every 9–15 s (0.9 s facing the
//                   other way: the sheet's own facing-left column, no new art). Riders keep their horse's shift.
//   marching host   STRIDE: a 4.5 % lift on top of the sheet's 2 % bob, a squash at each foot-plant (sx +3 %, sy −4 %),
//                   and a DUST PUFF behind the feet at every plant (0.5 s, 2–3 alive, earth colour, 42 %, ≤ 0.18 s across: Q-CM-3 a)
//   marching leader a dust puff at each plant of the walk clip (two a cycle)
//   standing leader a WEIGHT SHIFT (1.4 % sway with a 1.3° lean that follows it: overlapping action) on a 6.2 s sine,
//                   and a GLANCE every 10–14 s (a 2° lean forward for 1.2 s). Never mirrored (people/README.md).
//   victory         the winning side's hosts on the tile (and the viewer's leader within 2 hexes) HOP twice — an
//                   anticipation squash, a 32 % jump with a stretch, a landing squash and a puff — once the scene is over
//   training        a host forming up (the ghost of a Muster/Train, `tok.ghost`) DRILLS: a thrust (the sheet's lunge),
//                   a hold, a step back and a stamp with a puff, every 1.25 s
//   building        a builder beside each scaffold under way swings a hammer (0.8 s) and chips fly at each blow
//   farming         farmers hoe the village's fields that carry sheaves and a finished farm's tile (1.4 s, a soil
//                   puff at each stroke); at the viewer's own Harvest they hop and chaff rises for 2.2 s
//
// DETERMINISM: every pose is a pure function of the effects clock (`globalThis.__fxNow`: the demo switch's `&fxt=` and
// `__fx.seek()` pin a frame) and the figure's own phase (the token's hashed `phase`, a tile hash): no state per figure,
// the same picture for the same time on every run (the manner of map/villagelife.mjs and people/hoststage.mjs).
// REDUCED MOTION / Effects off: every function returns null (the painters' old path: the still figure) and the work
// painter draws nothing (fx/motion.mjs: the calmer of the system's prefers-reduced-motion and the player's setting).
// Cost: a few multiplications a figure and ≤ 3 ellipses per marching figure; no extra frames for the figures (the map
// already repaints figures every PEOPLE_FRAME_MS while any are on screen).
//
// Sources (the PR body lists what each gave): Disney's principles (Thomas & Johnston 1981: squash and stretch,
// anticipation, follow-through / overlapping action, secondary action), Wesnoth's rare random per-unit idles
// (src/units/animation_component.cpp), Hicks et al. 2018 DiGRA "Good Game Feel" (juice kept supplementary), WCAG 2.2
// SC 2.3.3 Animation from Interactions (motion can be turned off), and sakurai skill notes on motion readability.
import { RADIUS, FLATTEN } from '../../map.mjs';
import { motion } from '../fx/motion.mjs';
import { battleVerdict } from './battle.mjs';
import { setCharMotion } from './charmotion-hook.mjs';
import { scaffoldsOf } from '../map/villagework.mjs';
import { scaffoldAt } from '../map/plates.mjs';
import { setVillageLifeMotion } from '../map/villagelife.mjs';

const TAU = Math.PI * 2;
const frac = x => x - Math.floor(x);
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const fxT = () => { try { const t = globalThis.__fxNow?.(); if (Number.isFinite(t)) return t; } catch { /* the page's own time */ } return (globalThis.performance?.now?.() ?? Date.now()) / 1000; };
/** A seed (0..1) from a string or numbers: the same figure gets the same phase on every run. */
export function seedOf(...parts) {
  let h = 2166136261;
  for (const p of parts) { const s = String(p); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 0x2f; }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

// ------------------------------------------------------------------ the numbers (the design note: reports/char-motion.md)
export const CM_IDLE = Object.freeze({ period: [2.6, 3.6], up: 0.026, across: 0.011, shiftEvery: [5, 9], shiftHold: 1.6, sway: 0.022, lookEvery: [9, 15], lookHold: 0.9 });
export const CM_RIDER = Object.freeze({ breath: 0.7, horseEvery: 7, horseHold: 0.32, horseSway: 0.012 });
export const CM_STRIDE = Object.freeze({ lift: 0.045, squashX: 0.03, squashY: 0.04, stretchY: 0.02 });
// (the owner approved this dust, Q-CM-3 (a), 2026-12-11 00:58: ≤ 0.18 of the figure's height, earth tone, 42 %, 0.5 s)
export const CM_DUST = Object.freeze({ life: 0.5, r0: 0.05, r1: 0.18, back: 0.24, rise: 0.08, alpha: 0.42, color: [196, 172, 124] });
/** A larger, lighter dust shown to the owner beside the approved one (Q-CM-8); used only when a review asks for it (setDustPreset). */
export const CM_DUST_LARGE = Object.freeze({ life: 0.55, r0: 0.08, r1: 0.26, back: 0.3, rise: 0.1, alpha: 0.55, color: [214, 192, 146] });
let DUST = CM_DUST;
/** The dust in use: 'approved' (CM_DUST, the default) or 'large' (CM_DUST_LARGE, the Q-CM-8 review). */
export function setDustPreset(name) { DUST = name === 'large' ? CM_DUST_LARGE : CM_DUST; return DUST; }
export const CM_LEADER = Object.freeze({ period: 6.2, sway: 0.014, lean: 0.023, glanceEvery: [10, 14], glanceHold: 1.2, glanceLean: 0.035 });
export const CM_VICTORY = Object.freeze({ after: 0.4, hops: 2, hop: 0.7, crouch: 0.12, air: 0.38, height: 0.32, secs: 1.5, near: 2 });
export const CM_DRILL = Object.freeze({ cycle: 1.25, thrust: 0.18, hold: 0.42, back: 0.75, lunge: 0.9, stamp: 0.4 });
export const CM_WORK = Object.freeze({ height: 0.3, hammer: 0.8, strike: 0.55, chips: 3, chipLife: 0.35, hoe: 1.4, cheer: 2.2, minR: 30, frameMs: 70, max: 10 });

// ------------------------------------------------------------------ pure poses
const NONE = null;
/** The calm-or-full gate: only full motion moves (null = the painter's old path). */
const full = level => (level ?? motion()) === 'full';

/**
 * A standing host at time `T`: `{idle: {sx, sy, dx, frame}, face}` (the face to draw: the token's own, or the other way
 * for a look-around). `ph` the figure's phase 0..1, `face` its facing (±1), `kind` the unit kind.
 */
export function idlePose(T, ph = 0, face = 1, kind = 'spearman') {
  const I = CM_IDLE, rider = kind === 'horseman' || kind === 'knight';
  const period = I.period[0] + (I.period[1] - I.period[0]) * frac(ph * 7.31);
  const b = 0.5 - 0.5 * Math.cos(frac(T / period + ph) * TAU), k = rider ? CM_RIDER.breath : 1;
  let sy = 1 + I.up * k * b, sx = 1 - I.across * k * b, dx = 0, frame = 0, f = face;
  // a weight shift: once per window (its length and its start by the phase), the step frame and a sway
  const win = I.shiftEvery[0] + (I.shiftEvery[1] - I.shiftEvery[0]) * frac(ph * 3.17), u = frac(T / win + ph * 1.9) * win;
  // (verify-pr704: a look-around is whole — 0.9 s on its own 9–15 s beat, the owner's Q-CM-4 (a) — and a weight shift whose
  //  window meets one is left out whole: one thing at a time, and neither is cut short to a flicker of the mirrored sheet)
  const lw = I.lookEvery[0] + (I.lookEvery[1] - I.lookEvery[0]) * frac(ph * 5.29), lu = frac(T / lw + ph * 2.71) * lw;
  const meets = lu < u + I.lookHold || lw - lu < I.shiftHold - u;
  if (u < I.shiftHold && !meets) { const e = Math.sin((u / I.shiftHold) * Math.PI); dx = I.sway * e * (frac(ph * 11.3) < 0.5 ? -1 : 1); if (e > 0.35) frame = 1; }
  if (rider) {
    const hw = CM_RIDER.horseEvery * (0.5 + frac(ph * 3.17)), hu = frac(T / hw + ph * 1.9) * hw;
    if (hu < CM_RIDER.horseHold) { frame = 1; dx += CM_RIDER.horseSway * Math.sin((hu / CM_RIDER.horseHold) * Math.PI); }
  }
  // a look-around: the other way for a moment (never while it shifts its weight: one thing at a time)
  if (lu < I.lookHold) f = -face;
  return { idle: { sx, sy, dx, frame }, face: f };
}

/**
 * A marching figure at time `T`: `{step, lift, idle: {sx, sy, dx, frame: 0}}`. `step` 0..1 drives the sheet's step
 * frames (A at < 0.5, B after); a foot is planted at 0 and 0.5. `pace` cycles a second, `ph` the figure's phase.
 */
export function stridePose(T, pace = 1.9, ph = 0) {
  const step = frac(T * pace + ph), up = Math.abs(Math.sin(step * TAU)), plant = (1 - up) ** 3, S = CM_STRIDE;
  return { step, lift: S.lift * up, idle: { sx: 1 + S.squashX * plant, sy: 1 - S.squashY * plant + S.stretchY * up, dx: 0, frame: 0 } };
}

/**
 * The dust puffs of a walker at time `T`: `[{k, side}]` for the plants still raising dust (k 0..1 its age over the
 * puff's life, side ±1 which foot). Plants come every 1 / (2 pace) s.
 */
export function dustPuffs(T, pace = 1.9, ph = 0, life = DUST.life) {
  const every = 1 / (2 * pace), n = (T + ph / pace) / every, out = [];
  for (let j = 0; j < 4; j++) {
    const idx = Math.floor(n) - j, age = (n - Math.floor(n) + j) * every;
    if (age >= life) break;
    out.push({ k: age / life, side: idx & 1 ? 1 : -1, idx });
  }
  return out;
}

/**
 * The dust of a walker whose clip is at `step` (0..1 of a cycle, planted at 0 and 0.5) and steps `pace` cycles a second:
 * the same puffs as dustPuffs, read from the step alone (a set piece's column, a character's walk clip).
 */
export function dustAtStep(step, pace = 2, life = DUST.life) {
  if (!Number.isFinite(step) || !(pace > 0)) return [];
  const half = frac(step) * 2, every = 1 / (2 * pace), out = [];
  for (let j = 0; j < 4; j++) { const age = (frac(half) + j) * every; if (age >= life) break; out.push({ k: age / life, side: (Math.floor(half) + j) & 1 ? -1 : 1 }); }
  return out;
}

/** Paint the puffs at the feet (x, y) of a figure `s` tall facing `face`: behind it, drifting back and up, fading. */
export function paintDust(ctx, x, y, s, puffs, face = 1, alpha = 1) {
  if (!puffs?.length || !ctx?.ellipse) return 0;
  const D = DUST, [r, g, b] = D.color;
  for (const p of puffs) {
    const k = p.k, e = 1 - (1 - k) * (1 - k), rad = s * (D.r0 + (D.r1 - D.r0) * e);
    const px = x - face * s * (0.06 + D.back * e) + p.side * s * 0.05, py = y - s * 0.02 - s * D.rise * e;
    ctx.fillStyle = `rgba(${r},${g},${b},${(D.alpha * (1 - k) ** 1.5 * alpha).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(px, py, rad, rad * 0.62, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(px - face * rad * 0.7, py + rad * 0.15, rad * 0.62, rad * 0.4, 0, 0, TAU); ctx.fill();
  }
  return puffs.length;
}

/**
 * A victory hop `u` seconds after it began: `{lift, sx, sy, landed}` or null when over. Two hops: a crouch
 * (anticipation), the jump with a stretch, the landing squash (follow-through).
 */
export function victoryPose(u) {
  const V = CM_VICTORY;
  if (!(u >= 0) || u >= V.hops * V.hop) return NONE;
  const h = u % V.hop;
  if (h < V.crouch) { const e = Math.sin((h / V.crouch) * Math.PI * 0.5); return { lift: 0, sx: 1 + 0.06 * e, sy: 1 - 0.1 * e, landed: false }; }
  if (h < V.crouch + V.air) { const a = (h - V.crouch) / V.air, st = 1 - Math.abs(a - 0.5) * 2; return { lift: V.height * Math.sin(a * Math.PI), sx: 1 - 0.04 * st, sy: 1 + 0.08 * st, landed: false }; }
  const l = (h - V.crouch - V.air) / (V.hop - V.crouch - V.air), e = 1 - l;
  return { lift: 0, sx: 1 + 0.05 * e, sy: 1 - 0.07 * e, landed: true, since: (h - V.crouch - V.air) };
}

/** A host drilling (training) at time `T`: `{lunge, idle: {sx, sy, dx, frame}, stamp}` (`stamp` the age of the last stamp, s, or null). */
export function drillPose(T, ph = 0) {
  const D = CM_DRILL, u = frac(T / D.cycle + ph);
  let lunge = 0;
  if (u < D.thrust) lunge = D.lunge * (1 - (1 - u / D.thrust) ** 3);
  else if (u < D.hold) lunge = D.lunge;
  else if (u < D.back) { const a = (u - D.hold) / (D.back - D.hold); lunge = D.lunge * (1 - a * a * (3 - 2 * a)); }
  const stampAge = u >= D.back ? (u - D.back) * D.cycle : null;
  return { lunge, idle: { sx: 1 + 0.02 * (lunge / D.lunge), sy: 1 - 0.03 * (lunge / D.lunge), dx: 0, frame: lunge > 0.2 ? 1 : 0 }, stamp: stampAge !== null && stampAge < D.stamp ? stampAge : null };
}

/** A standing leader at time `T`: `{dx, lean}` (dx a share of the figure's height; lean radians about its feet). */
export function leaderPose(T, ph = 0) {
  const L = CM_LEADER, a = (T / L.period + ph) * TAU;
  let lean = L.lean * Math.sin(a + 0.6);
  const gw = L.glanceEvery[0] + (L.glanceEvery[1] - L.glanceEvery[0]) * frac(ph * 4.7), gu = frac(T / gw + ph * 3.3) * gw;
  if (gu < L.glanceHold) lean += L.glanceLean * Math.sin((gu / L.glanceHold) * Math.PI);
  return { dx: L.sway * Math.sin(a), lean };
}

// ------------------------------------------------------------------ victories (from the bus: what the page reports)
const victories = [];   // {p, q, tile, faction, at}
/** Note a victory at a tile for `faction`, beginning at `at` (effects clock). */
export function noteVictory(v) {
  if (![v?.p, v?.q, v?.tile].every(Number.isInteger)) return;
  const at = Number.isFinite(v.at) ? v.at : fxT();
  for (let i = victories.length - 1; i >= 0; i--) if (at - victories[i].at > 30 || victories[i].at - at > 60) victories.splice(i, 1);
  victories.push({ p: v.p, q: v.q, tile: v.tile, faction: Number.isInteger(v.faction) ? v.faction : null, at });
}
/** The victory a figure of `faction` on tile (p, q, tile) is in at `T`: seconds since it began, or null. */
export function victoryAge(p, q, tile, faction, T) {
  for (const v of victories) { const u = T - v.at; if (u >= 0 && u < CM_VICTORY.secs && v.p === p && v.q === q && v.tile === tile && (v.faction === null || v.faction === faction)) return u; }
  return null;
}
export const clearVictories = () => { victories.length = 0; };
export const victoriesNow = () => victories.map(v => ({ ...v }));

// ------------------------------------------------------------------ what the hook hands the painters
const stat = { hosts: 0, marchers: 0, puffs: 0, leaders: 0, victories: 0, drills: 0, builders: 0, farmers: 0, home: false, scaffolds: 0, ms: 0, frames: 0 };
let enabled = true;

/** The pose of a board token (people/units.mjs paintToken), or null (the old path). */
function hostOf(tok, level = null) {
  if (!enabled || !tok || !full(level)) return NONE;
  const T = fxT(), ph = frac(tok.phase ?? 0), face = tok.face ?? 1;
  if (tok.lunge) return NONE;   // a fight's own lunge
  if (tok.walking) { const s = stridePose(T, 1.6, ph); stat.marchers++; return { ...s, face, puffs: dustPuffs(T, 1.6, ph) }; }
  const vu = victoryAge(tok.p, tok.q, tok.tile, tok.faction, T);
  if (vu !== null) { const v = victoryPose(vu - CM_VICTORY.after); stat.victories++; if (v) return { idle: { sx: v.sx, sy: v.sy, dx: 0, dy: v.lift, frame: v.landed ? 0 : 1 }, face, lift: 0, puffs: v.landed && v.since < DUST.life ? [{ k: v.since / DUST.life, side: 1 }, { k: v.since / DUST.life, side: -1 }] : null }; }
  if (tok.ghost) { const d = drillPose(T, ph); stat.drills++; return { idle: d.idle, face, lunge: d.lunge, puffs: d.stamp !== null ? [{ k: d.stamp / CM_DRILL.stamp, side: 1 }] : null }; }
  stat.hosts++;
  return idlePose(T, ph, face, tok.kind);
}
/** A marching figure of the viewer's own column (map/marcher.mjs): `{step, lift, idle, puffs}` or null. */
function marchOf(spot, pace, level = null) {
  if (!enabled || !spot || !full(level)) return NONE;
  const T = fxT(), ph = frac((spot.i ?? 0) * 0.37);
  stat.marchers++;
  return { ...stridePose(T, pace, ph), puffs: dustPuffs(T, pace, ph) };
}
/** The dust of a marching leader at its clock second `t` (the walk clip, `pace` cycles a second, plants at shares 0 and 0.5). */
function leadDust(t, pace, level = null) {
  if (!enabled || !full(level) || !Number.isFinite(t)) return NONE;
  stat.marchers++;
  return dustPuffs(t, pace, 0);
}
/** A walking figure whose own clip is at `step` (fx/pieces.mjs columns, a character's walk): `{lift, idle, puffs}` or null. */
function walkOf(step, pace = 2, level = null) {
  if (!enabled || !full(level) || !Number.isFinite(step)) return NONE;
  stat.marchers++;
  const up = Math.abs(Math.sin(frac(step) * TAU)), plant = (1 - up) ** 3, S = CM_STRIDE;
  return { lift: S.lift * up, idle: { sx: 1 + S.squashX * plant, sy: 1 - S.squashY * plant + S.stretchY * up, dx: 0, frame: 0 }, puffs: dustAtStep(step, pace) };
}
/** A battle scene's winners cheering `u` seconds after the losses are told (people/battle.mjs): two staggered hops, or null. */
function cheerOf(u, ph = 0, level = null) {
  if (!enabled || !full(level)) return NONE;
  const v = victoryPose(u - frac(ph) * 0.12);
  if (v) stat.cheers = (stat.cheers ?? 0) + 1;
  return v ? { lift: v.lift * 0.7, sx: v.sx, sy: v.sy } : NONE;
}
/** A caravan's cart jolting along its glide (demo/src/economyfx.mjs): px to lift its marker at glide share `k`, 0 when off. */
function cartBumpOf(k, id = '', level = null) {
  if (!enabled || !full(level) || !(k >= 0 && k < 1)) return 0;
  return Math.abs(Math.sin((k * 9 + seedOf('cart', id)) * Math.PI)) * 1.6;
}
/** A standing leader (people/onboard.mjs paintCharacter): `{dx, lean, lift, sx, sy}` or null. */
function leaderOf(c, tok, level = null) {
  if (!enabled || !c || !full(level)) return NONE;
  const T = fxT(), ph = seedOf('leader', c.id ?? c.key ?? '');
  stat.leaders++;
  const pose = leaderPose(T, ph);
  // (a victory on the tile of the host it leads, or within CM_VICTORY.near hexes of where it stands: it hops with them)
  if (c.own) {
    const at = c.place && Number.isInteger(c.place.tile) ? victoryAge(c.place.p, c.place.q, c.place.tile, null, T) : null;
    const u = at ?? nearVictory(tok, T);
    if (u !== null) { const v = victoryPose(u - CM_VICTORY.after); if (v) return { ...pose, lift: v.lift, sx: v.sx, sy: v.sy }; }
  }
  return { ...pose, lift: 0, sx: 1, sy: 1 };
}
let hexOf = null;   // (p, q, tile) → world {x, y} (the page's fgeo/map, wired by install)
function nearVictory(tok, T) {
  if (!hexOf || !tok) return null;
  for (const v of victories) {
    const u = T - v.at; if (!(u >= 0 && u < CM_VICTORY.secs)) continue;
    const w = hexOf(v.p, v.q, v.tile); if (!w) continue;
    if (Math.hypot(w.x - tok.x, (w.y - tok.y) / FLATTEN) <= RADIUS * Math.sqrt(3) * CM_VICTORY.near) return u;
  }
  return null;
}

/** The hook's object (people/charmotion-hook.mjs setCharMotion). */
export const charMotionApi = Object.freeze({ roads: (level = null) => enabled && full(level), cheer: cheerOf, cartBump: cartBumpOf, host: hostOf, march: marchOf, walk: walkOf, leadDust, leader: leaderOf, paintDust, stats: () => ({ ...stat }) });

// ------------------------------------------------------------------ the village at work (an 'over' painter)
const SKIN = '#f0cfa4', DARK = 'rgba(34,24,16,0.9)', SHADOW = 'rgba(20,16,10,0.28)', CLOTH = ['#c4573a', '#6f8f45', '#d9a43c', '#8a5a3c'];
/** A worker at (x, y) (feet), `h` tall, facing `face`; `bend` 0..1 (stooped), `arm` angle (rad, 0 = level ahead, + up), `tool` 'hammer' | 'hoe' | null, `lift` its feet off the ground. */
export function paintWorker(ctx, x, y, h, { face = 1, cloth = CLOTH[0], bend = 0, arm = 0, tool = null, lift = 0 } = {}) {
  const w = h * 0.42, o = Math.max(0.5, h * 0.09), y0 = y - lift, hh = h * (1 - 0.18 * bend), lean = face * w * 0.5 * bend;
  ctx.fillStyle = SHADOW; ctx.fillRect(x - w * 0.8, y - h * 0.06, w * 1.6, h * 0.14);
  ctx.fillStyle = DARK; ctx.fillRect(x - w / 2 - o + lean * 0.5, y0 - hh - o, w + 2 * o, hh + o);
  ctx.fillStyle = '#4a3a2a'; ctx.fillRect(x - w * 0.42, y0 - hh * 0.36, w * 0.34, hh * 0.36); ctx.fillRect(x + w * 0.08, y0 - hh * 0.36, w * 0.34, hh * 0.36);
  ctx.fillStyle = cloth; ctx.fillRect(x - w / 2 + lean * 0.5, y0 - hh * 0.74, w, hh * 0.42);
  ctx.fillStyle = SKIN; ctx.fillRect(x - w * 0.36 + lean, y0 - hh, w * 0.72, hh * 0.26);
  if (!tool) return;
  // the arm and its tool from the shoulder
  const sx = x + lean * 0.7 + face * w * 0.3, sy = y0 - hh * 0.66, len = h * (tool === 'hoe' ? 0.62 : 0.5);
  const ex = sx + face * Math.cos(arm) * len, ey = sy - Math.sin(arm) * len;
  ctx.strokeStyle = DARK; ctx.lineWidth = Math.max(1, h * 0.12); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.strokeStyle = '#a07a4a'; ctx.lineWidth = Math.max(0.6, h * 0.06); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.fillStyle = tool === 'hoe' ? '#9aa0a4' : '#5c5f63';
  const hw = h * (tool === 'hoe' ? 0.16 : 0.14), hh2 = h * 0.08;
  ctx.fillRect(ex - hw / 2, ey - hh2 / 2, hw, hh2);
}

/** A builder's swing at time `T`: `{arm, struck}` (`struck` seconds since the last blow, or null). */
export function hammerPose(T, ph = 0) {
  const W = CM_WORK, u = frac(T / W.hammer + ph);
  let arm;
  if (u < W.strike) arm = -0.3 + 1.9 * Math.sin((u / W.strike) * Math.PI * 0.5);
  else if (u < W.strike + 0.1) arm = 1.6 - 2.3 * ((u - W.strike) / 0.1);
  else arm = -0.7 + 0.4 * ((u - W.strike - 0.1) / (1 - W.strike - 0.1));
  const since = (u >= W.strike + 0.1 ? u - W.strike - 0.1 : u + 1 - W.strike - 0.1) * W.hammer;
  return { arm, struck: since < W.chipLife ? since : null };
}
/** A farmer's stroke at time `T`: `{bend, arm, stroke}` (`stroke` seconds since the hoe bit, or null). */
export function hoePose(T, ph = 0) {
  const u = frac(T / CM_WORK.hoe + ph), down = u < 0.35 ? u / 0.35 : u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
  const e = down * down * (3 - 2 * down), since = u >= 0.35 ? (u - 0.35) * CM_WORK.hoe : null;
  return { bend: 0.25 + 0.55 * e, arm: 1.1 - 1.9 * e, stroke: since !== null && since < 0.4 ? since : null };
}

/**
 * The village's work of this frame. `st`: fx.onPaint's state (`t`, `zoom`, `px`, `tiles`, `mode`, `view`, `size`) plus
 * `work` (the board's record of the viewer's active village: map/board.mjs, `{p, q, tile, plots, queue}`), `chainNow`,
 * `fields` (the world points of its fields that carry sheaves: map/sprites.mjs art.fields.spots), `harvestAt` (effects
 * second of the viewer's last Harvest). Returns how many workers it drew.
 */
export function paintVillageWork(ctx, st) {
  stat.builders = 0; stat.farmers = 0;
  if (!enabled || st.mode !== 'full' || !(st.zoom * RADIUS >= CM_WORK.minR)) return 0;
  const T = st.t ?? fxT(), tiles = st.tiles ?? [], work = st.work ?? null, now = Number(st.chainNow ?? 0), R = RADIUS;
  // (a worker is a little taller than village life's villagers, 0.22 R: it is the one doing the work the owner asked to see)
  const H = Math.max(8 * (st.px ?? 1), CM_WORK.height * R);
  const vw = st.view && st.size ? { x: st.view.x, y: st.view.y, hw: st.size.width / (2 * st.zoom) + R * 2, hh: st.size.height / (2 * st.zoom) + R * 2 } : null;
  const inView = (x, y) => !vw || (Math.abs(x - vw.x) < vw.hw && Math.abs(y - vw.y) < vw.hh);
  const byId = new Map();
  let home = null;
  for (const t of tiles) {
    if (t?.p === undefined) continue;
    byId.set(`${t.p},${t.pq},${t.idx}`, t);
    if (work && t.p === work.p && t.pq === work.q && t.idx === work.tile && t.hero) home = t;
  }
  let n = 0;
  const cheer = Number.isFinite(st.harvestAt) ? T - st.harvestAt : null, cheering = cheer !== null && cheer >= 0 && cheer < CM_WORK.cheer;
  const builder = (x, y, seed) => {
    if (n >= CM_WORK.max || !inView(x, y)) return;
    const ph = seedOf('build', seed), hp = hammerPose(T, ph), face = -1, bx = x + R * 0.36, by = y + R * 0.05;
    paintWorker(ctx, bx, by, H, { face, cloth: CLOTH[Math.floor(ph * 4) % 4], arm: hp.arm, tool: 'hammer', bend: hp.struck !== null && hp.struck < 0.1 ? 0.2 : 0 });
    if (hp.struck !== null) {
      const k = hp.struck / CM_WORK.chipLife, ix = bx - H * 0.62, iy = by - H * 0.62;
      ctx.fillStyle = `rgba(200,154,90,${(0.95 * (1 - k)).toFixed(3)})`;
      for (let i = 0; i < CM_WORK.chips; i++) { const a = -0.4 - i * 0.55 - seedOf(seed, i) * 0.3, v = H * (0.55 + 0.35 * i / CM_WORK.chips); ctx.fillRect(ix + Math.cos(a) * v * k * face * -1, iy - Math.sin(-a) * v * k + H * 0.9 * k * k, H * 0.1, H * 0.1); }
    }
    n++; stat.builders++;
  };
  const farmer = (x, y, seed, face) => {
    if (n >= CM_WORK.max || !inView(x, y)) return;
    const ph = seedOf('farm', seed);
    if (cheering) {
      const v = victoryPose((cheer + ph * 0.3) % (CM_VICTORY.hop * 2));
      paintWorker(ctx, x, y, H, { face, cloth: CLOTH[1 + (Math.floor(ph * 3) % 3)], arm: 1.4, tool: null, lift: (v?.lift ?? 0) * H * 0.8 });
      const k = clamp01(cheer / CM_WORK.cheer);
      ctx.fillStyle = `rgba(236,206,120,${(0.9 * (1 - k)).toFixed(3)})`;
      for (let i = 0; i < 5; i++) { const s = seedOf(seed, 'chaff', i); ctx.fillRect(x + (s - 0.5) * H * 1.6, y - H * (0.6 + 1.6 * frac(k * 1.4 + s)), H * 0.09, H * 0.09); }
    } else {
      const hp = hoePose(T, ph);
      paintWorker(ctx, x, y, H, { face, cloth: CLOTH[1 + (Math.floor(ph * 3) % 3)], bend: hp.bend, arm: hp.arm, tool: 'hoe' });
      if (hp.stroke !== null) { const k = hp.stroke / 0.4; ctx.fillStyle = `rgba(120,92,60,${(0.5 * (1 - k)).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(x + face * H * 0.75, y - H * 0.05 - H * 0.2 * k, H * (0.12 + 0.2 * k), H * (0.08 + 0.1 * k), 0, 0, TAU); ctx.fill(); }
    }
    n++; stat.farmers++;
  };
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  // BUILDING: a builder at each building plot whose first copy is under way, and at the village's own scaffold
  for (const x of Array.isArray(work?.plots) ? work.plots : []) {
    const t = byId.get(`${x?.p},${x?.q},${x?.tile}`);
    if (!t || t.cloud) continue;
    const copies = (x.copies ?? []).map(Number), going = copies.some(d => d > now);
    if (going) builder(t.x, t.y, `${t.q},${t.r}`);
    // FARMING: a finished farm's tile has two farmers
    if (x.item === 0 && copies.some(d => d <= now)) { farmer(t.x - R * 0.3, t.y + R * 0.18, `${t.q},${t.r},a`, 1); farmer(t.x + R * 0.28, t.y + R * 0.26, `${t.q},${t.r},b`, -1); }
  }
  // (the village's own scaffold: the first item of its queue, unless that building goes up on a plot of its own — as map/sprites.mjs)
  stat.home = !!home; stat.scaffolds = 0;
  if (home) {
    const onPlot = d => (work.plots ?? []).some(x => !(x.p === work.p && x.q === work.q && x.tile === work.tile) && (x.copies ?? []).some(c => Number(c) === Number(d)));
    for (const c of scaffoldsOf(work, now)) if ((stat.scaffolds++, true) && !c.queued && !(c.kind === 'build' && onPlot(c.doneAt))) { const a = scaffoldAt(home, c); builder(a.x, a.y, `s${c.slot}`); }
  }
  // FARMING: the fields of the viewer's village that carry sheaves (one farmer a field, at most two)
  for (const [i, f] of (Array.isArray(st.fields) ? st.fields : []).slice(0, 2).entries()) farmer(f.x + R * 0.12, f.y + R * 0.05, `f${i}`, i % 2 ? -1 : 1);
  ctx.restore();
  return n;
}

// ------------------------------------------------------------------ the page's markers (travelers: demo/src/travelhud.mjs)
/** The travelers' markers step while they walk and breathe while they stand; only under html[data-charmotion="full"]. */
export const CM_CSS = `
html[data-charmotion="full"] .demo-trav[data-cm-walk="1"]{animation:cm-trav-step .46s ease-in-out infinite alternate;transform-origin:50% 100%;will-change:transform}
html[data-charmotion="full"] .demo-trav[data-cm-walk="0"]{animation:cm-trav-idle 3.2s ease-in-out infinite;transform-origin:50% 100%;will-change:transform}
@keyframes cm-trav-step{from{transform:translate(-50%,-100%) rotate(-4deg)}to{transform:translate(-50%,-100%) translateY(-2.5px) rotate(4deg)}}
@keyframes cm-trav-idle{0%,100%{transform:translate(-50%,-100%) scale(1,1)}50%{transform:translate(-50%,-100%) scale(.985,1.035)}}
@media (prefers-reduced-motion: reduce){html[data-charmotion] .demo-trav{animation:none!important;will-change:auto}}
`;
/** Mark the page's root while the motion is on and full (the CSS above applies only then). Pure but for the element. */
export function markRoot(doc, on) {
  const el = doc?.documentElement; if (!el?.setAttribute) return;
  if (on) { if (el.getAttribute('data-charmotion') !== 'full') el.setAttribute('data-charmotion', 'full'); }
  else if (el.hasAttribute?.('data-charmotion')) el.removeAttribute('data-charmotion');
}

// ------------------------------------------------------------------ install (the demo's lazy chunk)
/**
 * Put the motion on: the hook for the painters, a listener for victories and harvests on the bus, and the work painter
 * on the effects engine. `opts`: `bus` (fx/bus.mjs), `work()` the board's record of the viewer's village, `chainNow()`,
 * `fields()`, `viewer()` the viewer's nation, `hexOf(p, q, tile)` → world point. Returns
 * `{off(), enable(on), stats()}`.
 */
export function installCharMotion(fx, { bus = null, work = () => null, chainNow = () => 0, fields = () => null, viewer = () => null, hexOf: hex = null, joined = null, now = () => globalThis.performance?.now?.() ?? Date.now() } = {}) {
  enabled = true;
  hexOf = typeof hex === 'function' ? hex : null;
  setCharMotion(charMotionApi);
  // (the travelers' CSS is an infinite animation: it waits until a nation is chosen. Before that the nation sheet is up
  //  and the animation dropped a phone's resting frame rate enough to miss the idle-layout budget. Canvas figures still move.)
  const playing = () => { try { return typeof joined === 'function' ? joined() !== false : true; } catch { return true; } };
  const cssOn = mode => enabled && (mode ? mode === 'full' : full()) && playing();
  // (village life's villagers and carts, map/villagelife.mjs: on with the motion, behind its own ?villagelife=on too)
  setVillageLifeMotion(() => enabled);
  const read = f => { try { return f(); } catch { return null; } };
  const offs = [];
  let harvestAt = null;
  if (bus?.on) {
    // a battle the viewer's nation wins: its hosts on the tile hop once the scene is over (its length: the scene's own)
    offs.push(bus.on('battle', p => {
      const sc = p?.play?.scene; if (!sc) return;
      const v = battleVerdict(sc), me = Number.isInteger(p.viewerFaction) ? p.viewerFaction : read(viewer);
      if (!['taken', 'cleared', 'held'].includes(v.kind) || v.winner === null || v.winner !== me || !Number.isInteger(v.tile)) return;
      const secs = Number(p.play?.secs ?? p.play?.dur ?? p.secs ?? 7.6);
      noteVictory({ p: sc.p, q: sc.q, tile: v.tile, faction: v.winner, at: fxT() + (Number.isFinite(secs) ? secs : 7.6) });
    }));
    // a village or a camp the viewer took (the map's moment), the viewer's Harvest
    offs.push(bus.on('moment', m => {
      if (!m) return;
      if ((m.kind === 'village' && m.taken) || (m.kind === 'camp' && m.own)) noteVictory({ p: m.p, q: m.q, tile: m.tile, faction: read(viewer), at: fxT() });
      if (m.kind === 'harvest' && m.own) harvestAt = fxT() + 0.45;
    }));
  }
  let timer = null, last = 0;
  const again = st => {
    last = now();
    if (st.mode !== 'full' || timer || !globalThis.setTimeout) return;
    const wake = () => { timer = null; const quiet = now() - last; if (quiet >= CM_WORK.frameMs - 8) st.invalidate?.(); else timer = globalThis.setTimeout(wake, CM_WORK.frameMs - quiet); };
    timer = globalThis.setTimeout(wake, CM_WORK.frameMs);
  };
  const doc = globalThis.document ?? null;
  if (doc?.createElement && !doc.getElementById?.('cm-style')) { const el = doc.createElement('style'); el.id = 'cm-style'; el.textContent = CM_CSS; doc.head?.appendChild(el); }
  markRoot(doc, cssOn());
  const offPaint = fx?.onPaint ? fx.onPaint('over', (ctx, st) => {
    markRoot(doc, cssOn(st.mode));
    const t0 = now();
    const n = paintVillageWork(ctx, { ...st, work: read(work), chainNow: read(chainNow), fields: read(fields), harvestAt });
    stat.ms = stat.ms * 0.85 + (now() - t0) * 0.15; stat.frames++;
    if (n) again(st);
    return n;
  }) : () => {};
  return {
    off() { offPaint(); for (const o of offs) try { o?.(); } catch { /* gone */ } if (timer) globalThis.clearTimeout?.(timer); timer = null; setCharMotion(null); setVillageLifeMotion(null); clearVictories(); markRoot(doc, false); doc?.getElementById?.('cm-style')?.remove?.(); },
    enable(b) { enabled = !!b; setCharMotion(enabled ? charMotionApi : null); markRoot(doc, cssOn()); },
    stats: () => ({ ...stat, on: enabled }),
    victory: noteVictory,
    harvest(at = fxT()) { harvestAt = at; },
    // (verify-pr704: no dust preset on the page's handle — the larger Q-CM-8 dust is reached only by a review tool that imports setDustPreset)
  };
}
