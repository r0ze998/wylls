// How much may move (UX-DESIGN §8.5). One answer for the whole client:
//
//   motion() → 'full' | 'reduced' | 'off'
//
// It is the calmer of two things: the system's "reduce motion" setting (the
// media query) and the player's own choice "effects: full / reduced / off"
// (fui.mjs `effects`, shown under More → settings).
//
//   full     travel, particles, shake, camera moves.
//   reduced  nothing travels, shakes or scatters; a change of state shows at
//            once with a 200 ms opacity change. Numbers, verdicts and banners
//            still appear.
//   off      no decoration at all; numbers, verdicts and banners are shown
//            plainly (they are information, never only an animation).
//
// Sound is separate (fx/audio.mjs has its own mute).

export const MOTION_LEVELS = Object.freeze(['full', 'reduced', 'off']);
/** The opacity change that replaces movement in the reduced mode, in seconds. */
export const REDUCED_FADE = 0.2;

let prefSource = () => null;
let forced = null;

/** Where the player's setting is read from (`() => 'full' | 'reduced' | 'off' | null`); the app wires FS.ui.effects. */
export function setMotionSource(fn) { prefSource = typeof fn === 'function' ? fn : () => fn; }
/** Force a level (the demo switch's `&fxmotion=`); `null` lifts it. */
export function forceMotion(level) { forced = MOTION_LEVELS.includes(level) ? level : null; }

/** The system setting, read through a guarded matchMedia (false where there is none). */
export function systemReduced() {
  try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
}

/** The calmer of the player's setting and the system's: pure, for tests and for callers that hold both. */
export function resolveMotion(pref, reduce) {
  const p = MOTION_LEVELS.includes(pref) ? pref : 'full';
  if (p === 'off') return 'off';
  return reduce || p === 'reduced' ? 'reduced' : 'full';
}

/** The level in force now. */
export function motion() {
  if (forced) return forced;
  let pref = null;
  try { pref = prefSource(); } catch { pref = null; }
  return resolveMotion(pref, systemReduced());
}

/** True when things may travel, scatter and shake. */
export const fullMotion = () => motion() === 'full';

// The screen shake has its own switch (WYL-16, owner r0ze 2026-12-07: "allow turning shake off"), apart from the motion
// level: a player may keep every other effect and still not want the map to shake. It is read from the player's
// setting "Screen shake: on / off" (fui.mjs `shake`, More → settings); it can only take the shake away, never add it
// where the motion level forbids it (reduced / off, or the system's prefers-reduced-motion). Shake is the strongest
// juice and the first to tire a player (Jan Willem Nijman / Vlambeer, "The Art of Screenshake", INDIGO 2013: shake
// sells impact; Hicks et al. 2018 DiGRA "Good Game Feel": a developer's warning against "too much screenshake").
// (WYL-16 roster, owner 2026-12-07 Q-W16R-8 a: on by default at today's strength, with a weaker and an off setting, and
// always off under reduced motion) 'light' keeps every shake at SHAKE_LIGHT of its size (Shattered Pixel Dungeon and
// Mindustry offer a graded shake setting, WYL16-ROSTER §2; Eiserloh GDC 2016: amplitude is the dial, not the duration).
export const SHAKE_LEVELS = Object.freeze(['on', 'light', 'off']);
/** How much of each shake the weaker setting keeps. */
export const SHAKE_LIGHT = 0.45;
let shakeSource = () => null;
/** Where the player's shake setting is read from (`() => 'on' | 'light' | 'off' | null`); the app wires FS.ui.shake. */
export function setShakeSource(fn) { shakeSource = typeof fn === 'function' ? fn : () => fn; }
/** Pure: whether the world may shake for a motion level and a shake setting. */
export const resolveShake = (level, pref) => level === 'full' && pref !== 'off';
/** Whether the player lets the world shake (their setting alone; the motion level is checked apart). */
export function shakeWanted() {
  let pref = null;
  try { pref = shakeSource(); } catch { pref = null; }
  return pref !== 'off';
}
/** Pure: how much of a shake is kept for a motion level and a shake setting (1, SHAKE_LIGHT or 0). */
export const shakeScaleFor = (level, pref) => (!resolveShake(level, pref) ? 0 : pref === 'light' ? SHAKE_LIGHT : 1);
/** How much of a shake the player's setting keeps now (their setting alone; the motion level is checked apart). */
export function shakeScale() {
  let pref = null;
  try { pref = shakeSource(); } catch { pref = null; }
  return pref === 'off' ? 0 : pref === 'light' ? SHAKE_LIGHT : 1;
}
/** True when the world layer may shake now (full motion and the player's shake on); `level` defaults to the motion level now
 *  (fix-wyl16-stack: the one shake switch of #575 / #576 / #577 / #579 — #576 asks `shakeOn(level)`, #577 `shakeOn()`). */
export const shakeOn = (level = motion()) => resolveShake(level, shakeWanted() ? 'on' : 'off');
