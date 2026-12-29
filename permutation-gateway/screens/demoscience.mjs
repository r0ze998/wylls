// The walletless demo's SCIENCE win path (item ㉑, owner r0ze 2026-11-30 09:27: "science = first-in-world tech, #232"):
// world goal ② research (PR #232, permutation-rules frontier/research.rs; JS mirror web/frontier/flocalplay-research.mjs),
// compressed for a 15–20 minute game. PURE: no world, no clock, no DOM — liveworld.mjs (option `science`) owns the state
// object and calls these; the tests compare them with the real numbers.
//
// The real rule (code wins: flocalplay-research.mjs RESEARCH_V1 / costV1 / othersDiscounting / refusalOf / eraAfter):
//   - a citizen contributes ("pledges") whole science of its village to one tech of its nation; when the nation's total
//     reaches the tech's cost the nation knows it (never more than the cost is taken: the rest stays in the village);
//   - the cost falls 20 % for every OTHER nation that knows the tech (at most 3, so at most −60 %), except the nations that
//     learned it as the world's first at this very bell (Q-VR232-1 (a): a same-bell tie only at the undiscounted price);
//   - the world's first is the nation(s) that learned it at the earliest bell; nations at the same bell tie;
//   - the world's era steps when a nation knows 3 techs of it (`techsToAdvance`); V1 opens era 1 only.
// The demo's compression (each number is DEMO_SCIENCE below):
//   - era-1 cost 60 instead of 300 (base village science is 5 an hour = 5 every 6 turns; a Library adds 3 an hour);
//   - the WIN is the era step itself: the first nation to know `need` = 3 of the 4 era-1 techs (Q-SCI-2);
//   - the techs' effects (food +10 %, build −10 %, training ore −10 %, march −5 %) are NOT applied in the demo world: a
//     tech here only counts toward the win (Q-SCI-3; the card says so);
//   - (r0ze 2026-12-29, the War only: `holdBells`) the third tech wins nothing at once: it ANNOUNCES the win. The nation has
//     won when it then held its own flag castle for that many turns in a row; from the announcement on it stands alone (its
//     alliances and truces end, demopact.mjs), and the other nations come for that castle (personaworld.mjs). Before, a player
//     who went for science from the first turn won 95 % of the matches, and no army could answer (lane 5, 20,604 matches);
//   - research starts when the player's first village is placed (as the flag-castle round), and science stored before
//     that does not count (the real Q-RS-3 (b) cut, done once at the start: AI and player start from 0).
import { TECHS, RESEARCH_V1 } from '../../permutation-server/web/frontier/flocalplay-research.mjs';

export const NATIONS = 6;

/** The demo's numbers (a change here changes every save: the world bundle's id changes with it). */
export const DEMO_SCIENCE = Object.freeze({
  /** Cost of an era-1 tech, whole science (real: 300). */
  cost: 60,
  /** Techs of era 1 a nation must know to win (= the real era step, `techsToAdvance`). */
  need: RESEARCH_V1.techsToAdvance,
  discountBpsPerNation: RESEARCH_V1.discountBpsPerNation,
  discountMaxNations: RESEARCH_V1.discountMaxNations,
  /** The least whole science an AI pledges at once (the operator residents' RESEARCH_MIN_SCIENCE is 10; smaller here). */
  aiMinPledge: 5,
});

/** The demo's techs: era 1 of the real table (ids and keys as stored on chain). */
export const DEMO_TECHS = Object.freeze(TECHS.filter(t => t.era === 1));

const isNation = n => Number.isInteger(n) && n >= 0 && n < NATIONS;
const bit = t => 1 << t;
const count = mask => DEMO_TECHS.filter(t => mask & bit(t.id)).length;

/** A fresh research state: every nation 0 pledged, nothing known; `start` = the bell research began (null: not yet). */
export function createScience(rules = DEMO_SCIENCE) {
  return { rules: { ...rules }, start: null, nations: Array.from({ length: NATIONS }, () => ({ pledged: DEMO_TECHS.map(() => 0), known: 0, learnedAt: DEMO_TECHS.map(() => null) })), log: [] };
}

/** The tech row the real `othersDiscounting` reads: `{firstBell, firstNations, knownBy}`. */
export function rowOf(st, t) {
  const at = st.nations.map((x, n) => ({ n, b: x.learnedAt[t] })).filter(x => x.b !== null);
  if (!at.length) return { firstBell: null, firstNations: [], knownBy: [] };
  const firstBell = Math.min(...at.map(x => x.b));
  return { firstBell, firstNations: at.filter(x => x.b === firstBell).map(x => x.n), knownBy: at.map(x => x.n) };
}

/** flocalplay-research.mjs `othersDiscounting` (same rule; kept here so the demo world bundle stays small). */
export function othersOf(st, t, nation, bell) {
  const row = rowOf(st, t), same = row.firstBell === bell;
  return row.knownBy.filter(n => n !== nation && !(same && row.firstNations.includes(n))).length;
}

/** The cost of tech `t` for `nation` at `bell` (costV1 over the demo's era-1 cost, rounded up). */
export function costOf(st, t, nation, bell) {
  const k = Math.min(othersOf(st, t, nation, bell), st.rules.discountMaxNations);
  return Math.ceil((st.rules.cost * Math.max(0, 10_000 - st.rules.discountBpsPerNation * k)) / 10_000);
}

/** Why `nation` cannot pledge to `tech` now (the program's order: not started, unknown tech, known), or null. */
export function refusalOf(st, nation, tech) {
  if (st.start === null) return 'NotStarted';
  if (!isNation(nation)) return 'BadData';
  if (!DEMO_TECHS.some(t => t.id === tech)) return 'UnknownTech';
  if (st.nations[nation].known & bit(tech)) return 'Known';
  return null;
}

/**
 * A pledge (mutates `st`): `nation` gives up to `amount` whole science of `science` (what its village holds) to `tech`
 * at `bell`. Takes min(amount, cost − pledged, held) — never more than the rest of the cost (the real accepted amount,
 * ≥ 1); learns when the total reaches the cost. → `{ok, accepted, learned, total, cost}` or `{ok: false, code}`.
 */
export function pledge(st, { nation, tech, amount, science, bell }) {
  const why = refusalOf(st, nation, tech);
  if (why) return { ok: false, code: why };
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, code: 'BadData' };
  const x = st.nations[nation], cost = costOf(st, tech, nation, bell), rest = Math.max(1, cost - x.pledged[tech]);
  const accepted = Math.min(amount, rest);
  if (!Number.isFinite(science) || Math.floor(science) < accepted) return { ok: false, code: 'Insufficient' };
  x.pledged[tech] += accepted;
  const learned = x.pledged[tech] >= cost;
  if (learned) { x.known |= bit(tech); x.learnedAt[tech] = bell; }
  st.log.push({ bell, kind: 'pledge', nation, tech, accepted, learned });
  return { ok: true, accepted, learned, total: x.pledged[tech], cost };
}

/**
 * The cost a catch-up settle at `bell` prices with: only the OTHER nations that learned the tech BEFORE `bell` discount it
 * (fix-474, verify-pr474 F-1). The judge of bell b runs a turn or two late (goalJudge in turn b+2) and by then `knownBy`
 * can hold learns of b+1; pricing from them back-dated a learn to b that was only affordable at b+1 — and under
 * Q-VP436-1 (b) the earliest learn bell decides the science winner. Learns before `bell` is what `othersOf` reads when
 * the settle runs on time (scienceStep at the turn's start, before any pledge of that bell).
 */
export function settleCostOf(st, t, nation, bell) {
  const k = Math.min(st.nations.filter((y, m) => m !== nation && y.learnedAt[t] !== null && y.learnedAt[t] < bell).length, st.rules.discountMaxNations);
  return Math.ceil((st.rules.cost * Math.max(0, 10_000 - st.rules.discountBpsPerNation * k)) / 10_000);
}

/**
 * A catch-up settle (the real WideResearchSettle, anyone, every turn): a tech whose cost fell to or below what a nation
 * already pledged is learned at `bell` without a new pledge. Priced by `settleCostOf` (learns before `bell` only), so a
 * late settle for an earlier bell stamps no learn its bell could not pay. Mutates `st`; → the `[nation, tech]` pairs learned.
 */
export function settle(st, bell) {
  const out = [];
  if (st.start === null) return out;
  for (let n = 0; n < NATIONS; n++) for (const t of DEMO_TECHS) {
    const x = st.nations[n];
    if (x.known & bit(t.id) || x.pledged[t.id] <= 0) continue;
    if (x.pledged[t.id] >= settleCostOf(st, t.id, n, bell)) { x.known |= bit(t.id); x.learnedAt[t.id] = bell; out.push([n, t.id]); st.log.push({ bell, kind: 'settle', nation: n, tech: t.id }); }
  }
  return out;
}

/** The techs each nation knows (public: the real judge shows every nation's known techs and the firsts, Q-RS-9 (b)). */
export const knownCount = (st, n) => count(st.nations[n].known);

/** The nations that know `need` techs now (the science path's achievers), with the bell their need-th tech came. */
export function reachedOf(st) {
  const out = [];
  for (let n = 0; n < NATIONS; n++) {
    const at = st.nations[n].learnedAt.filter(b => b !== null).sort((a, b) => a - b);
    if (at.length >= st.rules.need) out.push({ nation: n, at: at[st.rules.need - 1] });
  }
  return out;
}

/**
 * (`rules.holdBells`) The nations that have announced their science by `bell`, and how long each has held its own flag castle since:
 * `castles` = `[{nation, holder, since}]` as they stand. → `[{nation, at, from, held, hold, winAt}]` — `at` the turn of the need-th tech,
 * `from` the turn the count runs from, `winAt` the turn it wins at. Both are null while another nation holds the castle: the count is
 * gone, and taken back it starts again at 0. Without `holdBells` (every world but the War) nobody announces: [].
 */
export function announcedOf(st, castles, bell) {
  const hold = st.rules.holdBells ?? 0;
  return !(hold > 0) ? [] : reachedOf(st).filter(x => x.at <= bell).map(x => {
    const c = (castles ?? []).find(y => y.nation === x.nation), from = c?.holder === x.nation ? Math.max(x.at, c.since ?? 0) : null;
    return { ...x, from, held: from === null ? 0 : Math.max(0, Math.min(hold, bell - from)), hold, winAt: from === null ? null : from + hold };
  });
}
/** The nations that have won by science at `bell`, each with its turn: the need-th tech's, or with `holdBells` the one that ended its hold. */
export const wonOf = (st, castles, bell) => (st.rules.holdBells > 0
  ? announcedOf(st, castles, bell).filter(x => x.winAt !== null && x.winAt <= bell).map(x => ({ nation: x.nation, at: x.winAt }))
  : reachedOf(st).filter(x => x.at <= bell));

/**
 * What an AI nation that favours science pledges this turn (deterministic): the open tech with the least left to pay
 * (ties: the lower id), at most the village's whole science; null below `aiMinPledge` (or nothing open).
 * (The operator AI residents' researchDecision, local-play-operator-policy.mjs, with the demo's smaller minimum.)
 */
export function aiPledgeOf(st, nation, science, bell) {
  const sci = Math.floor(Number(science) || 0);
  if (st.start === null || sci < st.rules.aiMinPledge) return null;
  const open = DEMO_TECHS.filter(t => !refusalOf(st, nation, t.id))
    .map(t => ({ id: t.id, left: Math.max(1, costOf(st, t.id, nation, bell) - st.nations[nation].pledged[t.id]) }))
    .sort((a, b) => a.left - b.left || a.id - b.id);
  if (!open.length) return null;
  return { tech: open[0].id, amount: Math.min(sci, open[0].left) };
}

/**
 * The record the page reads (part of GET /h/demo/goal): for `viewer`'s nation its own pledged totals (the real fog:
 * other nations' totals are not shown), for every nation the techs it knows and the firsts. With `holdBells` also who has
 * announced and how long it has held (`castles` as they stand): public, as the marker's hold is.
 */
export function recordOf(st, viewer, bell, castles = null) {
  return {
    rules: { ...st.rules }, start: st.start, ...(st.rules.holdBells > 0 ? { announced: announcedOf(st, castles, bell) } : {}),
    techs: DEMO_TECHS.map(t => {
      const row = rowOf(st, t.id);
      return { id: t.id, key: t.key, first: row.firstBell === null ? null : { bell: row.firstBell, nations: row.firstNations }, knownBy: row.knownBy,
        ...(isNation(viewer) ? { cost: costOf(st, t.id, viewer, bell), pledged: st.nations[viewer].pledged[t.id], known: !!(st.nations[viewer].known & bit(t.id)) } : {}) };
    }),
    known: st.nations.map((_, n) => knownCount(st, n)),
    // (fix-427, verify-pr427 F2) the bell each nation learned each tech (null: not yet) — public timing: every nation's
    // known techs (knownBy) are shown and a page that looks each turn sees them change; the goal card's race line reads a
    // rival's science pace from it (goalhud.mjs sciLeft). Pledged totals stay fogged.
    at: st.nations.map(x => [...x.learnedAt]),
  };
}
