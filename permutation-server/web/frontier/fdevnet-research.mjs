// (world4-research-driver; owner r0ze 2026-12-18 01:00 item 5, Q-W4BLD-1 (b): world 4 plays research from the start) THE
// RESEARCH CARD ON A DEVNET PAGE. A local-play page reads world goal ② from its launcher's judge (hud/worldgoals.mjs,
// `research` in the goals answer); a devnet page has no such judge (its /gw/f/goals/state is the wide flag keeps' only,
// with no RPC). Here the page reads the gateway's research context instead — POST /gw/f/devnet-play/act/context
// `{schema: frontier-devnet-play-research-context-v1, nation}` (permutation-gateway devnet-play-act.mjs: the world's and
// the six nations' research records and the chain's bell, one read the gateway shares for 15 s) — once a minute, and
// again after a pledge or an apply of this page landed (`afterResearchAct`). The last good answer is kept and merged into
// the goals answer the research parts read (`withDevnetResearch`): hud/research.mjs villageResearchCard (screens/
// holding.mjs, screens/wideholding.mjs) and renderResearch (hud/worldgoals.mjs, the devnet card). devnet has no research
// judge or prize: `history` is always [].
//
// Installed only on a devnet page whose gateway lists both research acts (fdevnetplay.mjs devnetResearchOn); everywhere
// else nothing is read and `withDevnetResearch` hands its argument back unchanged (local play: as before).
// (It imports no transport and no signing module — the caller hands it `post`, controller.mjs its postLocalAct — so the
//  display modules that read `withDevnetResearch` (the cards) stay as key-free as they were: scripts/ci node-key lists.)
import { goodResearch } from './hud/research.mjs';

/** The gateway's devnet context route (flocalplay-act.mjs DEVNET_ACT_CONTEXT_PATH; the same string). */
export const DEVNET_RESEARCH_CONTEXT_PATH = '/gw/f/devnet-play/act/context';
/** Whether devnet play `dp` carries both research acts (fdevnetplay.mjs devnetResearchOn, the same test). Pure. */
const researchLane = dp => ['ResearchPledge', 'ResearchApply'].every(n => !!dp?.lane?.names?.includes?.(n));

export const DEVNET_RESEARCH_CONTEXT_SCHEMA = 'frontier-devnet-play-research-context-v1';
/** How often the card's read is made (a turn is 10 minutes; the gateway shares one read for 15 s). */
export const DEVNET_RESEARCH_EVERY_MS = 60_000;
/** After an own pledge or apply landed: read now, and once more past the gateway's 15 s shared read. */
export const DEVNET_RESEARCH_AFTER_MS = 16_000;
/** A viewer whose nation changed (joined, another wallet) is read again at most this often. */
const NATION_RETRY_MS = 5_000;

const nationOf = n => (Number.isInteger(n) && n >= 0 && n < 6 ? n : null);

/** The context answer `v` for `nation` checked → `{nation, bell, research}` (research null: not started), or null. Pure. */
export function devnetResearchAnswerOf(v, nation) {
  if (!v || typeof v !== 'object' || v.schema !== DEVNET_RESEARCH_CONTEXT_SCHEMA || !Number.isSafeInteger(v.bell) || v.bell < 0 || !/^[0-9]{1,20}$/.test(String(v.context_slot))) return null;
  const r = v.research;
  if (r !== null && !(r && typeof r === 'object' && goodResearch(r) && Array.isArray(r.history) && r.history.length === 0)) return null;
  return Object.freeze({ nation: nationOf(nation), bell: v.bell, research: r });
}

let running = null;

/**
 * Read now and every `every` ms on a devnet page whose play carries research (`dp`, fdevnetplay.mjs): `nation()` → the
 * viewer's nation (FS.citizen.faction) or null; `changed()` after a new good answer. Installs once; null when `dp` does
 * not carry research. → `{refresh(), stop()}`.
 */
export function installDevnetResearch({ dp, nation = () => null, changed = () => {}, post = null, timers = globalThis, clock = () => Date.now(), every = DEVNET_RESEARCH_EVERY_MS } = {}) {
  if (running) return running;
  if (!dp?.relay || !researchLane(dp) || typeof post !== 'function') return null;
  const st = { last: null, busy: false, tried: -Infinity, timer: null, later: null, stopped: false, nation: () => nationOf(nation()), clock };
  const refresh = async () => {
    if (st.stopped || st.busy) return;
    st.busy = true; st.tried = clock();
    const me = st.nation();
    try {
      const a = devnetResearchAnswerOf(await post(dp.relay, DEVNET_RESEARCH_CONTEXT_PATH, { schema: DEVNET_RESEARCH_CONTEXT_SCHEMA, nation: me }), me);
      if (a && !st.stopped) { st.last = a; changed(a); }
    } catch { /* kept: the last good answer; asked again at the next tick */ } finally { st.busy = false; }
  };
  const tick = async () => { await refresh(); if (!st.stopped) st.timer = timers.setTimeout?.(tick, every) ?? null; };
  st.refresh = refresh;
  st.after = () => {
    if (st.stopped) return;
    refresh();
    if (st.later !== null) timers.clearTimeout?.(st.later);
    st.later = timers.setTimeout?.(() => { st.later = null; refresh(); }, DEVNET_RESEARCH_AFTER_MS) ?? null;
  };
  tick();
  const stop = () => { st.stopped = true; if (st.timer !== null) timers.clearTimeout?.(st.timer); if (st.later !== null) timers.clearTimeout?.(st.later); if (running?.st === st) running = null; };
  running = Object.freeze({ st, refresh, stop });
  return running;
}

/** After an own ResearchPledge / ResearchApply landed (controller.mjs): read now and once more after the shared read. No-op elsewhere. */
export const afterResearchAct = () => { running?.st.after(); };

/**
 * The goals answer the research parts read, with the devnet research merged in: `{read: 'ok', goals: {...goals, research,
 * bell}}` once a devnet answer for the viewer's nation says research started; else `goalsAnswer` itself, unchanged.
 */
export function withDevnetResearch(goalsAnswer) {
  const st = running?.st, a = st?.last;
  if (!a) return goalsAnswer;
  if (a.nation !== st.nation()) {
    // (the viewer's nation is not the one read: nothing of another nation's totals is shown; read again, at most every 5 s)
    if (st.clock() - st.tried >= NATION_RETRY_MS) st.refresh();
    return goalsAnswer;
  }
  if (a.research === null) return goalsAnswer;
  // (world4-judges: the world 4 judge's answer, served as /gw/f/goals/state, carries the settled world firsts in
  //  research.history - titles and chronicle only, prize rows empty. When this world's goals answer has them, the card's
  //  history is filled from it; otherwise (world 3, or no judge) it stays the context's [], as before)
  const judged = goalsAnswer?.read === 'ok' && goalsAnswer.goals?.world4?.judges && Array.isArray(goalsAnswer.goals?.research?.history)
    ? goalsAnswer.goals.research.history.filter(h => h && Number.isInteger(h.tech) && Number.isInteger(h.bell) && Array.isArray(h.nations)) : null;
  const research = judged && judged.length ? { ...a.research, history: judged.map(h => ({ ...h, prize: { simulated: true, rows: [] } })) } : a.research;
  const goals = goalsAnswer?.read === 'ok' && goalsAnswer.goals && typeof goalsAnswer.goals === 'object' ? goalsAnswer.goals : {};
  return { read: 'ok', goals: { ...goals, research, bell: a.bell } };
}
