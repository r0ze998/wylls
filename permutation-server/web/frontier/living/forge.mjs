// The living map's forge (workstream 07, living/): the fire and the smoke of the viewer's own workshops, drawn on the
// village's picture exactly where the map draws the forge (map/village.mjs workshopSpots).
//
// What it says is the workshop actor's state and nothing else (living/actors.mjs; living/workshop.mjs reads it from
// the Holding as the rules' next settle will find it):
//   full    the hearth is white-hot, sparks fly from its mouth, a tall column of smoke stands over the chimney
//   short   an input is dry and the workshops run at a share of full speed: a low fire, thin smoke with gaps in it
//   cold    no share at all: the hearth's door is dark, no smoke, no spark
// The map's own picture paints the hearth's door orange whatever the workshop does (the village's picture is kept as
// one bitmap); here the door is painted over, dark, when the workshop stands cold. With motion reduced the fire and
// the smoke stand still and say the same.
import { RADIUS } from '../../map.mjs';
import { villagePlace } from '../map/plates.mjs';
import { standing } from '../map/tilt.mjs';
import { workshopSpots } from '../map/village.mjs';

const TAU = Math.PI * 2;
/**
 * Where the forge stands while the living map is on (map/village.mjs setWorkshopPlace: the village's ground seen from
 * above, units of its picture's `u`): beside the pole of the village's standard, a little in front of it, so that
 * neither its hearth nor the mouth of its chimney is behind the banner.
 */
export const FORGE_PLACE = Object.freeze([1.3, -0.28]);
const hash01 = (n, k = 0) => { let h = (Math.imul(n | 0, 374761393) + Math.imul(k | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** A slow wobble in −1..1 (two sines out of step: enough for a flame, and the same at the same time). */
const wobble = (t, seed) => Math.sin(t * 6.1 + seed * 5.3) * 0.6 + Math.sin(t * 13.7 + seed * 2.1) * 0.4;

/**
 * How the forge shows by state: the fire's strength (0..1), how many sparks a blow of the hammer throws, the smoke's
 * puffs, how fast they rise, how high and how dense they stand (sizes in units of the village picture's `u`).
 * The forge itself is a small thing in its village's picture (a fifth of a hex across): its fire and its smoke are
 * drawn larger than life, so that the one thing they say — at work, short, cold — is read from the default view.
 */
export const FORGE = Object.freeze({
  full: Object.freeze({ fire: 1, sparks: 8, puffs: 10, pace: 0.14, rise: 1.5, drift: 0.6, r0: 0.07, r1: 0.26, dense: 0.95 }),
  short: Object.freeze({ fire: 0.42, sparks: 0, puffs: 3, pace: 0.08, rise: 0.9, drift: 0.4, r0: 0.055, r1: 0.19, dense: 0.7 }),
  cold: Object.freeze({ fire: 0, sparks: 0, puffs: 0, pace: 0, rise: 0, drift: 0, r0: 0, r1: 0, dense: 0 }),
});
/** The hammer's beat at full speed, blows a second. */
export const HAMMER_BEAT = 0.8;
/** The seed of a village tile's forge: its fire, its smoke and its hammer are the same for the same village (`{q, r}`). */
export const forgeSeed = u => ((u.q * 73 + u.r * 151) | 0) + 11;
/** Where in its beat the hammer of village tile `u`'s forge is at effects time `t` seconds: 0 is the blow (the sparks fly from it; living/sound.mjs strikes on it). */
export const hammerPhase = (t, u) => (t * HAMMER_BEAT + hash01(forgeSeed(u), 7)) % 1;
/** The look for an actor: a workshop short of an input burns lower the smaller its share (between `short` and almost `full`). */
export function forgeLook(actor) {
  const base = FORGE[actor?.state] ?? FORGE.cold;
  if (actor?.state !== 'short') return base;
  const k = Math.max(0, Math.min(1, (actor.bps ?? 0) / 10000));
  return { ...base, fire: 0.3 + 0.4 * k, puffs: Math.max(2, Math.round(2 + 4 * k)), pace: 0.07 + 0.05 * k, rise: 0.8 + 0.4 * k, dense: 0.62 + 0.24 * k };
}

/**
 * Where the forge of village tile `u` (map/sprites.mjs: `{x, y, q, r, tier, hero}`) is on the board, world px: the
 * village picture's own middle and size (`cx`, `cy`, `U`), the mouth of the chimney, the corners of the hearth's
 * door and its middle, the forge's foot. The picture is mirrored for every second village (its `variant`).
 */
export function forgeAt(u) {
  const pl = villagePlace(u), U = RADIUS * pl.scale, cx = u.x + pl.x, cy = u.y + pl.y, flip = ((u.q * 7 + u.r * 13) & 1) ? -1 : 1;
  const S = workshopSpots(u.tier ?? 0), at = ([x, y]) => ({ x: cx + flip * x * U, y: cy + y * U });
  const door = S.door.map(at);
  return { cx, cy, U, flip, chimney: at(S.chimney), door, mouth: { x: door.reduce((a, p) => a + p.x, 0) / 4, y: door.reduce((a, p) => a + p.y, 0) / 4 }, foot: at(S.foot) };
}

/**
 * Paint the forge of `actor` (kind 'workshop') at village tile `u`: `st` the effects engine's painter state
 * (`{t, mode}`), `standAt(x, y)` what the tilt asks of a picture there (the village's own picture stands on its
 * middle, and so does this). Returns `{fire, sparks, puffs}`: what was drawn.
 */
export function paintForge(ctx, st, actor, u, { standAt = () => null } = {}) {
  const at = forgeAt(u), look = forgeLook(actor), still = st.mode !== 'full';
  const seed = forgeSeed(u), t = still ? 3.3 : st.t;
  const out = { fire: look.fire > 0, sparks: 0, puffs: 0 };
  standing(ctx, standAt(at.cx, at.cy), at.cx, at.cy, () => {
    const U = at.U, m = at.mouth;
    ctx.save();
    if (!(look.fire > 0)) {
      // cold: the door is dark (the picture under it is lit whatever the workshop does)
      ctx.beginPath(); at.door.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
      ctx.fillStyle = '#2a2521'; ctx.fill();
      ctx.strokeStyle = 'rgba(16,12,8,.85)'; ctx.lineWidth = Math.max(0.009 * U, 0.4); ctx.stroke();
      ctx.restore();
      return;
    }
    // the hammer's beat: the fire jumps at each blow and sinks until the next (a low fire has no blows: it only flickers)
    const beat = still || !look.sparks ? 1 : hammerPhase(t, u), blow = still || !look.sparks ? 0 : Math.max(0, 1 - beat * 3.5);
    const flick = still ? 0.92 : 0.82 + 0.12 * wobble(t, seed) + 0.18 * blow, f = look.fire * flick;
    // the light the hearth throws on the ground before it, and round its mouth
    const px = m.x - at.flip * U * 0.05, py = m.y + U * 0.08, pr = U * 0.42;
    const pool = ctx.createRadialGradient?.(px, py, 0, px, py, pr);
    if (pool?.addColorStop) {
      pool.addColorStop(0, `rgba(255,176,76,${(0.5 * f).toFixed(3)})`); pool.addColorStop(0.45, `rgba(255,150,60,${(0.24 * f).toFixed(3)})`); pool.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.save(); ctx.translate(px, py); ctx.scale(1, 0.5); ctx.translate(-px, -py);
      ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill();
      ctx.restore();
    }
    const hr = U * (0.2 + 0.05 * blow), halo = ctx.createRadialGradient?.(m.x, m.y, 0, m.x, m.y, hr);
    if (halo?.addColorStop) {
      halo.addColorStop(0, `rgba(255,226,150,${Math.min(1, 0.9 * f).toFixed(3)})`); halo.addColorStop(0.4, `rgba(255,164,66,${(0.5 * f).toFixed(3)})`); halo.addColorStop(1, 'rgba(255,140,50,0)');
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(m.x, m.y, hr, 0, TAU); ctx.fill();
    }
    // the door itself: white-hot at full speed, a dull red when the fire is low
    ctx.beginPath(); at.door.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
    ctx.fillStyle = look.fire >= 0.9 ? `rgba(255,240,186,${Math.min(1, 0.6 + 0.4 * flick).toFixed(3)})` : `rgba(204,78,30,${(0.5 + 0.3 * flick).toFixed(3)})`;
    ctx.fill();
    // sparks at each blow of the hammer: out of the door, away from the forge's wall, up and then down
    if (!still) for (let i = 0; i < look.sparks; i++) {
      const k = beat * 1.25 - hash01(seed, i + 20) * 0.2;
      if (!(k > 0 && k < 1)) continue;
      const vx = 0.1 + hash01(seed, i + 40) * 0.34, vy = 0.34 + hash01(seed, i + 60) * 0.42;
      const x = m.x - at.flip * vx * k * U, y = m.y - (vy * k - 0.62 * k * k) * U, a = (1 - k) ** 1.2;
      ctx.fillStyle = `rgba(255,${Math.round(232 - 80 * k)},${Math.round(160 - 110 * k)},${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, Math.max(U * 0.02 * (1 - k * 0.5), 0.5), 0, TAU); ctx.fill();
      out.sparks++;
    }
    // the smoke over the chimney: each puff leaves the mouth small and lit from below, and stands pale as it rises,
    // with its own shade under it (so it reads as smoke on pale ground and on dark wood alike)
    const c = at.chimney;
    for (let i = 0; i < look.puffs; i++) {
      const k = (t * look.pace + i / look.puffs + hash01(seed, 2)) % 1;
      // (the wind is the board's own: every plume leans the way the banners fly, whichever way the picture is mirrored)
      const rise = k * U * look.rise, lean = k * k * U * look.drift + Math.sin(t * 0.5 + i * 3.1 + seed) * U * 0.03 * k;
      const r = U * (look.r0 + look.r1 * k), o = Math.sin(Math.min(1, k * 6) * Math.PI / 2) * (1 - k) ** 0.8 * look.dense;
      const x = c.x + lean, y = c.y - rise, warm = Math.max(0, 1 - k * 3.2) * look.fire;
      const mix = (a, b) => Math.round(a + (b - a) * warm);
      const sh = ctx.createRadialGradient?.(x + r * 0.12, y + r * 0.24, 0, x + r * 0.12, y + r * 0.24, r);
      if (sh?.addColorStop) { sh.addColorStop(0, `rgba(58,56,54,${(o * 0.5).toFixed(3)})`); sh.addColorStop(1, 'rgba(58,56,54,0)'); ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(x + r * 0.12, y + r * 0.24, r, 0, TAU); ctx.fill(); }
      const g = ctx.createRadialGradient?.(x - r * 0.1, y - r * 0.12, 0, x, y, r);
      if (g?.addColorStop) {
        g.addColorStop(0, `rgba(${mix(246, 255)},${mix(243, 206)},${mix(236, 150)},${o.toFixed(3)})`);
        g.addColorStop(0.55, `rgba(${mix(226, 240)},${mix(222, 170)},${mix(214, 110)},${(o * 0.78).toFixed(3)})`);
        g.addColorStop(1, 'rgba(206,202,194,0)');
        ctx.fillStyle = g;
      } else ctx.fillStyle = `rgba(232,228,220,${(o * 0.5).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      out.puffs++;
    }
    ctx.restore();
  });
  return out;
}
