// LOCAL PLAY, TEST-ONLY — EVERY WIN PATH, pushed to an AI resident each turn (item ㉒ CivBench AI fixes, r0ze 2026-11-30
// 09:27, inbox 2026-11-30-0927-r0ze-items-21-22.md; proposal reports/items-21-22-proposal.md §2 problem 1, §4).
//
// Why: CivBench (arXiv 2609.02459 §5/§7.2) found agents query victory progress only every 30–75 turns and missed 8 of 20
// detectable defeats; its suggested fix is "interfaces that proactively surface critical information". civ6-mcp (the
// paper's harness, github.com/lmwilki/civ6-mcp @dd201905, src/civ_mcp/end_turn.py `_check_victory_proximity`) already
// pushes every victory type's threat into each end_turn answer. #341 did the same for ONE path (the flag keeps:
// local-play-goals-digest.mjs). This module lists EVERY path of the world, each turn, in one block:
//
//   territory    (hegemony, flag keeps)        live: goalsDigest of local-play-goals-digest.mjs, unchanged
//   science      (world-first technology)      live when the judge's answer carries `research` (PR #375); else said
//                                              "not in this world"
//   economy      (great work / wonder)         live when the judge's answer carries `greatWork` (item ㉑, Q-I21-4 (a), the
//                                              launcher's TEST flag --great-work with --coexist, local-play-great-work.mjs);
//                                              else said "not in this world" (the demo has it, #382). WATCH AND WARN ONLY,
//                                              as the marker: the resident is told its site, its store and the rivals'
//                                              shares; it is given no new order (no caravan or storehouse of its own)
//   exploration  (unexplored marker)           live when the judge's answer carries `marker` (Q-RECS-1 (1), the
//                                              launcher's TEST flag --unexplored-marker, local-play-marker.mjs); else
//                                              said "not in this world" (the demo has it, #386). WATCH AND WARN ONLY
//                                              (Q-RECS-1 (3): an external resident has no ordinary march in the
//                                              heartland, so it is told, it is given no new order)
//   diplomacy    (world council)               not judged in a local world: said so (the same: demo only, #392; its design
//                                              was answered — Q-DIP2-1..9 — so it no longer "waits", items-21-24)
//
// A path PLUGS IN by one entry of WIN_PATHS: `{id, goal, kind, adapter(ctx) → {live: true, summary, own, warnings} |
// {live: false, why}}`. `ctx` is the judge's answer plus the resident's own view (faction, village, fog keeps, turn).
// The block's shape stays the same when a path turns live: the model's prompt (resident/local/model.mjs) reads `paths`
// and `warnings` only, never a path's inner fields by name. Warnings carry their path's id.
//
// Fog: each adapter tells no more than the page shows the same player (territory: the card under the fog of war, #198 /
// LP13-11; science: #375's Q-RS-9 (1)(b) — known techs and world firsts public, pledged totals for the asking nation only,
// `research.view` already cut by the judge's `?nation=`). PURE except `createWinPathsEyes` (the reads of
// local-play-goals-digest.mjs createGoalsEyes, with its `nationView`). KEY-FREE.
import { goalsDigest, createGoalsEyes, DIGEST_SCHEMA } from './local-play-goals-digest.mjs';

export const WIN_PATHS_SCHEMA = 'wylls-win-paths/1';
const NATIONS = 6;
const nation = f => Number.isInteger(f) && f >= 0 && f < NATIONS;
const int = Number.isSafeInteger;

/** Is the judge's goal `id` live in this world (its `goals` list; an unread answer: no)? */
const goalLive = (answer, id) => !!(answer?.goals ?? []).find(g => g?.id === id)?.live;

/** territory: the flag keeps, exactly #341's digest (its warnings get the path id). */
function territory(ctx) {
  const d = goalsDigest(ctx);
  if (!d.on) return { live: false, why: d.why, digest: d };
  const own = d.own ? { captured: d.own.captured, capturedLong: d.own.capturedLong, need: d.need, turnsToNeed: d.own.turnsToNeed } : null;
  const leader = [...d.nations].sort((a, b) => b.capturedLong - a.capturedLong || b.captured - a.captured || a.nation - b.nation)[0] ?? null;
  return { live: true, digest: d, own,
    summary: { goal: `hold ${d.need} captured flag keeps for ${d.holdTurns} turns each`, round: d.round,
      leader: leader && (leader.captured > 0 || leader.capturedLong > 0) ? { nation: leader.nation, captured: leader.captured, capturedLong: leader.capturedLong } : null },
    warnings: d.warnings };
}

/**
 * science: #375's `answer.research` (null in a world where research never started). `view.techs[]`: {id, key, era, open,
 * firstBell, firstNations, knownBy, mine?: {known, pledged, cost, left, refusal}} — `mine` only for the asking nation.
 */
function science({ answer, faction }) {
  const r = answer?.research;
  if (!r || !r.view || !Array.isArray(r.view.techs)) {
    return { live: false, why: goalLive(answer, 'world-first-tech') ? 'research is judged here but its view was not read' : 'research was never started in this world (no research record)' };
  }
  const me = nation(faction) ? faction : null;
  const techs = r.view.techs.filter(t => t && int(t.id));
  const open = techs.filter(t => t.open && !int(t.firstBell));
  const firstsBy = Array.from({ length: NATIONS }, (_, n) => techs.filter(t => (t.firstNations ?? []).includes(n)).length);
  const mineRows = techs.filter(t => t.mine);
  const own = me === null ? null : {
    known: mineRows.filter(t => t.mine.known).length, worldFirsts: firstsBy[me],
    // (Q-RECS-5: the techs the nation knows as a bit mask by tech number — what a village's research mask is compared with
    //  before a ResearchApply, workstreams/13-citizens resident/local/brain.mjs researchApplyCandidate)
    knownMask: mineRows.filter(t => t.mine.known && t.id < 12).reduce((m, t) => m | (1 << t.id), 0),
    // (the open tech the nation is nearest to: least left to pay — #375 aiTechOf's own pick; `id`: the tech's number, what
    //  a ResearchPledge names — Q-RES2-2 a, the resident's own pledge, workstreams/13-citizens resident/local/brain.mjs)
    nearest: (() => { const o = mineRows.filter(t => t.open && !t.mine.known && t.mine.refusal === null).sort((a, b) => a.mine.left - b.mine.left || a.id - b.id)[0]; return o ? { tech: o.key, id: o.id, left: o.mine.left, cost: o.mine.cost, firstTaken: int(o.firstBell) } : null; })(),
  };
  const leader = firstsBy.map((n, f) => ({ nation: f, worldFirsts: n })).sort((a, b) => b.worldFirsts - a.worldFirsts || a.nation - b.nation)[0];
  // (one warning, from public facts only: a rival took a world first the resident's nation was paying toward)
  const warnings = me === null ? [] : mineRows.filter(t => !t.mine.known && t.mine.pledged > 0 && int(t.firstBell) && !(t.firstNations ?? []).includes(me))
    .map(t => Object.freeze({ kind: 'tech-first-taken', tech: t.key, by: (t.firstNations ?? []).filter(nation) }));
  return { live: true, own,
    summary: { goal: 'be the first nation in the world to learn a technology', era: r.view.era, openTechs: open.map(t => t.key),
      leader: leader.worldFirsts > 0 ? leader : null },
    warnings };
}

/** A rival's hold of the marker that founds within this many turns is a warning of its own kind (as SOON_TURNS). */
export const MARKER_SOON_TURNS = 12;

/**
 * exploration: the launcher's unexplored marker (`answer.marker`, Q-RECS-1 (1); absent without --unexplored-marker).
 * Its place, holder and hold are public (the demo shows the marker through the fog, and who stands there). Warnings,
 * computed here, never by the model (Q-RECS-1 (3): watch and warn, no new action):
 *   marker-rival-holds     another nation holds the marker (turnsLeft to its founding)
 *   marker-founds-soon     that hold founds within MARKER_SOON_TURNS turns
 *   marker-founded-rival   another nation founded it (the path is closed for this nation in this world)
 */
function exploration({ answer, faction }) {
  const m = answer?.marker;
  // (without --unexplored-marker: main's words, unchanged — a world without the flag tells its residents exactly what main does)
  if (!m) return { live: false, why: 'not judged in this world yet, not in local worlds: the unexplored marker (a host of enough troops held alone on it for a number of turns) is in the walletless demo only (#386)' };
  const rules = m.rules ?? {};
  const goal = `hold a host of at least ${rules.minTroops ?? 100} troops alone on the unexplored marker for ${rules.holdBells ?? 144} turns`;
  if (!m.posted) return { live: true, own: null, summary: { goal, marker: null, why: m.why ?? 'not posted yet' }, warnings: [] };
  const me = nation(faction) ? faction : null;
  const holder = nation(m.holder) ? m.holder : null;
  const founded = m.founded && Array.isArray(m.founded.nations) ? { bell: m.founded.bell, nations: m.founded.nations.filter(nation) } : null;
  const at = { p: m.posted.p, q: m.posted.q, tile: m.posted.tile };
  const warnings = [];
  if (me !== null && founded && !founded.nations.includes(me)) warnings.push(Object.freeze({ kind: 'marker-founded-rival', by: founded.nations, bell: founded.bell, at }));
  else if (me !== null && !founded && holder !== null && holder !== me) {
    warnings.push(Object.freeze({ kind: 'marker-rival-holds', by: holder, held: m.held ?? 0, turnsLeft: m.left ?? null, at }));
    if (int(m.left) && m.left <= MARKER_SOON_TURNS) warnings.push(Object.freeze({ kind: 'marker-founds-soon', by: holder, turnsLeft: m.left, at }));
  }
  return { live: true,
    own: me === null ? null : { holding: holder === me, held: holder === me ? m.held ?? 0 : 0, turnsLeft: holder === me ? m.left ?? null : null, founded: !!founded?.nations.includes(me) },
    summary: { goal, marker: { ...at, ring: m.posted.ring }, postedTurn: m.posted.postedBell, holder, held: holder === null ? 0 : m.held ?? 0, turnsLeft: m.left ?? null, founded,
      leader: holder !== null ? { nation: holder, held: m.held ?? 0 } : null },
    warnings };
}

/** A rival's great work at least this share done is a warning (the demo's 75 % / 90 % warnings, goalhud.mjs). */
export const WORK_WARN_SHARES = Object.freeze([0.75, 0.9]);

/**
 * economy: the launcher's great work (`answer.greatWork`, item ㉑; absent without --great-work). Every site, its nation's
 * share and the completion are public (the demo shows every site with its share, goalhud.mjs; a site is a monument in
 * plain sight — Q-GW-4). Warnings, computed here (watch and warn, no new action):
 *   work-rival-near        a rival's work is at least 75 % (then 90 %) done — the demo's two warnings (WORK_WARN_SHARES)
 *   work-site-seized       the nation's own site storehouse was taken by another nation (it counts for nobody now)
 *   work-completed-rival   another nation completed its great work (the path is closed for this nation in this world)
 */
function economy({ answer, faction }) {
  const w = answer?.greatWork;
  // (without --great-work: main's words, unchanged — a world without the flag tells its residents exactly what main does)
  if (!w) return { live: false, why: 'not judged in this world yet, not in local worlds: the great work (wood, stone and gold hauled to your nation\'s site by caravan) is in the walletless demo only (#382)' };
  const cost = Array.isArray(w.cost) ? w.cost : [];
  const goal = `haul ${cost[0] ?? '?'} wood, ${cost[1] ?? '?'} stone and ${cost[2] ?? '?'} gold by caravan into a storehouse on your nation's great-work site, first`;
  const me = nation(faction) ? faction : null;
  const sites = (Array.isArray(w.sites) ? w.sites : []).filter(s => s && nation(s.nation));
  const completed = w.completed && Array.isArray(w.completed.nations) ? { bell: w.completed.bell, nations: w.completed.nations.filter(nation) } : null;
  const mine = me === null ? null : sites.find(s => s.nation === me) ?? null;
  const rivals = sites.filter(s => s.nation !== me);
  const warnings = [];
  if (me !== null && completed && !completed.nations.includes(me)) warnings.push(Object.freeze({ kind: 'work-completed-rival', by: completed.nations, bell: completed.bell }));
  else if (me !== null && !completed) {
    for (const r of rivals) {
      const at = [...WORK_WARN_SHARES].reverse().find(x => (r.share ?? 0) >= x);
      if (at !== undefined) warnings.push(Object.freeze({ kind: 'work-rival-near', by: r.nation, share: r.share, level: at, at: { p: r.p, q: r.q, tile: r.tile } }));
    }
    if (mine && mine.built && !mine.counted && nation(mine.holder) && mine.holder !== me) warnings.push(Object.freeze({ kind: 'work-site-seized', by: mine.holder, at: { p: mine.p, q: mine.q, tile: mine.tile } }));
  }
  const leader = [...sites].filter(s => s.counted && s.share > 0).sort((a, b) => b.share - a.share || a.nation - b.nation)[0] ?? null;
  return { live: true,
    own: me === null ? null : mine ? { site: { p: mine.p, q: mine.q, tile: mine.tile }, built: !!mine.built, counted: !!mine.counted, stock: Array.isArray(mine.stock) ? [...mine.stock] : null, lack: Array.isArray(mine.lack) ? [...mine.lack] : null, share: mine.share ?? 0, completed: !!completed?.nations.includes(me) } : { site: null },
    summary: { goal, cost: [...cost], sites: sites.map(s => ({ nation: s.nation, p: s.p, q: s.q, tile: s.tile, built: !!s.built, share: s.share ?? 0 })), completed,
      leader: leader ? { nation: leader.nation, share: leader.share } : null, ...(sites.length ? {} : { why: w.why ?? 'no site posted yet' }) },
    warnings };
}

const notBuilt = why => () => ({ live: false, why });

/** The win paths, in the order a prompt shows them. Add a path here (and its adapter) to push it to every AI resident. */
export const WIN_PATHS = Object.freeze([
  Object.freeze({ id: 'territory', goal: 'flag-keeps', kind: 'hegemony', adapter: territory }),
  Object.freeze({ id: 'science', goal: 'world-first-tech', kind: 'science', adapter: science }),
  Object.freeze({ id: 'economy', goal: 'wonder', kind: 'construction', adapter: economy }),
  Object.freeze({ id: 'exploration', goal: 'unexplored-mark', kind: 'exploration', adapter: exploration }),
  Object.freeze({ id: 'diplomacy', goal: null, kind: 'diplomacy', adapter: notBuilt('not judged in this world yet, not in local worlds: the world council (every few turns each nation votes for another; chosen at enough councils in a row wins) is in the walletless demo only (#392)') }),
]);

/**
 * Every win path for ONE resident. `ctx`: goalsDigest's arguments (`answer, faction, hasVillage, seenKeeps, bell`).
 * → `{schema, on, turn, nation, paths: [{id, kind, live, why?, summary?, own?}], warnings: [{path, kind, …}], territory}`
 *   (`territory`: #341's own digest, so obs.worldGoals and the flag-aware weights stay exactly as they were).
 */
export function winPathsDigest(ctx, { paths = WIN_PATHS } = {}) {
  const answer = ctx?.answer ?? null;
  const read = !!answer && answer.ok === true && answer.kind === 'world-goals';
  const out = [], warnings = [];
  let territoryDigest = null;
  for (const p of paths) {
    let r;
    try { r = read || p.id === 'territory' ? p.adapter(ctx) : { live: false, why: 'the world\'s goals were not read' }; } catch (e) { r = { live: false, why: `could not be read: ${String(e?.message ?? e).slice(0, 80)}` }; }
    if (p.id === 'territory') territoryDigest = r.digest ?? null;
    out.push(Object.freeze({ id: p.id, kind: p.kind, live: !!r.live, ...(r.live ? { summary: r.summary ?? null, own: r.own ?? null } : { why: r.why ?? 'not live' }) }));
    for (const w of r.live ? r.warnings ?? [] : []) warnings.push(Object.freeze({ path: p.id, ...w }));
  }
  const turn = int(ctx?.bell) ? ctx.bell : int(answer?.bell) ? answer.bell : null;
  return Object.freeze({ schema: WIN_PATHS_SCHEMA, on: read, turn, nation: nation(ctx?.faction) ? ctx.faction : null, paths: Object.freeze(out), warnings: Object.freeze(warnings),
    territory: territoryDigest ?? Object.freeze({ schema: DIGEST_SCHEMA, on: false, why: 'not read' }) });
}

/** One log line: each path's state in a word, and the warnings' kinds. Pure. */
export function pathsLine(w) {
  return { on: !!w?.on, paths: (w?.paths ?? []).map(p => `${p.id}:${p.live ? 'live' : 'off'}`), warnings: (w?.warnings ?? []).map(x => `${x.path}/${x.kind}`) };
}

/**
 * The eyes for a resident process: createGoalsEyes' reads (the same fog, the same 3 s judge read, the nation's research
 * view once the judge has research) → `look(a)` = winPathsDigest. Reads only. KEY-FREE.
 */
export function createWinPathsEyes(opts) {
  const eyes = createGoalsEyes({ ...opts, nationView: true });
  return { look: async a => winPathsDigest(await eyes.lookCtx(a)) };
}
