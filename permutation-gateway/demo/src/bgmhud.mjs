// The walletless demo's background music (item ㉓): which bed the game is in, from signals the demo page already has,
// played by the page's music (web/frontier/fx/music.mjs) from the pack this build copies to frontier/bgm/ (MANIFEST.json
// + one state-named file per bed). Bundled into the page (src/page-app.mjs). Reads only: nothing here changes the world,
// the save or the page's state.
//
// The states and the signal each follows (nothing is invented: a state with no signal in the demo keeps its file in
// the pack and is never chosen):
//   title         the title scene stands (FS.titleUp, app.mjs markTitle)
//   title_menu    no nation chosen yet: the nation picker (FS.land.stage 'none', hud/drawer.mjs joinKind 'nation')
//   caravan_trade a traveler's talk / trade panel is open (travelhud.mjs #demo-trav-panel) — a screen's own bed while it
//                 is open, as Unciv's DiplomacyScreen chooses a track when it opens
//   castle_siege  the viewer fought a clash (FS.ownClashes, the page's own list) on a flag castle's tile (goal record)
//   war           the viewer fought a clash anywhere else
//                 Both last WAR_HOLD_MS after the newest such clash (0 A.D. BattleDetection: alertness falls back to
//                 PEACE ≈ 19 s after the damage stops); see Q-BGM-1 in the report: Unciv instead follows a
//                 diplomatic "at war", which the demo does not have.
//   caravan_trade also while the player's own caravan is on the road to its great work (goal record economy.onRoad;
//                 recs-lp41-43, owner Q-LP41-5 (b)) — below a fight, above research
//   research      the player leads in science (knows the most techs of any nation, at least one) or contributed in the
//                 last RESEARCH_HOLD_MS (its pledged science went up; recs-lp41-43, owner Q-LP41-5 (a): a science game
//                 heard map_peace alone for 18 minutes, loop-play41) — Civ VI / Unciv era and research cues
//   map_peace     in the world, none of the above
//   victory / defeat  the goal's result (goal record `result`, the result screen): once per result, then the bed again.
//                 Only when the result is NEW (r0ze 2026-11-30 Q-VBGM2-1 = B): a result this world has already sounded is
//                 kept in the save's own section `bgm` (`{v: 1, told: [key]}`, save.mjs sections: the page's part of
//                 the save, no world input) and a reload of the finished world does not play it again. Per world,
//                 not per device: a fresh world (Start over, Play again, a new world build) has no save and so no
//                 `told`, and its own result plays. Not in `wylls-bgm:v1`: every demo world has the same guest wallet
//                 and the same seeded rivals, so a key there could not tell two worlds' equal results apart.
//   exploration   the player's nation holds the unexplored marker (goal record exploration.holder; items-21-24, the
//                 ㉓ brief r0ze 2026-11-30 09:44 "wire states only to signals the demo already has … exploration",
//                 demo/bgm/README.md — the marker exists since #386; the same shape as Q-LP41-5: the path's own bed
//                 while the player is at that path's place) — below caravan_trade, above diplomacy
//   diplomacy     the world council chose the player's nation at its last session (streak alive), the player's aid caravan
//                 is on the road, or the player acted at the council (a vote named or changed, votes bought or
//                 counter-bought, a truce it mediated) within DIPLOMACY_HOLD_MS (items-21-24; the same brief's
//                 "diplomacy" signal, the council exists since #392; Q-LP41-5 (a)'s lead-or-just-acted shape)
//                 — below exploration, above research
// Not chosen (no signal in the demo; the file stays in the pack): night_ambient (no day / night in the demo).
// No path bed plays once the game has a result (the stinger, then map_peace).
import { createMusic } from '../../../permutation-server/web/frontier/fx/music.mjs';

/** 0 A.D. BattleDetection (template_player.xml): AlertnessMax 8, one step per RecordLength 12 × TimerInterval 200 ms. */
export const WAR_HOLD_MS = 8 * 12 * 200;
export const WIRED = Object.freeze(['title', 'title_menu', 'map_peace', 'war', 'castle_siege', 'caravan_trade', 'exploration', 'diplomacy', 'research', 'victory', 'defeat']);
export const UNWIRED = Object.freeze(['night_ambient']);
/** How long the research bed stays after the player's Contribute (5 turns of 12 s). */
export const RESEARCH_HOLD_MS = 60_000;
/** How long the diplomacy bed stays after the player's own council act (5 turns of 12 s, as RESEARCH_HOLD_MS). */
export const DIPLOMACY_HOLD_MS = 60_000;

/**
 * The bed for what the page shows now (pure). `combat`: null | 'war' | 'siege'; `caravan`: the player's caravan is on
 * the road; `exploration`: the player's nation holds the marker; `diplomacy`: chosen at the last council, an aid caravan
 * on the road or a council act just now; `research`: the player leads in science or has just contributed (pathCues).
 */
export function bedFor({ titleUp = false, joined = false, trader = false, combat = null, caravan = false, exploration = false, diplomacy = false, research = false } = {}) {
  if (titleUp) return 'title';
  if (!joined) return 'title_menu';
  if (trader) return 'caravan_trade';
  if (combat === 'siege') return 'castle_siege';
  if (combat === 'war') return 'war';
  if (caravan) return 'caravan_trade';
  if (exploration) return 'exploration';
  if (diplomacy) return 'diplomacy';
  if (research) return 'research';
  return 'map_peace';
}

/**
 * The paths' signals for the music (Q-LP41-5 (a)+(b)): `step(goal, now)` → `{caravan, research}`. `caravan`: the player's
 * own caravans on the road (economy.onRoad > 0). `research`: the player knows at least one tech and no nation knows more,
 * or the player's pledged science rose within `hold` ms (the first look is the baseline). Both false once there is a
 * result or before the goal is posted.
 */
export function pathCues({ hold = RESEARCH_HOLD_MS, dipHold = DIPLOMACY_HOLD_MS } = {}) {
  let pledged = null, lastAt = -Infinity, world = null, dip = null, dipAt = -Infinity;
  const none = Object.freeze({ caravan: false, exploration: false, diplomacy: false, research: false });
  return function step(goal, now = Date.now()) {
    if (!goal || goal.posted === null || goal.posted === undefined || goal.result) return { ...none };
    const me = goal.player, sci = goal.science;
    const p = (sci?.techs ?? []).reduce((a, x) => a + (Number(x.pledged) || 0), 0);
    const d = dipActs(goal.diplomacy, me);
    const id = `${goal.posted}:${me}`;
    if (world !== id) { world = id; pledged = p; lastAt = -Infinity; dip = d; dipAt = -Infinity; }
    if (p > pledged) lastAt = now;
    pledged = p;
    // a council act: a vote named or changed to another nation, more votes bought or counter-bought (the session's reset
    // of buy/counter to 0 is not an act), a truce of the player's not seen before
    if (d.vote !== null && d.vote !== dip.vote) dipAt = now;
    if (d.buy > dip.buy || d.counter > dip.counter) dipAt = now;
    if ([...d.truces].some(k => !dip.truces.has(k))) dipAt = now;
    dip = { ...d, truces: new Set([...dip.truces, ...d.truces]) };
    const known = Array.isArray(sci?.known) ? sci.known : [], mine = Number(known[me]) || 0;
    const lead = mine > 0 && known.every((k, n) => n === me || (Number(k) || 0) <= mine);
    const x = goal.exploration, dg = goal.diplomacy;
    const chosen = !!dg?.streak && dg.streak.nation === me && (Number(dg.streak.count) || 0) > 0;
    const aid = (dg?.caravans ?? []).some(c => c && c.from === me);
    return { caravan: (Number(goal.economy?.onRoad) || 0) > 0,
      exploration: !!x?.marker && x.holder !== null && x.holder !== undefined && x.holder === me,
      diplomacy: chosen || aid || now - dipAt < dipHold,
      research: lead || now - lastAt < hold };
  };
}

/** The player's council acts as the goal record shows them (pure): its vote, votes bought, counter-bought, own truces. */
function dipActs(dg, me) {
  const pl = dg?.pledge ?? null;
  const counter = Object.values(pl?.counter ?? {}).reduce((a, v) => a + (Number(v) || 0), 0);
  const truces = new Set((dg?.recent ?? []).filter(r => r && r.kind === 'truce' && r.by === me).map(r => `${r.bell}:${r.a}:${r.b}`));
  return { vote: Number.isInteger(pl?.vote) ? pl.vote : null, buy: Number(pl?.buy) || 0, counter, truces };
}

/** The one-shot for the goal's result (pure): `{state, key}` or null. */
export function stingFor(goal) {
  const r = goal?.result;
  if (!r || (r.state !== 'won' && r.state !== 'lost')) return null;
  return { state: r.state === 'won' ? 'victory' : 'defeat', key: `${goal.posted ?? ''}:${r.bell}:${r.state}` };
}

/** The save's section of the music (`{v: 1, told: [result key]}`): the results this world has already sounded. */
export const SECTION = 'bgm';
/** At most this many told keys are kept (a world has one result; a few spare for a changed key format). */
export const TOLD_MAX = 8;
/** The told keys of a section; anything else reads as none told. */
export function toldOf(section) {
  if (!section || section.v !== 1 || !Array.isArray(section.told)) return [];
  return section.told.filter(k => typeof k === 'string').slice(-TOLD_MAX);
}

/**
 * How many turns after its bell a clash may first be listed and still be a fight now. The page lists a clash when the
 * snapshot shows its march resolved (hud/feed.mjs ownClashesFrom), measured ~2 turns after the bell (verify-bgm B1:
 * bell 124 listed at turn 126, 125 at 127, 126 at 128); two more for a slow snapshot. Older ones are the reload's
 * restored list (clashkeep.mjs puts every old clash back, maybe after the first look), not a fight now.
 */
export const LIST_LAG_TURNS = 4;

/**
 * The viewer's fights, as the music hears them: `step({ownClashes, castles, turn, now})` → null | 'war' | 'siege'.
 * A fight is a clash newly listed since the first look (the first look's list is the baseline: a reload's old ones),
 * whose bell is within LIST_LAG_TURNS of the turn; it starts (or keeps) the combat bed for `hold` ms from when it was
 * listed; on a flag castle's tile it is a siege.
 */
export function combatTracker({ hold = WAR_HOLD_MS, lag = LIST_LAG_TURNS } = {}) {
  let seen = null, lastAt = -Infinity, siege = false;
  const keyOf = c => `${c.p},${c.q},${c.bell},${c.tile ?? ''}`;
  return function step({ ownClashes = [], castles = [], turn = null, now = Date.now() } = {}) {
    const list = Array.isArray(ownClashes) ? ownClashes : [];
    if (seen === null) { seen = new Set(list.map(keyOf)); return null; }
    for (const c of list) {
      const k = keyOf(c);
      if (seen.has(k)) continue;
      seen.add(k);
      if (Number.isInteger(turn) && Number.isInteger(c.bell) && c.bell < turn - lag) continue;
      lastAt = now;
      siege = Number.isInteger(c.tile) && castles.some(x => x.p === c.p && x.q === c.q && x.tile === c.tile);
    }
    return now - lastAt < hold ? (siege ? 'siege' : 'war') : null;
  };
}

/**
 * One look at the page (every `every` ms): the bed it is in, and the result's stinger if this world has not sounded it
 * yet. `driver({FS, music, demo, doc})` → `async tick()`; `demo()` is `globalThis.__wyllsDemo` (its world and its save
 * sections).
 */
export function musicDriver({ FS, music, doc = globalThis.document, demo = () => globalThis.__wyllsDemo } = {}) {
  const combat = combatTracker(), cues = pathCues();
  const section = () => { try { return demo()?.section ?? null; } catch { return null; } };
  let told = null;   // (read at the first tick: the boot's save is there by then)
  let busy = false;
  return async function tick() {
    if (busy) return;
    busy = true;
    try {
      let goal = null;
      try { const live = await demo()?.world?.(); goal = live?.goal ? live.goal() : null; } catch { goal = null; }
      const panel = doc?.getElementById?.('demo-trav-panel');
      const fight = combat({ ownClashes: FS?.ownClashes, castles: goal?.castles ?? [], turn: goal?.turn ?? null, now: Date.now() });
      const path = cues(goal, Date.now());
      const bed = bedFor({ titleUp: !!FS?.titleUp, joined: (FS?.land?.stage ?? 'none') !== 'none', trader: !!panel && !panel.hidden, combat: fight, caravan: path.caravan, exploration: path.exploration, diplomacy: path.diplomacy, research: path.research });
      told ??= new Set(toldOf(section()?.get?.(SECTION)));
      const sting = stingFor(goal);
      music.want({ bed, sting: sting && !told.has(sting.key) ? sting : null });
      // a result is told once it sounds: its element plays (music off, no gesture yet, a refused play: not told — it
      // plays when it first can)
      const key = music.stingKey, el = music.element;
      if (key !== null && key !== undefined && !told.has(key) && music.sting && music.state === music.sting && el && el.paused === false) {
        told.add(key);
        section()?.set?.(SECTION, { v: 1, told: [...told].slice(-TOLD_MAX) });
      }
    } finally { busy = false; }
  };
}

/** Start the demo's music (once): the handle is `globalThis.__fxMusic` (the settings row's "Music" on / off). */
export function startMusic({ FS, invalidate = null, doc = globalThis.document, demo = () => globalThis.__wyllsDemo, every = 500, base = null } = {}) {
  if (!doc || globalThis.__fxMusic) return globalThis.__fxMusic ?? null;
  const music = createMusic({ base: base ?? new URL('bgm/', doc.baseURI).href });
  try { globalThis.__fxMusic = music; } catch { /* a frozen global: no music switch */ }
  music.install(doc);
  music.onChange(() => invalidate?.('panel'));
  const tick = musicDriver({ FS, music, doc, demo });
  setInterval(tick, every);
  tick();
  return music;
}
