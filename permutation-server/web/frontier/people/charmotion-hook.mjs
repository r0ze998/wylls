// char-motion (owner r0ze 2026-12-11 00:16, Phase 1): the ONE switch of the characters' procedural motion, and the hook
// the shared painters read. The painters (people/units.mjs paintToken, map/marcher.mjs paintMarcher, people/onboard.mjs
// paintCharacter) are the same for the walletless demo, local play and the devnet page; they ask `charMotion()` and get
// null unless a page has installed the motion (people/charmotion.mjs, a LAZY chunk of the demo only: demo/src/page-app.mjs
// → pathfx-lazy.mjs). Null = the painters take exactly the path they took before this switch existed (pixel-identical).
//
//   ?charmotion=on | 1    the demo installs it
//   ?charmotion=off | 0   the demo does not
//   neither               CHAR_MOTION_DEMO_DEFAULT (off until the owner has looked: Q-CM-1)
//
// Local play and the devnet page never install it (no import of people/charmotion.mjs outside the demo's lazy chunk).
// No import here: this file is in the first-load script (a few hundred bytes).

/** The demo's default while the owner reviews Phase 1 (Q-CM-1 ★: off; flip to true to make it the demo's default). */
export const CHAR_MOTION_DEMO_DEFAULT = false;
let impl = null;
/** The installed motion (people/charmotion.mjs `charMotionApi`), or null: the painters' old path. */
export const charMotion = () => impl;
/** Install (an object) or remove (null) the motion. */
export function setCharMotion(m) { impl = m && typeof m === 'object' ? m : null; }
/** Whether the address `search` asks for the motion (`?charmotion=on|1|off|0`), else `dflt`. Pure. */
export function charMotionWanted(search = globalThis.location?.search ?? '', dflt = CHAR_MOTION_DEMO_DEFAULT) {
  let v = null;
  try { v = new URLSearchParams(search).get('charmotion'); } catch { v = null; }
  return v === 'on' || v === '1' ? true : v === 'off' || v === '0' ? false : !!dflt;
}
