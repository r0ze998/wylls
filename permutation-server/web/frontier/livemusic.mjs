// The live shared map's background music (v1-live-bgm, pillar 5a): the demo's player (fx/music.mjs) and settings switch
// (app.mjs, shown once `globalThis.__fxMusic` is set), from the pack beside this page (bgm/, served by the herald --web as
// audio/mpeg in byte ranges). Its own module script after app.mjs in index.html; the demo build drops that tag (the demo
// starts demo/src/bgmhud.mjs). Nothing of the pack loads before the first gesture, nor while music is off (wylls-bgm:v1).
// The states and the live signal each follows (nothing invented: a state with no live signal is never chosen):
//   title         the title scene stands (FS.titleUp, app.mjs markTitle) — the owner-approved title song (r0ze 2026-12-22,
//                 "Wylls Title Legend March v2 (Take A)"; brief 2026-12-23, which answers Q-LBGM-1). It waits one look
//                 after the unlocking gesture (TITLE_GRACE): a press on "Start" is that gesture and the title is gone by
//                 then, so the song is not fetched for a title already left. A local world's start gate stays silent.
//   title_menu    the nation sheet stands by itself: the viewer is known, has no nation yet (hud/drawer.mjs joinOpen,
//                 joinKind 'nation', read by app.mjs for `FS.musicSources`) — the demo's rule (bgmhud.mjs)
//   castle_siege  the viewer's newly listed clash is on a flag keep's tile the viewer may see (the judge's wide flags
//                 through the fog, hud/worldgoals.mjs wideFlagRows) — answers Q-LBGM-2 where the list exists
//   war           the viewer's newly listed clash anywhere else (fx/musicbed.mjs), both for WAR_HOLD_MS
//   exploration   the viewer's nation holds the unexplored marker (the judge's `marker.holder`, worldgoals.mjs markerOf)
//   research      the viewer's nation knows the most techs of any nation (at least one), or its pledged science rose
//                 within RESEARCH_HOLD_MS (the judge's research view, read for the viewer's nation only) — the demo's
//                 rule (Q-LP41-5 (a))
//   map_peace     in the world, none of the above
//   victory       a world goal newly achieved by the viewer's nation since the page's first good read: a flag keep held
//                 its hours, a flag-keeps round, a world-first tech. Once per achievement on this page; what was already
//                 on record at the first read is old news and silent (as hud/worldgoals.mjs achievementNews `first`).
//   defeat        a flag-keeps ROUND (local judge, flag-keeps-v2) achieved by other nations only: the round is over and
//                 the viewer's nation did not take it. The devnet judge (wide-flags-v1) has no lost state: no defeat there.
// Not chosen (no live signal): diplomacy (no council in a live world), caravan_trade, night_ambient.
import { FS, invalidate } from './fstate.mjs';
import { createMusic } from './fx/music.mjs';
import { combatTracker } from './fx/musicbed.mjs';
// (what the music reads of the page beyond FS's own fields comes through `FS.musicSources()` — app.mjs sets it: whether the
//  nation sheet stands, the judge's answer of this world, the flag tiles the viewer may see. This module imports none of
//  the page's screens or readers, so it stays as small as the music itself)

/** The states this page can choose (each has a signal above). */
export const LIVE_WIRED = Object.freeze(['title', 'title_menu', 'map_peace', 'war', 'castle_siege', 'exploration', 'research', 'victory', 'defeat']);
/** The pack's states this page never chooses (no live signal). */
export const LIVE_UNWIRED = Object.freeze(['diplomacy', 'caravan_trade', 'night_ambient']);
/** How long the research bed stays after the nation's pledged science rose (the demo's RESEARCH_HOLD_MS). */
export const RESEARCH_HOLD_MS = 60_000;
/** Looks the title song waits after the unlocking gesture (one: the press on "Start" has closed the title by then). */
export const TITLE_GRACE = 1;

const nation = f => Number.isInteger(f) && f >= 0 && f < 6;

/**
 * The bed for what the live page shows now (pure). `gate`: a local world's start gate stands (silent); `titleReady`:
 * the unlocking gesture is TITLE_GRACE looks old; `picking`: the nation sheet stands; `combat`: null | 'war' | 'siege'.
 */
export function liveBedFor({ gate = false, titleUp = false, titleReady = true, picking = false, combat = null, exploration = false, research = false } = {}) {
  if (gate) return null;
  if (titleUp) return titleReady ? 'title' : null;
  if (picking) return 'title_menu';
  if (combat === 'siege') return 'castle_siege';
  if (combat === 'war') return 'war';
  if (exploration) return 'exploration';
  if (research) return 'research';
  return 'map_peace';
}

/** The devnet judge's ruleset (hud/worldgoals.mjs WIDE_FLAGS_RULESET): its flags carry a tile. */
const WIDE_FLAGS = 'wide-flags-v1';

/**
 * What the page tells the music (`FS.musicSources()`, app.mjs): `{picking, goals, flags}` — `picking`: the nation sheet
 * stands by itself; `goals`: the judge's answer of this world (a good read of this Season) or null; `flags`: the devnet
 * judge's flags the viewer may see under the fog (hud/worldgoals.mjs wideFlagRows). A page without it: nothing of them.
 */
export function liveSources(fs) {
  let s = null;
  try { s = fs?.musicSources?.() ?? null; } catch { s = null; }
  const g = s?.goals && typeof s.goals === 'object' ? s.goals : null;
  return { picking: !!s?.picking, goals: g, flags: g && Array.isArray(s.flags) ? s.flags : [] };
}

/** The flag tiles a clash is a siege on (`[{p, q, tile}]`): the devnet judge's flags the viewer may see; else none. */
export function siegeTiles(g, flags) {
  if (!g || g.ruleset !== WIDE_FLAGS || !Array.isArray(flags)) return [];
  return flags.map(f => ({ p: Number(f?.p), q: Number(f?.q), tile: f?.tile })).filter(f => Number.isSafeInteger(f.p) && Number.isSafeInteger(f.q) && Number.isInteger(f.tile));
}

/**
 * The paths' signals: `step(fs, goals, now)` → `{exploration, research}`. Both false without a nation or an answer.
 * The first look at a nation's totals is the baseline (a reload's totals are not a contribution now).
 */
export function liveCues({ hold = RESEARCH_HOLD_MS } = {}) {
  let who = null, pledged = null, lastAt = -Infinity;
  return function step(fs, g, now = Date.now()) {
    const me = fs?.citizen?.faction;
    if (!g || !nation(me)) return { exploration: false, research: false };
    // (the marker as the judge posts it, hud/worldgoals.mjs markerOf: posted at a place, held by a nation or nobody)
    const m = g.marker && typeof g.marker === 'object' ? g.marker : null;
    const techs = Array.isArray(g.research?.view?.techs) ? g.research.view.techs : [];
    const mine = techs.filter(t => t?.mine);
    let lead = false;
    if (techs.length) {
      const known = [0, 0, 0, 0, 0, 0];
      for (const t of techs) for (const n of Array.isArray(t?.knownBy) ? t.knownBy : []) if (nation(n)) known[n] += 1;
      lead = known[me] > 0 && known.every((k, n) => n === me || k <= known[me]);
    }
    if (mine.length) {
      const p = mine.reduce((a, t) => a + (Number(t.mine.pledged) || 0), 0);
      const id = `${g.season?.seasonId ?? ''}:${me}`;
      if (who !== id) { who = id; pledged = p; lastAt = -Infinity; }
      if (p > pledged) lastAt = now;
      pledged = p;
    }
    return { exploration: !!m?.posted && typeof m.posted === 'object' && m.holder === me, research: lead || now - lastAt < hold };
  };
}

/** Every achievement an answer holds, as `{key, nations}` (pure): flag keeps (both judges) and world-first techs. */
export function achievementsOf(g) {
  if (!g) return [];
  const sid = String(g.season?.seasonId ?? ''), out = [];
  const wide = g.ruleset === WIDE_FLAGS;
  for (const a of Array.isArray(g.achievements) ? g.achievements : []) {
    if (wide) { if (nation(a?.nation)) out.push({ key: `${sid}:wide:${a.kind}:${a.p},${a.q}:${a.site ?? ''}`, nations: [a.nation], round: false }); }
    else if (Array.isArray(a?.nations)) out.push({ key: `${sid}:round:${a.round}`, nations: a.nations.filter(nation), round: true });
  }
  for (const h of Array.isArray(g.research?.history) ? g.research.history : []) {
    if (h && Number.isInteger(h.tech) && Array.isArray(h.nations)) out.push({ key: `${sid}:tech:${h.tech}`, nations: h.nations.filter(nation), round: false });
  }
  return out;
}

/**
 * The result's one-shot: `step(fs, goals)` → `{state: 'victory' | 'defeat', key}` | null. The first answer of a world
 * for a nation is the baseline; a later, new achievement of the viewer's nation is a victory, a flag-keeps round the
 * others took is a defeat. The newest stays asked for (the music plays a key once).
 */
export function liveStings() {
  let who = null, seen = null, sting = null, techs = false;
  return function step(fs, g) {
    const me = fs?.citizen?.faction;
    if (!g || !nation(me)) return sting;
    const id = `${g.season?.seasonId ?? ''}:${me}`, list = achievementsOf(g), hasTechs = Array.isArray(g.research?.history);
    if (who !== id || seen === null) { who = id; seen = new Set(list.map(a => a.key)); sting = null; techs = hasTechs; return null; }
    // (the research part answered for the first time after the flags: its history then is old news too)
    const quiet = hasTechs && !techs;
    techs ||= hasTechs;
    for (const a of list) {
      if (seen.has(a.key)) continue;
      seen.add(a.key);
      if (quiet && a.key.includes(':tech:')) continue;
      if (a.nations.includes(me)) sting = { state: 'victory', key: a.key };
      else if (a.round) sting = { state: 'defeat', key: a.key };
    }
    return sting;
  };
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
  const combat = combatTracker(), cues = liveCues(), stings = liveStings();
  let looks = 0;   // looks since the music was unlocked (the title song's grace)
  return function tick() {
    const src = liveSources(fs), g = src.goals, t = now();
    const fight = combat({ ownClashes: fs?.ownClashes, castles: siegeTiles(g, src.flags), turn: Number.isInteger(fs?.nowBell) ? fs.nowBell : null, now: t });
    const path = cues(fs, g, t);
    const titleReady = !!music.ready && looks >= TITLE_GRACE;
    looks = music.ready ? looks + 1 : 0;
    const gate = gateUp(doc), titleUp = !!fs?.titleUp, picking = src.picking;
    // (no result's one-shot over the title or the gate: it waits for the map)
    music.want({ bed: liveBedFor({ gate, titleUp, titleReady, picking, combat: fight, exploration: path.exploration, research: path.research }), sting: gate || titleUp ? null : stings(fs, g) });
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
