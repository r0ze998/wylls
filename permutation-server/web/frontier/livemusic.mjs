// The live shared map's background music (v1-live-bgm, pillar 5a): the demo's player (fx/music.mjs) and settings switch
// (app.mjs, shown once `globalThis.__fxMusic` is set), from the pack beside this page (bgm/, served by the herald --web as
// audio/mpeg in byte ranges). Its own module script after app.mjs in index.html; the demo build drops that tag (the demo
// starts demo/src/bgmhud.mjs). Nothing of the pack loads before the first gesture, nor while music is off (wylls-bgm:v1).
// States with a live signal: map_peace (the map), war (the viewer's newly listed clash, fx/musicbed.mjs). The title scene
// is silent: the title song stays out (brief 2026-12-19; Q-LBGM-1). The rest have no live signal (fx/README.md).
import { FS, invalidate } from './fstate.mjs';
import { createMusic } from './fx/music.mjs';
import { combatTracker } from './fx/musicbed.mjs';

/** The states this page can choose (each has a signal above). */
export const LIVE_WIRED = Object.freeze(['map_peace', 'war']);

/** The bed for what the live page shows now (pure): null while the title scene stands. */
export function liveBedFor({ titleUp = false, combat = null } = {}) {
  if (titleUp) return null;
  if (combat === 'war' || combat === 'siege') return 'war';
  return 'map_peace';
}

/**
 * (v1-fix-li LI-10) A local test world's start gate (flocalplay.mjs `#local-play-gate`, before the title) is silent too:
 * a press on it (its language key, Start) was the first gesture, and the map's bed loaded 3 s before the title stood.
 * The devnet page has no gate; there the title rule alone decides. True while the gate stands. Pure but for the DOM read.
 */
export function gateUp(doc = globalThis.document) {
  const g = doc?.getElementById?.('local-play-gate');
  return !!g && !g.hidden;
}

/** One look at the page: `liveDriver({FS, music})` → `tick()`. */
export function liveDriver({ FS: fs = FS, music, now = () => Date.now(), doc = globalThis.document } = {}) {
  const combat = combatTracker();
  return function tick() {
    const fight = combat({ ownClashes: fs?.ownClashes, castles: [], turn: Number.isInteger(fs?.nowBell) ? fs.nowBell : null, now: now() });
    music.want({ bed: liveBedFor({ titleUp: !!fs?.titleUp || gateUp(doc), combat: fight }), sting: null });
  };
}

/** Start the live page's music (once): the handle is `globalThis.__fxMusic` (the settings row's on / off). */
export function startLiveMusic({ doc = globalThis.document, every = 500, base = null, interval = (f, ms) => setInterval(f, ms) } = {}) {
  if (!doc || globalThis.__fxMusic) return globalThis.__fxMusic ?? null;
  const music = createMusic({ base: base ?? new URL('bgm/', import.meta.url).href });
  try { globalThis.__fxMusic = music; } catch { /* a frozen global: no music switch */ }
  // (v1-fix-li LI-10) the presses on a local world's start gate do not unlock the music: the player's gestures are
  // listened for only once the gate is gone (an unlock asks for the pack's list at once, whatever the bed)
  let wired = false;
  const wire = () => { if (wired || gateUp(doc)) return; wired = true; music.install(doc); };
  music.onChange(() => invalidate('panel'));
  const drive = liveDriver({ FS, music, doc });
  const tick = () => { wire(); drive(); };
  interval(tick, every);
  tick();
  invalidate('panel');   // (the settings row appears now that the page has music)
  return music;
}

if (globalThis.document && !globalThis.__wyllsDemo) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => startLiveMusic(), { once: true });
  else startLiveMusic();
}
